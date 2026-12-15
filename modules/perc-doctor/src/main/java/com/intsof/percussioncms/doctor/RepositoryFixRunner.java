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

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Properties;
import java.util.concurrent.TimeUnit;

/**
 * Executes repository fix modules for {@code fix-repository}.
 *
 * <p>Preview runs never touch the database. Apply runs delegate to the CMS {@code
 * com.percussion.rxfix.PSRxFixCmd} runner in a child JVM on the CMS host (the legacy {@code
 * PSRxFixCmd} entrypoint is apply-only; {@code perc-doctor} is the unified entrypoint that adds
 * selection validation and {@code --dry-run} preview on top).
 */
public interface RepositoryFixRunner {

  /**
   * Run the selected fixes.
   *
   * @param installRoot CMS install root (resolved)
   * @param fixes selected catalog entries in run order; never empty
   * @param preview true for a dry-run preview (no database writes); false to apply
   * @return one report per fix, never null
   * @throws IllegalArgumentException when the install layout or repository config is unusable
   * @throws IOException on launch or I/O failures
   */
  List<RepositoryFixReport> run(
      Path installRoot, List<RepositoryFixCatalog.FixEntry> fixes, boolean preview)
      throws IOException;

  /** Result of one child process launch. */
  record ProcessResult(int exitCode, String output) {
    /**
     * Compact constructor.
     *
     * @param exitCode process exit code
     * @param output combined stdout/stderr, may be empty but never null
     */
    public ProcessResult {
      Objects.requireNonNull(output, "output");
    }
  }

  /**
   * Launches a child process. Separated for unit tests (production uses {@link ProcessBuilder}).
   */
  interface ProcessLauncher {
    /**
     * Launch and wait for completion.
     *
     * @param argv command line, never empty
     * @param workDir working directory
     * @return exit code plus combined output
     * @throws IOException on launch or I/O failures
     */
    ProcessResult launch(List<String> argv, Path workDir) throws IOException;
  }

  /**
   * Production runner: preview synthesizes would-run reports; apply launches the CMS {@code
   * PSRxFixCmd} runner in a child JVM with connection arguments derived from {@code
   * rxconfig/Installer/rxrepository.properties} (same mapping the installer {@code rxFix} Ant task
   * uses: {@code url = "jdbc:" + DB_DRIVER_NAME}, host/server/user/password/schema straight
   * from the properties).
   */
  final class ProcessRepositoryFixRunner implements RepositoryFixRunner {

    /** Main class of the legacy CMS RxFix runner. */
    static final String RXFIX_MAIN_CLASS = "com.percussion.rxfix.PSRxFixCmd";

    /** Relative path of the deployed server webapp under the install root. */
    static final String RXAPP_WAR_REL = "AppServer/server/rx/deploy/rxapp.ear/rxapp.war";

    /** Marker text the legacy runner logs when it cannot boot the repository connection. */
    static final String BOOT_FAILURE_MARKER = "Problem creating install beans";

    private final ProcessLauncher launcher;

    /** Creates a production runner using {@link ProcessBuilder}. */
    public ProcessRepositoryFixRunner() {
      this(ProcessRepositoryFixRunner::launchWithProcessBuilder);
    }

    /**
     * Creates a runner with a custom launcher (unit tests).
     *
     * @param launcher child process launcher; never null
     */
    public ProcessRepositoryFixRunner(ProcessLauncher launcher) {
      this.launcher = Objects.requireNonNull(launcher, "launcher");
    }

    @Override
    public List<RepositoryFixReport> run(
        Path installRoot, List<RepositoryFixCatalog.FixEntry> fixes, boolean preview)
        throws IOException {
      Objects.requireNonNull(installRoot, "installRoot");
      if (fixes == null || fixes.isEmpty()) {
        throw new IllegalArgumentException(FixRepositoryCommand.NO_SELECTION);
      }
      if (preview) {
        List<RepositoryFixReport> reports = new ArrayList<>();
        for (RepositoryFixCatalog.FixEntry fix : fixes) {
          reports.add(
              RepositoryFixReport.of(
                  fix.getOperation(),
                  true,
                  RepositoryFixReport.FixStatus.WOULD_RUN,
                  "Would run " + fix.getFixClass()));
        }
        return reports;
      }
      Properties repoProps = loadRepositoryProperties(installRoot);
      List<String> fixClasses = new ArrayList<>();
      for (RepositoryFixCatalog.FixEntry fix : fixes) {
        fixClasses.add(fix.getFixClass());
      }
      List<String> argv = buildArgv(installRoot, repoProps, fixClasses);
      ProcessResult result = launcher.launch(argv, installRoot);
      return toReports(fixes, result);
    }

    /**
     * Load and validate the repository properties needed to build the runner argv.
     *
     * <p>Refuses encrypted passwords: real installs store {@code PWD} encrypted (decrypted
     * server-side by {@code PSJdbcDbmsDef} with install key material), and {@code perc-doctor}
     * cannot decrypt it offline. Preview ({@code --dry-run}) still works; apply must run from
     * the server-side Doctor (Admin UI or REST), which uses the live decrypted datasource.
     *
     * <p>Encrypted detection mirrors the decryption predicate in {@code PSJdbcDbmsDef}: a
     * non-blank {@code PWD} is treated as encrypted whenever {@code PWD_ENCRYPTED} is omitted
     * ({@code null}) or {@code "Y"} (case-insensitive). An explicit {@code Y} (any case,
     * surrounding whitespace ignored) is refused even for a blank password — nobody encrypts
     * an empty password, and refusing is the safe direction for offline apply.
     *
     * @param installRoot CMS install root
     * @return loaded properties
     * @throws IllegalArgumentException when required keys are missing or the password is
     *     encrypted
     * @throws IOException when the file cannot be read
     */
    static Properties loadRepositoryProperties(Path installRoot) throws IOException {
      Path repoProps = installRoot.resolve(CheckConfigCommand.RXREPOSITORY_PROPERTIES_REL);
      if (!Files.isRegularFile(repoProps)) {
        throw new IllegalArgumentException(
            "Repository properties not found: " + CheckConfigCommand.RXREPOSITORY_PROPERTIES_REL);
      }
      Properties props = new Properties();
      try (InputStream in = Files.newInputStream(repoProps)) {
        props.load(in);
      }
      if (isEncryptedPassword(props.getProperty("PWD_ENCRYPTED"), props.getProperty("PWD"))) {
        throw new IllegalArgumentException(
            "Repository password is encrypted (PWD_ENCRYPTED=Y, or PWD set without"
                + " PWD_ENCRYPTED=N); perc-doctor cannot decrypt it offline. Preview with"
                + " --dry-run, then apply from the running server via the Admin Doctor UI"
                + " (System Tools > Doctor) or POST /services/doctor/preview|execute.");
      }
      requireKey(props, "DB_DRIVER_CLASS_NAME");
      requireKey(props, "DB_DRIVER_NAME");
      requireKey(props, "DB_SERVER");
      requireKey(props, "UID");
      requireKey(props, "DB_SCHEMA");
      return props;
    }

    /**
     * Decide whether a stored repository password must be treated as encrypted.
     *
     * <p>Mirrors the decryption predicate in {@code PSJdbcDbmsDef}: production attempts
     * decryption whenever the stored password is non-blank and {@code PWD_ENCRYPTED} is omitted
     * ({@code null}) or {@code "Y"} (case-insensitive, compared untrimmed). An explicit {@code
     * Y} (any case, surrounding whitespace ignored) is treated as encrypted even for a blank
     * password — nobody encrypts an empty password, and refusing offline apply is the safe
     * direction.
     *
     * @param encryptedFlag raw {@code PWD_ENCRYPTED} property value, {@code null} when omitted
     * @param password raw {@code PWD} property value, {@code null} when omitted
     * @return true when offline apply must be refused
     */
    static boolean isEncryptedPassword(String encryptedFlag, String password) {
      if (encryptedFlag != null && "Y".equalsIgnoreCase(encryptedFlag.trim())) {
        return true;
      }
      return encryptedFlag == null && password != null && !password.isBlank();
    }

    private static void requireKey(Properties props, String key) {
      String value = props.getProperty(key);
      if (value == null || value.isBlank()) {
        throw new IllegalArgumentException(
            "Repository property " + key + " is missing or blank; "
                + "run check-repository to diagnose the repository configuration");
      }
    }

    /**
     * Build the child JVM command line for the legacy runner.
     *
     * @param installRoot CMS install root
     * @param repoProps validated repository properties
     * @param fixClasses fix class names (legacy runner positional args)
     * @return argv starting with the java binary
     * @throws IllegalArgumentException when the deployed server layout is absent
     */
    static List<String> buildArgv(
        Path installRoot, Properties repoProps, List<String> fixClasses) {
      Path warDir = installRoot.resolve(RXAPP_WAR_REL);
      Path classesDir = warDir.resolve("WEB-INF/classes");
      Path libDir = warDir.resolve("WEB-INF/lib");
      if (!Files.isDirectory(classesDir) || !Files.isDirectory(libDir)) {
        throw new IllegalArgumentException(
            "CMS server deployment not found under install root (expected "
                + RXAPP_WAR_REL
                + "/WEB-INF/{classes,lib}); run fix-repository on a CMS host");
      }
      String javaBin = javaBinary();
      // JVM expands a trailing "/*" classpath entry itself (no shell needed).
      String classPath =
          classesDir + java.io.File.pathSeparator + libDir + java.io.File.separator + "*";
      List<String> argv = new ArrayList<>();
      argv.add(javaBin);
      argv.add("-cp");
      argv.add(classPath);
      argv.add(RXFIX_MAIN_CLASS);
      // Legacy PSParseArguments "-name value" pairs; same mapping as the installer rxFix task.
      addArg(argv, "driver", repoProps.getProperty("DB_DRIVER_CLASS_NAME").trim());
      addArg(argv, "url", "jdbc:" + repoProps.getProperty("DB_DRIVER_NAME").trim());
      addArg(argv, "host", repoProps.getProperty("DB_SERVER").trim());
      String dbName = repoProps.getProperty("DB_NAME");
      addArg(argv, "name", dbName == null ? "" : dbName.trim());
      addArg(argv, "user", repoProps.getProperty("UID").trim());
      String password = repoProps.getProperty("PWD");
      addArg(argv, "password", password == null ? "" : password);
      addArg(argv, "schema", repoProps.getProperty("DB_SCHEMA").trim());
      argv.addAll(fixClasses);
      return argv;
    }

    private static void addArg(List<String> argv, String name, String value) {
      argv.add("-" + name);
      argv.add(value);
    }

    /** Resolve the java launcher binary from {@code java.home} (portable Windows/Unix). */
    static String javaBinary() {
      String exe =
          System.getProperty("os.name", "").toLowerCase(Locale.ROOT).contains("win")
              ? "java.exe"
              : "java";
      return Path.of(System.getProperty("java.home"), "bin", exe).toString();
    }

    private static List<RepositoryFixReport> toReports(
        List<RepositoryFixCatalog.FixEntry> fixes, ProcessResult result) {
      String excerpt = tailLines(result.output(), 20);
      List<RepositoryFixReport> reports = new ArrayList<>();
      for (RepositoryFixCatalog.FixEntry fix : fixes) {
        RepositoryFixReport.FixStatus status = classify(result);
        String line =
            status == RepositoryFixReport.FixStatus.OK
                ? "Applied " + fix.getFixClass() + " (exit=" + result.exitCode() + ")"
                : "Runner failed (exit=" + result.exitCode() + "): " + excerpt;
        reports.add(new RepositoryFixReport(fix.getOperation(), false, status, List.of(line)));
      }
      return reports;
    }

    private static RepositoryFixReport.FixStatus classify(ProcessResult result) {
      if (result.exitCode() != 0) {
        return RepositoryFixReport.FixStatus.FAILED;
      }
      if (result.output().contains(BOOT_FAILURE_MARKER)) {
        return RepositoryFixReport.FixStatus.FAILED;
      }
      return RepositoryFixReport.FixStatus.OK;
    }

    private static String tailLines(String output, int maxLines) {
      String[] lines = output.split("\r?\n");
      if (lines.length <= maxLines) {
        return output.trim();
      }
      StringBuilder tail = new StringBuilder();
      for (int i = lines.length - maxLines; i < lines.length; i++) {
        if (tail.length() > 0) {
          tail.append('\n');
        }
        tail.append(lines[i]);
      }
      return tail.toString();
    }

    /**
     * Launch the legacy runner, capturing combined output to a temp file.
     *
     * <p>File redirect (not a blocked reader thread) keeps the 20-minute {@code waitFor}
     * reachable even when the child holds its output open: on timeout the child is destroyed
     * and the capture file is deleted.
     *
     * <p>Package-visible for direct unit tests (real process capture without a CMS host).
     */
    static ProcessResult launchWithProcessBuilder(List<String> argv, Path workDir)
        throws IOException {
      return launchWithProcessBuilder(argv, workDir, 20, TimeUnit.MINUTES);
    }

    /**
     * Timeout-injectable launch used by {@link #launchWithProcessBuilder(List, Path)} and by
     * unit tests that prove the timeout path with a fast hung-process probe.
     *
     * <p>After a forced destroy the child is briefly awaited before the capture file is
     * deleted: on Windows deleting a file still held open by a terminating child fails, which
     * used to leak {@code perc-doctor-rxfix-*.log} temp files on every timeout. The delete
     * itself is retried so a slow filesystem release still converges instead of leaking.
     *
     * @param argv command line, never empty
     * @param workDir working directory
     * @param timeout maximum wait for normal child exit
     * @param unit timeout unit
     * @return exit code plus combined output
     * @throws IOException on launch or I/O failures, on interrupt, or on timeout (the child
     *     has been forcibly destroyed first)
     */
    static ProcessResult launchWithProcessBuilder(
        List<String> argv, Path workDir, long timeout, TimeUnit unit) throws IOException {
      Path capture = Files.createTempFile("perc-doctor-rxfix-", ".log");
      try {
        ProcessBuilder builder = new ProcessBuilder(argv);
        builder.directory(workDir.toFile());
        builder.redirectErrorStream(true);
        builder.redirectOutput(capture.toFile());
        Process process = builder.start();
        boolean finished;
        try {
          finished = process.waitFor(timeout, unit);
        } catch (InterruptedException e) {
          Thread.currentThread().interrupt();
          destroyAndAwaitExit(process);
          throw new IOException("Repository fix runner interrupted", e);
        }
        if (!finished) {
          destroyAndAwaitExit(process);
          throw new IOException(
              "Repository fix runner timed out after "
                  + timeout
                  + " "
                  + unit.name().toLowerCase(Locale.ROOT));
        }
        String output = Files.readString(capture, StandardCharsets.UTF_8);
        return new ProcessResult(process.exitValue(), output);
      } finally {
        // Best-effort temp cleanup: never mask the runner outcome.
        deleteCaptureBestEffort(capture);
      }
    }

    /**
     * Forcibly destroy a runaway child and briefly await its exit so its redirected-output
     * handle is released before the capture file is deleted (Windows delete race).
     *
     * @param process the runaway child, never null
     */
    private static void destroyAndAwaitExit(Process process) {
      process.destroyForcibly();
      try {
        process.waitFor(5, TimeUnit.SECONDS);
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
      }
    }

    /**
     * Delete a launcher capture file, retrying briefly: a terminating child (or a slow
     * filesystem handle release, notably on Windows) can make the first attempt fail.
     *
     * @param capture temp capture file, never null
     */
    private static void deleteCaptureBestEffort(Path capture) {
      for (int attempt = 0; attempt < 3; attempt++) {
        try {
          Files.deleteIfExists(capture);
          return;
        } catch (IOException cleanupFailure) {
          // ignored - the capture file is in the system temp dir; retry after a beat.
        }
        try {
          Thread.sleep(200);
        } catch (InterruptedException e) {
          Thread.currentThread().interrupt();
          return;
        }
      }
    }
  }
}
