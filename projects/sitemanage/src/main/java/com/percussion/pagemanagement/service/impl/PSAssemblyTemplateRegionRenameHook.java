/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.pagemanagement.service.impl;

import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.pagemanagement.dao.IPSPageDaoHelper;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.data.PSRegionBranches;
import com.percussion.pagemanagement.data.PSRegionRenameUtils;
import com.percussion.pagemanagement.data.PSRegionTree;
import com.percussion.pagemanagement.parser.PSTemplateRegionParser;
import com.percussion.security.error.PSExceptionUtils;
import com.percussion.services.assembly.IPSAssemblyTemplateRegionRenameHook;
import com.percussion.services.assembly.PSAssemblyException;
import com.percussion.share.dao.PSSerializerUtils;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.utils.guid.IPSGuid;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Page-management implementation of {@link IPSAssemblyTemplateRegionRenameHook} (issue #9625,
 * residual of #9582): migrates page-owned region branches when a legacy assembly-template save
 * renames a template region.
 *
 * <p>Legacy assembly templates keep their region markup in the template source. The stored and
 * updated sources are parsed into {@link PSRegionTree}s with the same parser page assembly uses,
 * and {@link PSRegionRenameUtils} detects renamed region ids and rewrites the affected pages'
 * branches (region ids including nested branches, start-tag {@code id} attributes, legacy {@code
 * id} attributes, {@code #region(...)} macros and region-widget association keys). Every affected
 * page is loaded and preflighted before anything is written: an ambiguous pairing, a page that
 * already carries the new region id, a page checked out to someone else, or region markup that
 * cannot be parsed while pages reference the template rejects the save with an actionable error.
 * Page saves are compensated best-effort when a later page save fails or when the enclosing
 * template save transaction does not commit, so a rename never leaves a renamed template behind
 * pages still keyed by the old ids.
 */
@PSSiteManageBean("sys_assemblyTemplateRegionRenameHook")
@Lazy
public class PSAssemblyTemplateRegionRenameHook implements IPSAssemblyTemplateRegionRenameHook {

  private static final Logger log =
      LogManager.getLogger(PSAssemblyTemplateRegionRenameHook.class);

  private final IPSPageDao pageDao;
  private final IPSPageDaoHelper pageDaoHelper;
  private final IPSWorkflowHelper workflowHelper;
  private final IPSIdMapper idMapper;

  @Autowired
  public PSAssemblyTemplateRegionRenameHook(
      @Lazy IPSPageDao pageDao,
      @Lazy IPSPageDaoHelper pageDaoHelper,
      @Lazy IPSWorkflowHelper workflowHelper,
      IPSIdMapper idMapper) {
    this.pageDao = pageDao;
    this.pageDaoHelper = pageDaoHelper;
    this.workflowHelper = workflowHelper;
    this.idMapper = idMapper;
  }

  @Override
  public PendingRegionRenameMigration planRegionRenameMigration(
      IPSGuid templateId, String templateName, String storedMarkup, String updatedMarkup)
      throws PSAssemblyException {
    if (templateId == null) {
      return null;
    }
    var templateIdString = idMapper.getString(templateId);
    PSRegionTree storedTree;
    PSRegionTree updatedTree;
    try {
      storedTree = parseRegionTree(storedMarkup);
      updatedTree = parseRegionTree(updatedMarkup);
    } catch (RuntimeException e) {
      // Region markup cannot be parsed, so renames cannot be verified. Refuse only when pages
      // reference the template so a malformed template with no page usage keeps legacy saves.
      var pageIds = findPageIds(templateIdString, templateName);
      if (pageIds.isEmpty()) {
        log.warn(
            "Skipping legacy template region rename verification for '{}': region markup could"
                + " not be parsed: {}",
            displayName(templateName, templateIdString),
            PSExceptionUtils.getMessageForLog(e));
        return null;
      }
      throw new PSAssemblyException(
          "Cannot save assembly template '"
              + displayName(templateName, templateIdString)
              + "' ("
              + templateIdString
              + "): its template markup could not be parsed to verify region renames for the"
              + " page(s) that use it. No changes were saved. Fix the region markup (each"
              + " perc-region element needs an id) or remove the pages' reference, then save"
              + " again.",
          e);
    }
    var detection = PSRegionRenameUtils.detectRegionRenames(storedTree, updatedTree);
    if (!detection.hasRenamesOrAmbiguous()) {
      return null;
    }
    var pageContentIds = findPageIds(templateIdString, templateName);
    if (pageContentIds.isEmpty()) {
      return null;
    }
    var planned = new ArrayList<PlannedPageMigration>();
    var blocked = new ArrayList<String>();
    for (var contentId : new LinkedHashSet<>(pageContentIds)) {
      planPageMigration(contentId, detection, planned, blocked);
    }
    if (!blocked.isEmpty()) {
      throw new PSAssemblyException(
          "Cannot save assembly template '"
              + displayName(templateName, templateIdString)
              + "' ("
              + templateIdString
              + "): it renames regions that page-owned branches still reference, but the rename"
              + " cannot be migrated safely: "
              + StringUtils.join(blocked, "; ")
              + ". No changes were saved. Check in or reassign the affected pages, remove the"
              + " colliding page regions, or rename the regions back, then save again.");
    }
    if (planned.isEmpty()) {
      return null;
    }
    return new PendingMigration(planned);
  }

  private List<Integer> findPageIds(String templateId, String templateName)
      throws PSAssemblyException {
    try {
      Collection<Integer> ids =
          pageDaoHelper.findPageIdsByTemplateInRecentRevision(templateId);
      if (ids == null || ids.isEmpty()) {
        return List.of();
      }
      return new ArrayList<>(ids);
    } catch (RuntimeException e) {
      throw new PSAssemblyException(
          "Cannot verify the pages that use assembly template '"
              + displayName(templateName, templateId)
              + "' ("
              + templateId
              + ") before migrating a region rename",
          e);
    }
  }

  /** Parses template markup into a region tree; returns {@code null} when the markup is blank. */
  private static PSRegionTree parseRegionTree(String markup) {
    if (StringUtils.isBlank(markup)) {
      return null;
    }
    var parsed = new PSTemplateRegionParser(new HashMap<>()).parse(markup);
    if (parsed == null || parsed.getRootNode() == null) {
      return null;
    }
    var tree = new PSRegionTree();
    tree.setRootRegion(parsed.getRootNode());
    return tree;
  }

  private void planPageMigration(
      Integer contentId,
      PSRegionRenameUtils.RenameDetection detection,
      List<PlannedPageMigration> planned,
      List<String> blocked)
      throws PSAssemblyException {
    if (contentId == null) {
      return;
    }
    var pageId = resolvePageId(contentId);
    PSPage page;
    try {
      page = pageDao.find(pageId);
    } catch (PSDataServiceException | RuntimeException e) {
      throw new PSAssemblyException(
          "Cannot load page "
              + pageId
              + " to migrate template region renames: "
              + PSExceptionUtils.getMessageForLog(e),
          e);
    }
    if (page == null) {
      log.warn(
          "Skipping region rename migration for missing page {} (contentId {})",
          pageId,
          contentId);
      return;
    }
    var branches = page.getRegionBranches();
    if (branches == null) {
      return;
    }
    var referenced = PSRegionRenameUtils.referencedRegionIds(branches);
    var blockedForPage = false;
    var ambiguousHit = intersection(referenced, detection.getAmbiguousRemovedIds());
    if (!ambiguousHit.isEmpty()) {
      blocked.add(
          "page "
              + pageId
              + " references region(s) "
              + ambiguousHit
              + " whose rename cannot be paired confidently with a new region");
      blockedForPage = true;
    }
    var relevantRenames = new LinkedHashMap<String, String>();
    detection
        .getRenames()
        .forEach(
            (oldId, newId) -> {
              if (referenced.contains(oldId)) {
                relevantRenames.put(oldId, newId);
              }
            });
    if (relevantRenames.isEmpty()) {
      return;
    }
    for (var entry : relevantRenames.entrySet()) {
      if (referenced.contains(entry.getValue())) {
        blocked.add(
            "page "
                + pageId
                + " already has a region '"
                + entry.getValue()
                + "' that rename of '"
                + entry.getKey()
                + "' would collide with");
        blockedForPage = true;
      }
    }
    if (isCheckedOutToSomeoneElse(pageId)) {
      blocked.add("page " + pageId + " is checked out to someone else");
      blockedForPage = true;
    }
    if (blockedForPage) {
      return;
    }
    var snapshot = PSSerializerUtils.marshal(branches);
    if (snapshot == null) {
      throw new PSAssemblyException(
          "Cannot snapshot page "
              + pageId
              + " region branches before migrating template region renames");
    }
    if (!PSRegionRenameUtils.applyRegionRenames(branches, relevantRenames)) {
      return;
    }
    // Preflight: the migrated branches must serialize before anything is persisted.
    if (PSSerializerUtils.marshal(branches) == null) {
      throw new PSAssemblyException(
          "Cannot serialize page "
              + pageId
              + " region branches after migrating template region renames");
    }
    planned.add(new PlannedPageMigration(pageId, page, snapshot, relevantRenames));
    log.info(
        "Planned legacy assembly template page region migration for page {}: {}",
        pageId,
        relevantRenames);
  }

  private boolean isCheckedOutToSomeoneElse(String pageId) {
    if (workflowHelper == null) {
      return false;
    }
    try {
      return workflowHelper.isCheckedOutToSomeoneElse(pageId);
    } catch (PSValidationException | RuntimeException e) {
      log.warn(
          "Could not verify checkout state for page {} during template region rename migration:"
              + " {}",
          pageId,
          PSExceptionUtils.getMessageForLog(e));
      // Fail safe: treat an unverifiable checkout state as unsafe to migrate.
      return true;
    }
  }

  private static Set<String> intersection(Set<String> left, Set<String> right) {
    var result = new LinkedHashSet<String>();
    if (left != null && right != null) {
      left.stream().filter(right::contains).forEach(result::add);
    }
    return result;
  }

  private String resolvePageId(int contentId) {
    try {
      var guid = idMapper == null ? null : idMapper.getGuidFromContentId(contentId);
      var pageId = guid == null ? null : idMapper.getString(guid);
      if (StringUtils.isNotBlank(pageId)) {
        return pageId;
      }
    } catch (RuntimeException e) {
      log.debug(
          "Falling back to bare content id {} for page region rename migration: {}",
          contentId,
          PSExceptionUtils.getMessageForLog(e));
    }
    return String.valueOf(contentId);
  }

  private static String displayName(String templateName, String templateId) {
    return StringUtils.defaultString(templateName, templateId);
  }

  /** A page whose stored region branches must be migrated for a legacy template region rename. */
  private static final class PlannedPageMigration {
    private final String pageId;
    private final PSPage page;
    private final String branchesSnapshot;
    private final Map<String, String> renames;

    PlannedPageMigration(
        String pageId, PSPage page, String branchesSnapshot, Map<String, String> renames) {
      this.pageId = pageId;
      this.page = page;
      this.branchesSnapshot = branchesSnapshot;
      this.renames = renames;
    }
  }

  /**
   * Prepared page migrations applied after the assembly template is saved. Pages are content items
   * saved outside the assembly-template transaction, so failures are compensated explicitly: an
   * immediate failure restores the pages already written, and a later rollback of the enclosing
   * transaction triggers the same compensation through transaction synchronization.
   */
  private final class PendingMigration implements PendingRegionRenameMigration {
    private final List<PlannedPageMigration> planned;
    private final List<PlannedPageMigration> applied = new ArrayList<>();
    private boolean compensated;

    PendingMigration(List<PlannedPageMigration> planned) {
      this.planned = planned;
    }

    @Override
    public void apply() throws PSAssemblyException {
      try {
        for (var migration : planned) {
          pageDao.save(migration.page);
          applied.add(migration);
          log.info(
              "Migrated page {} region branches for legacy assembly template rename: {}",
              migration.pageId,
              migration.renames);
        }
      } catch (PSDataServiceException | RuntimeException e) {
        throw new PSAssemblyException(
            "Failed to migrate page region branches after an assembly template region rename: "
                + PSExceptionUtils.getMessageForLog(e),
            e);
      }
      registerRollbackCompensation();
    }

    private void registerRollbackCompensation() {
      if (!TransactionSynchronizationManager.isSynchronizationActive()) {
        return;
      }
      TransactionSynchronizationManager.registerSynchronization(
          new TransactionSynchronization() {
            @Override
            public void afterCompletion(int status) {
              if (status != TransactionSynchronization.STATUS_COMMITTED) {
                compensate();
              }
            }
          });
    }

    @Override
    public void compensate() {
      if (compensated) {
        return;
      }
      compensated = true;
      for (int i = applied.size() - 1; i >= 0; i--) {
        var migration = applied.get(i);
        try {
          var restoredBranches =
              PSSerializerUtils.unmarshal(migration.branchesSnapshot, PSRegionBranches.class);
          if (restoredBranches == null) {
            log.error(
                "Failed to restore page {} after assembly template region rename migration"
                    + " failure: the stored region branches snapshot could not be read",
                migration.pageId);
            continue;
          }
          migration.page.setRegionBranches(restoredBranches);
          pageDao.save(migration.page);
          log.info(
              "Restored page {} after failed legacy assembly template region rename migration",
              migration.pageId);
        } catch (PSDataServiceException | RuntimeException e) {
          log.error(
              "Failed to restore page {} after assembly template region rename migration failure:"
                  + " {}",
              migration.pageId,
              PSExceptionUtils.getMessageForLog(e));
          log.debug(PSExceptionUtils.getDebugMessageForLog(e));
        }
      }
    }
  }
}
