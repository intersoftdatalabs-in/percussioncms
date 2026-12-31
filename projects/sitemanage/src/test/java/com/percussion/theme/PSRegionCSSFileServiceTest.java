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
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.pagemanagement.data.PSRegionTree;
import com.percussion.share.service.IPSDataService.PSThemeNotFoundException;
import com.percussion.theme.data.PSRegionCSS;
import com.percussion.theme.service.impl.PSRegionCSSFileService;
import com.percussion.theme.service.impl.PSRegionCSSFileService.RegionRenameException;
import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Behavioral tests for {@link PSRegionCSSFileService} (restored #9326 from a disabled placeholder):
 * region CSS write/read round-trips, save/delete updates, missing-file defaults, copy and
 * region-tree merge using a temporary themes root.
 */
class PSRegionCSSFileServiceTest {

  @TempDir Path tempDir;

  private File themesRoot;
  private PSRegionCSSFileService service;

  @BeforeEach
  void setUp() throws Exception {
    themesRoot = tempDir.resolve("themes").toFile();
    Files.createDirectories(themesRoot.toPath());
    service = new PSRegionCSSFileService();
    service.setThemesRoot(themesRoot);
  }

  private static PSRegionCSS.Property prop(String name, String value) {
    return new PSRegionCSS.Property(name, value);
  }

  private static PSRegionCSS region(String outer, String name, PSRegionCSS.Property... props) {
    var css = new PSRegionCSS(outer, name);
    css.setProperties(List.of(props));
    return css;
  }

  private Path regionCssFile(String relative) throws Exception {
    Path file = themesRoot.toPath().resolve(relative);
    Files.createDirectories(file.getParent());
    return file;
  }

  @Test
  void writeAndReadRoundTripSortsRegionsAndFormatsSelectors() throws Exception {
    Path file = regionCssFile(Path.of("theme", "perc_region.css").toString());
    PSRegionCSS inner = region("outer", "inner", prop("margin", "0"));
    PSRegionCSS outer = region("outer", "outer", prop("color", "red"));

    service.write(file.toString(), new ArrayList<>(List.of(inner, outer)));

    String content = Files.readString(file);
    assertTrue(content.contains("#outer.perc-region {"));
    assertTrue(content.contains("#outer.perc-region #inner.perc-region {"));
    assertTrue(
        content.indexOf("#outer.perc-region #inner.perc-region")
            < content.indexOf("#outer.perc-region {"),
        "sorted output must place the inner region rule before the outer region rule");

    List<PSRegionCSS> regions = service.read(file.toString());
    assertEquals(2, regions.size());
    assertEquals(outer, service.findRegionCSS("outer", "outer", file.toString()));
    assertEquals(inner, service.findRegionCSS("outer", "inner", file.toString()));
    assertNull(service.findRegionCSS("outer", "missing", file.toString()));
  }

  @Test
  void saveAddsNewRegionAndReplacesExisting() throws Exception {
    Path file = regionCssFile(Path.of("theme", "perc_region.css").toString());
    PSRegionCSS outer = region("outer", "outer", prop("color", "red"));
    PSRegionCSS inner = region("outer", "inner", prop("margin", "0"));

    service.save(outer, file.toString());
    assertEquals(1, service.read(file.toString()).size());

    service.save(inner, file.toString());
    assertEquals(2, service.read(file.toString()).size());

    PSRegionCSS replaced = region("outer", "outer", prop("color", "blue"));
    service.save(replaced, file.toString());

    List<PSRegionCSS> regions = service.read(file.toString());
    assertEquals(2, regions.size());
    assertEquals(replaced, service.findRegionCSS("outer", "outer", file.toString()));
    assertEquals(inner, service.findRegionCSS("outer", "inner", file.toString()));
  }

  @Test
  void deleteRemovesExistingRegionAndIgnoresMissingRegion() throws Exception {
    Path file = regionCssFile(Path.of("theme", "perc_region.css").toString());
    service.save(region("outer", "outer", prop("color", "red")), file.toString());
    service.save(region("outer", "inner", prop("margin", "0")), file.toString());

    service.delete("outer", "inner", file.toString());
    assertNull(service.findRegionCSS("outer", "inner", file.toString()));
    assertNotNull(service.findRegionCSS("outer", "outer", file.toString()));

    service.delete("outer", "does-not-exist", file.toString());
    assertEquals(1, service.read(file.toString()).size());
  }

  @Test
  void readReturnsEmptyListWhenFileMissing() throws Exception {
    Path missing = regionCssFile(Path.of("theme", "missing.css").toString());

    assertTrue(service.read(missing.toString()).isEmpty());
  }

  @Test
  void copyFileCopiesContentAndCreatesTargetParents() throws Exception {
    Path source = regionCssFile(Path.of("source.css").toString());
    Files.writeString(source, "#outer.perc-region { color: red; }\n");
    Path target = themesRoot.toPath().resolve("nested").resolve("target.css");

    service.copyFile(source.toString(), target.toString());

    assertEquals(Files.readString(source), Files.readString(target));
  }

  @Test
  void copyFileRejectsMissingSource() throws Exception {
    Path missing = regionCssFile(Path.of("missing-source.css").toString());
    Path target = regionCssFile(Path.of("target.css").toString());

    assertThrows(
        PSThemeNotFoundException.class,
        () -> service.copyFile(missing.toString(), target.toString()));
  }

  @Test
  void copyFileNullSourceCreatesDummyTargetFile() throws Exception {
    Path target = themesRoot.toPath().resolve("theme").resolve("perc").resolve("perc_region.css");

    service.copyFile(null, target.toString());

    assertTrue(Files.exists(target));
    String content = Files.readString(target);
    assertTrue(content.contains(".percDummyRule"), content);
  }

  @Test
  void mergeFileOverridesMatchingTreeRegionsAndKeepsUnrelatedTargetRegions() throws Exception {
    Path source = regionCssFile(Path.of("source.css").toString());
    Files.writeString(
        source,
        "#outer.perc-region { color: red; }\n"
            + "#outer.perc-region #inner.perc-region { margin: 0; }\n"
            + "#unrelated.perc-region { color: black; }\n");
    Path target = regionCssFile(Path.of("target.css").toString());
    Files.writeString(
        target,
        "#outer.perc-region { color: green; }\n"
            + "#other.perc-region { color: yellow; }\n");

    PSRegionTree tree = mock(PSRegionTree.class);
    com.percussion.pagemanagement.data.PSRegion outerRegion =
        mock(com.percussion.pagemanagement.data.PSRegion.class);
    com.percussion.pagemanagement.data.PSRegion innerRegion =
        mock(com.percussion.pagemanagement.data.PSRegion.class);
    when(outerRegion.getRegionId()).thenReturn("outer");
    when(innerRegion.getRegionId()).thenReturn("inner");
    when(tree.getDescendentRegions()).thenReturn(List.of(outerRegion, innerRegion));

    service.mergeFile(tree, source.toString(), target.toString());

    PSRegionCSS mergedOuter = service.findRegionCSS("outer", "outer", target.toString());
    assertNotNull(mergedOuter);
    assertEquals("red", mergedOuter.getProperties().get(0).getValue());
    assertNotNull(service.findRegionCSS("outer", "inner", target.toString()));
    assertNotNull(service.findRegionCSS("other", "other", target.toString()));
    assertNull(service.findRegionCSS("unrelated", "unrelated", target.toString()));
  }

  @Test
  void mergeFileWithEmptyTreeLeavesTargetUnchanged() throws Exception {
    Path source = regionCssFile(Path.of("source.css").toString());
    Files.writeString(source, "#outer.perc-region { color: red; }\n");
    Path target = regionCssFile(Path.of("target.css").toString());
    String originalTarget = "#other.perc-region { color: yellow; }\n";
    Files.writeString(target, originalTarget);
    PSRegionTree tree = mock(PSRegionTree.class);
    when(tree.getDescendentRegions()).thenReturn(List.of());

    service.mergeFile(tree, source.toString(), target.toString());

    assertEquals(originalTarget, Files.readString(target));
    assertFalse(service.read(target.toString()).isEmpty());
  }

  private String canonicalRegionCss() {
    var sb = new StringBuilder();
    sb.append(region("outer", "outer", prop("color", "red")).getAsCSSString());
    sb.append(region("outer", "inner", prop("margin", "0")).getAsCSSString());
    sb.append(region("other", "other", prop("padding", "1px")).getAsCSSString());
    return sb.toString();
  }

  @Test
  void rewriteContentForRenameRewritesRegionAndDescendantRulesPreservingProperties()
      throws Exception {
    String original = canonicalRegionCss();

    String migrated =
        service.rewriteContentForRename(
            original, Map.of("outer", "container", "inner", "body"), Set.of());

    assertFalse(migrated.contains("#outer.perc-region"), migrated);
    assertTrue(migrated.contains("#container.perc-region {"), migrated);
    assertTrue(migrated.contains("#container.perc-region #body.perc-region {"), migrated);
    assertTrue(migrated.contains("   color: red;\n"), migrated);
    assertTrue(migrated.contains("   margin: 0;\n"), migrated);
    // Unrelated rules survive the migration untouched.
    assertTrue(migrated.contains("#other.perc-region {"), migrated);
    assertTrue(migrated.contains("   padding: 1px;\n"), migrated);
  }

  @Test
  void rewriteContentForRenameRenamesDescendantRuleWhenOnlyOuterChanges() throws Exception {
    String original = region("outer", "inner", prop("margin", "0")).getAsCSSString();

    String migrated =
        service.rewriteContentForRename(original, Map.of("outer", "renamedOuter"), Set.of());

    assertTrue(migrated.contains("#renamedOuter.perc-region #inner.perc-region {"), migrated);
    assertFalse(migrated.contains("#outer.perc-region"), migrated);
    assertTrue(migrated.contains("   margin: 0;\n"), migrated);
  }

  @Test
  void rewriteContentForRenameKeepsContentIdenticalWhenNoRuleReferencesRenamedRegions()
      throws Exception {
    String original = canonicalRegionCss();

    String migrated =
        service.rewriteContentForRename(
            original, Map.of("unused", "renamedUnused"), Set.of("alsoUnused"));

    assertEquals(original, migrated);
  }

  @Test
  void rewriteContentForRenameIsIdempotent() throws Exception {
    String original = canonicalRegionCss();
    Map<String, String> renames = Map.of("outer", "container", "inner", "body");

    String first = service.rewriteContentForRename(original, renames, Set.of());
    String second = service.rewriteContentForRename(first, renames, Set.of());

    assertEquals(first, second);
  }

  @Test
  void rewriteContentForRenameRejectsRuleReferencingAmbiguousRemovedRegion() {
    String original = region("outer", "leaf", prop("color", "red")).getAsCSSString();

    var error =
        assertThrows(
            RegionRenameException.class,
            () -> service.rewriteContentForRename(original, Map.of(), Set.of("leaf")));

    assertTrue(error.getMessage().contains("leaf"), error.getMessage());
  }

  @Test
  void rewriteContentForRenameRejectsCollidingTargetRule() {
    String original =
        region("outer", "oldInner", prop("color", "red")).getAsCSSString()
            + region("outer", "newInner", prop("color", "blue")).getAsCSSString();

    var error =
        assertThrows(
            RegionRenameException.class,
            () ->
                service.rewriteContentForRename(
                    original, Map.of("oldInner", "newInner"), Set.of()));

    assertTrue(error.getMessage().contains("collide"), error.getMessage());
  }

  @Test
  void rewriteContentForRenameRejectsUnsafeRenameTarget() {
    String original = region("outer", "inner", prop("color", "red")).getAsCSSString();

    var error =
        assertThrows(
            RegionRenameException.class,
            () ->
                service.rewriteContentForRename(
                    original, Map.of("inner", "bad id"), Set.of()));

    assertTrue(error.getMessage().contains("unsafe"), error.getMessage());
  }

  @Test
  void rewriteContentForRenameReconcilesExistingTargetRuleWhenRequested() throws Exception {
    String oldFirst =
        region("outer", "oldInner", prop("color", "red")).getAsCSSString()
            + region("outer", "newInner", prop("color", "blue")).getAsCSSString();
    String targetFirst =
        region("outer", "newInner", prop("color", "blue")).getAsCSSString()
            + region("outer", "oldInner", prop("color", "red")).getAsCSSString();

    for (var original : List.of(oldFirst, targetFirst)) {
      assertThrows(
          RegionRenameException.class,
          () ->
              service.rewriteContentForRename(
                  original, Map.of("oldInner", "newInner"), Set.of(), Set.of("outer")));

      String migrated =
          service.rewriteContentForRename(
              original, Map.of("oldInner", "newInner"), Set.of(), Set.of("outer"), true);

      String targetSelector = "#outer.perc-region #newInner.perc-region {";
      assertFalse(migrated.contains("#outer.perc-region #oldInner.perc-region"), migrated);
      assertEquals(
          migrated.indexOf(targetSelector),
          migrated.lastIndexOf(targetSelector),
          "reconciled content must keep a single target rule: " + migrated);
      assertTrue(migrated.contains("color: blue"), migrated);
      assertFalse(migrated.contains("color: red"), migrated);
    }
  }

  @Test
  void rewriteContentForRenameReconcilesOuterRenamePendingTargetRuleWhenRequested()
      throws Exception {
    String original =
        region("outer", "outer", prop("color", "red")).getAsCSSString()
            + region("outer", "container", prop("color", "blue")).getAsCSSString();
    assertThrows(
        RegionRenameException.class,
        () ->
            service.rewriteContentForRename(
                original, Map.of("outer", "container"), Set.of(), Set.of("outer")));

    String migrated =
        service.rewriteContentForRename(
            original, Map.of("outer", "container"), Set.of(), Set.of("outer"), true);

    String targetSelector = "#container.perc-region {";
    assertFalse(migrated.contains("#outer.perc-region"), migrated);
    assertEquals(
        migrated.indexOf(targetSelector),
        migrated.lastIndexOf(targetSelector),
        "pending outer rename edit must produce one final target rule: " + migrated);
    assertTrue(migrated.contains("color: blue"), migrated);
    assertFalse(migrated.contains("color: red"), migrated);
  }

  @Test
  void rewriteContentForRenameReconcilesOuterRenameWithEditedDescendant() throws Exception {
    String original =
        region("oldOuter", "inner", prop("color", "red")).getAsCSSString()
            + region("newOuter", "inner", prop("color", "blue")).getAsCSSString();
    assertThrows(
        RegionRenameException.class,
        () ->
            service.rewriteContentForRename(
                original, Map.of("oldOuter", "newOuter"), Set.of(), Set.of("oldOuter")));

    String migrated =
        service.rewriteContentForRename(
            original, Map.of("oldOuter", "newOuter"), Set.of(), Set.of("oldOuter"), true);

    assertTrue(migrated.contains("#newOuter.perc-region #inner.perc-region {"), migrated);
    assertFalse(migrated.contains("#oldOuter"), migrated);
    assertTrue(migrated.contains("color: blue"), migrated);
    assertFalse(migrated.contains("color: red"), migrated);
  }

  @Test
  void rewriteContentForRenameReconcilesOuterAndInnerRenamePendingTarget() throws Exception {
    String original =
        region("oldOuter", "oldInner", prop("color", "red")).getAsCSSString()
            + region("newOuter", "oldInner", prop("color", "blue")).getAsCSSString();
    Map<String, String> renames = Map.of("oldOuter", "newOuter", "oldInner", "newInner");
    Set<String> scope = Set.of("oldOuter", "newOuter");

    String migrated =
        service.rewriteContentForRename(original, renames, Set.of(), scope, true);

    var targetSelector = "#newOuter.perc-region #newInner.perc-region {";
    assertEquals(
        migrated.indexOf(targetSelector),
        migrated.lastIndexOf(targetSelector),
        "mixed outer/inner rename must produce one edited target rule: " + migrated);
    assertTrue(migrated.contains("color: blue"), migrated);
    assertFalse(migrated.contains("color: red"), migrated);
    assertFalse(migrated.contains("#oldOuter"), migrated);
  }

  @Test
  void rewriteContentForRenameOnlyRewritesRulesInOuterRegionScope() throws Exception {
    String original =
        region("outerA", "inner", prop("color", "red")).getAsCSSString()
            + region("outerB", "inner", prop("color", "blue")).getAsCSSString();

    String migrated =
        service.rewriteContentForRename(
            original, Map.of("inner", "body"), Set.of(), Set.of("outerA"));

    assertTrue(migrated.contains("#outerA.perc-region #body.perc-region {"), migrated);
    assertTrue(migrated.contains("#outerB.perc-region #inner.perc-region {"), migrated);
    assertFalse(migrated.contains("#outerB.perc-region #body.perc-region"), migrated);
    assertEquals(
        original,
        migrated.replace(
            "#outerA.perc-region #body.perc-region", "#outerA.perc-region #inner.perc-region"));
  }

  @Test
  void rewriteContentForRenameIgnoresAmbiguityOutsideOuterRegionScope() throws Exception {
    String original = region("outerB", "leaf", prop("color", "red")).getAsCSSString();

    String migrated =
        service.rewriteContentForRename(
            original, Map.of(), Set.of("leaf"), Set.of("outerA"));

    assertEquals(original, migrated);
  }

  @Test
  void rewriteContentForRenameEscapesDottedIdsAndRecognizesEscapedFormOnSubsequentRename()
      throws Exception {
    String original = region("outer", "inner", prop("color", "red")).getAsCSSString();

    String first =
        service.rewriteContentForRename(
            original,
            Map.of("outer", "new.outer", "inner", "new.inner"),
            Set.of(),
            Set.of("outer"));

    assertTrue(first.contains("#new\\.outer.perc-region #new\\.inner.perc-region {"), first);
    String second =
        service.rewriteContentForRename(
            first,
            Map.of("new.outer", "third.outer", "new.inner", "third.inner"),
            Set.of(),
            Set.of("new.outer"));
    assertTrue(second.contains("#third\\.outer.perc-region #third\\.inner.perc-region {"), second);
    assertFalse(second.contains("new\\.outer"), second);
  }

  @Test
  void rewriteContentForRenameAllowsOutOfScopeRuleSharingProjectedNames() throws Exception {
    String original =
        region("outerA", "x", prop("color", "red")).getAsCSSString()
            + region("outerB", "x", prop("color", "blue")).getAsCSSString();

    String migrated =
        service.rewriteContentForRename(
            original, Map.of("outerA", "outerB", "x", "y"), Set.of(), Set.of("outerA"));

    assertTrue(migrated.contains("#outerB.perc-region #y.perc-region {"), migrated);
    assertTrue(migrated.contains("#outerB.perc-region #x.perc-region {"), migrated);
    assertTrue(migrated.contains("   color: red;\n"), migrated);
    assertTrue(migrated.contains("   color: blue;\n"), migrated);
  }

  @Test
  void normalReadAndWritePreserveEscapedDottedRegionIds() throws Exception {
    Path file = regionCssFile(Path.of("theme", "perc_region.css").toString());
    service.write(
        file.toString(),
        new ArrayList<>(List.of(region("outer.one", "inner.two", prop("color", "red")))));

    String content = Files.readString(file);
    assertTrue(content.contains("#outer\\.one.perc-region #inner\\.two.perc-region {"), content);
    PSRegionCSS found = service.findRegionCSS("outer.one", "inner.two", file.toString());
    assertNotNull(found);
    assertEquals("red", found.getProperties().get(0).getValue());
  }

  @Test
  void rewriteContentForRenamePreservesCommentsOtherRulesMediaAndImportantFlags()
      throws Exception {
    String original =
        "/* keep this comment */\n"
            + ".custom { padding: 2px; }\n"
            + "#outer.perc-region #inner.perc-region {\n"
            + "   color: red !important;\n"
            + "}\n"
            + "@media screen { #outer.perc-region { margin: 0; } }\n"
            + ".unrelated { color: purple !important; }\n";

    String migrated =
        service.rewriteContentForRename(
            original, Map.of("outer", "container", "inner", "body"), Set.of());

    assertTrue(migrated.contains("#container.perc-region #body.perc-region {"), migrated);
    assertFalse(migrated.contains("#outer.perc-region #inner.perc-region"), migrated);
    assertEquals(
        original,
        migrated.replace(
            "#container.perc-region #body.perc-region", "#outer.perc-region #inner.perc-region"),
        "everything except the renamed selector must stay byte-identical");
  }

  @Test
  void rewriteContentForRenameLeavesNonRegionCssUntouched() throws Exception {
    String original = "/* theme region styles */\n.stuff { color: pink; }\n";

    String migrated =
        service.rewriteContentForRename(original, Map.of("outer", "container"), Set.of());

    assertEquals(original, migrated);
  }
}
