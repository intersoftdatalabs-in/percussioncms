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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.packages.shim.PSLegacyDefinitionXmlApplyMigration.ApplyResult;
import com.percussion.packages.shim.PSLegacyDefinitionXmlMigrationDryRun.Report;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Behavioral tests for {@link PSLegacyDefinitionXmlApplyMigration} (parent #2626, slice #7609
 * / shim-4).
 *
 * <p>Covers the issue acceptance: the opt-in flag gates execution (refuses without the flag and
 * without a backup directory), the pre-migration snapshot round-trips byte-for-byte, and the
 * result report matches the dry-run format (parity with {@link
 * PSLegacyDefinitionXmlMigrationDryRun}).
 */
class PSLegacyDefinitionXmlApplyMigrationTest {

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
  void refusesWithoutOptInFlagAndWritesNothing() throws Exception {
    Path root = tempDir.resolve("install");
    stageWidget(root, "percSimpleText.xml", "/widgetxml/percSimpleText.xml");
    Path outputDir = tempDir.resolve("modern");
    Path backupDir = tempDir.resolve("backup");

    IllegalStateException refused =
        assertThrows(
            IllegalStateException.class,
            () -> PSLegacyDefinitionXmlApplyMigration.apply(root, outputDir, backupDir, false));

    assertTrue(refused.getMessage().contains(PSLegacyDefinitionXmlApplyMigration.OPT_IN_FLAG));
    assertFalse(Files.exists(outputDir), "refusal must not create the output root");
    assertFalse(Files.exists(backupDir), "refusal must not create the backup root");
  }

  @Test
  void refusesWithoutBackupDirAndWritesNothing() throws Exception {
    Path root = tempDir.resolve("install");
    stageWidget(root, "percSimpleText.xml", "/widgetxml/percSimpleText.xml");
    Path outputDir = tempDir.resolve("modern");

    IllegalStateException refused =
        assertThrows(
            IllegalStateException.class,
            () -> PSLegacyDefinitionXmlApplyMigration.apply(root, outputDir, null, true));

    assertTrue(refused.getMessage().toLowerCase().contains("backup"));
    assertFalse(Files.exists(outputDir), "refusal must not create the output root");
  }

  @Test
  void refusesWhenBackupAliasesScannedRoot() throws Exception {
    Path root = tempDir.resolve("install");
    stageWidget(root, "percSimpleText.xml", "/widgetxml/percSimpleText.xml");
    Path outputDir = tempDir.resolve("modern");

    IllegalStateException refused =
        assertThrows(
            IllegalStateException.class,
            () -> PSLegacyDefinitionXmlApplyMigration.apply(root, outputDir, root, true));

    assertTrue(refused.getMessage().toLowerCase().contains("backup"));
    assertFalse(Files.exists(outputDir), "refusal must not create the output root");
  }

  @Test
  void refusesWhenOutputsCollideAndWritesNothing() throws Exception {
    Path root = tempDir.resolve("install");
    stageWidget(root, "dup.xml", "/widgetxml/percSimpleText.xml");
    Path stagingWidgets = root.resolve("sys__UserDependency--rxconfig").resolve("Widgets");
    Files.createDirectories(stagingWidgets);
    try (var in = getClass().getResourceAsStream("/widgetxml/percSimpleText.xml")) {
      assertNotNull(in, "missing test resource: /widgetxml/percSimpleText.xml");
      Files.write(stagingWidgets.resolve("dup.xml"), in.readAllBytes());
    }
    Report planned = PSLegacyDefinitionXmlMigrationDryRun.dryRun(root);
    assertEquals(2, planned.getMigratedCount());
    Path outputDir = tempDir.resolve("modern");
    Path backupDir = tempDir.resolve("backup");

    IOException refused =
        assertThrows(
            IOException.class,
            () -> PSLegacyDefinitionXmlApplyMigration.apply(root, outputDir, backupDir, true));

    assertTrue(refused.getMessage().toLowerCase().contains("conflict"));
    assertFalse(Files.exists(outputDir), "collision refusal must not write any output");
    assertEquals(
        2,
        countRegularFiles(backupDir, PSLegacyDefinitionXmlApplyMigration.BACKUP_MANIFEST_FILE_NAME),
        "snapshot stays as the safety artifact");
  }

  @Test
  void refusesToOverwriteExistingSnapshot() throws Exception {
    Path root = tempDir.resolve("install");
    stageWidget(root, "percSimpleText.xml", "/widgetxml/percSimpleText.xml");
    Path outputDir = tempDir.resolve("modern");
    Path backupDir = tempDir.resolve("backup");

    PSLegacyDefinitionXmlApplyMigration.apply(root, outputDir, backupDir, true);
    Path secondOutputs = tempDir.resolve("modern-2");

    IllegalStateException refused =
        assertThrows(
            IllegalStateException.class,
            () ->
                PSLegacyDefinitionXmlApplyMigration.apply(root, secondOutputs, backupDir, true));

    assertTrue(refused.getMessage().toLowerCase().contains("snapshot"));
    assertFalse(Files.exists(secondOutputs), "snapshot refusal must not write any output");
  }

  @Test
  void refusesWhenOutputAlreadyOccupied() throws Exception {
    Path root = tempDir.resolve("install");
    stageWidget(root, "dup.xml", "/widgetxml/percSimpleText.xml");
    Path outputDir = tempDir.resolve("modern");
    Path occupied = outputDir.resolve("widgets").resolve("dup");
    Files.createDirectories(occupied);
    Files.writeString(
        occupied.resolve("component-package.json"), "{\"customized\": true}",
        StandardCharsets.UTF_8);
    Path backupDir = tempDir.resolve("backup");

    IOException refused =
        assertThrows(
            IOException.class,
            () -> PSLegacyDefinitionXmlApplyMigration.apply(root, outputDir, backupDir, true));

    assertTrue(refused.getMessage().toLowerCase().contains("already exists"));
    assertEquals(
        "{\"customized\": true}",
        Files.readString(occupied.resolve("component-package.json"), StandardCharsets.UTF_8),
        "occupied output must be left untouched");
  }

  @Test
  void refusesWhenBackupDestinationEscapesThroughSymlink() throws Exception {
    if (!supportsSymlinks()) {
      return;
    }
    Path root = tempDir.resolve("install");
    stageWidget(root, "dup.xml", "/widgetxml/percSimpleText.xml");
    Path backupDir = tempDir.resolve("backup");
    Files.createDirectories(backupDir);
    Files.createSymbolicLink(
        backupDir.resolve("rxconfig"), root.resolve("rxconfig").toAbsolutePath());
    Path outputDir = tempDir.resolve("modern");

    IOException refused =
        assertThrows(
            IOException.class,
            () -> PSLegacyDefinitionXmlApplyMigration.apply(root, outputDir, backupDir, true));

    assertTrue(refused.getMessage().toLowerCase().contains("escapes"));
  }

  @Test
  void refusesWhenOutputDestinationEscapesThroughSymlink() throws Exception {
    if (!supportsSymlinks()) {
      return;
    }
    Path root = tempDir.resolve("install");
    stageWidget(root, "dup.xml", "/widgetxml/percSimpleText.xml");
    Path outputDir = tempDir.resolve("modern");
    Files.createDirectories(outputDir.resolve("widgets"));
    Files.createSymbolicLink(
        outputDir.resolve("widgets").resolve("dup"),
        root.resolve("rxconfig").toAbsolutePath());
    Path backupDir = tempDir.resolve("backup");

    IOException refused =
        assertThrows(
            IOException.class,
            () -> PSLegacyDefinitionXmlApplyMigration.apply(root, outputDir, backupDir, true));

    assertTrue(refused.getMessage().toLowerCase().contains("symlink"));
    assertTreeHasNoGeneratedFiles(root);
  }

  @Test
  void refusesWhenOutputsAliasSameDirectoryThroughSymlink() throws Exception {
    if (!supportsSymlinks()) {
      return;
    }
    Path root = tempDir.resolve("install");
    stageWidget(root, "first.xml", "/widgetxml/percSimpleText.xml");
    stageWidget(root, "second.xml", "/widgetxml/percSimpleText.xml");
    Path outputDir = tempDir.resolve("modern");
    Files.createDirectories(outputDir.resolve("widgets").resolve("first"));
    Files.createSymbolicLink(
        outputDir.resolve("widgets").resolve("second"),
        outputDir.resolve("widgets").resolve("first").toAbsolutePath());
    Path backupDir = tempDir.resolve("backup");

    IOException refused =
        assertThrows(
            IOException.class,
            () -> PSLegacyDefinitionXmlApplyMigration.apply(root, outputDir, backupDir, true));

    assertTrue(refused.getMessage().toLowerCase().contains("symlink"));
    assertEquals(
        0,
        countRegularFiles(
            outputDir.resolve("widgets").resolve("first"),
            PSLegacyDefinitionXmlApplyMigration.BACKUP_MANIFEST_FILE_NAME),
        "aliased outputs must not be written");
  }

  @Test
  void refusesWhenBackupRootContainsScannedRoot() throws Exception {
    Path root = tempDir.resolve("install");
    stageWidget(root, "dup.xml", "/widgetxml/percSimpleText.xml");
    Path outputDir = tempDir.resolve("modern");

    IllegalStateException refused =
        assertThrows(
            IllegalStateException.class,
            () ->
                PSLegacyDefinitionXmlApplyMigration.apply(root, outputDir, tempDir, true));

    assertTrue(refused.getMessage().toLowerCase().contains("backup"));
    assertFalse(Files.exists(outputDir), "refusal must not create the output root");
    assertTreeHasNoGeneratedFiles(root);
  }

  @Test
  void refusesWhenOutputRootContainsScannedRoot() throws Exception {
    Path work = tempDir.resolve("work");
    Path root = work.resolve("widgets");
    stageWidget(root, "dup.xml", "/widgetxml/percSimpleText.xml");
    Path backupDir = tempDir.resolve("backup");

    IllegalStateException refused =
        assertThrows(
            IllegalStateException.class,
            () -> PSLegacyDefinitionXmlApplyMigration.apply(root, work, backupDir, true));

    assertTrue(refused.getMessage().toLowerCase().contains("output"));
    assertFalse(Files.exists(backupDir), "refusal must not create the backup root");
    assertTreeHasNoGeneratedFiles(root);
  }

  @Test
  void refusesDanglingBackupManifestSymlink() throws Exception {
    if (!supportsSymlinks()) {
      return;
    }
    Path root = tempDir.resolve("install");
    stageWidget(root, "dup.xml", "/widgetxml/percSimpleText.xml");
    Path backupDir = tempDir.resolve("backup");
    Files.createDirectories(backupDir);
    Path planted = root.resolve("planted.txt");
    Files.createSymbolicLink(
        backupDir.resolve(PSLegacyDefinitionXmlApplyMigration.BACKUP_MANIFEST_FILE_NAME),
        planted.toAbsolutePath());
    Path outputDir = tempDir.resolve("modern");

    assertThrows(
        IllegalStateException.class,
        () -> PSLegacyDefinitionXmlApplyMigration.apply(root, outputDir, backupDir, true));

    assertFalse(Files.exists(planted), "dangling manifest link must never be followed");
    assertFalse(Files.exists(outputDir), "refusal must not write any output");
  }

  @Test
  void applyBehindFlag_backupsWritesAndMatchesDryRun() throws Exception {
    Path root = tempDir.resolve("install");
    stageWidget(root, "percSimpleText.xml", "/widgetxml/percSimpleText.xml");
    stagePage(root, "perc.base.plain.xml", "/pagexml/perc.base.plain.templateDef");
    stageGadget(root, "GadgetRegistry.xml", "/gadgetxml/GadgetRegistry.xml");
    Path outputDir = tempDir.resolve("modern");
    Path backupDir = tempDir.resolve("backup");

    Report planned = PSLegacyDefinitionXmlMigrationDryRun.dryRun(root);
    assertEquals(3, planned.getMigratedCount());

    ApplyResult result =
        PSLegacyDefinitionXmlApplyMigration.apply(root, outputDir, backupDir, true);

    assertEquals(
        normalize(planned.toMarkdown()), normalize(result.report().toMarkdown()),
        "apply report Markdown must match the dry-run format");
    assertEquals(
        normalize(planned.toText()), normalize(result.report().toText()),
        "apply report text must match the dry-run format");
    assertEquals(3, result.report().getMigratedCount());
    assertTrue(result.report().isClean());

    assertEquals(3, result.backupFiles().size());
    assertBackupMatchesOriginal(root, backupDir, "rxconfig/Widgets/percSimpleText.xml");
    assertBackupMatchesOriginal(root, backupDir, "rxconfig/Pages/perc.base.plain.xml");
    assertBackupMatchesOriginal(root, backupDir, "rxconfig/Gadgets/GadgetRegistry.xml");
    assertTrue(
        Files.isRegularFile(
            backupDir.resolve(PSLegacyDefinitionXmlApplyMigration.BACKUP_MANIFEST_FILE_NAME)));

    assertEquals(3, result.writtenOutputs().size());
    assertTrue(
        Files.isRegularFile(
            outputDir.resolve("widgets").resolve("percSimpleText")
                .resolve("component-package.json")));
    assertTrue(
        Files.isRegularFile(
            outputDir.resolve("pages").resolve("perc.base.plain")
                .resolve("component-package.json")));
    assertTrue(
        Files.isRegularFile(
            outputDir.resolve("gadgets").resolve("gadget-catalog.json")));

    assertTreeHasNoGeneratedFiles(root);

    String rollback = result.rollbackNote();
    assertTrue(rollback.contains(backupDir.toAbsolutePath().normalize().toString()));
    assertTrue(rollback.toLowerCase().contains("roll back"));

    Path reportDir = tempDir.resolve("reports");
    List<Path> written = result.writeReport(reportDir);
    assertEquals(3, written.size());
    assertEquals(Report.MARKDOWN_FILE_NAME, written.get(0).getFileName().toString());
    assertEquals(Report.TEXT_FILE_NAME, written.get(1).getFileName().toString());
    assertEquals(
        PSLegacyDefinitionXmlApplyMigration.ROLLBACK_FILE_NAME,
        written.get(2).getFileName().toString());
    assertEquals(
        normalize(result.report().toMarkdown()),
        normalize(Files.readString(written.get(0), StandardCharsets.UTF_8)));
    assertEquals(
        normalize(rollback), normalize(Files.readString(written.get(2), StandardCharsets.UTF_8)));
  }

  @Test
  void backupRestoresScannedTreeByteForByte() throws Exception {
    Path root = tempDir.resolve("install");
    stageWidget(root, "percSimpleText.xml", "/widgetxml/percSimpleText.xml");
    stagePage(root, "perc.base.plain.xml", "/pagexml/perc.base.plain.templateDef");
    Path outputDir = tempDir.resolve("modern");
    Path backupDir = tempDir.resolve("backup");

    ApplyResult result =
        PSLegacyDefinitionXmlApplyMigration.apply(root, outputDir, backupDir, true);
    assertEquals(2, result.report().getMigratedCount());

    Path widgetOriginal = root.resolve("rxconfig").resolve("Widgets")
        .resolve("percSimpleText.xml");
    Path pageOriginal = root.resolve("rxconfig").resolve("Pages")
        .resolve("perc.base.plain.xml");
    byte[] widgetBytes = Files.readAllBytes(widgetOriginal);
    byte[] pageBytes = Files.readAllBytes(pageOriginal);

    Files.delete(widgetOriginal);
    Files.delete(pageOriginal);

    for (Path backup : result.backupFiles()) {
      Path relative = backupDir.relativize(backup);
      Path target = root;
      for (Path segment : relative) {
        target = target.resolve(segment.toString());
      }
      Files.createDirectories(target.getParent());
      Files.copy(backup, target);
    }

    assertEquals(
        new String(widgetBytes, StandardCharsets.UTF_8),
        Files.readString(widgetOriginal, StandardCharsets.UTF_8));
    assertEquals(
        new String(pageBytes, StandardCharsets.UTF_8),
        Files.readString(pageOriginal, StandardCharsets.UTF_8));

    Report afterRestore = PSLegacyDefinitionXmlMigrationDryRun.dryRun(root);
    assertEquals(2, afterRestore.getMigratedCount());
    assertTrue(afterRestore.isClean());
  }

  @Test
  void skippedAndNeedsDecisionProduceBackupButNoOutput() throws Exception {
    Path root = tempDir.resolve("install");
    Path widgets = root.resolve("rxconfig").resolve("Widgets");
    Path gadgets = root.resolve("rxconfig").resolve("Gadgets");
    Files.createDirectories(widgets);
    Files.createDirectories(gadgets);
    Files.writeString(widgets.resolve("broken.xml"), MALFORMED_WIDGET_XML, StandardCharsets.UTF_8);
    Files.writeString(
        gadgets.resolve("GadgetRegistry.xml"), DUPLICATE_GADGET_REGISTRY, StandardCharsets.UTF_8);
    Path outputDir = tempDir.resolve("modern");
    Path backupDir = tempDir.resolve("backup");

    Report planned = PSLegacyDefinitionXmlMigrationDryRun.dryRun(root);
    assertEquals(0, planned.getMigratedCount());

    ApplyResult result =
        PSLegacyDefinitionXmlApplyMigration.apply(root, outputDir, backupDir, true);

    assertEquals(
        normalize(planned.toMarkdown()), normalize(result.report().toMarkdown()));
    assertTrue(result.writtenOutputs().isEmpty());
    assertEquals(2, result.backupFiles().size());
    assertBackupMatchesOriginal(root, backupDir, "rxconfig/Widgets/broken.xml");
    assertBackupMatchesOriginal(root, backupDir, "rxconfig/Gadgets/GadgetRegistry.xml");
    assertNotNull(result.rollbackNote());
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
    try (var in = getClass().getResourceAsStream(resource)) {
      assertNotNull(in, "missing test resource: " + resource);
      Files.write(dir.resolve(fileName), in.readAllBytes());
    }
  }

  private static void assertBackupMatchesOriginal(Path root, Path backupDir, String relative)
      throws Exception {
    Path original = root;
    Path expected = backupDir;
    for (String segment : relative.split("/")) {
      original = original.resolve(segment);
      expected = expected.resolve(segment);
    }
    assertTrue(Files.isRegularFile(expected), "missing backup copy: " + expected);
    assertEquals(
        Files.readString(original, StandardCharsets.UTF_8),
        Files.readString(expected, StandardCharsets.UTF_8),
        "backup copy must round-trip byte-for-byte: " + relative);
  }

  /** The apply run must not scatter manifests or artifacts inside the scanned tree. */
  private static void assertTreeHasNoGeneratedFiles(Path root) throws Exception {
    try (var stream = Files.walk(root)) {
      List<String> generated =
          stream
              .filter(Files::isRegularFile)
              .map(p -> p.getFileName().toString())
              .filter(
                  name ->
                      name.equals("component-package.json")
                          || name.equals(Report.MARKDOWN_FILE_NAME)
                          || name.equals(Report.TEXT_FILE_NAME)
                          || name.equals(
                              PSLegacyDefinitionXmlApplyMigration.ROLLBACK_FILE_NAME))
              .toList();
      assertTrue(generated.isEmpty(), "apply wrote files into the scanned tree: " + generated);
    }
  }

  /** Normalize line endings so assertions hold on Windows (\r\n) and Unix (\n). */
  private static String normalize(String value) {
    return value.replace("\r\n", "\n");
  }

  private static long countRegularFiles(Path dir, String excludeFileName) throws Exception {
    try (var stream = Files.walk(dir)) {
      return stream
          .filter(Files::isRegularFile)
          .filter(p -> !p.getFileName().toString().equals(excludeFileName))
          .count();
    }
  }

  /** Symlink creation needs privileges on some platforms; probe instead of assuming. */
  private static boolean supportsSymlinks() {
    try {
      Path target = Files.createTempFile("apply-migration-symlink-probe", ".xml");
      Path link = target.resolveSibling("apply-migration-symlink-probe-link");
      Files.createSymbolicLink(link, target);
      Files.deleteIfExists(link);
      Files.deleteIfExists(target);
      return true;
    } catch (Exception e) {
      return false;
    }
  }
}
