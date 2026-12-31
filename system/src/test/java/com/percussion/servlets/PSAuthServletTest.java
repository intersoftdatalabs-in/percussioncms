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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.security.PSRoleEntry;
import com.percussion.security.PSUserEntry;
import com.percussion.services.auth.account.IPSAccountSecurityService;
import com.percussion.services.security.PSJaasUtils;
import com.percussion.services.auth.account.PSEmailVerifyResult;
import com.percussion.services.auth.account.PSForgotUsernameResult;
import com.percussion.services.auth.mfa.IPSMfaService;
import com.percussion.services.auth.mfa.PSMfaChallengeOutcome;
import com.percussion.services.auth.mfa.PSMfaLockoutException;
import com.percussion.services.auth.mfa.PSMfaTxStatus;
import com.percussion.services.auth.mfa.PSPasskeyLoginOutcome;
import com.percussion.services.auth.mfa.PSPasskeyOptions;
import com.percussion.services.auth.mfa.PSTotpConfirmOutcome;
import com.percussion.services.auth.mfa.PSTotpEnrollmentStart;
import com.percussion.services.auth.mfa.PSTrustedDeviceIssued;
import com.intsof.percussioncms.auditlog.DefaultAuditLogService;
import com.intsof.percussioncms.auditlog.spi.ConcurrentMemoryAuditLogRepository;
import com.percussion.services.auth.ratelimit.PSAuthRateLimitException;
import com.percussion.services.auth.sso.PSSsoSessionIdentity;
import com.percussion.services.auth.recovery.IPSAccountRecoveryService;
import com.percussion.services.auth.recovery.PSAdminRecoveryRedeemResult;
import com.percussion.services.auth.recovery.PSForgotPasswordResult;
import com.percussion.services.auth.recovery.PSPasswordResetResult;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Properties;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockHttpSession;

@Tag("UnitTest")
class PSAuthServletTest {

  private IPSAccountSecurityService accountService;
  private IPSMfaService mfaService;
  private IPSAccountRecoveryService recoveryService;
  private PSAuthCsrfGuard csrfGuard;
  private PSAuthServlet servlet;

  @BeforeEach
  void setUp() {
    accountService = mock(IPSAccountSecurityService.class);
    mfaService = mock(IPSMfaService.class);
    recoveryService = mock(IPSAccountRecoveryService.class);
    csrfGuard = new PSAuthCsrfGuard(Properties::new);
    servlet =
        new PSAuthServlet(
            accountService, mfaService, recoveryService, csrfGuard, (req, res, sub, locale) -> req);
  }

  @Test
  void getVerifyEmailForwardsWithoutConsumingTokenSoEmailScannersCannotConsumeIt()
      throws Exception {
    MockHttpServletRequest req = new MockHttpServletRequest("GET", "/auth/verify-email");
    req.setPathInfo("/verify-email");
    req.setParameter("token", "secret-raw-token");
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doGet(req, res);

    verify(accountService, never()).confirmEmailVerification(anyString());
    assertEquals("/rxauth.jsp", res.getForwardedUrl());
    assertEquals("verify-email", req.getAttribute(PSAuthServlet.ATTR_VIEW));
    assertEquals("secret-raw-token", req.getAttribute(PSAuthServlet.ATTR_TOKEN));
    assertTrue(res.getHeader("Cache-Control").contains("no-store"));
  }

  @Test
  void postVerifyEmailRejectsMissingCsrfThenConsumesValidToken() throws Exception {
    MockHttpServletRequest unauthPost = new MockHttpServletRequest("POST", "/auth/verify-email");
    unauthPost.setPathInfo("/verify-email");
    MockHttpServletResponse denied = new MockHttpServletResponse();

    servlet.doPost(unauthPost, denied);
    assertEquals(403, denied.getStatus());
    verify(accountService, never()).confirmEmailVerification(anyString());

    MockHttpServletRequest getReq = new MockHttpServletRequest("GET", "/auth/verify-email");
    getReq.setPathInfo("/verify-email");
    servlet.doGet(getReq, new MockHttpServletResponse());
    String csrf = (String) getReq.getAttribute(PSAuthServlet.ATTR_CSRF_TOKEN);

    when(accountService.confirmEmailVerification("good-tok"))
        .thenReturn(
            new PSEmailVerifyResult(
                true, PSEmailVerifyResult.STATUS_VERIFIED, "Your email address has been verified."));

    MockHttpServletRequest post = new MockHttpServletRequest("POST", "/auth/verify-email");
    post.setPathInfo("/verify-email");
    post.setSession(getReq.getSession());
    post.addHeader(PSAuthCsrfGuard.HEADER_NAME, csrf);
    post.setContentType("application/json");
    post.setContent("{\"token\":\"good-tok\"}".getBytes(StandardCharsets.UTF_8));
    MockHttpServletResponse okRes = new MockHttpServletResponse();

    servlet.doPost(post, okRes);
    assertEquals(200, okRes.getStatus());
    assertTrue(okRes.getContentAsString().contains("\"verified\":true"));
  }

  @Test
  void postForgotUsernameReturnsGeneric200AndMapsRateLimitTo429() throws Exception {
    MockHttpServletRequest getReq = new MockHttpServletRequest("GET", "/auth/forgot-username");
    getReq.setPathInfo("/forgot-username");
    servlet.doGet(getReq, new MockHttpServletResponse());
    String csrf = (String) getReq.getAttribute(PSAuthServlet.ATTR_CSRF_TOKEN);

    when(accountService.requestForgotUsername("alice@example.com", "127.0.0.1"))
        .thenReturn(new PSForgotUsernameResult(true, "Generic message"));

    MockHttpServletRequest post = new MockHttpServletRequest("POST", "/auth/forgot-username");
    post.setPathInfo("/forgot-username");
    post.setSession(getReq.getSession());
    post.setRemoteAddr("127.0.0.1");
    post.addHeader(PSAuthCsrfGuard.HEADER_NAME, csrf);
    post.setContentType("application/json");
    post.setContent("{\"email\":\"alice@example.com\"}".getBytes(StandardCharsets.UTF_8));
    MockHttpServletResponse res = new MockHttpServletResponse();

    servlet.doPost(post, res);
    assertEquals(200, res.getStatus());
    assertTrue(res.getContentAsString().contains("\"accepted\":true"));

    when(accountService.requestForgotUsername("burst@example.com", "127.0.0.1"))
        .thenThrow(new PSAuthRateLimitException());
    MockHttpServletRequest burst = new MockHttpServletRequest("POST", "/auth/forgot-username");
    burst.setPathInfo("/forgot-username");
    burst.setSession(getReq.getSession());
    burst.setRemoteAddr("127.0.0.1");
    burst.addHeader(PSAuthCsrfGuard.HEADER_NAME, csrf);
    burst.setContentType("application/json");
    burst.setContent("{\"email\":\"burst@example.com\"}".getBytes(StandardCharsets.UTF_8));
    MockHttpServletResponse res429 = new MockHttpServletResponse();

    servlet.doPost(burst, res429);
    assertEquals(429, res429.getStatus());
  }

  @Test
  void getAndPostChallengeTotpAndRecoveryCodeAndCancelWork() throws Exception {
    when(mfaService.getTransactionStatus("tx-1"))
        .thenReturn(
            new PSMfaTxStatus(
                true,
                "tx-1",
                "MFA_CHALLENGE",
                "alice",
                "/cm/app/home",
                "en-us",
                List.of("Admin"),
                true,
                false,
                8L,
                Instant.now().plusSeconds(300)));
    // #9320: remembered-device policy enabled for the bootstrap + cookie assertions below.
    when(mfaService.getRememberDeviceDays()).thenReturn(30);

    MockHttpServletRequest getReq = new MockHttpServletRequest("GET", "/auth/challenge");
    getReq.setPathInfo("/challenge");
    getReq.setCookies(new Cookie(PSSecurityFilter.AUTH_TX_COOKIE_NAME, "tx-1"));
    MockHttpServletResponse getRes = new MockHttpServletResponse();

    servlet.doGet(getReq, getRes);
    assertEquals("/rxauth.jsp", getRes.getForwardedUrl());
    assertEquals("mfa-challenge", getReq.getAttribute(PSAuthServlet.ATTR_VIEW));
    String bootstrap = (String) getReq.getAttribute(PSAuthServlet.ATTR_BOOTSTRAP_JSON);
    assertTrue(bootstrap.contains("\"hasValidTx\":true"));
    assertTrue(bootstrap.contains("\"totpAvailable\":true"));
    assertTrue(bootstrap.contains("\"rememberDeviceDays\":30"));
    org.junit.jupiter.api.Assertions.assertFalse(bootstrap.contains("tx-1"));

    String csrf = (String) getReq.getAttribute(PSAuthServlet.ATTR_CSRF_TOKEN);

    // Invalid code returns 401
    when(mfaService.verifyChallengeTotp("tx-1", "000000", "127.0.0.1"))
        .thenReturn(
            new PSMfaChallengeOutcome(
                false, PSMfaChallengeOutcome.STATUS_INVALID_CODE, "Bad code", "alice", "", "", List.of(), 0L));
    MockHttpServletRequest badPost = new MockHttpServletRequest("POST", "/auth/challenge/totp");
    badPost.setPathInfo("/challenge/totp");
    badPost.setSession(getReq.getSession());
    badPost.setCookies(new Cookie(PSSecurityFilter.AUTH_TX_COOKIE_NAME, "tx-1"));
    badPost.setRemoteAddr("127.0.0.1");
    badPost.addHeader(PSAuthCsrfGuard.HEADER_NAME, csrf);
    badPost.setContentType("application/json");
    badPost.setContent("{\"code\":\"000000\"}".getBytes(StandardCharsets.UTF_8));
    MockHttpServletResponse res401 = new MockHttpServletResponse();
    servlet.doPost(badPost, res401);
    assertEquals(401, res401.getStatus());

    // Valid TOTP returns 200 and clears PERC_AUTH_TX cookie
    when(mfaService.verifyChallengeTotp("tx-1", "123456", "127.0.0.1"))
        .thenReturn(
            new PSMfaChallengeOutcome(
                true,
                PSMfaChallengeOutcome.STATUS_VERIFIED,
                "ok",
                "alice",
                "/cm/app/home",
                "en-us",
                List.of("Admin"),
                8L));
    // Issuance binds to the finalized session's SESSION_VERSION stamp (#9320 Codex P1).
    getReq.getSession().setAttribute(PSSecurityFilter.ATTR_SESSION_VERSION, 3L);
    when(mfaService.issueTrustedDevice("alice", "TestBrowser/1.0", 3L))
        .thenReturn(
            Optional.of(
                new PSTrustedDeviceIssued(
                    "td-1", "raw-trusted-token", Instant.now().plusSeconds(2592000), 2592000)));
    MockHttpServletRequest okPost = new MockHttpServletRequest("POST", "/auth/challenge/totp");
    okPost.setPathInfo("/challenge/totp");
    okPost.setSession(getReq.getSession());
    okPost.setCookies(new Cookie(PSSecurityFilter.AUTH_TX_COOKIE_NAME, "tx-1"));
    okPost.setRemoteAddr("127.0.0.1");
    okPost.addHeader("User-Agent", "TestBrowser/1.0");
    okPost.addHeader(PSAuthCsrfGuard.HEADER_NAME, csrf);
    okPost.setContentType("application/json");
    okPost.setContent(
        "{\"code\":\"123456\",\"rememberDevice\":true}".getBytes(StandardCharsets.UTF_8));
    MockHttpServletResponse res200 = new MockHttpServletResponse();
    servlet.doPost(okPost, res200);
    assertEquals(200, res200.getStatus());
    assertTrue(res200.getContentAsString().contains("\"authenticated\":true"));
    assertTrue(res200.getContentAsString().contains("\"/cm/app/home\""));
    assertTrue(
        res200.getHeaders("Set-Cookie").stream().anyMatch(c -> c.contains("Max-Age=0")));
    // #9320: rememberDevice=true issues the HttpOnly trusted-device cookie.
    assertTrue(
        res200
            .getHeaders("Set-Cookie")
            .stream()
            .anyMatch(
                c ->
                    c.contains(PSSecurityFilter.TRUSTED_DEVICE_COOKIE_NAME + "=raw-trusted-token")
                        && c.contains("HttpOnly")
                        && c.contains("Max-Age=2592000")));

    // Lockout maps to 423
    when(mfaService.verifyChallengeRecoveryCode("tx-1", "BAD", "127.0.0.1"))
        .thenThrow(new PSMfaLockoutException("Locked", Instant.now().plusSeconds(900)));
    MockHttpServletRequest lockedPost =
        new MockHttpServletRequest("POST", "/auth/challenge/recovery-code");
    lockedPost.setPathInfo("/challenge/recovery-code");
    lockedPost.setSession(getReq.getSession());
    lockedPost.setCookies(new Cookie(PSSecurityFilter.AUTH_TX_COOKIE_NAME, "tx-1"));
    lockedPost.setRemoteAddr("127.0.0.1");
    lockedPost.addHeader(PSAuthCsrfGuard.HEADER_NAME, csrf);
    lockedPost.setContentType("application/json");
    lockedPost.setContent("{\"code\":\"BAD\"}".getBytes(StandardCharsets.UTF_8));
    MockHttpServletResponse res423 = new MockHttpServletResponse();
    servlet.doPost(lockedPost, res423);
    assertEquals(423, res423.getStatus());
  }

  @Test
  void enrollOnlySetupStartConfirmAndCancelWork() throws Exception {
    when(mfaService.getTransactionStatus("enroll-1"))
        .thenReturn(
            new PSMfaTxStatus(
                true,
                "enroll-1",
                "ENROLL_ONLY",
                "bob",
                "/cm/app/",
                "en-us",
                List.of("Editor"),
                false,
                false,
                0L,
                Instant.now().plusSeconds(300)));

    MockHttpServletRequest getSetup = new MockHttpServletRequest("GET", "/auth/setup");
    getSetup.setPathInfo("/setup");
    getSetup.setCookies(new Cookie(PSSecurityFilter.AUTH_TX_COOKIE_NAME, "enroll-1"));
    MockHttpServletResponse setupRes = new MockHttpServletResponse();
    servlet.doGet(getSetup, setupRes);
    assertEquals("mfa-setup", getSetup.getAttribute(PSAuthServlet.ATTR_VIEW));
    String csrf = (String) getSetup.getAttribute(PSAuthServlet.ATTR_CSRF_TOKEN);

    when(mfaService.startEnrollOnlyTotp("enroll-1", null))
        .thenReturn(
            new PSTotpEnrollmentStart(
                "totp-id-1", "otpauth://totp/Percussion:bob?secret=ABC", "ABC", "Percussion", "bob", 6, 30));
    MockHttpServletRequest startPost = new MockHttpServletRequest("POST", "/auth/setup/totp/start");
    startPost.setPathInfo("/setup/totp/start");
    startPost.setSession(getSetup.getSession());
    startPost.setCookies(new Cookie(PSSecurityFilter.AUTH_TX_COOKIE_NAME, "enroll-1"));
    startPost.addHeader(PSAuthCsrfGuard.HEADER_NAME, csrf);
    MockHttpServletResponse startRes = new MockHttpServletResponse();
    servlet.doPost(startPost, startRes);
    assertEquals(200, startRes.getStatus());
    assertTrue(startRes.getContentAsString().contains("\"totpId\":\"totp-id-1\""));

    when(mfaService.completeEnrollOnlyTotp("enroll-1", "totp-id-1", "654321", "127.0.0.1"))
        .thenReturn(
            new PSTotpConfirmOutcome(
                true, List.of("11111-AAAAA"), "bob", "/cm/app/", "en-us", List.of("Editor"), "ok"));
    MockHttpServletRequest confirmPost =
        new MockHttpServletRequest("POST", "/auth/setup/totp/confirm");
    confirmPost.setPathInfo("/setup/totp/confirm");
    confirmPost.setSession(getSetup.getSession());
    confirmPost.setCookies(new Cookie(PSSecurityFilter.AUTH_TX_COOKIE_NAME, "enroll-1"));
    confirmPost.setRemoteAddr("127.0.0.1");
    confirmPost.addHeader(PSAuthCsrfGuard.HEADER_NAME, csrf);
    confirmPost.setContentType("application/json");
    confirmPost.setContent(
        "{\"totpId\":\"totp-id-1\",\"code\":\"654321\"}".getBytes(StandardCharsets.UTF_8));
    MockHttpServletResponse confirmRes = new MockHttpServletResponse();
    servlet.doPost(confirmPost, confirmRes);
    assertEquals(200, confirmRes.getStatus());
    assertTrue(confirmRes.getContentAsString().contains("\"enrolled\":true"));
    assertTrue(confirmRes.getContentAsString().contains("11111-AAAAA"));
  }

  @Test
  void passkeyChallengeAndSetupEndpointsWorkWithCsrf() throws Exception {
    when(mfaService.getTransactionStatus("tx-pk"))
        .thenReturn(
            new PSMfaTxStatus(
                true,
                "tx-pk",
                "MFA_CHALLENGE",
                "alice",
                "/cm/app/",
                "en-us",
                List.of("Admin"),
                true,
                true,
                8L,
                Instant.now().plusSeconds(300)));
    MockHttpServletRequest getChallenge = new MockHttpServletRequest("GET", "/auth/challenge");
    getChallenge.setPathInfo("/challenge");
    getChallenge.setCookies(new Cookie(PSSecurityFilter.AUTH_TX_COOKIE_NAME, "tx-pk"));
    servlet.doGet(getChallenge, new MockHttpServletResponse());
    String csrf = (String) getChallenge.getAttribute(PSAuthServlet.ATTR_CSRF_TOKEN);

    when(mfaService.startChallengePasskey("tx-pk", "http://localhost"))
        .thenReturn(new PSPasskeyOptions("w-tx-1", "{\"challenge\":\"abc\"}"));
    MockHttpServletRequest optsReq =
        new MockHttpServletRequest("POST", "/auth/challenge/passkey/options");
    optsReq.setPathInfo("/challenge/passkey/options");
    optsReq.setSession(getChallenge.getSession());
    optsReq.setCookies(new Cookie(PSSecurityFilter.AUTH_TX_COOKIE_NAME, "tx-pk"));
    optsReq.addHeader(PSAuthCsrfGuard.HEADER_NAME, csrf);
    MockHttpServletResponse optsRes = new MockHttpServletResponse();
    servlet.doPost(optsReq, optsRes);
    assertEquals(200, optsRes.getStatus());
    assertTrue(optsRes.getContentAsString().contains("\"challengeTxId\":\"w-tx-1\""));

    when(mfaService.verifyChallengePasskey("tx-pk", "w-tx-1", "{\"id\":\"c1\"}", "http://localhost", "127.0.0.1"))
        .thenReturn(
            new PSMfaChallengeOutcome(
                true,
                PSMfaChallengeOutcome.STATUS_VERIFIED,
                "Verified",
                "alice",
                "/cm/app/",
                "en-us",
                List.of("Admin"),
                8L));
    MockHttpServletRequest verifyReq =
        new MockHttpServletRequest("POST", "/auth/challenge/passkey/verify");
    verifyReq.setPathInfo("/challenge/passkey/verify");
    verifyReq.setSession(getChallenge.getSession());
    verifyReq.setCookies(new Cookie(PSSecurityFilter.AUTH_TX_COOKIE_NAME, "tx-pk"));
    verifyReq.setRemoteAddr("127.0.0.1");
    verifyReq.addHeader(PSAuthCsrfGuard.HEADER_NAME, csrf);
    verifyReq.setContentType("application/json");
    verifyReq.setContent(
        "{\"challengeTxId\":\"w-tx-1\",\"credentialJson\":\"{\\\"id\\\":\\\"c1\\\"}\"}"
            .getBytes(StandardCharsets.UTF_8));
    MockHttpServletResponse verifyRes = new MockHttpServletResponse();
    servlet.doPost(verifyReq, verifyRes);
    assertEquals(200, verifyRes.getStatus());
    assertTrue(verifyRes.getContentAsString().contains("\"authenticated\":true"));

    when(mfaService.startEnrollOnlyPasskey("enroll-pk", "Work", "http://localhost"))
        .thenReturn(new PSPasskeyOptions("reg-tx-1", "{\"rp\":{\"id\":\"localhost\"}}"));
    MockHttpServletRequest setupStart =
        new MockHttpServletRequest("POST", "/auth/setup/passkey/start");
    setupStart.setPathInfo("/setup/passkey/start");
    setupStart.setSession(getChallenge.getSession());
    setupStart.setCookies(new Cookie(PSSecurityFilter.AUTH_TX_COOKIE_NAME, "enroll-pk"));
    setupStart.addHeader(PSAuthCsrfGuard.HEADER_NAME, csrf);
    setupStart.setContentType("application/json");
    setupStart.setContent("{\"label\":\"Work\"}".getBytes(StandardCharsets.UTF_8));
    MockHttpServletResponse setupStartRes = new MockHttpServletResponse();
    servlet.doPost(setupStart, setupStartRes);
    assertEquals(200, setupStartRes.getStatus());
    assertTrue(setupStartRes.getContentAsString().contains("\"challengeTxId\":\"reg-tx-1\""));

    when(mfaService.completeEnrollOnlyPasskey(
            "enroll-pk", "reg-tx-1", "Work", "{\"id\":\"r1\"}", "http://localhost", "127.0.0.1"))
        .thenReturn(
            new PSTotpConfirmOutcome(
                true, List.of("AAAAA-BBBBB"), "bob", "/cm/app/", "en-us", List.of("Editor"), "ok"));
    MockHttpServletRequest setupFinish =
        new MockHttpServletRequest("POST", "/auth/setup/passkey/finish");
    setupFinish.setPathInfo("/setup/passkey/finish");
    setupFinish.setSession(getChallenge.getSession());
    setupFinish.setCookies(new Cookie(PSSecurityFilter.AUTH_TX_COOKIE_NAME, "enroll-pk"));
    setupFinish.setRemoteAddr("127.0.0.1");
    setupFinish.addHeader(PSAuthCsrfGuard.HEADER_NAME, csrf);
    setupFinish.setContentType("application/json");
    setupFinish.setContent(
        "{\"challengeTxId\":\"reg-tx-1\",\"label\":\"Work\",\"credentialJson\":\"{\\\"id\\\":\\\"r1\\\"}\"}"
            .getBytes(StandardCharsets.UTF_8));
    MockHttpServletResponse setupFinishRes = new MockHttpServletResponse();
    servlet.doPost(setupFinish, setupFinishRes);
    assertEquals(200, setupFinishRes.getStatus());
    assertTrue(setupFinishRes.getContentAsString().contains("\"enrolled\":true"));
    assertTrue(setupFinishRes.getContentAsString().contains("AAAAA-BBBBB"));
  }

  @Test
  void forgotResetPasswordAndAdminRecoveryGetAndPostRoutesEnforceCsrfAndDelegate()
      throws Exception {
    when(recoveryService.resolvePasswordMinLength()).thenReturn(14);

    MockHttpServletRequest getForgot = new MockHttpServletRequest("GET", "/auth/forgot-password");
    getForgot.setPathInfo("/forgot-password");
    servlet.doGet(getForgot, new MockHttpServletResponse());
    assertEquals("forgot-password", getForgot.getAttribute(PSAuthServlet.ATTR_VIEW));
    String csrf = (String) getForgot.getAttribute(PSAuthServlet.ATTR_CSRF_TOKEN);

    when(recoveryService.requestPasswordReset("alice", "127.0.0.1"))
        .thenReturn(new PSForgotPasswordResult(true, "Generic ack"));
    MockHttpServletRequest postForgot = new MockHttpServletRequest("POST", "/auth/forgot-password");
    postForgot.setPathInfo("/forgot-password");
    postForgot.setSession(getForgot.getSession());
    postForgot.setRemoteAddr("127.0.0.1");
    postForgot.addHeader(PSAuthCsrfGuard.HEADER_NAME, csrf);
    postForgot.setContentType("application/json");
    postForgot.setContent("{\"identifier\":\"alice\"}".getBytes(StandardCharsets.UTF_8));
    MockHttpServletResponse forgotRes = new MockHttpServletResponse();
    servlet.doPost(postForgot, forgotRes);
    assertEquals(200, forgotRes.getStatus());
    assertTrue(forgotRes.getContentAsString().contains("\"accepted\":true"));

    MockHttpServletRequest getReset = new MockHttpServletRequest("GET", "/auth/reset-password");
    getReset.setPathInfo("/reset-password");
    getReset.setParameter("token", "reset-tok-1");
    servlet.doGet(getReset, new MockHttpServletResponse());
    assertEquals("reset-password", getReset.getAttribute(PSAuthServlet.ATTR_VIEW));
    assertEquals("reset-tok-1", getReset.getAttribute(PSAuthServlet.ATTR_TOKEN));
    assertTrue(
        String.valueOf(getReset.getAttribute(PSAuthServlet.ATTR_BOOTSTRAP_JSON))
            .contains("\"passwordMinLength\":14"));
    verify(recoveryService, never()).completePasswordReset(anyString(), anyString(), anyString());

    when(recoveryService.completePasswordReset("reset-tok-1", "NewValidPassword12!", "127.0.0.1"))
        .thenReturn(
            new PSPasswordResetResult(true, PSPasswordResetResult.STATUS_RESET, "Updated"));
    MockHttpServletRequest postReset = new MockHttpServletRequest("POST", "/auth/reset-password");
    postReset.setPathInfo("/reset-password");
    postReset.setSession(getForgot.getSession());
    postReset.setRemoteAddr("127.0.0.1");
    postReset.addHeader(PSAuthCsrfGuard.HEADER_NAME, csrf);
    postReset.setContentType("application/json");
    postReset.setContent(
        "{\"token\":\"reset-tok-1\",\"newPassword\":\"NewValidPassword12!\"}"
            .getBytes(StandardCharsets.UTF_8));
    MockHttpServletResponse resetRes = new MockHttpServletResponse();
    servlet.doPost(postReset, resetRes);
    assertEquals(200, resetRes.getStatus());
    assertTrue(resetRes.getContentAsString().contains("\"reset\":true"));

    when(recoveryService.completePasswordReset("bad", "short", "127.0.0.1"))
        .thenReturn(
            new PSPasswordResetResult(
                false, PSPasswordResetResult.STATUS_PASSWORD_POLICY_VIOLATION, "Too short"));
    MockHttpServletRequest badReset = new MockHttpServletRequest("POST", "/auth/reset-password");
    badReset.setPathInfo("/reset-password");
    badReset.setSession(getForgot.getSession());
    badReset.setRemoteAddr("127.0.0.1");
    badReset.addHeader(PSAuthCsrfGuard.HEADER_NAME, csrf);
    badReset.setContentType("application/json");
    badReset.setContent(
        "{\"token\":\"bad\",\"newPassword\":\"short\"}".getBytes(StandardCharsets.UTF_8));
    MockHttpServletResponse badResetRes = new MockHttpServletResponse();
    servlet.doPost(badReset, badResetRes);
    assertEquals(400, badResetRes.getStatus());

    MockHttpServletRequest getBg = new MockHttpServletRequest("GET", "/auth/admin-recovery");
    getBg.setPathInfo("/admin-recovery");
    getBg.setParameter("token", "bg-tok-1");
    servlet.doGet(getBg, new MockHttpServletResponse());
    assertEquals("admin-recovery", getBg.getAttribute(PSAuthServlet.ATTR_VIEW));
    assertEquals("bg-tok-1", getBg.getAttribute(PSAuthServlet.ATTR_TOKEN));

    when(recoveryService.redeemAdminBreakGlass("bg-tok-1", "127.0.0.1"))
        .thenReturn(
            new PSAdminRecoveryRedeemResult(
                true, PSAdminRecoveryRedeemResult.STATUS_REDEEMED, "Cleared"));
    MockHttpServletRequest postBg = new MockHttpServletRequest("POST", "/auth/admin-recovery");
    postBg.setPathInfo("/admin-recovery");
    postBg.setContextPath("/Rhythmyx");
    postBg.setSession(getForgot.getSession());
    postBg.setRemoteAddr("127.0.0.1");
    postBg.addHeader(PSAuthCsrfGuard.HEADER_NAME, csrf);
    postBg.setContentType("application/json");
    postBg.setContent("{\"token\":\"bg-tok-1\"}".getBytes(StandardCharsets.UTF_8));
    MockHttpServletResponse bgRes = new MockHttpServletResponse();
    servlet.doPost(postBg, bgRes);
    assertEquals(200, bgRes.getStatus());
    assertTrue(bgRes.getContentAsString().contains("\"redeemed\":true"));
    assertTrue(bgRes.getContentAsString().contains("\"/Rhythmyx/login\""));
  }

  @Test
  void passkeyLoginOptionsAndVerifyFlowRespectCsrfPolicyAndSessionFinalize()
      throws Exception {
    when(mfaService.startLoginPasskey("alice", "http://localhost"))
        .thenReturn(new PSPasskeyOptions("w-login-1", "{\"challenge\":\"abc\"}"));
    when(mfaService.startLoginPasskey(null, "http://localhost"))
        .thenReturn(new PSPasskeyOptions("w-login-2", "{\"challenge\":\"def\"}"));

    MockHttpServletRequest getReq = new MockHttpServletRequest("GET", "/auth/forgot-username");
    getReq.setPathInfo("/forgot-username");
    servlet.doGet(getReq, new MockHttpServletResponse());
    String csrf = (String) getReq.getAttribute(PSAuthServlet.ATTR_CSRF_TOKEN);

    MockHttpServletRequest optsReq =
        new MockHttpServletRequest("POST", "/auth/login/passkey/options");
    optsReq.setPathInfo("/login/passkey/options");
    optsReq.setSession(getReq.getSession());
    optsReq.addHeader(PSAuthCsrfGuard.HEADER_NAME, csrf);
    optsReq.setContentType("application/json");
    optsReq.setContent("{\"username\":\"alice\"}".getBytes(StandardCharsets.UTF_8));
    MockHttpServletResponse optsRes = new MockHttpServletResponse();
    servlet.doPost(optsReq, optsRes);
    assertEquals(200, optsRes.getStatus());
    assertTrue(optsRes.getContentAsString().contains("\"challengeTxId\":\"w-login-1\""));
    assertTrue(optsRes.getContentAsString().contains("\"discoverable\":false"));

    MockHttpServletRequest discoverReq =
        new MockHttpServletRequest("POST", "/auth/login/passkey/options");
    discoverReq.setPathInfo("/login/passkey/options");
    discoverReq.setSession(getReq.getSession());
    discoverReq.addHeader(PSAuthCsrfGuard.HEADER_NAME, csrf);
    discoverReq.setContentType("application/json");
    discoverReq.setContent("{}".getBytes(StandardCharsets.UTF_8));
    MockHttpServletResponse discoverRes = new MockHttpServletResponse();
    servlet.doPost(discoverReq, discoverRes);
    assertEquals(200, discoverRes.getStatus());
    assertTrue(discoverRes.getContentAsString().contains("\"challengeTxId\":\"w-login-2\""));
    assertTrue(discoverRes.getContentAsString().contains("\"discoverable\":true"));

    PSAuthServlet passkeyServlet =
        new PSAuthServlet(
            accountService,
            mfaService,
            recoveryService,
            csrfGuard,
            (req, res, sub, locale) -> req,
            user -> "alice".equals(user) ? List.of("Admin") : List.of());

    when(mfaService.verifyLoginPasskey(
            "w-login-1", "{\"id\":\"c1\"}", "http://localhost", "127.0.0.1"))
        .thenReturn(
            new PSPasskeyLoginOutcome(
                true,
                PSPasskeyLoginOutcome.STATUS_VERIFIED,
                "Sign-in successful.",
                "alice"));
    MockHttpServletRequest verifyReq =
        new MockHttpServletRequest("POST", "/auth/login/passkey/verify");
    verifyReq.setPathInfo("/login/passkey/verify");
    verifyReq.setContextPath("/Rhythmyx");
    verifyReq.setSession(getReq.getSession());
    verifyReq.setRemoteAddr("127.0.0.1");
    verifyReq.addHeader(PSAuthCsrfGuard.HEADER_NAME, csrf);
    verifyReq.setContentType("application/json");
    verifyReq.setContent(
        "{\"challengeTxId\":\"w-login-1\",\"credentialJson\":\"{\\\"id\\\":\\\"c1\\\"}\",\"sys_redirect\":\"/cm/app/spa.jsp?entry=home\",\"j_locale\":\"en-us\"}"
            .getBytes(StandardCharsets.UTF_8));
    MockHttpServletResponse verifyRes = new MockHttpServletResponse();
    passkeyServlet.doPost(verifyReq, verifyRes);
    assertEquals(200, verifyRes.getStatus());
    assertTrue(verifyRes.getContentAsString().contains("\"authenticated\":true"));
    assertTrue(
        verifyRes.getContentAsString().contains("\"/Rhythmyx/cm/app/spa.jsp?entry=home\""));
    verify(mfaService).markStepUpAssured(any());

    // Failed verification returns 401 without finalizing a session.
    when(mfaService.verifyLoginPasskey(
            "w-login-1", "{\"id\":\"c1\"}", "http://localhost", "127.0.0.1"))
        .thenReturn(
            new PSPasskeyLoginOutcome(
                false,
                PSPasskeyLoginOutcome.STATUS_INVALID_CREDENTIAL,
                "Passkey sign-in failed.",
                ""));
    MockHttpServletRequest badVerify = newLoginPasskeyVerifyRequest(getReq.getSession(), csrf);
    MockHttpServletResponse badRes = new MockHttpServletResponse();
    passkeyServlet.doPost(badVerify, badRes);
    assertEquals(401, badRes.getStatus());

    // Account with no roles is rejected without finalizing a session.
    when(mfaService.verifyLoginPasskey(
            "w-login-1", "{\"id\":\"c1\"}", "http://localhost", "127.0.0.1"))
        .thenReturn(
            new PSPasskeyLoginOutcome(
                true,
                PSPasskeyLoginOutcome.STATUS_VERIFIED,
                "Sign-in successful.",
                "noroles"));
    MockHttpServletResponse noRolesRes = new MockHttpServletResponse();
    passkeyServlet.doPost(newLoginPasskeyVerifyRequest(getReq.getSession(), csrf), noRolesRes);
    assertEquals(403, noRolesRes.getStatus());

    // Lockout and rate-limit exceptions map to 423 / 429.
    when(mfaService.verifyLoginPasskey(
            "w-login-1", "{\"id\":\"c1\"}", "http://localhost", "127.0.0.1"))
        .thenThrow(new PSMfaLockoutException("locked", Instant.now().plusSeconds(60)));
    MockHttpServletResponse lockedRes = new MockHttpServletResponse();
    passkeyServlet.doPost(newLoginPasskeyVerifyRequest(getReq.getSession(), csrf), lockedRes);
    assertEquals(423, lockedRes.getStatus());

    org.mockito.Mockito.doThrow(new PSAuthRateLimitException("slow down"))
        .when(mfaService)
        .verifyLoginPasskey("w-login-1", "{\"id\":\"c1\"}", "http://localhost", "127.0.0.1");
    MockHttpServletResponse limitRes = new MockHttpServletResponse();
    passkeyServlet.doPost(newLoginPasskeyVerifyRequest(getReq.getSession(), csrf), limitRes);
    assertEquals(429, limitRes.getStatus());
  }

  @Test
  void mfaCompletionRejectedWhenBackChannelLogoutRevokesSessionDuringVerification()
      throws Exception {
    PSAuthCsrfGuard guard = new PSAuthCsrfGuard(Properties::new);
    AtomicBoolean finalized = new AtomicBoolean(false);
    PSAuthServlet mfaServlet =
        new PSAuthServlet(
            accountService,
            mfaService,
            recoveryService,
            guard,
            (req, res, sub, locale) -> {
              finalized.set(true);
              return req;
            });
    MockHttpServletRequest getReq = new MockHttpServletRequest("GET", "/auth/challenge");
    getReq.setPathInfo("/challenge");
    getReq.setCookies(new Cookie(PSSecurityFilter.AUTH_TX_COOKIE_NAME, "tx-race"));
    when(mfaService.getTransactionStatus("tx-race"))
        .thenReturn(
            new PSMfaTxStatus(
                true,
                "tx-race",
                "MFA_CHALLENGE",
                "alice",
                "/cm/app/",
                "en-us",
                List.of("Editor"),
                false,
                false,
                0L,
                Instant.now().plusSeconds(300)));
    mfaServlet.doGet(getReq, new MockHttpServletResponse());
    String csrf = (String) getReq.getAttribute(PSAuthServlet.ATTR_CSRF_TOKEN);
    MockHttpSession browserSession = (MockHttpSession) getReq.getSession();
    PSSsoOidcSessionRegistry.register(browserSession, "corp", "sub-alice", "sid", "alice");

    when(mfaService.verifyChallengeTotp("tx-race", "123456", "127.0.0.1"))
        .thenAnswer(
            invocation -> {
              // Back-channel logout revokes the registered session mid-verification.
              PSSsoOidcSessionRegistry.markLoggedOut(browserSession);
              browserSession.invalidate();
              return new PSMfaChallengeOutcome(
                  true,
                  PSMfaChallengeOutcome.STATUS_VERIFIED,
                  "ok",
                  "alice",
                  "/cm/app/",
                  "en-us",
                  List.of("Editor"),
                  8L);
            });
    MockHttpServletRequest post = new MockHttpServletRequest("POST", "/auth/challenge/totp");
    post.setPathInfo("/challenge/totp");
    post.setSession(browserSession);
    post.setCookies(new Cookie(PSSecurityFilter.AUTH_TX_COOKIE_NAME, "tx-race"));
    post.setRemoteAddr("127.0.0.1");
    post.addHeader(PSAuthCsrfGuard.HEADER_NAME, csrf);
    post.setContentType("application/json");
    post.setContent("{\"code\":\"123456\"}".getBytes(StandardCharsets.UTF_8));
    MockHttpServletResponse res = new MockHttpServletResponse();
    try {
      mfaServlet.doPost(post, res);

      assertEquals(401, res.getStatus());
      assertFalse(finalized.get(), "revoked MFA session must never finalize a CMS session");
    } finally {
      PSSsoOidcSessionRegistry.clear();
    }
  }

  @Test
  void mfaCompletionRejectedWhenPreChallengeSessionVersionBumped() throws Exception {
    // #9727: the challenge captured generation 1 at creation; a logout / admin force sign-out
    // committed the bump to 2 while the challenge was pending. Completion must fail closed.
    AtomicBoolean finalized = new AtomicBoolean(false);
    PSAuthServlet mfaServlet =
        new PSAuthServlet(
            accountService,
            mfaService,
            recoveryService,
            csrfGuard,
            (req, res, sub, locale) -> {
              finalized.set(true);
              return req;
            },
            user -> List.of("Editor"));
    MockHttpSession session = new MockHttpSession();
    session.setAttribute(
        PSSecurityFilter.ATTR_PENDING_MFA_TX,
        new PSSecurityFilter.PendingMfaContext("tx-9727", "alice", null, null, false, 1L));
    when(mfaService.getTransactionStatus("tx-9727"))
        .thenReturn(
            new PSMfaTxStatus(
                true,
                "tx-9727",
                "MFA_CHALLENGE",
                "alice",
                "/cm/app/home",
                "en-us",
                List.of("Editor"),
                true,
                false,
                8L,
                Instant.now().plusSeconds(300)));
    MockHttpServletRequest getReq = new MockHttpServletRequest("GET", "/auth/challenge");
    getReq.setPathInfo("/challenge");
    getReq.setSession(session);
    getReq.setCookies(new Cookie(PSSecurityFilter.AUTH_TX_COOKIE_NAME, "tx-9727"));
    mfaServlet.doGet(getReq, new MockHttpServletResponse());
    String csrf = (String) getReq.getAttribute(PSAuthServlet.ATTR_CSRF_TOKEN);
    when(mfaService.verifyChallengeTotp("tx-9727", "123456", "127.0.0.1"))
        .thenReturn(
            new PSMfaChallengeOutcome(
                true,
                PSMfaChallengeOutcome.STATUS_VERIFIED,
                "ok",
                "alice",
                "/cm/app/home",
                "en-us",
                List.of("Editor"),
                8L));
    PSSecurityFilter.sessionVersionResolver = user -> 2L;
    try {
      MockHttpServletRequest post = new MockHttpServletRequest("POST", "/auth/challenge/totp");
      post.setPathInfo("/challenge/totp");
      post.setSession(session);
      post.setCookies(new Cookie(PSSecurityFilter.AUTH_TX_COOKIE_NAME, "tx-9727"));
      post.setRemoteAddr("127.0.0.1");
      post.addHeader(PSAuthCsrfGuard.HEADER_NAME, csrf);
      post.setContentType("application/json");
      post.setContent("{\"code\":\"123456\"}".getBytes(StandardCharsets.UTF_8));
      MockHttpServletResponse res = new MockHttpServletResponse();

      mfaServlet.doPost(post, res);

      assertEquals(401, res.getStatus());
      assertTrue(res.getContentAsString().contains("SESSION_FINALIZE_FAILED"));
      assertFalse(finalized.get(), "bumped session generation must never finalize a CMS session");
    } finally {
      PSSecurityFilter.resetAuthHooksForTest();
    }
  }

  @Test
  void mfaCompletionAcceptsUnchangedPreChallengeSessionVersion() throws Exception {
    PSSecurityFilter.sessionVersionResolver = user -> 4L;
    try {
      MockHttpSession session =
          mfaSession9363(
              "tx-9727-ok",
              "alice",
              new PSSecurityFilter.PendingMfaContext("tx-9727-ok", "alice", null, null, false, 4L),
              null);
      MockHttpServletResponse res = completeTotp9363(session, "tx-9727-ok", "alice");
      assertEquals(200, res.getStatus());
    } finally {
      PSSecurityFilter.resetAuthHooksForTest();
    }
  }

  private static MockHttpServletRequest newLoginPasskeyVerifyRequest(
      jakarta.servlet.http.HttpSession session, String csrf) {
    MockHttpServletRequest req =
        new MockHttpServletRequest("POST", "/auth/login/passkey/verify");
    req.setPathInfo("/login/passkey/verify");
    req.setSession(session);
    req.setRemoteAddr("127.0.0.1");
    req.addHeader(PSAuthCsrfGuard.HEADER_NAME, csrf);
    req.setContentType("application/json");
    req.setContent(
        "{\"challengeTxId\":\"w-login-1\",\"credentialJson\":\"{\\\"id\\\":\\\"c1\\\"}\"}"
            .getBytes(StandardCharsets.UTF_8));
    return req;
  }

  // ---------------------------------------------------------- #9363 MFA audit/identity branches

  private static ConcurrentMemoryAuditLogRepository installAuditCapture9363() {
    ConcurrentMemoryAuditLogRepository repo = new ConcurrentMemoryAuditLogRepository();
    DefaultAuditLogService.Holder.set(DefaultAuditLogService.create(repo));
    return repo;
  }

  private static long countAuditCode9363(ConcurrentMemoryAuditLogRepository repo, String code) {
    return repo.findAll().stream().filter(r -> code.equals(r.code().qualifiedCode())).count();
  }

  private MockHttpSession mfaSession9363(
      String txId, String userName, PSSecurityFilter.PendingMfaContext pending,
      PSSsoSessionIdentity identity) {
    MockHttpSession session = new MockHttpSession();
    MockHttpServletRequest stampReq = new MockHttpServletRequest("POST", "/auth/challenge/totp");
    stampReq.setSession(session);
    if (identity != null) {
      PSSsoSessionAttributes.stamp(stampReq, identity);
    }
    session.setAttribute(PSSecurityFilter.ATTR_PENDING_MFA_TX, pending);
    return session;
  }

  private MockHttpServletResponse completeTotp9363(
      MockHttpSession session, String txId, String userName) throws Exception {
    when(mfaService.getTransactionStatus(txId))
        .thenReturn(
            new PSMfaTxStatus(
                true, txId, "MFA_CHALLENGE", userName, "/cm/app/home", "en-us",
                List.of("Editor"), true, false, 8L, Instant.now().plusSeconds(300)));
    MockHttpServletRequest getReq = new MockHttpServletRequest("GET", "/auth/challenge");
    getReq.setPathInfo("/challenge");
    getReq.setSession(session);
    getReq.setCookies(new Cookie(PSSecurityFilter.AUTH_TX_COOKIE_NAME, txId));
    servlet.doGet(getReq, new MockHttpServletResponse());
    String csrf = (String) getReq.getAttribute(PSAuthServlet.ATTR_CSRF_TOKEN);
    when(mfaService.verifyChallengeTotp(txId, "123456", "127.0.0.1"))
        .thenReturn(
            new PSMfaChallengeOutcome(
                true, PSMfaChallengeOutcome.STATUS_VERIFIED, "ok", userName,
                "/cm/app/home", "en-us", List.of("Editor"), 8L));
    MockHttpServletRequest post = new MockHttpServletRequest("POST", "/auth/challenge/totp");
    post.setPathInfo("/challenge/totp");
    post.setSession(session);
    post.setCookies(new Cookie(PSSecurityFilter.AUTH_TX_COOKIE_NAME, txId));
    post.setRemoteAddr("127.0.0.1");
    post.addHeader(PSAuthCsrfGuard.HEADER_NAME, csrf);
    post.setContentType("application/json");
    post.setContent("{\"code\":\"123456\"}".getBytes(StandardCharsets.UTF_8));
    MockHttpServletResponse res = new MockHttpServletResponse();
    servlet.doPost(post, res);
    return res;
  }

  @Test
  void idpInitiatedMfaCompletionEmitsSso2011ExactlyOnceAndKeepsIdentity() throws Exception {
    PSSsoSamlSessionRegistry.clear();
    ConcurrentMemoryAuditLogRepository repo = installAuditCapture9363();
    try {
      PSSsoSessionIdentity identity =
          new PSSsoSessionIdentity("corp", "SAML", "alice@idp", "sess-1", null, null, true);
      MockHttpSession session =
          mfaSession9363(
              "tx-9363-idp", "alice",
              new PSSecurityFilter.PendingMfaContext("tx-9363-idp", "alice", null, "corp", false),
              identity);
      MockHttpServletResponse res = completeTotp9363(session, "tx-9363-idp", "alice");
      assertEquals(200, res.getStatus());
      assertEquals(1, countAuditCode9363(repo, "SSO-2011"));
      assertNotNull(session.getAttribute(PSSsoSessionAttributes.ATTR_IDENTITY));
      assertEquals(1, PSSsoSamlSessionRegistry.findMatching("corp", "alice@idp", "sess-1").size());
    } finally {
      DefaultAuditLogService.Holder.resetToDefault();
      PSSsoSamlSessionRegistry.clear();
    }
  }

  @Test
  void localPasswordMfaCompletionClearsStaleIdpIdentityAndRegistration() throws Exception {
    PSSsoSamlSessionRegistry.clear();
    ConcurrentMemoryAuditLogRepository repo = installAuditCapture9363();
    try {
      PSSsoSessionIdentity staleAlice =
          new PSSsoSessionIdentity("corp", "SAML", "alice@idp", "sess-1", null, null, true);
      MockHttpSession session =
          mfaSession9363(
              "tx-9363-local", "bob",
              new PSSecurityFilter.PendingMfaContext("tx-9363-local", "bob", null, null, true),
              staleAlice);
      assertEquals(1, PSSsoSamlSessionRegistry.findMatching("corp", "alice@idp", "sess-1").size());
      MockHttpServletResponse res = completeTotp9363(session, "tx-9363-local", "bob");
      assertEquals(200, res.getStatus());
      assertEquals(0, countAuditCode9363(repo, "SSO-2011"));
      assertNull(session.getAttribute(PSSsoSessionAttributes.ATTR_IDENTITY));
      assertTrue(PSSsoSamlSessionRegistry.findMatching("corp", "alice@idp", "sess-1").isEmpty());
    } finally {
      DefaultAuditLogService.Holder.resetToDefault();
      PSSsoSamlSessionRegistry.clear();
    }
  }

  @Test
  void stepUpMfaCompletionPreservesLegitimateIdentity() throws Exception {
    PSSsoSamlSessionRegistry.clear();
    ConcurrentMemoryAuditLogRepository repo = installAuditCapture9363();
    try {
      PSSsoSessionIdentity identity =
          new PSSsoSessionIdentity("corp", "SAML", "alice@idp", "sess-1", null, null, true);
      MockHttpSession session =
          mfaSession9363(
              "tx-9363-stepup", "alice",
              new PSSecurityFilter.PendingMfaContext("tx-9363-stepup", "alice", null, null, false),
              identity);
      MockHttpServletResponse res = completeTotp9363(session, "tx-9363-stepup", "alice");
      assertEquals(200, res.getStatus());
      assertEquals(0, countAuditCode9363(repo, "SSO-2011"));
      assertNotNull(session.getAttribute(PSSsoSessionAttributes.ATTR_IDENTITY));
      assertEquals(1, PSSsoSamlSessionRegistry.findMatching("corp", "alice@idp", "sess-1").size());
    } finally {
      DefaultAuditLogService.Holder.resetToDefault();
      PSSsoSamlSessionRegistry.clear();
    }
  }

  @Test
  void cancelUnauthenticatedClearsIdentityButAuthenticatedCancelPreservesIt() throws Exception {
    PSSsoSamlSessionRegistry.clear();
    try {
      // Unauthenticated pending attempt: cancel clears identity + registration (#9363).
      PSSsoSessionIdentity identity =
          new PSSsoSessionIdentity("corp", "SAML", "alice@idp", "sess-1", null, null, true);
      MockHttpSession unauthSession =
          mfaSession9363(
              "tx-9363-cancel", "alice",
              new PSSecurityFilter.PendingMfaContext("tx-9363-cancel", "alice", null, "corp", false),
              identity);
      cancelChallenge9363(unauthSession, "tx-9363-cancel");
      assertNull(unauthSession.getAttribute(PSSsoSessionAttributes.ATTR_IDENTITY));
      assertTrue(PSSsoSamlSessionRegistry.findMatching("corp", "alice@idp", "sess-1").isEmpty());

      // Authenticated session cancelling a stale challenge page: identity preserved.
      MockHttpSession authedSession =
          mfaSession9363(
              "tx-9363-cancel2", "alice",
              new PSSecurityFilter.PendingMfaContext("tx-9363-cancel2", "alice", null, "corp", false),
              identity);
      authedSession.setAttribute(
          PSSecurityFilter.SUBJECT,
          PSJaasUtils.userEntryToSubject(
              new PSUserEntry("alice", 0, null,
                  new PSRoleEntry[] {new PSRoleEntry("Editor", 0)}, null, null),
              null));
      cancelChallenge9363(authedSession, "tx-9363-cancel2");
      assertNotNull(authedSession.getAttribute(PSSsoSessionAttributes.ATTR_IDENTITY));
      assertEquals(1, PSSsoSamlSessionRegistry.findMatching("corp", "alice@idp", "sess-1").size());
    } finally {
      PSSsoSamlSessionRegistry.clear();
    }
  }

  private void cancelChallenge9363(MockHttpSession session, String txId) throws Exception {
    when(mfaService.getTransactionStatus(txId))
        .thenReturn(
            new PSMfaTxStatus(
                true, txId, "MFA_CHALLENGE", "alice", "/cm/app/home", "en-us",
                List.of("Editor"), true, false, 8L, Instant.now().plusSeconds(300)));
    MockHttpServletRequest getReq = new MockHttpServletRequest("GET", "/auth/challenge");
    getReq.setPathInfo("/challenge");
    getReq.setSession(session);
    getReq.setCookies(new Cookie(PSSecurityFilter.AUTH_TX_COOKIE_NAME, txId));
    servlet.doGet(getReq, new MockHttpServletResponse());
    String csrf = (String) getReq.getAttribute(PSAuthServlet.ATTR_CSRF_TOKEN);
    MockHttpServletRequest post = new MockHttpServletRequest("POST", "/auth/cancel");
    post.setPathInfo("/cancel");
    post.setSession(session);
    post.setCookies(new Cookie(PSSecurityFilter.AUTH_TX_COOKIE_NAME, txId));
    post.addHeader(PSAuthCsrfGuard.HEADER_NAME, csrf);
    MockHttpServletResponse res = new MockHttpServletResponse();
    servlet.doPost(post, res);
    assertEquals(200, res.getStatus());
  }

}
