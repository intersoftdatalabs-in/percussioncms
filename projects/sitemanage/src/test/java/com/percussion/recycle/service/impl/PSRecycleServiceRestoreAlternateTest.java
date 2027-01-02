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
package com.percussion.recycle.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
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
import com.percussion.cms.objectstore.IPSFieldValue;
import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.cms.objectstore.PSCoreItem;
import com.percussion.cms.objectstore.PSItemField;
import com.percussion.cms.objectstore.PSRelationshipFilter;
import com.percussion.cms.objectstore.server.PSRelationshipProcessor;
import com.percussion.design.objectstore.PSLocator;
import com.percussion.design.objectstore.PSRelationship;
import com.percussion.design.objectstore.PSRelationshipConfig;
import com.percussion.fastforward.managednav.IPSManagedNavService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.server.cache.IPSFolderRelationshipCache;
import com.percussion.server.cache.PSFolderRelationshipCache;
import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.share.data.IPSItemSummary;
import com.percussion.share.data.PSDataItemSummary;
import com.percussion.share.service.IPSDataItemSummaryService;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.content.IPSContentWs;
import com.percussion.webservices.system.IPSSystemWs;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * Alternate-target recycle restore (#9919, parent #4530): the recycled relationship is re-owned by
 * the selected live folder before conversion, while a missing target, a self/descendant target,
 * or a destination name-in-use rejects before any mutation so the item stays in the bin.
 */
@ExtendWith(MockitoExtension.class)
class PSRecycleServiceRestoreAlternateTest {

  private static final String RECYCLED = PSRelationshipConfig.TYPE_RECYCLED_CONTENT;
  private static final String FOLDER = PSRelationshipConfig.TYPE_FOLDER_CONTENT;
  private static final String TARGET = "//Folders/$System$/Assets/archive";
  private static final int TARGET_ID = 330;
  private static final int ITEM_ID = 109;

  @Mock private IPSSystemWs systemWs;
  @Mock private IPSIdMapper idMapper;
  @Mock private IPSDataItemSummaryService itemSummaryService;
  @Mock private IPSContentWs contentWs;
  @Mock private IPSWorkflowHelper workflowHelper;
  @Mock private IPSManagedNavService navService;
  @Mock private IPSWidgetAssetRelationshipService widgetAssetRelationshipService;

  private PSRecycleService service;
  private PSRelationshipConfig recycledConfig;
  private PSRelationshipConfig folderConfig;
  private PSRelationshipProcessor processor;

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
    recycledConfig = mock(PSRelationshipConfig.class);
    lenient().when(recycledConfig.getName()).thenReturn(RECYCLED);
    folderConfig = mock(PSRelationshipConfig.class);
    lenient().when(folderConfig.getName()).thenReturn(FOLDER);
    processor = mock(PSRelationshipProcessor.class);
  }

  private PSRelationship recycledRel(int dependentId) {
    PSRelationship rel = mock(PSRelationship.class);
    lenient().when(rel.getDependent()).thenReturn(new PSLocator(dependentId, -1));
    lenient().when(rel.getOwner()).thenReturn(new PSLocator(301, -1));
    lenient().when(rel.getConfig()).thenReturn(recycledConfig);
    lenient().when(rel.getId()).thenReturn(7001);
    return rel;
  }

  private PSCoreItem coreItem(String title, int contentId) throws Exception {
    PSCoreItem item = mock(PSCoreItem.class);
    PSItemField field = mock(PSItemField.class);
    IPSFieldValue value = mock(IPSFieldValue.class);
    lenient().when(value.getValueAsString()).thenReturn(title);
    lenient().when(field.getValue()).thenReturn(value);
    lenient().when(item.getFieldByName("sys_title")).thenReturn(field);
    // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #9919,
    // same as #6359/#6367) — CMS logical repository path, not an OS path.
    lenient()
        .when(item.getFolderPaths())
        .thenReturn(List.of("//Folders/$System$/Recycling/Assets"));
    lenient().when(item.getContentId()).thenReturn(contentId);
    return item;
  }

  /** Stubs the alternate-restore collaborators; {@code collisionId} &lt; 0 leaves the name free. */
  private void stubAlternateRestore(PSRelationship rel, int collisionId) throws Exception {
    lenient().when(idMapper.getGuid(any(PSLocator.class))).thenReturn(new PSLegacyGuid(ITEM_ID, 1));
    lenient()
        .when(systemWs.loadRelationships(any(PSRelationshipFilter.class)))
        .thenAnswer(
            inv -> {
              PSRelationshipFilter filter = inv.getArgument(0);
              // Owner-filtered loads (folder children) see no recycled children in these tests.
              return filter.getOwner() != null ? List.of() : List.of(rel);
            });
    lenient()
        .when(contentWs.getIdByPath(anyString(), anyString()))
        .thenAnswer(
            inv -> {
              String path = inv.getArgument(0);
              if (TARGET.equals(path)) {
                return new PSLegacyGuid(TARGET_ID, -1);
              }
              return collisionId < 0 ? null : new PSLegacyGuid(collisionId, -1);
            });
    lenient()
        .when(contentWs.findPathIds(TARGET))
        .thenReturn(List.of(new PSLegacyGuid(301, -1), new PSLegacyGuid(TARGET_ID, -1)));
    PSCoreItem loadedItem = coreItem("qa9919itm", ITEM_ID);
    lenient()
        .when(
            contentWs.loadItems(
                anyList(), anyBoolean(), anyBoolean(), anyBoolean(), anyBoolean(), anyBoolean(),
                eq(RECYCLED)))
        .thenReturn(List.of(loadedItem));
    lenient().when(processor.getIdByPath(anyString(), anyString(), anyString())).thenReturn(-1);
  }

  private java.util.List<MockedStatic<?>> openStatics(IPSFolderRelationshipCache cache) {
    MockedStatic<PSRelationshipProcessor> procStatic = mockStatic(PSRelationshipProcessor.class);
    procStatic.when(PSRelationshipProcessor::getInstance).thenReturn(processor);
    MockedStatic<PSRelationshipCommandHandler> cmdStatic =
        mockStatic(PSRelationshipCommandHandler.class);
    cmdStatic
        .when(() -> PSRelationshipCommandHandler.getRelationshipConfig(FOLDER))
        .thenReturn(folderConfig);
    MockedStatic<PSFolderRelationshipCache> cacheStatic = mockStatic(PSFolderRelationshipCache.class);
    cacheStatic.when(PSFolderRelationshipCache::getInstance).thenReturn(cache);
    return List.of(procStatic, cmdStatic, cacheStatic);
  }

  private static void closeStatics(List<MockedStatic<?>> statics) {
    statics.forEach(MockedStatic::close);
  }

  private IPSFolderRelationshipCache cache() {
    IPSFolderRelationshipCache cache = mock(IPSFolderRelationshipCache.class);
    lenient().when(cache.getParentLocators(any(PSLocator.class))).thenReturn(List.of());
    return cache;
  }

  @Test
  void restoreItemToTargetReownersRelationshipAndConvertsToFolderType() throws Exception {
    PSRelationship rel = recycledRel(ITEM_ID);
    stubAlternateRestore(rel, -1);
    when(idMapper.getContentId("1-101-9")).thenReturn(ITEM_ID);

    var statics = openStatics(cache());
    try {
      service.restoreItem("1-101-9", TARGET + "/");
    } finally {
      closeStatics(statics);
    }

    ArgumentCaptor<PSLocator> ownerCaptor = ArgumentCaptor.forClass(PSLocator.class);
    verify(rel).setOwner(ownerCaptor.capture());
    assertEquals(TARGET_ID, ownerCaptor.getValue().getId());
    verify(rel).setConfig(folderConfig);
    verify(systemWs).saveRelationships(anyList());
  }

  @Test
  void restoreFolderToTargetReownersFolderRelationship() throws Exception {
    PSRelationship rel = recycledRel(ITEM_ID);
    stubAlternateRestore(rel, -1);
    lenient().when(idMapper.getContentId("1-101-8")).thenReturn(ITEM_ID);

    var statics = openStatics(cache());
    try {
      service.restoreFolder("1-101-8", TARGET);
    } finally {
      closeStatics(statics);
    }

    ArgumentCaptor<PSLocator> ownerCaptor = ArgumentCaptor.forClass(PSLocator.class);
    verify(rel).setOwner(ownerCaptor.capture());
    assertEquals(TARGET_ID, ownerCaptor.getValue().getId());
    verify(rel).setConfig(folderConfig);
  }

  @Test
  void restoreItemToMissingTargetRejectsBeforeMutation() throws Exception {
    when(idMapper.getContentId("1-101-9")).thenReturn(ITEM_ID);
    when(contentWs.getIdByPath(TARGET, FOLDER)).thenReturn(null);

    IllegalArgumentException thrown =
        assertThrows(
            IllegalArgumentException.class, () -> service.restoreItem("1-101-9", TARGET));
    assertTrue(thrown.getMessage().contains(TARGET));
    verify(systemWs, never()).saveRelationships(anyList());
  }

  @Test
  void restoreItemToTargetInsideItselfRejectsBeforeMutation() throws Exception {
    when(idMapper.getContentId("1-101-9")).thenReturn(ITEM_ID);
    when(contentWs.getIdByPath(TARGET, FOLDER)).thenReturn(new PSLegacyGuid(TARGET_ID, -1));
    when(contentWs.findPathIds(TARGET))
        .thenReturn(List.of(new PSLegacyGuid(ITEM_ID, -1), new PSLegacyGuid(TARGET_ID, -1)));

    IllegalArgumentException thrown =
        assertThrows(
            IllegalArgumentException.class, () -> service.restoreItem("1-101-9", TARGET));
    assertTrue(thrown.getMessage().contains("Target folder"));
    verify(systemWs, never()).saveRelationships(anyList());
  }

  @Test
  void restoreItemToOccupiedTargetRejectsBeforeMutation() throws Exception {
    PSRelationship rel = recycledRel(ITEM_ID);
    stubAlternateRestore(rel, 999);
    when(idMapper.getContentId("1-101-9")).thenReturn(ITEM_ID);

    IllegalStateException thrown =
        assertThrows(IllegalStateException.class, () -> service.restoreItem("1-101-9", TARGET));
    assertTrue(thrown.getMessage().contains("Destination already contains"));
    verify(rel, never()).setOwner(any(PSLocator.class));
    verify(systemWs, never()).saveRelationships(anyList());
  }
}
