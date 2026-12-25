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
import com.percussion.services.auth.sso.PSSsoLoginException;
import com.percussion.services.auth.sso.PSSsoLoginException.ErrorCode;
import com.percussion.services.auth.sso.PSSsoLoginResult;
import com.percussion.services.auth.sso.PSSsoLoginStart;
import com.percussion.services.auth.sso.PSSsoLoginState;
import com.percussion.services.auth.sso.PSSsoProviderSummary;
import com.percussion.services.auth.sso.PSSsoSessionIdentity;
import com.percussion.services.security.PSJaasUtils;
import com.percussion.services.security.PSServletRequestWrapper;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.nio.charset.StandardCharsets;
import java.net.URLEncoder;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import javax.security.auth.Subject;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

/** OIDC login servlet routes, state lifecycle, clean rejections, and session finalization (#8979). */
@Tag("UnitTest")
class PSSsoAuthServletTest {

  private static final String STATE = "stateValue0123456789ABCDEFGHIJKLMNOP";
  private static final String AUTH_URL =
      "http://127.0.0.1:18080/authorize?response_type=code&state=" + STATE;

  private IPSSsoOidcLoginService service;
  private PSSsoAuthServlet.SessionFinalizer finalizer;
  private AtomicReference<Subject> finalizedSubject;
  private AtomicReference<String> finalizedUser;
  private AtomicReference<String> finalizedLocale;
  private List<PSLoginPolicyDecision> mfaDecisions;
  private List<String> mfaRedirects;
  private PSLoginPolicyDecision policyDecision;
  private PSSsoAuthServlet servlet;

  @BeforeEach
  void setUp() {
    service = mock(IPSSsoOidcLoginService.class);
    finalizedSubject = new AtomicReference<>();
    finalizedUser = new AtomicReference<>();
    finalizedLocale = new AtomicReference<>();
    mfaDecisions = new ArrayList<>();
    mfaRedirects = new ArrayList<>();
    policyDecision = PSLoginPolicyDecision.ALLOW_DIRECT_SESSION;
    finalizer =
        (req, res, sub, locale) -> {
          finalizedSubject.set(sub);
          finalizedUser.set(PSSecurityFilter.extractSubjectUserName(new PSServletRequestWrapper(req, sub), sub));
          finalizedLocale.set(locale);
          return req;
        };
    PSSsoAuthServlet.PolicyEvaluator evaluator =
        (req, res, sub, userName) -> policyDecision;
    PSSsoAuthServlet.MfaChallengeStarter mfaStarter =
        (req, res, sub, decision, safeRedirect, locale) -> {
          mfaDecisions.add(decision);
          mfaRedirects.add(safeRedirect);
        };
    servlet = new PSSsoAuthServlet(service, finalizer, evaluator, mfaStarter);
  }

  private static PSSsoLoginState state(long createdAt) {
    return new PSSsoLoginState(
        "corp", STATE, "nonceValue0123456789ABCDEFGHIJKL", "verifier",
        "http://localhost/auth/sso/corp/callback", "/cm/app/", "en-us", createdAt);
  }

  private static MockHttpServletRequest request(String pathInfo) {
    MockHttpServletRequest req = new MockHttpServletRequest("GET", "/auth/sso" + pathInfo);
    req.setPathInfo(pathInfo);
    return req;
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
    HttpSession session = req.getSession(false);
    assertNotNull(session);
    Object pending = session.getAttribute(PSSsoAuthServlet.ATTR_PENDING_LOGINS);
    assertTrue(pending instanceof Map);
    assertTrue(((Map<?, ?>) pending).containsKey(STATE));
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
    MockHttpServletRequest req = request("/corp/callback");
    Map<String, PSSsoLoginState> pending = new LinkedHashMap<>();
    pending.put(
        STATE,
        state(System.currentTimeMillis() - IPSSsoOidcLoginService.STATE_TTL_MILLIS - 1000L));
    req.getSession(true).setAttribute(PSSsoAuthServlet.ATTR_PENDING_LOGINS, pending);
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
    assertNull(start.getSession().getAttribute(PSSsoAuthServlet.ATTR_PENDING_LOGINS));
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
    assertNull(req.getSession(false).getAttribute(PSSsoAuthServlet.ATTR_PENDING_LOGINS));
    assertTrue(mfaDecisions.isEmpty());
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
}
