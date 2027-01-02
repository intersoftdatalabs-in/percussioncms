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
package com.percussion.rest.auth;

import com.percussion.rest.sso.SsoLinkedIdentity;
import com.percussion.services.auth.mfa.PSStepUpRequiredException;
import com.percussion.system.utils.PSSiteManageBean;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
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
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.List;
import java.util.Map;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Admin readiness and transactional mail diagnostic REST surface.
 *
 * <pre>
 *   GET    /Rhythmyx/services/auth/admin/readiness
 *   GET    /Rhythmyx/services/auth/admin/readiness/export?format=json|csv
 *   POST   /Rhythmyx/services/auth/admin/mail/test
 *   POST   /Rhythmyx/services/auth/admin/recovery
 *   GET    /Rhythmyx/services/auth/admin/users/{userName}/factors
 *   DELETE /Rhythmyx/services/auth/admin/users/{userName}/passkeys/{passkeyId}
 *   DELETE /Rhythmyx/services/auth/admin/users/{userName}/totp
 *   DELETE /Rhythmyx/services/auth/admin/users/{userName}/trusted-devices/{deviceId}
 *   DELETE /Rhythmyx/services/auth/admin/users/{userName}/trusted-devices
 *   GET    /Rhythmyx/services/auth/admin/users/{userName}/policy
 *   PUT    /Rhythmyx/services/auth/admin/users/{userName}/policy
 *   GET    /Rhythmyx/services/auth/admin/users/{userName}/sso-links
 *   DELETE /Rhythmyx/services/auth/admin/users/{userName}/sso-links/{providerId}?subject=...
 *   GET    /Rhythmyx/services/auth/admin/users/{userName}/sessions
 *   POST   /Rhythmyx/services/auth/admin/users/{userName}/sessions/revoke-all
 * </pre>
 *
 * <p>Bean id {@code restAuthReadinessResource} is registered on the {@code rest-jax-rs} CXF server
 * in {@code sitemanage-beans.xml}.
 */
@PSSiteManageBean(value = "restAuthReadinessResource")
@Path("/auth/admin")
@Tag(
    name = "Auth Readiness",
    description = "Authentication, MFA, and account recovery readiness administration API")
public class AuthReadinessResource {

  private static final Logger log = LogManager.getLogger(AuthReadinessResource.class);

  private final IAuthReadinessAdaptor adaptor;

  public AuthReadinessResource() {
    this.adaptor = null;
  }

  @Autowired
  public AuthReadinessResource(IAuthReadinessAdaptor adaptor) {
    this.adaptor = adaptor;
  }

  @GET
  @Path("/readiness")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Evaluate authentication, MFA, and recovery readiness",
      description =
          "Evaluates auth mail, HTTPS/WebAuthn configuration, cluster key fingerprint, schema"
              + " tables, and account email/MFA coverage. Requires Admin role.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = AuthReadinessReport.class))),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public AuthReadinessReport getReadinessReport() {
    try {
      return requireAdaptor().getReadinessReport();
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.BAD_REQUEST);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to evaluate auth readiness report", e);
      throw new WebApplicationException("Failed to evaluate auth readiness report", e, 500);
    }
  }

  /**
   * Admin-only readiness report download (#9566). {@code format=json} (default) returns a
   * secret-redacted JSON envelope; {@code format=csv} returns an RFC 4180 table with
   * spreadsheet-formula neutralization. RBAC runs inside the adaptor before format validation, so
   * a non-Admin caller always receives 403 rather than a 400 validation oracle. The attachment
   * filename is a fixed constant chosen from the normalized format — never caller input — and the
   * response is marked {@code Cache-Control: no-store} so exported reports are not cached.
   */
  @GET
  @Path("/readiness/export")
  @Produces({MediaType.APPLICATION_JSON, AuthReadinessExport.MEDIA_TYPE_CSV})
  @Operation(
      summary = "Download the secret-redacted authentication readiness report (JSON or CSV)",
      description =
          "Admin-only point-in-time readiness report export. format=json (default) returns a"
              + " redacted JSON snapshot; format=csv returns an RFC 4180 CSV table with"
              + " spreadsheet-formula neutralization. No secrets, tokens, or raw keys are ever"
              + " emitted. Sets Content-Disposition: attachment with a fixed safe filename,"
              + " Cache-Control: no-store, and X-Content-Type-Options: nosniff. Unknown formats"
              + " are 400 after the Admin RBAC check.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK (readiness report download)",
            content = {
              @Content(mediaType = MediaType.APPLICATION_JSON),
              @Content(mediaType = AuthReadinessExport.MEDIA_TYPE_CSV)
            }),
        @ApiResponse(responseCode = "400", description = "Invalid format (json or csv expected)"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public Response exportReadinessReport(@QueryParam("format") String format) {
    try {
      AuthReadinessExport export = requireAdaptor().exportReadinessReport(format);
      if (export == null) {
        throw new WebApplicationException(
            "Readiness report export was empty", Response.Status.INTERNAL_SERVER_ERROR);
      }
      boolean csv = AuthReadinessExport.FORMAT_CSV.equalsIgnoreCase(export.getFormat());
      // Fixed, whitelisted filename derived only from the normalized format — never caller
      // input, so no header or path injection is possible.
      String filename = csv ? "auth-readiness-report.csv" : "auth-readiness-report.json";
      String contentType =
          csv ? AuthReadinessExport.MEDIA_TYPE_CSV : AuthReadinessExport.MEDIA_TYPE_JSON;
      String body = export.getBody() == null ? "" : export.getBody();
      return Response.ok(body, contentType)
          .header("Content-Disposition", "attachment; filename=\"" + filename + "\"")
          .header("Cache-Control", "no-store")
          .header("X-Content-Type-Options", "nosniff")
          .build();
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.BAD_REQUEST);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to export auth readiness report", e);
      throw new WebApplicationException("Failed to export auth readiness report", e, 500);
    }
  }

  @POST
  @Path("/mail/test")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Send a synchronous transactional authentication test email",
      description =
          "Verifies synchronous SMTP delivery using PSAuthMailService. Requires Admin role.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Test email attempt result",
            content = @Content(schema = @Schema(implementation = AuthMailTestResult.class))),
        @ApiResponse(responseCode = "400", description = "Invalid recipient request"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public AuthMailTestResult sendTestEmail(AuthMailTestRequest request) {
    try {
      if (request == null) {
        throw new IllegalArgumentException("AuthMailTestRequest body is required");
      }
      return requireAdaptor().sendTestEmail(request);
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.BAD_REQUEST);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to dispatch test auth email", e);
      throw new WebApplicationException("Failed to dispatch test auth email", e, 500);
    }
  }

  @POST
  @Path("/recovery")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Initiate audited Administrator break-glass MFA recovery for an account",
      description =
          "Requires Admin role, recent Admin step-up MFA, and a verification note. Issues a"
              + " short-lived break-glass link or executes immediate MFA factor reset.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Break-glass recovery initiated",
            content = @Content(schema = @Schema(implementation = AdminRecoveryResponse.class))),
        @ApiResponse(responseCode = "400", description = "Invalid recovery request"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "409", description = "Missing verified email or mail config"),
        @ApiResponse(responseCode = "428", description = "Recent Admin step-up MFA required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public AdminRecoveryResponse initiateAdminRecovery(AdminRecoveryRequest request) {
    try {
      if (request == null) {
        throw new IllegalArgumentException("AdminRecoveryRequest body is required");
      }
      return requireAdaptor().initiateAdminRecovery(request);
    } catch (PSStepUpRequiredException e) {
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
      throw new WebApplicationException(e, resp);
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.BAD_REQUEST);
    } catch (IllegalStateException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.CONFLICT);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to initiate admin break-glass recovery", e);
      throw new WebApplicationException("Failed to initiate admin break-glass recovery", e, 500);
    }
  }

  @GET
  @Path("/users/{userName}/factors")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Inspect enrolled MFA factor metadata for one user",
      description =
          "Admin-only factor inspector (#9240, #9402). Returns passkey, TOTP, and trusted-device"
              + " enrollment metadata only — never credential secrets, TOTP seeds, public-key"
              + " bytes, trusted-device raw tokens, or token hashes.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = AdminUserFactorsResponse.class))),
        @ApiResponse(responseCode = "400", description = "Invalid user name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Target user not found"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public AdminUserFactorsResponse getAdminUserFactors(@PathParam("userName") String userName) {
    try {
      return requireAdaptor().getAdminUserFactors(userName);
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(
          e.getMessage(), e, isNotFound(e) ? Response.Status.NOT_FOUND : Response.Status.BAD_REQUEST);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to inspect admin user factors", e);
      throw new WebApplicationException("Failed to inspect user factors", e, 500);
    }
  }

  @DELETE
  @Path("/users/{userName}/passkeys/{passkeyId}")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Revoke one enrolled passkey for a user",
      description =
          "Admin-only selective revocation (#9240). Requires Admin role and recent Admin step-up"
              + " MFA, revokes only the targeted passkey, bumps the target session version, and"
              + " emits a security audit event.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Passkey revoked",
            content = @Content(schema = @Schema(implementation = MfaActionResult.class))),
        @ApiResponse(responseCode = "400", description = "Invalid user or passkey identifier"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Target user or passkey not found"),
        @ApiResponse(responseCode = "409", description = "Conflicting concurrent change"),
        @ApiResponse(responseCode = "428", description = "Recent Admin step-up MFA required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public MfaActionResult revokeAdminUserPasskey(
      @PathParam("userName") String userName, @PathParam("passkeyId") String passkeyId) {
    try {
      return requireAdaptor().revokeAdminUserPasskey(userName, passkeyId);
    } catch (PSStepUpRequiredException e) {
      throw stepUpRequired(e);
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(
          e.getMessage(), e, isNotFound(e) ? Response.Status.NOT_FOUND : Response.Status.BAD_REQUEST);
    } catch (IllegalStateException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.CONFLICT);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to revoke admin user passkey", e);
      throw new WebApplicationException("Failed to revoke user passkey", e, 500);
    }
  }

  @DELETE
  @Path("/users/{userName}/totp")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Reset a user's TOTP authenticator factors",
      description =
          "Admin-only TOTP reset (#9240). Requires Admin role and recent Admin step-up MFA,"
              + " revokes the target user's TOTP factors, bumps the target session version, and"
              + " emits a security audit event. Unused recovery codes are left intact so a user"
              + " who still holds another factor can re-enroll without break-glass recovery.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "TOTP factors reset",
            content = @Content(schema = @Schema(implementation = MfaActionResult.class))),
        @ApiResponse(responseCode = "400", description = "Invalid user name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Target user not found"),
        @ApiResponse(responseCode = "428", description = "Recent Admin step-up MFA required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public MfaActionResult resetAdminUserTotp(@PathParam("userName") String userName) {
    try {
      return requireAdaptor().resetAdminUserTotp(userName);
    } catch (PSStepUpRequiredException e) {
      throw stepUpRequired(e);
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(
          e.getMessage(), e, isNotFound(e) ? Response.Status.NOT_FOUND : Response.Status.BAD_REQUEST);
    } catch (IllegalStateException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.CONFLICT);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to reset admin user TOTP factors", e);
      throw new WebApplicationException("Failed to reset user TOTP factors", e, 500);
    }
  }

  @DELETE
  @Path("/users/{userName}/trusted-devices/{deviceId}")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Revoke one trusted MFA device for a user",
      description =
          "Admin-only selective trusted-device revocation (#9402). Requires Admin role and recent"
              + " Admin step-up MFA, revokes only the targeted trusted device, and emits a"
              + " structured security audit event.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Trusted device revoked",
            content = @Content(schema = @Schema(implementation = MfaActionResult.class))),
        @ApiResponse(responseCode = "400", description = "Invalid user or device identifier"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Target user or trusted device not found"),
        @ApiResponse(responseCode = "409", description = "Conflicting concurrent change"),
        @ApiResponse(responseCode = "428", description = "Recent Admin step-up MFA required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public MfaActionResult revokeAdminUserTrustedDevice(
      @PathParam("userName") String userName, @PathParam("deviceId") String deviceId) {
    try {
      return requireAdaptor().revokeAdminUserTrustedDevice(userName, deviceId);
    } catch (PSStepUpRequiredException e) {
      throw stepUpRequired(e);
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(
          e.getMessage(), e, isNotFound(e) ? Response.Status.NOT_FOUND : Response.Status.BAD_REQUEST);
    } catch (IllegalStateException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.CONFLICT);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to revoke admin user trusted device", e);
      throw new WebApplicationException("Failed to revoke user trusted device", e, 500);
    }
  }

  @DELETE
  @Path("/users/{userName}/trusted-devices")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Revoke all trusted MFA devices for a user",
      description =
          "Admin-only bulk trusted-device revocation (#9402). Requires Admin role and recent Admin"
              + " step-up MFA, revokes every trusted device of the target user, and emits a"
              + " structured security audit event.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "All trusted devices revoked",
            content = @Content(schema = @Schema(implementation = MfaActionResult.class))),
        @ApiResponse(responseCode = "400", description = "Invalid user name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Target user not found"),
        @ApiResponse(responseCode = "409", description = "Conflicting concurrent change"),
        @ApiResponse(responseCode = "428", description = "Recent Admin step-up MFA required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public MfaActionResult revokeAllAdminUserTrustedDevices(@PathParam("userName") String userName) {
    try {
      return requireAdaptor().revokeAllAdminUserTrustedDevices(userName);
    } catch (PSStepUpRequiredException e) {
      throw stepUpRequired(e);
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(
          e.getMessage(), e, isNotFound(e) ? Response.Status.NOT_FOUND : Response.Status.BAD_REQUEST);
    } catch (IllegalStateException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.CONFLICT);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to revoke all admin user trusted devices", e);
      throw new WebApplicationException("Failed to revoke all user trusted devices", e, 500);
    }
  }

  @GET
  @Path("/users/{userName}/policy")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Read a user's account security policy and MFA enforcement cohort",
      description =
          "Admin-only account policy inspection (#9400). Returns the effective accountPolicy"
              + " (INTERACTIVE_MFA_REQUIRED, SSO_EXTERNAL_MFA, or NON_INTERACTIVE_SERVICE), the"
              + " optional mfaEnforcementCohort, and whether the target is a platform-managed system"
              + " service account.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = AdminUserPolicyResponse.class))),
        @ApiResponse(responseCode = "400", description = "Invalid user name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Target user not found"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public AdminUserPolicyResponse getAdminUserPolicy(@PathParam("userName") String userName) {
    try {
      return requireAdaptor().getAdminUserPolicy(userName);
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(
          e.getMessage(), e, isNotFound(e) ? Response.Status.NOT_FOUND : Response.Status.BAD_REQUEST);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to read admin user account policy", e);
      throw new WebApplicationException("Failed to read user account policy", e, 500);
    }
  }

  @PUT
  @Path("/users/{userName}/policy")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Update a user's account security policy and MFA enforcement cohort",
      description =
          "Admin-only account policy update (#9400). Requires Admin role and recent Admin step-up"
              + " MFA. accountPolicy is validated against a strict allowlist and"
              + " mfaEnforcementCohort against a safe name pattern (blank clears it). Emits a"
              + " structured security audit event.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Policy updated",
            content = @Content(schema = @Schema(implementation = AdminUserPolicyResponse.class))),
        @ApiResponse(responseCode = "400", description = "Invalid policy, cohort, or request"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Target user not found"),
        @ApiResponse(responseCode = "409", description = "Conflicting concurrent change"),
        @ApiResponse(responseCode = "428", description = "Recent Admin step-up MFA required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public AdminUserPolicyResponse updateAdminUserPolicy(
      @PathParam("userName") String userName, AdminUserPolicyRequest request) {
    try {
      if (request == null) {
        throw new IllegalArgumentException("AdminUserPolicyRequest body is required");
      }
      return requireAdaptor().updateAdminUserPolicy(userName, request);
    } catch (PSStepUpRequiredException e) {
      throw stepUpRequired(e);
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(
          e.getMessage(), e, isNotFound(e) ? Response.Status.NOT_FOUND : Response.Status.BAD_REQUEST);
    } catch (IllegalStateException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.CONFLICT);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to update admin user account policy", e);
      throw new WebApplicationException("Failed to update user account policy", e, 500);
    }
  }

  @GET
  @Path("/users/{userName}/sso-links")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "List linked SSO external identities for one user",
      description =
          "Admin-only SSO account-link inspector (#9401). Returns metadata only (provider id,"
              + " provider type, subject, linked-at epoch millis) — never secrets or tokens.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array =
                        @ArraySchema(schema = @Schema(implementation = SsoLinkedIdentity.class)))),
        @ApiResponse(responseCode = "400", description = "Invalid user name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Target user not found"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public List<SsoLinkedIdentity> getAdminUserSsoLinks(@PathParam("userName") String userName) {
    try {
      List<SsoLinkedIdentity> links = requireAdaptor().getAdminUserSsoLinks(userName);
      return links != null ? links : List.of();
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(
          e.getMessage(), e, isNotFound(e) ? Response.Status.NOT_FOUND : Response.Status.BAD_REQUEST);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to inspect admin user SSO account links", e);
      throw new WebApplicationException("Failed to inspect user SSO account links", e, 500);
    }
  }

  @DELETE
  @Path("/users/{userName}/sso-links/{providerId}")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Force-unlink one external SSO identity from a user",
      description =
          "Admin-only SSO account-link force-unlink (#9401). Requires Admin role and recent Admin"
              + " step-up MFA, validates provider id and subject strictly, removes only the"
              + " specified (providerId, subject) link, and emits a structured audit event.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "SSO account link unlinked",
            content = @Content(schema = @Schema(implementation = MfaActionResult.class))),
        @ApiResponse(responseCode = "400", description = "Invalid user, provider, or subject"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Target user or SSO link not found"),
        @ApiResponse(responseCode = "409", description = "Conflicting concurrent change"),
        @ApiResponse(responseCode = "428", description = "Recent Admin step-up MFA required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public MfaActionResult unlinkAdminUserSsoLink(
      @PathParam("userName") String userName,
      @PathParam("providerId") String providerId,
      @QueryParam("subject") String subject) {
    try {
      if (providerId == null || providerId.isBlank() || subject == null || subject.isBlank()) {
        throw new IllegalArgumentException("providerId and subject are required");
      }
      return requireAdaptor()
          .unlinkAdminUserSsoLink(userName, providerId.trim(), subject.trim());
    } catch (PSStepUpRequiredException e) {
      throw stepUpRequired(e);
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(
          e.getMessage(), e, isNotFound(e) ? Response.Status.NOT_FOUND : Response.Status.BAD_REQUEST);
    } catch (IllegalStateException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.CONFLICT);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to force-unlink admin user SSO account link", e);
      throw new WebApplicationException("Failed to unlink user SSO account link", e, 500);
    }
  }

  @GET
  @Path("/users/{userName}/sessions")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "List active SSO session registrations for one user",
      description =
          "Admin-only SSO session inspector (#9657). Returns metadata only (protocol, provider"
              + " id, opaque registration-hash prefix, created/expiry epoch millis) — never raw"
              + " IdP subjects, session indexes, or full registration hashes.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array =
                        @ArraySchema(schema = @Schema(implementation = AdminSsoSessionSummary.class)))),
        @ApiResponse(responseCode = "400", description = "Invalid user name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Target user not found"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public List<AdminSsoSessionSummary> getAdminUserSsoSessions(@PathParam("userName") String userName) {
    try {
      List<AdminSsoSessionSummary> sessions = requireAdaptor().getAdminUserSsoSessions(userName);
      return sessions != null ? sessions : List.of();
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(
          e.getMessage(), e, isNotFound(e) ? Response.Status.NOT_FOUND : Response.Status.BAD_REQUEST);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to inspect admin user SSO sessions", e);
      throw new WebApplicationException("Failed to inspect user SSO sessions", e, 500);
    }
  }

  @POST
  @Path("/users/{userName}/sessions/revoke-all")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Force sign-out every SSO session for one user, everywhere",
      description =
          "Admin-only forced global sign-out (#9657). Requires Admin role and recent verified"
              + " Admin step-up MFA; refuses the acting administrator's own account and system"
              + " service accounts. Clears the target's SSO session registrations on every node,"
              + " bumps SESSION_VERSION so remaining sessions end at their next request,"
              + " terminates this node's local SSO sessions, and emits a structured SSO audit"
              + " event.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "All SSO sessions revoked",
            content = @Content(schema = @Schema(implementation = MfaActionResult.class))),
        @ApiResponse(responseCode = "400", description = "Invalid user name or guardrail refusal"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Target user not found"),
        @ApiResponse(
            responseCode = "409",
            description =
                "SSO session store unavailable, or pending login transaction cancellation failed"
                    + " (#9751; retryable — no success is reported in either case)"),
        @ApiResponse(responseCode = "428", description = "Recent Admin step-up MFA required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public MfaActionResult revokeAllAdminUserSsoSessions(@PathParam("userName") String userName) {
    try {
      return requireAdaptor().revokeAllAdminUserSsoSessions(userName);
    } catch (PSStepUpRequiredException e) {
      throw stepUpRequired(e);
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(
          e.getMessage(), e, isNotFound(e) ? Response.Status.NOT_FOUND : Response.Status.BAD_REQUEST);
    } catch (IllegalStateException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.CONFLICT);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to revoke all admin user SSO sessions", e);
      throw new WebApplicationException("Failed to revoke user SSO sessions", e, 500);
    }
  }

  @DELETE
  @Path("/users/{userName}/sessions/{sessionHandle}")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Revoke one active SSO session for one user (#9951)",
      description =
          "Admin-only single-session revocation: removes exactly the target user's live SSO"
              + " session registration selected by its opaque registration-hash prefix and"
              + " terminates the matching session on this node. Sibling sessions stay signed in."
              + " Requires the Admin role, refuses the acting administrator's own account and"
              + " system service accounts, enforces recent step-up MFA when the administrator is"
              + " enrolled (HTTP 428), emits a structured SSO audit event, and answers HTTP 404"
              + " when the handle is unknown or owned by another user.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "SSO session revoked",
            content = @Content(schema = @Schema(implementation = MfaActionResult.class))),
        @ApiResponse(responseCode = "400", description = "Invalid user name or session handle"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(
            responseCode = "404",
            description = "Target user not found, or no live session with that handle for them"),
        @ApiResponse(
            responseCode = "409",
            description = "SSO session store unavailable or ambiguous session handle"),
        @ApiResponse(responseCode = "428", description = "Recent Admin step-up MFA required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public MfaActionResult revokeAdminUserSsoSession(
      @PathParam("userName") String userName, @PathParam("sessionHandle") String sessionHandle) {
    try {
      return requireAdaptor().revokeAdminUserSsoSession(userName, sessionHandle);
    } catch (PSStepUpRequiredException e) {
      throw stepUpRequired(e);
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(
          e.getMessage(), e, isNotFound(e) ? Response.Status.NOT_FOUND : Response.Status.BAD_REQUEST);
    } catch (IllegalStateException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.CONFLICT);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to revoke admin user SSO session", e);
      throw new WebApplicationException("Failed to revoke user SSO session", e, 500);
    }
  }

  private static boolean isNotFound(IllegalArgumentException e) {
    String msg = e.getMessage();
    return msg != null && msg.toLowerCase(java.util.Locale.ROOT).contains("not found");
  }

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

  private IAuthReadinessAdaptor requireAdaptor() {
    if (adaptor == null) {
      throw new WebApplicationException(
          "Auth readiness adaptor not configured", Response.Status.SERVICE_UNAVAILABLE);
    }
    return adaptor;
  }
}
