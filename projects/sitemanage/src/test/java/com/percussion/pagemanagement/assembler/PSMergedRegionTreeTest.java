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

package com.percussion.pagemanagement.assembler;

import static com.percussion.pagemanagement.assembler.PSMergedRegion.PSMergedRegionOwner.PAGE;
import static com.percussion.pagemanagement.assembler.PSMergedRegion.PSMergedRegionOwner.TEMPLATE;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.pagemanagement.assembler.PSMergedRegion.PSMergedRegionOwner;
import com.percussion.pagemanagement.data.PSRegion;
import com.percussion.pagemanagement.data.PSRegionBranches;
import com.percussion.pagemanagement.data.PSRegionCode;
import com.percussion.pagemanagement.data.PSRegionTree;
import com.percussion.pagemanagement.data.PSRegionWidgets;
import com.percussion.pagemanagement.data.PSWidgetDefinition;
import com.percussion.pagemanagement.data.PSWidgetItem;
import com.percussion.pagemanagement.service.IPSWidgetService;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Behavioral tests for {@link PSMergedRegionTree} merge/choose/leaf rules. Restored (#9201):
 * the previous version of this file was a disabled placeholder with no assertions. This class
 * lives in the assembler package so it can exercise the protected merge hooks directly.
 */
class PSMergedRegionTreeTest {

  private IPSWidgetService widgetService;

  @BeforeEach
  void setUp() throws Exception {
    widgetService = mock(IPSWidgetService.class);
    when(widgetService.load(anyString())).thenReturn(new PSWidgetDefinition());
  }

  private static PSRegion region(String id) {
    var region = new PSRegion();
    region.setRegionId(id);
    return region;
  }

  private static PSRegionTree templateTree(PSRegion root) {
    var tree = new PSRegionTree();
    tree.setRootRegion(root);
    return tree;
  }

  private static PSRegionWidgets widgets(String regionId, String... widgetIds) {
    var widgets = new PSRegionWidgets();
    widgets.setRegionId(regionId);
    var items =
        java.util.Arrays.stream(widgetIds)
            .map(
                id -> {
                  var item = new PSWidgetItem();
                  item.setId(id);
                  item.setDefinitionId("def-" + id);
                  return item;
                })
            .toList();
    widgets.setWidgetItems(items);
    return widgets;
  }

  /** Template root -> main, page branches empty; also initializes the widget-item maps. */
  private PSMergedRegionTree mergedEmptyBranches() throws Exception {
    var root = region("root");
    root.getChildren().add(region("main"));
    var merged = new PSMergedRegionTree(widgetService);
    merged.merge(templateTree(root), new PSRegionBranches());
    return merged;
  }

  @Test
  void nullWidgetServiceIsRejected() {
    assertThrows(NullPointerException.class, () -> new PSMergedRegionTree(null));
  }

  @Test
  void mergeWithEmptyPageBranchesKeepsTemplateRegions() throws Exception {
    var merged = mergedEmptyBranches();
    assertNotNull(merged.getRootNode());
    assertEquals("root", merged.getRootNode().getRegionId());
    assertEquals(Set.of("root", "main"), merged.getMergedRegionMap().keySet());
    assertEquals(TEMPLATE, merged.getMergedRegionMap().get("main").getOwner());
    assertTrue(merged.getOverriddenRegions().isEmpty());
  }

  @Test
  void pageOverridesEmptyTemplateLeafRegion() throws Exception {
    var root = region("root");
    root.getChildren().add(region("main"));

    var pageMain = region("main");
    var code = new PSRegionCode();
    code.setTemplateCode("page content");
    pageMain.getChildren().add(code);
    var branches = new PSRegionBranches();
    branches.setRegions(List.of(pageMain));

    var merged = new PSMergedRegionTree(widgetService);
    merged.merge(templateTree(root), branches);

    var mainNode = merged.getMergedRegionMap().get("main");
    assertNotNull(mainNode);
    assertEquals(PAGE, mainNode.getOwner());
    assertSame(pageMain, mainNode.getOriginalRegion());
    assertEquals(1, merged.getOverriddenRegions().size());
    assertSame(mainNode, merged.getOverriddenRegions().get(0));
  }

  @Test
  void choosePrefersPageOnlyForEmptyTemplateRegion() throws Exception {
    var merged = mergedEmptyBranches();

    var emptyTemplate = region("main");
    var page = region("main");
    assertEquals(
        PAGE, merged.chooseTemplateOrPageRegion(emptyTemplate, page, null));

    var templateWithChildren = region("main");
    templateWithChildren.getChildren().add(region("nested"));
    assertEquals(
        TEMPLATE, merged.chooseTemplateOrPageRegion(templateWithChildren, page, null));
  }

  @Test
  void choosePrefersTemplateWhenTemplateRegionHasWidgets() throws Exception {
    var root = region("root");
    root.getChildren().add(region("main"));
    var template = templateTree(root);
    template.setRegionWidgetAssociations(Set.of(widgets("main", "tpl-w1")));
    var merged = new PSMergedRegionTree(widgetService);
    merged.merge(template, new PSRegionBranches());

    assertEquals(
        TEMPLATE,
        merged.chooseTemplateOrPageRegion(region("main"), region("main"), null));
  }

  @Test
  void isLeafFollowsChildrenAndWidgetPresence() throws Exception {
    var merged = mergedEmptyBranches();

    var withChildRegion = region("main");
    withChildRegion.getChildren().add(region("nested"));
    assertFalse(merged.isLeaf(new PSMergedRegion(withChildRegion)));

    var empty = region("main");
    assertTrue(merged.isLeaf(new PSMergedRegion(empty)));

    var withWidgets = new PSMergedRegion(region("main"));
    withWidgets.setWidgetInstances(List.of(new PSWidgetInstance()));
    assertTrue(merged.isLeaf(withWidgets));
  }

  @Test
  void mergedWidgetItemsPreferTemplateOverPage() throws Exception {
    var root = region("root");
    root.getChildren().add(region("main"));
    var template = templateTree(root);
    template.setRegionWidgetAssociations(Set.of(widgets("main", "tpl-w1")));

    var branches = new PSRegionBranches();
    branches.setRegionWidgetAssociations(Set.of(widgets("main", "page-w1")));

    var merged = new PSMergedRegionTree(widgetService);
    merged.merge(template, branches);

    var pageOwned = new PSMergedRegion(region("main"));
    pageOwned.setOwner(PSMergedRegionOwner.PAGE);
    var items = merged.getMergedWidgetItemsForRegion(pageOwned);
    assertNotNull(items);
    assertEquals(1, items.size());
    assertEquals("tpl-w1", items.get(0).getId());
  }

  @Test
  void mergedWidgetItemsFallBackToPageWhenTemplateHasNone() throws Exception {
    var root = region("root");
    root.getChildren().add(region("main"));
    var branches = new PSRegionBranches();
    branches.setRegionWidgetAssociations(Set.of(widgets("main", "page-w1")));

    var merged = new PSMergedRegionTree(widgetService);
    merged.merge(templateTree(root), branches);

    var pageOwned = new PSMergedRegion(region("main"));
    pageOwned.setOwner(PSMergedRegionOwner.PAGE);
    var items = merged.getMergedWidgetItemsForRegion(pageOwned);
    assertNotNull(items);
    assertEquals("page-w1", items.get(0).getId());

    var unknownRegion = new PSMergedRegion(region("missing"));
    unknownRegion.setOwner(PSMergedRegionOwner.PAGE);
    assertNull(merged.getMergedWidgetItemsForRegion(unknownRegion));
  }
}
