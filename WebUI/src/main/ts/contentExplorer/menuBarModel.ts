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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * DCE-style Explorer top menu bar model (#2731 / parent #2400).
 *
 * <p>Mirrors the top-level groups in Desktop Content Explorer
 * {@code ContentExplorerMenu.xml}: Content / View / Help. Leaf command
 * ids are product shell chrome (not server action menus); server-driven
 * nested actions stay on {@link ActionToolbar}.</p>
 */

import { EXPLORER_MSG } from "./messages";

/** Stable command ids invoked by the Explorer menu bar. */
export type ExplorerMenuCommandId =
  | "content-search"
  | "content-clipboard-add"
  | "content-multi-copy"
  | "content-multi-move"
  | "content-multi-recycle"
  | "content-multi-purge"
  | "content-multi-restore"
  | "content-create-site"
  | "content-site-copy"
  | "content-site-rename"
  | "content-subfolder-copy"
  | "content-copy-folder-path"
  | "content-copy-item-guid"
  | "content-set-workflow"
  | "content-set-folder-workflow"
  | "content-set-folder-community"
  | "content-set-folder-locale"
  | "content-set-folder-display-format"
  | "content-set-folder-allowed-sites"
  | "content-set-community"
  | "content-change-page-template"
  | "content-mobile-preview"
  | "view-refresh"
  | "view-search"
  | "view-security"
  | "view-item-properties"
  | "view-translations"
  | "view-relationships"
  | "view-dependencies"
  | "view-clipboard"
  | "view-recent"
  | "view-favorites"
  | "help-explorer"
  | "help-about";

export type ExplorerMenuBarGroupId = "content" | "view" | "help";

export interface ExplorerMenuBarItem {
  /** Stable id for test selectors and handlers. */
  id: ExplorerMenuCommandId;
  /** TMX message key for the label. */
  labelKey: string;
  /** Optional aria-label key (falls back to labelKey). */
  ariaLabelKey?: string;
  /** Optional stable data-testid (legacy shell toggles reuse these). */
  testId?: string;
  /** When true, item is rendered as a checked toggle (aria-checked). */
  toggle?: boolean;
  /** Optional disabled predicate flag name resolved by the host. */
  disabledWhen?:
    | "noSelection"
    | "noSiteContext"
    | "noFolderContext";
}

export interface ExplorerMenuBarGroup {
  id: ExplorerMenuBarGroupId;
  /** TMX message key for the top-level menu label. */
  labelKey: string;
  /** Access key hint (display only; not auto-bound for SPA a11y). */
  mnemonic?: string;
  items: ReadonlyArray<ExplorerMenuBarItem>;
}

/**
 * Static DCE-equivalent grouping for the modern Explorer shell chrome.
 * Pure data — no React / i18n resolution — so Vitest can assert structure
 * without a DOM.
 */
export function buildExplorerMenuBarGroups(): ReadonlyArray<ExplorerMenuBarGroup> {
  return [
    {
      id: "content",
      labelKey: EXPLORER_MSG.MENU_CONTENT,
      mnemonic: "C",
      items: [
        {
          id: "content-search",
          labelKey: EXPLORER_MSG.SEARCH_TITLE,
          ariaLabelKey: EXPLORER_MSG.TOGGLE_SEARCH_ARIA,
          testId: "explorer-menu-content-search",
          /** Same panel as View → Search (#2850 / #2407 slice 3). */
          toggle: true,
        },
        {
          id: "content-clipboard-add",
          labelKey: EXPLORER_MSG.CLIPBOARD_ADD,
          ariaLabelKey: EXPLORER_MSG.CLIPBOARD_ADD,
          testId: "explorer-clipboard-add",
          disabledWhen: "noSelection",
        },
        {
          id: "content-multi-copy",
          labelKey: EXPLORER_MSG.MULTI_COPY,
          ariaLabelKey: EXPLORER_MSG.MULTI_COPY,
          testId: "explorer-multi-copy",
          disabledWhen: "noSelection",
        },
        {
          id: "content-multi-move",
          labelKey: EXPLORER_MSG.MULTI_MOVE,
          ariaLabelKey: EXPLORER_MSG.MULTI_MOVE,
          testId: "explorer-multi-move",
          disabledWhen: "noSelection",
        },
        {
          id: "content-multi-recycle",
          labelKey: EXPLORER_MSG.MULTI_RECYCLE,
          ariaLabelKey: EXPLORER_MSG.MULTI_RECYCLE,
          testId: "explorer-multi-recycle",
          disabledWhen: "noSelection",
        },
        {
          id: "content-multi-purge",
          labelKey: EXPLORER_MSG.MULTI_PURGE,
          ariaLabelKey: EXPLORER_MSG.MULTI_PURGE,
          testId: "explorer-multi-purge",
          disabledWhen: "noSelection",
        },
        {
          id: "content-multi-restore",
          labelKey: EXPLORER_MSG.MULTI_RESTORE,
          ariaLabelKey: EXPLORER_MSG.MULTI_RESTORE,
          testId: "explorer-multi-restore",
          disabledWhen: "noSelection",
        },
        {
          id: "content-create-site",
          labelKey: EXPLORER_MSG.SITE_CREATE_TITLE,
          ariaLabelKey: EXPLORER_MSG.TOGGLE_SITE_CREATE_ARIA,
          testId: "explorer-content-create-site",
          toggle: true,
        },
        {
          id: "content-site-copy",
          labelKey: EXPLORER_MSG.SITE_COPY_TITLE,
          ariaLabelKey: EXPLORER_MSG.TOGGLE_SITE_COPY_ARIA,
          testId: "explorer-content-site-copy",
          toggle: true,
          disabledWhen: "noSiteContext",
        },
        {
          id: "content-site-rename",
          labelKey: EXPLORER_MSG.SITE_RENAME_TITLE,
          ariaLabelKey: EXPLORER_MSG.TOGGLE_SITE_RENAME_ARIA,
          testId: "explorer-content-site-rename",
          toggle: true,
          disabledWhen: "noSiteContext",
        },
        {
          id: "content-subfolder-copy",
          labelKey: EXPLORER_MSG.SUBFOLDER_COPY_TITLE,
          ariaLabelKey: EXPLORER_MSG.TOGGLE_SUBFOLDER_COPY_ARIA,
          testId: "explorer-content-subfolder-copy",
          toggle: true,
          disabledWhen: "noFolderContext",
        },
        {
          id: "content-copy-folder-path",
          labelKey: EXPLORER_MSG.COPY_FOLDER_PATH,
          ariaLabelKey: EXPLORER_MSG.COPY_FOLDER_PATH_ARIA,
          testId: "explorer-copy-folder-path",
        },
        {
          id: "content-copy-item-guid",
          labelKey: EXPLORER_MSG.COPY_ITEM_GUID,
          ariaLabelKey: EXPLORER_MSG.COPY_ITEM_GUID_ARIA,
          testId: "explorer-copy-item-guid",
        },
        {
          id: "content-set-workflow",
          labelKey: EXPLORER_MSG.SET_WORKFLOW,
          ariaLabelKey: EXPLORER_MSG.SET_WORKFLOW_ARIA,
          testId: "explorer-set-workflow",
        },
        {
          id: "content-set-folder-workflow",
          labelKey: EXPLORER_MSG.SET_FOLDER_WORKFLOW,
          ariaLabelKey: EXPLORER_MSG.SET_FOLDER_WORKFLOW_ARIA,
          testId: "explorer-set-folder-workflow",
        },
        {
          id: "content-set-folder-community",
          labelKey: EXPLORER_MSG.SET_FOLDER_COMMUNITY,
          ariaLabelKey: EXPLORER_MSG.SET_FOLDER_COMMUNITY_ARIA,
          testId: "explorer-set-folder-community",
        },
        {
          id: "content-set-folder-locale",
          labelKey: EXPLORER_MSG.SET_FOLDER_LOCALE,
          ariaLabelKey: EXPLORER_MSG.SET_FOLDER_LOCALE_ARIA,
          testId: "explorer-set-folder-locale",
        },
        {
          id: "content-set-folder-display-format",
          labelKey: EXPLORER_MSG.SET_FOLDER_DISPLAY_FORMAT,
          ariaLabelKey: EXPLORER_MSG.SET_FOLDER_DISPLAY_FORMAT_ARIA,
          testId: "explorer-set-folder-display-format",
        },
        {
          id: "content-set-folder-allowed-sites",
          labelKey: EXPLORER_MSG.SET_FOLDER_ALLOWED_SITES,
          ariaLabelKey: EXPLORER_MSG.SET_FOLDER_ALLOWED_SITES_ARIA,
          testId: "explorer-set-folder-allowed-sites",
        },
        {
          id: "content-set-community",
          labelKey: EXPLORER_MSG.SET_COMMUNITY,
          ariaLabelKey: EXPLORER_MSG.SET_COMMUNITY_ARIA,
          testId: "explorer-set-community",
        },
        {
          id: "content-change-page-template",
          labelKey: EXPLORER_MSG.CHANGE_PAGE_TEMPLATE,
          ariaLabelKey: EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_ARIA,
          testId: "explorer-change-page-template",
        },
        {
          id: "content-mobile-preview",
          labelKey: EXPLORER_MSG.MOBILE_PREVIEW,
          ariaLabelKey: EXPLORER_MSG.MOBILE_PREVIEW_ARIA,
          testId: "explorer-mobile-preview",
        },
      ],
    },
    {
      id: "view",
      labelKey: EXPLORER_MSG.MENU_VIEW,
      mnemonic: "V",
      items: [
        {
          id: "view-refresh",
          labelKey: EXPLORER_MSG.MENU_VIEW_REFRESH,
          testId: "explorer-menu-view-refresh",
        },
        {
          id: "view-search",
          labelKey: EXPLORER_MSG.SEARCH_TITLE,
          ariaLabelKey: EXPLORER_MSG.TOGGLE_SEARCH_ARIA,
          testId: "explorer-toggle-search",
          toggle: true,
        },
        {
          id: "view-security",
          labelKey: EXPLORER_MSG.SECURITY_TITLE,
          ariaLabelKey: EXPLORER_MSG.TOGGLE_SECURITY_ARIA,
          testId: "explorer-toggle-security",
          toggle: true,
        },
        {
          id: "view-item-properties",
          labelKey: EXPLORER_MSG.ITEM_PROPS_TITLE,
          ariaLabelKey: EXPLORER_MSG.TOGGLE_ITEM_PROPS_ARIA,
          testId: "explorer-toggle-item-properties",
          toggle: true,
        },
        {
          id: "view-translations",
          labelKey: EXPLORER_MSG.TRANSLATIONS_TITLE,
          ariaLabelKey: EXPLORER_MSG.TOGGLE_TRANSLATIONS_ARIA,
          testId: "explorer-toggle-translations",
          toggle: true,
        },
        {
          id: "view-relationships",
          labelKey: EXPLORER_MSG.RELATIONSHIPS_TITLE,
          ariaLabelKey: EXPLORER_MSG.TOGGLE_RELATIONSHIPS_ARIA,
          testId: "explorer-toggle-relationships",
          toggle: true,
        },
        {
          id: "view-dependencies",
          labelKey: EXPLORER_MSG.DEPENDENCY_TITLE,
          ariaLabelKey: EXPLORER_MSG.TOGGLE_DEPENDENCIES_ARIA,
          testId: "explorer-toggle-dependencies",
          toggle: true,
        },
        {
          id: "view-clipboard",
          labelKey: EXPLORER_MSG.CLIPBOARD_TITLE,
          ariaLabelKey: EXPLORER_MSG.TOGGLE_CLIPBOARD_ARIA,
          testId: "explorer-toggle-clipboard",
          /** Always enabled so empty clipboard can still be viewed (#3544 / #3551). */
          toggle: true,
        },
        {
          id: "view-recent",
          labelKey: EXPLORER_MSG.RECENT_TITLE,
          ariaLabelKey: EXPLORER_MSG.TOGGLE_RECENT_ARIA,
          testId: "explorer-toggle-recent",
          toggle: true,
        },
        {
          id: "view-favorites",
          labelKey: EXPLORER_MSG.FAVORITES_TITLE,
          ariaLabelKey: EXPLORER_MSG.TOGGLE_FAVORITES_ARIA,
          testId: "explorer-toggle-favorites",
          toggle: true,
        },
      ],
    },
    {
      id: "help",
      labelKey: EXPLORER_MSG.MENU_HELP,
      mnemonic: "H",
      items: [
        {
          id: "help-explorer",
          labelKey: EXPLORER_MSG.MENU_HELP_EXPLORER,
          testId: "explorer-menu-help-explorer",
        },
        {
          id: "help-about",
          labelKey: EXPLORER_MSG.MENU_HELP_ABOUT,
          testId: "explorer-menu-help-about",
        },
      ],
    },
  ];
}

/** Top-level group ids in DCE order (Content → View → Help). */
export function explorerMenuBarGroupIds(): ReadonlyArray<ExplorerMenuBarGroupId> {
  return buildExplorerMenuBarGroups().map((g) => g.id);
}
