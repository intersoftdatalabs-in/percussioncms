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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Diagnostics, cleanups and catalog behavior for the unified Admin Doctor API. */
class DoctorApiServiceDiagnosticsTest {

  @TempDir Path tempDir;

  private Path installRoot;
  private Path heapDump;
  private DoctorApiService service;

  @BeforeEach
  void setUp() throws Exception {
    installRoot = Files.createDirectories(tempDir.resolve("cms-install"));
    Files.createDirectories(installRoot.resolve("jetty").resolve("base"));
    Files.createDirectories(installRoot.resolve("rxconfig").resolve("Server"));
    Files.createDirectories(installRoot.resolve("rxconfig").resolve("Installer"));
    heapDump = installRoot.resolve("java_pid1.hprof");
    Files.write(heapDump, "HEAP".getBytes(StandardCharsets.UTF_8));
    service = new DoctorApiService(() -> installRoot);
  }

  @Test
  void listCommandsIncludesDiagnosticsAndCleanups() {
    List<String> names = service.listCommands().stream().map(c -> c.name()).toList();
    assertTrue(names.contains("diagnose"));
    assertTrue(names.contains("check-config"));
    assertTrue(names.contains("check-logs"));
    assertTrue(names.contains("clean-heap-dumps"));
    assertTrue(names.contains("clean-temp"));
  }

  @Test
  void executeAnyDiagnoseReturnsChecksView() throws Exception {
    DoctorCommandView view = service.executeAny("diagnose", null);
    assertEquals("diagnose", view.getCommand());
    assertNotNull(view.getHealthy());
    assertTrue(view.getCheckCount() > 0);
    assertFalse(view.getEntries().isEmpty());
    assertTrue(view.isDryRun());
  }

  @Test
  void executeAnyHealthAliasRunsDiagnose() throws Exception {
    DoctorCommandView view = service.executeAny("health", new DoctorRequest());
    assertEquals("diagnose", view.getCommand());
    assertTrue(view.getCheckCount() > 0);
  }

  @Test
  void executeAnyCheckConfigIncludesEntries() throws Exception {
    DoctorCommandView view = service.executeAny("check-config", null);
    assertEquals("check-config", view.getCommand());
    assertNotNull(view.getHealthy());
    assertTrue(view.getCheckCount() > 0);
  }

  @Test
  void executeAnyCheckLogsReturnsSkipsWithoutLogs() throws Exception {
    DoctorCommandView view = service.executeAny("check-logs", null);
    assertEquals("check-logs", view.getCommand());
    assertEquals("all", view.getPhase());
    assertTrue(view.getCheckCount() > 0);
  }

  @Test
  void executeAnyCleanCommandHonorsDryRunDefaultAndApply() throws Exception {
    DoctorCommandView dry = service.executeAny("clean-heap-dumps", null);
    assertTrue(dry.isDryRun());
    assertEquals(1, dry.getCandidateCount());
    assertTrue(Files.exists(heapDump));

    DoctorRequest apply = new DoctorRequest();
    apply.setDryRun(false);
    DoctorCommandView applied = service.executeAny("clean-heap-dumps", apply);
    assertFalse(applied.isDryRun());
    assertEquals(1, applied.getChangedCount());
    assertFalse(Files.exists(heapDump));
  }

  @Test
  void executeAnyFixPermissionsReturnsEntries() throws Exception {
    DoctorCommandView view = service.executeAny("fix-permissions", null);
    assertEquals("fix-permissions", view.getCommand());
    assertTrue(view.isDryRun());
    assertTrue(view.getCandidateCount() >= 0);
  }

  @Test
  void executeAnyUnknownCommandThrows() {
    assertThrows(
        DoctorUnknownCommandException.class,
        () -> service.executeAny("wipe-everything", new DoctorRequest()));
    assertThrows(
        DoctorUnknownCommandException.class,
        () -> service.executeAny(null, new DoctorRequest()));
  }

  @Test
  void executeAnyRejectsInstallRootOutsideHost() {
    DoctorRequest req = new DoctorRequest();
    req.setInstallRoot(tempDir.resolve("elsewhere").toString());
    assertThrows(IllegalArgumentException.class, () -> service.executeAny("diagnose", req));
  }
}
