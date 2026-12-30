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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** Region CSS-class override rendering for assembled template markup (#9522). */
@Tag("UnitTest")
class PSRegionTreeCssClassOverrideTest {

  private static final String CONTENT_START_TAG =
      "<div class=\"perc-region perc-region-leaf perc-vertical hspan_8 vspan_4 \""
          + " noAutoResize=\"false\" id=\"content\"> <div class=\" perc-vertical \"> ";
  private static final String SIDEBAR_START_TAG =
      "<div class=\"perc-region perc-region-leaf perc-vertical hspan_2 \""
          + " noAutoResize=\"false\" id=\"sidebar\"> <div class=\" perc-vertical \"> ";

  private static PSRegion region(String id, String startTag, String endTag) {
    var region = new PSRegion();
    region.setRegionId(id);
    region.setStartTag(startTag);
    region.setEndTag(endTag);
    return region;
  }

  private static PSRegionCode code(String templateCode) {
    var code = new PSRegionCode();
    code.setTemplateCode(templateCode);
    return code;
  }

  private static PSRegionTree templateTree() {
    var root = region("percRoot", null, null);
    var container =
        region("container", "<div class=\"perc-region perc-vertical\" id=\"container\">", "</div>");
    var content = region("content", CONTENT_START_TAG, "</div></div>");
    content.getChildren().add(code("#region(\"content\",\"\",\"\",\"\",\"\")"));
    var sidebar = region("sidebar", SIDEBAR_START_TAG, "</div></div>");
    sidebar.getChildren().add(code("#region(\"sidebar\",\"\",\"\",\"\",\"\")"));
    container.getChildren().addAll(List.of(content, sidebar));
    root.getChildren().add(container);
    var tree = new PSRegionTree();
    tree.setRootRegion(root);
    return tree;
  }

  @Test
  void unlockedRegionGetsOverrideTokensAndLockedRegionsStayByteIdentical() {
    var tree = templateTree();
    String baseline = PSRegionTreeUtils.treeToString(tree.getRootRegion());

    String rendered =
        PSRegionTreeUtils.treeToString(
            tree.getRootRegion(), Map.of("content", "landing highlight"));

    assertTrue(
        rendered.contains(
            "class=\"perc-region perc-region-leaf perc-vertical hspan_8 vspan_4"
                + " landing highlight\""));
    assertTrue(rendered.contains(SIDEBAR_START_TAG), "locked region must be byte-identical");
    assertTrue(
        rendered.contains("<div class=\"perc-region perc-vertical\" id=\"container\">"),
        "container tag must be unchanged");
    assertFalse(baseline.contains("landing"), "baseline must not carry the override");
    assertEquals(
        CONTENT_START_TAG,
        tree.getRootRegion().getChildren().stream()
            .filter(PSRegion.class::isInstance)
            .map(PSRegion.class::cast)
            .flatMap(r -> r.getChildren().stream())
            .filter(PSRegion.class::isInstance)
            .map(PSRegion.class::cast)
            .filter(r -> "content".equals(r.getRegionId()))
            .findFirst()
            .orElseThrow()
            .getStartTag(),
        "override rendering must not mutate the region tree");
  }

  @Test
  void overrideIsAdditiveDeduplicatedAndEscaped() {
    String startTag = "<div id=\"content\" class=\"perc-region landing\">";
    assertEquals(
        "<div id=\"content\" class=\"perc-region landing hero\">",
        PSRegionTreeUtils.applyRegionCssClassOverride(startTag, "content", "landing landing hero"));

    assertTrue(
        PSRegionTreeUtils.treeToString(
                templateTree().getRootRegion(), Map.of("content", "perc-region perc-vertical"))
            .contains(CONTENT_START_TAG),
        "existing tokens only must leave the tag untouched");

    String escaped =
        PSRegionTreeUtils.applyRegionCssClassOverride(
            "<div id=\"content\" class=\"perc-region\">", "content", "x\" onclick=\"evil");
    assertTrue(escaped.contains("class=\"perc-region x&quot; onclick=&quot;evil\""));
    assertFalse(escaped.contains("onclick=\"evil\""));

    String singleQuoted =
        PSRegionTreeUtils.applyRegionCssClassOverride(
            "<div id='content' class='perc-region'>", "content", "x' onclick='evil");
    assertTrue(singleQuoted.contains("class='perc-region x&#39; onclick=&#39;evil'"));
    assertFalse(singleQuoted.contains("onclick='evil'"));
  }

  @Test
  void missingClassAttributeIsAddedOnTheRegionTagOnly() {
    String startTag = "<div id=\"content\"><div class=\"inner\">";
    assertEquals(
        "<div id=\"content\" class=\"landing\"><div class=\"inner\">",
        PSRegionTreeUtils.applyRegionCssClassOverride(startTag, "content", "landing"));
    assertEquals(
        "<div id=\"content\" class=\"perc-region landing hero\">",
        PSRegionTreeUtils.applyRegionCssClassOverride(
            "<div id=\"content\" class=perc-region>", "content", "landing hero"));
    assertEquals(
        "<div id=\"content\" class=\"landing\">",
        PSRegionTreeUtils.applyRegionCssClassOverride(
            "<div id=\"content\" class=\"\">", "content", "landing"));

    // A region id without matching id attribute falls back to the first start tag.
    assertEquals(
        "<div id=\"fallback\" class=\"landing\">",
        PSRegionTreeUtils.applyRegionCssClassOverride(
            "<div id=\"fallback\">", "other", "landing"));

    assertEquals(startTag, PSRegionTreeUtils.applyRegionCssClassOverride(startTag, "content", " "));
    assertEquals(
        "plain text", PSRegionTreeUtils.applyRegionCssClassOverride("plain text", "content", "x"));
  }
}
