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
package com.percussion.rest.admintools;

import java.util.List;

/**
 * Adaptor contract for the unified Admin Doctor REST surface (#8197).
 *
 * <p>Exposes diagnostics, cleanups, and the folded RxFix repository/DB fixes under one Admin-only
 * API, superseding the standalone RxFix REST surface added in #8176/#8196.
 *
 * <p>Unauthorized callers must surface as {@link SecurityException} (the resource maps it to HTTP
 * 403). Invalid selections or options must surface as {@link IllegalArgumentException} (HTTP 400).
 * Unknown command tokens must surface as {@link UnknownDoctorCommandException} (HTTP 404).
 */
public interface IDoctorAdaptor {

  /**
   * List the diagnostic and cleanup commands available to Admin clients.
   *
   * @return command summaries, never {@code null}
   * @throws SecurityException when the caller is not an administrator
   */
  List<DoctorCommandSummary> listCommands();

  /**
   * Run a diagnostic or cleanup doctor command.
   *
   * @param command command token (e.g. {@code diagnose}, {@code clean-heap-dumps})
   * @param request request options; null treated as empty dry-run request
   * @return unified report, never {@code null}
   * @throws SecurityException when the caller is not an administrator
   * @throws UnknownDoctorCommandException when the command token is unknown
   * @throws IllegalArgumentException when options or install root are invalid
   */
  DoctorCommandReport runCommand(String command, DoctorCommandRequest request);

  /**
   * List the available RxFix repository/DB fix modules.
   *
   * @return fix summaries, never {@code null}
   * @throws SecurityException when the caller is not an administrator
   */
  List<DoctorFixSummary> listFixes();

  /**
   * Run the selected repository fixes in preview (dry-run) mode.
   *
   * @param fixes fix operation names; required
   * @return one report per executed fix, never {@code null}
   * @throws SecurityException when the caller is not an administrator
   * @throws IllegalArgumentException when the selection is empty or names an unknown fix
   */
  List<DoctorFixReport> previewFixes(List<String> fixes);

  /**
   * Run the selected repository fixes for real.
   *
   * @param fixes fix operation names; required
   * @return one report per executed fix, never {@code null}
   * @throws SecurityException when the caller is not an administrator
   * @throws IllegalArgumentException when the selection is empty or names an unknown fix
   */
  List<DoctorFixReport> executeFixes(List<String> fixes);
}
