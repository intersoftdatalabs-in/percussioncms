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
package com.percussion.pagemanagement.assembler;

import static com.percussion.pagemanagement.assembler.PSMergedRegion.PSMergedRegionOwner.PAGE;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.pagemanagement.data.PSRegion;
import com.percussion.pagemanagement.data.PSRegionBranches;
import com.percussion.pagemanagement.data.PSRegionCode;
import com.percussion.pagemanagement.data.PSRegionRenameUtils;
import com.percussion.pagemanagement.data.PSRegionTree;
import com.percussion.pagemanagement.data.PSRegionWidgets;
import com.percussion.pagemanagement.data.PSWidgetDefinition;
import com.percussion.pagemanagement.data.PSWidgetItem;
import com.percussion.pagemanagement.service.IPSWidgetService;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Merge-layer proof for template region rename migration (issue #9582): after a template region is
 * renamed and the page branch is migrated to the new id by {@link PSRegionRenameUtils}, assembly
 * still merges the page-owned widgets into the renamed region instead of silently dropping them.
 */
@Tag("UnitTest")
class PSRegionRenameMergeTest {

  private static PSRegion region(String id, PSRegionCode... codeChildren) {
    var region = new PSRegion();
    region.setRegionId(id);
    region.setStartTag("<div class=\"perc-region\" id=\"" + id + "\">");
    region.setEndTag("</div>");
    region.getChildren().addAll(List.of(codeChildren));
    return region;
  }

  private static PSRegionCode code(String templateCode) {
    var code = new PSRegionCode();
    code.setTemplateCode(templateCode);
    return code;
  }

  private static PSRegionTree templateTree(String contentId) {
    var root = region("percRoot");
    root.getChildren()
        .add(region(contentId, code("#region(\"" + contentId + "\",\"\",\"\",\"\",\"\")")));
    var tree = new PSRegionTree();
    tree.setRootRegion(root);
    return tree;
  }

  private static PSWidgetItem widgetItem(String id) {
    var item = new PSWidgetItem();
    item.setId(id);
    item.setDefinitionId("def-" + id);
    return item;
  }

  @Test
  void migratedPageBranchAssemblesPageWidgetsIntoRenamedTemplateRegion() throws Exception {
    var widgetService = mock(IPSWidgetService.class);
    when(widgetService.load(anyString())).thenReturn(new PSWidgetDefinition());

    var oldTemplate = templateTree("content");
    var newTemplate = templateTree("main-body");
    var detection = PSRegionRenameUtils.detectRegionRenames(oldTemplate, newTemplate);
    assertEquals(java.util.Map.of("content", "main-body"), detection.getRenames());

    var pageContent = region("content", code("page-owned widgets"));
    var branches = new PSRegionBranches();
    branches.setRegions(List.of(pageContent));
    var pageWidgets = new PSRegionWidgets();
    pageWidgets.setRegionId("content");
    pageWidgets.setWidgetItems(List.of(widgetItem("page-w1")));
    branches.setRegionWidgetAssociations(Set.of(pageWidgets));

    assertTrue(PSRegionRenameUtils.applyRegionRenames(branches, detection.getRenames()));

    var merged = new PSMergedRegionTree(widgetService);
    merged.merge(newTemplate, branches);

    var mainBody = merged.getMergedRegionMap().get("main-body");
    assertNotNull(mainBody, "renamed region must be present in the merged tree");
    assertEquals(PAGE, mainBody.getOwner());
    assertTrue(
        merged.getOverriddenRegions().contains(mainBody),
        "page branch must override the renamed template region");
    assertEquals(1, mainBody.getWidgetInstances().size());
    assertEquals("page-w1", mainBody.getWidgetInstances().get(0).getItem().getId());
    assertEquals(
        Set.of("main-body"),
        merged.getWidgetRegions().stream()
            .map(r -> r.getRegionId())
            .collect(java.util.stream.Collectors.toSet()));
  }

  @Test
  void unmigratedPageBranchDoesNotAssembleIntoRenamedTemplateRegion() throws Exception {
    var widgetService = mock(IPSWidgetService.class);
    when(widgetService.load(anyString())).thenReturn(new PSWidgetDefinition());

    var pageContent = region("content", code("page-owned widgets"));
    var branches = new PSRegionBranches();
    branches.setRegions(List.of(pageContent));
    var pageWidgets = new PSRegionWidgets();
    pageWidgets.setRegionId("content");
    pageWidgets.setWidgetItems(List.of(widgetItem("page-w1")));
    branches.setRegionWidgetAssociations(Set.of(pageWidgets));

    var merged = new PSMergedRegionTree(widgetService);
    merged.merge(templateTree("main-body"), branches);

    var mainBody = merged.getMergedRegionMap().get("main-body");
    assertNotNull(mainBody);
    assertTrue(merged.getOverriddenRegions().isEmpty(), "stale page branch must not override");
    assertTrue(
        mainBody.getWidgetInstances() == null || mainBody.getWidgetInstances().isEmpty(),
        "page widgets keyed by the old id are dropped without migration");
  }
}
