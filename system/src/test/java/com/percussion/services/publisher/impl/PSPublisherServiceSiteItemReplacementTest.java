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
package com.percussion.services.publisher.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rx.publisher.IPSPublisherJobStatus;
import com.percussion.rx.publisher.data.PSPubItemStatus;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.publisher.IPSSiteItem;
import com.percussion.services.publisher.data.PSPubItem;
import com.percussion.services.publisher.data.PSSiteItem;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.List;
import org.hibernate.Session;
import org.hibernate.query.Query;
import org.junit.jupiter.api.Test;

/**
 * Regression coverage for republishing existing site items: the replacement must be a new entity
 * rather than the removed instance with a mutated primary key (#8332).
 */
class PSPublisherServiceSiteItemReplacementTest {

  @Test
  void newSiteItemForStatusCreatesFreshEntityAndPreservesExistingUnpublishInfo() {
    PSSiteItem existing = new PSSiteItem();
    existing.referenceId = 111L;
    existing.siteId = 303L;
    existing.serverId = 7L;
    existing.contextId = 1;
    existing.unpublishInfo = "old-location".getBytes(StandardCharsets.UTF_8);

    PSPubItemStatus status =
        new PSPubItemStatus(
            222L,
            900L,
            7L,
            1,
            IPSPublisherJobStatus.ItemState.DELIVERED);
    status.setSiteId(new PSGuid(PSTypeEnum.SITE, 303L));

    PSSiteItem replacement = PSPublisherService.newSiteItemForStatus(status, existing);

    assertNotSame(existing, replacement);
    assertEquals(222L, replacement.referenceId);
    assertEquals(303L, replacement.siteId);
    assertEquals(1, replacement.contextId);
    assertEquals(7L, replacement.serverId);
    assertSame(existing.unpublishInfo, replacement.unpublishInfo);
  }

  @Test
  void newSiteItemForStatusUsesStatusSiteAndServerForFirstInsert() {
    PSPubItemStatus status =
        new PSPubItemStatus(
            333L,
            901L,
            7L,
            2,
            IPSPublisherJobStatus.ItemState.DELIVERED);
    status.setSiteId(new PSGuid(PSTypeEnum.SITE, 303L));

    PSSiteItem inserted = PSPublisherService.newSiteItemForStatus(status, null);

    assertEquals(333L, inserted.referenceId);
    assertEquals(303L, inserted.siteId);
    assertEquals(2, inserted.contextId);
    assertEquals(7L, inserted.serverId);
    assertNull(inserted.unpublishInfo);
  }

  @Test
  void newSiteItemForStatusFallsBackToExistingSiteAndServerWhenStatusOmitsThem() {
    PSSiteItem existing = new PSSiteItem();
    existing.referenceId = 111L;
    existing.siteId = 303L;
    existing.serverId = 9L;
    existing.contextId = 1;

    PSPubItemStatus status =
        new PSPubItemStatus(
            444L, 902L, 0L, 3, IPSPublisherJobStatus.ItemState.DELIVERED);
    status.setPubServerId(null);

    PSSiteItem replacement = PSPublisherService.newSiteItemForStatus(status, existing);

    assertEquals(444L, replacement.referenceId);
    assertEquals(303L, replacement.siteId);
    assertEquals(3, replacement.contextId);
    assertEquals(9L, replacement.serverId);
  }

  @Test
  @SuppressWarnings("unchecked")
  void createSiteItemReplacesExistingRowWithNewEntity() {
    PSSiteItem existing = new PSSiteItem();
    existing.referenceId = 111L;
    existing.siteId = 303L;
    existing.contextId = 1;
    existing.unpublishInfo = "old".getBytes(StandardCharsets.UTF_8);

    PSPubItemStatus status = deliveredStatus(222L, 303L, 1, 7L);
    PSPubItem pubItem = pubItem(529L);
    Session session = mock(Session.class);
    Query<PSSiteItem> query = mock(Query.class);
    when(session.createQuery(anyString(), eq(PSSiteItem.class))).thenReturn(query);
    when(query.setParameter(anyString(), any())).thenReturn(query);
    when(query.list()).thenReturn(List.of(existing));

    PSSiteItem result =
        new PSPublisherService().createSiteItem(status, pubItem, session);

    verify(session).remove(existing);
    assertEquals(111L, existing.referenceId, "existing primary key must not be mutated");
    assertNotSame(existing, result);
    assertEquals(222L, result.referenceId);
    assertEquals(303L, result.siteId);
    assertEquals(7L, result.serverId);
    assertSame(existing.unpublishInfo, result.unpublishInfo);
  }

  @Test
  @SuppressWarnings("unchecked")
  void createSiteItemUpdatesExistingRowInPlaceForSameReferenceId() {
    PSSiteItem existing = new PSSiteItem();
    existing.referenceId = 222L;
    existing.siteId = 303L;
    existing.contextId = 1;

    PSPubItemStatus status = deliveredStatus(222L, 303L, 4, 7L);
    PSPubItem pubItem = pubItem(530L);
    Session session = mock(Session.class);
    Query<PSSiteItem> query = mock(Query.class);
    when(session.createQuery(anyString(), eq(PSSiteItem.class))).thenReturn(query);
    when(query.setParameter(anyString(), any())).thenReturn(query);
    when(query.list()).thenReturn(List.of(existing));

    PSSiteItem result =
        new PSPublisherService().createSiteItem(status, pubItem, session);

    verify(session, never()).remove(any());
    assertSame(existing, result);
    assertEquals(222L, result.referenceId);
    assertEquals(530L, result.templateId);
    assertEquals((short) IPSSiteItem.Status.SUCCESS.ordinal(), result.status);
  }

  @Test
  @SuppressWarnings("unchecked")
  void createSiteItemInsertsNewRowWhenNoneExists() {
    PSPubItemStatus status = deliveredStatus(333L, 303L, 2, 7L);
    PSPubItem pubItem = pubItem(531L);
    Session session = mock(Session.class);
    Query<PSSiteItem> query = mock(Query.class);
    when(session.createQuery(anyString(), eq(PSSiteItem.class))).thenReturn(query);
    when(query.setParameter(anyString(), any())).thenReturn(query);
    when(query.list()).thenReturn(List.of());

    PSSiteItem result =
        new PSPublisherService().createSiteItem(status, pubItem, session);

    verify(session, never()).remove(any());
    assertEquals(333L, result.referenceId);
    assertEquals(303L, result.siteId);
    assertEquals(2, result.contextId);
    assertEquals(7L, result.serverId);
  }

  private static PSPubItemStatus deliveredStatus(
      long referenceId, long siteId, int contextId, long serverId) {
    PSPubItemStatus status =
        new PSPubItemStatus(
            referenceId,
            900L,
            serverId,
            contextId,
            IPSPublisherJobStatus.ItemState.DELIVERED);
    status.setSiteId(new PSGuid(PSTypeEnum.SITE, siteId));
    return status;
  }

  private static PSPubItem pubItem(long templateId) {
    PSPubItem item = new PSPubItem();
    item.referenceId = 999L;
    item.statusId = 900L;
    item.contentId = 42;
    item.revisionId = 1;
    item.templateId = templateId;
    item.status = (short) IPSSiteItem.Status.SUCCESS.ordinal();
    item.operation = (short) IPSSiteItem.Operation.PUBLISH.ordinal();
    item.location = "/index.html";
    item.date = new Date();
    item.assemblyUrl = "/assembler/render";
    item.elapsed = 5;
    item.deliveryType = "filesystem";
    return item;
  }
}
