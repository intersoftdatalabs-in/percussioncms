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

// REFACTORED: CP-JAVA11

package com.percussion.sitemanage.service.impl;

import com.percussion.pagemanagement.data.PSRegionTree;
import com.percussion.pagemanagement.data.PSRegionWidgets;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.data.PSWidgetItem;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;
import org.apache.commons.lang3.StringUtils;

/**
 * Pure helpers for blog base template provisioning (issue #8343, gaps G-02/G-03/G-04).
 *
 * <p>A template is blog-eligible for the index/list kind when it contains the {@code
 * percBlogIndexPage} widget, and for the post kind when it contains {@code percBlogPost}
 * (same contract as Home Create Blog in {@code BlogsWidget} via {@code PSTemplate#hasWidget}).
 * Provisioning clones an operator-chosen layout template onto the site and ensures the clone
 * carries the required widget, so a bare/demo site with no blog-eligible templates can be
 * unblocked without classic Design.
 */
public final class PSBlogBaseTemplateProvisioner {

  /** Blog List (index) widget definition id. */
  public static final String BLOG_INDEX_WIDGET_ID = "percBlogIndexPage";

  /** Blog Post widget definition id. */
  public static final String BLOG_POST_WIDGET_ID = "percBlogPost";

  public static final String DEFAULT_INDEX_TEMPLATE_NAME = "BlogIndexBase";

  public static final String DEFAULT_POST_TEMPLATE_NAME = "BlogPostBase";

  private PSBlogBaseTemplateProvisioner() {}

  /**
   * Strip characters that are invalid in a template name (same set the blog section create
   * clone uses in {@code PSSiteSectionService#createBlogTemplate}), falling back when the
   * result is blank.
   */
  public static String sanitizeTemplateName(String raw, String fallback) {
    var cleaned =
        StringUtils.defaultString(raw).replaceAll("[\\\\|/<>?\":*#;% ]", "").trim();
    if (cleaned.isEmpty()) {
      return fallback;
    }
    return cleaned;
  }

  /**
   * Return {@code base} when no existing site template uses it (case-insensitive), otherwise
   * {@code base-2}, {@code base-3}, ... — mirrors the blog clone naming convention.
   */
  public static String uniqueTemplateName(String base, Collection<String> existingNames) {
    Set<String> taken =
        existingNames == null
            ? Set.of()
            : existingNames.stream()
                .filter(StringUtils::isNotBlank)
                .map(n -> n.toLowerCase(Locale.ROOT))
                .collect(Collectors.toSet());
    if (!taken.contains(base.toLowerCase(Locale.ROOT))) {
      return base;
    }
    int i = 2;
    String candidate;
    do {
      candidate = base + "-" + i++;
    } while (taken.contains(candidate.toLowerCase(Locale.ROOT)));
    return candidate;
  }

  /**
   * Ensure {@code template} contains a widget item with the given definition id.
   *
   * <p>When the widget is already present this is a no-op. Otherwise a new widget item (blank
   * id — the save path generates ids via {@code PSWidgetItemIdGenerator}) is appended to a real
   * region of the template: preferring a region that already carries widgets, then any
   * associated region, then the first descendant region, then the root region.
   *
   * @return {@code true} when a widget item was added, {@code false} when already present
   * @throws IllegalStateException when the template has no identifiable region to hold the widget
   */
  public static boolean ensureWidget(PSTemplate template, String definitionId) {
    if (template == null) {
      throw new IllegalArgumentException("template may not be null");
    }
    if (StringUtils.isBlank(definitionId)) {
      throw new IllegalArgumentException("definitionId may not be blank");
    }
    if (template.hasWidget(definitionId)) {
      return false;
    }
    PSRegionTree tree = template.getRegionTree();
    if (tree == null) {
      throw new IllegalStateException(
          "Template '" + template.getName() + "' has no region tree to hold widget " + definitionId);
    }
    String regionId = pickRegionId(tree);
    if (StringUtils.isBlank(regionId)) {
      throw new IllegalStateException(
          "Template '" + template.getName() + "' has no region to hold widget " + definitionId);
    }
    var items = new ArrayList<PSWidgetItem>();
    PSRegionWidgets existing = tree.getRegion(regionId);
    if (existing != null && existing.getWidgetItems() != null) {
      items.addAll(existing.getWidgetItems());
    }
    var widget = new PSWidgetItem();
    widget.setDefinitionId(definitionId);
    widget.setName(definitionId);
    items.add(widget);
    tree.setRegionWidgets(regionId, items);
    return true;
  }

  private static String pickRegionId(PSRegionTree tree) {
    // Prefer a region that already carries widget associations (a proven-real region id).
    String withWidgets = firstRegionWithWidgets(tree);
    if (withWidgets != null) {
      return withWidgets;
    }
    String firstAssociated = firstAssociatedRegion(tree);
    if (firstAssociated != null) {
      return firstAssociated;
    }
    try {
      var descendants = tree.getDescendentRegions();
      if (descendants != null) {
        for (var region : descendants) {
          if (region != null && StringUtils.isNotBlank(region.getRegionId())) {
            return region.getRegionId();
          }
        }
      }
    } catch (RuntimeException e) {
      // Malformed trees surface on save validation; fall through to the root region.
    }
    if (tree.getRootRegion() != null) {
      return tree.getRootRegion().getRegionId();
    }
    return null;
  }

  private static String firstRegionWithWidgets(PSRegionTree tree) {
    if (tree.getRegionWidgetAssociations() == null) {
      return null;
    }
    for (var assoc : tree.getRegionWidgetAssociations()) {
      if (assoc != null
          && StringUtils.isNotBlank(assoc.getRegionId())
          && assoc.getWidgetItems() != null
          && !assoc.getWidgetItems().isEmpty()) {
        return assoc.getRegionId();
      }
    }
    return null;
  }

  private static String firstAssociatedRegion(PSRegionTree tree) {
    if (tree.getRegionWidgetAssociations() == null) {
      return null;
    }
    for (var assoc : tree.getRegionWidgetAssociations()) {
      if (assoc != null && StringUtils.isNotBlank(assoc.getRegionId())) {
        return assoc.getRegionId();
      }
    }
    return null;
  }
}
