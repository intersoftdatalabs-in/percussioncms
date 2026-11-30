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

package com.percussion.packages.fleet;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.packages.gadgetxml.PSGadgetDefinitionXmlInventory;
import com.percussion.packages.pagexml.PSPageDefinitionXmlInventory;
import com.percussion.packages.widgetxml.PSWidgetDefinitionXmlInventory;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * M1 fleet definition-XML build gate: combined Widget/Page/Gadget recount plus the audited
 * modern-manifest floor (issue #7452 / parent #2626).
 *
 * <p>Cross-platform: all path construction uses {@link Path#resolve(String)} / {@link Files}.
 */
class PSFleetDefinitionXmlGuardTest {

  @TempDir Path tempDir;

  @Test
  void waiverSets_stayEmptyAcrossAllThreeKinds() {
    assertEquals(Set.of(), PSWidgetDefinitionXmlInventory.WAIVED_PACKAGE_DIRS);
    assertEquals(Set.of(), PSPageDefinitionXmlInventory.WAIVED_PACKAGE_DIRS);
    assertEquals(Set.of(), PSGadgetDefinitionXmlInventory.WAIVED_PACKAGE_DIRS);
  }

  @Test
  void productPackagesTree_fleetGuardIsGateClean() throws Exception {
    Path packagesRoot = locatePackagesRoot();
    assertNotNull(
        packagesRoot,
        "Packages root must be visible when running module Surefire from perc-packages "
            + "(src/main/resources/Packages)");

    PSFleetDefinitionXmlGuard.Report report = PSFleetDefinitionXmlGuard.scan(packagesRoot);
    assertTrue(
        report.isClean(),
        () -> "M1: fleet definition XML must not reappear under product Packages: "
            + report.summarize());
    assertTrue(
        report.meetsManifestFloor(),
        () -> "M1: fleet shrank below the audited manifest floor: " + report.summarize());
    assertTrue(report.isGateClean());
    assertEquals(0, report.findings().size());

    // Fail-fast helper used by Surefire / CI must also pass on the live tree.
    PSFleetDefinitionXmlGuard.assertFleetClean(packagesRoot);
  }

  @Test
  void productPackagesTree_countsAuditedManifestFloor() throws Exception {
    Path packagesRoot = locatePackagesRoot();
    assertNotNull(packagesRoot, "Packages tree must be visible under perc-packages Surefire");
    assertTrue(
        PSFleetDefinitionXmlGuard.countPagesAndWidgetsManifests(packagesRoot)
            >= PSFleetDefinitionXmlGuard.AUDITED_MANIFEST_FLOOR);
  }

  @Test
  void tempTree_newWidgetXml_failsGuard() throws Exception {
    Path packages = modernOnlyTempPackages();
    Path widgets =
        packages
            .resolve("perc.baseWidgets")
            .resolve("sys__UserDependency--rxconfig")
            .resolve("Widgets");
    Files.createDirectories(widgets);
    Files.writeString(
        widgets.resolve("percSimpleText.xml"), "<Widget id=\"percSimpleText\"/>",
        StandardCharsets.UTF_8);

    PSFleetDefinitionXmlGuard.Report report = PSFleetDefinitionXmlGuard.scan(packages);
    assertFalse(report.isClean());
    assertFalse(report.isGateClean());
    assertEquals(1, report.findings().size());
    assertEquals("Widget", report.findings().get(0).kind());
    assertEquals("perc.baseWidgets", report.findings().get(0).packageDirName());

    IllegalStateException err =
        assertThrows(
            IllegalStateException.class,
            () -> PSFleetDefinitionXmlGuard.assertFleetClean(packages));
    assertTrue(err.getMessage().contains("percSimpleText.xml"));
    assertTrue(err.getMessage().contains("Widget"));
  }

  @Test
  void tempTree_newPageXml_failsGuard() throws Exception {
    Path packages = modernOnlyTempPackages();
    Path pages =
        packages
            .resolve("perc.baseTemplates")
            .resolve("sys__UserDependency--rxconfig")
            .resolve("Pages");
    Files.createDirectories(pages);
    Files.writeString(
        pages.resolve("percHome.xml"), "<Page id=\"percHome\"/>", StandardCharsets.UTF_8);

    PSFleetDefinitionXmlGuard.Report report = PSFleetDefinitionXmlGuard.scan(packages);
    assertFalse(report.isClean());
    assertEquals(1, report.findings().size());
    assertEquals("Page", report.findings().get(0).kind());
    assertEquals("perc.baseTemplates", report.findings().get(0).packageDirName());

    assertThrows(
        IllegalStateException.class, () -> PSFleetDefinitionXmlGuard.assertFleetClean(packages));
  }

  @Test
  void tempTree_newGadgetXml_failsGuard() throws Exception {
    Path packages = modernOnlyTempPackages();
    Path gadgets =
        packages
            .resolve("perc.baseWidgets")
            .resolve("sys__UserDependency--rxconfig")
            .resolve("Gadgets");
    Files.createDirectories(gadgets);
    Files.writeString(
        gadgets.resolve("percWeather.xml"), "<Gadget id=\"percWeather\"/>",
        StandardCharsets.UTF_8);

    PSFleetDefinitionXmlGuard.Report report = PSFleetDefinitionXmlGuard.scan(packages);
    assertFalse(report.isClean());
    assertEquals(1, report.findings().size());
    assertEquals("Gadget", report.findings().get(0).kind());

    assertThrows(
        IllegalStateException.class, () -> PSFleetDefinitionXmlGuard.assertFleetClean(packages));
  }

  @Test
  void tempTree_installLayoutPageXml_failsGuard() throws Exception {
    Path packages = modernOnlyTempPackages();
    Path pages = packages.resolve("perc.baseTemplates").resolve("rxconfig").resolve("Pages");
    Files.createDirectories(pages);
    Files.writeString(
        pages.resolve("percHome.xml"), "<Page id=\"percHome\"/>", StandardCharsets.UTF_8);

    PSFleetDefinitionXmlGuard.Report report = PSFleetDefinitionXmlGuard.scan(packages);
    assertFalse(report.isClean());
    assertEquals("Page", report.findings().get(0).kind());
  }

  @Test
  void tempTree_manifestFloor_tripsWhenFleetShrinks() throws Exception {
    // No manifests and no XML: per-kind gates would pass vacuously; the combined guard must not.
    Path packages = tempDir.resolve("Packages");
    Files.createDirectories(packages.resolve("perc.baseWidgets").resolve("widgets"));

    PSFleetDefinitionXmlGuard.Report report = PSFleetDefinitionXmlGuard.scan(packages);
    assertTrue(report.isClean());
    assertFalse(report.meetsManifestFloor());
    assertEquals(0, report.manifestCount());
    assertFalse(report.isGateClean());

    IllegalStateException err =
        assertThrows(
            IllegalStateException.class,
            () -> PSFleetDefinitionXmlGuard.assertFleetClean(packages));
    assertTrue(err.getMessage().contains("floor"));
  }

  @Test
  void tempTree_cleanModernOnlyWithFloorManifests_isGateClean() throws Exception {
    Path packages = modernOnlyTempPackages();
    seedFloorManifests(packages);

    PSFleetDefinitionXmlGuard.Report report = PSFleetDefinitionXmlGuard.scan(packages);
    assertTrue(report.isClean(), () -> report.summarize());
    assertTrue(report.meetsManifestFloor(), () -> report.summarize());
    assertTrue(report.isGateClean());
    PSFleetDefinitionXmlGuard.assertFleetClean(packages);
  }

  @Test
  void scan_rejectsNonDirectoryRoot() {
    Path missing = tempDir.resolve("does-not-exist");
    assertThrows(IllegalArgumentException.class, () -> PSFleetDefinitionXmlGuard.scan(missing));
  }

  /**
   * Minimal temp Packages tree with modern authoring dirs only (no definition XML, no manifests).
   */
  private Path modernOnlyTempPackages() throws Exception {
    Path packages = tempDir.resolve("Packages");
    Files.createDirectories(packages.resolve("perc.baseWidgets").resolve("widgets"));
    Files.createDirectories(packages.resolve("perc.baseTemplates").resolve("pages"));
    return packages;
  }

  /**
   * Seed exactly the audited manifest floor under a temp Packages tree so the floor half of the
   * gate can be exercised without the product tree.
   */
  private static void seedFloorManifests(Path packages) throws Exception {
    for (long i = 0; i < PSFleetDefinitionXmlGuard.AUDITED_MANIFEST_FLOOR; i++) {
      Path stem =
          packages
              .resolve("perc.pkg" + i)
              .resolve(i % 2 == 0 ? "pages" : "widgets")
              .resolve("stem" + i);
      Files.createDirectories(stem);
      // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #7452) — JSON file
      // content, not a filesystem path; written via Files.writeString, joined via Path.resolve.
      String manifestJson = "{\"schemaVersion\":\"1.0\",\"id\":\"stem" + i + "\"}";
      Files.writeString(
          stem.resolve("component-package.json"), manifestJson, StandardCharsets.UTF_8);
    }
  }

  /**
   * Prefer module-cwd relative layout used by standalone {@code mvnw clean install} from {@code
   * modules/perc-packages}.
   */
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
