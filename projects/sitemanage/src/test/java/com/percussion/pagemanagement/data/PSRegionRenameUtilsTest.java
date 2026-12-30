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
package com.percussion.pagemanagement.data;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Server-side template region rename detection and page-branch migration (issue #9582): the stored
 * template tree is compared with the tree being saved, confidently paired renames are detected, and
 * page-owned branches keyed by the old id are rewritten to the new id.
 */
@Tag("UnitTest")
class PSRegionRenameUtilsTest {

  private static PSRegion region(String id, String cssClass, PSRegionNode... children) {
    var region = new PSRegion();
    region.setRegionId(id);
    region.setCssClass(cssClass);
    region.setStartTag("<div class=\"perc-region " + cssClass + "\" id=\"" + id + "\">");
    region.setEndTag("</div>");
    region.getChildren().addAll(List.of(children));
    return region;
  }

  private static PSRegionCode code(String templateCode) {
    var code = new PSRegionCode();
    code.setTemplateCode(templateCode);
    return code;
  }

  /** root(percRoot) -> container -> [content, sidebar]; content carries its #region macro. */
  private static PSRegionTree templateTree(String contentId, String sidebarId) {
    var content =
        region(contentId, "hspan_8", code("#region(\"" + contentId + "\",\"\",\"\",\"\",\"\")"));
    var sidebar =
        region(sidebarId, "hspan_2", code("#region(\"" + sidebarId + "\",\"\",\"\",\"\",\"\")"));
    var container = region("container", "perc-vertical", content, sidebar);
    var root = region("percRoot", null, container);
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

  private static PSRegion findRegion(PSRegion region, String id) {
    if (id.equals(region.getRegionId())) {
      return region;
    }
    for (var child : region.getChildren()) {
      if (child instanceof PSRegion childRegion) {
        var found = findRegion(childRegion, id);
        if (found != null) {
          return found;
        }
      }
    }
    return null;
  }

  @Test
  void detectsSingleRegionRenameByStructuralSignature() {
    var detection =
        PSRegionRenameUtils.detectRegionRenames(
            templateTree("content", "sidebar"), templateTree("main-body", "sidebar"));

    assertEquals(Map.of("content", "main-body"), detection.getRenames());
    assertTrue(detection.getAmbiguousRemovedIds().isEmpty());
  }

  @Test
  void detectsMultipleRenamesOfIdenticalEmptyRegionsByTreePosition() {
    var oldTree = templateTree("content", "sidebar");
    // Make both leaf regions structurally identical apart from their ids.
    findRegion(oldTree.getRootRegion(), "content").setCssClass("leaf");
    findRegion(oldTree.getRootRegion(), "sidebar").setCssClass("leaf");
    var newTree = templateTree("main-body", "rail");
    findRegion(newTree.getRootRegion(), "main-body").setCssClass("leaf");
    findRegion(newTree.getRootRegion(), "rail").setCssClass("leaf");

    var detection = PSRegionRenameUtils.detectRegionRenames(oldTree, newTree);

    assertEquals(Map.of("content", "main-body", "sidebar", "rail"), detection.getRenames());
    assertTrue(detection.getAmbiguousRemovedIds().isEmpty());
  }

  @Test
  void pureRegionAdditionAndPureRegionDeletionAreNotRenames() {
    var withSidebar = templateTree("content", "sidebar");
    var withoutSidebar = templateTree("content", "sidebar");
    findRegion(withoutSidebar.getRootRegion(), "container")
        .getChildren()
        .removeIf(child -> child instanceof PSRegion r && "sidebar".equals(r.getRegionId()));

    var deletion = PSRegionRenameUtils.detectRegionRenames(withSidebar, withoutSidebar);
    assertTrue(deletion.getRenames().isEmpty(), deletion.getRenames().toString());
    assertTrue(deletion.getAmbiguousRemovedIds().isEmpty());

    var addition = PSRegionRenameUtils.detectRegionRenames(withoutSidebar, withSidebar);
    assertTrue(addition.getRenames().isEmpty(), addition.getRenames().toString());
    assertTrue(addition.getAmbiguousRemovedIds().isEmpty());
  }

  @Test
  void identicalTreesReportNoRenames() {
    var detection =
        PSRegionRenameUtils.detectRegionRenames(
            templateTree("content", "sidebar"), templateTree("content", "sidebar"));

    assertFalse(detection.hasRenamesOrAmbiguous());
  }

  @Test
  void applyRewritesBranchRegionIdsStartTagMacroAttributesAndWidgetAssociations() {
    var pageContent =
        region("content", "hspan_8", code("#region(\"content\",\"\",\"\",\"\",\"\")"));
    pageContent.getAttributes().add(new PSRegionAttribute("id", "content"));
    pageContent.getAttributes().add(new PSRegionAttribute("data-owner", "content"));
    var nested = region("content", "nested-copy", code("plain content"));
    // A nested branch region carrying the same old id (a page override snippet) follows too.
    pageContent.getChildren().add(nested);
    var pageSidebar =
        region("sidebar", "hspan_2", code("#region(\"sidebar\",\"\",\"\",\"\",\"\")"));
    var branches = new PSRegionBranches();
    branches.setRegions(List.of(pageContent, pageSidebar));
    branches.setRegionWidgetAssociations(
        Set.of(widgets("content", "page-w1"), widgets("sidebar", "page-w2")));

    var changed = PSRegionRenameUtils.applyRegionRenames(branches, Map.of("content", "main-body"));

    assertTrue(changed);
    assertEquals("main-body", pageContent.getRegionId());
    assertEquals("<div class=\"perc-region hspan_8\" id=\"main-body\">", pageContent.getStartTag());
    assertEquals("main-body", pageContent.getAttributes().get(0).getValue());
    assertEquals("content", pageContent.getAttributes().get(1).getValue());
    assertEquals(
        "#region(\"main-body\",\"\",\"\",\"\",\"\")",
        ((PSRegionCode) pageContent.getChildren().get(0)).getTemplateCode());
    assertEquals("main-body", nested.getRegionId());
    assertEquals("sidebar", pageSidebar.getRegionId());
    assertEquals(Set.of("main-body", "sidebar"), PSRegionRenameUtils.referencedRegionIds(branches));
    assertEquals(1, branches.getRegionWidgetsMap().get("main-body").size());
    assertEquals("page-w1", branches.getRegionWidgetsMap().get("main-body").get(0).getId());
    assertFalse(branches.getRegionWidgetsMap().containsKey("content"));
  }

  @Test
  void applyIsIdempotentOnReSave() {
    var pageContent =
        region("content", "hspan_8", code("#region(\"content\",\"\",\"\",\"\",\"\")"));
    var branches = new PSRegionBranches();
    branches.setRegions(List.of(pageContent));
    branches.setRegionWidgetAssociations(Set.of(widgets("content", "page-w1")));
    var renames = Map.of("content", "main-body");

    assertTrue(PSRegionRenameUtils.applyRegionRenames(branches, renames));
    var migratedStartTag = pageContent.getStartTag();
    var migratedCode = ((PSRegionCode) pageContent.getChildren().get(0)).getTemplateCode();

    assertFalse(PSRegionRenameUtils.applyRegionRenames(branches, renames));
    assertEquals("main-body", pageContent.getRegionId());
    assertEquals(migratedStartTag, pageContent.getStartTag());
    assertEquals(migratedCode, ((PSRegionCode) pageContent.getChildren().get(0)).getTemplateCode());
    assertEquals(Set.of("main-body"), PSRegionRenameUtils.referencedRegionIds(branches));
  }

  @Test
  void unsafeNewRegionIdIsAmbiguousAndNeverWrittenIntoMarkupCarriers() {
    var detection =
        PSRegionRenameUtils.detectRegionRenames(
            templateTree("content", "sidebar"), templateTree("bad\"id", "sidebar"));
    assertTrue(detection.getRenames().isEmpty(), detection.getRenames().toString());
    assertEquals(Set.of("content"), detection.getAmbiguousRemovedIds());

    var pageContent =
        region("content", "hspan_8", code("#region(\"content\",\"\",\"\",\"\",\"\")"));
    var branches = new PSRegionBranches();
    branches.setRegions(List.of(pageContent));
    branches.setRegionWidgetAssociations(Set.of(widgets("content", "page-w1")));

    assertFalse(
        PSRegionRenameUtils.applyRegionRenames(branches, Map.of("content", "bad\"id")));
    assertEquals("content", pageContent.getRegionId());
    assertTrue(pageContent.getStartTag().contains("id=\"content\""));
    assertEquals(
        "#region(\"content\",\"\",\"\",\"\",\"\")",
        ((PSRegionCode) pageContent.getChildren().get(0)).getTemplateCode());
  }

  @Test
  void applyLeavesUnrelatedBranchesUntouched() {
    var pageSidebar =
        region("sidebar", "hspan_2", code("#region(\"sidebar\",\"\",\"\",\"\",\"\")"));
    var branches = new PSRegionBranches();
    branches.setRegions(List.of(pageSidebar));
    branches.setRegionWidgetAssociations(Set.of(widgets("sidebar", "page-w2")));

    assertFalse(PSRegionRenameUtils.applyRegionRenames(branches, Map.of("content", "main-body")));
    assertEquals("sidebar", pageSidebar.getRegionId());
    assertTrue(branches.getRegionWidgetsMap().containsKey("sidebar"));
  }
}
