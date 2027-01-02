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
package com.percussion.theme;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.pagemanagement.data.PSRegionTree;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.share.service.IPSDataService.DataServiceSaveException;
import com.percussion.theme.data.PSRegionCSS;
import com.percussion.theme.data.PSRegionCSSMigration;
import com.percussion.theme.data.PSRegionCssList;
import com.percussion.theme.data.PSRichTextCustomStyle;
import com.percussion.theme.data.PSTheme;
import com.percussion.theme.data.PSThemeSummary;
import com.percussion.theme.service.impl.PSThemeService;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Behavioral tests for {@link PSThemeService} (restored #9326 from a disabled placeholder): theme
 * enumeration/find/load/create/delete, region CSS cache round-trips and rich-text custom styles
 * against temporary theme root directories.
 */
class PSThemeServiceTest {

  private static final String THEME_CSS = "body { color: red; }";
  private static final String REGION_CSS = "#outer.perc-region { color: red; }\n";

  @TempDir Path tempDir;

  private Path themesRoot;
  private Path defaultThemeRoot;
  private Path themesTempRoot;
  private Path customStylesDir;
  private PSThemeService service;

  @BeforeEach
  void setUp() throws Exception {
    themesRoot = tempDir.resolve("web_resources").resolve("themes");
    defaultThemeRoot = tempDir.resolve("default_theme");
    themesTempRoot = tempDir.resolve("sys_resources").resolve("temp").resolve("themes");
    customStylesDir = tempDir.resolve("css");
    Files.createDirectories(themesRoot);
    Files.createDirectories(defaultThemeRoot);
    Files.createDirectories(customStylesDir);

    service = new PSThemeService();
    service.setThemesRootDirectory(themesRoot.toString());
    service.setThemesRootRelativeUrl("/web_resources/themes");
    service.setDefaultThemeRootDirectory(defaultThemeRoot.toString());
    service.setThemesTempRootDirectory(themesTempRoot.toString());
    service.setThemesTempRootRelativeUrl("/sys_resources/temp/themes");
    service.setCustomStylesFolderPath(customStylesDir.toString());
    service.init();
  }

  private Path createTheme(Path root, String name, String css) throws Exception {
    Path dir = root.resolve(name);
    Files.createDirectories(dir.resolve("perc"));
    Files.writeString(dir.resolve(name + ".css"), css);
    Files.writeString(dir.resolve("thumb.png"), "png");
    Files.writeString(dir.resolve("perc").resolve("perc_region.css"), REGION_CSS);
    return dir;
  }

  @Test
  void findAllReturnsThemeSummariesAndIgnoresStrayFiles() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    Files.writeString(themesRoot.resolve("stray.txt"), "not a theme");

    List<PSThemeSummary> themes = service.findAll();

    assertEquals(1, themes.size());
    PSThemeSummary summary = themes.get(0);
    assertEquals("MyTheme", summary.getName());
    assertTrue(summary.getThumbUrl().endsWith("MyTheme/thumb.png"));
    assertEquals("MyTheme/MyTheme.css", summary.getCssFilePath());
    assertEquals("MyTheme/perc/perc_region.css", summary.getRegionCssFilePath());
  }

  @Test
  void findReturnsSummaryForExistingTheme() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);

    PSThemeSummary summary = service.find("MyTheme");

    assertEquals("MyTheme", summary.getName());
    assertEquals("MyTheme/MyTheme.css", summary.getCssFilePath());
  }

  @Test
  void loadReturnsThemeNameAndCssContent() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);

    PSTheme theme = service.load("MyTheme");

    assertEquals("MyTheme", theme.getTheme());
    assertEquals(THEME_CSS, theme.getCSS());
  }

  @Test
  void createCopiesExistingThemeDirectory() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);

    PSThemeSummary created = service.create("CopyTheme", "MyTheme");

    assertEquals("CopyTheme", created.getName());
    assertTrue(Files.isDirectory(themesRoot.resolve("CopyTheme")));
    assertEquals(
        THEME_CSS, Files.readString(themesRoot.resolve("CopyTheme").resolve("MyTheme.css")));
    assertTrue(Files.isDirectory(themesRoot.resolve("MyTheme")));
  }

  @Test
  void createRejectsExistingThemeNameIncludingCaseInsensitiveCollision() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    createTheme(themesRoot, "SourceTheme", "body { color: blue; }");

    var exact =
        assertThrows(
            DataServiceSaveException.class, () -> service.create("MyTheme", "SourceTheme"));
    assertTrue(exact.getMessage().contains("already exists"), exact.getMessage());

    var caseOnly =
        assertThrows(
            DataServiceSaveException.class, () -> service.create("mytheme", "SourceTheme"));
    assertTrue(caseOnly.getMessage().contains("already exists"), caseOnly.getMessage());

    // The existing theme was neither overwritten nor merged with the source,
    // and no case-variant duplicate directory was created.
    assertEquals(
        THEME_CSS, Files.readString(themesRoot.resolve("MyTheme").resolve("MyTheme.css")));
    try (var entries = Files.list(themesRoot)) {
      assertEquals(2L, entries.filter(Files::isDirectory).count());
    }
  }

  @Test
  void createFromDefaultCopiesDefaultThemeAndSuffixesCollisions() throws Exception {
    Files.writeString(defaultThemeRoot.resolve("Default.css"), THEME_CSS);

    PSThemeSummary first = service.createFromDefault("Default");
    PSThemeSummary second = service.createFromDefault("Default");

    assertEquals("Default", first.getName());
    assertEquals("Default-1", second.getName());
    assertTrue(Files.isDirectory(themesRoot.resolve("Default")));
    assertTrue(Files.isDirectory(themesRoot.resolve("Default-1")));
    assertEquals(
        THEME_CSS, Files.readString(themesRoot.resolve("Default").resolve("Default.css")));
    assertEquals(
        THEME_CSS, Files.readString(themesRoot.resolve("Default-1").resolve("Default.css")));
  }

  @Test
  void deleteRemovesThemeDirectoryAndIgnoresMissingTheme() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    createTheme(themesRoot, "CopyTheme", THEME_CSS);

    service.delete("CopyTheme");
    service.delete("MissingTheme");

    assertFalse(Files.exists(themesRoot.resolve("CopyTheme")));
    assertTrue(Files.isDirectory(themesRoot.resolve("MyTheme")));
  }

  @Test
  void deleteDropsCachedRegionCssSoRecreatedThemeLoadsFreshRules() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    Files.writeString(regionCssPath("MyTheme"), regionCss(cssRegion("outer", "inner", "color", "red")));
    createTheme(themesRoot, "OtherTheme", THEME_CSS);
    Files.writeString(
        regionCssPath("OtherTheme"), regionCss(cssRegion("outer", "inner", "padding", "4px")));

    // Cache the theme's rules and stage an edit in the session cache.
    service.prepareForEditRegionCSS("MyTheme", "tpl");
    var staged = new PSRegionCSS("outer", "inner");
    staged.setProperties(List.of(new PSRegionCSS.Property("color", "green")));
    service.saveRegionCSS("MyTheme", "tpl", staged);
    Path cached =
        themesTempRoot
            .resolve("pssession")
            .resolve("MyTheme")
            .resolve("perc")
            .resolve("perc_region.css");
    assertTrue(Files.exists(cached));

    service.delete("MyTheme");
    assertFalse(Files.exists(themesTempRoot.resolve("pssession").resolve("MyTheme")));

    // A theme recreated under the same name must serve its own persisted
    // rules, never the deleted theme's staged cache (#9822 review).
    service.create("MyTheme", "OtherTheme");
    PSRegionCSS loaded = service.getRegionCSS("MyTheme", "tpl", "outer", "inner");
    assertEquals("4px", loaded.getProperties().get(0).getValue());
  }

  @Test
  void createDropsStaleSessionRegionCssForSameName() throws Exception {
    createTheme(themesRoot, "OtherTheme", THEME_CSS);
    Files.writeString(
        regionCssPath("OtherTheme"), regionCss(cssRegion("outer", "inner", "padding", "4px")));
    // Simulate a session cache left behind for a theme name not on disk.
    Path stale =
        themesTempRoot
            .resolve("pssession")
            .resolve("MyTheme")
            .resolve("perc")
            .resolve("perc_region.css");
    Files.createDirectories(stale.getParent());
    Files.writeString(stale, regionCss(cssRegion("outer", "inner", "color", "pink")));

    service.create("MyTheme", "OtherTheme");

    assertFalse(Files.exists(stale), "stale cached region CSS must be dropped on create");
    PSRegionCSS loaded = service.getRegionCSS("MyTheme", "tpl", "outer", "inner");
    assertEquals("4px", loaded.getProperties().get(0).getValue());
  }

  @Test
  void themeRootUrlsAndDirectoriesAreDerivedFromConfiguration() throws Exception {
    assertEquals("/web_resources/themes/MyTheme", service.getThemeRootUrl("MyTheme"));
    // Filesystem directory: portable NIO expectation (no hardcoded '/' join, #9412).
    assertEquals(themesRoot.resolve("MyTheme").toString(), service.getThemeRootDirectory("MyTheme"));
  }

  @Test
  void getRichTextCustomStylesReadsPropertiesSortedByLabel() throws Exception {
    Files.writeString(
        customStylesDir.resolve("PercRichTextCustomStyles.properties"),
        "zeta=Zeta Label\nalpha=Alpha Label\n");

    List<PSRichTextCustomStyle> styles = service.getRichTextCustomStyles();

    assertEquals(2, styles.size());
    assertEquals("alpha", styles.get(0).getClassName());
    assertEquals("Alpha Label", styles.get(0).getClassLabel());
    assertEquals("zeta", styles.get(1).getClassName());
    assertEquals("Zeta Label", styles.get(1).getClassLabel());
  }

  @Test
  void getRichTextCustomStylesReturnsEmptyWhenFileMissing() throws Exception {
    assertTrue(service.getRichTextCustomStyles().isEmpty());
  }

  @Test
  void cachedRegionCssRelativeUrlAndRegionRoundTrip() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);

    String relativeUrl = service.getCachedRegionCSSRelativeURL("MyTheme");

    assertEquals("pssession/MyTheme/perc/perc_region.css", relativeUrl);
    Path cached =
        themesTempRoot
            .resolve("pssession")
            .resolve("MyTheme")
            .resolve("perc")
            .resolve("perc_region.css");
    assertTrue(Files.exists(cached));
    assertEquals(REGION_CSS, Files.readString(cached));

    PSRegionCSS found = service.getRegionCSS("MyTheme", "tpl", "outer", "outer");
    assertEquals("outer", found.getOuterRegionName());
    assertEquals("red", found.getProperties().get(0).getValue());

    var updated = new PSRegionCSS("outer", "outer");
    updated.setProperties(List.of(new PSRegionCSS.Property("color", "blue")));
    service.saveRegionCSS("MyTheme", "tpl", updated);
    assertEquals(
        "blue",
        service
            .getRegionCSS("MyTheme", "tpl", "outer", "outer")
            .getProperties()
            .get(0)
            .getValue());

    service.deleteRegionCSS("MyTheme", "tpl", "outer", "outer");
    assertNull(service.getRegionCSS("MyTheme", "tpl", "outer", "outer").getRegionName());
  }

  @Test
  void mergeRegionCssWithoutTemplateServiceCopiesCachedFileToThemeCss() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    service.getCachedRegionCSSRelativeURL("MyTheme");
    var updated = new PSRegionCSS("outer", "outer");
    updated.setProperties(List.of(new PSRegionCSS.Property("color", "blue")));
    service.saveRegionCSS("MyTheme", "tpl", updated);

    service.mergeRegionCSS("MyTheme", "tpl", new PSRegionCssList());

    String themeRegionCss =
        Files.readString(themesRoot.resolve("MyTheme").resolve("perc").resolve("perc_region.css"));
    assertNotNull(themeRegionCss);
    assertTrue(themeRegionCss.contains("blue"));
  }

  private Path regionCssPath(String theme) {
    return themesRoot.resolve(theme).resolve("perc").resolve("perc_region.css");
  }

  private String regionCss(PSRegionCSS... regions) {
    var sb = new StringBuilder();
    for (var region : regions) {
      sb.append(region.getAsCSSString());
    }
    return sb.toString();
  }

  private static PSRegionCSS cssRegion(String outer, String name, String property, String value) {
    var css = new PSRegionCSS(outer, name);
    css.setProperties(List.of(new PSRegionCSS.Property(property, value)));
    return css;
  }

  @Test
  void planApplyRestoreRegionCSSRenameRoundTrip() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    String original =
        regionCss(
            cssRegion("outer", "outer", "color", "red"),
            cssRegion("outer", "inner", "margin", "0"),
            cssRegion("other", "other", "padding", "1px"));
    Files.writeString(regionCssPath("MyTheme"), original);

    PSRegionCSSMigration plan =
        service.planRegionCSSRename(
            "MyTheme", "tpl",
            Map.of("outer", "container", "inner", "body"),
            Set.of(),
            Set.of("outer"));

    assertTrue(plan.isChanged());
    assertEquals("MyTheme", plan.getTheme());
    assertEquals(original, plan.getOriginalContent());
    assertTrue(plan.getMigratedContent().contains("#container.perc-region {"));
    assertTrue(
        plan.getMigratedContent().contains("#container.perc-region #body.perc-region {"));
    assertTrue(plan.getMigratedContent().contains("#other.perc-region {"));
    assertFalse(plan.getMigratedContent().contains("#outer.perc-region"));
    assertEquals(
        original,
        Files.readString(regionCssPath("MyTheme")),
        "planning must not write the region CSS file");

    service.applyRegionCSSRename(plan);

    assertEquals(plan.getMigratedContent(), Files.readString(regionCssPath("MyTheme")));

    service.restoreRegionCSS(plan);

    assertEquals(original, Files.readString(regionCssPath("MyTheme")));
  }

  @Test
  void applyRegionCSSRenameMigratesCachedSessionCopyPreservingPendingEdits() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    String persistedOriginal = regionCss(cssRegion("outer", "inner", "margin", "0"));
    Files.writeString(regionCssPath("MyTheme"), persistedOriginal);
    String cachedRelative = service.getCachedRegionCSSRelativeURL("MyTheme");
    Path cached =
        themesTempRoot
            .resolve("pssession")
            .resolve("MyTheme")
            .resolve("perc")
            .resolve("perc_region.css");
    assertTrue(cachedRelative.startsWith("pssession/"));
    assertTrue(Files.exists(cached));
    var pendingEdit = new PSRegionCSS("outer", "inner");
    pendingEdit.setProperties(List.of(new PSRegionCSS.Property("color", "blue")));
    service.saveRegionCSS("MyTheme", "tpl", pendingEdit);
    String cachedOriginal = Files.readString(cached);
    assertTrue(cachedOriginal.contains("color: blue"));

    PSRegionCSSMigration plan =
        service.planRegionCSSRename("MyTheme", "tpl", Map.of("outer", "container"), Set.of(), Set.of("outer"));

    assertTrue(plan.isChanged());
    assertTrue(plan.isPersistedChanged());
    assertTrue(plan.isCachedChanged());
    assertTrue(plan.getMigratedContent().contains("#container.perc-region #inner.perc-region {"));
    assertTrue(plan.getMigratedContent().contains("margin: 0"));
    assertTrue(
        plan.getCachedMigratedContent().contains("#container.perc-region #inner.perc-region {"));
    assertTrue(plan.getCachedMigratedContent().contains("color: blue"));

    service.applyRegionCSSRename(plan);

    assertEquals(plan.getMigratedContent(), Files.readString(regionCssPath("MyTheme")));
    assertTrue(Files.exists(cached), "cached pending edits must be preserved, not deleted");
    assertEquals(plan.getCachedMigratedContent(), Files.readString(cached));
    PSRegionCSS migrated = service.getRegionCSS("MyTheme", "tpl", "container", "inner");
    assertEquals("blue", migrated.getProperties().get(0).getValue());

    service.restoreRegionCSS(plan);

    assertEquals(persistedOriginal, Files.readString(regionCssPath("MyTheme")));
    assertEquals(cachedOriginal, Files.readString(cached));
  }

  @Test
  void planRegionCSSRenameMigratesCachedCopyWhenPersistedFileUnchanged() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    String persistedOriginal = regionCss(cssRegion("other", "other", "padding", "1px"));
    Files.writeString(regionCssPath("MyTheme"), persistedOriginal);
    Path cached =
        themesTempRoot
            .resolve("pssession")
            .resolve("MyTheme")
            .resolve("perc")
            .resolve("perc_region.css");
    Files.createDirectories(cached.getParent());
    String cachedOriginal = regionCss(cssRegion("outer", "inner", "color", "red"));
    Files.writeString(cached, cachedOriginal);

    PSRegionCSSMigration plan =
        service.planRegionCSSRename("MyTheme", "tpl", Map.of("outer", "container"), Set.of(), Set.of("outer"));

    assertTrue(plan.isChanged());
    assertFalse(plan.isPersistedChanged());
    assertTrue(plan.isCachedChanged());
    service.applyRegionCSSRename(plan);
    assertEquals(persistedOriginal, Files.readString(regionCssPath("MyTheme")));
    assertTrue(
        Files.readString(cached).contains("#container.perc-region #inner.perc-region {"));
    service.restoreRegionCSS(plan);
    assertEquals(cachedOriginal, Files.readString(cached));
  }

  @Test
  void planRegionCSSRenameReturnsUnchangedWhenNoRuleUsesRenamedRegion() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    String original = regionCss(cssRegion("other", "other", "padding", "1px"));
    Files.writeString(regionCssPath("MyTheme"), original);

    PSRegionCSSMigration plan =
        service.planRegionCSSRename("MyTheme", "tpl", Map.of("outer", "container"), Set.of(), Set.of("outer"));

    assertFalse(plan.isChanged());
    service.applyRegionCSSRename(plan);
    service.restoreRegionCSS(plan);
    assertEquals(original, Files.readString(regionCssPath("MyTheme")));
  }

  @Test
  void planRegionCSSRenameReturnsUnchangedWhenThemeOrFileMissing() throws Exception {
    assertFalse(
        service
            .planRegionCSSRename(
                "MissingTheme", "tpl", Map.of("outer", "container"), Set.of(), Set.of("outer"))
            .isChanged());
    assertFalse(service
            .planRegionCSSRename("", "tpl", Map.of("outer", "container"), Set.of(), Set.of("outer"))
            .isChanged());
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    Files.delete(regionCssPath("MyTheme"));
    assertFalse(
        service
            .planRegionCSSRename(
                "MyTheme", "tpl", Map.of("outer", "container"), Set.of(), Set.of("outer"))
            .isChanged());
  }

  @Test
  void legacyEditorRenameWithCachedOldAndNewRulesReconcilesWithoutCollision() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    String persistedOriginal = regionCss(cssRegion("outer", "oldInner", "color", "red"));
    Files.writeString(regionCssPath("MyTheme"), persistedOriginal);
    assertTrue(service.getCachedRegionCSSRelativeURL("MyTheme").startsWith("pssession/"));
    Path cached =
        themesTempRoot
            .resolve("pssession")
            .resolve("MyTheme")
            .resolve("perc")
            .resolve("perc_region.css");
    var pendingEdit = new PSRegionCSS("outer", "newInner");
    pendingEdit.setProperties(List.of(new PSRegionCSS.Property("color", "blue")));
    service.saveRegionCSS("MyTheme", "tpl", pendingEdit);
    String cachedBefore = Files.readString(cached);
    assertTrue(cachedBefore.contains("#outer.perc-region #oldInner.perc-region {"), cachedBefore);
    assertTrue(cachedBefore.contains("#outer.perc-region #newInner.perc-region {"), cachedBefore);

    PSRegionCSSMigration plan =
        service.planRegionCSSRename(
            "MyTheme", "tpl", Map.of("oldInner", "newInner"), Set.of(), Set.of("outer"));

    assertTrue(plan.isChanged());
    assertTrue(plan.isPersistedChanged());
    assertTrue(plan.isCachedChanged());
    assertFalse(plan.getCachedMigratedContent().contains("#oldInner"));
    assertTrue(
        plan.getCachedMigratedContent().contains("#outer.perc-region #newInner.perc-region {"));
    assertTrue(plan.getCachedMigratedContent().contains("color: blue"));
    assertFalse(plan.getCachedMigratedContent().contains("color: red"));

    service.applyRegionCSSRename(plan);

    assertEquals(plan.getCachedMigratedContent(), Files.readString(cached));
  }

  @Test
  void mergeRegionCssHonorsDeletedRegionsEvenWhenMigratedCacheCarriesRule() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    String migrated = regionCss(cssRegion("outer", "newInner", "color", "red"));
    Files.writeString(regionCssPath("MyTheme"), migrated);
    Path cached =
        themesTempRoot
            .resolve("pssession")
            .resolve("MyTheme")
            .resolve("perc")
            .resolve("perc_region.css");
    Files.createDirectories(cached.getParent());
    Files.writeString(cached, migrated);
    var deletedList = new PSRegionCssList();
    deletedList.setRegions(List.of(new PSRegionCSS("outer", "newInner")));

    service.mergeRegionCSS("MyTheme", "tpl", deletedList);

    assertFalse(
        Files.readString(regionCssPath("MyTheme")).contains("#newInner"),
        "deleted region styling must not survive the merge");
    assertFalse(
        Files.readString(cached).contains("#newInner"),
        "deleted region styling must be removed from the temp cache too");
  }

  @Test
  void mergeRegionCssTranslatesDeletedOldRegionIdThroughRename() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    Files.writeString(
        regionCssPath("MyTheme"), regionCss(cssRegion("outer", "oldInner", "color", "red")));
    assertTrue(service.getCachedRegionCSSRelativeURL("MyTheme").startsWith("pssession/"));
    Path cached =
        themesTempRoot
            .resolve("pssession")
            .resolve("MyTheme")
            .resolve("perc")
            .resolve("perc_region.css");
    PSRegionCSSMigration plan =
        service.planRegionCSSRename(
            "MyTheme", "tpl", Map.of("oldInner", "newInner"), Set.of(), Set.of("outer"));
    service.applyRegionCSSRename(plan);
    assertTrue(Files.readString(regionCssPath("MyTheme")).contains("#newInner"));
    var deletedList = new PSRegionCssList();
    deletedList.setRegions(List.of(new PSRegionCSS("outer", "oldInner")));

    service.mergeRegionCSS("MyTheme", "tpl", deletedList);

    assertFalse(Files.readString(regionCssPath("MyTheme")).contains("#newInner"));
    assertFalse(Files.readString(cached).contains("#newInner"));
  }

  @Test
  void mergeRegionCssPreservesReplacementStylingForOldIdDeletionAfterRename() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    Files.writeString(
        regionCssPath("MyTheme"), regionCss(cssRegion("outer", "oldInner", "color", "red")));
    assertTrue(service.getCachedRegionCSSRelativeURL("MyTheme").startsWith("pssession/"));
    Path cached =
        themesTempRoot
            .resolve("pssession")
            .resolve("MyTheme")
            .resolve("perc")
            .resolve("perc_region.css");
    service.deleteRegionCSS("MyTheme", "tpl", "outer", "oldInner");
    var replacement = new PSRegionCSS("outer", "newInner");
    replacement.setProperties(List.of(new PSRegionCSS.Property("color", "blue")));
    service.saveRegionCSS("MyTheme", "tpl", replacement);
    PSRegionCSSMigration plan =
        service.planRegionCSSRename(
            "MyTheme", "tpl", Map.of("oldInner", "newInner"), Set.of(), Set.of("outer"));
    service.applyRegionCSSRename(plan);
    var deletedList = new PSRegionCssList();
    deletedList.setRegions(List.of(new PSRegionCSS("outer", "oldInner")));

    service.mergeRegionCSS("MyTheme", "tpl", deletedList);

    String persisted = Files.readString(regionCssPath("MyTheme"));
    assertTrue(persisted.contains("#outer.perc-region #newInner.perc-region {"), persisted);
    assertTrue(persisted.contains("color: blue"), persisted);
    assertFalse(persisted.contains("#oldInner"), persisted);
    String cacheContent = Files.readString(cached);
    assertTrue(cacheContent.contains("color: blue"), cacheContent);
    assertFalse(cacheContent.contains("#oldInner"), cacheContent);
  }

  @Test
  void restoreRegionCSSRenameRemovesPendingRenameMetadata() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    Files.writeString(
        regionCssPath("MyTheme"), regionCss(cssRegion("outer", "oldInner", "color", "red")));
    assertTrue(service.getCachedRegionCSSRelativeURL("MyTheme").startsWith("pssession/"));
    PSRegionCSSMigration plan =
        service.planRegionCSSRename(
            "MyTheme", "tpl", Map.of("oldInner", "newInner"), Set.of(), Set.of("outer"));
    service.applyRegionCSSRename(plan);
    service.restoreRegionCSS(plan);

    service.deleteRegionCSS("MyTheme", "tpl", "outer", "oldInner");
    var replacement = new PSRegionCSS("outer", "newInner");
    replacement.setProperties(List.of(new PSRegionCSS.Property("color", "blue")));
    service.saveRegionCSS("MyTheme", "tpl", replacement);
    var deletedList = new PSRegionCssList();
    deletedList.setRegions(List.of(new PSRegionCSS("outer", "oldInner")));
    service.mergeRegionCSS("MyTheme", "tpl", deletedList);

    String persisted = Files.readString(regionCssPath("MyTheme"));
    assertTrue(persisted.contains("#outer.perc-region #newInner.perc-region {"), persisted);
    assertTrue(persisted.contains("color: blue"), persisted);
  }

  @Test
  void planRegionCSSRenameReconcilesCachedRuleUnderRenamedOuterNamespace() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    Files.writeString(
        regionCssPath("MyTheme"), regionCss(cssRegion("oldOuter", "oldInner", "color", "red")));
    assertTrue(service.getCachedRegionCSSRelativeURL("MyTheme").startsWith("pssession/"));
    Path cached =
        themesTempRoot
            .resolve("pssession")
            .resolve("MyTheme")
            .resolve("perc")
            .resolve("perc_region.css");
    Files.writeString(
        cached, regionCss(cssRegion("newOuter", "oldInner", "color", "blue")));

    PSRegionCSSMigration plan =
        service.planRegionCSSRename(
            "MyTheme", "tpl",
            Map.of("oldOuter", "newOuter", "oldInner", "newInner"),
            Set.of(),
            Set.of("oldOuter"));

    assertTrue(plan.isCachedChanged());
    assertTrue(
        plan.getCachedMigratedContent()
            .contains("#newOuter.perc-region #newInner.perc-region {"));
    assertTrue(plan.getCachedMigratedContent().contains("color: blue"));
    assertFalse(plan.getCachedMigratedContent().contains("#oldOuter"));
  }

  @Test
  void mergeRegionCssSkipsLossyReserializationWhenCacheMatchesMigratedPersisted() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    String original =
        "/* keep comment */\n"
            + ".custom { padding: 2px; }\n"
            + regionCss(cssRegion("outer", "oldInner", "color", "red !important"));
    Files.writeString(regionCssPath("MyTheme"), original);
    assertTrue(service.getCachedRegionCSSRelativeURL("MyTheme").startsWith("pssession/"));
    PSRegionCSSMigration plan =
        service.planRegionCSSRename(
            "MyTheme", "tpl", Map.of("oldInner", "newInner"), Set.of(), Set.of("outer"));
    service.applyRegionCSSRename(plan);
    String migrated = Files.readString(regionCssPath("MyTheme"));
    assertTrue(migrated.contains("color: red !important"), migrated);
    assertTrue(migrated.contains(".custom { padding: 2px; }"), migrated);
    var templateService = mock(com.percussion.pagemanagement.service.IPSTemplateService.class);
    service.setTemplateService(templateService);

    service.mergeRegionCSS("MyTheme", "tpl", new PSRegionCssList());

    assertEquals(migrated, Files.readString(regionCssPath("MyTheme")));
    verify(templateService, never()).load(anyString());
  }

  @Test
  void mergeRegionCssComposesPendingRenamesAcrossSequentialSaves() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    Files.writeString(
        regionCssPath("MyTheme"), regionCss(cssRegion("outer", "oldInner", "color", "red")));
    assertTrue(service.getCachedRegionCSSRelativeURL("MyTheme").startsWith("pssession/"));
    Path cached =
        themesTempRoot
            .resolve("pssession")
            .resolve("MyTheme")
            .resolve("perc")
            .resolve("perc_region.css");
    PSRegionCSSMigration first =
        service.planRegionCSSRename(
            "MyTheme", "tpl", Map.of("oldInner", "newInner"), Set.of(), Set.of("outer"));
    service.applyRegionCSSRename(first);
    PSRegionCSSMigration second =
        service.planRegionCSSRename(
            "MyTheme", "tpl", Map.of("newInner", "newerInner"), Set.of(), Set.of("outer"));
    service.applyRegionCSSRename(second);
    assertTrue(Files.readString(regionCssPath("MyTheme")).contains("#newerInner"));
    var deletedList = new PSRegionCssList();
    deletedList.setRegions(List.of(new PSRegionCSS("outer", "oldInner")));

    service.mergeRegionCSS("MyTheme", "tpl", deletedList);

    assertFalse(Files.readString(regionCssPath("MyTheme")).contains("#newerInner"));
    assertFalse(Files.readString(cached).contains("#newerInner"));
  }

  @Test
  void mergeRegionCssIgnoresStaleDeletionEntriesAfterRenameBack() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    Files.writeString(
        regionCssPath("MyTheme"), regionCss(cssRegion("outer", "oldInner", "color", "red")));
    assertTrue(service.getCachedRegionCSSRelativeURL("MyTheme").startsWith("pssession/"));
    Path cached =
        themesTempRoot
            .resolve("pssession")
            .resolve("MyTheme")
            .resolve("perc")
            .resolve("perc_region.css");
    service.deleteRegionCSS("MyTheme", "tpl", "outer", "oldInner");
    var clearDeletion = new PSRegionCssList();
    clearDeletion.setRegions(List.of(new PSRegionCSS("outer", "oldInner")));
    service.mergeRegionCSS("MyTheme", "tpl", clearDeletion);

    var replacement = new PSRegionCSS("outer", "newInner");
    replacement.setProperties(List.of(new PSRegionCSS.Property("color", "blue")));
    service.saveRegionCSS("MyTheme", "tpl", replacement);
    PSRegionCSSMigration toNew =
        service.planRegionCSSRename(
            "MyTheme", "tpl", Map.of("oldInner", "newInner"), Set.of(), Set.of("outer"));
    service.applyRegionCSSRename(toNew);
    service.mergeRegionCSS("MyTheme", "tpl", clearDeletion);
    PSRegionCSSMigration backToOld =
        service.planRegionCSSRename(
            "MyTheme", "tpl", Map.of("newInner", "oldInner"), Set.of(), Set.of("outer"));
    service.applyRegionCSSRename(backToOld);
    // the legacy editor still resubmits its stale deletion for oldInner
    service.mergeRegionCSS("MyTheme", "tpl", clearDeletion);

    String persisted = Files.readString(regionCssPath("MyTheme"));
    assertTrue(persisted.contains("#outer.perc-region #oldInner.perc-region {"), persisted);
    assertTrue(persisted.contains("color: blue"), persisted);
    assertTrue(Files.readString(cached).contains("color: blue"));
  }

  @Test
  void mergeRegionCssDeletesMigratedChildWhenOuterRenamedAndChildCleared() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    Files.writeString(
        regionCssPath("MyTheme"), regionCss(cssRegion("oldOuter", "inner", "color", "red")));
    assertTrue(service.getCachedRegionCSSRelativeURL("MyTheme").startsWith("pssession/"));
    Path cached =
        themesTempRoot
            .resolve("pssession")
            .resolve("MyTheme")
            .resolve("perc")
            .resolve("perc_region.css");
    service.deleteRegionCSS("MyTheme", "tpl", "newOuter", "inner");
    PSRegionCSSMigration plan =
        service.planRegionCSSRename(
            "MyTheme", "tpl", Map.of("oldOuter", "newOuter"), Set.of(), Set.of("oldOuter"));
    service.applyRegionCSSRename(plan);
    var deletedList = new PSRegionCssList();
    deletedList.setRegions(List.of(new PSRegionCSS("newOuter", "inner")));

    service.mergeRegionCSS("MyTheme", "tpl", deletedList);

    assertFalse(Files.readString(regionCssPath("MyTheme")).contains("#newOuter"));
    assertFalse(Files.readString(cached).contains("#newOuter"));
  }

  @Test
  void mergeRegionCssLeavesPendingRenameMetadataForOwningTemplate() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    Files.writeString(
        regionCssPath("MyTheme"), regionCss(cssRegion("outer", "oldInner", "color", "red")));
    assertTrue(service.getCachedRegionCSSRelativeURL("MyTheme").startsWith("pssession/"));
    Path cached =
        themesTempRoot
            .resolve("pssession")
            .resolve("MyTheme")
            .resolve("perc")
            .resolve("perc_region.css");
    PSRegionCSSMigration planA =
        service.planRegionCSSRename(
            "MyTheme", "tplA", Map.of("oldInner", "newInner"), Set.of(), Set.of("outer"));
    service.applyRegionCSSRename(planA);
    service.mergeRegionCSS("MyTheme", "tplB", new PSRegionCssList());
    var deletedList = new PSRegionCssList();
    deletedList.setRegions(List.of(new PSRegionCSS("outer", "oldInner")));

    service.mergeRegionCSS("MyTheme", "tplA", deletedList);

    assertFalse(Files.readString(regionCssPath("MyTheme")).contains("#newInner"));
    assertFalse(Files.readString(cached).contains("#newInner"));
  }

  @Test
  void prepareForEditRegionCssCreatesCacheWhenThemeHasNoPersistedFile() throws Exception {
    // A theme folder without perc/perc_region.css (fresh install) must still
    // allow the editor to prepare an empty cache (issue #9648).
    Path themeDir = themesRoot.resolve("FreshTheme");
    Files.createDirectories(themeDir);
    Files.writeString(themeDir.resolve("FreshTheme.css"), THEME_CSS);

    service.prepareForEditRegionCSS("FreshTheme", "tpl");

    Path cached =
        themesTempRoot
            .resolve("pssession")
            .resolve("FreshTheme")
            .resolve("perc")
            .resolve("perc_region.css");
    assertTrue(Files.exists(cached));
    assertTrue(Files.readString(cached).contains(".percDummyRule"));
  }

  @Test
  void mergeRegionCssIgnoresDeletionAfterCancelRestoresCache() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    String original = regionCss(cssRegion("outer", "oldInner", "color", "red"));
    Files.writeString(regionCssPath("MyTheme"), original);
    assertTrue(service.getCachedRegionCSSRelativeURL("MyTheme").startsWith("pssession/"));
    Path cached =
        themesTempRoot
            .resolve("pssession")
            .resolve("MyTheme")
            .resolve("perc")
            .resolve("perc_region.css");
    service.deleteRegionCSS("MyTheme", "tpl", "outer", "oldInner");
    service.prepareForEditRegionCSS("MyTheme", "tpl");
    var staleDeletion = new PSRegionCssList();
    staleDeletion.setRegions(List.of(new PSRegionCSS("outer", "oldInner")));

    service.mergeRegionCSS("MyTheme", "tpl", staleDeletion);

    assertTrue(Files.readString(regionCssPath("MyTheme")).contains("#oldInner"));
    assertTrue(Files.readString(cached).contains("#oldInner"));
  }

  @Test
  void mergeRegionCssScopesActiveDeletionsToOwningTemplate() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    Files.writeString(
        regionCssPath("MyTheme"), regionCss(cssRegion("outer", "oldInner", "color", "red")));
    assertTrue(service.getCachedRegionCSSRelativeURL("MyTheme").startsWith("pssession/"));
    var templateService = mock(IPSTemplateService.class);
    var tree = mock(PSRegionTree.class);
    when(tree.getDescendentRegions()).thenReturn(List.of());
    var templateB = mock(PSTemplate.class);
    when(templateB.getName()).thenReturn("tplB");
    when(templateB.getRegionTree()).thenReturn(tree);
    when(templateService.load("idB")).thenReturn(templateB);
    service.setTemplateService(templateService);
    service.deleteRegionCSS("MyTheme", "tplA", "outer", "oldInner");

    service.mergeRegionCSS("MyTheme", "idB", new PSRegionCssList());

    assertTrue(
        Files.readString(regionCssPath("MyTheme")).contains("#oldInner"),
        "saving template B must not apply template A's pending deletion");

    var templateA = mock(PSTemplate.class);
    when(templateA.getName()).thenReturn("tplA");
    when(templateA.getRegionTree()).thenReturn(tree);
    when(templateService.load("idA")).thenReturn(templateA);

    service.mergeRegionCSS("MyTheme", "idA", new PSRegionCssList());

    assertFalse(Files.readString(regionCssPath("MyTheme")).contains("#oldInner"));
  }

  @Test
  void mergeRegionCssKeysDeletionsByTemplateIdForDuplicateTemplateNames() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    Files.writeString(
        regionCssPath("MyTheme"),
        regionCss(cssRegion("outerA", "inner", "color", "red")));
    assertTrue(service.getCachedRegionCSSRelativeURL("MyTheme").startsWith("pssession/"));
    var templateService = mock(IPSTemplateService.class);
    var summaryA = mock(com.percussion.pagemanagement.data.PSTemplateSummary.class);
    when(summaryA.getId()).thenReturn("idA");
    when(summaryA.getName()).thenReturn("Home");
    var summaryB = mock(com.percussion.pagemanagement.data.PSTemplateSummary.class);
    when(summaryB.getId()).thenReturn("idB");
    when(summaryB.getName()).thenReturn("Home");
    when(templateService.findAllUserTemplates()).thenReturn(List.of(summaryA, summaryB));

    var treeA = mock(PSRegionTree.class);
    when(treeA.getDescendentRegions()).thenReturn(List.of());
    var rootA = mock(com.percussion.pagemanagement.data.PSRegion.class);
    var childA = mock(com.percussion.pagemanagement.data.PSRegion.class);
    when(treeA.getRootRegion()).thenReturn(rootA);
    when(rootA.getChildren()).thenReturn(List.of(childA));
    when(childA.getRegionId()).thenReturn("outerA");
    var templateA = mock(PSTemplate.class);
    when(templateA.getId()).thenReturn("idA");
    when(templateA.getName()).thenReturn("Home");
    when(templateA.getTheme()).thenReturn("MyTheme");
    when(templateA.getRegionTree()).thenReturn(treeA);
    when(templateService.load("idA")).thenReturn(templateA);

    var treeB = mock(PSRegionTree.class);
    when(treeB.getDescendentRegions()).thenReturn(List.of());
    var rootB = mock(com.percussion.pagemanagement.data.PSRegion.class);
    var childB = mock(com.percussion.pagemanagement.data.PSRegion.class);
    when(treeB.getRootRegion()).thenReturn(rootB);
    when(rootB.getChildren()).thenReturn(List.of(childB));
    when(childB.getRegionId()).thenReturn("outerB");
    var templateB = mock(PSTemplate.class);
    when(templateB.getId()).thenReturn("idB");
    when(templateB.getName()).thenReturn("Home");
    when(templateB.getTheme()).thenReturn("MyTheme");
    when(templateB.getRegionTree()).thenReturn(treeB);
    when(templateService.load("idB")).thenReturn(templateB);
    service.setTemplateService(templateService);

    service.deleteRegionCSS("MyTheme", "Home", "outerA", "inner");
    service.mergeRegionCSS("MyTheme", "idB", new PSRegionCssList());

    assertTrue(
        Files.readString(regionCssPath("MyTheme")).contains("#outerA"),
        "same-named template B must not apply template A's active deletion");

    service.mergeRegionCSS("MyTheme", "idA", new PSRegionCssList());

    assertFalse(Files.readString(regionCssPath("MyTheme")).contains("#outerA"));
  }

  @Test
  void mergeRegionCssHonorsFreshDeletionOfExplicitRenameTarget() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    Files.writeString(
        regionCssPath("MyTheme"), regionCss(cssRegion("outer", "oldInner", "color", "red")));
    assertTrue(service.getCachedRegionCSSRelativeURL("MyTheme").startsWith("pssession/"));
    var editedTarget = new PSRegionCSS("outer", "newInner");
    editedTarget.setProperties(List.of(new PSRegionCSS.Property("color", "blue")));
    service.saveRegionCSS("MyTheme", "tpl", editedTarget);
    PSRegionCSSMigration plan =
        service.planRegionCSSRename(
            "MyTheme", "tpl", Map.of("oldInner", "newInner"), Set.of(), Set.of("outer"));
    service.applyRegionCSSRename(plan);
    service.deleteRegionCSS("MyTheme", "tpl", "outer", "newInner");

    service.mergeRegionCSS("MyTheme", "tpl", new PSRegionCssList());

    assertFalse(Files.readString(regionCssPath("MyTheme")).contains("#newInner"));
    assertFalse(Files.readString(regionCssPath("MyTheme")).contains("#oldInner"));
  }

  @Test
  void applyRegionCSSRenameRejectsStalePlanWhenThemeCssChangedSincePlanning() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    String original =
        regionCss(
            cssRegion("outerA", "x", "color", "red"),
            cssRegion("outerB", "x", "color", "blue"));
    Files.writeString(regionCssPath("MyTheme"), original);
    PSRegionCSSMigration planA =
        service.planRegionCSSRename(
            "MyTheme", "tpl", Map.of("outerA", "outerA2"), Set.of(), Set.of("outerA"));
    PSRegionCSSMigration planB =
        service.planRegionCSSRename(
            "MyTheme", "tpl", Map.of("outerB", "outerB2"), Set.of(), Set.of("outerB"));
    assertTrue(planA.isChanged());
    assertTrue(planB.isChanged());

    service.applyRegionCSSRename(planA);

    var error =
        assertThrows(
            DataServiceSaveException.class, () -> service.applyRegionCSSRename(planB));
    assertTrue(error.getMessage().contains("changed"), error.getMessage());
    String afterFirst = Files.readString(regionCssPath("MyTheme"));
    assertTrue(afterFirst.contains("#outerA2.perc-region #x.perc-region {"), afterFirst);
    assertTrue(afterFirst.contains("#outerB.perc-region #x.perc-region {"), afterFirst);
    assertFalse(afterFirst.contains("#outerB2.perc-region"), afterFirst);

    String external = regionCss(cssRegion("external", "external", "color", "green"));
    Files.writeString(regionCssPath("MyTheme"), external);
    var restoreError =
        assertThrows(
            DataServiceSaveException.class, () -> service.restoreRegionCSS(planA));
    assertTrue(restoreError.getMessage().contains("changed"), restoreError.getMessage());
    assertEquals(external, Files.readString(regionCssPath("MyTheme")));
  }

  @Test
  void planRegionCSSRenameRejectsCollisionBeforeWriting() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    String original =
        regionCss(
            cssRegion("outer", "oldInner", "color", "red"),
            cssRegion("outer", "newInner", "color", "blue"));
    Files.writeString(regionCssPath("MyTheme"), original);

    var error =
        assertThrows(
            DataServiceSaveException.class,
            () ->
                service.planRegionCSSRename(
                    "MyTheme", "tpl", Map.of("oldInner", "newInner"), Set.of(), Set.of("outer")));

    assertTrue(error.getMessage().contains("MyTheme"), error.getMessage());
    assertTrue(error.getMessage().contains("collide"), error.getMessage());
    assertEquals(original, Files.readString(regionCssPath("MyTheme")));
  }

  @Test
  void planRegionCSSRenameRejectsAmbiguousRemovedRegionReference() throws Exception {
    createTheme(themesRoot, "MyTheme", THEME_CSS);
    Files.writeString(
        regionCssPath("MyTheme"),
        regionCss(cssRegion("outer", "orgeref", "color", "red")));

    var error =
        assertThrows(
            DataServiceSaveException.class,
            () ->
                service.planRegionCSSRename(
                    "MyTheme", "tpl", Map.of(), Set.of("orgeref"), Set.of("outer")));

    assertTrue(error.getMessage().contains("orgeref"), error.getMessage());
  }
}
