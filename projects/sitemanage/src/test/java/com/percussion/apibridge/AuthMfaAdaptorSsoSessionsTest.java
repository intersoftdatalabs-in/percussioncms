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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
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
import com.percussion.rest.auth.MfaActionResult;
import com.percussion.rest.auth.MySsoSessionListResponse;
import com.percussion.rest.auth.MySsoSessionSummary;
import com.percussion.services.auth.IPSAuthSecurityDao;
import com.percussion.services.auth.mfa.IPSMfaService;
import com.percussion.services.auth.mfa.PSPasskeySummary;
import com.percussion.services.auth.mfa.PSStepUpRequiredException;
import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.services.auth.sso.impl.PSInMemorySsoStateStore;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.data.PSUserProviderType;
import com.percussion.user.service.IPSUserService;
import jakarta.servlet.http.HttpSession;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;

/**
 * Self-service active SSO sessions and sign-out everywhere (#9909, parent #8977): own-account
 * metadata-only listing (case-insensitive user match, opaque hash prefix, no raw subject/session
 * key), step-up gate when MFA is enrolled, shared revocation sequence (registrations, pending
 * login-tx cancel, SESSION_VERSION bump), pending-tx failure propagation (#9751), and structured
 * SSO audit attribution.
 */
@Tag("UnitTest")
class AuthMfaAdaptorSsoSessionsTest {

  private IPSAuthSecurityDao dao;
  private IPSUserService users;
  private IPSMfaService mfa;
  private HttpSession session;
  private IPSSsoStateStore store;

  @BeforeEach
  void setUp() {
    dao = mock(IPSAuthSecurityDao.class);
    users = mock(IPSUserService.class);
    mfa = mock(IPSMfaService.class);
    session = new MockHttpSession();
    store = new PSInMemorySsoStateStore();
  }

  @AfterEach
  void resetAuditHolder() {
    DefaultAuditLogService.Holder.resetToDefault();
  }

  private static PSCurrentUser currentUser(String name) {
    PSCurrentUser user = new PSCurrentUser();
    user.setName(name);
    user.setProviderType(PSUserProviderType.INTERNAL);
    user.setRoles(List.of("Editor"));
    return user;
  }

  private AuthMfaAdaptor adaptor() {
    AuthMfaAdaptor adaptor =
        new AuthMfaAdaptor(users, mfa, () -> session, () -> "203.0.113.9");
    adaptor.setSsoStateStoreForTest(store);
    adaptor.setAuthSecurityDaoForTest(dao);
    return adaptor;
  }

  private AuthMfaAdaptor adaptorWithoutStore() {
    return new AuthMfaAdaptor(users, mfa, () -> session, () -> "203.0.113.9");
  }

  private ConcurrentMemoryAuditLogRepository captureAudit() {
    ConcurrentMemoryAuditLogRepository repo = new ConcurrentMemoryAuditLogRepository();
    DefaultAuditLogService.Holder.set(DefaultAuditLogService.create(repo));
    return repo;
  }

  @Test
  void rejectsUnauthenticatedBeforeTouchingServices() throws Exception {
    when(users.getCurrentUser()).thenReturn(null);
    AuthMfaAdaptor anonymous = adaptor();

    assertThrows(SecurityException.class, anonymous::listMySsoSessions);
    assertThrows(SecurityException.class, anonymous::revokeAllMySsoSessions);
    verifyNoInteractions(dao, mfa);
  }

  @Test
  void listsOwnSessionsMetadataOnlySortedAndPasskeyAvailability() throws Exception {
    long now = System.currentTimeMillis();
    long expiry = now + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;
    // IdP-supplied casing ("Alice") must still match the canonical account name ("alice").
    store.recordSessionRegistration(
        "reg-alice-oidc",
        IPSSsoStateStore.SessionProtocol.OIDC,
        "corp",
        "sub-alice",
        "sid-1",
        "Alice",
        now,
        expiry);
    store.recordSessionRegistration(
        "reg-alice-saml",
        IPSSsoStateStore.SessionProtocol.SAML,
        "corp",
        "alice@idp",
        "sess-9",
        "alice",
        now + 1_000L,
        expiry);
    store.recordSessionRegistration(
        "reg-bob",
        IPSSsoStateStore.SessionProtocol.OIDC,
        "corp",
        "sub-bob",
        "sid-9",
        "bob",
        now,
        expiry);
    when(users.getCurrentUser()).thenReturn(currentUser("alice"));
    when(mfa.listProfilePasskeys("alice"))
        .thenReturn(
            List.of(
                new PSPasskeySummary(
                    "pk-1", "Laptop", null, List.of(), false, false, null, null)));

    MySsoSessionListResponse out = adaptor().listMySsoSessions();

    assertEquals(2, out.getSessions().size());
    assertTrue(out.isPasskeyAvailable());
    MySsoSessionSummary first = out.getSessions().get(0);
    assertEquals("OIDC", first.getProtocol());
    assertEquals("corp", first.getProviderId());
    assertTrue(first.getCreatedAtEpochMs() > 0);
    assertTrue(first.getExpiresAtEpochMs() > first.getCreatedAtEpochMs());
    // Opaque prefix only: never the full hash, never raw subjects/session keys.
    assertEquals(
        IPSSsoStateStore.sha256Hex("reg-alice-oidc")
            .substring(0, IPSSsoStateStore.REGISTRATION_ID_HASH_PREFIX_LENGTH),
        first.getRegistrationIdHashPrefix());
    assertEquals("SAML", out.getSessions().get(1).getProtocol());
    for (MySsoSessionSummary row : out.getSessions()) {
      assertFalse(row.getRegistrationIdHashPrefix().contains("sub-alice"));
      assertFalse(row.getRegistrationIdHashPrefix().contains("sid-1"));
      assertFalse(row.getProviderId().contains("alice@idp"));
    }
  }

  @Test
  void listingDegradesToEmptyWhenStoreUnavailable() throws Exception {
    when(users.getCurrentUser()).thenReturn(currentUser("alice"));

    MySsoSessionListResponse out = adaptorWithoutStore().listMySsoSessions();

    assertTrue(out.getSessions().isEmpty());
    assertFalse(out.isPasskeyAvailable());
  }

  @Test
  void revokeAllRequiresStepUpWhenEnrolledBeforeAnyMutation() throws Exception {
    long now = System.currentTimeMillis();
    store.recordSessionRegistration(
        "reg-alice",
        IPSSsoStateStore.SessionProtocol.OIDC,
        "corp",
        "sub-alice",
        "sid-1",
        "alice",
        now,
        now + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS);
    when(users.getCurrentUser()).thenReturn(currentUser("alice"));
    doThrow(new PSStepUpRequiredException("Step-up required"))
        .when(mfa)
        .requireStepUpIfEnrolled("alice", session);

    assertThrows(PSStepUpRequiredException.class, adaptor()::revokeAllMySsoSessions);

    assertEquals(
        1, store.findSessionRegistrationsByUser("alice", System.currentTimeMillis()).size());
    verify(dao, never()).incrementSessionVersion(anyString());
    verify(dao, never()).cancelPendingLoginTxForUser(anyString());
  }

  @Test
  void revokeAllFailsWithConflictWhenStoreUnavailable() throws Exception {
    when(users.getCurrentUser()).thenReturn(currentUser("alice"));

    assertThrows(IllegalStateException.class, adaptorWithoutStore()::revokeAllMySsoSessions);
    verifyNoInteractions(dao);
  }

  @Test
  void revokeAllClearsRegistrationsBumpsVersionCancelsPendingAndAudits() throws Exception {
    long now = System.currentTimeMillis();
    long expiry = now + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;
    store.recordSessionRegistration(
        "reg-alice-oidc", IPSSsoStateStore.SessionProtocol.OIDC, "corp", "sub-alice", "sid-1",
        "Alice", now, expiry);
    store.recordSessionRegistration(
        "reg-alice-saml", IPSSsoStateStore.SessionProtocol.SAML, "corp", "alice@idp", "sess-9",
        "alice", now + 1_000L, expiry);
    store.recordSessionRegistration(
        "reg-bob", IPSSsoStateStore.SessionProtocol.OIDC, "corp", "sub-bob", "sid-9", "bob", now,
        expiry);
    when(users.getCurrentUser()).thenReturn(currentUser("alice"));
    when(dao.cancelPendingLoginTxForUser("alice")).thenReturn(1);

    ConcurrentMemoryAuditLogRepository audit = captureAudit();
    audit.clear();
    MfaActionResult result = adaptor().revokeAllMySsoSessions();

    assertTrue(result.isSuccess());
    assertTrue(result.getMessage().contains("2 active SSO sessions"));
    assertTrue(result.getMessage().contains("everywhere"));
    verify(mfa).requireStepUpIfEnrolled("alice", session);
    // Shared registrations cleared for the signed-in user only; bob's row survives.
    assertTrue(store.findSessionRegistrationsByUser("alice", System.currentTimeMillis()).isEmpty());
    assertEquals(1, store.findSessionRegistrationsByUser("bob", System.currentTimeMillis()).size());
    verify(dao).incrementSessionVersion("alice");
    verify(dao).cancelPendingLoginTxForUser("alice");

    // Structured SSO audit: self-service actor == target, counts only — SSO-2012.
    List<AuditRecord> records =
        audit.findAll().stream().filter(r -> "SSO-2012".equals(r.code().qualifiedCode())).toList();
    assertEquals(1, records.size());
    AuditRecord record = records.get(0);
    assertEquals(AuditModule.SSO, record.code().module());
    assertEquals("alice", record.actor().orElseThrow());
    assertEquals("alice", record.target().orElseThrow());
    String detail = record.attributes().get("detail");
    assertTrue(detail.contains("selfService=true"));
    assertTrue(detail.contains("registrationsRemoved=2"));
    assertTrue(detail.contains("localSessionsTerminated="));
    assertTrue(detail.contains("pendingLoginTxCancelled=1"));
    assertFalse(detail.contains("sub-alice"));
    assertFalse(detail.contains("sid-1"));
  }

  @Test
  void revokeAllWithNoActiveSessionsStillSignsOutEverywhere() throws Exception {
    when(users.getCurrentUser()).thenReturn(currentUser("alice"));
    ConcurrentMemoryAuditLogRepository audit = captureAudit();
    audit.clear();

    MfaActionResult result = adaptor().revokeAllMySsoSessions();

    assertTrue(result.isSuccess());
    assertEquals("Signed out everywhere.", result.getMessage());
    verify(dao).incrementSessionVersion("alice");
    verify(dao).cancelPendingLoginTxForUser("alice");
    List<AuditRecord> records =
        audit.findAll().stream().filter(r -> "SSO-2012".equals(r.code().qualifiedCode())).toList();
    assertEquals(1, records.size());
    assertTrue(records.get(0).attributes().get("detail").contains("registrationsRemoved=0"));
  }

  @Test
  void revokeAllSurfacesPendingLoginCancellationFailureInsteadOfSuccess() throws Exception {
    // #9751: when pending login-tx cancellation fails, sign-out everywhere must not report
    // success (a challenge on another node could still complete). The remaining enforcement
    // steps (SESSION_VERSION bump) still run, and no SSO-2012 success audit is written.
    long now = System.currentTimeMillis();
    store.recordSessionRegistration(
        "reg-alice",
        IPSSsoStateStore.SessionProtocol.OIDC,
        "corp",
        "sub-alice",
        "sid-1",
        "alice",
        now,
        now + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS);
    when(users.getCurrentUser()).thenReturn(currentUser("alice"));
    when(dao.cancelPendingLoginTxForUser("alice"))
        .thenThrow(new RuntimeException("database unavailable"));

    ConcurrentMemoryAuditLogRepository audit = captureAudit();
    audit.clear();
    IllegalStateException failure =
        assertThrows(IllegalStateException.class, adaptor()::revokeAllMySsoSessions);

    assertTrue(failure.getMessage().contains("Failed to cancel pending login transactions"));
    assertTrue(failure.getMessage().contains("retry"));
    assertEquals("database unavailable", failure.getCause().getMessage());
    assertTrue(store.findSessionRegistrationsByUser("alice", System.currentTimeMillis()).isEmpty());
    verify(dao).cancelPendingLoginTxForUser("alice");
    verify(dao).incrementSessionVersion("alice");
    assertTrue(
        audit.findAll().stream()
            .filter(r -> "SSO-2012".equals(r.code().qualifiedCode()))
            .toList()
            .isEmpty());
  }
}
