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

import com.intsof.percussioncms.doctor.CheckConfigCommand;
import com.intsof.percussioncms.doctor.CheckConfigReport;
import com.intsof.percussioncms.doctor.CheckConsistencyReport;
import com.intsof.percussioncms.doctor.DoctorConsistencyModules;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixEngine;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixEngineLoader;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixReport;
import com.intsof.percussioncms.doctor.CheckLogsCommand;
import com.intsof.percussioncms.doctor.CheckLogsReport;
import com.intsof.percussioncms.doctor.CleanHeapDumpsCommand;
import com.intsof.percussioncms.doctor.CleanInstallBackupsCommand;
import com.intsof.percussioncms.doctor.CleanLogsCommand;
import com.intsof.percussioncms.doctor.CleanReport;
import com.intsof.percussioncms.doctor.CleanTempCommand;
import com.intsof.percussioncms.doctor.DiagnoseCommand;
import com.intsof.percussioncms.doctor.DiagnoseReport;
import com.intsof.percussioncms.doctor.DoctorCommandCatalog;
import com.intsof.percussioncms.doctor.FixPermissionsCommand;
import com.intsof.percussioncms.doctor.FixPermissionsReport;
import java.io.IOException;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

/**
 * Executes doctor clean commands for the HTTP API. Reuses the same command implementations as the
 * CLI ({@link CleanHeapDumpsCommand}, {@link CleanInstallBackupsCommand}, {@link
 * CleanLogsCommand}, {@link CleanTempCommand}).
 *
 * <p>Authorization is enforced by the caller ({@link DoctorRestService}); this class only runs
 * commands.
 */
public final class DoctorApiService {

  private final DoctorInstallRootProvider installRootProvider;
  private final DoctorRxFixEngine rxFixEngine;

  /**
   * Constructs a new instance.
   *
   * @param installRootProvider default install root when the request omits {@code installRoot}
   */
  public DoctorApiService(DoctorInstallRootProvider installRootProvider) {
    this(installRootProvider, null);
  }

  /**
   * Constructs a new instance with an explicit repository fix engine (used by the unified Admin
   * Doctor surface for {@code check-consistency}).
   *
   * @param installRootProvider default install root when the request omits {@code installRoot}
   * @param rxFixEngine repository fix engine; when null it is resolved lazily via {@link
   *     DoctorRxFixEngineLoader} on first use
   */
  public DoctorApiService(
      DoctorInstallRootProvider installRootProvider, DoctorRxFixEngine rxFixEngine) {
    this.installRootProvider =
        Objects.requireNonNull(installRootProvider, "installRootProvider");
    this.rxFixEngine = rxFixEngine;
  }

  /**
   * Run a doctor command and return a JSON-friendly report.
   *
   * @param command CLI command token (e.g. {@code clean-heap-dumps})
   * @param request body; null treated as empty request (dry-run default)
   * @return structured report
   * @throws DoctorUnknownCommandException if the command is not supported
   * @throws IllegalArgumentException if options or install root are invalid
   * @throws IOException on unrecoverable walk failures
   */
  public DoctorReportView execute(String command, DoctorRequest request)
      throws IOException, DoctorUnknownCommandException {
    DoctorRequest body = request != null ? request : new DoctorRequest();
    String cmd = command == null ? "" : command.trim();
    if (cmd.isEmpty()) {
      throw new DoctorUnknownCommandException("(empty)");
    }

    Path installRoot = resolveInstallRoot(body);
    boolean dryRun = body.isEffectiveDryRun();
    CleanReport report = executeCleanReport(cmd, installRoot, body, dryRun);
    return DoctorReportView.from(report);
  }

  /**
   * Catalog of diagnostic and cleanup commands exposed by the unified Admin Doctor REST surface.
   *
   * @return immutable command catalog, never {@code null}
   */
  public List<DoctorCommandCatalog.Command> listCommands() {
    return DoctorCommandCatalog.commands();
  }

  /**
   * Execute any doctor command (diagnostics, cleanups, fix-permissions) and return a unified view.
   * RxFix repository/DB fixes are intentionally not part of this method — they are served through
   * the Admin Doctor fixes endpoints.
   *
   * @param command canonical command token or accepted alias
   * @param request request body; null treated as empty dry-run request
   * @return unified command report
   * @throws DoctorUnknownCommandException when the command is unknown
   * @throws IllegalArgumentException when options or install root are invalid
   * @throws IOException on unrecoverable walk failures
   */
  public DoctorCommandView executeAny(String command, DoctorRequest request)
      throws IOException, DoctorUnknownCommandException {
    DoctorRequest body = request != null ? request : new DoctorRequest();
    String canonical = DoctorCommandCatalog.canonicalName(command);
    if (canonical.isEmpty() || DoctorCommandCatalog.find(canonical).isEmpty()) {
      throw new DoctorUnknownCommandException(canonical.isEmpty() ? "(empty)" : canonical);
    }
    Path installRoot = resolveInstallRoot(body);
    boolean dryRun = body.isEffectiveDryRun();

    if (DiagnoseCommand.COMMAND_NAME.equals(canonical)) {
      DiagnoseReport report = DiagnoseCommand.execute(installRoot, dryRun, canonical);
      return DoctorCommandView.from(report);
    }
    if (CheckConfigCommand.COMMAND_NAME.equals(canonical)) {
      CheckConfigReport report = CheckConfigCommand.execute(installRoot, dryRun);
      return DoctorCommandView.from(report);
    }
    if (CheckLogsCommand.COMMAND_NAME.equals(canonical)) {
      CheckLogsReport report = CheckLogsCommand.execute(installRoot, dryRun);
      return DoctorCommandView.from(report);
    }
    if (FixPermissionsCommand.COMMAND_NAME.equals(canonical)) {
      FixPermissionsReport report = FixPermissionsCommand.execute(installRoot, dryRun);
      return DoctorCommandView.from(report);
    }
    if (DoctorConsistencyModules.COMMAND_NAME.equals(canonical)) {
      return executeCheckConsistency(installRoot, dryRun);
    }

    CleanReport report = executeCleanReport(canonical, installRoot, body, dryRun);
    return DoctorCommandView.from(report);
  }

  private CleanReport executeCleanReport(
      String cmd, Path installRoot, DoctorRequest body, boolean dryRun)
      throws IOException, DoctorUnknownCommandException {
    if (CleanHeapDumpsCommand.COMMAND_NAME.equals(cmd)) {
      return CleanHeapDumpsCommand.execute(installRoot, dryRun);
    }
    if (CleanInstallBackupsCommand.COMMAND_NAME.equals(cmd)) {
      return CleanInstallBackupsCommand.execute(installRoot, dryRun);
    }
    if (CleanLogsCommand.COMMAND_NAME.equals(cmd)) {
      Duration olderThan = null;
      if (body.getOlderThan() != null && !body.getOlderThan().isBlank()) {
        olderThan = CleanLogsCommand.parseOlderThan(body.getOlderThan().trim());
      }
      CleanLogsCommand.Options options =
          new CleanLogsCommand.Options(olderThan, body.isEffectiveKeepCurrent());
      return CleanLogsCommand.execute(installRoot, dryRun, options);
    }
    if (CleanTempCommand.COMMAND_NAME.equals(cmd)) {
      return CleanTempCommand.execute(installRoot, dryRun);
    }
    throw new DoctorUnknownCommandException(cmd);
  }

  /**
   * Run CMS-integrity diagnostics over the curated RxFix subset. Preview mode reports findings;
   * apply mode runs the bounded repairs and re-verifies with a fresh preview.
   */
  private DoctorCommandView executeCheckConsistency(Path installRoot, boolean dryRun)
      throws IOException {
    try {
      DoctorRxFixEngine engine = rxFixEngine != null ? rxFixEngine : DoctorRxFixEngineLoader.load();
      engine.prepare(installRoot);
      List<String> selection = DoctorConsistencyModules.resolveAvailable(engine);
      if (selection.isEmpty()) {
        throw new IllegalArgumentException("No consistency fix modules are available on this host");
      }
      List<DoctorRxFixReport> reports = engine.run(selection, dryRun);
      CheckConsistencyReport report =
          CheckConsistencyReport.fromReports(
              DoctorConsistencyModules.COMMAND_NAME, installRoot, dryRun, selection, reports);
      if (!dryRun) {
        List<DoctorRxFixReport> reverify = engine.run(selection, true);
        // Surface apply-phase failures the preview cannot reproduce: merge them into
        // the re-verification so a failed repair never reports healthy.
        List<DoctorRxFixReport> merged =
            CheckConsistencyReport.mergeApplyFailures(reverify, reports);
        CheckConsistencyReport after =
            CheckConsistencyReport.fromReports(
                DoctorConsistencyModules.COMMAND_NAME, installRoot, true, selection, merged);
        DoctorCommandView view = DoctorCommandView.from(after);
        view.setDryRun(false);
        return view;
      }
      return DoctorCommandView.from(report);
    } catch (IllegalArgumentException e) {
      throw e;
    } catch (IllegalStateException e) {
      throw new IOException("Consistency engine failed: " + e.getMessage(), e);
    }
  }

  /**
   * Resolve the install root for HTTP execution.
   *
   * <p><strong>Security:</strong> the HTTP API never uses a client-supplied path for filesystem
   * I/O. Optional {@link DoctorRequest#getInstallRoot()} is accepted only when it normalizes to the
   * same absolute path as the host default; the return value is always the host-provided {@link
   * Path} so CodeQL / runtime path-injection cannot flow from the JSON body into {@code
   * Files.exists} / walk / delete sinks.
   *
   * @param body request body (non-null)
   * @return trusted install root from {@link DoctorInstallRootProvider}
   * @throws IllegalArgumentException if a non-blank override does not match the host root
   */
  private Path resolveInstallRoot(DoctorRequest body) {
    Path hostRoot =
        Objects.requireNonNull(
            installRootProvider.getDefaultInstallRoot(), "installRootProvider returned null");
    String explicit = body.getInstallRoot();
    if (explicit == null || explicit.isBlank()) {
      return hostRoot;
    }
    Path requested = Path.of(explicit.trim()).toAbsolutePath().normalize();
    Path trusted = hostRoot.toAbsolutePath().normalize();
    if (!installRootPathsEqual(requested, trusted)) {
      throw new IllegalArgumentException(
          "installRoot override is not permitted for the HTTP API; omit installRoot to use the"
              + " server install root");
    }
    // Always return the host Path (trusted), never Path.of(client string).
    return hostRoot;
  }

  /**
   * Equality of install roots after absolute normalize. On Windows, compare case-insensitively
   * because the FS does.
   */
  static boolean installRootPathsEqual(Path a, Path b) {
    if (a.equals(b)) {
      return true;
    }
    // Windows path equality is case-insensitive; Path.equals is not always.
    String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
    if (os.contains("win")) {
      return a.toString().equalsIgnoreCase(b.toString());
    }
    return false;
  }

  /**
   * Normalize a path-style command token to the CLI form if callers use underscores or mixed case.
   * Currently the API expects the same tokens as the CLI (lowercase with hyphens).
   *
   * @param command raw path segment
   * @return trimmed command token
   */
  public static String normalizeCommand(String command) {
    if (command == null) {
      return "";
    }
    return command.trim().toLowerCase(Locale.ROOT);
  }
}
