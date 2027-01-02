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
 * SAML Single Logout session registry (#9078, parent #8977 Track A; shared-store migration
 * #9534).
 *
 * <p>Maps active CMS HTTP sessions authenticated through SAML to their provider, NameID
 * subject, and SessionIndex so an <em>IdP-verified</em> LogoutRequest can terminate all
 * matching sessions (cross-session SLO). Only {@link PSSsoSamlAuthServlet} consults this
 * registry after {@code verifySamlLogoutRequest} validated the IdP signature — an unsigned
 * or unverifiable LogoutRequest never performs a registry lookup. Entries are bounded and
 * removed automatically when their HTTP session is invalidated/expired.
 *
 * <p>HA shape (#9534): the {@code HttpSession} objects can only live on their owning node, so
 * the local map remains the node-local index. Registration metadata (provider/NameID-hash/
 * SessionIndex-hash/user) and revocation tombstones live in the shared {@link
 * IPSSsoStateStore} (database-backed in production): a verified LogoutRequest on node B writes
 * a tombstone enforced at sign-in completion on node A (including after A's restart) and
 * resolves CMS users for sessions registered on A from the shared rows so the caller can bump
 * {@code SESSION_VERSION}. Store calls are best-effort wrappers around the local state.
 */
final class PSSsoSamlSessionRegistry {

  private static final Logger log = LogManager.getLogger(PSSsoSamlSessionRegistry.class);

  private static final int MAX_ENTRIES = IPSSsoStateStore.MAX_SESSION_REGISTRATIONS;

  private static final AtomicLong IDS = new AtomicLong();
  private static final Map<Long, Entry> ENTRIES = new LinkedHashMap<>();

  private PSSsoSamlSessionRegistry() {}

  /** Process-wide in-memory fallback when no shared-store bean is resolvable (tests/single-node). */
  private static final IPSSsoStateStore FALLBACK_STORE = new PSInMemorySsoStateStore();

  /** Test-only store override (models one shared store behind several simulated nodes). */
  private static volatile IPSSsoStateStore testStoreOverride;

  /** Lazily resolved production store bean; retried until the Spring context can provide it. */
  private static volatile IPSSsoStateStore resolvedStore;

  /**
   * The shared store backing cross-node registrations/revocations: test override, else the
   * {@code sys_ssoStateStore} bean, else the process-wide in-memory fallback (legacy JVM-local
   * semantics for single-node/test deployments).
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
      String sessionIndex,
      String userName,
      HttpSession session) {}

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
   * Record one SAML-authenticated HTTP session. Replaces any previous registration for the
   * same session; bounds total entries to {@value #MAX_ENTRIES}. Legacy unconditional path:
   * no revocation check, no CMS user captured.
   */
  static void register(
      HttpSession session, String providerId, String subject, String sessionIndex) {
    registerInternal(session, providerId, subject, sessionIndex, null, null);
  }

  /**
   * Record one SAML-authenticated HTTP session unless a shared revocation tombstone (recorded
   * on any node, #9534) revokes a sign-in started at {@code signInStartedAt}. The registration
   * row is written before the tombstone re-check so the cross-node race closes the same way as
   * the OIDC registry (a revoking node writes its tombstone before querying registrations).
   *
   * @return {@code false} when a tombstone revokes this sign-in (nothing stays registered)
   */
  static boolean registerUnlessRevoked(
      HttpSession session,
      String providerId,
      String subject,
      String sessionIndex,
      String userName,
      long signInStartedAt) {
    return registerInternal(
        session, providerId, subject, sessionIndex, userName, signInStartedAt);
  }

  private static boolean registerInternal(
      HttpSession session,
      String providerId,
      String subject,
      String sessionIndex,
      String userName,
      Long signInStartedAt) {
    if (session == null || StringUtils.isBlank(providerId)) {
      return true;
    }
    if (signInStartedAt != null
        && storeIsRevoked(providerId, subject, sessionIndex, userName, signInStartedAt)) {
      return false;
    }
    long id = IDS.incrementAndGet();
    String registrationId = UUID.randomUUID().toString();
    Entry newEntry =
        new Entry(
            id,
            registrationId,
            providerId.trim(),
            StringUtils.trimToNull(subject),
            StringUtils.trimToNull(sessionIndex),
            StringUtils.trimToNull(userName),
            session);
    List<Entry> replaced;
    List<Entry> evicted = new ArrayList<>();
    synchronized (ENTRIES) {
      replaced = removeLocked(session, false);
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
      session.setAttribute(PSSsoSamlAuthServlet.ATTR_LOGOUT_REGISTRATION, new Registration(id));
    } catch (RuntimeException ignored) {
      // Session unavailable; invalidation will leave a bounded stale entry.
    }
    for (Entry replacedEntry : replaced) {
      storeRemoveRegistration(replacedEntry.registrationId());
    }
    for (Entry evictedEntry : evicted) {
      storeRemoveRegistration(evictedEntry.registrationId());
    }
    storeRecordRegistration(newEntry);
    if (signInStartedAt != null
        && storeIsRevoked(providerId, subject, sessionIndex, userName, signInStartedAt)) {
      synchronized (ENTRIES) {
        ENTRIES.remove(newEntry.id());
      }
      storeRemoveRegistration(registrationId);
      try {
        session.removeAttribute(PSSsoSamlAuthServlet.ATTR_LOGOUT_REGISTRATION);
      } catch (RuntimeException ignored) {
        // Session already invalid.
      }
      return false;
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
              IPSSsoStateStore.SessionProtocol.SAML,
              entry.providerId(),
              entry.subject(),
              entry.sessionIndex(),
              entry.userName(),
              now,
              now + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS);
    } catch (RuntimeException e) {
      log.debug("SAML session registration shared-store write skipped: {}", e.getMessage());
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
      log.debug("SAML session registration shared-store removal skipped: {}", e.getMessage());
    }
  }

  /**
   * Cross-node tombstone check; {@code false} when the shared store cannot answer. Checks both
   * the provider/subject/session-index tombstone (#9534) and the account-scoped tombstone
   * recorded by an administrator force sign-out (#9657).
   */
  private static boolean storeIsRevoked(
      String providerId, String subject, String sessionIndex, String userName, long signInStartedAt) {
    try {
      IPSSsoStateStore store = stateStore();
      long now = System.currentTimeMillis();
      return store.isSessionRevoked(
              IPSSsoStateStore.SessionProtocol.SAML,
              providerId,
              subject,
              sessionIndex,
              signInStartedAt,
              now)
          || store.isAccountSessionRevoked(
              IPSSsoStateStore.SessionProtocol.SAML, userName, signInStartedAt, now);
    } catch (RuntimeException e) {
      log.debug("SAML shared revocation check skipped: {}", e.getMessage());
      return false;
    }
  }

  /**
   * Record a cross-node revocation tombstone for a verified IdP logout identity (#9534),
   * written before the caller terminates local sessions and resolves users from shared
   * registrations. Best-effort: local termination and the {@code SESSION_VERSION} bump do not
   * depend on this write succeeding.
   */
  static void recordRevocation(String providerId, String nameId, String sessionIndex) {
    String provider = StringUtils.trimToNull(providerId);
    String subject = StringUtils.trimToNull(nameId);
    String index = StringUtils.trimToNull(sessionIndex);
    if (provider == null || (subject == null && index == null)) {
      return;
    }
    try {
      long now = System.currentTimeMillis();
      stateStore()
          .recordSessionRevocation(
              IPSSsoStateStore.SessionProtocol.SAML,
              provider,
              subject,
              index,
              now,
              now + IPSSsoStateStore.SESSION_REVOCATION_TTL_MILLIS);
    } catch (RuntimeException e) {
      log.debug("SAML revocation tombstone shared-store write skipped: {}", e.getMessage());
    }
  }

  /**
   * CMS user names for a verified logout identity across this node <em>and</em> the shared
   * store (#9534), so the caller can bump {@code SESSION_VERSION} for sessions registered on
   * other nodes. Best-effort on the shared-store half.
   */
  static Set<String> findRegisteredUsers(
      String providerId, String nameId, String sessionIndex) {
    Set<String> users = new LinkedHashSet<>();
    String provider = StringUtils.trimToNull(providerId);
    String subject = StringUtils.trimToNull(nameId);
    String index = StringUtils.trimToNull(sessionIndex);
    if (provider == null || (subject == null && index == null)) {
      return users;
    }
    synchronized (ENTRIES) {
      for (Entry entry : ENTRIES.values()) {
        if (!provider.equals(entry.providerId())) {
          continue;
        }
        if (subject != null && !subject.equals(entry.subject())) {
          continue;
        }
        if (index != null && !index.equals(entry.sessionIndex())) {
          continue;
        }
        if (StringUtils.isNotBlank(entry.userName())) {
          users.add(entry.userName().trim());
        }
      }
    }
    try {
      for (IPSSsoStateStore.RegisteredSessionUser registered :
          stateStore()
              .findSessionRegistrations(
                  IPSSsoStateStore.SessionProtocol.SAML, providerId, nameId, sessionIndex)) {
        if (StringUtils.isNotBlank(registered.userName())) {
          users.add(registered.userName().trim());
        }
      }
    } catch (RuntimeException e) {
      log.debug("SAML shared session-user lookup skipped: {}", e.getMessage());
    }
    return users;
  }

  /**
   * Sessions matching a verified IdP logout identity. Requires the provider id and at least
   * one of NameID/SessionIndex; every supplied criterion must match.
   */
  static List<HttpSession> findMatching(String providerId, String nameId, String sessionIndex) {
    List<HttpSession> matches = new ArrayList<>();
    String provider = StringUtils.trimToNull(providerId);
    String subject = StringUtils.trimToNull(nameId);
    String index = StringUtils.trimToNull(sessionIndex);
    if (provider == null || (subject == null && index == null)) {
      return matches;
    }
    synchronized (ENTRIES) {
      for (Entry entry : ENTRIES.values()) {
        if (!provider.equals(entry.providerId())) {
          continue;
        }
        if (subject != null && !subject.equals(entry.subject())) {
          continue;
        }
        if (index != null && !index.equals(entry.sessionIndex())) {
          continue;
        }
        if (entry.session() != null) {
          matches.add(entry.session());
        }
      }
    }
    return matches;
  }

  /**
   * Terminate every locally registered SAML session belonging to one CMS user (#9657: the local
   * half of an administrator force sign-out), mirroring the cross-session termination in {@code
   * PSSsoSamlAuthServlet.terminateVerifiedSessions}: drop the registry entry and shared
   * registration row, release the RX user session, then invalidate the HTTP session. Entries
   * are collected under the registry lock but terminated outside it, because invalidation
   * re-enters the registry through the binding listener. Legacy registrations without a
   * captured CMS user cannot be matched here; the caller's {@code SESSION_VERSION} bump ends
   * those sessions on their next request.
   *
   * @param userName CMS user name (matched case-insensitively, as sign-in captures it verbatim)
   * @return number of local sessions terminated (0 for a blank user name)
   */
  static int terminateSessionsForUser(String userName) {
    String user = StringUtils.trimToNull(userName);
    if (user == null) {
      return 0;
    }
    List<HttpSession> targets = new ArrayList<>();
    synchronized (ENTRIES) {
      for (Entry entry : ENTRIES.values()) {
        if (user.equalsIgnoreCase(entry.userName())) {
          targets.add(entry.session());
        }
      }
    }
    int terminated = 0;
    for (HttpSession target : targets) {
      if (terminateLocalSession(target)) {
        terminated++;
      }
    }
    return terminated;
  }

  /**
   * Terminate the locally registered SAML session belonging to {@code userName} that matches one
   * opaque registration-id hash handle (#9951 single-session revocation): entries are matched by
   * owner (case-insensitively) and by the SHA-256 of their raw registration id starting with the
   * handle, collected under the registry lock, and terminated outside it. Sibling sessions for
   * the same user stay live; legacy registrations without a captured CMS user cannot be matched.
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
    List<HttpSession> targets = new ArrayList<>();
    synchronized (ENTRIES) {
      for (Entry entry : ENTRIES.values()) {
        if (user.equalsIgnoreCase(entry.userName())
            && PSSsoSessionTerminator.registrationHandleMatches(entry.registrationId(), handle)) {
          targets.add(entry.session());
        }
      }
    }
    int terminated = 0;
    for (HttpSession target : targets) {
      if (terminateLocalSession(target)) {
        terminated++;
      }
    }
    return terminated;
  }

  /**
   * Terminate one local SAML session: drop the registry entry and shared registration row,
   * release the RX user session, then invalidate the HTTP session. Best effort; failures are
   * logged. Returns {@code true} when a live HTTP session handle was invalidated.
   */
  private static boolean terminateLocalSession(HttpSession target) {
    if (target == null) {
      return false;
    }
    removeSession(target);
    try {
      Object sessionId = target.getAttribute(IPSHtmlParameters.SYS_SESSIONID);
      if (sessionId instanceof String sid && StringUtils.isNotBlank(sid)) {
        PSUserSession rxSession = PSUserSessionManager.getUserSession(sid);
        if (rxSession != null) {
          PSUserSessionManager.releaseUserSession(rxSession);
        }
      }
    } catch (RuntimeException e) {
      log.debug("SAML force sign-out session release skipped: {}", e.getMessage());
    }
    try {
      target.invalidate();
    } catch (IllegalStateException ignored) {
      // Already invalidated.
    } catch (RuntimeException e) {
      log.debug("SAML force sign-out session invalidation skipped: {}", e.getMessage());
    }
    return true;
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
        session.removeAttribute(PSSsoSamlAuthServlet.ATTR_LOGOUT_REGISTRATION);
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
    }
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
