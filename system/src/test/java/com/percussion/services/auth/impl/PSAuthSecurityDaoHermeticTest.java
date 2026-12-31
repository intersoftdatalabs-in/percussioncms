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

import com.percussion.services.auth.data.PSAccountSecurity;
import com.percussion.services.auth.data.PSAuthLoginTx;
import com.percussion.services.auth.data.PSMfaTrustedDevice;
import com.percussion.testing.hermetic.PSHermeticH2SpringTestSupport;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import java.util.Date;
import java.util.Locale;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.orm.jpa.SharedEntityManagerCreator;
import org.springframework.transaction.PlatformTransactionManager;

/**
 * Hermetic H2 proof of case-insensitive account keys in {@link PSAuthSecurityDao} (#9728).
 * H2 compares {@code VARCHAR} values case-sensitively, so an SSO user authenticated as {@code
 * Alice} must resolve the same {@code PSX_ACCOUNT_SECURITY} row — and have the same pending
 * login transactions cancelled and trusted devices revoked — as the canonical CMS name {@code
 * alice}. Two DAO instances over one database stand in for two cluster nodes.
 */
public class PSAuthSecurityDaoHermeticTest extends PSHermeticH2SpringTestSupport {

  private PSAuthSecurityDao newNode() {
    EntityManagerFactory emf = bean(EntityManagerFactory.class);
    EntityManager shared = SharedEntityManagerCreator.createSharedEntityManager(emf);
    PSAuthSecurityDao dao = new PSAuthSecurityDao();
    dao.setEntityManager(shared);
    dao.setTransactionManager(bean(PlatformTransactionManager.class));
    return dao;
  }

  /** Lower-case canonical name unique to this test run; mixed-case variants derive from it. */
  private static String uniqueUser() {
    return "user" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
  }

  private static String upper(String name) {
    return name.toUpperCase(Locale.ROOT);
  }

  private static String mixed(String name) {
    return Character.toUpperCase(name.charAt(0)) + name.substring(1);
  }

  @Test
  public void sessionVersionResolvesAndBumpsAcrossUserNameCasing() {
    PSAuthSecurityDao canonicalNode = newNode();
    PSAuthSecurityDao ssoNode = newNode();
    String canonical = uniqueUser();

    PSAccountSecurity sec = new PSAccountSecurity();
    sec.setUserName(canonical);
    sec.setSessionVersion(3L);
    canonicalNode.saveAccountSecurity(sec);

    // The SSO node authenticating in IdP-supplied casing sees the canonical row (#9728 P1).
    assertEquals(3L, ssoNode.findSessionVersion(upper(canonical)));
    assertEquals(3L, ssoNode.findSessionVersion(mixed(canonical)));
    assertEquals(
        canonical,
        ssoNode.findAccountSecurity(upper(canonical)).orElseThrow().getUserName());

    // An admin force sign-out under the canonical name invalidates the SSO node's session.
    assertEquals(4L, canonicalNode.incrementSessionVersion(canonical));
    assertEquals(4L, ssoNode.findSessionVersion(upper(canonical)));

    // A bump under mixed casing still lands on the same single row (no shadow row created).
    assertEquals(5L, ssoNode.incrementSessionVersion(mixed(canonical)));
    assertEquals(5L, canonicalNode.findSessionVersion(canonical));
    assertEquals(
        canonical,
        canonicalNode.findAccountSecurity(upper(canonical)).orElseThrow().getUserName());

    // Password-change bump follows the same case-insensitive resolution.
    Date changedAt = new Date();
    assertEquals(6L, canonicalNode.recordPasswordChangeAndBumpSessionVersion(upper(canonical), changedAt));
    assertEquals(6L, ssoNode.findSessionVersion(canonical));
    assertEquals(
        changedAt,
        ssoNode.findAccountSecurity(mixed(canonical)).orElseThrow().getPasswordChangedAt());
  }

  @Test
  public void sessionBumpCreatesRowOnlyWhenNoCaseVariantExists() {
    PSAuthSecurityDao dao = newNode();
    String canonical = uniqueUser();

    assertEquals(2L, dao.incrementSessionVersion(upper(canonical)));
    assertEquals(upper(canonical), dao.findAccountSecurity(canonical).orElseThrow().getUserName());
    assertEquals(3L, dao.incrementSessionVersion(canonical));
  }

  @Test
  public void cancelPendingLoginTxForUserMatchesCaseInsensitivelyAndOnlyPending() {
    PSAuthSecurityDao dao = newNode();
    String canonical = uniqueUser();
    String other = uniqueUser();

    dao.saveLoginTx(loginTx("tx-" + UUID.randomUUID(), mixed(canonical), PSAuthLoginTx.STATE_PENDING));
    dao.saveLoginTx(loginTx("tx-" + UUID.randomUUID(), upper(canonical), PSAuthLoginTx.STATE_PENDING));
    PSAuthLoginTx verified =
        loginTx("tx-" + UUID.randomUUID(), canonical, PSAuthLoginTx.STATE_VERIFIED);
    dao.saveLoginTx(verified);
    dao.saveLoginTx(loginTx("tx-" + UUID.randomUUID(), other, PSAuthLoginTx.STATE_PENDING));

    int cancelled = dao.cancelPendingLoginTxForUser(mixed(canonical));

    assertEquals(2, cancelled);
    assertEquals(
        PSAuthLoginTx.STATE_VERIFIED,
        dao.findLoginTx(verified.getTxId()).orElseThrow().getState());
    // A second cancel is a no-op (already cancelled), and other users are untouched.
    assertEquals(0, dao.cancelPendingLoginTxForUser(canonical));
    assertEquals(1, dao.cancelPendingLoginTxForUser(other));
    assertEquals(0, dao.cancelPendingLoginTxForUser(" "));
  }

  @Test
  public void sessionBumpRevokesTrustedDevicesRecordedUnderDifferentCasing() {
    PSAuthSecurityDao dao = newNode();
    String canonical = uniqueUser();

    PSMfaTrustedDevice device = new PSMfaTrustedDevice();
    device.setDeviceId("dev-" + UUID.randomUUID());
    device.setUserName(mixed(canonical));
    device.setTokenHash("hash-" + UUID.randomUUID());
    device.setLabel("Browser");
    device.setSessionVersion(1L);
    device.setExpiresAt(new Date(System.currentTimeMillis() + 60_000L));
    dao.saveTrustedDevice(device);
    assertEquals(1, dao.findActiveTrustedDevicesByUser(mixed(canonical)).size());

    dao.incrementSessionVersion(canonical);

    assertTrue(dao.findActiveTrustedDevicesByUser(mixed(canonical)).isEmpty());
  }

  private static PSAuthLoginTx loginTx(String txId, String userName, String state) {
    PSAuthLoginTx tx = new PSAuthLoginTx();
    tx.setTxId(txId);
    tx.setTxType(PSAuthLoginTx.TYPE_MFA_CHALLENGE);
    tx.setUserName(userName);
    tx.setState(state);
    tx.setExpiresAt(new Date(System.currentTimeMillis() + 60_000L));
    return tx;
  }
}
