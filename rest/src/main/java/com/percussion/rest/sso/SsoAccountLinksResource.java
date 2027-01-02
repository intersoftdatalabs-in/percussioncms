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

package com.percussion.rest.sso;

import com.percussion.services.auth.mfa.PSStepUpRequiredException;
import com.percussion.system.utils.PSSiteManageBean;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.List;
import java.util.Map;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Self-service SSO account links (#8981, parent #8977 Track A).
 *
 * <pre>
 *   GET    /Rhythmyx/services/sso/account-links
 *   DELETE /Rhythmyx/services/sso/account-links/{providerId}?subject=...
 * </pre>
 *
 * <p>List/unlink only: creating a link requires a validated IdP handshake started from an
 * authenticated session or a verified-email SSO sign-in (see the login servlets) — arbitrary
 * subjects can never be linked through REST.
 */
@PSSiteManageBean(value = "restSsoAccountLinksResource")
@Path("/sso/account-links")
@XmlRootElement
@Tag(
    name = "SSO account links",
    description = "Signed-in user's linked external identities (self-service list/unlink)")
public class SsoAccountLinksResource {

  private final ISsoAccountLinkAdaptor adaptor;

  public SsoAccountLinksResource() {
    this.adaptor = null;
  }

  @Autowired
  public SsoAccountLinksResource(ISsoAccountLinkAdaptor adaptor) {
    this.adaptor = adaptor;
  }

  @GET
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List the signed-in user's linked identities",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array = @ArraySchema(schema = @Schema(implementation = SsoLinkedIdentity.class)))),
        @ApiResponse(responseCode = "403", description = "Signed-in user required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public List<SsoLinkedIdentity> listMyLinks() {
    try {
      List<SsoLinkedIdentity> list = requireAdaptor().listMyLinks();
      return list != null ? list : List.of();
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @DELETE
  @Path("/{providerId}")
  @Operation(
      summary = "Unlink one identity from the signed-in user",
      description =
          "Requires recent MFA step-up when the signed-in user has an enrolled MFA factor"
              + " (HTTP 428, STEP_UP_REQUIRED); unenrolled users unlink immediately.",
      responses = {
        @ApiResponse(responseCode = "204", description = "Unlinked"),
        @ApiResponse(responseCode = "400", description = "Provider id or subject required"),
        @ApiResponse(responseCode = "403", description = "Signed-in user required"),
        @ApiResponse(responseCode = "404", description = "No such link for the signed-in user"),
        @ApiResponse(
            responseCode = "428",
            description = "Recent MFA step-up required (STEP_UP_REQUIRED)"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response unlinkMyLink(
      @PathParam("providerId") String providerId, @QueryParam("subject") String subject) {
    try {
      if (providerId == null || providerId.isBlank() || subject == null || subject.isBlank()) {
        throw new WebApplicationException("providerId and subject are required", 400);
      }
      boolean removed = requireAdaptor().unlinkMyLink(providerId.trim(), subject.trim());
      if (!removed) {
        throw new WebApplicationException("No such linked identity for this user", 404);
      }
      return Response.noContent().build();
    } catch (PSStepUpRequiredException e) {
      throw stepUpRequired(e);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * HTTP 428 payload for recent-MFA step-up (#9912, parent #8977), matching {@code
   * SsoIdpConfigsResource} / {@code AuthProfileResource}: the WebUI reacts to {@code
   * STEP_UP_REQUIRED} by prompting inline and retrying the unlink.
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

  private ISsoAccountLinkAdaptor requireAdaptor() {
    if (adaptor == null) {
      throw new WebApplicationException(
          "SSO account-link adaptor not configured",
          jakarta.ws.rs.core.Response.Status.SERVICE_UNAVAILABLE);
    }
    return adaptor;
  }
}
