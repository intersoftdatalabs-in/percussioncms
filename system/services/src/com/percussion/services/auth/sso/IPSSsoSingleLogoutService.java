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
 *       RelayState. Consistent with the existing unsigned AuthnRequest posture (#8980), the
 *       request is not signed; providers requiring signed logout requests must be configured
 *       accordingly at the IdP (follow-on hardening, tracked in product docs).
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
   * @return redirect URL, or empty when the provider offers no usable SLO endpoint
   */
  Optional<String> buildLogoutRedirect(PSSsoSessionIdentity identity, String postLogoutRedirectUri);
}
