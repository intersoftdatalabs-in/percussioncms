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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.rest.migration;

/** Bridge contract for the operator legacy definition-XML migration status (parent #2626). */
public interface ILegacyDefinitionXmlMigrationAdaptor {

  /**
   * Report-only migration readiness status. Never migrates anything; detection is fail-open.
   *
   * @param rescan when true, force a fresh on-demand detector scan even if a poll-time detection
   *     already ran; when false, reuse the last poll detection, scanning once if none ran yet
   * @return status (never null; {@code detectionRan=false} when no scan was possible)
   */
  LegacyDefinitionXmlStatus getStatus(boolean rescan);
}
