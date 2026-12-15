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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Properties;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class FixRepositoryCommandTest {

  @TempDir Path tempDir;

  /** Records runner invocations without touching a database. */
  private static final class FakeRunner implements RepositoryFixRunner {
    Path lastRoot;
    List<RepositoryFixCatalog.FixEntry> lastFixes;
    boolean lastPreview;
    final List<RepositoryFixReport> reports = new ArrayList<>();

    @Override
    public List<RepositoryFixReport> run(
        Path installRoot, List<RepositoryFixCatalog.FixEntry> fixes, boolean preview) {
      lastRoot = installRoot;
      lastFixes = new ArrayList<>(fixes);
      lastPreview = preview;
      List<RepositoryFixReport> out = new ArrayList<>();
      for (RepositoryFixCatalog.FixEntry fix : fixes) {
        out.add(
            RepositoryFixReport.of(
                fix.getOperation(), preview, RepositoryFixReport.FixStatus.WOULD_RUN, "fake"));
      }
      return out;
    }
  }

  private static final String REPO_PROPS =
      "UID=sa\n"
          + "PWD=\n"
          + "DB_SERVER=file:../../Repository/CMDB\n"
          + "DB_SCHEMA=PUBLIC\n"
          + "DB_BACKEND=H2\n"
          + "DB_DRIVER_NAME=h2\n"
          + "DB_DRIVER_CLASS_NAME=org.h2.Driver\n"
          + "DB_NAME=\n";

  private Path installRootWithRepoProps() throws Exception {
    return installRootWithRepoProps("", "");
  }

  private Path installRootWithRepoProps(String pwd, String extraLines) throws Exception {
    String body = REPO_PROPS.replace("PWD=\n", "PWD=" + pwd + "\n") + extraLines;
    Path installer = Files.createDirectories(tempDir.resolve("rxconfig").resolve("Installer"));
    Files.write(
        installer.resolve("rxrepository.properties"),
        body.getBytes(StandardCharsets.UTF_8));
    // Deployed server layout the production launcher requires.
    Path webInf =
        Files.createDirectories(
            tempDir
                .resolve("AppServer/server/rx/deploy/rxapp.ear/rxapp.war/WEB-INF"));
    Files.createDirectories(webInf.resolve("classes"));
    Files.createDirectories(webInf.resolve("lib"));
    return tempDir;
  }

  @Test
  void previewDelegatesSelectionToRunner() throws Exception {
    FakeRunner runner = new FakeRunner();

    List<RepositoryFixReport> reports =
        FixRepositoryCommand.execute(
            tempDir, true, List.of("Fix the next number", "Fix ACLs"), false, runner);

    assertEquals(2, reports.size());
    assertTrue(runner.lastPreview);
    assertEquals(tempDir.toAbsolutePath().normalize(), runner.lastRoot.toAbsolutePath().normalize());
    assertEquals(
        List.of("Fix the next number", "Fix ACLs"),
        runner.lastFixes.stream().map(RepositoryFixCatalog.FixEntry::getOperation).toList());
    assertTrue(
        reports.stream().allMatch(r -> r.getStatus()
            == RepositoryFixReport.FixStatus.WOULD_RUN && r.isPreview()));
  }

  @Test
  void runAllCoversEntireCatalog() throws Exception {
    FakeRunner runner = new FakeRunner();

    List<RepositoryFixReport> reports =
        FixRepositoryCommand.execute(tempDir, true, List.of(), true, runner);

    assertEquals(RepositoryFixCatalog.entries().size(), reports.size());
    assertEquals(RepositoryFixCatalog.entries().size(), runner.lastFixes.size());
  }

  @Test
  void unknownFixIsRejectedBeforeRunner() {
    FakeRunner runner = new FakeRunner();
    assertThrows(
        IllegalArgumentException.class,
        () -> FixRepositoryCommand.execute(
            tempDir, true, List.of("Fix the next number", "Bogus fix"), false, runner));
    assertTrue(runner.lastFixes == null, "runner must not run for an unknown selection");
  }

  @Test
  void emptySelectionIsRejected() {
    FakeRunner runner = new FakeRunner();
    assertThrows(
        IllegalArgumentException.class,
        () -> FixRepositoryCommand.execute(tempDir, true, List.of(), false, runner));
    assertThrows(
        IllegalArgumentException.class,
        () -> FixRepositoryCommand.execute(tempDir, true, null, false, runner));
  }

  @Test
  void productionPreviewSynthesizesWouldRunWithoutLaunching() throws Exception {
    RepositoryFixRunner.ProcessLauncher exploding =
        (argv, workDir) -> {
          throw new AssertionError("preview must not launch a process");
        };
    RepositoryFixRunner runner =
        new RepositoryFixRunner.ProcessRepositoryFixRunner(exploding);

    List<RepositoryFixReport> reports =
        FixRepositoryCommand.execute(
            tempDir, true, List.of("Fix the next number"), false, runner);

    assertEquals(1, reports.size());
    assertEquals(RepositoryFixReport.FixStatus.WOULD_RUN, reports.get(0).getStatus());
    assertTrue(reports.get(0).isPreview());
  }

  @Test
  void productionApplyBuildsLegacyRunnerArgv() throws Exception {
    Path root = installRootWithRepoProps();
    List<List<String>> launched = new ArrayList<>();
    RepositoryFixRunner.ProcessLauncher capturing =
        (argv, workDir) -> {
          launched.add(new ArrayList<>(argv));
          return new RepositoryFixRunner.ProcessResult(0, "Fix: Foo\nOK");
        };
    RepositoryFixRunner runner =
        new RepositoryFixRunner.ProcessRepositoryFixRunner(capturing);

    List<RepositoryFixReport> reports =
        FixRepositoryCommand.execute(root, false, List.of("Fix the next number"), false, runner);

    assertEquals(1, launched.size());
    List<String> argv = launched.get(0);
    assertTrue(argv.get(0).endsWith("java") || argv.get(0).endsWith("java.exe"));
    assertTrue(argv.contains("com.percussion.rxfix.PSRxFixCmd"));
    assertTrue(argv.contains("com.percussion.rxfix.dbfixes.PSFixNextNumberTable"));
    assertEquals("org.h2.Driver", argvValue(argv, "-driver"));
    assertEquals("jdbc:h2", argvValue(argv, "-url"));
    assertEquals("file:../../Repository/CMDB", argvValue(argv, "-host"));
    assertEquals("sa", argvValue(argv, "-user"));
    assertEquals("PUBLIC", argvValue(argv, "-schema"));
    assertEquals(1, reports.size());
    assertEquals(RepositoryFixReport.FixStatus.OK, reports.get(0).getStatus());
    assertFalse(reports.get(0).isPreview());
  }

  @Test
  void productionApplyMapsRunnerFailure() throws Exception {
    Path root = installRootWithRepoProps();
    RepositoryFixRunner.ProcessLauncher failing =
        (argv, workDir) ->
            new RepositoryFixRunner.ProcessResult(
                0, "Problem creating install beans: bad url");
    RepositoryFixRunner runner =
        new RepositoryFixRunner.ProcessRepositoryFixRunner(failing);

    List<RepositoryFixReport> reports =
        FixRepositoryCommand.execute(root, false, List.of("Fix the next number"), false, runner);

    assertEquals(RepositoryFixReport.FixStatus.FAILED, reports.get(0).getStatus());
  }

  @Test
  void productionApplyMapsNonZeroExit() throws Exception {
    Path root = installRootWithRepoProps();
    RepositoryFixRunner.ProcessLauncher crashing =
        (argv, workDir) -> new RepositoryFixRunner.ProcessResult(1, "boom");
    RepositoryFixRunner runner =
        new RepositoryFixRunner.ProcessRepositoryFixRunner(crashing);

    List<RepositoryFixReport> reports =
        FixRepositoryCommand.execute(root, false, List.of("Fix the next number"), false, runner);

    assertEquals(RepositoryFixReport.FixStatus.FAILED, reports.get(0).getStatus());
  }

  @Test
  void productionApplyWithoutServerLayoutIsRejected() throws Exception {
    // No AppServer deployment layout under this root.
    Path installer =
        Files.createDirectories(tempDir.resolve("rxconfig").resolve("Installer"));
    Files.write(
        installer.resolve("rxrepository.properties"),
        REPO_PROPS.getBytes(StandardCharsets.UTF_8));
    RepositoryFixRunner runner = new RepositoryFixRunner.ProcessRepositoryFixRunner();

    assertThrows(
        IllegalArgumentException.class,
        () -> FixRepositoryCommand.execute(
            tempDir, false, List.of("Fix the next number"), false, runner));
  }

  @Test
  void productionPreviewRequiresNothingButInstallRoot() throws Exception {
    // Preview works without repository properties or server layout (no database I/O).
    RepositoryFixRunner runner = new RepositoryFixRunner.ProcessRepositoryFixRunner();

    List<RepositoryFixReport> reports =
        FixRepositoryCommand.execute(tempDir, true, List.of("Fix ACLs"), false, runner);

    assertEquals(1, reports.size());
    assertEquals(RepositoryFixReport.FixStatus.WOULD_RUN, reports.get(0).getStatus());
  }

  @Test
  void productionApplyRefusesEncryptedPassword() throws Exception {
    Path installer =
        Files.createDirectories(tempDir.resolve("rxconfig").resolve("Installer"));
    Files.write(
        installer.resolve("rxrepository.properties"),
        (REPO_PROPS + "PWD_ENCRYPTED=Y\n").getBytes(StandardCharsets.UTF_8));
    RepositoryFixRunner runner = new RepositoryFixRunner.ProcessRepositoryFixRunner();

    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> FixRepositoryCommand.execute(
                tempDir, false, List.of("Fix the next number"), false, runner));

    assertTrue(ex.getMessage().contains("encrypted"));
  }

  @Test
  void encryptedPasswordExplicitFlagIsRefused() throws Exception {
    Path root = installRootWithRepoProps("s3cr3t-ciphertext", "PWD_ENCRYPTED=Y\n");

    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                RepositoryFixRunner.ProcessRepositoryFixRunner.loadRepositoryProperties(
                    root));

    assertTrue(ex.getMessage().contains("encrypted"));
  }

  @Test
  void encryptedPasswordOmittedFlagIsRefused() throws Exception {
    // PSJdbcDbmsDef treats a non-blank PWD with PWD_ENCRYPTED omitted as encrypted.
    Path root = installRootWithRepoProps("s3cr3t-ciphertext", "");

    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                RepositoryFixRunner.ProcessRepositoryFixRunner.loadRepositoryProperties(
                    root));

    assertTrue(ex.getMessage().contains("encrypted"));
  }

  @Test
  void encryptedPasswordPaddedFlagIsRefused() throws Exception {
    Path root = installRootWithRepoProps("s3cr3t-ciphertext", "PWD_ENCRYPTED=Y \n");

    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                RepositoryFixRunner.ProcessRepositoryFixRunner.loadRepositoryProperties(
                    root));

    assertTrue(ex.getMessage().contains("encrypted"));
  }

  @Test
  void plaintextPasswordExplicitNIsAllowed() throws Exception {
    Path root = installRootWithRepoProps("sa-password", "PWD_ENCRYPTED=N\n");

    Properties loaded =
        RepositoryFixRunner.ProcessRepositoryFixRunner.loadRepositoryProperties(root);

    assertEquals("sa-password", loaded.getProperty("PWD"));
  }

  @Test
  void blankPasswordWithoutFlagIsAllowed() throws Exception {
    Path root = installRootWithRepoProps();

    Properties loaded =
        RepositoryFixRunner.ProcessRepositoryFixRunner.loadRepositoryProperties(root);

    assertEquals("", loaded.getProperty("PWD"));
  }

  @Test
  void productionPreviewWorksOnEncryptedInstall() throws Exception {
    Path installer =
        Files.createDirectories(tempDir.resolve("rxconfig").resolve("Installer"));
    Files.write(
        installer.resolve("rxrepository.properties"),
        (REPO_PROPS + "PWD_ENCRYPTED=Y\n").getBytes(StandardCharsets.UTF_8));
    RepositoryFixRunner runner = new RepositoryFixRunner.ProcessRepositoryFixRunner();

    List<RepositoryFixReport> reports =
        FixRepositoryCommand.execute(
            tempDir, true, List.of("Fix the next number"), false, runner);

    assertEquals(1, reports.size());
    assertEquals(RepositoryFixReport.FixStatus.WOULD_RUN, reports.get(0).getStatus());
  }

  @Test
  void realLauncherCapturesProcessOutput() throws Exception {
    List<String> argv =
        List.of(
            RepositoryFixRunner.ProcessRepositoryFixRunner.javaBinary(), "-version");

    RepositoryFixRunner.ProcessResult result =
        RepositoryFixRunner.ProcessRepositoryFixRunner.launchWithProcessBuilder(
            argv, tempDir);

    assertEquals(0, result.exitCode());
    assertTrue(result.output().toLowerCase(java.util.Locale.ROOT).contains("version"));
  }

  @Test
  void launcherTimeoutKillsHungProcessAndCleansCapture() throws Exception {
    List<String> argv =
        List.of(
            RepositoryFixRunner.ProcessRepositoryFixRunner.javaBinary(),
            "-cp",
            System.getProperty("java.class.path"),
            HungProcessProbe.class.getName());
    Path systemTemp = Path.of(System.getProperty("java.io.tmpdir"));
    Set<Path> capturesBefore = rxFixCaptures(systemTemp);

    long startNanos = System.nanoTime();
    IOException timeout =
        assertThrows(
            IOException.class,
            () ->
                RepositoryFixRunner.ProcessRepositoryFixRunner.launchWithProcessBuilder(
                    argv, tempDir, 2, TimeUnit.SECONDS));
    long elapsedMillis = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startNanos);

    assertTrue(
        timeout.getMessage().toLowerCase(Locale.ROOT).contains("timed out"),
        "timeout must report, not mask: " + timeout.getMessage());
    assertTrue(
        elapsedMillis < 30_000,
        "hung child must be killed promptly, took " + elapsedMillis + "ms");
    Set<Path> capturesAfter = rxFixCaptures(systemTemp);
    assertTrue(
        capturesBefore.containsAll(capturesAfter),
        "timeout must not leak perc-doctor-rxfix capture files: " + capturesAfter);
  }

  private static Set<Path> rxFixCaptures(Path systemTemp) throws IOException {
    try (var stream = Files.list(systemTemp)) {
      Set<Path> found = new HashSet<>();
      stream
          .filter(p -> p.getFileName().toString().startsWith("perc-doctor-rxfix-"))
          .forEach(found::add);
      return found;
    }
  }

  @Test
  void missingInstallRootIsUsageError() {
    FakeRunner runner = new FakeRunner();
    assertThrows(
        IllegalArgumentException.class,
        () -> FixRepositoryCommand.execute(
            tempDir.resolve("nope"), true, List.of("Fix ACLs"), false, runner));
  }

  private static String argvValue(List<String> argv, String name) throws IOException {
    int at = argv.indexOf(name);
    if (at < 0 || at + 1 >= argv.size()) {
      throw new IOException("missing argv pair: " + name);
    }
    return argv.get(at + 1);
  }
}
