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

import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertSame;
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
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Verifies {@link PSUiDesignWs#rebuildHierarchyNodeMaps()} unconditionally refreshes the cached
 * hierarchy maps even after {@link PSUiDesignWs#initializeHierarchyNodeMaps()} has already run.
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
}
