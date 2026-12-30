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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.data.PSAsset;
import com.percussion.assetmanagement.data.PSAssetWidgetRelationship;
import com.percussion.design.objectstore.PSRelationship;
import com.percussion.design.objectstore.PSRelationshipConfig;
import com.percussion.assetmanagement.service.IPSAssetService;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.assetmanagement.service.impl.PSPreviewPageUtils;
import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.contentmigration.service.IPSContentMigrationService;
import com.percussion.itemmanagement.service.IPSItemService;
import com.percussion.itemmanagement.data.PSItemStateTransition;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.data.PSRegion;
import com.percussion.pagemanagement.data.PSRegionBranches;
import com.percussion.pagemanagement.data.PSRegionTree;
import com.percussion.pagemanagement.data.PSRegionWidgets;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.data.PSWidgetDefinition;
import com.percussion.pagemanagement.data.PSWidgetItem;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.pagemanagement.service.IPSWidgetService;
import com.percussion.pathmanagement.service.IPSPathService;
import com.percussion.recent.service.rest.IPSRecentService;
import com.percussion.rest.assets.IAssetAdaptor;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.services.workflow.PSWorkflowServiceLocator;
import com.percussion.services.workflow.data.PSWorkflow;
import com.percussion.rest.errors.BackendException;
import com.percussion.rest.errors.NotAuthorizedException;
import com.percussion.rest.errors.PageNotFoundException;
import com.percussion.pathmanagement.data.PSPathItem;
import com.percussion.rest.assets.Asset;
import com.percussion.rest.pages.Page;
import com.percussion.rest.pages.PageLayoutStyleOverrides;
import com.percussion.rest.pages.Region;
import com.percussion.rest.pages.Widget;
import com.percussion.rest.pages.WidgetProperty;
import com.percussion.share.dao.IPSContentItemDao;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.dao.impl.PSContentItem;
import com.percussion.share.data.PSItemProperties;
import com.percussion.share.service.IPSDataService;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.IPSNameGenerator;
import com.percussion.sitemanage.service.IPSSiteDataService;
import com.percussion.sitemanage.service.IPSSiteSectionService;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import jakarta.ws.rs.WebApplicationException;
import java.net.URI;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.MockedStatic;

/**
 * Spec 998 G3 / #9030: author-authorized page layout/style override contract in {@link
 * PageAdaptor}. The scoped operations authorize by page edit assignment (assignee/admin), treat
 * another user's checkout as a conflict, merge only body regions/head server-side, and re-enforce
 * the locked template region gate.
 */
@Tag("UnitTest")
class PageAdaptorLayoutStyleOverridesTest {

  private static final URI BASE = URI.create("http://localhost/rest");
  private static final String PAGE_ID = "1-101-7";
  private static final String TEMPLATE_ID = "1-102-8";
  private static final String REGION_ID = "root";
  private static final String WIDGET_DEF = "def1";
  private static final String NEW_HEAD =
      "<style data-perc-page-css-override>.a{color:red}</style>";

  private IPSPathService pathService;
  private IPSPageService pageService;
  private IPSTemplateService templateService;
  private IPSWorkflowHelper wfHelper;
  private IPSWidgetService widgetService;
  private IPSItemWorkflowService itemWorkflowService;
  private IPSAssetService assetService;
  private com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService widgetAssetService;
  private IPSIdMapper idMapper;
  private IPSSiteDataService siteDataService;
  private IPSUserService userService;
  private IPSContentItemDao contentItemDao;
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
    contentItemDao = mock(IPSContentItemDao.class);
    widgetService = mock(IPSWidgetService.class);
    widgetAssetService = mock(IPSWidgetAssetRelationshipService.class);
    IPSNameGenerator nameGenerator = mock(IPSNameGenerator.class);
    itemWorkflowService = mock(IPSItemWorkflowService.class);
    assetService = mock(IPSAssetService.class);
    userService = mock(IPSUserService.class);
    IAssetAdaptor assetAdaptor = mock(IAssetAdaptor.class);
    siteDataService = mock(IPSSiteDataService.class);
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
    adaptor.setSiteDataService(siteDataService);
    adaptor.setMigrationService(mock(IPSContentMigrationService.class));
    adaptor.setRecentService(mock(IPSRecentService.class));
    adaptor.setItemService(mock(IPSItemService.class));
  }

  private MockedStatic<PSPreviewPageUtils> stubPreviewUtils() {
    MockedStatic<PSPreviewPageUtils> mocked = mockStatic(PSPreviewPageUtils.class);
    mocked
        .when(() -> PSPreviewPageUtils.getUsedPageAssets(any(PSPage.class), any(PSTemplate.class)))
        .thenReturn(Map.of());
    mocked
        .when(() -> PSPreviewPageUtils.getEmptyTemplateWidgets(any(PSTemplate.class)))
        .thenReturn(Set.of());
    return mocked;
  }

  private PSPage newPage(String head, PSRegionBranches branches) {
    PSPage page = new PSPage();
    page.setId(PAGE_ID);
    page.setName("home");
    page.setFolderPath("//Sites/mysite/folder/");
    page.setLinkTitle("Home");
    page.setTitle("Home");
    page.setDescription("desc");
    page.setTemplateId(TEMPLATE_ID);
    page.setWorkflowId(4);
    page.setTags(new ArrayList<>());
    page.setAdditionalHeadContent(head);
    page.setAfterBodyStartContent("after-start");
    page.setBeforeBodyCloseContent("before-close");
    page.setRegionBranches(branches == null ? new PSRegionBranches() : branches);
    return page;
  }

  private PSTemplate newTemplate(boolean withTemplateWidget) {
    PSTemplate template = new PSTemplate();
    template.setName("tpl1");
    PSRegionTree tree = new PSRegionTree();
    PSRegion root = new PSRegion();
    root.setRegionId(REGION_ID);
    tree.setRootRegion(root);
    if (withTemplateWidget) {
      tree.setRegionWidgets(REGION_ID, List.of(widgetItem("900", "tpl-w", WIDGET_DEF)));
    }
    template.setRegionTree(tree);
    return template;
  }

  private PSRegionBranches pageBranches(String... widgetNames) {
    PSRegionBranches branches = new PSRegionBranches();
    PSRegion region = new PSRegion();
    region.setRegionId(REGION_ID);
    branches.setRegions(new ArrayList<>(List.of(region)));
    List<PSWidgetItem> widgets = new ArrayList<>();
    for (int i = 0; i < widgetNames.length; i++) {
      widgets.add(widgetItem(String.valueOf(100 + i), widgetNames[i], WIDGET_DEF));
    }
    branches.setRegionWidgets(REGION_ID, widgets);
    return branches;
  }

  private PSWidgetItem widgetItem(String id, String name, String definitionId) {
    PSWidgetItem item = new PSWidgetItem();
    item.setId(id);
    item.setName(name);
    item.setDefinitionId(definitionId);
    return item;
  }

  private Region overrideRegion(Widget... widgets) {
    Region region = new Region();
    region.setName(REGION_ID);
    region.setWidgets(new ArrayList<>(List.of(widgets)));
    return region;
  }

  private Widget overrideWidget(String id, String name, String type) {
    Widget widget = new Widget();
    widget.setId(id);
    widget.setName(name);
    widget.setType(type);
    return widget;
  }

  private PageLayoutStyleOverrides overridesWithBody(Region... regions) {
    PageLayoutStyleOverrides overrides = new PageLayoutStyleOverrides();
    overrides.setBody(new ArrayList<>(List.of(regions)));
    return overrides;
  }


  private PSTemplate twoRegionTemplate() {
    PSTemplate template = new PSTemplate();
    template.setName("tpl2");
    PSRegionTree tree = new PSRegionTree();
    PSRegion root = new PSRegion();
    root.setRegionId(REGION_ID);
    PSRegion outer = new PSRegion();
    outer.setRegionId("outer");
    PSRegion main = new PSRegion();
    main.setRegionId("main");
    PSRegion sidebar = new PSRegion();
    sidebar.setRegionId("sidebar");
    outer.setChildren(new ArrayList<>(List.of(main, sidebar)));
    root.setChildren(new ArrayList<>(List.of(outer)));
    tree.setRootRegion(root);
    template.setRegionTree(tree);
    return template;
  }

  private PSRegionBranches twoRegionBranches() {
    PSRegionBranches branches = new PSRegionBranches();
    PSRegion main = new PSRegion();
    main.setRegionId("main");
    PSRegion sidebar = new PSRegion();
    sidebar.setRegionId("sidebar");
    branches.setRegions(new ArrayList<>(List.of(main, sidebar)));
    branches.setRegionWidgets("main", new ArrayList<>(List.of(widgetItem("100", "Hero", WIDGET_DEF))));
    branches.setRegionWidgets(
        "sidebar", new ArrayList<>(List.of(widgetItem("200", "Side", WIDGET_DEF))));
    return branches;
  }

  private Region namedRegion(String name, Widget... widgets) {
    Region region = new Region();
    region.setName(name);
    region.setWidgets(new ArrayList<>(List.of(widgets)));
    return region;
  }

  private void stubAssigneeEditablePage(PSPage page) throws Exception {
    when(pageService.load(PAGE_ID)).thenReturn(page);
    when(itemWorkflowService.isModifiableByUser(PAGE_ID)).thenReturn(true);
    stubSummaryCheckout("");
    when(wfHelper.isCheckedOutToCurrentUser(PAGE_ID)).thenReturn(false);
    when(templateService.load(TEMPLATE_ID)).thenReturn(twoRegionTemplate());
    when(widgetService.load(anyString())).thenReturn(new PSWidgetDefinition());
  }

  private void stubSummaryCheckout(String checkoutUser) throws Exception {
    PSComponentSummary summary = mock(PSComponentSummary.class);
    when(summary.getCheckoutUserName()).thenReturn(checkoutUser);
    when(wfHelper.getComponentSummary(PAGE_ID)).thenReturn(summary);
  }

  private void stubSaveEcho() throws Exception {
    when(pageService.save(any(PSPage.class)))
        .thenAnswer(invocation -> invocation.getArgument(0, PSPage.class));
  }

  private void stubSaveEchoWithGeneratedWidgetIds() throws Exception {
    when(pageService.save(any(PSPage.class)))
        .thenAnswer(
            invocation -> {
              PSPage page = invocation.getArgument(0, PSPage.class);
              for (PSRegionWidgets regionWidgets :
                  page.getRegionBranches().getRegionWidgetAssociations()) {
                for (PSWidgetItem item : regionWidgets.getWidgetItems()) {
                  if (item.getId() == null) {
                    item.setId("999");
                  }
                }
              }
              return page;
            });
  }

  @Test
  void getPageLayoutStyleOverrides_returnsRegionsAndLockedFlagsForAssignee() throws Exception {
    PSPage page = newPage(NEW_HEAD, null);
    PSTemplate template = newTemplate(true);
    when(pageService.load(PAGE_ID)).thenReturn(page);
    when(itemWorkflowService.isModifiableByUser(PAGE_ID)).thenReturn(true);
    when(templateService.load(TEMPLATE_ID)).thenReturn(template);
    when(widgetService.load(WIDGET_DEF)).thenReturn(new PSWidgetDefinition());

    try (MockedStatic<PSPreviewPageUtils> ignored = stubPreviewUtils()) {
      PageLayoutStyleOverrides result = adaptor.getPageLayoutStyleOverrides(BASE, PAGE_ID);

      assertEquals(PAGE_ID, result.getId());
      assertEquals("home", result.getName());
      assertEquals("tpl1", result.getTemplateName());
      assertEquals("folder", result.getFolderPath());
      assertEquals(NEW_HEAD, result.getHead());
      assertNotNull(result.getBody());
      assertEquals(1, result.getBody().size());
      Region bodyRegion = result.getBody().get(0);
      assertEquals(REGION_ID, bodyRegion.getName());
      assertEquals("TEMPLATE", bodyRegion.getType());
      assertFalse(bodyRegion.isEditable());
      assertEquals(1, bodyRegion.getWidgets().size());
      Widget widget = bodyRegion.getWidgets().get(0);
      assertEquals("900", widget.getId());
      assertEquals("tpl-w", widget.getName());
      assertFalse(widget.getEditable());
    }
  }

  @Test
  void getPageLayoutStyleOverrides_nonAssigneeIsForbidden() throws Exception {
    when(pageService.load(PAGE_ID)).thenReturn(newPage(null, null));
    when(itemWorkflowService.isModifiableByUser(PAGE_ID)).thenReturn(false);

    assertThrows(
        NotAuthorizedException.class, () -> adaptor.getPageLayoutStyleOverrides(BASE, PAGE_ID));
    verify(templateService, never()).load(anyString());
  }

  @Test
  void getPageLayoutStyleOverrides_missingPageIsNotFound() throws Exception {
    when(pageService.load(PAGE_ID)).thenReturn(null);

    assertThrows(
        PageNotFoundException.class, () -> adaptor.getPageLayoutStyleOverrides(BASE, PAGE_ID));
    verify(itemWorkflowService, never()).isModifiableByUser(anyString());
  }

  @Test
  void getPageLayoutStyleOverrides_dataServiceNotFoundIsNotFound() throws Exception {
    when(pageService.load(PAGE_ID))
        .thenThrow(new IPSDataService.DataServiceNotFoundException(PAGE_ID));

    assertThrows(
        PageNotFoundException.class, () -> adaptor.getPageLayoutStyleOverrides(BASE, PAGE_ID));
  }

  @Test
  void updatePageLayoutStyleOverrides_headOnlyPreservesOtherPageFields() throws Exception {
    PSPage page = newPage("<style>old</style>", null);
    PSTemplate template = newTemplate(false);
    when(pageService.load(PAGE_ID)).thenReturn(page);
    when(itemWorkflowService.isModifiableByUser(PAGE_ID)).thenReturn(true);
    stubSummaryCheckout("author1");
    when(wfHelper.isCheckedOutToCurrentUser(PAGE_ID)).thenReturn(true);
    when(templateService.load(TEMPLATE_ID)).thenReturn(template);
    stubSaveEcho();

    PageLayoutStyleOverrides request = new PageLayoutStyleOverrides();
    request.setHead(NEW_HEAD);

    try (MockedStatic<PSPreviewPageUtils> ignored = stubPreviewUtils()) {
      PageLayoutStyleOverrides result =
          adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, request);

      assertEquals(NEW_HEAD, result.getHead());
      assertEquals(PAGE_ID, result.getId());
      assertNotNull(result.getBody());
    }

    ArgumentCaptor<PSPage> saved = ArgumentCaptor.forClass(PSPage.class);
    verify(pageService).save(saved.capture());
    PSPage persisted = saved.getValue();
    assertEquals(NEW_HEAD, persisted.getAdditionalHeadContent());
    assertEquals("desc", persisted.getDescription());
    assertEquals("Home", persisted.getTitle());
    assertEquals("Home", persisted.getLinkTitle());
    assertEquals("after-start", persisted.getAfterBodyStartContent());
    assertEquals("before-close", persisted.getBeforeBodyCloseContent());
    assertEquals(Integer.valueOf(4), persisted.getWorkflowId());
    assertEquals(TEMPLATE_ID, persisted.getTemplateId());
    verify(itemWorkflowService, never()).checkOut(anyString());
    verify(itemWorkflowService, never()).checkIn(anyString());
  }

  @Test
  void updatePageLayoutStyleOverrides_unlockedRegionReordersAndAddsWidgetAndChecksBackIn()
      throws Exception {
    PSPage page = newPage(null, pageBranches("w1", "w2"));
    PSTemplate template = newTemplate(false);
    when(pageService.load(PAGE_ID)).thenReturn(page);
    when(itemWorkflowService.isModifiableByUser(PAGE_ID)).thenReturn(true);
    stubSummaryCheckout("");
    when(wfHelper.isCheckedOutToCurrentUser(PAGE_ID)).thenReturn(false);
    when(templateService.load(TEMPLATE_ID)).thenReturn(template);
    when(widgetService.load(anyString())).thenReturn(new PSWidgetDefinition());
    stubSaveEchoWithGeneratedWidgetIds();

    PageLayoutStyleOverrides request =
        overridesWithBody(
            overrideRegion(
                overrideWidget("101", "w2", WIDGET_DEF),
                overrideWidget("100", "w1", WIDGET_DEF),
                overrideWidget(null, "w3", "defNew")));

    try (MockedStatic<PSPreviewPageUtils> ignored = stubPreviewUtils()) {
      PageLayoutStyleOverrides result =
          adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, request);

      assertNotNull(result.getBody());
      assertEquals(1, result.getBody().size());
      List<String> names =
          result.getBody().get(0).getWidgets().stream().map(Widget::getName).toList();
      assertEquals(List.of("w2", "w1", "w3"), names);
    }

    ArgumentCaptor<PSPage> saved = ArgumentCaptor.forClass(PSPage.class);
    verify(pageService).save(saved.capture());
    PSRegionWidgets regionWidgets = saved.getValue().getRegionBranches().getRegion(REGION_ID);
    assertNotNull(regionWidgets);
    List<String> persistedNames =
        regionWidgets.getWidgetItems().stream()
            .map(item -> item.getName().orElse(null))
            .toList();
    assertEquals(List.of("w2", "w1", "w3"), persistedNames);
    verify(itemWorkflowService).checkOut(PAGE_ID);
    verify(itemWorkflowService).checkIn(PAGE_ID);
  }

  @Test
  void updatePageLayoutStyleOverrides_lockedTemplateRegionIsIgnoredWhileHeadSaves()
      throws Exception {
    PSPage page = newPage("<style>old</style>", pageBranches("w-page"));
    PSTemplate template = newTemplate(true);
    when(pageService.load(PAGE_ID)).thenReturn(page);
    when(itemWorkflowService.isModifiableByUser(PAGE_ID)).thenReturn(true);
    stubSummaryCheckout("author1");
    when(wfHelper.isCheckedOutToCurrentUser(PAGE_ID)).thenReturn(true);
    when(templateService.load(TEMPLATE_ID)).thenReturn(template);
    when(widgetService.load(anyString())).thenReturn(new PSWidgetDefinition());
    stubSaveEcho();

    PageLayoutStyleOverrides request =
        overridesWithBody(overrideRegion(overrideWidget(null, "hacked", WIDGET_DEF)));
    request.setHead(NEW_HEAD);

    try (MockedStatic<PSPreviewPageUtils> ignored = stubPreviewUtils()) {
      PageLayoutStyleOverrides result =
          adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, request);

      assertEquals(NEW_HEAD, result.getHead());
      Region bodyRegion = result.getBody().get(0);
      assertFalse(bodyRegion.isEditable());
      assertEquals("tpl-w", bodyRegion.getWidgets().get(0).getName());
    }

    ArgumentCaptor<PSPage> saved = ArgumentCaptor.forClass(PSPage.class);
    verify(pageService).save(saved.capture());
    assertEquals(NEW_HEAD, saved.getValue().getAdditionalHeadContent());
    List<String> persistedNames =
        saved.getValue().getRegionBranches().getRegion(REGION_ID).getWidgetItems().stream()
            .map(item -> item.getName().orElse(null))
            .toList();
    assertEquals(List.of("w-page"), persistedNames);
  }

  @Test
  void updatePageLayoutStyleOverrides_lockedOnlyBodyChangeDoesNotSave() throws Exception {
    PSPage page = newPage("<style>old</style>", pageBranches("w-page"));
    PSTemplate template = newTemplate(true);
    when(pageService.load(PAGE_ID)).thenReturn(page);
    when(itemWorkflowService.isModifiableByUser(PAGE_ID)).thenReturn(true);
    stubSummaryCheckout("author1");
    when(wfHelper.isCheckedOutToCurrentUser(PAGE_ID)).thenReturn(true);
    when(templateService.load(TEMPLATE_ID)).thenReturn(template);
    when(widgetService.load(anyString())).thenReturn(new PSWidgetDefinition());

    PageLayoutStyleOverrides request =
        overridesWithBody(overrideRegion(overrideWidget(null, "hacked", WIDGET_DEF)));

    try (MockedStatic<PSPreviewPageUtils> ignored = stubPreviewUtils()) {
      PageLayoutStyleOverrides result =
          adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, request);

      assertEquals("<style>old</style>", result.getHead());
      assertFalse(result.getBody().get(0).isEditable());
    }

    verify(pageService, never()).save(any(PSPage.class));
    verify(itemWorkflowService, never()).checkOut(anyString());
    verify(itemWorkflowService, never()).checkIn(anyString());
  }


  @Test
  void getPageLayoutStyleOverrides_exposesWidgetInspectorFieldsAndRegionCssClass()
      throws Exception {
    PSPage page = newPage(NEW_HEAD, pageBranches("w1"));
    PSWidgetItem item =
        page.getRegionBranches().getRegion(REGION_ID).getWidgetItems().get(0);
    item.setDescription("Lead banner");
    item.setProperties(Map.of("variant", "wide", "count", 42));
    item.setCssProperties(Map.of("class", "hero"));
    page.getRegionBranches().getRegions().get(0).setCssClass("landing");
    PSTemplate template = newTemplate(false);
    when(pageService.load(PAGE_ID)).thenReturn(page);
    when(itemWorkflowService.isModifiableByUser(PAGE_ID)).thenReturn(true);
    when(templateService.load(TEMPLATE_ID)).thenReturn(template);
    when(widgetService.load(WIDGET_DEF)).thenReturn(new PSWidgetDefinition());

    try (MockedStatic<PSPreviewPageUtils> ignored = stubPreviewUtils()) {
      PageLayoutStyleOverrides result = adaptor.getPageLayoutStyleOverrides(BASE, PAGE_ID);

      Region bodyRegion = result.getBody().get(0);
      assertEquals("landing", bodyRegion.getCssClass());
      Widget widget = bodyRegion.getWidgets().get(0);
      assertEquals("Lead banner", widget.getDescription());
      assertEquals(
          List.of(
              new WidgetProperty("count", "42"), new WidgetProperty("variant", "\"wide\"")),
          widget.getProperties());
      assertEquals(
          List.of(new WidgetProperty("class", "\"hero\"")), widget.getCssProperties());
    }
  }

  @Test
  void updatePageLayoutStyleOverrides_appliesInspectorFieldsInUnlockedRegion()
      throws Exception {
    PSPage page = newPage(null, pageBranches("w1"));
    PSTemplate template = newTemplate(false);
    when(pageService.load(PAGE_ID)).thenReturn(page);
    when(itemWorkflowService.isModifiableByUser(PAGE_ID)).thenReturn(true);
    stubSummaryCheckout("");
    when(wfHelper.isCheckedOutToCurrentUser(PAGE_ID)).thenReturn(false);
    when(templateService.load(TEMPLATE_ID)).thenReturn(template);
    when(widgetService.load(anyString())).thenReturn(new PSWidgetDefinition());
    stubSaveEcho();

    Widget submitted = overrideWidget("100", "w1-renamed", WIDGET_DEF);
    submitted.setDescription("Lead banner");
    submitted.setProperties(
        List.of(
            new WidgetProperty("variant", "\"wide\""), new WidgetProperty("count", "42")));
    submitted.setCssProperties(List.of(new WidgetProperty("class", "\"hero\"")));
    Region region = overrideRegion(submitted);
    region.setCssClass("landing");
    PageLayoutStyleOverrides request = overridesWithBody(region);

    try (MockedStatic<PSPreviewPageUtils> ignored = stubPreviewUtils()) {
      PageLayoutStyleOverrides result =
          adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, request);

      Region bodyRegion = result.getBody().get(0);
      assertEquals("landing", bodyRegion.getCssClass());
      Widget widget = bodyRegion.getWidgets().get(0);
      assertEquals("w1-renamed", widget.getName());
      assertEquals("Lead banner", widget.getDescription());
      assertEquals(
          List.of(
              new WidgetProperty("count", "42"), new WidgetProperty("variant", "\"wide\"")),
          widget.getProperties());
    }

    ArgumentCaptor<PSPage> saved = ArgumentCaptor.forClass(PSPage.class);
    verify(pageService).save(saved.capture());
    PSWidgetItem persisted =
        saved.getValue().getRegionBranches().getRegion(REGION_ID).getWidgetItems().get(0);
    assertEquals("w1-renamed", persisted.getName().orElse(null));
    assertEquals("Lead banner", persisted.getDescription().orElse(null));
    assertEquals(Map.of("variant", "wide", "count", 42), persisted.getProperties());
    assertEquals(Map.of("class", "hero"), persisted.getCssProperties());
    assertEquals(
        "landing",
        saved.getValue().getRegionBranches().getRegions().stream()
            .filter(r -> REGION_ID.equals(r.getRegionId()))
            .findFirst()
            .orElseThrow()
            .getCssClass());
  }

  @Test
  void updatePageLayoutStyleOverrides_ignoresInspectorFieldsInLockedRegion()
      throws Exception {
    PSPage page = newPage("<style>old</style>", pageBranches("w-page"));
    PSTemplate template = newTemplate(true);
    when(pageService.load(PAGE_ID)).thenReturn(page);
    when(itemWorkflowService.isModifiableByUser(PAGE_ID)).thenReturn(true);
    stubSummaryCheckout("author1");
    when(wfHelper.isCheckedOutToCurrentUser(PAGE_ID)).thenReturn(true);
    when(templateService.load(TEMPLATE_ID)).thenReturn(template);
    when(widgetService.load(anyString())).thenReturn(new PSWidgetDefinition());

    Widget hacked = overrideWidget("900", "tpl-w", WIDGET_DEF);
    hacked.setDescription("hacked");
    hacked.setProperties(List.of(new WidgetProperty("variant", "\"hacked\"")));
    hacked.setCssProperties(List.of(new WidgetProperty("class", "\"hacked\"")));
    Region region = overrideRegion(hacked);
    region.setCssClass("hacked-class");
    PageLayoutStyleOverrides request = overridesWithBody(region);

    try (MockedStatic<PSPreviewPageUtils> ignored = stubPreviewUtils()) {
      PageLayoutStyleOverrides result =
          adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, request);

      Region bodyRegion = result.getBody().get(0);
      assertFalse(bodyRegion.isEditable());
      assertNull(bodyRegion.getCssClass());
      Widget widget = bodyRegion.getWidgets().get(0);
      assertEquals("tpl-w", widget.getName());
      assertNull(widget.getDescription());
      assertNull(widget.getProperties());
      assertNull(widget.getCssProperties());
    }

    verify(pageService, never()).save(any(PSPage.class));
  }

  @Test
  void updatePageLayoutStyleOverrides_rejectsRenameToExistingWidgetName()
      throws Exception {
    PSPage page = newPage(null, pageBranches("w1", "w2"));
    PSTemplate template = newTemplate(false);
    when(pageService.load(PAGE_ID)).thenReturn(page);
    when(itemWorkflowService.isModifiableByUser(PAGE_ID)).thenReturn(true);
    stubSummaryCheckout("author1");
    when(wfHelper.isCheckedOutToCurrentUser(PAGE_ID)).thenReturn(true);
    when(templateService.load(TEMPLATE_ID)).thenReturn(template);
    when(widgetService.load(anyString())).thenReturn(new PSWidgetDefinition());

    Widget submitted = overrideWidget("100", "W2", WIDGET_DEF);
    submitted.setDescription("renamed onto the other widget's name");
    PageLayoutStyleOverrides request =
        overridesWithBody(
            overrideRegion(submitted, overrideWidget("101", "w2", WIDGET_DEF)));

    try (MockedStatic<PSPreviewPageUtils> ignored = stubPreviewUtils()) {
      RuntimeException thrown =
          assertThrows(
              RuntimeException.class,
              () -> adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, request));
      assertTrue(thrown.getMessage().contains("already in use"));
    }
    verify(pageService, never()).save(any(PSPage.class));
  }

  @Test
  void updatePageLayoutStyleOverrides_rejectsRenameToTemplateWidgetName()
      throws Exception {
    // #9488 codex round 3: a rename colliding with a locked template
    // widget's name must fail even though template widgets never appear
    // in the page region branches.
    PSPage page = newPage(null, twoRegionBranches());
    PSTemplate template = twoRegionTemplate();
    template.getRegionTree().setRegionWidgets("main", List.of(widgetItem("900", "tpl-w", WIDGET_DEF)));
    when(pageService.load(PAGE_ID)).thenReturn(page);
    when(itemWorkflowService.isModifiableByUser(PAGE_ID)).thenReturn(true);
    stubSummaryCheckout("author1");
    when(wfHelper.isCheckedOutToCurrentUser(PAGE_ID)).thenReturn(true);
    when(templateService.load(TEMPLATE_ID)).thenReturn(template);
    when(widgetService.load(anyString())).thenReturn(new PSWidgetDefinition());

    PageLayoutStyleOverrides request =
        overridesWithBody(
            namedRegion("main", overrideWidget("100", "Hero", WIDGET_DEF)),
            namedRegion("sidebar", overrideWidget("200", "tpl-w", WIDGET_DEF)));

    try (MockedStatic<PSPreviewPageUtils> ignored = stubPreviewUtils()) {
      RuntimeException thrown =
          assertThrows(
              RuntimeException.class,
              () -> adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, request));
      assertTrue(thrown.getMessage().contains("already in use"));
    }
    verify(pageService, never()).save(any(PSPage.class));
  }

  @Test
  void updatePageLayoutStyleOverrides_rejectsInvalidPropertyJson() throws Exception {
    PSPage page = newPage(null, pageBranches("w1"));
    PSTemplate template = newTemplate(false);
    when(pageService.load(PAGE_ID)).thenReturn(page);
    when(itemWorkflowService.isModifiableByUser(PAGE_ID)).thenReturn(true);
    stubSummaryCheckout("author1");
    when(wfHelper.isCheckedOutToCurrentUser(PAGE_ID)).thenReturn(true);
    when(templateService.load(TEMPLATE_ID)).thenReturn(template);
    when(widgetService.load(anyString())).thenReturn(new PSWidgetDefinition());

    Widget submitted = overrideWidget("100", "w1", WIDGET_DEF);
    submitted.setProperties(List.of(new WidgetProperty("variant", "{not-json")));
    PageLayoutStyleOverrides request = overridesWithBody(overrideRegion(submitted));

    try (MockedStatic<PSPreviewPageUtils> ignored = stubPreviewUtils()) {
      RuntimeException thrown =
          assertThrows(
              RuntimeException.class,
              () -> adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, request));
      assertTrue(thrown.getMessage().contains("must be valid JSON"));
    }
    verify(pageService, never()).save(any(PSPage.class));
  }

  @Test
  void updatePageLayoutStyleOverrides_rejectsTrailingTokensInPropertyJson() throws Exception {
    // #9536: trailing tokens must fail closed via explicit FAIL_ON_TRAILING_TOKENS
    // on WIDGET_PROPERTY_MAPPER, not a Jackson major-version default.
    for (String valueJson : List.of("42 43", "{} trailing")) {
      PSPage page = newPage(null, pageBranches("w1"));
      PSTemplate template = newTemplate(false);
      when(pageService.load(PAGE_ID)).thenReturn(page);
      when(itemWorkflowService.isModifiableByUser(PAGE_ID)).thenReturn(true);
      stubSummaryCheckout("author1");
      when(wfHelper.isCheckedOutToCurrentUser(PAGE_ID)).thenReturn(true);
      when(templateService.load(TEMPLATE_ID)).thenReturn(template);
      when(widgetService.load(anyString())).thenReturn(new PSWidgetDefinition());

      Widget submitted = overrideWidget("100", "w1", WIDGET_DEF);
      submitted.setProperties(List.of(new WidgetProperty("variant", valueJson)));
      PageLayoutStyleOverrides request = overridesWithBody(overrideRegion(submitted));

      try (MockedStatic<PSPreviewPageUtils> ignored = stubPreviewUtils()) {
        RuntimeException thrown =
            assertThrows(
                RuntimeException.class,
                () -> adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, request),
                valueJson);
        assertTrue(thrown.getMessage().contains("must be valid JSON"), valueJson);
      }
      verify(pageService, never()).save(any(PSPage.class));
    }
  }

  @Test
  void updatePageLayoutStyleOverrides_rejectsBlankPropertyName() throws Exception {
    PSPage page = newPage(null, pageBranches("w1"));
    PSTemplate template = newTemplate(false);
    when(pageService.load(PAGE_ID)).thenReturn(page);
    when(itemWorkflowService.isModifiableByUser(PAGE_ID)).thenReturn(true);
    stubSummaryCheckout("author1");
    when(wfHelper.isCheckedOutToCurrentUser(PAGE_ID)).thenReturn(true);
    when(templateService.load(TEMPLATE_ID)).thenReturn(template);
    when(widgetService.load(anyString())).thenReturn(new PSWidgetDefinition());

    Widget submitted = overrideWidget("100", "w1", WIDGET_DEF);
    submitted.setCssProperties(List.of(new WidgetProperty(" ", "\"hero\"")));
    PageLayoutStyleOverrides request = overridesWithBody(overrideRegion(submitted));

    try (MockedStatic<PSPreviewPageUtils> ignored = stubPreviewUtils()) {
      RuntimeException thrown =
          assertThrows(
              RuntimeException.class,
              () -> adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, request));
      assertTrue(thrown.getMessage().contains("property name is required"));
    }
    verify(pageService, never()).save(any(PSPage.class));
  }

  @Test
  void updatePageLayoutStyleOverrides_crossRegionMoveRelocatesExistingWidget() throws Exception {
    // #9370: Hero (id 100) submitted under sidebar instead of main must
    // relocate the existing instance instead of failing "Cannot find
    // widget id ... on region sidebar".
    PSPage page = newPage(null, twoRegionBranches());
    PSWidgetItem heroItem = page.getRegionBranches().getRegion("main").getWidgetItems().get(0);
    heroItem.setProperties(new java.util.HashMap<>(Map.of("title", "Hello")));
    stubAssigneeEditablePage(page);
    stubSaveEcho();

    PageLayoutStyleOverrides request =
        overridesWithBody(
            namedRegion("main"),
            namedRegion(
                "sidebar",
                overrideWidget("200", "Side", WIDGET_DEF),
                overrideWidget("100", "Hero", WIDGET_DEF)));

    try (MockedStatic<PSPreviewPageUtils> ignored = stubPreviewUtils()) {
      PageLayoutStyleOverrides result =
          adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, request);
      Region sidebar = result.getBody().stream()
          .filter(r -> r.getName().equals("sidebar"))
          .findFirst()
          .orElseThrow();
      assertEquals(
          List.of("Side", "Hero"),
          sidebar.getWidgets().stream().map(Widget::getName).toList());
    }

    ArgumentCaptor<PSPage> saved = ArgumentCaptor.forClass(PSPage.class);
    verify(pageService).save(saved.capture());
    PSRegionBranches branches = saved.getValue().getRegionBranches();
    PSRegionWidgets mainWidgets = branches.getRegion("main");
    assertTrue(mainWidgets == null || mainWidgets.getWidgetItems().isEmpty());
    assertEquals(
        List.of("200", "100"),
        branches.getRegion("sidebar").getWidgetItems().stream()
            .map(item -> item.getId())
            .toList());
    // The relocated instance is the original configured widget, not a
    // recreation from submitted id/type/name (#9370 Codex P1).
    PSWidgetItem relocatedItem = branches.getRegion("sidebar").getWidgetItems().get(1);
    assertEquals(heroItem, relocatedItem);
    assertEquals("Hello", relocatedItem.getProperties().get("title"));
  }

  @Test
  void updatePageLayoutStyleOverrides_crossRegionMoveByIdBeatsNameCollision() throws Exception {
    // #9370 Codex P2: destination already has a different widget named
    // Hero (id 200, removed by omission); moving main's Hero (id 100)
    // there must claim the id-100 instance, not the namesake.
    PSPage page = newPage(null, twoRegionBranches());
    PSWidgetItem heroItem = page.getRegionBranches().getRegion("main").getWidgetItems().get(0);
    heroItem.setProperties(new java.util.HashMap<>(Map.of("title", "Mine")));
    page.getRegionBranches().getRegion("sidebar").getWidgetItems().get(0).setName("Hero");
    stubAssigneeEditablePage(page);
    stubSaveEcho();

    PageLayoutStyleOverrides request =
        overridesWithBody(
            namedRegion("main"),
            namedRegion("sidebar", overrideWidget("100", "Hero", WIDGET_DEF)));

    try (MockedStatic<PSPreviewPageUtils> ignored = stubPreviewUtils()) {
      adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, request);
    }

    ArgumentCaptor<PSPage> saved = ArgumentCaptor.forClass(PSPage.class);
    verify(pageService).save(saved.capture());
    List<PSWidgetItem> sidebarWidgets =
        saved.getValue().getRegionBranches().getRegion("sidebar").getWidgetItems();
    assertEquals(1, sidebarWidgets.size());
    assertEquals(heroItem, sidebarWidgets.get(0));
    assertEquals("Mine", sidebarWidgets.get(0).getProperties().get("title"));
  }

  @Test
  void updatePageLayoutStyleOverrides_relocationPersistsCollisionFreeName() throws Exception {
    // #9370 Codex r3: client renames a relocated widget to a
    // collision-free name; the server must persist that name on the
    // reused instance instead of leaving two "Hero" widgets behind.
    PSPage page = newPage(null, twoRegionBranches());
    PSWidgetItem heroItem = page.getRegionBranches().getRegion("main").getWidgetItems().get(0);
    page.getRegionBranches().getRegion("sidebar").getWidgetItems().get(0).setName("Hero");
    stubAssigneeEditablePage(page);
    stubSaveEcho();

    PageLayoutStyleOverrides request =
        overridesWithBody(
            namedRegion("main"),
            namedRegion(
                "sidebar",
                overrideWidget("200", "Hero", WIDGET_DEF),
                overrideWidget("100", "Hero 2", WIDGET_DEF)));

    try (MockedStatic<PSPreviewPageUtils> ignored = stubPreviewUtils()) {
      adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, request);
    }

    ArgumentCaptor<PSPage> saved = ArgumentCaptor.forClass(PSPage.class);
    verify(pageService).save(saved.capture());
    List<PSWidgetItem> sidebarWidgets =
        saved.getValue().getRegionBranches().getRegion("sidebar").getWidgetItems();
    assertEquals(
        List.of("Hero", "Hero 2"),
        sidebarWidgets.stream().map(item -> item.getName().orElse(null)).toList());
    assertEquals(heroItem, sidebarWidgets.get(1));
  }

  @Test
  void updatePageLayoutStyleOverrides_destinationOnlyRelocationClearsSourceAssociation()
      throws Exception {
    // #9370 Codex r3: a payload submitting only the destination region
    // must not leave the relocated widget associated with its source.
    PSPage page = newPage(null, twoRegionBranches());
    stubAssigneeEditablePage(page);
    stubSaveEcho();

    PageLayoutStyleOverrides request =
        overridesWithBody(
            namedRegion(
                "sidebar",
                overrideWidget("200", "Side", WIDGET_DEF),
                overrideWidget("100", "Hero", WIDGET_DEF)));

    try (MockedStatic<PSPreviewPageUtils> ignored = stubPreviewUtils()) {
      adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, request);
    }

    ArgumentCaptor<PSPage> saved = ArgumentCaptor.forClass(PSPage.class);
    verify(pageService).save(saved.capture());
    PSRegionBranches branches = saved.getValue().getRegionBranches();
    PSRegionWidgets mainWidgets = branches.getRegion("main");
    assertTrue(mainWidgets == null || mainWidgets.getWidgetItems().isEmpty());
    assertEquals(
        List.of("200", "100"),
        branches.getRegion("sidebar").getWidgetItems().stream()
            .map(item -> item.getId())
            .toList());
  }

  @Test
  void updatePageLayoutStyleOverrides_unknownRegionDoesNotFailAfterSave() throws Exception {
    // #9370 Codex r3: unknown regions are ignored by updateRegionInfo;
    // the asset pass must skip them instead of NPEing after persistence.
    PSPage page = newPage(null, twoRegionBranches());
    stubAssigneeEditablePage(page);
    stubSaveEcho();

    PageLayoutStyleOverrides request =
        overridesWithBody(
            namedRegion("ghost", overrideWidget("555", "Ghost", WIDGET_DEF)),
            namedRegion("main", overrideWidget("100", "Hero", WIDGET_DEF)));

    try (MockedStatic<PSPreviewPageUtils> ignored = stubPreviewUtils()) {
      adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, request);
    }
    verify(pageService).save(any(PSPage.class));
  }

  @Test
  void updatePageLayoutStyleOverrides_existingLocalAssetIsNotRewritten() throws Exception {
    // #9370 Codex r4: layout-only saves must not re-run the asset pass
    // over existing widgets — their wire fields are string-serialized
    // and writing them back would corrupt multi-valued content.
    PSPage page = newPage(null, pageBranches("Hero"));
    PSTemplate template = newTemplate(false);
    when(pageService.load(PAGE_ID)).thenReturn(page);
    when(itemWorkflowService.isModifiableByUser(PAGE_ID)).thenReturn(true);
    stubSummaryCheckout("");
    when(wfHelper.isCheckedOutToCurrentUser(PAGE_ID)).thenReturn(false);
    when(templateService.load(TEMPLATE_ID)).thenReturn(template);
    when(widgetService.load(anyString())).thenReturn(new PSWidgetDefinition());
    stubSaveEcho();

    Widget existing = overrideWidget("100", "Hero", WIDGET_DEF);
    Asset asset = new Asset();
    com.percussion.rest.assets.AssetField field = new com.percussion.rest.assets.AssetField();
    field.setName("tags");
    field.setValue("[a, b]");
    asset.setFields(new com.percussion.rest.assets.AssetFieldList(List.of(field)));
    existing.setAsset(asset);

    PageLayoutStyleOverrides request = overridesWithBody(overrideRegion(existing));

    try (MockedStatic<PSPreviewPageUtils> ignored = stubPreviewUtils()) {
      adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, request);
    }
    verify(pageService).save(any(PSPage.class));
    verify(assetService, never()).save(any(com.percussion.assetmanagement.data.PSAsset.class));
    verify(assetService, never()).createAssetWidgetRelationship(any());
  }

  @Test
  void updatePageLayoutStyleOverrides_duplicateClonesSourceConfiguration() throws Exception {
    // #9370 Codex r4: an id-less duplicate carrying duplicateOfId clones
    // the source instance's persisted properties/CSS/description.
    PSPage page = newPage(null, pageBranches("Hero"));
    PSWidgetItem heroItem = page.getRegionBranches().getRegion(REGION_ID).getWidgetItems().get(0);
    heroItem.setDescription("Hero desc");
    heroItem.setProperties(new java.util.HashMap<>(Map.of("title", "Hello")));
    heroItem.setCssProperties(new java.util.HashMap<>(Map.of("bg", "red")));
    PSTemplate template = newTemplate(false);
    when(pageService.load(PAGE_ID)).thenReturn(page);
    when(itemWorkflowService.isModifiableByUser(PAGE_ID)).thenReturn(true);
    stubSummaryCheckout("");
    when(wfHelper.isCheckedOutToCurrentUser(PAGE_ID)).thenReturn(false);
    when(templateService.load(TEMPLATE_ID)).thenReturn(template);
    when(widgetService.load(anyString())).thenReturn(new PSWidgetDefinition());
    stubSaveEchoWithGeneratedWidgetIds();

    Widget copy = overrideWidget(null, "Hero 2", WIDGET_DEF);
    copy.setDuplicateOfId("100");
    PageLayoutStyleOverrides request =
        overridesWithBody(
            overrideRegion(overrideWidget("100", "Hero", WIDGET_DEF), copy));

    try (MockedStatic<PSPreviewPageUtils> ignored = stubPreviewUtils()) {
      adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, request);
    }

    ArgumentCaptor<PSPage> saved = ArgumentCaptor.forClass(PSPage.class);
    verify(pageService).save(saved.capture());
    PSWidgetItem savedCopy =
        saved.getValue().getRegionBranches().getRegion(REGION_ID).getWidgetItems().get(1);
    assertEquals("Hero 2", savedCopy.getName().orElse(null));
    assertEquals("999", savedCopy.getId());
    assertEquals("Hero desc", savedCopy.getDescription().orElse(null));
    assertEquals(Map.of("title", "Hello"), savedCopy.getProperties());
    assertEquals(Map.of("bg", "red"), savedCopy.getCssProperties());
  }

  @Test
  void updatePageLayoutStyleOverrides_duplicateLocalAssetClonesTypedFields() throws Exception {
    // #9370 Codex r5: duplicating a local-asset widget clones the source
    // asset's typed fields server-side; lossy wire strings ("[a, b]")
    // must not become the copy's value.
    PSPage page = newPage(null, pageBranches("Hero"));
    PSTemplate template = newTemplate(false);
    when(pageService.load(PAGE_ID)).thenReturn(page);
    when(itemWorkflowService.isModifiableByUser(PAGE_ID)).thenReturn(true);
    stubSummaryCheckout("");
    when(wfHelper.isCheckedOutToCurrentUser(PAGE_ID)).thenReturn(false);
    when(templateService.load(TEMPLATE_ID)).thenReturn(template);
    when(widgetService.load(anyString())).thenReturn(new PSWidgetDefinition());
    stubSaveEchoWithGeneratedWidgetIds();

    PSRelationshipConfig config = mock(PSRelationshipConfig.class);
    when(config.getName()).thenReturn("LocalContent");
    PSRelationship sourceRel = mock(PSRelationship.class);
    when(sourceRel.getConfig()).thenReturn(config);
    when(sourceRel.getDependent())
        .thenReturn(mock(com.percussion.design.objectstore.PSLocator.class));
    when(idMapper.getString(any(com.percussion.design.objectstore.PSLocator.class)))
        .thenReturn("55-101-3");

    PSAsset sourceAsset = new PSAsset();
    sourceAsset.setId("55-101-3");
    sourceAsset.setType("percRichTextAsset");
    sourceAsset.setName("local-hero");
    sourceAsset.getFields().put("tags", new ArrayList<>(List.of("a", "b")));
    when(assetService.load("55-101-3", true)).thenReturn(sourceAsset);
    when(assetService.save(any(PSAsset.class)))
        .thenAnswer(
            invocation -> {
              PSAsset savedAsset = invocation.getArgument(0, PSAsset.class);
              savedAsset.setId("66-101-3");
              return savedAsset;
            });

    Widget copy = overrideWidget(null, "Hero 2", WIDGET_DEF);
    copy.setDuplicateOfId("100");
    Asset asset = new Asset();
    com.percussion.rest.assets.AssetField field = new com.percussion.rest.assets.AssetField();
    field.setName("tags");
    field.setValue("[a, b]");
    asset.setFields(new com.percussion.rest.assets.AssetFieldList(List.of(field)));
    copy.setAsset(asset);

    PageLayoutStyleOverrides request =
        overridesWithBody(
            overrideRegion(overrideWidget("100", "Hero", WIDGET_DEF), copy));

    MockedStatic<PSPreviewPageUtils> preview = mockStatic(PSPreviewPageUtils.class);
    preview
        .when(() -> PSPreviewPageUtils.getUsedPageAssets(any(PSPage.class), any(PSTemplate.class)))
        .thenReturn(Map.of("100", sourceRel));
    preview
        .when(() -> PSPreviewPageUtils.getEmptyTemplateWidgets(any(PSTemplate.class)))
        .thenReturn(Set.of());
    try (preview) {
      adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, request);
    }

    ArgumentCaptor<PSAsset> savedAsset = ArgumentCaptor.forClass(PSAsset.class);
    verify(assetService, times(1)).save(savedAsset.capture());
    assertEquals(List.of("a", "b"), savedAsset.getValue().getFields().get("tags"));
    ArgumentCaptor<PSAssetWidgetRelationship> rel =
        ArgumentCaptor.forClass(PSAssetWidgetRelationship.class);
    verify(assetService, times(1)).createAssetWidgetRelationship(rel.capture());
    assertEquals(999L, rel.getValue().getWidgetId());
    assertEquals("66-101-3", rel.getValue().getAssetId());
  }

  @Test
  void updatePageLayoutStyleOverrides_relocationRenameSyncsAssetRelationshipName()
      throws Exception {
    // #9370 Codex r6: renaming a relocated widget must sync its named
    // asset relationship (PDU_WIDGET_NAME) or the by-name content
    // finder loses the moved widget's content.
    PSPage page = newPage(null, twoRegionBranches());
    page.getRegionBranches().getRegion("sidebar").getWidgetItems().get(0).setName("Hero");
    stubAssigneeEditablePage(page);
    stubSaveEcho();

    PSRelationship rel = mock(PSRelationship.class);
    PSRelationshipConfig relConfig = mock(PSRelationshipConfig.class);
    when(relConfig.getName()).thenReturn("LocalContent");
    when(rel.getConfig()).thenReturn(relConfig);
    when(rel.getId()).thenReturn(77);
    when(rel.getDependent())
        .thenReturn(mock(com.percussion.design.objectstore.PSLocator.class));
    when(idMapper.getString(any(com.percussion.design.objectstore.PSLocator.class)))
        .thenReturn("55-101-3");

    PageLayoutStyleOverrides request =
        overridesWithBody(
            namedRegion("main"),
            namedRegion(
                "sidebar",
                overrideWidget("200", "Hero", WIDGET_DEF),
                overrideWidget("100", "Hero 2", WIDGET_DEF)));

    MockedStatic<PSPreviewPageUtils> preview = mockStatic(PSPreviewPageUtils.class);
    preview
        .when(() -> PSPreviewPageUtils.getUsedPageAssets(any(PSPage.class), any(PSTemplate.class)))
        .thenReturn(Map.of("100", rel));
    preview
        .when(() -> PSPreviewPageUtils.getEmptyTemplateWidgets(any(PSTemplate.class)))
        .thenReturn(Set.of());
    try (preview) {
      adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, request);
    }

    ArgumentCaptor<PSAssetWidgetRelationship> captor =
        ArgumentCaptor.forClass(PSAssetWidgetRelationship.class);
    verify(widgetAssetService, times(1)).updateAssetWidgetRelationship(captor.capture());
    assertEquals(77, captor.getValue().getRelationshipId());
    assertEquals("Hero 2", captor.getValue().getWidgetInstanceName().orElse(null));
    assertEquals("55-101-3", captor.getValue().getAssetId());
  }

  @Test
  void updatePage_crossRegionRelocationRenameSyncsAssetRelationshipName() throws Exception {
    // #9370 (Erlang/Codex P2 on final tip): the full-page save path
    // (updatePage -> createNewPage) must sync a relocated+renamed widget's
    // named asset relationship (PDU_WIDGET_NAME) exactly like the
    // layout-overrides path; discarding the rename orphans its content.
    PSPage page = newPage(null, twoRegionBranches());
    page.getRegionBranches().getRegion("sidebar").getWidgetItems().get(0).setName("Hero");

    PSCurrentUser admin = new PSCurrentUser();
    admin.setName("admin1");
    when(userService.getCurrentUser()).thenReturn(admin);
    when(userService.isAdminUser("admin1")).thenReturn(true);

    PSPathItem pathItem = mock(PSPathItem.class);
    when(pathItem.getType()).thenReturn("percPage");
    when(pathService.find(anyString())).thenReturn(pathItem);
    PSItemProperties props = new PSItemProperties();
    props.setId(PAGE_ID);
    props.setStatus("Draft");
    when(pathService.findItemProperties(anyString())).thenReturn(props);

    when(pageService.findPageByPath(anyString())).thenReturn(page);
    when(templateService.load(TEMPLATE_ID)).thenReturn(twoRegionTemplate());
    when(widgetService.load(anyString())).thenReturn(new PSWidgetDefinition());
    when(wfHelper.isCheckedOutToCurrentUser(PAGE_ID)).thenReturn(true);
    stubSummaryCheckout("");
    PSItemStateTransition transitions = mock(PSItemStateTransition.class);
    when(transitions.getStateName()).thenReturn("Draft");
    when(itemWorkflowService.getTransitions(PAGE_ID)).thenReturn(transitions);
    stubSaveEcho();

    PSContentItem contentItem = new PSContentItem();
    contentItem.setFields(new HashMap<>());
    when(contentItemDao.find(anyString())).thenReturn(contentItem);

    PSRelationship rel = mock(PSRelationship.class);
    PSRelationshipConfig relConfig = mock(PSRelationshipConfig.class);
    when(relConfig.getName()).thenReturn("LocalContent");
    when(rel.getConfig()).thenReturn(relConfig);
    when(rel.getId()).thenReturn(77);
    when(rel.getDependent())
        .thenReturn(mock(com.percussion.design.objectstore.PSLocator.class));
    when(idMapper.getString(any(com.percussion.design.objectstore.PSLocator.class)))
        .thenReturn("55-101-3");

    IPSWorkflowService workflowService = mock(IPSWorkflowService.class);
    PSWorkflow workflow = mock(PSWorkflow.class);
    when(workflow.getName()).thenReturn("Simple Workflow");
    when(workflowService.loadWorkflow(any())).thenReturn(workflow);

    Page toPage = new Page();
    toPage.setName("home");
    toPage.setSiteName("mysite");
    toPage.setFolderPath("/folder");
    toPage.setBody(
        new ArrayList<>(
            List.of(
                namedRegion("main"),
                namedRegion(
                    "sidebar",
                    overrideWidget("200", "Hero", WIDGET_DEF),
                    overrideWidget("100", "Hero 2", WIDGET_DEF)))));

    MockedStatic<PSPreviewPageUtils> preview = mockStatic(PSPreviewPageUtils.class);
    preview
        .when(() -> PSPreviewPageUtils.getUsedPageAssets(any(PSPage.class), any(PSTemplate.class)))
        .thenReturn(Map.of("100", rel));
    preview
        .when(() -> PSPreviewPageUtils.getEmptyTemplateWidgets(any(PSTemplate.class)))
        .thenReturn(Set.of());
    try (preview;
        var workflowLocator = mockStatic(PSWorkflowServiceLocator.class)) {
      workflowLocator.when(PSWorkflowServiceLocator::getWorkflowService).thenReturn(workflowService);
      adaptor.updatePage(BASE, toPage);
    }

    ArgumentCaptor<PSPage> saved = ArgumentCaptor.forClass(PSPage.class);
    ArgumentCaptor<PSAssetWidgetRelationship> captor =
        ArgumentCaptor.forClass(PSAssetWidgetRelationship.class);
    InOrder inOrder = inOrder(pageService, widgetAssetService);
    inOrder.verify(pageService).save(saved.capture());
    inOrder.verify(widgetAssetService, times(1)).updateAssetWidgetRelationship(captor.capture());
    assertEquals(77, captor.getValue().getRelationshipId());
    assertEquals("Hero 2", captor.getValue().getWidgetInstanceName().orElse(null));
    assertEquals("55-101-3", captor.getValue().getAssetId());

    List<PSWidgetItem> sidebarWidgets =
        saved.getValue().getRegionBranches().getRegion("sidebar").getWidgetItems();
    assertEquals(
        List.of("Hero", "Hero 2"),
        sidebarWidgets.stream().map(item -> item.getName().orElse(null)).toList());
  }

  @Test
  void updatePage_duplicateLocalAssetClonesTypedFieldsWhenSourceRemovedInSameSave()
      throws Exception {
    // #9370 / residual #9506 (Erlang BLOCK): the full-page save path must
    // resolve duplicateOfId against the PRE-change asset map, like the
    // overrides path does. Here the source widget (100, main) is removed
    // in the same save that places its id-less duplicate in sidebar, so a
    // post-save getUsedPageAssets re-query no longer contains the source;
    // the copy must still clone the source asset's typed multi-valued
    // fields instead of falling back to the lossy wire string "[a, b]".
    PSPage page = newPage(null, twoRegionBranches());

    PSCurrentUser admin = new PSCurrentUser();
    admin.setName("admin1");
    when(userService.getCurrentUser()).thenReturn(admin);
    when(userService.isAdminUser("admin1")).thenReturn(true);

    PSPathItem pathItem = mock(PSPathItem.class);
    when(pathItem.getType()).thenReturn("percPage");
    when(pathService.find(anyString())).thenReturn(pathItem);
    PSItemProperties props = new PSItemProperties();
    props.setId(PAGE_ID);
    props.setStatus("Draft");
    when(pathService.findItemProperties(anyString())).thenReturn(props);

    when(pageService.findPageByPath(anyString())).thenReturn(page);
    when(templateService.load(TEMPLATE_ID)).thenReturn(twoRegionTemplate());
    when(widgetService.load(anyString())).thenReturn(new PSWidgetDefinition());
    when(wfHelper.isCheckedOutToCurrentUser(PAGE_ID)).thenReturn(true);
    stubSummaryCheckout("");
    PSItemStateTransition transitions = mock(PSItemStateTransition.class);
    when(transitions.getStateName()).thenReturn("Draft");
    when(itemWorkflowService.getTransitions(PAGE_ID)).thenReturn(transitions);
    stubSaveEchoWithGeneratedWidgetIds();

    PSContentItem contentItem = new PSContentItem();
    contentItem.setFields(new HashMap<>());
    when(contentItemDao.find(anyString())).thenReturn(contentItem);

    PSRelationshipConfig config = mock(PSRelationshipConfig.class);
    when(config.getName()).thenReturn("LocalContent");
    PSRelationship sourceRel = mock(PSRelationship.class);
    when(sourceRel.getConfig()).thenReturn(config);
    when(sourceRel.getDependent())
        .thenReturn(mock(com.percussion.design.objectstore.PSLocator.class));
    when(idMapper.getString(any(com.percussion.design.objectstore.PSLocator.class)))
        .thenReturn("55-101-3");

    PSAsset sourceAsset = new PSAsset();
    sourceAsset.setId("55-101-3");
    sourceAsset.setType("percRichTextAsset");
    sourceAsset.setName("local-hero");
    sourceAsset.getFields().put("tags", new ArrayList<>(List.of("a", "b")));
    when(assetService.load("55-101-3", true)).thenReturn(sourceAsset);
    when(assetService.save(any(PSAsset.class)))
        .thenAnswer(
            invocation -> {
              PSAsset savedAsset = invocation.getArgument(0, PSAsset.class);
              savedAsset.setId("66-101-3");
              return savedAsset;
            });

    IPSWorkflowService workflowService = mock(IPSWorkflowService.class);
    PSWorkflow workflow = mock(PSWorkflow.class);
    when(workflow.getName()).thenReturn("Simple Workflow");
    when(workflowService.loadWorkflow(any())).thenReturn(workflow);

    Widget copy = overrideWidget(null, "Hero 2", WIDGET_DEF);
    copy.setDuplicateOfId("100");
    Asset asset = new Asset();
    com.percussion.rest.assets.AssetField field = new com.percussion.rest.assets.AssetField();
    field.setName("tags");
    field.setValue("[a, b]");
    asset.setFields(new com.percussion.rest.assets.AssetFieldList(List.of(field)));
    copy.setAsset(asset);

    Page toPage = new Page();
    toPage.setName("home");
    toPage.setSiteName("mysite");
    toPage.setFolderPath("/folder");
    // main is submitted empty: the source widget is removed in the same
    // save that places its duplicate in sidebar.
    toPage.setBody(
        new ArrayList<>(
            List.of(
                namedRegion("main"),
                namedRegion(
                    "sidebar", overrideWidget("200", "Side", WIDGET_DEF), copy))));

    MockedStatic<PSPreviewPageUtils> preview = mockStatic(PSPreviewPageUtils.class);
    // First (pre-change) snapshot still resolves the source; every later
    // (post-save) query sees the page without it.
    preview
        .when(() -> PSPreviewPageUtils.getUsedPageAssets(any(PSPage.class), any(PSTemplate.class)))
        .thenReturn(Map.of("100", sourceRel), Map.of());
    preview
        .when(() -> PSPreviewPageUtils.getEmptyTemplateWidgets(any(PSTemplate.class)))
        .thenReturn(Set.of());
    preview
        .when(
            () ->
                PSPreviewPageUtils.getOrphanedAssetsSummaries(
                    any(PSPage.class), any(PSTemplate.class)))
        .thenReturn(Set.of());
    try (preview;
        var workflowLocator = mockStatic(PSWorkflowServiceLocator.class)) {
      workflowLocator.when(PSWorkflowServiceLocator::getWorkflowService).thenReturn(workflowService);
      adaptor.updatePage(BASE, toPage);
    }

    ArgumentCaptor<PSAsset> savedAsset = ArgumentCaptor.forClass(PSAsset.class);
    verify(assetService, times(1)).save(savedAsset.capture());
    assertEquals(List.of("a", "b"), savedAsset.getValue().getFields().get("tags"));
    ArgumentCaptor<PSAssetWidgetRelationship> rel =
        ArgumentCaptor.forClass(PSAssetWidgetRelationship.class);
    verify(assetService, times(1)).createAssetWidgetRelationship(rel.capture());
    assertEquals(999L, rel.getValue().getWidgetId());
    assertEquals("66-101-3", rel.getValue().getAssetId());
  }

  @Test
  void updatePageLayoutStyleOverrides_unknownWidgetIdStillFailsClosed() throws Exception {
    PSPage page = newPage(null, twoRegionBranches());
    stubAssigneeEditablePage(page);
    stubSaveEcho();

    PageLayoutStyleOverrides request =
        overridesWithBody(
            namedRegion("sidebar", overrideWidget("424242", "Ghost", WIDGET_DEF)));

    try (MockedStatic<PSPreviewPageUtils> ignored = stubPreviewUtils()) {
      RuntimeException ex =
          assertThrows(
              RuntimeException.class,
              () -> adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, request));
      assertTrue(ex.getMessage().contains("Cannot find widget id 424242"));
    }
    verify(pageService, never()).save(any(PSPage.class));
  }

  @Test
  void updatePageLayoutStyleOverrides_duplicateSharedAssetWidgetPersistsRelationship()
      throws Exception {
    // #9370: a duplicated asset-backed widget (id-less, unique name) must
    // run the asset pass after save so its shared-asset relationship is
    // created against the persisted widget id.
    PSPage page = newPage(null, pageBranches("Hero"));
    PSTemplate template = newTemplate(false);
    when(pageService.load(PAGE_ID)).thenReturn(page);
    when(itemWorkflowService.isModifiableByUser(PAGE_ID)).thenReturn(true);
    stubSummaryCheckout("");
    when(wfHelper.isCheckedOutToCurrentUser(PAGE_ID)).thenReturn(false);
    when(templateService.load(TEMPLATE_ID)).thenReturn(template);
    when(widgetService.load(anyString())).thenReturn(new PSWidgetDefinition());
    stubSaveEchoWithGeneratedWidgetIds();

    PSPathItem pathItem = mock(PSPathItem.class);
    when(pathItem.getId()).thenReturn("77-101-9");
    when(pathService.find("Assets/SiteA/shared-hero")).thenReturn(pathItem);

    Widget copy = overrideWidget(null, "Hero 2", WIDGET_DEF);
    Asset asset = new Asset();
    asset.setFolderPath("Assets/SiteA");
    asset.setName("shared-hero");
    copy.setAsset(asset);

    PageLayoutStyleOverrides request =
        overridesWithBody(
            overrideRegion(overrideWidget("100", "Hero", WIDGET_DEF), copy));

    try (MockedStatic<PSPreviewPageUtils> ignored = stubPreviewUtils()) {
      adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, request);
    }

    ArgumentCaptor<PSAssetWidgetRelationship> rel =
        ArgumentCaptor.forClass(PSAssetWidgetRelationship.class);
    verify(assetService, times(1)).createAssetWidgetRelationship(rel.capture());
    assertEquals(PAGE_ID, rel.getValue().getOwnerId());
    assertEquals(999L, rel.getValue().getWidgetId());
    assertEquals("77-101-9", rel.getValue().getAssetId());
  }

  @Test
  void updatePageLayoutStyleOverrides_nonAssigneeIsForbidden() throws Exception {
    when(pageService.load(PAGE_ID)).thenReturn(newPage(null, null));
    when(itemWorkflowService.isModifiableByUser(PAGE_ID)).thenReturn(false);

    PageLayoutStyleOverrides request = new PageLayoutStyleOverrides();
    request.setHead(NEW_HEAD);

    assertThrows(
        NotAuthorizedException.class,
        () -> adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, request));
    verify(pageService, never()).save(any(PSPage.class));
    verify(itemWorkflowService, never()).checkOut(anyString());
  }

  @Test
  void updatePageLayoutStyleOverrides_checkoutHeldByAnotherUserIsConflict() throws Exception {
    when(pageService.load(PAGE_ID)).thenReturn(newPage(null, null));
    when(itemWorkflowService.isModifiableByUser(PAGE_ID)).thenReturn(true);
    stubSummaryCheckout("editor1");
    when(wfHelper.isCheckedOutToCurrentUser(PAGE_ID)).thenReturn(false);

    PageLayoutStyleOverrides request = new PageLayoutStyleOverrides();
    request.setHead(NEW_HEAD);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, request));
    assertEquals(409, ex.getResponse().getStatus());
    verify(pageService, never()).save(any(PSPage.class));
    verify(itemWorkflowService, never()).checkOut(anyString());
    verify(templateService, never()).load(anyString());
  }

  @Test
  void updatePageLayoutStyleOverrides_emptyPayloadIsBadRequest() throws Exception {
    WebApplicationException nullPayload =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, null));
    assertEquals(400, nullPayload.getResponse().getStatus());

    WebApplicationException emptyPayload =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.updatePageLayoutStyleOverrides(
                    BASE, PAGE_ID, new PageLayoutStyleOverrides()));
    assertEquals(400, emptyPayload.getResponse().getStatus());

    verify(pageService, never()).load(anyString());
    verify(itemWorkflowService, never()).isModifiableByUser(anyString());
  }

  @Test
  void updatePageLayoutStyleOverrides_headClearsWhenEmptyString() throws Exception {
    PSPage page = newPage(NEW_HEAD, null);
    PSTemplate template = newTemplate(false);
    when(pageService.load(PAGE_ID)).thenReturn(page);
    when(itemWorkflowService.isModifiableByUser(PAGE_ID)).thenReturn(true);
    stubSummaryCheckout("");
    when(wfHelper.isCheckedOutToCurrentUser(PAGE_ID)).thenReturn(true);
    when(templateService.load(TEMPLATE_ID)).thenReturn(template);
    stubSaveEcho();

    PageLayoutStyleOverrides request = new PageLayoutStyleOverrides();
    request.setHead("");

    try (MockedStatic<PSPreviewPageUtils> ignored = stubPreviewUtils()) {
      PageLayoutStyleOverrides result =
          adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, request);

      assertEquals("", result.getHead());
    }

    ArgumentCaptor<PSPage> saved = ArgumentCaptor.forClass(PSPage.class);
    verify(pageService).save(saved.capture());
    assertEquals("", saved.getValue().getAdditionalHeadContent());
    verify(itemWorkflowService, never()).checkOut(anyString());
    verify(itemWorkflowService, times(1)).isModifiableByUser(PAGE_ID);
  }

  @Test
  void updatePageLayoutStyleOverrides_saveFailureChecksBackInWhenItCheckedOut()
      throws Exception {
    PSPage page = newPage("<style>old</style>", null);
    PSTemplate template = newTemplate(false);
    when(pageService.load(PAGE_ID)).thenReturn(page);
    when(itemWorkflowService.isModifiableByUser(PAGE_ID)).thenReturn(true);
    stubSummaryCheckout("");
    when(wfHelper.isCheckedOutToCurrentUser(PAGE_ID)).thenReturn(false);
    when(templateService.load(TEMPLATE_ID)).thenReturn(template);
    when(pageService.save(any(PSPage.class)))
        .thenThrow(new PSDataServiceException("save failed"));

    PageLayoutStyleOverrides request = new PageLayoutStyleOverrides();
    request.setHead(NEW_HEAD);

    assertThrows(
        BackendException.class,
        () -> adaptor.updatePageLayoutStyleOverrides(BASE, PAGE_ID, request));
    verify(itemWorkflowService).checkOut(PAGE_ID);
    verify(itemWorkflowService).checkIn(PAGE_ID);
  }
}
