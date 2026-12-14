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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Read-only diagnostics over the doctor HTTP runner (issue #8197). */
class DoctorApiServiceDiagnosticsTest {

  @TempDir Path tempDir;

  private Path installRoot;
  private DoctorApiService service;

  @BeforeEach
  void setUp() throws Exception {
    installRoot = Files.createDirectories(tempDir.resolve("cms-install"));
    Path installer = Files.createDirectories(installRoot.resolve("rxconfig").resolve("Installer"));
    Files.write(
        installer.resolve("rxrepository.properties"),
        ("UID=sa\n"
                + "PWD=\n"
                + "DB_SERVER=file:../../Repository/CMDB\n"
                + "DB_SCHEMA=PUBLIC\n"
                + "DB_BACKEND=H2\n"
                + "DB_DRIVER_NAME=h2\n"
                + "DB_DRIVER_CLASS_NAME=org.h2.Driver\n"
                + "DB_NAME=\n")
            .getBytes(StandardCharsets.UTF_8));
    service = new DoctorApiService(() -> installRoot);
  }

  @Test
  void diagnoseViaHttpIsHealthy() throws Exception {
    DoctorReportView view = service.execute("diagnose", null);

    assertTrue(view.isDryRun());
    assertTrue(view.getCandidateCount() > 0);
    assertEquals("diagnose", view.getCommand());
    assertFalse(view.getEntries().isEmpty());
  }

  @Test
  void diagnoseAliasHealthIsAccepted() throws Exception {
    DoctorReportView view = service.execute("health", null);

    assertEquals("health", view.getCommand());
    assertTrue(view.getCandidateCount() > 0);
  }

  @Test
  void checkConfigViaHttp() throws Exception {
    DoctorRequest req = new DoctorRequest();
    req.setDryRun(true);

    DoctorReportView view = service.execute("check-config", req);

    assertTrue(view.isDryRun());
    assertEquals("check-config", view.getCommand());
    assertTrue(view.getCandidateCount() > 0);
  }

  @Test
  void checkRepositoryViaHttp() throws Exception {
    DoctorReportView view = service.execute("check-repository", null);

    assertEquals("check-repository", view.getCommand());
    assertEquals(0, view.getFailedCount());
    assertTrue(
        view.getEntries().stream()
            .anyMatch(e -> e.getDetail().contains("repository.propertiesPresent")));
  }

  @Test
  void checkLogsViaHttp() throws Exception {
    DoctorReportView view = service.execute("check-logs", null);

    assertEquals("check-logs", view.getCommand());
    assertTrue(view.isDryRun());
  }

  @Test
  void fixPermissionsViaHttpDryRun() throws Exception {
    DoctorReportView view = service.execute("fix-permissions", null);

    assertEquals("fix-permissions", view.getCommand());
    assertTrue(view.isDryRun());
    assertEquals(0, view.getDeletedCount());
  }

  @Test
  void mixedCaseCommandIsNormalizedByCaller() throws Exception {
    // DoctorRestService normalizes the path segment before delegating.
    DoctorReportView view =
        service.execute(DoctorApiService.normalizeCommand("Check-Config"), null);

    assertEquals("check-config", view.getCommand());
  }

  @Test
  void unknownCommandThrows() {
    assertThrows(
        DoctorUnknownCommandException.class, () -> service.execute("fix-repository", null));
  }

  @Test
  void emptyCommandThrows() {
    assertThrows(DoctorUnknownCommandException.class, () -> service.execute("  ", null));
  }
}
