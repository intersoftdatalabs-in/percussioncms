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
package com.percussion.pagemanagement.service.impl;

import static org.apache.commons.lang3.StringUtils.isNotBlank;

import com.percussion.pagemanagement.data.PSRegion;
import com.percussion.pagemanagement.data.PSRegionTree;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.theme.data.PSRegionCSSMigration;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import org.apache.commons.lang3.StringUtils;

/**
 * Shared theme region CSS guards for template region renames (issues #9584, #9651).
 *
 * <p>Both template save paths — the page-management template save ({@link PSTemplateService}) and
 * the legacy SOAP assembly-template save handled by {@link PSAssemblyTemplateRegionRenameHook} —
 * rewrite theme region CSS rules keyed by renamed region ids. The migration is scoped to the
 * template's outer region ids and must refuse to move rules another template sharing the same
 * theme still depends on, or to leak migrated styling onto it. This class holds the shared selector
 * key and conflict detection logic so both paths apply the same guard.
 */
final class PSRegionCssRenameGuard {

  private PSRegionCssRenameGuard() {}

  /**
   * Outer-most region ids of the stored template region tree (the root region's rendered child
   * regions). Theme region CSS rules of a template are keyed by these outer ids; scoping a
   * migration to them leaves rules belonging to other templates sharing the theme untouched.
   */
  static Set<String> outerRegionScope(PSRegionTree tree) {
    var scope = new LinkedHashSet<String>();
    if (tree == null) {
      return scope;
    }
    var root = tree.getRootRegion();
    if (root == null || root.getChildren() == null) {
      return scope;
    }
    for (var child : root.getChildren()) {
      if (child instanceof PSRegion region && isNotBlank(region.getRegionId())) {
        scope.add(region.getRegionId());
      }
    }
    return scope;
  }

  /**
   * Every theme region CSS selector shape that can match regions in the given template: each
   * region's self selector plus every ancestor-region / descendant-region pair, excluding the
   * synthetic layout root.
   */
  static Set<String> applicableSelectorKeys(PSTemplate template) {
    return template == null
        ? new LinkedHashSet<>()
        : applicableSelectorKeys(template.getRegionTree());
  }

  /** Selector keys for every region in the given tree; empty when the tree carries no regions. */
  static Set<String> applicableSelectorKeys(PSRegionTree tree) {
    var keys = new LinkedHashSet<String>();
    if (tree == null) {
      return keys;
    }
    var root = tree.getRootRegion();
    if (root == null || root.getChildren() == null) {
      return keys;
    }
    for (var child : root.getChildren()) {
      if (child instanceof PSRegion region) {
        collectSelectorKeys(region, new ArrayList<>(), keys);
      }
    }
    return keys;
  }

  private static void collectSelectorKeys(
      PSRegion region, List<String> ancestors, Set<String> keys) {
    var id = region.getRegionId();
    if (isNotBlank(id)) {
      keys.add(selectorRuleKey(id, id));
      for (var ancestor : ancestors) {
        keys.add(selectorRuleKey(ancestor, id));
      }
      ancestors.add(id);
    }
    if (region.getChildren() != null) {
      for (var child : region.getChildren()) {
        if (child instanceof PSRegion childRegion) {
          collectSelectorKeys(childRegion, ancestors, keys);
        }
      }
    }
    if (isNotBlank(id)) {
      ancestors.remove(ancestors.size() - 1);
    }
  }

  /**
   * Finds templates sharing the theme whose selectors overlap the migration's old or new rule
   * keys, including selectors matched through nested ancestor regions of the other template,
   * because the migration would remove styling from those templates or leak migrated styling onto
   * them. Returns one human-readable conflict description per other template; never {@code null}.
   */
  static List<String> findSharedThemeConflicts(
      List<PSTemplate> templates, String theme, PSRegionCSSMigration plan, String savedId) {
    if (plan == null
        || !plan.isChanged()
        || (plan.getAffectedOldRuleKeys().isEmpty() && plan.getAffectedNewRuleKeys().isEmpty())) {
      return List.of();
    }
    if (templates == null || templates.isEmpty()) {
      return List.of();
    }
    var conflicts = new ArrayList<String>();
    var seenIds = new LinkedHashSet<String>();
    for (var other : templates) {
      if (other == null) {
        continue;
      }
      var otherId = other.getId();
      if (StringUtils.equals(otherId, savedId) || !seenIds.add(otherId)) {
        continue;
      }
      if (!StringUtils.equals(other.getTheme(), theme)) {
        continue;
      }
      var conflict =
          describeConflict(otherId, other.getName(), applicableSelectorKeys(other), plan);
      if (conflict != null) {
        conflicts.add(conflict);
      }
    }
    return conflicts;
  }

  /**
   * A legacy assembly template flattened to the fields conflict detection needs. Legacy templates
   * carry no persisted theme, so they are theme-agnostic: any of them can render with a theme
   * whose region CSS a rename migrates.
   */
  record LegacyTemplate(String id, String name, PSRegionTree regionTree) {}

  /**
   * Legacy-assembly-template counterpart of {@link #findSharedThemeConflicts(List, String,
   * PSRegionCSSMigration, String)}: legacy assembly templates carry no theme, so every one of them
   * shares the migrated theme implicitly and conflicts when its regions match the migration's old
   * or new selectors. Returns one description per conflicting legacy template; never {@code null}.
   */
  static List<String> findSharedThemeConflictsForLegacyTemplates(
      List<LegacyTemplate> templates, PSRegionCSSMigration plan, String savedId) {
    if (plan == null
        || !plan.isChanged()
        || (plan.getAffectedOldRuleKeys().isEmpty() && plan.getAffectedNewRuleKeys().isEmpty())) {
      return List.of();
    }
    if (templates == null || templates.isEmpty()) {
      return List.of();
    }
    var conflicts = new ArrayList<String>();
    var seenIds = new LinkedHashSet<String>();
    for (var other : templates) {
      if (other == null) {
        continue;
      }
      var otherId = other.id();
      if (StringUtils.equals(otherId, savedId) || !seenIds.add(otherId)) {
        continue;
      }
      var conflict =
          describeConflict(otherId, other.name(), applicableSelectorKeys(other.regionTree()), plan);
      if (conflict != null) {
        conflicts.add(conflict);
      }
    }
    return conflicts;
  }

  private static String describeConflict(
      String otherId, String otherName, Set<String> selectorKeys, PSRegionCSSMigration plan) {
    var sharedOld = new LinkedHashSet<String>();
    var sharedNew = new LinkedHashSet<String>();
    for (var key : selectorKeys) {
      if (plan.getAffectedOldRuleKeys().contains(key)) {
        sharedOld.add(describeSelectorKey(key));
      }
      if (plan.getAffectedNewRuleKeys().contains(key)) {
        sharedNew.add(describeSelectorKey(key));
      }
    }
    if (sharedOld.isEmpty() && sharedNew.isEmpty()) {
      return null;
    }
    return "template '"
        + StringUtils.defaultString(otherName, otherId)
        + "' ("
        + otherId
        + ") "
        + describeSharedSelectors(sharedOld, sharedNew);
  }

  private static String describeSharedSelectors(Set<String> sharedOld, Set<String> sharedNew) {
    var detail = new StringBuilder();
    if (!sharedOld.isEmpty()) {
      detail.append("still matches old selector(s) ").append(sharedOld);
    }
    if (!sharedNew.isEmpty()) {
      if (detail.length() > 0) {
        detail.append(" and ");
      }
      detail.append("also matches migrated selector(s) ").append(sharedNew);
    }
    return detail.toString();
  }

  private static String selectorRuleKey(String outer, String region) {
    return outer + "\u0000" + region;
  }

  private static String describeSelectorKey(String key) {
    var separator = key.indexOf('\u0000');
    var outer = key.substring(0, separator);
    var region = key.substring(separator + 1);
    return outer.equals(region) ? "#" + outer : "#" + outer + " #" + region;
  }
}
