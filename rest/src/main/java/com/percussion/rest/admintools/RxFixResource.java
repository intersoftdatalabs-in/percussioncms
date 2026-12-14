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

import com.percussion.system.utils.PSSiteManageBean;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.List;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Admin-only REST surface for the legacy RxFix database fix-up tool (#8176).
 *
 * <p><strong>Deprecated</strong> since #8197: use the unified {@link DoctorResource} ({@code
 * /services/doctor/*}) instead. This resource stays functional as a compatibility alias so
 * existing integrations keep working; it will be removed in a later release.
 *
 * <pre>
 *   GET  /Rhythmyx/services/rxfix/fixes
 *   POST /Rhythmyx/services/rxfix/preview
 *   POST /Rhythmyx/services/rxfix/execute
 * </pre>
 *
 * <p>AuthZ is enforced in the sitemanage apibridge ({@link IRxFixAdaptor}); non-admins receive HTTP
 * 403. Bean id {@code restRxFixResource} is registered on the {@code rest-jax-rs} CXF server in
 * {@code sitemanage-beans.xml}.
 *
 * @deprecated superseded by {@link DoctorResource}; use {@code /services/doctor/*}.
 */
@Deprecated(since = "8.2", forRemoval = false)
@PSSiteManageBean(value = "restRxFixResource")
@Path("/rxfix")
@Tag(name = "RxFix", description = "Admin database fix-up (RxFix) list, preview, and execute API")
public class RxFixResource {

  private static final Logger log = LogManager.getLogger(RxFixResource.class);

  private final IRxFixAdaptor adaptor;

  /** No-arg constructor for bean-discovery edge cases. */
  public RxFixResource() {
    this.adaptor = null;
  }

  @Autowired
  public RxFixResource(IRxFixAdaptor adaptor) {
    this.adaptor = adaptor;
  }

  @GET
  @Path("/fixes")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "List RxFix modules",
      description = "Returns the selectable database fix-up modules. Requires the Admin role.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(array = @ArraySchema(schema = @Schema(implementation = RxFixSummary.class)))),
        @ApiResponse(responseCode = "403", description = "Caller is not an administrator"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public List<RxFixSummary> listFixes() {
    try {
      return requireAdaptor().listFixes();
    } catch (WebApplicationException e) {
      throw e;
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.BAD_REQUEST);
    } catch (Exception e) {
      log.error("Failed to list RxFix modules", e);
      throw new WebApplicationException("Failed to list RxFix modules", e, 500);
    }
  }

  @POST
  @Path("/preview")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Preview (dry run) selected RxFix modules",
      description =
          "Runs the selected fix-up modules in preview/dry-run mode. Requires the Admin role.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(array = @ArraySchema(schema = @Schema(implementation = RxFixReport.class)))),
        @ApiResponse(responseCode = "400", description = "Empty or unknown fix selection"),
        @ApiResponse(responseCode = "403", description = "Caller is not an administrator"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public List<RxFixReport> preview(RxFixRequest request) {
    try {
      return requireAdaptor().preview(requireFixes(request));
    } catch (WebApplicationException e) {
      throw e;
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.BAD_REQUEST);
    } catch (Exception e) {
      log.error("Failed to preview RxFix modules", e);
      throw new WebApplicationException("Failed to preview RxFix modules", e, 500);
    }
  }

  @POST
  @Path("/execute")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Execute selected RxFix modules",
      description = "Runs the selected fix-up modules for real. Requires the Admin role.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(array = @ArraySchema(schema = @Schema(implementation = RxFixReport.class)))),
        @ApiResponse(responseCode = "400", description = "Empty or unknown fix selection"),
        @ApiResponse(responseCode = "403", description = "Caller is not an administrator"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public List<RxFixReport> execute(RxFixRequest request) {
    try {
      return requireAdaptor().execute(requireFixes(request));
    } catch (WebApplicationException e) {
      throw e;
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.BAD_REQUEST);
    } catch (Exception e) {
      log.error("Failed to execute RxFix modules", e);
      throw new WebApplicationException("Failed to execute RxFix modules", e, 500);
    }
  }

  private static List<String> requireFixes(RxFixRequest request) {
    if (request == null) {
      throw new IllegalArgumentException("RxFixRequest body is required");
    }
    return request.getFixes();
  }

  private IRxFixAdaptor requireAdaptor() {
    if (adaptor == null) {
      throw new WebApplicationException(
          "RxFix adaptor not configured", Response.Status.SERVICE_UNAVAILABLE);
    }
    return adaptor;
  }
}
