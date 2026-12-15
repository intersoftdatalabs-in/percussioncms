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
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class DoctorCliTest {

  @TempDir Path tempDir;

  @Test
  void dryRunViaCliDoesNotDelete() throws Exception {
    Path root = Files.createDirectories(tempDir.resolve("install"));
    Path dump = root.resolve("a.hprof");
    Files.write(dump, "abc".getBytes(StandardCharsets.UTF_8));

    ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
    int code =
        DoctorCli.run(
            new String[] {
              "--install-root", root.toString(), "--dry-run", "-v", "clean-heap-dumps"
            },
            new PrintStream(outBuf, true, StandardCharsets.UTF_8),
            new PrintStream(errBuf, true, StandardCharsets.UTF_8));

    assertEquals(DoctorCli.EXIT_OK, code);
    assertTrue(Files.exists(dump));
    String out = outBuf.toString(StandardCharsets.UTF_8);
    assertTrue(out.contains("dry-run=true"));
    assertTrue(out.contains("candidates=1"));
    assertTrue(out.contains("WOULD_DELETE"));
  }

  @Test
  void applyViaCliDeletesHeapDumps() throws Exception {
    Path root = Files.createDirectories(tempDir.resolve("install2"));
    Path dump = root.resolve("b.hprof");
    Files.write(dump, "xyz".getBytes(StandardCharsets.UTF_8));

    ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
    int code =
        DoctorCli.run(
            new String[] {"--install-root", root.toString(), "clean-heap-dumps"},
            new PrintStream(outBuf, true, StandardCharsets.UTF_8),
            new PrintStream(errBuf, true, StandardCharsets.UTF_8));

    assertEquals(DoctorCli.EXIT_OK, code);
    assertFalse(Files.exists(dump));
    String out = outBuf.toString(StandardCharsets.UTF_8);
    assertTrue(out.contains("deleted=1"));
  }

  @Test
  void missingCommandIsUsageError() {
    ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
    int code =
        DoctorCli.run(
            new String[] {"--dry-run"},
            new PrintStream(outBuf, true, StandardCharsets.UTF_8),
            new PrintStream(errBuf, true, StandardCharsets.UTF_8));
    assertEquals(DoctorCli.EXIT_USAGE, code);
  }

  @Test
  void checkLogsViaCliFailsOnServerError() throws Exception {
    Path root = Files.createDirectories(tempDir.resolve("install-check-logs"));
    Path log =
        Files.createDirectories(root.resolve("jetty").resolve("base").resolve("logs"))
            .resolve("server.log");
    Files.writeString(log, "INFO ok\nERROR [x] bad\n", StandardCharsets.UTF_8);

    ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
    int code =
        DoctorCli.run(
            new String[] {
              "--install-root",
              root.toString(),
              "-v",
              "check-logs",
              "--phase",
              "startup",
              "--require-startup"
            },
            new PrintStream(outBuf, true, StandardCharsets.UTF_8),
            new PrintStream(errBuf, true, StandardCharsets.UTF_8));

    assertEquals(DoctorCli.EXIT_ERROR, code);
    String out = outBuf.toString(StandardCharsets.UTF_8);
    assertTrue(out.contains("healthy=false"));
    assertTrue(out.contains("RESULT:FAIL STEP:check-logs"));
    assertTrue(out.contains("ERROR"));
  }

  @Test
  void checkLogsViaCliCleanExitOk() throws Exception {
    Path root = Files.createDirectories(tempDir.resolve("install-check-logs-ok"));
    Path log =
        Files.createDirectories(root.resolve("jetty").resolve("base").resolve("logs"))
            .resolve("server.log");
    Files.writeString(log, "INFO [Server] Started\n", StandardCharsets.UTF_8);

    ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
    int code =
        DoctorCli.run(
            new String[] {
              "--install-root", root.toString(), "check-logs", "--phase", "startup"
            },
            new PrintStream(outBuf, true, StandardCharsets.UTF_8),
            new PrintStream(errBuf, true, StandardCharsets.UTF_8));

    assertEquals(DoctorCli.EXIT_OK, code);
    assertTrue(outBuf.toString(StandardCharsets.UTF_8).contains("RESULT:OK STEP:check-logs"));
  }

  @Test
  void unknownOptionIsUsageError() {
    ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
    int code =
        DoctorCli.run(
            new String[] {"--not-a-real-flag", "clean-heap-dumps"},
            new PrintStream(outBuf, true, StandardCharsets.UTF_8),
            new PrintStream(errBuf, true, StandardCharsets.UTF_8));
    assertEquals(DoctorCli.EXIT_USAGE, code);
  }

  @Test
  void unknownCommandIsUsageError() {
    ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
    int code =
        DoctorCli.run(
            new String[] {"clean-everything"},
            new PrintStream(outBuf, true, StandardCharsets.UTF_8),
            new PrintStream(errBuf, true, StandardCharsets.UTF_8));
    assertEquals(DoctorCli.EXIT_USAGE, code);
  }

  @Test
  void missingInstallRootIsError() {
    Path missing = tempDir.resolve("gone");
    ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
    int code =
        DoctorCli.run(
            new String[] {
              "--install-root", missing.toString(), "--dry-run", "clean-heap-dumps"
            },
            new PrintStream(outBuf, true, StandardCharsets.UTF_8),
            new PrintStream(errBuf, true, StandardCharsets.UTF_8));
    assertEquals(DoctorCli.EXIT_ERROR, code);
    assertTrue(errBuf.toString(StandardCharsets.UTF_8).toLowerCase().contains("install root"));
  }

  @Test
  void cleanInstallBackupsDryRunViaCliDoesNotDelete() throws Exception {
    Path root = Files.createDirectories(tempDir.resolve("install-bak"));
    Path bak = root.resolve("config.properties.backup");
    Path zip = root.resolve("AppServer_backup_20260101.zip");
    Files.writeString(bak, "bak");
    Files.write(zip, "zip".getBytes(StandardCharsets.UTF_8));

    ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
    int code =
        DoctorCli.run(
            new String[] {
              "--install-root", root.toString(), "--dry-run", "-v", "clean-install-backups"
            },
            new PrintStream(outBuf, true, StandardCharsets.UTF_8),
            new PrintStream(errBuf, true, StandardCharsets.UTF_8));

    assertEquals(DoctorCli.EXIT_OK, code);
    assertTrue(Files.exists(bak));
    assertTrue(Files.exists(zip));
    String out = outBuf.toString(StandardCharsets.UTF_8);
    assertTrue(out.contains("command=clean-install-backups"));
    assertTrue(out.contains("dry-run=true"));
    assertTrue(out.contains("candidates=2"));
    assertTrue(out.contains("WOULD_DELETE"));
  }

  @Test
  void cleanInstallBackupsApplyViaCliDeletesAllowlistedOnly() throws Exception {
    Path root = Files.createDirectories(tempDir.resolve("install-bak-apply"));
    Path bak = root.resolve("x.bak");
    Path keep = root.resolve("server.log");
    Files.writeString(bak, "bak");
    Files.writeString(keep, "log");

    ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
    int code =
        DoctorCli.run(
            new String[] {"--install-root", root.toString(), "clean-install-backups"},
            new PrintStream(outBuf, true, StandardCharsets.UTF_8),
            new PrintStream(errBuf, true, StandardCharsets.UTF_8));

    assertEquals(DoctorCli.EXIT_OK, code);
    assertFalse(Files.exists(bak));
    assertTrue(Files.exists(keep));
    String out = outBuf.toString(StandardCharsets.UTF_8);
    assertTrue(out.contains("deleted=1"));
  }

  @Test
  void cleanLogsDryRunViaCliDoesNotDelete() throws Exception {
    Path root = Files.createDirectories(tempDir.resolve("install-logs"));
    Path logs =
        Files.createDirectories(root.resolve("jetty").resolve("base").resolve("logs"));
    Path current = logs.resolve("server.log");
    Path rolled = logs.resolve("server-2020-01-01-1.log");
    Files.writeString(current, "cur");
    Files.writeString(rolled, "old");
    Files.setLastModifiedTime(
        rolled, java.nio.file.attribute.FileTime.from(java.time.Instant.now().minusSeconds(86400L * 30)));

    ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
    int code =
        DoctorCli.run(
            new String[] {
              "--install-root",
              root.toString(),
              "--dry-run",
              "-v",
              "clean-logs",
              "--older-than",
              "7d"
            },
            new PrintStream(outBuf, true, StandardCharsets.UTF_8),
            new PrintStream(errBuf, true, StandardCharsets.UTF_8));

    assertEquals(DoctorCli.EXIT_OK, code);
    assertTrue(Files.exists(current));
    assertTrue(Files.exists(rolled));
    String out = outBuf.toString(StandardCharsets.UTF_8);
    assertTrue(out.contains("command=clean-logs"));
    assertTrue(out.contains("dry-run=true"));
    assertTrue(out.contains("WOULD_DELETE"));
  }

  @Test
  void cleanLogsApplyViaCliKeepsCurrentDeletesAgedRolled() throws Exception {
    Path root = Files.createDirectories(tempDir.resolve("install-logs-apply"));
    Path logs =
        Files.createDirectories(root.resolve("jetty").resolve("base").resolve("logs"));
    Path current = logs.resolve("server.log");
    Path rolled = logs.resolve("server-2020-02-02-1.log");
    Files.writeString(current, "cur");
    Files.writeString(rolled, "old");
    Files.setLastModifiedTime(
        rolled, java.nio.file.attribute.FileTime.from(java.time.Instant.now().minusSeconds(86400L * 30)));
    Files.setLastModifiedTime(
        current, java.nio.file.attribute.FileTime.from(java.time.Instant.now().minusSeconds(86400L * 30)));

    ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
    int code =
        DoctorCli.run(
            new String[] {
              "--install-root", root.toString(), "clean-logs", "--older-than", "7d"
            },
            new PrintStream(outBuf, true, StandardCharsets.UTF_8),
            new PrintStream(errBuf, true, StandardCharsets.UTF_8));

    assertEquals(DoctorCli.EXIT_OK, code);
    assertTrue(Files.exists(current), "keep-current default retains server.log");
    assertFalse(Files.exists(rolled));
    String out = outBuf.toString(StandardCharsets.UTF_8);
    assertTrue(out.contains("deleted=1"));
  }

  @Test
  void cleanLogsInvalidOlderThanIsUsageError() {
    ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
    int code =
        DoctorCli.run(
            new String[] {"clean-logs", "--older-than", "not-a-duration"},
            new PrintStream(outBuf, true, StandardCharsets.UTF_8),
            new PrintStream(errBuf, true, StandardCharsets.UTF_8));
    assertEquals(DoctorCli.EXIT_USAGE, code);
  }

  @Test
  void diagnoseViaCliIsReadOnlyAndPrintsReportShape() throws Exception {
    Path root = Files.createDirectories(tempDir.resolve("install-diagnose"));
    Files.createDirectories(root.resolve("jetty").resolve("base"));
    Files.createDirectories(root.resolve("rxconfig").resolve("Server"));
    Path keep = root.resolve("keep.me");
    Files.writeString(keep, "safe");

    ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
    int code =
        DoctorCli.run(
            new String[] {
              "--install-root", root.toString(), "--dry-run", "-v", "diagnose"
            },
            new PrintStream(outBuf, true, StandardCharsets.UTF_8),
            new PrintStream(errBuf, true, StandardCharsets.UTF_8));

    assertEquals(DoctorCli.EXIT_OK, code);
    assertTrue(Files.exists(keep));
    String out = outBuf.toString(StandardCharsets.UTF_8);
    assertTrue(out.contains("command=diagnose"));
    assertTrue(out.contains("dry-run=true"));
    assertTrue(out.contains("read-only=true"));
    assertTrue(out.contains("healthy=true"));
    assertTrue(out.contains("checks="));
    assertTrue(out.contains("PASS install-root") || out.contains("install-root"));
  }

  @Test
  void healthAliasViaCliWorks() throws Exception {
    Path root = Files.createDirectories(tempDir.resolve("install-health"));
    Files.createDirectories(root.resolve("jetty").resolve("base"));
    Files.createDirectories(root.resolve("rxconfig"));

    ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
    int code =
        DoctorCli.run(
            new String[] {"--install-root", root.toString(), "-v", "health"},
            new PrintStream(outBuf, true, StandardCharsets.UTF_8),
            new PrintStream(errBuf, true, StandardCharsets.UTF_8));

    assertEquals(DoctorCli.EXIT_OK, code);
    String out = outBuf.toString(StandardCharsets.UTF_8);
    assertTrue(out.contains("command=health"));
    assertTrue(out.contains("read-only=true"));
  }

  @Test
  void diagnoseBareTreeExitsErrorOnFailChecks() throws Exception {
    Path root = Files.createDirectories(tempDir.resolve("install-bare-diag"));

    ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
    int code =
        DoctorCli.run(
            new String[] {"--install-root", root.toString(), "diagnose"},
            new PrintStream(outBuf, true, StandardCharsets.UTF_8),
            new PrintStream(errBuf, true, StandardCharsets.UTF_8));

    assertEquals(DoctorCli.EXIT_ERROR, code);
    String out = outBuf.toString(StandardCharsets.UTF_8);
    assertTrue(out.contains("healthy=false"));
    assertTrue(out.contains("fail="));
  }

  @Test
  void helpMentionsDiagnose() {
    ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
    int code =
        DoctorCli.run(
            new String[] {"--help"},
            new PrintStream(outBuf, true, StandardCharsets.UTF_8),
            new PrintStream(errBuf, true, StandardCharsets.UTF_8));
    assertEquals(DoctorCli.EXIT_OK, code);
    String out = outBuf.toString(StandardCharsets.UTF_8);
    assertTrue(out.contains("diagnose"));
    assertTrue(out.contains("health"));
  }

  @Test
  void olderThanOnNonCleanLogsCommandWarnsAndContinues() throws Exception {
    Path root = Files.createDirectories(tempDir.resolve("install-older-warn"));
    Path dump = root.resolve("warn.hprof");
    Files.write(dump, "abc".getBytes(StandardCharsets.UTF_8));

    ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
    int code =
        DoctorCli.run(
            new String[] {
              "--install-root",
              root.toString(),
              "--dry-run",
              "--older-than",
              "7d",
              "clean-heap-dumps"
            },
            new PrintStream(outBuf, true, StandardCharsets.UTF_8),
            new PrintStream(errBuf, true, StandardCharsets.UTF_8));

    assertEquals(DoctorCli.EXIT_OK, code);
    String err = errBuf.toString(StandardCharsets.UTF_8);
    assertTrue(
        err.contains("--older-than") && err.toLowerCase().contains("ignoring"),
        "expected ignore warning for --older-than on non-clean-logs: " + err);
    assertTrue(Files.exists(dump));
    assertTrue(outBuf.toString(StandardCharsets.UTF_8).contains("candidates=1"));
  }

  @Test
  void cleanTempDryRunViaCliDoesNotDelete() throws Exception {
    Path root = Files.createDirectories(tempDir.resolve("install-temp"));
    Path cmsTemp = Files.createDirectories(root.resolve("temp"));
    Path junk = cmsTemp.resolve("scratch.tmp");
    Files.writeString(junk, "temp-data");

    ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
    int code =
        DoctorCli.run(
            new String[] {
              "--install-root", root.toString(), "--dry-run", "-v", "clean-temp"
            },
            new PrintStream(outBuf, true, StandardCharsets.UTF_8),
            new PrintStream(errBuf, true, StandardCharsets.UTF_8));

    assertEquals(DoctorCli.EXIT_OK, code);
    assertTrue(Files.exists(junk));
    assertTrue(Files.isDirectory(cmsTemp));
    String out = outBuf.toString(StandardCharsets.UTF_8);
    assertTrue(out.contains("command=clean-temp"));
    assertTrue(out.contains("dry-run=true"));
    assertTrue(out.contains("candidates=1"));
    assertTrue(out.contains("WOULD_DELETE"));
  }

  @Test
  void cleanTempApplyViaCliDeletesUnderAllowlistedTempDirs() throws Exception {
    Path root = Files.createDirectories(tempDir.resolve("install-temp-apply"));
    Path cmsTemp = Files.createDirectories(root.resolve("temp"));
    Path junk = cmsTemp.resolve("scratch.tmp");
    Path keep = root.resolve("important.cfg");
    Files.writeString(junk, "temp-data");
    Files.writeString(keep, "keep");

    ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
    int code =
        DoctorCli.run(
            new String[] {"--install-root", root.toString(), "clean-temp"},
            new PrintStream(outBuf, true, StandardCharsets.UTF_8),
            new PrintStream(errBuf, true, StandardCharsets.UTF_8));

    assertEquals(DoctorCli.EXIT_OK, code);
    assertFalse(Files.exists(junk));
    assertTrue(Files.exists(keep));
    assertTrue(Files.isDirectory(cmsTemp), "temp root retained");
    String out = outBuf.toString(StandardCharsets.UTF_8);
    assertTrue(out.contains("deleted=1"));
  }

  @Test
  void checkConfigViaCliReportsHealthyOnBareTree() throws Exception {
    Path root = Files.createDirectories(tempDir.resolve("install-check-config"));
    ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
    int code =
        DoctorCli.run(
            new String[] {
              "--install-root", root.toString(), "--dry-run", "-v", "check-config"
            },
            new PrintStream(outBuf, true, StandardCharsets.UTF_8),
            new PrintStream(errBuf, true, StandardCharsets.UTF_8));

    assertEquals(DoctorCli.EXIT_OK, code);
    String out = outBuf.toString(StandardCharsets.UTF_8);
    assertTrue(out.contains("command=check-config"));
    assertTrue(out.contains("dry-run=true"));
    assertTrue(out.contains("healthy=true"));
    assertTrue(out.contains("WARN"));
  }

  @Test
  void checkConfigViaCliFailsOnInvalidBindPort() throws Exception {
    Path root = Files.createDirectories(tempDir.resolve("install-check-config-fail"));
    Path serverDir = Files.createDirectories(root.resolve("rxconfig").resolve("Server"));
    Files.writeString(serverDir.resolve("server.properties"), "bindPort=xyz\n");
    Path installerDir = Files.createDirectories(root.resolve("rxconfig").resolve("Installer"));
    Files.writeString(
        installerDir.resolve("rxrepository.properties"),
        "DB_BACKEND=H2\nDB_DRIVER_NAME=h2\nDB_DRIVER_CLASS_NAME=org.h2.Driver\n"
            + "DB_SERVER=file:x\nUID=sa\n");

    ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
    int code =
        DoctorCli.run(
            new String[] {"--install-root", root.toString(), "-v", "check-config"},
            new PrintStream(outBuf, true, StandardCharsets.UTF_8),
            new PrintStream(errBuf, true, StandardCharsets.UTF_8));

    assertEquals(DoctorCli.EXIT_ERROR, code);
    String out = outBuf.toString(StandardCharsets.UTF_8);
    assertTrue(out.contains("healthy=false"));
    assertTrue(out.contains("server.bindPort"));
  }

  @Test
  void fixPermissionsViaCliDryRunDoesNotFailOnWindowsLayout() throws Exception {
    Path root = Files.createDirectories(tempDir.resolve("install-fix-perms"));
    Path bin = Files.createDirectories(root.resolve("bin"));
    Files.writeString(bin.resolve("perc-doctor"), "#!/bin/sh\n");
    Files.writeString(bin.resolve("perc-doctor.bat"), "@echo off\r\n");

    ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
    int code =
        DoctorCli.run(
            new String[] {
              "--install-root", root.toString(), "--dry-run", "-v", "fix-permissions"
            },
            new PrintStream(outBuf, true, StandardCharsets.UTF_8),
            new PrintStream(errBuf, true, StandardCharsets.UTF_8));

    assertEquals(DoctorCli.EXIT_OK, code);
    String out = outBuf.toString(StandardCharsets.UTF_8);
    assertTrue(out.contains("command=fix-permissions"));
    assertTrue(out.contains("dry-run=true"));
    assertTrue(out.contains("candidates="));
  }

  @Test
  void helpListsCheckConfigAndFixPermissions() {
    ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
    int code =
        DoctorCli.run(
            new String[] {"--help"},
            new PrintStream(outBuf, true, StandardCharsets.UTF_8),
            new PrintStream(errBuf, true, StandardCharsets.UTF_8));
    assertEquals(DoctorCli.EXIT_OK, code);
    String out = outBuf.toString(StandardCharsets.UTF_8);
    assertTrue(out.contains("check-config"));
    assertTrue(out.contains("fix-permissions"));
  }

  @Test
  void helpShowsBothUnixAndWindowsInstallRootExamples() {
    ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
    int code =
        DoctorCli.run(
            new String[] {"--help"},
            new PrintStream(outBuf, true, StandardCharsets.UTF_8),
            new PrintStream(errBuf, true, StandardCharsets.UTF_8));
    assertEquals(DoctorCli.EXIT_OK, code);
    String out = outBuf.toString(StandardCharsets.UTF_8);
    assertTrue(out.contains("/opt/Percussion"), "expected Unix install-root example: " + out);
    // Intentional Windows example (adjudicated FP #8272): help documents both OS conventions.
    // mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #8272, same as #6924) — assertion pins the intentional Windows help-text example, not an OS path join.
    assertTrue(out.contains("C:\\Percussion"), "expected Windows install-root example: " + out);
  }
}
