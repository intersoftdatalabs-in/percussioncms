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

package com.percussion.servlets;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.services.auth.ratelimit.IPSAuthRateLimiter;
import com.percussion.services.auth.ratelimit.impl.PSAuthRateLimiter;
import java.util.Properties;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

/** SSO servlet request rate limiting budgets and 429 response (#9841). */
@Tag("UnitTest")
class PSSsoRequestRateLimiterTest {

  private static MockHttpServletRequest requestFrom(String remoteAddr) {
    MockHttpServletRequest req = new MockHttpServletRequest("GET", "/auth/sso/corp/login");
    req.setRemoteAddr(remoteAddr);
    return req;
  }

  private static PSSsoRequestRateLimiter limiter(
      IPSAuthRateLimiter buckets, Properties props) {
    return new PSSsoRequestRateLimiter(() -> buckets, () -> props);
  }

  @Test
  void perIpBudgetDeniesAfterLimitAndAllowsAnotherIp() {
    Properties props = new Properties();
    props.setProperty(PSSsoRequestRateLimiter.PROP_REQUESTS_PER_IP_PER_MINUTE, "2");
    PSSsoRequestRateLimiter rateLimiter = limiter(new PSAuthRateLimiter(), props);

    assertTrue(rateLimiter.allow(requestFrom("203.0.113.7"), null));
    assertTrue(rateLimiter.allow(requestFrom("203.0.113.7"), null));
    assertFalse(rateLimiter.allow(requestFrom("203.0.113.7"), null));
    // A different source IP keeps its own budget.
    assertTrue(rateLimiter.allow(requestFrom("198.51.100.4"), null));
  }

  @Test
  void perProviderBudgetIsSharedAcrossIpsForTheSameProvider() {
    Properties props = new Properties();
    props.setProperty(PSSsoRequestRateLimiter.PROP_REQUESTS_PER_IP_PER_MINUTE, "100");
    props.setProperty(PSSsoRequestRateLimiter.PROP_LOGIN_PER_PROVIDER_PER_MINUTE, "2");
    PSSsoRequestRateLimiter rateLimiter = limiter(new PSAuthRateLimiter(), props);

    assertTrue(rateLimiter.allow(requestFrom("203.0.113.7"), "corp"));
    assertTrue(rateLimiter.allow(requestFrom("198.51.100.4"), "corp"));
    assertFalse(rateLimiter.allow(requestFrom("192.0.2.9"), "corp"));
    // Another provider still has its own handshake budget from any IP.
    assertTrue(rateLimiter.allow(requestFrom("192.0.2.9"), "other"));
    // Routes without a handshake provider id only consume the per-IP budget.
    assertTrue(rateLimiter.allow(requestFrom("192.0.2.9"), null));
  }

  @Test
  void invalidOrNonPositiveLimitsFallBackToDefaults() {
    Properties props = new Properties();
    props.setProperty(PSSsoRequestRateLimiter.PROP_REQUESTS_PER_IP_PER_MINUTE, "0");
    PSSsoRequestRateLimiter rateLimiter = limiter(new PSAuthRateLimiter(), props);

    for (int i = 0; i < PSSsoRequestRateLimiter.DEFAULT_REQUESTS_PER_IP_PER_MINUTE; i++) {
      assertTrue(rateLimiter.allow(requestFrom("203.0.113.7"), null), "request " + i);
    }
    assertFalse(rateLimiter.allow(requestFrom("203.0.113.7"), null));

    Properties junk = new Properties();
    junk.setProperty(PSSsoRequestRateLimiter.PROP_REQUESTS_PER_IP_PER_MINUTE, "not-a-number");
    junk.setProperty(PSSsoRequestRateLimiter.PROP_LOGIN_PER_PROVIDER_PER_MINUTE, "-3");
    PSSsoRequestRateLimiter junkLimiter = limiter(new PSAuthRateLimiter(), junk);
    assertTrue(junkLimiter.allow(requestFrom("203.0.113.8"), "corp"));
  }

  @Test
  void missingSharedLimiterBeanFallsBackToSharedNodeLocalLimiter() {
    Properties props = new Properties();
    props.setProperty(PSSsoRequestRateLimiter.PROP_REQUESTS_PER_IP_PER_MINUTE, "1");
    PSSsoRequestRateLimiter first =
        new PSSsoRequestRateLimiter(
            () -> {
              throw new IllegalStateException("no Spring context");
            },
            () -> props);
    PSSsoRequestRateLimiter second =
        new PSSsoRequestRateLimiter(
            () -> {
              throw new IllegalStateException("no Spring context");
            },
            () -> props);

    // Both servlet instances share the same node-local fallback accounting.
    assertTrue(first.allow(requestFrom("203.0.113.77"), null));
    assertFalse(second.allow(requestFrom("203.0.113.77"), null));
  }

  @Test
  void transientBeanLookupFailureRecoversToSharedBeanOnceAvailable() {
    Properties props = new Properties();
    props.setProperty(PSSsoRequestRateLimiter.PROP_REQUESTS_PER_IP_PER_MINUTE, "1");
    java.util.concurrent.atomic.AtomicReference<IPSAuthRateLimiter> bean =
        new java.util.concurrent.atomic.AtomicReference<>();
    PSSsoRequestRateLimiter rateLimiter =
        new PSSsoRequestRateLimiter(
            () -> {
              IPSAuthRateLimiter current = bean.get();
              if (current == null) {
                throw new IllegalStateException("Spring context still initializing");
              }
              return current;
            },
            () -> props);

    // While the bean is unresolved the shared node-local fallback enforces the budget.
    assertTrue(rateLimiter.allow(requestFrom("203.0.113.78"), null));
    assertFalse(rateLimiter.allow(requestFrom("203.0.113.78"), null));

    // Once the bean resolves, its fresh shared buckets are used immediately.
    bean.set(new PSAuthRateLimiter());
    assertTrue(rateLimiter.allow(requestFrom("203.0.113.78"), null));
    assertFalse(rateLimiter.allow(requestFrom("203.0.113.78"), null));
  }

  @Test
  void limiterFailureFailsClosed() {
    IPSAuthRateLimiter broken = mock(IPSAuthRateLimiter.class);
    when(broken.tryConsume(anyString(), anyString(), anyLong(), any()))
        .thenThrow(new IllegalStateException("bucket store down"));
    PSSsoRequestRateLimiter rateLimiter = limiter(broken, new Properties());

    assertFalse(rateLimiter.allow(requestFrom("203.0.113.7"), "corp"));
  }

  @Test
  void rateLimitedResponseIs429WithNumericRetryAfterAndFixedJson() throws Exception {
    MockHttpServletResponse res = new MockHttpServletResponse();

    PSSsoRequestRateLimiter.writeRateLimitedResponse(res);

    assertEquals(429, res.getStatus());
    String retryAfter = res.getHeader("Retry-After");
    assertEquals(Long.toString(PSSsoRequestRateLimiter.RETRY_AFTER_SECONDS), retryAfter);
    assertTrue(Long.parseLong(retryAfter) > 0);
    assertTrue(res.getContentType().startsWith("application/json"));
    assertEquals("{\"status\":\"rate_limited\"}", res.getContentAsString());
  }

  @Test
  void clientIpFallsBackToRemoteAddressAndUnknownWhenAbsent() {
    assertEquals("203.0.113.7", PSSsoRequestRateLimiter.resolveClientIp(requestFrom("203.0.113.7")));
    assertEquals("_unknown", PSSsoRequestRateLimiter.resolveClientIp(null));
  }

  @Test
  void forwardedClientIpTrustsOnlyRightmostIpLiteral() {
    // Append-style proxy: attacker-supplied left prefix cannot rotate the budget key.
    assertEquals(
        "203.0.113.50", PSSsoRequestRateLimiter.forwardedClientIp("198.51.100.9, 203.0.113.50"));
    // Replace-style proxy single hop.
    assertEquals("203.0.113.50", PSSsoRequestRateLimiter.forwardedClientIp("203.0.113.50"));
    // Multi-hop chain: nearest trusted proxy's appended hop wins.
    assertEquals(
        "203.0.113.50",
        PSSsoRequestRateLimiter.forwardedClientIp("10.0.0.1, 192.0.2.4, 203.0.113.50"));
    // IPv6 literal (bracketed or bare) is normalized and accepted.
    assertEquals("2001:db8::1", PSSsoRequestRateLimiter.forwardedClientIp("2001:db8::1"));
    assertEquals("2001:db8::1", PSSsoRequestRateLimiter.forwardedClientIp("[2001:db8::1]"));
    // Non-IP hostnames / junk never become budget keys.
    assertEquals(null, PSSsoRequestRateLimiter.forwardedClientIp("evil.example.com"));
    assertEquals(null, PSSsoRequestRateLimiter.forwardedClientIp("203.0.113.7, evil.example.com"));
    assertEquals(null, PSSsoRequestRateLimiter.forwardedClientIp(" "));
    assertEquals(null, PSSsoRequestRateLimiter.forwardedClientIp("999.1.1.1"));
  }

  @Test
  void resolveClientIpUsesForwardedHeaderOnlyBehindProxy() {
    MockHttpServletRequest req = requestFrom("127.0.0.1");
    req.addHeader("X-Forwarded-For", "198.51.100.9, 203.0.113.50");

    // Not behind a proxy: spoofed header is ignored, socket peer is the key.
    assertEquals("127.0.0.1", PSSsoRequestRateLimiter.resolveClientIp(req, false));
    // Behind a proxy: right-most appended hop is the key.
    assertEquals("203.0.113.50", PSSsoRequestRateLimiter.resolveClientIp(req, true));

    MockHttpServletRequest junkHeader = requestFrom("127.0.0.1");
    junkHeader.addHeader("X-Forwarded-For", "evil.example.com");
    assertEquals("127.0.0.1", PSSsoRequestRateLimiter.resolveClientIp(junkHeader, true));
  }

  private static MockHttpServletRequest withForwarded(String remoteAddr, String forwardedFor) {
    MockHttpServletRequest req = requestFrom(remoteAddr);
    req.addHeader("X-Forwarded-For", forwardedFor);
    return req;
  }

  @Test
  void trustedProxyChainWalksRightToLeftToDistinctClients() {
    String trusted = "10.0.0.0/8, 192.168.1.10";
    // Two clients behind LB (10.0.0.7) and Apache (192.168.1.10): each keeps its own budget key
    // while an attacker-supplied left prefix is ignored.
    assertEquals(
        "203.0.113.5",
        PSSsoRequestRateLimiter.resolveClientIp(
            withForwarded("192.168.1.10", "198.51.100.99, 203.0.113.5, 10.0.0.7"), true, trusted));
    assertEquals(
        "203.0.113.6",
        PSSsoRequestRateLimiter.resolveClientIp(
            withForwarded("192.168.1.10", "203.0.113.6, 10.0.0.7"), true, trusted));
  }

  @Test
  void trustedProxyResolutionRejectsUntrustedPeerAndMalformedHops() {
    // Socket peer not in the configured trusted-proxy list: headers are ignored entirely.
    assertEquals(
        "127.0.0.1",
        PSSsoRequestRateLimiter.resolveClientIp(
            withForwarded("127.0.0.1", "203.0.113.5"), true, "10.0.0.0/8"));
    // Right-most hop is not an IP literal: stop at the last trusted address, never spoof prefix.
    assertEquals(
        "10.0.0.2",
        PSSsoRequestRateLimiter.resolveClientIp(
            withForwarded("10.0.0.2", "203.0.113.5, evil.example.com"), true, "10.0.0.0/8"));
    // Blank middle hop stops the walk at the trusted proxy address.
    assertEquals(
        "10.0.0.7",
        PSSsoRequestRateLimiter.resolveClientIp(
            withForwarded("10.0.0.2", "203.0.113.5, , 10.0.0.7"), true, "10.0.0.0/8"));
  }

  @Test
  void ipv4MappedProxyCidrUsesTheParsedFourBytePrefixLength() {
    // InetAddress parses ::ffff:10.0.0.0 to a 4-byte IPv4 address, so /24 is valid and /120 is
    // invalid (matching ConfigurationCatalog validation) and never silently drops the list.
    assertEquals(
        "203.0.113.5",
        PSSsoRequestRateLimiter.resolveClientIp(
            withForwarded("10.0.0.1", "203.0.113.5, ::ffff:10.0.0.7"), true, "::ffff:10.0.0.0/24"));
    assertEquals(
        "10.0.0.1",
        PSSsoRequestRateLimiter.resolveClientIp(
            withForwarded("10.0.0.1", "203.0.113.5, ::ffff:10.0.0.7"), true, "::ffff:10.0.0.0/120"));
  }

  @Test
  void invalidTrustedProxyConfigurationNeverTrustsForwardedHeaders() {
    // All-invalid list (e.g. malformed IPv6 literal accepted by nothing at runtime): fail safe.
    assertEquals(
        "127.0.0.1",
        PSSsoRequestRateLimiter.resolveClientIp(
            withForwarded("127.0.0.1", "203.0.113.5"), true, "2001:db8:::1"));
    // Mixed valid + invalid list is treated as malformed, not partially trusted.
    assertEquals(
        "127.0.0.1",
        PSSsoRequestRateLimiter.resolveClientIp(
            withForwarded("127.0.0.1", "203.0.113.5"), true, "10.0.0.0/8, bad-entry"));
  }

  @Test
  void trustedProxyEntriesSupportSingleHostsAndIpv6Ranges() {
    assertEquals(
        "203.0.113.5",
        PSSsoRequestRateLimiter.resolveClientIp(
            withForwarded("10.0.0.1", "203.0.113.5, 10.0.0.1"), true, "10.0.0.1"));
    assertEquals(
        "2001:db8::5",
        PSSsoRequestRateLimiter.resolveClientIp(
            withForwarded("fe80::1", "2001:db8::5, fd00::2"), true, "fc00::/7, fe80::/10"));
  }
}
