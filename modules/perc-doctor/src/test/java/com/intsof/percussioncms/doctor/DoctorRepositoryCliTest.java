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
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class DoctorRepositoryCliTest {

  @TempDir Path tempDir;

  private static final String REPO_PROPS =
      "UID=sa\n"
          + "PWD=\n"
          + "DB_SERVER=file:../../Repository/CMDB\n"
          + "DB_SCHEMA=PUBLIC\n"
          + "DB_BACKEND=H2\n"
          + "DB_DRIVER_NAME=h2\n"
          + "DB_DRIVER_CLASS_NAME=org.h2.Driver\n"
          + "DB_NAME=\n";

  private Path installRoot() throws Exception {
    Path installer = Files.createDirectories(tempDir.resolve("rxconfig").resolve("Installer"));
    Files.write(
        installer.resolve("rxrepository.properties"),
        REPO_PROPS.getBytes(StandardCharsets.UTF_8));
    return tempDir;
  }

  private record RunResult(int code, String out, String err) {}

  private RunResult run(String... args) {
    ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
    int code =
        DoctorCli.run(
            args,
            new PrintStream(outBuf, true, StandardCharsets.UTF_8),
            new PrintStream(errBuf, true, StandardCharsets.UTF_8));
    return new RunResult(
        code,
        outBuf.toString(StandardCharsets.UTF_8),
        errBuf.toString(StandardCharsets.UTF_8));
  }

  @Test
  void checkRepositoryViaCliIsHealthy() throws Exception {
    Path root = installRoot();

    RunResult result =
        run("--install-root", root.toString(), "-v", "check-repository");

    assertEquals(DoctorCli.EXIT_OK, result.code());
    assertTrue(result.out().contains("healthy=true"));
    assertTrue(result.out().contains("repository.propertiesPresent"));
  }

  @Test
  void checkRepositoryMissingPropsFails() {
    RunResult result =
        run("--install-root", tempDir.toString(), "check-repository");

    assertEquals(DoctorCli.EXIT_ERROR, result.code());
    assertTrue(result.out().contains("healthy=false"));
  }

  @Test
  void fixRepositoryPreviewViaCliDoesNotLaunch() throws Exception {
    Path root = installRoot();

    RunResult result =
        run(
            "--install-root",
            root.toString(),
            "--dry-run",
            "-v",
            "fix-repository",
            "--fix",
            "Fix the next number");

    assertEquals(DoctorCli.EXIT_OK, result.code());
    assertTrue(result.out().contains("dry-run=true"));
    assertTrue(result.out().contains("WOULD_RUN"));
    assertTrue(result.out().contains("Fix the next number"));
  }

  @Test
  void fixRepositoryUnknownFixIsError() throws Exception {
    Path root = installRoot();

    RunResult result =
        run(
            "--install-root",
            root.toString(),
            "--dry-run",
            "fix-repository",
            "--fix",
            "Bogus fix");

    assertEquals(DoctorCli.EXIT_ERROR, result.code());
    assertTrue(result.err().contains("Unknown repository fix"));
  }

  @Test
  void fixRepositoryWithoutSelectionIsError() throws Exception {
    Path root = installRoot();

    RunResult result =
        run("--install-root", root.toString(), "--dry-run", "fix-repository");

    assertEquals(DoctorCli.EXIT_ERROR, result.code());
    assertTrue(result.err().contains("At least one repository fix"));
  }

  @Test
  void fixRepositoryAllFlagSelectsCatalog() throws Exception {
    Path root = installRoot();

    RunResult result =
        run("--install-root", root.toString(), "--dry-run", "fix-repository", "--all");

    assertEquals(DoctorCli.EXIT_OK, result.code());
    assertTrue(result.out().contains("fixes=" + RepositoryFixCatalog.entries().size()));
  }

  @Test
  void helpMentionsRepositoryCommands() {
    RunResult result = run("--help");

    assertEquals(DoctorCli.EXIT_OK, result.code());
    assertTrue(result.out().contains("check-repository"));
    assertTrue(result.out().contains("fix-repository"));
  }
}
