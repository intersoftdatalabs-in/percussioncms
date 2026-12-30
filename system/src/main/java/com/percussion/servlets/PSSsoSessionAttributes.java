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

package com.percussion.servlets;

import com.percussion.services.auth.sso.PSSsoSessionIdentity;
import com.percussion.services.security.PSServletRequestWrapper;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.util.Optional;
import javax.security.auth.Subject;
import org.apache.commons.lang3.StringUtils;

/**
 * HTTP-session storage for the SSO session identity (#8981) and the authenticated-user lookup
 * linking flows need. The identity is stamped by the SSO servlets at sign-in (before session
 * finalization, whose rotation preserves attributes) and read by the logout servlet to drive
 * Single Logout. Server-side only; the ID-token hint is never rendered.
 */
final class PSSsoSessionAttributes {

  static final String ATTR_IDENTITY = "perc.sso.identity";

  /** Login-start request parameter that begins an explicit account-linking handshake. */
  static final String PARAM_LINKING = "perc_sso_link";

  private PSSsoSessionAttributes() {}

  static void stamp(HttpServletRequest request, PSSsoSessionIdentity identity) {
    stampInternal(request, identity, null, 0L, false);
  }

  /**
   * Stamp the SSO identity and, for SAML, register the session for cross-session SLO unless a
   * shared revocation tombstone revokes a sign-in started at {@code signInStartedAt} (#9534;
   * the SAML ACS path passes the pending login's creation time, or the ACS receipt time for
   * IdP-initiated completion, plus the resolved CMS user name for cross-node resolution).
   *
   * @return {@code false} only when a tombstone revokes this sign-in and the caller must abort
   *     it without finalizing a session; {@code true} in every other case (including the legacy
   *     fail-soft path when no session is available)
   */
  static boolean stamp(
      HttpServletRequest request,
      PSSsoSessionIdentity identity,
      String userName,
      long signInStartedAt) {
    return stampInternal(request, identity, userName, signInStartedAt, true);
  }

  private static boolean stampInternal(
      HttpServletRequest request,
      PSSsoSessionIdentity identity,
      String userName,
      long signInStartedAt,
      boolean checkRevocation) {
    if (request == null || identity == null) {
      return true;
    }
    try {
      HttpSession session = request.getSession(true);
      session.setAttribute(ATTR_IDENTITY, identity);
      // Cross-session SLO registry (#9078): SAML sessions become eligible for IdP-initiated
      // termination once an IdP-signed LogoutRequest verifies for this provider/NameID.
      if ("SAML".equalsIgnoreCase(identity.providerType())) {
        if (checkRevocation) {
          return PSSsoSamlSessionRegistry.registerUnlessRevoked(
              session,
              identity.providerId(),
              identity.subject(),
              identity.sessionIndex(),
              userName,
              signInStartedAt);
        }
        PSSsoSamlSessionRegistry.register(
            session, identity.providerId(), identity.subject(), identity.sessionIndex());
      }
      return true;
    } catch (RuntimeException ignored) {
      // Session unavailable (isolated tests): SLO falls back to plain local logout.
      return true;
    }
  }

  /**
   * Drops the stamped SSO identity (and its cross-session SLO registration) from the
   * current session (#9363): used when an authentication attempt is cancelled or a fresh
   * local credential login starts, so a stale IdP-initiated marker from an abandoned SSO
   * attempt can never attach to a later, unrelated login in the same browser session.
   */
  static void clear(HttpServletRequest request) {
    if (request == null) {
      return;
    }
    HttpSession session;
    try {
      session = request.getSession(false);
    } catch (RuntimeException e) {
      return;
    }
    if (session == null) {
      return;
    }
    session.removeAttribute(ATTR_IDENTITY);
    PSSsoSamlSessionRegistry.removeSession(session);
  }

  static Optional<PSSsoSessionIdentity> read(HttpServletRequest request) {
    if (request == null) {
      return Optional.empty();
    }
    HttpSession session;
    try {
      session = request.getSession(false);
    } catch (RuntimeException e) {
      return Optional.empty();
    }
    if (session == null) {
      return Optional.empty();
    }
    Object value = session.getAttribute(ATTR_IDENTITY);
    return value instanceof PSSsoSessionIdentity identity ? Optional.of(identity) : Optional.empty();
  }

  /**
   * CMS user name of the already-authenticated session, for linking handshakes. Empty when
   * the browser has no authenticated CMS session — linking then refuses to start.
   */
  static Optional<String> authenticatedUserName(HttpServletRequest request) {
    if (request == null) {
      return Optional.empty();
    }
    String remoteUser = StringUtils.trimToNull(request.getRemoteUser());
    HttpSession session;
    try {
      session = request.getSession(false);
    } catch (RuntimeException e) {
      return Optional.ofNullable(remoteUser);
    }
    if (session == null) {
      return Optional.ofNullable(remoteUser);
    }
    Object subject = session.getAttribute(PSSecurityFilter.SUBJECT);
    if (subject instanceof Subject jaasSubject) {
      PSServletRequestWrapper wrapped = new PSServletRequestWrapper(request, jaasSubject);
      String resolved =
          StringUtils.trimToNull(PSSecurityFilter.extractSubjectUserName(wrapped, jaasSubject));
      if (resolved != null) {
        return Optional.of(resolved);
      }
    }
    return Optional.ofNullable(remoteUser);
  }
}
