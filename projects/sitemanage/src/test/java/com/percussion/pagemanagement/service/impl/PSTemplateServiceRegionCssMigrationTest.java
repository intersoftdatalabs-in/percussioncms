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
package com.percussion.pagemanagement.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anySet;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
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
import com.percussion.pagemanagement.data.PSRegionTree;
import com.percussion.pagemanagement.data.PSRegionWidgets;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.data.PSWidgetItem;
import com.percussion.pagemanagement.service.IPSWidgetService;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.share.service.IPSDataService.DataServiceSaveException;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.theme.data.PSRegionCSS;
import com.percussion.theme.data.PSRegionCSSMigration;
import com.percussion.theme.service.IPSThemeService;
import com.percussion.theme.service.impl.PSThemeService;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.content.IPSContentDesignWs;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.ArgumentCaptor;

/**
 * Template-save theme region CSS migration (issue #9584): saving a template that renames regions
 * rewrites the theme's persisted {@code perc-region.css} rules for the renamed region and
 * descendant rules under a renamed outer region in the same save, leaves unrelated/no-op saves
 * byte-identical, rejects unsafe migrations before writing anything, and restores the CSS and
 * template when a later migration step fails.
 */
@Tag("UnitTest")
class PSTemplateServiceRegionCssMigrationTest {

  @TempDir Path tempDir;

  private IPSTemplateDao templateDao;
  private IPSPageDao pageDao;
  private IPSPageDaoHelper pageDaoHelper;
  private IPSWorkflowHelper workflowHelper;
  private IPSIdMapper idMapper;
  private PSThemeService themeService;
  private PSTemplateService service;
  private Path regionCssFile;

  @BeforeEach
  void setUp() throws Exception {
    templateDao = mock(IPSTemplateDao.class);
    pageDao = mock(IPSPageDao.class);
    pageDaoHelper = mock(IPSPageDaoHelper.class);
    workflowHelper = mock(IPSWorkflowHelper.class);
    idMapper = mock(IPSIdMapper.class);
    stubPageIds(42, "page-42");
    stubPageIds(43, "page-43");

    var themesRoot = tempDir.resolve("web_resources").resolve("themes");
    var themesTempRoot = tempDir.resolve("sys_resources").resolve("temp").resolve("themes");
    var defaultThemeRoot = tempDir.resolve("default_theme");
    var customStylesDir = tempDir.resolve("css");
    Files.createDirectories(themesRoot.resolve("MyTheme").resolve("perc"));
    Files.createDirectories(themesTempRoot);
    Files.createDirectories(defaultThemeRoot);
    Files.createDirectories(customStylesDir);
    regionCssFile = themesRoot.resolve("MyTheme").resolve("perc").resolve("perc_region.css");

    themeService = new PSThemeService();
    themeService.setThemesRootDirectory(themesRoot.toString());
    themeService.setThemesRootRelativeUrl("/web_resources/themes");
    themeService.setDefaultThemeRootDirectory(defaultThemeRoot.toString());
    themeService.setThemesTempRootDirectory(themesTempRoot.toString());
    themeService.setThemesTempRootRelativeUrl("/sys_resources/temp/themes");
    themeService.setCustomStylesFolderPath(customStylesDir.toString());
    themeService.init();

    service = newService(themeService);
  }

  private PSTemplateService newService(IPSThemeService themes) {
    return new PSTemplateService(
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
        themes);
  }

  private void stubPageIds(int contentId, String pageId) {
    var guid = mock(IPSGuid.class);
    when(idMapper.getGuidFromContentId(contentId)).thenReturn(guid);
    when(idMapper.getString(guid)).thenReturn(pageId);
  }

  private void stubTemplateSave() throws Exception {
    when(templateDao.save(any(PSTemplate.class), any()))
        .thenAnswer(invocation -> invocation.getArgument(0));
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

  private static PSTemplate templateTree(String outerId, String innerId) {
    var inner =
        region(innerId, "content", code("#region(\"" + innerId + "\",\"\",\"\",\"\",\"\")"));
    var outer = region(outerId, "box", inner);
    var root = region("percRoot", null, outer);
    var tree = new PSRegionTree();
    tree.setRootRegion(root);
    var template = new PSTemplate();
    template.setId("tpl-1");
    template.setName("qa.tpl");
    template.setTheme("MyTheme");
    template.setRegionTree(tree);
    return template;
  }

  private static PSTemplate ambiguousTemplate(boolean stored) {
    var template = new PSTemplate();
    template.setId("tpl-1");
    template.setName("qa.tpl");
    template.setTheme("MyTheme");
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
    var associations = new HashSet<PSRegionWidgets>();
    for (var regionId : regionIds) {
      regions.add(region(regionId, "hspan_8", code("page content for " + regionId)));
      associations.add(widgets(regionId, "page-w-" + regionId));
    }
    branches.setRegions(regions);
    branches.setRegionWidgetAssociations(associations);
    page.setRegionBranches(branches);
    return page;
  }

  private static PSRegionCSS cssRegion(
      String outer, String name, String property, String value) {
    var css = new PSRegionCSS(outer, name);
    css.setProperties(List.of(new PSRegionCSS.Property(property, value)));
    return css;
  }

  private static String regionCss(PSRegionCSS... regions) {
    var sb = new StringBuilder();
    for (var region : regions) {
      sb.append(region.getAsCSSString());
    }
    return sb.toString();
  }

  @Test
  void renameSaveMigratesThemeRegionCssForRenamedRegionAndDescendantRule() throws Exception {
    var stored = templateTree("wrapper", "content");
    when(templateDao.find("tpl-1")).thenReturn(stored);
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision("tpl-1")).thenReturn(List.of());
    stubTemplateSave();
    String customRule = ".custom { padding: 2px; }\n";
    Files.writeString(
        regionCssFile,
        customRule
            + regionCss(
                cssRegion("wrapper", "content", "color", "red !important"),
                cssRegion("wrapper", "wrapper", "margin", "0"),
                cssRegion("otherOuter", "content", "padding", "1px")));

    service.save(templateTree("wrapperMain", "main-body"), null, null);

    String migrated = Files.readString(regionCssFile);
    assertTrue(migrated.contains("#wrapperMain.perc-region #main-body.perc-region {"), migrated);
    assertTrue(migrated.contains("#wrapperMain.perc-region {"), migrated);
    assertTrue(migrated.contains("   color: red !important;\n"), migrated);
    assertTrue(migrated.contains("   margin: 0;\n"), migrated);
    assertFalse(migrated.contains("#wrapper.perc-region"), migrated);
    assertFalse(migrated.contains("#wrapperMain.perc-region #content.perc-region"), migrated);
    assertTrue(
        migrated.contains("#otherOuter.perc-region #content.perc-region {"),
        "rules for another template's outer region sharing a child id must stay untouched: "
            + migrated);
    assertTrue(migrated.contains("   padding: 1px;\n"), migrated);
    assertTrue(migrated.startsWith(customRule), migrated);
  }

  @Test
  void nonRenameSaveLeavesRegionCssByteIdentical() throws Exception {
    var stored = templateTree("wrapper", "content");
    when(templateDao.find("tpl-1")).thenReturn(stored);
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision("tpl-1")).thenReturn(List.of());
    stubTemplateSave();
    String original = "/* theme region styles */\n#wrapper.perc-region{color:red}\n";
    Files.writeString(regionCssFile, original);

    service.save(templateTree("wrapper", "content"), null, null);

    assertEquals(original, Files.readString(regionCssFile));
  }

  @Test
  void renameSaveWithoutMatchingRegionCssRulesLeavesFileByteIdentical() throws Exception {
    var stored = templateTree("wrapper", "content");
    when(templateDao.find("tpl-1")).thenReturn(stored);
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision("tpl-1")).thenReturn(List.of());
    stubTemplateSave();
    String original = "/* unrelated rule */\n#other.perc-region { color: pink; }\n";
    Files.writeString(regionCssFile, original);

    service.save(templateTree("wrapperMain", "main-body"), null, null);

    assertEquals(original, Files.readString(regionCssFile));
  }

  @Test
  void sharedThemeCloneReferencingRenamedRegionRejectsSaveBeforeWriting() throws Exception {
    var stored = templateTree("wrapper", "content");
    var clone = templateTree("wrapper", "content");
    clone.setId("tpl-2");
    clone.setName("qa.clone.tpl");
    when(templateDao.find("tpl-1")).thenReturn(stored);
    when(templateDao.findAll())
        .thenReturn(List.of(clone));
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision("tpl-1")).thenReturn(List.of());
    stubTemplateSave();
    String original = regionCss(cssRegion("wrapper", "content", "color", "red"));
    Files.writeString(regionCssFile, original);

    var error =
        assertThrows(
            DataServiceSaveException.class,
            () -> service.save(templateTree("wrapperMain", "main-body"), null, null));

    assertTrue(error.getMessage().contains("tpl-2"), error.getMessage());
    assertTrue(error.getMessage().contains("MyTheme"), error.getMessage());
    verify(templateDao, never()).save(any(PSTemplate.class), any());
    assertEquals(original, Files.readString(regionCssFile));
  }

  @Test
  void sharedThemeTemplateWithDifferentOuterScopeDoesNotBlockMigration() throws Exception {
    var stored = templateTree("wrapper", "content");
    var other = templateTree("otherWrapper", "content");
    other.setId("tpl-2");
    other.setName("qa.other.tpl");
    when(templateDao.find("tpl-1")).thenReturn(stored);
    when(templateDao.findAll())
        .thenReturn(List.of(other));
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision("tpl-1")).thenReturn(List.of());
    stubTemplateSave();
    Files.writeString(
        regionCssFile,
        regionCss(
            cssRegion("wrapper", "content", "color", "red"),
            cssRegion("otherWrapper", "content", "color", "blue")));

    service.save(templateTree("wrapperMain", "main-body"), null, null);

    String migrated = Files.readString(regionCssFile);
    assertTrue(migrated.contains("#wrapperMain.perc-region #main-body.perc-region {"), migrated);
    assertTrue(migrated.contains("#otherWrapper.perc-region #content.perc-region {"), migrated);
    assertTrue(migrated.contains("   color: blue;\n"), migrated);
  }

  @Test
  void sharedThemeTemplateAlreadyUsingRenamedOuterDestinationRejectsSave() throws Exception {
    var stored = templateTree("wrapper", "content");
    var other = templateTree("wrapperMain", "otherContent");
    other.setId("tpl-2");
    other.setName("qa.other.tpl");
    when(templateDao.find("tpl-1")).thenReturn(stored);
    when(templateDao.findAll())
        .thenReturn(List.of(other));
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision("tpl-1")).thenReturn(List.of());
    stubTemplateSave();
    String original = regionCss(cssRegion("wrapper", "wrapper", "color", "red"));
    Files.writeString(regionCssFile, original);

    var error =
        assertThrows(
            DataServiceSaveException.class,
            () -> service.save(templateTree("wrapperMain", "content"), null, null));

    assertTrue(error.getMessage().contains("tpl-2"), error.getMessage());
    verify(templateDao, never()).save(any(PSTemplate.class), any());
    assertEquals(original, Files.readString(regionCssFile));
  }

  @Test
  void sharedThemeTemplateAlreadyUsingRenamedTargetRegionRejectsSave() throws Exception {
    var stored = templateTree("wrapper", "content");
    var other = templateTree("wrapper", "main-body");
    other.setId("tpl-2");
    other.setName("qa.other.tpl");
    when(templateDao.find("tpl-1")).thenReturn(stored);
    when(templateDao.findAll())
        .thenReturn(List.of(other));
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision("tpl-1")).thenReturn(List.of());
    stubTemplateSave();
    String original = regionCss(cssRegion("wrapper", "content", "color", "red"));
    Files.writeString(regionCssFile, original);

    var error =
        assertThrows(
            DataServiceSaveException.class,
            () -> service.save(templateTree("wrapper", "main-body"), null, null));

    assertTrue(error.getMessage().contains("tpl-2"), error.getMessage());
    verify(templateDao, never()).save(any(PSTemplate.class), any());
    assertEquals(original, Files.readString(regionCssFile));
  }

  @Test
  void sharedThemeCloneWithoutRegionCssDoesNotBlockRename() throws Exception {
    var stored = templateTree("wrapper", "content");
    var clone = templateTree("wrapper", "content");
    clone.setId("tpl-2");
    clone.setName("qa.clone.tpl");
    when(templateDao.find("tpl-1")).thenReturn(stored);
    when(templateDao.findAll())
        .thenReturn(List.of(clone));
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision("tpl-1")).thenReturn(List.of());
    stubTemplateSave();

    service.save(templateTree("wrapperMain", "main-body"), null, null);

    verify(templateDao, times(1)).save(any(PSTemplate.class), any());
    assertFalse(Files.exists(regionCssFile));
  }

  @Test
  void sharedThemeNestedSelectorConflictRejectsRename() throws Exception {
    var stored = templateTree("wrapper", "content");
    var content = region("content", "content");
    var wrapper = region("wrapper", "box", content);
    var differentOuter = region("differentOuter", "top", wrapper);
    var nestedRoot = region("percRoot", null, differentOuter);
    var nestedTree = new PSRegionTree();
    nestedTree.setRootRegion(nestedRoot);
    var other = new PSTemplate();
    other.setId("tpl-2");
    other.setName("qa.nested.tpl");
    other.setTheme("MyTheme");
    other.setRegionTree(nestedTree);
    when(templateDao.find("tpl-1")).thenReturn(stored);
    when(templateDao.findAll()).thenReturn(List.of(other));
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision("tpl-1")).thenReturn(List.of());
    stubTemplateSave();
    String original = regionCss(cssRegion("wrapper", "content", "color", "red"));
    Files.writeString(regionCssFile, original);

    var error =
        assertThrows(
            DataServiceSaveException.class,
            () -> service.save(templateTree("wrapper", "main-body"), null, null));

    assertTrue(error.getMessage().contains("tpl-2"), error.getMessage());
    verify(templateDao, never()).save(any(PSTemplate.class), any());
    assertEquals(original, Files.readString(regionCssFile));
  }

  @Test
  void sharedThemeTemplateSharingOuterWithoutAffectedDescendantAllowsRename() throws Exception {
    var stored = templateTree("wrapper", "content");
    var other = templateTree("wrapper", "otherChild");
    other.setId("tpl-2");
    other.setName("qa.other.tpl");
    when(templateDao.find("tpl-1")).thenReturn(stored);
    when(templateDao.findAll()).thenReturn(List.of(other));
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision("tpl-1")).thenReturn(List.of());
    stubTemplateSave();
    Files.writeString(
        regionCssFile, regionCss(cssRegion("wrapper", "content", "color", "red")));

    service.save(templateTree("wrapper", "main-body"), null, null);

    verify(templateDao, times(1)).save(any(PSTemplate.class), any());
    String migrated = Files.readString(regionCssFile);
    assertTrue(migrated.contains("#wrapper.perc-region #main-body.perc-region {"), migrated);
  }

  @Test
  void regionCssCollisionRejectsSaveBeforeAnyWrite() throws Exception {
    var stored = templateTree("wrapper", "content");
    when(templateDao.find("tpl-1")).thenReturn(stored);
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision("tpl-1")).thenReturn(List.of());
    stubTemplateSave();
    String original =
        regionCss(
            cssRegion("wrapper", "content", "color", "red"),
            cssRegion("wrapperMain", "main-body", "color", "blue"));
    Files.writeString(regionCssFile, original);

    var error =
        assertThrows(
            DataServiceSaveException.class,
            () -> service.save(templateTree("wrapperMain", "main-body"), null, null));

    assertTrue(error.getMessage().contains("MyTheme"), error.getMessage());
    assertTrue(error.getMessage().contains("collide"), error.getMessage());
    verify(templateDao, never()).save(any(PSTemplate.class), any());
    assertEquals(original, Files.readString(regionCssFile));
  }

  @Test
  void ambiguousRenameReferencedByRegionCssRejectsSaveBeforeAnyWrite() throws Exception {
    var stored = ambiguousTemplate(true);
    when(templateDao.find("tpl-1")).thenReturn(stored);
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision("tpl-1")).thenReturn(List.of());
    stubTemplateSave();
    String original =
        regionCss(cssRegion("container", "leaf-a", "color", "red"));
    Files.writeString(regionCssFile, original);

    var error =
        assertThrows(
            DataServiceSaveException.class,
            () -> service.save(ambiguousTemplate(false), null, null));

    assertTrue(error.getMessage().contains("leaf-a"), error.getMessage());
    verify(templateDao, never()).save(any(PSTemplate.class), any());
    assertEquals(original, Files.readString(regionCssFile));
  }

  @Test
  void cssApplyFailureRestoresTemplateAndDoesNotSavePages() throws Exception {
    var stored = templateTree("wrapper", "content");
    when(templateDao.find("tpl-1")).thenReturn(stored);
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision("tpl-1")).thenReturn(List.of());
    stubTemplateSave();
    var migration = PSRegionCSSMigration.changed("MyTheme", "old", "new");
    var mockThemeService = mock(IPSThemeService.class);
    when(mockThemeService.planRegionCSSRename(eq("MyTheme"), eq("tpl-1"), anyMap(), anySet(), anySet()))
        .thenReturn(migration);
    doThrow(new DataServiceSaveException("simulated css write failure"))
        .when(mockThemeService)
        .applyRegionCSSRename(migration);
    var failingService = newService(mockThemeService);

    assertThrows(
        DataServiceSaveException.class,
        () -> failingService.save(templateTree("wrapperMain", "main-body"), null, null));

    verify(mockThemeService).applyRegionCSSRename(migration);
    verify(mockThemeService, never()).restoreRegionCSS(any());
    var templateSaves = ArgumentCaptor.forClass(PSTemplate.class);
    verify(templateDao, times(2)).save(templateSaves.capture(), any());
    assertSame(stored, templateSaves.getAllValues().get(1));
    verify(pageDao, never()).save(any());
  }

  @Test
  void pageSaveFailureRestoresThemeRegionCssAndTemplate() throws Exception {
    var stored = templateTree("wrapper", "content");
    when(templateDao.find("tpl-1")).thenReturn(stored);
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision("tpl-1")).thenReturn(List.of(42));
    var affectedPage = page("page-42", "content");
    when(pageDao.find("page-42")).thenReturn(affectedPage);
    when(pageDao.save(affectedPage)).thenThrow(new RuntimeException("simulated page save failure"));
    stubTemplateSave();
    String original = regionCss(cssRegion("wrapper", "content", "color", "red"));
    Files.writeString(regionCssFile, original);

    assertThrows(
        DataServiceSaveException.class,
        () -> service.save(templateTree("wrapperMain", "main-body"), null, null));

    assertEquals(original, Files.readString(regionCssFile));
    verify(templateDao, times(2)).save(any(PSTemplate.class), any());
  }
}
