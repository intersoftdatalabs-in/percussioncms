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
package com.percussion.pagemanagement.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.pagemanagement.dao.IPSPageDaoHelper;
import com.percussion.pagemanagement.dao.IPSTemplateDao;
import com.percussion.pagemanagement.dao.IPSWidgetDao;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.data.PSRegion;
import com.percussion.pagemanagement.data.PSRegionBranches;
import com.percussion.pagemanagement.data.PSRegionCode;
import com.percussion.pagemanagement.data.PSRegionNode;
import com.percussion.pagemanagement.data.PSRegionRenameUtils;
import com.percussion.pagemanagement.data.PSRegionTree;
import com.percussion.pagemanagement.data.PSRegionWidgets;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.data.PSWidgetItem;
import com.percussion.pagemanagement.service.IPSWidgetService;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.share.service.IPSDataService.DataServiceSaveException;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.theme.service.IPSThemeService;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.content.IPSContentDesignWs;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

/**
 * Template-save region rename migration (issue #9582): saving a template that renames a region
 * migrates page-owned region branches keyed by the old id in the same save, preflights every
 * affected page before writing anything, and restores the template and already-migrated pages if a
 * page save fails part-way through.
 */
@Tag("UnitTest")
class PSTemplateServiceRegionRenameMigrationTest {

  private IPSTemplateDao templateDao;
  private IPSPageDao pageDao;
  private IPSPageDaoHelper pageDaoHelper;
  private IPSWorkflowHelper workflowHelper;
  private PSTemplateService service;

  @BeforeEach
  void setUp() {
    templateDao = mock(IPSTemplateDao.class);
    pageDao = mock(IPSPageDao.class);
    pageDaoHelper = mock(IPSPageDaoHelper.class);
    workflowHelper = mock(IPSWorkflowHelper.class);
    var idMapper = mock(IPSIdMapper.class);
    stubPageIds(idMapper, 42, "page-42");
    stubPageIds(idMapper, 43, "page-43");
    service =
        new PSTemplateService(
            templateDao,
            mock(IPSWidgetAssetRelationshipService.class),
            pageDao,
            pageDaoHelper,
            mock(IPSWidgetService.class),
            workflowHelper,
            mock(IPSWidgetDao.class),
            mock(IPSAssemblyService.class),
            idMapper,
            mock(IPSContentDesignWs.class),
            mock(IPSThemeService.class));
  }

  private static void stubPageIds(IPSIdMapper idMapper, int contentId, String pageId) {
    var guid = mock(IPSGuid.class);
    when(idMapper.getGuidFromContentId(contentId)).thenReturn(guid);
    when(idMapper.getString(guid)).thenReturn(pageId);
  }

  private static PSRegion region(String id, String cssClass, PSRegionNode... children) {
    var region = new PSRegion();
    region.setRegionId(id);
    region.setCssClass(cssClass);
    region.setStartTag("<div class=\"perc-region " + cssClass + "\" id=\"" + id + "\">");
    region.setEndTag("</div>");
    region.getChildren().addAll(List.of(children));
    return region;
  }

  private static PSRegionCode code(String templateCode) {
    var code = new PSRegionCode();
    code.setTemplateCode(templateCode);
    return code;
  }

  private static PSTemplate templateTree(String contentId) {
    var content =
        region(contentId, "hspan_8", code("#region(\"" + contentId + "\",\"\",\"\",\"\",\"\")"));
    var sidebar = region("sidebar", "hspan_2", code("#region(\"sidebar\",\"\",\"\",\"\",\"\")"));
    var container = region("container", "perc-vertical", content, sidebar);
    var root = region("percRoot", null, container);
    var tree = new PSRegionTree();
    tree.setRootRegion(root);
    var template = new PSTemplate();
    template.setId("tpl-1");
    template.setName("qa.tpl");
    template.setRegionTree(tree);
    return template;
  }

  private static PSWidgetItem widgetItem(String id) {
    var item = new PSWidgetItem();
    item.setId(id);
    item.setDefinitionId("def-" + id);
    return item;
  }

  private static PSRegionWidgets widgets(String regionId, String widgetId) {
    var widgets = new PSRegionWidgets();
    widgets.setRegionId(regionId);
    widgets.setWidgetItems(List.of(widgetItem(widgetId)));
    return widgets;
  }

  private static PSPage page(String pageId, String... regionIds) {
    var page = new PSPage();
    page.setId(pageId);
    page.setName(pageId);
    var branches = new PSRegionBranches();
    var regions = new ArrayList<PSRegion>();
    var associations = new java.util.HashSet<PSRegionWidgets>();
    for (var regionId : regionIds) {
      regions.add(region(regionId, "hspan_8", code("page content for " + regionId)));
      associations.add(widgets(regionId, "page-w-" + regionId));
    }
    branches.setRegions(regions);
    branches.setRegionWidgetAssociations(associations);
    page.setRegionBranches(branches);
    return page;
  }

  private void stubTemplateSave() throws Exception {
    when(templateDao.save(any(PSTemplate.class), any()))
        .thenAnswer(invocation -> invocation.getArgument(0));
  }

  @Test
  void renameMigratesOnlyPagesReferencingTheRenamedRegion() throws Exception {
    var stored = templateTree("content");
    when(templateDao.find("tpl-1")).thenReturn(stored);
    stubTemplateSave();
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision("tpl-1")).thenReturn(List.of(42, 43));
    var affected = page("page-42", "content", "sidebar");
    var unaffected = page("page-43", "sidebar");
    when(pageDao.find("page-42")).thenReturn(affected);
    when(pageDao.find("page-43")).thenReturn(unaffected);

    var saved = service.save(templateTree("main-body"), null, null);

    assertEquals("tpl-1", saved.getId());
    var referenced = PSRegionRenameUtils.referencedRegionIds(affected.getRegionBranches());
    assertEquals(Set.of("main-body", "sidebar"), referenced);
    assertEquals(
        "page-w-content",
        affected.getRegionBranches().getRegionWidgetsMap().get("main-body").get(0).getId());
    verify(pageDao, times(1)).save(affected);
    verify(pageDao, never()).save(unaffected);
    assertEquals(
        Set.of("sidebar"), PSRegionRenameUtils.referencedRegionIds(unaffected.getRegionBranches()));
  }

  @Test
  void saveWithoutRegionRenameDoesNotTouchAnyPage() throws Exception {
    var stored = templateTree("content");
    when(templateDao.find("tpl-1")).thenReturn(stored);
    stubTemplateSave();

    service.save(templateTree("content"), null, null);

    verify(pageDaoHelper, never()).findPageIdsByTemplateInRecentRevision(anyString());
    verify(pageDao, never()).find(anyString());
    verify(pageDao, never()).save(any());
  }

  @Test
  void renameRejectsSaveWhenAffectedPageIsCheckedOutToSomeoneElse() throws Exception {
    var stored = templateTree("content");
    when(templateDao.find("tpl-1")).thenReturn(stored);
    stubTemplateSave();
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision("tpl-1")).thenReturn(List.of(42));
    when(pageDao.find("page-42")).thenReturn(page("page-42", "content"));
    when(workflowHelper.isCheckedOutToSomeoneElse("page-42")).thenReturn(true);

    var error =
        assertThrows(
            DataServiceSaveException.class,
            () -> service.save(templateTree("main-body"), null, null));

    assertTrue(error.getMessage().contains("page-42"), error.getMessage());
    assertTrue(error.getMessage().contains("checked out"), error.getMessage());
    verify(templateDao, never()).save(any(PSTemplate.class), any());
    verify(pageDao, never()).save(any());
  }

  @Test
  void renameRejectsSaveWhenPageAlreadyHasTheNewRegionId() throws Exception {
    var stored = templateTree("content");
    when(templateDao.find("tpl-1")).thenReturn(stored);
    stubTemplateSave();
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision("tpl-1")).thenReturn(List.of(42));
    when(pageDao.find("page-42")).thenReturn(page("page-42", "content", "main-body"));

    var error =
        assertThrows(
            DataServiceSaveException.class,
            () -> service.save(templateTree("main-body"), null, null));

    assertTrue(error.getMessage().contains("main-body"), error.getMessage());
    verify(templateDao, never()).save(any(PSTemplate.class), any());
    verify(pageDao, never()).save(any());
  }

  @Test
  void ambiguousRenameReferencingPageRejectsSaveBeforeAnyWrite() throws Exception {
    var stored = ambiguousTemplate(true);
    when(templateDao.find("tpl-1")).thenReturn(stored);
    stubTemplateSave();
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision("tpl-1")).thenReturn(List.of(42));
    when(pageDao.find("page-42")).thenReturn(page("page-42", "leaf-a"));

    var error =
        assertThrows(
            DataServiceSaveException.class,
            () -> service.save(ambiguousTemplate(false), null, null));

    assertTrue(error.getMessage().contains("leaf-a"), error.getMessage());
    verify(templateDao, never()).save(any(PSTemplate.class), any());
    verify(pageDao, never()).save(any());
  }

  /**
   * Two structurally identical empty leaf regions under a container are replaced, in the saved
   * tree, by two identical empty leaf regions directly under the root: signatures collide and no
   * tree position survives, so neither pairing is confident.
   */
  private static PSTemplate ambiguousTemplate(boolean stored) {
    var template = new PSTemplate();
    template.setId("tpl-1");
    template.setName("qa.tpl");
    var root = region("percRoot", null);
    if (stored) {
      var container =
          region("container", "box", region("leaf-a", "leaf"), region("leaf-b", "leaf"));
      root.getChildren().add(container);
    } else {
      root.getChildren().add(region("leaf-x", "leaf"));
      root.getChildren().add(region("leaf-y", "leaf"));
    }
    var tree = new PSRegionTree();
    tree.setRootRegion(root);
    template.setRegionTree(tree);
    return template;
  }

  @Test
  void failureMigratingSecondPageRestoresTemplateAndFirstPage() throws Exception {
    var stored = templateTree("content");
    when(templateDao.find("tpl-1")).thenReturn(stored);
    stubTemplateSave();
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision("tpl-1")).thenReturn(List.of(42, 43));
    var first = page("page-42", "content");
    var second = page("page-43", "content");
    when(pageDao.find("page-42")).thenReturn(first);
    when(pageDao.find("page-43")).thenReturn(second);
    when(pageDao.save(second)).thenThrow(new RuntimeException("simulated page save failure"));

    assertThrows(
        DataServiceSaveException.class, () -> service.save(templateTree("main-body"), null, null));

    var templateSaves = ArgumentCaptor.forClass(PSTemplate.class);
    verify(templateDao, times(2)).save(templateSaves.capture(), any());
    assertSame(
        stored,
        templateSaves.getAllValues().get(1),
        "second template save must restore the stored template");
    assertEquals(
        Set.of("content"), PSRegionRenameUtils.referencedRegionIds(first.getRegionBranches()));
    assertEquals(
        "page-w-content",
        first.getRegionBranches().getRegionWidgetsMap().get("content").get(0).getId());
  }

  @Test
  void renameIsIdempotentWhenSameSaveIsRetriedAfterSuccess() throws Exception {
    var stored = templateTree("content");
    var migratedStored = templateTree("main-body");
    // save() loads the stored template twice (metadata inheritance, then rename detection);
    // after the first successful save the stored tree carries the new region id.
    var findCalls = new java.util.concurrent.atomic.AtomicInteger();
    when(templateDao.find("tpl-1"))
        .thenAnswer(invocation -> findCalls.incrementAndGet() <= 2 ? stored : migratedStored);
    stubTemplateSave();
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision("tpl-1")).thenReturn(List.of(42));
    var affected = page("page-42", "content");
    when(pageDao.find("page-42")).thenReturn(affected);

    service.save(templateTree("main-body"), null, null);
    assertEquals(
        Set.of("main-body"), PSRegionRenameUtils.referencedRegionIds(affected.getRegionBranches()));

    // Re-saving the renamed template: stored tree already carries the new id, so nothing is
    // detected and the page is not loaded or saved again.
    service.save(templateTree("main-body"), null, null);

    verify(pageDao, times(1)).save(affected);
    assertEquals(
        Set.of("main-body"), PSRegionRenameUtils.referencedRegionIds(affected.getRegionBranches()));
  }

  @Test
  void blankIdCreateOnSavePerformsNoRegionMigrationLookup() throws Exception {
    stubTemplateSave();
    var imported = templateTree("content");
    imported.setId(null);

    service.save(imported, null, null);

    verify(templateDao, never()).find(anyString());
    verify(pageDaoHelper, never()).findPageIdsByTemplateInRecentRevision(anyString());
    verify(pageDao, never()).save(any());
    verify(templateDao).save(eq(imported), any());
  }
}
