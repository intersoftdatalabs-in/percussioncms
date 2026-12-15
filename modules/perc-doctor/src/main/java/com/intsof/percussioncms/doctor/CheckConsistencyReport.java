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
package com.intsof.percussioncms.doctor;

import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixReport;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixResult;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

/**
 * CMS-integrity diagnostic report for {@code check-consistency} (#8207).
 *
 * <p>Built from a {@code PSRxFix} preview (dry-run diagnostics) or apply run over the curated
 * {@link DoctorConsistencyModules} subset. A clean repository yields zero issues; findings are
 * real engine rows — never fabricated. {@code FAILURE} rows are report-only ({@code
 * fixable=false}); {@code PREVIEW}/{@code WARNING} rows carry the owning fix module so callers
 * can apply that single module and re-verify.
 */
public final class CheckConsistencyReport {

  /** One integrity finding. */
  public static final class Issue {
    private final String issueId;
    private final String fixName;
    private final String itemId;
    private final String status;
    private final String message;
    private final boolean fixable;

    /**
     * @param issueId stable id within this report (e.g. {@code consistency-1})
     * @param fixName owning RxFix operation name
     * @param itemId affected item id, may be empty
     * @param status raw engine result status
     * @param message human-readable detail
     * @param fixable whether a bounded repair exists for this finding
     */
    public Issue(
        String issueId,
        String fixName,
        String itemId,
        String status,
        String message,
        boolean fixable) {
      this.issueId = Objects.requireNonNull(issueId, "issueId");
      this.fixName = Objects.requireNonNull(fixName, "fixName");
      this.itemId = itemId == null ? "" : itemId;
      this.status = status == null ? "" : status;
      this.message = Objects.requireNonNull(message, "message");
      this.fixable = fixable;
    }

    public String getIssueId() {
      return issueId;
    }

    public String getFixName() {
      return fixName;
    }

    public String getItemId() {
      return itemId;
    }

    public String getStatus() {
      return status;
    }

    public String getMessage() {
      return message;
    }

    public boolean isFixable() {
      return fixable;
    }
  }

  private final String command;
  private final Path installRoot;
  private final boolean dryRun;
  private final List<String> checkedFixes;
  private final List<Issue> issues;

  /**
   * @param command command token ({@code check-consistency})
   * @param installRoot resolved install root (may be null for server-side runs)
   * @param dryRun true for preview diagnostics, false for apply runs
   * @param checkedFixes fix modules consulted, in run order
   * @param issues findings, in report order
   */
  public CheckConsistencyReport(
      String command,
      Path installRoot,
      boolean dryRun,
      List<String> checkedFixes,
      List<Issue> issues) {
    this.command = Objects.requireNonNull(command, "command");
    this.installRoot = installRoot;
    this.dryRun = dryRun;
    this.checkedFixes =
        checkedFixes == null ? List.of() : Collections.unmodifiableList(new ArrayList<>(checkedFixes));
    this.issues =
        issues == null ? List.of() : Collections.unmodifiableList(new ArrayList<>(issues));
  }

  /**
   * Map engine reports to findings. {@code SUCCESS}/{@code INFO}/{@code DEBUG} rows are clean;
   * every other row ({@code PREVIEW}, {@code WARNING}, {@code FAILURE}, unknown) is a finding.
   * Only {@code PREVIEW}/{@code WARNING} findings are auto-fixable; {@code FAILURE} rows (for
   * example a module that cannot run in this context) are report-only.
   *
   * @param command command token
   * @param installRoot resolved install root, may be null
   * @param dryRun whether the engine ran in preview mode
   * @param checkedFixes modules consulted, in run order
   * @param reports one engine report per consulted module, may be null
   * @return populated report, never null
   */
  public static CheckConsistencyReport fromReports(
      String command,
      Path installRoot,
      boolean dryRun,
      List<String> checkedFixes,
      List<DoctorRxFixReport> reports) {
    List<Issue> issues = new ArrayList<>();
    if (reports != null) {
      int sequence = 0;
      for (DoctorRxFixReport report : reports) {
        if (report == null) {
          continue;
        }
        String fixName = report.getFixName() == null ? "" : report.getFixName();
        for (DoctorRxFixResult result : report.getResults()) {
          if (result == null || isCleanRow(result.getStatus())) {
            continue;
          }
          sequence++;
          issues.add(
              new Issue(
                  "consistency-" + sequence,
                  fixName,
                  result.getItemId(),
                  result.getStatus(),
                  describe(fixName, result),
                  isFixableStatus(result.getStatus())));
        }
      }
    }
    return new CheckConsistencyReport(command, installRoot, dryRun, checkedFixes, issues);
  }

  /**
   * Merge apply-phase {@code FAILURE} rows into a re-verification report list. The follow-up
   * preview cannot always reproduce a write-time failure, so without the merge a failed repair
   * would report healthy. Grouped per fix module; a finding the preview reproduces is not
   * double-counted (keyed on fix+message).
   *
   * @param reverify fresh preview reports after apply; may be null
   * @param applied reports from the apply run; may be null
   * @return combined report list, never null
   */
  public static List<DoctorRxFixReport> mergeApplyFailures(
      List<DoctorRxFixReport> reverify, List<DoctorRxFixReport> applied) {
    List<DoctorRxFixReport> merged = new ArrayList<>(reverify == null ? List.of() : reverify);
    java.util.Set<String> seen = findingKeys(merged);
    if (applied != null) {
      for (DoctorRxFixReport report : applied) {
        List<DoctorRxFixResult> surfaced = newFailures(report, seen);
        if (!surfaced.isEmpty()) {
          merged.add(new DoctorRxFixReport(report.getFixName(), surfaced));
        }
      }
    }
    return merged;
  }

  private static java.util.Set<String> findingKeys(List<DoctorRxFixReport> reports) {
    java.util.Set<String> keys = new java.util.HashSet<>();
    for (DoctorRxFixReport report : reports) {
      if (report == null) {
        continue;
      }
      for (DoctorRxFixResult result : report.getResults()) {
        if (result != null) {
          keys.add(failureKey(report.getFixName(), result));
        }
      }
    }
    return keys;
  }

  private static List<DoctorRxFixResult> newFailures(
      DoctorRxFixReport report, java.util.Set<String> seen) {
    List<DoctorRxFixResult> surfaced = new ArrayList<>();
    if (report == null) {
      return surfaced;
    }
    for (DoctorRxFixResult result : report.getResults()) {
      if (isNewFailure(report, result, seen)) {
        surfaced.add(result);
      }
    }
    return surfaced;
  }

  private static boolean isNewFailure(
      DoctorRxFixReport report, DoctorRxFixResult result, java.util.Set<String> seen) {
    return result != null
        && "FAILURE".equalsIgnoreCase(String.valueOf(result.getStatus()))
        && seen.add(failureKey(report.getFixName(), result));
  }

  private static String failureKey(String fixName, DoctorRxFixResult result) {
    String message = result.getMessage() == null ? "" : result.getMessage();
    return (fixName == null ? "" : fixName) + "|" + message;
  }

  private static boolean isCleanRow(String status) {
    if (status == null) {
      return false;
    }
    String normalized = status.trim().toUpperCase(Locale.ROOT);
    return "SUCCESS".equals(normalized) || "INFO".equals(normalized) || "DEBUG".equals(normalized);
  }

  private static boolean isFixableStatus(String status) {
    if (status == null) {
      return false;
    }
    String normalized = status.trim().toUpperCase(Locale.ROOT);
    return "PREVIEW".equals(normalized) || "WARNING".equals(normalized);
  }

  private static String describe(String fixName, DoctorRxFixResult result) {
    String item = result.getItemId() == null ? "" : result.getItemId().trim();
    String message = result.getMessage() == null ? "" : result.getMessage().trim();
    String detail = message.isEmpty() ? result.getStatus() : message;
    if (detail == null || detail.isBlank()) {
      detail = "integrity finding";
    }
    String prefix = fixName.isBlank() ? "" : "[" + fixName + "] ";
    String itemPart = item.isEmpty() ? "" : " (item " + item + ")";
    return (prefix + detail + itemPart).trim();
  }

  public String getCommand() {
    return command;
  }

  public Path getInstallRoot() {
    return installRoot;
  }

  public boolean isDryRun() {
    return dryRun;
  }

  /** @return fix modules consulted, in run order */
  public List<String> getCheckedFixes() {
    return checkedFixes;
  }

  /** @return findings, in report order */
  public List<Issue> getIssues() {
    return issues;
  }

  /** @return number of findings */
  public int getIssueCount() {
    return issues.size();
  }

  /** @return number of auto-fixable findings */
  public int getFixableCount() {
    int count = 0;
    for (Issue issue : issues) {
      if (issue.isFixable()) {
        count++;
      }
    }
    return count;
  }

  /** @return true when the repository reported zero integrity findings */
  public boolean isHealthy() {
    return issues.isEmpty();
  }
}
