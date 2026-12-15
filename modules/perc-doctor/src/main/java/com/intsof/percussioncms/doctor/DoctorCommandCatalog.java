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

import java.util.List;
import java.util.Locale;
import java.util.Optional;

/**
 * Catalog of non-RxFix doctor commands exposed through the unified Admin Doctor REST surface.
 * RxFix repository/DB fixes are listed and run through the separate fixes endpoints.
 */
public final class DoctorCommandCatalog {

  /** One doctor command entry surfaced to Admin clients. */
  public record Command(String name, String description, boolean mutating) {}

  private static final List<Command> COMMANDS =
      List.of(
          new Command(
              DiagnoseCommand.COMMAND_NAME,
              "Read-only install checklist (layout, disk, config, Java, log dirs).",
              false),
          new Command(
              CheckConfigCommand.COMMAND_NAME,
              "Read-only value/misconfiguration checks for server and repository config.",
              false),
          new Command(
              CheckLogsCommand.COMMAND_NAME,
              "Read-only ERROR/FATAL scan of CMS install and startup logs.",
              false),
          new Command(
              DoctorConsistencyModules.COMMAND_NAME,
              "CMS-integrity diagnostics over the curated RxFix subset (preview dry-run;"
                  + " apply runs bounded repairs and re-verifies).",
              true),
          new Command(
              CleanHeapDumpsCommand.COMMAND_NAME,
              "Remove allowlisted Java heap dumps under the install root.",
              true),
          new Command(
              CleanInstallBackupsCommand.COMMAND_NAME,
              "Remove allowlisted installer and upgrade backup artifacts.",
              true),
          new Command(
              CleanLogsCommand.COMMAND_NAME,
              "Remove aged logs under known Jetty/CMS/DTS log directories.",
              true),
          new Command(
              CleanTempCommand.COMMAND_NAME,
              "Remove files under known install temp/work directories.",
              true),
          new Command(
              FixPermissionsCommand.COMMAND_NAME,
              "Report or fix allowlisted launcher and log-dir mode bits (POSIX).",
              true));

  private DoctorCommandCatalog() {}

  /**
   * @return the immutable catalog of canonical doctor commands
   */
  public static List<Command> commands() {
    return COMMANDS;
  }

  /**
   * Normalize a command token (trim, lowercase, alias resolution).
   *
   * @param raw raw command token; may be null/blank
   * @return canonical token, or empty string for null/blank
   */
  public static String canonicalName(String raw) {
    if (raw == null) {
      return "";
    }
    String token = raw.trim().toLowerCase(Locale.ROOT);
    if (DiagnoseCommand.COMMAND_ALIAS.equals(token)) {
      return DiagnoseCommand.COMMAND_NAME;
    }
    if (CheckLogsCommand.COMMAND_ALIAS.equals(token)) {
      return CheckLogsCommand.COMMAND_NAME;
    }
    return token;
  }

  /**
   * Look up a command by token or alias.
   *
   * @param raw command token
   * @return matching catalog entry, or empty when unknown
   */
  public static Optional<Command> find(String raw) {
    String canonical = canonicalName(raw);
    if (canonical.isEmpty()) {
      return Optional.empty();
    }
    return COMMANDS.stream().filter(c -> c.name().equals(canonical)).findFirst();
  }
}
