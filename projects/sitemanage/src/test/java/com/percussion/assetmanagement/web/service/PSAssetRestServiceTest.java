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
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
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
import com.percussion.assetmanagement.data.PSOrphanAssetsSummary;
import com.percussion.assetmanagement.forms.service.IPSFormDataService;
import com.percussion.assetmanagement.service.IPSAssetService;
import com.percussion.assetmanagement.service.IPSAssetService.PSAssetServiceException;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.assetmanagement.service.impl.PSAssetRestService;
import com.percussion.cms.objectstore.server.PSItemDefManager;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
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
import java.util.List;
import java.util.Set;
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

  @Test
  void deleteOrphanAssetRelationshipsClearsEachAndContinuesAfterFailure() throws Exception {
    var rel1 = new PSAssetWidgetRelationship();
    var rel2 = new PSAssetWidgetRelationship();
    var summary = new PSOrphanAssetsSummary();
    summary.setAssetWidgetRelationship(List.of(rel1, rel2));
    doThrow(new PSAssetServiceException("failed")).when(assetService).clearAssetWidgetRelationship(rel1);

    restService.deleteAssetWidgetRelationship(summary);

    verify(assetService).clearAssetWidgetRelationship(rel1);
    verify(assetService).clearAssetWidgetRelationship(rel2);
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
