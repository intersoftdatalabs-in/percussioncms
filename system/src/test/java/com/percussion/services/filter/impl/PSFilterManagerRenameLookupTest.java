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

import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.filter.data.PSItemFilter;
import com.percussion.services.guidmgr.data.PSGuid;
import org.hibernate.Session;
import org.junit.jupiter.api.Test;

/**
 * Rename support (#8402): when the name-keyed save lookup misses for a renamed filter, the
 * managed row is resolved by primary key so the save merges (renames) it in place.
 */
class PSFilterManagerRenameLookupTest {

  @Test
  void existingRow_resolvedById() {
    Session session = mock(Session.class);
    PSItemFilter renamed = filterWithId(42L);
    PSItemFilter managed = mock(PSItemFilter.class);
    when(session.get(eq(PSItemFilter.class), eq(42L))).thenReturn(managed);

    assertSame(managed, PSFilterManager.findExistingById(session, renamed));
    verify(session).get(PSItemFilter.class, 42L);
  }

  @Test
  void transientFilter_neverLooksUpById() {
    Session session = mock(Session.class);
    PSItemFilter fresh = filterWithId(0L);

    assertNull(PSFilterManager.findExistingById(session, fresh));
    verify(session, never()).get(eq(PSItemFilter.class), anyLong());
  }

  @Test
  void nullArguments_returnNull() {
    assertNull(PSFilterManager.findExistingById(null, filterWithId(42L)));
    assertNull(PSFilterManager.findExistingById(mock(Session.class), null));
  }

  private static PSItemFilter filterWithId(long id) {
    PSItemFilter filter = mock(PSItemFilter.class);
    when(filter.getGUID()).thenReturn(new PSGuid(PSTypeEnum.ITEM_FILTER, id));
    return filter;
  }
}
