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
import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.services.auth.sso.impl.PSInMemorySsoStateStore;
import com.percussion.system.utils.IPSHtmlParameters;
import jakarta.servlet.http.HttpSession;
import jakarta.servlet.http.HttpSessionBindingEvent;
import jakarta.servlet.http.HttpSessionBindingListener;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/**
 * OIDC session registry for OpenID Connect Back-Channel Logout (#9192, parent #8977 Track A;
 * shared-store migration #9534).
 *
 * <p>Maps active CMS HTTP sessions authenticated through OIDC to their provider, {@code sub},
 * {@code sid}, and CMS user name so an IdP-verified {@code logout_token} can terminate matching
 * sessions. Only {@link PSSsoAuthServlet} consults this registry after {@code
 * verifyOidcBackChannelLogout} validated the signed token — an invalid or replayed token never
 * performs a registry lookup and has no session side effects. Entries are bounded and removed
 * automatically when their HTTP session is invalidated/expired.
 *
 * <p>HA shape (#9534): the {@code HttpSession} objects themselves can only live on their owning
 * node, so the local map remains the node-local index of live session handles. The cross-node
 * state — registration metadata (provider/subject-hash/sid-hash/user) and revocation tombstones —
 * lives in the shared {@link IPSSsoStateStore} (database-backed in production): a logout on node
 * B writes a tombstone that {@link #registerUnlessRevoked} on node A enforces for in-flight
 * sign-ins (including after A's restart), and B resolves CMS users for sessions registered on A
 * from the shared rows to bump {@code SESSION_VERSION}. Store calls are best-effort wrappers
 * around the always-available local state: if the shared store is unreachable the local registry
 * still enforces same-node logout, and the {@code SESSION_VERSION} bump (same database) remains
 * the cross-node backstop for already-established sessions.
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
   * The same bound now lives on the shared store ({@link
   * IPSSsoStateStore#SESSION_REVOCATION_TTL_MILLIS}) for cross-node tombstones (#9534).
   */
  private static final long REVOCATION_TTL_MILLIS = IPSSsoStateStore.SESSION_REVOCATION_TTL_MILLIS;

  private static final int MAX_REVOCATIONS = IPSSsoStateStore.MAX_SESSION_REVOCATIONS;

  /**
   * Verified back-channel logout identities. An in-flight OIDC sign-in that started before one of
   * these was recorded and matches its provider + {@code sub}/{@code sid} must abort even if it
   * had not registered its HTTP session yet (#9192 Codex P1). Guarded by {@code ENTRIES}.
   */
  private record Revocation(
      String providerId, String subject, String sessionId, long recordedAt) {}

  private static final List<Revocation> REVOCATIONS = new ArrayList<>();

  private PSSsoOidcSessionRegistry() {}

  /** Process-wide in-memory fallback when no shared-store bean is resolvable (tests/single-node). */
  private static final IPSSsoStateStore FALLBACK_STORE = new PSInMemorySsoStateStore();

  /** Test-only store override (models one shared store behind several simulated nodes). */
  private static volatile IPSSsoStateStore testStoreOverride;

  /** Lazily resolved production store bean; retried until the Spring context can provide it. */
  private static volatile IPSSsoStateStore resolvedStore;

  /**
   * The shared store backing cross-node registrations/revocations: test override, else the
   * {@code sys_ssoStateStore} bean, else the process-wide in-memory fallback (which preserves
   * the legacy JVM-local semantics exactly for single-node/test deployments).
   */
  static IPSSsoStateStore stateStore() {
    IPSSsoStateStore override = testStoreOverride;
    if (override != null) {
      return override;
    }
    IPSSsoStateStore resolved = resolvedStore;
    if (resolved != null) {
      return resolved;
    }
    try {
      IPSSsoStateStore bean = PSAuthServiceLocator.getSsoStateStore();
      if (bean != null) {
        resolvedStore = bean;
        return bean;
      }
    } catch (RuntimeException ignored) {
      // No Spring context (isolated unit tests): in-memory fallback below.
    }
    return FALLBACK_STORE;
  }

  /** Package-visible test seam: inject the shared store (two simulated nodes share one instance). */
  static void setStateStoreForTest(IPSSsoStateStore store) {
    testStoreOverride = store;
  }

  private record Entry(
      long id,
      String registrationId,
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
    // Fast abort on a cross-node tombstone already visible before mutating local state; the
    // authoritative check is the post-insert re-check below (see there).
    if (callbackStartedAt != null
        && storeIsRevoked(providerId, subject, sessionId, userName, callbackStartedAt)) {
      return false;
    }
    List<Entry> evicted = new ArrayList<>();
    List<Entry> replaced = new ArrayList<>();
    // Serialize registration for the same session across the map update and listener binding so
    // concurrent callbacks cannot install bindings in reverse order and let a stale listener drop
    // the newest entry (#9192 Codex P2). Lock order is always session -> ENTRIES.
    synchronized (session) {
      long id = IDS.incrementAndGet();
      String registrationId = UUID.randomUUID().toString();
      Entry newEntry =
          new Entry(
              id,
              registrationId,
              providerId.trim(),
              StringUtils.trimToNull(subject),
              StringUtils.trimToNull(sessionId),
              StringUtils.trimToNull(userName),
              session);
      synchronized (ENTRIES) {
        if (callbackStartedAt != null) {
          pruneRevocationsLocked(System.currentTimeMillis());
          if (isRevokedLocked(providerId, subject, sessionId, callbackStartedAt)) {
            return false;
          }
        }
        replaced.addAll(removeLocked(session, false));
        while (ENTRIES.size() >= MAX_ENTRIES) {
          Iterator<Map.Entry<Long, Entry>> it = ENTRIES.entrySet().iterator();
          if (!it.hasNext()) {
            break;
          }
          evicted.add(it.next().getValue());
          it.remove();
        }
        ENTRIES.put(id, newEntry);
      }
      try {
        session.setAttribute(PSSsoAuthServlet.ATTR_OIDC_LOGOUT_REGISTRATION, new Registration(id));
      } catch (RuntimeException ignored) {
        // Session unavailable; invalidation will leave a bounded stale entry.
      }
      // Shared registration row, written outside the ENTRIES lock (still under the session
      // monitor that serializes competing registrations for this session). Writing the row
      // before the tombstone re-check is what closes the cross-node race: a revoking node
      // writes its tombstone before it queries registrations, so either it sees this row (and
      // bumps SESSION_VERSION for the user) or its tombstone predates the re-check (and this
      // registration aborts). See #9534.
      for (Entry replacedEntry : replaced) {
        storeRemoveRegistration(replacedEntry.registrationId());
      }
      storeRecordRegistration(newEntry);
      if (callbackStartedAt != null
          && storeIsRevoked(providerId, subject, sessionId, userName, callbackStartedAt)) {
        synchronized (ENTRIES) {
          ENTRIES.remove(newEntry.id());
        }
        storeRemoveRegistration(registrationId);
        try {
          session.removeAttribute(PSSsoAuthServlet.ATTR_OIDC_LOGOUT_REGISTRATION);
        } catch (RuntimeException ignored) {
          // Session already invalid.
        }
        return false;
      }
    }
    for (Entry entry : evicted) {
      storeRemoveRegistration(entry.registrationId());
      terminateEvicted(entry);
    }
    return true;
  }

  /** Best-effort shared registration write; local registration already succeeded. */
  private static void storeRecordRegistration(Entry entry) {
    try {
      long now = System.currentTimeMillis();
      stateStore()
          .recordSessionRegistration(
              entry.registrationId(),
              IPSSsoStateStore.SessionProtocol.OIDC,
              entry.providerId(),
              entry.subject(),
              entry.sessionId(),
              entry.userName(),
              now,
              now + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS);
    } catch (RuntimeException e) {
      log.debug("OIDC session registration shared-store write skipped: {}", e.getMessage());
    }
  }

  /** Best-effort shared registration removal; unknown ids are no-ops in the store. */
  private static void storeRemoveRegistration(String registrationId) {
    if (StringUtils.isBlank(registrationId)) {
      return;
    }
    try {
      stateStore().removeSessionRegistration(registrationId);
    } catch (RuntimeException e) {
      log.debug("OIDC session registration shared-store removal skipped: {}", e.getMessage());
    }
  }

  /**
   * Cross-node tombstone check; {@code false} when the shared store cannot answer (the local
   * revocation list inside {@code ENTRIES} remains the same-node authority, and the {@code
   * SESSION_VERSION} bump shares the store's database so an outage there already fails the
   * logout retryably upstream). Checks both the provider/subject/session tombstone (#9534) and
   * the account-scoped tombstone recorded by an administrator force sign-out (#9657), so an
   * in-flight handshake for that account aborts even when it had no registration row yet.
   */
  private static boolean storeIsRevoked(
      String providerId, String subject, String sessionId, String userName, long callbackStartedAt) {
    try {
      IPSSsoStateStore store = stateStore();
      long now = System.currentTimeMillis();
      return store.isSessionRevoked(
              IPSSsoStateStore.SessionProtocol.OIDC,
              providerId,
              subject,
              sessionId,
              callbackStartedAt,
              now)
          || store.isAccountSessionRevoked(
              IPSSsoStateStore.SessionProtocol.OIDC, userName, callbackStartedAt, now);
    } catch (RuntimeException e) {
      log.debug("OIDC shared revocation check skipped: {}", e.getMessage());
      return false;
    }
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
    long now = System.currentTimeMillis();
    List<Match> matches;
    synchronized (ENTRIES) {
      pruneRevocationsLocked(now);
      if (REVOCATIONS.size() >= MAX_REVOCATIONS) {
        REVOCATIONS.remove(0);
      }
      REVOCATIONS.add(new Revocation(provider, sub, sid, now));
      matches = findMatchingLocked(provider, sub, sid);
    }
    // Cross-node tombstone (#9534): written after the local record so same-node matching above
    // stays atomic under ENTRIES, and before the caller resolves users from shared
    // registrations (the ordering the registration-side re-check relies on). Best-effort: the
    // caller's SESSION_VERSION bump shares this database, so a store outage already surfaces
    // there as a retryable failure with the logout token released for redelivery.
    try {
      stateStore()
          .recordSessionRevocation(
              IPSSsoStateStore.SessionProtocol.OIDC,
              provider,
              sub,
              sid,
              now,
              now + REVOCATION_TTL_MILLIS);
    } catch (RuntimeException e) {
      log.debug("OIDC revocation tombstone shared-store write skipped: {}", e.getMessage());
    }
    return matches;
  }

  /**
   * CMS user names for a verified logout identity across this node <em>and</em> the shared store
   * (#9534): sessions registered on other nodes (including sid-only logouts, whose user the
   * account-link lookup cannot resolve) contribute their recorded user so the caller can bump
   * {@code SESSION_VERSION} for them. Best-effort on the shared-store half.
   */
  static Set<String> findRegisteredUsers(String providerId, String subject, String sessionId) {
    Set<String> users = new LinkedHashSet<>();
    for (Match match : findMatching(providerId, subject, sessionId)) {
      if (StringUtils.isNotBlank(match.userName())) {
        users.add(match.userName().trim());
      }
    }
    try {
      for (IPSSsoStateStore.RegisteredSessionUser registered :
          stateStore()
              .findSessionRegistrations(
                  IPSSsoStateStore.SessionProtocol.OIDC, providerId, subject, sessionId)) {
        if (StringUtils.isNotBlank(registered.userName())) {
          users.add(registered.userName().trim());
        }
      }
    } catch (RuntimeException e) {
      log.debug("OIDC shared session-user lookup skipped: {}", e.getMessage());
    }
    return users;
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
   * Terminate every locally registered OIDC session belonging to one CMS user (#9657: the local
   * half of an administrator force sign-out). Entries are collected under the registry lock but
   * terminated outside it, because invalidation re-enters the registry through the binding
   * listener. Returns how many registered sessions were terminated; the shared-store
   * registrations are removed by session invalidation (binding listener) and, for sessions on
   * other nodes, by the caller's shared-store removal plus {@code SESSION_VERSION} bump.
   *
   * @param userName CMS user name (matched case-insensitively, as sign-in captures it verbatim)
   * @return number of local sessions terminated (0 for a blank user name)
   */
  static int terminateSessionsForUser(String userName) {
    String user = StringUtils.trimToNull(userName);
    if (user == null) {
      return 0;
    }
    List<Entry> targets = new ArrayList<>();
    synchronized (ENTRIES) {
      for (Entry entry : ENTRIES.values()) {
        if (user.equalsIgnoreCase(entry.userName())) {
          targets.add(entry);
        }
      }
    }
    for (Entry target : targets) {
      terminateEntry(target);
    }
    return targets.size();
  }

  /**
   * Terminate the locally registered OIDC session belonging to {@code userName} that matches one
   * opaque registration-id hash handle (#9951 single-session revocation): entries are matched by
   * owner (case-insensitively) and by the SHA-256 of their raw registration id starting with the
   * handle, collected under the registry lock, and terminated outside it (invalidation re-enters
   * the registry through the binding listener). Sibling sessions for the same user stay live.
   *
   * @param userName CMS user name the session must belong to (matched case-insensitively)
   * @param registrationIdHashPrefix normalized lower-case hex handle prefix
   * @return number of local sessions terminated (0 for a blank user or invalid handle)
   */
  static int terminateSessionByHandle(String userName, String registrationIdHashPrefix) {
    String user = StringUtils.trimToNull(userName);
    String handle = IPSSsoStateStore.normalizeRegistrationHandle(registrationIdHashPrefix);
    if (user == null || handle == null) {
      return 0;
    }
    List<Entry> targets = new ArrayList<>();
    synchronized (ENTRIES) {
      for (Entry entry : ENTRIES.values()) {
        if (user.equalsIgnoreCase(entry.userName())
            && PSSsoSessionTerminator.registrationHandleMatches(entry.registrationId(), handle)) {
          targets.add(entry);
        }
      }
    }
    for (Entry target : targets) {
      terminateEntry(target);
    }
    return targets.size();
  }

  /**
   * Terminate a session whose registry mapping was dropped at capacity so it cannot remain
   * authenticated without back-channel logout coverage. Best effort; failures are logged.
   */
  private static void terminateEvicted(Entry evicted) {
    if (evicted == null) {
      return;
    }
    log.warn(
        "OIDC session registry at capacity; terminating oldest registered session for user {}",
        evicted.userName());
    terminateEntry(evicted);
  }

  /**
   * Terminate one registered session: cancel any pending MFA transaction, release the RX user
   * session, detach the logout registration, mark the session logged out (so a concurrent
   * callback cannot finalize a replacement), and invalidate it. Best effort; failures are
   * logged. Shared by capacity eviction and admin force sign-out (#9657).
   */
  private static void terminateEntry(Entry entry) {
    HttpSession victim = entry == null ? null : entry.session();
    if (victim == null) {
      return;
    }
    // Serialize with an in-flight callback finalizing this session (same monitor contract as
    // PSSsoAuthServlet.terminateBackChannelSession, #9192 Codex P1).
    synchronized (victim) {
      if (!cancelPendingMfa(victim, null)) {
        log.error(
            "OIDC session being terminated had a pending MFA transaction that could not be"
                + " cancelled; invalidating the session anyway");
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
    List<Entry> removed;
    synchronized (ENTRIES) {
      removed = removeLocked(session, true);
    }
    for (Entry entry : removed) {
      storeRemoveRegistration(entry.registrationId());
    }
  }

  private static void remove(long id) {
    Entry removed;
    synchronized (ENTRIES) {
      removed = ENTRIES.remove(id);
    }
    if (removed != null) {
      storeRemoveRegistration(removed.registrationId());
    }
  }

  private static List<Entry> removeLocked(HttpSession session, boolean notify) {
    List<Entry> removed = new ArrayList<>();
    Iterator<Map.Entry<Long, Entry>> it = ENTRIES.entrySet().iterator();
    while (it.hasNext()) {
      Map.Entry<Long, Entry> mapEntry = it.next();
      if (mapEntry.getValue().session() == session) {
        removed.add(mapEntry.getValue());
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
    return removed;
  }

  /** Test-only: drop node-local state only; the shared store survives (models a node restart). */
  static void clearLocalStateForTest() {
    synchronized (ENTRIES) {
      ENTRIES.clear();
      REVOCATIONS.clear();
    }
    synchronized (LOGGED_OUT_SESSIONS) {
      LOGGED_OUT_SESSIONS.clear();
    }
    testPendingMfaCanceller = null;
  }

  /** Test-only reset: node-local state plus the fallback/test shared store, so tests stay isolated. */
  static void clear() {
    clearLocalStateForTest();
    IPSSsoStateStore active = stateStore();
    testStoreOverride = null;
    if (active instanceof PSInMemorySsoStateStore inMemory) {
      inMemory.clear();
    }
  }
}
