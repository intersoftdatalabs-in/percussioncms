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

/**
 * Verified identity from an IdP-initiated SAML 2.0 {@code LogoutRequest} (#9078, parent #8977).
 * Only returned after the request signature validated against the configured IdP certificate
 * and its Issuer matched the configured IdP entityID; the cross-session SLO registry may
 * terminate matching sessions only for a verified identity.
 *
 * @param providerId configured SAML provider id that authenticated the target sessions
 * @param nameId SAML {@code NameID} from the request, may be {@code null}
 * @param sessionIndex SAML {@code SessionIndex} from the request, may be {@code null}
 * @param nameIdFormat SAML {@code NameID/@Format} from the request (#9354), may be {@code
 *     null} when the IdP omitted it
 */
public record PSSsoSamlLogoutIdentity(
    String providerId, String nameId, String sessionIndex, String nameIdFormat) {

  /** Back-compat constructor for callers predating the request NameID format (#9354). */
  public PSSsoSamlLogoutIdentity(String providerId, String nameId, String sessionIndex) {
    this(providerId, nameId, sessionIndex, null);
  }
}
