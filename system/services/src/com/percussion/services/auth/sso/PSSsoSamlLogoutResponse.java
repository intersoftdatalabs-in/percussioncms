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
 * Verified SAML 2.0 {@code LogoutResponse} from the IdP (#9193, parent #8977). Only returned after
 * the response signature validated against a trusted IdP certificate (active or staged during
 * rollover), the Issuer matched the configured IdP entityID, and — when {@code InResponseTo} was
 * present — it correlated with a pending SP-initiated logout request for the same provider
 * (single-use).
 *
 * @param providerId configured SAML provider id
 * @param inResponseTo {@code InResponseTo} from the response, may be {@code null} when unsolicited
 * @param success true when the IdP reported {@code StatusCode=Success}
 * @param statusCode IdP-reported status code value, may be {@code null}
 * @param correlated true when {@code InResponseTo} matched a pending SP-initiated logout request
 */
public record PSSsoSamlLogoutResponse(
    String providerId, String inResponseTo, boolean success, String statusCode, boolean correlated) {}
