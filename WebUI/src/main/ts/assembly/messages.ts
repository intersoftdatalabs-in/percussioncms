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
 * TMX keys for the preview-first Active Assembly host (spec 996).
 */

export const ASSEMBLY_MSG = {
  TITLE: "perc.ui.assembly@Active Assembly",
  BADGE_PREVIEW: "perc.ui.assembly@Preview",
  CONTENT_ID: "perc.ui.assembly@Content",
  TEMPLATE_LABEL: "perc.ui.assembly@Template",
  TEMPLATE_PLACEHOLDER: "perc.ui.assembly@Select a page or snippet template",
  NOTE: "perc.ui.assembly@Assembled with the selected page or snippet template. Known single-line text, long text, HTML, link, whole-number, decimal-number, calendar-date, datetime, keyword, and yes-no fields edit inline and save through itemmanagement.",
  MISSING_ITEM: "perc.ui.assembly@Open Active Assembly from Explorer with a content item selected.",
  NO_TEMPLATE: "perc.ui.assembly@No page or snippet template is available for this item.",
  TEMPLATE_MISMATCH:
    "perc.ui.assembly@The requested template is not in the available list.",
  PREVIEW_FAILED: "perc.ui.assembly@Could not load the assembled preview.",
  LOADING: "perc.ui.assembly@Loading assembled preview…",
  IFRAME_TITLE: "perc.ui.assembly@Assembled preview",
  CLOSE: "perc.ui.assembly@Close",
  SLOTS: "perc.ui.assembly@Slots",
  SLOT_EMPTY: "perc.ui.assembly@No slots on this template.",
  SLOT_SELECT: "perc.ui.assembly@Select a slot",
  SLOT_ITEM: "perc.ui.assembly@Item",
  SLOT_ADD: "perc.ui.assembly@Add",
  SLOT_CREATE: "perc.ui.assembly@Create",
  SLOT_CREATE_TITLE: "perc.ui.assembly@Create in slot",
  SLOT_MOVE_UP: "perc.ui.assembly@Move up",
  SLOT_MOVE_DOWN: "perc.ui.assembly@Move down",
  SLOT_CHANGE: "perc.ui.assembly@Change template",
  SLOT_PREVIEW: "perc.ui.assembly@Preview snippet",
  SLOT_PREVIEW_FAILED: "perc.ui.assembly@Could not open the snippet preview",
  SLOT_EDIT: "perc.ui.assembly@Edit item",
  SLOT_EDIT_FAILED: "perc.ui.assembly@Could not open the item editor",
  SLOT_DRAG_HINT: "perc.ui.assembly@Drag to reorder",
  SLOT_CROSS_SLOT_HINT: "perc.ui.assembly@Drag to another slot to move",
  EDIT_OUTLINES: "perc.ui.assembly@Edit outlines",
  PREVIEW_ONLY: "perc.ui.assembly@Preview only",
  PREVIEW_ONLY_ON: "perc.ui.assembly@Preview only — edit outlines hidden",
  SLOT_CHANGE_TITLE: "perc.ui.assembly@Change template or slot",
  SLOT_REMOVE: "perc.ui.assembly@Remove",
  SLOT_NEEDS_SLOT: "perc.ui.assembly@Select a slot first",
  SLOT_NEEDS_ITEM: "perc.ui.assembly@Select an item in the slot first",
  SLOT_FAILED: "perc.ui.assembly@Could not update the slot",
  SLOT_BROWSER_TITLE: "perc.ui.assembly@Add to slot",
  SLOT_TYPE_LABEL: "perc.ui.assembly@Content type",
  SLOT_TEMPLATE_LABEL: "perc.ui.assembly@Snippet template",
  SLOT_FOLDER_LABEL: "perc.ui.assembly@Folder",
  SLOT_APPLY: "perc.ui.assembly@Apply",
  SLOT_CANCEL: "perc.ui.assembly@Cancel",
  WORKFLOW_BAR: "perc.ui.assembly@Page workflow and check-out",
  WORKFLOW_LOADING: "perc.ui.assembly@Loading workflow…",
  WORKFLOW_LOAD_FAILED: "perc.ui.assembly@Could not load the page workflow.",
  PAGE_STATE_REFRESH_FAILED:
    "perc.ui.assembly@Could not refresh the page check-out state.",
  WORKFLOW_STATE: "perc.ui.assembly@State",
  WORKFLOW_EMPTY: "perc.ui.assembly@No workflow transitions are available.",
  WORKFLOW_COMMENT: "perc.ui.assembly@Transition comment",
  WORKFLOW_REQUIRES_COMMENT: "perc.ui.assembly@requires comment",
  WORKFLOW_COMMENT_REQUIRED:
    "perc.ui.assembly@Enter a comment for this workflow transition.",
  WORKFLOW_COMMENT_NUL:
    "perc.ui.assembly@That transition comment contains a character that cannot be saved.",
  WORKFLOW_REFRESH: "perc.ui.assembly@Refresh",
  WORKFLOW_DONE: "perc.ui.assembly@Workflow transition completed.",
  WORKFLOW_FAILED: "perc.ui.assembly@Could not run this workflow transition.",
  CHECKOUT_OWNER: "perc.ui.assembly@Checked out to",
  CHECKOUT_NONE: "perc.ui.assembly@Not checked out",
  CHECKOUT_ACTION: "perc.ui.assembly@Check Out",
  CHECKOUT_DONE: "perc.ui.assembly@Checked out",
  CHECKOUT_CONFLICT:
    "perc.ui.assembly@This item is checked out by another user.",
  CHECKOUT_FAILED: "perc.ui.assembly@Could not check out this item.",
  CHECKIN_ACTION: "perc.ui.assembly@Check In",
  CHECKIN_DONE: "perc.ui.assembly@Checked in",
  CHECKIN_CONFLICT: "perc.ui.assembly@This item is not checked out to you.",
  CHECKIN_FAILED: "perc.ui.assembly@Could not check in this item.",
  FIELDS: "perc.ui.assembly@Fields",
  FIELD_EMPTY: "perc.ui.assembly@No known text, HTML, link, number, date, datetime, keyword, or yes-no fields on this item.",
  KEYWORD_EMPTY: "perc.ui.assembly@Select a keyword",
  YESNO_EMPTY: "perc.ui.assembly@Select yes or no",
  YESNO_YES: "perc.ui.assembly@Yes",
  YESNO_NO: "perc.ui.assembly@No",
  FIELD_SAVE: "perc.ui.assembly@Save fields",
  FIELD_SAVING: "perc.ui.assembly@Saving fields…",
  FIELD_SAVED: "perc.ui.assembly@Fields saved",
  FIELD_SAVE_FAILED: "perc.ui.assembly@Could not save fields",
  FIELD_REQUIRED: "perc.ui.assembly@This field is required.",
  FIELD_TEXT_NUL:
    "perc.ui.assembly@That text contains a character that cannot be saved.",
  FIELD_LONGTEXT_NUL:
    "perc.ui.assembly@That long text contains a character that cannot be saved.",
  FIELD_HTML_NUL:
    "perc.ui.assembly@That HTML contains a character that cannot be saved.",
  FIELD_LINK_NUL:
    "perc.ui.assembly@That link contains a character that cannot be saved.",
  FIELD_KEYWORD_NUL:
    "perc.ui.assembly@That keyword contains a character that cannot be saved.",
  FIELD_NUMBER: "perc.ui.assembly@Enter a whole number.",
  FIELD_DECIMAL: "perc.ui.assembly@Enter a number.",
  FIELD_DATE:
    "perc.ui.assembly@Enter a calendar date. A blank date does not clear a stored date.",
  FIELD_DATETIME: "perc.ui.assembly@Enter a date and time.",
  FIELD_YESNO: "perc.ui.assembly@Enter yes or no.",
  FIELD_INLINE: "perc.ui.assembly@Inline on preview",
  RICH_TOOLBAR: "perc.ui.assembly@Rich-text toolbar for {0}",
  RICH_BOLD: "perc.ui.assembly@Bold",
  RICH_ITALIC: "perc.ui.assembly@Italic",
  RICH_UNDERLINE: "perc.ui.assembly@Underline",
  RICH_BULLET: "perc.ui.assembly@Bulleted list",
  RICH_NUMBERED: "perc.ui.assembly@Numbered list",
  RICH_LINK: "perc.ui.assembly@Apply link",
  RICH_LINK_URL: "perc.ui.assembly@Link address",
  RICH_LINK_PLACEHOLDER: "perc.ui.assembly@https://example.com",
  RICH_LINK_INVALID:
    "perc.ui.assembly@That link address cannot be used. Use http, https, mailto, or a site path.",
  /**
   * Managed page/asset browse triggers + picker titles + failure notice
   * (#9571): the toolbar buttons open the host ContentBrowser; the titles
   * label that picker per kind; the failure copy covers unresolvable or
   * unsafe-scheme picks. Full 21-locale segments ship in CmsUi.tmx.
   */
  RICH_LINK_BROWSE: "perc.ui.assembly@Browse managed link",
  RICH_IMAGE_BROWSE: "perc.ui.assembly@Insert image",
  RICH_LINK_BROWSE_TITLE: "perc.ui.assembly@Link to a page or asset",
  RICH_IMAGE_BROWSE_TITLE: "perc.ui.assembly@Insert an image",
  RICH_BROWSE_FAILED: "perc.ui.assembly@That page or asset cannot be inserted here.",
  RICH_CLEAR: "perc.ui.assembly@Clear formatting",
  /**
   * Block-format parity (#9665): the Paragraph/H2–H4 selector aria label
   * and Paragraph option, the blockquote toggle, and the Unlink action
   * (enabled only inside a link). H2/H3/H4 option text stays literal,
   * mirroring the TipTap style select. Full 21-locale segments ship in
   * CmsUi.tmx.
   */
  RICH_BLOCK_FORMAT: "perc.ui.assembly@Block format",
  RICH_BLOCK_PARAGRAPH: "perc.ui.assembly@Paragraph",
  RICH_BLOCKQUOTE: "perc.ui.assembly@Blockquote",
  RICH_UNLINK: "perc.ui.assembly@Unlink",
  /**
   * Inline link/image attribute inspector (#9823, parent #8960): the toolbar
   * Attributes button + dialog, the link frame-target options, the image
   * attribute labels, the disabled hint, and the numeric-dimension notice.
   * The labels mirror the Content Editor's cataloged captions (Target,
   * Title, Alternate text, Width, Height) and Apply/Close reuse the existing
   * assembly catalog keys. Full 21-locale segments ship in CmsUi.tmx.
   */
  RICH_ATTR_INSPECTOR: "perc.ui.assembly@Attributes",
  RICH_ATTR_TARGET: "perc.ui.assembly@Target",
  RICH_ATTR_TITLE: "perc.ui.assembly@Title",
  RICH_ATTR_ALT: "perc.ui.assembly@Alternate text",
  RICH_ATTR_WIDTH: "perc.ui.assembly@Width",
  RICH_ATTR_HEIGHT: "perc.ui.assembly@Height",
  RICH_ATTR_TARGET_SELF: "perc.ui.assembly@Same window",
  RICH_ATTR_TARGET_BLANK: "perc.ui.assembly@New window",
  RICH_ATTR_TARGET_PARENT: "perc.ui.assembly@Parent window",
  RICH_ATTR_TARGET_TOP: "perc.ui.assembly@Top window",
  RICH_ATTR_DISABLED_HINT:
    "perc.ui.assembly@Select a link or an image to edit its attributes.",
  RICH_ATTR_DIMENSION_INVALID:
    "perc.ui.assembly@Width and height must be whole numbers.",
  RICH_ATTR_APPLY: "perc.ui.assembly@Apply",
  RICH_ATTR_CLOSE: "perc.ui.assembly@Close",
  /**
   * Extended formatting & table editing parity (#9845): the strikethrough,
   * subscript, and superscript toggles, the horizontal-rule insert, and the
   * table group (insert 3x3, then row/column add/delete and delete-table —
   * the edit controls stay disabled outside a table). Full 21-locale
   * segments ship in CmsUi.tmx.
   */
  RICH_STRIKETHROUGH: "perc.ui.assembly@Strikethrough",
  RICH_SUBSCRIPT: "perc.ui.assembly@Subscript",
  RICH_SUPERSCRIPT: "perc.ui.assembly@Superscript",
  RICH_HRULE: "perc.ui.assembly@Horizontal rule",
  RICH_TABLE_INSERT: "perc.ui.assembly@Insert table",
  RICH_TABLE_ADD_ROW: "perc.ui.assembly@Add row",
  RICH_TABLE_DELETE_ROW: "perc.ui.assembly@Delete row",
  RICH_TABLE_ADD_COL: "perc.ui.assembly@Add column",
  RICH_TABLE_DELETE_COL: "perc.ui.assembly@Delete column",
  RICH_TABLE_DELETE: "perc.ui.assembly@Delete table",
  /**
   * Alignment, indent/outdent, and code parity (#9914): the align and code
   * buttons reuse the cataloged editor keys ({@code perc.ui.editor@Align *},
   * {@code Inline code}, {@code Code block}); only the generic block
   * indent/outdent labels are new here (the editor's "... list item" labels
   * would misdescribe the plain-block padding step). Full 21-locale
   * segments ship in CmsUi.tmx.
   */
  RICH_INDENT: "perc.ui.assembly@Indent",
  RICH_OUTDENT: "perc.ui.assembly@Outdent",
  COMPARE_TITLE: "perc.ui.assembly@Compare revisions",
  COMPARE_TAB_FIELDS: "perc.ui.assembly@Fields",
  COMPARE_TAB_SLOTS: "perc.ui.assembly@Slots",
  COMPARE_TAB_RENDERED: "perc.ui.assembly@Rendered",
  COMPARE_REV1: "perc.ui.assembly@Revision 1",
  COMPARE_REV2: "perc.ui.assembly@Revision 2",
  COMPARE_SWAP: "perc.ui.assembly@Swap revisions",
  COMPARE_CHANGED_ONLY: "perc.ui.assembly@Show changed fields only",
  COMPARE_CHANGED: "perc.ui.assembly@Changed",
  COMPARE_SAME: "perc.ui.assembly@Same",
  COMPARE_LOADING: "perc.ui.assembly@Comparing revisions…",
  COMPARE_FAILED: "perc.ui.assembly@Could not compare these revisions.",
  COMPARE_NEEDS_TWO_REVISIONS:
    "perc.ui.assembly@This item has fewer than two revisions to compare.",
  COMPARE_NO_FIELDS: "perc.ui.assembly@No field differences to show.",
  COMPARE_NO_SLOTS: "perc.ui.assembly@This template has no slots.",
  COMPARE_NO_CHANGES: "perc.ui.assembly@No differences between these revisions.",
  COMPARE_SLOT_ADDED: "perc.ui.assembly@Added",
  COMPARE_SLOT_REMOVED: "perc.ui.assembly@Removed",
  COMPARE_SLOT_MOVED: "perc.ui.assembly@Moved",
  COMPARE_SLOT_RETEMPLATED: "perc.ui.assembly@Template changed",
  COMPARE_SLOT_UNCHANGED: "perc.ui.assembly@Unchanged",
  COMPARE_FRAME_LEFT: "perc.ui.assembly@Left revision preview",
  COMPARE_FRAME_RIGHT: "perc.ui.assembly@Right revision preview",
  COMPARE_CLOSE: "perc.ui.assembly@Close compare",
  COMPARE_PRESET: "perc.ui.assembly@Compare draft vs. published",
  COMPARE_BADGE_DRAFT: "perc.ui.assembly@Draft",
  COMPARE_BADGE_PUBLISHED: "perc.ui.assembly@Published",
  COMPARE_PRESET_NEVER_PUBLISHED:
    "perc.ui.assembly@This item has never been published.",
  COMPARE_PRESET_SAME_REVISION:
    "perc.ui.assembly@Draft and published are the same revision.",
  COMPARE_PRESET_PUBLISHED_UNAVAILABLE:
    "perc.ui.assembly@The published revision is not in the revision history.",
  /**
   * Inline token diff / raw toggle on the Fields tab (#9710, parent #8960).
   * The Rendered-tab viewport switcher reuses the cataloged design keys
   * ({@code perc.ui.design.modern@Preview viewport}, Desktop/Tablet/Mobile/
   * Custom, Custom width), so this slice adds only the three value-mode
   * strings below with full 21-locale TMX segments.
   */
  COMPARE_VALUE_MODE: "perc.ui.assembly@Field value display",
  COMPARE_VALUE_DIFF: "perc.ui.assembly@Diff",
  COMPARE_VALUE_RAW: "perc.ui.assembly@Raw",
  MODE_TABS_LABEL: "perc.ui.assembly@Page editor mode",
  MODE_CONTENT: "perc.ui.assembly@Content",
  MODE_LAYOUT: "perc.ui.assembly@Layout",
  MODE_STYLE: "perc.ui.assembly@Style",
  MODE_STYLE_NOTE:
    "perc.ui.assembly@Page-level CSS overrides save to this page only; the page template is not changed. Preview with the theme and viewport controls, then save the style overrides.",
  MODE_STYLE_TITLE: "perc.ui.assembly@Style overrides",
  STYLE_CSS_LABEL: "perc.ui.assembly@Page CSS override",
  STYLE_CSS_PLACEHOLDER: "perc.ui.assembly@.hero { color: #b91c1c; }",
  STYLE_OVERRIDE_SAVE: "perc.ui.assembly@Save style overrides",
  STYLE_OVERRIDE_SAVED: "perc.ui.assembly@Style overrides saved",
  STYLE_OVERRIDE_FAILED: "perc.ui.assembly@Could not save style overrides",
  STYLE_CSS_BLOCKED:
    "perc.ui.assembly@That CSS cannot be saved ({0}). Remove the blocked construct and try again.",
  STYLE_UNAVAILABLE:
    "perc.ui.assembly@Style overrides are not available for this item.",
  PAGE_REGIONS_TITLE: "perc.ui.assembly@Page regions",
  PAGE_REGIONS_EMPTY: "perc.ui.assembly@No page regions are available for this item.",
  PAGE_REGIONS_UNAVAILABLE:
    "perc.ui.assembly@Page region overrides are not available for this item. Slot arrangement above still works.",
  REGION_LOCKED: "perc.ui.assembly@Locked",
  REGION_UNLOCKED: "perc.ui.assembly@Unlocked",
  REGION_LOCKED_HINT:
    "perc.ui.assembly@Locked by the page template — read-only on this page",
  REGION_WIDGET: "perc.ui.assembly@Widget",
  REGION_WIDGET_TYPE_LABEL: "perc.ui.assembly@Widget to add",
  REGION_WIDGET_ADD: "perc.ui.assembly@Add widget",
  REGION_WIDGET_REMOVE_LABEL: "perc.ui.assembly@Remove {0}",
  REGION_WIDGET_MOVE_UP_LABEL: "perc.ui.assembly@Move {0} up",
  REGION_WIDGET_MOVE_DOWN_LABEL: "perc.ui.assembly@Move {0} down",
  /**
   * Cross-region move + duplicate widget actions (#9370) in the page
   * Layout-mode overrides panel: visible button labels, accessible
   * names composed from {0}=widget label / {1}=destination region, and
   * the role=status announcements wired through the host. The
   * destination select/button copy reuses the cataloged design keys
   * (LAYOUT_WIDGET_MOVE_DESTINATION* / LAYOUT_WIDGET_MOVE_TO_REGION)
   * so this slice adds only the strings below.
   */
  REGION_WIDGET_DUPLICATE: "perc.ui.assembly@Duplicate",
  REGION_WIDGET_DUPLICATE_LABEL: "perc.ui.assembly@Duplicate {0}",
  REGION_WIDGET_MOVE_TO_REGION_LABEL: "perc.ui.assembly@Move {0} to region {1}",
  REGION_WIDGET_MOVED_TO_REGION: "perc.ui.assembly@Widget {0} moved to region {1}.",
  REGION_WIDGET_DUPLICATED: "perc.ui.assembly@Widget {0} duplicated.",
  REGION_WIDGET_DRAG_HINT:
    "perc.ui.assembly@Drag to reorder or move to another region",
  /**
   * Page-region column-span controls (#9711, parent #8960): the hint
   * under the Page regions title and the role=status announcement made
   * after every span edit (select or Alt+[ / Alt+]). The Column span
   * select's own label, Full width option, per-option text, and aria
   * label reuse the cataloged design keys ({@code perc.ui.design.modern@
   * Column span} / {@code @Full width (no span)} / {@code @{0} of 12
   * columns} / {@code @Column span for region {0}}) — full ship-matrix
   * translations already — so this slice adds only the two strings
   * below, with full-locale TMX segments.
   */
  REGION_COLUMN_SPAN_HINT:
    "perc.ui.assembly@Column spans: use a region's Column span select, or focus a region and press Alt+[ / Alt+] to set its width from 1 to 12 columns.",
  REGION_COLUMN_SPAN_CHANGED:
    "perc.ui.assembly@Column span for region {0} set to {1}.",
  LAYOUT_OVERRIDE_SAVE: "perc.ui.assembly@Save layout overrides",
  LAYOUT_OVERRIDE_SAVED: "perc.ui.assembly@Layout overrides saved",
  LAYOUT_OVERRIDE_FAILED: "perc.ui.assembly@Could not save layout overrides",
  OVERRIDE_SAVE_CONTENT_DIRTY:
    "perc.ui.assembly@Save or discard your Content edits before saving page overrides.",
  SESSION_DIRTY: "perc.ui.assembly@Unsaved changes",
  SESSION_CLEAN: "perc.ui.assembly@No unsaved changes",
  REVIEW_REVERT_UNAVAILABLE:
    "perc.ui.assembly@Could not revert {0}: its original value is unavailable, so the change was left unchanged.",
  AUTOSAVE_RESTORE_PROMPT:
    "perc.ui.assembly@An unsaved draft from {0} is available.",
  AUTOSAVE_RESTORE: "perc.ui.assembly@Restore draft",
  AUTOSAVE_DISCARD: "perc.ui.assembly@Discard draft",
  AUTOSAVE_DISCARDED: "perc.ui.assembly@Unsaved draft discarded",
  CHECKIN_DIRTY:
    "perc.ui.assembly@Save or discard your edits before checking in.",
  CHECKOUT_FORBIDDEN:
    "perc.ui.assembly@You do not have permission to check out this item.",
  CHECKIN_FORBIDDEN:
    "perc.ui.assembly@You do not have permission to check in this item.",
  FIELD_SAVE_STALE:
    "perc.ui.assembly@Could not save: this item changed since you opened it. Reload before saving.",
  FIELD_CHOICE_NUL:
    "perc.ui.assembly@That choice contains a character that cannot be saved.",
  FIELD_IMAGE_ALT_NUL:
    "perc.ui.assembly@That alt text contains a character that cannot be saved.",
  IMAGE_ALT_LABEL: "perc.ui.assembly@{0} alt text",
  CHOICE_EMPTY: "perc.ui.assembly@Select a choice",
  /**
   * Metadata panel toggle (spec 998 T016). Reuses the cataloged page-editor
   * Metadata label (full ship-matrix translations) so this slice adds no new
   * perc.ui.assembly@ key while the assembly TMX backfill is separate.
   */
  METADATA_PANEL_TOGGLE: "perc.ui.webmgt.pageeditor.menu@Metadata",
  /**
   * Widget asset scope actions (spec 998 Phase 4, T018–T020 / #8969).
   * The Promote label reuses the cataloged editor key (full ship-matrix
   * translations) so this slice adds no duplicate; the remaining new
   * keys ship with full 21-locale segments in CmsUi.tmx.
   */
  ASSET_SCOPE_SHARED: "perc.ui.assembly@Shared asset",
  ASSET_SCOPE_LOCAL: "perc.ui.assembly@Local asset",
  ASSET_PROMOTE: "perc.ui.editor@Promote",
  ASSET_PROMOTE_NAME_LABEL: "perc.ui.assembly@Shared asset name",
  ASSET_PROMOTE_FOLDER_LABEL: "perc.ui.assembly@Shared asset folder",
  ASSET_PROMOTE_CONFIRM: "perc.ui.assembly@Promote to shared",
  ASSET_DETACH: "perc.ui.assembly@Detach to local",
  ASSET_USAGE: "perc.ui.assembly@Usage",
  ASSET_USAGE_PAGES: "perc.ui.assembly@Used on pages",
  ASSET_USAGE_TEMPLATES: "perc.ui.assembly@Used on templates",
  ASSET_USAGE_NONE: "perc.ui.assembly@No other usage found.",
  ASSET_USAGE_SHARED_WARNING:
    "perc.ui.assembly@This shared asset is used elsewhere. Editing it affects every page that uses it.",
  ASSET_USAGE_FAILED: "perc.ui.assembly@Could not load asset usage.",
  ASSET_USAGE_LOADING: "perc.ui.assembly@Loading asset usage…",
  ASSET_PROMOTED: "perc.ui.assembly@Asset promoted to shared.",
  ASSET_PROMOTE_FAILED: "perc.ui.assembly@Could not promote the asset to shared.",
  ASSET_DETACHED: "perc.ui.assembly@Asset detached to a local copy.",
  ASSET_DETACH_FAILED: "perc.ui.assembly@Could not detach the asset to local.",
  ASSET_CHANGE_LAYOUT_DIRTY:
    "perc.ui.assembly@Save or discard your layout edits before changing asset scope.",
  ASSET_BROWSE_BUTTON: "perc.ui.assembly@Browse shared assets",
  ASSET_BROWSE_TITLE: "perc.ui.assembly@Place shared asset",
  ASSET_PLACED: "perc.ui.assembly@Shared asset placed in region.",
  ASSET_PLACE_FAILED:
    "perc.ui.assembly@That shared asset cannot be placed in this region.",
  ASSET_DROP_CRITERIA_INCOMPATIBLE:
    "perc.ui.assembly@That shared asset is not compatible with any widget on this page, so it cannot be placed in this region.",
  ASSET_DROP_CRITERIA_LOOKUP_FAILED:
    "perc.ui.assembly@Could not verify that shared asset against this page's widget drop criteria, so nothing was placed.",
  ASSET_DROP_HINT: "perc.ui.assembly@Drop a shared asset here",
  /**
   * Inline widget-asset binary/image upload (spec 998 FR-010 / #9197).
   * Binary upload errors reuse the cataloged editor file/image keys so this
   * slice adds only the upload action, status, lock, and shared-warning
   * controls.
   */
  ASSET_BINARY_ACTION: "perc.ui.assembly@Upload or replace binary",
  ASSET_BINARY_UPLOADING: "perc.ui.assembly@Uploading…",
  ASSET_BINARY_DONE: "perc.ui.assembly@Asset binary updated.",
  ASSET_BINARY_EMPTY: "perc.ui.assembly@This asset has no image or file field.",
  ASSET_BINARY_LOCKED: "perc.ui.assembly@This asset is checked out to {0}.",
  ASSET_BINARY_SHARED_CONTINUE: "perc.ui.assembly@Upload to shared asset",
  ASSET_BINARY_RESOLVE_FAILED: "perc.ui.assembly@Could not load this widget asset.",
  /**
   * Page Layout/Style override undo/redo aria labels (#9244). Visible
   * Undo/Redo button text and the Desktop/Tablet/Mobile/Custom viewport
   * labels reuse the cataloged design keys ({@code perc.ui.design.modern@Undo},
   * {@code @Redo}, {@code @Preview viewport}, {@code @Desktop}, …) — full
   * ship-matrix translations already — so this slice adds only the two
   * override-specific aria strings, with full 21-locale TMX segments.
   * Panels compose the accessible name at runtime as
   * {@code <visible Undo/Redo label> — <this aria text>} (WCAG 2.5.3
   * label-in-name, #9259): TMX translations of these sentences do not
   * necessarily contain the translated visible label (e.g. de Redo:
   * visible {@code Wiederholen} vs aria {@code … wiederherstellen}),
   * so containment must not rely on translator wording.
   */
  OVERRIDE_UNDO_ARIA: "perc.ui.assembly@Undo last page override change",
  OVERRIDE_REDO_ARIA: "perc.ui.assembly@Redo page override change",
  /**
   * Widget-inspector validation messages (#9488, codex round): the pure
   * {@code pageWidgetInspectorIssues} helper returns codes + args and
   * the panel renders them through these TMX keys ({0} = widget or
   * property name). Full 21-locale segments ship in CmsUi.tmx.
   */
  WIDGET_INSPECTOR_NAME_REQUIRED: "perc.ui.assembly@Widget name is required.",
  WIDGET_INSPECTOR_NAME_DUPLICATE:
    "perc.ui.assembly@Widget name '{0}' is already in use.",
  WIDGET_INSPECTOR_PROPERTY_NAME_REQUIRED:
    "perc.ui.assembly@Property name is required.",
  WIDGET_INSPECTOR_PROPERTY_DUPLICATE:
    "perc.ui.assembly@Duplicate property '{0}'.",
  WIDGET_INSPECTOR_PROPERTY_VALUE_INVALID_JSON:
    "perc.ui.assembly@Property '{0}' value must be valid JSON.",
  /**
   * Persisted page-template switching (#9661, parent #8960): the header
   * preview selector now carries the Preview template label so it can
   * never be confused with the Change page template button (which
   * reuses the fully translated Explorer dialog keys for its title,
   * label, Save/Cancel, and saved/failed notices). The remaining keys
   * are the region-override warning copy (known at-risk regions vs.
   * unchecked generic), the session-guard notices (dirty, checked
   * out, write-locked), the no-choices notice, and the
   * saved-but-refresh-failed notice. Full 21-locale segments ship in
   * CmsUi.tmx.
   */
  PAGE_TEMPLATE_PREVIEW_LABEL: "perc.ui.assembly@Preview template",
  PAGE_TEMPLATE_SWITCH_CURRENT:
    "perc.ui.assembly@Current page template: {0}",
  PAGE_TEMPLATE_SWITCH_WARNING_RISK:
    "perc.ui.assembly@Page-owned overrides in {0} may not map onto the target template. They stay on this page, but check the layout after switching.",
  PAGE_TEMPLATE_SWITCH_WARNING_UNKNOWN:
    "perc.ui.assembly@This page has overrides in {0}. The target template regions could not be checked, so those overrides may not map onto it. Check the layout after switching.",
  PAGE_TEMPLATE_SWITCH_WARNING_LOADING:
    "perc.ui.assembly@Checking the target template regions…",
  PAGE_TEMPLATE_SWITCH_WARNING_UNKNOWN_SOURCE:
    "perc.ui.assembly@The saved page overrides could not be checked, so they may not map onto the target template. Check the layout after switching.",
  PAGE_TEMPLATE_SWITCH_DIRTY:
    "perc.ui.assembly@Save or discard your edits before changing the page template.",
  PAGE_TEMPLATE_SWITCH_BLOCKED:
    "perc.ui.assembly@The page template cannot be changed right now. Wait for the current action to finish and try again.",
  PAGE_TEMPLATE_SWITCH_CHECKED_OUT:
    "perc.ui.assembly@This page is checked out to {0}, so its template cannot be changed here.",
  PAGE_TEMPLATE_SWITCH_NO_CHOICES:
    "perc.ui.assembly@No page template is available for this page.",
  PAGE_TEMPLATE_SWITCH_REFRESH_FAILED:
    "perc.ui.assembly@Page template changed, but the preview could not be refreshed. Reload the editor to see the new template.",
  /**
   * Create template from page (#9802, parent #8960): the header action and
   * dialog copy for turning this page's layout/head content into a new
   * template (the dialog's name label, validation, and submit copy reuse
   * the cataloged design create-template keys). DONE names the created
   * template ({0}); DIRTY mirrors the switch session guard. Full
   * 21-locale segments ship in CmsUi.tmx.
   */
  CREATE_FROM_PAGE_ACTION: "perc.ui.assembly@Create template from page",
  CREATE_FROM_PAGE_HINT:
    "perc.ui.assembly@Creates a new template from this page's layout and head content, moves this page's head content into the new template, and switches this page to the new template.",
  CREATE_FROM_PAGE_DIRTY:
    "perc.ui.assembly@Save or discard your edits before creating a template from this page.",
  CREATE_FROM_PAGE_NO_SITE:
    "perc.ui.assembly@The site for this page could not be determined, so a template cannot be created from it here.",
  CREATE_FROM_PAGE_FAILED:
    "perc.ui.assembly@Could not create a template from this page.",
  CREATE_FROM_PAGE_DONE:
    "perc.ui.assembly@Template {0} created from this page. This page now uses the new template.",
  CREATE_FROM_PAGE_OPEN_TEMPLATE: "perc.ui.assembly@Open template in Design",
  /**
   * Unused / orphan assets inspector (#9843, parent #8960): the Layout-mode
   * drawer section listing orphaned asset-widget relationships for this page
   * ({@code GET /asset/unusedAssets/{pageId}}) with a confirmation-gated
   * clear ({@code POST /asset/clearOrphanAssetsWidgetRelationship}) that
   * reports structured per-item outcomes. The Refresh button and Cancel
   * button reuse the cataloged workflow/slot keys, so this slice adds only
   * the strings below. Full 21-locale segments ship in CmsUi.tmx.
   */
  ORPHAN_ASSETS_TITLE: "perc.ui.assembly@Unused / orphan assets",
  ORPHAN_ASSETS_NOTE:
    "perc.ui.assembly@Removing widgets or switching page templates can leave asset relationships behind. Clearing removes only the relationship; the asset itself is kept.",
  ORPHAN_ASSETS_EMPTY: "perc.ui.assembly@No unused assets found for this page.",
  ORPHAN_ASSETS_LOADING: "perc.ui.assembly@Loading unused assets…",
  ORPHAN_ASSETS_LOAD_FAILED:
    "perc.ui.assembly@Could not load the unused assets for this page.",
  ORPHAN_ASSETS_SELECT_LABEL:
    "perc.ui.assembly@Select {0} to clear its orphan relationship",
  ORPHAN_ASSETS_CLEAR: "perc.ui.assembly@Clear orphan relationships",
  ORPHAN_ASSETS_CLEAR_CONFIRM_PROMPT:
    "perc.ui.assembly@Clear the orphan relationships for {0} selected asset(s)? The assets themselves are not deleted.",
  ORPHAN_ASSETS_CLEAR_CONFIRM: "perc.ui.assembly@Clear relationships",
  ORPHAN_ASSETS_CLEARED:
    "perc.ui.assembly@Cleared {0} orphan asset relationship(s).",
  ORPHAN_ASSETS_CLEAR_FAILED_COUNT:
    "perc.ui.assembly@{0} orphan asset relationship(s) could not be cleared.",
  ORPHAN_ASSETS_CLEAR_FAILED:
    "perc.ui.assembly@Could not clear the orphan relationships.",
  ORPHAN_ASSETS_SKIPPED:
    "perc.ui.assembly@{0} could not be cleared because its widget could not be identified.",
};
