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
package com.percussion.assetmanagement.web.service;

import static com.percussion.design.objectstore.PSRelationshipConfig.TYPE_FOLDER_CONTENT;
import static com.percussion.design.objectstore.PSRelationshipConfig.TYPE_RECYCLED_CONTENT;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.percussion.activity.service.IPSActivityService;
import com.percussion.assetmanagement.data.PSAsset;
import com.percussion.assetmanagement.data.PSAssetDropCriteria;
import com.percussion.assetmanagement.data.PSAssetDropCriteriaList;
import com.percussion.assetmanagement.data.PSAssetEditUrlRequest;
import com.percussion.assetmanagement.data.PSAssetEditor;
import com.percussion.assetmanagement.data.PSAssetEditorList;
import com.percussion.assetmanagement.data.PSAssetFolderRelationship;
import com.percussion.assetmanagement.data.PSAssetSummary;
import com.percussion.assetmanagement.data.PSAssetWidgetRelationship;
import com.percussion.assetmanagement.data.PSContentEditCriteria;
import com.percussion.assetmanagement.data.PSInspectedElementsData;
import com.percussion.assetmanagement.data.PSClearOrphanAssetsResult;
import com.percussion.assetmanagement.data.PSOrphanAssetsSummary;
import com.percussion.assetmanagement.data.PSOrphanedAssetSummary;
import com.percussion.assetmanagement.forms.service.IPSFormDataService;
import com.percussion.assetmanagement.service.IPSAssetService;
import com.percussion.assetmanagement.service.IPSAssetService.PSAssetServiceException;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.assetmanagement.service.impl.PSAssetRestService;
import com.percussion.assetmanagement.service.impl.PSPreviewPageUtils;
import com.percussion.cms.objectstore.server.PSItemDefManager;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.data.PSWidgetContentType;
import com.percussion.pagemanagement.data.PSWidgetContentTypeList;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.recycle.service.IPSRecycleService;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.data.PSNoContent;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.share.validation.PSValidationErrors;
import com.percussion.webservices.content.IPSContentWs;
import jakarta.ws.rs.WebApplicationException;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import org.mockito.MockedStatic;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * Behavioral tests for {@link PSAssetRestService} (issue #9129): delegation and error translation
 * for the asset REST endpoints, delete/force-delete/purge semantics (validation, recycle vs purge),
 * remove authorization checks, restore path checks, and relationship/summary mapping.
 */
@Tag("UnitTest")
@ExtendWith(MockitoExtension.class)
class PSAssetRestServiceTest {

  @Mock private IPSAssetService assetService;
  @Mock private IPSItemWorkflowService itemWorkflowService;
  @Mock private IPSWidgetAssetRelationshipService widgetAssetRelationshipService;
  @Mock private IPSWorkflowHelper workflowHelper;
  @Mock private IPSFormDataService formDataService;
  @Mock private IPSIdMapper idMapper;
  @Mock private IPSActivityService activityService;
  @Mock private IPSPageService pageService;
  @Mock private PSItemDefManager itemDefManager;
  @Mock private IPSTemplateService templateService;
  @Mock private IPSContentWs contentWs;
  @Mock private IPSRecycleService recycleService;
  @Mock private IPSFolderHelper folderHelper;

  private PSAssetRestService restService;

  @BeforeEach
  void setUp() {
    restService =
        new PSAssetRestService(
            assetService,
            itemWorkflowService,
            widgetAssetRelationshipService,
            workflowHelper,
            formDataService,
            idMapper,
            activityService,
            pageService,
            itemDefManager,
            templateService,
            contentWs,
            recycleService,
            folderHelper);
  }

  @Test
  void createAssetWidgetRelationshipDelegates() throws Exception {
    var rel = new PSAssetWidgetRelationship();
    when(assetService.createAssetWidgetRelationship(rel)).thenReturn("rel-1");

    assertEquals("rel-1", restService.createAssetWidgetRelationship(rel));
  }

  @Test
  void createAssetWidgetRelationshipWrapsDataServiceFailure() throws Exception {
    var rel = new PSAssetWidgetRelationship();
    when(assetService.createAssetWidgetRelationship(rel))
        .thenThrow(new PSDataServiceException("create failed"));

    WebApplicationException thrown =
        assertThrows(
            WebApplicationException.class, () -> restService.createAssetWidgetRelationship(rel));

    assertEquals("create failed", thrown.getMessage());
  }

  @Test
  void promoteAssetWidgetDelegates() throws Exception {
    var rel = new PSAssetWidgetRelationship();
    var noContent = new PSNoContent("promoted");
    when(assetService.promoteAssetWidget(rel)).thenReturn(noContent);

    assertSame(noContent, restService.promoteAssetWidget(rel));
  }

  @Test
  void updateAssetWidgetRelationshipWrapsFailureAsInternalServerError() throws Exception {
    var rel = new PSAssetWidgetRelationship();
    when(assetService.updateAssetWidgetRelationship(rel))
        .thenThrow(new PSAssetServiceException("update failed"));

    WebApplicationException thrown =
        assertThrows(
            WebApplicationException.class, () -> restService.updateAssetWidgetRelationship(rel));

    assertEquals(500, thrown.getResponse().getStatus());
  }

  @Test
  void deleteAssetWidgetRelationshipClearsAndReturnsRelationship() throws Exception {
    var rel = new PSAssetWidgetRelationship();

    PSAssetWidgetRelationship result = restService.deleteAssetWidgetRelationship(rel);

    assertSame(rel, result);
    verify(assetService).clearAssetWidgetRelationship(rel);
  }

  @Test
  void updateInspectedElementsDelegatesAndReturnsSuccess() throws Exception {
    var data = new PSInspectedElementsData();
    when(assetService.updateInspectedElements(data)).thenReturn(List.of());

    PSNoContent result = restService.updateInspectedElements(data);

    assertEquals(
        "Successfully created new assets and associated them with the owner.", result.getOperation());
    verify(assetService).updateInspectedElements(data);
  }

  private PSAssetWidgetRelationship orphanRel(String ownerId, String assetId, long widgetId, int relationshipId) {
    var rel = new PSAssetWidgetRelationship();
    rel.setOwnerId(ownerId);
    rel.setAssetId(assetId);
    rel.setWidgetName("percImageAsset");
    rel.setWidgetId(widgetId);
    rel.setRelationshipId(relationshipId);
    return rel;
  }

  @Test
  void clearOrphanRelationshipsReportsPerItemSuccessAndFailure() throws Exception {
    var rel1 = orphanRel("page-1", "a1", 7L, 11);
    var rel2 = orphanRel("page-2", "a2", 8L, 12);
    var summary = new PSOrphanAssetsSummary();
    summary.setAssetWidgetRelationship(List.of(rel1, rel2));
    when(itemWorkflowService.isModifiableByUser("page-1")).thenReturn(true);
    when(itemWorkflowService.isModifiableByUser("page-2")).thenReturn(true);
    doThrow(new PSAssetServiceException("clear failed"))
        .when(assetService)
        .clearOrphanAssetWidgetRelationship(rel1);

    PSClearOrphanAssetsResult result = restService.clearOrphanAssetsWidgetRelationships(summary);

    // Both items are attempted: a failure on one never silently skips or sinks the others.
    // The relationship-only clear is used so orphan cleanup never deletes the asset (Codex P1).
    verify(assetService).clearOrphanAssetWidgetRelationship(rel1);
    verify(assetService).clearOrphanAssetWidgetRelationship(rel2);
    verify(assetService, never()).clearAssetWidgetRelationship(any());
    assertEquals(1, result.getClearedCount());
    assertEquals(1, result.getFailedCount());
    assertEquals(2, result.getResults().size());
    var failed = result.getResults().get(0);
    assertEquals(false, failed.isSuccess());
    assertTrue(failed.getError().contains("clear failed"));
    assertEquals("a1", failed.getAssetId());
    assertEquals("page-1", failed.getOwnerId());
    assertEquals(7L, failed.getWidgetId());
    assertEquals(11, failed.getRelationshipId());
    var cleared = result.getResults().get(1);
    assertEquals(true, cleared.isSuccess());
    assertNull(cleared.getError());
    assertEquals("a2", cleared.getAssetId());
  }

  @Test
  void clearOrphanRelationshipsRejectsOwnerTheUserCannotModify() throws Exception {
    var rel = orphanRel("page-1", "a1", 7L, 11);
    var summary = new PSOrphanAssetsSummary();
    summary.setAssetWidgetRelationship(List.of(rel));
    when(itemWorkflowService.isModifiableByUser("page-1")).thenReturn(false);

    PSClearOrphanAssetsResult result = restService.clearOrphanAssetsWidgetRelationships(summary);

    assertEquals(0, result.getClearedCount());
    assertEquals(1, result.getFailedCount());
    assertEquals(false, result.getResults().get(0).isSuccess());
    assertTrue(result.getResults().get(0).getError().contains("not authorized"));
    // Page-editing permission gate: nothing is touched for an unauthorized owner.
    verify(assetService, never()).clearOrphanAssetWidgetRelationship(any());
    verify(assetService, never()).clearAssetWidgetRelationship(any());
  }

  @Test
  void clearOrphanRelationshipsIsolatesUncheckedAuthzFailurePerItem() throws Exception {
    // Live-cell proof (#9843): isModifiableByUser throws an unchecked ClassCastException
    // for a nonexistent owner id (PSAssignmentTypeHelper). The bad item is reported as a
    // structured failure and the remaining item still clears — the batch never 500s.
    var rel1 = orphanRel("missing-page", "a1", 7L, 11);
    var rel2 = orphanRel("page-2", "a2", 8L, 12);
    var summary = new PSOrphanAssetsSummary();
    summary.setAssetWidgetRelationship(List.of(rel1, rel2));
    when(itemWorkflowService.isModifiableByUser("missing-page"))
        .thenThrow(new ClassCastException("PSGuid cannot be cast to PSLegacyGuid"));
    when(itemWorkflowService.isModifiableByUser("page-2")).thenReturn(true);

    PSClearOrphanAssetsResult result = restService.clearOrphanAssetsWidgetRelationships(summary);

    assertEquals(1, result.getClearedCount());
    assertEquals(1, result.getFailedCount());
    assertTrue(result.getResults().get(0).getError().contains("PSLegacyGuid"));
    assertEquals(true, result.getResults().get(1).isSuccess());
    verify(assetService, never()).clearOrphanAssetWidgetRelationship(rel1);
    verify(assetService).clearOrphanAssetWidgetRelationship(rel2);
  }

  @Test
  void clearOrphanRelationshipsRejectsNullSummaryAndNullList() {
    WebApplicationException nullSummary =
        assertThrows(
            WebApplicationException.class, () -> restService.clearOrphanAssetsWidgetRelationships(null));
    assertEquals(400, nullSummary.getResponse().getStatus());

    var summary = new PSOrphanAssetsSummary();
    summary.setAssetWidgetRelationship(null);
    WebApplicationException nullList =
        assertThrows(
            WebApplicationException.class,
            () -> restService.clearOrphanAssetsWidgetRelationships(summary));
    assertEquals(400, nullList.getResponse().getStatus());
    verifyNoInteractions(assetService, itemWorkflowService);
  }

  @Test
  void clearOrphanRelationshipsEmptyListIsSuccessfulNoOp() {
    var summary = new PSOrphanAssetsSummary();
    summary.setAssetWidgetRelationship(List.of());

    PSClearOrphanAssetsResult result = restService.clearOrphanAssetsWidgetRelationships(summary);

    assertEquals(0, result.getClearedCount());
    assertEquals(0, result.getFailedCount());
    assertTrue(result.getResults().isEmpty());
    verifyNoInteractions(assetService, itemWorkflowService);
  }

  @Test
  void clearOrphanRelationshipsReportsNullEntryAndContinues() throws Exception {
    var rel = orphanRel("page-1", "a1", 7L, 11);
    var summary = new PSOrphanAssetsSummary();
    summary.setAssetWidgetRelationship(Arrays.asList(null, rel));
    when(itemWorkflowService.isModifiableByUser("page-1")).thenReturn(true);

    PSClearOrphanAssetsResult result = restService.clearOrphanAssetsWidgetRelationships(summary);

    assertEquals(1, result.getClearedCount());
    assertEquals(1, result.getFailedCount());
    assertEquals(false, result.getResults().get(0).isSuccess());
    assertTrue(result.getResults().get(0).getError() != null);
    assertEquals(true, result.getResults().get(1).isSuccess());
    assertEquals(11, result.getResults().get(1).getRelationshipId());
  }

  @Test
  void getUnusedAssetsReturnsSummariesForOrphanedAssets() throws Exception {
    var page = new PSPage();
    page.setTemplateId("tpl-1");
    var template = new PSTemplate();
    when(pageService.load("page-1")).thenReturn(page);
    when(templateService.load("tpl-1")).thenReturn(template);

    var asset = new PSAsset();
    asset.setId("a1");
    asset.setName("Hero");
    asset.setType("percImageAsset");
    when(assetService.load("a1", true)).thenReturn(asset);
    // Unknown content type falls back to the raw type as the label (existing contract).
    when(itemDefManager.getItemDef("percImageAsset", -1))
        .thenThrow(
            new com.percussion.cms.objectstore.PSInvalidContentTypeException("percImageAsset"));

    try (MockedStatic<PSPreviewPageUtils> mocked = mockStatic(PSPreviewPageUtils.class)) {
      mocked
          .when(() -> PSPreviewPageUtils.getOrphanedAssetsSummaries(page, template))
          .thenReturn(Set.of(new PSOrphanedAssetSummary("a1", "slot-9", "MyWidget", 55)));

      var result = restService.getUnusedAssets("page-1");

      assertEquals(1, result.size());
      var unused = result.get(0);
      assertEquals("a1", unused.getId());
      // A named widget lends its name as the tray title (existing convention).
      assertEquals("MyWidget", unused.getTitle());
      assertEquals("slot-9", unused.getWidgetId());
      assertEquals(55, unused.getRelationshipId());
      assertEquals("percImageAsset", unused.getLabel());
    }
  }

  @Test
  void getUnusedAssetsSkipsAssetsWhoseSummaryCannotLoad() throws Exception {
    var page = new PSPage();
    page.setTemplateId("tpl-1");
    var template = new PSTemplate();
    when(pageService.load("page-1")).thenReturn(page);
    when(templateService.load("tpl-1")).thenReturn(template);

    var asset = new PSAsset();
    asset.setId("a2");
    asset.setName("Gone");
    asset.setType("percImageAsset");
    when(assetService.load("a1", true)).thenThrow(new PSAssetServiceException("gone"));
    when(assetService.load("a2", true)).thenReturn(asset);
    when(itemDefManager.getItemDef("percImageAsset", -1))
        .thenThrow(
            new com.percussion.cms.objectstore.PSInvalidContentTypeException("percImageAsset"));

    try (MockedStatic<PSPreviewPageUtils> mocked = mockStatic(PSPreviewPageUtils.class)) {
      mocked
          .when(() -> PSPreviewPageUtils.getOrphanedAssetsSummaries(page, template))
          .thenReturn(
              Set.of(
                  new PSOrphanedAssetSummary("a1", "slot-1", "GoneWidget", 51),
                  new PSOrphanedAssetSummary("a2", "slot-2", "KeptWidget", 52)));

      var result = restService.getUnusedAssets("page-1");

      // The unloadable asset is skipped (logged server-side); the rest of the listing survives.
      assertEquals(1, result.size());
      assertEquals("a2", result.get(0).getId());
      assertEquals("KeptWidget", result.get(0).getTitle());
    }
  }

  @Test
  void getUnusedAssetsRejectsBlankPageId() {
    assertThrows(WebApplicationException.class, () -> restService.getUnusedAssets(" "));
    verifyNoInteractions(pageService, templateService);
  }

  @Test
  void getContentEditCriteriaDelegates() throws Exception {
    var request = new PSAssetEditUrlRequest();
    var criteria = new PSContentEditCriteria();
    when(assetService.getContentEditCriteria(request)).thenReturn(criteria);

    assertSame(criteria, restService.getContentEditCriteria(request));
  }

  @Test
  void getAssetWidgetDropCriteriaWrapsList() throws Exception {
    var criteria = new PSAssetDropCriteria();
    when(assetService.getWidgetAssetCriteria("a1", true)).thenReturn(List.of(criteria));

    PSAssetDropCriteriaList result = restService.getAssetWidgetDropCriteria("a1", true);

    assertEquals(1, result.size());
    assertSame(criteria, result.get(0));
  }

  @Test
  void getAssetEditorsUsesListLookupWhenWidgetIdBlank() throws Exception {
    var editor = new PSAssetEditor();
    when(assetService.getAssetEditors("/Assets", "yes")).thenReturn(List.of(editor));

    PSAssetEditorList result = restService.getAssetEditors("/Assets", "yes", " ");

    assertEquals(1, result.size());
    assertSame(editor, result.get(0));
  }

  @Test
  void getAssetEditorsUsesSingleLookupWhenWidgetIdPresent() throws Exception {
    var editor = new PSAssetEditor();
    when(assetService.getAssetEditor("w1", "/Assets")).thenReturn(editor);

    PSAssetEditorList result = restService.getAssetEditors("/Assets", "yes", "w1");

    assertEquals(1, result.size());
    assertSame(editor, result.get(0));
  }

  @Test
  void getAssetEditorOverloadsDelegate() throws Exception {
    var editor = new PSAssetEditor();
    var editorWithFolder = new PSAssetEditor();
    when(assetService.getAssetEditor("w1")).thenReturn(editor);
    when(assetService.getAssetEditor("w1", "/Assets")).thenReturn(editorWithFolder);

    assertSame(editor, restService.getAssetEditor("w1"));
    assertSame(editorWithFolder, restService.getAssetEditor("w1", "/Assets"));
  }

  @Test
  void getAssetTypesWrapsList() throws Exception {
    var type = new PSWidgetContentType();
    when(assetService.getAssetTypes("yes")).thenReturn(List.of(type));

    PSWidgetContentTypeList result = restService.getAssetTypes("yes");

    assertEquals(1, result.size());
    assertSame(type, result.get(0));
  }

  @Test
  void assetUrlsDelegateWithReadonlyFlag() throws Exception {
    when(assetService.getAssetUrl("a1", false)).thenReturn("/edit/a1");
    when(assetService.getAssetUrl("a1", true)).thenReturn("/view/a1");

    assertEquals("/edit/a1", restService.getAssetEditUrl("a1"));
    assertEquals("/view/a1", restService.getAssetViewUrl("a1"));
  }

  @Test
  void loadFindAndFindAllDelegate() throws Exception {
    var asset = new PSAsset();
    var summary = new PSAssetSummary();
    when(assetService.load("a1")).thenReturn(asset);
    when(assetService.find("a1")).thenReturn(summary);
    when(assetService.findAll()).thenReturn(List.of(summary));

    assertSame(asset, restService.load("a1"));
    assertSame(summary, restService.find("a1"));
    assertEquals(1, restService.findAll().size());
  }

  @Test
  void loadWrapsDataServiceFailure() throws Exception {
    when(assetService.load("a1")).thenThrow(new PSDataServiceException("load failed"));

    assertThrows(WebApplicationException.class, () -> restService.load("a1"));
  }

  @Test
  void saveDelegatesAndWrapsFailureAsInternalServerError() throws Exception {
    var asset = new PSAsset();
    when(assetService.save(asset)).thenReturn(asset);
    assertSame(asset, restService.save(asset));

    var failing = new PSAsset();
    when(assetService.save(failing)).thenThrow(new PSDataServiceException("save failed"));
    WebApplicationException thrown =
        assertThrows(WebApplicationException.class, () -> restService.save(failing));
    assertEquals(500, thrown.getResponse().getStatus());
  }

  @Test
  void validateDelegatesAndReturnsErrors() throws Exception {
    var asset = new PSAsset();
    var errors = new PSValidationErrors();
    when(assetService.validate(asset)).thenReturn(errors);

    assertSame(errors, restService.validate(asset));
  }

  @Test
  void deleteValidatesThenRecyclesAsset() throws Exception {
    when(itemWorkflowService.isModifiableByUser("a1")).thenReturn(true);
    when(widgetAssetRelationshipService.isUsedByTemplate("a1")).thenReturn(false);
    when(itemWorkflowService.getApprovedPages("a1")).thenReturn(Set.of());
    when(idMapper.getContentId("a1")).thenReturn(42);

    restService.delete("a1");

    verify(recycleService).recycleItem(42);
    verify(assetService, never()).delete(anyString());
  }

  @Test
  void deleteRejectsUnauthorizedAsset() throws Exception {
    when(itemWorkflowService.isModifiableByUser("a1")).thenReturn(false);

    WebApplicationException thrown = assertThrows(WebApplicationException.class, () -> restService.delete("a1"));

    assertInstanceOf(PSValidationException.class, thrown.getCause());
    verifyNoInteractions(recycleService, assetService);
  }

  @Test
  void deleteRejectsAssetUsedByTemplate() throws Exception {
    when(itemWorkflowService.isModifiableByUser("a1")).thenReturn(true);
    when(widgetAssetRelationshipService.isUsedByTemplate("a1")).thenReturn(true);

    WebApplicationException thrown = assertThrows(WebApplicationException.class, () -> restService.delete("a1"));

    assertInstanceOf(PSValidationException.class, thrown.getCause());
    verifyNoInteractions(recycleService);
    verify(assetService, never()).delete(anyString());
  }

  @Test
  void deleteRejectsAssetUsedByApprovedPages() throws Exception {
    when(itemWorkflowService.isModifiableByUser("a1")).thenReturn(true);
    when(widgetAssetRelationshipService.isUsedByTemplate("a1")).thenReturn(false);
    when(itemWorkflowService.getApprovedPages("a1")).thenReturn(Set.of("page-1"));

    WebApplicationException thrown = assertThrows(WebApplicationException.class, () -> restService.delete("a1"));

    assertInstanceOf(PSValidationException.class, thrown.getCause());
    verifyNoInteractions(recycleService);
  }

  @Test
  void forceDeleteSkipsValidationAndRecyclesAsset() throws Exception {
    when(idMapper.getContentId("a1")).thenReturn(42);

    restService.forceDelete("a1");

    verify(recycleService).recycleItem(42);
    verifyNoInteractions(itemWorkflowService, widgetAssetRelationshipService);
  }

  @Test
  void purgeItemDeletesAssetAndDoesNotRecycle() throws Exception {
    PSNoContent result = restService.purgeItem("a1");

    assertEquals("Purged asset with id: a1", result.getOperation());
    verify(assetService).delete("a1");
    verifyNoInteractions(recycleService);
  }

  @Test
  void forcePurgeItemDeletesAssetAndDoesNotValidate() throws Exception {
    restService.forcePurgeItem("a1");

    verify(assetService).delete("a1");
    verifyNoInteractions(itemWorkflowService, recycleService);
  }

  @Test
  void validateDeleteReturnsSuccessWhenAssetCanBeDeleted() throws Exception {
    when(itemWorkflowService.isModifiableByUser("a1")).thenReturn(true);
    when(widgetAssetRelationshipService.isUsedByTemplate("a1")).thenReturn(false);
    when(itemWorkflowService.getApprovedPages("a1")).thenReturn(Set.of());

    PSNoContent result = restService.validateDelete("a1");

    assertEquals("validateDelete", result.getOperation());
    assertEquals("SUCCESS", result.getResult());
  }

  @Test
  void validateDeleteRejectsBlankId() throws Exception {
    assertThrows(PSValidationException.class, () -> restService.validateDelete(" "));
    verifyNoInteractions(itemWorkflowService);
  }

  @Test
  void validateDeleteRejectsUnauthorizedAsset() throws Exception {
    when(itemWorkflowService.isModifiableByUser("a1")).thenReturn(false);

    assertThrows(PSValidationException.class, () -> restService.validateDelete("a1"));
  }

  @Test
  void removeValidatesAuthorizationAndApprovedPagesThenRemoves() throws Exception {
    var rel = new PSAssetFolderRelationship();
    rel.setAssetId("a1");
    rel.setFolderPath("/Assets");
    when(itemWorkflowService.isModifiableByUser("a1")).thenReturn(true);
    when(itemWorkflowService.getApprovedPages("a1", "/Assets")).thenReturn(Set.of());

    restService.remove(rel);

    verify(assetService).removeAssetFromFolder(rel);
  }

  @Test
  void removeRejectsUnauthorizedAsset() throws Exception {
    var rel = new PSAssetFolderRelationship();
    rel.setAssetId("a1");
    rel.setFolderPath("/Assets");
    when(itemWorkflowService.isModifiableByUser("a1")).thenReturn(false);

    WebApplicationException thrown = assertThrows(WebApplicationException.class, () -> restService.remove(rel));

    assertInstanceOf(PSValidationException.class, thrown.getCause());
    verify(assetService, never()).removeAssetFromFolder(any());
  }

  @Test
  void removeRejectsAssetUsedByApprovedPages() throws Exception {
    var rel = new PSAssetFolderRelationship();
    rel.setAssetId("a1");
    rel.setFolderPath("/Assets");
    when(itemWorkflowService.isModifiableByUser("a1")).thenReturn(true);
    when(itemWorkflowService.getApprovedPages("a1", "/Assets")).thenReturn(Set.of("page-1"));

    WebApplicationException thrown = assertThrows(WebApplicationException.class, () -> restService.remove(rel));

    assertInstanceOf(PSValidationException.class, thrown.getCause());
    verify(assetService, never()).removeAssetFromFolder(any());
  }

  @Test
  void forceRemoveSkipsChecksAndRemovesFromFolder() throws Exception {
    var rel = new PSAssetFolderRelationship();
    rel.setAssetId("a1");
    rel.setFolderPath("/Assets");

    restService.forceRemove(rel);

    verify(assetService).removeAssetFromFolder(rel);
    verifyNoInteractions(itemWorkflowService);
  }

  @Test
  void restoreAssetRestoresValidRecycledAsset() throws Exception {
    when(folderHelper.findPaths("a1", TYPE_RECYCLED_CONTENT))
        .thenReturn(List.of("//Folders/$System$/Recycling/Sites/foo"));
    when(folderHelper.isFolderValidForRecycleOrRestore(
            eq("//Sites/foo"),
            eq("//Folders/$System$/Recycling/Sites/foo"),
            eq(TYPE_FOLDER_CONTENT),
            eq(TYPE_RECYCLED_CONTENT)))
        .thenReturn(true);

    PSNoContent result = restService.restoreAsset("a1");

    assertEquals("Successfully restored item: a1", result.getOperation());
    ArgumentCaptor<String> oppositePath = ArgumentCaptor.forClass(String.class);
    verify(folderHelper)
        .isFolderValidForRecycleOrRestore(
            oppositePath.capture(),
            eq("//Folders/$System$/Recycling/Sites/foo"),
            eq(TYPE_FOLDER_CONTENT),
            eq(TYPE_RECYCLED_CONTENT));
    assertEquals("//Sites/foo", oppositePath.getValue());
    verify(recycleService).restoreItem("a1");
  }

  @Test
  void restoreAssetRejectsExistingDestinationFolder() throws Exception {
    when(folderHelper.findPaths("a1", TYPE_RECYCLED_CONTENT))
        .thenReturn(List.of("//Folders/$System$/Recycling/Assets/foo"));
    when(folderHelper.isFolderValidForRecycleOrRestore(anyString(), anyString(), anyString(), anyString()))
        .thenReturn(false);

    assertThrows(IllegalArgumentException.class, () -> restService.restoreAsset("a1"));
    verify(recycleService, never()).restoreItem(anyString());
  }

  @Test
  void restoreAssetRejectsBlankAssetId() {
    assertThrows(IllegalArgumentException.class, () -> restService.restoreAsset(" "));
  }

  @Test
  void addAssetToFolderReturnsRelationshipWithResolvedAssetId() throws Exception {
    var rel = new PSAssetFolderRelationship();
    rel.setAssetId("a1");
    var summary = new PSAssetSummary();
    summary.setId("a1-resolved");
    when(assetService.find("a1")).thenReturn(summary);

    PSAssetFolderRelationship result = restService.addAssetToFolder(rel);

    assertEquals("a1-resolved", result.getAssetId());
    verify(assetService).addAssetToFolder(rel);
  }

  @Test
  void updateAssetDelegatesAndWrapsFailure() throws Exception {
    restService.updateAsset("page-1", "a1");
    verify(assetService).updateAsset("page-1", "a1");

    doThrow(new PSAssetServiceException("update failed"))
        .when(assetService)
        .updateAsset("page-2", "a1");
    assertThrows(WebApplicationException.class, () -> restService.updateAsset("page-2", "a1"));
  }

  @Test
  void shareLocalContentDelegatesAndWrapsFailure() throws Exception {
    var rel = new PSAssetWidgetRelationship();
    when(assetService.shareLocalContent("name", "/Assets", rel)).thenReturn("shared-1");
    assertEquals("shared-1", restService.shareLocalContent("name", "/Assets", rel));

    when(assetService.shareLocalContent("name", "/Missing", rel))
        .thenThrow(new PSAssetServiceException("share failed"));
    assertThrows(
        WebApplicationException.class,
        () -> restService.shareLocalContent("name", "/Missing", rel));
  }
}
