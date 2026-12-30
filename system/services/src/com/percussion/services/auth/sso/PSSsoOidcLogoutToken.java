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
 * Verified OpenID Connect logout identity. For Back-Channel Logout 1.0 (#9192, parent #8977 Track
 * A) it is returned only after the {@code logout_token} JWT passed signature, issuer, audience,
 * {@code events}, {@code iat}, {@code nonce}-absence, and single-use {@code jti} validation. For
 * Front-Channel Logout 1.0 (#9563) it carries the validated {@code iss}/{@code sid} notification
 * instead (subject always {@code null}).
 *
 * @param providerId configured SSO provider id from the logout endpoint path
 * @param subject OIDC {@code sub} claim (the IdP subject), or {@code null} when absent
 * @param sessionId OIDC {@code sid} claim (the IdP session identifier), or {@code null} when
 *     absent; at least one of {@code subject}/{@code sessionId} is always present
 */
public record PSSsoOidcLogoutToken(String providerId, String subject, String sessionId) {}
