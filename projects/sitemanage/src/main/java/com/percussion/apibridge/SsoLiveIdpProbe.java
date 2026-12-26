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

package com.percussion.apibridge;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * SSRF-safe live IdP reachability probe for the SSO configuration test (#9123, parent #8977).
 *
 * <p>Security model — safe by construction, not by caller discipline:</p>
 *
 * <ul>
 *   <li>The probe target is never supplied by the REST caller. The caller picks only a stored
 *       provider id; the URL probed is that provider's already-validated configuration (OIDC
 *       issuer discovery document, or the SAML SSO URL). There is no API here that fetches an
 *       arbitrary URL.
 *   <li>Every target is re-validated immediately before fetching with {@link
 *       SsoIdpConfigAdaptor#isSafeServiceUrl(String)} (again inside the production fetcher via
 *       {@code requireSafeProbeUrl}): absolute https only (plain http only to a loopback host for
 *       local mock IdPs), no embedded credentials (userinfo), bounded length. A hand-edited
 *       registry entry therefore cannot widen the fetch surface either.
 *   <li>The HTTP client never follows redirects ({@code Redirect.NEVER}); any 3xx response is a
 *       probe failure, so IdP metadata cannot pivot the server to a second host.
 *   <li>Connect, request, and body-read deadlines are bounded (5s/10s/10s) and the response body
 *       is capped at 256 KiB, so a stalling or flooding endpoint cannot pin the Admin request
 *       thread or exhaust memory.
 *   <li>No credentials are ever sent (no Authorization header, no client secret), and results
 *       echo only a scheme/host/port label plus the HTTP status — never a response body, query,
 *       userinfo, or exception text.
 * </ul>
 *
 * <p>Internal corporate IdPs on private networks remain reachable by design: the allowlist is
 * the Admin-stored provider configuration itself, which is exactly the set of hosts the login
 * flows already trust after signature/issuer validation.</p>
 */
final class SsoLiveIdpProbe {

  private static final Logger log = LogManager.getLogger(SsoLiveIdpProbe.class);

  static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(5);
  static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(10);
  static final int MAX_RESPONSE_BYTES = 256 * 1024;

  private static final tools.jackson.databind.ObjectMapper JSON = JsonMapper.builder().build();

  /** One bounded GET of a pre-validated target URL. Tests inject fakes; production uses HTTP. */
  interface Fetcher {
    /**
     * @param url pre-validated target (scheme/host already checked by the probe)
     * @param acceptHeader value for the {@code Accept} header
     * @return status and (size-capped) body; a {@code null} body means the size cap was exceeded
     */
    FetchOutcome fetch(String url, String acceptHeader) throws IOException, InterruptedException;
  }

  /** Fetch result. {@code body == null} signals the response exceeded {@link #MAX_RESPONSE_BYTES}. */
  record FetchOutcome(int statusCode, byte[] body) {}

  /** Probe verdict: {@code reachable} with informational messages, or problems to report. */
  record Outcome(boolean reachable, List<String> messages) {
    static Outcome ok(String message) {
      return new Outcome(true, List.of(message));
    }

    static Outcome problem(String message) {
      return new Outcome(false, List.of(message));
    }

    static Outcome problems(List<String> messages) {
      return new Outcome(false, List.copyOf(messages));
    }
  }

  private final Fetcher fetcher;

  SsoLiveIdpProbe(Fetcher fetcher) {
    this.fetcher = fetcher != null ? fetcher : defaultFetcher();
  }

  /** Production fetcher: no redirects, bounded timeouts, size-capped body read with deadline. */
  static Fetcher defaultFetcher() {
    HttpClient client =
        HttpClient.newBuilder()
            .followRedirects(HttpClient.Redirect.NEVER)
            .connectTimeout(CONNECT_TIMEOUT)
            .build();
    return (url, acceptHeader) -> fetchWith(client, url, acceptHeader);
  }

  private static FetchOutcome fetchWith(HttpClient client, String url, String acceptHeader)
      throws IOException, InterruptedException {
    String safeUrl = requireSafeProbeUrl(url);
    HttpRequest request =
        HttpRequest.newBuilder(URI.create(safeUrl)) // codeql[java/ssrf]
            .timeout(REQUEST_TIMEOUT)
            .header("Accept", acceptHeader)
            .header("User-Agent", "PercussionCMS-SSO-Probe")
            .GET()
            .build();
    HttpResponse<InputStream> response =
        client.send(request, HttpResponse.BodyHandlers.ofInputStream()); // codeql[java/ssrf]
    try (InputStream in = response.body()) {
      byte[] body = readLimited(in, response.statusCode());
      return new FetchOutcome(response.statusCode(), body);
    }
  }

  /**
   * Sink-side guard for the production fetcher: returns the trimmed URL only when {@link
   * SsoIdpConfigAdaptor#isSafeServiceUrl(String)} accepts it, otherwise refuses the fetch before
   * any network call. Centralizing the check here (instead of relying on every caller to
   * validate first) makes {@link #defaultFetcher()} safe by construction; callers still
   * validate for better error messages. CodeQL does not model this custom validator as an SSRF
   * barrier (alerts #2129/#2130) — modeled as a ReturnValue barrier in the local model pack;
   * see suppressions.md.
   */
  static String requireSafeProbeUrl(String url) throws IOException {
    if (!SsoIdpConfigAdaptor.isSafeServiceUrl(url)) {
      throw new IOException("Refusing to probe disallowed URL: " + hostLabel(url));
    }
    return url.trim();
  }

  /**
   * Reads at most {@link #MAX_RESPONSE_BYTES} under a deadline (mirrors {@code
   * SsoOidcLoginService}: the request timeout alone does not bound an {@code ofInputStream} body
   * read). Returns {@code null} when the cap is exceeded so the probe can report it distinctly.
   */
  private static byte[] readLimited(InputStream in, int statusCode)
      throws IOException, InterruptedException {
    ThreadFactory threadFactory =
        runnable -> {
          Thread thread = new Thread(runnable, "sso-live-probe-body-read");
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
      throw new HttpTimeoutException("IdP response body read timed out (HTTP " + statusCode + ")");
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      future.cancel(true);
      closeQuietly(in);
      throw e;
    } catch (ExecutionException e) {
      Throwable cause = e.getCause();
      if (cause instanceof IOException io) {
        throw io;
      }
      throw new IOException("Identity provider response read failed", cause);
    } finally {
      executor.shutdownNow();
    }
  }

  /** @return body bytes, or {@code null} as soon as the size cap is exceeded */
  private static byte[] readUpToLimit(InputStream in) throws IOException {
    byte[] buffer = new byte[8192];
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    int total = 0;
    int read;
    while ((read = in.read(buffer)) != -1) {
      total += read;
      if (total > MAX_RESPONSE_BYTES) {
        return null;
      }
      out.write(buffer, 0, read);
    }
    return out.toByteArray();
  }

  private static void closeQuietly(InputStream in) {
    try {
      in.close();
    } catch (IOException | RuntimeException e) {
      log.debug("SSO live probe response stream close failed: {}", e.getMessage());
    }
  }

  /**
   * Pre-fetch target validation. Returns a problem message, or {@code null} when the target may
   * be probed. Reuses the save-time rule so live mode accepts exactly the URL set the login flows
   * already accept.
   */
  static String validateProbeTarget(String url) {
    if (url == null || url.isBlank()) {
      return "Live check skipped: no endpoint URL is configured for this provider.";
    }
    if (!SsoIdpConfigAdaptor.isSafeServiceUrl(url)) {
      return "Live check rejected: endpoint "
          + hostLabel(url)
          + " is not an allowed https URL (http is allowed only for localhost; embedded"
          + " credentials are rejected). No request was sent.";
    }
    return null;
  }

  /** Scheme/host/port label only — never userinfo, path, query, or credentials. */
  static String hostLabel(String url) {
    if (url == null) {
      return "(configured endpoint)";
    }
    try {
      URI uri = new URI(url.trim());
      if (uri.getScheme() == null || uri.getHost() == null) {
        return "(configured endpoint)";
      }
      StringBuilder label =
          new StringBuilder(uri.getScheme().toLowerCase(Locale.ROOT)).append("://").append(uri.getHost());
      if (uri.getPort() >= 0) {
        label.append(":").append(uri.getPort());
      }
      return label.toString();
    } catch (URISyntaxException e) {
      return "(configured endpoint)";
    }
  }

  /**
   * Probes OIDC discovery at {@code <issuer>/.well-known/openid-configuration}. Reachable only
   * when the document is 2xx JSON whose {@code issuer} matches the configured issuer.
   */
  Outcome probeOidc(String issuer) {
    String targetProblem = validateProbeTarget(issuer);
    if (targetProblem != null) {
      return Outcome.problem(targetProblem);
    }
    String normalizedIssuer = stripTrailingSlash(issuer.trim());
    String discoveryUrl = normalizedIssuer + "/.well-known/openid-configuration";
    // The derived URL inherits the validated issuer origin; re-check anyway (defense in depth).
    String derivedProblem = validateProbeTarget(discoveryUrl);
    if (derivedProblem != null) {
      return Outcome.problem(derivedProblem);
    }
    FetchOutcome fetched;
    try {
      fetched = fetcher.fetch(discoveryUrl, "application/json");
    } catch (HttpTimeoutException e) {
      return Outcome.problem(
          "Live check failed: OIDC discovery at " + hostLabel(discoveryUrl) + " timed out.");
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      return Outcome.problem("Live check failed: OIDC discovery request was interrupted.");
    } catch (IOException e) {
      return Outcome.problem(
          "Live check failed: OIDC discovery at " + hostLabel(discoveryUrl) + " is unreachable.");
    }
    String statusProblem = statusProblem(fetched, hostLabel(discoveryUrl), "OIDC discovery");
    if (statusProblem != null) {
      return Outcome.problem(statusProblem);
    }
    if (fetched.body() == null || fetched.body().length > MAX_RESPONSE_BYTES) {
      return Outcome.problem(
          "Live check failed: OIDC discovery response at "
              + hostLabel(discoveryUrl)
              + " exceeded the size limit.");
    }
    JsonNode discovery;
    try {
      discovery = JSON.readTree(new String(fetched.body(), StandardCharsets.UTF_8));
    } catch (RuntimeException e) {
      return Outcome.problem(
          "Live check failed: OIDC discovery at "
              + hostLabel(discoveryUrl)
              + " did not return a JSON document.");
    }
    if (discovery == null || !discovery.isObject()) {
      return Outcome.problem(
          "Live check failed: OIDC discovery at "
              + hostLabel(discoveryUrl)
              + " did not return a JSON object.");
    }
    String discoveredIssuer = textOrNull(discovery, "issuer");
    if (discoveredIssuer == null
        || !stripTrailingSlash(discoveredIssuer.trim()).equalsIgnoreCase(normalizedIssuer)) {
      return Outcome.problem(
          "Live check failed: OIDC discovery issuer does not match the configured issuer at "
              + hostLabel(discoveryUrl)
              + ".");
    }
    return Outcome.ok(
        "Live check: OIDC discovery document reachable at "
            + hostLabel(discoveryUrl)
            + "; issuer matches the configuration.");
  }

  /**
   * Probes the configured SAML SSO URL with a plain GET. Such endpoints commonly answer 200
   * (login form) or 400 (no SAMLRequest) to a bare GET; either proves the endpoint responded.
   * Redirects (3xx) and server errors (5xx) are failures — sign-in itself never depends on this
   * probe succeeding.
   */
  Outcome probeSaml(String ssoServiceUrl) {
    String targetProblem = validateProbeTarget(ssoServiceUrl);
    if (targetProblem != null) {
      return Outcome.problem(targetProblem);
    }
    String url = ssoServiceUrl.trim();
    FetchOutcome fetched;
    try {
      fetched = fetcher.fetch(url, "text/html,application/xml;q=0.9,*/*;q=0.5");
    } catch (HttpTimeoutException e) {
      return Outcome.problem(
          "Live check failed: SAML SSO endpoint at " + hostLabel(url) + " timed out.");
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      return Outcome.problem("Live check failed: SAML SSO request was interrupted.");
    } catch (IOException e) {
      return Outcome.problem(
          "Live check failed: SAML SSO endpoint at " + hostLabel(url) + " is unreachable.");
    }
    if (fetched.statusCode() >= 300 && fetched.statusCode() < 400) {
      return Outcome.problem(
          "Live check failed: SAML SSO endpoint at "
              + hostLabel(url)
              + " returned a redirect (HTTP "
              + fetched.statusCode()
              + "); redirects are never followed by the probe.");
    }
    if (fetched.statusCode() >= 500) {
      return Outcome.problem(
          "Live check failed: SAML SSO endpoint at "
              + hostLabel(url)
              + " returned HTTP "
              + fetched.statusCode()
              + ".");
    }
    if (fetched.body() == null || fetched.body().length > MAX_RESPONSE_BYTES) {
      return Outcome.problem(
          "Live check failed: SAML SSO response at "
              + hostLabel(url)
              + " exceeded the size limit.");
    }
    return Outcome.ok(
        "Live check: SAML SSO endpoint reachable at "
            + hostLabel(url)
            + " (HTTP "
            + fetched.statusCode()
            + ").");
  }

  /** Shared non-2xx handling for the OIDC probe: redirects are reported, never followed. */
  private static String statusProblem(FetchOutcome fetched, String label, String what) {
    int status = fetched.statusCode();
    if (status >= 300 && status < 400) {
      return "Live check failed: "
          + what
          + " at "
          + label
          + " returned a redirect (HTTP "
          + status
          + "); redirects are never followed by the probe.";
    }
    if (status < 200 || status >= 300) {
      return "Live check failed: " + what + " at " + label + " returned HTTP " + status + ".";
    }
    return null;
  }

  private static String stripTrailingSlash(String value) {
    String result = value;
    while (result.endsWith("/")) {
      result = result.substring(0, result.length() - 1);
    }
    return result;
  }

  private static String textOrNull(JsonNode node, String field) {
    if (node == null || !node.has(field) || !node.get(field).isString()) {
      return null;
    }
    String value = node.get(field).stringValue();
    return value == null || value.isBlank() ? null : value;
  }
}
