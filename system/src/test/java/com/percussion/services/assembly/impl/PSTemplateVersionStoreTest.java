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
package com.percussion.services.assembly.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.services.assembly.data.PSTemplateVersion;
import com.percussion.services.assembly.data.PSTemplateVersionRecord;
import jakarta.persistence.EntityManager;
import jakarta.persistence.TypedQuery;
import java.util.List;
import java.util.Optional;
import java.util.Properties;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.SimpleTransactionStatus;

/**
 * Unit coverage for the durable template version store (#7569): canonical gap-free revision
 * assignment, ordered reads, retention pruning, and retention configuration.
 */
@Tag("UnitTest")
class PSTemplateVersionStoreTest {

  @AfterEach
  void clearHolder() {
    PSTemplateVersionStore.Holder.clear();
  }

  @Test
  void saveAssignsMaxPlusOneAndPersists() {
    EntityManager em = mock(EntityManager.class);
    @SuppressWarnings("unchecked")
    TypedQuery<Integer> maxQuery = mock(TypedQuery.class);
    when(maxQuery.setParameter(anyString(), any())).thenReturn(maxQuery);
    when(maxQuery.getSingleResult()).thenReturn(3);
    @SuppressWarnings("unchecked")
    TypedQuery<PSTemplateVersionRecord> pruneQuery = mock(TypedQuery.class);
    when(pruneQuery.setParameter(anyString(), any())).thenReturn(pruneQuery);
    when(pruneQuery.getResultList()).thenReturn(List.of());
    when(em.createQuery(anyString(), eq(Integer.class))).thenReturn(maxQuery);
    when(em.createQuery(anyString(), eq(PSTemplateVersionRecord.class))).thenReturn(pruneQuery);

    PSTemplateVersionStore store = store(em);

    PSTemplateVersion created = store.save(snapshot(7L, 1));

    assertEquals(4, created.getVersionNumber());
    ArgumentCaptor<PSTemplateVersionRecord> captor =
        ArgumentCaptor.forClass(PSTemplateVersionRecord.class);
    verify(em).persist(captor.capture());
    assertEquals(7L, captor.getValue().getTemplateId());
    assertEquals(4, captor.getValue().getRevision());
  }

  @Test
  void saveStartsAtOneWhenHistoryEmpty() {
    EntityManager em = mock(EntityManager.class);
    @SuppressWarnings("unchecked")
    TypedQuery<Integer> maxQuery = mock(TypedQuery.class);
    when(maxQuery.setParameter(anyString(), any())).thenReturn(maxQuery);
    when(maxQuery.getSingleResult()).thenReturn(0);
    @SuppressWarnings("unchecked")
    TypedQuery<PSTemplateVersionRecord> pruneQuery = mock(TypedQuery.class);
    when(pruneQuery.setParameter(anyString(), any())).thenReturn(pruneQuery);
    when(pruneQuery.getResultList()).thenReturn(List.of());
    when(em.createQuery(anyString(), eq(Integer.class))).thenReturn(maxQuery);
    when(em.createQuery(anyString(), eq(PSTemplateVersionRecord.class))).thenReturn(pruneQuery);

    PSTemplateVersion created = store(em).save(snapshot(7L, 9));

    assertEquals(1, created.getVersionNumber());
  }

  @Test
  void savePrunesHistoryBeyondRetention() {
    EntityManager em = mock(EntityManager.class);
    @SuppressWarnings("unchecked")
    TypedQuery<Integer> maxQuery = mock(TypedQuery.class);
    when(maxQuery.setParameter(anyString(), any())).thenReturn(maxQuery);
    when(maxQuery.getSingleResult()).thenReturn(3);
    PSTemplateVersionRecord keep =
        PSTemplateVersionRecord.from(snapshot(7L, 1), 3);
    PSTemplateVersionRecord dropOld =
        PSTemplateVersionRecord.from(snapshot(7L, 1), 2);
    PSTemplateVersionRecord dropOlder =
        PSTemplateVersionRecord.from(snapshot(7L, 1), 1);
    @SuppressWarnings("unchecked")
    TypedQuery<PSTemplateVersionRecord> pruneQuery = mock(TypedQuery.class);
    when(pruneQuery.setParameter(anyString(), any())).thenReturn(pruneQuery);
    when(pruneQuery.getResultList()).thenReturn(List.of(keep, dropOld, dropOlder));
    when(em.createQuery(anyString(), eq(Integer.class))).thenReturn(maxQuery);
    when(em.createQuery(anyString(), eq(PSTemplateVersionRecord.class))).thenReturn(pruneQuery);

    PSTemplateVersionStore store = store(em);
    store.setRetentionMax(1);

    store.save(snapshot(7L, 1));

    verify(em, never()).remove(keep);
    verify(em).remove(dropOld);
    verify(em).remove(dropOlder);
  }

  @Test
  void saveSkipsPruningWhenRetentionUnlimited() {
    EntityManager em = mock(EntityManager.class);
    @SuppressWarnings("unchecked")
    TypedQuery<Integer> maxQuery = mock(TypedQuery.class);
    when(maxQuery.setParameter(anyString(), any())).thenReturn(maxQuery);
    when(maxQuery.getSingleResult()).thenReturn(0);
    when(em.createQuery(anyString(), eq(Integer.class))).thenReturn(maxQuery);

    PSTemplateVersionStore store = store(em);
    store.setRetentionMax(0);

    store.save(snapshot(7L, 1));

    verify(em, never()).remove(any(PSTemplateVersionRecord.class));
  }

  @Test
  void listVersionsReturnsOldestFirst() {
    EntityManager em = mock(EntityManager.class);
    @SuppressWarnings("unchecked")
    TypedQuery<PSTemplateVersionRecord> query = mock(TypedQuery.class);
    when(query.setParameter(anyString(), any())).thenReturn(query);
    when(query.getResultList())
        .thenReturn(
            List.of(
                PSTemplateVersionRecord.from(snapshot(7L, 1), 1),
                PSTemplateVersionRecord.from(snapshot(7L, 1), 2)));
    when(em.createQuery(anyString(), eq(PSTemplateVersionRecord.class))).thenReturn(query);

    List<PSTemplateVersion> versions = store(em).listVersions(7L);

    assertEquals(2, versions.size());
    assertEquals(1, versions.get(0).getVersionNumber());
    assertEquals(2, versions.get(1).getVersionNumber());
  }

  @Test
  void latestVersionReturnsNewest() {
    EntityManager em = mock(EntityManager.class);
    @SuppressWarnings("unchecked")
    TypedQuery<PSTemplateVersionRecord> query = mock(TypedQuery.class);
    when(query.setParameter(anyString(), any())).thenReturn(query);
    when(query.setMaxResults(eq(1))).thenReturn(query);
    when(query.getResultList())
        .thenReturn(List.of(PSTemplateVersionRecord.from(snapshot(7L, 1), 5)));
    when(em.createQuery(anyString(), eq(PSTemplateVersionRecord.class))).thenReturn(query);

    Optional<PSTemplateVersion> latest = store(em).latestVersion(7L);

    assertTrue(latest.isPresent());
    assertEquals(5, latest.get().getVersionNumber());
    verify(query).setMaxResults(eq(1));
  }

  @Test
  void findVersionEmptyWhenMissing() {
    EntityManager em = mock(EntityManager.class);
    @SuppressWarnings("unchecked")
    TypedQuery<PSTemplateVersionRecord> query = mock(TypedQuery.class);
    when(query.setParameter(anyString(), any())).thenReturn(query);
    when(query.getResultList()).thenReturn(List.of());
    when(em.createQuery(anyString(), eq(PSTemplateVersionRecord.class))).thenReturn(query);

    assertTrue(store(em).findVersion(7L, 9).isEmpty());
  }

  @Test
  void saveRequiresSnapshot() {
    assertThrows(NullPointerException.class, () -> store(mock(EntityManager.class)).save(null));
  }

  @Test
  void resolveRetentionMaxDefaultsAndParses() {
    assertEquals(
        PSTemplateVersionStore.DEFAULT_RETENTION_MAX,
        PSTemplateVersionStore.resolveRetentionMax(new Properties()));

    Properties custom = new Properties();
    custom.setProperty(PSTemplateVersionStore.PROP_RETENTION_MAX, "10");
    assertEquals(10, PSTemplateVersionStore.resolveRetentionMax(custom));

    Properties bad = new Properties();
    bad.setProperty(PSTemplateVersionStore.PROP_RETENTION_MAX, "not-a-number");
    assertEquals(
        PSTemplateVersionStore.DEFAULT_RETENTION_MAX,
        PSTemplateVersionStore.resolveRetentionMax(bad));

    Properties unlimited = new Properties();
    unlimited.setProperty(PSTemplateVersionStore.PROP_RETENTION_MAX, "0");
    assertEquals(0, PSTemplateVersionStore.resolveRetentionMax(unlimited));
  }

  @Test
  void writeTemplateUsesIndependentTransaction() {
    PlatformTransactionManager tm = mock(PlatformTransactionManager.class);

    // The store write must never join (and poison) an ambient save transaction: persistence
    // happens after the save commit, and failures stay best-effort. Reads stay read-only.
    assertEquals(
        TransactionDefinition.PROPAGATION_REQUIRES_NEW,
        PSTemplateVersionStore.newWriteTemplate(tm).getPropagationBehavior());
    assertEquals(
        TransactionDefinition.PROPAGATION_REQUIRED,
        PSTemplateVersionStore.newReadTemplate(tm).getPropagationBehavior());
    assertTrue(PSTemplateVersionStore.newReadTemplate(tm).isReadOnly());
  }

  @Test
  void afterPropertiesSetRegistersHolder() {
    EntityManager em = mock(EntityManager.class);
    PSTemplateVersionStore store = new PSTemplateVersionStore();
    store.setEntityManager(em);
    store.setTransactionManager(mock(PlatformTransactionManager.class));
    store.setRetentionMax(5);

    store.afterPropertiesSet();

    assertTrue(PSTemplateVersionStore.current() == store);
  }

  private static PSTemplateVersionStore store(EntityManager em) {
    PlatformTransactionManager tm = mock(PlatformTransactionManager.class);
    TransactionStatus status = new SimpleTransactionStatus();
    when(tm.getTransaction(any(TransactionDefinition.class))).thenReturn(status);
    PSTemplateVersionStore store = new PSTemplateVersionStore();
    store.setEntityManager(em);
    store.setTransactionManager(tm);
    return store;
  }

  private static PSTemplateVersion snapshot(long templateId, int revision) {
    return new PSTemplateVersion(
        templateId,
        "template-" + templateId,
        revision,
        "admin",
        "2026-12-02T00:00:00Z",
        "<assembly-template/>",
        "label",
        "velocity",
        "HTML",
        1,
        0,
        10);
  }
}
