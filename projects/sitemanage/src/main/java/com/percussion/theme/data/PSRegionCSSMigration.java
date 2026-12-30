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

/**
 * Planned migration of a theme's persisted region CSS file for a template region rename (issue
 * #9584).
 *
 * <p>The plan is computed before the template save writes anything and holds the exact original
 * and migrated file content. The save layer applies the migrated content after persisting the
 * template and restores the original bytes if a later step of the same save fails, so a template
 * save never leaves renamed regions behind stale {@code #oldId} rules.
 */
public final class PSRegionCSSMigration implements Serializable {
  private static final long serialVersionUID = 1L;

  private final String theme;
  private final boolean changed;
  private final String originalContent;
  private final String migratedContent;

  private PSRegionCSSMigration(
      String theme, boolean changed, String originalContent, String migratedContent) {
    this.theme = theme;
    this.changed = changed;
    this.originalContent = originalContent;
    this.migratedContent = migratedContent;
  }

  /** Creates a plan for a theme whose region CSS needs no migration. */
  public static PSRegionCSSMigration unchanged(String theme) {
    return new PSRegionCSSMigration(theme, false, null, null);
  }

  /** Creates a plan carrying the original and migrated content of the theme's region CSS file. */
  public static PSRegionCSSMigration changed(
      String theme, String originalContent, String migratedContent) {
    if (theme == null || theme.isBlank()) {
      throw new IllegalArgumentException("theme must not be blank");
    }
    if (originalContent == null || migratedContent == null) {
      throw new IllegalArgumentException("region CSS content must not be null");
    }
    return new PSRegionCSSMigration(theme, true, originalContent, migratedContent);
  }

  /** Name of the theme whose region CSS file the plan targets. */
  public String getTheme() {
    return theme;
  }

  /** {@code true} when the theme's region CSS file must be rewritten. */
  public boolean isChanged() {
    return changed;
  }

  /** Exact content of the region CSS file before the rename, or {@code null} when unchanged. */
  public String getOriginalContent() {
    return originalContent;
  }

  /** Content to write for the region CSS file after the rename, or {@code null} when unchanged. */
  public String getMigratedContent() {
    return migratedContent;
  }

  @Override
  public String toString() {
    return "PSRegionCSSMigration{theme='" + theme + "', changed=" + changed + '}';
  }
}
