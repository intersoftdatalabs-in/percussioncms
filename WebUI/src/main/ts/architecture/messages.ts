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
 * Architecture / Navigation SPA chrome keys
 * (#3094 / #3095 / #3096 / #3097 / parent #3092).
 * English after {@code @} is the source fallback when TMX is not loaded.
 * Small key set only — no multi-locale mass TMX backfill in this slice.
 */
const KEYS = {
  TITLE: "perc.ui.architecture.modern@Navigation",
  INTRO:
    "perc.ui.architecture.modern@Browse and edit site navigation trees (navons / sections), including landing pages, section links, and external links.",
  SHELL_LOADING: "perc.ui.architecture.modern@Loading Navigation…",
  SITE_LABEL: "perc.ui.architecture.modern@Site",
  SITE_PLACEHOLDER: "perc.ui.architecture.modern@Select a site…",
  SITE_HINT: "perc.ui.architecture.modern@Site context: {0}",
  SITE_NONE:
    "perc.ui.architecture.modern@Select a site to load its navigation tree.",
  SITES_LOADING: "perc.ui.architecture.modern@Loading sites…",
  SITES_ERROR: "perc.ui.architecture.modern@Could not load the site list.",
  SITES_EMPTY:
    "perc.ui.architecture.modern@No sites are available. Create a site to browse its navigation tree.",
  TREE_LOADING: "perc.ui.architecture.modern@Loading navigation tree…",
  TREE_ERROR: "perc.ui.architecture.modern@Could not load the navigation tree.",
  TREE_EMPTY:
    "perc.ui.architecture.modern@This site has no navigation sections yet.",
  TREE_EMPTY_TITLE: "perc.ui.architecture.modern@No navigation tree",
  TREE_EMPTY_HINT:
    "perc.ui.architecture.modern@A site can exist without a NavTree. Add a navigation tree at the site root in Explorer, then refresh, or choose another site.",
  TREE_PANEL_TITLE: "perc.ui.architecture.modern@Navigation tree",
  TREE_STRUCTURE_NOTE:
    "perc.ui.architecture.modern@Select a section, then use structure actions: create, convert to folder, create from folder, rename, properties, folder ACL, move, delete, landing page, or link editors.",
  REFRESH: "perc.ui.architecture.modern@Refresh",
  ACTION_NEW_SITE: "perc.ui.architecture.modern@New Site",
  NEW_SITE_CLOSE: "perc.ui.architecture.modern@Close",
  NEW_SITE_REGION: "perc.ui.architecture.modern@New Site panel",
  NEW_SITE_RELOAD_ERROR:
    "perc.ui.architecture.modern@Site {0} was created, but the site list could not be refreshed.",
  ACTION_COPY_SITE: "perc.ui.architecture.modern@Copy Site",
  ACTION_DELETE_SITE: "perc.ui.architecture.modern@Delete Site",
  COPY_SITE_REGION: "perc.ui.architecture.modern@Copy Site panel",
  COPY_SITE_CLOSE: "perc.ui.architecture.modern@Close",
  COPY_SITE_IN_PROGRESS:
    "perc.ui.architecture.modern@A site copy is already in progress. Wait for it to finish before copying or deleting a site.",
  COPY_SITE_ERROR: "perc.ui.architecture.modern@Could not copy the site.",
  COPY_SITE_RELOAD_ERROR:
    "perc.ui.architecture.modern@Site {0} was copied, but the site list could not be refreshed.",
  COPY_SITE_NEED_SELECTION:
    "perc.ui.architecture.modern@Select a site before copying.",
  DELETE_SITE_CONFIRM:
    "perc.ui.architecture.modern@Delete site \"{0}\"? This removes the site and cannot be undone.",
  DELETE_SITE_ERROR: "perc.ui.architecture.modern@Could not delete the site.",
  DELETE_SITE_IMPORTING:
    "perc.ui.architecture.modern@This site is still being imported and cannot be deleted.",
  DELETE_SITE_NEED_SELECTION:
    "perc.ui.architecture.modern@Select a site before deleting.",
  DELETE_SITE_RELOAD_ERROR:
    "perc.ui.architecture.modern@Site {0} was deleted, but the site list could not be refreshed.",
  // Kept for older tests / deep links that still assert empty-shell keys
  EMPTY_TITLE: "perc.ui.architecture.modern@No site selected",
  EMPTY_BODY:
    "perc.ui.architecture.modern@Choose a site from the list above to browse its navigation tree (navons / sections).",
  // Structure actions (#3096 / #3097)
  ACTIONS_LABEL: "perc.ui.architecture.modern@Structure actions",
  ACTION_CREATE: "perc.ui.architecture.modern@Create section",
  ACTION_CREATE_FROM_FOLDER:
    "perc.ui.architecture.modern@Create section from folder",
  ACTION_CONVERT_TO_FOLDER: "perc.ui.architecture.modern@Convert to folder",
  ACTION_CREATE_SECTION_LINK: "perc.ui.architecture.modern@Create section link",
  ACTION_CREATE_EXTERNAL_LINK:
    "perc.ui.architecture.modern@Create external link",
  ACTION_LANDING: "perc.ui.architecture.modern@Landing page",
  ACTION_EDIT_LINK: "perc.ui.architecture.modern@Edit link",
  ACTION_RENAME: "perc.ui.architecture.modern@Rename",
  ACTION_PROPERTIES: "perc.ui.architecture.modern@Properties",
  ACTION_FOLDER_ACL: "perc.ui.architecture.modern@Folder ACL",
  ACTION_MOVE: "perc.ui.architecture.modern@Move section",
  ACTION_MOVE_UP: "perc.ui.architecture.modern@Move up",
  ACTION_MOVE_DOWN: "perc.ui.architecture.modern@Move down",
  ACTION_DELETE: "perc.ui.architecture.modern@Delete",
  ACTION_BUSY: "perc.ui.architecture.modern@Working…",
  SELECT_HINT:
    "perc.ui.architecture.modern@Select a section in the tree to enable structure actions.",
  MUTATION_ERROR: "perc.ui.architecture.modern@Could not update navigation structure.",
  CREATE_DIALOG_TITLE: "perc.ui.architecture.modern@Create section",
  CREATE_PARENT_LABEL: "perc.ui.architecture.modern@Parent section",
  CREATE_TITLE_LABEL: "perc.ui.architecture.modern@Title",
  CREATE_URL_LABEL: "perc.ui.architecture.modern@URL name",
  CREATE_PAGE_NAME_LABEL: "perc.ui.architecture.modern@Landing page name",
  CREATE_TEMPLATE_LABEL: "perc.ui.architecture.modern@Template",
  CREATE_TEMPLATE_LOADING: "perc.ui.architecture.modern@Loading templates…",
  CREATE_TEMPLATE_EMPTY:
    "perc.ui.architecture.modern@No templates are available for this site.",
  CREATE_SUBMIT: "perc.ui.architecture.modern@Create",
  CREATE_CANCEL: "perc.ui.architecture.modern@Cancel",
  RENAME_DIALOG_TITLE: "perc.ui.architecture.modern@Rename section",
  RENAME_TITLE_LABEL: "perc.ui.architecture.modern@Title",
  RENAME_SUBMIT: "perc.ui.architecture.modern@Save",
  RENAME_CANCEL: "perc.ui.architecture.modern@Cancel",
  PROPERTIES_DIALOG_TITLE:
    "perc.ui.architecture.modern@Section properties",
  PROPERTIES_HINT:
    "perc.ui.architecture.modern@Edit the selected section title, folder name, target window, CSS classes, and login settings. Folder ACL principals are edited with Folder ACL (saved separately so this save does not drop the ACL).",
  PROPERTIES_TITLE_LABEL: "perc.ui.architecture.modern@Title",
  PROPERTIES_FOLDER_LABEL: "perc.ui.architecture.modern@Folder name",
  PROPERTIES_FOLDER_ROOT_HINT:
    "perc.ui.architecture.modern@The site root folder name cannot be changed here.",
  PROPERTIES_TARGET_LABEL: "perc.ui.architecture.modern@Target window",
  PROPERTIES_CSS_LABEL: "perc.ui.architecture.modern@CSS classes",
  PROPERTIES_LOGIN_LABEL: "perc.ui.architecture.modern@Requires login",
  PROPERTIES_GROUPS_LABEL:
    "perc.ui.architecture.modern@Allow access to (group names)",
  PROPERTIES_GROUPS_HINT:
    "perc.ui.architecture.modern@Use a comma to separate each group name.",
  PROPERTIES_LOGIN_LOCKED:
    "perc.ui.architecture.modern@Login is inherited from an ancestor section or the site is not secure.",
  PROPERTIES_LOADING: "perc.ui.architecture.modern@Loading section properties…",
  PROPERTIES_LOAD_ERROR:
    "perc.ui.architecture.modern@Could not load section properties.",
  PROPERTIES_SUBMIT: "perc.ui.architecture.modern@Save",
  PROPERTIES_CANCEL: "perc.ui.architecture.modern@Cancel",
  FOLDER_ACL_DIALOG_TITLE: "perc.ui.architecture.modern@Folder ACL",
  FOLDER_ACL_HINT:
    "perc.ui.architecture.modern@Add or remove users and roles on this section folder. Save the ACL list here. Section properties save still sends the current folder ACL so it is not dropped.",
  FOLDER_ACL_CANCEL: "perc.ui.architecture.modern@Close",
  FOLDER_ACL_LOADING:
    "perc.ui.architecture.modern@Resolving section folder…",
  FOLDER_ACL_NO_FOLDER:
    "perc.ui.architecture.modern@Could not resolve the section folder for ACL editing.",
  FOLDER_ACL_LOAD_ERROR:
    "perc.ui.architecture.modern@Could not load folder ACL.",
  VALIDATION_CSS_TOO_LONG:
    "perc.ui.architecture.modern@CSS classes are too long (max 255 characters)",
  VALIDATION_CSS_CHARS:
    "perc.ui.architecture.modern@CSS classes may only contain letters, numbers, dash, underscore, and spaces",
  DELETE_CONFIRM:
    "perc.ui.architecture.modern@Delete section \"{0}\"? This cannot be undone.",
  DELETE_ROOT_BLOCKED:
    "perc.ui.architecture.modern@The site root section cannot be deleted.",
  CREATE_PARENT_BLOCKED:
    "perc.ui.architecture.modern@Select a regular section (not a section or external link) as the parent.",
  CONVERT_CONFIRM:
    "perc.ui.architecture.modern@Convert section \"{0}\" to a folder? The section and all sub-sections will be removed from Navigation. Folder content stays in the site.",
  CONVERT_BLOCKED:
    "perc.ui.architecture.modern@Convert to folder is only available for a regular non-root section.",
  CONVERT_ROOT_BLOCKED:
    "perc.ui.architecture.modern@The site root section cannot be converted to a folder.",
  CREATE_FROM_FOLDER_DIALOG_TITLE:
    "perc.ui.architecture.modern@Create section from folder",
  CREATE_FROM_FOLDER_HINT:
    "perc.ui.architecture.modern@Choose an existing site folder and a landing page in that folder. A navon is created and the folder is attached under the selected parent section.",
  CREATE_FROM_FOLDER_FOLDER_LABEL:
    "perc.ui.architecture.modern@Source folder path",
  CREATE_FROM_FOLDER_PAGE_LABEL:
    "perc.ui.architecture.modern@Landing page name",
  CREATE_FROM_FOLDER_BROWSE_FOLDER:
    "perc.ui.architecture.modern@Browse folder…",
  CREATE_FROM_FOLDER_BROWSE_PAGE:
    "perc.ui.architecture.modern@Browse landing page…",
  CREATE_FROM_FOLDER_PICKER_FOLDER:
    "perc.ui.architecture.modern@Select folder",
  CREATE_FROM_FOLDER_PICKER_PAGE:
    "perc.ui.architecture.modern@Select landing page in folder",
  CREATE_FROM_FOLDER_NO_FOLDER:
    "perc.ui.architecture.modern@Select a folder before creating the section.",
  CREATE_FROM_FOLDER_NO_PAGE:
    "perc.ui.architecture.modern@Select a landing page before creating the section.",
  CREATE_FROM_FOLDER_SUBMIT:
    "perc.ui.architecture.modern@Create section from folder",
  CREATE_FROM_FOLDER_CANCEL: "perc.ui.architecture.modern@Cancel",
  VALIDATION_FOLDER_PATH_REQUIRED:
    "perc.ui.architecture.modern@Folder path is required",
  VALIDATION_FOLDER_PATH_SITES:
    "perc.ui.architecture.modern@Folder path must be a site folder under /Sites/",
  VALIDATION_PAGE_NAME_REQUIRED:
    "perc.ui.architecture.modern@Landing page name is required",
  VALIDATION_PAGE_NAME_TOO_LONG:
    "perc.ui.architecture.modern@Landing page name is too long (max 255 characters)",
  VALIDATION_PAGE_NAME_PATH:
    "perc.ui.architecture.modern@Landing page name must be a file name, not a path",
  // Landing page (#3097)
  LANDING_DIALOG_TITLE: "perc.ui.architecture.modern@Replace landing page",
  LANDING_SECTION_LABEL: "perc.ui.architecture.modern@Section",
  LANDING_HINT:
    "perc.ui.architecture.modern@Choose a page under this site to use as the section landing page.",
  LANDING_SUBMIT: "perc.ui.architecture.modern@Replace landing page",
  LANDING_CANCEL: "perc.ui.architecture.modern@Cancel",
  LANDING_PICKER_TITLE: "perc.ui.architecture.modern@Select landing page",
  LANDING_NO_PAGE:
    "perc.ui.architecture.modern@Select a page before replacing the landing page.",
  LANDING_NOT_A_PAGE:
    "perc.ui.architecture.modern@Select a site page (not a folder or asset).",
  LANDING_EMPTY_STATE:
    "perc.ui.architecture.modern@No page selected.",
  LANDING_ASSIGNED:
    "perc.ui.architecture.modern@Landing page is now {0}.",
  LANDING_BLOCKED:
    "perc.ui.architecture.modern@Landing page can only be set on a regular section.",
  LANDING_DROP_HINT:
    "perc.ui.architecture.modern@Drop a page from Explorer onto a regular section to replace its landing page. Folders, assets, and Escape cancel without saving.",
  // Section link (#3097)
  SECTION_LINK_DIALOG_TITLE: "perc.ui.architecture.modern@Create section link",
  SECTION_LINK_EDIT_TITLE: "perc.ui.architecture.modern@Edit section link",
  SECTION_LINK_TARGET_LABEL: "perc.ui.architecture.modern@Target section",
  SECTION_LINK_TARGET_HINT:
    "perc.ui.architecture.modern@Browse the navigation tree and select the section this link should point to.",
  SECTION_LINK_BROWSE: "perc.ui.architecture.modern@Browse sections…",
  SECTION_LINK_NO_TARGET:
    "perc.ui.architecture.modern@Select a target section for the link.",
  SECTION_LINK_INVALID_TARGET:
    "perc.ui.architecture.modern@That target is not valid for a section link under the selected parent.",
  SECTION_LINK_SUBMIT: "perc.ui.architecture.modern@Create link",
  SECTION_LINK_SAVE: "perc.ui.architecture.modern@Save link",
  SECTION_LINK_CANCEL: "perc.ui.architecture.modern@Cancel",
  // External link (#3097)
  EXTERNAL_LINK_DIALOG_TITLE:
    "perc.ui.architecture.modern@Create external link",
  EXTERNAL_LINK_EDIT_TITLE: "perc.ui.architecture.modern@Edit external link",
  EXTERNAL_LINK_TEXT_LABEL: "perc.ui.architecture.modern@Link text",
  EXTERNAL_LINK_URL_LABEL: "perc.ui.architecture.modern@URL",
  EXTERNAL_LINK_URL_PLACEHOLDER:
    "perc.ui.architecture.modern@https://example.com",
  EXTERNAL_LINK_TARGET_LABEL: "perc.ui.architecture.modern@Target window",
  EXTERNAL_LINK_TARGET_SELF: "perc.ui.architecture.modern@Same window",
  EXTERNAL_LINK_TARGET_BLANK: "perc.ui.architecture.modern@New window",
  EXTERNAL_LINK_TARGET_TOP: "perc.ui.architecture.modern@Top window",
  EXTERNAL_LINK_TARGET_PARENT: "perc.ui.architecture.modern@Parent window",
  EXTERNAL_LINK_SUBMIT: "perc.ui.architecture.modern@Create link",
  EXTERNAL_LINK_SAVE: "perc.ui.architecture.modern@Save",
  EXTERNAL_LINK_CANCEL: "perc.ui.architecture.modern@Cancel",
  // Tree picker (#3097)
  TREE_PICKER_TITLE: "perc.ui.architecture.modern@Select section",
  TREE_PICKER_CONFIRM: "perc.ui.architecture.modern@Select",
  TREE_PICKER_CANCEL: "perc.ui.architecture.modern@Cancel",
  TREE_PICKER_HINT:
    "perc.ui.architecture.modern@Select a section in the tree, then confirm.",
  // Move / reparent (#3349)
  MOVE_DIALOG_TITLE: "perc.ui.architecture.modern@Move section",
  MOVE_HINT:
    "perc.ui.architecture.modern@Choose a new parent section. Optionally set a position among that parent's children. Cancel does not change the tree.",
  MOVE_SECTION_LABEL: "perc.ui.architecture.modern@Section to move",
  MOVE_PARENT_LABEL: "perc.ui.architecture.modern@New parent section",
  MOVE_BROWSE: "perc.ui.architecture.modern@Browse sections…",
  MOVE_POSITION_LABEL: "perc.ui.architecture.modern@Position",
  MOVE_POSITION_END: "perc.ui.architecture.modern@At the end",
  MOVE_POSITION_BEFORE: "perc.ui.architecture.modern@Before {0}",
  MOVE_SUBMIT: "perc.ui.architecture.modern@Move",
  MOVE_CANCEL: "perc.ui.architecture.modern@Cancel",
  MOVE_NO_TARGET:
    "perc.ui.architecture.modern@Select a parent section before moving.",
  MOVE_INVALID_TARGET:
    "perc.ui.architecture.modern@That section cannot be the new parent. Choose a regular section that is not the section you are moving or one of its children.",
  MOVE_ROOT_BLOCKED:
    "perc.ui.architecture.modern@The site root section cannot be moved.",
  // Blog section authoring (#8396)
  BLOG_NOTE:
    "perc.ui.architecture.modern@Blog sections are first-class here: create one with a blog index and post template, edit its properties, and list or create posts.",
  ACTION_CREATE_BLOG: "perc.ui.architecture.modern@Create blog section",
  ACTION_BLOG_POSTS: "perc.ui.architecture.modern@Blog posts",
  CREATE_BLOG_DIALOG_TITLE: "perc.ui.architecture.modern@Create blog section",
  CREATE_BLOG_HINT:
    "perc.ui.architecture.modern@Choose a blog index template (contains the Blog List widget) and a blog post template (contains the Blog Post widget).",
  CREATE_BLOG_INDEX_LABEL: "perc.ui.architecture.modern@Blog index template",
  CREATE_BLOG_POST_TEMPLATE_LABEL:
    "perc.ui.architecture.modern@Blog post template",
  CREATE_BLOG_TEMPLATES_LOADING:
    "perc.ui.architecture.modern@Loading blog templates…",
  CREATE_BLOG_NO_INDEX:
    "perc.ui.architecture.modern@No blog index templates are eligible on this site.",
  CREATE_BLOG_NO_POST:
    "perc.ui.architecture.modern@No blog post templates are eligible on this site.",
  CREATE_BLOG_NO_TEMPLATES:
    "perc.ui.architecture.modern@Create blog index and blog post base templates in Design before creating a blog section.",
  CREATE_BLOG_OPEN_DESIGN:
    "perc.ui.architecture.modern@Open Design blog base templates",
  VALIDATION_BLOG_INDEX_REQUIRED:
    "perc.ui.architecture.modern@Choose a blog index template.",
  VALIDATION_BLOG_POST_TEMPLATE_REQUIRED:
    "perc.ui.architecture.modern@Choose a blog post template.",
  VALIDATION_BLOG_DESCRIPTION_TOO_LONG:
    "perc.ui.architecture.modern@Description is too long (max 4000 characters)",
  BLOG_PROPERTIES_DIALOG_TITLE:
    "perc.ui.architecture.modern@Blog section properties",
  BLOG_PROPERTIES_HINT:
    "perc.ui.architecture.modern@Edit the blog title, description, and blog post template binding. The landing page path is shown for reference.",
  BLOG_PROPERTIES_DESCRIPTION_LABEL:
    "perc.ui.architecture.modern@Description",
  BLOG_PROPERTIES_POST_TEMPLATE_LABEL:
    "perc.ui.architecture.modern@Blog post template",
  BLOG_PROPERTIES_PATH_LABEL:
    "perc.ui.architecture.modern@Landing page path",
  BLOG_PROPERTIES_LOADING:
    "perc.ui.architecture.modern@Loading blog properties…",
  BLOG_PROPERTIES_LOAD_ERROR:
    "perc.ui.architecture.modern@Could not load blog properties.",
  BLOG_PROPERTIES_TEMPLATES_LOADING:
    "perc.ui.architecture.modern@Loading blog post templates…",
  BLOG_PROPERTIES_TEMPLATES_EMPTY:
    "perc.ui.architecture.modern@No eligible blog post templates are available for this site.",
  BLOG_POSTS_DIALOG_TITLE: "perc.ui.architecture.modern@Blog posts",
  BLOG_POSTS_HINT:
    "perc.ui.architecture.modern@Posts in this blog section. Create a new post with the bound blog post template.",
  BLOG_POSTS_LOADING: "perc.ui.architecture.modern@Loading blog posts…",
  BLOG_POSTS_LOAD_ERROR:
    "perc.ui.architecture.modern@Could not load blog posts.",
  BLOG_POSTS_EMPTY: "perc.ui.architecture.modern@No posts in this blog yet.",
  BLOG_POSTS_CLOSE: "perc.ui.architecture.modern@Close",
  BLOG_POST_TITLE_LABEL: "perc.ui.architecture.modern@Post title",
  BLOG_POST_FILE_LABEL: "perc.ui.architecture.modern@File name",
  BLOG_POST_CREATE_SUBMIT: "perc.ui.architecture.modern@Create post",
  BLOG_POST_CREATE_BUSY: "perc.ui.architecture.modern@Creating post…",
  BLOG_POST_CREATE_ERROR:
    "perc.ui.architecture.modern@Could not create the blog post.",
  BLOG_POST_CREATED: "perc.ui.architecture.modern@Created post {0}.",
  BLOG_POST_OPEN_EDITOR_FAILED:
    "perc.ui.architecture.modern@The post was created, but the editor could not be opened.",
  BLOG_POSTS_NEW_POST_LABEL: "perc.ui.architecture.modern@New blog post",
  VALIDATION_BLOG_POST_FILE_REQUIRED:
    "perc.ui.architecture.modern@File name is required",
  VALIDATION_BLOG_POST_FILE_TOO_LONG:
    "perc.ui.architecture.modern@File name is too long (max 255 characters)",
  VALIDATION_BLOG_POST_FILE_PATH:
    "perc.ui.architecture.modern@File name must be a file name, not a path",
  // a11y / type badges / validation (#3098)
  SECURE_BADGE: "perc.ui.architecture.modern@Secure",
  SECURE_TITLE: "perc.ui.architecture.modern@Requires login",
  TYPE_SECTION_LINK: "perc.ui.architecture.modern@Section link",
  TYPE_EXTERNAL_LINK: "perc.ui.architecture.modern@External link",
  TYPE_BLOG: "perc.ui.architecture.modern@Blog",
  LANDING_PAGE_ID_LABEL: "perc.ui.architecture.modern@Page id",
  VALIDATION_URL_NAME_REQUIRED:
    "perc.ui.architecture.modern@URL name is required",
  VALIDATION_URL_NAME_TOO_LONG:
    "perc.ui.architecture.modern@URL name is too long (max 100 characters)",
  VALIDATION_URL_NAME_CHARS:
    "perc.ui.architecture.modern@URL name may only contain letters, numbers, dash, underscore, and period",
  VALIDATION_TITLE_REQUIRED: "perc.ui.architecture.modern@Title is required",
  VALIDATION_TITLE_TOO_LONG:
    "perc.ui.architecture.modern@Title is too long (max 512 characters)",
  VALIDATION_URL_REQUIRED: "perc.ui.architecture.modern@URL is required",
  VALIDATION_URL_TOO_LONG:
    "perc.ui.architecture.modern@URL is too long (max 2048 characters)",
  VALIDATION_URL_SCHEME_BLOCKED:
    "perc.ui.architecture.modern@URL scheme is not allowed (use http(s) or a site path)",
  VALIDATION_URL_INVALID:
    "perc.ui.architecture.modern@Enter a valid URL (for example https://example.com or /path)",
} as const;

export type ArchitectureMsgKey = keyof typeof KEYS;

/** Stable message-key map (tests / i18n key attributes). */
export const ARCH_MSG_KEYS = KEYS;

/** Resolved English-fallback strings for Architecture shell chrome. */
export const ARCH_MSG: { readonly [K in ArchitectureMsgKey]: string } = {
  TITLE: message(KEYS.TITLE),
  INTRO: message(KEYS.INTRO),
  SHELL_LOADING: message(KEYS.SHELL_LOADING),
  SITE_LABEL: message(KEYS.SITE_LABEL),
  SITE_PLACEHOLDER: message(KEYS.SITE_PLACEHOLDER),
  SITE_HINT: message(KEYS.SITE_HINT),
  SITE_NONE: message(KEYS.SITE_NONE),
  SITES_LOADING: message(KEYS.SITES_LOADING),
  SITES_ERROR: message(KEYS.SITES_ERROR),
  SITES_EMPTY: message(KEYS.SITES_EMPTY),
  TREE_LOADING: message(KEYS.TREE_LOADING),
  TREE_ERROR: message(KEYS.TREE_ERROR),
  TREE_EMPTY: message(KEYS.TREE_EMPTY),
  TREE_EMPTY_TITLE: message(KEYS.TREE_EMPTY_TITLE),
  TREE_EMPTY_HINT: message(KEYS.TREE_EMPTY_HINT),
  TREE_PANEL_TITLE: message(KEYS.TREE_PANEL_TITLE),
  TREE_STRUCTURE_NOTE: message(KEYS.TREE_STRUCTURE_NOTE),
  REFRESH: message(KEYS.REFRESH),
  ACTION_NEW_SITE: message(KEYS.ACTION_NEW_SITE),
  NEW_SITE_CLOSE: message(KEYS.NEW_SITE_CLOSE),
  NEW_SITE_REGION: message(KEYS.NEW_SITE_REGION),
  NEW_SITE_RELOAD_ERROR: message(KEYS.NEW_SITE_RELOAD_ERROR),
  ACTION_COPY_SITE: message(KEYS.ACTION_COPY_SITE),
  ACTION_DELETE_SITE: message(KEYS.ACTION_DELETE_SITE),
  COPY_SITE_REGION: message(KEYS.COPY_SITE_REGION),
  COPY_SITE_CLOSE: message(KEYS.COPY_SITE_CLOSE),
  COPY_SITE_IN_PROGRESS: message(KEYS.COPY_SITE_IN_PROGRESS),
  COPY_SITE_ERROR: message(KEYS.COPY_SITE_ERROR),
  COPY_SITE_RELOAD_ERROR: message(KEYS.COPY_SITE_RELOAD_ERROR),
  COPY_SITE_NEED_SELECTION: message(KEYS.COPY_SITE_NEED_SELECTION),
  DELETE_SITE_CONFIRM: message(KEYS.DELETE_SITE_CONFIRM),
  DELETE_SITE_ERROR: message(KEYS.DELETE_SITE_ERROR),
  DELETE_SITE_IMPORTING: message(KEYS.DELETE_SITE_IMPORTING),
  DELETE_SITE_NEED_SELECTION: message(KEYS.DELETE_SITE_NEED_SELECTION),
  DELETE_SITE_RELOAD_ERROR: message(KEYS.DELETE_SITE_RELOAD_ERROR),
  EMPTY_TITLE: message(KEYS.EMPTY_TITLE),
  EMPTY_BODY: message(KEYS.EMPTY_BODY),
  ACTIONS_LABEL: message(KEYS.ACTIONS_LABEL),
  ACTION_CREATE: message(KEYS.ACTION_CREATE),
  ACTION_CREATE_FROM_FOLDER: message(KEYS.ACTION_CREATE_FROM_FOLDER),
  ACTION_CONVERT_TO_FOLDER: message(KEYS.ACTION_CONVERT_TO_FOLDER),
  ACTION_CREATE_SECTION_LINK: message(KEYS.ACTION_CREATE_SECTION_LINK),
  ACTION_CREATE_EXTERNAL_LINK: message(KEYS.ACTION_CREATE_EXTERNAL_LINK),
  ACTION_LANDING: message(KEYS.ACTION_LANDING),
  ACTION_EDIT_LINK: message(KEYS.ACTION_EDIT_LINK),
  ACTION_RENAME: message(KEYS.ACTION_RENAME),
  ACTION_PROPERTIES: message(KEYS.ACTION_PROPERTIES),
  ACTION_FOLDER_ACL: message(KEYS.ACTION_FOLDER_ACL),
  ACTION_MOVE: message(KEYS.ACTION_MOVE),
  ACTION_MOVE_UP: message(KEYS.ACTION_MOVE_UP),
  ACTION_MOVE_DOWN: message(KEYS.ACTION_MOVE_DOWN),
  ACTION_DELETE: message(KEYS.ACTION_DELETE),
  ACTION_BUSY: message(KEYS.ACTION_BUSY),
  SELECT_HINT: message(KEYS.SELECT_HINT),
  MUTATION_ERROR: message(KEYS.MUTATION_ERROR),
  CREATE_DIALOG_TITLE: message(KEYS.CREATE_DIALOG_TITLE),
  CREATE_PARENT_LABEL: message(KEYS.CREATE_PARENT_LABEL),
  CREATE_TITLE_LABEL: message(KEYS.CREATE_TITLE_LABEL),
  CREATE_URL_LABEL: message(KEYS.CREATE_URL_LABEL),
  CREATE_PAGE_NAME_LABEL: message(KEYS.CREATE_PAGE_NAME_LABEL),
  CREATE_TEMPLATE_LABEL: message(KEYS.CREATE_TEMPLATE_LABEL),
  CREATE_TEMPLATE_LOADING: message(KEYS.CREATE_TEMPLATE_LOADING),
  CREATE_TEMPLATE_EMPTY: message(KEYS.CREATE_TEMPLATE_EMPTY),
  CREATE_SUBMIT: message(KEYS.CREATE_SUBMIT),
  CREATE_CANCEL: message(KEYS.CREATE_CANCEL),
  RENAME_DIALOG_TITLE: message(KEYS.RENAME_DIALOG_TITLE),
  RENAME_TITLE_LABEL: message(KEYS.RENAME_TITLE_LABEL),
  RENAME_SUBMIT: message(KEYS.RENAME_SUBMIT),
  RENAME_CANCEL: message(KEYS.RENAME_CANCEL),
  PROPERTIES_DIALOG_TITLE: message(KEYS.PROPERTIES_DIALOG_TITLE),
  PROPERTIES_HINT: message(KEYS.PROPERTIES_HINT),
  PROPERTIES_TITLE_LABEL: message(KEYS.PROPERTIES_TITLE_LABEL),
  PROPERTIES_FOLDER_LABEL: message(KEYS.PROPERTIES_FOLDER_LABEL),
  PROPERTIES_FOLDER_ROOT_HINT: message(KEYS.PROPERTIES_FOLDER_ROOT_HINT),
  PROPERTIES_TARGET_LABEL: message(KEYS.PROPERTIES_TARGET_LABEL),
  PROPERTIES_CSS_LABEL: message(KEYS.PROPERTIES_CSS_LABEL),
  PROPERTIES_LOGIN_LABEL: message(KEYS.PROPERTIES_LOGIN_LABEL),
  PROPERTIES_GROUPS_LABEL: message(KEYS.PROPERTIES_GROUPS_LABEL),
  PROPERTIES_GROUPS_HINT: message(KEYS.PROPERTIES_GROUPS_HINT),
  PROPERTIES_LOGIN_LOCKED: message(KEYS.PROPERTIES_LOGIN_LOCKED),
  PROPERTIES_LOADING: message(KEYS.PROPERTIES_LOADING),
  PROPERTIES_LOAD_ERROR: message(KEYS.PROPERTIES_LOAD_ERROR),
  PROPERTIES_SUBMIT: message(KEYS.PROPERTIES_SUBMIT),
  PROPERTIES_CANCEL: message(KEYS.PROPERTIES_CANCEL),
  FOLDER_ACL_DIALOG_TITLE: message(KEYS.FOLDER_ACL_DIALOG_TITLE),
  FOLDER_ACL_HINT: message(KEYS.FOLDER_ACL_HINT),
  FOLDER_ACL_CANCEL: message(KEYS.FOLDER_ACL_CANCEL),
  FOLDER_ACL_LOADING: message(KEYS.FOLDER_ACL_LOADING),
  FOLDER_ACL_NO_FOLDER: message(KEYS.FOLDER_ACL_NO_FOLDER),
  FOLDER_ACL_LOAD_ERROR: message(KEYS.FOLDER_ACL_LOAD_ERROR),
  VALIDATION_CSS_TOO_LONG: message(KEYS.VALIDATION_CSS_TOO_LONG),
  VALIDATION_CSS_CHARS: message(KEYS.VALIDATION_CSS_CHARS),
  DELETE_CONFIRM: message(KEYS.DELETE_CONFIRM),
  DELETE_ROOT_BLOCKED: message(KEYS.DELETE_ROOT_BLOCKED),
  CREATE_PARENT_BLOCKED: message(KEYS.CREATE_PARENT_BLOCKED),
  CONVERT_CONFIRM: message(KEYS.CONVERT_CONFIRM),
  CONVERT_BLOCKED: message(KEYS.CONVERT_BLOCKED),
  CONVERT_ROOT_BLOCKED: message(KEYS.CONVERT_ROOT_BLOCKED),
  CREATE_FROM_FOLDER_DIALOG_TITLE: message(
    KEYS.CREATE_FROM_FOLDER_DIALOG_TITLE,
  ),
  CREATE_FROM_FOLDER_HINT: message(KEYS.CREATE_FROM_FOLDER_HINT),
  CREATE_FROM_FOLDER_FOLDER_LABEL: message(
    KEYS.CREATE_FROM_FOLDER_FOLDER_LABEL,
  ),
  CREATE_FROM_FOLDER_PAGE_LABEL: message(KEYS.CREATE_FROM_FOLDER_PAGE_LABEL),
  CREATE_FROM_FOLDER_BROWSE_FOLDER: message(
    KEYS.CREATE_FROM_FOLDER_BROWSE_FOLDER,
  ),
  CREATE_FROM_FOLDER_BROWSE_PAGE: message(KEYS.CREATE_FROM_FOLDER_BROWSE_PAGE),
  CREATE_FROM_FOLDER_PICKER_FOLDER: message(
    KEYS.CREATE_FROM_FOLDER_PICKER_FOLDER,
  ),
  CREATE_FROM_FOLDER_PICKER_PAGE: message(KEYS.CREATE_FROM_FOLDER_PICKER_PAGE),
  CREATE_FROM_FOLDER_NO_FOLDER: message(KEYS.CREATE_FROM_FOLDER_NO_FOLDER),
  CREATE_FROM_FOLDER_NO_PAGE: message(KEYS.CREATE_FROM_FOLDER_NO_PAGE),
  CREATE_FROM_FOLDER_SUBMIT: message(KEYS.CREATE_FROM_FOLDER_SUBMIT),
  CREATE_FROM_FOLDER_CANCEL: message(KEYS.CREATE_FROM_FOLDER_CANCEL),
  VALIDATION_FOLDER_PATH_REQUIRED: message(
    KEYS.VALIDATION_FOLDER_PATH_REQUIRED,
  ),
  VALIDATION_FOLDER_PATH_SITES: message(KEYS.VALIDATION_FOLDER_PATH_SITES),
  VALIDATION_PAGE_NAME_REQUIRED: message(KEYS.VALIDATION_PAGE_NAME_REQUIRED),
  VALIDATION_PAGE_NAME_TOO_LONG: message(KEYS.VALIDATION_PAGE_NAME_TOO_LONG),
  VALIDATION_PAGE_NAME_PATH: message(KEYS.VALIDATION_PAGE_NAME_PATH),
  LANDING_DIALOG_TITLE: message(KEYS.LANDING_DIALOG_TITLE),
  LANDING_SECTION_LABEL: message(KEYS.LANDING_SECTION_LABEL),
  LANDING_HINT: message(KEYS.LANDING_HINT),
  LANDING_SUBMIT: message(KEYS.LANDING_SUBMIT),
  LANDING_CANCEL: message(KEYS.LANDING_CANCEL),
  LANDING_PICKER_TITLE: message(KEYS.LANDING_PICKER_TITLE),
  LANDING_NO_PAGE: message(KEYS.LANDING_NO_PAGE),
  LANDING_NOT_A_PAGE: message(KEYS.LANDING_NOT_A_PAGE),
  LANDING_EMPTY_STATE: message(KEYS.LANDING_EMPTY_STATE),
  LANDING_ASSIGNED: message(KEYS.LANDING_ASSIGNED),
  LANDING_BLOCKED: message(KEYS.LANDING_BLOCKED),
  LANDING_DROP_HINT: message(KEYS.LANDING_DROP_HINT),
  SECTION_LINK_DIALOG_TITLE: message(KEYS.SECTION_LINK_DIALOG_TITLE),
  SECTION_LINK_EDIT_TITLE: message(KEYS.SECTION_LINK_EDIT_TITLE),
  SECTION_LINK_TARGET_LABEL: message(KEYS.SECTION_LINK_TARGET_LABEL),
  SECTION_LINK_TARGET_HINT: message(KEYS.SECTION_LINK_TARGET_HINT),
  SECTION_LINK_BROWSE: message(KEYS.SECTION_LINK_BROWSE),
  SECTION_LINK_NO_TARGET: message(KEYS.SECTION_LINK_NO_TARGET),
  SECTION_LINK_INVALID_TARGET: message(KEYS.SECTION_LINK_INVALID_TARGET),
  SECTION_LINK_SUBMIT: message(KEYS.SECTION_LINK_SUBMIT),
  SECTION_LINK_SAVE: message(KEYS.SECTION_LINK_SAVE),
  SECTION_LINK_CANCEL: message(KEYS.SECTION_LINK_CANCEL),
  EXTERNAL_LINK_DIALOG_TITLE: message(KEYS.EXTERNAL_LINK_DIALOG_TITLE),
  EXTERNAL_LINK_EDIT_TITLE: message(KEYS.EXTERNAL_LINK_EDIT_TITLE),
  EXTERNAL_LINK_TEXT_LABEL: message(KEYS.EXTERNAL_LINK_TEXT_LABEL),
  EXTERNAL_LINK_URL_LABEL: message(KEYS.EXTERNAL_LINK_URL_LABEL),
  EXTERNAL_LINK_URL_PLACEHOLDER: message(KEYS.EXTERNAL_LINK_URL_PLACEHOLDER),
  EXTERNAL_LINK_TARGET_LABEL: message(KEYS.EXTERNAL_LINK_TARGET_LABEL),
  EXTERNAL_LINK_TARGET_SELF: message(KEYS.EXTERNAL_LINK_TARGET_SELF),
  EXTERNAL_LINK_TARGET_BLANK: message(KEYS.EXTERNAL_LINK_TARGET_BLANK),
  EXTERNAL_LINK_TARGET_TOP: message(KEYS.EXTERNAL_LINK_TARGET_TOP),
  EXTERNAL_LINK_TARGET_PARENT: message(KEYS.EXTERNAL_LINK_TARGET_PARENT),
  EXTERNAL_LINK_SUBMIT: message(KEYS.EXTERNAL_LINK_SUBMIT),
  EXTERNAL_LINK_SAVE: message(KEYS.EXTERNAL_LINK_SAVE),
  EXTERNAL_LINK_CANCEL: message(KEYS.EXTERNAL_LINK_CANCEL),
  TREE_PICKER_TITLE: message(KEYS.TREE_PICKER_TITLE),
  TREE_PICKER_CONFIRM: message(KEYS.TREE_PICKER_CONFIRM),
  TREE_PICKER_CANCEL: message(KEYS.TREE_PICKER_CANCEL),
  TREE_PICKER_HINT: message(KEYS.TREE_PICKER_HINT),
  MOVE_DIALOG_TITLE: message(KEYS.MOVE_DIALOG_TITLE),
  MOVE_HINT: message(KEYS.MOVE_HINT),
  MOVE_SECTION_LABEL: message(KEYS.MOVE_SECTION_LABEL),
  MOVE_PARENT_LABEL: message(KEYS.MOVE_PARENT_LABEL),
  MOVE_BROWSE: message(KEYS.MOVE_BROWSE),
  MOVE_POSITION_LABEL: message(KEYS.MOVE_POSITION_LABEL),
  MOVE_POSITION_END: message(KEYS.MOVE_POSITION_END),
  MOVE_POSITION_BEFORE: message(KEYS.MOVE_POSITION_BEFORE),
  MOVE_SUBMIT: message(KEYS.MOVE_SUBMIT),
  MOVE_CANCEL: message(KEYS.MOVE_CANCEL),
  MOVE_NO_TARGET: message(KEYS.MOVE_NO_TARGET),
  MOVE_INVALID_TARGET: message(KEYS.MOVE_INVALID_TARGET),
  MOVE_ROOT_BLOCKED: message(KEYS.MOVE_ROOT_BLOCKED),
  BLOG_NOTE: message(KEYS.BLOG_NOTE),
  ACTION_CREATE_BLOG: message(KEYS.ACTION_CREATE_BLOG),
  ACTION_BLOG_POSTS: message(KEYS.ACTION_BLOG_POSTS),
  CREATE_BLOG_DIALOG_TITLE: message(KEYS.CREATE_BLOG_DIALOG_TITLE),
  CREATE_BLOG_HINT: message(KEYS.CREATE_BLOG_HINT),
  CREATE_BLOG_INDEX_LABEL: message(KEYS.CREATE_BLOG_INDEX_LABEL),
  CREATE_BLOG_POST_TEMPLATE_LABEL: message(
    KEYS.CREATE_BLOG_POST_TEMPLATE_LABEL,
  ),
  CREATE_BLOG_TEMPLATES_LOADING: message(KEYS.CREATE_BLOG_TEMPLATES_LOADING),
  CREATE_BLOG_NO_INDEX: message(KEYS.CREATE_BLOG_NO_INDEX),
  CREATE_BLOG_NO_POST: message(KEYS.CREATE_BLOG_NO_POST),
  CREATE_BLOG_NO_TEMPLATES: message(KEYS.CREATE_BLOG_NO_TEMPLATES),
  CREATE_BLOG_OPEN_DESIGN: message(KEYS.CREATE_BLOG_OPEN_DESIGN),
  VALIDATION_BLOG_INDEX_REQUIRED: message(
    KEYS.VALIDATION_BLOG_INDEX_REQUIRED,
  ),
  VALIDATION_BLOG_POST_TEMPLATE_REQUIRED: message(
    KEYS.VALIDATION_BLOG_POST_TEMPLATE_REQUIRED,
  ),
  VALIDATION_BLOG_DESCRIPTION_TOO_LONG: message(
    KEYS.VALIDATION_BLOG_DESCRIPTION_TOO_LONG,
  ),
  BLOG_PROPERTIES_DIALOG_TITLE: message(KEYS.BLOG_PROPERTIES_DIALOG_TITLE),
  BLOG_PROPERTIES_HINT: message(KEYS.BLOG_PROPERTIES_HINT),
  BLOG_PROPERTIES_DESCRIPTION_LABEL: message(
    KEYS.BLOG_PROPERTIES_DESCRIPTION_LABEL,
  ),
  BLOG_PROPERTIES_POST_TEMPLATE_LABEL: message(
    KEYS.BLOG_PROPERTIES_POST_TEMPLATE_LABEL,
  ),
  BLOG_PROPERTIES_PATH_LABEL: message(KEYS.BLOG_PROPERTIES_PATH_LABEL),
  BLOG_PROPERTIES_LOADING: message(KEYS.BLOG_PROPERTIES_LOADING),
  BLOG_PROPERTIES_LOAD_ERROR: message(KEYS.BLOG_PROPERTIES_LOAD_ERROR),
  BLOG_PROPERTIES_TEMPLATES_LOADING: message(
    KEYS.BLOG_PROPERTIES_TEMPLATES_LOADING,
  ),
  BLOG_PROPERTIES_TEMPLATES_EMPTY: message(
    KEYS.BLOG_PROPERTIES_TEMPLATES_EMPTY,
  ),
  BLOG_POSTS_DIALOG_TITLE: message(KEYS.BLOG_POSTS_DIALOG_TITLE),
  BLOG_POSTS_HINT: message(KEYS.BLOG_POSTS_HINT),
  BLOG_POSTS_LOADING: message(KEYS.BLOG_POSTS_LOADING),
  BLOG_POSTS_LOAD_ERROR: message(KEYS.BLOG_POSTS_LOAD_ERROR),
  BLOG_POSTS_EMPTY: message(KEYS.BLOG_POSTS_EMPTY),
  BLOG_POSTS_CLOSE: message(KEYS.BLOG_POSTS_CLOSE),
  BLOG_POST_TITLE_LABEL: message(KEYS.BLOG_POST_TITLE_LABEL),
  BLOG_POST_FILE_LABEL: message(KEYS.BLOG_POST_FILE_LABEL),
  BLOG_POST_CREATE_SUBMIT: message(KEYS.BLOG_POST_CREATE_SUBMIT),
  BLOG_POST_CREATE_BUSY: message(KEYS.BLOG_POST_CREATE_BUSY),
  BLOG_POST_CREATE_ERROR: message(KEYS.BLOG_POST_CREATE_ERROR),
  BLOG_POST_CREATED: message(KEYS.BLOG_POST_CREATED),
  BLOG_POST_OPEN_EDITOR_FAILED: message(KEYS.BLOG_POST_OPEN_EDITOR_FAILED),
  BLOG_POSTS_NEW_POST_LABEL: message(KEYS.BLOG_POSTS_NEW_POST_LABEL),
  VALIDATION_BLOG_POST_FILE_REQUIRED: message(
    KEYS.VALIDATION_BLOG_POST_FILE_REQUIRED,
  ),
  VALIDATION_BLOG_POST_FILE_TOO_LONG: message(
    KEYS.VALIDATION_BLOG_POST_FILE_TOO_LONG,
  ),
  VALIDATION_BLOG_POST_FILE_PATH: message(KEYS.VALIDATION_BLOG_POST_FILE_PATH),
  SECURE_BADGE: message(KEYS.SECURE_BADGE),
  SECURE_TITLE: message(KEYS.SECURE_TITLE),
  TYPE_SECTION_LINK: message(KEYS.TYPE_SECTION_LINK),
  TYPE_EXTERNAL_LINK: message(KEYS.TYPE_EXTERNAL_LINK),
  TYPE_BLOG: message(KEYS.TYPE_BLOG),
  LANDING_PAGE_ID_LABEL: message(KEYS.LANDING_PAGE_ID_LABEL),
  VALIDATION_URL_NAME_REQUIRED: message(KEYS.VALIDATION_URL_NAME_REQUIRED),
  VALIDATION_URL_NAME_TOO_LONG: message(KEYS.VALIDATION_URL_NAME_TOO_LONG),
  VALIDATION_URL_NAME_CHARS: message(KEYS.VALIDATION_URL_NAME_CHARS),
  VALIDATION_TITLE_REQUIRED: message(KEYS.VALIDATION_TITLE_REQUIRED),
  VALIDATION_TITLE_TOO_LONG: message(KEYS.VALIDATION_TITLE_TOO_LONG),
  VALIDATION_URL_REQUIRED: message(KEYS.VALIDATION_URL_REQUIRED),
  VALIDATION_URL_TOO_LONG: message(KEYS.VALIDATION_URL_TOO_LONG),
  VALIDATION_URL_SCHEME_BLOCKED: message(KEYS.VALIDATION_URL_SCHEME_BLOCKED),
  VALIDATION_URL_INVALID: message(KEYS.VALIDATION_URL_INVALID),
};

/** Alias kept so older tests that look for TREE_READONLY_NOTE still compile if imported. */
export const TREE_READONLY_NOTE_LEGACY = ARCH_MSG.TREE_STRUCTURE_NOTE;
