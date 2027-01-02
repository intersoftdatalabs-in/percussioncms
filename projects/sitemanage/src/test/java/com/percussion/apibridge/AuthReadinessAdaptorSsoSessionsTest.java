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

import com.intsof.percussioncms.auditlog.AuditModule;
import com.intsof.percussioncms.auditlog.AuditRecord;
import com.intsof.percussioncms.auditlog.DefaultAuditLogService;
import com.intsof.percussioncms.auditlog.spi.ConcurrentMemoryAuditLogRepository;
import com.percussion.rest.auth.AdminSsoSessionSummary;
import com.percussion.rest.auth.MfaActionResult;
import com.percussion.services.auth.IPSAuthSecurityDao;
import com.percussion.services.auth.account.IPSAccountSecurityService;
import com.percussion.services.auth.mail.IPSAuthMailService;
import com.percussion.services.auth.mfa.IPSMfaService;
import com.percussion.services.auth.mfa.PSStepUpRequiredException;
import com.percussion.services.auth.readiness.IPSAuthReadinessService;
import com.percussion.services.auth.recovery.IPSAccountRecoveryService;
import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.services.auth.sso.impl.PSInMemorySsoStateStore;
import com.percussion.user.data.PSUser;
import com.percussion.user.data.PSUserProviderType;
import com.percussion.user.service.IPSUserService;
import jakarta.servlet.http.HttpSession;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Admin active SSO session inspection and force sign-out (#9657, parent #8977): Admin RBAC,
 * metadata-only listings (opaque hash prefix, never raw subject/session key), verified step-up
 * MFA, self/system-service guardrails, registration removal plus {@code SESSION_VERSION} bump,
 * and structured SSO audit attribution.
 */
@Tag("UnitTest")
class AuthReadinessAdaptorSsoSessionsTest {

  private IPSAuthSecurityDao dao;
  private IPSUserService users;
  private IPSMfaService mfa;
  private IPSAccountSecurityService accountSecurity;
  private HttpSession session;
  private IPSSsoStateStore store;

  @BeforeEach
  void setUp() {
    dao = mock(IPSAuthSecurityDao.class);
    users = mock(IPSUserService.class);
    mfa = mock(IPSMfaService.class);
    accountSecurity = mock(IPSAccountSecurityService.class);
    session = mock(HttpSession.class);
    store = new PSInMemorySsoStateStore();
  }

  @AfterEach
  void resetAuditHolder() {
    DefaultAuditLogService.Holder.resetToDefault();
  }

  private static PSUser user(String name) {
    PSUser user = new PSUser();
    user.setName(name);
    user.setProviderType(PSUserProviderType.INTERNAL);
    user.setEmail(name + "@example.com");
    return user;
  }

  private AuthReadinessAdaptor adaptor(List<String> roles, String currentUser) {
    AuthReadinessAdaptor adaptor =
        new AuthReadinessAdaptor(
            mock(IPSAuthReadinessService.class),
            mock(IPSAuthMailService.class),
            dao,
            users,
            mock(IPSAccountRecoveryService.class),
            mfa,
            accountSecurity,
            () -> roles,
            () -> currentUser,
            () -> session,
            () -> "10.0.0.1");
    adaptor.setSsoStateStoreForTest(store);
    return adaptor;
  }

  private ConcurrentMemoryAuditLogRepository captureAudit() {
    ConcurrentMemoryAuditLogRepository repo = new ConcurrentMemoryAuditLogRepository();
    DefaultAuditLogService.Holder.set(DefaultAuditLogService.create(repo));
    return repo;
  }

  private void seedSessions() {
    long now = System.currentTimeMillis();
    long expiry = now + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;
    store.recordSessionRegistration(
        "reg-alice-oidc", IPSSsoStateStore.SessionProtocol.OIDC, "corp", "sub-alice", "sid-1",
        "alice", now, expiry);
    store.recordSessionRegistration(
        "reg-alice-saml", IPSSsoStateStore.SessionProtocol.SAML, "corp", "alice@idp", "sess-9",
        "alice", now + 1_000L, expiry);
    store.recordSessionRegistration(
        "reg-bob", IPSSsoStateStore.SessionProtocol.OIDC, "corp", "sub-bob", "sid-9", "bob", now,
        expiry);
  }

  @Test
  void rejectsNonAdminBeforeTouchingServices() {
    AuthReadinessAdaptor editor = adaptor(List.of("Editor"), "editor1");

    assertThrows(SecurityException.class, () -> editor.getAdminUserSsoSessions("alice"));
    assertThrows(SecurityException.class, () -> editor.revokeAllAdminUserSsoSessions("alice"));
    assertThrows(
        SecurityException.class,
        () -> editor.revokeAdminUserSsoSession("alice", "abcdef012345"));
    verifyNoInteractions(dao, users, mfa);
  }

  @Test
  void listsTargetUserSessionsMetadataOnlySorted() throws Exception {
    seedSessions();
    when(users.find("alice")).thenReturn(user("alice"));

    AuthReadinessAdaptor admin = adaptor(List.of("Admin"), "admin1");
    List<AdminSsoSessionSummary> out = admin.getAdminUserSsoSessions("alice");

    assertEquals(2, out.size());
    assertEquals("OIDC", out.get(0).getProtocol());
    assertEquals("corp", out.get(0).getProviderId());
    assertTrue(out.get(0).getCreatedAtEpochMs() > 0);
    assertTrue(out.get(0).getExpiresAtEpochMs() > out.get(0).getCreatedAtEpochMs());
    // Opaque prefix only: exactly the first 12 hex chars of the registration-id hash — never
    // the full hash, and no raw subject/session key exists on the wire type at all.
    assertEquals(
        IPSSsoStateStore.sha256Hex("reg-alice-oidc").substring(0, 12),
        out.get(0).getRegistrationIdHashPrefix());
    assertEquals("SAML", out.get(1).getProtocol());
    assertEquals(
        IPSSsoStateStore.sha256Hex("reg-alice-saml").substring(0, 12),
        out.get(1).getRegistrationIdHashPrefix());
    for (AdminSsoSessionSummary row : out) {
      assertFalse(row.getRegistrationIdHashPrefix().contains("sub-alice"));
      assertFalse(row.getRegistrationIdHashPrefix().contains("sid-1"));
      assertFalse(row.getProviderId().contains("alice@idp"));
    }

    when(users.find("ghost")).thenReturn(null);
    IllegalArgumentException missing =
        assertThrows(
            IllegalArgumentException.class, () -> admin.getAdminUserSsoSessions("ghost"));
    assertTrue(missing.getMessage().contains("not found"));
  }

  @Test
  void listingDegradesToEmptyWhenStoreUnavailable() throws Exception {
    when(users.find("alice")).thenReturn(user("alice"));
    AuthReadinessAdaptor admin =
        new AuthReadinessAdaptor(
            mock(IPSAuthReadinessService.class),
            mock(IPSAuthMailService.class),
            dao,
            users,
            mock(IPSAccountRecoveryService.class),
            mfa,
            accountSecurity,
            () -> List.of("Admin"),
            () -> "admin1",
            () -> session,
            () -> "10.0.0.1");

    assertEquals(List.of(), admin.getAdminUserSsoSessions("alice"));
  }

  @Test
  void forceSignOutRequiresVerifiedStepUpAndGuardrailsBeforeAnyMutation() throws Exception {
    seedSessions();
    when(users.find("alice")).thenReturn(user("alice"));
    when(users.find("admin1")).thenReturn(user("admin1"));
    when(users.find("svc-batch")).thenReturn(user("svc-batch"));
    when(accountSecurity.isSystemServiceUser("svc-batch")).thenReturn(true);

    AuthReadinessAdaptor admin = adaptor(List.of("Admin"), "admin1");

    // Step-up missing: nothing removed, no version bump.
    doThrow(new PSStepUpRequiredException("Step-up required"))
        .when(mfa)
        .requireStepUp("admin1", session);
    assertThrows(
        PSStepUpRequiredException.class, () -> admin.revokeAllAdminUserSsoSessions("alice"));
    assertEquals(2, store.findSessionRegistrationsByUser("alice", System.currentTimeMillis()).size());
    verify(dao, never()).incrementSessionVersion(org.mockito.ArgumentMatchers.anyString());

    // Unenrolled administrator: blocked with a conflict until an MFA factor is enrolled.
    doThrow(new IllegalStateException("Enroll an MFA factor before making this security change."))
        .when(mfa)
        .requireStepUp("admin1", session);
    assertThrows(
        IllegalStateException.class, () -> admin.revokeAllAdminUserSsoSessions("alice"));

    // Step-up satisfied: self-target and system-service targets are refused before mutation.
    org.mockito.Mockito.doNothing().when(mfa).requireStepUp("admin1", session);
    IllegalArgumentException self = assertThrows(
        IllegalArgumentException.class, () -> admin.revokeAllAdminUserSsoSessions("admin1"));
    assertTrue(self.getMessage().contains("own account"));
    IllegalArgumentException system = assertThrows(
        IllegalArgumentException.class, () -> admin.revokeAllAdminUserSsoSessions("svc-batch"));
    assertTrue(system.getMessage().contains("System service accounts"));
    assertEquals(2, store.findSessionRegistrationsByUser("alice", System.currentTimeMillis()).size());
    verify(dao, never()).incrementSessionVersion(org.mockito.ArgumentMatchers.anyString());
    verify(dao, never())
        .cancelPendingLoginTxForUser(org.mockito.ArgumentMatchers.anyString());
  }

  @Test
  void forceSignOutFailsWithConflictWhenStoreUnavailable() throws Exception {
    when(users.find("alice")).thenReturn(user("alice"));
    AuthReadinessAdaptor admin =
        new AuthReadinessAdaptor(
            mock(IPSAuthReadinessService.class),
            mock(IPSAuthMailService.class),
            dao,
            users,
            mock(IPSAccountRecoveryService.class),
            mfa,
            accountSecurity,
            () -> List.of("Admin"),
            () -> "admin1",
            () -> session,
            () -> "10.0.0.1");

    assertThrows(IllegalStateException.class, () -> admin.revokeAllAdminUserSsoSessions("alice"));
    verifyNoInteractions(mfa, dao);
  }

  @Test
  void forceSignOutClearsRegistrationsBumpsVersionAndAudits() throws Exception {
    seedSessions();
    when(users.find("alice")).thenReturn(user("alice"));
    AuthReadinessAdaptor admin = adaptor(List.of("Admin"), "admin1");
    org.mockito.Mockito.doNothing().when(mfa).requireStepUp("admin1", session);

    ConcurrentMemoryAuditLogRepository audit = captureAudit();
    audit.clear();
    MfaActionResult result = admin.revokeAllAdminUserSsoSessions("alice");

    assertTrue(result.isSuccess());
    assertTrue(result.getMessage().contains("2 active SSO sessions"));
    assertTrue(result.getMessage().contains("alice"));
    // Shared registrations cleared for alice only; bob's row survives.
    assertTrue(store.findSessionRegistrationsByUser("alice", System.currentTimeMillis()).isEmpty());
    assertEquals(1, store.findSessionRegistrationsByUser("bob", System.currentTimeMillis()).size());
    // Every remaining session (including non-SSO ones, on every node) ends via the bump.
    verify(dao).incrementSessionVersion("alice");
    // Pending MFA/passkey challenges for the target are cancelled in the shared login-tx table
    // so a challenge already in progress on another node cannot complete after force sign-out.
    verify(dao).cancelPendingLoginTxForUser("alice");

    // Structured SSO audit: acting administrator, target user, counts only — SSO-2012.
    List<AuditRecord> records =
        audit.findAll().stream().filter(r -> "SSO-2012".equals(r.code().qualifiedCode())).toList();
    assertEquals(1, records.size());
    AuditRecord record = records.get(0);
    assertEquals(AuditModule.SSO, record.code().module());
    assertEquals("admin1", record.actor().orElseThrow());
    assertEquals("alice", record.target().orElseThrow());
    String detail = record.attributes().get("detail");
    assertTrue(detail.contains("registrationsRemoved=2"));
    assertTrue(detail.contains("localSessionsTerminated="));
    assertTrue(detail.contains("pendingLoginTxCancelled=0"));
    assertFalse(detail.contains("sub-alice"));
    assertFalse(detail.contains("sid-1"));
  }

  @Test
  void singleSessionRevokeRequiresStepUpAndGuardrailsBeforeAnyMutation() throws Exception {
    seedSessions();
    when(users.find("alice")).thenReturn(user("alice"));
    when(users.find("admin1")).thenReturn(user("admin1"));
    when(users.find("svc-batch")).thenReturn(user("svc-batch"));
    when(accountSecurity.isSystemServiceUser("svc-batch")).thenReturn(true);
    String handle = IPSSsoStateStore.sha256Hex("reg-alice-oidc").substring(0, 12);

    AuthReadinessAdaptor admin = adaptor(List.of("Admin"), "admin1");

    // Step-up missing (enrolled administrator): nothing removed, no version bump.
    doThrow(new PSStepUpRequiredException("Step-up required"))
        .when(mfa)
        .requireStepUpIfEnrolled("admin1", session);
    assertThrows(
        PSStepUpRequiredException.class, () -> admin.revokeAdminUserSsoSession("alice", handle));
    assertEquals(2, store.findSessionRegistrationsByUser("alice", System.currentTimeMillis()).size());
    verify(dao, never()).incrementSessionVersion(org.mockito.ArgumentMatchers.anyString());

    // Unenrolled administrator passes the step-up check; self-target and system-service targets
    // are refused before mutation.
    org.mockito.Mockito.doNothing().when(mfa).requireStepUpIfEnrolled("admin1", session);
    IllegalArgumentException self =
        assertThrows(
            IllegalArgumentException.class,
            () -> admin.revokeAdminUserSsoSession("admin1", handle));
    assertTrue(self.getMessage().contains("own account"));
    IllegalArgumentException system =
        assertThrows(
            IllegalArgumentException.class,
            () -> admin.revokeAdminUserSsoSession("svc-batch", handle));
    assertTrue(system.getMessage().contains("System service accounts"));
    IllegalArgumentException invalid =
        assertThrows(
            IllegalArgumentException.class,
            () -> admin.revokeAdminUserSsoSession("alice", "not-hex!"));
    assertTrue(invalid.getMessage().contains("Valid session handle"));
    assertEquals(2, store.findSessionRegistrationsByUser("alice", System.currentTimeMillis()).size());
    verify(dao, never()).incrementSessionVersion(org.mockito.ArgumentMatchers.anyString());
    verify(dao, never())
        .cancelPendingLoginTxForUser(org.mockito.ArgumentMatchers.anyString());
  }

  @Test
  void singleSessionRevokeRejectsUnknownOrForeignHandleAndStoreOutage() throws Exception {
    seedSessions();
    when(users.find("alice")).thenReturn(user("alice"));
    AuthReadinessAdaptor admin = adaptor(List.of("Admin"), "admin1");
    org.mockito.Mockito.doNothing().when(mfa).requireStepUpIfEnrolled("admin1", session);

    // Another user's handle under alice: NOT_FOUND (IllegalArgumentException -> HTTP 404) and
    // nothing removed.
    String bobHandle = IPSSsoStateStore.sha256Hex("reg-bob").substring(0, 12);
    IllegalArgumentException missing =
        assertThrows(
            IllegalArgumentException.class,
            () -> admin.revokeAdminUserSsoSession("alice", bobHandle));
    assertTrue(missing.getMessage().contains("not found"));
    assertEquals(1, store.findSessionRegistrationsByUser("bob", System.currentTimeMillis()).size());
    assertEquals(2, store.findSessionRegistrationsByUser("alice", System.currentTimeMillis()).size());

    // Store unavailable: conflict before any mutation.
    AuthReadinessAdaptor noStore =
        new AuthReadinessAdaptor(
            mock(IPSAuthReadinessService.class),
            mock(IPSAuthMailService.class),
            dao,
            users,
            mock(IPSAccountRecoveryService.class),
            mfa,
            accountSecurity,
            () -> List.of("Admin"),
            () -> "admin1",
            () -> session,
            () -> "10.0.0.1");
    assertThrows(
        IllegalStateException.class,
        () ->
            noStore.revokeAdminUserSsoSession(
                "alice", IPSSsoStateStore.sha256Hex("reg-alice-oidc").substring(0, 12)));
    verify(dao, never()).incrementSessionVersion(org.mockito.ArgumentMatchers.anyString());
  }

  @Test
  void singleSessionRevokeRemovesOnlySelectedSessionAndAudits() throws Exception {
    seedSessions();
    when(users.find("alice")).thenReturn(user("alice"));
    AuthReadinessAdaptor admin = adaptor(List.of("Admin"), "admin1");
    org.mockito.Mockito.doNothing().when(mfa).requireStepUpIfEnrolled("admin1", session);
    String handle = IPSSsoStateStore.sha256Hex("reg-alice-oidc").substring(0, 12);

    ConcurrentMemoryAuditLogRepository audit = captureAudit();
    audit.clear();
    MfaActionResult result = admin.revokeAdminUserSsoSession("alice", handle);

    assertTrue(result.isSuccess());
    assertTrue(result.getMessage().contains("alice"));
    // Only the selected row is removed: alice's sibling SAML session and bob's session survive,
    // and no SESSION_VERSION bump or pending-login cancellation is performed.
    var remaining = store.findSessionRegistrationsByUser("alice", System.currentTimeMillis());
    assertEquals(1, remaining.size());
    assertEquals("SAML", remaining.get(0).protocol().name());
    assertEquals(1, store.findSessionRegistrationsByUser("bob", System.currentTimeMillis()).size());
    verify(dao, never()).incrementSessionVersion(org.mockito.ArgumentMatchers.anyString());
    verify(dao, never())
        .cancelPendingLoginTxForUser(org.mockito.ArgumentMatchers.anyString());

    // Structured SSO audit: acting administrator, target user, counts only, singleSession marker.
    List<AuditRecord> records =
        audit.findAll().stream().filter(r -> "SSO-2012".equals(r.code().qualifiedCode())).toList();
    assertEquals(1, records.size());
    AuditRecord record = records.get(0);
    assertEquals(AuditModule.SSO, record.code().module());
    assertEquals("admin1", record.actor().orElseThrow());
    assertEquals("alice", record.target().orElseThrow());
    String detail = record.attributes().get("detail");
    assertTrue(detail.contains("singleSession=true"));
    assertTrue(detail.contains("registrationsRemoved=1"));
    assertFalse(detail.contains("sub-alice"));
    assertFalse(detail.contains("sid-1"));
    assertFalse(detail.contains(handle));
  }

  @Test
  void singleSessionRevokeMapsAmbiguousHandleToConflict() throws Exception {
    long now = System.currentTimeMillis();
    long expiry = now + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;
    String firstId = "reg-amb-a";
    char shared = IPSSsoStateStore.sha256Hex(firstId).charAt(0);
    String secondId = null;
    for (int i = 0; i < 10_000 && secondId == null; i++) {
      String candidate = "reg-amb-b-" + i;
      if (IPSSsoStateStore.sha256Hex(candidate).charAt(0) == shared) {
        secondId = candidate;
      }
    }
    store.recordSessionRegistration(
        firstId, IPSSsoStateStore.SessionProtocol.OIDC, "corp", "sub-1", "sid-1", "alice", now,
        expiry);
    store.recordSessionRegistration(
        secondId, IPSSsoStateStore.SessionProtocol.OIDC, "corp", "sub-1", "sid-2", "alice",
        now + 1L, expiry);
    when(users.find("alice")).thenReturn(user("alice"));
    AuthReadinessAdaptor admin = adaptor(List.of("Admin"), "admin1");
    org.mockito.Mockito.doNothing().when(mfa).requireStepUpIfEnrolled("admin1", session);

    IllegalStateException failure =
        assertThrows(
            IllegalStateException.class,
            () -> admin.revokeAdminUserSsoSession("alice", String.valueOf(shared)));
    assertTrue(failure.getMessage().contains("multiple sessions"));
    assertEquals(2, store.findSessionRegistrationsByUser("alice", now + 2_000L).size());
  }

  @Test
  void forceSignOutSurfacesPendingLoginCancellationFailureInsteadOfSuccess() throws Exception {
    // #9751: when pending login-tx cancellation fails, force sign-out must not report success
    // (a challenge on another node could still complete). The remaining enforcement steps
    // (SESSION_VERSION bump) still run, and no SSO-2012 success audit is written.
    seedSessions();
    when(users.find("alice")).thenReturn(user("alice"));
    AuthReadinessAdaptor admin = adaptor(List.of("Admin"), "admin1");
    org.mockito.Mockito.doNothing().when(mfa).requireStepUp("admin1", session);
    when(dao.cancelPendingLoginTxForUser("alice"))
        .thenThrow(new RuntimeException("database unavailable"));

    ConcurrentMemoryAuditLogRepository audit = captureAudit();
    audit.clear();
    IllegalStateException failure =
        assertThrows(
            IllegalStateException.class, () -> admin.revokeAllAdminUserSsoSessions("alice"));

    assertTrue(failure.getMessage().contains("Failed to cancel pending login transactions"));
    assertTrue(failure.getMessage().contains("retry"));
    assertEquals("database unavailable", failure.getCause().getMessage());
    // Enforcement still ran: registrations removed and the version bump committed for alice.
    assertTrue(store.findSessionRegistrationsByUser("alice", System.currentTimeMillis()).isEmpty());
    verify(dao).cancelPendingLoginTxForUser("alice");
    verify(dao).incrementSessionVersion("alice");
    // No success audit for a sign-out that did not fully complete.
    assertTrue(
        audit.findAll().stream()
            .filter(r -> "SSO-2012".equals(r.code().qualifiedCode()))
            .toList()
            .isEmpty());
  }
}
