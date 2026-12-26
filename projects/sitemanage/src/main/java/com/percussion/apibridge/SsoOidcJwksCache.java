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

import com.nimbusds.jose.jwk.JWK;
import com.nimbusds.jose.jwk.JWKSet;
import com.percussion.services.auth.sso.PSSsoLoginException;
import com.percussion.services.auth.sso.PSSsoLoginException.ErrorCode;
import com.percussion.system.utils.PSSiteManageBean;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.text.ParseException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.context.annotation.Lazy;

/**
 * Cached OIDC IdP JWKS key sets with rotation refresh and diagnostics (#9192, parent #8977 Track
 * A).
 *
 * <p>Before #9192 every ID token validation fetched the IdP JWKS inline. This cache fetches a key
 * set at most once per refresh interval per JWKS URI, serves the last good key set when a refresh
 * fails (stale-while-error), and performs one throttled forced refresh when a token carries an
 * unknown {@code kid} or cannot be verified against the cached keys (signing-key rotation).
 *
 * <p>Diagnostics (cached {@code kid}s, last fetch time, next refresh time, last fetch/parse and
 * signature-verification errors, last detected rotation) are exposed to Admins through {@code
 * SsoIdpConfigAdaptor}. Fetch failures are recorded as fixed, user-safe messages — no IdP
 * response body, credential, or URL userinfo is ever stored or reported.
 *
 * <p>The cache is registered as a Spring bean ({@code sys_ssoOidcJwksCache}) shared by the OIDC
 * login service, the single-logout (back-channel) service, and the configuration adaptor; tests
 * construct isolated instances with an injectable fetcher and clock.
 */
@PSSiteManageBean("sys_ssoOidcJwksCache")
@Lazy
public class SsoOidcJwksCache {

  private static final Logger log = LogManager.getLogger(SsoOidcJwksCache.class);

  static final Duration DEFAULT_REFRESH_INTERVAL = Duration.ofMinutes(5);
  static final Duration DEFAULT_MIN_FORCED_REFRESH_INTERVAL = Duration.ofSeconds(30);
  /** Delay before retrying a failed JWKS fetch while a cached key set is still usable. */
  static final Duration FAILURE_RETRY_BACKOFF = Duration.ofSeconds(30);
  private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(5);
  private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(10);
  private static final int MAX_RESPONSE_BYTES = 256 * 1024;
  private static final int MAX_ENTRIES = 256;

  /** Safe fixed error message for unreachable JWKS endpoints (never echoes the URL). */
  static final String MSG_UNREACHABLE = "JWKS endpoint unreachable";

  static final String MSG_TIMEOUT = "JWKS request timed out";
  static final String MSG_INTERRUPTED = "JWKS request interrupted";
  static final String MSG_PARSE = "JWKS document could not be parsed";
  static final String MSG_SIZE = "JWKS response exceeded the size limit";

  private static final Pattern HTTP_STATUS_MESSAGE = Pattern.compile("^HTTP (\\d{3})$");

  /** One bounded GET of a pre-validated JWKS URL. Tests inject fakes; production uses HTTP. */
  interface JwksFetcher {
    String fetch(String url) throws IOException, InterruptedException;
  }

  /** Snapshot of cached JWKS state for one JWKS URI (never contains key secrets). */
  record Diagnostics(
      boolean cached,
      List<String> keyIds,
      int keyCount,
      Instant lastFetchAt,
      Instant nextRefreshAt,
      String lastError,
      String lastSignatureError,
      Instant lastSignatureErrorAt,
      Instant lastRotationAt,
      String lastRefreshSource) {
    static Diagnostics empty() {
      return new Diagnostics(false, List.of(), 0, null, null, null, null, null, null, null);
    }
  }

  private static final class CacheEntry {
    volatile JWKSet jwks;
    volatile List<String> keyIds = List.of();
    volatile int keyCount;
    volatile Instant fetchedAt;
    volatile Instant nextRefreshAt;
    volatile String lastError;
    volatile Instant lastErrorAt;
    volatile String lastSignatureError;
    volatile Instant lastSignatureErrorAt;
    volatile Instant lastRotationAt;
    volatile Instant lastForcedRefreshAt;
    volatile String lastRefreshSource;
  }

  private final JwksFetcher fetcher;
  private final Duration refreshInterval;
  private final Duration minForcedRefreshInterval;
  private final Clock clock;

  /**
   * Last JWKS URI resolved for a provider (configured override or discovery) so Admin diagnostics
   * can report cached key state without re-running discovery on every read (#9192).
   */
  private final Map<String, String> providerJwksUris =
      Collections.synchronizedMap(
          new LinkedHashMap<String, String>(16, 0.75f, true) {
            @Override
            protected boolean removeEldestEntry(Map.Entry<String, String> eldest) {
              return size() > MAX_ENTRIES;
            }
          });

  private final Map<String, CacheEntry> entries =
      Collections.synchronizedMap(
          new LinkedHashMap<String, CacheEntry>(16, 0.75f, true) {
            @Override
            protected boolean removeEldestEntry(Map.Entry<String, CacheEntry> eldest) {
              return size() > MAX_ENTRIES;
            }
          });

  /** Production constructor: HTTP fetcher, 5-minute refresh interval, 30-second rotation throttle. */
  public SsoOidcJwksCache() {
    this(
        defaultFetcher(),
        DEFAULT_REFRESH_INTERVAL,
        DEFAULT_MIN_FORCED_REFRESH_INTERVAL,
        Clock.systemUTC());
  }

  /** Package-visible test constructor (no forced-refresh throttle). */
  SsoOidcJwksCache(JwksFetcher fetcher) {
    this(fetcher, DEFAULT_REFRESH_INTERVAL, Duration.ZERO, Clock.systemUTC());
  }

  /** Package-visible for tests with explicit timing. */
  SsoOidcJwksCache(
      JwksFetcher fetcher, Duration refreshInterval, Duration minForcedRefreshInterval, Clock clock) {
    this.fetcher = fetcher != null ? fetcher : defaultFetcher();
    this.refreshInterval =
        refreshInterval == null || refreshInterval.isZero() || refreshInterval.isNegative()
            ? DEFAULT_REFRESH_INTERVAL
            : refreshInterval;
    this.minForcedRefreshInterval =
        minForcedRefreshInterval == null || minForcedRefreshInterval.isNegative()
            ? DEFAULT_MIN_FORCED_REFRESH_INTERVAL
            : minForcedRefreshInterval;
    this.clock = clock != null ? clock : Clock.systemUTC();
  }

  /** Production fetcher: no redirects, bounded connect/request/read deadlines, size-capped body. */
  static JwksFetcher defaultFetcher() {
    HttpClient client =
        HttpClient.newBuilder()
            .followRedirects(HttpClient.Redirect.NEVER)
            .connectTimeout(CONNECT_TIMEOUT)
            .build();
    return url -> fetchJwksJson(client, url);
  }

  private static String fetchJwksJson(HttpClient client, String url)
      throws IOException, InterruptedException {
    HttpRequest request =
        HttpRequest.newBuilder(URI.create(url))
            .timeout(REQUEST_TIMEOUT)
            .header("Accept", "application/json")
            .header("User-Agent", "PercussionCMS-SSO-JWKS")
            .GET()
            .build();
    HttpResponse<InputStream> response =
        client.send(request, HttpResponse.BodyHandlers.ofInputStream());
    try (InputStream in = response.body()) {
      if (response.statusCode() / 100 != 2) {
        // Redirects (3xx) are never followed; any non-2xx is a fetch failure.
        throw new IOException("HTTP " + response.statusCode());
      }
      byte[] bytes = readLimited(in);
      return new String(bytes, StandardCharsets.UTF_8);
    }
  }

  /**
   * Reads at most {@link #MAX_RESPONSE_BYTES} under the request deadline (the request timeout
   * alone does not bound an {@code ofInputStream} body read).
   */
  private static byte[] readLimited(InputStream in) throws IOException {
    ThreadFactory threadFactory =
        runnable -> {
          Thread thread = new Thread(runnable, "sso-oidc-jwks-body-read");
          thread.setDaemon(true);
          return thread;
        };
    ExecutorService executor = Executors.newSingleThreadExecutor(threadFactory);
    Future<byte[]> future = executor.submit(() -> readUpToLimit(in));
    try {
      return future.get(REQUEST_TIMEOUT.toMillis(), TimeUnit.MILLISECONDS);
    } catch (TimeoutException e) {
      future.cancel(true);
      closeQuietly(in);
      throw new HttpTimeoutException(MSG_TIMEOUT);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      future.cancel(true);
      closeQuietly(in);
      throw new IOException(MSG_INTERRUPTED);
    } catch (ExecutionException e) {
      Throwable cause = e.getCause();
      if (cause instanceof IOException io) {
        throw io;
      }
      throw new IOException(MSG_UNREACHABLE, cause);
    } finally {
      executor.shutdownNow();
    }
  }

  private static byte[] readUpToLimit(InputStream in) throws IOException {
    byte[] buffer = new byte[8192];
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    int total = 0;
    int read;
    while ((read = in.read(buffer)) != -1) {
      total += read;
      if (total > MAX_RESPONSE_BYTES) {
        throw new IOException(MSG_SIZE);
      }
      out.write(buffer, 0, read);
    }
    return out.toByteArray();
  }

  private static void closeQuietly(InputStream in) {
    try {
      in.close();
    } catch (IOException | RuntimeException e) {
      log.debug("SSO OIDC JWKS response stream close failed: {}", e.getMessage());
    }
  }

  /**
   * Cached JWKS for {@code jwksUri}. Returns the cached set while fresh; otherwise fetches. When
   * a refresh fails but a previous key set exists, the stale key set is served and the error is
   * recorded in diagnostics (stale-while-error). Throws {@link PSSsoLoginException} with {@link
   * ErrorCode#JWKS_FAILED} only when no key set is available.
   *
   * <p>The caller is responsible for having validated {@code jwksUri} as an allowed issuer-origin
   * URL before calling this method.
   */
  public JWKSet getJwks(String jwksUri) throws PSSsoLoginException {
    if (jwksUri == null || jwksUri.isBlank()) {
      throw new PSSsoLoginException(ErrorCode.JWKS_FAILED, "JWKS URI is not configured");
    }
    CacheEntry entry = entryFor(jwksUri);
    synchronized (entry) {
      Instant now = clock.instant();
      if (entry.nextRefreshAt != null && now.isBefore(entry.nextRefreshAt)) {
        if (entry.jwks != null) {
          return entry.jwks;
        }
        // Inside the failure backoff window with no cached key set: fail fast, do not refetch.
        throw new PSSsoLoginException(
            ErrorCode.JWKS_FAILED,
            entry.lastError != null ? entry.lastError : MSG_UNREACHABLE);
      }
      try {
        return fetchAndStore(entry, jwksUri, now, "login");
      } catch (PSSsoLoginException e) {
        if (entry.jwks != null) {
          log.debug("SSO OIDC JWKS refresh failed; serving cached key set: {}", e.getMessage());
          return entry.jwks;
        }
        throw e;
      }
    }
  }

  /**
   * Always fetches and stores the JWKS for {@code jwksUri} (manual Admin refresh). Throws {@link
   * PSSsoLoginException} with {@link ErrorCode#JWKS_FAILED} on failure while still recording the
   * last error for diagnostics.
   */
  public JWKSet refreshJwks(String jwksUri, String source) throws PSSsoLoginException {
    if (jwksUri == null || jwksUri.isBlank()) {
      throw new PSSsoLoginException(ErrorCode.JWKS_FAILED, "JWKS URI is not configured");
    }
    CacheEntry entry = entryFor(jwksUri);
    synchronized (entry) {
      return fetchAndStore(
          entry, jwksUri, clock.instant(), source == null || source.isBlank() ? "manual" : source);
    }
  }

  /**
   * One throttled forced refresh when a token cannot be verified against the cached key set
   * (signing-key rotation). Throws {@link PSSsoLoginException} with {@link ErrorCode#JWKS_FAILED}
   * when the refresh fetch fails (or a recent refresh failed and is still in its throttle window)
   * so callers can report a retryable provider outage instead of an invalid token (#9192 Codex
   * P2). Returns {@code null} for a blank URI and the throttled key set when a recent refresh
   * succeeded.
   */
  public JWKSet refreshForRotation(String jwksUri) throws PSSsoLoginException {
    if (jwksUri == null || jwksUri.isBlank()) {
      return null;
    }
    CacheEntry entry = entryFor(jwksUri);
    synchronized (entry) {
      Instant now = clock.instant();
      if (entry.lastForcedRefreshAt != null
          && now.isBefore(entry.lastForcedRefreshAt.plus(minForcedRefreshInterval))) {
        if (entry.lastError != null) {
          // The last refresh failed and is still inside the throttle window: unavailability.
          throw new PSSsoLoginException(ErrorCode.JWKS_FAILED, entry.lastError);
        }
        return entry.jwks;
      }
      entry.lastForcedRefreshAt = now;
      return fetchAndStore(entry, jwksUri, now, "rotation");
    }
  }

  /** Record a token signature-verification failure for diagnostics (safe fixed message). */
  public void recordSignatureFailure(String jwksUri, String message) {
    if (jwksUri == null || jwksUri.isBlank()) {
      return;
    }
    CacheEntry entry = entryFor(jwksUri);
    entry.lastSignatureError =
        message == null || message.isBlank()
            ? "Token signature could not be verified"
            : message;
    entry.lastSignatureErrorAt = clock.instant();
  }

  /** Clear a recorded signature-verification failure after a successfully verified token. */
  public void recordSignatureSuccess(String jwksUri) {
    if (jwksUri == null || jwksUri.isBlank()) {
      return;
    }
    CacheEntry entry = entriesGet(jwksUri);
    if (entry == null) {
      return;
    }
    synchronized (entry) {
      entry.lastSignatureError = null;
      entry.lastSignatureErrorAt = null;
    }
  }

  /** Diagnostics snapshot for {@code jwksUri}; an empty snapshot when never fetched. */
  public Diagnostics diagnostics(String jwksUri) {
    if (jwksUri == null || jwksUri.isBlank()) {
      return Diagnostics.empty();
    }
    CacheEntry entry = entriesGet(jwksUri);
    if (entry == null) {
      return Diagnostics.empty();
    }
    synchronized (entry) {
      boolean cached = entry.jwks != null;
      List<String> kids = entry.keyIds == null ? List.of() : entry.keyIds;
      return new Diagnostics(
          cached,
          kids,
          entry.keyCount,
          entry.fetchedAt,
          entry.nextRefreshAt,
          entry.lastError,
          entry.lastSignatureError,
          entry.lastSignatureErrorAt,
          entry.lastRotationAt,
          entry.lastRefreshSource);
    }
  }

  /**
   * Remember the JWKS URI resolved for a provider (configured override or discovery) so Admin
   * diagnostics can read cached key state without re-running discovery (#9192).
   */
  public void rememberProviderJwksUri(String providerId, String jwksUri) {
    if (providerId == null || providerId.isBlank() || jwksUri == null || jwksUri.isBlank()) {
      return;
    }
    synchronized (providerJwksUris) {
      providerJwksUris.put(providerId.trim(), jwksUri.trim());
    }
  }

  /** Last JWKS URI resolved for {@code providerId}, or {@code null} when none is remembered. */
  public String rememberedProviderJwksUri(String providerId) {
    if (providerId == null || providerId.isBlank()) {
      return null;
    }
    synchronized (providerJwksUris) {
      return providerJwksUris.get(providerId.trim());
    }
  }

  /** Test-only reset. */
  void clear() {
    synchronized (entries) {
      entries.clear();
    }
    synchronized (providerJwksUris) {
      providerJwksUris.clear();
    }
  }

  /** Atomic lookup-or-create: concurrent first requests must share one entry monitor. */
  private CacheEntry entryFor(String jwksUri) {
    synchronized (entries) {
      CacheEntry entry = entries.get(jwksUri);
      if (entry == null) {
        entry = new CacheEntry();
        entries.put(jwksUri, entry);
      }
      return entry;
    }
  }

  private CacheEntry entriesGet(String jwksUri) {
    synchronized (entries) {
      return entries.get(jwksUri);
    }
  }

  private JWKSet fetchAndStore(CacheEntry entry, String jwksUri, Instant now, String source)
      throws PSSsoLoginException {
    try {
      String body;
      try {
        body = fetcher.fetch(jwksUri);
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
        throw recordFailure(entry, now, MSG_INTERRUPTED);
      } catch (HttpTimeoutException e) {
        throw recordFailure(entry, now, MSG_TIMEOUT);
      } catch (IOException e) {
        throw recordFailure(entry, now, safeFetchMessage(e));
      } catch (RuntimeException e) {
        throw recordFailure(entry, now, MSG_UNREACHABLE);
      }
      if (body == null || body.isBlank()) {
        throw recordFailure(entry, now, MSG_PARSE);
      }
      JWKSet parsed;
      try {
        parsed = JWKSet.parse(body);
      } catch (ParseException | RuntimeException e) {
        throw recordFailure(entry, now, MSG_PARSE);
      }
      List<String> kids = new ArrayList<>();
      for (JWK key : parsed.getKeys()) {
        if (key != null && key.getKeyID() != null && !key.getKeyID().isBlank()) {
          kids.add(key.getKeyID());
        }
      }
      List<String> previousKids = entry.keyIds == null ? List.of() : entry.keyIds;
      if (!previousKids.isEmpty() && !new HashSet<>(previousKids).equals(new HashSet<>(kids))) {
        // Signing-key rotation detected: the cached kid set changed.
        entry.lastRotationAt = now;
      }
      entry.jwks = parsed;
      entry.keyIds = List.copyOf(kids);
      // Count every cached JWK, not only those carrying an optional kid (#9192 Codex P3).
      entry.keyCount = parsed.getKeys().size();
      entry.fetchedAt = now;
      entry.nextRefreshAt = now.plus(refreshInterval);
      entry.lastRefreshSource = source;
      entry.lastError = null;
      entry.lastErrorAt = null;
      return parsed;
    } catch (PSSsoLoginException e) {
      log.debug("SSO OIDC JWKS fetch failed: {}", e.getMessage());
      throw e;
    }
  }

  private static String safeFetchMessage(IOException e) {
    String message = e.getMessage();
    if (message == null || message.isBlank()) {
      return MSG_UNREACHABLE;
    }
    if (MSG_SIZE.equals(message) || MSG_TIMEOUT.equals(message) || MSG_INTERRUPTED.equals(message)) {
      return message;
    }
    Matcher matcher = HTTP_STATUS_MESSAGE.matcher(message.trim());
    if (matcher.matches()) {
      return "JWKS endpoint returned HTTP " + matcher.group(1);
    }
    return MSG_UNREACHABLE;
  }

  private PSSsoLoginException recordFailure(CacheEntry entry, Instant now, String message) {
    entry.lastError = message;
    entry.lastErrorAt = now;
    // Backoff (#9192): do not refetch on every subsequent login while the endpoint is down;
    // a usable stale key set keeps serving until the retry deadline.
    entry.nextRefreshAt = now.plus(FAILURE_RETRY_BACKOFF);
    return new PSSsoLoginException(ErrorCode.JWKS_FAILED, message);
  }
}
