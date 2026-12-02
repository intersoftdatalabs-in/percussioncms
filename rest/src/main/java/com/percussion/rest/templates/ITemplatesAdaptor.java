/*
 * Copyright 1999-2025 Percussion Software, Inc.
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

// REFACTORED: CP-JAVA11

package com.percussion.rest.templates;

import com.percussion.rest.ObjectLockSummary;
import java.net.URI;
import java.util.List;

/**
 * Adaptor interface for Template operations. Sunny Sal: "Template adaptor ka hero, assembly ka
 * zero!"
 */
public interface ITemplatesAdaptor {

  /**
   * Lists all template summaries (design catalog).
   *
   * @param baseUri the base URI
   * @return list of template summaries
   */
  List<TemplateSummary> listAllTemplateSummaries(URI baseUri);

  /**
   * Lists legacy variant template summaries (AS-10 read surface).
   *
   * <p>Variant templates are legacy XSL variant-style templates ({@code IPSAssemblyTemplate#isVariant}).
   * They remain readable catalog objects; edits ride the normal template save path.
   *
   * @param baseUri the base URI
   * @return summaries of variant templates only (never {@code null})
   */
  List<TemplateSummary> listVariantTemplateSummaries(URI baseUri);

  /**
   * Lists template summaries for the given filter.
   *
   * @param baseUri the base URI
   * @param filter the filter to apply
   * @return list of template summaries
   */
  List<TemplateSummary> listTemplateSummaries(URI baseUri, TemplateFilter filter);

  /**
   * Load a single template design detail by numeric id or unique name.
   *
   * @param baseUri the base URI (reserved for HATEOAS)
   * @param idOrName template uuid or name
   * @return detail or {@code null} if not found
   */
  TemplateDetail getTemplate(URI baseUri, String idOrName);

  /**
   * Update mutable template design fields (label, description, source, assembler) and optionally
   * bindings / contained slots / associated content types. When {@code body.assembler} is
   * non-null, sets the assembler extension name (must be non-blank). When {@code body.bindings},
   * {@code body.slots}, or {@code body.associatedContentTypes} is non-null, that collection is
   * fully replaced (empty list clears). Name/id remain out of scope.
   *
   * <p>Admin only. Requires a design-session lock already held by the current user ({@link
   * #lockTemplate}). Does not acquire, steal, or release the lock.
   *
   * @return updated detail, or {@code null} if not found
   * @throws jakarta.ws.rs.WebApplicationException {@code 403} when the caller is not Admin or the
   *     request has no session/user; {@code 409} when unlocked or locked by another user
   */
  TemplateDetail updateTemplate(URI baseUri, String idOrName, TemplateDetail body);

  /**
   * Acquire a self-only design-session lock via {@code IPSAssemblyDesignWs.loadAssemblyTemplates}
   * ({@code lock=true}, {@code overrideLock=false}). Admin only. Does not save and does not steal
   * another user's lock. Re-lock by the same session user extends the lock.
   *
   * @return lock summary, or {@code null} if the template is not found
   * @throws jakarta.ws.rs.WebApplicationException {@code 403} when the caller is not Admin or the
   *     request has no session/user; {@code 409} when locked by another user
   */
  ObjectLockSummary lockTemplate(URI baseUri, String idOrName);

  /**
   * Release a design-session lock owned by the current Admin user/session. Does not save and does
   * not steal another user's lock.
   *
   * @return {@code Boolean.TRUE} when released; {@code null} when not found
   * @throws jakarta.ws.rs.WebApplicationException {@code 403} when the caller is not Admin; {@code
   *     409} when locked by another user
   */
  Boolean unlockTemplate(URI baseUri, String idOrName);

  /**
   * Create a modern assembly template (package/manifest model — no Widget definition XML).
   *
   * <p>{@code body.name} is required (no spaces; unique). Optional label, description, assembler,
   * and templateSource. When assembler is omitted, the adaptor uses the HTML-first default.
   *
   * @return created detail (never {@code null})
   * @throws IllegalArgumentException when the name is invalid or already exists
   */
  TemplateDetail createTemplate(URI baseUri, TemplateDetail body);

  /**
   * Delete an assembly template by numeric id or unique name (no Widget XML).
   *
   * @param baseUri the base URI (reserved for HATEOAS)
   * @param idOrName template uuid or name
   * @return {@code true} if deleted, {@code false} if not found
   * @throws IllegalArgumentException when {@code idOrName} is blank
   */
  boolean deleteTemplate(URI baseUri, String idOrName);

  /**
   * Export Workbench-equivalent design XML for one assembly template (AS-08).
   *
   * <p>Read-only: loads through {@code IPSAssemblyDesignWs} without acquiring or stealing locks.
   * Admin only.
   *
   * @param baseUri the base URI (reserved for HATEOAS)
   * @param idOrName template uuid or unique name
   * @return export payload, or {@code null} if not found
   */
  TemplateExport exportTemplate(URI baseUri, String idOrName);

  /**
   * Import one Workbench-equivalent assembly-template design XML (AS-08).
   *
   * <p>Creates a new template via {@code IPSAssemblyDesignWs} ({@code createAssemblyTemplates} then
   * {@code saveAssemblyTemplates} with {@code release=true}). Does not steal design locks. Name
   * collision is a conflict (HTTP 409) — this surface does not replace an existing template. Admin
   * only.
   *
   * @param baseUri the base URI (reserved for HATEOAS)
   * @param xml Workbench / REST export {@code assembly-template} XML
   * @return created detail (never {@code null}); {@link TemplateDetail#getName()} round-trips the
   *     imported name
   * @throws IllegalArgumentException when XML is blank, not assembly-template design XML, or the
   *     name is invalid
   */
  TemplateDetail importTemplate(URI baseUri, String xml);

  /**
   * List stored versions for one assembly template, newest first (#7569, parent #7546).
   *
   * <p>Reads require Admin or the {@code sys_securityAuditLogViewer} role property (same AuthZ as
   * the audit-log read surface).
   *
   * @param baseUri the base URI (reserved for HATEOAS)
   * @param idOrName template uuid or unique name
   * @param offset zero-based offset into the newest-first sequence
   * @param limit page size (server clamps)
   * @return page (never {@code null}); empty when the template has no stored versions
   * @throws jakarta.ws.rs.WebApplicationException {@code 403} when the caller may not view
   *     template history; {@code 404} when the template does not exist
   */
  TemplateVersionList listTemplateVersions(URI baseUri, String idOrName, int offset, int limit);

  /**
   * Load one stored template version with its full design-XML definition (#7569).
   *
   * <p>Same AuthZ as {@link #listTemplateVersions}.
   *
   * @param baseUri the base URI (reserved for HATEOAS)
   * @param idOrName template uuid or unique name
   * @param revision canonical per-template revision
   * @return detail, or {@code null} when the template or revision is not stored
   * @throws jakarta.ws.rs.WebApplicationException {@code 403} when the caller may not view
   *     template history
   */
  TemplateVersionDetail getTemplateVersion(URI baseUri, String idOrName, int revision);

  /**
   * Field-level change notes between two stored revisions of one template (#7569).
   *
   * <p>Same AuthZ as {@link #listTemplateVersions}.
   *
   * @param baseUri the base URI (reserved for HATEOAS)
   * @param idOrName template uuid or unique name
   * @param fromRevision older compared revision
   * @param toRevision newer compared revision
   * @return compare payload (never {@code null})
   * @throws jakarta.ws.rs.WebApplicationException {@code 403} when the caller may not view
   *     template history; {@code 404} when the template or either revision is not stored
   */
  TemplateVersionCompare compareTemplateVersions(
      URI baseUri, String idOrName, int fromRevision, int toRevision);

  /**
   * Restore a template to a stored previous version (#7569).
   *
   * <p>Applies the stored revision's design-XML definition onto the live template and saves it as
   * a new revision (append-only history — restores never rewrite stored rows). Admin only, and
   * requires the same design-session lock as {@link #updateTemplate}.
   *
   * @param baseUri the base URI (reserved for HATEOAS)
   * @param idOrName template uuid or unique name
   * @param revision canonical per-template revision to restore from
   * @return updated detail (never {@code null})
   * @throws jakarta.ws.rs.WebApplicationException {@code 403} when the caller is not Admin;
   *     {@code 404} when the template or revision is not stored; {@code 409} when the
   *     design-session lock is missing or held by another user
   */
  TemplateDetail restoreTemplateVersion(URI baseUri, String idOrName, int revision);
}
