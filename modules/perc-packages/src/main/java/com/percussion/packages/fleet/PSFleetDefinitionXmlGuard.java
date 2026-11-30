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

import com.percussion.packages.inventory.PSDefinitionXmlShipPathInventory;
import com.percussion.packages.manifest.PSComponentPackageManifest;
import com.percussion.packages.widgetxml.PSWidgetDefinitionXmlInventory;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.stream.Stream;

/**
 * Fleet-wide definition-XML guard: combined M1 recount over Widget + Page + Gadget definition XML
 * (issue #7452 / parent #2626).
 *
 * <p>The per-kind G4 inventory gates ({@code PSWidgetDefinitionXmlInventory}, {@code
 * PSPageDefinitionXmlInventory}, {@code PSGadgetDefinitionXmlInventory}) each assert zero
 * non-waived XML of one kind. This guard composes all three into one build-gate recount and adds
 * the audited modern-manifest floor ({@value #AUDITED_MANIFEST_FLOOR} {@code pages/} + {@code
 * widgets/} {@code component-package.json} files, same scope as the #7388 fleet slot sweep), so
 * the gate cannot pass vacuously if the product {@code Packages} tree shrinks: a smaller fleet
 * means manifests were deleted, and the build must say so explicitly.
 *
 * <p>The {@code perc.nav/slots/component-package.json} slots manifest is outside the
 * pages/widgets scope and is not counted toward the floor (it belongs to the slotDef retirement
 * track, #7389).
 *
 * <p>Cross-platform: all traversal uses {@link Path} / {@link Files} — no hardcoded filesystem
 * separators.
 */
public final class PSFleetDefinitionXmlGuard {

  /**
   * Audited floor of modern {@code pages/} + {@code widgets/} manifests under the product {@code
   * Packages} tree (2026-11-28: 77 manifests; the fleet only grows by conversion). Do not lower
   * without an ADR / residual issue.
   */
  public static final long AUDITED_MANIFEST_FLOOR = 77L;

  static final String PAGES_DIR_NAME = "pages";

  static final String WIDGETS_DIR_NAME = "widgets";

  private PSFleetDefinitionXmlGuard() {
    // utility
  }

  /**
   * One non-waived definition XML file found under the fleet.
   *
   * @param kind Widget, Page, or Gadget
   * @param packageDirName immediate child name under the Packages root (e.g. {@code
   *     perc.baseWidgets})
   * @param xmlPath absolute normalized path to the {@code .xml} file
   */
  public record KindFinding(String kind, String packageDirName, Path xmlPath) {}

  /**
   * Combined fleet guard result.
   *
   * @param packagesRoot scanned root (never null)
   * @param manifestCount {@code pages/} + {@code widgets/} {@code component-package.json} files
   *     found
   * @param findings non-waived Widget/Page/Gadget definition XML findings, sorted by kind then
   *     package (never null)
   */
  public record Report(Path packagesRoot, long manifestCount, List<KindFinding> findings) {

    /**
     * @return true when no non-waived definition XML of any kind is present
     */
    public boolean isClean() {
      return findings.isEmpty();
    }

    /**
     * @return true when the fleet still holds at least the audited manifest count
     */
    public boolean meetsManifestFloor() {
      return manifestCount >= AUDITED_MANIFEST_FLOOR;
    }

    /**
     * @return true when the build gate passes (zero XML and the fleet intact)
     */
    public boolean isGateClean() {
      return isClean() && meetsManifestFloor();
    }

    /**
     * Multi-line operator summary: totals plus one row per non-waived finding.
     *
     * @return summary text (never null)
     */
    public String summarize() {
      StringBuilder sb = new StringBuilder();
      sb.append("fleet definition-XML guard over ").append(packagesRoot).append(": ");
      sb.append(manifestCount).append(" pages/widgets manifests (floor ");
      sb.append(AUDITED_MANIFEST_FLOOR).append("), ");
      sb.append(findings.size()).append(" non-waived Widget/Page/Gadget definition XML");
      for (KindFinding finding : findings) {
        sb.append(System.lineSeparator())
            .append("  ")
            .append(finding.kind())
            .append(" ")
            .append(finding.packageDirName())
            .append(" -> ")
            .append(finding.xmlPath());
      }
      return sb.toString();
    }
  }

  /**
   * Scan a {@code Packages} root for non-waived Widget/Page/Gadget definition XML and count the
   * modern {@code pages/} + {@code widgets/} manifests.
   *
   * @param packagesRoot non-null directory of package roots (e.g. {@code
   *     modules/perc-packages/src/main/resources/Packages})
   * @return combined guard report; never null
   * @throws IOException on I/O failure
   * @throws IllegalArgumentException if packagesRoot is null or not a directory
   */
  public static Report scan(Path packagesRoot) throws IOException {
    Objects.requireNonNull(packagesRoot, "packagesRoot");
    if (!Files.isDirectory(packagesRoot)) {
      throw new IllegalArgumentException("Packages root is not a directory: " + packagesRoot);
    }

    List<KindFinding> findings = new ArrayList<>();
    for (PSWidgetDefinitionXmlInventory.Finding finding :
        PSWidgetDefinitionXmlInventory.scan(packagesRoot).nonWaived()) {
      findings.add(new KindFinding("Widget", finding.packageDirName(), finding.xmlPath()));
    }
    for (PSDefinitionXmlShipPathInventory.Finding finding :
        PSDefinitionXmlShipPathInventory.scanPagesAndGadgets(packagesRoot).nonWaived()) {
      findings.add(
          new KindFinding(
              finding.kind().label(), finding.packageDirName(), finding.xmlPath()));
    }

    findings.sort(
        Comparator.comparing(KindFinding::kind)
            .thenComparing(f -> f.packageDirName().toLowerCase(Locale.ROOT))
            .thenComparing(f -> f.xmlPath().getFileName().toString().toLowerCase(Locale.ROOT)));

    return new Report(
        packagesRoot,
        countPagesAndWidgetsManifests(packagesRoot),
        Collections.unmodifiableList(findings));
  }

  /**
   * Fail-fast assertion used by Surefire / CI: no non-waived definition XML of any kind may be
   * present, and the fleet must still hold the audited manifest count.
   *
   * @param packagesRoot Packages tree root
   * @throws IOException on I/O failure
   * @throws IllegalStateException when the gate fails (message is the report summary)
   */
  public static void assertFleetClean(Path packagesRoot) throws IOException {
    Report report = scan(packagesRoot);
    if (report.isGateClean()) {
      return;
    }
    throw new IllegalStateException("M1 fleet definition-XML guard (#7452): " + report.summarize());
  }

  /**
   * Count {@code component-package.json} files whose kind directory is {@code pages/} or {@code
   * widgets/} (same scope as the #7388 fleet slot sweep floor).
   *
   * @param packagesRoot Packages tree root
   * @return manifest count
   * @throws IOException on traversal failure
   */
  static long countPagesAndWidgetsManifests(Path packagesRoot) throws IOException {
    try (Stream<Path> stream = Files.walk(packagesRoot)) {
      return stream
          .filter(Files::isRegularFile)
          .filter(
              p ->
                  p.getFileName()
                      .toString()
                      .equals(PSComponentPackageManifest.DEFAULT_MANIFEST_FILE_NAME))
          .filter(PSFleetDefinitionXmlGuard::isPagesOrWidgetsManifest)
          .count();
    }
  }

  private static boolean isPagesOrWidgetsManifest(Path manifestPath) {
    Path stemDir = manifestPath.getParent();
    if (stemDir == null) {
      return false;
    }
    Path kindDir = stemDir.getParent();
    if (kindDir == null || kindDir.getFileName() == null) {
      return false;
    }
    String kind = kindDir.getFileName().toString();
    return PAGES_DIR_NAME.equals(kind) || WIDGETS_DIR_NAME.equals(kind);
  }

  /**
   * CLI entry for local / operator use (non-zero exit when the gate fails).
   *
   * <p>Usage: {@code PSFleetDefinitionXmlGuard <packagesRoot>}
   *
   * @param args first arg = packages root path
   * @throws IOException on traversal failure
   */
  public static void main(String[] args) throws IOException {
    if (args == null || args.length < 1 || args[0] == null || args[0].isBlank()) {
      System.err.println("Usage: PSFleetDefinitionXmlGuard <packagesRoot>");
      System.err.println("  packagesRoot e.g. modules/perc-packages/src/main/resources/Packages");
      System.exit(2);
      return;
    }
    Path root = Path.of(args[0]).toAbsolutePath().normalize();
    Report report = scan(root);
    System.out.println(report.summarize());
    if (!report.isGateClean()) {
      System.exit(1);
    }
  }
}
