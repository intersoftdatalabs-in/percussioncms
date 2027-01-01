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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PessimisticLockException;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;

/**
 * Failure contract for the DB-backed SSO IdP configuration store (#9798): a genuine store outage
 * propagates (callers fail closed) instead of being swallowed into an empty/false result that
 * could make the adaptor read an empty registry and overwrite every provider.
 */
class PSSsoIdpConfigDaoTest {

  private static PSSsoIdpConfigDao daoWithOutage() {
    PlatformTransactionManager tm = mock(PlatformTransactionManager.class);
    when(tm.getTransaction(any(TransactionDefinition.class)))
        .thenThrow(new IllegalStateException("database unavailable"));
    PSSsoIdpConfigDao dao = new PSSsoIdpConfigDao();
    dao.setEntityManager(mock(EntityManager.class));
    dao.setTransactionManager(tm);
    return dao;
  }

  @Test
  void storeOutagePropagatesOnLoadSnapshot() {
    PSSsoIdpConfigDao dao = daoWithOutage();
    assertThrows(IllegalStateException.class, dao::loadSnapshot);
  }

  @Test
  void storeOutagePropagatesOnSaveProvider() {
    PSSsoIdpConfigDao dao = daoWithOutage();
    IllegalStateException ex =
        assertThrows(
            IllegalStateException.class, () -> dao.saveProvider("okta", "{\"type\":\"OIDC\"}"));
    assertEquals("database unavailable", ex.getMessage());
  }

  @Test
  void storeOutagePropagatesOnDeleteCountImportAndMarker() {
    PSSsoIdpConfigDao dao = daoWithOutage();
    assertThrows(IllegalStateException.class, () -> dao.deleteProvider("okta"));
    assertThrows(
        IllegalStateException.class,
        () -> dao.replaceProvidersIfVersion(0L, Map.of("okta", "{}")));
    assertThrows(IllegalStateException.class, dao::providerCount);
    assertThrows(IllegalStateException.class, dao::isLegacyImportRecorded);
    assertThrows(
        IllegalStateException.class,
        () -> dao.importLegacyIfNeeded(Map.of("okta", "{\"type\":\"OIDC\"}")));
  }

  @Test
  void lockAcquisitionFailureOnReplaceIsAVersionConflictNotAStoreOutage() {
    // Overlapping cluster writer: this node's pessimistic state-row lock could not be
    // acquired (lock wait timeout / deadlock victim) because another writer holds it.
    // That is contention on a snapshot that is now stale, so the version-guarded replace
    // must report the conflict (callers surface HTTP 409) instead of propagating a 500.
    PlatformTransactionManager tm = mock(PlatformTransactionManager.class);
    when(tm.getTransaction(any(TransactionDefinition.class)))
        .thenThrow(new PessimisticLockException("lock wait timeout acquiring SSO IdP state row"));
    PSSsoIdpConfigDao dao = new PSSsoIdpConfigDao();
    dao.setEntityManager(mock(EntityManager.class));
    dao.setTransactionManager(tm);

    assertFalse(dao.replaceProvidersIfVersion(3L, Map.of("okta", "{}")));
  }

  @Test
  void invalidProviderIdIsRejectedBeforeTouchingTheStore() {
    PSSsoIdpConfigDao dao = daoWithOutage();
    assertThrows(IllegalArgumentException.class, () -> dao.saveProvider("  ", "{}"));
    assertThrows(IllegalArgumentException.class, () -> dao.saveProvider(null, "{}"));
    assertThrows(
        IllegalArgumentException.class, () -> dao.saveProvider("a".repeat(65), "{}"));
    assertThrows(IllegalArgumentException.class, () -> dao.saveProvider("okta", null));
  }
}
