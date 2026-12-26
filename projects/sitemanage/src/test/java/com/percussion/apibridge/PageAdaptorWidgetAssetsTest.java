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

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.data.PSAsset;
import com.percussion.assetmanagement.data.PSAssetWidgetRelationship;
import com.percussion.assetmanagement.data.PSAssetWidgetRelationship.PSAssetResourceType;
import com.percussion.assetmanagement.service.IPSAssetService;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.assetmanagement.service.impl.PSPreviewPageUtils;
import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.contentmigration.service.IPSContentMigrationService;
import com.percussion.design.objectstore.PSLocator;
import com.percussion.design.objectstore.PSRelationship;
import com.percussion.design.objectstore.PSRelationshipConfig;
import com.percussion.itemmanagement.data.PSAssetSiteImpact;
import com.percussion.itemmanagement.service.IPSItemService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.data.PSRegionBranches;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.data.PSTemplateSummary;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.pagemanagement.service.IPSWidgetService;
import com.percussion.pathmanagement.data.PSPathItem;
import com.percussion.pathmanagement.service.IPSPathService;
import com.percussion.recent.service.rest.IPSRecentService;
import com.percussion.rest.assets.Asset;
import com.percussion.rest.assets.IAssetAdaptor;
import com.percussion.rest.errors.NotAuthorizedException;
import com.percussion.rest.pages.WidgetAssetPromoteRequest;
import com.percussion.rest.pages.WidgetAssetScopeChange;
import com.percussion.rest.pages.WidgetAssetUsage;
import com.percussion.share.dao.IPSContentItemDao;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.data.PSItemProperties;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.IPSNameGenerator;
import com.percussion.sitemanage.service.IPSSiteDataService;
import com.percussion.sitemanage.service.IPSSiteSectionService;
import com.percussion.user.service.IPSUserService;
import jakarta.ws.rs.WebApplicationException;
import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.MockedStatic;

/**
 * Spec 998 Phase 4 / #8969 (T018, gaps G1/G2/G6): author-authorized widget asset promote
 * (local-to-shared), detach (shared-to-local copy) and usage/impact operations in {@link
 * PageAdaptor}. Authorization mirrors the #9030 layout/style contract: assignee/admin page edit
 * permission, another user's checkout is a conflict, and the widget must currently carry an
 * asset of the required scope.
 */
@Tag("UnitTest")
class PageAdaptorWidgetAssetsTest {

  private static final URI BASE = URI.create("http://localhost/rest");
  private static final String PAGE_ID = "1-101-7";
  private static final String TEMPLATE_ID = "1-102-8";
  private static final String WIDGET_ID = "100";
  private static final String WIDGET_TYPE = "heroDef";
  private static final String LOCAL_ASSET_ID = "1-101-55";
  private static final String SHARED_ASSET_ID = "1-101-99";
  private static final String LOCAL_CONFIG = "LocalContent";
  private static final String SHARED_CONFIG = "ActiveAssembly";

  private IPSPathService pathService;
  private IPSPageService pageService;
  private IPSTemplateService templateService;
  private IPSWorkflowHelper wfHelper;
  private IPSItemWorkflowService itemWorkflowService;
  private IPSIdMapper idMapper;
  private IPSAssetService assetService;
  private IPSItemService itemService;
  private PageAdaptor adaptor;

  @BeforeEach
  void setUp() {
    pathService = mock(IPSPathService.class);
    IPSFolderHelper folderHelper = mock(IPSFolderHelper.class);
    IPSSiteSectionService sectionService = mock(IPSSiteSectionService.class);
    idMapper = mock(IPSIdMapper.class);
    pageService = mock(IPSPageService.class);
    templateService = mock(IPSTemplateService.class);
    wfHelper = mock(IPSWorkflowHelper.class);
    IPSContentItemDao contentItemDao = mock(IPSContentItemDao.class);
    IPSWidgetService widgetService = mock(IPSWidgetService.class);
    IPSWidgetAssetRelationshipService widgetAssetService =
        mock(IPSWidgetAssetRelationshipService.class);
    IPSNameGenerator nameGenerator = mock(IPSNameGenerator.class);
    itemWorkflowService = mock(IPSItemWorkflowService.class);
    assetService = mock(IPSAssetService.class);
    IPSUserService userService = mock(IPSUserService.class);
    IAssetAdaptor assetAdaptor = mock(IAssetAdaptor.class);
    itemService = mock(IPSItemService.class);
    adaptor =
        new PageAdaptor(
            pathService,
            folderHelper,
            sectionService,
            idMapper,
            pageService,
            templateService,
            wfHelper,
            contentItemDao,
            widgetService,
            widgetAssetService,
            nameGenerator,
            itemWorkflowService,
            assetService,
            userService,
            assetAdaptor);
    adaptor.setSiteDataService(mock(IPSSiteDataService.class));
    adaptor.setMigrationService(mock(IPSContentMigrationService.class));
    adaptor.setRecentService(mock(IPSRecentService.class));
    adaptor.setItemService(itemService);
  }

  private PSPage newPage() {
    PSPage page = new PSPage();
    page.setId(PAGE_ID);
    page.setName("home");
    page.setFolderPath("//Sites/mysite/folder/");
    page.setTemplateId(TEMPLATE_ID);
    page.setRegionBranches(new PSRegionBranches());
    return page;
  }

  private PSTemplate newTemplate() {
    PSTemplate template = new PSTemplate();
    template.setName("tpl1");
    return template;
  }

  private void stubAssigneePage() throws Exception {
    when(pageService.load(PAGE_ID)).thenReturn(newPage());
    when(itemWorkflowService.isModifiableByUser(PAGE_ID)).thenReturn(true);
    when(templateService.load(TEMPLATE_ID)).thenReturn(newTemplate());
    PSComponentSummary summary = mock(PSComponentSummary.class);
    when(summary.getCheckoutUserName()).thenReturn("");
    when(wfHelper.getComponentSummary(PAGE_ID)).thenReturn(summary);
    when(wfHelper.isCheckedOutToCurrentUser(PAGE_ID)).thenReturn(false);
  }

  private PSRelationship rel(String configName) {
    PSRelationshipConfig config = mock(PSRelationshipConfig.class);
    when(config.getName()).thenReturn(configName);
    PSRelationship rel = mock(PSRelationship.class);
    when(rel.getConfig()).thenReturn(config);
    when(rel.getDependent()).thenReturn(mock(PSLocator.class));
    return rel;
  }

  private MockedStatic<PSPreviewPageUtils> stubUsedAssets(PSRelationship rel) {
    MockedStatic<PSPreviewPageUtils> mocked = mockStatic(PSPreviewPageUtils.class);
    mocked
        .when(() -> PSPreviewPageUtils.getUsedPageAssets(any(PSPage.class), any(PSTemplate.class)))
        .thenReturn(rel == null ? Map.of() : Map.of(WIDGET_ID, rel));
    return mocked;
  }

  private WidgetAssetPromoteRequest promoteRequest() {
    WidgetAssetPromoteRequest request = new WidgetAssetPromoteRequest();
    request.setWidgetType(WIDGET_TYPE);
    request.setName("shared-hero");
    request.setFolderPath("Assets/SiteA/shared");
    return request;
  }

  private PSAsset loadedAsset(String name, String type) {
    PSAsset asset = new PSAsset();
    asset.setId(SHARED_ASSET_ID);
    asset.setName(name);
    asset.setType(type);
    asset.setFolderPaths(new ArrayList<>(List.of("//Assets/SiteA/shared")));
    return asset;
  }

  @Test
  void promoteLocalAsset_sharesContentAndReturnsSharedScope() throws Exception {
    stubAssigneePage();
    when(idMapper.getString(any(PSLocator.class))).thenReturn(LOCAL_ASSET_ID);
    when(pathService.find(anyString())).thenReturn(null);
    when(assetService.shareLocalContent(
            eq("shared-hero"), eq("Assets/SiteA/shared"), any(PSAssetWidgetRelationship.class)))
        .thenReturn(SHARED_ASSET_ID);
    when(assetService.load(SHARED_ASSET_ID)).thenReturn(loadedAsset("shared-hero", "percImageAsset"));

    WidgetAssetScopeChange result;
    try (MockedStatic<PSPreviewPageUtils> ignored = stubUsedAssets(rel(LOCAL_CONFIG))) {
      result = adaptor.promotePageWidgetAsset(BASE, PAGE_ID, WIDGET_ID, promoteRequest());
    }

    assertEquals(SHARED_ASSET_ID, result.getAssetId());
    assertEquals(WidgetAssetScopeChange.SCOPE_SHARED, result.getScope());
    assertEquals("shared-hero", result.getName());
    assertEquals("percImageAsset", result.getType());

    ArgumentCaptor<PSAssetWidgetRelationship> captor =
        ArgumentCaptor.forClass(PSAssetWidgetRelationship.class);
    verify(assetService).shareLocalContent(eq("shared-hero"), eq("Assets/SiteA/shared"), captor.capture());
    PSAssetWidgetRelationship awRel = captor.getValue();
    assertEquals(PAGE_ID, awRel.getOwnerId());
    assertEquals(100L, awRel.getWidgetId());
    assertEquals(WIDGET_TYPE, awRel.getWidgetName());
    assertEquals(LOCAL_ASSET_ID, awRel.getAssetId());
    assertEquals(PSAssetResourceType.local, awRel.getResourceType());
  }

  @Test
  void promoteLocalAsset_sharedRelIsConflict() throws Exception {
    stubAssigneePage();
    when(idMapper.getString(any(PSLocator.class))).thenReturn(LOCAL_ASSET_ID);

    WebApplicationException ex;
    try (MockedStatic<PSPreviewPageUtils> ignored = stubUsedAssets(rel(SHARED_CONFIG))) {
      ex =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.promotePageWidgetAsset(BASE, PAGE_ID, WIDGET_ID, promoteRequest()));
    }

    assertEquals(409, ex.getResponse().getStatus());
    verify(assetService, never())
        .shareLocalContent(anyString(), anyString(), any(PSAssetWidgetRelationship.class));
  }

  @Test
  void promoteLocalAsset_existingTargetIsConflict() throws Exception {
    stubAssigneePage();
    when(idMapper.getString(any(PSLocator.class))).thenReturn(LOCAL_ASSET_ID);
    when(pathService.find(anyString())).thenReturn(mock(PSPathItem.class));

    WebApplicationException ex;
    try (MockedStatic<PSPreviewPageUtils> ignored = stubUsedAssets(rel(LOCAL_CONFIG))) {
      ex =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.promotePageWidgetAsset(BASE, PAGE_ID, WIDGET_ID, promoteRequest()));
    }

    assertEquals(409, ex.getResponse().getStatus());
    verify(assetService, never())
        .shareLocalContent(anyString(), anyString(), any(PSAssetWidgetRelationship.class));
  }

  @Test
  void promoteLocalAsset_nonAssigneeIsForbidden() throws Exception {
    when(pageService.load(PAGE_ID)).thenReturn(newPage());
    when(itemWorkflowService.isModifiableByUser(PAGE_ID)).thenReturn(false);

    assertThrows(
        NotAuthorizedException.class,
        () -> adaptor.promotePageWidgetAsset(BASE, PAGE_ID, WIDGET_ID, promoteRequest()));
    verify(assetService, never())
        .shareLocalContent(anyString(), anyString(), any(PSAssetWidgetRelationship.class));
  }

  @Test
  void promoteLocalAsset_checkoutHeldByAnotherUserIsConflict() throws Exception {
    when(pageService.load(PAGE_ID)).thenReturn(newPage());
    when(itemWorkflowService.isModifiableByUser(PAGE_ID)).thenReturn(true);
    PSComponentSummary summary = mock(PSComponentSummary.class);
    when(summary.getCheckoutUserName()).thenReturn("editor1");
    when(wfHelper.getComponentSummary(PAGE_ID)).thenReturn(summary);
    when(wfHelper.isCheckedOutToCurrentUser(PAGE_ID)).thenReturn(false);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.promotePageWidgetAsset(BASE, PAGE_ID, WIDGET_ID, promoteRequest()));

    assertEquals(409, ex.getResponse().getStatus());
    verify(assetService, never())
        .shareLocalContent(anyString(), anyString(), any(PSAssetWidgetRelationship.class));
  }

  @Test
  void promoteLocalAsset_blankPayloadIsBadRequest() throws Exception {
    WidgetAssetPromoteRequest request = promoteRequest();
    request.setFolderPath(" ");

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.promotePageWidgetAsset(BASE, PAGE_ID, WIDGET_ID, request));

    assertEquals(400, ex.getResponse().getStatus());
    verify(pageService, never()).load(anyString());
  }

  @Test
  void promoteLocalAsset_nonNumericWidgetIdIsBadRequest() throws Exception {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.promotePageWidgetAsset(BASE, PAGE_ID, "abc", promoteRequest()));

    assertEquals(400, ex.getResponse().getStatus());
    verify(pageService, never()).load(anyString());
  }

  @Test
  void detachSharedAsset_detachesCopyAndReturnsLocalScope() throws Exception {
    stubAssigneePage();
    when(idMapper.getString(any(PSLocator.class))).thenReturn(LOCAL_ASSET_ID);
    when(assetService.detachSharedContent(any(PSAssetWidgetRelationship.class)))
        .thenReturn(SHARED_ASSET_ID);
    when(assetService.load(SHARED_ASSET_ID)).thenReturn(loadedAsset("local-copy-1", "percImageAsset"));

    WidgetAssetScopeChange result;
    try (MockedStatic<PSPreviewPageUtils> ignored = stubUsedAssets(rel(SHARED_CONFIG))) {
      result = adaptor.detachPageWidgetAsset(BASE, PAGE_ID, WIDGET_ID, WIDGET_TYPE);
    }

    assertEquals(SHARED_ASSET_ID, result.getAssetId());
    assertEquals(WidgetAssetScopeChange.SCOPE_LOCAL, result.getScope());
    assertEquals("local-copy-1", result.getName());

    ArgumentCaptor<PSAssetWidgetRelationship> captor =
        ArgumentCaptor.forClass(PSAssetWidgetRelationship.class);
    verify(assetService).detachSharedContent(captor.capture());
    PSAssetWidgetRelationship awRel = captor.getValue();
    assertEquals(PAGE_ID, awRel.getOwnerId());
    assertEquals(100L, awRel.getWidgetId());
    assertEquals(WIDGET_TYPE, awRel.getWidgetName());
    assertEquals(LOCAL_ASSET_ID, awRel.getAssetId());
    assertEquals(PSAssetResourceType.shared, awRel.getResourceType());
  }

  @Test
  void detachSharedAsset_localRelIsConflict() throws Exception {
    stubAssigneePage();
    when(idMapper.getString(any(PSLocator.class))).thenReturn(LOCAL_ASSET_ID);

    WebApplicationException ex;
    try (MockedStatic<PSPreviewPageUtils> ignored = stubUsedAssets(rel(LOCAL_CONFIG))) {
      ex =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.detachPageWidgetAsset(BASE, PAGE_ID, WIDGET_ID, WIDGET_TYPE));
    }

    assertEquals(409, ex.getResponse().getStatus());
    verify(assetService, never()).detachSharedContent(any(PSAssetWidgetRelationship.class));
  }

  @Test
  void detachSharedAsset_blankWidgetTypeIsBadRequest() throws Exception {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.detachPageWidgetAsset(BASE, PAGE_ID, WIDGET_ID, " "));

    assertEquals(400, ex.getResponse().getStatus());
    verify(pageService, never()).load(anyString());
  }

  @Test
  void widgetWithoutAssetIsNotFoundForPromoteDetachAndUsage() throws Exception {
    stubAssigneePage();

    try (MockedStatic<PSPreviewPageUtils> ignored = stubUsedAssets(null)) {
      WebApplicationException promoteEx =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.promotePageWidgetAsset(BASE, PAGE_ID, WIDGET_ID, promoteRequest()));
      assertEquals(404, promoteEx.getResponse().getStatus());

      WebApplicationException detachEx =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.detachPageWidgetAsset(BASE, PAGE_ID, WIDGET_ID, WIDGET_TYPE));
      assertEquals(404, detachEx.getResponse().getStatus());

      WebApplicationException usageEx =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.getPageWidgetAssetUsage(BASE, PAGE_ID, WIDGET_ID));
      assertEquals(404, usageEx.getResponse().getStatus());
    }
  }

  @Test
  void getWidgetAssetUsage_countsReferencingPagesAndTemplates() throws Exception {
    stubAssigneePage();
    when(idMapper.getString(any(PSLocator.class))).thenReturn(LOCAL_ASSET_ID);

    PSItemProperties home = new PSItemProperties();
    home.setName("Home");
    PSItemProperties about = new PSItemProperties();
    about.setName("About");
    PSTemplateSummary generic = new PSTemplateSummary();
    generic.setName("Generic");
    PSAssetSiteImpact impact = new PSAssetSiteImpact();
    impact.getOwnerPages().addAll(List.of(home, about));
    impact.getOwnerTemplates().add(generic);
    when(itemService.getAssetSiteImpact(List.of(LOCAL_ASSET_ID))).thenReturn(List.of(impact));

    WidgetAssetUsage usage;
    try (MockedStatic<PSPreviewPageUtils> ignored = stubUsedAssets(rel(SHARED_CONFIG))) {
      usage = adaptor.getPageWidgetAssetUsage(BASE, PAGE_ID, WIDGET_ID);
    }

    assertEquals(LOCAL_ASSET_ID, usage.getAssetId());
    assertEquals(WidgetAssetScopeChange.SCOPE_SHARED, usage.getScope());
    assertEquals(3, usage.getUsageCount());
    // Owner pages come back as a set in the impact model: compare unordered.
    assertEquals(
        java.util.Set.of("Home", "About"), new java.util.HashSet<>(usage.getReferencingPages()));
    assertEquals(List.of("Generic"), usage.getReferencingTemplates());
    assertTrue(usage.getReferencingPages().size() + usage.getReferencingTemplates().size() == 3);
  }

  @Test
  void getWidgetAssetUsage_localAssetReportsLocalScope() throws Exception {
    stubAssigneePage();
    when(idMapper.getString(any(PSLocator.class))).thenReturn(LOCAL_ASSET_ID);
    when(itemService.getAssetSiteImpact(List.of(LOCAL_ASSET_ID))).thenReturn(List.of());

    WidgetAssetUsage usage;
    try (MockedStatic<PSPreviewPageUtils> ignored = stubUsedAssets(rel(LOCAL_CONFIG))) {
      usage = adaptor.getPageWidgetAssetUsage(BASE, PAGE_ID, WIDGET_ID);
    }

    assertEquals(WidgetAssetScopeChange.SCOPE_LOCAL, usage.getScope());
    assertEquals(0, usage.getUsageCount());
    assertEquals(List.of(), usage.getReferencingPages());
    assertEquals(List.of(), usage.getReferencingTemplates());
  }

  @Test
  void localWidgetAsset_carriesIdentityTypeAndScalarFields() {
    PSAsset item = new PSAsset();
    item.setId(LOCAL_ASSET_ID);
    item.setName("hero.jpg");
    item.setType("percImageAsset");
    Map<String, Object> fields = new java.util.HashMap<>();
    fields.put("img_filename", "hero.jpg");
    fields.put("img_type", "image/jpeg");
    fields.put("sys_contentid", "55");
    fields.put("revision", "1");
    fields.put("jcr:title", "Hero");
    fields.put("displaytitle", "Hero image");
    item.setFields(fields);

    Asset wire = PageAdaptor.localWidgetAsset(item);

    assertEquals(LOCAL_ASSET_ID, wire.getId());
    assertEquals("hero.jpg", wire.getName());
    assertEquals("percImageAsset", wire.getType());
    assertNotNull(wire.getFields());
    List<String> names = new ArrayList<>();
    wire.getFields().forEach((field) -> names.add(field.getName()));
    assertTrue(names.contains("img_filename"));
    assertTrue(names.contains("img_type"));
    assertTrue(names.contains("displaytitle"));
    assertFalse(names.contains("sys_contentid"));
    assertFalse(names.contains("revision"));
    assertFalse(names.contains("jcr:title"));
  }
}
