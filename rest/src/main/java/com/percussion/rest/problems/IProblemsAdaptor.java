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

package com.percussion.rest.problems;

import java.util.List;

/**
 * Adaptor for Developer Problems (Workbench §12.4). Read-only validation/design
 * problems that inspects live CMS design objects (templates, slots, content
 * types, workflows, extensions, action menus, pipelines). Distinct from
 * pipeline application validation ({@code GET /pipelines/{id}/validation}).
 */
public interface IProblemsAdaptor {

  /**
   * List live design problems with optional server-side filters.
   *
   * @param fixture optional legacy catalog token ({@code invalid-session} selects the
   *     default session list; {@code null}/{@code blank} also selects the default list).
   *     Unsafe tokens are rejected with {@code IllegalArgumentException}; unknown safe
   *     tokens are rejected with {@code IllegalArgumentException}
   * @param severity optional severity filter ({@code ERROR}/{@code WARNING},
   *     case-insensitive; {@code null}/{@code blank} disables the filter)
   * @param domain optional design-object domain filter (Developer SPA section id such as
   *     {@code templates}, {@code content-types}, ...; {@code null}/{@code blank} disables)
   * @return never {@code null}; empty when the live scan finds no problems
   */
  List<DesignProblem> listProblems(String fixture, String severity, String domain);
}
