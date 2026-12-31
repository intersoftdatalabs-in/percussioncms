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
package com.percussion.i18n;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

/**
 * Automated parity guard between Content Explorer TypeScript message keys ({@code
 * WebUI/src/main/ts/contentExplorer/messages.ts}) and {@code CmsUi.tmx} (issue #8071, parent
 * #4530).
 *
 * <p>Asserts zero uncataloged {@code perc.ui.explorer@} keys, zero duplicate {@code tuid} entries,
 * and matching {@code en-us} source segments for every key defined in {@code messages.ts}.
 */
public class PSExplorerMessagesTmxParityTest {

  private static final String PREFIX = "perc.ui.explorer@";
  private static final Pattern DOUBLE_QUOTED_KEY =
      Pattern.compile("\"(perc\\.ui\\.explorer@[^\"]+)\"");
  private static final Pattern SINGLE_QUOTED_KEY =
      Pattern.compile("'(perc\\.ui\\.explorer@[^']+)'");
  private static final Pattern PLACEHOLDER = Pattern.compile("\\{[^}]+\\}");

  /** Segments parsed from {@code CmsUi.tmx} for {@code perc.ui.explorer@} keys (issue #8505). */
  private record ExplorerTmxSegs(
      Map<String, List<String>> enSegsByTuid,
      Map<String, String> louSegByTuid,
      Map<String, Map<String, String>> nonEnSegsByTuid) {}

  /** Parity violations collected for {@code perc.ui.explorer@} keys (issue #8505). */
  private static final class ParityViolations {
    private final List<String> missing = new ArrayList<>();
    private final List<String> mismatchedOrDuplicate = new ArrayList<>();
    private final List<String> missingLou = new ArrayList<>();
    private final List<String> placeholderMismatches = new ArrayList<>();
  }

  @Test
  public void allContentExplorerKeys_areCatalogedInCmsUiTmx() throws Exception {
    Path messagesTs = resolveExplorerMessagesTs();
    assertNotNull(messagesTs, "WebUI/src/main/ts/contentExplorer/messages.ts not found");

    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");

    Set<String> tsKeys = extractExplorerKeys(Files.readString(messagesTs, StandardCharsets.UTF_8));
    assertFalse(tsKeys.isEmpty(), "Expected perc.ui.explorer@ keys in messages.ts");

    ParityViolations violations = checkExplorerKeys(tsKeys, parseExplorerSegs(cmsUi));

    assertTrue(
        violations.missing.isEmpty(),
        "Uncataloged perc.ui.explorer@ keys in messages.ts missing from CmsUi.tmx: "
            + violations.missing);
    assertTrue(
        violations.mismatchedOrDuplicate.isEmpty(),
        "Duplicate or mismatched en-us <seg> for perc.ui.explorer@ keys: "
            + violations.mismatchedOrDuplicate);
    assertTrue(
        violations.missingLou.isEmpty(),
        "perc.ui.explorer@ keys missing lou draft <seg> in CmsUi.tmx: " + violations.missingLou);
    assertTrue(
        violations.placeholderMismatches.isEmpty(),
        "Translated perc.ui.explorer@ segments altered interpolation placeholders: "
            + violations.placeholderMismatches);
  }

  private static ExplorerTmxSegs parseExplorerSegs(Path cmsUi) throws Exception {
    Map<String, List<String>> enSegsByTuid = new LinkedHashMap<>();
    Map<String, String> louSegByTuid = new LinkedHashMap<>();
    Map<String, Map<String, String>> nonEnSegsByTuid = new LinkedHashMap<>();
    NodeList tus = parse(cmsUi).getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!tuid.startsWith(PREFIX)) {
        continue;
      }
      List<String> enSegs = enSegsByTuid.computeIfAbsent(tuid, k -> new ArrayList<>());
      Map<String, String> nonEnSegs =
          nonEnSegsByTuid.computeIfAbsent(tuid, k -> new LinkedHashMap<>());
      collectTuSegs(tu, tuid, enSegs, nonEnSegs, louSegByTuid);
    }
    return new ExplorerTmxSegs(enSegsByTuid, louSegByTuid, nonEnSegsByTuid);
  }

  private static void collectTuSegs(
      Element tu,
      String tuid,
      List<String> enSegs,
      Map<String, String> nonEnSegs,
      Map<String, String> louSegByTuid) {
    NodeList tuvs = tu.getElementsByTagName("tuv");
    for (int j = 0; j < tuvs.getLength(); j++) {
      Element tuv = (Element) tuvs.item(j);
      String lang = tuv.getAttribute("xml:lang").toLowerCase(Locale.ROOT);
      NodeList segs = tuv.getElementsByTagName("seg");
      if (segs.getLength() == 0) {
        continue;
      }
      String text = segs.item(0).getTextContent();
      if ("en-us".equals(lang)) {
        enSegs.add(text);
      } else {
        collectNonEnSeg(lang, text, tuid, nonEnSegs, louSegByTuid);
      }
    }
  }

  private static void collectNonEnSeg(
      String lang,
      String text,
      String tuid,
      Map<String, String> nonEnSegs,
      Map<String, String> louSegByTuid) {
    nonEnSegs.put(lang, text);
    if ("lou".equals(lang)) {
      louSegByTuid.put(tuid, text);
    }
  }

  private static ParityViolations checkExplorerKeys(Set<String> tsKeys, ExplorerTmxSegs segs) {
    ParityViolations violations = new ParityViolations();
    for (String tuid : tsKeys) {
      checkSingleExplorerKey(tuid, segs, violations);
    }
    return violations;
  }

  private static void checkSingleExplorerKey(
      String tuid, ExplorerTmxSegs segs, ParityViolations violations) {
    String expectedEn = tuid.substring(PREFIX.length());
    List<String> enSegs = segs.enSegsByTuid().get(tuid);
    if (enSegs == null || enSegs.isEmpty()) {
      violations.missing.add(tuid);
      return;
    }
    if (enSegs.size() != 1 || !expectedEn.equals(enSegs.get(0))) {
      violations.mismatchedOrDuplicate.add(tuid + " -> " + enSegs);
    }
    String lou = segs.louSegByTuid().get(tuid);
    if (lou == null || lou.isBlank()) {
      violations.missingLou.add(tuid);
    }
    collectPlaceholderMismatches(tuid, expectedEn, segs, violations);
  }

  private static void collectPlaceholderMismatches(
      String tuid, String expectedEn, ExplorerTmxSegs segs, ParityViolations violations) {
    List<String> expectedPlaceholders = extractPlaceholders(expectedEn);
    if (expectedPlaceholders.isEmpty()) {
      return;
    }
    for (Map.Entry<String, String> entry :
        segs.nonEnSegsByTuid().getOrDefault(tuid, Map.of()).entrySet()) {
      collectPlaceholderMismatch(tuid, expectedPlaceholders, entry, violations);
    }
  }

  private static void collectPlaceholderMismatch(
      String tuid,
      List<String> expectedPlaceholders,
      Map.Entry<String, String> entry,
      ParityViolations violations) {
    List<String> actualPlaceholders = extractPlaceholders(entry.getValue());
    if (!expectedPlaceholders.equals(actualPlaceholders)) {
      violations.placeholderMismatches.add(
          tuid
              + " ["
              + entry.getKey()
              + "] expected="
              + expectedPlaceholders
              + " actual="
              + actualPlaceholders);
    }
  }

  /**
   * Batch-A slices for issue #8486: the first 120 {@code perc.ui.explorer@} keys in {@code
   * CmsUi.tmx} document order that were still missing {@code de} after the #8079 de-120 slice
   * (PR #8089), back-filled in {@code de} plus the other nine batch-A locales ({@code es}, {@code
   * fr}, {@code it}, {@code nl}, {@code pt}, {@code sv}, {@code nb}, {@code pl}, {@code tr}) via
   * {@code i18n_translate_direct.py}. Slice 1 covers the first 60 keys through {@code No pages or
   * assets were moved} (PR #8502); slice 2 continues in document order with the next 60 keys
   * through {@code That site name is not valid. Use letters, digits, spaces, hyphens, or
   * underscores.}. Later #8486 slices continue in document order after that key and extend this
   * list. Slice 3 (issue #8079, continuing the #8486 batch-A order) adds the next 60 keys in
   * document order through {@code Hide items}. Slice 4 (issue #8079) continues in document order
   * after {@code Hide items} with the next 60 keys missing {@code de}, through {@code This
   * relationship has no slot for a snippet template}. Slice 5 (issue #8486) continues in document
   * order after that key with the next 60 keys missing {@code de}, through {@code Select a slot
   * before creating a new item}. Slice 6 (issue #8486) continues in document order after that
   * key with the next 120 keys missing {@code de}, through {@code Loading translation locales…}
   * (per-locale fills also cover interleaved batch-A cells already complete in {@code de} but
   * missing in the other batch-A locales, so es/fr/it/nl/pt/sv/nb/pl/tr insertion counts exceed
   * 120). Later #8486 slices continue in document order after that key and extend this list;
   * 513 {@code de}-missing explorer keys remained after slice 6.
   */
  private static final List<String> BATCH_A_8486_ENGLISH =
      List.of(
          "Selected column order",
          "Resize column",
          "Reset column width",
          "Filter items by name",
          "Filter by type",
          "Filter by category",
          "All",
          "Clear filter",
          "No items match the current filter",
          "That folder name contains a character that cannot be stored",
          "Create Page",
          "Page name",
          "Content type",
          "Enter a page name",
          "Choose a page content type",
          "No page content type is available",
          "Enter a page name without path separators",
          "Could not create the page (name in use or folder is not writable)",
          "This page type has no template",
          "Create Asset",
          "Enter an asset name",
          "Choose an asset type",
          "No asset type is available",
          "Enter an asset name without path separators",
          "Could not create the asset (name in use or folder is not writable)",
          "Could not rename the item (name in use, locked, or not an item)",
          "That name is not valid",
          "That item name contains a character that cannot be stored",
          "Rename folder",
          "A folder with that name is already in this folder",
          "Use Rename Site to rename a site. Folder Rename does not rename sites.",
          "Move to folder",
          "Destination folder path",
          "That destination path contains a character that cannot be stored",
          "Enter a destination folder path",
          "The selected item or destination folder was not found",
          "Could not move the item to that folder (destination conflict)",
          "Copy",
          "Copy to folder",
          "Clone",
          "Clone to folder",
          "New item name",
          "Enter a new item name",
          "That name contains a character that cannot be stored",
          "That name is not valid (single segment, no slashes)",
          "An item named {name} already exists in that folder",
          "Could not list the destination folder {path}",
          "Retry rename",
          "Could not clone {name} to that folder (destination conflict)",
          "Could not rename the cloned copy of {name} to {newName}; the copy remains at"
              + " {copy}. Retry the rename or open the destination folder to find it.",
          "Copy selected to folder",
          "Copied {count} item(s) to {path}",
          "Copied {count} item(s) to {path}; some copies failed and were not rolled back",
          "No checked items were copied",
          "Copy failed for: {details}",
          "Copied: {names}",
          "Move selected to folder",
          "Moved {count} item(s) to {path}",
          "Moved {count} item(s) to {path}; some moves failed and were not rolled back",
          "No pages or assets were moved",
          "Move failed for: {details}",
          "Could not delete the item (in use, locked, or not a recyclable item)",
          "Could not restore the item (destination already has that name)",
          "Empty recycle bin",
          "The recycle bin was not found",
          "Could not empty the recycle bin (one or more items could not be purged)",
          "Permanently empty the recycle bin? This cannot be undone.",
          "Permanently delete {count} item(s) from the recycle bin? This cannot be undone.",
          "Loading the recycle bin contents…",
          "The recycle bin is already empty — there is nothing to delete.",
          "Could not load the recycle bin contents.",
          "Loading actions…",
          "Could not load the available actions.",
          "Removed {count} item(s) from the recycle bin: {names}",
          "…and {count} more",
          "Could not purge the item (in use or locked)",
          "Permanently purge this recycled item? This cannot be undone.",
          "Are you sure you want to delete this item?",
          "You do not have permission to perform this action",
          "Your session has expired. Please log in again.",
          "Enter new name",
          "Something went wrong",
          "Content Explorer could not start because the application session is not"
              + " available. Reload the page or sign in again.",
          "Clipboard",
          "Clipboard mode",
          "Cut",
          "Add to clipboard",
          "Clear clipboard",
          "Paste",
          "Clipboard is empty",
          "Select a destination folder before pasting",
          "Paste as Link",
          "Link",
          "The selected item or folder was not found",
          "Share the clipboard items into this folder without copying them",
          "Unlink from Folder",
          "Remove this item from the current folder? The item itself is kept.",
          "Item removed from the folder.",
          "Cannot remove the item from its last folder.",
          "The item could not be removed from the folder.",
          "That item is already linked in the destination folder",
          "You do not have permission to link that item",
          "The item cannot be removed from its last folder",
          "You do not have permission to remove that item from the folder",
          "Item",
          "Run",
          "of",
          "The wizard could not be completed",
          "Source site",
          "Target site",
          "Options",
          "Site copy panel",
          "Show or hide site copy wizard",
          "Open a site under Sites to copy it.",
          "Rename Site",
          "Show or hide rename site",
          "Rename site panel",
          "Open a site under Sites to rename it.",
          "New site name",
          "That site name is not valid. Use letters, digits, spaces, hyphens, or underscores.",
          "You do not have permission to rename this site.",
          "A site or site folder already uses that name.",
          "The site could not be renamed.",
          "Site copy completed",
          "Site copy was rejected (HTTP 400). Check the source site and target name.",
          "You do not have permission to copy this site (HTTP 403).",
          "Site copy conflicts with an existing site or a copy already in progress (HTTP 409).",
          "Site type",
          "Site details",
          "Base template",
          "Create site panel",
          "Show or hide create site wizard",
          "Template name",
          "Creates a traditional repository site. Managed navigation is optional. A page"
              + " template is not required.",
          "Creates a page-based site. Managed navigation is required. Choose a page template"
              + " on the next step.",
          "Creates a Virtual site. Managed navigation and a page template are not used. Git"
              + " source path can be set here or later on Developer Sites.",
          "Git source (root path, config file) is configured on Developer → Sites after create"
              + " if you skip the optional path below.",
          "Git root path (optional)",
          "Optional filesystem path for virtual.sourceKind git-filesystem. Leave blank to"
              + " finish source settings on Developer → Sites.",
          "Root path must not contain .. segments.",
          "Repository",
          "Traditional",
          "Include managed navigation",
          "When unchecked, the site folder is created without a NavTree or homepage. You can add"
              + " navigation later in Explorer. Virtual Sites do not use this option.",
          "Page sites always include managed navigation.",
          "Loading base templates…",
          "Could not load base templates",
          "Enter a valid site name",
          "Enter a valid site name, template name, and base template",
          "You do not have permission to create a site",
          "Could not create the site (invalid name or existing NavTree)",
          "Create site",
          "Creating site…",
          "Site {name} created",
          "Subfolder Copy",
          "Source folder",
          "Subfolder copy panel",
          "Show or hide subfolder copy wizard",
          "Open a folder to copy it to another location.",
          "Folder copy needs a source folder and a destination folder (HTTP 400)",
          "You do not have permission to copy this folder (HTTP 403)",
          "The source or destination folder was not found (HTTP 404). The source folder was not"
              + " deleted.",
          "Could not copy the folder (destination conflict, HTTP 409). The source folder was not"
              + " deleted.",
          "Dependencies",
          "Outgoing relationships",
          "Incoming relationships",
          "Active Assembly links",
          "Site / taxonomy edges",
          "Local dependencies",
          "Reverse dependencies",
          "Client-side preview",
          "Loading relationship summary…",
          "Could not load relationship summary",
          "This item was not found.",
          "No known dependencies for this item.",
          "Show or hide dependency viewer",
          "Dependency viewer panel",
          "Select a content item to view its dependencies.",
          "Show items",
          "Hide items",
          "Loading dependency items…",
          "Could not load dependency items",
          "No items in this dimension.",
          "You do not have permission to view these items.",
          "These items were not found.",
          "Reveal",
          "IA Relationships",
          "Client-side preview (full graph pending rest enhancement)",
          "Loading IA relationships…",
          "Could not load IA relationships",
          "Show or hide IA relationships",
          "IA relationships panel",
          "Select a content item to view IA relationships.",
          "Remove this relationship from the selected item?",
          "Remove relationship",
          "Relationship removed.",
          "No removable relationships for this item.",
          "The relationship could not be removed.",
          "You do not have permission to remove this relationship.",
          "This relationship cannot be removed.",
          "Remove all relationships",
          "Remove every owned relationship on the selected item? Folder relationships stay.",
          "Relationships removed.",
          "Add relationship",
          "Target item id",
          "Relationship type",
          "Relationship added.",
          "The relationship could not be added.",
          "You do not have permission to add this relationship.",
          "This relationship cannot be added.",
          "Move this Active Assembly relationship up one position?",
          "Move this Active Assembly relationship down one position?",
          "Move relationship",
          "Relationship moved.",
          "The relationship could not be moved.",
          "You do not have permission to move this relationship.",
          "This relationship cannot be moved.",
          "Open this related item in the editor?",
          "Open related item",
          "Opened the related item in the editor.",
          "Folders are not opened in the editor",
          "This relationship has no content id",
          "You do not have permission to open this related item (HTTP 403)",
          "This related item was not found (HTTP 404)",
          "Could not open this related item",
          "Preview snippet",
          "Could not open the snippet preview",
          "Change template",
          "Change snippet template",
          "Snippet template",
          "Choose a snippet template",
          "Snippet template changed.",
          "The snippet template could not be changed (HTTP 400)",
          "You are not allowed to change this snippet template (HTTP 403)",
          "This snippet template could not be saved (HTTP 409)",
          "Choose a snippet template before applying.",
          "Choose a different snippet template. The current template is not saved again",
          "Folder relationships do not have a snippet template",
          "Only an Active Assembly relationship can change its snippet template",
          "This relationship has no slot for a snippet template",
          "That snippet template is not allowed for this slot",
          "Could not change the snippet template",
          "Slot",
          "Move to slot",
          "Move to another slot",
          "Destination slot",
          "Choose a different slot",
          "Relationship moved to the other slot.",
          "The relationship could not be moved to that slot (HTTP 400)",
          "You are not allowed to move this relationship to that slot (HTTP 403)",
          "This relationship could not be moved to that slot (HTTP 409)",
          "Choose a different slot before moving.",
          "Choose a different slot. The current slot is not saved again",
          "Folder relationships are not moved to a slot",
          "Only an Active Assembly relationship can move to another slot",
          "This relationship has no slot to move from",
          "This relationship has no snippet template to keep on the other slot",
          "That slot is not on this page",
          "Could not move the relationship to another slot",
          "Link existing item",
          "Link into slot",
          "Link an existing item into this slot",
          "Existing item id",
          "Item linked into the slot.",
          "The item could not be linked into that slot (HTTP 400)",
          "You are not allowed to link an item into that slot (HTTP 403)",
          "This item could not be linked into that slot (HTTP 409)",
          "Enter the id of an existing page or asset.",
          "That target is not an existing page or asset.",
          "Select a slot before linking an existing item",
          "Choose a snippet template before linking.",
          "Could not link the item into the slot",
          "Select row",
          "Paste as link",
          "Paste links into slot",
          "Paste clipboard items as links into this slot",
          "Items to link",
          "Snippet template for the pasted links",
          "Items pasted as links into the slot.",
          "The items could not be pasted as links into that slot (HTTP 400)",
          "You are not allowed to paste links into that slot (HTTP 403)",
          "These items could not be pasted as links into that slot (HTTP 409)",
          "Copy an item to the clipboard first, then paste it as a link.",
          "Cut items cannot be pasted as links. Copy the item first.",
          "Select a slot before pasting as a link",
          "That slot has no snippet template for pasted links.",
          "Could not paste the items as links into the slot",
          "Create new item",
          "Create in slot",
          "Create a new item in this slot",
          "Choose a content type",
          "Created the item in the slot.",
          "The item could not be created in that slot (HTTP 400)",
          "You are not allowed to create an item in that slot (HTTP 403)",
          "This item could not be created in that slot (HTTP 409)",
          "Choose a content type before creating.",
          "That content type is not allowed for this slot",
          "Choose a folder before creating.",
          "Choose a snippet template before creating.",
          "Select a slot before creating a new item",
          "Could not create the item in the slot",
          "The editor did not open.",
          "Type to search…",
          "Searching…",
          "No results",
          "Search failed",
          "That search query contains a character that cannot be stored",
          "Reveal in folder",
          "You do not have permission to open this item",
          "Saved search",
          "Select a saved search…",
          "Run saved search",
          "Loading saved searches…",
          "No saved searches available",
          "Could not load saved searches",
          "Retry loading saved searches",
          "Custom URL views cannot be run from the saved-search list",
          "Open in Views",
          "Custom URL views are managed from Developer Views",
          "Rename saved search",
          "Delete saved search",
          "New display name",
          "Enter a name for the saved search",
          "Could not rename the saved search",
          "Saved search renamed",
          "Delete this saved search?",
          "Could not delete the saved search",
          "Saved search deleted",
          "Edit criteria",
          "Load this saved search into the filters",
          "Save criteria",
          "Save the current filters to this saved search",
          "Saved search {name} loaded",
          "Could not load the saved search criteria",
          "Edit the query or filters before saving criteria",
          "Load the saved search criteria before saving",
          "Could not save the saved search criteria",
          "Saved search {name} updated",
          "Display format",
          "Default columns",
          "Could not load display formats",
          "Apply columns",
          "Select a folder before changing columns (HTTP 400)",
          "Could not save list columns",
          "Server actions",
          "Could not load server actions",
          "Could not load visibility details for this item. Menus stay fully visible.",
          "Retry visibility details",
          "Explorer view tools",
          "Explorer menu bar",
          "Content Explorer help",
          "About Content Explorer",
          "Percussion CMS Content Explorer — modern SPA shell (DCE parity program).",
          "Show or hide search",
          "Show or hide folder security",
          "Search panel",
          "Folder security panel",
          "Folder Security",
          "Open or select a folder to edit security and properties.",
          "No folderId supplied. Append ?folderId=<id> to this URL.",
          "Loading permissions",
          "Failed to load folder permissions",
          "Permissions saved",
          "Failed to save permissions",
          "View-only (you do not have ADMIN access)",
          "Confirm self-lockout",
          "Saving these changes will remove your access to this folder. Continue?",
          "Save anyway",
          "Add principal",
          "Folder properties",
          "Community id",
          "Workflow id",
          "Item properties",
          "Show or hide item properties",
          "Item properties panel",
          "Select a page, file, or asset to view or save properties.",
          "Loading item properties",
          "Display title",
          "Clear display title",
          "Saved display title",
          "Save properties",
          "Properties saved",
          "Details",
          "State",
          "Checked out to",
          "Last modified by",
          "Created",
          "Last modified",
          "Last published",
          "Scheduled publish",
          "Scheduled unpublish",
          "Size",
          "Summary",
          "—",
          "View-only (you do not have write access)",
          "Name is required to save item properties.",
          "Item not found.",
          "Could not save properties (folder selected, name in use, or item locked).",
          "Select item",
          "Item type",
          "Open folder",
          "Select all items on this page",
          "Clear all items on this page",
          "1 item selected",
          "{count} items selected",
          "Show or hide clipboard",
          "1 item added to clipboard",
          "{count} items added to clipboard",
          "Recent",
          "Show or hide recent items",
          "Recent items",
          "No recently opened items",
          "Clear recent items",
          "Remove from recent items",
          "That item is no longer available and was removed from recent items",
          "Translations",
          "Show or hide translations",
          "Translations panel",
          "Select a content item to view locales and create translation variants.",
          "Loading translation locales…");

  /** Batch-A locales back-filled for issue #8486 (base tags; regionals inherit via lookup chain). */
  private static final List<String> BATCH_A_8486_LOCALES =
      List.of("de", "es", "fr", "it", "nl", "pt", "sv", "nb", "pl", "tr");

  @Test
  public void batchALocales_haveNonBlankCoverageForBatch8486Keys() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> segsByTuidAndLang = new LinkedHashMap<>();
    Document doc = parse(cmsUi);
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      Map<String, String> byLang =
          segsByTuidAndLang.computeIfAbsent(tu.getAttribute("tuid"), k -> new LinkedHashMap<>());
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        String lang = tuv.getAttribute("xml:lang").toLowerCase(Locale.ROOT);
        NodeList segs = tuv.getElementsByTagName("seg");
        if (segs.getLength() > 0) {
          byLang.put(lang, segs.item(0).getTextContent());
        }
      }
    }
    List<String> gaps = new ArrayList<>();
    for (String en : BATCH_A_8486_ENGLISH) {
      String tuid = PREFIX + en;
      Map<String, String> byLang = segsByTuidAndLang.getOrDefault(tuid, Map.of());
      for (String loc : BATCH_A_8486_LOCALES) {
        String seg = byLang.get(loc);
        if (seg == null || seg.isBlank()) {
          gaps.add(tuid + " [" + loc + "]");
        }
      }
    }
    assertTrue(
        gaps.isEmpty(),
        "CmsUi.tmx perc.ui.explorer@ batch-A (#8486) keys missing non-blank batch-A TUVs: "
            + gaps);
  }

  private static List<String> extractPlaceholders(String text) {
    List<String> tokens = new ArrayList<>();
    Matcher m = PLACEHOLDER.matcher(text);
    while (m.find()) {
      tokens.add(m.group());
    }
    Collections.sort(tokens);
    return tokens;
  }

  private static Set<String> extractExplorerKeys(String source) {
    Set<String> keys = new LinkedHashSet<>();
    Matcher doubleMatcher = DOUBLE_QUOTED_KEY.matcher(source);
    while (doubleMatcher.find()) {
      keys.add(doubleMatcher.group(1));
    }
    Matcher singleMatcher = SINGLE_QUOTED_KEY.matcher(source);
    while (singleMatcher.find()) {
      keys.add(singleMatcher.group(1));
    }
    return keys;
  }

  private static Path resolveExplorerMessagesTs() {
    Path rel = Paths.get("WebUI", "src", "main", "ts", "contentExplorer", "messages.ts");
    Path dir = Paths.get("").toAbsolutePath().normalize();
    for (int i = 0; i < 4 && dir != null; i++) {
      Path candidate = dir.resolve(rel);
      if (Files.isRegularFile(candidate)) {
        return candidate;
      }
      dir = dir.getParent();
    }
    return null;
  }

  private static Path resolveCmsUiTmx() {
    Path[] candidates =
        new Path[] {
          Paths.get("src", "main", "resources", "i18n", "CmsUi.tmx"),
          Paths.get("modules", "perc-i18n", "src", "main", "resources", "i18n", "CmsUi.tmx")
        };
    for (Path c : candidates) {
      Path abs = c.toAbsolutePath().normalize();
      if (Files.isRegularFile(abs)) {
        return abs;
      }
    }
    return null;
  }

  private static Document parse(Path xml) throws Exception {
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
    factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
    factory.setXIncludeAware(false);
    factory.setExpandEntityReferences(false);
    try (var in = Files.newInputStream(xml)) {
      return factory.newDocumentBuilder().parse(new InputSource(in));
    }
  }

  /**
   * Batch-B slices for issue #8487: slice 1 is the first 60 {@code perc.ui.explorer@} keys in
   * {@code CmsUi.tmx} document order missing {@code ar} at slice start, back-filled in {@code
   * ar}, {@code bn}, {@code he}, {@code hi}, {@code ja-jp}, {@code ru}, {@code te}, {@code uk},
   * {@code zh-cn}, {@code zh-tw} via {@code i18n_translate_direct.py} (zh-tw converted with
   * OpenCC {@code s2tw}). Slice 2 continues in document order with the next 60 keys missing
   * {@code ar} after {@code Purged {count} item(s)} (through {@code Compact}), back-filled the
   * same way. Slice 3 adds the next 60 keys in document order after {@code Compact} (through
   * {@code No pages or assets were moved}). Slice 4 adds the next 60 keys in document order after
   * {@code No pages or assets were moved} (through {@code That site name is not valid. Use
   * letters, digits, spaces, hyphens, or underscores.}), back-filled the same way (zh-tw derived
   * from zh-cn via OpenCC {@code s2tw}); the per-locale doc-order fill also covers interleaved
   * batch-B cells already complete in {@code ar} but missing in bn/hi/te/zh-tw. The final #8487
   * slice back-fills every remaining {@code perc.ui.explorer@} key in the ten batch-B locales (ar
   * 812, bn 859, he 812, hi 845, ja-jp 812, ru 811, te 857, uk 812, zh-cn 812 inserted via {@code
   * i18n_translate_direct.py} with {@code --tuid-prefix perc.ui.explorer@ --batch-size 25}; zh-tw
   * 816 derived from zh-cn via OpenCC {@code s2tw}), restores engine-translated placeholder names
   * to the English {@code {...}} tokens (258 cells, including 3 hi cells whose {@code {count}} was
   * dropped entirely), and converts literal ASCII {@code u200c} artifacts in {@code te} segments to
   * real U+200C ZWNJ; TMX and the shared cache are updated together. With batch B complete,
   * {@link #batchBLocales_haveNonBlankCoverageForAllExplorerKeys} enforces non-blank batch-B
   * coverage (and placeholder parity) for every explorer key in the TMX directly, so no further
   * slice list extension is needed.
   */
  private static final List<String> BATCH_B_8487_ENGLISH =
      List.of(
          "Take down (unpublish)",
          "Take down",
          "Take down (unpublish) {name} from its site?",
          "Linked pages stay published.",
          "Publish date",
          "Removal date",
          "Clear dates",
          "These dates apply to every selected item. Folders are skipped.",
          "Publish and removal dates cannot be the same",
          "Enter a valid date range. Removal must be after publish.",
          "That schedule comment contains a character that cannot be saved.",
          "Schedule failed",
          "Clear scheduled dates",
          "Clear publish and removal dates for this item?",
          "Current dates",
          "This item has no scheduled dates.",
          "Could not clear scheduled dates.",
          "Save schedule publish dates for this item?",
          "Save the same schedule publish dates for every selected item? Folders are skipped.",
          "Clear start and end publish dates on {count} selected items? Folders in the"
              + " selection are not cleared.",
          "Stage selected items",
          "Remove selected items from staging",
          "Items to stage:",
          "Items to remove from staging:",
          "Stage {count} items",
          "Remove {count} items from staging",
          "Staging {count} items…",
          "Removing {count} items from staging…",
          "Staging results",
          "Remove from staging results",
          "{ok} staged, {skipped} skipped, {failed} failed.",
          "{ok} removed from staging, {skipped} skipped, {failed} failed.",
          "Staged",
          "Removed from staging",
          "Failed",
          "Skipped — folder",
          "No items were processed.",
          "Request failed",
          "item",
          "Not staged",
          "Not removed from staging",
          "Stage failed",
          "Remove from staging failed",
          "Stage {count} selected items to the staging server? Folders in the selection are not"
              + " staged.",
          "Remove {count} selected items from staging? Folders in the selection are not removed.",
          "Nothing in the selection can be staged. Folders are not staged.",
          "Nothing in the selection can be removed from staging. Folders are not removed.",
          "Folders are not staged: {names}",
          "Folders are not removed from staging: {names}",
          "Recycle selected",
          "Recycle the checked items? Folders in the selection are skipped.",
          "Recycled {count} item(s)",
          "Recycled {count} item(s); some recycles failed and were not rolled back",
          "No items were recycled",
          "Skipped folders: {names}",
          "Recycle failed for: {details}",
          "Recycle cancelled — nothing was recycled.",
          "Purge selected",
          "Permanently purge the selected recycled items? This cannot be undone.",
          "Purged {count} item(s)",
          "Purged {count} item(s); the rest of the selection was not purged",
          "No items were purged",
          "Purge failed for: {details}",
          "Purge cancelled — nothing was purged.",
          "Restore selected",
          "Restore the checked pages, assets, and folders to their original folders?",
          "Restored {count} item(s)",
          "Restored {count} item(s); the rest of the selection was not restored",
          "No items were restored",
          "Restore failed for: {details}",
          "Restore cancelled — nothing was restored.",
          "Purge",
          "Restore",
          "Delete Confirmation",
          "Restore this recycled item to its original folder?",
          "The selected item was not found",
          "The recycled item was not found",
          "(unnamed)",
          "Staging cancelled — nothing was staged.",
          "Remove from staging cancelled — nothing was removed.",
          "Publish failed",
          "Takedown failed",
          "Loading items",
          "No items in this folder",
          "Use New Item, Create Page, or Create Asset to add content to this folder.",
          "Failed to load items",
          "The item list request was not valid (HTTP 400)",
          "You do not have permission to list the items in this folder (HTTP 403)",
          "This folder was not found (HTTP 404)",
          "The item list could not be loaded because of a conflict (HTTP 409)",
          "Folder: {path}",
          "Approved",
          "Page {page}",
          "Page {page} of {total}",
          "{count} item(s)",
          "Content Explorer",
          "Loading folders",
          "No folders available",
          "Failed to load folders",
          "Expand all",
          "Collapse all",
          "New folder name",
          "Enter a folder name",
          "This item cannot be opened in the editor",
          "Sort",
          "Column visibility",
          "At least one column stays visible",
          "Selected column order",
          "Resize column",
          "Reset column width",
          "Row density",
          "Export CSV",
          "Filter items by name",
          "Filter by type",
          "Filter by category",
          "All",
          "Clear filter",
          "No items match the current filter",
          "Comfortable",
          "Compact",
          "Refresh the current folder list",
          "Preview is not available for this item",
          "Select a page to open assembler preview",
          "This item has no assembler preview target",
          "Could not open preview",
          "Create Folder",
          "The destination folder was not found",
          "Could not create the folder (name in use or destination is not a folder)",
          "Enter a folder name without path separators",
          "That folder name contains a character that cannot be stored",
          "Create Page",
          "Page name",
          "Content type",
          "Enter a page name",
          "Choose a page content type",
          "No page content type is available",
          "Enter a page name without path separators",
          "Could not create the page (name in use or folder is not writable)",
          "This page type has no template",
          "Create Asset",
          "Enter an asset name",
          "Choose an asset type",
          "No asset type is available",
          "Enter an asset name without path separators",
          "Could not create the asset (name in use or folder is not writable)",
          "Could not rename the item (name in use, locked, or not an item)",
          "That name is not valid",
          "That item name contains a character that cannot be stored",
          "Rename folder",
          "A folder with that name is already in this folder",
          "Use Rename Site to rename a site. Folder Rename does not rename sites.",
          "Move to folder",
          "Destination folder path",
          "That destination path contains a character that cannot be stored",
          "Enter a destination folder path",
          "The selected item or destination folder was not found",
          "Could not move the item to that folder (destination conflict)",
          "Copy",
          "Copy to folder",
          "Clone",
          "Clone to folder",
          "New item name",
          "Enter a new item name",
          "That name contains a character that cannot be stored",
          "That name is not valid (single segment, no slashes)",
          "An item named {name} already exists in that folder",
          "Could not list the destination folder {path}",
          "Retry rename",
          "Could not clone {name} to that folder (destination conflict)",
          "Could not rename the cloned copy of {name} to {newName}; the copy remains at"
              + " {copy}. Retry the rename or open the destination folder to find it.",
          "Copy selected to folder",
          "Copied {count} item(s) to {path}",
          "Copied {count} item(s) to {path}; some copies failed and were not rolled back",
          "No checked items were copied",
          "Copy failed for: {details}",
          "Copied: {names}",
          "Move selected to folder",
          "Moved {count} item(s) to {path}",
          "Moved {count} item(s) to {path}; some moves failed and were not rolled back",
          "No pages or assets were moved",
          "Move failed for: {details}",
          "Could not delete the item (in use, locked, or not a recyclable item)",
          "Could not restore the item (destination already has that name)",
          "Empty recycle bin",
          "The recycle bin was not found",
          "Could not empty the recycle bin (one or more items could not be purged)",
          "Permanently empty the recycle bin? This cannot be undone.",
          "Permanently delete {count} item(s) from the recycle bin? This cannot be undone.",
          "Loading the recycle bin contents…",
          "The recycle bin is already empty — there is nothing to delete.",
          "Could not load the recycle bin contents.",
          "Loading actions…",
          "Could not load the available actions.",
          "Removed {count} item(s) from the recycle bin: {names}",
          "…and {count} more",
          "Could not purge the item (in use or locked)",
          "Permanently purge this recycled item? This cannot be undone.",
          "Are you sure you want to delete this item?",
          "You do not have permission to perform this action",
          "Your session has expired. Please log in again.",
          "Enter new name",
          "Something went wrong",
          "Content Explorer could not start because the application session is not "
              + "available. Reload the page or sign in again.",
          "Clipboard",
          "Clipboard mode",
          "Cut",
          "Add to clipboard",
          "Clear clipboard",
          "Paste",
          "Clipboard is empty",
          "Select a destination folder before pasting",
          "Paste as Link",
          "Link",
          "The selected item or folder was not found",
          "Share the clipboard items into this folder without copying them",
          "Unlink from Folder",
          "Remove this item from the current folder? The item itself is kept.",
          "Item removed from the folder.",
          "Cannot remove the item from its last folder.",
          "The item could not be removed from the folder.",
          "That item is already linked in the destination folder",
          "You do not have permission to link that item",
          "The item cannot be removed from its last folder",
          "You do not have permission to remove that item from the folder",
          "Item",
          "Run",
          "of",
          "The wizard could not be completed",
          "Source site",
          "Target site",
          "Options",
          "Site copy panel",
          "Show or hide site copy wizard",
          "Open a site under Sites to copy it.",
          "Rename Site",
          "Show or hide rename site",
          "Rename site panel",
          "Open a site under Sites to rename it.",
          "New site name",
          "That site name is not valid. Use letters, digits, spaces, hyphens, or underscores.");

  /** Batch-B locales back-filled for issue #8487 (base/regional tags as shipped). */
  private static final List<String> BATCH_B_8487_LOCALES =
      List.of(
          "ar", "bn", "he", "hi", "ja-jp", "ru", "te", "uk", "zh-cn", "zh-tw");

  @Test
  public void batchBLocales_haveNonBlankCoverageForBatch8487Keys() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> segsByTuidAndLang = new LinkedHashMap<>();
    Document doc = parse(cmsUi);
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      Map<String, String> byLang =
          segsByTuidAndLang.computeIfAbsent(tu.getAttribute("tuid"), k -> new LinkedHashMap<>());
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        String lang = tuv.getAttribute("xml:lang").toLowerCase(Locale.ROOT);
        NodeList segs = tuv.getElementsByTagName("seg");
        if (segs.getLength() > 0) {
          byLang.put(lang, segs.item(0).getTextContent());
        }
      }
    }
    List<String> gaps = new ArrayList<>();
    for (String en : BATCH_B_8487_ENGLISH) {
      String tuid = PREFIX + en;
      Map<String, String> byLang = segsByTuidAndLang.getOrDefault(tuid, Map.of());
      for (String loc : BATCH_B_8487_LOCALES) {
        String seg = byLang.get(loc);
        if (seg == null || seg.isBlank()) {
          gaps.add(tuid + " [" + loc + "]");
        }
      }
    }
    assertTrue(
        gaps.isEmpty(),
        "CmsUi.tmx perc.ui.explorer@ batch-B (#8487) keys missing non-blank batch-B TUVs: "
            + gaps);
  }

  /**
   * Final batch-B completion for issue #8487: every {@code perc.ui.explorer@} key present in
   * {@code CmsUi.tmx} (not only the slice-pinned {@link #BATCH_B_8487_ENGLISH} list) carries a
   * non-blank segment in each batch-B locale, and no batch-B segment alters the interpolation
   * placeholders of its English source. Batch A ({@link #BATCH_A_8486_LOCALES}) is not asserted
   * here: it remains covered slice-by-slice under #8486/#8079.
   */
  @Test
  public void batchBLocales_haveNonBlankCoverageForAllExplorerKeys() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    ExplorerTmxSegs segs = parseExplorerSegs(cmsUi);
    assertFalse(segs.enSegsByTuid().isEmpty(), "Expected perc.ui.explorer@ keys in CmsUi.tmx");
    List<String> gaps = new ArrayList<>();
    for (Map.Entry<String, List<String>> entry : segs.enSegsByTuid().entrySet()) {
      String tuid = entry.getKey();
      List<String> expectedPlaceholders =
          entry.getValue().isEmpty()
              ? List.of()
              : extractPlaceholders(entry.getValue().get(0));
      Map<String, String> byLang = segs.nonEnSegsByTuid().getOrDefault(tuid, Map.of());
      for (String loc : BATCH_B_8487_LOCALES) {
        String seg = byLang.get(loc);
        if (seg == null || seg.isBlank()) {
          gaps.add(tuid + " [" + loc + "] missing/blank");
        } else if (!expectedPlaceholders.isEmpty()
            && !expectedPlaceholders.equals(extractPlaceholders(seg))) {
          gaps.add(
              tuid
                  + " ["
                  + loc
                  + "] placeholders expected="
                  + expectedPlaceholders
                  + " actual="
                  + extractPlaceholders(seg));
        }
      }
    }
    assertTrue(
        gaps.isEmpty(),
        "CmsUi.tmx perc.ui.explorer@ batch-B (#8487) incomplete for some explorer keys: " + gaps);
  }

  /**
   * Copy-edits for issue #8487 (Codex review P2 findings on the final batch-B slice): the bulk
   * take-down ja/ru/uk/zh cells shipped delete-sense stems instead of the product sense
   * (unpublish / remove from the live site, cf. the i18n_glossary.py takedown terms); each
   * corrected segment uses the stem established by sibling takedown keys in this file (ja-jp
   * 公開停止, ru снять с публикации, uk зняти з публікації, zh-cn 下线 with zh-tw 下線 derived via
   * OpenCC s2tw). The six zh-tw-only entries align the explorer segments to the shared-cache
   * Taiwan lexemes already serving the other namespaces that share these English strings, so
   * TMX and cache agree for every pinned cell.
   */
  private static final Map<String, Map<String, String>> TAKEDOWN_COPY_EDIT_8487 =
      Map.ofEntries(
          Map.entry("Cannot take down {name}: checked out to {user}", Map.ofEntries(Map.entry("ja-jp", "{name} を公開停止できません: {user} にチェックアウトしました"), Map.entry("ru", "Невозможно снять {name} с публикации: выдано пользователю {user}"), Map.entry("uk", "Неможливо зняти {name} з публікації: оформлено на {user}"), Map.entry("zh-cn", "无法下线 {name}：已签出至 {user}"), Map.entry("zh-tw", "無法下線 {name}：已簽出至 {user}"))),
          Map.entry("Create site", Map.ofEntries(Map.entry("zh-tw", "建立站點"))),
          Map.entry("Created", Map.ofEntries(Map.entry("zh-tw", "已建立"))),
          Map.entry("Inbox", Map.ofEntries(Map.entry("zh-tw", "收件匣"))),
          Map.entry("Item type", Map.ofEntries(Map.entry("zh-tw", "項目型別"))),
          Map.entry("Items to take down:", Map.ofEntries(Map.entry("ja-jp", "公開停止するアイテム:"), Map.entry("ru", "Элементы, которые нужно снять с публикации:"), Map.entry("uk", "Елементи для зняття з публікації:"), Map.entry("zh-cn", "需要下线的物品："), Map.entry("zh-tw", "需要下線的物品："))),
          Map.entry("Search name", Map.ofEntries(Map.entry("zh-tw", "搜尋名稱"))),
          Map.entry("Server", Map.ofEntries(Map.entry("zh-tw", "伺服器"))),
          Map.entry("Take down cancelled — nothing was taken down.", Map.ofEntries(Map.entry("ja-jp", "公開停止はキャンセルされました — 何も公開停止されませんでした。"), Map.entry("ru", "Снятие с публикации отменено — ничего не было снято с публикации."), Map.entry("zh-cn", "下线已取消——没有任何内容被下线。"), Map.entry("zh-tw", "下線已取消——沒有任何內容被下線。"))),
          Map.entry("Take down failed: {detail}", Map.ofEntries(Map.entry("ja-jp", "公開停止に失敗しました: {detail}"), Map.entry("ru", "Не удалось снять с публикации: {detail}"), Map.entry("uk", "Не вдалося зняти з публікації: {detail}"), Map.entry("zh-cn", "下线失败：{detail}"), Map.entry("zh-tw", "下線失敗：{detail}"))),
          Map.entry("Take down results", Map.ofEntries(Map.entry("ja-jp", "公開停止の結果"), Map.entry("ru", "Результаты снятия с публикации"), Map.entry("uk", "Результати зняття з публікації"), Map.entry("zh-cn", "下线结果"), Map.entry("zh-tw", "下線結果"))),
          Map.entry("Take down selected items", Map.ofEntries(Map.entry("ja-jp", "選択したアイテムを公開停止する"), Map.entry("ru", "Снять выбранные элементы с публикации"), Map.entry("zh-cn", "下线选定的项目"), Map.entry("zh-tw", "下線選定的項目"))),
          Map.entry("Take down {count} items", Map.ofEntries(Map.entry("ja-jp", "{count} 個のアイテムを公開停止する"), Map.entry("ru", "Снять {count} элементов с публикации"), Map.entry("zh-cn", "下线 {count} 件物品"), Map.entry("zh-tw", "下線 {count} 件物品"))),
          Map.entry("Take down {count} selected items from their sites? Folders in the selection are not taken down.", Map.ofEntries(Map.entry("ja-jp", "選択した {count} 個のアイテムをサイトから公開停止しますか?選択したフォルダーは公開停止されません。"), Map.entry("ru", "Снять выбранные элементы ({count}) с их сайтов? Папки в подборке не снимаются с публикации."), Map.entry("uk", "Зняти {count} вибраних елементів із їхніх сайтів? Папки у виділенні не знімаються."), Map.entry("zh-cn", "从其网站上下线 {count} 个选定的项目？所选文件夹不会被下线。"), Map.entry("zh-tw", "從其網站上下線 {count} 個選定的項目？所選文件夾不會被下線。"))),
          Map.entry("Takedown failed", Map.ofEntries(Map.entry("ja-jp", "公開停止に失敗しました"), Map.entry("ru", "Не удалось снять с публикации"), Map.entry("uk", "Не вдалося зняти з публікації"), Map.entry("zh-cn", "下线失败"), Map.entry("zh-tw", "下線失敗"))));

  @Test
  public void takedownCopyEdit8487_usesUnpublishSense() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> nonEnSegs =
        parseExplorerSegs(cmsUi).nonEnSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource : TAKEDOWN_COPY_EDIT_8487.entrySet()) {
      Map<String, String> actual =
          nonEnSegs.getOrDefault(PREFIX + bySource.getKey(), Map.of());
      collectCopyEditWordingOffenders(bySource, actual, offenders);
    }
    assertEquals(
        List.of(), offenders, "CmsUi.tmx #8487 takedown copy-edit wording regressed: " + offenders);
  }

  /**
   * Guards the #7116 invariant for the #8487 takedown copy-edits: each corrected segment's
   * shared-cache entry (sha256(target + "\0" + source)) must match the shipped TMX, otherwise
   * a pipeline re-run would write the delete-sense rendering back over the copy-edit.
   */
  @Test
  public void takedownCopyEdit8487Cache_agreesWithShippedTmx() throws Exception {
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource : TAKEDOWN_COPY_EDIT_8487.entrySet()) {
      collectCopyEditCacheOffenders(bySource, cached, offenders);
    }
    assertEquals(
        List.of(),
        offenders,
        "i18n_translate.json cache disagrees with #8487 takedown copy-edit: " + offenders);
  }

  /**
   * Semantic copy-edits for issue #8487 (Codex review round-2 P2 findings on the final batch-B
   * slice): zh {@code Save community} / {@code Community saved} used the rescue sense (拯救社区 /
   * 社区已获救) for the administrative save action, and ja/zh {@code Operation} (the lifecycle-history
   * column heading) used the surgery sense (手術 / 手术). Corrected segments use the persistence
   * sense established by sibling keys (zh 保存社区 / 社区已保存, hi/te save stems सहेजें / సేవ్ చేయండి) and
   * the computing sense 操作 for {@code Operation}. TMX and cache updated together.
   */
  private static final Map<String, Map<String, String>> SEMANTIC_COPY_EDIT_8487 =
      Map.ofEntries(
          Map.entry(
              "Save community",
              Map.ofEntries(
                  Map.entry("hi", "समुदाय सहेजें"),
                  Map.entry("te", "సంఘాన్ని సేవ్ చేయండి"),
                  Map.entry("zh-cn", "保存社区"),
                  Map.entry("zh-tw", "保存社區"))),
          Map.entry(
              "Community saved",
              Map.ofEntries(
                  Map.entry("hi", "समुदाय सहेजा गया"),
                  Map.entry("zh-cn", "社区已保存"),
                  Map.entry("zh-tw", "社區已保存"))),
          Map.entry(
              "Operation",
              Map.ofEntries(
                  Map.entry("ja-jp", "操作"),
                  Map.entry("zh-cn", "操作"),
                  Map.entry("zh-tw", "操作"))));

  @Test
  public void semanticCopyEdit8487_usesCorrectSense() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> nonEnSegs =
        parseExplorerSegs(cmsUi).nonEnSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource : SEMANTIC_COPY_EDIT_8487.entrySet()) {
      Map<String, String> actual =
          nonEnSegs.getOrDefault(PREFIX + bySource.getKey(), Map.of());
      collectCopyEditWordingOffenders(bySource, actual, offenders);
    }
    assertEquals(
        List.of(), offenders, "CmsUi.tmx #8487 semantic copy-edit wording regressed: " + offenders);
  }

  @Test
  public void semanticCopyEdit8487Cache_agreesWithShippedTmx() throws Exception {
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource : SEMANTIC_COPY_EDIT_8487.entrySet()) {
      collectCopyEditCacheOffenders(bySource, cached, offenders);
    }
    assertEquals(
        List.of(),
        offenders,
        "i18n_translate.json cache disagrees with #8487 semantic copy-edit: " + offenders);
  }

  /**
   * Semantic copy-edits for issue #8487 (Codex review round-3 P2 findings): remaining takedown-flow
   * ja/ru/uk/zh cells used delete-sense stems in summaries ("Folders are not taken down",
   * "Not every selected item was taken down", "Nothing ... can be taken down", the
   * ok/skipped/failed summary); zh/hi checkout cells used view/examine senses instead of the
   * editing-reservation (checkout) sense established by sibling keys (zh 签出, hi चेक आउट, ja
   * チェックアウト); and principal cells used headteacher/money senses (ja 校長名, zh 校长姓名, hi
   * मूलधन) for the security-principal label. Each corrected segment uses the faithful stem from
   * sibling keys in this file. TMX and cache updated together.
   */
  private static final Map<String, Map<String, String>> SEMANTIC_COPY_EDIT_8487_ROUND3 =
      Map.ofEntries(
          Map.entry("Add principal", Map.ofEntries(Map.entry("hi", "प्रिंसिपल जोड़ें"), Map.entry("uk", "Додати принципала"), Map.entry("zh-cn", "添加主体"), Map.entry("zh-tw", "添加主體"))),
          Map.entry("Check out {count} selected items? Folders in the selection are not checked out.", Map.ofEntries(Map.entry("hi", "चयनित {count} आइटम चेक आउट करें? चयन में फ़ोल्डर चेक आउट नहीं किए गए हैं।"), Map.entry("ja-jp", "選択した {count} 個のアイテムをチェックアウトしますか?選択したフォルダーはチェックアウトされていません。"), Map.entry("zh-cn", "签出 {count} 个选定的项目？所选内容中的文件夹不会签出。"), Map.entry("zh-tw", "簽出 {count} 個選定的項目？所選內容中的文件夾不會簽出。"))),
          Map.entry("Folders are not checked out: {names}", Map.ofEntries(Map.entry("hi", "फ़ोल्डर चेक आउट नहीं किए गए: {names}"))),
          Map.entry("Folders are not taken down: {names}", Map.ofEntries(Map.entry("ja-jp", "フォルダーは公開停止されていません: {names}"), Map.entry("ru", "Папки не сняты с публикации: {names}"), Map.entry("uk", "Папки не знято з публікації: {names}"), Map.entry("zh-cn", "文件夹未下线：{names}"), Map.entry("zh-tw", "文件夾未下線：{names}"))),
          Map.entry("Not every selected item was checked out. {detail}", Map.ofEntries(Map.entry("hi", "प्रत्येक चयनित आइटम चेक आउट नहीं किया गया. {detail}"))),
          Map.entry("Not every selected item was taken down. {detail}", Map.ofEntries(Map.entry("ja-jp", "選択されたすべてのアイテムが公開停止されたわけではありません。 {detail}"), Map.entry("ru", "Не все выбранные элементы были сняты с публикации. {detail}"), Map.entry("uk", "Не кожен вибраний елемент було знято з публікації. {detail}"), Map.entry("zh-cn", "并非所有选定的项目都已下线。 {detail}"), Map.entry("zh-tw", "並非所有選定的項目都已下線。 {detail}"))),
          Map.entry("Nothing in the selection can be checked out. Folders are not checked out.", Map.ofEntries(Map.entry("hi", "चयन में कुछ भी चेक आउट नहीं किया जा सकता. फ़ोल्डर चेक आउट नहीं किए गए हैं।"), Map.entry("zh-cn", "选择中的任何内容都无法签出。文件夹未签出。"), Map.entry("zh-tw", "選擇中的任何內容都無法簽出。文件夾未簽出。"))),
          Map.entry("Nothing in the selection can be taken down. Folders are not taken down.", Map.ofEntries(Map.entry("ja-jp", "選択内容を公開停止することはできません。フォルダーは公開停止されません。"), Map.entry("ru", "Ничего из подборки нельзя снять с публикации. Папки не снимаются с публикации."), Map.entry("uk", "Нічого з виділеного не можна зняти з публікації. Папки не знімаються з публікації."), Map.entry("zh-cn", "选择中的任何内容都不能下线。文件夹不会被下线。"), Map.entry("zh-tw", "選擇中的任何內容都不能下線。文件夾不會被下線。"))),
          Map.entry("Principal name", Map.ofEntries(Map.entry("ja-jp", "プリンシパル名"), Map.entry("zh-cn", "主体名称"), Map.entry("zh-tw", "主體名稱"))),
          Map.entry("You are not allowed to check out this item", Map.ofEntries(Map.entry("hi", "आपको इस आइटम को चेक आउट करने की अनुमति नहीं है"), Map.entry("zh-cn", "您无权签出该项目"), Map.entry("zh-tw", "您無權簽出該項目"))),
          Map.entry("{ok} taken down, {skipped} skipped, {failed} failed.", Map.ofEntries(Map.entry("ja-jp", "{ok} は公開停止されました、{skipped} はスキップされました、{failed} は失敗しました。"), Map.entry("ru", "{ok} снято с публикации, {skipped} пропущено, {failed} не удалось."), Map.entry("uk", "{ok} знято з публікації, {skipped} пропущено, {failed} не вдалося."), Map.entry("zh-cn", "{ok} 已下线，{skipped} 已跳过，{failed} 失败。"), Map.entry("zh-tw", "{ok} 已下線，{skipped} 已跳過，{failed} 失敗。"))));

  @Test
  public void semanticCopyEdit8487Round3_usesCorrectSense() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> nonEnSegs =
        parseExplorerSegs(cmsUi).nonEnSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource :
        SEMANTIC_COPY_EDIT_8487_ROUND3.entrySet()) {
      Map<String, String> actual =
          nonEnSegs.getOrDefault(PREFIX + bySource.getKey(), Map.of());
      collectCopyEditWordingOffenders(bySource, actual, offenders);
    }
    assertEquals(
        List.of(),
        offenders,
        "CmsUi.tmx #8487 round-3 semantic copy-edit regressed: " + offenders);
  }

  @Test
  public void semanticCopyEdit8487Round3Cache_agreesWithShippedTmx() throws Exception {
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource :
        SEMANTIC_COPY_EDIT_8487_ROUND3.entrySet()) {
      collectCopyEditCacheOffenders(bySource, cached, offenders);
    }
    assertEquals(
        List.of(),
        offenders,
        "i18n_translate.json cache disagrees with #8487 round-3 semantic copy-edit: " + offenders);
  }

  /**
   * Semantic copy-edits for issue #8487 (Codex review round-4 P2/P3 findings): takedown-progress
   * ja/ru/uk/zh cells used delete-sense stems; bulk-checkout ru/he/te/uk/ar cells used
   * view/examine/delete senses (he folders "are not sold") instead of the checkout reservation
   * sense established by sibling keys; zh check-in cells used baggage/hotel senses (托运 / 入住)
   * and ru/uk/hi/te/ar/bn check-in cells used inspect/register/hotel senses; the staging-folder
   * confirmation ru/uk/zh/bn/hi cells described moving items into the folder instead of staging
   * this folder's items; and the empty-views zh/hi cells described comments/thoughts instead of
   * saved views. Each corrected segment uses the faithful stem from sibling keys in this file.
   * TMX and cache updated together.
   */
  private static final Map<String, Map<String, String>> SEMANTIC_COPY_EDIT_8487_ROUND4 =
      Map.ofEntries(
          Map.entry("Check out {count} selected items? Folders in the selection are not checked out.", Map.ofEntries(Map.entry("ar", "هل تريد سحب {count} من العناصر المحددة؟ لا يتم سحب المجلدات الموجودة في التحديد."), Map.entry("he", "האם לבצע צ'ק-אאוט {count} פריטים נבחרים? תיקיות בבחירה אינן עוברות צ'ק-אאוט."), Map.entry("ru", "Извлечь выбранные элементы ({count})? Папки в выборке не извлекаются."), Map.entry("te", "ఎంచుకున్న {count} అంశాలను చెక్ అవుట్ చేయాలా? ఎంపికలోని ఫోల్డర్‌లు చెక్ అవుట్ చేయబడలేదు."), Map.entry("uk", "Вилучити {count} вибраних елементів? Вибрані папки не вилучаються."))),
          Map.entry("Check-in was rejected", Map.ofEntries(Map.entry("uk", "Реєстрацію відхилено"), Map.entry("zh-cn", "签入被拒绝"), Map.entry("zh-tw", "簽入被拒絕"))),
          Map.entry("Folders are not checked out: {names}", Map.ofEntries(Map.entry("he", "תיקיות אינן עוברות צ'ק-אאוט: {names}"))),
          Map.entry("No views in this group", Map.ofEntries(Map.entry("hi", "इस समूह में कोई व्यूज़ नहीं"), Map.entry("zh-cn", "该群组没有任何视图"), Map.entry("zh-tw", "該群組沒有任何視圖"))),
          Map.entry("Stage the items in this folder now? Nested folders are not included.", Map.ofEntries(Map.entry("bn", "এখন এই ফোল্ডারের আইটেমগুলো স্টেজ করবেন? নেস্টেড ফোল্ডার অন্তর্ভুক্ত করা হয় না."), Map.entry("hi", "अब इस फ़ोल्डर के आइटम स्टेज करें? नेस्टेड फ़ोल्डर शामिल नहीं हैं।"), Map.entry("ru", "Разместить элементы этой папки в staging сейчас? Вложенные папки не включаются."), Map.entry("uk", "Поставити елементи цієї папки на staging зараз? Вкладені папки не включені."), Map.entry("zh-cn", "现在暂存此文件夹中的项目吗？不包括嵌套文件夹。"), Map.entry("zh-tw", "現在暫存此文件夾中的項目嗎？不包括嵌套文件夾。"))),
          Map.entry("Taking down {count} items…", Map.ofEntries(Map.entry("ja-jp", "{count} 個のアイテムを公開停止中…"), Map.entry("ru", "Снятие с публикации {count} элементов…"), Map.entry("uk", "Зняття {count} елементів з публікації…"), Map.entry("zh-cn", "正在下线 {count} 件物品..."), Map.entry("zh-tw", "正在下線 {count} 件物品..."))),
          Map.entry("You are not allowed to check in this item", Map.ofEntries(Map.entry("ar", "غير مسموح لك بتسجيل وصول هذا العنصر"), Map.entry("bn", "এই আইটেমটি চেক ইন করার অনুমতি আপনার নেই"), Map.entry("hi", "आपको इस आइटम को चेक-इन करने की अनुमति नहीं है"), Map.entry("ru", "Вам не разрешено зарегистрировать этот элемент"), Map.entry("te", "ఈ అంశాన్ని చెక్-ఇన్ చేయడానికి మీకు అనుమతి లేదు"), Map.entry("uk", "Вам заборонено реєструвати цей елемент"), Map.entry("zh-cn", "您无权签入该项目"), Map.entry("zh-tw", "您無權簽入該項目"))));

  @Test
  public void semanticCopyEdit8487Round4_usesCorrectSense() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> nonEnSegs =
        parseExplorerSegs(cmsUi).nonEnSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource :
        SEMANTIC_COPY_EDIT_8487_ROUND4.entrySet()) {
      Map<String, String> actual =
          nonEnSegs.getOrDefault(PREFIX + bySource.getKey(), Map.of());
      collectCopyEditWordingOffenders(bySource, actual, offenders);
    }
    assertEquals(
        List.of(),
        offenders,
        "CmsUi.tmx #8487 round-4 semantic copy-edit regressed: " + offenders);
  }

  @Test
  public void semanticCopyEdit8487Round4Cache_agreesWithShippedTmx() throws Exception {
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource :
        SEMANTIC_COPY_EDIT_8487_ROUND4.entrySet()) {
      collectCopyEditCacheOffenders(bySource, cached, offenders);
    }
    assertEquals(
        List.of(),
        offenders,
        "i18n_translate.json cache disagrees with #8487 round-4 semantic copy-edit: " + offenders);
  }

  /**
   * Semantic copy-edits for issue #8487 (Codex review round-5 P2 findings plus a suspicious-stem
   * sweep of the staging/check-in families): bulk force-check-in zh/ru/uk cells said other users
   * will be unable to pay / place an order instead of losing their editing checkout; the
   * Check in label zh/uk/ar used attendance/hotel/verify senses (报到 / Заїзд / تحقق); staging
   * status cells zh/bn/hi used theatrical senses (上演 / মঞ্চস্থ / मंचन) and zh Stage failed /
   * Staging results used phase senses (阶段失败 / 分期结果), he used theatre senses
   * (הבמה / בימוי); and zh Recycle the checked items used the baggage sense (托运) for
   * "checked"; and the same sweep found zh item cells using the commodity sense 商品 instead of
   * 项目 (22 cells, corrected to 项目 / 項目). Each corrected segment uses the deployment/check-in
   * stem established by sibling keys in this file (zh 暂存 / 签入, bn স্টেজিং, hi स्टेज, uk Чек-ін /
   * вилучення, he הסטייג'ינג). TMX and cache updated together.
   */
  private static final Map<String, Map<String, String>> SEMANTIC_COPY_EDIT_8487_ROUND5 =
      Map.ofEntries(
          Map.entry("Check in", Map.ofEntries(Map.entry("ar", "تسجيل الوصول"), Map.entry("uk", "Чек-ін"), Map.entry("zh-cn", "签入"), Map.entry("zh-tw", "簽入"))),
          Map.entry("Force check-in {count} selected items? Other users will lose their checkout. Folders in the selection are not force checked in.", Map.ofEntries(Map.entry("ru", "Принудительно зарегистрировать выбранные элементы: {count}? Другие пользователи потеряют своё извлечение. Папки в выборке не подлежат принудительному возврату."), Map.entry("uk", "Примусово зареєструвати {count} вибраних елементів? Інші користувачі втратять своє вилучення. Вибрані папки не реєструються примусово."), Map.entry("zh-cn", "强制签入 {count} 个所选项目？其他用户将失去其签出状态。所选文件夹中的文件夹不会被强制签入。"), Map.entry("zh-tw", "強制簽入 {count} 個所選項目？其他用戶將失去其簽出狀態。所選文件夾中的文件夾不會被強制簽入。"))),
          Map.entry("Items to stage:", Map.ofEntries(Map.entry("bn", "স্টেজ করার আইটেম:"), Map.entry("hi", "स्टेज के लिए आइटम:"), Map.entry("zh-cn", "待暂存的项目："), Map.entry("zh-tw", "待暫存的項目："))),
          Map.entry("Not every selected item was removed from staging. {detail}", Map.ofEntries(Map.entry("bn", "প্রতিটি নির্বাচিত আইটেম স্টেজিং থেকে সরানো হয়নি। {detail}"))),
          Map.entry("Not every selected item was staged. {detail}", Map.ofEntries(Map.entry("bn", "প্রতিটি নির্বাচিত আইটেম স্টেজ করা হয়নি. {detail}"), Map.entry("hi", "प्रत्येक चयनित आइटम को स्टेज नहीं किया गया था. {detail}"), Map.entry("zh-cn", "并非所有选定的项目都已暂存。 {detail}"), Map.entry("zh-tw", "並非所有選定的項目都已暫存。 {detail}"))),
          Map.entry("Not removed from staging", Map.ofEntries(Map.entry("bn", "স্টেজিং থেকে সরানো হয়নি"), Map.entry("hi", "स्टेजिंग से नहीं हटाया गया"))),
          Map.entry("Not staged", Map.ofEntries(Map.entry("bn", "স্টেজ করা হয়নি"), Map.entry("hi", "स्टेज नहीं किया गया"), Map.entry("zh-cn", "未暂存"), Map.entry("zh-tw", "未暫存"))),
          Map.entry("Nothing in the selection can be removed from staging. Folders are not removed.", Map.ofEntries(Map.entry("bn", "নির্বাচনের কিছুই স্টেজিং থেকে সরানো যাবে না। ফোল্ডার সরানো হয় না."))),
          Map.entry("Nothing in the selection can be staged. Folders are not staged.", Map.ofEntries(Map.entry("bn", "নির্বাচনের কিছুই স্টেজ করা যাবে না। ফোল্ডার স্টেজ করা হয় না."), Map.entry("hi", "चयन में किसी भी चीज़ को स्टेज नहीं किया जा सकता. फ़ोल्डरों को स्टेज नहीं किया जाता है."), Map.entry("zh-cn", "选择中的任何内容都无法暂存。文件夹未暂存。"), Map.entry("zh-tw", "選擇中的任何內容都無法暫存。文件夾未暫存。"))),
          Map.entry("Recycle the checked items? Folders in the selection are skipped.", Map.ofEntries(Map.entry("zh-cn", "回收已选中的物品？所选择的文件夹将被跳过。"), Map.entry("zh-tw", "回收已選中的物品？所選擇的文件夾將被跳過。"))),
          Map.entry("Remove selected items from staging", Map.ofEntries(Map.entry("bn", "স্টেজিং থেকে নির্বাচিত আইটেম সরান"))),
          Map.entry("Removed from staging", Map.ofEntries(Map.entry("bn", "স্টেজিং থেকে সরানো হয়েছে"), Map.entry("hi", "स्टेजिंग से हटा दिया गया"))),
          Map.entry("Stage failed", Map.ofEntries(Map.entry("he", "הסטייג'ינג נכשל"), Map.entry("zh-cn", "暂存失败"), Map.entry("zh-tw", "暫存失敗"))),
          Map.entry("Stage {count} selected items to the staging server? Folders in the selection are not staged.", Map.ofEntries(Map.entry("bn", "স্টেজ সার্ভারে নির্বাচিত আইটেম {count}? নির্বাচনের ফোল্ডারগুলি স্টেজ করা হয় না।"), Map.entry("hi", "स्टेज {count} स्टेजिंग सर्वर पर चयनित आइटम? चयन में फ़ोल्डरों को स्टेज नहीं किया गया है."))),
          Map.entry("Staged", Map.ofEntries(Map.entry("bn", "স্টেজ করা হয়েছে"), Map.entry("hi", "स्टेज किया गया"), Map.entry("zh-cn", "已暂存"), Map.entry("zh-tw", "已暫存"))),
          Map.entry("Staging results", Map.ofEntries(Map.entry("he", "תוצאות הסטייג'ינג"), Map.entry("hi", "स्टेजिंग परिणाम"), Map.entry("zh-cn", "暂存结果"), Map.entry("zh-tw", "暫存結果"))),
          Map.entry("{ok} removed from staging, {skipped} skipped, {failed} failed.", Map.ofEntries(Map.entry("bn", "স্টেজিং থেকে {ok} সরানো হয়েছে, {skipped} এড়িয়ে গেছে, {failed} ব্যর্থ হয়েছে৷"))),
          Map.entry("{ok} staged, {skipped} skipped, {failed} failed.", Map.ofEntries(Map.entry("bn", "{ok} স্টেজ করা হয়েছে, {skipped} এড়িয়ে যাওয়া, {failed} ব্যর্থ হয়েছে৷"), Map.entry("hi", "{ok} स्टेज किया गया, {skipped} छोड़ दिया गया, {failed} विफल।"), Map.entry("zh-cn", "{ok} 已暂存，{skipped} 已跳过，{failed} 失败。"), Map.entry("zh-tw", "{ok} 已暫存，{skipped} 已跳過，{failed} 失敗。"))),
          Map.entry("Apply {trigger} to {count} selected items? One comment is sent with every item. Folders and non-workflow rows in the selection are skipped.", Map.ofEntries(Map.entry("zh-cn", "将 {trigger} 应用到 {count} 个所选项目？每件项目都会发送一条评论。将跳过所选内容中的文件夹和非工作流程行。"), Map.entry("zh-tw", "將 {trigger} 應用到 {count} 個所選項目？每件項目都會發送一條評論。將跳過所選內容中的文件夾和非工作流程行。"))),
          Map.entry("Copy item id", Map.ofEntries(Map.entry("zh-cn", "复制项目 ID"), Map.entry("zh-tw", "複製項目 ID"))),
          Map.entry("Could not copy the item URL", Map.ofEntries(Map.entry("zh-cn", "无法复制项目 URL"), Map.entry("zh-tw", "無法複製項目 URL"))),
          Map.entry("Could not copy the item id", Map.ofEntries(Map.entry("zh-cn", "无法复制项目 ID"), Map.entry("zh-tw", "無法複製項目 ID"))),
          Map.entry("Item is not checked out", Map.ofEntries(Map.entry("zh-cn", "项目未签出"), Map.entry("zh-tw", "項目未簽出"))),
          Map.entry("Item is not checked out to you", Map.ofEntries(Map.entry("zh-cn", "项目未签出给您"), Map.entry("zh-tw", "項目未簽出給您"))),
          Map.entry("No URL is available for this item", Map.ofEntries(Map.entry("zh-cn", "该项目没有可用的 URL"), Map.entry("zh-tw", "該項目沒有可用的 URL"))),
          Map.entry("No recently opened items", Map.ofEntries(Map.entry("zh-cn", "没有最近打开的项目"), Map.entry("zh-tw", "沒有最近打開的項目"))),
          Map.entry("That item is no longer available and was removed from recent items", Map.ofEntries(Map.entry("zh-cn", "该项目不再可用，并已从最近的项目中删除"), Map.entry("zh-tw", "該項目不再可用，並已從最近的項目中刪除"))),
          Map.entry("You are not allowed to see who has this item checked out", Map.ofEntries(Map.entry("zh-cn", "您无权查看谁已签出此项目"), Map.entry("zh-tw", "您無權查看誰已簽出此項目"))),
          Map.entry("{count} items selected", Map.ofEntries(Map.entry("zh-cn", "已选择 {count} 件项目"), Map.entry("zh-tw", "已選擇 {count} 件項目"))));

  @Test
  public void semanticCopyEdit8487Round5_usesCorrectSense() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> nonEnSegs =
        parseExplorerSegs(cmsUi).nonEnSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource :
        SEMANTIC_COPY_EDIT_8487_ROUND5.entrySet()) {
      Map<String, String> actual =
          nonEnSegs.getOrDefault(PREFIX + bySource.getKey(), Map.of());
      collectCopyEditWordingOffenders(bySource, actual, offenders);
    }
    assertEquals(
        List.of(),
        offenders,
        "CmsUi.tmx #8487 round-5 semantic copy-edit regressed: " + offenders);
  }

  @Test
  public void semanticCopyEdit8487Round5Cache_agreesWithShippedTmx() throws Exception {
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource :
        SEMANTIC_COPY_EDIT_8487_ROUND5.entrySet()) {
      collectCopyEditCacheOffenders(bySource, cached, offenders);
    }
    assertEquals(
        List.of(),
        offenders,
        "i18n_translate.json cache disagrees with #8487 round-5 semantic copy-edit: " + offenders);
  }

  /**
   * Semantic copy-edits for issue #8487 (Codex review round-6 P2 findings): the create-site help
   * text transliterated or split the literal configuration identifiers virtual.sourceKind /
   * git-filesystem in ar/hi/ru/zh-cn/zh-tw; both identifiers are restored verbatim so operators
   * can match them to the setting. The ru/uk "Not every selected item was staged" cells used
   * theatrical senses (произведения были поставлены / інсценований); corrected to
   * staging/deployment wording (размещены в staging / розміщено в staging). TMX and cache updated
   * together.
   */
  private static final Map<String, Map<String, String>> SEMANTIC_COPY_EDIT_8487_ROUND6 =
      Map.ofEntries(
          Map.entry("Not every selected item was staged. {detail}", Map.ofEntries(Map.entry("ru", "Не все выбранные элементы были размещены в staging. {detail}"), Map.entry("uk", "Не кожен вибраний елемент було розміщено в staging. {detail}"))),
          Map.entry("Optional filesystem path for virtual.sourceKind git-filesystem. Leave blank to finish source settings on Developer → Sites.", Map.ofEntries(Map.entry("ar", "مسار نظام ملفات اختياري لـ virtual.sourceKind git-filesystem. اتركه فارغًا لإنهاء إعدادات المصدر على المطور → المواقع."), Map.entry("hi", "virtual.sourceKind git-filesystem के लिए वैकल्पिक फाइलसिस्टम पथ। डेवलपर → साइट्स पर स्रोत सेटिंग समाप्त करने के लिए खाली छोड़ दें।"), Map.entry("ru", "Необязательный путь к файловой системе для virtual.sourceKind git-filesystem. Оставьте пустым, чтобы завершить настройку источника в разделе «Разработчик» → «Сайты»."), Map.entry("zh-cn", "virtual.sourceKind git-filesystem的可选文件系统路径。留空以完成开发人员 → 站点上的源设置。"), Map.entry("zh-tw", "virtual.sourceKind git-filesystem的可選文件系統路徑。留空以完成開發人員 → 站點上的源設置。"))));

  @Test
  public void semanticCopyEdit8487Round6_usesCorrectSense() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> nonEnSegs =
        parseExplorerSegs(cmsUi).nonEnSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource :
        SEMANTIC_COPY_EDIT_8487_ROUND6.entrySet()) {
      Map<String, String> actual =
          nonEnSegs.getOrDefault(PREFIX + bySource.getKey(), Map.of());
      collectCopyEditWordingOffenders(bySource, actual, offenders);
    }
    assertEquals(
        List.of(),
        offenders,
        "CmsUi.tmx #8487 round-6 semantic copy-edit regressed: " + offenders);
  }

  @Test
  public void semanticCopyEdit8487Round6Cache_agreesWithShippedTmx() throws Exception {
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource :
        SEMANTIC_COPY_EDIT_8487_ROUND6.entrySet()) {
      collectCopyEditCacheOffenders(bySource, cached, offenders);
    }
    assertEquals(
        List.of(),
        offenders,
        "i18n_translate.json cache disagrees with #8487 round-6 semantic copy-edit: " + offenders);
  }

  /**
   * Semantic copy-edits for issue #8487 (Codex review round-7 P2 findings plus a hi checkout
   * examine-sense sweep): the per-item takedown outcome label ru/zh used demolished/captured
   * senses (Снесен / 被拿下) instead of the adjacent summary unpublish wording; the detailed
   * staging-failure variant zh/ru/uk/he/hi used phase senses (阶段失败 / Этап не пройден / השלב /
   * चरण) instead of the deployment sense used by the corrected Stage failed label; and hi
   * checkout/check-in status cells used the examine sense (जाँच) instead of the checkout/check-in
   * stems established by sibling hi keys. TMX and cache updated together.
   */
  private static final Map<String, Map<String, String>> SEMANTIC_COPY_EDIT_8487_ROUND7 =
      Map.ofEntries(
          Map.entry("Check in {count} selected items? Folders in the selection are not checked in.", Map.ofEntries(Map.entry("hi", "चयनित {count} आइटम चेक-इन करें? चयन में फ़ोल्डरों को चेक-इन नहीं किया गया है।"))),
          Map.entry("Checked out by", Map.ofEntries(Map.entry("hi", "द्वारा चेक आउट की गई"))),
          Map.entry("Item is not checked out", Map.ofEntries(Map.entry("hi", "आइटम चेक आउट नहीं किया गया है"))),
          Map.entry("Not every selected item was checked in. {detail}", Map.ofEntries(Map.entry("hi", "प्रत्येक चयनित आइटम को चेक-इन नहीं किया गया था। {detail}"))),
          Map.entry("Stage failed: {detail}", Map.ofEntries(Map.entry("he", "הסטייג'ינג נכשל: {detail}"), Map.entry("hi", "स्टेज विफल: {detail}"), Map.entry("ru", "Не удалось разместить в staging: {detail}"), Map.entry("uk", "Помилка розміщення в staging: {detail}"), Map.entry("zh-cn", "暂存失败：{detail}"), Map.entry("zh-tw", "暫存失敗：{detail}"))),
          Map.entry("Taken down", Map.ofEntries(Map.entry("ru", "Снято с публикации"), Map.entry("zh-cn", "已下线"), Map.entry("zh-tw", "已下線"))));

  @Test
  public void semanticCopyEdit8487Round7_usesCorrectSense() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> nonEnSegs =
        parseExplorerSegs(cmsUi).nonEnSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource :
        SEMANTIC_COPY_EDIT_8487_ROUND7.entrySet()) {
      Map<String, String> actual =
          nonEnSegs.getOrDefault(PREFIX + bySource.getKey(), Map.of());
      collectCopyEditWordingOffenders(bySource, actual, offenders);
    }
    assertEquals(
        List.of(),
        offenders,
        "CmsUi.tmx #8487 round-7 semantic copy-edit regressed: " + offenders);
  }

  @Test
  public void semanticCopyEdit8487Round7Cache_agreesWithShippedTmx() throws Exception {
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource :
        SEMANTIC_COPY_EDIT_8487_ROUND7.entrySet()) {
      collectCopyEditCacheOffenders(bySource, cached, offenders);
    }
    assertEquals(
        List.of(),
        offenders,
        "i18n_translate.json cache disagrees with #8487 round-7 semantic copy-edit: " + offenders);
  }

  /**
   * Semantic copy-edits for issue #8487 (Erlang re-review BLOCK on PR #9671, Codex [P2]s):
   * the bulk force-check-in ar/he cells used payment senses (ar عملية الدفع, he התשלום) for
   * "lose their checkout" instead of the checkout stems of the adjacent single-item key
   * (ar سحبهم, he הצ'ק-אאוט שלהם); the Hebrew bulk take-down dialog cells used download
   * senses (הורד / להורדה / תוריד) for the unpublish operation instead of the remove/unpublish
   * stems of sibling keys (הסר / הוסר / ביטול פרסום). Bounded same-family audit added the
   * remaining he take-down download-stem cells, the cash-register/exit-sense checkout-owner
   * cells (he קופה, ar الخروج), the log-out-sense ar "Checked out to {user}" cell, and the
   * log-in-sense ar optional-comment cell (its perc.ui.editor twin shares the cache key and
   * is aligned in the TMX). The fix2 Codex dual review added the same payment-sense class
   * for the ru/uk/zh checkout-owner cells (cash register / payment checkout) and the
   * internal-audit-sense zh/ar IA cells (IA = information architecture, preserved as IA in
   * sibling keys). TMX and cache updated together.
   */
  private static final Map<String, Map<String, String>> SEMANTIC_COPY_EDIT_8487_ROUND8 =
      Map.ofEntries(
          Map.entry("Cannot take down {name}: checked out to {user}", Map.ofEntries(Map.entry("he", "לא ניתן להסיר את {name}: יצא ל-{user}"))),
          Map.entry("Checked out to {user}", Map.ofEntries(Map.entry("ar", "تم السحب إلى {user}"))),
          Map.entry("Force check-in {count} selected items? Other users will lose their checkout. Folders in the selection are not force checked in.", Map.ofEntries(Map.entry("ar", "فرض إيداع {count} من العناصر المحددة؟ سيفقد المستخدمون الآخرون سحبهم. لا يتم فرض إيداع المجلدات الموجودة في التحديد."), Map.entry("he", "לאלץ צ'ק-אין {count} פריטים נבחרים? משתמשים אחרים יאבדו את הצ'ק-אאוט שלהם. תיקיות בבחירה אינן עוברות צ'ק-אין בכוח."))),
          Map.entry("Items to take down:", Map.ofEntries(Map.entry("he", "פריטים לביטול פרסום:"))),
          Map.entry("IA Relationships", Map.ofEntries(Map.entry("zh-cn", "IA 关系"), Map.entry("zh-tw", "IA 關係"))),
          Map.entry("Loading IA relationships…", Map.ofEntries(Map.entry("ar", "جارٍ تحميل علاقات IA..."))),
          Map.entry("Loading checkout owner", Map.ofEntries(Map.entry("ar", "جارٍ تحميل مالك السحب"), Map.entry("he", "בעל הצ'ק-אאוט טוען"), Map.entry("ru", "Загрузка владельца извлечения"), Map.entry("uk", "Завантаження власника вилучення"), Map.entry("zh-cn", "正在加载签出所有者"), Map.entry("zh-tw", "正在加載簽出所有者"))),
          Map.entry("Nothing in the selection can be taken down. Folders are not taken down.", Map.ofEntries(Map.entry("he", "לא ניתן להסיר שום דבר במבחר. לא מסירים תיקיות."))),
          Map.entry("Optional comment stored with this check-in. Leave blank to check in without a comment.", Map.ofEntries(Map.entry("ar", "تعليق اختياري مخزن مع تسجيل الوصول هذا. اتركه فارغا لتسجيل الوصول دون تعليق."))),
          Map.entry("Take down cancelled — nothing was taken down.", Map.ofEntries(Map.entry("he", "ההסרה בוטלה - שום דבר לא הוסר."))),
          Map.entry("Take down failed: {detail}", Map.ofEntries(Map.entry("he", "ההסרה נכשלה: {detail}"))),
          Map.entry("Take down results", Map.ofEntries(Map.entry("he", "תוצאות ביטול הפרסום"))),
          Map.entry("Take down selected items", Map.ofEntries(Map.entry("he", "בטל פרסום של פריטים נבחרים"))),
          Map.entry("Take down {count} selected items from their sites? Folders in the selection are not taken down.", Map.ofEntries(Map.entry("he", "להסיר {count} פריטים נבחרים מהאתרים שלהם? תיקיות בבחירה אינן מוסרות."))),
          Map.entry("Taken down", Map.ofEntries(Map.entry("he", "הוסר"))),
          Map.entry("Taking down {count} items…", Map.ofEntries(Map.entry("he", "מסיר {count} פריטים..."))));

  @Test
  public void semanticCopyEdit8487Round8_usesCorrectSense() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> nonEnSegs =
        parseExplorerSegs(cmsUi).nonEnSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource :
        SEMANTIC_COPY_EDIT_8487_ROUND8.entrySet()) {
      Map<String, String> actual =
          nonEnSegs.getOrDefault(PREFIX + bySource.getKey(), Map.of());
      collectCopyEditWordingOffenders(bySource, actual, offenders);
    }
    assertEquals(
        List.of(),
        offenders,
        "CmsUi.tmx #8487 round-8 semantic copy-edit regressed: " + offenders);
  }

  @Test
  public void semanticCopyEdit8487Round8Cache_agreesWithShippedTmx() throws Exception {
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource :
        SEMANTIC_COPY_EDIT_8487_ROUND8.entrySet()) {
      collectCopyEditCacheOffenders(bySource, cached, offenders);
    }
    assertEquals(
        List.of(),
        offenders,
        "i18n_translate.json cache disagrees with #8487 round-8 semantic copy-edit: " + offenders);
  }

  /**
   * Semantic copy-edits for issue #8487 (Erlang re-review2 BLOCK on PR #9671, Codex [P2]s,
   * plus systematic same-family audit): the bulk check-in confirmation used inspection
   * senses (ar التحقق من, he לבדוק, ru Проверить, uk Перевірити, te తనిఖీ) instead of the
   * check-in stems of the following clause; the ja force-check-in cells said other users
   * "will no longer be able to check out" instead of losing their current checkout (the
   * single-item perc.ui.editor twin shares the cache key and is aligned in the TMX); and
   * the ja "Item is not checked out to you" cell dropped the "to you" qualifier. The
   * systematic audit of every PR-filled perc.ui.explorer check-in/check-out/force/
   * take-down/unpublish TU found the same inspection-sense class in the checked-out-by/
   * to, folders, nothing-selected, not-every, cannot-*, and not-allowed families
   * (ar فحص/التحقق/تسجيل الخروج, he בדק/נמחק/עזב, ru провер-, uk перевір-, te తనిఖీ,
   * bare bn চেক/hi चेक without ইন/इन), plus uk checked-out-to-user inspection, he
   * deleted-sense who-has cell, bn force-bulk say-verb, and te reduce-sense take-down
   * results. Each corrected segment reuses the established sibling stem for that locale
   * and operation. TMX and cache updated together via the cache-key pipeline.
   */
  private static final Map<String, Map<String, String>> SEMANTIC_COPY_EDIT_8487_ROUND9 =
      Map.ofEntries(
          Map.entry("Check in {count} selected items? Folders in the selection are not checked in.", Map.ofEntries(Map.entry("ar", "هل تريد إيداع {count} من العناصر المحددة؟ لم يتم إيداع المجلدات الموجودة في التحديد."), Map.entry("he", "האם לבצע צ'ק-אין {count} פריטים נבחרים? תיקיות בבחירה אינן נרשמות."), Map.entry("ru", "Зарегистрировать выбранные элементы: {count}? Папки в выборке не фиксируются."), Map.entry("uk", "Зареєструвати {count} вибраних елементів? Вибрані папки не реєструються."), Map.entry("te", "ఎంచుకున్న {count} అంశాలను చెక్ ఇన్ చేయాలా? ఎంపికలోని ఫోల్డర్‌లు చెక్ ఇన్ చేయబడలేదు."))),
          Map.entry("Force check-in {count} selected items? Other users will lose their checkout. Folders in the selection are not force checked in.", Map.ofEntries(Map.entry("ja-jp", "選択したアイテムを {count} 個強制的にチェックインしますか?他のユーザーは現在のチェックアウトを失います。選択したフォルダーは強制的にチェックインされません。"), Map.entry("bn", "{count}টি নির্বাচিত আইটেম জোর করে চেক-ইন করবেন? অন্যান্য ব্যবহারকারীরা তাদের চেকআউট হারাবেন। নির্বাচনের ফোল্ডারে জোর করে চেক ইন করা হয় না।"), Map.entry("hi", "चयनित {count} आइटमों को बलपूर्वक चेक-इन करें? अन्य उपयोगकर्ता अपना चेकआउट खो देंगे. चयन में फ़ोल्डरों को बलपूर्वक चेक इन नहीं किया जाता है।"))),
          Map.entry("Force check-in this item? Other users will lose their checkout.", Map.ofEntries(Map.entry("ja-jp", "このアイテムを強制的にチェックインしますか?他のユーザーは現在のチェックアウトを失います。"))),
          Map.entry("Item is not checked out to you", Map.ofEntries(Map.entry("ja-jp", "アイテムはあなたにチェックアウトされていません"), Map.entry("he", "הפריט לא יצא אליך"), Map.entry("te", "అంశం మీ కోసం చెక్ అవుట్ చేయబడలేదు"))),
          Map.entry("Cannot clear scheduled dates for {name}: checked out to {user}", Map.ofEntries(Map.entry("uk", "Неможливо очистити заплановані дати для {name}: оформлено на {user}"))),
          Map.entry("Cannot remove {name} from staging: checked out to {user}", Map.ofEntries(Map.entry("uk", "Неможливо видалити {name} із проміжної обробки: оформлено на {user}"))),
          Map.entry("Cannot schedule {name}: checked out to {user}", Map.ofEntries(Map.entry("uk", "Неможливо запланувати {name}: оформлено на {user}"))),
          Map.entry("Cannot stage {name}: checked out to {user}", Map.ofEntries(Map.entry("uk", "Неможливо створити {name}: оформлено на {user}"))),
          Map.entry("Checked out by", Map.ofEntries(Map.entry("ar", "تم السحب بواسطة"), Map.entry("he", "בוצע צ'ק-אאוט על ידי"), Map.entry("ru", "Извлечено пользователем"), Map.entry("te", "ద్వారా చెక్ అవుట్ చేయబడింది"))),
          Map.entry("Checked out to {user}", Map.ofEntries(Map.entry("uk", "Оформлено на {user}"))),
          Map.entry("Could not load who has this item checked out", Map.ofEntries(Map.entry("he", "לא ניתן היה לטעון את מי שהפריט הזה יצא אליו"))),
          Map.entry("Folders are not checked in: {names}", Map.ofEntries(Map.entry("bn", "ফোল্ডারগুলি চেক ইন করা হয়নি: {names}"), Map.entry("he", "תיקיות אינן עוברות צ'ק-אין: {names}"), Map.entry("ru", "Папки не зарегистрированы: {names}"), Map.entry("uk", "Папки не зареєстровані: {names}"))),
          Map.entry("Folders are not checked out: {names}", Map.ofEntries(Map.entry("te", "ఫోల్డర్‌లు చెక్ అవుట్ చేయబడలేదు: {names}"))),
          Map.entry("Folders are not force checked in: {names}", Map.ofEntries(Map.entry("ar", "لا يتم فرض إيداع المجلدات: {names}"), Map.entry("hi", "फ़ोल्डरों को बलपूर्वक चेक इन नहीं किया जाता: {names}"), Map.entry("ru", "Папки не подлежат принудительной регистрации: {names}"), Map.entry("uk", "Папки не реєструються примусово: {names}"))),
          Map.entry("Item is checked out to another user", Map.ofEntries(Map.entry("te", "అంశం మరొక వినియోగదారుకు చెక్ అవుట్ చేయబడింది"))),
          Map.entry("Item is not checked out", Map.ofEntries(Map.entry("te", "అంశం చెక్ అవుట్ చేయబడలేదు"))),
          Map.entry("Not every selected item was checked in. {detail}", Map.ofEntries(Map.entry("uk", "Не всі вибрані елементи були зареєстровані. {detail}"))),
          Map.entry("Not every selected item was checked out. {detail}", Map.ofEntries(Map.entry("uk", "Не кожен вибраний товар був вилучений. {detail}"))),
          Map.entry("Not every selected item was force checked in. {detail}", Map.ofEntries(Map.entry("uk", "Не кожен вибраний елемент було примусово зареєстровано. {detail}"))),
          Map.entry("Nothing in the selection can be checked in. Folders are not checked in.", Map.ofEntries(Map.entry("bn", "নির্বাচনের কিছুই চেক ইন করা যাবে না৷ ফোল্ডারগুলি চেক ইন করা হয়নি৷"), Map.entry("he", "לא ניתן לבצע צ'ק אין שום דבר בבחירה. תיקיות אינן עוברות צ'ק-אין."), Map.entry("uk", "Нічого з виділеного не можна зареєструвати. Папки не реєструються."))),
          Map.entry("Nothing in the selection can be checked out. Folders are not checked out.", Map.ofEntries(Map.entry("he", "לא ניתן לבצע צ'ק-אאוט שום דבר במבחר. התיקיות לא עוברות צ'ק-אאוט."), Map.entry("ru", "Ничего из выделенного нельзя извлечь. Папки не извлечены."), Map.entry("uk", "Нічого в добірці не можна вилучити. Папки не вилучаються."), Map.entry("te", "ఎంపికలో ఏదీ చెక్ అవుట్ చేయబడదు. ఫోల్డర్‌లు చెక్ అవుట్ చేయబడలేదు."))),
          Map.entry("Nothing in the selection can be force checked in. Folders are not force checked in.", Map.ofEntries(Map.entry("uk", "Нічого у виділеному не можна примусово зареєструвати. Папки не реєструються примусово."))),
          Map.entry("Take down results", Map.ofEntries(Map.entry("te", "తీసివేయడం ఫలితాలు"))),
          Map.entry("You are not allowed to check out this item", Map.ofEntries(Map.entry("ar", "غير مسموح لك بسحب هذا العنصر"), Map.entry("he", "אינך רשאי לבצע צ'ק-אאוט לפריט הזה"), Map.entry("ru", "Вам не разрешено извлекать этот товар"), Map.entry("uk", "Ви не можете вилучити цей товар"), Map.entry("te", "ఈ అంశాన్ని చెక్ అవుట్ చేయడానికి మీకు అనుమతి లేదు"))),
          Map.entry("You are not allowed to see who has this item checked out", Map.ofEntries(Map.entry("he", "אינך רשאי לראות מי שהפריט הזה יצא אליו"), Map.entry("te", "ఈ ఐటెమ్‌ని ఎవరు చెక్ అవుట్ చేసారో చూసేందుకు మీకు అనుమతి లేదు")))
          );

  @Test
  public void semanticCopyEdit8487Round9_usesCorrectSense() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> nonEnSegs =
        parseExplorerSegs(cmsUi).nonEnSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource :
        SEMANTIC_COPY_EDIT_8487_ROUND9.entrySet()) {
      Map<String, String> actual =
          nonEnSegs.getOrDefault(PREFIX + bySource.getKey(), Map.of());
      collectCopyEditWordingOffenders(bySource, actual, offenders);
    }
    assertEquals(
        List.of(),
        offenders,
        "CmsUi.tmx #8487 round-9 semantic copy-edit regressed: " + offenders);
  }

  @Test
  public void semanticCopyEdit8487Round9Cache_agreesWithShippedTmx() throws Exception {
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource :
        SEMANTIC_COPY_EDIT_8487_ROUND9.entrySet()) {
      collectCopyEditCacheOffenders(bySource, cached, offenders);
    }
    assertEquals(
        List.of(),
        offenders,
        "i18n_translate.json cache disagrees with #8487 round-9 semantic copy-edit: " + offenders);
  }

  /**
   * Semantic copy-edits for issue #8487 (Erlang BLOCK on PR #9671 at head fc0aa2ea62,
   * cycle stonemonkey-20261231T152716Z, plus residual #9718): the explorer unapprove
   * family rendered revocation as a not-approved state (ru/uk/he, te/bn) or as reject
   * (ru \u041e\u0442\u043a\u043b\u043e\u043d\u0438\u0442\u044c, ar \u0631\u0641\u0636) instead of cancelling approval, ar made the
   * queue the subject of approval and reversed polarity in the bulk/not-every cells,
   * and the navigation family used publish senses for "Reveal" (bn \u09aa\u09cd\u09b0\u0995\u09be\u09b6,
   * ja-jp \u516c\u958b). Each corrected segment reuses the established sibling revocation
   * stem for that locale (ar \u0625\u0644\u063a\u0627\u0621 \u0627\u0644\u0645\u0648\u0627\u0641\u0642\u0629, te \u0c06\u0c2e\u0c4b\u0c26\u0c3e\u0c28\u0c4d\u0c28\u0c3f
   * \u0c24\u0c40\u0c38\u0c3f\u0c35\u0c47\u0c2f\u0c21\u0c02, bn \u0985\u09a8\u09c1\u09ae\u09cb\u09a6\u09a8 \u09ac\u09be\u09a4\u09bf\u09b2,
   * ru \u043e\u0442\u043c\u0435\u043d\u0438\u0442\u044c \u043e\u0434\u043e\u0431\u0440\u0435\u043d\u0438\u0435, uk \u0441\u043a\u0430\u0441\u0443\u0432\u0430\u0442\u0438
   * \u0441\u0445\u0432\u0430\u043b\u0435\u043d\u043d\u044f, he \u05d1\u05d8\u05dc \u05d0\u05d9\u05e9\u05d5\u05e8) and the show/reveal stems
   * (bn \u09a6\u09c7\u0996\u09be\u09a8, ja-jp \u8868\u793a). The systematic audit covered every PR-added
   * perc.ui.explorer unapprove/reveal TU (13 TUs) in all ten batch-B locales; ja/zh
   * unapprove cells were reviewed and kept. The hi stem pinned here was superseded
   * by #9766, which product-wide replaced the disapproved lexeme with the
   * approval-revocation rendering pinned in
   * {@code PSCmsUiHiUnapproveTerminologyTmxTest}.
   * TMX and cache updated together via the cache-key pipeline.
   */
  private static final Map<String, Map<String, String>> SEMANTIC_COPY_EDIT_8487_ROUND10 =
      Map.ofEntries(
          Map.entry("Reveal", Map.ofEntries(Map.entry("bn", "দেখান"))),
          Map.entry("Reveal in folder", Map.ofEntries(Map.entry("bn", "ফোল্ডারে দেখান"), Map.entry("ja-jp", "フォルダーで表示"))),
          Map.entry("Unapprove this page or asset on the incremental publish queue?", Map.ofEntries(Map.entry("ar", "هل تريد إلغاء الموافقة على هذه الصفحة أو الأصل الموجود في قائمة انتظار النشر المتزايد؟"), Map.entry("te", "పెరుగుతున్న ప్రచురణ వరుసలో ఈ పేజీ లేదా ఆస్తి ఆమోదాన్ని తీసివేయాలా?"))),
          Map.entry("Unapproved on the incremental queue", Map.ofEntries(Map.entry("ar", "تم إلغاء الموافقة في قائمة الانتظار المتزايدة"), Map.entry("bn", "বর্ধিত সারিতে অনুমোদন বাতিল করা হয়েছে"), Map.entry("he", "האישור בוטל בתור המצטבר"), Map.entry("ru", "Одобрение отменено в дополнительной очереди"), Map.entry("te", "పెరుగుతున్న క్యూలో ఆమోదం తీసివేయబడింది"), Map.entry("uk", "Схвалення скасовано в додатковій черзі"))),
          Map.entry("Folders are not unapproved on the incremental queue", Map.ofEntries(Map.entry("ar", "لا يتم إلغاء الموافقة على المجلدات في قائمة الانتظار المتزايدة"), Map.entry("bn", "ক্রমবর্ধমান সারিতে ফোল্ডারগুলির অনুমোদন বাতিল করা হয় না৷"), Map.entry("he", "אישור התיקיות אינו מבוטל בתור המצטבר"), Map.entry("ru", "Одобрение папок не снимается в дополнительной очереди."), Map.entry("te", "పెరుగుతున్న క్యూలో ఫోల్డర్‌ల ఆమోదం తీసివేయబడదు"), Map.entry("uk", "Схвалення папок не скасовується в додатковій черзі"))),
          Map.entry("Only a page or asset on the incremental queue can be unapproved", Map.ofEntries(Map.entry("ar", "لا يمكن إلغاء الموافقة إلا على صفحة أو أصل في قائمة الانتظار المتزايدة"), Map.entry("bn", "ক্রমবর্ধমান সারিতে শুধুমাত্র একটি পৃষ্ঠা বা সম্পদের অনুমোদন বাতিল করা যেতে পারে"), Map.entry("he", "ניתן לבטל רק את אישור הדף או הנכס בתור המצטבר"), Map.entry("ru", "Только одобрение страницы или ресурса в дополнительной очереди можно отменить."), Map.entry("te", "పెరుగుతున్న క్యూలో పేజీ లేదా ఆస్తి యొక్క ఆమోదాన్ని మాత్రమే తీసివేయవచ్చు"), Map.entry("uk", "Лише затвердження сторінки або ресурсу в додатковій черзі можна скасувати"))),
          Map.entry("Could not unapprove this item on the incremental queue (HTTP 400)", Map.ofEntries(Map.entry("te", "పెరుగుతున్న క్యూలో (HTTP 400) ఈ అంశం యొక్క ఆమోదాన్ని తీసివేయడం సాధ్యపడలేదు"))),
          Map.entry("You are not allowed to unapprove this item (HTTP 403)", Map.ofEntries(Map.entry("bn", "আপনাকে এই আইটেমটির অনুমোদন বাতিল করার অনুমতি নেই (HTTP 403)"), Map.entry("te", "మీరు ఈ అంశం యొక్క ఆమోదాన్ని తీసివేయడానికి అనుమతి లేదు (HTTP 403)"))),
          Map.entry("This item could not be unapproved on the incremental queue (HTTP 409)", Map.ofEntries(Map.entry("bn", "ক্রমবর্ধমান সারিতে এই আইটেমটির অনুমোদন বাতিল করা যায়নি (HTTP 409)"), Map.entry("ru", "Не удалось отменить одобрение этого элемента в добавочной очереди (HTTP 409)."), Map.entry("te", "పెరుగుతున్న క్యూలో (HTTP 409) ఈ అంశం యొక్క ఆమోదాన్ని తీసివేయడం సాధ్యపడలేదు"))),
          Map.entry("Unapprove {count} selected items on the incremental publish queue? Folders in the selection are not unapproved.", Map.ofEntries(Map.entry("ar", "هل تريد إلغاء الموافقة على {count} من العناصر المحددة في قائمة انتظار النشر المتزايدة؟ لا يتم إلغاء الموافقة على المجلدات الموجودة في التحديد."), Map.entry("bn", "বর্ধিত প্রকাশের সারিতে নির্বাচিত {count}টি আইটেমের অনুমোদন বাতিল করতে চান? নির্বাচনের ফোল্ডারগুলির অনুমোদন বাতিল করা হয় না৷"), Map.entry("he", "לבטל את האישור של {count} פריטים נבחרים בתור הפרסום המצטבר? האישור של תיקיות בבחירה אינו מבוטל."), Map.entry("hi", "वृद्धिशील प्रकाशन कतार पर चयनित {count} आइटमों का अनुमोदन रद्द करें? चयन में फ़ोल्डरों का अनुमोदन रद्द नहीं किया जाता है."), Map.entry("ru", "Отменить одобрение выбранных элементов ({count}) в очереди добавочной публикации? Одобрение папок в выборке не снимается."), Map.entry("te", "ఇంక్రిమెంటల్ పబ్లిష్ క్యూలో ఎంచుకున్న {count} ఐటెమ్‌ల ఆమోదాన్ని తీసివేయాలా? ఎంపికలోని ఫోల్డర్‌ల ఆమోదం తీసివేయబడదు."), Map.entry("uk", "Скасувати схвалення {count} вибраних елементів у додатковій черзі публікації? Схвалення вибраних папок не скасовується."))),
          Map.entry("Folders are not unapproved: {names}", Map.ofEntries(Map.entry("ar", "لا يتم إلغاء الموافقة على المجلدات: {names}"), Map.entry("bn", "ফোল্ডারগুলির অনুমোদন বাতিল করা হয় না: {names}"), Map.entry("he", "אישור התיקיות אינו מבוטל: {names}"), Map.entry("ru", "Одобрение папок не снимается: {names}"), Map.entry("te", "ఫోల్డర్‌ల ఆమోదం తీసివేయబడదు: {names}"), Map.entry("uk", "Схвалення папок не скасовано: {names}"))),
          Map.entry("Not every selected item was unapproved. {detail}", Map.ofEntries(Map.entry("ar", "لم يتم إلغاء الموافقة على كل عنصر محدد. {detail}"), Map.entry("bn", "নির্বাচিত আইটেমগুলির সবকটির অনুমোদন বাতিল করা হয়নি. {detail}"), Map.entry("he", "לא בוטל האישור של כל פריט שנבחר. {detail}"), Map.entry("ru", "Одобрение было отменено не для каждого выбранного элемента. {detail}"), Map.entry("te", "ఎంచుకున్న అన్ని అంశాల ఆమోదాన్ని తీసివేయలేదు. {detail}"), Map.entry("uk", "Схвалення було скасовано не для всіх вибраних елементів. {detail}"))),
          Map.entry("Nothing in the selection can be unapproved. Folders are not unapproved.", Map.ofEntries(Map.entry("ar", "لا يمكن إلغاء الموافقة على أي شيء في التحديد. لا يتم إلغاء الموافقة على المجلدات."), Map.entry("bn", "নির্বাচনের কোনো কিছুর অনুমোদন বাতিল করা যায় না। ফোল্ডারগুলির অনুমোদন বাতিল করা হয় না."), Map.entry("he", "אי אפשר לבטל את האישור של שום דבר בבחירה. אישור התיקיות אינו מבוטל."), Map.entry("ru", "Ничто в выборке не может быть лишено одобрения. Папки одобрения не лишаются."), Map.entry("te", "ఎంపికలో దేని ఆమోదాన్ని తీసివేయలేము. ఫోల్డర్‌ల ఆమోదం తీసివేయబడదు."), Map.entry("uk", "Жодне зі вибраного не можна позбавити схвалення. Схвалення папок не скасовується.")))
          );

  @Test
  public void semanticCopyEdit8487Round10_usesCorrectSense() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> nonEnSegs =
        parseExplorerSegs(cmsUi).nonEnSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource :
        SEMANTIC_COPY_EDIT_8487_ROUND10.entrySet()) {
      Map<String, String> actual =
          nonEnSegs.getOrDefault(PREFIX + bySource.getKey(), Map.of());
      collectCopyEditWordingOffenders(bySource, actual, offenders);
    }
    assertEquals(
        List.of(),
        offenders,
        "CmsUi.tmx #8487 round-10 semantic copy-edit regressed: " + offenders);
  }

  @Test
  public void semanticCopyEdit8487Round10Cache_agreesWithShippedTmx() throws Exception {
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource :
        SEMANTIC_COPY_EDIT_8487_ROUND10.entrySet()) {
      collectCopyEditCacheOffenders(bySource, cached, offenders);
    }
    assertEquals(
        List.of(),
        offenders,
        "i18n_translate.json cache disagrees with #8487 round-10 semantic copy-edit: " + offenders);
  }

  /**
   * Review-driven copy-edit for issue #8514 (follow-up to #8502 batch-A nit): the machine
   * translation for {@code perc.ui.explorer@Use Rename Site to rename a site. Folder Rename does
   * not rename sites.} left the English UI action label "Folder Rename" in the {@code fr}, {@code
   * nl}, {@code sv}, and {@code nb} segments. Each corrected segment uses that locale's translated
   * "Rename folder" label from this file ({@code fr} Renommer le dossier, {@code nl} Hernoem map,
   * {@code sv} Byt namn på mapp, {@code nb} Gi nytt navn til mappen).
   */
  private static final String FOLDER_RENAME_SOURCE =
      "Use Rename Site to rename a site. Folder Rename does not rename sites.";

  private static final Map<String, String> FOLDER_RENAME_COPY_EDIT_8514 =
      Map.of(
          "fr",
          "Utilisez Renommer le site pour renommer un site. Renommer le dossier ne renomme pas"
              + " les sites.",
          "nl",
          "Gebruik Naam site wijzigen om de naam van een site te wijzigen. Hernoem map hernoemt"
              + " sites niet.",
          "sv",
          "Använd Byt namn på webbplats för att byta namn på en webbplats. Byt namn på mapp byter"
              + " inte namn på webbplatser.",
          "nb",
          "Bruk Gi nytt navn til nettsted for å gi nytt navn til et nettsted. Gi nytt navn til"
              + " mappen gir ikke nytt navn til nettsteder.");

  @Test
  public void folderRenameCopyEdit_usesTranslatedLabels() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, String> actual =
        parseExplorerSegs(cmsUi).nonEnSegsByTuid().getOrDefault(PREFIX + FOLDER_RENAME_SOURCE,
            Map.of());
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, String> entry : FOLDER_RENAME_COPY_EDIT_8514.entrySet()) {
      if (!entry.getValue().equals(actual.get(entry.getKey()))) {
        offenders.add(entry.getKey() + " actual=" + actual.get(entry.getKey()));
      }
    }
    assertEquals(
        List.of(),
        offenders,
        "CmsUi.tmx #8514 copy-edit wording regressed: " + offenders);
  }

  /**
   * Guards the #7116 invariant for the #8514 copy-edit: the shared cache at {@code
   * scripts/cache/i18n_translate.json} is keyed by {@code sha256(target + "\0" + source)}; each
   * corrected segment's cache entry must match the shipped TMX, otherwise a pipeline re-run would
   * write the leftover-English rendering back over the copy-edit.
   */
  @Test
  public void folderRenameCopyEditCache_agreesWithShippedTmx() throws Exception {
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, String> entry : FOLDER_RENAME_COPY_EDIT_8514.entrySet()) {
      String cachedValue = cached.get(translateCacheKey(FOLDER_RENAME_SOURCE, entry.getKey()));
      if (!entry.getValue().equals(cachedValue)) {
        offenders.add(
            entry.getKey() + " cache=" + cachedValue + " expected=" + entry.getValue());
      }
    }
    assertEquals(
        List.of(),
        offenders,
        "i18n_translate.json cache disagrees with #8514 copy-edit: " + offenders);
  }

  /**
   * Copy-edit for issue #8601 (follow-up to the #8486 batch-A slice-2 agy review nit): the
   * machine translations for {@code perc.ui.explorer@Cut}, {@code perc.ui.explorer@Paste}, {@code
   * perc.ui.explorer@Run} (the wizard submit button, {@code WIZARD_SUBMIT}) and {@code
   * perc.ui.explorer@Could not delete the item (in use, locked, or not a recyclable item)} used
   * noun-form, untranslated, or wrong-sense renderings in the locales below (e.g. {@code it}
   * Taglio, {@code de} Paste, {@code de} Laufen). Each corrected segment uses the faithful
   * UI-verb form already established by sibling keys in this file: Paste stems from {@code Paste
   * as Link} / {@code Select a destination folder before pasting}; Run uses the execute sense
   * (de Ausführen, es Ejecutar, fr Exécuter, it Esegui, nl Uitvoeren, pt Executar, sv Kör, nb
   * Kjør, tr Çalıştır; pl Uruchomić was already faithful); the de delete sentence uses Element
   * like its Could-not-restore / Could-not-purge siblings instead of Artikel.
   */
  private static final Map<String, Map<String, String>> SLICE2_COPY_EDIT_8601 =
      Map.of(
          "Cut",
          Map.of(
              "it", "Taglia",
              "nl", "Knippen",
              "pt", "Recortar",
              "nb", "Klipp",
              "pl", "Wytnij"),
          "Paste",
          Map.of(
              "de", "Einfügen",
              "es", "Pegar",
              "it", "Incolla",
              "pl", "Wklej"),
          "Run",
          Map.of(
              "de", "Ausführen",
              "es", "Ejecutar",
              "fr", "Exécuter",
              "it", "Esegui",
              "nl", "Uitvoeren",
              "pt", "Executar",
              "sv", "Kör",
              "nb", "Kjør",
              "tr", "Çalıştır"),
          "Could not delete the item (in use, locked, or not a recyclable item)",
          Map.of(
              "de",
              "Das Element konnte nicht gelöscht werden (in Verwendung, gesperrt oder kein"
                  + " recycelbares Element)"));

  @Test
  public void slice2CopyEdit8601_usesFaithfulUiWording() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> nonEnSegs =
        parseExplorerSegs(cmsUi).nonEnSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource : SLICE2_COPY_EDIT_8601.entrySet()) {
      Map<String, String> actual =
          nonEnSegs.getOrDefault(PREFIX + bySource.getKey(), Map.of());
      collectCopyEditWordingOffenders(bySource, actual, offenders);
    }
    assertEquals(
        List.of(), offenders, "CmsUi.tmx #8601 copy-edit wording regressed: " + offenders);
  }

  private static void collectCopyEditWordingOffenders(
      Map.Entry<String, Map<String, String>> bySource,
      Map<String, String> actual,
      List<String> offenders) {
    for (Map.Entry<String, String> entry : bySource.getValue().entrySet()) {
      String actualSeg = actual.get(entry.getKey());
      if (!entry.getValue().equals(actualSeg)) {
        offenders.add(
            bySource.getKey() + " [" + entry.getKey() + "] actual=" + actualSeg);
      }
    }
  }

  /**
   * Guards the #7116 invariant for the #8601 copy-edit: each corrected segment's shared-cache
   * entry ({@code sha256(target + "\0" + source)}) must match the shipped TMX, otherwise a
   * pipeline re-run would write the noun-form machine rendering back over the copy-edit.
   */
  @Test
  public void slice2CopyEdit8601Cache_agreesWithShippedTmx() throws Exception {
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource : SLICE2_COPY_EDIT_8601.entrySet()) {
      collectCopyEditCacheOffenders(bySource, cached, offenders);
    }
    assertEquals(
        List.of(),
        offenders,
        "i18n_translate.json cache disagrees with #8601 copy-edit: " + offenders);
  }

  private static void collectCopyEditCacheOffenders(
      Map.Entry<String, Map<String, String>> bySource,
      Map<String, String> cached,
      List<String> offenders)
      throws Exception {
    for (Map.Entry<String, String> entry : bySource.getValue().entrySet()) {
      String cachedValue = cached.get(translateCacheKey(bySource.getKey(), entry.getKey()));
      if (!entry.getValue().equals(cachedValue)) {
        offenders.add(
            bySource.getKey()
                + " ["
                + entry.getKey()
                + "] cache="
                + cachedValue
                + " expected="
                + entry.getValue());
      }
    }
  }

  /**
   * Copy-edit for issue #8611 (remaining batch-A explorer wording backlog from #8486, following
   * the #8491/#8514/#8601 pattern): {@code perc.ui.explorer@Copy} used noun forms in de/fr/it/pt/pl
   * while es/nl/sv/nb/tr already shipped verb forms; each corrected segment uses the verb stem
   * already established by sibling keys in this file ({@code Copy to folder}: de kopieren, fr
   * Copier, pt Copiar, pl Skopiuj). {@code perc.ui.explorer@Clear clipboard} nl "Duidelijk
   * klembord" (adverb "clearly clipboard") now uses the verb-led form of sibling {@code Empty
   * recycle bin} nl (...leegmaken). {@code perc.ui.explorer@Item} (standalone kind label): sv/nb
   * Punkt means point/dot, not a CMS item; sv uses Objekt and nb uses Element, the terms their
   * batch-A sentence keys already use (e.g. sv "Objektet hittades inte", nb element sentences),
   * and de uses Element like its #8601-aligned Could-not-delete/restore/purge siblings instead of
   * Artikel. The nl/pt loanword "Item" is intentional and stays, as do the faithful es/fr/it/pl/tr
   * standalone renderings.
   */
  private static final Map<String, Map<String, String>> BATCH_A_COPY_EDIT_8611 =
      Map.of(
          "Copy",
          Map.of(
              "de", "Kopieren",
              "fr", "Copier",
              "it", "Copiare",
              "pt", "Copiar",
              "pl", "Skopiuj"),
          "Clear clipboard", Map.of("nl", "Klembord leegmaken"),
          "Item",
          Map.of(
              "de", "Element",
              "sv", "Objekt",
              "nb", "Element"));

  @Test
  public void batchACopyEdit8611_usesFaithfulUiWording() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> nonEnSegs =
        parseExplorerSegs(cmsUi).nonEnSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource : BATCH_A_COPY_EDIT_8611.entrySet()) {
      Map<String, String> actual =
          nonEnSegs.getOrDefault(PREFIX + bySource.getKey(), Map.of());
      collectCopyEditWordingOffenders(bySource, actual, offenders);
    }
    assertEquals(
        List.of(), offenders, "CmsUi.tmx #8611 copy-edit wording regressed: " + offenders);
  }

  /**
   * Guards the #7116 invariant for the #8611 copy-edit: each corrected segment's shared-cache
   * entry ({@code sha256(target + "\0" + source)}) must match the shipped TMX, otherwise a
   * pipeline re-run would write the noun-form / wrong-sense machine rendering back over the
   * copy-edit.
   */
  @Test
  public void batchACopyEdit8611Cache_agreesWithShippedTmx() throws Exception {
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource : BATCH_A_COPY_EDIT_8611.entrySet()) {
      collectCopyEditCacheOffenders(bySource, cached, offenders);
    }
    assertEquals(
        List.of(),
        offenders,
        "i18n_translate.json cache disagrees with #8611 copy-edit: " + offenders);
  }

  /**
   * Copy-edit for issue #8621 (residual batch-A explorer wording backlog found while auditing
   * #8486 for #8611, following the #8491/#8514/#8601/#8611 pattern): {@code
   * perc.ui.explorer@Clone} shipped noun/loanword forms in de (Klon), es (Clon), it (Clone), nl
   * (Kloon), pt (Clone), pl (Klon) and tr (Klon) while fr Cloner, sv Klona and nb Klone already
   * used verb forms. Each corrected segment uses the faithful UI-verb stem established by sibling
   * {@code Clone to folder} in this file (de klonen, es Clonar, it Clona, nl Klonen, pt Clonar, pl
   * Sklonuj, tr klonla), rendered as the standalone capitalized action label.
   */
  private static final Map<String, Map<String, String>> BATCH_A_COPY_EDIT_8621 =
      Map.of(
          "Clone",
          Map.of(
              "de", "Klonen",
              "es", "Clonar",
              "it", "Clona",
              "nl", "Klonen",
              "pt", "Clonar",
              "pl", "Sklonuj",
              "tr", "Klonla"));

  @Test
  public void batchACopyEdit8621_usesFaithfulUiWording() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> nonEnSegs =
        parseExplorerSegs(cmsUi).nonEnSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource : BATCH_A_COPY_EDIT_8621.entrySet()) {
      Map<String, String> actual =
          nonEnSegs.getOrDefault(PREFIX + bySource.getKey(), Map.of());
      collectCopyEditWordingOffenders(bySource, actual, offenders);
    }
    assertEquals(
        List.of(), offenders, "CmsUi.tmx #8621 copy-edit wording regressed: " + offenders);
  }

  /**
   * Guards the #7116 invariant for the #8621 copy-edit: each corrected segment's shared-cache
   * entry ({@code sha256(target + "\0" + source)}) must match the shipped TMX, otherwise a
   * pipeline re-run would write the noun-form machine rendering back over the copy-edit.
   */
  @Test
  public void batchACopyEdit8621Cache_agreesWithShippedTmx() throws Exception {
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource : BATCH_A_COPY_EDIT_8621.entrySet()) {
      collectCopyEditCacheOffenders(bySource, cached, offenders);
    }
    assertEquals(
        List.of(),
        offenders,
        "i18n_translate.json cache disagrees with #8621 copy-edit: " + offenders);
  }

  /**
   * Copy-edits for issue #8079 batch-A slice 3 (following the #8491/#8514/#8601/#8611/#8621
   * pattern): engine renderings that used wrong-sense stems ({@code Artikel}/{@code artículo}/
   * {@code articolo}/{@code artikel}/{@code varen} for "item" against the Element-family stems
   * their sibling keys in this slice already use; de/pl verb-phrase "reverse dependencies"; nl
   * "sitemap" for site folder against the slice's map stem), token damage (es {@code ..} rendered
   * as an ellipsis; tr {@code git-filesystem} code token translated), border words for graph
   * edges (fr/it/nl/pt against de Kanten / sv kanter / pl Krawędzie), register/compound slips
   * (es tú forms amid usted siblings; sv {@code Bas mall} and {@code ...} ellipses; nb
   * {@code sidepanel}/{@code Sidesider}/{@code Kilde mappe}), and plain wrong senses (pl
   * {@code Magazyn} warehouse for Repository, pl "links to teams" for Assembly links, it singular
   * assembly-link grammar, sv garbled dependency-viewer panel). Each corrected segment uses the
   * faithful stem already established by sibling keys in this file.
   */
  private static final Map<String, Map<String, String>> SLICE3_COPY_EDIT_8079 =
      Map.ofEntries(
          Map.entry("Reverse dependencies", Map.ofEntries(Map.entry("de", "Umgekehrte Abhängigkeiten"), Map.entry("pl", "Odwrotne zależności"))),
          Map.entry("This item was not found.", Map.ofEntries(Map.entry("de", "Dieses Element wurde nicht gefunden."), Map.entry("es", "Este elemento no se encontró."), Map.entry("it", "Questo elemento non è stato trovato."), Map.entry("nl", "Dit item is niet gevonden."), Map.entry("sv", "Detta objekt hittades inte."), Map.entry("nb", "Dette elementet ble ikke funnet."))),
          Map.entry("Show items", Map.ofEntries(Map.entry("de", "Elemente anzeigen"), Map.entry("nl", "Toon items"), Map.entry("sv", "Visa objekt"))),
          Map.entry("Creating site…", Map.ofEntries(Map.entry("de", "Website wird erstellt…"), Map.entry("sv", "Skapar webbplats…"))),
          Map.entry("Root path must not contain .. segments.", Map.ofEntries(Map.entry("es", "La ruta raíz no debe contener segmentos .."))),
          Map.entry("You do not have permission to create a site", Map.ofEntries(Map.entry("es", "No tiene permiso para crear un sitio."))),
          Map.entry("You do not have permission to copy this folder (HTTP 403)", Map.ofEntries(Map.entry("es", "No tiene permiso para copiar esta carpeta (HTTP 403)"))),
          Map.entry("Site / taxonomy edges", Map.ofEntries(Map.entry("fr", "Arêtes du site/taxonomie"), Map.entry("it", "Archi del sito/tassonomia"), Map.entry("nl", "Site-/taxonomieverbindingen"), Map.entry("pt", "Arestas do site/taxonomia"))),
          Map.entry("Active Assembly links", Map.ofEntries(Map.entry("it", "Collegamenti di assembly attivi"), Map.entry("pl", "Aktywne łącza Assembly"))),
          Map.entry("A site or site folder already uses that name.", Map.ofEntries(Map.entry("nl", "Een site of een map van een site gebruikt die naam al."))),
          Map.entry("When unchecked, the site folder is created without a NavTree or homepage. You can add navigation later in Explorer. Virtual Sites do not use this option.", Map.ofEntries(Map.entry("nl", "Indien uitgeschakeld, wordt de map van de site aangemaakt zonder NavTree of startpagina. U kunt later navigatie toevoegen in Verkenner. Virtuele sites maken geen gebruik van deze optie."))),
          Map.entry("Hide items", Map.ofEntries(Map.entry("nl", "Items verbergen"), Map.entry("sv", "Dölj objekt"), Map.entry("nb", "Skjul elementer"), Map.entry("pl", "Ukryj elementy"))),
          Map.entry("Base template", Map.ofEntries(Map.entry("sv", "Basmall"))),
          Map.entry("Loading base templates…", Map.ofEntries(Map.entry("sv", "Laddar basmallar…"))),
          Map.entry("Loading relationship summary…", Map.ofEntries(Map.entry("sv", "Läser in relationssammanfattning…"))),
          Map.entry("Subfolder Copy", Map.ofEntries(Map.entry("sv", "Kopiera undermapp"))),
          Map.entry("Dependency viewer panel", Map.ofEntries(Map.entry("sv", "Panel för beroendevisare"))),
          Map.entry("Create site panel", Map.ofEntries(Map.entry("nb", "Panel for å opprette nettsted"))),
          Map.entry("Page sites always include managed navigation.", Map.ofEntries(Map.entry("nb", "Nettsteder med sider inkluderer alltid administrert navigasjon."))),
          Map.entry("Source folder", Map.ofEntries(Map.entry("nb", "Kildemappe"))),
          Map.entry("Repository", Map.ofEntries(Map.entry("pl", "Repozytorium"))),
          Map.entry("Optional filesystem path for virtual.sourceKind git-filesystem. Leave blank to finish source settings on Developer → Sites.", Map.ofEntries(Map.entry("tr", "virtual.sourceKind git-filesystem için isteğe bağlı dosya sistemi yolu. Geliştirici → Siteler'de kaynak ayarlarını tamamlamak için boş bırakın."))));

  @Test
  public void slice3CopyEdit8079_usesFaithfulUiWording() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> nonEnSegs =
        parseExplorerSegs(cmsUi).nonEnSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource : SLICE3_COPY_EDIT_8079.entrySet()) {
      Map<String, String> actual =
          nonEnSegs.getOrDefault(PREFIX + bySource.getKey(), Map.of());
      collectCopyEditWordingOffenders(bySource, actual, offenders);
    }
    assertEquals(
        List.of(), offenders, "CmsUi.tmx #8079 slice-3 copy-edit wording regressed: " + offenders);
  }

  /**
   * Guards the #7116 invariant for the #8079 slice-3 copy-edits: each corrected segment's
   * shared-cache entry ({@code sha256(target + "\0" + source)}) must match the shipped TMX,
   * otherwise a pipeline re-run would write the rejected engine rendering back over the copy-edit.
   */
  @Test
  public void slice3CopyEdit8079Cache_agreesWithShippedTmx() throws Exception {
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource : SLICE3_COPY_EDIT_8079.entrySet()) {
      collectCopyEditCacheOffenders(bySource, cached, offenders);
    }
    assertEquals(
        List.of(),
        offenders,
        "i18n_translate.json cache disagrees with #8079 slice-3 copy-edit: " + offenders);
  }

  /**
   * Copy-edits for issue #8486 batch-A slice 6 (following the
   * #8491/#8514/#8601/#8611/#8621 pattern): engine renderings with wrong senses — ACL "principal"
   * as school head / money / client (es director, sv/nb rektor, tr anapara, de Auftraggeber), the
   * field label {@code Display title} as a verb phrase and {@code Clear display title} with
   * adjective "clear" (de klar, it chiaro, nl duidelijk) instead of the delete verb, pl {@code
   * Searching…} as the adjective Badawczy, tr {@code Last
   * modified by} as a date label, and nb "item" as vare (goods) against the element stem its
   * sibling keys use. Each corrected segment uses the faithful stem already established by
   * sibling keys in this file (Folder-ACL principals; Saved/Clear display title; element-family
   * item sentences).
   *
   * <p>{@code Clear all items on this page} (PR #9690 Erlang BLOCK, Codex [P2]): the select-all
   * checkbox aria-label in {@code DetailList.tsx} — its {@code onChange} only toggles selection
   * via {@code onToggleSelectItem}, never deletes items. The slice-6 engine renderings described
   * deleting/cleaning the items themselves (de Löschen, es Borrar, fr Effacer, it Cancella, nl
   * Wis, pt Limpar, sv Rensa, nb Fjern, pl Wyczyść, tr temizle), misleading screen-reader users
   * into expecting a destructive action. Each corrected segment now uses the explicit deselect
   * stem already established by {@code Deselect All} in this file (de abwählen, es deseleccionar,
   * fr désélectionner, it deseleziona, nl deselecteer, pt desmarcar, sv avmarkera, nb fjern
   * markeringen, pl odznacz, tr seçimini kaldır), keeping the noun phrase of the shipped segment.
   * The pre-slice {@code lou} draft predates this slice and is unchanged.
   */
  private static final Map<String, Map<String, String>> SLICE6_COPY_EDIT_8486 =
      Map.of(
          "Add principal",
          Map.of(
              "de", "Prinzipal hinzufügen",
              "es", "Agregar principal",
              "sv", "Lägg till principal",
              "nb", "Legg til prinsipal",
              "tr", "Asıl ekle"),
          "Display title",
          Map.of(
              "de", "Anzeigetitel",
              "it", "Titolo visualizzato",
              "nl", "Weergavetitel",
              "pl", "Tytuł wyświetlany",
              "tr", "Görünen başlık"),
          "Clear display title",
          Map.of(
              "de", "Anzeigetitel löschen",
              "it", "Cancella il titolo visualizzato",
              "nl", "Wis weergavetitel"),
          "Searching…", Map.of("pl", "Wyszukiwanie…"),
          "Last modified by", Map.of("tr", "Son değiştiren:"),
          "Item properties", Map.of("nb", "Elementegenskaper"),
          "Loading item properties", Map.of("nb", "Laster elementegenskaper"),
          "Item not found.", Map.of("nb", "Elementet ble ikke funnet."),
          "Clear all items on this page",
          Map.of(
              "de", "Wählen Sie alle Elemente auf dieser Seite ab",
              "es", "Deseleccione todos los elementos de esta página",
              "fr", "Désélectionnez tous les éléments de cette page",
              "it", "Deseleziona tutti gli elementi in questa pagina",
              "nl", "Deselecteer alle items op deze pagina",
              "pt", "Desmarque todos os itens desta página",
              "sv", "Avmarkera alla objekt på den här sidan",
              "nb", "Fjern markeringen av alle elementer på denne siden",
              "pl", "Odznacz wszystkie elementy na tej stronie",
              "tr", "Bu sayfadaki tüm öğelerin seçimini kaldır"));

  @Test
  public void slice6CopyEdit8486_usesFaithfulUiWording() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> nonEnSegs =
        parseExplorerSegs(cmsUi).nonEnSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource : SLICE6_COPY_EDIT_8486.entrySet()) {
      Map<String, String> actual =
          nonEnSegs.getOrDefault(PREFIX + bySource.getKey(), Map.of());
      collectCopyEditWordingOffenders(bySource, actual, offenders);
    }
    assertEquals(
        List.of(), offenders, "CmsUi.tmx #8486 slice-6 copy-edit wording regressed: " + offenders);
  }

  /**
   * Guards the #7116 invariant for the #8486 slice-6 copy-edits: each corrected segment's
   * shared-cache entry ({@code sha256(target + "\0" + source)}) must match the shipped TMX,
   * otherwise a pipeline re-run would write the rejected engine rendering back over the copy-edit.
   */
  @Test
  public void slice6CopyEdit8486Cache_agreesWithShippedTmx() throws Exception {
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> bySource : SLICE6_COPY_EDIT_8486.entrySet()) {
      collectCopyEditCacheOffenders(bySource, cached, offenders);
    }
    assertEquals(
        List.of(),
        offenders,
        "i18n_translate.json cache disagrees with #8486 slice-6 copy-edit: " + offenders);
  }

  /** Mirror of {@code i18n_translate.cache_key}: {@code sha256(target + "\0" + text)}. */
  private static String translateCacheKey(String text, String target) throws Exception {
    MessageDigest digest = MessageDigest.getInstance("SHA-256");
    digest.update(target.getBytes(StandardCharsets.UTF_8));
    digest.update((byte) 0);
    digest.update(text.getBytes(StandardCharsets.UTF_8));
    return HexFormat.of().formatHex(digest.digest());
  }

  /**
   * Resolve {@code scripts/cache/i18n_translate.json} portably: prefer the module-relative path
   * (Maven surefire runs with the module dir as CWD), then fall back to repo-root-relative.
   */
  private static Path resolveTranslateCache() {
    Path[] candidates =
        new Path[] {
          Paths.get("scripts", "cache", "i18n_translate.json"),
          Paths.get("modules", "perc-i18n", "scripts", "cache", "i18n_translate.json"),
        };
    for (Path c : candidates) {
      Path abs = c.toAbsolutePath().normalize();
      if (Files.isRegularFile(abs)) {
        return abs;
      }
    }
    return null;
  }

  /**
   * Parse a flat JSON {@code {"key": "value", ...}} object. Only string keys/values are supported;
   * full JSON is not needed for the checked-in string cache.
   */
  private static Map<String, String> parseFlatJsonStringMap(Path json) throws Exception {
    String raw = Files.readString(json, StandardCharsets.UTF_8).trim();
    Map<String, String> map = new LinkedHashMap<>();
    int[] pos = {0};
    skipWs(raw, pos);
    expect(raw, pos, '{');
    skipWs(raw, pos);
    if (peek(raw, pos) == '}') {
      return map;
    }
    while (true) {
      skipWs(raw, pos);
      String key = readJsonString(raw, pos);
      skipWs(raw, pos);
      expect(raw, pos, ':');
      skipWs(raw, pos);
      String value = readJsonString(raw, pos);
      map.put(key, value);
      skipWs(raw, pos);
      char c = peek(raw, pos);
      if (c == ',') {
        pos[0]++;
        continue;
      }
      if (c == '}') {
        break;
      }
      throw new IllegalArgumentException("Unexpected char '" + c + "' in cache JSON");
    }
    return map;
  }

  private static void skipWs(String raw, int[] pos) {
    while (pos[0] < raw.length()
        && (raw.charAt(pos[0]) == ' '
            || raw.charAt(pos[0]) == '\n'
            || raw.charAt(pos[0]) == '\r'
            || raw.charAt(pos[0]) == '\t')) {
      pos[0]++;
    }
  }

  private static char peek(String raw, int[] pos) {
    if (pos[0] >= raw.length()) {
      throw new IllegalArgumentException("Truncated cache JSON");
    }
    return raw.charAt(pos[0]);
  }

  private static void expect(String raw, int[] pos, char want) {
    if (peek(raw, pos) != want) {
      throw new IllegalArgumentException("Expected '" + want + "' in cache JSON");
    }
    pos[0]++;
  }

  private static String readJsonString(String raw, int[] pos) {
    expect(raw, pos, '"');
    StringBuilder sb = new StringBuilder();
    while (true) {
      char c = peek(raw, pos);
      if (c == '"') {
        pos[0]++;
        return sb.toString();
      }
      if (c != '\\') {
        sb.append(c);
        pos[0]++;
        continue;
      }
      pos[0]++;
      char e = peek(raw, pos);
      pos[0]++;
      switch (e) {
        case '"':
          sb.append('"');
          break;
        case '\\':
          sb.append('\\');
          break;
        case '/':
          sb.append('/');
          break;
        case 'b':
          sb.append('\b');
          break;
        case 'f':
          sb.append('\f');
          break;
        case 'n':
          sb.append('\n');
          break;
        case 'r':
          sb.append('\r');
          break;
        case 't':
          sb.append('\t');
          break;
        case 'u':
          if (pos[0] + 4 > raw.length()) {
            throw new IllegalArgumentException("Truncated unicode escape in cache JSON");
          }
          sb.append((char) Integer.parseInt(raw.substring(pos[0], pos[0] + 4), 16));
          pos[0] += 4;
          break;
        default:
          throw new IllegalArgumentException("Bad escape sequence in cache JSON");
      }
    }
  }
}
