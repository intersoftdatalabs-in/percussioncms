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
 */
public record PSSsoSessionIdentity(
    String providerId,
    String providerType,
    String subject,
    String sessionIndex,
    String idTokenHint)
    implements Serializable {}
