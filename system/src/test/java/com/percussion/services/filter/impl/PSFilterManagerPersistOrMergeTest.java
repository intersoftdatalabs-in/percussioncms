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
package com.percussion.services.filter.impl;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.intsof.percussioncms.auditlog.codes.FilterServiceErrorCodes;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.filter.IPSItemFilter;
import com.percussion.services.filter.PSFilterException;
import com.percussion.services.filter.data.PSItemFilter;
import com.percussion.services.guidmgr.data.PSGuid;
import org.hibernate.Session;
import org.junit.jupiter.api.Test;

/**
 * Behavior of the helpers extracted from {@code persistOrMergeFilter} (#8495):
 * name lookup with rename-by-id fallback, FILTER_MISSING discrimination, and
 * merge-onto-managed vs persist-new-row selection.
 */
class PSFilterManagerPersistOrMergeTest {

  @Test
  void isFilterMissing_onlyForFilterMissingCode() {
    assertTrue(PSFilterManager.isFilterMissing(
        new PSFilterException(FilterServiceErrorCodes.FILTER_MISSING, "preview")));
    assertFalse(PSFilterManager.isFilterMissing(
        new PSFilterException(FilterServiceErrorCodes.AUTHTYPE_MISSING, "preview")));
    assertFalse(PSFilterManager.isFilterMissing(null));
  }

  @Test
  void findCurrentFilter_nameHit_returnsManagedWithoutIdLookup() throws Exception {
    Session session = mock(Session.class);
    PSItemFilter incoming = filterNamed("preview", 42L);
    PSItemFilter managed = mock(PSItemFilter.class);
    PSFilterManager manager = spy(new PSFilterManager());
    doReturn(managed).when(manager).findFilterByName("preview");

    assertSame(managed, manager.findCurrentFilter(session, incoming));
    verify(session, never()).get(eq(PSItemFilter.class), anyLong());
  }

  @Test
  void findCurrentFilter_nameMiss_resolvesRenamedRowById() throws Exception {
    Session session = mock(Session.class);
    PSItemFilter incoming = filterNamed("renamed", 42L);
    PSItemFilter managedById = mock(PSItemFilter.class);
    PSFilterManager manager = spy(new PSFilterManager());
    doThrow(new PSFilterException(FilterServiceErrorCodes.FILTER_MISSING, "renamed"))
        .when(manager).findFilterByName("renamed");
    when(session.get(eq(PSItemFilter.class), eq(42L))).thenReturn(managedById);

    assertSame(managedById, manager.findCurrentFilter(session, incoming));
  }

  @Test
  void findCurrentFilter_nameMissTransient_returnsNull() throws Exception {
    Session session = mock(Session.class);
    PSItemFilter incoming = filterNamed("brand-new", 0L);
    PSFilterManager manager = spy(new PSFilterManager());
    doThrow(new PSFilterException(FilterServiceErrorCodes.FILTER_MISSING, "brand-new"))
        .when(manager).findFilterByName("brand-new");

    assertNull(manager.findCurrentFilter(session, incoming));
    verify(session, never()).get(eq(PSItemFilter.class), anyLong());
  }

  @Test
  void findCurrentFilter_nonMissingError_propagatesAsRuntimeWithCause() throws Exception {
    Session session = mock(Session.class);
    PSItemFilter incoming = filterNamed("preview", 42L);
    PSFilterException failure =
        new PSFilterException(FilterServiceErrorCodes.AUTHTYPE_MISSING, "preview");
    PSFilterManager manager = spy(new PSFilterManager());
    doThrow(failure).when(manager).findFilterByName("preview");

    RuntimeException thrown = assertThrows(RuntimeException.class,
        () -> manager.findCurrentFilter(session, incoming));
    assertSame(failure, thrown.getCause());
    assertTrue(thrown.getMessage().contains("preview"));
  }

  @Test
  void mergeManagedOrPersist_noCurrentRow_persistsNewRow() throws Exception {
    Session session = mock(Session.class);
    PSItemFilter incoming = mock(PSItemFilter.class);
    IPSItemFilter filter = mock(IPSItemFilter.class);

    PSFilterManager.mergeManagedOrPersist(session, null, incoming, filter);

    verify(session).persist(incoming);
    verify(session, never()).merge(any(PSItemFilter.class));
  }

  @Test
  void mergeManagedOrPersist_currentIsIncoming_skipsDomainMerge() throws Exception {
    Session session = mock(Session.class);
    PSItemFilter current = mock(PSItemFilter.class);

    PSFilterManager.mergeManagedOrPersist(session, current, current, current);

    verify(current, never()).merge(any(IPSItemFilter.class));
    verify(session).merge(current);
    verify(session, never()).persist(any(PSItemFilter.class));
  }

  @Test
  void mergeManagedOrPersist_currentDifferentInstance_mergesOntoManaged() throws Exception {
    Session session = mock(Session.class);
    PSItemFilter current = mock(PSItemFilter.class);
    PSItemFilter incoming = mock(PSItemFilter.class);
    IPSItemFilter filter = mock(IPSItemFilter.class);

    PSFilterManager.mergeManagedOrPersist(session, current, incoming, filter);

    verify(current).merge(filter);
    verify(session).merge(current);
    verify(session, never()).persist(any(PSItemFilter.class));
  }

  private static PSItemFilter filterNamed(String name, long id) {
    PSItemFilter filter = mock(PSItemFilter.class);
    when(filter.getName()).thenReturn(name);
    when(filter.getGUID()).thenReturn(new PSGuid(PSTypeEnum.ITEM_FILTER, id));
    return filter;
  }

}
