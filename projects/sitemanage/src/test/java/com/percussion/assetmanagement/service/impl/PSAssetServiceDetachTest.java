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

package com.percussion.assetmanagement.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.dao.IPSAssetDao;
import com.percussion.assetmanagement.data.PSAsset;
import com.percussion.assetmanagement.data.PSAssetSummary;
import com.percussion.assetmanagement.data.PSAssetWidgetRelationship;
import com.percussion.assetmanagement.data.PSAssetWidgetRelationship.PSAssetResourceType;
import com.percussion.assetmanagement.service.IPSAssetService.PSAssetServiceException;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.cms.objectstore.PSCoreItem;
import com.percussion.design.objectstore.PSLocator;
import com.percussion.cms.objectstore.server.PSItemDefManager;
import com.percussion.itemmanagement.service.IPSItemService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.pagemanagement.service.IPSWidgetService;
import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.data.PSAbstractPersistantObject;
import com.percussion.share.service.IPSDataItemSummaryService;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.IPSNameGenerator;
import com.percussion.user.service.IPSUserService;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.content.IPSContentDesignWs;
import com.percussion.webservices.content.IPSContentWs;
import com.percussion.workflow.service.IPSSteppedWorkflowMetadata;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

/**
 * Service-level contract for {@link PSAssetService#detachSharedContent} (Spec 998 Phase 4 / #8969,
 * live-cell verification #9099): detaching copies the shared asset under a generated local name,
 * places the copy on the local-content workflow, clears only this widget's shared relationship
 * (the shared asset item is never deleted), and recreates the relationship as local against the
 * copy. Collaborators are mocked (same construction pattern as {@code
 * PSAssetServiceLogicalPathsTest}); repository-level copy/workflow semantics are proven live by
 * the Playwright widget-asset-detach spec against the H2 QA cell.
 */
@Tag("UnitTest")
class PSAssetServiceDetachTest {

  private static final String OWNER_ID = "1-101-7";
  private static final String SHARED_ID = "1-101-55";
  private static final String NEW_ID = "1-101-200";
  private static final String WIDGET_TYPE = "percRichText";
  private static final long WIDGET_ID = 100L;

  private IPSIdMapper idMapper;
  private IPSPageService pageService;
  private IPSAssetDao assetDao;
  private IPSWidgetAssetRelationshipService widgetAssetRelationshipService;
  private IPSNameGenerator nameGenerator;
  private IPSContentWs contentWs;
  private IPSItemWorkflowService itemWorkflowService;
  private PSAssetService assetService;

  private PSAsset sharedAsset;
  private PSAsset copyAsset;

  @BeforeEach
  void setUp() throws Exception {
    idMapper = mock(IPSIdMapper.class);
    pageService = mock(IPSPageService.class);
    IPSDataItemSummaryService dataItemSummaryService = mock(IPSDataItemSummaryService.class);
    assetDao = mock(IPSAssetDao.class);
    widgetAssetRelationshipService = mock(IPSWidgetAssetRelationshipService.class);
    nameGenerator = mock(IPSNameGenerator.class);
    contentWs = mock(IPSContentWs.class);
    itemWorkflowService = mock(IPSItemWorkflowService.class);

    assetService =
        new PSAssetService(
            idMapper,
            pageService,
            mock(IPSTemplateService.class),
            mock(IPSWidgetService.class),
            mock(IPSContentDesignWs.class),
            assetDao,
            dataItemSummaryService,
            widgetAssetRelationshipService,
            mock(PSItemDefManager.class),
            mock(IPSWorkflowService.class),
            nameGenerator,
            mock(IPSFolderHelper.class),
            contentWs,
            itemWorkflowService,
            mock(PSAssetUploadFolderPathMap.class),
            mock(IPSUserService.class),
            mock(IPSSteppedWorkflowMetadata.class),
            mock(IPSItemService.class));

    sharedAsset = new PSAsset();
    sharedAsset.setId(SHARED_ID);
    sharedAsset.setName("shared-hero");
    sharedAsset.setType("percSimpleTextAsset");
    sharedAsset.setFolderPaths(List.of("//Folders/$System$/Assets/SiteA/shared"));
    sharedAsset.getFields().put("text", "hello");

    copyAsset = new PSAsset();
    copyAsset.setId(NEW_ID);
    copyAsset.setName("NewCopy");
    copyAsset.setType("percSimpleTextAsset");
    copyAsset.setFolderPaths(List.of("//Folders/$System$/Assets/SiteA/shared"));

    when(assetDao.find(SHARED_ID)).thenReturn(sharedAsset);
    when(assetDao.find(NEW_ID)).thenReturn(copyAsset);
    when(assetDao.save(any(PSAsset.class))).thenAnswer(invocation -> invocation.getArgument(0));

    PSPage ownerPage = mock(PSPage.class);
    when(pageService.find(OWNER_ID)).thenReturn(ownerPage);
    when(pageService.load(OWNER_ID)).thenReturn(ownerPage);

    when(dataItemSummaryService.find(anyString()))
        .thenAnswer(
            invocation -> {
              PSAssetSummary summary = new PSAssetSummary();
              summary.setId(invocation.getArgument(0));
              return summary;
            });

    when(idMapper.getGuid(SHARED_ID)).thenReturn(new PSLegacyGuid(55, 1));
    when(idMapper.getString(any(PSLocator.class))).thenReturn(NEW_ID);
    when(idMapper.getItemGuid(NEW_ID)).thenReturn(new PSLegacyGuid(200, 1));
    when(nameGenerator.generateLocalContentName()).thenReturn("local-copy-1");
    when(itemWorkflowService.getLocalContentWorkflowId()).thenReturn(7);

    PSCoreItem coreItem = mock(PSCoreItem.class);
    when(coreItem.getLocator()).thenReturn(new PSLocator(200, 1));
    when(contentWs.newCopies(any(), any(), eq("NewCopy"), eq(false))).thenReturn(List.of(coreItem));

    when(widgetAssetRelationshipService.createAssetWidgetRelationship(
            any(PSAbstractPersistantObject.class),
            any(PSAssetSummary.class),
            anyString(),
            isNull(),
            any(PSAssetResourceType.class),
            eq(0),
            isNull(),
            eq(-1)))
        .thenReturn("0-19-2307");
  }

  private PSAssetWidgetRelationship sharedRelationship() {
    PSAssetWidgetRelationship awRel =
        new PSAssetWidgetRelationship(OWNER_ID, WIDGET_ID, WIDGET_TYPE, SHARED_ID, 0);
    awRel.setResourceType(PSAssetResourceType.shared);
    return awRel;
  }

  @Test
  void detachSharedContent_copiesAssignsLocalWorkflowAndRecreatesRelationshipAsLocal()
      throws Exception {
    PSAssetWidgetRelationship awRel = sharedRelationship();

    String result = assetService.detachSharedContent(awRel);

    assertEquals("1-101-200", result);
    assertEquals(NEW_ID, awRel.getAssetId());
    assertEquals(PSAssetResourceType.local, awRel.getResourceType());

    // Only the shared original is copied, into its own folder, as "NewCopy".
    ArgumentCaptor<List<IPSGuid>> guidsCaptor = ArgumentCaptor.forClass(List.class);
    ArgumentCaptor<List<String>> pathsCaptor = ArgumentCaptor.forClass(List.class);
    verify(contentWs).newCopies(guidsCaptor.capture(), pathsCaptor.capture(), eq("NewCopy"), eq(false));
    assertEquals(1, guidsCaptor.getValue().size());
    assertEquals(55, guidsCaptor.getValue().get(0).getUUID());
    assertEquals(List.of("//Folders/$System$/Assets/SiteA/shared"), pathsCaptor.getValue());

    // Copy() names the copy with the generated local-content name; the detach
    // workflow assignment then puts it on the local-content workflow (7).
    assertEquals("local-copy-1", copyAsset.getName());
    assertEquals("local-copy-1", copyAsset.getFields().get("sys_title"));
    assertEquals("7", copyAsset.getFields().get("sys_workflowid"));
    verify(itemWorkflowService, times(2)).checkOut(NEW_ID);
    verify(itemWorkflowService, times(2)).checkIn(NEW_ID);
    verify(itemWorkflowService).getLocalContentWorkflowId();

    // Only this widget's shared relationship is cleared; the shared asset item
    // itself is never deleted or otherwise mutated.
    verify(widgetAssetRelationshipService).clearAssetFromWidget(OWNER_ID, SHARED_ID, "100");
    verify(assetDao, never()).remove(anyString());
    assertEquals("shared-hero", sharedAsset.getName());
    assertEquals("hello", sharedAsset.getFields().get("text"));

    // Relationship recreated against the copy as local content.
    ArgumentCaptor<PSAssetSummary> assetCaptor = ArgumentCaptor.forClass(PSAssetSummary.class);
    ArgumentCaptor<PSAssetResourceType> typeCaptor =
        ArgumentCaptor.forClass(PSAssetResourceType.class);
    verify(widgetAssetRelationshipService)
        .createAssetWidgetRelationship(
            any(PSAbstractPersistantObject.class),
            assetCaptor.capture(),
            eq("100"),
            isNull(),
            typeCaptor.capture(),
            eq(0),
            isNull(),
            eq(-1));
    assertEquals(NEW_ID, assetCaptor.getValue().getId());
    assertEquals(PSAssetResourceType.local, typeCaptor.getValue());
  }

  @Test
  void detachSharedContent_rejectsNullRelationship() throws Exception {
    assertThrows(PSAssetServiceException.class, () -> assetService.detachSharedContent(null));
    verify(contentWs, never()).newCopies(any(), any(), any(), eq(false));
    verify(widgetAssetRelationshipService, never()).clearAssetFromWidget(any(), any(), any());
  }

  @Test
  void detachSharedContent_rejectsMissingAssetId() throws Exception {
    PSAssetWidgetRelationship awRel = new PSAssetWidgetRelationship();

    assertThrows(PSAssetServiceException.class, () -> assetService.detachSharedContent(awRel));
    verify(contentWs, never()).newCopies(any(), any(), any(), eq(false));
  }

  @Test
  void detachSharedContent_rejectsLocalRelationship() throws Exception {
    PSAssetWidgetRelationship awRel =
        new PSAssetWidgetRelationship(OWNER_ID, WIDGET_ID, WIDGET_TYPE, SHARED_ID, 0);
    // resourceType defaults to local: detach requires shared content.

    assertThrows(PSAssetServiceException.class, () -> assetService.detachSharedContent(awRel));
    verify(contentWs, never()).newCopies(any(), any(), any(), eq(false));
    verify(widgetAssetRelationshipService, never()).clearAssetFromWidget(any(), any(), any());
  }
}
