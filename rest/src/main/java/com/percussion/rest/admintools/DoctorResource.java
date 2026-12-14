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
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.List;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Unified Admin-only Doctor REST surface (#8197).
 *
 * <pre>
 *   GET  /Rhythmyx/services/doctor/commands
 *   GET  /Rhythmyx/services/doctor/fixes
 *   POST /Rhythmyx/services/doctor/preview
 *   POST /Rhythmyx/services/doctor/execute
 *   POST /Rhythmyx/services/doctor/commands/{command}
 * </pre>
 *
 * <p>Supersedes the standalone {@link RxFixResource} ({@code /services/rxfix/*}, deprecated):
 * diagnostics, cleanups, and repository fixes live here now. AuthZ is enforced in the
 * sitemanage apibridge ({@link IDoctorAdaptor}); non-admins receive HTTP 403. Bean id {@code
 * restDoctorResource} is registered on the {@code rest-jax-rs} CXF server in {@code
 * sitemanage-beans.xml}.
 */
@PSSiteManageBean(value = "restDoctorResource")
@Path("/doctor")
@Tag(name = "Doctor", description = "Unified Admin Doctor diagnostics, cleanup, and fix API")
public class DoctorResource {

  private static final Logger log = LogManager.getLogger(DoctorResource.class);

  private final IDoctorAdaptor adaptor;

  /** No-arg constructor for bean-discovery edge cases. */
  public DoctorResource() {
    this.adaptor = null;
  }

  @Autowired
  public DoctorResource(IDoctorAdaptor adaptor) {
    this.adaptor = adaptor;
  }

  @GET
  @Path("/commands")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "List Doctor commands",
      description =
          "Returns the unified diagnostics, cleanup, and repository-fix catalog. Requires the Admin role.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(array = @ArraySchema(schema = @Schema(implementation =
                    DoctorCommandSummary.class)))),
        @ApiResponse(responseCode = "403", description = "Caller is not an administrator"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public List<DoctorCommandSummary> listCommands() {
    try {
      return requireAdaptor().listCommands();
    } catch (WebApplicationException e) {
      throw e;
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (Exception e) {
      log.error("Failed to list Doctor commands", e);
      throw new WebApplicationException("Failed to list Doctor commands", e, 500);
    }
  }

  @GET
  @Path("/fixes")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "List repository fixes",
      description =
          "Returns the selectable database fix-up modules. Requires the Admin role.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(array = @ArraySchema(schema = @Schema(implementation =
                    RxFixSummary.class)))),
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
    } catch (Exception e) {
      log.error("Failed to list Doctor repository fixes", e);
      throw new WebApplicationException("Failed to list Doctor repository fixes", e, 500);
    }
  }

  @POST
  @Path("/preview")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Preview (dry run) selected repository fixes",
      description =
          "Runs the selected fix-up modules in preview/dry-run mode. Requires the Admin role.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(array = @ArraySchema(schema = @Schema(implementation =
                    RxFixReport.class)))),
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
      log.error("Failed to preview Doctor repository fixes", e);
      throw new WebApplicationException("Failed to preview Doctor repository fixes", e, 500);
    }
  }

  @POST
  @Path("/execute")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Execute selected repository fixes",
      description = "Runs the selected fix-up modules for real. Requires the Admin role.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(array = @ArraySchema(schema = @Schema(implementation =
                    RxFixReport.class)))),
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
      log.error("Failed to execute Doctor repository fixes", e);
      throw new WebApplicationException("Failed to execute Doctor repository fixes", e, 500);
    }
  }

  @POST
  @Path("/commands/{command}")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Run one Doctor command",
      description =
          "Runs a catalog command (diagnostics or cleanups). Omitted dryRun means preview; explicit"
              + " \"dryRun\": false applies. Requires the Admin role.",
      responses = {
        @ApiResponse(responseCode = "200", description = "OK"),
        @ApiResponse(responseCode = "400", description = "Invalid command options"),
        @ApiResponse(responseCode = "403", description = "Caller is not an administrator"),
        @ApiResponse(responseCode = "404", description = "Unknown command"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public DoctorCommandReport runCommand(
      @PathParam("command") String command, DoctorCommandRequest request) {
    try {
      return requireAdaptor().runCommand(command, request);
    } catch (WebApplicationException e) {
      throw e;
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (UnknownDoctorCommandException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.NOT_FOUND);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.BAD_REQUEST);
    } catch (Exception e) {
      log.error("Failed to run Doctor command", e);
      throw new WebApplicationException("Failed to run Doctor command", e, 500);
    }
  }

  private static List<String> requireFixes(RxFixRequest request) {
    if (request == null) {
      throw new IllegalArgumentException("RxFixRequest body is required");
    }
    return request.getFixes();
  }

  private IDoctorAdaptor requireAdaptor() {
    if (adaptor == null) {
      throw new WebApplicationException(
          "Doctor adaptor not configured", Response.Status.SERVICE_UNAVAILABLE);
    }
    return adaptor;
  }
}
