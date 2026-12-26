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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.apibridge.SsoLiveIdpProbe.FetchOutcome;
import java.io.IOException;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * SSRF-safety contract of the live IdP probe (#9123): only stored https endpoints are fetched,
 * redirects are rejected (never followed), plain-http non-loopback and credential-bearing URLs
 * are refused before any network call, and failures are reported without echoing bodies.
 */
@Tag("UnitTest")
class SsoLiveIdpProbeTest {

  private static FetchOutcome json(int status, String body) {
    return new FetchOutcome(status, body.getBytes(StandardCharsets.UTF_8));
  }

  private static String onlyMessage(SsoLiveIdpProbe.Outcome outcome) {
    assertEquals(1, outcome.messages().size());
    return outcome.messages().get(0);
  }

  @Test
  void validateProbeTargetAcceptsHttpsAndLoopbackHttpOnly() {
    assertNull(SsoLiveIdpProbe.validateProbeTarget("https://idp.example.com"));
    assertNull(SsoLiveIdpProbe.validateProbeTarget("http://localhost:8180"));
    assertNull(SsoLiveIdpProbe.validateProbeTarget("http://127.0.0.1:8180/mock"));

    assertTrue(
        SsoLiveIdpProbe.validateProbeTarget("http://idp.example.com/sso").contains("rejected"));
    assertTrue(
        SsoLiveIdpProbe.validateProbeTarget("https://user:secret@idp.example.com/")
            .contains("rejected"));
    assertTrue(SsoLiveIdpProbe.validateProbeTarget("").contains("skipped"));
    assertTrue(SsoLiveIdpProbe.validateProbeTarget(null).contains("skipped"));
  }

  @Test
  void requireSafeProbeUrlAcceptsHttpsAndLoopbackHttpOnly() throws IOException {
    assertEquals(
        "https://idp.example.com", SsoLiveIdpProbe.requireSafeProbeUrl("https://idp.example.com"));
    assertEquals(
        "http://localhost:8180", SsoLiveIdpProbe.requireSafeProbeUrl("http://localhost:8180"));
    assertEquals(
        "https://idp.example.com",
        SsoLiveIdpProbe.requireSafeProbeUrl("  https://idp.example.com  "));

    assertThrows(
        IOException.class,
        () -> SsoLiveIdpProbe.requireSafeProbeUrl("http://idp.example.com/sso"));
    assertThrows(
        IOException.class,
        () -> SsoLiveIdpProbe.requireSafeProbeUrl("https://user:secret@idp.example.com/"));
    assertThrows(
        IOException.class, () -> SsoLiveIdpProbe.requireSafeProbeUrl("file:///etc/passwd"));
    assertThrows(IOException.class, () -> SsoLiveIdpProbe.requireSafeProbeUrl(null));
  }

  @Test
  void defaultFetcherRefusesDisallowedUrlBeforeAnyNetworkCall() {
    // Pre-fix the file: URL reached HttpClient.send and failed with IllegalArgumentException
    // (unsupported scheme); the sink-side guard must refuse with IOException first.
    SsoLiveIdpProbe.Fetcher fetcher = SsoLiveIdpProbe.defaultFetcher();
    assertThrows(
        IOException.class, () -> fetcher.fetch("file:///etc/passwd", "application/json"));
  }

  @Test
  void hostLabelNeverEchoesCredentialsPathOrQuery() {
    assertEquals(
        "https://idp.example.com:8443",
        SsoLiveIdpProbe.hostLabel("https://user:secret@idp.example.com:8443/sso?x=1"));
    assertEquals("(configured endpoint)", SsoLiveIdpProbe.hostLabel("not a url"));
  }

  @Test
  void oidcProbeSucceedsWhenDiscoveryIssuerMatches() {
    AtomicReference<String> requestedUrl = new AtomicReference<>();
    SsoLiveIdpProbe probe =
        new SsoLiveIdpProbe(
            (url, accept) -> {
              requestedUrl.set(url);
              return json(200, "{\"issuer\":\"https://idp.example.com\"}");
            });

    SsoLiveIdpProbe.Outcome outcome = probe.probeOidc("https://idp.example.com/");

    assertTrue(outcome.reachable());
    assertEquals(
        "https://idp.example.com/.well-known/openid-configuration", requestedUrl.get());
    assertTrue(onlyMessage(outcome).contains("reachable"));
    assertTrue(onlyMessage(outcome).contains("issuer matches"));
  }

  @Test
  void oidcProbeRejectsRedirectWithoutFollowingIt() {
    AtomicInteger calls = new AtomicInteger();
    SsoLiveIdpProbe probe =
        new SsoLiveIdpProbe(
            (url, accept) -> {
              calls.incrementAndGet();
              return json(302, "");
            });

    SsoLiveIdpProbe.Outcome outcome = probe.probeOidc("https://idp.example.com");

    assertFalse(outcome.reachable());
    assertEquals(1, calls.get(), "a redirect must be reported, never followed to a second host");
    assertTrue(onlyMessage(outcome).contains("redirect"));
  }

  @Test
  void oidcProbeRefusesNonHttpsAndCredentialUrlsBeforeFetching() {
    AtomicInteger calls = new AtomicInteger();
    SsoLiveIdpProbe probe =
        new SsoLiveIdpProbe(
            (url, accept) -> {
              calls.incrementAndGet();
              return json(200, "{}");
            });

    assertFalse(probe.probeOidc("http://idp.example.com").reachable());
    assertFalse(probe.probeOidc("https://user:secret@idp.example.com").reachable());
    assertEquals(0, calls.get(), "rejected targets must never reach the network");
  }

  @Test
  void oidcProbeFailsClosedOnMismatchMalformedAndErrorStatuses() {
    SsoLiveIdpProbe mismatch =
        new SsoLiveIdpProbe(
            (url, accept) -> json(200, "{\"issuer\":\"https://evil.example.com\"}"));
    SsoLiveIdpProbe.Outcome mismatchOutcome = mismatch.probeOidc("https://idp.example.com");
    assertFalse(mismatchOutcome.reachable());
    assertTrue(onlyMessage(mismatchOutcome).contains("does not match"));

    SsoLiveIdpProbe malformed = new SsoLiveIdpProbe((url, accept) -> json(200, "not-json"));
    SsoLiveIdpProbe.Outcome malformedOutcome = malformed.probeOidc("https://idp.example.com");
    assertFalse(malformedOutcome.reachable());
    assertTrue(onlyMessage(malformedOutcome).contains("JSON"));

    SsoLiveIdpProbe notFound = new SsoLiveIdpProbe((url, accept) -> json(404, ""));
    SsoLiveIdpProbe.Outcome notFoundOutcome = notFound.probeOidc("https://idp.example.com");
    assertFalse(notFoundOutcome.reachable());
    assertTrue(onlyMessage(notFoundOutcome).contains("404"));

    SsoLiveIdpProbe oversize = new SsoLiveIdpProbe((url, accept) -> new FetchOutcome(200, null));
    SsoLiveIdpProbe.Outcome oversizeOutcome = oversize.probeOidc("https://idp.example.com");
    assertFalse(oversizeOutcome.reachable());
    assertTrue(onlyMessage(oversizeOutcome).contains("size limit"));
  }

  @Test
  void oidcProbeMapsTimeoutAndIoFailuresToProblemsWithoutEchoingThem() {
    SsoLiveIdpProbe timingOut =
        new SsoLiveIdpProbe(
            (url, accept) -> {
              throw new HttpTimeoutException("slow at https://idp.example.com/secret-ish-path");
            });
    SsoLiveIdpProbe.Outcome timeoutOutcome = timingOut.probeOidc("https://idp.example.com");
    assertFalse(timeoutOutcome.reachable());
    assertTrue(onlyMessage(timeoutOutcome).contains("timed out"));
    assertFalse(onlyMessage(timeoutOutcome).contains("secret-ish-path"));

    SsoLiveIdpProbe unreachable =
        new SsoLiveIdpProbe(
            (url, accept) -> {
              throw new IOException("connection refused to https://idp.example.com/hidden");
            });
    SsoLiveIdpProbe.Outcome ioOutcome = unreachable.probeOidc("https://idp.example.com");
    assertFalse(ioOutcome.reachable());
    assertTrue(onlyMessage(ioOutcome).contains("unreachable"));
    assertFalse(onlyMessage(ioOutcome).contains("hidden"));
  }

  @Test
  void samlProbeAcceptsRespondingEndpointAndRejectsRedirectAndServerError() {
    SsoLiveIdpProbe ok = new SsoLiveIdpProbe((url, accept) -> json(400, "missing SAMLRequest"));
    SsoLiveIdpProbe.Outcome okOutcome = ok.probeSaml("https://idp.example.com/saml/sso");
    assertTrue(okOutcome.reachable(), "a bare GET to an SSO endpoint commonly answers 400");
    assertTrue(onlyMessage(okOutcome).contains("400"));

    SsoLiveIdpProbe redirecting = new SsoLiveIdpProbe((url, accept) -> json(302, ""));
    SsoLiveIdpProbe.Outcome redirectOutcome =
        redirecting.probeSaml("https://idp.example.com/saml/sso");
    assertFalse(redirectOutcome.reachable());
    assertTrue(onlyMessage(redirectOutcome).contains("redirect"));

    SsoLiveIdpProbe broken = new SsoLiveIdpProbe((url, accept) -> json(503, ""));
    SsoLiveIdpProbe.Outcome brokenOutcome = broken.probeSaml("https://idp.example.com/saml/sso");
    assertFalse(brokenOutcome.reachable());
    assertTrue(onlyMessage(brokenOutcome).contains("503"));
  }

  @Test
  void samlProbeRefusesNonHttpsTargetBeforeFetching() {
    AtomicInteger calls = new AtomicInteger();
    SsoLiveIdpProbe probe =
        new SsoLiveIdpProbe(
            (url, accept) -> {
              calls.incrementAndGet();
              return json(200, "");
            });

    SsoLiveIdpProbe.Outcome outcome = probe.probeSaml("http://idp.example.com/saml/sso");

    assertFalse(outcome.reachable());
    assertEquals(0, calls.get());
    assertTrue(onlyMessage(outcome).contains("rejected"));
  }

  @Test
  void oidcProbeAllowsLoopbackMockIdpOverHttp() {
    SsoLiveIdpProbe probe =
        new SsoLiveIdpProbe(
            (url, accept) -> json(200, "{\"issuer\":\"http://localhost:8180\"}"));

    SsoLiveIdpProbe.Outcome outcome = probe.probeOidc("http://localhost:8180");

    assertTrue(outcome.reachable());
    assertEquals(
        List.of(onlyMessage(outcome)).size(), 1, "loopback mock discovery keeps working in QA");
  }
}
