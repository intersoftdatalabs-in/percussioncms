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

import com.percussion.services.auth.scim.IPSScimStateStore.PSScimLegacyConfig;
import com.percussion.services.auth.scim.IPSScimStateStore.PSScimLegacyData;
import com.percussion.services.auth.scim.PSScimTokenRecord;
import jakarta.persistence.EntityManager;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;

/**
 * Failure-classification contract for the database-backed SCIM state store (#9705): a lost
 * primary-key race (concurrent config creation, deactivation, or legacy import on another node)
 * reads as the intended no-op, but a genuine store outage propagates so callers fail closed
 * instead of mistaking an outage for a conflict.
 */
class PSScimStateStoreDaoTest {

  private static PSScimStateStoreDao daoFailingTransactionWith(RuntimeException failure) {
    PlatformTransactionManager tm = mock(PlatformTransactionManager.class);
    when(tm.getTransaction(any(TransactionDefinition.class))).thenThrow(failure);
    PSScimStateStoreDao dao = new PSScimStateStoreDao();
    dao.setEntityManager(mock(EntityManager.class));
    dao.setTransactionManager(tm);
    return dao;
  }

  @Test
  void configConstraintViolationOnCreateReadsAsConflict() {
    PSScimStateStoreDao dao =
        daoFailingTransactionWith(new DataIntegrityViolationException("duplicate key"));

    assertFalse(dao.saveConfigIfVersion(0L, true, List.of()));
  }

  @Test
  void configStoreOutagePropagates() {
    PSScimStateStoreDao dao =
        daoFailingTransactionWith(new IllegalStateException("database unavailable"));

    assertThrows(
        IllegalStateException.class, () -> dao.saveConfigIfVersion(0L, true, List.of()));
  }

  @Test
  void deactivationConstraintViolationReadsAsAlreadyDeactivated() {
    PSScimStateStoreDao dao =
        daoFailingTransactionWith(new DataIntegrityViolationException("duplicate key"));

    // No exception: the postcondition (user deactivated) already holds.
    dao.markDeactivated("alice");
  }

  @Test
  void deactivationStoreOutagePropagates() {
    PSScimStateStoreDao dao =
        daoFailingTransactionWith(new IllegalStateException("database unavailable"));

    assertThrows(IllegalStateException.class, () -> dao.markDeactivated("alice"));
    assertThrows(IllegalStateException.class, () -> dao.clearDeactivated("alice"));
  }

  @Test
  void metadataStoreOutagePropagates() {
    PSScimStateStoreDao dao =
        daoFailingTransactionWith(new IllegalStateException("database unavailable"));

    assertThrows(
        IllegalStateException.class,
        () -> dao.putMetadata("USER", "alice", new com.percussion.services.auth.scim.PSScimMetadataEntry(null, null)));
    assertThrows(IllegalStateException.class, () -> dao.removeMetadata("USER", "alice"));
  }

  @Test
  void legacyImportConstraintViolationReadsAsAlreadyImported() {
    PSScimStateStoreDao dao =
        daoFailingTransactionWith(new DataIntegrityViolationException("duplicate key"));

    PSScimLegacyData data =
        new PSScimLegacyData(
            new PSScimLegacyConfig(true, List.of(new PSScimTokenRecord("legacy", "Legacy", List.of(), "h", null, null, null))),
            Set.of("alice"),
            Map.of(),
            Map.of());
    assertFalse(dao.importLegacyIfNeeded(data));
  }

  @Test
  void legacyImportStoreOutagePropagates() {
    PSScimStateStoreDao dao =
        daoFailingTransactionWith(new IllegalStateException("database unavailable"));

    assertThrows(
        IllegalStateException.class,
        () -> dao.importLegacyIfNeeded(new PSScimLegacyData(null, null, null, null)));
  }

  @Test
  void normalizeNameTrimsLowercasesAndRejectsBlank() {
    assertEquals("alice", PSScimStateStoreDao.normalizeName("  Alice "));
    assertEquals(null, PSScimStateStoreDao.normalizeName("   "));
    assertEquals(null, PSScimStateStoreDao.normalizeName(null));
  }
}
