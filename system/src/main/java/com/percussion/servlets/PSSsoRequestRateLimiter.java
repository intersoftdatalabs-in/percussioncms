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

import com.percussion.server.PSServer;
import com.percussion.services.auth.PSAuthServiceLocator;
import com.percussion.services.auth.ratelimit.IPSAuthRateLimiter;
import com.percussion.services.auth.ratelimit.impl.PSAuthRateLimiter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Properties;
import java.util.function.Supplier;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/**
 * Abuse-protection rate limits for the public SSO servlet endpoints (#9841, parent #8977):
 *
 * <ul>
 *   <li>per-source-IP budget shared by every OIDC ({@code /auth/sso/*}) and SAML ({@code
 *       /auth/saml/*}) servlet request, and
 *   <li>per-provider budget for the state-allocating / IdP-calling handshake routes only: OIDC
 *       {@code /auth/sso/{providerId}/login} and {@code /callback}, SAML {@code
 *       /auth/saml/{providerId}/login} and {@code /acs}.
 * </ul>
 *
 * <p>Limits are read live from {@code server.properties} on every check (no restart) with safe
 * defaults from {@code system/config/server.properties}; bucket state lives in the shared
 * {@link IPSAuthRateLimiter} bean ({@code sys_authRateLimiter}) so cluster nodes sharing the CMS
 * configuration still use the same accounting contract as login/MFA/SCIM. Exhausted budgets deny
 * the request with HTTP {@code 429 Too Many Requests} and a numeric {@code Retry-After} header;
 * callers run the check before any route handler so a throttled request never creates an HTTP
 * session, stores a pending-login state row, or performs an outbound IdP call.
 *
 * <p>Failure semantics:
 *
 * <ul>
 *   <li>When the shared {@code sys_authRateLimiter} bean cannot be resolved (for example during
 *       partial startup) both SSO servlets fall back to the same node-local {@link
 *       PSAuthRateLimiter} instance so accounting stays shared and protection is never silently
 *       disabled; the bean lookup is retried on later requests so the servlets resume using the
 *       shared Spring bean as soon as it becomes available.
 *   <li>If the limiter itself throws during a check the request is denied (fail-closed), matching
 *       the SSO state store's fail-closed behavior: an unavailable limiting layer must not open an
 *       unauthenticated endpoint to unbounded state allocation or IdP calls.
 * </ul>
 */
final class PSSsoRequestRateLimiter {

  private static final Logger log = LogManager.getLogger(PSSsoRequestRateLimiter.class);

  /** All OIDC and SAML SSO servlet requests allowed per source IP per minute. */
  static final String PROP_REQUESTS_PER_IP_PER_MINUTE =
      "auth.sso.rateLimit.requestsPerIpPerMinute";

  /** OIDC/SAML login + callback handshake requests allowed per provider per minute. */
  static final String PROP_LOGIN_PER_PROVIDER_PER_MINUTE =
      "auth.sso.rateLimit.loginPerProviderPerMinute";

  /**
   * Comma-separated trusted reverse-proxy IP addresses / CIDR ranges used to walk {@code
   * X-Forwarded-For} right-to-left to the first untrusted client address. Empty means the
   * right-most valid X-Forwarded-For hop is trusted when {@code requestBehindProxy=true}.
   */
  static final String PROP_TRUSTED_PROXIES = "auth.sso.rateLimit.trustedProxies";

  static final long DEFAULT_REQUESTS_PER_IP_PER_MINUTE = 60L;
  static final long DEFAULT_LOGIN_PER_PROVIDER_PER_MINUTE = 120L;

  /** The fixed one-minute bucket window; also the numeric {@code Retry-After} value on 429. */
  static final long RETRY_AFTER_SECONDS = 60L;

  /** HTTP 429 Too Many Requests (not exposed by the jakarta.servlet API on this classpath). */
  static final int HTTP_TOO_MANY_REQUESTS = 429;

  private static final Duration WINDOW = Duration.ofMinutes(1);
  private static final String NAMESPACE_IP = "sso_requests_ip";
  private static final String NAMESPACE_PROVIDER_LOGIN = "sso_login_provider";
  private static final String UNKNOWN_KEY = "_unknown";
  private static final java.util.regex.Pattern IPV6_LITERAL_PATTERN =
      java.util.regex.Pattern.compile("[0-9A-Fa-f:.]{2,45}");

  /**
   * Node-local fallback limiter shared by both SSO servlet instances while the Spring {@code
   * sys_authRateLimiter} bean cannot be resolved, so OIDC and SAML keep one shared per-IP +
   * per-provider accounting contract instead of splitting budgets per servlet.
   */
  private static final IPSAuthRateLimiter NODE_LOCAL_FALLBACK_LIMITER = new PSAuthRateLimiter();

  private final Supplier<IPSAuthRateLimiter> limiterSupplier;
  private final Supplier<Properties> serverPropsSupplier;
  private volatile IPSAuthRateLimiter limiter;

  PSSsoRequestRateLimiter(
      Supplier<IPSAuthRateLimiter> limiterSupplier,
      Supplier<Properties> serverPropsSupplier) {
    this.limiterSupplier = limiterSupplier;
    this.serverPropsSupplier = serverPropsSupplier;
  }

  /** Production limiter backed by the shared {@code sys_authRateLimiter} bean. */
  static PSSsoRequestRateLimiter production() {
    return new PSSsoRequestRateLimiter(
        PSAuthServiceLocator::getAuthRateLimiter, PSSsoRequestRateLimiter::serverProperties);
  }

  /**
   * Check the request against both budgets before any handler runs. Returns {@code false} when
   * throttled; the caller must answer HTTP 429 with {@link #writeRateLimitedResponse} and perform
   * no side effects.
   *
   * @param request current servlet request (used for source IP resolution)
   * @param handshakeProviderId provider id when the request targets a state-allocating handshake
   *     route (login/callback/acs), otherwise {@code null} to apply only the per-IP budget
   */
  boolean allow(HttpServletRequest request, String handshakeProviderId) {
    Properties props = readServerProperties();
    String clientIp =
        resolveClientIp(
            request,
            isBehindProxy(request),
            stringProperty(props, PROP_TRUSTED_PROXIES, ""));
    long ipLimit =
        readPositiveLong(props, PROP_REQUESTS_PER_IP_PER_MINUTE, DEFAULT_REQUESTS_PER_IP_PER_MINUTE);
    if (!consume(NAMESPACE_IP, clientIp, ipLimit)) {
      return false;
    }
    if (StringUtils.isBlank(handshakeProviderId)) {
      return true;
    }
    long providerLimit =
        readPositiveLong(
            props, PROP_LOGIN_PER_PROVIDER_PER_MINUTE, DEFAULT_LOGIN_PER_PROVIDER_PER_MINUTE);
    return consume(NAMESPACE_PROVIDER_LOGIN, handshakeProviderId.trim(), providerLimit);
  }

  /**
   * Write the standard throttled response: HTTP 429, numeric {@code Retry-After} seconds, and a
   * fixed JSON body that never echoes request data or IdP details.
   */
  static void writeRateLimitedResponse(HttpServletResponse response) throws IOException {
    response.setStatus(HTTP_TOO_MANY_REQUESTS);
    response.setHeader("Retry-After", Long.toString(RETRY_AFTER_SECONDS));
    response.setContentType("application/json;charset=UTF-8");
    response.getWriter().write("{\"status\":\"rate_limited\"}");
  }

  /** Resolve the source IP (proxy-aware when {@code requestBehindProxy} is enabled). */
  static String resolveClientIp(HttpServletRequest request) {
    if (request == null) {
      return UNKNOWN_KEY;
    }
    return resolveClientIp(
        request,
        isBehindProxy(request),
        stringProperty(serverProperties(), PROP_TRUSTED_PROXIES, ""));
  }

  private static boolean isBehindProxy(HttpServletRequest request) {
    try {
      // Honor the deployment-level requestBehindProxy flag directly: PSServer.isRequestBehindProxy
      // also inspects the request Host header and returns false for backend Host localhost/127.0.0.1,
      // which would collapse every proxied client into one budget key.
      return Boolean.parseBoolean(PSServer.getProperty("requestBehindProxy", "false"));
    } catch (RuntimeException ignored) {
      // Server not initialized or proxy settings unavailable: use the socket peer.
      return false;
    }
  }

  /**
   * Resolve the source IP for a request assuming no configured trusted-proxy chain (uses the
   * right-most valid {@code X-Forwarded-For} hop when behind a proxy).
   */
  static String resolveClientIp(HttpServletRequest request, boolean behindProxy) {
    return resolveClientIp(request, behindProxy, "");
  }

  /**
   * Resolve the source IP for a request, honoring {@code X-Forwarded-For} only when the server is
   * configured behind a trusted proxy ({@code requestBehindProxy=true}).
   *
   * <p>When {@code trustedProxies} lists configured trusted reverse proxies (IP literals or CIDR
   * ranges), the chain is walked from the socket peer right-to-left: each hop matching a trusted
   * proxy is skipped and the first untrusted IP literal is the client, so multiple append-style
   * proxies keep distinct client budgets while attacker-supplied header prefixes are ignored.
   * When the socket peer itself is not a trusted proxy the header is ignored entirely. With an
   * explicitly empty trusted-proxy list the right-most valid header hop is used; a nonempty but
   * malformed list ignores the header and uses the socket peer (fail safe).
   */
  static String resolveClientIp(
      HttpServletRequest request, boolean behindProxy, String trustedProxiesValue) {
    if (request == null) {
      return UNKNOWN_KEY;
    }
    String remoteRaw = StringUtils.defaultIfBlank(request.getRemoteAddr(), UNKNOWN_KEY);
    if (!behindProxy) {
      return remoteRaw;
    }
    if (StringUtils.isBlank(trustedProxiesValue)) {
      // Explicitly empty trusted-proxy configuration: trust the right-most valid forwarded hop.
      String forwarded = forwardedClientIp(request.getHeader("X-Forwarded-For"));
      return forwarded != null ? forwarded : remoteRaw;
    }
    List<ProxyRange> trusted = parseTrustedProxies(trustedProxiesValue);
    if (trusted == null || trusted.isEmpty()) {
      // Nonempty but malformed trusted-proxy configuration: never fall back to trusting forwarded
      // headers; keep the socket peer until the configuration is corrected.
      return remoteRaw;
    }
    String remote = normalizeIpLiteral(remoteRaw);
    if (remote == null || !matchesTrusted(trusted, remote)) {
      // The socket peer is not a configured trusted proxy: ignore client-supplied headers.
      return remoteRaw;
    }
    String client = trustedClientIp(request.getHeader("X-Forwarded-For"), remote, trusted);
    return client != null ? client : remoteRaw;
  }

  private static String trustedClientIp(
      String headerValue, String remoteIp, List<ProxyRange> trusted) {
    String raw = StringUtils.trimToNull(headerValue);
    if (raw == null) {
      return remoteIp;
    }
    String[] hops = raw.split(",");
    String current = remoteIp;
    for (int i = hops.length - 1; i >= 0; i--) {
      String hopRaw = StringUtils.trimToNull(hops[i]);
      String hop = hopRaw == null ? null : normalizeIpLiteral(hopRaw);
      if (hop == null) {
        // Malformed/blank hop: never trust anything to its left; keep the last trusted address.
        return current;
      }
      if (matchesTrusted(trusted, hop)) {
        current = hop;
        continue;
      }
      return hop;
    }
    return current;
  }

  static List<ProxyRange> parseTrustedProxies(String value) {
    if (StringUtils.isBlank(value)) {
      return List.of();
    }
    List<ProxyRange> ranges = new ArrayList<>();
    for (String token : value.split(",")) {
      ProxyRange range = parseProxyRange(token);
      if (range == null) {
        // Any malformed entry invalidates the whole list so header trust fails safe.
        return null;
      }
      ranges.add(range);
    }
    return ranges;
  }

  private static ProxyRange parseProxyRange(String token) {
    String entry = StringUtils.trimToNull(token);
    if (entry == null) {
      return null;
    }
    int slash = entry.indexOf('/');
    String ipPart = slash < 0 ? entry : entry.substring(0, slash);
    String prefixPart = slash < 0 ? null : entry.substring(slash + 1);
    String literal = normalizeIpLiteral(ipPart);
    if (literal == null) {
      return null;
    }
    byte[] address = ipLiteralBytes(literal);
    if (address == null) {
      return null;
    }
    int maxBits = address.length * 8;
    int prefix = maxBits;
    if (prefixPart != null) {
      if (prefixPart.isEmpty() || prefixPart.length() > 3 || !allDigits(prefixPart)) {
        return null;
      }
      prefix = Integer.parseInt(prefixPart);
      if (prefix < 0 || prefix > maxBits) {
        return null;
      }
    }
    return new ProxyRange(address, prefix);
  }

  private static boolean matchesTrusted(List<ProxyRange> trusted, String ip) {
    byte[] address = ipLiteralBytes(ip);
    if (address == null) {
      return false;
    }
    for (ProxyRange range : trusted) {
      if (range.matches(address)) {
        return true;
      }
    }
    return false;
  }

  private static byte[] ipLiteralBytes(String value) {
    String literal = normalizeIpLiteral(value);
    if (literal == null) {
      return null;
    }
    try {
      return InetAddress.getByName(literal).getAddress();
    } catch (UnknownHostException e) {
      return null;
    }
  }

  private static boolean allDigits(String value) {
    for (int i = 0; i < value.length(); i++) {
      if (!Character.isDigit(value.charAt(i))) {
        return false;
      }
    }
    return true;
  }

  private record ProxyRange(byte[] network, int prefixBits) {
    boolean matches(byte[] address) {
      if (address == null || address.length != network.length) {
        return false;
      }
      int fullBytes = prefixBits / 8;
      for (int i = 0; i < fullBytes; i++) {
        if (address[i] != network[i]) {
          return false;
        }
      }
      int remaining = prefixBits % 8;
      if (remaining == 0) {
        return true;
      }
      int mask = 0xFF << (8 - remaining);
      return (address[fullBytes] & mask) == (network[fullBytes] & mask);
    }
  }

  /**
   * Extract the trusted client address from an {@code X-Forwarded-For} chain. A trusted reverse
   * proxy appends the peer it observed at the <em>right</em> end of the header (whether it appends
   * or replaces the header), so only the right-most IP-literal hop is accepted — an
   * attacker-supplied prefix cannot rotate the rate-limit budget key. Returns {@code null} when no
   * hop is a valid IP literal.
   */
  static String forwardedClientIp(String headerValue) {
    String raw = StringUtils.trimToNull(headerValue);
    if (raw == null) {
      return null;
    }
    String[] hops = raw.split(",");
    String last = hops.length == 0 ? null : StringUtils.trimToNull(hops[hops.length - 1]);
    return last == null ? null : normalizeIpLiteral(last);
  }

  private static String normalizeIpLiteral(String value) {
    if (StringUtils.isBlank(value) || value.length() > 47) {
      return null;
    }
    String candidate = value.trim();
    if (candidate.startsWith("[") && candidate.endsWith("]") && candidate.length() > 2) {
      candidate = candidate.substring(1, candidate.length() - 1);
    }
    if (candidate.isEmpty() || candidate.length() > 45) {
      return null;
    }
    if (candidate.indexOf(':') >= 0) {
      return isIpv6Literal(candidate) ? candidate : null;
    }
    return isIpv4Literal(candidate) ? candidate : null;
  }

  private static boolean isIpv6Literal(String candidate) {
    return countChar(candidate, ':') >= 2 && IPV6_LITERAL_PATTERN.matcher(candidate).matches();
  }

  private static boolean isIpv4Literal(String candidate) {
    String[] parts = candidate.split("\\.", -1);
    if (parts.length != 4) {
      return false;
    }
    for (String part : parts) {
      if (!isIpv4Octet(part)) {
        return false;
      }
    }
    return true;
  }

  private static boolean isIpv4Octet(String part) {
    if (part.isEmpty() || part.length() > 3) {
      return false;
    }
    for (int i = 0; i < part.length(); i++) {
      if (!Character.isDigit(part.charAt(i))) {
        return false;
      }
    }
    return Integer.parseInt(part) <= 255;
  }

  private static int countChar(String value, char target) {
    int count = 0;
    for (int i = 0; i < value.length(); i++) {
      if (value.charAt(i) == target) {
        count++;
      }
    }
    return count;
  }

  private boolean consume(String namespace, String key, long limit) {
    IPSAuthRateLimiter current;
    try {
      current = limiter();
    } catch (RuntimeException e) {
      log.warn("SSO request rate limiter unavailable; failing closed: {}", e.getMessage());
      return false;
    }
    try {
      return current.tryConsume(namespace, key, limit, WINDOW);
    } catch (RuntimeException e) {
      log.warn("SSO request rate limit check failed; failing closed: {}", e.getMessage());
      return false;
    }
  }

  private IPSAuthRateLimiter limiter() {
    IPSAuthRateLimiter current = limiter;
    if (current != null) {
      return current;
    }
    try {
      IPSAuthRateLimiter resolved = limiterSupplier.get();
      if (resolved != null) {
        limiter = resolved;
        return resolved;
      }
    } catch (RuntimeException e) {
      log.debug(
          "SSO request rate limiter bean unavailable; using the shared node-local limiter: {}",
          e.getMessage());
    }
    // Not cached: the bean lookup is retried on later requests so both servlets move onto the
    // shared Spring bean as soon as it resolves, while sharing this fallback in the meantime.
    return NODE_LOCAL_FALLBACK_LIMITER;
  }

  private Properties readServerProperties() {
    try {
      Properties props = serverPropsSupplier.get();
      return props != null ? props : new Properties();
    } catch (RuntimeException e) {
      log.debug("Unable to read server.properties for SSO rate limits: {}", e.getMessage());
      return new Properties();
    }
  }

  private static Properties serverProperties() {
    try {
      Properties props = PSServer.getServerProps();
      return props != null ? props : new Properties();
    } catch (RuntimeException e) {
      log.debug("Unable to read server.properties for SSO rate limits: {}", e.getMessage());
      return new Properties();
    }
  }

  private static long readPositiveLong(Properties props, String key, long defaultValue) {
    if (props == null) {
      return defaultValue;
    }
    String raw = StringUtils.trimToNull(props.getProperty(key));
    if (raw == null) {
      return defaultValue;
    }
    try {
      long parsed = Long.parseLong(raw);
      return parsed > 0 ? parsed : defaultValue;
    } catch (NumberFormatException e) {
      return defaultValue;
    }
  }

  private static String stringProperty(Properties props, String key, String defaultValue) {
    if (props == null) {
      return defaultValue;
    }
    String raw = props.getProperty(key);
    return raw != null ? raw.trim() : defaultValue;
  }
}
