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
 * One explicit link between a CMS user account and an external IdP identity (#8981, parent
 * #8977 Track A).
 *
 * <p>The link key is {@code (providerId, subject)}: an OIDC {@code sub} or a SAML NameID. A
 * subject may be linked to at most one CMS user; a CMS user may hold links to several
 * providers/subjects.
 *
 * @param providerId configured SSO provider id
 * @param providerType {@code OIDC} or {@code SAML}
 * @param subject stable IdP subject (OIDC {@code sub} / SAML NameID)
 * @param userName CMS user name the identity is linked to
 * @param linkedAtEpochMs creation time (epoch millis)
 */
public record PSSsoLinkedIdentity(
    String providerId, String providerType, String subject, String userName, long linkedAtEpochMs) {}
