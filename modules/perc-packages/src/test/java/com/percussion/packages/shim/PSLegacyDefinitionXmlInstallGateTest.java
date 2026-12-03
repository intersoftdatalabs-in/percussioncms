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
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Behavioral tests for {@link PSLegacyDefinitionXmlInstallGate} (parent #2626, slice #7610).
 *
 * <p>Covers the issue acceptance: install/upgrade-time warn-not-fail-closed on legacy Widget /
 * Page / Gadget definition XML with the shim-4 opt-in pointer, the explicit waiver flag (flag
 * and system-property forms) recorded in the install log, and detector wiring.
 */
class PSLegacyDefinitionXmlInstallGateTest {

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

  private static final String MALFORMED_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <Widget>
        <WidgetPrefs title="Unclosed
      """;

  @TempDir Path tempDir;

  @AfterEach
  void clearWaiverSysProp() {
    System.clearProperty(PSLegacyDefinitionXmlInstallGate.WAIVER_SYS_PROP);
  }

  @Test
  void cleanRoot_warnFreeAndNoWaiverPrompt() throws Exception {
    Path root = tempDir.resolve("install");
    Files.createDirectories(root);

    PSLegacyDefinitionXmlInstallGate.GateResult result =
        PSLegacyDefinitionXmlInstallGate.check(root, false);

    assertTrue(result.isClean());
    assertFalse(result.waived());
    String log = result.formatInstallLog();
    assertTrue(log.contains(PSLegacyDefinitionXmlInstallGate.INSTALL_LOG_HEADER), log);
    assertTrue(log.contains("CLEAN"), log);
    assertFalse(log.contains("WARN"), log);
  }

  @Test
  void legacyPresent_warnsFailOpen_namesShim4OptIn() throws Exception {
    Path root = seedOneOfEachKind(tempDir.resolve("install"));

    // Warn, not fail-closed: legacy presence is a verdict, never an exception.
    PSLegacyDefinitionXmlInstallGate.GateResult result =
        PSLegacyDefinitionXmlInstallGate.check(root, false);

    assertFalse(result.isClean());
    assertFalse(result.waived());
    String log = result.formatInstallLog();
    assertTrue(log.contains("WARN"), log);
    assertTrue(
        log.contains(PSLegacyDefinitionXmlApplyMigration.class.getSimpleName()), log);
    assertTrue(log.contains(PSLegacyDefinitionXmlApplyMigration.OPT_IN_FLAG), log);
    assertTrue(log.contains(PSLegacyDefinitionXmlDetector.UPGRADE_DOC_ID), log);
    assertTrue(log.contains("customWidget.xml"), log);
    assertTrue(log.contains("customPage.xml"), log);
    assertTrue(log.contains("customGadget.xml"), log);
    assertTrue(log.contains("Widget=1 Page=1 Gadget=1"), log);
    // No waiver passed: the log says so and points at the flag.
    assertTrue(log.contains(PSLegacyDefinitionXmlInstallGate.WAIVER_FLAG), log);
    assertTrue(log.contains("No waiver passed"), log);
  }

  @Test
  void waiverFlag_recordedInInstallLog_stillWarns() throws Exception {
    Path root = seedOneOfEachKind(tempDir.resolve("install"));

    PSLegacyDefinitionXmlInstallGate.GateResult result =
        PSLegacyDefinitionXmlInstallGate.check(root, true);

    assertFalse(result.isClean());
    assertTrue(result.waived());
    String log = result.formatInstallLog();
    assertTrue(log.contains("WARN"), log);
    assertTrue(log.contains("Operator waiver recorded"), log);
    assertTrue(log.contains(PSLegacyDefinitionXmlInstallGate.WAIVER_FLAG), log);
  }

  @Test
  void parseWaiver_flagForm() {
    assertTrue(
        PSLegacyDefinitionXmlInstallGate.parseWaiver(
            new String[] {PSLegacyDefinitionXmlInstallGate.WAIVER_FLAG, "/opt/install"}));
    assertTrue(
        PSLegacyDefinitionXmlInstallGate.parseWaiver(
            new String[] {"/opt/install", PSLegacyDefinitionXmlInstallGate.WAIVER_FLAG}));
    assertFalse(PSLegacyDefinitionXmlInstallGate.parseWaiver(new String[] {"/opt/install"}));
    assertFalse(PSLegacyDefinitionXmlInstallGate.parseWaiver(new String[0]));
    assertFalse(PSLegacyDefinitionXmlInstallGate.parseWaiver(null));
  }

  @Test
  void parseWaiver_sysPropForm() {
    System.setProperty(PSLegacyDefinitionXmlInstallGate.WAIVER_SYS_PROP, "true");
    assertTrue(PSLegacyDefinitionXmlInstallGate.parseWaiver(new String[] {"/opt/install"}));

    System.setProperty(PSLegacyDefinitionXmlInstallGate.WAIVER_SYS_PROP, "TRUE");
    assertTrue(PSLegacyDefinitionXmlInstallGate.parseWaiver(new String[0]));

    System.setProperty(PSLegacyDefinitionXmlInstallGate.WAIVER_SYS_PROP, "false");
    assertFalse(PSLegacyDefinitionXmlInstallGate.parseWaiver(new String[] {"/opt/install"}));
  }

  @Test
  void parseInstallRootToken_skipsFlags() {
    assertEquals(
        "/opt/install",
        PSLegacyDefinitionXmlInstallGate.parseInstallRootToken(
            new String[] {PSLegacyDefinitionXmlInstallGate.WAIVER_FLAG, "/opt/install"}));
    assertEquals(
        "/opt/install",
        PSLegacyDefinitionXmlInstallGate.parseInstallRootToken(new String[] {"/opt/install"}));
    assertEquals(
        null,
        PSLegacyDefinitionXmlInstallGate.parseInstallRootToken(
            new String[] {PSLegacyDefinitionXmlInstallGate.WAIVER_FLAG}));
    assertEquals(null, PSLegacyDefinitionXmlInstallGate.parseInstallRootToken(null));
  }

  @Test
  void parseOperands_orderedNonFlagTokens() {
    List<String> operands =
        PSLegacyDefinitionXmlInstallGate.parseOperands(
            new String[] {
              PSLegacyDefinitionXmlInstallGate.WAIVER_FLAG, "/opt/install", "--other", "extra"
            });
    assertEquals(List.of("/opt/install", "extra"), operands);
    assertTrue(PSLegacyDefinitionXmlInstallGate.parseOperands(null).isEmpty());
  }

  @Test
  void waiverLabel_stableTokens() {
    assertEquals("waived", PSLegacyDefinitionXmlInstallGate.waiverLabel(true));
    assertEquals("not-waived", PSLegacyDefinitionXmlInstallGate.waiverLabel(false));
  }

  @Test
  void malformedXml_warnsFailOpen() throws Exception {
    Path root = tempDir.resolve("install");
    Path widgets = root.resolve("rxconfig").resolve("Widgets");
    Files.createDirectories(widgets);
    Files.writeString(widgets.resolve("broken.xml"), MALFORMED_XML, StandardCharsets.UTF_8);

    PSLegacyDefinitionXmlInstallGate.GateResult result =
        PSLegacyDefinitionXmlInstallGate.check(root, false);

    assertFalse(result.isClean());
    assertTrue(result.formatInstallLog().contains("WARN"));
    assertTrue(result.formatInstallLog().contains("broken.xml"));
  }

  @Test
  void unusableRoot_throwsForCallerToMapToExit2() {
    Path missing = tempDir.resolve("does-not-exist");

    assertThrows(
        IllegalArgumentException.class,
        () -> PSLegacyDefinitionXmlInstallGate.check(missing, false));
    assertThrows(
        IllegalArgumentException.class,
        () -> PSLegacyDefinitionXmlInstallGate.check(null, false));
  }

  @Test
  void recordInInstallLog_createsParents_appendsWaiverBlock() throws Exception {
    Path root = seedOneOfEachKind(tempDir.resolve("install"));
    PSLegacyDefinitionXmlInstallGate.GateResult result =
        PSLegacyDefinitionXmlInstallGate.check(root, true);
    Path log = tempDir.resolve("logs").resolve("nested").resolve("install.log");

    Path returned = PSLegacyDefinitionXmlInstallGate.recordInInstallLog(log, result);

    assertEquals(log, returned);
    String content = Files.readString(log);
    assertTrue(
        content.contains(PSLegacyDefinitionXmlInstallGate.INSTALL_LOG_HEADER), content);
    assertTrue(content.contains("WARN"), content);
    assertTrue(content.contains("Operator waiver recorded"), content);
    assertTrue(content.contains(PSLegacyDefinitionXmlInstallGate.WAIVER_FLAG), content);
  }

  @Test
  void recordInInstallLog_appendsWithoutClobbering() throws Exception {
    Path root = seedOneOfEachKind(tempDir.resolve("install"));
    Path log = tempDir.resolve("install.log");
    Files.writeString(log, "prior installer line" + System.lineSeparator());

    PSLegacyDefinitionXmlInstallGate.recordInInstallLog(
        log, PSLegacyDefinitionXmlInstallGate.check(root, false));

    String content = Files.readString(log);
    assertTrue(content.contains("prior installer line"), content);
    assertTrue(
        content.contains(PSLegacyDefinitionXmlInstallGate.INSTALL_LOG_HEADER), content);
    assertTrue(content.contains("No waiver passed"), content);
  }

  @Test
  void recordInInstallLog_rejectsNulls() throws Exception {
    Path root = tempDir.resolve("install");
    Files.createDirectories(root);
    PSLegacyDefinitionXmlInstallGate.GateResult result =
        PSLegacyDefinitionXmlInstallGate.check(root, false);

    assertThrows(
        NullPointerException.class,
        () -> PSLegacyDefinitionXmlInstallGate.recordInInstallLog(null, result));
    assertThrows(
        NullPointerException.class,
        () ->
            PSLegacyDefinitionXmlInstallGate.recordInInstallLog(
                tempDir.resolve("install.log"), null));
  }

  @Test
  void recordInInstallLog_nonUtf8ExistingLog_appendsWithoutDecoding() throws Exception {
    Path root = seedOneOfEachKind(tempDir.resolve("install"));
    Path log = tempDir.resolve("install.log");
    byte[] legacyBytes = "Ancienne entr\u00e9e accents \u00e9\u00e8\u00ea\n".getBytes("Windows-1252");
    Files.write(log, legacyBytes);

    PSLegacyDefinitionXmlInstallGate.recordInInstallLog(
        log, PSLegacyDefinitionXmlInstallGate.check(root, false));

    byte[] content = Files.readAllBytes(log);
    assertTrue(
        content.length > legacyBytes.length, "verdict block must be appended, not replace");
    byte[] preserved = new byte[legacyBytes.length];
    System.arraycopy(content, 0, preserved, 0, legacyBytes.length);
    assertEquals(
        new String(legacyBytes, "Windows-1252"),
        new String(preserved, "Windows-1252"),
        "pre-existing non-UTF-8 bytes must survive byte-identical");
    assertTrue(
        new String(content, java.nio.charset.StandardCharsets.UTF_8)
            .contains(PSLegacyDefinitionXmlInstallGate.INSTALL_LOG_HEADER),
        "verdict block must be present after the legacy bytes");
  }

  private static Path seedOneOfEachKind(Path root) throws Exception {
    Path widgets = root.resolve("rxconfig").resolve("Widgets");
    Path pages = root.resolve("rxconfig").resolve("Pages");
    Path gadgets = root.resolve("rxconfig").resolve("Gadgets");
    Files.createDirectories(widgets);
    Files.createDirectories(pages);
    Files.createDirectories(gadgets);
    Files.writeString(widgets.resolve("customWidget.xml"), WIDGET_XML, StandardCharsets.UTF_8);
    Files.writeString(pages.resolve("customPage.xml"), PAGE_XML, StandardCharsets.UTF_8);
    Files.writeString(gadgets.resolve("customGadget.xml"), GADGET_XML, StandardCharsets.UTF_8);
    return root;
  }
}
