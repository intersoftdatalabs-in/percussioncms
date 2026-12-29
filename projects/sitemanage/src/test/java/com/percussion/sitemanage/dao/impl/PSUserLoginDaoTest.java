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

package com.percussion.sitemanage.dao.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.share.dao.IPSGenericDao;
import com.percussion.user.data.PSUserLogin;
import jakarta.persistence.EntityManager;
import jakarta.persistence.TypedQuery;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Order;
import jakarta.persistence.criteria.Path;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import java.lang.reflect.Field;
import java.util.List;
import org.hibernate.HibernateException;
import org.hibernate.Session;
import org.hibernate.query.criteria.HibernateCriteriaBuilder;
import org.hibernate.query.criteria.JpaCriteriaQuery;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;

/**
 * Hermetic restoration of the {@code Disabled} live-DB integration test (#9282 Batch E). The
 * original class extended JUnit 4 transactional Spring test support, asserted through a live
 * {@code JdbcTemplate} against a real {@code userlogin} table, and had no surviving Spring
 * context wiring — it could not run outside a provisioned CMS database. The same five operations
 * (create/find/findAll/save/delete) plus the newer {@code remove}/{@code findByName} contracts are
 * now pinned against a mocked Hibernate {@link Session}/{@link EntityManager}: entity lookups,
 * merge-vs-save-not-found behavior, flush-in-finally, criteria query wiring, and Hibernate
 * failure wrapping. Renamed from {@code PSUserLoginDaoTestIntegration} to {@code PSUserLoginDaoTest}
 * so Surefire's {@code *Test.java} discovery includes it in normal builds (the old name only
 * ran under an explicit {@code -Dtest} filter). No database, container, or silent deletion: every
 * original assertion theme (row present/absent, password updated, listing contains the login) is
 * preserved hermetically.
 */
@Tag("UnitTest")
class PSUserLoginDaoTest {

  @Mock private EntityManager entityManager;
  @Mock private Session session;
  @Mock private HibernateCriteriaBuilder criteriaBuilder;
  @Mock private JpaCriteriaQuery<PSUserLogin> criteriaQuery;
  @Mock private org.hibernate.query.criteria.JpaRoot<PSUserLogin> root;
  @Mock private TypedQuery<PSUserLogin> typedQuery;

  private PSUserLoginDao dao;

  @BeforeEach
  void setUp() throws Exception {
    MockitoAnnotations.openMocks(this);
    dao = new PSUserLoginDao();
    Field field = PSUserLoginDao.class.getDeclaredField("entityManager");
    field.setAccessible(true);
    field.set(dao, entityManager);

    when(entityManager.unwrap(Session.class)).thenReturn(session);
  }

  private static PSUserLogin login(String userid, String password) {
    PSUserLogin login = new PSUserLogin();
    login.setUserid(userid);
    login.setPassword(password);
    return login;
  }

  @Test
  void findReturnsLoginById() throws Exception {
    PSUserLogin stored = login("xyzzy", "demo");
    when(session.find(PSUserLogin.class, "xyzzy")).thenReturn(stored);

    PSUserLogin found = dao.find("xyzzy");
    assertSame(stored, found);
    assertEquals("xyzzy", found.getUserid());
    assertEquals("demo", found.getPassword());
  }

  @Test
  void findReturnsNullWhenNoSuchUser() throws Exception {
    when(session.find(PSUserLogin.class, "ghost")).thenReturn(null);
    assertNull(dao.find("ghost"));
  }

  @Test
  void findWrapsHibernateFailureAsLoadException() {
    when(session.find(PSUserLogin.class, "xyzzy")).thenThrow(new HibernateException("db down"));
    var ex = assertThrows(IPSGenericDao.LoadException.class, () -> dao.find("xyzzy"));
    assertTrue(ex.getMessage().contains("db down"), ex.getMessage());
  }

  @Test
  void createPersistsAndFlushes() throws Exception {
    PSUserLogin login = login("xyzzy", "demo");
    assertSame(login, dao.create(login));
    verify(session).persist(login);
    verify(session).flush();
  }

  @Test
  void createWrapsHibernateFailureAsSaveExceptionButStillFlushes() {
    PSUserLogin login = login("xyzzy", "demo");
    doThrow(new HibernateException("duplicate key")).when(session).persist(login);
    var ex = assertThrows(IPSGenericDao.SaveException.class, () -> dao.create(login));
    assertTrue(ex.getMessage().contains("duplicate key"), ex.getMessage());
    verify(session).flush();
  }

  @Test
  void saveUpdatesPasswordOnStoredLoginAndMerges() throws Exception {
    PSUserLogin stored = login("xyzzy", "demo");
    when(session.find(PSUserLogin.class, "xyzzy")).thenReturn(stored);

    PSUserLogin update = login("xyzzy", "demo2");
    assertSame(update, dao.save(update));
    assertEquals("demo2", stored.getPassword());
    verify(session).merge(stored);
    verify(session).flush();
  }

  @Test
  void saveRejectsNonExistentUser() {
    when(session.find(PSUserLogin.class, "ghost")).thenReturn(null);
    var ex =
        assertThrows(
            IPSGenericDao.SaveException.class, () -> dao.save(login("ghost", "demo2")));
    assertTrue(ex.getMessage().contains("ghost"), ex.getMessage());
    verify(session, never()).merge(any(PSUserLogin.class));
  }

  @Test
  void deleteRemovesExistingLoginAndFlushes() throws Exception {
    PSUserLogin stored = login("xyzzy", "demo");
    when(session.find(PSUserLogin.class, "xyzzy")).thenReturn(stored);

    dao.delete("xyzzy");
    verify(session).remove(stored);
    verify(session).flush();
  }

  @Test
  void deleteIsNoOpWhenUserDoesNotExist() throws Exception {
    when(session.find(PSUserLogin.class, "ghost")).thenReturn(null);
    dao.delete("ghost");
    verify(session, never()).remove(any(PSUserLogin.class));
    verify(session).flush();
  }

  @Test
  void removeByObjectDelegatesToUseridAndRejectsNull() throws Exception {
    PSUserLogin stored = login("xyzzy", "demo");
    when(session.find(PSUserLogin.class, "xyzzy")).thenReturn(stored);
    dao.remove(stored);
    verify(session).remove(stored);

    assertThrows(IllegalArgumentException.class, () -> dao.remove((PSUserLogin) null));
  }

  @Test
  void findAllOrdersByUseridAndReturnsList() throws Exception {
    PSUserLogin a = login("abc", "pw1");
    PSUserLogin b = login("xyzzy", "demo");
    stubCriteriaQuery(List.of(a, b));
    doReturn(mock(org.hibernate.query.criteria.JpaPath.class)).when(root).get("userid");
    when(criteriaBuilder.asc(any(jakarta.persistence.criteria.Expression.class)))
        .thenReturn(mock(org.hibernate.query.criteria.JpaOrder.class));

    assertEquals(List.of(a, b), dao.findAll());
    verify(criteriaQuery).orderBy(any(Order.class));
  }

  @Test
  void findByNameLowercasesBothSidesOfComparison() throws Exception {
    PSUserLogin a = login("xyzzy", "demo");
    stubCriteriaQuery(List.of(a));
    doReturn(mock(org.hibernate.query.criteria.JpaPath.class)).when(root).get("userid");
    when(criteriaBuilder.lower(any(jakarta.persistence.criteria.Expression.class)))
        .thenReturn(mock(org.hibernate.query.criteria.JpaFunction.class));
    when(criteriaBuilder.equal(any(), anyString()))
        .thenReturn(mock(org.hibernate.query.criteria.JpaPredicate.class));

    assertEquals(List.of(a), dao.findByName("XYZZY"));
    verify(criteriaBuilder).equal(any(), org.mockito.ArgumentMatchers.eq("xyzzy"));
  }

  @SuppressWarnings("unchecked")
  private void stubCriteriaQuery(List<PSUserLogin> results) {
    when(session.getCriteriaBuilder()).thenReturn(criteriaBuilder);
    doReturn(criteriaQuery).when(criteriaBuilder).createQuery(PSUserLogin.class);
    doReturn(root).when(criteriaQuery).from(PSUserLogin.class);
    when(entityManager.createQuery(any(CriteriaQuery.class))).thenReturn(typedQuery);
    when(typedQuery.getResultList()).thenReturn(results);
  }
}
