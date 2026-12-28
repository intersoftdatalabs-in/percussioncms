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
 * Outcome of a validated SAML 2.0 ACS callback: the mapped CMS user name and the CMS roles
 * granted for this sign-in (#8980; #8981 adds the NameID subject and SessionIndex).
 *
 * @param userName resolved CMS user name (sanitized — linked CMS user when an explicit
 *     account link exists for the subject, otherwise the NameID-mapped user)
 * @param roles non-empty list of canonical CMS role names
 * @param subject SAML NameID (stable IdP subject), or {@code null} when unavailable
 * @param sessionIndex SAML {@code AuthnStatement/@SessionIndex} when the IdP asserted one
 *     (used by Single Logout), or {@code null}
 * @param nameIdFormat SAML assertion NameID {@code Format} when the IdP asserted one (used
 *     by Single Logout so the LogoutRequest NameID carries the assertion format, #9354), or
 *     {@code null}
 */
public record PSSsoSamlLoginResult(
    String userName, List<String> roles, String subject, String sessionIndex, String nameIdFormat) {

  public PSSsoSamlLoginResult {
    roles = roles == null ? List.of() : List.copyOf(roles);
  }

  /** Back-compat constructor for callers/tests predating linking/SLO fields (#8981). */
  public PSSsoSamlLoginResult(String userName, List<String> roles) {
    this(userName, roles, null, null, null);
  }

  /** Back-compat constructor for callers/tests predating the assertion NameID format (#9354). */
  public PSSsoSamlLoginResult(String userName, List<String> roles, String subject, String sessionIndex) {
    this(userName, roles, subject, sessionIndex, null);
  }
}
