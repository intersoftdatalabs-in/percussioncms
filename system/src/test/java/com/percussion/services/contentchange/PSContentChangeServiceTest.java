/*
 * Copyright 1999-2025 Percussion Software, Inc.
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
package com.percussion.services.contentchange;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.cms.PSEditorChangeEvent;
import com.percussion.services.contentchange.data.PSContentChangeEvent;
import com.percussion.services.contentchange.data.PSContentChangePK;
import com.percussion.services.contentchange.data.PSContentChangeType;
import com.percussion.services.contentchange.impl.PSContentChangeService;
import com.percussion.share.service.exception.PSDataServiceException;
import jakarta.persistence.EntityManager;
import java.lang.reflect.Field;
import java.util.List;
import org.hibernate.HibernateException;
import org.hibernate.Session;
import org.hibernate.query.MutationQuery;
import org.hibernate.query.Query;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Hermetic unit tests for {@link PSContentChangeService}. The Hibernate session is mocked so the
 * service's persistence interactions, result processing and handler management can be verified
 * without a live repository.
 */
public class PSContentChangeServiceTest {

  private EntityManager entityManager;
  private Session session;
  private PSContentChangeService service;

  @BeforeEach
  public void setUp() throws Exception {
    entityManager = mock(EntityManager.class);
    session = mock(Session.class);
    when(entityManager.unwrap(Session.class)).thenReturn(session);

    service = new PSContentChangeService();
    Field field = PSContentChangeService.class.getDeclaredField("entityManager");
    field.setAccessible(true);
    field.set(service, entityManager);
  }

  private static PSContentChangeEvent event(
      int contentId, long siteId, PSContentChangeType changeType) {
    PSContentChangeEvent event = new PSContentChangeEvent();
    event.setContentId(contentId);
    event.setSiteId(siteId);
    event.setChangeType(changeType);
    return event;
  }

  @Test
  public void contentChangedSavesNewEvent() throws Exception {
    PSContentChangeEvent event = event(1110, 1L, PSContentChangeType.PENDING_LIVE);
    when(session.get(eq(PSContentChangeEvent.class), any(PSContentChangePK.class)))
        .thenReturn(null);

    service.contentChanged(event);

    verify(session).merge(event);
  }

  @Test
  public void contentChangedSkipsExistingEvent() throws Exception {
    PSContentChangeEvent event = event(1110, 1L, PSContentChangeType.PENDING_LIVE);
    when(session.get(eq(PSContentChangeEvent.class), any(PSContentChangePK.class)))
        .thenReturn(event);

    service.contentChanged(event);

    verify(session, never()).merge(any(PSContentChangeEvent.class));
  }

  @Test
  public void contentChangedWrapsHibernateFailure() {
    PSContentChangeEvent event = event(1110, 1L, PSContentChangeType.PENDING_LIVE);
    when(session.get(eq(PSContentChangeEvent.class), any(PSContentChangePK.class)))
        .thenThrow(new HibernateException("db down"));

    PSDataServiceException ex =
        assertThrows(PSDataServiceException.class, () -> service.contentChanged(event));
    assertTrue(ex.getMessage().contains("Database error"));
  }

  @Test
  public void contentChangedRejectsNullEvent() {
    assertThrows(
        NullPointerException.class,
        () -> service.contentChanged((PSContentChangeEvent) null));
  }

  @Test
  @SuppressWarnings("unchecked")
  public void getChangedContentReturnsDistinctIds() {
    Query<Integer> query = mock(Query.class);
    when(session.createQuery(anyString(), eq(Integer.class))).thenReturn(query);
    when(query.setParameter(anyString(), any())).thenReturn(query);
    when(query.getResultList()).thenReturn(List.of(1110, 1110, 1112));

    List<Integer> result = service.getChangedContent(1L, PSContentChangeType.PENDING_LIVE);

    assertEquals(List.of(1110, 1112), result);
    verify(session)
        .createQuery(
            "SELECT ce.contentId FROM PSContentChangeEvent ce "
                + "WHERE ce.changeType = :changeType AND ce.siteId = :siteId",
            Integer.class);
    verify(query).setParameter("changeType", "PENDING_LIVE");
    verify(query).setParameter("siteId", 1L);
  }

  @Test
  public void getChangedContentReturnsEmptyOnHibernateFailure() {
    when(session.createQuery(anyString(), eq(Integer.class)))
        .thenThrow(new HibernateException("query failed"));

    assertTrue(service.getChangedContent(1L, PSContentChangeType.PENDING_LIVE).isEmpty());
  }

  @Test
  public void getChangedContentRejectsNullType() {
    assertThrows(NullPointerException.class, () -> service.getChangedContent(1L, null));
  }

  @Test
  public void deleteChangeEventsUsesScopedHql() {
    MutationQuery mutation = mock(MutationQuery.class);
    when(session.createMutationQuery(anyString())).thenReturn(mutation);
    when(mutation.setParameter(anyString(), any())).thenReturn(mutation);
    when(mutation.executeUpdate()).thenReturn(1);

    service.deleteChangeEvents(1L, 1110, PSContentChangeType.PENDING_LIVE);

    verify(session)
        .createMutationQuery(
            PSContentChangeService.DELETE_CHANGE_EVENTS_HQL + " AND siteId = :siteId");
    verify(mutation).setParameter("contentId", 1110);
    verify(mutation).setParameter("changeType", "PENDING_LIVE");
    verify(mutation).setParameter("siteId", 1L);
    verify(mutation).executeUpdate();
  }

  @Test
  public void deleteChangeEventsWithoutSiteOmitsSiteParameter() {
    MutationQuery mutation = mock(MutationQuery.class);
    when(session.createMutationQuery(anyString())).thenReturn(mutation);
    when(mutation.setParameter(anyString(), any())).thenReturn(mutation);
    when(mutation.executeUpdate()).thenReturn(1);

    service.deleteChangeEvents(-1L, 1110, PSContentChangeType.PENDING_STAGED);

    verify(session).createMutationQuery(PSContentChangeService.DELETE_CHANGE_EVENTS_HQL);
    verify(mutation).setParameter("contentId", 1110);
    verify(mutation).setParameter("changeType", "PENDING_STAGED");
    verify(mutation, never()).setParameter(eq("siteId"), any());
  }

  @Test
  public void deleteChangeEventsRejectsNullType() {
    assertThrows(
        NullPointerException.class, () -> service.deleteChangeEvents(1L, 1110, null));
  }

  @Test
  public void deleteChangeEventsForSiteUsesSiteHql() {
    MutationQuery mutation = mock(MutationQuery.class);
    when(session.createMutationQuery(anyString())).thenReturn(mutation);
    when(mutation.setParameter(anyString(), any())).thenReturn(mutation);
    when(mutation.executeUpdate()).thenReturn(2);

    service.deleteChangeEventsForSite(2L);

    verify(session).createMutationQuery(PSContentChangeService.DELETE_CHANGE_EVENTS_FOR_SITE_HQL);
    verify(mutation).setParameter("siteId", 2L);
    verify(mutation).executeUpdate();
  }

  @Test
  public void deleteChangeEventsForSiteAndTypeUsesScopedHql() {
    MutationQuery mutation = mock(MutationQuery.class);
    when(session.createMutationQuery(anyString())).thenReturn(mutation);
    when(mutation.setParameter(anyString(), any())).thenReturn(mutation);
    when(mutation.executeUpdate()).thenReturn(1);

    service.deleteChangeEventsForSite(2L, PSContentChangeType.PENDING_LIVE);

    verify(session)
        .createMutationQuery(PSContentChangeService.DELETE_CHANGE_EVENTS_FOR_SITE_TYPE_HQL);
    verify(mutation).setParameter("siteId", 2L);
    verify(mutation).setParameter("changeType", "PENDING_LIVE");
    verify(mutation).executeUpdate();
  }

  @Test
  public void deleteChangeEventsForSiteRejectsNullType() {
    assertThrows(
        NullPointerException.class, () -> service.deleteChangeEventsForSite(2L, null));
  }

  @Test
  public void handlerRegistrationIsDeduplicated() {
    IPSContentChangeHandler handler = mock(IPSContentChangeHandler.class);

    service.addContentChangeHandler(handler);
    service.addContentChangeHandler(handler);

    assertEquals(1, service.getContentChangeHandlers().size());
    assertTrue(service.getContentChangeHandlers().contains(handler));

    assertTrue(service.removeContentChangeHandler(handler));
    assertFalse(service.removeContentChangeHandler(handler));
    assertTrue(service.getContentChangeHandlers().isEmpty());

    assertThrows(NullPointerException.class, () -> service.addContentChangeHandler(null));
    assertThrows(NullPointerException.class, () -> service.removeContentChangeHandler(null));
  }

  @Test
  public void editorChangedInvokesHandlersAndIsolatesFailures() throws Exception {
    IPSContentChangeHandler failing = mock(IPSContentChangeHandler.class);
    IPSContentChangeHandler healthy = mock(IPSContentChangeHandler.class);
    doThrow(new RuntimeException("handler failed"))
        .when(failing)
        .handleEvent(any(PSEditorChangeEvent.class));
    service.addContentChangeHandler(failing);
    service.addContentChangeHandler(healthy);

    PSEditorChangeEvent event = mock(PSEditorChangeEvent.class);
    service.editorChanged(event);

    verify(failing).handleEvent(event);
    verify(healthy).handleEvent(event);
    assertThrows(NullPointerException.class, () -> service.editorChanged(null));
  }
}
