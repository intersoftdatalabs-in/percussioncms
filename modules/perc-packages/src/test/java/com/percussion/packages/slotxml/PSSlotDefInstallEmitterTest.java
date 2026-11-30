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

package com.percussion.packages.slotxml;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.packages.manifest.PSComponentPackageManifest;
import com.percussion.packages.manifest.PSComponentPackageManifestIo;
import com.percussion.packages.manifest.PSComponentPackageManifestValidator;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Properties;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Install-XML bridge proof for manifest-authored nav slots (issue #7389 / parent #2626).
 *
 * <p>{@code perc.nav} is the last product package carrying legacy slot definition files. Its four
 * {@code *.slotDef} sources retired to {@code slots/component-package.json}; this test proves
 * against the real product package directory (not synthetic fixtures):
 *
 * <ol>
 *   <li>emitted {@code *.slotDef} match the retired sources byte-for-byte (golden copies under
 *       {@code src/test/resources/slotxml/expected/}),
 *   <li>materialization covers every {@code *.slotDef} key in the untouched {@code
 *       perc.nav.mapping.properties},
 *   <li>committed legacy {@code *.slotDef} still wins when present (dual-authoring guard),
 *   <li>missing install-identity fields fail closed, and
 *   <li>zero {@code *.slotDef} remain under the product {@code Packages/} ship tree.
 * </ol>
 *
 * <p>Cross-platform: all path construction uses {@link Path#resolve(String)} / {@link Files} — no
 * hardcoded filesystem separators.
 */
class PSSlotDefInstallEmitterTest {

  /** Product package carrying the manifest-authored nav slots. */
  static final String NAV_PACKAGE_DIR = "perc.nav";

  /** Retired legacy slot stems, in manifest order. */
  static final List<String> NAV_SLOT_NAMES =
      List.of("perc.nav.slot", "perc.nav.image", "perc.nav.landingPage", "perc.nav.subMenu");

  @TempDir Path tempDir;

  @Test
  void emittedSlotDefs_matchRetiredSources_byteForByte() throws Exception {
    Path navDir = locateNavPackageDir();
    assertNotNull(navDir, "perc.nav must be visible under perc-packages Surefire");

    PSComponentPackageManifest manifest = readNavManifest(navDir);
    assertEquals(
        NAV_SLOT_NAMES,
        manifest.getSlots().stream()
            .map(PSComponentPackageManifest.SlotRef::getName)
            .toList(),
        "Manifest must carry exactly the four retired nav slots");

    for (PSComponentPackageManifest.SlotRef slot : manifest.getSlots()) {
      String emitted = PSSlotDefInstallEmitter.emitSlotDefXml(slot);
      String expected = readExpected(slot.getName() + ".slotDef");
      assertEquals(
          normalizeLineEndings(expected),
          normalizeLineEndings(emitted),
          "Byte parity for retired install file " + slot.getName() + ".slotDef");
    }
  }

  @Test
  void materialize_coversEveryMappingKey() throws Exception {
    Path navDir = locateNavPackageDir();
    assertNotNull(navDir, "perc.nav must be visible under perc-packages Surefire");

    Path staging = tempDir.resolve(NAV_PACKAGE_DIR);
    copyTree(navDir, staging);

    // The retired sources are gone; the emitter must bring all four back on staging.
    assertFalse(PSSlotDefInstallEmitter.hasCommittedSlotDef(staging));
    assertTrue(PSSlotDefInstallEmitter.hasModernSlotSources(staging));
    assertEquals(4, PSSlotDefInstallEmitter.materializeInstallSlotDefs(staging));

    Properties mapping = new Properties();
    try (InputStream in =
        Files.newInputStream(staging.resolve(NAV_PACKAGE_DIR + ".mapping.properties"))) {
      mapping.load(in);
    }
    List<String> slotKeys =
        mapping.stringPropertyNames().stream()
            .filter(k -> k.endsWith(PSSlotDefInstallEmitter.SLOT_DEF_SUFFIX))
            .sorted()
            .toList();
    assertEquals(
        NAV_SLOT_NAMES.stream().map(n -> n + ".slotDef").sorted().toList(),
        slotKeys,
        "Mapping must still reference exactly the four nav slotDef files (mapping untouched)");
    for (String key : slotKeys) {
      assertTrue(
          Files.isRegularFile(staging.resolve(key)),
          "Materialized install file missing for mapping key " + key);
    }

    // Second run is idempotent in count; legacy guard engages once files exist.
    assertEquals(0, PSSlotDefInstallEmitter.materializeInstallSlotDefs(staging));
  }

  @Test
  void legacyCommittedSlotDef_winsOverManifest() throws Exception {
    Path navDir = locateNavPackageDir();
    assertNotNull(navDir, "perc.nav must be visible under perc-packages Surefire");

    Path staging = tempDir.resolve("legacy-" + NAV_PACKAGE_DIR);
    copyTree(navDir, staging);
    Path legacy = staging.resolve("perc.nav.slot.slotDef");
    Files.writeString(legacy, "legacy wins", StandardCharsets.UTF_8);

    assertTrue(PSSlotDefInstallEmitter.hasCommittedSlotDef(staging));
    assertEquals(0, PSSlotDefInstallEmitter.materializeInstallSlotDefs(staging));
    assertEquals("legacy wins", Files.readString(legacy, StandardCharsets.UTF_8));
  }

  @Test
  void emit_missingInstallIdentity_failsClosed() {
    PSComponentPackageManifest.SlotRef slot = new PSComponentPackageManifest.SlotRef();
    slot.setName("perc.nav.slot");
    assertThrows(
        PSSlotDefException.class,
        () -> PSSlotDefInstallEmitter.emitSlotDefXml(slot),
        "Slots without guid/finder/relationship must not emit guessed install XML");

    PSComponentPackageManifest.SlotRef unnamed = new PSComponentPackageManifest.SlotRef();
    assertThrows(
        PSSlotDefException.class,
        () -> PSSlotDefInstallEmitter.slotFileName(unnamed),
        "Slots without a name must not produce a file name");
  }

  @Test
  void validator_rejectsNonPositiveAssociationIds() {
    PSComponentPackageManifest manifest = new PSComponentPackageManifest();
    manifest.setSchemaVersion("1.0");
    manifest.setId("slots");
    manifest.setName("slots");
    manifest.setVersion("8.2.0");
    PSComponentPackageManifest.SlotRef slot = new PSComponentPackageManifest.SlotRef();
    slot.setName("perc.nav.slot");
    PSComponentPackageManifest.SlotAssociation assoc =
        new PSComponentPackageManifest.SlotAssociation();
    assoc.setSlotId(0);
    assoc.setTemplateId(504);
    assoc.setContentTypeId(310);
    slot.setAssociations(new ArrayList<>(List.of(assoc)));
    manifest.setSlots(new ArrayList<>(List.of(slot)));

    List<String> errors = PSComponentPackageManifestValidator.validateCollecting(manifest);
    assertTrue(
        errors.stream().anyMatch(e -> e.contains("slotId")),
        "Non-positive association wire IDs must fail validation: " + errors);
  }

  @Test
  void zeroLegacySlotDef_underProductPackagesTree() throws IOException {
    Path packages = locatePackagesRoot();
    assertNotNull(packages, "Product Packages tree must be visible under perc-packages Surefire");
    List<String> legacy = new ArrayList<>();
    try (Stream<Path> walk = Files.walk(packages)) {
      walk.filter(Files::isRegularFile)
          .filter(p -> p.getFileName().toString().endsWith(".slotDef"))
          .map(p -> packages.relativize(p).toString())
          .forEach(legacy::add);
    }
    assertTrue(
        legacy.isEmpty(),
        "Zero *.slotDef under Packages/ (acceptance #7389), found: " + legacy);
  }

  private static PSComponentPackageManifest readNavManifest(Path navDir) throws Exception {
    Path manifest =
        navDir.resolve(PSSlotDefInstallEmitter.SLOTS_DIR_NAME)
            .resolve(PSSlotDefInstallEmitter.MANIFEST_FILE_NAME);
    assertTrue(Files.isRegularFile(manifest), "Nav slot manifest missing: " + manifest);
    PSComponentPackageManifest parsed = PSComponentPackageManifestIo.read(manifest);
    PSComponentPackageManifestValidator.validate(parsed);
    return parsed;
  }

  private static String readExpected(String fileName) throws IOException {
    Path expected = Path.of("src", "test", "resources", "slotxml", "expected", fileName);
    assertTrue(Files.isRegularFile(expected), "Golden copy missing: " + expected);
    return Files.readString(expected, StandardCharsets.UTF_8);
  }

  /**
   * Ship files are LF-only ({@code *.slotDef text eol=lf} in {@code .gitattributes}), but a
   * Windows checkout may still hand this test CRLF bytes — normalize before comparing so the
   * parity assertion is cross-platform (AGENTS.md line-ending rule).
   */
  private static String normalizeLineEndings(String value) {
    return value.replace("\r\n", "\n");
  }

  private static Path locateNavPackageDir() {
    Path candidate = Path.of("src", "main", "resources", "Packages", NAV_PACKAGE_DIR);
    if (Files.isDirectory(candidate)) {
      return candidate.toAbsolutePath().normalize();
    }
    return null;
  }

  private static Path locatePackagesRoot() {
    Path candidate = Path.of("src", "main", "resources", "Packages");
    if (Files.isDirectory(candidate)) {
      return candidate.toAbsolutePath().normalize();
    }
    return null;
  }

  private static void copyTree(Path source, Path target) throws IOException {
    try (Stream<Path> walk = Files.walk(source)) {
      for (Path from : walk.toList()) {
        Path to = target.resolve(source.relativize(from).toString());
        if (Files.isDirectory(from)) {
          Files.createDirectories(to);
        } else {
          Files.createDirectories(to.getParent());
          Files.copy(from, to);
        }
      }
    }
  }
}
