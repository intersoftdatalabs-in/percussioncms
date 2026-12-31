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
package com.percussion.services.linkmanagement;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mockStatic;

import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.services.guidmgr.PSGuidManagerLocator;
import com.percussion.services.linkmanagement.data.PSManagedLink;
import com.percussion.testing.hermetic.PSHermeticH2SpringTestSupport;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Hermetic restoration of the archived live-DB managed-link DAO test (#9669).
 *
 * <p>The original class resolved {@link IPSManagedLinkDao} through {@code
 * PSManagedLinkDaoLocator} against a live CMS database. It now runs against the seeded
 * H2/Spring harness: the transactional {@code sys_managedLinkDao} bean persists links through
 * real Hibernate/JPA over H2, and the GUID-manager locator is stubbed to the harness GUID
 * manager so link ids come from the harness sequence.
 *
 * @author JaySeletz
 */
public class PSManagedLinkDaoTest extends PSHermeticH2SpringTestSupport {
  private IPSManagedLinkDao m_dao;
  private Set<PSManagedLink> m_savedLinks;
  private MockedStatic<PSGuidManagerLocator> m_guidLocator;

  @BeforeEach
  public void setUp() throws Exception {
    m_guidLocator = mockStatic(PSGuidManagerLocator.class);
    m_guidLocator.when(PSGuidManagerLocator::getGuidMgr).thenReturn(bean(IPSGuidManager.class));
    m_dao = bean(IPSManagedLinkDao.class);
    m_savedLinks = new HashSet<PSManagedLink>();
  }

  @AfterEach
  public void tearDown() throws Exception {
    try {
      // delete all links we created that still exist
      for (PSManagedLink link : m_savedLinks) {
        if (m_dao.findLinkByLinkId(link.getLinkId()).isPresent()) {
          m_dao.deleteLink(link);
        }
      }
    } finally {
      if (m_guidLocator != null) {
        m_guidLocator.close();
      }
    }
  }

  @Test
  public void testCreateLink() throws Exception {
    int parentId = 1;
    int parentRev = 1;
    int childId = 2;
    String anchor = "TARGET";

    PSManagedLink link = m_dao.createLink(parentId, parentRev, childId, anchor);
    assertNotNull(link);
    assertEquals(parentId, link.getParentId());
    assertEquals(parentRev, link.getParentRevision());
    assertEquals(childId, link.getChildId());
    assertEquals(-1L, link.getLinkId());
  }

  @Test
  public void testSaveLink() throws Exception {
    int parentId = 1;
    int parentRev = 1;
    int childId = 2;

    PSManagedLink link = createLink(parentId, parentRev, childId);

    PSManagedLink found = m_dao.findLinkByLinkId(link.getLinkId()).orElseThrow();
    assertNotNull(found);
    assertEquals(link.getLinkId(), found.getLinkId());
    assertEquals(link.getParentId(), found.getParentId());
    assertEquals(link.getParentRevision(), found.getParentRevision());
    assertEquals(link.getChildId(), found.getChildId());
  }

  private PSManagedLink createLink(int parentId, int parentRev, int childId) throws Exception {
    PSManagedLink link = m_dao.createLink(parentId, parentRev, childId, null);
    m_dao.saveLink(link);
    m_savedLinks.add(link);
    assertTrue(link.getLinkId() != -1);
    return link;
  }

  @Test
  public void testFindLinksByParent() throws Exception {
    int parentId1 = 1;
    int parentRev1 = 1;
    int childId = 2;
    List<Long> parent1LinkIds = new ArrayList<Long>();

    while (childId < 10) {
      parent1LinkIds.add(createLink(parentId1, parentRev1, childId++).getLinkId());
    }

    int parentId2 = 2;
    int parentRev2 = 2;
    childId = 5;
    List<Long> parent2LinkIds = new ArrayList<Long>();
    while (childId < 15) {
      parent2LinkIds.add(createLink(parentId2, parentRev2, childId++).getLinkId());
    }

    List<Long> foundLinkIds = new ArrayList<Long>();
    List<PSManagedLink> foundLinks = m_dao.findLinksByParentId(parentId1);
    for (PSManagedLink link : foundLinks) {
      assertEquals(parentId1, link.getParentId());
      foundLinkIds.add(link.getLinkId());
    }
    assertEquals(parent1LinkIds.size(), foundLinkIds.size());
    assertTrue(foundLinkIds.containsAll(parent1LinkIds));

    foundLinkIds.clear();
    foundLinks = m_dao.findLinksByParentId(parentId2);
    for (PSManagedLink link : foundLinks) {
      assertEquals(parentId2, link.getParentId());
      foundLinkIds.add(link.getLinkId());
    }
    assertEquals(parent2LinkIds.size(), foundLinkIds.size());
    assertTrue(foundLinkIds.containsAll(parent2LinkIds));
  }

  @Test
  public void testDeleteLink() throws Exception {
    int parentId = 1;
    int parentRev = 1;
    int childId = 11;
    List<PSManagedLink> links = new ArrayList<PSManagedLink>();

    while (parentId < 10) {
      links.add(createLink(parentId++, parentRev, childId++));
    }

    for (PSManagedLink link : links) {
      assertTrue(m_dao.findLinkByLinkId(link.getLinkId()).isPresent());
      m_dao.deleteLink(link);
      assertFalse(m_dao.findLinkByLinkId(link.getLinkId()).isPresent());
    }
  }

  @Test
  public void testDeleteDetachedLinksInNewTransaction() throws Exception {
    PSManagedLink link1 = createLink(77, 1, 20);
    PSManagedLink link2 = createLink(77, 1, 21);

    List<PSManagedLink> detached = m_dao.findLinksByParentId(77);
    assertEquals(2, detached.size());

    m_dao.deleteLinksInNewTransaction(detached);

    assertFalse(m_dao.findLinkByLinkId(link1.getLinkId()).isPresent());
    assertFalse(m_dao.findLinkByLinkId(link2.getLinkId()).isPresent());
  }

  public void setLinkDao(IPSManagedLinkDao dao) {
    m_dao = dao;
  }
}
