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

import com.percussion.packages.shim.PSLegacyDefinitionXmlDetector.Kind;
import com.percussion.packages.shim.PSLegacyDefinitionXmlDetector.Report;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

/**
 * Install/upgrade-time legacy definition-XML gate (parent #2626, slice #7610).
 *
 * <p>Surfaces the shim-1 detector ({@link PSLegacyDefinitionXmlDetector}) at install / upgrade
 * time: warns (never fails closed) when legacy Widget / Page / Gadget definition XML is still on
 * disk, names the shim-4 opt-in apply procedure ({@link PSLegacyDefinitionXmlApplyMigration}),
 * and supports an explicit operator waiver flag for deferring operators. The waiver decision is
 * recorded in the install log text this gate renders, so a deferred migration stays auditable.
 *
 * <p>Warn-not-fail-closed contract: {@link #check(Path, boolean)} and {@link #main(String[])}
 * return / exit {@code 0} whenever the scan itself ran — whether or not legacy files were found,
 * and whether or not the waiver was passed. The only non-zero exit is {@code 2} for an unusable
 * install root or unparseable arguments (same convention as the detector CLI), never for legacy
 * presence. Installers must keep installing after recording the warning.
 *
 * <p>Filesystem APIs use {@link Path} / {@link Files} (portable Windows / Linux / macOS).
 *
 * @see PSLegacyDefinitionXmlDetector
 * @see PSLegacyDefinitionXmlApplyMigration
 */
public final class PSLegacyDefinitionXmlInstallGate {

  /** CLI / API waiver token: records an explicit operator deferral in the install log. */
  public static final String WAIVER_FLAG = "--waive-legacy-definition-xml";

  /**
   * System property alternative to {@link #WAIVER_FLAG}: {@code true} (case-insensitive) records
   * the same waiver. Useful for scripted upgrades that cannot easily extend the gate argument
   * list.
   */
  public static final String WAIVER_SYS_PROP = "perc.packages.legacyDefinitionXml.waived";

  /** Install-log header line marking the gate verdict block. */
  public static final String INSTALL_LOG_HEADER = "Legacy definition-XML install gate";

  private PSLegacyDefinitionXmlInstallGate() {
    // utility
  }

  /**
   * Gate verdict for one install root: the detector report plus whether the operator passed the
   * explicit waiver.
   *
   * @param report detector scan result (never null)
   * @param waived true when the operator passed {@link #WAIVER_FLAG} (or {@link
   *     #WAIVER_SYS_PROP}); recorded in the install log, never changes the scan outcome
   */
  public record GateResult(Report report, boolean waived) {

    /** Compact constructor. */
    public GateResult {
      Objects.requireNonNull(report, "report");
    }

    /** @return true when no legacy and no malformed definition XML was found. */
    public boolean isClean() {
      return report.isClean();
    }

    /**
     * Install-log block for this verdict: header, warn-or-clean line, file summary, waiver
     * record, and the shim-4 opt-in pointer. Intended to be appended verbatim to the install
     * log. Never fails closed — a legacy-positive verdict renders as {@code WARN}, not an
     * error.
     *
     * @return multi-line install-log text (never null)
     */
    public String formatInstallLog() {
      StringBuilder sb = new StringBuilder(512);
      sb.append(INSTALL_LOG_HEADER).append(": ");
      if (report.isClean()) {
        sb.append("CLEAN — no legacy definition XML under the scanned root (")
            .append(report.otherXmlCount())
            .append(" unrelated .xml ignored). No operator action needed.");
      } else {
        sb.append("WARN — ").append(report.legacy().size()).append(" legacy file(s), ")
            .append(report.malformed().size()).append(" malformed file(s) still on disk.")
            .append(" Install continues (warn, not fail-closed).");
      }
      sb.append(System.lineSeparator());
      if (!report.isClean()) {
        long widgets =
            report.legacy().stream().filter(f -> f.kind() == Kind.WIDGET).count();
        long pages = report.legacy().stream().filter(f -> f.kind() == Kind.PAGE).count();
        long gadgets =
            report.legacy().stream().filter(f -> f.kind() == Kind.GADGET).count();
        sb.append("  By kind: Widget=").append(widgets).append(" Page=").append(pages)
            .append(" Gadget=").append(gadgets).append('.')
            .append(System.lineSeparator());
        sb.append("  Findings:").append(System.lineSeparator());
        sb.append(PSLegacyDefinitionXmlDetector.formatFullListing(report));
        sb.append("  Upgrade procedure (shim-4 opt-in apply, backup-gated):")
            .append(System.lineSeparator());
        sb.append("  ")
            .append(PSLegacyDefinitionXmlApplyMigration.class.getSimpleName())
            .append(' ').append(PSLegacyDefinitionXmlApplyMigration.OPT_IN_FLAG)
            .append(" <installRoot> <modern-output> <backupDir>")
            .append(System.lineSeparator());
        sb.append("  Runbook: product-docs \"Legacy definition XML upgrade path\" (id:")
            .append(PSLegacyDefinitionXmlDetector.UPGRADE_DOC_ID).append(").")
            .append(System.lineSeparator());
      }
      if (waived) {
        sb.append("  Operator waiver recorded: ").append(WAIVER_FLAG)
            .append(" (migration deferred by operator choice; legacy ids keep failing")
            .append(" with the retired-legacy error until converted).")
            .append(System.lineSeparator());
      } else if (!report.isClean()) {
        sb.append("  No waiver passed; convert per the runbook or re-run with ")
            .append(WAIVER_FLAG).append(" to record an explicit deferral.")
            .append(System.lineSeparator());
      }
      return sb.toString();
    }
  }

  /**
   * Run the install-time gate over one install root.
   *
   * <p>Warn-not-fail-closed: legacy presence never throws — it is recorded in the returned
   * {@link GateResult} and rendered by {@link GateResult#formatInstallLog()}.
   *
   * @param installRoot install root or package source directory (must be an existing directory)
   * @param waived true when the operator passed the explicit waiver
   * @return gate verdict (never null)
   * @throws IOException if a legacy directory cannot be listed
   * @throws IllegalArgumentException if installRoot is null or not a directory
   */
  public static GateResult check(Path installRoot, boolean waived) throws IOException {
    return new GateResult(PSLegacyDefinitionXmlDetector.scan(installRoot), waived);
  }

  /**
   * Parse the waiver from CLI-style arguments: true when any argument equals {@link
   * #WAIVER_FLAG} (exact match), or when {@link #WAIVER_SYS_PROP} is {@code true}
   * (case-insensitive). Never throws for a null or empty argument list — that simply means no
   * waiver.
   *
   * @param args CLI-style arguments (may be null)
   * @return true when the operator passed the explicit waiver
   */
  public static boolean parseWaiver(String[] args) {
    if (args != null) {
      for (String arg : args) {
        if (WAIVER_FLAG.equals(arg)) {
          return true;
        }
      }
    }
    return Boolean.parseBoolean(System.getProperty(WAIVER_SYS_PROP, "false").trim());
  }

  /**
   * Split CLI-style arguments into the install root (first non-flag argument) and the waiver
   * decision. Flag arguments ({@link #WAIVER_FLAG} and any other {@code --*} token) never count
   * as the install root.
   *
   * @param args CLI-style arguments (may be null)
   * @return install-root token, or null when no non-flag argument is present
   */
  public static String parseInstallRootToken(String[] args) {
    if (args == null) {
      return null;
    }
    for (String arg : args) {
      if (arg == null || arg.isBlank() || arg.startsWith("--")) {
        continue;
      }
      return arg;
    }
    return null;
  }

  /**
   * Unmodifiable view of the ordered non-flag operand tokens (install-root candidates) in the
   * argument list.
   *
   * @param args CLI-style arguments (may be null)
   * @return operand tokens in order (never null, may be empty)
   */
  public static List<String> parseOperands(String[] args) {
    if (args == null) {
      return Collections.emptyList();
    }
    List<String> operands = new ArrayList<>();
    for (String arg : args) {
      if (arg == null || arg.isBlank() || arg.startsWith("--")) {
        continue;
      }
      operands.add(arg);
    }
    return Collections.unmodifiableList(operands);
  }

  /**
   * Lowercase-normalized waiver state label for log assertions ({@code waived} / {@code
   * not-waived}).
   *
   * @param waived waiver decision
   * @return {@code "waived"} when true, {@code "not-waived"} otherwise
   */
  public static String waiverLabel(boolean waived) {
    return (waived ? "waived" : "not-waived").toLowerCase(Locale.ROOT);
  }

  /**
   * Append this verdict's install-log block to an install log file, creating parent directories
   * when missing. This is the programmatic form of the "waiver recorded in the install log"
   * contract: installer / upgrade-script callers pass their log file and the waiver decision
   * stays auditable next to the warning. Never fails closed — appending never throws for a
   * legacy-positive verdict; only I/O trouble on the log file itself throws.
   *
   * <p>The block is appended byte-wise ({@code CREATE} / {@code APPEND}, no read-modify-write),
   * so a pre-existing log containing non-UTF-8 bytes (for example Windows-1252 text from an
   * older installation) never breaks the recording — a read-and-rewrite pass would throw {@code
   * MalformedInputException} on such logs.
   *
   * @param installLog install log file to append to (created with parents when missing; never
   *     null)
   * @param result gate verdict to record (never null)
   * @return {@code installLog} (never null)
   * @throws IOException on log-file creation or append failure
   */
  public static Path recordInInstallLog(Path installLog, GateResult result) throws IOException {
    Objects.requireNonNull(installLog, "installLog");
    Objects.requireNonNull(result, "result");
    Path log = installLog.toAbsolutePath().normalize();
    if (log.getParent() != null) {
      Files.createDirectories(log.getParent());
    }
    boolean nonEmpty = Files.exists(log) && Files.size(log) > 0;
    String prefix = nonEmpty ? System.lineSeparator() : "";
    Files.writeString(
        log,
        prefix + result.formatInstallLog(),
        StandardCharsets.UTF_8,
        StandardOpenOption.CREATE,
        StandardOpenOption.APPEND);
    return installLog;
  }

  /**
   * CLI entry for installer / upgrade-script use (warn, not fail-closed: exit 0 on a successful
   * scan even when legacy files are found, with or without the waiver; non-zero only when the
   * root is unusable).
   *
   * <p>Usage: {@code PSLegacyDefinitionXmlInstallGate [--waive-legacy-definition-xml]
   * <installRoot> [installLog]}
   *
   * <p>The optional second operand names an install log file: the verdict block is appended via
   * {@link #recordInInstallLog(Path, GateResult)} so the warning (and any waiver record) lands
   * in the log without further operator steps.
   *
   * @param args first non-flag arg = install root; {@link #WAIVER_FLAG} anywhere records the
   *     operator waiver; optional second non-flag arg = install log file to append the verdict
   *     block to
   * @throws IOException on I/O failure while listing legacy directories
   */
  public static void main(String[] args) throws IOException {
    String rootToken = parseInstallRootToken(args);
    if (rootToken == null) {
      System.err.println(
          "Usage: PSLegacyDefinitionXmlInstallGate ["
              + WAIVER_FLAG
              + "] <installRoot> [installLog]");
      System.err.println(
          "  Warns (never fails closed) on legacy Widget/Page/Gadget definition XML;");
      System.err.println(
          "  pass " + WAIVER_FLAG + " to record an explicit operator deferral.");
      System.exit(2);
      return;
    }
    boolean waived = parseWaiver(args);
    Path root = Path.of(rootToken).toAbsolutePath().normalize();
    GateResult result;
    try {
      result = check(root, waived);
    } catch (IllegalArgumentException e) {
      System.err.println("Legacy definition-XML install gate: unusable root: " + e.getMessage());
      System.exit(2);
      return;
    }
    System.out.print(result.formatInstallLog());
    if (!result.isClean()) {
      System.out.print(result.report().formatGuidance());
      System.out.println();
    }
    List<String> operands = parseOperands(args);
    if (operands.size() >= 2) {
      Path installLog = Path.of(operands.get(1)).toAbsolutePath().normalize();
      recordInInstallLog(installLog, result);
      System.out.println("Install log updated: " + installLog);
    }
  }
}
