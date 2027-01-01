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
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.services.auth.policy.PSLoginPolicyDecision;
import com.percussion.security.PSRoleEntry;
import com.percussion.security.PSUserEntry;
import com.percussion.services.auth.sso.IPSSsoAccountLinkService;
import com.percussion.services.auth.sso.IPSSsoOidcLoginService;
import com.percussion.services.auth.sso.IPSSsoSingleLogoutService;
import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.services.auth.sso.PSSsoBackChannelLogoutUnavailableException;
import com.percussion.services.auth.sso.PSSsoLoginException;
import com.percussion.services.auth.sso.PSSsoLoginException.ErrorCode;
import com.percussion.services.auth.sso.PSSsoLoginResult;
import com.percussion.services.auth.sso.PSSsoLoginStart;
import com.percussion.services.auth.sso.PSSsoLoginState;
import com.percussion.services.auth.sso.PSSsoOidcLogoutToken;
import com.percussion.services.auth.sso.PSSsoProviderSummary;
import com.percussion.services.auth.sso.PSSsoSessionIdentity;
import com.percussion.services.auth.ratelimit.IPSAuthRateLimiter;
import com.percussion.services.auth.ratelimit.impl.PSAuthRateLimiter;
import com.percussion.services.auth.sso.impl.PSInMemorySsoStateStore;
import com.percussion.services.security.PSJaasUtils;
import com.percussion.services.security.PSServletRequestWrapper;
import com.percussion.utils.request.PSRequestInfoBase;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.nio.charset.StandardCharsets;
import java.net.URLEncoder;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Properties;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import javax.security.auth.Subject;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockHttpSession;

/** OIDC login servlet routes, state lifecycle, clean rejections, and session finalization (#8979). */
@Tag("UnitTest")
class PSSsoAuthServletTest {

  private static final String STATE = "stateValue0123456789ABCDEFGHIJKLMNOP";
  private static final String AUTH_URL =
      "http://127.0.0.1:18080/authorize?response_type=code&state=" + STATE;

  private IPSSsoOidcLoginService service;
  private PSSsoAuthServlet.SessionFinalizer finalizer;
  private PSSsoAuthServlet.PolicyEvaluator evaluator;
  private PSSsoAuthServlet.MfaChallengeStarter mfaStarter;
  private AtomicReference<Subject> finalizedSubject;
  private AtomicReference<String> finalizedUser;
  private AtomicReference<String> finalizedLocale;
  private List<PSLoginPolicyDecision> mfaDecisions;
  private List<String> mfaRedirects;
  private PSLoginPolicyDecision policyDecision;
  private IPSSsoStateStore stateStore;
  private PSSsoAuthServlet servlet;
  /** Simulated browser cookie jar for per-handshake state-binding cookies. */
  private List<Cookie> browserStateCookies;

  @BeforeEach
  void setUp() {
    service = mock(IPSSsoOidcLoginService.class);
    finalizedSubject = new AtomicReference<>();
    finalizedUser = new AtomicReference<>();
    finalizedLocale = new AtomicReference<>();
    mfaDecisions = new ArrayList<>();
    mfaRedirects = new ArrayList<>();
    policyDecision = PSLoginPolicyDecision.ALLOW_DIRECT_SESSION;
    browserStateCookies = new ArrayList<>();
    finalizer =
        (req, res, sub, locale) -> {
          finalizedSubject.set(sub);
          finalizedUser.set(PSSecurityFilter.extractSubjectUserName(new PSServletRequestWrapper(req, sub), sub));
          finalizedLocale.set(locale);
          return req;
        };
    evaluator = (req, res, sub, userName) -> policyDecision;
    mfaStarter =
        (req, res, sub, decision, safeRedirect, locale) -> {
          mfaDecisions.add(decision);
          mfaRedirects.add(safeRedirect);
        };
    stateStore = new PSInMemorySsoStateStore();
    servlet = new PSSsoAuthServlet(service, finalizer, evaluator, mfaStarter);
    servlet.setStateStore(stateStore);
    servlet.setRequestRateLimiter(
        new PSSsoRequestRateLimiter(PSAuthRateLimiter::new, Properties::new));
  }

  private static PSSsoLoginState state(long createdAt) {
    return new PSSsoLoginState(
        "corp", STATE, "nonceValue0123456789ABCDEFGHIJKL", "verifier",
        "http://localhost/auth/sso/corp/callback", "/cm/app/", "en-us", createdAt);
  }

  private static MockHttpServletRequest rawRequest(String pathInfo) {
    MockHttpServletRequest req = new MockHttpServletRequest("GET", "/auth/sso" + pathInfo);
    req.setPathInfo(pathInfo);
    return req;
  }

  /** New request carrying the browser's state-binding cookies (login-CSRF binding). */
  private MockHttpServletRequest request(String pathInfo) {
    MockHttpServletRequest req = rawRequest(pathInfo);
    if (!browserStateCookies.isEmpty()) {
      req.setCookies(browserStateCookies.toArray(new Cookie[0]));
    }
    return req;
  }

  /** Parses the per-handshake state-binding cookie from a login-start Set-Cookie header. */
  private static Cookie stateCookie(MockHttpServletResponse res) {
    String header = res.getHeader("Set-Cookie");
    if (header == null || !header.startsWith(PSSsoAuthServlet.STATE_COOKIE + "_")) {
      return null;
    }
    int equals = header.indexOf('=');
    if (equals <= 0) {
      return null;
    }
    int end = header.indexOf(';', equals);
    String name = header.substring(0, equals);
    String value = end < 0 ? header.substring(equals + 1) : header.substring(equals + 1, end);
    return new Cookie(name, value);
  }

  private void useRateLimit(IPSAuthRateLimiter buckets, Properties props) {
    servlet.setRequestRateLimiter(new PSSsoRequestRateLimiter(() -> buckets, () -> props));
  }

  private void rememberStateCookie(MockHttpServletResponse res) {
    Cookie cookie = stateCookie(res);
    if (cookie == null) {
      return;
    }
    browserStateCookies.removeIf(existing -> existing.getName().equals(cookie.getName()));
    browserStateCookies.add(cookie);
  }

  private MockHttpServletRequest startRequest() throws Exception {
    when(service.startLogin(anyString(), anyString(), anyString(), any()))
        .thenReturn(new PSSsoLoginStart(AUTH_URL, state(System.currentTimeMillis())));
    MockHttpServletRequest req = request("/corp/login");
    req.setParameter("sys_redirect", "/cm/app/");
    req.setParameter("j_locale", "fr-fr");
    MockHttpServletResponse res = new MockHttpServletResponse();
    servlet.doGet(req, res);
    assertEquals(AUTH_URL, res.getRedirectedUrl());
    rememberStateCookie(res);
    return req;
  }

  @Test
  void providersReturnsEnabledOidcAndSamlListAsJson() throws Exception {
    when(service.listEnabledProviders())
        .thenReturn(
            List.of(
                new PSSsoProviderSummary("corp", "Corp SSO", "OIDC"),
                new PSSsoProviderSummary("corp-saml", "Corp SAML", "SAML")));
    MockHttpServletRequest req = request("/providers");
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertEquals(200, res.getStatus());
    assertTrue(res.getContentAsString().contains("\"providers\""));
    assertTrue(res.getContentAsString().contains("\"id\":\"corp\""));
    assertTrue(res.getContentAsString().contains("\"displayName\":\"Corp SSO\""));
    assertTrue(res.getContentAsString().contains("\"type\":\"OIDC\""));
    assertTrue(res.getContentAsString().contains("\"id\":\"corp-saml\""));
    assertTrue(res.getContentAsString().contains("\"type\":\"SAML\""));
    assertTrue(res.getHeader("Cache-Control").contains("no-store"));
    // Unordered summaries (3-arg constructor) keep the pre-#9567 payload shape exactly.
    assertFalse(res.getContentAsString().contains("displayOrder"), res.getContentAsString());
  }

  /** Display order (#9567): configured orders ride the providers JSON as integers, in row order. */
  @Test
  void providersCarriesConfiguredDisplayOrderAsInteger() throws Exception {
    when(service.listEnabledProviders())
        .thenReturn(
            List.of(
                new PSSsoProviderSummary("zzz-first", "First SSO", "OIDC", 10),
                new PSSsoProviderSummary("aaa-second", "Second SSO", "SAML", 20),
                new PSSsoProviderSummary("mid-unordered", "Unordered SSO", "OIDC")));
    MockHttpServletRequest req = request("/providers");
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertEquals(200, res.getStatus());
    String body = res.getContentAsString();
    assertTrue(body.contains("\"displayOrder\":10"), body);
    assertTrue(body.contains("\"displayOrder\":20"), body);
    // Row sequence is the service's display order, preserved verbatim.
    assertTrue(
        body.indexOf("zzz-first") < body.indexOf("aaa-second")
            && body.indexOf("aaa-second") < body.indexOf("mid-unordered"),
        body);
    assertEquals(2, body.split("displayOrder").length - 1, body);
  }

  @Test
  void providersFailsSoftWhenServiceUnavailable() throws Exception {
    when(service.listEnabledProviders()).thenThrow(new IllegalStateException("down"));
    MockHttpServletRequest req = request("/providers");
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertEquals(200, res.getStatus());
    assertTrue(res.getContentAsString().contains("\"providers\":[]"));
  }

  // ------------------------------------------------------ public SP JWKS (#9512)

  @Test
  void spJwksReturnsPublishedDocumentAsJwkSet() throws Exception {
    String jwks = "{\"keys\":[{\"kty\":\"RSA\",\"kid\":\"thumbprint-1\"}]}";
    when(service.buildSpJwksJson("corp")).thenReturn(jwks);
    MockHttpServletRequest req = request("/corp/jwks");
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertEquals(200, res.getStatus());
    assertEquals(jwks, res.getContentAsString());
    assertTrue(res.getContentType().startsWith("application/jwk-set+json"));
    assertEquals("public, max-age=300", res.getHeader("Cache-Control"));
    assertEquals("nosniff", res.getHeader("X-Content-Type-Options"));
  }

  @Test
  void spJwksMapsUnknownAndUnsupportedProvidersTo404() throws Exception {
    when(service.buildSpJwksJson("missing"))
        .thenThrow(new PSSsoLoginException(ErrorCode.PROVIDER_NOT_FOUND, "not found"));
    when(service.buildSpJwksJson("adfs"))
        .thenThrow(new PSSsoLoginException(ErrorCode.PROVIDER_UNSUPPORTED, "saml"));
    when(service.buildSpJwksJson("certless"))
        .thenThrow(new PSSsoLoginException(ErrorCode.CONFIG_ERROR, "no cert"));

    MockHttpServletResponse missingRes = new MockHttpServletResponse();
    servlet.doGet(request("/missing/jwks"), missingRes);
    assertEquals(404, missingRes.getStatus());

    MockHttpServletResponse adfsRes = new MockHttpServletResponse();
    servlet.doGet(request("/adfs/jwks"), adfsRes);
    assertEquals(404, adfsRes.getStatus());

    MockHttpServletResponse certlessRes = new MockHttpServletResponse();
    servlet.doGet(request("/certless/jwks"), certlessRes);
    assertEquals(500, certlessRes.getStatus());
    assertFalse(certlessRes.getContentAsString().contains("no cert"));
  }

  @Test
  void spJwksBlankPublicationIsGeneric500AndPostIs405() throws Exception {
    when(service.buildSpJwksJson("corp")).thenReturn("  ");
    MockHttpServletResponse res = new MockHttpServletResponse();
    servlet.doGet(request("/corp/jwks"), res);
    assertEquals(500, res.getStatus());

    MockHttpServletRequest postReq = new MockHttpServletRequest("POST", "/auth/sso/corp/jwks");
    postReq.setPathInfo("/corp/jwks");
    MockHttpServletResponse postRes = new MockHttpServletResponse();
    servlet.doPost(postReq, postRes);
    assertEquals(405, postRes.getStatus());
    assertEquals("GET", postRes.getHeader("Allow"));
  }

  @Test
  void loginStartStoresPendingStateAndRedirectsToAuthorizationEndpoint() throws Exception {
    when(service.startLogin(anyString(), anyString(), anyString(), any()))
        .thenReturn(new PSSsoLoginStart(AUTH_URL, state(System.currentTimeMillis())));
    MockHttpServletRequest req = request("/corp/login");
    req.setParameter("sys_redirect", "/cm/app/spa.jsp?entry=home");
    req.setParameter("j_locale", "fr-fr");
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertEquals(302, res.getStatus());
    assertEquals(AUTH_URL, res.getRedirectedUrl());
    verify(service)
        .startLogin(
            eq("corp"),
            eq("http://localhost/auth/sso/corp/callback"),
            eq("/cm/app/spa.jsp?entry=home"),
            eq("fr-fr"));
    assertEquals(1, servlet.pendingLoginCount());
    assertNull(req.getSession(false), "login start must not bind pending state to a node session");
    String setCookie = res.getHeader("Set-Cookie");
    assertNotNull(setCookie);
    assertTrue(setCookie.startsWith(PSSsoAuthServlet.stateCookieName(STATE) + "=" + STATE));
    assertTrue(setCookie.contains("HttpOnly"));
    assertTrue(setCookie.contains("SameSite=Lax"));
    assertTrue(setCookie.contains("Max-Age=600"));
  }

  @Test
  void loginStartRejectsUnknownOrDisabledProviderWithCleanError() throws Exception {
    when(service.startLogin(anyString(), anyString(), anyString(), any()))
        .thenThrow(new PSSsoLoginException(ErrorCode.PROVIDER_DISABLED, "disabled"));
    MockHttpServletRequest req = request("/corp/login");
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertEquals(302, res.getStatus());
    assertTrue(res.getRedirectedUrl().startsWith("/login?j_error="));
    assertTrue(
        res.getRedirectedUrl()
            .contains(
                URLEncoder.encode(
                    PSSsoAuthServlet.messageFor(ErrorCode.PROVIDER_DISABLED),
                    StandardCharsets.UTF_8)));
    assertNull(req.getSession(false));
  }

  @Test
  void invalidProviderIdPathIsNotFound() throws Exception {
    for (String path :
        new String[] {"/../login", "/corp/extra/login", "/9bad/login", "/corp/callback/x"}) {
      MockHttpServletRequest req = request(path);
      MockHttpServletResponse res = new MockHttpServletResponse();
      servlet.doGet(req, res);
      assertEquals(404, res.getStatus(), "path " + path);
    }
  }

  @Test
  void callbackWithUnknownStateIsRejectedWithoutSession() throws Exception {
    MockHttpServletRequest req = request("/corp/callback");
    req.setParameter("code", "code-1");
    req.setParameter("state", "unknownState0123456789ABCDEFGHIJ");
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertEquals(302, res.getStatus());
    assertTrue(res.getRedirectedUrl().startsWith("/login?j_error="));
    assertNull(finalizedSubject.get());
    assertNull(finalizedUser.get());
    verify(service, never()).completeLogin(anyString(), anyString(), any());
  }

  @Test
  void callbackRejectsStateReplayAfterFirstUse() throws Exception {
    when(service.completeLogin(anyString(), anyString(), any()))
        .thenThrow(new PSSsoLoginException(ErrorCode.INVALID_NONCE, "bad nonce"));
    MockHttpServletRequest start = startRequest();
    MockHttpServletRequest first = request("/corp/callback");
    first.setSession(start.getSession());
    first.setParameter("code", "code-1");
    first.setParameter("state", STATE);
    MockHttpServletResponse firstRes = new MockHttpServletResponse();
    servlet.doGet(first, firstRes);
    assertNull(finalizedSubject.get());

    MockHttpServletRequest replay = request("/corp/callback");
    replay.setSession(start.getSession());
    replay.setParameter("code", "code-1");
    replay.setParameter("state", STATE);
    MockHttpServletResponse replayRes = new MockHttpServletResponse();
    servlet.doGet(replay, replayRes);

    assertTrue(replayRes.getRedirectedUrl().startsWith("/login?j_error="));
    verify(service, times(1)).completeLogin(anyString(), anyString(), any());
    assertNull(finalizedSubject.get());
  }

  @Test
  void callbackRejectsExpiredPendingState() throws Exception {
    stateStore.storePendingOidc(
        state(System.currentTimeMillis() - IPSSsoOidcLoginService.STATE_TTL_MILLIS - 1000L));
    MockHttpServletRequest req = request("/corp/callback");
    req.setParameter("code", "code-1");
    req.setParameter("state", STATE);
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertTrue(res.getRedirectedUrl().startsWith("/login?j_error="));
    assertNull(finalizedSubject.get());
    verify(service, never()).completeLogin(anyString(), anyString(), any());
  }

  @Test
  void callbackRejectsProviderMismatchAndConsumesState() throws Exception {
    MockHttpServletRequest start = startRequest();
    MockHttpServletRequest req = request("/other/callback");
    req.setSession(start.getSession());
    req.setParameter("code", "code-1");
    req.setParameter("state", STATE);
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertTrue(res.getRedirectedUrl().startsWith("/login?j_error="));
    verify(service, never()).completeLogin(anyString(), anyString(), any());
    assertEquals(0, servlet.pendingLoginCount());
  }

  @Test
  void pendingLoginStartedOnOneNodeCompletesCallbackOnAnotherNode() throws Exception {
    // #9547 cross-node proof: login starts on servlet A, the IdP callback lands on servlet B
    // (no sticky session). Both share one state store, modeling the database-backed production
    // store; B creates its own session and completes the sign-in from A's pending transaction.
    IPSSsoStateStore sharedStore = new PSInMemorySsoStateStore();
    PSSsoAuthServlet nodeA = new PSSsoAuthServlet(service, finalizer, evaluator, mfaStarter);
    nodeA.setStateStore(sharedStore);
    PSSsoAuthServlet nodeB = new PSSsoAuthServlet(service, finalizer, evaluator, mfaStarter);
    nodeB.setStateStore(sharedStore);

    when(service.startLogin(anyString(), anyString(), anyString(), any()))
        .thenReturn(new PSSsoLoginStart(AUTH_URL, state(System.currentTimeMillis())));
    MockHttpServletRequest loginReq = rawRequest("/corp/login");
    loginReq.setParameter("sys_redirect", "/cm/app/");
    loginReq.setParameter("j_locale", "en-us");
    MockHttpServletResponse loginRes = new MockHttpServletResponse();
    nodeA.doGet(loginReq, loginRes);
    assertEquals(AUTH_URL, loginRes.getRedirectedUrl());
    Cookie binding = stateCookie(loginRes);
    assertNotNull(binding);
    assertEquals(1, nodeB.pendingLoginCount());

    when(service.completeLogin(eq("corp"), eq("code-1"), any()))
        .thenReturn(new PSSsoLoginResult("oidc-user", List.of("Editor")));
    MockHttpServletRequest callbackReq = rawRequest("/corp/callback");
    callbackReq.setCookies(binding);
    callbackReq.setParameter("code", "code-1");
    callbackReq.setParameter("state", STATE);
    MockHttpServletResponse callbackRes = new MockHttpServletResponse();

    nodeB.doGet(callbackReq, callbackRes);

    assertEquals("/cm/app/", callbackRes.getRedirectedUrl());
    assertEquals("oidc-user", finalizedUser.get());
    assertNotNull(finalizedSubject.get());
    assertNotNull(callbackReq.getSession(false), "callback node creates its own HTTP session");
    assertEquals(0, sharedStore.pendingOidcCount());
  }

  @Test
  void callbackRejectsMissingOrMismatchedBrowserStateBinding() throws Exception {
    when(service.completeLogin(anyString(), anyString(), any()))
        .thenReturn(new PSSsoLoginResult("oidc-user", List.of("Editor")));

    startRequest();
    MockHttpServletRequest missing = rawRequest("/corp/callback");
    missing.setParameter("code", "code-1");
    missing.setParameter("state", STATE);
    MockHttpServletResponse missingRes = new MockHttpServletResponse();
    servlet.doGet(missing, missingRes);
    assertTrue(missingRes.getRedirectedUrl().startsWith("/login?j_error="));
    assertNull(finalizedSubject.get());
    verify(service, never()).completeLogin(anyString(), anyString(), any());

    startRequest();
    MockHttpServletRequest mismatched = rawRequest("/corp/callback");
    mismatched.setCookies(
        new Cookie(
            PSSsoAuthServlet.stateCookieName(STATE),
            "otherState0123456789ABCDEFGHIJKL"));
    mismatched.setParameter("code", "code-1");
    mismatched.setParameter("state", STATE);
    MockHttpServletResponse mismatchedRes = new MockHttpServletResponse();
    servlet.doGet(mismatched, mismatchedRes);
    assertTrue(mismatchedRes.getRedirectedUrl().startsWith("/login?j_error="));
    assertNull(finalizedSubject.get());
    verify(service, never()).completeLogin(anyString(), anyString(), any());
  }

  @Test
  void concurrentLoginStartsKeepBothStatesBoundForThisBrowser() throws Exception {
    String stateB = "stateValueB0123456789ABCDEFGHIJK";
    when(service.startLogin(anyString(), anyString(), anyString(), any()))
        .thenReturn(
            new PSSsoLoginStart(AUTH_URL, state(System.currentTimeMillis())),
            new PSSsoLoginStart(
                AUTH_URL,
                new PSSsoLoginState(
                    "corp",
                    stateB,
                    "nonceValueB0123456789ABCDEFGHIJK",
                    "verifier",
                    "http://localhost/auth/sso/corp/callback",
                    "/cm/app/",
                    "en-us",
                    System.currentTimeMillis())));

    MockHttpServletRequest firstLogin = rawRequest("/corp/login");
    firstLogin.setParameter("sys_redirect", "/cm/app/");
    firstLogin.setParameter("j_locale", "en-us");
    MockHttpServletResponse firstRes = new MockHttpServletResponse();
    servlet.doGet(firstLogin, firstRes);
    Cookie cookieA = stateCookie(firstRes);
    assertNotNull(cookieA);
    assertEquals(STATE, cookieA.getValue());

    // Second tab starts before the browser has processed the first response's cookie: both
    // login starts read an empty cookie jar, and each response must set its own per-handshake
    // cookie instead of overwriting a shared one.
    MockHttpServletRequest secondLogin = rawRequest("/corp/login");
    secondLogin.setParameter("sys_redirect", "/cm/app/");
    secondLogin.setParameter("j_locale", "en-us");
    MockHttpServletResponse secondRes = new MockHttpServletResponse();
    servlet.doGet(secondLogin, secondRes);
    Cookie cookieB = stateCookie(secondRes);
    assertNotNull(cookieB);
    assertEquals(stateB, cookieB.getValue());
    assertNotEquals(cookieA.getName(), cookieB.getName());
    assertEquals(2, servlet.pendingLoginCount());
    browserStateCookies.add(cookieA);
    browserStateCookies.add(cookieB);

    when(service.completeLogin(anyString(), anyString(), any()))
        .thenReturn(new PSSsoLoginResult("oidc-user", List.of("Editor")));
    MockHttpServletRequest callbackB = request("/corp/callback");
    callbackB.setParameter("code", "code-1");
    callbackB.setParameter("state", stateB);
    MockHttpServletResponse callbackBRes = new MockHttpServletResponse();
    servlet.doGet(callbackB, callbackBRes);
    assertEquals("/cm/app/", callbackBRes.getRedirectedUrl());
    assertNotNull(finalizedSubject.get());
    assertEquals(1, servlet.pendingLoginCount());

    finalizedSubject.set(null);
    finalizedUser.set(null);
    MockHttpServletRequest callbackA = request("/corp/callback");
    callbackA.setParameter("code", "code-1");
    callbackA.setParameter("state", STATE);
    MockHttpServletResponse callbackARes = new MockHttpServletResponse();
    servlet.doGet(callbackA, callbackARes);
    assertEquals("/cm/app/", callbackARes.getRedirectedUrl());
    assertNotNull(finalizedSubject.get());
    assertEquals(0, servlet.pendingLoginCount());
  }

  @Test
  void loginStartFailsClosedWhenStateStoreUnavailable() throws Exception {
    IPSSsoStateStore broken = mock(IPSSsoStateStore.class);
    doThrow(new IllegalStateException("store down")).when(broken).storePendingOidc(any());
    servlet.setStateStore(broken);
    when(service.startLogin(anyString(), anyString(), anyString(), any()))
        .thenReturn(new PSSsoLoginStart(AUTH_URL, state(System.currentTimeMillis())));
    MockHttpServletRequest req = rawRequest("/corp/login");
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertTrue(res.getRedirectedUrl().startsWith("/login?j_error="));
    assertNull(res.getHeader("Set-Cookie"));
  }

  @Test
  void callbackFailsClosedWhenStateStoreUnavailable() throws Exception {
    IPSSsoStateStore broken = mock(IPSSsoStateStore.class);
    when(broken.consumePendingOidc(anyString(), anyLong()))
        .thenThrow(new IllegalStateException("store down"));
    servlet.setStateStore(broken);
    MockHttpServletRequest req = rawRequest("/corp/callback");
    req.setCookies(new Cookie(PSSsoAuthServlet.stateCookieName(STATE), STATE));
    req.setParameter("code", "code-1");
    req.setParameter("state", STATE);
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertTrue(res.getRedirectedUrl().startsWith("/login?j_error="));
    verify(service, never()).completeLogin(anyString(), anyString(), any());
    assertNull(finalizedSubject.get());
  }

  @Test
  void callbackSurfacesIdpErrorParamCleanly() throws Exception {
    MockHttpServletRequest start = startRequest();
    MockHttpServletRequest req = request("/corp/callback");
    req.setSession(start.getSession());
    req.setParameter("error", "access_denied");
    req.setParameter("state", STATE);
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertTrue(res.getRedirectedUrl().startsWith("/login?j_error="));
    verify(service, never()).completeLogin(anyString(), anyString(), any());
    assertNull(finalizedSubject.get());
  }

  @Test
  void callbackSuccessFinalizesSessionAndRedirectsToPostLoginTarget() throws Exception {
    when(service.completeLogin(anyString(), anyString(), any()))
        .thenReturn(new PSSsoLoginResult("oidc-user", List.of("Editor")));
    MockHttpServletRequest start = startRequest();
    MockHttpServletRequest req = request("/corp/callback");
    req.setSession(start.getSession());
    req.setParameter("code", "code-1");
    req.setParameter("state", STATE);
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertEquals("/cm/app/", res.getRedirectedUrl());
    assertEquals("oidc-user", finalizedUser.get());
    assertEquals("en-us", finalizedLocale.get());
    assertNotNull(finalizedSubject.get());
    assertFalse(finalizedSubject.get().getPrincipals().isEmpty());
    assertEquals(0, servlet.pendingLoginCount());
    assertTrue(mfaDecisions.isEmpty());
    assertTrue(
        res.getHeaders("Set-Cookie").stream()
            .anyMatch(
                h ->
                    h.startsWith(PSSsoAuthServlet.stateCookieName(STATE) + "=;")
                        && h.contains("Max-Age=0")),
        "consumed handshake binding cookie must be cleared");
  }

  @Test
  void loginStartBoundsOutstandingStateCookiesAndCallbackClearsConsumedCookie() throws Exception {
    List<Cookie> existing = new ArrayList<>();
    for (int i = 0; i < PSSsoAuthServlet.MAX_PENDING_LOGINS; i++) {
      String stateValue = "stateCapValue00000000000000000" + i;
      existing.add(new Cookie(PSSsoAuthServlet.stateCookieName(stateValue), stateValue));
    }
    String newState = "stateCapValue000000000000000099";
    when(service.startLogin(anyString(), anyString(), anyString(), any()))
        .thenReturn(
            new PSSsoLoginStart(
                AUTH_URL,
                new PSSsoLoginState(
                    "corp",
                    newState,
                    "nonceCapValue0000000000000000",
                    "verifier",
                    "http://localhost/auth/sso/corp/callback",
                    "/cm/app/",
                    "en-us",
                    System.currentTimeMillis())));
    MockHttpServletRequest login = rawRequest("/corp/login");
    login.setCookies(existing.toArray(new Cookie[0]));
    login.setParameter("sys_redirect", "/cm/app/");
    login.setParameter("j_locale", "en-us");
    MockHttpServletResponse loginRes = new MockHttpServletResponse();

    servlet.doGet(login, loginRes);

    assertEquals(AUTH_URL, loginRes.getRedirectedUrl());
    List<String> loginCookies = loginRes.getHeaders("Set-Cookie");
    assertEquals(2, loginCookies.size(), "new cookie plus one oldest-cookie deletion");
    assertTrue(
        loginCookies.get(0).startsWith(PSSsoAuthServlet.stateCookieName(newState) + "=" + newState));
    assertTrue(loginCookies.get(1).startsWith(existing.get(0).getName() + "=;"));
    assertTrue(loginCookies.get(1).contains("Max-Age=0"));

    browserStateCookies.add(new Cookie(PSSsoAuthServlet.stateCookieName(newState), newState));
    when(service.completeLogin(anyString(), anyString(), any()))
        .thenReturn(new PSSsoLoginResult("oidc-user", List.of("Editor")));
    MockHttpServletRequest callback = request("/corp/callback");
    callback.setParameter("code", "code-1");
    callback.setParameter("state", newState);
    MockHttpServletResponse callbackRes = new MockHttpServletResponse();

    servlet.doGet(callback, callbackRes);

    assertEquals("/cm/app/", callbackRes.getRedirectedUrl());
    assertTrue(
        callbackRes.getHeaders("Set-Cookie").stream()
            .anyMatch(
                h ->
                    h.startsWith(PSSsoAuthServlet.stateCookieName(newState) + "=;")
                        && h.contains("Max-Age=0")));
  }

  @Test
  void callbackRejectionNeverFinalizesSessionAndUsesFixedMessage() throws Exception {
    when(service.completeLogin(anyString(), anyString(), any()))
        .thenThrow(new PSSsoLoginException(ErrorCode.INVALID_SIGNATURE, "secret token details"));
    MockHttpServletRequest start = startRequest();
    MockHttpServletRequest req = request("/corp/callback");
    req.setSession(start.getSession());
    req.setParameter("code", "code-1");
    req.setParameter("state", STATE);
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertNull(finalizedSubject.get());
    assertEquals(
        "/login?j_error="
            + URLEncoder.encode(
                PSSsoAuthServlet.messageFor(ErrorCode.INVALID_SIGNATURE),
                StandardCharsets.UTF_8),
        res.getRedirectedUrl());
    assertFalse(res.getRedirectedUrl().contains("secret"));
  }

  @Test
  void callbackRoutesToMfaChallengeWhenPolicyRequiresStepUp() throws Exception {
    when(service.completeLogin(anyString(), anyString(), any()))
        .thenReturn(new PSSsoLoginResult("oidc-user", List.of("Editor")));
    policyDecision = PSLoginPolicyDecision.REQUIRE_MFA_CHALLENGE;
    MockHttpServletRequest start = startRequest();
    MockHttpServletRequest req = request("/corp/callback");
    req.setSession(start.getSession());
    req.setParameter("code", "code-1");
    req.setParameter("state", STATE);
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertNull(finalizedSubject.get());
    assertEquals(List.of(PSLoginPolicyDecision.REQUIRE_MFA_CHALLENGE), mfaDecisions);
    assertEquals(List.of("/cm/app/"), mfaRedirects);
  }

  @Test
  void callbackRoutesToMfaChallengeCarryingPreCheckGenerationSnapshot() throws Exception {
    // #9727: the generation snapshot captured before the revocation tombstone check must reach
    // the MFA challenge starter so challenge completion can fence against a later bump.
    when(service.completeLogin(anyString(), anyString(), any()))
        .thenReturn(new PSSsoLoginResult("oidc-user", List.of("Editor")));
    policyDecision = PSLoginPolicyDecision.REQUIRE_MFA_CHALLENGE;
    PSSecurityFilter.sessionVersionResolver = user -> 3L;
    AtomicReference<Long> carried = new AtomicReference<>();
    mfaStarter =
        (req, res, sub, decision, safeRedirect, locale) ->
            carried.set(PSSecurityFilter.readExpectedSessionVersion(req));
    servlet = new PSSsoAuthServlet(service, finalizer, evaluator, mfaStarter);
    servlet.setStateStore(stateStore);
    try {
      MockHttpServletRequest start = startRequest();
      MockHttpServletRequest req = request("/corp/callback");
      req.setSession(start.getSession());
      req.setParameter("code", "code-1");
      req.setParameter("state", STATE);
      MockHttpServletResponse res = new MockHttpServletResponse();

      servlet.doGet(req, res);

      assertEquals(Long.valueOf(3L), carried.get());
    } finally {
      PSSecurityFilter.resetAuthHooksForTest();
    }
  }

  @Test
  void callbackFailsClosedWhenConcurrentLogoutBumpCommitsAfterPreCheckSnapshot() throws Exception {
    // #9727 interleaving: the revocation tombstone check passes, then a concurrent logout /
    // admin force sign-out commits its SESSION_VERSION bump before finalization. The callback
    // must fail closed instead of stamping the bumped generation into a fresh session.
    when(service.completeLogin(anyString(), anyString(), any()))
        .thenReturn(new PSSsoLoginResult("oidc-user", List.of("Editor")));
    PSSsoAuthServlet realFinalizeServlet =
        new PSSsoAuthServlet(
            service, PSSecurityFilter::finalizeAuthenticatedSession, evaluator, mfaStarter);
    realFinalizeServlet.setStateStore(stateStore);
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
      MockHttpServletRequest start = startRequest();
      MockHttpServletRequest req = request("/corp/callback");
      req.setSession(start.getSession());
      req.setParameter("code", "code-1");
      req.setParameter("state", STATE);
      MockHttpServletResponse res = new MockHttpServletResponse();

      Future<?> callback =
          pool.submit(
              () -> {
                realFinalizeServlet.doGet(req, res);
                return null;
              });
      assertTrue(snapshotCaptured.await(5, TimeUnit.SECONDS), "pre-check snapshot not captured");
      // Concurrent logout commits after the pre-check snapshot; the tombstone store itself stays
      // empty, so the revocation check passes and only the generation fence can reject.
      generation.set(2L);
      bumpCommitted.countDown();
      callback.get(10, TimeUnit.SECONDS);

      assertTrue(
          res.getRedirectedUrl() != null && res.getRedirectedUrl().startsWith("/login?j_error="),
          "revoked sign-in must redirect to the clean login error: " + res.getRedirectedUrl());
      assertNull(
          req.getSession(false).getAttribute(PSSecurityFilter.SUBJECT),
          "revoked sign-in must not stamp an authenticated subject");
      assertFalse(PSSecurityFilter.isAuthenticated(req));
    } finally {
      pool.shutdownNow();
      PSSecurityFilter.resetAuthHooksForTest();
      if (PSRequestInfoBase.isInited()) {
        PSRequestInfoBase.resetRequestInfo();
      }
    }
  }

  @Test
  void callbackSuccessStampsSsoSessionIdentityForSlo() throws Exception {
    when(service.completeLogin(anyString(), anyString(), any()))
        .thenReturn(
            new PSSsoLoginResult("oidc-user", List.of("Editor"), "sub-123", "id-token-value"));
    MockHttpServletRequest start = startRequest();
    MockHttpServletRequest req = request("/corp/callback");
    req.setSession(start.getSession());
    req.setParameter("code", "code-1");
    req.setParameter("state", STATE);
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertEquals("/cm/app/", res.getRedirectedUrl());
    Object identity = req.getSession(false).getAttribute(PSSsoSessionAttributes.ATTR_IDENTITY);
    assertEquals(
        new PSSsoSessionIdentity("corp", "OIDC", "sub-123", null, "id-token-value"), identity);
  }

  @Test
  void linkingLoginStartRequiresAuthenticatedSession() throws Exception {
    MockHttpServletRequest req = request("/corp/login");
    req.setParameter("perc_sso_link", "1");
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertTrue(res.getRedirectedUrl().startsWith("/login?j_error="));
    assertTrue(
        res.getRedirectedUrl()
            .contains(URLEncoder.encode("Sign in to your CMS account", StandardCharsets.UTF_8)));
    verify(service, never())
        .startLogin(anyString(), anyString(), anyString(), any(), any());
  }

  @Test
  void linkingCallbackLinksSubjectToSessionUserAndRedirectsToProfile() throws Exception {
    IPSSsoAccountLinkService links = mock(IPSSsoAccountLinkService.class);
    servlet.setAccountLinkService(links);
    PSSsoLoginState linkingState =
        new PSSsoLoginState(
            "corp",
            STATE,
            "nonceValue0123456789ABCDEFGHIJKL",
            "verifier",
            "http://localhost/auth/sso/corp/callback",
            "/cm/app/",
            "en-us",
            System.currentTimeMillis(),
            "alice");
    when(service.startLogin(anyString(), anyString(), anyString(), any(), eq("alice")))
        .thenReturn(new PSSsoLoginStart(AUTH_URL, linkingState));
    when(service.completeLogin(anyString(), anyString(), any()))
        .thenReturn(new PSSsoLoginResult("oidc-user", List.of("Editor"), "sub-123", "tok"));

    MockHttpServletRequest start = request("/corp/login");
    start.setParameter("perc_sso_link", "1");
    PSUserEntry entry =
        new PSUserEntry(
            "alice", 0, null, new PSRoleEntry[] {new PSRoleEntry("Editor", 0)}, null, null);
    start.getSession().setAttribute(
        PSSecurityFilter.SUBJECT, PSJaasUtils.userEntryToSubject(entry, null));
    MockHttpServletResponse startRes = new MockHttpServletResponse();
    servlet.doGet(start, startRes);
    assertEquals(AUTH_URL, startRes.getRedirectedUrl());
    rememberStateCookie(startRes);

    MockHttpServletRequest req = request("/corp/callback");
    req.setSession(start.getSession());
    req.setParameter("code", "code-1");
    req.setParameter("state", STATE);
    MockHttpServletResponse res = new MockHttpServletResponse();
    servlet.doGet(req, res);

    verify(links).link("corp", "OIDC", "sub-123", "alice");
    assertEquals("/cm/app/spa.jsp?entry=profile", res.getRedirectedUrl());
    assertNull(finalizedSubject.get(), "linking must not finalize a claim-mapped session");
  }

  @Test
  void linkingCallbackRejectsWhenAuthenticatedSessionIsMissingOrMismatched() throws Exception {
    IPSSsoAccountLinkService links = mock(IPSSsoAccountLinkService.class);
    servlet.setAccountLinkService(links);
    PSSsoLoginState linkingState =
        new PSSsoLoginState(
            "corp",
            STATE,
            "nonceValue0123456789ABCDEFGHIJKL",
            "verifier",
            "http://localhost/auth/sso/corp/callback",
            "/cm/app/",
            "en-us",
            System.currentTimeMillis(),
            "alice");
    when(service.startLogin(anyString(), anyString(), anyString(), any(), eq("alice")))
        .thenReturn(new PSSsoLoginStart(AUTH_URL, linkingState));
    when(service.completeLogin(anyString(), anyString(), any()))
        .thenReturn(new PSSsoLoginResult("oidc-user", List.of("Editor"), "sub-123", "tok"));

    MockHttpServletRequest start = rawRequest("/corp/login");
    start.setParameter("perc_sso_link", "1");
    start.getSession().setAttribute(PSSecurityFilter.SUBJECT, subject("alice"));
    MockHttpServletResponse startRes = new MockHttpServletResponse();
    servlet.doGet(start, startRes);
    rememberStateCookie(startRes);

    // The user signed out / the authenticated session expired before the IdP callback arrived.
    MockHttpServletRequest noAuth = rawRequest("/corp/callback");
    noAuth.setCookies(browserStateCookies.toArray(new Cookie[0]));
    noAuth.setParameter("code", "code-1");
    noAuth.setParameter("state", STATE);
    MockHttpServletResponse noAuthRes = new MockHttpServletResponse();
    servlet.doGet(noAuth, noAuthRes);
    assertTrue(noAuthRes.getRedirectedUrl().startsWith("/login?j_error="));
    verify(links, never()).link(anyString(), anyString(), anyString(), anyString());
    verify(service, never()).completeLogin(anyString(), anyString(), any());

    // A fresh linking handshake whose callback carries another user's authenticated session.
    MockHttpServletRequest start2 = rawRequest("/corp/login");
    start2.setParameter("perc_sso_link", "1");
    start2.getSession().setAttribute(PSSecurityFilter.SUBJECT, subject("alice"));
    MockHttpServletResponse startRes2 = new MockHttpServletResponse();
    servlet.doGet(start2, startRes2);
    rememberStateCookie(startRes2);
    MockHttpSession bobSession = new MockHttpSession();
    bobSession.setAttribute(PSSecurityFilter.SUBJECT, subject("bob"));
    MockHttpServletRequest wrongUser = rawRequest("/corp/callback");
    wrongUser.setSession(bobSession);
    wrongUser.setCookies(browserStateCookies.toArray(new Cookie[0]));
    wrongUser.setParameter("code", "code-1");
    wrongUser.setParameter("state", STATE);
    MockHttpServletResponse wrongUserRes = new MockHttpServletResponse();
    servlet.doGet(wrongUser, wrongUserRes);
    assertTrue(wrongUserRes.getRedirectedUrl().startsWith("/login?j_error="));
    verify(links, never()).link(anyString(), anyString(), anyString(), anyString());
    verify(service, never()).completeLogin(anyString(), anyString(), any());
  }

  private static Subject subject(String userName) {
    PSUserEntry entry =
        new PSUserEntry(
            userName, 0, null, new PSRoleEntry[] {new PSRoleEntry("Editor", 0)}, null, null);
    return PSJaasUtils.userEntryToSubject(entry, null);
  }

  @Test
  void loginErrorRedirectIsContextPrefixed() throws Exception {
    MockHttpServletRequest req = request("/corp/login");
    req.setContextPath("/Rhythmyx");
    when(service.startLogin(anyString(), anyString(), anyString(), any()))
        .thenThrow(new PSSsoLoginException(ErrorCode.PROVIDER_NOT_FOUND, "missing"));
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertTrue(res.getRedirectedUrl().startsWith("/Rhythmyx/login?j_error="));
  }

  @Test
  void contextPrefixedPathAddsContextOnlyWhenNeeded() {
    MockHttpServletRequest req = new MockHttpServletRequest("GET", "/x");
    req.setContextPath("/Rhythmyx");
    assertEquals(
        "/Rhythmyx/cm/app/", PSSsoAuthServlet.contextPrefixedPath(req, "/cm/app/"));
    assertEquals(
        "/Rhythmyx/cm/app/", PSSsoAuthServlet.contextPrefixedPath(req, "/Rhythmyx/cm/app/"));
    req.setContextPath("");
    assertEquals("/cm/app/", PSSsoAuthServlet.contextPrefixedPath(req, "/cm/app/"));
  }

  @Test
  void callbackRuntimeFailureRejectsCleanlyWithoutSession() throws Exception {
    when(service.completeLogin(anyString(), anyString(), any()))
        .thenThrow(new IllegalStateException("boom with secret details"));
    MockHttpServletRequest start = startRequest();
    MockHttpServletRequest req = request("/corp/callback");
    req.setSession(start.getSession());
    req.setParameter("code", "code-1");
    req.setParameter("state", STATE);
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertNull(finalizedSubject.get());
    assertTrue(res.getRedirectedUrl().startsWith("/login?j_error="));
    assertFalse(res.getRedirectedUrl().contains("boom"));
    assertFalse(res.getRedirectedUrl().contains("secret"));
  }

  @Test
  void messageMappingIsFixedAndNeverReflectsIdpData() {
    for (ErrorCode code : ErrorCode.values()) {
      String msg = PSSsoAuthServlet.messageFor(code);
      assertNotNull(msg);
      assertFalse(msg.isBlank(), "blank message for " + code);
    }
  }

  // ------------------------------------------------ OIDC back-channel logout (#9192)

  @AfterEach
  void clearOidcSessionRegistry() {
    PSSsoOidcSessionRegistry.clear();
  }

  private static MockHttpServletRequest postRequest(String pathInfo) {
    MockHttpServletRequest req = new MockHttpServletRequest("POST", "/auth/sso" + pathInfo);
    req.setPathInfo(pathInfo);
    return req;
  }

  @Test
  void backChannelLogoutValidTokenBumpsSessionVersionAndTerminatesMatchingSession()
      throws Exception {
    IPSSsoSingleLogoutService slo = mock(IPSSsoSingleLogoutService.class);
    servlet.setSingleLogoutService(slo);
    when(slo.verifyOidcBackChannelLogout("corp", "signed-logout-token"))
        .thenReturn(Optional.of(new PSSsoOidcLogoutToken("corp", "sub-1", "sid-1")));
    IPSSsoAccountLinkService links = mock(IPSSsoAccountLinkService.class);
    when(links.resolveLinkedUserName("corp", "sub-1")).thenReturn(Optional.of("linked-user"));
    servlet.setAccountLinkService(links);
    List<String> bumped = new ArrayList<>();
    servlet.setSessionVersionBumper(bumped::add);

    MockHttpSession registered = new MockHttpSession();
    PSSsoOidcSessionRegistry.register(registered, "corp", "sub-1", "sid-1", "reg-user");

    MockHttpServletRequest req = postRequest("/corp/backchannel-logout");
    req.setParameter("logout_token", "signed-logout-token");
    MockHttpServletResponse res = new MockHttpServletResponse();
    servlet.doPost(req, res);

    assertEquals(200, res.getStatus());
    assertTrue(bumped.contains("reg-user"), "registry user must be bumped: " + bumped);
    assertTrue(bumped.contains("linked-user"), "linked user must be bumped: " + bumped);
    assertTrue(registered.isInvalid(), "matching registered session must be invalidated");
  }

  @Test
  void backChannelLogoutSidOnlyTokenBumpsUserRegisteredOnAnotherNode() throws Exception {
    // #9534: the session lives on another node (shared registration row only, no local
    // HttpSession) and the logout token carries only sid — neither the local registry nor the
    // account-link lookup can resolve the CMS user, but the shared registration can.
    com.percussion.services.auth.sso.IPSSsoStateStore shared =
        new com.percussion.services.auth.sso.impl.PSInMemorySsoStateStore();
    PSSsoOidcSessionRegistry.setStateStoreForTest(shared);
    try {
      long now = System.currentTimeMillis();
      shared.recordSessionRegistration(
          "node-b-reg",
          com.percussion.services.auth.sso.IPSSsoStateStore.SessionProtocol.OIDC,
          "corp",
          "sub-b",
          "sid-b",
          "bob",
          now,
          now + com.percussion.services.auth.sso.IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS);

      IPSSsoSingleLogoutService slo = mock(IPSSsoSingleLogoutService.class);
      servlet.setSingleLogoutService(slo);
      when(slo.verifyOidcBackChannelLogout("corp", "sid-only-token"))
          .thenReturn(Optional.of(new PSSsoOidcLogoutToken("corp", null, "sid-b")));
      List<String> bumped = new ArrayList<>();
      servlet.setSessionVersionBumper(bumped::add);

      MockHttpServletRequest req = postRequest("/corp/backchannel-logout");
      req.setParameter("logout_token", "sid-only-token");
      MockHttpServletResponse res = new MockHttpServletResponse();
      servlet.doPost(req, res);

      assertEquals(200, res.getStatus());
      assertTrue(
          bumped.contains("bob"), "cross-node registered user must be bumped: " + bumped);
      assertTrue(
          shared.isSessionRevoked(
              com.percussion.services.auth.sso.IPSSsoStateStore.SessionProtocol.OIDC,
              "corp",
              "any-sub",
              "sid-b",
              now - 1_000L,
              System.currentTimeMillis()),
          "verified back-channel logout must leave a shared tombstone");
    } finally {
      PSSsoOidcSessionRegistry.clear();
    }
  }

  @Test
  void backChannelLogoutInvalidTokenReturns400WithNoSessionSideEffects() throws Exception {
    IPSSsoSingleLogoutService slo = mock(IPSSsoSingleLogoutService.class);
    servlet.setSingleLogoutService(slo);
    when(slo.verifyOidcBackChannelLogout(eq("corp"), anyString())).thenReturn(Optional.empty());
    IPSSsoAccountLinkService links = mock(IPSSsoAccountLinkService.class);
    servlet.setAccountLinkService(links);
    List<String> bumped = new ArrayList<>();
    servlet.setSessionVersionBumper(bumped::add);
    MockHttpSession registered = new MockHttpSession();
    PSSsoOidcSessionRegistry.register(registered, "corp", "sub-1", "sid-1", "reg-user");

    MockHttpServletRequest req = postRequest("/corp/backchannel-logout");
    req.setParameter("logout_token", "invalid-token");
    MockHttpServletResponse res = new MockHttpServletResponse();
    servlet.doPost(req, res);

    assertEquals(400, res.getStatus());
    assertTrue(bumped.isEmpty(), "invalid token must not bump SESSION_VERSION");
    assertFalse(registered.isInvalid(), "invalid token must not invalidate sessions");
    verify(links, never()).resolveLinkedUserName(anyString(), anyString());
  }

  @Test
  void backChannelLogoutMissingTokenReturns400AndSkipsVerification() throws Exception {
    IPSSsoSingleLogoutService slo = mock(IPSSsoSingleLogoutService.class);
    servlet.setSingleLogoutService(slo);

    MockHttpServletRequest req = postRequest("/corp/backchannel-logout");
    MockHttpServletResponse res = new MockHttpServletResponse();
    servlet.doPost(req, res);

    assertEquals(400, res.getStatus());
    verify(slo, never()).verifyOidcBackChannelLogout(anyString(), anyString());
  }

  @Test
  void backChannelLogoutGetIsMethodNotAllowedAndUnknownPostIsNotFound() throws Exception {
    MockHttpServletRequest getReq = request("/corp/backchannel-logout");
    MockHttpServletResponse getRes = new MockHttpServletResponse();
    servlet.doGet(getReq, getRes);
    assertEquals(405, getRes.getStatus());
    assertEquals("POST", getRes.getHeader("Allow"));

    MockHttpServletRequest postReq = postRequest("/corp/not-a-route");
    MockHttpServletResponse postRes = new MockHttpServletResponse();
    servlet.doPost(postReq, postRes);
    assertEquals(404, postRes.getStatus());
  }

  @Test
  void backChannelLogoutBumpFailureReturnsRetryable500AndReleasesReplay() throws Exception {
    IPSSsoSingleLogoutService slo = mock(IPSSsoSingleLogoutService.class);
    servlet.setSingleLogoutService(slo);
    when(slo.verifyOidcBackChannelLogout("corp", "retry-token"))
        .thenReturn(Optional.of(new PSSsoOidcLogoutToken("corp", "sub-1", "sid-1")));
    IPSSsoAccountLinkService links = mock(IPSSsoAccountLinkService.class);
    when(links.resolveLinkedUserName("corp", "sub-1")).thenReturn(Optional.empty());
    servlet.setAccountLinkService(links);
    servlet.setSessionVersionBumper(
        userName -> {
          throw new IllegalStateException("database unavailable");
        });
    MockHttpSession registered = new MockHttpSession();
    PSSsoOidcSessionRegistry.register(registered, "corp", "sub-1", "sid-1", "reg-user");

    MockHttpServletRequest req = postRequest("/corp/backchannel-logout");
    req.setParameter("logout_token", "retry-token");
    MockHttpServletResponse res = new MockHttpServletResponse();
    servlet.doPost(req, res);

    assertEquals(500, res.getStatus(), "failed invalidation must be a retryable server error");
    verify(slo).releaseOidcBackChannelLogoutReplay("corp", "retry-token");
    assertFalse(registered.isInvalid(), "failed invalidation must not claim session success");
  }

  @Test
  void backChannelLogoutAccountLinkLookupFailureIsRetryable() throws Exception {
    IPSSsoSingleLogoutService slo = mock(IPSSsoSingleLogoutService.class);
    servlet.setSingleLogoutService(slo);
    when(slo.verifyOidcBackChannelLogout("corp", "link-token"))
        .thenReturn(Optional.of(new PSSsoOidcLogoutToken("corp", "sub-1", null)));
    IPSSsoAccountLinkService links = mock(IPSSsoAccountLinkService.class);
    when(links.resolveLinkedUserName("corp", "sub-1"))
        .thenThrow(new IllegalStateException("link store unavailable"));
    servlet.setAccountLinkService(links);
    List<String> bumped = new ArrayList<>();
    servlet.setSessionVersionBumper(bumped::add);

    MockHttpServletRequest req = postRequest("/corp/backchannel-logout");
    req.setParameter("logout_token", "link-token");
    MockHttpServletResponse res = new MockHttpServletResponse();
    servlet.doPost(req, res);

    assertEquals(500, res.getStatus());
    assertTrue(bumped.isEmpty(), "link lookup failure must not bump an arbitrary user");
    verify(slo).releaseOidcBackChannelLogoutReplay("corp", "link-token");
  }

  @Test
  void backChannelLogoutVerificationUnavailableReturnsRetryable503() throws Exception {
    IPSSsoSingleLogoutService slo = mock(IPSSsoSingleLogoutService.class);
    servlet.setSingleLogoutService(slo);
    when(slo.verifyOidcBackChannelLogout("corp", "jwks-token"))
        .thenThrow(new PSSsoBackChannelLogoutUnavailableException("JWKS unavailable"));
    IPSSsoAccountLinkService links = mock(IPSSsoAccountLinkService.class);
    servlet.setAccountLinkService(links);
    List<String> bumped = new ArrayList<>();
    servlet.setSessionVersionBumper(bumped::add);

    MockHttpServletRequest req = postRequest("/corp/backchannel-logout");
    req.setParameter("logout_token", "jwks-token");
    MockHttpServletResponse res = new MockHttpServletResponse();
    servlet.doPost(req, res);

    assertEquals(503, res.getStatus(), "transient JWKS failure must be retryable");
    assertTrue(bumped.isEmpty());
    verify(slo, never()).releaseOidcBackChannelLogoutReplay(anyString(), anyString());
  }

  @Test
  void backChannelLogoutMissingAccountLinkServiceIsRetryable() throws Exception {
    IPSSsoSingleLogoutService slo = mock(IPSSsoSingleLogoutService.class);
    servlet.setSingleLogoutService(slo);
    when(slo.verifyOidcBackChannelLogout("corp", "nolink-token"))
        .thenReturn(Optional.of(new PSSsoOidcLogoutToken("corp", "sub-1", null)));
    // No account-link service override and no Spring context: resolveLinkService() is null.
    servlet.setAccountLinkService(null);
    List<String> bumped = new ArrayList<>();
    servlet.setSessionVersionBumper(bumped::add);

    MockHttpServletRequest req = postRequest("/corp/backchannel-logout");
    req.setParameter("logout_token", "nolink-token");
    MockHttpServletResponse res = new MockHttpServletResponse();
    servlet.doPost(req, res);

    assertEquals(500, res.getStatus(), "missing link service must not silently claim success");
    assertTrue(bumped.isEmpty());
    verify(slo).releaseOidcBackChannelLogoutReplay("corp", "nolink-token");
  }

  @Test
  void backChannelLogoutCancelsPendingMfaTransactionBeforeInvalidatingSession() throws Exception {
    IPSSsoSingleLogoutService slo = mock(IPSSsoSingleLogoutService.class);
    servlet.setSingleLogoutService(slo);
    when(slo.verifyOidcBackChannelLogout("corp", "mfa-token"))
        .thenReturn(Optional.of(new PSSsoOidcLogoutToken("corp", "sub-1", "sid-1")));
    IPSSsoAccountLinkService links = mock(IPSSsoAccountLinkService.class);
    when(links.resolveLinkedUserName("corp", "sub-1")).thenReturn(Optional.empty());
    servlet.setAccountLinkService(links);
    List<String> bumped = new ArrayList<>();
    servlet.setSessionVersionBumper(bumped::add);
    List<String> cancelled = new ArrayList<>();
    servlet.setMfaTransactionCanceller(cancelled::add);
    MockHttpSession registered = new MockHttpSession();
    PSSsoOidcSessionRegistry.register(registered, "corp", "sub-1", "sid-1", "reg-user");
    registered.setAttribute(
        PSSecurityFilter.ATTR_PENDING_MFA_TX,
        new PSSecurityFilter.PendingMfaContext("tx-awaiting-mfa", "reg-user", null));

    MockHttpServletRequest req = postRequest("/corp/backchannel-logout");
    req.setParameter("logout_token", "mfa-token");
    MockHttpServletResponse res = new MockHttpServletResponse();
    servlet.doPost(req, res);

    assertEquals(200, res.getStatus());
    assertEquals(List.of("tx-awaiting-mfa"), cancelled);
    assertTrue(registered.isInvalid());
  }

  @Test
  void backChannelLogoutMfaCancelFailureIsRetryable500() throws Exception {
    IPSSsoSingleLogoutService slo = mock(IPSSsoSingleLogoutService.class);
    servlet.setSingleLogoutService(slo);
    when(slo.verifyOidcBackChannelLogout("corp", "mfa-fail-token"))
        .thenReturn(Optional.of(new PSSsoOidcLogoutToken("corp", "sub-1", "sid-1")));
    IPSSsoAccountLinkService links = mock(IPSSsoAccountLinkService.class);
    when(links.resolveLinkedUserName("corp", "sub-1")).thenReturn(Optional.empty());
    servlet.setAccountLinkService(links);
    servlet.setSessionVersionBumper(userName -> {});
    servlet.setMfaTransactionCanceller(
        txId -> {
          throw new IllegalStateException("mfa store down");
        });
    MockHttpSession registered = new MockHttpSession();
    PSSsoOidcSessionRegistry.register(registered, "corp", "sub-1", "sid-1", "reg-user");
    registered.setAttribute(
        PSSecurityFilter.ATTR_PENDING_MFA_TX,
        new PSSecurityFilter.PendingMfaContext("tx-awaiting-mfa", "reg-user", null));

    MockHttpServletRequest req = postRequest("/corp/backchannel-logout");
    req.setParameter("logout_token", "mfa-fail-token");
    MockHttpServletResponse res = new MockHttpServletResponse();
    servlet.doPost(req, res);

    assertEquals(500, res.getStatus());
    verify(slo).releaseOidcBackChannelLogoutReplay("corp", "mfa-fail-token");
    assertFalse(registered.isInvalid(), "session must not be invalidated before MFA cancel");
  }

  @Test
  void backChannelLogoutContinuesWhenMatchedSessionIsAlreadyInvalidated() throws Exception {
    IPSSsoSingleLogoutService slo = mock(IPSSsoSingleLogoutService.class);
    servlet.setSingleLogoutService(slo);
    when(slo.verifyOidcBackChannelLogout("corp", "race-token"))
        .thenReturn(Optional.of(new PSSsoOidcLogoutToken("corp", "sub-1", "sid-1")));
    IPSSsoAccountLinkService links = mock(IPSSsoAccountLinkService.class);
    when(links.resolveLinkedUserName("corp", "sub-1")).thenReturn(Optional.empty());
    servlet.setAccountLinkService(links);
    List<String> bumped = new ArrayList<>();
    servlet.setSessionVersionBumper(bumped::add);
    MockHttpSession expired = new MockHttpSession() {
      @Override
      public Object getAttribute(String name) {
        if (PSSecurityFilter.ATTR_PENDING_MFA_TX.equals(name)) {
          throw new IllegalStateException("session already invalidated");
        }
        return super.getAttribute(name);
      }
    };
    MockHttpSession active = new MockHttpSession();
    PSSsoOidcSessionRegistry.register(expired, "corp", "sub-1", "sid-1", "user-1");
    PSSsoOidcSessionRegistry.register(active, "corp", "sub-1", "sid-1", "user-1");

    MockHttpServletRequest req = postRequest("/corp/backchannel-logout");
    req.setParameter("logout_token", "race-token");
    MockHttpServletResponse res = new MockHttpServletResponse();
    servlet.doPost(req, res);

    assertEquals(200, res.getStatus(), "an expired matched session must not abort logout");
    assertTrue(active.isInvalid(), "remaining matched sessions must still be terminated");
    verify(slo, never()).releaseOidcBackChannelLogoutReplay(anyString(), anyString());
  }

  // ------------------------------------------------ OIDC front-channel logout (#9563)

  @Test
  void frontChannelLogoutValidIssAndSidBumpsAndTerminatesOnlyMatchingSession() throws Exception {
    IPSSsoSingleLogoutService slo = mock(IPSSsoSingleLogoutService.class);
    servlet.setSingleLogoutService(slo);
    when(slo.verifyOidcFrontChannelLogout("corp", "https://idp.example.com", "sid-1"))
        .thenReturn(Optional.of(new PSSsoOidcLogoutToken("corp", null, "sid-1")));
    List<String> bumped = new ArrayList<>();
    servlet.setSessionVersionBumper(bumped::add);
    MockHttpSession matching = new MockHttpSession();
    PSSsoOidcSessionRegistry.register(matching, "corp", "sub-1", "sid-1", "reg-user");
    MockHttpSession otherSession = new MockHttpSession();
    PSSsoOidcSessionRegistry.register(otherSession, "corp", "sub-2", "sid-2", "other-user");

    MockHttpServletRequest req = request("/corp/frontchannel-logout");
    req.setParameter("iss", "https://idp.example.com");
    req.setParameter("sid", "sid-1");
    MockHttpServletResponse res = new MockHttpServletResponse();
    servlet.doGet(req, res);

    assertEquals(200, res.getStatus());
    assertEquals("no-store", res.getHeader("Cache-Control"));
    assertEquals(List.of("reg-user"), bumped);
    assertTrue(matching.isInvalid(), "matching registered session must be invalidated");
    assertFalse(otherSession.isInvalid(), "non-matching session must survive");
    assertNull(req.getSession(false), "front-channel logout must not create a session");
    assertFalse(
        res.getContentAsString().contains("sid-1"),
        "front-channel response must not echo request data");
  }

  @Test
  void frontChannelLogoutMismatchedIssuerReturns400WithNoSessionSideEffects() throws Exception {
    IPSSsoSingleLogoutService slo = mock(IPSSsoSingleLogoutService.class);
    servlet.setSingleLogoutService(slo);
    when(slo.verifyOidcFrontChannelLogout(eq("corp"), anyString(), eq("sid-1")))
        .thenReturn(Optional.empty());
    List<String> bumped = new ArrayList<>();
    servlet.setSessionVersionBumper(bumped::add);
    MockHttpSession registered = new MockHttpSession();
    PSSsoOidcSessionRegistry.register(registered, "corp", "sub-1", "sid-1", "reg-user");

    MockHttpServletRequest req = request("/corp/frontchannel-logout");
    req.setParameter("iss", "https://evil.example.com");
    req.setParameter("sid", "sid-1");
    MockHttpServletResponse res = new MockHttpServletResponse();
    servlet.doGet(req, res);

    assertEquals(400, res.getStatus());
    assertTrue(
        res.getHeader("Cache-Control").contains("no-store"),
        "rejections must stay non-cached");
    assertTrue(bumped.isEmpty(), "mismatched iss must not bump SESSION_VERSION");
    assertFalse(registered.isInvalid(), "mismatched iss must not invalidate sessions");
  }

  @Test
  void frontChannelLogoutUnknownSidIsIdempotent200WithNoSideEffects() throws Exception {
    IPSSsoSingleLogoutService slo = mock(IPSSsoSingleLogoutService.class);
    servlet.setSingleLogoutService(slo);
    when(slo.verifyOidcFrontChannelLogout("corp", "https://idp.example.com", "sid-unknown"))
        .thenReturn(Optional.of(new PSSsoOidcLogoutToken("corp", null, "sid-unknown")));
    List<String> bumped = new ArrayList<>();
    servlet.setSessionVersionBumper(bumped::add);
    MockHttpSession registered = new MockHttpSession();
    PSSsoOidcSessionRegistry.register(registered, "corp", "sub-1", "sid-1", "reg-user");

    MockHttpServletRequest req = request("/corp/frontchannel-logout");
    req.setParameter("iss", "https://idp.example.com");
    req.setParameter("sid", "sid-unknown");
    MockHttpServletResponse res = new MockHttpServletResponse();
    servlet.doGet(req, res);

    assertEquals(200, res.getStatus(), "already-gone sessions must answer the iframe with 200");
    assertEquals("no-store", res.getHeader("Cache-Control"));
    assertTrue(bumped.isEmpty(), "unknown sid must not bump any user");
    assertFalse(registered.isInvalid(), "unknown sid must not invalidate other sessions");
    assertNull(req.getSession(false), "front-channel logout must not create a session");
  }

  @Test
  void frontChannelLogoutMissingParamsReturns400AndSkipsVerification() throws Exception {
    IPSSsoSingleLogoutService slo = mock(IPSSsoSingleLogoutService.class);
    servlet.setSingleLogoutService(slo);

    MockHttpServletRequest noIss = request("/corp/frontchannel-logout");
    noIss.setParameter("sid", "sid-1");
    MockHttpServletResponse noIssRes = new MockHttpServletResponse();
    servlet.doGet(noIss, noIssRes);
    assertEquals(400, noIssRes.getStatus());

    MockHttpServletRequest noSid = request("/corp/frontchannel-logout");
    noSid.setParameter("iss", "https://idp.example.com");
    MockHttpServletResponse noSidRes = new MockHttpServletResponse();
    servlet.doGet(noSid, noSidRes);
    assertEquals(400, noSidRes.getStatus());

    MockHttpServletRequest blankSid = request("/corp/frontchannel-logout");
    blankSid.setParameter("iss", "https://idp.example.com");
    blankSid.setParameter("sid", "   ");
    MockHttpServletResponse blankSidRes = new MockHttpServletResponse();
    servlet.doGet(blankSid, blankSidRes);
    assertEquals(400, blankSidRes.getStatus());

    verify(slo, never()).verifyOidcFrontChannelLogout(anyString(), anyString(), anyString());
  }

  @Test
  void frontChannelLogoutPostIsMethodNotAllowedAndMalformedProviderIsNotFound() throws Exception {
    MockHttpServletRequest postReq = postRequest("/corp/frontchannel-logout");
    MockHttpServletResponse postRes = new MockHttpServletResponse();
    servlet.doPost(postReq, postRes);
    assertEquals(405, postRes.getStatus());
    assertEquals("GET", postRes.getHeader("Allow"));

    MockHttpServletRequest badProvider = request("/9corp/frontchannel-logout");
    badProvider.setParameter("iss", "https://idp.example.com");
    badProvider.setParameter("sid", "sid-1");
    MockHttpServletResponse badRes = new MockHttpServletResponse();
    servlet.doGet(badProvider, badRes);
    assertEquals(404, badRes.getStatus());
  }

  @Test
  void frontChannelLogoutSidOnlyBumpsUserRegisteredOnAnotherNode() throws Exception {
    // #9534 cross-node shape: shared registration row only (no local HttpSession); the sid
    // alone must resolve the CMS user for the SESSION_VERSION bump and leave a tombstone.
    com.percussion.services.auth.sso.IPSSsoStateStore shared =
        new com.percussion.services.auth.sso.impl.PSInMemorySsoStateStore();
    PSSsoOidcSessionRegistry.setStateStoreForTest(shared);
    try {
      long now = System.currentTimeMillis();
      shared.recordSessionRegistration(
          "node-b-reg",
          com.percussion.services.auth.sso.IPSSsoStateStore.SessionProtocol.OIDC,
          "corp",
          "sub-b",
          "sid-b",
          "bob",
          now,
          now + com.percussion.services.auth.sso.IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS);

      IPSSsoSingleLogoutService slo = mock(IPSSsoSingleLogoutService.class);
      servlet.setSingleLogoutService(slo);
      when(slo.verifyOidcFrontChannelLogout("corp", "https://idp.example.com", "sid-b"))
          .thenReturn(Optional.of(new PSSsoOidcLogoutToken("corp", null, "sid-b")));
      List<String> bumped = new ArrayList<>();
      servlet.setSessionVersionBumper(bumped::add);

      MockHttpServletRequest req = request("/corp/frontchannel-logout");
      req.setParameter("iss", "https://idp.example.com");
      req.setParameter("sid", "sid-b");
      MockHttpServletResponse res = new MockHttpServletResponse();
      servlet.doGet(req, res);

      assertEquals(200, res.getStatus());
      assertTrue(
          bumped.contains("bob"), "cross-node registered user must be bumped: " + bumped);
      assertTrue(
          shared.isSessionRevoked(
              com.percussion.services.auth.sso.IPSSsoStateStore.SessionProtocol.OIDC,
              "corp",
              "any-sub",
              "sid-b",
              now - 1_000L,
              System.currentTimeMillis()),
          "verified front-channel logout must leave a shared tombstone");
    } finally {
      PSSsoOidcSessionRegistry.clear();
    }
  }

  @Test
  void frontChannelLogoutBumpFailureReturns500WithoutTerminatingSession() throws Exception {
    IPSSsoSingleLogoutService slo = mock(IPSSsoSingleLogoutService.class);
    servlet.setSingleLogoutService(slo);
    when(slo.verifyOidcFrontChannelLogout("corp", "https://idp.example.com", "sid-1"))
        .thenReturn(Optional.of(new PSSsoOidcLogoutToken("corp", null, "sid-1")));
    servlet.setSessionVersionBumper(
        userName -> {
          throw new IllegalStateException("database unavailable");
        });
    MockHttpSession registered = new MockHttpSession();
    PSSsoOidcSessionRegistry.register(registered, "corp", "sub-1", "sid-1", "reg-user");

    MockHttpServletRequest req = request("/corp/frontchannel-logout");
    req.setParameter("iss", "https://idp.example.com");
    req.setParameter("sid", "sid-1");
    MockHttpServletResponse res = new MockHttpServletResponse();
    servlet.doGet(req, res);

    assertEquals(500, res.getStatus(), "failed invalidation must surface as a server error");
    assertFalse(registered.isInvalid(), "failed bump must not claim session termination");
  }

  @Test
  void callbackAbortsWhenBackChannelLogoutLandsDuringPolicyEvaluation() throws Exception {
    when(service.completeLogin(anyString(), anyString(), any()))
        .thenReturn(
            new PSSsoLoginResult(
                "oidc-user", List.of("Editor"), "sub-123", "id-token-value", "sid-1"));
    AtomicReference<MockHttpServletResponse> backChannelRes = new AtomicReference<>();
    AtomicReference<PSSsoAuthServlet> holder = new AtomicReference<>();
    PSSsoAuthServlet.PolicyEvaluator evaluator =
        (req, res, sub, userName) -> {
          try {
            MockHttpServletRequest backReq = postRequest("/corp/backchannel-logout");
            backReq.setParameter("logout_token", "race-token");
            MockHttpServletResponse backRes = new MockHttpServletResponse();
            holder.get().doPost(backReq, backRes);
            backChannelRes.set(backRes);
          } catch (Exception e) {
            throw new IllegalStateException(e);
          }
          return PSLoginPolicyDecision.ALLOW_DIRECT_SESSION;
        };
    PSSsoAuthServlet.MfaChallengeStarter noopMfa =
        (req, res, sub, decision, safeRedirect, locale) -> {};
    PSSsoAuthServlet interleaved =
        new PSSsoAuthServlet(service, finalizer, evaluator, noopMfa);
    holder.set(interleaved);
    IPSSsoSingleLogoutService slo = mock(IPSSsoSingleLogoutService.class);
    when(slo.verifyOidcBackChannelLogout("corp", "race-token"))
        .thenReturn(Optional.of(new PSSsoOidcLogoutToken("corp", "sub-123", "sid-1")));
    interleaved.setSingleLogoutService(slo);
    IPSSsoAccountLinkService links = mock(IPSSsoAccountLinkService.class);
    when(links.resolveLinkedUserName("corp", "sub-123")).thenReturn(Optional.empty());
    interleaved.setAccountLinkService(links);
    interleaved.setSessionVersionBumper(userName -> {});

    when(service.startLogin(anyString(), anyString(), anyString(), any()))
        .thenReturn(new PSSsoLoginStart(AUTH_URL, state(System.currentTimeMillis())));
    MockHttpServletRequest start = request("/corp/login");
    start.setParameter("sys_redirect", "/cm/app/");
    start.setParameter("j_locale", "en-us");
    MockHttpServletResponse startRes = new MockHttpServletResponse();
    interleaved.doGet(start, startRes);
    assertEquals(AUTH_URL, startRes.getRedirectedUrl());
    rememberStateCookie(startRes);

    MockHttpServletRequest req = request("/corp/callback");
    req.setSession(start.getSession());
    req.setParameter("code", "code-1");
    req.setParameter("state", STATE);
    MockHttpServletResponse res = new MockHttpServletResponse();
    interleaved.doGet(req, res);

    assertNotNull(backChannelRes.get());
    assertEquals(200, backChannelRes.get().getStatus());
    assertNull(finalizedSubject.get(), "aborted callback must not finalize a CMS session");
    assertTrue(res.getRedirectedUrl().startsWith("/login?j_error="));
    assertTrue(
        res.getRedirectedUrl()
            .contains(
                URLEncoder.encode(
                    PSSsoAuthServlet.messageFor(ErrorCode.INVALID_STATE),
                    StandardCharsets.UTF_8)));
  }

  @Test
  void callbackFinalizationSerializesWithConcurrentBackChannelLogout() throws Exception {
    when(service.completeLogin(anyString(), anyString(), any()))
        .thenReturn(
            new PSSsoLoginResult(
                "oidc-user", List.of("Editor"), "sub-123", "id-token-value", "sid-1"));
    AtomicReference<PSSsoAuthServlet> holder = new AtomicReference<>();
    AtomicReference<MockHttpServletResponse> backChannelRes = new AtomicReference<>();
    AtomicReference<Exception> logoutError = new AtomicReference<>();
    AtomicBoolean logoutFinishedDuringFinalize = new AtomicBoolean(false);
    AtomicBoolean callbackFinalized = new AtomicBoolean(false);
    CountDownLatch logoutDone = new CountDownLatch(1);
    PSSsoAuthServlet.SessionFinalizer blockingFinalizer =
        (freq, fres, sub, locale) -> {
          Thread logout =
              new Thread(
                  () -> {
                    try {
                      MockHttpServletRequest backReq = postRequest("/corp/backchannel-logout");
                      backReq.setParameter("logout_token", "race-token");
                      MockHttpServletResponse backRes = new MockHttpServletResponse();
                      holder.get().doPost(backReq, backRes);
                      backChannelRes.set(backRes);
                    } catch (Exception e) {
                      logoutError.set(e);
                    } finally {
                      logoutDone.countDown();
                    }
                  },
                  "test-backchannel-logout");
          logout.start();
          try {
            logoutFinishedDuringFinalize.set(logoutDone.await(250, TimeUnit.MILLISECONDS));
          } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
          }
          callbackFinalized.set(true);
          return freq;
        };
    PSSsoAuthServlet interleaved =
        new PSSsoAuthServlet(
            service,
            blockingFinalizer,
            (req, res, sub, userName) -> PSLoginPolicyDecision.ALLOW_DIRECT_SESSION,
            (req, res, sub, decision, safeRedirect, locale) -> {});
    holder.set(interleaved);
    IPSSsoSingleLogoutService slo = mock(IPSSsoSingleLogoutService.class);
    when(slo.verifyOidcBackChannelLogout("corp", "race-token"))
        .thenReturn(Optional.of(new PSSsoOidcLogoutToken("corp", "sub-123", "sid-1")));
    interleaved.setSingleLogoutService(slo);
    IPSSsoAccountLinkService links = mock(IPSSsoAccountLinkService.class);
    when(links.resolveLinkedUserName("corp", "sub-123")).thenReturn(Optional.empty());
    interleaved.setAccountLinkService(links);
    interleaved.setSessionVersionBumper(userName -> {});

    when(service.startLogin(anyString(), anyString(), anyString(), any()))
        .thenReturn(new PSSsoLoginStart(AUTH_URL, state(System.currentTimeMillis())));
    MockHttpServletRequest start = request("/corp/login");
    start.setParameter("sys_redirect", "/cm/app/");
    start.setParameter("j_locale", "en-us");
    MockHttpServletResponse startRes = new MockHttpServletResponse();
    interleaved.doGet(start, startRes);
    rememberStateCookie(startRes);

    MockHttpServletRequest req = request("/corp/callback");
    MockHttpSession callbackSession = (MockHttpSession) start.getSession();
    req.setSession(callbackSession);
    req.setParameter("code", "code-1");
    req.setParameter("state", STATE);
    MockHttpServletResponse res = new MockHttpServletResponse();
    interleaved.doGet(req, res);

    assertTrue(callbackFinalized.get());
    assertFalse(
        logoutFinishedDuringFinalize.get(),
        "back-channel logout must wait for an in-flight callback finalization to finish");
    assertTrue(logoutDone.await(5, TimeUnit.SECONDS), "logout must complete after finalization");
    assertNull(logoutError.get());
    assertNotNull(backChannelRes.get());
    assertEquals(200, backChannelRes.get().getStatus());
    assertTrue(
        callbackSession.isInvalid(), "logout after finalization must terminate the session");
    assertEquals("/cm/app/", res.getRedirectedUrl());
  }

  @Test
  void callbackAbortsWithoutStampingWhenSessionIsLoggedOutDuringTokenExchange() throws Exception {
    MockHttpServletRequest start = startRequest();
    MockHttpSession callbackSession = (MockHttpSession) start.getSession();
    when(service.completeLogin(anyString(), anyString(), any()))
        .thenAnswer(
            invocation -> {
              // Back-channel logout invalidates the pending browser session mid-exchange.
              PSSsoOidcSessionRegistry.markLoggedOut(callbackSession);
              callbackSession.invalidate();
              return new PSSsoLoginResult(
                  "oidc-user", List.of("Editor"), "sub-123", "id-token-value", "sid-1");
            });
    MockHttpServletRequest req = request("/corp/callback");
    req.setSession(callbackSession);
    req.setParameter("code", "code-1");
    req.setParameter("state", STATE);
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertNull(finalizedUser.get(), "logged-out callback must not finalize a session");
    assertTrue(res.getRedirectedUrl().startsWith("/login?j_error="));
    assertTrue(
        PSSsoSessionAttributes.read(req).isEmpty(),
        "logged-out callback must not stamp an SLO identity");
  }

  @Test
  void callbackAbortsWhenBackChannelLogoutArrivesBeforeFirstRegistrationDuringTokenExchange()
      throws Exception {
    IPSSsoSingleLogoutService slo = mock(IPSSsoSingleLogoutService.class);
    servlet.setSingleLogoutService(slo);
    when(slo.verifyOidcBackChannelLogout("corp", "early-token"))
        .thenReturn(Optional.of(new PSSsoOidcLogoutToken("corp", "sub-123", "sid-1")));
    IPSSsoAccountLinkService links = mock(IPSSsoAccountLinkService.class);
    when(links.resolveLinkedUserName("corp", "sub-123")).thenReturn(Optional.empty());
    servlet.setAccountLinkService(links);
    servlet.setSessionVersionBumper(userName -> {});
    AtomicReference<MockHttpServletResponse> logoutRes = new AtomicReference<>();
    when(service.completeLogin(anyString(), anyString(), any()))
        .thenAnswer(
            invocation -> {
              // Back-channel logout arrives during the browser's first token exchange, before
              // any OIDC session has been registered.
              MockHttpServletRequest backReq = postRequest("/corp/backchannel-logout");
              backReq.setParameter("logout_token", "early-token");
              MockHttpServletResponse backRes = new MockHttpServletResponse();
              servlet.doPost(backReq, backRes);
              logoutRes.set(backRes);
              return new PSSsoLoginResult(
                  "oidc-user", List.of("Editor"), "sub-123", "id-token-value", "sid-1");
            });
    MockHttpServletRequest start = startRequest();
    MockHttpServletRequest req = request("/corp/callback");
    req.setSession(start.getSession());
    req.setParameter("code", "code-1");
    req.setParameter("state", STATE);
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertNotNull(logoutRes.get());
    assertEquals(200, logoutRes.get().getStatus());
    assertNull(finalizedUser.get(), "sign-in revoked during token exchange must not finalize");
    assertTrue(res.getRedirectedUrl().startsWith("/login?j_error="));
    assertTrue(PSSsoSessionAttributes.read(req).isEmpty());
  }

  @Test
  void delayedCallbackCannotUndoLogoutThatArrivedAfterLoginStarted() throws Exception {
    IPSSsoSingleLogoutService slo = mock(IPSSsoSingleLogoutService.class);
    servlet.setSingleLogoutService(slo);
    when(slo.verifyOidcBackChannelLogout("corp", "early-token"))
        .thenReturn(Optional.of(new PSSsoOidcLogoutToken("corp", "sub-123", "sid-1")));
    IPSSsoAccountLinkService links = mock(IPSSsoAccountLinkService.class);
    when(links.resolveLinkedUserName("corp", "sub-123")).thenReturn(Optional.empty());
    servlet.setAccountLinkService(links);
    servlet.setSessionVersionBumper(userName -> {});
    when(service.completeLogin(anyString(), anyString(), any()))
        .thenReturn(
            new PSSsoLoginResult(
                "oidc-user", List.of("Editor"), "sub-123", "id-token-value", "sid-1"));
    MockHttpServletRequest start = startRequest();
    // Back-channel logout arrives while the browser is still at the IdP (nothing registered yet).
    MockHttpServletRequest backReq = postRequest("/corp/backchannel-logout");
    backReq.setParameter("logout_token", "early-token");
    MockHttpServletResponse backRes = new MockHttpServletResponse();
    servlet.doPost(backReq, backRes);
    assertEquals(200, backRes.getStatus());
    Thread.sleep(5);
    MockHttpServletRequest req = request("/corp/callback");
    req.setSession(start.getSession());
    req.setParameter("code", "code-1");
    req.setParameter("state", STATE);
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertNull(finalizedUser.get(), "delayed callback must not undo an intervening logout");
    assertTrue(res.getRedirectedUrl().startsWith("/login?j_error="));
    assertTrue(PSSsoSessionAttributes.read(req).isEmpty());
  }

  @Test
  void callbackSuccessRegistersOidcSessionForBackChannelLogout() throws Exception {
    when(service.completeLogin(anyString(), anyString(), any()))
        .thenReturn(
            new PSSsoLoginResult(
                "oidc-user", List.of("Editor"), "sub-123", "id-token-value", "idp-session-1"));
    MockHttpServletRequest start = startRequest();
    MockHttpServletRequest req = request("/corp/callback");
    req.setSession(start.getSession());
    req.setParameter("code", "code-1");
    req.setParameter("state", STATE);
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    assertEquals("/cm/app/", res.getRedirectedUrl());
    List<PSSsoOidcSessionRegistry.Match> matches =
        PSSsoOidcSessionRegistry.findMatching("corp", "sub-123", "idp-session-1");
    assertEquals(1, matches.size());
    assertEquals("oidc-user", matches.get(0).userName());
  }

  // ------------------------------------------------------ rate limiting (#9841)

  @Test
  void loginStartIsPerIpThrottledWith429AndRetryAfterBeforeStateOrIdpCall() throws Exception {
    Properties props = new Properties();
    props.setProperty(PSSsoRequestRateLimiter.PROP_REQUESTS_PER_IP_PER_MINUTE, "2");
    props.setProperty(PSSsoRequestRateLimiter.PROP_LOGIN_PER_PROVIDER_PER_MINUTE, "100");
    useRateLimit(new PSAuthRateLimiter(), props);
    when(service.startLogin(anyString(), anyString(), anyString(), any()))
        .thenReturn(new PSSsoLoginStart(AUTH_URL, state(System.currentTimeMillis())));

    for (int i = 0; i < 2; i++) {
      MockHttpServletRequest req = request("/corp/login");
      req.setParameter("sys_redirect", "/cm/app/");
      MockHttpServletResponse res = new MockHttpServletResponse();
      servlet.doGet(req, res);
      assertEquals(302, res.getStatus(), "request " + i);
      rememberStateCookie(res);
    }
    int pendingBeforeThrottle = servlet.pendingLoginCount();

    MockHttpServletRequest throttled = request("/corp/login");
    throttled.setParameter("sys_redirect", "/cm/app/");
    MockHttpServletResponse throttledRes = new MockHttpServletResponse();
    servlet.doGet(throttled, throttledRes);

    assertEquals(429, throttledRes.getStatus());
    String retryAfter = throttledRes.getHeader("Retry-After");
    assertNotNull(retryAfter, "429 must carry Retry-After");
    assertEquals(60L, Long.parseLong(retryAfter));
    assertTrue(throttledRes.getContentType().startsWith("application/json"));
    assertTrue(throttledRes.getContentAsString().contains("\"rate_limited\""));
    assertNull(throttled.getSession(false), "throttled login start must not create a session");
    assertEquals(
        pendingBeforeThrottle,
        servlet.pendingLoginCount(),
        "throttled login start must not allocate a pending state row");
    verify(service, times(2)).startLogin(anyString(), anyString(), anyString(), any());
  }

  @Test
  void loginStartIsPerProviderThrottledAcrossIpsAndOtherProviderStaysAllowed() throws Exception {
    Properties props = new Properties();
    props.setProperty(PSSsoRequestRateLimiter.PROP_REQUESTS_PER_IP_PER_MINUTE, "100");
    props.setProperty(PSSsoRequestRateLimiter.PROP_LOGIN_PER_PROVIDER_PER_MINUTE, "2");
    useRateLimit(new PSAuthRateLimiter(), props);
    when(service.startLogin(anyString(), anyString(), anyString(), any()))
        .thenReturn(new PSSsoLoginStart(AUTH_URL, state(System.currentTimeMillis())));

    for (String ip : List.of("203.0.113.7", "198.51.100.4")) {
      MockHttpServletRequest req = request("/corp/login");
      req.setRemoteAddr(ip);
      MockHttpServletResponse res = new MockHttpServletResponse();
      servlet.doGet(req, res);
      assertEquals(302, res.getStatus(), "login start from " + ip);
      rememberStateCookie(res);
    }

    // Third handshake for the same provider from another IP exhausts the provider budget.
    MockHttpServletRequest throttled = request("/corp/login");
    throttled.setRemoteAddr("192.0.2.9");
    MockHttpServletResponse throttledRes = new MockHttpServletResponse();
    servlet.doGet(throttled, throttledRes);
    assertEquals(429, throttledRes.getStatus());
    assertEquals("60", throttledRes.getHeader("Retry-After"));
    assertNull(throttled.getSession(false));
    verify(service, times(2)).startLogin(anyString(), anyString(), anyString(), any());

    // A different provider keeps its own handshake budget for the same source IP.
    when(service.startLogin(eq("other"), anyString(), anyString(), any()))
        .thenReturn(
            new PSSsoLoginStart(
                "http://127.0.0.1:18080/other/authorize",
                new PSSsoLoginState(
                    "other", STATE, "nonceValue0123456789ABCDEFGHIJKL", "verifier",
                    "http://localhost/auth/sso/other/callback", "/cm/app/", "en-us",
                    System.currentTimeMillis())));
    MockHttpServletRequest other = request("/other/login");
    other.setRemoteAddr("192.0.2.9");
    MockHttpServletResponse otherRes = new MockHttpServletResponse();
    servlet.doGet(other, otherRes);
    assertEquals(302, otherRes.getStatus());
    verify(service).startLogin(eq("other"), anyString(), anyString(), any());
  }

  @Test
  void callbackIsThrottledWith429WithoutConsumingStateOrCompletingLogin() throws Exception {
    Properties props = new Properties();
    props.setProperty(PSSsoRequestRateLimiter.PROP_REQUESTS_PER_IP_PER_MINUTE, "100");
    props.setProperty(PSSsoRequestRateLimiter.PROP_LOGIN_PER_PROVIDER_PER_MINUTE, "1");
    useRateLimit(new PSAuthRateLimiter(), props);
    startRequest();
    int pending = servlet.pendingLoginCount();
    assertEquals(1, pending);

    MockHttpServletRequest callback = request("/corp/callback");
    callback.setParameter("state", STATE);
    callback.setParameter("code", "code-1");
    MockHttpServletResponse res = new MockHttpServletResponse();
    servlet.doGet(callback, res);

    assertEquals(429, res.getStatus());
    assertEquals("60", res.getHeader("Retry-After"));
    assertNull(callback.getSession(false), "throttled callback must not create an HTTP session");
    assertEquals(pending, servlet.pendingLoginCount(), "throttled callback must not consume state");
    verify(service, never()).completeLogin(anyString(), anyString(), any());
  }

  @Test
  void nonHandshakeRoutesArePerIpThrottledBeforeHandlersRun() throws Exception {
    Properties props = new Properties();
    props.setProperty(PSSsoRequestRateLimiter.PROP_REQUESTS_PER_IP_PER_MINUTE, "1");
    props.setProperty(PSSsoRequestRateLimiter.PROP_LOGIN_PER_PROVIDER_PER_MINUTE, "100");
    useRateLimit(new PSAuthRateLimiter(), props);
    when(service.listEnabledProviders()).thenReturn(List.of());

    MockHttpServletRequest first = request("/providers");
    MockHttpServletResponse firstRes = new MockHttpServletResponse();
    servlet.doGet(first, firstRes);
    assertEquals(200, firstRes.getStatus());

    // The 429 preempts the handler: without throttling this would be 400 (missing iss/sid).
    MockHttpServletRequest throttled = request("/corp/frontchannel-logout");
    MockHttpServletResponse throttledRes = new MockHttpServletResponse();
    servlet.doGet(throttled, throttledRes);
    assertEquals(429, throttledRes.getStatus());
    assertEquals("60", throttledRes.getHeader("Retry-After"));
    assertNull(throttled.getSession(false));
  }

  @Test
  void backChannelPostIsPerIpThrottledWith429BeforeTokenValidation() throws Exception {
    Properties props = new Properties();
    props.setProperty(PSSsoRequestRateLimiter.PROP_REQUESTS_PER_IP_PER_MINUTE, "1");
    props.setProperty(PSSsoRequestRateLimiter.PROP_LOGIN_PER_PROVIDER_PER_MINUTE, "100");
    useRateLimit(new PSAuthRateLimiter(), props);

    MockHttpServletRequest first = request("/providers");
    MockHttpServletResponse firstRes = new MockHttpServletResponse();
    servlet.doGet(first, firstRes);
    assertEquals(200, firstRes.getStatus());

    MockHttpServletRequest post = new MockHttpServletRequest("POST", "/auth/sso/corp/backchannel-logout");
    post.setPathInfo("/corp/backchannel-logout");
    post.setParameter("logout_token", "token-value");
    MockHttpServletResponse postRes = new MockHttpServletResponse();
    servlet.doPost(post, postRes);
    assertEquals(429, postRes.getStatus());
    assertEquals("60", postRes.getHeader("Retry-After"));
    assertNull(post.getSession(false));
  }
}
