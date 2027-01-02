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
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.List;
import java.util.Map;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * SSO identity-provider configuration (#8978, parent #8977 Track A).
 *
 * <p>Admin-only CRUD + local configuration test for OIDC and SAML 2.0 providers. There is no
 * Workbench twin for IdP configuration, so the sitemanage adaptor ({@code SsoIdpConfigAdaptor})
 * is the documented system owner: configurations persist in a JSON registry with secrets
 * encrypted at rest ({@code PSEncryptor}) and are never returned on read.
 */
@PSSiteManageBean(value = "restSsoIdpConfigsResource")
@Path("/sso/idp-configs")
@XmlRootElement
@Tag(
    name = "SSO identity providers",
    description = "OIDC and SAML 2.0 identity provider configurations (Admin; secrets write-only)")
public class SsoIdpConfigsResource {

  private final ISsoIdpConfigAdaptor adaptor;

  /**
   * No-arg constructor for bean-discovery edge cases. Production uses {@link
   * #SsoIdpConfigsResource(ISsoIdpConfigAdaptor)}; endpoint methods call {@link
   * #requireAdaptor()}.
   */
  public SsoIdpConfigsResource() {
    this.adaptor = null;
  }

  @Autowired
  public SsoIdpConfigsResource(ISsoIdpConfigAdaptor adaptor) {
    this.adaptor = adaptor;
  }

  @GET
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List SSO identity provider configurations",
      description = "Admin. Secrets are redacted; only *Configured flags indicate stored secrets.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array = @ArraySchema(schema = @Schema(implementation = SsoIdpConfig.class)))),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public List<SsoIdpConfig> listConfigs() {
    try {
      List<SsoIdpConfig> list = requireAdaptor().listConfigs();
      return list != null ? list : List.of();
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @GET
  @Path("/{id}")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get one SSO identity provider configuration",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = SsoIdpConfig.class))),
        @ApiResponse(responseCode = "400", description = "Invalid provider id"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Provider not configured"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SsoIdpConfig getConfig(@PathParam("id") String id) {
    try {
      SsoIdpConfig config = requireAdaptor().getConfig(id);
      if (config == null) {
        throw new WebApplicationException("Identity provider not found", 404);
      }
      return config;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{id}")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Create or replace one SSO identity provider configuration",
      description =
          "Admin. PUT creates or replaces the named provider. Secret fields (clientSecret,"
              + " signingPrivateKey) are write-only and encrypted at rest; a blank secret on"
              + " update keeps the stored value. A body id, when present, must match the path id."
              + " The provider type cannot change on an existing id (delete and recreate).",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Stored (secrets redacted)",
            content = @Content(schema = @Schema(implementation = SsoIdpConfig.class))),
        @ApiResponse(responseCode = "400", description = "Invalid id or configuration"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "428", description = "Recent Admin step-up MFA required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SsoIdpConfig saveConfig(@PathParam("id") String id, SsoIdpConfig body) {
    try {
      if (body == null) {
        throw new IllegalArgumentException("body is required");
      }
      return requireAdaptor().saveConfig(id, body);
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    }
  }

  @DELETE
  @Path("/{id}")
  @Operation(
      summary = "Delete one SSO identity provider configuration",
      description =
          "Admin. Atomically removes the named provider. Unknown ids are 404 and leave the"
              + " registry unchanged; the response has no body.",
      responses = {
        @ApiResponse(responseCode = "204", description = "Deleted"),
        @ApiResponse(responseCode = "400", description = "Invalid provider id"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Provider not configured"),
        @ApiResponse(responseCode = "428", description = "Recent Admin step-up MFA required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response deleteConfig(@PathParam("id") String id) {
    try {
      requireAdaptor().deleteConfig(id);
      return Response.noContent().build();
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  @POST
  @Path("/{id}/test")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Test one stored SSO identity provider configuration",
      description =
          "Admin. Local configuration test: required fields, URL shape, secret presence, and"
              + " claim-mapping sanity. With ?live=true the stored provider endpoints are also"
              + " probed SSRF-safely (OIDC discovery document / SAML SSO URL; https enforced,"
              + " redirects never followed, bounded timeouts/size, no credential or body echo;"
              + " the caller chooses only the stored provider id, never a URL). Live OIDC/SAML"
              + " sign-in handshakes remain covered by the login slices.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Test outcome",
            content =
                @Content(schema = @Schema(implementation = SsoIdpConfigTestResult.class))),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Provider not configured"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SsoIdpConfigTestResult testConfig(
      @PathParam("id") String id, @QueryParam("live") boolean live) {
    try {
      SsoIdpConfigTestResult result = requireAdaptor().testConfig(id, live);
      if (result == null) {
        throw new WebApplicationException("Identity provider not found", 404);
      }
      return result;
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    }
  }

  @GET
  @Path("/{id}/jwks")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get cached OIDC JWKS diagnostics for one SSO identity provider",
      description =
          "Admin. Reports the cached JWKS key ids (kid), last fetch time, next refresh time, and"
              + " the last fetch or signature-verification error (OIDC providers only). Reads the"
              + " in-memory cache only and never contacts the IdP.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Diagnostics",
            content =
                @Content(schema = @Schema(implementation = SsoJwksDiagnostics.class))),
        @ApiResponse(responseCode = "400", description = "Invalid id or non-OIDC provider"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Provider not configured"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SsoJwksDiagnostics getJwksDiagnostics(@PathParam("id") String id) {
    try {
      SsoJwksDiagnostics diagnostics = requireAdaptor().getJwksDiagnostics(id);
      if (diagnostics == null) {
        throw new WebApplicationException("Identity provider not found", 404);
      }
      return diagnostics;
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    }
  }

  @POST
  @Path("/{id}/jwks/refresh")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Refresh the OIDC JWKS cache for one SSO identity provider",
      description =
          "Admin. SSRF-safe manual JWKS refresh: the server re-fetches only the stored provider's"
              + " validated JWKS URI (https, or loopback http for local mock IdPs; redirects never"
              + " followed; bounded timeouts and response size; no credentials sent and no response"
              + " body echoed). Returns the refreshed diagnostics.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Refreshed diagnostics",
            content =
                @Content(schema = @Schema(implementation = SsoJwksDiagnostics.class))),
        @ApiResponse(responseCode = "400", description = "Invalid id or non-OIDC provider"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Provider not configured"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SsoJwksDiagnostics refreshJwks(@PathParam("id") String id) {
    try {
      SsoJwksDiagnostics diagnostics = requireAdaptor().refreshJwks(id);
      if (diagnostics == null) {
        throw new WebApplicationException("Identity provider not found", 404);
      }
      return diagnostics;
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    }
  }

  @GET
  @Path("/{id}/sp-jwks")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get the public SP JWKS document for one OIDC provider (#9512, #9659)",
      description =
          "Admin. The JWKS (RFC 7517) built from the provider's configured SP signing certificate"
              + " (plus the staged secondary signing certificate, when configured, for"
              + " zero-downtime rollover #9659) only — public key material ({@code kty},"
              + " {@code kid} thumbprint, {@code use},"
              + " {@code alg}, {@code x5c}/{@code x5t#S256}); the write-only signing private key is"
              + " never read or included. Lets an IdP register this CMS for RFC 7523"
              + " {@code private_key_jwt} client authentication by downloaded JWKS file; the same"
              + " document is served without sign-in at {@code GET /auth/sso/{id}/jwks} for"
              + " JWKS-URI based registrations. Distinct from {@code GET /{id}/jwks}, which"
              + " reports the IdP's cached verification keys. OIDC providers only.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "SP JWKS document",
            content = @Content(schema = @Schema(implementation = Object.class))),
        @ApiResponse(responseCode = "400", description = "Invalid id, non-OIDC provider, or no signing certificate configured"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Provider not configured"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response getSpJwks(@PathParam("id") String id) {
    try {
      String jwksJson = requireAdaptor().getSpJwks(id);
      if (jwksJson == null) {
        throw new WebApplicationException("Identity provider not found", 404);
      }
      return Response.ok(jwksJson).type(MediaType.APPLICATION_JSON).build();
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    }
  }

  @GET
  @Path("/{id}/sp-signing-certificate")
  @Produces({MediaType.TEXT_PLAIN})
  @Operation(
      summary = "Download the SP signing certificate (PEM) for one OIDC provider (#9512, #9659)",
      description =
          "Admin. The provider's configured SP signing certificate as a downloadable PEM file"
              + " ({@code sp-signing-certificate-{id}.pem}), for IdP certificate-upload"
              + " registration of RFC 7523 {@code private_key_jwt} client authentication. The"
              + " certificate is public material already returned by {@code GET /{id}}; the"
              + " write-only signing private key is never included. OIDC providers only. The"
              + " optional {@code ?role=secondary} query parameter (#9659) downloads the staged"
              + " secondary signing certificate instead ({@code sp-secondary-signing-certificate-"
              + "{id}.pem}) for zero-downtime rollover; an absent or blank role means the primary"
              + " certificate, and any other role value is a 400 error.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "SP signing certificate PEM download",
            content = @Content(schema = @Schema(implementation = String.class))),
        @ApiResponse(responseCode = "400", description = "Invalid id, invalid role, non-OIDC provider, or no signing certificate configured for the requested role"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Provider not configured"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response getSpSigningCertificate(
      @PathParam("id") String id, @QueryParam("role") String role) {
    // Role is validated before the adaptor call so an unknown role is a clean 400 that never
    // reaches publication (#9659); absent/blank/"primary" is the historical primary download.
    boolean secondary = false;
    if (role != null && !role.isBlank()) {
      String normalized = role.trim();
      if ("secondary".equalsIgnoreCase(normalized)) {
        secondary = true;
      } else if (!"primary".equalsIgnoreCase(normalized)) {
        throw new WebApplicationException(
            "Invalid SP signing certificate role: expected 'primary' or 'secondary'", 400);
      }
    }
    try {
      String pem = requireAdaptor().getSpSigningCertificatePem(id, secondary);
      if (pem == null) {
        throw new WebApplicationException("Identity provider not found", 404);
      }
      String filename =
          (secondary ? "sp-secondary-signing-certificate-" : "sp-signing-certificate-")
              + id
              + ".pem";
      return Response.ok(pem)
          .type(MediaType.TEXT_PLAIN)
          .header("Content-Disposition", "attachment; filename=\"" + filename + "\"")
          .build();
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    }
  }

  @POST
  @Path("/{id}/signing-keypair/promote")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Promote the staged secondary SP signing keypair to primary (#9799)",
      description =
          "Admin. Atomically swaps the provider's staged secondary SP signing certificate and"
              + " encrypted private key into the primary signing slot and clears the secondary"
              + " pair, completing a SAML request-signing or OIDC private_key_jwt rollover"
              + " without re-uploading the write-only private key. No request body is required;"
              + " the response is the updated configuration with secrets redacted. A provider"
              + " with no staged secondary signing keypair is a clean 409 that leaves the stored"
              + " configuration unchanged. Requires recent Admin MFA step-up when enrolled"
              + " (HTTP 428), and writes an SSO-2013 audit event.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated configuration (secrets redacted)",
            content = @Content(schema = @Schema(implementation = SsoIdpConfig.class))),
        @ApiResponse(responseCode = "400", description = "Invalid provider id"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Provider not configured"),
        @ApiResponse(
            responseCode = "409",
            description = "No staged secondary SP signing keypair to promote"),
        @ApiResponse(responseCode = "428", description = "Recent Admin step-up MFA required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SsoIdpConfig promoteSigningKeypair(@PathParam("id") String id) {
    try {
      SsoIdpConfig updated = requireAdaptor().promoteSigningKeypair(id);
      if (updated == null) {
        throw new WebApplicationException("Identity provider not found", 404);
      }
      return updated;
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    }
  }

  @POST
  @Path("/{id}/encryption-keypair/promote")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Promote the staged secondary SP encryption keypair to primary (#9799)",
      description =
          "Admin. Atomically swaps a SAML provider's staged secondary SP encryption certificate"
              + " and encrypted private key into the primary encryption slot and clears the"
              + " secondary pair, completing an assertion-encryption rollover without"
              + " re-uploading the write-only private key. No request body is required; the"
              + " response is the updated configuration with secrets redacted. OIDC providers"
              + " have no SP encryption keypair (400), and a provider with no staged secondary"
              + " encryption keypair is a clean 409 that leaves the stored configuration"
              + " unchanged. Requires recent Admin MFA step-up when enrolled (HTTP 428), and"
              + " writes an SSO-2013 audit event.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated configuration (secrets redacted)",
            content = @Content(schema = @Schema(implementation = SsoIdpConfig.class))),
        @ApiResponse(
            responseCode = "400",
            description = "Invalid provider id or non-SAML provider"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Provider not configured"),
        @ApiResponse(
            responseCode = "409",
            description = "No staged secondary SP encryption keypair to promote"),
        @ApiResponse(responseCode = "428", description = "Recent Admin step-up MFA required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SsoIdpConfig promoteEncryptionKeypair(@PathParam("id") String id) {
    try {
      SsoIdpConfig updated = requireAdaptor().promoteEncryptionKeypair(id);
      if (updated == null) {
        throw new WebApplicationException("Identity provider not found", 404);
      }
      return updated;
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    }
  }

  @POST
  @Path("/{id}/discovery/refresh")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Auto-import or refresh OIDC endpoints from issuer discovery",
      description =
          "Admin. SSRF-safe fetch of the stored OIDC provider's issuer discovery document"
              + " (<issuer>/.well-known/openid-configuration; https, or loopback http for mock"
              + " IdPs; embedded credentials rejected; redirects never followed; bounded timeouts"
              + " and response size; no credentials sent and no response body echoed). The"
              + " discovered issuer must match the configured issuer, and every discovered"
              + " endpoint must be an allowed URL on the issuer origin. Updates"
              + " authorizationEndpoint, tokenEndpoint, jwksUri, userInfoEndpoint,"
              + " endSessionEndpoint, and a supported tokenEndpointAuthMethod (an explicit"
              + " basic/post override is preserved). Returns a field-level change summary and the"
              + " updated configuration.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Discovery refresh outcome",
            content =
                @Content(
                    schema = @Schema(implementation = SsoOidcDiscoveryRefreshResult.class))),
        @ApiResponse(responseCode = "400", description = "Invalid id, non-OIDC provider, or unsafe issuer"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Provider not configured"),
        @ApiResponse(responseCode = "428", description = "Recent Admin step-up MFA required"),
        @ApiResponse(
            responseCode = "502",
            description = "Discovery fetch failed, issuer mismatch, or unsafe discovered endpoint"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SsoOidcDiscoveryRefreshResult refreshOidcDiscovery(@PathParam("id") String id) {
    try {
      SsoOidcDiscoveryRefreshResult result = requireAdaptor().refreshOidcDiscovery(id);
      if (result == null) {
        throw new WebApplicationException("Identity provider not found", 404);
      }
      return result;
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    }
  }

  @POST
  @Path("/{id}/metadata/import")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Import SAML IdP metadata XML into a stored SAML provider",
      description =
          "Admin. XXE-hardened parse (DOCTYPE/ENTITY forbidden, external entities disabled) of"
              + " the supplied IdP metadata XML; entityID, SSO/SLO URLs, and signing"
              + " certificates replace the stored values. Returns the updated configuration.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated configuration",
            content = @Content(schema = @Schema(implementation = SsoIdpConfig.class))),
        @ApiResponse(responseCode = "400", description = "Invalid metadata XML or provider type"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Provider not configured"),
        @ApiResponse(responseCode = "428", description = "Recent Admin step-up MFA required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SsoIdpConfig importSamlMetadata(
      @PathParam("id") String id, SsoSamlMetadataImportRequest body) {
    try {
      if (body == null) {
        throw new IllegalArgumentException("body is required");
      }
      SsoIdpConfig updated = requireAdaptor().importSamlMetadata(id, body.getMetadataXml());
      if (updated == null) {
        throw new WebApplicationException("Identity provider not found", 404);
      }
      return updated;
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    }
  }

  @POST
  @Path("/{id}/metadata/refresh")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Refresh SAML IdP metadata from a metadata URL",
      description =
          "Admin. SSRF-safe fetch of the supplied metadata URL: absolute https only (http only"
              + " for loopback mock IdPs), no embedded credentials, redirects never followed,"
              + " bounded timeouts/size; the document is then parsed exactly like import.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated configuration",
            content = @Content(schema = @Schema(implementation = SsoIdpConfig.class))),
        @ApiResponse(responseCode = "400", description = "Invalid metadata URL or document"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Provider not configured"),
        @ApiResponse(responseCode = "428", description = "Recent Admin step-up MFA required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SsoIdpConfig refreshSamlMetadata(
      @PathParam("id") String id, SsoSamlMetadataRefreshRequest body) {
    try {
      if (body == null) {
        throw new IllegalArgumentException("body is required");
      }
      SsoIdpConfig updated = requireAdaptor().refreshSamlMetadata(id, body.getMetadataUrl());
      if (updated == null) {
        throw new WebApplicationException("Identity provider not found", 404);
      }
      return updated;
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    }
  }

  @GET
  @Path("/export")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Export a secret-redacted SSO identity provider configuration bundle",
      description =
          "Admin. Downloads every stored provider's non-secret configuration as a JSON bundle"
              + " {format, schemaVersion, exportedAt, providers}. Secrets (client secret, SP"
              + " signing/encryption private keys, staged secondary keypairs) are never emitted:"
              + " each configured secret is replaced by the ***REDACTED*** placeholder and the"
              + " *Configured flags are preserved, so the bundle is safe to store or hand off for"
              + " promotion between environments. Sets Content-Disposition: attachment and"
              + " Cache-Control: no-store.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Redacted configuration bundle download",
            content = @Content(schema = @Schema(implementation = SsoIdpConfigBundle.class))),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response exportBundle() {
    try {
      SsoIdpConfigBundle bundle = requireAdaptor().exportBundle();
      if (bundle == null) {
        bundle =
            new SsoIdpConfigBundle(
                SsoIdpConfigBundle.FORMAT,
                SsoIdpConfigBundle.SCHEMA_VERSION,
                java.time.Instant.now().toString(),
                List.of());
      }
      if (bundle.getProviders() == null) {
        bundle.setProviders(List.of());
      }
      if (bundle.getFormat() == null || bundle.getFormat().isBlank()) {
        bundle.setFormat(SsoIdpConfigBundle.FORMAT);
      }
      if (bundle.getSchemaVersion() == null || bundle.getSchemaVersion().isBlank()) {
        bundle.setSchemaVersion(SsoIdpConfigBundle.SCHEMA_VERSION);
      }
      if (bundle.getExportedAt() == null || bundle.getExportedAt().isBlank()) {
        bundle.setExportedAt(java.time.Instant.now().toString());
      }
      return Response.ok(bundle.toRedactedJson())
          .type(MediaType.APPLICATION_JSON)
          .header(
              "Content-Disposition", "attachment; filename=\"sso-idp-configs-export.json\"")
          .header("Cache-Control", "no-store")
          .build();
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Path("/import")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Import an SSO identity provider configuration bundle (dry-run, then apply)",
      description =
          "Admin. Accepts the export bundle shape {format, schemaVersion, exportedAt,"
              + " providers} plus dryRun (default true). Every provider entry is validated with"
              + " the normal save rules and reported as a CREATE, UPDATE, or ERROR row."
              + " dryRun=true never mutates persisted configuration. dryRun=false validates every"
              + " entry first (any error is 400 with nothing written), writes atomically,"
              + " preserves stored secrets when redacted ***REDACTED*** placeholders are supplied"
              + " on update, never stores a placeholder as a secret, and audits each create/update"
              + " with a redacted summary. Non-Admin callers get 403.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Import preview rows, or the applied result when dryRun=false",
            content =
                @Content(schema = @Schema(implementation = SsoIdpConfigImportResult.class))),
        @ApiResponse(responseCode = "400", description = "Invalid bundle or invalid provider entries"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(
            responseCode = "428",
            description = "Recent Admin step-up MFA required (bundle apply only; dry-run preview is exempt)"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Import failed")
      })
  public SsoIdpConfigImportResult importBundle(SsoIdpConfigImportRequest body) {
    try {
      if (body == null) {
        throw new IllegalArgumentException("body is required");
      }
      SsoIdpConfigImportResult result = requireAdaptor().importBundle(body);
      if (result == null) {
        throw new WebApplicationException(
            "SSO configuration bundle import returned no result",
            Response.Status.INTERNAL_SERVER_ERROR);
      }
      if (result.getRows() == null) {
        result.setRows(List.of());
      }
      if (result.getCreatedCount() == null) {
        result.setCreatedCount(0);
      }
      if (result.getUpdatedCount() == null) {
        result.setUpdatedCount(0);
      }
      if (result.getErrorCount() == null) {
        result.setErrorCount(0);
      }
      if (result.getAppliedCount() == null) {
        result.setAppliedCount(0);
      }
      if (result.getDryRun() == null) {
        result.setDryRun(body.isDryRunEnabled());
      }
      if (result.getApplied() == null) {
        result.setApplied(Boolean.FALSE);
      }
      return result;
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Path("/{id}/claim-mapping/preview")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Dry-run preview sample OIDC claims or SAML attributes against one provider's claim mapping",
      description =
          "Admin. Evaluates sample claim/attribute JSON against the provider's claim-role"
              + " mappings exactly as sign-in would. OIDC: sample claims JSON plus configured"
              + " username/email/groups claim overrides (blank preserves the defaults:"
              + " preferred_username, then a verified email, then sub). SAML: sample assertion"
              + " attributes JSON (attribute name to string or array of strings) and an optional"
              + " NameID, resolving the account selector from the stable attribute when"
              + " configured, otherwise the NameID. Reports the resolved user name, email, and"
              + " matched/unmatched roles. Strictly read-only: no user, role, or configuration"
              + " state is mutated. Optional request overrides preview unsaved editor values"
              + " without saving.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Preview outcome",
            content =
                @Content(schema = @Schema(implementation = SsoClaimMappingPreviewResult.class))),
        @ApiResponse(responseCode = "400", description = "Invalid id, provider type, or sample claims"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Provider not configured"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SsoClaimMappingPreviewResult previewClaimMapping(
      @PathParam("id") String id, SsoClaimMappingPreviewRequest body) {
    try {
      if (body == null) {
        throw new IllegalArgumentException("body is required");
      }
      SsoClaimMappingPreviewResult result = requireAdaptor().previewClaimMapping(id, body);
      if (result == null) {
        throw new WebApplicationException("Identity provider not found", 404);
      }
      return result;
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    }
  }

  @GET
  @Path("/{id}/sessions")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Inspect active SSO sessions for one identity provider (#9911)",
      description =
          "Admin. Returns the live SSO session count and metadata-only summaries for one"
              + " configured provider: protocol, CMS user name, opaque registration-hash prefix,"
              + " and registration/retention instants. Raw IdP subjects, session indexes, tokens,"
              + " full registration hashes, and provider secrets are never returned. Read-only:"
              + " no IdP network call and no step-up MFA requirement.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Active session count and metadata summaries",
            content = @Content(schema = @Schema(implementation = SsoIdpActiveSessions.class))),
        @ApiResponse(responseCode = "400", description = "Invalid provider id"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Provider not configured"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SsoIdpActiveSessions getActiveSessions(@PathParam("id") String id) {
    try {
      SsoIdpActiveSessions sessions = requireAdaptor().getActiveSessions(id);
      if (sessions == null) {
        throw new WebApplicationException("Identity provider not found", 404);
      }
      return sessions;
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    }
  }

  @POST
  @Path("/{id}/sessions/revoke-all")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Emergency kill switch: revoke all active SSO sessions for one provider (#9911)",
      description =
          "Admin. Revokes every live SSO session registration for the named provider and ends"
              + " the affected accounts' remaining sessions: a provider-wide revocation"
              + " tombstone blocks in-flight sign-ins started before the switch, pending"
              + " MFA/passkey login transactions for affected accounts are cancelled and"
              + " SESSION_VERSION is bumped for each affected account before any claimed"
              + " registration is deleted, this node's local SSO sessions for those accounts are"
              + " terminated, exactly the enforced shared registrations for this provider are"
              + " removed (other providers are unaffected), and a structured SSO-2014 audit"
              + " event (counts only) is emitted. Requires recent Admin step-up MFA when"
              + " enrolled (HTTP 428). An enforcement failure still runs the remaining accounts"
              + " and steps, leaves the claimed registrations intact for a retry, and returns a"
              + " retryable HTTP 409 without a success audit. No request body is required.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Provider sessions revoked (counts only)",
            content =
                @Content(schema = @Schema(implementation = SsoIdpSessionRevocationResult.class))),
        @ApiResponse(responseCode = "400", description = "Invalid provider id"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Provider not configured"),
        @ApiResponse(
            responseCode = "409",
            description =
                "SSO session store unavailable, or provider session enforcement did not fully"
                    + " complete (retryable — no success is reported in either case)"),
        @ApiResponse(responseCode = "428", description = "Recent Admin step-up MFA required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SsoIdpSessionRevocationResult revokeAllSessions(@PathParam("id") String id) {
    try {
      SsoIdpSessionRevocationResult result = requireAdaptor().revokeAllActiveSessions(id);
      if (result == null) {
        throw new WebApplicationException(
            "SSO provider session revocation returned no result",
            Response.Status.INTERNAL_SERVER_ERROR);
      }
      return result;
    } catch (RuntimeException e) {
      if (e instanceof IllegalStateException) {
        throw new WebApplicationException(e.getMessage(), e, Response.Status.CONFLICT);
      }
      throw mapWriteFailure(e);
    }
  }

  /**
   * Map adaptor write failures to HTTP status. Admin 403 and not-found 404 are already {@link
   * WebApplicationException}s from the adaptor when applicable.
   */
  static WebApplicationException mapWriteFailure(RuntimeException e) {
    if (e instanceof PSStepUpRequiredException stepUp) {
      return stepUpRequired(stepUp);
    }
    if (e instanceof WebApplicationException wae) {
      return wae;
    }
    if (e instanceof IllegalArgumentException) {
      return new WebApplicationException(e.getMessage(), 400);
    }
    return new WebApplicationException(e, 500);
  }

  /**
   * HTTP 428 payload for recent-MFA step-up (#9707, #9777), matching {@code AuthReadinessResource}:
   * the WebUI reacts to {@code STEP_UP_REQUIRED} by prompting inline and retrying the mutation.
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

  private ISsoIdpConfigAdaptor requireAdaptor() {
    if (adaptor == null) {
      throw new WebApplicationException(
          "SSO identity provider adaptor not configured",
          jakarta.ws.rs.core.Response.Status.SERVICE_UNAVAILABLE);
    }
    return adaptor;
  }
}
