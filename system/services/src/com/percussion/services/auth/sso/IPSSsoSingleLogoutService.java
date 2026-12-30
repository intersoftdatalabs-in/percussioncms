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

package com.percussion.services.auth.sso;

import java.util.Optional;

/**
 * Builds provider Single Logout redirects (#8981, parent #8977 Track A).
 *
 * <ul>
 *   <li>OIDC: the provider's {@code end_session_endpoint} (configured override or discovery)
 *       with {@code id_token_hint} and {@code post_logout_redirect_uri}.
 *   <li>SAML: a redirect-binding {@code LogoutRequest} (deflated + Base64) to the provider's
 *       SingleLogoutService URL, with the session NameID/SessionIndex and the post-logout
 *       RelayState. When the provider has an SP signing certificate/private key pair
 *       configured, the redirect query is signed per the SAML Bindings spec ({@code SigAlg} +
 *       {@code Signature}); without a signing pair the request stays unsigned (#9078).
 * </ul>
 *
 * <p>The implementation lives in {@code projects/sitemanage} (bean {@code
 * sys_ssoSingleLogoutService}). Endpoint URLs always pass the same issuer-origin allowlist
 * as the login flows; any validation failure yields {@link Optional#empty()} (plain local
 * logout) instead of an unsafe redirect.
 */
public interface IPSSsoSingleLogoutService {

  /**
   * Build the IdP logout redirect for one SSO-authenticated session.
   *
   * @param identity session identity stamped at SSO sign-in (never {@code null})
   * @param postLogoutRedirectUri absolute CMS URL the IdP should return the browser to
   * @return redirect URL, or empty when the provider offers no usable SLO endpoint. SAML
   *     providers whose stored SingleLogoutService endpoint uses the HTTP-POST binding yield
   *     empty here (a redirect would send the request with the wrong binding); use {@link
   *     #buildLogoutStart} for those.
   */
  Optional<String> buildLogoutRedirect(PSSsoSessionIdentity identity, String postLogoutRedirectUri);

  /**
   * Build the IdP logout start for one SSO-authenticated session, honoring the binding of the
   * stored SAML SingleLogoutService endpoint (#9219 follow-up): Redirect yields a redirect URL,
   * POST yields an auto-submitting form. Defaults to {@link #buildLogoutRedirect} for
   * back-compat with implementations that only build redirects.
   *
   * @param identity session identity stamped at SSO sign-in (never {@code null})
   * @param postLogoutRedirectUri absolute CMS URL the IdP should return the browser to
   * @return logout start (redirect URL or POST form), or empty when the provider offers no
   *     usable SLO endpoint
   */
  default Optional<PSSsoLogoutStart> buildLogoutStart(
      PSSsoSessionIdentity identity, String postLogoutRedirectUri) {
    return buildLogoutRedirect(identity, postLogoutRedirectUri)
        .map(url -> new PSSsoLogoutStart(url, null));
  }

  /**
   * Verify an IdP-initiated SAML {@code LogoutRequest} before cross-session Single Logout
   * (#9078). Redirect-binding requests must carry a valid {@code SigAlg}/{@code Signature}
   * over the raw query string; POST-binding requests must carry a valid XML signature. The
   * request Issuer must match the configured IdP entityID and, when present, Destination must
   * match this SP's SLO URL.
   *
   * @param providerId provider id from the SLO endpoint path
   * @param samlRequest {@code SAMLRequest} parameter value (may be null for redirect binding
   *     when the value is read from the raw query string)
   * @param rawQueryString raw request query string (redirect binding), may be {@code null}
   * @param baseUrl external base URL of this CMS installation, may be {@code null}
   * @return verified logout identity, or empty when the request is unsigned, invalid, or the
   *     provider is unknown/disabled/misconfigured
   */
  default Optional<PSSsoSamlLogoutIdentity> verifySamlLogoutRequest(
      String providerId, String samlRequest, String rawQueryString, String baseUrl) {
    return Optional.empty();
  }

  /**
   * Verify an OpenID Connect Back-Channel Logout 1.0 {@code logout_token} JWT (#9192, parent
   * #8977 Track A) before terminating matching CMS sessions. The token must be a signed JWT
   * verified against the provider's JWKS, its {@code iss} must match the configured issuer and
   * its {@code aud} must contain the configured client id, it must carry {@code iat}, a
   * single-use {@code jti}, the {@code http://schemas.openid.net/event/backchannel-logout}
   * event in {@code events}, no {@code nonce}, and at least one of {@code sid}/{@code sub}.
   *
   * <p>The implementation lives in {@code projects/sitemanage} (bean {@code
   * sys_ssoSingleLogoutService}). Every rejection — unknown/disabled/non-OIDC provider, invalid
   * signature, wrong issuer/audience, missing {@code events}, replayed {@code jti}, malformed
   * token — yields {@link Optional#empty()} and must have no session side effects.
   *
   * @param providerId provider id from the back-channel logout endpoint path
   * @param logoutToken {@code logout_token} JWT supplied by the IdP
   * @return verified logout identity (subject and/or session id), or empty when invalid
   */
  default Optional<PSSsoOidcLogoutToken> verifyOidcBackChannelLogout(
      String providerId, String logoutToken) {
    return Optional.empty();
  }

  /**
   * Release the single-use replay record for a valid {@code logout_token} after downstream
   * session invalidation failed, so a retried delivery of the same token is accepted again
   * instead of being rejected as a replay. Only called for tokens that already passed {@link
   * #verifyOidcBackChannelLogout}; a no-op for implementations without a replay guard.
   *
   * @param providerId provider id from the back-channel logout endpoint path
   * @param logoutToken the previously verified {@code logout_token} JWT
   */
  default void releaseOidcBackChannelLogoutReplay(String providerId, String logoutToken) {}

  /**
   * Verify an OpenID Connect Front-Channel Logout 1.0 notification (#9563, parent #8977 Track A)
   * before terminating matching CMS sessions. Unlike back-channel logout there is no signed token:
   * the IdP renders the RP's front-channel logout_uri in a browser iframe as a GET carrying the
   * {@code iss} and {@code sid} query parameters (Front-Channel Logout 1.0 section 3). The {@code
   * iss} must match the provider's configured issuer and the {@code sid} must be a non-blank,
   * length-bounded IdP session id; the provider must exist, be enabled, and be OIDC. Every
   * rejection — unknown/disabled/non-OIDC provider, mismatched issuer, missing/oversized {@code
   * sid} — yields {@link Optional#empty()} and must have no session side effects. Callers match
   * sessions strictly by provider + {@code sid}: a front-channel notification carries no {@code
   * sub}, so no account-link resolution may widen its scope.
   *
   * @param providerId provider id from the front-channel logout endpoint path
   * @param issuer {@code iss} query parameter supplied by the IdP
   * @param sessionId {@code sid} query parameter supplied by the IdP
   * @return verified logout identity (session id only, subject {@code null}), or empty when invalid
   */
  default Optional<PSSsoOidcLogoutToken> verifyOidcFrontChannelLogout(
      String providerId, String issuer, String sessionId) {
    return Optional.empty();
  }

  /**
   * Verify an IdP {@code LogoutResponse} returned to this SP's SLO endpoint after SP-initiated
   * logout (#9193). POST-binding responses must carry a valid XML signature against a trusted IdP
   * certificate (any effective rollover certificate); redirect-binding responses must carry a
   * valid {@code SigAlg}/{@code Signature} over the raw query string. The Issuer must match the
   * configured IdP entityID, Destination (when present) must match this SP's SLO URL, and
   * {@code InResponseTo} (when present) must correlate with a pending SP-initiated logout request
   * recorded by {@link #buildLogoutRedirect} for the same provider (single-use consumption).
   *
   * @param providerId provider id from the SLO endpoint path
   * @param samlResponse {@code SAMLResponse} parameter value (POST binding), may be {@code null}
   *     for redirect binding when the value is read from the raw query string
   * @param rawQueryString raw request query string (redirect binding), may be {@code null}
   * @param baseUrl external base URL of this CMS installation, may be {@code null}
   * @return verified logout response (including a verified non-Success status), or empty when the
   *     response is unsigned, invalid, uncorrelated, or the provider is unknown/disabled
   */
  default Optional<PSSsoSamlLogoutResponse> verifySamlLogoutResponse(
      String providerId, String samlResponse, String rawQueryString, String baseUrl) {
    return Optional.empty();
  }
}
