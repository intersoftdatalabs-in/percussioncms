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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;

/**
 * Failure-classification contract for the DB-backed SSO state store (#9533, Codex P2): a lost
 * primary-key race reads as a replay, but a genuine store outage propagates so callers report the
 * outage instead of misclassifying it as a replayed assertion.
 */
class PSSsoStateStoreDaoTest {

  private static PSSsoStateStoreDao daoFailingTransactionWith(RuntimeException failure) {
    PlatformTransactionManager tm = mock(PlatformTransactionManager.class);
    when(tm.getTransaction(any(TransactionDefinition.class))).thenThrow(failure);
    PSSsoStateStoreDao dao = new PSSsoStateStoreDao();
    dao.setEntityManager(mock(EntityManager.class));
    dao.setTransactionManager(tm);
    return dao;
  }

  @Test
  void constraintViolationOnInsertReadsAsReplay() {
    PSSsoStateStoreDao dao =
        daoFailingTransactionWith(new DataIntegrityViolationException("duplicate key"));

    assertFalse(dao.insertAssertionIfAbsent("_assert-race", 1_700_000_060_000L, 1_700_000_000_000L));
  }

  @Test
  void storeOutagePropagatesInsteadOfReadingAsReplay() {
    PSSsoStateStoreDao dao =
        daoFailingTransactionWith(new IllegalStateException("database unavailable"));

    assertThrows(
        IllegalStateException.class,
        () -> dao.insertAssertionIfAbsent("_assert-outage", 1_700_000_060_000L, 1_700_000_000_000L));
  }

  @Test
  void logoutJtiConstraintViolationOnInsertReadsAsReplay() {
    PSSsoStateStoreDao dao =
        daoFailingTransactionWith(new DataIntegrityViolationException("duplicate key"));

    assertEquals(
        com.percussion.services.auth.sso.IPSSsoStateStore.LogoutJtiInsertOutcome.REPLAY,
        dao.insertLogoutJtiIfAbsent("corp", "jti-race", 1_700_000_060_000L, 1_700_000_000_000L, 0));
  }

  @Test
  void logoutJtiStoreOutagePropagatesInsteadOfReadingAsReplay() {
    PSSsoStateStoreDao dao =
        daoFailingTransactionWith(new IllegalStateException("database unavailable"));

    assertThrows(
        IllegalStateException.class,
        () ->
            dao.insertLogoutJtiIfAbsent(
                "corp", "jti-outage", 1_700_000_060_000L, 1_700_000_000_000L, 0));
  }

  @Test
  void sessionRevocationOutagePropagatesForCallerToHandle() {
    // #9534: the DAO never swallows store failures (the registries wrap these calls
    // best-effort); a tombstone write against an unavailable database must surface.
    PSSsoStateStoreDao dao =
        daoFailingTransactionWith(new IllegalStateException("database unavailable"));

    assertThrows(
        IllegalStateException.class,
        () ->
            dao.recordSessionRevocation(
                com.percussion.services.auth.sso.IPSSsoStateStore.SessionProtocol.OIDC,
                "corp",
                "sub-1",
                "sid-1",
                1_700_000_000_000L,
                1_700_000_900_000L));
  }
}
