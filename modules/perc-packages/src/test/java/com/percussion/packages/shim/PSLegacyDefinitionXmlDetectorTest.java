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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.EnumMap;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Behavioral tests for {@link PSLegacyDefinitionXmlDetector} (parent #2626, slice #7557).
 *
 * <p>Covers the issue acceptance: legacy present / absent / malformed, plus the fail-open
 * contract (no migration, no throw on legacy content) and operator guidance content.
 */
class PSLegacyDefinitionXmlDetectorTest {

  private static final String WIDGET_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <Widget>
        <WidgetPrefs title="Customer Widget" contenttype_name="CustomerCT"/>
      </Widget>
      """;

  private static final String PAGE_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <assembly-template>
        <name>customerPage</name>
        <assembler>velocityAssembler</assembler>
      </assembly-template>
      """;

  private static final String GADGET_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <gadgets>
        <group name="Customer">
          <gadget name="customer_gadget.xml"/>
        </group>
      </gadgets>
      """;

  private static final String OTHER_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <server-config>
        <property name="x" value="y"/>
      </server-config>
      """;

  private static final String MALFORMED_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <Widget>
        <WidgetPrefs title="Unclosed
      """;

  @TempDir Path tempDir;

  @Test
  void absent_noLegacyDirs_isClean() throws Exception {
    Path root = tempDir.resolve("install");
    Files.createDirectories(root);

    PSLegacyDefinitionXmlDetector.Report report =
        PSLegacyDefinitionXmlDetector.scan(root);

    assertTrue(report.isClean());
    assertEquals(0, report.legacyFileCount());
    assertTrue(report.malformed().isEmpty());
    assertTrue(report.formatGuidance().contains("clean"));
  }

  @Test
  void present_oneOfEachKind_reportsKindsAndNamesFiles() throws Exception {
    Path root = tempDir.resolve("install");
    Path widgets = root.resolve("rxconfig").resolve("Widgets");
    Path pages = root.resolve("rxconfig").resolve("Pages");
    Path gadgets = root.resolve("rxconfig").resolve("Gadgets");
    Files.createDirectories(widgets);
    Files.createDirectories(pages);
    Files.createDirectories(gadgets);
    Files.writeString(widgets.resolve("customWidget.xml"), WIDGET_XML, StandardCharsets.UTF_8);
    Files.writeString(pages.resolve("customPage.xml"), PAGE_XML, StandardCharsets.UTF_8);
    Files.writeString(gadgets.resolve("customGadget.xml"), GADGET_XML, StandardCharsets.UTF_8);

    PSLegacyDefinitionXmlDetector.Report report =
        PSLegacyDefinitionXmlDetector.scan(root);

    assertFalse(report.isClean());
    assertEquals(3, report.legacyFileCount());
    Map<PSLegacyDefinitionXmlDetector.Kind, Integer> byKind =
        new EnumMap<>(PSLegacyDefinitionXmlDetector.Kind.class);
    for (PSLegacyDefinitionXmlDetector.Finding f : report.legacy()) {
      assertFalse(f.malformed());
      byKind.merge(f.kind(), 1, Integer::sum);
    }
    assertEquals(1, byKind.getOrDefault(PSLegacyDefinitionXmlDetector.Kind.WIDGET, 0));
    assertEquals(1, byKind.getOrDefault(PSLegacyDefinitionXmlDetector.Kind.PAGE, 0));
    assertEquals(1, byKind.getOrDefault(PSLegacyDefinitionXmlDetector.Kind.GADGET, 0));

    String guidance = report.formatGuidance();
    assertTrue(guidance.contains("customWidget.xml"), guidance);
    assertTrue(guidance.contains("customPage.xml"), guidance);
    assertTrue(guidance.contains("customGadget.xml"), guidance);
    assertTrue(
        guidance.contains(PSLegacyDefinitionXmlDetector.UPGRADE_DOC_ID), guidance);
  }

  @Test
  void malformed_recordedFailOpen_neverThrown() throws Exception {
    Path root = tempDir.resolve("install");
    Path widgets = root.resolve("rxconfig").resolve("Widgets");
    Files.createDirectories(widgets);
    Files.writeString(widgets.resolve("broken.xml"), MALFORMED_XML, StandardCharsets.UTF_8);

    // Fail-open: malformed content is a finding, not an exception.
    PSLegacyDefinitionXmlDetector.Report report =
        PSLegacyDefinitionXmlDetector.scan(root);

    assertFalse(report.isClean());
    assertTrue(report.legacy().isEmpty());
    assertEquals(1, report.malformed().size());
    assertEquals(
        PSLegacyDefinitionXmlDetector.Kind.UNKNOWN, report.malformed().get(0).kind());
    assertTrue(report.malformed().get(0).malformed());
    assertTrue(report.formatGuidance().contains("broken.xml"));
  }

  @Test
  void otherRootXml_ignoredAndCounted() throws Exception {
    Path root = tempDir.resolve("install");
    Path widgets = root.resolve("rxconfig").resolve("Widgets");
    Files.createDirectories(widgets);
    Files.writeString(widgets.resolve("server.xml"), OTHER_XML, StandardCharsets.UTF_8);

    PSLegacyDefinitionXmlDetector.Report report =
        PSLegacyDefinitionXmlDetector.scan(root);

    assertTrue(report.isClean(), "non-definition XML must not dirty the report");
    assertEquals(1, report.otherXmlCount());
  }

  @Test
  void stagingLayout_detected_likeInstallLayout() throws Exception {
    Path root = tempDir.resolve("customer-package");
    Path stagedWidgets =
        root.resolve("sys__UserDependency--rxconfig").resolve("Widgets");
    Files.createDirectories(stagedWidgets);
    Files.writeString(
        stagedWidgets.resolve("stagedWidget.xml"), WIDGET_XML, StandardCharsets.UTF_8);

    PSLegacyDefinitionXmlDetector.Report report =
        PSLegacyDefinitionXmlDetector.scan(root);

    assertFalse(report.isClean());
    assertEquals(1, report.legacyFileCount());
    assertEquals(
        PSLegacyDefinitionXmlDetector.Kind.WIDGET, report.legacy().get(0).kind());
  }

  @Test
  void guidance_linksUpgradeProcedure_andStatesNoMigration() throws Exception {
    Path root = tempDir.resolve("install");
    Path pages = root.resolve("rxconfig").resolve("Pages");
    Files.createDirectories(pages);
    Files.writeString(pages.resolve("legacy.xml"), PAGE_XML, StandardCharsets.UTF_8);

    String guidance =
        PSLegacyDefinitionXmlDetector.scan(root).formatGuidance();

    assertTrue(
        guidance.contains(PSLegacyDefinitionXmlDetector.UPGRADE_DOC_ID), guidance);
    assertTrue(
        guidance.contains(PSLegacyDefinitionXmlDetector.WIDGET_COMPILER_SIMPLE), guidance);
    assertTrue(
        guidance.contains(PSLegacyDefinitionXmlDetector.PAGE_COMPILER_SIMPLE), guidance);
    assertTrue(guidance.contains("No files were changed"), guidance);
    assertTrue(guidance.contains("fail-open"), guidance);
  }

  @Test
  void fullListing_namesEveryFileBeyondGuidanceCap() throws Exception {
    Path root = tempDir.resolve("install");
    Path widgets = root.resolve("rxconfig").resolve("Widgets");
    Files.createDirectories(widgets);
    int total = PSLegacyDefinitionXmlDetector.MAX_LISTED_FILES + 2;
    for (int i = 0; i < total; i++) {
      Files.writeString(
          widgets.resolve("legacy-" + i + ".xml"), WIDGET_XML, StandardCharsets.UTF_8);
    }

    PSLegacyDefinitionXmlDetector.Report report =
        PSLegacyDefinitionXmlDetector.scan(root);

    assertEquals(total, report.legacyFileCount());
    // Bounded guidance truncates, but the full listing (used by the CLI) names all files.
    assertTrue(report.formatGuidance().contains("and 2 more"));
    String listing = PSLegacyDefinitionXmlDetector.formatFullListing(report);
    for (int i = 0; i < total; i++) {
      assertTrue(listing.contains("legacy-" + i + ".xml"), listing);
    }
  }

  @Test
  void nullRoot_throwsIllegalArgumentException() {    assertThrows(
        IllegalArgumentException.class,
        () -> PSLegacyDefinitionXmlDetector.scan(null));
  }

  @Test
  void missingRoot_throwsIllegalArgumentException() {
    assertThrows(
        IllegalArgumentException.class,
        () -> PSLegacyDefinitionXmlDetector.scan(tempDir.resolve("does-not-exist")));
  }
}
