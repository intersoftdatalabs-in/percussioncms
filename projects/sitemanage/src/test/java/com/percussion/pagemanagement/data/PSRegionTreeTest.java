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

package com.percussion.pagemanagement.data;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * Behavioral tests for {@link PSRegionTree#getDescendentRegions()}. Restored (#9201):
 * the previous version of this file was a disabled placeholder with no assertions.
 * Serialization round-trip coverage lives in {@link PSRegionTreeSerializationTest}.
 */
class PSRegionTreeTest {

  private static PSRegion region(String id) {
    var region = new PSRegion();
    region.setRegionId(id);
    return region;
  }

  @Test
  void nullRootYieldsEmptyDescendants() {
    assertTrue(new PSRegionTree().getDescendentRegions().isEmpty());
  }

  @Test
  void rootWithoutRegionChildYieldsEmptyDescendants() {
    var tree = new PSRegionTree();
    var root = region("root");
    var code = new PSRegionCode();
    code.setTemplateCode("#region('' '' '' '' '')");
    root.getChildren().add(code);
    tree.setRootRegion(root);
    assertTrue(tree.getDescendentRegions().isEmpty());
  }

  @Test
  void singleOuterRegionYieldsItselfAndDescendants() {
    var tree = new PSRegionTree();
    var root = region("root");
    var outer = region("main");
    outer.getChildren().add(region("nested"));
    root.getChildren().add(outer);
    tree.setRootRegion(root);

    List<PSRegion> descendants = tree.getDescendentRegions();
    assertEquals(2, descendants.size());
    assertEquals("main", descendants.get(0).getRegionId());
    assertEquals("nested", descendants.get(1).getRegionId());
  }

  @Test
  void twoOuterRegionsAreRejected() {
    var tree = new PSRegionTree();
    var root = region("root");
    root.getChildren().add(region("one"));
    root.getChildren().add(region("two"));
    tree.setRootRegion(root);

    IllegalStateException ex =
        assertThrows(IllegalStateException.class, tree::getDescendentRegions);
    assertTrue(ex.getMessage().contains("only one outer region"));
  }

  @Test
  void rootRegionRoundTrips() {
    var tree = new PSRegionTree();
    var root = region("root");
    tree.setRootRegion(root);
    assertSame(root, tree.getRootRegion());
  }
}
