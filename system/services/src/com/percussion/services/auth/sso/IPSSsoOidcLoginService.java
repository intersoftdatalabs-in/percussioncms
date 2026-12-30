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

package com.percussion.services.auth.sso;

import java.util.List;

/**
 * OpenID Connect Authorization Code + PKCE (S256) login service (#8979, parent #8977 Track A).
 *
 * <p>Implementations live in {@code projects/sitemanage} (they consume the SSO IdP configuration
 * registry and CMS role directory) and are resolved from the system servlet by bean name {@code
 * sys_ssoOidcLoginService}. No implementation may issue a CMS session; the servlet finalizes
 * sessions only after this contract returns a validated user/role mapping.
 */
public interface IPSSsoOidcLoginService {

  /** Maximum age of a pending login state between login start and callback (10 minutes). */
  long STATE_TTL_MILLIS = 10L * 60L * 1000L;

  /**
   * Enabled OIDC providers offered on the login page. Never exposes secrets, issuer internals, or
   * disabled providers.
   *
   * @return summaries sorted by provider id, never {@code null}
   */
  List<PSSsoProviderSummary> listEnabledOidcProviders();

  /**
   * Enabled SSO providers of <em>both</em> types offered on the login page (#8981), each
   * carrying its protocol {@code type} so the page builds the right login-start href (OIDC
   * {@code /auth/sso/{id}/login}, SAML {@code /auth/saml/{id}/login}). Defaults to the OIDC
   * listing for back-compat with test fakes.
   */
  default List<PSSsoProviderSummary> listEnabledProviders() {
    return listEnabledOidcProviders();
  }

  /**
   * Begin an OIDC authorization-code + PKCE login: resolve provider metadata (discovery or
   * admin overrides), generate single-use state/nonce/PKCE S256 verifier, and build the
   * authorization URL the browser must visit.
   *
   * @param providerId configured OIDC provider id
   * @param requestedRedirectUri callback URL derived from the incoming request; used only when
   *     the provider has no explicit {@code redirectUri} configured
   * @param postLoginRedirect validated post-login target to honor after success (may be blank)
   * @param locale optional locale tag to apply on session finalization (may be null)
   * @return authorization URL + pending state to store in the caller's HTTP session
   * @throws PSSsoLoginException when the provider is missing/disabled/unsupported or discovery
   *     fails
   */
  PSSsoLoginStart startLogin(
      String providerId, String requestedRedirectUri, String postLoginRedirect, String locale)
      throws PSSsoLoginException;

  /**
   * Linking-aware login start (#8981): when {@code linkingUserName} is non-blank, the pending
   * state records it so the callback links the validated IdP subject to that already
   * authenticated CMS user instead of signing in as the claim-mapped user. Defaults to plain
   * login for back-compat.
   */
  default PSSsoLoginStart startLogin(
      String providerId,
      String requestedRedirectUri,
      String postLoginRedirect,
      String locale,
      String linkingUserName)
      throws PSSsoLoginException {
    return startLogin(providerId, requestedRedirectUri, postLoginRedirect, locale);
  }

  /**
   * Complete an OIDC login: validate the pending state (provider, expiry), exchange the
   * authorization code at the token endpoint with PKCE {@code code_verifier}, validate the ID
   * token signature (JWKS) and {@code iss}/{@code aud}/{@code exp}/{@code nbf}/{@code nonce}, then
   * map claims to a CMS user and roles (JIT provisioning or pre-provisioned matching).
   *
   * @param providerId provider id from the callback path
   * @param code authorization code from the callback query
   * @param storedState single-use pending state previously returned by {@link #startLogin}
   * @return mapped CMS user + roles; never {@code null}
   * @throws PSSsoLoginException on any validation/provisioning rejection (no session may be
   *     issued)
   */
  PSSsoLoginResult completeLogin(String providerId, String code, PSSsoLoginState storedState)
      throws PSSsoLoginException;

  /**
   * Public SP JWKS document for one OIDC provider (#9512, residual of #9361): the JWKS built
   * from the provider's configured SP signing certificate only (never the write-only private
   * key), served without sign-in at {@code GET /auth/sso/{providerId}/jwks} so JWKS-URI based
   * IdP registrations (for example Microsoft Entra ID, Okta, or Keycloak) can register this CMS
   * for RFC 7523 {@code private_key_jwt} client authentication. Mirrors the SAML SP metadata
   * publication: the provider need not be enabled for sign-in (registration precedes enablement)
   * and only public key material is ever returned. Defaults to {@code PROVIDER_UNSUPPORTED} for
   * back-compat with test fakes; the sitemanage production implementation overrides it.
   *
   * @param providerId configured OIDC provider id
   * @return JWKS JSON text, never {@code null}
   * @throws PSSsoLoginException {@code PROVIDER_NOT_FOUND} unknown id, {@code
   *     PROVIDER_UNSUPPORTED} non-OIDC provider, {@code CONFIG_ERROR} no usable signing
   *     certificate configured
   */
  default String buildSpJwksJson(String providerId) throws PSSsoLoginException {
    throw new PSSsoLoginException(
        PSSsoLoginException.ErrorCode.PROVIDER_UNSUPPORTED,
        "SP JWKS publication is not available");
  }
}
