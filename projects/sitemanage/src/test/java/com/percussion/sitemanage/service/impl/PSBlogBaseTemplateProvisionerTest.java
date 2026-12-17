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
package com.percussion.sitemanage.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.pagemanagement.data.PSRegion;
import com.percussion.pagemanagement.data.PSRegionTree;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.data.PSWidgetItem;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * Blog base provisioning helpers (issue #8343, gaps G-02/G-03/G-04): name rules mirror the blog
 * section clone, and widget injection makes a cloned layout blog-eligible via
 * {@link PSTemplate#hasWidget} — the same check Home Create Blog applies per site.
 */
public class PSBlogBaseTemplateProvisionerTest {

  private static PSTemplate templateWithRegion(String regionId) {
    var template = new PSTemplate();
    template.setName("layout");
    var tree = new PSRegionTree();
    var root = new PSRegion();
    root.setRegionId("root");
    var outer = new PSRegion();
    outer.setRegionId(regionId);
    root.setChildren(List.of(outer));
    tree.setRootRegion(root);
    template.setRegionTree(tree);
    return template;
  }

  @Test
  public void sanitizeTemplateName_stripsInvalidCharacters() {
    assertEquals(
        "MyBlog",
        PSBlogBaseTemplateProvisioner.sanitizeTemplateName(" My Blog ", "BlogIndexBase"));
    assertEquals(
        "ABC",
        PSBlogBaseTemplateProvisioner.sanitizeTemplateName("A/B:C?", "BlogIndexBase"));
  }

  @Test
  public void sanitizeTemplateName_blankFallsBack() {
    assertEquals(
        "BlogIndexBase",
        PSBlogBaseTemplateProvisioner.sanitizeTemplateName("  ", "BlogIndexBase"));
    assertEquals(
        "BlogPostBase",
        PSBlogBaseTemplateProvisioner.sanitizeTemplateName(null, "BlogPostBase"));
  }

  @Test
  public void uniqueTemplateName_keepsFreeName() {
    assertEquals(
        "BlogIndexBase",
        PSBlogBaseTemplateProvisioner.uniqueTemplateName(
            "BlogIndexBase", List.of("Other", "blogindexbase-2")));
  }

  @Test
  public void uniqueTemplateName_suffixesCaseInsensitively() {
    assertEquals(
        "BlogIndexBase-3",
        PSBlogBaseTemplateProvisioner.uniqueTemplateName(
            "BlogIndexBase", List.of("blogindexbase", "BLOGINDEXBASE-2", "Other")));
  }

  @Test
  public void ensureWidget_addsBlogIndexWidgetToFirstRegion() {
    var template = templateWithRegion("perc-content");

    assertTrue(
        PSBlogBaseTemplateProvisioner.ensureWidget(
            template, PSBlogBaseTemplateProvisioner.BLOG_INDEX_WIDGET_ID));

    assertTrue(template.hasWidget(PSBlogBaseTemplateProvisioner.BLOG_INDEX_WIDGET_ID));
    var items = template.getRegionTree().getRegion("perc-content").getWidgetItems();
    assertEquals(1, items.size());
    assertEquals(
        PSBlogBaseTemplateProvisioner.BLOG_INDEX_WIDGET_ID, items.get(0).getDefinitionId());
  }

  @Test
  public void ensureWidget_isNoOpWhenWidgetAlreadyPresent() {
    var template = templateWithRegion("main");
    var existing = new PSWidgetItem();
    existing.setId("42");
    existing.setName(PSBlogBaseTemplateProvisioner.BLOG_POST_WIDGET_ID);
    existing.setDefinitionId(PSBlogBaseTemplateProvisioner.BLOG_POST_WIDGET_ID);
    template.getRegionTree().setRegionWidgets("main", List.of(existing));

    assertFalse(
        PSBlogBaseTemplateProvisioner.ensureWidget(
            template, PSBlogBaseTemplateProvisioner.BLOG_POST_WIDGET_ID));

    assertEquals(
        1, template.getRegionTree().getRegion("main").getWidgetItems().size());
  }

  @Test
  public void ensureWidget_appendsToRegionThatAlreadyCarriesWidgets() {
    var template = templateWithRegion("outer");
    var existing = new PSWidgetItem();
    existing.setId("7");
    existing.setName("percRawHtml");
    existing.setDefinitionId("percRawHtml");
    template.getRegionTree().setRegionWidgets("outer", List.of(existing));

    assertTrue(
        PSBlogBaseTemplateProvisioner.ensureWidget(
            template, PSBlogBaseTemplateProvisioner.BLOG_POST_WIDGET_ID));

    var items = template.getRegionTree().getRegion("outer").getWidgetItems();
    assertEquals(2, items.size());
    assertEquals("percRawHtml", items.get(0).getDefinitionId());
    assertTrue(template.hasWidget(PSBlogBaseTemplateProvisioner.BLOG_POST_WIDGET_ID));
  }

  @Test
  public void ensureWidget_withoutRegionTreeThrows() {
    var template = new PSTemplate();
    template.setName("bare");
    assertThrows(
        IllegalStateException.class,
        () ->
            PSBlogBaseTemplateProvisioner.ensureWidget(
                template, PSBlogBaseTemplateProvisioner.BLOG_INDEX_WIDGET_ID));
  }
}
