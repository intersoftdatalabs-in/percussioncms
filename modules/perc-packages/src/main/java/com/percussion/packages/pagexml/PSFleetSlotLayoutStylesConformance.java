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

import com.percussion.packages.manifest.PSComponentPackageManifest;
import com.percussion.packages.manifest.PSComponentPackageManifestIo;
import com.percussion.packages.manifest.PSComponentPackageManifestValidator;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.stream.Stream;

/**
 * Fleet-wide slot {@code slot_layout} / {@code slot_styles} conformance sweep over every real
 * package manifest (issue #7388 / parent #2626).
 *
 * <p>The next-b gate ({@code PSSlotLayoutStylesConformance}) was proven on the pilot
 * {@code percFileContent} slot (#7307). This scanner extends it to every {@code pages/} +
 * {@code widgets/} manifest under the product {@code Packages} tree: it reads and validates each
 * {@code component-package.json}, runs {@code PSSlotLayoutStylesConformance.check} on every slot,
 * and reports hard defects (unreadable manifests, validation errors, unknown layout keys,
 * non-scalar style values) separately from informational findings (empty layout / styles maps,
 * which the gate surfaces but never fails).
 *
 * <p>Raw widget-pref keys ({@code layout}, {@code maxlength}) that the Widget XML converter
 * copied verbatim into slot {@code layout} maps are hard defects, not dispositions: the runtime
 * maps those pref names onto canonical keys ({@code orientation}, {@code maxItems}) via {@code
 * PSWidgetPrefToSlotMapper}, and the prefs themselves stay declared in the manifest's {@code
 * userPreferences} (consumed through widget item properties), so the slot-map copies are residue.
 * Fix them in the manifest in place. A conversion that adds, removes, or renames a slot or a
 * layout/styles key fails the fleet test until an operator verifies the change — that review is
 * the gate.
 *
 * <p>Cross-platform: all traversal uses {@link Path} / {@link Files} — no hardcoded filesystem
 * separators. Display keys join name segments with {@code "/"} for reporting only and are never
 * used for I/O.
 */
public final class PSFleetSlotLayoutStylesConformance {

  /** Manifest directory kinds covered by the sweep. */
  static final String PAGES_DIR_NAME = "pages";

  static final String WIDGETS_DIR_NAME = "widgets";

  private PSFleetSlotLayoutStylesConformance() {
    // utility
  }

  /**
   * Scan every {@code pages/} + {@code widgets/} manifest under a {@code Packages} root.
   *
   * @param packagesRoot non-null directory holding one subdirectory per product package
   * @return sweep report (never null); findings sorted by package, kind, stem, slot for
   *     determinism
   * @throws IOException on traversal failure
   */
  public static Report scan(Path packagesRoot) throws IOException {
    Objects.requireNonNull(packagesRoot, "packagesRoot");
    List<SlotFinding> findings = new ArrayList<>();
    try (Stream<Path> stream = Files.walk(packagesRoot)) {
      List<Path> manifests =
          stream
              .filter(Files::isRegularFile)
              .filter(p -> p.getFileName().toString().equals(
                  PSComponentPackageManifest.DEFAULT_MANIFEST_FILE_NAME))
              .filter(PSFleetSlotLayoutStylesConformance::isPagesOrWidgetsManifest)
              .sorted()
              .toList();
      for (Path manifestPath : manifests) {
        findings.addAll(checkManifest(manifestPath));
      }
    }
    findings.sort(
        Comparator.comparing(SlotFinding::getPackageDirName)
            .thenComparing(SlotFinding::getKindDirName)
            .thenComparing(SlotFinding::getStem)
            .thenComparing(f -> f.getSlotName() == null ? "" : f.getSlotName()));
    return new Report(packagesRoot, findings);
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

  private static List<SlotFinding> checkManifest(Path manifestPath) {
    Path stemDir = manifestPath.getParent();
    Path kindDir = stemDir.getParent();
    String packageDirName = kindDir.getParent().getFileName().toString();
    String kindDirName = kindDir.getFileName().toString();
    String stem = stemDir.getFileName().toString();
    String key = displayKey(packageDirName, kindDirName, stem);

    PSComponentPackageManifest manifest;
    try {
      manifest = PSComponentPackageManifestIo.read(manifestPath);
    } catch (Exception e) {
      return List.of(
          SlotFinding.unreadable(
              packageDirName, kindDirName, stem, key, "unreadable manifest: " + e.getMessage()));
    }
    List<String> validationErrors =
        PSComponentPackageManifestValidator.validateCollecting(manifest);
    List<PSComponentPackageManifest.SlotRef> slots = manifest.getSlots();
    if (slots == null || slots.isEmpty()) {
      return List.of(
          new SlotFinding(
              packageDirName,
              kindDirName,
              stem,
              key,
              null,
              PSSlotLayoutStylesConformance.check(null, null, null),
              new ArrayList<>(validationErrors),
              true));
    }
    List<SlotFinding> perSlot = new ArrayList<>();
    for (PSComponentPackageManifest.SlotRef slot : slots) {
      String slotName = slot == null ? null : slot.getName();
      PSSlotLayoutStylesConformance.Result result =
          PSSlotLayoutStylesConformance.check(
              slotName,
              slot == null ? null : slot.getLayout(),
              slot == null ? null : slot.getStyles());
      perSlot.add(
          new SlotFinding(
              packageDirName,
              kindDirName,
              stem,
              key,
              slotName,
              result,
              new ArrayList<>(validationErrors),
              false));
    }
    return perSlot;
  }

  private static String displayKey(String packageDirName, String kindDirName, String stem) {
    // Reporting only — never used for filesystem I/O (segments are never passed to Path/Files).
    // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #7388,
    // same as #7387/#7273/#5897/#5898/#5910/#5927/#6195/#7272) — "/" joins a display-only
    // report key, not an OS filesystem path.
    return packageDirName + "/" + kindDirName + "/" + stem;
  }

  /** Conformance verdict for one slot of one fleet manifest. */
  public static final class SlotFinding {
    private final String packageDirName;
    private final String kindDirName;
    private final String stem;
    private final String displayKey;
    private final String slotName;
    private final PSSlotLayoutStylesConformance.Result result;
    private final List<String> manifestErrors;
    private final boolean slotless;

    SlotFinding(
        String packageDirName,
        String kindDirName,
        String stem,
        String displayKey,
        String slotName,
        PSSlotLayoutStylesConformance.Result result,
        List<String> manifestErrors,
        boolean slotless) {
      this.packageDirName = packageDirName;
      this.kindDirName = kindDirName;
      this.stem = stem;
      this.displayKey = displayKey;
      this.slotName = slotName;
      this.result = result;
      this.manifestErrors = Collections.unmodifiableList(new ArrayList<>(manifestErrors));
      this.slotless = slotless;
    }

    static SlotFinding unreadable(
        String packageDirName, String kindDirName, String stem, String displayKey, String error) {
      return new SlotFinding(
          packageDirName,
          kindDirName,
          stem,
          displayKey,
          null,
          PSSlotLayoutStylesConformance.check(null, null, null),
          List.of(error),
          true);
    }

    /** Product package directory under {@code Packages} (never null). */
    public String getPackageDirName() {
      return packageDirName;
    }

    /** Manifest kind directory: {@code pages} or {@code widgets} (never null). */
    public String getKindDirName() {
      return kindDirName;
    }

    /** Page/widget stem directory holding the manifest (never null). */
    public String getStem() {
      return stem;
    }

    /** Stable reporting key {@code <package>/<kind>/<stem>} (never null; display only). */
    public String getDisplayKey() {
      return displayKey;
    }

    /** Slot name as authored (null for slotless or unreadable manifests). */
    public String getSlotName() {
      return slotName;
    }

    /** Layout/styles verdict for this slot (never null). */
    public PSSlotLayoutStylesConformance.Result getResult() {
      return result;
    }

    /** Manifest-level errors: unreadable file, validation failures (never null). */
    public List<String> getManifestErrors() {
      return manifestErrors;
    }

    /** True when the manifest declares no slots (informational, not a defect). */
    public boolean isSlotless() {
      return slotless;
    }

    /**
     * True when the manifest itself is unusable (unreadable or invalid), regardless of slot
     * content.
     */
    public boolean hasManifestErrors() {
      return !manifestErrors.isEmpty();
    }

    /** True when the slot carries unknown {@code slot_layout} keys (hard defect). */
    public boolean hasUnknownLayoutKeys() {
      return !hasManifestErrors() && !result.getUnknownLayoutKeys().isEmpty();
    }

    /** True when the slot carries non-scalar {@code slot_styles} values (hard defect). */
    public boolean hasNonScalarStyleValues() {
      return !hasManifestErrors() && !result.getNonScalarStyleKeys().isEmpty();
    }

    /** One-line operator summary. */
    public String summarize() {
      StringBuilder sb = new StringBuilder(displayKey).append(": ");
      if (hasManifestErrors()) {
        sb.append("MANIFEST ERROR: ").append(String.join("; ", manifestErrors));
        return sb.toString();
      }
      if (isSlotless()) {
        sb.append("no slots declared (informational)");
        return sb.toString();
      }
      sb.append("slot '").append(slotName).append("': ").append(result.summarize());
      return sb.toString();
    }
  }

  /** Immutable sweep report over one {@code Packages} root. */
  public static final class Report {
    private final Path packagesRoot;
    private final List<SlotFinding> findings;

    Report(Path packagesRoot, List<SlotFinding> findings) {
      this.packagesRoot = packagesRoot;
      this.findings = Collections.unmodifiableList(new ArrayList<>(findings));
    }

    /** Packages root scanned (never null). */
    public Path getPackagesRoot() {
      return packagesRoot;
    }

    /** Per-slot findings in package/kind/stem/slot order (never null). */
    public List<SlotFinding> getFindings() {
      return findings;
    }

    /** Number of slot findings scanned (one row per slot; slotless manifests count one row). */
    public int getFindingCount() {
      return findings.size();
    }

    /** Number of manifests scanned (one per finding row's display key, deduplicated). */
    public long getManifestCount() {
      return findings.stream().map(SlotFinding::getDisplayKey).distinct().count();
    }

    /** Number of real slots scanned (excludes slotless-manifest placeholder rows). */
    public long getSlotCount() {
      return findings.stream().filter(f -> !f.isSlotless()).count();
    }

    /** Findings with manifest-level errors (unreadable or invalid). */
    public List<SlotFinding> getManifestErrorFindings() {
      List<SlotFinding> rows = new ArrayList<>();
      for (SlotFinding finding : findings) {
        if (finding.hasManifestErrors()) {
          rows.add(finding);
        }
      }
      return Collections.unmodifiableList(rows);
    }

    /** Findings with unknown {@code slot_layout} keys (hard layout defects). */
    public List<SlotFinding> getUnknownLayoutKeyFindings() {
      List<SlotFinding> rows = new ArrayList<>();
      for (SlotFinding finding : findings) {
        if (finding.hasUnknownLayoutKeys()) {
          rows.add(finding);
        }
      }
      return Collections.unmodifiableList(rows);
    }

    /** Findings with non-scalar {@code slot_styles} values (hard style defects). */
    public List<SlotFinding> getNonScalarStyleFindings() {
      List<SlotFinding> rows = new ArrayList<>();
      for (SlotFinding finding : findings) {
        if (finding.hasNonScalarStyleValues()) {
          rows.add(finding);
        }
      }
      return Collections.unmodifiableList(rows);
    }

    /** True when any manifest is unreadable/invalid or any slot has layout/styles defects. */
    public boolean hasHardDefects() {
      return !getManifestErrorFindings().isEmpty()
          || !getUnknownLayoutKeyFindings().isEmpty()
          || !getNonScalarStyleFindings().isEmpty();
    }

    /**
     * Multi-line operator summary: totals plus one row per non-clean finding.
     *
     * @return summary text (never null)
     */
    public String summarize() {
      StringBuilder sb = new StringBuilder();
      sb.append("fleet slot layout/styles sweep over ").append(packagesRoot).append(": ");
      sb.append(getManifestCount()).append(" manifests, ");
      sb.append(getSlotCount()).append(" slots, ");
      sb.append(getUnknownLayoutKeyFindings().size()).append(" unknown-layout, ");
      sb.append(getNonScalarStyleFindings().size()).append(" non-scalar-style, ");
      sb.append(getManifestErrorFindings().size()).append(" manifest errors");
      for (SlotFinding finding : findings) {
        if (finding.hasManifestErrors()
            || finding.hasUnknownLayoutKeys()
            || finding.hasNonScalarStyleValues()) {
          sb.append(System.lineSeparator()).append("  ").append(finding.summarize());
        }
      }
      return sb.toString();
    }
  }

  /**
   * CLI entry for local / operator use (non-zero exit when hard defects are found).
   *
   * <p>Usage: {@code PSFleetSlotLayoutStylesConformance <packagesRoot>}
   *
   * @param args first arg = packages root path
   * @throws IOException on traversal failure
   */
  public static void main(String[] args) throws IOException {
    if (args == null || args.length < 1 || args[0] == null || args[0].isBlank()) {
      System.err.println("Usage: PSFleetSlotLayoutStylesConformance <packagesRoot>");
      System.err.println(
          "  packagesRoot e.g. modules/perc-packages/src/main/resources/Packages");
      System.exit(2);
      return;
    }
    Report report = scan(Path.of(args[0]));
    System.out.println(report.summarize());
    if (report.hasHardDefects()) {
      System.exit(1);
    }
  }
}
