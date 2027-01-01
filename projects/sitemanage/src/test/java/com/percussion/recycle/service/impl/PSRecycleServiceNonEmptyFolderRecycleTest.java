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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.recycle.service.impl;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.cms.handlers.PSRelationshipCommandHandler;
import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.cms.objectstore.PSRelationshipFilter;
import com.percussion.cms.objectstore.server.PSRelationshipProcessor;
import com.percussion.design.objectstore.PSLocator;
import com.percussion.design.objectstore.PSRelationship;
import com.percussion.design.objectstore.PSRelationshipConfig;
import com.percussion.fastforward.managednav.IPSManagedNavService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.server.PSRequest;
import com.percussion.server.cache.PSFolderRelationshipCache;
import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.services.legacy.IPSCmsContentSummaries;
import com.percussion.services.legacy.PSCmsContentSummariesLocator;
import com.percussion.servlets.PSSecurityFilter;
import com.percussion.share.data.PSDataItemSummary;
import com.percussion.share.service.IPSDataItemSummaryService;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.content.IPSContentWs;
import com.percussion.webservices.system.IPSSystemWs;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * Recycling a non-empty folder must recycle the folder itself together with its contents (#9809).
 * The legacy guard converted the folder relationship only when the folder started empty (or
 * navon-only), so a folder with normal child items stayed live in its parent listing while its
 * children were recycled.
 */
@ExtendWith(MockitoExtension.class)
class PSRecycleServiceNonEmptyFolderRecycleTest {

  private static final String FOLDER = PSRelationshipConfig.TYPE_FOLDER_CONTENT;
  private static final String RECYCLED = PSRelationshipConfig.TYPE_RECYCLED_CONTENT;
  // All ids < 300 so updateParentFolders short-circuits (system-folder guard).
  private static final int FOLDER_ID = 250;
  private static final int LEAF_CHILD_ID = 251;
  private static final int SUBFOLDER_ID = 252;
  private static final String FOLDER_PATH = "//Folders/$System$/Assets/qa-nonempty-folder";

  @Mock private IPSSystemWs systemWs;
  @Mock private IPSIdMapper idMapper;
  @Mock private IPSDataItemSummaryService itemSummaryService;
  @Mock private IPSContentWs contentWs;
  @Mock private IPSWorkflowHelper workflowHelper;
  @Mock private IPSManagedNavService navService;
  @Mock private IPSWidgetAssetRelationshipService widgetAssetRelationshipService;

  private PSRecycleService service;
  private PSRelationshipConfig folderConfig;
  private PSRelationshipConfig recycledConfig;

  @BeforeEach
  void setUp() {
    service =
        new PSRecycleService(
            systemWs,
            idMapper,
            itemSummaryService,
            contentWs,
            workflowHelper,
            navService,
            widgetAssetRelationshipService);
    folderConfig = mock(PSRelationshipConfig.class);
    lenient().when(folderConfig.getName()).thenReturn(FOLDER);
    recycledConfig = mock(PSRelationshipConfig.class);
    lenient().when(recycledConfig.getName()).thenReturn(RECYCLED);
  }

  @Test
  void recycleFolder_withLeafChild_recyclesChildAndFolder() throws Exception {
    IPSGuid folderGuid = new PSLegacyGuid(FOLDER_ID, 1);
    PSRelationship folderRel = relMock(FOLDER_ID, 7001, folderConfig);
    PSRelationship childRel = relMock(LEAF_CHILD_ID, 7002, folderConfig);

    stubCommon(
        Map.of(FOLDER_ID, List.of(childRel)),
        Map.of(FOLDER_ID, folderRel, LEAF_CHILD_ID, childRel),
        Map.of(LEAF_CHILD_ID, 301L),
        Set.of());

    runRecycleFolder(folderGuid);

    verify(childRel).setConfig(recycledConfig);
    verify(folderRel).setConfig(recycledConfig);
    verify(systemWs, never()).deleteRelationships(anyList());
  }

  @Test
  void recycleFolder_withSubfolder_recyclesSubfolderAndFolder() throws Exception {
    IPSGuid folderGuid = new PSLegacyGuid(FOLDER_ID, 1);
    PSRelationship folderRel = relMock(FOLDER_ID, 7001, folderConfig);
    PSRelationship subfolderRel = relMock(SUBFOLDER_ID, 7003, folderConfig);

    stubCommon(
        Map.of(FOLDER_ID, List.of(subfolderRel), SUBFOLDER_ID, List.of()),
        Map.of(FOLDER_ID, folderRel, SUBFOLDER_ID, subfolderRel),
        Map.of(SUBFOLDER_ID, 101L),
        Set.of());

    runRecycleFolder(folderGuid);

    verify(subfolderRel).setConfig(recycledConfig);
    verify(folderRel).setConfig(recycledConfig);
  }

  @Test
  void recycleFolder_whenChildRemainsLive_leavesFolderLive() throws Exception {
    IPSGuid folderGuid = new PSLegacyGuid(FOLDER_ID, 1);
    PSRelationship folderRel = relMock(FOLDER_ID, 7001, folderConfig);
    PSRelationship childRel = relMock(LEAF_CHILD_ID, 7002, folderConfig);

    // The owner query still finds a live FOLDER relationship for the child after the recycle
    // attempt (partial failure): the folder must stay live so the remaining child is visible
    // and the operation can be retried.
    stubCommon(
        Map.of(FOLDER_ID, List.of(childRel)),
        Map.of(FOLDER_ID, folderRel, LEAF_CHILD_ID, childRel),
        Map.of(LEAF_CHILD_ID, 301L),
        Set.of(FOLDER_ID));

    runRecycleFolder(folderGuid);

    verify(folderRel, never()).setConfig(any());
  }

  @Test
  void recycleFolder_whenAlreadyRecycled_isIdempotentNoOp() throws Exception {
    IPSGuid folderGuid = new PSLegacyGuid(FOLDER_ID, 1);
    PSRelationship recycledRel = relMock(FOLDER_ID, 7001, recycledConfig);

    stubCommon(
        Map.of(FOLDER_ID, List.of()),
        Map.of(FOLDER_ID, recycledRel),
        Map.of(),
        Set.of());

    runRecycleFolder(folderGuid);

    verify(recycledRel, never()).setConfig(any());
    verify(systemWs, never()).deleteRelationships(anyList());
  }

  private PSRelationship relMock(int dependentId, int relId, PSRelationshipConfig config) {
    PSRelationship rel = mock(PSRelationship.class);
    lenient().when(rel.getDependent()).thenReturn(new PSLocator(dependentId, 1));
    lenient().when(rel.getConfig()).thenReturn(config);
    lenient().when(rel.getId()).thenReturn(relId);
    lenient().when(rel.getGuid()).thenReturn(new PSLegacyGuid(relId, 1));
    return rel;
  }

  /**
   * Stubs the collaborators shared by every scenario. {@code dependentRels} answers the
   * dependent-filter loads (the folder's own relationship and each child's), while {@code
   * remainingLiveOwners} answers the owner-filter load used to detect children that are still
   * live after the recycle loop.
   */
  private void stubCommon(
      Map<Integer, List<PSRelationship>> childrenByParent,
      Map<Integer, PSRelationship> dependentRels,
      Map<Integer, Long> contentTypeById,
      Set<Integer> remainingLiveOwners)
      throws Exception {
    childrenByParentStatic = childrenByParent;
    contentTypeByIdStatic = contentTypeById;
    lenient().when(idMapper.getContentId(any(IPSGuid.class)))
        .thenAnswer(inv -> ((IPSGuid) inv.getArgument(0)).getUUID());
    lenient().when(idMapper.getGuid(any(PSLocator.class)))
        .thenAnswer(inv -> new PSLegacyGuid(((PSLocator) inv.getArgument(0)).getId(), 1));
    lenient().when(idMapper.getString(any(IPSGuid.class)))
        .thenAnswer(inv -> inv.getArgument(0).toString());
    lenient().when(idMapper.getString(any(PSLocator.class)))
        .thenAnswer(inv -> String.valueOf(((PSLocator) inv.getArgument(0)).getId()));

    PSDataItemSummary summary = new PSDataItemSummary();
    summary.setFolderPaths(List.of(FOLDER_PATH));
    lenient().when(itemSummaryService.find(anyString(), eq(FOLDER))).thenReturn(summary);
    lenient().when(contentWs.findPathIds(anyString())).thenReturn(Collections.emptyList());
    lenient()
        .when(
            contentWs.loadItems(
                anyList(), anyBoolean(), anyBoolean(), anyBoolean(), anyBoolean(), anyBoolean(),
                anyString()))
        .thenReturn(List.of());
    lenient().when(workflowHelper.getTransitions(anyString())).thenReturn(null);
    lenient().when(workflowHelper.isAsset(anyString())).thenReturn(false);
    lenient().when(navService.getNavonContentTypeIds()).thenReturn(List.of());

    lenient().when(systemWs.loadRelationships(any(PSRelationshipFilter.class)))
        .thenAnswer(
            inv -> {
              PSRelationshipFilter filter = inv.getArgument(0);
              if (filter.getOwner() != null) {
                return remainingLiveOwners.contains(filter.getOwner().getId())
                    ? List.of(dependentRels.get(LEAF_CHILD_ID))
                    : List.of();
              }
              if (filter.getDependent() != null) {
                PSRelationship rel = dependentRels.get(filter.getDependent().getId());
                return rel == null ? List.of() : List.of(rel);
              }
              return List.of();
            });
  }

  private void runRecycleFolder(IPSGuid folderGuid) throws Exception {
    PSFolderRelationshipCache cache = mock(PSFolderRelationshipCache.class);
    lenient().when(cache.getChildren(any(PSLocator.class), any()))
        .thenAnswer(
            inv -> {
              PSLocator parent = inv.getArgument(0);
              return childrenByParentStatic.getOrDefault(parent.getId(), List.of());
            });
    pendingCache = cache;

    IPSCmsContentSummaries summaries = mock(IPSCmsContentSummaries.class);
    lenient().when(summaries.loadComponentSummary(any(Integer.class)))
        .thenAnswer(
            inv -> {
              PSComponentSummary summ = new PSComponentSummary();
              summ.setContentTypeId(contentTypeByIdStatic.getOrDefault(inv.getArgument(0), 301L));
              return summ;
            });
    pendingSummaries = summaries;

    PSRelationshipProcessor processor = mock(PSRelationshipProcessor.class);
    lenient().when(processor.checkIfRelationshipAlreadyExists(any())).thenReturn(null);
    lenient().when(processor.getRelationshipList(any())).thenReturn(List.of());

    PSRequest request = mock(PSRequest.class);
    lenient().when(request.getServletRequest()).thenReturn(mock(HttpServletRequest.class));

    try (MockedStatic<PSFolderRelationshipCache> cacheStatic =
            mockStatic(PSFolderRelationshipCache.class);
        MockedStatic<PSRelationshipCommandHandler> cmdStatic =
            mockStatic(PSRelationshipCommandHandler.class);
        MockedStatic<PSRelationshipProcessor> procStatic =
            mockStatic(PSRelationshipProcessor.class);
        MockedStatic<PSCmsContentSummariesLocator> summariesStatic =
            mockStatic(PSCmsContentSummariesLocator.class);
        MockedStatic<PSSecurityFilter> securityStatic = mockStatic(PSSecurityFilter.class)) {
      cacheStatic.when(PSFolderRelationshipCache::getInstance).thenReturn(pendingCache);
      cmdStatic.when(() -> PSRelationshipCommandHandler.getRelationshipConfig(anyString()))
          .thenReturn(recycledConfig);
      procStatic.when(PSRelationshipProcessor::getInstance).thenReturn(processor);
      summariesStatic.when(PSCmsContentSummariesLocator::getObjectManager).thenReturn(pendingSummaries);
      securityStatic.when(PSSecurityFilter::getCurrentRequest).thenReturn(request);

      service.recycleFolder(folderGuid);
    }
  }

  // Stash set by stubCommon/runRecycleFolder so the mocked-static answers can read them.
  private Map<Integer, List<PSRelationship>> childrenByParentStatic = Map.of();
  private Map<Integer, Long> contentTypeByIdStatic = Map.of();
  private PSFolderRelationshipCache pendingCache;
  private IPSCmsContentSummaries pendingSummaries;
}
