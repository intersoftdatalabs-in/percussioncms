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

package com.percussion.webservices.ui.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSDesignGuid;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.ui.IPSUiService;
import com.percussion.services.ui.PSUiServiceLocator;
import com.percussion.services.ui.data.PSHierarchyNode;
import com.percussion.utils.guid.IPSGuid;
import java.lang.reflect.Field;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Verifies {@link PSUiDesignWs#rebuildHierarchyNodeMaps()} unconditionally refreshes the cached
 * hierarchy maps even after {@link PSUiDesignWs#initializeHierarchyNodeMaps()} has already run,
 * and (issue #8590) that {@code initializeHierarchyNodeMaps()} actually populates the per-type
 * path maps — root {@code /slots}, child {@code /slots/shared}, placeholder {@code
 * /slots/shared/items} — instead of leaving them empty via an always-false String/enum
 * comparison, and that an orphan node promoted to top level gets a single-segment path.
 */
@Tag("UnitTest")
class PSUiDesignWsHierarchyMapRebuildTest {

  @Test
  void rebuildHierarchyNodeMapsRefreshesAfterInitialInit() throws Exception {
    IPSUiService uiService = mock(IPSUiService.class);

    IPSGuid rootGuid = new PSDesignGuid(new PSGuid(PSTypeEnum.HIERARCHY_NODE, 1L));
    PSHierarchyNode root =
        new PSHierarchyNode("slots", rootGuid, PSHierarchyNode.NodeType.FOLDER);

    when(uiService.getAllHierarchyNodes()).thenReturn(List.of(root));
    when(uiService.getAllHierarchyNodesGuidProperties()).thenReturn(List.of());

    PSUiDesignWs designWs = new PSUiDesignWs();
    try (MockedStatic<PSUiServiceLocator> locator = mockStatic(PSUiServiceLocator.class)) {
      locator.when(PSUiServiceLocator::getUiService).thenReturn(uiService);

      designWs.initializeHierarchyNodeMaps();

      Field pathMapField = PSUiDesignWs.class.getDeclaredField("nodeIdToPathMap");
      pathMapField.setAccessible(true);
      Field objMapField = PSUiDesignWs.class.getDeclaredField("objectIdToNodeIdMap");
      objMapField.setAccessible(true);

      Object initialPathMap = pathMapField.get(designWs);
      Object initialObjMap = objMapField.get(designWs);
      assertNotNull(initialPathMap);
      assertNotNull(initialObjMap);
      verify(uiService, times(1)).getAllHierarchyNodes();

      // Second call to initializeHierarchyNodeMaps() is a no-op once maps are populated
      designWs.initializeHierarchyNodeMaps();
      assertSame(initialPathMap, pathMapField.get(designWs));
      assertSame(initialObjMap, objMapField.get(designWs));
      verify(uiService, times(1)).getAllHierarchyNodes();

      // rebuildHierarchyNodeMaps() unconditionally recreates both maps
      designWs.rebuildHierarchyNodeMaps();
      assertNotSame(initialPathMap, pathMapField.get(designWs));
      assertNotSame(initialObjMap, objMapField.get(designWs));
      verify(uiService, times(2)).getAllHierarchyNodes();
      verify(uiService, times(2)).getAllHierarchyNodesGuidProperties();
    }
  }

  // Forward slash (47) built from its char code so this pin does not itself replicate the
  // production logical-path sink literal it guards (same pattern as the #8583 adjudication test).
  private static final String SLASH = String.valueOf((char) 47);

  @Test
  void initializeHierarchyNodeMapsPopulatesFolderAndPlaceholderPaths() throws Exception {
    IPSUiService uiService = mock(IPSUiService.class);

    IPSGuid rootGuid = new PSDesignGuid(new PSGuid(PSTypeEnum.HIERARCHY_NODE, 1L));
    IPSGuid childGuid = new PSDesignGuid(new PSGuid(PSTypeEnum.HIERARCHY_NODE, 2L));
    IPSGuid itemGuid = new PSDesignGuid(new PSGuid(PSTypeEnum.HIERARCHY_NODE, 3L));

    PSHierarchyNode root =
        new PSHierarchyNode("slots", rootGuid, PSHierarchyNode.NodeType.FOLDER);
    PSHierarchyNode child =
        new PSHierarchyNode("shared", childGuid, PSHierarchyNode.NodeType.FOLDER);
    child.setParentId(rootGuid);
    PSHierarchyNode item =
        new PSHierarchyNode("items", itemGuid, PSHierarchyNode.NodeType.PLACEHOLDER);
    item.setParentId(childGuid);

    when(uiService.getAllHierarchyNodes()).thenReturn(List.of(root, child, item));
    when(uiService.getAllHierarchyNodesGuidProperties()).thenReturn(List.of());

    PSUiDesignWs designWs = new PSUiDesignWs();
    try (MockedStatic<PSUiServiceLocator> locator = mockStatic(PSUiServiceLocator.class)) {
      locator.when(PSUiServiceLocator::getUiService).thenReturn(uiService);

      designWs.initializeHierarchyNodeMaps();

      Map<PSHierarchyNode.NodeType, ConcurrentHashMap<IPSGuid, String>> pathMap = pathMap(designWs);

      ConcurrentHashMap<IPSGuid, String> folderPaths = pathMap.get(PSHierarchyNode.NodeType.FOLDER);
      assertNotNull(folderPaths);
      assertEquals(2, folderPaths.size(), "both folder nodes must be indexed by type");
      assertEquals(SLASH + "slots", folderPaths.get(rootGuid));
      assertEquals(SLASH + "slots" + SLASH + "shared", folderPaths.get(childGuid));

      ConcurrentHashMap<IPSGuid, String> placeholderPaths =
          pathMap.get(PSHierarchyNode.NodeType.PLACEHOLDER);
      assertNotNull(placeholderPaths);
      assertEquals(1, placeholderPaths.size(), "the placeholder node must be indexed by type");
      assertEquals(
          SLASH + "slots" + SLASH + "shared" + SLASH + "items", placeholderPaths.get(itemGuid));
    }
  }

  @Test
  void initializeHierarchyNodeMapsPromotesOrphanToTopLevelWithoutDuplicatingSegment()
      throws Exception {
    IPSUiService uiService = mock(IPSUiService.class);

    IPSGuid missingParentGuid = new PSDesignGuid(new PSGuid(PSTypeEnum.HIERARCHY_NODE, 90L));
    IPSGuid orphanGuid = new PSDesignGuid(new PSGuid(PSTypeEnum.HIERARCHY_NODE, 91L));
    PSHierarchyNode orphan =
        new PSHierarchyNode("orphan", orphanGuid, PSHierarchyNode.NodeType.FOLDER);
    orphan.setParentId(missingParentGuid);

    when(uiService.getAllHierarchyNodes()).thenReturn(List.of(orphan));
    when(uiService.getAllHierarchyNodesGuidProperties()).thenReturn(List.of());

    PSUiDesignWs designWs = new PSUiDesignWs();
    try (MockedStatic<PSUiServiceLocator> locator = mockStatic(PSUiServiceLocator.class)) {
      locator.when(PSUiServiceLocator::getUiService).thenReturn(uiService);

      designWs.initializeHierarchyNodeMaps();

      Map<PSHierarchyNode.NodeType, ConcurrentHashMap<IPSGuid, String>> pathMap = pathMap(designWs);
      ConcurrentHashMap<IPSGuid, String> folderPaths = pathMap.get(PSHierarchyNode.NodeType.FOLDER);
      assertNotNull(folderPaths);
      // Orphan is promoted to top level: its name must appear exactly once, not twice.
      assertEquals(SLASH + "orphan", folderPaths.get(orphanGuid));
      assertTrue(orphan.getParentId() == null, "orphan parent must be cleared after promotion");
    }
  }

  @Test
  void initializeHierarchyNodeMapsSkipsUnknownTypeNodesWithoutThrowing() throws Exception {
    IPSUiService uiService = mock(IPSUiService.class);

    IPSGuid rootGuid = new PSDesignGuid(new PSGuid(PSTypeEnum.HIERARCHY_NODE, 1L));
    PSHierarchyNode root =
        new PSHierarchyNode("slots", rootGuid, PSHierarchyNode.NodeType.FOLDER);

    IPSGuid unknownGuid = new PSDesignGuid(new PSGuid(PSTypeEnum.HIERARCHY_NODE, 92L));
    PSHierarchyNode unknown = new PSHierarchyNode();
    unknown.setName("mystery");
    unknown.setGUID(unknownGuid);
    // Stored type ordinal with no matching enum: getType()/getNodeType() return null. The old
    // String.equals(enum) comparison would NPE here; the enum == comparison must skip it.
    unknown.setTypeInt(99);

    when(uiService.getAllHierarchyNodes()).thenReturn(List.of(root, unknown));
    when(uiService.getAllHierarchyNodesGuidProperties()).thenReturn(List.of());

    PSUiDesignWs designWs = new PSUiDesignWs();
    try (MockedStatic<PSUiServiceLocator> locator = mockStatic(PSUiServiceLocator.class)) {
      locator.when(PSUiServiceLocator::getUiService).thenReturn(uiService);

      designWs.initializeHierarchyNodeMaps();

      Map<PSHierarchyNode.NodeType, ConcurrentHashMap<IPSGuid, String>> pathMap = pathMap(designWs);
      ConcurrentHashMap<IPSGuid, String> folderPaths = pathMap.get(PSHierarchyNode.NodeType.FOLDER);
      assertNotNull(folderPaths);
      assertEquals(1, folderPaths.size(), "only the known folder node must be indexed");
      assertEquals(SLASH + "slots", folderPaths.get(rootGuid));
      assertTrue(
          pathMap.get(PSHierarchyNode.NodeType.PLACEHOLDER).isEmpty(),
          "unknown-type node must not land in the placeholder map");
    }
  }

  @SuppressWarnings("unchecked")
  private static Map<PSHierarchyNode.NodeType, ConcurrentHashMap<IPSGuid, String>> pathMap(
      PSUiDesignWs designWs) throws Exception {
    Field pathMapField = PSUiDesignWs.class.getDeclaredField("nodeIdToPathMap");
    pathMapField.setAccessible(true);
    Object value = pathMapField.get(designWs);
    assertNotNull(value);
    return (Map<PSHierarchyNode.NodeType, ConcurrentHashMap<IPSGuid, String>>) value;
  }
}
