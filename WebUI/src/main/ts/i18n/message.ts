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

/**
 * Thin wrapper over the product TMX JS catalog global {@code I18N.message}.
 *
 * <p>Shell JSPs must load {@code /Rhythmyx/tmx/tmx.jsp?mode=js&prefix=perc.ui.&sys_lang=...}
 * before the modern bundle so keys resolve for the session locale (FR-023).</p>
 *
 * <p>Resolutions are tracked for third-party {@code @mkd/language} so correction
 * popovers can associate catalog keys without per-element {@code data-i18n-key}
 * attributes. See {@link getTrackedMessageId}.</p>
 */

import { createTrackedMessage } from "@mkd/language";

declare global {
  interface Window {
    I18N?: {
      message: (key: string, args?: unknown[]) => string;
    };
  }
}

/**
 * Human-readable fallback when TMX is not loaded.
 * Percussion keys often look like {@code perc.ui.home.modern@Home} — use text after {@code @}.
 *
 * <p>Positional {@code {0}}, {@code {1}}, … tokens are interpolated from
 * {@code args} (same positional convention as the server-side
 * {@code ___psxReplaceMsgTokens} in {@code tmx.jsp}), so a missing catalog
 * entry for a parameterized key (e.g. {@code ...@Unknown file driver: {0}},
 * issue #7106) still renders the argument instead of a literal {@code {0}}.
 * Indices with no corresponding argument are left intact.</p>
 */
export function fallbackLabelFromKey(key: string, args?: unknown[]): string {
  let label: string;
  if (!key) {
    return "";
  }
  // Split at the FIRST @ (namespace separator), matching tmx.jsp ___psxTrimKey.
  // Source text after the namespace separator may legitimately contain @ (e.g.
  // example email placeholders); a lastIndexOf split would truncate it.
  const at = key.indexOf("@");
  if (at >= 0 && at < key.length - 1) {
    label = key.slice(at + 1);
  } else {
    label = key;
  }
  if (args == null || args.length === 0) {
    return label;
  }
  return label.replace(/\{(\d+)\}/g, (token, index: string) => {
    const i = Number(index);
    if (i < args.length && args[i] != null) {
      return String(args[i]);
    }
    return token;
  });
}

/**
 * Resolve a TMX message key (no tracking). Prefer {@link message} at call sites.
 */
export function resolveMessage(key: string, args?: unknown[]): string {
  const i18n = typeof window !== "undefined" ? window.I18N : undefined;
  if (i18n?.message) {
    try {
      const resolved = args != null ? i18n.message(key, args) : i18n.message(key);
      // Real translation: non-empty and not an echo of the catalog key
      if (typeof resolved === "string" && resolved.trim() && resolved !== key) {
        // Server trims missing keys to the text after @ WITHOUT substituting
        // args (tmx.jsp ___psxTrimKey). When the "translation" is exactly that
        // uninterpolated fallback, interpolate here so a stale catalog that
        // lacks the TU still renders args instead of a literal {0} (#7106).
        // A genuine translation that already substituted args differs from the
        // plain fallback, so this never double-substitutes.
        if (args != null && resolved === fallbackLabelFromKey(key)) {
          return fallbackLabelFromKey(key, args);
        }
        return resolved;
      }
      // Missing key / empty stub / key echo → human text after @ (args interpolated, #7106)
      return fallbackLabelFromKey(key, args);
    } catch {
      return fallbackLabelFromKey(key, args);
    }
  }
  return fallbackLabelFromKey(key, args);
}

const tracked = createTrackedMessage((key, args) => resolveMessage(key, args));

/**
 * Resolve a TMX message key. Falls back to the English segment after {@code @}
 * (or the raw key) when I18N is unavailable (tests, or spa.jsp missing tmx load).
 *
 * <p>Also registers the key↔display mapping for {@code @mkd/language}
 * ({@link getTrackedMessageId}).</p>
 *
 * @param key - catalog key such as {@code perc.ui.home@My Recent}
 * @param args - optional format arguments (legacy I18N.message second arg)
 */
export function message(key: string, args?: unknown[]): string {
  return tracked.message(key, args);
}

/**
 * Catalog key for a DOM host from tracked {@link message} resolutions.
 * Passed to {@code @mkd/language} {@code init({ getMessageId })}.
 */
export function getTrackedMessageId(el: Element): string | undefined {
  return tracked.getMessageId(el);
}

/** Test helper — clear tracked key↔text map. */
export function __resetMessageTrackingForTests(): void {
  tracked.clear();
}

export const MSG = {
  HOME_TITLE: "perc.ui.home.modern@Home",
  SECTION_RECENT: "perc.ui.home@My Recent",
  SECTION_BOOKMARKS: "perc.ui.home.modern@My Bookmarks",
  SECTION_LIBRARY: "perc.ui.home.modern@Library",
  SECTION_SEARCH: "perc.ui.home.modern@Search",
  SECTION_CREATE: "perc.ui.home@Add New",
  /** Dashboard gadgets composed on Home (PR-7) */
  SECTION_GADGETS: "perc.ui.home.modern@Gadgets",
  RECENT_EMPTY: "perc.ui.home.modern@No Recent Items",
  RECENT_HINT:
    "perc.ui.home.modern@Recently opened pages. Bookmark pages you want to keep handy.",
  BOOKMARKS_EMPTY: "perc.ui.home.modern@No Bookmarks",
  BOOKMARKS_HINT:
    "perc.ui.home.modern@Pages you saved as favorites. Remove a bookmark anytime, or add from Recent, Search, or Library.",
  BOOKMARK_ADD: "perc.ui.page.mypages@Add to My Pages",
  BOOKMARK_REMOVE: "perc.ui.page.mypages@Remove from My Pages",
  BOOKMARK_NEEDS_ID: "perc.ui.home.modern@Cannot bookmark item without id",
  LIBRARY_EMPTY: "perc.ui.home@No Site Exists",
  LIBRARY_HELP: "perc.ui.home@Click on Site",
  LIBRARY_UP: "perc.ui.home.modern@Up",
  LIBRARY_BREADCRUMB: "perc.ui.home.modern@Library path",
  LIBRARY_FOLDER_EMPTY: "perc.ui.home.modern@This folder is empty",
  SEARCH_EMPTY: "perc.ui.home.modern@No Search Results",
  SEARCH_PLACEHOLDER: "perc.ui.home.modern@Search pages and assets",
  SEARCH_SUBMIT: "perc.ui.home.modern@Search",
  SEARCH_HINT:
    "perc.ui.home.modern@Search by full words from the title or body. Open or bookmark results.",
  SEARCH_RESULT_COUNT: "perc.ui.home.modern@Search result count",
  CREATE_PAGE: "perc.ui.home.modern@Create Page",
  CREATE_HINT: "perc.ui.home.modern@Create Hint",
  CREATE_CHOOSE_TYPE: "perc.ui.home.modern@Choose Content Type",
  CREATE_TYPE_PAGE: "perc.ui.home.modern@Create Page",
  CREATE_TYPE_ASSET: "perc.ui.home.modern@Create Asset",
  CREATE_TYPE_BLOG: "perc.ui.home.modern@Create Blog Post",
  CREATE_TYPE_CONTENT: "perc.ui.home.modern@Create Content Item",
  CREATE_CONTENT_TYPE: "perc.ui.home.modern@Content Type",
  CREATE_CONTENT_HINT:
    "perc.ui.home.modern@Choose a content type and folder. The editor opens so you can finish and save.",
  CREATE_NO_CONTENT_TYPES: "perc.ui.home.modern@No content types available",
  CREATE_BACK: "perc.ui.home.modern@Back",
  CREATE_SITE: "perc.ui.home.modern@Site",
  CREATE_TEMPLATE: "perc.ui.home.modern@Template",
  CREATE_FOLDER: "perc.ui.home.modern@Folder",
  CREATE_TITLE: "perc.ui.home.modern@Title",
  CREATE_FILENAME: "perc.ui.home.modern@File Name",
  CREATE_ASSET_TYPE: "perc.ui.home.modern@Asset Type",
  CREATE_BLOG: "perc.ui.home.modern@Blog",
  CREATE_SELECT: "perc.ui.home.modern@Select",
  CREATE_SUBMIT: "perc.ui.home.modern@Create",
  CREATE_VALIDATION: "perc.ui.home.modern@Create Validation",
  CREATE_FILE_TOO_LONG: "perc.ui.home.modern@File Name Too Long",
  CREATE_NOT_AUTHORIZED: "perc.ui.home.modern@Create Not Authorized",
  CREATE_OPEN_EDITOR_FAILED:
    "perc.ui.home.modern@The page was created but the editor could not open.",
  CREATE_NO_BLOGS:
    "perc.ui.home.modern@No blogs are configured. Create a blog section on a site first.",
  CREATE_NO_ASSET_TYPES: "perc.ui.home.modern@No asset types available",
  CREATE_ASSET_HINT:
    "perc.ui.home.modern@Choose a type and folder. The asset editor opens so you can finish and save.",
  CREATE_BLOG_HINT:
    "perc.ui.home.modern@Choose a blog, then enter a title for the new post.",
  SEARCH_FILTERS_TITLE: "perc.ui.home.modern@Filters",
  SEARCH_FILTER_WORKFLOW: "perc.ui.home.modern@Workflow",
  SEARCH_FILTER_STATE: "perc.ui.home.modern@State",
  SEARCH_FILTER_TYPE: "perc.ui.home.modern@Content Type",
  SEARCH_FILTER_FOLDER: "perc.ui.home.modern@Folder",
  ROW_PREVIEW: "perc.ui.home.modern@Preview",
  ROW_COPY: "perc.ui.home.modern@Copy",
  ROW_DELETE: "perc.ui.home.modern@Delete",
  ROW_DELETE_CONFIRM: "perc.ui.home.modern@Delete this item?",
  ROW_DELETE_CANCEL: "perc.ui.home.modern@Cancel",
  ROW_COPY_NEEDS_ID: "perc.ui.home.modern@Cannot copy item without id",
  ROW_DELETE_NEEDS_PATH: "perc.ui.home.modern@Cannot delete item without path",
  ROW_COPY_DONE: "perc.ui.home.modern@Copy created",
  ROW_DELETE_DONE: "perc.ui.home.modern@Item deleted",
  CREATE_RECENT_TOGGLE: "perc.ui.home.modern@Recent vs All",
  CREATE_SCOPE_RECENT: "perc.ui.home.modern@Recent",
  CREATE_SCOPE_ALL: "perc.ui.home.modern@All",
  LOADING: "perc.ui.home.modern@Loading",
  RETRY: "perc.ui.home.modern@Retry",
  ERROR_GENERIC: "perc.ui.home.modern@Error",
  OPEN_ITEM: "perc.ui.home.modern@Open",
  NO_SITES_ADMIN: "perc.ui.home@Click Create Site",
  // Publishing shell (reuse perc.ui.publish.* where present; net-new under modern)
  PUBLISH_TITLE: "perc.ui.navMenu.publish@Publish",
  PUBLISH_SUBTITLE:
    "perc.ui.publish.modern@Sites & servers first — Design and Runtime available when needed.",
  PUBLISH_SECTION_SITES: "perc.ui.publish.modern@Sites & Servers",
  PUBLISH_SECTION_STATUS: "perc.ui.publish.title@Status",
  PUBLISH_SECTION_LOGS: "perc.ui.publish.modern@Logs",
  PUBLISH_SECTION_DESIGN: "perc.ui.publish.modern@Design",
  PUBLISH_SECTION_RUNTIME: "perc.ui.publish.modern@Runtime",
  PUBLISH_FILTER_SITES: "perc.ui.publish.title@Filter Sites",
  PUBLISH_FILTER_EDITIONS: "perc.ui.publish.modern@Filter editions",
  PUBLISH_EMPTY_EDITION_FILTER:
    "perc.ui.publish.modern@No jobs match this edition filter. Clear the filter to see the full list.",
  PUBLISH_FILTER_RUNTIME_EDITIONS:
    "perc.ui.publish.modern@Filter editions by name",
  PUBLISH_EMPTY_RUNTIME_NAME_FILTER:
    "perc.ui.publish.modern@No editions match this name.",
  PUBLISH_CARD: "perc.ui.publish.title@Card",
  PUBLISH_LIST: "perc.ui.publish.title@List",
  PUBLISH_FULL: "perc.ui.publish.title@Full",
  PUBLISH_STOP: "perc.ui.publish.title@Stop",
  PUBLISH_CONFIRM_STOP: "perc.ui.publish.modern@Confirm Stop Publish Job",
  PUBLISH_RETRY: "perc.ui.publish.modern@Retry",
  PUBLISH_CONFIRM_RETRY:
    "perc.ui.publish.modern@Retry this failed publish for the same site and server?",
  PUBLISH_INCREMENTAL: "perc.ui.publish.modern@Incremental",
  PUBLISH_INCREMENTAL_PREVIEW: "perc.ui.publish.modern@Incremental preview",
  PUBLISH_INCREMENTAL_WITH_APPROVAL:
    "perc.ui.publish.modern@Incremental (with approval)",
  PUBLISH_CONFIRM_INCREMENTAL:
    "perc.ui.publish.modern@Confirm Incremental Publish",
  PUBLISH_JOB_STARTED: "perc.ui.publish.modern@Publish Job Started",
  PUBLISH_BACK: "perc.ui.publish.modern@Back",
  PUBLISH_COPY_LOCATION: "perc.ui.publish.modern@Copy location",
  PUBLISH_LOCATION_COPIED: "perc.ui.publish.modern@Location copied",
  PUBLISH_LOCATION_MISSING: "perc.ui.publish.modern@No location to copy",
  PUBLISH_LOCATION_CLIPBOARD_FAILED:
    "perc.ui.publish.modern@Could not copy location",
  PUBLISH_COPY_DISMISS: "perc.ui.publish.modern@Dismiss",
  /** Log-details item filter placeholder (#8823). */
  PUBLISH_LOG_ITEM_FILTER_PLACEHOLDER:
    "perc.ui.publish.modern@status, operation, location…",
  /** Log-details row action aria-label; {0} is the item key (#8823). */
  PUBLISH_LOG_ITEM_DETAILS_ARIA: "perc.ui.publish.modern@item details {0}",
  PUBLISH_EMPTY_SITES: "perc.ui.publish.modern@No Sites",
  PUBLISH_EMPTY_SITES_NEXT:
    "perc.ui.publish.modern@Create a site, then return here to configure publish servers.",
  PUBLISH_EMPTY_SITES_FILTER_NEXT:
    "perc.ui.publish.modern@No sites match this search. Clear the filter to see the full list.",
  PUBLISH_CREATE_SITE: "perc.ui.publish.modern@Create site",
  PUBLISH_CREATE_SITE_NAME: "perc.ui.publish.modern@Site name",
  PUBLISH_CREATE_SITE_SAVE: "perc.ui.publish.modern@Create",
  PUBLISH_CREATE_SITE_CANCEL: "perc.ui.publish.modern@Cancel",
  PUBLISH_CREATE_SITE_DUPLICATE:
    "perc.ui.publish.modern@A site with that name already exists",
  PUBLISH_CREATE_SITE_INVALID: "perc.ui.publish.modern@Enter a valid site name",
  PUBLISH_CREATE_SITE_FORBIDDEN:
    "perc.ui.publish.modern@You are not allowed to create a site",
  PUBLISH_CREATE_SITE_ERROR: "perc.ui.publish.modern@Could not create the site",
  PUBLISH_CREATE_SITE_OPEN_FAILED:
    "perc.ui.publish.modern@The site was created but could not be opened",
  PUBLISH_RENAME_SITE: "perc.ui.publish.modern@Rename site",
  PUBLISH_RENAME_SITE_SAVE: "perc.ui.publish.modern@Rename",
  PUBLISH_RENAME_SITE_FORBIDDEN:
    "perc.ui.publish.modern@You are not allowed to rename this site",
  PUBLISH_RENAME_SITE_ERROR: "perc.ui.publish.modern@Could not rename the site",
  PUBLISH_COPY_SITE: "perc.ui.publish.modern@Copy site",
  PUBLISH_COPY_SITE_SAVE: "perc.ui.publish.modern@Copy",
  PUBLISH_COPY_SITE_FORBIDDEN:
    "perc.ui.publish.modern@You are not allowed to copy this site",
  PUBLISH_COPY_SITE_ERROR: "perc.ui.publish.modern@Could not copy the site",
  PUBLISH_DELETE_SITE: "perc.ui.publish.modern@Delete site",
  PUBLISH_DELETE_SITE_CONFIRM:
    "perc.ui.publish.modern@Delete this site? This cannot be undone.",
  PUBLISH_DELETE_SITE_SAVE: "perc.ui.publish.modern@Delete",
  PUBLISH_DELETE_SITE_FORBIDDEN:
    "perc.ui.publish.modern@You are not allowed to delete this site",
  PUBLISH_DELETE_SITE_NOT_FOUND:
    "perc.ui.publish.modern@This site was not found",
  PUBLISH_DELETE_SITE_CONFLICT:
    "perc.ui.publish.modern@This site could not be deleted because it is still in use",
  PUBLISH_DELETE_SITE_ERROR: "perc.ui.publish.modern@Could not delete the site",
  PUBLISH_SITE_DESCRIPTION: "perc.ui.publish.modern@Description",
  PUBLISH_EDIT_SITE_DESCRIPTION: "perc.ui.publish.modern@Edit description",
  PUBLISH_SITE_DESCRIPTION_SAVED: "perc.ui.publish.modern@Site description saved",
  PUBLISH_SITE_DESCRIPTION_BAD:
    "perc.ui.publish.modern@The site description was not accepted",
  PUBLISH_SITE_DESCRIPTION_FORBIDDEN:
    "perc.ui.publish.modern@You are not allowed to edit this site description",
  PUBLISH_SITE_DESCRIPTION_CONFLICT:
    "perc.ui.publish.modern@The site description conflicts with another change",
  PUBLISH_SITE_DESCRIPTION_ERROR:
    "perc.ui.publish.modern@Could not save the site description",
  PUBLISH_SITE_PROTOCOL: "perc.ui.publish.modern@Protocol",
  PUBLISH_EDIT_SITE_PROTOCOL: "perc.ui.publish.modern@Edit protocol",
  PUBLISH_SITE_PROTOCOL_SAVED: "perc.ui.publish.modern@Site protocol saved",
  PUBLISH_SITE_PROTOCOL_INVALID:
    "perc.ui.publish.modern@Choose http or https. Any other value is not saved",
  PUBLISH_SITE_PROTOCOL_BAD:
    "perc.ui.publish.modern@The site protocol was not accepted",
  PUBLISH_SITE_PROTOCOL_FORBIDDEN:
    "perc.ui.publish.modern@You are not allowed to edit this site protocol",
  PUBLISH_SITE_PROTOCOL_CONFLICT:
    "perc.ui.publish.modern@The site protocol conflicts with another change",
  PUBLISH_SITE_PROTOCOL_ERROR:
    "perc.ui.publish.modern@Could not save the site protocol",
  PUBLISH_SITE_BASE_URL: "perc.ui.publish.modern@Base URL",
  PUBLISH_EDIT_SITE_BASE_URL: "perc.ui.publish.modern@Edit base URL",
  PUBLISH_SITE_BASE_URL_SAVED: "perc.ui.publish.modern@Site base URL saved",
  PUBLISH_SITE_BASE_URL_INVALID:
    "perc.ui.publish.modern@Enter an absolute http or https base URL. An empty or invalid URL is not saved",
  PUBLISH_SITE_BASE_URL_BAD:
    "perc.ui.publish.modern@The site base URL was not accepted",
  PUBLISH_SITE_BASE_URL_FORBIDDEN:
    "perc.ui.publish.modern@You are not allowed to edit this site base URL",
  PUBLISH_SITE_BASE_URL_CONFLICT:
    "perc.ui.publish.modern@The site base URL conflicts with another change",
  PUBLISH_SITE_BASE_URL_ERROR:
    "perc.ui.publish.modern@Could not save the site base URL",
  PUBLISH_SITE_ADDITIONAL_HEAD: "perc.ui.publish.modern@Additional head content",
  PUBLISH_EDIT_SITE_ADDITIONAL_HEAD: "perc.ui.publish.modern@Edit additional head content",
  PUBLISH_SITE_ADDITIONAL_HEAD_SAVED:
    "perc.ui.publish.modern@Additional head content saved",
  PUBLISH_SITE_ADDITIONAL_HEAD_BAD:
    "perc.ui.publish.modern@The additional head content was not accepted",
  PUBLISH_SITE_ADDITIONAL_HEAD_FORBIDDEN:
    "perc.ui.publish.modern@You are not allowed to edit additional head content",
  PUBLISH_SITE_ADDITIONAL_HEAD_CONFLICT:
    "perc.ui.publish.modern@The additional head content conflicts with another change",
  PUBLISH_SITE_ADDITIONAL_HEAD_ERROR:
    "perc.ui.publish.modern@Could not save the additional head content",
  PUBLISH_SITE_DEFAULT_DOCUMENT: "perc.ui.publish.modern@Default document",
  PUBLISH_EDIT_SITE_DEFAULT_DOCUMENT: "perc.ui.publish.modern@Edit default document",
  PUBLISH_SITE_DEFAULT_DOCUMENT_SAVED:
    "perc.ui.publish.modern@Site default document saved",
  PUBLISH_SITE_DEFAULT_DOCUMENT_EMPTY:
    "perc.ui.publish.modern@Enter a default document. An empty value is not saved",
  PUBLISH_SITE_DEFAULT_DOCUMENT_BAD:
    "perc.ui.publish.modern@The site default document was not accepted",
  PUBLISH_SITE_DEFAULT_DOCUMENT_FORBIDDEN:
    "perc.ui.publish.modern@You are not allowed to edit this site default document",
  PUBLISH_SITE_DEFAULT_DOCUMENT_CONFLICT:
    "perc.ui.publish.modern@The site default document conflicts with another change",
  PUBLISH_SITE_DEFAULT_DOCUMENT_ERROR:
    "perc.ui.publish.modern@Could not save the site default document",
  PUBLISH_SITE_FILE_EXTENSION: "perc.ui.publish.modern@Default file extension",
  PUBLISH_EDIT_SITE_FILE_EXTENSION: "perc.ui.publish.modern@Edit default file extension",
  PUBLISH_SITE_FILE_EXTENSION_SAVED:
    "perc.ui.publish.modern@Site default file extension saved",
  PUBLISH_SITE_FILE_EXTENSION_EMPTY:
    "perc.ui.publish.modern@Enter a default file extension. An empty value is not saved",
  PUBLISH_SITE_FILE_EXTENSION_INVALID:
    "perc.ui.publish.modern@Enter a file extension of letters and digits only. An invalid extension is not saved",
  PUBLISH_SITE_FILE_EXTENSION_BAD:
    "perc.ui.publish.modern@The site default file extension was not accepted",
  PUBLISH_SITE_FILE_EXTENSION_FORBIDDEN:
    "perc.ui.publish.modern@You are not allowed to edit this site default file extension",
  PUBLISH_SITE_FILE_EXTENSION_CONFLICT:
    "perc.ui.publish.modern@The site default file extension conflicts with another change",
  PUBLISH_SITE_FILE_EXTENSION_ERROR:
    "perc.ui.publish.modern@Could not save the site default file extension",
  PUBLISH_SITE_FOLDER_ROOT: "perc.ui.publish.modern@Folder root",
  PUBLISH_EDIT_SITE_FOLDER_ROOT: "perc.ui.publish.modern@Edit folder root",
  PUBLISH_SITE_FOLDER_ROOT_SAVED: "perc.ui.publish.modern@Site folder root saved",
  PUBLISH_SITE_FOLDER_ROOT_EMPTY:
    "perc.ui.publish.modern@Enter a folder root. An empty path is not saved",
  PUBLISH_SITE_FOLDER_ROOT_INVALID:
    "perc.ui.publish.modern@Enter a folder path that starts with / and has no . or .. segments. An invalid path is not saved",
  PUBLISH_SITE_FOLDER_ROOT_BAD:
    "perc.ui.publish.modern@The site folder root was not accepted",
  PUBLISH_SITE_FOLDER_ROOT_FORBIDDEN:
    "perc.ui.publish.modern@You are not allowed to edit this site folder root",
  PUBLISH_SITE_FOLDER_ROOT_CONFLICT:
    "perc.ui.publish.modern@The site folder root conflicts with another change",
  PUBLISH_SITE_FOLDER_ROOT_ERROR:
    "perc.ui.publish.modern@Could not save the site folder root",
  PUBLISH_SITE_DEFAULT_WORKFLOW: "perc.ui.publish.modern@Default workflow",
  PUBLISH_EDIT_SITE_DEFAULT_WORKFLOW: "perc.ui.publish.modern@Edit default workflow",
  PUBLISH_SITE_DEFAULT_WORKFLOW_CHOOSE: "perc.ui.publish.modern@Choose a workflow",
  PUBLISH_SITE_DEFAULT_WORKFLOW_SAVED: "perc.ui.publish.modern@Site default workflow saved",
  PUBLISH_SITE_DEFAULT_WORKFLOW_EMPTY:
    "perc.ui.publish.modern@Choose a workflow. An empty choice is not saved",
  PUBLISH_SITE_DEFAULT_WORKFLOW_UNKNOWN:
    "perc.ui.publish.modern@Choose a workflow from the catalog. An unknown workflow is not saved",
  PUBLISH_SITE_DEFAULT_WORKFLOW_BAD:
    "perc.ui.publish.modern@The site default workflow was not accepted",
  PUBLISH_SITE_DEFAULT_WORKFLOW_FORBIDDEN:
    "perc.ui.publish.modern@You are not allowed to edit this site default workflow",
  PUBLISH_SITE_DEFAULT_WORKFLOW_CONFLICT:
    "perc.ui.publish.modern@The site default workflow conflicts with another change",
  PUBLISH_SITE_DEFAULT_WORKFLOW_ERROR:
    "perc.ui.publish.modern@Could not save the site default workflow",
  PUBLISH_SITE_CANONICAL_DIST: "perc.ui.publish.modern@Canonical distribution",
  PUBLISH_EDIT_SITE_CANONICAL_DIST:
    "perc.ui.publish.modern@Edit canonical distribution",
  PUBLISH_SITE_CANONICAL_DIST_SAVED:
    "perc.ui.publish.modern@Site canonical distribution saved",
  PUBLISH_SITE_CANONICAL_DIST_INVALID:
    "perc.ui.publish.modern@Choose pages or sections. Any other value is not saved",
  PUBLISH_SITE_CANONICAL_DIST_BAD:
    "perc.ui.publish.modern@The site canonical distribution was not accepted",
  PUBLISH_SITE_CANONICAL_DIST_FORBIDDEN:
    "perc.ui.publish.modern@You are not allowed to edit this site canonical distribution",
  PUBLISH_SITE_CANONICAL_DIST_CONFLICT:
    "perc.ui.publish.modern@The site canonical distribution conflicts with another change",
  PUBLISH_SITE_CANONICAL_DIST_ERROR:
    "perc.ui.publish.modern@Could not save the site canonical distribution",
  PUBLISH_SITE_CANONICAL_REPLACE:
    "perc.ui.publish.modern@Replace rendered location with canonical URL",
  PUBLISH_EDIT_SITE_CANONICAL_REPLACE:
    "perc.ui.publish.modern@Edit canonical URL replace",
  PUBLISH_SITE_CANONICAL_REPLACE_SAVED:
    "perc.ui.publish.modern@Site canonical URL replace saved",
  PUBLISH_SITE_CANONICAL_REPLACE_BAD:
    "perc.ui.publish.modern@The site canonical URL replace setting was not accepted",
  PUBLISH_SITE_CANONICAL_REPLACE_FORBIDDEN:
    "perc.ui.publish.modern@You are not allowed to edit this site canonical URL replace setting",
  PUBLISH_SITE_CANONICAL_REPLACE_CONFLICT:
    "perc.ui.publish.modern@The site canonical URL replace setting conflicts with another change",
  PUBLISH_SITE_CANONICAL_REPLACE_ERROR:
    "perc.ui.publish.modern@Could not save the site canonical URL replace setting",
  PUBLISH_SITE_PAGE_BASED: "perc.ui.publish.modern@Page-based",
  PUBLISH_EDIT_SITE_PAGE_BASED: "perc.ui.publish.modern@Edit page-based",
  PUBLISH_SITE_PAGE_BASED_SAVED: "perc.ui.publish.modern@Site page-based setting saved",
  PUBLISH_SITE_PAGE_BASED_BAD:
    "perc.ui.publish.modern@The site page-based setting was not accepted",
  PUBLISH_SITE_PAGE_BASED_FORBIDDEN:
    "perc.ui.publish.modern@You are not allowed to edit the site page-based setting",
  PUBLISH_SITE_PAGE_BASED_CONFLICT:
    "perc.ui.publish.modern@The site page-based setting conflicts with another change",
  PUBLISH_SITE_PAGE_BASED_ERROR:
    "perc.ui.publish.modern@Could not save the site page-based setting",
  PUBLISH_EMPTY_SERVERS: "perc.ui.publish.modern@No Servers",
  PUBLISH_EMPTY_JOBS: "perc.ui.publish.modern@No Active Jobs",
  PUBLISH_EMPTY_LOGS: "perc.ui.publish.modern@No Logs",
  PUBLISH_FAILURE_REASON: "perc.ui.publish.modern@Reason",
  PUBLISH_VIEW_LOGS: "perc.ui.publish.modern@View logs",
  PUBLISH_EDITION_BUSY:
    "perc.ui.publish.modern@A publish job for this site is already running. Wait for it to finish or stop it before starting another.",
  PUBLISH_SITE_HISTORY: "perc.ui.publish.modern@Publish history",
  PUBLISH_SITE_HISTORY_HINT:
    "perc.ui.publish.modern@Recent publish jobs for this site",
  PUBLISH_SITE_HISTORY_REFRESH: "perc.ui.publish.modern@Reload history",
  PUBLISH_SITE_HISTORY_EXPORT: "perc.ui.publish.modern@Export",
  PUBLISH_SITE_HISTORY_EMPTY:
    "perc.ui.publish.modern@No publish history for this site yet",
  PUBLISH_SITE_HISTORY_EMPTY_HINT:
    "perc.ui.publish.modern@Run a publish for this site, then reload history",
  PUBLISH_SITE_HISTORY_EMPTY_FILTERED:
    "perc.ui.publish.modern@No history rows match the current filters",
  PUBLISH_SITE_HISTORY_EMPTY_FILTERED_HINT:
    "perc.ui.publish.modern@Adjust the status or search filters to see more rows",
  PUBLISH_SITE_HISTORY_ERROR:
    "perc.ui.publish.modern@Could not load publish history for this site",
  PUBLISH_SITE_HISTORY_EXPORT_FAILED:
    "perc.ui.publish.modern@Could not export the site publish history",
  PUBLISH_SITE_HISTORY_EXPORT_EMPTY:
    "perc.ui.publish.modern@No visible history rows to export for this site",
  /** Args: {0}=visible rows, {1}=total rows */
  PUBLISH_SITE_HISTORY_COUNT:
    "perc.ui.publish.modern@Showing {0} of {1} history rows",
  PUBLISH_SITE_HISTORY_FILTER_DAYS: "perc.ui.publish.modern@Days",
  PUBLISH_SITE_HISTORY_FILTER_SHOW: "perc.ui.publish.modern@Show",
  PUBLISH_SITE_HISTORY_FILTER_STATUS: "perc.ui.publish.modern@Status",
  PUBLISH_SITE_HISTORY_FILTER_SEARCH: "perc.ui.publish.modern@Search",
  PUBLISH_SITE_HISTORY_STATUS_ALL: "perc.ui.publish.modern@All",
  PUBLISH_SITE_HISTORY_STATUS_FAILED: "perc.ui.publish.modern@Failed",
  PUBLISH_SITE_HISTORY_STATUS_SUCCESS: "perc.ui.publish.modern@Success",
  PUBLISH_SITE_HISTORY_SEARCH_PLACEHOLDER:
    "perc.ui.publish.modern@Server, job, status",
  PUBLISH_SITE_HISTORY_FAILURES_ONLY:
    "perc.ui.publish.modern@Failures only (server)",
  PUBLISH_SITE_HISTORY_TABLE_JOB: "perc.ui.publish.modern@Job",
  PUBLISH_EMPTY_QUEUE: "perc.ui.publish.incrementalPreview@No items queued for incremental",
  PUBLISH_REMOVE_QUEUE_ITEM: "perc.ui.publish.modern@Remove from queue",
  PUBLISH_CONFIRM_REMOVE_QUEUE_ITEM:
    "perc.ui.publish.modern@Remove this item from the incremental queue?",
  PUBLISH_QUEUE_ITEM_REMOVED: "perc.ui.publish.modern@Removed from incremental queue",
  PUBLISH_QUEUE_REMOVE_FORBIDDEN:
    "perc.ui.publish.modern@You are not allowed to remove this queued item",
  PUBLISH_QUEUE_REMOVE_NOT_FOUND:
    "perc.ui.publish.modern@This item is not on the incremental queue",
  PUBLISH_QUEUE_REMOVE_FAILED:
    "perc.ui.publish.modern@Could not remove the queued item",
  PUBLISH_APPROVE_QUEUE_ITEM: "perc.ui.publish.modern@Approve",
  PUBLISH_CONFIRM_APPROVE_QUEUE_ITEM:
    "perc.ui.publish.modern@Approve this queued item for incremental publish?",
  PUBLISH_QUEUE_ITEM_APPROVED:
    "perc.ui.publish.modern@Approved for incremental publish",
  PUBLISH_QUEUE_APPROVED_BADGE: "perc.ui.publish.modern@Approved",
  PUBLISH_QUEUE_APPROVE_BAD_REQUEST:
    "perc.ui.publish.modern@This queued item could not be approved",
  PUBLISH_QUEUE_APPROVE_FORBIDDEN:
    "perc.ui.publish.modern@You are not allowed to approve this queued item",
  PUBLISH_QUEUE_APPROVE_NOT_FOUND:
    "perc.ui.publish.modern@This item is not on the incremental queue",
  PUBLISH_QUEUE_APPROVE_FAILED:
    "perc.ui.publish.modern@Could not approve the queued item",
  PUBLISH_UNAPPROVE_QUEUE_ITEM: "perc.ui.publish.modern@Unapprove",
  PUBLISH_CONFIRM_UNAPPROVE_QUEUE_ITEM:
    "perc.ui.publish.modern@Remove approval from this queued item?",
  PUBLISH_QUEUE_ITEM_UNAPPROVED: "perc.ui.publish.modern@Approval removed",
  PUBLISH_QUEUE_UNAPPROVE_BAD_REQUEST:
    "perc.ui.publish.modern@This queued item could not be unapproved",
  PUBLISH_QUEUE_UNAPPROVE_FORBIDDEN:
    "perc.ui.publish.modern@You are not allowed to remove approval from this queued item",
  PUBLISH_QUEUE_UNAPPROVE_NOT_FOUND:
    "perc.ui.publish.modern@This item is not on the incremental queue",
  PUBLISH_QUEUE_UNAPPROVE_FAILED:
    "perc.ui.publish.modern@Could not remove approval from the queued item",
  PUBLISH_CLEAR_QUEUE: "perc.ui.publish.modern@Clear queue",
  PUBLISH_CONFIRM_CLEAR_QUEUE:
    "perc.ui.publish.modern@Clear the incremental queue for this site and server?",
  PUBLISH_QUEUE_CLEARED: "perc.ui.publish.modern@Incremental queue cleared",
  PUBLISH_QUEUE_CLEAR_PARTIAL:
    "perc.ui.publish.modern@Some items are still on the incremental queue",
  PUBLISH_QUEUE_CLEAR_FORBIDDEN:
    "perc.ui.publish.modern@You are not allowed to clear the incremental queue",
  PUBLISH_QUEUE_CLEAR_NOT_FOUND:
    "perc.ui.publish.modern@The site or server was not found",
  PUBLISH_QUEUE_CLEAR_FAILED:
    "perc.ui.publish.modern@Could not clear the incremental queue",
  PUBLISH_LOADING: "perc.ui.home.modern@Loading",
  PUBLISH_ERROR: "perc.ui.home.modern@Error",
  PUBLISH_FORBIDDEN: "perc.ui.publish.modern@Publish Forbidden",
  PUBLISH_JOB_NOT_FOUND: "perc.ui.publish.modern@Publish job not found",
  PUBLISH_LOG_OPEN_EDITOR: "perc.ui.publish.modern@Open in editor",
  PUBLISH_LOG_ITEM_FORBIDDEN:
    "perc.ui.publish.modern@You are not allowed to open this item",
  PUBLISH_LOG_ITEM_NOT_FOUND: "perc.ui.publish.modern@This item was not found",
  PUBLISH_LOG_ITEM_NO_ID:
    "perc.ui.publish.modern@This log row has no content id",
  PUBLISH_LOG_ITEM_OPEN_FAILED:
    "perc.ui.publish.modern@Could not open this item in the editor",
  PUBLISH_JOB_STOP_CONFLICT:
    "perc.ui.publish.modern@Publish job cannot be stopped",
  PUBLISH_EDITION_NAME_CONFLICT:
    "perc.ui.publish.modern@Edition name already exists",
  PUBLISH_CONTENT_LIST_NAME_CONFLICT:
    "perc.ui.publish.modern@Content list name already exists",
  PUBLISH_DELIVERY_TYPE_NAME_CONFLICT:
    "perc.ui.publish.modern@Delivery type name already exists",
  PUBLISH_LOCATION_SCHEME_NAME_CONFLICT:
    "perc.ui.publish.modern@Location scheme name already exists",
  PUBLISH_SERVER_NAME_CONFLICT:
    "perc.ui.publish.modern@Publish server name already exists",
  PUBLISH_CONTEXT_NAME_CONFLICT:
    "perc.ui.publish.modern@Publishing context name already exists",
  PUBLISH_BADCONFIG: "perc.ui.publish.modern@Bad Server Configuration",
  PUBLISH_SUCCESS: "perc.ui.publish.title@Publish Request",
  PUBLISH_SELECT_SERVER: "perc.ui.publish.title@Server",
  PUBLISH_FOLDER: "perc.ui.publish.modern@Folder",
  PUBLISH_ADD_SERVER: "perc.ui.publish.modern@Add Server",
  PUBLISH_EDIT_SERVER: "perc.ui.publish.modern@Edit Server",
  PUBLISH_SERVER_NAME: "perc.ui.publish.modern@Server Name",
  PUBLISH_SERVER_TYPE: "perc.ui.publish.view@Production", // @deprecated re-keyed — use MSG.PUBLISH.SERVER.EDITOR.TYPE (Phase 1 audit-publishing.md).
  PUBLISH_DELIVERY_TYPE: "perc.ui.publish.modern@Delivery Type",
  PUBLISH_DRIVER: "perc.ui.publish.modern@Driver",
  PUBLISH_SET_DEFAULT: "perc.ui.publish.modern@Set as Publish Now Server",
  PUBLISH_IGNORE_UNMODIFIED: "perc.ui.publish.modern@Ignore Unmodified Assets",
  PUBLISH_RELATED_ITEMS: "perc.ui.publish.modern@Publish Related Items",
  PUBLISH_RELATED_ITEMS_FOR_APPROVAL:
    "perc.ui.publish.modern@Publish Related Items for approval",
  /** Args: {0}=selected rows, {1}=total rows */
  PUBLISH_RELATED_APPROVAL_COUNT:
    "perc.ui.publish.modern@Selected for approval: {0} of {1}",
  PUBLISH_SAVE: "perc.ui.publish.modern@Save",
  PUBLISH_DELETE_SERVER: "perc.ui.publish.title@Delete Server",
  PUBLISH_COPY_SERVER: "perc.ui.publish.modern@Copy Server",
  PUBLISH_COPY_SERVER_PROMPT: "perc.ui.publish.modern@New delivery server name",
  PUBLISH_COPY_SERVER_BLANK: "perc.ui.publish.modern@Server name is required",
  PUBLISH_CONFIRM_DELETE_SERVER: "perc.ui.publish.modern@Confirm Delete Server",
  PUBLISH_DISCARD_CHANGES: "perc.ui.publish.modern@Discard Changes",
  PUBLISH_CONFIRM_DELETE_DESIGN: "perc.ui.publish.modern@Confirm Delete Design Object",
  PUBLISH_ITEM_HISTORY: "perc.ui.publishing.history@Publishing History",
  PUBLISH_ITEM_HISTORY_HINT:
    "perc.ui.publish.modern@Look up a page or asset by item id. Deep-link Status or Logs with itemId.",
  PUBLISH_ITEM_HISTORY_ITEM_ID: "perc.ui.publishing.history@Content Id",
  PUBLISH_ITEM_HISTORY_VIEW: "perc.ui.publishing.history@View History",
  PUBLISH_ITEM_HISTORY_EMPTY: "perc.ui.publishing.history@No Publishing History",
  PUBLISH_ITEM_HISTORY_EMPTY_HINT:
    "perc.ui.publishing.history@No Publishing History For this item",
  PUBLISH_ITEM_HISTORY_SERVER: "perc.ui.publishing.history@Server",
  PUBLISH_ITEM_HISTORY_LOCATION: "perc.ui.publishing.history@Location",
  PUBLISH_ITEM_HISTORY_REVISION: "perc.ui.publishing.history@Revision",
  PUBLISH_ITEM_HISTORY_DATE: "perc.ui.publishing.history@Date",
  PUBLISH_ITEM_HISTORY_OPERATION: "perc.ui.publishing.history@Operation",
  PUBLISH_ITEM_HISTORY_STATUS: "perc.ui.publishing.history@Status",
  PUBLISH_ITEM_HISTORY_ERROR: "perc.ui.publishing.history@Error Fetching History",
  PUBLISH_ITEM_HISTORY_NEED_ID: "perc.ui.publish.modern@Enter an item id",
  PUBLISH_ITEM_HISTORY_INVALID_ID: "perc.ui.publish.modern@Invalid item id",
  PUBLISH_ITEM_HISTORY_OPEN_STATUS: "perc.ui.publish.modern@Open Status",
  PUBLISH_ITEM_HISTORY_OPEN_LOGS: "perc.ui.publish.modern@Open Logs",
  PUBLISH_SCHEDULE: "perc.ui.schedule.dialog@Schedule",
  PUBLISH_SCHEDULE_HINT:
    "perc.ui.publish.modern@Get, set, or clear publish and removal dates for a page or asset from this site workspace.",
  PUBLISH_SCHEDULE_PUBLISH_DATE: "perc.ui.publish.modern@Publish date",
  PUBLISH_SCHEDULE_REMOVAL_DATE: "perc.ui.publish.modern@Removal date",
  PUBLISH_SCHEDULE_COMMENTS: "perc.ui.publish.modern@Comments",
  PUBLISH_SCHEDULE_CLEAR: "perc.ui.publish.modern@Clear dates",
  PUBLISH_SCHEDULE_SAVE: "perc.ui.publish.modern@Save dates",
  PUBLISH_SCHEDULE_LOAD: "perc.ui.publish.modern@Load dates",
  PUBLISH_SCHEDULE_DATES_SAME: "perc.ui.schedule.dialog@Dates Cannot Be Same",
  PUBLISH_SCHEDULE_DATE_RANGE: "perc.ui.schedule.dialog@Enter Valid Date Range",
  PUBLISH_SCHEDULE_INVALID: "perc.ui.publish.modern@Invalid schedule dates",
  PUBLISH_SCHEDULE_FORBIDDEN: "perc.ui.publish.modern@Publish Forbidden",
  PUBLISH_SCHEDULE_CONFLICT:
    "perc.ui.publish.modern@Someone else is editing this item",
  PUBLISH_SCHEDULE_SAVED: "perc.ui.publish.modern@Schedule dates saved",
  PUBLISH_SCHEDULE_CLEAR_SUBMIT:
    "perc.ui.publish.modern@Clear scheduled dates",
  PUBLISH_SCHEDULE_CLEAR_CONFIRM:
    "perc.ui.publish.modern@Clear the start and end publish dates on this item?",
  PUBLISH_SCHEDULE_CLEAR_CANCEL: "perc.ui.publish.modern@Cancel",
  PUBLISH_SCHEDULE_CLEARED: "perc.ui.publish.modern@Scheduled dates cleared",
  PUBLISH_SCHEDULE_IDS_HINT:
    "perc.ui.publish.modern@Separate multiple item ids with commas or spaces to schedule them together",
  PUBLISH_SCHEDULE_BATCH_SAVED:
    "perc.ui.publish.modern@Schedule dates saved for all {total} items",
  PUBLISH_SCHEDULE_BATCH_SAVED_SINGULAR:
    "perc.ui.publish.modern@Schedule dates saved for 1 item",
  PUBLISH_SCHEDULE_BATCH_PARTIAL:
    "perc.ui.publish.modern@Saved {saved} of {total}: {detail}",
  PUBLISH_SCHEDULE_BATCH_CLEARED:
    "perc.ui.publish.modern@Scheduled dates cleared for all {total} items",
  PUBLISH_SCHEDULE_BATCH_CLEARED_SINGULAR:
    "perc.ui.publish.modern@Scheduled dates cleared for 1 item",
  PUBLISH_SCHEDULE_BATCH_CLEAR_PARTIAL:
    "perc.ui.publish.modern@Cleared {saved} of {total}: {detail}",
  PUBLISH_SCHEDULE_BATCH_LOAD_PARTIAL:
    "perc.ui.publish.modern@Loaded {loaded} of {total}: {detail}",
  PUBLISH_SCHEDULE_BATCH_LOADED:
    "perc.ui.publish.modern@Schedule dates loaded for all {total} items",
  PUBLISH_SCHEDULE_BATCH_LOADED_SINGULAR:
    "perc.ui.publish.modern@Schedule dates loaded for 1 item",
  PUBLISH_SCHEDULE_BATCH_ITEM_OK: "perc.ui.publish.modern@saved",
  PUBLISH_SCHEDULE_BATCH_ITEM_CLEARED: "perc.ui.publish.modern@cleared",
  PUBLISH_SCHEDULE_RETRY_FAILED: "perc.ui.publish.modern@Retry failed",
  PUBLISH_SCHEDULE_CLEAR_CONFIRM_MULTI:
    "perc.ui.publish.modern@Clear the start and end publish dates on these {total} items?",
  PUBLISH_NOW: "perc.ui.publish.title@Publish Now",
  PUBLISH_NOW_HINT:
    "perc.ui.publish.modern@Publish a selected page or asset now from this site workspace.",
  PUBLISH_NOW_REVIEW: "perc.ui.publish.modern@Review publish now",
  PUBLISH_NOW_CONFIRM: "perc.ui.editor@Publish this item now?",
  PUBLISH_NOW_SUBMIT: "perc.ui.publish.title@Publish Now",
  PUBLISH_NOW_SUCCESS: "perc.ui.publish.modern@Publish now started.",
  PUBLISH_NOW_NOT_FOUND: "perc.ui.publish.modern@Item not found",
  PUBLISH_NOW_IDS_HINT:
    "perc.ui.publish.modern@Separate multiple item ids with commas or spaces to publish them together",
  PUBLISH_NOW_BATCH_CONFIRM:
    "perc.ui.publish.modern@Publish these {total} items now?",
  PUBLISH_NOW_BATCH_DONE:
    "perc.ui.publish.modern@Publish now started for all {total} items",
  PUBLISH_NOW_BATCH_DONE_SINGULAR:
    "perc.ui.publish.modern@Publish now started for 1 item",
  PUBLISH_NOW_BATCH_PARTIAL:
    "perc.ui.publish.modern@Published {saved} of {total}: {detail}",
  PUBLISH_NOW_BATCH_ITEM_OK: "perc.ui.publish.modern@publish started",
  /**
   * Publish-Now / Takedown batch-helper failure details — catalog-routed so
   * session locales apply instead of hardcoded English (#7071, parent #4532).
   * en-us defaults are byte-identical to the previous literals.
   */
  PUBLISH_NOW_BATCH_NOT_PUBLISHED: "perc.ui.publish.modern@not published",
  PUBLISH_TAKEDOWN_BATCH_NOT_TAKEN_DOWN:
    "perc.ui.publish.modern@not taken down",
  PUBLISH_TAKEDOWN_BATCH_REVIEW_FAILED: "perc.ui.publish.modern@Review failed",
  PUBLISH_TAKEDOWN_BATCH_RUN_FAILED:
    "perc.ui.publish.modern@Take down failed",
  PUBLISH_NOW_RETRY_FAILED: "perc.ui.publish.modern@Retry failed",
  PUBLISH_NOW_STALE_TITLE: "perc.ui.publish.modern@Template changes pending",
  PUBLISH_NOW_STALE_UNSAVED:
    "perc.ui.publish.modern@Template {0} has unsaved changes — publishing now assembles from the last saved template.",
  PUBLISH_NOW_STALE_SAVED:
    "perc.ui.publish.modern@Template {0} changed in this session — republish items to refresh their assembled output.",
  PUBLISH_NOW_STALE_DISMISS: "perc.ui.publish.modern@Dismiss",
  PUBLISH_NOW_STALE_DISMISS_ARIA:
    "perc.ui.publish.modern@Dismiss stale-assembly warning for {0}",
  PUBLISH_TAKEDOWN: "perc.ui.publish.title@Remove From Site",
  PUBLISH_TAKEDOWN_HINT:
    "perc.ui.publish.modern@Take down (unpublish) a page or asset from this site workspace.",
  PUBLISH_TAKEDOWN_KIND: "perc.ui.publish.modern@Item type",
  PUBLISH_TAKEDOWN_KIND_PAGE: "perc.ui.publish.modern@Page",
  PUBLISH_TAKEDOWN_KIND_RESOURCE: "perc.ui.publish.modern@Asset",
  PUBLISH_TAKEDOWN_LOAD: "perc.ui.publish.modern@Review take down",
  PUBLISH_TAKEDOWN_SUBMIT: "perc.ui.publish.modern@Take down",
  PUBLISH_TAKEDOWN_SUCCESS: "perc.ui.publish.modern@Take down started.",
  PUBLISH_TAKEDOWN_NONE: "perc.ui.publish.modern@No linked pages.",
  PUBLISH_TAKEDOWN_IDS_HINT:
    "perc.ui.publish.modern@Separate multiple item ids with commas or spaces to take them down together",
  PUBLISH_TAKEDOWN_BATCH_DONE:
    "perc.ui.publish.modern@Take down started for all {total} items",
  PUBLISH_TAKEDOWN_BATCH_DONE_SINGULAR:
    "perc.ui.publish.modern@Take down started for 1 item",
  PUBLISH_TAKEDOWN_BATCH_PARTIAL:
    "perc.ui.publish.modern@Taken down {saved} of {total}: {detail}",
  PUBLISH_TAKEDOWN_BATCH_REVIEW_PARTIAL:
    "perc.ui.publish.modern@Reviewed {loaded} of {total}: {detail}",
  PUBLISH_TAKEDOWN_BATCH_ITEM_OK: "perc.ui.publish.modern@taken down",
  PUBLISH_TAKEDOWN_RETRY_FAILED: "perc.ui.publish.modern@Retry failed",
  PUBLISH_TAKEDOWN_BATCH_CONFIRM:
    "perc.ui.publish.modern@Take down these {total} items? Linked pages are listed per item.",
  PUBLISH_STAGE: "perc.ui.publish.title@Stage / Remove From Staging",
  PUBLISH_STAGE_HINT:
    "perc.ui.publish.modern@Stage or remove from staging a page or asset from this site workspace.",
  PUBLISH_STAGE_ACTION: "perc.ui.publish.modern@Action",
  PUBLISH_STAGE_ACTION_STAGE: "perc.ui.publish.modern@Stage",
  PUBLISH_STAGE_ACTION_UNSTAGE: "perc.ui.publish.modern@Remove from staging",
  PUBLISH_STAGE_REVIEW: "perc.ui.publish.modern@Review stage",
  PUBLISH_STAGE_SUBMIT_STAGE: "perc.ui.publish.modern@Stage item",
  PUBLISH_STAGE_SUBMIT_UNSTAGE: "perc.ui.publish.modern@Remove from staging",
  PUBLISH_STAGE_CONFIRM_STAGE: "perc.ui.publish.modern@Stage this item for publish?",
  PUBLISH_STAGE_CONFIRM_UNSTAGE: "perc.ui.publish.modern@Remove this item from staging?",
  PUBLISH_STAGE_SUCCESS_STAGE: "perc.ui.publish.modern@Item staged.",
  PUBLISH_STAGE_SUCCESS_UNSTAGE: "perc.ui.publish.modern@Item removed from staging.",
  PUBLISH_STAGED_STATUS: "perc.ui.publish.modern@Staged item status",
  PUBLISH_STAGED_STATUS_HINT:
    "perc.ui.publish.modern@Read-only publish status and log lines for one staged item. Looking up status never stages, unstages, publishes, or edits the item.",
  PUBLISH_STAGED_STATUS_VIEW: "perc.ui.publish.modern@View status",
  PUBLISH_STAGED_STATUS_EMPTY: "perc.ui.publish.modern@No publish status for this item",
  PUBLISH_STAGED_STATUS_EMPTY_HINT:
    "perc.ui.publish.modern@The item has no publish or takedown rows yet.",
  PUBLISH_STAGED_STATUS_NEED_ID: "perc.ui.publish.modern@Enter an item id",
  PUBLISH_STAGED_STATUS_INVALID_ID: "perc.ui.publish.modern@Invalid item id",
  PUBLISH_STAGED_STATUS_ERROR: "perc.ui.publish.modern@Error fetching staged item status",
  PUBLISH_STAGED_STATUS_CONFLICT: "perc.ui.publish.modern@Status conflict for this item",
  PUBLISH_STAGED_STATUS_SUMMARY: "perc.ui.publish.modern@Latest status",
  PUBLISH_STAGED_STATUS_LOG_LINES: "perc.ui.publish.modern@Log lines",
  PUBLISH_STAGED_STATUS_FAILURES: "perc.ui.publish.modern@failures",
  PUBLISH_STAGED_STATUS_SEVERITY: "perc.ui.publish.modern@Severity",
  PUBLISH_STAGED_STATUS_SEVERITY_ALL: "perc.ui.publish.modern@All severities",
  PUBLISH_STAGED_STATUS_SEVERITY_FAILURE:
    "perc.ui.publish.modern@Failures",
  PUBLISH_STAGED_STATUS_SEVERITY_SUCCESS:
    "perc.ui.publish.modern@Successes",
  PUBLISH_STAGED_STATUS_FILTER_EMPTY:
    "perc.ui.publish.modern@No log lines match this severity filter",
  PUBLISH_STAGED_STATUS_FILTER_EMPTY_HINT:
    "perc.ui.publish.modern@Clear the severity filter to see every log line.",
  PUBLISH_ACTIONS: "perc.ui.publish.modern@Available publishing actions",
  PUBLISH_ACTIONS_HINT:
    "perc.ui.publish.modern@Server-driven actions for the selected page or asset. Unavailable actions are disabled.",
  PUBLISH_ACTIONS_LOAD: "perc.ui.publish.modern@Load actions",
  PUBLISH_ACTIONS_EMPTY: "perc.ui.publish.modern@No publishing actions for this item",
  PUBLISH_ACTIONS_UNAVAILABLE: "perc.ui.publish.modern@Action not available",
  /**
   * Delivery-panel chrome keyed for localized sessions (#6936, parent #4531).
   * Defaults are byte-identical to the previous bare-English literals;
   * TMX carries en-us-only TUs (precedent #6894/#7056).
   */
  PUBLISH_DELIVERY_TITLE_DB_CONNECTION: "perc.ui.publish.modern@Database connection",
  PUBLISH_DELIVERY_TITLE_DB_HOST: "perc.ui.publish.modern@Database host",
  PUBLISH_DELIVERY_TITLE_DB_NAME: "perc.ui.publish.modern@Database name",
  PUBLISH_DELIVERY_TITLE_DB_OWNER: "perc.ui.publish.modern@MSSQL owner",
  PUBLISH_DELIVERY_TITLE_DB_PASSWORD: "perc.ui.publish.modern@Database password",
  PUBLISH_DELIVERY_TITLE_DB_PORT: "perc.ui.publish.modern@Database port",
  PUBLISH_DELIVERY_TITLE_DB_SCHEMA: "perc.ui.publish.modern@Oracle schema",
  PUBLISH_DELIVERY_TITLE_DB_SID: "perc.ui.publish.modern@Oracle SID",
  PUBLISH_DELIVERY_TITLE_DB_USER: "perc.ui.publish.modern@Database user id",
  PUBLISH_DELIVERY_TITLE_FTP_FOLDER: "perc.ui.publish.modern@FTP folder",
  PUBLISH_DELIVERY_TITLE_FTP_HOST: "perc.ui.publish.modern@FTP host",
  PUBLISH_DELIVERY_TITLE_FTP_PASSWORD: "perc.ui.publish.modern@FTP password",
  PUBLISH_DELIVERY_TITLE_FTP_PORT: "perc.ui.publish.modern@FTP port",
  PUBLISH_DELIVERY_TITLE_FTP_USER: "perc.ui.publish.modern@FTP user id",
  PUBLISH_DELIVERY_TITLE_FTPS_FOLDER: "perc.ui.publish.modern@FTPS folder",
  PUBLISH_DELIVERY_TITLE_FTPS_HOST: "perc.ui.publish.modern@FTPS host",
  PUBLISH_DELIVERY_TITLE_FTPS_PORT: "perc.ui.publish.modern@FTPS port",
  PUBLISH_DELIVERY_TITLE_FTPS_USER: "perc.ui.publish.modern@FTPS user id",
  PUBLISH_DELIVERY_TITLE_SFTP_FOLDER: "perc.ui.publish.modern@SFTP folder",
  PUBLISH_DELIVERY_TITLE_SFTP_HOST: "perc.ui.publish.modern@SFTP host",
  PUBLISH_DELIVERY_TITLE_SFTP_PASSPHRASE: "perc.ui.publish.modern@SFTP passphrase",
  PUBLISH_DELIVERY_TITLE_SFTP_PORT: "perc.ui.publish.modern@SFTP port",
  PUBLISH_DELIVERY_TITLE_SFTP_PRIVATE_KEY: "perc.ui.publish.modern@SFTP private key",
  PUBLISH_DELIVERY_TITLE_SFTP_USERNAME: "perc.ui.publish.modern@SFTP username",
  PUBLISH_DELIVERY_TITLE_S3_ACCESS_KEY: "perc.ui.publish.modern@Amazon S3 access key",
  PUBLISH_DELIVERY_TITLE_S3_BUCKET: "perc.ui.publish.modern@Amazon S3 bucket",
  PUBLISH_DELIVERY_TITLE_S3_REGION: "perc.ui.publish.modern@Amazon S3 region",
  PUBLISH_DELIVERY_TITLE_S3_SECRET_KEY: "perc.ui.publish.modern@Amazon S3 secret key",
  PUBLISH_DELIVERY_TITLE_LOCAL_FOLDER: "perc.ui.publish.modern@Local folder",
  PUBLISH_DELIVERY_TITLE_CONNECTION_TEST: "perc.ui.publish.modern@Connection test",
  PUBLISH_DELIVERY_TITLE_SERVER_DEFAULT: "perc.ui.publish.modern@Mark delivery server as default",
  PUBLISH_DELIVERY_TITLE_SERVER_RENAME: "perc.ui.publish.modern@Rename delivery server",
  PUBLISH_DELIVERY_LABEL_HOST: "perc.ui.publish.modern@* Host",
  PUBLISH_DELIVERY_LABEL_PORT: "perc.ui.publish.modern@* Port",
  PUBLISH_DELIVERY_LABEL_USER_ID: "perc.ui.publish.modern@* User ID",
  PUBLISH_DELIVERY_LABEL_NEW_PASSWORD: "perc.ui.publish.modern@* New password",
  PUBLISH_DELIVERY_LABEL_DATABASE: "perc.ui.publish.modern@* Database",
  PUBLISH_DELIVERY_LABEL_OWNER: "perc.ui.publish.modern@* Owner",
  PUBLISH_DELIVERY_LABEL_SCHEMA: "perc.ui.publish.modern@* Schema",
  PUBLISH_DELIVERY_LABEL_SID: "perc.ui.publish.modern@* SID",
  PUBLISH_DELIVERY_LABEL_NAME: "perc.ui.publish.modern@* Name",
  PUBLISH_DELIVERY_LABEL_BUCKET: "perc.ui.publish.modern@* Bucket",
  PUBLISH_DELIVERY_LABEL_REGION: "perc.ui.publish.modern@* Region",
  PUBLISH_DELIVERY_LABEL_NEW_ACCESS_KEY: "perc.ui.publish.modern@* New access key",
  PUBLISH_DELIVERY_LABEL_NEW_SECRET_KEY: "perc.ui.publish.modern@* New secret key",
  PUBLISH_DELIVERY_LABEL_NEW_PASSPHRASE: "perc.ui.publish.modern@* New passphrase",
  PUBLISH_DELIVERY_LABEL_NEW_PRIVATE_KEY: "perc.ui.publish.modern@* New private key",
  PUBLISH_DELIVERY_SUMMARY_DATABASE_SERVER: "perc.ui.publish.modern@Database server",
  PUBLISH_DELIVERY_SUMMARY_SERVER_IP_HOST: "perc.ui.publish.modern@Server IP / host",
  PUBLISH_DELIVERY_SUMMARY_SID_SERVICE: "perc.ui.publish.modern@SID / service",
  PUBLISH_DELIVERY_SUMMARY_HOST: "perc.ui.publish.modern@Host",
  PUBLISH_DELIVERY_SUMMARY_PORT: "perc.ui.publish.modern@Port",
  PUBLISH_DELIVERY_SUMMARY_USER_ID: "perc.ui.publish.modern@User ID",
  PUBLISH_DELIVERY_SUMMARY_NAME: "perc.ui.publish.modern@Name",
  PUBLISH_DELIVERY_SUMMARY_TYPE: "perc.ui.publish.modern@Type",
  PUBLISH_DELIVERY_SUMMARY_DEFAULT: "perc.ui.publish.modern@Default",
  PUBLISH_DELIVERY_SUMMARY_DATABASE: "perc.ui.publish.modern@Database",
  PUBLISH_DELIVERY_SUMMARY_DATABASE_SID: "perc.ui.publish.modern@Database / SID",
  PUBLISH_DELIVERY_SUMMARY_REGION: "perc.ui.publish.modern@Region",
  PUBLISH_DELIVERY_SUMMARY_BUCKET: "perc.ui.publish.modern@Bucket",
  PUBLISH_DELIVERY_SUMMARY_OWNER: "perc.ui.publish.modern@Owner",
  PUBLISH_DELIVERY_SUMMARY_SCHEMA: "perc.ui.publish.modern@Schema",
  PUBLISH_DELIVERY_SUMMARY_SID: "perc.ui.publish.modern@SID",
  PUBLISH_DELIVERY_SUMMARY_PASSWORD: "perc.ui.publish.modern@Password",
  PUBLISH_DELIVERY_SUMMARY_PASSPHRASE: "perc.ui.publish.modern@Passphrase",
  PUBLISH_DELIVERY_SUMMARY_PRIVATE_KEY: "perc.ui.publish.modern@Private key",
  PUBLISH_DELIVERY_SUMMARY_ACCESS_KEY: "perc.ui.publish.modern@Access key",
  PUBLISH_DELIVERY_SUMMARY_SECRET_KEY: "perc.ui.publish.modern@Secret key",
  PUBLISH_DELIVERY_ACTION_CANCEL: "perc.ui.publish.modern@Cancel",
  PUBLISH_DELIVERY_ACTION_SET_CONNECTION: "perc.ui.publish.modern@Set connection",
  PUBLISH_DELIVERY_ACTION_SAVE_CONNECTION: "perc.ui.publish.modern@Save connection",
  PUBLISH_DELIVERY_ACTION_SET_HOST: "perc.ui.publish.modern@Set host",
  PUBLISH_DELIVERY_ACTION_SAVE_HOST: "perc.ui.publish.modern@Save host",
  PUBLISH_DELIVERY_ACTION_SET_DATABASE_NAME: "perc.ui.publish.modern@Set database name",
  PUBLISH_DELIVERY_ACTION_SAVE_DATABASE_NAME: "perc.ui.publish.modern@Save database name",
  PUBLISH_DELIVERY_ACTION_SET_MSSQL_OWNER: "perc.ui.publish.modern@Set MSSQL owner",
  PUBLISH_DELIVERY_ACTION_SAVE_MSSQL_OWNER: "perc.ui.publish.modern@Save MSSQL owner",
  PUBLISH_DELIVERY_ACTION_SET_PASSWORD: "perc.ui.publish.modern@Set password",
  PUBLISH_DELIVERY_ACTION_SAVE_PASSWORD: "perc.ui.publish.modern@Save password",
  PUBLISH_DELIVERY_ACTION_SET_PORT: "perc.ui.publish.modern@Set port",
  PUBLISH_DELIVERY_ACTION_SAVE_PORT: "perc.ui.publish.modern@Save port",
  PUBLISH_DELIVERY_ACTION_SET_ORACLE_SCHEMA: "perc.ui.publish.modern@Set Oracle schema",
  PUBLISH_DELIVERY_ACTION_SAVE_ORACLE_SCHEMA: "perc.ui.publish.modern@Save Oracle schema",
  PUBLISH_DELIVERY_ACTION_SET_ORACLE_SID: "perc.ui.publish.modern@Set Oracle SID",
  PUBLISH_DELIVERY_ACTION_SAVE_ORACLE_SID: "perc.ui.publish.modern@Save Oracle SID",
  PUBLISH_DELIVERY_ACTION_SET_USER_ID: "perc.ui.publish.modern@Set user id",
  PUBLISH_DELIVERY_ACTION_SAVE_USER_ID: "perc.ui.publish.modern@Save user id",
  PUBLISH_DELIVERY_ACTION_SET_FOLDER: "perc.ui.publish.modern@Set folder",
  PUBLISH_DELIVERY_ACTION_SAVE_FOLDER: "perc.ui.publish.modern@Save folder",
  PUBLISH_DELIVERY_ACTION_SET_USERNAME: "perc.ui.publish.modern@Set username",
  PUBLISH_DELIVERY_ACTION_SAVE_USERNAME: "perc.ui.publish.modern@Save username",
  PUBLISH_DELIVERY_ACTION_SET_SFTP_PRIVATE_KEY: "perc.ui.publish.modern@Set SFTP private key",
  PUBLISH_DELIVERY_ACTION_SAVE_SFTP_PRIVATE_KEY: "perc.ui.publish.modern@Save SFTP private key",
  PUBLISH_DELIVERY_ACTION_SET_SFTP_PASSPHRASE: "perc.ui.publish.modern@Set SFTP passphrase",
  PUBLISH_DELIVERY_ACTION_SAVE_SFTP_PASSPHRASE: "perc.ui.publish.modern@Save SFTP passphrase",
  PUBLISH_DELIVERY_ACTION_SET_S3_ACCESS_KEY: "perc.ui.publish.modern@Set S3 access key",
  PUBLISH_DELIVERY_ACTION_SAVE_S3_ACCESS_KEY: "perc.ui.publish.modern@Save S3 access key",
  PUBLISH_DELIVERY_ACTION_SET_S3_REGION: "perc.ui.publish.modern@Set S3 region",
  PUBLISH_DELIVERY_ACTION_SAVE_S3_REGION: "perc.ui.publish.modern@Save S3 region",
  PUBLISH_DELIVERY_ACTION_SET_S3_BUCKET: "perc.ui.publish.modern@Set S3 bucket",
  PUBLISH_DELIVERY_ACTION_SAVE_S3_BUCKET: "perc.ui.publish.modern@Save S3 bucket",
  PUBLISH_DELIVERY_ACTION_SET_S3_SECRET_KEY: "perc.ui.publish.modern@Set S3 secret key",
  PUBLISH_DELIVERY_ACTION_SAVE_S3_SECRET_KEY: "perc.ui.publish.modern@Save S3 secret key",
  PUBLISH_DELIVERY_ACTION_RENAME: "perc.ui.publish.modern@Rename",
  PUBLISH_DELIVERY_ACTION_SAVE_NAME: "perc.ui.publish.modern@Save name",
  PUBLISH_DELIVERY_ACTION_MARK_AS_DEFAULT: "perc.ui.publish.modern@Mark as default",
  PUBLISH_DELIVERY_ACTION_SAVE_DEFAULT: "perc.ui.publish.modern@Save default",
  PUBLISH_DELIVERY_ACTION_TEST_CONNECTION: "perc.ui.publish.modern@Test connection",
  PUBLISH_DELIVERY_HINT_CLEAR_FOLDER: "perc.ui.publish.modern@Leave blank to clear the folder.",
  PUBLISH_DELIVERY_HINT_MARK_DEFAULT: "perc.ui.publish.modern@Mark this server as the site default? Other servers lose the default badge only after a successful save.",
  PUBLISH_DELIVERY_DATABASE_CONNECTION_DRIVER_ONLY: "perc.ui.publish.modern@Database connection can be set only on a database delivery server.",
  PUBLISH_DELIVERY_DELIVERY_YES: "perc.ui.publish.modern@Yes",
  PUBLISH_DELIVERY_DELIVERY_NO: "perc.ui.publish.modern@No",
  PUBLISH_DELIVERY_DELIVERY_SELECT: "perc.ui.publish.modern@Select",
  PUBLISH_DELIVERY_DELIVERY_UNKNOWN_FILE_DRIVER: "perc.ui.publish.modern@Unknown file driver: {0}",
  PUBLISH_DELIVERY_CONNECTION_TEST_FAILURE: "perc.ui.publish.modern@Connection test failed. Check the server settings and try again.",
  PUBLISH_DELIVERY_CONNECTION_TEST_SUCCESS: "perc.ui.publish.modern@Connection test succeeded.",
  PUBLISH_DELIVERY_DATABASE_HOST_DRIVER_ONLY: "perc.ui.publish.modern@Database host can be set only on a database delivery server.",
  PUBLISH_DELIVERY_DATABASE_HOST_REQUIRED: "perc.ui.publish.modern@Database host is required",
  PUBLISH_DELIVERY_DATABASE_HOST_TOO_LONG: "perc.ui.publish.modern@Database host must be 255 characters or fewer",
  PUBLISH_DELIVERY_DATABASE_NAME_DRIVER_ONLY: "perc.ui.publish.modern@Database name can be set only on a MySQL or MSSQL delivery server.",
  PUBLISH_DELIVERY_DATABASE_NAME_REQUIRED: "perc.ui.publish.modern@Database name is required",
  PUBLISH_DELIVERY_DATABASE_NAME_TOO_LONG: "perc.ui.publish.modern@Database name must be 255 characters or fewer",
  PUBLISH_DELIVERY_DATABASE_PASSWORD_DRIVER_ONLY: "perc.ui.publish.modern@Database password can be set only on a database delivery server.",
  PUBLISH_DELIVERY_DATABASE_PASSWORD_NEVER_SHOWN: "perc.ui.publish.modern@Stored password is never shown.",
  PUBLISH_DELIVERY_DATABASE_PASSWORD_REQUIRED: "perc.ui.publish.modern@Database password is required",
  PUBLISH_DELIVERY_DATABASE_PASSWORD_TOO_LONG: "perc.ui.publish.modern@Database password must be 255 characters or fewer",
  PUBLISH_DELIVERY_DATABASE_PORT_DRIVER_ONLY: "perc.ui.publish.modern@Database port can be set only on a database delivery server.",
  PUBLISH_DELIVERY_DATABASE_PORT_REQUIRED: "perc.ui.publish.modern@Database port is required",
  PUBLISH_DELIVERY_DATABASE_PORT_TOO_LONG: "perc.ui.publish.modern@Database port must be 255 characters or fewer",
  PUBLISH_DELIVERY_DATABASE_USER_DRIVER_ONLY: "perc.ui.publish.modern@Database user id can be set only on a database delivery server.",
  PUBLISH_DELIVERY_DATABASE_USER_REQUIRED: "perc.ui.publish.modern@Database user id is required",
  PUBLISH_DELIVERY_DATABASE_USER_TOO_LONG: "perc.ui.publish.modern@Database user id must be 255 characters or fewer",
  PUBLISH_DELIVERY_DELIVERY_SERVER_ALREADY_DEFAULT: "perc.ui.publish.modern@This server is already the default.",
  PUBLISH_DELIVERY_DELIVERY_SERVER_DEFAULT_REQUIRED: "perc.ui.publish.modern@Default flag must be true to mark a delivery server as default.",
  PUBLISH_DELIVERY_DELIVERY_SERVER_NAME_DUPLICATE: "perc.ui.publish.modern@Publish server name already exists",
  PUBLISH_DELIVERY_DELIVERY_SERVER_NAME_INVALID: "perc.ui.publish.modern@Invalid character in server name. Characters allowed are: a-z, 0-9, ., _ and -.",
  PUBLISH_DELIVERY_DELIVERY_SERVER_NAME_REQUIRED: "perc.ui.publish.modern@Name is a required field.",
  PUBLISH_DELIVERY_DELIVERY_SERVER_NAME_TOO_LONG: "perc.ui.publish.modern@Server name cannot have more than 50 characters.",
  PUBLISH_DELIVERY_FTPS_FOLDER_DRIVER_ONLY: "perc.ui.publish.modern@FTPS folder can be set only on an FTPS delivery server.",
  PUBLISH_DELIVERY_FTPS_FOLDER_TOO_LONG: "perc.ui.publish.modern@FTPS folder must be 255 characters or fewer",
  PUBLISH_DELIVERY_FTPS_HOST_DRIVER_ONLY: "perc.ui.publish.modern@FTPS host can be set only on an FTPS delivery server.",
  PUBLISH_DELIVERY_FTPS_HOST_REQUIRED: "perc.ui.publish.modern@FTPS host is required",
  PUBLISH_DELIVERY_FTPS_HOST_TOO_LONG: "perc.ui.publish.modern@FTPS host must be 255 characters or fewer",
  PUBLISH_DELIVERY_FTPS_PORT_DRIVER_ONLY: "perc.ui.publish.modern@FTPS port can be set only on an FTPS delivery server.",
  PUBLISH_DELIVERY_FTPS_PORT_REQUIRED: "perc.ui.publish.modern@FTPS port is required",
  PUBLISH_DELIVERY_FTPS_PORT_TOO_LONG: "perc.ui.publish.modern@FTPS port must be 255 characters or fewer",
  PUBLISH_DELIVERY_FTPS_USER_DRIVER_ONLY: "perc.ui.publish.modern@FTPS user id can be set only on an FTPS delivery server.",
  PUBLISH_DELIVERY_FTPS_USER_REQUIRED: "perc.ui.publish.modern@FTPS user id is required",
  PUBLISH_DELIVERY_FTPS_USER_TOO_LONG: "perc.ui.publish.modern@FTPS user id must be 255 characters or fewer",
  PUBLISH_DELIVERY_FTP_FOLDER_DRIVER_ONLY: "perc.ui.publish.modern@FTP folder can be set only on an FTP delivery server.",
  PUBLISH_DELIVERY_FTP_FOLDER_TOO_LONG: "perc.ui.publish.modern@FTP folder must be 255 characters or fewer",
  PUBLISH_DELIVERY_FTP_HOST_DRIVER_ONLY: "perc.ui.publish.modern@FTP host can be set only on an FTP delivery server.",
  PUBLISH_DELIVERY_FTP_HOST_REQUIRED: "perc.ui.publish.modern@FTP host is required",
  PUBLISH_DELIVERY_FTP_HOST_TOO_LONG: "perc.ui.publish.modern@FTP host must be 255 characters or fewer",
  PUBLISH_DELIVERY_FTP_PASSWORD_DRIVER_ONLY: "perc.ui.publish.modern@FTP password can be set only on an FTP delivery server.",
  PUBLISH_DELIVERY_FTP_PASSWORD_NEVER_SHOWN: "perc.ui.publish.modern@Stored password is never shown.",
  PUBLISH_DELIVERY_FTP_PASSWORD_REQUIRED: "perc.ui.publish.modern@FTP password is required",
  PUBLISH_DELIVERY_FTP_PASSWORD_TOO_LONG: "perc.ui.publish.modern@FTP password must be 255 characters or fewer",
  PUBLISH_DELIVERY_FTP_PORT_DRIVER_ONLY: "perc.ui.publish.modern@FTP port can be set only on an FTP delivery server.",
  PUBLISH_DELIVERY_FTP_PORT_REQUIRED: "perc.ui.publish.modern@FTP port is required",
  PUBLISH_DELIVERY_FTP_PORT_TOO_LONG: "perc.ui.publish.modern@FTP port must be 255 characters or fewer",
  PUBLISH_DELIVERY_FTP_USER_DRIVER_ONLY: "perc.ui.publish.modern@FTP user id can be set only on an FTP delivery server.",
  PUBLISH_DELIVERY_FTP_USER_REQUIRED: "perc.ui.publish.modern@FTP user id is required",
  PUBLISH_DELIVERY_FTP_USER_TOO_LONG: "perc.ui.publish.modern@FTP user id must be 255 characters or fewer",
  PUBLISH_DELIVERY_LOCAL_FOLDER_DRIVER_ONLY: "perc.ui.publish.modern@Local folder can be set only on a Local delivery server.",
  PUBLISH_DELIVERY_LOCAL_FOLDER_TOO_LONG: "perc.ui.publish.modern@Local folder must be 255 characters or fewer",
  PUBLISH_DELIVERY_MSSQL_OWNER_DRIVER_ONLY: "perc.ui.publish.modern@MSSQL owner can be set only on an MSSQL delivery server.",
  PUBLISH_DELIVERY_MSSQL_OWNER_REQUIRED: "perc.ui.publish.modern@MSSQL owner is required",
  PUBLISH_DELIVERY_MSSQL_OWNER_TOO_LONG: "perc.ui.publish.modern@MSSQL owner must be 255 characters or fewer",
  PUBLISH_DELIVERY_ORACLE_SCHEMA_DRIVER_ONLY: "perc.ui.publish.modern@Oracle schema can be set only on an Oracle delivery server.",
  PUBLISH_DELIVERY_ORACLE_SCHEMA_REQUIRED: "perc.ui.publish.modern@Oracle schema is required",
  PUBLISH_DELIVERY_ORACLE_SCHEMA_TOO_LONG: "perc.ui.publish.modern@Oracle schema must be 255 characters or fewer",
  PUBLISH_DELIVERY_ORACLE_SID_DRIVER_ONLY: "perc.ui.publish.modern@Oracle SID can be set only on an Oracle delivery server.",
  PUBLISH_DELIVERY_ORACLE_SID_REQUIRED: "perc.ui.publish.modern@Oracle SID is required",
  PUBLISH_DELIVERY_ORACLE_SID_TOO_LONG: "perc.ui.publish.modern@Oracle SID must be 255 characters or fewer",
  PUBLISH_DELIVERY_S3_ACCESS_KEY_DRIVER_ONLY: "perc.ui.publish.modern@S3 access key can be set only on an Amazon S3 delivery server.",
  PUBLISH_DELIVERY_S3_ACCESS_KEY_NEVER_SHOWN: "perc.ui.publish.modern@Stored access key is never shown.",
  PUBLISH_DELIVERY_S3_ACCESS_KEY_REQUIRED: "perc.ui.publish.modern@S3 access key is required",
  PUBLISH_DELIVERY_S3_ACCESS_KEY_TOO_LONG: "perc.ui.publish.modern@S3 access key must be 255 characters or fewer",
  PUBLISH_DELIVERY_S3_BUCKET_DRIVER_ONLY: "perc.ui.publish.modern@S3 bucket can be set only on an Amazon S3 delivery server.",
  PUBLISH_DELIVERY_S3_BUCKET_REQUIRED: "perc.ui.publish.modern@S3 bucket is required",
  PUBLISH_DELIVERY_S3_BUCKET_TOO_LONG: "perc.ui.publish.modern@S3 bucket must be 255 characters or fewer",
  PUBLISH_DELIVERY_S3_REGION_DRIVER_ONLY: "perc.ui.publish.modern@S3 region can be set only on an Amazon S3 delivery server.",
  PUBLISH_DELIVERY_S3_REGION_REQUIRED: "perc.ui.publish.modern@S3 region is required",
  PUBLISH_DELIVERY_S3_REGION_TOO_LONG: "perc.ui.publish.modern@S3 region must be 255 characters or fewer",
  PUBLISH_DELIVERY_S3_SECRET_KEY_DRIVER_ONLY: "perc.ui.publish.modern@S3 secret key can be set only on an Amazon S3 delivery server.",
  PUBLISH_DELIVERY_S3_SECRET_KEY_NEVER_SHOWN: "perc.ui.publish.modern@Stored secret key is never shown.",
  PUBLISH_DELIVERY_S3_SECRET_KEY_REQUIRED: "perc.ui.publish.modern@S3 secret key is required",
  PUBLISH_DELIVERY_S3_SECRET_KEY_TOO_LONG: "perc.ui.publish.modern@S3 secret key must be 255 characters or fewer",
  PUBLISH_DELIVERY_SFTP_FOLDER_DRIVER_ONLY: "perc.ui.publish.modern@SFTP folder can be set only on an SFTP delivery server.",
  PUBLISH_DELIVERY_SFTP_FOLDER_TOO_LONG: "perc.ui.publish.modern@SFTP folder must be 255 characters or fewer",
  PUBLISH_DELIVERY_SFTP_HOST_DRIVER_ONLY: "perc.ui.publish.modern@SFTP host can be set only on an SFTP delivery server.",
  PUBLISH_DELIVERY_SFTP_HOST_REQUIRED: "perc.ui.publish.modern@SFTP host is required",
  PUBLISH_DELIVERY_SFTP_HOST_TOO_LONG: "perc.ui.publish.modern@SFTP host must be 255 characters or fewer",
  PUBLISH_DELIVERY_SFTP_PASSPHRASE_DRIVER_ONLY: "perc.ui.publish.modern@SFTP passphrase can be set only on an SFTP delivery server.",
  PUBLISH_DELIVERY_SFTP_PASSPHRASE_NEVER_SHOWN: "perc.ui.publish.modern@Stored passphrase is never shown.",
  PUBLISH_DELIVERY_SFTP_PASSPHRASE_REQUIRED: "perc.ui.publish.modern@SFTP passphrase is required",
  PUBLISH_DELIVERY_SFTP_PASSPHRASE_TOO_LONG: "perc.ui.publish.modern@SFTP passphrase must be 255 characters or fewer",
  PUBLISH_DELIVERY_SFTP_PORT_DRIVER_ONLY: "perc.ui.publish.modern@SFTP port can be set only on an SFTP delivery server.",
  PUBLISH_DELIVERY_SFTP_PORT_REQUIRED: "perc.ui.publish.modern@SFTP port is required",
  PUBLISH_DELIVERY_SFTP_PORT_TOO_LONG: "perc.ui.publish.modern@SFTP port must be 255 characters or fewer",
  PUBLISH_DELIVERY_SFTP_PRIVATE_KEY_DRIVER_ONLY: "perc.ui.publish.modern@SFTP private key can be set only on an SFTP delivery server.",
  PUBLISH_DELIVERY_SFTP_PRIVATE_KEY_NEVER_SHOWN: "perc.ui.publish.modern@Stored private key is never shown.",
  PUBLISH_DELIVERY_SFTP_PRIVATE_KEY_REQUIRED: "perc.ui.publish.modern@SFTP private key is required",
  PUBLISH_DELIVERY_SFTP_PRIVATE_KEY_TOO_LONG: "perc.ui.publish.modern@SFTP private key must be 255 characters or fewer",
  PUBLISH_DELIVERY_SFTP_USERNAME_DRIVER_ONLY: "perc.ui.publish.modern@SFTP username can be set only on an SFTP delivery server.",
  PUBLISH_DELIVERY_SFTP_USERNAME_REQUIRED: "perc.ui.publish.modern@SFTP username is required",
  PUBLISH_DELIVERY_SFTP_USERNAME_TOO_LONG: "perc.ui.publish.modern@SFTP username must be 255 characters or fewer",
  // SPA top navigation (shell chrome)
  NAV_HOME: "perc.ui.navMenu.home@Home",
  NAV_DASHBOARD: "perc.ui.navMenu.dashboard@Dashboard",
  NAV_EDITOR: "perc.ui.navMenu.webmgt@Editor",
  NAV_ARCHITECTURE: "perc.ui.navMenu.architecture@Navigation",
  /** Navigation SPA top-nav tooltip (#3094 / #3217). */
  NAV_ARCHITECTURE_TITLE: "perc.ui.architecture.modern@Site navigation",
  /** Design SPA top-nav (#2808) — classic key already en-us "Design". */
  NAV_DESIGN: "perc.ui.navMenu.design@Design",
  NAV_DESIGN_TITLE:
    "perc.ui.design.modern@Template library and design tools",
  NAV_DEVELOPER: "perc.ui.dashboard.modern@Developer",
  NAV_PUBLISH: "perc.ui.navMenu.publish@Publish",
  /**
   * Consolidated top-nav Admin label (#2702 / #3201). TMX en-us is "Admin".
   * TopNav also normalizes the English {@code @Administration} fallback so
   * chrome never shows the old dual-entry word.
   */
  NAV_ADMIN: "perc.ui.navMenu.admin@Administration",
  /** @deprecated Prefer NAV_ADMIN for top chrome; retained for residual page titles. */
  NAV_ADMINISTRATION: "perc.ui.dashboard.modern@Administration",
  /** @deprecated Prefer NAV_ADMIN for top chrome; Admin tools remain at /admin deep link. */
  NAV_ADMIN_TOOLS: "perc.ui.dashboard.modern@Admin tools",
  NAV_WIDGET_BUILDER: "perc.ui.navMenu.admin@Widget Builder",
  NAV_EXPLORER: "perc.ui.dashboard.modern@Explorer",
  NAV_ARIA_MAIN: "perc.ui.dashboard.modern@Main",
  /** Page/title for dashboard gadgets (not top-nav; deep link /home/gadgets). */
  NAV_DASHBOARD_TITLE: "perc.ui.dashboard.modern@Dashboard gadgets on Home",
  NAV_DEVELOPER_TITLE: "perc.ui.dashboard.modern@CMS design tools (content types, templates, ...)",
  USER_SIGNED_IN_AS: "perc.ui.dashboard.modern@Signed in as",
  USER_DEFAULT_NAME: "perc.ui.dashboard.modern@user",
  USER_LOGOUT: "perc.ui.common.label@Log Out",
  USER_COMMUNITY: "perc.ui.dashboard.modern@Community",
  USER_COMMUNITY_NONE: "perc.ui.dashboard.modern@None",
  USER_COMMUNITY_SWITCH: "perc.ui.dashboard.modern@Switch",
  USER_COMMUNITY_SWITCH_ARIA: "perc.ui.dashboard.modern@Switch community",
  USER_COMMUNITY_LIST_ARIA: "perc.ui.dashboard.modern@Available communities",
  USER_COMMUNITY_SWITCH_ERROR:
    "perc.ui.dashboard.modern@Could not switch community.",
  USER_COMMUNITY_SWITCHING: "perc.ui.dashboard.modern@Switching community…",
  /** Profile hub menu entry (#2393) — prefer PROFILE_MSG in profile/messages.ts for new code */
  USER_MY_PROFILE: "perc.ui.profile.modern@My profile",
  // Dashboard / Gadgets chrome
  DASHBOARD_TITLE: "perc.ui.dashboard.title@Dashboard",
  DASHBOARD_EMBEDDED_TITLE: "perc.ui.dashboard.modern@Gadgets",
  DASHBOARD_ADD_GADGET: "perc.ui.dashboard.modern@Add Gadget",
  DASHBOARD_LOADING: "perc.ui.dashboard.modern@Loading gadgets",
  DASHBOARD_LAYOUT_WARNING_PREFIX:
    "perc.ui.dashboard.modern@Could not load saved gadget layout",
  DASHBOARD_LAYOUT_WARNING_TITLE: "perc.ui.dashboard.modern@Layout load warning",
  DASHBOARD_LEGACY_LINK: "perc.ui.dashboard.modern@Legacy dashboard",
  DASHBOARD_ADD_FAILED: "perc.ui.dashboard.modern@Could not add the gadget.",
  DASHBOARD_REMOVE_FAILED: "perc.ui.dashboard.modern@Could not remove the gadget.",
  DASHBOARD_SETTINGS_FAILED:
    "perc.ui.dashboard.modern@Could not save the gadget settings.",
  DASHBOARD_ACTION_DISMISS: "perc.ui.dashboard.modern@Dismiss",
  GADGET_REMOVE_TITLE: "perc.ui.dashboard.modern@Remove gadget",
  GADGET_MENU_TITLE: "perc.ui.dashboard.modern@Gadget menu",
  GADGET_SETTINGS_TITLE: "perc.ui.dashboard.modern@Edit Settings",
  GADGET_SETTINGS_SAVE: "perc.ui.dashboard.modern@Save settings",
  GADGET_SETTINGS_CANCEL: "perc.ui.dashboard.modern@Cancel",
  GADGET_SETTINGS_FIELD_TITLE: "perc.ui.dashboard.modern@Title",
  GADGET_SETTINGS_FIELD_SITE: "perc.ui.dashboard.modern@Site",
  GADGET_SETTINGS_FIELD_PATH: "perc.ui.dashboard.modern@Path",
  GADGET_SETTINGS_FIELD_WORKFLOW: "perc.ui.dashboard.modern@Workflow",
  GADGET_SETTINGS_FIELD_DAYS: "perc.ui.dashboard.modern@Days",
  GADGET_SETTINGS_FIELD_MAX_ITEMS: "perc.ui.dashboard.modern@Max items",
  GADGET_SETTINGS_FIELD_URL: "perc.ui.dashboard.modern@URL",
  // Add Gadget modal
  MODAL_ADD_GADGET_TITLE: "perc.ui.dashboard.modern@Add Gadget",
  MODAL_SEARCH_PLACEHOLDER: "perc.ui.dashboard.modern@Search gadgets...",
  MODAL_ADD_BUTTON: "perc.ui.dashboard.modern@Add",
  MODAL_ADDED_BUTTON: "perc.ui.dashboard.modern@Added",
  MODAL_NO_RESULTS: "perc.ui.dashboard.modern@No gadgets found",
  MODAL_DEFAULT_CATEGORY: "perc.ui.dashboard.modern@Other",
  // Widget: Widget Configuration
  WIDGET_CONFIG_HINT:
    "perc.ui.dashboard.modern@Choose which gadgets appear on Home for this session. You can also use Add Gadget on the dashboard toolbar.",
  WIDGET_CONFIG_APPLY: "perc.ui.dashboard.modern@Apply layout",
  WIDGET_CONFIG_EMPTY: "perc.ui.dashboard.modern@Select at least one gadget.",
  WIDGET_CONFIG_APPLIED:
    "perc.ui.dashboard.modern@Layout applied for this browser session. Refresh if tiles did not update.",
  // Widget: Welcome
  WELCOME_GREETING_MORNING: "perc.ui.dashboard.welcome@Good morning",
  WELCOME_GREETING_AFTERNOON: "perc.ui.dashboard.welcome@Good afternoon",
  WELCOME_GREETING_EVENING: "perc.ui.dashboard.welcome@Good evening",
  WELCOME_BLURB: "perc.ui.dashboard.welcome@Using Percussion CMS",
  WELCOME_LINK_SITEMANAGE: "perc.ui.dashboard.welcome@Site Management",
  WELCOME_LINK_WEBMGT: "perc.ui.dashboard.welcome@Web Management",
  WELCOME_LINK_ADMINCONSOLE: "perc.ui.dashboard.welcome@Admin Console",
  // Widget: Activity
  ACTIVITY_LOADING: "perc.ui.dashboard.activity@Loading activity",
  ACTIVITY_EMPTY: "perc.ui.dashboard.activity@No activity for path",
  ACTIVITY_PATH: "perc.ui.dashboard.activity@Path",
  ACTIVITY_SITE: "perc.ui.dashboard.activity@Site",
  ACTIVITY_PUBLISHED: "perc.ui.dashboard.activity@Published",
  ACTIVITY_PENDING: "perc.ui.dashboard.activity@Pending",
  ACTIVITY_NEW: "perc.ui.dashboard.activity@New",
  ACTIVITY_UPDATED: "perc.ui.dashboard.activity@Updated",
  ACTIVITY_ARCHIVED: "perc.ui.dashboard.activity@Archived",
  // Gadget catalog (Title Case, modern UI)
  GADGET_WELCOME: "perc.ui.gadgets.welcome@WELCOME",
  GADGET_PAGES_BY_STATUS: "perc.ui.gadgets.workflowStatus@PAGES BY STATUS",
  GADGET_PROCESS_MONITOR: "perc.ui.gadgets.processmonitor@Process Monitor",
  GADGET_COMMENTS: "perc.ui.gadgets.comments@COMMENTS",
  GADGET_COOKIE_CONSENT: "perc.ui.gadgets.cookieConsent@COOKIE CONSENT",
  GADGET_SITEWIDE_FRAMEWORK: "perc.ui.gadgets.sitewideFramework@Sitewide Framework",
  GADGET_MEMBERSHIP: "perc.ui.gadgets.membership@MEMBERSHIP",
  GADGET_SEO_AUDIT: "perc.ui.gadgets.seo@SEO AUDIT",
  GADGET_ASSETS_BY_STATUS: "perc.ui.asset.status.gadget@ASSETS BY STATUS",
  GADGET_BULK_UPLOAD: "perc.ui.gadget.bulkUpload@Bulk Upload",
  GADGET_GLOBAL_VARIABLES: "perc.ui.global.variables.gadget@Global Variables",
  GADGET_SITEIMPROVE: "perc.ui.site.improve.gadget@SITEIMPROVE",
  GADGET_TRAFFIC: "perc.ui.traffic.gadget@TRAFFIC",
  GADGET_ACTIVITY: "perc.ui.dashboard.modern@Activity",
  GADGET_WHATS_WORKING: "perc.ui.dashboard.modern@What's Working",
  GADGET_REPORTS: "perc.ui.dashboard.modern@Reports",
  GADGET_FORM_TRACKER: "perc.ui.dashboard.modern@Form Tracker",
  GADGET_EXTERNAL_CONTENT: "perc.ui.dashboard.modern@External Content",
  GADGET_GOOGLE_SETUP: "perc.ui.dashboard.modern@Google Setup",
  GADGET_BLOGS: "perc.ui.dashboard.modern@Blogs",
  GADGET_DASHBOARD_CONFIG: "perc.ui.dashboard.modern@Dashboard Configuration",
  // Gadget catalog descriptions
  GADGET_DESC_WELCOME:
    "perc.ui.dashboard.modern@Welcome message and dashboard introduction",
  GADGET_DESC_PAGES_BY_STATUS: "perc.ui.dashboard.modern@Pages grouped by workflow state",
  GADGET_DESC_ACTIVITY: "perc.ui.dashboard.modern@Content activity metrics by path and duration",
  GADGET_DESC_PROCESS_MONITOR: "perc.ui.dashboard.modern@System process and monitoring status",
  GADGET_DESC_WHATS_WORKING:
    "perc.ui.dashboard.modern@Effectiveness scores (requires Google Analytics)",
  GADGET_DESC_ASSETS_BY_STATUS:
    "perc.ui.dashboard.modern@Asset workflow status distribution",
  GADGET_DESC_BULK_UPLOAD: "perc.ui.dashboard.modern@Upload files into Assets/uploads",
  GADGET_DESC_REPORTS: "perc.ui.dashboard.modern@Quick CMS reports hub",
  GADGET_DESC_TRAFFIC: "perc.ui.dashboard.modern@Content traffic series",
  GADGET_DESC_BLOGS: "perc.ui.dashboard.modern@Blog listings and section create",
  GADGET_DESC_COMMENTS: "perc.ui.dashboard.modern@Pages with visitor comments",
  GADGET_DESC_FORM_TRACKER: "perc.ui.dashboard.modern@Form submission tracking",
  GADGET_DESC_COOKIE_CONSENT: "perc.ui.dashboard.modern@Cookie consent log totals",
  GADGET_DESC_SEO_AUDIT: "perc.ui.dashboard.modern@Non-SEO pages by severity",
  GADGET_DESC_GOOGLE_SETUP: "perc.ui.dashboard.modern@Google Analytics provider and site profiles",
  GADGET_DESC_MEMBERSHIP: "perc.ui.dashboard.modern@Site membership users (DTS)",
  GADGET_DESC_SITEIMPROVE: "perc.ui.dashboard.modern@Siteimprove token and publish config",
  GADGET_DESC_EXTERNAL_CONTENT: "perc.ui.dashboard.modern@Embed an external URL",
  GADGET_DESC_GLOBAL_VARIABLES: "perc.ui.dashboard.modern@System global variables metadata",
  GADGET_DESC_SITEWIDE_FRAMEWORK: "perc.ui.dashboard.modern@Theme / framework summaries",
GADGET_DESC_DASHBOARD_CONFIG:
    "perc.ui.dashboard.modern@Choose which gadgets appear this session",

  // ========================================================================
  // Phase 1 nested groups (added by i18n extraction plan, see
  // docs/ai-generated/tasks/webui-i18n-string-extraction/plan.md Phase 1).
  //
  // Existing flat constants above (HOME_TITLE, SECTION_*, NAV_*, USER_*,
  // PUBLISH_*, DASHBOARD_*, GADGET_*, MODAL_*, WIDGET_CONFIG_*, WELCOME_*,
  // ACTIVITY_*) are preserved for backward compatibility. New code in
  // Phase 3 PRs should consume the nested groups below, e.g.
  //   message(MSG.DASHBOARD.WIDGETS.ASSETS_STATUS.EMPTY)
  //   message(MSG.PUBLISH.SERVER.EDITOR.TYPE)
  //   message(MSG.WIDGETBUILDER.EDITOR.FIELD.LABEL)
  //
  // Re-keying: MSG.PUBLISH_SERVER_TYPE above is @deprecated. The new
  // canonical key is MSG.PUBLISH.SERVER.EDITOR.TYPE. ServerEditor.tsx
  // migrates in Phase 3 PR-B3.
  // ========================================================================

  DASHBOARD: {
    WIDGETS: {
      ACTIVITY: {
        LOAD_FAILED: "perc.ui.dashboard.activity@Failed to load content activity",
        LAST: "perc.ui.dashboard.activity@last",
        UNIT_DAYS: "perc.ui.dashboard.activity@days",
        UNIT_WEEKS: "perc.ui.dashboard.activity@weeks",
        UNIT_MONTHS: "perc.ui.dashboard.activity@months",
        UNIT_YEARS: "perc.ui.dashboard.activity@years",
      },
      ASSETS_STATUS: {
        LOADING: "perc.ui.dashboard.modern@Loading asset status",
        EMPTY:
          "perc.ui.dashboard.modern@No assets found for this path and workflow.",
        LOAD_FAILED: "perc.ui.dashboard.modern@Failed to load asset status",
        TOTAL: "perc.ui.dashboard.modern@Total",
      },
      BLOGS: {
        NO_TEMPLATES:
          "perc.ui.dashboard.modern@A blog needs two existing templates: one with a Blog List widget and one with a Blog Post widget. Create those in Design / Templates first (or copy base blog templates onto this site).",
        LOADING: "perc.ui.dashboard.modern@Loading blogs",
        LOAD_FAILED: "perc.ui.dashboard.modern@Failed to load blogs",
        NEW_BLOG: "perc.ui.dashboard.modern@New blog",
        CANCEL: "perc.ui.dashboard.modern@Cancel",
        EMPTY:
          "perc.ui.dashboard.modern@No blogs yet. Create a blog section to enable Home → Create → Blog Post.",
        CREATE_POST: "perc.ui.dashboard.modern@Create blog post",
        LOAD_SITES_FAILED: "perc.ui.dashboard.modern@Failed to load sites",
        LOAD_TEMPLATES_FAILED:
          "perc.ui.dashboard.modern@Failed to load blog templates",
        VALIDATION_REQUIRED:
          "perc.ui.dashboard.modern@Site, title, URL name, and eligible list/post templates are required.",
        CREATE_FAILED:
          "perc.ui.dashboard.modern@Could not create blog section",
        CREATE_TITLE: "perc.ui.dashboard.modern@Create blog section",
        FIELD_SITE: "perc.ui.dashboard.modern@Site",
        FIELD_URL: "perc.ui.dashboard.modern@URL name",
        CHECKING_TEMPLATES:
          "perc.ui.dashboard.modern@Checking templates for Blog List / Blog Post widgets",
        LIST_TEMPLATE: "perc.ui.dashboard.modern@Blog list template",
        POST_TEMPLATE: "perc.ui.dashboard.modern@Blog post template",
        LIST_TEMPLATE_HINT_PRE:
          "perc.ui.dashboard.modern@Template must contain widget",
        LIST_TEMPLATE_HINT_POST: "perc.ui.dashboard.modern@(Blog List)",
        POST_TEMPLATE_HINT_POST: "perc.ui.dashboard.modern@(Blog Post)",
        NO_LIST_TEMPLATES:
          "perc.ui.dashboard.modern@No eligible list templates",
        NO_POST_TEMPLATES:
          "perc.ui.dashboard.modern@No eligible post templates",
        NO_TEMPLATES_CLONE_PRE:
          "perc.ui.dashboard.modern@Server create will then clone them as",
        NO_TEMPLATES_CLONE_POST: "perc.ui.dashboard.modern@templates.",
        OPEN_DESIGN_BLOG_BASE:
          "perc.ui.dashboard.modern@Create blog base templates in Design",
        CREATING: "perc.ui.dashboard.modern@Creating blog",
        CREATE_SUBMIT: "perc.ui.dashboard.modern@Create blog",
      },
      BULK_UPLOAD: {
        TYPE_FILE: "perc.ui.dashboard.modern@Bulk upload asset type File",
        TYPE_IMAGE: "perc.ui.dashboard.modern@Bulk upload asset type Image",
        UPLOAD_FAILED: "perc.ui.dashboard.modern@Upload failed",
        INTRO:
          "perc.ui.dashboard.modern@Upload files into the Assets tree (classic bulk upload servlet).",
        FOLDER_LABEL: "perc.ui.dashboard.modern@Folder path",
        TYPE_LABEL: "perc.ui.dashboard.modern@Asset type",
        APPROVE_LABEL: "perc.ui.dashboard.modern@Approve on upload",
        UPLOADING: "perc.ui.dashboard.modern@Uploading",
        SUCCEEDED: "perc.ui.dashboard.modern@succeeded",
      },
      COMMENTS: {
        LOADING: "perc.ui.dashboard.modern@Loading comments",
        NO_SITES: "perc.ui.dashboard.modern@No sites available.",
        LOAD_FAILED:
          "perc.ui.dashboard.modern@Failed to load comments (delivery tier may be offline)",
        EMPTY_FOR_SITE_PRE:
          "perc.ui.dashboard.modern@No pages with comments for",
        SITE: "perc.ui.dashboard.modern@Site",
        UNNAMED_PAGE: "perc.ui.dashboard.modern@Page",
        COUNT_COMMENTS: "perc.ui.dashboard.modern@comments",
        COUNT_NEW: "perc.ui.dashboard.modern@new",
        COUNT_APPROVED: "perc.ui.dashboard.modern@approved",
      },
      COOKIE_CONSENT: {
        LOADING: "perc.ui.dashboard.modern@Loading cookie consent",
        LOAD_FAILED:
          "perc.ui.dashboard.modern@Failed to load cookie consent totals (delivery tier may be offline)",
        EMPTY:
          "perc.ui.dashboard.modern@No cookie consent log entries found.",
        TOTAL_ENTRIES: "perc.ui.dashboard.modern@Total entries",
      },
      EFFECTIVENESS: {
        LOADING: "perc.ui.dashboard.modern@Loading effectiveness",
        NO_ANALYTICS_TITLE:
          "perc.ui.dashboard.modern@Google Analytics is not configured",
        NO_ANALYTICS_BODY:
          "perc.ui.dashboard.modern@What's Working needs a Google Analytics provider and site profile. Use the Google Setup gadget, then refresh this widget.",
        EMPTY:
          "perc.ui.dashboard.modern@No effectiveness data for this path and duration.",
        LOAD_FAILED:
          "perc.ui.dashboard.modern@Failed to load effectiveness metrics",
        LAST: "perc.ui.dashboard.modern@last",
        DAYS: "perc.ui.dashboard.modern@days",
      },
      FORMS: {
        LOADING: "perc.ui.dashboard.modern@Loading forms",
        NO_SITES:
          "perc.ui.dashboard.modern@No sites available to load forms.",
        LOAD_FAILED: "perc.ui.dashboard.modern@Failed to load forms",
        EMPTY_FOR_SITE_PRE: "perc.ui.dashboard.modern@No forms for site",
        SITE: "perc.ui.dashboard.modern@Site",
        FORM_SINGULAR: "perc.ui.dashboard.modern@form",
        FORM_PLURAL: "perc.ui.dashboard.modern@forms",
        STATE: "perc.ui.dashboard.modern@State",
        TOTAL: "perc.ui.dashboard.modern@total",
        NEW: "perc.ui.dashboard.modern@new",
      },
      GLOBAL_VARIABLES: {
        LOAD_FAILED:
          "perc.ui.dashboard.modern@Failed to load global variables",
        LOADING: "perc.ui.dashboard.modern@Loading variables",
        EMPTY: "perc.ui.dashboard.modern@No variables available",
        TOTAL: "perc.ui.dashboard.modern@Total variables",
        MORE: "perc.ui.dashboard.modern@more variables",
      },
      GOOGLE_SETUP: {
        LOAD_FAILED:
          "perc.ui.dashboard.modern@Failed to load Google Analytics setup",
        LOADING: "perc.ui.dashboard.modern@Loading Google setup data",
        UID_REQUIRED:
          "perc.ui.dashboard.modern@Enter the service account email (user id).",
        KEY_REQUIRED:
          "perc.ui.dashboard.modern@Choose a Google service account JSON key file.",
        TEST_OK:
          "perc.ui.dashboard.modern@Connection OK. Credentials stored.",
        TEST_FAILED: "perc.ui.dashboard.modern@Test connection failed",
        MAPS_SAVED: "perc.ui.dashboard.modern@Site profile mappings saved.",
        MAPS_FAILED: "perc.ui.dashboard.modern@Failed to save site mappings",
        CLEARED: "perc.ui.dashboard.modern@Analytics configuration cleared.",
        CLEAR_FAILED:
          "perc.ui.dashboard.modern@Failed to clear analytics config",
        CONFIRM_CLEAR:
          "perc.ui.dashboard.modern@Remove stored Google Analytics credentials and site profile mappings?",
        CONFIGURED:
          "perc.ui.dashboard.modern@Analytics provider configured",
        NOT_CONFIGURED:
          "perc.ui.dashboard.modern@Analytics provider not configured",
        ACCOUNT: "perc.ui.dashboard.modern@Account",
        EXPLAINER:
          "perc.ui.dashboard.modern@The Traffic and Effectiveness gadgets use this Google Analytics setup. Upload a service account JSON key, then map each site to a GA profile/view.",
        CREDENTIALS: "perc.ui.dashboard.modern@Credentials",
        UID_LABEL: "perc.ui.dashboard.modern@Service account email",
        KEY_LABEL: "perc.ui.dashboard.modern@JSON key file",
        TEST_BUTTON: "perc.ui.dashboard.modern@Upload and test connection",
        WORKING: "perc.ui.dashboard.modern@Working",
        SITES_HEADING: "perc.ui.dashboard.modern@Site profiles",
        READY: "perc.ui.dashboard.modern@ready",
        NO_PROFILE_OPTION: "perc.ui.dashboard.modern@No profile",
        SAVE_MAPS: "perc.ui.dashboard.modern@Save site mappings",
        PROFILES_FAILED_HINT:
          "perc.ui.dashboard.modern@Load profiles failed. Re-upload key or check GA access.",
        READY_BADGE: "perc.ui.dashboard.modern@Ready",
        NO_SITES:
          "perc.ui.dashboard.modern@No sites found to check profile mappings.",
        CLEAR_BUTTON: "perc.ui.dashboard.modern@Clear analytics config",
        CLEARING: "perc.ui.dashboard.modern@Clearing analytics config",
      },
      MEMBERSHIP: {
        LOADING: "perc.ui.dashboard.modern@Loading membership",
        NO_SITES: "perc.ui.dashboard.modern@No sites available.",
        EMPTY: "perc.ui.dashboard.modern@No members for this site.",
        LOAD_FAILED:
          "perc.ui.dashboard.modern@Failed to load membership (delivery membership service may be offline)",
        SITE: "perc.ui.dashboard.modern@Site",
        MEMBER_SINGULAR: "perc.ui.dashboard.modern@member",
        MEMBER_PLURAL: "perc.ui.dashboard.modern@members",
      },
      PROCESS_MONITOR: {
        LOADING: "perc.ui.dashboard.modern@Loading process monitor",
        EMPTY: "perc.ui.dashboard.modern@No monitors available",
        LOAD_FAILED: "perc.ui.dashboard.modern@Failed to load process monitor",
      },
      REPORTS: {
        EMPTY: "perc.ui.dashboard.modern@No report data.",
        LOAD_FAILED: "perc.ui.dashboard.modern@Failed to load report snapshot",
        LOADING: "perc.ui.dashboard.modern@Loading reports",
        CARD_SEO: "perc.ui.dashboard.modern@SEO issue pages",
        CARD_FORMS: "perc.ui.dashboard.modern@Forms (site)",
        CARD_FORMS_NEW: "perc.ui.dashboard.modern@New form submissions",
        CARD_COMMENTS: "perc.ui.dashboard.modern@Pages with comments",
        CARD_ACTIVITY_FOLDERS: "perc.ui.dashboard.modern@Activity folders (30d)",
        CARD_ACTIVITY_NEW: "perc.ui.dashboard.modern@New items (activity)",
        SNAPSHOT_FOR: "perc.ui.dashboard.modern@Snapshot for",
        FOOTER:
          "perc.ui.dashboard.modern@Open SEO Audit, Form Tracker, Comments, or Activity gadgets for detail. Partial failures (e.g. DTS offline) show as zeros for that metric.",
      },
      SEO: {
        LOADING: "perc.ui.dashboard.modern@Loading SEO audit",
        LOAD_FAILED: "perc.ui.dashboard.modern@Failed to load non-SEO pages",
        EMPTY:
          "perc.ui.dashboard.modern@No non-SEO pages found for the default path and workflow.",
        COUNT_SINGULAR: "perc.ui.dashboard.modern@page",
        COUNT_PLURAL: "perc.ui.dashboard.modern@pages",
        WITH_ISSUES: "perc.ui.dashboard.modern@with SEO issues",
        SEVERITY: "perc.ui.dashboard.modern@Severity",
      },
      SITEIMPROVE: {
        LOADING: "perc.ui.dashboard.modern@Loading Siteimprove",
        TOKEN_LABEL: "perc.ui.dashboard.modern@Token on server",
        NOT_CONFIGURED: "perc.ui.dashboard.modern@Not configured",
        PRESENT: "perc.ui.dashboard.modern@Present",
        NONE: "perc.ui.dashboard.modern@None",
        LOAD_FAILED: "perc.ui.dashboard.modern@Failed to load Siteimprove status",
        SAVE_FAILED:
          "perc.ui.dashboard.modern@Failed to store Siteimprove token",
        VALIDATION_REQUIRED:
          "perc.ui.dashboard.modern@Site name and token are required.",
        SAVED: "perc.ui.dashboard.modern@Token saved (validated by server).",
        CONFIGURED: "perc.ui.dashboard.modern@Configured",
        PUBLISH_CONFIG_FOR: "perc.ui.dashboard.modern@Publish config for",
        STORE_CREDENTIALS: "perc.ui.dashboard.modern@Store credentials",
        SITE_NAME: "perc.ui.dashboard.modern@Site name",
        API_TOKEN: "perc.ui.dashboard.modern@API token",
        SAVE_TOKEN: "perc.ui.dashboard.modern@Validate and save token",
        SAVING: "perc.ui.dashboard.modern@Saving token",
      },
      SITEWIDE_FRAMEWORK: {
        EMPTY: "perc.ui.dashboard.modern@No themes found.",
        LOAD_FAILED: "perc.ui.dashboard.modern@Failed to load themes",
        LOADING: "perc.ui.dashboard.modern@Loading themes",
        INSTALLED_PRE: "perc.ui.dashboard.modern@Installed themes",
        INSTALLED_POST:
          "perc.ui.dashboard.modern@Open Design to edit CSS / regions.",
        OPEN_DESIGN: "perc.ui.dashboard.modern@Open Design",
      },
      TRAFFIC: {
        LOADING: "perc.ui.dashboard.modern@Loading traffic data",
        EMPTY:
          "perc.ui.dashboard.modern@No traffic data for this path and date range.",
        LEGEND_VISITS: "perc.ui.traffic.gadget@Visits",
        LOAD_FAILED: "perc.ui.dashboard.modern@Failed to load traffic data",
        GA_ERROR_HINT:
          "perc.ui.dashboard.modern@Visits require Google Analytics setup. Open the Google Setup gadget and map a profile for this site.",
        GA_EMPTY_HINT:
          "perc.ui.dashboard.modern@Google Analytics is not configured. Visit counts may be empty. Use Google Setup to connect a profile.",
        LEGEND_LIVE_PAGES: "perc.ui.dashboard.modern@Live pages",
        LEGEND_NEW_PAGES: "perc.ui.dashboard.modern@New pages",
      },
      IFRAME: {
        INVALID_URL:
          "perc.ui.dashboard.modern@Enter a valid http(s) URL (javascript: and data: are blocked).",
        URL_PLACEHOLDER: "perc.ui.dashboard.modern@https://…",
        LOAD: "perc.ui.dashboard.modern@Load",
        HINT: "perc.ui.dashboard.modern@Enter an https URL to embed. Saved for this browser session only (http/https only; no CMS embed API).",
      },
      UNAVAILABLE_GADGET: {
        HEADER: "perc.ui.dashboard.modern@Not available in React Home",
      },
      WORKFLOW: {
        LOADING: "perc.ui.dashboard.modern@Loading workflow status",
        EMPTY:
          "perc.ui.dashboard.modern@No pages found for this path and workflow.",
        LOAD_FAILED: "perc.ui.dashboard.modern@Failed to load pages by status",
        COUNT_SINGULAR: "perc.ui.dashboard.modern@page",
        COUNT_PLURAL: "perc.ui.dashboard.modern@pages",
      },
      CONFIG: {
        SESSION_EXPIRED: "perc.ui.dashboard.modern@Session expired",
        LOAD_FAILED:
          "perc.ui.dashboard.modern@Failed to load dashboard configuration",
        SAVE_NEEDS_USER:
          "perc.ui.dashboard.modern@User ID is required to save dashboard configuration",
      },
    },
  },

  PUBLISH: {
    SECTIONS: {
      LOGS: {
        SHOW: "perc.ui.publish.title@Show",
        FILTER_ALL: "perc.ui.publish.title@All",
        SITE_ID: "perc.ui.publish.sections.logs@Site id",
        /** Logs free-text search placeholder (#8823). */
        SEARCH_PLACEHOLDER:
          "perc.ui.publish.sections.logs@Site, server, job, status",
        /** Row checkbox aria-label; {0} is the job id (#8823). */
        SELECT_LOG_ARIA: "perc.ui.publish.sections.logs@select log {0}",
        SERVER_ID: "perc.ui.publish.sections.logs@Server id",
        DAYS: "perc.ui.publish.sections.logs@Days",
        STATUS: "perc.ui.publish.title@Status",
        SEARCH_LABEL: "perc.ui.publish.modern@Search",
        STATUS_FAILED: "perc.ui.publish.modern@Failed",
        STATUS_SUCCESS: "perc.ui.publish.modern@Success",
        /** Purge-dialog prompt; {0} is the selected log count (#8921). */
        PURGE_CONFIRM_PROMPT:
          "perc.ui.publish.sections.logs@Confirm purge of {0} log(s)?",
        /** Purge-dialog Confirm button (#8921); generic publish.modern TU. */
        PURGE_CONFIRM: "perc.ui.publish.modern@Confirm",
        /** Purge-dialog Cancel button (#8921); reuses the catalogued
         * publish.modern Cancel TU (alias pattern of
         * PUBLISH_CREATE_SITE_CANCEL / PUBLISH_DELIVERY_ACTION_CANCEL). */
        PURGE_CANCEL: "perc.ui.publish.modern@Cancel",
      },
      RUNTIME: {
        SITE: "perc.ui.publish.title@Site",
        SITE_PICKER_ARIA: "perc.ui.publish.sections.runtime@Runtime site",
        PUBLISH_SERVER: "perc.ui.publish.sections.runtime@Publish server",
        SERVER_PICKER_ARIA:
          "perc.ui.publish.sections.runtime@Runtime publish server",
        REFRESH: "perc.ui.publish.sections.runtime@Refresh",
        EDITIONS_EMPTY:
          "perc.ui.publish.sections.runtime@No editions for this site",
        IDLE: "perc.ui.publish.sections.runtime@Idle",
        START: "perc.ui.publish.sections.runtime@Start",
        JOB_RUNNING: "perc.ui.publish.sections.runtime@Job {0}",
        OPEN_JOB: "perc.ui.publish.sections.runtime@Open job",
        DEMAND_HEADING: "perc.ui.publish.sections.runtime@Demand publish",
        DEMAND_HELP:
          "perc.ui.publish.sections.runtime@Selected edition: {0}. Enter content ids (comma-separated). Folder parent is resolved on the server when possible.",
        DEMAND_NONE: "perc.ui.publish.sections.runtime@none",
        CONTENT_IDS: "perc.ui.publish.sections.runtime@Content ids",
        CONTENT_IDS_PLACEHOLDER:
          "perc.ui.publish.sections.runtime@e.g. 101, 102",
        QUEUE_DEMAND: "perc.ui.publish.sections.runtime@Queue demand",
        DEMAND_NEED_IDS:
          "perc.ui.publish.sections.runtime@Select an edition and enter at least one content id",
        ADVANCED_CLEANUP_HEADING:
          "perc.ui.publish.sections.runtime@Advanced cleanup",
        CLEAR_SITE: "perc.ui.publish.sections.runtime@Clear site record",
        CONFIRM_CLEAR:
          "perc.ui.publish.sections.runtime@Clear published site record for this site? This cannot be undone.",
        PURGE_JOB_LOG: "perc.ui.publish.sections.runtime@Purge job log by id",
        NEED_JOB_ID: "perc.ui.publish.sections.runtime@Enter a job id to purge",
        CONFIRM_PURGE: "perc.ui.publish.sections.runtime@Purge log for job {0}?",
        PURGE_LOG: "perc.ui.publish.sections.runtime@Purge log",
        LAST_RESULT: "perc.ui.publish.sections.runtime@Last result: {0}",
        LAST_JOB: "perc.ui.publish.sections.runtime@job {0}",
        LAST_REQUEST: "perc.ui.publish.sections.runtime@request {0}",
        LAST_DELIVERED: "perc.ui.publish.sections.runtime@delivered {0}",
      },
      DESIGN: {
        SITE_PICKER_ARIA: "perc.ui.publish.sections.design@Design site",
        EDITIONS_EMPTY:
          "perc.ui.publish.sections.design@No editions for this site",
        CONTENT_LISTS_EMPTY: "perc.ui.publish.sections.design@No content lists",
      },
      SITE: {
        SELECT_ALL_ARIA: "perc.ui.publish.sections.site@Select all related items",
        ITEM_HEADING: "perc.ui.publish.sections.site@Item",
        ID_HEADING: "perc.ui.publish.sections.site@Id",
        /** Args: {0}=related content id */
        APPROVE_RELATED_ARIA:
          "perc.ui.publish.sections.site@Approve related {0}",
        QUEUE_STATUS_FILTER_ARIA:
          "perc.ui.publish.sections.site@Filter queue by approval status",
        QUEUE_STATUS_FILTER_ALL:
          "perc.ui.publish.sections.site@All items",
        QUEUE_STATUS_FILTER_APPROVED:
          "perc.ui.publish.sections.site@Approved only",
        QUEUE_STATUS_FILTER_PENDING:
          "perc.ui.publish.sections.site@Pending only",
        QUEUE_STATUS_COLUMN: "perc.ui.publish.sections.site@Status",
        QUEUE_STATUS_PENDING: "perc.ui.publish.sections.site@Pending",
        QUEUE_EMPTY_STATUS_FILTER:
          "perc.ui.publish.sections.site@No queued items match this filter. Show all items to see the full queue.",
        QUEUE_PRESET_FILTER_ARIA:
          "perc.ui.publish.sections.site@Filter queue by preset: my items, failed, or scheduled",
        QUEUE_PRESET_FILTER_ALL:
          "perc.ui.publish.sections.site@All presets",
        QUEUE_PRESET_FILTER_MINE:
          "perc.ui.publish.sections.site@My items",
        QUEUE_PRESET_FILTER_FAILED:
          "perc.ui.publish.sections.site@Failed only",
        QUEUE_PRESET_FILTER_SCHEDULED:
          "perc.ui.publish.sections.site@Scheduled only",
        QUEUE_PRESET_REMEMBERED_TITLE:
          "perc.ui.publish.sections.site@Your preset choice is remembered on this browser",
        QUEUE_PRESET_COUNT:
          "perc.ui.publish.sections.site@Showing {0} of {1} queued items",
        QUEUE_PRESET_MINE_UNKNOWN:
          "perc.ui.publish.sections.site@Your sign-in name is unavailable, so My items is empty. Choose another preset to see the queue.",
      },
    },
    DESIGN: {
      EDITIONS: {
        COMMENT: "perc.ui.publish.design.editions@Comment",
        ASSOCIATED_LISTS:
          "perc.ui.publish.design.editions@Associated content lists",
        ASSOCIATED_LISTS_NONE: "perc.ui.publish.design.editions@None",
        ASSOCIATE_LIST_ARIA:
          "perc.ui.publish.design.editions@Content list to associate",
        SELECT_LIST: "perc.ui.publish.design.editions@Select content list",
        SELECT_CONTEXT: "perc.ui.publish.design.editions@Select delivery context",
        DELIVERY_CONTEXT_ARIA:
          "perc.ui.publish.design.editions@Delivery context",
        ASSOCIATE: "perc.ui.publish.design.editions@Associate",
        NEED_LIST_AND_CONTEXT:
          "perc.ui.publish.design.editions@Select content list and delivery context",
        ASSOCIATE_FAILED:
          "perc.ui.publish.design.editions@Could not associate the content list",
        ASSOCIATE_CONFLICT:
          "perc.ui.publish.design.editions@Content list is already associated with this edition",
        REMOVE: "perc.ui.publish.design.editions@Remove",
        CONFIRM_REMOVE_LIST:
          "perc.ui.publish.design.editions@Remove this content list from the edition? The content list itself is not deleted.",
        REMOVE_FAILED:
          "perc.ui.publish.design.editions@Could not remove the content list from the edition",
        MOVE_UP: "perc.ui.publish.design.editions@Move up",
        MOVE_DOWN: "perc.ui.publish.design.editions@Move down",
        EDITION_MOVE_UP: "perc.ui.publish.design.editions@Move edition up",
        EDITION_MOVE_DOWN: "perc.ui.publish.design.editions@Move edition down",
        CONFIRM_EDITION_MOVE_UP:
          "perc.ui.publish.design.editions@Move this edition up? Its priority rises by one.",
        CONFIRM_EDITION_MOVE_DOWN:
          "perc.ui.publish.design.editions@Move this edition down? Its priority drops by one.",
        EDITION_REORDER_FAILED:
          "perc.ui.publish.design.editions@Could not reorder the edition",
        CONFIRM_MOVE_UP:
          "perc.ui.publish.design.editions@Move this content list up in the edition?",
        CONFIRM_MOVE_DOWN:
          "perc.ui.publish.design.editions@Move this content list down in the edition?",
        REORDER_FAILED:
          "perc.ui.publish.design.editions@Could not change the content list order",
        COPY_TO_SITE_HEADING: "perc.ui.publish.design.editions@Copy to site",
        TARGET_SITE: "perc.ui.publish.design.editions@Target site",
        SEARCH_EDITIONS: "perc.ui.publish.design.editions@Search editions",
        SCHEDULE_FILTER_ARIA:
          "perc.ui.publish.design.editions@Filter editions by schedule",
        SCHEDULE_FILTER_ALL:
          "perc.ui.publish.design.editions@All editions",
        SCHEDULE_FILTER_SCHEDULED:
          "perc.ui.publish.design.editions@Scheduled",
        SCHEDULE_FILTER_UNSCHEDULED:
          "perc.ui.publish.design.editions@Unscheduled",
        EMPTY_SEARCH_FILTER:
          "perc.ui.publish.design.editions@No editions match this search or filter. Clear the search or filter to see the full list.",
        EDITION_TYPE: "perc.ui.publish.design.editions@Edition type",
        EDITION_TYPE_NORMAL: "perc.ui.publish.design.editions@Normal",
        EDITION_TYPE_AUTOMATIC: "perc.ui.publish.design.editions@Automatic",
        PUBLISH_SERVER: "perc.ui.publish.design.editions@Publish server",
        PUBLISH_SERVER_NONE:
          "perc.ui.publish.design.editions@Site default server",
        PUBLISH_SERVER_ARIA:
          "perc.ui.publish.design.editions@Edition publish server",
        ASSEMBLY_CONTEXT: "perc.ui.publish.design.editions@Assembly context",
        SELECT_ASSEMBLY_CONTEXT:
          "perc.ui.publish.design.editions@Select assembly context (optional)",
        PRE_TASKS: "perc.ui.publish.design.editions@Pre-edition tasks",
        POST_TASKS: "perc.ui.publish.design.editions@Post-edition tasks",
        TASKS_NONE: "perc.ui.publish.design.editions@None",
        TASK_PHASE: "perc.ui.publish.design.editions@Phase",
        TASK_PHASE_PRE: "perc.ui.publish.design.editions@Before edition",
        TASK_PHASE_POST: "perc.ui.publish.design.editions@After edition",
        TASK_EXTENSION: "perc.ui.publish.design.editions@Extension",
        TASK_EXTENSION_PLACEHOLDER:
          "perc.ui.publish.design.editions@Extension name",
        TASK_CONTINUE_ON_FAILURE:
          "perc.ui.publish.design.editions@Continue on failure",
        TASK_PARAMS: "perc.ui.publish.design.editions@Parameters",
        TASK_PARAM_NAME: "perc.ui.publish.design.editions@Parameter name",
        TASK_PARAM_VALUE: "perc.ui.publish.design.editions@Parameter value",
        ADD_TASK: "perc.ui.publish.design.editions@Add task",
        SAVE_TASK: "perc.ui.publish.design.editions@Save task",
        EDIT_TASK: "perc.ui.publish.design.editions@Edit task",
        ADD_PARAM: "perc.ui.publish.design.editions@Add parameter",
        REMOVE_PARAM: "perc.ui.publish.design.editions@Remove parameter",
        CONFIRM_REMOVE_TASK:
          "perc.ui.publish.design.editions@Remove this edition task? The edition itself is not deleted.",
        TASK_EXTENSION_REQUIRED:
          "perc.ui.publish.design.editions@Extension name is required",
        TASK_FAILED: "perc.ui.publish.design.editions@Could not save the edition task",
        /** #8950 JSX externalization (single-line text nodes). */
        NAME: "perc.ui.publish.modern@Name",
        PRIORITY_LABEL: "perc.ui.publish.design.editions@Priority (1–5)",
        NEW_NAME_OPTIONAL: "perc.ui.publish.design.editions@New name (optional)",
        COMMENT_HEADING: "perc.ui.publish.design.editions@Edition comment",
        SCHEDULE_HEADING: "perc.ui.publish.design.editions@Edition schedule",
        PRIORITY_HEADING: "perc.ui.publish.design.editions@Edition priority",
        EXPIRY_UNTIL: "perc.ui.editor@Expiry (until)",
        /** #9097 JSX externalization (multi-line/expression text). */
        PRIORITY: "perc.ui.publish.design.editions@Priority",
        SAVE_COMMENT: "perc.ui.publish.design.editions@Save comment",
        SAVE_SCHEDULE: "perc.ui.publish.design.editions@Save schedule",
        SAVE_PRIORITY: "perc.ui.publish.design.editions@Save priority",
        EDIT_EDITION: "perc.ui.publish.design.editions@Edit edition",
        CREATE_EDITION: "perc.ui.publish.design.editions@Create edition",
        COPY_EDITION: "perc.ui.publish.design.editions@Copy edition",
        EMBARGO: "perc.ui.editor@Embargo (publish from)",
        CLEAR: "perc.ui.editor@Clear",
        CANCEL: "perc.ui.publish.modern@Cancel",
        DELETE: "perc.ui.publish.modern@Delete",
      },
      CONTENT_LISTS: {
        DESCRIPTION: "perc.ui.publish.design.contentLists@Description",
        TYPE: "perc.ui.publish.design.contentLists@Type",
        TYPE_MODERN: "perc.ui.publish.design.contentLists@Modern",
        TYPE_LEGACY: "perc.ui.publish.design.contentLists@Legacy",
        GENERATOR: "perc.ui.publish.design.contentLists@Generator",
        EXPANDER: "perc.ui.publish.design.contentLists@Expander",
        PROCESSING_TYPE: "perc.ui.publish.design.contentLists@Processing type",
        PROCESSING_TYPE_NORMAL: "perc.ui.publish.design.contentLists@Normal",
        PROCESSING_TYPE_INCREMENTAL:
          "perc.ui.publish.design.contentLists@Incremental",
        EDITION_TYPE: "perc.ui.publish.design.contentLists@Edition type",
        EDITION_TYPE_PUBLISH: "perc.ui.publish.design.contentLists@Publish",
        EDITION_TYPE_UNPUBLISH:
          "perc.ui.publish.design.contentLists@Unpublish Then Publish",
        GENERATOR_PARAMS:
          "perc.ui.publish.design.contentLists@Generator parameters",
        EXPANDER_PARAMS:
          "perc.ui.publish.design.contentLists@Expander parameters",
        PARAM_NAME: "perc.ui.publish.design.contentLists@Parameter name",
        PARAM_VALUE: "perc.ui.publish.design.contentLists@Parameter value",
        ADD_PARAM: "perc.ui.publish.design.contentLists@Add parameter",
        REMOVE_PARAM: "perc.ui.publish.design.contentLists@Remove parameter",
        /** #8950 JSX externalization (single-line text nodes). */
        NAME: "perc.ui.publish.modern@Name",
        NEW_NAME: "perc.ui.developer@New name",
        LEGACY_URL_RESOURCE: "perc.ui.publish.design.contentLists@Legacy URL / resource",
        ITEM_FILTER: "perc.ui.publish.design.contentLists@Item filter",
        CONTENT_LIST_DESCRIPTION:
          "perc.ui.publish.design.contentLists@Content list description",
        CONTENT_LIST_GENERATOR:
          "perc.ui.publish.design.contentLists@Content list generator",
        LEGACY_CONTENT_LIST_URL:
          "perc.ui.publish.design.contentLists@Legacy content list URL",
        LEGACY_URL: "perc.ui.publish.design.contentLists@Legacy URL",
        COPY_CONTENT_LIST: "perc.ui.publish.design.contentLists@Copy content list",
        /** #9097 JSX externalization (multi-line/expression text). */
        SAVE_GENERATOR: "perc.ui.publish.design.contentLists@Save generator",
        SAVE_LEGACY_URL: "perc.ui.publish.design.contentLists@Save legacy URL",
        SAVED_ITEM_FILTER: "perc.ui.publish.design.contentLists@Saved item filter",
        TYPE_IMMUTABLE:
          "perc.ui.publish.design.contentLists@Content list type cannot be changed",
        EDIT_CONTENT_LIST: "perc.ui.publish.design.contentLists@Edit content list",
        CREATE_CONTENT_LIST:
          "perc.ui.publish.design.contentLists@Create content list",
        SAVE_DESCRIPTION: "perc.ui.developer@Save description",
        SOURCE: "perc.ui.developer@Source",
        CANCEL: "perc.ui.publish.modern@Cancel",
        DELETE: "perc.ui.publish.modern@Delete",
      },
      CONTEXTS: {
        DESCRIPTION: "perc.ui.publish.design.contexts@Description",
        SCHEME_DESCRIPTION:
          "perc.ui.publish.design.contexts@Scheme Description",
        SCHEME_CONTENT_TYPE: "perc.ui.publish.design.contexts@Content type id",
        SCHEME_TEMPLATE: "perc.ui.publish.design.contexts@Template id",
        PARAM_NAME_PLACEHOLDER: "perc.ui.publish.design.contexts@Parameter Name",
        PARAM_TYPE_STRING: "perc.ui.publish.title@Type",
        PARAM_TYPE_BACKEND_COLUMN:
          "perc.ui.publish.design.contexts@BackendColumn",
        PARAM_VALUE_PLACEHOLDER:
          "perc.ui.publish.design.contexts@Parameter Value",
        LIST_ARIA: "perc.ui.publish.design.contexts@Publishing context",
        CONTEXT_LABEL: "perc.ui.publish.design.contexts@Context",
        /** Scheme parameter editor inputs (#8823). */
        PARAM_NAME_INPUT_PLACEHOLDER:
          "perc.ui.publish.design.contexts@name",
        PARAM_VALUE_INPUT_PLACEHOLDER:
          "perc.ui.publish.design.contexts@value",
        EMPTY: "perc.ui.publish.design.contexts@No publishing contexts",
        SCHEMES_HEADING: "perc.ui.publish.design.contexts@Location schemes",
        SCHEMES_EMPTY:
          "perc.ui.publish.design.contexts@No schemes for this context",
        /** #8950 JSX externalization (single-line text nodes). Generic
         * one-word labels reuse already-catalogued publish/developer TUs. */
        NAME: "perc.ui.publish.modern@Name",
        GENERATOR: "perc.ui.publish.design.contentLists@Generator",
        NEW_NAME: "perc.ui.developer@New name",
        TYPE: "perc.ui.publish.title@Type",
        VALUE: "perc.ui.developer@Value",
        SEQUENCE: "perc.ui.developer@Sequence",
        STRING_TYPE: "perc.ui.developer@String",
        CONTEXT_DESCRIPTION: "perc.ui.publish.design.contexts@Context description",
        RENAME_CONTEXT: "perc.ui.publish.design.contexts@Rename context",
        COPY_CONTEXT: "perc.ui.publish.design.contexts@Copy context",
        PARAMS_LEGACY: "perc.ui.publish.design.contexts@Parameters (legacy schemes)",
        RENAME_LOCATION_SCHEME:
          "perc.ui.publish.design.contexts@Rename location scheme",
        LOCATION_SCHEME_GENERATOR:
          "perc.ui.publish.design.contexts@Location scheme generator",
        LOCATION_SCHEME_DESCRIPTION:
          "perc.ui.publish.design.contexts@Location scheme description",
        LOCATION_SCHEME_CONTENT_TYPE:
          "perc.ui.publish.design.contexts@Location scheme content type",
        LOCATION_SCHEME_TEMPLATE:
          "perc.ui.publish.design.contexts@Location scheme template",
        ADD_LOCATION_SCHEME_PARAMETER:
          "perc.ui.publish.design.contexts@Add location scheme parameter",
        CHANGE_LOCATION_SCHEME_PARAMETER_VALUE:
          "perc.ui.publish.design.contexts@Change location scheme parameter value",
        CHANGE_LOCATION_SCHEME_PARAMETER_TYPE:
          "perc.ui.publish.design.contexts@Change location scheme parameter type",
        CHANGE_LOCATION_SCHEME_PARAMETER_SEQUENCE:
          "perc.ui.publish.design.contexts@Change location scheme parameter sequence",
        RENAME_LOCATION_SCHEME_PARAMETER:
          "perc.ui.publish.design.contexts@Rename location scheme parameter",
        REMOVE_LOCATION_SCHEME_PARAMETER:
          "perc.ui.publish.design.contexts@Remove location scheme parameter",
        COPY_LOCATION_SCHEME: "perc.ui.publish.design.contexts@Copy location scheme",
        /** #9097 JSX externalization (multi-line/expression text). */
        EDIT_CONTEXT: "perc.ui.publish.design.contexts@Edit context",
        ADD_CONTEXT: "perc.ui.publish.design.contexts@Add context",
        EDIT_LOCATION_SCHEME:
          "perc.ui.publish.design.contexts@Edit location scheme",
        ADD_LOCATION_SCHEME: "perc.ui.publish.design.contexts@Add location scheme",
        SCHEMES_STAY_CONTEXT:
          "perc.ui.publish.design.contexts@Location schemes stay on this context.",
        SCHEMES_STAY_SOURCE:
          "perc.ui.publish.design.contexts@Location schemes stay on the source context.",
        NOTE_STAY_RENAME:
          "perc.ui.publish.design.contexts@Generator, description, content type, template, and parameters stay on this scheme.",
        NOTE_STAY_GENERATOR:
          "perc.ui.publish.design.contexts@Name, description, content type, template, and parameters stay on this scheme.",
        NOTE_STAY_DESCRIPTION:
          "perc.ui.publish.design.contexts@Name, generator, content type, template, and parameters stay on this scheme.",
        NOTE_STAY_CONTENT_TYPE:
          "perc.ui.publish.design.contexts@Name, generator, description, template, and parameters stay on this scheme.",
        NOTE_STAY_TEMPLATE:
          "perc.ui.publish.design.contexts@Name, generator, description, content type, and parameters stay on this scheme.",
        NOTE_STAY_ADD_PARAMETER:
          "perc.ui.publish.design.contexts@Name, generator, description, content type, and template stay on this scheme.",
        NOTE_STAY_PARAMETER_VALUE:
          "perc.ui.publish.design.contexts@Name, generator, description, content type, and template stay on this scheme. This parameter name, type, and sequence stay. Other parameters stay.",
        NOTE_STAY_PARAMETER_TYPE:
          "perc.ui.publish.design.contexts@Name, generator, description, content type, and template stay on this scheme. This parameter name, value, and sequence stay. Other parameters stay.",
        NOTE_STAY_PARAMETER_SEQUENCE:
          "perc.ui.publish.design.contexts@Name, generator, description, content type, and template stay on this scheme. This parameter name, type, and value stay. Other parameters stay, including their sequences.",
        NOTE_STAY_PARAMETER_NAME:
          "perc.ui.publish.design.contexts@Name, generator, description, content type, and template stay on this scheme. This parameter type, value, and sequence stay. Other parameters stay.",
        NOTE_REMOVE_PARAMETER:
          "perc.ui.publish.design.contexts@Name, generator, description, content type, and template stay on this scheme. Other parameters stay. Removing the last parameter does not delete the scheme.",
        HIDE_SITE_ROOT_BROWSER:
          "perc.ui.publish.design.contexts@Hide site root / path browser",
        SHOW_SITE_ROOT_BROWSER:
          "perc.ui.publish.design.contexts@Show site root / path browser",
        ADD_PARAM: "perc.ui.publish.design.contexts@Add param",
        RENAME_SCHEME: "perc.ui.publish.design.contexts@Rename scheme",
        SAVE_GENERATOR: "perc.ui.publish.design.contentLists@Save generator",
        SAVE_TYPE: "perc.ui.publish.design.contexts@Save type",
        COPY_SCHEME: "perc.ui.publish.design.contexts@Copy scheme",
        DELETE_CONTEXT: "perc.ui.publish.design.contexts@Delete context",
        ADD_SCHEME: "perc.ui.publish.design.contexts@Add scheme",
        SAVE_DESCRIPTION: "perc.ui.developer@Save description",
        SAVE_CONTENT_TYPE: "perc.ui.developer@Save content type",
        SAVE_TEMPLATE: "perc.ui.developer@Save template",
        SAVE_VALUE: "perc.ui.developer@Save value",
        SAVE_SEQUENCE: "perc.ui.developer@Save sequence",
        SAVE_NAME: "perc.ui.publish.modern@Save name",
        CONTENT_TYPE: "perc.ui.developer@Content type",
        TEMPLATE: "perc.ui.developer@Template",
        SOURCE: "perc.ui.developer@Source",
        RENAME: "perc.ui.publish.modern@Rename",
        COPY: "perc.ui.publish.modern@Copy",
        REMOVE: "perc.ui.publish.design.editions@Remove",
        ADD_PARAMETER: "perc.ui.publish.design.editions@Add parameter",
        REMOVE_PARAMETER: "perc.ui.publish.design.editions@Remove parameter",
        CANCEL: "perc.ui.publish.modern@Cancel",
        DELETE: "perc.ui.publish.modern@Delete",
      },
      DELIVERY_TYPES: {
        DESCRIPTION: "perc.ui.publish.design.deliveryTypes@Description",
        EMPTY: "perc.ui.publish.design.deliveryTypes@No delivery types",
        /** #8950 JSX externalization (single-line text nodes). */
        NAME: "perc.ui.publish.modern@Name",
        BEAN_NAME: "perc.ui.publish.design.deliveryTypes@Bean name",
        UNPUBLISH_ASSEMBLY_HEADING:
          "perc.ui.publish.design.deliveryTypes@Delivery type unpublish assembly",
        /** #9097 JSX externalization (multi-line/expression text). */
        UNPUBLISHING_REQUIRES_ASSEMBLY:
          "perc.ui.publish.design.deliveryTypes@Unpublishing requires assembly",
        SAVE_ASSEMBLY:
          "perc.ui.publish.design.deliveryTypes@Save unpublish assembly",
        SAVE_BEAN_NAME:
          "perc.ui.publish.design.deliveryTypes@Save bean name",
        RENAME_DELIVERY_TYPE:
          "perc.ui.publish.design.deliveryTypes@Rename delivery type",
        COPY_DELIVERY_TYPE:
          "perc.ui.publish.design.deliveryTypes@Copy delivery type",
        BEAN_NAME_HEADING:
          "perc.ui.publish.design.deliveryTypes@Delivery type bean name",
        DESCRIPTION_HEADING:
          "perc.ui.publish.design.deliveryTypes@Delivery type description",
        UNPUBLISH_ASSEMBLY:
          "perc.ui.publish.design.deliveryTypes@Unpublish assembly",
        EDIT_DELIVERY_TYPE:
          "perc.ui.publish.design.deliveryTypes@Edit delivery type",
        ADD_DELIVERY_TYPE:
          "perc.ui.publish.design.deliveryTypes@Add delivery type",
        SAVE_DESCRIPTION: "perc.ui.developer@Save description",
        SAVE_NAME: "perc.ui.publish.modern@Save name",
        NEW_NAME: "perc.ui.developer@New name",
        SOURCE: "perc.ui.developer@Source",
        ADD: "perc.ui.dashboard.modern@Add",
        REFRESH: "perc.ui.publish.sections.runtime@Refresh",
        RENAME: "perc.ui.publish.modern@Rename",
        COPY: "perc.ui.publish.modern@Copy",
        DELETE: "perc.ui.publish.modern@Delete",
        CANCEL: "perc.ui.publish.modern@Cancel",
      },
      SITE: {
        PICKER_ARIA: "perc.ui.publish.design.site@Design site",
        PROPERTY_CONTEXT_ARIA: "perc.ui.publish.design.site@Property context",
        CONTEXT_LABEL: "perc.ui.publish.design.site@Context",
        CONTEXT_VARIABLES_HEADING:
          "perc.ui.publish.design.site@Context variables",
        PROPERTY_NAME: "perc.ui.publish.design.site@Property Name",
        PROPERTY_VALUE: "perc.ui.publish.design.site@Property Value",
        /** #8950 JSX externalization (single-line text nodes). */
        NAME: "perc.ui.publish.modern@Name",
        VALUE: "perc.ui.developer@Value",
        NEW_NAME: "perc.ui.developer@New name",
        NO_PROPERTIES: "perc.ui.publish.design.site@No properties for this site/context.",
        DELETE_CONTEXT_VARIABLE:
          "perc.ui.publish.design.site@Delete context variable",
        RENAME_CONTEXT_VARIABLE:
          "perc.ui.publish.design.site@Rename context variable",
        CLEAR_CONTEXT_VARIABLE_VALUE:
          "perc.ui.publish.design.site@Clear context variable value",
        CHANGE_CONTEXT_VARIABLE_VALUE:
          "perc.ui.publish.design.site@Change context variable value",
        /** #9097 JSX externalization (multi-line/expression text). */
        CLEAR_VALUE: "perc.ui.publish.design.site@Clear value",
        DELETE_VARIABLE: "perc.ui.publish.design.site@Delete variable",
        SAVE_PROPERTY: "perc.ui.publish.design.site@Save property",
        CURRENT: "perc.ui.publish.design.site@Current",
        NOTE_DELETE_NAME:
          "perc.ui.publish.design.site@Confirm removes only this name after the server accepts. Other variables stay.",
        NOTE_VALUE_STAYS:
          "perc.ui.publish.design.site@The value stays. Other variables stay.",
        NOTE_NAME_STAYS:
          "perc.ui.publish.design.site@The name stays. Other variables stay.",
        NOTE_CLEAR_VALUE:
          "perc.ui.publish.design.site@Confirm clears only this value. The name stays. Other variables stay. The change-value form still requires a value.",
        CHANGE_VALUE: "perc.ui.developer@Change value",
        SAVE_NAME: "perc.ui.publish.modern@Save name",
        SAVE_VALUE: "perc.ui.developer@Save value",
        RENAME: "perc.ui.publish.modern@Rename",
        DELETE: "perc.ui.publish.modern@Delete",
        CANCEL: "perc.ui.publish.modern@Cancel",
        SITE: "perc.ui.publish.title@Site",
        FOLDER_ROOT: "perc.ui.publish.modern@Folder root",
        BASE_URL: "perc.ui.publish.modern@Base URL",
      },
      SITE_ROOT: {
        EMPTY: "perc.ui.publish.design.siteRoot@Empty folder or path not found",
      },
    },
    SERVER: {
      EDITOR: {
        TYPE: "perc.ui.publish.server.editor@Server Type",
        SERVER_TYPE_PRODUCTION: "perc.ui.publish.server.editor@Production",
        SERVER_TYPE_STAGING: "perc.ui.publish.server.editor@Staging",
        DELIVERY_TYPE_FILE: "perc.ui.publish.server.editor@File",
        DELIVERY_TYPE_DATABASE: "perc.ui.publish.server.editor@Database",
      },
      DRIVERS: {
        FILE: {
          SELECT_REGION: "perc.ui.publish.drivers.file@Select",
        },
      },
    },
    STATUS_DETAIL: {
      HEADING: "perc.ui.publish.modern@Job details",
      JOB_ID: "perc.ui.publish.title@Job ID",
      EDITION: "perc.ui.publish.modern@Edition",
      ERROR: "perc.ui.publish.title@Error",
      ITEMS_HEADING: "perc.ui.publish.modern@Content items",
      ITEM_NAME: "perc.ui.publish.modern@Name",
      ITEMS_EMPTY: "perc.ui.publish.modern@No content items for this job",
      ITEMS_FORBIDDEN:
        "perc.ui.publish.modern@You are not allowed to view items for this job",
      ITEMS_NOT_FOUND: "perc.ui.publish.modern@Job items were not found",
      ITEMS_FAILED: "perc.ui.publish.modern@Could not load items for this job",
    },
    LOGS_DETAILS: {
      JOB_ID: "perc.ui.publish.title@Job ID",
      FILTER_ITEMS: "perc.ui.publish.title@Filter Items",
      OPERATION: "perc.ui.publish.title@Operation",
      LOCATION: "perc.ui.publish.title@Location",
      CONTENT_ID: "perc.ui.publish.title@Content ID",
      FILENAME: "perc.ui.publish.title@Filename",
      ELAPSED: "perc.ui.publish.logs.details@Elapsed",
      REVISION: "perc.ui.publish.logs.details@Revision",
      TEMPLATE: "perc.ui.publish.logs.details@Template",
      STATUS: "perc.ui.publish.title@Status",
      /** #9097 JSX externalization (multi-line/expression text). */
      HEADING: "perc.ui.publish.logs.details@Logs details",
      ITEMS_ATTEMPTED:
        "perc.ui.publish.logs.details@{0} publish item(s) attempted",
      VIEW: "perc.ui.developer@View",
      DETAILS: "perc.ui.publish.title@Details",
    },
  },

  WIDGETBUILDER: {
    LABEL: "perc.ui.widgetbuilder@Label",
    PREFIX: "perc.ui.widgetbuilder@Prefix",
    VERSION: "perc.ui.widgetbuilder@Version",
    LIST: {
      ACTIONS: "perc.ui.widgetbuilder.list@Actions",
    },
    EDITOR: {
      FIELD: {
        AUTHOR: "perc.ui.widgetbuilder.editor.field.author@Author",
        PUBLISHER_URL:
          "perc.ui.widgetbuilder.editor.field.publisherUrl@Publisher URL",
        DESCRIPTION:
          "perc.ui.widgetbuilder.editor.field.description@Description",
        WIDGET_HTML:
          "perc.ui.widgetbuilder.editor.field.widgetHtml@Widget HTML",
      },
      LEGEND: "perc.ui.widgetbuilder.editor.legend@Fields",
      FIELD_NAME: "perc.ui.widgetbuilder.editor.field.name@Field Name",
    },
  },

  WORKFLOWADMIN: {
    CATEGORIES: {
      SYSTEM_LOCK_TITLE:
        "perc.ui.workflowadmin.categories.system_lock_title@System Category (Read-Only)",
      HIERARCHY_TREE: "perc.ui.workflowadmin.categories.hierarchy_tree@Hierarchy Tree",
      EMPTY: "perc.ui.workflowadmin.categories.empty@No categories available.",
    },
    ROLE: {
      DESCRIPTION: "perc.ui.workflowadmin.role.description@Description",
      NO_USERS_ASSIGNED:
        "perc.ui.workflowadmin.role.no_users_assigned@No users assigned",
      NO_AVAILABLE_USERS:
        "perc.ui.workflowadmin.role.no_available_users@No available users",
    },
    STEPS: {
      MOVE_UP: "perc.ui.workflowadmin.steps.move_up@Move Up",
      MOVE_DOWN: "perc.ui.workflowadmin.steps.move_down@Move Down",
    },
    WORKFLOW: {
      SITE_ASSIGN: {
        SITE_LABEL:
          "perc.ui.workflowadmin.workflow.siteassign.site_label@Site",
      },
    },
  },

  WORKFLOWACTIONS: {
    PANEL: {
      LOADING: "perc.ui.workflowactions.panel.loading@Loading workflow status...",
      CURRENT_STATE_LABEL:
        "perc.ui.workflowactions.panel.current_state_label@CURRENT STATE",
      AVAILABLE_ACTIONS_LABEL:
        "perc.ui.workflowactions.panel.available_actions_label@AVAILABLE ACTIONS",
      NO_TRANSITIONS:
        "perc.ui.workflowactions.panel.no_transitions@No transitions available.",
    },
    ADHOC_SEARCH: {
      PLACEHOLDER:
        "perc.ui.workflowactions.adhocsearch.placeholder@Search users to add...",
    },
  },

  ADMIN: {
    SHELL: {
      TASK: {
        LABEL_CRON: "perc.ui.admin.shell.task@Cron:",
        LABEL_CLASS: "perc.ui.admin.shell.task@Class:",
        LABEL_SUBJECT: "perc.ui.admin.shell.task@Subject:",
        PLACEHOLDER_CLASS_NAME:
          "perc.ui.admin.shell.task@Enter fully-qualified class name",
        BUTTON_EDIT: "perc.ui.admin.shell.task@Edit",
        BUTTON_DELETE: "perc.ui.admin.shell.task@Delete",
        OPTIONS: {
          PURGE_SCHEDULED_TASK_LOG:
            "perc.ui.admin.shell.task.option@Purge Scheduled Task Log",
          RUN_EDITION: "perc.ui.admin.shell.task.option@Run Edition",
          PURGE_REVISIONS: "perc.ui.admin.shell.task.option@Purge Revisions",
          RUN_COMMAND: "perc.ui.admin.shell.task.option@Run Command",
          PURGE_PUBLISHING_LOG:
            "perc.ui.admin.shell.task.option@Purge Publishing Log",
          PURGE_EXPIRED_LOG:
            "perc.ui.admin.shell.task.option@Purge Expired Log",
          CUSTOM: "perc.ui.admin.shell.task.option@Custom...",
        },
      },
    },
    TOOLS: {
      CONSISTENCY_CHECKER: {
        TITLE: "perc.ui.admin.tools.consistencychecker@System Consistency Checker",
        BUTTON_RUN:
          "perc.ui.admin.tools.consistencychecker@Run Consistency Check",
        LABEL_STATUS: "perc.ui.admin.tools.consistencychecker@Status:",
        SECTION_REPORTED_ISSUES:
          "perc.ui.admin.tools.consistencychecker@Reported Issues",
        EMPTY_ISSUES:
          "perc.ui.admin.tools.consistencychecker@No consistency issues found. System is fully aligned.",
      },
    },
  },

  CONTENTEXPLORER: {
    COPY_CONFIRM: {
      SOURCE: "perc.ui.contentexplorer.copyconfirm@Source",
      TARGET: "perc.ui.contentexplorer.copyconfirm@Target",
    },
    SITE_COPY: {
      WORKFLOWS: "perc.ui.contentexplorer.sitecopy@Workflows",
      TEMPLATES: "perc.ui.contentexplorer.sitecopy@Templates",
    },
    RELATIONSHIPS: {
      SUPPLEMENTARY_LINKS:
        "perc.ui.contentexplorer.relationships@Supplementary links",
    },
  },

  CONTENTBROWSER: {
    SEARCH_PLACEHOLDER: "perc.ui.contentbrowser@Search...",
  },

  APP: {
    SHELL: {
      TEMPORARY_NAV: "perc.ui.app.shell@Temporary navigation",
      UNAVAILABLE_TITLE: "perc.ui.app.shell@Unavailable",
    },
  },

  DEVELOPER: {
    SHELL_NAV_ARIA: "perc.ui.developer@Developer sections",
    KW_BACK_ARIA: "perc.ui.developer@Back to keywords list",
    KW_SAVE_ARIA: "perc.ui.developer@Save keyword",
    KW_DELETE_ARIA: "perc.ui.developer@Delete keyword",
    ACL_SAVE_ARIA: "perc.ui.developer@Save object ACL",
    SLOT_BACK_ARIA: "perc.ui.developer@Back to slots list",
    SLOT_ASSOC_ADD_ARIA: "perc.ui.developer@Add slot association",
    TPL_BACK_ARIA: "perc.ui.developer@Back to templates list",
  },
} as const;