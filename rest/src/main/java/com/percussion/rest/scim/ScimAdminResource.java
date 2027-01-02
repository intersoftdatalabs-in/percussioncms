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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.rest.scim;

import com.percussion.services.auth.mfa.PSStepUpRequiredException;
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
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.Map;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Admin SCIM provisioning configuration (#9124, #9366, #9910, parent #8977): enable/disable plus
 * named, scoped, independently revocable bearer-token management, including in-place metadata
 * edits (name/scopes/expiry without rotating the secret) and one-click secret rotation with an
 * optional overlap grace for the old secret. Session-authenticated and Admin-only (unlike the
 * bearer-authenticated {@code /scim/v2/*} provisioning resources); each token's plaintext is
 * returned exactly once on creation or rotation.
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
        @ApiResponse(responseCode = "428", description = "Recent Admin step-up MFA required"),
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
    } catch (PSStepUpRequiredException e) {
      throw stepUpRequired(e);
    } catch (RuntimeException e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Path("/tokens")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Create a named SCIM bearer token (plaintext returned once)",
      description =
          "Creates a named, scoped token. Required fields: name and scopes (users:read,"
              + " users:write, groups:read, groups:write, bulk); optional expiresInDays sets"
              + " the token expiry (blank = never expires).",
      responses = {
        @ApiResponse(responseCode = "200", description = "New token (shown once)"),
        @ApiResponse(responseCode = "400", description = "Invalid name, scopes, or expiry"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "428", description = "Recent Admin step-up MFA required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured")
      })
  public ScimTokenResult createToken(ScimTokenCreateRequest body) {
    try {
      if (body == null) {
        throw new IllegalArgumentException("body is required");
      }
      return requireAdaptor().createToken(body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (PSStepUpRequiredException e) {
      throw stepUpRequired(e);
    } catch (RuntimeException e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/tokens/{tokenId}")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Update metadata of one named SCIM bearer token (secret unchanged)",
      description =
          "Updates the display name, scopes, and optional expiry of an existing named token"
              + " without rotating its secret (#9910). Required fields: name and scopes;"
              + " expiresInDays (1..3650) resets the expiry from now, clearExpiry=true removes"
              + " the expiry, and omitting both keeps the current expiry.",
      responses = {
        @ApiResponse(responseCode = "200", description = "Updated token summary"),
        @ApiResponse(responseCode = "400", description = "Invalid name, scopes, or expiry"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Token not found"),
        @ApiResponse(responseCode = "428", description = "Recent Admin step-up MFA required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured")
      })
  public ScimTokenSummary updateToken(
      @PathParam("tokenId") String tokenId, ScimTokenUpdateRequest body) {
    try {
      if (body == null) {
        throw new IllegalArgumentException("body is required");
      }
      return requireAdaptor().updateToken(tokenId, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (PSStepUpRequiredException e) {
      throw stepUpRequired(e);
    } catch (RuntimeException e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Path("/tokens/{tokenId}/rotate")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Rotate one named SCIM bearer token secret (new plaintext returned once)",
      description =
          "Mints a new secret for an existing named token, preserving its id, name, and scopes"
              + " (#9910). Optional body: overlapMinutes keeps the old secret valid until the"
              + " grace deadline (0..10080, omitted = revoke old immediately) and expiresInDays"
              + " resets the rotated token's expiry (omitted = keep the current expiry). The new"
              + " plaintext is returned once; only its hash is stored.",
      responses = {
        @ApiResponse(responseCode = "200", description = "Rotated token (shown once)"),
        @ApiResponse(
            responseCode = "400",
            description = "Invalid overlap grace or expiry"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Token not found"),
        @ApiResponse(responseCode = "428", description = "Recent Admin step-up MFA required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured")
      })
  public ScimTokenResult rotateToken(
      @PathParam("tokenId") String tokenId, ScimTokenRotateRequest body) {
    try {
      return requireAdaptor()
          .rotateToken(tokenId, body == null ? new ScimTokenRotateRequest() : body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (PSStepUpRequiredException e) {
      throw stepUpRequired(e);
    } catch (RuntimeException e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @DELETE
  @Path("/tokens/{tokenId}")
  @Operation(
      summary = "Revoke one named SCIM bearer token",
      responses = {
        @ApiResponse(responseCode = "204", description = "Revoked"),
        @ApiResponse(responseCode = "404", description = "Token not found"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "428", description = "Recent Admin step-up MFA required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured")
      })
  public Response revokeToken(@PathParam("tokenId") String tokenId) {
    try {
      requireAdaptor().revokeToken(tokenId);
      return Response.noContent().build();
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (PSStepUpRequiredException e) {
      throw stepUpRequired(e);
    } catch (RuntimeException e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @GET
  @Path("/deactivated-users")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List users deactivated (deprovisioned) by SCIM",
      description =
          "Returns every user name in the SCIM deactivated-user registry. Setting active=false"
              + " over SCIM deactivates a user; this list lets an Administrator see and"
              + " reactivate stale entries after a user is restored locally.",
      responses = {
        @ApiResponse(responseCode = "200", description = "OK"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured")
      })
  public ScimDeactivatedUsers listDeactivatedUsers() {
    try {
      return requireAdaptor().listDeactivatedUsers();
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @DELETE
  @Path("/deactivated-users/{userName}")
  @Operation(
      summary = "Clear (reactivate) one SCIM-deactivated user",
      description =
          "Removes one user from the SCIM deactivated-user registry so SCIM reports the user as"
              + " active again (the CMS user account itself is not modified). Writes an audit"
              + " record.",
      responses = {
        @ApiResponse(responseCode = "204", description = "Cleared"),
        @ApiResponse(responseCode = "400", description = "User name is required"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Deactivated user not found"),
        @ApiResponse(responseCode = "428", description = "Recent Admin step-up MFA required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured")
      })
  public Response clearDeactivatedUser(@PathParam("userName") String userName) {
    try {
      requireAdaptor().clearDeactivatedUser(userName);
      return Response.noContent().build();
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (PSStepUpRequiredException e) {
      throw stepUpRequired(e);
    } catch (RuntimeException e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * HTTP 428 payload for recent-MFA step-up (#9707), matching {@code AuthReadinessResource}: the
   * WebUI reacts to {@code STEP_UP_REQUIRED} by prompting inline and retrying the mutation.
   */
  private static WebApplicationException stepUpRequired(PSStepUpRequiredException e) {
    Response resp =
        Response.status(428)
            .type(MediaType.APPLICATION_JSON)
            .entity(
                Map.of(
                    "error",
                    "STEP_UP_REQUIRED",
                    "message",
                    StringUtils.defaultString(e.getMessage())))
            .build();
    return new WebApplicationException(e, resp);
  }

  private IScimAdminAdaptor requireAdaptor() {
    if (adaptor == null) {
      throw new WebApplicationException(
          "SCIM admin adaptor not configured", Response.Status.SERVICE_UNAVAILABLE);
    }
    return adaptor;
  }
}
