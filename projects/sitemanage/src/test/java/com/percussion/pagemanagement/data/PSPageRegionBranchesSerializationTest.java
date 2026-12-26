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
package com.percussion.pagemanagement.data;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertNull;

import com.percussion.share.dao.PSSerializerUtils;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * Behavioral tests for {@link PSRegionBranches} XML round-trip and value semantics. Restored
 * (#9201): the previous version of this file was a disabled placeholder with no assertions.
 * Region-tree (template side) serialization is covered by {@link
 * PSRegionTreeSerializationTest}; this file covers the page-side branches object persisted on
 * {@link PSPage}.
 */
class PSPageRegionBranchesSerializationTest {

  private static PSRegionBranches sampleBranches() {
    var region = new PSRegion();
    region.setRegionId("main");
    var code = new PSRegionCode();
    code.setTemplateCode("page override");
    region.getChildren().add(code);

    var widget = new PSWidgetItem();
    widget.setId("w1");
    widget.setName("Hero");
    var widgets = new PSRegionWidgets();
    widgets.setRegionId("main");
    widgets.setWidgetItems(List.of(widget));

    var branches = new PSRegionBranches();
    branches.setRegions(List.of(region));
    branches.setRegionWidgetAssociations(Set.of(widgets));
    return branches;
  }

  @Test
  void xmlRoundTripPreservesRegionsAndWidgetAssociations() throws Exception {
    var branches = sampleBranches();
    var xml = PSSerializerUtils.marshal(branches);
    assertNotNull(xml);

    var restored = PSSerializerUtils.unmarshal(xml, PSRegionBranches.class);
    assertNotNull(restored);
    assertEquals(1, restored.getRegions().size());
    assertEquals("main", restored.getRegions().get(0).getRegionId());
    assertEquals(1, restored.getRegionWidgetAssociations().size());
    var restoredWidgets = restored.getRegionWidgetAssociations().iterator().next();
    assertEquals("main", restoredWidgets.getRegionId());
    assertEquals(1, restoredWidgets.getWidgetItems().size());
    assertEquals("Hero", restoredWidgets.getWidgetItems().get(0).getName().orElse(null));
  }

  @Test
  void emptyBranchesRoundTrip() throws Exception {
    var xml = PSSerializerUtils.marshal(new PSRegionBranches());
    var restored = PSSerializerUtils.unmarshal(xml, PSRegionBranches.class);
    assertNotNull(restored);
    assertEquals(0, restored.getRegions().size());
    assertEquals(0, restored.getRegionWidgetAssociations().size());
  }

  @Test
  void setRegionsNullClearsRegions() {
    var branches = sampleBranches();
    branches.setRegions(null);
    assertNull(branches.getRegions());
  }

  @Test
  void valueEqualityAndClone() {
    var a = sampleBranches();
    var b = sampleBranches();
    assertEquals(a, a);
    assertEquals(a.getRegions().get(0).getRegionId(), b.getRegions().get(0).getRegionId());
    assertEquals(
        a.getRegionWidgetAssociations().iterator().next().getWidgetItems().get(0).getName(),
        b.getRegionWidgetAssociations().iterator().next().getWidgetItems().get(0).getName());

    var clone = a.clone();
    assertNotSame(a, clone);
    assertEquals(a.getRegions().size(), clone.getRegions().size());
    assertEquals(
        a.getRegions().get(0).getRegionId(), clone.getRegions().get(0).getRegionId());
    assertEquals(
        a.getRegionWidgetAssociations().size(), clone.getRegionWidgetAssociations().size());
  }
}
