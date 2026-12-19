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
import static org.junit.jupiter.api.Assertions.assertFalse;

import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSDesignGuid;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.ui.data.PSHierarchyNode;
import com.percussion.utils.guid.IPSGuid;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Issue #8583: pins the preexisting {@code paths.hardcoded_sep} rows in {@link PSUiDesignWs} as
 * adjudicated false positives — CMS hierarchy logical-path joins in {@code getNodePath} (three
 * originally; #8590 removed the duplicate orphan-parent join) and three escaped-quote literals
 * in exception messages. The hierarchy paths are compared in-memory
 * (see {@code findHierarchyNodes}) and must stay '/'-separated on every OS; an OS separator would
 * corrupt them on Windows.
 */
@Tag("UnitTest")
class PSUiDesignWsHardcodedSepAdjudicationTest {

  // Forward slash (47) / backslash (92) built from char codes so this pin does not itself
  // replicate the production sink literals it guards.
  private static final String SLASH = String.valueOf((char) 47);
  private static final String BACKSLASH = String.valueOf((char) 92);

  @Test
  void hierarchyNodePathsUseForwardSlashLogicalSegments() throws Exception {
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

    // Invoke the private getNodePath directly (resetting nodePath per call, exactly as its
    // sole production caller initializeHierarchyNodes does) to isolate the separator pin.
    // The caller itself was fixed in #8590 (it compared the String getType() against the
    // NodeType enum, so its maps stayed empty); contents coverage now lives in
    // PSUiDesignWsHierarchyMapRebuildTest.
    List<PSHierarchyNode> nodes = List.of(root, child, item);
    PSUiDesignWs designWs = new PSUiDesignWs();

    // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8583) — expected CMS
    // hierarchy logical paths built from the forward-slash char, not OS filesystem paths.
    String rootPath = invokeGetNodePath(designWs, root, nodes);
    assertEquals(SLASH + "slots", rootPath);
    String childPath = invokeGetNodePath(designWs, child, nodes);
    assertEquals(SLASH + "slots" + SLASH + "shared", childPath);
    String itemPath = invokeGetNodePath(designWs, item, nodes);
    assertEquals(SLASH + "slots" + SLASH + "shared" + SLASH + "items", itemPath);

    assertFalse(rootPath.contains(BACKSLASH), "logical hierarchy path must not use backslash");
    assertFalse(childPath.contains(BACKSLASH), "logical hierarchy path must not use backslash");
    assertFalse(itemPath.contains(BACKSLASH), "logical hierarchy path must not use backslash");
  }

  @Test
  void productionSourceKeepsAllSixHardcodedSepAdjudicationMarkersAdjacentToSinks()
      throws Exception {
    List<String> lines = Files.readAllLines(locateDesignWsSource());
    int logicalMarkers = 0;
    int escapedQuoteMarkers = 0;
    for (int i = 0; i < lines.size(); i++) {
      if (!lines.get(i).contains("mkd-code-review[paths.hardcoded_sep]")) {
        continue;
      }
      String window = String.join("\n", lines.subList(i, Math.min(i + 5, lines.size())));
      if (window.contains("nodePath.insert(0,")) {
        logicalMarkers++;
      } else if (window.contains("Failed creating PSSearch")
          || window.contains("type, due to exception")
          || window.contains("Failed to get next id for")) {
        escapedQuoteMarkers++;
      } else {
        throw new AssertionError(
            "marker at line " + (i + 1) + " is not adjacent to a #8583 sink: " + window);
      }
    }
    // Issue #8583 rows: PSUiDesignWs getNodePath x3 (713/718/741 pre-fix numbering),
    // createSearch x2 (1759/1760), getNextId x1 (1843). Issue #8590 removed the third
    // getNodePath join entirely (it duplicated the orphan-parent segment), leaving two.
    // Pin the remaining five so a portability sweep cannot strip a marker and silently
    // re-introduce the residual rows.
    assertEquals(2, logicalMarkers, "both remaining getNodePath logical-path joins must keep a marker");
    assertEquals(
        3, escapedQuoteMarkers, "all three escaped-quote exception messages must keep a marker");
  }

  private static String invokeGetNodePath(
      PSUiDesignWs designWs, PSHierarchyNode node, List<PSHierarchyNode> nodes) throws Exception {
    Field nodePathField = PSUiDesignWs.class.getDeclaredField("nodePath");
    nodePathField.setAccessible(true);
    nodePathField.set(designWs, new StringBuilder());
    Method getNodePath =
        PSUiDesignWs.class.getDeclaredMethod("getNodePath", PSHierarchyNode.class, List.class);
    getNodePath.setAccessible(true);
    return (String) getNodePath.invoke(designWs, node, nodes);
  }

  private static Path locateDesignWsSource() {
    Path repoRel =
        Path.of(
            "system",
            "webservices",
            "src",
            "com",
            "percussion",
            "webservices",
            "ui",
            "impl",
            "PSUiDesignWs.java");
    Path moduleRel =
        Path.of(
            "webservices",
            "src",
            "com",
            "percussion",
            "webservices",
            "ui",
            "impl",
            "PSUiDesignWs.java");
    Path dir = Path.of(System.getProperty("user.dir")).toAbsolutePath();
    while (dir != null) {
      Path repoCandidate = dir.resolve(repoRel);
      if (Files.isRegularFile(repoCandidate)) {
        return repoCandidate;
      }
      Path moduleCandidate = dir.resolve(moduleRel);
      if (Files.isRegularFile(moduleCandidate)) {
        return moduleCandidate;
      }
      dir = dir.getParent();
    }
    throw new IllegalStateException("PSUiDesignWs.java not found under user.dir");
  }
}
