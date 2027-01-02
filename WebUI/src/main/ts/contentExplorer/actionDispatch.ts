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
 * Explorer server-action dispatcher. Presentation never navigates to Data
 * Flow (legacy XML application) URLs — those 404 from the SPA.
 *
 * @see specs/992-react-content-explorer/contracts/action-execution.md
 */

import {
  findAllowedTemplateMenus,
  mapActionMenusToMenuActions,
} from "../api/contentExplorer/actionMenuApi";
import {
  describeFlushCacheBatch,
  fetchPreviewLocation,
  flushAssemblerCache,
  flushAssemblerCacheForCheckedItems,
  resetNavigation,
} from "../api/contentExplorer/assemblyApi";
import {
  createNewCopy,
  createPromotableVersion,
} from "../api/contentExplorer/itemCopyApi";
import {
  approveSelectedItemsToIncrementalQueue,
  approveSelectedItemToIncrementalQueue,
  describeApproveBatch,
  describeUnapproveBatch,
  removeSelectedItemFromIncrementalQueue,
  unapproveSelectedItemsOnIncrementalQueue,
  unapproveSelectedItemOnIncrementalQueue,
} from "../api/contentExplorer/incrementalApproveApi";
import { del, isApiError } from "../api/client";
import { PATHS, withCmsContextPrefix } from "../api/paths";
import {
  linkFolderItem,
  unlinkFolderItem,
} from "../api/contentExplorer/pathApi";
import {
  checkInItem,
  checkOutItem,
  forceCheckInItem,
} from "../api/contentExplorer/itemWorkflowApi";
import { checkinEditorItem } from "../editor/itemFieldsApi";
import {
  formatTakedownConfirmBody,
  linkedPagePathsForConfirm,
  isCheckinActionName,
  isCheckoutActionName,
  isForceCheckinActionName,
  isPublishNowActionName,
  isPublishingHistoryActionName,
  isRemoveFromStagingActionName,
  isStageActionName,
  isTakedownActionName,
  loadLinkedPagesForTakedown,
  publishBulkLockFailure,
  publishSelectedFolder,
  publishSelectedItem,
  publishSelectedItems,
  type PublishLockLookup,
  describePublishBatch,
  removeFromStagingSelectedFolder,
  removeFromStagingSelectedItem,
  removeFromStagingSelectedItems,
  resolvePublishKind,
  describeRemoveFromStagingBatch,
  describeStageBatch,
  describeTakedownBatch,
  listStageFolderChildren,
  partitionStageSelection,
  stageBulkLockFailure,
  type StageLockLookup,
  stageSelectedFolder,
  stageSelectedItem,
  stageSelectedItems,
  type PublishBatchResult,
  type RemoveFromStagingBatchResult,
  takedownBulkLockFailure,
  type TakedownLockLookup,
  takedownSelectedItem,
  takedownSelectedItems,
  type StageBatchResult,
  type TakedownBatchResult,
  unstageBulkLockFailure,
} from "./itemPublish";
import {
  clearScheduledDatesOnSelection,
  describeClearScheduleSelection,
  formatScheduleBatchFailure,
  getItemScheduleDates,
  isClearScheduledDatesActionName,
  isScheduleActionName,
  isScheduleSaveBlank,
  publishableScheduleTargets,
  scheduleBulkLockFailure,
  scheduleFailureMessage,
  scheduleSelectedItems,
  skippedClearFolderNames,
  setItemScheduleDates,
  validateScheduleDateRange,
  type ItemScheduleDates,
  type ScheduleBatchResult,
  type ScheduleItemFailure,
  type ScheduleLockLookup,
} from "./itemScheduleDates";
import type { MenuAction, PSPathItem } from "../api/contentExplorer/types";
import { classifyUrl, safeNavigate } from "../util/safeNavigate";
import {
  ASSEMBLY_WINDOW_FEATURES,
  assemblyCompareWindowName,
  assemblyWindowName,
  buildAssemblyCompareUrl,
  buildAssemblyHostUrl,
} from "../assembly/assemblyHostUrl";
import {
  EDITOR_WINDOW_FEATURES,
  buildEditorHostUrl,
  editorWindowName,
} from "../editor/editorHostUrl";
import { createEditorItem } from "../editor/itemCreateApi";
import {
  isExplorerPageType,
  loadPageTemplates,
  type PageTemplateChoice,
} from "../editor/pageTemplates";
import {
  contentTypeChoicesFromActions,
  isNewItemHostActionName,
  loadAllowedContentTypes,
  type ContentTypeChoice,
} from "./contentTypeChoices";
import {
  isNewItemHostName,
  isRetiredCatalogActionName,
  parseExplorerContentId,
} from "./menuCatalogLoad";
import { isRecyclingExplorerPath, resolveFolderPathFromSelection } from "./folderPath";
import {
  lookupCheckoutOwner,
  type CheckoutOwnerInfo,
} from "./checkoutOwner";
import { runMultiNewCopy } from "./multiSelectNewCopy";
import { restoreRecycledItem } from "../api/contentExplorer/folderMutations";
import { message } from "../i18n/message";
import { EXPLORER_MSG } from "./messages";
import {
  buildSitePathPreviewUrl,
  normalizeCmsPath,
  openPreviewItem,
  resolvePreviewKind,
} from "./previewItem";
import { isFolder } from "./selection";
import {
  partitionWorkflowSelection,
  runBulkWorkflowBatch,
  type BulkWorkflowReportInput,
} from "./bulkWorkflowTransition";
import { parseWorkflowTransitionTrigger } from "./workflowMenuActions";
import {
  type AssemblySlotContext,
  isSlotActionName,
  slotContextHasRelationship,
  slotContextHasSlot,
} from "../assembly/slotContext";
import {
  addSlotRelationship,
  changeSlotTemplateSlot,
  fetchSlotAllowedTemplates,
  moveSlotRelationship,
  removeSlotRelationship,
} from "../api/contentExplorer/slotRelationshipApi";

export type ActionKind =
  | "client"
  | "rest"
  | "editor"
  | "unavailable"
  | "legacy-file"
  | "workflow";

const EDITOR_NAMES = new Set([
  "edit",
  "edit_content",
  "quick_edit",
  "view_content",
  "revision_viewcontent",
  "revision_viewproperties",
  "revision_promote",
]);

const PREVIEW_PARENT_NAMES = new Set([
  "item_preview",
  "enterprise_preview",
  "corporate_preview",
  "slot_item_preview",
  "slot_item_enterprise_preview",
  "slot_item_corporate_preview",
]);

/** Explorer Active Assembly parents — open the preview-first host (996). */
export const AA_PREVIEW_PARENT_NAMES = new Set([
  "item_activeassembly",
  "enterpriseitem_activeassembly",
  "corporateitem_activeassembly",
  "item_assembly",
]);

/**
 * Retired catalog actions (#8116, parent #4530). The canonical set lives
 * in menuCatalogLoad ({@code RETIRED_CATALOG_ACTION_NAMES}); dispatch
 * keeps an explicit retired message for stale references instead of the
 * old generic unavailable stub.
 */

const P1_PANEL_NAMES = new Set([
  "translate",
  "item_viewdependents",
  "workflow_revisions",
  "workflow_audittrail",
  "publishing_history",
  "item_publishing_history",
  "pubhistory",
  "publish_history",
  "edit_properties",
  "view_properties",
]);

const P1_REST_NAMES = new Set([
  "flush_cache",
  "navreset",
  "workflow_newversion",
  "edit_promotableversion",
  "approve_incremental",
  "unapprove_incremental",
  "remove_incremental",
]);

const DATA_FLOW_PATH_MARKERS = [
  "sys_cxsupport",
  "sys_action",
  "sys_cesupport",
  "sys_rcsupport",
  "sys_cx/",
  "sys_cx?",
  "sys_cxitemassembly",
  "sys_cxdependencytree",
  "sys_uisupport",
  "sys_actiontranslate",
  "rxs_navsupport",
  "sys_cmp",
];

/** Content Editor XML apps used as New Item / Edit URLs (P3 — do not navigate). */
const CONTENT_EDITOR_PATH_MARKERS = [
  "rx_ce",
  "psx_ce",
  "sys_ce/",
  "contenteditorurls",
  "checkoutedit",
  "checkoutaapage",
  "checkoutaadoc",
];

export interface ActionDispatchContext {
  item: PSPathItem | null;
  folderPath?: string | null;
  onOpen?: (item: PSPathItem) => void;
  onPreview?: (item: PSPathItem) => void | Promise<void>;
  onPurge?: (item: PSPathItem) => Promise<void>;
  onRestore?: (item: PSPathItem) => Promise<void>;
  onShowTranslations?: () => void;
  onShowItemProperties?: (readOnly: boolean) => void;
  onShowDependencies?: () => void;
  onShowRevisions?: (tab: "revisions" | "audit") => void;
  onShowPublishingHistory?: (item: PSPathItem) => void;
  /** Native lifecycle panel (#8116, parent #4530). */
  onShowLifecycleAnalysis?: (item: PSPathItem | null) => void;
  flushCache?: () => Promise<void>;
  resetNav?: () => Promise<void>;
  createCopy?: (itemId: string) => Promise<void>;
  /**
   * Folder list refresh after one same-folder new copy succeeds.
   * Not called for cancel, a folder, or HTTP 400/403/409.
   */
  onItemCopied?: (copied: {
    sourceId: string;
    name: string;
    copyId?: string;
  }) => void | Promise<void>;
  createPromotable?: (itemId: string) => Promise<void>;
  approveIncremental?: (itemId: string) => Promise<void>;
  unapproveIncremental?: (itemId: string) => Promise<void>;
  removeIncremental?: (itemId: string) => Promise<void>;
  createItem?: typeof createEditorItem;
  loadPageTemplates?: typeof loadPageTemplates;
  pickPageTemplate?: (
    templates: PageTemplateChoice[],
  ) => Promise<string | null>;
  loadContentTypes?: () => Promise<ContentTypeChoice[]>;
  pickContentType?: (
    types: ContentTypeChoice[],
  ) => Promise<string | null>;
  onPublish?: (item: PSPathItem) => Promise<void>;
  onTakedown?: (item: PSPathItem) => Promise<void>;
  /**
   * Checkout-owner preflight for single-item Take Down (#7879, parent
   * #4530), shared by single-item Stage and Remove-from-Staging (#7891),
   * single-item Schedule and Clear scheduled dates (#7909), and by the
   * bulk Take Down (#7903), bulk Stage, and bulk Remove-from-Staging
   * (#7907) fallbacks plus the Schedule / Clear-schedule batches (#7909).
   * Defaults to {@link lookupCheckoutOwner}; tests inject a stub
   * so the lock guard is covered without URL-sniffing the fetch mock.
   * A lookup failure never blocks the action (classic-Finder parity).
   */
  lookupTakedownLock?: (itemId: string) => Promise<CheckoutOwnerInfo>;
  onStage?: (item: PSPathItem) => Promise<void>;
  /**
   * Bulk Stage / Remove-from-Staging confirm dialog with per-item reporting
   * (#6469). The shell opens {@code BulkStageDialog} and resolves with the
   * outcome; null means the operator cancelled before anything ran. When
   * absent, dispatch keeps the legacy {@code confirm} + banner flow.
   * Multi-select (#6469) plus single-item and folder-children selections
   * (#6530) route through this dialog so every stage flow shares the same
   * confirm list + per-item outcomes + summary chrome.
   */
  confirmBulkStage?: (args: {
    mode: "stage" | "unstage";
    items: readonly PSPathItem[];
  }) => Promise<{ ran: boolean; refresh: boolean } | null>;
  /**
   * Bulk workflow-transition dialog with comment + per-item reporting
   * (#7526, parent #4530). The shell opens
   * {@code BulkWorkflowTransitionDialog} and resolves with the outcome;
   * null means the operator cancelled before anything ran. When absent,
   * dispatch keeps the generic {@code confirm} +
   * {@code promptWorkflowComment} + banner flow. One trigger and one
   * comment apply per eligible item; items
   * outside the trigger allowlist are named as skipped, never run.
   */
  confirmBulkWorkflowTransition?: (args: {
    trigger: string;
    items: readonly PSPathItem[];
    commentRequired: boolean;
  }) => Promise<{ ran: boolean; refresh: boolean } | null>;
  /**
   * Accessible Take Down confirm dialog (#6996, parent #4530). The shell
   * opens {@code TakedownConfirmDialog} and resolves true only when the
   * operator confirms; cancel / Escape resolves false and nothing is
   * taken down. When absent, dispatch keeps the generic {@code confirm}
   * flow (fail-closed when that handler is also absent, #8765). Linked
   * pages are pre-sliced to the ten-path confirm cap by the caller.
   */
  confirmTakedown?: (args: {
    items: readonly PSPathItem[];
    linkedPaths: readonly string[];
    /** Folder display names dropped from a multi-select confirm (#7640). */
    skippedFolders?: readonly string[];
  }) => Promise<boolean>;
  /**
   * Bulk Take Down dialog with per-item reporting (#7741, parent #4530).
   * The shell opens {@code BulkTakedownDialog} and resolves with the
   * outcome; null means the operator cancelled before anything ran. When
   * absent, dispatch keeps the legacy {@code confirmTakedown} + banner
   * flow. Only the checkbox multi-select routes here; single-item
   * takedown keeps {@code confirmTakedown} with its linked-pages confirm.
   */
  confirmBulkTakedown?: (args: {
    items: readonly PSPathItem[];
  }) => Promise<{ ran: boolean; refresh: boolean } | null>;
  /**
   * Bulk Publish Now dialog with lock preflight and per-item reporting
   * (#9850, parent #4530). The shell opens {@code BulkPublishDialog} and
   * resolves with the outcome; null means the operator cancelled before
   * anything ran. When absent, dispatch keeps the legacy {@code confirm}
   * + banner flow. Multi-select publish routes here; single-item and
   * folder publish keep their own confirm flows.
   */
  confirmBulkPublish?: (args: {
    items: readonly PSPathItem[];
  }) => Promise<{ ran: boolean; refresh: boolean } | null>;
  /**
   * Checkbox multi-selection. When length is 2 or more, Publish now,
   * Stage, Take Down, Remove from Staging, Check Out, workflow
   * transitions, Copy URL, and New Copy use one action for every eligible
   * page or asset and skip folders.
   */
  selectedItems?: readonly PSPathItem[];
  onRemoveFromStaging?: (item: PSPathItem) => Promise<void>;
  onSchedule?: (item: PSPathItem, dates: ItemScheduleDates) => Promise<void>;
  onForceCheckin?: (item: PSPathItem) => Promise<void>;
  pickScheduleDates?: (
    item: PSPathItem,
    current: ItemScheduleDates,
    options?: { applyCount: number },
  ) => Promise<ItemScheduleDates | null>;
  /**
   * Opens the clear-dates dialog. Resolves true only after empty dates
   * were saved. Cancel and HTTP 400/403/409 resolve false (dialog stays
   * open on those errors; the shell must not treat them as success).
   */
  confirmClearScheduledDates?: (item: PSPathItem) => Promise<boolean>;
  /**
   * Accessible multi-select clear-dates confirm (#7633, parent #4530).
   * Resolves true only on confirm; cancel / Escape resolves false and
   * nothing is cleared. When absent, dispatch keeps the generic
   * {@code confirm} flow (fail-closed when that handler is also absent,
   * #8765).
   */
  confirmClearScheduleMulti?: (
    items: readonly PSPathItem[],
  ) => Promise<boolean>;
  /** Parent menu name when the user activated a child (AA vs Preview). */
  parentName?: string;
  writeClipboard?: (text: string) => Promise<void>;
  /**
   * Generic confirm gate (#8765, parent #4530). Hosts supply the in-app
   * {@code ExplorerConfirmDialog} promise; dispatch never falls back to a
   * native browser dialog. When absent, every confirm-gated action fails
   * closed (cancelled) instead of running.
   */
  confirm?: (body: string) => boolean | Promise<boolean>;
  openWindow?: (url: string, target?: string, features?: string) => Window | null;
  fetchPreview?: typeof fetchPreviewLocation;
  /**
   * When a legacy assembler URL has no template id, resolve one for the
   * selected content id. Default lists allowed template menus (not AA).
   * Return null when the item has no preview target.
   */
  resolveAssemblerTemplate?: (contentId: number) => Promise<number | null>;
  runWorkflow?: (
    itemId: string,
    trigger: string,
    comment?: string,
  ) => Promise<void>;
  /**
   * Comment collector for comment-required workflow triggers (#8765).
   * Return null or blank to cancel. May answer synchronously or via the
   * host's in-app prompt dialog; when absent the transition is cancelled
   * (no native prompt fallback).
   */
  promptWorkflowComment?: (
    trigger: string,
  ) => string | null | Promise<string | null>;
  /**
   * Revision comment for one selected page or asset (#5199). Return null to
   * cancel (no check-in request). An empty string checks in with no comment.
   * Multi-select does not call this. When absent, check-in is cancelled
   * (no native prompt fallback, #8765).
   */
  promptCheckinComment?: () => Promise<string | null> | string | null;
  /**
   * Selected AA slot (and optional relationship). Folder browse has no
   * slot — dispatch must not invent Arrange_* from a folder.
   */
  slot?: AssemblySlotContext | null;
  addToSlot?: typeof addSlotRelationship;
  removeSlotRel?: typeof removeSlotRelationship;
  moveSlotRel?: typeof moveSlotRelationship;
  changeSlotTemplate?: typeof changeSlotTemplateSlot;
  pickSlotDependent?: (
    slot: AssemblySlotContext,
  ) => Promise<{ contentId: number; templateId: number; folderId?: number } | null>;
  pickSlotCreate?: (
    slot: AssemblySlotContext,
  ) => Promise<{
    contentType: string;
    folderPath: string;
    templateId?: string;
    snippetTemplateId: number;
  } | null>;
  pickSlotTemplateSlot?: (
    slot: AssemblySlotContext,
  ) => Promise<{ slotId: number; templateId: number } | null>;
}

export interface ActionDispatchResult {
  kind: ActionKind;
  messageKey?: string;
  /** Already-resolved operator text (batch stage details). Prefer over messageKey. */
  messageText?: string;
  /**
   * {@code success} is operator confirmation after the call returned ok.
   * Failures stay on {@code messageKey} / {@code messageText} without this flag
   * so the shell does not claim the assembler cache was flushed.
   */
  outcome?: "success";
  refresh?: boolean;
  /**
   * Reload who holds the checkout only after a successful single-item
   * check-in. HTTP 400, 403, and 409 leave the displayed user in place.
   */
  refreshCheckoutOwner?: boolean;
  /** Item id the list may mark approved only after the server accepts it. */
  approvedItemId?: string;
  /** Item id whose approved mark is cleared only after the server accepts unapprove. */
  unapprovedItemId?: string;
  /** Multi-select (#7701): ids the list may mark approved after the batch accepts them. */
  approvedItemIds?: string[];
  /** Multi-select (#7701): ids whose approved mark is cleared after the batch accepts them. */
  unapprovedItemIds?: string[];
  /** Item id removed from the queue only after the server accepts the remove. */
  removedItemId?: string;
}

export function normalizeActionName(name: string | undefined | null): string {
  return (name ?? "").replace(/[\s-]/g, "_").toLowerCase();
}

export function isDataFlowActionUrl(url: string | undefined | null): boolean {
  if (url == null) {
    return false;
  }
  const u = url.trim().toLowerCase().replace(/\\/g, "/");
  if (!u) {
    return false;
  }
  return DATA_FLOW_PATH_MARKERS.some((m) => u.includes(m));
}

const WHERE_USED_NAMES = new Set([
  "item_viewdependents",
  "where_used",
  "item_whereused",
  "item_where_used",
  "view_where_used",
]);

/**
 * Classic Impact Analysis / where-used. The catalog URL is Data Flow
 * {@code sys_cxDependencyTree/dependencytree.html}, which {@link isDataFlowActionUrl}
 * also matches. That URL must open the Explorer dependencies panel, not the
 * generic "not available" toast. Other Data Flow URLs stay unavailable.
 */
export function isWhereUsedAction(
  action: Pick<MenuAction, "name" | "url">,
): boolean {
  if (WHERE_USED_NAMES.has(normalizeActionName(action.name))) {
    return true;
  }
  const url = action.url;
  if (url == null) {
    return false;
  }
  const u = url.trim().toLowerCase().replace(/\\/g, "/");
  return u.includes("sys_cxdependencytree") || u.includes("dependencytree.html");
}

/**
 * Classic Active Assembly Compare action. The catalog URL is the Data Flow
 * {@code sys_Compare/compare.html} app, retired in #8117: the React Assembly
 * Compare view owns the action now, so this URL is no longer "unavailable"
 * Data Flow HTML.
 */
export function isAssemblyCompareAction(
  action: Pick<MenuAction, "name" | "url">,
): boolean {
  const url = action.url;
  if (url == null) {
    return false;
  }
  const u = url.trim().toLowerCase().replace(/\\/g, "/");
  if (!u) {
    return false;
  }
  return u.includes("sys_compare") || u.includes("compare.html");
}

export function isContentEditorActionUrl(url: string | undefined | null): boolean {
  if (url == null) {
    return false;
  }
  const u = url.trim().toLowerCase().replace(/\\/g, "/");
  if (!u) {
    return false;
  }
  return CONTENT_EDITOR_PATH_MARKERS.some((m) => u.includes(m));
}

export function isAssemblerPreviewUrl(url: string | undefined | null): boolean {
  if (url == null) {
    return false;
  }
  const u = url.trim().toLowerCase().replace(/\\/g, "/");
  return u.includes("assembler/render") || u.includes("previewslotvariant");
}

/**
 * Publishing-lifecycle REST names (#8187): purge / restore / publish_now plus
 * the takedown / stage / schedule / checkout family. Extracted from
 * {@link classifyAction} so the dispatch router stays under the
 * complexity.cognitive max of 20. Takes the already-normalized action name.
 */
function isPublishingLifecycleRestActionName(normalizedName: string): boolean {
  return (
    normalizedName === "purge" ||
    normalizedName === "restore" ||
    isPublishNowActionName(normalizedName) ||
    isTakedownActionName(normalizedName) ||
    isStageActionName(normalizedName) ||
    isRemoveFromStagingActionName(normalizedName) ||
    isScheduleActionName(normalizedName) ||
    isClearScheduledDatesActionName(normalizedName) ||
    isForceCheckinActionName(normalizedName) ||
    isCheckoutActionName(normalizedName) ||
    isCheckinActionName(normalizedName)
  );
}

/**
 * New-item create hosts (#8187): the Create menu leaf, a New host action, or
 * a child of a New host menu. Extracted from {@link classifyAction}.
 */
function isCreateNewItemRestAction(
  action: MenuAction,
  normalizedName: string,
): boolean {
  return (
    normalizedName === "create_new_item" ||
    isNewItemHostActionName(action.name) ||
    isNewItemHostName(action.parentName)
  );
}

/**
 * Open / Refresh / Delete navigate or refresh the Explorer list in place
 * (#8187). Extracted from {@link classifyAction}.
 */
function isSimpleClientActionName(normalizedName: string): boolean {
  return (
    normalizedName === "open" ||
    normalizedName === "refresh" ||
    normalizedName === "delete"
  );
}

/**
 * Non-HTML-app URLs open through the legacy file handler (#8187). Extracted
 * from {@link classifyAction}; Data Flow and assembler-preview URLs are
 * routed earlier and never reach this fallback.
 */
function isLegacyFileActionUrl(url: string | undefined | null): boolean {
  return (
    url != null &&
    url !== "" &&
    !isDataFlowActionUrl(url) &&
    !isAssemblerPreviewUrl(url)
  );
}

export function classifyAction(action: MenuAction): ActionKind {
  const name = normalizeActionName(action.name);
  if (parseWorkflowTransitionTrigger(action.name) != null) {
    return "workflow";
  }
  if (P1_PANEL_NAMES.has(name) || name === "copy_url_to_clipboard") {
    return "client";
  }
  if (P1_REST_NAMES.has(name)) {
    return "rest";
  }
  // Retired catalog actions first (#8116): the real aa_table_editor URL
  // (../sys_action/checkoutaadoc.xml) matches the content-editor marker
  // below, so name-based retirement must win over URL sniffing.
  if (isRetiredCatalogActionName(action.name)) {
    return "client";
  }
  if (name === "lifecycle_analysis") {
    return "client";
  }
  if (EDITOR_NAMES.has(name) || isContentEditorActionUrl(action.url)) {
    return "editor";
  }
  if (AA_PREVIEW_PARENT_NAMES.has(name)) {
    return "rest";
  }
  if (isAssemblyCompareAction(action)) {
    return "rest";
  }
  if (isSlotActionName(name)) {
    return "rest";
  }
  if (isAssemblerPreviewUrl(action.url) || PREVIEW_PARENT_NAMES.has(name)) {
    return "rest";
  }
  if (isPublishingLifecycleRestActionName(name)) {
    return "rest";
  }
  if (isCreateNewItemRestAction(action, name)) {
    return "rest";
  }
  if (isWhereUsedAction(action)) {
    return "client";
  }
  // Simple client names win over the Data Flow guard (#8728): the seed
  // Open action URL is ../sys_cx/mainpage.html, which previously fell
  // into "unavailable" even though dispatch handles Open in place.
  if (isSimpleClientActionName(name)) {
    return "client";
  }
  if (isDataFlowActionUrl(action.url)) {
    return "unavailable";
  }
  if (isLegacyFileActionUrl(action.url)) {
    return "legacy-file";
  }
  return "client";
}

/** Walk a menu tree and return the parent name that owns {@code childName}. */
export function findMenuParentName(
  actions: MenuAction[],
  childName: string,
): string | undefined {
  for (const action of actions) {
    if (action.children?.some((c) => c.name === childName)) {
      return action.name;
    }
    const nested = findMenuParentName(action.children ?? [], childName);
    if (nested) {
      return nested;
    }
  }
  return undefined;
}

export function isNewItemAction(
  action: MenuAction,
  parentName?: string,
): boolean {
  // The Create menu also hosts New Copy, promotable version, and translate.
  // Those names are not content-type leaves (#5006).
  const name = normalizeActionName(action.name);
  if (
    name === "workflow_newversion" ||
    name === "edit_promotableversion" ||
    name === "translate"
  ) {
    return false;
  }
  if (isNewItemHostActionName(action.name)) {
    return true;
  }
  return isNewItemHostName(parentName) || isNewItemHostName(action.parentName);
}

async function resolveNewItemContentType(
  action: MenuAction,
  ctx: ActionDispatchContext,
): Promise<{ contentType?: string; messageKey?: string; cancelled?: boolean }> {
  if (!isNewItemHostActionName(action.name)) {
    return { contentType: action.name };
  }
  const fromChildren = contentTypeChoicesFromActions(action.children);
  const load = ctx.loadContentTypes ?? loadAllowedContentTypes;
  const types =
    fromChildren.length > 0 ? fromChildren : await load();
  if (types.length === 0) {
    return { messageKey: EXPLORER_MSG.ACTION_NEEDS_TYPE };
  }
  if (types.length === 1) {
    return { contentType: types[0].name };
  }
  if (!ctx.pickContentType) {
    return { messageKey: EXPLORER_MSG.ACTION_NEEDS_TYPE };
  }
  const picked = await ctx.pickContentType(types);
  if (!picked) {
    return { cancelled: true };
  }
  return { contentType: picked };
}

export function isAaPreviewAction(
  actionName: string | undefined,
  parentName?: string,
): boolean {
  return (
    AA_PREVIEW_PARENT_NAMES.has(normalizeActionName(actionName)) ||
    AA_PREVIEW_PARENT_NAMES.has(normalizeActionName(parentName))
  );
}

export function parseTemplateIdFromAction(action: MenuAction): number | null {
  const params = action.parameters ?? [];
  for (const p of params) {
    const n = (p.name ?? "").toLowerCase();
    if (n === "sys_template" || n === "templateid" || n === "sys_variantid") {
      const id = Number(p.value);
      if (Number.isFinite(id) && id > 0) {
        return id;
      }
    }
  }
  const url = action.url ?? "";
  try {
    const q = new URL(url, "http://localhost/").searchParams;
    const raw = q.get("sys_template") ?? q.get("templateId") ?? q.get("sys_variantid");
    const id = raw != null ? Number(raw) : NaN;
    if (Number.isFinite(id) && id > 0) {
      return id;
    }
  } catch {
    /* ignore */
  }
  return null;
}

/** First positive template id in a menu tree (depth-first). */
export function firstPositiveTemplateId(
  actions: readonly MenuAction[],
): number | null {
  for (const action of actions) {
    const id = parseTemplateIdFromAction(action);
    if (id != null) {
      return id;
    }
    if (action.children && action.children.length > 0) {
      const nested = firstPositiveTemplateId(action.children);
      if (nested != null) {
        return nested;
      }
    }
  }
  return null;
}

async function defaultResolveAssemblerTemplate(
  contentId: number,
): Promise<number | null> {
  const menus = mapActionMenusToMenuActions(
    await findAllowedTemplateMenus(contentId, false),
  );
  return firstPositiveTemplateId(menus);
}

/**
 * Legacy {@code assembler/render} and {@code previewslotvariant} URLs.
 * Opens a new window. Does not refresh or change the Explorer selection.
 * Folders and items with no template are named failures (no navigation).
 */
async function openAssemblerPreviewForSelection(
  action: MenuAction,
  ctx: ActionDispatchContext,
): Promise<ActionDispatchResult> {
  const item = ctx.item;
  if (!item || isFolder(item)) {
    return {
      kind: "rest",
      messageKey: EXPLORER_MSG.ASSEMBLER_PREVIEW_NEEDS_PAGE,
    };
  }
  const contentId = parseExplorerContentId(item.id);
  if (contentId == null) {
    return {
      kind: "rest",
      messageKey: EXPLORER_MSG.ASSEMBLER_PREVIEW_NO_TARGET,
    };
  }
  let templateId = parseTemplateIdFromAction(action);
  if (templateId == null) {
    const resolve =
      ctx.resolveAssemblerTemplate ?? defaultResolveAssemblerTemplate;
    try {
      templateId = await resolve(contentId);
    } catch {
      return { kind: "rest", messageKey: EXPLORER_MSG.PREVIEW_OPEN_ERROR };
    }
  }
  if (templateId == null) {
    return {
      kind: "rest",
      messageKey: EXPLORER_MSG.ASSEMBLER_PREVIEW_NO_TARGET,
    };
  }
  const fetchLoc = ctx.fetchPreview ?? fetchPreviewLocation;
  let previewUrl = "";
  try {
    const loc = await fetchLoc(contentId, templateId);
    previewUrl = loc.previewUrl;
  } catch {
    return { kind: "rest", messageKey: EXPLORER_MSG.PREVIEW_OPEN_ERROR };
  }
  const href = resolvePreviewHref(previewUrl);
  if (!href.toLowerCase().includes("/assembler/render")) {
    return {
      kind: "rest",
      messageKey: EXPLORER_MSG.ASSEMBLER_PREVIEW_NO_TARGET,
    };
  }
  const open = ctx.openWindow ?? defaultOpenWindow;
  open(href, `percAssemblerPreview_${contentId}`);
  return { kind: "rest" };
}

/** CMS path or site-preview URL suitable for Copy URL to Clipboard. */
export function resolveCopyableItemUrl(item: PSPathItem): string {
  const site = buildSitePathPreviewUrl(item.path);
  if (site) {
    return site;
  }
  return normalizeCmsPath(item.path);
}

function fillCopyUrlTemplate(key: string, names: readonly string[]): string {
  return message(key).split("{names}").join(names.join(", "));
}

/**
 * Copy every non-folder URL, one per line. Folders are named and skipped.
 * An item with no URL is named and the batch is not full success.
 */
async function copyUrlMultiSelection(
  ctx: ActionDispatchContext,
  items: readonly PSPathItem[],
): Promise<ActionDispatchResult> {
  const folders: string[] = [];
  const empty: string[] = [];
  const urls: string[] = [];
  for (const row of items) {
    if (isFolder(row)) {
      folders.push(checkoutItemLabel(row));
      continue;
    }
    const url = resolveCopyableItemUrl(row);
    if (!url) {
      empty.push(checkoutItemLabel(row));
      continue;
    }
    urls.push(url);
  }
  const folderNote =
    folders.length > 0
      ? fillCopyUrlTemplate(EXPLORER_MSG.ACTION_COPY_URL_SKIPPED_FOLDERS, folders)
      : "";
  const emptyNote =
    empty.length > 0
      ? fillCopyUrlTemplate(EXPLORER_MSG.ACTION_COPY_URL_EMPTY_ITEMS, empty)
      : "";
  const detail = [folderNote, emptyNote].filter(Boolean).join(" ");
  if (urls.length === 0) {
    return {
      kind: "client",
      messageKey: EXPLORER_MSG.ACTION_COPY_URL_NOTHING,
      messageText: detail || message(EXPLORER_MSG.ACTION_COPY_URL_NOTHING),
    };
  }
  const write =
    ctx.writeClipboard ??
    (async (text: string) => {
      if (typeof navigator === "undefined" || !navigator.clipboard) {
        throw new Error("clipboard");
      }
      await navigator.clipboard.writeText(text);
    });
  try {
    await write(urls.join("\n"));
  } catch {
    return { kind: "client", messageKey: EXPLORER_MSG.ACTION_COPY_URL_FAILED };
  }
  if (empty.length > 0) {
    const incomplete = message(EXPLORER_MSG.ACTION_COPY_URL_BATCH_INCOMPLETE)
      .split("{detail}")
      .join(detail);
    return {
      kind: "client",
      messageKey: EXPLORER_MSG.ACTION_COPY_URL_BATCH_INCOMPLETE,
      messageText: incomplete,
    };
  }
  if (folders.length > 0) {
    return {
      kind: "client",
      messageKey: EXPLORER_MSG.ACTION_COPY_URL_SKIPPED_FOLDERS,
      messageText: folderNote,
    };
  }
  return { kind: "client" };
}

function resolvePreviewHref(previewUrl: string): string {
  const trimmed = previewUrl.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return withCmsContextPrefix(trimmed.startsWith("/") ? trimmed : `/${trimmed}`);
}

/**
 * Permanent purge for a page or asset. Other types return false so the
 * dispatcher can show {@link EXPLORER_MSG.ACTION_UNAVAILABLE}.
 */
export async function purgeSelectedItem(item: PSPathItem): Promise<boolean> {
  const id = (item.id ?? "").trim();
  if (!id) {
    return false;
  }
  const kind = resolvePreviewKind(item);
  if (kind === "page") {
    await del<void>(`${PATHS.PAGE_PURGE}/${encodeURIComponent(id)}`);
    return true;
  }
  if (kind === "asset") {
    await del<void>(`${PATHS.ASSET_PURGE}/${encodeURIComponent(id)}`);
    return true;
  }
  return false;
}

interface CheckoutBatchFailure {
  name: string;
  status?: number;
  message: string;
}

function checkoutItemLabel(item: PSPathItem): string {
  const name = (item.name ?? "").trim();
  if (name) {
    return name;
  }
  const id = (item.id ?? "").trim();
  return id || "item";
}

function describeCheckoutBatch(result: {
  skippedFolders: string[];
  failures: CheckoutBatchFailure[];
}): string | undefined {
  const parts: string[] = [];
  if (result.skippedFolders.length > 0) {
    parts.push(
      message(EXPLORER_MSG.CHECKOUT_SKIPPED_FOLDERS)
        .split("{names}")
        .join(result.skippedFolders.join(", ")),
    );
  }
  if (result.failures.length > 0) {
    const detail = result.failures
      .map((failure) =>
        failure.status != null
          ? `${failure.name} (HTTP ${failure.status})`
          : `${failure.name} (${failure.message})`,
      )
      .join("; ");
    parts.push(
      message(EXPLORER_MSG.CHECKOUT_BATCH_INCOMPLETE)
        .split("{detail}")
        .join(detail),
    );
  }
  if (parts.length === 0) {
    return undefined;
  }
  return parts.join(" ");
}

interface CheckinBatchFailure {
  name: string;
  status?: number;
  message: string;
}

function describeCheckinBatch(result: {
  skippedFolders: string[];
  failures: CheckinBatchFailure[];
}): string | undefined {
  const parts: string[] = [];
  if (result.skippedFolders.length > 0) {
    parts.push(
      message(EXPLORER_MSG.CHECKIN_SKIPPED_FOLDERS)
        .split("{names}")
        .join(result.skippedFolders.join(", ")),
    );
  }
  if (result.failures.length > 0) {
    const detail = result.failures
      .map((failure) =>
        failure.status != null
          ? `${failure.name} (HTTP ${failure.status})`
          : `${failure.name} (${failure.message})`,
      )
      .join("; ");
    parts.push(
      message(EXPLORER_MSG.CHECKIN_BATCH_INCOMPLETE)
        .split("{detail}")
        .join(detail),
    );
  }
  if (parts.length === 0) {
    return undefined;
  }
  return parts.join(" ");
}

interface ForceCheckinBatchFailure {
  name: string;
  status?: number;
  message: string;
}

function describeForceCheckinBatch(result: {
  skippedFolders: string[];
  failures: ForceCheckinBatchFailure[];
}): string | undefined {
  const parts: string[] = [];
  if (result.skippedFolders.length > 0) {
    parts.push(
      message(EXPLORER_MSG.FORCE_CHECKIN_SKIPPED_FOLDERS)
        .split("{names}")
        .join(result.skippedFolders.join(", ")),
    );
  }
  if (result.failures.length > 0) {
    const detail = result.failures
      .map((failure) =>
        failure.status != null
          ? `${failure.name} (HTTP ${failure.status})`
          : `${failure.name} (${failure.message})`,
      )
      .join("; ");
    parts.push(
      message(EXPLORER_MSG.FORCE_CHECKIN_BATCH_INCOMPLETE)
        .split("{detail}")
        .join(detail),
    );
  }
  if (parts.length === 0) {
    return undefined;
  }
  return parts.join(" ");
}

/**
 * The one confirm gate for dispatch (#8765, parent #4530).
 *
 * <p>Only an explicit host handler ({@code ctx.confirm}) may confirm a
 * destructive or batch action; there is no native browser-dialog fallback.
 * When no handler is wired the gate fails closed (false = cancel), so a
 * caller that forgets {@code confirm} can never silently run the action
 * or pop a blocking native dialog. Live hosts supply the in-app
 * {@code ExplorerConfirmDialog} promise ({@code ContentExplorerShell},
 * {@code AssemblyHost}).</p>
 */
async function dispatchConfirm(
  ctx: ActionDispatchContext,
  body: string,
): Promise<boolean> {
  if (!ctx.confirm) {
    return false;
  }
  return ctx.confirm(body);
}

/**
 * Admin force check-in of every selected item. One confirm.
 * Folders are skipped. HTTP failures are named; the rest still run.
 */
async function forceCheckinMultiSelection(
  ctx: ActionDispatchContext,
  items: readonly PSPathItem[],
): Promise<ActionDispatchResult> {
  const plan = partitionStageSelection(items);
  if (plan.eligible.length === 0) {
    const noted = describeForceCheckinBatch({
      skippedFolders: plan.skippedFolders,
      failures: [],
    });
    return {
      kind: "rest",
      messageKey: EXPLORER_MSG.FORCE_CHECKIN_NOTHING_ELIGIBLE,
      messageText:
        noted ?? message(EXPLORER_MSG.FORCE_CHECKIN_NOTHING_ELIGIBLE),
    };
  }
  const confirmBody = message(EXPLORER_MSG.CONFIRM_FORCE_CHECKIN_MULTI)
    .split("{count}")
    .join(String(plan.eligible.length));
  const ok = await dispatchConfirm(ctx, confirmBody);
  if (!ok) {
    return { kind: "rest" };
  }
  const forcedIds: string[] = [];
  const failures: ForceCheckinBatchFailure[] = [];
  for (const row of plan.eligible) {
    const id = (row.id ?? "").trim();
    try {
      await forceCheckInItem(id);
      forcedIds.push(id);
    } catch (err: unknown) {
      const status = isApiError(err) ? err.status : undefined;
      const text =
        err instanceof Error
          ? err.message
          : status != null
            ? `HTTP ${status}`
            : "force check-in failed";
      failures.push({
        name: checkoutItemLabel(row),
        status,
        message: text || "force check-in failed",
      });
    }
  }
  const messageText = describeForceCheckinBatch({
    skippedFolders: plan.skippedFolders,
    failures,
  });
  const incomplete = failures.length > 0;
  return {
    kind: "rest",
    refresh: forcedIds.length > 0,
    messageText,
    messageKey: incomplete
      ? EXPLORER_MSG.FORCE_CHECKIN_BATCH_INCOMPLETE
      : messageText
        ? EXPLORER_MSG.FORCE_CHECKIN_SKIPPED_FOLDERS
        : undefined,
  };
}

/**
 * Check in every selected item. Folders are skipped. A 403 or 409
 * on one item is named and the rest of the selection still runs.
 */
async function checkinMultiSelection(
  ctx: ActionDispatchContext,
  items: readonly PSPathItem[],
): Promise<ActionDispatchResult> {
  const plan = partitionStageSelection(items);
  if (plan.eligible.length === 0) {
    const noted = describeCheckinBatch({
      skippedFolders: plan.skippedFolders,
      failures: [],
    });
    return {
      kind: "rest",
      messageKey: EXPLORER_MSG.CHECKIN_NOTHING_ELIGIBLE,
      messageText: noted ?? message(EXPLORER_MSG.CHECKIN_NOTHING_ELIGIBLE),
    };
  }
  const confirmBody = message(EXPLORER_MSG.CONFIRM_CHECKIN_MULTI)
    .split("{count}")
    .join(String(plan.eligible.length));
  const ok = await dispatchConfirm(ctx, confirmBody);
  if (!ok) {
    return { kind: "rest" };
  }
  const checkedInIds: string[] = [];
  const failures: CheckinBatchFailure[] = [];
  for (const row of plan.eligible) {
    const id = (row.id ?? "").trim();
    try {
      await checkInItem(id);
      checkedInIds.push(id);
    } catch (err: unknown) {
      const status = isApiError(err) ? err.status : undefined;
      const text =
        err instanceof Error
          ? err.message
          : status != null
            ? `HTTP ${status}`
            : "check-in failed";
      failures.push({
        name: checkoutItemLabel(row),
        status,
        message: text || "check-in failed",
      });
    }
  }
  const messageText = describeCheckinBatch({
    skippedFolders: plan.skippedFolders,
    failures,
  });
  const incomplete = failures.length > 0;
  return {
    kind: "rest",
    refresh: checkedInIds.length > 0,
    messageText,
    messageKey: incomplete
      ? EXPLORER_MSG.CHECKIN_BATCH_INCOMPLETE
      : messageText
        ? EXPLORER_MSG.CHECKIN_SKIPPED_FOLDERS
        : undefined,
  };
}

/**
 * Check out every selected item. Folders are skipped. A 403 or 409
 * on one item is named and the rest of the selection still runs.
 */
async function checkoutMultiSelection(
  ctx: ActionDispatchContext,
  items: readonly PSPathItem[],
): Promise<ActionDispatchResult> {
  const plan = partitionStageSelection(items);
  if (plan.eligible.length === 0) {
    const noted = describeCheckoutBatch({
      skippedFolders: plan.skippedFolders,
      failures: [],
    });
    return {
      kind: "rest",
      messageKey: EXPLORER_MSG.CHECKOUT_NOTHING_ELIGIBLE,
      messageText: noted ?? message(EXPLORER_MSG.CHECKOUT_NOTHING_ELIGIBLE),
    };
  }
  const confirmBody = message(EXPLORER_MSG.CONFIRM_CHECKOUT_MULTI)
    .split("{count}")
    .join(String(plan.eligible.length));
  const ok = await dispatchConfirm(ctx, confirmBody);
  if (!ok) {
    return { kind: "rest" };
  }
  const checkedOutIds: string[] = [];
  const failures: CheckoutBatchFailure[] = [];
  for (const row of plan.eligible) {
    const id = (row.id ?? "").trim();
    try {
      await checkOutItem(id);
      checkedOutIds.push(id);
    } catch (err: unknown) {
      const status = isApiError(err) ? err.status : undefined;
      const text =
        err instanceof Error
          ? err.message
          : status != null
            ? `HTTP ${status}`
            : "checkout failed";
      failures.push({
        name: checkoutItemLabel(row),
        status,
        message: text || "checkout failed",
      });
    }
  }
  const messageText = describeCheckoutBatch({
    skippedFolders: plan.skippedFolders,
    failures,
  });
  const incomplete = failures.length > 0;
  return {
    kind: "rest",
    refresh: checkedOutIds.length > 0,
    messageText,
    messageKey: incomplete
      ? EXPLORER_MSG.CHECKOUT_BATCH_INCOMPLETE
      : messageText
        ? EXPLORER_MSG.CHECKOUT_SKIPPED_FOLDERS
        : undefined,
  };
}

async function publishFolderSelection(
  ctx: ActionDispatchContext,
  folder: PSPathItem,
): Promise<ActionDispatchResult> {
  const path = (folder.path ?? "").trim();
  if (!path) {
    return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_FOLDER };
  }
  const ok = await dispatchConfirm(ctx,
    EXPLORER_MSG.CONFIRM_PUBLISH_FOLDER,
  );
  if (!ok) {
    return { kind: "rest" };
  }
  // Per-child checkout-lock preflight (#9876, parent #4530): locked
  // children are named and skipped inside publishSelectedFolder while
  // the rest of the folder still publishes.
  const result = await publishSelectedFolder(folder, {
    lookupLock: ctx.lookupTakedownLock ?? lookupCheckoutOwner,
  });
  const nothing =
    result.publishedIds.length === 0 &&
    result.failures.length === 0 &&
    result.skippedFolders.length === 0;
  if (nothing) {
    return {
      kind: "rest",
      messageKey: EXPLORER_MSG.PUBLISH_FOLDER_EMPTY,
      messageText: message(EXPLORER_MSG.PUBLISH_FOLDER_EMPTY),
    };
  }
  const messageText = describePublishBatch(result);
  const incomplete = result.failures.length > 0;
  return {
    kind: "rest",
    refresh: result.publishedIds.length > 0,
    messageText,
    messageKey: incomplete
      ? EXPLORER_MSG.PUBLISH_BATCH_INCOMPLETE
      : messageText
        ? EXPLORER_MSG.PUBLISH_SKIPPED_FOLDERS
        : undefined,
  };
}

async function stageFolderSelection(
  ctx: ActionDispatchContext,
  folder: PSPathItem,
): Promise<ActionDispatchResult> {
  const path = (folder.path ?? "").trim();
  if (!path) {
    return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_FOLDER };
  }
  // Same dialog/report chrome as multi-select (#6530): the dialog lists the
  // direct children and reports each row outcome. An empty folder keeps the
  // legacy empty message instead of opening an empty dialog.
  if (ctx.confirmBulkStage) {
    const children = await listStageFolderChildren(folder);
    if (children.length === 0) {
      return {
        kind: "rest",
        messageKey: EXPLORER_MSG.STAGE_FOLDER_EMPTY,
        messageText: message(EXPLORER_MSG.STAGE_FOLDER_EMPTY),
      };
    }
    const outcome = await ctx.confirmBulkStage({ mode: "stage", items: children });
    if (outcome == null || !outcome.ran) {
      return { kind: "rest" };
    }
    return { kind: "rest", refresh: outcome.refresh };
  }
  const ok = await dispatchConfirm(ctx,
    EXPLORER_MSG.CONFIRM_STAGE_FOLDER,
  );
  if (!ok) {
    return { kind: "rest" };
  }
  const result = await stageSelectedFolder(folder);
  const nothing =
    result.stagedIds.length === 0 &&
    result.failures.length === 0 &&
    result.skippedFolders.length === 0;
  if (nothing) {
    return {
      kind: "rest",
      messageKey: EXPLORER_MSG.STAGE_FOLDER_EMPTY,
      messageText: message(EXPLORER_MSG.STAGE_FOLDER_EMPTY),
    };
  }
  const messageText = describeStageBatch(result);
  const incomplete = result.failures.length > 0;
  return {
    kind: "rest",
    refresh: result.stagedIds.length > 0,
    messageText,
    messageKey: incomplete
      ? EXPLORER_MSG.STAGE_BATCH_INCOMPLETE
      : messageText
        ? EXPLORER_MSG.STAGE_SKIPPED_FOLDERS
        : undefined,
  };
}

async function removeFromStagingFolderSelection(
  ctx: ActionDispatchContext,
  folder: PSPathItem,
): Promise<ActionDispatchResult> {
  const path = (folder.path ?? "").trim();
  if (!path) {
    return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_FOLDER };
  }
  // Same dialog/report chrome as multi-select (#6530): the dialog lists the
  // direct children and reports each row outcome. An empty folder keeps the
  // legacy empty message instead of opening an empty dialog.
  if (ctx.confirmBulkStage) {
    const children = await listStageFolderChildren(folder);
    if (children.length === 0) {
      return {
        kind: "rest",
        messageKey: EXPLORER_MSG.UNSTAGE_FOLDER_EMPTY,
        messageText: message(EXPLORER_MSG.UNSTAGE_FOLDER_EMPTY),
      };
    }
    const outcome = await ctx.confirmBulkStage({
      mode: "unstage",
      items: children,
    });
    if (outcome == null || !outcome.ran) {
      return { kind: "rest" };
    }
    return { kind: "rest", refresh: outcome.refresh };
  }
  const ok = await dispatchConfirm(ctx,
    EXPLORER_MSG.CONFIRM_UNSTAGE_FOLDER,
  );
  if (!ok) {
    return { kind: "rest" };
  }
  const result = await removeFromStagingSelectedFolder(folder);
  const nothing =
    result.removedIds.length === 0 &&
    result.failures.length === 0 &&
    result.skippedFolders.length === 0;
  if (nothing) {
    return {
      kind: "rest",
      messageKey: EXPLORER_MSG.UNSTAGE_FOLDER_EMPTY,
      messageText: message(EXPLORER_MSG.UNSTAGE_FOLDER_EMPTY),
    };
  }
  const messageText = describeRemoveFromStagingBatch(result);
  const incomplete = result.failures.length > 0;
  return {
    kind: "rest",
    refresh: result.removedIds.length > 0,
    messageText,
    messageKey: incomplete
      ? EXPLORER_MSG.UNSTAGE_BATCH_INCOMPLETE
      : messageText
        ? EXPLORER_MSG.UNSTAGE_SKIPPED_FOLDERS
        : undefined,
  };
}

async function publishMultiSelection(
  ctx: ActionDispatchContext,
  items: readonly PSPathItem[],
): Promise<ActionDispatchResult> {
  if (ctx.confirmBulkPublish) {
    const outcome = await ctx.confirmBulkPublish({ items });
    if (outcome == null || !outcome.ran) {
      return { kind: "rest" };
    }
    return { kind: "rest", refresh: outcome.refresh };
  }
  const plan = partitionStageSelection(items);
  if (plan.eligible.length === 0) {
    const noted = describePublishBatch({
      publishedIds: [],
      skippedFolders: plan.skippedFolders,
      failures: [],
    });
    return {
      kind: "rest",
      messageKey: EXPLORER_MSG.PUBLISH_NOTHING_ELIGIBLE,
      messageText: noted ?? message(EXPLORER_MSG.PUBLISH_NOTHING_ELIGIBLE),
    };
  }
  const confirmBody = message(EXPLORER_MSG.CONFIRM_PUBLISH_NOW_MULTI)
    .split("{count}")
    .join(String(plan.eligible.length));
  const ok = await dispatchConfirm(ctx, confirmBody);
  if (!ok) {
    return { kind: "rest" };
  }
  const result = await runPublishBatch(
    items,
    ctx.onPublish,
    ctx.lookupTakedownLock ?? lookupCheckoutOwner,
  );
  const messageText = describePublishBatch(result);
  const anyPublished = result.publishedIds.length > 0;
  const incomplete = result.failures.length > 0;
  return {
    kind: "rest",
    refresh: anyPublished,
    messageText,
    messageKey: incomplete
      ? EXPLORER_MSG.PUBLISH_BATCH_INCOMPLETE
      : messageText
        ? EXPLORER_MSG.PUBLISH_SKIPPED_FOLDERS
        : undefined,
  };
}

async function runPublishBatch(
  items: readonly PSPathItem[],
  onPublish: ActionDispatchContext["onPublish"],
  lookupLock: PublishLockLookup = lookupCheckoutOwner,
): Promise<PublishBatchResult> {
  if (!onPublish) {
    return publishSelectedItems(items, { lookupLock });
  }
  const plan = partitionStageSelection(items);
  const publishedIds: string[] = [];
  const failures: PublishBatchResult["failures"] = [];
  for (const item of plan.eligible) {
    // Locked-row preflight (#9850, parent #4530): a row checked out to
    // another user is named and skipped without stopping the batch, and
    // no publish fires for it — same fail-open semantics as the bulk
    // Take Down guard (#7903).
    const locked = await publishBulkLockFailure(item, lookupLock);
    if (locked) {
      failures.push(locked);
      continue;
    }
    try {
      await onPublish(item);
      publishedIds.push((item.id ?? "").trim());
    } catch (err: unknown) {
      const status = isApiError(err) ? err.status : undefined;
      const text =
        err instanceof Error
          ? err.message
          : status != null
            ? `HTTP ${status}`
            : message(EXPLORER_MSG.BATCH_PUBLISH_FAILED);
      failures.push({
        id: (item.id ?? "").trim(),
        name: (item.name ?? item.id ?? "item").trim() || "item",
        status,
        message: text || message(EXPLORER_MSG.BATCH_PUBLISH_FAILED),
      });
    }
  }
  return {
    publishedIds,
    skippedFolders: plan.skippedFolders,
    failures,
  };
}

async function takedownMultiSelection(
  ctx: ActionDispatchContext,
  items: readonly PSPathItem[],
): Promise<ActionDispatchResult> {
  if (ctx.confirmBulkTakedown) {
    const outcome = await ctx.confirmBulkTakedown({ items });
    if (outcome == null || !outcome.ran) {
      return { kind: "rest" };
    }
    return { kind: "rest", refresh: outcome.refresh };
  }
  const plan = partitionStageSelection(items);
  if (plan.eligible.length === 0) {
    const noted = describeTakedownBatch({
      takenDownIds: [],
      skippedFolders: plan.skippedFolders,
      failures: [],
    });
    return {
      kind: "rest",
      messageKey: EXPLORER_MSG.TAKEDOWN_NOTHING_ELIGIBLE,
      messageText: noted ?? message(EXPLORER_MSG.TAKEDOWN_NOTHING_ELIGIBLE),
    };
  }
  const confirmBody = message(EXPLORER_MSG.CONFIRM_TAKEDOWN_MULTI)
    .split("{count}")
    .join(String(plan.eligible.length));
  if (ctx.confirmTakedown) {
    const confirmed = await ctx.confirmTakedown({
      items: plan.eligible,
      linkedPaths: [],
      skippedFolders: plan.skippedFolders,
    });
    if (!confirmed) {
      return { kind: "rest" };
    }
  } else {
    const ok = await dispatchConfirm(ctx, confirmBody);
    if (!ok) {
      return { kind: "rest" };
    }
  }
  const result = await runTakedownBatch(
    items,
    ctx.onTakedown,
    ctx.lookupTakedownLock ?? lookupCheckoutOwner,
  );
  const messageText = describeTakedownBatch(result);
  const anyTakenDown = result.takenDownIds.length > 0;
  const incomplete = result.failures.length > 0;
  return {
    kind: "rest",
    refresh: anyTakenDown,
    messageText,
    messageKey: incomplete
      ? EXPLORER_MSG.TAKEDOWN_BATCH_INCOMPLETE
      : messageText
        ? EXPLORER_MSG.TAKEDOWN_SKIPPED_FOLDERS
        : undefined,
  };
}

async function runTakedownBatch(
  items: readonly PSPathItem[],
  onTakedown: ActionDispatchContext["onTakedown"],
  lookupLock: TakedownLockLookup = lookupCheckoutOwner,
): Promise<TakedownBatchResult> {
  if (!onTakedown) {
    return takedownSelectedItems(items, { lookupLock });
  }
  const plan = partitionStageSelection(items);
  const takenDownIds: string[] = [];
  const failures: TakedownBatchResult["failures"] = [];
  for (const item of plan.eligible) {
    // Locked-row preflight (#7903, parent #4530): a row checked out to
    // another user is named and skipped without stopping the batch, and
    // no takedown fires for it — same fail-open semantics as the
    // single-item guard (#7879).
    const locked = await takedownBulkLockFailure(item, lookupLock);
    if (locked) {
      failures.push(locked);
      continue;
    }
    try {
      await onTakedown(item);
      takenDownIds.push((item.id ?? "").trim());
    } catch (err: unknown) {
      const status = isApiError(err) ? err.status : undefined;
      const text =
        err instanceof Error
          ? err.message
          : status != null
            ? `HTTP ${status}`
            : message(EXPLORER_MSG.BATCH_TAKEDOWN_FAILED);
      failures.push({
        id: (item.id ?? "").trim(),
        name: (item.name ?? item.id ?? "item").trim() || "item",
        status,
        message: text || message(EXPLORER_MSG.BATCH_TAKEDOWN_FAILED),
      });
    }
  }
  return {
    takenDownIds,
    skippedFolders: plan.skippedFolders,
    failures,
  };
}

async function stageMultiSelection(
  ctx: ActionDispatchContext,
  items: readonly PSPathItem[],
): Promise<ActionDispatchResult> {
  if (ctx.confirmBulkStage) {
    const outcome = await ctx.confirmBulkStage({ mode: "stage", items });
    if (outcome == null || !outcome.ran) {
      return { kind: "rest" };
    }
    return { kind: "rest", refresh: outcome.refresh };
  }
  const plan = partitionStageSelection(items);
  if (plan.eligible.length === 0) {
    const noted = describeStageBatch({
      stagedIds: [],
      skippedFolders: plan.skippedFolders,
      failures: [],
    });
    return {
      kind: "rest",
      messageKey: EXPLORER_MSG.STAGE_NOTHING_ELIGIBLE,
      messageText: noted ?? message(EXPLORER_MSG.STAGE_NOTHING_ELIGIBLE),
    };
  }
  const confirmBody = message(EXPLORER_MSG.CONFIRM_STAGE_MULTI)
    .split("{count}")
    .join(String(plan.eligible.length));
  const ok = await dispatchConfirm(ctx, confirmBody);
  if (!ok) {
    return { kind: "rest" };
  }
  const result = await runStageBatch(
    items,
    ctx.onStage,
    ctx.lookupTakedownLock ?? lookupCheckoutOwner,
  );
  const messageText = describeStageBatch(result);
  const anyStaged = result.stagedIds.length > 0;
  const incomplete = result.failures.length > 0;
  return {
    kind: "rest",
    refresh: anyStaged,
    messageText,
    messageKey: incomplete
      ? EXPLORER_MSG.STAGE_BATCH_INCOMPLETE
      : messageText
        ? EXPLORER_MSG.STAGE_SKIPPED_FOLDERS
        : undefined,
  };
}

async function runStageBatch(
  items: readonly PSPathItem[],
  onStage: ActionDispatchContext["onStage"],
  lookupLock: StageLockLookup = lookupCheckoutOwner,
): Promise<StageBatchResult> {
  if (!onStage) {
    return stageSelectedItems(items, { lookupLock });
  }
  const plan = partitionStageSelection(items);
  const stagedIds: string[] = [];
  const failures: StageBatchResult["failures"] = [];
  for (const item of plan.eligible) {
    // Locked-row preflight (#7907, parent #4530): a row checked out to
    // another user is named and skipped without stopping the batch, and
    // no stage fires for it — same fail-open semantics as the bulk
    // Take Down guard (#7903).
    const locked = await stageBulkLockFailure(item, lookupLock);
    if (locked) {
      failures.push(locked);
      continue;
    }
    try {
      await onStage(item);
      stagedIds.push((item.id ?? "").trim());
    } catch (err: unknown) {
      const status = isApiError(err) ? err.status : undefined;
      const text =
        err instanceof Error
          ? err.message
          : status != null
            ? `HTTP ${status}`
            : message(EXPLORER_MSG.BULK_STAGE_FAILED);
      failures.push({
        id: (item.id ?? "").trim(),
        name: (item.name ?? item.id ?? "item").trim() || "item",
        status,
        message: text || message(EXPLORER_MSG.BULK_STAGE_FAILED),
      });
    }
  }
  return {
    stagedIds,
    skippedFolders: plan.skippedFolders,
    failures,
  };
}

async function removeFromStagingMultiSelection(
  ctx: ActionDispatchContext,
  items: readonly PSPathItem[],
): Promise<ActionDispatchResult> {
  if (ctx.confirmBulkStage) {
    const outcome = await ctx.confirmBulkStage({ mode: "unstage", items });
    if (outcome == null || !outcome.ran) {
      return { kind: "rest" };
    }
    return { kind: "rest", refresh: outcome.refresh };
  }
  const plan = partitionStageSelection(items);
  if (plan.eligible.length === 0) {
    const noted = describeRemoveFromStagingBatch({
      removedIds: [],
      skippedFolders: plan.skippedFolders,
      failures: [],
    });
    return {
      kind: "rest",
      messageKey: EXPLORER_MSG.UNSTAGE_NOTHING_ELIGIBLE,
      messageText:
        noted ?? message(EXPLORER_MSG.UNSTAGE_NOTHING_ELIGIBLE),
    };
  }
  const confirmBody = message(EXPLORER_MSG.CONFIRM_REMOVE_FROM_STAGING_MULTI)
    .split("{count}")
    .join(String(plan.eligible.length));
  const ok = await dispatchConfirm(ctx, confirmBody);
  if (!ok) {
    return { kind: "rest" };
  }
  const result = await runRemoveFromStagingBatch(
    items,
    ctx.onRemoveFromStaging,
    ctx.lookupTakedownLock ?? lookupCheckoutOwner,
  );
  const messageText = describeRemoveFromStagingBatch(result);
  const anyRemoved = result.removedIds.length > 0;
  const incomplete = result.failures.length > 0;
  return {
    kind: "rest",
    refresh: anyRemoved,
    messageText,
    messageKey: incomplete
      ? EXPLORER_MSG.UNSTAGE_BATCH_INCOMPLETE
      : messageText
        ? EXPLORER_MSG.UNSTAGE_SKIPPED_FOLDERS
        : undefined,
  };
}

async function runRemoveFromStagingBatch(
  items: readonly PSPathItem[],
  onRemove: ActionDispatchContext["onRemoveFromStaging"],
  lookupLock: StageLockLookup = lookupCheckoutOwner,
): Promise<RemoveFromStagingBatchResult> {
  if (!onRemove) {
    return removeFromStagingSelectedItems(items, { lookupLock });
  }
  const plan = partitionStageSelection(items);
  const removedIds: string[] = [];
  const failures: RemoveFromStagingBatchResult["failures"] = [];
  for (const item of plan.eligible) {
    // Locked-row preflight (#7907, parent #4530): same shape as the bulk
    // Stage leg above and the bulk Take Down guard (#7903).
    const locked = await unstageBulkLockFailure(item, lookupLock);
    if (locked) {
      failures.push(locked);
      continue;
    }
    try {
      await onRemove(item);
      removedIds.push((item.id ?? "").trim());
    } catch (err: unknown) {
      const status = isApiError(err) ? err.status : undefined;
      const text =
        err instanceof Error
          ? err.message
          : status != null
            ? `HTTP ${status}`
            : message(EXPLORER_MSG.BULK_UNSTAGE_FAILED);
      failures.push({
        id: (item.id ?? "").trim(),
        name: (item.name ?? item.id ?? "item").trim() || "item",
        status,
        message: text || message(EXPLORER_MSG.BULK_UNSTAGE_FAILED),
      });
    }
  }
  return {
    removedIds,
    skippedFolders: plan.skippedFolders,
    failures,
  };
}

async function applyScheduleDates(
  targets: readonly PSPathItem[],
  dates: ItemScheduleDates,
  onSchedule?: (item: PSPathItem, dates: ItemScheduleDates) => Promise<void>,
  lookupLock: ScheduleLockLookup = lookupCheckoutOwner,
): Promise<ScheduleBatchResult> {
  if (!onSchedule) {
    return scheduleSelectedItems(targets, dates, { lookupLock });
  }
  const failures: ScheduleItemFailure[] = [];
  let saved = 0;
  for (const item of targets) {
    // Locked-row preflight (#7909, parent #4530): a row checked out to
    // another user is skipped before the injected save fires, mirroring
    // the bulk Take Down / Stage fallbacks; lookup fails open and an own
    // (case-only) checkout proceeds.
    const locked = await scheduleBulkLockFailure(item, lookupLock);
    if (locked) {
      failures.push(locked);
      continue;
    }
    const id = (item.id ?? "").trim();
    try {
      await onSchedule(item, { ...dates, itemId: id });
      saved += 1;
    } catch (err: unknown) {
      const text = err instanceof Error && !isApiError(err) ? err.message.trim() : "";
      failures.push({
        id,
        name: (item.name ?? "").trim() || id,
        message: text || scheduleFailureMessage(err),
        ...(isApiError(err) ? { status: err.status } : {}),
      });
    }
  }
  return { saved, skipped: 0, failures };
}

function fillWorkflow(key: string, token: string, value: string): string {
  return message(key).split(token).join(value);
}

interface WorkflowBatchFailure {
  name: string;
  status?: number;
  message: string;
}

/**
 * Partition a multi-select into eligible vs skipped workflow targets
 * (008 US4, T028). Pure. Single source lives in
 * {@code bulkWorkflowTransition}; re-exported here so existing dispatch
 * callers and tests keep their import path.
 */
export { partitionWorkflowSelection };

function describeWorkflowBatch(result: {
  skippedFolders: string[];
  skippedOther: string[];
  failures: WorkflowBatchFailure[];
}): string | undefined {
  const parts: string[] = [];
  if (result.skippedFolders.length > 0) {
    parts.push(
      fillWorkflow(
        EXPLORER_MSG.WORKFLOW_SKIPPED_FOLDERS,
        "{names}",
        result.skippedFolders.join(", "),
      ),
    );
  }
  if (result.skippedOther.length > 0) {
    parts.push(
      fillWorkflow(
        EXPLORER_MSG.WORKFLOW_SKIPPED_OTHER,
        "{names}",
        result.skippedOther.join(", "),
      ),
    );
  }
  if (result.failures.length > 0) {
    const detail = result.failures
      .map((failure) =>
        failure.status != null
          ? `${failure.name} (HTTP ${failure.status})`
          : `${failure.name} (${failure.message})`,
      )
      .join("; ");
    parts.push(
      fillWorkflow(EXPLORER_MSG.WORKFLOW_BATCH_INCOMPLETE, "{detail}", detail),
    );
  }
  if (parts.length === 0) return undefined;
  return parts.join(" ");
}

/**
 * Comment for one page or asset. Null cancels. A missing host prompt does
 * not check in (a folder never reaches this) — dispatch never falls back
 * to a native browser prompt (#8765, parent #4530). The shell supplies the
 * in-app {@code CheckinCommentDialog}.
 */
async function promptSingleCheckinComment(
  ctx: ActionDispatchContext,
): Promise<string | null> {
  if (!ctx.promptCheckinComment) {
    return null;
  }
  const entered = await ctx.promptCheckinComment();
  return entered == null ? null : String(entered);
}

/**
 * Comment-required workflow gate (#8765, parent #4530). Only an explicit
 * host handler may collect the comment — sync or via the shell's in-app
 * prompt dialog — and a missing handler or blank entry cancels, so the
 * transition never runs on an unintended or native-prompt comment.
 */
async function promptWorkflowComment(
  ctx: ActionDispatchContext,
  trigger: string,
): Promise<string | null> {
  if (!ctx.promptWorkflowComment) {
    return null;
  }
  const entered = await ctx.promptWorkflowComment(trigger);
  if (entered == null || String(entered).trim().length === 0) {
    return null;
  }
  return String(entered).trim();
}

/**
 * Dialog-first bulk workflow branch (#7526). Null means no dialog hook is
 * wired and the caller keeps the legacy confirm/prompt/banner flow.
 */
async function runBulkWorkflowDialog(
  ctx: ActionDispatchContext,
  items: readonly PSPathItem[],
  trigger: string,
  commentRequired: boolean,
): Promise<ActionDispatchResult | null> {
  if (!ctx.confirmBulkWorkflowTransition) {
    return null;
  }
  const outcome = await ctx.confirmBulkWorkflowTransition({
    trigger,
    items,
    commentRequired,
  });
  if (!outcome) {
    return { kind: "workflow" };
  }
  return { kind: "workflow", refresh: outcome.refresh };
}

/** Nothing-eligible banner for a multi-select with no workflow targets. */
function nothingEligibleWorkflowResult(plan: {
  skippedFolders: string[];
  skippedOther: string[];
}): ActionDispatchResult {
  const noted = describeWorkflowBatch({
    skippedFolders: plan.skippedFolders,
    skippedOther: plan.skippedOther,
    failures: [],
  });
  return {
    kind: "workflow",
    messageKey: EXPLORER_MSG.WORKFLOW_NOTHING_ELIGIBLE,
    messageText: noted ?? message(EXPLORER_MSG.WORKFLOW_NOTHING_ELIGIBLE),
  };
}

/** Legacy single-confirm gate for the eligible rows. False cancels. */
async function confirmMultiWorkflowTransition(
  ctx: ActionDispatchContext,
  eligibleCount: number,
  trigger: string,
): Promise<boolean> {
  const confirmBody = fillWorkflow(
    fillWorkflow(
      EXPLORER_MSG.CONFIRM_WORKFLOW_MULTI,
      "{count}",
      String(eligibleCount),
    ),
    "{trigger}",
    trigger,
  );
  return await dispatchConfirm(ctx, confirmBody);
}

/**
 * Legacy comment gate. Cancelled is true only when a required comment was
 * not supplied; otherwise comment carries the (possibly undefined) value.
 */
async function resolveMultiWorkflowComment(
  ctx: ActionDispatchContext,
  trigger: string,
  commentRequired: boolean,
): Promise<{ cancelled: boolean; comment?: string }> {
  if (!commentRequired) {
    return { cancelled: false };
  }
  const entered = await promptWorkflowComment(ctx, trigger);
  if (entered == null) {
    return { cancelled: true };
  }
  return { cancelled: false, comment: entered };
}

/** Final banner + refresh flag for a legacy multi-select run. */
function buildMultiWorkflowResult(
  plan: { skippedFolders: string[]; skippedOther: string[] },
  batch: BulkWorkflowReportInput,
): ActionDispatchResult {
  const messageText = describeWorkflowBatch({
    skippedFolders: plan.skippedFolders,
    skippedOther: plan.skippedOther,
    failures: batch.failures,
  });
  const incomplete = batch.failures.length > 0;
  return {
    kind: "workflow",
    refresh: batch.okIds.length > 0,
    messageText,
    messageKey: incomplete
      ? EXPLORER_MSG.WORKFLOW_BATCH_INCOMPLETE
      : messageText
        ? EXPLORER_MSG.WORKFLOW_SKIPPED_FOLDERS
        : undefined,
  };
}

async function transitionMultiSelection(
  ctx: ActionDispatchContext,
  items: readonly PSPathItem[],
  trigger: string,
  commentRequired: boolean,
): Promise<ActionDispatchResult> {
  // Dialog-first (#7526): one trigger + one comment with per-item
  // reporting. Cancel (null) runs nothing and claims nothing.
  const dialogResult = await runBulkWorkflowDialog(
    ctx,
    items,
    trigger,
    commentRequired,
  );
  if (dialogResult) {
    return dialogResult;
  }
  const plan = partitionWorkflowSelection(items);
  if (plan.eligible.length === 0) {
    return nothingEligibleWorkflowResult(plan);
  }
  if (!(await confirmMultiWorkflowTransition(ctx, plan.eligible.length, trigger))) {
    return { kind: "workflow" };
  }
  const commentGate = await resolveMultiWorkflowComment(ctx, trigger, commentRequired);
  if (commentGate.cancelled) {
    return {
      kind: "workflow",
      messageKey: EXPLORER_MSG.WORKFLOW_COMMENT_REQUIRED,
    };
  }
  const batch = await runBulkWorkflowBatch(
    plan.eligible,
    trigger,
    ctx.runWorkflow ?? (async () => {}),
    commentGate.comment,
  );
  return buildMultiWorkflowResult(plan, batch);
}

function defaultOpenWindow(
  url: string,
  target?: string,
  features?: string,
): Window | null {
  if (typeof window === "undefined") {
    return null;
  }
  return window.open(url, target ?? "_blank", features ?? "noopener,noreferrer");
}


/** Shared snapshot for the dispatchAction branch table. */
interface DispatchSeen {
  kind: ActionKind;
  item: PSPathItem | null | undefined;
  name: string;
}

type DispatchBranch = (
  action: MenuAction,
  ctx: ActionDispatchContext,
  seen: DispatchSeen,
) => ActionDispatchResult | undefined | Promise<ActionDispatchResult | undefined>;

/** Maps an HTTP failure to the branch message key; undefined means rethrow. */
function matchApiStatus(
  err: unknown,
  keysByStatus: Partial<Record<400 | 403 | 404 | 409, string>>,
): string | undefined {
  if (!isApiError(err)) {
    return undefined;
  }
  return keysByStatus[err.status as 400 | 403 | 404 | 409];
}

/** Workflow single-transition HTTP mapping (400 rejected, 403 forbidden, 409 conflict). */
function workflowErrorKey(err: unknown): string | undefined {
  return matchApiStatus(err, {
    400: EXPLORER_MSG.WORKFLOW_TRANSITION_REJECTED,
    403: EXPLORER_MSG.WORKFLOW_TRANSITION_FORBIDDEN,
    409: EXPLORER_MSG.WORKFLOW_TRANSITION_CONFLICT,
  });
}

/** Recycled-row HTTP mapping (403 permission, 404 gone, 409 conflict). */
function recycledFailureKey(
  status: number,
  notFoundKey: string,
  conflictKey: string,
): string {
  if (status === 404) {
    return notFoundKey;
  }
  if (status === 409) {
    return conflictKey;
  }
  return EXPLORER_MSG.PERMISSION_DENIED;
}

/**
 * Recycled-row HTTP failure result (403 permission, 404 gone, 409
 * conflict). Returns undefined when the error is not a named row failure
 * so the caller keeps the previous generic error path.
 */
function recycledRowFailure(
  err: unknown,
  statuses: readonly number[],
  label: string,
  notFoundKey: string,
  conflictKey: string,
): ActionDispatchResult | undefined {
  if (!isApiError(err)) {
    return undefined;
  }
  if (!statuses.includes(err.status)) {
    return undefined;
  }
  const key = recycledFailureKey(err.status, notFoundKey, conflictKey);
  return {
    kind: "rest",
    messageKey: key,
    messageText: `${message(key)} — ${label} (HTTP ${err.status})`,
  };
}

/**
 * Names an HTTP failure for single-item publish actions that stay on the
 * row instead of the generic error path. Undefined means rethrow.
 */
function httpFailureDetail(
  err: unknown,
  statuses: readonly number[],
  label: string,
): string | undefined {
  if (!isApiError(err)) {
    return undefined;
  }
  if (!statuses.includes(err.status)) {
    return undefined;
  }
  return `${label} (HTTP ${err.status})`;
}

/** Workflow transition actions (single + multi-select). */
async function handleWorkflowAction(
  action: MenuAction,
  ctx: ActionDispatchContext,
  seen: DispatchSeen,
): Promise<ActionDispatchResult | undefined> {
  const { kind, item } = seen;
  if (kind !== "workflow") {
    return undefined;
  }
  const trigger = parseWorkflowTransitionTrigger(action.name);
  if (trigger == null) {
    return { kind, messageKey: EXPLORER_MSG.WORKFLOW_TRANSITION_FAILED };
  }
  const multi = ctx.selectedItems ?? [];
  if (multi.length >= 2) {
    return transitionMultiSelection(
      ctx,
      multi,
      trigger,
      action.commentRequired === true,
    );
  }
  return runSingleWorkflowTransition(
    ctx,
    item,
    trigger,
    action.commentRequired === true,
  );
}

async function runSingleWorkflowTransition(
  ctx: ActionDispatchContext,
  item: PSPathItem | null | undefined,
  trigger: string,
  commentRequired: boolean,
): Promise<ActionDispatchResult> {
  const kind = "workflow" as const;
  if (!item?.id) {
    return { kind, messageKey: EXPLORER_MSG.WORKFLOW_TRANSITION_FAILED };
  }
  let comment: string | undefined;
  if (commentRequired) {
    const entered = await promptWorkflowComment(ctx, trigger);
    if (entered == null) {
      return { kind, messageKey: EXPLORER_MSG.WORKFLOW_COMMENT_REQUIRED };
    }
    comment = entered;
  }
  try {
    if (ctx.runWorkflow) {
      await ctx.runWorkflow(String(item.id), trigger, comment);
    }
  } catch (err: unknown) {
    const messageKey = workflowErrorKey(err);
    if (messageKey) {
      return { kind, messageKey };
    }
    throw err;
  }
  return { kind, refresh: true };
}

/** New content-item creation host (type picker, template picker, editor open). */
async function handleNewItemAction(
  action: MenuAction,
  ctx: ActionDispatchContext,
  seen: DispatchSeen,
): Promise<ActionDispatchResult | undefined> {
  const { item } = seen;
  if (!isNewItemAction(action, ctx.parentName)) {
    return undefined;
  }
  const folder = resolveFolderPathFromSelection(
    ctx.folderPath,
    item?.path,
    item?.type,
  );
  if (!folder) {
    return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_FOLDER };
  }
  const resolved = await resolveNewItemContentType(action, ctx);
  if (resolved.cancelled) {
    return { kind: "rest" };
  }
  if (!resolved.contentType) {
    return {
      kind: "rest",
      messageKey: resolved.messageKey ?? EXPLORER_MSG.ACTION_NEEDS_TYPE,
    };
  }
  const contentType = resolved.contentType;
  const template = await resolveNewItemTemplate(ctx, folder, contentType);
  if (template.cancelled) {
    return { kind: "rest" };
  }
  if (template.messageKey) {
    return { kind: "rest", messageKey: template.messageKey };
  }
  const create = ctx.createItem ?? createEditorItem;
  const created = await create({
    contentType,
    folderPath: folder,
    templateId: template.templateId,
  });
  const contentId = parseExplorerContentId(created.itemId);
  if (contentId == null) {
    return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_EDITOR_UNAVAILABLE };
  }
  const open = ctx.openWindow ?? defaultOpenWindow;
  open(
    buildEditorHostUrl(contentId, "edit"),
    editorWindowName(contentId),
    EDITOR_WINDOW_FEATURES,
  );
  return { kind: "rest", refresh: true };
}

/** Page-template choice for a new page; cancelled stops, messageKey explains why. */
async function resolveNewItemTemplate(
  ctx: ActionDispatchContext,
  folder: string,
  contentType: string,
): Promise<{ templateId?: string; messageKey?: string; cancelled?: boolean }> {
  if (!isExplorerPageType(contentType)) {
    return {};
  }
  const load = ctx.loadPageTemplates ?? loadPageTemplates;
  const templates = await load(folder, contentType);
  if (templates.length === 0) {
    return { messageKey: EXPLORER_MSG.ACTION_NEEDS_TEMPLATE };
  }
  if (templates.length === 1) {
    return { templateId: templates[0]?.id };
  }
  if (!ctx.pickPageTemplate) {
    return { messageKey: EXPLORER_MSG.ACTION_NEEDS_TEMPLATE };
  }
  const picked = await ctx.pickPageTemplate(templates);
  if (!picked) {
    return { cancelled: true };
  }
  return { templateId: picked };
}

/** Slot actions delegate to the slot dispatcher. */
async function handleSlotAction(
  action: MenuAction,
  ctx: ActionDispatchContext,
): Promise<ActionDispatchResult | undefined> {
  if (!isSlotActionName(normalizeActionName(action.name))) {
    return undefined;
  }
  return dispatchSlotAction(action, ctx);
}

/**
 * Actions the catalog marks unavailable. Unwired Data Flow URLs are
 * retired at catalog load (#8728, see menuCatalogLoad); a stale
 * reference that still reaches dispatch gets the explicit retired
 * message instead of the generic unavailable stub.
 */
async function handleUnavailableAction(
  action: MenuAction,
  ctx: ActionDispatchContext,
  seen: DispatchSeen,
): Promise<ActionDispatchResult | undefined> {
  const { kind } = seen;
  if (kind !== "unavailable") {
    return undefined;
  }
  if (isDataFlowActionUrl(action.url)) {
    return { kind, messageKey: EXPLORER_MSG.ACTION_DATA_FLOW_RETIRED };
  }
  return { kind, messageKey: EXPLORER_MSG.ACTION_UNAVAILABLE };
}

/**
 * Shared incremental-queue target validation. Returns the failure result, or
 * undefined when the selection may proceed.
 */
function incrementalTargetError(
  item: PSPathItem | null | undefined,
  id: string,
  keys: { folder: string; empty: string; notItem: string },
): ActionDispatchResult | undefined {
  const folderName = (item?.name ?? item?.path ?? "folder").trim() || "folder";
  if (item && isFolder(item)) {
    return {
      kind: "rest",
      messageText: `${message(keys.folder)}: ${folderName}`,
    };
  }
  if (!item || id.length === 0) {
    return {
      kind: "rest",
      messageText: `${message(keys.empty)}`,
    };
  }
  if (resolvePublishKind(item) === "none") {
    return {
      kind: "rest",
      messageText: `${message(keys.notItem)}: ${folderName}`,
    };
  }
  return undefined;
}

/**
 * Approve a checked multi-selection (#7701). One confirm, folders named
 * and skipped, per-item 400/403/404/409 named, cancel approves nothing.
 */
async function approveMultiSelection(
  ctx: ActionDispatchContext,
  items: readonly PSPathItem[],
): Promise<ActionDispatchResult> {
  const eligibleCount = items.filter((row) => !isFolder(row)).length;
  if (eligibleCount === 0) {
    return {
      kind: "rest",
      messageKey: EXPLORER_MSG.APPROVE_INCREMENTAL_NOTHING_ELIGIBLE,
      messageText: message(EXPLORER_MSG.APPROVE_INCREMENTAL_NOTHING_ELIGIBLE),
    };
  }
  const confirmBody = message(EXPLORER_MSG.CONFIRM_APPROVE_INCREMENTAL_MULTI)
    .split("{count}")
    .join(String(eligibleCount));
  const ok = await dispatchConfirm(ctx, confirmBody);
  if (!ok) {
    return { kind: "rest" };
  }
  const runOne = ctx.approveIncremental
    ? (id: string) => ctx.approveIncremental!(id)
    : (id: string) => approveSelectedItemToIncrementalQueue(id);
  const result = await approveSelectedItemsToIncrementalQueue(items, runOne);
  const messageText = describeApproveBatch(result);
  const anyOk = result.okIds.length > 0;
  const incomplete = result.failures.length > 0;
  return {
    kind: "rest",
    refresh: anyOk,
    messageText,
    messageKey: incomplete
      ? EXPLORER_MSG.APPROVE_INCREMENTAL_BATCH_INCOMPLETE
      : messageText
        ? EXPLORER_MSG.APPROVE_INCREMENTAL_SKIPPED_FOLDERS
        : undefined,
    approvedItemIds: result.okIds,
  };
}

/**
 * Unapprove a checked multi-selection (#7701). One confirm, folders named
 * and skipped, per-item 400/403/404/409 named, cancel unapproves nothing.
 */
async function unapproveMultiSelection(
  ctx: ActionDispatchContext,
  items: readonly PSPathItem[],
): Promise<ActionDispatchResult> {
  const eligibleCount = items.filter((row) => !isFolder(row)).length;
  if (eligibleCount === 0) {
    return {
      kind: "rest",
      messageKey: EXPLORER_MSG.UNAPPROVE_INCREMENTAL_NOTHING_ELIGIBLE,
      messageText: message(EXPLORER_MSG.UNAPPROVE_INCREMENTAL_NOTHING_ELIGIBLE),
    };
  }
  const confirmBody = message(EXPLORER_MSG.CONFIRM_UNAPPROVE_INCREMENTAL_MULTI)
    .split("{count}")
    .join(String(eligibleCount));
  const ok = await dispatchConfirm(ctx, confirmBody);
  if (!ok) {
    return { kind: "rest" };
  }
  const runOne = ctx.unapproveIncremental
    ? (id: string) => ctx.unapproveIncremental!(id)
    : (id: string) => unapproveSelectedItemOnIncrementalQueue(id);
  const result = await unapproveSelectedItemsOnIncrementalQueue(items, runOne);
  const messageText = describeUnapproveBatch(result);
  const anyOk = result.okIds.length > 0;
  const incomplete = result.failures.length > 0;
  return {
    kind: "rest",
    refresh: anyOk,
    messageText,
    messageKey: incomplete
      ? EXPLORER_MSG.UNAPPROVE_INCREMENTAL_BATCH_INCOMPLETE
      : messageText
        ? EXPLORER_MSG.UNAPPROVE_INCREMENTAL_SKIPPED_FOLDERS
        : undefined,
    unapprovedItemIds: result.okIds,
  };
}

/** Approve the selected item(s) onto the incremental queue. */
async function handleApproveIncrementalAction(
  action: MenuAction,
  ctx: ActionDispatchContext,
  seen: DispatchSeen,
): Promise<ActionDispatchResult | undefined> {
  const { item } = seen;
  if (seen.name !== "approve_incremental") {
    return undefined;
  }
  const checked = ctx.selectedItems ?? [];
  if (checked.length >= 2) {
    return approveMultiSelection(ctx, checked);
  }
  const approveId = item?.id == null ? "" : String(item.id).trim();
  const invalid = incrementalTargetError(item, approveId, {
    folder: EXPLORER_MSG.ACTION_APPROVE_INCREMENTAL_FOLDER,
    empty: EXPLORER_MSG.ACTION_APPROVE_INCREMENTAL_EMPTY,
    notItem: EXPLORER_MSG.ACTION_APPROVE_INCREMENTAL_NOT_ITEM,
  });
  if (invalid) {
    return invalid;
  }
  const ok = await dispatchConfirm(ctx,
    EXPLORER_MSG.CONFIRM_APPROVE_INCREMENTAL,
  );
  if (!ok) {
    return { kind: "rest" };
  }
  try {
    if (ctx.approveIncremental) {
      await ctx.approveIncremental(approveId);
    } else {
      await approveSelectedItemToIncrementalQueue(approveId);
    }
  } catch (err: unknown) {
    const messageKey = matchApiStatus(err, {
      400: EXPLORER_MSG.ACTION_APPROVE_INCREMENTAL_REJECTED,
      403: EXPLORER_MSG.ACTION_APPROVE_INCREMENTAL_FORBIDDEN,
      409: EXPLORER_MSG.ACTION_APPROVE_INCREMENTAL_CONFLICT,
    });
    if (messageKey) {
      return { kind: "rest", messageKey };
    }
    throw err;
  }
  return {
    kind: "rest",
    refresh: true,
    outcome: "success",
    messageKey: EXPLORER_MSG.ACTION_APPROVE_INCREMENTAL_OK,
    approvedItemId: approveId,
  };
}

/** Clear the approved mark for the selected item(s) on the incremental queue. */
async function handleUnapproveIncrementalAction(
  action: MenuAction,
  ctx: ActionDispatchContext,
  seen: DispatchSeen,
): Promise<ActionDispatchResult | undefined> {
  const { item } = seen;
  if (seen.name !== "unapprove_incremental") {
    return undefined;
  }
  const checked = ctx.selectedItems ?? [];
  if (checked.length >= 2) {
    return unapproveMultiSelection(ctx, checked);
  }
  const unapproveId = item?.id == null ? "" : String(item.id).trim();
  const invalid = incrementalTargetError(item, unapproveId, {
    folder: EXPLORER_MSG.ACTION_UNAPPROVE_INCREMENTAL_FOLDER,
    empty: EXPLORER_MSG.ACTION_UNAPPROVE_INCREMENTAL_EMPTY,
    notItem: EXPLORER_MSG.ACTION_UNAPPROVE_INCREMENTAL_NOT_ITEM,
  });
  if (invalid) {
    return invalid;
  }
  const ok = await dispatchConfirm(ctx,
    EXPLORER_MSG.CONFIRM_UNAPPROVE_INCREMENTAL,
  );
  if (!ok) {
    return { kind: "rest" };
  }
  try {
    if (ctx.unapproveIncremental) {
      await ctx.unapproveIncremental(unapproveId);
    } else {
      await unapproveSelectedItemOnIncrementalQueue(unapproveId);
    }
  } catch (err: unknown) {
    const messageKey = matchApiStatus(err, {
      400: EXPLORER_MSG.ACTION_UNAPPROVE_INCREMENTAL_REJECTED,
      403: EXPLORER_MSG.ACTION_UNAPPROVE_INCREMENTAL_FORBIDDEN,
      409: EXPLORER_MSG.ACTION_UNAPPROVE_INCREMENTAL_CONFLICT,
    });
    if (messageKey) {
      return { kind: "rest", messageKey };
    }
    throw err;
  }
  return {
    kind: "rest",
    refresh: true,
    outcome: "success",
    messageKey: EXPLORER_MSG.ACTION_UNAPPROVE_INCREMENTAL_OK,
    unapprovedItemId: unapproveId,
  };
}

/** Remove the selected item from the incremental queue. */
async function handleRemoveIncrementalAction(
  action: MenuAction,
  ctx: ActionDispatchContext,
  seen: DispatchSeen,
): Promise<ActionDispatchResult | undefined> {
  const { item } = seen;
  if (seen.name !== "remove_incremental") {
    return undefined;
  }
  const removeId = item?.id == null ? "" : String(item.id).trim();
  const checked = ctx.selectedItems ?? [];
  if (checked.length >= 2) {
    return {
      kind: "rest",
      messageText: message(EXPLORER_MSG.ACTION_REMOVE_INCREMENTAL_MULTI),
    };
  }
  const invalid = incrementalTargetError(item, removeId, {
    folder: EXPLORER_MSG.ACTION_REMOVE_INCREMENTAL_FOLDER,
    empty: EXPLORER_MSG.ACTION_REMOVE_INCREMENTAL_EMPTY,
    notItem: EXPLORER_MSG.ACTION_REMOVE_INCREMENTAL_NOT_ITEM,
  });
  if (invalid) {
    return invalid;
  }
  const ok = await dispatchConfirm(ctx,
    EXPLORER_MSG.CONFIRM_REMOVE_INCREMENTAL,
  );
  if (!ok) {
    return { kind: "rest" };
  }
  try {
    if (ctx.removeIncremental) {
      await ctx.removeIncremental(removeId);
    } else {
      await removeSelectedItemFromIncrementalQueue(removeId);
    }
  } catch (err: unknown) {
    const messageKey = matchApiStatus(err, {
      400: EXPLORER_MSG.ACTION_REMOVE_INCREMENTAL_REJECTED,
      403: EXPLORER_MSG.ACTION_REMOVE_INCREMENTAL_FORBIDDEN,
      409: EXPLORER_MSG.ACTION_REMOVE_INCREMENTAL_CONFLICT,
    });
    if (messageKey) {
      return { kind: "rest", messageKey };
    }
    throw err;
  }
  return {
    kind: "rest",
    refresh: true,
    outcome: "success",
    messageKey: EXPLORER_MSG.ACTION_REMOVE_INCREMENTAL_OK,
    removedItemId: removeId,
  };
}

/**
 * Paste as Link / Unlink from Folder (#8205, parent #4530).
 *
 * <p>{@code pasteaslink} shares the selected page/asset/item into the open
 * folder without cloning ({@code POST /rest/folders/link/item}). The item
 * keeps its existing folders; the open listing refreshes so the shared row
 * appears without a manual Refresh. Folders stay on Copy.</p>
 *
 * <p>{@code unlinkfromfolder} removes the selected item from the open folder
 * after an explicit confirm ({@code POST /rest/folders/unlink/item},
 * purge=false). The content item itself is preserved; unlinking the last
 * folder is 409, never a silent orphan.</p>
 */
async function handleFolderLinkAction(
  action: MenuAction,
  ctx: ActionDispatchContext,
  seen: DispatchSeen,
): Promise<ActionDispatchResult | undefined> {
  const { item } = seen;
  if (seen.name !== "pasteaslink" && seen.name !== "paste_as_link") {
    return undefined;
  }
  const sourcePath = (item?.path ?? item?.id ?? "").trim();
  const destFolder = (ctx.folderPath ?? "").trim();
  if (!item || isFolder(item) || !sourcePath || !destFolder) {
    return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_ITEM };
  }
  try {
    await linkFolderItem({ sourcePath, targetPath: destFolder });
  } catch (err: unknown) {
    const messageKey = matchApiStatus(err, {
      404: EXPLORER_MSG.ACTION_LINK_NOT_FOUND,
      403: EXPLORER_MSG.ACTION_LINK_FORBIDDEN,
      409: EXPLORER_MSG.ACTION_LINK_CONFLICT,
    });
    if (messageKey) {
      return { kind: "rest", messageKey };
    }
    throw err;
  }
  return { kind: "rest", refresh: true };
}

async function handleUnlinkAction(
  action: MenuAction,
  ctx: ActionDispatchContext,
  seen: DispatchSeen,
): Promise<ActionDispatchResult | undefined> {
  const { item } = seen;
  if (seen.name !== "unlinkfromfolder" && seen.name !== "unlink_from_folder") {
    return undefined;
  }
  const sourcePath = (item?.path ?? item?.id ?? "").trim();
  if (!item || isFolder(item) || !sourcePath) {
    return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_ITEM };
  }
  const folderPath = (ctx.folderPath ?? "").trim() || parentFolderOf(sourcePath);
  if (!folderPath) {
    return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_FOLDER };
  }
  const ok = await dispatchConfirm(ctx,
    EXPLORER_MSG.UNLINK_FROM_FOLDER_CONFIRM,
  );
  if (!ok) {
    return { kind: "rest" };
  }
  try {
    await unlinkFolderItem({ sourcePath, targetPath: folderPath });
  } catch (err: unknown) {
    const messageKey = matchApiStatus(err, {
      404: EXPLORER_MSG.ACTION_UNLINK_NOT_FOUND,
      403: EXPLORER_MSG.ACTION_UNLINK_FORBIDDEN,
      409: EXPLORER_MSG.ACTION_UNLINK_CONFLICT,
    });
    if (messageKey) {
      return { kind: "rest", messageKey };
    }
    throw err;
  }
  return { kind: "rest", refresh: true };
}

/** Parent folder of an Explorer item path ({@code /a/b/c} → {@code /a/b}). */
function parentFolderOf(itemPath: string): string {
  const trimmed = itemPath.replace(/\/+$/, "");
  const slash = trimmed.lastIndexOf("/");
  if (slash <= 0) {
    return "";
  }
  return trimmed.slice(0, slash);
}

/**
 * Same-folder itemmanagement new copy (#5006, multi-select #5247).
 * Folders, sites, and a blank selection are not a copy. HTTP 400/403/409
 * stay errors. Two or more checked rows copy each page and asset.
 */
async function handleNewCopyAction(
  action: MenuAction,
  ctx: ActionDispatchContext,
  seen: DispatchSeen,
): Promise<ActionDispatchResult | undefined> {
  const { item } = seen;
  if (seen.name !== "workflow_newversion") {
    return undefined;
  }
  const checked = ctx.selectedItems ?? [];
  if (checked.length >= 2) {
    const batch = await runMultiNewCopy({
      items: checked,
      confirm: (body) => dispatchConfirm(ctx, body),
      copyOne: async (itemId) => {
        if (ctx.createCopy) {
          await ctx.createCopy(itemId);
          return;
        }
        return createNewCopy(itemId);
      },
      onItemCopied: ctx.onItemCopied,
    });
    return { kind: "rest", ...batch };
  }
  const copyId = item?.id == null ? "" : String(item.id).trim();
  if (!item || isFolder(item) || copyId.length === 0) {
    return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_ITEM };
  }
  const ok = await dispatchConfirm(ctx,
    EXPLORER_MSG.CONFIRM_NEW_COPY,
  );
  if (!ok) {
    return { kind: "rest" };
  }
  try {
    if (ctx.createCopy) {
      await ctx.createCopy(copyId);
    } else {
      await createNewCopy(copyId);
    }
  } catch (err: unknown) {
    const messageKey = matchApiStatus(err, {
      400: EXPLORER_MSG.ACTION_NEW_COPY_REJECTED,
      403: EXPLORER_MSG.ACTION_NEW_COPY_FORBIDDEN,
      409: EXPLORER_MSG.ACTION_NEW_COPY_CONFLICT,
    });
    if (messageKey) {
      return { kind: "rest", messageKey };
    }
    throw err;
  }
  return { kind: "rest", refresh: true };
}

/**
 * Same-folder itemmanagement promotable version (#5007). Folders, sites,
 * and a blank selection are not a version. HTTP 400/403/409 stay errors.
 */
async function handlePromotableVersionAction(
  action: MenuAction,
  ctx: ActionDispatchContext,
  seen: DispatchSeen,
): Promise<ActionDispatchResult | undefined> {
  const { item } = seen;
  if (seen.name !== "edit_promotableversion") {
    return undefined;
  }
  const versionId = item?.id == null ? "" : String(item.id).trim();
  if (!item || isFolder(item) || versionId.length === 0) {
    return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_ITEM };
  }
  const ok = await dispatchConfirm(ctx,
    EXPLORER_MSG.CONFIRM_PROMOTABLE,
  );
  if (!ok) {
    return { kind: "rest" };
  }
  try {
    if (ctx.createPromotable) {
      await ctx.createPromotable(versionId);
    } else {
      await createPromotableVersion(versionId);
    }
  } catch (err: unknown) {
    const messageKey = matchApiStatus(err, {
      400: EXPLORER_MSG.ACTION_PROMOTABLE_REJECTED,
      403: EXPLORER_MSG.ACTION_PROMOTABLE_FORBIDDEN,
      409: EXPLORER_MSG.ACTION_PROMOTABLE_CONFLICT,
    });
    if (messageKey) {
      return { kind: "rest", messageKey };
    }
    throw err;
  }
  return { kind: "rest", refresh: true };
}

/** Recycled-row Restore through onRestore with named HTTP failures (#6254). */
async function handleRestoreAction(
  action: MenuAction,
  ctx: ActionDispatchContext,
  seen: DispatchSeen,
): Promise<ActionDispatchResult | undefined> {
  const { item } = seen;
  if (seen.name !== "restore") {
    return undefined;
  }
  const id = (item?.id ?? "").trim();
  if (!item || !id) {
    return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_ITEM };
  }
  // HTTP 403/404/409 names the row so the operator knows which recycled
  // item failed; the list is not refreshed and the selection stays (#6254).
  // Other failures keep the previous generic error path.
  const restoreLabel =
    (item.name ?? item.path ?? item.id ?? "item").trim() || "item";
  try {
    if (ctx.onRestore) {
      await ctx.onRestore(item);
      return { kind: "rest", refresh: true };
    }
    await restoreRecycledItem(id);
    return { kind: "rest", refresh: true };
  } catch (err: unknown) {
    const failure = recycledRowFailure(
      err,
      [403, 404, 409],
      restoreLabel,
      EXPLORER_MSG.ACTION_RESTORE_NOT_FOUND,
      EXPLORER_MSG.ACTION_RESTORE_CONFLICT,
    );
    if (failure) {
      return failure;
    }
    throw err;
  }
}

/** Recycled-row Purge with confirm and named HTTP failures (#6254). */
async function handlePurgeAction(
  action: MenuAction,
  ctx: ActionDispatchContext,
  seen: DispatchSeen,
): Promise<ActionDispatchResult | undefined> {
  const { item } = seen;
  if (seen.name !== "purge") {
    return undefined;
  }
  const purgeId = (item?.id ?? "").trim();
  // Folders purge only from Recycling (toolbar parity); a live folder row
  // keeps the previous "select a content item" outcome (#6254).
  const recycledPurgeRow =
    Boolean(purgeId) &&
    isRecyclingExplorerPath(item?.path ?? item?.folderPath ?? "");
  if (!item || !purgeId || (!recycledPurgeRow && isFolder(item))) {
    return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_ITEM };
  }
  const ok = await dispatchConfirm(ctx,
    // TMX key string is the confirm body (message() applied by caller if needed)
    EXPLORER_MSG.CONFIRM_PURGE_BODY,
  );
  if (!ok) {
    return { kind: "rest" };
  }
  // HTTP 403/404/409 names the row so the operator knows which recycled
  // item failed; the list is not refreshed and the selection stays (#6254).
  // Other failures keep the previous generic error path.
  const purgeLabel =
    (item.name ?? item.path ?? item.id ?? "item").trim() || "item";
  try {
    if (ctx.onPurge) {
      await ctx.onPurge(item);
      return { kind: "rest", refresh: true };
    }
    const purged = await purgeSelectedItem(item);
    if (!purged) {
      return { kind: "unavailable", messageKey: EXPLORER_MSG.ACTION_UNAVAILABLE };
    }
    return { kind: "rest", refresh: true };
  } catch (err: unknown) {
    const failure = recycledRowFailure(
      err,
      [403, 404, 409],
      purgeLabel,
      EXPLORER_MSG.ACTION_PURGE_NOT_FOUND,
      EXPLORER_MSG.ACTION_PURGE_CONFLICT,
    );
    if (failure) {
      return failure;
    }
    throw err;
  }
}

/**
 * Checked-out / locked preflight shared by single-item Take Down (#7879),
 * Stage, and Remove-from-Staging (#7891), Schedule (#7909), and Publish
 * Now (#9876, parent #4530). Returns the
 * blocking result when another user holds the checkout — naming the holder
 * instead of firing the action at a locked row — and null when the action
 * may proceed (not checked out, own checkout, or a failed lookup, which
 * never blocks: classic-Finder parity).
 */
async function checkoutLockBlock(
  ctx: ActionDispatchContext,
  item: PSPathItem,
  messageKey: string,
): Promise<ActionDispatchResult | null> {
  const label = (item.name ?? item.path ?? item.id ?? "item").trim() || "item";
  try {
    const lookup = ctx.lookupTakedownLock ?? lookupCheckoutOwner;
    const lock = await lookup((item.id ?? "").trim());
    const holder = (lock.checkOutUser ?? "").trim();
    const me = (lock.currentUser ?? "").trim();
    // Case-insensitive like the server's checkout-status mapping
    // (ItemIdentityAdaptor.toCheckoutStatus uses equalsIgnoreCase):
    // a case-only difference is still my own checkout.
    if (holder && holder.toLowerCase() !== me.toLowerCase()) {
      return {
        kind: "rest",
        messageKey,
        messageText: message(messageKey)
          .split("{name}")
          .join(label)
          .split("{user}")
          .join(holder),
      };
    }
  } catch {
    // Fail open: proceed to the confirm + action.
  }
  return null;
}

/**
 * Checked-out / locked preflight for single-item Take Down (#7879, parent
 * #4530). Returns the blocking result when another user holds the
 * checkout — naming the holder instead of firing takedown at a locked
 * row — and null when takedown may proceed (not checked out, own
 * checkout, or a failed lookup, which never blocks: classic-Finder
 * parity).
 */
async function takedownLockBlock(
  ctx: ActionDispatchContext,
  item: PSPathItem,
): Promise<ActionDispatchResult | null> {
  return checkoutLockBlock(ctx, item, EXPLORER_MSG.TAKEDOWN_CHECKED_OUT);
}

/** Take down (single, multi-select). */
async function handleTakedownAction(
  action: MenuAction,
  ctx: ActionDispatchContext,
  seen: DispatchSeen,
): Promise<ActionDispatchResult | undefined> {
  const { item } = seen;
  if (!isTakedownActionName(seen.name)) {
    return undefined;
  }
  const multi = ctx.selectedItems ?? [];
  if (multi.length >= 2) {
    return takedownMultiSelection(ctx, multi);
  }
  return runSingleTakedownItem(ctx, item);
}

async function runSingleTakedownItem(
  ctx: ActionDispatchContext,
  item: PSPathItem | null | undefined,
): Promise<ActionDispatchResult> {
  if (!item || isFolder(item)) {
    return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_ITEM };
  }
  // Checked-out / locked guard (#7879, parent #4530): stop before the
  // confirm with a clear message when another user holds the checkout.
  const blocked = await takedownLockBlock(ctx, item);
  if (blocked) {
    return blocked;
  }
  const linked = await loadLinkedPagesForTakedown(item.id ?? "");
  const linkedPaths = linkedPagePathsForConfirm(linked);
  if (ctx.confirmTakedown) {
    const confirmed = await ctx.confirmTakedown({
      items: [item],
      linkedPaths,
      skippedFolders: [],
    });
    if (!confirmed) {
      return { kind: "rest" };
    }
  } else {
    const ok = await dispatchConfirm(ctx,
      formatTakedownConfirmBody(linked),
    );
    if (!ok) {
      return { kind: "rest" };
    }
  }
  // HTTP 400/403/404/409 names the item so the operator knows which row
  // failed; the list is not refreshed and the selection stays (#5630).
  // A 400 (malformed id, rejected before publish lookup — see #4598)
  // names the item the same way instead of the generic error path (#5942).
  // Other failures keep the previous generic error path.
  const label = (item.name ?? item.path ?? item.id ?? "item").trim() || "item";
  try {
    if (ctx.onTakedown) {
      await ctx.onTakedown(item);
      return { kind: "rest", refresh: true };
    }
    const takenDown = await takedownSelectedItem(item, linked);
    if (!takenDown) {
      return { kind: "unavailable", messageKey: EXPLORER_MSG.ACTION_UNAVAILABLE };
    }
    return { kind: "rest", refresh: true };
  } catch (err: unknown) {
    const detail = httpFailureDetail(err, [400, 403, 404, 409], label);
    if (detail == null) {
      throw err;
    }
    return {
      kind: "rest",
      messageKey: EXPLORER_MSG.TAKEDOWN_FAILED,
      messageText: message(EXPLORER_MSG.TAKEDOWN_FAILED)
        .split("{detail}")
        .join(detail),
    };
  }
}

/** Stage (single, folder, multi-select, bulk dialog). */
async function handleStageAction(
  action: MenuAction,
  ctx: ActionDispatchContext,
  seen: DispatchSeen,
): Promise<ActionDispatchResult | undefined> {
  const { item } = seen;
  if (!isStageActionName(seen.name)) {
    return undefined;
  }
  const multi = ctx.selectedItems ?? [];
  if (multi.length >= 2) {
    return stageMultiSelection(ctx, multi);
  }
  if (!item) {
    return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_ITEM };
  }
  if (isFolder(item)) {
    return stageFolderSelection(ctx, item);
  }
  return runSingleStageItem(ctx, item);
}

async function runSingleStageItem(
  ctx: ActionDispatchContext,
  item: PSPathItem,
): Promise<ActionDispatchResult> {
  // Checked-out / locked guard (#7891, parent #4530): mirrors the Take
  // Down guard (#7879) — stop before the confirm with a clear message
  // when another user holds the checkout.
  const stageBlocked = await checkoutLockBlock(
    ctx,
    item,
    EXPLORER_MSG.STAGE_CHECKED_OUT,
  );
  if (stageBlocked) {
    return stageBlocked;
  }
  // Single item shares the bulk dialog chrome (#6530) so the confirm list
  // + per-item report match multi-select. Injected onStage hooks keep
  // the legacy confirm + banner flow.
  if (
    ctx.confirmBulkStage &&
    !ctx.onStage &&
    partitionStageSelection([item]).eligible.length === 1
  ) {
    const outcome = await ctx.confirmBulkStage({
      mode: "stage",
      items: [item],
    });
    if (outcome == null || !outcome.ran) {
      return { kind: "rest" };
    }
    return { kind: "rest", refresh: outcome.refresh };
  }
  const ok = await dispatchConfirm(ctx,
    EXPLORER_MSG.CONFIRM_STAGE,
  );
  if (!ok) {
    return { kind: "rest" };
  }
  // HTTP 400/403/404/409 names the item so the operator knows which row
  // failed; the list is not refreshed and the selection stays (#5631).
  // A 400 (malformed id, rejected before publish lookup — see #4598)
  // names the item the same way instead of the generic error path (#5943).
  // Other failures keep the previous generic error path.
  const stageLabel = (item.name ?? item.path ?? item.id ?? "item").trim() || "item";
  try {
    if (ctx.onStage) {
      await ctx.onStage(item);
      return { kind: "rest", refresh: true };
    }
    const staged = await stageSelectedItem(item);
    if (!staged) {
      return { kind: "unavailable", messageKey: EXPLORER_MSG.ACTION_UNAVAILABLE };
    }
    return { kind: "rest", refresh: true };
  } catch (err: unknown) {
    const detail = httpFailureDetail(err, [400, 403, 404, 409], stageLabel);
    if (detail == null) {
      throw err;
    }
    return {
      kind: "rest",
      messageKey: EXPLORER_MSG.STAGE_FAILED,
      messageText: message(EXPLORER_MSG.STAGE_FAILED)
        .split("{detail}")
        .join(detail),
    };
  }
}

/** Remove from staging (single, folder, multi-select, bulk dialog). */
async function handleUnstageAction(
  action: MenuAction,
  ctx: ActionDispatchContext,
  seen: DispatchSeen,
): Promise<ActionDispatchResult | undefined> {
  const { item } = seen;
  if (!isRemoveFromStagingActionName(seen.name)) {
    return undefined;
  }
  const multi = ctx.selectedItems ?? [];
  if (multi.length >= 2) {
    return removeFromStagingMultiSelection(ctx, multi);
  }
  if (!item) {
    return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_ITEM };
  }
  if (isFolder(item)) {
    return removeFromStagingFolderSelection(ctx, item);
  }
  return runSingleUnstageItem(ctx, item);
}

async function runSingleUnstageItem(
  ctx: ActionDispatchContext,
  item: PSPathItem,
): Promise<ActionDispatchResult> {
  // Checked-out / locked guard (#7891, parent #4530): mirrors the Take
  // Down guard (#7879) — stop before the confirm with a clear message
  // when another user holds the checkout.
  const unstageBlocked = await checkoutLockBlock(
    ctx,
    item,
    EXPLORER_MSG.UNSTAGE_CHECKED_OUT,
  );
  if (unstageBlocked) {
    return unstageBlocked;
  }
  // Single item shares the bulk dialog chrome (#6530) so the confirm list
  // + per-item report match multi-select. Injected onRemoveFromStaging
  // hooks keep the legacy confirm + banner flow.
  if (
    ctx.confirmBulkStage &&
    !ctx.onRemoveFromStaging &&
    partitionStageSelection([item]).eligible.length === 1
  ) {
    const outcome = await ctx.confirmBulkStage({
      mode: "unstage",
      items: [item],
    });
    if (outcome == null || !outcome.ran) {
      return { kind: "rest" };
    }
    return { kind: "rest", refresh: outcome.refresh };
  }
  const ok = await dispatchConfirm(ctx,
    EXPLORER_MSG.CONFIRM_REMOVE_FROM_STAGING,
  );
  if (!ok) {
    return { kind: "rest" };
  }
  // HTTP 400/403/404/409 names the item so the operator knows which row
  // failed; the list is not refreshed and the selection stays (#5631).
  // A 400 (malformed id, rejected before publish lookup — see #4598)
  // names the item the same way instead of the generic error path (#5943).
  // Other failures keep the previous generic error path.
  const unstageLabel = (item.name ?? item.path ?? item.id ?? "item").trim() || "item";
  try {
    if (ctx.onRemoveFromStaging) {
      await ctx.onRemoveFromStaging(item);
      return { kind: "rest", refresh: true };
    }
    const removed = await removeFromStagingSelectedItem(item);
    if (!removed) {
      return { kind: "unavailable", messageKey: EXPLORER_MSG.ACTION_UNAVAILABLE };
    }
    return { kind: "rest", refresh: true };
  } catch (err: unknown) {
    const detail = httpFailureDetail(err, [400, 403, 404, 409], unstageLabel);
    if (detail == null) {
      throw err;
    }
    return {
      kind: "rest",
      messageKey: EXPLORER_MSG.UNSTAGE_FAILED,
      messageText: message(EXPLORER_MSG.UNSTAGE_FAILED)
        .split("{detail}")
        .join(detail),
    };
  }
}

/**
 * Refuse picked dates that must not reach confirm/POST: an invalid range
 * (#5632) or a blank save whose clearing stays on Clear scheduled dates
 * (#7436). The list does not refresh, so prior dates stay intact.
 */
function refuseUnpostableSchedule(
  picked: ItemScheduleDates,
): ActionDispatchResult | undefined {
  const rangeKey = validateScheduleDateRange(
    picked.startDate ?? "",
    picked.endDate ?? "",
  );
  if (rangeKey) {
    return {
      kind: "rest",
      messageKey: rangeKey,
      messageText: message(rangeKey),
    };
  }
  if (isScheduleSaveBlank(picked.startDate ?? "", picked.endDate ?? "")) {
    return {
      kind: "rest",
      messageKey: EXPLORER_MSG.SCHEDULE_DATES_BLANK,
      messageText: message(EXPLORER_MSG.SCHEDULE_DATES_BLANK),
    };
  }
  return undefined;
}

/** Single-row checked-out guard before the picker/confirm (#7909). */
async function guardSingleScheduleLock(
  ctx: ActionDispatchContext,
  targets: PSPathItem[],
): Promise<ActionDispatchResult | undefined> {
  if (targets.length !== 1) {
    return undefined;
  }
  // Mirrors the Take Down / Stage guards (#7879/#7891) — stop before the
  // picker/confirm with a clear message when another user holds the checkout.
  const scheduleBlocked = await checkoutLockBlock(
    ctx,
    targets[0],
    EXPLORER_MSG.SCHEDULE_CHECKED_OUT,
  );
  return scheduleBlocked ?? undefined;
}

/** Picker phase: seed dates plus one dialog; null picker output cancels. */
async function pickScheduleDatesForTargets(
  ctx: ActionDispatchContext,
  seed: PSPathItem,
  current: ItemScheduleDates,
  applyCount: number,
): Promise<{ picked: ItemScheduleDates } | { cancelled: true }> {
  if (!ctx.pickScheduleDates) {
    return { picked: current };
  }
  const picked = await ctx.pickScheduleDates(seed, current, { applyCount });
  if (!picked) {
    return { cancelled: true };
  }
  return { picked };
}

/** Confirm gate: multi-select uses the batch confirm key. False cancels. */
async function confirmScheduleTargets(
  ctx: ActionDispatchContext,
  targetCount: number,
): Promise<boolean> {
  const confirmKey =
    targetCount > 1
      ? EXPLORER_MSG.CONFIRM_SCHEDULE_MULTI
      : EXPLORER_MSG.CONFIRM_SCHEDULE;
  return await dispatchConfirm(ctx, confirmKey);
}

/** Single-row failure detail for the one-row-saves-nothing case (#5632). */
function describeSingleScheduleFailure(
  failure: ScheduleItemFailure,
): string {
  return failure.status != null
    ? `${failure.name} (HTTP ${failure.status})`
    : `${failure.name} (${failure.message})`;
}

/** Batch outcome mapping: empty, single-row, partial, then full success. */
function describeScheduleBatchOutcome(
  targets: readonly PSPathItem[],
  batch: ScheduleBatchResult,
): ActionDispatchResult {
  if (batch.saved === 0 && batch.failures.length === 0) {
    return { kind: "unavailable", messageKey: EXPLORER_MSG.ACTION_UNAVAILABLE };
  }
  // One row that saves nothing names the item so the operator knows which
  // row failed (#5632). HTTP 400/403/404/409 carries the status; the list
  // is not refreshed and the prior dates stay intact.
  if (targets.length === 1 && batch.saved === 0 && batch.failures.length === 1) {
    return {
      kind: "rest",
      messageKey: EXPLORER_MSG.SCHEDULE_FAILED,
      messageText: message(EXPLORER_MSG.SCHEDULE_FAILED)
        .split("{detail}")
        .join(describeSingleScheduleFailure(batch.failures[0])),
    };
  }
  if (batch.failures.length > 0) {
    return {
      kind: "rest",
      messageText: formatScheduleBatchFailure(batch),
      messageKey: EXPLORER_MSG.SCHEDULE_PARTIAL,
      refresh: batch.saved > 0,
    };
  }
  return { kind: "rest", refresh: true };
}

/** Schedule dates (single + multi-select). */
async function handleScheduleAction(
  action: MenuAction,
  ctx: ActionDispatchContext,
  seen: DispatchSeen,
): Promise<ActionDispatchResult | undefined> {
  const { item } = seen;
  if (!isScheduleActionName(seen.name)) {
    return undefined;
  }
  const resolved = resolveScheduleTargets(ctx, item);
  if (!resolved.targets) {
    return resolved.failure;
  }
  const targets = resolved.targets;
  const blocked = await guardSingleScheduleLock(ctx, targets);
  if (blocked) {
    return blocked;
  }
  const seed = targets[0];
  const current = await getItemScheduleDates(seed.id ?? "");
  const pickedStep = await pickScheduleDatesForTargets(
    ctx,
    seed,
    current,
    targets.length,
  );
  if ("cancelled" in pickedStep) {
    return { kind: "rest" };
  }
  // Invalid range is refused before POST even when the picker hook hands
  // back dates the dialog would have rejected (#5632), and a blank save
  // is refused because clearing stays on Clear scheduled dates (#7436).
  const refused = refuseUnpostableSchedule(pickedStep.picked);
  if (refused) {
    return refused;
  }
  if (!(await confirmScheduleTargets(ctx, targets.length))) {
    return { kind: "rest" };
  }
  const batch = await applyScheduleDates(
    targets,
    pickedStep.picked,
    ctx.onSchedule,
    ctx.lookupTakedownLock ?? lookupCheckoutOwner,
  );
  return describeScheduleBatchOutcome(targets, batch);
}

/** Schedule target rows, or the failure when nothing may be scheduled. */
function resolveScheduleTargets(
  ctx: ActionDispatchContext,
  item: PSPathItem | null | undefined,
):
  | { targets: PSPathItem[]; failure?: undefined }
  | { targets?: undefined; failure: ActionDispatchResult } {
  const checked = ctx.selectedItems ?? [];
  const multi = checked.length >= 2;
  const targets = multi
    ? publishableScheduleTargets(checked)
    : item && !isFolder(item) && (item.id ?? "").trim()
      ? [item]
      : [];
  if (targets.length > 0) {
    return { targets };
  }
  const onlyFolders =
    !multi && (!item || isFolder(item))
      ? true
      : multi &&
        checked.every((row) => isFolder(row) || !(row.id ?? "").trim());
  if (onlyFolders) {
    return {
      failure: { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_ITEM },
    };
  }
  return {
    failure: { kind: "unavailable", messageKey: EXPLORER_MSG.ACTION_UNAVAILABLE },
  };
}

/** Clear scheduled dates (single + multi-select). */
async function handleClearScheduleAction(
  action: MenuAction,
  ctx: ActionDispatchContext,
  seen: DispatchSeen,
): Promise<ActionDispatchResult | undefined> {
  const { item } = seen;
  if (!isClearScheduledDatesActionName(seen.name)) {
    return undefined;
  }
  const checked = ctx.selectedItems ?? [];
  if (checked.length >= 2) {
    return clearScheduleMultiSelection(ctx, checked);
  }
  if (!item || isFolder(item) || !(item.id ?? "").trim()) {
    return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_ITEM };
  }
  // Checked-out / locked guard (#7909, parent #4530): mirrors the single
  // Schedule guard — stop before the confirm and name the holder instead
  // of clearing a locked row.
  const clearBlocked = await checkoutLockBlock(
    ctx,
    item,
    EXPLORER_MSG.CLEAR_SCHEDULE_CHECKED_OUT,
  );
  if (clearBlocked) {
    return clearBlocked;
  }
  if (ctx.confirmClearScheduledDates) {
    const cleared = await ctx.confirmClearScheduledDates(item);
    if (!cleared) {
      return { kind: "rest" };
    }
    return { kind: "rest", refresh: true };
  }
  const ok = await dispatchConfirm(ctx,
    EXPLORER_MSG.CLEAR_SCHEDULE_BODY,
  );
  if (!ok) {
    return { kind: "rest" };
  }
  await setItemScheduleDates({
    itemId: String(item.id ?? "").trim(),
    startDate: "",
    endDate: "",
    comments: "",
  });
  return { kind: "rest", refresh: true };
}

async function clearScheduleMultiSelection(
  ctx: ActionDispatchContext,
  checked: readonly PSPathItem[],
): Promise<ActionDispatchResult> {
  const targets = publishableScheduleTargets(checked);
  const folderNames = skippedClearFolderNames(checked);
  if (targets.length === 0) {
    const noted =
      folderNames.length > 0
        ? message(EXPLORER_MSG.CLEAR_SCHEDULE_SKIPPED_FOLDERS)
            .split("{names}")
            .join(folderNames.join(", "))
        : undefined;
    return {
      kind: "rest",
      messageKey: EXPLORER_MSG.CLEAR_SCHEDULE_NOTHING,
      messageText: noted ?? message(EXPLORER_MSG.CLEAR_SCHEDULE_NOTHING),
    };
  }
  const confirmBody = message(EXPLORER_MSG.CONFIRM_CLEAR_SCHEDULE_MULTI)
    .split("{count}")
    .join(String(targets.length));
  if (ctx.confirmClearScheduleMulti) {
    const confirmed = await ctx.confirmClearScheduleMulti(targets);
    if (!confirmed) {
      return { kind: "rest" };
    }
  } else {
    const ok = await dispatchConfirm(ctx, confirmBody);
    if (!ok) {
      return { kind: "rest" };
    }
  }
  const cleared = await clearScheduledDatesOnSelection(checked, {
    lookupLock: ctx.lookupTakedownLock ?? lookupCheckoutOwner,
  });
  const described = describeClearScheduleSelection(cleared);
  if (cleared.saved === 0 && cleared.failures.length === 0) {
    return { kind: "unavailable", messageKey: EXPLORER_MSG.ACTION_UNAVAILABLE };
  }
  return {
    kind: "rest",
    refresh: described.refresh,
    messageText: described.messageText,
    messageKey: described.messageKey,
  };
}


/** Editor host actions (Edit / View / revision promote). */
async function handleEditorAction(action: MenuAction, ctx: ActionDispatchContext, seen: DispatchSeen)
: Promise<ActionDispatchResult | undefined> {
  const { kind, item } = seen;
  if (!(kind === "editor")) {
    return undefined;
  }
    const editorName = normalizeActionName(action.name);
    if (!EDITOR_NAMES.has(editorName)) {
      return { kind, messageKey: EXPLORER_MSG.ACTION_EDITOR_UNAVAILABLE };
    }
    if (!item || isFolder(item)) {
      return { kind, messageKey: EXPLORER_MSG.ACTION_NEEDS_ITEM };
    }
    const contentId = parseExplorerContentId(item.id);
    if (contentId == null) {
      return { kind, messageKey: EXPLORER_MSG.ACTION_EDITOR_UNAVAILABLE };
    }
    const view =
      editorName.startsWith("view_") || editorName.startsWith("revision_view");
    const promote = editorName === "revision_promote";
    const href = buildEditorHostUrl(
      contentId,
      promote ? "promote" : view ? "view" : "edit",
    );
    const open = ctx.openWindow ?? defaultOpenWindow;
    open(href, editorWindowName(contentId), EDITOR_WINDOW_FEATURES);
    return { kind };
}

/** Legacy file rows: assembler preview, Data Flow guard, or safe navigation. */
async function handleLegacyFileAction(action: MenuAction, ctx: ActionDispatchContext, seen: DispatchSeen)
: Promise<ActionDispatchResult | undefined> {
  const { kind } = seen;
  if (!(kind === "legacy-file" && action.url)) {
    return undefined;
  }
    const base =
      typeof window !== "undefined" ? window.location.href : "http://localhost/";
    if (isAssemblerPreviewUrl(action.url)) {
      return openAssemblerPreviewForSelection(action, ctx);
    }
    if (isDataFlowActionUrl(action.url)) {
      return { kind: "unavailable", messageKey: EXPLORER_MSG.ACTION_UNAVAILABLE };
    }
    const classified = classifyUrl(action.url, base);
    if (isContentEditorActionUrl(action.url)) {
      return { kind: "editor", messageKey: EXPLORER_MSG.ACTION_EDITOR_UNAVAILABLE };
    }
    if (classified.ok) {
      safeNavigate(action.url, base);
    }
    return { kind };
}

/** Client open callback. */
async function handleOpenAction(action: MenuAction, ctx: ActionDispatchContext, seen: DispatchSeen)
: Promise<ActionDispatchResult | undefined> {
  const { item, name } = seen;
  if (!(name === "open" && item && ctx.onOpen)) {
    return undefined;
  }
    ctx.onOpen(item);
    return { kind: "client" };
}

/** Item properties panel (edit / view). */
async function handlePropertiesAction(action: MenuAction, ctx: ActionDispatchContext, seen: DispatchSeen)
: Promise<ActionDispatchResult | undefined> {
  const { item, name } = seen;
  if (!(name === "edit_properties" || name === "view_properties")) {
    return undefined;
  }
    if (!item || isFolder(item)) {
      return { kind: "client", messageKey: EXPLORER_MSG.ACTION_NEEDS_ITEM };
    }
    ctx.onShowItemProperties?.(name === "view_properties");
    return { kind: "client" };
}

/** Translations panel. */
async function handleTranslateAction(action: MenuAction, ctx: ActionDispatchContext, seen: DispatchSeen)
: Promise<ActionDispatchResult | undefined> {
  const { item, name } = seen;
  if (!(name === "translate")) {
    return undefined;
  }
    if (!item || isFolder(item) || parseExplorerContentId(item.id) == null) {
      return { kind: "client", messageKey: EXPLORER_MSG.ACTION_NEEDS_ITEM };
    }
    ctx.onShowTranslations?.();
    return { kind: "client" };
}

/** Where-used dependencies panel. */
async function handleWhereUsedAction(action: MenuAction, ctx: ActionDispatchContext, seen: DispatchSeen)
: Promise<ActionDispatchResult | undefined> {
  const { item } = seen;
  if (!(isWhereUsedAction(action))) {
    return undefined;
  }
    if (!item || isFolder(item) || parseExplorerContentId(item.id) == null) {
      return { kind: "client", messageKey: EXPLORER_MSG.ACTION_NEEDS_ITEM };
    }
    ctx.onShowDependencies?.();
    return { kind: "client" };
}

/** Revisions panel. */
async function handleRevisionsAction(action: MenuAction, ctx: ActionDispatchContext, seen: DispatchSeen)
: Promise<ActionDispatchResult | undefined> {
  const { item, name } = seen;
  if (!(name === "workflow_revisions")) {
    return undefined;
  }
    ctx.onShowRevisions?.("revisions");
    if (!item || isFolder(item) || parseExplorerContentId(item.id) == null) {
      return { kind: "client", messageKey: EXPLORER_MSG.ACTION_NEEDS_ITEM };
    }
    return { kind: "client" };
}

/** Audit-trail panel. */
async function handleAuditTrailAction(action: MenuAction, ctx: ActionDispatchContext, seen: DispatchSeen)
: Promise<ActionDispatchResult | undefined> {
  const { item, name } = seen;
  if (!(name === "workflow_audittrail")) {
    return undefined;
  }
    ctx.onShowRevisions?.("audit");
    if (!item || isFolder(item) || parseExplorerContentId(item.id) == null) {
      return { kind: "client", messageKey: EXPLORER_MSG.ACTION_NEEDS_ITEM };
    }
    return { kind: "client" };
}

/** Lifecycle-analysis panel (#8116, parent #4530). */
async function handleLifecycleAnalysisAction(action: MenuAction, ctx: ActionDispatchContext, seen: DispatchSeen)
: Promise<ActionDispatchResult | undefined> {
  const { item, name } = seen;
  if (!(name === "lifecycle_analysis")) {
    return undefined;
  }
    // Open the panel (or its select-an-item hint) before the item guard,
    // mirroring handleRevisionsAction — a folder or empty selection shows
    // the hint, never a silent error-banner-only outcome.
    ctx.onShowLifecycleAnalysis?.(item ?? null);
    if (!item || isFolder(item) || parseExplorerContentId(item.id) == null) {
      return { kind: "client", messageKey: EXPLORER_MSG.ACTION_NEEDS_ITEM };
    }
    return { kind: "client" };
}

/** Retired catalog action (#8116, parent #4530). */
async function handleRetiredAction(action: MenuAction, ctx: ActionDispatchContext, seen: DispatchSeen)
: Promise<ActionDispatchResult | undefined> {
  const { name } = seen;
  if (!(isRetiredCatalogActionName(name))) {
    return undefined;
  }
    return { kind: "client", messageKey: EXPLORER_MSG.ACTION_AA_TABLE_RETIRED };
}

/** Publishing-history dialog. */
async function handlePublishingHistoryAction(action: MenuAction, ctx: ActionDispatchContext, seen: DispatchSeen)
: Promise<ActionDispatchResult | undefined> {
  const { item, name } = seen;
  if (!(isPublishingHistoryActionName(name))) {
    return undefined;
  }
    if (!item || isFolder(item)) {
      return { kind: "client", messageKey: EXPLORER_MSG.ACTION_NEEDS_ITEM };
    }
    ctx.onShowPublishingHistory?.(item);
    return { kind: "client" };
}

/** Assembler cache flush with confirm (single + multi-select #7703). */
async function handleFlushCacheAction(action: MenuAction, ctx: ActionDispatchContext, seen: DispatchSeen)
: Promise<ActionDispatchResult | undefined> {
  const { name } = seen;
  if (!(name === "flush_cache")) {
    return undefined;
  }
    const checked = ctx.selectedItems ?? [];
    if (checked.length >= 2) {
      return flushCacheMultiSelection(ctx, checked);
    }
    const ok = await dispatchConfirm(ctx,
      EXPLORER_MSG.CONFIRM_FLUSH_CACHE,
    );
    if (!ok) {
      return { kind: "rest" };
    }
    let flushedOk = true;
    let failureDetail = "";
    if (ctx.flushCache) {
      await ctx.flushCache();
    } else {
      const flushed = await flushAssemblerCache();
      flushedOk = flushed.ok;
      failureDetail = flushed.message.trim();
    }
    if (!flushedOk) {
      return {
        kind: "rest",
        messageText: failureDetail || undefined,
        messageKey: failureDetail ? undefined : EXPLORER_MSG.ACTION_FLUSH_FAILED,
      };
    }
    return {
      kind: "rest",
      messageKey: EXPLORER_MSG.ACTION_FLUSH_OK,
      outcome: "success",
    };
}

/**
 * Flush the assembler cache for a checked multi-selection (#7703). One
 * confirm, folders named and skipped, duplicates post once, per-row
 * HTTP 400/403/404/409 named, cancel flushes nothing. A fully clean batch
 * reports the same success as a single flush; anything else reports the
 * per-row breakdown with summary counts and never claims full success.
 */
async function flushCacheMultiSelection(
  ctx: ActionDispatchContext,
  items: readonly PSPathItem[],
): Promise<ActionDispatchResult> {
  const eligibleCount = items.filter((row) => !isFolder(row)).length;
  if (eligibleCount === 0) {
    return {
      kind: "rest",
      messageKey: EXPLORER_MSG.FLUSH_CACHE_NOTHING_ELIGIBLE,
      messageText: message(EXPLORER_MSG.FLUSH_CACHE_NOTHING_ELIGIBLE),
    };
  }
  const confirmBody = message(EXPLORER_MSG.CONFIRM_FLUSH_CACHE_MULTI)
    .split("{count}")
    .join(String(eligibleCount));
  const ok = await dispatchConfirm(ctx, confirmBody);
  if (!ok) {
    return { kind: "rest" };
  }
  const runOne = ctx.flushCache
    ? () => ctx.flushCache!()
    : () => flushAssemblerCache();
  const result = await flushAssemblerCacheForCheckedItems(items, runOne);
  if (result.failures.length === 0 && result.skippedFolders.length === 0) {
    return {
      kind: "rest",
      messageKey: EXPLORER_MSG.ACTION_FLUSH_OK,
      outcome: "success",
    };
  }
  return {
    kind: "rest",
    messageText: describeFlushCacheBatch(result),
    messageKey:
      result.failures.length > 0
        ? EXPLORER_MSG.FLUSH_CACHE_BATCH_INCOMPLETE
        : EXPLORER_MSG.FLUSH_CACHE_SKIPPED_FOLDERS,
  };
}

/** Navigation reset with confirm. */
async function handleNavResetAction(action: MenuAction, ctx: ActionDispatchContext, seen: DispatchSeen)
: Promise<ActionDispatchResult | undefined> {
  const { name } = seen;
  if (!(name === "navreset")) {
    return undefined;
  }
    const ok = await dispatchConfirm(ctx,
      EXPLORER_MSG.CONFIRM_NAV_RESET,
    );
    if (!ok) {
      return { kind: "rest" };
    }
    if (ctx.resetNav) {
      await ctx.resetNav();
    } else {
      await resetNavigation();
    }
    return { kind: "rest" };
}

/** Copy preview URL to the clipboard (single + multi-select). */
async function handleCopyUrlAction(action: MenuAction, ctx: ActionDispatchContext, seen: DispatchSeen)
: Promise<ActionDispatchResult | undefined> {
  const { name, item } = seen;
  if (!(name === "copy_url_to_clipboard")) {
    return undefined;
  }
    const multi = ctx.selectedItems ?? [];
    if (multi.length >= 2) {
      return copyUrlMultiSelection(ctx, multi);
    }
    if (!item || isFolder(item)) {
      return { kind: "client", messageKey: EXPLORER_MSG.ACTION_NEEDS_ITEM };
    }
    const url = resolveCopyableItemUrl(item);
    if (!url) {
      return { kind: "client", messageKey: EXPLORER_MSG.ACTION_COPY_URL_EMPTY };
    }
    const write =
      ctx.writeClipboard ??
      (async (text: string) => {
        if (typeof navigator === "undefined" || !navigator.clipboard) {
          throw new Error("clipboard");
        }
        await navigator.clipboard.writeText(text);
      });
    try {
      await write(url);
    } catch {
      return { kind: "client", messageKey: EXPLORER_MSG.ACTION_COPY_URL_FAILED };
    }
    return { kind: "client" };
}

/** Publish now (single, folder, multi-select). */
async function handlePublishNowAction(action: MenuAction, ctx: ActionDispatchContext, seen: DispatchSeen)
: Promise<ActionDispatchResult | undefined> {
  const { name, item } = seen;
  if (!isPublishNowActionName(name)) {
    return undefined;
  }
    const multi = ctx.selectedItems ?? [];
    if (multi.length >= 2) {
      return publishMultiSelection(ctx, multi);
    }
    if (!item) {
      return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_ITEM };
    }
    if (isFolder(item)) {
      return publishFolderSelection(ctx, item);
    }
    // Checked-out / locked guard (#9876, parent #4530): mirrors the
    // single-item Take Down / Stage / Schedule guards — stop before the
    // confirm with a clear message when another user holds the checkout.
    const publishBlocked = await checkoutLockBlock(
      ctx,
      item,
      EXPLORER_MSG.PUBLISH_CHECKED_OUT,
    );
    if (publishBlocked) {
      return publishBlocked;
    }
    const ok = await dispatchConfirm(ctx,
      EXPLORER_MSG.CONFIRM_PUBLISH_NOW,
    );
    if (!ok) {
      return { kind: "rest" };
    }
    if (ctx.onPublish) {
      await ctx.onPublish(item);
      return { kind: "rest", refresh: true };
    }
    const published = await publishSelectedItem(item);
    if (!published) {
      return { kind: "unavailable", messageKey: EXPLORER_MSG.ACTION_UNAVAILABLE };
    }
    return { kind: "rest", refresh: true };
}

/** Check out (single + multi-select). */
async function handleCheckoutAction(action: MenuAction, ctx: ActionDispatchContext, seen: DispatchSeen)
: Promise<ActionDispatchResult | undefined> {
  const { name, item } = seen;
  if (!(isCheckoutActionName(name))) {
    return undefined;
  }
    const multi = ctx.selectedItems ?? [];
    if (multi.length >= 2) {
      return checkoutMultiSelection(ctx, multi);
    }
    if (!item || isFolder(item) || !item.id) {
      return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_ITEM };
    }
    try {
      await checkOutItem(String(item.id));
    } catch (err: unknown) {
      const messageKey = matchApiStatus(err, {
        400: EXPLORER_MSG.CHECKOUT_CONFLICT,
        403: EXPLORER_MSG.CHECKOUT_FORBIDDEN,
        409: EXPLORER_MSG.CHECKOUT_CONFLICT,
      });
      if (messageKey) {
        return { kind: "rest", messageKey };
      }
      throw err;
    }
    // Reload the owner line so Checked out by names the holder (#6838).
    return { kind: "rest", refresh: true, refreshCheckoutOwner: true };
}

/** Check in with an optional comment (single + multi-select). */
async function handleCheckinAction(action: MenuAction, ctx: ActionDispatchContext, seen: DispatchSeen)
: Promise<ActionDispatchResult | undefined> {
  const { name, item } = seen;
  if (!(isCheckinActionName(name))) {
    return undefined;
  }
    const multi = ctx.selectedItems ?? [];
    if (multi.length >= 2) {
      return checkinMultiSelection(ctx, multi);
    }
    if (!item || isFolder(item) || !item.id) {
      return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_ITEM };
    }
    const entered = await promptSingleCheckinComment(ctx);
    if (entered == null) {
      return { kind: "rest" };
    }
    const comment = entered.trim();
    try {
      await checkinEditorItem(
        String(item.id),
        comment.length > 0 ? comment : undefined,
      );
    } catch (err: unknown) {
      const messageKey = matchApiStatus(err, {
        400: EXPLORER_MSG.CHECKIN_REJECTED,
        403: EXPLORER_MSG.CHECKIN_FORBIDDEN,
        409: EXPLORER_MSG.CHECKIN_CONFLICT,
      });
      if (messageKey) {
        return { kind: "rest", messageKey };
      }
      throw err;
    }
    return { kind: "rest", refresh: true, refreshCheckoutOwner: true };
}

/** Force check-in with confirm (single + multi-select). */
async function handleForceCheckinAction(action: MenuAction, ctx: ActionDispatchContext, seen: DispatchSeen)
: Promise<ActionDispatchResult | undefined> {
  const { name, item } = seen;
  if (!(isForceCheckinActionName(name))) {
    return undefined;
  }
    const multi = ctx.selectedItems ?? [];
    if (multi.length >= 2) {
      return forceCheckinMultiSelection(ctx, multi);
    }
    if (!item || isFolder(item) || !item.id) {
      return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_ITEM };
    }
    const ok = await dispatchConfirm(ctx,
      EXPLORER_MSG.CONFIRM_FORCE_CHECKIN,
    );
    if (!ok) {
      return { kind: "rest" };
    }
    try {
      if (ctx.onForceCheckin) {
        await ctx.onForceCheckin(item);
      } else {
        await forceCheckInItem(String(item.id));
      }
    } catch (err: unknown) {
      const messageKey = matchApiStatus(err, {
        400: EXPLORER_MSG.FORCE_CHECKIN_NOT_CHECKED_OUT,
        403: EXPLORER_MSG.FORCE_CHECKIN_FORBIDDEN,
        404: EXPLORER_MSG.FORCE_CHECKIN_NOT_FOUND,
        409: EXPLORER_MSG.FORCE_CHECKIN_NOT_CHECKED_OUT,
      });
      if (messageKey) {
        return { kind: "rest", messageKey };
      }
      throw err;
    }
    return { kind: "rest", refresh: true };
}

/** Active Assembly template preview host. */
async function handleAaPreviewAction(action: MenuAction, ctx: ActionDispatchContext, seen: DispatchSeen)
: Promise<ActionDispatchResult | undefined> {
  const { item } = seen;
  if (!(isAaPreviewAction(action.name, ctx.parentName))) {
    return undefined;
  }
    if (!item || isFolder(item)) {
      return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_ITEM };
    }
    const contentId = parseExplorerContentId(item.id);
    if (contentId == null) {
      return { kind: "rest", messageKey: EXPLORER_MSG.PREVIEW_UNAVAILABLE };
    }
    const templateId = parseTemplateIdFromAction(action);
    const href = buildAssemblyHostUrl(contentId, templateId);
    const open = ctx.openWindow ?? defaultOpenWindow;
    open(href, assemblyWindowName(contentId), ASSEMBLY_WINDOW_FEATURES);
    return { kind: "rest" };
}

/** Active Assembly Compare host (replaces the sys_Compare Data Flow app). */
async function handleAssemblyCompareAction(
  action: MenuAction,
  ctx: ActionDispatchContext,
  seen: DispatchSeen,
): Promise<ActionDispatchResult | undefined> {
  if (!isAssemblyCompareAction(action)) {
    return undefined;
  }
  const { item } = seen;
  if (!item || isFolder(item)) {
    return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_ITEM };
  }
  const contentId = parseExplorerContentId(item.id);
  if (contentId == null) {
    return { kind: "rest", messageKey: EXPLORER_MSG.PREVIEW_UNAVAILABLE };
  }
  const href = buildAssemblyCompareUrl(contentId, null, null, parseTemplateIdFromAction(action));
  const open = ctx.openWindow ?? defaultOpenWindow;
  open(href, assemblyCompareWindowName(contentId), ASSEMBLY_WINDOW_FEATURES);
  return { kind: "rest" };
}

/** Template-leaf preview location fetch. */
async function handleTemplatePreviewAction(action: MenuAction, ctx: ActionDispatchContext, seen: DispatchSeen)
: Promise<ActionDispatchResult | undefined> {
  const { item } = seen;
  const templateId = parseTemplateIdFromAction(action);
  if (!(templateId != null && item && !isFolder(item))) {
    return undefined;
  }
    const contentId = parseExplorerContentId(item.id);
    if (contentId == null) {
      return { kind: "rest", messageKey: EXPLORER_MSG.PREVIEW_UNAVAILABLE };
    }
    const fetchLoc = ctx.fetchPreview ?? fetchPreviewLocation;
    let loc: Awaited<ReturnType<typeof fetchPreviewLocation>>;
    try {
      loc = await fetchLoc(contentId, templateId);
    } catch {
      // A failed lookup (missing template, item not found, CXF 404) is a named
      // product outcome, never the raw HTTP status in the Explorer view (#8363).
      return { kind: "rest", messageKey: EXPLORER_MSG.PREVIEW_UNAVAILABLE };
    }
    const href = resolvePreviewHref(loc.previewUrl);
    if (!href.toLowerCase().includes("/assembler/render")) {
      return { kind: "rest", messageKey: EXPLORER_MSG.PREVIEW_UNAVAILABLE };
    }
    const open = ctx.openWindow ?? defaultOpenWindow;
    open(href, `percTemplatePreview_${contentId}`);
    return { kind: "rest" };
}

/** Raw assembler preview passthrough. */
async function handleAssemblerPreviewAction(action: MenuAction, ctx: ActionDispatchContext)
: Promise<ActionDispatchResult | undefined> {
  if (!(isAssemblerPreviewUrl(action.url))) {
    return undefined;
  }
    return openAssemblerPreviewForSelection(action, ctx);
}

/** Preview panel for preview-parent menus. */
async function handlePreviewPanelAction(action: MenuAction, ctx: ActionDispatchContext, seen: DispatchSeen)
: Promise<ActionDispatchResult | undefined> {
  const { name, item } = seen;
  if (!(PREVIEW_PARENT_NAMES.has(name) || name === "preview")) {
    return undefined;
  }
    if (!item || isFolder(item)) {
      return { kind: "rest", messageKey: EXPLORER_MSG.PREVIEW_UNAVAILABLE };
    }
    const preview = ctx.onPreview ?? openPreviewItem;
    await Promise.resolve(preview(item));
    return { kind: "rest" };
}

/** Data Flow URLs never navigate from the SPA. */
async function handleDataFlowAction(action: MenuAction)
: Promise<ActionDispatchResult | undefined> {
  if (!(isDataFlowActionUrl(action.url))) {
    return undefined;
  }
    return { kind: "unavailable", messageKey: EXPLORER_MSG.ACTION_UNAVAILABLE };
}

/** Branch handlers for dispatchAction, evaluated in order. */
const DISPATCH_BRANCHES: readonly DispatchBranch[] = [
  handleWorkflowAction,
  handleNewItemAction,
  handleEditorAction,
  handleSlotAction,
  handleUnavailableAction,
  handleLegacyFileAction,
  handleOpenAction,
  handlePropertiesAction,
  handleTranslateAction,
  handleWhereUsedAction,
  handleRevisionsAction,
  handleAuditTrailAction,
  handlePublishingHistoryAction,
  handleLifecycleAnalysisAction,
  handleRetiredAction,
  handleFlushCacheAction,
  handleNavResetAction,
  handleApproveIncrementalAction,
  handleUnapproveIncrementalAction,
  handleRemoveIncrementalAction,
  handleNewCopyAction,
  handleFolderLinkAction,
  handleUnlinkAction,
  handlePromotableVersionAction,
  handleCopyUrlAction,
  handleRestoreAction,
  handlePurgeAction,
  handlePublishNowAction,
  handleTakedownAction,
  handleStageAction,
  handleUnstageAction,
  handleScheduleAction,
  handleClearScheduleAction,
  handleCheckoutAction,
  handleCheckinAction,
  handleForceCheckinAction,
  handleAaPreviewAction,
  handleAssemblyCompareAction,
  handleTemplatePreviewAction,
  handleAssemblerPreviewAction,
  handlePreviewPanelAction,
  handleDataFlowAction,
];

export async function dispatchAction(
  action: MenuAction,
  ctx: ActionDispatchContext,
): Promise<ActionDispatchResult> {
  const seen: DispatchSeen = {
    kind: classifyAction(action),
    item: ctx.item ?? undefined,
    name: normalizeActionName(action.name),
  };
  for (const handle of DISPATCH_BRANCHES) {
    const result = await handle(action, ctx, seen);
    if (result) {
      return result;
    }
  }
  return { kind: "client" };
}

/** Names that add an existing item to the selected slot. */
const SLOT_ADD_NAMES = new Set(["slot_add", "paste_as_link_to_slot"]);

/** Arrange names that move the selected relationship. */
const SLOT_MOVE_DIRECTIONS = new Map<string, "UP" | "DOWN">([
  ["arrange_moveupleft", "UP"],
  ["arrange_movedownright", "DOWN"],
]);

/** Arrange names that retarget the selected relationship's slot/template. */
const SLOT_CHANGE_TEMPLATE_NAMES = new Set([
  "arrange_changetemplateslot",
  "change_template",
  "move_to_slot",
]);

function isSlotRelationshipActionName(name: string): boolean {
  return (
    name === "arrange_remove" ||
    SLOT_MOVE_DIRECTIONS.has(name) ||
    SLOT_CHANGE_TEMPLATE_NAMES.has(name)
  );
}

interface SlotAddSelection {
  dependentId: number | null;
  snippetTemplateId: number | null;
  folderId?: number;
}

/**
 * Resolve the dependent/template for a slot-add action. Returns null when
 * the picker was cancelled; a selection with null ids when no picker is
 * wired, which the caller maps to the needs-template result.
 */
async function resolveSlotAddSelection(
  name: string,
  action: MenuAction,
  ctx: ActionDispatchContext,
  slot: AssemblySlotContext,
): Promise<SlotAddSelection | null> {
  if (name === "paste_as_link_to_slot" && ctx.item && !isFolder(ctx.item)) {
    const templates = await fetchSlotAllowedTemplates(slot.slotId);
    return {
      dependentId: parseExplorerContentId(ctx.item.id),
      snippetTemplateId: templates[0]?.id ?? parseTemplateIdFromAction(action),
    };
  }
  if (!ctx.pickSlotDependent) {
    return { dependentId: null, snippetTemplateId: null };
  }
  const picked = await ctx.pickSlotDependent(slot);
  if (!picked) {
    return null;
  }
  return {
    dependentId: picked.contentId,
    snippetTemplateId: picked.templateId,
    folderId: picked.folderId,
  };
}

async function handleSlotAddAction(
  name: string,
  action: MenuAction,
  ctx: ActionDispatchContext,
  slot: AssemblySlotContext,
): Promise<ActionDispatchResult> {
  const selection = await resolveSlotAddSelection(name, action, ctx, slot);
  if (selection == null) {
    return { kind: "rest" };
  }
  const { dependentId, snippetTemplateId, folderId } = selection;
  if (
    dependentId == null ||
    dependentId <= 0 ||
    snippetTemplateId == null ||
    snippetTemplateId <= 0
  ) {
    return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_TEMPLATE };
  }
  const add = ctx.addToSlot ?? addSlotRelationship;
  await add({
    ownerId: slot.ownerId,
    dependentId,
    slotId: slot.slotId,
    templateId: snippetTemplateId,
    folderId,
  });
  return { kind: "rest", refresh: true };
}

async function handleSlotCreateAction(
  ctx: ActionDispatchContext,
  slot: AssemblySlotContext,
): Promise<ActionDispatchResult> {
  if (!ctx.pickSlotCreate) {
    return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_SLOT };
  }
  const picked = await ctx.pickSlotCreate(slot);
  if (!picked) {
    return { kind: "rest" };
  }
  if (!picked.contentType.trim() || !picked.folderPath.trim()) {
    return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_TYPE };
  }
  if (picked.snippetTemplateId <= 0) {
    return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_TEMPLATE };
  }
  const create = ctx.createItem ?? createEditorItem;
  const created = await create({
    contentType: picked.contentType,
    folderPath: picked.folderPath,
    templateId: picked.templateId,
  });
  const contentId = parseExplorerContentId(created.itemId);
  if (contentId == null) {
    return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_EDITOR_UNAVAILABLE };
  }
  const add = ctx.addToSlot ?? addSlotRelationship;
  await add({
    ownerId: slot.ownerId,
    dependentId: contentId,
    slotId: slot.slotId,
    templateId: picked.snippetTemplateId,
  });
  const open = ctx.openWindow ?? defaultOpenWindow;
  open(
    buildEditorHostUrl(contentId, "edit"),
    editorWindowName(contentId),
    EDITOR_WINDOW_FEATURES,
  );
  return { kind: "rest", refresh: true };
}

interface SlotChangeTemplateTarget {
  slotId: number;
  templateId: number;
}

/**
 * Resolve the target slot/template for a change-template arrange action.
 * Returns null when the picker was cancelled.
 */
async function resolveSlotChangeTemplateTarget(
  action: MenuAction,
  ctx: ActionDispatchContext,
  slot: AssemblySlotContext,
): Promise<SlotChangeTemplateTarget | null> {
  const fallback: SlotChangeTemplateTarget = {
    slotId: slot.slotId,
    templateId:
      parseTemplateIdFromAction(action) ?? slot.snippetTemplateId ?? 0,
  };
  if (!ctx.pickSlotTemplateSlot) {
    return fallback;
  }
  const picked = await ctx.pickSlotTemplateSlot(slot);
  if (!picked) {
    return null;
  }
  return { slotId: picked.slotId, templateId: picked.templateId };
}

async function handleSlotRelationshipAction(
  name: string,
  action: MenuAction,
  ctx: ActionDispatchContext,
  slot: AssemblySlotContext & { relationshipId: number },
): Promise<ActionDispatchResult> {
  if (name === "arrange_remove") {
    if (!(await dispatchConfirm(ctx, EXPLORER_MSG.CONFIRM_SLOT_REMOVE))) {
      return { kind: "rest" };
    }
    const remove = ctx.removeSlotRel ?? removeSlotRelationship;
    await remove(slot.relationshipId);
    return { kind: "rest", refresh: true };
  }
  const direction = SLOT_MOVE_DIRECTIONS.get(name);
  if (direction) {
    const move = ctx.moveSlotRel ?? moveSlotRelationship;
    await move(slot.relationshipId, direction);
    return { kind: "rest", refresh: true };
  }
  const target = await resolveSlotChangeTemplateTarget(action, ctx, slot);
  if (target == null) {
    return { kind: "rest" };
  }
  if (target.slotId <= 0 || target.templateId <= 0) {
    return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_TEMPLATE };
  }
  const change = ctx.changeSlotTemplate ?? changeSlotTemplateSlot;
  await change(slot.relationshipId, target.slotId, target.templateId);
  return { kind: "rest", refresh: true };
}

async function dispatchSlotAction(
  action: MenuAction,
  ctx: ActionDispatchContext,
): Promise<ActionDispatchResult> {
  const name = normalizeActionName(action.name);
  if (name === "arrange") {
    return { kind: "rest" };
  }
  const slot = ctx.slot;
  if (!slotContextHasSlot(slot)) {
    return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_NEEDS_SLOT };
  }
  if (SLOT_ADD_NAMES.has(name)) {
    return handleSlotAddAction(name, action, ctx, slot);
  }
  if (name === "slot_create") {
    return handleSlotCreateAction(ctx, slot);
  }
  if (isSlotRelationshipActionName(name)) {
    if (!slotContextHasRelationship(slot)) {
      return {
        kind: "rest",
        messageKey: EXPLORER_MSG.ACTION_NEEDS_RELATIONSHIP,
      };
    }
    return handleSlotRelationshipAction(name, action, ctx, slot);
  }
  return { kind: "rest", messageKey: EXPLORER_MSG.ACTION_UNAVAILABLE };
}
