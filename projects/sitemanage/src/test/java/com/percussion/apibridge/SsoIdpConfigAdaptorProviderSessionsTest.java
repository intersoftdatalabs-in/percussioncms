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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.intsof.percussioncms.auditlog.AuditModule;
import com.intsof.percussioncms.auditlog.AuditRecord;
import com.intsof.percussioncms.auditlog.DefaultAuditLogService;
import com.intsof.percussioncms.auditlog.spi.ConcurrentMemoryAuditLogRepository;
import com.percussion.rest.sso.SsoIdpActiveSessions;
import com.percussion.rest.sso.SsoIdpConfig;
import com.percussion.rest.sso.SsoIdpSessionRevocationResult;
import com.percussion.rest.sso.SsoLoginPolicy;
import com.percussion.rest.sso.SsoProviderType;
import com.percussion.services.auth.IPSAuthSecurityDao;
import com.percussion.services.auth.mfa.IPSMfaService;
import com.percussion.services.auth.mfa.PSStepUpRequiredException;
import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.services.auth.sso.impl.PSInMemorySsoStateStore;
import jakarta.servlet.http.HttpSession;
import jakarta.ws.rs.WebApplicationException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.Base64;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockHttpSession;

/**
 * Provider-scoped active SSO session inspection and emergency kill switch (#9911, parent #8977):
 * Admin-only metadata listing and revocation that touches only the target provider's
 * registrations, bumps {@code SESSION_VERSION} for affected accounts, blocks in-flight sign-ins
 * with a provider-wide tombstone, follows the #9657/#9751 failure semantics, and emits a
 * counts-only {@code SSO-2014} audit event.
 */
@Tag("UnitTest")
class SsoIdpConfigAdaptorProviderSessionsTest {

  private static final IPSSsoStateStore.SessionProtocol OIDC =
      IPSSsoStateStore.SessionProtocol.OIDC;
  private static final IPSSsoStateStore.SessionProtocol SAML =
      IPSSsoStateStore.SessionProtocol.SAML;

  private static final SsoIdpConfigAdaptor.SecretCipher FAKE_CIPHER =
      new SsoIdpConfigAdaptor.SecretCipher() {
        @Override
        public String encrypt(String plaintext) {
          return "ENCFAKE:"
              + Base64.getEncoder().encodeToString(plaintext.getBytes(StandardCharsets.UTF_8));
        }

        @Override
        public String decrypt(String ciphertext) {
          if (ciphertext == null || !ciphertext.startsWith("ENCFAKE:")) {
            return null;
          }
          return new String(
              Base64.getDecoder().decode(ciphertext.substring("ENCFAKE:".length())),
              StandardCharsets.UTF_8);
        }
      };

  @TempDir Path tempDir;

  private ConcurrentMemoryAuditLogRepository auditRepo;
  private AtomicReference<Path> registryFile;
  private SsoIdpConfigAdaptor adaptor;
  private IPSSsoStateStore store;
  private IPSAuthSecurityDao securityDao;

  @BeforeEach
  void setUp() {
    auditRepo = new ConcurrentMemoryAuditLogRepository();
    DefaultAuditLogService.Holder.set(DefaultAuditLogService.create(auditRepo));
    registryFile = new AtomicReference<>(tempDir.resolve("idp-configs.json"));
    adaptor = new SsoIdpConfigAdaptor(registryFile::get, () -> true, FAKE_CIPHER);
    store = new PSInMemorySsoStateStore();
    securityDao = mock(IPSAuthSecurityDao.class);
    when(securityDao.cancelPendingLoginTxForUser(anyString())).thenReturn(1);
    when(securityDao.incrementSessionVersion(anyString())).thenReturn(1L);
    adaptor.setSsoStateStoreForTest(store);
    adaptor.setAuthSecurityDaoForTest(securityDao);
  }

  @AfterEach
  void tearDown() {
    DefaultAuditLogService.Holder.resetToDefault();
  }

  private static SsoIdpConfig oidcBody() {
    SsoIdpConfig body = new SsoIdpConfig();
    body.setType(SsoProviderType.OIDC);
    body.setIssuer("https://idp.example.com");
    body.setClientId("percussion-cms");
    body.setClientSecret("plain-secret-value-9911");
    body.setEnabled(true);
    body.setPolicy(SsoLoginPolicy.HYBRID);
    return body;
  }

  private static SsoIdpConfig samlBody() {
    SsoIdpConfig body = new SsoIdpConfig();
    body.setType(SsoProviderType.SAML);
    body.setEntityId("https://idp.example.com/saml");
    body.setSsoServiceUrl("https://idp.example.com/saml/sso");
    body.setIdpCertificate("MIICertIdp");
    body.setEnabled(true);
    return body;
  }

  private void record(
      String regId,
      IPSSsoStateStore.SessionProtocol protocol,
      String providerId,
      String subject,
      String sessionKey,
      String userName,
      long createdAtMs,
      long expiryMs) {
    store.recordSessionRegistration(
        regId, protocol, providerId, subject, sessionKey, userName, createdAtMs, expiryMs);
  }

  private List<AuditRecord> recordsWithCode(String qualifiedCode) {
    return auditRepo.findAll().stream()
        .filter(r -> qualifiedCode.equals(r.code().qualifiedCode()))
        .toList();
  }

  private static String recordText(AuditRecord record) {
    return record.formattedLine()
        + " "
        + record.userMessage()
        + " "
        + record.logMessage()
        + " "
        + record.attributes();
  }

  @Test
  void activeSessionsListOnlyProviderLiveMetadata() {
    adaptor.saveConfig("okta", oidcBody());
    adaptor.saveConfig("adfs", samlBody());
    long now = System.currentTimeMillis();
    long expiry = now + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;
    record("reg-a", OIDC, "okta", "sub-a", "sid-a", "alice", now - 2_000L, expiry);
    record("reg-b", OIDC, "okta", "sub-b", "sid-b", "bob", now - 1_000L, expiry);
    record("reg-dead", OIDC, "okta", "sub-dead", "sid-dead", "dead", now - 5_000L, now - 1_000L);
    record("reg-adfs", SAML, "adfs", "dave@idp", "sess-dave", "dave", now - 1_000L, expiry);

    SsoIdpActiveSessions okta = adaptor.getActiveSessions("okta");

    assertNotNull(okta);
    assertEquals("okta", okta.getId());
    assertEquals(2, okta.getCount());
    assertEquals(2, okta.getSessions().size());
    assertEquals("alice", okta.getSessions().get(0).getUserName());
    assertEquals("OIDC", okta.getSessions().get(0).getProtocol());
    assertEquals(
        IPSSsoStateStore.sha256Hex("reg-a").substring(0, 12),
        okta.getSessions().get(0).getRegistrationIdHashPrefix());
    assertEquals("bob", okta.getSessions().get(1).getUserName());

    // The provider id resolves case-insensitively to the stored key and its registration rows.
    SsoIdpActiveSessions oktaUpper = adaptor.getActiveSessions("OKTA");
    assertNotNull(oktaUpper);
    assertEquals("okta", oktaUpper.getId());
    assertEquals(2, oktaUpper.getCount());

    // Other providers are independent and unknown/invalid ids are distinct errors.
    assertEquals(1, adaptor.getActiveSessions("adfs").getCount());
    assertNull(adaptor.getActiveSessions("ghost"));
    assertThrows(IllegalArgumentException.class, () -> adaptor.getActiveSessions("1bad"));
  }

  @Test
  void activeSessionsRequireAdminRole() {
    adaptor.saveConfig("okta", oidcBody());
    SsoIdpConfigAdaptor nonAdmin =
        new SsoIdpConfigAdaptor(registryFile::get, () -> false, FAKE_CIPHER);
    nonAdmin.setSsoStateStoreForTest(store);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> nonAdmin.getActiveSessions("okta"));
    assertEquals(403, ex.getResponse().getStatus());
    WebApplicationException revokeEx =
        assertThrows(
            WebApplicationException.class, () -> nonAdmin.revokeAllActiveSessions("okta"));
    assertEquals(403, revokeEx.getResponse().getStatus());
  }

  @Test
  void revokeAllActiveSessionsRevokesOnlyTargetProviderAndBumpsAffectedAccounts() {
    adaptor.saveConfig("okta", oidcBody());
    adaptor.saveConfig("adfs", samlBody());
    long now = System.currentTimeMillis();
    long expiry = now + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;
    record("reg-alice", OIDC, "okta", "sub-alice", "sid-a", "alice", now - 3_000L, expiry);
    record("reg-bob", OIDC, "okta", "sub-bob", "sid-b", "bob", now - 2_000L, expiry);
    record("reg-carol", OIDC, "okta", null, "sid-c", "carol", now - 1_000L, expiry);
    record("reg-dave", SAML, "adfs", "dave@idp", "sess-d", "dave", now - 1_000L, expiry);
    long before = System.currentTimeMillis();

    SsoIdpSessionRevocationResult result = adaptor.revokeAllActiveSessions("okta");

    assertTrue(result.isSuccess());
    assertEquals("okta", result.getId());
    assertEquals(3, result.getRegistrationsRemoved());
    assertEquals(3, result.getAffectedUsers());
    assertEquals(3, result.getPendingLoginTxCancelled());
    assertEquals(0, result.getLocalSessionsTerminated());
    assertTrue(result.getMessage().contains("3 active SSO sessions"));
    // Only the target provider's registrations were removed; the other provider is untouched.
    assertTrue(store.findSessionRegistrationsByProvider("okta", before).isEmpty());
    assertEquals(1, store.findSessionRegistrationsByProvider("adfs", before).size());
    // Every affected account is bumped and pending-login-cancelled; dave (other provider) is not.
    verify(securityDao).incrementSessionVersion("alice");
    verify(securityDao).incrementSessionVersion("bob");
    verify(securityDao).incrementSessionVersion("carol");
    verify(securityDao, never()).incrementSessionVersion("dave");
    verify(securityDao, times(3)).cancelPendingLoginTxForUser(anyString());
    verify(securityDao, never()).cancelPendingLoginTxForUser("dave");
    // Provider-wide wildcard tombstone blocks any pre-switch in-flight sign-in for okta only.
    long after = System.currentTimeMillis() + 1_000L;
    assertTrue(store.isSessionRevoked(OIDC, "okta", "sub-new", "sid-new", before, after));
    assertFalse(store.isSessionRevoked(OIDC, "okta", "sub-new", "sid-new", after + 1_000L, after + 2_000L));
    assertFalse(store.isSessionRevoked(SAML, "adfs", "sub-new", "sid-new", before, after));
    // Counts-only structured audit event (SSO-2014): no user or session material.
    List<AuditRecord> audit = recordsWithCode("SSO-2014");
    assertEquals(1, audit.size());
    assertEquals(AuditModule.SSO, audit.get(0).code().module());
    assertEquals("okta", audit.get(0).target().orElseThrow());
    String detail = audit.get(0).attributes().get("detail");
    assertTrue(detail.contains("registrationsRemoved=3"));
    assertTrue(detail.contains("affectedUsers=3"));
    assertTrue(detail.contains("pendingLoginTxCancelled=3"));
    String text = recordText(audit.get(0));
    assertFalse(text.contains("alice"));
    assertFalse(text.contains("bob"));
    assertFalse(text.contains("carol"));
    assertFalse(text.contains("sub-alice"));
    assertFalse(text.contains("sid-a"));
  }

  @Test
  void revokeAllActiveSessionsOnProviderWithNoSessionsStillBlocksInFlightSignIns() {
    adaptor.saveConfig("okta", oidcBody());
    long before = System.currentTimeMillis();

    SsoIdpSessionRevocationResult result = adaptor.revokeAllActiveSessions("okta");

    assertTrue(result.isSuccess());
    assertEquals(0, result.getRegistrationsRemoved());
    assertEquals(0, result.getAffectedUsers());
    verify(securityDao, never()).incrementSessionVersion(anyString());
    verify(securityDao, never()).cancelPendingLoginTxForUser(anyString());
    // No registration rows existed, yet an in-flight first sign-in for the compromised IdP is
    // still blocked by the provider-wide tombstone.
    long after = System.currentTimeMillis() + 1_000L;
    assertTrue(store.isSessionRevoked(OIDC, "okta", "sub-new", "sid-new", before, after));
    assertFalse(store.isSessionRevoked(OIDC, "other", "sub-new", "sid-new", before, after));
    assertEquals(1, recordsWithCode("SSO-2014").size());
  }

  @Test
  void revokeAllActiveSessionsIsStepUpGatedAndValidatesTarget() {
    adaptor.saveConfig("okta", oidcBody());
    IPSMfaService mfaService = mock(IPSMfaService.class);
    HttpSession session = new MockHttpSession();
    org.mockito.Mockito.doThrow(
            new PSStepUpRequiredException("Recent MFA verification is required"))
        .when(mfaService)
        .requireStepUpIfEnrolled(anyString(), org.mockito.ArgumentMatchers.eq(session));
    adaptor.setMfaService(mfaService);
    adaptor.setSessionSupplier(() -> session);

    assertThrows(PSStepUpRequiredException.class, () -> adaptor.revokeAllActiveSessions("okta"));
    // The step-up gate runs before any store/DAO work.
    assertTrue(recordsWithCode("SSO-2014").isEmpty());

    // A fresh adaptor without MFA gate for the remaining validation cases.
    SsoIdpConfigAdaptor plain =
        new SsoIdpConfigAdaptor(registryFile::get, () -> true, FAKE_CIPHER);
    plain.setSsoStateStoreForTest(store);
    plain.setAuthSecurityDaoForTest(securityDao);
    WebApplicationException notFound =
        assertThrows(WebApplicationException.class, () -> plain.revokeAllActiveSessions("ghost"));
    assertEquals(404, notFound.getResponse().getStatus());
    assertThrows(IllegalArgumentException.class, () -> plain.revokeAllActiveSessions("1bad"));

    SsoIdpConfigAdaptor noStore =
        new SsoIdpConfigAdaptor(registryFile::get, () -> true, FAKE_CIPHER);
    IllegalStateException storeMissing =
        assertThrows(IllegalStateException.class, () -> noStore.revokeAllActiveSessions("okta"));
    assertTrue(storeMissing.getMessage().contains("SSO session store is unavailable"));

    SsoIdpConfigAdaptor noDao =
        new SsoIdpConfigAdaptor(registryFile::get, () -> true, FAKE_CIPHER);
    noDao.setSsoStateStoreForTest(store);
    // Force the lazy service-locator fallback to fail deterministically by clearing the field;
    // an isolated unit JVM has no Spring context so the locator is unavailable.
    IllegalStateException daoMissing =
        assertThrows(IllegalStateException.class, () -> noDao.revokeAllActiveSessions("okta"));
    assertTrue(daoMissing.getMessage().contains("Authentication security store is unavailable"));
  }

  @Test
  void pendingCancelFailureKeepsRegistrationsIntactAndRetryCompletesKill() {
    adaptor.saveConfig("okta", oidcBody());
    long now = System.currentTimeMillis();
    long expiry = now + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;
    record("reg-alice", OIDC, "okta", "sub-alice", "sid-a", "alice", now - 2_000L, expiry);
    record("reg-bob", OIDC, "okta", "sub-bob", "sid-b", "bob", now - 1_000L, expiry);
    when(securityDao.cancelPendingLoginTxForUser("alice"))
        .thenThrow(new RuntimeException("pending-cancel outage"))
        .thenReturn(1);

    IllegalStateException ex =
        assertThrows(
            IllegalStateException.class, () -> adaptor.revokeAllActiveSessions("okta"));

    assertTrue(ex.getMessage().contains("retry"));
    // The remaining enforcement steps still ran for every affected account (no account left
    // signed in), but enforcement runs BEFORE deletion now (#9944): both claimed registrations
    // stay intact so the retry below re-finds and re-attempts them.
    verify(securityDao).incrementSessionVersion("alice");
    verify(securityDao).incrementSessionVersion("bob");
    assertEquals(2, store.findSessionRegistrationsByProvider("okta", now).size());
    // No success audit event is emitted on the failed path.
    assertTrue(recordsWithCode("SSO-2014").isEmpty());

    // Retry (cancel now succeeds) completes the kill: registrations removed, one success audit.
    SsoIdpSessionRevocationResult retry = adaptor.revokeAllActiveSessions("okta");
    assertTrue(retry.isSuccess());
    assertEquals(2, retry.getRegistrationsRemoved());
    assertTrue(store.findSessionRegistrationsByProvider("okta", now).isEmpty());
    assertEquals(1, recordsWithCode("SSO-2014").size());
  }

  @Test
  void incrementSessionVersionFailureKeepsRegistrationsAndRetryCompletesKill() {
    adaptor.saveConfig("okta", oidcBody());
    long now = System.currentTimeMillis();
    long expiry = now + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;
    record("reg-alice", OIDC, "okta", "sub-alice", "sid-a", "alice", now - 2_000L, expiry);
    record("reg-bob", OIDC, "okta", "sub-bob", "sid-b", "bob", now - 1_000L, expiry);
    when(securityDao.incrementSessionVersion("alice"))
        .thenThrow(new RuntimeException("session-version outage"))
        .thenReturn(1L);

    IllegalStateException ex =
        assertThrows(
            IllegalStateException.class, () -> adaptor.revokeAllActiveSessions("okta"));

    assertTrue(ex.getMessage().contains("retry"));
    // Bob (after alice in the pass) was still enforced despite alice's bump failure, and BOTH
    // claimed registrations remain — the pre-#9944 code deleted them first, so this retry would
    // have reported success over bob's surviving session.
    verify(securityDao).incrementSessionVersion("bob");
    assertEquals(2, store.findSessionRegistrationsByProvider("okta", now).size());
    assertTrue(recordsWithCode("SSO-2014").isEmpty());

    SsoIdpSessionRevocationResult retry = adaptor.revokeAllActiveSessions("okta");
    assertTrue(retry.isSuccess());
    assertEquals(2, retry.getRegistrationsRemoved());
    assertEquals(2, retry.getAffectedUsers());
    // Alice's bump is re-attempted on the retry (twice total); bob is bumped again too.
    verify(securityDao, times(2)).incrementSessionVersion("alice");
    assertTrue(store.findSessionRegistrationsByProvider("okta", now).isEmpty());
    assertEquals(1, recordsWithCode("SSO-2014").size());
  }

  @Test
  void concurrentRegistrationDuringEnforcementIsEnforcedAndRemovedOnNextPass() {
    adaptor.saveConfig("okta", oidcBody());
    long now = System.currentTimeMillis();
    long expiry = now + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;
    record("reg-alice", OIDC, "okta", "sub-alice", "sid-a", "alice", now - 2_000L, expiry);
    record("reg-bob", OIDC, "okta", "sub-bob", "sid-b", "bob", now - 1_000L, expiry);
    // A sign-in completing concurrently DURING enforcement (after the claim snapshot) registers
    // mallory. The claimed delete must not silently lose her row (#9944): the next pass enforces
    // and removes her, and success counts include her.
    AtomicBoolean concurrentRegistered = new AtomicBoolean(false);
    when(securityDao.incrementSessionVersion("alice"))
        .thenAnswer(
            invocation -> {
              if (concurrentRegistered.compareAndSet(false, true)) {
                record(
                    "reg-mallory",
                    OIDC,
                    "okta",
                    "sub-mallory",
                    "sid-m",
                    "mallory",
                    System.currentTimeMillis(),
                    expiry);
              }
              return 1L;
            });

    SsoIdpSessionRevocationResult result = adaptor.revokeAllActiveSessions("okta");

    assertTrue(result.isSuccess());
    assertEquals(3, result.getRegistrationsRemoved());
    assertEquals(3, result.getAffectedUsers());
    verify(securityDao).incrementSessionVersion("mallory");
    assertTrue(store.findSessionRegistrationsByProvider("okta", now).isEmpty());
    assertEquals(1, recordsWithCode("SSO-2014").size());
  }

  @Test
  void survivorsAfterExhaustedPassesFailRetryablyAndRemainDetectable() {
    adaptor.saveConfig("okta", oidcBody());
    long now = System.currentTimeMillis();
    long expiry = now + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;
    record("reg-alice", OIDC, "okta", "sub-alice", "sid-a", "alice", now - 1_000L, expiry);
    // Every enforcement registers yet another session for the provider, so each bounded pass
    // deletes its claim but a survivor always remains. The switch must NOT claim a full kill:
    // it fails retryably, emits no success audit, and leaves the survivor row detectable.
    AtomicBoolean keepRegistering = new AtomicBoolean(true);
    AtomicInteger sequence = new AtomicInteger();
    when(securityDao.incrementSessionVersion(org.mockito.ArgumentMatchers.anyString()))
        .thenAnswer(
            invocation -> {
              if (keepRegistering.get()) {
                int n = sequence.incrementAndGet();
                record(
                    "reg-survivor-" + n,
                    OIDC,
                    "okta",
                    "sub-survivor-" + n,
                    "sid-s" + n,
                    "survivor" + n,
                    System.currentTimeMillis(),
                    expiry);
              }
              return 1L;
            });

    IllegalStateException ex =
        assertThrows(
            IllegalStateException.class, () -> adaptor.revokeAllActiveSessions("okta"));

    assertTrue(ex.getMessage().contains("retry"));
    assertTrue(recordsWithCode("SSO-2014").isEmpty());
    assertEquals(1, store.findSessionRegistrationsByProvider("okta", now).size());

    // Once the churn stops, a retry kills the detectable survivor and audits success once.
    keepRegistering.set(false);
    SsoIdpSessionRevocationResult retry = adaptor.revokeAllActiveSessions("okta");
    assertTrue(retry.isSuccess());
    assertEquals(1, retry.getRegistrationsRemoved());
    assertTrue(store.findSessionRegistrationsByProvider("okta", now).isEmpty());
    assertEquals(1, recordsWithCode("SSO-2014").size());
  }
}
