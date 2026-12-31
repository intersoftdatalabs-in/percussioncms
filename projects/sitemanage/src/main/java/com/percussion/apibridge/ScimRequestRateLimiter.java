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

import com.percussion.rest.scim.ScimException;
import com.percussion.server.PSRequest;
import com.percussion.server.PSServer;
import com.percussion.services.auth.PSAuthServiceLocator;
import com.percussion.services.auth.ratelimit.IPSAuthRateLimiter;
import com.percussion.services.auth.ratelimit.impl.PSAuthRateLimiter;
import com.percussion.servlets.PSSecurityFilter;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Duration;
import java.util.Locale;
import java.util.Properties;
import java.util.function.Supplier;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/**
 * Abuse-protection rate limits for the SCIM 2.0 provisioning surface (#9708, parent #8977):
 *
 * <ul>
 *   <li>per-source-IP budget for failed bearer authentication attempts (401 flooding),
 *   <li>per-token request throughput budget for valid bearer requests,
 *   <li>an optional stricter per-token budget for {@code POST /scim/v2/Bulk} requests.
 * </ul>
 *
 * <p>Limits are read from {@code server.properties} on every check (live, no restart) with safe
 * defaults; bucket state lives in the shared {@link IPSAuthRateLimiter} bean. When a budget is
 * exhausted the limiter throws a {@link ScimException} carrying HTTP 429 and the {@code
 * Retry-After} window in seconds, so the resources serialize the standard RFC 7644 error body plus
 * the {@code Retry-After} header.
 */
final class ScimRequestRateLimiter {

  private static final Logger log = LogManager.getLogger(ScimRequestRateLimiter.class);

  /** Failed bearer authentication attempts allowed per source IP per minute. */
  static final String PROP_FAILED_AUTH_PER_IP = "auth.scim.rateLimit.failedAuthPerIpPerMinute";

  /** Valid bearer requests allowed per token per minute. */
  static final String PROP_REQUESTS_PER_TOKEN = "auth.scim.rateLimit.requestsPerTokenPerMinute";

  /** Valid {@code POST /scim/v2/Bulk} requests allowed per token per minute. */
  static final String PROP_BULK_PER_TOKEN = "auth.scim.rateLimit.bulkPerTokenPerMinute";

  static final long DEFAULT_FAILED_AUTH_PER_IP = 20L;
  static final long DEFAULT_REQUESTS_PER_TOKEN = 600L;
  static final long DEFAULT_BULK_PER_TOKEN = 60L;

  /** The fixed one-minute bucket window; also the {@code Retry-After} value on HTTP 429. */
  static final long RETRY_AFTER_SECONDS = 60L;

  private static final String BULK_PATH_SUFFIX = "/scim/v2/bulk";
  private static final String UNKNOWN_KEY = "_unknown";

  private final Supplier<IPSAuthRateLimiter> limiterSupplier;
  private final Supplier<Properties> serverPropsSupplier;
  private final Supplier<String> clientIpSupplier;
  private final Supplier<String> requestPathSupplier;
  private volatile IPSAuthRateLimiter limiter;

  ScimRequestRateLimiter(
      Supplier<IPSAuthRateLimiter> limiterSupplier,
      Supplier<Properties> serverPropsSupplier,
      Supplier<String> clientIpSupplier,
      Supplier<String> requestPathSupplier) {
    this.limiterSupplier = limiterSupplier;
    this.serverPropsSupplier = serverPropsSupplier;
    this.clientIpSupplier = clientIpSupplier;
    this.requestPathSupplier = requestPathSupplier;
  }

  /** Production limiter backed by the shared {@code sys_authRateLimiter} bean. */
  static ScimRequestRateLimiter production() {
    return new ScimRequestRateLimiter(
        PSAuthServiceLocator::getAuthRateLimiter,
        ScimRequestRateLimiter::serverProperties,
        ScimRequestRateLimiter::resolveCurrentClientIp,
        ScimRequestRateLimiter::resolveCurrentRequestPath);
  }

  /**
   * Default limiter for adaptor instances built outside Spring (unit tests): real Bucket4j
   * bucket semantics with default {@code server.properties} limits and no servlet request.
   */
  static ScimRequestRateLimiter inMemory() {
    return new ScimRequestRateLimiter(
        PSAuthRateLimiter::new, Properties::new, () -> UNKNOWN_KEY, () -> "");
  }

  /**
   * Consume one failed-authentication token for the current source IP; throws a 429 {@link
   * ScimException} with {@code Retry-After} once the per-IP budget is exhausted.
   */
  void recordFailedAuth() {
    long limit = readPositiveLong(PROP_FAILED_AUTH_PER_IP, DEFAULT_FAILED_AUTH_PER_IP);
    String ip = StringUtils.defaultIfBlank(clientIpSupplier.get(), UNKNOWN_KEY).trim();
    if (!limiter().tryConsume("scim_auth_fail_ip", ip, limit, Duration.ofMinutes(1))) {
      throw ScimException.rateLimited(
          RETRY_AFTER_SECONDS,
          "Too many failed SCIM authentication attempts from this address; retry later.");
    }
  }

  /**
   * Consume one request token for the authenticated token id (and the stricter Bulk budget when the
   * current request targets {@code POST /scim/v2/Bulk}); throws a 429 {@link ScimException} with
   * {@code Retry-After} once a budget is exhausted.
   */
  void checkTokenRequest(String tokenId) {
    String key = StringUtils.defaultIfBlank(tokenId, UNKNOWN_KEY);
    long limit = readPositiveLong(PROP_REQUESTS_PER_TOKEN, DEFAULT_REQUESTS_PER_TOKEN);
    if (!limiter().tryConsume("scim_token", key, limit, Duration.ofMinutes(1))) {
      throw ScimException.rateLimited(
          RETRY_AFTER_SECONDS,
          "SCIM request rate limit exceeded for this bearer token; retry later.");
    }
    if (isBulkRequest()) {
      long bulkLimit = readPositiveLong(PROP_BULK_PER_TOKEN, DEFAULT_BULK_PER_TOKEN);
      if (!limiter().tryConsume("scim_bulk_token", key, bulkLimit, Duration.ofMinutes(1))) {
        throw ScimException.rateLimited(
            RETRY_AFTER_SECONDS,
            "SCIM bulk request rate limit exceeded for this bearer token; retry later.");
      }
    }
  }

  private boolean isBulkRequest() {
    String path = requestPathSupplier.get();
    if (path == null) {
      return false;
    }
    int query = path.indexOf('?');
    String normalized =
        (query >= 0 ? path.substring(0, query) : path).trim().toLowerCase(Locale.ROOT);
    while (normalized.endsWith("/")) {
      normalized = normalized.substring(0, normalized.length() - 1);
    }
    return normalized.endsWith(BULK_PATH_SUFFIX);
  }

  private IPSAuthRateLimiter limiter() {
    IPSAuthRateLimiter current = limiter;
    if (current == null) {
      current = limiterSupplier.get();
      limiter = current;
    }
    return current;
  }

  private long readPositiveLong(String key, long defaultValue) {
    Properties props = serverPropsSupplier.get();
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

  private static Properties serverProperties() {
    try {
      Properties props = PSServer.getServerProps();
      return props != null ? props : new Properties();
    } catch (RuntimeException e) {
      log.debug("Unable to read server.properties for SCIM rate limits: {}", e.getMessage());
      return new Properties();
    }
  }

  /** Resolve the client IP of the current CMS request, mirroring auth/MFA proxy handling. */
  static String resolveCurrentClientIp() {
    try {
      PSRequest psReq = PSSecurityFilter.getCurrentRequest();
      HttpServletRequest req = psReq != null ? psReq.getServletRequest() : null;
      if (req == null) {
        return UNKNOWN_KEY;
      }
      if (PSServer.getServerProps() != null && PSServer.isRequestBehindProxy(req)) {
        String forwarded = StringUtils.trimToNull(req.getHeader("X-Forwarded-For"));
        if (forwarded != null) {
          int comma = forwarded.indexOf(',');
          String first = comma > 0 ? forwarded.substring(0, comma).trim() : forwarded;
          if (!first.isEmpty()) {
            return first;
          }
        }
      }
      return StringUtils.defaultIfBlank(req.getRemoteAddr(), UNKNOWN_KEY);
    } catch (RuntimeException e) {
      return UNKNOWN_KEY;
    }
  }

  /** Path of the current CMS request (including the context path), or empty when unavailable. */
  static String resolveCurrentRequestPath() {
    try {
      PSRequest psReq = PSSecurityFilter.getCurrentRequest();
      HttpServletRequest req = psReq != null ? psReq.getServletRequest() : null;
      if (req == null) {
        return "";
      }
      return StringUtils.defaultString(req.getRequestURI());
    } catch (RuntimeException e) {
      return "";
    }
  }
}
