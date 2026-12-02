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

package com.percussion.packages.shim;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.packages.shim.PSLegacyDefinitionXmlDetector.Kind;
import com.percussion.packages.shim.PSLegacyDefinitionXmlMigrationDryRun.Entry;
import com.percussion.packages.shim.PSLegacyDefinitionXmlMigrationDryRun.Report;
import com.percussion.packages.shim.PSLegacyDefinitionXmlMigrationDryRun.Status;
import java.nio.charset.StandardCharsets;
import java.nio.file.FileVisitResult;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.attribute.BasicFileAttributes;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Behavioral tests for {@link PSLegacyDefinitionXmlMigrationDryRun} (parent #2626, slice
 * #7558 / shim-2).
 *
 * <p>Covers the issue acceptance: a per-file dry-run report over fixture legacy XML
 * (migrated / needs-operator-decision / skipped with reason) that writes nothing to the
 * scanned tree, plus the operator report pair and the {@code product-docs/8.2/} upgrade
 * page update shipped in the same change.
 */
class PSLegacyDefinitionXmlMigrationDryRunTest {

  private static final String DUPLICATE_GADGET_REGISTRY =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <gadgets>
        <group name="Customer">
          <gadget name="dup"/>
        </group>
        <group name="Other">
          <gadget name="dup"/>
        </group>
      </gadgets>
      """;

  private static final String MALFORMED_WIDGET_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <Widget>
        <WidgetPrefs title="Unclosed
      """;

  @TempDir Path tempDir;

  @Test
  void allKindsPresent_allMigratedWithExpectedShapeAndWritesNothing() throws Exception {
    Path root = tempDir.resolve("install");
    stageWidget(root, "percSimpleText.xml", "/widgetxml/percSimpleText.xml");
    stagePage(root, "perc.base.plain.xml", "/pagexml/perc.base.plain.templateDef");
    stageGadget(root, "GadgetRegistry.xml", "/gadgetxml/GadgetRegistry.xml");

    Report report = PSLegacyDefinitionXmlMigrationDryRun.dryRun(root);

    assertEquals(3, report.getTotalCount());
    assertEquals(3, report.getMigratedCount());
    assertEquals(0, report.getNeedsDecisionCount());
    assertEquals(0, report.getSkippedCount());
    assertTrue(report.isClean());

    Entry widget = byFile(report, "percSimpleText.xml");
    assertNotNull(widget);
    assertEquals(Kind.WIDGET, widget.getKind());
    assertEquals(Status.MIGRATED, widget.getStatus());
    assertNull(widget.getReason());
    assertEquals("percSimpleText", widget.getManifestId());
    assertNotNull(widget.getDetail());
    assertTrue(widget.getDetail().contains("percSimpleTextSnippet"));

    Entry page = byFile(report, "perc.base.plain.xml");
    assertNotNull(page);
    assertEquals(Kind.PAGE, page.getKind());
    assertEquals(Status.MIGRATED, page.getStatus());
    assertNull(page.getReason());
    assertEquals("perc.base.plain", page.getManifestId());
    assertNotNull(page.getDetail());

    Entry gadget = byFile(report, "GadgetRegistry.xml");
    assertNotNull(gadget);
    assertEquals(Kind.GADGET, gadget.getKind());
    assertEquals(Status.MIGRATED, gadget.getStatus());
    assertNull(gadget.getReason());
    assertTrue(gadget.getDetail().contains("21 gadget package(s)"));
    assertTrue(gadget.getDetail().contains("cm1_welcome_gadget"));

    String markdown = normalize(report.toMarkdown());
    assertTrue(markdown.contains("percSimpleText.xml"));
    assertTrue(markdown.contains("perc.base.plain.xml"));
    assertTrue(markdown.contains("GadgetRegistry.xml"));
    assertTrue(markdown.contains(widget.getPath()));
    assertTrue(markdown.contains(page.getPath()));
    assertTrue(markdown.contains(gadget.getPath()));
    String text = normalize(report.toText());
    assertTrue(text.contains("migrated=3"));
    assertTrue(text.contains("21 gadget package(s)"));

    Path outputDir = tempDir.resolve("nested").resolve("reports");
    List<Path> written = report.writeTo(outputDir);
    assertEquals(2, written.size());
    assertEquals(Report.MARKDOWN_FILE_NAME, written.get(0).getFileName().toString());
    assertEquals(Report.TEXT_FILE_NAME, written.get(1).getFileName().toString());
    assertEquals(markdown, normalize(Files.readString(written.get(0), StandardCharsets.UTF_8)));
    assertEquals(text, normalize(Files.readString(written.get(1), StandardCharsets.UTF_8)));

    assertTreeHasNoGeneratedFiles(root);
  }

  @Test
  void duplicateGadgetIds_needsOperatorDecisionWithReason() throws Exception {
    Path root = tempDir.resolve("install");
    Path gadgets = root.resolve("rxconfig").resolve("Gadgets");
    Files.createDirectories(gadgets);
    Files.writeString(
        gadgets.resolve("GadgetRegistry.xml"), DUPLICATE_GADGET_REGISTRY, StandardCharsets.UTF_8);

    Report report = PSLegacyDefinitionXmlMigrationDryRun.dryRun(root);

    assertEquals(1, report.getTotalCount());
    assertEquals(0, report.getMigratedCount());
    assertEquals(1, report.getNeedsDecisionCount());
    assertEquals(0, report.getSkippedCount());
    assertFalse(report.isClean());
    Entry entry = report.getEntries().get(0);
    assertEquals(Kind.GADGET, entry.getKind());
    assertEquals(Status.NEEDS_OPERATOR_DECISION, entry.getStatus());
    assertNotNull(entry.getReason());
    assertTrue(entry.getReason().contains("Duplicate gadget id"));
    assertNull(entry.getManifestId());
  }

  @Test
  void malformedWidgetXml_skippedWithReason() throws Exception {
    Path root = tempDir.resolve("install");
    Path widgets = root.resolve("rxconfig").resolve("Widgets");
    Files.createDirectories(widgets);
    Files.writeString(
        widgets.resolve("broken.xml"), MALFORMED_WIDGET_XML, StandardCharsets.UTF_8);

    Report report = PSLegacyDefinitionXmlMigrationDryRun.dryRun(root);

    assertEquals(1, report.getTotalCount());
    assertEquals(0, report.getMigratedCount());
    assertEquals(0, report.getNeedsDecisionCount());
    assertEquals(1, report.getSkippedCount());
    assertFalse(report.isClean());
    Entry entry = report.getEntries().get(0);
    assertEquals(Status.SKIPPED, entry.getStatus());
    assertNotNull(entry.getReason());
    assertTrue(report.toText().contains("SKIPPED"));
  }

  @Test
  void emptyRoot_cleanAndEmpty() throws Exception {
    Path root = tempDir.resolve("install");
    Files.createDirectories(root);

    Report report = PSLegacyDefinitionXmlMigrationDryRun.dryRun(root);

    assertEquals(0, report.getTotalCount());
    assertEquals(0, report.getMigratedCount());
    assertTrue(report.isClean());
    assertTrue(report.toMarkdown().contains("Total: 0"));
  }

  @Test
  void rootLevelTemplateDef_discoveredAsPageMigrated() throws Exception {
    Path root = tempDir.resolve("pkg");
    Files.createDirectories(root);
    try (var in =
        PSLegacyDefinitionXmlMigrationDryRunTest.class.getResourceAsStream(
            "/pagexml/perc.base.plain.templateDef")) {
      assertNotNull(in, "missing test resource: /pagexml/perc.base.plain.templateDef");
      Files.write(root.resolve("perc.base.plain.templateDef"), in.readAllBytes());
    }

    Report report = PSLegacyDefinitionXmlMigrationDryRun.dryRun(root);

    assertEquals(1, report.getTotalCount());
    assertEquals(1, report.getMigratedCount());
    assertTrue(report.isClean());
    Entry page = report.getEntries().get(0);
    assertEquals(Kind.PAGE, page.getKind());
    assertEquals(Status.MIGRATED, page.getStatus());
    assertEquals("perc.base.plain.templateDef", page.getFileName());
    assertEquals("perc.base.plain", page.getManifestId());
  }

  @Test
  void malformedRootLevelTemplateDef_skippedLikeDetectorMalformed() throws Exception {
    Path root = tempDir.resolve("pkg");
    Files.createDirectories(root);
    Files.writeString(
        root.resolve("broken.templateDef"),
        """
        <?xml version="1.0" encoding="UTF-8"?>
        <assembly-template>
          <name>broken
        """,
        StandardCharsets.UTF_8);

    Report report = PSLegacyDefinitionXmlMigrationDryRun.dryRun(root);

    assertEquals(1, report.getTotalCount());
    assertEquals(0, report.getMigratedCount());
    assertEquals(1, report.getSkippedCount());
    assertFalse(report.isClean());
    Entry entry = report.getEntries().get(0);
    assertEquals(Kind.PAGE, entry.getKind());
    assertEquals(Status.SKIPPED, entry.getStatus());
    assertNotNull(entry.getReason());
  }

  @Test
  void emptyRootLevelTemplateDef_skippedAsMalformed() throws Exception {
    Path root = tempDir.resolve("pkg");
    Files.createDirectories(root);
    Files.writeString(root.resolve("empty.templateDef"), "   \n", StandardCharsets.UTF_8);

    Report report = PSLegacyDefinitionXmlMigrationDryRun.dryRun(root);

    assertEquals(1, report.getTotalCount());
    assertEquals(0, report.getMigratedCount());
    assertEquals(1, report.getSkippedCount());
    Entry entry = report.getEntries().get(0);
    assertEquals(Kind.PAGE, entry.getKind());
    assertEquals(Status.SKIPPED, entry.getStatus());
  }

  @Test
  void sameBasenameInInstallAndStaging_staysDistinguishableByPath() throws Exception {
    Path root = tempDir.resolve("install");
    Path widgets = root.resolve("rxconfig").resolve("Widgets");
    Path staging = root.resolve("sys__UserDependency--rxconfig").resolve("Widgets");
    Files.createDirectories(widgets);
    Files.createDirectories(staging);
    Files.writeString(
        widgets.resolve("duplicate.xml"), MALFORMED_WIDGET_XML, StandardCharsets.UTF_8);
    Files.writeString(
        staging.resolve("duplicate.xml"), MALFORMED_WIDGET_XML, StandardCharsets.UTF_8);

    Report report = PSLegacyDefinitionXmlMigrationDryRun.dryRun(root);

    assertEquals(2, report.getTotalCount());
    assertEquals(2, report.getSkippedCount());
    List<String> paths =
        report.getEntries().stream()
            .map(Entry::getPath)
            .sorted()
            .toList();
    assertEquals(2, paths.stream().distinct().count(), "entries must stay distinguishable");
    assertTrue(
        report.toMarkdown().contains(paths.get(0)) && report.toMarkdown().contains(paths.get(1)));
  }

  private void stageWidget(Path root, String fileName, String resource) throws Exception {
    stage(root.resolve("rxconfig").resolve("Widgets"), fileName, resource);
  }

  private void stagePage(Path root, String fileName, String resource) throws Exception {
    stage(root.resolve("rxconfig").resolve("Pages"), fileName, resource);
  }

  private void stageGadget(Path root, String fileName, String resource) throws Exception {
    stage(root.resolve("rxconfig").resolve("Gadgets"), fileName, resource);
  }

  private void stage(Path dir, String fileName, String resource) throws Exception {
    Files.createDirectories(dir);
    try (var in = PSLegacyDefinitionXmlMigrationDryRunTest.class.getResourceAsStream(resource)) {
      assertNotNull(in, "missing test resource: " + resource);
      Files.write(dir.resolve(fileName), in.readAllBytes());
    }
  }

  private static Entry byFile(Report report, String fileName) {
    for (Entry e : report.getEntries()) {
      if (fileName.equals(e.getFileName())) {
        return e;
      }
    }
    return null;
  }

  /** The dry-run must not create manifests, artifacts, or report files inside the scanned tree. */
  private static void assertTreeHasNoGeneratedFiles(Path root) throws Exception {
    List<String> generated = new ArrayList<>();
    Files.walkFileTree(
        root,
        new SimpleFileVisitor<>() {
          @Override
          public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) {
            String name = file.getFileName().toString();
            if (name.equals("component-package.json")
                || name.equals(Report.MARKDOWN_FILE_NAME)
                || name.equals(Report.TEXT_FILE_NAME)) {
              generated.add(file.toString());
            }
            return FileVisitResult.CONTINUE;
          }
        });
    assertTrue(generated.isEmpty(), "dry-run wrote files into the scanned tree: " + generated);
  }

  /** Normalize line endings so assertions hold on Windows (\r\n) and Unix (\n). */
  private static String normalize(String value) {
    return value.replace("\r\n", "\n");
  }
}
