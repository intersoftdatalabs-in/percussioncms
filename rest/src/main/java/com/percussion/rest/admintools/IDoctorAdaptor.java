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
 * Adaptor contract for the unified Admin Doctor tool (#8197).
 *
 * <p>Doctor folds the legacy RxFix database fix-up surface ({@link IRxFixAdaptor}) together with
 * install-tree diagnostics and cleanups into one Admin surface: a command catalog, repository
 * fix list/preview/execute, and per-command runs with dry-run preview support.
 *
 * <p>Unauthorized callers must surface as {@link SecurityException} (the resource maps it to HTTP
 * 403). Invalid selections must surface as {@link IllegalArgumentException} (HTTP 400); unknown
 * command tokens as {@link UnknownDoctorCommandException} (HTTP 404).
 */
public interface IDoctorAdaptor {

  /**
   * List the unified command catalog (diagnostics, cleanups, repository fixes).
   *
   * @return the catalog, never {@code null}
   * @throws SecurityException when the caller is not an administrator
   */
  List<DoctorCommandSummary> listCommands();

  /**
   * List the available repository fix-up modules.
   *
   * @return the fix summaries, never {@code null}
   * @throws SecurityException when the caller is not an administrator
   */
  List<RxFixSummary> listFixes();

  /**
   * Run the selected repository fixes in preview (dry-run) mode.
   *
   * @param fixes the fix names to preview; required
   * @return one report per executed fix, never {@code null}
   * @throws SecurityException when the caller is not an administrator
   * @throws IllegalArgumentException when the selection is empty or names an unknown fix
   */
  List<RxFixReport> preview(List<String> fixes);

  /**
   * Run the selected repository fixes for real.
   *
   * @param fixes the fix names to execute; required
   * @return one report per executed fix, never {@code null}
   * @throws SecurityException when the caller is not an administrator
   * @throws IllegalArgumentException when the selection is empty or names an unknown fix
   */
  List<RxFixReport> execute(List<String> fixes);

  /**
   * Run one catalog command ({@code via = "commands"} entries from {@link #listCommands()}).
   *
   * @param command the command token; required
   * @param request options; null treated as an empty dry-run request
   * @return the command report, never {@code null}
   * @throws SecurityException when the caller is not an administrator
   * @throws UnknownDoctorCommandException when the token names no supported command
   * @throws IllegalArgumentException when options are invalid
   */
  DoctorCommandReport runCommand(String command, DoctorCommandRequest request);
}
