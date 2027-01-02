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
 * ContentExplorerShell — product Explorer route shell (feature 992 + #2400).
 *
 * <p>Composes DCE-style top menu bar (Content / View / Help), folder tree,
 * Views catalog (My / Community / All / Other), detail list or view results,
 * reduced actions, server-driven action toolbar (with nested MENU
 * dropdowns and enablement filtering from {@code rest/actions}), item/folder
 * context menu, search panel, IA relationships panel, dependency viewer, and
 * display-format selector so the SPA route approaches Desktop Content Explorer
 * parity (#2400 / #2407 / #2731 / #2768 / #2769 / #2849 / #3116 / #3208).</p>
 */

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { formatApiError, isApiError } from "../api/client";
import {
  addSlotRelationship,
  changeSlotTemplateSlot,
  fetchSlotAllowedTemplates,
  fetchSlotAllowedTypes,
  fetchSlotCanvas,
  moveSlotRelationship,
  removeSlotRelationship,
} from "../api/contentExplorer/slotRelationshipApi";
import { ContentBrowser } from "../contentBrowser/ContentBrowser";
import type { AssemblySlotContext } from "../assembly/slotContext";
import { SlotChangeDialog } from "../assembly/SlotChangeDialog";
import { SlotCreateDialog } from "../assembly/SlotCreateDialog";
import {
  replaceSlotCreatePickerSession,
  settleSlotCreatePickerSession,
  type SlotCreatePick,
  type SlotCreatePickerSession,
} from "../assembly/slotCreatePick";
import {
  replaceSlotDependentPickerSession,
  resolveSlotDependentPick,
  settleSlotDependentPickerSession,
  type SlotDependentPick,
  type SlotDependentPickerSession,
} from "../assembly/slotDependentPick";
import {
  replaceSlotTemplateSlotPickerSession,
  settleSlotTemplateSlotPickerSession,
  slotsFromContext,
  type SlotTemplateSlotPick,
  type SlotTemplateSlotPickerSession,
} from "../assembly/slotTemplateSlotPick";
import { ASSEMBLY_MSG } from "../assembly/messages";
import { createEditorItem } from "../editor/itemCreateApi";
import {
  loadExplorerMenuCatalog,
  parseExplorerContentId,
} from "./menuCatalogLoad";
import {
  listExplorerFolderDisplayFormats,
  normalizeDisplayFormatColumns,
  type DisplayFormat,
} from "../api/contentExplorer/displayFormatsApi";
import {
  columnsToDisplayFormat,
  getExplorerListColumns,
  type ExplorerListColumns,
} from "../api/contentExplorer/listColumnsApi";
import { ExplorerListColumnsPanel } from "./ExplorerListColumnsPanel";
import {
  getItemWorkflowTransitions,
  transitionItem,
} from "../api/contentExplorer/itemWorkflowApi";
import {
  copyFolder,
  copyFolderItem,
  deleteFolderItem,
  deleteItem,
  findItemById,
  findItemByPath,
  moveFolder,
  moveFolderItem,
  purgeRecycledItem,
  restoreRecycledItem,
} from "../api/contentExplorer/pathApi";
import { bindExplorerPathItemId } from "../api/contentExplorer/pathItemId";
import { canOpenIaRelationships } from "./actionEnablement";
import {
  executeView as executeViewApi,
  listViews as listViewsApi,
} from "../api/contentExplorer/viewsApi";
import type {
  Clipboard,
  ClipboardItem,
  MenuAction,
  PSItemProperties,
  PSPathItem,
} from "../api/contentExplorer/types";
import type {
  ViewDef,
  ViewExecuteRequest,
  ViewExecuteResult,
} from "../api/developer/types";
import { useSpaBootstrapOptional } from "../app/bootstrap/BootstrapContext";
import type { SpaBootstrap } from "../app/bootstrap/types";
import { message } from "../i18n/message";
import {
  dispatchAction,
  findMenuParentName,
  purgeSelectedItem,
} from "./actionDispatch";
import {
  filterContextMenuActions,
  filterToolbarActions,
  isRecycledRow,
  withExplorerApproveIncrementalAction,
} from "./actionEnablement";
import { ActionToolbar } from "./ActionToolbar";
import { ClipboardPanel } from "./clipboard/ClipboardPanel";
import { EMPTY_CLIPBOARD, applyClipboardAdd } from "./clipboard/model";
import { toClipboardItem } from "./clipboard/toClipboardItem";
import { RecentPanel } from "./RecentPanel";
import { FavoritesPanel } from "./FavoritesPanel";
import {
  favoriteContentItemForRow,
  favoritePathItemForRow,
  favoriteRowsFromItems,
  isBookmarkableExplorerRow,
  type FavoritePageRow,
} from "./contentExplorerFavorites";
import {
  hasPendingBookmark,
  useBookmarks,
} from "../home/hooks/useBookmarks";
import {
  browserRecentStorage,
  dropRecentItem,
  loadRecentItems,
  persistRecentItems,
  recentItemKey,
  recordRecentItem,
  toRecentItem,
  type RecentEntry,
  type RecentItem,
} from "./recentItems";
import { ContextMenu } from "./ContextMenu";
import { clampContextMenuPosition } from "./contextMenuPosition";
import { TemplatePickerDialog } from "./TemplatePickerDialog";
import { ContentTypePickerDialog } from "./ContentTypePickerDialog";
import { PublishingHistoryDialog } from "./PublishingHistoryDialog";
import { ClearScheduledDatesDialog } from "./ClearScheduledDatesDialog";
import { ClearScheduledDatesMultiDialog } from "./ClearScheduledDatesMultiDialog";
import { SetWorkflowDialog } from "./SetWorkflowDialog";
import {
  describeSetWorkflowMultiSave,
  loadSetWorkflowCatalog,
  loadSetWorkflowMultiCatalog,
  saveSetWorkflow,
  saveSetWorkflowOnSelection,
  type SetWorkflowCatalog,
  type SetWorkflowMultiCatalog,
} from "./setItemWorkflow";
import type { ItemWorkflowChoice } from "../api/contentExplorer/itemWorkflowApi";
import { SetFolderWorkflowDialog } from "./SetFolderWorkflowDialog";
import {
  describeSetFolderWorkflowMultiSave,
  loadSetFolderWorkflowCatalog,
  loadSetFolderWorkflowMultiCatalog,
  saveSetFolderWorkflow,
  saveSetFolderWorkflowOnSelection,
  type SetFolderWorkflowCatalog,
  type SetFolderWorkflowMultiCatalog,
} from "./setFolderWorkflow";
import type { FolderWorkflowChoice } from "../api/contentExplorer/folderWorkflowApi";
import { SetFolderCommunityDialog } from "./SetFolderCommunityDialog";
import {
  describeSetFolderCommunityMultiSave,
  loadSetFolderCommunityCatalog,
  loadSetFolderCommunityMultiCatalog,
  saveSetFolderCommunity,
  saveSetFolderCommunityOnSelection,
  type SetFolderCommunityCatalog,
  type SetFolderCommunityMultiCatalog,
} from "./setFolderCommunity";
import type { FolderCommunityChoice } from "../api/contentExplorer/folderCommunityApi";
import { SetFolderLocaleDialog } from "./SetFolderLocaleDialog";
import {
  describeSetFolderLocaleMultiSave,
  loadSetFolderLocaleCatalog,
  loadSetFolderLocaleMultiCatalog,
  saveSetFolderLocale,
  saveSetFolderLocaleOnSelection,
  type SetFolderLocaleCatalog,
  type SetFolderLocaleMultiCatalog,
} from "./setFolderLocale";
import type { FolderLocaleChoice } from "../api/contentExplorer/folderLocaleApi";
import { SetFolderDisplayFormatDialog } from "./SetFolderDisplayFormatDialog";
import {
  describeSetFolderDisplayFormatMultiSave,
  loadSetFolderDisplayFormatCatalog,
  loadSetFolderDisplayFormatMultiCatalog,
  saveSetFolderDisplayFormat,
  saveSetFolderDisplayFormatOnSelection,
  type SetFolderDisplayFormatCatalog,
  type SetFolderDisplayFormatMultiCatalog,
} from "./setFolderDisplayFormat";
import type { FolderDisplayFormatChoice } from "../api/contentExplorer/folderDisplayFormatApi";
import { SetFolderAllowedSitesDialog } from "./SetFolderAllowedSitesDialog";
import {
  describeSetFolderAllowedSitesMultiSave,
  loadSetFolderAllowedSitesCatalog,
  loadSetFolderAllowedSitesMultiCatalog,
  saveSetFolderAllowedSites,
  saveSetFolderAllowedSitesOnSelection,
  type SetFolderAllowedSitesCatalog,
  type SetFolderAllowedSitesMultiCatalog,
} from "./setFolderAllowedSites";
import type { FolderAllowedSiteChoice } from "../api/contentExplorer/folderAllowedSitesApi";
import type { PSFolderProperties } from "../api/contentExplorer/types";
import { SetCommunityDialog } from "./SetCommunityDialog";
import {
  describeSetCommunityMultiSave,
  loadSetCommunityCatalog,
  loadSetCommunityMultiCatalog,
  saveSetCommunity,
  saveSetCommunityOnSelection,
  type SetCommunityCatalog,
  type SetCommunityMultiCatalog,
} from "./setItemCommunity";
import { ChangePageTemplateDialog } from "./ChangePageTemplateDialog";
import {
  loadChangePageTemplateCatalog,
  pageTemplateShownAfterSave,
  saveChangePageTemplate,
  type ChangePageTemplateCatalog,
} from "./changePageTemplate";
import type { ItemCommunityChoice } from "../api/contentExplorer/itemCommunityApi";
import { ScheduleDatesDialog } from "./ScheduleDatesDialog";
import { CheckinCommentDialog } from "./CheckinCommentDialog";
import type { ItemScheduleDates } from "./itemScheduleDates";
import {
  replaceSchedulePickerSession,
  settleSchedulePickerSession,
  type SchedulePickerSession,
} from "./schedulePickerSession";
import type { PageTemplateChoice } from "../editor/pageTemplates";
import {
  replaceTemplatePickerSession,
  settleTemplatePickerSession,
  type TemplatePickerSession,
} from "./templatePickerSession";
import {
  loadAllowedContentTypes,
  type ContentTypeChoice,
} from "./contentTypeChoices";
import {
  replaceContentTypePickerSession,
  settleContentTypePickerSession,
  type ContentTypePickerSession,
} from "./contentTypePickerSession";
import { resolveCurrentUserIdentities } from "./currentUserIdentities";
import { DetailList } from "./DetailList";
import {
  displayFormatOptionKey,
  resolvePathmanagementDisplayFormatId,
  toDetailDisplayFormat,
} from "./displayFormatMap";
import { ExplorerMenuBar } from "./ExplorerMenuBar";
import { ExplorerBreadcrumb } from "./ExplorerBreadcrumb";
import { ExplorerStatusBar } from "./ExplorerStatusBar";
import {
  type ExplorerMenuVisibilityState,
  filterMenuActionsByVisibility,
} from "./menuVisibility";
import {
  ExplorerTree,
  normalizeExplorerTreePathKey,
  parentExplorerTreePath,
} from "./ExplorerTree";
import { FolderSecurityPanel } from "./FolderSecurityPanel";
import { CheckoutOwnerPanel } from "./CheckoutOwnerPanel";
import {
  getItemIdentityBatch,
  toVisibilityCommunityId,
  toVisibilityIdentityFields,
} from "../api/contentExplorer/identityApi";
import { ItemPropertiesPanel } from "./ItemPropertiesPanel";
import { offerClearDisplayTitle } from "./setItemDisplayTitle";
import type { ExplorerMenuCommandId } from "./menuBarModel";
import { EXPLORER_MSG } from "./messages";
import { CopyDestinationPickerDialog } from "./CopyDestinationPickerDialog";
import { ExplorerAboutDialog } from "./ExplorerAboutDialog";
import { ExplorerConfirmDialog } from "./ExplorerConfirmDialog";
import { ExplorerPromptDialog } from "./ExplorerPromptDialog";
import { MoveDestinationPickerDialog } from "./MoveDestinationPickerDialog";
import { PurgeConfirmDialog } from "./PurgeConfirmDialog";
import { BulkPublishDialog } from "./BulkPublishDialog";
import { BulkStageDialog } from "./BulkStageDialog";
import { BulkTakedownDialog } from "./BulkTakedownDialog";
import { BulkWorkflowTransitionDialog } from "./BulkWorkflowTransitionDialog";
import { runBulkWorkflowBatch } from "./bulkWorkflowTransition";
import { TakedownConfirmDialog } from "./TakedownConfirmDialog";
import { RecycleConfirmDialog } from "./RecycleConfirmDialog";
import { RestoreConfirmDialog } from "./RestoreConfirmDialog";
import {
  copyCheckedItemsToFolder,
  formatMultiFolderCopyStatus,
  multiCopyOutcome,
  type MultiFolderCopyOutcome,
} from "./multiFolderCopy";
import {
  EXPLORER_DROP_ERROR_BACKGROUND,
  EXPLORER_DROP_STATUS_TEXT,
  EXPLORER_DROP_SUCCESS_BACKGROUND,
  EXPLORER_NEUTRAL_BACKGROUND,
  explorerUploadAssetTypeForFile,
  formatExplorerDropRejection,
  runExplorerDropCopy,
  runExplorerDropMove,
  runExplorerDropUpload,
  validateExplorerDrop,
  validateExplorerUploadTarget,
  type ExplorerDragItem,
} from "./explorerDragDrop";
import { uploadAssetFile } from "../api/dashboard/shellGadgetsApi";
import {
  formatMultiFolderMoveStatus,
  moveCheckedItemsToFolder,
  multiMoveOutcome,
  type MultiFolderMoveOutcome,
} from "./multiFolderMove";
import {
  formatMultiFolderRecycleStatus,
  multiRecycleOutcome,
  recycleCheckedItems,
  type MultiFolderRecycleOutcome,
} from "./multiFolderRecycle";
import {
  formatMultiSelectPurgeStatus,
  multiPurgeOutcome,
  purgeCheckedItems,
  type MultiSelectPurgeOutcome,
} from "./multiSelectPurge";
import {
  formatMultiSelectRestoreStatus,
  multiRestoreOutcome,
  restoreCheckedItems,
  type MultiSelectRestoreOutcome,
} from "./multiSelectRestore";
import { describeOpenItemUnavailable, openInEditor, openItemUnavailable } from "./openInEditor";
import {
  buildUrlPreviewDrawerModel,
  loadPreviewDrawerModel,
  type PreviewDrawerModel,
  type PreviewViewport,
} from "./previewDrawerModel";
import { PreviewDrawer } from "./PreviewDrawer";
import { openSnippetPreview } from "./snippetPreview";
import {
  ReducedActions,
  defaultReducedActionHandlers,
  type ReducedActionHandlers,
  type ReducedActionsHandle,
} from "./ReducedActions";
import {
  hasOpenExplorerModalDialog,
  isExplorerShellEditableTarget,
  resolveExplorerShellShortcut,
} from "./explorerShellShortcuts";
import { isCloneRenamePartialError } from "./cloneItemToFolder";
import { SearchPanel, type SearchPanelProps } from "./SearchPanel";
import { resolvePublishKind } from "./itemPublish";
import {
  EMPTY_SELECTION,
  canWrite,
  explorerMultiSelectKey,
  isFolder,
  isPageOrAssetContentType,
  sameExplorerItemId,
  type Selection,
} from "./selection";
import { isWorkflowEligibleItem } from "./workflowEligibility";
import { copySelectedFolderPath } from "./copyFolderPath";
import { copySelectedItemGuid } from "./copyItemGuid";
import { resolveMobilePreviewTarget } from "./mobilePreview";
import {
  isFolderIdLookupPath,
  parentExplorerPath,
  resolveFolderPathFromSelection,
} from "./folderPath";
import {
  resolveExplorerListPath,
  resolveExplorerSiteBrowsePath,
  resolveSiteNameFromSelection,
} from "./sitePath";
import {
  errorStateStyle,
  headerStyle,
  headerTitleStyle,
  navColumnStyle,
  shellStyle,
  shellStyleWithPanels,
  sidePanelsRegionStyle,
} from "./styles";
import { normalizedViewCatalog, viewKey, viewLabel } from "./viewCatalog";
import {
  EXPLORER_URL_SEARCH_DEBOUNCE_MS,
  isSearchOnlyExplorerUrlChange,
  serializeExplorerUrlState,
  type ExplorerPanelId,
  type ExplorerUrlState,
  type ExplorerUrlSync,
  type ExplorerUrlSyncMode,
} from "./explorerUrlState";
import {
  normalizeResultPageSize,
  normalizeResultSortColumn,
  normalizeResultSortDirection,
  type ResultSortDirection,
  type ResultSortState,
} from "./resultSortControls";
import {
  VIEW_RESULTS_PAGE_SIZE,
  ViewResultsPanel,
  type ViewRunStatus,
} from "./ViewResultsPanel";
import { viewSearchResultToPathItem } from "./viewSearchResultRows";
import { ViewsCatalogTree } from "./ViewsCatalogTree";
import { TranslationsPanel } from "./TranslationsPanel";
import { OpenTranslationVariantDialog } from "./OpenTranslationVariantDialog";
import { openTranslationVariantInEditor } from "./openTranslationVariantInEditor";
import { reserveEditorWindow } from "../editor/openEditorHost";
import {
  RevisionsPanel,
  type RevisionsPanelTab,
} from "./RevisionsPanel";
import { LifecycleAnalysisPanel } from "./LifecycleAnalysisPanel";
import { SiteRenamePanel } from "./SiteRenamePanel";
import { SiteCopyWizard } from "./wizards/SiteCopyWizard";
import { SiteCreateWizard } from "./wizards/SiteCreateWizard";
import { SubfolderCopyWizard } from "./wizards/SubfolderCopyWizard";
import {
  captureDialogOpener,
  useDialogEscape,
} from "../architecture/useDialogEscape";
import { RelationshipsView } from "./views/RelationshipsView";
import {
  DependencyViewer,
  type DependencyDetailTarget,
} from "./views/DependencyViewer";
import type { PSNodeRelationshipSummary } from "../api/contentExplorer/relationship";
import {
  buildWorkflowTransitionMenu,
  intersectWorkflowMenus,
  mergeWorkflowMenuActions,
} from "./workflowMenuActions";

/**
 * Bulk-confirm outcome shown in the shared live-region banners (#7037).
 * The helper modules only report run outcomes; dialog cancel resolves to
 * the neutral {@code "cancelled"} no-op announcement instead.
 */
export type BulkConfirmOutcome = "success" | "partial" | "none" | "cancelled";

/** Announced outcome stored by the bulk-confirm banners (#7037). */
export type BulkConfirmStatus = {
  text: string;
  outcome: BulkConfirmOutcome;
};

/**
 * Live-region presentation shared by the bulk-confirm banners: success and
 * the cancel no-op announce politely, per-item failures assertively.
 */
export function bulkConfirmLiveProps(outcome: BulkConfirmOutcome): {
  role: "status" | "alert";
  live: "polite" | "assertive";
  background: string;
} {
  if (outcome === "success" || outcome === "cancelled") {
    return {
      role: "status",
      live: "polite",
      background:
        outcome === "success"
          ? EXPLORER_DROP_SUCCESS_BACKGROUND
          : EXPLORER_NEUTRAL_BACKGROUND,
    };
  }
  return {
    role: "alert",
    live: "assertive",
    background: EXPLORER_DROP_ERROR_BACKGROUND,
  };
}

export interface ContentExplorerShellProps {
  /** Folder path to display on mount; defaults to product root. */
  initialPath?: string;
  /**
   * Optional router URL sync (#9849, parent #4530). When present the shell
   * seeds folder / view / search / open panels from the location and writes
   * navigation changes back (push for navigation, replace for typing).
   * Omitted for standalone renders and tests — state stays local.
   */
  urlSync?: ExplorerUrlSync;
  /** Override open behavior (default navigates to the editor). */
  onOpenItem?: (item: PSPathItem) => void;
  /** Override create-folder / rename / move / copy / delete handlers. */
  actionHandlers?: Partial<ReducedActionHandlers>;
  /**
   * Fired when a folder is activated. Allows the host to perform additional
   * work (analytics, deep-link handling, etc.) before the list refreshes.
   */
  onFolderActivated?: (path: string, folder: PSPathItem) => void;
  /** Test seam: override display-format catalog load. */
  loadDisplayFormats?: () => Promise<DisplayFormat[]>;
  /** Test seam: session column overlay for the current folder (#4722). */
  loadListColumns?: (folderPath: string) => Promise<ExplorerListColumns>;
  /** Test seam: override action menu load. */
  loadMenuActions?: (item: PSPathItem | null) => Promise<MenuAction[]>;
  /**
   * Test seam: override workflow-transition menu enrichment for a selected
   * content item (#2732). Default loads triggers via itemmanagement.
   * Return {@code null} to skip workflow group (folders / no triggers).
   */
  loadWorkflowMenuActions?: (
    item: PSPathItem | null,
  ) => Promise<MenuAction | null>;
  /**
   * Identities for folder ACL self-lockout (USER name + ROLE names).
   * When omitted, derived from SPA bootstrap ({@code userName}, admin/designer
   * flags). Tests inject an explicit list so lockout gates stay deterministic.
   */
  currentUserIdentities?: ReadonlyArray<string>;
  /**
   * Test seam: resolve a CMS folder id from a path for the security panel.
   * Default uses pathmanagement {@link findItemByPath}.
   */
  resolveFolderId?: (path: string) => Promise<string | undefined>;
  /**
   * Test seam: probe whether a recent entry still exists before re-opening
   * it (#6256). Default uses pathmanagement ({@code findItemById} with a
   * {@code findItemByPath} fallback — the id endpoint 500s on unknown ids
   * instead of 404). A 404 drops the entry; other failures keep it and
   * the open is attempted.
   */
  checkRecentItem?: (entry: RecentItem) => Promise<boolean>;
  /**
   * Test seam: execute a workflow transition. Default uses itemmanagement
   * {@code transitionWithComments}.
   */
  runWorkflowTransition?: (
    itemId: string,
    trigger: string,
    comment?: string,
  ) => Promise<void>;
  /**
   * Test seam: load consolidated relationship summary for DependencyViewer
   * (#2768). Default uses {@code fetchNodeSummary} via the viewer.
   */
  loadDependencySummary?: (
    itemId: string,
  ) => Promise<PSNodeRelationshipSummary>;
  /**
   * Test / host seam: free-text search transport for the product Search panel
   * (#2850 / #2407). Default {@link SearchPanel} → searchExtended.
   */
  search?: SearchPanelProps["search"];
  /**
   * Test / host seam: saved-search catalog for the product Search panel.
   * Default {@link SearchPanel} → listExplorerSavedSearches (includeViews).
   */
  listSavedSearches?: SearchPanelProps["listSavedSearches"];
  /**
   * Test / host seam: design-search execute for the product Search panel.
   * Default {@link SearchPanel} → executeSearch.
   */
  executeSavedSearch?: SearchPanelProps["executeSavedSearch"];
  /**
   * Test / host seam: Views catalog for the product tree (#3116).
   * Default {@link listViewsApi}.
   */
  listViews?: () => Promise<ViewDef[]>;
  /**
   * Test / host seam: V1 view execute ({@code POST /services/views/{id}/execute}).
   * Default {@link executeViewApi}.
   */
  executeView?: (
    idOrName: string,
    request?: ViewExecuteRequest | null,
  ) => Promise<ViewExecuteResult>;
  /**
   * Selected AA slot. Folder browse has none — slot add stays needs-slot.
   * Tests / AA hosts inject a slot so Explorer Slot_Add can open Content
   * Browser and POST {@code /services/assembly/slot-relationships}.
   */
  slot?: AssemblySlotContext | null;
  /** Test seam: persist a slot relationship after Content Browser pick. */
  addToSlot?: typeof addSlotRelationship;
  /** Test seam: remove a selected snippet relationship. */
  removeSlotRel?: typeof removeSlotRelationship;
  /** Test seam: move a selected snippet relationship. */
  moveSlotRel?: typeof moveSlotRelationship;
  /** Test seam: change template/slot for a selected snippet. */
  changeSlotTemplate?: typeof changeSlotTemplateSlot;
  /** Test seam: load AA canvas slots for the change-template picker. */
  loadSlotCanvas?: typeof fetchSlotCanvas;
  /** Test seam: allowed snippet templates for the selected slot. */
  loadSlotAllowedTemplates?: typeof fetchSlotAllowedTemplates;
  /** Test seam: allowed content types for slot create. */
  loadSlotAllowedTypes?: typeof fetchSlotAllowedTypes;
  /** Test seam: allowed content types when New Item host has no children. */
  loadContentTypes?: () => Promise<ContentTypeChoice[]>;
  /** Test seam: itemmanagement create before opening the React editor. */
  createItem?: typeof createEditorItem;
  /** Test seam: open spa.jsp?entry=editor after create. */
  openWindow?: (
    url: string,
    target?: string,
    features?: string,
  ) => Window | null;
}

type ContextMenuState = {
  actions: MenuAction[];
  x: number;
  y: number;
  /**
   * Catalog still loading (#6826). The popup mounts immediately with the
   * loading placeholder so right-click always answers, then swaps in the
   * loaded actions in place.
   */
  loading?: boolean;
  /**
   * Catalog failed to load (#6874). Renders the error text with Retry
   * instead of the empty-actions text; a retried load clears it.
   */
  loadError?: string | null;
  /** Row label for the popup accessible name (#6826). */
  label?: string;
  /**
   * Row the menu was opened for plus the pointer position (#6874). Retry
   * re-runs the same catalog load without changing the selection.
   */
  item?: PSPathItem | null;
  clientX?: number;
  clientY?: number;
} | null;

const sidePanelStyle: React.CSSProperties = {
  padding: 8,
  background: "#fcfcfc",
  borderBottom: "1px solid #eee",
};

const toolRowStyle: React.CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  gap: 8,
  alignItems: "center",
  marginTop: 6,
};

/**
 * Labeled chrome for the server-driven action catalog (#2972).
 * Always visible (even when empty / load-error) so test plans and operators
 * can identify the region next to Display format / reduced actions.
 */
const serverActionsRegionStyle: React.CSSProperties = {
  ...toolRowStyle,
  alignItems: "flex-start",
  border: "1px solid #e2e8f0",
  borderRadius: 4,
  padding: "6px 8px",
  background: "#f8fafc",
  maxHeight: 140,
  overflowY: "auto",
};

const serverActionsLabelStyle: React.CSSProperties = {
  flex: "0 0 auto",
  fontSize: 11,
  fontWeight: 600,
  color: "#475569",
  textTransform: "uppercase",
  letterSpacing: "0.03em",
  paddingTop: 6,
  minWidth: 96,
};

/**
 * Load the server action catalog for the current selection (#2849 / #2972 / #3379).
 *
 * <p>Always uses the cascading {@code GET /actions/find} tree scoped to
 * the SPA shell UI mode ({@code ?uiMode=}, #6619). Per-content-type
 * menus from {@code POST /actions/find/types} are merged under existing MENU
 * parents — they never replace the cascade (that replacement dumped children
 * as top-level toolbar buttons). Client-side visibility
 * ({@code filterMenuActionsByVisibility}, incl. the shell uiContext
 * claim) still shapes the merged tree, and desktop-only / surface
 * enablement is applied by the shell after load via
 * {@link filterToolbarActions} /
 * {@link filterContextMenuActions}.</p>
 */
async function defaultLoadMenuActions(
  item: PSPathItem | null,
): Promise<MenuAction[]> {
  return loadExplorerMenuCatalog(item);
}

/**
 * Load Workflow cascade from itemmanagement allowed transitions.
 * Returns {@code null} when the item is ineligible or has no triggers.
 */
async function defaultLoadWorkflowMenuActions(
  item: PSPathItem | null,
): Promise<MenuAction | null> {
  if (!isWorkflowEligibleItem(item)) {
    return null;
  }
  try {
    const state = await getItemWorkflowTransitions(String(item!.id));
    return buildWorkflowTransitionMenu(state?.transitionTriggers ?? [], {
      groupLabel: message(EXPLORER_MSG.WORKFLOW_MENU_LABEL),
      stateName: state?.stateName,
      commentRequiredTriggers: state?.commentRequiredTriggers,
    });
  } catch {
    // Non-fatal: keep server action menus without workflow group.
    return null;
  }
}

async function defaultRunWorkflowTransition(
  itemId: string,
  trigger: string,
  comment?: string,
): Promise<void> {
  await transitionItem(itemId, trigger, comment);
}

/** Stable default — module scope so useEffect deps do not refetch every render. */
async function defaultLoadDisplayFormats(): Promise<DisplayFormat[]> {
  return listExplorerFolderDisplayFormats();
}

/**
 * Default recent-entry existence probe (#6256). Reads pathmanagement with
 * zero new REST. The path read goes first: a 404 drops the entry and a 200
 * keeps it, and neither outcome writes a server ERROR log. The id read is
 * only the fallback for id-only entries (blank path): the id endpoint
 * answers unknown ids with HTTP 500
 * ({@code IllegalArgumentException: type cannot be null}) instead of 404 —
 * and that 500 lands in {@code server.log} as an ERROR — so the id read
 * must never run when a path probe already decided. A 404 id read drops;
 * any other id failure keeps the entry and the open is still attempted.
 */
export async function defaultCheckRecentItem(entry: RecentItem): Promise<boolean> {
  const id = (entry.id ?? "").trim();
  const path = (entry.path ?? "").trim();
  if (!id && !path) {
    return false;
  }
  if (path) {
    return (await probeRecentPath(path)) ?? true;
  }
  try {
    return hasProbeIdentity(await findItemById(id));
  } catch (err) {
    if (isApiError(err) && err.status === 404) {
      return false;
    }
    // Inconclusive (unknown ids 500 here): keep the entry and attempt open.
    return true;
  }
}

function hasProbeIdentity(found: PSPathItem | null | undefined): boolean {
  if (!found) {
    return false;
  }
  return Boolean((found.path ?? "").trim() || String(found.id ?? "").trim());
}

/**
 * Path-read probe: {@code true} exists, {@code false} 404-gone,
 * {@code null} inconclusive (transient failure — caller keeps the entry).
 */
async function probeRecentPath(path: string): Promise<boolean | null> {
  try {
    return hasProbeIdentity(await findItemByPath(path));
  } catch (err) {
    if (isApiError(err) && err.status === 404) {
      return false;
    }
    return null;
  }
}

async function defaultResolveFolderId(
  path: string,
): Promise<string | undefined> {
  if (!isFolderIdLookupPath(path)) {
    return undefined;
  }
  try {
    const item = await findItemByPath(path);
    return item?.id != null && String(item.id).length > 0
      ? String(item.id)
      : undefined;
  } catch {
    return undefined;
  }
}

function ExplorerBootstrapUnavailable(): React.ReactElement {
  return (
    <div
      data-testid="content-explorer-shell"
      role="alert"
      aria-live="assertive"
      style={errorStateStyle}
    >
      <p data-testid="explorer-bootstrap-unavailable" style={{ margin: 0 }}>
        {message(EXPLORER_MSG.BOOTSTRAP_UNAVAILABLE)}
      </p>
    </div>
  );
}

/**
 * Product Explorer entry. Reads bootstrap optionally so a missing
 * {@code BootstrapProvider} (legacy bridge remount) is an error state, not a
 * {@code useContext} throw (#3331).
 */
export function ContentExplorerShell(
  props: ContentExplorerShellProps,
): React.ReactElement {
  const bootstrap = useSpaBootstrapOptional();
  if (!bootstrap) {
    return <ExplorerBootstrapUnavailable />;
  }
  return <ContentExplorerShellInner {...props} bootstrap={bootstrap} />;
}

function ContentExplorerShellInner({
  initialPath = "/",
  urlSync,
  onOpenItem = openInEditor,
  actionHandlers,
  onFolderActivated,
  loadDisplayFormats = defaultLoadDisplayFormats,
  loadListColumns = getExplorerListColumns,
  loadMenuActions = defaultLoadMenuActions,
  loadWorkflowMenuActions = defaultLoadWorkflowMenuActions,
  currentUserIdentities: currentUserIdentitiesProp,
  resolveFolderId = defaultResolveFolderId,
  checkRecentItem,
  runWorkflowTransition = defaultRunWorkflowTransition,
  loadDependencySummary,
  search: searchTransport,
  listSavedSearches,
  executeSavedSearch,
  listViews = listViewsApi,
  executeView = executeViewApi,
  slot = null,
  addToSlot = addSlotRelationship,
  removeSlotRel = removeSlotRelationship,
  moveSlotRel = moveSlotRelationship,
  changeSlotTemplate = changeSlotTemplateSlot,
  loadSlotCanvas = fetchSlotCanvas,
  loadSlotAllowedTemplates = fetchSlotAllowedTemplates,
  loadSlotAllowedTypes = fetchSlotAllowedTypes,
  loadContentTypes = loadAllowedContentTypes,
  createItem = createEditorItem,
  openWindow,
  bootstrap,
}: ContentExplorerShellProps & { bootstrap: SpaBootstrap }): React.ReactElement {
  /**
   * URL deep-link seed (#9849, parent #4530). Only used for the initial
   * state values below; later location changes flow through the sync effects.
   */
  const initialUrlState = urlSync?.state;
  const hasInitialPanel = (panel: ExplorerPanelId): boolean =>
    initialUrlState?.panels.includes(panel) ?? false;
  const currentUserIdentities = useMemo(() => {
    if (currentUserIdentitiesProp) {
      return [...currentUserIdentitiesProp];
    }
    return resolveCurrentUserIdentities({
      userName: bootstrap.userName,
      isAdmin: bootstrap.isAdmin,
      isDesigner: bootstrap.isDesigner,
    });
  }, [
    currentUserIdentitiesProp,
    bootstrap.userName,
    bootstrap.isAdmin,
    bootstrap.isDesigner,
  ]);

  /**
   * Recent-items quick access (#6256 / parent #4530). Per-operator
   * localStorage, capped, client-side only — zero new REST. Folders are
   * included (browse affordance); activating a deleted entry drops it with
   * a status notice instead of an error.
   */
  const recentUserName = bootstrap.userName ?? null;
  /**
   * Favorites (My Pages bookmarks) in Explorer (#9824, parent #4530).
   * Reuses the Home bookmark hook over {@code item/mycontent} so stars stay
   * in sync with Home's My Bookmarks section. Pages only — folders are not
   * bookmarkable in this slice.
   */
  const {
    bookmarkItems: favoriteItems,
    loading: favoritesLoading,
    error: favoritesError,
    pendingIds: favoritePendingIds,
    isBookmarked: isFavorite,
    toggleBookmark: toggleFavorite,
    removeBookmark: removeFavorite,
  } = useBookmarks(true);
  const favoriteRows = useMemo(
    () => favoriteRowsFromItems(favoriteItems),
    [favoriteItems],
  );
  const [showFavorites, setShowFavorites] = useState(() =>
    hasInitialPanel("favorites"),
  );
  const [showRecent, setShowRecent] = useState(() =>
    hasInitialPanel("recent"),
  );
  const [recentNotice, setRecentNotice] = useState<string | null>(null);
  const [recentItems, setRecentItems] = useState<RecentEntry[]>(() =>
    loadRecentItems(browserRecentStorage(), recentUserName),
  );

  useEffect(() => {
    persistRecentItems(browserRecentStorage(), recentUserName, recentItems);
  }, [recentItems, recentUserName]);

  const recordRecentOpen = useCallback((item: PSPathItem | null | undefined) => {
    const recent = toRecentItem(item);
    if (!recent) {
      return;
    }
    setRecentItems((prev) => recordRecentItem(prev, recent));
  }, []);

  // Seed from the URL deep link / initialPath so refresh, shared links, and
  // the security/properties panel resolve a folder without a tree click
  // (#2410, #9849).
  const initialFolderPath = initialUrlState?.path ?? initialPath;
  /**
   * Mount-time tree root (#9849 erlang-fix P1). {@link ExplorerTree}
   * renders {@code initialPath} as its root, so the root stays the
   * deep-link folder captured at mount; feeding it the live URL path (or
   * a host recomputing {@code initialPath} per location change) re-rooted
   * the tree at every folder click, dropping the selected folder, its
   * ancestors, and its siblings. Folder selection itself still follows
   * the URL via {@code selection} / {@code selectedPath} below.
   */
  const [treeRootPath] = useState(() => initialFolderPath);
  const [selection, setSelection] = useState<Selection>(() =>
    initialFolderPath
      ? { folderPath: initialFolderPath, item: null }
      : EMPTY_SELECTION,
  );
  /**
   * Dispatch reads this so a row click that just set {@code selection.item}
   * is visible even if the toolbar still holds a stale callback (#3467).
   */
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const [error, setError] = useState<string | null>(null);
  const [viewRun, setViewRun] = useState<ViewRunStatus | null>(null);
  const [selectedViewKey, setSelectedViewKey] = useState<string | null>(null);
  /**
   * URL deep-link view restore (#9849): the {@code ?view=} key waiting for
   * the Views catalog before it can resolve to a {@link ViewDef} and run.
   */
  const [pendingUrlView, setPendingUrlView] = useState<string | null>(
    () => initialUrlState?.view ?? null,
  );
  /** Last Views catalog delivered by {@link ViewsCatalogTree}. */
  const [viewCatalog, setViewCatalog] = useState<ViewDef[] | null>(null);
  /** Search panel query mirrored to {@code ?search=} (#9849). */
  const [urlSearchQuery, setUrlSearchQuery] = useState<string>(
    () => initialUrlState?.search ?? "",
  );
  /**
   * Remote seed for {@link SearchPanel}'s {@code initialQuery}. Only changes
   * on external URL navigation (deep link / Back / Forward); typing updates
   * {@link urlSearchQuery} without feeding back into the panel, so edits
   * never re-execute the search.
   */
  const [searchPanelSeed, setSearchPanelSeed] = useState<string>(
    () => initialUrlState?.search ?? "",
  );
  /** Remount token forcing SearchPanel to re-seed after a URL restore. */
  const [searchPanelEpoch, setSearchPanelEpoch] = useState(0);
  // View result sort / page-size controls (#9713, parent #4530). Blank
  // sort column keeps the natural execute order and omits sort params.
  const [viewSortColumn, setViewSortColumn] = useState<string>("");
  const [viewSortOrder, setViewSortOrder] =
    useState<ResultSortDirection>("asc");
  const [viewPageSize, setViewPageSize] = useState<number>(
    VIEW_RESULTS_PAGE_SIZE,
  );
  const viewPageRef = useRef<{
    key: string;
    startIndex: number;
    results: ViewExecuteResult;
  } | null>(null);
  const [showSearch, setShowSearch] = useState(() =>
    hasInitialPanel("search"),
  );
  /**
   * Shell keyboard shortcut plumbing (#9714, parent #4530): the reduced
   * actions bar owns rename/delete dialogs, so the shell dispatches F2 /
   * Delete through its imperative handle. Ctrl+F / Cmd+F opens the search
   * panel and increments the focus request; the effect below focuses the
   * query input once it is mounted and consumes each request once.
   */
  const reducedActionsRef = useRef<ReducedActionsHandle | null>(null);
  const [focusSearchRequest, setFocusSearchRequest] = useState(0);
  const consumedFocusSearchRequest = useRef(0);
  const [showSecurity, setShowSecurity] = useState(() =>
    hasInitialPanel("security"),
  );
  const [showItemProperties, setShowItemProperties] = useState(() =>
    hasInitialPanel("properties"),
  );
  const [itemPropertiesReadOnly, setItemPropertiesReadOnly] = useState(false);
  const [showClipboard, setShowClipboard] = useState(() =>
    hasInitialPanel("clipboard"),
  );
  const [showTranslations, setShowTranslations] = useState(() =>
    hasInitialPanel("translations"),
  );
  const [variantPrompt, setVariantPrompt] = useState<{
    contentId: number;
    locale: string;
  } | null>(null);
  const [variantOpenBusy, setVariantOpenBusy] = useState(false);
  const [variantOpenError, setVariantOpenError] = useState<string | null>(
    null,
  );
  const [variantOpenNotice, setVariantOpenNotice] = useState<string | null>(
    null,
  );
  /** Content → Create Site wizard panel (#3002 / parent #2989). */
  const [showSiteCreate, setShowSiteCreate] = useState(false);
  /** Content → Site Copy wizard panel (#2767 / parent #2400). */
  const [showSiteCopy, setShowSiteCopy] = useState(false);
  const [showSiteRename, setShowSiteRename] = useState(false);
  /** Content → Subfolder Copy wizard panel (#2792 / parent #2400). */
  const [showSubfolderCopy, setShowSubfolderCopy] = useState(false);
  const [folderPathCopyNotice, setFolderPathCopyNotice] = useState<{
    kind: "success" | "error";
    path: string;
    text: string;
  } | null>(null);
  const [itemGuidCopyNotice, setItemGuidCopyNotice] = useState<{
    kind: "success" | "error";
    guid: string;
    reason: string;
    text: string;
  } | null>(null);
  const [setWorkflowNotice, setSetWorkflowNotice] = useState<{
    kind: "success" | "error";
    reason: string;
    workflowId: string;
    workflowName: string;
    text: string;
  } | null>(null);
  const [setWorkflowDialog, setSetWorkflowDialog] = useState<{
    itemId: string;
    currentId: string;
    choices: ItemWorkflowChoice[];
    busy: boolean;
    error: string;
    multi: boolean;
    targets: { itemId: string; name: string }[];
    skippedFolderNames: string[];
  } | null>(null);
  /** Workflow name painted on a row only after that item's change returns (#5155). */
  const [savedItemWorkflows, setSavedItemWorkflows] = useState<
    ReadonlyMap<string, { workflowId: string; workflowName: string }>
  >(() => new Map());
  const [setFolderWorkflowNotice, setSetFolderWorkflowNotice] = useState<{
    kind: "success" | "error";
    reason: string;
    workflowId: string;
    workflowName: string;
    text: string;
  } | null>(null);
  const [setFolderWorkflowDialog, setSetFolderWorkflowDialog] = useState<{
    folderId: string;
    currentId: string;
    choices: FolderWorkflowChoice[];
    props: PSFolderProperties;
    busy: boolean;
    error: string;
    multi: boolean;
    targets: { folderId: string; name: string }[];
    skippedPageNames: string[];
    skippedAssetNames: string[];
    skippedOtherNames: string[];
    noIdNames: string[];
  } | null>(null);
  /** Workflow name painted on a folder only after that folder's refresh (#5179). */
  const [savedFolderWorkflows, setSavedFolderWorkflows] = useState<
    ReadonlyMap<string, { workflowId: string; workflowName: string }>
  >(() => new Map());
  const [setFolderCommunityNotice, setSetFolderCommunityNotice] = useState<{
    kind: "success" | "error";
    reason: string;
    communityId: string;
    communityName: string;
    text: string;
  } | null>(null);
  const [setFolderCommunityDialog, setSetFolderCommunityDialog] = useState<{
    folderId: string;
    currentId: string;
    choices: FolderCommunityChoice[];
    props: PSFolderProperties;
    busy: boolean;
    error: string;
    multi: boolean;
    targets: { folderId: string; name: string }[];
    skippedPageNames: string[];
    skippedAssetNames: string[];
    skippedOtherNames: string[];
    noIdNames: string[];
  } | null>(null);
  /** Community name painted on a folder only after that folder's refresh (#5156). */
  const [savedFolderCommunities, setSavedFolderCommunities] = useState<
    ReadonlyMap<string, { communityId: string; communityName: string }>
  >(() => new Map());
  const [setFolderLocaleNotice, setSetFolderLocaleNotice] = useState<{
    kind: "success" | "error";
    reason: string;
    localeCode: string;
    localeName: string;
    text: string;
  } | null>(null);
  const [setFolderLocaleDialog, setSetFolderLocaleDialog] = useState<{
    folderId: string;
    currentCode: string;
    choices: FolderLocaleChoice[];
    props: PSFolderProperties;
    busy: boolean;
    error: string;
    multi: boolean;
    targets: { folderId: string; name: string }[];
    skippedPageNames: string[];
    skippedAssetNames: string[];
    skippedOtherNames: string[];
    noIdNames: string[];
  } | null>(null);
  /** Locale name painted on a folder only after that folder's refresh (#5157). */
  const [savedFolderLocales, setSavedFolderLocales] = useState<
    ReadonlyMap<string, { localeCode: string; localeName: string }>
  >(() => new Map());
  const [setFolderDisplayFormatNotice, setSetFolderDisplayFormatNotice] = useState<{
    kind: "success" | "error";
    reason: string;
    displayFormatId: string;
    displayFormatName: string;
    text: string;
  } | null>(null);
  const [setFolderDisplayFormatDialog, setSetFolderDisplayFormatDialog] = useState<{
    folderId: string;
    currentId: string;
    choices: FolderDisplayFormatChoice[];
    props: PSFolderProperties;
    busy: boolean;
    error: string;
    multi: boolean;
    targets: { folderId: string; name: string }[];
    skippedPageNames: string[];
    skippedAssetNames: string[];
    skippedOtherNames: string[];
    noIdNames: string[];
  } | null>(null);
  /** Format name painted on a folder only after that folder's refresh (#5180). */
  const [savedFolderDisplayFormats, setSavedFolderDisplayFormats] = useState<
    ReadonlyMap<string, { displayFormatId: string; displayFormatName: string }>
  >(() => new Map());
  const [setFolderAllowedSitesNotice, setSetFolderAllowedSitesNotice] = useState<{
    kind: "success" | "error";
    reason: string;
    allowedSites: string;
    allowedSiteNames: string;
    text: string;
  } | null>(null);
  const [setFolderAllowedSitesDialog, setSetFolderAllowedSitesDialog] = useState<{
    folderId: string;
    currentSites: string;
    choices: FolderAllowedSiteChoice[];
    props: PSFolderProperties;
    busy: boolean;
    error: string;
    multi: boolean;
    targets: { folderId: string; name: string }[];
    skippedPageNames: string[];
    skippedAssetNames: string[];
    skippedOtherNames: string[];
    noIdNames: string[];
  } | null>(null);
  /** Site list painted on a folder only after that folder's refresh (#5181). */
  const [savedFolderAllowedSites, setSavedFolderAllowedSites] = useState<
    ReadonlyMap<string, { allowedSites: string; allowedSiteNames: string; cleared: boolean }>
  >(() => new Map());
  const [mobilePreviewNotice, setMobilePreviewNotice] = useState<{
    kind: "opened" | "error";
    reason: string;
    url: string;
    text: string;
  } | null>(null);
  /** Embedded quick-preview drawer state (#9804). */
  const [previewDrawer, setPreviewDrawer] = useState<{
    model: PreviewDrawerModel;
    viewport: PreviewViewport;
  } | null>(null);
  const previewDrawerRequestRef = useRef(0);
  const [setCommunityNotice, setSetCommunityNotice] = useState<{
    kind: "success" | "error";
    reason: string;
    communityId: string;
    communityName: string;
    text: string;
  } | null>(null);
  const [setCommunityDialog, setSetCommunityDialog] = useState<{
    itemId: string;
    currentId: string;
    choices: ItemCommunityChoice[];
    busy: boolean;
    error: string;
    multi: boolean;
    targets: { itemId: string; name: string }[];
    skippedFolderNames: string[];
  } | null>(null);
  /** Community name painted on a row only after that item's change returns (#5133). */
  const [savedItemCommunities, setSavedItemCommunities] = useState<
    ReadonlyMap<string, { communityId: string; communityName: string }>
  >(() => new Map());
  const [changePageTemplateNotice, setChangePageTemplateNotice] = useState<{
    kind: "success" | "error";
    reason: string;
    templateId: string;
    templateName: string;
    text: string;
  } | null>(null);
  const [changePageTemplateDialog, setChangePageTemplateDialog] = useState<{
    itemId: string;
    currentId: string;
    choices: PageTemplateChoice[];
    busy: boolean;
    error: string;
  } | null>(null);
  /** Template name painted on a page only after changeTemplate returns (#5200). */
  const [savedPageTemplates, setSavedPageTemplates] = useState<
    ReadonlyMap<string, { templateId: string; templateName: string }>
  >(() => new Map());
  const dismissSubfolderCopy = useCallback(() => {
    setShowSubfolderCopy(false);
  }, []);
  const subfolderCopyPanelRef = useRef<HTMLElement | null>(null);
  const [showRelationships, setShowRelationships] = useState(() =>
    hasInitialPanel("relationships"),
  );
  const [showDependencies, setShowDependencies] = useState(() =>
    hasInitialPanel("dependencies"),
  );
  const [showRevisions, setShowRevisions] = useState(() =>
    hasInitialPanel("revisions"),
  );
  const [revisionsTab, setRevisionsTab] =
    useState<RevisionsPanelTab>("revisions");
  const [displayFormats, setDisplayFormats] = useState<DisplayFormat[]>([]);
  const [selectedFormatKey, setSelectedFormatKey] = useState<string>("");
  /** Session column overlay for the current folder (#4722). Empty = format/default. */
  const [sessionColumnSources, setSessionColumnSources] = useState<string[]>([]);
  /** Non-fatal display-format catalog failure — selector stays mounted (#3208). */
  const [displayFormatLoadError, setDisplayFormatLoadError] = useState<
    string | null
  >(null);
  const [menuActions, setMenuActions] = useState<MenuAction[]>([]);
  /** Non-fatal catalog load failure — chrome stays mounted (#2972). */
  const [menuLoadError, setMenuLoadError] = useState<string | null>(null);
  /**
   * Action-invoke failure (Publish Now HTTP 200 FORBIDDEN, etc.).
   * Catalog load uses {@code menuLoadError}; invoke uses this so
   * {@code explorer-server-actions-error} still mounts (#3451).
   */
  const [actionInvokeError, setActionInvokeError] = useState<string | null>(
    null,
  );
  /** Shown only after flush-cache returns ok. Cleared on cancel, error, or another action. */
  const [approvedIncrementalIds, setApprovedIncrementalIds] = useState<
    ReadonlySet<string>
  >(() => new Set());
  const [flushCacheStatus, setFlushCacheStatus] = useState<string | null>(
    null,
  );
  /**
   * Status bar operation feed (#6517). The dispatch funnel already
   * funnels every menu outcome through {@code flushCacheStatus}
   * (success text) and {@code actionInvokeError} (failure text), so
   * the footer mirrors the same strings the header banners show —
   * no second source of truth.
   */
  const statusBarOperation = useMemo(
    () =>
      actionInvokeError != null
        ? { kind: "error" as const, text: actionInvokeError }
        : flushCacheStatus != null
          ? { kind: "success" as const, text: flushCacheStatus }
          : null,
    [actionInvokeError, flushCacheStatus],
  );
  const [contextMenu, setContextMenu] = useState<ContextMenuState>(null);
  const [slotPickerOpen, setSlotPickerOpen] = useState(false);
  const slotPickerRef = useRef<SlotDependentPickerSession | null>(null);
  const [slotCreatePickerOpen, setSlotCreatePickerOpen] = useState(false);
  const slotCreatePickerRef = useRef<SlotCreatePickerSession | null>(null);
  const [slotTemplatePickerOpen, setSlotTemplatePickerOpen] = useState(false);
  const slotTemplatePickerRef = useRef<SlotTemplateSlotPickerSession | null>(
    null,
  );
  const [contentTypePicker, setContentTypePicker] =
    useState<ContentTypePickerSession | null>(null);
  const contentTypePickerRef = useRef<ContentTypePickerSession | null>(null);
  const [templatePicker, setTemplatePicker] =
    useState<TemplatePickerSession | null>(null);
  const templatePickerRef = useRef<TemplatePickerSession | null>(null);
  const [schedulePicker, setSchedulePicker] =
    useState<SchedulePickerSession | null>(null);
  const schedulePickerRef = useRef<SchedulePickerSession | null>(null);
  const [clearScheduleItem, setClearScheduleItem] = useState<PSPathItem | null>(
    null,
  );
  const clearScheduleResolveRef = useRef<((cleared: boolean) => void) | null>(
    null,
  );
  /** Invoking control testid for clear-schedule focus return (#6998). */
  const clearScheduleOpenerRef = useRef<string | null>(null);
  /**
   * Accessible multi-select clear-dates confirm request (#7633, parent
   * #4530). Resolved by the dialog with true only on confirm; cancel /
   * Escape resolves false and nothing is cleared. Conditionally-rendered
   * dialogs unmount on close, so {@code useDialogEscape} cannot restore
   * focus for them — {@code finishClearScheduleMulti} re-focuses the
   * invoking control by testid (mirrors {@code finishTakedown}, #6996).
   */
  const [clearScheduleMultiRequest, setClearScheduleMultiRequest] = useState<{
    items: PSPathItem[];
    openerTestId: string | null;
    resolve: (confirmed: boolean) => void;
  } | null>(null);
  const [checkinCommentOpen, setCheckinCommentOpen] = useState(false);
  const checkinCommentResolveRef = useRef<((comment: string | null) => void) | null>(
    null,
  );
  /** Pending workflow-comment prompt (#8765); label only, resolver in the ref. */
  const [workflowCommentRequest, setWorkflowCommentRequest] = useState<{
    label: string;
  } | null>(null);
  const workflowCommentResolveRef = useRef<
    ((comment: string | null) => void) | null
  >(null);
  /** Bumped only after a successful single-item check-in (#5199). */
  const [checkoutOwnerReload, setCheckoutOwnerReload] = useState(0);
  /**
   * Visibility-identity facts for the selected row (#6783). Resolved via
   * {@code POST /rest/explorer/identity/batch} so Workbench hide-rules
   * whose facts are not on {@code PSPathItem} rows can evaluate.
   * {@code null} means unknown — the evaluator stays permissive.
   */
  const [identityFields, setIdentityFields] =
    useState<Partial<ExplorerMenuVisibilityState> | null>(null);
  /** Named identity-load failure; menus stay fully visible while set. */
  const [identityError, setIdentityError] = useState<string | null>(null);
  /** Bumped by the identity-error Retry button. */
  const [identityReload, setIdentityReload] = useState(0);
  const [publishingHistoryItem, setPublishingHistoryItem] =
    useState<PSPathItem | null>(null);
  /** Native lifecycle panel selection (#8116, parent #4530). */
  const [showLifecycleAnalysis, setShowLifecycleAnalysis] = useState(() =>
    hasInitialPanel("lifecycle"),
  );
  /**
   * Monotonic generation for context-menu loads. Rapid right-clicks on
   * different rows race two async IIFEs; only the latest generation may
   * call setContextMenu (avoids stale workflow menus at the first item's XY).
   */
  const contextMenuRequestIdRef = useRef(0);
  /**
   * Row that opened the server context menu (#6864, parent #6826). Captured
   * from {@code document.activeElement} at menu-open time so Escape /
   * invoke close can return focus to the invoking tree / detail row instead
   * of stranding keyboard operators on {@code <body>}. Cleared on close.
   */
  const contextMenuInvokerRef = useRef<HTMLElement | null>(null);
  const [listEpoch, setListEpoch] = useState(0);
  /**
   * Folder-mutation epoch for {@link ExplorerTree} only. Must not reuse
   * {@code listEpoch} — paste, site/subfolder copy, translations, revision
   * restore, and generic action refresh bump the detail list without
   * shotgun-reloading every expanded tree node (#3645 review).
   */
  const [folderTreeEpoch, setFolderTreeEpoch] = useState(0);
  const [multiSelectedIds, setMultiSelectedIds] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );
  const [multiSelectedItems, setMultiSelectedItems] = useState<
    ReadonlyMap<string, PSPathItem>
  >(() => new Map<string, PSPathItem>());
  /**
   * Folder row count for the status bar (#6517). Fed by
   * {@code DetailList#onRowCountChange}; null while nothing is loaded.
   */
  const [folderRowCount, setFolderRowCount] = useState<number | null>(null);
  const multiSelectedItemsRef = useRef(multiSelectedItems);
  multiSelectedItemsRef.current = multiSelectedItems;
  /**
   * Workbench visibility environment for menu filtering (#6517, audited
   * #6618, shell-mode claim #6619). Only client-known facts are supplied;
   * everything else stays {@code undefined} so the evaluator stays
   * permissive (see {@code menuVisibility}). Evaluated today:
   * multi-select, roles, locale, row access band, the SPA shell
   * uiContext claim (menus scoped exclusively to other Workbench modes
   * hide), plus the selected-row identity resolved via
   * {@code POST /rest/explorer/identity/batch} (#6783: checkout status,
   * content/object/workflow/community ids; #9666: assignment type and
   * publishable type). Absent facts stay permissive: client context is
   * never supplied, and assignment/publishable stay undefined when the
   * server cannot resolve them (no workflow/state) — not a silent
   * ignore.
   */
  const menuVisibilityState = useMemo<ExplorerMenuVisibilityState>(
    () => ({
      multiSelected: multiSelectedIds.size > 1,
      userName: bootstrap.userName,
      userRoles: currentUserIdentities,
      locale: bootstrap.locale,
      accessLevel: selection.item?.accessLevel ?? undefined,
      checkoutStatus: identityFields?.checkoutStatus ?? undefined,
      contentTypeId: identityFields?.contentTypeId ?? undefined,
      objectType: identityFields?.objectType ?? undefined,
      assignmentType: identityFields?.assignmentType ?? undefined,
      workflowId: identityFields?.workflowId ?? undefined,
      publishableType: identityFields?.publishableType ?? undefined,
      communityId: identityFields?.communityId ?? undefined,
    }),
    [
      multiSelectedIds,
      bootstrap.userName,
      bootstrap.locale,
      currentUserIdentities,
      selection.item,
      identityFields,
    ],
  );
  /**
   * Resolve visibility identity for the selected page/asset row (#6783).
   * Keeps the page/asset gate even though {@code CheckoutOwnerPanel} now
   * uses the wider workflow-eligibility gate (#6838): identity feeds menu
   * visibility, the owner line follows the checkout trio. Failures are
   * non-fatal: the error names the row and menus stay fully visible until
   * Retry succeeds.
   */
  useEffect(() => {
    const gated =
      selection.item && isPageOrAssetContentType(selection.item)
        ? selection.item
        : null;
    const rowId = gated?.id?.trim() ? String(gated.id).trim() : "";
    if (!rowId) {
      setIdentityFields(null);
      setIdentityError(null);
      return;
    }
    let cancelled = false;
    setIdentityError(null);
    void (async () => {
      try {
        const [record] = await getItemIdentityBatch([rowId]);
        if (cancelled) return;
        if (record == null) {
          setIdentityFields(null);
          return;
        }
        setIdentityFields({
          ...toVisibilityIdentityFields(record),
          communityId: toVisibilityCommunityId(record),
        });
      } catch (err: unknown) {
        if (cancelled) return;
        // Permissive: keep menus fully visible, name the failure.
        setIdentityFields(null);
        setIdentityError(
          err instanceof Error && err.message
            ? err.message
            : message(EXPLORER_MSG.IDENTITY_LOAD_ERROR),
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selection.item, identityReload]);
  const [multiCopyOpen, setMultiCopyOpen] = useState(false);
  const [multiCopyStatus, setMultiCopyStatus] = useState<{
    text: string;
    outcome: MultiFolderCopyOutcome;
  } | null>(null);
  const [multiMoveOpen, setMultiMoveOpen] = useState(false);
  const [multiMoveStatus, setMultiMoveStatus] = useState<{
    text: string;
    outcome: MultiFolderMoveOutcome;
  } | null>(null);
  /**
   * Drag-and-drop operation report (#8110). One live region for item
   * move/copy drops and OS file upload drops; success announces
   * politely, rejections and partial failures assertively.
   */
  const [dropStatus, setDropStatus] = useState<{
    text: string;
    outcome: "success" | "partial" | "none";
  } | null>(null);
  const [multiRecycleOpen, setMultiRecycleOpen] = useState(false);
  const [multiRecycleStatus, setMultiRecycleStatus] = useState<{
    text: string;
    outcome: MultiFolderRecycleOutcome | "cancelled";
  } | null>(null);
  const [multiPurgeOpen, setMultiPurgeOpen] = useState(false);
  const [multiPurgeStatus, setMultiPurgeStatus] = useState<{
    text: string;
    outcome: MultiSelectPurgeOutcome | "cancelled";
  } | null>(null);
  const [multiRestoreOpen, setMultiRestoreOpen] = useState(false);
  const [multiRestoreStatus, setMultiRestoreStatus] = useState<{
    text: string;
    outcome: MultiSelectRestoreOutcome | "cancelled";
  } | null>(null);
  /**
   * Bulk Stage / Remove-from-Staging dialog request (#6469). Resolved by
   * the dialog; dispatch refreshes the list when the report ran with
   * staged/removed rows. The invoking control testid is kept so focus
   * returns to it when the conditionally-rendered dialog unmounts (#6997).
   */
  const [bulkStageRequest, setBulkStageRequest] = useState<{
    mode: "stage" | "unstage";
    items: PSPathItem[];
    openerTestId: string | null;
    resolve: (outcome: { ran: boolean; refresh: boolean } | null) => void;
  } | null>(null);
  /**
   * Bulk Stage / Remove-from-Staging cancel no-op announcement (#7037).
   * The in-dialog report already announces run outcomes; only a cancel
   * before the run lands here so screen readers hear the no-op.
   */
  const [bulkStageStatus, setBulkStageStatus] = useState<{
    text: string;
    mode: "stage" | "unstage";
  } | null>(null);
  /**
   * Bulk workflow-transition dialog request (#7526, parent #4530).
   * Resolved by the dialog; dispatch refreshes the list when the report
   * ran with transitioned rows. The invoking control testid is kept so
   * focus returns to it when the conditionally-rendered dialog unmounts.
   */
  const [bulkWorkflowRequest, setBulkWorkflowRequest] = useState<{
    trigger: string;
    items: PSPathItem[];
    commentRequired: boolean;
    openerTestId: string | null;
    resolve: (outcome: { ran: boolean; refresh: boolean } | null) => void;
  } | null>(null);
  /**
   * Bulk workflow-transition cancel no-op announcement. The in-dialog
   * report already announces run outcomes; only a cancel before the run
   * lands here so screen readers hear the no-op.
   */
  const [bulkWorkflowStatus, setBulkWorkflowStatus] = useState<string | null>(
    null,
  );
  /**
   * Bulk Take Down dialog request (#7741, parent #4530). Resolved by the
   * dialog; dispatch refreshes the list when the report ran with
   * taken-down rows. The invoking control testid is kept so focus
   * returns to it when the conditionally-rendered dialog unmounts (#6997).
   */
  const [bulkTakedownRequest, setBulkTakedownRequest] = useState<{
    items: PSPathItem[];
    openerTestId: string | null;
    resolve: (outcome: { ran: boolean; refresh: boolean } | null) => void;
  } | null>(null);
  /**
   * Bulk Take Down cancel no-op announcement (#7741). The in-dialog
   * report already announces run outcomes; only a cancel before the run
   * lands here so screen readers hear the no-op.
   */
  const [bulkTakedownStatus, setBulkTakedownStatus] = useState<string | null>(
    null,
  );
  /**
   * Bulk Publish Now dialog request (#9850, parent #4530). Resolved by
   * the dialog; dispatch refreshes the list when the report ran with
   * published rows. The invoking control testid is kept so focus returns
   * to it when the conditionally-rendered dialog unmounts (#6997).
   */
  const [bulkPublishRequest, setBulkPublishRequest] = useState<{
    items: PSPathItem[];
    openerTestId: string | null;
    resolve: (outcome: { ran: boolean; refresh: boolean } | null) => void;
  } | null>(null);
  /**
   * Bulk Publish Now cancel no-op announcement (#9850). The in-dialog
   * report already announces run outcomes; only a cancel before the run
   * lands here so screen readers hear the no-op.
   */
  const [bulkPublishStatus, setBulkPublishStatus] = useState<string | null>(
    null,
  );
  /**
   * Invoking-control testid for the boolean bulk-confirm dialogs
   * (recycle / purge / restore, #7037). The dialogs unmount on close, so
   * the opener is re-queried by testid like {@code finishTakedown} (#6996)
   * instead of relying on the hook's element capture alone.
   */
  const bulkConfirmOpenerRef = useRef<string | null>(null);
  /**
   * Accessible Take Down confirm request (#6996, parent #4530). Resolved by
   * the dialog with true only on confirm; cancel / Escape resolves false
   * and nothing is taken down. Conditionally-rendered dialogs unmount on
   * close, so {@code useDialogEscape} cannot restore focus for them —
   * {@code finishTakedown} re-focuses the invoking control by testid.
   */
  const [takedownRequest, setTakedownRequest] = useState<{
    items: PSPathItem[];
    linkedPaths: string[];
    skippedFolders: string[];
    openerTestId: string | null;
    resolve: (confirmed: boolean) => void;
  } | null>(null);
  /**
   * Generic in-app confirm request (#8764, parent #4530). Supplied to
   * action dispatch (and copy-folder-path) in place of the native browser
   * confirm; resolves true only on confirm, cancel / Escape resolves false.
   * The body may arrive as a TMX key or pre-resolved text — {@code message()}
   * handles both, matching the previous wiring.
   */
  const [nativeConfirmRequest, setNativeConfirmRequest] = useState<{
    body: string;
    resolve: (confirmed: boolean) => void;
  } | null>(null);
  const confirmViaDialog = useCallback((body: string): Promise<boolean> => {
    captureDialogOpener(document.activeElement);
    return new Promise<boolean>((resolve) => {
      // A second confirm while one is open resolves the displaced request
      // false so its dispatcher never hangs awaiting an unmounted dialog.
      setNativeConfirmRequest((current) => {
        current?.resolve(false);
        return { body: message(body), resolve };
      });
    });
  }, []);
  const finishNativeConfirm = useCallback(
    (confirmed: boolean) => {
      setNativeConfirmRequest((current) => {
        current?.resolve(confirmed);
        return null;
      });
    },
    [],
  );
  /** Help → About in-app modal (#8764), replacing the native alert. */
  const [showAbout, setShowAbout] = useState(false);
  const [clipboard, setClipboardState] = useState<Clipboard>(EMPTY_CLIPBOARD);
  const [clipboardMode, setClipboardMode] = useState<"copy" | "cut">("copy");
  /** Folder content id for security/properties (resolved from selection or path). */
  const [securityFolderId, setSecurityFolderId] = useState<string | undefined>(
    undefined,
  );

  const handleRefreshList = useCallback(() => {
    setListEpoch((n) => n + 1);
    setError(null);
    setActionInvokeError(null);
  }, []);

  const handleRefreshFolderTree = useCallback(() => {
    setFolderTreeEpoch((n) => n + 1);
  }, []);

  const handleRefreshListAndTree = useCallback(() => {
    handleRefreshList();
    handleRefreshFolderTree();
  }, [handleRefreshList, handleRefreshFolderTree]);

  /**
   * In-explorer item drop (#8110). Validates the target (self /
   * descendant / read-only rejection with accessible feedback), then
   * routes to the existing move or copy transports. Modifier-key drops
   * copy; plain drops move. Refreshes list + tree when anything landed.
   */
  const handleDropItems = useCallback(
    (
      items: ExplorerDragItem[],
      targetPath: string,
      copy: boolean,
      targetAccessLevel?: string | null,
    ) => {
      const target = (targetPath ?? "").trim();
      const validation = validateExplorerDrop(items, {
        targetPath: target,
        targetAccessLevel,
        copy,
      });
      if (!validation.ok) {
        setDropStatus({
          text: formatExplorerDropRejection(validation.reason, target, copy),
          outcome: "none",
        });
        return;
      }
      if (copy) {
        void runExplorerDropCopy(
          items,
          target,
          {
            copyItem: (sourcePath, targetFolderPath) =>
              copyFolderItem({ sourcePath, targetPath: targetFolderPath }),
            copyFolder: (sourcePath, targetFolderPath) =>
              copyFolder({ sourcePath, targetPath: targetFolderPath }),
          },
        ).then(
          (result) => {
            setDropStatus({
              text: formatMultiFolderCopyStatus(result, target),
              outcome: multiCopyOutcome(result),
            });
            if (result.copiedNames.length > 0) {
              handleRefreshListAndTree();
            }
          },
          (err: unknown) => {
            setDropStatus({
              text: formatApiError(err, message(EXPLORER_MSG.DROP_INVALID_EMPTY)),
              outcome: "none",
            });
          },
        );
        return;
      }
      void runExplorerDropMove(
        items,
        target,
        {
          moveItem: (sourcePath, targetFolderPath) =>
            moveFolderItem({ sourcePath, targetPath: targetFolderPath }),
          moveFolder: (sourcePath, targetFolderPath) =>
            moveFolder({ sourcePath, targetPath: targetFolderPath }),
        },
      ).then(
        (result) => {
          setDropStatus({
            text: formatMultiFolderMoveStatus(result, target),
            outcome: multiMoveOutcome(result),
          });
          if (result.movedNames.length > 0) {
            handleRefreshListAndTree();
          }
        },
        (err: unknown) => {
          setDropStatus({
            text: formatApiError(err, message(EXPLORER_MSG.DROP_INVALID_EMPTY)),
            outcome: "none",
          });
        },
      );
    },
    [handleRefreshListAndTree],
  );

  /**
   * OS file drop (#8110). Uploads each file into the target folder via
   * the bulk-upload transport; 403 / 404 / 409 failures are named per
   * file and a partial batch never reads as success.
   */
  const handleDropFiles = useCallback(
    (
      files: File[],
      targetPath: string,
      targetAccessLevel?: string | null,
    ) => {
      const target = (targetPath ?? "").trim();
      const uploadValidation = validateExplorerUploadTarget({
        targetPath: target,
        targetAccessLevel,
      });
      if (!uploadValidation.ok || files.length === 0) {
        setDropStatus({
          text: formatExplorerDropRejection(
            uploadValidation.ok ? "empty" : uploadValidation.reason,
            target,
          ),
          outcome: "none",
        });
        return;
      }
      void runExplorerDropUpload(files, target, (file, folder) =>
        uploadAssetFile({
          file,
          folder,
          assetType: explorerUploadAssetTypeForFile(file),
        }),
      ).then(
        (result) => {
          setDropStatus({ text: result.text, outcome: result.outcome });
          if (result.outcome !== "none") {
            handleRefreshListAndTree();
          }
        },
        (err: unknown) => {
          setDropStatus({
            text: formatApiError(err, message(EXPLORER_MSG.DROP_INVALID_EMPTY)),
            outcome: "none",
          });
        },
      );
    },
    [handleRefreshListAndTree],
  );

  const stockReducedHandlers = useMemo(() => defaultReducedActionHandlers(), []);

  /**
   * Open the embedded quick-preview drawer for a selection (#9804). Captures
   * the triggering control first so Escape / Close restores focus to it.
   */
  const openPreviewDrawer = async (
    item: PSPathItem,
    viewport: PreviewViewport = "desktop",
    opener?: HTMLElement | null,
  ): Promise<void> => {
    const requestId = previewDrawerRequestRef.current + 1;
    previewDrawerRequestRef.current = requestId;
    captureDialogOpener(opener ?? document.activeElement);
    const model = await loadPreviewDrawerModel(item);
    if (previewDrawerRequestRef.current !== requestId) {
      return;
    }
    setPreviewDrawer({ model, viewport });
  };

  const handlers: ReducedActionHandlers = {
    ...stockReducedHandlers,
    ...actionHandlers,
    // Product Rename must refresh list + tree after pathmanagement succeeds
    // so operators see the new name without View → Refresh (#3645).
    onRename: async (item, newName) => {
      const impl = actionHandlers?.onRename ?? stockReducedHandlers.onRename;
      await impl(item, newName);
      handleRefreshListAndTree();
    },
    onOpen: (item) => {
      // Opening an item appends to recents (dedupe, cap, folders included).
      if (isFolder(item)) {
        recordRecentOpen(item);
        const folderPath =
          resolveExplorerListPath(item, item.path) ?? item.path;
        setSelection({ folderPath, item: null });
        return;
      }
      // Rows with neither an id nor a path cannot reach the editor at
      // all — surface the failed-summary copy instead of silently
      // no-opening or recording an unopenable recent (#6596).
      if (openItemUnavailable(item)) {
        const msg = describeOpenItemUnavailable();
        setError(msg);
        setActionInvokeError(msg);
        return;
      }
      recordRecentOpen(item);
      onOpenItem(item);
    },
    // Product default: embedded quick-preview drawer (#2733 / #9804). Hosts
    // may still override via actionHandlers.onPreview.
    onPreview:
      actionHandlers?.onPreview ??
      (async (item, opener) => {
        await openPreviewDrawer(item, "desktop", opener ?? null);
      }),
    // Product Create Folder must refresh list + tree after pathmanagement
    // succeeds so operators see the new name without View → Refresh (#3640).
    onCreateFolder: async (parent, name) => {
      const impl =
        actionHandlers?.onCreateFolder ?? stockReducedHandlers.onCreateFolder;
      await impl(parent, name);
      handleRefreshListAndTree();
    },
    onCreatePage: async (parent, name, contentType) => {
      const impl =
        actionHandlers?.onCreatePage ?? stockReducedHandlers.onCreatePage;
      if (!impl) {
        return;
      }
      await impl(parent, name, contentType);
      handleRefreshList();
    },
    onCreateAsset: async (parent, name, contentType) => {
      const impl =
        actionHandlers?.onCreateAsset ?? stockReducedHandlers.onCreateAsset;
      if (!impl) {
        return;
      }
      await impl(parent, name, contentType);
      handleRefreshList();
    },
    // Product Delete must recycle via pathmanagement deleteFolder (flag off)
    // and refresh list + tree so the name disappears without View → Refresh
    // (#3646). Clear the deleted row so Delete does not stay armed.
    onDelete: async (item) => {
      const impl = actionHandlers?.onDelete ?? stockReducedHandlers.onDelete;
      await impl(item);
      setSelection((prev) => {
        const deleted = normalizeExplorerTreePathKey(item.path);
        const deletedFolder = normalizeExplorerTreePathKey(
          item.folderPath ?? item.path,
        );
        const selectedRow = normalizeExplorerTreePathKey(prev.item?.path);
        const currentFolder = normalizeExplorerTreePathKey(prev.folderPath);
        const deletingOpenFolder =
          currentFolder !== "/" &&
          (currentFolder === deleted || currentFolder === deletedFolder);
        return {
          folderPath: deletingOpenFolder
            ? parentExplorerTreePath(prev.folderPath) ?? prev.folderPath
            : prev.folderPath,
          item: deleted && selectedRow === deleted ? null : prev.item,
        };
      });
      // #3645 split folderTreeEpoch from the list epoch; list-only refresh
      // would leave the deleted name in the tree. ExplorerTree also reloads
      // the parent node keyed by finder path when selectedPath is a
      // repository folderPath (#3653).
      handleRefreshListAndTree();
    },
    // Product Copy (flag off) POSTs public REST copy/folder for folders and
    // copy/item for pages/files/assets, then opens the destination so the
    // copy appears without View → Refresh (#3647 / #3656).
    onCopy: async (item, targetPath) => {
      const impl = actionHandlers?.onCopy ?? stockReducedHandlers.onCopy;
      await impl(item, targetPath);
      const dest = String(targetPath || "").trim();
      if (dest) {
        setSelection({ folderPath: dest, item: null });
      }
      // Same split-epoch as Delete/Rename: dest list + dest tree children.
      handleRefreshListAndTree();
    },
    // Product Clone (flag off) copies then renames inside the destination,
    // then refreshes list+tree so the clone appears without View →
    // Refresh. Unlike Copy it never navigates: the open folder stays put
    // and only the destination row status refreshes (#7527). A rename-step
    // partial failure (#7551) still refreshes — the server-persisted
    // generated-name copy must become visible — then rethrows so the
    // dialog shows the partial message with its rename-only retry.
    onClone: async (item, targetPath, newName) => {
      const impl = actionHandlers?.onClone ?? stockReducedHandlers.onClone;
      try {
        await impl(item, targetPath, newName);
      } catch (err) {
        if (isCloneRenamePartialError(err)) {
          handleRefreshListAndTree();
        }
        throw err;
      }
      handleRefreshListAndTree();
    },
    // Product Move (flag off) POSTs pathmanagement moveItem, then opens the
    // destination and bumps list+tree epochs so source drops the folder and
    // dest shows it without View → Refresh (#3655).
    onMove: async (item, targetPath) => {
      const impl = actionHandlers?.onMove ?? stockReducedHandlers.onMove;
      await impl(item, targetPath);
      const dest = String(targetPath || "").trim();
      if (dest) {
        setSelection({ folderPath: dest, item: null });
      }
      handleRefreshListAndTree();
    },
    onRestore: async (item, targetFolderPath) => {
      const impl = actionHandlers?.onRestore ?? stockReducedHandlers.onRestore;
      await impl(item, targetFolderPath);
      setSelection((prev) => ({
        folderPath: prev.folderPath,
        item: null,
      }));
      handleRefreshListAndTree();
    },
    onRestoreChecked: () => {
      if (multiSelectedItemsRef.current.size >= 2) {
        openBulkConfirm("restore");
      }
    },
    onPurge: async (item) => {
      const impl = actionHandlers?.onPurge ?? stockReducedHandlers.onPurge;
      await impl(item);
      setSelection((prev) => ({
        folderPath: prev.folderPath,
        item: null,
      }));
      handleRefreshListAndTree();
    },
    onPurgeChecked: () => {
      if (multiSelectedItemsRef.current.size >= 2) {
        openBulkConfirm("purge");
      }
    },
    onEmptyRecycle: async () => {
      const impl =
        actionHandlers?.onEmptyRecycle ?? stockReducedHandlers.onEmptyRecycle;
      await impl();
      setSelection((prev) => ({
        folderPath: prev.folderPath,
        item: null,
      }));
      handleRefreshListAndTree();
    },
  };
  // Always true for product shell (built-in openPreviewItem); override still counts.
  const hasPreviewHandler = true;

  useEffect(() => {
    let cancelled = false;
    loadDisplayFormats()
      .then((list) => {
        if (cancelled) return;
        setDisplayFormats(list ?? []);
        setDisplayFormatLoadError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        // Non-fatal: list still works with default columns; surface chrome.
        setDisplayFormats([]);
        setDisplayFormatLoadError(
          err instanceof Error && err.message
            ? err.message
            : message(EXPLORER_MSG.DISPLAY_FORMAT_LOAD_ERROR),
        );
        console.warn(
          "[ContentExplorerShell] display formats load failed",
          err instanceof Error ? err.message : String(err),
        );
      });
    return () => {
      cancelled = true;
    };
  }, [loadDisplayFormats]);

  useEffect(() => {
    let cancelled = false;
    const path = selection.folderPath;
    if (!path) {
      setSessionColumnSources([]);
      return;
    }
    loadListColumns(path)
      .then((saved) => {
        if (cancelled) return;
        setSessionColumnSources(saved.columns ?? []);
      })
      .catch(() => {
        if (!cancelled) setSessionColumnSources([]);
      });
    return () => {
      cancelled = true;
    };
  }, [selection.folderPath, loadListColumns]);

  useEffect(() => {
    let cancelled = false;
    async function loadMenus(): Promise<void> {
      try {
        const base = await loadMenuActions(selection.item);
        if (cancelled) return;
        let workflow: MenuAction | null = null;
        try {
          const checked = Array.from(multiSelectedItems.values());
          if (checked.length >= 2) {
            const eligible = checked.filter((row) => isWorkflowEligibleItem(row));
            const loaded = await Promise.all(
              eligible.map(async (row) => {
                try {
                  return await loadWorkflowMenuActions(row);
                } catch {
                  return null;
                }
              }),
            );
            workflow = intersectWorkflowMenus(loaded, {
              groupLabel: message(EXPLORER_MSG.WORKFLOW_MENU_LABEL),
            });
          } else {
            workflow = await loadWorkflowMenuActions(selection.item);
          }
        } catch {
          workflow = null;
        }
        if (cancelled) return;
        // Toolbar surface: drop desktop-only URLs and CONTEXTMENU roots (#2849).
        const merged = mergeWorkflowMenuActions(base ?? [], workflow);
        // Workbench visibility first (#6517): configured hide-rules shape
        // the toolbar before surface/enablement filtering does.
        const visible = filterMenuActionsByVisibility(
          merged,
          menuVisibilityState,
        );
        setMenuActions(
          withExplorerApproveIncrementalAction(
            filterToolbarActions(
              visible,
              undefined,
              selection.item,
              bootstrap.isAdmin === true,
            ),
          ),
        );
        setMenuLoadError(null);
      } catch (err: unknown) {
        if (cancelled) return;
        // Keep toolbar chrome mounted; surface a non-fatal message (#2972).
        setMenuActions([]);
        setMenuLoadError(
          err instanceof Error && err.message
            ? err.message
            : message(EXPLORER_MSG.SERVER_ACTIONS_LOAD_ERROR),
        );
        console.warn(
          "[ContentExplorerShell] server actions load failed",
          err instanceof Error ? err.message : String(err),
        );
      }
    }
    void loadMenus();
    return () => {
      cancelled = true;
    };
  }, [
    selection.item,
    multiSelectedItems,
    loadMenuActions,
    loadWorkflowMenuActions,
    listEpoch,
    bootstrap.isAdmin,
    menuVisibilityState,
  ]);

  const selectedFormat = useMemo(() => {
    if (!selectedFormatKey) return null;
    return (
      displayFormats.find(
        (df) => displayFormatOptionKey(df) === selectedFormatKey,
      ) ?? null
    );
  }, [displayFormats, selectedFormatKey]);

  const detailDisplayFormat = useMemo(() => {
    if (sessionColumnSources.length > 0) {
      return toDetailDisplayFormat(columnsToDisplayFormat(sessionColumnSources));
    }
    if (!selectedFormat) return undefined;
    return toDetailDisplayFormat(
      normalizeDisplayFormatColumns(selectedFormat.columns),
    );
  }, [selectedFormat, sessionColumnSources]);

  const displayFormatId = selectedFormat
    ? resolvePathmanagementDisplayFormatId(selectedFormat) || null
    : null;

  const handleSelectFolder = useCallback(
    (path: string, folder: PSPathItem | null) => {
      setSelection({
        // Site roots list Pages chrome so a REST-listed page is previewable
        // after the tree click (#3696). Nested folders keep their own path.
        folderPath: resolveExplorerSiteBrowsePath(folder, path) ?? path,
        item: null,
      });
      // Reset multi-select when the folder changes: stale ids are not
      // present in the new list so the checkbox column would otherwise
      // show phantom selections until the next user click.
      setMultiSelectedIds(new Set<string>());
      setMultiSelectedItems(new Map<string, PSPathItem>());
      setContextMenu(null);
      setViewRun(null);
      setSelectedViewKey(null);
      setPendingUrlView(null);
      setShowSubfolderCopy(false);
      if (folder) onFolderActivated?.(path, folder);
    },
    [onFolderActivated],
  );

  const handleActivate = useCallback(
    (path: string, folder: PSPathItem) => {
      setSelection({
        folderPath: resolveExplorerListPath(folder, path) ?? path,
        item: null,
      });
      setMultiSelectedIds(new Set<string>());
      setMultiSelectedItems(new Map<string, PSPathItem>());
      setContextMenu(null);
      setViewRun(null);
      setSelectedViewKey(null);
      setPendingUrlView(null);
      setShowSubfolderCopy(false);
      onFolderActivated?.(path, folder);
    },
    [onFolderActivated],
  );

  /**
   * Breadcrumb wayfinding navigation (#6468 / parent #4530). Crumb paths
   * are already shell browse paths (ancestors of the open folder), so the
   * selection resets directly like a tree activation without a fresh
   * site-browse resolve.
   */
  const handleBreadcrumbNavigate = useCallback((path: string) => {
    setSelection({ folderPath: path, item: null });
    setMultiSelectedIds(new Set<string>());
    setMultiSelectedItems(new Map<string, PSPathItem>());
    setContextMenu(null);
    setViewRun(null);
    setSelectedViewKey(null);
    setPendingUrlView(null);
    setShowSubfolderCopy(false);
  }, []);

  const handleSelectItem = useCallback((item: PSPathItem) => {
    const bound = bindExplorerPathItemId(item);
    setSelection((prev) => ({ ...prev, item: bound }));
    setShowSubfolderCopy(false);
    // List rows that omit id / use a slug still resolve via path so
    // View → Relationships and View → Dependencies can mount
    // (#3546 / #2778 / #3571).
    if (
      isFolder(bound) ||
      parseExplorerContentId(bound.id) != null ||
      !isFolderIdLookupPath(bound.path)
    ) {
      return;
    }
    void findItemByPath(bound.path)
      .then((resolved) => {
        const next = bindExplorerPathItemId({
          ...bound,
          ...resolved,
          id: resolved.id ?? bound.id,
          path: bound.path || resolved.path,
        });
        if (parseExplorerContentId(next.id) == null) {
          return;
        }
        setSelection((prev) => {
          if (prev.item == null) {
            return prev;
          }
          const sameRow =
            sameExplorerItemId(prev.item.id, bound.id) ||
            (Boolean(prev.item.path) && prev.item.path === bound.path);
          return sameRow ? { ...prev, item: next } : prev;
        });
      })
      .catch(() => {
        // Keep the list row; relationships stays hint if id never binds.
      });
  }, []);

  const handleActivateItem = useCallback(
    (item: PSPathItem) => {
      handlers.onOpen(item);
    },
    [handlers],
  );

  const handleToggleSelectItem = useCallback(
    (item: PSPathItem, next: boolean) => {
      const id = explorerMultiSelectKey(item);
      if (id == null) return;
      setMultiSelectedIds((prev) => {
        const nextSet = new Set(prev);
        if (next) nextSet.add(id);
        else nextSet.delete(id);
        return nextSet;
      });
      setMultiSelectedItems((prev) => {
        const nextMap = new Map(prev);
        if (next) nextMap.set(id, item);
        else nextMap.delete(id);
        return nextMap;
      });
    },
    [],
  );

  const handleActionError = useCallback((msg: string) => {
    setError(msg);
    setActionInvokeError(msg);
  }, []);

  const handleAddToClipboard = useCallback(() => {
    if (multiSelectedItems.size === 0 && multiSelectedIds.size === 0) return;
    const items: ClipboardItem[] = [];
    for (const item of multiSelectedItems.values()) {
      const clipboard = toClipboardItem(item);
      if (clipboard == null) continue;
      items.push(clipboard);
    }
    // Empty mapped set is a no-op (keep staged items). Opening the
    // panel still happens so View → Clipboard stays checked.
    setClipboardState((prev) => applyClipboardAdd(prev, clipboardMode, items));
    // Always mount the panel after Add so View → Clipboard is checked.
    // Clicking the View toggle after this would hide an already-open panel.
    setShowClipboard(true);
  }, [multiSelectedItems, multiSelectedIds, clipboardMode]);

  const handleClearClipboard = useCallback(() => {
    setClipboardState(EMPTY_CLIPBOARD);
    setMultiSelectedIds(new Set<string>());
    setMultiSelectedItems(new Map<string, PSPathItem>());
  }, []);

  const handleItemContextMenu = useCallback(
    (item: PSPathItem, clientX: number, clientY: number) => {
      setSelection((prev) => ({ ...prev, item }));
      const requestId = ++contextMenuRequestIdRef.current;
      // Record the invoking row (#6864) before the popup steals focus —
      // Escape / invoke close restores focus here. A Retry re-open fires
      // from inside the popup, so keep the original row invoker then.
      const opener = document.activeElement;
      if (
        !(opener instanceof HTMLElement) ||
        opener.closest?.('[data-testid="explorer-context-menu-anchor"]') ==
          null
      ) {
        contextMenuInvokerRef.current =
          opener instanceof HTMLElement ? opener : null;
      }
      // Mount the popup immediately with the loading placeholder so
      // right-click always answers (#6826); the loaded catalog swaps in
      // below. Stale generations (rapid right-clicks) never render.
      const pos = clampContextMenuPosition(clientX, clientY, {
        width: window.innerWidth,
        height: window.innerHeight,
      });
      const label = item.title ?? item.name ?? item.path;
      setContextMenu({
        actions: [],
        x: pos.x,
        y: pos.y,
        loading: true,
        label,
        item,
        clientX,
        clientY,
        loadError: null,
      });
      void (async () => {
        try {
          const base = await loadMenuActions(item);
          if (requestId !== contextMenuRequestIdRef.current) return;
          let workflow: MenuAction | null = null;
          try {
            workflow = await loadWorkflowMenuActions(item);
          } catch {
            workflow = null;
          }
          if (requestId !== contextMenuRequestIdRef.current) return;
          // Context-menu surface: keep CONTEXTMENU roots; drop desktop-only (#2849).
          const merged = mergeWorkflowMenuActions(base ?? [], workflow);
          // Workbench visibility shapes the popup the same way it shapes
          // the toolbar (#6517); the right-clicked row supplies access.
          const visible = filterMenuActionsByVisibility(merged, {
            ...menuVisibilityState,
            accessLevel: item.accessLevel ?? undefined,
          });
          setContextMenu({
            actions: withExplorerApproveIncrementalAction(
              filterContextMenuActions(
                visible,
                undefined,
                item,
                bootstrap.isAdmin === true,
              ),
            ),
            x: pos.x,
            y: pos.y,
            label,
            item,
            clientX,
            clientY,
            loadError: null,
          });
        } catch {
          if (requestId !== contextMenuRequestIdRef.current) return;
          // A failed catalog load is an error with Retry — never the
          // empty-catalog text (#6874).
          setContextMenu({
            actions: [],
            x: pos.x,
            y: pos.y,
            label,
            item,
            clientX,
            clientY,
            loadError: message(EXPLORER_MSG.CONTEXT_MENU_LOAD_FAILED),
          });
        }
      })();
    },
    [loadMenuActions, loadWorkflowMenuActions, bootstrap.isAdmin, menuVisibilityState],
  );

  /**
   * Close the server context menu and return focus to the invoking row
   * (#6864, parent #6826). Without this, Escape / invoke close drops focus
   * to {@code <body>} and keyboard operators lose their place in the tree
   * or detail list. A detached invoker (row unmounted by a refresh) is
   * left alone. Action invokes that open dialogs focus into the dialog
   * afterwards via the dialog focus trap, so restoring first keeps the
   * dialog-opener chain intact (dialog close returns here).
   */
  const closeContextMenu = useCallback(() => {
    setContextMenu(null);
    const invoker = contextMenuInvokerRef.current;
    contextMenuInvokerRef.current = null;
    if (
      invoker &&
      typeof invoker.focus === "function" &&
      document.contains(invoker)
    ) {
      invoker.focus({ preventScroll: true });
    }
  }, []);

  /**
   * Error-state Retry (#6874, same pattern as the checkout-owner Retry in
   * #6871): re-runs the catalog load for the row the menu was opened for
   * without changing the selection. A repeated failure keeps the error;
   * the popup returns focus to Retry (see ContextMenu).
   */
  const handleContextMenuRetry = useCallback(() => {
    if (!contextMenu || contextMenu.item == null) return;
    handleItemContextMenu(
      contextMenu.item,
      contextMenu.clientX ?? contextMenu.x,
      contextMenu.clientY ?? contextMenu.y,
    );
  }, [contextMenu, handleItemContextMenu]);

  /**
   * Tree folder right-click / keyboard open (#6826): select the folder
   * (folderPath so the list follows, like a left click) and open the
   * server catalog menu scoped to that folder — the same popup the
   * detail list offers for rows.
   */
  const handleTreeFolderContextMenu = useCallback(
    (folder: PSPathItem, clientX: number, clientY: number) => {
      handleSelectFolder(folder.path, folder);
      handleItemContextMenu(folder, clientX, clientY);
    },
    [handleSelectFolder, handleItemContextMenu],
  );

  const pickContentType = useCallback((types: ContentTypeChoice[]) => {
    return new Promise<string | null>((resolve) => {
      const session = { types, resolve };
      contentTypePickerRef.current = replaceContentTypePickerSession(
        contentTypePickerRef.current,
        session,
      );
      setContentTypePicker(session);
    });
  }, []);

  const finishContentTypePicker = useCallback((name: string | null) => {
    const current = contentTypePickerRef.current;
    contentTypePickerRef.current = null;
    setContentTypePicker(null);
    settleContentTypePickerSession(current, name);
  }, []);

  const pickPageTemplate = useCallback((templates: PageTemplateChoice[]) => {
    return new Promise<string | null>((resolve) => {
      const session = { templates, resolve };
      templatePickerRef.current = replaceTemplatePickerSession(
        templatePickerRef.current,
        session,
      );
      setTemplatePicker(session);
    });
  }, []);

  const finishTemplatePicker = useCallback((id: string | null) => {
    const current = templatePickerRef.current;
    templatePickerRef.current = null;
    setTemplatePicker(null);
    settleTemplatePickerSession(current, id);
  }, []);

  const pickScheduleDates = useCallback(
    (
      _item: PSPathItem,
      current: ItemScheduleDates,
      options?: { applyCount: number },
    ) => {
      return new Promise<ItemScheduleDates | null>((resolve) => {
        const opener = document.activeElement;
        captureDialogOpener(opener);
        const session = {
          current,
          applyCount: options?.applyCount ?? 1,
          openerTestId:
            opener instanceof HTMLElement
              ? opener.getAttribute("data-testid")
              : null,
          resolve,
        };
        schedulePickerRef.current = replaceSchedulePickerSession(
          schedulePickerRef.current,
          session,
        );
        setSchedulePicker(session);
      });
    },
    [],
  );

  const confirmBulkStage = useCallback(
    (args: { mode: "stage" | "unstage"; items: readonly PSPathItem[] }) => {
      return new Promise<{ ran: boolean; refresh: boolean } | null>(
        (resolve) => {
          const previous = bulkStageRequest;
          const opener = document.activeElement;
          captureDialogOpener(opener);
          const openerTestId =
            opener instanceof HTMLElement
              ? opener.getAttribute("data-testid")
              : null;
          setBulkStageStatus(null);
          setBulkStageRequest({
            mode: args.mode,
            items: Array.from(args.items),
            openerTestId,
            resolve,
          });
          if (previous) {
            previous.resolve(null);
          }
        },
      );
    },
    [bulkStageRequest],
  );

  const finishBulkStage = useCallback(
    (outcome: { ran: boolean; refresh: boolean }) => {
      const current = bulkStageRequest;
      setBulkStageRequest(null);
      if (current) {
        current.resolve(outcome);
      }
      // A cancel before the run announces the no-op (#7037). Report-close
      // stays silent: the in-dialog summary already announced the run.
      if (!outcome.ran && current) {
        setBulkStageStatus({
          text: message(
            current.mode === "stage"
              ? EXPLORER_MSG.BULK_STAGE_CANCELLED
              : EXPLORER_MSG.BULK_UNSTAGE_CANCELLED,
          ),
          mode: current.mode,
        });
      }
      // The dialog unmounts on close, so focus would otherwise be lost to
      // the body. Return it to the invoking control when it is still shown.
      if (current?.openerTestId) {
        const next = document.querySelector(
          `[data-testid="${CSS.escape(current.openerTestId)}"]`,
        );
        if (next instanceof HTMLElement) {
          next.focus();
        }
      }
    },
    [bulkStageRequest],
  );

  const confirmBulkTakedown = useCallback(
    (args: { items: readonly PSPathItem[] }) => {
      return new Promise<{ ran: boolean; refresh: boolean } | null>(
        (resolve) => {
          const previous = bulkTakedownRequest;
          const opener = document.activeElement;
          captureDialogOpener(opener);
          const openerTestId =
            opener instanceof HTMLElement
              ? opener.getAttribute("data-testid")
              : null;
          setBulkTakedownStatus(null);
          setBulkTakedownRequest({
            items: Array.from(args.items),
            openerTestId,
            resolve,
          });
          if (previous) {
            previous.resolve(null);
          }
        },
      );
    },
    [bulkTakedownRequest],
  );

  const finishBulkTakedown = useCallback(
    (outcome: { ran: boolean; refresh: boolean }) => {
      const current = bulkTakedownRequest;
      setBulkTakedownRequest(null);
      if (current) {
        current.resolve(outcome);
      }
      // A cancel before the run announces the no-op (#7037). Report-close
      // stays silent: the in-dialog summary already announced the run.
      if (!outcome.ran && current) {
        setBulkTakedownStatus(
          message(EXPLORER_MSG.BULK_TAKEDOWN_CANCELLED),
        );
      }
      // The dialog unmounts on close, so focus would otherwise be lost to
      // the body. Return it to the invoking control when it is still shown.
      if (current?.openerTestId) {
        const next = document.querySelector(
          `[data-testid="${CSS.escape(current.openerTestId)}"]`,
        );
        if (next instanceof HTMLElement) {
          next.focus();
        }
      }
    },
    [bulkTakedownRequest],
  );

  const confirmBulkPublish = useCallback(
    (args: { items: readonly PSPathItem[] }) => {
      return new Promise<{ ran: boolean; refresh: boolean } | null>(
        (resolve) => {
          const previous = bulkPublishRequest;
          const opener = document.activeElement;
          captureDialogOpener(opener);
          const openerTestId =
            opener instanceof HTMLElement
              ? opener.getAttribute("data-testid")
              : null;
          setBulkPublishStatus(null);
          setBulkPublishRequest({
            items: Array.from(args.items),
            openerTestId,
            resolve,
          });
          if (previous) {
            previous.resolve(null);
          }
        },
      );
    },
    [bulkPublishRequest],
  );

  const finishBulkPublish = useCallback(
    (outcome: { ran: boolean; refresh: boolean }) => {
      const current = bulkPublishRequest;
      setBulkPublishRequest(null);
      if (current) {
        current.resolve(outcome);
      }
      // A cancel before the run announces the no-op (#9850). Report-close
      // stays silent: the in-dialog summary already announced the run.
      if (!outcome.ran && current) {
        setBulkPublishStatus(message(EXPLORER_MSG.BULK_PUBLISH_CANCELLED));
      }
      // The dialog unmounts on close, so focus would otherwise be lost to
      // the body. Return it to the invoking control when it is still shown.
      if (current?.openerTestId) {
        const next = document.querySelector(
          `[data-testid="${CSS.escape(current.openerTestId)}"]`,
        );
        if (next instanceof HTMLElement) {
          next.focus();
        }
      }
    },
    [bulkPublishRequest],
  );

  const confirmBulkWorkflowTransition = useCallback(
    (args: {
      trigger: string;
      items: readonly PSPathItem[];
      commentRequired: boolean;
    }) => {
      return new Promise<{ ran: boolean; refresh: boolean } | null>(
        (resolve) => {
          const previous = bulkWorkflowRequest;
          const opener = document.activeElement;
          captureDialogOpener(opener);
          const openerTestId =
            opener instanceof HTMLElement
              ? opener.getAttribute("data-testid")
              : null;
          setBulkWorkflowStatus(null);
          setBulkWorkflowRequest({
            trigger: args.trigger,
            items: Array.from(args.items),
            commentRequired: args.commentRequired,
            openerTestId,
            resolve,
          });
          if (previous) {
            previous.resolve(null);
          }
        },
      );
    },
    [bulkWorkflowRequest],
  );

  const finishBulkWorkflow = useCallback(
    (outcome: { ran: boolean; refresh: boolean }) => {
      const current = bulkWorkflowRequest;
      setBulkWorkflowRequest(null);
      if (current) {
        current.resolve(outcome);
      }
      // A cancel before the run announces the no-op. Report-close stays
      // silent: the in-dialog summary already announced the run.
      if (!outcome.ran && current) {
        setBulkWorkflowStatus(message(EXPLORER_MSG.BULK_WORKFLOW_CANCELLED));
      }
      // The dialog unmounts on close, so focus would otherwise be lost to
      // the body. Return it to the invoking control when it is still shown.
      if (current?.openerTestId) {
        const next = document.querySelector(
          `[data-testid="${CSS.escape(current.openerTestId)}"]`,
        );
        if (next instanceof HTMLElement) {
          next.focus();
        }
      }
    },
    [bulkWorkflowRequest],
  );

  /**
   * Open one of the boolean bulk-confirm dialogs (recycle / purge /
   * restore, #7037). Captures the invoking control and clears any stale
   * status so the next outcome announces exactly once.
   */
  const openBulkConfirm = useCallback(
    (kind: "recycle" | "purge" | "restore") => {
      const opener = document.activeElement;
      captureDialogOpener(opener);
      bulkConfirmOpenerRef.current =
        opener instanceof HTMLElement
          ? opener.getAttribute("data-testid")
          : null;
      if (kind === "recycle") {
        setMultiRecycleStatus(null);
        setMultiRecycleOpen(true);
      } else if (kind === "purge") {
        setMultiPurgeStatus(null);
        setMultiPurgeOpen(true);
      } else {
        setMultiRestoreStatus(null);
        setMultiRestoreOpen(true);
      }
    },
    [],
  );

  /**
   * Close a bulk-confirm dialog with its announced outcome (#7037): the
   * formatted run result, or the neutral cancel no-op. A null status closes
   * silently — the confirm path uses it so the dialog dismisses at once and
   * the batch resolves the announcement when it lands. Returns focus to
   * the invoking toolbar control like {@code finishTakedown} (#6996).
   * Escape reaches the same path through the dialog's
   * {@code useDialogEscape} cancel.
   */
  const closeBulkConfirm = useCallback(
    (
      kind: "recycle" | "purge" | "restore",
      status: BulkConfirmStatus | null,
    ) => {
      if (kind === "recycle") {
        setMultiRecycleOpen(false);
        if (status) {
          setMultiRecycleStatus(status);
        }
      } else if (kind === "purge") {
        setMultiPurgeOpen(false);
        if (status) {
          setMultiPurgeStatus(status);
        }
      } else {
        setMultiRestoreOpen(false);
        if (status) {
          setMultiRestoreStatus(status);
        }
      }
      const openerTestId = bulkConfirmOpenerRef.current;
      bulkConfirmOpenerRef.current = null;
      // Content-menu commands close the menu, so the invoking item is gone
      // by close time — fall back to the Content menu button so keyboard
      // users keep a stable return target. Toolbar openers (action-purge,
      // action-restore) stay mounted and hit the direct lookup.
      const candidates =
        openerTestId != null
          ? [
              openerTestId,
              ...(openerTestId.startsWith("explorer-multi-")
                ? ["explorer-menu-content"]
                : []),
            ]
          : [];
      for (const id of candidates) {
        const next = document.querySelector(
          `[data-testid="${CSS.escape(id)}"]`,
        );
        if (next instanceof HTMLElement) {
          next.focus();
          break;
        }
      }
    },
    [],
  );

  const confirmTakedown = useCallback(
    (args: {
      items: readonly PSPathItem[];
      linkedPaths: readonly string[];
      skippedFolders?: readonly string[];
    }) => {
      const opener = document.activeElement;
      captureDialogOpener(opener);
      const openerTestId =
        opener instanceof HTMLElement
          ? opener.getAttribute("data-testid")
          : null;
      return new Promise<boolean>((resolve) => {
        const previous = takedownRequest;
        setTakedownRequest({
          items: Array.from(args.items),
          linkedPaths: Array.from(args.linkedPaths),
          skippedFolders: Array.from(args.skippedFolders ?? []),
          openerTestId,
          resolve,
        });
        if (previous) {
          previous.resolve(false);
        }
      });
    },
    [takedownRequest],
  );

  const finishTakedown = useCallback(
    (confirmed: boolean) => {
      const current = takedownRequest;
      setTakedownRequest(null);
      if (current) {
        current.resolve(confirmed);
      }
      // The dialog unmounts on close, so focus would otherwise be lost to
      // the body. Return it to the invoking control when it is still shown.
      if (current?.openerTestId) {
        const next = document.querySelector(
          `[data-testid="${CSS.escape(current.openerTestId)}"]`,
        );
        if (next instanceof HTMLElement) {
          next.focus();
        }
      }
    },
    [takedownRequest],
  );

  const confirmClearScheduledDates = useCallback((item: PSPathItem) => {
    return new Promise<boolean>((resolve) => {
      const previous = clearScheduleResolveRef.current;
      clearScheduleResolveRef.current = resolve;
      const opener = document.activeElement;
      captureDialogOpener(opener);
      clearScheduleOpenerRef.current =
        opener instanceof HTMLElement
          ? opener.getAttribute("data-testid")
          : null;
      setClearScheduleItem(item);
      if (previous) {
        previous(false);
      }
    });
  }, []);

  const finishClearSchedule = useCallback((cleared: boolean) => {
    const resolve = clearScheduleResolveRef.current;
    clearScheduleResolveRef.current = null;
    const openerTestId = clearScheduleOpenerRef.current;
    clearScheduleOpenerRef.current = null;
    setClearScheduleItem(null);
    if (resolve) {
      resolve(cleared);
    }
    // The dialog unmounts on close, so focus would otherwise be lost to
    // the body. Return it to the invoking control when it is still shown.
    if (openerTestId) {
      const next = document.querySelector(
        `[data-testid="${CSS.escape(openerTestId)}"]`,
      );
      if (next instanceof HTMLElement) {
        next.focus();
      }
    }
  }, []);

  const confirmClearScheduleMultiSelection = useCallback(
    (items: readonly PSPathItem[]) => {
      return new Promise<boolean>((resolve) => {
        const opener = document.activeElement;
        captureDialogOpener(opener);
        const openerTestId =
          opener instanceof HTMLElement
            ? opener.getAttribute("data-testid")
            : null;
        const previous = clearScheduleMultiRequest;
        setClearScheduleMultiRequest({
          items: Array.from(items),
          openerTestId,
          resolve,
        });
        if (previous) {
          previous.resolve(false);
        }
      });
    },
    [clearScheduleMultiRequest],
  );

  const finishClearScheduleMulti = useCallback((confirmed: boolean) => {
    const current = clearScheduleMultiRequest;
    setClearScheduleMultiRequest(null);
    if (current) {
      current.resolve(confirmed);
    }
    // The dialog unmounts on close, so focus would otherwise be lost to
    // the body. Return it to the invoking control when it is still shown.
    if (current?.openerTestId) {
      const next = document.querySelector(
        `[data-testid="${CSS.escape(current.openerTestId)}"]`,
      );
      if (next instanceof HTMLElement) {
        next.focus();
      }
    }
  }, [clearScheduleMultiRequest]);

  const finishSchedulePicker = useCallback((dates: ItemScheduleDates | null) => {
    const current = schedulePickerRef.current;
    schedulePickerRef.current = null;
    setSchedulePicker(null);
    settleSchedulePickerSession(current, dates);
    // The dialog unmounts on close, so focus would otherwise be lost to
    // the body. Return it to the invoking control when it is still shown.
    if (current?.openerTestId) {
      const next = document.querySelector(
        `[data-testid="${CSS.escape(current.openerTestId)}"]`,
      );
      if (next instanceof HTMLElement) {
        next.focus();
      }
    }
  }, []);

  const promptCheckinComment = useCallback(() => {
    return new Promise<string | null>((resolve) => {
      const previous = checkinCommentResolveRef.current;
      checkinCommentResolveRef.current = resolve;
      setCheckinCommentOpen(true);
      if (previous) {
        previous(null);
      }
    });
  }, []);

  const finishCheckinComment = useCallback((comment: string | null) => {
    const resolve = checkinCommentResolveRef.current;
    checkinCommentResolveRef.current = null;
    setCheckinCommentOpen(false);
    if (resolve) {
      resolve(comment);
    }
  }, []);

  /**
   * Comment-required workflow prompt (#8765, parent #4530). Resolves via
   * the in-app {@code ExplorerPromptDialog} instead of dispatch's former
   * native prompt fallback; cancel / Escape resolves null and the
   * transition is cancelled. A second prompt resolves the displaced one
   * null so its dispatcher never hangs.
   */
  const promptWorkflowComment = useCallback((trigger: string) => {
    captureDialogOpener(document.activeElement);
    return new Promise<string | null>((resolve) => {
      const previous = workflowCommentResolveRef.current;
      workflowCommentResolveRef.current = resolve;
      setWorkflowCommentRequest({
        label: `${message(EXPLORER_MSG.WORKFLOW_COMMENT_PROMPT)} (${trigger})`,
      });
      if (previous) {
        previous(null);
      }
    });
  }, []);

  const finishWorkflowComment = useCallback((comment: string | null) => {
    const resolve = workflowCommentResolveRef.current;
    workflowCommentResolveRef.current = null;
    setWorkflowCommentRequest(null);
    if (resolve) {
      resolve(comment);
    }
  }, []);

  useEffect(() => {
    return () => {
      const typeCurrent = contentTypePickerRef.current;
      contentTypePickerRef.current = null;
      settleContentTypePickerSession(typeCurrent, null);
      const current = templatePickerRef.current;
      templatePickerRef.current = null;
      settleTemplatePickerSession(current, null);
      const slotCurrent = slotPickerRef.current;
      slotPickerRef.current = null;
      settleSlotDependentPickerSession(slotCurrent, null);
      const createCurrent = slotCreatePickerRef.current;
      slotCreatePickerRef.current = null;
      settleSlotCreatePickerSession(createCurrent, null);
      const changeCurrent = slotTemplatePickerRef.current;
      slotTemplatePickerRef.current = null;
      settleSlotTemplateSlotPickerSession(changeCurrent, null);
      const scheduleCurrent = schedulePickerRef.current;
      schedulePickerRef.current = null;
      settleSchedulePickerSession(scheduleCurrent, null);
      const clearResolve = clearScheduleResolveRef.current;
      clearScheduleResolveRef.current = null;
      if (clearResolve) {
        clearResolve(false);
      }
      const checkinResolve = checkinCommentResolveRef.current;
      checkinCommentResolveRef.current = null;
      if (checkinResolve) {
        checkinResolve(null);
      }
      const workflowCommentResolve = workflowCommentResolveRef.current;
      workflowCommentResolveRef.current = null;
      if (workflowCommentResolve) {
        workflowCommentResolve(null);
      }
    };
  }, []);

  const pickSlotDependent = useCallback((nextSlot: AssemblySlotContext) => {
    return new Promise<SlotDependentPick | null>((resolve) => {
      slotPickerRef.current = replaceSlotDependentPickerSession(
        slotPickerRef.current,
        { slot: nextSlot, resolve },
      );
      setSlotPickerOpen(true);
    });
  }, []);

  const finishSlotPicker = useCallback((value: SlotDependentPick | null) => {
    const current = slotPickerRef.current;
    slotPickerRef.current = null;
    setSlotPickerOpen(false);
    settleSlotDependentPickerSession(current, value);
  }, []);

  const pickSlotCreate = useCallback((nextSlot: AssemblySlotContext) => {
    return new Promise<SlotCreatePick | null>((resolve) => {
      slotCreatePickerRef.current = replaceSlotCreatePickerSession(
        slotCreatePickerRef.current,
        { slot: nextSlot, resolve },
      );
      setSlotCreatePickerOpen(true);
    });
  }, []);

  const finishSlotCreatePicker = useCallback((value: SlotCreatePick | null) => {
    const current = slotCreatePickerRef.current;
    slotCreatePickerRef.current = null;
    setSlotCreatePickerOpen(false);
    settleSlotCreatePickerSession(current, value);
  }, []);

  const pickSlotTemplateSlot = useCallback(
    async (nextSlot: AssemblySlotContext) => {
      let slots = slotsFromContext(nextSlot);
      try {
        const canvas = await loadSlotCanvas(
          nextSlot.ownerId,
          nextSlot.ownerTemplateId,
        );
        if (canvas.slots.length > 0) {
          slots = canvas.slots;
        }
      } catch {
        // Keep the selected slot only when canvas load fails.
      }
      return new Promise<SlotTemplateSlotPick | null>((resolve) => {
        slotTemplatePickerRef.current = replaceSlotTemplateSlotPickerSession(
          slotTemplatePickerRef.current,
          { slot: nextSlot, slots, resolve },
        );
        setSlotTemplatePickerOpen(true);
      });
    },
    [loadSlotCanvas],
  );

  const finishSlotTemplatePicker = useCallback(
    (value: SlotTemplateSlotPick | null) => {
      const current = slotTemplatePickerRef.current;
      slotTemplatePickerRef.current = null;
      setSlotTemplatePickerOpen(false);
      settleSlotTemplateSlotPickerSession(current, value);
    },
    [],
  );

  /**
   * Route toolbar / context-menu activations through the action dispatcher.
   * Data Flow HTML URLs are never navigated (they 404 from the SPA).
   */
  const handleMenuInvoke = useCallback(
    (actionName: string, action: MenuAction) => {
      void (async () => {
        const current = selectionRef.current;
        try {
          const result = await dispatchAction(action, {
            item: current.item,
            folderPath: current.folderPath,
            selectedItems: Array.from(multiSelectedItemsRef.current.values()),
            onItemCopied: () => {
              setListEpoch((n) => n + 1);
            },
            parentName:
              action.parentName ??
              findMenuParentName(
                [...menuActions, ...(contextMenu?.actions ?? [])],
                action.name,
              ),
            onOpen: handlers.onOpen,
            onPreview: handlers.onPreview,
            onRestore: handlers.onRestore,
            onPurge: async (item) => {
              // Recycled rows purge exactly like the toolbar (any id works);
              // other rows keep the page/asset kind guard (#6254).
              if (isRecycledRow(item)) {
                await handlers.onPurge(item);
                return;
              }
              const ok = await purgeSelectedItem(item);
              if (!ok) {
                throw new Error(message(EXPLORER_MSG.ACTION_UNAVAILABLE));
              }
            },
            confirm: confirmViaDialog,
            confirmBulkStage,
            confirmBulkTakedown,
            confirmBulkPublish,
            confirmBulkWorkflowTransition,
            confirmTakedown,
            runWorkflow: runWorkflowTransition,
            onShowTranslations: () => setShowTranslations(true),
            onShowItemProperties: (readOnly) => {
              setItemPropertiesReadOnly(readOnly);
              setShowItemProperties(true);
            },
            onShowDependencies: () => setShowDependencies(true),
            onShowRevisions: (tab) => {
              setRevisionsTab(tab);
              setShowRevisions(true);
            },
            onShowPublishingHistory: (item) => {
              setPublishingHistoryItem(item);
            },
            onShowLifecycleAnalysis: () => {
              setShowLifecycleAnalysis(true);
            },
            pickPageTemplate,
            pickContentType,
            pickScheduleDates,
            confirmClearScheduledDates,
            confirmClearScheduleMulti: confirmClearScheduleMultiSelection,
            promptCheckinComment,
            promptWorkflowComment,
            loadContentTypes,
            slot,
            addToSlot,
            removeSlotRel,
            moveSlotRel,
            changeSlotTemplate,
            createItem,
            openWindow,
            pickSlotDependent,
            pickSlotCreate,
            pickSlotTemplateSlot,
          });
          // Multi-select approve/unapprove batches (#7701) report per-row
          // outcomes with messageText and no outcome flag, so badge ids
          // merge on every rest result — including partial successes.
          if (result.approvedItemIds) {
            const approvedIds = result.approvedItemIds;
            setApprovedIncrementalIds((prev) => {
              const next = new Set(prev);
              for (const approvedId of approvedIds) {
                next.add(approvedId);
              }
              return next;
            });
          }
          if (result.unapprovedItemIds) {
            const unapprovedIds = result.unapprovedItemIds;
            setApprovedIncrementalIds((prev) => {
              const next = new Set(prev);
              for (const unapprovedId of unapprovedIds) {
                next.delete(unapprovedId);
              }
              return next;
            });
          }
          if (result.outcome === "success") {
            const msg =
              result.messageText ?? message(result.messageKey ?? "");
            setFlushCacheStatus(msg);
            if (result.approvedItemId) {
              const approvedId = result.approvedItemId;
              setApprovedIncrementalIds((prev) => {
                const next = new Set(prev);
                next.add(approvedId);
                return next;
              });
            }
            if (result.unapprovedItemId) {
              const unapprovedId = result.unapprovedItemId;
              setApprovedIncrementalIds((prev) => {
                const next = new Set(prev);
                next.delete(unapprovedId);
                return next;
              });
            }
            if (result.removedItemId) {
              const removedId = result.removedItemId;
              setApprovedIncrementalIds((prev) => {
                const next = new Set(prev);
                next.delete(removedId);
                return next;
              });
            }
            setError(null);
            setActionInvokeError(null);
          } else if (result.messageText || result.messageKey) {
            const msg =
              result.messageText ?? message(result.messageKey ?? "");
            setFlushCacheStatus(null);
            setActionInvokeError(msg);
            // Keep Sites-folder "select a content item first" off the
            // generic banner so Publish Now failures mount
            // explorer-server-actions-error (#3467).
            if (result.messageKey !== EXPLORER_MSG.ACTION_NEEDS_ITEM) {
              setError(msg);
            } else {
              setError(null);
            }
          } else {
            setFlushCacheStatus(null);
            setError(null);
            setActionInvokeError(null);
          }
          if (result.refresh) {
            setListEpoch((n) => n + 1);
          }
          if (result.refreshCheckoutOwner) {
            setCheckoutOwnerReload((n) => n + 1);
          }
        } catch (err: unknown) {
          const msg = formatApiError(
            err,
            message(EXPLORER_MSG.ERROR_GENERIC),
          );
          setFlushCacheStatus(null);
          setActionInvokeError(msg);
          setError(msg);
        }
      })();
      void actionName;
    },
    [
      handlers,
      runWorkflowTransition,
      menuActions,
      contextMenu,
      pickPageTemplate,
      pickContentType,
      pickScheduleDates,
      confirmClearScheduledDates,
      confirmClearScheduleMultiSelection,
      confirmBulkStage,
      confirmBulkTakedown,
      confirmBulkPublish,
      confirmBulkWorkflowTransition,
      confirmTakedown,
      confirmViaDialog,
      promptCheckinComment,
      promptWorkflowComment,
      loadContentTypes,
      slot,
      addToSlot,
      removeSlotRel,
      moveSlotRel,
      changeSlotTemplate,
      createItem,
      openWindow,
      pickSlotDependent,
      pickSlotCreate,
      pickSlotTemplateSlot,
    ],
  );

  const handleSearchOpen = useCallback((result: PSItemProperties) => {
    // Same hydration the selectable result rows feed into shell selection
    // state (#8169): id, name, type, and folder path (item path stays
    // empty — never the parent folder).
    const item = viewSearchResultToPathItem(result);
    recordRecentOpen(item);
    openInEditor(item);
  }, [recordRecentOpen]);

  const handleSearchReveal = useCallback((result: PSItemProperties) => {
    const folder = result.folderPath;
    if (folder) {
      setSelection({ folderPath: folder, item: null });
      setShowSearch(false);
      // Clear the mirrored query in the same update (not only via the
      // close-panel clearing effect) so no render can snapshot the stale
      // search query into the destination folder's URL entry (#9849 r2).
      setUrlSearchQuery("");
      setSearchPanelSeed("");
      setViewRun(null);
      setSelectedViewKey(null);
    }
  }, []);

  /**
   * DependencyViewer drill-down Open / Reveal (#8114). Open reuses the editor
   * entry the search flow uses (recent + EditorHost); Reveal browses the
   * parent folder of the row's full finder path and clears the panel state,
   * mirroring the search Reveal flow.
   */
  const handleDependencyOpen = useCallback(
    (row: DependencyDetailTarget) => {
      if (!(row.contentId > 0)) return;
      const item: PSPathItem = {
        id: String(row.contentId),
        name: row.title || row.path,
        path: parentExplorerPath(row.path) ?? "",
        type: row.type,
      };
      recordRecentOpen(item);
      openInEditor(item);
    },
    [recordRecentOpen],
  );

  const handleDependencyReveal = useCallback((row: DependencyDetailTarget) => {
    const folder =
      parentExplorerPath(row.path) ?? (row.path.trim() === "" ? "" : row.path);
    if (folder) {
      setSelection({ folderPath: folder, item: null });
      setShowSearch(false);
      // Same stale-query clearing as handleSearchReveal (#9849 r2).
      setUrlSearchQuery("");
      setSearchPanelSeed("");
      setViewRun(null);
      setSelectedViewKey(null);
    }
  }, []);

  /**
   * Re-open a recent entry (#6256). The entry is probed first with zero
   * new REST: a deleted (404) entry is dropped with a status notice — not
   * an error. Folders browse in place; items re-open in the editor. The
   * entry's own kind is restored — generic custom-type items re-open with
   * their recorded content type instead of defaulting to percPage (#6581).
   * A successful re-open moves the entry to the front.
   */
  const handleRecentOpen = useCallback(
    (entry: RecentEntry) => {
      void (async () => {
        const check = checkRecentItem ?? defaultCheckRecentItem;
        let exists = true;
        try {
          exists = await check(entry);
        } catch {
          exists = true;
        }
        if (!exists) {
          setRecentItems((prev) =>
            dropRecentItem(prev, recentItemKey(entry)),
          );
          setRecentNotice(message(EXPLORER_MSG.RECENT_REMOVED_NOTICE));
          return;
        }
        setRecentNotice(null);
        const reopenType =
          entry.kind === "folder"
            ? "folder"
            : entry.kind === "asset"
              ? "percAsset"
              : entry.kind === "item"
                ? entry.contentType?.trim() || "percPage"
                : "percPage";
        handlers.onOpen({
          id: entry.id ?? undefined,
          name: entry.name,
          path: entry.path,
          type: reopenType,
          leaf: entry.kind !== "folder",
        });
      })();
    },
    [checkRecentItem, handlers],
  );

  const handleRecentRemove = useCallback((entry: RecentEntry) => {
    setRecentItems((prev) => dropRecentItem(prev, recentItemKey(entry)));
  }, []);

  const handleRecentClear = useCallback(() => {
    setRecentItems([]);
    setRecentNotice(null);
  }, []);

  /**
   * Favorites panel row actions (#9824). Open/Edit land the same React
   * content editor (edit mode) Explorer rows open — Open mirrors row
   * activation (and records recents through {@code handlers.onOpen}); Edit
   * mirrors the classic DCE Edit action ({@link openInEditor}). Preview uses
   * the Finder-equivalent {@code handlers.onPreview}. Remove unstars through
   * the shared bookmark hook so Home sees the removal.
   */
  const handleFavoriteOpen = useCallback(
    (row: FavoritePageRow) => {
      handlers.onOpen(favoritePathItemForRow(row));
    },
    [handlers],
  );

  const handleFavoritePreview = useCallback(
    (row: FavoritePageRow) => {
      void handlers.onPreview?.(favoritePathItemForRow(row));
    },
    [handlers],
  );

  const handleFavoriteEdit = useCallback((row: FavoritePageRow) => {
    openInEditor(favoritePathItemForRow(row));
  }, []);

  const handleFavoriteRemove = useCallback(
    (row: FavoritePageRow) => {
      void removeFavorite(row.id);
    },
    [removeFavorite],
  );

  const handleToggleRowFavorite = useCallback(
    (item: PSPathItem) => {
      if (!isBookmarkableExplorerRow(item)) {
        return;
      }
      void toggleFavorite(favoriteContentItemForRow(item));
    },
    [toggleFavorite],
  );

  const runSelectedView = useCallback(
    async (
      view: ViewDef,
      startIndex = 1,
      overrides?: {
        sortColumn?: string;
        sortOrder?: ResultSortDirection;
        pageSize?: number;
      },
    ) => {
      const key = viewKey(view);
      const label = viewLabel(view);
      if (!key) {
        return;
      }
      const pageStart = startIndex >= 1 ? startIndex : 1;
      const sortColumn =
        overrides?.sortColumn !== undefined
          ? normalizeResultSortColumn(overrides.sortColumn)
          : viewSortColumn;
      const sortOrder = overrides?.sortOrder ?? viewSortOrder;
      const pageSize = normalizeResultPageSize(
        overrides?.pageSize,
        viewPageSize,
      );
      const request: ViewExecuteRequest = {
        startIndex: pageStart,
        maxResults: pageSize,
      };
      if (sortColumn) {
        request.sortColumn = sortColumn;
        request.sortOrder = sortOrder;
      }
      const pagingSame = viewPageRef.current?.key === key;
      if (!pagingSame) {
        viewPageRef.current = null;
      }
      setSelectedViewKey(key);
      setViewRun({ kind: "loading", label });
      try {
        const results = await executeView(key, request);
        const applied =
          typeof results.startIndex === "number" && results.startIndex >= 1
            ? results.startIndex
            : pageStart;
        viewPageRef.current = { key, startIndex: applied, results };
        setViewRun({ kind: "ready", label, results, startIndex: applied });
      } catch (err: unknown) {
        const httpStatus = isApiError(err) ? err.status : undefined;
        let text = formatApiError(err, message(EXPLORER_MSG.VIEWS_RUN_ERROR));
        if (
          (httpStatus === 403 || httpStatus === 404) &&
          !text.includes(String(httpStatus))
        ) {
          text = `${text} (HTTP ${httpStatus})`;
        }
        const kept = pagingSame ? viewPageRef.current : null;
        setViewRun({
          kind: "error",
          label,
          message: text,
          httpStatus,
          startIndex: kept?.startIndex ?? pageStart,
          retryStartIndex: pageStart,
          retained: kept?.results,
        });
      }
    },
    [executeView, viewSortColumn, viewSortOrder, viewPageSize],
  );

  // ── URL deep-linking & browser history sync (#9849, parent #4530) ──────

  /** Draft-query observer for the Search panel: mirrors typing into ?search=. */
  const handleSearchQueryChange = useCallback((query: string) => {
    setUrlSearchQuery(query);
  }, []);

  /**
   * Panels that participate in {@code ?panel=}, in canonical order. Ephemeral
   * dialogs and wizards stay out of the URL.
   */
  const urlPanels = useMemo<ExplorerPanelId[]>(() => {
    const out: ExplorerPanelId[] = [];
    if (showSearch) out.push("search");
    if (showClipboard) out.push("clipboard");
    if (showFavorites) out.push("favorites");
    if (showRecent) out.push("recent");
    if (showSecurity) out.push("security");
    if (showItemProperties) out.push("properties");
    if (showTranslations) out.push("translations");
    if (showRelationships) out.push("relationships");
    if (showDependencies) out.push("dependencies");
    if (showRevisions) out.push("revisions");
    if (showLifecycleAnalysis) out.push("lifecycle");
    return out;
  }, [
    showSearch,
    showClipboard,
    showFavorites,
    showRecent,
    showSecurity,
    showItemProperties,
    showTranslations,
    showRelationships,
    showDependencies,
    showRevisions,
    showLifecycleAnalysis,
  ]);

  /**
   * Explorer state the shell currently represents, serialized to the URL.
   * The search query is gated on the panel actually being open (#9849
   * erlang-fix round 2): actions such as Reveal in folder close Search in
   * the same update that changes the folder, so deriving {@code ?search=}
   * unconditionally wrote an intermediate entry (new folder + stale query,
   * no panel) before the clearing effect rendered again — Back then
   * reopened Search in the destination folder. Gating here means only the
   * final state is ever serialized.
   */
  const derivedUrlState = useMemo<ExplorerUrlState>(
    () => ({
      path: selection.folderPath ?? undefined,
      view: (pendingUrlView ?? selectedViewKey) ?? undefined,
      search: showSearch ? urlSearchQuery : undefined,
      panels: urlPanels,
    }),
    [
      selection.folderPath,
      pendingUrlView,
      selectedViewKey,
      showSearch,
      urlSearchQuery,
      urlPanels,
    ],
  );
  const derivedUrlKey = useMemo(
    () => serializeExplorerUrlState(derivedUrlState),
    [derivedUrlState],
  );
  const incomingUrlKey = useMemo(
    () => (urlSync ? serializeExplorerUrlState(urlSync.state) : ""),
    [urlSync],
  );
  const urlSyncRef = useRef(urlSync);
  urlSyncRef.current = urlSync;
  /** Canonical URL key the shell and location last agreed on. */
  const lastSyncedUrlKeyRef = useRef<string>(incomingUrlKey);
  /** In-flight write: guards against lag renders before the router catches up. */
  const pendingWriteRef = useRef<{ from: string; to: string } | null>(null);
  /** Next write replaces history even when not search-only (URL normalization). */
  const forceReplaceUrlRef = useRef(false);

  const writeUrlState = useCallback(
    (next: ExplorerUrlState, nextKey: string, mode: ExplorerUrlSyncMode) => {
      const from = lastSyncedUrlKeyRef.current;
      pendingWriteRef.current = { from, to: nextKey };
      lastSyncedUrlKeyRef.current = nextKey;
      urlSyncRef.current?.onChange(next, mode);
    },
    [],
  );

  /**
   * Resolve a {@code ?view=} deep link once the Views catalog lands: find the
   * catalog definition (label) and run it. An unknown key clears the pending
   * request and replaces the URL so folder browse stays usable; an
   * inaccessible view surfaces the existing results error panel.
   *
   * <p>Resolution searches the normalized catalog the tree renders
   * ({@link normalizedViewCatalog}), not raw REST rows: when the catalog
   * omits Inbox the tree synthesizes the leaf, so {@code ?view=Inbox}
   * written from that leaf must resolve on reload/Back instead of being
   * treated as unknown and dropped (#9849 erlang-fix P2).</p>
   */
  useEffect(() => {
    if (!pendingUrlView || viewCatalog == null) return;
    const def = normalizedViewCatalog(viewCatalog).find(
      (v) => viewKey(v) === pendingUrlView,
    );
    setPendingUrlView(null);
    if (def) {
      void runSelectedView(def);
    } else {
      setSelectedViewKey(null);
      setViewRun(null);
      forceReplaceUrlRef.current = true;
    }
  }, [pendingUrlView, viewCatalog, runSelectedView]);

  // A closed search panel carries no query: drop both the ?search= parameter
  // and the remount seed so reopening starts clean.
  useEffect(() => {
    if (showSearch) return;
    setUrlSearchQuery((q) => (q === "" ? q : ""));
    setSearchPanelSeed((s) => (s === "" ? s : ""));
  }, [showSearch]);

  // Shell state → URL. Skipped while an external (Back/Forward) location
  // change is waiting to be applied, and while our own last write is still
  // settling in the router. Search-only edits debounce + replace so typing
  // never spams history; every other change pushes one entry.
  useEffect(() => {
    if (!urlSync) return;
    const lastSynced = lastSyncedUrlKeyRef.current;
    if (incomingUrlKey !== lastSynced) return;
    if (derivedUrlKey === lastSynced) {
      return;
    }
    // Classify against the last synchronized URL, not the previous derived
    // key (#9849 erlang-fix round 2): the previous derived key is updated
    // by this very effect, so typing a trailing space after a word within
    // the debounce window (serialization trims both drafts to the same key)
    // compared equal keys, classified as not-search-only, and pushed a
    // history entry instead of debounced-replacing. Against lastSynced the
    // whole typing burst is still search-only until the replace lands.
    const searchOnly = isSearchOnlyExplorerUrlChange(
      lastSynced,
      derivedUrlKey,
    );
    const forceReplace = forceReplaceUrlRef.current;
    forceReplaceUrlRef.current = false;
    if (searchOnly && !forceReplace) {
      const timer = setTimeout(() => {
        writeUrlState(derivedUrlState, derivedUrlKey, "replace");
      }, EXPLORER_URL_SEARCH_DEBOUNCE_MS);
      return () => clearTimeout(timer);
    }
    writeUrlState(
      derivedUrlState,
      derivedUrlKey,
      forceReplace ? "replace" : "push",
    );
    return undefined;
  }, [
    urlSync,
    incomingUrlKey,
    derivedUrlKey,
    derivedUrlState,
    writeUrlState,
  ]);

  // URL → shell state for browser Back / Forward (and any external location
  // change). Our own writes already equal {@code lastSyncedUrlKeyRef} and are
  // skipped, so no state ping-pong.
  useEffect(() => {
    if (!urlSync) return;
    const pending = pendingWriteRef.current;
    if (pending) {
      if (incomingUrlKey === pending.to) {
        pendingWriteRef.current = null;
        return;
      }
      if (incomingUrlKey === pending.from) {
        // Router has not delivered our write yet — wait instead of reverting.
        return;
      }
      pendingWriteRef.current = null;
    }
    if (incomingUrlKey === lastSyncedUrlKeyRef.current) return;
    lastSyncedUrlKeyRef.current = incomingUrlKey;
    const incoming = urlSync.state;
    const targetPath = incoming.path ?? "/";
    if (targetPath !== selection.folderPath) {
      setSelection({ folderPath: targetPath, item: null });
      setMultiSelectedIds(new Set<string>());
      setMultiSelectedItems(new Map<string, PSPathItem>());
      setContextMenu(null);
      setShowSubfolderCopy(false);
    }
    const nextView = incoming.view ?? null;
    if (nextView !== (pendingUrlView ?? selectedViewKey)) {
      setPendingUrlView(nextView);
      if (nextView == null) {
        setSelectedViewKey(null);
        setViewRun(null);
      }
    }
    const nextSearch = incoming.search ?? "";
    if (nextSearch !== urlSearchQuery) {
      setUrlSearchQuery(nextSearch);
      setSearchPanelSeed(nextSearch);
      setSearchPanelEpoch((n) => n + 1);
    }
    const panels = new Set<ExplorerPanelId>(incoming.panels);
    setShowSearch(panels.has("search"));
    setShowClipboard(panels.has("clipboard"));
    setShowFavorites(panels.has("favorites"));
    setShowRecent(panels.has("recent"));
    setShowSecurity(panels.has("security"));
    setShowItemProperties(panels.has("properties"));
    setShowTranslations(panels.has("translations"));
    setShowRelationships(panels.has("relationships"));
    setShowDependencies(panels.has("dependencies"));
    setShowRevisions(panels.has("revisions"));
    setShowLifecycleAnalysis(panels.has("lifecycle"));
  }, [
    urlSync,
    incomingUrlKey,
    selection.folderPath,
    pendingUrlView,
    selectedViewKey,
    urlSearchQuery,
  ]);

  const handleRetryView = useCallback(() => {
    if (viewRun == null || !selectedViewKey) return;
    // Retry the offset that actually failed (for example page 1 after a
    // failed sort / page-size reset), not the offset of retained rows.
    const start =
      viewRun.kind === "error" && viewRun.retryStartIndex != null
        ? viewRun.retryStartIndex
        : viewRun.kind === "ready" || viewRun.kind === "error"
          ? (viewRun.startIndex ?? 1)
          : 1;
    void runSelectedView(
      {
        name: selectedViewKey,
        label: viewRun.label,
      },
      start,
    );
  }, [viewRun, selectedViewKey, runSelectedView]);

  const handleViewPage = useCallback(
    (nextStart: number) => {
      if (viewRun == null || !selectedViewKey || viewRun.kind !== "ready") {
        return;
      }
      void runSelectedView(
        { name: selectedViewKey, label: viewRun.label },
        nextStart,
      );
    },
    [viewRun, selectedViewKey, runSelectedView],
  );

  /**
   * Sort change on the active view (#9713): store the new sort, reset to
   * page 1, and re-issue the view execute so the whole result set sorts.
   */
  const handleViewSortChange = useCallback(
    (next: ResultSortState) => {
      const column = normalizeResultSortColumn(next.sortColumn);
      const order = normalizeResultSortDirection(next.sortOrder);
      setViewSortColumn(column);
      setViewSortOrder(order);
      if (viewRun == null || !selectedViewKey || viewRun.kind === "loading") {
        return;
      }
      void runSelectedView(
        { name: selectedViewKey, label: viewRun.label },
        1,
        { sortColumn: column, sortOrder: order, pageSize: viewPageSize },
      );
    },
    [viewRun, selectedViewKey, viewPageSize, runSelectedView],
  );

  /**
   * Page-size change on the active view (#9713): store the new size,
   * reset to page 1, and re-issue the view execute with that maxResults.
   */
  const handleViewPageSizeChange = useCallback(
    (nextPageSize: number) => {
      const size = normalizeResultPageSize(
        nextPageSize,
        VIEW_RESULTS_PAGE_SIZE,
      );
      setViewPageSize(size);
      if (viewRun == null || !selectedViewKey || viewRun.kind === "loading") {
        return;
      }
      void runSelectedView(
        { name: selectedViewKey, label: viewRun.label },
        1,
        {
          sortColumn: viewSortColumn,
          sortOrder: viewSortOrder,
          pageSize: size,
        },
      );
    },
    [viewRun, selectedViewKey, viewSortColumn, viewSortOrder, runSelectedView],
  );

  /**
   * F5 refresh target (#9714): when a View run is on screen, re-run that
   * active view; otherwise refresh the open folder list and tree.
   */
  const refreshActiveExplorerView = useCallback(() => {
    if (viewRun != null && selectedViewKey) {
      handleRetryView();
      return;
    }
    handleRefreshListAndTree();
  }, [viewRun, selectedViewKey, handleRetryView, handleRefreshListAndTree]);

  /**
   * Focus the Explorer search input after Ctrl+F / Cmd+F (#9714). Each
   * request is consumed once so a later manual View → Search open does not
   * steal focus.
   */
  useEffect(() => {
    if (focusSearchRequest === 0) {
      return;
    }
    if (consumedFocusSearchRequest.current === focusSearchRequest) {
      return;
    }
    if (!showSearch) {
      return;
    }
    const input = document.getElementById("search-panel-input");
    if (!(input instanceof HTMLInputElement)) {
      return;
    }
    consumedFocusSearchRequest.current = focusSearchRequest;
    input.focus({ preventScroll: true });
  }, [focusSearchRequest, showSearch]);

  /**
   * Document-level shell shortcuts (#9714, parent #4530): F2 rename,
   * F5 refresh the active view/list, Delete delete/recycle the selected
   * writable item, Ctrl+F / Cmd+F focus search. Events from form controls,
   * contenteditable regions, or any open modal dialog are ignored so the
   * shortcuts never hijack typing or escape a focus-trapped dialog.
   */
  useEffect(() => {
    function onShellShortcutKeyDown(e: KeyboardEvent): void {
      if (e.defaultPrevented) {
        return;
      }
      if (isExplorerShellEditableTarget(e.target)) {
        return;
      }
      if (hasOpenExplorerModalDialog()) {
        return;
      }
      const shortcut = resolveExplorerShellShortcut(e);
      if (!shortcut) {
        return;
      }
      switch (shortcut) {
        case "focus-search":
          e.preventDefault();
          setShowSearch(true);
          setFocusSearchRequest((n) => n + 1);
          return;
        case "refresh":
          e.preventDefault();
          refreshActiveExplorerView();
          return;
        case "rename":
          if (reducedActionsRef.current?.requestRename()) {
            e.preventDefault();
          }
          return;
        case "delete":
          if (reducedActionsRef.current?.requestDelete()) {
            e.preventDefault();
          }
          return;
      }
    }
    document.addEventListener("keydown", onShellShortcutKeyDown);
    return () => document.removeEventListener("keydown", onShellShortcutKeyDown);
  }, [refreshActiveExplorerView]);

  const siteNameForCopy = useMemo(
    () =>
      resolveSiteNameFromSelection(
        selection.folderPath,
        selection.item?.path,
      ),
    [selection.folderPath, selection.item?.path],
  );
  const hasSiteContext = siteNameForCopy != null;
  const sourceFolderPathForCopy = useMemo(
    () =>
      resolveFolderPathFromSelection(
        selection.folderPath,
        selection.item?.path,
        selection.item?.type,
        selection.item?.category,
      ),
    [
      selection.folderPath,
      selection.item?.path,
      selection.item?.type,
      selection.item?.category,
    ],
  );
  const hasFolderContext = sourceFolderPathForCopy != null;
  const hasRelationshipItem = canOpenIaRelationships(selection.item);
  // Same eligibility as Relationships: numeric id or GUID last-segment
  // (host-type-uuid). A non-empty slug such as theme.css is not enough
  // (#3571 / parent #2776).
  const hasDependencyItem = hasRelationshipItem;
  const hasOpenSidePanel =
    showSearch ||
    showSecurity ||
    showItemProperties ||
    showClipboard ||
    showRecent ||
    showFavorites ||
    showTranslations ||
    showRelationships ||
    showDependencies ||
    showRevisions ||
    showLifecycleAnalysis ||
    showSiteCreate ||
    showSiteCopy ||
    showSiteRename ||
    showSubfolderCopy;

  const handleMenuBarCommand = useCallback(
    (id: ExplorerMenuCommandId) => {
      switch (id) {
        case "content-search":
        case "view-search":
          setShowSearch((v) => !v);
          break;
        case "content-clipboard-add":
          handleAddToClipboard();
          break;
        case "content-multi-copy":
          if (multiSelectedItemsRef.current.size > 0) {
            setMultiCopyStatus(null);
            setMultiCopyOpen(true);
          }
          break;
        case "content-multi-move":
          if (multiSelectedItemsRef.current.size > 0) {
            setMultiMoveStatus(null);
            setMultiMoveOpen(true);
          }
          break;
        case "content-multi-recycle":
          if (multiSelectedItemsRef.current.size > 0) {
            openBulkConfirm("recycle");
          }
          break;
        case "content-multi-purge":
          if (multiSelectedItemsRef.current.size > 0) {
            openBulkConfirm("purge");
          }
          break;
        case "content-multi-restore":
          if (multiSelectedItemsRef.current.size > 0) {
            openBulkConfirm("restore");
          }
          break;
        case "content-create-site":
          setShowSiteCreate((v) => !v);
          break;
        case "content-site-copy":
          // Only open when a site is in context; menu item is disabled otherwise.
          if (siteNameForCopy) {
            setShowSiteCopy((v) => !v);
          }
          break;
        case "content-site-rename":
          if (siteNameForCopy) {
            setShowSiteRename((v) => !v);
          }
          break;
        case "content-copy-folder-path": {
          const current = selectionRef.current;
          void (async () => {
            const result = await copySelectedFolderPath({
              folderPath: current.folderPath,
              itemPath: current.item?.path,
              itemType: current.item?.type,
              confirm: async (path) =>
                confirmViaDialog(
                  `${message(EXPLORER_MSG.CONFIRM_COPY_FOLDER_PATH)}\n${path}`,
                ),
              writeClipboard: async (text) => {
                if (
                  typeof navigator === "undefined" ||
                  navigator.clipboard == null
                ) {
                  throw new Error("clipboard");
                }
                await navigator.clipboard.writeText(text);
              },
            });
            if (result.status === "cancelled") {
              return;
            }
            if (result.status === "empty") {
              setFolderPathCopyNotice({
                kind: "error",
                path: "",
                text: message(EXPLORER_MSG.COPY_FOLDER_PATH_EMPTY),
              });
              return;
            }
            if (result.status === "failed") {
              setFolderPathCopyNotice({
                kind: "error",
                path: result.path,
                text: message(EXPLORER_MSG.COPY_FOLDER_PATH_FAILED),
              });
              return;
            }
            setFolderPathCopyNotice({
              kind: "success",
              path: result.path,
              text: `${message(EXPLORER_MSG.COPY_FOLDER_PATH_SUCCESS)} ${result.path}`,
            });
          })();
          break;
        }
        case "content-copy-item-guid": {
          const current = selectionRef.current;
          void (async () => {
            const result = await copySelectedItemGuid({
              item: current.item,
              writeClipboard: async (text) => {
                if (
                  typeof navigator === "undefined" ||
                  navigator.clipboard == null
                ) {
                  throw new Error("clipboard");
                }
                await navigator.clipboard.writeText(text);
              },
            });
            if (result.status === "none") {
              setItemGuidCopyNotice({
                kind: "error",
                guid: "",
                reason: "none",
                text: message(EXPLORER_MSG.COPY_ITEM_GUID_NONE),
              });
              return;
            }
            if (result.status === "folder") {
              setItemGuidCopyNotice({
                kind: "error",
                guid: "",
                reason: "folder",
                text: message(EXPLORER_MSG.COPY_ITEM_GUID_FOLDER)
                  .split("{name}")
                  .join(result.name),
              });
              return;
            }
            if (result.status === "no-id") {
              setItemGuidCopyNotice({
                kind: "error",
                guid: "",
                reason: "no-id",
                text: message(EXPLORER_MSG.COPY_ITEM_GUID_NO_ID)
                  .split("{name}")
                  .join(result.name),
              });
              return;
            }
            if (result.status === "failed") {
              setItemGuidCopyNotice({
                kind: "error",
                guid: result.guid,
                reason: "clipboard",
                text: message(EXPLORER_MSG.COPY_ITEM_GUID_FAILED),
              });
              return;
            }
            setItemGuidCopyNotice({
              kind: "success",
              guid: result.guid,
              reason: "",
              text: `${message(EXPLORER_MSG.COPY_ITEM_GUID_SUCCESS)} ${result.guid}`,
            });
          })();
          break;
        }
        case "content-set-workflow": {
          const current = selectionRef.current;
          const selectedCount = multiSelectedItemsRef.current.size;
          const checked = Array.from(multiSelectedItemsRef.current.values());
          void (async () => {
            setSetWorkflowNotice(null);
            setSetWorkflowDialog(null);
            if (selectedCount >= 2) {
              const multiCatalog: SetWorkflowMultiCatalog =
                await loadSetWorkflowMultiCatalog({ items: checked });
              if (multiCatalog.status === "blocked") {
                const key =
                  multiCatalog.reason === "folder"
                    ? EXPLORER_MSG.SET_WORKFLOW_FOLDER
                    : multiCatalog.reason === "not-item"
                      ? EXPLORER_MSG.SET_WORKFLOW_NOT_ITEM
                      : multiCatalog.reason === "no-id"
                        ? EXPLORER_MSG.SET_WORKFLOW_NO_ID
                        : multiCatalog.reason === "multi"
                          ? EXPLORER_MSG.SET_WORKFLOW_MULTI
                          : EXPLORER_MSG.SET_WORKFLOW_EMPTY;
                const text =
                  multiCatalog.reason === "folder" && multiCatalog.name
                    ? `${message(key)}: ${multiCatalog.name}`
                    : message(key);
                setSetWorkflowNotice({
                  kind: "error",
                  reason: multiCatalog.reason,
                  workflowId: "",
                  workflowName: "",
                  text,
                });
                return;
              }
              if (multiCatalog.status === "none" || multiCatalog.status === "http") {
                const httpKey =
                  multiCatalog.status === "http" && multiCatalog.http === 400
                    ? EXPLORER_MSG.SET_WORKFLOW_HTTP_400
                    : multiCatalog.status === "http" && multiCatalog.http === 403
                      ? EXPLORER_MSG.SET_WORKFLOW_HTTP_403
                      : multiCatalog.status === "http" && multiCatalog.http === 409
                        ? EXPLORER_MSG.SET_WORKFLOW_HTTP_409
                        : multiCatalog.status === "http"
                          ? EXPLORER_MSG.SET_WORKFLOW_FAILED
                          : EXPLORER_MSG.SET_WORKFLOW_NONE;
                setSetWorkflowNotice({
                  kind: "error",
                  reason:
                    multiCatalog.status === "http"
                      ? `http-${multiCatalog.http}`
                      : "none",
                  workflowId: "",
                  workflowName: "",
                  text: message(httpKey),
                });
                return;
              }
              setSetWorkflowDialog({
                itemId: multiCatalog.targets[0]?.itemId ?? "",
                currentId: multiCatalog.currentId,
                choices: multiCatalog.choices,
                busy: false,
                error: "",
                multi: true,
                targets: multiCatalog.targets,
                skippedFolderNames: multiCatalog.skippedFolderNames,
              });
              return;
            }
            const catalog: SetWorkflowCatalog = await loadSetWorkflowCatalog({
              item: current.item,
              selectedCount,
            });
            if (catalog.status === "blocked") {
              const key =
                catalog.reason === "folder"
                  ? EXPLORER_MSG.SET_WORKFLOW_FOLDER
                  : catalog.reason === "multi"
                    ? EXPLORER_MSG.SET_WORKFLOW_MULTI
                    : catalog.reason === "not-item"
                      ? EXPLORER_MSG.SET_WORKFLOW_NOT_ITEM
                      : catalog.reason === "no-id"
                        ? EXPLORER_MSG.SET_WORKFLOW_NO_ID
                        : EXPLORER_MSG.SET_WORKFLOW_EMPTY;
              const text =
                catalog.reason === "folder" && catalog.name
                  ? `${message(key)}: ${catalog.name}`
                  : message(key);
              setSetWorkflowNotice({
                kind: "error",
                reason: catalog.reason,
                workflowId: "",
                workflowName: "",
                text,
              });
              return;
            }
            if (catalog.status === "none" || catalog.status === "http") {
              const httpKey =
                catalog.status === "http" && catalog.http === 400
                  ? EXPLORER_MSG.SET_WORKFLOW_HTTP_400
                  : catalog.status === "http" && catalog.http === 403
                    ? EXPLORER_MSG.SET_WORKFLOW_HTTP_403
                    : catalog.status === "http" && catalog.http === 409
                      ? EXPLORER_MSG.SET_WORKFLOW_HTTP_409
                      : catalog.status === "http"
                        ? EXPLORER_MSG.SET_WORKFLOW_FAILED
                        : EXPLORER_MSG.SET_WORKFLOW_NONE;
              setSetWorkflowNotice({
                kind: "error",
                reason: catalog.status === "http" ? `http-${catalog.http}` : "none",
                workflowId: "",
                workflowName: "",
                text: message(httpKey),
              });
              return;
            }
            setSetWorkflowDialog({
              itemId: catalog.itemId,
              currentId: catalog.currentId,
              choices: catalog.choices,
              busy: false,
              error: "",
              multi: false,
              targets: [],
              skippedFolderNames: [],
            });
          })();
          break;
        }
        case "content-set-folder-workflow": {
          const current = selectionRef.current;
          const selectedCount = multiSelectedItemsRef.current.size;
          const checked = Array.from(multiSelectedItemsRef.current.values());
          void (async () => {
            setSetFolderWorkflowNotice(null);
            setSetFolderWorkflowDialog(null);
            const showBlocked = (reason: string, name: string) => {
              const key =
                reason === "page"
                  ? EXPLORER_MSG.SET_FOLDER_WORKFLOW_PAGE
                  : reason === "asset"
                    ? EXPLORER_MSG.SET_FOLDER_WORKFLOW_ASSET
                    : reason === "not-folder"
                      ? EXPLORER_MSG.SET_FOLDER_WORKFLOW_NOT_FOLDER
                      : reason === "multi"
                        ? EXPLORER_MSG.SET_FOLDER_WORKFLOW_MULTI
                        : reason === "no-id"
                          ? EXPLORER_MSG.SET_FOLDER_WORKFLOW_NO_ID
                          : EXPLORER_MSG.SET_FOLDER_WORKFLOW_EMPTY;
              const text = name ? `${message(key)}: ${name}` : message(key);
              setSetFolderWorkflowNotice({
                kind: "error",
                reason,
                workflowId: "",
                workflowName: "",
                text,
              });
            };
            const showHttpOrNone = (
              status: "none" | "http",
              http?: 400 | 403 | 409 | "other",
            ) => {
              const httpKey =
                status === "http" && http === 400
                  ? EXPLORER_MSG.SET_FOLDER_WORKFLOW_HTTP_400
                  : status === "http" && http === 403
                    ? EXPLORER_MSG.SET_FOLDER_WORKFLOW_HTTP_403
                    : status === "http" && http === 409
                      ? EXPLORER_MSG.SET_FOLDER_WORKFLOW_HTTP_409
                      : status === "http"
                        ? EXPLORER_MSG.SET_FOLDER_WORKFLOW_FAILED
                        : EXPLORER_MSG.SET_FOLDER_WORKFLOW_NONE;
              setSetFolderWorkflowNotice({
                kind: "error",
                reason: status === "http" ? `http-${http}` : "none",
                workflowId: "",
                workflowName: "",
                text: message(httpKey),
              });
            };
            if (selectedCount >= 2) {
              const multiCatalog: SetFolderWorkflowMultiCatalog =
                await loadSetFolderWorkflowMultiCatalog({ items: checked });
              if (multiCatalog.status === "blocked") {
                showBlocked(multiCatalog.reason, multiCatalog.name);
                return;
              }
              if (multiCatalog.status === "none" || multiCatalog.status === "http") {
                showHttpOrNone(
                  multiCatalog.status,
                  multiCatalog.status === "http" ? multiCatalog.http : undefined,
                );
                return;
              }
              setSetFolderWorkflowDialog({
                folderId: multiCatalog.targets[0]?.folderId ?? "",
                currentId: multiCatalog.currentId,
                choices: multiCatalog.choices,
                props: multiCatalog.props,
                busy: false,
                error: "",
                multi: true,
                targets: multiCatalog.targets,
                skippedPageNames: multiCatalog.skippedPageNames,
                skippedAssetNames: multiCatalog.skippedAssetNames,
                skippedOtherNames: multiCatalog.skippedOtherNames,
                noIdNames: multiCatalog.noIdNames,
              });
              return;
            }
            const catalog: SetFolderWorkflowCatalog = await loadSetFolderWorkflowCatalog({
              item: current.item,
              selectedCount,
            });
            if (catalog.status === "blocked") {
              showBlocked(catalog.reason, catalog.name);
              return;
            }
            if (catalog.status === "none" || catalog.status === "http") {
              showHttpOrNone(
                catalog.status,
                catalog.status === "http" ? catalog.http : undefined,
              );
              return;
            }
            setSetFolderWorkflowDialog({
              folderId: catalog.folderId,
              currentId: catalog.currentId,
              choices: catalog.choices,
              props: catalog.props,
              busy: false,
              error: "",
              multi: false,
              targets: [],
              skippedPageNames: [],
              skippedAssetNames: [],
              skippedOtherNames: [],
              noIdNames: [],
            });
          })();
          break;
        }
        case "content-set-folder-community": {
          const current = selectionRef.current;
          const selectedCount = multiSelectedItemsRef.current.size;
          const checked = Array.from(multiSelectedItemsRef.current.values());
          void (async () => {
            setSetFolderCommunityNotice(null);
            setSetFolderCommunityDialog(null);
            const showBlocked = (reason: string, name: string) => {
              const key =
                reason === "page"
                  ? EXPLORER_MSG.SET_FOLDER_COMMUNITY_PAGE
                  : reason === "asset"
                    ? EXPLORER_MSG.SET_FOLDER_COMMUNITY_ASSET
                    : reason === "not-folder"
                      ? EXPLORER_MSG.SET_FOLDER_COMMUNITY_NOT_FOLDER
                      : reason === "multi"
                        ? EXPLORER_MSG.SET_FOLDER_COMMUNITY_MULTI
                        : reason === "no-id"
                          ? EXPLORER_MSG.SET_FOLDER_COMMUNITY_NO_ID
                          : EXPLORER_MSG.SET_FOLDER_COMMUNITY_EMPTY;
              const text = name ? `${message(key)}: ${name}` : message(key);
              setSetFolderCommunityNotice({
                kind: "error",
                reason,
                communityId: "",
                communityName: "",
                text,
              });
            };
            const showHttpOrNone = (
              status: "none" | "http",
              http?: 400 | 403 | 409 | "other",
            ) => {
              const httpKey =
                status === "http" && http === 400
                  ? EXPLORER_MSG.SET_FOLDER_COMMUNITY_HTTP_400
                  : status === "http" && http === 403
                    ? EXPLORER_MSG.SET_FOLDER_COMMUNITY_HTTP_403
                    : status === "http" && http === 409
                      ? EXPLORER_MSG.SET_FOLDER_COMMUNITY_HTTP_409
                      : status === "http"
                        ? EXPLORER_MSG.SET_FOLDER_COMMUNITY_FAILED
                        : EXPLORER_MSG.SET_FOLDER_COMMUNITY_NONE;
              setSetFolderCommunityNotice({
                kind: "error",
                reason: status === "http" ? `http-${http}` : "none",
                communityId: "",
                communityName: "",
                text: message(httpKey),
              });
            };
            if (selectedCount >= 2) {
              const multiCatalog: SetFolderCommunityMultiCatalog =
                await loadSetFolderCommunityMultiCatalog({ items: checked });
              if (multiCatalog.status === "blocked") {
                showBlocked(multiCatalog.reason, multiCatalog.name);
                return;
              }
              if (multiCatalog.status === "none" || multiCatalog.status === "http") {
                showHttpOrNone(
                  multiCatalog.status,
                  multiCatalog.status === "http" ? multiCatalog.http : undefined,
                );
                return;
              }
              setSetFolderCommunityDialog({
                folderId: multiCatalog.targets[0]?.folderId ?? "",
                currentId: multiCatalog.currentId,
                choices: multiCatalog.choices,
                props: multiCatalog.props,
                busy: false,
                error: "",
                multi: true,
                targets: multiCatalog.targets,
                skippedPageNames: multiCatalog.skippedPageNames,
                skippedAssetNames: multiCatalog.skippedAssetNames,
                skippedOtherNames: multiCatalog.skippedOtherNames,
                noIdNames: multiCatalog.noIdNames,
              });
              return;
            }
            const catalog: SetFolderCommunityCatalog = await loadSetFolderCommunityCatalog({
              item: current.item,
              selectedCount,
            });
            if (catalog.status === "blocked") {
              showBlocked(catalog.reason, catalog.name);
              return;
            }
            if (catalog.status === "none" || catalog.status === "http") {
              showHttpOrNone(
                catalog.status,
                catalog.status === "http" ? catalog.http : undefined,
              );
              return;
            }
            setSetFolderCommunityDialog({
              folderId: catalog.folderId,
              currentId: catalog.currentId,
              choices: catalog.choices,
              props: catalog.props,
              busy: false,
              error: "",
              multi: false,
              targets: [],
              skippedPageNames: [],
              skippedAssetNames: [],
              skippedOtherNames: [],
              noIdNames: [],
            });
          })();
          break;
        }
        case "content-set-folder-locale": {
          const current = selectionRef.current;
          const selectedCount = multiSelectedItemsRef.current.size;
          const checked = Array.from(multiSelectedItemsRef.current.values());
          void (async () => {
            setSetFolderLocaleNotice(null);
            setSetFolderLocaleDialog(null);
            const showBlocked = (reason: string, name: string) => {
              const key =
                reason === "page"
                  ? EXPLORER_MSG.SET_FOLDER_LOCALE_PAGE
                  : reason === "asset"
                    ? EXPLORER_MSG.SET_FOLDER_LOCALE_ASSET
                    : reason === "not-folder"
                      ? EXPLORER_MSG.SET_FOLDER_LOCALE_NOT_FOLDER
                      : reason === "multi"
                        ? EXPLORER_MSG.SET_FOLDER_LOCALE_MULTI
                        : reason === "no-id"
                          ? EXPLORER_MSG.SET_FOLDER_LOCALE_NO_ID
                          : EXPLORER_MSG.SET_FOLDER_LOCALE_EMPTY;
              const text = name ? `${message(key)}: ${name}` : message(key);
              setSetFolderLocaleNotice({
                kind: "error",
                reason,
                localeCode: "",
                localeName: "",
                text,
              });
            };
            const showHttpOrNone = (
              status: "none" | "http",
              http?: 400 | 403 | 409 | "other",
            ) => {
              const httpKey =
                status === "http" && http === 400
                  ? EXPLORER_MSG.SET_FOLDER_LOCALE_HTTP_400
                  : status === "http" && http === 403
                    ? EXPLORER_MSG.SET_FOLDER_LOCALE_HTTP_403
                    : status === "http" && http === 409
                      ? EXPLORER_MSG.SET_FOLDER_LOCALE_HTTP_409
                      : status === "http"
                        ? EXPLORER_MSG.SET_FOLDER_LOCALE_FAILED
                        : EXPLORER_MSG.SET_FOLDER_LOCALE_NONE;
              setSetFolderLocaleNotice({
                kind: "error",
                reason: status === "http" ? `http-${http}` : "none",
                localeCode: "",
                localeName: "",
                text: message(httpKey),
              });
            };
            if (selectedCount >= 2) {
              const multiCatalog: SetFolderLocaleMultiCatalog =
                await loadSetFolderLocaleMultiCatalog({ items: checked });
              if (multiCatalog.status === "blocked") {
                showBlocked(multiCatalog.reason, multiCatalog.name);
                return;
              }
              if (multiCatalog.status === "none" || multiCatalog.status === "http") {
                showHttpOrNone(
                  multiCatalog.status,
                  multiCatalog.status === "http" ? multiCatalog.http : undefined,
                );
                return;
              }
              setSetFolderLocaleDialog({
                folderId: multiCatalog.targets[0]?.folderId ?? "",
                currentCode: multiCatalog.currentCode,
                choices: multiCatalog.choices,
                props: multiCatalog.props,
                busy: false,
                error: "",
                multi: true,
                targets: multiCatalog.targets,
                skippedPageNames: multiCatalog.skippedPageNames,
                skippedAssetNames: multiCatalog.skippedAssetNames,
                skippedOtherNames: multiCatalog.skippedOtherNames,
                noIdNames: multiCatalog.noIdNames,
              });
              return;
            }
            const catalog: SetFolderLocaleCatalog = await loadSetFolderLocaleCatalog({
              item: current.item,
              selectedCount,
            });
            if (catalog.status === "blocked") {
              showBlocked(catalog.reason, catalog.name);
              return;
            }
            if (catalog.status === "none" || catalog.status === "http") {
              showHttpOrNone(
                catalog.status,
                catalog.status === "http" ? catalog.http : undefined,
              );
              return;
            }
            setSetFolderLocaleDialog({
              folderId: catalog.folderId,
              currentCode: catalog.currentCode,
              choices: catalog.choices,
              props: catalog.props,
              busy: false,
              error: "",
              multi: false,
              targets: [],
              skippedPageNames: [],
              skippedAssetNames: [],
              skippedOtherNames: [],
              noIdNames: [],
            });
          })();
          break;
        }
        case "content-set-folder-display-format": {
          const current = selectionRef.current;
          const selectedCount = multiSelectedItemsRef.current.size;
          const checked = Array.from(multiSelectedItemsRef.current.values());
          void (async () => {
            setSetFolderDisplayFormatNotice(null);
            setSetFolderDisplayFormatDialog(null);
            const showBlocked = (reason: string, name: string) => {
              const key =
                reason === "page"
                  ? EXPLORER_MSG.SET_FOLDER_DISPLAY_FORMAT_PAGE
                  : reason === "asset"
                    ? EXPLORER_MSG.SET_FOLDER_DISPLAY_FORMAT_ASSET
                    : reason === "not-folder"
                      ? EXPLORER_MSG.SET_FOLDER_DISPLAY_FORMAT_NOT_FOLDER
                      : reason === "multi"
                        ? EXPLORER_MSG.SET_FOLDER_DISPLAY_FORMAT_MULTI
                        : reason === "no-id"
                          ? EXPLORER_MSG.SET_FOLDER_DISPLAY_FORMAT_NO_ID
                          : EXPLORER_MSG.SET_FOLDER_DISPLAY_FORMAT_EMPTY;
              const text = name ? `${message(key)}: ${name}` : message(key);
              setSetFolderDisplayFormatNotice({
                kind: "error",
                reason,
                displayFormatId: "",
                displayFormatName: "",
                text,
              });
            };
            const showHttpOrNone = (
              status: "none" | "http",
              http?: 400 | 403 | 409 | "other",
            ) => {
              const httpKey =
                status === "http" && http === 400
                  ? EXPLORER_MSG.SET_FOLDER_DISPLAY_FORMAT_HTTP_400
                  : status === "http" && http === 403
                    ? EXPLORER_MSG.SET_FOLDER_DISPLAY_FORMAT_HTTP_403
                    : status === "http" && http === 409
                      ? EXPLORER_MSG.SET_FOLDER_DISPLAY_FORMAT_HTTP_409
                      : status === "http"
                        ? EXPLORER_MSG.SET_FOLDER_DISPLAY_FORMAT_FAILED
                        : EXPLORER_MSG.SET_FOLDER_DISPLAY_FORMAT_NONE;
              setSetFolderDisplayFormatNotice({
                kind: "error",
                reason: status === "http" ? `http-${http}` : "none",
                displayFormatId: "",
                displayFormatName: "",
                text: message(httpKey),
              });
            };
            if (selectedCount >= 2) {
              const multiCatalog: SetFolderDisplayFormatMultiCatalog =
                await loadSetFolderDisplayFormatMultiCatalog({ items: checked });
              if (multiCatalog.status === "blocked") {
                showBlocked(multiCatalog.reason, multiCatalog.name);
                return;
              }
              if (multiCatalog.status === "none" || multiCatalog.status === "http") {
                showHttpOrNone(
                  multiCatalog.status,
                  multiCatalog.status === "http" ? multiCatalog.http : undefined,
                );
                return;
              }
              setSetFolderDisplayFormatDialog({
                folderId: multiCatalog.targets[0]?.folderId ?? "",
                currentId: multiCatalog.currentId,
                choices: multiCatalog.choices,
                props: multiCatalog.props,
                busy: false,
                error: "",
                multi: true,
                targets: multiCatalog.targets,
                skippedPageNames: multiCatalog.skippedPageNames,
                skippedAssetNames: multiCatalog.skippedAssetNames,
                skippedOtherNames: multiCatalog.skippedOtherNames,
                noIdNames: multiCatalog.noIdNames,
              });
              return;
            }
            const catalog: SetFolderDisplayFormatCatalog =
              await loadSetFolderDisplayFormatCatalog({
                item: current.item,
                selectedCount,
              });
            if (catalog.status === "blocked") {
              showBlocked(catalog.reason, catalog.name);
              return;
            }
            if (catalog.status === "none" || catalog.status === "http") {
              showHttpOrNone(
                catalog.status,
                catalog.status === "http" ? catalog.http : undefined,
              );
              return;
            }
            setSetFolderDisplayFormatDialog({
              folderId: catalog.folderId,
              currentId: catalog.currentId,
              choices: catalog.choices,
              props: catalog.props,
              busy: false,
              error: "",
              multi: false,
              targets: [],
              skippedPageNames: [],
              skippedAssetNames: [],
              skippedOtherNames: [],
              noIdNames: [],
            });
          })();
          break;
        }
        case "content-set-folder-allowed-sites": {
          const current = selectionRef.current;
          const selectedCount = multiSelectedItemsRef.current.size;
          const checked = Array.from(multiSelectedItemsRef.current.values());
          void (async () => {
            setSetFolderAllowedSitesNotice(null);
            setSetFolderAllowedSitesDialog(null);
            const showBlocked = (reason: string, name: string) => {
              const key =
                reason === "page"
                  ? EXPLORER_MSG.SET_FOLDER_ALLOWED_SITES_PAGE
                  : reason === "asset"
                    ? EXPLORER_MSG.SET_FOLDER_ALLOWED_SITES_ASSET
                    : reason === "not-folder"
                      ? EXPLORER_MSG.SET_FOLDER_ALLOWED_SITES_NOT_FOLDER
                      : reason === "multi"
                        ? EXPLORER_MSG.SET_FOLDER_ALLOWED_SITES_MULTI
                        : reason === "no-id"
                          ? EXPLORER_MSG.SET_FOLDER_ALLOWED_SITES_NO_ID
                          : EXPLORER_MSG.SET_FOLDER_ALLOWED_SITES_EMPTY;
              const text = name ? `${message(key)}: ${name}` : message(key);
              setSetFolderAllowedSitesNotice({
                kind: "error",
                reason,
                allowedSites: "",
                allowedSiteNames: "",
                text,
              });
            };
            const showHttpOrNone = (
              status: "none" | "http",
              http?: 400 | 403 | 409 | "other",
            ) => {
              const httpKey =
                status === "http" && http === 400
                  ? EXPLORER_MSG.SET_FOLDER_ALLOWED_SITES_HTTP_400
                  : status === "http" && http === 403
                    ? EXPLORER_MSG.SET_FOLDER_ALLOWED_SITES_HTTP_403
                    : status === "http" && http === 409
                      ? EXPLORER_MSG.SET_FOLDER_ALLOWED_SITES_HTTP_409
                      : status === "http"
                        ? EXPLORER_MSG.SET_FOLDER_ALLOWED_SITES_FAILED
                        : EXPLORER_MSG.SET_FOLDER_ALLOWED_SITES_NONE;
              setSetFolderAllowedSitesNotice({
                kind: "error",
                reason: status === "http" ? `http-${http}` : "none",
                allowedSites: "",
                allowedSiteNames: "",
                text: message(httpKey),
              });
            };
            if (selectedCount >= 2) {
              const multiCatalog: SetFolderAllowedSitesMultiCatalog =
                await loadSetFolderAllowedSitesMultiCatalog({ items: checked });
              if (multiCatalog.status === "blocked") {
                showBlocked(multiCatalog.reason, multiCatalog.name);
                return;
              }
              if (multiCatalog.status === "none" || multiCatalog.status === "http") {
                showHttpOrNone(
                  multiCatalog.status,
                  multiCatalog.status === "http" ? multiCatalog.http : undefined,
                );
                return;
              }
              setSetFolderAllowedSitesDialog({
                folderId: multiCatalog.targets[0]?.folderId ?? "",
                currentSites: multiCatalog.currentSites,
                choices: multiCatalog.choices,
                props: multiCatalog.props,
                busy: false,
                error: "",
                multi: true,
                targets: multiCatalog.targets,
                skippedPageNames: multiCatalog.skippedPageNames,
                skippedAssetNames: multiCatalog.skippedAssetNames,
                skippedOtherNames: multiCatalog.skippedOtherNames,
                noIdNames: multiCatalog.noIdNames,
              });
              return;
            }
            const catalog: SetFolderAllowedSitesCatalog =
              await loadSetFolderAllowedSitesCatalog({
                item: current.item,
                selectedCount,
              });
            if (catalog.status === "blocked") {
              showBlocked(catalog.reason, catalog.name);
              return;
            }
            if (catalog.status === "none" || catalog.status === "http") {
              showHttpOrNone(
                catalog.status,
                catalog.status === "http" ? catalog.http : undefined,
              );
              return;
            }
            setSetFolderAllowedSitesDialog({
              folderId: catalog.folderId,
              currentSites: catalog.currentSites,
              choices: catalog.choices,
              props: catalog.props,
              busy: false,
              error: "",
              multi: false,
              targets: [],
              skippedPageNames: [],
              skippedAssetNames: [],
              skippedOtherNames: [],
              noIdNames: [],
            });
          })();
          break;
        }
        case "content-change-page-template": {
          const current = selectionRef.current;
          const selectedCount = multiSelectedItemsRef.current.size;
          void (async () => {
            setChangePageTemplateNotice(null);
            setChangePageTemplateDialog(null);
            const catalog: ChangePageTemplateCatalog = await loadChangePageTemplateCatalog({
              item: current.item,
              selectedCount,
            });
            if (catalog.status === "blocked") {
              const key =
                catalog.reason === "folder"
                  ? EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_FOLDER
                  : catalog.reason === "asset"
                    ? EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_ASSET
                    : catalog.reason === "multi"
                      ? EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_MULTI
                      : catalog.reason === "not-page"
                        ? EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_NOT_PAGE
                        : catalog.reason === "no-id"
                          ? EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_NO_ID
                          : EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_EMPTY;
              const text =
                (catalog.reason === "folder" ||
                  catalog.reason === "asset" ||
                  catalog.reason === "not-page") &&
                catalog.name
                  ? `${message(key)}: ${catalog.name}`
                  : message(key);
              setChangePageTemplateNotice({
                kind: "error",
                reason: catalog.reason,
                templateId: "",
                templateName: "",
                text,
              });
              return;
            }
            if (catalog.status === "none" || catalog.status === "http") {
              const httpKey =
                catalog.status === "http" && catalog.http === 400
                  ? EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_HTTP_400
                  : catalog.status === "http" && catalog.http === 403
                    ? EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_HTTP_403
                    : catalog.status === "http" && catalog.http === 409
                      ? EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_HTTP_409
                      : catalog.status === "http"
                        ? EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_FAILED
                        : EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_NONE;
              setChangePageTemplateNotice({
                kind: "error",
                reason: catalog.status === "http" ? `http-${catalog.http}` : "none",
                templateId: "",
                templateName: "",
                text: message(httpKey),
              });
              return;
            }
            setChangePageTemplateDialog({
              itemId: catalog.itemId,
              currentId: catalog.currentId,
              choices: catalog.choices,
              busy: false,
              error: "",
            });
          })();
          break;
        }
        case "content-set-community": {
          const current = selectionRef.current;
          const selectedCount = multiSelectedItemsRef.current.size;
          const checked = Array.from(multiSelectedItemsRef.current.values());
          void (async () => {
            setSetCommunityNotice(null);
            setSetCommunityDialog(null);
            if (selectedCount >= 2) {
              const multiCatalog: SetCommunityMultiCatalog =
                await loadSetCommunityMultiCatalog({ items: checked });
              if (multiCatalog.status === "blocked") {
                const key =
                  multiCatalog.reason === "folder"
                    ? EXPLORER_MSG.SET_COMMUNITY_FOLDER
                    : multiCatalog.reason === "not-item"
                      ? EXPLORER_MSG.SET_COMMUNITY_NOT_ITEM
                      : multiCatalog.reason === "no-id"
                        ? EXPLORER_MSG.SET_COMMUNITY_NO_ID
                        : multiCatalog.reason === "multi"
                          ? EXPLORER_MSG.SET_COMMUNITY_MULTI
                          : EXPLORER_MSG.SET_COMMUNITY_EMPTY;
                const text =
                  multiCatalog.reason === "folder" && multiCatalog.name
                    ? `${message(key)}: ${multiCatalog.name}`
                    : message(key);
                setSetCommunityNotice({
                  kind: "error",
                  reason: multiCatalog.reason,
                  communityId: "",
                  communityName: "",
                  text,
                });
                return;
              }
              if (multiCatalog.status === "none" || multiCatalog.status === "http") {
                const httpKey =
                  multiCatalog.status === "http" && multiCatalog.http === 400
                    ? EXPLORER_MSG.SET_COMMUNITY_HTTP_400
                    : multiCatalog.status === "http" && multiCatalog.http === 403
                      ? EXPLORER_MSG.SET_COMMUNITY_HTTP_403
                      : multiCatalog.status === "http" && multiCatalog.http === 409
                        ? EXPLORER_MSG.SET_COMMUNITY_HTTP_409
                        : multiCatalog.status === "http"
                          ? EXPLORER_MSG.SET_COMMUNITY_FAILED
                          : EXPLORER_MSG.SET_COMMUNITY_NONE;
                setSetCommunityNotice({
                  kind: "error",
                  reason:
                    multiCatalog.status === "http"
                      ? `http-${multiCatalog.http}`
                      : "none",
                  communityId: "",
                  communityName: "",
                  text: message(httpKey),
                });
                return;
              }
              setSetCommunityDialog({
                itemId: multiCatalog.targets[0]?.itemId ?? "",
                currentId: multiCatalog.currentId,
                choices: multiCatalog.choices,
                busy: false,
                error: "",
                multi: true,
                targets: multiCatalog.targets,
                skippedFolderNames: multiCatalog.skippedFolderNames,
              });
              return;
            }
            const catalog: SetCommunityCatalog = await loadSetCommunityCatalog({
              item: current.item,
              selectedCount,
            });
            if (catalog.status === "blocked") {
              const key =
                catalog.reason === "folder"
                  ? EXPLORER_MSG.SET_COMMUNITY_FOLDER
                  : catalog.reason === "multi"
                    ? EXPLORER_MSG.SET_COMMUNITY_MULTI
                    : catalog.reason === "not-item"
                      ? EXPLORER_MSG.SET_COMMUNITY_NOT_ITEM
                      : catalog.reason === "no-id"
                        ? EXPLORER_MSG.SET_COMMUNITY_NO_ID
                        : EXPLORER_MSG.SET_COMMUNITY_EMPTY;
              const text =
                catalog.reason === "folder" && catalog.name
                  ? `${message(key)}: ${catalog.name}`
                  : message(key);
              setSetCommunityNotice({
                kind: "error",
                reason: catalog.reason,
                communityId: "",
                communityName: "",
                text,
              });
              return;
            }
            if (catalog.status === "none" || catalog.status === "http") {
              const httpKey =
                catalog.status === "http" && catalog.http === 400
                  ? EXPLORER_MSG.SET_COMMUNITY_HTTP_400
                  : catalog.status === "http" && catalog.http === 403
                    ? EXPLORER_MSG.SET_COMMUNITY_HTTP_403
                    : catalog.status === "http" && catalog.http === 409
                      ? EXPLORER_MSG.SET_COMMUNITY_HTTP_409
                      : catalog.status === "http"
                        ? EXPLORER_MSG.SET_COMMUNITY_FAILED
                        : EXPLORER_MSG.SET_COMMUNITY_NONE;
              setSetCommunityNotice({
                kind: "error",
                reason: catalog.status === "http" ? `http-${catalog.http}` : "none",
                communityId: "",
                communityName: "",
                text: message(httpKey),
              });
              return;
            }
            setSetCommunityDialog({
              itemId: catalog.itemId,
              currentId: catalog.currentId,
              choices: catalog.choices,
              busy: false,
              error: "",
              multi: false,
              targets: [],
              skippedFolderNames: [],
            });
          })();
          break;
        }
        case "content-mobile-preview": {
          const current = selectionRef.current;
          const result = resolveMobilePreviewTarget({ item: current.item });
          if (result.status === "ready") {
            setMobilePreviewNotice({
              kind: "opened",
              reason: "",
              url: result.url,
              text: message(EXPLORER_MSG.MOBILE_PREVIEW_OPENED),
            });
            // Restore target must outlive the menu: activateItem unmounts
            // the Mobile preview menu item right after this command runs,
            // so capturing document.activeElement here would strand the
            // drawer's focus restore on a detached node. Pass the
            // persistent Content menu trigger instead (#9804).
            const contentMenuTrigger =
              document.querySelector<HTMLElement>(
                '[data-testid="explorer-menu-content"]',
              );
            void openPreviewDrawer(
              current.item as PSPathItem,
              "mobile",
              contentMenuTrigger,
            );
            break;
          }
          if (result.status === "none") {
            setMobilePreviewNotice({
              kind: "error",
              reason: "none",
              url: "",
              text: message(EXPLORER_MSG.MOBILE_PREVIEW_NONE),
            });
            break;
          }
          if (result.status === "folder") {
            setMobilePreviewNotice({
              kind: "error",
              reason: "folder",
              url: "",
              text: message(EXPLORER_MSG.MOBILE_PREVIEW_FOLDER)
                .split("{name}")
                .join(result.name),
            });
            break;
          }
          if (result.status === "not-page") {
            setMobilePreviewNotice({
              kind: "error",
              reason: "not-page",
              url: "",
              text: message(EXPLORER_MSG.MOBILE_PREVIEW_NOT_PAGE)
                .split("{name}")
                .join(result.name),
            });
            break;
          }
          setMobilePreviewNotice({
            kind: "error",
            reason: "no-target",
            url: "",
            text: message(EXPLORER_MSG.MOBILE_PREVIEW_NO_TARGET),
          });
          break;
        }
        case "content-subfolder-copy":
          // Only open when a folder is in context; menu item is disabled otherwise.
          if (sourceFolderPathForCopy) {
            if (!showSubfolderCopy) {
              const contentMenu = document.querySelector<HTMLElement>(
                '[data-testid="explorer-menu-content"]',
              );
              captureDialogOpener(contentMenu ?? document.activeElement);
            }
            setShowSubfolderCopy((v) => !v);
          }
          break;
        case "view-refresh":
          handleRefreshListAndTree();
          break;
        case "view-security":
          setShowSecurity((v) => !v);
          break;
        case "view-item-properties":
          setItemPropertiesReadOnly(false);
          setShowItemProperties((v) => !v);
          break;
        case "view-translations":
          setShowTranslations((v) => !v);
          break;
        case "view-relationships":
          setShowRelationships((v) => !v);
          break;
        case "view-dependencies":
          setShowDependencies((v) => !v);
          break;
        case "view-clipboard":
          setShowClipboard((v) => !v);
          break;
        case "view-recent":
          setShowRecent((v) => !v);
          break;
        case "view-favorites":
          setShowFavorites((v) => !v);
          break;
        case "help-explorer":
          // Product help site — open in a new tab when available.
          if (typeof window !== "undefined") {
            window.open(
              "https://percussioncmshelp.intsof.com/",
              "_blank",
              "noopener,noreferrer",
            );
          }
          break;
        case "help-about":
          captureDialogOpener(document.activeElement);
          setShowAbout(true);
          break;
        default:
          break;
      }
    },
    [
      handleAddToClipboard,
      handleRefreshListAndTree,
      siteNameForCopy,
      sourceFolderPathForCopy,
      showSubfolderCopy,
      openBulkConfirm,
      confirmViaDialog,
      openPreviewDrawer,
    ],
  );

  useDialogEscape(showSubfolderCopy, false, dismissSubfolderCopy);

  useEffect(() => {
    if (!showSubfolderCopy) {
      return;
    }
    function onDocMouseDown(e: MouseEvent): void {
      const target = e.target;
      if (!(target instanceof Node)) {
        return;
      }
      const panel = subfolderCopyPanelRef.current;
      if (panel && panel.contains(target)) {
        return;
      }
      const menuBar = document.querySelector(
        '[data-testid="explorer-menu-bar"]',
      );
      if (menuBar instanceof Node && menuBar.contains(target)) {
        return;
      }
      setShowSubfolderCopy(false);
    }
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
  }, [showSubfolderCopy]);

  const folderForActions: PSPathItem | null =
    selection.item && isFolder(selection.item)
      ? selection.item
      : selection.folderPath
        ? ({
            id: securityFolderId,
            path: selection.folderPath,
            name: selection.folderPath,
            type: "folder",
            accessLevel: "WRITE",
          } as PSPathItem)
        : null;

  // Resolve the folder id for security/properties: prefer a selected
  // folder row, otherwise look up the active folder path (tree navigation
  // sets item=null and only folderPath). Without path resolution ADMIN
  // could not open ACL for the folder they are browsing (#2410).
  useEffect(() => {
    let cancelled = false;
    async function resolve(): Promise<void> {
      if (selection.item && isFolder(selection.item) && selection.item.id) {
        if (!cancelled) setSecurityFolderId(String(selection.item.id));
        return;
      }
      const path = selection.folderPath;
      // Skip root / blank before calling any injector — custom resolveFolderId
      // implementations (and default findItemByPath) must not GET path/item/ (#3468).
      if (!path || !isFolderIdLookupPath(path)) {
        if (!cancelled) setSecurityFolderId(undefined);
        return;
      }
      try {
        const id = await resolveFolderId(path);
        if (!cancelled) setSecurityFolderId(id);
      } catch {
        // Custom injectors may reject; defaultResolveFolderId already swallows.
        // Treat failure as unresolved so security stays read-only hint, not crash.
        if (!cancelled) setSecurityFolderId(undefined);
      }
    }
    void resolve();
    return () => {
      cancelled = true;
    };
  }, [selection.item, selection.folderPath, resolveFolderId]);

  return (
    <div
      style={
        hasOpenSidePanel
          ? {
              ...shellStyleWithPanels,
              gridTemplateRows: "auto auto 1fr auto",
              gridTemplateAreas:
                '"header header" "panels panels" "tree list" "status status"',
            }
          : {
              ...shellStyle,
              gridTemplateRows: "auto 1fr auto",
              gridTemplateAreas: '"header header" "tree list" "status status"',
            }
      }
      role="application"
      aria-label={message(EXPLORER_MSG.TITLE)}
      data-testid="content-explorer-shell"
      data-selected-item-id={selection.item?.id != null ? String(selection.item.id) : ""}
      data-selected-folder-path={selection.folderPath ?? ""}
      data-selected-item-kind={resolvePublishKind(selection.item)}
    >
      <header style={headerStyle}>
        <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: 1 }}>
          <h1 style={headerTitleStyle}>{message(EXPLORER_MSG.TITLE)}</h1>
          <ExplorerMenuBar
            showSearch={showSearch}
            showSecurity={showSecurity}
            showItemProperties={showItemProperties}
            showTranslations={showTranslations}
            showRelationships={showRelationships}
            showDependencies={showDependencies}
            hasDependencyItem={hasDependencyItem}
            showClipboard={showClipboard}
            showRecent={showRecent}
            showFavorites={showFavorites}
            showSiteCreate={showSiteCreate}
            showSiteCopy={showSiteCopy}
            showSiteRename={showSiteRename}
            showSubfolderCopy={showSubfolderCopy}
            multiSelectedCount={multiSelectedIds.size}
            hasSiteContext={hasSiteContext}
            hasFolderContext={hasFolderContext}
            displayFormats={displayFormats}
            selectedFormatKey={selectedFormatKey}
            displayFormatLoadError={displayFormatLoadError}
            onSelectFormat={setSelectedFormatKey}
            onCommand={handleMenuBarCommand}
          />
          <ExplorerBreadcrumb
            folderPath={selection.folderPath}
            onNavigate={handleBreadcrumbNavigate}
          />
          {folderPathCopyNotice ? (
            <div
              data-testid="explorer-copy-folder-path-status"
              data-kind={folderPathCopyNotice.kind}
              data-copied-path={folderPathCopyNotice.path}
              role="status"
              aria-live="polite"
            >
              {folderPathCopyNotice.text}
            </div>
          ) : null}
          {itemGuidCopyNotice ? (
            <div
              data-testid="explorer-copy-item-guid-status"
              data-kind={itemGuidCopyNotice.kind}
              data-copied-guid={itemGuidCopyNotice.guid}
              data-reason={itemGuidCopyNotice.reason}
              role="status"
              aria-live="polite"
            >
              {itemGuidCopyNotice.text}
            </div>
          ) : null}
          {setWorkflowNotice ? (
            <div
              data-testid="explorer-set-workflow-status"
              data-kind={setWorkflowNotice.kind}
              data-reason={setWorkflowNotice.reason}
              data-workflow-id={setWorkflowNotice.workflowId}
              data-workflow-name={setWorkflowNotice.workflowName}
              role="status"
              aria-live="polite"
            >
              {setWorkflowNotice.text}
            </div>
          ) : null}
          {setFolderWorkflowNotice ? (
            <div
              data-testid="explorer-set-folder-workflow-status"
              data-kind={setFolderWorkflowNotice.kind}
              data-reason={setFolderWorkflowNotice.reason}
              data-workflow-id={setFolderWorkflowNotice.workflowId}
              data-workflow-name={setFolderWorkflowNotice.workflowName}
              role="status"
              aria-live="polite"
            >
              {setFolderWorkflowNotice.text}
            </div>
          ) : null}
          {setFolderCommunityNotice ? (
            <div
              data-testid="explorer-set-folder-community-status"
              data-kind={setFolderCommunityNotice.kind}
              data-reason={setFolderCommunityNotice.reason}
              data-community-id={setFolderCommunityNotice.communityId}
              data-community-name={setFolderCommunityNotice.communityName}
              role="status"
              aria-live="polite"
            >
              {setFolderCommunityNotice.text}
            </div>
          ) : null}
          {setFolderLocaleNotice ? (
            <div
              data-testid="explorer-set-folder-locale-status"
              data-kind={setFolderLocaleNotice.kind}
              data-reason={setFolderLocaleNotice.reason}
              data-locale={setFolderLocaleNotice.localeCode}
              data-locale-name={setFolderLocaleNotice.localeName}
              role="status"
              aria-live="polite"
            >
              {setFolderLocaleNotice.text}
            </div>
          ) : null}
          {setFolderDisplayFormatNotice ? (
            <div
              data-testid="explorer-set-folder-display-format-status"
              data-kind={setFolderDisplayFormatNotice.kind}
              data-reason={setFolderDisplayFormatNotice.reason}
              data-format-id={setFolderDisplayFormatNotice.displayFormatId}
              data-format-name={setFolderDisplayFormatNotice.displayFormatName}
              role="status"
              aria-live="polite"
            >
              {setFolderDisplayFormatNotice.text}
            </div>
          ) : null}
          {setFolderAllowedSitesNotice ? (
            <div
              data-testid="explorer-set-folder-allowed-sites-status"
              data-kind={setFolderAllowedSitesNotice.kind}
              data-reason={setFolderAllowedSitesNotice.reason}
              data-allowed-sites={setFolderAllowedSitesNotice.allowedSites}
              data-allowed-site-names={setFolderAllowedSitesNotice.allowedSiteNames}
              role="status"
              aria-live="polite"
            >
              {setFolderAllowedSitesNotice.text}
            </div>
          ) : null}
          {setCommunityNotice ? (
            <div
              data-testid="explorer-set-community-status"
              data-kind={setCommunityNotice.kind}
              data-reason={setCommunityNotice.reason}
              data-community-id={setCommunityNotice.communityId}
              data-community-name={setCommunityNotice.communityName}
              role="status"
              aria-live="polite"
            >
              {setCommunityNotice.text}
            </div>
          ) : null}
          {changePageTemplateNotice ? (
            <div
              data-testid="explorer-change-page-template-status"
              data-kind={changePageTemplateNotice.kind}
              data-reason={changePageTemplateNotice.reason}
              data-page-template-id={changePageTemplateNotice.templateId}
              data-page-template-name={changePageTemplateNotice.templateName}
              role="status"
              aria-live="polite"
            >
              {changePageTemplateNotice.text}
            </div>
          ) : null}
          {mobilePreviewNotice ? (
            <div
              data-testid="explorer-mobile-preview-status"
              data-kind={mobilePreviewNotice.kind}
              data-reason={mobilePreviewNotice.reason}
              data-preview-url={mobilePreviewNotice.url}
              role="status"
              aria-live="polite"
            >
              {mobilePreviewNotice.text}
            </div>
          ) : null}
          <ExplorerListColumnsPanel
            folderPath={selection.folderPath}
            selectedSources={sessionColumnSources}
            onSaved={setSessionColumnSources}
          />
          <div style={toolRowStyle}>
            <ReducedActions
              ref={reducedActionsRef}
              item={selection.item}
              folder={folderForActions}
              handlers={handlers}
              hasPreviewHandler={hasPreviewHandler}
              onError={handleActionError}
              checkedItems={Array.from(multiSelectedItems.values())}
              onUploaded={() => handleRefreshListAndTree()}
            />
          </div>
          <div
            style={serverActionsRegionStyle}
            data-testid="explorer-server-actions"
            role="group"
            aria-label={message(EXPLORER_MSG.SERVER_ACTIONS_ARIA)}
          >
            <span
              data-testid="explorer-server-actions-label"
              style={serverActionsLabelStyle}
            >
              {message(EXPLORER_MSG.SERVER_ACTIONS_LABEL)}
            </span>
            <div style={{ flex: "1 1 auto", minWidth: 0 }}>
              {flushCacheStatus ? (
                <div
                  data-testid="explorer-flush-cache-status"
                  data-kind="success"
                  role="status"
                  aria-live="polite"
                  style={{ color: "#166534", fontSize: "0.85rem", padding: "4px 0" }}
                >
                  {flushCacheStatus}
                </div>
              ) : null}
              {menuLoadError || actionInvokeError ? (
                <div
                  data-testid="explorer-server-actions-error"
                  role="status"
                  aria-live="polite"
                  style={{ color: "#b00020", fontSize: "0.85rem", padding: "4px 0" }}
                >
                  {menuLoadError ? (
                    <>
                      {message(EXPLORER_MSG.SERVER_ACTIONS_LOAD_ERROR)}
                      {menuLoadError !==
                      message(EXPLORER_MSG.SERVER_ACTIONS_LOAD_ERROR)
                        ? `: ${menuLoadError}`
                        : null}
                    </>
                  ) : (
                    actionInvokeError
                  )}
                </div>
              ) : null}
              {identityError ? (
                <div
                  data-testid="explorer-identity-error"
                  role="alert"
                  style={{ color: "#b00020", fontSize: "0.85rem", padding: "4px 0" }}
                >
                  {identityError !== message(EXPLORER_MSG.IDENTITY_LOAD_ERROR)
                    ? identityError
                    : message(EXPLORER_MSG.IDENTITY_LOAD_ERROR)}{" "}
                  <button
                    type="button"
                    data-testid="explorer-identity-retry"
                    onClick={() => {
                      setIdentityError(null);
                      setIdentityReload((n) => n + 1);
                    }}
                    style={{ minHeight: "44px", minWidth: "44px", padding: "8px 12px" }}
                  >
                    {message(EXPLORER_MSG.IDENTITY_RETRY)}
                  </button>
                </div>
              ) : null}
              <ActionToolbar
                actions={menuActions}
                ariaLabel={message(EXPLORER_MSG.SERVER_ACTIONS_ARIA)}
                onInvoke={handleMenuInvoke}
                slot={slot}
              />
              {/*
                * Selected-page Favorites toggle (#9824, parent #4530), in the
                * item action toolbar beside the server actions. Only
                * bookmarkable (non-folder, id-bearing) selections render the
                * star; folders and folder-only selections show nothing.
                */}
              {isBookmarkableExplorerRow(selection.item) ? (
                <button
                  type="button"
                  data-testid="explorer-toggle-favorite-selected"
                  data-bookmarked={isFavorite(selection.item?.id) ? "true" : "false"}
                  aria-pressed={isFavorite(selection.item?.id)}
                  aria-label={`${message(
                    isFavorite(selection.item?.id)
                      ? EXPLORER_MSG.FAVORITES_REMOVE
                      : EXPLORER_MSG.FAVORITES_ADD,
                  )}: ${selection.item?.name ?? ""}`}
                  title={message(
                    hasPendingBookmark(
                      favoritePendingIds,
                      selection.item?.id,
                    )
                      ? EXPLORER_MSG.FAVORITES_UPDATING
                      : isFavorite(selection.item?.id)
                        ? EXPLORER_MSG.FAVORITES_REMOVE
                        : EXPLORER_MSG.FAVORITES_ADD,
                  )}
                  disabled={hasPendingBookmark(
                    favoritePendingIds,
                    selection.item?.id,
                  )}
                  onClick={() => {
                    if (selection.item) {
                      handleToggleRowFavorite(selection.item);
                    }
                  }}
                  style={{ marginLeft: 6 }}
                >
                  <span aria-hidden="true">
                    {isFavorite(selection.item?.id) ? "★" : "☆"}
                  </span>{" "}
                  {message(EXPLORER_MSG.FAVORITES_TITLE)}
                </button>
              ) : null}
            </div>
          </div>
          <CheckoutOwnerPanel
            // Same eligibility as the checkout trio (#6838): any non-folder
            // row with an id, including generic custom-type rows without a
            // recognized type name (isPageOrAssetContentType is false for
            // untyped rows, which hid the owner line after Check Out).
            itemId={
              isWorkflowEligibleItem(selection.item)
                ? (selection.item!.id ?? null)
                : null
            }
            reloadToken={checkoutOwnerReload}
          />
          {/* Always-visible refresh residual (#2733); View menu also has Refresh (#2731). */}
          <div
            style={toolRowStyle}
            data-testid="explorer-view-tools"
            role="toolbar"
            aria-label={message(EXPLORER_MSG.VIEW_TOOLS_ARIA)}
          >
            <button
              type="button"
              data-testid="explorer-view-tool-search"
              aria-pressed={showSearch}
              aria-expanded={showSearch}
              aria-controls="explorer-search-panel"
              aria-label={message(EXPLORER_MSG.TOGGLE_SEARCH_ARIA)}
              aria-keyshortcuts="Control+F Meta+F"
              title={message(EXPLORER_MSG.TOGGLE_SEARCH_ARIA)}
              onClick={() => handleMenuBarCommand("view-search")}
            >
              {message(EXPLORER_MSG.SEARCH_TITLE)}
            </button>
            {/* Always-visible Folder Security (#3268 / #2410). View menu
                keeps explorer-menu-view-security (#2731). Playwright
                us4-acl locates explorer-toggle-security without opening
                the View dropdown — one toolbar control, not two. */}
            <button
              type="button"
              data-testid="explorer-toggle-security"
              aria-pressed={showSecurity}
              aria-expanded={showSecurity}
              aria-controls="explorer-security-panel"
              aria-label={message(EXPLORER_MSG.TOGGLE_SECURITY_ARIA)}
              title={message(EXPLORER_MSG.TOGGLE_SECURITY_ARIA)}
              onClick={() => handleMenuBarCommand("view-security")}
            >
              {message(EXPLORER_MSG.SECURITY_TITLE)}
            </button>
            <button
              type="button"
              data-testid="explorer-toggle-item-properties"
              aria-pressed={showItemProperties}
              aria-expanded={showItemProperties}
              aria-controls="explorer-item-properties-panel"
              aria-label={message(EXPLORER_MSG.TOGGLE_ITEM_PROPS_ARIA)}
              title={message(EXPLORER_MSG.TOGGLE_ITEM_PROPS_ARIA)}
              onClick={() => handleMenuBarCommand("view-item-properties")}
            >
              {message(EXPLORER_MSG.ITEM_PROPS_TITLE)}
            </button>
            <button
              type="button"
              data-testid="explorer-refresh-list"
              aria-label={message(EXPLORER_MSG.ACTION_REFRESH_ARIA)}
              aria-keyshortcuts="F5"
              title={message(EXPLORER_MSG.SHORTCUT_REFRESH_HINT)}
              onClick={handleRefreshListAndTree}
            >
              {message(EXPLORER_MSG.ACTION_REFRESH)}
            </button>
            <button
              type="button"
              data-testid="explorer-view-tool-recent"
              aria-pressed={showRecent}
              aria-expanded={showRecent}
              aria-controls="explorer-recent-panel"
              aria-label={message(EXPLORER_MSG.TOGGLE_RECENT_ARIA)}
              title={message(EXPLORER_MSG.TOGGLE_RECENT_ARIA)}
              onClick={() => handleMenuBarCommand("view-recent")}
            >
              {message(EXPLORER_MSG.RECENT_TITLE)}
            </button>
            {/* Favorites (bookmarked pages) toggle (#9824, parent #4530). */}
            <button
              type="button"
              data-testid="explorer-view-tool-favorites"
              aria-pressed={showFavorites}
              aria-expanded={showFavorites}
              aria-controls="explorer-favorites-panel"
              aria-label={message(EXPLORER_MSG.TOGGLE_FAVORITES_ARIA)}
              title={message(EXPLORER_MSG.TOGGLE_FAVORITES_ARIA)}
              onClick={() => handleMenuBarCommand("view-favorites")}
            >
              {message(EXPLORER_MSG.FAVORITES_TITLE)}
            </button>
          </div>
          {/* Favorites load/action error notice (#9824). */}
          {favoritesError ? (
            <div
              role="alert"
              data-testid="explorer-favorites-error"
              style={{ color: "#b00020", fontSize: "0.85rem", padding: "4px 0" }}
            >
              {favoritesError}
            </div>
          ) : null}
        </div>
      </header>
      {error && (
        <div
          style={{ ...errorStateStyle, gridColumn: "1 / -1" }}
          role="alert"
          aria-live="assertive"
        >
          {message(EXPLORER_MSG.ERROR_GENERIC)}: {error}
        </div>
      )}
      {multiCopyStatus ? (
        <div
          data-testid="explorer-multi-copy-result"
          data-outcome={multiCopyStatus.outcome}
          role={multiCopyStatus.outcome === "success" ? "status" : "alert"}
          aria-live={multiCopyStatus.outcome === "success" ? "polite" : "assertive"}
          style={{
            gridColumn: "1 / -1",
            padding: "8px 12px",
            background:
              multiCopyStatus.outcome === "success"
                ? EXPLORER_DROP_SUCCESS_BACKGROUND
                : EXPLORER_DROP_ERROR_BACKGROUND,
            color: EXPLORER_DROP_STATUS_TEXT,
          }}
        >
          {multiCopyStatus.text}
        </div>
      ) : null}
      {multiCopyOpen ? (
        <CopyDestinationPickerDialog
          defaultPath={selection.folderPath ?? "/"}
          onPick={(target) => {
            setMultiCopyOpen(false);
            const items = Array.from(multiSelectedItemsRef.current.values());
            void copyCheckedItemsToFolder(
              items,
              target,
              (sourcePath, targetPath) =>
                copyFolderItem({ sourcePath, targetPath }),
              (sourcePath, targetPath) =>
                copyFolder({ sourcePath, targetPath }),
            ).then((result) => {
              setMultiCopyStatus({
                text: formatMultiFolderCopyStatus(result, target),
                outcome: multiCopyOutcome(result),
              });
              if (result.copiedNames.length > 0) {
                setListEpoch((n) => n + 1);
              }
            });
          }}
          onCancel={() => setMultiCopyOpen(false)}
        />
      ) : null}
      {multiMoveStatus ? (
        <div
          data-testid="explorer-multi-move-result"
          data-outcome={multiMoveStatus.outcome}
          role={multiMoveStatus.outcome === "success" ? "status" : "alert"}
          aria-live={multiMoveStatus.outcome === "success" ? "polite" : "assertive"}
          style={{
            gridColumn: "1 / -1",
            padding: "8px 12px",
            background:
              multiMoveStatus.outcome === "success"
                ? EXPLORER_DROP_SUCCESS_BACKGROUND
                : EXPLORER_DROP_ERROR_BACKGROUND,
            color: EXPLORER_DROP_STATUS_TEXT,
          }}
        >
          {multiMoveStatus.text}
        </div>
      ) : null}
      {multiMoveOpen ? (
        <MoveDestinationPickerDialog
          defaultPath={selection.folderPath ?? "/"}
          onPick={(target) => {
            setMultiMoveOpen(false);
            const items = Array.from(multiSelectedItemsRef.current.values());
            void moveCheckedItemsToFolder(
              items,
              target,
              (sourcePath, targetPath) =>
                moveFolderItem({ sourcePath, targetPath }),
              (sourcePath, targetPath) =>
                moveFolder({ sourcePath, targetPath }),
            ).then((result) => {
              setMultiMoveStatus({
                text: formatMultiFolderMoveStatus(result, target),
                outcome: multiMoveOutcome(result),
              });
              if (result.movedNames.length > 0) {
                setListEpoch((n) => n + 1);
              }
            });
          }}
          onCancel={() => setMultiMoveOpen(false)}
        />
      ) : null}
      {/*
        Bulk recycle result banner (#7037). The region stays mounted and
        only its text changes: a live region that mounts together with its
        text is unreliable, so the empty region renders without banner
        chrome and gains it when a status lands.
      */}
      <div
        data-testid="explorer-multi-recycle-result"
        data-outcome={multiRecycleStatus ? multiRecycleStatus.outcome : undefined}
        role={
          multiRecycleStatus
            ? bulkConfirmLiveProps(multiRecycleStatus.outcome).role
            : "status"
        }
        aria-live={
          multiRecycleStatus
            ? bulkConfirmLiveProps(multiRecycleStatus.outcome).live
            : "polite"
        }
        style={
          multiRecycleStatus
            ? {
                gridColumn: "1 / -1",
                padding: "8px 12px",
                background: bulkConfirmLiveProps(multiRecycleStatus.outcome)
                  .background,
                color: EXPLORER_DROP_STATUS_TEXT,
              }
            : { gridColumn: "1 / -1" }
        }
      >
        {multiRecycleStatus ? multiRecycleStatus.text : ""}
      </div>
      {multiRecycleOpen ? (
        <RecycleConfirmDialog
          onConfirm={() => {
            const items = Array.from(multiSelectedItemsRef.current.values());
            closeBulkConfirm("recycle", null);
            void recycleCheckedItems(
              items,
              (itemPath) => deleteFolderItem(itemPath),
              (itemPath, item) => deleteItem(itemPath, { guid: item.id }),
            ).then((result) => {
              setMultiRecycleStatus({
                text: formatMultiFolderRecycleStatus(result),
                outcome: multiRecycleOutcome(result),
              });
              if (result.recycledNames.length > 0) {
                setListEpoch((n) => n + 1);
              }
            });
          }}
          onCancel={() =>
            closeBulkConfirm("recycle", {
              text: message(EXPLORER_MSG.MULTI_RECYCLE_CANCELLED),
              outcome: "cancelled",
            })
          }
        />
      ) : null}
      {/*
        Bulk purge result banner (#7037). Same persistent-region pattern as
        the recycle banner above: always mounted, text-only swaps.
      */}
      <div
        data-testid="explorer-multi-purge-result"
        data-outcome={multiPurgeStatus ? multiPurgeStatus.outcome : undefined}
        role={
          multiPurgeStatus
            ? bulkConfirmLiveProps(multiPurgeStatus.outcome).role
            : "status"
        }
        aria-live={
          multiPurgeStatus
            ? bulkConfirmLiveProps(multiPurgeStatus.outcome).live
            : "polite"
        }
        style={
          multiPurgeStatus
            ? {
                gridColumn: "1 / -1",
                padding: "8px 12px",
                background: bulkConfirmLiveProps(multiPurgeStatus.outcome)
                  .background,
                color: EXPLORER_DROP_STATUS_TEXT,
              }
            : { gridColumn: "1 / -1" }
        }
      >
        {multiPurgeStatus ? multiPurgeStatus.text : ""}
      </div>
      {multiPurgeOpen ? (
        <PurgeConfirmDialog
          onConfirm={() => {
            const items = Array.from(multiSelectedItemsRef.current.values());
            closeBulkConfirm("purge", null);
            void purgeCheckedItems(items, (guid) => purgeRecycledItem(guid)).then(
              (result) => {
                setMultiPurgeStatus({
                  text: formatMultiSelectPurgeStatus(result),
                  outcome: multiPurgeOutcome(result),
                });
                if (result.purgedNames.length > 0) {
                  setListEpoch((n) => n + 1);
                }
              },
            );
          }}
          onCancel={() =>
            closeBulkConfirm("purge", {
              text: message(EXPLORER_MSG.MULTI_PURGE_CANCELLED),
              outcome: "cancelled",
            })
          }
        />
      ) : null}
      {/*
        Bulk workflow-transition cancel no-op banner (#7526). The
        region stays mounted and only its text changes: a live region that
        mounts together with its text is unreliable, so the empty region
        renders without banner chrome and gains it when a status lands.
      */}
      <div
        data-testid="explorer-bulk-workflow-cancelled"
        role="status"
        aria-live="polite"
        style={
          bulkWorkflowStatus
            ? {
                gridColumn: "1 / -1",
                padding: "8px 12px",
                background: EXPLORER_NEUTRAL_BACKGROUND,
                color: EXPLORER_DROP_STATUS_TEXT,
              }
            : { gridColumn: "1 / -1" }
        }
      >
        {bulkWorkflowStatus ? bulkWorkflowStatus : ""}
      </div>
      {bulkWorkflowRequest ? (
        <BulkWorkflowTransitionDialog
          trigger={bulkWorkflowRequest.trigger}
          items={bulkWorkflowRequest.items}
          commentRequired={bulkWorkflowRequest.commentRequired}
          runBatch={(eligible, comment) =>
            runBulkWorkflowBatch(
              eligible,
              bulkWorkflowRequest.trigger,
              runWorkflowTransition,
              comment,
            )
          }
          onDone={finishBulkWorkflow}
        />
      ) : null}
      {bulkStageRequest ? (
        <BulkStageDialog
          mode={bulkStageRequest.mode}
          items={bulkStageRequest.items}
          onDone={finishBulkStage}
        />
      ) : null}
      {/*
        Bulk Stage / Remove-from-Staging cancel no-op banner (#7037). The
        region stays mounted and only its text changes: a live region that
        mounts together with its text is unreliable, so the empty region
        renders without banner chrome and gains it when a status lands.
      */}
      <div
        data-testid="explorer-bulk-stage-cancelled"
        data-mode={bulkStageStatus ? bulkStageStatus.mode : undefined}
        role="status"
        aria-live="polite"
        style={
          bulkStageStatus
            ? {
                gridColumn: "1 / -1",
                padding: "8px 12px",
                background: EXPLORER_NEUTRAL_BACKGROUND,
                color: EXPLORER_DROP_STATUS_TEXT,
              }
            : { gridColumn: "1 / -1" }
        }
      >
        {bulkStageStatus ? bulkStageStatus.text : ""}
      </div>
      {bulkTakedownRequest ? (
        <BulkTakedownDialog
          items={bulkTakedownRequest.items}
          onDone={finishBulkTakedown}
        />
      ) : null}
      {bulkPublishRequest ? (
        <BulkPublishDialog
          items={bulkPublishRequest.items}
          onDone={finishBulkPublish}
        />
      ) : null}
      {/*
        Bulk Publish Now cancel no-op banner (#9850). The region stays
        mounted and only its text changes: a live region that mounts
        together with its text is unreliable, so the empty region renders
        without banner chrome and gains it when a status lands.
      */}
      <div
        data-testid="explorer-bulk-publish-cancelled"
        role="status"
        aria-live="polite"
        style={
          bulkPublishStatus
            ? {
                gridColumn: "1 / -1",
                padding: "8px 12px",
                background: EXPLORER_NEUTRAL_BACKGROUND,
                color: EXPLORER_DROP_STATUS_TEXT,
              }
            : { gridColumn: "1 / -1" }
        }
      >
        {bulkPublishStatus ?? ""}
      </div>
      {/*
        Bulk Take Down cancel no-op banner (#7741). The region stays
        mounted and only its text changes: a live region that mounts
        together with its text is unreliable, so the empty region renders
        without banner chrome and gains it when a status lands.
      */}
      <div
        data-testid="explorer-bulk-takedown-cancelled"
        role="status"
        aria-live="polite"
        style={
          bulkTakedownStatus
            ? {
                gridColumn: "1 / -1",
                padding: "8px 12px",
                background: EXPLORER_NEUTRAL_BACKGROUND,
                color: EXPLORER_DROP_STATUS_TEXT,
              }
            : { gridColumn: "1 / -1" }
        }
      >
        {bulkTakedownStatus ?? ""}
      </div>
      {takedownRequest ? (
        <TakedownConfirmDialog
          items={takedownRequest.items}
          linkedPaths={takedownRequest.linkedPaths}
          skippedFolders={takedownRequest.skippedFolders}
          onConfirm={() => finishTakedown(true)}
          onCancel={() => finishTakedown(false)}
        />
      ) : null}
      {nativeConfirmRequest ? (
        <ExplorerConfirmDialog
          title={message(EXPLORER_MSG.CONFIRM_DIALOG_TITLE)}
          body={nativeConfirmRequest.body}
          testIdPrefix="explorer-native-confirm"
          onConfirm={() => finishNativeConfirm(true)}
          onCancel={() => finishNativeConfirm(false)}
        />
      ) : null}
      {workflowCommentRequest ? (
        <ExplorerPromptDialog
          label={workflowCommentRequest.label}
          testIdPrefix="explorer-workflow-comment"
          onSubmit={(value) => finishWorkflowComment(value)}
          onCancel={() => finishWorkflowComment(null)}
        />
      ) : null}
      {showAbout ? (
        <ExplorerAboutDialog onClose={() => setShowAbout(false)} />
      ) : null}
      {/*
        Bulk restore result banner (#7037). Same persistent-region pattern:
        always mounted, text-only swaps.
      */}
      <div
        data-testid="explorer-multi-restore-result"
        data-outcome={multiRestoreStatus ? multiRestoreStatus.outcome : undefined}
        role={
          multiRestoreStatus
            ? bulkConfirmLiveProps(multiRestoreStatus.outcome).role
            : "status"
        }
        aria-live={
          multiRestoreStatus
            ? bulkConfirmLiveProps(multiRestoreStatus.outcome).live
            : "polite"
        }
        style={
          multiRestoreStatus
            ? {
                gridColumn: "1 / -1",
                padding: "8px 12px",
                background: bulkConfirmLiveProps(multiRestoreStatus.outcome)
                  .background,
                color: EXPLORER_DROP_STATUS_TEXT,
              }
            : { gridColumn: "1 / -1" }
        }
      >
        {multiRestoreStatus ? multiRestoreStatus.text : ""}
      </div>
      {multiRestoreOpen ? (
        <RestoreConfirmDialog
          onConfirm={() => {
            const items = Array.from(multiSelectedItemsRef.current.values());
            closeBulkConfirm("restore", null);
            void restoreCheckedItems(items, (guid) =>
              restoreRecycledItem(guid),
            ).then((result) => {
              setMultiRestoreStatus({
                text: formatMultiSelectRestoreStatus(result),
                outcome: multiRestoreOutcome(result),
              });
              if (result.restoredNames.length > 0) {
                setListEpoch((n) => n + 1);
              }
            });
          }}
          onCancel={() =>
            closeBulkConfirm("restore", {
              text: message(EXPLORER_MSG.MULTI_RESTORE_CANCELLED),
              outcome: "cancelled",
            })
          }
        />
      ) : null}
      {dropStatus ? (
        <div
          data-testid="explorer-drop-result"
          data-outcome={dropStatus.outcome}
          role={dropStatus.outcome === "success" ? "status" : "alert"}
          aria-live={dropStatus.outcome === "success" ? "polite" : "assertive"}
          aria-label={message(EXPLORER_MSG.DROP_STATUS_REGION)}
          style={{
            gridColumn: "1 / -1",
            padding: "8px 12px",
            background:
              dropStatus.outcome === "success"
                ? EXPLORER_DROP_SUCCESS_BACKGROUND
                : EXPLORER_DROP_ERROR_BACKGROUND,
            color: EXPLORER_DROP_STATUS_TEXT,
          }}
        >
          {dropStatus.text}
        </div>
      ) : null}
      <div
        style={navColumnStyle}
        data-testid="explorer-nav"
        data-list-epoch={listEpoch}
        data-folder-tree-epoch={folderTreeEpoch}
      >
        <ExplorerTree
          initialPath={treeRootPath}
          selectedPath={selection.folderPath}
          onSelectFolder={handleSelectFolder}
          onActivate={handleActivate}
          childrenEpoch={folderTreeEpoch}
          // Inline tree create (#5882) reloads its own parent node; the
          // detail list still needs a refresh to show the new folder.
          onFolderCreated={handleRefreshList}
          // Tree folder right-click / Shift+F10 (#6826): folder-scoped
          // server catalog menu, same popup as detail-row right-click.
          onFolderContextMenu={handleTreeFolderContextMenu}
          // Tree folder drag-and-drop move/copy + OS file upload (#8110).
          onDropItems={handleDropItems}
          onDropFiles={handleDropFiles}
        />
        <ViewsCatalogTree
          listViews={listViews}
          selectedViewKey={selectedViewKey}
          onCatalogLoaded={setViewCatalog}
          onSelectView={(view) => {
            // Explicit view selection supersedes a pending deep-link restore.
            if (pendingUrlView) {
              setPendingUrlView(null);
            }
            void runSelectedView(view);
          }}
        />
      </div>
      {viewRun ? (
        <ViewResultsPanel
          status={viewRun}
          onOpen={handleSearchOpen}
          onReveal={handleSearchReveal}
          onRetry={handleRetryView}
          selectedItemId={selection.item?.id ?? null}
          selectedItemIds={multiSelectedIds}
          onSelectItem={handleSelectItem}
          onToggleSelectItem={handleToggleSelectItem}
          onItemContextMenu={handleItemContextMenu}
          sortColumn={viewSortColumn}
          sortOrder={viewSortOrder}
          pageSize={viewPageSize}
          onSortChange={handleViewSortChange}
          onPageSizeChange={handleViewPageSizeChange}
          onNextPage={() => {
            const start =
              viewRun.kind === "ready" || viewRun.kind === "error"
                ? (viewRun.startIndex ?? 1)
                : 1;
            handleViewPage(start + viewPageSize);
          }}
          onPreviousPage={() => {
            const start =
              viewRun.kind === "ready" || viewRun.kind === "error"
                ? (viewRun.startIndex ?? 1)
                : 1;
            handleViewPage(Math.max(1, start - viewPageSize));
          }}
        />
      ) : (
        <DetailList
          key={`list-${listEpoch}-${displayFormatId ?? "default"}`}
          folderPath={selection.folderPath}
          selectedItemId={selection.item?.id ?? null}
          onSelectItem={handleSelectItem}
          onActivateItem={handleActivateItem}
          displayFormat={detailDisplayFormat}
          displayFormatId={displayFormatId}
          onItemContextMenu={handleItemContextMenu}
          selectedItemIds={multiSelectedIds}
          onToggleSelectItem={handleToggleSelectItem}
          approvedIncrementalIds={approvedIncrementalIds}
          itemCommunities={savedItemCommunities}
          itemPageTemplates={savedPageTemplates}
          folderCommunities={savedFolderCommunities}
          folderLocales={savedFolderLocales}
          folderWorkflows={savedFolderWorkflows}
          folderDisplayFormats={savedFolderDisplayFormats}
          folderAllowedSites={savedFolderAllowedSites}
          itemWorkflows={savedItemWorkflows}
          onRowCountChange={setFolderRowCount}
          isRowBookmarked={(item) => isFavorite(item.id)}
          isRowBookmarkPending={(item) =>
            hasPendingBookmark(favoritePendingIds, item.id)
          }
          onToggleRowBookmark={handleToggleRowFavorite}
          // Detail-list drag-and-drop move/copy + OS file upload (#8110):
          // subfolder rows and the list background are drop targets.
          onDropItems={handleDropItems}
          onDropFiles={handleDropFiles}
        />
      )}
      {hasOpenSidePanel ? (
      <div
        role="region"
        aria-label={message(EXPLORER_MSG.SIDE_PANELS_REGION)}
        tabIndex={0}
        data-testid="explorer-side-panels"
        style={sidePanelsRegionStyle}
      >
      {showSearch && (
        <section
          id="explorer-search-panel"
          style={sidePanelStyle}
          data-testid="explorer-search-panel"
          aria-label={message(EXPLORER_MSG.SEARCH_PANEL_REGION)}
        >
          <SearchPanel
            key={`explorer-search-${searchPanelEpoch}`}
            initialQuery={searchPanelSeed}
            onQueryChange={handleSearchQueryChange}
            searchShortcutHint={message(EXPLORER_MSG.SHORTCUT_FOCUS_SEARCH_HINT)}
            onOpenInViews={(view) => {
              // Custom URL views run on the Views panel (#9668): leave the
              // search side panel so the view results own the main area.
              setShowSearch(false);
              void runSelectedView(view);
            }}
            onOpen={handleSearchOpen}
            onReveal={handleSearchReveal}
            selectedItemId={selection.item?.id ?? null}
            selectedItemIds={multiSelectedIds}
            onSelectItem={handleSelectItem}
            onToggleSelectItem={handleToggleSelectItem}
            onItemContextMenu={handleItemContextMenu}
            search={searchTransport}
            listSavedSearches={listSavedSearches}
            executeSavedSearch={executeSavedSearch}
            initialCriteria={
              isFolderIdLookupPath(selection.folderPath) &&
              selection.folderPath
                ? { folderPath: selection.folderPath }
                : undefined
            }
          />
        </section>
      )}
      {showClipboard && (
        <section
          id="explorer-clipboard-panel"
          style={sidePanelStyle}
          data-testid="explorer-clipboard-panel"
          aria-label={message(EXPLORER_MSG.CLIPBOARD_REGION)}
        >
          <ClipboardPanel
            clipboard={clipboard}
            onClipboardChange={setClipboardState}
            items={Array.from(multiSelectedItems.values())
              .map((it) => toClipboardItem(it))
              .filter((it): it is ClipboardItem => it != null)}
            mode={clipboardMode}
            onModeChange={setClipboardMode}
            target={
              selection.folderPath
                ? {
                    path: selection.folderPath,
                    accessLevel:
                      selection.item && isFolder(selection.item)
                        ? selection.item.accessLevel
                        : "WRITE",
                  }
                : undefined
            }
            onPasteSettled={(summary) => {
              // After a fully successful paste the host should refresh the list.
              setListEpoch((n) => n + 1);
              // Paste as Link never consumes the clipboard: the same items can
              // be linked into further folders (#8205).
              if (summary.operation !== "link") {
                handleClearClipboard();
              }
            }}
          />
        </section>
      )}
      {showFavorites && (
        <section
          id="explorer-favorites-panel"
          style={sidePanelStyle}
          data-testid="explorer-favorites-panel"
          aria-label={message(EXPLORER_MSG.FAVORITES_REGION)}
        >
          <FavoritesPanel
            items={favoriteRows}
            loading={favoritesLoading}
            error={favoritesError}
            pendingIds={favoritePendingIds}
            onOpen={handleFavoriteOpen}
            onPreview={handleFavoritePreview}
            onEdit={handleFavoriteEdit}
            onRemove={handleFavoriteRemove}
          />
        </section>
      )}
      {showRecent && (
        <section
          id="explorer-recent-panel"
          style={sidePanelStyle}
          data-testid="explorer-recent-panel"
          aria-label={message(EXPLORER_MSG.RECENT_REGION)}
        >
          <RecentPanel
            items={recentItems}
            notice={recentNotice}
            onOpen={handleRecentOpen}
            onRemove={handleRecentRemove}
            onClear={handleRecentClear}
          />
        </section>
      )}
      {showSecurity && securityFolderId && (
        <section
          id="explorer-security-panel"
          style={sidePanelStyle}
          data-testid="explorer-security-panel"
          aria-label={message(EXPLORER_MSG.SECURITY_PANEL_REGION)}
        >
          <FolderSecurityPanel
            folderId={securityFolderId}
            currentUserIdentities={currentUserIdentities}
          />
        </section>
      )}
      {showSecurity && !securityFolderId && (
        <div
          id="explorer-security-panel"
          style={sidePanelStyle}
          data-testid="explorer-security-hint"
          role="status"
          aria-live="polite"
        >
          {message(EXPLORER_MSG.SECURITY_SELECT_FOLDER)}
        </div>
      )}
      {showItemProperties &&
        selection.item &&
        !isFolder(selection.item) &&
        selection.item.path && (
          <section
            id="explorer-item-properties-panel"
            style={sidePanelStyle}
            data-testid="explorer-item-properties-panel"
            aria-label={message(EXPLORER_MSG.ITEM_PROPS_PANEL_REGION)}
          >
            <ItemPropertiesPanel
              itemPath={String(selection.item.path)}
              itemName={selection.item.name}
              canEdit={
                !itemPropertiesReadOnly && canWrite(selection.item)
              }
              allowClearDisplayTitle={offerClearDisplayTitle({
                isFolder: isFolder(selection.item),
                canEdit:
                  !itemPropertiesReadOnly && canWrite(selection.item),
              })}
              onSaved={() => {
                setListEpoch((n) => n + 1);
              }}
            />
          </section>
        )}
      {showItemProperties &&
        (!selection.item || isFolder(selection.item) || !selection.item.path) && (
          <div
            id="explorer-item-properties-panel"
            style={sidePanelStyle}
            data-testid="explorer-item-properties-hint"
            role="status"
            aria-live="polite"
          >
            {message(EXPLORER_MSG.ITEM_PROPS_SELECT_ITEM)}
          </div>
        )}
      {showTranslations &&
        selection.item &&
        selection.item.type !== "folder" &&
        parseExplorerContentId(selection.item.id) != null && (
          <section
            id="explorer-translations-panel"
            style={sidePanelStyle}
            data-testid="explorer-translations-panel"
            aria-label={message(EXPLORER_MSG.TRANSLATIONS_PANEL_REGION)}
          >
            <TranslationsPanel
              itemId={String(selection.item.id)}
              itemLabel={
                selection.item.name ??
                selection.item.title ??
                selection.item.path
              }
              onCreated={() => {
                setListEpoch((n) => n + 1);
              }}
              onOpenVariant={(contentId, locale) => {
                setVariantOpenNotice(null);
                setVariantOpenError(null);
                if (!selection.item || isFolder(selection.item)) {
                  setVariantOpenError(
                    message(EXPLORER_MSG.TRANSLATIONS_OPEN_FOLDER),
                  );
                  return;
                }
                if (
                  contentId == null ||
                  !Number.isFinite(contentId) ||
                  contentId <= 0
                ) {
                  setVariantOpenError(
                    message(EXPLORER_MSG.TRANSLATIONS_OPEN_NO_VARIANT),
                  );
                  return;
                }
                setVariantPrompt({
                  contentId,
                  locale: locale?.trim() ?? "",
                });
              }}
            />
            {variantOpenError ? (
              <p
                role="alert"
                data-testid="explorer-open-variant-error"
                style={{ margin: "8px 0 0" }}
              >
                {variantOpenError}
              </p>
            ) : null}
            {variantOpenNotice ? (
              <p
                role="status"
                data-testid="explorer-open-variant-status"
                style={{ margin: "8px 0 0" }}
              >
                {variantOpenNotice}
              </p>
            ) : null}
          </section>
        )}
      {variantPrompt ? (
        <OpenTranslationVariantDialog
          localeLabel={variantPrompt.locale || String(variantPrompt.contentId)}
          busy={variantOpenBusy}
          onCancel={() => {
            if (variantOpenBusy) {
              return;
            }
            setVariantPrompt(null);
            setVariantOpenNotice(null);
            setVariantOpenError(null);
          }}
          onConfirm={() => {
            const pending = variantPrompt;
            if (!pending || variantOpenBusy) {
              return;
            }
            setVariantOpenBusy(true);
            const reserved = reserveEditorWindow();
            const selected = selection.item;
            void openTranslationVariantInEditor(
              {
                contentId: pending.contentId,
                folder: !selected || isFolder(selected),
              },
              { reservedWindow: reserved },
            ).then((result) => {
              setVariantOpenBusy(false);
              setVariantPrompt(null);
              if (result.ok) {
                setVariantOpenError(null);
                setVariantOpenNotice(message(EXPLORER_MSG.TRANSLATIONS_OPENED));
                return;
              }
              setVariantOpenNotice(null);
              const key =
                result.reason === "forbidden"
                  ? EXPLORER_MSG.TRANSLATIONS_OPEN_FORBIDDEN
                  : result.reason === "not_found"
                    ? EXPLORER_MSG.TRANSLATIONS_OPEN_NOT_FOUND
                    : result.reason === "folder"
                      ? EXPLORER_MSG.TRANSLATIONS_OPEN_FOLDER
                      : result.reason === "no_variant"
                        ? EXPLORER_MSG.TRANSLATIONS_OPEN_NO_VARIANT
                        : EXPLORER_MSG.TRANSLATIONS_OPEN_FAILED;
              const text = message(key);
              setVariantOpenError(
                result.detail ? `${text} ${result.detail}` : text,
              );
            });
          }}
        />
      ) : null}
      {showTranslations &&
        !(
          selection.item &&
          selection.item.type !== "folder" &&
          parseExplorerContentId(selection.item.id) != null
        ) && (
          <div
            id="explorer-translations-panel"
            style={sidePanelStyle}
            data-testid="explorer-translations-hint"
            role="status"
            aria-live="polite"
          >
            {message(EXPLORER_MSG.TRANSLATIONS_SELECT_ITEM)}
          </div>
        )}
      {showSiteCreate && (
        <section
          id="explorer-site-create-panel"
          style={sidePanelStyle}
          data-testid="explorer-site-create-panel"
          aria-label={message(EXPLORER_MSG.SITE_CREATE_PANEL_REGION)}
        >
          <SiteCreateWizard
            onCreated={({ folderPath }) => {
              // Success path: open the new site under Sites (acceptance #3002).
              setSelection({ folderPath, item: null });
              setMultiSelectedIds(new Set<string>());
              setMultiSelectedItems(new Map<string, PSPathItem>());
              setListEpoch((n) => n + 1);
              setShowSiteCreate(false);
              setError(null);
            }}
            onSettled={(ok) => {
              if (!ok) {
                // Keep panel open so the operator can fix validation / retry.
              }
            }}
          />
        </section>
      )}
      {showSiteCopy && siteNameForCopy && (
        <section
          id="explorer-site-copy-panel"
          style={sidePanelStyle}
          data-testid="explorer-site-copy-panel"
          aria-label={message(EXPLORER_MSG.SITE_COPY_PANEL_REGION)}
        >
          {/*
            key remounts wizard when source site changes so initialSource
            seeds the first step (useState does not re-apply props).
          */}
          <SiteCopyWizard
            key={`site-copy-${siteNameForCopy}`}
            initialSource={siteNameForCopy}
            onSettled={(ok) => {
              if (ok) {
                setListEpoch((n) => n + 1);
              }
            }}
          />
        </section>
      )}
      {showSiteRename && siteNameForCopy && (
        <section
          id="explorer-site-rename-panel"
          style={sidePanelStyle}
          data-testid="explorer-site-rename-panel"
          aria-label={message(EXPLORER_MSG.SITE_RENAME_PANEL_REGION)}
        >
          <SiteRenamePanel
            key={`site-rename-${siteNameForCopy}`}
            siteName={siteNameForCopy}
            onCancel={() => setShowSiteRename(false)}
            onRenamed={(newName) => {
              setSelection({ folderPath: `/Sites/${newName}`, item: null });
              setMultiSelectedIds(new Set<string>());
              setMultiSelectedItems(new Map<string, PSPathItem>());
              handleRefreshListAndTree();
              setShowSiteRename(false);
              setError(null);
            }}
          />
        </section>
      )}
      {showSiteRename && !siteNameForCopy && (
        <div
          id="explorer-site-rename-hint"
          style={sidePanelStyle}
          data-testid="explorer-site-rename-hint"
          role="status"
        >
          {message(EXPLORER_MSG.SITE_RENAME_SELECT_SITE)}
        </div>
      )}
      {showSiteCopy && !siteNameForCopy && (
        <div
          id="explorer-site-copy-hint"
          style={sidePanelStyle}
          data-testid="explorer-site-copy-hint"
          role="status"
          aria-live="polite"
        >
          {message(EXPLORER_MSG.SITE_COPY_SELECT_SITE)}
        </div>
      )}
      {showSubfolderCopy && sourceFolderPathForCopy && (
        <section
          id="explorer-subfolder-copy-panel"
          ref={subfolderCopyPanelRef}
          style={sidePanelStyle}
          data-testid="explorer-subfolder-copy-panel"
          aria-label={message(EXPLORER_MSG.SUBFOLDER_COPY_PANEL_REGION)}
        >
          {/*
            key remounts wizard when source folder changes so initialSource
            seeds the first step (useState does not re-apply props).
          */}
          <SubfolderCopyWizard
            key={`subfolder-copy-${sourceFolderPathForCopy}`}
            initialSource={sourceFolderPathForCopy}
            onDismiss={dismissSubfolderCopy}
            onSettled={(ok, targetPath) => {
              if (!ok) {
                return;
              }
              const dest = String(targetPath || "").trim();
              if (dest) {
                setSelection({ folderPath: dest, item: null });
                setMultiSelectedIds(new Set<string>());
                setMultiSelectedItems(new Map<string, PSPathItem>());
              }
              setShowSubfolderCopy(false);
              setError(null);
              handleRefreshListAndTree();
            }}
          />
        </section>
      )}
      {showSubfolderCopy && !sourceFolderPathForCopy && (
        <div
          id="explorer-subfolder-copy-hint"
          style={sidePanelStyle}
          data-testid="explorer-subfolder-copy-hint"
          role="status"
          aria-live="polite"
        >
          {message(EXPLORER_MSG.SUBFOLDER_COPY_SELECT_FOLDER)}
        </div>
      )}
      {showRelationships && hasRelationshipItem && (
          <section
            id="explorer-relationships-panel"
            style={sidePanelStyle}
            data-testid="explorer-relationships-panel"
            aria-label={message(EXPLORER_MSG.RELATIONSHIPS_PANEL_REGION)}
          >
            <RelationshipsView
              item={{
                id: String(
                  parseExplorerContentId(selection.item!.id) ??
                    selection.item!.id,
                ),
                path: selection.item!.path,
                folderPath: selection.folderPath || undefined,
              }}
              clipboard={{
                operation: clipboard.operation,
                contentIds: clipboard.items
                  .filter((entry) => entry.kind !== "folder")
                  .map((entry) => parseExplorerContentId(entry.id))
                  .filter(
                    (id): id is number =>
                      typeof id === "number" && Number.isFinite(id) && id > 0,
                  ),
              }}
              previewSnippet={async (request) => {
                captureDialogOpener(document.activeElement);
                await openSnippetPreview(request, {
                  openPreview: (url) => {
                    setPreviewDrawer({
                      model: buildUrlPreviewDrawerModel(
                        url,
                        message(EXPLORER_MSG.RELATIONSHIPS_PREVIEW_SNIPPET),
                      ),
                      viewport: "desktop",
                    });
                  },
                });
              }}
            />
          </section>
        )}
      {showRelationships && !hasRelationshipItem && (
          <div
            id="explorer-relationships-panel"
            style={sidePanelStyle}
            data-testid="explorer-relationships-hint"
            role="status"
            aria-live="polite"
          >
            {message(EXPLORER_MSG.RELATIONSHIPS_SELECT_ITEM)}
          </div>
        )}
      {showDependencies && hasDependencyItem && (
          <section
            id="explorer-dependencies-panel"
            style={sidePanelStyle}
            data-testid="explorer-dependencies-panel"
            aria-label={message(EXPLORER_MSG.DEPENDENCY_PANEL_REGION)}
          >
            <DependencyViewer
              item={{
                id: String(
                  parseExplorerContentId(selection.item!.id) ??
                    selection.item!.id,
                ),
                path: selection.item!.path,
                folderPath: selection.folderPath ?? undefined,
              }}
              loadServerSummary={loadDependencySummary}
              onOpenItem={handleDependencyOpen}
              onRevealItem={handleDependencyReveal}
            />
          </section>
        )}
      {showDependencies && !hasDependencyItem && (
          <div
            id="explorer-dependencies-hint"
            style={sidePanelStyle}
            data-testid="explorer-dependencies-hint"
            role="status"
            aria-live="polite"
          >
            {message(EXPLORER_MSG.DEPENDENCY_SELECT_ITEM)}
          </div>
        )}
      {showRevisions &&
        selection.item &&
        selection.item.type !== "folder" &&
        parseExplorerContentId(selection.item.id) != null && (
          <section
            id="explorer-revisions-panel"
            style={sidePanelStyle}
            data-testid="explorer-revisions-panel"
            aria-label={message(EXPLORER_MSG.REVISIONS_PANEL_REGION)}
          >
            <RevisionsPanel
              itemId={String(selection.item.id)}
              itemLabel={
                selection.item.name ??
                selection.item.title ??
                selection.item.path
              }
              initialTab={revisionsTab}
              onRestored={() => {
                setListEpoch((n) => n + 1);
              }}
            />
          </section>
        )}
      {showRevisions &&
        !(
          selection.item &&
          selection.item.type !== "folder" &&
          parseExplorerContentId(selection.item.id) != null
        ) && (
          <div
            id="explorer-revisions-panel"
            style={sidePanelStyle}
            data-testid="explorer-revisions-hint"
            role="status"
            aria-live="polite"
          >
            {message(EXPLORER_MSG.REVISIONS_SELECT_ITEM)}
          </div>
        )}
      {showLifecycleAnalysis &&
        selection.item &&
        !isFolder(selection.item) &&
        parseExplorerContentId(selection.item.id) != null && (
          <section
            id="explorer-lifecycle-panel"
            style={sidePanelStyle}
            data-testid="explorer-lifecycle-section"
            aria-label={message(EXPLORER_MSG.LIFECYCLE_PANEL_REGION)}
          >
            <LifecycleAnalysisPanel
              itemId={String(selection.item.id)}
              itemLabel={
                selection.item.name ??
                selection.item.title ??
                selection.item.path
              }
            />
          </section>
        )}
      {showLifecycleAnalysis &&
        !(
          selection.item &&
          !isFolder(selection.item) &&
          parseExplorerContentId(selection.item.id) != null
        ) && (
          <div
            id="explorer-lifecycle-panel"
            style={sidePanelStyle}
            data-testid="explorer-lifecycle-hint"
            role="status"
            aria-live="polite"
          >
            {message(EXPLORER_MSG.LIFECYCLE_SELECT_ITEM)}
          </div>
        )}
      </div>
      ) : null}
      <ExplorerStatusBar
        multiSelectedCount={multiSelectedIds.size}
        hasSingleSelection={selection.item != null}
        selectedItemLabel={
          selection.item?.title ?? selection.item?.name ?? null
        }
        folderPath={selection.folderPath}
        folderItemCount={viewRun ? null : folderRowCount}
        userName={bootstrap.userName}
        isAdmin={bootstrap.isAdmin === true}
        lastOperation={statusBarOperation}
      />
      {contextMenu && (
        <div
          style={{
            position: "fixed",
            left: contextMenu.x,
            top: contextMenu.y,
            zIndex: 1000,
          }}
          data-testid="explorer-context-menu-anchor"
          role="presentation"
        >
          <ContextMenu
            actions={contextMenu.actions}
            pending={contextMenu.loading}
            loadError={contextMenu.loadError ?? null}
            onRetry={handleContextMenuRetry}
            slot={slot}
            ariaLabel={
              contextMenu.label
                ? `Context menu for ${contextMenu.label}`
                : undefined
            }
            onClose={closeContextMenu}
            onInvoke={(actionName, action) => {
              closeContextMenu();
              handleMenuInvoke(actionName, action);
            }}
          />
        </div>
      )}
      {contentTypePicker ? (
        <ContentTypePickerDialog
          types={contentTypePicker.types}
          onPick={(name) => finishContentTypePicker(name)}
          onCancel={() => finishContentTypePicker(null)}
        />
      ) : null}
      {templatePicker ? (
        <TemplatePickerDialog
          templates={templatePicker.templates}
          onPick={(id) => finishTemplatePicker(id)}
          onCancel={() => finishTemplatePicker(null)}
        />
      ) : null}
      {schedulePicker ? (
        <ScheduleDatesDialog
          current={schedulePicker.current}
          applyCount={schedulePicker.applyCount}
          onSave={(dates) => finishSchedulePicker(dates)}
          onCancel={() => finishSchedulePicker(null)}
        />
      ) : null}
      {checkinCommentOpen ? (
        <CheckinCommentDialog
          onConfirm={(comment) => finishCheckinComment(comment)}
          onCancel={() => finishCheckinComment(null)}
        />
      ) : null}
      {clearScheduleItem ? (
        <ClearScheduledDatesDialog
          item={clearScheduleItem}
          onDone={finishClearSchedule}
        />
      ) : null}
      {clearScheduleMultiRequest ? (
        <ClearScheduledDatesMultiDialog
          items={clearScheduleMultiRequest.items}
          onConfirm={() => finishClearScheduleMulti(true)}
          onCancel={() => finishClearScheduleMulti(false)}
        />
      ) : null}
      {setWorkflowDialog ? (
        <SetWorkflowDialog
          choices={setWorkflowDialog.choices}
          currentId={setWorkflowDialog.currentId}
          busy={setWorkflowDialog.busy}
          error={setWorkflowDialog.error}
          selectionCount={
            setWorkflowDialog.multi ? setWorkflowDialog.targets.length : 1
          }
          onCancel={() => {
            if (!setWorkflowDialog.busy) {
              setSetWorkflowDialog(null);
            }
          }}
          onSave={(workflowId) => {
            const dialog = setWorkflowDialog;
            void (async () => {
              setSetWorkflowDialog({ ...dialog, busy: true, error: "" });
              if (dialog.multi) {
                const result = await saveSetWorkflowOnSelection({
                  targets: dialog.targets,
                  skippedFolderNames: dialog.skippedFolderNames,
                  selectedId: workflowId,
                  allowedIds: dialog.choices.map((row) => row.id),
                  onItemSaved: (item) => {
                    const choiceName =
                      dialog.choices.find((row) => row.id === item.workflowId)?.name ??
                      item.workflowId;
                    setSavedItemWorkflows((prev) => {
                      const next = new Map(prev);
                      next.set(item.itemId, {
                        workflowId: item.workflowId,
                        workflowName: choiceName,
                      });
                      return next;
                    });
                  },
                });
                const choiceName =
                  dialog.choices.find((row) => row.id === workflowId)?.name ??
                  workflowId;
                setSetWorkflowDialog(null);
                setSetWorkflowNotice(describeSetWorkflowMultiSave(result, choiceName));
                if (result.saved.length > 0) {
                  setListEpoch((n) => n + 1);
                }
                return;
              }
              const saved = await saveSetWorkflow({
                itemId: dialog.itemId,
                selectedId: workflowId,
                currentId: dialog.currentId,
                allowedIds: dialog.choices.map((row) => row.id),
              });
              if (saved.status === "saved") {
                const name =
                  dialog.choices.find((row) => row.id === saved.workflowId)?.name ??
                  saved.workflowId;
                setSetWorkflowDialog(null);
                setSetWorkflowNotice({
                  kind: "success",
                  reason: "",
                  workflowId: saved.workflowId,
                  workflowName: name,
                  text: `${message(EXPLORER_MSG.SET_WORKFLOW_SAVED)} ${name}`,
                });
                setListEpoch((n) => n + 1);
                return;
              }
              const key =
                saved.status === "gate" && saved.reason === "unchanged"
                  ? EXPLORER_MSG.SET_WORKFLOW_UNCHANGED
                  : saved.status === "gate" && saved.reason === "forbidden"
                    ? EXPLORER_MSG.SET_WORKFLOW_FORBIDDEN
                    : saved.status === "gate" && saved.reason === "blank"
                      ? EXPLORER_MSG.SET_WORKFLOW_BLANK
                      : saved.status === "http" && saved.http === 400
                        ? EXPLORER_MSG.SET_WORKFLOW_HTTP_400
                        : saved.status === "http" && saved.http === 403
                          ? EXPLORER_MSG.SET_WORKFLOW_HTTP_403
                          : saved.status === "http" && saved.http === 409
                            ? EXPLORER_MSG.SET_WORKFLOW_HTTP_409
                            : EXPLORER_MSG.SET_WORKFLOW_FAILED;
              setSetWorkflowDialog({
                ...dialog,
                busy: false,
                error: message(key),
              });
            })();
          }}
        />
      ) : null}
      {setFolderWorkflowDialog ? (
        <SetFolderWorkflowDialog
          choices={setFolderWorkflowDialog.choices}
          currentId={setFolderWorkflowDialog.currentId}
          busy={setFolderWorkflowDialog.busy}
          error={setFolderWorkflowDialog.error}
          multi={setFolderWorkflowDialog.multi}
          onCancel={() => {
            if (!setFolderWorkflowDialog.busy) {
              setSetFolderWorkflowDialog(null);
            }
          }}
          onSave={(workflowId) => {
            const dialog = setFolderWorkflowDialog;
            void (async () => {
              setSetFolderWorkflowDialog({ ...dialog, busy: true, error: "" });
              if (dialog.multi) {
                const choiceName =
                  dialog.choices.find((row) => row.id === workflowId)?.name ?? workflowId;
                const result = await saveSetFolderWorkflowOnSelection({
                  targets: dialog.targets,
                  skippedPageNames: dialog.skippedPageNames,
                  skippedAssetNames: dialog.skippedAssetNames,
                  skippedOtherNames: dialog.skippedOtherNames,
                  noIdNames: dialog.noIdNames,
                  selectedId: workflowId,
                  allowedIds: dialog.choices.map((row) => row.id),
                  workflowName: choiceName,
                  onFolderSaved: (folder) => {
                    setSavedFolderWorkflows((prev) => {
                      const next = new Map(prev);
                      next.set(folder.folderId, {
                        workflowId: folder.workflowId,
                        workflowName: folder.workflowName,
                      });
                      return next;
                    });
                  },
                });
                setSetFolderWorkflowDialog(null);
                setSetFolderWorkflowNotice(
                  describeSetFolderWorkflowMultiSave(result, choiceName),
                );
                if (result.saved.length > 0) {
                  setListEpoch((n) => n + 1);
                }
                return;
              }
              const saved = await saveSetFolderWorkflow({
                folderId: dialog.folderId,
                props: dialog.props,
                selectedId: workflowId,
                currentId: dialog.currentId,
                allowedIds: dialog.choices.map((row) => row.id),
              });
              if (saved.status === "saved") {
                const name =
                  dialog.choices.find((row) => row.id === saved.workflowId)?.name ??
                  saved.workflowId;
                setSavedFolderWorkflows((prev) => {
                  const next = new Map(prev);
                  next.set(dialog.folderId, {
                    workflowId: saved.workflowId,
                    workflowName: name,
                  });
                  return next;
                });
                setSetFolderWorkflowDialog(null);
                setSetFolderWorkflowNotice({
                  kind: "success",
                  reason: "",
                  workflowId: saved.workflowId,
                  workflowName: name,
                  text: `${message(EXPLORER_MSG.SET_FOLDER_WORKFLOW_SAVED)} ${name}`,
                });
                setListEpoch((n) => n + 1);
                return;
              }
              const key =
                saved.status === "gate" && saved.reason === "unchanged"
                  ? EXPLORER_MSG.SET_FOLDER_WORKFLOW_UNCHANGED
                  : saved.status === "gate" && saved.reason === "forbidden"
                    ? EXPLORER_MSG.SET_FOLDER_WORKFLOW_FORBIDDEN
                    : saved.status === "gate" && saved.reason === "blank"
                      ? EXPLORER_MSG.SET_FOLDER_WORKFLOW_BLANK
                      : saved.status === "mismatch"
                        ? EXPLORER_MSG.SET_FOLDER_WORKFLOW_MISMATCH
                        : saved.status === "http" && saved.http === 400
                          ? EXPLORER_MSG.SET_FOLDER_WORKFLOW_HTTP_400
                          : saved.status === "http" && saved.http === 403
                            ? EXPLORER_MSG.SET_FOLDER_WORKFLOW_HTTP_403
                            : saved.status === "http" && saved.http === 409
                              ? EXPLORER_MSG.SET_FOLDER_WORKFLOW_HTTP_409
                              : EXPLORER_MSG.SET_FOLDER_WORKFLOW_FAILED;
              setSetFolderWorkflowDialog({
                ...dialog,
                busy: false,
                error: message(key),
              });
            })();
          }}
        />
      ) : null}
      {setFolderCommunityDialog ? (
        <SetFolderCommunityDialog
          choices={setFolderCommunityDialog.choices}
          currentId={setFolderCommunityDialog.currentId}
          busy={setFolderCommunityDialog.busy}
          error={setFolderCommunityDialog.error}
          multi={setFolderCommunityDialog.multi}
          onCancel={() => {
            if (!setFolderCommunityDialog.busy) {
              setSetFolderCommunityDialog(null);
            }
          }}
          onSave={(communityId) => {
            const dialog = setFolderCommunityDialog;
            void (async () => {
              setSetFolderCommunityDialog({ ...dialog, busy: true, error: "" });
              if (dialog.multi) {
                const choiceName =
                  dialog.choices.find((row) => row.id === communityId)?.name ?? communityId;
                const result = await saveSetFolderCommunityOnSelection({
                  targets: dialog.targets,
                  skippedPageNames: dialog.skippedPageNames,
                  skippedAssetNames: dialog.skippedAssetNames,
                  skippedOtherNames: dialog.skippedOtherNames,
                  noIdNames: dialog.noIdNames,
                  selectedId: communityId,
                  allowedIds: dialog.choices.map((row) => row.id),
                  communityName: choiceName,
                  onFolderSaved: (folder) => {
                    setSavedFolderCommunities((prev) => {
                      const next = new Map(prev);
                      next.set(folder.folderId, {
                        communityId: folder.communityId,
                        communityName: folder.communityName,
                      });
                      return next;
                    });
                  },
                });
                setSetFolderCommunityDialog(null);
                setSetFolderCommunityNotice(
                  describeSetFolderCommunityMultiSave(result, choiceName),
                );
                if (result.saved.length > 0) {
                  setListEpoch((n) => n + 1);
                }
                return;
              }
              const saved = await saveSetFolderCommunity({
                folderId: dialog.folderId,
                props: dialog.props,
                selectedId: communityId,
                currentId: dialog.currentId,
                allowedIds: dialog.choices.map((row) => row.id),
                communityName:
                  dialog.choices.find((row) => row.id === communityId)?.name ?? communityId,
              });
              if (saved.status === "saved") {
                setSetFolderCommunityDialog(null);
                setSetFolderCommunityNotice({
                  kind: "success",
                  reason: "",
                  communityId: saved.communityId,
                  communityName: saved.communityName,
                  text: `${message(EXPLORER_MSG.SET_FOLDER_COMMUNITY_SAVED)} ${saved.communityName}`,
                });
                setListEpoch((n) => n + 1);
                return;
              }
              const key =
                saved.status === "gate" && saved.reason === "unchanged"
                  ? EXPLORER_MSG.SET_FOLDER_COMMUNITY_UNCHANGED
                  : saved.status === "gate" && saved.reason === "forbidden"
                    ? EXPLORER_MSG.SET_FOLDER_COMMUNITY_FORBIDDEN
                    : saved.status === "gate" && saved.reason === "blank"
                      ? EXPLORER_MSG.SET_FOLDER_COMMUNITY_BLANK
                      : saved.status === "mismatch"
                        ? EXPLORER_MSG.SET_FOLDER_COMMUNITY_MISMATCH
                        : saved.status === "http" && saved.http === 400
                          ? EXPLORER_MSG.SET_FOLDER_COMMUNITY_HTTP_400
                          : saved.status === "http" && saved.http === 403
                            ? EXPLORER_MSG.SET_FOLDER_COMMUNITY_HTTP_403
                            : saved.status === "http" && saved.http === 409
                              ? EXPLORER_MSG.SET_FOLDER_COMMUNITY_HTTP_409
                              : EXPLORER_MSG.SET_FOLDER_COMMUNITY_FAILED;
              setSetFolderCommunityDialog({
                ...dialog,
                busy: false,
                error: message(key),
              });
            })();
          }}
        />
      ) : null}
      {setFolderLocaleDialog ? (
        <SetFolderLocaleDialog
          choices={setFolderLocaleDialog.choices}
          currentCode={setFolderLocaleDialog.currentCode}
          busy={setFolderLocaleDialog.busy}
          error={setFolderLocaleDialog.error}
          multi={setFolderLocaleDialog.multi}
          onCancel={() => {
            if (!setFolderLocaleDialog.busy) {
              setSetFolderLocaleDialog(null);
            }
          }}
          onSave={(localeCode) => {
            const dialog = setFolderLocaleDialog;
            void (async () => {
              setSetFolderLocaleDialog({ ...dialog, busy: true, error: "" });
              if (dialog.multi) {
                const choiceName =
                  dialog.choices.find((row) => row.code === localeCode)?.name ?? localeCode;
                const result = await saveSetFolderLocaleOnSelection({
                  targets: dialog.targets,
                  skippedPageNames: dialog.skippedPageNames,
                  skippedAssetNames: dialog.skippedAssetNames,
                  skippedOtherNames: dialog.skippedOtherNames,
                  noIdNames: dialog.noIdNames,
                  selectedCode: localeCode,
                  allowedCodes: dialog.choices.map((row) => row.code),
                  localeName: choiceName,
                  onFolderSaved: (folder) => {
                    setSavedFolderLocales((prev) => {
                      const next = new Map(prev);
                      next.set(folder.folderId, {
                        localeCode: folder.localeCode,
                        localeName: folder.localeName,
                      });
                      return next;
                    });
                  },
                });
                setSetFolderLocaleDialog(null);
                setSetFolderLocaleNotice(describeSetFolderLocaleMultiSave(result, choiceName));
                if (result.saved.length > 0) {
                  setListEpoch((n) => n + 1);
                }
                return;
              }
              const saved = await saveSetFolderLocale({
                folderId: dialog.folderId,
                props: dialog.props,
                selectedCode: localeCode,
                currentCode: dialog.currentCode,
                allowedCodes: dialog.choices.map((row) => row.code),
                localeName:
                  dialog.choices.find((row) => row.code === localeCode)?.name ?? localeCode,
              });
              if (saved.status === "saved") {
                setSavedFolderLocales((prev) => {
                  const next = new Map(prev);
                  next.set(dialog.folderId, {
                    localeCode: saved.localeCode,
                    localeName: saved.localeName,
                  });
                  return next;
                });
                setSetFolderLocaleDialog(null);
                setSetFolderLocaleNotice({
                  kind: "success",
                  reason: "",
                  localeCode: saved.localeCode,
                  localeName: saved.localeName,
                  text: `${message(EXPLORER_MSG.SET_FOLDER_LOCALE_SAVED)} ${saved.localeName}`,
                });
                setListEpoch((n) => n + 1);
                return;
              }
              const key =
                saved.status === "gate" && saved.reason === "unchanged"
                  ? EXPLORER_MSG.SET_FOLDER_LOCALE_UNCHANGED
                  : saved.status === "gate" && saved.reason === "forbidden"
                    ? EXPLORER_MSG.SET_FOLDER_LOCALE_FORBIDDEN
                    : saved.status === "gate" && saved.reason === "blank"
                      ? EXPLORER_MSG.SET_FOLDER_LOCALE_BLANK
                      : saved.status === "mismatch"
                        ? EXPLORER_MSG.SET_FOLDER_LOCALE_MISMATCH
                        : saved.status === "http" && saved.http === 400
                          ? EXPLORER_MSG.SET_FOLDER_LOCALE_HTTP_400
                          : saved.status === "http" && saved.http === 403
                            ? EXPLORER_MSG.SET_FOLDER_LOCALE_HTTP_403
                            : saved.status === "http" && saved.http === 409
                              ? EXPLORER_MSG.SET_FOLDER_LOCALE_HTTP_409
                              : EXPLORER_MSG.SET_FOLDER_LOCALE_FAILED;
              setSetFolderLocaleDialog({
                ...dialog,
                busy: false,
                error: message(key),
              });
            })();
          }}
        />
      ) : null}
      {setFolderDisplayFormatDialog ? (
        <SetFolderDisplayFormatDialog
          choices={setFolderDisplayFormatDialog.choices}
          currentId={setFolderDisplayFormatDialog.currentId}
          busy={setFolderDisplayFormatDialog.busy}
          error={setFolderDisplayFormatDialog.error}
          multi={setFolderDisplayFormatDialog.multi}
          onCancel={() => {
            if (!setFolderDisplayFormatDialog.busy) {
              setSetFolderDisplayFormatDialog(null);
            }
          }}
          onSave={(displayFormatId) => {
            const dialog = setFolderDisplayFormatDialog;
            void (async () => {
              setSetFolderDisplayFormatDialog({ ...dialog, busy: true, error: "" });
              if (dialog.multi) {
                const choiceName =
                  dialog.choices.find((row) => row.id === displayFormatId)?.name ??
                  displayFormatId;
                const result = await saveSetFolderDisplayFormatOnSelection({
                  targets: dialog.targets,
                  skippedPageNames: dialog.skippedPageNames,
                  skippedAssetNames: dialog.skippedAssetNames,
                  skippedOtherNames: dialog.skippedOtherNames,
                  noIdNames: dialog.noIdNames,
                  selectedId: displayFormatId,
                  allowedIds: dialog.choices.map((row) => row.id),
                  displayFormatName: choiceName,
                  onFolderSaved: (folder) => {
                    setSavedFolderDisplayFormats((prev) => {
                      const next = new Map(prev);
                      next.set(folder.folderId, {
                        displayFormatId: folder.displayFormatId,
                        displayFormatName: folder.displayFormatName,
                      });
                      return next;
                    });
                  },
                });
                setSetFolderDisplayFormatDialog(null);
                setSetFolderDisplayFormatNotice(
                  describeSetFolderDisplayFormatMultiSave(result, choiceName),
                );
                if (result.saved.length > 0) {
                  setListEpoch((n) => n + 1);
                }
                return;
              }
              const saved = await saveSetFolderDisplayFormat({
                folderId: dialog.folderId,
                props: dialog.props,
                selectedId: displayFormatId,
                currentId: dialog.currentId,
                allowedIds: dialog.choices.map((row) => row.id),
                displayFormatName:
                  dialog.choices.find((row) => row.id === displayFormatId)?.name ??
                  displayFormatId,
              });
              if (saved.status === "saved") {
                setSavedFolderDisplayFormats((prev) => {
                  const next = new Map(prev);
                  next.set(dialog.folderId, {
                    displayFormatId: saved.displayFormatId,
                    displayFormatName: saved.displayFormatName,
                  });
                  return next;
                });
                setSetFolderDisplayFormatDialog(null);
                setSetFolderDisplayFormatNotice({
                  kind: "success",
                  reason: "",
                  displayFormatId: saved.displayFormatId,
                  displayFormatName: saved.displayFormatName,
                  text: `${message(EXPLORER_MSG.SET_FOLDER_DISPLAY_FORMAT_SAVED)} ${saved.displayFormatName}`,
                });
                setListEpoch((n) => n + 1);
                return;
              }
              const key =
                saved.status === "gate" && saved.reason === "unchanged"
                  ? EXPLORER_MSG.SET_FOLDER_DISPLAY_FORMAT_UNCHANGED
                  : saved.status === "gate" && saved.reason === "forbidden"
                    ? EXPLORER_MSG.SET_FOLDER_DISPLAY_FORMAT_FORBIDDEN
                    : saved.status === "gate" && saved.reason === "blank"
                      ? EXPLORER_MSG.SET_FOLDER_DISPLAY_FORMAT_BLANK
                      : saved.status === "mismatch"
                        ? EXPLORER_MSG.SET_FOLDER_DISPLAY_FORMAT_MISMATCH
                        : saved.status === "http" && saved.http === 400
                          ? EXPLORER_MSG.SET_FOLDER_DISPLAY_FORMAT_HTTP_400
                          : saved.status === "http" && saved.http === 403
                            ? EXPLORER_MSG.SET_FOLDER_DISPLAY_FORMAT_HTTP_403
                            : saved.status === "http" && saved.http === 409
                              ? EXPLORER_MSG.SET_FOLDER_DISPLAY_FORMAT_HTTP_409
                              : EXPLORER_MSG.SET_FOLDER_DISPLAY_FORMAT_FAILED;
              setSetFolderDisplayFormatDialog({
                ...dialog,
                busy: false,
                error: message(key),
              });
            })();
          }}
        />
      ) : null}
      {setFolderAllowedSitesDialog ? (
        <SetFolderAllowedSitesDialog
          choices={setFolderAllowedSitesDialog.choices}
          currentSites={setFolderAllowedSitesDialog.currentSites}
          busy={setFolderAllowedSitesDialog.busy}
          error={setFolderAllowedSitesDialog.error}
          multi={setFolderAllowedSitesDialog.multi}
          onCancel={() => {
            if (!setFolderAllowedSitesDialog.busy) {
              setSetFolderAllowedSitesDialog(null);
            }
          }}
          onSave={(siteIds) => {
            const dialog = setFolderAllowedSitesDialog;
            void (async () => {
              setSetFolderAllowedSitesDialog({ ...dialog, busy: true, error: "" });
              if (dialog.multi) {
                const result = await saveSetFolderAllowedSitesOnSelection({
                  targets: dialog.targets,
                  skippedPageNames: dialog.skippedPageNames,
                  skippedAssetNames: dialog.skippedAssetNames,
                  skippedOtherNames: dialog.skippedOtherNames,
                  noIdNames: dialog.noIdNames,
                  selectedIds: siteIds,
                  allowedIds: dialog.choices.map((row) => row.id),
                  choices: dialog.choices,
                  onFolderSaved: (folder) => {
                    setSavedFolderAllowedSites((prev) => {
                      const next = new Map(prev);
                      next.set(folder.folderId, {
                        allowedSites: folder.allowedSites,
                        allowedSiteNames: folder.allowedSiteNames,
                        cleared: folder.cleared,
                      });
                      return next;
                    });
                  },
                });
                setSetFolderAllowedSitesDialog(null);
                setSetFolderAllowedSitesNotice(describeSetFolderAllowedSitesMultiSave(result));
                if (result.saved.length > 0) {
                  setListEpoch((n) => n + 1);
                }
                return;
              }
              const saved = await saveSetFolderAllowedSites({
                folderId: dialog.folderId,
                props: dialog.props,
                selectedIds: siteIds,
                currentSites: dialog.currentSites,
                allowedIds: dialog.choices.map((row) => row.id),
                choices: dialog.choices,
              });
              if (saved.status === "saved") {
                setSavedFolderAllowedSites((prev) => {
                  const next = new Map(prev);
                  next.set(dialog.folderId, {
                    allowedSites: saved.allowedSites,
                    allowedSiteNames: saved.allowedSiteNames,
                    cleared: saved.cleared,
                  });
                  return next;
                });
                setSetFolderAllowedSitesDialog(null);
                setSetFolderAllowedSitesNotice({
                  kind: "success",
                  reason: saved.cleared ? "cleared" : "",
                  allowedSites: saved.allowedSites,
                  allowedSiteNames: saved.allowedSiteNames,
                  text: saved.cleared
                    ? message(EXPLORER_MSG.SET_FOLDER_ALLOWED_SITES_CLEARED)
                    : `${message(EXPLORER_MSG.SET_FOLDER_ALLOWED_SITES_SAVED)} ${saved.allowedSiteNames}`,
                });
                setListEpoch((n) => n + 1);
                return;
              }
              const key =
                saved.status === "gate" && saved.reason === "unchanged"
                  ? EXPLORER_MSG.SET_FOLDER_ALLOWED_SITES_UNCHANGED
                  : saved.status === "gate" && saved.reason === "forbidden"
                    ? EXPLORER_MSG.SET_FOLDER_ALLOWED_SITES_FORBIDDEN
                    : saved.status === "gate" && saved.reason === "invalid"
                      ? EXPLORER_MSG.SET_FOLDER_ALLOWED_SITES_INVALID
                      : saved.status === "mismatch"
                        ? EXPLORER_MSG.SET_FOLDER_ALLOWED_SITES_MISMATCH
                        : saved.status === "http" && saved.http === 400
                          ? EXPLORER_MSG.SET_FOLDER_ALLOWED_SITES_HTTP_400
                          : saved.status === "http" && saved.http === 403
                            ? EXPLORER_MSG.SET_FOLDER_ALLOWED_SITES_HTTP_403
                            : saved.status === "http" && saved.http === 409
                              ? EXPLORER_MSG.SET_FOLDER_ALLOWED_SITES_HTTP_409
                              : EXPLORER_MSG.SET_FOLDER_ALLOWED_SITES_FAILED;
              setSetFolderAllowedSitesDialog({
                ...dialog,
                busy: false,
                error: message(key),
              });
            })();
          }}
        />
      ) : null}
      {changePageTemplateDialog ? (
        <ChangePageTemplateDialog
          choices={changePageTemplateDialog.choices}
          currentId={changePageTemplateDialog.currentId}
          busy={changePageTemplateDialog.busy}
          error={changePageTemplateDialog.error}
          onCancel={() => {
            if (!changePageTemplateDialog.busy) {
              setChangePageTemplateDialog(null);
            }
          }}
          onSave={(templateId) => {
            const dialog = changePageTemplateDialog;
            void (async () => {
              setChangePageTemplateDialog({ ...dialog, busy: true, error: "" });
              const saved = await saveChangePageTemplate({
                itemId: dialog.itemId,
                selectedId: templateId,
                currentId: dialog.currentId,
                allowedIds: dialog.choices.map((row) => row.id),
              });
              const choiceName =
                dialog.choices.find((row) => row.id === templateId)?.name ?? templateId;
              const previous = savedPageTemplates.get(dialog.itemId);
              const shown = pageTemplateShownAfterSave(previous, saved, choiceName);
              if (shown && shown !== previous) {
                setSavedPageTemplates((prev) => {
                  const next = new Map(prev);
                  next.set(dialog.itemId, shown);
                  return next;
                });
              }
              if (saved.status === "saved") {
                setChangePageTemplateDialog(null);
                setChangePageTemplateNotice({
                  kind: "success",
                  reason: "",
                  templateId: saved.templateId,
                  templateName: shown?.templateName ?? choiceName,
                  text: `${message(EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_SAVED)} ${
                    shown?.templateName ?? choiceName
                  }`,
                });
                setListEpoch((n) => n + 1);
                return;
              }
              const key =
                saved.status === "gate" && saved.reason === "unchanged"
                  ? EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_UNCHANGED
                  : saved.status === "gate" && saved.reason === "forbidden"
                    ? EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_FORBIDDEN
                    : saved.status === "gate" && saved.reason === "blank"
                      ? EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_BLANK
                      : saved.status === "http" && saved.http === 400
                        ? EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_HTTP_400
                        : saved.status === "http" && saved.http === 403
                          ? EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_HTTP_403
                          : saved.status === "http" && saved.http === 409
                            ? EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_HTTP_409
                            : EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_FAILED;
              setChangePageTemplateDialog({
                ...dialog,
                busy: false,
                error: message(key),
              });
            })();
          }}
        />
      ) : null}
      {setCommunityDialog ? (
        <SetCommunityDialog
          choices={setCommunityDialog.choices}
          currentId={setCommunityDialog.currentId}
          busy={setCommunityDialog.busy}
          error={setCommunityDialog.error}
          selectionCount={
            setCommunityDialog.multi ? setCommunityDialog.targets.length : 1
          }
          onCancel={() => {
            if (!setCommunityDialog.busy) {
              setSetCommunityDialog(null);
            }
          }}
          onSave={(communityId) => {
            const dialog = setCommunityDialog;
            void (async () => {
              setSetCommunityDialog({ ...dialog, busy: true, error: "" });
              if (dialog.multi) {
                const result = await saveSetCommunityOnSelection({
                  targets: dialog.targets,
                  skippedFolderNames: dialog.skippedFolderNames,
                  selectedId: communityId,
                  allowedIds: dialog.choices.map((row) => row.id),
                  onItemSaved: (item) => {
                    const choiceName =
                      dialog.choices.find((row) => row.id === item.communityId)?.name ??
                      item.communityId;
                    setSavedItemCommunities((prev) => {
                      const next = new Map(prev);
                      next.set(item.itemId, {
                        communityId: item.communityId,
                        communityName: choiceName,
                      });
                      return next;
                    });
                  },
                });
                const choiceName =
                  dialog.choices.find((row) => row.id === communityId)?.name ??
                  communityId;
                setSetCommunityDialog(null);
                setSetCommunityNotice(
                  describeSetCommunityMultiSave(result, choiceName),
                );
                if (result.saved.length > 0) {
                  setListEpoch((n) => n + 1);
                }
                return;
              }
              const saved = await saveSetCommunity({
                itemId: dialog.itemId,
                selectedId: communityId,
                currentId: dialog.currentId,
                allowedIds: dialog.choices.map((row) => row.id),
              });
              if (saved.status === "saved") {
                const name =
                  dialog.choices.find((row) => row.id === saved.communityId)?.name ??
                  saved.communityId;
                setSetCommunityDialog(null);
                setSetCommunityNotice({
                  kind: "success",
                  reason: "",
                  communityId: saved.communityId,
                  communityName: name,
                  text: `${message(EXPLORER_MSG.SET_COMMUNITY_SAVED)} ${name}`,
                });
                setListEpoch((n) => n + 1);
                return;
              }
              const key =
                saved.status === "gate" && saved.reason === "unchanged"
                  ? EXPLORER_MSG.SET_COMMUNITY_UNCHANGED
                  : saved.status === "gate" && saved.reason === "forbidden"
                    ? EXPLORER_MSG.SET_COMMUNITY_FORBIDDEN
                    : saved.status === "gate" && saved.reason === "blank"
                      ? EXPLORER_MSG.SET_COMMUNITY_BLANK
                      : saved.status === "http" && saved.http === 400
                        ? EXPLORER_MSG.SET_COMMUNITY_HTTP_400
                        : saved.status === "http" && saved.http === 403
                          ? EXPLORER_MSG.SET_COMMUNITY_HTTP_403
                          : saved.status === "http" && saved.http === 409
                            ? EXPLORER_MSG.SET_COMMUNITY_HTTP_409
                            : EXPLORER_MSG.SET_COMMUNITY_FAILED;
              setSetCommunityDialog({
                ...dialog,
                busy: false,
                error: message(key),
              });
            })();
          }}
        />
      ) : null}
      {publishingHistoryItem ? (
        <PublishingHistoryDialog
          itemId={String(publishingHistoryItem.id ?? "").trim()}
          onClose={() => setPublishingHistoryItem(null)}
        />
      ) : null}
      {slotPickerOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="explorer-slot-add-dialog"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15,23,42,0.45)",
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "center",
            zIndex: 40,
            padding: 24,
            // #8290: ContentBrowser now mounts its search row here too;
            // scroll the fixed overlay so Cancel/Confirm stay reachable
            // (parity with AssemblyHost's .dialogPanel overflow).
            overflowY: "auto",
          }}
        >
          <ContentBrowser
            mode="select"
            allowItemSelect
            allowFolderSelect={false}
            enableSearch
            title={message(ASSEMBLY_MSG.SLOT_BROWSER_TITLE)}
            onCancel={() => finishSlotPicker(null)}
            onConfirm={(selection) => {
              void (async () => {
                const slotId = slotPickerRef.current?.slot.slotId ?? 0;
                const picked = await resolveSlotDependentPick(
                  selection,
                  slotId,
                  loadSlotAllowedTemplates,
                );
                finishSlotPicker(picked);
              })();
            }}
          />
        </div>
      ) : null}
      {slotCreatePickerOpen ? (
        <div
          data-testid="explorer-slot-create-host"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 40,
          }}
        >
          <SlotCreateDialog
            slotId={slotCreatePickerRef.current?.slot.slotId ?? slot?.slotId ?? 0}
            initialFolder={
              slotCreatePickerRef.current?.slot.folderPath ??
              selection.folderPath ??
              ""
            }
            loadTypes={loadSlotAllowedTypes}
            loadTemplates={loadSlotAllowedTemplates}
            testIdPrefix="explorer-slot-create"
            onCancel={() => finishSlotCreatePicker(null)}
            onApply={(pick) => finishSlotCreatePicker(pick)}
          />
        </div>
      ) : null}
      {slotTemplatePickerOpen ? (
        <div
          data-testid="explorer-slot-change-host"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 40,
          }}
        >
          <SlotChangeDialog
            slots={
              slotTemplatePickerRef.current?.slots ??
              (slot != null ? slotsFromContext(slot) : [])
            }
            initialSlotId={
              slotTemplatePickerRef.current?.slot.slotId ?? slot?.slotId ?? 0
            }
            initialTemplateId={
              slotTemplatePickerRef.current?.slot.snippetTemplateId ??
              slot?.snippetTemplateId
            }
            loadTemplates={loadSlotAllowedTemplates}
            testIdPrefix="explorer-slot-change"
            onCancel={() => finishSlotTemplatePicker(null)}
            onApply={(pick) => finishSlotTemplatePicker(pick)}
          />
        </div>
      ) : null}
      {previewDrawer ? (
        <PreviewDrawer
          model={previewDrawer.model}
          initialViewport={previewDrawer.viewport}
          onClose={() => setPreviewDrawer(null)}
        />
      ) : null}
    </div>
  );
}

export default ContentExplorerShell;
