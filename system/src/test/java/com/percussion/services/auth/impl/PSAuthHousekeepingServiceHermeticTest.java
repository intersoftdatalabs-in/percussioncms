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
package com.percussion.services.auth.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.auth.data.PSAuthLoginTx;
import com.percussion.services.auth.data.PSAuthToken;
import com.percussion.services.auth.data.PSMfaTrustedDevice;
import com.percussion.services.auth.data.PSSsoPendingLogin;
import com.percussion.services.auth.housekeeping.impl.PSAuthHousekeepingService;
import com.percussion.services.auth.sso.IPSSsoOidcLoginService;
import com.percussion.services.auth.sso.IPSSsoSamlLoginService;
import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.services.auth.sso.IPSSsoStateStore.SessionProtocol;
import com.percussion.services.auth.sso.PSSsoLoginState;
import com.percussion.services.auth.sso.PSSsoSamlLoginState;
import com.percussion.testing.hermetic.PSHermeticH2SpringTestSupport;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import java.time.Instant;
import java.util.Date;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.orm.jpa.SharedEntityManagerCreator;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Hermetic H2 proof of the auth housekeeping purge (#9842): a single housekeeping run deletes
 * expired rows from {@code PSX_AUTH_TOKEN}, {@code PSX_AUTH_LOGIN_TX}, {@code
 * PSX_MFA_TRUSTED_DEVICE}, and every SSO state table {@code pruneExpired} sweeps (assertion
 * replay, pending logins, session registrations, and revocation tombstones) while leaving
 * unexpired rows untouched.
 *
 * <p>Every SSO insert lazily prunes expired rows of its own table as of its caller-supplied
 * reference instant, so the fixture order matters: live rows are inserted first, then expired
 * rows with a reference instant before their own expiry, and no SSO store write happens between
 * the pre-run existence assertions and {@code runOnce}. Existence is asserted with direct
 * identity-scoped {@code SELECT COUNT} queries, which never prune — a replay re-insert check
 * could not prove the housekeeping run deleted an expired row, because the re-insert would
 * lazily prune it itself. The OIDC logout-{@code jti} pending kind shares the {@code
 * deleteExpiredPending} sweep proven here and has no public identity read (its key is a private
 * composite hash), so it is covered at DAO level in {@code PSSsoStateStoreDaoHermeticTest}
 * instead of being re-proven here.
 */
public class PSAuthHousekeepingServiceHermeticTest extends PSHermeticH2SpringTestSupport {

  private static final Instant NOW = Instant.parse("2027-01-01T12:00:00Z");
  private static final String PROVIDER = "hk-corp";

  private PSAuthSecurityDao newAuthDao() {
    EntityManagerFactory emf = bean(EntityManagerFactory.class);
    EntityManager shared = SharedEntityManagerCreator.createSharedEntityManager(emf);
    PSAuthSecurityDao dao = new PSAuthSecurityDao();
    dao.setEntityManager(shared);
    dao.setTransactionManager(bean(PlatformTransactionManager.class));
    return dao;
  }

  private PSSsoStateStoreDao newStateDao() {
    EntityManagerFactory emf = bean(EntityManagerFactory.class);
    EntityManager shared = SharedEntityManagerCreator.createSharedEntityManager(emf);
    PSSsoStateStoreDao dao = new PSSsoStateStoreDao();
    dao.setEntityManager(shared);
    dao.setTransactionManager(bean(PlatformTransactionManager.class));
    return dao;
  }

  /** Non-pruning identity count: a plain {@code SELECT COUNT} in a read transaction. */
  private long countRows(String jpql, Map<String, Object> params) {
    EntityManagerFactory emf = bean(EntityManagerFactory.class);
    EntityManager em = SharedEntityManagerCreator.createSharedEntityManager(emf);
    TransactionTemplate tx = new TransactionTemplate(bean(PlatformTransactionManager.class));
    Long count =
        tx.execute(
            status -> {
              var query = em.createQuery(jpql, Long.class);
              params.forEach((name, value) -> query.setParameter(name, value));
              return query.getSingleResult();
            });
    return count == null ? 0L : count;
  }

  private long assertionRows(String assertionId) {
    return countRows(
        "SELECT COUNT(r) FROM PSSsoAssertionReplay r WHERE r.assertionIdHash = :hash",
        Map.of("hash", IPSSsoStateStore.sha256Hex(assertionId)));
  }

  private long pendingRows(String kind, String stateKey) {
    return countRows(
        "SELECT COUNT(p) FROM PSSsoPendingLogin p WHERE p.stateKey = :key AND p.kind = :kind",
        Map.of("key", stateKey, "kind", kind));
  }

  private long registrationRows(String registrationId) {
    return countRows(
        "SELECT COUNT(r) FROM PSSsoSessionRegistration r WHERE r.registrationIdHash = :hash",
        Map.of("hash", IPSSsoStateStore.sha256Hex(registrationId)));
  }

  private long revocationRows(String subject, String sessionKey) {
    return countRows(
        "SELECT COUNT(v) FROM PSSsoSessionRevocation v WHERE v.protocol = :protocol"
            + " AND v.providerId = :provider AND v.subjectHash = :subjectHash"
            + " AND v.sessionKeyHash = :sessionKeyHash",
        Map.of(
            "protocol",
            SessionProtocol.OIDC.name(),
            "provider",
            PROVIDER,
            "subjectHash",
            IPSSsoStateStore.sha256Hex(subject),
            "sessionKeyHash",
            IPSSsoStateStore.sha256Hex(sessionKey)));
  }

  private static String unique(String prefix) {
    return prefix + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
  }

  @Test
  public void runOncePurgesExpiredRowsAndPreservesActiveRows() {
    PSAuthSecurityDao authDao = newAuthDao();
    PSSsoStateStoreDao stateDao = newStateDao();
    String user = unique("hk");

    Date past = Date.from(NOW.minusSeconds(3_600));
    Date future = Date.from(NOW.plusSeconds(3_600));

    PSAuthToken expiredToken = token(user, past);
    PSAuthToken liveToken = token(user, future);
    authDao.saveToken(expiredToken);
    authDao.saveToken(liveToken);

    PSAuthLoginTx expiredTx = loginTx(user, past);
    PSAuthLoginTx liveTx = loginTx(user, future);
    authDao.saveLoginTx(expiredTx);
    authDao.saveLoginTx(liveTx);

    PSMfaTrustedDevice expiredDevice = device(user, past);
    PSMfaTrustedDevice liveDevice = device(user, future);
    authDao.saveTrustedDevice(expiredDevice);
    authDao.saveTrustedDevice(liveDevice);

    long nowMs = NOW.toEpochMilli();
    long expiredExpiryMs = nowMs - 1_000L;
    // Insert-time prune reference for the expired rows below: before their own expiry, so the
    // lazy prune inside each SSO insert cannot delete the row it is inserting.
    long expiredRefMs = nowMs - 2_000L;
    long liveExpiryMs = nowMs + 600_000L;

    // SSO live rows first: their inserts lazily prune expired rows as of nowMs, and no expired
    // SSO row exists yet, so nothing is swept during setup.
    String liveAssertionId = unique("_assert-live-");
    assertTrue(stateDao.insertAssertionIfAbsent(liveAssertionId, liveExpiryMs, nowMs));

    String liveRelay = unique("relay-live-");
    stateDao.storePendingSaml(
        new PSSsoSamlLoginState(PROVIDER, unique("_req-live-"), liveRelay, "/cm/app/", "en-us", nowMs),
        "hk-correlation-token");

    String liveOidcState = unique("oidc-live-");
    stateDao.storePendingOidc(
        new PSSsoLoginState(
            PROVIDER,
            liveOidcState,
            unique("nonce-"),
            unique("pkce-"),
            "https://cms.example.com/Rhythmyx/auth/sso/corp/callback",
            "/cm/app/",
            "en-us",
            nowMs));

    String liveLogoutRequestId = unique("_logout-live-");
    stateDao.storePendingLogout(PROVIDER, liveLogoutRequestId, nowMs, liveExpiryMs);

    String liveRegistrationId = unique("reg-live-");
    String liveSubject = unique("hk-sub-live-");
    String liveSessionKey = unique("hk-sess-live-");
    stateDao.recordSessionRegistration(
        liveRegistrationId,
        SessionProtocol.OIDC,
        PROVIDER,
        liveSubject,
        liveSessionKey,
        user,
        nowMs,
        liveExpiryMs);
    stateDao.recordSessionRevocation(
        SessionProtocol.OIDC, PROVIDER, liveSubject, liveSessionKey, nowMs, liveExpiryMs);

    // SSO expired rows next, each inserted with a reference instant before its own expiry
    // (already expired as of NOW, not yet expired as of the reference instant).
    String expiredAssertionId = unique("_assert-expired-");
    assertTrue(stateDao.insertAssertionIfAbsent(expiredAssertionId, expiredExpiryMs, expiredRefMs));

    String expiredRelay = unique("relay-expired-");
    stateDao.storePendingSaml(
        new PSSsoSamlLoginState(
            PROVIDER,
            unique("_req-expired-"),
            expiredRelay,
            "/cm/app/",
            "en-us",
            expiredExpiryMs - IPSSsoSamlLoginService.LOGIN_STATE_TTL_MILLIS),
        "hk-correlation-token");

    String expiredOidcState = unique("oidc-expired-");
    stateDao.storePendingOidc(
        new PSSsoLoginState(
            PROVIDER,
            expiredOidcState,
            unique("nonce-"),
            unique("pkce-"),
            "https://cms.example.com/Rhythmyx/auth/sso/corp/callback",
            "/cm/app/",
            "en-us",
            expiredExpiryMs - IPSSsoOidcLoginService.STATE_TTL_MILLIS));

    String expiredLogoutRequestId = unique("_logout-expired-");
    stateDao.storePendingLogout(PROVIDER, expiredLogoutRequestId, expiredRefMs, expiredExpiryMs);

    String expiredRegistrationId = unique("reg-expired-");
    String expiredSubject = unique("hk-sub-expired-");
    String expiredSessionKey = unique("hk-sess-expired-");
    stateDao.recordSessionRegistration(
        expiredRegistrationId,
        SessionProtocol.OIDC,
        PROVIDER,
        expiredSubject,
        expiredSessionKey,
        user,
        expiredRefMs,
        expiredExpiryMs);
    stateDao.recordSessionRevocation(
        SessionProtocol.OIDC, PROVIDER, expiredSubject, expiredSessionKey, expiredRefMs,
        expiredExpiryMs);

    // Every expired and live row demonstrably exists at runOnce time. These are reads only:
    // auth finders are plain selects and the SSO helpers above are direct SELECT COUNT queries,
    // so none of them can prune a row before the housekeeping run gets to it.
    assertTrue(authDao.findTokenByHash(expiredToken.getTokenHash()).isPresent());
    assertTrue(authDao.findLoginTx(expiredTx.getTxId()).isPresent());
    assertTrue(authDao.findTrustedDeviceByHash(expiredDevice.getTokenHash()).isPresent());
    assertEquals(1L, assertionRows(expiredAssertionId));
    assertEquals(1L, assertionRows(liveAssertionId));
    assertEquals(1L, pendingRows(PSSsoPendingLogin.KIND_SAML, expiredRelay));
    assertEquals(1L, pendingRows(PSSsoPendingLogin.KIND_SAML, liveRelay));
    assertEquals(1L, pendingRows(PSSsoPendingLogin.KIND_OIDC, expiredOidcState));
    assertEquals(1L, pendingRows(PSSsoPendingLogin.KIND_OIDC, liveOidcState));
    assertEquals(
        1L,
        pendingRows(
            PSSsoPendingLogin.KIND_SAML_LOGOUT,
            IPSSsoStateStore.sha256Hex(expiredLogoutRequestId)));
    assertEquals(
        1L,
        pendingRows(
            PSSsoPendingLogin.KIND_SAML_LOGOUT,
            IPSSsoStateStore.sha256Hex(liveLogoutRequestId)));
    assertEquals(1L, registrationRows(expiredRegistrationId));
    assertEquals(1L, registrationRows(liveRegistrationId));
    assertEquals(1L, revocationRows(expiredSubject, expiredSessionKey));
    assertEquals(1L, revocationRows(liveSubject, liveSessionKey));

    PSAuthHousekeepingService service = new PSAuthHousekeepingService();
    service.setAuthSecurityDao(authDao);
    service.setSsoStateStore(stateDao);

    PSAuthHousekeepingService.PurgeSummary summary = service.runOnce(NOW);

    assertEquals(0, summary.failures());
    assertTrue(summary.ssoStatePruned());
    assertTrue(summary.authTokensPurged() >= 1);
    assertTrue(summary.loginTxPurged() >= 1);
    assertTrue(summary.trustedDevicesPurged() >= 1);

    // Expired non-SSO rows were deleted by the auth purges.
    assertTrue(authDao.findTokenByHash(expiredToken.getTokenHash()).isEmpty());
    assertTrue(authDao.findLoginTx(expiredTx.getTxId()).isEmpty());
    assertTrue(authDao.findTrustedDeviceByHash(expiredDevice.getTokenHash()).isEmpty());

    // Unexpired non-SSO rows survived.
    assertTrue(authDao.findTokenByHash(liveToken.getTokenHash()).isPresent());
    assertTrue(authDao.findLoginTx(liveTx.getTxId()).isPresent());
    assertTrue(authDao.findTrustedDeviceByHash(liveDevice.getTokenHash()).isPresent());

    // Expired SSO rows were deleted by the housekeeping pruneExpired(NOW) call: the same
    // identity-scoped counts that saw them before the run now see none of them. The live rows
    // survive every table.
    assertEquals(0L, assertionRows(expiredAssertionId));
    assertEquals(1L, assertionRows(liveAssertionId));
    assertEquals(0L, pendingRows(PSSsoPendingLogin.KIND_SAML, expiredRelay));
    assertEquals(1L, pendingRows(PSSsoPendingLogin.KIND_SAML, liveRelay));
    assertEquals(0L, pendingRows(PSSsoPendingLogin.KIND_OIDC, expiredOidcState));
    assertEquals(1L, pendingRows(PSSsoPendingLogin.KIND_OIDC, liveOidcState));
    assertEquals(
        0L,
        pendingRows(
            PSSsoPendingLogin.KIND_SAML_LOGOUT,
            IPSSsoStateStore.sha256Hex(expiredLogoutRequestId)));
    assertEquals(
        1L,
        pendingRows(
            PSSsoPendingLogin.KIND_SAML_LOGOUT,
            IPSSsoStateStore.sha256Hex(liveLogoutRequestId)));
    assertEquals(0L, registrationRows(expiredRegistrationId));
    assertEquals(1L, registrationRows(liveRegistrationId));
    assertEquals(0L, revocationRows(expiredSubject, expiredSessionKey));
    assertEquals(1L, revocationRows(liveSubject, liveSessionKey));
  }

  private static PSAuthToken token(String userName, Date expiresAt) {
    PSAuthToken token = new PSAuthToken();
    token.setTokenId("tok-" + UUID.randomUUID());
    token.setTokenHash("hash-" + UUID.randomUUID());
    token.setTokenType(PSAuthToken.TYPE_PASSWORD_RESET);
    token.setUserName(userName);
    token.setExpiresAt(expiresAt);
    return token;
  }

  private static PSAuthLoginTx loginTx(String userName, Date expiresAt) {
    PSAuthLoginTx tx = new PSAuthLoginTx();
    tx.setTxId("tx-" + UUID.randomUUID());
    tx.setTxType(PSAuthLoginTx.TYPE_MFA_CHALLENGE);
    tx.setUserName(userName);
    tx.setState(PSAuthLoginTx.STATE_PENDING);
    tx.setExpiresAt(expiresAt);
    return tx;
  }

  private static PSMfaTrustedDevice device(String userName, Date expiresAt) {
    PSMfaTrustedDevice device = new PSMfaTrustedDevice();
    device.setDeviceId("dev-" + UUID.randomUUID());
    device.setUserName(userName);
    device.setTokenHash("hash-" + UUID.randomUUID());
    device.setLabel("Browser");
    device.setSessionVersion(1L);
    device.setExpiresAt(expiresAt);
    return device;
  }
}
