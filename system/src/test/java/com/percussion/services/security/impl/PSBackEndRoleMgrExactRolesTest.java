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

package com.percussion.services.security.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.design.objectstore.PSSubject;
import com.percussion.services.security.data.PSBackEndRole;
import com.percussion.services.security.data.PSBackEndSubject;
import jakarta.persistence.EntityManager;
import java.lang.reflect.Field;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import org.hibernate.Session;
import org.hibernate.query.Query;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Exact subject-role lookup used by SAML login role mapping (#8980): literal (non-LIKE) subject
 * equality so wildcard or substring names cannot inherit another account's roles.
 */
@Tag("UnitTest")
class PSBackEndRoleMgrExactRolesTest {

  @Test
  void exactRolesQueryUsesLiteralLowercaseEqualityAndSubjectType() throws Exception {
    PSBackEndSubject subject = subject("alice", "Editor", "Viewer");
    PSBackEndRoleMgr mgr = new PSBackEndRoleMgr();
    EntityManager em = mock(EntityManager.class);
    Session session = mock(Session.class);
    @SuppressWarnings("unchecked")
    Query<PSBackEndSubject> query = mock(Query.class);
    Field field = PSBackEndRoleMgr.class.getDeclaredField("entityManager");
    field.setAccessible(true);
    field.set(mgr, em);
    when(em.unwrap(Session.class)).thenReturn(session);
    when(session.createQuery(contains("lower(s.name) = :name"), eq(PSBackEndSubject.class)))
        .thenReturn(query);
    when(query.setParameter(anyString(), any())).thenReturn(query);
    when(query.list()).thenReturn(List.of(subject));

    List<String> roles = mgr.getExactRhythmyxRoles("  Alice ", PSSubject.SUBJECT_TYPE_USER);

    assertEquals(List.of("Editor", "Viewer"), roles);
    verify(query).setParameter("name", "alice");
    verify(query).setParameter("type", PSSubject.SUBJECT_TYPE_USER);
    assertTrue(mgr.getExactRhythmyxRoles("  ", PSSubject.SUBJECT_TYPE_USER).isEmpty());
  }

  @Test
  void exactRolesQueryOmitsTypePredicateWhenSubjectTypeIsZero() throws Exception {
    PSBackEndRoleMgr mgr = new PSBackEndRoleMgr();
    EntityManager em = mock(EntityManager.class);
    Session session = mock(Session.class);
    @SuppressWarnings("unchecked")
    Query<PSBackEndSubject> query = mock(Query.class);
    Field field = PSBackEndRoleMgr.class.getDeclaredField("entityManager");
    field.setAccessible(true);
    field.set(mgr, em);
    when(em.unwrap(Session.class)).thenReturn(session);
    when(session.createQuery("from PSBackEndSubject s where lower(s.name) = :name", PSBackEndSubject.class))
        .thenReturn(query);
    when(query.setParameter(anyString(), any())).thenReturn(query);
    PSBackEndSubject bob = subject("bob", "Admin");
    when(query.list()).thenReturn(List.of(bob));

    List<String> roles = mgr.getExactRhythmyxRoles("bob", 0);

    assertEquals(List.of("Admin"), roles);
    verify(query).setParameter("name", "bob");
  }

  @Test
  void rolesFromSubjectsDeduplicatesAndSkipsNullsAndBlanks() {
    PSBackEndSubject missingRoles = mock(PSBackEndSubject.class);
    PSBackEndSubject blankRole = subject("alice", " ", null, "Editor");
    PSBackEndSubject duplicateRole = subject("alice", "Editor");

    List<String> roles =
        PSBackEndRoleMgr.rolesFromSubjects(
            Arrays.asList(null, missingRoles, blankRole, duplicateRole));

    assertEquals(List.of("Editor"), roles);
    assertTrue(PSBackEndRoleMgr.rolesFromSubjects(null).isEmpty());
  }

  private static PSBackEndSubject subject(String name, String... roleNames) {
    PSBackEndSubject subject = mock(PSBackEndSubject.class);
    LinkedHashSet<PSBackEndRole> roles = new LinkedHashSet<>();
    for (String roleName : roleNames) {
      PSBackEndRole role = mock(PSBackEndRole.class);
      when(role.getName()).thenReturn(roleName);
      roles.add(role);
    }
    when(subject.getName()).thenReturn(name);
    when(subject.getRoles()).thenReturn(roles);
    return subject;
  }
}
