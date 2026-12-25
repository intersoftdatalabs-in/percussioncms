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

import java.util.List;
import java.util.Optional;

/**
 * Explicit SSO account-linking store (#8981, parent #8977 Track A).
 *
 * <p>Linking rules (enforced by implementations and their callers):
 *
 * <ul>
 *   <li>A link is created only after a validated IdP handshake proves ownership of the
 *       {@code (providerId, subject)} identity — either an authenticated CMS session that
 *       started a linking handshake, or an SSO sign-in whose IdP-asserted email is verified
 *       ({@code email_verified=true} for OIDC). An unverified email claim must never create a
 *       link or select an existing account.
 *   <li>A subject already linked to a different CMS user cannot be re-linked (silent account
 *       takeover prevention); the call fails and no session is issued for the other account.
 *   <li>Unlinking requires the authenticated session of the linked CMS user.
 * </ul>
 *
 * <p>The implementation lives in {@code projects/sitemanage} (bean {@code
 * sys_ssoAccountLinkService}); the system servlets and login services resolve it fail-soft so
 * plain SSO sign-in keeps working when linking storage is unavailable.
 */
public interface IPSSsoAccountLinkService {

  /** Find the link for one external identity, if any. */
  Optional<PSSsoLinkedIdentity> findLink(String providerId, String subject);

  /** CMS user name linked to one external identity, if any (convenience over {@link #findLink}). */
  default Optional<String> resolveLinkedUserName(String providerId, String subject) {
    return findLink(providerId, subject).map(PSSsoLinkedIdentity::userName);
  }

  /** All links held by one CMS user (never {@code null}). */
  List<PSSsoLinkedIdentity> linksForUser(String userName);

  /**
   * Record a link after verified ownership (see class contract). Idempotent for the same
   * {@code (providerId, subject, userName)} triple.
   *
   * @return the stored link
   * @throws IllegalStateException when the subject is already linked to a different CMS user
   * @throws IllegalArgumentException when any component is blank/malformed
   */
  PSSsoLinkedIdentity link(
      String providerId, String providerType, String subject, String userName);

  /**
   * Remove the link {@code (providerId, subject)} held by {@code userName}.
   *
   * @return {@code true} when a link was removed
   */
  boolean unlink(String userName, String providerId, String subject);
}
