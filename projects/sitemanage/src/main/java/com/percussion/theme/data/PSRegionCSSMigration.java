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
package com.percussion.theme.data;

import java.io.Serializable;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;

/**
 * Planned migration of a theme's region CSS files for a template region rename (issue #9584).
 *
 * <p>The plan is computed before the template save writes anything and holds the exact original
 * and migrated content of the theme's persisted {@code perc-region.css} and, when the current
 * session already holds a cached region CSS preview/edit copy, of that cached copy too. The save
 * layer applies the migrated content after persisting the template and restores the original bytes
 * if a later step of the same save fails, so a template save never leaves renamed regions behind
 * stale {@code #oldId} rules and never discards pending edits in the session cache.
 */
public final class PSRegionCSSMigration implements Serializable {
  private static final long serialVersionUID = 1L;

  private final String theme;
  private final String templateId;
  private final String originalContent;
  private final String migratedContent;
  private final String cachedOriginalContent;
  private final String cachedMigratedContent;
  private final Map<String, String> renames;
  private final Set<String> affectedOldRuleKeys;
  private final Set<String> affectedNewRuleKeys;

  private PSRegionCSSMigration(
      String theme,
      String templateId,
      String originalContent,
      String migratedContent,
      String cachedOriginalContent,
      String cachedMigratedContent,
      Map<String, String> renames,
      Set<String> affectedOldRuleKeys,
      Set<String> affectedNewRuleKeys) {
    this.theme = theme;
    this.templateId = templateId;
    this.originalContent = originalContent;
    this.migratedContent = migratedContent;
    this.cachedOriginalContent = cachedOriginalContent;
    this.cachedMigratedContent = cachedMigratedContent;
    this.renames =
        renames == null
            ? Map.of()
            : Collections.unmodifiableMap(new LinkedHashMap<>(renames));
    this.affectedOldRuleKeys =
        affectedOldRuleKeys == null
            ? Set.of()
            : Collections.unmodifiableSet(new LinkedHashSet<>(affectedOldRuleKeys));
    this.affectedNewRuleKeys =
        affectedNewRuleKeys == null
            ? Set.of()
            : Collections.unmodifiableSet(new LinkedHashSet<>(affectedNewRuleKeys));
  }

  /** Returns a copy of this plan carrying the concrete rule keys migrated from/to. */
  public PSRegionCSSMigration withAffectedRuleKeys(
      Set<String> oldRuleKeys, Set<String> newRuleKeys) {
    return new PSRegionCSSMigration(
        theme,
        templateId,
        originalContent,
        migratedContent,
        cachedOriginalContent,
        cachedMigratedContent,
        renames,
        oldRuleKeys,
        newRuleKeys);
  }

  /** Concrete {@code outer\0region} rule keys that existed before the migration. */
  public Set<String> getAffectedOldRuleKeys() {
    return affectedOldRuleKeys;
  }

  /** Concrete {@code outer\0region} rule keys produced by the migration. */
  public Set<String> getAffectedNewRuleKeys() {
    return affectedNewRuleKeys;
  }

  /** Creates a plan for a theme whose region CSS needs no migration. */
  public static PSRegionCSSMigration unchanged(String theme) {
    return new PSRegionCSSMigration(
        theme, null, null, null, null, null, Map.of(), null, null);
  }

  /** Creates a plan carrying the original and migrated content of the theme's persisted CSS. */
  public static PSRegionCSSMigration changed(
      String theme, String originalContent, String migratedContent) {
    return changed(theme, null, originalContent, migratedContent, Map.of());
  }

  /** Same as {@link #changed(String, String, String)} carrying the region rename map. */
  public static PSRegionCSSMigration changed(
      String theme,
      String originalContent,
      String migratedContent,
      Map<String, String> renames) {
    return changed(theme, null, originalContent, migratedContent, renames);
  }

  /** Same as {@link #changed(String, String, String, Map)} for a specific template id. */
  public static PSRegionCSSMigration changed(
      String theme,
      String templateId,
      String originalContent,
      String migratedContent,
      Map<String, String> renames) {
    if (theme == null || theme.isBlank()) {
      throw new IllegalArgumentException("theme must not be blank");
    }
    if (originalContent == null || migratedContent == null) {
      throw new IllegalArgumentException("region CSS content must not be null");
    }
    return new PSRegionCSSMigration(
        theme, templateId, originalContent, migratedContent, null, null, renames, null, null);
  }

  /**
   * Creates a plan that also carries the original and migrated content of the current session's
   * cached region CSS copy. The persisted side may be {@code null} when the theme has no persisted
   * region CSS file; each side is only rewritten when its original and migrated content differ.
   */
  public static PSRegionCSSMigration changedWithCached(
      String theme,
      String originalContent,
      String migratedContent,
      String cachedOriginalContent,
      String cachedMigratedContent) {
    return changedWithCached(
        theme,
        null,
        originalContent,
        migratedContent,
        cachedOriginalContent,
        cachedMigratedContent,
        Map.of());
  }

  /** Same as {@link #changedWithCached(String, String, String, String, String)} with renames. */
  public static PSRegionCSSMigration changedWithCached(
      String theme,
      String originalContent,
      String migratedContent,
      String cachedOriginalContent,
      String cachedMigratedContent,
      Map<String, String> renames) {
    return changedWithCached(
        theme,
        null,
        originalContent,
        migratedContent,
        cachedOriginalContent,
        cachedMigratedContent,
        renames);
  }

  /** Same as {@link #changedWithCached(String, String, String, String, String, Map)} with id. */
  public static PSRegionCSSMigration changedWithCached(
      String theme,
      String templateId,
      String originalContent,
      String migratedContent,
      String cachedOriginalContent,
      String cachedMigratedContent,
      Map<String, String> renames) {
    if (theme == null || theme.isBlank()) {
      throw new IllegalArgumentException("theme must not be blank");
    }
    if (cachedOriginalContent == null || cachedMigratedContent == null) {
      throw new IllegalArgumentException("cached region CSS content must not be null");
    }
    return new PSRegionCSSMigration(
        theme,
        templateId,
        originalContent,
        migratedContent,
        cachedOriginalContent,
        cachedMigratedContent,
        renames,
        null,
        null);
  }

  /** Owning template id when known, may be {@code null} for legacy plans. */
  public String getTemplateId() {
    return templateId;
  }

  /** Name of the theme whose region CSS files the plan targets. */
  public String getTheme() {
    return theme;
  }

  /** {@code true} when the persisted CSS and/or the cached CSS must be rewritten. */
  public boolean isChanged() {
    return isPersistedChanged() || isCachedChanged();
  }

  /** {@code true} when the theme's persisted region CSS content must be rewritten. */
  public boolean isPersistedChanged() {
    return originalContent != null
        && migratedContent != null
        && !originalContent.equals(migratedContent);
  }

  /** {@code true} when the current session's cached region CSS content must be rewritten. */
  public boolean isCachedChanged() {
    return cachedOriginalContent != null
        && cachedMigratedContent != null
        && !cachedOriginalContent.equals(cachedMigratedContent);
  }

  /** Exact content of the persisted region CSS before the rename, or {@code null} if absent. */
  public String getOriginalContent() {
    return originalContent;
  }

  /** Content to write for the persisted region CSS after the rename, or {@code null} if absent. */
  public String getMigratedContent() {
    return migratedContent;
  }

  /** {@code true} when the session cache held a region CSS file when the plan was made. */
  public boolean hasCachedContent() {
    return cachedOriginalContent != null;
  }

  /** Exact content of the cached region CSS before the rename, or {@code null} when absent. */
  public String getCachedOriginalContent() {
    return cachedOriginalContent;
  }

  /** Content to write for the cached region CSS after the rename, or {@code null} when absent. */
  public String getCachedMigratedContent() {
    return cachedMigratedContent;
  }

  /** Old region id to new region id map applied by the plan, never {@code null}. */
  public Map<String, String> getRenames() {
    return renames;
  }

  @Override
  public String toString() {
    return "PSRegionCSSMigration{theme='" + theme + "', changed=" + isChanged() + '}';
  }
}
