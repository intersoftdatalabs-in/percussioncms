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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.services.auth.account.IPSAccountSecurityService;
import com.percussion.services.auth.mfa.IPSMfaService;
import com.percussion.services.auth.policy.PSLoginPolicyDecision;
import com.percussion.services.auth.sso.IPSSsoAccountLinkService;
import com.percussion.services.auth.sso.IPSSsoSamlLoginService;
import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.services.auth.ratelimit.IPSAuthRateLimiter;
import com.percussion.services.auth.ratelimit.impl.PSAuthRateLimiter;
import com.percussion.services.auth.sso.impl.PSInMemorySsoStateStore;
import com.percussion.services.auth.sso.IPSSsoSingleLogoutService;
import com.percussion.services.auth.sso.PSSsoSamlException;
import com.percussion.services.auth.sso.PSSsoSamlException.ErrorCode;
import com.percussion.services.auth.sso.PSSsoSamlLoginResult;
import com.percussion.services.auth.sso.PSSsoSamlLoginStart;
import com.percussion.services.auth.sso.PSSsoSamlLoginState;
import com.percussion.services.auth.sso.PSSsoSamlLogoutIdentity;
import com.percussion.services.auth.sso.PSSsoSamlLogoutResponse;
import com.intsof.percussioncms.auditlog.DefaultAuditLogService;
import com.intsof.percussioncms.auditlog.spi.ConcurrentMemoryAuditLogRepository;
import com.percussion.services.auth.sso.PSSsoSessionIdentity;
import com.percussion.utils.request.PSRequestInfoBase;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Properties;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import jakarta.servlet.http.Cookie;
import javax.security.auth.Subject;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockHttpSession;

/** SAML SP servlet routes, single-use pending state, session/MFA handling, and clean rejections (#8980). */
@Tag("UnitTest")
class PSSsoSamlAuthServletTest {

  private static final String RELAY_STATE = "relayState0123456789abcdefghijklmno";
  private static final String REQUEST_ID = "_req1234567890abcdefghij";

  private IPSSsoSamlLoginService service;
  private PSSsoSamlAuthServlet.SessionFinalizer finalizer;
  private PSSsoSamlAuthServlet.PolicyEvaluator evaluator;
  private PSSsoSamlAuthServlet.MfaChallengeStarter mfaStarter;
  private AtomicReference<Subject> finalizedSubject;
  private List<String> mfaRedirects;
  private List<String> mfaMarkers;
  private PSLoginPolicyDecision policyDecision;
  private long createdAt;
  private String correlationToken;
  private int finalizeCalls;
  private PSSsoSamlAuthServlet servlet;

  @BeforeEach
  void setUp() {
    createdAt = System.currentTimeMillis();
    PSSsoSamlSessionRegistry.clear();
    service = mock(IPSSsoSamlLoginService.class);
    finalizedSubject = new AtomicReference<>();
    mfaRedirects = new ArrayList<>();
    mfaMarkers = new ArrayList<>();
    policyDecision = PSLoginPolicyDecision.ALLOW_DIRECT_SESSION;
    finalizeCalls = 0;
    finalizer =
        (req, res, sub, locale) -> {
          finalizedSubject.set(sub);
          finalizeCalls++;
          return req;
        };
    evaluator = (req, res, sub, userName) -> policyDecision;
    mfaStarter =
        (req, res, sub, decision, safeRedirect, locale, idpInitiatedProviderId, clearStale) -> {
          mfaRedirects.add(safeRedirect);
          mfaMarkers.add(idpInitiatedProviderId);
        };
    servlet = new PSSsoSamlAuthServlet(service, finalizer, evaluator, mfaStarter);
    servlet.setRequestRateLimiter(
        new PSSsoRequestRateLimiter(PSAuthRateLimiter::new, Properties::new));
  }

  private static MockHttpServletRequest request(String method, String pathInfo) {
    MockHttpServletRequest req = new MockHttpServletRequest(method, "/auth" + pathInfo);
    req.setPathInfo(pathInfo);
    return req;
  }

  private void useRateLimit(IPSAuthRateLimiter buckets, Properties props) {
    servlet.setRequestRateLimiter(new PSSsoRequestRateLimiter(() -> buckets, () -> props));
  }

  private PSSsoSamlLoginState state() {
    return new PSSsoSamlLoginState(
        "corp", REQUEST_ID, RELAY_STATE, "/cm/app/", "en-us", createdAt);
  }

  private PSSsoSamlLoginState linkingState() {
    return new PSSsoSamlLoginState(
        "corp", REQUEST_ID, RELAY_STATE, "/cm/app/", "en-us", createdAt, "alice");
  }

  private void startLinkingLogin(PSSsoSamlLoginState linkingState) throws Exception {
    when(service.startLogin(eq("corp"), anyString(), any(), any(), any(), eq("alice")))
        .thenReturn(
            new PSSsoSamlLoginStart(
                "https://idp.example.com/sso?SAMLRequest=x&RelayState=" + RELAY_STATE,
                null,
                linkingState));
    MockHttpServletRequest req = request("GET", "/saml/corp/login");
    req.setParameter(PSSsoSessionAttributes.PARAM_LINKING, "1");
    req.setRemoteUser("alice");
    req.setServerName("cms.example.com");
    req.setScheme("https");
    req.setServerPort(443);
    MockHttpServletResponse res = new MockHttpServletResponse();
    servlet.doGet(req, res);
    assertEquals(302, res.getStatus());
    assertEquals(1, servlet.pendingLoginCount());
    String setCookie = res.getHeader("Set-Cookie");
    assertNotNull(setCookie);
    int valueStart = setCookie.indexOf('=') + 1;
    int valueEnd = setCookie.indexOf(';', valueStart);
    correlationToken = setCookie.substring(valueStart, valueEnd);
  }

  private void startLogin() throws Exception {
    when(service.startLogin(eq("corp"), anyString(), any(), any(), any()))
        .thenReturn(
            new PSSsoSamlLoginStart(
                "https://idp.example.com/sso?SAMLRequest=x&RelayState=" + RELAY_STATE,
                null,
                state()));
    String token = startLoginRequest(null);
    assertEquals(1, servlet.pendingLoginCount());
    correlationToken = token;
  }

  private String startLoginRequest(String existingCookie) throws Exception {
    MockHttpServletRequest req = request("GET", "/saml/corp/login");
    req.setServerName("cms.example.com");
    req.setScheme("https");
    req.setServerPort(443);
    if (existingCookie != null) {
      req.setCookies(new Cookie(PSSsoSamlAuthServlet.CORRELATION_COOKIE, existingCookie));
    }
    MockHttpServletResponse res = new MockHttpServletResponse();
    servlet.doGet(req, res);
    assertEquals(302, res.getStatus());
    String setCookie = res.getHeader("Set-Cookie");
    assertNotNull(setCookie);
    assertTrue(setCookie.contains("HttpOnly"));
    assertTrue(setCookie.contains("SameSite=None"));
    assertTrue(setCookie.contains("Secure"));
    assertTrue(setCookie.startsWith(PSSsoSamlAuthServlet.CORRELATION_COOKIE + "="));
    int valueStart = setCookie.indexOf('=') + 1;
    int valueEnd = setCookie.indexOf(';', valueStart);
    return setCookie.substring(valueStart, valueEnd);
  }

  private MockHttpServletRequest acsRequest(String path, String relayState, String samlResponse) {
    MockHttpServletRequest req = request("POST", path);
    if (relayState != null) {
      req.setParameter("RelayState", relayState);
    }
    if (samlResponse != null) {
      req.setParameter("SAMLResponse", samlResponse);
    }
    if (correlationToken != null) {
      req.setCookies(
          new Cookie(PSSsoSamlAuthServlet.CORRELATION_COOKIE, correlationToken));
    }
    return req;
  }

  @Test
  void metadataDownloadsSpXmlWithExpectedContentType() throws Exception {
    String xml = "<md:EntityDescriptor xmlns:md=\"urn:oasis:names:tc:SAML:2.0:metadata\"/>";
    when(service.buildSpMetadata("corp", "https://cms.example.com/Rhythmyx")).thenReturn(xml);
    MockHttpServletRequest req = request("GET", "/saml/corp/metadata");
    req.setScheme("https");
    req.setServerName("cms.example.com");
    req.setServerPort(443);
    req.setContextPath("/Rhythmyx");
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertEquals(200, res.getStatus());
    assertTrue(res.getContentType().startsWith("application/xml"));
    assertTrue(res.getHeader("Content-Disposition").contains("sp-metadata-corp.xml"));
    assertTrue(res.getHeader("Cache-Control").contains("no-store"));
    assertEquals("nosniff", res.getHeader("X-Content-Type-Options"));
    assertEquals(xml, res.getContentAsString());
  }

  @Test
  void metadataReturns404ForUnknownProviderAnd500ForConfigError() throws Exception {
    when(service.buildSpMetadata(eq("missing"), anyString()))
        .thenThrow(new PSSsoSamlException(ErrorCode.PROVIDER_NOT_FOUND, "missing"));
    MockHttpServletResponse notFound = new MockHttpServletResponse();
    servlet.doGet(request("GET", "/saml/missing/metadata"), notFound);
    assertEquals(404, notFound.getStatus());

    when(service.buildSpMetadata(eq("corp"), anyString()))
        .thenThrow(new PSSsoSamlException(ErrorCode.CONFIG_ERROR, "bad config"));
    MockHttpServletResponse error = new MockHttpServletResponse();
    servlet.doGet(request("GET", "/saml/corp/metadata"), error);
    assertEquals(500, error.getStatus());
  }

  @Test
  void loginStartRedirectsAndStoresSingleUsePendingState() throws Exception {
    startLogin();
    assertTrue(servlet.pendingLoginCount() == 1);
  }

  @Test
  void loginStartPostBindingWritesAutoSubmitForm() throws Exception {
    PSSsoSamlLoginState state = state();
    when(service.startLogin(eq("corp"), anyString(), anyString(), any(), eq("post")))
        .thenReturn(new PSSsoSamlLoginStart(null, "<html><form method=\"post\"/></html>", state));
    MockHttpServletRequest req = request("GET", "/saml/corp/login");
    req.setParameter("binding", "post");
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertEquals(200, res.getStatus());
    assertTrue(res.getContentType().startsWith("text/html"));
    assertTrue(res.getContentAsString().contains("<form method=\"post\""));
    assertEquals(1, servlet.pendingLoginCount());
  }

  @Test
  void loginStartRejectionRedirectsWithFixedMessage() throws Exception {
    when(service.startLogin(eq("corp"), anyString(), any(), any(), any()))
        .thenThrow(new PSSsoSamlException(ErrorCode.PROVIDER_DISABLED, "disabled internal detail"));
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(request("GET", "/saml/corp/login"), res);

    assertEquals(302, res.getStatus());
    assertTrue(res.getRedirectedUrl().startsWith("/login?j_error="));
    String decoded =
        URLDecoder.decode(
            res.getRedirectedUrl().substring(res.getRedirectedUrl().indexOf("j_error=") + 8),
            StandardCharsets.UTF_8);
    assertEquals(PSSsoSamlAuthServlet.messageFor(ErrorCode.PROVIDER_DISABLED), decoded);
    assertFalse(decoded.contains("internal detail"));
    assertEquals(0, servlet.pendingLoginCount());
  }

  @Test
  void acsCallbackFinalizesSessionForValidatedAssertion() throws Exception {
    startLogin();
    when(service.completeLogin(eq("corp"), eq("SAML-RESPONSE"), eq(state()), anyString()))
        .thenReturn(new PSSsoSamlLoginResult("alice", List.of("Editor")));
    MockHttpServletRequest req = acsRequest("/saml/corp/acs", RELAY_STATE, "SAML-RESPONSE");
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doPost(req, res);

    assertEquals(302, res.getStatus());
    assertEquals("/cm/app/", res.getRedirectedUrl());
    assertNotNull(finalizedSubject.get());
    assertTrue(finalizedSubject.get().getPrincipals().stream()
        .anyMatch(principal -> principal.getName().contains("alice")));
    assertEquals(0, servlet.pendingLoginCount());
  }

  @Test
  void acsCallbackFailsClosedWhenConcurrentLogoutBumpCommitsAfterPreCheckSnapshot()
      throws Exception {
    // #9727 interleaving: the revocation tombstone check inside stamp() passes, then a concurrent
    // logout / admin force sign-out commits its SESSION_VERSION bump before finalization. The ACS
    // callback must fail closed instead of stamping the bumped generation into a fresh session.
    servlet =
        new PSSsoSamlAuthServlet(
            service, PSSecurityFilter::finalizeAuthenticatedSession, evaluator, mfaStarter);
    startLogin();
    when(service.completeLogin(eq("corp"), eq("SAML-RESPONSE"), eq(state()), anyString()))
        .thenReturn(new PSSsoSamlLoginResult("alice", List.of("Editor")));
    CountDownLatch snapshotCaptured = new CountDownLatch(1);
    CountDownLatch bumpCommitted = new CountDownLatch(1);
    AtomicLong generation = new AtomicLong(1L);
    AtomicInteger reads = new AtomicInteger();
    PSSecurityFilter.sessionVersionResolver =
        user -> {
          if (reads.getAndIncrement() == 0) {
            long captured = generation.get();
            snapshotCaptured.countDown();
            try {
              bumpCommitted.await(5, TimeUnit.SECONDS);
            } catch (InterruptedException e) {
              Thread.currentThread().interrupt();
            }
            return captured;
          }
          return generation.get();
        };
    ExecutorService pool = Executors.newSingleThreadExecutor();
    try {
      MockHttpServletRequest req = acsRequest("/saml/corp/acs", RELAY_STATE, "SAML-RESPONSE");
      MockHttpServletResponse res = new MockHttpServletResponse();

      Future<?> acs =
          pool.submit(
              () -> {
                servlet.doPost(req, res);
                return null;
              });
      assertTrue(snapshotCaptured.await(5, TimeUnit.SECONDS), "pre-check snapshot not captured");
      // Concurrent logout commits after the pre-check snapshot; the tombstone store itself stays
      // empty, so the revocation check passes and only the generation fence can reject.
      generation.set(2L);
      bumpCommitted.countDown();
      acs.get(10, TimeUnit.SECONDS);

      assertTrue(
          res.getRedirectedUrl() != null && res.getRedirectedUrl().startsWith("/login?j_error="),
          "revoked sign-in must redirect to the clean login error: " + res.getRedirectedUrl());
      assertNull(
          req.getSession(true).getAttribute(PSSecurityFilter.SUBJECT),
          "revoked sign-in must not stamp an authenticated subject");
    } finally {
      pool.shutdownNow();
      PSSecurityFilter.resetAuthHooksForTest();
      if (PSRequestInfoBase.isInited()) {
        PSRequestInfoBase.resetRequestInfo();
      }
    }
  }

  private static ConcurrentMemoryAuditLogRepository installAuditCapture() {
    ConcurrentMemoryAuditLogRepository repo = new ConcurrentMemoryAuditLogRepository();
    DefaultAuditLogService.Holder.set(DefaultAuditLogService.create(repo));
    return repo;
  }

  private static void resetAuditCapture() {
    DefaultAuditLogService.Holder.resetToDefault();
  }

  private static long countAuditCode(ConcurrentMemoryAuditLogRepository repo, String code) {
    return repo.findAll().stream().filter(r -> code.equals(r.code().qualifiedCode())).count();
  }

  @Test
  void acsWithoutPendingLoginCompletesIdpInitiatedWithSafeRelayState() throws Exception {
    // #9363: no login start happened in this browser (no pending login, no correlation
    // cookie); the service decides acceptance and reports the IdP-initiated mode.
    ConcurrentMemoryAuditLogRepository auditRepo = installAuditCapture();
    try {
      when(service.completeLogin(eq("corp"), eq("SAML-RESPONSE"), isNull(), anyString()))
          .thenReturn(
              new PSSsoSamlLoginResult(
                  "alice", List.of("Editor"), "alice@idp", null, null, null, true));
      MockHttpServletRequest req =
          acsRequest("/saml/corp/acs", "/cm/app/spa.jsp?entry=home", "SAML-RESPONSE");
      MockHttpServletResponse res = new MockHttpServletResponse();

      servlet.doPost(req, res);

      assertEquals(302, res.getStatus());
      assertEquals("/cm/app/spa.jsp?entry=home", res.getRedirectedUrl());
      assertNotNull(finalizedSubject.get());
      assertTrue(
          finalizedSubject
              .get()
              .getPrincipals()
              .stream()
              .anyMatch(principal -> principal.getName().contains("alice")));
      // SSO-2011 is emitted only after direct session finalization (#9363 Codex P2).
      assertEquals(1, countAuditCode(auditRepo, "SSO-2011"));
      String detail =
          auditRepo.findAll().stream()
              .filter(r -> "SSO-2011".equals(r.code().qualifiedCode()))
              .findFirst()
              .orElseThrow()
              .attributes()
              .get("detail");
      assertTrue(detail.contains("provider=corp"), detail);
      assertTrue(detail.contains("mode=idp-initiated"), detail);
      // The stamped session identity carries the mode for the MFA-completion audit path.
      Object stamped = req.getSession(false).getAttribute(PSSsoSessionAttributes.ATTR_IDENTITY);
      assertTrue(stamped instanceof PSSsoSessionIdentity, "stamped identity: " + stamped);
      assertTrue(((PSSsoSessionIdentity) stamped).idpInitiated());
    } finally {
      resetAuditCapture();
    }
  }

  @Test
  void acsIdpInitiatedDefersLoginModeAuditWhenMfaChallengeRequired() throws Exception {
    // #9363 Codex P2: with an MFA challenge outstanding the sign-in has not completed, so
    // no SSO-2011 success event may be recorded yet (PSAuthServlet emits it at MFA
    // completion from the stamped identity).
    ConcurrentMemoryAuditLogRepository auditRepo = installAuditCapture();
    try {
      policyDecision = PSLoginPolicyDecision.REQUIRE_MFA_CHALLENGE;
      when(service.completeLogin(eq("corp"), eq("SAML-RESPONSE"), isNull(), anyString()))
          .thenReturn(
              new PSSsoSamlLoginResult(
                  "alice", List.of("Editor"), "alice@idp", null, null, null, true));
      MockHttpServletRequest req =
          acsRequest("/saml/corp/acs", "/cm/app/spa.jsp?entry=home", "SAML-RESPONSE");
      MockHttpServletResponse res = new MockHttpServletResponse();

      servlet.doPost(req, res);

      assertEquals(List.of("/cm/app/spa.jsp?entry=home"), mfaRedirects);
      // The marker is passed explicitly for this attempt (never via session state).
      assertEquals(List.of("corp"), mfaMarkers);
      assertEquals(0, finalizeCalls);
      assertEquals(0, countAuditCode(auditRepo, "SSO-2011"));
    } finally {
      resetAuditCapture();
    }
  }

  @Test
  void acsWithoutPendingLoginRejectsResultNotMarkedIdpInitiated() throws Exception {
    when(service.completeLogin(eq("corp"), eq("SAML-RESPONSE"), isNull(), anyString()))
        .thenReturn(new PSSsoSamlLoginResult("alice", List.of("Editor")));
    MockHttpServletRequest req =
        acsRequest("/saml/corp/acs", "/cm/app/spa.jsp?entry=home", "SAML-RESPONSE");
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doPost(req, res);

    assertEquals(302, res.getStatus());
    assertTrue(res.getRedirectedUrl().startsWith("/login?j_error="));
    assertNull(finalizedSubject.get());
  }

  @Test
  void acsResultRejectionMessagePinsUnsolicitedAndMissingResultRules() {
    // #9535 extraction pin: guard-clause extraction must keep the exact rejection mapping —
    // unsolicited completions not marked IdP-initiated are invalid state, a missing result
    // with a matched pending login is the generic login failure, everything else proceeds.
    PSSsoSamlLoginResult spInitiated = new PSSsoSamlLoginResult("alice", List.of("Editor"));
    PSSsoSamlLoginResult idpInitiated =
        new PSSsoSamlLoginResult("alice", List.of("Editor"), "alice@idp", null, null, null, true);
    assertEquals(
        PSSsoSamlAuthServlet.messageFor(ErrorCode.INVALID_STATE),
        PSSsoSamlAuthServlet.acsResultRejectionMessage(null, spInitiated));
    assertEquals(
        PSSsoSamlAuthServlet.messageFor(ErrorCode.INVALID_STATE),
        PSSsoSamlAuthServlet.acsResultRejectionMessage(null, null));
    assertNull(PSSsoSamlAuthServlet.acsResultRejectionMessage(null, idpInitiated));
    assertEquals(
        PSSsoSamlAuthServlet.messageFor(ErrorCode.CONFIG_ERROR),
        PSSsoSamlAuthServlet.acsResultRejectionMessage(state(), null));
    assertNull(PSSsoSamlAuthServlet.acsResultRejectionMessage(state(), spInitiated));
    assertNull(PSSsoSamlAuthServlet.acsResultRejectionMessage(state(), idpInitiated));
  }

  @Test
  void idpInitiatedRelayStateAcceptsOnlySameOriginRelativePaths() {
    MockHttpServletRequest req = request("POST", "/saml/corp/acs");
    String fallback = PSLoginServlet.resolveSafePostLoginRedirect(req, null);
    assertEquals(
        "/cm/app/spa.jsp?entry=home",
        PSSsoSamlAuthServlet.resolveIdpInitiatedRelayTarget(
            req, "/cm/app/spa.jsp?entry=home"));
    for (String hostile :
        new String[] {
          "https://evil.example.com/phish",
          "//evil.example.com/phish",
          "/\\evil.example.com/phish",
          "%2f%2fevil.example.com/phish",
          "javascript:alert(1)",
          "/cm/app/\nhttps://evil.example.com",
          null,
        }) {
      assertEquals(
          fallback,
          PSSsoSamlAuthServlet.resolveIdpInitiatedRelayTarget(req, hostile),
          "RelayState must fall back: " + hostile);
    }
  }

  @Test
  void acsCallbackStampsAssertionNameIdFormatOnSessionIdentity() throws Exception {
    startLogin();
    when(service.completeLogin(eq("corp"), eq("SAML-RESPONSE"), eq(state()), anyString()))
        .thenReturn(
            new PSSsoSamlLoginResult(
                "alice",
                List.of("Editor"),
                "alice@idp",
                "sess-9",
                "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent"));
    MockHttpServletRequest req = acsRequest("/saml/corp/acs", RELAY_STATE, "SAML-RESPONSE");
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doPost(req, res);

    assertEquals(302, res.getStatus());
    assertNotNull(req.getSession(false), "ACS success must stamp a session identity");
    Object stamped = req.getSession(false).getAttribute(PSSsoSessionAttributes.ATTR_IDENTITY);
    assertTrue(stamped instanceof PSSsoSessionIdentity, "stamped identity: " + stamped);
    PSSsoSessionIdentity identity = (PSSsoSessionIdentity) stamped;
    assertEquals("alice@idp", identity.subject());
    assertEquals("sess-9", identity.sessionIndex());
    assertEquals("urn:oasis:names:tc:SAML:2.0:nameid-format:persistent", identity.nameIdFormat());
  }

  @Test
  void loginResultLinkSubjectDefaultsToSubjectForBackCompatConstructors() {
    // #9422: callers/tests predating the selector split keep NameID-as-selector semantics.
    PSSsoSamlLoginResult legacy =
        new PSSsoSamlLoginResult(
            "alice",
            List.of("Editor"),
            "alice@idp",
            "sess-9",
            "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent");
    assertEquals("alice@idp", legacy.linkSubject());
    assertNull(new PSSsoSamlLoginResult("alice", List.of("Editor")).linkSubject());
  }

  @Test
  void linkingCallbackLinksStableSelectorNeverTransientNameId() throws Exception {
    // #9422 regression (Erlang BLOCK): with a stable attribute configured, the login
    // service returns subject=asserted (ephemeral) NameID for SLO but
    // linkSubject=stable value. The profile-linking callback must link by the selector
    // exactly once — the ephemeral NameID must never become a link key.
    PSSsoSamlLoginState linkingState = linkingState();
    startLinkingLogin(linkingState);
    IPSSsoAccountLinkService links = mock(IPSSsoAccountLinkService.class);
    servlet.setAccountLinkService(links);
    when(service.completeLogin(eq("corp"), eq("SAML-RESPONSE"), eq(linkingState), anyString()))
        .thenReturn(
            new PSSsoSamlLoginResult(
                "alice",
                List.of("Editor"),
                "_ephemeral-123",
                "sess-9",
                "urn:oasis:names:tc:SAML:2.0:nameid-format:transient",
                "alice-uid"));
    MockHttpServletRequest req = acsRequest("/saml/corp/acs", RELAY_STATE, "SAML-RESPONSE");
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doPost(req, res);

    verify(links).link("corp", "SAML", "alice-uid", "alice");
    verify(links, never()).link(eq("corp"), eq("SAML"), eq("_ephemeral-123"), anyString());
    assertEquals("/cm/app/spa.jsp?entry=profile", res.getRedirectedUrl());
    assertNull(finalizedSubject.get(), "linking must not finalize a session");
  }

  @Test
  void linkingCallbackDoesNotConflictWhenTransientNameIdBelongsToAnotherAccount()
      throws Exception {
    // #9422 regression: if the servlet linked by the ephemeral NameID, a NameID already
    // linked to another CMS account would throw IllegalState -> MSG_LINKING_CONFLICT after
    // the stable link persisted. Linking by the selector succeeds to the profile redirect.
    PSSsoSamlLoginState linkingState = linkingState();
    startLinkingLogin(linkingState);
    IPSSsoAccountLinkService links = mock(IPSSsoAccountLinkService.class);
    servlet.setAccountLinkService(links);
    when(links.link("corp", "SAML", "_ephemeral-123", "alice"))
        .thenThrow(
            new IllegalStateException("Identity is already linked to a different CMS account"));
    when(service.completeLogin(eq("corp"), eq("SAML-RESPONSE"), eq(linkingState), anyString()))
        .thenReturn(
            new PSSsoSamlLoginResult(
                "alice",
                List.of("Editor"),
                "_ephemeral-123",
                "sess-9",
                "urn:oasis:names:tc:SAML:2.0:nameid-format:transient",
                "alice-uid"));
    MockHttpServletRequest req = acsRequest("/saml/corp/acs", RELAY_STATE, "SAML-RESPONSE");
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doPost(req, res);

    verify(links).link("corp", "SAML", "alice-uid", "alice");
    verify(links, never()).link(eq("corp"), eq("SAML"), eq("_ephemeral-123"), anyString());
    assertEquals("/cm/app/spa.jsp?entry=profile", res.getRedirectedUrl());
    assertNull(finalizedSubject.get(), "linking must not finalize a session");
  }

  @Test
  void linkingCallbackLinksByNameIdWhenNoStableSelectorPresent() throws Exception {
    // NameID-selector path (no stable attribute configured): a legacy result without a
    // distinct selector defaults linkSubject to the NameID, so the callback still links
    // by NameID exactly once, as before #9422.
    PSSsoSamlLoginState linkingState = linkingState();
    startLinkingLogin(linkingState);
    IPSSsoAccountLinkService links = mock(IPSSsoAccountLinkService.class);
    servlet.setAccountLinkService(links);
    when(service.completeLogin(eq("corp"), eq("SAML-RESPONSE"), eq(linkingState), anyString()))
        .thenReturn(
            new PSSsoSamlLoginResult(
                "alice",
                List.of("Editor"),
                "alice@idp",
                "sess-9",
                "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent"));
    MockHttpServletRequest req = acsRequest("/saml/corp/acs", RELAY_STATE, "SAML-RESPONSE");
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doPost(req, res);

    verify(links).link("corp", "SAML", "alice@idp", "alice");
    assertEquals("/cm/app/spa.jsp?entry=profile", res.getRedirectedUrl());
    assertNull(finalizedSubject.get(), "linking must not finalize a session");
  }

  @Test
  void acsCallbackHandsOffToMfaChallengeWhenPolicyRequiresIt() throws Exception {
    startLogin();
    policyDecision = PSLoginPolicyDecision.REQUIRE_MFA_CHALLENGE;
    when(service.completeLogin(eq("corp"), eq("SAML-RESPONSE"), eq(state()), anyString()))
        .thenReturn(new PSSsoSamlLoginResult("alice", List.of("Editor")));
    MockHttpServletRequest req = acsRequest("/saml/corp/acs", RELAY_STATE, "SAML-RESPONSE");
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doPost(req, res);

    assertEquals(200, res.getStatus());
    assertNull(res.getRedirectedUrl());
    assertEquals(List.of("/cm/app/"), mfaRedirects);
    assertNull(finalizedSubject.get());
  }

  @Test
  void acsCallbackRejectsMissingOrReplayedRelayState() throws Exception {
    // #9363: an unknown RelayState no longer short-circuits in the servlet — it reaches
    // the service as a null-pending (IdP-initiated candidate) completion, and the service
    // fails closed with INVALID_STATE unless the provider opted in. The observable outcome
    // for a non-opted-in provider is unchanged: login error, no session.
    when(service.completeLogin(eq("corp"), anyString(), isNull(), anyString()))
        .thenThrow(new PSSsoSamlException(ErrorCode.INVALID_STATE, "pending state missing"));
    MockHttpServletRequest missing = request("POST", "/saml/corp/acs");
    missing.setParameter("RelayState", RELAY_STATE);
    missing.setParameter("SAMLResponse", "whatever");
    MockHttpServletResponse missingRes = new MockHttpServletResponse();

    servlet.doPost(missing, missingRes);

    assertEquals(302, missingRes.getStatus());
    assertTrue(missingRes.getRedirectedUrl().startsWith("/login?j_error="));
    assertNull(finalizedSubject.get());
    verify(service).completeLogin(eq("corp"), anyString(), isNull(), anyString());

    startLogin();
    when(service.completeLogin(eq("corp"), eq("SAML-RESPONSE"), eq(state()), anyString()))
        .thenReturn(new PSSsoSamlLoginResult("alice", List.of("Editor")));
    MockHttpServletRequest first = acsRequest("/saml/corp/acs", RELAY_STATE, "SAML-RESPONSE");
    servlet.doPost(first, new MockHttpServletResponse());

    MockHttpServletRequest replay = acsRequest("/saml/corp/acs", RELAY_STATE, "SAML-RESPONSE");
    MockHttpServletResponse replayRes = new MockHttpServletResponse();
    servlet.doPost(replay, replayRes);
    assertTrue(replayRes.getRedirectedUrl().startsWith("/login?j_error="));
  }

  @Test
  void concurrentLoginStartsReuseBrowserCorrelationCookie() throws Exception {
    PSSsoSamlLoginState state1 =
        new PSSsoSamlLoginState(
            "corp",
            "_reqA1234567890abcdefghij",
            "relayStateA0123456789abcdefghijklmno",
            "/cm/app/",
            "en-us",
            createdAt);
    PSSsoSamlLoginState state2 =
        new PSSsoSamlLoginState(
            "corp",
            "_reqB1234567890abcdefghij",
            "relayStateB0123456789abcdefghijklmno",
            "/cm/app/",
            "en-us",
            createdAt);
    when(service.startLogin(eq("corp"), anyString(), any(), any(), any()))
        .thenReturn(
            new PSSsoSamlLoginStart(
                "https://idp.example.com/sso?RelayState=" + state1.relayState(), null, state1),
            new PSSsoSamlLoginStart(
                "https://idp.example.com/sso?RelayState=" + state2.relayState(), null, state2));
    String token1 = startLoginRequest(null);
    String token2 = startLoginRequest(token1);
    assertEquals(token1, token2, "second attempt must reuse the browser correlation token");
    assertEquals(2, servlet.pendingLoginCount());

    when(service.completeLogin(eq("corp"), eq("RESP1"), eq(state1), anyString()))
        .thenReturn(new PSSsoSamlLoginResult("alice", List.of("Editor")));
    when(service.completeLogin(eq("corp"), eq("RESP2"), eq(state2), anyString()))
        .thenReturn(new PSSsoSamlLoginResult("bob", List.of("Editor")));
    correlationToken = token1;
    MockHttpServletRequest first =
        acsRequest("/saml/corp/acs", state1.relayState(), "RESP1");
    MockHttpServletResponse firstRes = new MockHttpServletResponse();
    servlet.doPost(first, firstRes);
    MockHttpServletRequest second =
        acsRequest("/saml/corp/acs", state2.relayState(), "RESP2");
    MockHttpServletResponse secondRes = new MockHttpServletResponse();

    servlet.doPost(second, secondRes);

    assertEquals("/cm/app/", firstRes.getRedirectedUrl());
    assertEquals("/cm/app/", secondRes.getRedirectedUrl());
    assertEquals(2, finalizeCalls);
    assertEquals(0, servlet.pendingLoginCount());
  }

  @Test
  void acsCallbackRejectsMissingOrMismatchedBrowserCorrelationCookie() throws Exception {
    startLogin();
    when(service.completeLogin(eq("corp"), anyString(), eq(state()), anyString()))
        .thenReturn(new PSSsoSamlLoginResult("alice", List.of("Editor")));
    MockHttpServletRequest missingCookie = request("POST", "/saml/corp/acs");
    missingCookie.setParameter("RelayState", RELAY_STATE);
    missingCookie.setParameter("SAMLResponse", "SAML-RESPONSE");
    MockHttpServletResponse missingRes = new MockHttpServletResponse();

    servlet.doPost(missingCookie, missingRes);

    assertEquals(302, missingRes.getStatus());
    assertTrue(missingRes.getRedirectedUrl().startsWith("/login?j_error="));
    assertNull(finalizedSubject.get());
    verify(service, never()).completeLogin(any(), any(), any(), any());

    startLogin();
    MockHttpServletRequest wrongCookie = acsRequest("/saml/corp/acs", RELAY_STATE, "SAML-RESPONSE");
    wrongCookie.setCookies(
        new Cookie(PSSsoSamlAuthServlet.CORRELATION_COOKIE, "wrong-correlation-token"));
    MockHttpServletResponse wrongRes = new MockHttpServletResponse();
    servlet.doPost(wrongCookie, wrongRes);
    assertEquals(302, wrongRes.getStatus());
    assertTrue(wrongRes.getRedirectedUrl().startsWith("/login?j_error="));
    assertNull(finalizedSubject.get());
    verify(service, never()).completeLogin(any(), any(), any(), any());
  }

  @Test
  void pendingLoginStartedOnOneNodeCompletesAcsOnAnotherNode() throws Exception {
    // #9533 cross-node proof: login starts on servlet A, the IdP POST lands on servlet B (no
    // sticky session). Both servlets share one state store, modeling the database-backed
    // production store; B must find A's pending login and finalize the session.
    IPSSsoStateStore sharedStore = new PSInMemorySsoStateStore();
    PSSsoSamlAuthServlet nodeA = new PSSsoSamlAuthServlet(service, finalizer, evaluator, mfaStarter);
    nodeA.setStateStore(sharedStore);
    PSSsoSamlAuthServlet nodeB = new PSSsoSamlAuthServlet(service, finalizer, evaluator, mfaStarter);
    nodeB.setStateStore(sharedStore);

    when(service.startLogin(eq("corp"), anyString(), any(), any(), any()))
        .thenReturn(
            new PSSsoSamlLoginStart(
                "https://idp.example.com/sso?SAMLRequest=x&RelayState=" + RELAY_STATE,
                null,
                state()));
    MockHttpServletRequest loginReq = request("GET", "/saml/corp/login");
    loginReq.setServerName("cms.example.com");
    loginReq.setScheme("https");
    loginReq.setServerPort(443);
    MockHttpServletResponse loginRes = new MockHttpServletResponse();
    nodeA.doGet(loginReq, loginRes);
    assertEquals(302, loginRes.getStatus());
    assertEquals(1, nodeA.pendingLoginCount());
    assertEquals(1, nodeB.pendingLoginCount());
    String setCookie = loginRes.getHeader("Set-Cookie");
    assertNotNull(setCookie);
    int valueStart = setCookie.indexOf('=') + 1;
    int valueEnd = setCookie.indexOf(';', valueStart);
    correlationToken = setCookie.substring(valueStart, valueEnd);

    when(service.completeLogin(eq("corp"), eq("SAML-RESPONSE"), eq(state()), anyString()))
        .thenReturn(new PSSsoSamlLoginResult("alice", List.of("Editor")));
    MockHttpServletRequest acsReq = acsRequest("/saml/corp/acs", RELAY_STATE, "SAML-RESPONSE");
    MockHttpServletResponse acsRes = new MockHttpServletResponse();

    nodeB.doPost(acsReq, acsRes);

    assertEquals(302, acsRes.getStatus());
    assertEquals("/cm/app/", acsRes.getRedirectedUrl());
    assertNotNull(finalizedSubject.get());
    assertEquals(0, nodeB.pendingLoginCount());
  }

  @Test
  void acsCallbackRejectsProviderMismatch() throws Exception {
    startLogin();
    MockHttpServletRequest req = acsRequest("/saml/other/acs", RELAY_STATE, "SAML-RESPONSE");
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doPost(req, res);

    assertEquals(302, res.getStatus());
    assertTrue(res.getRedirectedUrl().startsWith("/login?j_error="));
    verify(service, never()).completeLogin(any(), any(), any(), any());
  }

  @Test
  void acsCallbackMapsValidationFailureToFixedMessageWithoutLeakingIdpDetail() throws Exception {
    startLogin();
    when(service.completeLogin(eq("corp"), anyString(), eq(state()), anyString()))
        .thenThrow(
            new PSSsoSamlException(
                ErrorCode.INVALID_SIGNATURE, "signature mismatch for secret-assertion-id"));
    MockHttpServletRequest req = acsRequest("/saml/corp/acs", RELAY_STATE, "SAML-RESPONSE");
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doPost(req, res);

    assertEquals(302, res.getStatus());
    String redirect = res.getRedirectedUrl();
    String decoded =
        URLDecoder.decode(
            redirect.substring(redirect.indexOf("j_error=") + 8), StandardCharsets.UTF_8);
    assertEquals(PSSsoSamlAuthServlet.messageFor(ErrorCode.INVALID_SIGNATURE), decoded);
    assertFalse(decoded.contains("secret-assertion-id"));
    assertNull(finalizedSubject.get());
  }

  @Test
  void sloLogoutResponseVerifiesAndStillClearsSessionCleanly() throws Exception {
    // #9193: a verified IdP LogoutResponse corroborates SP-initiated logout; the servlet
    // consults the SLO service and still terminates the local session with a clean redirect.
    IPSSsoSingleLogoutService slo = mock(IPSSsoSingleLogoutService.class);
    when(slo.verifySamlLogoutResponse(eq("corp"), any(), any(), any()))
        .thenReturn(
            Optional.of(
                new PSSsoSamlLogoutResponse(
                    "corp",
                    "_pendingLogoutRequest1",
                    true,
                    "urn:oasis:names:tc:SAML:2.0:status:Success",
                    true)));
    servlet.setSingleLogoutService(slo);
    MockHttpServletRequest req = request("GET", "/saml/corp/slo");
    req.setParameter("SAMLResponse", "dGVzdA==");
    MockHttpSession session = new MockHttpSession();
    req.setSession(session);
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    verify(slo).verifySamlLogoutResponse(eq("corp"), any(), any(), any());
    assertEquals(302, res.getStatus());
    assertEquals("/login", res.getRedirectedUrl());
    assertTrue(session.isInvalid());
  }

  @Test
  void sloEndpointInvalidatesSessionAndRedirectsToLogin() throws Exception {
    MockHttpServletRequest req = request("GET", "/saml/corp/slo");
    MockHttpSession session = new MockHttpSession();
    req.setSession(session);
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertEquals(302, res.getStatus());
    assertEquals("/login", res.getRedirectedUrl());
    assertTrue(session.isInvalid());
  }

  private MockHttpSession registerSamlSession(
      String providerId, String subject, String sessionIndex) {
    MockHttpServletRequest registrationRequest = request("GET", "/saml/" + providerId + "/acs");
    MockHttpSession session = new MockHttpSession();
    registrationRequest.setSession(session);
    PSSsoSessionAttributes.stamp(
        registrationRequest,
        new PSSsoSessionIdentity(providerId, "SAML", subject, sessionIndex, null));
    assertNotNull(session.getAttribute(PSSsoSamlAuthServlet.ATTR_LOGOUT_REGISTRATION));
    return session;
  }

  @Test
  void verifiedIdpLogoutRequestTerminatesOnlyMatchingOtherSessions() throws Exception {
    MockHttpSession matching = registerSamlSession("corp", "alice", "sess-9");
    MockHttpSession differentSubject = registerSamlSession("corp", "bob", "sess-1");
    MockHttpSession differentProvider = registerSamlSession("other", "alice", "sess-9");
    IPSSsoSingleLogoutService slo = mock(IPSSsoSingleLogoutService.class);
    when(slo.verifySamlLogoutRequest(eq("corp"), any(), any(), any()))
        .thenReturn(
            Optional.of(new PSSsoSamlLogoutIdentity("corp", "alice@idp", "sess-9")));
    // Matching subject differs from registered subject -> no cross-session match.
    MockHttpServletRequest req = request("GET", "/saml/corp/slo");
    req.setParameter("SAMLRequest", "x");
    MockHttpSession current = new MockHttpSession();
    req.setSession(current);
    MockHttpServletResponse res = new MockHttpServletResponse();
    servlet.setSingleLogoutService(slo);

    servlet.doGet(req, res);

    assertEquals(302, res.getStatus());
    assertTrue(current.isInvalid(), "receiving browser session still terminates");
    assertFalse(matching.isInvalid(), "NameID must match the registered SAML subject");
    assertFalse(differentSubject.isInvalid());
    assertFalse(differentProvider.isInvalid());
  }

  @Test
  void verifiedIdpLogoutRequestMatchesNameIdAndSessionIndex() throws Exception {
    MockHttpSession matching = registerSamlSession("corp", "alice@idp", "sess-9");
    MockHttpSession otherSessionIndex = registerSamlSession("corp", "alice@idp", "sess-other");
    IPSSsoSingleLogoutService slo = mock(IPSSsoSingleLogoutService.class);
    when(slo.verifySamlLogoutRequest(eq("corp"), any(), any(), any()))
        .thenReturn(
            Optional.of(new PSSsoSamlLogoutIdentity("corp", "alice@idp", "sess-9")));
    MockHttpServletRequest req = request("GET", "/saml/corp/slo");
    req.setParameter("SAMLRequest", "x");
    MockHttpSession current = new MockHttpSession();
    req.setSession(current);
    MockHttpServletResponse res = new MockHttpServletResponse();
    servlet.setSingleLogoutService(slo);

    servlet.doGet(req, res);

    assertEquals(302, res.getStatus());
    assertTrue(current.isInvalid());
    assertTrue(matching.isInvalid(), "matching provider/NameID/SessionIndex session is terminated");
    assertFalse(otherSessionIndex.isInvalid(), "SessionIndex mismatch is not terminated");
  }

  @Test
  void acsCallbackRevokedByCrossNodeTombstoneIssuesNoSession() throws Exception {
    // #9534: a verified LogoutRequest processed on another node wrote a tombstone after this
    // sign-in started (pending createdAt) — the ACS completion must abort before finalizing.
    IPSSsoStateStore shared = new PSInMemorySsoStateStore();
    PSSsoSamlSessionRegistry.setStateStoreForTest(shared);
    long recordedAt = createdAt + 1_000L;
    shared.recordSessionRevocation(
        IPSSsoStateStore.SessionProtocol.SAML,
        "corp",
        "alice@idp",
        "sess-9",
        recordedAt,
        recordedAt + IPSSsoStateStore.SESSION_REVOCATION_TTL_MILLIS);

    startLogin();
    when(service.completeLogin(eq("corp"), eq("SAML-RESPONSE"), eq(state()), anyString()))
        .thenReturn(
            new PSSsoSamlLoginResult("alice", List.of("Editor"), "alice@idp", "sess-9"));
    MockHttpServletRequest req = acsRequest("/saml/corp/acs", RELAY_STATE, "SAML-RESPONSE");
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doPost(req, res);

    assertEquals(302, res.getStatus());
    assertTrue(res.getRedirectedUrl().startsWith("/login?j_error="));
    String decoded =
        URLDecoder.decode(
            res.getRedirectedUrl().substring(res.getRedirectedUrl().indexOf("j_error=") + 8),
            StandardCharsets.UTF_8);
    assertEquals("Sign-in session expired or invalid. Please try again.", decoded);
    assertEquals(0, finalizeCalls, "revoked sign-in must never finalize a CMS session");
    assertNull(finalizedSubject.get());
  }

  @Test
  void verifiedIdpLogoutRequestRecordsTombstoneAndBumpsCrossNodeUser() throws Exception {
    // #9534: the matching session lives on another node (only its shared registration row is
    // visible here) — the verified logout must still write the tombstone and bump
    // SESSION_VERSION for the recorded CMS user so that node's session ends on next use.
    IPSSsoStateStore shared = new PSInMemorySsoStateStore();
    PSSsoSamlSessionRegistry.setStateStoreForTest(shared);
    long now = System.currentTimeMillis();
    shared.recordSessionRegistration(
        "node-b-reg",
        IPSSsoStateStore.SessionProtocol.SAML,
        "corp",
        "alice@idp",
        "sess-9",
        "alice",
        now,
        now + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS);
    List<String> bumped = new ArrayList<>();
    servlet.setSessionVersionBumper(bumped::add);

    IPSSsoSingleLogoutService slo = mock(IPSSsoSingleLogoutService.class);
    when(slo.verifySamlLogoutRequest(eq("corp"), any(), any(), any()))
        .thenReturn(Optional.of(new PSSsoSamlLogoutIdentity("corp", "alice@idp", "sess-9")));
    servlet.setSingleLogoutService(slo);
    MockHttpServletRequest req = request("GET", "/saml/corp/slo");
    req.setParameter("SAMLRequest", "x");
    req.setSession(new MockHttpSession());
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertEquals(302, res.getStatus());
    assertTrue(bumped.contains("alice"), "cross-node registered user must be bumped: " + bumped);
    assertTrue(
        shared.isSessionRevoked(
            IPSSsoStateStore.SessionProtocol.SAML,
            "corp",
            "alice@idp",
            "sess-9",
            now - 1_000L,
            System.currentTimeMillis()),
        "verified SLO must leave a shared tombstone for other nodes");
  }

  @Test
  void unverifiedIdpLogoutRequestNeverTerminatesOtherSessions() throws Exception {
    MockHttpSession other = registerSamlSession("corp", "alice@idp", "sess-9");
    IPSSsoSingleLogoutService slo = mock(IPSSsoSingleLogoutService.class);
    when(slo.verifySamlLogoutRequest(eq("corp"), any(), any(), any()))
        .thenReturn(Optional.empty());
    MockHttpServletRequest req = request("GET", "/saml/corp/slo");
    req.setParameter("SAMLRequest", "x");
    MockHttpSession current = new MockHttpSession();
    req.setSession(current);
    MockHttpServletResponse res = new MockHttpServletResponse();
    servlet.setSingleLogoutService(slo);

    servlet.doGet(req, res);

    assertEquals(302, res.getStatus());
    assertTrue(current.isInvalid());
    assertFalse(other.isInvalid(), "unsigned/unverified LogoutRequest must not end other sessions");
  }

  @Test
  void baseUrlResolutionPrefersConfiguredPublicUrlAndNormalizesTrailingSlash() {
    MockHttpServletRequest req = request("GET", "/saml/corp/metadata");
    req.setScheme("http");
    req.setServerName("internal.local");
    req.setServerPort(8080);
    req.setContextPath("/Rhythmyx");

    assertEquals(
        "https://cms.example.com/Rhythmyx",
        PSSsoSamlAuthServlet.resolveBaseUrl(req, "https://cms.example.com/Rhythmyx/"));
    assertEquals(
        "http://internal.local:8080/Rhythmyx",
        PSSsoSamlAuthServlet.resolveBaseUrl(req, "ftp://invalid"));
    req.addHeader("X-Forwarded-Proto", "https");
    assertEquals(
        "https://internal.local:8080/Rhythmyx",
        PSSsoSamlAuthServlet.resolveBaseUrl(req, null));
  }

  @Test
  void psaAuthServletDelegatesSamlPathsBeforeCsrfGuard() throws Exception {
    PSAuthServlet authServlet =
        new PSAuthServlet(
            mock(IPSAccountSecurityService.class),
            mock(IPSMfaService.class),
            new PSAuthCsrfGuard(),
            (req, res, sub, locale) -> req);
    MockHttpServletRequest req = request("POST", "/saml/corp/acs");
    MockHttpServletResponse res = new MockHttpServletResponse();

    authServlet.doPost(req, res);

    assertEquals(302, res.getStatus());
    assertTrue(res.getRedirectedUrl().startsWith("/login?j_error="));
  }

  @Test
  void logoutRequestParsingExtractsNameIdAndSessionIndex() throws Exception {
    String xml =
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
            + "<samlp:LogoutRequest xmlns:samlp=\"urn:oasis:names:tc:SAML:2.0:protocol\""
            + " xmlns:saml=\"urn:oasis:names:tc:SAML:2.0:assertion\" ID=\"_1\" Version=\"2.0\">"
            + "<saml:Issuer>https://idp.example.com/saml</saml:Issuer>"
            + "<saml:NameID>alice@idp</saml:NameID>"
            + "<samlp:SessionIndex>sess-9</samlp:SessionIndex></samlp:LogoutRequest>";
    // Redirect binding: raw-DEFLATE + Base64. POST binding: plain Base64 XML. Both parse.
    java.util.zip.Deflater deflater = new java.util.zip.Deflater(java.util.zip.Deflater.DEFAULT_COMPRESSION, true);
    deflater.setInput(xml.getBytes(StandardCharsets.UTF_8));
    deflater.finish();
    byte[] buf = new byte[512];
    java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
    while (!deflater.finished()) {
      out.write(buf, 0, deflater.deflate(buf));
    }
    deflater.end();

    String[] redirected =
        PSSsoSamlAuthServlet.parseSamlLogoutRequest(
            java.util.Base64.getEncoder().encodeToString(out.toByteArray()));
    assertEquals("alice@idp", redirected[0]);
    assertEquals("sess-9", redirected[1]);

    String[] posted =
        PSSsoSamlAuthServlet.parseSamlLogoutRequest(
            java.util.Base64.getEncoder().encodeToString(xml.getBytes(StandardCharsets.UTF_8)));
    assertEquals("alice@idp", posted[0]);
    assertEquals("sess-9", posted[1]);

    // XXE / garbage payloads fail closed to empty identity.
    String xxe =
        "<?xml version=\"1.0\"?><!DOCTYPE r [<!ENTITY xxe SYSTEM \"file:///etc/passwd\">]>"
            + "<samlp:LogoutRequest xmlns:samlp=\"urn:oasis:names:tc:SAML:2.0:protocol\">"
            + "<samlp:NameID>&xxe;</samlp:NameID></samlp:LogoutRequest>";
    String[] rejected =
        PSSsoSamlAuthServlet.parseSamlLogoutRequest(
            java.util.Base64.getEncoder().encodeToString(xxe.getBytes(StandardCharsets.UTF_8)));
    assertEquals("", rejected[0]);
  }

  @Test
  void sloReturnTargetHonorsOnlyInternalRelayState() {
    MockHttpServletRequest internal = request("GET", "/saml/corp/slo");
    internal.setParameter("RelayState", "/cm/app/spa.jsp?entry=home");
    assertEquals("/cm/app/spa.jsp?entry=home", PSSsoSamlAuthServlet.resolveSloReturnTarget(internal));

    MockHttpServletRequest external = request("GET", "/saml/corp/slo");
    external.setParameter("RelayState", "https://evil.example.com/phish");
    assertEquals("/login", PSSsoSamlAuthServlet.resolveSloReturnTarget(external));

    MockHttpServletRequest traversal = request("GET", "/saml/corp/slo");
    traversal.setParameter("RelayState", "/../secret");
    assertEquals("/login", PSSsoSamlAuthServlet.resolveSloReturnTarget(traversal));
  }

  @Test
  void sloReturnTargetRejectsEncodedBackslashAndControlObfuscation() {
    // Browsers/URL parsers normalize backslashes, strip tab/LF, and decode %XX, so
    // spellings that only look internal to a startsWith("//") check can still pivot
    // off-origin (alert #2128). Every obfuscated form must fail closed to /login.
    String[] hostile = {
      "//evil.example.com/phish",
      "/\\evil.example.com/phish",
      "/%5cevil.example.com/phish",
      "/%2f%2fevil.example.com/phish",
      "%2f%2fevil.example.com/phish",
      "/\t//evil.example.com/phish",
      "/%09/evil.example.com/phish",
      "/%2e%2e/secret",
      "https://evil.example.com/phish"
    };
    for (String candidate : hostile) {
      MockHttpServletRequest req = request("GET", "/saml/corp/slo");
      req.setParameter("RelayState", candidate);
      assertEquals(
          "/login",
          PSSsoSamlAuthServlet.resolveSloReturnTarget(req),
          "hostile RelayState must fail closed: " + candidate);
    }

    MockHttpServletRequest internal = request("GET", "/saml/corp/slo");
    internal.setParameter("RelayState", "/cm/app/spa.jsp?entry=profile");
    assertEquals(
        "/cm/app/spa.jsp?entry=profile", PSSsoSamlAuthServlet.resolveSloReturnTarget(internal));
  }

  @Test
  void providerIdParsingRejectsTraversalAndBadSuffixes() {
    assertEquals("corp", PSSsoSamlAuthServlet.providerIdFromPath("/saml/corp/metadata", "/metadata"));
    assertEquals(null, PSSsoSamlAuthServlet.providerIdFromPath("/saml/../metadata", "/metadata"));
    assertEquals(null, PSSsoSamlAuthServlet.providerIdFromPath("/saml/a/b/metadata", "/metadata"));
    assertEquals(null, PSSsoSamlAuthServlet.providerIdFromPath("/other/corp/metadata", "/metadata"));
    assertTrue(PSSsoSamlAuthServlet.handlesPath("/saml/corp/login"));
    assertFalse(PSSsoSamlAuthServlet.handlesPath("/sso/corp/login"));
  }

  // ------------------------------------------------------ rate limiting (#9841)

  @Test
  void loginStartIsPerIpThrottledWith429AndRetryAfterBeforeStateOrIdpCall() throws Exception {
    Properties props = new Properties();
    props.setProperty(PSSsoRequestRateLimiter.PROP_REQUESTS_PER_IP_PER_MINUTE, "2");
    props.setProperty(PSSsoRequestRateLimiter.PROP_LOGIN_PER_PROVIDER_PER_MINUTE, "100");
    useRateLimit(new PSAuthRateLimiter(), props);
    when(service.startLogin(eq("corp"), anyString(), any(), any(), any()))
        .thenReturn(
            new PSSsoSamlLoginStart(
                "https://idp.example.com/sso?SAMLRequest=x&RelayState=" + RELAY_STATE,
                null,
                state()));

    for (int i = 0; i < 2; i++) {
      MockHttpServletRequest req = request("GET", "/saml/corp/login");
      req.setServerName("cms.example.com");
      req.setScheme("https");
      req.setServerPort(443);
      MockHttpServletResponse res = new MockHttpServletResponse();
      servlet.doGet(req, res);
      assertEquals(302, res.getStatus(), "request " + i);
    }
    int pendingBeforeThrottle = servlet.pendingLoginCount();

    MockHttpServletRequest throttled = request("GET", "/saml/corp/login");
    throttled.setServerName("cms.example.com");
    throttled.setScheme("https");
    throttled.setServerPort(443);
    MockHttpServletResponse throttledRes = new MockHttpServletResponse();
    servlet.doGet(throttled, throttledRes);

    assertEquals(429, throttledRes.getStatus());
    String retryAfter = throttledRes.getHeader("Retry-After");
    assertNotNull(retryAfter, "429 must carry Retry-After");
    assertEquals(60L, Long.parseLong(retryAfter));
    assertTrue(throttledRes.getContentType().startsWith("application/json"));
    assertTrue(throttledRes.getContentAsString().contains("\"rate_limited\""));
    assertNull(throttledRes.getHeader("Set-Cookie"), "throttled start must not set cookies");
    assertNull(throttled.getSession(false), "throttled login start must not create a session");
    assertEquals(
        pendingBeforeThrottle,
        servlet.pendingLoginCount(),
        "throttled login start must not allocate a pending state row");
    verify(service, times(2)).startLogin(eq("corp"), anyString(), any(), any(), any());
  }

  @Test
  void acsCallbackIsThrottledWith429WithoutCreatingSessionOrCallingIdp() throws Exception {
    Properties props = new Properties();
    props.setProperty(PSSsoRequestRateLimiter.PROP_REQUESTS_PER_IP_PER_MINUTE, "100");
    props.setProperty(PSSsoRequestRateLimiter.PROP_LOGIN_PER_PROVIDER_PER_MINUTE, "1");
    useRateLimit(new PSAuthRateLimiter(), props);
    startLogin();

    MockHttpServletRequest req = acsRequest("/saml/corp/acs", RELAY_STATE, "SAML-RESPONSE");
    MockHttpServletResponse res = new MockHttpServletResponse();
    servlet.doPost(req, res);

    assertEquals(429, res.getStatus());
    assertEquals("60", res.getHeader("Retry-After"));
    assertNull(req.getSession(false), "throttled ACS must not create an HTTP session");
    assertEquals(1, servlet.pendingLoginCount(), "throttled ACS must not consume pending state");
    verify(service, never()).completeLogin(eq("corp"), eq("SAML-RESPONSE"), eq(state()), anyString());
  }

  @Test
  void metadataIsPerIpThrottledWith429AndNumericRetryAfter() throws Exception {
    Properties props = new Properties();
    props.setProperty(PSSsoRequestRateLimiter.PROP_REQUESTS_PER_IP_PER_MINUTE, "1");
    props.setProperty(PSSsoRequestRateLimiter.PROP_LOGIN_PER_PROVIDER_PER_MINUTE, "100");
    useRateLimit(new PSAuthRateLimiter(), props);
    String xml = "<md:EntityDescriptor xmlns:md=\"urn:oasis:names:tc:SAML:2.0:metadata\"/>";
    when(service.buildSpMetadata(eq("corp"), anyString())).thenReturn(xml);

    MockHttpServletRequest first = request("GET", "/saml/corp/metadata");
    first.setScheme("https");
    first.setServerName("cms.example.com");
    first.setServerPort(443);
    MockHttpServletResponse firstRes = new MockHttpServletResponse();
    servlet.doGet(first, firstRes);
    assertEquals(200, firstRes.getStatus());

    MockHttpServletRequest throttled = request("GET", "/saml/corp/metadata");
    throttled.setScheme("https");
    throttled.setServerName("cms.example.com");
    throttled.setServerPort(443);
    MockHttpServletResponse throttledRes = new MockHttpServletResponse();
    servlet.doGet(throttled, throttledRes);

    assertEquals(429, throttledRes.getStatus());
    String retryAfter = throttledRes.getHeader("Retry-After");
    assertNotNull(retryAfter);
    assertEquals(60L, Long.parseLong(retryAfter));
    assertNull(throttled.getSession(false));
    verify(service, times(1)).buildSpMetadata(eq("corp"), anyString());
  }

  @Test
  void sloRouteIsPerIpThrottledBeforeTouchingTheSession() throws Exception {
    Properties props = new Properties();
    props.setProperty(PSSsoRequestRateLimiter.PROP_REQUESTS_PER_IP_PER_MINUTE, "1");
    props.setProperty(PSSsoRequestRateLimiter.PROP_LOGIN_PER_PROVIDER_PER_MINUTE, "100");
    useRateLimit(new PSAuthRateLimiter(), props);
    when(service.buildSpMetadata(eq("corp"), anyString()))
        .thenReturn("<md:EntityDescriptor xmlns:md=\"urn:oasis:names:tc:SAML:2.0:metadata\"/>");

    MockHttpServletRequest metadata = request("GET", "/saml/corp/metadata");
    metadata.setScheme("https");
    metadata.setServerName("cms.example.com");
    metadata.setServerPort(443);
    MockHttpServletResponse metadataRes = new MockHttpServletResponse();
    servlet.doGet(metadata, metadataRes);
    assertEquals(200, metadataRes.getStatus());

    MockHttpServletRequest slo = request("GET", "/saml/corp/slo");
    MockHttpSession session = new MockHttpSession();
    slo.setSession(session);
    MockHttpServletResponse sloRes = new MockHttpServletResponse();
    servlet.doGet(slo, sloRes);

    assertEquals(429, sloRes.getStatus());
    assertEquals("60", sloRes.getHeader("Retry-After"));
    assertFalse(session.isInvalid(), "throttled SLO must not terminate the session");
  }
}
