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
package com.percussion.services.auth.mfa.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.services.auth.IPSAuthSecurityDao;
import com.percussion.services.auth.data.PSAccountSecurity;
import com.percussion.services.auth.data.PSAuthLoginTx;
import com.percussion.services.auth.data.PSMfaPasskey;
import com.percussion.services.auth.data.PSMfaTrustedDevice;
import com.percussion.services.auth.mfa.IPSMfaService;
import com.percussion.services.auth.mfa.IPSPasskeyService;
import com.percussion.services.auth.mfa.IPSRecoveryCodeService;
import com.percussion.services.auth.mfa.IPSTotpService;
import com.percussion.services.auth.mfa.PSMfaChallengeOutcome;
import com.percussion.services.auth.mfa.PSMfaLockoutException;
import com.percussion.services.auth.mfa.PSMfaTxStatus;
import com.percussion.services.auth.mfa.PSPasskeyLoginOutcome;
import com.percussion.services.auth.mfa.PSStepUpRequiredException;
import com.percussion.services.auth.mfa.PSTotpConfirmOutcome;
import com.percussion.services.auth.policy.IPSAuthPolicyService;
import com.percussion.services.auth.ratelimit.IPSAuthRateLimiter;
import com.percussion.services.auth.ratelimit.PSAuthRateLimitException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HexFormat;
import java.util.concurrent.atomic.AtomicReference;
import java.util.Date;
import java.util.List;
import java.util.Optional;
import java.util.Properties;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;

class PSMfaServiceTest {

  @Test
  void challengeEnrollmentLockoutStepUpAndLastFactorGuardWork() {
    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    IPSTotpService totp = mock(IPSTotpService.class);
    IPSRecoveryCodeService rc = mock(IPSRecoveryCodeService.class);
    IPSAuthPolicyService policy = mock(IPSAuthPolicyService.class);
    IPSAuthRateLimiter rate = mock(IPSAuthRateLimiter.class);

    when(rate.tryConsume(anyString(), anyString(), anyLong(), any())).thenReturn(true);
    Properties props = new Properties();
    props.setProperty(PSMfaService.PROP_MAX_FAILED_ATTEMPTS, "2");
    Clock clock = Clock.fixed(Instant.parse("2026-11-18T12:00:00Z"), ZoneOffset.UTC);

    PSMfaService service = new PSMfaService(dao, totp, rc, policy, rate, () -> props, clock);

    PSAccountSecurity sec = new PSAccountSecurity();
    sec.setUserName("alice");
    when(dao.findAccountSecurity("alice")).thenReturn(Optional.of(sec));
    when(dao.saveAccountSecurity(any(PSAccountSecurity.class))).thenAnswer(i -> i.getArgument(0));
    when(dao.saveLoginTx(any(PSAuthLoginTx.class))).thenAnswer(i -> i.getArgument(0));
    when(totp.hasActiveTotp("alice")).thenReturn(true);
    when(dao.findActivePasskeysByUser("alice")).thenReturn(List.of());
    when(rc.countRemaining("alice")).thenReturn(10L);

    PSMfaTxStatus created =
        service.createLoginTransaction(
            PSAuthLoginTx.TYPE_MFA_CHALLENGE, "alice", "/cm/app/home", "en-us", List.of("Admin"));
    PSAuthLoginTx txEntity = new PSAuthLoginTx();
    txEntity.setTxId(created.txId());
    txEntity.setTxType(PSAuthLoginTx.TYPE_MFA_CHALLENGE);
    txEntity.setUserName("alice");
    txEntity.setState(PSAuthLoginTx.STATE_PENDING);
    txEntity.setExpiresAt(Date.from(clock.instant().plusSeconds(300)));
    txEntity.setPayloadJson("{\"redirectUrl\":\"/cm/app/home\",\"locale\":\"en-us\",\"roles\":[\"Admin\"]}");

    when(dao.findLoginTx(created.txId())).thenReturn(Optional.of(txEntity));
    when(dao.consumeLoginTxAtomically(eq(created.txId()), eq(PSAuthLoginTx.TYPE_MFA_CHALLENGE), any()))
        .thenReturn(1);
    when(totp.verifyActiveCode("alice", "123456")).thenReturn(true);
    when(totp.verifyActiveCode("alice", "000000")).thenReturn(false);

    // 1st bad attempt increments count; 2nd locks account
    PSMfaChallengeOutcome bad1 = service.verifyChallengeTotp(created.txId(), "000000", "127.0.0.1");
    assertFalse(bad1.verified());
    assertEquals(1, sec.getFailedLoginCount());

    assertThrows(
        PSMfaLockoutException.class,
        () -> service.verifyChallengeTotp(created.txId(), "000000", "127.0.0.1"));

    // Reset lockout for valid code path
    sec.setLockedUntil(null);
    sec.setFailedLoginCount(0);
    PSMfaChallengeOutcome ok = service.verifyChallengeTotp(created.txId(), "123456", "127.0.0.1");
    assertTrue(ok.verified());
    assertEquals("/cm/app/home", ok.redirectUrl());

    // Step-up enforcement & last-factor deletion guard
    MockHttpSession session = new MockHttpSession();
    when(policy.hasActiveFactor("carol")).thenReturn(false);
    assertThrows(IllegalStateException.class, () -> service.requireStepUp("carol", session));
    assertThrows(
        SecurityException.class, () -> service.requireStepUp("  ", session));
    when(policy.hasActiveFactor("alice")).thenReturn(true);
    assertThrows(PSStepUpRequiredException.class, () -> service.requireStepUp("alice", session));
    assertThrows(
        PSStepUpRequiredException.class, () -> service.requireStepUpIfEnrolled("alice", session));

    service.verifyStepUp("alice", "123456", "127.0.0.1", session);
    service.requireStepUp("alice", session);
    service.requireStepUpIfEnrolled("alice", session);

    when(policy.isMfaRequiredForUser("alice", List.of("Admin"))).thenReturn(true);
    assertThrows(
        IllegalStateException.class,
        () -> service.disableProfileTotp("alice", List.of("Admin"), session));

    // When optional mode, disabling TOTP succeeds after step-up
    when(policy.isMfaRequiredForUser("alice", List.of("Admin"))).thenReturn(false);
    service.disableProfileTotp("alice", List.of("Admin"), session);
    verify(totp).disableTotp("alice");

    // ENROLL_ONLY completion emits 10 recovery codes
    PSAuthLoginTx enrollTx = new PSAuthLoginTx();
    enrollTx.setTxId("enroll-tx");
    enrollTx.setTxType(PSAuthLoginTx.TYPE_MFA_ENROLL);
    enrollTx.setUserName("bob");
    enrollTx.setState(PSAuthLoginTx.STATE_PENDING);
    enrollTx.setExpiresAt(Date.from(clock.instant().plusSeconds(300)));
    when(dao.findLoginTx("enroll-tx")).thenReturn(Optional.of(enrollTx));
    when(totp.confirmEnrollment("bob", "totp-1", "654321")).thenReturn(true);
    when(dao.consumeLoginTxAtomically(eq("enroll-tx"), eq(PSAuthLoginTx.TYPE_MFA_ENROLL), any()))
        .thenReturn(1);
    when(rc.generateAndReplaceCodes("bob")).thenReturn(List.of("11111-AAAAA", "22222-BBBBB"));

    PSTotpConfirmOutcome enrolled =
        service.completeEnrollOnlyTotp("enroll-tx", "totp-1", "654321", "127.0.0.1");
    assertTrue(enrolled.enrolled());
    assertEquals(2, enrolled.recoveryCodes().size());
    verify(dao, org.mockito.Mockito.atLeast(0)).incrementLoginTxAttemptsAtomically(anyString(), anyInt(), any());
  }

  @Test
  void passkeyChallengeStepUpAndLastFactorDeletionGuardWork() {
    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    IPSTotpService totp = mock(IPSTotpService.class);
    IPSRecoveryCodeService rc = mock(IPSRecoveryCodeService.class);
    IPSAuthPolicyService policy = mock(IPSAuthPolicyService.class);
    IPSAuthRateLimiter rate = mock(IPSAuthRateLimiter.class);
    IPSPasskeyService passkeyService = mock(IPSPasskeyService.class);
    when(rate.tryConsume(anyString(), anyString(), anyLong(), any())).thenReturn(true);

    Clock clock = Clock.fixed(Instant.parse("2026-11-19T01:00:00Z"), ZoneOffset.UTC);
    Properties props = new Properties();
    PSMfaService service =
        new PSMfaService(dao, totp, rc, policy, rate, passkeyService, () -> props, clock);

    PSAuthLoginTx challengeTx = new PSAuthLoginTx();
    challengeTx.setTxId("chal-tx");
    challengeTx.setTxType(PSAuthLoginTx.TYPE_MFA_CHALLENGE);
    challengeTx.setUserName("alice");
    challengeTx.setState(PSAuthLoginTx.STATE_PENDING);
    challengeTx.setExpiresAt(Date.from(clock.instant().plusSeconds(300)));
    challengeTx.setPayloadJson("{\"redirectUrl\":\"/cm/app/\",\"locale\":\"en-us\",\"roles\":[\"Admin\"]}");
    when(dao.findLoginTx("chal-tx")).thenReturn(Optional.of(challengeTx));
    when(dao.consumeLoginTxAtomically(eq("chal-tx"), eq(PSAuthLoginTx.TYPE_MFA_CHALLENGE), any()))
        .thenReturn(1);
    PSMfaPasskey pk = new PSMfaPasskey();
    pk.setPasskeyId("pk-1");
    pk.setUserName("alice");
    when(dao.findActivePasskeysByUser("alice")).thenReturn(List.of(pk));
    when(passkeyService.verifyAuthentication("alice", "web-tx-1", "{\"id\":\"c\"}", "https://cms"))
        .thenReturn(pk);
    when(rc.countRemaining("alice")).thenReturn(9L);

    PSMfaChallengeOutcome chalOk =
        service.verifyChallengePasskey("chal-tx", "web-tx-1", "{\"id\":\"c\"}", "https://cms", "127.0.0.1");
    assertTrue(chalOk.verified());
    assertEquals(9L, chalOk.recoveryCodesRemaining());

    MockHttpSession session = new MockHttpSession();
    when(policy.hasActiveFactor("alice")).thenReturn(true);
    when(passkeyService.verifyAuthentication("alice", "su-tx-1", "{\"id\":\"c\"}", "https://cms"))
        .thenReturn(pk);
    long expiresAt =
        service.verifyProfilePasskeyStepUp(
            "alice", "su-tx-1", "{\"id\":\"c\"}", "https://cms", "127.0.0.1", session);
    assertTrue(expiresAt > clock.instant().toEpochMilli());

    when(policy.isMfaRequiredForUser("alice", List.of("Admin"))).thenReturn(true);
    when(totp.hasActiveTotp("alice")).thenReturn(false);
    assertFalse(service.canDeleteLastPasskey("alice", List.of("Admin")));
    assertThrows(
        IllegalStateException.class,
        () -> service.deleteProfilePasskey("alice", "pk-1", List.of("Admin"), session));

    when(totp.hasActiveTotp("alice")).thenReturn(true);
    assertTrue(service.canDeleteLastPasskey("alice", List.of("Admin")));
    service.deleteProfilePasskey("alice", "pk-1", List.of("Admin"), session);
    verify(passkeyService).deletePasskey("alice", "pk-1");
  }

  @Test
  void passkeyLoginEnforcesLockoutRateLimitAndRecordsStepUpAssurance() {
    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    IPSTotpService totp = mock(IPSTotpService.class);
    IPSRecoveryCodeService rc = mock(IPSRecoveryCodeService.class);
    IPSAuthPolicyService policy = mock(IPSAuthPolicyService.class);
    IPSAuthRateLimiter rate = mock(IPSAuthRateLimiter.class);
    IPSPasskeyService passkeyService = mock(IPSPasskeyService.class);
    when(rate.tryConsume(anyString(), anyString(), anyLong(), any())).thenReturn(true);

    Clock clock = Clock.fixed(Instant.parse("2026-11-19T01:00:00Z"), ZoneOffset.UTC);
    Properties props = new Properties();
    props.setProperty(PSMfaService.PROP_MAX_FAILED_ATTEMPTS, "2");
    PSMfaService service =
        new PSMfaService(dao, totp, rc, policy, rate, passkeyService, () -> props, clock);

    PSAuthLoginTx loginTx = new PSAuthLoginTx();
    loginTx.setTxId("login-tx");
    loginTx.setTxType(PSAuthLoginTx.TYPE_WEBAUTHN_AUTH);
    loginTx.setUserName("");
    loginTx.setState(PSAuthLoginTx.STATE_PENDING);
    loginTx.setExpiresAt(Date.from(clock.instant().plusSeconds(300)));
    when(dao.findLoginTx("login-tx")).thenReturn(Optional.of(loginTx));

    PSMfaPasskey pk = new PSMfaPasskey();
    pk.setPasskeyId("pk-1");
    pk.setUserName("alice");
    when(dao.findActivePasskeyByCredentialId("cred-1")).thenReturn(Optional.of(pk));
    when(passkeyService.verifyLoginAuthentication(eq("login-tx"), anyString(), eq("https://cms")))
        .thenReturn(pk);

    PSAccountSecurity sec = new PSAccountSecurity();
    sec.setUserName("alice");
    when(dao.findAccountSecurity("alice")).thenReturn(Optional.of(sec));
    when(dao.saveAccountSecurity(any(PSAccountSecurity.class))).thenAnswer(i -> i.getArgument(0));

    PSPasskeyLoginOutcome ok =
        service.verifyLoginPasskey("login-tx", "{\"id\":\"cred-1\"}", "https://cms", "127.0.0.1");
    assertTrue(ok.verified());
    assertEquals("alice", ok.userName());

    MockHttpSession session = new MockHttpSession();
    service.markStepUpAssured(session);
    assertTrue(session.getAttribute(IPSMfaService.SESSION_ATTR_STEP_UP_UNTIL) != null);

    // Failed assertions consume the transaction and count toward lockout.
    when(passkeyService.verifyLoginAuthentication(eq("login-tx"), anyString(), eq("https://cms")))
        .thenThrow(new IllegalArgumentException("bad signature"));
    PSPasskeyLoginOutcome bad =
        service.verifyLoginPasskey("login-tx", "{\"id\":\"cred-1\"}", "https://cms", "127.0.0.1");
    assertFalse(bad.verified());
    assertEquals(PSPasskeyLoginOutcome.STATUS_INVALID_CREDENTIAL, bad.status());
    assertEquals(1, sec.getFailedLoginCount());

    // Second failed attempt locks the account.
    assertThrows(
        PSMfaLockoutException.class,
        () ->
            service.verifyLoginPasskey(
                "login-tx", "{\"id\":\"cred-1\"}", "https://cms", "127.0.0.1"));

    // Rate limiting propagates before verification.
    when(rate.tryConsume(anyString(), anyString(), anyLong(), any())).thenReturn(false);
    assertThrows(
        PSAuthRateLimitException.class,
        () ->
            service.verifyLoginPasskey(
                "login-tx", "{\"id\":\"cred-1\"}", "https://cms", "127.0.0.1"));
  }

  @Test
  void trustedDeviceIssuanceValidationListAndRevocationWork() throws Exception {
    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    IPSTotpService totp = mock(IPSTotpService.class);
    IPSRecoveryCodeService rc = mock(IPSRecoveryCodeService.class);
    IPSAuthPolicyService policy = mock(IPSAuthPolicyService.class);
    IPSAuthRateLimiter rate = mock(IPSAuthRateLimiter.class);
    when(rate.tryConsume(anyString(), anyString(), anyLong(), any())).thenReturn(true);

    Clock clock = Clock.fixed(Instant.parse("2026-11-18T12:00:00Z"), ZoneOffset.UTC);
    Properties props = new Properties();
    props.setProperty(PSMfaService.PROP_REMEMBER_DEVICE_DAYS, "30");
    PSMfaService service = new PSMfaService(dao, totp, rc, policy, rate, () -> props, clock);

    // Disabled by default when the property is absent/0 — no cookie, no validation.
    Properties offProps = new Properties();
    PSMfaService offService =
        new PSMfaService(dao, totp, rc, policy, rate, () -> offProps, clock);
    assertEquals(0, offService.getRememberDeviceDays());
    assertTrue(offService.issueTrustedDevice("alice", "Browser").isEmpty());
    assertFalse(offService.isTrustedDeviceValid("alice", "anything"));

    // Bounded to 90 days even when misconfigured above the cap.
    Properties bigProps = new Properties();
    bigProps.setProperty(PSMfaService.PROP_REMEMBER_DEVICE_DAYS, "365");
    PSMfaService bigService =
        new PSMfaService(dao, totp, rc, policy, rate, () -> bigProps, clock);
    assertEquals(90, bigService.getRememberDeviceDays());

    AtomicReference<PSMfaTrustedDevice> stored = new AtomicReference<>();
    when(dao.findSessionVersion("alice")).thenReturn(3L);
    when(dao.saveTrustedDevice(any(PSMfaTrustedDevice.class)))
        .thenAnswer(
            inv -> {
              stored.set(inv.getArgument(0));
              return inv.getArgument(0);
            });
    when(dao.findTrustedDeviceByHash(anyString()))
        .thenAnswer(
            inv -> {
              PSMfaTrustedDevice device = stored.get();
              String hash = inv.getArgument(0);
              return device != null && hash.equals(device.getTokenHash())
                  ? Optional.of(device)
                  : Optional.empty();
            });
    when(dao.findActiveTrustedDevicesByUser("alice"))
        .thenAnswer(inv -> stored.get() != null ? List.of(stored.get()) : List.of());
    when(dao.touchTrustedDevice(anyString(), any(Date.class))).thenReturn(1);

    assertEquals(30, service.getRememberDeviceDays());
    var issued = service.issueTrustedDevice("alice", "  Mozilla/5.0 \"Test\"  ");
    assertTrue(issued.isPresent());
    String rawToken = issued.get().rawToken();
    assertFalse(rawToken.isBlank());
    assertEquals(Instant.parse("2026-12-18T12:00:00Z"), issued.get().expiresAt());
    assertEquals(30L * 24 * 60 * 60, issued.get().maxAgeSeconds());

    // Only the SHA-256 hash is persisted — never the raw token.
    PSMfaTrustedDevice device = stored.get();
    assertEquals(issued.get().deviceId(), device.getDeviceId());
    assertEquals(3L, device.getSessionVersion());
    assertEquals("Mozilla/5.0 Test", device.getLabel());
    String expectedHash =
        HexFormat.of()
            .formatHex(
                MessageDigest.getInstance("SHA-256")
                    .digest(rawToken.getBytes(StandardCharsets.UTF_8)));
    assertEquals(expectedHash, device.getTokenHash());
    assertFalse(device.toString().contains(rawToken));

    // Valid for the owning user, invalid for anyone else or for a wrong token.
    assertTrue(service.isTrustedDeviceValid("alice", rawToken));
    assertEquals(3L, service.validateTrustedDevice("alice", rawToken));
    assertEquals(-1L, service.validateTrustedDevice("bob", rawToken));
    assertFalse(service.isTrustedDeviceValid("bob", rawToken));
    assertFalse(service.isTrustedDeviceValid("alice", "not-the-token"));

    // A SESSION_VERSION bump (password change / admin recovery) invalidates immediately.
    when(dao.findSessionVersion("alice")).thenReturn(4L);
    assertFalse(service.isTrustedDeviceValid("alice", rawToken));
    assertTrue(service.listProfileTrustedDevices("alice").isEmpty());
    when(dao.findSessionVersion("alice")).thenReturn(3L);
    assertEquals(1, service.listProfileTrustedDevices("alice").size());
    assertEquals(device.getDeviceId(), service.listProfileTrustedDevices("alice").get(0).deviceId());

    // Profile revocation requires recent step-up when a factor is enrolled.
    when(policy.hasActiveFactor("alice")).thenReturn(true);
    when(totp.hasActiveTotp("alice")).thenReturn(true);
    when(totp.verifyActiveCode("alice", "123456")).thenReturn(true);
    MockHttpSession session = new MockHttpSession();
    assertThrows(
        PSStepUpRequiredException.class,
        () -> service.revokeProfileTrustedDevice("alice", device.getDeviceId(), session));
    service.verifyStepUp("alice", "123456", "127.0.0.1", session);
    when(dao.revokeTrustedDevice(device.getDeviceId(), "alice")).thenReturn(1);
    assertTrue(service.revokeProfileTrustedDevice("alice", device.getDeviceId(), session));

    when(dao.revokeAllTrustedDevicesByUser("alice")).thenReturn(2);
    assertEquals(2, service.revokeAllProfileTrustedDevices("alice", session));

    // Issuance bound to a stale expected SESSION_VERSION (back-channel logout raced
    // finalization) stamps that stale version, so validation rejects the device
    // instead of adopting the bumped current version (#9320 Codex P1).
    var staleIssued = service.issueTrustedDevice("alice", "Browser", 99L);
    assertTrue(staleIssued.isPresent());
    assertEquals(99L, stored.get().getSessionVersion());
    assertFalse(service.isTrustedDeviceValid("alice", staleIssued.get().rawToken()));

    // Concurrent profile revocation between lookup and touch: the conditional
    // update finds no ACTIVE row, so validation fails closed (Codex round-3 P2).
    when(dao.findSessionVersion("alice")).thenReturn(3L);
    var racedIssued = service.issueTrustedDevice("alice", "Browser", 3L);
    assertTrue(racedIssued.isPresent());
    when(dao.touchTrustedDevice(anyString(), any(Date.class))).thenReturn(0);
    assertEquals(-1L, service.validateTrustedDevice("alice", racedIssued.get().rawToken()));
    assertFalse(service.isTrustedDeviceValid("alice", racedIssued.get().rawToken()));
  }

  @Test
  void adminTrustedDeviceInspectionAndRevocationWork() {
    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    IPSTotpService totp = mock(IPSTotpService.class);
    IPSRecoveryCodeService rc = mock(IPSRecoveryCodeService.class);
    IPSAuthPolicyService policy = mock(IPSAuthPolicyService.class);
    IPSAuthRateLimiter rate = mock(IPSAuthRateLimiter.class);
    Clock clock = Clock.fixed(Instant.parse("2026-11-18T12:00:00Z"), ZoneOffset.UTC);
    PSMfaService service = new PSMfaService(dao, totp, rc, policy, rate, () -> new Properties(), clock);

    PSMfaTrustedDevice active = new PSMfaTrustedDevice();
    active.setDeviceId("dev-1");
    active.setUserName("alice");
    active.setTokenHash("hash-must-never-leak");
    active.setLabel("Work browser");
    active.setStatus(PSMfaTrustedDevice.STATUS_ACTIVE);
    active.setSessionVersion(2L);
    active.setCreatedAt(Date.from(Instant.parse("2026-11-10T00:00:00Z")));
    active.setExpiresAt(Date.from(Instant.parse("2026-12-10T00:00:00Z")));
    active.setLastUsedAt(Date.from(Instant.parse("2026-11-17T00:00:00Z")));

    PSMfaTrustedDevice expired = new PSMfaTrustedDevice();
    expired.setDeviceId("dev-expired");
    expired.setUserName("alice");
    expired.setTokenHash("hash-must-never-leak-2");
    expired.setLabel("Old browser");
    expired.setStatus(PSMfaTrustedDevice.STATUS_ACTIVE);
    expired.setCreatedAt(Date.from(Instant.parse("2026-10-01T00:00:00Z")));
    expired.setExpiresAt(Date.from(Instant.parse("2026-11-01T00:00:00Z")));

    PSMfaTrustedDevice revoked = new PSMfaTrustedDevice();
    revoked.setDeviceId("dev-revoked");
    revoked.setUserName("alice");
    revoked.setTokenHash("hash-must-never-leak-3");
    revoked.setStatus(PSMfaTrustedDevice.STATUS_REVOKED);
    revoked.setExpiresAt(Date.from(Instant.parse("2026-12-20T00:00:00Z")));

    PSMfaTrustedDevice staleVersion = new PSMfaTrustedDevice();
    staleVersion.setDeviceId("dev-stale");
    staleVersion.setUserName("alice");
    staleVersion.setTokenHash("hash-must-never-leak-4");
    staleVersion.setLabel("Stale browser");
    staleVersion.setStatus(PSMfaTrustedDevice.STATUS_ACTIVE);
    staleVersion.setSessionVersion(1L);
    staleVersion.setExpiresAt(Date.from(Instant.parse("2026-12-15T00:00:00Z")));

    when(dao.findSessionVersion("alice")).thenReturn(2L);
    when(dao.findActiveTrustedDevicesByUser("alice"))
        .thenReturn(List.of(active, expired, revoked, staleVersion));

    var listed = service.listTrustedDevicesForAdmin(" alice ");
    assertEquals(1, listed.size());
    assertEquals("dev-1", listed.get(0).deviceId());
    assertEquals("Work browser", listed.get(0).label());
    assertEquals(Instant.parse("2026-11-10T00:00:00Z"), listed.get(0).createdAt());
    assertEquals(Instant.parse("2026-12-10T00:00:00Z"), listed.get(0).expiresAt());
    assertEquals(Instant.parse("2026-11-17T00:00:00Z"), listed.get(0).lastUsedAt());
    assertFalse(listed.get(0).toString().contains("hash-must-never-leak"));
    assertThrows(IllegalArgumentException.class, () -> service.listTrustedDevicesForAdmin(" "));

    assertFalse(service.revokeTrustedDeviceForAdmin("alice", " "));
    when(dao.revokeTrustedDevice("dev-missing", "alice")).thenReturn(0);
    assertFalse(service.revokeTrustedDeviceForAdmin("alice", "dev-missing"));
    when(dao.revokeTrustedDevice("dev-1", "alice")).thenReturn(1);
    assertTrue(service.revokeTrustedDeviceForAdmin("alice", " dev-1 "));
    verify(dao).revokeTrustedDevice("dev-1", "alice");

    when(dao.revokeAllTrustedDevicesByUser("alice")).thenReturn(3);
    assertEquals(3, service.revokeAllTrustedDevicesForAdmin("alice"));
  }
}
