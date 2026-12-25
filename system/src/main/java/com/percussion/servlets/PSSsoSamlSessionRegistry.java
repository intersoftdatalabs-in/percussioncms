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

/**
 * In-memory SAML Single Logout session registry (#9078, parent #8977 Track A).
 *
 * <p>Maps active CMS HTTP sessions authenticated through SAML to their provider, NameID
 * subject, and SessionIndex so an <em>IdP-verified</em> LogoutRequest can terminate all
 * matching sessions (cross-session SLO). Only {@link PSSsoSamlAuthServlet} consults this
 * registry after {@code verifySamlLogoutRequest} validated the IdP signature — an unsigned
 * or unverifiable LogoutRequest never performs a registry lookup. Entries are bounded and
 * removed automatically when their HTTP session is invalidated/expired.
 */
final class PSSsoSamlSessionRegistry {

  private static final int MAX_ENTRIES = 10_000;

  private static final AtomicLong IDS = new AtomicLong();
  private static final Map<Long, Entry> ENTRIES = new LinkedHashMap<>();

  private PSSsoSamlSessionRegistry() {}

  private record Entry(
      long id,
      String providerId,
      String subject,
      String sessionIndex,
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
   * same session; bounds total entries to {@value #MAX_ENTRIES}.
   */
  static void register(
      HttpSession session, String providerId, String subject, String sessionIndex) {
    if (session == null || StringUtils.isBlank(providerId)) {
      return;
    }
    long id = IDS.incrementAndGet();
    synchronized (ENTRIES) {
      removeLocked(session, false);
      while (ENTRIES.size() >= MAX_ENTRIES) {
        Iterator<Long> it = ENTRIES.keySet().iterator();
        if (!it.hasNext()) {
          break;
        }
        it.next();
        it.remove();
      }
      ENTRIES.put(
          id,
          new Entry(
              id,
              providerId.trim(),
              StringUtils.trimToNull(subject),
              StringUtils.trimToNull(sessionIndex),
              session));
    }
    try {
      session.setAttribute(PSSsoSamlAuthServlet.ATTR_LOGOUT_REGISTRATION, new Registration(id));
    } catch (RuntimeException ignored) {
      // Session unavailable; invalidation will leave a bounded stale entry.
    }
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
        session.removeAttribute(PSSsoSamlAuthServlet.ATTR_LOGOUT_REGISTRATION);
      } catch (RuntimeException ignored) {
        // Session already invalid.
      }
    }
  }

  /** Test-only reset. */
  static void clear() {
    synchronized (ENTRIES) {
      ENTRIES.clear();
    }
  }
}
