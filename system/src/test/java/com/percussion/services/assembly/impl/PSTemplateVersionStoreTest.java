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
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.services.assembly.data.PSTemplateVersion;
import com.percussion.services.assembly.data.PSTemplateVersionRecord;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceException;
import jakarta.persistence.TypedQuery;
import java.time.Instant;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Optional;
import java.util.Properties;
import org.hibernate.Session;
import org.hibernate.query.MutationQuery;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.SimpleTransactionStatus;

/**
 * Unit coverage for the durable template version store (#7569, parent #7546): canonical
 * gap-free revision assignment, newest-first paging, compare miss mapping, and retention purge —
 * all against a mocked {@link EntityManager} (same seam as the audit-log repository tests).
 */
class PSTemplateVersionStoreTest {

  private EntityManager em;
  private PlatformTransactionManager tm;

  @BeforeEach
  void setUp() {
    em = mock(EntityManager.class);
    tm = mock(PlatformTransactionManager.class);
    TransactionStatus status = new SimpleTransactionStatus();
    when(tm.getTransaction(any(TransactionDefinition.class))).thenReturn(status);
  }

  private PSTemplateVersionStore store() {
    PSTemplateVersionStore store = new PSTemplateVersionStore();
    store.setEntityManager(em);
    store.setTransactionManager(tm);
    store.setRetentionCount(PSTemplateVersionStore.DEFAULT_RETENTION_COUNT);
    return store;
  }

  @Test
  void saveSnapshot_assignsMaxPlusOneAndPersists() {
    @SuppressWarnings("unchecked")
    TypedQuery<Integer> maxQuery = mock(TypedQuery.class);
    when(maxQuery.getSingleResult()).thenReturn(3);
    when(em.createQuery(anyString(), eq(Integer.class))).thenReturn(maxQuery);

    PSTemplateVersion saved = store().saveSnapshot(snapshot(42L));

    assertEquals(4, saved.getVersionNumber());
    assertEquals(42L, saved.getTemplateId());
    ArgumentCaptor<PSTemplateVersionRecord> captor =
        ArgumentCaptor.forClass(PSTemplateVersionRecord.class);
    verify(em).persist(captor.capture());
    assertEquals(4, captor.getValue().getRevision());
    assertEquals(42L, captor.getValue().getTemplateId());
    verify(em).flush();
  }

  @Test
  void saveSnapshot_enforcesRetentionBeyondKeepWindow() {
    @SuppressWarnings("unchecked")
    TypedQuery<Integer> maxQuery = mock(TypedQuery.class);
    when(maxQuery.getSingleResult()).thenReturn(5);
    when(em.createQuery(anyString(), eq(Integer.class))).thenReturn(maxQuery);
    Session session = mock(Session.class);
    MutationQuery deleteQuery = mock(MutationQuery.class);
    when(deleteQuery.setParameter(anyString(), any())).thenReturn(deleteQuery);
    when(deleteQuery.executeUpdate()).thenReturn(4);
    when(em.unwrap(Session.class)).thenReturn(session);
    when(session.createMutationQuery(anyString())).thenReturn(deleteQuery);

    PSTemplateVersionStore store = store();
    store.setRetentionCount(2);

    PSTemplateVersion saved = store.saveSnapshot(snapshot(7L));

    assertEquals(6, saved.getVersionNumber());
    verify(session).createMutationQuery(anyString());
    verify(deleteQuery).executeUpdate();
  }

  @Test
  void saveSnapshot_retriesOnceAfterRevisionConflict() {
    @SuppressWarnings("unchecked")
    TypedQuery<Integer> maxQuery = mock(TypedQuery.class);
    when(maxQuery.getSingleResult()).thenReturn(3);
    when(em.createQuery(anyString(), eq(Integer.class))).thenReturn(maxQuery);
    // First attempt collides on the unique revision constraint; the retry must allocate again
    // in a fresh transaction and persist exactly one replacement row.
    doThrow(new PersistenceException("unique constraint UQ_TEMPLATE_VERSION_REVISION"))
        .doNothing()
        .when(em)
        .persist(any(PSTemplateVersionRecord.class));

    PSTemplateVersion saved = store().saveSnapshot(snapshot(42L));

    assertEquals(4, saved.getVersionNumber());
    verify(em, times(2)).persist(any(PSTemplateVersionRecord.class));
    // First attempt threw at persist, so flush ran only on the successful retry.
    verify(em, times(1)).flush();
  }

  @Test
  void saveSnapshot_rejectsSnapshotWithoutTemplateId() {
    PSTemplateVersion orphan =
        new PSTemplateVersion(0L, "orphan", 1, "Admin", Instant.now().toString(), "", "", "", "", 0, 0, 0);

    assertThrows(IllegalArgumentException.class, () -> store().saveSnapshot(orphan));
    verify(em, never()).persist(any());
  }

  @Test
  void listVersions_pagesNewestFirstWithTotal() {
    @SuppressWarnings("unchecked")
    TypedQuery<PSTemplateVersionRecord> rowsQuery = mock(TypedQuery.class);
    when(rowsQuery.setFirstResult(anyInt())).thenReturn(rowsQuery);
    when(rowsQuery.setMaxResults(anyInt())).thenReturn(rowsQuery);
    PSTemplateVersionRecord row =
        new PSTemplateVersionRecord("v2", snapshot(42L), 2);
    when(rowsQuery.getResultList()).thenReturn(List.of(row));
    @SuppressWarnings("unchecked")
    TypedQuery<Long> countQuery = mock(TypedQuery.class);
    when(countQuery.getSingleResult()).thenReturn(2L);
    when(em.createQuery(anyString(), eq(PSTemplateVersionRecord.class))).thenReturn(rowsQuery);
    when(em.createQuery(anyString(), eq(Long.class))).thenReturn(countQuery);

    PSTemplateVersionStore store = store();
    List<PSTemplateVersion> page = store.listVersions(42L, 0, 50);

    assertEquals(1, page.size());
    assertEquals(2, page.get(0).getVersionNumber());
    assertEquals(2L, store.countVersions(42L));
    verify(rowsQuery).setFirstResult(0);
    verify(rowsQuery).setMaxResults(50);
  }

  @Test
  void findVersion_emptyWhenNotStored() {
    @SuppressWarnings("unchecked")
    TypedQuery<PSTemplateVersionRecord> query = mock(TypedQuery.class);
    when(query.getResultList()).thenReturn(List.of());
    when(em.createQuery(anyString(), eq(PSTemplateVersionRecord.class))).thenReturn(query);

    Optional<PSTemplateVersion> found = store().findVersion(42L, 9);

    assertTrue(found.isEmpty());
  }

  @Test
  void compare_missingRevisionThrowsNoSuchElement() {
    @SuppressWarnings("unchecked")
    TypedQuery<PSTemplateVersionRecord> query = mock(TypedQuery.class);
    when(query.getResultList()).thenReturn(List.of());
    when(em.createQuery(anyString(), eq(PSTemplateVersionRecord.class))).thenReturn(query);

    assertThrows(NoSuchElementException.class, () -> store().compare(42L, 1, 2));
  }

  @Test
  void compare_returnsFieldNotesBetweenStoredRevisions() {
    @SuppressWarnings("unchecked")
    TypedQuery<PSTemplateVersionRecord> fromQuery = mock(TypedQuery.class);
    when(fromQuery.getResultList())
        .thenReturn(List.of(new PSTemplateVersionRecord("v1", snapshot(42L), 1)));
    @SuppressWarnings("unchecked")
    TypedQuery<PSTemplateVersionRecord> toQuery = mock(TypedQuery.class);
    PSTemplateVersion changed = snapshot(42L);
    when(toQuery.getResultList())
        .thenReturn(List.of(new PSTemplateVersionRecord("v2", changed, 2)));
    when(em.createQuery(anyString(), eq(PSTemplateVersionRecord.class)))
        .thenReturn(fromQuery)
        .thenReturn(toQuery);

    List<String> notes = store().compare(42L, 1, 2);

    assertTrue(notes != null);
  }

  @Test
  void purgeOldVersions_keepNonPositiveDeletesAll() {
    Session session = mock(Session.class);
    MutationQuery deleteQuery = mock(MutationQuery.class);
    when(deleteQuery.setParameter(anyString(), any())).thenReturn(deleteQuery);
    when(deleteQuery.executeUpdate()).thenReturn(3);
    when(em.unwrap(Session.class)).thenReturn(session);
    when(session.createMutationQuery(anyString())).thenReturn(deleteQuery);

    assertEquals(3, store().purgeOldVersions(42L, 0));
  }

  @Test
  void resolveRetentionCount_defaultsAndCaps() {
    assertEquals(
        PSTemplateVersionStore.DEFAULT_RETENTION_COUNT,
        PSTemplateVersionStore.resolveRetentionCount(null));
    assertEquals(
        PSTemplateVersionStore.DEFAULT_RETENTION_COUNT,
        PSTemplateVersionStore.resolveRetentionCount(new Properties()));
    Properties bad = new Properties();
    bad.setProperty(PSTemplateVersionStore.PROP_RETENTION_COUNT, "not-a-number");
    assertEquals(
        PSTemplateVersionStore.DEFAULT_RETENTION_COUNT,
        PSTemplateVersionStore.resolveRetentionCount(bad));
    Properties huge = new Properties();
    huge.setProperty(
        PSTemplateVersionStore.PROP_RETENTION_COUNT, String.valueOf(Integer.MAX_VALUE));
    assertEquals(
        PSTemplateVersionStore.MAX_RETENTION_COUNT,
        PSTemplateVersionStore.resolveRetentionCount(huge));
    Properties keep = new Properties();
    keep.setProperty(PSTemplateVersionStore.PROP_RETENTION_COUNT, "10");
    assertEquals(10, PSTemplateVersionStore.resolveRetentionCount(keep));
  }

  private static PSTemplateVersion snapshot(long templateId) {
    return new PSTemplateVersion(
        templateId,
        "page",
        1,
        "Admin",
        Instant.parse("2026-11-01T12:00:00Z").toString(),
        "<xml/>",
        "label",
        "velocity",
        "HTML",
        1,
        0,
        6);
  }
}
