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
import com.percussion.services.auth.data.PSAuthToken;
import com.percussion.services.auth.data.PSMfaPasskey;
import com.percussion.services.auth.data.PSMfaRecoveryCode;
import com.percussion.services.auth.data.PSMfaTotp;
import com.percussion.services.auth.data.PSMfaTrustedDevice;
import com.percussion.testing.hermetic.PSHermeticH2SpringTestSupport;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.orm.jpa.SharedEntityManagerCreator;
import org.springframework.transaction.PlatformTransactionManager;

/**
 * Hermetic H2 proof of case-insensitive account keys in {@link PSAuthSecurityDao} (#9728,
 * #9751). H2 compares {@code VARCHAR} values case-sensitively, so an SSO user authenticated as
 * {@code Alice} must resolve the same {@code PSX_ACCOUNT_SECURITY} row — and have the same
 * pending login transactions cancelled, trusted devices revoked, and MFA factor, recovery-code,
 * and auth-token rows found/mutated — as the canonical CMS name {@code alice}. Two DAO
 * instances over one database stand in for two cluster nodes.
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

  @Test
  public void totpLookupsAndRevocationMatchCaseInsensitively() {
    PSAuthSecurityDao dao = newNode();
    String canonical = uniqueUser();

    PSMfaTotp totp = new PSMfaTotp();
    totp.setTotpId("totp-" + UUID.randomUUID());
    totp.setUserName(mixed(canonical));
    totp.setLabel("Authenticator");
    totp.setSecretEnc("enc-secret");
    totp.setStatus(PSMfaTotp.STATUS_ACTIVE);
    dao.saveTotp(totp);
    PSMfaTotp other = new PSMfaTotp();
    other.setTotpId("totp-" + UUID.randomUUID());
    other.setUserName(uniqueUser());
    other.setLabel("Other");
    other.setSecretEnc("enc-secret");
    other.setStatus(PSMfaTotp.STATUS_ACTIVE);
    dao.saveTotp(other);

    // Lookup under the canonical (and upper) casing finds the IdP-cased row (#9751).
    assertEquals(1, dao.findActiveTotpByUser(canonical).size());
    assertEquals(1, dao.findActiveTotpByUser(upper(canonical)).size());
    assertEquals(
        1, dao.findTotpByUserAndStatus(upper(canonical), PSMfaTotp.STATUS_ACTIVE).size());

    assertEquals(1, dao.revokeTotpByUser(upper(canonical), PSMfaTotp.STATUS_ACTIVE));
    assertTrue(dao.findActiveTotpByUser(canonical).isEmpty());
    assertEquals(1, dao.findActiveTotpByUser(other.getUserName()).size());
  }

  @Test
  public void passkeyLookupsRenameAndRevocationMatchCaseInsensitively() {
    PSAuthSecurityDao dao = newNode();
    String canonical = uniqueUser();

    PSMfaPasskey passkey = passkey(mixed(canonical));
    dao.savePasskey(passkey);
    PSMfaPasskey second = passkey(mixed(canonical));
    dao.savePasskey(second);

    assertEquals(2, dao.findActivePasskeysByUser(canonical).size());
    assertEquals(2, dao.findActivePasskeysByUser(upper(canonical)).size());

    assertEquals(1, dao.renamePasskey(passkey.getPasskeyId(), upper(canonical), " Laptop "));
    assertEquals(
        "Laptop", dao.findPasskeyById(passkey.getPasskeyId()).orElseThrow().getLabel());

    assertEquals(1, dao.revokePasskey(passkey.getPasskeyId(), upper(canonical)));
    assertEquals(1, dao.findActivePasskeysByUser(canonical).size());

    assertEquals(1, dao.revokeAllPasskeysByUser(upper(canonical)));
    assertTrue(dao.findActivePasskeysByUser(canonical).isEmpty());
  }

  @Test
  public void recoveryCodeLookupsAndInvalidationMatchCaseInsensitively() {
    PSAuthSecurityDao dao = newNode();
    String canonical = uniqueUser();

    dao.saveRecoveryCodes(
        List.of(recoveryCode(mixed(canonical)), recoveryCode(upper(canonical))));
    PSMfaRecoveryCode otherCode = recoveryCode(uniqueUser());
    dao.saveRecoveryCodes(List.of(otherCode));

    assertEquals(2L, dao.countUnusedRecoveryCodes(canonical));
    assertEquals(2, dao.findUnusedRecoveryCodesByUser(upper(canonical)).size());

    Date usedAt = new Date();
    assertEquals(2, dao.invalidateUnusedRecoveryCodesByUser(upper(canonical), usedAt));
    assertEquals(0L, dao.countUnusedRecoveryCodes(canonical));
    assertEquals(1L, dao.countUnusedRecoveryCodes(otherCode.getUserName()));
  }

  @Test
  public void trustedDeviceLookupsAndRevocationMatchCaseInsensitively() {
    PSAuthSecurityDao dao = newNode();
    String canonical = uniqueUser();

    PSMfaTrustedDevice first = trustedDevice(mixed(canonical));
    dao.saveTrustedDevice(first);
    PSMfaTrustedDevice second = trustedDevice(upper(canonical));
    dao.saveTrustedDevice(second);

    // Stored under IdP casing, resolved under the canonical CMS name (#9751).
    assertEquals(2, dao.findActiveTrustedDevicesByUser(canonical).size());

    assertEquals(1, dao.revokeTrustedDevice(first.getDeviceId(), upper(canonical)));
    assertEquals(1, dao.findActiveTrustedDevicesByUser(canonical).size());

    assertEquals(1, dao.revokeAllTrustedDevicesByUser(upper(canonical)));
    assertTrue(dao.findActiveTrustedDevicesByUser(canonical).isEmpty());
  }

  @Test
  public void authTokenInvalidationMatchesCaseInsensitively() {
    PSAuthSecurityDao dao = newNode();
    String canonical = uniqueUser();

    PSAuthToken token = new PSAuthToken();
    token.setTokenId("tok-" + UUID.randomUUID());
    token.setTokenHash("hash-" + UUID.randomUUID());
    token.setTokenType(PSAuthToken.TYPE_PASSWORD_RESET);
    token.setUserName(mixed(canonical));
    token.setExpiresAt(new Date(System.currentTimeMillis() + 60_000L));
    dao.saveToken(token);
    PSAuthToken other = new PSAuthToken();
    other.setTokenId("tok-" + UUID.randomUUID());
    other.setTokenHash("hash-" + UUID.randomUUID());
    other.setTokenType(PSAuthToken.TYPE_PASSWORD_RESET);
    other.setUserName(uniqueUser());
    other.setExpiresAt(new Date(System.currentTimeMillis() + 60_000L));
    dao.saveToken(other);

    Instant now = Instant.now();
    assertEquals(
        1,
        dao.invalidateUnconsumedTokens(canonical, PSAuthToken.TYPE_PASSWORD_RESET, now));
    assertEquals(
        0,
        dao.invalidateUnconsumedTokens(canonical, PSAuthToken.TYPE_PASSWORD_RESET, now));
    assertEquals(
        1,
        dao.invalidateUnconsumedTokens(other.getUserName(), PSAuthToken.TYPE_PASSWORD_RESET, now));
  }

  private static PSMfaPasskey passkey(String userName) {
    PSMfaPasskey passkey = new PSMfaPasskey();
    passkey.setPasskeyId("pk-" + UUID.randomUUID());
    passkey.setUserName(userName);
    passkey.setCredentialId("cred-" + UUID.randomUUID());
    passkey.setUserHandle("uh-" + UUID.randomUUID());
    passkey.setCosePublicKeyB64("cose-key");
    passkey.setLabel("Key");
    passkey.setStatus(PSMfaPasskey.STATUS_ACTIVE);
    return passkey;
  }

  private static PSMfaRecoveryCode recoveryCode(String userName) {
    PSMfaRecoveryCode code = new PSMfaRecoveryCode();
    code.setCodeId("rc-" + UUID.randomUUID());
    code.setUserName(userName);
    code.setCodeHash("hash-" + UUID.randomUUID());
    code.setCodeSalt("salt-" + UUID.randomUUID());
    code.setBatchId("batch-" + UUID.randomUUID());
    return code;
  }

  private static PSMfaTrustedDevice trustedDevice(String userName) {
    PSMfaTrustedDevice device = new PSMfaTrustedDevice();
    device.setDeviceId("dev-" + UUID.randomUUID());
    device.setUserName(userName);
    device.setTokenHash("hash-" + UUID.randomUUID());
    device.setLabel("Browser");
    device.setSessionVersion(1L);
    device.setExpiresAt(new Date(System.currentTimeMillis() + 60_000L));
    return device;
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
