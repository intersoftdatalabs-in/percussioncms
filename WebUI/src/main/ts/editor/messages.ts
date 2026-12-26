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

export const EDITOR_MSG = {
  TITLE: "perc.ui.editor@Content Editor",
  BADGE_EDIT: "perc.ui.editor@Edit",
  BADGE_VIEW: "perc.ui.editor@View",
  CONTENT_ID: "perc.ui.editor@Content",
  REVISION: "perc.ui.editor@Revision",
  TYPE_LABEL: "perc.ui.editor@Type",
  PAGE_TEMPLATE: "perc.ui.editor@Page template",
  CHECKOUT: "perc.ui.editor@Checked out to",
  MISSING_ITEM:
    "perc.ui.editor@Open an item from Explorer or Home, or create one from Home → Create.",
  LOADING: "perc.ui.editor@Loading item fields…",
  LOAD_FAILED: "perc.ui.editor@Could not load this item for editing.",
  LOAD_RETRY: "perc.ui.editor@Retry",
  SAVE: "perc.ui.editor@Save",
  SAVING: "perc.ui.editor@Saving…",
  SAVE_AND_CLOSE: "perc.ui.editor@Save & close",
  SAVE_FAILED: "perc.ui.editor@Could not save the item.",
  SAVE_STALE:
    "perc.ui.editor@This item was saved with a newer revision. Reload and try again.",
  SAVE_STALE_RETRY:
    "perc.ui.editor@Reload latest and retry save",
  SAVED: "perc.ui.editor@Saved",
  REVERT: "perc.ui.editor@Revert changes",
  AUTOSAVE_NOTICE:
    "perc.ui.editor@An unsaved draft from before the reload is available. Restore it or discard it — restoring never overwrites the saved item until you save.",
  AUTOSAVE_RESTORE: "perc.ui.editor@Restore draft",
  AUTOSAVE_DISCARD: "perc.ui.editor@Discard draft",
  AUTOSAVE_DISCARD_CONFIRM:
    "perc.ui.editor@Discard the unsaved draft? This cannot be undone.",
  AUTOSAVE_DISCARD_CONFIRM_BUTTON: "perc.ui.editor@Yes, discard draft",
  AUTOSAVE_DISCARD_KEEP: "perc.ui.editor@Keep draft",
  AUTOSAVE_DISCARDED:
    "perc.ui.editor@Unsaved draft discarded. The form keeps the saved values.",
  AUTOSAVE_DISCARDED_DISMISS: "perc.ui.editor@Dismiss",
  SAVE_RELOAD_FAILED:
    "perc.ui.editor@Saved, but the latest values could not be reloaded. Retry the load to see the current values.",
  FIELD_REQUIRED: "perc.ui.editor@This field is required.",
  FIELD_INVALID_DATE: "perc.ui.editor@Enter a valid date.",
  INVALID_DATE_SAVE:
    "perc.ui.editor@Correct invalid dates before saving.",
  REQUIRED_SAVE:
    "perc.ui.editor@Fill in the required fields before saving.",
  FIELD_ERROR_SUMMARY:
    "perc.ui.editor@Correct the fields listed below, then save again.",
  REQUIRED_CHECKIN:
    "perc.ui.editor@Fill in the required fields before checking in.",
  CHECKIN: "perc.ui.editor@Check In",
  CHECKIN_COMMENT: "perc.ui.editor@Revision comment",
  CHECKIN_COMMENT_HINT:
    "perc.ui.editor@Optional comment stored with this check-in. Leave blank to check in without a comment.",
  CHECKIN_COMMENT_NUL:
    "perc.ui.editor@That check-in comment contains a character that cannot be saved.",
  CHECKIN_CONFIRM: "perc.ui.editor@Check in",
  CHECKIN_CANCEL: "perc.ui.editor@Cancel",
  CHECKOUT_ACTION: "perc.ui.editor@Check Out",
  CHECKOUT_FORBIDDEN:
    "perc.ui.editor@You are not allowed to check out this item.",
  CHECKOUT_CONFLICT:
    "perc.ui.editor@This item is checked out to another user.",
  CHECKIN_FORBIDDEN:
    "perc.ui.editor@You are not allowed to check in this item.",
  CHECKIN_CONFLICT:
    "perc.ui.editor@This item is not checked out to you.",
  CHECKOUT_FAILED: "perc.ui.editor@Could not check out this item.",
  CHECKIN_FAILED: "perc.ui.editor@Could not check in this item.",
  FORCE_CHECKIN: "perc.ui.editor@Force Check-in",
  CONFIRM_FORCE_CHECKIN:
    "perc.ui.editor@Force check-in this item? Other users will lose their checkout.",
  FORCE_CHECKIN_FORBIDDEN:
    "perc.ui.editor@You are not allowed to force check-in this item.",
  FORCE_CHECKIN_NOT_FOUND: "perc.ui.editor@This item was not found.",
  FORCE_CHECKIN_CONFLICT:
    "perc.ui.editor@This item is not checked out, so it cannot be force checked in.",
  FORCE_CHECKIN_FAILED: "perc.ui.editor@Could not force check-in this item.",
  CLOSE: "perc.ui.editor@Close",
  EMPTY: "perc.ui.editor@This content type has no editable text fields.",
  LOCKED: "perc.ui.editor@This item is checked out to another user.",
  HTML_LABEL: "perc.ui.editor@Rich text",
  HTML_UNSAFE:
    "perc.ui.editor@That HTML contains script or event markup that cannot be saved.",
  HTML_BAD_REQUEST: "perc.ui.editor@That HTML could not be saved.",
  HTML_FORBIDDEN: "perc.ui.editor@You are not allowed to save that HTML.",
  HTML_CLEAR: "perc.ui.editor@Clear HTML",
  HTML_INVALID_SAVE:
    "perc.ui.editor@Correct the HTML fields before saving.",
  HTML_NUL:
    "perc.ui.editor@That HTML contains a character that cannot be saved.",
  TIPTAP_TOOLBAR: "perc.ui.editor@Formatting toolbar",
  TIPTAP_GROUP_HISTORY: "perc.ui.editor@History",
  TIPTAP_GROUP_FORMATTING: "perc.ui.editor@Text formatting",
  TIPTAP_GROUP_STYLE: "perc.ui.editor@Style",
  TIPTAP_GROUP_ALIGNMENT: "perc.ui.editor@Text alignment",
  TIPTAP_GROUP_LISTS: "perc.ui.editor@Lists",
  TIPTAP_GROUP_LINKS: "perc.ui.editor@Links",
  TIPTAP_GROUP_COLOR: "perc.ui.editor@Color",
  TIPTAP_TEXT_COLOR: "perc.ui.editor@Text color",
  TIPTAP_HIGHLIGHT_COLOR: "perc.ui.editor@Highlight color",
  TIPTAP_TEXT_STYLE_CLEAR: "perc.ui.editor@Clear text styling",
  TIPTAP_BOOKMARK: "perc.ui.editor@Bookmark",
  TIPTAP_BOOKMARK_NAME: "perc.ui.editor@Bookmark name",
  /** Bookmark anchor-name example input (#8823): language-neutral example anchor token. */
  TIPTAP_BOOKMARK_NAME_PLACEHOLDER: "perc.ui.editor@section-1",
  TIPTAP_BOOKMARK_APPLY: "perc.ui.editor@Apply bookmark",
  TIPTAP_BOOKMARK_CLOSE: "perc.ui.editor@Close bookmark editor",
  TIPTAP_BOOKMARK_EMPTY_HINT:
    "perc.ui.editor@Leave the name empty to remove the bookmark.",
  TIPTAP_BOOKMARK_UNSAFE:
    "perc.ui.editor@That bookmark name cannot be used.",
  TIPTAP_GROUP_CODE: "perc.ui.editor@Code",
  TIPTAP_GROUP_TABLES: "perc.ui.editor@Tables",
  TIPTAP_UNDO: "perc.ui.editor@Undo",
  TIPTAP_REDO: "perc.ui.editor@Redo",
  TIPTAP_BOLD: "perc.ui.editor@Bold",
  TIPTAP_ITALIC: "perc.ui.editor@Italic",
  TIPTAP_UNDERLINE: "perc.ui.editor@Underline",
  TIPTAP_STRIKETHROUGH: "perc.ui.editor@Strikethrough",
  TIPTAP_BLOCKQUOTE: "perc.ui.editor@Blockquote",
  TIPTAP_STYLE: "perc.ui.editor@Text style",
  TIPTAP_STYLE_PARAGRAPH: "perc.ui.editor@Paragraph",
  TIPTAP_ALIGN_LEFT: "perc.ui.editor@Align left",
  TIPTAP_ALIGN_CENTER: "perc.ui.editor@Align center",
  TIPTAP_ALIGN_RIGHT: "perc.ui.editor@Align right",
  TIPTAP_ALIGN_JUSTIFY: "perc.ui.editor@Justify",
  TIPTAP_BULLET_LIST: "perc.ui.editor@Bullet list",
  TIPTAP_NUMBERED_LIST: "perc.ui.editor@Numbered list",
  TIPTAP_OUTDENT: "perc.ui.editor@Outdent list item",
  TIPTAP_INDENT: "perc.ui.editor@Indent list item",
  TIPTAP_LINK: "perc.ui.editor@Link",
  TIPTAP_UNLINK: "perc.ui.editor@Remove link",
  TIPTAP_LINK_URL: "perc.ui.editor@Link address",
  TIPTAP_LINK_URL_PLACEHOLDER: "perc.ui.editor@https://…",
  TIPTAP_LINK_APPLY: "perc.ui.editor@Apply link",
  TIPTAP_LINK_CLOSE: "perc.ui.editor@Close link editor",
  TIPTAP_LINK_EMPTY_HINT:
    "perc.ui.editor@Leave the address empty to remove the link.",
  TIPTAP_LINK_UNSAFE:
    "perc.ui.editor@That link address cannot be used.",
  TIPTAP_CODE_INLINE: "perc.ui.editor@Inline code",
  TIPTAP_CODE_BLOCK: "perc.ui.editor@Code block",
  TIPTAP_TABLE_INSERT: "perc.ui.editor@Insert table",
  TIPTAP_TABLE_ADD_COLUMN: "perc.ui.editor@Add column",
  TIPTAP_TABLE_REMOVE_COLUMN: "perc.ui.editor@Remove column",
  TIPTAP_TABLE_MERGE_CELLS: "perc.ui.editor@Merge cells",
  TIPTAP_TABLE_SPLIT_CELL: "perc.ui.editor@Split cell",
  TIPTAP_TABLE_DELETE: "perc.ui.editor@Delete table",
  TIPTAP_TABLE_CAPTION: "perc.ui.editor@Table caption",
  TIPTAP_TABLE_CAPTION_TEXT: "perc.ui.editor@Caption text",
  TIPTAP_TABLE_CAPTION_APPLY: "perc.ui.editor@Apply caption",
  TIPTAP_TABLE_CAPTION_CLOSE: "perc.ui.editor@Close caption editor",
  TIPTAP_TABLE_CAPTION_EMPTY_HINT:
    "perc.ui.editor@Leave the caption empty to remove it.",
  TIPTAP_TABLE_PROPERTIES: "perc.ui.editor@Table properties",
  TIPTAP_TABLE_HEADER_ROW: "perc.ui.editor@First row is a header row",
  TIPTAP_TABLE_HEADER_COL: "perc.ui.editor@First column is a header column",
  TIPTAP_TABLE_SUMMARY: "perc.ui.editor@Table summary",
  TIPTAP_TABLE_SUMMARY_EMPTY_HINT:
    "perc.ui.editor@Leave the summary empty to remove it.",
  TIPTAP_TABLE_PROPERTIES_APPLY: "perc.ui.editor@Apply table properties",
  TIPTAP_TABLE_PROPERTIES_CLOSE: "perc.ui.editor@Close table properties editor",
  TIPTAP_PERC_GROUP: "perc.ui.editor@Percussion content",
  TIPTAP_PERC_INLINE_LINK: "perc.ui.editor@Insert inline link",
  TIPTAP_PERC_INLINE_IMAGE: "perc.ui.editor@Insert inline image",
  TIPTAP_PERC_INLINE_TEMPLATE: "perc.ui.editor@Insert inline template",
  TIPTAP_PERC_INSERT_HTML: "perc.ui.editor@Insert HTML fragment",
  TIPTAP_PERC_GLOBAL_VARIABLE: "perc.ui.editor@Insert global variable",
  TIPTAP_PERC_MORE_LINK: "perc.ui.editor@Insert more link",
  TIPTAP_PERC_MORE_LINK_BADGE: "perc.ui.editor@More",
  TIPTAP_PERC_MORE_LINK_BADGE_LABEL: "perc.ui.editor@More link marker",
  TIPTAP_PERC_SOURCE: "perc.ui.editor@View HTML source",
  TIPTAP_PERC_CLOSE: "perc.ui.editor@Close",
  TIPTAP_PERC_APPLY: "perc.ui.editor@Apply",
  TIPTAP_PERC_LINK_URL: "perc.ui.editor@Link address or CMS path",
  TIPTAP_PERC_LINK_TEXT: "perc.ui.editor@Link text",
  TIPTAP_PERC_LINK_TITLE: "perc.ui.editor@Title",
  TIPTAP_PERC_LINK_TARGET: "perc.ui.editor@Target",
  TIPTAP_PERC_LINK_TARGET_SAME: "perc.ui.editor@Same window",
  TIPTAP_PERC_LINK_TARGET_BLANK: "perc.ui.editor@New window",
  TIPTAP_PERC_LINK_TARGET_PARENT: "perc.ui.editor@Parent window",
  TIPTAP_PERC_LINK_TARGET_TOP: "perc.ui.editor@Top window",
  TIPTAP_PERC_IMAGE_SRC: "perc.ui.editor@Image address or CMS path",
  TIPTAP_PERC_IMAGE_ALT: "perc.ui.editor@Alternate text",
  TIPTAP_PERC_IMAGE_DECORATIVE: "perc.ui.editor@Decorative image",
  TIPTAP_PERC_IMAGE_WIDTH: "perc.ui.editor@Width",
  TIPTAP_PERC_IMAGE_HEIGHT: "perc.ui.editor@Height",
  TIPTAP_PERC_IMAGE_ALIGN: "perc.ui.editor@Alignment",
  TIPTAP_PERC_IMAGE_ALIGN_NONE: "perc.ui.editor@No alignment",
  TIPTAP_PERC_IMAGE_ALIGN_LEFT: "perc.ui.editor@Left",
  TIPTAP_PERC_IMAGE_ALIGN_RIGHT: "perc.ui.editor@Right",
  TIPTAP_PERC_IMAGE_ALIGN_TOP: "perc.ui.editor@Top",
  TIPTAP_PERC_IMAGE_ALIGN_MIDDLE: "perc.ui.editor@Middle",
  TIPTAP_PERC_IMAGE_ALIGN_BOTTOM: "perc.ui.editor@Bottom",
  TIPTAP_PERC_TEMPLATE_PATH: "perc.ui.editor@Template path",
  TIPTAP_PERC_TEMPLATE_TEXT: "perc.ui.editor@Template text",
  TIPTAP_PERC_TEMPLATE_SELECT: "perc.ui.editor@Snippet template",
  TIPTAP_PERC_TEMPLATE_LOADING: "perc.ui.editor@Loading templates…",
  TIPTAP_PERC_TEMPLATE_FAILED:
    "perc.ui.editor@Could not load templates for the selected item.",
  TIPTAP_PERC_TEMPLATE_EMPTY:
    "perc.ui.editor@No snippet templates are available for the selected item.",
  TIPTAP_PERC_HTML_CONTENT: "perc.ui.editor@HTML fragment",
  TIPTAP_PERC_VARIABLE_NAME: "perc.ui.editor@Global variable",
  TIPTAP_PERC_VARIABLE_LOADING: "perc.ui.editor@Loading global variables…",
  TIPTAP_PERC_VARIABLE_FAILED:
    "perc.ui.editor@Could not load global variables.",
  TIPTAP_PERC_SOURCE_CONTENT: "perc.ui.editor@HTML source",
  TIPTAP_PERC_REQUIRED: "perc.ui.editor@Fill in the required fields.",
  TIPTAP_PERC_BROWSE: "perc.ui.editor@Browse…",
  TIPTAP_PERC_SITE_PATH_PLACEHOLDER: "perc.ui.editor@/Sites/…",
  TIPTAP_PERC_ASSET_PATH_PLACEHOLDER: "perc.ui.editor@/Assets/…",
  TIPTAP_PERC_PICK_TITLE: "perc.ui.editor@Pick CMS content",
  TIPTAP_PERC_PICK_PATH: "perc.ui.editor@Folder",
  TIPTAP_PERC_PICK_LIST: "perc.ui.editor@List",
  TIPTAP_PERC_PICK_SEARCH: "perc.ui.editor@Search",
  TIPTAP_PERC_PICK_QUERY: "perc.ui.editor@Search CMS content",
  TIPTAP_PERC_PICK_USE: "perc.ui.editor@Use selected",
  TIPTAP_PERC_PICK_EMPTY: "perc.ui.editor@No content found.",
  TIPTAP_PERC_PICK_FAILED: "perc.ui.editor@Content lookup failed.",
  TIPTAP_PERC_PICK_LOADING: "perc.ui.editor@Loading…",
  TIPTAP_PERC_PICK_RESOLVE_FAILED:
    "perc.ui.editor@Could not read the selected item.",
  LONGTEXT_INVALID:
    "perc.ui.editor@That long text contains a character that cannot be saved.",
  LONGTEXT_BAD_REQUEST: "perc.ui.editor@That long text could not be saved.",
  LONGTEXT_FORBIDDEN:
    "perc.ui.editor@You are not allowed to save that long text.",
  LONGTEXT_CLEAR: "perc.ui.editor@Clear long text",
  LONGTEXT_INVALID_SAVE:
    "perc.ui.editor@Correct the long text fields before saving.",
  NUMBER_INVALID: "perc.ui.editor@Enter a valid number.",
  NUMBER_RANGE: "perc.ui.editor@That number is outside the allowed range.",
  NUMBER_NUL:
    "perc.ui.editor@That number contains a character that cannot be saved.",
  NUMBER_NUL_SAVE: "perc.ui.editor@Correct the number fields before saving.",
  NUMBER_INVALID_SAVE:
    "perc.ui.editor@Correct the number fields before saving.",
  NUMBER_BAD_REQUEST: "perc.ui.editor@That number could not be saved.",
  NUMBER_FORBIDDEN: "perc.ui.editor@You are not allowed to save that number.",
  NUMBER_CLEAR: "perc.ui.editor@Clear number",
  YESNO_EMPTY: "perc.ui.editor@Select yes or no",
  YESNO_YES: "perc.ui.editor@Yes",
  YESNO_NO: "perc.ui.editor@No",
  YESNO_CLEAR: "perc.ui.editor@Clear yes-no",
  YESNO_NUL:
    "perc.ui.editor@That yes-no value contains a character that cannot be saved.",
  YESNO_NUL_SAVE: "perc.ui.editor@Correct the yes-no fields before saving.",
  YESNO_BAD_REQUEST: "perc.ui.editor@That yes-no value could not be saved.",
  YESNO_FORBIDDEN:
    "perc.ui.editor@You are not allowed to save that yes-no value.",
  TEXT_INVALID:
    "perc.ui.editor@That text contains a character that cannot be saved.",
  TEXT_INVALID_SAVE:
    "perc.ui.editor@Correct the text fields before saving.",
  TEXT_BAD_REQUEST: "perc.ui.editor@That text could not be saved.",
  TEXT_FORBIDDEN: "perc.ui.editor@You are not allowed to save that text.",
  TEXT_CLEAR: "perc.ui.editor@Clear text",
  LINK_INVALID: "perc.ui.editor@Enter a content id or a site path.",
  LINK_INVALID_SAVE:
    "perc.ui.editor@Correct the link fields before saving.",
  LINK_NUL:
    "perc.ui.editor@That link contains a character that cannot be saved.",
  LINK_BAD_REQUEST: "perc.ui.editor@That link could not be saved.",
  LINK_NOT_FOUND: "perc.ui.editor@That link target was not found.",
  LINK_FORBIDDEN: "perc.ui.editor@You are not allowed to use that link target.",
  LINK_CLEAR: "perc.ui.editor@Clear link",
  LINK_BROWSE: "perc.ui.editor@Browse for link target",
  LINK_TARGET: "perc.ui.editor@Target",
  TABLE_ADD_ROW: "perc.ui.editor@Add row",
  TABLE_REMOVE_ROW: "perc.ui.editor@Remove row",
  CHILD_TABLE_MOVE_UP: "perc.ui.editor@Move row up",
  CHILD_TABLE_MOVE_DOWN: "perc.ui.editor@Move row down",
  TABLE_NUL:
    "perc.ui.editor@That table cell contains a character that cannot be saved.",
  TABLE_NUL_SAVE:
    "perc.ui.editor@Correct the table fields before saving.",
  FILE_CHOOSE: "perc.ui.editor@Choose file",
  FILE_NONE: "perc.ui.editor@No file attached",
  FILE_FORBIDDEN:
    "perc.ui.editor@You are not allowed to upload a file for this item.",
  FILE_TOO_LARGE: "perc.ui.editor@That file is too large to upload.",
  FILE_BAD_REQUEST: "perc.ui.editor@That file could not be uploaded.",
  IMAGE_CHOOSE: "perc.ui.editor@Choose image",
  IMAGE_NONE: "perc.ui.editor@No image attached",
  IMAGE_FORBIDDEN:
    "perc.ui.editor@You are not allowed to upload an image for this item.",
  IMAGE_TOO_LARGE: "perc.ui.editor@That image is too large to upload.",
  IMAGE_BAD_REQUEST: "perc.ui.editor@That image could not be uploaded.",
  IMAGE_CONFLICT: "perc.ui.editor@That image was not replaced.",
  FILE_CONFLICT: "perc.ui.editor@That file was not replaced.",
  FILE_DOWNLOAD: "perc.ui.editor@Download",
  FILE_DOWNLOAD_EMPTY: "perc.ui.editor@This field has no file to download.",
  FILE_DOWNLOAD_FORBIDDEN:
    "perc.ui.editor@You are not allowed to download this field.",
  FILE_DOWNLOAD_NOT_FOUND: "perc.ui.editor@This field was not found.",
  FILE_DOWNLOAD_FAILED: "perc.ui.editor@Could not download this field.",
  FILE_CLEAR: "perc.ui.editor@Clear",
  FILE_CLEAR_FORBIDDEN:
    "perc.ui.editor@You are not allowed to clear this field.",
  FILE_CLEAR_BAD_REQUEST: "perc.ui.editor@That field could not be cleared.",
  FILE_NUL:
    "perc.ui.editor@That file name contains a character that cannot be saved.",
  FILE_NUL_SAVE: "perc.ui.editor@Correct the file fields before saving.",
  IMAGE_NUL:
    "perc.ui.editor@That image name contains a character that cannot be saved.",
  IMAGE_NUL_SAVE: "perc.ui.editor@Correct the image fields before saving.",
  IMAGE_ALT: "perc.ui.editor@Alternative text",
  KEYWORD_EMPTY: "perc.ui.editor@Select a keyword",
  KEYWORD_CLEAR: "perc.ui.editor@Clear keyword",
  KEYWORD_NUL:
    "perc.ui.editor@That keyword contains a character that cannot be saved.",
  DATE_CLEAR: "perc.ui.editor@Clear date",
  DATE_NUL:
    "perc.ui.editor@That date contains a character that cannot be saved.",
  DATE_NUL_SAVE: "perc.ui.editor@Correct the date fields before saving.",
  DATETIME_NUL:
    "perc.ui.editor@That date and time contains a character that cannot be saved.",
  DATETIME_NUL_SAVE:
    "perc.ui.editor@Correct the date and time fields before saving.",
  DATE_BAD_REQUEST: "perc.ui.editor@That date could not be saved.",
  DATE_FORBIDDEN: "perc.ui.editor@You are not allowed to save that date.",
  KEYWORD_NOT_IN_CATALOG:
    "perc.ui.editor@{0} is not one of the keyword catalog choices.",
  KEYWORD_INVALID_SAVE:
    "perc.ui.editor@Correct the keyword fields before saving.",
  KEYWORD_BAD_REQUEST: "perc.ui.editor@That keyword could not be saved.",
  KEYWORD_FORBIDDEN:
    "perc.ui.editor@You are not allowed to save that keyword.",
  CHOICE_EMPTY: "perc.ui.editor@Select a choice",
  CHOICE_CLEAR: "perc.ui.editor@Clear choice",
  CHOICE_NUL:
    "perc.ui.editor@That choice contains a character that cannot be saved.",
  CHOICE_NOT_IN_CATALOG:
    "perc.ui.editor@{0} is not one of the choice catalog.",
  CHOICE_INVALID_SAVE:
    "perc.ui.editor@Correct the choice fields before saving.",
  CHOICE_BAD_REQUEST: "perc.ui.editor@That choice could not be saved.",
  CHOICE_FORBIDDEN:
    "perc.ui.editor@You are not allowed to save that choice.",
  COMMUNITY_EMPTY: "perc.ui.editor@Select a community",
  COMMUNITY_NUL:
    "perc.ui.editor@That community contains a character that cannot be saved.",
  COMMUNITY_NUL_SAVE:
    "perc.ui.editor@Correct the community fields before saving.",
  COMMUNITY_BAD_REQUEST: "perc.ui.editor@That community could not be saved.",
  COMMUNITY_FORBIDDEN:
    "perc.ui.editor@You are not allowed to save that community.",
  BADGE_PROMOTE: "perc.ui.editor@Promote",
  PROMOTE: "perc.ui.editor@Promote revision",
  PROMOTE_HINT:
    "perc.ui.editor@Restore a prior revision as the current version. The item is checked in first if you have it checked out.",
  PROMOTE_REVISION: "perc.ui.editor@Revision",
  PROMOTE_FAILED: "perc.ui.editor@Could not promote this revision.",
  PROMOTED: "perc.ui.editor@Revision promoted.",
  PROMOTE_NONE: "perc.ui.editor@No revisions are available to promote.",
  WORKFLOW_LABEL: "perc.ui.editor@Workflow",
  WORKFLOW_STATE: "perc.ui.editor@State",
  WORKFLOW_EMPTY: "perc.ui.editor@No workflow transitions are available.",
  WORKFLOW_COMMENT: "perc.ui.editor@Transition comment",
  WORKFLOW_UNAUTHORIZED:
    "perc.ui.editor@That workflow transition is not allowed for this item.",
  WORKFLOW_COMMENT_REQUIRED:
    "perc.ui.editor@Enter a comment before running this transition.",
  WORKFLOW_TRIGGER_REQUIRES_COMMENT: "perc.ui.editor@requires comment",
  WORKFLOW_COMMENT_NUL:
    "perc.ui.editor@That transition comment contains a character that cannot be saved.",
  WORKFLOW_ASSIGNEES: "perc.ui.editor@Ad-hoc assignees",
  WORKFLOW_ASSIGNEE_ADD: "perc.ui.editor@Add assignee",
  WORKFLOW_ASSIGNEE_REMOVE: "perc.ui.editor@Remove assignee",
  WORKFLOW_ASSIGNEES_REQUIRED:
    "perc.ui.editor@Choose at least one assignee before running this transition.",
  WORKFLOW_ASSIGNEE_TITLE: "perc.ui.editor@Choose assignees",
  WORKFLOW_ASSIGNEE_BODY:
    "perc.ui.editor@This transition needs ad-hoc assignees. Confirm to run it with the people you chose.",
  WORKFLOW_ASSIGNEE_CANCEL: "perc.ui.editor@Cancel",
  WORKFLOW_ASSIGNEE_CONFIRM: "perc.ui.editor@Run transition",
  WORKFLOW_ASSIGNEE_BUSY: "perc.ui.editor@Running transition…",
  WORKFLOW_BAD_REQUEST: "perc.ui.editor@That workflow transition was rejected.",
  WORKFLOW_CONFLICT:
    "perc.ui.editor@That workflow transition could not run because the item state rejected it.",
  WORKFLOW_FAILED: "perc.ui.editor@Could not run this workflow transition.",
  WORKFLOW_LOAD_FAILED:
    "perc.ui.editor@Could not load the workflow transitions. Retry the load to see the available transitions.",
  WORKFLOW_DONE: "perc.ui.editor@Workflow transition completed.",
  WORKFLOW_DELEGATED: "perc.ui.editor@Delegated to {0}.",
  DELEGATION_LABEL: "perc.ui.editor@Delegation",
  DELEGATION_OPEN: "perc.ui.editor@Show delegation",
  DELEGATION_HIDE: "perc.ui.editor@Hide delegation",
  DELEGATION_CURRENT: "perc.ui.editor@Currently assigned",
  DELEGATION_NONE: "perc.ui.editor@Nobody is assigned to this item.",
  DELEGATION_ASSIGNEES: "perc.ui.editor@Assignees",
  DELEGATION_ADD: "perc.ui.editor@Add assignee",
  DELEGATION_REMOVE: "perc.ui.editor@Remove assignee",
  DELEGATION_SAVE: "perc.ui.editor@Save assignees",
  DELEGATION_CANCEL: "perc.ui.editor@Cancel",
  DELEGATION_SAVING: "perc.ui.editor@Saving assignees…",
  DELEGATION_SAVED: "perc.ui.editor@Assignees updated.",
  DELEGATION_NUL:
    "perc.ui.editor@That assignee name contains a character that cannot be saved.",
  DELEGATION_BAD_REQUEST: "perc.ui.editor@Those assignees were rejected.",
  DELEGATION_FORBIDDEN:
    "perc.ui.editor@You do not have assignee or admin rights to delegate this item.",
  DELEGATION_CONFLICT:
    "perc.ui.editor@This item cannot be delegated from its current state.",
  DELEGATION_FAILED: "perc.ui.editor@Could not update the assignees.",
  DELEGATION_LOAD_FAILED:
    "perc.ui.editor@Could not load the current assignees. Retry the load to see who is assigned.",
  WORKFLOW_CHANGE: "perc.ui.editor@Change workflow",
  WORKFLOW_CHANGE_APPLY: "perc.ui.editor@Save workflow",
  WORKFLOW_CHANGE_EMPTY: "perc.ui.editor@Select a workflow.",
  WORKFLOW_CHANGE_UNCHANGED: "perc.ui.editor@That item is already on this workflow.",
  WORKFLOW_CHANGE_FORBIDDEN:
    "perc.ui.editor@That workflow is not allowed for this item.",
  WORKFLOW_CHANGE_FAILED: "perc.ui.editor@Could not change this item's workflow.",
  WORKFLOW_CHANGED: "perc.ui.editor@Workflow changed.",
  APPROVE_REJECT_APPROVE: "perc.ui.editor@Approve",
  APPROVE_REJECT_REJECT: "perc.ui.editor@Reject",
  APPROVE_REJECT_APPROVING: "perc.ui.editor@Approving…",
  APPROVE_REJECT_REJECTING: "perc.ui.editor@Rejecting…",
  APPROVE_REJECT_TITLE_APPROVE: "perc.ui.editor@Approve this item",
  APPROVE_REJECT_TITLE_REJECT: "perc.ui.editor@Reject this item",
  APPROVE_REJECT_BODY:
    "perc.ui.editor@This runs the {0} workflow transition on the open item.",
  APPROVE_REJECT_CANCEL: "perc.ui.editor@Cancel",
  APPROVE_REJECT_DONE_APPROVE: "perc.ui.editor@Item approved.",
  APPROVE_REJECT_DONE_REJECT: "perc.ui.editor@Item rejected.",
  PUBLISH_NOW: "perc.ui.editor@Publish now",
  PUBLISHING: "perc.ui.editor@Publishing…",
  CONFIRM_PUBLISH_NOW: "perc.ui.editor@Publish this item now?",
  PUBLISH_DONE: "perc.ui.editor@Publish started.",
  PUBLISH_FAILED: "perc.ui.editor@Could not publish this item.",
  PUBLISH_TITLE: "perc.ui.editor@Publish now",
  PUBLISH_CONFIRM: "perc.ui.editor@Publish",
  PUBLISH_CANCEL: "perc.ui.editor@Cancel",
  PUBLISH_FORBIDDEN:
    "perc.ui.editor@You are not allowed to publish this item.",
  PUBLISH_REJECTED:
    "perc.ui.editor@The publish request was rejected. The item was not published.",
  PUBLISH_CONFLICT:
    "perc.ui.editor@This item cannot be published right now. It was not published.",
  PUBLISH_UNAVAILABLE:
    "perc.ui.editor@Publish now is only available for pages and assets.",
  SCHEDULE: "perc.ui.editor@Schedule",
  SCHEDULE_LOADING: "perc.ui.editor@Loading schedule…",
  SCHEDULE_SAVING: "perc.ui.editor@Saving schedule…",
  SCHEDULE_DONE: "perc.ui.editor@Schedule saved.",
  SCHEDULE_FAILED: "perc.ui.editor@Could not save the publish schedule.",
  SCHEDULE_LOAD_FAILED: "perc.ui.editor@Could not load the publish schedule.",
  SCHEDULE_REFRESH_FAILED:
    "perc.ui.editor@The schedule was saved, but the workflow and check-out state could not be refreshed. Your changes are preserved; retry the refresh before saving.",
  SCHEDULE_FORBIDDEN:
    "perc.ui.editor@You are not allowed to change the publish schedule.",
  SCHEDULE_INVALID:
    "perc.ui.editor@Those publish dates are not valid. Correct them and try again.",
  CLEAR_SCHEDULE: "perc.ui.editor@Clear schedule",
  CLEAR_SCHEDULE_LOADING: "perc.ui.editor@Loading schedule…",
  CLEAR_SCHEDULE_TITLE: "perc.ui.editor@Clear the publish schedule",
  CLEAR_SCHEDULE_BODY:
    "perc.ui.editor@Clear the start and removal dates for this item?",
  CLEAR_SCHEDULE_CURRENT: "perc.ui.editor@Current dates",
  CLEAR_SCHEDULE_NONE: "perc.ui.editor@This item has no scheduled dates.",
  CLEAR_SCHEDULE_CONFIRM: "perc.ui.editor@Clear dates",
  CLEAR_SCHEDULE_CANCEL: "perc.ui.editor@Cancel",
  CLEAR_SCHEDULE_DONE: "perc.ui.editor@Publish schedule cleared.",
  CLEAR_SCHEDULE_FAILED: "perc.ui.editor@Could not clear the publish schedule.",
  CLEAR_SCHEDULE_FORBIDDEN:
    "perc.ui.editor@You are not allowed to clear the publish schedule.",
  CLEAR_SCHEDULE_INVALID:
    "perc.ui.editor@Those publish dates could not be cleared.",
  CLEAR_SCHEDULE_CONFLICT: "perc.ui.editor@The publish schedule was not cleared.",
  CLEAR_SCHEDULE_STILL_SET:
    "perc.ui.editor@The publish schedule still has dates. It was not cleared.",
  APPROVE_INCREMENTAL: "perc.ui.editor@Approve for incremental",
  APPROVE_INCREMENTAL_BUSY: "perc.ui.editor@Approving…",
  APPROVE_INCREMENTAL_TITLE: "perc.ui.editor@Approve onto the incremental queue",
  APPROVE_INCREMENTAL_BODY:
    "perc.ui.editor@Approve this page or asset onto the incremental publish queue?",
  APPROVE_INCREMENTAL_CONFIRM: "perc.ui.editor@Approve",
  APPROVE_INCREMENTAL_CANCEL: "perc.ui.editor@Cancel",
  APPROVE_INCREMENTAL_DONE: "perc.ui.editor@Approved onto the incremental queue",
  APPROVE_INCREMENTAL_FAILED:
    "perc.ui.editor@Could not approve this item onto the incremental queue.",
  APPROVE_INCREMENTAL_FORBIDDEN:
    "perc.ui.editor@You are not allowed to approve this item onto the incremental queue.",
  APPROVE_INCREMENTAL_REJECTED:
    "perc.ui.editor@This item could not be queued for incremental publish.",
  APPROVE_INCREMENTAL_CONFLICT:
    "perc.ui.editor@Approval was blocked. The item was not queued.",
  APPROVE_INCREMENTAL_UNAVAILABLE:
    "perc.ui.editor@Only a page or asset can be approved onto the incremental queue.",
  UNAPPROVE_INCREMENTAL: "perc.ui.editor@Unapprove from incremental",
  UNAPPROVE_INCREMENTAL_BUSY: "perc.ui.editor@Unapproving…",
  UNAPPROVE_INCREMENTAL_TITLE:
    "perc.ui.editor@Unapprove from the incremental queue",
  UNAPPROVE_INCREMENTAL_BODY:
    "perc.ui.editor@Remove approval from this page or asset on the incremental publish queue?",
  UNAPPROVE_INCREMENTAL_CONFIRM: "perc.ui.editor@Unapprove",
  UNAPPROVE_INCREMENTAL_CANCEL: "perc.ui.editor@Cancel",
  UNAPPROVE_INCREMENTAL_DONE:
    "perc.ui.editor@Unapproved from the incremental queue",
  UNAPPROVE_INCREMENTAL_FAILED:
    "perc.ui.editor@Could not unapprove this item on the incremental queue.",
  UNAPPROVE_INCREMENTAL_FORBIDDEN:
    "perc.ui.editor@You are not allowed to unapprove this item on the incremental queue.",
  UNAPPROVE_INCREMENTAL_REJECTED:
    "perc.ui.editor@This item could not be unapproved on the incremental queue.",
  UNAPPROVE_INCREMENTAL_CONFLICT:
    "perc.ui.editor@Unapprove was blocked. The item stays approved.",
  UNAPPROVE_INCREMENTAL_UNAVAILABLE:
    "perc.ui.editor@Only a page or asset can be unapproved on the incremental queue.",
  REMOVE_INCREMENTAL: "perc.ui.editor@Remove from incremental",
  REMOVE_INCREMENTAL_BUSY: "perc.ui.editor@Removing…",
  REMOVE_INCREMENTAL_TITLE:
    "perc.ui.editor@Remove from the incremental queue",
  REMOVE_INCREMENTAL_BODY:
    "perc.ui.editor@Remove this page or asset from the incremental publish queue?",
  REMOVE_INCREMENTAL_CONFIRM: "perc.ui.editor@Remove",
  REMOVE_INCREMENTAL_CANCEL: "perc.ui.editor@Cancel",
  REMOVE_INCREMENTAL_DONE:
    "perc.ui.editor@Removed from the incremental queue",
  REMOVE_INCREMENTAL_FAILED:
    "perc.ui.editor@Could not remove this item from the incremental queue.",
  REMOVE_INCREMENTAL_FORBIDDEN:
    "perc.ui.editor@You are not allowed to remove this item from the incremental queue.",
  REMOVE_INCREMENTAL_REJECTED:
    "perc.ui.editor@This item could not be removed from the incremental queue.",
  REMOVE_INCREMENTAL_CONFLICT:
    "perc.ui.editor@Remove was blocked. The item stays on the queue.",
  REMOVE_INCREMENTAL_UNAVAILABLE:
    "perc.ui.editor@Only a page or asset can be removed from the incremental queue.",
  STAGE: "perc.ui.editor@Stage",
  STAGING: "perc.ui.editor@Staging…",
  CONFIRM_STAGE: "perc.ui.editor@Stage this item?",
  STAGE_DONE: "perc.ui.editor@Item staged.",
  STAGE_FAILED: "perc.ui.editor@Could not stage this item.",
  STAGE_UNAVAILABLE:
    "perc.ui.editor@Stage is only available for saved pages and assets.",
  REMOVE_FROM_STAGING: "perc.ui.editor@Remove from staging",
  REMOVING_FROM_STAGING: "perc.ui.editor@Removing from staging…",
  CONFIRM_REMOVE_FROM_STAGING:
    "perc.ui.editor@Remove this item from staging?",
  REMOVE_FROM_STAGING_DONE: "perc.ui.editor@Item removed from staging.",
  REMOVE_FROM_STAGING_FAILED:
    "perc.ui.editor@Could not remove this item from staging.",
  REMOVE_FROM_STAGING_UNAVAILABLE:
    "perc.ui.editor@Remove from staging is only available for saved pages and assets.",
  PUBLISHING_HISTORY: "perc.ui.editor@Publishing history",
  TAKE_DOWN: "perc.ui.editor@Take down",
  TAKING_DOWN: "perc.ui.editor@Taking down…",
  CONFIRM_TAKE_DOWN:
    "perc.ui.editor@Take down (unpublish) this item from its site?",
  CONFIRM_TAKE_DOWN_LINKED: "perc.ui.editor@Pages that link to this item:",
  TAKEDOWN_DONE: "perc.ui.editor@Item taken down.",
  TAKEDOWN_FAILED: "perc.ui.editor@Could not take down this item.",
  TAKEDOWN_UNAVAILABLE:
    "perc.ui.editor@Take down is only available for saved pages and assets.",
  PREVIEW: "perc.ui.editor@Preview",
  PREVIEWING: "perc.ui.editor@Opening preview…",
  PREVIEW_DONE: "perc.ui.editor@Preview opened.",
  PREVIEW_FAILED: "perc.ui.editor@Could not preview this item.",
  PREVIEW_UNAVAILABLE:
    "perc.ui.editor@Preview is only available for pages and assets.",
  PREVIEW_TEMPLATE: "perc.ui.editor@Preview template",
  PREVIEW_TEMPLATE_CURRENT: "perc.ui.editor@Current template",
  PREVIEW_TEMPLATE_FAILED:
    "perc.ui.editor@Could not preview with that template.",
  CONFIRM_PREVIEW_UNSAVED:
    "perc.ui.editor@Preview the last saved revision? Unsaved edits are not included.",
  CONFIRM_LEAVE_UNSAVED:
    "perc.ui.editor@Leave without saving? Unsaved edits will be discarded.",
  UNSAVED_CLOSE_TITLE: "perc.ui.editor@Unsaved changes",
  UNSAVED_CLOSE_BODY:
    "perc.ui.editor@You have unsaved edits. Save them before leaving?",
  UNSAVED_CLOSE_DISCARD: "perc.ui.editor@Discard changes",
  UNSAVED_CLOSE_CANCEL: "perc.ui.editor@Cancel",
  REVIEW_OPEN: "perc.ui.editor@Review changes",
  REVIEW_TITLE: "perc.ui.editor@Review unsaved changes",
  REVIEW_CLOSE: "perc.ui.editor@Close review",
  REVIEW_EMPTY: "perc.ui.editor@No unsaved changes.",
  REVIEW_REVERT_FIELD: "perc.ui.editor@Revert {0}",
  REVIEW_ANNOUNCE_OPEN:
    "perc.ui.editor@Reviewing {0} changed fields.",
  REVIEW_ANNOUNCE_REVERTED:
    "perc.ui.editor@Reverted {0}. {1} changed fields remaining.",
  REVIEW_ANNOUNCE_ALL_REVERTED:
    "perc.ui.editor@All changes reverted. No unsaved changes.",
  REVIEW_STAGED: 'perc.ui.editor@Staged file "{0}"',
  REVIEW_REMOVED: "perc.ui.editor@(removed)",
  REVIEW_CHILD_NEW_ROW: "perc.ui.editor@(new row)",
  REVIEW_STORED_FILE: "perc.ui.editor@(stored file)",
  REVIEW_ALT_LABEL: "perc.ui.editor@{0} alternative text",
  OPEN_FOLDER: "perc.ui.editor@Open folder",
  OPENING_FOLDER: "perc.ui.editor@Opening folder…",
  OPEN_FOLDER_NONE:
    "perc.ui.editor@This item is not in a folder, so Explorer was not opened.",
  OPEN_FOLDER_FORBIDDEN:
    "perc.ui.editor@You are not allowed to open this item's folder.",
  OPEN_FOLDER_NOT_FOUND:
    "perc.ui.editor@This item was not found. Explorer was not opened.",
  OPEN_FOLDER_FAILED: "perc.ui.editor@Could not open this item's folder.",
  NEW_COPY: "perc.ui.editor@New copy",
  PROMOTABLE_VERSION: "perc.ui.editor@Promotable version",
  COPYING: "perc.ui.editor@Creating copy…",
  CONFIRM_NEW_COPY: "perc.ui.editor@Create a new copy of this item in the same folder?",
  CONFIRM_PROMOTABLE:
    "perc.ui.editor@Create a promotable version of this item in the same folder?",
  COPY_FAILED: "perc.ui.editor@Could not create a copy of this item.",
  COPY_CONFLICT:
    "perc.ui.editor@That folder already holds an item with this name.",
  COPY_FORBIDDEN: "perc.ui.editor@You are not allowed to copy this item.",
  COPY_NOT_FOUND: "perc.ui.editor@This item was not found.",
  COPY_UNAVAILABLE: "perc.ui.editor@Copy is only available while editing an item.",
  COPY_TO_FOLDER: "perc.ui.editor@Copy to folder",
  COPY_TO_FOLDER_DONE:
    "perc.ui.editor@Copied into the chosen folder. This editor stays on the original item.",
  COPY_BAD_REQUEST: "perc.ui.editor@The destination folder was not valid.",
  MOVE_TO_FOLDER: "perc.ui.editor@Move to folder",
  MOVING: "perc.ui.editor@Moving…",
  MOVE_DONE:
    "perc.ui.editor@Item moved. This editor is still open on the same item.",
  MOVE_FAILED: "perc.ui.editor@Could not move this item.",
  MOVE_FORBIDDEN: "perc.ui.editor@You are not allowed to move this item.",
  MOVE_NOT_FOUND:
    "perc.ui.editor@This item or the destination folder was not found.",
  MOVE_CONFLICT:
    "perc.ui.editor@That folder already has an item with this name, or the destination is not a folder.",
  MOVE_SAME_FOLDER:
    "perc.ui.editor@Choose a different folder. This item is already there.",
  MOVE_UNAVAILABLE:
    "perc.ui.editor@Move is only available while editing an item.",
  RECYCLE: "perc.ui.editor@Recycle",
  RECYCLING: "perc.ui.editor@Recycling…",
  CONFIRM_RECYCLE:
    "perc.ui.editor@Move this item to the recycle bin? It will leave the folder and this editor.",
  RECYCLED: "perc.ui.editor@Item moved to the recycle bin.",
  RECYCLE_FAILED: "perc.ui.editor@Could not recycle this item.",
  RECYCLE_FORBIDDEN: "perc.ui.editor@You are not allowed to recycle this item.",
  RECYCLE_NOT_FOUND: "perc.ui.editor@This item was not found.",
  RECYCLE_CONFLICT:
    "perc.ui.editor@This item cannot be recycled because it is in use or checked out.",
  RECYCLE_FOLDER: "perc.ui.editor@Folders cannot be recycled from the editor.",
  RECYCLE_UNAVAILABLE:
    "perc.ui.editor@Recycle is only available while editing an item.",
  RESTORE_PRIOR_REVISION: "perc.ui.editor@Restore prior revision",
  RESTORING: "perc.ui.editor@Restoring…",
  RESTORE_CONFIRM:
    "perc.ui.editor@Restore the selected revision as the current version? Unsaved edits will be lost.",
  RESTORE_FAILED: "perc.ui.editor@Could not restore the prior revision.",
  RESTORE_FORBIDDEN:
    "perc.ui.editor@You are not allowed to restore a revision of this item.",
  RESTORE_NOT_FOUND:
    "perc.ui.editor@This item or revision was not found.",
  RESTORE_UNAVAILABLE:
    "perc.ui.editor@Restoring a prior revision is only available while editing an item.",
  RESTORE_NONE:
    "perc.ui.editor@No prior revisions are available to restore.",
  RESTORE_LOAD_FAILED:
    "perc.ui.editor@Could not load the revisions for this item.",
  RESTORED: "perc.ui.editor@Prior revision restored.",
  RESTORE_REVISION_LABEL: "perc.ui.editor@Revision",
  RESTORE_OPEN: "perc.ui.editor@Show revisions",
  RESTORE_HIDE: "perc.ui.editor@Hide revisions",
  COMPARE: "perc.ui.editor@Compare revisions",
  COMPARING: "perc.ui.editor@Comparing…",
  COMPARE_FROM: "perc.ui.editor@From revision",
  COMPARE_TO: "perc.ui.editor@To revision",
  COMPARE_NEED_TWO:
    "perc.ui.editor@Pick two different revisions to compare.",
  COMPARE_SAME:
    "perc.ui.editor@Choose two different revisions. The same revision is not a diff.",
  COMPARE_EMPTY:
    "perc.ui.editor@These revisions have no field differences.",
  COMPARE_FAILED: "perc.ui.editor@Could not compare these revisions.",
  COMPARE_FORBIDDEN:
    "perc.ui.editor@You are not allowed to compare revisions of this item.",
  COMPARE_NOT_FOUND:
    "perc.ui.editor@This item or revision was not found for compare.",
  COMPARE_LOAD_HINT:
    "perc.ui.editor@Revision history could not be loaded, so compare is unavailable.",
  COMPARE_COL_FIELD: "perc.ui.editor@Field",
  COMPARE_COL_LEFT: "perc.ui.editor@Older value",
  COMPARE_COL_RIGHT: "perc.ui.editor@Newer value",
  COMPARE_CHANGED: "perc.ui.editor@Changed",
  COMPARE_UNCHANGED: "perc.ui.editor@Unchanged",
  COMPARE_CHANGED_ONLY: "perc.ui.editor@Show changed fields only",
  COMPARE_COL_RESTORE: "perc.ui.editor@Restore",
  COMPARE_USE_LEFT: "perc.ui.editor@Use older value",
  COMPARE_USE_RIGHT: "perc.ui.editor@Use newer value",
  COMPARE_WORD_DIFF: "perc.ui.editor@Show word-level changes",
  COMPARE_CELL_EXPAND: "perc.ui.editor@Show {0} unchanged words",
  COMPARE_CELL_COLLAPSE: "perc.ui.editor@Show less",
  COMPARE_TOOLBAR_LABEL: "perc.ui.editor@Revision compare controls",
  COMPARE_PREV_CHANGE: "perc.ui.editor@Previous change",
  COMPARE_NEXT_CHANGE: "perc.ui.editor@Next change",
  COMPARE_NAV_STATUS: "perc.ui.editor@Change {0} of {1}: {2}",
  COMPARE_FIELD_RESTORED:
    "perc.ui.editor@Field value copied into the draft. Save to keep it.",
  COMPARE_FIELD_UNAVAILABLE:
    "perc.ui.editor@Restoring a field value is only available while editing an item.",
  RELATED_TITLE: "perc.ui.editor@Related content",
  RELATED_LOADING: "perc.ui.editor@Loading related content…",
  RELATED_EMPTY: "perc.ui.editor@No related content for this item.",
  RELATED_FORBIDDEN:
    "perc.ui.editor@You are not allowed to list related content for this item.",
  RELATED_FAILED: "perc.ui.editor@Could not load related content.",
  RELATED_CHANGE_TEMPLATE: "perc.ui.editor@Change template",
  RELATED_CHANGE_TITLE: "perc.ui.editor@Change snippet template",
  RELATED_TEMPLATE_LABEL: "perc.ui.editor@Snippet template",
  RELATED_TEMPLATE_APPLY: "perc.ui.editor@Apply",
  RELATED_TEMPLATE_CANCEL: "perc.ui.editor@Cancel",
  RELATED_TEMPLATE_NEEDS:
    "perc.ui.editor@Choose a snippet template before applying.",
  RELATED_TEMPLATE_FAILED:
    "perc.ui.editor@Could not change the snippet template.",
  RELATED_TEMPLATE_FORBIDDEN:
    "perc.ui.editor@You are not allowed to change this snippet template.",
  RELATED_TEMPLATE_NOT_FOUND:
    "perc.ui.editor@That related item or template was not found.",
  RELATED_TEMPLATE_BAD_REQUEST:
    "perc.ui.editor@That snippet template is not allowed for this slot.",
  RELATED_TEMPLATE_SAVED: "perc.ui.editor@Snippet template updated.",
  RELATED_MOVE_SLOT: "perc.ui.editor@Move to slot",
  RELATED_MOVE_SLOT_TITLE: "perc.ui.editor@Move to another slot",
  RELATED_MOVE_SLOT_LABEL: "perc.ui.editor@Destination slot",
  RELATED_MOVE_SLOT_PLACEHOLDER: "perc.ui.editor@Choose a slot…",
  RELATED_MOVE_SLOT_DO: "perc.ui.editor@Move to slot",
  RELATED_MOVE_SLOT_NEEDS:
    "perc.ui.editor@Choose a destination slot before moving.",
  RELATED_MOVE_SLOT_SAME:
    "perc.ui.editor@That item is already in this slot.",
  RELATED_MOVE_SLOT_NO_TEMPLATE:
    "perc.ui.editor@That related item has no snippet template to move.",
  RELATED_MOVE_SLOT_NOT_ALLOWED:
    "perc.ui.editor@That slot is not on this page.",
  RELATED_MOVE_SLOT_SAVED: "perc.ui.editor@Related item moved to the slot.",
  RELATED_MOVE_SLOT_FAILED:
    "perc.ui.editor@Could not move the related item to the slot.",
  RELATED_MOVE_SLOT_BAD_REQUEST:
    "perc.ui.editor@That move is not allowed for this slot.",
  RELATED_MOVE_SLOT_FORBIDDEN:
    "perc.ui.editor@You are not allowed to move this related item.",
  RELATED_MOVE_SLOT_NOT_FOUND:
    "perc.ui.editor@That related item was not found.",
  RELATED_INSERT: "perc.ui.editor@Insert existing item",
  RELATED_ITEM_ID: "perc.ui.editor@Existing item id",
  RELATED_PICK: "perc.ui.editor@Pick from folder",
  RELATED_PICK_TITLE: "perc.ui.editor@Choose a page or asset",
  RELATED_PICK_PATH: "perc.ui.editor@Folder path",
  RELATED_PICK_LIST: "perc.ui.editor@List folder",
  RELATED_PICK_USE: "perc.ui.editor@Use this item",
  RELATED_PICK_EMPTY: "perc.ui.editor@No pages or assets in this folder.",
  RELATED_PICK_LOADING: "perc.ui.editor@Loading folder…",
  RELATED_PICK_FAILED: "perc.ui.editor@Could not list that folder.",
  RELATED_PICK_FORBIDDEN: "perc.ui.editor@You are not allowed to list that folder.",
  RELATED_SLOT: "perc.ui.editor@Slot",
  RELATED_INSERTING: "perc.ui.editor@Inserting…",
  RELATED_INSERT_BAD:
    "perc.ui.editor@That related item could not be inserted. Check the item id and slot.",
  RELATED_INSERT_FORBIDDEN:
    "perc.ui.editor@You are not allowed to insert related content on this item.",
  RELATED_INSERT_NOT_FOUND:
    "perc.ui.editor@That item or slot was not found.",
  RELATED_INSERT_FAILED: "perc.ui.editor@Could not insert the related item.",
  RELATED_QUICK_ADD: "perc.ui.editor@New related item",
  RELATED_QUICK_ADD_TITLE: "perc.ui.editor@Create and attach a related item",
  RELATED_QUICK_ADD_HINT:
    "perc.ui.editor@Choose a content type and a folder. The new item is created and attached to the selected slot.",
  RELATED_QUICK_ADD_TYPE: "perc.ui.editor@Content type",
  RELATED_QUICK_ADD_TYPES_FAILED:
    "perc.ui.editor@Could not load the content types.",
  RELATED_QUICK_ADD_FOLDER: "perc.ui.editor@Folder path",
  RELATED_QUICK_ADD_NAME: "perc.ui.editor@Name (optional)",
  RELATED_QUICK_ADD_CREATE: "perc.ui.editor@Create and attach",
  RELATED_QUICK_ADD_CREATING: "perc.ui.editor@Creating…",
  RELATED_QUICK_ADD_INCOMPLETE:
    "perc.ui.editor@Choose a content type and folder path before creating.",
  RELATED_QUICK_ADD_FORBIDDEN:
    "perc.ui.editor@You are not allowed to create an item here.",
  RELATED_QUICK_ADD_NOT_FOUND:
    "perc.ui.editor@That folder or content type was not found.",
  RELATED_QUICK_ADD_CONFLICT:
    "perc.ui.editor@An item with that name already exists in the folder.",
  RELATED_QUICK_ADD_BAD:
    "perc.ui.editor@That related item could not be created. Check the content type, folder, and name.",
  RELATED_QUICK_ADD_ATTACH_FAILED:
    "perc.ui.editor@The item was created but could not be attached as related.",
  RELATED_QUICK_ADD_FAILED:
    "perc.ui.editor@Could not create the related item.",
  RELATED_BULK: "perc.ui.editor@Bulk attach",
  RELATED_BULK_TITLE: "perc.ui.editor@Attach existing items in bulk",
  RELATED_BULK_HINT:
    "perc.ui.editor@Pick one or more pages or assets. Each is attached to the selected slot and the report names every outcome.",
  RELATED_BULK_PATH: "perc.ui.editor@Folder path",
  RELATED_BULK_LIST: "perc.ui.editor@List folder",
  RELATED_BULK_LOADING: "perc.ui.editor@Loading folder…",
  RELATED_BULK_EMPTY: "perc.ui.editor@No pages or assets in this folder.",
  RELATED_BULK_FAILED: "perc.ui.editor@Could not list that folder.",
  RELATED_BULK_FORBIDDEN: "perc.ui.editor@You are not allowed to list that folder.",
  RELATED_BULK_SELECTED: "perc.ui.editor@Selected for attach",
  RELATED_BULK_ATTACH: "perc.ui.editor@Attach selected",
  RELATED_BULK_ATTACHING: "perc.ui.editor@Attaching…",
  RELATED_BULK_SUMMARY:
    "perc.ui.editor@Attached {attached}, skipped {skipped}, failed {failed}.",
  RELATED_BULK_ROW_ATTACHED: "perc.ui.editor@Attached",
  RELATED_BULK_ROW_SKIPPED_DUPLICATE: "perc.ui.editor@Skipped (already picked)",
  RELATED_BULK_ROW_FAILED_CONFLICT:
    "perc.ui.editor@Failed (already attached)",
  RELATED_BULK_ROW_FAILED_BAD_REQUEST: "perc.ui.editor@Failed (not valid)",
  RELATED_BULK_ROW_FAILED_FORBIDDEN: "perc.ui.editor@Failed (not allowed)",
  RELATED_BULK_ROW_FAILED_NOT_FOUND: "perc.ui.editor@Failed (not found)",
  RELATED_BULK_ROW_FAILED: "perc.ui.editor@Failed",
  RELATED_BULK_CLOSE: "perc.ui.editor@Close",
  RELATED_REMOVE: "perc.ui.editor@Remove",
  RELATED_REMOVING: "perc.ui.editor@Removing…",
  RELATED_REMOVE_FORBIDDEN:
    "perc.ui.editor@You are not allowed to remove related content from this item.",
  RELATED_REMOVE_NOT_FOUND:
    "perc.ui.editor@That related item was not found.",
  RELATED_REMOVE_FAILED: "perc.ui.editor@Could not remove the related item.",
  RELATED_MOVE_UP: "perc.ui.editor@Move up",
  RELATED_MOVE_DOWN: "perc.ui.editor@Move down",
  RELATED_MOVING: "perc.ui.editor@Moving…",
  RELATED_MOVE_FORBIDDEN:
    "perc.ui.editor@You are not allowed to reorder related content on this item.",
  RELATED_MOVE_NOT_FOUND:
    "perc.ui.editor@That related item was not found.",
  RELATED_MOVE_CONFLICT:
    "perc.ui.editor@This item is not checked out to you. Reorder was not saved.",
  RELATED_MOVE_FAILED: "perc.ui.editor@Could not reorder the related item.",
  RELATED_OPEN: "perc.ui.editor@Open",
  RELATED_OPEN_FAILED: "perc.ui.editor@Could not open the related item.",
  RELATED_PREVIEW: "perc.ui.editor@Preview snippet",
  RELATED_PREVIEW_FAILED:
    "perc.ui.editor@Could not open the snippet preview.",
  NEW_ITEM: "perc.ui.editor@New item",
  CREATING: "perc.ui.editor@Creating…",
  CREATE: "perc.ui.editor@Create",
  CREATE_TYPE: "perc.ui.editor@Content type",
  CREATE_FOLDER: "perc.ui.editor@Folder path",
  CREATE_FOLDER_NUL:
    "perc.ui.editor@That folder path contains a character that cannot be saved.",
  CREATE_NAME: "perc.ui.editor@Name (optional)",
  CREATE_NAME_NUL:
    "perc.ui.editor@That name contains a character that cannot be saved.",
  CREATE_HINT:
    "perc.ui.editor@Choose a content type and destination folder, then create the item. The editor opens the new item.",
  CREATE_INCOMPLETE:
    "perc.ui.editor@Choose a content type and folder path before creating.",
  CREATE_FAILED: "perc.ui.editor@Could not create the item.",
  CREATE_FORBIDDEN: "perc.ui.editor@You are not allowed to create an item here.",
  CREATE_NOT_FOUND: "perc.ui.editor@That folder or content type was not found.",
  CREATE_BAD_REQUEST:
    "perc.ui.editor@The create request was not valid for this type or folder.",
  CREATE_UNAVAILABLE:
    "perc.ui.editor@Create is not available in this editor mode.",
  RENAME: "perc.ui.editor@Rename",
  RENAMING: "perc.ui.editor@Renaming…",
  RENAME_NAME: "perc.ui.editor@Listing name",
  RENAME_NAME_NUL:
    "perc.ui.editor@That listing name contains a character that cannot be saved.",
  RENAMED: "perc.ui.editor@Renamed",
  RENAME_FAILED: "perc.ui.editor@Could not rename this item.",
  RENAME_BAD_REQUEST: "perc.ui.editor@Enter a listing name that does not contain a slash.",
  RENAME_FORBIDDEN: "perc.ui.editor@You are not allowed to rename this item.",
  RENAME_NOT_FOUND: "perc.ui.editor@This item was not found.",
  RENAME_NO_FOLDER: "perc.ui.editor@This item is not in a folder, so it cannot be renamed here.",
  RENAME_UNAVAILABLE: "perc.ui.editor@Rename is only available while editing an item.",
  METADATA_DATE_OVERRIDE_LABEL: "perc.ui.editor@Override Post Date",
  METADATA_DATE_OVERRIDE_NOTE: "perc.ui.editor@Page Will Appear Published",
  METADATA_AUTO_SUMMARY_PREVIEW: "perc.ui.editor@Generated summary preview",
  SITE_IMPACT_TITLE: "perc.ui.editor@Site Impact",
  SITE_IMPACT_LOADING: "perc.ui.editor@Loading site impact…",
  SITE_IMPACT_FAILED: "perc.ui.editor@Could not load site impact.",
  SITE_IMPACT_EMPTY: "perc.ui.editor@Nothing else links to this page.",
  SITE_IMPACT_PAGES: "perc.ui.editor@Pages",
  SITE_IMPACT_TEMPLATES: "perc.ui.editor@Templates",
  SITE_IMPACT_PAGE_NAME: "perc.ui.editor@Page Name",
  SITE_IMPACT_SITE: "perc.ui.editor@Site",
  SITE_IMPACT_STATUS: "perc.ui.editor@Status",
  SITE_IMPACT_TEMPLATE_NAME: "perc.ui.editor@Template Name",
  SITE_IMPACT_NO_TEMPLATES: "perc.ui.editor@No Templates Found",
  SITE_IMPACT_SHOW: "perc.ui.editor@Show site impact",
  SITE_IMPACT_HIDE: "perc.ui.editor@Hide site impact",
  WORKFLOW_HISTORY_TITLE: "perc.ui.editor@Workflow history",
  WORKFLOW_HISTORY_LOADING: "perc.ui.editor@Loading workflow history…",
  WORKFLOW_HISTORY_LOAD_FAILED:
    "perc.ui.editor@Could not load the workflow history.",
  WORKFLOW_HISTORY_EMPTY:
    "perc.ui.editor@No workflow comments are recorded for this item.",
  WORKFLOW_HISTORY_DATE: "perc.ui.editor@Date",
  WORKFLOW_HISTORY_USER: "perc.ui.editor@User",
  WORKFLOW_HISTORY_TYPE: "perc.ui.editor@Transition",
  WORKFLOW_HISTORY_COMMENT: "perc.ui.editor@Comment",
  WORKFLOW_HISTORY_OPEN: "perc.ui.editor@Show workflow history",
  WORKFLOW_HISTORY_HIDE: "perc.ui.editor@Hide workflow history",
  SCHEDULED_TRANSITIONS_TITLE: "perc.ui.editor@Scheduled transitions",
  SCHEDULED_TRANSITIONS_LOADING:
    "perc.ui.editor@Loading scheduled transitions…",
  SCHEDULED_TRANSITIONS_LOAD_FAILED:
    "perc.ui.editor@Could not load the scheduled transitions.",
  SCHEDULED_TRANSITIONS_EMPTY:
    "perc.ui.editor@No embargo or expiry dates are scheduled for this item.",
  SCHEDULED_TRANSITIONS_EMBARGO: "perc.ui.editor@Embargo (publish from)",
  SCHEDULED_TRANSITIONS_EXPIRY: "perc.ui.editor@Expiry (until)",
  SCHEDULED_TRANSITIONS_OPEN: "perc.ui.editor@Show scheduled transitions",
  SCHEDULED_TRANSITIONS_HIDE: "perc.ui.editor@Hide scheduled transitions",
  SCHEDULED_TRANSITIONS_SET: "perc.ui.editor@Set schedule",
  SCHEDULED_TRANSITIONS_CLEAR: "perc.ui.editor@Clear schedule",
  CHECKBOXTREE_LOADING: "perc.ui.editor@Loading categories…",
  CHECKBOXTREE_LOAD_FAILED:
    "perc.ui.editor@Could not load the category tree; editing the stored value as text.",
  CHECKBOXTREE_EMPTY: "perc.ui.editor@No selectable categories.",
  CHECKBOXTREE_GROUP: "perc.ui.editor@Category selections",
  FIELD_MAX_LENGTH: "perc.ui.editor@Maximum length {0}",
  FIELD_LENGTH_COUNTER: "perc.ui.editor@{0}/{1}",
};
