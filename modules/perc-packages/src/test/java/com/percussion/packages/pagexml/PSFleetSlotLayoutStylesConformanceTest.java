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

package com.percussion.packages.pagexml;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;

/**
 * Fleet-wide slot {@code slot_layout} / {@code slot_styles} conformance sweep over every real
 * package manifest (issue #7388 / parent #2626, mass-conversion gate for #7307).
 *
 * <p>Walks the real product {@code Packages} tree (not fixtures) through {@code
 * PSFleetSlotLayoutStylesConformance} and enforces the next-b contract on every {@code pages/} +
 * {@code widgets/} manifest: no unreadable/invalid manifests, no unknown {@code slot_layout}
 * keys, no non-scalar {@code slot_styles} values. Empty layout / styles maps are informational
 * only (a slot that lost its layout in the region mapping is surfaced, not failed).
 *
 * <p>The November 2026 audit fixed seven slots whose {@code layout} maps carried raw
 * widget-pref residue ({@code layout}, {@code maxlength}) copied verbatim by the Widget XML
 * converter: those prefs stay declared in each manifest's {@code userPreferences} (consumed
 * through widget item properties), so the slot-map copies were removed in place. A conversion
 * that adds, removes, or renames a slot or a layout/styles key fails this test until an operator
 * verifies the change and updates the audited floors — that review is the gate.
 *
 * <p>Cross-platform: all path construction uses {@link Path#resolve(String)} / {@link Files} — no
 * hardcoded filesystem separators.
 */
class PSFleetSlotLayoutStylesConformanceTest {

  @Test
  void fleet_hasNoHardSlotDefects() throws IOException {
    PSFleetSlotLayoutStylesConformance.Report report = scanFleet();
    assertFalse(
        report.hasHardDefects(),
        () -> "fleet hard slot layout/styles defects (fix manifests in place): "
            + System.lineSeparator()
            + report.summarize());
    assertTrue(
        report.getManifestErrorFindings().isEmpty(),
        () -> "unreadable/invalid fleet manifests: " + report.summarize());
    assertTrue(
        report.getUnknownLayoutKeyFindings().isEmpty(),
        () -> "unknown fleet slot_layout keys: " + report.summarize());
    assertTrue(
        report.getNonScalarStyleFindings().isEmpty(),
        () -> "non-scalar fleet slot_styles values: " + report.summarize());
  }

  @Test
  void fleet_coversAllPagesAndWidgetsManifests() throws IOException {
    PSFleetSlotLayoutStylesConformance.Report report = scanFleet();
    assertFalse(
        report.getFindings().isEmpty(), "fleet sweep must discover at least one manifest");
    for (PSFleetSlotLayoutStylesConformance.SlotFinding finding : report.getFindings()) {
      String kind = finding.getKindDirName();
      assertTrue(
          "pages".equals(kind) || "widgets".equals(kind),
          () -> "sweep scope is pages/ + widgets/ only: " + finding.getDisplayKey());
    }
    // Audited floors (2026-11-28): 77 manifests, 105 slots. The fleet only grows by
    // conversion; a smaller count means manifests or slots were deleted — say so explicitly.
    assertTrue(
        report.getManifestCount() >= 77,
        () -> "fleet shrank below the audited 77 manifests: " + report.summarize());
    assertTrue(
        report.getSlotCount() >= 105,
        () -> "fleet shrank below the audited 105 slots: " + report.summarize());
  }

  private static PSFleetSlotLayoutStylesConformance.Report scanFleet() throws IOException {
    Path packagesRoot = locatePackagesRoot();
    assertNotNull(packagesRoot, "Packages tree must be visible under perc-packages Surefire");
    return PSFleetSlotLayoutStylesConformance.scan(packagesRoot);
  }

  private static Path locatePackagesRoot() {
    Path candidate = Path.of("src", "main", "resources", "Packages");
    if (Files.isDirectory(candidate)) {
      return candidate.toAbsolutePath().normalize();
    }
    Path cwd = Path.of(System.getProperty("user.dir", ".")).toAbsolutePath().normalize();
    Path alt =
        cwd.resolve("src").resolve("main").resolve("resources").resolve("Packages");
    return Files.isDirectory(alt) ? alt : null;
  }
}
