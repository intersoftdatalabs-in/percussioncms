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
package com.percussion.services.assembly;

import com.percussion.utils.guid.IPSGuid;

/**
 * Page-management extension point for legacy assembly-template saves (issue #9625, residual of
 * #9582).
 *
 * <p>Legacy assembly templates ({@link IPSAssemblyTemplate}) carry their region markup in {@link
 * IPSAssemblyTemplate#getTemplate()} and are saved directly through the assembly service by the
 * assembly design web service ({@code PSAssemblyDesignWs#saveAssemblyTemplates}), bypassing the
 * page-management template save that migrates page-owned region branches. When such a save renames
 * a region id, pages that use the template keep page-owned region branches and widget associations
 * keyed by the old id and those page placements are orphaned at assembly. This hook lets page
 * management preflight the rename against its pages and migrate them in the same save.
 *
 * <p>The implementation lives in {@code projects/sitemanage} and is resolved optionally by the
 * design web service, so plain assembly-template saves keep working when page management is not
 * present. Callers invoke {@link #planRegionRenameMigration} before writing the template (a thrown
 * {@link PSAssemblyException} rejects the save with nothing written) and run the returned pending
 * migration only after the template has been saved, compensating it when the save fails or rolls
 * back.
 */
public interface IPSAssemblyTemplateRegionRenameHook {

  /**
   * Plans the page-owned region branch migration for an assembly-template save. Called before the
   * template is persisted so an unsafe rename rejects the save before anything is written.
   *
   * @param templateId GUID of the assembly template being saved (same as the stored template),
   *     never {@code null}.
   * @param templateName template name for actionable error messages, may be {@code null}.
   * @param storedMarkup persisted template markup before this save, may be {@code null} or blank.
   * @param updatedMarkup template markup being saved, may be {@code null} or blank.
   * @return the pending migration to apply after the template is saved, or {@code null} when no
   *     page needs migration (no region rename, no affected page, or no hook implementation).
   * @throws PSAssemblyException when the rename cannot be migrated safely (ambiguous region
   *     pairing, a page that already carries the new region id, an affected page checked out to
   *     someone else, or unparseable region markup on a referenced template); the caller must not
   *     write the template or any page.
   */
  PendingRegionRenameMigration planRegionRenameMigration(
      IPSGuid templateId, String templateName, String storedMarkup, String updatedMarkup)
      throws PSAssemblyException;

  /** A prepared page region branch migration executed after the assembly template is saved. */
  interface PendingRegionRenameMigration {

    /**
     * Persists every planned page update. If a page save fails part-way through, the caller must
     * invoke {@link #compensate()} and reject the save.
     *
     * @throws PSAssemblyException when a page save fails
     */
    void apply() throws PSAssemblyException;

    /**
     * Best-effort restore of every page already written by {@link #apply()} after a failure or a
     * rolled-back template save. Never throws and is idempotent.
     */
    void compensate();
  }
}
