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
import com.percussion.pagemanagement.dao.IPSTemplateDao;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.data.PSRegionBranches;
import com.percussion.pagemanagement.data.PSRegionRenameUtils;
import com.percussion.pagemanagement.data.PSRegionTree;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.parser.PSTemplateRegionParser;
import com.percussion.security.error.PSExceptionUtils;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.IPSAssemblyTemplate;
import com.percussion.services.assembly.IPSAssemblyTemplateRegionRenameHook;
import com.percussion.services.assembly.PSAssemblyException;
import com.percussion.share.dao.PSSerializerUtils;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.theme.data.PSRegionCSSMigration;
import com.percussion.theme.data.PSThemeSummary;
import com.percussion.theme.service.IPSThemeService;
import com.percussion.utils.guid.IPSGuid;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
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
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Lazy;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Page-management implementation of {@link IPSAssemblyTemplateRegionRenameHook} (issues #9625,
 * #9651, residuals of #9582/#9584): migrates page-owned region branches and theme region CSS when
 * a legacy assembly-template save renames a template region.
 *
 * <p>Legacy assembly templates keep their region markup in the template source. The stored and
 * updated sources are parsed into {@link PSRegionTree}s with the same parser page assembly uses,
 * and {@link PSRegionRenameUtils} detects renamed region ids and rewrites the affected pages'
 * branches (region ids including nested branches, start-tag {@code id} attributes, legacy {@code
 * id} attributes, {@code #region(...)} macros and region-widget association keys). Every affected
 * page is loaded and preflighted before anything is written: an ambiguous pairing, a page that
 * already carries the new region id, a page checked out to someone else, or region markup that
 * cannot be parsed while pages reference the template rejects the save with an actionable error.
 * Legacy assembly templates carry no persisted theme, so theme {@code perc/perc_region.css} rules
 * keyed by the renamed ids (including descendant rules under a renamed outer region) are planned
 * for every theme whose region CSS actually references them, with the same collision, ambiguous
 * rename and shared-theme guards the page-management template save uses; the shared-theme guard
 * enumerates page templates by theme and every other legacy assembly template (which carries no
 * theme) by its parsed region markup. Page saves and theme CSS
 * writes are compensated best-effort when a later step fails or when the enclosing template save
 * transaction does not commit, so a rename never leaves a renamed template behind pages or theme
 * CSS still keyed by the old ids.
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
  private final IPSThemeService themeService;
  private final IPSTemplateDao templateDao;
  private final IPSAssemblyService assemblyService;

  @Autowired
  public PSAssemblyTemplateRegionRenameHook(
      @Lazy IPSPageDao pageDao,
      @Lazy IPSPageDaoHelper pageDaoHelper,
      @Lazy IPSWorkflowHelper workflowHelper,
      IPSIdMapper idMapper,
      @Lazy IPSThemeService themeService,
      @Lazy IPSTemplateDao templateDao,
      @Lazy @Qualifier("sys_assemblyService") IPSAssemblyService assemblyService) {
    this.pageDao = pageDao;
    this.pageDaoHelper = pageDaoHelper;
    this.workflowHelper = workflowHelper;
    this.idMapper = idMapper;
    this.themeService = themeService;
    this.templateDao = templateDao;
    this.assemblyService = assemblyService;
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
      // reference the template or a theme carries region CSS to migrate, so a malformed template
      // with no consumers keeps legacy saves.
      if (findPageIds(templateIdString, templateName).isEmpty() && !anyThemeHasRegionCss()) {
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
              + " page(s) or theme region CSS that use it. No changes were saved. Fix the region"
              + " markup (each perc-region element needs an id) or remove the pages' reference,"
              + " then save again.",
          e);
    }
    var detection = PSRegionRenameUtils.detectRegionRenames(storedTree, updatedTree);
    if (!detection.hasRenamesOrAmbiguous()) {
      return null;
    }
    var pageContentIds = findPageIds(templateIdString, templateName);
    var planned = new ArrayList<PlannedPageMigration>();
    if (!pageContentIds.isEmpty()) {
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
    }
    var cssPlans = planThemeRegionCssMigrations(templateIdString, templateName, detection, storedTree);
    if (planned.isEmpty() && cssPlans.isEmpty()) {
      return null;
    }
    return new PendingMigration(planned, cssPlans);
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

  /**
   * Plans theme region CSS migrations for a legacy assembly-template region rename (issue #9651).
   * Legacy assembly templates carry no persisted theme, so every theme is offered the rename; a
   * theme whose persisted or cached {@code perc/perc_region.css} has no rule for the renamed region
   * ids (within the stored template's outer region scope) returns an unchanged plan and its file is
   * never written. Throws before anything is written when a theme's region CSS collides or
   * references an ambiguous removed region, or when another template sharing the theme still
   * depends on the affected selectors or owns the destination.
   */
  private List<PSRegionCSSMigration> planThemeRegionCssMigrations(
      String templateId,
      String templateName,
      PSRegionRenameUtils.RenameDetection detection,
      PSRegionTree storedTree)
      throws PSAssemblyException {
    if (themeService == null || detection == null || !detection.hasRenamesOrAmbiguous()) {
      return List.of();
    }
    var themeNames = findThemeNames(templateName, templateId);
    if (themeNames.isEmpty()) {
      return List.of();
    }
    var scope = PSRegionCssRenameGuard.outerRegionScope(storedTree);
    // Loaded lazily on the first changed plan and reused for every theme: enumerating and parsing
    // all legacy assembly templates per theme would repeat the same work for each migration.
    List<PSRegionCssRenameGuard.LegacyTemplate> legacyTemplates = null;
    var planned = new ArrayList<PSRegionCSSMigration>();
    for (var theme : themeNames) {
      PSRegionCSSMigration plan;
      try {
        plan =
            themeService.planRegionCSSRename(
                theme,
                templateId,
                detection.getRenames(),
                detection.getAmbiguousRemovedIds(),
                scope);
      } catch (PSDataServiceException | RuntimeException e) {
        throw new PSAssemblyException(
            "Cannot save assembly template '"
                + displayName(templateName, templateId)
                + "' ("
                + templateId
                + "): "
                + PSExceptionUtils.getMessageForLog(e)
                + ". No changes were saved. Fix the theme region CSS conflict, or rename the"
                + " region back, then save again.",
            e);
      }
      if (plan == null || !plan.isChanged()) {
        continue;
      }
      if (legacyTemplates == null) {
        legacyTemplates = findLegacyTemplatesForThemeCheck(templateName, templateId);
      }
      rejectSharedThemeRegionRename(templateName, templateId, theme, plan, legacyTemplates);
      planned.add(plan);
    }
    return planned;
  }

  private boolean anyThemeHasRegionCss() throws PSAssemblyException {
    if (themeService == null) {
      return false;
    }
    List<PSThemeSummary> themes;
    try {
      themes = themeService.findAll();
    } catch (PSDataServiceException | RuntimeException e) {
      throw new PSAssemblyException(
          "Cannot list themes to verify a legacy assembly template region rename: "
              + PSExceptionUtils.getMessageForLog(e),
          e);
    }
    if (themes == null) {
      return false;
    }
    for (var theme : themes) {
      if (theme != null && StringUtils.isNotBlank(theme.getRegionCssFilePath())) {
        return true;
      }
    }
    return false;
  }

  private List<String> findThemeNames(String templateName, String templateId)
      throws PSAssemblyException {
    List<PSThemeSummary> themes;
    try {
      themes = themeService.findAll();
    } catch (PSDataServiceException | RuntimeException e) {
      throw new PSAssemblyException(
          "Cannot list themes to migrate region CSS for assembly template '"
              + displayName(templateName, templateId)
              + "' ("
              + templateId
              + ") after a region rename: "
              + PSExceptionUtils.getMessageForLog(e)
              + ". No changes were saved. Resolve the theme service error, then save again.",
          e);
    }
    if (themes == null) {
      return List.of();
    }
    var names = new LinkedHashSet<String>();
    for (var theme : themes) {
      if (theme != null && StringUtils.isNotBlank(theme.getName())) {
        names.add(theme.getName());
      }
    }
    var sorted = new ArrayList<>(names);
    Collections.sort(sorted);
    return sorted;
  }

  /**
   * Enumerates every legacy assembly template other than the one being saved, parsed into region
   * trees for the shared-theme guard. Legacy templates carry no theme, so the guard treats each of
   * them as sharing every migrated theme. Fails closed when the legacy templates cannot be listed
   * or another template's markup cannot be parsed, because its selector dependence on the migrated
   * CSS then cannot be verified.
   */
  private List<PSRegionCssRenameGuard.LegacyTemplate> findLegacyTemplatesForThemeCheck(
      String templateName, String templateId) throws PSAssemblyException {
    if (assemblyService == null) {
      throw new PSAssemblyException(
          "Cannot verify other legacy assembly templates before migrating renamed region CSS for"
              + " assembly template '"
              + displayName(templateName, templateId)
              + "' ("
              + templateId
              + "): the assembly service is not available. No changes were saved.");
    }
    Set<IPSAssemblyTemplate> legacyTemplates;
    try {
      legacyTemplates = assemblyService.findAllTemplates();
    } catch (PSAssemblyException | RuntimeException e) {
      throw new PSAssemblyException(
          "Cannot verify other legacy assembly templates before migrating renamed region CSS for"
              + " assembly template '"
              + displayName(templateName, templateId)
              + "' ("
              + templateId
              + "). No changes were saved. Resolve the assembly service error, then save again.",
          e);
    }
    if (legacyTemplates == null || legacyTemplates.isEmpty()) {
      return List.of();
    }
    var templates = new ArrayList<PSRegionCssRenameGuard.LegacyTemplate>();
    for (var legacy : legacyTemplates) {
      if (legacy == null) {
        continue;
      }
      var legacyGuid = legacy.getGUID();
      var legacyId =
          legacyGuid == null
              ? null
              : (idMapper == null ? legacyGuid.toString() : idMapper.getString(legacyGuid));
      if (StringUtils.equals(legacyId, templateId)) {
        continue;
      }
      PSRegionTree legacyTree;
      try {
        legacyTree = parseRegionTree(legacy.getTemplate());
      } catch (RuntimeException e) {
        throw new PSAssemblyException(
            "Cannot verify legacy assembly template '"
                + displayName(legacy.getName(), legacyId)
                + "' ("
                + legacyId
                + ") before migrating renamed region CSS for assembly template '"
                + displayName(templateName, templateId)
                + "' ("
                + templateId
                + "): its template markup could not be parsed to verify region renames. No"
                + " changes were saved. Fix the region markup (each perc-region element needs an"
                + " id), then save again.",
            e);
      }
      templates.add(
          new PSRegionCssRenameGuard.LegacyTemplate(legacyId, legacy.getName(), legacyTree));
    }
    return templates;
  }

  /**
   * Rejects a theme region CSS migration when the concrete migrated selectors (old or new) also
   * apply to another template using the same theme, mirroring the page-management template save
   * guard. Page templates are matched by their persisted theme; legacy assembly templates carry no
   * theme and are matched against every migrated theme. Fails before anything is written and names
   * the conflicting templates.
   */
  private void rejectSharedThemeRegionRename(
      String templateName,
      String templateId,
      String theme,
      PSRegionCSSMigration plan,
      List<PSRegionCssRenameGuard.LegacyTemplate> legacyTemplates)
      throws PSAssemblyException {
    if (plan.getAffectedOldRuleKeys().isEmpty() && plan.getAffectedNewRuleKeys().isEmpty()) {
      return;
    }
    List<PSTemplate> templates;
    try {
      templates = templateDao == null ? List.of() : templateDao.findAll();
    } catch (PSDataServiceException | RuntimeException e) {
      throw new PSAssemblyException(
          "Cannot verify other templates using theme '"
              + theme
              + "' before migrating renamed region CSS for assembly template '"
              + displayName(templateName, templateId)
              + "' ("
              + templateId
              + ")",
          e);
    }
    var conflicts = new LinkedHashSet<String>();
    conflicts.addAll(
        PSRegionCssRenameGuard.findSharedThemeConflicts(templates, theme, plan, templateId));
    conflicts.addAll(
        PSRegionCssRenameGuard.findSharedThemeConflictsForLegacyTemplates(
            legacyTemplates, plan, templateId));
    if (conflicts.isEmpty()) {
      return;
    }
    throw new PSAssemblyException(
        "Cannot save assembly template '"
            + displayName(templateName, templateId)
            + "' ("
            + templateId
            + "): it renames regions whose theme '"
            + theme
            + "' region CSS is shared with template(s) that conflict with the migration: "
            + StringUtils.join(conflicts, "; ")
            + ". No changes were saved. Update or rename those templates first, use a separate"
            + " theme, or rename the region back, then save again.");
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
   * Prepared page and theme region CSS migrations applied after the assembly template is saved.
   * Pages are content items saved outside the assembly-template transaction and theme region CSS
   * lives on the filesystem, so failures are compensated explicitly: an immediate failure restores
   * the theme CSS and pages already written, and a later rollback of the enclosing transaction
   * triggers the same compensation through transaction synchronization.
   */
  private final class PendingMigration implements PendingRegionRenameMigration {
    private final List<PlannedPageMigration> planned;
    private final List<PSRegionCSSMigration> cssPlans;
    private final List<PlannedPageMigration> applied = new ArrayList<>();
    private final List<PSRegionCSSMigration> cssApplied = new ArrayList<>();
    private boolean compensated;

    PendingMigration(List<PlannedPageMigration> planned, List<PSRegionCSSMigration> cssPlans) {
      this.planned = planned;
      this.cssPlans = cssPlans;
    }

    @Override
    public void apply() throws PSAssemblyException {
      try {
        for (var css : cssPlans) {
          themeService.applyRegionCSSRename(css);
          cssApplied.add(css);
          log.info(
              "Migrated region CSS for theme {} after legacy assembly template region rename",
              css.getTheme());
        }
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
            "Failed to migrate region rename changes after an assembly template region rename: "
                + PSExceptionUtils.getMessageForLog(e),
            e);
      }
      registerRollbackCompensation();
    }

    private void registerRollbackCompensation() {
      if (!TransactionSynchronizationManager.isSynchronizationActive()) {
        return;
      }
      // All migrations applied in one transaction (a batch template save applies one per template)
      // share a single synchronization so rollback unwinds them in reverse application order.
      // Spring invokes afterCompletion callbacks in registration order, so per-migration callbacks
      // would restore an earlier same-theme CSS snapshot first: the theme service verifies the
      // file still holds exactly that migration's migrated content, which a later same-theme
      // migration has already superseded, and the first rename would survive the DB rollback.
      // Reusing the transaction's already-registered shared synchronization also keeps suspended
      // (REQUIRES_NEW) transactions separate, because Spring swaps the registered set per
      // transaction.
      for (var synchronization : TransactionSynchronizationManager.getSynchronizations()) {
        if (synchronization instanceof SharedRollbackCompensation shared
            && !shared.isCompleted()) {
          shared.add(this::compensate);
          return;
        }
      }
      var shared = new SharedRollbackCompensation();
      shared.add(this::compensate);
      TransactionSynchronizationManager.registerSynchronization(shared);
    }

    @Override
    public void compensate() {
      if (compensated) {
        return;
      }
      compensated = true;
      for (int i = cssApplied.size() - 1; i >= 0; i--) {
        var css = cssApplied.get(i);
        try {
          themeService.restoreRegionCSS(css);
          log.info(
              "Restored theme {} region CSS after failed legacy assembly template region rename"
                  + " migration",
              css.getTheme());
        } catch (PSDataServiceException | RuntimeException e) {
          log.error(
              "Failed to restore theme {} region CSS after assembly template region rename"
                  + " migration failure: {}",
              css.getTheme(),
              PSExceptionUtils.getMessageForLog(e));
          log.debug(PSExceptionUtils.getDebugMessageForLog(e));
        }
      }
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

  /**
   * The single rollback synchronization for one enclosing transaction, shared by every {@link
   * PendingMigration} applied in it. On non-commit it runs the registered compensations in reverse
   * application order — the only order in which same-theme CSS snapshots verify, since each
   * migration's migrated content supersedes the previous one's — and releases its references on
   * either outcome. Compensation actions are themselves idempotent, so an explicit {@code
   * compensate()} before rollback stays safe.
   */
  private static final class SharedRollbackCompensation implements TransactionSynchronization {
    private final List<Runnable> compensations = new ArrayList<>();
    private boolean completed;

    synchronized void add(Runnable compensation) {
      compensations.add(compensation);
    }

    synchronized boolean isCompleted() {
      return completed;
    }

    @Override
    public void afterCompletion(int status) {
      List<Runnable> toRun;
      synchronized (this) {
        if (completed) {
          return;
        }
        completed = true;
        toRun = new ArrayList<>(compensations);
        compensations.clear();
      }
      if (status == TransactionSynchronization.STATUS_COMMITTED) {
        return;
      }
      for (int i = toRun.size() - 1; i >= 0; i--) {
        toRun.get(i).run();
      }
    }
  }
}
