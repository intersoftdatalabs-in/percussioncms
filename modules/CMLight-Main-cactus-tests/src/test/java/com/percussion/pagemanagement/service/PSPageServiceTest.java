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
package com.percussion.pagemanagement.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.Mockito.*;

import com.percussion.assetmanagement.data.PSOrphanedAssetSummary;
import com.percussion.assetmanagement.service.impl.PSPreviewPageUtils;
import com.percussion.design.objectstore.PSLocator;
import com.percussion.design.objectstore.PSRelationship;
import com.percussion.design.objectstore.PSRelationshipConfig;
import com.percussion.pagemanagement.assembler.PSWidgetContentFinderUtils;
import com.percussion.pagemanagement.dao.IPSWidgetItemIdGenerator;
import com.percussion.pagemanagement.dao.impl.PSPageDao;
import com.percussion.share.dao.PSJcrNodeFinder;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.data.PSRegion;
import com.percussion.pagemanagement.data.PSRegionBranches;
import com.percussion.pagemanagement.data.PSRegionTree;
import com.percussion.pagemanagement.data.PSRegionTreeUtils;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.data.PSWidgetItem;
import com.percussion.services.contentmgr.IPSContentMgr;
import com.percussion.services.contentmgr.IPSNode;
import com.percussion.share.dao.IPSContentItemDao;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.utils.guid.IPSGuid;
import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.MockedStatic;

/**
 * Hermetic tests for the page service / page DAO / orphan-asset logic. Adjudicates and restores
 * the two previously disabled tests from the legacy Cactus suite:
 *
 * <ul>
 *   <li>{@code test160FindPagesBySiteAndTemplate}
 *   <li>{@code test_fixmeGetUnusedAssets_assetHiddenByTemplateAsset}
 * </ul>
 *
 * plus the sibling orphan-asset coverage (tests 170-210), all without a live CMS. The legacy
 * live-CMS integration tests were archived verbatim under {@code src/test/legacy-cactus}.
 */
class PSPageServiceTest {

  private static final String PAGE_ID = "page-1";
  private static final String TEMPLATE_ID = "template-1";

  private IPSIdMapper idMapper;

  @BeforeEach
  void setUp() throws Exception {
    idMapper = mock(IPSIdMapper.class);
    when(idMapper.getString(any(PSLocator.class)))
        .thenAnswer(
            invocation -> {
              PSLocator locator = invocation.getArgument(0);
              return "asset-" + locator.getId();
            });
    setStaticPreviewIdMapper(idMapper);
  }

  @AfterEach
  void tearDown() throws Exception {
    setStaticPreviewIdMapper(null);
  }

  /** Restored from the previously disabled test160FindPagesBySiteAndTemplate. */
  @Test
  void test160FindPagesBySiteAndTemplate() throws Exception {
    var jcrNodeFinder = mock(PSJcrNodeFinder.class);
    PSPage page1 = page("Page1");
    PSPage page2 = page("Page2");
    var guid1 = mock(IPSGuid.class);
    var guid2 = mock(IPSGuid.class);
    when(idMapper.getString(guid1)).thenReturn("page-1");
    when(idMapper.getString(guid2)).thenReturn("page-2");
    IPSNode node1 = node(guid1);
    IPSNode node2 = node(guid2);
    when(jcrNodeFinder.find(any(), anyMap())).thenReturn(List.of(node1, node2));

    PSPageDao dao = daoWithFinder(jcrNodeFinder, idMapper, page1, page2);
    String sitePath = "/Sites/TestSite";
    String templateId = TEMPLATE_ID;

    List<PSPage> pages = dao.findPagesBySiteAndTemplate(sitePath, templateId);

    assertEquals(2, pages.size());
    assertEquals("Page1", pages.get(0).getName());
    assertEquals("Page2", pages.get(1).getName());

    @SuppressWarnings("unchecked")
    ArgumentCaptor<Map<String, String>> whereCaptor = ArgumentCaptor.forClass(Map.class);
    verify(jcrNodeFinder).find(eq(sitePath), whereCaptor.capture());
    assertEquals(templateId, whereCaptor.getValue().get("templateid"));

    // test null path
    assertEquals(pages, dao.findPagesBySiteAndTemplate(null, templateId));
    // test empty path
    assertEquals(pages, dao.findPagesBySiteAndTemplate("", templateId));
    // blank template id is rejected
    assertThrows(
        IllegalArgumentException.class, () -> dao.findPagesBySiteAndTemplate(sitePath, "  "));
  }

  /** Restored from the previously disabled test_fixmeGetUnusedAssets_assetHiddenByTemplateAsset. */
  @Test
  void test_fixmeGetUnusedAssets_assetHiddenByTemplateAsset_named() {
    verifyHiddenByTemplateAssetScenario(true);
  }

  /** Active sibling coverage restored hermetically: unnamed widget variant. */
  @Test
  void test200GetUnusedAssets_assetHiddenByTemplateAssetUnnamedWidgets() {
    verifyHiddenByTemplateAssetScenario(false);
  }

  @Test
  void test170GetUnusedAssets_noUnusedAssets() {
    var pageRel = relation("1", "", 101, 11);
    var widget = widget("1", "");
    var region = region("main");
    try (var finder = mockWidgetFinder(PAGE_ID, TEMPLATE_ID, List.of(pageRel), List.of());
        var regions = mockStatic(PSRegionTreeUtils.class)) {
      regions
          .when(() -> PSRegionTreeUtils.getEmptyWidgetRegions(any()))
          .thenReturn(Set.of(region));
      stubMatchBySlot(finder);

      Set<PSOrphanedAssetSummary> orphans =
          PSPreviewPageUtils.getOrphanedAssetsSummaries(
              pageWithRegions(Map.of("main", List.of(widget))),
              template(List.of(widget), true));

      assertNotNull(orphans);
      assertTrue(orphans.isEmpty(), "Matching page widget should consume the asset");
    }
  }

  @Test
  void test180GetUnusedAssets_noMatchingTemplateWidgetUnnamed() {
    verifyNoMatchingTemplateWidgetScenario(false);
  }

  @Test
  void test190GetUnusedAssets_noMatchingTemplateWidgetNamed() {
    verifyNoMatchingTemplateWidgetScenario(true);
  }

  @Test
  void test210GetUnusedAssets_assetOrphanByWidgetRenaming() {
    var richTextPageRel = relation("1", "Rich Text widget", 301, 31);
    var rawHtmlPageRel = relation("2", "Raw HTMLwidget", 302, 32);
    var renamedTemplateWidget = widget("1", "Rich Text widget2");
    var rawHtmlTemplateWidget = widget("2", "Raw HTMLwidget");
    try (var finder =
            mockWidgetFinder(
                PAGE_ID,
                TEMPLATE_ID,
                List.of(richTextPageRel, rawHtmlPageRel),
                List.of());
        var regions = mockStatic(PSRegionTreeUtils.class)) {
      regions.when(() -> PSRegionTreeUtils.getEmptyWidgetRegions(any())).thenReturn(Set.of());
      stubMatchByNameOrSlot(finder);

      Set<PSOrphanedAssetSummary> orphans =
          PSPreviewPageUtils.getOrphanedAssetsSummaries(
              pageWithRegions(Map.<String, List<PSWidgetItem>>of()),
              template(List.of(renamedTemplateWidget, rawHtmlTemplateWidget), true));

      assertEquals(1, orphans.size());
      PSOrphanedAssetSummary orphan = orphans.iterator().next();
      assertEquals("asset-31", orphan.getId());
      assertEquals(Optional.of("1"), orphan.getSlotId());
      assertEquals(Optional.of("Rich Text widget"), orphan.getWidgetName());
      assertEquals(301, orphan.getRelationshipId());
    }
  }

  private void verifyHiddenByTemplateAssetScenario(boolean namedWidgets) {
    String richTextName = namedWidgets ? "Rich Text widget" : "";
    String rawHtmlName = namedWidgets ? "Raw HTMLwidget" : "";
    var richTextRel = relation("1", richTextName, 201, 21);
    var rawHtmlRel = relation("2", rawHtmlName, 202, 22);
    var richTextTemplateRel = relation("1", richTextName, 211, 41);
    var rawHtmlTemplateRel = relation("2", rawHtmlName, 212, 42);
    var richTextWidget = widget("1", richTextName);
    var rawHtmlWidget = widget("2", rawHtmlName);
    try (var finder =
            mockWidgetFinder(
                PAGE_ID,
                TEMPLATE_ID,
                List.of(richTextRel, rawHtmlRel),
                List.of(richTextTemplateRel, rawHtmlTemplateRel));
        var regions = mockStatic(PSRegionTreeUtils.class)) {
      regions.when(() -> PSRegionTreeUtils.getEmptyWidgetRegions(any())).thenReturn(Set.of());
      stubMatchByNameOrSlot(finder);

      Set<PSOrphanedAssetSummary> orphans =
          PSPreviewPageUtils.getOrphanedAssetsSummaries(
              pageWithRegions(Map.<String, List<PSWidgetItem>>of()),
              template(List.of(richTextWidget, rawHtmlWidget), true));

      assertEquals(2, orphans.size());
      assertOrphan(orphans, "asset-21", "1", richTextName, 201);
      assertOrphan(orphans, "asset-22", "2", rawHtmlName, 202);
    }
  }

  private void verifyNoMatchingTemplateWidgetScenario(boolean namedWidgets) {
    String richTextName = namedWidgets ? "Rich Text widget" : "";
    var richTextRel = relation("1", richTextName, 401, 51);
    try (var finder =
            mockWidgetFinder(PAGE_ID, TEMPLATE_ID, List.of(richTextRel), List.of());
        var regions = mockStatic(PSRegionTreeUtils.class)) {
      regions.when(() -> PSRegionTreeUtils.getEmptyWidgetRegions(any())).thenReturn(Set.of());
      stubMatchByNameOrSlot(finder);

      Set<PSOrphanedAssetSummary> orphans =
          PSPreviewPageUtils.getOrphanedAssetsSummaries(
              pageWithRegions(Map.<String, List<PSWidgetItem>>of()), template(List.of(), true));

      assertEquals(1, orphans.size());
      assertOrphan(orphans, "asset-51", "1", richTextName, 401);
    }
  }

  private static void assertOrphan(
      Set<PSOrphanedAssetSummary> orphans,
      String assetId,
      String slotId,
      String widgetName,
      int relationshipId) {
    PSOrphanedAssetSummary orphan =
        orphans.stream()
            .filter(o -> assetId.equals(o.getId()))
            .findFirst()
            .orElseThrow(() -> new AssertionError("Missing orphan " + assetId));
    assertEquals(Optional.of(slotId), orphan.getSlotId());
    assertEquals(Optional.of(widgetName), orphan.getWidgetName());
    assertEquals(relationshipId, orphan.getRelationshipId());
  }

  private MockedStatic<PSWidgetContentFinderUtils> mockWidgetFinder(
      String pageId,
      String templateId,
      List<PSRelationship> pageAssets,
      List<PSRelationship> templateAssets) {
    var finder = mockStatic(PSWidgetContentFinderUtils.class);
    finder
        .when(() -> PSWidgetContentFinderUtils.getLocalSharedAssetRelationships(pageId))
        .thenReturn(pageAssets);
    finder
        .when(() -> PSWidgetContentFinderUtils.getLocalSharedAssetRelationships(templateId))
        .thenReturn(templateAssets);
    return finder;
  }

  private static void stubMatchBySlot(MockedStatic<PSWidgetContentFinderUtils> finder) {
    finder.when(() -> PSWidgetContentFinderUtils.getMatchRelationship(anyCollection(), any(PSWidgetItem.class)))
        .thenAnswer(
            invocation -> {
              Collection<PSRelationship> rels = invocation.getArgument(0);
              PSWidgetItem widget = invocation.getArgument(1);
              for (PSRelationship rel : rels) {
                if (rel.getProperty(PSRelationshipConfig.PDU_SLOTID).equals(widget.getId())) {
                  return rel;
                }
              }
              return null;
            });
  }

  private static void stubMatchByNameOrSlot(MockedStatic<PSWidgetContentFinderUtils> finder) {
    finder.when(() -> PSWidgetContentFinderUtils.getMatchRelationship(anyCollection(), any(PSWidgetItem.class)))
        .thenAnswer(
            invocation -> {
              Collection<PSRelationship> rels = invocation.getArgument(0);
              PSWidgetItem widget = invocation.getArgument(1);
              for (PSRelationship rel : rels) {
                String relName = rel.getProperty(PSRelationshipConfig.PDU_WIDGET_NAME);
                String slot = rel.getProperty(PSRelationshipConfig.PDU_SLOTID);
                String widgetName = widget.getName().orElse("");
                if (!widgetName.isEmpty()) {
                  if (widgetName.equalsIgnoreCase(relName)) {
                    return rel;
                  }
                } else if (widget.getId() != null && widget.getId().equals(slot)) {
                  return rel;
                }
              }
              return null;
            });
  }

  private static PSPage page(String name) {
    var page = new PSPage();
    page.setName(name);
    page.setTitle(name);
    return page;
  }

  private static IPSNode node(IPSGuid guid) {
    var node = mock(IPSNode.class);
    when(node.getGuid()).thenReturn(guid);
    return node;
  }

  private static PSPageDao daoWithFinder(
      PSJcrNodeFinder finder, IPSIdMapper ids, PSPage page1, PSPage page2) throws Exception {
    var contentItemDao = mock(IPSContentItemDao.class);
    var widgetItemIdGenerator = mock(IPSWidgetItemIdGenerator.class);
    var contentMgr = mock(IPSContentMgr.class);
    PSPageDao dao =
        new PSPageDao(contentItemDao, ids, widgetItemIdGenerator, contentMgr) {
          @Override
          public PSPage find(String id) {
            if ("page-1".equals(id)) return page1;
            if ("page-2".equals(id)) return page2;
            return null;
          }
        };
    Field field = PSPageDao.class.getDeclaredField("jcrNodeFinder");
    field.setAccessible(true);
    field.set(dao, finder);
    // re-wire the id mapper used by findPagesBySiteAndTemplate
    Field idMapperField = PSPageDao.class.getDeclaredField("idMapper");
    idMapperField.setAccessible(true);
    idMapperField.set(dao, ids);
    return dao;
  }

  private static PSPage pageWithRegions(Map<String, List<PSWidgetItem>> regionWidgets) {
    var page = mock(PSPage.class);
    when(page.getId()).thenReturn(PAGE_ID);
    var branches = mock(PSRegionBranches.class);
    when(page.getRegionBranches()).thenReturn(branches);
    when(branches.getRegionWidgetsMap()).thenReturn(new HashMap<>(regionWidgets));
    return page;
  }

  private static PSTemplate template(List<PSWidgetItem> widgets, boolean withRegionTree) {
    var template = mock(PSTemplate.class);
    when(template.getId()).thenReturn(TEMPLATE_ID);
    if (withRegionTree) {
      when(template.getRegionTree()).thenReturn(mock(PSRegionTree.class));
    }
    when(template.getWidgets()).thenReturn(new ArrayList<>(widgets));
    return template;
  }

  private static PSWidgetItem widget(String id, String name) {
    var widget = new PSWidgetItem();
    widget.setId(id);
    widget.setName(name);
    widget.setDefinitionId("percRichText");
    return widget;
  }

  private static PSRegion region(String regionId) {
    var region = new PSRegion();
    region.setRegionId(regionId);
    return region;
  }

  private static PSRelationship relation(
      String slotId, String widgetName, int relationshipId, int dependentId) {
    var rel = mock(PSRelationship.class);
    var props = new HashMap<String, String>();
    props.put(PSRelationshipConfig.PDU_SLOTID, slotId);
    props.put(PSRelationshipConfig.PDU_WIDGET_NAME, widgetName);
    when(rel.getProperties()).thenReturn(props);
    when(rel.getProperty(PSRelationshipConfig.PDU_SLOTID)).thenReturn(slotId);
    when(rel.getProperty(PSRelationshipConfig.PDU_WIDGET_NAME)).thenReturn(widgetName);
    when(rel.getDependent()).thenReturn(new PSLocator(dependentId));
    when(rel.getId()).thenReturn(relationshipId);
    return rel;
  }

  private static void setStaticPreviewIdMapper(IPSIdMapper mapper) throws Exception {
    Field field = PSPreviewPageUtils.class.getDeclaredField("idMapper");
    field.setAccessible(true);
    field.set(null, mapper);
  }
}
