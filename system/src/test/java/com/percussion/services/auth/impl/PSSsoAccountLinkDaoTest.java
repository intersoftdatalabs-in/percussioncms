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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;

/**
 * Failure contract for the DB-backed SSO account-link store (#9706): a genuine store outage
 * propagates (callers fail closed) instead of being swallowed into an empty/false result that
 * could look like "not linked" on a healthy database.
 */
class PSSsoAccountLinkDaoTest {

  private static PSSsoAccountLinkDao daoWithOutage() {
    PlatformTransactionManager tm = mock(PlatformTransactionManager.class);
    when(tm.getTransaction(any(TransactionDefinition.class)))
        .thenThrow(new IllegalStateException("database unavailable"));
    PSSsoAccountLinkDao dao = new PSSsoAccountLinkDao();
    dao.setEntityManager(mock(EntityManager.class));
    dao.setTransactionManager(tm);
    return dao;
  }

  @Test
  void storeOutagePropagatesOnFindLink() {
    PSSsoAccountLinkDao dao = daoWithOutage();
    assertThrows(IllegalStateException.class, () -> dao.findLink("corp", "sub-1"));
  }

  @Test
  void storeOutagePropagatesOnLink() {
    PSSsoAccountLinkDao dao = daoWithOutage();
    IllegalStateException ex =
        assertThrows(
            IllegalStateException.class, () -> dao.link("corp", "OIDC", "sub-1", "alice"));
    assertEquals("database unavailable", ex.getMessage());
  }

  @Test
  void storeOutagePropagatesOnUnlinkAndCount() {
    PSSsoAccountLinkDao dao = daoWithOutage();
    assertThrows(IllegalStateException.class, () -> dao.unlink("alice", "corp", "sub-1"));
    assertThrows(IllegalStateException.class, dao::linkCount);
  }
}
