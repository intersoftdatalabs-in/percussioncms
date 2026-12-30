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
package com.percussion.services.ui.data;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mockStatic;

import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.services.guidmgr.PSGuidManagerLocator;
import com.percussion.services.ui.IPSUiService;
import com.percussion.testing.hermetic.PSHermeticH2SpringTestSupport;
import com.percussion.utils.guid.IPSGuid;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Hermetic restoration of the archived Batch-3 live-DB test (#9451).
 *
 * <p>The original class resolved {@link IPSUiService} through {@code PSUiServiceLocator} against a
 * live CMS database. It now runs against the seeded H2/Spring harness: the transactional {@code
 * sys_uiService} bean persists hierarchy nodes and properties through real Hibernate/JPA over H2,
 * and the GUID-manager locator is stubbed to the harness GUID manager. The archived test also
 * asserted the child node's {@code grade} property without ever adding it, so the property is
 * seeded here before the first save as the original intended.
 */
public class PSHierarchyNodeTest extends PSHermeticH2SpringTestSupport {
  /** Tests the CRUD functionality for hierarchy nodes. */
  @Test
  public void testCRUD() throws Exception {
    IPSUiService service = bean(IPSUiService.class);
    IPSGuidManager guidManager = bean(IPSGuidManager.class);

    try (MockedStatic<PSGuidManagerLocator> guidLocator = mockStatic(PSGuidManagerLocator.class)) {
      guidLocator.when(PSGuidManagerLocator::getGuidMgr).thenReturn(guidManager);

      // create and save eiger folder
      PSHierarchyNode eiger =
          service.createHierarchyNode("eiger", null, PSHierarchyNode.NodeType.FOLDER);
      eiger.addProperty("kanton", "wallis");
      service.saveHierarchyNode(eiger);
      List<PSHierarchyNode> nodes = service.findHierarchyNodes("eiger", Optional.empty());
      assertEquals(1, nodes.size());
      assertEquals("wallis", nodes.get(0).getProperty("kanton"));

      // update a eiger property
      eiger.addProperty("kanton", "berner oberland");
      service.saveHierarchyNode(eiger);
      nodes = service.findHierarchyNodes("eiger", Optional.<PSHierarchyNode.NodeType>empty());
      assertEquals(1, nodes.size());
      assertEquals("berner oberland", nodes.get(0).getProperty("kanton"));

      // create and save child eigernordwand with its grade property
      PSHierarchyNode eigerNordwand =
          service.createHierarchyNode(
              "eigernordwand", eiger.getGUID(), PSHierarchyNode.NodeType.PLACEHOLDER);
      eigerNordwand.addProperty("grade", "difficult");
      service.saveHierarchyNode(eigerNordwand);
      nodes =
          service.findHierarchyNodes("eigernordwand", Optional.<PSHierarchyNode.NodeType>empty());
      assertEquals(1, nodes.size());
      assertEquals("difficult", nodes.get(0).getProperty("grade"));

      // remove property from eigernordwand
      eigerNordwand.removeProperty("grade");
      service.saveHierarchyNode(eigerNordwand);
      nodes = service.findHierarchyNodes("eigernordwand", Optional.empty());
      assertEquals(1, nodes.size());
      assertNull(nodes.get(0).getProperty("grade"));

      // create and save jungfrau folder
      PSHierarchyNode jungfrau =
          service.createHierarchyNode("jungfrau", null, PSHierarchyNode.NodeType.FOLDER);
      jungfrau.addProperty("kanton", "berner oberland");
      service.saveHierarchyNode(jungfrau);
      nodes = service.findHierarchyNodes("jungfrau", Optional.empty());
      assertEquals(1, nodes.size());
      assertEquals("berner oberland", nodes.get(0).getProperty("kanton"));

      // move child eigernordwand from eiger to jungfrau
      List<IPSGuid> moveIds = new ArrayList<IPSGuid>();
      moveIds.add(eigerNordwand.getGUID());
      service.moveChildren(eiger.getGUID(), jungfrau.getGUID(), moveIds);
      assertTrue(
          service
              .findHierarchyNodes("eigernordwand", eiger.getGUID(), (PSHierarchyNode.NodeType) null)
              .isEmpty());
      assertTrue(
          !service
              .findHierarchyNodes(
                  "eigernordwand", jungfrau.getGUID(), (PSHierarchyNode.NodeType) null)
              .isEmpty());

      // remove child eigernordwand from jungfrau
      service.removeChildren(jungfrau.getGUID(), moveIds);
      assertTrue(
          service
              .findHierarchyNodes(
                  "eigernordwand", jungfrau.getGUID(), (PSHierarchyNode.NodeType) null)
              .isEmpty());

      // add jungfrau to eiger
      jungfrau.setParentId(eiger.getGUID());
      service.saveHierarchyNode(jungfrau);

      // remove parent with all children
      service.deleteHierarchyNode(eiger.getGUID());
      nodes = service.findHierarchyNodes("eiger", Optional.empty());
      assertEquals(0, nodes.size());
      nodes = service.findHierarchyNodes("jungfrau", Optional.empty());
      assertEquals(0, nodes.size());
    }
  }
}
