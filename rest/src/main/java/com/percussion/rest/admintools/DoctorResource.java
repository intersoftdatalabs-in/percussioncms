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
import java.util.function.Supplier;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Unified Admin Doctor REST surface (#8197): diagnostics, cleanups, and the folded RxFix
 * repository/DB fixes. Supersedes the standalone {@code /rxfix} REST surface added in #8176.
 *
 * <pre>
 *   GET  /Rhythmyx/services/doctor/commands
 *   POST /Rhythmyx/services/doctor/commands/{command}
 *   GET  /Rhythmyx/services/doctor/fixes
 *   POST /Rhythmyx/services/doctor/fixes/preview
 *   POST /Rhythmyx/services/doctor/fixes/execute
 * </pre>
 *
 * <p>AuthZ is enforced in the sitemanage apibridge ({@link IDoctorAdaptor}); non-admins receive
 * HTTP 403. Dry-run is the default for command and fix preview requests. Bean id {@code
 * restDoctorResource} is registered on the {@code rest-jax-rs} CXF server in {@code
 * sitemanage-beans.xml}.
 */
@PSSiteManageBean(value = "restDoctorResource")
@Path("/doctor")
@Tag(name = "Doctor", description = "Admin diagnostics, cleanups, and repository fixes")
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
      summary = "List doctor commands",
      description = "Returns the diagnostic and cleanup commands. Requires the Admin role.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array =
                        @ArraySchema(schema = @Schema(implementation = DoctorCommandSummary.class)))),
        @ApiResponse(responseCode = "403", description = "Caller is not an administrator"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public List<DoctorCommandSummary> listCommands() {
    return invoke(() -> requireAdaptor().listCommands());
  }

  @POST
  @Path("/commands/{command}")
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Operation(
      summary = "Run a doctor command",
      description =
          "Runs a diagnostic or cleanup command. Dry-run is the default when dryRun is omitted. "
              + "Requires the Admin role.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = DoctorCommandReport.class))),
        @ApiResponse(responseCode = "400", description = "Invalid command request"),
        @ApiResponse(responseCode = "403", description = "Caller is not an administrator"),
        @ApiResponse(responseCode = "404", description = "Unknown doctor command"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public DoctorCommandReport runCommand(
      @PathParam("command") String command, DoctorCommandRequest request) {
    return invoke(() -> requireAdaptor().runCommand(command, request));
  }

  @GET
  @Path("/fixes")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "List repository fix modules",
      description = "Returns the selectable RxFix repository/DB fix modules. Requires Admin.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array = @ArraySchema(schema = @Schema(implementation = DoctorFixSummary.class)))),
        @ApiResponse(responseCode = "403", description = "Caller is not an administrator"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public List<DoctorFixSummary> listFixes() {
    return invoke(() -> requireAdaptor().listFixes());
  }

  @POST
  @Path("/fixes/preview")
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Operation(
      summary = "Preview (dry run) selected repository fix modules",
      description = "Runs the selected fixes in preview mode. Requires the Admin role.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array = @ArraySchema(schema = @Schema(implementation = DoctorFixReport.class)))),
        @ApiResponse(responseCode = "400", description = "Empty or unknown fix selection"),
        @ApiResponse(responseCode = "403", description = "Caller is not an administrator"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public List<DoctorFixReport> previewFixes(DoctorFixRequest request) {
    return invoke(() -> requireAdaptor().previewFixes(requireFixes(request)));
  }

  @POST
  @Path("/fixes/execute")
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Operation(
      summary = "Execute selected repository fix modules",
      description = "Runs the selected fixes for real. Requires the Admin role.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array = @ArraySchema(schema = @Schema(implementation = DoctorFixReport.class)))),
        @ApiResponse(responseCode = "400", description = "Empty or unknown fix selection"),
        @ApiResponse(responseCode = "403", description = "Caller is not an administrator"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public List<DoctorFixReport> executeFixes(DoctorFixRequest request) {
    return invoke(() -> requireAdaptor().executeFixes(requireFixes(request)));
  }

  private static <T> T invoke(Supplier<T> call) {
    try {
      return call.get();
    } catch (WebApplicationException e) {
      throw e;
    } catch (SecurityException e) {
      throw new WebApplicationException(
          e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (UnknownDoctorCommandException e) {
      throw new WebApplicationException(
          e.getMessage(), e, Response.Status.NOT_FOUND);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(
          e.getMessage(), e, Response.Status.BAD_REQUEST);
    } catch (Exception e) {
      log.error("Doctor request failed", e);
      throw new WebApplicationException("Doctor request failed", e, 500);
    }
  }

  private static List<String> requireFixes(DoctorFixRequest request) {
    if (request == null) {
      throw new IllegalArgumentException("DoctorFixRequest body is required");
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
