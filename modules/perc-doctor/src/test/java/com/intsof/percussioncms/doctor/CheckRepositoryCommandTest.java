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

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class CheckRepositoryCommandTest {

  @TempDir Path tempDir;

  private static final String HEALTHY_PROPS =
      "UID=sa\n"
          + "PWD=\n"
          + "DB_SERVER=file:../../Repository/CMDB;DB_CLOSE_ON_EXIT=FALSE\n"
          + "DB_SCHEMA=PUBLIC\n"
          + "DB_BACKEND=H2\n"
          + "DB_DRIVER_NAME=h2\n"
          + "DB_DRIVER_CLASS_NAME=org.h2.Driver\n"
          + "DB_NAME=\n";

  private Path writeRepoProps(String fileName, String content) throws Exception {
    Path installer = Files.createDirectories(tempDir.resolve("rxconfig").resolve("Installer"));
    Path target = installer.resolve(fileName);
    Files.write(target, content.getBytes(StandardCharsets.UTF_8));
    return tempDir;
  }

  @Test
  void healthyH2RepositoryPasses() throws Exception {
    Path root = writeRepoProps("rxrepository.properties", HEALTHY_PROPS);

    CheckRepositoryReport report = CheckRepositoryCommand.execute(root, true);

    assertTrue(report.isHealthy());
    assertEquals(0, report.getFailCount());
    assertTrue(report.getPassCount() >= 3);
    assertTrue(report.getChecks().stream()
        .anyMatch(c -> c.getId().equals("repository.fixCatalog") && c.getStatus()
            == CheckRepositoryReport.CheckStatus.INFO));
  }

  @Test
  void missingPropertiesFileFails() throws Exception {
    CheckRepositoryReport report = CheckRepositoryCommand.execute(tempDir, false);

    assertFalse(report.isHealthy());
    assertTrue(report.getChecks().stream()
        .anyMatch(c -> c.getId().equals("repository.propertiesPresent")
            && c.getStatus() == CheckRepositoryReport.CheckStatus.FAIL));
  }

  @Test
  void missingRequiredKeysFail() throws Exception {
    Path root = writeRepoProps("rxrepository.properties", "UID=sa\nDB_BACKEND=H2\n");

    CheckRepositoryReport report = CheckRepositoryCommand.execute(root, false);

    assertFalse(report.isHealthy());
    assertTrue(report.getChecks().stream()
        .anyMatch(c -> c.getId().equals("repository.requiredKeys")
            && c.getStatus() == CheckRepositoryReport.CheckStatus.FAIL
            && c.getMessage().contains("DB_DRIVER_NAME")));
  }

  @Test
  void unresolvedPlaceholdersWarn() throws Exception {
    Path root =
        writeRepoProps(
            "rxrepository.properties",
            HEALTHY_PROPS.replace(
                "DB_SERVER=file:../../Repository/CMDB;DB_CLOSE_ON_EXIT=FALSE",
                "DB_SERVER=${rxdeploydir}/Repository/CMDB"));

    CheckRepositoryReport report = CheckRepositoryCommand.execute(root, false);

    assertTrue(report.isHealthy(), "placeholders are a warning, not a failure");
    assertTrue(report.getChecks().stream()
        .anyMatch(c -> c.getId().equals("repository.noPlaceholders")
            && c.getStatus() == CheckRepositoryReport.CheckStatus.WARN));
  }

  @Test
  void unknownBackendWarnsButStaysHealthy() throws Exception {
    Path root =
        writeRepoProps("rxrepository.properties", HEALTHY_PROPS.replace("DB_BACKEND=H2",
            "DB_BACKEND=FUTUREDB"));

    CheckRepositoryReport report = CheckRepositoryCommand.execute(root, false);

    assertTrue(report.isHealthy());
    assertTrue(report.getChecks().stream()
        .anyMatch(c -> c.getId().equals("repository.backend")
            && c.getStatus() == CheckRepositoryReport.CheckStatus.WARN));
  }

  @Test
  void missingInstallRootIsUsageError() {
    assertThrows(
        IllegalArgumentException.class,
        () -> CheckRepositoryCommand.execute(tempDir.resolve("nope"), false));
  }
}
