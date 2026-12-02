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
import com.percussion.system.utils.PSSiteManageBean;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.parameters.RequestBody;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.UriInfo;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Autowired;

/** REST resource for Template operations. Sunny Sal: "Templates resource, assembly ka force!" */
@PSSiteManageBean(value = "restTemplatesResource")
@Path("/templates")
@XmlRootElement
@Tag(name = "Templates", description = "Template operations")
public class TemplatesResource {

  private final ITemplatesAdaptor adaptor;

  @Context private UriInfo uriInfo;

  public TemplatesResource() {
    this.adaptor = null;
  }

  @Autowired
  public TemplatesResource(ITemplatesAdaptor adaptor) {
    this.adaptor = adaptor;
  }

  /**
   * Lists all template summaries for design-time catalog.
   *
   * @return TemplateSummaryList of all templates
   */
  @GET
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List all templates",
      description = "Lists all assembly templates as summaries (design catalog).",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array =
                        @ArraySchema(schema = @Schema(implementation = TemplateSummary.class)))),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public TemplateSummaryList listAllTemplates() {
    try {
      var summaries =
          Optional.ofNullable(adaptor.listAllTemplateSummaries(uriInfo.getBaseUri()))
              .orElse(List.of());
      return new TemplateSummaryList(summaries);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      // Preserve cause so log analysis retains the original stack/type
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Lists legacy variant template summaries (AS-10 read surface).
   *
   * <p>Variant templates are legacy XSL variant-style templates. They are readable catalog
   * objects; edits ride the normal template save path. Each row carries {@code variant=true}.
   *
   * @return TemplateSummaryList of variant templates only
   */
  @GET
  @Path("/variants")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List legacy variant templates",
      description =
          "Lists legacy variant assembly templates as summaries (AS-10 read surface)."
              + " Each row carries variant=true. Variant edits ride the normal template save path.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array =
                        @ArraySchema(schema = @Schema(implementation = TemplateSummary.class)))),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public TemplateSummaryList listVariantTemplates() {
    try {
      var summaries =
          Optional.ofNullable(adaptor.listVariantTemplateSummaries(uriInfo.getBaseUri()))
              .orElse(List.of());
      return new TemplateSummaryList(summaries);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Lists available Templates by Filter.
   *
   * @param filter TemplateFilter to use for listing TemplateSummaries.
   * @return TemplateSummaryList of matching templates.
   */
  @POST
  @Consumes({MediaType.APPLICATION_JSON})
  @Path("/summaries-by-filter")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List available Templates by Filter",
      description = "Lists Templates available for a given filter.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array =
                        @ArraySchema(
                            schema = @Schema(implementation = TemplateSummary.class),
                            arraySchema = @Schema(implementation = TemplateSummaryList.class)),
                    examples =
                        @ExampleObject(
                            value =
                                "{\n"
                                    + "  \"TemplateSummaryList\": [\n"
                                    + "    {\n"
                                    + "      \"templateDescription\": \"Template used to render the"
                                    + " page as XML.\",\n"
                                    + "      \"templateId\": 347,\n"
                                    + "      \"templateLabel\": \"perc.pageXml\",\n"
                                    + "      \"templateName\": \"perc.pageXml\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"templateId\": 343,\n"
                                    + "      \"templateLabel\": \"perc.title\",\n"
                                    + "      \"templateName\": \"perc.pageDatabase\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"templateDescription\": \"The dispatch template for"
                                    + " page assembly\",\n"
                                    + "      \"templateId\": 345,\n"
                                    + "      \"templateLabel\": \"Percussion Page Dispatch\",\n"
                                    + "      \"templateName\": \"perc.pageDispatcher\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"templateId\": 335,\n"
                                    + "      \"templateLabel\": \"Plain\",\n"
                                    + "      \"templateName\": \"perc.base.plain\"\n"
                                    + "    }\n"
                                    + "  ]\n"
                                    + "}"))),
        @ApiResponse(responseCode = "404", description = "No Templates found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public TemplateSummaryList listTemplateSummariesByFilter(
      @RequestBody(
              description = "TemplateFilter to use for listing TemplateSummaries.",
              required = true,
              content =
                  @Content(
                      schema = @Schema(implementation = TemplateFilter.class),
                      examples =
                          @ExampleObject(value = "{\"TemplateFilter\":{\"contentId\":\"27308\"}}")))
          @Valid
          TemplateFilter filter) {
    try {
      var summaries =
          Optional.ofNullable(adaptor.listTemplateSummaries(uriInfo.getBaseUri(), filter))
              .orElse(List.of());
      if (summaries.isEmpty()) {
        throw new WebApplicationException("Not Found.", 404);
      }
      return new TemplateSummaryList(summaries);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      // Preserve cause so log analysis retains the original stack/type
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Imports one Workbench-equivalent assembly-template design XML (AS-08). Create-only: a name that
   * already exists is 409. Does not steal design locks. Admin only.
   *
   * @param xml {@code assembly-template} design XML (same document as GET export / Workbench)
   * @return created TemplateDetail; name round-trips from the XML
   */
  @POST
  @Path("/import")
  @Consumes({MediaType.APPLICATION_XML, MediaType.TEXT_XML})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Import assembly template design XML",
      description =
          "Admin-only AS-08 import of one assembly template from Workbench-equivalent design XML"
              + " (same document as GET /templates/{idOrName}/export when that export is installed,"
              + " otherwise the Workbench assembly-template export). Creates via"
              + " IPSAssemblyDesignWs. Duplicate name is 409 (no replace). Does not acquire locks"
              + " on existing templates or steal locks. Save releases the new object's lock.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Imported",
            content = @Content(schema = @Schema(implementation = TemplateDetail.class))),
        @ApiResponse(responseCode = "400", description = "Invalid or missing assembly-template XML"),
        @ApiResponse(responseCode = "403", description = "Caller is not Admin"),
        @ApiResponse(
            responseCode = "409",
            description = "Template name already exists (no replace policy)"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public TemplateDetail importTemplate(
      @RequestBody(
              required = true,
              description = "Workbench-equivalent assembly-template design XML",
              content = @Content(mediaType = MediaType.APPLICATION_XML))
          String xml) {
    try {
      TemplateDetail detail = adaptor.importTemplate(uriInfo.getBaseUri(), xml);
      if (detail == null) {
        throw new WebApplicationException("Failed to import template", 500);
      }
      return detail;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @GET
  @Path("/{idOrName}")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get template design detail",
      description =
          "Template detail including bindings and slots. Source is included when present."
              + " Create is POST /templates. Delete is DELETE /templates/{idOrName}."
              + " Design-session lock is POST .../lock and POST .../unlock.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = TemplateDetail.class))),
        @ApiResponse(responseCode = "404", description = "Template not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public TemplateDetail getTemplate(@PathParam("idOrName") String idOrName) {
    try {
      TemplateDetail detail = adaptor.getTemplate(uriInfo.getBaseUri(), idOrName);
      if (detail == null) {
        throw new WebApplicationException("Template not found: " + idOrName, 404);
      }
      return detail;
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      // Preserve cause so log analysis retains the original stack/type
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Update template design fields",
      description =
          "Admin. Requires a design-session lock already held by the current user/session"
              + " (POST .../lock). Updates mutable template fields: label, description,"
              + " templateSource, and/or assembler. When assembler is present it must be"
              + " non-blank. When bindings, slots, or associatedContentTypes is present"
              + " (including empty), replaces that collection. Omit fields to leave unchanged."
              + " Unknown associated content-type id/name is 400. associatedSites is read-only"
              + " output (site publishing usage) and is ignored on PUT. Name/id remain"
              + " unsupported. Does"
              + " not acquire or release the lock (POST .../unlock). Unlocked or stolen lock is"
              + " 409. Non-Admin is 403.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated (lock is still held)",
            content = @Content(schema = @Schema(implementation = TemplateDetail.class))),
        @ApiResponse(responseCode = "400", description = "Invalid input"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Template not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Design lock required, or locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public TemplateDetail updateTemplate(
      @PathParam("idOrName") String idOrName, TemplateDetail body) {
    try {
      TemplateDetail detail = adaptor.updateTemplate(uriInfo.getBaseUri(), idOrName, body);
      if (detail == null) {
        throw new WebApplicationException("Template not found: " + idOrName, 404);
      }
      return detail;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Locks an assembly template for a design session.
   *
   * @param idOrName template uuid or unique name
   * @return lock summary
   */
  @POST
  @Path("/{idOrName}/lock")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Lock template design session",
      description =
          "Admin. Acquires a self-only design-session lock via IPSAssemblyDesignWs"
              + ".loadAssemblyTemplates (lock=true, overrideLock=false). Does not save. Does not"
              + " steal another user's lock. Re-lock by the same session user extends the lock.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Locked",
            content = @Content(schema = @Schema(implementation = ObjectLockSummary.class))),
        @ApiResponse(responseCode = "400", description = "Invalid id/name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Template not found"),
        @ApiResponse(responseCode = "409", description = "Locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ObjectLockSummary lockTemplate(@PathParam("idOrName") String idOrName) {
    try {
      ObjectLockSummary summary = adaptor.lockTemplate(uriInfo.getBaseUri(), idOrName);
      if (summary == null) {
        throw new WebApplicationException("Template not found: " + idOrName, 404);
      }
      return summary;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Unlocks an assembly template design session.
   *
   * @param idOrName template uuid or unique name
   * @return 204 when released
   */
  @POST
  @Path("/{idOrName}/unlock")
  @Operation(
      summary = "Unlock template design session",
      description =
          "Admin. Releases a design-session lock owned by the current user/session. Does not save."
              + " Locks held by another user are not stolen (409).",
      responses = {
        @ApiResponse(responseCode = "204", description = "Unlocked"),
        @ApiResponse(responseCode = "400", description = "Invalid id/name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Template not found"),
        @ApiResponse(responseCode = "409", description = "Locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response unlockTemplate(@PathParam("idOrName") String idOrName) {
    try {
      Boolean released = adaptor.unlockTemplate(uriInfo.getBaseUri(), idOrName);
      if (released == null) {
        throw new WebApplicationException("Template not found: " + idOrName, 404);
      }
      return Response.noContent().build();
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Creates a modern assembly template (no Widget definition XML).
   *
   * @param body TemplateDetail; {@code name} required
   * @return created TemplateDetail
   */
  @POST
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Create assembly template",
      description =
          "Creates a template via the modern assembly catalog (package/manifest). Name is"
              + " required and must be unique with no spaces. Optional label, description,"
              + " assembler (defaults to HTML-first), and templateSource. Does not write Widget"
              + " definition XML.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Created",
            content = @Content(schema = @Schema(implementation = TemplateDetail.class))),
        @ApiResponse(responseCode = "400", description = "Invalid input or duplicate name"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public TemplateDetail createTemplate(TemplateDetail body) {
    try {
      TemplateDetail detail = adaptor.createTemplate(uriInfo.getBaseUri(), body);
      if (detail == null) {
        throw new WebApplicationException("Failed to create template", 500);
      }
      return detail;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Deletes an assembly template (no Widget definition XML).
   *
   * @param idOrName template uuid or unique name
   * @return 204 when deleted
   */
  @DELETE
  @Path("/{idOrName}")
  @Operation(
      summary = "Delete assembly template",
      description =
          "Deletes a template from the modern assembly catalog (package/manifest). Does not"
              + " write Widget definition XML.",
      responses = {
        @ApiResponse(responseCode = "204", description = "Deleted"),
        @ApiResponse(responseCode = "400", description = "Invalid input"),
        @ApiResponse(responseCode = "404", description = "Template not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response deleteTemplate(@PathParam("idOrName") String idOrName) {
    try {
      boolean deleted = adaptor.deleteTemplate(uriInfo.getBaseUri(), idOrName);
      if (!deleted) {
        throw new WebApplicationException("Template not found: " + idOrName, 404);
      }
      return Response.noContent().build();
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Downloads Workbench-equivalent assembly-template design XML (AS-08 export). Import is a later
   * slice. Read-only: does not acquire or steal design locks.
   *
   * @param idOrName template uuid or unique name
   * @return XML attachment named from the template name
   */
  @GET
  @Path("/{idOrName}/export")
  @Produces({MediaType.APPLICATION_XML, MediaType.TEXT_XML})
  @Operation(
      summary = "Export assembly template design XML",
      description =
          "Admin-only AS-08 export of one assembly template as Workbench-equivalent design"
              + " XML (loaded via IPSAssemblyDesignWs). Read-only: does not acquire or steal"
              + " locks. Import is not implemented on this path. Content-Disposition filename"
              + " is derived from the template name.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Design XML",
            content = @Content(mediaType = MediaType.APPLICATION_XML)),
        @ApiResponse(responseCode = "403", description = "Caller is not Admin"),
        @ApiResponse(responseCode = "404", description = "Template not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response exportTemplate(@PathParam("idOrName") String idOrName) {
    try {
      TemplateExport exported = adaptor.exportTemplate(uriInfo.getBaseUri(), idOrName);
      if (exported == null || exported.getXml() == null) {
        throw new WebApplicationException("Template not found: " + idOrName, 404);
      }
      String filename = exportFilename(exported.getName());
      return Response.ok(exported.getXml(), MediaType.APPLICATION_XML)
          .header("Content-Disposition", "attachment; filename=\"" + filename + "\"")
          .build();
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Basename for {@code Content-Disposition}. Strips characters that are unsafe in HTTP filenames
   * (quotes, controls, path separators). Not a filesystem path.
   */
  static String exportFilename(String templateName) {
    String raw = templateName == null ? "" : templateName.trim();
    StringBuilder sb = new StringBuilder();
    for (int i = 0; i < raw.length(); i++) {
      char c = raw.charAt(i);
      if (c <= 31 || c == 127 || c == '"' || c == '\\' || c == '/' || c == ':') {
        sb.append('_');
      } else {
        sb.append(c);
      }
    }
    String base = sb.toString().trim();
    if (base.isEmpty()) {
      base = "template";
    }
    if (!base.toLowerCase(Locale.ROOT).endsWith(".xml")) {
      base = base + ".xml";
    }
    return base;
  }

  /**
   * Lists stored versions for one assembly template, newest first (#7569).
   *
   * @param idOrName template uuid or unique name
   * @param offset zero-based offset into the newest-first sequence
   * @param limit page size (server clamps)
   * @return version page with total
   */
  @GET
  @Path("/{idOrName}/versions")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List stored template versions",
      description =
          "Newest-first page of durable template versions with canonical per-template"
              + " revisions. Requires Admin or the sys_securityAuditLogViewer role property"
              + " (same AuthZ as the audit-log read surface).",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = TemplateVersionList.class))),
        @ApiResponse(responseCode = "400", description = "Invalid input"),
        @ApiResponse(responseCode = "403", description = "Caller may not view template history"),
        @ApiResponse(responseCode = "404", description = "Template not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public TemplateVersionList listTemplateVersions(
      @PathParam("idOrName") String idOrName,
      @QueryParam("offset") @DefaultValue("0") int offset,
      @QueryParam("limit") @DefaultValue("50") int limit) {
    try {
      TemplateVersionList page =
          adaptor.listTemplateVersions(uriInfo.getBaseUri(), idOrName, offset, limit);
      if (page == null) {
        throw new WebApplicationException("Template not found: " + idOrName, 404);
      }
      return page;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Loads one stored template version with its full design-XML definition (#7569).
   *
   * @param idOrName template uuid or unique name
   * @param revision canonical per-template revision
   * @return version detail including design XML
   */
  @GET
  @Path("/{idOrName}/versions/{revision}")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get one stored template version",
      description =
          "Loads a single stored template revision with its full design-XML definition"
              + " (the restore source of truth). Requires Admin or the"
              + " sys_securityAuditLogViewer role property.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = TemplateVersionDetail.class))),
        @ApiResponse(responseCode = "400", description = "Invalid input"),
        @ApiResponse(responseCode = "403", description = "Caller may not view template history"),
        @ApiResponse(responseCode = "404", description = "Template or revision not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public TemplateVersionDetail getTemplateVersion(
      @PathParam("idOrName") String idOrName, @PathParam("revision") int revision) {
    try {
      TemplateVersionDetail detail =
          adaptor.getTemplateVersion(uriInfo.getBaseUri(), idOrName, revision);
      if (detail == null) {
        throw new WebApplicationException(
            "Template version not found: " + idOrName + " revision " + revision, 404);
      }
      return detail;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Compares two stored revisions of one template (#7569).
   *
   * @param idOrName template uuid or unique name
   * @param from older compared revision
   * @param to newer compared revision
   * @return field-level change notes
   */
  @GET
  @Path("/{idOrName}/versions/compare")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Compare two stored template versions",
      description =
          "Field-level change notes between two stored revisions of one template."
              + " Requires Admin or the sys_securityAuditLogViewer role property.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = TemplateVersionCompare.class))),
        @ApiResponse(responseCode = "400", description = "Invalid input"),
        @ApiResponse(responseCode = "403", description = "Caller may not view template history"),
        @ApiResponse(responseCode = "404", description = "Template or revision not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public TemplateVersionCompare compareTemplateVersions(
      @PathParam("idOrName") String idOrName,
      @QueryParam("from") int from,
      @QueryParam("to") int to) {
    try {
      TemplateVersionCompare compared =
          adaptor.compareTemplateVersions(uriInfo.getBaseUri(), idOrName, from, to);
      if (compared == null) {
        throw new WebApplicationException("Template not found: " + idOrName, 404);
      }
      return compared;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Restores a template to a stored previous version (#7569).
   *
   * <p>Applies the stored revision's design XML onto the live template and saves it as a new
   * revision (append-only history). Admin only; requires the same design-session lock as PUT
   * (POST .../lock).
   *
   * @param idOrName template uuid or unique name
   * @param revision canonical per-template revision to restore from
   * @return updated template detail
   */
  @POST
  @Path("/{idOrName}/versions/{revision}/restore")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Restore template to a stored version",
      description =
          "Admin-only restore: applies the stored revision's design-XML definition onto the"
              + " live template and saves it as a new revision (history stays append-only)."
              + " Requires a design-session lock already held by the current user/session"
              + " (POST .../lock).",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Restored (lock is still held)",
            content = @Content(schema = @Schema(implementation = TemplateDetail.class))),
        @ApiResponse(responseCode = "400", description = "Invalid input"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Template or revision not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Design lock required, or locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public TemplateDetail restoreTemplateVersion(
      @PathParam("idOrName") String idOrName, @PathParam("revision") int revision) {
    try {
      TemplateDetail detail =
          adaptor.restoreTemplateVersion(uriInfo.getBaseUri(), idOrName, revision);
      if (detail == null) {
        throw new WebApplicationException(
            "Template version not found: " + idOrName + " revision " + revision, 404);
      }
      return detail;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }
}
