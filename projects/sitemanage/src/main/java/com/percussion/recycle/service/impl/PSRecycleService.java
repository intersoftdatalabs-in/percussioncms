// REFACTORED: CP-JAVA11
/*
 * Copyright 1999-2025 Percussion Software, Inc.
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

package com.percussion.recycle.service.impl;

import static org.apache.commons.lang3.Validate.notEmpty;

import com.intsof.percussioncms.auditlog.AuditOutcome;
import com.percussion.services.audit.PSSystemAuditLogger;
import com.percussion.cms.PSCmsException;
import com.percussion.cms.handlers.PSRelationshipCommandHandler;
import com.percussion.cms.objectstore.IPSFieldValue;
import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.cms.objectstore.PSCoreItem;
import com.percussion.cms.objectstore.PSFolder;
import com.percussion.cms.objectstore.PSRelationshipFilter;
import com.percussion.cms.objectstore.PSRelationshipProcessorProxy;
import com.percussion.cms.objectstore.server.PSRelationshipProcessor;
import com.percussion.design.objectstore.PSLocator;
import com.percussion.design.objectstore.PSRelationship;
import com.percussion.design.objectstore.PSRelationshipConfig;
import com.percussion.design.objectstore.PSRelationshipSet;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.fastforward.managednav.IPSManagedNavService;
import com.percussion.itemmanagement.data.PSItemStateTransition;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.recycle.service.IPSRecycleService;
import com.percussion.security.error.PSExceptionUtils;
import com.percussion.server.cache.IPSFolderRelationshipCache;
import com.percussion.server.cache.PSFolderRelationshipCache;
import com.percussion.pathmanagement.service.impl.PSPathUtils;
import com.percussion.services.content.data.PSItemStatus;
import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.services.guidmgr.PSGuidManagerLocator;
import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.services.legacy.IPSCmsContentSummaries;
import com.percussion.services.legacy.PSCmsContentSummariesLocator;
import com.percussion.servlets.PSSecurityFilter;
import com.percussion.share.data.IPSItemSummary;
import com.percussion.share.data.PSDataItemSummary;
import com.percussion.share.service.IPSDataItemSummaryService;
import com.percussion.share.service.IPSDataService;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.PSErrorException;
import com.percussion.webservices.PSErrorResultsException;
import com.percussion.webservices.PSErrorsException;
import com.percussion.webservices.PSWebserviceUtils;
import com.percussion.webservices.content.IPSContentWs;
import com.percussion.webservices.system.IPSSystemWs;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

/**
 * Implementation of {@link IPSRecycleService} for managing recycling and restoration of items and
 * folders.
 */
@Component("recycleService")
@Lazy
public class PSRecycleService implements IPSRecycleService {


  /** Logger for this class. */
  private static final Logger log = LogManager.getLogger(PSRecycleService.class);

  /**
   * Constant to represent the recycled relationship name. {@link
   * PSRelationshipConfig.SysConfigEnum}
   */
  private static final String RECYCLED_TYPE = PSRelationshipConfig.TYPE_RECYCLED_CONTENT;

  /** Constant to represent the folder category name. {@link PSRelationshipConfig.SysConfigEnum} */
  private static final String FOLDER_CATEGORY = PSRelationshipConfig.CATEGORY_FOLDER;

  /**
   * Constant to represent the folder relationship name. {@link PSRelationshipConfig.SysConfigEnum}
   */
  private static final String FOLDER_TYPE = PSRelationshipConfig.TYPE_FOLDER_CONTENT;

  private static final String FOLDERS = "//Folders";
  private static final String SYSTEM = "$System$";
  private static final String SITES = "//Sites";
  private static final String ASSETS = "Assets";
  private static final String NAVON_FIELD_DISPLAYTITLE = "displaytitle";

  /** Static constant to represent assets root. */
  public static final String ASSETS_ROOT = FOLDERS + "/" + SYSTEM + "/" + ASSETS; // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #6359, same as #5898/#5910/#5927/#6325/#6358) — CMS repository path, not an OS path.

  /** Static constant to represent the Recycling root. */
  public static final String RECYCLING_ROOT = FOLDERS + "/" + SYSTEM + "/" + "Recycling"; // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #6359, same as #5898/#5910/#5927/#6325/#6358) — CMS repository path, not an OS path.

  /** Error when calculating a unique item name and path. */
  public static final String UNIQUE_ID_ERROR = "Error finding if item is unique with id: ";

  /** System Web Service. */
  private IPSSystemWs systemWs;

  /** Data Item Summary Service. */
  private IPSDataItemSummaryService itemSummaryService;

  /** Guid Manager. */
  private IPSIdMapper idMapper;

  /** Content Web Service. */
  private IPSContentWs contentWs;

  /** Workflow Helper. */
  private IPSWorkflowHelper workflowHelper;

  private IPSManagedNavService navService;

  /**
   * Clears page/template asset-widget relationships when an asset is recycled so owners do not
   * remain bound to a recycled content id (GH #777 / #2238).
   */
  private IPSWidgetAssetRelationshipService widgetAssetRelationshipService;

  @Autowired
  public PSRecycleService(
      IPSSystemWs systemWs,
      IPSIdMapper idMapper,
      IPSDataItemSummaryService itemSummaryService,
      IPSContentWs contentWs,
      IPSWorkflowHelper workflowHelper,
      IPSManagedNavService navService,
      IPSWidgetAssetRelationshipService widgetAssetRelationshipService) {
    this.systemWs = systemWs;
    this.idMapper = idMapper;
    this.itemSummaryService = itemSummaryService;
    this.contentWs = contentWs;
    this.workflowHelper = workflowHelper;
    this.navService = navService;
    this.widgetAssetRelationshipService = widgetAssetRelationshipService;
  }

  // Create Root Relationship between Site-SiteName for Recycle Folder, if not created yet
  private void createRootSiteDeleteRelationship(String path)
      throws PSCmsException, PSErrorsException {
    List<IPSGuid> pathids = resolveRecyclePathIds(path);
    if (pathids == null) {
      return;
    }
    PSRelationshipConfig config =
        PSRelationshipCommandHandler.getRelationshipConfig(RECYCLED_TYPE);
    PSRelationshipProcessor relProc = PSRelationshipProcessor.getInstance();
    RecycleChain chain = seedRecycleChainOwner(path, pathids, config, relProc);
    if (chain == null) {
      return;
    }
    ensureRecycledBackboneEdgeFor(path);
    linkRecycleChainEdges(pathids, chain, config, relProc);
  }

  /** Resolves the folder path ids for a recycle path, or {@code null} when there is nothing to link. */
  private List<IPSGuid> resolveRecyclePathIds(String path) throws PSCmsException {
    if (path == null) {
      return null;
    }
    List<IPSGuid> pathids = contentWs.findPathIds(path);
    if (pathids == null || pathids.size() < 2) {
      return null;
    }
    return pathids;
  }

  /** Mutable owner cursor plus already-matched folders for one recycle mirror-chain pass. */
  private static final class RecycleChain {
    private PSLocator owner;
    private final Map<IPSGuid, Boolean> matchedFolders = new HashMap<>();
    private final PSRelationshipFilter filter = new PSRelationshipFilter();
  }

  /**
   * Seeds the mirror-chain owner from the recycle path root. Returns {@code null} when the path
   * needs no mirror chain: already under Recycling, or an unrecognized prefix with no live
   * system root to anchor from (previously fell through and dereferenced a null owner).
   */
  private RecycleChain seedRecycleChainOwner(
      String path,
      List<IPSGuid> pathids,
      PSRelationshipConfig config,
      PSRelationshipProcessor relProc)
      throws PSCmsException {
    if (path.startsWith(PSRecycleService.RECYCLING_ROOT)) {
      return null;
    }
    RecycleChain chain = new RecycleChain();
    if (path.startsWith(PSRecycleService.SITES)) {
      chain.owner = new PSLocator(PSFolder.SYS_SITES_ID, -1);
      IPSGuid siteId = pathids.get(1);
      chain.filter.setOwner(chain.owner);
      chain.filter.setCategory(config.getCategory());
      for (PSRelationship rel : relProc.getRelationshipList(chain.filter)) {
        if (rel.getDependent().getId() == siteId.getUUID()
            && rel.getConfig().equals(config)) {
          chain.matchedFolders.putIfAbsent(siteId, true);
          chain.owner = new PSLocator(siteId.getUUID(), -1);
        }
      }
    } else if (path.startsWith(PSRecycleService.ASSETS_ROOT)) {
      chain.owner = new PSLocator(PSFolder.SYS_ASSETS_ID, -1);
    } else {
      return null;
    }
    return chain;
  }

  /** System folders never participate in the recycle mirror chain. */
  private static boolean isSystemFolderId(int id) {
    return id == PSFolder.SYS_SITES_ID
        || id == PSFolder.SYS_RECYCLING_ID
        || id == PSFolder.SYS_SYSTEM_FOLDER_ID
        || id == PSFolder.SYS_SYSTEM_TEMPLATES_FOLDER_ID
        || id == PSFolder.SYS_FOLDERS_ID
        || id == PSFolder.SYS_SYSTEM_USERPROFILES_FOLDER_ID;
  }

  /** Links each non-system folder in the recycle path to its parent via a recycled edge. */
  private void linkRecycleChainEdges(
      List<IPSGuid> pathids,
      RecycleChain chain,
      PSRelationshipConfig config,
      PSRelationshipProcessor relProc)
      throws PSCmsException, PSErrorsException {
    for (int i = 0; i < pathids.size(); i++) {
      IPSGuid folderId = pathids.get(i);
      if (isSystemFolderId(folderId.getUUID())) {
        continue;
      }
      mirrorRecycleEdge(folderId, chain, config, relProc);
      chain.owner = new PSLocator(folderId.getUUID(), -1);
    }
  }

  /** Ensures the recycled edge owner → folder exists, creating it when missing. */
  private void mirrorRecycleEdge(
      IPSGuid folderId,
      RecycleChain chain,
      PSRelationshipConfig config,
      PSRelationshipProcessor relProc)
      throws PSCmsException, PSErrorsException {
    PSLocator dependent = new PSLocator(folderId.getUUID(), -1);
    // Can't depend on your self.
    if (dependent.getId() == chain.owner.getId()) {
      return;
    }
    chain.filter.setOwner(chain.owner);
    chain.filter.setDependent(dependent);
    if (hasRecycledEdge(relProc.getRelationshipList(chain.filter), folderId, config, chain)) {
      return;
    }
    systemWs.saveRelationships(
        Collections.singletonList(new PSRelationship(-1, chain.owner, dependent, config)));
  }

  /** Scans existing relationships for a recycled edge to the folder, recording matches. */
  private static boolean hasRecycledEdge(
      List<PSRelationship> relSet,
      IPSGuid folderId,
      PSRelationshipConfig config,
      RecycleChain chain) {
    if (relSet == null) {
      return false;
    }
    for (PSRelationship rel : relSet) {
      if (isSystemFolderId(rel.getDependent().getId())
          || rel.getDependent().getId() != folderId.getUUID()
          || !rel.getConfig().equals(config)) {
        continue;
      }
      chain.matchedFolders.putIfAbsent(folderId, true);
      return true;
    }
    return chain.matchedFolders.get(folderId) != null;
  }

  /**
   * Re-creates the structural Recycling backbone hop for a recycle path when it is missing (an
   * earlier empty or any other purge path removed it, #6307). Sites recycles need Recycling
   * -&gt; Sites; asset recycles need Recycling -&gt; Assets. Without the hop, recycled content
   * dangles outside the bin tree: invisible in listings, 409/400 on purge/restore.
   */
  private void ensureRecycledBackboneEdgeFor(String path)
      throws PSCmsException, PSErrorsException {
    if (path.startsWith(PSRecycleService.SITES)) {
      ensureRecycledBackboneEdge(PSFolder.SYS_SITES_ID);
    } else if (path.startsWith(PSRecycleService.ASSETS_ROOT)) {
      ensureRecycledBackboneEdge(PSFolder.SYS_ASSETS_ID);
    }
  }

  /**
   * Re-creates the structural {@code Recycling -&gt; system folder} recycled edge when it is
   * missing. The edge is seeded at install but any purge that resolves a top-level Recycling
   * child to its live system folder removes it (empty-recycle did so before #6307), leaving
   * later recycles dangling outside the bin tree. Creating the edge is idempotent: an existing
   * recycled edge is left untouched.
   *
   * @param systemFolderId {@link PSFolder#SYS_SITES_ID} or {@link PSFolder#SYS_ASSETS_ID}, never
   *     the Recycling folder itself
   */
  void ensureRecycledBackboneEdge(int systemFolderId)
      throws PSCmsException, PSErrorsException {
    PSRelationshipConfig config =
        PSRelationshipCommandHandler.getRelationshipConfig(RECYCLED_TYPE);
    PSLocator owner = new PSLocator(PSFolder.SYS_RECYCLING_ID, -1);
    PSLocator dependent = new PSLocator(systemFolderId, -1);
    PSRelationshipFilter filter = new PSRelationshipFilter();
    filter.setOwner(owner);
    filter.setDependent(dependent);
    List<PSRelationship> existing =
        PSRelationshipProcessor.getInstance().getRelationshipList(filter);
    if (existing != null) {
      for (PSRelationship rel : existing) {
        if (rel != null
            && rel.getConfig() != null
            && config.getName().equals(rel.getConfig().getName())) {
          return;
        }
      }
    }
    log.debug(
        "Recreating missing Recycling backbone edge to system folder: {}", systemFolderId);
    systemWs.saveRelationships(
        Collections.singletonList(new PSRelationship(-1, owner, dependent, config)));
  }

  @Override
  public void recycleItem(int dependentId) {

    PSRelationshipFilter filter = generateDependentFilter(dependentId, FOLDER_TYPE);
    List<PSRelationship> rels;
    rels = systemWs.loadRelationships(filter);
    PSRelationship folderRel = rels.get(0);
    IPSGuid itemGuid = idMapper.getGuid(folderRel.getDependent());
    String path = "";
    try {

      path = itemSummaryService.find(itemGuid.toString(), FOLDER_TYPE).getFolderPaths().get(0);
      log.debug(
          "Recycling item with relationship ID: {} and item id: {}",
          folderRel.getId(),
          dependentId);

      createRootSiteDeleteRelationship(path);
      // transition the item to archive state if necessary
      transitionWorkflowItem(folderRel, dependentId);
      IPSFolderRelationshipCache cache = PSFolderRelationshipCache.getInstance();
      renameIfRequired(itemGuid, FOLDER_TYPE, false);
      updateRelationshipConfigId(RECYCLED_TYPE, folderRel);
      if (cache != null) {
        log.debug("The parent locators for the item are: {}", folderRel.getDependent());
        updateParentFolders(idMapper.getGuid(folderRel.getDependent()), FOLDER_TYPE, RECYCLED_TYPE);
      }
      // Detach page/template widgets still bound to this content id so assembly does not keep
      // rendering recycled assets (perc-recycled-asset chrome / red border). See #777 / #2238.
      clearWidgetRelationshipsForRecycledItem(itemGuid);
      auditRecycle(itemGuid.toString(), String.valueOf(dependentId), path, AuditOutcome.SUCCESS);
    } catch (PSErrorsException
        | PSErrorException
        | PSErrorResultsException
        | PSCmsException
        | IPSDataService.DataServiceLoadException
        | PSValidationException e) {
      auditRecycle(itemGuid.toString(), String.valueOf(dependentId), path, AuditOutcome.FAILURE);
      log.error(
          "Unable to recycle item with dependent id: {} Error: {}",
          dependentId,
          PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
    }
  }

  private void auditRecycle(
      String guid, String contentId, String path, AuditOutcome outcome) {
    try {
      var current = PSSecurityFilter.getCurrentRequest();
      var servletRequest = current != null ? current.getServletRequest() : null;
      PSSystemAuditLogger.contentRecycle(servletRequest, outcome, guid, contentId, path);
    } catch (Exception ignored) {
      // audit must not mask primary failure
    }
  }

  @Override
  public void recycleFolder(IPSGuid guid) {
    log.debug("Received guid for deleting a folder: {}", guid);
    IPSFolderRelationshipCache cache = PSFolderRelationshipCache.getInstance();
    int folderId = idMapper.getContentId(guid);
    String path;

    try {
      path = itemSummaryService.find(guid.toString(), FOLDER_TYPE).getFolderPaths().get(0);

      createRootSiteDeleteRelationship(path);
      // create a filter to load the folder to be recycled
      PSRelationshipFilter filter = new PSRelationshipFilter();
      filter.setName(FOLDER_TYPE);
      filter.setCategory(FOLDER_CATEGORY);

      path = itemSummaryService.find(guid.toString(), FOLDER_TYPE).getFolderPaths().get(0);

      recycleFolderChildren(folderId, cache, filter);
      recycleFolderItself(guid, folderId, cache);
    } catch (PSErrorsException
        | PSErrorException
        | PSErrorResultsException
        | PSCmsException
        | IPSDataService.DataServiceLoadException e) {
      log.error(
          "Error recycling folder with guid: {} Error:",
          guid,
          PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
    }
  }

  /**
   * Recycles every child (leaves, navons, and subfolders recursively) of the folder being
   * recycled, then {@link #recycleFolderItself} recycles the folder itself (#9809). The legacy
   * guard converted the folder only when the pre-recycle child snapshot was empty (or
   * navon-only), so a folder that started non-empty stayed live in its parent listing even
   * though all of its children had just been recycled. Instead, {@link #recycleFolderItself}
   * re-checks from the relationship store whether any live FOLDER_CONTENT child relationship
   * remains under this folder (active assembly relationships use a different name and are not
   * counted). If a child could not be recycled, the folder stays live so the remaining child
   * stays visible and the operation can be retried. Callers such as PSPathItemService already
   * apply skipItems/in-use semantics before invoking {@link #recycleFolder}, so no live child
   * remains there unless a recycle attempt here failed.
   */
  private void recycleFolderChildren(
      int folderId, IPSFolderRelationshipCache cache, PSRelationshipFilter filter) {
    if (cache == null) {
      return;
    }
    PSLocator folderLocator = new PSLocator(folderId, -1);
    for (PSRelationship rel : cache.getChildren(folderLocator, filter)) {
      recycleFolderChild(rel);
    }
  }

  /** Dispatches one folder child: navons and leaves go to {@link #recycleItem}; folders recurse. */
  private void recycleFolderChild(PSRelationship rel) {
    IPSCmsContentSummaries summaries = PSCmsContentSummariesLocator.getObjectManager();
    PSComponentSummary summ = summaries.loadComponentSummary(rel.getDependent().getId());
    if (navService.getNavonContentTypeIds().contains(summ.getContentTypeId())) {
      recycleItem(rel.getDependent().getId());
    } else if (101 == summ.getContentTypeId()) {
      IPSGuid itemGuid = idMapper.getGuid(rel.getDependent());
      recycleFolder(itemGuid);
    } else {
      recycleItem(rel.getDependent().getId());
    }
  }

  /**
   * Recycles the folder itself once its children have been recycled, unless a live
   * FOLDER_CONTENT child relationship remains under it (see {@link #recycleFolderChildren}).
   */
  private void recycleFolderItself(IPSGuid guid, int folderId, IPSFolderRelationshipCache cache)
      throws PSErrorsException,
          PSErrorException,
          PSErrorResultsException,
          PSCmsException,
          IPSDataService.DataServiceLoadException {
    List<PSRelationship> remainingChildRels =
        systemWs.loadRelationships(generateOwnerFilter(folderId, FOLDER_TYPE));
    if (remainingChildRels != null && !remainingChildRels.isEmpty()) {
      log.debug(
          "Leaving folder {} live: {} live child relationship(s) remain after recycle attempt",
          guid,
          remainingChildRels.size());
      return;
    }
    PSRelationshipFilter dependentFilter = generateDependentFilter(folderId, FOLDER_TYPE);
    List<PSRelationship> rels = systemWs.loadRelationships(dependentFilter);
    FoundTypeAndFolderIndex obj = checkForExistingRelType(rels, RECYCLED_TYPE, FOLDER_TYPE);
    if (obj.index == -1) {
      // No live FOLDER relationship left to convert: the folder is
      // already recycled. Returning quietly keeps a repeated recycle
      // idempotent instead of indexing rels.get(-1) (#9809).
      log.debug("Folder {} has no live folder relationship to recycle", guid);
      return;
    }
    PSRelationship rel = rels.get(obj.index);
    // create a new recycled relationship for the item when recycled
    // only create if there is not an existing recycle relationship for the item
    // because one may already exist if {@link PSRecycleService#updateParentRelationships}
    // created one first when deleting a child item.

    renameIfRequired(guid, FOLDER_TYPE, true);
    // Convert the folder relationship to recycled type (parity with
    // {@link #recycleItem}). Deleting the FOLDER relationship alone
    // orphaned empty folders: they left Assets/Sites but never appeared
    // under Recycling, so folder-recycle smoke failed after create
    // (#2488 residual of #2423 / #2464). createRootSiteDeleteRelationship
    // above prepares structural recycle path; this converts the leaf.
    updateRelationshipConfigId(RECYCLED_TYPE, rel);
    if (cache != null) {
      updateParentFolders(guid, FOLDER_TYPE, RECYCLED_TYPE);
    }
  }

  /**
   * Clears asset-widget (ActiveAssembly / LocalContent) relationships that still target the
   * recycled item as dependent. Only runs for asset content types (pages/templates/folders/nav
   * cannot be widget dependents). Failures are logged but do not fail the recycle operation.
   *
   * @param itemGuid recycled item guid, never {@code null}
   */
  void clearWidgetRelationshipsForRecycledItem(IPSGuid itemGuid) {
    if (itemGuid == null || widgetAssetRelationshipService == null) {
      return;
    }
    try {
      String assetId = idMapper.getString(itemGuid);
      // Skip non-assets: recycleItem also handles pages, templates, and folders; only assets can
      // be bound as widget dependents. Avoid two loadRelationships hits per non-asset recycle.
      if (workflowHelper != null && !isAssetForWidgetClear(assetId)) {
        log.debug(
            "Skipping widget relationship clear for non-asset recycled item {}", itemGuid);
        return;
      }
      int cleared = widgetAssetRelationshipService.clearAssetWidgetRelationshipsForAsset(assetId);
      log.debug(
          "Cleared {} widget relationship(s) for recycled item {}", cleared, itemGuid);
    } catch (Exception e) {
      log.warn(
          "Recycled item {} but failed to clear page/template widget relationships: {}",
          itemGuid,
          PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
    }
  }

  /**
   * Returns whether {@code itemId} is an asset that may have widget bindings. On type-detection
   * failure, returns {@code true} so the clear path still runs (empty relationship lists are a
   * safe no-op for non-assets).
   */
  private boolean isAssetForWidgetClear(String itemId) {
    try {
      return workflowHelper.isAsset(itemId);
    } catch (Exception e) {
      log.debug(
          "Could not determine asset type for recycled item {}; attempting widget clear: {}",
          itemId,
          PSExceptionUtils.getMessageForLog(e));
      return true;
    }
  }

  @Override
  public void restoreItem(String guid) {
    log.debug("Received guid for item restore: {}", guid);
    int iGuid = idMapper.getContentId(guid);
    PSLocator depLocator = new PSLocator(iGuid, -1);
    // first set the item to be a folder rel instead of recycled rel.
    // this should bring back the relationship of the deleted item.
    // when restoring all types should be of recycled type.
    PSRelationshipFilter filter = generateDependentFilter(iGuid, RECYCLED_TYPE);
    try {
      List<PSRelationship> rels = systemWs.loadRelationships(filter);
      PSRelationship recycledRel = rels.get(0);
      IPSGuid itemGuid = idMapper.getGuid(recycledRel.getDependent());
      // second get parents of item.
      IPSFolderRelationshipCache cache = PSFolderRelationshipCache.getInstance();
      List<PSLocator> parentLocators = cache.getParentLocators(depLocator);
      IPSGuid parentGuid = idMapper.getGuid(recycledRel.getOwner());
      renameIfRequired(itemGuid, RECYCLED_TYPE, false);
      updateRelationshipConfigId(FOLDER_TYPE, recycledRel);
      updateParentFolders(parentLocators, RECYCLED_TYPE, FOLDER_TYPE, cache);

    } catch (PSErrorsException | PSErrorException | PSErrorResultsException | PSCmsException e) {
      log.error(
          "Error restoring item with guid: {} Error: {}",
          guid,
          PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
    }
  }

  @Override
  public void restoreItem(String guid, String targetFolderPath) {
    if (targetFolderPath == null || targetFolderPath.trim().isEmpty()) {
      restoreItem(guid);
      return;
    }
    String target = normalizeRestoreTargetPath(targetFolderPath);
    int iGuid = idMapper.getContentId(guid);
    IPSGuid targetGuid = resolveRestoreTargetFolder(target, iGuid);
    PSLocator targetLocator = new PSLocator(targetGuid.getUUID(), -1);
    PSRelationship recycledRel = loadRecycledRelationship(iGuid, guid);
    rejectIfTargetNameInUse(recycledRel.getDependent(), target, iGuid);
    try {
      IPSGuid itemGuid = idMapper.getGuid(recycledRel.getDependent());
      IPSFolderRelationshipCache cache = PSFolderRelationshipCache.getInstance();
      // Re-owner first: the converted folder relationship must hang under the
      // selected destination, not the original (possibly purged) parent (#9919).
      recycledRel.setOwner(targetLocator);
      renameIfRequiredForTarget(itemGuid, target, false);
      updateRelationshipConfigId(FOLDER_TYPE, recycledRel);
      updateParentFolders(cache.getParentLocators(targetLocator), RECYCLED_TYPE, FOLDER_TYPE, cache);
    } catch (PSErrorsException | PSErrorException | PSErrorResultsException | PSCmsException e) {
      log.error(
          "Error restoring item with guid: {} to target folder: {} Error: {}",
          guid,
          target,
          PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
    }
  }

  /**
   * Normalizes a restore destination path supplied by a caller: trims surrounding whitespace and
   * trailing separators so it can be joined with the item name. CMS logical paths always use {@code
   * /} regardless of OS.
   */
  static String normalizeRestoreTargetPath(String targetFolderPath) {
    String target = targetFolderPath.trim();
    while (target.endsWith("/")) {
      target = target.substring(0, target.length() - 1);
    }
    return target;
  }

  /**
   * Resolves a restore destination to its folder GUID, rejecting a missing target and a target
   * that is the item itself or inside the item (#9919). Runs before any relationship mutation so a
   * rejection leaves the recycled item untouched in the bin.
   */
  private IPSGuid resolveRestoreTargetFolder(String target, int itemId) {
    // Finder paths ("/Assets/...") must convert to repository form before getIdByPath (#9919).
    String repositoryTarget = PSPathUtils.getFolderPath(target);
    IPSGuid targetGuid = contentWs.getIdByPath(repositoryTarget, FOLDER_TYPE);
    if (targetGuid == null) {
      throw new IllegalArgumentException("Target folder not found: " + target);
    }
    List<IPSGuid> pathIds = contentWs.findPathIds(repositoryTarget);
    if (pathIds != null) {
      for (IPSGuid pathId : pathIds) {
        if (pathId != null && pathId.getUUID() == itemId) {
          throw new IllegalArgumentException(
              "Target folder is the item itself or inside it: " + target);
        }
      }
    }
    return targetGuid;
  }

  /** Loads the single recycled relationship for an item being restored to an alternate folder. */
  private PSRelationship loadRecycledRelationship(int contentId, String guid) {
    PSRelationshipFilter filter = generateDependentFilter(contentId, RECYCLED_TYPE);
    List<PSRelationship> rels = systemWs.loadRelationships(filter);
    if (rels == null || rels.isEmpty()) {
      throw new IllegalArgumentException("Recycled item not found: " + guid);
    }
    return rels.get(0);
  }

  /**
   * Rejects an alternate restore whose destination folder already holds a different item with the
   * restored item's name (#9919), before any mutation. The recycled item stays in the bin.
   */
  private void rejectIfTargetNameInUse(PSLocator dependent, String target, int itemId) {
    try {
      RenameTarget renameTarget =
          loadRenameTarget(idMapper.getGuid(dependent), RECYCLED_TYPE);
      if (renameTarget == null) {
        return;
      }
      // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #9919,
      // same as #6359/#6367) — slash joins the item name to the CMS repository path, not an OS path.
      String destination = target + "/" + sysTitleOrFallback(renameTarget.item());
      IPSGuid existing =
          contentWs.getIdByPath(PSPathUtils.getFolderPath(destination), FOLDER_TYPE);
      if (existing != null && existing.getUUID() != itemId) {
        throw new IllegalStateException(
            "Destination already contains an item with that name: " + destination);
      }
    } catch (PSCmsException | PSErrorResultsException e) {
      log.debug(
          "Could not check restored item name at target {}: {}",
          target,
          PSExceptionUtils.getMessageForLog(e));
    }
  }

  /**
   * Alternate-target counterpart of {@link #renameIfRequired}: suffixes the item name when the
   * destination path under the selected target is taken, mirroring the original-parent rename.
   * The REST layers pre-reject collisions with HTTP 409, so this is a safety net for direct
   * service callers.
   */
  private void renameIfRequiredForTarget(IPSGuid guid, String target, boolean folder)
      throws PSErrorResultsException, PSCmsException {
    RenameTarget renameTarget = loadRenameTarget(guid, RECYCLED_TYPE);
    if (renameTarget == null) {
      return;
    }
    // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #9919,
    // same as #6359/#6367) — slash joins the item name to the CMS repository path, not an OS path.
    StringBuilder destination =
        new StringBuilder(
            PSPathUtils.getFolderPath(target) + "/" + sysTitleOrFallback(renameTarget.item()));
    ensureUniqueDestination(destination, true, renameTarget.item().getContentId());
    persistRenameIfChanged(guid, renameTarget.item(), destination, RECYCLED_TYPE, folder);
  }

  private void updateParentFolders(
      List<PSLocator> parentLocators,
      String originalType,
      String newType,
      IPSFolderRelationshipCache cache)
      throws PSErrorException {
    if (parentLocators == null) {
      return;
    }
    for (PSLocator parentLocator : parentLocators) {
      // < 300 are system level folders that would not need
      // to be updated
      if (parentLocator.getId() < 300) {
        continue;
      }

      PSRelationshipFilter filter = new PSRelationshipFilter();
      filter.setDependentId(parentLocator.getId());
      List<PSRelationship> rels = systemWs.loadRelationships(filter);
      PSRelationship folderRel = null;
      FoundTypeAndFolderIndex obj = checkForExistingRelType(rels, newType, originalType);
      while (-1 != obj.index) {
        folderRel = rels.get(obj.index);

        if (!obj.foundType && folderRel != null) {
          log.debug(
              "Found a folder with id: {} that needs to be updated to new relationship of type: {}",
              parentLocator.getId(),
              newType);
          // If folder has more items, then create new relationship
          // else update existing one.
          PSRelationshipFilter childFilter =
              generateOwnerFilter(folderRel.getDependent().getId(), RECYCLED_TYPE);
          saveNewRelationship(newType, folderRel);
        }
        List<PSLocator> pl = cache.getParentLocators(folderRel.getOwner());
        filter.setDependentId(folderRel.getOwner().getId());
        rels = systemWs.loadRelationships(filter);
        obj = checkForExistingRelType(rels, newType, originalType);
      }
    }
  }

  @Override
  public void restoreFolder(String guid) {
    log.debug("Received guid for delete folder: {}", guid);
    IPSFolderRelationshipCache cache = PSFolderRelationshipCache.getInstance();

    // load relationships for the folder being restored
    PSRelationshipFilter filter =
        generateDependentFilter(idMapper.getContentId(guid), RECYCLED_TYPE);
    try {
      List<PSRelationship> folderRels = systemWs.loadRelationships(filter);
      FoundTypeAndFolderIndex obj = checkForExistingRelType(folderRels, FOLDER_TYPE, RECYCLED_TYPE);
      PSRelationship folderRel = folderRels.get(obj.index);
      IPSGuid itemGuid = idMapper.getGuid(folderRel.getDependent());
      List<PSLocator> parentLocators = cache.getParentLocators(folderRel.getDependent());
      PSRelationshipFilter childFilter =
          generateOwnerFilter(idMapper.getContentId(guid), RECYCLED_TYPE);
      List<PSRelationship> childRels = systemWs.loadRelationships(childFilter);
      renameIfRequired(itemGuid, RECYCLED_TYPE, true);
      // We do this to make sure new folder is created if required under site
      updateRelationshipConfigId(FOLDER_TYPE, folderRel);
      updateParentFolders(parentLocators, RECYCLED_TYPE, FOLDER_TYPE, cache);
      restoreChildItems(childRels, cache);

    } catch (PSErrorsException | PSErrorException | PSErrorResultsException | PSCmsException e) {
      log.error(
          "Error restoring folder with guid: {} Error: {}",
          guid,
          PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
    }
  }

  @Override
  public void restoreFolder(String guid, String targetFolderPath) {
    if (targetFolderPath == null || targetFolderPath.trim().isEmpty()) {
      restoreFolder(guid);
      return;
    }
    String target = normalizeRestoreTargetPath(targetFolderPath);
    int iGuid = idMapper.getContentId(guid);
    IPSGuid targetGuid = resolveRestoreTargetFolder(target, iGuid);
    PSLocator targetLocator = new PSLocator(targetGuid.getUUID(), -1);

    IPSFolderRelationshipCache cache = PSFolderRelationshipCache.getInstance();
    PSRelationshipFilter filter = generateDependentFilter(iGuid, RECYCLED_TYPE);
    List<PSRelationship> folderRels = systemWs.loadRelationships(filter);
    FoundTypeAndFolderIndex obj =
        checkForExistingRelType(folderRels, FOLDER_TYPE, RECYCLED_TYPE);
    if (obj.index < 0) {
      throw new IllegalArgumentException("Recycled folder not found: " + guid);
    }
    PSRelationship folderRel = folderRels.get(obj.index);
    rejectIfTargetNameInUse(folderRel.getDependent(), target, iGuid);
    try {
      IPSGuid itemGuid = idMapper.getGuid(folderRel.getDependent());
      PSRelationshipFilter childFilter = generateOwnerFilter(iGuid, RECYCLED_TYPE);
      List<PSRelationship> childRels = systemWs.loadRelationships(childFilter);
      // Re-owner first: children restore under this folder wherever it now lives (#9919).
      folderRel.setOwner(targetLocator);
      renameIfRequiredForTarget(itemGuid, target, true);
      updateRelationshipConfigId(FOLDER_TYPE, folderRel);
      updateParentFolders(cache.getParentLocators(targetLocator), RECYCLED_TYPE, FOLDER_TYPE, cache);
      restoreChildItems(childRels, cache);
    } catch (PSErrorsException | PSErrorException | PSErrorResultsException | PSCmsException e) {
      log.error(
          "Error restoring folder with guid: {} to target folder: {} Error: {}",
          guid,
          target,
          PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
    }
  }

  /**
   * Creates a new relationship out of an existing relationship but of a new relationship type. This
   * is the relationship type parameter supplied via the method.
   *
   * @param relationshipType the relationship type the new relationship will have.
   * @param newRel the existing relationship which will be saved with the new relationship type.
   */
  private void saveNewRelationship(String relationshipType, PSRelationship newRel)
      throws PSErrorsException {
    log.debug(
        "Saving a new relationship of type: {} and RID of: {} ", relationshipType, newRel.getId());
    PSRelationshipConfig config =
        PSRelationshipCommandHandler.getRelationshipConfig(relationshipType);
    PSRelationship folderRel =
        new PSRelationship(-1, newRel.getOwner(), newRel.getDependent(), config);
    systemWs.saveRelationships(Collections.singletonList(folderRel));
  }

  private void renameFolder(PSCoreItem item, IPSGuid itemGuid, String originalRelTypeName)
      throws PSErrorException, PSCmsException {
    String folderName = item.getFieldByName("sys_title").getValue().getValueAsString();
    log.debug("Renaming folder with id: {} and name: {}", itemGuid, folderName);
    PSFolder folder = contentWs.loadFolder(itemGuid, false);
    folder.setName(folderName);
    folder.setFolderPath(item.getFolderPaths().get(0));
    contentWs.saveFolder(folder);
    // rename section title if required
    renameSectionTitle(itemGuid, originalRelTypeName, folderName);
  }

  private void renameSectionTitle(
      IPSGuid itemGuid, String originalRelTypeName, String fenamedSectionName)
      throws PSCmsException {
    String tempguid = itemGuid.toString();
    PSRelationshipConfig config =
        PSRelationshipCommandHandler.getRelationshipConfig(originalRelTypeName);
    PSRelationshipProcessor m_relProc = PSRelationshipProcessor.getInstance();
    PSRelationshipFilter filter = new PSRelationshipFilter();
    List<PSRelationship> relSet = null;
    HashMap<IPSGuid, Boolean> matchedFolders = new HashMap<>();
    int folderId = itemGuid.getUUID();
    filter.setOwnerId(folderId);
    filter.setCategory(config.getCategory());

    relSet = m_relProc.getRelationshipList(filter);

    for (PSRelationship relationship : relSet) {
      PSLocator pathLocator = new PSLocator(relationship.getDependent().getId(), -1);
      IPSGuid sectionGuid = idMapper.getGuid(pathLocator);
      IPSCmsContentSummaries summaries = PSCmsContentSummariesLocator.getObjectManager();
      PSComponentSummary summ = summaries.loadComponentSummary(relationship.getDependent().getId());
      if (navService.getNavonContentTypeIds().contains(summ.getContentTypeId())) {
        List<String> temp = new ArrayList<>();
        temp.add(NAVON_FIELD_DISPLAYTITLE);
        Map<String, String> navProps = navService.getNavonProperties(sectionGuid, temp);
        navProps.put(NAVON_FIELD_DISPLAYTITLE, fenamedSectionName);
        navService.setNavonProperties(sectionGuid, navProps);
      }
    }
  }

  private void restoreChildItems(List<PSRelationship> childRels, IPSFolderRelationshipCache cache)
      throws PSErrorException {
    for (PSRelationship child : childRels) {
      log.debug("Child flagged for restore to a folder is: {}", child.getDependent().getId());
      if (child.getConfig().getName().equalsIgnoreCase(RECYCLED_TYPE)) {
        IPSCmsContentSummaries summaries = PSCmsContentSummariesLocator.getObjectManager();
        PSComponentSummary summ = summaries.loadComponentSummary(child.getDependent().getId());
        if (summ.getContentTypeId() == PSFolder.FOLDER_CONTENT_TYPE_ID) {
          restoreFolder(idMapper.getGuid(child.getDependent()).toString());
        } else {
          restoreItem(idMapper.getGuid(child.getDependent()).toString());
        }
      }
      PSRelationshipFilter childFilter =
          generateOwnerFilter(child.getDependent().getId(), RECYCLED_TYPE);
      List<PSRelationship> furtherChildren = systemWs.loadRelationships(childFilter);
      if (furtherChildren != null) {
        List<PSLocator> parentLoc = cache.getParentLocators(child.getDependent());
        List<PSLocator> childLoc = cache.getChildLocators(child.getDependent());
        updateParentFolders(parentLoc, RECYCLED_TYPE, FOLDER_TYPE, cache);
        updateParentFolders(childLoc, RECYCLED_TYPE, FOLDER_TYPE, cache);
        restoreChildItems(furtherChildren, cache);
      }
    }
  }

  /** {@inheritDoc} */
  @Override
  public List<IPSItemSummary> findChildren(String path) {
    int itemId = getItemIdFromPath(path, RECYCLED_TYPE);
    List<IPSItemSummary> summs = new ArrayList<>();
    if (itemId != -1) {
      PSLocator pathLocator = new PSLocator(itemId, -1);
      IPSGuid guid = idMapper.getGuid(pathLocator);
      PSRelationshipFilter filter = new PSRelationshipFilter();
      filter.setCategory(PSRelationshipConfig.CATEGORY_RECYCLED);
      filter.setName(PSRelationshipConfig.TYPE_RECYCLED_CONTENT);
      List<IPSGuid> depGuids = systemWs.findDependents(guid, filter);
      for (IPSGuid depGuid : depGuids) {
        try {
          String depId = idMapper.getString(depGuid);
          IPSItemSummary itemSummary = itemSummaryService.find(depId, RECYCLED_TYPE);
          summs.add(itemSummary);
        } catch (IPSDataService.DataServiceLoadException e) {
          log.warn(PSExceptionUtils.getMessageForLog(e));
          log.debug(PSExceptionUtils.getDebugMessageForLog(e));
          // continue loop.
        }
      }
    }
    return summs;
  }

  @Override
  public IPSItemSummary findItem(String path) throws IPSDataService.DataServiceLoadException {
    int itemId = getItemIdFromPath(path, RECYCLED_TYPE);
    IPSItemSummary itemSummary = new PSDataItemSummary();
    if (itemId != -1) {
      PSLocator pathLocator = new PSLocator(itemId, -1);
      String guid = idMapper.getString(pathLocator);
      itemSummary = itemSummaryService.find(guid, RECYCLED_TYPE);
    }
    return itemSummary;
  }

  /***
   * Returns a boolean indicating if the specified guid is in the Recycler.
   * @param guid A valid guid to search for, never null
   * @return true if guid is in the recycler, false if not
   */
  @Override
  public boolean isInRecycler(String guid) {
    notEmpty(guid);
    boolean ret = false;
    IPSGuidManager m_gmgr = PSGuidManagerLocator.getGuidMgr();
    PSRelationshipProcessor m_relProc = PSRelationshipProcessor.getInstance();

    try {
      int id = 0;
      try {
        id = ((PSLegacyGuid) m_gmgr.makeGuid(guid)).getContentId();
      } catch (Exception e) {
        id =
            Integer.parseInt(
                guid); // This has been done in case some one case pass content ID directly
      }

      Collection<Integer> ids = new ArrayList<>();
      ids.add(id);

      PSRelationshipFilter filter = new PSRelationshipFilter();

      filter.setDependentIds(ids);
      filter.setCommunityFiltering(false);
      filter.setCategory(PSRelationshipFilter.FILTER_CATEGORY_RECYCLED);

      PSRelationshipSet relSet = m_relProc.getRelationships(filter);

      if (relSet.size() > 0) {
        ret = true;
      }
    } catch (PSCmsException e) {
      // NOTE: We may want to flip this logic and return true on error depending on behavior we see
      // - NC
      log.warn(
          "Unable to confirm if item: {} is in Recycler, assuming not. {}",
          guid,
          PSExceptionUtils.getMessageForLog(e));
      log.debug("Recycler check failed with:", e);
    }

    return ret;
  }

  /***
   * Returns a boolean indicating if the specified guid is in the Recycler.
   * @param guid A valid guid to search for, never null
   * @return true if guid is in the recycler, false if not
   */
  @Override
  public boolean isNavInRecycler(String guid) {
    return isInRecycler(guid);
  }

  /***
   * Returns a boolean indicating if the specified guid is in the Recycler.
   * @param guid A valid guid to search for, never null
   * @return true if guid is in the recycler, false if not
   */
  @Override
  public boolean isInRecycler(IPSGuid guid) {
    return isInRecycler(guid.toString());
  }

  /**
   * Updates relationship of a new relationship type. This is the relationship type parameter
   * supplied via the method.
   *
   * @param relationshipType the relationship type the new relationship will have.
   * @param rel the existing relationship which will be saved with the new relationship type.
   */
  private void updateRelationshipConfigId(String relationshipType, PSRelationship rel)
      throws PSErrorsException {
    log.debug(
        "Saving a new relationship of type: {} and RID of: {}", relationshipType, rel.getId());
    PSRelationshipConfig config =
        PSRelationshipCommandHandler.getRelationshipConfig(relationshipType);
    rel.setConfig(config);
    // if relationship already exist, then delete it else update
    PSRelationshipProcessor relationshipProcessor = PSRelationshipProcessor.getInstance();
    PSRelationship existingRel = relationshipProcessor.checkIfRelationshipAlreadyExists(rel);
    if (existingRel == null) {
      systemWs.saveRelationships(Collections.singletonList(rel));
    }
  }

  private int getItemIdFromPath(String path, String relationshipTypeName) {
    PSRelationshipProcessor processor = PSRelationshipProcessor.getInstance();
    int itemId = -1;
    try {
      itemId =
          processor.getIdByPath(
              PSRelationshipProcessorProxy.RELATIONSHIP_COMPTYPE, path, relationshipTypeName);
    } catch (PSCmsException e) {
      log.error(
          "Error finding properties for item with path: {} Error: {}",
          path,
          PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
    }
    return itemId;
  }

  /**
   * For each parent located, it checks to see if there is a relationship of type recycled content.
   * If there is not, it creates a new relationship of that type so that the {@link
   * com.percussion.pathmanagement.service.impl.PSRecyclePathItemService} can return the items under
   * its path.
   *
   * @param parentGuid the parent locators of the item being deleted.
   */
  private void updateParentFolders(IPSGuid parentGuid, String originalType, String newType)
      throws PSErrorsException, PSErrorException {
    // < 300 are system level folders that would not need
    // to be updated

    if (parentGuid == null || parentGuid.getUUID() < 300) {
      return;
    }

    PSRelationshipFilter filter = new PSRelationshipFilter();
    filter.setDependentId(parentGuid.getUUID());
    List<PSRelationship> rels = systemWs.loadRelationships(filter);
    PSRelationship folderRel = null;
    FoundTypeAndFolderIndex obj = checkForExistingRelType(rels, newType, originalType);
    if (-1 != obj.index) {
      folderRel = rels.get(obj.index);
    }
    if (!obj.foundType && folderRel != null) {
      log.debug(
          "Found a folder with id: {} that needs to be updated to new relationship of type: {}",
          parentGuid.getUUID(),
          newType);
      // If folder has more items, then create new relationship
      // else update existing one.
      PSRelationshipFilter childFilter =
          generateOwnerFilter(folderRel.getDependent().getId(), originalType);
      List<PSRelationship> childRels = systemWs.loadRelationships(childFilter);
      if (childRels.size() > 0) {
        saveNewRelationship(newType, folderRel);
      } else {
        updateRelationshipConfigId(newType, folderRel);
      }
    }
  }

  private void transitionWorkflowItem(PSRelationship rel, int dependentId)
      throws PSValidationException {
    Set<String> ids = new HashSet<>();
    String id = idMapper.getString(rel.getDependent());
    ids.add(id);

    PSItemStateTransition trans = workflowHelper.getTransitions(id);

    // Could be a non workflowable item with no workflow - just skip in that case.
    if (trans != null) {
      boolean foundQuickEditTrigger = false;
      for (String transition : trans.getTransitionTriggers()) {
        if (transition.equalsIgnoreCase(IPSItemWorkflowService.TRANSITION_TRIGGER_EDIT)) {
          foundQuickEditTrigger = true;
        }
      }

      if (foundQuickEditTrigger) {
        log.debug("Found an item that needs to be archived when recycled: {}", dependentId);
        try {
          PSItemStatus status = contentWs.prepareForEdit(idMapper.getGuid(rel.getDependent()));
          PSWebserviceUtils.transitionItem(
              dependentId, IPSItemWorkflowService.TRANSITION_TRIGGER_ARCHIVE, "Recycle", null);
          contentWs.releaseFromEdit(status, true);
        } catch (PSErrorException e) {
          log.error(
              "Error transitioning item to archive with id: {}, Error: {} ",
              dependentId,
              PSExceptionUtils.getMessageForLog(e));
          log.debug(PSExceptionUtils.getDebugMessageForLog(e));
        }
      }
    }
  }

  private FoundTypeAndFolderIndex checkForExistingRelType(
      List<PSRelationship> rels, String checkType, String convertType) {
    boolean foundExistingRel = false;
    int index = 0;
    int foundConvertType = -1;
    for (PSRelationship relationship : rels) {
      if (relationship.getConfig().getName().equalsIgnoreCase(checkType)) {
        foundExistingRel = true;
      } else if (relationship.getConfig().getName().equalsIgnoreCase(convertType)) {
        foundConvertType = index;
      }
      index++;
    }
    return new FoundTypeAndFolderIndex(foundConvertType, foundExistingRel);
  }

  /**
   * Generates a relationship filter based on dependent id.
   *
   * @param dependentId the id of the dependent item :)
   * @param relationshipTypeName the type of relationship to generate with the filter.
   * @return a filter for filtered relationships.
   */
  private PSRelationshipFilter generateDependentFilter(
      int dependentId, String relationshipTypeName) {
    PSRelationshipFilter filter = new PSRelationshipFilter();
    filter.setCommunityFiltering(false);
    filter.setName(relationshipTypeName);
    filter.setDependentId(dependentId);
    return filter;
  }

  /**
   * Generates a relationship filter based on ownerId.
   *
   * @param ownerId the id of the dependent item :)
   * @param relationshipTypeName the type of relationship to generate with the filter.
   * @return a filter for filtered relationships.
   */
  private PSRelationshipFilter generateOwnerFilter(int ownerId, String relationshipTypeName) {
    PSRelationshipFilter filter = new PSRelationshipFilter();
    filter.setCommunityFiltering(false);
    filter.setName(relationshipTypeName);
    filter.setOwnerId(ownerId);
    return filter;
  }

  /**
   * Checks if an item exists in another location with the same name. I.E. it will check if an item
   * in the recycling bin with name 'foo-bar.html' exists under //Sites. Conversely, can be used to
   * check if an item being deleted from //Sites has an item with a name that already exists under
   * //Recycling bin. Needed to determine if a 'foo-bar-1.html' is needed, for example, when sending
   * an item to a new location.
   *
   * <p>This method will return a {@link PSCoreItem} or <code>null</code> if there is no change in
   * path or name. If the name is the same, it means that the destination location does not already
   * contain an item with the same name (and path) and no rename action is necessary. If a different
   * name (or path) is returned than this means a new name is required prior to saving the item to
   * the new location.
   *
   * @param guid the guid of the current item to check against.
   * @param originalRelTypeName the current relationship of the item (i.e. recycled).
   * @return a {@link PSCoreItem} if some information related to the item has changed or <code>null
   *     </code> if there has been no change to the item.
   */
  private void renameIfRequired(IPSGuid guid, String originalRelTypeName, boolean folder)
      throws PSErrorResultsException, PSCmsException {
    RenameTarget target = loadRenameTarget(guid, originalRelTypeName);
    if (target == null) {
      return;
    }
    String folderPaths = target.folderPath();
    log.debug("Folder paths for the loaded item are: {}", folderPaths);
    if (!checkValidPathPrefix(folderPaths)) {
      return;
    }
    boolean isRecycledType = folderPaths.startsWith(RECYCLING_ROOT);
    StringBuilder destination = buildDestinationPath(target.item(), folderPaths, isRecycledType);
    ensureUniqueDestination(destination, isRecycledType, target.item().getContentId());
    persistRenameIfChanged(guid, target.item(), destination, originalRelTypeName, folder);
  }

  /** Item plus its first folder path, fetched once for a rename check. */
  private record RenameTarget(PSCoreItem item, String folderPath) {}

  /**
   * Loads the item that may need a rename, returning <code>null</code> when there is nothing to
   * check (item missing, no folder paths). The folder path is read once here so callers never
   * re-fetch it.
   */
  private RenameTarget loadRenameTarget(IPSGuid guid, String originalRelTypeName)
      throws PSErrorResultsException, PSCmsException {
    List<PSCoreItem> items =
        contentWs.loadItems(
            Collections.singletonList(guid), false, false, false, true, false, originalRelTypeName);
    if (items == null || items.isEmpty()) {
      return null;
    }
    PSCoreItem coreItem = items.get(0);
    List<String> paths = coreItem.getFolderPaths();
    if (paths == null || paths.isEmpty()) {
      return null;
    }
    return new RenameTarget(coreItem, paths.get(0));
  }

  /**
   * Maps the item's current folder path to the destination path in the other tree: items under
   * Recycling resolve back under Sites/Assets, items elsewhere resolve under the Recycling root.
   */
  private StringBuilder buildDestinationPath(
      PSCoreItem coreItem, String folderPaths, boolean isRecycledType) throws PSCmsException {
    StringBuilder sb = new StringBuilder();
    String title = sysTitleOrFallback(coreItem);
    if (isRecycledType) {
      // we strip recycling from prefix
      sb.append(folderPaths.replaceFirst("//Folders/\\$System\\$/Recycling", ""));
      sb.insert(0, "/");
      sb = attachPathPrefix(sb);
    } else {
      sb.append(folderPaths);
      sb = attachPathPrefix(sb);
      if (sb.charAt(1) == '/') {
        sb.replace(0, 1, ""); // remove first slash
      }
      sb.insert(0, RECYCLING_ROOT);
    }
    // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #6359,
    // same as #5898/#5910/#5927/#6325/#6358) — slash appends the item name to the CMS repository path, not an OS path.
    sb.append("/" + title);
    return sb;
  }

  /**
   * Best-effort display title for recycle destination computation.
   * REST-created items can reach recycle with no stored sys_title value
   * (the editor view defaults it from the item name); fall back to a
   * content-id name instead of NPE-ing the recycle (#7582).
   */
  private static String sysTitleOrFallback(PSCoreItem coreItem) throws PSCmsException {
    IPSFieldValue field =
        coreItem.getFieldByName("sys_title") != null
            ? coreItem.getFieldByName("sys_title").getValue()
            : null;
    String title = field != null ? field.getValueAsString() : null;
    if (title == null || title.trim().isEmpty()) {
      title = "item-" + coreItem.getContentId();
    }
    return title;
  }

  /**
   * This code renames the name of the item being restored/recycled -- appending -1, -2 to the file
   * name, etc. There were issues with this when checking against folders, etc. For example, if a
   * folder is moved to the bin and a new folder with same path is created. When this occurs,
   * recycling an item would update the item's parent folders to have a recycled relationship. Since
   * the new folder being recycled has a different content id it was allowed to create the new
   * recycled relationship for the folder with the same name and caused issues in the UI. E.G. the
   * path would display '2 items' but only 1 was displayed due to filtering of items with same name.
   * this code would need to be fixed and the logic updated.
   */
  private void ensureUniqueDestination(StringBuilder sb, boolean isRecycledType, int contentId) {
    String checkType = isRecycledType ? FOLDER_TYPE : RECYCLED_TYPE;
    int idToCheck = getItemIdFromPath(sb.toString(), checkType);
    int counter = 1;
    while (idToCheck != -1 && idToCheck != contentId) {
      appendRenameSuffix(sb, counter);
      log.debug("Checking for item: {} to see if it exists for rename.", sb.toString());
      idToCheck = getItemIdFromPath(sb.toString(), checkType);
      counter++;
    }
  }

  /** Appends the next numeric rename suffix, replacing the previous one when present. */
  private void appendRenameSuffix(StringBuilder sb, int counter) {
    if (counter > 1) {
      int index = sb.lastIndexOf("-");
      sb.replace(index, sb.length(), "");
      sb.append("-" + counter);
    } else {
      sb.append("-" + counter);
    }
  }

  /** Persists the computed destination name when it differs from the item's current title. */
  private void persistRenameIfChanged(
      IPSGuid guid,
      PSCoreItem coreItem,
      StringBuilder destination,
      String originalRelTypeName,
      boolean folder)
      throws PSErrorResultsException, PSCmsException {
    int indexOfName = destination.lastIndexOf("/");
    String newName = destination.substring(indexOfName + 1);
    String newPath = destination.substring(0, indexOfName);
    log.debug("Computed rename destination path: {}", newPath);
    if (!newName.equalsIgnoreCase(sysTitleOrFallback(coreItem))) {
      log.debug("The item will need to be saved as its path or name have changed.");
      PSCoreItem itemToSave = reloadForRename(guid, folder, coreItem);
      itemToSave.setTextField("sys_title", newName);
      if (folder) {
        renameFolder(itemToSave, guid, originalRelTypeName);
      } else {
        contentWs.saveItems(
            Arrays.asList(itemToSave), false, false, (IPSGuid) null, swapRelationshipType(originalRelTypeName));
      }
    }
  }

  /** Reloads the item for edit before a rename; file assets need the full load variant. */
  private PSCoreItem reloadForRename(IPSGuid guid, boolean folder, PSCoreItem coreItem)
      throws PSErrorResultsException, PSCmsException {
    if (folder) {
      return coreItem;
    }
    contentWs.prepareForEdit(guid);
    List<PSCoreItem> items;
    if (coreItem.getItemDefinition().getName().equalsIgnoreCase("percFileAsset")) {
      items = contentWs.loadItems(Collections.singletonList(guid), true, true, false, false);
    } else {
      items = contentWs.loadItems(Collections.singletonList(guid), false, false, false, false);
    }
    return items.get(0);
  }

  /** Swaps the relationship type to the destination tree's type. */
  private String swapRelationshipType(String originalRelTypeName) {
    if (RECYCLED_TYPE.equals(originalRelTypeName)) {
      return FOLDER_TYPE;
    }
    return RECYCLED_TYPE;
  }

  public static boolean checkValidPathPrefix(String sb) throws IllegalArgumentException {
    String currentPath = sb;
    log.debug("Looking for the correct path prefix.  The path is: {}", currentPath);
    if (currentPath.startsWith(SITES)) {
      return true;
    } else if (currentPath.startsWith("//" + ASSETS)) {

      return true;
    } else if (currentPath.startsWith(ASSETS_ROOT)) {

      return true;
    } else if (currentPath.startsWith(FOLDERS)) {
      return true;
    }
    return false;
  }

  public static StringBuilder attachPathPrefix(StringBuilder sb) throws IllegalArgumentException {
    String currentPath = sb.toString();
    log.debug("Looking for the correct path prefix.  The path is: {}", currentPath);
    if (currentPath.startsWith(SITES)) {
      return sb;
    } else if (currentPath.startsWith("//" + ASSETS)) {
      sb.replace(0, 1, ""); // remove the first slash
      // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #6359,
      // same as #5898/#5910/#5927/#6325/#6358) — slash joins the CMS repository prefix, not an OS path.
      return sb.insert(0, FOLDERS + "/" + SYSTEM);
    } else if (currentPath.startsWith(ASSETS_ROOT)) {
      int index = currentPath.indexOf("Assets");
      return sb.replace(0, index - 1, "");
    } else if (currentPath.startsWith(FOLDERS)) {
      return sb.insert(0, FOLDERS);
    } else {
      throw new IllegalArgumentException(
          "Path must start with //Sites, //Folders, or //Recycling.");
    }
  }

  /**
   * Class used to help identify if a particular relationship exists amongst relationships. For
   * example, if looking for a recycled_type relationship, this class can be used to store whether
   * or not that type exists.
   *
   * <p>The index can be used to return the index of the folder_type relationship. -1 can be
   * returned if a folder relationship does not exist.
   */
  private class FoundTypeAndFolderIndex {
    private boolean foundType;
    private int index;

    /**
     * CTOR to set the index and whether or not the relationship type was found.
     *
     * @param index the index of the found folder relationship. -1 if not found.
     * @param foundType <code>true</code> if the relationship type was found.
     */
    FoundTypeAndFolderIndex(int index, boolean foundType) {
      this.foundType = foundType;
      this.index = index;
    }
  }
}
