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
import com.percussion.system.utils.PSSiteManageBean;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.List;
import java.util.NoSuchElementException;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Public REST surface for the durable template version store (#7546, #7569).
 *
 * <pre>
 *   GET  /Rhythmyx/rest/template-versions?templateId={id}
 *   GET  /Rhythmyx/rest/template-versions/{templateId}/{revision}
 *   GET  /Rhythmyx/rest/template-versions/{templateId}/compare?from={v}&amp;to={v}
 *   POST /Rhythmyx/rest/template-versions/{templateId}/restore
 * </pre>
 *
 * <p>AuthZ matches the audit-log surface: reads require the Admin role or role property {@code
 * sys_securityAuditLogViewer}; restore requires the Admin role (same gate as the template design
 * surface). Unauthorized callers receive HTTP 403.
 *
 * <p>Bean id {@code restTemplateVersionResource} is registered on the {@code rest-jax-rs} CXF
 * server in {@code sitemanage-beans.xml}.
 */
@PSSiteManageBean(value = "restTemplateVersionResource")
@Path("/template-versions")
@Tag(name = "Template Versions", description = "Durable assembly-template version history API")
public class TemplateVersionResource {

  private static final Logger log = LogManager.getLogger(TemplateVersionResource.class);

  private final ITemplateVersionAdaptor adaptor;

  public TemplateVersionResource() {
    this.adaptor = null;
  }

  @Autowired
  public TemplateVersionResource(ITemplateVersionAdaptor adaptor) {
    this.adaptor = adaptor;
  }

  @GET
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "List recorded versions of one template",
      description =
          "Returns recorded revisions oldest first. Requires Admin role or role property"
              + " sys_securityAuditLogViewer=true.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = PSTemplateVersion.class))),
        @ApiResponse(responseCode = "400", description = "Invalid template id"),
        @ApiResponse(responseCode = "403", description = "Caller not allowed to view history"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public List<PSTemplateVersion> listVersions(
      @Parameter(description = "Template row id (TEMPLATE_ID)") @QueryParam("templateId")
          long templateId) {
    try {
      return requireAdaptor().listVersions(requireTemplateId(templateId));
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.BAD_REQUEST);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Template version list failed", e);
      throw new WebApplicationException("Failed to list template versions", e, 500);
    }
  }

  @GET
  @Path("/{templateId}/{revision}")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Get one recorded template revision",
      description =
          "Loads a single durable snapshot. Requires Admin role or role property"
              + " sys_securityAuditLogViewer=true.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = PSTemplateVersion.class))),
        @ApiResponse(responseCode = "400", description = "Invalid template id or revision"),
        @ApiResponse(responseCode = "403", description = "Caller not allowed to view history"),
        @ApiResponse(responseCode = "404", description = "Revision not recorded"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public PSTemplateVersion getVersion(
      @Parameter(description = "Template row id (TEMPLATE_ID)") @PathParam("templateId")
          long templateId,
      @Parameter(description = "Recorded revision (1-based)") @PathParam("revision")
          int revision) {
    try {
      PSTemplateVersion snapshot =
          requireAdaptor().getVersion(requireTemplateId(templateId), requireRevision(revision));
      if (snapshot == null) {
        throw new WebApplicationException(
            "Template version not found: templateId=" + templateId + ", revision=" + revision,
            Response.Status.NOT_FOUND);
      }
      return snapshot;
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.BAD_REQUEST);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Template version fetch failed", e);
      throw new WebApplicationException("Failed to load template version", e, 500);
    }
  }

  @GET
  @Path("/{templateId}/compare")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Compare two recorded template revisions",
      description =
          "Returns field-level change notes from one revision to another. Requires Admin role or"
              + " role property sys_securityAuditLogViewer=true.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = TemplateVersionComparison.class))),
        @ApiResponse(responseCode = "400", description = "Invalid template id or revisions"),
        @ApiResponse(responseCode = "403", description = "Caller not allowed to view history"),
        @ApiResponse(responseCode = "404", description = "Either revision not recorded"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public TemplateVersionComparison compareVersions(
      @Parameter(description = "Template row id (TEMPLATE_ID)") @PathParam("templateId")
          long templateId,
      @Parameter(description = "Older recorded revision") @QueryParam("from") int from,
      @Parameter(description = "Newer recorded revision") @QueryParam("to") int to) {
    try {
      return requireAdaptor()
          .compareVersions(requireTemplateId(templateId), requireRevision(from), requireRevision(to));
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.BAD_REQUEST);
    } catch (NoSuchElementException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.NOT_FOUND);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Template version compare failed", e);
      throw new WebApplicationException("Failed to compare template versions", e, 500);
    }
  }

  @POST
  @Path("/{templateId}/restore")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Restore a template to a recorded revision",
      description =
          "Writes a new head revision whose definition is the stored one (audit trail stays"
              + " append-only). Admin only, and the template design-session lock must be held by"
              + " the current user (same protection as PUT /templates).",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK — the newly written snapshot",
            content = @Content(schema = @Schema(implementation = PSTemplateVersion.class))),
        @ApiResponse(responseCode = "400", description = "Invalid template id or revision"),
        @ApiResponse(responseCode = "403", description = "Caller is not Admin"),
        @ApiResponse(responseCode = "404", description = "Template or revision not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Design lock not held by the current user"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public PSTemplateVersion restoreVersion(
      @Parameter(description = "Template row id (TEMPLATE_ID)") @PathParam("templateId")
          long templateId,
      TemplateVersionRestoreRequest body) {
    try {
      if (body == null) {
        throw new IllegalArgumentException("Restore request body is required");
      }
      return requireAdaptor()
          .restoreVersion(requireTemplateId(templateId), requireRevision(body.getRevision()));
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.BAD_REQUEST);
    } catch (NoSuchElementException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.NOT_FOUND);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Template version restore failed", e);
      throw new WebApplicationException("Failed to restore template version", e, 500);
    }
  }

  private ITemplateVersionAdaptor requireAdaptor() {
    if (adaptor == null) {
      throw new WebApplicationException("Template version adaptor not configured", 503);
    }
    return adaptor;
  }

  private static long requireTemplateId(long templateId) {
    if (templateId <= 0) {
      throw new IllegalArgumentException("templateId must be a positive template row id");
    }
    return templateId;
  }

  private static int requireRevision(int revision) {
    if (revision < 1) {
      throw new IllegalArgumentException("revision must be >= 1");
    }
    return revision;
  }
}
