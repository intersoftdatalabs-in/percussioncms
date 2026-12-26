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

package com.percussion.servlets;

import com.percussion.server.PSUserSession;
import com.percussion.server.PSUserSessionManager;
import com.percussion.services.auth.PSAuthServiceLocator;
import com.percussion.services.auth.sso.IPSSsoOidcLoginService;
import com.percussion.system.utils.IPSHtmlParameters;
import jakarta.servlet.http.HttpSession;
import jakarta.servlet.http.HttpSessionBindingEvent;
import jakarta.servlet.http.HttpSessionBindingListener;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/**
 * In-memory OIDC session registry for OpenID Connect Back-Channel Logout (#9192, parent #8977
 * Track A).
 *
 * <p>Maps active CMS HTTP sessions authenticated through OIDC to their provider, {@code sub},
 * {@code sid}, and CMS user name so an IdP-verified {@code logout_token} can terminate matching
 * sessions. Only {@link PSSsoAuthServlet} consults this registry after {@code
 * verifyOidcBackChannelLogout} validated the signed token — an invalid or replayed token never
 * performs a registry lookup and has no session side effects. Entries are bounded and removed
 * automatically when their HTTP session is invalidated/expired.
 *
 * <p>At capacity the oldest registered session is <em>terminated</em> as its mapping is dropped
 * (rather than leaving an active session without a back-channel logout mapping), so no live
 * sid-only session silently escapes logout.
 */
final class PSSsoOidcSessionRegistry {

  private static final Logger log = LogManager.getLogger(PSSsoOidcSessionRegistry.class);

  static final int MAX_ENTRIES = 10_000;

  private static final AtomicLong IDS = new AtomicLong();
  private static final Map<Long, Entry> ENTRIES = new LinkedHashMap<>();

  /**
   * Sessions terminated by a back-channel logout, so an in-flight OIDC callback that started on
   * the same HTTP session aborts before creating a replacement session or MFA transaction
   * (#9192 Codex P1). Bounded; entries are only consulted during a callback.
   */
  private static final java.util.Set<HttpSession> LOGGED_OUT_SESSIONS =
      new java.util.LinkedHashSet<>();

  /**
   * Retain revocations for the full pending-login state lifetime ({@link
   * IPSSsoOidcLoginService#STATE_TTL_MILLIS}, 10 minutes) plus a buffer, so a delayed callback
   * from a handshake started before the logout is still recognized as revoked (#9192 Codex P1).
   */
  private static final long REVOCATION_TTL_MILLIS =
      IPSSsoOidcLoginService.STATE_TTL_MILLIS + 5L * 60_000L;

  private static final int MAX_REVOCATIONS = 10_000;

  /**
   * Verified back-channel logout identities. An in-flight OIDC sign-in that started before one of
   * these was recorded and matches its provider + {@code sub}/{@code sid} must abort even if it
   * had not registered its HTTP session yet (#9192 Codex P1). Guarded by {@code ENTRIES}.
   */
  private record Revocation(
      String providerId, String subject, String sessionId, long recordedAt) {}

  private static final List<Revocation> REVOCATIONS = new ArrayList<>();

  private PSSsoOidcSessionRegistry() {}

  private record Entry(
      long id,
      String providerId,
      String subject,
      String sessionId,
      String userName,
      HttpSession session) {}

  /** One registered OIDC session matching a verified logout token. */
  record Match(String userName, HttpSession session) {}

  /** Cancels one pending MFA login transaction bound to a session being terminated. */
  @FunctionalInterface
  interface PendingMfaCanceller {
    void cancel(String txId);
  }

  /** Test-only seam for pending MFA cancellation (production resolves the MFA service). */
  private static volatile PendingMfaCanceller testPendingMfaCanceller;

  static void setPendingMfaCanceller(PendingMfaCanceller canceller) {
    testPendingMfaCanceller = canceller;
  }

  /**
   * Cancel a session's pending MFA login transaction before the session is terminated, so the
   * browser cannot complete MFA from its retained auth-transaction cookie and re-establish an
   * authenticated session after logout (#9192 Codex P1). Returns {@code true} when there was no
   * pending transaction, the session was already invalidated, or cancellation succeeded; {@code
   * false} only when a pending transaction exists and cancellation failed (retryable).
   */
  static boolean cancelPendingMfa(HttpSession session, PendingMfaCanceller canceller) {
    if (session == null) {
      return true;
    }
    Object pending;
    try {
      pending = session.getAttribute(PSSecurityFilter.ATTR_PENDING_MFA_TX);
    } catch (RuntimeException e) {
      // Session invalidated between lookup and termination: no MFA completion remains bound.
      return true;
    }
    if (!(pending instanceof PSSecurityFilter.PendingMfaContext ctx)
        || StringUtils.isBlank(ctx.txId())) {
      return true;
    }
    try {
      PendingMfaCanceller effective = canceller != null ? canceller : testPendingMfaCanceller;
      if (effective != null) {
        effective.cancel(ctx.txId());
      } else {
        PSAuthServiceLocator.getMfaService().cancelTransaction(ctx.txId());
      }
      return true;
    } catch (RuntimeException e) {
      log.error("OIDC logout: could not cancel pending MFA transaction for a session", e);
      return false;
    }
  }

  /** Binding listener that removes the registry entry when its HTTP session ends. */
  private static final class Registration implements HttpSessionBindingListener {
    private final long id;

    private Registration(long id) {
      this.id = id;
    }

    @Override
    public void valueBound(HttpSessionBindingEvent event) {
      // Registration is recorded by register(); nothing to do on bind.
    }

    @Override
    public void valueUnbound(HttpSessionBindingEvent event) {
      remove(id);
    }
  }

  /**
   * Record one OIDC-authenticated HTTP session. Replaces any previous registration for the same
   * session; bounds total entries to {@value #MAX_ENTRIES}. At capacity the oldest registered
   * session is terminated before its mapping is dropped, so no active session loses its
   * back-channel logout coverage (#9192 Codex P2).
   */
  static void register(
      HttpSession session,
      String providerId,
      String subject,
      String sessionId,
      String userName) {
    registerInternal(session, providerId, subject, sessionId, userName, null);
  }

  /**
   * Register an OIDC callback session unless a matching back-channel logout was recorded at or
   * after {@code callbackStartedAt} (#9192 Codex P1). The revocation check and entry insertion are
   * atomic with {@link #recordRevocationAndFindMatching} under the registry lock, so a logout that
   * arrives during a first token exchange still aborts that sign-in.
   *
   * @return {@code false} when a concurrent back-channel logout revokes this sign-in
   */
  static boolean registerUnlessRevoked(
      HttpSession session,
      String providerId,
      String subject,
      String sessionId,
      String userName,
      long callbackStartedAt) {
    return registerInternal(
        session, providerId, subject, sessionId, userName, callbackStartedAt);
  }

  private static boolean registerInternal(
      HttpSession session,
      String providerId,
      String subject,
      String sessionId,
      String userName,
      Long callbackStartedAt) {
    if (session == null || StringUtils.isBlank(providerId)) {
      return true;
    }
    List<Entry> evicted = new ArrayList<>();
    // Serialize registration for the same session across the map update and listener binding so
    // concurrent callbacks cannot install bindings in reverse order and let a stale listener drop
    // the newest entry (#9192 Codex P2). Lock order is always session -> ENTRIES.
    synchronized (session) {
      long id = IDS.incrementAndGet();
      synchronized (ENTRIES) {
        if (callbackStartedAt != null) {
          pruneRevocationsLocked(System.currentTimeMillis());
          if (isRevokedLocked(providerId, subject, sessionId, callbackStartedAt)) {
            return false;
          }
        }
        removeLocked(session, false);
        while (ENTRIES.size() >= MAX_ENTRIES) {
          Iterator<Map.Entry<Long, Entry>> it = ENTRIES.entrySet().iterator();
          if (!it.hasNext()) {
            break;
          }
          evicted.add(it.next().getValue());
          it.remove();
        }
        ENTRIES.put(
            id,
            new Entry(
                id,
                providerId.trim(),
                StringUtils.trimToNull(subject),
                StringUtils.trimToNull(sessionId),
                StringUtils.trimToNull(userName),
                session));
      }
      try {
        session.setAttribute(PSSsoAuthServlet.ATTR_OIDC_LOGOUT_REGISTRATION, new Registration(id));
      } catch (RuntimeException ignored) {
        // Session unavailable; invalidation will leave a bounded stale entry.
      }
    }
    for (Entry entry : evicted) {
      terminateEvicted(entry);
    }
    return true;
  }

  /**
   * Atomically record a verified back-channel logout identity and return the currently matching
   * registered sessions. A logout for an in-flight, not-yet-registered sign-in still records a
   * revocation that {@link #registerUnlessRevoked} observes.
   */
  static List<Match> recordRevocationAndFindMatching(
      String providerId, String subject, String sessionId) {
    String provider = StringUtils.trimToNull(providerId);
    String sub = StringUtils.trimToNull(subject);
    String sid = StringUtils.trimToNull(sessionId);
    if (provider == null || (sub == null && sid == null)) {
      return new ArrayList<>();
    }
    synchronized (ENTRIES) {
      long now = System.currentTimeMillis();
      pruneRevocationsLocked(now);
      if (REVOCATIONS.size() >= MAX_REVOCATIONS) {
        REVOCATIONS.remove(0);
      }
      REVOCATIONS.add(new Revocation(provider, sub, sid, now));
      return findMatchingLocked(provider, sub, sid);
    }
  }

  private static void pruneRevocationsLocked(long now) {
    REVOCATIONS.removeIf(r -> r.recordedAt() + REVOCATION_TTL_MILLIS <= now);
  }

  private static boolean isRevokedLocked(
      String providerId, String subject, String sessionId, long callbackStartedAt) {
    String provider = StringUtils.trimToNull(providerId);
    String sub = StringUtils.trimToNull(subject);
    String sid = StringUtils.trimToNull(sessionId);
    for (Revocation revocation : REVOCATIONS) {
      if (revocation.recordedAt() < callbackStartedAt) {
        continue;
      }
      if (!java.util.Objects.equals(revocation.providerId(), provider)) {
        continue;
      }
      // Same predicate as session matching: every criterion the logout supplied must match.
      if (revocation.subject() != null && !revocation.subject().equals(sub)) {
        continue;
      }
      if (revocation.sessionId() != null && !revocation.sessionId().equals(sid)) {
        continue;
      }
      return true;
    }
    return false;
  }

  /**
   * Terminate a session whose registry mapping was dropped at capacity so it cannot remain
   * authenticated without back-channel logout coverage. Best effort; failures are logged.
   */
  private static void terminateEvicted(Entry evicted) {
    HttpSession victim = evicted == null ? null : evicted.session();
    if (victim == null) {
      return;
    }
    log.warn(
        "OIDC session registry at capacity; terminating oldest registered session for user {}",
        evicted.userName());
    // Serialize with an in-flight callback finalizing this session (same monitor contract as
    // PSSsoAuthServlet.terminateBackChannelSession, #9192 Codex P1).
    synchronized (victim) {
      if (!cancelPendingMfa(victim, null)) {
        log.error(
            "Evicted OIDC session had a pending MFA transaction that could not be cancelled;"
                + " invalidating the session anyway");
      }
      try {
        Object sessionId = victim.getAttribute(IPSHtmlParameters.SYS_SESSIONID);
        if (sessionId instanceof String sid && StringUtils.isNotBlank(sid)) {
          PSUserSession rxSession = PSUserSessionManager.getUserSession(sid);
          if (rxSession != null) {
            PSUserSessionManager.releaseUserSession(rxSession);
          }
        }
      } catch (RuntimeException e) {
        log.debug("Evicted OIDC session release skipped: {}", e.getMessage());
      }
      try {
        victim.removeAttribute(PSSsoAuthServlet.ATTR_OIDC_LOGOUT_REGISTRATION);
      } catch (RuntimeException ignored) {
        // Already invalid.
      }
      markLoggedOut(victim);
      try {
        victim.invalidate();
      } catch (IllegalStateException ignored) {
        // Already invalidated.
      } catch (RuntimeException e) {
        log.debug("Evicted OIDC session invalidation skipped: {}", e.getMessage());
      }
    }
  }

  /**
   * Sessions matching a verified OIDC logout token. Requires the provider id and at least one of
   * {@code sub}/{@code sid}; every supplied criterion must match (when both are present the
   * session must match both).
   */
  static List<Match> findMatching(String providerId, String subject, String sessionId) {
    String provider = StringUtils.trimToNull(providerId);
    String subjectCriterion = StringUtils.trimToNull(subject);
    String sessionCriterion = StringUtils.trimToNull(sessionId);
    synchronized (ENTRIES) {
      return findMatchingLocked(provider, subjectCriterion, sessionCriterion);
    }
  }

  private static List<Match> findMatchingLocked(
      String provider, String subjectCriterion, String sessionCriterion) {
    List<Match> matches = new ArrayList<>();
    if (provider == null || (subjectCriterion == null && sessionCriterion == null)) {
      return matches;
    }
    for (Entry entry : ENTRIES.values()) {
      if (!provider.equals(entry.providerId())) {
        continue;
      }
      if (subjectCriterion != null && !subjectCriterion.equals(entry.subject())) {
        continue;
      }
      if (sessionCriterion != null && !sessionCriterion.equals(entry.sessionId())) {
        continue;
      }
      if (entry.session() != null) {
        matches.add(new Match(entry.userName(), entry.session()));
      }
    }
    return matches;
  }

  /**
   * Record that a registered session has been terminated by a back-channel logout so a concurrent
   * OIDC callback on that same session cannot finalize a replacement session afterwards.
   */
  static void markLoggedOut(HttpSession session) {
    if (session == null) {
      return;
    }
    synchronized (LOGGED_OUT_SESSIONS) {
      LOGGED_OUT_SESSIONS.add(session);
      while (LOGGED_OUT_SESSIONS.size() > MAX_ENTRIES) {
        Iterator<HttpSession> it = LOGGED_OUT_SESSIONS.iterator();
        if (!it.hasNext()) {
          break;
        }
        it.next();
        it.remove();
      }
    }
  }

  /** True when a back-channel logout terminated this exact HTTP session. */
  static boolean wasLoggedOut(HttpSession session) {
    if (session == null) {
      return true;
    }
    synchronized (LOGGED_OUT_SESSIONS) {
      return LOGGED_OUT_SESSIONS.contains(session);
    }
  }

  /** Remove the registration belonging to one session (used after direct invalidation). */
  static void removeSession(HttpSession session) {
    if (session == null) {
      return;
    }
    synchronized (ENTRIES) {
      removeLocked(session, true);
    }
  }

  private static void remove(long id) {
    synchronized (ENTRIES) {
      ENTRIES.remove(id);
    }
  }

  private static void removeLocked(HttpSession session, boolean notify) {
    Iterator<Map.Entry<Long, Entry>> it = ENTRIES.entrySet().iterator();
    while (it.hasNext()) {
      Map.Entry<Long, Entry> mapEntry = it.next();
      if (mapEntry.getValue().session() == session) {
        it.remove();
      }
    }
    if (notify) {
      try {
        session.removeAttribute(PSSsoAuthServlet.ATTR_OIDC_LOGOUT_REGISTRATION);
      } catch (RuntimeException ignored) {
        // Session already invalid.
      }
    }
  }

  /** Test-only reset. */
  static void clear() {
    synchronized (ENTRIES) {
      ENTRIES.clear();
      REVOCATIONS.clear();
    }
    synchronized (LOGGED_OUT_SESSIONS) {
      LOGGED_OUT_SESSIONS.clear();
    }
    testPendingMfaCanceller = null;
  }
}
