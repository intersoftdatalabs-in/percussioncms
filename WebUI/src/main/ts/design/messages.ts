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

import { message } from "../i18n/message";

/**
 * Design SPA chrome keys (#2808 / parent #2631).
 * English after {@code @} is the source fallback when TMX is not loaded.
 * Small key set only — no multi-locale mass TMX backfill in this slice.
 */
const KEYS = {
  TITLE: "perc.ui.design.modern@Design",
  INTRO:
    "perc.ui.design.modern@Browse modern templates from the design catalog. Create or delete a template without Widget XML, or open a row to edit assembler, slots, source, and JEXL bindings.",
  SHELL_LOADING: "perc.ui.design.modern@Loading Design…",
  TAB_TEMPLATES: "perc.ui.design.modern@Templates",
  TPL_HINT:
    "perc.ui.design.modern@Assembly templates available in this CMS. Create or delete a modern template (no Widget XML), or open a row to edit assembler, slots, source, and JEXL bindings.",
  TPL_CREATE: "perc.ui.design.modern@Create template",
  TPL_CREATE_ARIA: "perc.ui.design.modern@Create a new assembly template",
  TPL_CREATE_TITLE: "perc.ui.design.modern@Create template",
  TPL_CREATE_HINT:
    "perc.ui.design.modern@Creates a modern assembly template in the catalog. No Widget definition XML is written.",
  TPL_CREATE_NAME: "perc.ui.design.modern@Name",
  TPL_CREATE_LABEL: "perc.ui.design.modern@Label",
  TPL_CREATE_DESCRIPTION: "perc.ui.design.modern@Description",
  TPL_CREATE_ASSEMBLER: "perc.ui.design.modern@Assembler",
  TPL_CREATE_SUBMIT: "perc.ui.design.modern@Create",
  TPL_CREATE_CANCEL: "perc.ui.design.modern@Cancel",
  TPL_CREATE_ERROR: "perc.ui.design.modern@Could not create template.",
  TPL_CREATE_NAME_REQUIRED: "perc.ui.design.modern@Name is required.",
  TPL_CREATE_NAME_SPACES: "perc.ui.design.modern@Name cannot contain spaces.",
  TPL_CREATE_NAME_FORMAT:
    "perc.ui.design.modern@Name must start with a letter and use only letters, digits, '.', '_' or '-'.",
  TPL_CREATE_ASSEMBLER_REQUIRED: "perc.ui.design.modern@Choose an assembler.",
  TPL_DELETE: "perc.ui.design.modern@Delete",
  TPL_DELETE_ARIA: "perc.ui.design.modern@Delete template {0}",
  TPL_DELETE_TITLE: "perc.ui.design.modern@Delete template",
  TPL_DELETE_HINT:
    "perc.ui.design.modern@Permanently removes this assembly template from the catalog. No Widget definition XML is written.",
  TPL_DELETE_CONFIRM: "perc.ui.design.modern@Delete {0}? This cannot be undone.",
  TPL_DELETE_SUBMIT: "perc.ui.design.modern@Delete",
  TPL_DELETE_CANCEL: "perc.ui.design.modern@Cancel",
  TPL_DELETE_ERROR: "perc.ui.design.modern@Could not delete template.",
  TPL_LOADING: "perc.ui.design.modern@Loading templates…",
  TPL_EMPTY: "perc.ui.design.modern@No templates found.",
  TPL_ERROR: "perc.ui.design.modern@Could not load templates.",
  TPL_COL_LABEL: "perc.ui.design.modern@Label",
  TPL_COL_NAME: "perc.ui.design.modern@Name",
  TPL_COL_ID: "perc.ui.design.modern@Id",
  TPL_COL_DESCRIPTION: "perc.ui.design.modern@Description",
  TPL_COL_ACTIONS: "perc.ui.design.modern@Actions",
  TPL_OPEN_ARIA: "perc.ui.design.modern@Edit template assembler, slots, source, and bindings for {0}",
  TPL_COL_BLOG: "perc.ui.design.modern@Blog",
  TPL_BLOG_LIST_BADGE: "perc.ui.design.modern@Blog List",
  TPL_BLOG_POST_BADGE: "perc.ui.design.modern@Blog Post",
  TPL_BLOG_FILTER_LABEL: "perc.ui.design.modern@Blog eligibility",
  TPL_BLOG_FILTER_ALL: "perc.ui.design.modern@All templates",
  TPL_BLOG_FILTER_LIST: "perc.ui.design.modern@Blog List eligible",
  TPL_BLOG_FILTER_POST: "perc.ui.design.modern@Blog Post eligible",
  TPL_BLOG_FILTER_EMPTY:
    "perc.ui.design.modern@No templates match this blog eligibility filter.",
  TPL_BLOG_BASE_CREATE: "perc.ui.design.modern@Create Blog Base Templates",
  TPL_BLOG_BASE_ARIA:
    "perc.ui.design.modern@Create blog index and blog post base templates for a site",
  TPL_BLOG_BASE_TITLE: "perc.ui.design.modern@Create Blog Base Templates",
  TPL_BLOG_BASE_HINT:
    "perc.ui.design.modern@Clones the chosen layout templates onto the site and adds the Blog List / Blog Post widget to each clone, so Home Create Blog can use them. Existing eligible templates are reused instead of duplicated.",
  TPL_BLOG_BASE_SITE: "perc.ui.design.modern@Site",
  TPL_BLOG_BASE_INDEX_SOURCE: "perc.ui.design.modern@Blog index layout template",
  TPL_BLOG_BASE_POST_SOURCE: "perc.ui.design.modern@Blog post layout template",
  TPL_BLOG_BASE_INDEX_NAME: "perc.ui.design.modern@Blog index template name",
  TPL_BLOG_BASE_POST_NAME: "perc.ui.design.modern@Blog post template name",
  TPL_BLOG_BASE_ELIGIBLE_NONE:
    "perc.ui.design.modern@No eligible blog templates on this site yet.",
  TPL_BLOG_BASE_ELIGIBLE_SOME:
    "perc.ui.design.modern@This site already has eligible blog templates; provisioning reuses them.",
  TPL_BLOG_BASE_SUBMIT: "perc.ui.design.modern@Create blog base templates",
  TPL_BLOG_BASE_CANCEL: "perc.ui.design.modern@Cancel",
  TPL_BLOG_BASE_BUSY: "perc.ui.design.modern@Creating blog base templates…",
  TPL_BLOG_BASE_ERROR: "perc.ui.design.modern@Could not create blog base templates.",
  TPL_BLOG_BASE_SITE_REQUIRED: "perc.ui.design.modern@Choose a site.",
  TPL_BLOG_BASE_SOURCE_REQUIRED:
    "perc.ui.design.modern@Choose a layout template for both the blog index and the blog post.",
  TPL_BLOG_BASE_NAME_REQUIRED:
    "perc.ui.design.modern@Template names are required and cannot contain spaces.",
  TPL_BLOG_BASE_SUCCESS: "perc.ui.design.modern@Blog base templates ready: {0}",
  DRAWER_TITLE: "perc.ui.design.modern@Template details",
  DRAWER_CLOSE: "perc.ui.design.modern@Close",
  DRAWER_CLOSE_ARIA: "perc.ui.design.modern@Close template details",
  DRAWER_LOADING: "perc.ui.design.modern@Loading template…",
  DRAWER_ERROR: "perc.ui.design.modern@Could not load template details.",
  DRAWER_READONLY: "perc.ui.design.modern@Read-only summary",
  FIELD_LABEL: "perc.ui.design.modern@Label",
  FIELD_NAME: "perc.ui.design.modern@Name",
  FIELD_ID: "perc.ui.design.modern@Id",
  FIELD_DESCRIPTION: "perc.ui.design.modern@Description",
  FIELD_ASSEMBLER: "perc.ui.design.modern@Assembler",
  FIELD_MIME: "perc.ui.design.modern@MIME type",
  FIELD_TYPE: "perc.ui.design.modern@Template type",
  FIELD_OUTPUT_FORMAT: "perc.ui.design.modern@Output format",
  FIELD_BINDINGS: "perc.ui.design.modern@Bindings",
  FIELD_SLOTS: "perc.ui.design.modern@Slots",
  FIELD_GAPS: "perc.ui.design.modern@Design gaps",
  EDITOR_BACK: "perc.ui.design.modern@Templates",
  EDITOR_BACK_ARIA: "perc.ui.design.modern@Back to template library",
  EDITOR_LOADING: "perc.ui.design.modern@Loading template…",
  EDITOR_LOAD_ERROR: "perc.ui.design.modern@Could not load template.",
  EDITOR_SAVE_ERROR: "perc.ui.design.modern@Could not save template.",
  EDITOR_SAVED: "perc.ui.design.modern@Template assembler, slots, source, and bindings saved.",
  EDITOR_SAVE: "perc.ui.design.modern@Save",
  EDITOR_DELETE: "perc.ui.design.modern@Delete",
  EDITOR_DELETE_ARIA: "perc.ui.design.modern@Delete this template",
  EDITOR_SOURCE: "perc.ui.design.modern@Template source",
  EDITOR_SOURCE_HINT:
    "perc.ui.design.modern@Velocity / assembler source text for this template.",
  EDITOR_BINARY_SOURCE_NOTE:
    "perc.ui.design.modern@Binary template: assembled output comes from bindings ($sys.binary and $sys.mimetype), so there is no text source to edit here. Edit the bindings below and save.",
  EDITOR_BINDINGS: "perc.ui.design.modern@JEXL bindings",
  EDITOR_BINDINGS_HINT:
    "perc.ui.design.modern@JEXL bindings executed in order. Add, edit, or remove rows, then save (full replace).",
  EDITOR_BINDINGS_EMPTY: "perc.ui.design.modern@No bindings yet.",
  EDITOR_COL_ORDER: "perc.ui.design.modern@Order",
  EDITOR_COL_VARIABLE: "perc.ui.design.modern@Variable",
  EDITOR_COL_EXPRESSION: "perc.ui.design.modern@Expression",
  EDITOR_COL_ACTIONS: "perc.ui.design.modern@Actions",
  EDITOR_BINDING_ADD: "perc.ui.design.modern@Add binding",
  EDITOR_BINDING_REMOVE: "perc.ui.design.modern@Remove",
  EDITOR_ASSEMBLER: "perc.ui.design.modern@Assembler",
  EDITOR_ASSEMBLER_HINT:
    "perc.ui.design.modern@Choose the render assembler for this template (HTML-first, Markdown, Velocity, …). See Design assemblers help for guidance.",
  EDITOR_ASSEMBLER_ARIA: "perc.ui.design.modern@Select template assembler",
  EDITOR_SLOTS: "perc.ui.design.modern@Slots (layout and styles)",
  EDITOR_SLOTS_HINT:
    "perc.ui.design.modern@Template holes with ADR-003 slot_layout and slot_styles. Edit orientation, columns, classes, then save.",
  EDITOR_SLOTS_EMPTY: "perc.ui.design.modern@This template has no slots.",
  EDITOR_SLOTS_LOADING: "perc.ui.design.modern@Loading slot details.",
  EDITOR_SLOTS_ERROR: "perc.ui.design.modern@Could not load slot details.",
  EDITOR_SLOT_SAVE_ERROR: "perc.ui.design.modern@Could not save slot layout/styles.",
  EDITOR_SLOT_LAYOUT: "perc.ui.design.modern@Layout",
  EDITOR_SLOT_STYLES: "perc.ui.design.modern@Styles",
  EDITOR_SLOT_ORIENTATION: "perc.ui.design.modern@Orientation",
  EDITOR_SLOT_COLUMNS: "perc.ui.design.modern@Columns",
  EDITOR_SLOT_MAX_ITEMS: "perc.ui.design.modern@Max items",
  EDITOR_SLOT_EMPTY_STATE: "perc.ui.design.modern@Empty state",
  EDITOR_SLOT_WRAPPER: "perc.ui.design.modern@Wrapper class policy",
  EDITOR_SLOT_ROOTCLASS: "perc.ui.design.modern@Root class",
  EDITOR_SLOT_ITEMCLASS: "perc.ui.design.modern@Item class",
  EDITOR_SLOT_ORIENTATION_H: "perc.ui.design.modern@horizontal",
  EDITOR_SLOT_ORIENTATION_V: "perc.ui.design.modern@vertical",
  EDITOR_SLOT_ORIENTATION_NONE: "perc.ui.design.modern@(default)",
  STALE_BANNER_UNSAVED:
    "perc.ui.design.modern@Unsaved template changes — published pages still use the previously assembled output. Save, then republish items to refresh them.",
  STALE_BANNER_SAVED:
    "perc.ui.design.modern@Template saved in this session — previously published pages still show the old assembly until items are republished.",
  STALE_BANNER_DISMISS: "perc.ui.design.modern@Dismiss",
  STALE_BANNER_DISMISS_ARIA:
    "perc.ui.design.modern@Dismiss stale-assembly warning for {0}",
  LEGACY_BANNER_TITLE:
    "perc.ui.design.modern@This template uses Legacy / XSL (compatibility only).",
  LEGACY_BANNER_BODY:
    "perc.ui.design.modern@Existing Legacy / XSL templates keep running in 8.2, but new work should use HTML-first, Markdown, or Velocity. Plan conversion with the Legacy definition XML upgrade path runbook (admin-legacy-definition-xml-upgrade-path: detect → dry-run → Step 3A apply) and the XSL and legacyAssembler support cookbook (admin-xsl-legacy-assembler).",
  LEGACY_BANNER_MIGRATE:
    "perc.ui.design.modern@To migrate this template in Design: choose HTML-first, Markdown, or Velocity in Assembler below, update Template source to match, then Save. Switching assembler does not rewrite source automatically. Server-side definition-XML apply (runbook Step 3A) runs from modules/perc-packages on install roots, not from this editor.",
  LEGACY_BANNER_LIVE_COUNTS:
    "perc.ui.design.modern@Live server status: {0} legacy file(s), {1} malformed file(s).",
  LEGACY_BANNER_LIVE_CLEAN:
    "perc.ui.design.modern@Live server status: no legacy or malformed definition XML found.",
  LEGACY_BANNER_LIVE_KINDS:
    "perc.ui.design.modern@Kinds — widgets: {0}, pages: {1}, gadgets: {2}.",
  LEGACY_BANNER_LIVE_PROVENANCE:
    "perc.ui.design.modern@Detection: {0}.",
  LEGACY_BANNER_LIVE_PROVENANCE_LAST_POLL:
    "perc.ui.design.modern@Last poll detection",
  LEGACY_BANNER_LIVE_PROVENANCE_ON_DEMAND:
    "perc.ui.design.modern@On-demand scan",
  LEGACY_BANNER_LIVE_PROVENANCE_LAST_KNOWN:
    "perc.ui.design.modern@Last-known detection (rescan failed)",
  LEGACY_BANNER_LIVE_STALE:
    "perc.ui.design.modern@Counts are from the last-known detection — a fresh scan failed. Ask an Admin to retry with ?rescan=true (see the upgrade path runbook).",
  LEGACY_BANNER_REVIEW_ASSEMBLER:
    "perc.ui.design.modern@Review assembler options",
  LEGACY_BANNER_REVIEW_ASSEMBLER_ARIA:
    "perc.ui.design.modern@Review assembler options for {0}",
  LEGACY_BANNER_ARIA:
    "perc.ui.design.modern@Legacy template deprecation notice for {0}",
  SESSION_REDIRECT: "perc.ui.design.modern@Session expired — sign in again.",
  NONE: "perc.ui.design.modern@—",
  HIST_TITLE: "perc.ui.design.modern@Version history",
  HIST_HINT:
    "perc.ui.design.modern@Every save writes a new revision. Compare two revisions or restore one — restore writes a new head revision so history stays append-only.",
  HIST_LOADING: "perc.ui.design.modern@Loading version history…",
  HIST_ERROR: "perc.ui.design.modern@Could not load version history.",
  HIST_EMPTY: "perc.ui.design.modern@No recorded revisions yet. Save the template to record the first revision.",
  HIST_FORBIDDEN:
    "perc.ui.design.modern@Not allowed to view version history. Ask an Admin for access.",
  HIST_COL_REVISION: "perc.ui.design.modern@Revision",
  HIST_COL_ACTOR: "perc.ui.design.modern@Actor",
  HIST_COL_CAPTURED: "perc.ui.design.modern@Captured",
  HIST_COL_SUMMARY: "perc.ui.design.modern@Summary",
  HIST_COL_ACTIONS: "perc.ui.design.modern@Actions",
  HIST_SUMMARY_UNKNOWN: "perc.ui.design.modern@revision recorded",
  HIST_SUMMARY_BINDINGS: "perc.ui.design.modern@bindings {0}",
  HIST_SUMMARY_SLOTS: "perc.ui.design.modern@slots {0}",
  HIST_COMPARE_FROM: "perc.ui.design.modern@From",
  HIST_COMPARE_TO: "perc.ui.design.modern@To",
  HIST_COMPARE_RUN: "perc.ui.design.modern@Compare",
  HIST_COMPARE_TITLE: "perc.ui.design.modern@Changes from revision {0} to revision {1}",
  HIST_COMPARE_LOADING: "perc.ui.design.modern@Comparing revisions…",
  HIST_COMPARE_ERROR: "perc.ui.design.modern@Could not compare revisions.",
  HIST_COMPARE_EMPTY: "perc.ui.design.modern@No field changes between these revisions.",
  HIST_RESTORE: "perc.ui.design.modern@Restore",
  HIST_RESTORE_ARIA: "perc.ui.design.modern@Restore template to revision {0}",
  HIST_RESTORE_CONFIRM:
    "perc.ui.design.modern@Restore to revision {0}? This writes a new revision from the stored definition.",
  HIST_RESTORE_UNSAVED:
    "perc.ui.design.modern@You have unsaved edits. Save or discard them before restoring, or your edits will be lost.",
  HIST_RESTORE_CONFIRM_YES: "perc.ui.design.modern@Restore revision",
  HIST_RESTORE_CANCEL: "perc.ui.design.modern@Cancel",
  HIST_RESTORE_BUSY: "perc.ui.design.modern@Restoring…",
  HIST_RESTORED:
    "perc.ui.design.modern@Restored to revision {0} as new revision {1}.",
  HIST_RESTORE_ERROR: "perc.ui.design.modern@Could not restore this revision.",
  HIST_RESTORE_LOCKED:
    "perc.ui.design.modern@Template is locked by another session — restore needs the design lock.",
  HIST_RESTORE_DISCARD: "perc.ui.design.modern@Discard my edits and restore",
  TAB_PAGE_TEMPLATES: "perc.ui.design.modern@Page templates",
  /** Design shell tablist aria-label (#8846). */
  SHELL_NAV_ARIA: "perc.ui.design.modern@Design sections",
  LAYOUT_LIST_HINT:
    "perc.ui.design.modern@CM1 page templates on this CMS. Open a row to edit its region tree, widgets, and theme/CSS.",
  LAYOUT_LIST_LOADING: "perc.ui.design.modern@Loading page templates…",
  LAYOUT_LIST_EMPTY: "perc.ui.design.modern@No page templates found.",
  LAYOUT_LIST_ERROR: "perc.ui.design.modern@Could not load page templates.",
  /** Library search/filter chrome (#9663); All/Custom reuse existing TMX keys. */
  LAYOUT_SEARCH_LABEL: "perc.ui.design.modern@Search page templates",
  LAYOUT_FILTER_LABEL: "perc.ui.design.modern@Template type",
  LAYOUT_FILTER_ALL: "perc.ui.design.modern@All templates",
  LAYOUT_FILTER_CUSTOM: "perc.ui.design.modern@Custom",
  LAYOUT_FILTER_READONLY_BASE: "perc.ui.design.modern@Read-only base",
  LAYOUT_FILTER_EMPTY:
    "perc.ui.design.modern@No page templates match your search and filter.",
  /** Metadata-refresh failure guard (#9663 Codex round 2). */
  LAYOUT_METADATA_REFRESH_ERROR:
    "perc.ui.design.modern@Could not refresh the saved HTML metadata. Retry before saving the layout.",
  LAYOUT_METADATA_REFRESH_RETRY: "perc.ui.design.modern@Retry",
  LAYOUT_COL_READONLY: "perc.ui.design.modern@Read-only",
  LAYOUT_OPEN: "perc.ui.design.modern@Edit layout",
  LAYOUT_OPEN_ARIA:
    "perc.ui.design.modern@Edit page template layout for {0}",
  LAYOUT_BACK: "perc.ui.design.modern@Page templates",
  LAYOUT_BACK_ARIA: "perc.ui.design.modern@Back to page templates",
  LAYOUT_LOADING: "perc.ui.design.modern@Loading page template layout…",
  LAYOUT_LOAD_ERROR:
    "perc.ui.design.modern@Could not load page template layout.",
  LAYOUT_SAVE_ERROR:
    "perc.ui.design.modern@Could not save page template layout.",
  LAYOUT_SAVED: "perc.ui.design.modern@Page template layout saved.",
  LAYOUT_READONLY_NOTICE:
    "perc.ui.design.modern@Read-only template — layout changes are disabled.",
  LAYOUT_THEME_CSS: "perc.ui.design.modern@Theme and CSS",
  LAYOUT_THEME: "perc.ui.design.modern@Theme",
  LAYOUT_THEME_NONE: "perc.ui.design.modern@(no theme)",
  LAYOUT_CSS_OVERRIDE: "perc.ui.design.modern@CSS override",
  LAYOUT_CSS_OVERRIDE_HINT:
    "perc.ui.design.modern@CSS rules applied to this page template.",
  LAYOUT_STYLE_PREVIEW_TITLE: "perc.ui.design.modern@Style and theme preview",
  LAYOUT_STYLE_PREVIEW_HINT:
    "perc.ui.design.modern@Preview the selected theme, CSS override, and region classes at desktop, tablet, and mobile widths.",
  LAYOUT_STYLE_PREVIEW_EMPTY: "perc.ui.design.modern@No regions to preview yet.",
  LAYOUT_STYLE_PREVIEW_CSS_BLOCKED:
    "perc.ui.design.modern@CSS preview blocked: {0}",
  LAYOUT_VIEWPORT: "perc.ui.design.modern@Preview viewport",
  LAYOUT_VIEWPORT_DESKTOP: "perc.ui.design.modern@Desktop",
  LAYOUT_VIEWPORT_TABLET: "perc.ui.design.modern@Tablet",
  LAYOUT_VIEWPORT_MOBILE: "perc.ui.design.modern@Mobile",
  LAYOUT_VIEWPORT_CUSTOM: "perc.ui.design.modern@Custom",
  LAYOUT_VIEWPORT_CUSTOM_WIDTH: "perc.ui.design.modern@Custom width (px)",
  LAYOUT_VIEWPORT_CUSTOM_WIDTH_INVALID:
    "perc.ui.design.modern@Custom width must be a whole number between 320 and 3840.",
  LAYOUT_THEME_PREVIEW: "perc.ui.design.modern@Theme preview",
  /** Per-region theme CSS editor & cache lifecycle (#9801). */
  REGION_CSS_OPEN: "perc.ui.design.modern@Edit region CSS",
  REGION_CSS_OPEN_ARIA:
    "perc.ui.design.modern@Edit theme CSS for region {0}",
  REGION_CSS_NO_THEME:
    "perc.ui.design.modern@Choose a theme before editing region CSS.",
  REGION_CSS_UNSUPPORTED_REGION:
    "perc.ui.design.modern@Region CSS is only supported for the outermost region and its child regions.",
  REGION_CSS_TITLE: "perc.ui.design.modern@Region CSS (theme)",
  REGION_CSS_HINT:
    "perc.ui.design.modern@Per-region theme CSS rules staged in the edit cache and merged into the theme's region CSS.",
  REGION_CSS_REGION: "perc.ui.design.modern@Region",
  REGION_CSS_LOADING: "perc.ui.design.modern@Loading region CSS…",
  REGION_CSS_LOAD_ERROR: "perc.ui.design.modern@Could not load region CSS.",
  REGION_CSS_SAVE_ERROR: "perc.ui.design.modern@Could not save region CSS.",
  REGION_CSS_DELETE_ERROR: "perc.ui.design.modern@Could not reset region CSS.",
  REGION_CSS_MERGE_ERROR: "perc.ui.design.modern@Could not merge region CSS.",
  REGION_CSS_REFRESH_ERROR: "perc.ui.design.modern@Could not refresh region CSS.",
  REGION_CSS_CLEAR_CACHE_ERROR:
    "perc.ui.design.modern@Could not clear the region CSS cache.",
  REGION_CSS_SAVED:
    "perc.ui.design.modern@Region CSS saved in the edit cache.",
  REGION_CSS_DELETED:
    "perc.ui.design.modern@Region CSS reset in the edit cache.",
  REGION_CSS_MERGED:
    "perc.ui.design.modern@Region CSS merged into the theme.",
  REGION_CSS_CACHE_CLEARED:
    "perc.ui.design.modern@Region CSS cache cleared and reloaded from the theme.",
  REGION_CSS_DIRTY:
    "perc.ui.design.modern@Unsaved region CSS changes.",
  REGION_CSS_DIRTY_CONFIRM:
    "perc.ui.design.modern@You have unsaved region CSS changes. Leave without saving?",
  REGION_CSS_DIRTY_DISCARD:
    "perc.ui.design.modern@Discard unsaved region CSS changes?",
  REGION_CSS_DISCARD:
    "perc.ui.design.modern@Discard changes",
  REGION_CSS_CANCEL: "perc.ui.design.modern@Cancel",
  REGION_CSS_PROPERTY_NAME: "perc.ui.design.modern@CSS property",
  REGION_CSS_PROPERTY_VALUE: "perc.ui.design.modern@Value",
  REGION_CSS_PROPERTY_ADD: "perc.ui.design.modern@Add property",
  REGION_CSS_PROPERTY_REMOVE: "perc.ui.design.modern@Remove",
  REGION_CSS_PROPERTY_REMOVE_ARIA:
    "perc.ui.design.modern@Remove CSS property {0}",
  REGION_CSS_EMPTY:
    "perc.ui.design.modern@No region CSS rules yet. Add a property and save.",
  REGION_CSS_SAVE: "perc.ui.design.modern@Save region CSS",
  REGION_CSS_RESET: "perc.ui.design.modern@Reset region CSS",
  REGION_CSS_REFRESH: "perc.ui.design.modern@Refresh",
  REGION_CSS_CLEAR_CACHE: "perc.ui.design.modern@Clear cache",
  REGION_CSS_MERGE: "perc.ui.design.modern@Merge to theme",
  REGION_CSS_CLOSE: "perc.ui.design.modern@Close",
  REGION_CSS_ERROR_REQUIRED:
    "perc.ui.design.modern@CSS property name and value are required.",
  REGION_CSS_ERROR_PROPERTY_NAME:
    "perc.ui.design.modern@Invalid CSS property name. Use letters, digits, '-' or '_' (custom properties start with '--').",
  REGION_CSS_ERROR_PROPERTY_VALUE:
    "perc.ui.design.modern@Invalid CSS value. Values must be non-blank and cannot contain braces or a closing style tag.",
  REGION_CSS_ERROR_REGION_ID:
    "perc.ui.design.modern@Invalid region id for regional CSS.",
  REGION_CSS_PREVIEW_BLOCKED:
    "perc.ui.design.modern@Region CSS preview blocked: {0}",
  REGION_CSS_MERGE_DIRTY:
    "perc.ui.design.modern@Save or discard unsaved region CSS changes before merging.",
  REGION_CSS_MERGE_LAYOUT_DIRTY:
    "perc.ui.design.modern@Save the template layout before merging region CSS.",
  REGION_CSS_STAGED_CONFIRM:
    "perc.ui.design.modern@You have unmerged region CSS changes in the edit cache. Leave without merging?",
  /** Theme management panel (#9822, parent #8960). */
  THEME_MANAGE_OPEN: "perc.ui.design.modern@Manage themes",
  THEME_MANAGE_OPEN_ARIA:
    "perc.ui.design.modern@Manage installed themes and rich-text styles",
  THEME_PANEL_TITLE: "perc.ui.design.modern@Theme management",
  THEME_PANEL_HINT:
    "perc.ui.design.modern@List installed themes, view a theme's CSS, create a theme from the default or an existing theme, and delete themes. Theme changes apply to the installation.",
  THEME_PANEL_CLOSE: "perc.ui.design.modern@Close",
  THEME_PANEL_LOADING: "perc.ui.design.modern@Loading themes…",
  THEME_PANEL_LOAD_ERROR: "perc.ui.design.modern@Could not load themes.",
  THEME_PANEL_RETRY: "perc.ui.design.modern@Retry",
  THEME_PANEL_EMPTY: "perc.ui.design.modern@No themes installed.",
  THEME_COL_NAME: "perc.ui.design.modern@Theme",
  THEME_COL_ACTIONS: "perc.ui.design.modern@Actions",
  THEME_CURRENT_BADGE: "perc.ui.design.modern@Current",
  THEME_VIEW_CSS: "perc.ui.design.modern@View CSS",
  THEME_VIEW_CSS_ARIA:
    "perc.ui.design.modern@View CSS for theme {0}",
  THEME_CSS_VIEW_TITLE: "perc.ui.design.modern@Theme CSS: {0}",
  THEME_CSS_LOADING: "perc.ui.design.modern@Loading theme CSS…",
  THEME_CSS_LOAD_ERROR: "perc.ui.design.modern@Could not load theme CSS.",
  THEME_CSS_EMPTY: "perc.ui.design.modern@This theme has no CSS content.",
  THEME_CSS_CLOSE: "perc.ui.design.modern@Close theme CSS",
  THEME_DELETE: "perc.ui.design.modern@Delete",
  THEME_DELETE_ARIA: "perc.ui.design.modern@Delete theme {0}",
  THEME_DELETE_TITLE: "perc.ui.design.modern@Delete theme",
  THEME_DELETE_CONFIRM:
    "perc.ui.design.modern@Delete theme '{0}'? This cannot be undone.",
  THEME_DELETE_ERROR: "perc.ui.design.modern@Could not delete theme.",
  THEME_DELETED: "perc.ui.design.modern@Theme '{0}' deleted.",
  THEME_CREATE_TITLE: "perc.ui.design.modern@Create theme",
  THEME_CREATE_HINT:
    "perc.ui.design.modern@Creates a new theme folder from the default theme or from an existing theme.",
  THEME_CREATE_NAME: "perc.ui.design.modern@New theme name",
  THEME_CREATE_SOURCE: "perc.ui.design.modern@Create from",
  THEME_CREATE_SOURCE_DEFAULT: "perc.ui.design.modern@Default theme",
  THEME_CREATE_SOURCE_EXISTING: "perc.ui.design.modern@Existing themes",
  THEME_CREATE_SUBMIT: "perc.ui.design.modern@Create theme",
  THEME_CREATE_BUSY: "perc.ui.design.modern@Creating theme…",
  THEME_CREATE_ERROR: "perc.ui.design.modern@Could not create theme.",
  THEME_CREATED: "perc.ui.design.modern@Theme '{0}' created.",
  THEME_CREATE_NAME_REQUIRED:
    "perc.ui.design.modern@Theme name is required.",
  THEME_CREATE_NAME_INVALID:
    "perc.ui.design.modern@Theme name cannot contain '/', '\\', '..' or control characters.",
  THEME_CREATE_NAME_DUPLICATE:
    "perc.ui.design.modern@A theme with that name already exists.",
  THEME_CUSTOM_STYLES_TITLE:
    "perc.ui.design.modern@Custom rich-text styles",
  THEME_CUSTOM_STYLES_HINT:
    "perc.ui.design.modern@Read-only list of custom classes available to rich-text editors.",
  THEME_CUSTOM_STYLES_LOADING:
    "perc.ui.design.modern@Loading custom rich-text styles…",
  THEME_CUSTOM_STYLES_LOAD_ERROR:
    "perc.ui.design.modern@Could not load custom rich-text styles.",
  THEME_CUSTOM_STYLES_EMPTY:
    "perc.ui.design.modern@No custom rich-text styles defined.",
  THEME_CUSTOM_STYLES_CLASS: "perc.ui.design.modern@Class",
  THEME_CUSTOM_STYLES_LABEL: "perc.ui.design.modern@Label",
  LAYOUT_REGIONS: "perc.ui.design.modern@Regions",
  LAYOUT_REGIONS_HINT:
    "perc.ui.design.modern@Edit region CSS classes, add or remove regions, then place and configure widgets in each region.",
  LAYOUT_REGION_ID: "perc.ui.design.modern@Region id",
  /** Region rename action + success announcement (#9570). */
  LAYOUT_REGION_RENAME: "perc.ui.design.modern@Rename region",
  LAYOUT_REGION_RENAME_ARIA: "perc.ui.design.modern@Rename region {0}",
  LAYOUT_REGION_RENAMED: "perc.ui.design.modern@Region {0} renamed to {1}.",
  LAYOUT_REGION_RENAME_ERROR_REQUIRED:
    "perc.ui.design.modern@Region id is required.",
  LAYOUT_REGION_RENAME_ERROR_INVALID:
    "perc.ui.design.modern@Region id '{0}' must start with a letter and use only letters, digits, '.', '_' or '-'.",
  LAYOUT_REGION_RENAME_ERROR_DUPLICATE:
    "perc.ui.design.modern@Duplicate region id '{0}'.",
  LAYOUT_REGION_RENAME_ERROR_NOT_FOUND:
    "perc.ui.design.modern@Region '{0}' was not found.",
  LAYOUT_REGION_CSS_CLASS: "perc.ui.design.modern@CSS class",
  LAYOUT_REGION_ADD: "perc.ui.design.modern@Add child region",
  LAYOUT_REGION_ADD_ARIA:
    "perc.ui.design.modern@Add child region under {0}",
  LAYOUT_REGION_REMOVE: "perc.ui.design.modern@Remove region",
  LAYOUT_REGION_REMOVE_ARIA: "perc.ui.design.modern@Remove region {0}",
  LAYOUT_WIDGETS: "perc.ui.design.modern@Widgets",
  LAYOUT_WIDGETS_EMPTY:
    "perc.ui.design.modern@No widgets in this region.",
  LAYOUT_WIDGET_DEFINITION: "perc.ui.design.modern@Widget definition",
  LAYOUT_WIDGET_NAME: "perc.ui.design.modern@Widget name",
  LAYOUT_WIDGET_DESCRIPTION: "perc.ui.design.modern@Widget description",
  LAYOUT_WIDGET_CONFIG: "perc.ui.design.modern@Widget configuration",
  LAYOUT_WIDGET_PROPERTIES:
    "perc.ui.design.modern@Properties (JSON values)",
  LAYOUT_WIDGET_CSS_PROPERTIES:
    "perc.ui.design.modern@CSS properties (JSON values)",
  LAYOUT_WIDGET_CHOOSE: "perc.ui.design.modern@Choose widget…",
  LAYOUT_WIDGET_ADD: "perc.ui.design.modern@Add widget",
  LAYOUT_WIDGET_ADD_ARIA:
    "perc.ui.design.modern@Add widget to region {0}",
  LAYOUT_WIDGET_MOVE_UP: "perc.ui.design.modern@Move up",
  LAYOUT_WIDGET_MOVE_DOWN: "perc.ui.design.modern@Move down",
  LAYOUT_WIDGET_MOVE_UP_ARIA:
    "perc.ui.design.modern@Move widget {0} up",
  LAYOUT_WIDGET_MOVE_DOWN_ARIA:
    "perc.ui.design.modern@Move widget {0} down",
  LAYOUT_WIDGET_REMOVE: "perc.ui.design.modern@Remove widget",
  LAYOUT_WIDGET_REMOVE_ARIA:
    "perc.ui.design.modern@Remove widget {0} from region {1}",
  LAYOUT_WIDGET_MOVE_DESTINATION: "perc.ui.design.modern@Destination region",
  LAYOUT_WIDGET_MOVE_DESTINATION_CHOOSE:
    "perc.ui.design.modern@Choose destination region…",
  LAYOUT_WIDGET_MOVE_TO_REGION: "perc.ui.design.modern@Move to region",
  LAYOUT_WIDGET_MOVE_TO_REGION_ARIA:
    "perc.ui.design.modern@Move widget {0} to region {1}",
  LAYOUT_WIDGET_MOVED_TO_REGION:
    "perc.ui.design.modern@Widget {0} moved to region {1}.",
  /** Duplicate-widget action on the template layout tree widget card (#9370). */
  LAYOUT_WIDGET_DUPLICATE: "perc.ui.design.modern@Duplicate widget",
  LAYOUT_WIDGET_DUPLICATE_ARIA:
    "perc.ui.design.modern@Duplicate widget {0}",
  LAYOUT_WIDGET_DUPLICATED:
    "perc.ui.design.modern@Widget {0} duplicated.",
  /** Copy/paste widget actions and shortcuts on the template layout editor (#9489). */
  LAYOUT_WIDGET_COPY: "perc.ui.design.modern@Copy widget",
  LAYOUT_WIDGET_COPY_ARIA: "perc.ui.design.modern@Copy widget {0}",
  LAYOUT_WIDGET_COPIED: "perc.ui.design.modern@Widget {0} copied.",
  LAYOUT_WIDGET_PASTE: "perc.ui.design.modern@Paste widget",
  LAYOUT_WIDGET_PASTE_ARIA:
    "perc.ui.design.modern@Paste widget into region {0}",
  LAYOUT_WIDGET_PASTED:
    "perc.ui.design.modern@Widget {0} pasted into region {1}.",
  LAYOUT_WIDGET_CLIPBOARD_HINT:
    "perc.ui.design.modern@Widget shortcuts: Ctrl+D duplicates the selected widget, Ctrl+C copies it, and Ctrl+V pastes it into the selected region. These shortcuts do not apply while typing in a text field.",
  LAYOUT_PROPERTY_NAME: "perc.ui.design.modern@Property name",
  LAYOUT_PROPERTY_VALUE: "perc.ui.design.modern@JSON value",
  LAYOUT_PROPERTY_ADD: "perc.ui.design.modern@Add property",
  LAYOUT_PROPERTY_REMOVE_ARIA:
    "perc.ui.design.modern@Remove property {0}",
  LAYOUT_WIDGET_CURRENT: "perc.ui.design.modern@Current (custom)",
  LAYOUT_WIDGET_CATALOG_EMPTY:
    "perc.ui.design.modern@Widget catalog unavailable — existing widgets can still be edited.",
  LAYOUT_CANVAS: "perc.ui.design.modern@Visual layout canvas",
  LAYOUT_CANVAS_HINT:
    "perc.ui.design.modern@Drag regions to reorder, nest, or split them, and drop widgets from the palette onto a region. Keyboard equivalents live in the region tree below.",
  LAYOUT_CANVAS_REGION_ARIA:
    "perc.ui.design.modern@Canvas region {0}. Drag to move, or use the drop zones to reorder, nest, or split.",
  LAYOUT_CANVAS_SELECT_REGION_ARIA:
    "perc.ui.design.modern@Select region {0}",
  LAYOUT_CANVAS_WIDGET_ARIA:
    "perc.ui.design.modern@Widget {0} in region {1}. Click to open properties.",
  LAYOUT_CANVAS_NEW_REGION: "perc.ui.design.modern@New region",
  LAYOUT_CANVAS_NEW_REGION_ARIA:
    "perc.ui.design.modern@Drag onto a region to add or split a new region",
  LAYOUT_CANVAS_SPLIT_H: "perc.ui.design.modern@Split side by side",
  LAYOUT_CANVAS_SPLIT_V: "perc.ui.design.modern@Split stacked",
  LAYOUT_CANVAS_SPLIT_H_ARIA:
    "perc.ui.design.modern@Split region {0} into side-by-side regions",
  LAYOUT_CANVAS_SPLIT_V_ARIA:
    "perc.ui.design.modern@Split region {0} into stacked regions",
  LAYOUT_CANVAS_REMOVE: "perc.ui.design.modern@Remove",
  LAYOUT_CANVAS_REMOVE_ARIA:
    "perc.ui.design.modern@Remove region {0} from the canvas",
  LAYOUT_CANVAS_DROP_BEFORE:
    "perc.ui.design.modern@Insert before region {0}",
  LAYOUT_CANVAS_DROP_AFTER:
    "perc.ui.design.modern@Insert after region {0}",
  LAYOUT_CANVAS_DROP_INSIDE:
    "perc.ui.design.modern@Drop into region {0}",
  LAYOUT_PALETTE: "perc.ui.design.modern@Widget palette",
  LAYOUT_PALETTE_SEARCH: "perc.ui.design.modern@Search widgets",
  LAYOUT_PALETTE_EMPTY:
    "perc.ui.design.modern@No widgets match your search.",
  LAYOUT_PALETTE_ITEM_ARIA:
    "perc.ui.design.modern@Select widget {0} for placement",
  LAYOUT_PALETTE_ADD: "perc.ui.design.modern@Add to selected region",
  LAYOUT_PALETTE_ADD_ARIA:
    "perc.ui.design.modern@Add widget {0} to region {1}",
  LAYOUT_PALETTE_TARGET:
    "perc.ui.design.modern@Selected region: {0}",
  LAYOUT_PALETTE_TARGET_NONE:
    "perc.ui.design.modern@Select a region on the canvas or in the region tree first.",
  LAYOUT_REGION_MOVE_UP: "perc.ui.design.modern@Move region up",
  LAYOUT_REGION_MOVE_DOWN: "perc.ui.design.modern@Move region down",
  LAYOUT_REGION_MOVE_UP_ARIA:
    "perc.ui.design.modern@Move region {0} up among its siblings",
  LAYOUT_REGION_MOVE_DOWN_ARIA:
    "perc.ui.design.modern@Move region {0} down among its siblings",
  LAYOUT_REGION_NEST: "perc.ui.design.modern@Nest region",
  LAYOUT_REGION_NEST_ARIA:
    "perc.ui.design.modern@Nest region {0} inside its previous sibling",
  LAYOUT_REGION_OUTDENT: "perc.ui.design.modern@Outdent region",
  LAYOUT_REGION_OUTDENT_ARIA:
    "perc.ui.design.modern@Outdent region {0} one level",
  LAYOUT_REGION_SPLIT: "perc.ui.design.modern@Split region",
  LAYOUT_REGION_SPLIT_ARIA:
    "perc.ui.design.modern@Split region {0} with a new sibling region",
  LAYOUT_REGION_KEYBOARD_HINT:
    "perc.ui.design.modern@Keyboard on a focused region: Alt+Arrow reorders or nests/outdents, S splits, Delete removes.",
  LAYOUT_REGION_COLUMN_SPAN: "perc.ui.design.modern@Column span",
  LAYOUT_REGION_COLUMN_SPAN_UNSPECIFIED:
    "perc.ui.design.modern@Full width (no span)",
  LAYOUT_REGION_COLUMN_SPAN_OPTION:
    "perc.ui.design.modern@{0} of 12 columns",
  LAYOUT_REGION_COLUMN_SPAN_ARIA:
    "perc.ui.design.modern@Column span for region {0}",
  LAYOUT_REGION_RESIZE_HINT:
    "perc.ui.design.modern@Column spans: use a region's Column span select, Alt+[ / Alt+] on a focused region, or drag the canvas resize handle to set its width from 1 to 12 columns.",
  LAYOUT_CANVAS_RESIZE_ARIA:
    "perc.ui.design.modern@Resize region {0} width. Drag, or use arrow keys. Current span: {1} of 12 columns",
  LAYOUT_DRAWER_TITLE: "perc.ui.design.modern@Widget properties",
  LAYOUT_DRAWER_CLOSE: "perc.ui.design.modern@Close",
  LAYOUT_DRAWER_CLOSE_ARIA:
    "perc.ui.design.modern@Close widget properties drawer",
  LAYOUT_DRAWER_DISPLAY_OPTIONS:
    "perc.ui.design.modern@Display options",
  LAYOUT_DRAWER_BINDINGS: "perc.ui.design.modern@Bindings",
  LAYOUT_DRAWER_REGION: "perc.ui.design.modern@Region",
  LAYOUT_DRAWER_POSITION: "perc.ui.design.modern@Position",
  LAYOUT_DRAWER_WIDGET_ID: "perc.ui.design.modern@Widget id",
  LAYOUT_DRAWER_TYPE: "perc.ui.design.modern@Widget type",
  LAYOUT_DRAWER_EDITABLE_BINDINGS:
    "perc.ui.design.modern@Editable property bindings",
  LAYOUT_DRAWER_NO_BINDINGS:
    "perc.ui.design.modern@No property bindings configured.",
  LAYOUT_DRAWER_READONLY:
    "perc.ui.design.modern@Read-only — layout changes are disabled.",
  LAYOUT_UNDO: "perc.ui.design.modern@Undo",
  LAYOUT_REDO: "perc.ui.design.modern@Redo",
  LAYOUT_UNDO_ARIA: "perc.ui.design.modern@Undo last layout change",
  LAYOUT_REDO_ARIA: "perc.ui.design.modern@Redo layout change",
  LAYOUT_DIRTY: "perc.ui.design.modern@Unsaved changes",
  LAYOUT_DIRTY_CONFIRM:
    "perc.ui.design.modern@You have unsaved layout changes. Leave without saving?",
  PT_CREATE: "perc.ui.design.modern@Create / clone page template",
  PT_CREATE_ARIA: "perc.ui.design.modern@Create a new CM1 page template from a source template",
  PT_CLONE: "perc.ui.design.modern@Clone",
  PT_CLONE_ARIA: "perc.ui.design.modern@Clone page template {0}",
  PT_CREATE_TITLE: "perc.ui.design.modern@Create / clone page template",
  PT_CREATE_HINT:
    "perc.ui.design.modern@Clones the source page template under the new name you enter. The clone is a new, separate template you can edit on its own.",
  PT_CREATE_NAME: "perc.ui.design.modern@New template name",
  PT_CREATE_SOURCE: "perc.ui.design.modern@Source template",
  PT_CREATE_SUBMIT: "perc.ui.design.modern@Create template",
  PT_CREATE_CANCEL: "perc.ui.design.modern@Cancel",
  PT_CREATE_ERROR: "perc.ui.design.modern@Could not create page template.",
  PT_CREATE_NAME_REQUIRED:
    "perc.ui.design.modern@New template name is required and cannot contain spaces.",
  PT_CREATE_SOURCE_REQUIRED: "perc.ui.design.modern@Choose a source template.",
  PT_CREATE_SITE: "perc.ui.design.modern@Site",
  PT_CREATE_SITE_REQUIRED: "perc.ui.design.modern@Choose a site.",
  PT_DELETE: "perc.ui.design.modern@Delete",
  PT_DELETE_ARIA: "perc.ui.design.modern@Delete page template {0}",
  PT_DELETE_TITLE: "perc.ui.design.modern@Delete page template",
  PT_DELETE_HINT:
    "perc.ui.design.modern@Permanently removes this CM1 page template. Pages that use it must be moved to another template first.",
  PT_DELETE_CONFIRM: "perc.ui.design.modern@Delete {0}? This cannot be undone.",
  PT_DELETE_SUBMIT: "perc.ui.design.modern@Delete",
  PT_DELETE_CANCEL: "perc.ui.design.modern@Cancel",
  PT_DELETE_ERROR: "perc.ui.design.modern@Could not delete page template.",
  PT_SITES: "perc.ui.design.modern@Sites",
  PT_SITES_ARIA: "perc.ui.design.modern@Assign page template {0} to sites",
  PT_SITES_TITLE: "perc.ui.design.modern@Assign template to sites",
  PT_SITES_HINT:
    "perc.ui.design.modern@Checked sites can use this template. Saving replaces the current assignment.",
  PT_SITES_SAVE: "perc.ui.design.modern@Save assignment",
  PT_SITES_CANCEL: "perc.ui.design.modern@Cancel",
  PT_SITES_LOADING: "perc.ui.design.modern@Loading site assignment…",
  PT_SITES_EMPTY: "perc.ui.design.modern@No sites available for assignment.",
  PT_SITES_ERROR: "perc.ui.design.modern@Could not save site assignment.",
  PT_SITES_LOAD_ERROR: "perc.ui.design.modern@Could not load site assignment.",
  PT_SITES_READONLY_HINT:
    "perc.ui.design.modern@Read-only base templates are not assigned to sites. Clone the template to create an assignable copy.",
  PT_SITES_SAVED: "perc.ui.design.modern@Site assignment saved for {0}.",
  PT_METADATA: "perc.ui.design.modern@HTML metadata",
  PT_METADATA_ARIA: "perc.ui.design.modern@Edit HTML metadata for page template {0}",
  PT_METADATA_TITLE: "perc.ui.design.modern@Template HTML metadata",
  PT_METADATA_LOADING: "perc.ui.design.modern@Loading template HTML metadata…",
  PT_METADATA_LOAD_ERROR:
    "perc.ui.design.modern@Could not load template HTML metadata.",
  PT_METADATA_SAVE: "perc.ui.design.modern@Save metadata",
  PT_METADATA_SAVED: "perc.ui.design.modern@Template HTML metadata saved.",
  PT_METADATA_SAVE_ERROR:
    "perc.ui.design.modern@Could not save template HTML metadata.",
  PT_METADATA_DIRTY: "perc.ui.design.modern@Unsaved metadata changes",
  PT_METADATA_DIRTY_CONFIRM:
    "perc.ui.design.modern@You have unsaved metadata changes. Leave without saving?",
  PT_METADATA_BACK: "perc.ui.design.modern@Page templates",
  PT_METADATA_BACK_ARIA:
    "perc.ui.design.modern@Back to page templates from HTML metadata",
  PT_METADATA_HEAD: "perc.ui.design.modern@Additional code in head",
  PT_METADATA_HEAD_HINT:
    "perc.ui.design.modern@Markup inserted into the page head (for example meta tags or styles).",
  PT_METADATA_AFTER_BODY_START:
    "perc.ui.design.modern@Code after body start",
  PT_METADATA_BEFORE_BODY_CLOSE:
    "perc.ui.design.modern@Code before body close",
  PT_METADATA_PROTECTED_REGION: "perc.ui.design.modern@Protected region",
  PT_METADATA_PROTECTED_REGION_TEXT:
    "perc.ui.design.modern@Protected region text",
  PT_METADATA_DOCTYPE: "perc.ui.design.modern@DocType",
  PT_METADATA_DOCTYPE_CUSTOM: "perc.ui.design.modern@Custom DocType",
  PT_IMPORT: "perc.ui.design.modern@Import XML",
  PT_IMPORT_ARIA:
    "perc.ui.design.modern@Import a CM1 page template XML file for a site",
  PT_IMPORT_TITLE: "perc.ui.design.modern@Import page template XML",
  PT_IMPORT_HINT:
    "perc.ui.design.modern@Uploads a CM1 page template XML export and creates the template for the chosen site.",
  PT_IMPORT_SITE: "perc.ui.design.modern@Site",
  PT_IMPORT_FILE: "perc.ui.design.modern@Template XML file",
  PT_IMPORT_SUBMIT: "perc.ui.design.modern@Import template",
  PT_IMPORT_CANCEL: "perc.ui.design.modern@Cancel",
  PT_IMPORT_ERROR: "perc.ui.design.modern@Could not import page template.",
  PT_IMPORT_FILE_REQUIRED: "perc.ui.design.modern@Choose a template XML file.",
  PT_IMPORT_SITE_REQUIRED: "perc.ui.design.modern@Choose a site.",
  PT_IMPORT_SUCCESS: "perc.ui.design.modern@Imported page template: {0}",
  PT_EXPORT: "perc.ui.design.modern@Export XML",
  PT_EXPORT_ARIA: "perc.ui.design.modern@Export page template {0} as XML",
  PT_EXPORT_SUCCESS: "perc.ui.design.modern@Exported page template XML: {0}",
  PT_EXPORT_ERROR: "perc.ui.design.modern@Could not export page template XML.",
  PT_OPEN_PAGE_TEMPLATES: "perc.ui.design.modern@Open in Page Templates",
  PT_OPEN_PAGE_TEMPLATES_ARIA:
    "perc.ui.design.modern@Open {0} in Page Templates",
  /** Page-template usage / impact check (#9709): pagesByTemplate drawer. */
  PT_USAGE_OPEN: "perc.ui.design.modern@Pages using this template",
  PT_USAGE_ARIA:
    "perc.ui.design.modern@Show pages using page template {0}",
  PT_USAGE_LOADING:
    "perc.ui.design.modern@Loading pages using this template…",
  PT_USAGE_EMPTY: "perc.ui.design.modern@No pages use this template.",
  PT_USAGE_ERROR:
    "perc.ui.design.modern@Could not load pages using this template.",
  PT_USAGE_RETRY: "perc.ui.design.modern@Retry",
  PT_USAGE_COUNT: "perc.ui.design.modern@{0} page(s) use this template.",
  PT_USAGE_PREV: "perc.ui.design.modern@Previous",
  PT_USAGE_NEXT: "perc.ui.design.modern@Next",
  PT_USAGE_OPEN_PAGE_ARIA:
    "perc.ui.design.modern@Open page {0} in Active Assembly",
  PT_USAGE_MORE: "perc.ui.design.modern@…and {0} more",
  PT_DELETE_AFFECTED_LOADING:
    "perc.ui.design.modern@Checking how many pages use this template…",
  PT_DELETE_AFFECTED_FALLBACK:
    "perc.ui.design.modern@Could not check affected pages. Pages may still use this template.",
} as const;

export type DesignMsgKey = keyof typeof KEYS;

/** Resolved Design SPA strings (TMX when loaded, English fallback after @). */
export const DESIGN_MSG: { [K in DesignMsgKey]: string } = new Proxy(
  {} as { [K in DesignMsgKey]: string },
  {
    get(_t, prop: string) {
      const key = KEYS[prop as DesignMsgKey];
      if (!key) return prop;
      return message(key);
    },
  },
);

/** Catalog keys for tests that assert raw TMX key strings. */
export const DESIGN_MSG_KEYS = KEYS;
