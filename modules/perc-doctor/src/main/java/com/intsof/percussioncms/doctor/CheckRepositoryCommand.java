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
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Properties;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Read-only repository health checks for a CMS install ({@code check-repository}).
 *
 * <p>Validates the repository datasource configuration that the {@code fix-repository} command
 * and the Admin Doctor repository fixes run against, and reports the available {@link
 * RepositoryFixCatalog} fix modules. Never connects to the database, never deletes or writes.
 * All paths resolve under the {@link InstallRootGuard}-validated install root using fixed
 * relative constants.
 *
 * <p>Credential hygiene (weak/default passwords) is covered by {@code check-config}; this command
 * focuses on repository presence, required keys, placeholder expansion, and backend sanity.
 *
 * <p>Scoped file (relative to install root): {@code rxconfig/Installer/rxrepository.properties}.
 *
 * <p>Global {@code --dry-run} is accepted for CLI parity and echoed on the report; it has no effect
 * because this command is always non-mutating.
 */
public final class CheckRepositoryCommand {

  /** CLI command token. */
  public static final String COMMAND_NAME = "check-repository";

  /** Backends recognized for the sanity INFO/WARN row (case-insensitive). */
  static final Set<String> KNOWN_BACKENDS =
      Set.of(
          "H2",
          "DERBY",
          "MSSQL",
          "SQLSERVER",
          "SQL_SERVER",
          "ORACLE",
          "ORACLE9I",
          "MYSQL",
          "POSTGRESQL",
          "POSTGRES");

  /** Unresolved Ant / installer style placeholders in property values. */
  private static final Pattern UNRESOLVED_PLACEHOLDER =
      Pattern.compile("\\$\\{[^}]+\\}");

  private CheckRepositoryCommand() {}

  /**
   * Run repository health checks under {@code installRoot}.
   *
   * @param installRoot CMS install root (must exist and be a directory)
   * @param dryRun echoed global flag only; never enables writes
   * @return checklist report
   * @throws IllegalArgumentException if install root is invalid
   * @throws IOException if a config file cannot be read after existence was confirmed
   */
  public static CheckRepositoryReport execute(Path installRoot, boolean dryRun)
      throws IOException {
    Path root = InstallRootGuard.requireInstallRoot(installRoot);
    CheckRepositoryReport report = new CheckRepositoryReport(COMMAND_NAME, root, dryRun);

    report.add(
        new CheckRepositoryReport.Check(
            "install-root",
            CheckRepositoryReport.CheckStatus.PASS,
            "Install root exists and is a directory",
            root));

    Path repoProps = root.resolve(CheckConfigCommand.RXREPOSITORY_PROPERTIES_REL);
    if (!Files.isRegularFile(repoProps)) {
      report.add(
          new CheckRepositoryReport.Check(
              "repository.propertiesPresent",
              CheckRepositoryReport.CheckStatus.FAIL,
              "Missing repository properties: " + CheckConfigCommand.RXREPOSITORY_PROPERTIES_REL,
              repoProps));
      addCatalogInfo(report);
      return report;
    }
    report.add(
        new CheckRepositoryReport.Check(
            "repository.propertiesPresent",
            CheckRepositoryReport.CheckStatus.PASS,
            "Repository properties file is present",
            repoProps));

    Properties props = new Properties();
    try (InputStream in = Files.newInputStream(repoProps)) {
      props.load(in);
    }
    checkRequiredKeys(report, props, repoProps);
    checkPlaceholders(report, props, repoProps);
    checkBackend(report, props, repoProps);
    addCatalogInfo(report);
    return report;
  }

  private static void checkRequiredKeys(
      CheckRepositoryReport report, Properties props, Path repoProps) {
    List<String> missing = new ArrayList<>();
    for (String key : CheckConfigCommand.REQUIRED_REPO_KEYS) {
      String value = props.getProperty(key);
      if (value == null || value.isBlank()) {
        missing.add(key);
      }
    }
    if (missing.isEmpty()) {
      report.add(
          new CheckRepositoryReport.Check(
              "repository.requiredKeys",
              CheckRepositoryReport.CheckStatus.PASS,
              "All required repository keys are set",
              repoProps));
    } else {
      report.add(
          new CheckRepositoryReport.Check(
              "repository.requiredKeys",
              CheckRepositoryReport.CheckStatus.FAIL,
              "Missing or blank repository keys: " + String.join(", ", missing),
              repoProps));
    }
  }

  private static void checkPlaceholders(
      CheckRepositoryReport report, Properties props, Path repoProps) {
    List<String> unresolved = new ArrayList<>();
    for (String name : props.stringPropertyNames()) {
      String value = props.getProperty(name);
      if (value != null && UNRESOLVED_PLACEHOLDER.matcher(value).find()) {
        unresolved.add(name);
      }
    }
    if (unresolved.isEmpty()) {
      report.add(
          new CheckRepositoryReport.Check(
              "repository.noPlaceholders",
              CheckRepositoryReport.CheckStatus.PASS,
              "No unresolved installer placeholders in repository properties",
              repoProps));
    } else {
      report.add(
          new CheckRepositoryReport.Check(
              "repository.noPlaceholders",
              CheckRepositoryReport.CheckStatus.WARN,
              "Unresolved placeholders in: " + String.join(", ", unresolved),
              repoProps));
    }
  }

  private static void checkBackend(
      CheckRepositoryReport report, Properties props, Path repoProps) {
    String backend = props.getProperty("DB_BACKEND");
    if (backend == null || backend.isBlank()) {
      report.add(
          new CheckRepositoryReport.Check(
              "repository.backend",
              CheckRepositoryReport.CheckStatus.FAIL,
              "DB_BACKEND is missing or blank",
              repoProps));
      return;
    }
    String normalized = backend.trim().toUpperCase(Locale.ROOT);
    if (KNOWN_BACKENDS.contains(normalized)) {
      report.add(
          new CheckRepositoryReport.Check(
              "repository.backend",
              CheckRepositoryReport.CheckStatus.INFO,
              "Repository backend: " + backend.trim(),
              repoProps));
    } else {
      report.add(
          new CheckRepositoryReport.Check(
              "repository.backend",
              CheckRepositoryReport.CheckStatus.WARN,
              "Unrecognized repository backend: " + backend.trim(),
              repoProps));
    }
  }

  private static void addCatalogInfo(CheckRepositoryReport report) {
    report.add(
        new CheckRepositoryReport.Check(
            "repository.fixCatalog",
            CheckRepositoryReport.CheckStatus.INFO,
            RepositoryFixCatalog.entries().size()
                + " repository fix modules available via fix-repository",
            null));
  }
}
