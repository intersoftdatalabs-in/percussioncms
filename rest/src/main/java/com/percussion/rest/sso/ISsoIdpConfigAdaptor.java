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

import java.util.List;

/**
 * Adaptor for the SSO identity-provider configuration registry (#8978). Every method is
 * Admin-only; secret fields are write-only on the wire DTO.
 */
public interface ISsoIdpConfigAdaptor {

  /** All stored providers, id-sorted, secrets redacted. */
  List<SsoIdpConfig> listConfigs();

  /**
   * One provider by id, or {@code null} when no provider with that id is stored.
   *
   * @param id provider id (blank is illegal)
   */
  SsoIdpConfig getConfig(String id);

  /**
   * Create or replace one provider configuration (Admin). Secrets supplied in the body are
   * encrypted before persistence; a blank secret on update keeps the stored value.
   *
   * @param id provider id from the path; the body id (when present) must match
   * @param body configuration to store
   * @return stored configuration with secrets redacted and {@code *Configured} flags set
   * @throws IllegalArgumentException blank/unsafe id, id mismatch, missing required fields, or
   *     invalid URLs/mappings (HTTP 400)
   * @throws jakarta.ws.rs.WebApplicationException 403 when the caller is not an Admin
   */
  SsoIdpConfig saveConfig(String id, SsoIdpConfig body);

  /**
   * Remove one provider configuration (Admin).
   *
   * @param id provider id
   * @throws IllegalArgumentException blank or unsafe id (HTTP 400)
   * @throws jakarta.ws.rs.WebApplicationException 403 non-Admin, 404 unknown id
   */
  void deleteConfig(String id);

  /**
   * Locally validate one stored configuration (Admin). No IdP network call is made; see {@link
   * SsoIdpConfigTestResult}.
   *
   * @param id provider id
   * @return test outcome, or {@code null} when no provider with that id is stored
   */
  SsoIdpConfigTestResult testConfig(String id);

  /**
   * Validate one stored configuration, optionally probing the live IdP (#9123, parent #8977).
   *
   * <p>When {@code live} is {@code false} this is exactly {@link #testConfig(String)} (local
   * checks only, no network). When {@code true}, the production adaptor additionally performs an
   * SSRF-safe reachability probe of the <em>stored</em> provider endpoints only (OIDC discovery
   * document for OIDC; the configured SAML SSO URL for SAML): strict https (http loopback for
   * mock IdPs), no embedded credentials, redirects never followed, bounded connect/read timeouts
   * and response size, and no secret or response-body echo in the result. The request can never
   * supply an arbitrary URL — only the stored provider id selects the target.
   *
   * <p>The default implementation delegates to {@link #testConfig(String)} so existing test stubs
   * keep compiling; the sitemanage production adaptor overrides this method.
   *
   * @param id provider id
   * @param live when {@code true}, also probe the live IdP endpoints after local checks pass
   * @return test outcome ({@code live} flag set accordingly), or {@code null} when no provider
   *     with that id is stored
   */
  default SsoIdpConfigTestResult testConfig(String id, boolean live) {
    SsoIdpConfigTestResult result = testConfig(id);
    if (result != null) {
      result.setLive(live);
    }
    return result;
  }

  /**
   * Cached OIDC JWKS diagnostics for one stored provider (#9192, parent #8977). Admin-only. The
   * outcome reflects the in-memory JWKS cache only — no IdP network call is made — so it reports
   * the cached {@code kid}s, last fetch time, next refresh time, and any last fetch or
   * signature-verification error.
   *
   * <p>The default implementation returns {@code null} so existing test stubs keep compiling; the
   * sitemanage production adaptor overrides this method.
   *
   * @param id provider id
   * @return diagnostics, or {@code null} when no provider with that id is stored
   * @throws IllegalArgumentException non-OIDC provider or invalid id (HTTP 400)
   */
  default SsoJwksDiagnostics getJwksDiagnostics(String id) {
    return null;
  }

  /**
   * Manual SSRF-safe refresh of the OIDC JWKS cache for one stored provider (#9192). The server
   * re-fetches only the stored provider's validated JWKS URI (https, or loopback http for mock
   * IdPs; redirects never followed; bounded timeouts and response size; no credentials sent; no
   * response body or secret echoed) and returns the refreshed diagnostics. Admin-only.
   *
   * <p>The default implementation returns {@code null} so existing test stubs keep compiling; the
   * sitemanage production adaptor overrides this method.
   *
   * @param id provider id
   * @return refreshed diagnostics (with {@code lastError} set when the refresh failed), or {@code
   *     null} when no provider with that id is stored
   * @throws IllegalArgumentException non-OIDC provider or invalid id (HTTP 400)
   */
  default SsoJwksDiagnostics refreshJwks(String id) {
    return null;
  }

  /**
   * Public SP JWKS document for one stored OIDC provider (#9512, residual of #9361): the JWKS
   * built from the provider's configured SP signing certificate only (never the write-only
   * private key), so an IdP can register this CMS for RFC 7523 {@code private_key_jwt} client
   * authentication. Admin-only on this REST surface; the identical document is served without
   * sign-in at {@code GET /auth/sso/{id}/jwks} for JWKS-URI based IdP registrations. Distinct
   * from {@link #getJwksDiagnostics(String)}, which reports the <em>IdP's</em> cached JWKS keys
   * used to verify ID tokens. The default implementation returns {@code null} so existing test
   * stubs keep compiling; the sitemanage production adaptor overrides this method.
   *
   * @param id provider id
   * @return JWKS JSON text, or {@code null} when no provider with that id is stored
   * @throws IllegalArgumentException non-OIDC provider, invalid id, or no usable signing
   *     certificate configured (HTTP 400)
   */
  default String getSpJwks(String id) {
    return null;
  }

  /**
   * Downloadable PEM form of one stored OIDC provider's SP signing certificate (#9512), for IdP
   * certificate-upload registration. Admin-only. The default implementation returns {@code null}
   * so existing test stubs keep compiling; the sitemanage production adaptor overrides it.
   *
   * @param id provider id
   * @return PEM text, or {@code null} when no provider with that id is stored
   * @throws IllegalArgumentException non-OIDC provider, invalid id, or no usable signing
   *     certificate configured (HTTP 400)
   */
  default String getSpSigningCertificatePem(String id) {
    return null;
  }

  /**
   * Role-selected variant of {@link #getSpSigningCertificatePem(String)} (#9659): {@code false}
   * returns the primary SP signing certificate PEM, {@code true} the staged secondary signing
   * certificate PEM for zero-downtime {@code private_key_jwt} rollover. The default delegates to
   * the primary-only method for {@code false} and returns {@code null} for {@code true} so
   * existing test stubs keep compiling; the sitemanage production adaptor overrides this method.
   *
   * @param id provider id
   * @param secondarySigningCertificate {@code true} for the staged secondary certificate
   * @return PEM text, or {@code null} when no provider with that id is stored (or no secondary
   *     certificate is configured, in the default implementation)
   * @throws IllegalArgumentException non-OIDC provider, invalid id, or no usable certificate for
   *     the requested role configured (HTTP 400)
   */
  default String getSpSigningCertificatePem(String id, boolean secondarySigningCertificate) {
    return secondarySigningCertificate ? null : getSpSigningCertificatePem(id);
  }

  /**
   * Promote the staged secondary SP signing keypair to primary (#9799, Admin): atomically swaps
   * the staged secondary signing certificate and encrypted private key into the primary signing
   * slot and clears the secondary slot in one registry write, so an {@code private_key_jwt} /
   * SAML request-signing rollover completes without re-uploading the write-only private key. The
   * caller must hold recent-MFA step-up when enrolled ({@code 428} otherwise). The default
   * implementation exists only so existing test stubs keep compiling; the sitemanage production
   * adaptor overrides it.
   *
   * @param id provider id
   * @return updated stored configuration with secrets redacted (secondary signing pair cleared)
   * @throws IllegalArgumentException invalid id (HTTP 400)
   * @throws jakarta.ws.rs.WebApplicationException 403 non-Admin, 404 unknown id, 409 no staged
   *     secondary signing keypair to promote, 428 step-up required
   */
  default SsoIdpConfig promoteSigningKeypair(String id) {
    throw new jakarta.ws.rs.WebApplicationException(
        "SP signing keypair promotion is not available",
        jakarta.ws.rs.core.Response.Status.NOT_IMPLEMENTED);
  }

  /**
   * Promote the staged secondary SP encryption keypair to primary (#9799, Admin; SAML providers
   * only — OIDC has no encryption keypair): atomically swaps the staged secondary encryption
   * certificate and encrypted private key into the primary encryption slot and clears the
   * secondary slot in one registry write, so assertions encrypted by the IdP to the new key
   * continue to decrypt while the staged copy is retired. The caller must hold recent-MFA
   * step-up when enrolled ({@code 428} otherwise). The default implementation exists only so
   * existing test stubs keep compiling; the sitemanage production adaptor overrides it.
   *
   * @param id provider id
   * @return updated stored configuration with secrets redacted (secondary encryption pair
   *     cleared)
   * @throws IllegalArgumentException invalid id or non-SAML provider (HTTP 400)
   * @throws jakarta.ws.rs.WebApplicationException 403 non-Admin, 404 unknown id, 409 no staged
   *     secondary encryption keypair to promote, 428 step-up required
   */
  default SsoIdpConfig promoteEncryptionKeypair(String id) {
    throw new jakarta.ws.rs.WebApplicationException(
        "SP encryption keypair promotion is not available",
        jakarta.ws.rs.core.Response.Status.NOT_IMPLEMENTED);
  }

  /**
   * Import SAML 2.0 IdP metadata XML into one stored SAML provider (#9193, Admin). The XML is
   * parsed XXE-hardened; entityID, SSO/SLO URLs, and signing certificates replace the stored
   * values. The default implementation exists only so existing test stubs keep compiling; the
   * sitemanage production adaptor overrides it.
   *
   * @param id provider id
   * @param metadataXml IdP metadata XML document
   * @return updated stored configuration with secrets redacted
   */
  default SsoIdpConfig importSamlMetadata(String id, String metadataXml) {
    throw new jakarta.ws.rs.WebApplicationException(
        "SAML metadata import is not available", jakarta.ws.rs.core.Response.Status.NOT_IMPLEMENTED);
  }

  /**
   * Refresh one stored SAML provider from an IdP metadata URL (#9193, Admin), SSRF-safe: https
   * only (http loopback for mock IdPs), no embedded credentials, redirects never followed, bounded
   * size/timeouts, then the same XXE-hardened parse as import. The default implementation exists
   * only so existing test stubs keep compiling; the sitemanage production adaptor overrides it.
   *
   * @param id provider id
   * @param metadataUrl metadata document URL supplied by the Admin caller; {@code null}/blank
   *     reuses the provider's persisted {@code metadataUrl} (#9364)
   * @return updated stored configuration with secrets redacted; a successful refresh also
   *     persists the URL used and stamps {@code metadataLastRefreshedAt} (#9364)
   */
  default SsoIdpConfig refreshSamlMetadata(String id, String metadataUrl) {
    throw new jakarta.ws.rs.WebApplicationException(
        "SAML metadata refresh is not available",
        jakarta.ws.rs.core.Response.Status.NOT_IMPLEMENTED);
  }

  /**
   * Dry-run preview of sample IdP claims (OIDC) or assertion attributes plus optional NameID
   * (SAML) against one stored provider's claim mapping (#9241 OIDC, #9564 SAML, Admin). OIDC
   * resolves the CMS user name/email with the configured username/email claim overrides (blank
   * preserves the historical defaults); SAML resolves the account selector from the stable
   * attribute when configured, otherwise the NameID, plus the standard email/display-name
   * attributes. Claim-role mappings evaluate exactly as sign-in would, mutating no user, role,
   * or configuration state. Optional request overrides let the Admin editor preview unsaved
   * form edits; see {@link SsoClaimMappingPreviewRequest}.
   *
   * <p>The default implementation returns {@code null} so existing test stubs keep compiling; the
   * sitemanage production adaptor overrides this method.
   *
   * @param id provider id
   * @param request sample claims or SAML attributes plus optional per-preview overrides
   * @return preview outcome, or {@code null} when no provider with that id is stored
   * @throws IllegalArgumentException invalid id, missing/invalid sample claims or attributes,
   *     or invalid overrides (HTTP 400)
   */
  default SsoClaimMappingPreviewResult previewClaimMapping(
      String id, SsoClaimMappingPreviewRequest request) {
    return null;
  }

  /**
   * Auto-import / refresh one stored OIDC provider's endpoints from its issuer's discovery
   * document ({@code <issuer>/.well-known/openid-configuration}, #9273, Admin). The server fetches
   * only the stored provider's validated issuer SSRF-safely ({@code SsoLiveIdpProbe} allowlist:
   * https, loopback http only for mock IdPs, no embedded credentials, redirects never followed,
   * bounded timeouts/size), verifies the discovered {@code issuer} matches the configured issuer,
   * and replaces {@code authorizationEndpoint}, {@code tokenEndpoint}, {@code jwksUri},
   * {@code userInfoEndpoint}, {@code endSessionEndpoint}, and a supported
   * {@code tokenEndpointAuthMethod}. Every discovered endpoint must be an allowed URL on the
   * issuer origin; unsafe or cross-origin endpoints fail the refresh closed without changing the
   * stored provider. The default implementation exists only so existing test stubs keep
   * compiling; the sitemanage production adaptor overrides it.
   *
   * @param id provider id
   * @return refresh outcome with a field-level change summary and the updated stored
   *     configuration (secrets redacted), or {@code null} when no provider with that id is stored
   * @throws IllegalArgumentException non-OIDC provider, invalid id, or unsafe stored issuer (HTTP
   *     400)
   * @throws jakarta.ws.rs.WebApplicationException 403 non-Admin, 502 discovery fetch/validation
   *     failure (including issuer mismatch)
   */
  default SsoOidcDiscoveryRefreshResult refreshOidcDiscovery(String id) {
    throw new jakarta.ws.rs.WebApplicationException(
        "OIDC discovery refresh is not available",
        jakarta.ws.rs.core.Response.Status.NOT_IMPLEMENTED);
  }

  /**
   * Secret-redacted configuration bundle export (#9568, Admin): every stored provider's
   * non-secret configuration plus a {@link SsoIdpConfigBundle#REDACTED} placeholder for each
   * configured secret. Never emits client secrets, private keys, or tokens. The default
   * implementation exists only so existing test stubs keep compiling; the sitemanage production
   * adaptor overrides it.
   *
   * @return bundle envelope, never {@code null}; providers sorted by id
   * @throws jakarta.ws.rs.WebApplicationException 403 non-Admin
   */
  default SsoIdpConfigBundle exportBundle() {
    throw new jakarta.ws.rs.WebApplicationException(
        "SSO configuration bundle export is not available",
        jakarta.ws.rs.core.Response.Status.NOT_IMPLEMENTED);
  }

  /**
   * Validate and (only with {@code dryRun=false}) apply an SSO configuration bundle (#9568,
   * Admin). {@code dryRun} defaults to {@code true}: every entry is validated with the normal
   * save rules and reported as CREATE/UPDATE/ERROR without mutating persisted configuration.
   * Applying validates every entry first (any error rejects the whole import with HTTP 400 and
   * nothing written), writes atomically, preserves stored secrets when redacted placeholders are
   * supplied on update, never stores a placeholder as a secret, and audits each create/update
   * with a redacted summary. The default implementation exists only so existing test stubs keep
   * compiling; the sitemanage production adaptor overrides it.
   *
   * @param request bundle envelope plus the optional {@code dryRun} flag
   * @return per-provider rows and summary counts
   * @throws IllegalArgumentException invalid/unsupported envelope, missing providers, or (on
   *     apply) one or more invalid entries (HTTP 400, nothing written)
   * @throws jakarta.ws.rs.WebApplicationException 403 non-Admin
   */
  default SsoIdpConfigImportResult importBundle(SsoIdpConfigImportRequest request) {
    throw new jakarta.ws.rs.WebApplicationException(
        "SSO configuration bundle import is not available",
        jakarta.ws.rs.core.Response.Status.NOT_IMPLEMENTED);
  }

  /**
   * Active SSO session inspection for one configured provider (#9911, parent #8977, Admin):
   * returns the live session count plus metadata-only summaries (protocol, CMS user name,
   * opaque registration-hash prefix, timestamps — never subjects, session ids, tokens, or full
   * registration hashes). Read-only; no IdP network call and no step-up requirement. The default
   * implementation exists only so existing test stubs keep compiling; the sitemanage production
   * adaptor overrides it.
   *
   * @param id provider id
   * @return active sessions payload, or {@code null} when no provider with that id is stored
   * @throws IllegalArgumentException invalid provider id (HTTP 400)
   * @throws jakarta.ws.rs.WebApplicationException 403 non-Admin
   */
  default SsoIdpActiveSessions getActiveSessions(String id) {
    throw new jakarta.ws.rs.WebApplicationException(
        "SSO provider session inspection is not available",
        jakarta.ws.rs.core.Response.Status.NOT_IMPLEMENTED);
  }

  /**
   * Emergency provider-scoped kill switch (#9911, parent #8977, Admin): revokes every live SSO
   * session registration for the named provider and ends the affected accounts' remaining
   * sessions. Requires the Admin role and recent verified Admin step-up MFA when enrolled (HTTP
   * {@code 428}). Removes only the target provider's registrations (other providers' sessions
   * are unaffected), records a provider-wide revocation tombstone so in-flight sign-ins started
   * before the switch cannot complete on any node, cancels pending MFA/passkey login
   * transactions for the affected accounts and bumps {@code SESSION_VERSION} for each affected
   * account before any claimed registration is deleted, terminates this node's local SSO sessions
   * for those accounts, deletes exactly the enforced registrations, and emits a structured SSO
   * audit event with counts only. An enforcement failure still finishes the remaining accounts
   * and steps, leaves the claimed registrations intact for a retry, and then throws a retryable
   * {@code IllegalStateException} (HTTP 409, no success audit). The
   * default implementation exists only so existing test stubs keep compiling; the sitemanage
   * production adaptor overrides it.
   *
   * @param id provider id
   * @return counts-only revocation outcome
   * @throws IllegalArgumentException invalid provider id (HTTP 400)
   * @throws jakarta.ws.rs.WebApplicationException 403 non-Admin, 404 unknown provider, 409 store
   *     unavailable or retryable enforcement failure, 428 step-up required
   */
  default SsoIdpSessionRevocationResult revokeAllActiveSessions(String id) {
    throw new jakarta.ws.rs.WebApplicationException(
        "SSO provider session revocation is not available",
        jakarta.ws.rs.core.Response.Status.NOT_IMPLEMENTED);
  }
}
