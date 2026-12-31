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
package com.percussion.services.utils.hibernate;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.services.filter.IPSFilterService;
import com.percussion.services.filter.IPSItemFilter;
import com.percussion.services.filter.PSFilterException;
import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.services.guidmgr.PSGuidManagerLocator;
import com.percussion.services.memory.IPSCacheAccess;
import com.percussion.services.memory.PSCacheAccessLocator;
import com.percussion.services.memory.impl.PSEhCacheAccessor;
import com.percussion.services.notification.IPSNotificationListener;
import com.percussion.services.notification.IPSNotificationService;
import com.percussion.services.notification.PSNotificationEvent;
import com.percussion.services.notification.PSNotificationHelper;
import com.percussion.services.notification.PSNotificationServiceLocator;
import com.percussion.services.utils.hibernate.PSHibernateInterceptor.EventType;
import com.percussion.testing.hermetic.PSHermeticH2SpringTestSupport;
import com.percussion.utils.guid.IPSGuid;
import java.io.Serializable;
import java.util.EnumMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.hibernate.Transaction;
import org.hibernate.resource.transaction.spi.TransactionStatus;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Hermetic restoration of the archived Batch-3 live-DB test (#9760, split of #9451).
 *
 * <p>The archived test ran against a live CMS database: it created a mutable item filter through
 * {@code PSFilterServiceLocator}, mutated it, and asserted that Hibernate events evicted the cached
 * object. It now runs hermetically in two parts:
 *
 * <ul>
 *   <li>Filter-service CRUD/lookup/update/delete through the real transactional {@code
 *       sys_filtermanager} bean over the seeded H2/Spring harness (the GUID-manager locator is
 *       stubbed to the harness GUID manager so filter ids are deterministic).
 *   <li>Interceptor + cache-invalidation behavior: {@link PSHibernateInterceptor} tracks entity
 *       changes per transaction and notifies object invalidation on commit, and the production
 *       {@link PSEhCacheAccessor.PSEhCacheNotificationListener} evicts that GUID from the
 *       in-memory cache region (and {@link IPSCacheAccess#clear()} flushes it).
 * </ul>
 */
public class PSHibernateInterceptorTest extends PSHermeticH2SpringTestSupport {

  private static final String FNAME = "__testfilter";

  /** Test entity exposing a public {@code getGUID()} method for the interceptor reflection path. */
  public static final class GuidEntity {
    private final IPSGuid guid;

    public GuidEntity(IPSGuid guid) {
      this.guid = guid;
    }

    public IPSGuid getGUID() {
      return guid;
    }
  }

  /**
   * Tests the archived initial-conditions contract: create a filter, save it, and load it through
   * {@link IPSFilterService#loadFilter}, {@link IPSFilterService#loadUnmodifiableFilter} and {@link
   * IPSFilterService#findFilterByName}. Modifying and re-saving the mutable copy updates the
   * persisted row.
   */
  @Test
  public void testFilterCrud() throws Exception {
    IPSFilterService filterService = bean(IPSFilterService.class);
    IPSGuidManager guidManager = bean(IPSGuidManager.class);

    try (MockedStatic<PSGuidManagerLocator> guidLocator =
        mockStatic(PSGuidManagerLocator.class)) {
      guidLocator.when(PSGuidManagerLocator::getGuidMgr).thenReturn(guidManager);

      IPSItemFilter filter = filterService.createFilter(FNAME, "The initial description");
      filter.setLegacyAuthtypeId(12345);
      filterService.saveFilter(filter);
      IPSGuid filterId = filter.getGUID();
      assertNotNull(filterId);

      IPSItemFilter dbFilter = filterService.loadFilter(filterId);
      IPSItemFilter roFilter = filterService.loadUnmodifiableFilter(filterId);
      IPSItemFilter roByName = filterService.findFilterByName(FNAME);
      assertEquals(dbFilter, roFilter);
      assertEquals(dbFilter, roByName);
      assertEquals(12345, dbFilter.getLegacyAuthtypeId());
      assertNotSame(dbFilter, roFilter);

      dbFilter.setLegacyAuthtypeId(dbFilter.getLegacyAuthtypeId() + 1);
      filterService.saveFilter(dbFilter);

      IPSItemFilter reloaded = filterService.loadFilter(filterId);
      assertEquals(12346, reloaded.getLegacyAuthtypeId());
      assertEquals(FNAME, reloaded.getName());
      assertEquals(1, filterService.findFiltersByName(FNAME).size());
      assertTrue(
          filterService.findAllFilters().stream().anyMatch(f -> FNAME.equals(f.getName())));

      // Delete through the real transaction coordinator so the entity passed to
      // PSFilterManager#deleteFilter is attached to the active persistence context
      // (Session#remove rejects detached instances; production design-WS deletes run
      // inside one transaction the same way).
      TransactionTemplate transactions =
          new TransactionTemplate(bean(PlatformTransactionManager.class));
      transactions.executeWithoutResult(
          status -> {
            try {
              filterService.deleteFilter(filterService.findFilterByName(FNAME));
            } catch (PSFilterException e) {
              throw new IllegalStateException("test filter not found before delete", e);
            }
          });

      assertThrows(PSNotFoundException.class, () -> filterService.loadFilter(filterId));
      assertThrows(PSFilterException.class, () -> filterService.findFilterByName(FNAME));
    }
  }

  /**
   * On a committed transaction the interceptor reports each changed GUID to the memory invalidation
   * helper (the notification path that drives cache eviction) and cleans up its thread-local state.
   */
  @Test
  public void testInterceptorNotifiesMemoryInvalidationOnCommit() {
    IPSGuidManager guidManager = bean(IPSGuidManager.class);
    IPSGuid guid = guidManager.createGuid(PSTypeEnum.ITEM_FILTER);
    PSHibernateInterceptor interceptor =
        new PSHibernateInterceptor(List.of("load", "persist", "delete"));
    Transaction tx = transaction(TransactionStatus.COMMITTED);

    try (MockedStatic<PSNotificationHelper> notifications =
        mockStatic(PSNotificationHelper.class)) {
      interceptor.afterTransactionBegin(tx);
      assertFalse(interceptor.onSave(new GuidEntity(guid), null, null, null, null));
      interceptor.afterTransactionCompletion(tx);

      notifications.verify(() -> PSNotificationHelper.notifyMemoryEvent(guid));
      assertEquals(0, interceptor.getPendingChangesStats().get("stackDepth"));
      assertEquals(0, interceptor.getPendingChangesStats().get("totalPendingChanges"));
    }
  }

  /** A delete event contributes its entity GUID to the pending changes as well. */
  @Test
  public void testInterceptorTracksDeleteEvents() {
    IPSGuidManager guidManager = bean(IPSGuidManager.class);
    IPSGuid guid = guidManager.createGuid(PSTypeEnum.ITEM_FILTER);
    PSHibernateInterceptor interceptor = new PSHibernateInterceptor(List.of("delete"));
    Transaction tx = transaction(TransactionStatus.COMMITTED);

    try (MockedStatic<PSNotificationHelper> notifications =
        mockStatic(PSNotificationHelper.class)) {
      interceptor.afterTransactionBegin(tx);
      interceptor.onDelete(new GuidEntity(guid), null, null, null, null);
      interceptor.afterTransactionCompletion(tx);

      notifications.verify(() -> PSNotificationHelper.notifyMemoryEvent(guid));
    }
  }

  /** Load events are reported but do not mark the entity as a pending cache invalidation. */
  @Test
  public void testLoadEventDoesNotScheduleInvalidation() {
    IPSGuidManager guidManager = bean(IPSGuidManager.class);
    IPSGuid guid = guidManager.createGuid(PSTypeEnum.ITEM_FILTER);
    PSHibernateInterceptor interceptor = new PSHibernateInterceptor(List.of("load"));
    Transaction tx = transaction(TransactionStatus.COMMITTED);

    try (MockedStatic<PSNotificationHelper> notifications =
        mockStatic(PSNotificationHelper.class)) {
      interceptor.afterTransactionBegin(tx);
      assertFalse(interceptor.onLoad(new GuidEntity(guid), null, null, null, null));
      interceptor.afterTransactionCompletion(tx);

      notifications.verifyNoInteractions();
    }
  }

  /** A rolled-back transaction never notifies cache invalidation. */
  @Test
  public void testRolledBackTransactionDoesNotNotify() {
    IPSGuidManager guidManager = bean(IPSGuidManager.class);
    IPSGuid guid = guidManager.createGuid(PSTypeEnum.ITEM_FILTER);
    PSHibernateInterceptor interceptor = new PSHibernateInterceptor(List.of("persist", "delete"));
    Transaction tx = transaction(TransactionStatus.ROLLED_BACK);

    try (MockedStatic<PSNotificationHelper> notifications =
        mockStatic(PSNotificationHelper.class)) {
      interceptor.afterTransactionBegin(tx);
      interceptor.onSave(new GuidEntity(guid), null, null, null, null);
      interceptor.afterTransactionCompletion(tx);

      notifications.verifyNoInteractions();
      assertEquals(0, interceptor.getPendingChangesStats().get("stackDepth"));
    }
  }

  /** Nested transactions keep independent pending-change sets on the stack. */
  @Test
  public void testNestedTransactionsKeepIndependentPendingSets() {
    IPSGuidManager guidManager = bean(IPSGuidManager.class);
    IPSGuid innerGuid = guidManager.createGuid(PSTypeEnum.ITEM_FILTER);
    IPSGuid outerGuid = guidManager.createGuid(PSTypeEnum.ITEM_FILTER);
    PSHibernateInterceptor interceptor = new PSHibernateInterceptor(List.of("persist"));
    Transaction outerTx = transaction(TransactionStatus.COMMITTED);
    Transaction innerTx = transaction(TransactionStatus.COMMITTED);

    try (MockedStatic<PSNotificationHelper> notifications =
        mockStatic(PSNotificationHelper.class)) {
      interceptor.afterTransactionBegin(outerTx);
      interceptor.afterTransactionBegin(innerTx);
      interceptor.onSave(new GuidEntity(innerGuid), null, null, null, null);
      interceptor.afterTransactionCompletion(innerTx);

      notifications.verify(() -> PSNotificationHelper.notifyMemoryEvent(innerGuid));

      interceptor.onSave(new GuidEntity(outerGuid), null, null, null, null);
      interceptor.afterTransactionCompletion(outerTx);

      notifications.verify(() -> PSNotificationHelper.notifyMemoryEvent(outerGuid));
      assertEquals(0, interceptor.getPendingChangesStats().get("stackDepth"));
    }
  }

  /** Without an active transaction (or without a GUID) the interceptor is a safe no-op. */
  @Test
  public void testNoActiveTransactionAndMissingGuidAreNoOps() {
    IPSGuidManager guidManager = bean(IPSGuidManager.class);
    IPSGuid guid = guidManager.createGuid(PSTypeEnum.ITEM_FILTER);
    PSHibernateInterceptor interceptor = new PSHibernateInterceptor(List.of("persist"));
    Transaction tx = transaction(TransactionStatus.COMMITTED);

    try (MockedStatic<PSNotificationHelper> notifications =
        mockStatic(PSNotificationHelper.class)) {
      interceptor.onSave(new GuidEntity(guid), null, null, null, null);
      assertEquals(0, interceptor.getPendingChangesStats().get("totalPendingChanges"));
      interceptor.afterTransactionCompletion(tx);

      interceptor.afterTransactionBegin(tx);
      interceptor.onSave(new Object(), null, null, null, null);
      interceptor.onSave(new GuidEntity(null), null, null, null, null);
      interceptor.afterTransactionCompletion(tx);

      notifications.verifyNoInteractions();
      assertEquals(0, interceptor.getPendingChangesStats().get("totalPendingChanges"));
    }
  }

  /** Event configuration parsing: known names are reported, unknown names ignored. */
  @Test
  public void testReportedEventsConfiguration() {
    PSHibernateInterceptor interceptor =
        new PSHibernateInterceptor(List.of("load", "persist", "delete", "unknown"));
    assertEquals(
        Set.of(EventType.LOAD, EventType.PERSIST, EventType.DELETE),
        interceptor.getReportedEvents());
    assertTrue(interceptor.isEventReported(EventType.LOAD));
    assertFalse(new PSHibernateInterceptor().isEventReported(EventType.LOAD));
    assertTrue(new PSHibernateInterceptor(null).getReportedEvents().isEmpty());
    assertTrue(interceptor.toString().contains("reportedEvents"));
  }

  /**
   * End-to-end cache invalidation: a committed interceptor event flows through {@link
   * PSNotificationHelper} to the notification service and the production Ehcache invalidation
   * listener evicts the GUID from the in-memory store; {@link IPSCacheAccess#clear()} flushes the
   * remaining entries.
   */
  @Test
  public void testCommittedChangeEvictsInMemoryCache() {
    IPSGuidManager guidManager = bean(IPSGuidManager.class);
    IPSGuid guid = guidManager.createGuid(PSTypeEnum.ITEM_FILTER);
    PSEhCacheAccessor cache = new PSEhCacheAccessor();
    try {
      Map<PSNotificationEvent.EventType, Set<IPSNotificationListener>> listeners =
          new EnumMap<>(PSNotificationEvent.EventType.class);
      IPSNotificationService notificationService = mock(IPSNotificationService.class);
      doAnswer(
              invocation -> {
                PSNotificationEvent.EventType type = invocation.getArgument(0);
                IPSNotificationListener listener = invocation.getArgument(1);
                listeners.computeIfAbsent(type, key -> new HashSet<>()).add(listener);
                return null;
              })
          .when(notificationService)
          .addListener(any(PSNotificationEvent.EventType.class), any(IPSNotificationListener.class));
      doAnswer(
              invocation -> {
                PSNotificationEvent event = invocation.getArgument(0);
                for (IPSNotificationListener listener :
                    listeners.getOrDefault(event.getEventType(), Set.of())) {
                  listener.notifyEvent(event);
                }
                return null;
              })
          .when(notificationService)
          .notifyEvent(any(PSNotificationEvent.class));

      PSEhCacheAccessor.PSEhCacheNotificationListener listener =
          new PSEhCacheAccessor.PSEhCacheNotificationListener();
      notificationService.addListener(PSNotificationEvent.EventType.OBJECT_INVALIDATION, listener);

      PSHibernateInterceptor interceptor = new PSHibernateInterceptor(List.of("delete"));
      Transaction tx = transaction(TransactionStatus.COMMITTED);

      try (MockedStatic<PSNotificationServiceLocator> notificationLocator =
              mockStatic(PSNotificationServiceLocator.class);
          MockedStatic<PSCacheAccessLocator> cacheLocator =
              mockStatic(PSCacheAccessLocator.class)) {
        notificationLocator
            .when(PSNotificationServiceLocator::getNotificationService)
            .thenReturn(notificationService);
        cacheLocator.when(PSCacheAccessLocator::getCacheAccess).thenReturn(cache);

        assertTrue(guid instanceof Serializable);
        cache.save(guid, "cached-filter", IPSCacheAccess.IN_MEMORY_STORE);
        cache.save("other-key", "cached-other", IPSCacheAccess.IN_MEMORY_STORE);
        assertTrue(cache.get(guid, IPSCacheAccess.IN_MEMORY_STORE).isPresent());

        interceptor.afterTransactionBegin(tx);
        interceptor.onDelete(new GuidEntity(guid), null, null, null, null);
        interceptor.afterTransactionCompletion(tx);

        assertTrue(cache.get(guid, IPSCacheAccess.IN_MEMORY_STORE).isEmpty());
        assertTrue(cache.get("other-key", IPSCacheAccess.IN_MEMORY_STORE).isPresent());

        cache.clear();
        assertTrue(cache.get("other-key", IPSCacheAccess.IN_MEMORY_STORE).isEmpty());
      }
    } finally {
      cache.getManager().close();
    }
  }

  private static Transaction transaction(TransactionStatus status) {
    Transaction tx = mock(Transaction.class);
    when(tx.getStatus()).thenReturn(status);
    return tx;
  }
}
