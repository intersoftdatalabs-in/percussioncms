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

import java.io.Serializable;

/**
 * SSO identity stamped on the authenticated HTTP session at SSO sign-in (#8981), used to
 * drive Single Logout when the local session ends.
 *
 * @param providerId configured SSO provider id that authenticated this session
 * @param providerType {@code OIDC} or {@code SAML}
 * @param subject IdP subject (OIDC {@code sub} / SAML NameID), may be {@code null}
 * @param sessionIndex SAML SessionIndex when asserted, may be {@code null}
 * @param idTokenHint OIDC ID token for {@code id_token_hint} logout, may be {@code null};
 *     server-side session only, never rendered
 * @param nameIdFormat SAML assertion NameID {@code Format} (#9354), may be {@code null}
 *     (SAML sessions stamped before this field existed, or assertions with no Format — an
 *     omitted Format is {@code unspecified}, and Single Logout uses {@code unspecified} rather
 *     than the provider's currently configured format)
 * @param idpInitiated {@code true} when this SAML session was established from an unsolicited
 *     IdP-initiated assertion (#9363); carried so the {@code SSO-2011} login-mode audit event
 *     is emitted only after the session (including any MFA challenge) actually completes
 */
public record PSSsoSessionIdentity(
    String providerId,
    String providerType,
    String subject,
    String sessionIndex,
    String idTokenHint,
    String nameIdFormat,
    boolean idpInitiated)
    implements Serializable {

  /** Back-compat constructor for callers predating the assertion NameID format (#9354). */
  public PSSsoSessionIdentity(
      String providerId, String providerType, String subject, String sessionIndex, String idTokenHint) {
    this(providerId, providerType, subject, sessionIndex, idTokenHint, null, false);
  }

  /** Back-compat constructor for callers predating the IdP-initiated mode flag (#9363). */
  public PSSsoSessionIdentity(
      String providerId,
      String providerType,
      String subject,
      String sessionIndex,
      String idTokenHint,
      String nameIdFormat) {
    this(providerId, providerType, subject, sessionIndex, idTokenHint, nameIdFormat, false);
  }
}
