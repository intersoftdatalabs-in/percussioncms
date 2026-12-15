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

import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixEngine;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixEngineLoader;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixReport;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixResult;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixSummary;
import java.io.IOException;
import java.io.PrintStream;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * CLI entry for {@code perc-doctor}.
 *
 * <pre>
 * perc-doctor [--install-root &lt;path&gt;] [--dry-run] [-v|--verbose]
 *   &lt;command&gt; [command-options]
 * </pre>
 *
 * <p>Commands: {@code diagnose}/{@code health}, {@code clean-heap-dumps}, {@code
 * clean-install-backups}, {@code clean-logs}, {@code clean-temp}, {@code check-config}, {@code
 * check-logs}, {@code check-consistency}, {@code fix-permissions}, and the {@code PSRxFix}
 * repository/DB commands {@code
 * rxfix} (preview with {@code --dry-run}, apply without) and {@code rxfix-list}.
 */
public final class DoctorCli {

  static final int EXIT_OK = 0;
  static final int EXIT_USAGE = 2;
  static final int EXIT_ERROR = 1;

  /** Run selected PSRxFix repository/DB fix modules (preview with {@code --dry-run}). */
  public static final String RXFIX_COMMAND = "rxfix";

  /** List the available PSRxFix repository/DB fix modules. */
  public static final String RXFIX_LIST_COMMAND = "rxfix-list";

  /** CMS-integrity diagnostics over the curated RxFix subset (preview with {@code --dry-run}). */
  public static final String CHECK_CONSISTENCY_COMMAND = DoctorConsistencyModules.COMMAND_NAME;

  private DoctorCli() {}

  /**
   * Process entrypoint; exits the JVM with the command result code.
   *
   * @param args CLI arguments
   */
  public static void main(String[] args) {
    int code = run(args, System.out, System.err);
    System.exit(code);
  }

  /**
   * Parse args and execute; returns process exit code without calling {@link System#exit}.
   * Exposed for tests.
   *
   * @param args command-line arguments (same as {@code main})
   * @param out standard output stream
   * @param err standard error stream
   * @return process exit code ({@link #EXIT_OK}, {@link #EXIT_ERROR}, or {@link #EXIT_USAGE})
   */
  public static int run(String[] args, PrintStream out, PrintStream err) {
    ParsedArgs parsed;
    try {
      parsed = parseArgs(args);
    } catch (IllegalArgumentException e) {
      err.println("Error: " + e.getMessage());
      printHelp(err);
      return EXIT_USAGE;
    }

    if (parsed.help) {
      printHelp(out);
      return EXIT_OK;
    }

    if (parsed.command == null || parsed.command.isEmpty()) {
      printMissingCommandError(err);
      return EXIT_USAGE;
    }

    Path installRoot =
        parsed.installRoot != null
            ? Path.of(parsed.installRoot)
            : Path.of("").toAbsolutePath().normalize();

    if (RXFIX_LIST_COMMAND.equals(parsed.command)) {
      return runRxFixList(installRoot, out, err);
    }
    if (RXFIX_COMMAND.equals(parsed.command)) {
      return runRxFix(parsed, installRoot, out, err);
    }
    if (CHECK_CONSISTENCY_COMMAND.equals(parsed.command)) {
      return runCheckConsistency(parsed, installRoot, out, err);
    }

    warnIgnoredCleanLogsOptions(parsed, err);

    try {
      return dispatchCommand(parsed, installRoot, out, err);
    } catch (IllegalArgumentException | IOException | IllegalStateException e) {
      err.println("Error: " + e.getMessage());
      return EXIT_ERROR;
    }
  }

  private static void printMissingCommandError(PrintStream err) {
    err.println(
        "Error: missing command. Try: "
            + DiagnoseCommand.COMMAND_NAME
            + "/"
            + DiagnoseCommand.COMMAND_ALIAS
            + ", "
            + CleanHeapDumpsCommand.COMMAND_NAME
            + ", "
            + CleanInstallBackupsCommand.COMMAND_NAME
            + ", "
            + CleanLogsCommand.COMMAND_NAME
            + ", "
            + CleanTempCommand.COMMAND_NAME
            + ", "
            + CheckConfigCommand.COMMAND_NAME
            + ", "
            + CheckLogsCommand.COMMAND_NAME
            + ", "
            + FixPermissionsCommand.COMMAND_NAME
            + ", "
            + CHECK_CONSISTENCY_COMMAND
            + ", "
            + RXFIX_COMMAND
            + ", or "
            + RXFIX_LIST_COMMAND);
    printHelp(err);
  }

  private static void warnIgnoredCleanLogsOptions(ParsedArgs parsed, PrintStream err) {
    boolean isCleanLogs = CleanLogsCommand.COMMAND_NAME.equals(parsed.command);
    // clean-logs-only options: warn (do not hard-fail) when used with other commands.
    if (parsed.olderThan != null && !isCleanLogs) {
      err.println(
          "Warning: --older-than is only used by "
              + CleanLogsCommand.COMMAND_NAME
              + "; ignoring for "
              + parsed.command);
    }
    if (parsed.keepCurrentExplicit && !isCleanLogs) {
      err.println(
          "Warning: --keep-current / --no-keep-current are only used by "
              + CleanLogsCommand.COMMAND_NAME
              + "; ignoring for "
              + parsed.command);
    }
  }

  private static int dispatchCommand(
      ParsedArgs parsed, Path installRoot, PrintStream out, PrintStream err) throws IOException {
    String command = parsed.command;
    if (DiagnoseCommand.isDiagnoseCommand(command)) {
      DiagnoseReport report = DiagnoseCommand.execute(installRoot, parsed.dryRun, command);
      printDiagnoseReport(report, parsed.verbose, out);
      return healthyExitCode(report.isHealthy());
    }
    if (CleanHeapDumpsCommand.COMMAND_NAME.equals(command)) {
      return printCleanReport(
          CleanHeapDumpsCommand.execute(installRoot, parsed.dryRun), parsed.verbose, out);
    }
    if (CleanInstallBackupsCommand.COMMAND_NAME.equals(command)) {
      return printCleanReport(
          CleanInstallBackupsCommand.execute(installRoot, parsed.dryRun), parsed.verbose, out);
    }
    if (CleanLogsCommand.COMMAND_NAME.equals(command)) {
      CleanLogsCommand.Options options =
          new CleanLogsCommand.Options(parsed.olderThan, parsed.keepCurrent);
      return printCleanReport(
          CleanLogsCommand.execute(installRoot, parsed.dryRun, options), parsed.verbose, out);
    }
    if (CleanTempCommand.COMMAND_NAME.equals(command)) {
      return printCleanReport(
          CleanTempCommand.execute(installRoot, parsed.dryRun), parsed.verbose, out);
    }
    if (CheckConfigCommand.COMMAND_NAME.equals(command)) {
      CheckConfigReport report = CheckConfigCommand.execute(installRoot, parsed.dryRun);
      printCheckConfigReport(report, parsed.verbose, out);
      return healthyExitCode(report.isHealthy());
    }
    if (CheckLogsCommand.isCheckLogsCommand(command)) {
      CheckLogsCommand.Options logOpts =
          new CheckLogsCommand.Options(
              parsed.logPhase,
              parsed.logTailLines,
              parsed.requireStartupLogs,
              parsed.requireInstallLogs);
      CheckLogsReport report =
          CheckLogsCommand.execute(installRoot, parsed.dryRun, logOpts);
      printCheckLogsReport(report, parsed.verbose, out);
      return healthyExitCode(report.isHealthy());
    }
    if (FixPermissionsCommand.COMMAND_NAME.equals(command)) {
      FixPermissionsReport report = FixPermissionsCommand.execute(installRoot, parsed.dryRun);
      printFixPermissionsReport(report, parsed.verbose, out);
      return healthyExitCode(report.getFailedCount() == 0);
    }
    return printUnknownCommandError(command, err);
  }

  private static int printCleanReport(CleanReport report, boolean verbose, PrintStream out) {
    printReport(report, verbose, out);
    return healthyExitCode(report.getFailedCount() == 0);
  }

  private static int healthyExitCode(boolean healthy) {
    return healthy ? EXIT_OK : EXIT_ERROR;
  }

  private static int printUnknownCommandError(String command, PrintStream err) {
    err.println("Error: unknown command: " + command);
    err.println(
        "Supported commands: "
            + DiagnoseCommand.COMMAND_NAME
            + "/"
            + DiagnoseCommand.COMMAND_ALIAS
            + ", "
            + CleanHeapDumpsCommand.COMMAND_NAME
            + ", "
            + CleanInstallBackupsCommand.COMMAND_NAME
            + ", "
            + CleanLogsCommand.COMMAND_NAME
            + ", "
            + CleanTempCommand.COMMAND_NAME
            + ", "
            + CheckConfigCommand.COMMAND_NAME
            + ", "
            + CheckLogsCommand.COMMAND_NAME
            + "/"
            + CheckLogsCommand.COMMAND_ALIAS
            + ", "
            + FixPermissionsCommand.COMMAND_NAME
            + ", "
            + CHECK_CONSISTENCY_COMMAND
            + ", "
            + RXFIX_COMMAND
            + ", "
            + RXFIX_LIST_COMMAND);
    printHelp(err);
    return EXIT_USAGE;
  }

  private static int runRxFixList(Path installRoot, PrintStream out, PrintStream err) {
    List<DoctorRxFixSummary> fixes;
    try {
      DoctorRxFixEngine engine = DoctorRxFixEngineLoader.load();
      engine.prepare(installRoot);
      fixes = engine.listFixes();
    } catch (IllegalStateException | IllegalArgumentException e) {
      err.println("Error: " + e.getMessage());
      return EXIT_ERROR;
    }
    out.println("command=" + RXFIX_LIST_COMMAND);
    out.println("install-root=" + installRoot.toAbsolutePath().normalize());
    out.println("fixes=" + (fixes == null ? 0 : fixes.size()));
    if (fixes != null) {
      for (DoctorRxFixSummary fix : fixes) {
        if (fix != null && fix.getFixName() != null && !fix.getFixName().isBlank()) {
          out.println("  " + fix.getFixName());
        }
      }
    }
    return EXIT_OK;
  }

  private static int runRxFix(
      ParsedArgs parsed, Path installRoot, PrintStream out, PrintStream err) {
    if (!parsed.fixAll && parsed.fixes.isEmpty()) {
      err.println(
          "Error: "
              + RXFIX_COMMAND
              + " requires --fix <name> (repeatable) or --all; use "
              + RXFIX_LIST_COMMAND
              + " to list available modules");
      return EXIT_USAGE;
    }
    DoctorRxFixEngine engine;
    List<String> selection;
    try {
      engine = DoctorRxFixEngineLoader.load();
      engine.prepare(installRoot);
      if (parsed.fixAll) {
        List<DoctorRxFixSummary> available = engine.listFixes();
        List<String> all = new ArrayList<>();
        if (available != null) {
          for (DoctorRxFixSummary fix : available) {
            if (fix != null
                && fix.getFixName() != null
                && !fix.getFixName().isBlank()
                && !all.contains(fix.getFixName())) {
              all.add(fix.getFixName());
            }
          }
        }
        if (all.isEmpty()) {
          err.println("Error: no RxFix modules are available");
          return EXIT_ERROR;
        }
        selection = all;
      } else {
        selection = parsed.fixes;
      }
      boolean preview = parsed.dryRun;
      List<DoctorRxFixReport> reports = engine.run(selection, preview);
      return printRxFixReport(selection, reports, preview, out);
    } catch (IllegalStateException | IllegalArgumentException e) {
      err.println("Error: " + e.getMessage());
      return EXIT_ERROR;
    }
  }

  /**
   * Run the curated CMS-integrity subset ({@code check-consistency}, #8207). Preview mode
   * ({@code --dry-run}) is the diagnostic: it reports real engine findings and never writes. Apply
   * mode (no {@code --dry-run}) runs the same modules for real, then re-verifies with a fresh
   * preview so the report proves the repairs.
   */
  static int runCheckConsistency(
      ParsedArgs parsed, Path installRoot, PrintStream out, PrintStream err) {
    DoctorRxFixEngine engine;
    try {
      engine = DoctorRxFixEngineLoader.load();
      engine.prepare(installRoot);
    } catch (IllegalStateException | IllegalArgumentException e) {
      err.println("Error: " + e.getMessage());
      return EXIT_ERROR;
    }
    List<String> selection = DoctorConsistencyModules.resolveAvailable(engine);
    if (selection.isEmpty()) {
      err.println("Error: no consistency fix modules are available on this install");
      return EXIT_ERROR;
    }
    try {
      List<DoctorRxFixReport> reports = engine.run(selection, parsed.dryRun);
      CheckConsistencyReport report =
          CheckConsistencyReport.fromReports(
              CHECK_CONSISTENCY_COMMAND, installRoot, parsed.dryRun, selection, reports);
      if (!parsed.dryRun) {
        List<DoctorRxFixReport> reverify = engine.run(selection, true);
        List<DoctorRxFixReport> merged =
            CheckConsistencyReport.mergeApplyFailures(reverify, reports);
        CheckConsistencyReport after =
            CheckConsistencyReport.fromReports(
                CHECK_CONSISTENCY_COMMAND, installRoot, true, selection, merged);
        printCheckConsistencyReport(report, after, parsed.verbose, out);
        return healthyExitCode(after.isHealthy());
      }
      printCheckConsistencyReport(report, null, parsed.verbose, out);
      return healthyExitCode(report.isHealthy());
    } catch (IllegalStateException | IllegalArgumentException e) {
      err.println("Error: " + e.getMessage());
      return EXIT_ERROR;
    }
  }

  static void printCheckConsistencyReport(
      CheckConsistencyReport report,
      CheckConsistencyReport reverified,
      boolean verbose,
      PrintStream out) {
    out.println("command=" + CHECK_CONSISTENCY_COMMAND);
    out.println("dry-run=" + report.isDryRun());
    out.println("checked=" + report.getCheckedFixes().size());
    out.println("issues=" + report.getIssueCount());
    out.println("fixable=" + report.getFixableCount());
    out.println("healthy=" + report.isHealthy());
    if (verbose) {
      for (String fix : report.getCheckedFixes()) {
        out.println("  checked " + fix);
      }
    }
    for (CheckConsistencyReport.Issue issue : report.getIssues()) {
      out.println(
          "  "
              + issue.getIssueId()
              + " [" + issue.getFixName() + "]"
              + " fixable=" + issue.isFixable()
              + " " + issue.getMessage());
    }
    if (reverified != null) {
      out.println("reverify-issues=" + reverified.getIssueCount());
      out.println("reverify-healthy=" + reverified.isHealthy());
      for (CheckConsistencyReport.Issue issue : reverified.getIssues()) {
        out.println(
            "  remaining "
                + issue.getIssueId()
                + " [" + issue.getFixName() + "]"
                + " " + issue.getMessage());
      }
    }
    // The RESULT line and the process exit code derive from the same predicate:
    // after an apply run the re-verification decides, otherwise the preview decides.
    boolean effectiveHealthy = reverified != null ? reverified.isHealthy() : report.isHealthy();
    if (effectiveHealthy) {
      out.println("RESULT:OK STEP:check-consistency");
    } else {
      out.println("RESULT:FAIL STEP:check-consistency DETAIL:integrity_findings");
    }
  }

  static int printRxFixReport(
      List<String> selection,
      List<DoctorRxFixReport> reports,
      boolean preview,
      PrintStream out) {
    int failed = countFailedResults(reports);
    out.println("command=" + RXFIX_COMMAND);
    out.println("dry-run=" + preview);
    out.println("selected=" + (selection == null ? 0 : selection.size()));
    out.println("reports=" + (reports == null ? 0 : reports.size()));
    out.println("failed=" + failed);
    printRxFixReports(reports, out);
    return healthyExitCode(failed == 0);
  }

  private static int countFailedResults(List<DoctorRxFixReport> reports) {
    if (reports == null) {
      return 0;
    }
    int failed = 0;
    for (DoctorRxFixReport report : reports) {
      if (report == null) {
        continue;
      }
      for (DoctorRxFixResult result : report.getResults()) {
        if (isFailureResult(result)) {
          failed++;
        }
      }
    }
    return failed;
  }

  private static boolean isFailureResult(DoctorRxFixResult result) {
    if (result == null) {
      return false;
    }
    String status = result.getStatus();
    String normalized = status == null ? "" : status.trim().toUpperCase(Locale.ROOT);
    return "FAILURE".equals(normalized);
  }

  private static void printRxFixReports(List<DoctorRxFixReport> reports, PrintStream out) {
    if (reports == null) {
      return;
    }
    for (DoctorRxFixReport report : reports) {
      if (report != null) {
        printRxFixReportEntry(report, out);
      }
    }
  }

  private static void printRxFixReportEntry(DoctorRxFixReport report, PrintStream out) {
    out.println("  fix=" + (report.getFixName() == null ? "" : report.getFixName()));
    for (DoctorRxFixResult result : report.getResults()) {
      if (result != null) {
        out.println(formatRxFixResult(result));
      }
    }
  }

  private static String formatRxFixResult(DoctorRxFixResult result) {
    String item = result.getItemId() == null ? "" : result.getItemId();
    String message = result.getMessage() == null ? "" : result.getMessage();
    return "    "
        + (result.getStatus() == null ? "" : result.getStatus())
        + (item.isBlank() ? "" : " item=" + item)
        + (message.isBlank() ? "" : " " + message);
  }

  static final class ParsedArgs {
    String installRoot;
    boolean dryRun;
    boolean verbose;
    boolean help;
    String command;
    /** Optional age filter for {@code clean-logs}; null when unset. */
    Duration olderThan;
    /** Default true for {@code clean-logs}. */
    boolean keepCurrent = true;
    /** True when the user passed {@code --keep-current} or {@code --no-keep-current}. */
    boolean keepCurrentExplicit;
    /** {@code check-logs} phase: all | startup | install. */
    String logPhase = CheckLogsCommand.PHASE_ALL;
    /** {@code check-logs} tail line count. */
    int logTailLines = CheckLogsCommand.DEFAULT_TAIL_LINES;
    /** {@code check-logs}: FAIL when startup server.log missing. */
    boolean requireStartupLogs;
    /** {@code check-logs}: FAIL when no install-phase logs present. */
    boolean requireInstallLogs;
    /** {@code rxfix}: selected fix operation names (repeatable via {@code --fix}). */
    List<String> fixes = new ArrayList<>();
    /** {@code rxfix}: select every available fix module. */
    boolean fixAll;
  }

  /**
   * Minimal argv parser (no external CLI library). Supports long options and {@code -v}/{@code
   * -h}. Global and command-specific options may appear before or after the command token.
   */
  static ParsedArgs parseArgs(String[] args) {
    ParsedArgs parsed = new ParsedArgs();
    if (args == null) {
      return parsed;
    }
    int index = 0;
    while (index < args.length) {
      index = parseToken(args, index, parsed);
    }
    return parsed;
  }

  private static int parseToken(String[] args, int index, ParsedArgs parsed) {
    String token = args[index];
    if (applyFlagOption(token, parsed)) {
      return index + 1;
    }
    if ("--install-root".equals(token)) {
      parsed.installRoot = requireArgValue(args, index, "--install-root requires a path argument");
      return index + 2;
    }
    if ("--older-than".equals(token)) {
      String value =
          requireArgValue(args, index, "--older-than requires a duration argument (e.g. 7d)");
      parsed.olderThan = CleanLogsCommand.parseOlderThan(value);
      return index + 2;
    }
    if ("--phase".equals(token)) {
      String value = requireArgValue(args, index, "--phase requires all|startup|install");
      parsed.logPhase = CheckLogsCommand.parsePhase(value);
      return index + 2;
    }
    if ("--tail-lines".equals(token)) {
      parsed.logTailLines = parseTailLines(args, index);
      return index + 2;
    }
    if ("--fix".equals(token)) {
      String raw = requireArgValue(args, index, "--fix requires a fix module name");
      parseFixNames(raw, parsed.fixes);
      return index + 2;
    }
    if (token.startsWith("-")) {
      throw new IllegalArgumentException("unknown option: " + token);
    }
    if (parsed.command == null) {
      parsed.command = token;
      return index + 1;
    }
    throw new IllegalArgumentException("unexpected argument: " + token);
  }

  private static boolean applyFlagOption(String token, ParsedArgs parsed) {
    if ("--help".equals(token) || "-h".equals(token)) {
      parsed.help = true;
      return true;
    }
    if ("--dry-run".equals(token)) {
      parsed.dryRun = true;
      return true;
    }
    if ("--verbose".equals(token) || "-v".equals(token)) {
      parsed.verbose = true;
      return true;
    }
    if ("--keep-current".equals(token)) {
      parsed.keepCurrent = true;
      parsed.keepCurrentExplicit = true;
      return true;
    }
    if ("--no-keep-current".equals(token)) {
      parsed.keepCurrent = false;
      parsed.keepCurrentExplicit = true;
      return true;
    }
    if ("--require-startup".equals(token)) {
      parsed.requireStartupLogs = true;
      return true;
    }
    if ("--require-install".equals(token)) {
      parsed.requireInstallLogs = true;
      return true;
    }
    if ("--all".equals(token)) {
      parsed.fixAll = true;
      return true;
    }
    return false;
  }

  private static String requireArgValue(String[] args, int index, String missingMessage) {
    if (index + 1 >= args.length) {
      throw new IllegalArgumentException(missingMessage);
    }
    return args[index + 1];
  }

  private static int parseTailLines(String[] args, int index) {
    String raw = requireArgValue(args, index, "--tail-lines requires a positive integer");
    int value;
    try {
      value = Integer.parseInt(raw);
    } catch (NumberFormatException e) {
      throw new IllegalArgumentException("--tail-lines must be an integer");
    }
    if (value < 1) {
      throw new IllegalArgumentException("--tail-lines must be >= 1");
    }
    return value;
  }

  private static void parseFixNames(String raw, List<String> fixes) {
    boolean added = false;
    for (String part : raw.split(",")) {
      String name = part.trim();
      if (!name.isEmpty()) {
        fixes.add(name);
        added = true;
      }
    }
    if (!added) {
      throw new IllegalArgumentException("--fix requires a non-blank fix module name");
    }
  }

  private static void printHelp(PrintStream stream) {
    stream.println("usage: perc-doctor [options] <command> [command-options]");
    stream.println();
    stream.println(
        "CMS Doctor — install diagnose + safe install-tree maintenance"
            + " (diagnose/health, clean-heap-dumps, clean-install-backups, clean-logs,"
            + " clean-temp, check-config, check-logs, check-consistency, fix-permissions,"
            + " rxfix, rxfix-list).");
    stream.println();
    stream.println("Options:");
    stream.println("  --install-root <path>  CMS install root (default: current working directory)");
    stream.println("  --dry-run              Report only; never delete or write");
    stream.println("  -v, --verbose          Print each candidate path / check detail");
    stream.println("  -h, --help             Show usage");
    stream.println();
    stream.println("Commands:");
    stream.println(
        "  diagnose, health       Read-only install checklist (layout, disk, config, Java,"
            + " log dirs); never deletes");
    stream.println("  clean-heap-dumps       Remove recursive *.hprof under install root");
    stream.println(
        "  clean-install-backups  Remove allowlisted installer/upgrade backups"
            + " (*.bak, *.backup, AppServer_backup_*.zip)");
    stream.println(
        "  clean-logs             Remove aged logs under known Jetty/CMS/DTS log dirs");
    stream.println(
        "  clean-temp             Remove files under known install temp/work dirs");
    stream.println(
        "  check-config           Read-only value/misconfig checks (server + repository props)");
    stream.println(
        "  check-logs             Read-only ERROR/FATAL scan of CMS install/startup logs"
            + " (server.log, InstallPackages, install, tablefactory)");
    stream.println(
        "  check-consistency      CMS-integrity diagnostics over the curated RxFix subset"
            + " (orphaned folders/items, broken relationships; --dry-run previews)");
    stream.println(
        "  check-startup-logs     Alias for check-logs");
    stream.println(
        "  fix-permissions        Report/fix allowlisted launcher + log-dir modes (POSIX)");
    stream.println(
        "  rxfix-list             List PSRxFix repository/DB fix-up modules");
    stream.println(
        "  rxfix                  Run PSRxFix repository/DB fixes for --fix <name> or --all"
            + " (--dry-run previews; without --dry-run applies)");
    stream.println();
    stream.println("rxfix options:");
    stream.println(
        "  --fix <name>           Fix module operation name (repeatable; comma-separated ok)");
    stream.println("  --all                  Select every available RxFix module");
    stream.println();
    stream.println("clean-logs options:");
    stream.println(
        "  --older-than <dur>     Only files older than duration (e.g. 7d, 24h, 30m)");
    stream.println(
        "  --keep-current         Never delete active current *.log/*.out (default)");
    stream.println(
        "  --no-keep-current      Allow deleting active current log basenames");
    stream.println();
    stream.println("check-logs options:");
    stream.println(
        "  --phase all|startup|install   Which log groups to scan (default: all)");
    stream.println(
        "  --tail-lines N                Max lines from end of each log (default: 4000)");
    stream.println(
        "  --require-startup             FAIL if jetty/base/logs/server.log is missing");
    stream.println(
        "  --require-install             FAIL if no install-phase logs are present");
    stream.println();
    stream.println("Examples:");
    stream.println("  perc-doctor --install-root /opt/Percussion -v diagnose");
    stream.println("  perc-doctor --install-root C:\\Percussion --dry-run health");
    stream.println("  perc-doctor --install-root /opt/Percussion --dry-run clean-heap-dumps");
    stream.println("  perc-doctor --install-root C:\\Percussion -v clean-heap-dumps");
    stream.println(
        "  perc-doctor --install-root /opt/Percussion --dry-run -v clean-install-backups");
    stream.println("  perc-doctor --install-root C:\\Percussion -v clean-install-backups");
    stream.println(
        "  perc-doctor --install-root /opt/Percussion --dry-run -v clean-logs --older-than 7d");
    stream.println(
        // mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #8272, same as #6924) — help-text Windows install-root example, not an OS path join; Path.resolve would corrupt the documented example.
        "  perc-doctor --install-root C:\\Percussion -v clean-logs --older-than 14d");
    stream.println(
        "  perc-doctor --install-root /opt/Percussion --dry-run -v clean-temp");
    stream.println("  perc-doctor --install-root C:\\Percussion -v clean-temp");
    stream.println(
        "  perc-doctor --install-root /opt/Percussion --dry-run -v check-config");
    stream.println("  perc-doctor --install-root C:\\Percussion -v check-config");
    stream.println(
        "  perc-doctor --install-root /opt/Percussion -v check-logs --require-startup");
    stream.println(
        // mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #8272, same as #6924) — help-text Windows install-root example, not an OS path join; Path.resolve would corrupt the documented example.
        "  perc-doctor --install-root C:\\Percussion -v check-logs --phase install");
    stream.println("  perc-doctor --install-root <path> --dry-run check-consistency");
    stream.println("  perc-doctor --install-root <path> check-consistency");
    stream.println(
        "  perc-doctor --install-root /opt/Percussion --dry-run -v fix-permissions");
    stream.println("  perc-doctor --install-root C:\\Percussion -v fix-permissions");
    stream.println("  perc-doctor --install-root <path> rxfix-list");
    stream.println("  perc-doctor --install-root <path> --dry-run rxfix --all");
    stream.println("  perc-doctor --install-root <path> rxfix --fix \"<fix name>\"");
  }

  static void printDiagnoseReport(DiagnoseReport report, boolean verbose, PrintStream out) {
    out.println("command=" + report.getCommand());
    out.println("install-root=" + report.getInstallRoot());
    out.println("dry-run=" + report.isDryRun());
    out.println("read-only=true");
    out.println("checks=" + report.getCheckCount());
    out.println("pass=" + report.getPassCount());
    out.println("warn=" + report.getWarnCount());
    out.println("fail=" + report.getFailCount());
    out.println("info=" + report.getInfoCount());
    out.println("healthy=" + report.isHealthy());
    if (verbose) {
      for (DiagnoseReport.Check c : report.getChecks()) {
        String pathPart = c.getPath() == null ? "" : " " + c.getPath();
        out.println("  " + c.getStatus() + " " + c.getId() + " " + c.getMessage() + pathPart);
      }
    } else if (report.getCheckCount() > 0) {
      out.println("(use -v/--verbose for checklist detail)");
    }
  }

  static void printReport(CleanReport report, boolean verbose, PrintStream out) {
    out.println("command=" + report.getCommand());
    out.println("install-root=" + report.getInstallRoot());
    out.println("dry-run=" + report.isDryRun());
    out.println("candidates=" + report.getCandidateCount());
    out.println("bytes=" + report.getTotalBytes());
    if (!report.isDryRun()) {
      out.println("deleted=" + report.getDeletedCount());
    }
    out.println("failed=" + report.getFailedCount());
    if (verbose) {
      for (CleanReport.Entry e : report.getEntries()) {
        String detail = e.getDetail() == null ? "" : " " + e.getDetail();
        out.println(
            "  " + e.getStatus() + " " + e.getSizeBytes() + " " + e.getPath() + detail);
      }
    } else if (report.isDryRun() && report.getCandidateCount() > 0) {
      out.println("(use -v/--verbose for path list)");
    }
  }

  static void printCheckConfigReport(CheckConfigReport report, boolean verbose, PrintStream out) {
    out.println("command=" + report.getCommand());
    out.println("install-root=" + report.getInstallRoot());
    out.println("dry-run=" + report.isDryRun());
    out.println("checks=" + report.getCheckCount());
    out.println("pass=" + report.getPassCount());
    out.println("warn=" + report.getWarnCount());
    out.println("fail=" + report.getFailCount());
    out.println("info=" + report.getInfoCount());
    out.println("healthy=" + report.isHealthy());
    if (verbose) {
      for (CheckConfigReport.Check c : report.getChecks()) {
        String pathPart = c.getPath() == null ? "" : " path=" + c.getPath();
        out.println("  " + c.getStatus() + " " + c.getId() + " " + c.getMessage() + pathPart);
      }
    } else if (report.getCheckCount() > 0) {
      out.println("(use -v/--verbose for check list)");
    }
  }

  static void printCheckLogsReport(CheckLogsReport report, boolean verbose, PrintStream out) {
    out.println("command=" + report.getCommand());
    out.println("install-root=" + report.getInstallRoot());
    out.println("dry-run=" + report.isDryRun());
    out.println("phase=" + report.getPhase());
    out.println("read-only=true");
    out.println("checks=" + report.getCheckCount());
    out.println("pass=" + report.getPassCount());
    out.println("skip=" + report.getSkipCount());
    out.println("warn=" + report.getWarnCount());
    out.println("fail=" + report.getFailCount());
    out.println("info=" + report.getInfoCount());
    out.println("healthy=" + report.isHealthy());
    if (!report.isHealthy()) {
      String match = report.firstFailMatch();
      if (match != null) {
        out.println("RESULT:FAIL STEP:check-logs DETAIL:server_log_errors MATCH:" + match);
      } else {
        out.println("RESULT:FAIL STEP:check-logs DETAIL:server_log_errors");
      }
    } else {
      out.println("RESULT:OK STEP:check-logs");
    }
    if (verbose) {
      for (CheckLogsReport.Check c : report.getChecks()) {
        String pathPart = c.getPath() == null ? "" : " path=" + c.getPath();
        String matchPart = c.getMatch() == null ? "" : " match=" + c.getMatch();
        out.println(
            "  " + c.getStatus() + " " + c.getId() + " " + c.getMessage() + pathPart + matchPart);
      }
    } else if (report.getCheckCount() > 0) {
      out.println("(use -v/--verbose for check list)");
    }
  }

  static void printFixPermissionsReport(
      FixPermissionsReport report, boolean verbose, PrintStream out) {
    out.println("command=" + report.getCommand());
    out.println("install-root=" + report.getInstallRoot());
    out.println("dry-run=" + report.isDryRun());
    out.println("candidates=" + report.getCandidateCount());
    if (report.isDryRun()) {
      out.println("would-fix=" + report.getWouldFixCount());
    } else {
      out.println("fixed=" + report.getFixedCount());
    }
    out.println("failed=" + report.getFailedCount());
    if (verbose) {
      for (FixPermissionsReport.Entry e : report.getEntries()) {
        String detail = e.getDetail() == null ? "" : " " + e.getDetail();
        out.println("  " + e.getStatus() + " " + e.getPath() + detail);
      }
    } else if (report.getCandidateCount() > 0) {
      out.println("(use -v/--verbose for path list)");
    }
  }
}
