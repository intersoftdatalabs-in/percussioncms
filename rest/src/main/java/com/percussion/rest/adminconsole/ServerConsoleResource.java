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

package com.percussion.rest.adminconsole;

import com.percussion.system.utils.PSSiteManageBean;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.xml.bind.annotation.XmlRootElement;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Admin server console (React Server Console panel, #8175) — replaces {@code
 * ui/admin/console.jsp}. Executes Rhythmyx server console commands for Admin-role callers and
 * returns the structured {@code PSXConsoleCommandResults} payload.
 */
@PSSiteManageBean(value = "restServerConsoleResource")
@Path("/admin/console")
@XmlRootElement
@Tag(
    name = "Server Console",
    description = "Admin-only Rhythmyx server console command execution")
public class ServerConsoleResource {

  private final IServerConsoleAdaptor adaptor;

  /**
   * No-arg constructor for bean-discovery edge cases. Production uses {@link
   * #ServerConsoleResource(IServerConsoleAdaptor)}; execute methods call {@link
   * #requireAdaptor()}.
   */
  public ServerConsoleResource() {
    this.adaptor = null;
  }

  @Autowired
  public ServerConsoleResource(IServerConsoleAdaptor adaptor) {
    this.adaptor = adaptor;
  }

  @POST
  @Path("/execute")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Execute a server console command",
      description =
          "Parses and executes one Rhythmyx server console command (e.g. \"show version\")"
              + " and returns its structured result. Admin role required.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = ServerConsoleResult.class))),
        @ApiResponse(responseCode = "400", description = "Blank or unparseable command"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Command execution error")
      })
  public ServerConsoleResult execute(ServerConsoleRequest request) {
    try {
      if (request == null) {
        throw new WebApplicationException("command is required", 400);
      }
      // Blank commands delegate to the adaptor (never rejected here): the
      // Admin gate runs first (403 for non-Admin callers), then blank text
      // maps to 400 via IllegalArgumentException below (residual nit, #8244).
      return requireAdaptor().execute(request.getCommand());
    } catch (WebApplicationException e) {
      // Preserve mapped HTTP errors (400/403/503 from validation/adaptor)
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  private IServerConsoleAdaptor requireAdaptor() {
    if (adaptor == null) {
      throw new WebApplicationException(
          "Server console adaptor not configured", Response.Status.SERVICE_UNAVAILABLE);
    }
    return adaptor;
  }
}
