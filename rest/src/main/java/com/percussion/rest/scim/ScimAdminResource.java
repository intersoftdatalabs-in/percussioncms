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

package com.percussion.rest.scim;

import com.percussion.system.utils.PSSiteManageBean;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.xml.bind.annotation.XmlRootElement;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Admin SCIM provisioning configuration (#9124, parent #8977): enable/disable plus bearer-token
 * generate/rotate/revoke. Session-authenticated and Admin-only (unlike the bearer-authenticated
 * {@code /scim/v2/*} provisioning resources); the token plaintext is returned exactly once.
 */
@PSSiteManageBean(value = "restScimAdminResource")
@Path("/scim/admin")
@XmlRootElement
@Tag(
    name = "SCIM 2.0 provisioning",
    description = "SCIM 2.0 user and group provisioning (Bearer token; SCIM error schema)")
public class ScimAdminResource {

  private final IScimAdminAdaptor adaptor;

  public ScimAdminResource() {
    this.adaptor = null;
  }

  @Autowired
  public ScimAdminResource(IScimAdminAdaptor adaptor) {
    this.adaptor = adaptor;
  }

  @GET
  @Path("/config")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get SCIM provisioning configuration",
      responses = {
        @ApiResponse(responseCode = "200", description = "OK"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured")
      })
  public ScimAdminConfig getConfig() {
    try {
      return requireAdaptor().getConfig();
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/config")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Enable or disable SCIM provisioning",
      responses = {
        @ApiResponse(responseCode = "200", description = "OK"),
        @ApiResponse(responseCode = "400", description = "Invalid body"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured")
      })
  public ScimAdminConfig setEnabled(ScimAdminConfig body) {
    try {
      if (body == null) {
        throw new IllegalArgumentException("body is required");
      }
      return requireAdaptor().setEnabled(body.isEnabled());
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (RuntimeException e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Path("/token")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Generate or rotate the SCIM bearer token (plaintext returned once)",
      description =
          "Optional expiresInDays sets the new token expiry; optional overlapMinutes keeps the"
              + " previous token valid alongside the new one for a bounded grace window"
              + " (zero-downtime rotation, #9239). Omit both for the legacy behavior: no expiry,"
              + " previous token invalidated immediately.",
      responses = {
        @ApiResponse(responseCode = "200", description = "New token (shown once)"),
        @ApiResponse(responseCode = "400", description = "Invalid expiry/overlap parameters"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured")
      })
  public ScimTokenResult generateToken(
      @QueryParam("expiresInDays") Integer expiresInDays,
      @QueryParam("overlapMinutes") Integer overlapMinutes) {
    try {
      return requireAdaptor().generateToken(expiresInDays, overlapMinutes);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (RuntimeException e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @DELETE
  @Path("/token")
  @Operation(
      summary = "Revoke the SCIM bearer token",
      responses = {
        @ApiResponse(responseCode = "204", description = "Revoked"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured")
      })
  public Response revokeToken() {
    try {
      requireAdaptor().revokeToken();
      return Response.noContent().build();
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @DELETE
  @Path("/token/previous")
  @Operation(
      summary = "Revoke only the previous (overlap) SCIM bearer token, keeping the current token",
      responses = {
        @ApiResponse(responseCode = "204", description = "Previous token revoked"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured")
      })
  public Response revokePreviousToken() {
    try {
      requireAdaptor().revokePreviousToken();
      return Response.noContent().build();
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw new WebApplicationException(e, 500);
    }
  }

  private IScimAdminAdaptor requireAdaptor() {
    if (adaptor == null) {
      throw new WebApplicationException(
          "SCIM admin adaptor not configured", Response.Status.SERVICE_UNAVAILABLE);
    }
    return adaptor;
  }
}
