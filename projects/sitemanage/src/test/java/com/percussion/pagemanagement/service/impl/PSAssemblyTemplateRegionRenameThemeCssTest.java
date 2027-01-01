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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.pagemanagement.dao.IPSPageDaoHelper;
import com.percussion.pagemanagement.dao.IPSTemplateDao;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.data.PSRegion;
import com.percussion.pagemanagement.data.PSRegionBranches;
import com.percussion.pagemanagement.data.PSRegionCode;
import com.percussion.pagemanagement.data.PSRegionNode;
import com.percussion.pagemanagement.data.PSRegionRenameUtils;
import com.percussion.pagemanagement.data.PSRegionTree;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.PSAssemblyException;
import com.percussion.services.assembly.data.PSAssemblyTemplate;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.theme.data.PSRegionCSS;
import com.percussion.theme.data.PSRegionCSSMigration;
import com.percussion.theme.data.PSThemeSummary;
import com.percussion.theme.service.IPSThemeService;
import com.percussion.theme.service.impl.PSThemeService;
import com.percussion.utils.guid.IPSGuid;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Legacy SOAP assembly-template save theme region CSS migration (issue #9651, residual of #9625):
 * saving a legacy assembly template whose markup renames a region rewrites the theme
 * {@code perc/perc_region.css} rules for the renamed region and descendant rules under a renamed
 * outer region in the same save, leaves unrelated/no-op saves byte-identical, rejects unsafe
 * migrations before writing anything (collision, ambiguous rename, shared-theme conflict), and
 * restores the CSS and pages on failure or enclosing-transaction rollback.
 */
@Tag("UnitTest")
class PSAssemblyTemplateRegionRenameThemeCssTest {

  private static final String THEME = "MyTheme";

  @TempDir Path tempDir;

  private IPSPageDao pageDao;
  private IPSPageDaoHelper pageDaoHelper;
  private IPSWorkflowHelper workflowHelper;
  private IPSTemplateDao templateDao;
  private IPSAssemblyService assemblyService;
  private PSThemeService themeService;
  private IPSIdMapper idMapper;
  private PSAssemblyTemplateRegionRenameHook hook;
  private IPSGuid templateGuid;
  private String templateId;
  private Path regionCssFile;

  @BeforeEach
  void setUp() throws Exception {
    pageDao = mock(IPSPageDao.class);
    pageDaoHelper = mock(IPSPageDaoHelper.class);
    workflowHelper = mock(IPSWorkflowHelper.class);
    templateDao = mock(IPSTemplateDao.class);
    assemblyService = mock(IPSAssemblyService.class);
    when(assemblyService.findAllTemplates()).thenReturn(Set.of());
    idMapper = mock(IPSIdMapper.class);
    templateGuid = new PSGuid(PSTypeEnum.TEMPLATE, 101L);
    templateId = templateGuid.toString();
    when(idMapper.getString(any(IPSGuid.class)))
        .thenAnswer(invocation -> invocation.getArgument(0).toString());
    stubPageIds(42, "page-42");
    stubPageIds(43, "page-43");

    var themesRoot = tempDir.resolve("web_resources").resolve("themes");
    var themesTempRoot = tempDir.resolve("sys_resources").resolve("temp").resolve("themes");
    var defaultThemeRoot = tempDir.resolve("default_theme");
    var customStylesDir = tempDir.resolve("css");
    var themeDir = themesRoot.resolve(THEME);
    Files.createDirectories(themeDir.resolve("perc"));
    Files.createDirectories(themesTempRoot);
    Files.createDirectories(defaultThemeRoot);
    Files.createDirectories(customStylesDir);
    Files.writeString(themeDir.resolve(THEME + ".css"), "body { margin: 0; }\n");
    regionCssFile = themeDir.resolve("perc").resolve("perc_region.css");

    themeService = new PSThemeService();
    themeService.setThemesRootDirectory(themesRoot.toString());
    themeService.setThemesRootRelativeUrl("/web_resources/themes");
    themeService.setDefaultThemeRootDirectory(defaultThemeRoot.toString());
    themeService.setThemesTempRootDirectory(themesTempRoot.toString());
    themeService.setThemesTempRootRelativeUrl("/sys_resources/temp/themes");
    themeService.setCustomStylesFolderPath(customStylesDir.toString());
    themeService.init();

    hook = newHook(themeService);
  }

  private PSAssemblyTemplateRegionRenameHook newHook(IPSThemeService themes) {
    return new PSAssemblyTemplateRegionRenameHook(
        pageDao, pageDaoHelper, workflowHelper, idMapper, themes, templateDao, assemblyService);
  }

  private static PSAssemblyTemplate legacyTemplate(long id, String name, String markup) {
    var template = new PSAssemblyTemplate();
    template.setGUID(new PSGuid(PSTypeEnum.TEMPLATE, id));
    template.setName(name);
    template.setTemplate(markup);
    return template;
  }

  private void stubPageIds(int contentId, String pageId) {
    var guid = mock(IPSGuid.class);
    when(idMapper.getGuidFromContentId(contentId)).thenReturn(guid);
    when(idMapper.getString(guid)).thenReturn(pageId);
  }

  private void stubNoPages() {
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision(templateId)).thenReturn(List.of());
  }

  /** Legacy assembly template markup with an outer region holding a content and sidebar leaf. */
  private static String templateMarkup(String outerId, String contentId) {
    return "<div id=\""
        + outerId
        + "\" class=\"perc-region perc-vertical\">"
        + "<div id=\""
        + contentId
        + "\" class=\"perc-region hspan_8\">"
        + "#region(\""
        + contentId
        + "\" '' '' '' '')\n"
        + "</div>"
        + "<div id=\"sidebar\" class=\"perc-region hspan_2\">"
        + "#region(\"sidebar\" '' '' '' '')\n"
        + "</div>"
        + "</div>";
  }

  private static String ambiguousStoredMarkup() {
    return "<div id=\"container\" class=\"perc-region box\">"
        + "<div id=\"leaf-a\" class=\"perc-region leaf\"></div>"
        + "<div id=\"leaf-b\" class=\"perc-region leaf\"></div>"
        + "</div>";
  }

  private static String ambiguousUpdatedMarkup() {
    return "<div id=\"leaf-x\" class=\"perc-region leaf\"></div>"
        + "<div id=\"leaf-y\" class=\"perc-region leaf\"></div>";
  }

  private static PSRegionCSS cssRegion(String outer, String name, String property, String value) {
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

  private static PSTemplate templateTree(String id, String outerId, String innerId) {
    var root = region("percRoot", null, region(outerId, "box", region(innerId, "content")));
    var tree = new PSRegionTree();
    tree.setRootRegion(root);
    var template = new PSTemplate();
    template.setId(id);
    template.setName(id);
    template.setTheme(THEME);
    template.setRegionTree(tree);
    return template;
  }

  private static PSPage page(String pageId, String... regionIds) {
    var page = new PSPage();
    page.setId(pageId);
    page.setName(pageId);
    var branches = new PSRegionBranches();
    var regions = new ArrayList<PSRegion>();
    for (var regionId : regionIds) {
      regions.add(
          region(
              regionId,
              "hspan_8",
              code("#region(\"" + regionId + "\" '' '' '' '')"),
              code("page content for " + regionId)));
    }
    branches.setRegions(regions);
    branches.setRegionWidgetAssociations(new HashSet<>());
    page.setRegionBranches(branches);
    return page;
  }

  @Test
  void renameMigratesThemeRegionCssForRenamedRegionAndDescendantRulesUnderRenamedOuter()
      throws Exception {
    stubNoPages();
    var original =
        "/* custom */\n"
            + regionCss(
                cssRegion("container", "content", "color", "red !important"),
                cssRegion("container", "container", "margin", "0"),
                cssRegion("container", "sidebar", "width", "2%"),
                cssRegion("otherOuter", "content", "padding", "1px"));
    Files.writeString(regionCssFile, original);

    var pending =
        hook.planRegionRenameMigration(
            templateGuid,
            "qa.tpl",
            templateMarkup("container", "content"),
            templateMarkup("wrapper", "main-body"));
    assertNotNull(pending);
    pending.apply();

    var migrated = Files.readString(regionCssFile);
    assertTrue(migrated.contains("#wrapper.perc-region #main-body.perc-region {"), migrated);
    assertTrue(migrated.contains("color: red !important;"), migrated);
    assertTrue(migrated.contains("#wrapper.perc-region {"), migrated);
    assertTrue(migrated.contains("margin: 0;"), migrated);
    assertTrue(migrated.contains("#wrapper.perc-region #sidebar.perc-region {"), migrated);
    assertFalse(migrated.contains("#container.perc-region"), migrated);
    assertTrue(
        migrated.contains("#otherOuter.perc-region #content.perc-region {"),
        "rules for another outer region sharing a child id must stay untouched: " + migrated);
    assertTrue(migrated.contains("padding: 1px;"), migrated);
    assertTrue(migrated.startsWith("/* custom */\n"), migrated);
    verify(pageDao, never()).save(any());
  }

  @Test
  void nonRenameSaveLeavesRegionCssByteIdenticalAndSkipsThemePlanning() throws Exception {
    var original = "/* theme region styles */\n#container.perc-region #content.perc-region{color:red}\n";
    Files.writeString(regionCssFile, original);
    var spyThemeService = org.mockito.Mockito.spy(themeService);
    var spyHook = newHook(spyThemeService);

    var pending =
        spyHook.planRegionRenameMigration(
            templateGuid,
            "qa.tpl",
            templateMarkup("container", "content"),
            templateMarkup("container", "content"));

    assertNull(pending);
    assertEquals(original, Files.readString(regionCssFile));
    verify(spyThemeService, never()).planRegionCSSRename(any(), any(), any(), any(), any());
    verify(pageDao, never()).save(any());
  }

  @Test
  void renameSaveWithoutMatchingRegionCssRulesLeavesFileByteIdentical() throws Exception {
    stubNoPages();
    var original = "/* unrelated rule */\n#other.perc-region { color: pink; }\n";
    Files.writeString(regionCssFile, original);

    var pending =
        hook.planRegionRenameMigration(
            templateGuid,
            "qa.tpl",
            templateMarkup("container", "content"),
            templateMarkup("container", "main-body"));

    assertNull(pending);
    assertEquals(original, Files.readString(regionCssFile));
    verify(pageDao, never()).save(any());
  }

  @Test
  void regionCssCollisionRejectsSaveBeforeAnyWrite() throws Exception {
    stubNoPages();
    var original =
        regionCss(
            cssRegion("container", "content", "color", "red"),
            cssRegion("container", "main-body", "color", "blue"));
    Files.writeString(regionCssFile, original);

    var error =
        assertThrows(
            PSAssemblyException.class,
            () ->
                hook.planRegionRenameMigration(
                    templateGuid,
                    "qa.tpl",
                    templateMarkup("container", "content"),
                    templateMarkup("container", "main-body")));

    assertTrue(error.getMessage().contains(THEME), error.getMessage());
    assertTrue(error.getMessage().contains("collide"), error.getMessage());
    assertTrue(error.getMessage().contains("No changes were saved"), error.getMessage());
    assertEquals(original, Files.readString(regionCssFile));
    verify(pageDao, never()).save(any());
  }

  @Test
  void ambiguousRenameReferencedByRegionCssRejectsSaveBeforeAnyWrite() throws Exception {
    stubNoPages();
    var original = regionCss(cssRegion("container", "leaf-a", "color", "red"));
    Files.writeString(regionCssFile, original);

    var error =
        assertThrows(
            PSAssemblyException.class,
            () ->
                hook.planRegionRenameMigration(
                    templateGuid, "qa.tpl", ambiguousStoredMarkup(), ambiguousUpdatedMarkup()));

    assertTrue(error.getMessage().contains("leaf-a"), error.getMessage());
    assertEquals(original, Files.readString(regionCssFile));
    verify(pageDao, never()).save(any());
  }

  @Test
  void sharedThemeTemplateReferencingRenamedRegionRejectsLegacySave() throws Exception {
    stubNoPages();
    var clone = templateTree("tpl-clone-2", "container", "content");
    when(templateDao.findAll()).thenReturn(List.of(clone));
    var original = regionCss(cssRegion("container", "content", "color", "red"));
    Files.writeString(regionCssFile, original);

    var error =
        assertThrows(
            PSAssemblyException.class,
            () ->
                hook.planRegionRenameMigration(
                    templateGuid,
                    "qa.tpl",
                    templateMarkup("container", "content"),
                    templateMarkup("container", "main-body")));

    assertTrue(error.getMessage().contains("tpl-clone-2"), error.getMessage());
    assertTrue(error.getMessage().contains(THEME), error.getMessage());
    assertEquals(original, Files.readString(regionCssFile));
    verify(pageDao, never()).save(any());
  }

  @Test
  void sharedThemeTemplateWithDifferentOuterDoesNotBlockLegacyMigration() throws Exception {
    stubNoPages();
    var other = templateTree("tpl-other-2", "otherWrapper", "content");
    when(templateDao.findAll()).thenReturn(List.of(other));
    Files.writeString(
        regionCssFile,
        regionCss(
            cssRegion("container", "content", "color", "red"),
            cssRegion("otherWrapper", "content", "color", "blue")));

    var pending =
        hook.planRegionRenameMigration(
            templateGuid,
            "qa.tpl",
            templateMarkup("container", "content"),
            templateMarkup("container", "main-body"));
    assertNotNull(pending);
    pending.apply();

    var migrated = Files.readString(regionCssFile);
    assertTrue(migrated.contains("#container.perc-region #main-body.perc-region {"), migrated);
    assertTrue(migrated.contains("color: red;"), migrated);
    assertTrue(
        migrated.contains("#otherWrapper.perc-region #content.perc-region {"), migrated);
    assertTrue(migrated.contains("color: blue;"), migrated);
  }

  @Test
  void pageSaveFailureRestoresThemeRegionCssAndDoesNotLeaveMigratedPages() throws Exception {
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision(templateId))
        .thenReturn(List.of(42));
    var affected = page("page-42", "content");
    when(pageDao.find("page-42")).thenReturn(affected);
    when(pageDao.save(affected)).thenThrow(new RuntimeException("simulated page save failure"));
    var original = regionCss(cssRegion("container", "content", "color", "red"));
    Files.writeString(regionCssFile, original);

    var pending =
        hook.planRegionRenameMigration(
            templateGuid,
            "qa.tpl",
            templateMarkup("container", "content"),
            templateMarkup("container", "main-body"));
    assertNotNull(pending);
    assertThrows(PSAssemblyException.class, pending::apply);
    pending.compensate();

    assertEquals(original, Files.readString(regionCssFile));
    // The page save never succeeded, so the page is not persisted migrated and is not re-saved on
    // compensation.
    verify(pageDao, org.mockito.Mockito.times(1)).save(affected);
  }

  @Test
  void rollbackOfEnclosingSaveRestoresThemeRegionCssAndPages() throws Exception {
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision(templateId))
        .thenReturn(List.of(42));
    var affected = page("page-42", "content");
    when(pageDao.find("page-42")).thenReturn(affected);
    var original = regionCss(cssRegion("container", "content", "color", "red"));
    Files.writeString(regionCssFile, original);

    TransactionSynchronizationManager.initSynchronization();
    try {
      var pending =
          hook.planRegionRenameMigration(
              templateGuid,
              "qa.tpl",
              templateMarkup("container", "content"),
              templateMarkup("container", "main-body"));
      assertNotNull(pending);
      pending.apply();
      assertEquals(
          Set.of("main-body"),
          PSRegionRenameUtils.referencedRegionIds(affected.getRegionBranches()));
      assertTrue(
          Files.readString(regionCssFile).contains("#container.perc-region #main-body.perc-region"),
          Files.readString(regionCssFile));

      for (var synchronization : TransactionSynchronizationManager.getSynchronizations()) {
        synchronization.afterCompletion(TransactionSynchronization.STATUS_ROLLED_BACK);
      }

      assertEquals(original, Files.readString(regionCssFile));
      assertEquals(
          Set.of("content"),
          PSRegionRenameUtils.referencedRegionIds(affected.getRegionBranches()));
    } finally {
      TransactionSynchronizationManager.clearSynchronization();
    }
  }

  @Test
  void committedEnclosingSaveKeepsMigratedThemeRegionCssAndPages() throws Exception {
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision(templateId))
        .thenReturn(List.of(42));
    var affected = page("page-42", "content");
    when(pageDao.find("page-42")).thenReturn(affected);
    Files.writeString(regionCssFile, regionCss(cssRegion("container", "content", "color", "red")));

    TransactionSynchronizationManager.initSynchronization();
    try {
      var pending =
          hook.planRegionRenameMigration(
              templateGuid,
              "qa.tpl",
              templateMarkup("container", "content"),
              templateMarkup("container", "main-body"));
      assertNotNull(pending);
      pending.apply();
      for (var synchronization : TransactionSynchronizationManager.getSynchronizations()) {
        synchronization.afterCompletion(TransactionSynchronization.STATUS_COMMITTED);
      }

      assertEquals(
          Set.of("main-body"),
          PSRegionRenameUtils.referencedRegionIds(affected.getRegionBranches()));
      assertTrue(
          Files.readString(regionCssFile).contains("#container.perc-region #main-body.perc-region"),
          Files.readString(regionCssFile));
    } finally {
      TransactionSynchronizationManager.clearSynchronization();
    }
  }

  @Test
  void cssApplyFailureDoesNotSavePagesAndRestoresEarlierThemeCss() throws Exception {
    stubNoPages();
    var mockThemeService = mock(IPSThemeService.class);
    var themeA = new PSThemeSummary();
    themeA.setName("ThemeA");
    var themeB = new PSThemeSummary();
    themeB.setName("ThemeB");
    when(mockThemeService.findAll()).thenReturn(List.of(themeB, themeA));
    var planA = PSRegionCSSMigration.changed("ThemeA", "old-a", "new-a");
    var planB = PSRegionCSSMigration.changed("ThemeB", "old-b", "new-b");
    when(mockThemeService.planRegionCSSRename(
            org.mockito.ArgumentMatchers.eq("ThemeA"), any(), any(), any(), any()))
        .thenReturn(planA);
    when(mockThemeService.planRegionCSSRename(
            org.mockito.ArgumentMatchers.eq("ThemeB"), any(), any(), any(), any()))
        .thenReturn(planB);
    doThrow(new PSDataServiceException("simulated css write failure"))
        .when(mockThemeService)
        .applyRegionCSSRename(planB);
    var failingHook = newHook(mockThemeService);

    var pending =
        failingHook.planRegionRenameMigration(
            templateGuid,
            "qa.tpl",
            templateMarkup("container", "content"),
            templateMarkup("container", "main-body"));
    assertNotNull(pending);
    assertThrows(PSAssemblyException.class, pending::apply);
    pending.compensate();

    verify(mockThemeService).applyRegionCSSRename(planA);
    verify(mockThemeService).restoreRegionCSS(planA);
    verify(pageDao, never()).save(any());
  }

  @Test
  void unparseableMarkupRejectsSaveWhenThemeRegionCssExists() throws Exception {
    stubNoPages();
    Files.writeString(regionCssFile, regionCss(cssRegion("container", "content", "color", "red")));
    var malformed = "<div class=\"perc-region\"><span>no id</span></div>";

    var error =
        assertThrows(
            PSAssemblyException.class,
            () ->
                hook.planRegionRenameMigration(
                    templateGuid,
                    "qa.tpl",
                    templateMarkup("container", "content"),
                    malformed));

    assertTrue(error.getMessage().contains("could not be parsed"), error.getMessage());
    verify(pageDao, never()).save(any());
  }

  @Test
  void unparseableMarkupWithoutPagesOrThemeRegionCssKeepsLegacySaveWorking() throws Exception {
    stubNoPages();
    var malformed = "<div class=\"perc-region\"><span>no id</span></div>";

    var pending =
        hook.planRegionRenameMigration(
            templateGuid, "qa.tpl", templateMarkup("container", "content"), malformed);

    assertNull(pending);
    verify(pageDao, never()).save(any());
  }

  @Test
  void themeLookupFailureRejectsRenameInsteadOfLeavingCssOrphaned() throws Exception {
    stubNoPages();
    var failingThemeService = mock(IPSThemeService.class);
    when(failingThemeService.findAll()).thenThrow(new RuntimeException("theme list unavailable"));
    var failingHook = newHook(failingThemeService);

    var error =
        assertThrows(
            PSAssemblyException.class,
            () ->
                failingHook.planRegionRenameMigration(
                    templateGuid,
                    "qa.tpl",
                    templateMarkup("container", "content"),
                    templateMarkup("container", "main-body")));

    assertTrue(error.getMessage().contains("No changes were saved"), error.getMessage());
    verify(pageDao, never()).save(any());
  }

  @Test
  void sharedThemeLookupFailureRejectsRenameBeforeAnyWrite() throws Exception {
    stubNoPages();
    when(templateDao.findAll()).thenThrow(new PSDataServiceException("template list unavailable"));
    Files.writeString(regionCssFile, regionCss(cssRegion("container", "content", "color", "red")));

    var error =
        assertThrows(
            PSAssemblyException.class,
            () ->
                hook.planRegionRenameMigration(
                    templateGuid,
                    "qa.tpl",
                    templateMarkup("container", "content"),
                    templateMarkup("container", "main-body")));

    assertTrue(error.getMessage().contains(THEME), error.getMessage());
    verify(pageDao, never()).save(any());
    assertTrue(Files.readString(regionCssFile).contains("#container.perc-region #content.perc-region"));
  }

  @Test
  void sharedLegacyTemplateReferencingRenamedRegionRejectsLegacySave() throws Exception {
    stubNoPages();
    var legacy =
        legacyTemplate(202L, "qa-legacy-clone.tpl", templateMarkup("container", "content"));
    when(assemblyService.findAllTemplates()).thenReturn(Set.of(legacy));
    var original = regionCss(cssRegion("container", "content", "color", "red"));
    Files.writeString(regionCssFile, original);

    var error =
        assertThrows(
            PSAssemblyException.class,
            () ->
                hook.planRegionRenameMigration(
                    templateGuid,
                    "qa.tpl",
                    templateMarkup("container", "content"),
                    templateMarkup("container", "main-body")));

    assertTrue(error.getMessage().contains("qa-legacy-clone.tpl"), error.getMessage());
    assertTrue(error.getMessage().contains("No changes were saved"), error.getMessage());
    assertEquals(original, Files.readString(regionCssFile));
    verify(pageDao, never()).save(any());
  }

  @Test
  void sharedLegacyTemplateWithDifferentOuterDoesNotBlockLegacyMigration() throws Exception {
    stubNoPages();
    var savedItself =
        legacyTemplate(101L, "qa.tpl", templateMarkup("container", "content"));
    var other =
        legacyTemplate(203L, "qa-legacy-other.tpl", templateMarkup("otherWrapper", "content"));
    when(assemblyService.findAllTemplates()).thenReturn(Set.of(savedItself, other));
    Files.writeString(
        regionCssFile,
        regionCss(
            cssRegion("container", "content", "color", "red"),
            cssRegion("otherWrapper", "content", "color", "blue")));

    var pending =
        hook.planRegionRenameMigration(
            templateGuid,
            "qa.tpl",
            templateMarkup("container", "content"),
            templateMarkup("container", "main-body"));
    assertNotNull(pending);
    pending.apply();

    var migrated = Files.readString(regionCssFile);
    assertTrue(migrated.contains("#container.perc-region #main-body.perc-region {"), migrated);
    assertTrue(migrated.contains("color: red;"), migrated);
    assertTrue(
        migrated.contains("#otherWrapper.perc-region #content.perc-region {"), migrated);
    assertTrue(migrated.contains("color: blue;"), migrated);
  }

  @Test
  void legacyTemplateLookupFailureRejectsRenameBeforeAnyWrite() throws Exception {
    stubNoPages();
    when(assemblyService.findAllTemplates())
        .thenThrow(new PSAssemblyException("legacy template list unavailable"));
    var original = regionCss(cssRegion("container", "content", "color", "red"));
    Files.writeString(regionCssFile, original);

    var error =
        assertThrows(
            PSAssemblyException.class,
            () ->
                hook.planRegionRenameMigration(
                    templateGuid,
                    "qa.tpl",
                    templateMarkup("container", "content"),
                    templateMarkup("container", "main-body")));

    assertTrue(error.getMessage().contains("legacy"), error.getMessage());
    assertTrue(error.getMessage().contains("No changes were saved"), error.getMessage());
    assertEquals(original, Files.readString(regionCssFile));
    verify(pageDao, never()).save(any());
  }

  @Test
  void unparseableLegacyTemplateRejectsRenameBeforeAnyWrite() throws Exception {
    stubNoPages();
    var legacy =
        legacyTemplate(
            204L, "qa-legacy-broken.tpl", "<div class=\"perc-region\"><span>no id</span></div>");
    when(assemblyService.findAllTemplates()).thenReturn(Set.of(legacy));
    var original = regionCss(cssRegion("container", "content", "color", "red"));
    Files.writeString(regionCssFile, original);

    var error =
        assertThrows(
            PSAssemblyException.class,
            () ->
                hook.planRegionRenameMigration(
                    templateGuid,
                    "qa.tpl",
                    templateMarkup("container", "content"),
                    templateMarkup("container", "main-body")));

    assertTrue(error.getMessage().contains("qa-legacy-broken.tpl"), error.getMessage());
    assertTrue(error.getMessage().contains("No changes were saved"), error.getMessage());
    assertEquals(original, Files.readString(regionCssFile));
    verify(pageDao, never()).save(any());
  }

  @Test
  void rollbackOfEnclosingBatchWithTwoSameThemeTemplatesRestoresOriginalCss() throws Exception {
    var secondGuid = new PSGuid(PSTypeEnum.TEMPLATE, 102L);
    stubNoPages();
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision(secondGuid.toString()))
        .thenReturn(List.of());
    var original =
        regionCss(
            cssRegion("container", "content", "color", "red"),
            cssRegion("container", "sidebar", "width", "2%"));
    Files.writeString(regionCssFile, original);

    TransactionSynchronizationManager.initSynchronization();
    try {
      var first =
          hook.planRegionRenameMigration(
              templateGuid,
              "qa-first.tpl",
              templateMarkup("container", "content"),
              templateMarkup("container", "main-body"));
      assertNotNull(first);
      first.apply();

      var secondStored =
          "<div id=\"container\" class=\"perc-region box\">"
              + "<div id=\"sidebar\" class=\"perc-region hspan_2\">"
              + "#region(\"sidebar\" '' '' '' '')\n"
              + "</div>"
              + "</div>";
      var secondUpdated =
          "<div id=\"container\" class=\"perc-region box\">"
              + "<div id=\"nav-rail\" class=\"perc-region hspan_2\">"
              + "#region(\"nav-rail\" '' '' '' '')\n"
              + "</div>"
              + "</div>";
      var second =
          hook.planRegionRenameMigration(secondGuid, "qa-second.tpl", secondStored, secondUpdated);
      assertNotNull(second);
      second.apply();

      var migrated = Files.readString(regionCssFile);
      assertTrue(migrated.contains("#container.perc-region #main-body.perc-region"), migrated);
      assertTrue(migrated.contains("#container.perc-region #nav-rail.perc-region"), migrated);

      for (var synchronization : TransactionSynchronizationManager.getSynchronizations()) {
        synchronization.afterCompletion(TransactionSynchronization.STATUS_ROLLED_BACK);
      }

      assertEquals(original, Files.readString(regionCssFile));
    } finally {
      TransactionSynchronizationManager.clearSynchronization();
    }
  }
}
