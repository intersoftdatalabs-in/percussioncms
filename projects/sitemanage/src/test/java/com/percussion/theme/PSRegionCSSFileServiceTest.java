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
import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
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
}
