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
package com.percussion.services.auth.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.auth.data.PSAuthLoginTx;
import com.percussion.services.auth.data.PSAuthToken;
import com.percussion.services.auth.data.PSMfaTrustedDevice;
import com.percussion.services.auth.housekeeping.impl.PSAuthHousekeepingService;
import com.percussion.testing.hermetic.PSHermeticH2SpringTestSupport;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.orm.jpa.SharedEntityManagerCreator;
import org.springframework.transaction.PlatformTransactionManager;

/**
 * Hermetic H2 proof of the auth housekeeping purge (#9842): a single housekeeping run deletes
 * expired rows from {@code PSX_AUTH_TOKEN}, {@code PSX_AUTH_LOGIN_TX}, {@code
 * PSX_MFA_TRUSTED_DEVICE}, and the SSO state tables while leaving unexpired rows untouched.
 */
public class PSAuthHousekeepingServiceHermeticTest extends PSHermeticH2SpringTestSupport {

  private static final Instant NOW = Instant.parse("2027-01-01T12:00:00Z");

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
    String expiredAssertionId = unique("_assert-expired-");
    String liveAssertionId = unique("_assert-live-");
    // Rows that are already expired as of NOW: inserted with an earlier reference instant so the
    // lazy delete on insert keeps them, then the housekeeping prune removes them.
    assertTrue(stateDao.insertAssertionIfAbsent(expiredAssertionId, nowMs - 1_000L, nowMs - 2_000L));
    assertTrue(
        stateDao.insertAssertionIfAbsent(liveAssertionId, nowMs + 600_000L, nowMs));

    PSAuthHousekeepingService service = new PSAuthHousekeepingService();
    service.setAuthSecurityDao(authDao);
    service.setSsoStateStore(stateDao);

    PSAuthHousekeepingService.PurgeSummary summary = service.runOnce(NOW);

    assertEquals(0, summary.failures());
    assertTrue(summary.ssoStatePruned());
    assertTrue(summary.authTokensPurged() >= 1);
    assertTrue(summary.loginTxPurged() >= 1);
    assertTrue(summary.trustedDevicesPurged() >= 1);

    // Expired rows were deleted.
    assertTrue(authDao.findTokenByHash(expiredToken.getTokenHash()).isEmpty());
    assertTrue(authDao.findLoginTx(expiredTx.getTxId()).isEmpty());
    assertTrue(authDao.findTrustedDeviceByHash(expiredDevice.getTokenHash()).isEmpty());

    // Unexpired rows survived.
    assertTrue(authDao.findTokenByHash(liveToken.getTokenHash()).isPresent());
    assertTrue(authDao.findLoginTx(liveTx.getTxId()).isPresent());
    assertTrue(authDao.findTrustedDeviceByHash(liveDevice.getTokenHash()).isPresent());

    // SSO state: the expired assertion row is gone (re-insertable), the live row remains.
    assertFalse(
        stateDao.insertAssertionIfAbsent(liveAssertionId, nowMs + 600_000L, nowMs));
    assertTrue(
        stateDao.insertAssertionIfAbsent(expiredAssertionId, nowMs + 600_000L, nowMs));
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
