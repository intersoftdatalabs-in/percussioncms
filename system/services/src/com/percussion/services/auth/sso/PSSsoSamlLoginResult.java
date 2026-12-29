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
 * @param subject SAML NameID as asserted by the IdP (used for Single Logout), or {@code null}
 *     when unavailable
 * @param sessionIndex SAML {@code AuthnStatement/@SessionIndex} when the IdP asserted one
 *     (used by Single Logout), or {@code null}
 * @param nameIdFormat SAML assertion NameID {@code Format} when the IdP asserted one (used
 *     by Single Logout so the LogoutRequest NameID carries the assertion format, #9354), or
 *     {@code null}
 * @param linkSubject account-link selector recorded for {@code (providerId, subject)} links:
 *     the configured stable-attribute value when one is set, otherwise the NameID (#9422).
 *     The profile-linking callback must link by this value — never by {@code subject} when
 *     the two differ — so an ephemeral NameID never becomes a link key. {@code null} or blank
 *     defaults to {@code subject} (historical NameID-as-selector behavior).
 * @param idpInitiated {@code true} when the validated assertion answered no pending SP
 *     AuthnRequest (unsolicited IdP-initiated SSO, #9363); {@code false} for every
 *     SP-initiated completion and for back-compat constructions predating the opt-in
 */
public record PSSsoSamlLoginResult(
    String userName,
    List<String> roles,
    String subject,
    String sessionIndex,
    String nameIdFormat,
    String linkSubject,
    boolean idpInitiated) {

  public PSSsoSamlLoginResult {
    roles = roles == null ? List.of() : List.copyOf(roles);
    if (linkSubject == null || linkSubject.isBlank()) {
      linkSubject = subject;
    }
  }

  /** Back-compat constructor for callers/tests predating linking/SLO fields (#8981). */
  public PSSsoSamlLoginResult(String userName, List<String> roles) {
    this(userName, roles, null, null, null, null, false);
  }

  /** Back-compat constructor for callers/tests predating the assertion NameID format (#9354). */
  public PSSsoSamlLoginResult(String userName, List<String> roles, String subject, String sessionIndex) {
    this(userName, roles, subject, sessionIndex, null, null, false);
  }

  /**
   * Back-compat constructor for callers/tests predating the separate link selector (#9422):
   * the selector defaults to the NameID subject via the canonical constructor.
   */
  public PSSsoSamlLoginResult(
      String userName, List<String> roles, String subject, String sessionIndex, String nameIdFormat) {
    this(userName, roles, subject, sessionIndex, nameIdFormat, null, false);
  }

  /** Back-compat constructor for callers predating the IdP-initiated mode flag (#9363). */
  public PSSsoSamlLoginResult(
      String userName,
      List<String> roles,
      String subject,
      String sessionIndex,
      String nameIdFormat,
      String linkSubject) {
    this(userName, roles, subject, sessionIndex, nameIdFormat, linkSubject, false);
  }
}
