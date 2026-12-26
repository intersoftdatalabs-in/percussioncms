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
 * Outcome of a validated OIDC callback: the mapped CMS user name and the CMS roles granted for
 * this sign-in (#8979; #8981 adds the IdP subject and ID token for account linking / SLO; #9192
 * adds the OIDC {@code sid} session identifier for back-channel logout matching).
 *
 * @param userName resolved CMS user name (sanitized)
 * @param roles non-empty list of canonical CMS role names
 * @param subject OIDC {@code sub} claim (stable IdP subject), or {@code null} when unavailable
 * @param idTokenHint validated ID token to pass as {@code id_token_hint} to the provider's
 *     {@code end_session_endpoint} at logout (#8981), or {@code null}; server-side only, never
 *     rendered to the browser
 * @param sessionId OIDC {@code sid} claim identifying the IdP session for OIDC Back-Channel
 *     Logout matching (#9192), or {@code null} when the IdP did not assert one; server-side only
 */
public record PSSsoLoginResult(
    String userName, List<String> roles, String subject, String idTokenHint, String sessionId) {

  public PSSsoLoginResult {
    roles = roles == null ? List.of() : List.copyOf(roles);
  }

  /** Back-compat constructor for callers/tests predating the OIDC {@code sid} field (#9192). */
  public PSSsoLoginResult(
      String userName, List<String> roles, String subject, String idTokenHint) {
    this(userName, roles, subject, idTokenHint, null);
  }

  /** Back-compat constructor for callers/tests predating linking/SLO fields (#8981). */
  public PSSsoLoginResult(String userName, List<String> roles) {
    this(userName, roles, null, null, null);
  }
}
