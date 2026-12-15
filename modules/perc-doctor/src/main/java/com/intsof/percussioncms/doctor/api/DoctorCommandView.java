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
package com.intsof.percussioncms.doctor.api;

import com.intsof.percussioncms.doctor.CheckConfigReport;
import com.intsof.percussioncms.doctor.CheckConsistencyReport;
import com.intsof.percussioncms.doctor.CheckLogsReport;
import com.intsof.percussioncms.doctor.CleanReport;
import com.intsof.percussioncms.doctor.DiagnoseReport;
import com.intsof.percussioncms.doctor.FixPermissionsReport;
import java.util.ArrayList;
import java.util.List;

/**
 * Unified JSON-friendly report for every doctor command (diagnostics, cleanups, fix-permissions).
 * Used by the Admin Doctor REST surface; the CLI keeps its human-oriented output.
 */
public final class DoctorCommandView {

  /** One report row (clean entry, check, or permission item). */
  public static final class Entry {
    private String status;
    private String id;
    private String message;
    private String path;
    private String detail;
    private long sizeBytes;

    public Entry() {}

    public Entry(
        String status,
        String id,
        String message,
        String path,
        String detail,
        long sizeBytes) {
      this.status = status;
      this.id = id;
      this.message = message;
      this.path = path;
      this.detail = detail;
      this.sizeBytes = sizeBytes;
    }

    public String getStatus() {
      return status;
    }

    public void setStatus(String status) {
      this.status = status;
    }

    public String getId() {
      return id;
    }

    public void setId(String id) {
      this.id = id;
    }

    public String getMessage() {
      return message;
    }

    public void setMessage(String message) {
      this.message = message;
    }

    public String getPath() {
      return path;
    }

    public void setPath(String path) {
      this.path = path;
    }

    public String getDetail() {
      return detail;
    }

    public void setDetail(String detail) {
      this.detail = detail;
    }

    public long getSizeBytes() {
      return sizeBytes;
    }

    public void setSizeBytes(long sizeBytes) {
      this.sizeBytes = sizeBytes;
    }
  }

  private String command;
  private String installRoot;
  private boolean dryRun;
  private Boolean healthy;
  private String phase;
  private int checkCount;
  private int passCount;
  private int warnCount;
  private int failCount;
  private int skipCount;
  private int infoCount;
  private int candidateCount;
  private int changedCount;
  private int wouldChangeCount;
  private int failedCount;
  private long totalBytes;
  private List<Entry> entries = new ArrayList<>();

  public DoctorCommandView() {}

  public DoctorCommandView(String command, String installRoot, boolean dryRun) {
    this.command = command;
    this.installRoot = installRoot;
    this.dryRun = dryRun;
  }

  /** Map a clean-* report. */
  public static DoctorCommandView from(CleanReport report) {
    DoctorCommandView view =
        new DoctorCommandView(
            report.getCommand(),
            report.getInstallRoot() == null ? null : report.getInstallRoot().toString(),
            report.isDryRun());
    view.candidateCount = report.getCandidateCount();
    view.changedCount = report.isDryRun() ? 0 : report.getDeletedCount();
    view.wouldChangeCount = report.isDryRun() ? report.getCandidateCount() : 0;
    view.failedCount = report.getFailedCount();
    view.totalBytes = report.getTotalBytes();
    for (CleanReport.Entry e : report.getEntries()) {
      view.entries.add(
          new Entry(
              e.getStatus() == null ? null : e.getStatus().name(),
              null,
              null,
              e.getPath() == null ? null : e.getPath().toString(),
              e.getDetail(),
              e.getSizeBytes()));
    }
    return view;
  }

  /** Map a diagnose report. */
  public static DoctorCommandView from(DiagnoseReport report) {
    DoctorCommandView view =
        new DoctorCommandView(
            report.getCommand(),
            report.getInstallRoot() == null ? null : report.getInstallRoot().toString(),
            report.isDryRun());
    view.healthy = report.isHealthy();
    view.checkCount = report.getCheckCount();
    view.passCount = report.getPassCount();
    view.warnCount = report.getWarnCount();
    view.failCount = report.getFailCount();
    view.infoCount = report.getInfoCount();
    for (DiagnoseReport.Check c : report.getChecks()) {
      view.entries.add(
          new Entry(
              c.getStatus() == null ? null : c.getStatus().name(),
              c.getId(),
              c.getMessage(),
              c.getPath() == null ? null : c.getPath().toString(),
              null,
              0));
    }
    return view;
  }

  /** Map a check-config report. */
  public static DoctorCommandView from(CheckConfigReport report) {
    DoctorCommandView view =
        new DoctorCommandView(
            report.getCommand(),
            report.getInstallRoot() == null ? null : report.getInstallRoot().toString(),
            report.isDryRun());
    view.healthy = report.isHealthy();
    view.checkCount = report.getCheckCount();
    view.passCount = report.getPassCount();
    view.warnCount = report.getWarnCount();
    view.failCount = report.getFailCount();
    view.infoCount = report.getInfoCount();
    for (CheckConfigReport.Check c : report.getChecks()) {
      view.entries.add(
          new Entry(
              c.getStatus() == null ? null : c.getStatus().name(),
              c.getId(),
              c.getMessage(),
              c.getPath() == null ? null : c.getPath().toString(),
              null,
              0));
    }
    return view;
  }

  /** Map a check-logs report. */
  public static DoctorCommandView from(CheckLogsReport report) {
    DoctorCommandView view =
        new DoctorCommandView(
            report.getCommand(),
            report.getInstallRoot() == null ? null : report.getInstallRoot().toString(),
            report.isDryRun());
    view.healthy = report.isHealthy();
    view.phase = report.getPhase();
    view.checkCount = report.getCheckCount();
    view.passCount = report.getPassCount();
    view.skipCount = report.getSkipCount();
    view.warnCount = report.getWarnCount();
    view.failCount = report.getFailCount();
    view.infoCount = report.getInfoCount();
    for (CheckLogsReport.Check c : report.getChecks()) {
      view.entries.add(
          new Entry(
              c.getStatus() == null ? null : c.getStatus().name(),
              c.getId(),
              c.getMessage(),
              c.getPath() == null ? null : c.getPath().toString(),
              c.getMatch(),
              0));
    }
    return view;
  }

  /** Map a check-consistency report (curated RxFix integrity findings). */
  public static DoctorCommandView from(CheckConsistencyReport report) {
    DoctorCommandView view =
        new DoctorCommandView(
            report.getCommand(),
            report.getInstallRoot() == null ? null : report.getInstallRoot().toString(),
            report.isDryRun());
    view.healthy = report.isHealthy();
    view.checkCount = report.getCheckedFixes().size();
    int cleanModules = report.getCheckedFixes().size();
    java.util.Set<String> implicated = new java.util.HashSet<>();
    for (CheckConsistencyReport.Issue issue : report.getIssues()) {
      implicated.add(issue.getFixName());
      view.entries.add(
          new Entry(
              issue.getStatus(),
              issue.getIssueId(),
              issue.getMessage(),
              issue.getItemId(),
              issue.isFixable()
                  ? "fixable=true fix=" + issue.getFixName()
                  : "fixable=false (report-only; no bounded repair)",
              0));
    }
    cleanModules = report.getCheckedFixes().size() - implicated.size();
    view.passCount = Math.max(0, cleanModules);
    view.failCount = report.getIssueCount();
    view.infoCount = report.getFixableCount();
    return view;
  }

  /** Map a fix-permissions report. */
  public static DoctorCommandView from(FixPermissionsReport report) {
    DoctorCommandView view =
        new DoctorCommandView(
            report.getCommand(),
            report.getInstallRoot() == null ? null : report.getInstallRoot().toString(),
            report.isDryRun());
    view.candidateCount = report.getCandidateCount();
    view.changedCount = report.getFixedCount();
    view.wouldChangeCount = report.getWouldFixCount();
    view.failedCount = report.getFailedCount();
    for (FixPermissionsReport.Entry e : report.getEntries()) {
      view.entries.add(
          new Entry(
              e.getStatus() == null ? null : e.getStatus().name(),
              null,
              null,
              e.getPath() == null ? null : e.getPath().toString(),
              e.getDetail(),
              0));
    }
    return view;
  }

  public String getCommand() {
    return command;
  }

  public void setCommand(String command) {
    this.command = command;
  }

  public String getInstallRoot() {
    return installRoot;
  }

  public void setInstallRoot(String installRoot) {
    this.installRoot = installRoot;
  }

  public boolean isDryRun() {
    return dryRun;
  }

  public void setDryRun(boolean dryRun) {
    this.dryRun = dryRun;
  }

  public Boolean getHealthy() {
    return healthy;
  }

  public void setHealthy(Boolean healthy) {
    this.healthy = healthy;
  }

  public String getPhase() {
    return phase;
  }

  public void setPhase(String phase) {
    this.phase = phase;
  }

  public int getCheckCount() {
    return checkCount;
  }

  public void setCheckCount(int checkCount) {
    this.checkCount = checkCount;
  }

  public int getPassCount() {
    return passCount;
  }

  public void setPassCount(int passCount) {
    this.passCount = passCount;
  }

  public int getWarnCount() {
    return warnCount;
  }

  public void setWarnCount(int warnCount) {
    this.warnCount = warnCount;
  }

  public int getFailCount() {
    return failCount;
  }

  public void setFailCount(int failCount) {
    this.failCount = failCount;
  }

  public int getSkipCount() {
    return skipCount;
  }

  public void setSkipCount(int skipCount) {
    this.skipCount = skipCount;
  }

  public int getInfoCount() {
    return infoCount;
  }

  public void setInfoCount(int infoCount) {
    this.infoCount = infoCount;
  }

  public int getCandidateCount() {
    return candidateCount;
  }

  public void setCandidateCount(int candidateCount) {
    this.candidateCount = candidateCount;
  }

  public int getChangedCount() {
    return changedCount;
  }

  public void setChangedCount(int changedCount) {
    this.changedCount = changedCount;
  }

  public int getWouldChangeCount() {
    return wouldChangeCount;
  }

  public void setWouldChangeCount(int wouldChangeCount) {
    this.wouldChangeCount = wouldChangeCount;
  }

  public int getFailedCount() {
    return failedCount;
  }

  public void setFailedCount(int failedCount) {
    this.failedCount = failedCount;
  }

  public long getTotalBytes() {
    return totalBytes;
  }

  public void setTotalBytes(long totalBytes) {
    this.totalBytes = totalBytes;
  }

  public List<Entry> getEntries() {
    return entries;
  }

  public void setEntries(List<Entry> entries) {
    this.entries = entries == null ? new ArrayList<>() : new ArrayList<>(entries);
  }
}
