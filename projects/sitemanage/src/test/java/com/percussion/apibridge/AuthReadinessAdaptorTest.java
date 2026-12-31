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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.percussion.rest.auth.AdminUserFactorsResponse;
import com.percussion.rest.auth.AdminUserPolicyRequest;
import com.percussion.rest.auth.AdminUserPolicyResponse;
import com.percussion.rest.sso.SsoIdpConfig;
import com.percussion.rest.sso.SsoProviderType;
import com.percussion.services.auth.data.PSMfaPasskey;
import com.percussion.services.auth.sso.SsoSamlTestSupport;
import com.percussion.services.auth.data.PSMfaTotp;
import com.percussion.services.auth.mfa.IPSMfaService;
import com.percussion.services.auth.mfa.PSTrustedDeviceSummary;
import java.util.Date;
import java.util.Optional;

import com.percussion.rest.auth.AdminRecoveryRequest;
import com.percussion.rest.auth.AdminRecoveryResponse;
import com.percussion.rest.auth.AuthAccountReadinessItem;
import com.percussion.rest.auth.AuthMailTestRequest;
import com.percussion.rest.auth.AuthMailTestResult;
import com.percussion.rest.auth.AuthReadinessReport;
import com.percussion.services.auth.IPSAuthSecurityDao;
import com.percussion.services.auth.account.IPSAccountSecurityService;
import com.percussion.services.auth.account.PSAccountPolicy;
import com.percussion.services.auth.data.PSAccountSecurity;
import com.percussion.services.auth.mail.IPSAuthMailService;
import com.percussion.services.auth.mail.PSAuthMailConfig;
import com.percussion.services.auth.mail.PSAuthMailConfig.ConfigSource;
import com.percussion.services.auth.mail.PSAuthMailException;
import com.percussion.services.auth.mfa.PSStepUpRequiredException;
import com.percussion.services.auth.readiness.IPSAuthReadinessService;
import com.percussion.services.auth.readiness.PSAuthCheckStatus;
import com.percussion.services.auth.readiness.PSAuthInfraCheck;
import com.percussion.services.auth.readiness.PSAuthInfraReport;
import com.percussion.services.auth.readiness.PSScimProvisioningReadinessInput;
import com.percussion.services.auth.readiness.PSSsoAccountLinkReadinessInput;
import com.percussion.services.auth.readiness.PSSsoProviderReadinessInput;
import com.percussion.services.auth.readiness.PSSsoProviderReadinessInput.SpCertificateKind;
import com.percussion.services.auth.readiness.impl.PSAuthReadinessService;
import com.percussion.services.auth.recovery.IPSAccountRecoveryService;
import com.percussion.services.auth.recovery.PSAdminRecoveryIssueResult;
import com.percussion.user.data.PSUser;
import com.percussion.user.data.PSUserList;
import com.percussion.user.data.PSUserProviderType;
import com.percussion.user.service.IPSUserService;
import jakarta.servlet.http.HttpSession;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

@Tag("UnitTest")
class AuthReadinessAdaptorTest {

  private static PSAuthInfraReport sampleInfra(PSAuthCheckStatus status) {
    return new PSAuthInfraReport(
        Instant.parse("2026-11-19T00:00:00Z"),
        "optional",
        12,
        true,
        ConfigSource.SERVER_PROPERTIES,
        "sha256:0123456789ab",
        List.of(new PSAuthInfraCheck("AUTH_MAIL", "Auth Mail", status, "OK", "")),
        Map.of("PSX_ACCOUNT_SECURITY", true));
  }

  private static PSUser makeUser(String name, PSUserProviderType type, String email) {
    PSUser user = new PSUser();
    user.setName(name);
    user.setProviderType(type);
    user.setEmail(email);
    user.setRoles(List.of("Editor"));
    return user;
  }

  @Test
  void rejectsNonAdminCallersBeforeTouchingServices() {
    IPSAuthReadinessService readiness = mock(IPSAuthReadinessService.class);
    IPSAuthMailService mail = mock(IPSAuthMailService.class);
    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    IPSUserService users = mock(IPSUserService.class);

    AuthReadinessAdaptor adaptor =
        new AuthReadinessAdaptor(
            readiness, mail, dao, users, () -> List.of("Editor"), () -> "editor1");

    assertThrows(SecurityException.class, adaptor::getReadinessReport);
    assertThrows(
        SecurityException.class,
        () -> adaptor.sendTestEmail(new AuthMailTestRequest("admin@example.com")));
    verifyNoInteractions(readiness, mail, dao, users);
  }

  @Test
  void classifiesEmailAndMfaReadinessAcrossUsers() throws Exception {
    IPSAuthReadinessService readiness = mock(IPSAuthReadinessService.class);
    when(readiness.evaluateInfrastructure()).thenReturn(sampleInfra(PSAuthCheckStatus.PASS));

    IPSAuthMailService mail = mock(IPSAuthMailService.class);
    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);

    PSAccountSecurity readySec = new PSAccountSecurity();
    readySec.setUserName("readyUser");
    readySec.setEmailNormalized("ready@example.com");
    readySec.setEmailVerified(true);
    readySec.setMfaEnrollmentState(PSAccountSecurity.MFA_STATE_ENROLLED);

    PSAccountSecurity unverifiedSec = new PSAccountSecurity();
    unverifiedSec.setUserName("dirUser");
    unverifiedSec.setEmailNormalized("shared@example.com");
    unverifiedSec.setEmailVerified(false);

    when(dao.findAllAccountSecurity()).thenReturn(List.of(readySec, unverifiedSec));
    when(dao.countActiveTotpByUsers()).thenReturn(Map.of("readyUser", 1));
    when(dao.countActivePasskeysByUsers()).thenReturn(Map.of());
    when(dao.countUnusedRecoveryCodesByUsers()).thenReturn(Map.of("readyUser", 10));

    IPSUserService users = mock(IPSUserService.class);
    PSUserList list = new PSUserList();
    list.setUsers(List.of("readyUser", "missingUser", "badEmailUser", "dup1", "dirUser"));
    when(users.getUsers()).thenReturn(list);
    when(users.find("readyUser"))
        .thenReturn(makeUser("readyUser", PSUserProviderType.INTERNAL, "ready@example.com"));
    when(users.find("missingUser"))
        .thenReturn(makeUser("missingUser", PSUserProviderType.INTERNAL, ""));
    when(users.find("badEmailUser"))
        .thenReturn(makeUser("badEmailUser", PSUserProviderType.INTERNAL, "not-an-email"));
    when(users.find("dup1"))
        .thenReturn(makeUser("dup1", PSUserProviderType.INTERNAL, "Shared@example.com"));
    when(users.find("dirUser"))
        .thenReturn(makeUser("dirUser", PSUserProviderType.DIRECTORY, "shared@example.com"));

    AuthReadinessAdaptor adaptor =
        new AuthReadinessAdaptor(
            readiness, mail, dao, users, () -> List.of("Admin"), () -> "admin1");

    AuthReadinessReport report = adaptor.getReadinessReport();
    assertEquals("WARN", report.getOverallStatus());
    assertEquals("sha256:0123456789ab", report.getClusterKeyFingerprint());

    assertEquals(5, report.getAccountSummary().getTotalAccounts());
    assertEquals(4, report.getAccountSummary().getInternalAccounts());
    assertEquals(1, report.getAccountSummary().getDirectoryAccounts());
    assertEquals(1, report.getAccountSummary().getReadyCount());
    assertEquals(1, report.getAccountSummary().getMissingEmailCount());
    assertEquals(1, report.getAccountSummary().getMalformedEmailCount());
    assertEquals(2, report.getAccountSummary().getDuplicateEmailCount());
    assertEquals(2, report.getAccountSummary().getUnverifiedEmailCount());
    assertEquals(1, report.getAccountSummary().getMfaEnrolledCount());
    assertEquals(1, report.getAccountSummary().getTotpEnrolledCount());

    assertEquals(4, report.getAccountIssues().size());
    AuthAccountReadinessItem dirItem =
        report.getAccountIssues().stream()
            .filter(i -> "dirUser".equals(i.getUserName()))
            .findFirst()
            .orElseThrow();
    assertTrue(dirItem.getIssues().contains(AuthReadinessAdaptor.ISSUE_DUPLICATE_EMAIL));
    assertTrue(dirItem.getIssues().contains(AuthReadinessAdaptor.ISSUE_UNVERIFIED_EMAIL));
    assertTrue(dirItem.getIssues().contains(AuthReadinessAdaptor.ISSUE_NO_MFA_ENROLLED));
  }

  @Test
  void readinessReportMatchesMixedCaseSecurityRowsAndFactorCounts() throws Exception {
    // #9748: canonical CMS names are alice/bob, but the security and factor rows were stored
    // under IdP-supplied casing (Alice/BOB). Counts for case-variant keys must merge, and the
    // security rows must resolve case-insensitively, or alice falsely reports NO_MFA_ENROLLED
    // and UNVERIFIED_EMAIL.
    IPSAuthReadinessService readiness = mock(IPSAuthReadinessService.class);
    when(readiness.evaluateInfrastructure()).thenReturn(sampleInfra(PSAuthCheckStatus.PASS));

    IPSAuthMailService mail = mock(IPSAuthMailService.class);
    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);

    PSAccountSecurity aliceSec = new PSAccountSecurity();
    aliceSec.setUserName("Alice");
    aliceSec.setEmailNormalized("alice@example.com");
    aliceSec.setEmailVerified(true);
    aliceSec.setMfaEnrollmentState(PSAccountSecurity.MFA_STATE_ENROLLED);

    PSAccountSecurity bobSec = new PSAccountSecurity();
    bobSec.setUserName("BOB");
    bobSec.setEmailNormalized("bob@example.com");
    bobSec.setEmailVerified(false);
    bobSec.setMfaEnrollmentState(PSAccountSecurity.MFA_STATE_ENROLLED);

    when(dao.findAllAccountSecurity()).thenReturn(List.of(aliceSec, bobSec));
    when(dao.countActiveTotpByUsers()).thenReturn(Map.of("Alice", 1, "bob", 2, "BOB", 1));
    when(dao.countActivePasskeysByUsers()).thenReturn(Map.of("ALICE", 1));
    when(dao.countUnusedRecoveryCodesByUsers()).thenReturn(Map.of("aLiCe", 4, "Bob", 5, "bOB", 2));

    IPSUserService users = mock(IPSUserService.class);
    PSUserList list = new PSUserList();
    list.setUsers(List.of("alice", "bob"));
    when(users.getUsers()).thenReturn(list);
    when(users.find("alice"))
        .thenReturn(makeUser("alice", PSUserProviderType.INTERNAL, "alice@example.com"));
    when(users.find("bob"))
        .thenReturn(makeUser("bob", PSUserProviderType.INTERNAL, "bob@example.com"));

    AuthReadinessAdaptor adaptor =
        new AuthReadinessAdaptor(
            readiness, mail, dao, users, () -> List.of("Admin"), () -> "admin1");

    AuthReadinessReport report = adaptor.getReadinessReport();

    assertEquals(2, report.getAccountSummary().getTotalAccounts());
    assertEquals(1, report.getAccountSummary().getReadyCount());
    assertEquals(2, report.getAccountSummary().getMfaEnrolledCount());
    assertEquals(2, report.getAccountSummary().getTotpEnrolledCount());
    assertEquals(1, report.getAccountSummary().getPasskeyEnrolledCount());

    // Only bob is flagged (unverified email), carrying the merged case-variant counts:
    // TOTP bob(2)+BOB(1)=3, recovery Bob(5)+bOB(2)=7, and no false NO_MFA_ENROLLED.
    assertEquals(1, report.getAccountIssues().size());
    AuthAccountReadinessItem bobItem = report.getAccountIssues().get(0);
    assertEquals("bob", bobItem.getUserName());
    assertEquals(3, bobItem.getTotpCount());
    assertEquals(0, bobItem.getPasskeyCount());
    assertEquals(7, bobItem.getRecoveryCodeCount());
    assertFalse(bobItem.isEmailVerified());
    assertTrue(bobItem.getIssues().contains(AuthReadinessAdaptor.ISSUE_UNVERIFIED_EMAIL));
    assertFalse(bobItem.getIssues().contains(AuthReadinessAdaptor.ISSUE_NO_MFA_ENROLLED));
  }

  @Test
  void readinessSecurityMapPrefersExactThenLexicographicRowOnCaseCollision() throws Exception {
    // #9748 collision rule: when legacy case-variant security rows fold to one key, an exact
    // canonical-casing row wins (alice); with no exact row, the lexicographically first
    // stored user name wins (CAROL over Carol). Both winning rows are the verified ones, so
    // a wrong pick would surface as UNVERIFIED_EMAIL instead of ready.
    IPSAuthReadinessService readiness = mock(IPSAuthReadinessService.class);
    when(readiness.evaluateInfrastructure()).thenReturn(sampleInfra(PSAuthCheckStatus.PASS));

    IPSAuthMailService mail = mock(IPSAuthMailService.class);
    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);

    PSAccountSecurity aliceExact = new PSAccountSecurity();
    aliceExact.setUserName("alice");
    aliceExact.setEmailNormalized("alice@example.com");
    aliceExact.setEmailVerified(true);
    PSAccountSecurity aliceVariant = new PSAccountSecurity();
    aliceVariant.setUserName("ALICE");
    aliceVariant.setEmailNormalized("wrong@example.com");
    aliceVariant.setEmailVerified(true);

    PSAccountSecurity carolMixed = new PSAccountSecurity();
    carolMixed.setUserName("Carol");
    carolMixed.setEmailNormalized("wrong@example.com");
    carolMixed.setEmailVerified(true);
    PSAccountSecurity carolUpper = new PSAccountSecurity();
    carolUpper.setUserName("CAROL");
    carolUpper.setEmailNormalized("carol@example.com");
    carolUpper.setEmailVerified(true);

    when(dao.findAllAccountSecurity())
        .thenReturn(List.of(aliceExact, aliceVariant, carolMixed, carolUpper));
    when(dao.countActiveTotpByUsers()).thenReturn(Map.of("alice", 1, "carol", 1));
    when(dao.countActivePasskeysByUsers()).thenReturn(Map.of());
    when(dao.countUnusedRecoveryCodesByUsers()).thenReturn(Map.of());

    IPSUserService users = mock(IPSUserService.class);
    PSUserList list = new PSUserList();
    list.setUsers(List.of("alice", "carol"));
    when(users.getUsers()).thenReturn(list);
    when(users.find("alice"))
        .thenReturn(makeUser("alice", PSUserProviderType.INTERNAL, "alice@example.com"));
    when(users.find("carol"))
        .thenReturn(makeUser("carol", PSUserProviderType.INTERNAL, "carol@example.com"));

    AuthReadinessAdaptor adaptor =
        new AuthReadinessAdaptor(
            readiness, mail, dao, users, () -> List.of("Admin"), () -> "admin1");

    AuthReadinessReport report = adaptor.getReadinessReport();

    assertEquals(2, report.getAccountSummary().getReadyCount());
    assertTrue(report.getAccountIssues().isEmpty());
  }

  @Test
  void sendTestEmailValidatesAndHandlesSuccessAndFailure() throws Exception {
    IPSAuthReadinessService readiness = mock(IPSAuthReadinessService.class);
    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    IPSUserService users = mock(IPSUserService.class);
    IPSAuthMailService mail = mock(IPSAuthMailService.class);

    when(mail.resolveEffectiveConfig())
        .thenReturn(
            new PSAuthMailConfig(
                "smtp.example.com",
                587,
                "",
                "",
                "cms@example.com",
                "Percussion CMS",
                true,
                true,
                false,
                true,
                10_000,
                10_000,
                ConfigSource.SERVER_PROPERTIES,
                true,
                List.of()));

    AuthReadinessAdaptor adaptor =
        new AuthReadinessAdaptor(
            readiness, mail, dao, users, () -> List.of("Admin"), () -> "admin1");

    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.sendTestEmail(new AuthMailTestRequest("invalid")));

    AuthMailTestResult ok = adaptor.sendTestEmail(new AuthMailTestRequest("ops@example.com"));
    assertTrue(ok.isSent());
    assertEquals("SERVER_PROPERTIES", ok.getSource());
    verify(mail).sendTestEmail("ops@example.com");

    doThrow(new PSAuthMailException("SMTP timeout"))
        .when(mail)
        .sendTestEmail("ops@example.com");
    AuthMailTestResult fail = adaptor.sendTestEmail(new AuthMailTestRequest("ops@example.com"));
    assertFalse(fail.isSent());
    assertTrue(fail.getMessage().contains("SMTP timeout"));
  }

  @Test
  void initiateAdminRecoveryEnforcesAdminTargetLookupAndStepUp() throws Exception {
    IPSAuthReadinessService readiness = mock(IPSAuthReadinessService.class);
    IPSAuthMailService mail = mock(IPSAuthMailService.class);
    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    IPSUserService users = mock(IPSUserService.class);
    IPSAccountRecoveryService recovery = mock(IPSAccountRecoveryService.class);
    HttpSession session = mock(HttpSession.class);

    AuthReadinessAdaptor nonAdmin =
        new AuthReadinessAdaptor(
            readiness,
            mail,
            dao,
            users,
            recovery,
            () -> List.of("Editor"),
            () -> "editor1",
            () -> session,
            () -> "10.0.0.1");
    assertThrows(
        SecurityException.class,
        () ->
            nonAdmin.initiateAdminRecovery(
                new AdminRecoveryRequest("alice", "Verified via video call #1", false)));

    AuthReadinessAdaptor admin =
        new AuthReadinessAdaptor(
            readiness,
            mail,
            dao,
            users,
            recovery,
            () -> List.of("Admin"),
            () -> "admin1",
            () -> session,
            () -> "10.0.0.1");

    when(users.find("missing")).thenReturn(null);
    assertThrows(
        IllegalArgumentException.class,
        () ->
            admin.initiateAdminRecovery(
                new AdminRecoveryRequest("missing", "Verified via video call #1", false)));

    when(users.find("alice"))
        .thenReturn(makeUser("alice", PSUserProviderType.INTERNAL, "alice@example.com"));
    when(recovery.issueAdminBreakGlassRecovery(
            "admin1", "alice", "Verified via video call #1", false, "10.0.0.1", session))
        .thenReturn(
            new PSAdminRecoveryIssueResult(
                true,
                "alice",
                PSAdminRecoveryIssueResult.MODE_RECOVERY_LINK,
                PSAdminRecoveryIssueResult.DELIVERY_EMAIL,
                "2026-11-19T03:00:00Z",
                "Sent"));
    AdminRecoveryResponse ok =
        admin.initiateAdminRecovery(
            new AdminRecoveryRequest("alice", "Verified via video call #1", false));
    assertTrue(ok.isIssued());
    assertEquals("alice", ok.getTargetUserName());
    assertEquals("RECOVERY_LINK", ok.getRecoveryMode());

    doThrow(new PSStepUpRequiredException("Step-up required"))
        .when(recovery)
        .issueAdminBreakGlassRecovery(
            "admin1", "alice", "Verified via video call #1", true, "10.0.0.1", session);
    assertThrows(
        PSStepUpRequiredException.class,
        () ->
            admin.initiateAdminRecovery(
                new AdminRecoveryRequest("alice", "Verified via video call #1", true)));
  }

  private AuthReadinessAdaptor factorInspector(
      IPSAuthSecurityDao dao, IPSUserService users, IPSMfaService mfa, HttpSession session) {
    return factorInspector(dao, users, mfa, mock(IPSAccountSecurityService.class), session);
  }

  private AuthReadinessAdaptor factorInspector(
      IPSAuthSecurityDao dao,
      IPSUserService users,
      IPSMfaService mfa,
      IPSAccountSecurityService accountSecurityService,
      HttpSession session) {
    return new AuthReadinessAdaptor(
        mock(IPSAuthReadinessService.class),
        mock(IPSAuthMailService.class),
        dao,
        users,
        mock(IPSAccountRecoveryService.class),
        mfa,
        accountSecurityService,
        () -> List.of("Admin"),
        () -> "admin1",
        () -> session,
        () -> "10.0.0.1");
  }

  private static PSMfaPasskey makePasskey(String id, String user, String label) {
    PSMfaPasskey pk = new PSMfaPasskey();
    pk.setPasskeyId(id);
    pk.setUserName(user);
    pk.setCredentialId("cred-" + id);
    pk.setCosePublicKeyB64("cose-key-material-must-never-leak");
    pk.setLabel(label);
    pk.setStatus(PSMfaPasskey.STATUS_ACTIVE);
    pk.setTransports("internal,hybrid");
    pk.setCreatedAt(Date.from(Instant.parse("2026-01-02T03:04:05Z")));
    pk.setLastUsedAt(Date.from(Instant.parse("2026-02-03T04:05:06Z")));
    return pk;
  }

  private static PSMfaTotp makeTotp(String id, String user) {
    PSMfaTotp totp = new PSMfaTotp();
    totp.setTotpId(id);
    totp.setUserName(user);
    totp.setLabel("Phone authenticator");
    totp.setSecretEnc("encrypted-seed-must-never-leak");
    totp.setStatus(PSMfaTotp.STATUS_ACTIVE);
    totp.setCreatedAt(Date.from(Instant.parse("2026-01-01T00:00:00Z")));
    totp.setVerifiedAt(Date.from(Instant.parse("2026-01-01T00:05:00Z")));
    return totp;
  }

  @Test
  void factorInspectorRejectsNonAdminBeforeTouchingServices() {
    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    IPSUserService users = mock(IPSUserService.class);
    IPSMfaService mfa = mock(IPSMfaService.class);
    AuthReadinessAdaptor adaptor =
        new AuthReadinessAdaptor(
            mock(IPSAuthReadinessService.class),
            mock(IPSAuthMailService.class),
            dao,
            users,
            mock(IPSAccountRecoveryService.class),
            mfa,
            mock(IPSAccountSecurityService.class),
            () -> List.of("Editor"),
            () -> "editor1",
            () -> mock(HttpSession.class),
            () -> "10.0.0.1");

    assertThrows(SecurityException.class, () -> adaptor.getAdminUserFactors("alice"));
    assertThrows(
        SecurityException.class, () -> adaptor.revokeAdminUserPasskey("alice", "pk-1"));
    assertThrows(SecurityException.class, () -> adaptor.resetAdminUserTotp("alice"));
    assertThrows(
        SecurityException.class, () -> adaptor.revokeAdminUserTrustedDevice("alice", "td-1"));
    assertThrows(
        SecurityException.class, () -> adaptor.revokeAllAdminUserTrustedDevices("alice"));
    verifyNoInteractions(dao, users, mfa);
  }

  @Test
  void getAdminUserFactorsReturnsMetadataWithoutSecrets() throws Exception {
    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    IPSUserService users = mock(IPSUserService.class);
    when(users.find("alice"))
        .thenReturn(makeUser("alice", PSUserProviderType.INTERNAL, "alice@example.com"));
    when(dao.findActivePasskeysByUser("alice"))
        .thenReturn(List.of(makePasskey("pk-1", "alice", "Work laptop")));
    when(dao.findActiveTotpByUser("alice")).thenReturn(List.of(makeTotp("totp-1", "alice")));
    when(dao.countUnusedRecoveryCodes("alice")).thenReturn(7L);
    PSAccountSecurity sec = new PSAccountSecurity();
    sec.setUserName("alice");
    sec.setMfaEnrollmentState(PSAccountSecurity.MFA_STATE_ENROLLED);
    when(dao.findAccountSecurity("alice")).thenReturn(Optional.of(sec));

    IPSMfaService mfa = mock(IPSMfaService.class);
    when(mfa.listTrustedDevicesForAdmin("alice"))
        .thenReturn(
            List.of(
                new PSTrustedDeviceSummary(
                    "td-1",
                    "Office browser",
                    Instant.parse("2026-01-03T04:05:06Z"),
                    Instant.parse("2026-02-03T04:05:06Z"),
                    null)));
    AuthReadinessAdaptor adaptor = factorInspector(dao, users, mfa, mock(HttpSession.class));
    AdminUserFactorsResponse resp = adaptor.getAdminUserFactors("alice");

    assertEquals("alice", resp.getUserName());
    assertEquals("INTERNAL", resp.getProviderType());
    assertEquals(PSAccountSecurity.MFA_STATE_ENROLLED, resp.getMfaEnrollmentState());
    assertEquals(7L, resp.getRecoveryCodesRemaining());
    assertEquals(1, resp.getTrustedDevices().size());
    assertEquals(1L, resp.getTrustedDeviceCount());
    assertEquals("td-1", resp.getTrustedDevices().get(0).getDeviceId());
    assertEquals("Office browser", resp.getTrustedDevices().get(0).getLabel());
    assertEquals("2026-01-03T04:05:06Z", resp.getTrustedDevices().get(0).getCreatedAt());
    assertEquals("2026-02-03T04:05:06Z", resp.getTrustedDevices().get(0).getExpiresAt());
    assertEquals(1, resp.getPasskeys().size());
    assertEquals("Work laptop", resp.getPasskeys().get(0).getLabel());
    assertEquals("2026-01-02T03:04:05Z", resp.getPasskeys().get(0).getCreatedAt());
    assertEquals("2026-02-03T04:05:06Z", resp.getPasskeys().get(0).getLastUsedAt());
    assertEquals(List.of("internal", "hybrid"), resp.getPasskeys().get(0).getTransports());
    assertEquals(1, resp.getTotpFactors().size());
    assertEquals("Phone authenticator", resp.getTotpFactors().get(0).getLabel());
    assertEquals(PSMfaTotp.STATUS_ACTIVE, resp.getTotpFactors().get(0).getStatus());
    // DTOs carry no secret/public-key fields by construction; guard against regressions
    // leaking either value into any rendered field.
    String rendered =
        resp.getPasskeys().get(0).getPasskeyId()
            + resp.getPasskeys().get(0).getLabel()
            + resp.getPasskeys().get(0).getAaguid()
            + resp.getTotpFactors().get(0).getTotpId()
            + resp.getTotpFactors().get(0).getLabel()
            + resp.getTotpFactors().get(0).getAlgorithm();
    assertFalse(rendered.contains("must-never-leak"));
  }

  @Test
  void factorInspectorUnknownUserAndSelfTargetAreRejected() throws Exception {
    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    IPSUserService users = mock(IPSUserService.class);
    when(users.find("ghost")).thenReturn(null);
    when(users.find("admin1"))
        .thenReturn(makeUser("admin1", PSUserProviderType.INTERNAL, "admin@example.com"));

    AuthReadinessAdaptor adaptor =
        factorInspector(dao, users, mock(IPSMfaService.class), mock(HttpSession.class));

    IllegalArgumentException unknown =
        assertThrows(IllegalArgumentException.class, () -> adaptor.getAdminUserFactors("ghost"));
    assertTrue(unknown.getMessage().contains("not found"));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.revokeAdminUserPasskey("admin1", "pk-1"));
    assertThrows(IllegalArgumentException.class, () -> adaptor.resetAdminUserTotp("admin1"));
    verify(dao, never()).revokePasskey(org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.anyString());
  }

  @Test
  void revokeAdminUserPasskeyRequiresStepUpAndRevokesOnlyTarget() throws Exception {
    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    IPSUserService users = mock(IPSUserService.class);
    IPSMfaService mfa = mock(IPSMfaService.class);
    HttpSession session = mock(HttpSession.class);
    when(users.find("alice"))
        .thenReturn(makeUser("alice", PSUserProviderType.INTERNAL, "alice@example.com"));
    when(dao.findPasskeyById("pk-1")).thenReturn(Optional.of(makePasskey("pk-1", "alice", "Old phone")));

    AuthReadinessAdaptor adaptor = factorInspector(dao, users, mfa, session);

    // Step-up missing: nothing is revoked.
    doThrow(new PSStepUpRequiredException("Step-up required"))
        .when(mfa)
        .requireStepUpIfEnrolled("admin1", session);
    assertThrows(
        PSStepUpRequiredException.class, () -> adaptor.revokeAdminUserPasskey("alice", "pk-1"));
    verify(dao, never()).revokePasskey(org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.anyString());

    // Step-up satisfied: only pk-1 is revoked, sessions bumped, enrollment refreshed to NONE
    // (no remaining factors on the stubbed DAO reads).
    org.mockito.Mockito.doNothing().when(mfa).requireStepUpIfEnrolled("admin1", session);
    when(dao.revokePasskey("pk-1", "alice")).thenReturn(1);
    when(dao.findActivePasskeysByUser("alice")).thenReturn(List.of());
    when(dao.findActiveTotpByUser("alice")).thenReturn(List.of());
    PSAccountSecurity sec = new PSAccountSecurity();
    sec.setUserName("alice");
    sec.setMfaEnrollmentState(PSAccountSecurity.MFA_STATE_ENROLLED);
    when(dao.findAccountSecurity("alice")).thenReturn(Optional.of(sec));

    assertTrue(adaptor.revokeAdminUserPasskey("alice", "pk-1").isSuccess());
    verify(dao).revokePasskey("pk-1", "alice");
    verify(dao).incrementSessionVersion("alice");
    verify(dao).saveAccountSecurity(sec);
    assertEquals(PSAccountSecurity.MFA_STATE_NONE, sec.getMfaEnrollmentState());
  }

  @Test
  void revokeAdminUserPasskeyRejectsPasskeyOwnedByAnotherUser() throws Exception {
    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    IPSUserService users = mock(IPSUserService.class);
    when(users.find("alice"))
        .thenReturn(makeUser("alice", PSUserProviderType.INTERNAL, "alice@example.com"));
    when(dao.findPasskeyById("pk-other"))
        .thenReturn(Optional.of(makePasskey("pk-other", "bob", "Bob key")));

    AuthReadinessAdaptor adaptor =
        factorInspector(dao, users, mock(IPSMfaService.class), mock(HttpSession.class));
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.revokeAdminUserPasskey("alice", "pk-other"));
    assertTrue(ex.getMessage().contains("not found"));
    verify(dao, never()).revokePasskey(org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.anyString());
  }

  @Test
  void ssoSnapshotParsesSamlCertificateExpiryAndCarriesOidcFields() throws Exception {
    // SsoSamlTestSupport certificates expire one day after creation: inside the 30-day window.
    var key = SsoSamlTestSupport.newKeyMaterial();

    SsoIdpConfig saml = new SsoIdpConfig();
    saml.setId("saml-idp");
    saml.setDisplayName("SAML IdP");
    saml.setType(SsoProviderType.SAML);
    saml.setEnabled(true);
    saml.setIdpCertificate(key.certificateBase64());

    PSSsoProviderReadinessInput samlInput = AuthReadinessAdaptor.toSsoReadinessInput(saml);
    assertEquals("SAML", samlInput.getProviderType());
    assertTrue(samlInput.isEnabled());
    assertEquals(1, samlInput.getCertificateNotAfter().size());
    Instant expiry = samlInput.getCertificateNotAfter().get(0);
    assertTrue(expiry != null, "test certificate must parse to an expiry instant");
    assertTrue(expiry.isAfter(Instant.now()), "test certificate starts valid");
    assertTrue(
        expiry.isBefore(Instant.now().plusSeconds(30 * 86_400L)),
        "test certificate expires within the 30-day readiness window");

    // Unparseable certificate material maps to a null expiry (evaluator reports it).
    saml.setIdpCertificate("not-a-certificate");
    PSSsoProviderReadinessInput badInput = AuthReadinessAdaptor.toSsoReadinessInput(saml);
    assertEquals(1, badInput.getCertificateNotAfter().size());
    assertTrue(badInput.getCertificateNotAfter().get(0) == null);

    SsoIdpConfig oidc = new SsoIdpConfig();
    oidc.setId("oidc-idp");
    oidc.setType(SsoProviderType.OIDC);
    oidc.setEnabled(true);
    oidc.setIssuer("https://idp.example.com");
    oidc.setTokenEndpoint("https://idp.example.com/token");
    PSSsoProviderReadinessInput oidcInput = AuthReadinessAdaptor.toSsoReadinessInput(oidc);
    assertEquals("OIDC", oidcInput.getProviderType());
    assertEquals("https://idp.example.com", oidcInput.getIssuer());
    assertEquals("https://idp.example.com/token", oidcInput.getTokenEndpoint());
    assertTrue(oidcInput.getAuthorizationEndpoint() == null);
    assertTrue(oidcInput.getJwksUri() == null);
    assertTrue(oidcInput.getCertificateNotAfter().isEmpty());
  }

  @Test
  void ssoSnapshotParsesSpCertificatesAndCarriesMetadataRefreshState() throws Exception {
    // SsoSamlTestSupport certificates expire one day after creation (inside the 30-day window).
    var primarySigning = SsoSamlTestSupport.newKeyMaterial();
    var secondarySigning = SsoSamlTestSupport.newKeyMaterial();
    var primaryEncryption = SsoSamlTestSupport.newKeyMaterial();
    var secondaryEncryption = SsoSamlTestSupport.newKeyMaterial();

    SsoIdpConfig saml = new SsoIdpConfig();
    saml.setId("saml-idp");
    saml.setDisplayName("SAML IdP");
    saml.setType(SsoProviderType.SAML);
    saml.setEnabled(true);
    saml.setSigningCertificate(primarySigning.certificateBase64());
    saml.setSigningPrivateKey(primarySigning.privateKeyPkcs8Base64());
    saml.setSecondarySigningCertificate(secondarySigning.certificateBase64());
    saml.setSecondarySigningPrivateKey(secondarySigning.privateKeyPkcs8Base64());
    saml.setEncryptionCertificate(primaryEncryption.certificateBase64());
    saml.setEncryptionPrivateKey(primaryEncryption.privateKeyPkcs8Base64());
    saml.setSecondaryEncryptionCertificate(secondaryEncryption.certificateBase64());
    saml.setSecondaryEncryptionPrivateKey(secondaryEncryption.privateKeyPkcs8Base64());
    saml.setMetadataUrl("https://idp.example.com/metadata");
    saml.setMetadataRefreshIntervalHours(24);
    saml.setMetadataLastRefreshedAt("2026-12-28T00:00:00Z");
    saml.setMetadataLastRefreshError("HTTP 503 from idp.example.com");

    PSSsoProviderReadinessInput input = AuthReadinessAdaptor.toSsoReadinessInput(saml);
    assertEquals(4, input.getSpCertificates().size());
    assertEquals(
        List.of(
            SpCertificateKind.PRIMARY_SIGNING,
            SpCertificateKind.SECONDARY_SIGNING,
            SpCertificateKind.PRIMARY_ENCRYPTION,
            SpCertificateKind.SECONDARY_ENCRYPTION),
        input.getSpCertificates().stream()
            .map(PSSsoProviderReadinessInput.SpCertificate::kind)
            .toList());
    Instant now = Instant.now();
    for (PSSsoProviderReadinessInput.SpCertificate cert : input.getSpCertificates()) {
      assertTrue(cert.notAfter() != null, "SP certificate must parse to an expiry instant");
      assertTrue(cert.notAfter().isAfter(now), "test SP certificate starts valid");
      assertTrue(
          cert.notAfter().isBefore(now.plusSeconds(30 * 86_400L)),
          "test SP certificate expires within the 30-day readiness window");
    }
    assertEquals("https://idp.example.com/metadata", input.getMetadataUrl());
    assertEquals(24, input.getMetadataRefreshIntervalHours());
    assertEquals("2026-12-28T00:00:00Z", input.getMetadataLastRefreshedAt());
    assertEquals("HTTP 503 from idp.example.com", input.getMetadataLastRefreshError());

    // Zero private-key material crosses the snapshot boundary.
    for (String secret :
        List.of(
            primarySigning.privateKeyPkcs8Base64(),
            secondarySigning.privateKeyPkcs8Base64(),
            primaryEncryption.privateKeyPkcs8Base64(),
            secondaryEncryption.privateKeyPkcs8Base64())) {
      assertFalse(input.getMetadataUrl().contains(secret));
      assertFalse(input.getMetadataLastRefreshedAt().contains(secret));
      assertFalse(input.getMetadataLastRefreshError().contains(secret));
      assertFalse(input.getDisplayName().contains(secret));
      assertFalse(input.getIssuer() == null ? false : input.getIssuer().contains(secret));
    }

    // Unparseable SP certificate material maps to a null expiry; blank entries are omitted;
    // a null/negative interval normalizes to manual-only (0).
    saml.setSigningCertificate("not-a-certificate");
    saml.setSecondarySigningCertificate("");
    saml.setEncryptionCertificate(null);
    saml.setSecondaryEncryptionCertificate("not-a-certificate");
    saml.setMetadataRefreshIntervalHours(null);
    PSSsoProviderReadinessInput partial = AuthReadinessAdaptor.toSsoReadinessInput(saml);
    assertEquals(2, partial.getSpCertificates().size());
    assertTrue(partial.getSpCertificates().get(0).notAfter() == null);
    assertEquals(SpCertificateKind.PRIMARY_SIGNING, partial.getSpCertificates().get(0).kind());
    assertTrue(partial.getSpCertificates().get(1).notAfter() == null);
    assertEquals(
        SpCertificateKind.SECONDARY_ENCRYPTION, partial.getSpCertificates().get(1).kind());
    assertEquals(0, partial.getMetadataRefreshIntervalHours());

    // OIDC providers carry SP signing certificates only (primary + staged secondary, #9659) —
    // never SAML encryption certificates or metadata refresh state.
    SsoIdpConfig oidc = new SsoIdpConfig();
    oidc.setId("oidc-idp");
    oidc.setType(SsoProviderType.OIDC);
    oidc.setEnabled(true);
    oidc.setSigningCertificate(primarySigning.certificateBase64());
    oidc.setSecondarySigningCertificate(secondarySigning.certificateBase64());
    oidc.setEncryptionCertificate(primaryEncryption.certificateBase64());
    oidc.setMetadataUrl("https://idp.example.com/metadata");
    PSSsoProviderReadinessInput oidcInput = AuthReadinessAdaptor.toSsoReadinessInput(oidc);
    assertEquals(2, oidcInput.getSpCertificates().size());
    assertEquals(
        List.of(SpCertificateKind.PRIMARY_SIGNING, SpCertificateKind.SECONDARY_SIGNING),
        oidcInput.getSpCertificates().stream()
            .map(PSSsoProviderReadinessInput.SpCertificate::kind)
            .toList());
    for (PSSsoProviderReadinessInput.SpCertificate cert : oidcInput.getSpCertificates()) {
      assertTrue(cert.notAfter() != null, "OIDC SP signing certificate must parse to an expiry");
      assertTrue(cert.notAfter().isAfter(now), "test OIDC SP certificate starts valid");
    }
    assertTrue(oidcInput.getMetadataUrl() == null);
    assertEquals(0, oidcInput.getMetadataRefreshIntervalHours());
  }

  @Test
  void readinessReportAppendsSsoHealthChecksAndFailsOverallStatus() throws Exception {
    IPSAuthReadinessService readiness = mock(IPSAuthReadinessService.class);
    when(readiness.evaluateInfrastructure()).thenReturn(sampleInfra(PSAuthCheckStatus.PASS));
    PSAuthInfraCheck ssoFail =
        new PSAuthInfraCheck(
            "SSO_SAML_CERTIFICATE",
            "SAML IdP Certificate Expiry",
            PSAuthCheckStatus.FAIL,
            "SAML IdP (saml-idp): no currently valid trusted IdP signing certificate",
            "Open SSO Providers and replace the certificate.");
    when(readiness.evaluateSsoHealth(
            org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any()))
        .thenReturn(List.of(ssoFail));

    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    IPSUserService users = mock(IPSUserService.class);
    PSUserList list = new PSUserList();
    list.setUsers(List.of("readyUser"));
    when(users.getUsers()).thenReturn(list);
    when(users.find("readyUser"))
        .thenReturn(makeUser("readyUser", PSUserProviderType.INTERNAL, "ready@example.com"));
    PSAccountSecurity readySec = new PSAccountSecurity();
    readySec.setUserName("readyUser");
    readySec.setEmailNormalized("ready@example.com");
    readySec.setEmailVerified(true);
    readySec.setMfaEnrollmentState(PSAccountSecurity.MFA_STATE_ENROLLED);
    when(dao.findAllAccountSecurity()).thenReturn(List.of(readySec));
    when(dao.countActiveTotpByUsers()).thenReturn(Map.of("readyUser", 1));
    when(dao.countActivePasskeysByUsers()).thenReturn(Map.of());
    when(dao.countUnusedRecoveryCodesByUsers()).thenReturn(Map.of("readyUser", 10));

    AuthReadinessAdaptor adaptor =
        new AuthReadinessAdaptor(
            readiness,
            mock(IPSAuthMailService.class),
            dao,
            users,
            () -> List.of("Admin"),
            () -> "admin1");
    SsoIdpConfig saml = new SsoIdpConfig();
    saml.setId("saml-idp");
    saml.setDisplayName("SAML IdP");
    saml.setType(SsoProviderType.SAML);
    saml.setEnabled(true);
    saml.setIdpCertificate("not-a-certificate");
    adaptor.setSsoProvidersSupplier(() -> List.of(saml));

    AuthReadinessReport report = adaptor.getReadinessReport();
    assertEquals("FAIL", report.getOverallStatus());
    assertTrue(
        report.getInfraChecks().stream()
            .anyMatch(
                c ->
                    "SSO_SAML_CERTIFICATE".equals(c.getCode())
                        && "FAIL".equals(c.getStatus())
                        && c.getSummary().contains("no currently valid")));
    // The evaluator received the mapped snapshot (parsed cert list, enabled, ids).
    @SuppressWarnings("unchecked")
    org.mockito.ArgumentCaptor<List<PSSsoProviderReadinessInput>> captor =
        org.mockito.ArgumentCaptor.forClass(List.class);
    verify(readiness).evaluateSsoHealth(captor.capture(), org.mockito.ArgumentMatchers.any());
    assertEquals(1, captor.getValue().size());
    assertEquals("saml-idp", captor.getValue().get(0).getProviderId());
    assertTrue(captor.getValue().get(0).getCertificateNotAfter().get(0) == null);
  }

  @Test
  void scimSnapshotProjectsExpiryStateWithoutTokenMaterial() {
    String future = "2027-02-01T00:00:00Z";
    ScimConfigStore.Token primary =
        new ScimConfigStore.Token(
            "tok-1",
            "IdP token",
            List.of("users:read"),
            "deadbeefhash",
            "2026-12-01T00:00:00Z",
            future,
            null);
    ScimConfigStore.Token neverExpires =
        new ScimConfigStore.Token(
            "tok-2",
            "Never expires",
            List.of("groups:read"),
            "cafebabehash",
            "2026-12-01T00:00:00Z",
            null,
            null);
    ScimConfigStore.Token overlap =
        new ScimConfigStore.Token(
            ScimConfigStore.LEGACY_PREVIOUS_TOKEN_ID,
            ScimConfigStore.LEGACY_PREVIOUS_TOKEN_NAME,
            List.of("users:read"),
            "overlaphash",
            null,
            "2026-12-31T00:00:00Z",
            null);
    ScimConfigStore.Token corrupt =
        new ScimConfigStore.Token(
            "tok-4",
            "Corrupt expiry",
            List.of("users:read"),
            "corrupthash",
            null,
            "not-a-date",
            null);

    PSScimProvisioningReadinessInput input =
        AuthReadinessAdaptor.toScimReadinessInput(
            new ScimConfigStore.Config(
                true, List.of(primary, neverExpires, overlap, corrupt)));

    assertTrue(input.isEnabled());
    assertTrue(input.isTokenConfigured());
    assertEquals(4, input.getTokens().size());
    assertEquals(Instant.parse(future), input.getTokens().get(0).expiresAt());
    assertFalse(input.getTokens().get(0).overlapGrace());
    assertFalse(input.getTokens().get(0).unparseableExpiry());
    assertTrue(input.getTokens().get(1).expiresAt() == null);
    assertTrue(input.getTokens().get(2).overlapGrace());
    assertEquals(Instant.parse("2026-12-31T00:00:00Z"), input.getTokens().get(2).expiresAt());
    assertTrue(input.getTokens().get(3).unparseableExpiry());
    assertTrue(input.getTokens().get(3).expiresAt() == null);

    // Null and disabled configurations project onto the disabled snapshot.
    assertFalse(AuthReadinessAdaptor.toScimReadinessInput(null).isEnabled());
    assertFalse(
        AuthReadinessAdaptor.toScimReadinessInput(
                new ScimConfigStore.Config(false, List.of()))
            .isEnabled());
  }

  @Test
  void scimHealthSummaryCarriesCountsAndInstantsNeverTokenMaterial() {
    IPSAuthReadinessService service =
        new PSAuthReadinessService(
            mock(IPSAuthMailService.class), mock(IPSAuthSecurityDao.class));
    ScimConfigStore.Config config =
        new ScimConfigStore.Config(
            true,
            List.of(
                new ScimConfigStore.Token(
                    "secret-token-id",
                    "prod-idp-token",
                    List.of("users:read"),
                    "deadbeefcafebabehash",
                    "2026-12-01T00:00:00Z",
                    "2026-12-31T00:00:00Z",
                    null)));
    PSScimProvisioningReadinessInput snapshot =
        AuthReadinessAdaptor.toScimReadinessInput(config);

    List<PSAuthInfraCheck> checks =
        service.evaluateScimHealth(snapshot, Instant.parse("2026-12-15T00:00:00Z"));

    assertEquals(1, checks.size());
    PSAuthInfraCheck check = checks.get(0);
    assertEquals("SSO_SCIM_TOKEN", check.getCode());
    assertEquals(PSAuthCheckStatus.WARN, check.getStatus());
    assertTrue(check.getSummary().contains("2026-12-31T00:00:00Z"));
    assertFalse(check.getSummary().contains("deadbeefcafebabehash"));
    assertFalse(check.getSummary().contains("prod-idp-token"));
    assertFalse(check.getSummary().contains("secret-token-id"));
    assertFalse(check.getRemediation().contains("deadbeef"));
  }

  @Test
  void readinessReportAppendsScimHealthCheckAndDegradesWhenSnapshotFails() throws Exception {
    IPSAuthReadinessService readiness = mock(IPSAuthReadinessService.class);
    when(readiness.evaluateInfrastructure()).thenReturn(sampleInfra(PSAuthCheckStatus.PASS));
    PSAuthInfraCheck scimWarn =
        new PSAuthInfraCheck(
            "SSO_SCIM_TOKEN",
            "SCIM Bearer Token Expiry",
            PSAuthCheckStatus.WARN,
            "1 configured SCIM bearer token(s) expiring within 30 days (earliest expiry 2026-12-31T00:00:00Z)",
            "Open SSO Providers and use SCIM Provisioning to rotate the expiring token(s).");
    when(readiness.evaluateScimHealth(
            org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any()))
        .thenReturn(List.of(scimWarn));

    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    IPSUserService users = mock(IPSUserService.class);
    PSUserList list = new PSUserList();
    list.setUsers(List.of("readyUser"));
    when(users.getUsers()).thenReturn(list);
    when(users.find("readyUser"))
        .thenReturn(makeUser("readyUser", PSUserProviderType.INTERNAL, "ready@example.com"));
    PSAccountSecurity readySec = new PSAccountSecurity();
    readySec.setUserName("readyUser");
    readySec.setEmailNormalized("ready@example.com");
    readySec.setEmailVerified(true);
    readySec.setMfaEnrollmentState(PSAccountSecurity.MFA_STATE_ENROLLED);
    when(dao.findAllAccountSecurity()).thenReturn(List.of(readySec));
    when(dao.countActiveTotpByUsers()).thenReturn(Map.of("readyUser", 1));
    when(dao.countActivePasskeysByUsers()).thenReturn(Map.of());
    when(dao.countUnusedRecoveryCodesByUsers()).thenReturn(Map.of("readyUser", 10));

    AuthReadinessAdaptor adaptor =
        new AuthReadinessAdaptor(
            readiness,
            mock(IPSAuthMailService.class),
            dao,
            users,
            () -> List.of("Admin"),
            () -> "admin1");
    adaptor.setScimConfigSupplier(
        () ->
            new ScimConfigStore.Config(
                true,
                List.of(
                    new ScimConfigStore.Token(
                        "tok-1",
                        "IdP token",
                        List.of("users:read"),
                        "hidden-token-hash",
                        "2026-12-01T00:00:00Z",
                        "2026-12-31T00:00:00Z",
                        null))));

    AuthReadinessReport report = adaptor.getReadinessReport();
    assertEquals("WARN", report.getOverallStatus());
    assertTrue(
        report.getInfraChecks().stream()
            .anyMatch(
                c ->
                    "SSO_SCIM_TOKEN".equals(c.getCode())
                        && "WARN".equals(c.getStatus())
                        && c.getSummary().contains("expiring within 30 days")));

    org.mockito.ArgumentCaptor<PSScimProvisioningReadinessInput> captor =
        org.mockito.ArgumentCaptor.forClass(PSScimProvisioningReadinessInput.class);
    verify(readiness)
        .evaluateScimHealth(captor.capture(), org.mockito.ArgumentMatchers.any());
    PSScimProvisioningReadinessInput snapshot = captor.getValue();
    assertTrue(snapshot.isEnabled());
    assertTrue(snapshot.isTokenConfigured());
    assertEquals(1, snapshot.getTokens().size());
    assertEquals(
        Instant.parse("2026-12-31T00:00:00Z"), snapshot.getTokens().get(0).expiresAt());

    // Registry snapshot failure degrades to no SCIM check instead of failing the report.
    AuthReadinessAdaptor degradedAdaptor =
        new AuthReadinessAdaptor(
            readiness,
            mock(IPSAuthMailService.class),
            dao,
            users,
            () -> List.of("Admin"),
            () -> "admin1");
    degradedAdaptor.setScimConfigSupplier(
        () -> {
          throw new IllegalStateException("SCIM registry unreadable");
        });
    AuthReadinessReport degraded = degradedAdaptor.getReadinessReport();
    assertFalse(
        degraded.getInfraChecks().stream().anyMatch(c -> "SSO_SCIM_TOKEN".equals(c.getCode())));
  }

  @Test
  void readinessReportAppendsSsoAccountLinkHaCheckFromSecretFreeSnapshot() throws Exception {
    IPSAuthReadinessService readiness = mock(IPSAuthReadinessService.class);
    when(readiness.evaluateInfrastructure()).thenReturn(sampleInfra(PSAuthCheckStatus.PASS));
    PSAuthInfraCheck linkWarn =
        new PSAuthInfraCheck(
            "SSO_ACCOUNT_LINKS",
            "SSO Account Links (HA Storage)",
            PSAuthCheckStatus.WARN,
            "SSO account links are stored in the node-local legacy JSON registry.",
            "Apply the database schema upgrade (PSX_SSO_ACCOUNT_LINK).");
    when(readiness.evaluateSsoAccountLinkHealth(
            org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any()))
        .thenReturn(List.of(linkWarn));

    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    IPSUserService users = mock(IPSUserService.class);
    PSUserList list = new PSUserList();
    list.setUsers(List.of("readyUser"));
    when(users.getUsers()).thenReturn(list);
    when(users.find("readyUser"))
        .thenReturn(makeUser("readyUser", PSUserProviderType.INTERNAL, "ready@example.com"));
    PSAccountSecurity readySec = new PSAccountSecurity();
    readySec.setUserName("readyUser");
    readySec.setEmailNormalized("ready@example.com");
    readySec.setEmailVerified(true);
    readySec.setMfaEnrollmentState(PSAccountSecurity.MFA_STATE_ENROLLED);
    when(dao.findAllAccountSecurity()).thenReturn(List.of(readySec));
    when(dao.countActiveTotpByUsers()).thenReturn(Map.of("readyUser", 1));
    when(dao.countActivePasskeysByUsers()).thenReturn(Map.of());
    when(dao.countUnusedRecoveryCodesByUsers()).thenReturn(Map.of("readyUser", 10));

    AuthReadinessAdaptor adaptor =
        new AuthReadinessAdaptor(
            readiness,
            mock(IPSAuthMailService.class),
            dao,
            users,
            () -> List.of("Admin"),
            () -> "admin1");
    SsoAccountLinkService links = mock(SsoAccountLinkService.class);
    when(links.isDatabaseBacked()).thenReturn(false);
    when(links.isLegacyImportRecorded()).thenReturn(false);
    when(links.linkCount()).thenReturn(2);
    adaptor.setSsoAccountLinkService(links);

    AuthReadinessReport report = adaptor.getReadinessReport();
    assertEquals("WARN", report.getOverallStatus());
    assertTrue(
        report.getInfraChecks().stream()
            .anyMatch(
                c ->
                    "SSO_ACCOUNT_LINKS".equals(c.getCode())
                        && "WARN".equals(c.getStatus())
                        && c.getSummary().contains("node-local legacy JSON registry")));

    org.mockito.ArgumentCaptor<PSSsoAccountLinkReadinessInput> captor =
        org.mockito.ArgumentCaptor.forClass(PSSsoAccountLinkReadinessInput.class);
    verify(readiness)
        .evaluateSsoAccountLinkHealth(captor.capture(), org.mockito.ArgumentMatchers.any());
    PSSsoAccountLinkReadinessInput snapshot = captor.getValue();
    assertFalse(snapshot.databaseBacked());
    assertFalse(snapshot.legacyImportRecorded());
    assertEquals(2, snapshot.linkCount());
  }

  @Test
  void resetAdminUserTotpRevokesActiveAndPendingAndRefreshesState() throws Exception {
    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    IPSUserService users = mock(IPSUserService.class);
    when(users.find("alice"))
        .thenReturn(makeUser("alice", PSUserProviderType.INTERNAL, "alice@example.com"));
    when(dao.findActivePasskeysByUser("alice"))
        .thenReturn(List.of(makePasskey("pk-keep", "alice", "Keep me")));
    when(dao.findActiveTotpByUser("alice")).thenReturn(List.of());
    PSAccountSecurity sec = new PSAccountSecurity();
    sec.setUserName("alice");
    sec.setMfaEnrollmentState(PSAccountSecurity.MFA_STATE_ENROLLED);
    when(dao.findAccountSecurity("alice")).thenReturn(Optional.of(sec));

    AuthReadinessAdaptor adaptor =
        factorInspector(dao, users, mock(IPSMfaService.class), mock(HttpSession.class));
    assertTrue(adaptor.resetAdminUserTotp("alice").isSuccess());

    verify(dao).revokeTotpByUser("alice", PSMfaTotp.STATUS_ACTIVE);
    verify(dao).revokeTotpByUser("alice", PSMfaTotp.STATUS_PENDING);
    verify(dao).incrementSessionVersion("alice");
    // Remaining passkey keeps the account ENROLLED.
    assertEquals(PSAccountSecurity.MFA_STATE_ENROLLED, sec.getMfaEnrollmentState());
  }

  @Test
  void revokeAdminUserTrustedDeviceRequiresStepUpAndRevokesOnlyTarget() throws Exception {
    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    IPSUserService users = mock(IPSUserService.class);
    IPSMfaService mfa = mock(IPSMfaService.class);
    HttpSession session = mock(HttpSession.class);
    when(users.find("alice"))
        .thenReturn(makeUser("alice", PSUserProviderType.INTERNAL, "alice@example.com"));
    when(users.find("admin1"))
        .thenReturn(makeUser("admin1", PSUserProviderType.INTERNAL, "admin@example.com"));

    AuthReadinessAdaptor adaptor = factorInspector(dao, users, mfa, session);

    // Step-up missing: nothing is revoked.
    doThrow(new PSStepUpRequiredException("Step-up required"))
        .when(mfa)
        .requireStepUpIfEnrolled("admin1", session);
    assertThrows(
        PSStepUpRequiredException.class, () -> adaptor.revokeAdminUserTrustedDevice("alice", "td-1"));
    assertThrows(
        PSStepUpRequiredException.class, () -> adaptor.revokeAllAdminUserTrustedDevices("alice"));
    verify(mfa, never()).revokeTrustedDeviceForAdmin(org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.anyString());
    verify(mfa, never()).revokeAllTrustedDevicesForAdmin(org.mockito.ArgumentMatchers.anyString());

    // Self-targeting and blank device ids are rejected before any mutation.
    org.mockito.Mockito.doNothing().when(mfa).requireStepUpIfEnrolled("admin1", session);
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.revokeAdminUserTrustedDevice("admin1", "td-1"));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.revokeAllAdminUserTrustedDevices("admin1"));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.revokeAdminUserTrustedDevice("alice", " "));

    // Unknown/foreign device: not found, no session version bump.
    when(mfa.revokeTrustedDeviceForAdmin("alice", "td-missing")).thenReturn(false);
    IllegalArgumentException missing =
        assertThrows(
            IllegalArgumentException.class,
            () -> adaptor.revokeAdminUserTrustedDevice("alice", "td-missing"));
    assertTrue(missing.getMessage().contains("not found"));

    // Step-up satisfied: only the targeted device is revoked; no SESSION_VERSION bump so
    // other trusted devices stay valid (selective blast radius).
    when(mfa.revokeTrustedDeviceForAdmin("alice", "td-1")).thenReturn(true);
    assertTrue(adaptor.revokeAdminUserTrustedDevice("alice", "td-1").isSuccess());
    verify(mfa).revokeTrustedDeviceForAdmin("alice", "td-1");
    verify(dao, never())
        .incrementSessionVersion(org.mockito.ArgumentMatchers.anyString());

    when(mfa.revokeAllTrustedDevicesForAdmin("alice")).thenReturn(2);
    assertTrue(adaptor.revokeAllAdminUserTrustedDevices("alice").isSuccess());
    verify(mfa).revokeAllTrustedDevicesForAdmin("alice");
    verify(dao, never())
        .incrementSessionVersion(org.mockito.ArgumentMatchers.anyString());
  }

  @Test
  void adminUserPolicyGetAndUpdateEnforceRbacStepUpSelfTargetAndAudit() throws Exception {
    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    IPSUserService users = mock(IPSUserService.class);
    IPSMfaService mfa = mock(IPSMfaService.class);
    IPSAccountSecurityService accountSecurity = mock(IPSAccountSecurityService.class);
    HttpSession session = mock(HttpSession.class);
    when(users.find("alice"))
        .thenReturn(makeUser("alice", PSUserProviderType.INTERNAL, "alice@example.com"));
    when(users.find("admin1"))
        .thenReturn(makeUser("admin1", PSUserProviderType.INTERNAL, "admin@example.com"));
    when(users.getUsers()).thenReturn(userList("alice", "admin1"));

    AuthReadinessAdaptor adaptor =
        factorInspector(dao, users, mfa, accountSecurity, session);

    // Non-admin callers are rejected before touching services.
    AuthReadinessAdaptor nonAdmin =
        new AuthReadinessAdaptor(
            mock(IPSAuthReadinessService.class),
            mock(IPSAuthMailService.class),
            dao,
            users,
            mock(IPSAccountRecoveryService.class),
            mfa,
            accountSecurity,
            () -> List.of("Editor"),
            () -> "editor1",
            () -> session,
            () -> "10.0.0.1");
    assertThrows(SecurityException.class, () -> nonAdmin.getAdminUserPolicy("alice"));
    assertThrows(
        SecurityException.class,
        () -> nonAdmin.updateAdminUserPolicy("alice", new AdminUserPolicyRequest("SSO_EXTERNAL_MFA", null)));
    verifyNoInteractions(accountSecurity);

    // GET returns the effective snapshot.
    when(accountSecurity.getAccountPolicy("alice"))
        .thenReturn(
            new PSAccountPolicy("alice", "SSO_EXTERNAL_MFA", "pilot", false));
    AdminUserPolicyResponse current = adaptor.getAdminUserPolicy("alice");
    assertEquals("alice", current.getUserName());
    assertEquals("SSO_EXTERNAL_MFA", current.getAccountPolicy());
    assertEquals("pilot", current.getMfaEnforcementCohort());
    assertFalse(current.isSystemServiceUser());

    // Unknown target user is not found.
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.getAdminUserPolicy("ghost"));

    // Recent Admin step-up is required before any mutation.
    AdminUserPolicyRequest request =
        new AdminUserPolicyRequest("INTERACTIVE_MFA_REQUIRED", "pilot");
    doThrow(new PSStepUpRequiredException("Step-up required"))
        .when(mfa)
        .requireStepUpIfEnrolled("admin1", session);
    assertThrows(
        PSStepUpRequiredException.class, () -> adaptor.updateAdminUserPolicy("alice", request));
    verify(accountSecurity, never())
        .updateAccountPolicy(
            org.mockito.ArgumentMatchers.anyString(),
            org.mockito.ArgumentMatchers.anyString(),
            org.mockito.ArgumentMatchers.any());

    // Self-targeting is rejected as a self-lockout guardrail.
    org.mockito.Mockito.doNothing().when(mfa).requireStepUpIfEnrolled("admin1", session);
    IllegalArgumentException self =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.updateAdminUserPolicy("admin1", request));
    assertTrue(self.getMessage().contains("own account"));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateAdminUserPolicy("alice", null));
    verify(accountSecurity, never())
        .updateAccountPolicy(
            org.mockito.ArgumentMatchers.anyString(),
            org.mockito.ArgumentMatchers.anyString(),
            org.mockito.ArgumentMatchers.any());

    // Step-up satisfied: delegates to the system service and returns the persisted policy.
    when(accountSecurity.updateAccountPolicy("alice", "INTERACTIVE_MFA_REQUIRED", "pilot"))
        .thenReturn(
            new PSAccountPolicy("alice", "INTERACTIVE_MFA_REQUIRED", "pilot", false));
    AdminUserPolicyResponse updated = adaptor.updateAdminUserPolicy("alice", request);
    assertEquals("INTERACTIVE_MFA_REQUIRED", updated.getAccountPolicy());
    assertEquals("pilot", updated.getMfaEnforcementCohort());
    verify(accountSecurity)
        .updateAccountPolicy("alice", "INTERACTIVE_MFA_REQUIRED", "pilot");
  }

  private AuthReadinessAdaptor policyAdaptor(
      IPSUserService users,
      IPSMfaService mfa,
      IPSAccountSecurityService accountSecurity,
      HttpSession session) {
    return factorInspector(mock(IPSAuthSecurityDao.class), users, mfa, accountSecurity, session);
  }

  private AuthReadinessAdaptor policyAdaptorAs(
      List<String> roles,
      String currentUser,
      IPSUserService users,
      IPSMfaService mfa,
      IPSAccountSecurityService accountSecurity,
      HttpSession session) {
    return new AuthReadinessAdaptor(
        mock(IPSAuthReadinessService.class),
        mock(IPSAuthMailService.class),
        mock(IPSAuthSecurityDao.class),
        users,
        mock(IPSAccountRecoveryService.class),
        mfa,
        accountSecurity,
        () -> roles,
        () -> currentUser,
        () -> session,
        () -> "10.0.0.1");
  }

  private static PSUserList userList(String... names) {
    PSUserList list = new PSUserList();
    list.setUsers(List.of(names));
    return list;
  }

  private static PSAccountPolicy policyView(
      String user, String policy, String cohort, boolean system) {
    return new PSAccountPolicy(
        user,
        policy,
        cohort,
        PSAccountSecurity.MFA_STATE_ENROLLED,
        Instant.parse("2026-01-01T00:00:00Z"),
        system);
  }

  @Test
  void adminUserPolicyRejectsNonAdminBeforeTouchingServices() {
    IPSUserService users = mock(IPSUserService.class);
    IPSMfaService mfa = mock(IPSMfaService.class);
    IPSAccountSecurityService accountSecurity = mock(IPSAccountSecurityService.class);
    AuthReadinessAdaptor adaptor =
        policyAdaptorAs(
            List.of("Editor"), "editor1", users, mfa, accountSecurity, mock(HttpSession.class));

    assertThrows(SecurityException.class, () -> adaptor.getAdminUserPolicy("alice"));
    assertThrows(
        SecurityException.class,
        () ->
            adaptor.updateAdminUserPolicy(
                "alice", new AdminUserPolicyRequest("SSO_EXTERNAL_MFA", "pilot-2026")));
    verifyNoInteractions(users, mfa, accountSecurity);
  }

  @Test
  void getAdminUserPolicyMapsServiceViewAndProviderType() throws Exception {
    IPSUserService users = mock(IPSUserService.class);
    IPSAccountSecurityService accountSecurity = mock(IPSAccountSecurityService.class);
    when(users.find("alice"))
        .thenReturn(makeUser("alice", PSUserProviderType.DIRECTORY, "alice@corp.example"));
    when(users.getUsers()).thenReturn(userList("alice"));
    when(accountSecurity.getAccountPolicy("alice"))
        .thenReturn(policyView("alice", "SSO_EXTERNAL_MFA", "pilot-2026", false));

    AuthReadinessAdaptor adaptor =
        policyAdaptor(users, mock(IPSMfaService.class), accountSecurity, mock(HttpSession.class));
    AdminUserPolicyResponse resp = adaptor.getAdminUserPolicy("alice");
    assertEquals("alice", resp.getUserName());
    assertEquals("DIRECTORY", resp.getProviderType());
    assertEquals("SSO_EXTERNAL_MFA", resp.getAccountPolicy());
    assertEquals("pilot-2026", resp.getMfaEnforcementCohort());
    assertEquals("2026-01-01T00:00:00Z", resp.getUpdatedAt());
    assertFalse(resp.isSystemServiceUser());

    // Unknown target surfaces the shared not-found message (mapped to 404 by the resource).
    when(users.find("ghost")).thenReturn(null);
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.getAdminUserPolicy("ghost"));
    assertTrue(ex.getMessage().contains("not found"));

    // No injected service (unwired adaptor) fails closed instead of reading the DAO directly.
    AuthReadinessAdaptor unwired =
        policyAdaptor(users, mock(IPSMfaService.class), null, mock(HttpSession.class));
    assertThrows(IllegalStateException.class, () -> unwired.getAdminUserPolicy("alice"));
  }

  @Test
  void updateAdminUserPolicyRequiresStepUpAndAuditsViaService() throws Exception {
    IPSUserService users = mock(IPSUserService.class);
    IPSMfaService mfa = mock(IPSMfaService.class);
    IPSAccountSecurityService accountSecurity = mock(IPSAccountSecurityService.class);
    HttpSession session = mock(HttpSession.class);
    when(users.find("alice"))
        .thenReturn(makeUser("alice", PSUserProviderType.INTERNAL, "alice@example.com"));
    when(users.getUsers()).thenReturn(userList("alice"));
    when(accountSecurity.isSystemServiceUser("alice")).thenReturn(false);
    when(accountSecurity.getAccountPolicy("alice"))
        .thenReturn(policyView("alice", "INTERACTIVE_MFA_REQUIRED", null, false));

    AuthReadinessAdaptor adaptor = policyAdaptor(users, mfa, accountSecurity, session);
    AdminUserPolicyRequest req =
        new AdminUserPolicyRequest("SSO_EXTERNAL_MFA", "pilot-2026");

    // Missing step-up: the service is never asked to persist.
    doThrow(new PSStepUpRequiredException("Step-up required"))
        .when(mfa)
        .requireStepUpIfEnrolled("admin1", session);
    assertThrows(
        PSStepUpRequiredException.class, () -> adaptor.updateAdminUserPolicy("alice", req));
    verify(accountSecurity, never())
        .updateAccountPolicy(
            org.mockito.ArgumentMatchers.anyString(),
            org.mockito.ArgumentMatchers.anyString(),
            org.mockito.ArgumentMatchers.any());

    // Step-up satisfied: delegates one update and returns the new view.
    org.mockito.Mockito.doNothing().when(mfa).requireStepUpIfEnrolled("admin1", session);
    when(accountSecurity.updateAccountPolicy("alice", "SSO_EXTERNAL_MFA", "pilot-2026"))
        .thenReturn(policyView("alice", "SSO_EXTERNAL_MFA", "pilot-2026", false));
    AdminUserPolicyResponse resp = adaptor.updateAdminUserPolicy("alice", req);
    assertEquals("SSO_EXTERNAL_MFA", resp.getAccountPolicy());
    assertEquals("pilot-2026", resp.getMfaEnforcementCohort());
    verify(accountSecurity).updateAccountPolicy("alice", "SSO_EXTERNAL_MFA", "pilot-2026");

    // Null body rejected before target lookup side effects beyond the admin check.
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateAdminUserPolicy("alice", null));
  }

  @Test
  void updateAdminUserPolicyRejectsSelfAndSystemTargets() throws Exception {
    IPSUserService users = mock(IPSUserService.class);
    IPSMfaService mfa = mock(IPSMfaService.class);
    IPSAccountSecurityService accountSecurity = mock(IPSAccountSecurityService.class);
    HttpSession session = mock(HttpSession.class);
    when(users.find("admin1"))
        .thenReturn(makeUser("admin1", PSUserProviderType.INTERNAL, "admin@example.com"));
    when(users.find("rxserver"))
        .thenReturn(makeUser("rxserver", PSUserProviderType.INTERNAL, ""));
    // Real getUsers() strips built-in system accounts; rxserver resolves via SYSTEM_USERS.
    when(users.getUsers()).thenReturn(userList("admin1"));
    when(accountSecurity.isSystemServiceUser("rxserver")).thenReturn(true);

    AuthReadinessAdaptor adaptor = policyAdaptor(users, mfa, accountSecurity, session);
    AdminUserPolicyRequest req =
        new AdminUserPolicyRequest("NON_INTERACTIVE_SERVICE", null);

    IllegalArgumentException self =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.updateAdminUserPolicy("admin1", req));
    assertTrue(self.getMessage().contains("own account"));

    IllegalStateException system =
        assertThrows(
            IllegalStateException.class, () -> adaptor.updateAdminUserPolicy("rxserver", req));
    assertTrue(system.getMessage().contains("NON_INTERACTIVE_SERVICE"));

    // Neither guardrail reaches step-up or persistence.
    verify(mfa, never())
        .requireStepUpIfEnrolled(
            org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.any());
    verify(accountSecurity, never())
        .updateAccountPolicy(
            org.mockito.ArgumentMatchers.anyString(),
            org.mockito.ArgumentMatchers.anyString(),
            org.mockito.ArgumentMatchers.any());
  }

  @Test
  void adminUserPolicyRejectsWildcardNamesAndResolvesCanonicalCase() throws Exception {
    IPSUserService users = mock(IPSUserService.class);
    IPSMfaService mfa = mock(IPSMfaService.class);
    IPSAccountSecurityService accountSecurity = mock(IPSAccountSecurityService.class);
    HttpSession session = mock(HttpSession.class);
    // Real find() echoes the input name even when its wildcard lookup matches alice.
    when(users.find("ali%"))
        .thenReturn(makeUser("ali%", PSUserProviderType.INTERNAL, "alice@example.com"));
    when(users.find("ALICE"))
        .thenReturn(makeUser("ALICE", PSUserProviderType.INTERNAL, "alice@example.com"));
    when(users.find("alice"))
        .thenReturn(makeUser("alice", PSUserProviderType.INTERNAL, "alice@example.com"));
    when(users.getUsers()).thenReturn(userList("alice"));
    when(accountSecurity.getAccountPolicy("alice"))
        .thenReturn(policyView("alice", "INTERACTIVE_MFA_REQUIRED", null, false));

    AuthReadinessAdaptor adaptor = policyAdaptor(users, mfa, accountSecurity, session);
    AdminUserPolicyRequest req =
        new AdminUserPolicyRequest("SSO_EXTERNAL_MFA", "pilot-2026");

    IllegalArgumentException wildcard =
        assertThrows(IllegalArgumentException.class, () -> adaptor.getAdminUserPolicy("ali%"));
    assertTrue(wildcard.getMessage().contains("not found"));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateAdminUserPolicy("ali%", req));
    verify(accountSecurity, never()).getAccountPolicy(org.mockito.ArgumentMatchers.anyString());
    verify(accountSecurity, never())
        .updateAccountPolicy(
            org.mockito.ArgumentMatchers.anyString(),
            org.mockito.ArgumentMatchers.anyString(),
            org.mockito.ArgumentMatchers.any());

    // Case-variant input resolves to the canonical account name before delegation.
    AdminUserPolicyResponse resp = adaptor.getAdminUserPolicy("ALICE");
    assertEquals("alice", resp.getUserName());
    verify(accountSecurity).getAccountPolicy("alice");
}
}
