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
package com.intsof.percussioncms.doctor.rxfix;

import java.nio.file.Path;
import java.util.List;

/**
 * Service-provider seam for the legacy {@code PSRxFix} repository/DB fix modules.
 *
 * <p>perc-doctor ships with zero runtime dependencies; the server-side implementation lives on the
 * CMS classpath ({@code com.percussion.doctor.PSDoctorRxFixEngine}) and is discovered through
 * {@link java.util.ServiceLoader} (or the {@code perc.doctor.rxfix.engine} system property).
 */
public interface DoctorRxFixEngine {

  /**
   * Prepare the engine before listing or running fixes. The CLI passes the CMS install root so the
   * standalone implementation can initialize its database/Spring context from the install's
   * repository configuration. Server-side (REST) implementations may ignore this.
   *
   * @param installRoot CMS install root
   */
  default void prepare(Path installRoot) {}

  /**
   * @return the available fix modules, never {@code null}
   */
  List<DoctorRxFixSummary> listFixes();

  /**
   * Run the selected fix modules.
   *
   * @param fixes operation names ({@link DoctorRxFixSummary#getFixName()}); required
   * @param preview {@code true} to run PSRxFix preview/dry-run, {@code false} to apply
   * @return one report per run module, never {@code null}
   * @throws IllegalArgumentException when the selection is empty or names an unknown fix
   */
  List<DoctorRxFixReport> run(List<String> fixes, boolean preview);
}
