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
 * Adaptor contract for the Admin RxFix tool (#8176).
 *
 * <p>RxFix runs the legacy {@code PSRxFix} database fix-up modules through the React Admin
 * &rarr; System Tools surface. Implementations must enforce Admin-only authorization and map
 * the legacy page flow to three stateless operations: list, preview (dry run), and execute.
 *
 * <p>Unauthorized callers must surface as {@link SecurityException} (the resource maps it to HTTP
 * 403). Invalid selections must surface as {@link IllegalArgumentException} (HTTP 400).
 */
public interface IRxFixAdaptor {

  /**
   * List the available fix-up modules.
   *
   * @return the fix summaries, never {@code null}
   * @throws SecurityException when the caller is not an administrator
   */
  List<RxFixSummary> listFixes();

  /**
   * Run the selected fixes in preview (dry-run) mode.
   *
   * @param fixes the fix names ({@link RxFixSummary#getFixName()}) to preview; required
   * @return one report per executed fix, never {@code null}
   * @throws SecurityException when the caller is not an administrator
   * @throws IllegalArgumentException when the selection is empty or names an unknown fix
   */
  List<RxFixReport> preview(List<String> fixes);

  /**
   * Run the selected fixes for real.
   *
   * @param fixes the fix names ({@link RxFixSummary#getFixName()}) to execute; required
   * @return one report per executed fix, never {@code null}
   * @throws SecurityException when the caller is not an administrator
   * @throws IllegalArgumentException when the selection is empty or names an unknown fix
   */
  List<RxFixReport> execute(List<String> fixes);
}
