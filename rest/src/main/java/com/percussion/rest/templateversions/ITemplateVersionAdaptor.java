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
package com.percussion.rest.templateversions;

import com.percussion.services.assembly.data.PSTemplateVersion;
import java.util.List;
import java.util.NoSuchElementException;

/**
 * Adaptor contract for the durable template version history / compare / restore API (#7546,
 * #7569).
 *
 * <p>Implementations enforce AuthZ matching the audit-log surface: reads require the Admin role
 * or role property {@code sys_securityAuditLogViewer}; restore requires the Admin role (same gate
 * as the template design surface). Unauthorized callers must surface as {@link SecurityException}
 * (resource maps to HTTP 403); unknown templates or revisions must surface as {@link
 * NoSuchElementException} (resource maps to HTTP 404).
 */
public interface ITemplateVersionAdaptor {

  /**
   * Recorded revisions for one template, oldest first.
   *
   * @param templateId template row id ({@code TEMPLATE_ID})
   * @return snapshots in ascending revision order, never {@code null} (may be empty)
   * @throws SecurityException when the caller may not view version history
   * @throws IllegalArgumentException when the template id is not usable
   */
  List<PSTemplateVersion> listVersions(long templateId);

  /**
   * One recorded revision.
   *
   * @return snapshot, or {@code null} when that revision was never recorded
   * @throws SecurityException when the caller may not view version history
   * @throws IllegalArgumentException when the template id or revision is not usable
   */
  PSTemplateVersion getVersion(long templateId, int revision);

  /**
   * Field-level change notes between two recorded revisions of one template.
   *
   * @throws SecurityException when the caller may not view version history
   * @throws IllegalArgumentException when ids or revisions are not usable
   * @throws NoSuchElementException when either revision was never recorded
   */
  TemplateVersionComparison compareVersions(long templateId, int fromRevision, int toRevision);

  /**
   * Restore a template to a previously recorded revision by writing a new revision whose
   * definition is the stored one (audit trail stays append-only). Like {@code PUT /templates},
   * the template design-session lock must be held by the current user (otherwise HTTP 409).
   *
   * @return the newly written snapshot, never {@code null}
   * @throws SecurityException when the caller is not Admin
   * @throws IllegalArgumentException when the template id or revision is not usable
   * @throws NoSuchElementException when the template or the revision does not exist
   * @throws IllegalStateException when the save succeeded but the new revision was not recorded
   */
  PSTemplateVersion restoreVersion(long templateId, int revision);
}
