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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;

/**
 * OIDC back-channel logout session registry contract (#9192): bounded entries never silently drop
 * an active session's logout mapping — the oldest session is terminated before its entry is
 * evicted.
 */
@Tag("UnitTest")
class PSSsoOidcSessionRegistryTest {

  @AfterEach
  void clearRegistry() {
    PSSsoOidcSessionRegistry.clear();
  }

  @Test
  void capacityEvictionTerminatesOldestSessionInsteadOfLeavingItActiveUnmapped() {
    MockHttpSession oldest = new MockHttpSession();
    PSSsoOidcSessionRegistry.register(oldest, "corp", "sub-old", "sid-old", "user-old");
    for (int i = 1; i < PSSsoOidcSessionRegistry.MAX_ENTRIES; i++) {
      PSSsoOidcSessionRegistry.register(
          new MockHttpSession(), "corp", "sub-" + i, "sid-" + i, "user-" + i);
    }
    assertEquals(1, PSSsoOidcSessionRegistry.findMatching("corp", null, "sid-old").size());
    assertFalse(oldest.isInvalid());

    MockHttpSession newest = new MockHttpSession();
    PSSsoOidcSessionRegistry.register(newest, "corp", "sub-new", "sid-new", "user-new");

    assertTrue(
        oldest.isInvalid(),
        "the evicted oldest session must be terminated, never left authenticated without mapping");
    assertTrue(PSSsoOidcSessionRegistry.findMatching("corp", null, "sid-old").isEmpty());
    assertEquals(1, PSSsoOidcSessionRegistry.findMatching("corp", null, "sid-new").size());
    assertFalse(newest.isInvalid());
  }

  @Test
  void concurrentRegistrationsForSameSessionKeepNewestEntryAndBinding() throws Exception {
    CountDownLatch firstBindingStarted = new CountDownLatch(1);
    CountDownLatch releaseFirstBinding = new CountDownLatch(1);
    AtomicInteger bindCalls = new AtomicInteger();
    MockHttpSession session =
        new MockHttpSession() {
          @Override
          public void setAttribute(String name, Object value) {
            if (PSSsoAuthServlet.ATTR_OIDC_LOGOUT_REGISTRATION.equals(name)
                && bindCalls.incrementAndGet() == 1) {
              firstBindingStarted.countDown();
              try {
                releaseFirstBinding.await(5, TimeUnit.SECONDS);
              } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
              }
            }
            super.setAttribute(name, value);
          }
        };
    ExecutorService pool = Executors.newFixedThreadPool(2);
    try {
      Future<?> first =
          pool.submit(
              () -> PSSsoOidcSessionRegistry.register(session, "corp", "sub-a", "sid-a", "user-a"));
      assertTrue(firstBindingStarted.await(5, TimeUnit.SECONDS));
      Future<?> second =
          pool.submit(
              () -> PSSsoOidcSessionRegistry.register(session, "corp", "sub-b", "sid-b", "user-b"));
      try {
        // Unserialized registrations would complete while the first binding is still pending;
        // the stale listener would then delete the newest entry.
        second.get(250, TimeUnit.MILLISECONDS);
      } catch (TimeoutException expected) {
        // Expected: the second registration waits on the session monitor.
      }
      releaseFirstBinding.countDown();
      first.get(5, TimeUnit.SECONDS);
      second.get(5, TimeUnit.SECONDS);
    } finally {
      pool.shutdownNow();
    }

    assertEquals(1, PSSsoOidcSessionRegistry.findMatching("corp", "sub-b", "sid-b").size());
    assertTrue(PSSsoOidcSessionRegistry.findMatching("corp", "sub-a", "sid-a").isEmpty());
  }

  @Test
  void revocationRecordedForUnregisteredSignInBlocksRegistrationAndAllowsLaterLogin() {
    long beforeLogout = System.currentTimeMillis();
    List<PSSsoOidcSessionRegistry.Match> matches =
        PSSsoOidcSessionRegistry.recordRevocationAndFindMatching("corp", "sub-1", "sid-1");
    assertTrue(matches.isEmpty(), "no session was registered yet at logout time");

    MockHttpSession raced = new MockHttpSession();
    assertFalse(
        PSSsoOidcSessionRegistry.registerUnlessRevoked(
            raced, "corp", "sub-1", "sid-1", "user-1", beforeLogout),
        "a sign-in started before the logout must be revoked");
    assertTrue(PSSsoOidcSessionRegistry.findMatching("corp", "sub-1", "sid-1").isEmpty());
    MockHttpSession otherSid = new MockHttpSession();
    assertTrue(
        PSSsoOidcSessionRegistry.registerUnlessRevoked(
            otherSid, "corp", "sub-1", "sid-2", "user-1", beforeLogout),
        "a logout with sub+sid must not revoke a different IdP session for the same subject");

    long afterLogout = System.currentTimeMillis() + 5;
    MockHttpSession fresh = new MockHttpSession();
    assertTrue(
        PSSsoOidcSessionRegistry.registerUnlessRevoked(
            fresh, "corp", "sub-1", "sid-1", "user-1", afterLogout),
        "a new sign-in started after the logout is allowed");
    assertEquals(1, PSSsoOidcSessionRegistry.findMatching("corp", "sub-1", "sid-1").size());
  }

  @Test
  void capacityEvictionCancelsEvictedSessionsPendingMfaTransactionFirst() {
    List<String> cancelled = new ArrayList<>();
    PSSsoOidcSessionRegistry.setPendingMfaCanceller(cancelled::add);
    MockHttpSession oldest = new MockHttpSession();
    PSSsoOidcSessionRegistry.register(oldest, "corp", "sub-old", "sid-old", "user-old");
    oldest.setAttribute(
        PSSecurityFilter.ATTR_PENDING_MFA_TX,
        new PSSecurityFilter.PendingMfaContext("tx-evicted", "user-old", null));
    for (int i = 1; i < PSSsoOidcSessionRegistry.MAX_ENTRIES; i++) {
      PSSsoOidcSessionRegistry.register(
          new MockHttpSession(), "corp", "sub-" + i, "sid-" + i, "user-" + i);
    }

    PSSsoOidcSessionRegistry.register(
        new MockHttpSession(), "corp", "sub-new", "sid-new", "user-new");

    assertEquals(List.of("tx-evicted"), cancelled);
    assertTrue(oldest.isInvalid());
  }
}
