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

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.nimbusds.jose.jwk.JWK;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.percussion.services.auth.sso.PSSsoLoginException;
import com.percussion.services.auth.sso.PSSsoLoginException.ErrorCode;
import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * JWKS cache contract (#9192): caching within the refresh interval, expiry refresh, signing-key
 * rotation refresh, stale-while-error, safe diagnostics error messages, and the single-use
 * signature-error record.
 */
@Tag("UnitTest")
class SsoOidcJwksCacheTest {

  private static final String JWKS_URI = "https://idp.example.com/jwks";

  private static final class MutableClock extends Clock {
    private Instant now;

    MutableClock(Instant start) {
      this.now = start;
    }

    void advance(Duration duration) {
      now = now.plus(duration);
    }

    @Override
    public ZoneId getZone() {
      return ZoneOffset.UTC;
    }

    @Override
    public Clock withZone(ZoneId zone) {
      return this;
    }

    @Override
    public Instant instant() {
      return now;
    }
  }

  private RSAKey key1;
  private RSAKey key2;
  private MutableClock clock;

  @BeforeEach
  void setUp() throws Exception {
    key1 = new RSAKeyGenerator(2048).keyID("kid-1").generate();
    key2 = new RSAKeyGenerator(2048).keyID("kid-2").generate();
    clock = new MutableClock(Instant.parse("2026-12-26T12:00:00Z"));
  }

  private static String jwksJson(RSAKey... keys) {
    JWKSet set =
        new JWKSet(
            java.util.Arrays.stream(keys).map(k -> (JWK) k.toPublicJWK()).toList());
    return set.toString();
  }

  @Test
  void getJwksCachesWithinRefreshIntervalAndReportsDiagnostics() throws Exception {
    AtomicInteger calls = new AtomicInteger();
    SsoOidcJwksCache cache =
        new SsoOidcJwksCache(
            url -> {
              calls.incrementAndGet();
              return jwksJson(key1);
            },
            Duration.ofMinutes(5),
            Duration.ZERO,
            clock);

    JWKSet first = cache.getJwks(JWKS_URI);
    JWKSet second = cache.getJwks(JWKS_URI);

    assertEquals(1, calls.get(), "second call must be served from the cache");
    assertSame(first, second);
    SsoOidcJwksCache.Diagnostics d = cache.diagnostics(JWKS_URI);
    assertTrue(d.cached());
    assertEquals(java.util.List.of("kid-1"), d.keyIds());
    assertEquals(1, d.keyCount());
    assertNotNull(d.lastFetchAt());
    assertEquals(clock.instant().plus(Duration.ofMinutes(5)), d.nextRefreshAt());
    assertNull(d.lastError());
    assertNull(d.lastSignatureError());
  }

  @Test
  void getJwksRefetchesAfterRefreshIntervalExpires() throws Exception {
    AtomicInteger calls = new AtomicInteger();
    AtomicReference<String> body = new AtomicReference<>(jwksJson(key1));
    SsoOidcJwksCache cache =
        new SsoOidcJwksCache(
            url -> {
              calls.incrementAndGet();
              return body.get();
            },
            Duration.ofMinutes(5),
            Duration.ZERO,
            clock);

    cache.getJwks(JWKS_URI);
    body.set(jwksJson(key1, key2));
    clock.advance(Duration.ofMinutes(6));
    JWKSet refreshed = cache.getJwks(JWKS_URI);

    assertEquals(2, calls.get());
    assertEquals(2, refreshed.getKeys().size());
    assertEquals(java.util.List.of("kid-1", "kid-2"), cache.diagnostics(JWKS_URI).keyIds());
  }

  @Test
  void manualRefreshAlwaysFetchesAndDetectsRotation() throws Exception {
    AtomicInteger calls = new AtomicInteger();
    AtomicReference<String> body = new AtomicReference<>(jwksJson(key1));
    SsoOidcJwksCache cache =
        new SsoOidcJwksCache(
            url -> {
              calls.incrementAndGet();
              return body.get();
            },
            Duration.ofMinutes(5),
            Duration.ZERO,
            clock);

    cache.getJwks(JWKS_URI);
    body.set(jwksJson(key2));
    cache.refreshJwks(JWKS_URI, "manual");

    assertEquals(2, calls.get(), "manual refresh must bypass the fresh cache");
    SsoOidcJwksCache.Diagnostics d = cache.diagnostics(JWKS_URI);
    assertEquals(java.util.List.of("kid-2"), d.keyIds());
    assertEquals("manual", d.lastRefreshSource());
    assertNotNull(d.lastRotationAt(), "changed kid set must record a detected rotation");
  }

  @Test
  void rotationRefreshFetchesOnceThenThrottles() throws Exception {
    AtomicInteger calls = new AtomicInteger();
    AtomicReference<String> body = new AtomicReference<>(jwksJson(key1));
    SsoOidcJwksCache cache =
        new SsoOidcJwksCache(
            url -> {
              calls.incrementAndGet();
              return body.get();
            },
            Duration.ofMinutes(5),
            Duration.ofSeconds(30),
            clock);

    cache.getJwks(JWKS_URI);
    assertEquals(1, calls.get());
    body.set(jwksJson(key2));
    JWKSet rotated = cache.refreshForRotation(JWKS_URI);
    assertNotNull(rotated);
    assertEquals(2, calls.get());
    assertEquals(java.util.List.of("kid-2"), cache.diagnostics(JWKS_URI).keyIds());

    // A second forced refresh inside the throttle window must not fetch again.
    cache.refreshForRotation(JWKS_URI);
    assertEquals(2, calls.get());

    clock.advance(Duration.ofSeconds(31));
    cache.refreshForRotation(JWKS_URI);
    assertEquals(3, calls.get());
  }

  @Test
  void rotationRefreshFailurePropagatesAndThrottledRetryFailsClosed() throws Exception {
    AtomicReference<Boolean> fail = new AtomicReference<>(false);
    AtomicReference<String> body = new AtomicReference<>(jwksJson(key1));
    AtomicInteger calls = new AtomicInteger();
    SsoOidcJwksCache cache =
        new SsoOidcJwksCache(
            url -> {
              calls.incrementAndGet();
              if (fail.get()) {
                throw new IOException("HTTP 503");
              }
              return body.get();
            },
            Duration.ofMinutes(5),
            Duration.ofSeconds(30),
            clock);
    cache.getJwks(JWKS_URI);
    fail.set(true);

    PSSsoLoginException first =
        assertThrows(PSSsoLoginException.class, () -> cache.refreshForRotation(JWKS_URI));
    assertEquals(ErrorCode.JWKS_FAILED, first.getErrorCode());
    int callsAfterFailure = calls.get();
    // Throttled retry inside the window with a recorded failure fails closed without fetching.
    assertThrows(PSSsoLoginException.class, () -> cache.refreshForRotation(JWKS_URI));
    assertEquals(callsAfterFailure, calls.get());

    fail.set(false);
    body.set(jwksJson(key2));
    clock.advance(Duration.ofSeconds(31));
    JWKSet rotated = cache.refreshForRotation(JWKS_URI);
    assertNotNull(rotated);
    assertEquals(java.util.List.of("kid-2"), cache.diagnostics(JWKS_URI).keyIds());
  }

  @Test
  void failedRefreshKeepsServingStaleKeysAndRecordsSafeError() throws Exception {
    AtomicInteger calls = new AtomicInteger();
    AtomicReference<Boolean> fail = new AtomicReference<>(false);
    SsoOidcJwksCache cache =
        new SsoOidcJwksCache(
            url -> {
              calls.incrementAndGet();
              if (fail.get()) {
                throw new IOException("HTTP 503");
              }
              return jwksJson(key1);
            },
            Duration.ofMinutes(5),
            Duration.ZERO,
            clock);

    JWKSet initial = cache.getJwks(JWKS_URI);
    clock.advance(Duration.ofMinutes(6));
    fail.set(true);
    JWKSet stale = cache.getJwks(JWKS_URI);

    assertSame(initial, stale, "stale key set must keep serving when refresh fails");
    SsoOidcJwksCache.Diagnostics d = cache.diagnostics(JWKS_URI);
    assertTrue(d.cached());
    assertEquals("JWKS endpoint returned HTTP 503", d.lastError());
    assertEquals(java.util.List.of("kid-1"), d.keyIds());

    // Failure backoff (#9192 Codex P2): an immediate retry serves stale keys without refetching.
    assertSame(initial, cache.getJwks(JWKS_URI));
    assertEquals(2, calls.get(), "failed refresh must back off instead of hammering the IdP");

    // After the backoff window the fetch is retried and succeeds again.
    fail.set(false);
    clock.advance(SsoOidcJwksCache.FAILURE_RETRY_BACKOFF.plusSeconds(1));
    assertEquals(1, cache.getJwks(JWKS_URI).getKeys().size());
    assertEquals(3, calls.get());
  }

  @Test
  void failedFirstFetchThrowsJwksFailedAndBacksOff() {
    AtomicInteger calls = new AtomicInteger();
    SsoOidcJwksCache cache =
        new SsoOidcJwksCache(
            url -> {
              calls.incrementAndGet();
              throw new IOException("connection reset with secret?secret-value");
            },
            Duration.ofMinutes(5),
            Duration.ZERO,
            clock);

    PSSsoLoginException ex =
        assertThrows(PSSsoLoginException.class, () -> cache.getJwks(JWKS_URI));
    assertEquals(ErrorCode.JWKS_FAILED, ex.getErrorCode());
    SsoOidcJwksCache.Diagnostics d = cache.diagnostics(JWKS_URI);
    assertFalse(d.cached());
    assertEquals(SsoOidcJwksCache.MSG_UNREACHABLE, d.lastError());
    assertFalse(d.lastError().contains("secret"), "error must not echo exception or URL text");

    // Failure backoff: the next call inside the window throws the recorded error without fetching.
    PSSsoLoginException second =
        assertThrows(PSSsoLoginException.class, () -> cache.getJwks(JWKS_URI));
    assertEquals(SsoOidcJwksCache.MSG_UNREACHABLE, second.getMessage());
    assertEquals(1, calls.get());
  }

  @Test
  void concurrentFirstRequestsShareOneEntryAndSingleFetch() throws Exception {
    CountDownLatch fetchStarted = new CountDownLatch(1);
    CountDownLatch allowFetch = new CountDownLatch(1);
    AtomicInteger calls = new AtomicInteger();
    SsoOidcJwksCache cache =
        new SsoOidcJwksCache(
            url -> {
              calls.incrementAndGet();
              fetchStarted.countDown();
              try {
                allowFetch.await(5, TimeUnit.SECONDS);
              } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
              }
              return jwksJson(key1);
            },
            Duration.ofMinutes(5),
            Duration.ZERO,
            clock);

    ExecutorService pool = Executors.newFixedThreadPool(2);
    try {
      Future<JWKSet> first = pool.submit(() -> cache.getJwks(JWKS_URI));
      assertTrue(fetchStarted.await(5, TimeUnit.SECONDS));
      Future<JWKSet> second = pool.submit(() -> cache.getJwks(JWKS_URI));
      allowFetch.countDown();

      assertNotNull(first.get(5, TimeUnit.SECONDS));
      assertNotNull(second.get(5, TimeUnit.SECONDS));
    } finally {
      pool.shutdownNow();
    }
    assertEquals(1, calls.get(), "concurrent first requests must share one entry and one fetch");
    assertEquals(List.of("kid-1"), cache.diagnostics(JWKS_URI).keyIds());
  }

  @Test
  void remembersResolvedProviderJwksUriForCacheOnlyDiagnostics() {
    SsoOidcJwksCache cache = new SsoOidcJwksCache(url -> jwksJson(key1));
    assertNull(cache.rememberedProviderJwksUri("okta"));

    cache.rememberProviderJwksUri("okta", JWKS_URI);

    assertEquals(JWKS_URI, cache.rememberedProviderJwksUri("okta"));
    cache.clear();
    assertNull(cache.rememberedProviderJwksUri("okta"));
  }

  @Test
  void parseFailureAndEmptyBodyAreRecordedSafely() {
    SsoOidcJwksCache cache =
        new SsoOidcJwksCache(url -> "not-a-jwks", Duration.ofMinutes(5), Duration.ZERO, clock);
    assertThrows(PSSsoLoginException.class, () -> cache.getJwks(JWKS_URI));
    assertEquals(SsoOidcJwksCache.MSG_PARSE, cache.diagnostics(JWKS_URI).lastError());

    SsoOidcJwksCache emptyCache =
        new SsoOidcJwksCache(url -> "  ", Duration.ofMinutes(5), Duration.ZERO, clock);
    assertThrows(PSSsoLoginException.class, () -> emptyCache.getJwks(JWKS_URI));
    assertEquals(SsoOidcJwksCache.MSG_PARSE, emptyCache.diagnostics(JWKS_URI).lastError());
  }

  @Test
  void keysWithoutKidAreCountedInDiagnostics() throws Exception {
    RSAKey keyWithoutKid = new RSAKeyGenerator(2048).keyID(null).generate();
    SsoOidcJwksCache cache =
        new SsoOidcJwksCache(
            url -> new JWKSet(keyWithoutKid.toPublicJWK()).toString(),
            Duration.ofMinutes(5),
            Duration.ZERO,
            clock);

    cache.getJwks(JWKS_URI);

    SsoOidcJwksCache.Diagnostics d = cache.diagnostics(JWKS_URI);
    assertTrue(d.cached());
    assertTrue(d.keyIds().isEmpty(), "key without kid exposes no key id");
    assertEquals(1, d.keyCount(), "keyCount must count every cached JWK, with or without kid");
  }

  @Test
  void signatureFailureIsRecordedAndClearedOnSuccess() throws Exception {
    SsoOidcJwksCache cache =
        new SsoOidcJwksCache(url -> jwksJson(key1), Duration.ofMinutes(5), Duration.ZERO, clock);

    cache.recordSignatureFailure(JWKS_URI, "ID token signature could not be verified");
    SsoOidcJwksCache.Diagnostics failed = cache.diagnostics(JWKS_URI);
    assertEquals("ID token signature could not be verified", failed.lastSignatureError());
    assertNotNull(failed.lastSignatureErrorAt());

    cache.recordSignatureSuccess(JWKS_URI);
    SsoOidcJwksCache.Diagnostics cleared = cache.diagnostics(JWKS_URI);
    assertNull(cleared.lastSignatureError());
    assertNull(cleared.lastSignatureErrorAt());
  }

  @Test
  void diagnosticsForUnknownUriIsEmptyAndBlankUriIsRejected() throws Exception {
    SsoOidcJwksCache cache = new SsoOidcJwksCache(url -> jwksJson(key1));
    SsoOidcJwksCache.Diagnostics d = cache.diagnostics(JWKS_URI);
    assertFalse(d.cached());
    assertTrue(d.keyIds().isEmpty());
    assertNull(d.lastFetchAt());

    assertThrows(PSSsoLoginException.class, () -> cache.getJwks("  "));
    assertThrows(PSSsoLoginException.class, () -> cache.refreshJwks(null, "manual"));
    assertNull(cache.refreshForRotation(""));
  }
}
