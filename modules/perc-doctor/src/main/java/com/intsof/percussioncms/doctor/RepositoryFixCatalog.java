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
package com.intsof.percussioncms.doctor;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Registry of the {@code PSRxFix} database fix-up modules folded into {@code perc-doctor}
 * (issue #8197).
 *
 * <p>Each entry pairs the user-visible fix operation name (the {@code IPSFix.getOperation()}
 * string the Admin Doctor UI and REST surface speak) with the implementing fix class (the
 * {@code com.percussion.rxfix.dbfixes.*} class the legacy {@code PSRxFixCmd} runner loads).
 * Entries follow the execution order of {@code PSRxFix}'s fix list.
 *
 * <p>This catalog is data only: the standalone CLI never touches the repository database on the
 * preview path, and apply delegates to the CMS {@code PSRxFixCmd} runner via {@link
 * FixRepositoryCommand}.
 */
public final class RepositoryFixCatalog {

  /** One selectable repository fix-up module. */
  public static final class FixEntry {
    private final String operation;
    private final String fixClass;
    private final String description;

    /**
     * Constructs a new instance.
     *
     * @param operation user-visible operation name (never blank)
     * @param fixClass fully qualified fix class name (never blank)
     * @param description one-line operator description (never blank)
     */
    public FixEntry(String operation, String fixClass, String description) {
      if (operation == null || operation.isBlank()) {
        throw new IllegalArgumentException("operation is required");
      }
      if (fixClass == null || fixClass.isBlank()) {
        throw new IllegalArgumentException("fixClass is required");
      }
      if (description == null || description.isBlank()) {
        throw new IllegalArgumentException("description is required");
      }
      this.operation = operation.trim();
      this.fixClass = fixClass.trim();
      this.description = description.trim();
    }

    /** @return user-visible operation name */
    public String getOperation() {
      return operation;
    }

    /** @return fully qualified fix class name */
    public String getFixClass() {
      return fixClass;
    }

    /** @return one-line operator description */
    public String getDescription() {
      return description;
    }
  }

  private static final String FIX_PACKAGE = "com.percussion.rxfix.dbfixes.";

  private static final List<FixEntry> ENTRIES;

  static {
    List<FixEntry> entries = new ArrayList<>();
    entries.add(
        new FixEntry(
            "Fix the next number",
            FIX_PACKAGE + "PSFixNextNumberTable",
            "Repairs the next-number table used for content id allocation."));
    entries.add(
        new FixEntry(
            "Fix content status history",
            FIX_PACKAGE + "PSFixContentStatusHistory",
            "Repairs orphaned or inconsistent content status history rows."));
    entries.add(
        new FixEntry(
            "Fix orphaned slots",
            FIX_PACKAGE + "PSFixOrphanedSlots",
            "Removes slot references whose owning content no longer exists."));
    entries.add(
        new FixEntry(
            "Fix broken relationships",
            FIX_PACKAGE + "PSFixBrokenRelationships",
            "Repairs relationship rows pointing at missing content."));
    entries.add(
        new FixEntry(
            "Fix invalid folders",
            FIX_PACKAGE + "PSFixInvalidFolders",
            "Repairs folder rows that fail structural validation."));
    entries.add(
        new FixEntry(
            "Fix orphaned folders",
            FIX_PACKAGE + "PSFixOrphanedFolders",
            "Removes folder rows orphaned from the folder tree."));
    entries.add(
        new FixEntry(
            "Remove folder relationships where owner is not a folder",
            FIX_PACKAGE + "PSFixInvalidFolderRelationships",
            "Removes folder relationships owned by non-folder objects."));
    entries.add(
        new FixEntry(
            "Fix dangling associations",
            FIX_PACKAGE + "PSFixDanglingAssociations",
            "Removes associations pointing at deleted content."));
    entries.add(
        new FixEntry(
            "Fix ACLs for Views",
            FIX_PACKAGE + "PSFixCommunityVisibilityForViews",
            "Repairs community visibility ACLs on views."));
    entries.add(
        new FixEntry(
            "Fix Translation Relationships",
            FIX_PACKAGE + "PSFixTranslationRelationships",
            "Repairs translation relationship rows."));
    entries.add(
        new FixEntry(
            "Fix invalid sys_title",
            FIX_PACKAGE + "PSFixInvalidSysTitle",
            "Repairs invalid sys_title values."));
    entries.add(
        new FixEntry(
            "Fix invalid sites in Allowed Sites property of Folders",
            FIX_PACKAGE + "PSFixAllowedSitePropertiesWithBadSites",
            "Removes invalid site references from folder allowed-sites properties."));
    entries.add(
        new FixEntry(
            "Clear deleted content from the Incremental queue",
            FIX_PACKAGE + "PSFixOrphanedContentChangeEvents",
            "Clears incremental-publishing queue entries for deleted content."));
    entries.add(
        new FixEntry(
            "Fix relationships with zeros in the relationship properties.",
            FIX_PACKAGE + "PSFixZerosInRelationshipProperties",
            "Repairs relationship property rows containing zero ids."));
    entries.add(
        new FixEntry(
            "Remove orphaned managed links.",
            FIX_PACKAGE + "PSFixOrphanedManagedLinks",
            "Removes managed links whose target content no longer exists."));
    entries.add(
        new FixEntry(
            "Remove stale data from all content types and contentstatushistory tables.",
            FIX_PACKAGE + "PSFixStaleDataForContentTypes",
            "Removes stale rows left behind by content type changes."));
    entries.add(
        new FixEntry(
            "Removes items currently left in the page catalog.",
            FIX_PACKAGE + "PSFixPageCatalog",
            "Clears leftover page catalog entries."));
    entries.add(
        new FixEntry(
            "Fix ACLs",
            FIX_PACKAGE + "PSFixAcls",
            "Repairs access control list rows."));
    entries.add(
        new FixEntry(
            "Fix FormUrls",
            FIX_PACKAGE + "PSFixFormUrl",
            "Repairs form URL rows."));
    entries.add(
        new FixEntry(
            "Fix Widgets Visibility",
            FIX_PACKAGE + "PSFixWidgetVisibility",
            "Repairs widget visibility rows."));
    ENTRIES = Collections.unmodifiableList(entries);
  }

  private RepositoryFixCatalog() {}

  /**
   * All known repository fix modules in {@code PSRxFix} execution order.
   *
   * @return unmodifiable fix list, never {@code null} or empty
   */
  public static List<FixEntry> entries() {
    return ENTRIES;
  }

  /**
   * Look up a fix by user-visible operation name (exact match after trim).
   *
   * @param operation operation name; may be null
   * @return matching entry, or null when not found
   */
  public static FixEntry find(String operation) {
    if (operation == null) {
      return null;
    }
    String wanted = operation.trim();
    for (FixEntry entry : ENTRIES) {
      if (entry.getOperation().equals(wanted)) {
        return entry;
      }
    }
    return null;
  }

  /**
   * Resolve user-selected operation names to fix class names for the legacy runner, preserving
   * selection order and dropping blanks/duplicates.
   *
   * @param operations selected operation names; required, at least one non-blank known name
   * @return fix class names in selection order
   * @throws IllegalArgumentException when the selection is empty or names an unknown fix
   */
  public static List<String> classesFor(List<String> operations) {
    Map<String, String> resolved = new LinkedHashMap<>();
    if (operations != null) {
      for (String operation : operations) {
        if (operation == null || operation.isBlank()) {
          continue;
        }
        FixEntry entry = find(operation);
        if (entry == null) {
          throw new IllegalArgumentException("Unknown repository fix: " + operation.trim());
        }
        resolved.putIfAbsent(entry.getOperation(), entry.getFixClass());
      }
    }
    if (resolved.isEmpty()) {
      throw new IllegalArgumentException(FixRepositoryCommand.NO_SELECTION);
    }
    return new ArrayList<>(resolved.values());
  }

  /**
   * Validate a user selection and return the matched entries in selection order.
   *
   * @param operations selected operation names; required
   * @return matched entries in selection order
   * @throws IllegalArgumentException when the selection is empty or names an unknown fix
   */
  public static List<FixEntry> entriesFor(List<String> operations) {
    Map<String, FixEntry> resolved = new LinkedHashMap<>();
    if (operations != null) {
      for (String operation : operations) {
        if (operation == null || operation.isBlank()) {
          continue;
        }
        FixEntry entry = find(operation);
        if (entry == null) {
          throw new IllegalArgumentException("Unknown repository fix: " + operation.trim());
        }
        resolved.putIfAbsent(entry.getOperation(), entry);
      }
    }
    if (resolved.isEmpty()) {
      throw new IllegalArgumentException(FixRepositoryCommand.NO_SELECTION);
    }
    return new ArrayList<>(resolved.values());
  }

  /**
   * Validate that every selected operation name is known.
   *
   * @param operations selected operation names; required
   * @throws IllegalArgumentException when the selection is empty or names an unknown fix
   */
  public static void requireKnown(List<String> operations) {
    entriesFor(operations);
  }
}
