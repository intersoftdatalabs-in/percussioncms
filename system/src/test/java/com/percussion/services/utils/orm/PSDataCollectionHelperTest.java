/*
 * Copyright 1999-2025 Percussion Software, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 *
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
package com.percussion.services.utils.orm;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mockStatic;

import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.services.guidmgr.PSGuidManagerLocator;
import com.percussion.services.utils.orm.data.PSTempId;
import com.percussion.testing.hermetic.PSHermeticH2SpringTestSupport;
import com.percussion.utils.timing.PSStopwatch;
import jakarta.persistence.EntityManagerFactory;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Root;
import java.util.ArrayList;
import java.util.List;
import org.hibernate.Session;
import org.hibernate.SessionFactory;
import org.hibernate.Transaction;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Hermetic restoration of the archived Batch-3 live-DB test (#9451).
 *
 * <p>The original class looked up the {@code sys_sessionFactory} Spring bean from a live server
 * context. It now runs against the seeded H2/Spring harness: the Hibernate {@link SessionFactory}
 * comes from the hermetic entity manager, and the GUID-manager locator is stubbed to the harness
 * GUID manager so temp id-set ids are deterministic. The production {@link
 * PSDataCollectionHelper} persistence path (stateless inserts, criteria query, HQL clear) is
 * exercised for real against H2.
 */
public class PSDataCollectionHelperTest extends PSHermeticH2SpringTestSupport {
  /** Test temp id-set creation (including duplicate ids, RX-11516), queries and clearing. */
  @Test
  public void testCreateIdSet() {
    SessionFactory sf = bean(EntityManagerFactory.class).unwrap(SessionFactory.class);
    IPSGuidManager guidManager = bean(IPSGuidManager.class);

    List<Long> ids = new ArrayList<Long>();
    for (long i = 0; i < 1000; i++) {
      ids.add(i);
    }
    // Add a few dups to test for RX-11516
    for (long i = 1; i < 5; i++) {
      ids.add(i);
    }

    try (MockedStatic<PSGuidManagerLocator> guidLocator = mockStatic(PSGuidManagerLocator.class);
        Session s = sf.openSession()) {
      guidLocator.when(PSGuidManagerLocator::getGuidMgr).thenReturn(guidManager);

      PSStopwatch sw = new PSStopwatch();
      sw.start();
      long idset1 = PSDataCollectionHelper.createIdSet(s, ids);
      sw.stop();
      long idset2 = PSDataCollectionHelper.createIdSet(s, ids);
      long idset3 = PSDataCollectionHelper.createIdSet(s, ids);
      long idset4 = PSDataCollectionHelper.createIdSet(s, ids);
      assertTrue(idset1 != idset2 && idset2 != idset3 && idset3 != idset4);

      // Check contents
      CriteriaBuilder builder = s.getCriteriaBuilder();
      CriteriaQuery<PSTempId> criteria = builder.createQuery(PSTempId.class);
      Root<PSTempId> critRoot = criteria.from(PSTempId.class);
      criteria.where(builder.equal(critRoot.get("pk").get("id"), idset1));
      List<PSTempId> results = s.createQuery(criteria).getResultList();
      assertEquals(ids.size(), results.size());

      ids.clear();
      for (long i = 0; i < 10000; i++) {
        ids.add(i);
      }
      long idset5 = PSDataCollectionHelper.createIdSet(s, ids);

      // Check contents
      criteria = builder.createQuery(PSTempId.class);
      Root<PSTempId> crit = criteria.from(PSTempId.class);
      criteria.where(builder.equal(crit.get("pk").get("id"), idset5));
      results = s.createQuery(criteria).getResultList();
      assertEquals(ids.size(), results.size());

      // Clear all five sets
      Transaction tx = s.beginTransaction();
      try {
        PSDataCollectionHelper.clearIdSet(s, idset1);
        PSDataCollectionHelper.clearIdSet(s, idset2);
        PSDataCollectionHelper.clearIdSet(s, idset3);
        PSDataCollectionHelper.clearIdSet(s, idset4);
        PSDataCollectionHelper.clearIdSet(s, idset5);
        tx.commit();
      } catch (RuntimeException e) {
        tx.rollback();
        throw e;
      }

      // Cleared sets no longer return rows
      criteria = builder.createQuery(PSTempId.class);
      Root<PSTempId> cleared = criteria.from(PSTempId.class);
      criteria.where(builder.equal(cleared.get("pk").get("id"), idset1));
      assertTrue(s.createQuery(criteria).getResultList().isEmpty());
      criteria = builder.createQuery(PSTempId.class);
      Root<PSTempId> clearedLast = criteria.from(PSTempId.class);
      criteria.where(builder.equal(clearedLast.get("pk").get("id"), idset5));
      assertTrue(s.createQuery(criteria).getResultList().isEmpty());
    }
  }
}
