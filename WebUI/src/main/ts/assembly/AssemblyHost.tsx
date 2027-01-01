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
 * Preview-first Active Assembly host. Renders the assembled page or snippet
 * template in an iframe with a light overlay. Slot add / create / arrange
 * use relationship REST (no Data Flow HTML). Single-line text, long-text,
 * HTML, link, whole-number, and calendar-date field edits use the assembled
 * nodes (HTML keeps its markup; single-line text stays one line; long text
 * keeps line breaks; a number is one whole number and a required number
 * cannot be saved blank; a float saves one decimal such as 1.5 and an integer
 * still rejects that decimal; a date is one calendar day and a required date
 * cannot be saved blank; a datetime is one date and time, a required datetime
 * cannot be saved blank, and an optional datetime may be cleared; a single-line
 * text value that contains a NUL is not saved; a long-text value that contains
 * a NUL is not saved, and the previous long text keeps its line breaks; an HTML
 * value that contains a NUL is not saved, and the previous markup stays; a
 * required HTML field cannot be saved blank or whitespace, and the previous
 * markup stays (the HTML NUL gate is unchanged); Layout mode adds page
 * region/widget overrides in unlocked regions only (locked template
 * regions render read-only) and Style mode edits page CSS overrides with
 * theme preview — both persist via the author-authorized scoped
 * layout-style-overrides Pages PUT and never
 * mutate the parent template; a link
 * value that contains a NUL is not saved, and the previous link stays. A content
 * id, GUID, or folder path still saves. The HTML NUL gate is unchanged) and
 * persist through itemmanagement — not leftover Content Editor HTML. A required
 * keyword with no choice is refused before PUT; a catalog choice still saves.
 * A keyword that contains a NUL is not saved, and the previous choice stays.
 * A yes-no field ({@code sys_SingleCheckBox} / {@code dataType} boolean) saves
 * {@code yes} or {@code no} through the same item field PUT. Cancel, a
 * read-only yes-no, and HTTP 400/403/409 do not claim success. A later slice
 * refuses a yes-no NUL. Item-level publishing controls (Stage, Remove from
 * staging, Take down, and Publishing history) mirror the Content Editor
 * host's permission gates, confirms, notices, and epoch guards (#9367).
 * Revision restore / promote and force check-in likewise reuse the
 * Content Editor revision and lock helpers so authors never leave the
 * visual editor for them (#9369). The session dirty indicator opens an
 * unsaved-changes review drawer with per-field and bulk revert over the
 * Content-mode edits (#9404). Persisted page-template switching
 * (#9661) lives beside the preview-only selector: a percPage-only
 * Change page template dialog warns about saved page-owned region
 * overrides, refuses while dirty/preview-only/write-locked, writes
 * the persisted templateid, then refreshes fields, overrides, and
 * preview.
 */

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate, useSearchParams } from "react-router";
import {
  findAllowedTemplateMenus,
  mapActionMenusToMenuActions,
} from "../api/contentExplorer/actionMenuApi";
import {
  fetchPreviewLocation,
  type PreviewLocation,
} from "../api/contentExplorer/assemblyApi";
import { fetchAssemblyRevisionCompare } from "../api/contentExplorer/assemblyCompareApi";
import { formatApiError, isApiError, isSessionRedirectError } from "../api/client";
import {
  checkInItem,
  checkOutItem,
  delegateItemAssignees,
  forceCheckInItem,
  getItemAssignees,
  getItemWorkflowTransitions,
  transitionItem,
  type ItemAssignees,
  type ItemStateTransition,
} from "../api/contentExplorer/itemWorkflowApi";
import {
  fetchItemRevisions,
  restoreItemRevision,
  type ItemAuditComment,
  type ItemRevision,
  type ItemRevisionsSummary,
} from "../api/contentExplorer/itemRevisionsApi";
import type { PSLocalDependencySummary } from "../api/contentExplorer/relationship";
import {
  addSlotRelationship,
  changeSlotTemplateSlot,
  fetchSlotAllowedTemplates,
  fetchSlotAllowedTypes,
  fetchSlotCanvas,
  moveSlotRelationship,
  removeSlotRelationship,
  type SlotCanvas,
  type SlotRelationship,
} from "../api/contentExplorer/slotRelationshipApi";
import { parseExplorerContentId } from "../api/contentExplorer/pathItemId";
import { fetchInlineRenderLink } from "../api/contentExplorer/renderLinkApi";
import type {
  MenuAction,
  PSPathItem,
  SelectionResult,
} from "../api/contentExplorer/types";
import { getContentTypeDetail } from "../api/developer/contentTypesApi";
import { listKeywords } from "../api/developer/keywordsApi";
import type {
  ContentTypeFieldSummary,
  KeywordSummary,
  LocaleSummary,
} from "../api/developer/types";
import { ContentBrowser } from "../contentBrowser/ContentBrowser";
import {
  dispatchAction,
  parseTemplateIdFromAction,
} from "../contentExplorer/actionDispatch";
import { CopyDestinationPickerDialog } from "../contentExplorer/CopyDestinationPickerDialog";
import { ExplorerConfirmDialog } from "../contentExplorer/ExplorerConfirmDialog";
import {
  loadLinkedPagesForTakedown,
  type LinkedPageForTakedown,
} from "../contentExplorer/itemPublish";
import { EXPLORER_MSG } from "../contentExplorer/messages";
import { PublishingHistoryDialog } from "../contentExplorer/PublishingHistoryDialog";
import { MoveDestinationPickerDialog } from "../contentExplorer/MoveDestinationPickerDialog";
import { ScheduleDatesDialog } from "../contentExplorer/ScheduleDatesDialog";
import { useExplorerConfirmDialog } from "../contentExplorer/useExplorerConfirmDialog";
import {
  fetchFieldChoiceCatalog,
  type ChoiceOption,
} from "../editor/choiceField";
import {
  browserAutosaveStorage,
  clearAutosavedEditorDraft,
  readAutosavedEditorDraft,
  writeAutosavedEditorDraft,
  type AutosaveStorage,
  type AutosavedEditorDraft,
} from "../editor/editorAutosave";
import {
  canForceCheckInFromEditor,
  editorLockErrorReason,
  formatLockOwnerNotice,
  isCheckedOutToSelf,
  type EditorCheckoutUserInfo,
} from "../editor/editorCheckout";
import {
  canRestoreFromEditor,
  editorRevisionErrorReason,
  parseRevisionId,
  restoreOpenSelection,
  restoreRevisionConfirmBody,
  summarizeRevisionRow,
} from "../editor/editorRevisions";
import { PromoteForm } from "../editor/widgets/PromoteForm";
import { createEditorItem } from "../editor/itemCreateApi";
import { uploadItemEditorBinary } from "../editor/itemBinaryApi";
import {
  checkoutEditorItem,
  fetchItemEditorFields,
  saveItemEditorFields,
  type ItemEditorFields,
} from "../editor/itemFieldsApi";
import { openEditorHost } from "../editor/openEditorHost";
import {
  resolveManagedImageRef,
  resolveManagedLinkRef,
} from "../editor/tiptap/tiptapContentPicker";
import {
  editorCopyErrorReason,
  type EditorCopyKind,
} from "../editor/editorCopy";
import { cmsFoldersEqual, editorMoveErrorReason, parentFolderOfItemPath } from "../editor/editorMove";
import {
  editorRecycleErrorReason,
  editorRecycleItemPath,
  type EditorRecycleTarget,
} from "../editor/editorRecycle";
import { editorRenameErrorReason, renameLanded } from "../editor/editorRename";
import type { ItemCopyResult } from "../api/contentExplorer/itemCopyApi";
import {
  canRunEditorTransition,
  confirmEditorAssignees,
  editorAssigneeStep,
  editorTransitionHttpFailure,
  normalizeAdhocAssignees,
  resolveCommentRequiredTriggers,
  triggerRequiresAssignees,
  triggerRequiresComment,
  uniqueTransitionTriggers,
} from "../editor/editorWorkflow";
import {
  canSaveDelegation,
  editorDelegationHttpFailure,
} from "../editor/editorDelegation";
import {
  canViewWorkflowHistoryFromEditor,
  workflowHistoryEntries,
} from "../editor/editorWorkflowHistory";
import { classifyEditorControl, type EditorFieldRow } from "../editor/controlKinds";
import { EditorApproveRejectDialog } from "../editor/EditorApproveRejectDialog";
import type { EditorApproveRejectAction } from "../editor/EditorApproveRejectDialog";
import { EditorClearScheduleDialog } from "../editor/EditorClearScheduleDialog";
import { EditorDelegationPanel } from "../editor/EditorDelegationPanel";
import { EditorIncrementalApproveDialog } from "../editor/EditorIncrementalApproveDialog";
import { EditorIncrementalRemoveDialog } from "../editor/EditorIncrementalRemoveDialog";
import { EditorIncrementalUnapproveDialog } from "../editor/EditorIncrementalUnapproveDialog";
import { EditorPageMetadataPanel } from "../editor/EditorPageMetadataPanel";
import { EditorRelatedContentPanel } from "../editor/EditorRelatedContentPanel";
import { EditorSiteImpactPanel } from "../editor/EditorSiteImpactPanel";
import { EditorWorkflowAssigneeDialog } from "../editor/EditorWorkflowAssigneeDialog";
import { EditorWorkflowHistoryPanel } from "../editor/EditorWorkflowHistoryPanel";
import { EditorPublishNowDialog } from "../editor/EditorPublishNowDialog";
import { EditorScheduledTransitionsPanel } from "../editor/EditorScheduledTransitionsPanel";
import { EditorWorkflowPanel } from "../editor/EditorWorkflowPanel";
import { TranslationsPanel } from "../contentExplorer/TranslationsPanel";
import {
  createTranslations,
  listItemTranslationVariants,
  type CreateTranslationsResult,
  type ItemTranslationVariants,
} from "../api/contentExplorer/translationsApi";
import { listLocales } from "../api/developer/localesApi";
import { resolveApproveRejectTriggers } from "../editor/editorApproveReject";
import {
  approveEditorItemToIncrementalQueue,
  editorIncrementalApproveFailureMessage,
  editorItemCanJoinIncrementalQueue,
} from "../editor/editorIncrementalApprove";
import {
  editorIncrementalRemoveFailureMessage,
  removeEditorItemFromIncrementalQueue,
} from "../editor/editorIncrementalRemove";
import {
  editorIncrementalUnapproveFailureMessage,
  unapproveEditorItemOnIncrementalQueue,
} from "../editor/editorIncrementalUnapprove";
import {
  defaultPageMetadataOpenGroups,
  pageMetadataGroupsWithErrors,
  type PageSiteImpact,
} from "../editor/editorPageMetadata";
import {
  canPublishFromEditor,
  canRemoveFromStagingFromEditor,
  canStageFromEditor,
  canTakedownFromEditor,
  canViewPublishHistoryFromEditor,
  editorPublishNowFailureMessage,
  formatEditorTakedownConfirm,
  publishEditorItem,
  removeEditorItemFromStaging,
  resolveEditorPublishKind,
  runEditorStage,
  stageEditorItem,
  takedownEditorItem,
  type EditorPublishKind,
  type EditorStageOutcome,
} from "../editor/editorPublish";
import {
  clearedEditorScheduleDates,
  editorClearRefreshSucceeded,
  editorClearScheduleFailureMessage,
  editorScheduleFailureMessage,
  loadEditorScheduleDates,
  saveEditorScheduleDates,
  type ItemScheduleDates,
} from "../editor/editorSchedule";
import {
  canViewScheduledTransitionsFromEditor,
  scheduledTransitionEntries,
} from "../editor/editorScheduledTransitions";
import { EDITOR_MSG } from "../editor/messages";
import {
  changePageTemplate,
  pageTemplateIdFromFields,
  withPageTemplateField,
  withPostCreateClearedFields,
} from "../editor/editorPageTemplate";
import {
  isExplorerPageType,
  loadPageTemplates,
  siteNameFromFolderPath,
  type PageTemplateChoice,
} from "../editor/pageTemplates";
import {
  classifyContentItem,
  resolveContentItemHost,
} from "../editor/itemTemplateRouting";
import { keywordChoicesForField } from "../editor/widgets/KeywordFieldWidget";
import { message } from "../i18n/message";
import {
  canPreviewSnippetRow,
  openSnippetPreview,
} from "../contentExplorer/snippetPreview";
import {
  ASSEMBLY_EDITOR_MODES,
  assemblyAutosaveStorage,
  assemblyEditorModeFromParam,
  assemblyLockErrorReason,
  assemblySaveErrorReason,
  availableAssemblyEditorModes,
  choiceCatalogsReadyForDraft,
  collectRestoreFailures,
  draftEntriesToApply,
  mergeRepaintFieldBaseline,
  normalizeAssemblyEditorModeForItem,
  sameDirtyFieldNames,
  sessionAutosaveRecord,
  sessionDirtyFieldNames,
  shouldGuardAssemblyUnload,
  shouldSnapshotFieldBarBaseline,
  shouldOfferAssemblyAutosaveRestore,
  supersedeEditedFailedDraftEntries,
  type AssemblyEditorMode,
} from "./assemblyEditorSession";
import {
  assemblyRevertDraft,
  assemblyReviewTestIdKey,
  buildAssemblyReviewEntries,
  resolveAssemblyRevertValue,
  type AssemblyReviewEntry,
} from "./assemblyReviewDrawer";
import { errorsWithoutField } from "../editor/editorReviewDrawer";
import {
  createPageTemplateFromPage,
  listLayoutThemes,
  listLayoutWidgets,
  listPageTemplates,
  loadPageTemplateLayout,
  type CreateTemplateFromPageInput,
} from "../api/design/pageTemplateLayoutApi";
import type { LayoutWidgetOption } from "../api/design/types";
import {
  detachPageWidgetAsset,
  fetchPageLayoutStyleOverrides,
  fetchPageWidgetAssetUsage,
  promotePageWidgetAsset,
  savePageLayoutStyleOverrides,
  type PageLayoutStyleOverridesUpdateWire,
  type PageLayoutStyleOverridesWire,
  type PageRegionWire,
  type PageWidgetWire,
  type WidgetAssetPromoteRequestWire,
  type WidgetAssetScopeChangeWire,
  type WidgetAssetUsageWire,
} from "../api/pages/pagesApi";
import {
  sharedAssetDragPayloadForItem,
  type SharedAssetDragPayload,
} from "../contentBrowser/sharedAssetDrag";
import { flattenRegions } from "../design/pageTemplateLayoutModel";
import { sanitizeCssOverrideForPreview } from "../design/pageTemplateStylePreview";
import { DESIGN_MSG } from "../design/messages";
import {
  captureDialogOpener,
  useDialogEscape,
  useDialogFocusTrap,
} from "../architecture/useDialogEscape";
import {
  captureFocusRestorer,
  createCanvasMessage,
  handleRovingKeyDown,
  injectCanvasSenderBridge,
  normalizeOrigin,
  postCanvasMessage,
  resolveViewportPreset,
  subscribeCanvasHostSelection,
  VIEWPORT_PRESET_IDS,
  VIEWPORT_PRESETS,
  type CanvasDragItem,
  type CanvasDropPosition,
  type CanvasInlineFieldKind,
  type CanvasTarget,
  type ViewportPresetId,
} from "../visualCanvas";
import {
  buildDesignPageTemplateUrl,
  parsePositiveInt,
  withCmsContextPrefix,
} from "./assemblyHostUrl";
import { AssemblyCompareHost } from "./AssemblyCompareHost";
import { AssemblyMetadataRow } from "./AssemblyMetadataRow";
import {
  assemblyCopyConfirmKey,
  assemblyCopyErrorKey,
  assemblyCopyLandingId,
  assemblyListingName,
  assemblyMoveErrorKey,
  assemblyRecycleErrorMessage,
  assemblyRecycleErrorKey,
  assemblyRecycleRoute,
  assemblyRenameErrorKey,
  assemblyRenameNameError,
  assemblySwitchItemParams,
  defaultAssemblyCopyItem,
  defaultAssemblyCopyItemToFolder,
  defaultAssemblyCopyPromotable,
  defaultAssemblyLoadItemLocation,
  defaultAssemblyMoveItem,
  defaultAssemblyRecycleItem,
  defaultAssemblyRenameItem,
  defaultAssemblyResolveRecycleTarget,
  itemPathAfterMove,
  itemPathAfterRename,
} from "./assemblyItemLifecycle";
import styles from "./AssemblyHost.module.css";
import { ASSEMBLY_MSG } from "./messages";
import {
  buildPageMetadataPanel,
  metadataDraftFromApplyPatch,
  metadataFieldEdits,
  validateMetadataDraft,
  type MetadataValidationIssue,
} from "./pageEditorChrome";
import {
  addPageRegionWidget,
  addPageRegionWidgetProperty,
  applyPageCssOverrideToHead,
  extractPageCssOverride,
  isPageRegionLocked,
  mergeWorkingPageRegions,
  copyPageRegionWidgetToClipboard,
  duplicatePageRegionWidget,
  movePageRegionWidget,
  pastePageRegionWidget,
  resolvePageWidgetPasteRegionName,
  type PageWidgetClipboard,
  movePageRegionWidgetToRegion,
  pageRegionsDirty,
  placeSharedAssetWidget,
  pageRegionsForStylePreview,
  pageStyleDirty,
  removePageRegionWidget,
  removePageRegionWidgetProperty,
  reorderPageRegionWidget,
  updatePageRegionColumnSpan,
  updatePageRegionCssClass,
  updatePageRegionWidgetField,
  updatePageRegionWidgetProperty,
} from "./pageLayoutOverrides";
import { PageRegionOverridesPanel } from "./PageRegionOverridesPanel";
import { PageTemplateSwitchDialog } from "./PageTemplateSwitchDialog";
import { CreateTemplateFromPageDialog } from "./CreateTemplateFromPageDialog";
import {
  pageTemplateSwitchBlockReason,
  pageTemplateSwitchSessionBlockReason,
  summarizePageTemplateSwitch,
  type PageTemplateSwitchBlockReason,
  type PageTemplateSwitchWarning,
} from "./pageTemplateSwitch";
import { PageStyleOverridesPanel } from "./PageStyleOverridesPanel";
import {
  applyOverrideHistoryShortcut,
  canRedoOverrideHistory,
  canUndoOverrideHistory,
  createPageLayoutHistory,
  createPageStyleHistory,
  pageRegionsEqual,
  PAGE_STYLE_HISTORY_COALESCE_MS,
  pushOverrideHistory,
  pushPageLayoutHistory,
  pushPageStyleHistory,
  redoOverrideHistory,
  undoOverrideHistory,
  type PageLayoutOverrideHistory,
  type PageStyleOverrideHistory,
} from "./pageOverrideHistory";
import { RichTextToolbar } from "./RichTextToolbar";
import {
  applyRichManagedLink,
  insertRichImage,
  isRichImageInsertable,
  restoreRichSelection,
} from "./richTextCommands";
import {
  widgetAssetBinaryFields,
  widgetAssetCheckoutUser,
  widgetAssetIdOf,
  widgetAssetLockedByOther,
  widgetAssetTypeOf,
  type ResolvedWidgetAssetBinary,
  type WidgetAssetBinaryField,
} from "./widgetAssetBinary";
import {
  applyFieldOverlay,
  applyOverlayDraft,
  applyOverlayDraftDetailed,
  ASSEMBLY_VALUE_CHOICE,
  ASSEMBLY_VALUE_LONGTEXT,
  blankRequiredChoiceFieldNames,
  blankRequiredDateFieldNames,
  blankRequiredDatetimeFieldNames,
  blankRequiredHtmlFieldNames,
  blankRequiredImageAltFieldNames,
  blankRequiredKeywordFieldNames,
  blankRequiredLinkFieldNames,
  blankRequiredNumberFieldNames,
  blankRequiredTextFieldNames,
  changedOverlayEdits,
  contentOverlayFields,
  nulChoiceFieldNames,
  nulHtmlFieldNames,
  nulImageAltFieldNames,
  nulKeywordFieldNames,
  nulLinkFieldNames,
  nulLongTextFieldNames,
  nulSingleLineTextFieldNames,
  invalidChangedDateFieldNames,
  invalidChangedDatetimeFieldNames,
  invalidChangedNumberFieldNames,
  invalidChangedYesNoFieldNames,
  markAssemblyFieldErrors,
  normalizeOverlayFieldValue,
  overlayEditDataType,
  overlayEditKey,
  persistOverlayEdits,
  readOverlayEdits,
  repaintFieldOverlay,
  restoreOverlayValues,
  restoreOverlayValuesForOwner,
  setPreviewOnly,
  type OverlayField,
  type OverlayFieldEdit,
} from "./overlayFields";
import type { AssemblySlotContext } from "./slotContext";
import { SlotChangeDialog } from "./SlotChangeDialog";
import { SlotCreateDialog } from "./SlotCreateDialog";
import {
  replaceSlotCreatePickerSession,
  settleSlotCreatePickerSession,
  type SlotCreatePick,
  type SlotCreatePickerSession,
} from "./slotCreatePick";
import {
  replaceSlotDependentPickerSession,
  resolveSlotDependentPick,
  settleSlotDependentPickerSession,
  type SlotDependentPick,
  type SlotDependentPickerSession,
} from "./slotDependentPick";
import {
  replaceSlotTemplateSlotPickerSession,
  settleSlotTemplateSlotPickerSession,
  slotsFromContext,
  type SlotTemplateSlotPick,
  type SlotTemplateSlotPickerSession,
} from "./slotTemplateSlotPick";

export interface AssemblyTemplateOption {
  id: number;
  label: string;
  /**
   * Menu action name (the template key name, e.g. {@code rffPgGeneric})
   * when the server sent one (#9661 Codex P2 round 5): persisted-switch
   * preview resolution matches on this identity before ever falling
   * back to a display label.
   */
  name?: string;
}

/** Drag payload for reordering a slot relationship on the assembly canvas. */
export const SLOT_ITEM_DRAG_MIME = "application/x-perc-assembly-slot-item";

/**
 * Human-readable slot-item label (#8342): dependent title when the server resolved
 * one, snippet template label in parentheses when present, and the numeric
 * {@code Item <dependentId>} fallback otherwise so older payloads still read well.
 */
export function slotItemLabel(
  item: Pick<SlotRelationship, "dependentId" | "dependentTitle" | "templateLabel">,
): string {
  const title = item.dependentTitle?.trim();
  const base = title || `${message(ASSEMBLY_MSG.SLOT_ITEM)} ${item.dependentId}`;
  const template = item.templateLabel?.trim();
  return template ? `${base} (${template})` : base;
}

function defaultLoadKeywords(): Promise<KeywordSummary[]> {
  return listKeywords(true);
}

/** Default revision loader for the embedded compare panel (spec 998 T016). */
function defaultLoadRevisions(contentId: number): Promise<ItemRevisionsSummary> {
  return fetchItemRevisions(String(contentId));
}

/**
 * Default locale-catalog loader for the translations panel (#9403, mirrors
 * EditorHost): translation targets only — system-only locales are excluded
 * server-side and TranslationsPanel additionally skips
 * {@code contentUsable === false} rows (#6387). A named default (not an
 * inline arrow) keeps the loader identity stable across host re-renders so
 * the panel does not refetch the catalog on every keystroke.
 */
function defaultLoadTranslationLocales(): Promise<LocaleSummary[]> {
  return listLocales({ contentUsableOnly: true });
}

export interface AssemblyHostProps {
  fetchPreview?: (
    contentId: number,
    templateId: number,
  ) => Promise<PreviewLocation>;
  loadTemplates?: (contentId: number) => Promise<MenuAction[]>;
  /**
   * Persisted page-template switch seams (#9661): the choice catalog
   * ({@code loadPageTemplates(folderPath, contentType)}), the existing
   * page {@code changeTemplate} PUT, and the target template's region
   * names for the override warning (null when its layout cannot be
   * loaded). Undefined resolves the production defaults; the preview
   * selector above ({@code loadTemplates}/{@code fetchPreview}) never
   * writes the persisted template.
   */
  loadPersistedPageTemplates?: (
    folderPath: string,
    contentType: string,
  ) => Promise<PageTemplateChoice[]>;
  changePersistedPageTemplate?: (
    pageId: string,
    templateId: string,
  ) => Promise<void>;
  /**
   * Create-template-from-page write seam (#9802): creates a template
   * from the page (head content moves into the template and the page
   * switches to it server-side) and resolves the new template summary.
   * Undefined resolves the production {@code createFromPage} POST.
   */
  createTemplateFromPage?: (
    input: CreateTemplateFromPageInput,
  ) => Promise<{ id: string; name: string }>;
  loadPageTemplateRegionNames?: (
    templateId: string,
  ) => Promise<string[] | null>;
  loadCanvas?: typeof fetchSlotCanvas;
  addToSlot?: typeof addSlotRelationship;
  removeSlotRel?: typeof removeSlotRelationship;
  moveSlotRel?: typeof moveSlotRelationship;
  changeSlotTemplate?: typeof changeSlotTemplateSlot;
  loadAllowedTypes?: typeof fetchSlotAllowedTypes;
  loadAllowedTemplates?: typeof fetchSlotAllowedTemplates;
  createItem?: typeof createEditorItem;
  loadFields?: (itemId: string) => Promise<ItemEditorFields>;
  saveFields?: (
    itemId: string,
    payload: ItemEditorFields,
  ) => Promise<ItemEditorFields>;
  checkout?: (itemId: string) => Promise<unknown>;
  loadType?: (typeName: string) => Promise<{ fields?: ContentTypeFieldSummary[] }>;
  loadKeywords?: () => Promise<KeywordSummary[]>;
  getPreviewDocument?: (frame: HTMLIFrameElement | null) => Document | null;
  /** Test seam: open the React editor host after create or Edit item. */
  openWindow?: (
    url: string,
    target?: string,
    features?: string,
  ) => Window | null;
  loadTransitions?: (itemId: string) => Promise<ItemStateTransition>;
  checkOutPage?: (itemId: string) => Promise<void>;
  checkInPage?: (itemId: string) => Promise<void>;
  runWorkflowTransition?: typeof transitionItem;
  /** Choice catalog loader for single/multi-choice custom widget fields. */
  loadChoices?: (contentType: string, fieldName: string) => Promise<ChoiceOption[]>;
  /**
   * Autosave draft storage seam (spec 998 T011). Undefined resolves the
   * browser {@code localStorage}; null disables draft mirroring.
   */
  autosaveStorage?: AutosaveStorage | null;
  /**
   * Page layout/style override loader (#8967 T014–T015, scoped author
   * contract #9052). Undefined resolves the author-authorized scoped Pages
   * REST override read plus best-effort template theme; null means
   * overrides are unavailable for this item.
   */
  loadPageOverrides?: (contentId: number) => Promise<PageOverrideContext | null>;
  /**
   * Scoped PUT seam for layout/style override saves ({@code PUT
   * /pages/{id}/layout-style-overrides}, #9052): the caller submits only
   * the body regions and/or head; server-owned metadata is preserved.
   */
  savePageOverrides?: (
    pageId: number | string,
    overrides: PageLayoutStyleOverridesUpdateWire,
  ) => Promise<PageLayoutStyleOverridesWire>;
  /** Widget catalog seam for the Layout add-widget pickers. */
  loadLayoutWidgets?: () => Promise<LayoutWidgetOption[]>;
  /**
   * Widget asset scope seams (spec 998 T018–T019 / #8969). Undefined
   * resolves the author-authorized Pages REST operations
   * (promote/detach/usage).
   */
  promoteWidgetAsset?: (
    pageId: number | string,
    widgetId: number | string,
    request: WidgetAssetPromoteRequestWire,
  ) => Promise<WidgetAssetScopeChangeWire>;
  detachWidgetAsset?: (
    pageId: number | string,
    widgetId: number | string,
    widgetType: string,
  ) => Promise<WidgetAssetScopeChangeWire>;
  loadWidgetAssetUsage?: (
    pageId: number | string,
    widgetId: number | string,
  ) => Promise<WidgetAssetUsageWire>;
  /**
   * Inline widget-asset binary upload seam (spec 998 FR-010 / #9197).
   * Undefined resolves {@code uploadItemEditorBinary}.
   */
  uploadWidgetAssetBinary?: (
    assetId: string,
    field: string,
    file: File,
  ) => Promise<unknown>;
  /** Publish Now seam (spec 998 T016); defaults to the editor demand publisher. */
  publishPage?: typeof publishEditorItem;
  /** Revision loaders for the embedded compare panel (spec 998 T016). */
  loadCompare?: typeof fetchAssemblyRevisionCompare;
  loadRevisions?: (contentId: number) => Promise<ItemRevisionsSummary>;
  /**
   * Revision restore / promote seam (#9369, mirrors EditorHost): promotes
   * the chosen prior revision through itemmanagement restoreRevision.
   * The same loader above ({@code loadRevisions}) feeds the restore list.
   */
  restoreRevision?: (itemId: string, revId: number) => Promise<void>;
  /** In-app confirm seam for revision restore (#9369); defaults to the in-app dialog. */
  confirmRestore?: (body: string) => boolean | Promise<boolean>;
  /**
   * Admin force check-in seam (#9369, mirrors EditorHost):
   * {@code GET …/workflow/forceCheckIn/{id}} for another user's checkout.
   */
  forceCheckin?: (itemId: string) => Promise<void>;
  /** In-app confirm seam for force check-in (#9369); defaults to the in-app dialog. */
  confirmForceCheckin?: (body: string) => boolean | Promise<boolean>;
  /** Scheduled transitions dates loader (spec 998 scheduling parity, #9196). */
  loadScheduleDates?: (itemId: string) => Promise<ItemScheduleDates>;
  /** Schedule/Clear dialog save seam (spec 998 scheduling parity, #9196). */
  saveScheduleDates?: (dates: ItemScheduleDates) => Promise<void>;
  /**
   * Delegation seams (#9277, mirrors EditorHost #7811): current ad-hoc
   * assignees ({@code GET …/workflow/assignees/{id}}) and their replacement
   * ({@code POST …/workflow/assignees/{id}}).
   */
  loadAssignees?: (itemId: string) => Promise<ItemAssignees>;
  delegateAssignees?: (
    itemId: string,
    assignees: readonly string[],
  ) => Promise<ItemAssignees>;
  /**
   * Related-content panel loaders (#9277, mirrors EditorHost): slot canvas
   * and local-dependency reads for the shared related panel. Undefined
   * resolves the host slot canvas loader / {@code fetchLocal} default
   * inside the panel.
   */
  loadRelatedCanvas?: (ownerId: number) => Promise<SlotCanvas>;
  loadRelatedLocal?: (itemId: string) => Promise<PSLocalDependencySummary>;
  /** Related panel folder pathname seam (#9277); undefined resolves the panel folder-children default. */
  loadRelatedFolder?: (path: string) => Promise<PSPathItem[]>;
  /**
   * Page site-impact loader (#9277): reverse-link pages/templates for a
   * page item. Undefined resolves {@code fetchPageSiteImpact} in the panel.
   */
  loadSiteImpact?: (itemId: string) => Promise<PageSiteImpact>;
  /**
   * Translations panel seams (#9403, mirrors EditorHost): variant list,
   * content-usable locale catalog, and create-variant POST for the shared
   * TranslationsPanel. Undefined resolves the public REST defaults.
   */
  loadTranslationVariants?: (itemId: string) => Promise<ItemTranslationVariants>;
  loadTranslationLocales?: () => Promise<LocaleSummary[]>;
  createTranslationVariants?: (body: {
    itemIds: number[];
    locales?: string[];
  }) => Promise<CreateTranslationsResult>;
  /**
   * Incremental-queue action seams (#9321, mirrors EditorHost #5124/#5161/
   * #5162): approve, unapprove, or remove the open page/asset.
   */
  approveIncremental?: (
    itemId: string,
    kind: EditorPublishKind,
  ) => Promise<boolean>;
  unapproveIncremental?: (
    itemId: string,
    kind: EditorPublishKind,
  ) => Promise<boolean>;
  removeIncremental?: (
    itemId: string,
    kind: EditorPublishKind,
  ) => Promise<boolean>;
  /**
   * Stage / Remove from staging / Take down seams (#9367, mirrors
   * EditorHost #4915/#4916/#4862): the same sitemanage staging and
   * takedown contracts, confirm dialogs, and linked-page read.
   */
  stageItem?: typeof stageEditorItem;
  confirmStage?: (body: string) => boolean | Promise<boolean>;
  removeFromStaging?: typeof removeEditorItemFromStaging;
  confirmRemoveFromStaging?: (body: string) => boolean | Promise<boolean>;
  takedownItem?: (
    itemId: string,
    kind: EditorPublishKind,
    linked: LinkedPageForTakedown[],
  ) => Promise<boolean>;
  loadTakedownLinked?: typeof loadLinkedPagesForTakedown;
  confirmTakedown?: (body: string) => boolean | Promise<boolean>;
  /**
   * Item lifecycle seams (#9368, mirrors EditorHost): rename, move, copy,
   * copy-to-folder, new copy / promotable, and recycle reuse the same
   * helpers and REST endpoints as the Content Editor.
   */
  copyItem?: (itemId: string) => Promise<ItemCopyResult>;
  copyPromotable?: (itemId: string) => Promise<ItemCopyResult>;
  confirmCopy?: (body: string) => boolean | Promise<boolean>;
  copyItemToFolder?: (itemPath: string, targetFolderPath: string) => Promise<void>;
  renameItem?: (itemPath: string, newName: string) => Promise<void>;
  loadItemLocation?: (itemId: string) => Promise<{ path: string }>;
  openExplorer?: (href: string) => void;
  moveItem?: (itemPath: string, targetFolderPath: string) => Promise<void>;
  resolveRecycleTarget?: (itemId: string) => Promise<EditorRecycleTarget>;
  recycleItem?: (itemPath: string) => Promise<void>;
  confirmRecycle?: (body: string) => boolean | Promise<boolean>;
  /** Confirm dropping unsaved session edits before a lifecycle action. */
  confirmDiscardUnsaved?: (body: string) => boolean | Promise<boolean>;
}

/** Loaded override payload plus template theme context for Layout/Style modes. */
export interface PageOverrideContext {
  page: PageLayoutStyleOverridesWire;
  theme: string;
  themeCssFilePath?: string;
}

/**
 * Default override loader: the author-authorized scoped override payload
 * ({@code GET /pages/{id}/layout-style-overrides}: region editability
 * flags + head content), then the page template's theme for the Style
 * preview. Any failure yields {@code null} (panels show their unavailable
 * state; slot arrangement keeps working) — theme resolution is
 * best-effort and never blocks region/style editing.
 */
export async function defaultLoadPageOverrides(
  contentId: number,
): Promise<PageOverrideContext | null> {
  let page: PageLayoutStyleOverridesWire;
  try {
    page = await fetchPageLayoutStyleOverrides(contentId);
  } catch {
    return null;
  }
  let theme = "";
  let themeCssFilePath: string | undefined;
  const templateName = page.templateName?.trim();
  if (templateName) {
    try {
      // The template load endpoint resolves ids (PSTemplateDao.find via
      // idMapper.getGuid), not names — resolve the page's template name
      // to its summary id first (Codex P2).
      const summaries = await listPageTemplates();
      const summary =
        summaries.find((row) => row.name === templateName) ??
        summaries.find(
          (row) => row.name.trim().toLowerCase() === templateName.toLowerCase(),
        );
      const layout = await loadPageTemplateLayout(summary?.id ?? templateName);
      theme = layout.theme?.trim() ?? "";
      if (theme) {
        try {
          const themes = await listLayoutThemes();
          themeCssFilePath = themes.find((option) => option.name === theme)
            ?.cssFilePath;
        } catch {
          themeCssFilePath = undefined;
        }
      }
    } catch {
      theme = "";
    }
  }
  return {
    page,
    theme,
    ...(themeCssFilePath ? { themeCssFilePath } : {}),
  };
}

/**
 * Default target-region loader for the persisted-switch warning
 * (#9661): the target template layout's region ids (depth-first tree
 * plus widget-associated regions), or {@code null} when the layout
 * cannot be loaded so the dialog warns generically instead of naming
 * unmapped regions it cannot know.
 */
export async function defaultLoadPageTemplateRegionNames(
  templateId: string,
): Promise<string[] | null> {
  const clean = (templateId ?? "").trim();
  if (!clean) {
    return null;
  }
  try {
    const layout = await loadPageTemplateLayout(clean);
    const names = new Set<string>();
    for (const row of flattenRegions(layout.rootRegion)) {
      const name = row.region.regionId?.trim();
      if (name) {
        names.add(name);
      }
    }
    for (const assoc of layout.regionWidgets ?? []) {
      const name = assoc.regionId?.trim();
      if (name) {
        names.add(name);
      }
    }
    return [...names];
  } catch {
    return null;
  }
}

export function templateOptionsFromMenus(
  menus: MenuAction[],
): AssemblyTemplateOption[] {
  const out: AssemblyTemplateOption[] = [];
  const seen = new Set<number>();
  for (const menu of menus) {
    const id = parseTemplateIdFromAction(menu);
    if (id == null || seen.has(id)) {
      continue;
    }
    seen.add(id);
    out.push({
      id,
      label: menu.label || menu.name || String(id),
      name: menu.name?.trim() || undefined,
    });
  }
  return out;
}

export async function loadAssemblyTemplates(
  contentId: number,
): Promise<MenuAction[]> {
  const aa = mapActionMenusToMenuActions(
    await findAllowedTemplateMenus(contentId, true),
  );
  if (aa.length > 0) {
    return aa;
  }
  return mapActionMenusToMenuActions(
    await findAllowedTemplateMenus(contentId, false),
  );
}

/** Catch fire-and-forget dialog work so a thrown API error surfaces a notice. */
export async function runSlotDialogWork(
  work: () => Promise<void>,
  onFail: () => void,
): Promise<void> {
  try {
    await work();
  } catch {
    onFail();
  }
}

function resolveAssemblerHref(previewUrl: string): string | null {
  const trimmed = previewUrl.trim();
  if (!trimmed) {
    return null;
  }
  const href = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : withCmsContextPrefix(trimmed.startsWith("/") ? trimmed : `/${trimmed}`);
  if (!href.toLowerCase().includes("/assembler/render")) {
    return null;
  }
  return href;
}

export function previewDocumentFromFrame(
  frame: HTMLIFrameElement | null,
): Document | null {
  if (frame == null) {
    return null;
  }
  try {
    return frame.contentDocument ?? frame.contentWindow?.document ?? null;
  } catch {
    return null;
  }
}

function fieldBarNode(): ParentNode | null {
  if (typeof document === "undefined") {
    return null;
  }
  return document.querySelector('[data-testid="assembly-field-bar"]');
}

/** Values on the painted overlay, before the author changes a field. */
export function snapshotFieldBaseline(
  ownerId: string,
  roots: Array<ParentNode | null>,
): Map<string, string> {
  const next = new Map<string, string>();
  for (const root of roots) {
    if (root == null) {
      continue;
    }
    for (const edit of readOverlayEdits(root, ownerId)) {
      next.set(overlayEditKey(edit), edit.value);
    }
  }
  return next;
}

/** Validation buckets gathered before an overlay field save. */
export interface FieldValidationSnapshot {
  blankRequiredText: string[];
  blankRequiredLinks: string[];
  blankRequiredHtml: string[];
  blankRequiredNumbers: string[];
  blankRequiredDates: string[];
  blankRequiredDatetimes: string[];
  blankRequiredKeywords: string[];
  blankRequiredChoices: string[];
  blankRequiredImageAlts: string[];
  requiredBlank: boolean;
  badNumbers: string[];
  badDates: string[];
  badDatetimes: string[];
  badYesNo: string[];
  nulText: string[];
  nulLongText: string[];
  nulHtml: string[];
  nulLink: string[];
  nulKeyword: string[];
  nulChoices: string[];
  nulImageAlts: string[];
  hasErrors: boolean;
}

/** Overlay edits from the preview document and field bar that match a known field. */
export function collectVisibleFieldEdits(
  doc: ParentNode | null,
  bar: ParentNode | null,
  ownerId: string,
  fields: readonly OverlayField[],
): OverlayFieldEdit[] {
  const iframeEdits = doc != null ? readOverlayEdits(doc, ownerId) : [];
  const barEdits = bar != null ? readOverlayEdits(bar, ownerId) : [];
  const allowed = new Set(fields.map((field) => field.name));
  return [...iframeEdits, ...barEdits].filter((edit) => allowed.has(edit.name));
}

/** Run every overlay field gate against the visible edits and current baseline. */
export function validateFieldEdits(
  fields: readonly OverlayField[],
  visibleEdits: readonly OverlayFieldEdit[],
  baseline: ReadonlyMap<string, string>,
): FieldValidationSnapshot {
  const blankRequiredText = blankRequiredTextFieldNames(fields, visibleEdits);
  const blankRequiredLinks = blankRequiredLinkFieldNames(fields, visibleEdits);
  const blankRequiredHtml = blankRequiredHtmlFieldNames(fields, visibleEdits);
  const blankRequiredNumbers = blankRequiredNumberFieldNames(fields, visibleEdits);
  const blankRequiredDates = blankRequiredDateFieldNames(fields, visibleEdits);
  const blankRequiredDatetimes = blankRequiredDatetimeFieldNames(
    fields,
    visibleEdits,
  );
  const blankRequiredKeywords = blankRequiredKeywordFieldNames(
    fields,
    visibleEdits,
  );
  const nulText = nulSingleLineTextFieldNames(fields, visibleEdits);
  const nulLongText = nulLongTextFieldNames(fields, visibleEdits);
  const nulHtml = nulHtmlFieldNames(fields, visibleEdits);
  const nulLink = nulLinkFieldNames(fields, visibleEdits);
  const nulKeyword = nulKeywordFieldNames(fields, visibleEdits);
  const nulChoices = nulChoiceFieldNames(fields, visibleEdits);
  const nulImageAlts = nulImageAltFieldNames(fields, visibleEdits);
  const badNumbers = invalidChangedNumberFieldNames(
    fields,
    visibleEdits,
    baseline,
  );
  const badDates = invalidChangedDateFieldNames(fields, visibleEdits, baseline);
  const badDatetimes = invalidChangedDatetimeFieldNames(
    fields,
    visibleEdits,
    baseline,
  );
  const badYesNo = invalidChangedYesNoFieldNames(fields, visibleEdits, baseline);
  const blankRequiredChoices = blankRequiredChoiceFieldNames(
    fields,
    visibleEdits,
  );
  const blankRequiredImageAlts = blankRequiredImageAltFieldNames(
    fields,
    visibleEdits,
  );
  const requiredLists = [
    blankRequiredText,
    blankRequiredLinks,
    blankRequiredHtml,
    blankRequiredNumbers,
    blankRequiredDates,
    blankRequiredDatetimes,
    blankRequiredKeywords,
    blankRequiredChoices,
    blankRequiredImageAlts,
  ];
  const requiredBlank = requiredLists.some((names) => names.length > 0);
  const hasErrors = [
    ...requiredLists,
    nulText,
    nulLongText,
    nulHtml,
    nulLink,
    nulKeyword,
    nulChoices,
    nulImageAlts,
    badNumbers,
    badDates,
    badDatetimes,
    badYesNo,
  ].some((names) => names.length > 0);
  return {
    blankRequiredText,
    blankRequiredLinks,
    blankRequiredHtml,
    blankRequiredNumbers,
    blankRequiredDates,
    blankRequiredDatetimes,
    blankRequiredKeywords,
    blankRequiredChoices,
    blankRequiredImageAlts,
    requiredBlank,
    badNumbers,
    badDates,
    badDatetimes,
    badYesNo,
    nulText,
    nulLongText,
    nulHtml,
    nulLink,
    nulKeyword,
    nulChoices,
    nulImageAlts,
    hasErrors,
  };
}

interface FieldErrorTexts {
  required: string;
  number: string;
  decimal: string;
  date: string;
  datetime: string;
  yesNo: string;
  textNul: string;
  longTextNul: string;
  htmlNul: string;
  linkNul: string;
  keywordNul: string;
  choiceNul: string;
  imageAltNul: string;
}

function fieldErrorTexts(): FieldErrorTexts {
  return {
    required: message(ASSEMBLY_MSG.FIELD_REQUIRED),
    number: message(ASSEMBLY_MSG.FIELD_NUMBER),
    decimal: message(ASSEMBLY_MSG.FIELD_DECIMAL),
    date: message(ASSEMBLY_MSG.FIELD_DATE),
    datetime: message(ASSEMBLY_MSG.FIELD_DATETIME),
    yesNo: message(ASSEMBLY_MSG.FIELD_YESNO),
    textNul: message(ASSEMBLY_MSG.FIELD_TEXT_NUL),
    longTextNul: message(ASSEMBLY_MSG.FIELD_LONGTEXT_NUL),
    htmlNul: message(ASSEMBLY_MSG.FIELD_HTML_NUL),
    linkNul: message(ASSEMBLY_MSG.FIELD_LINK_NUL),
    keywordNul: message(ASSEMBLY_MSG.FIELD_KEYWORD_NUL),
    choiceNul: message(ASSEMBLY_MSG.FIELD_CHOICE_NUL),
    imageAltNul: message(ASSEMBLY_MSG.FIELD_IMAGE_ALT_NUL),
  };
}

function assignFieldErrors(
  errors: Record<string, string>,
  names: readonly string[],
  text: string,
): void {
  for (const name of names) {
    errors[name] = text;
  }
}

/** Per-field refusal copy for page metadata draft issues (T016). */
function metadataValidationErrors(
  issues: readonly MetadataValidationIssue[],
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    if (issue.reason === "required") {
      errors[issue.name] = message(ASSEMBLY_MSG.FIELD_REQUIRED);
    } else if (issue.kind === "longtext") {
      errors[issue.name] = message(ASSEMBLY_MSG.FIELD_LONGTEXT_NUL);
    } else if (issue.kind === "html") {
      errors[issue.name] = message(ASSEMBLY_MSG.FIELD_HTML_NUL);
    } else if (issue.kind === "link") {
      errors[issue.name] = message(ASSEMBLY_MSG.FIELD_LINK_NUL);
    } else {
      errors[issue.name] = message(ASSEMBLY_MSG.FIELD_TEXT_NUL);
    }
  }
  return errors;
}

/** Per-field error copy for every gate that refused the save. */
export function buildFieldSaveErrors(
  fields: readonly OverlayField[],
  validation: FieldValidationSnapshot,
): Record<string, string> {
  const texts = fieldErrorTexts();
  const errors: Record<string, string> = {};
  assignFieldErrors(errors, validation.blankRequiredText, texts.required);
  assignFieldErrors(errors, validation.blankRequiredLinks, texts.required);
  assignFieldErrors(errors, validation.blankRequiredHtml, texts.required);
  assignFieldErrors(errors, validation.blankRequiredNumbers, texts.required);
  assignFieldErrors(errors, validation.blankRequiredDates, texts.required);
  assignFieldErrors(errors, validation.blankRequiredDatetimes, texts.required);
  assignFieldErrors(errors, validation.blankRequiredKeywords, texts.required);
  assignFieldErrors(errors, validation.blankRequiredChoices, texts.required);
  assignFieldErrors(errors, validation.blankRequiredImageAlts, texts.required);
  for (const name of validation.badNumbers) {
    const row = fields.find((field) => field.name === name);
    errors[name] = row?.numericFloat === true ? texts.decimal : texts.number;
  }
  assignFieldErrors(errors, validation.badDates, texts.date);
  assignFieldErrors(errors, validation.badDatetimes, texts.datetime);
  assignFieldErrors(errors, validation.badYesNo, texts.yesNo);
  assignFieldErrors(errors, validation.nulText, texts.textNul);
  assignFieldErrors(errors, validation.nulLongText, texts.longTextNul);
  assignFieldErrors(errors, validation.nulHtml, texts.htmlNul);
  assignFieldErrors(errors, validation.nulLink, texts.linkNul);
  assignFieldErrors(errors, validation.nulKeyword, texts.keywordNul);
  assignFieldErrors(errors, validation.nulChoices, texts.choiceNul);
  assignFieldErrors(errors, validation.nulImageAlts, texts.imageAltNul);
  return errors;
}

/** The alert notice shown for the first failing gate in priority order. */
export function pickFieldSaveNotice(
  fields: readonly OverlayField[],
  validation: FieldValidationSnapshot,
): string {
  const texts = fieldErrorTexts();
  if (validation.requiredBlank) {
    return texts.required;
  }
  if (validation.badNumbers.length > 0) {
    const allFloat = validation.badNumbers.every(
      (name) =>
        fields.find((field) => field.name === name)?.numericFloat === true,
    );
    return allFloat ? texts.decimal : texts.number;
  }
  if (validation.badDates.length > 0) {
    return texts.date;
  }
  if (validation.badDatetimes.length > 0) {
    return texts.datetime;
  }
  if (validation.badYesNo.length > 0) {
    return texts.yesNo;
  }
  if (validation.nulText.length > 0) {
    return texts.textNul;
  }
  if (validation.nulLongText.length > 0) {
    return texts.longTextNul;
  }
  if (validation.nulHtml.length > 0) {
    return texts.htmlNul;
  }
  if (validation.nulLink.length > 0) {
    return texts.linkNul;
  }
  if (validation.nulChoices.length > 0) {
    return texts.choiceNul;
  }
  if (validation.nulImageAlts.length > 0) {
    return texts.imageAltNul;
  }
  return texts.keywordNul;
}

/** Put refused number/date/datetime/yes-no controls back to their saved values. */
export function restoreRefusedFieldEdits(
  doc: ParentNode | null,
  bar: ParentNode | null,
  fields: readonly OverlayField[],
  validation: FieldValidationSnapshot,
): void {
  const refused = fields.filter(
    (field) =>
      validation.badNumbers.includes(field.name) ||
      validation.badDates.includes(field.name) ||
      validation.badDatetimes.includes(field.name) ||
      validation.badYesNo.includes(field.name),
  );
  if (refused.length === 0) {
    return;
  }
  if (doc != null) {
    restoreOverlayValues(doc, refused);
  }
  if (bar != null) {
    restoreOverlayValues(bar, refused);
  }
}

/**
 * Fallback content type used to match a dragged canvas asset to a widget
 * catalog option when the validated canvas drag payload carries no
 * authoritative asset type. The drag payload's own type always wins;
 * this guess (image extensions to {@code percImageAsset}, markup to
 * {@code percRawHtmlAsset}, plain-text-like to
 * {@code percSimpleTextAsset}, anything else to {@code percFileAsset})
 * only applies to type-less payloads.
 */
function canvasAssetContentType(path: string): string {
  const lower = path.toLowerCase();
  if (/\.(png|jpe?g|gif|webp|svg|bmp|ico|avif)$/.test(lower)) {
    return "percImageAsset";
  }
  if (/\.(html?|htm)$/.test(lower)) {
    return "percRawHtmlAsset";
  }
  if (/\.(txt|md|csv|json|xml)$/.test(lower)) {
    return "percSimpleTextAsset";
  }
  return "percFileAsset";
}

export function AssemblyHost({
  fetchPreview = fetchPreviewLocation,
  loadTemplates = loadAssemblyTemplates,
  loadPersistedPageTemplates = loadPageTemplates,
  changePersistedPageTemplate = changePageTemplate,
  createTemplateFromPage = createPageTemplateFromPage,
  loadPageTemplateRegionNames = defaultLoadPageTemplateRegionNames,
  loadCanvas = fetchSlotCanvas,
  addToSlot = addSlotRelationship,
  removeSlotRel = removeSlotRelationship,
  moveSlotRel = moveSlotRelationship,
  changeSlotTemplate = changeSlotTemplateSlot,
  loadAllowedTypes = fetchSlotAllowedTypes,
  loadAllowedTemplates = fetchSlotAllowedTemplates,
  createItem = createEditorItem,
  loadFields = fetchItemEditorFields,
  saveFields = saveItemEditorFields,
  checkout = checkoutEditorItem,
  loadType = getContentTypeDetail,
  loadKeywords = defaultLoadKeywords,
  getPreviewDocument = previewDocumentFromFrame,
  openWindow,
  loadTransitions = getItemWorkflowTransitions,
  checkOutPage = checkOutItem,
  checkInPage = checkInItem,
  runWorkflowTransition = transitionItem,
  loadChoices = fetchFieldChoiceCatalog,
  autosaveStorage,
  loadPageOverrides = defaultLoadPageOverrides,
  savePageOverrides = savePageLayoutStyleOverrides,
  loadLayoutWidgets = listLayoutWidgets,
  promoteWidgetAsset = promotePageWidgetAsset,
  detachWidgetAsset = detachPageWidgetAsset,
  loadWidgetAssetUsage = fetchPageWidgetAssetUsage,
  uploadWidgetAssetBinary = uploadItemEditorBinary,
  publishPage = publishEditorItem,
  loadCompare = fetchAssemblyRevisionCompare,
  loadRevisions = defaultLoadRevisions,
  restoreRevision = restoreItemRevision,
  confirmRestore,
  forceCheckin = forceCheckInItem,
  confirmForceCheckin,
  loadScheduleDates = loadEditorScheduleDates,
  saveScheduleDates = saveEditorScheduleDates,
  loadAssignees = getItemAssignees,
  delegateAssignees = delegateItemAssignees,
  loadRelatedCanvas,
  loadRelatedLocal,
  loadRelatedFolder,
  loadSiteImpact,
  loadTranslationVariants = listItemTranslationVariants,
  loadTranslationLocales = defaultLoadTranslationLocales,
  createTranslationVariants = createTranslations,
  approveIncremental = approveEditorItemToIncrementalQueue,
  unapproveIncremental = unapproveEditorItemOnIncrementalQueue,
  removeIncremental = removeEditorItemFromIncrementalQueue,
  stageItem = stageEditorItem,
  confirmStage,
  removeFromStaging = removeEditorItemFromStaging,
  confirmRemoveFromStaging,
  takedownItem = takedownEditorItem,
  loadTakedownLinked = loadLinkedPagesForTakedown,
  confirmTakedown,
  copyItem = defaultAssemblyCopyItem,
  copyPromotable = defaultAssemblyCopyPromotable,
  confirmCopy,
  copyItemToFolder = defaultAssemblyCopyItemToFolder,
  renameItem = defaultAssemblyRenameItem,
  loadItemLocation = defaultAssemblyLoadItemLocation,
  openExplorer,
  moveItem = defaultAssemblyMoveItem,
  resolveRecycleTarget = defaultAssemblyResolveRecycleTarget,
  recycleItem = defaultAssemblyRecycleItem,
  confirmRecycle,
  confirmDiscardUnsaved,
}: AssemblyHostProps = {}): React.ReactElement {
  const navigate = useNavigate();
  const [params, setSearchParams] = useSearchParams();
  const contentId = parsePositiveInt(params.get("contentId"));
  const editorConfirmDialogs = useExplorerConfirmDialog(
    "assembly-lifecycle-confirm",
    contentId,
  );
  const requestedTemplateId = parsePositiveInt(params.get("templateId"));
  const resolvedAutosaveStore: AutosaveStorage | null =
    autosaveStorage === undefined
      ? browserAutosaveStorage()
      : autosaveStorage;
  // Assembly drafts use their own storage namespace so they never collide
  // with Content Editor entries for the same item (keyed vs bare-name keys).
  const autosaveStore: AutosaveStorage | null = useMemo(
    () => assemblyAutosaveStorage(resolvedAutosaveStore),
    [resolvedAutosaveStore],
  );
  const previewPaintedRef = useRef(false);
  /** Unified visual-editor mode (spec 998 T012); deep-linkable via {@code ?mode=}. */
  const [editorMode, setEditorMode] = useState<AssemblyEditorMode>(() =>
    assemblyEditorModeFromParam((params.get("mode") ?? "").trim().toLowerCase()),
  );
  const [dirtyFieldNames, setDirtyFieldNames] = useState<string[]>([]);
  /**
   * Unsaved-changes review drawer (#9404, parent #8960): per-field
   * old→new rows over the Content-mode dirty session, with per-field and
   * bulk revert. Entries are rebuilt from the painted overlay on open,
   * after every revert, and on value-only edits behind the open drawer
   * (see {@code sessionValuesRevision}) because Assembly edits live on
   * overlay nodes, not in React draft state. Escape closes without touching the
   * draft; focus returns to the invoking control via the shared hooks.
   */
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewEntries, setReviewEntries] = useState<AssemblyReviewEntry[]>(
    [],
  );
  /**
   * Value-change revision for the open drawer (#9474 Erlang/Codex P2):
   * a value-only edit to an already-dirty field leaves the dirty-name
   * set unchanged, so {@code syncSessionDraft} preserves the
   * {@code dirtyFieldNames} array identity and an effect keyed on it
   * never re-derives the drawer rows. Bumping this revision (only while
   * the drawer is open, and only when the visible values actually
   * changed) re-runs that refresh without forcing a re-render on every
   * keystroke while the drawer is closed.
   */
  const [sessionValuesRevision, setSessionValuesRevision] = useState(0);
  const sessionValuesSignatureRef = useRef<string | null>(null);
  const reviewOpenRef = useRef(false);
  reviewOpenRef.current = reviewOpen;
  const reviewDialogRef = useRef<HTMLDivElement>(null);
  const reviewCloseRef = useRef<HTMLButtonElement>(null);
  /** Screen-reader announcements for open/revert, mirroring EditorHost. */
  const [reviewNotice, setReviewNotice] = useState("");
  /**
   * Deferred focus after a per-field review revert: reverting removes the
   * row (and its focused button), so focus moves to the next remaining
   * revert button, or Close review when none remains.
   */
  const [reviewFocusTarget, setReviewFocusTarget] = useState<
    { key: string } | { close: true } | null
  >(null);
  /** Revert buttons by entry key for the post-revert focus move. */
  const reviewRevertRefs = useRef<Record<string, HTMLButtonElement | null>>(
    {},
  );
  /** Escape on the review drawer is Close: the draft is unchanged. */
  useDialogEscape(reviewOpen, false, () => {
    setReviewOpen(false);
  });
  /** Keep keyboard focus inside the review drawer while it is open. */
  useDialogFocusTrap(reviewOpen, reviewDialogRef, reviewCloseRef);
  const [autosaveNotice, setAutosaveNotice] =
    useState<AutosavedEditorDraft | null>(null);
  const [autosaveDiscarded, setAutosaveDiscarded] = useState(false);
  const [choiceCatalogs, setChoiceCatalogs] = useState<
    Record<string, ChoiceOption[]>
  >({});
  const [lockInfo, setLockInfo] = useState<EditorCheckoutUserInfo | null>(
    null,
  );
  const [checkoutEstablished, setCheckoutEstablished] = useState(false);
  const fieldPayloadRef = useRef<ItemEditorFields | null>(null);
  const pendingRestoreDraftRef = useRef<Record<string, string> | null>(null);
  /** Draft keys whose last apply failed (e.g. choice catalog unavailable). */
  const failedRestoreKeysRef = useRef<Set<string>>(new Set());
  /** True once an armed draft had its first apply attempt (retries are subset-only). */
  const restoreAttemptedRef = useRef(false);
  /** Visible edit values at the last draft sync, to spot genuine user edits. */
  const lastVisibleValuesRef = useRef<Map<string, string>>(new Map());
  const autosaveOfferCheckedForRef = useRef<string | null>(null);

  const [templates, setTemplates] = useState<AssemblyTemplateOption[]>([]);
  const [templateId, setTemplateId] = useState<number | null>(null);
  /**
   * Live template mirror (#9369 Erlang P2): the post-revision-write
   * refresh reads the CURRENT selection through this ref instead of the
   * template captured when the write started, so a template switch in
   * the confirm window can never leave the selector and the iframe
   * preview on different templates.
   */
  const templateIdRef = useRef<number | null>(null);
  /**
   * Persisted page-template switch (#9661): dialog state, choice
   * catalog, resolved persisted template, region-override warning,
   * and the header notice. The preview selector above only switches
   * the preview assembly template; this flow writes the page's
   * persisted {@code templateid} through the existing
   * {@code changeTemplate} PUT. Generation refs (open/confirm and
   * warning loads) plus the same-tick lock ref guard every await so a
   * late completion can never write or refresh the wrong item.
   */
  const [pageTemplateSwitchOpen, setPageTemplateSwitchOpen] =
    useState(false);
  const [pageTemplateChoices, setPageTemplateChoices] = useState<
    PageTemplateChoice[]
  >([]);
  const [pageTemplateCurrentId, setPageTemplateCurrentId] = useState("");
  const [pageTemplateSelectedId, setPageTemplateSelectedId] = useState("");
  const [pageTemplateSwitchBusy, setPageTemplateSwitchBusy] =
    useState(false);
  const [pageTemplateSwitchLoading, setPageTemplateSwitchLoading] =
    useState(false);
  const [pageTemplateSwitchError, setPageTemplateSwitchError] =
    useState("");
  const [pageTemplateSwitchWarningLoading, setPageTemplateSwitchWarningLoading] =
    useState(false);
  const [pageTemplateSwitchWarning, setPageTemplateSwitchWarning] =
    useState<PageTemplateSwitchWarning | null>(null);
  const [pageTemplateSwitchNotice, setPageTemplateSwitchNotice] =
    useState<string | null>(null);
  const [pageTemplateSwitchNoticeRole, setPageTemplateSwitchNoticeRole] =
    useState<"status" | "alert">("status");
  const pageTemplateSwitchGenRef = useRef(0);
  const pageTemplateSwitchWarningGenRef = useRef(0);
  const pageTemplateSwitchLockRef = useRef(false);
  /**
   * Create-template-from-page (#9802): dialog/busy/error state plus the
   * created-template landing (the header "Open template in Design" link
   * target, cleared on item change). The write itself switches the
   * page's persisted template server-side, so this flow shares the
   * switch session guards and the post-write refresh helper; its own
   * generation/lock refs serialize it against the switch in both
   * directions.
   */
  const [createFromPageOpen, setCreateFromPageOpen] = useState(false);
  const [createFromPageBusy, setCreateFromPageBusy] = useState(false);
  const [createFromPageError, setCreateFromPageError] = useState("");
  const [createdTemplateFromPage, setCreatedTemplateFromPage] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const createFromPageGenRef = useRef(0);
  const createFromPageLockRef = useRef(false);
  const [previewHref, setPreviewHref] = useState<string | null>(null);
  /** Bumped after override saves so the assembled iframe remounts and re-renders (Codex P2). */
  const [previewReloadTick, setPreviewReloadTick] = useState(0);
  /**
   * Bumped by the preview iframe {@code onLoad} (#9259, design peer
   * {@code frameLoadTick}): host/viewport reposts gate on this tick so
   * a remounted frame's document has registered its canvas listener
   * before the preset is posted to it.
   */
  const [previewFrameLoadTick, setPreviewFrameLoadTick] = useState(0);
  const [errorKey, setErrorKey] = useState<string | null>(
    contentId == null ? ASSEMBLY_MSG.MISSING_ITEM : null,
  );
  const [loading, setLoading] = useState(contentId != null);
  /**
   * Live mirrors for the persisted-switch preview wait (#9661 Codex
   * P2 round 3): the confirm handler must observe the preview
   * effect's outcome (generation advance + loading settle + error
   * key) without a stale render closure.
   */
  const loadingRef = useRef(loading);
  const errorKeyRef = useRef<string | null>(errorKey);
  const [canvas, setCanvas] = useState<SlotCanvas | null>(null);
  const [selectedSlotId, setSelectedSlotId] = useState<number | null>(null);
  const [selectedRelId, setSelectedRelId] = useState<number | null>(null);
  const [slotNotice, setSlotNotice] = useState<string | null>(null);
  /**
   * Slot/related mutation serialization (#9369 Codex P2 round 5): a slot
   * relationship write (move/remove/add/change, via the slot bar, drag-drop,
   * or the related panel) and a revision restore/promote both rewrite the
   * owner's relationships, so they serialize on this lock in both
   * directions — revision writes refuse while it is held
   * ({@code revisionWriteBlocked}) and slot writes refuse while a revision
   * write owns the item ({@code assertSlotMutationWritable}).
   */
  const [slotMutationBusy, setSlotMutationBusy] = useState(false);
  const slotMutationLockRef = useRef(false);
  /** Canvas hover target mirrored from the preview iframe (host/hover + canvas/hover). */
  const [canvasHoverSlotId, setCanvasHoverSlotId] = useState<number | null>(null);
  /**
   * Active canvas drop target reported by the preview iframe
   * ({@code canvas/drop-target}). Only unlocked page regions are kept here;
   * locked or unknown targets clear it so the host never advertises a drop
   * the server would refuse.
   */
  const [canvasDropTargetKey, setCanvasDropTargetKey] = useState<string | null>(
    null,
  );
  const [workflowState, setWorkflowState] = useState<ItemStateTransition | null>(
    null,
  );
  const [workflowLoading, setWorkflowLoading] = useState(false);
  const [workflowRunning, setWorkflowRunning] = useState(false);
  const [workflowComment, setWorkflowComment] = useState("");
  const [workflowNotice, setWorkflowNotice] = useState<string | null>(null);
  const [workflowNoticeRole, setWorkflowNoticeRole] = useState<
    "status" | "alert"
  >("status");
  /**
   * Ad-hoc assignee staging + confirm dialog (#9321, mirrors EditorHost
   * #5163): the workflow panel edits the list; assignee-required triggers
   * open {@code EditorWorkflowAssigneeDialog} before running.
   */
  const [workflowAssignees, setWorkflowAssignees] = useState<string[]>([]);
  const [workflowAssigneeDraft, setWorkflowAssigneeDraft] = useState("");
  const [workflowAssigneeDialog, setWorkflowAssigneeDialog] = useState<
    string | null
  >(null);
  const [workflowAssigneeError, setWorkflowAssigneeError] = useState<
    string | null
  >(null);
  /**
   * Request-epoch guards (#9321 Codex P2 round 2): a late completion from a
   * previous item/request must never clear the busy flag or update the state
   * of a newer write after navigation.
   */
  const workflowTransitionGenRef = useRef(0);
  const approveRejectWriteGenRef = useRef(0);
  const incrementalApproveGenRef = useRef(0);
  const incrementalUnapproveGenRef = useRef(0);
  const incrementalRemoveGenRef = useRef(0);
  const [dragRelId, setDragRelId] = useState<number | null>(null);
  const [dragOverRelId, setDragOverRelId] = useState<number | null>(null);
  const [dragOverSlotId, setDragOverSlotId] = useState<number | null>(null);
  /** Preview-Only (#8342): hides inline edit outlines/chrome in the preview. */
  const [previewOnly, setPreviewOnlyState] = useState(false);
  const previewOnlyRef = useRef(false);
  const [dialog, setDialog] = useState<
    null | "add" | "create" | "change" | "sharedAsset"
  >(null);
  /** Pending slot-action confirm (#8765); resolver in the ref below. */
  const [slotConfirmRequest, setSlotConfirmRequest] = useState<{
    body: string;
  } | null>(null);
  const slotConfirmResolveRef = useRef<((confirmed: boolean) => void) | null>(
    null,
  );
  /**
   * Item lifecycle actions (#9368): rename, move, copy-to-folder, new
   * copy / promotable copy, and recycle reuse the Content Editor helpers +
   * destination pickers; dialogs and notices carry the same test ids as
   * EditorHost so both hosts expose one control vocabulary.
   */
  const [itemPath, setItemPath] = useState("");
  const [renameName, setRenameName] = useState("");
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameDone, setRenameDone] = useState(false);
  const [renameErrorKey, setRenameErrorKey] = useState<string | null>(null);
  const [renameErrorDetail, setRenameErrorDetail] = useState("");
  const [moveOpen, setMoveOpen] = useState(false);
  const [moveSourceParent, setMoveSourceParent] = useState("");
  const [moveBusy, setMoveBusy] = useState(false);
  const [moveDone, setMoveDone] = useState(false);
  const [moveErrorKey, setMoveErrorKey] = useState<string | null>(null);
  const [moveErrorDetail, setMoveErrorDetail] = useState("");
  const [copyBusy, setCopyBusy] = useState(false);
  const [copyErrorKey, setCopyErrorKey] = useState<string | null>(null);
  const [copyErrorDetail, setCopyErrorDetail] = useState("");
  const [copyFolderOpen, setCopyFolderOpen] = useState(false);
  const [copyFolderDefault, setCopyFolderDefault] = useState("");
  const [copyFolderDone, setCopyFolderDone] = useState("");
  const [copyFolderServerError, setCopyFolderServerError] = useState<
    string | null
  >(null);
  const [recycleBusy, setRecycleBusy] = useState(false);
  const [recycleErrorKey, setRecycleErrorKey] = useState<string | null>(null);
  const [recycleErrorDetail, setRecycleErrorDetail] = useState("");
  const [recycledContentId, setRecycledContentId] = useState<number | null>(
    null,
  );
  /** Bumped per item so late lifecycle responses never land on the next item. */
  const lifecycleGenRef = useRef(0);
  /**
   * Per-create lifecycle epochs for translation creates (#9471, #9503):
   * each epoch + item pair is captured BEFORE its own create POST starts
   * and stored keyed by that create's resolved result object.
   * TranslationsPanel awaits the create seam and only then fires onCreated
   * with the same result object, so onCreated consumes exactly its own
   * create's capture — overlapping creates (a create on item A still in
   * flight while the author switches to B and creates there) can never
   * validate against each other's epoch. An epoch read inside onCreated
   * would already be post-POST (#9368 pattern); a shared single slot let
   * B's capture overwrite A's, so A's late landing validated as fresh and
   * reached the discard guard on B's drafts (#9503). Entries are consumed
   * on use (a per-result queue tolerates a seam resolving overlapping
   * creates with the same result object; consumption order matches
   * completion/onCreated order), and a missing entry drops the landing.
   */
  const translationCreateEpochsRef = useRef<
    Map<CreateTranslationsResult, Array<{ gen: number; itemId: string }>>
  >(new Map());
  const renameSyncedForRef = useRef<string | null>(null);
  const copyToFolderButtonRef = useRef<HTMLButtonElement | null>(null);
  const recycleErrorRef = useRef<HTMLDivElement | null>(null);
  const [fieldPayload, setFieldPayload] = useState<ItemEditorFields | null>(null);
  const [schemaFields, setSchemaFields] = useState<ContentTypeFieldSummary[]>([]);
  const [keywordCatalog, setKeywordCatalog] = useState<KeywordSummary[]>([]);
  const [schemaReady, setSchemaReady] = useState(false);
  const [inlineFieldNames, setInlineFieldNames] = useState<string[]>([]);
  const [fieldNotice, setFieldNotice] = useState<string | null>(null);
  const [fieldNoticeRole, setFieldNoticeRole] = useState<"status" | "alert">("status");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [savingFields, setSavingFields] = useState(false);
  /**
   * Page layout/style override working state (spec 998 T014–T015; scoped
   * author contract #9052). Regions/CSS start at the saved baseline from
   * the loaded override document; edits stay local until the explicit
   * panel save (scoped layout-style-overrides PUT), and survive mode
   * switches because panels stay mounted.
   */
  const [pageOverrideContext, setPageOverrideContext] =
    useState<PageOverrideContext | null>(null);
  /**
   * Whether the mount override read has settled for the open item
   * (#9661 Codex P2 round 2): the persisted template switch must not
   * confirm before the saved override document is loaded and its
   * warning evaluated, even when the dialog opened mid-read. The
   * state drives the recompute effect; the ref mirrors it for the
   * confirm handler's live guard (mirrors pageOverridesPendingRef).
   */
  const [pageOverridesSettled, setPageOverridesSettled] = useState(false);
  const pageOverridesSettledRef = useRef(false);
  const [pageRegions, setPageRegions] = useState<PageRegionWire[]>([]);
  const [pageRegionsBaseline, setPageRegionsBaseline] = useState<PageRegionWire[]>([]);
  const [pageCssOverride, setPageCssOverride] = useState("");
  const [pageCssOverrideBaseline, setPageCssOverrideBaseline] = useState("");
  const [layoutWidgetOptions, setLayoutWidgetOptions] = useState<LayoutWidgetOption[]>([]);
  const [layoutOverrideNotice, setLayoutOverrideNotice] = useState<string | null>(null);
  const [layoutOverrideNoticeRole, setLayoutOverrideNoticeRole] = useState<
    "status" | "alert"
  >("status");
  const [styleOverrideNotice, setStyleOverrideNotice] = useState<string | null>(null);
  const [styleOverrideNoticeRole, setStyleOverrideNoticeRole] = useState<
    "status" | "alert"
  >("status");
  /** Widget asset scope action in flight ({@code region:index} key, spec 998 T019). */
  const [assetActionBusyKey, setAssetActionBusyKey] = useState<string | null>(null);
  /**
   * Live mirror of the widget-asset busy flag (#9369 Codex P2): revision
   * writes serialize against widget-asset scope mutations in both
   * directions, and the ref lets a handler refuse even when its render
   * closure predates the busy state (mirrors {@code slotMutationLockRef}).
   */
  const assetActionBusyRef = useRef(false);
  /**
   * Widget-asset binary field support by asset content type (#9197): loaded
   * once per distinct asset type so the Layout upload action only appears
   * when the asset actually has an image or file field.
   */
  const [assetBinaryFieldsByType, setAssetBinaryFieldsByType] = useState<
    Record<string, WidgetAssetBinaryField[]>
  >({});
  const assetBinaryTypeCacheRef = useRef<
    Record<string, WidgetAssetBinaryField[]>
  >({});
  const assetBinaryTypePendingRef = useRef<Set<string>>(new Set());
  /** Region targeted by the shared-asset content-browser picker (T020). */
  const [sharedAssetTargetRegion, setSharedAssetTargetRegion] = useState<string | null>(null);
  /** Shared Layout/Style save lock: both panels save through the same scoped override endpoint, so saves serialize (Codex P2). */
  const [savingPageOverrides, setSavingPageOverrides] = useState(false);
  /**
   * Bounded Layout/Style override undo/redo stacks (#9244). Layout and
   * Style keep separate histories so a shortcut in one mode never
   * rewrites the other mode's working copy; both reset to a fresh epoch
   * when the override document loads, saves, discards, or reloads.
   */
  const [layoutOverrideHistory, setLayoutOverrideHistory] =
    useState<PageLayoutOverrideHistory>(() => createPageLayoutHistory([]));
  const [styleOverrideHistory, setStyleOverrideHistory] =
    useState<PageStyleOverrideHistory>(() => createPageStyleHistory(""));
  /**
   * Internal page-widget clipboard (#9573): a deep-copied snapshot plus
   * its source region as the paste fallback, mirroring the template
   * editor's clipboard (#9489). Cleared whenever the override document
   * starts a fresh epoch (load/save/discard/reload via
   * {@code resetLayoutOverrideHistory}) so a snapshot can never paste
   * into a superseded document.
   */
  const [pageWidgetClipboard, setPageWidgetClipboard] =
    useState<PageWidgetClipboard | null>(null);
  /**
   * Live-preview responsive viewport (#9244): preset widths from the
   * shared {@code visualCanvas/viewportPresets} catalog (Desktop by
   * default). Custom widths resolve through the same catalog bounds;
   * an invalid custom width keeps the last valid frame width and
   * surfaces the cataloged invalid-width notice.
   */
  const [previewViewportId, setPreviewViewportId] =
    useState<ViewportPresetId>("desktop");
  const [previewCustomWidth, setPreviewCustomWidth] = useState("");

  function applyLayoutOverrideRegions(
    next: readonly PageRegionWire[],
    // Inspector text/row edits (#9488) coalesce like Style CSS bursts so
    // one typing run is one undo step, not one step per character.
    coalesceTyping = false,
  ): void {
    const nextHistory = coalesceTyping
      ? pushOverrideHistory(layoutOverrideHistory, next, pageRegionsEqual, {
          coalesceWithinMs: PAGE_STYLE_HISTORY_COALESCE_MS,
        })
      : pushPageLayoutHistory(layoutOverrideHistory, next);
    if (nextHistory === layoutOverrideHistory) {
      return;
    }
    setLayoutOverrideHistory(nextHistory);
    setPageRegions(next as PageRegionWire[]);
  }

  function applyStyleOverrideCss(next: string): void {
    const nextHistory = pushPageStyleHistory(styleOverrideHistory, next);
    if (nextHistory !== styleOverrideHistory) {
      setStyleOverrideHistory(nextHistory);
    }
    setPageCssOverride(next);
  }

  function resetLayoutOverrideHistory(
    regions: readonly PageRegionWire[],
  ): void {
    setLayoutOverrideHistory(createPageLayoutHistory(regions));
    setPageWidgetClipboard(null);
  }

  /**
   * Copy a widget to the internal clipboard (#9573): a deep-copied
   * snapshot (later source edits do not leak into it) plus its source
   * region as the paste fallback. Announced via the role=status
   * notice; the working regions themselves are untouched, so copy
   * never joins undo history.
   */
  function handleCopyPageWidget(regionName: string, widgetIndex: number): void {
    const clipboard = copyPageRegionWidgetToClipboard(
      pageRegions,
      regionName,
      widgetIndex,
    );
    if (!clipboard) {
      return;
    }
    setPageWidgetClipboard(clipboard);
    setLayoutOverrideNoticeRole("status");
    setLayoutOverrideNotice(
      message(DESIGN_MSG.LAYOUT_WIDGET_COPIED, [
        clipboard.widget.name?.trim() ||
          clipboard.widget.type?.trim() ||
          "widget",
      ]),
    );
  }

  /**
   * Paste the clipboard widget (#9573) through
   * {@code applyLayoutOverrideRegions}, so the paste is one undoable
   * Layout-history step exactly like duplicate. Target resolution is
   * the pure {@code resolvePageWidgetPasteRegionName}: an explicit
   * region wins when unlocked, a missing target falls back to the
   * clipboard source region, and an explicitly <em>locked</em> target
   * blocks with the locked-hint alert instead of writing anywhere.
   */
  function handlePastePageWidget(requestedRegionName?: string): void {
    if (!pageWidgetClipboard) {
      return;
    }
    const targetRegionName = resolvePageWidgetPasteRegionName(
      pageRegions,
      pageWidgetClipboard,
      requestedRegionName,
    );
    if (!targetRegionName) {
      const requested = requestedRegionName
        ? pageRegions.find((row) => row.name === requestedRegionName)
        : undefined;
      if (requested && isPageRegionLocked(requested)) {
        setLayoutOverrideNoticeRole("alert");
        setLayoutOverrideNotice(message(ASSEMBLY_MSG.REGION_LOCKED_HINT));
      }
      return;
    }
    const next = pastePageRegionWidget(
      pageRegions,
      pageWidgetClipboard,
      targetRegionName,
    );
    if (next === pageRegions) {
      setLayoutOverrideNoticeRole("alert");
      setLayoutOverrideNotice(message(ASSEMBLY_MSG.REGION_LOCKED_HINT));
      return;
    }
    applyLayoutOverrideRegions(next);
    setLayoutOverrideNoticeRole("status");
    setLayoutOverrideNotice(
      message(DESIGN_MSG.LAYOUT_WIDGET_PASTED, [
        pageWidgetClipboard.widget.name?.trim() ||
          pageWidgetClipboard.widget.type?.trim() ||
          "widget",
        targetRegionName,
      ]),
    );
  }

  function resetStyleOverrideHistory(css: string): void {
    setStyleOverrideHistory(createPageStyleHistory(css));
  }

  function handleUndoLayoutOverrides(): void {
    if (!canUndoOverrideHistory(layoutOverrideHistory)) {
      return;
    }
    const nextHistory = undoOverrideHistory(layoutOverrideHistory);
    setLayoutOverrideHistory(nextHistory);
    setPageRegions(nextHistory.present as PageRegionWire[]);
    setLayoutOverrideNotice(null);
  }

  function handleRedoLayoutOverrides(): void {
    if (!canRedoOverrideHistory(layoutOverrideHistory)) {
      return;
    }
    const nextHistory = redoOverrideHistory(layoutOverrideHistory);
    setLayoutOverrideHistory(nextHistory);
    setPageRegions(nextHistory.present as PageRegionWire[]);
    setLayoutOverrideNotice(null);
  }

  function handleUndoStyleOverrides(): void {
    if (!canUndoOverrideHistory(styleOverrideHistory)) {
      return;
    }
    const nextHistory = undoOverrideHistory(styleOverrideHistory);
    setStyleOverrideHistory(nextHistory);
    setPageCssOverride(nextHistory.present);
    setStyleOverrideNotice(null);
  }

  function handleRedoStyleOverrides(): void {
    if (!canRedoOverrideHistory(styleOverrideHistory)) {
      return;
    }
    const nextHistory = redoOverrideHistory(styleOverrideHistory);
    setStyleOverrideHistory(nextHistory);
    setPageCssOverride(nextHistory.present);
    setStyleOverrideNotice(null);
  }
  /**
   * Page metadata and SEO chrome (spec 998 T016): the shared
   * EditorPageMetadataPanel groups page metadata fields; drafts edit through
   * the same item fields PUT as Content overlay edits and join the unified
   * dirty/autosave session.
   */
  const [metadataPanelOpen, setMetadataPanelOpen] = useState(false);
  const [metadataDraft, setMetadataDraft] = useState<Record<string, string>>({});
  const [metadataOpenGroups, setMetadataOpenGroups] = useState<
    Record<string, boolean>
  >(() => defaultPageMetadataOpenGroups());
  /** Embedded compare panel (spec 998 T016) and Publish Now dialog state. */
  const [compareOpen, setCompareOpen] = useState(false);
  const compareRestoreRef = useRef<(() => boolean) | null>(null);
  const modeTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const canvasOrigin = useMemo(
    () =>
      typeof window !== "undefined"
        ? normalizeOrigin(window.location?.origin ?? "")
        : null,
    [],
  );
  const resolvedPreviewViewport = useMemo(
    () => resolveViewportPreset(previewViewportId, previewCustomWidth),
    [previewViewportId, previewCustomWidth],
  );
  // An invalid custom width keeps the last valid frame width (the
  // alert explains why); the ref only advances on a valid resolution.
  const lastValidPreviewWidthRef = useRef(VIEWPORT_PRESETS.desktop.width);
  useEffect(() => {
    if (resolvedPreviewViewport != null) {
      lastValidPreviewWidthRef.current = resolvedPreviewViewport.width;
    }
  }, [resolvedPreviewViewport]);
  const previewFrameWidth =
    resolvedPreviewViewport?.width ?? lastValidPreviewWidthRef.current;
  const previewViewportInvalid =
    previewViewportId === "custom" && resolvedPreviewViewport == null;
  const previewViewportLabels: Record<ViewportPresetId, string> = {
    desktop: DESIGN_MSG.LAYOUT_VIEWPORT_DESKTOP,
    tablet: DESIGN_MSG.LAYOUT_VIEWPORT_TABLET,
    mobile: DESIGN_MSG.LAYOUT_VIEWPORT_MOBILE,
    custom: DESIGN_MSG.LAYOUT_VIEWPORT_CUSTOM,
  };
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishBusy, setPublishBusy] = useState(false);
  const [publishServerError, setPublishServerError] = useState<string | null>(
    null,
  );
  const [publishNotice, setPublishNotice] = useState<string | null>(null);
  /**
   * In-app confirm for Stage / Remove from staging / Take down (#9367,
   * mirrors EditorHost #8769): Cancel / Escape resolves false and nothing
   * runs, so a displaced or unmounted request can never stage or take down.
   */
  const publishConfirmDialogs = useExplorerConfirmDialog("assembly-confirm");
  /**
   * Stage / Remove from staging / Take down / Publishing history (#9367,
   * mirrors EditorHost #4915/#4916/#4862/#4863): the same item-level
   * publish actions the Content Editor offers. Completion regions stay
   * mounted so assistive tech announces the change; failures stay on the
   * host and never claim success; drafts are never reloaded or cleared.
   */
  const [stageBusy, setStageBusy] = useState(false);
  const [stageDone, setStageDone] = useState(false);
  const [stageErrorKey, setStageErrorKey] = useState<string | null>(null);
  const [stageErrorDetail, setStageErrorDetail] = useState("");
  const [unstageBusy, setUnstageBusy] = useState(false);
  const [unstageDone, setUnstageDone] = useState(false);
  const [unstageErrorKey, setUnstageErrorKey] = useState<string | null>(null);
  const [unstageErrorDetail, setUnstageErrorDetail] = useState("");
  const [takedownBusy, setTakedownBusy] = useState(false);
  const [takedownDone, setTakedownDone] = useState(false);
  const [takedownErrorKey, setTakedownErrorKey] = useState<string | null>(null);
  const [takedownErrorDetail, setTakedownErrorDetail] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  /**
   * Cross-action guard (#9367 Codex P2): Stage, Remove from staging, Take
   * down, and Publish Now all target the same item and conflict, so one
   * in-flight item-level publish action disables the others (including
   * while a confirm or the linked-page lookup is pending). The ref closes
   * the same-tick window before the disabled state renders.
   */
  const [publishActionPending, setPublishActionPending] = useState(false);
  const publishActionLockRef = useRef(false);
  /**
   * Per-action request epochs (#9367, same guard as #9321): a late
   * completion from a previous item/request can never clear a newer busy
   * flag or report success for the wrong item.
   */
  const stageGenRef = useRef(0);
  const unstageGenRef = useRef(0);
  const takedownGenRef = useRef(0);
  /**
   * Revision restore / promote + force check-in (#9369, mirrors
   * EditorHost): the restore toggle loads the revision list only when
   * opened; restore and promote both write through itemmanagement
   * restoreRevision and then refresh fields/preview/revisions. Force
   * check-in steals another user's checkout behind the in-app confirm.
   * Both share the publish-action lock above (same-item writes serialize)
   * and carry per-action epoch guards so a late completion from a
   * previous item never reports success or refreshes the wrong session.
   */
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreRevisions, setRestoreRevisions] = useState<ItemRevision[]>([]);
  const [restoreSelected, setRestoreSelected] = useState<number | "">("");
  const [restoreRestorable, setRestoreRestorable] = useState(false);
  const [restoreErrorKey, setRestoreErrorKey] = useState<string | null>(null);
  const [restoreErrorDetail, setRestoreErrorDetail] = useState("");
  const [restoreLoadErrorKey, setRestoreLoadErrorKey] = useState<string | null>(
    null,
  );
  const [restoreDone, setRestoreDone] = useState(false);
  /**
   * Post-restore refresh retry state (#9369 Codex P2 round 3): when the
   * revision write committed but its refresh partially failed, saves
   * stay blocked behind this error (with a refresh-only retry) instead
   * of returning to an editable stale session.
   */
  const [revisionRefreshError, setRevisionRefreshError] = useState<
    string | null
  >(null);
  const [revisionRefreshBusy, setRevisionRefreshBusy] = useState(false);
  const [forceCheckinBusy, setForceCheckinBusy] = useState(false);
  const [forceCheckinDone, setForceCheckinDone] = useState(false);
  const [forceCheckinErrorKey, setForceCheckinErrorKey] = useState<
    string | null
  >(null);
  const [forceCheckinErrorDetail, setForceCheckinErrorDetail] = useState("");
  const restoreGenRef = useRef(0);
  const forceCheckinGenRef = useRef(0);
  /**
   * Revision-write lock (#9369 Codex P1): held for the whole
   * restore/promote/flight+refresh and force check-in flight. Field and
   * override saves refuse to start while it is held (their reload/PUT
   * would overwrite or be overwritten by the revision refresh), and
   * {@link revisionWriteBlocked} refuses revision writes while a save
   * is in flight — the two directions serialize on the same item.
   */
  const revisionWriteLockRef = useRef(false);
  /**
   * Overrides-reload requirement (#9369 Codex P2 round 4): set when a
   * revision refresh finds a loaded page-override context, cleared only
   * by a successful reload. A failed reload clears the context itself,
   * so keying the retry off {@code pageOverrideContext != null} would
   * skip the reload forever.
   */
  const overridesReloadRequiredRef = useRef(false);
  /**
   * Page-override read generation + pending/context mirrors (#9369 Codex
   * P2 round 5): the mount read is cancelled only on item change, so a
   * pre-restore read still in flight when a revision refresh starts could
   * install pre-restore Layout/Style over the restored document. Bumping
   * the generation at refresh start invalidates that read; the pending and
   * context mirrors (live refs, unlike the render closure) tell the
   * refresh whether a reload is required even when the context state has
   * not landed yet. The same epoch is the #9423 ownership guard: the
   * item-switch reset, the mount read, and the post-asset-change reload
   * all move it so a late reload from the previous item can never install
   * its Layout/Style document on (or invalidate the read for) the item
   * the author moved to. (Single declaration — #9369 and #9423 each
   * added one on their own branches; the rebase keeps this one.)
   */
  const pageOverridesGenRef = useRef(0);
  const pageOverridesPendingRef = useRef(false);
  const pageOverrideContextRef = useRef<PageOverrideContext | null>(null);
  /**
   * Shared preview-request generation (#9369 Codex P2 round 5): the preview
   * effect and the post-revision-write refresh both fetch the
   * revision-pinned preview URL. A shared generation lets the refresh
   * invalidate an earlier still-pending effect fetch so its late
   * (pre-promotion) response cannot revert the refreshed href.
   */
  const previewRequestGenRef = useRef(0);
  /**
   * Shared canvas-read generation (#9369 Codex P2): every
   * {@code applyCanvasRefresh} read claims the next generation and only
   * the current generation may commit slots (or bump the related panel).
   * The post-revision-write refresh bumps it when it takes ownership, so
   * an initial/template-switch read still in flight from before the
   * restore drops instead of overwriting the restored slots.
   */
  const canvasGenRef = useRef(0);
  /** Live mirror of the post-restore refresh error for ref-based guards. */
  const revisionRefreshErrorRef = useRef<string | null>(null);
  /**
   * Quick Approve/Reject bar + incremental-queue dialogs (#9321, mirrors
   * EditorHost #6483/#5124/#5161/#5162): the session strip carries the same
   * one-click actions and confirms; writes reuse the existing incremental
   * helpers and never touch unsaved Content/Layout/Style drafts.
   */
  const [incrementalApproveOpen, setIncrementalApproveOpen] = useState(false);
  const [incrementalApproveBusy, setIncrementalApproveBusy] = useState(false);
  const [incrementalApproved, setIncrementalApproved] = useState(false);
  const [incrementalApproveError, setIncrementalApproveError] = useState<
    string | null
  >(null);
  const [incrementalUnapproveOpen, setIncrementalUnapproveOpen] =
    useState(false);
  const [incrementalUnapproveBusy, setIncrementalUnapproveBusy] =
    useState(false);
  const [incrementalUnapproved, setIncrementalUnapproved] = useState(false);
  const [incrementalUnapproveError, setIncrementalUnapproveError] = useState<
    string | null
  >(null);
  const [incrementalRemoveOpen, setIncrementalRemoveOpen] = useState(false);
  const [incrementalRemoveBusy, setIncrementalRemoveBusy] = useState(false);
  const [incrementalRemoved, setIncrementalRemoved] = useState(false);
  const [incrementalRemoveError, setIncrementalRemoveError] = useState<
    string | null
  >(null);
  const [approveReject, setApproveReject] = useState<{
    action: EditorApproveRejectAction;
    trigger: string;
  } | null>(null);
  const [approveRejectComment, setApproveRejectComment] = useState("");
  const [approveRejectBusy, setApproveRejectBusy] = useState(false);
  const [approveRejectError, setApproveRejectError] = useState<string | null>(
    null,
  );
  const [approveRejectDone, setApproveRejectDone] =
    useState<EditorApproveRejectAction | null>(null);
  /**
   * Scheduled transitions (embargo/expiry) chrome (#9196, spec 998 FR-009):
   * mirrors the Content Editor host — the collapsed toggle loads item dates
   * on open and the panel's Set/Clear reuse the Schedule / Clear-schedule
   * dialogs without touching the unified dirty draft.
   */
  const [scheduledTransitionsOpen, setScheduledTransitionsOpen] = useState(false);
  const [scheduledTransitionsBusy, setScheduledTransitionsBusy] = useState(false);
  const [scheduledTransitionsDates, setScheduledTransitionsDates] =
    useState<ItemScheduleDates | null>(null);
  const [scheduledTransitionsLoadErrorKey, setScheduledTransitionsLoadErrorKey] =
    useState<string | null>(null);
  const [scheduledTransitionsLoadErrorDetail, setScheduledTransitionsLoadErrorDetail] =
    useState("");
  /**
   * Companion item panels (#9277, mirrors EditorHost): delegation
   * (assignee change, #7811), workflow history (#5829), related content,
   * and page site impact. Each is collapsed behind a workflow-bar toggle
   * and loads only when opened, so opening the visual editor never fires
   * their reads and unsaved Content/Layout/Style drafts stay untouched.
   * Delegation/history carry item+generation guards (below) so a late
   * response for a previous item cannot contaminate the open one.
   */
  const [delegationOpen, setDelegationOpen] = useState(false);
  const [delegationCurrent, setDelegationCurrent] = useState<string[]>([]);
  const [delegationDraft, setDelegationDraft] = useState<string[]>([]);
  const [delegationInput, setDelegationInput] = useState("");
  const [delegationBusy, setDelegationBusy] = useState(false);
  const [delegationSaved, setDelegationSaved] = useState(false);
  const [delegationErrorKey, setDelegationErrorKey] = useState<string | null>(
    null,
  );
  const [delegationErrorDetail, setDelegationErrorDetail] = useState("");
  const [delegationLoadFailed, setDelegationLoadFailed] = useState(false);
  const [delegationLoading, setDelegationLoading] = useState(false);
  const delegationItemRef = useRef<string | null>(null);
  const delegationGenRef = useRef(0);
  /**
   * Reset delegation whenever a different item opens (#7811 peer): the
   * host does not remount across items, so without this an open panel
   * would keep showing the previous item's names — and a staged draft
   * saved afterwards would target the new item.
   */
  useEffect(() => {
    delegationItemRef.current = contentId == null ? null : String(contentId);
    delegationGenRef.current += 1;
    setDelegationOpen(false);
    setDelegationCurrent([]);
    setDelegationDraft([]);
    setDelegationInput("");
    setDelegationSaved(false);
    setDelegationErrorKey(null);
    setDelegationErrorDetail("");
    setDelegationLoadFailed(false);
    setDelegationLoading(false);
  }, [contentId]);
  const [workflowHistoryOpen, setWorkflowHistoryOpen] = useState(false);
  const [workflowHistoryBusy, setWorkflowHistoryBusy] = useState(false);
  const [workflowHistoryComments, setWorkflowHistoryComments] = useState<
    ItemAuditComment[]
  >([]);
  const [workflowHistoryLoadErrorKey, setWorkflowHistoryLoadErrorKey] =
    useState<string | null>(null);
  const [workflowHistoryLoadErrorDetail, setWorkflowHistoryLoadErrorDetail] =
    useState("");
  const workflowHistoryGenRef = useRef(0);
  /** Reset workflow history on item change so the previous item's audit rows never show for the new item (#9277 epoch guard). */
  useEffect(() => {
    workflowHistoryGenRef.current += 1;
    setWorkflowHistoryOpen(false);
    setWorkflowHistoryBusy(false);
    setWorkflowHistoryComments([]);
    setWorkflowHistoryLoadErrorKey(null);
    setWorkflowHistoryLoadErrorDetail("");
  }, [contentId]);
  /** Related content + site impact sections (#9277); each panel loads only when its section opens. */
  const [relatedContentOpen, setRelatedContentOpen] = useState(false);
  /**
   * Host slot-canvas version (#9277 Codex P2): bumped by host-originated
   * {@code refreshCanvas} calls so the related panel remounts (and
   * reloads) after host slot mutations instead of acting on stale
   * relationship rows. Related-originated writes refresh quietly (see
   * {@code applyCanvasRefresh}) so in-flight panel dialogs survive.
   */
  const [slotCanvasVersion, setSlotCanvasVersion] = useState(0);
  const [siteImpactOpen, setSiteImpactOpen] = useState(false);
  /**
   * Translations panel section (#9403, mirrors EditorHost's mount of the
   * shared TranslationsPanel): collapsed behind a workflow-bar toggle and
   * loads only when opened. Reset on item change like the other companion
   * panels so a variant switch never leaves the previous item's panel open.
   */
  const [translationsOpen, setTranslationsOpen] = useState(false);
  useEffect(() => {
    setTranslationsOpen(false);
  }, [contentId]);
  /**
   * Reset the persisted page-template switch on item change (#9661):
   * bump both generations so late choice/warning/confirm completions
   * drop, release the same-tick lock for the new item, and close any
   * dialog left open for the previous page.
   */
  useEffect(() => {
    pageTemplateSwitchGenRef.current += 1;
    pageTemplateSwitchWarningGenRef.current += 1;
    pageTemplateSwitchLockRef.current = false;
    setPageTemplateSwitchOpen(false);
    setPageTemplateSwitchBusy(false);
    setPageTemplateSwitchLoading(false);
    setPageTemplateSwitchError("");
    setPageTemplateSwitchWarning(null);
    setPageTemplateSwitchWarningLoading(false);
    setPageTemplateSwitchNotice(null);
    setPageTemplateSwitchNoticeRole("status");
    // Create-template-from-page (#9802) resets with the item too: bump its
    // generation and release its lock so a late completion for the
    // previous page can never refresh or announce on the new item.
    createFromPageGenRef.current += 1;
    createFromPageLockRef.current = false;
    setCreateFromPageOpen(false);
    setCreateFromPageBusy(false);
    setCreateFromPageError("");
    setCreatedTemplateFromPage(null);
  }, [contentId]);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleBusy, setScheduleBusy] = useState(false);
  const [scheduleSaving, setScheduleSaving] = useState(false);
  const [scheduleDone, setScheduleDone] = useState(false);
  const [scheduleCurrent, setScheduleCurrent] =
    useState<ItemScheduleDates | null>(null);
  const [scheduleServerError, setScheduleServerError] = useState<string | null>(
    null,
  );
  const [scheduleLoadError, setScheduleLoadError] = useState("");
  const [clearScheduleOpen, setClearScheduleOpen] = useState(false);
  const [clearScheduleBusy, setClearScheduleBusy] = useState(false);
  const [clearScheduleSaving, setClearScheduleSaving] = useState(false);
  const [clearScheduleDone, setClearScheduleDone] = useState(false);
  const [clearScheduleCurrent, setClearScheduleCurrent] =
    useState<ItemScheduleDates | null>(null);
  const [clearScheduleServerError, setClearScheduleServerError] = useState<
    string | null
  >(null);
  const [clearScheduleLoadError, setClearScheduleLoadError] = useState("");
  /**
   * Active item id mirror for async schedule continuations (#9196): a
   * response that lands after navigating to another item is dropped so it
   * cannot reopen A's dialog over B.
   */
  const activeContentIdRef = useRef<string | null>(null);
  activeContentIdRef.current = contentId != null ? String(contentId) : null;
  templateIdRef.current = templateId;
  loadingRef.current = loading;
  errorKeyRef.current = errorKey;
  pageOverrideContextRef.current = pageOverrideContext;
  revisionRefreshErrorRef.current = revisionRefreshError;
  /** True while the post-schedule workflow/revision refresh is in flight (#9196). */
  const [postScheduleRefreshBusy, setPostScheduleRefreshBusy] = useState(false);
  /** Post-schedule refresh failure; offers a draft-preserving retry (#9196). */
  const [scheduleRefreshError, setScheduleRefreshError] = useState<string | null>(
    null,
  );
  /** Inline HTML region the rich-text toolbar currently edits (R15 / #8118). */
  const [richField, setRichField] = useState<{
    name: string;
    label: string;
    element: HTMLElement;
  } | null>(null);
  /**
   * Managed-link/image picker session (#9571): the pick kind, the region
   * being edited, and the toolbar's selection snapshot taken before the
   * ContentBrowser opened, so cancel/confirm restore it exactly.
   */
  const [richBrowse, setRichBrowse] = useState<{
    kind: "link" | "image";
    element: HTMLElement;
    selection: Range | null;
    /** Browse-session generation; bumped on open/cancel so a slow resolve
     * landing after a field cancel is dropped instead of applied (#9571). */
    gen: number;
    /** Region markup when the picker opened; a mismatch also drops it. */
    htmlAtOpen: string;
  } | null>(null);
  const richBrowseRef = useRef<typeof richBrowse>(null);
  richBrowseRef.current = richBrowse;
  const richBrowseGenRef = useRef(0);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  /** Values read after the overlay is painted, before the author edits. */
  const fieldBaselineRef = useRef<Map<string, string>>(new Map());
  /** Latest metadata rows/draft for the overlay-draft restore and sync closures. */
  const metadataRowsRef = useRef<EditorFieldRow[]>([]);
  const metadataDraftRef = useRef<Record<string, string>>({});
  /** Reset the metadata draft and its render mirror together. */
  function clearMetadataDraft(): void {
    metadataDraftRef.current = {};
    setMetadataDraft({});
  }
  const slotPickerRef = useRef<SlotDependentPickerSession | null>(null);
  const slotCreatePickerRef = useRef<SlotCreatePickerSession | null>(null);
  const slotTemplatePickerRef = useRef<SlotTemplateSlotPickerSession | null>(
    null,
  );
  /** HTML5 drag source survives the drag events even when a test has no DataTransfer. */
  const dragRelIdRef = useRef<number | null>(null);

  useEffect(() => {
    document.title = message(ASSEMBLY_MSG.TITLE);
  }, []);

  useEffect(() => {
    if (contentId == null) {
      setLoading(false);
      setErrorKey(ASSEMBLY_MSG.MISSING_ITEM);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setErrorKey(null);
    void (async () => {
      try {
        const menus = await loadTemplates(contentId);
        if (cancelled) {
          return;
        }
        const options = templateOptionsFromMenus(menus);
        setTemplates(options);
        const requestedInList =
          requestedTemplateId != null &&
          options.some((o) => o.id === requestedTemplateId);
        if (
          requestedTemplateId != null &&
          options.length > 0 &&
          !requestedInList
        ) {
          setTemplateId(null);
          setPreviewHref(null);
          setErrorKey(ASSEMBLY_MSG.TEMPLATE_MISMATCH);
          setLoading(false);
          return;
        }
        const nextId =
          (requestedInList ||
          (requestedTemplateId != null && options.length === 0)
            ? requestedTemplateId
            : null) ??
          options[0]?.id ??
          null;
        setTemplateId(nextId);
        if (nextId == null) {
          setPreviewHref(null);
          setErrorKey(ASSEMBLY_MSG.NO_TEMPLATE);
          setLoading(false);
        }
      } catch {
        if (cancelled) {
          return;
        }
        setTemplateId(null);
        setPreviewHref(null);
        setErrorKey(ASSEMBLY_MSG.NO_TEMPLATE);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [contentId, requestedTemplateId, loadTemplates]);

  useEffect(() => {
    if (contentId == null || templateId == null) {
      return;
    }
    // Shared generation (#9369 Codex P2 round 5): the post-revision-write
    // refresh bumps this before fetching the promoted revision's URL, so a
    // late response from this earlier effect fetch can no longer revert
    // the preview to the pre-promotion revision.
    const gen = ++previewRequestGenRef.current;
    let cancelled = false;
    setLoading(true);
    setErrorKey(null);
    void (async () => {
      try {
        const loc = await fetchPreview(contentId, templateId);
        if (cancelled || gen !== previewRequestGenRef.current) {
          return;
        }
        const href = resolveAssemblerHref(loc.previewUrl);
        if (href == null) {
          setPreviewHref(null);
          setErrorKey(ASSEMBLY_MSG.PREVIEW_FAILED);
        } else {
          setPreviewHref(href);
        }
      } catch {
        if (!cancelled && gen === previewRequestGenRef.current) {
          setPreviewHref(null);
          setErrorKey(ASSEMBLY_MSG.PREVIEW_FAILED);
        }
      } finally {
        if (!cancelled && gen === previewRequestGenRef.current) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [contentId, templateId, fetchPreview]);

  const selectedLabel = useMemo(() => {
    return templates.find((t) => t.id === templateId)?.label;
  }, [templates, templateId]);

  const overlayFields: OverlayField[] = useMemo(() => {
    if (fieldPayload == null || !schemaReady) {
      return [];
    }
    const emptyChoiceLabel = message(ASSEMBLY_MSG.KEYWORD_EMPTY);
    const yesNoEmpty = message(ASSEMBLY_MSG.YESNO_EMPTY);
    const yesLabel = message(ASSEMBLY_MSG.YESNO_YES);
    const noLabel = message(ASSEMBLY_MSG.YESNO_NO);
    const choiceEmpty = message(ASSEMBLY_MSG.CHOICE_EMPTY);
    return contentOverlayFields(fieldPayload, schemaFields).map((row) => {
      if (row.kind === "keyword") {
        return {
          ...row,
          choices: keywordChoicesForField(keywordCatalog, row.name),
          emptyChoiceLabel,
        };
      }
      if (row.kind === "yesno") {
        return {
          ...row,
          emptyChoiceLabel: yesNoEmpty,
          yesLabel,
          noLabel,
        };
      }
      if (row.kind === "singlechoice" || row.kind === "multichoice") {
        return {
          ...row,
          choices: choiceCatalogs[row.name] ?? [],
          emptyChoiceLabel: choiceEmpty,
        };
      }
      if (row.kind === "imagealt") {
        return {
          ...row,
          label: message(ASSEMBLY_MSG.IMAGE_ALT_LABEL, [row.label]),
        };
      }
      return row;
    });
  }, [
    fieldPayload,
    schemaFields,
    schemaReady,
    keywordCatalog,
    choiceCatalogs,
  ]);

  useEffect(() => {
    setScheduledTransitionsOpen(false);
    setScheduledTransitionsBusy(false);
    setScheduledTransitionsDates(null);
    setScheduledTransitionsLoadErrorKey(null);
    setScheduledTransitionsLoadErrorDetail("");
    setScheduleOpen(false);
    setScheduleBusy(false);
    setScheduleSaving(false);
    setScheduleDone(false);
    setScheduleCurrent(null);
    setScheduleServerError(null);
    setScheduleLoadError("");
    setClearScheduleOpen(false);
    setClearScheduleBusy(false);
    setClearScheduleSaving(false);
    setClearScheduleDone(false);
    setClearScheduleCurrent(null);
    setClearScheduleServerError(null);
    setClearScheduleLoadError("");
    setPostScheduleRefreshBusy(false);
    setScheduleRefreshError(null);
    // Workflow dialog state resets per item (#9321) so a staged assignee or
    // open confirm can never carry over to the next item; bump every write
    // epoch so late completions are dropped.
    workflowTransitionGenRef.current += 1;
    approveRejectWriteGenRef.current += 1;
    incrementalApproveGenRef.current += 1;
    incrementalUnapproveGenRef.current += 1;
    incrementalRemoveGenRef.current += 1;
    setWorkflowRunning(false);
    setWorkflowAssignees([]);
    setWorkflowAssigneeDraft("");
    setWorkflowAssigneeDialog(null);
    setWorkflowAssigneeError(null);
    setIncrementalApproveOpen(false);
    setIncrementalApproveBusy(false);
    setIncrementalApproved(false);
    setIncrementalApproveError(null);
    setIncrementalUnapproveOpen(false);
    setIncrementalUnapproveBusy(false);
    setIncrementalUnapproved(false);
    setIncrementalUnapproveError(null);
    setIncrementalRemoveOpen(false);
    setIncrementalRemoveBusy(false);
    setIncrementalRemoved(false);
    setIncrementalRemoveError(null);
    setApproveReject(null);
    setApproveRejectComment("");
    setApproveRejectBusy(false);
    setApproveRejectError(null);
    setApproveRejectDone(null);
    // Stage/unstage/takedown state and the publishing-history dialog reset
    // per item (#9367) with the same epoch guard, so a late completion can
    // never report success for the previous item or leave a dialog open on
    // the next one.
    stageGenRef.current += 1;
    unstageGenRef.current += 1;
    takedownGenRef.current += 1;
    publishActionLockRef.current = false;
    setPublishActionPending(false);
    setStageBusy(false);
    setStageDone(false);
    setStageErrorKey(null);
    setStageErrorDetail("");
    setUnstageBusy(false);
    setUnstageDone(false);
    setUnstageErrorKey(null);
    setUnstageErrorDetail("");
    setTakedownBusy(false);
    setTakedownDone(false);
    setTakedownErrorKey(null);
    setTakedownErrorDetail("");
    setHistoryOpen(false);
    // Revision restore / force check-in state resets per item (#9369)
    // with the same epoch guard, so a late restore completion can never
    // refresh (or report success for) the previous item.
    restoreGenRef.current += 1;
    forceCheckinGenRef.current += 1;
    revisionWriteLockRef.current = false;
    overridesReloadRequiredRef.current = false;
    // Invalidate any in-flight override read and slot mutation
    // (#9369 round 5): late completions for the previous item drop instead
    // of landing on the new one. (Preview fetches are already cancelled
    // by the effect cleanup on item change.)
    pageOverridesGenRef.current += 1;
    pageOverridesPendingRef.current = false;
    // Canvas reads and widget-asset scope changes for the previous item
    // are invalidated/cleared with the same reset (#9369 Codex P2), so a
    // late completion cannot land slots, Layout state, or a busy lock on
    // the new item.
    canvasGenRef.current += 1;
    assetActionBusyRef.current = false;
    setAssetActionBusyKey(null);
    slotMutationLockRef.current = false;
    setSlotMutationBusy(false);
    setRestoreOpen(false);
    setRestoreBusy(false);
    setRestoreRevisions([]);
    setRestoreSelected("");
    setRestoreRestorable(false);
    setRestoreErrorKey(null);
    setRestoreErrorDetail("");
    setRestoreLoadErrorKey(null);
    setRestoreDone(false);
    setRevisionRefreshError(null);
    setRevisionRefreshBusy(false);
    setForceCheckinBusy(false);
    setForceCheckinDone(false);
    setForceCheckinErrorKey(null);
    setForceCheckinErrorDetail("");
    // Item lifecycle state resets per item (#9368): a rename/move/copy or
    // recycle in flight for the previous item never leaks its notices or
    // dialog into the next one.
    lifecycleGenRef.current += 1;
    // A pending asset-scope reload from the previous item never crosses
    // items (#9423): bump the page-override epoch and release the busy key.
    pageOverridesGenRef.current += 1;
    setAssetActionBusyKey(null);
    renameSyncedForRef.current = null;
    setItemPath("");
    setRenameName("");
    setRenameBusy(false);
    setRenameDone(false);
    setRenameErrorKey(null);
    setRenameErrorDetail("");
    setMoveOpen(false);
    setMoveSourceParent("");
    setMoveBusy(false);
    setMoveDone(false);
    setMoveErrorKey(null);
    setMoveErrorDetail("");
    setCopyBusy(false);
    setCopyErrorKey(null);
    setCopyErrorDetail("");
    setCopyFolderOpen(false);
    setCopyFolderDefault("");
    setCopyFolderDone("");
    setCopyFolderServerError(null);
    setRecycleBusy(false);
    setRecycleErrorKey(null);
    setRecycleErrorDetail("");
    setRecycledContentId(null);
    if (contentId == null) {
      setFieldPayload(null);
      setSchemaFields([]);
      setKeywordCatalog([]);
      setSchemaReady(false);
      clearMetadataDraft();
      return;
    }
    let cancelled = false;
    setSchemaReady(false);
    previewPaintedRef.current = false;
    lastVisibleValuesRef.current = new Map();
    // Field baselines are keyed by content id (#9368 Codex P2): drop the
    // previous item's snapshot so a copy landing rebuilds a clean baseline
    // for the new item instead of flagging every bar field as edited.
    fieldBaselineRef.current = new Map();
    clearMetadataDraft();
    setPublishNotice(null);
    setPublishServerError(null);
    setCompareOpen(false);
    void (async () => {
      try {
        const info = (await checkout(String(contentId))) as
          | EditorCheckoutUserInfo
          | void;
        if (!cancelled && info != null && typeof info === "object") {
          setLockInfo(info);
          setCheckoutEstablished(true);
        }
      } catch {
        // Preview still works when checkout is unavailable.
      }
      try {
        const fields = await loadFields(String(contentId));
        if (cancelled) {
          return;
        }
        // Fail closed when the owner schema cannot be loaded (#9453): a
        // payload-only overlay silently drops schema-only metadata
        // (readOnly, required, kind/dataType/numericFloat). Mirror the
        // loadFields failure path instead of opening degraded fields.
        const contentType = (fields.contentType ?? "").trim();
        const detail = contentType ? await loadType(contentType) : null;
        if (cancelled) {
          return;
        }
        if (detail == null || !Array.isArray(detail.fields)) {
          setFieldPayload(null);
          setSchemaFields([]);
        } else {
          setFieldPayload(fields);
          setSchemaFields(detail.fields);
        }
      } catch {
        if (!cancelled) {
          setFieldPayload(null);
          setSchemaFields([]);
        }
      } finally {
        if (!cancelled) {
          setSchemaReady(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [contentId, checkout, loadFields, loadType]);

  /**
   * Invalidate in-flight lifecycle continuations when the host unmounts
   * (#9368 Codex P2): a late copy landing or recycle navigation must never
   * override navigation the author already made away from the visual editor.
   */
  useEffect(() => {
    return () => {
      lifecycleGenRef.current += 1;
    };
  }, []);

  useEffect(() => {
    const hasKeyword = schemaFields.some(
      (field) => classifyEditorControl(field, field.name ?? "") === "keyword",
    );
    if (!hasKeyword) {
      setKeywordCatalog((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    let cancelled = false;
    void loadKeywords()
      .then((rows) => {
        if (!cancelled) {
          setKeywordCatalog(rows);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setKeywordCatalog([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [schemaFields, loadKeywords]);

  /** Latest overlay fields for the preview-document toolbar listeners. */
  const overlayFieldsRef = useRef(overlayFields);
  overlayFieldsRef.current = overlayFields;
  fieldPayloadRef.current = fieldPayload;
  const choiceCatalogsRef = useRef(choiceCatalogs);
  choiceCatalogsRef.current = choiceCatalogs;

  /** Choice catalogs loaded for every choice field in the pending draft. */
  const choiceCatalogsReadyForPendingDraft = (): boolean =>
    choiceCatalogsReadyForDraft(
      pendingRestoreDraftRef.current,
      contentId,
      overlayFieldsRef.current,
      choiceCatalogsRef.current,
    );

  /**
   * A pending restore may be consumed only once the preview has painted
   * (so restored values transfer onto inline preview nodes instead of
   * being overwritten by the first paint) and choice catalogs are ready
   * (so the catalog remount cannot reset a restored selection).
   */
  const canConsumePendingDraft = (): boolean =>
    previewPaintedRef.current && choiceCatalogsReadyForPendingDraft();

  /**
   * Apply the armed restore draft to painted controls and refresh the
   * failed-key set (draft entries whose value could not be applied,
   * e.g. a choice whose catalog failed to load). Consumes the draft
   * only when every entry applied and {@link canConsumePendingDraft}.
   * Returns true when an attempt was made (callers then re-sync dirty
   * state and storage).
   */
  const attemptPendingRestore = (): boolean => {
    const pending = pendingRestoreDraftRef.current;
    if (pending == null) {
      return false;
    }
    // First attempt applies the whole draft; retries apply only the
    // entries that have not landed yet, so a value the author edited
    // after restoring is never overwritten by stale draft data.
    const toApply = draftEntriesToApply(
      pending,
      restoreAttemptedRef.current,
      failedRestoreKeysRef.current,
    );
    restoreAttemptedRef.current = true;
    const applied = applyOverlayDraftDetailed(
      [getPreviewDocument(frameRef.current), fieldBarNode()],
      toApply,
    );
    // Metadata panel inputs are controlled React fields, not overlay DOM
    // nodes: patch their draft from the same restore map so a restored
    // metadata edit lands in the panel and counts as applied (T016).
    const metadataPatch = metadataDraftFromApplyPatch(
      contentId,
      metadataRowsRef.current,
      toApply,
    );
    if (Object.keys(metadataPatch).length > 0) {
      metadataDraftRef.current = {
        ...metadataDraftRef.current,
        ...metadataPatch,
      };
      setMetadataDraft(metadataDraftRef.current);
    }
    const failed = collectRestoreFailures({
      contentId,
      toApply,
      appliedKeys: applied.appliedKeys,
      metadataPatch,
      overlayFields: overlayFieldsRef.current,
      choiceCatalogs: choiceCatalogsRef.current,
      previewPainted: previewPaintedRef.current,
    });
    failedRestoreKeysRef.current = failed;
    const appliedAny =
      applied.appliedNames.length > 0 ||
      Object.keys(metadataPatch).length > 0;
    if (appliedAny && failed.size === 0 && canConsumePendingDraft()) {
      pendingRestoreDraftRef.current = null;
      failedRestoreKeysRef.current = new Set();
      restoreAttemptedRef.current = false;
    }
    return true;
  };

  /**
   * Unified-session draft sync (spec 998 T011): recompute dirty names from
   * the painted overlay and mirror the visible edits to the autosave draft
   * store. A clean form clears the stored draft. Returns the dirty names so
   * click-time guards (check-in) read fresh DOM state, not render state.
   */
  const syncSessionDraft = useCallback((fromUserEdit = false): string[] => {
    if (contentId == null) {
      return [];
    }
    const ownerId = String(contentId);
    const visible = collectVisibleFieldEdits(
      getPreviewDocument(frameRef.current),
      fieldBarNode(),
      ownerId,
      overlayFieldsRef.current,
    );
    // Page metadata panel edits are part of the same unified session
    // (spec 998 T016): dirty names, autosave draft, unload/check-in guard.
    const metadataEdits = metadataFieldEdits(
      contentId,
      metadataRowsRef.current,
      metadataDraftRef.current,
    );
    const visibleWithMetadata = [...visible, ...metadataEdits];
    // Value-only edits keep the dirty-name set identical (and its array
    // identity preserved below), so signal the open drawer through the
    // values revision instead (#9474): refresh rows when any visible
    // value changed, not only when the set of dirty names changes.
    const valuesSignature = JSON.stringify(
      visibleWithMetadata.map((row) => [overlayEditKey(row), row.value]),
    );
    if (sessionValuesSignatureRef.current !== valuesSignature) {
      sessionValuesSignatureRef.current = valuesSignature;
      if (reviewOpenRef.current) {
        setSessionValuesRevision((revision) => revision + 1);
      }
    }
    const dirty = sessionDirtyFieldNames(
      fieldBaselineRef.current,
      visible,
      metadataEdits,
    );
    setDirtyFieldNames((prev) =>
      sameDirtyFieldNames(prev, dirty) ? prev : dirty,
    );
    if (
      overlayFieldsRef.current.length > 0 ||
      metadataRowsRef.current.length > 0
    ) {
      const pendingDraft = pendingRestoreDraftRef.current;
      const visibleByKey = new Map(
        visibleWithMetadata.map((row) => [overlayEditKey(row), row.value]),
      );
      if (
        fromUserEdit &&
        pendingDraft != null &&
        failedRestoreKeysRef.current.size > 0
      ) {
        supersedeEditedFailedDraftEntries({
          pendingDraft,
          failedKeys: failedRestoreKeysRef.current,
          lastVisibleValues: lastVisibleValuesRef.current,
          visibleByKey,
        });
      }
      lastVisibleValuesRef.current = visibleByKey;
      if (dirty.length === 0 && failedRestoreKeysRef.current.size === 0) {
        clearAutosavedEditorDraft(autosaveStore, ownerId);
      } else {
        writeAutosavedEditorDraft(
          autosaveStore,
          ownerId,
          sessionAutosaveRecord(
            visibleWithMetadata,
            pendingDraft,
            failedRestoreKeysRef.current,
          ),
          fieldPayloadRef.current?.revision ?? null,
        );
      }
    }
    return dirty;
  }, [contentId, getPreviewDocument, autosaveStore]);
  const syncSessionDraftRef = useRef(syncSessionDraft);
  syncSessionDraftRef.current = syncSessionDraft;

  /** Close the rich-text picker and restore focus + selection (#9571). */
  const closeRichBrowseRestore = useCallback((): void => {
    const pending = richBrowseRef.current;
    richBrowseGenRef.current += 1;
    setRichBrowse(null);
    if (pending != null) {
      restoreRichSelection(pending.element, pending.selection);
    }
  }, []);

  /**
   * Resolve a picked page/asset through the inline render-link preview
   * (same contract as the TipTap adv dialogs) and insert the managed
   * link/image at the snapshot selection. Unresolvable or unsafe picks
   * are refused with a notice and the selection restored (#9571).
   */
  const confirmRichBrowse = useCallback(
    async (selection: SelectionResult): Promise<void> => {
      const pending = richBrowseRef.current;
      setRichBrowse(null);
      if (pending == null) {
        return;
      }
      const failClean = (): void => {
        if (pending.element.isConnected) {
          setSlotNotice(message(ASSEMBLY_MSG.RICH_BROWSE_FAILED));
          restoreRichSelection(pending.element, pending.selection);
        }
      };
      const picked = selection.items[0];
      const contentId = picked ? parseExplorerContentId(picked.id) : null;
      if (!picked || contentId == null) {
        failClean();
        return;
      }
      // The image-kind guard runs after the resolve below, where the
      // resolved src extension can also prove an image (#9571).
      try {
        const preview = await fetchInlineRenderLink(contentId);
        // Stale pick: the author canceled/reverted fields (generation
        // bump), switched to Preview Only, or the region markup changed
        // while resolving — drop the insertion silently instead of
        // resurrecting a canceled edit (#9571, Codex round-2/5 P2).
        if (
          pending.gen !== richBrowseGenRef.current ||
          pending.element.innerHTML !== pending.htmlAtOpen ||
          previewOnlyRef.current
        ) {
          return;
        }
        if (!pending.element.isConnected) {
          return;
        }
        const applied =
          pending.kind === "link"
            ? (() => {
                const ref = resolveManagedLinkRef(preview, picked.path);
                return ref
                  ? applyRichManagedLink(
                      pending.element,
                      ref,
                      pending.selection,
                    )
                  : false;
              })()
            : (() => {
                const ref = resolveManagedImageRef(preview, picked.path);
                // Validate image content (kind token or image-extension
                // src) before touching the region (#9571, Codex P2s).
                return ref && isRichImageInsertable(picked, ref.src)
                  ? insertRichImage(pending.element, ref, pending.selection)
                  : false;
              })();
        if (!applied) {
          failClean();
          return;
        }
        syncSessionDraftRef.current(true);
        restoreRichSelection(pending.element, null);
      } catch {
        failClean();
      }
    },
    [],
  );

  /**
   * Rebuild review-drawer entries from the painted overlay plus the
   * metadata draft (#9404). Reads the DOM synchronously so callers can
   * repaint a revert and immediately re-derive the rows that remain.
   */
  const refreshReviewEntries = useCallback((): AssemblyReviewEntry[] => {
    if (contentId == null) {
      setReviewEntries([]);
      return [];
    }
    const visible = collectVisibleFieldEdits(
      getPreviewDocument(frameRef.current),
      fieldBarNode(),
      String(contentId),
      overlayFieldsRef.current,
    );
    const metadataEdits = metadataFieldEdits(
      contentId,
      metadataRowsRef.current,
      metadataDraftRef.current,
    );
    const entries = buildAssemblyReviewEntries({
      baseline: fieldBaselineRef.current,
      visibleEdits: visible,
      metadataEdits,
      overlayFields: overlayFieldsRef.current,
      metadataRows: metadataRowsRef.current,
      ownerId: String(contentId),
    });
    setReviewEntries(entries);
    return entries;
  }, [contentId, getPreviewDocument]);

  /**
   * Keep an open drawer current while the author edits behind it
   * (field-bar edits or metadata panel changes re-sync dirty state).
   * {@code sessionValuesRevision} covers value-only edits to an
   * already-dirty field, where the dirty-name set (and its array
   * identity) is unchanged so {@code dirtyFieldNames} alone would
   * leave the drawer rows stale (#9474).
   */
  useEffect(() => {
    if (reviewOpen) {
      refreshReviewEntries();
    }
  }, [
    reviewOpen,
    dirtyFieldNames,
    metadataDraft,
    sessionValuesRevision,
    refreshReviewEntries,
  ]);

  /**
   * Post-revert focus move for the review drawer (#9404): after a
   * per-field revert re-renders, focus the next revert button (or Close
   * review). The target clears itself so unrelated re-renders never
   * steal focus.
   */
  useEffect(() => {
    if (!reviewOpen || reviewFocusTarget == null) {
      return;
    }
    const el =
      "close" in reviewFocusTarget
        ? reviewCloseRef.current
        : reviewRevertRefs.current[reviewFocusTarget.key];
    if (el && document.contains(el)) {
      el.focus();
    }
    setReviewFocusTarget(null);
  }, [reviewOpen, reviewFocusTarget, reviewEntries]);

  /**
   * Fallback focus after the review drawer closes (#9404, EditorHost
   * #7550 pattern): a full revert unmounts the Review-changes opener
   * while the drawer is still open, so the shared escape restore has
   * nothing attached. When the close leaves focus on the body, move it
   * to the always-rendered Save fields control instead.
   */
  const reviewWasOpenRef = useRef(false);
  useEffect(() => {
    const wasOpen = reviewWasOpenRef.current;
    reviewWasOpenRef.current = reviewOpen;
    if (!wasOpen || reviewOpen) {
      return;
    }
    if (
      document.activeElement != null &&
      document.activeElement !== document.body
    ) {
      return;
    }
    const save = document.querySelector<HTMLButtonElement>(
      '[data-testid="assembly-field-save"]',
    );
    if (save && document.contains(save) && !save.disabled) {
      save.focus();
    }
  }, [reviewOpen]);

  const sessionCheckedOutToSelf = isCheckedOutToSelf(
    lockInfo?.checkOutUser,
    lockInfo?.currentUser,
    fieldPayload?.checkoutUser,
    checkoutEstablished,
  );
  /**
   * Page checkout owner when another user holds the page lock (#9197): the
   * widget-asset upload action respects the page lock state as well as the
   * asset item's own checkout owner.
   */
  const pageLockOwner = widgetAssetLockedByOther(
    fieldPayload?.checkoutUser,
    lockInfo?.currentUser,
  )
    ? (fieldPayload?.checkoutUser ?? "").trim()
    : "";

  /** Unsaved Layout/Style override state (T014–T015), guarding unload + check-in. */
  const layoutOverridesDirty =
    pageOverrideContext != null &&
    pageRegionsDirty(pageRegionsBaseline, pageRegions);
  const styleOverridesDirty =
    pageOverrideContext != null &&
    pageStyleDirty(pageCssOverrideBaseline, pageCssOverride);
  /**
   * Stable style-preview region sketch (regions + widgets, #9406) so the
   * Style panel selection staleness effect only reruns when the working
   * page regions actually change.
   */
  const stylePreviewRegions = useMemo(
    () => pageRegionsForStylePreview(pageRegions),
    [pageRegions],
  );
  /** Unified dirty session mirror for async lifecycle leave guards (#9368). */
  const sessionDirtyRef = useRef(false);
  sessionDirtyRef.current =
    dirtyFieldNames.length > 0 || layoutOverridesDirty || styleOverridesDirty;
  /**
   * Initialize the rename listing input from the loaded item name (#9368):
   * one sync per content id so typing is never overwritten by unrelated
   * field refreshes, and the previous item's name never shows for a copy.
   */
  useEffect(() => {
    if (contentId == null || fieldPayload == null) {
      return;
    }
    const id = String(contentId);
    if (String(fieldPayload.contentId) !== id) {
      return;
    }
    if (renameSyncedForRef.current === id) {
      return;
    }
    renameSyncedForRef.current = id;
    setRenameName(assemblyListingName(fieldPayload));
  }, [contentId, fieldPayload]);

  /** Page metadata/SEO panel model (T016), built only for page items. */
  const isPageMetadata =
    fieldPayload != null && isExplorerPageType(fieldPayload.contentType);
  /**
   * Non-page Rhythmyx items (snippet, asset, generic content type) keep the
   * slot Layout mode but never page-only Style mode or page-region overrides
   * (spec 998 FR-011 / T021, #8970). Content type is unknown while loading:
   * the full tab set stays until the payload lands.
   */
  const isPageItem = isPageMetadata;
  const availableModes = availableAssemblyEditorModes(fieldPayload?.contentType);
  const itemClass = classifyContentItem({ contentType: fieldPayload?.contentType });
  const itemHost = resolveContentItemHost(
    { contentType: fieldPayload?.contentType },
    "assembly",
  );
  useEffect(() => {
    if (fieldPayload == null) {
      return;
    }
    const normalized = normalizeAssemblyEditorModeForItem(
      editorMode,
      fieldPayload.contentType,
    );
    if (normalized !== editorMode) {
      setEditorMode(normalized);
    }
  }, [fieldPayload, editorMode]);
  const pageMetadataPanel = useMemo(
    () =>
      isPageMetadata ? buildPageMetadataPanel(fieldPayload, schemaFields) : null,
    [isPageMetadata, fieldPayload, schemaFields],
  );
  metadataRowsRef.current = pageMetadataPanel?.rows ?? [];
  metadataDraftRef.current = metadataDraft;
  const showMetadataPanel =
    pageMetadataPanel != null && pageMetadataPanel.rows.length > 0;

  /** Publish Now eligibility mirrors the Content Editor host (T016). */
  const publishKind: EditorPublishKind = resolveEditorPublishKind(
    fieldPayload?.contentType,
    { id: contentId != null ? String(contentId) : "" },
  );
  const showPublishNow =
    contentId != null &&
    fieldPayload != null &&
    canPublishFromEditor("edit", publishKind);
  /**
   * Stage / Remove from staging / Take down / Publishing history gates
   * (#9367, mirrors EditorHost #4915/#4916/#4862/#4863): edit-session
   * actions only (Preview only maps to the host's read-only view mode), and
   * Publishing history stays readable in both modes for an already-open
   * page or asset.
   */
  const publishActionMode: "edit" | "view" = previewOnly ? "view" : "edit";
  const showStage =
    contentId != null &&
    fieldPayload != null &&
    canStageFromEditor(publishActionMode, publishKind);
  const showRemoveFromStaging =
    contentId != null &&
    fieldPayload != null &&
    canRemoveFromStagingFromEditor(publishActionMode, publishKind);
  const showTakedown =
    contentId != null &&
    fieldPayload != null &&
    canTakedownFromEditor(publishActionMode, publishKind);
  const showPublishingHistory =
    contentId != null &&
    fieldPayload != null &&
    canViewPublishHistoryFromEditor(publishActionMode, publishKind);
  /**
   * Scheduled transitions eligibility mirrors the Content Editor host
   * (#9196): the panel is viewable for any open item, while Set/Clear share
   * the same publish-kind permission gate as Publish Now / EditorHost's
   * schedule handlers.
   */
  const showScheduledTransitions =
    contentId != null && canViewScheduledTransitionsFromEditor("edit");
  const canSetScheduledTransitions = showPublishNow;
  /**
   * Companion panel visibility (#9277) mirrors EditorHost gates mapped to
   * the assembly edit session: delegation is edit-only (hidden in
   * Preview only), workflow history is viewable in edit and view, site
   * impact is page-only, and related content lists in every mode while
   * its mutations follow Preview only (read-only there). Translations
   * (#9403) mirror EditorHost: available in every mode once the payload
   * loads; opening a variant keeps the current assembly mode.
   */
  const showDelegation = contentId != null && !previewOnly;
  const showWorkflowHistory =
    contentId != null && canViewWorkflowHistoryFromEditor("edit");
  const showSiteImpact = contentId != null && isPageMetadata;
  const showRelatedContent = contentId != null && fieldPayload != null;
  const showTranslations = contentId != null && fieldPayload != null;
  /**
   * Item lifecycle controls (#9368) mirror EditorHost: edit session only
   * (hidden while Preview only maps to the read-only view mode), after the
   * item payload loads. Busy flags serialize the controls; server-side
   * permission and checkout outcomes map onto the named error notices.
   */
  const showItemLifecycle =
    contentId != null && fieldPayload != null && !previewOnly;
  const lifecycleBusy = renameBusy || moveBusy || copyBusy || recycleBusy;
  // Publish actions (#9367, merged after this lifecycle mount) share the
  // same serialization: lifecycle controls lock while a publish action is
  // pending, and the publish handlers below refuse to start while a
  // lifecycle write is in flight, so the two action groups cannot race
  // writes on the same item (e.g. recycle during Stage, or takedown
  // during Rename).
  const lifecycleBlocked =
    loading ||
    fieldPayload == null ||
    savingFields ||
    savingPageOverrides ||
    postScheduleRefreshBusy ||
    scheduleRefreshError != null ||
    lifecycleBusy ||
    publishActionPending ||
    publishBusy ||
    publishOpen ||
    // Codex P2 round 2 (#9661): lifecycle controls lock while a
    // persisted template switch (PUT + refresh) is in flight, the
    // reverse direction of the switch's own write-lock guard.
    pageTemplateSwitchBusy;
  const recycleItemName =
    (fieldPayload?.name ?? "").trim() ||
    (contentId != null ? String(contentId) : "");
  const closedAfterRecycle =
    recycledContentId != null && recycledContentId === contentId;
  /**
   * Revision restore + force check-in gates (#9369, mirror EditorHost):
   * restore is edit-session only ({@code canRestoreFromEditor}); force
   * check-in additionally requires another user's checkout
   * ({@code canForceCheckInFromEditor} against the lock owner + session
   * user from the checkout read). Preview only maps to the read-only
   * view mode and hides both.
   */
  const showRestore =
    contentId != null &&
    fieldPayload != null &&
    canRestoreFromEditor(publishActionMode);
  const checkoutOwner = (
    lockInfo?.checkOutUser ||
    fieldPayload?.checkoutUser ||
    ""
  ).trim();
  const showForceCheckin =
    contentId != null &&
    fieldPayload != null &&
    canForceCheckInFromEditor(
      publishActionMode,
      checkoutOwner,
      (lockInfo?.currentUser ?? "").trim(),
    );

  /** Expand metadata groups holding a refused field error (classic parity). */
  useEffect(() => {
    if (pageMetadataPanel == null) {
      return;
    }
    const ids = pageMetadataGroupsWithErrors(
      pageMetadataPanel.sections,
      fieldErrors,
    );
    if (ids.length === 0) {
      return;
    }
    setMetadataOpenGroups((prev) => {
      if (ids.every((id) => prev[id] === true)) {
        return prev;
      }
      return { ...prev, ...Object.fromEntries(ids.map((id) => [id, true])) };
    });
  }, [pageMetadataPanel, fieldErrors]);

  /** Choice catalogs for single/multi-choice custom widget fields. */
  useEffect(() => {
    const contentType = fieldPayload?.contentType ?? "";
    if (contentId == null || !contentType) {
      return;
    }
    const choiceNames = schemaFields
      .map((field) => {
        const kind = classifyEditorControl(field, field.name ?? "");
        return kind === "singlechoice" || kind === "multichoice"
          ? (field.name ?? "").trim()
          : "";
      })
      .filter((name) => name.length > 0);
    if (choiceNames.length === 0) {
      setChoiceCatalogs((prev) =>
        Object.keys(prev).length === 0 ? prev : {},
      );
      return;
    }
    let cancelled = false;
    void Promise.allSettled(
      choiceNames.map(async (name) => ({
        name,
        options: await loadChoices(contentType, name),
      })),
    ).then((results) => {
      if (cancelled) {
        return;
      }
      const next: Record<string, ChoiceOption[]> = {};
      results.forEach((result, index) => {
        const name = choiceNames[index] ?? "";
        if (!name) {
          return;
        }
        // A rejected load still records an (empty) catalog so the field is
        // "ready" — pending draft restore must not wait forever on it.
        next[name] =
          result.status === "fulfilled" ? result.value.options : [];
      });
      setChoiceCatalogs(next);
    });
    return () => {
      cancelled = true;
    };
  }, [contentId, fieldPayload?.contentType, schemaFields, loadChoices]);

  /** Offer a stored autosave draft once per item after fields paint. */
  useEffect(() => {
    if (contentId == null || !schemaReady || overlayFields.length === 0) {
      return;
    }
    const ownerId = String(contentId);
    if (autosaveOfferCheckedForRef.current === ownerId) {
      return;
    }
    autosaveOfferCheckedForRef.current = ownerId;
    const stored = readAutosavedEditorDraft(autosaveStore, ownerId);
    if (shouldOfferAssemblyAutosaveRestore(stored, ownerId, overlayFields)) {
      setAutosaveNotice(stored);
      setAutosaveDiscarded(false);
    }
  }, [contentId, schemaReady, overlayFields, autosaveStore]);

  /**
   * Reapply an armed restore draft once choice catalogs land: the select
   * remount that reapplies server defaults on catalog arrival would
   * otherwise discard a choice the author restored moments earlier.
   */
  useEffect(() => {
    if (pendingRestoreDraftRef.current == null || contentId == null) {
      return;
    }
    if (attemptPendingRestore()) {
      syncSessionDraft();
    }
  }, [choiceCatalogs, contentId, getPreviewDocument, syncSessionDraft]);

  /** Browser-close guard for unsaved unified-session work (T011 + T014–T015 overrides). */
  useEffect(() => {
    if (
      !shouldGuardAssemblyUnload(
        dirtyFieldNames.length > 0 ||
          layoutOverridesDirty ||
          styleOverridesDirty,
        savingFields || savingPageOverrides,
      )
    ) {
      return;
    }
    const handler = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [
    dirtyFieldNames,
    savingFields,
    layoutOverridesDirty,
    styleOverridesDirty,
    savingPageOverrides,
  ]);

  /**
   * Show the rich-text toolbar (R15 / #8118) when an inline HTML region
   * takes focus or is clicked. Other regions hide it. Focus moving to the
   * host-chrome toolbar must not hide it, so no focusout handler is used —
   * Escape, a completed save, Cancel, or selecting another region closes it.
   * A new preview document (or none) drops the stale target.
   *
   * Listeners attach synchronously with the overlay paint (one marker per
   * preview document) so a click immediately after paint cannot slip
   * through before a separate effect runs. The discarded preview document
   * takes its listeners with it, so no removal is needed.
   */
  const attachRichToolbarListeners = useCallback(
    (doc: Document): void => {
      const root = doc.documentElement;
      if (root == null || root.getAttribute("data-aa-rich-listeners") === "true") {
        return;
      }
      root.setAttribute("data-aa-rich-listeners", "true");
      const showForEvent = (event: Event): void => {
        // Preview Only (#8342): inline HTML nodes keep their field markers, but
        // clicking one must not reopen the rich-text editing toolbar.
        if (previewOnlyRef.current) {
          setRichField(null);
          return;
        }
        const candidate = event.target as unknown as {
          closest?: (selector: string) => Element | null;
        } | null;
        const region =
          candidate != null && typeof candidate.closest === "function"
            ? candidate.closest('[data-assembly-value="html"]')
            : null;
        const name = region?.getAttribute("data-assembly-field")?.trim() ?? "";
        if (region == null || !name) {
          setRichField(null);
          return;
        }
        const field = overlayFieldsRef.current.find((row) => row.name === name);
        setRichField({
          name,
          label: field?.label || name,
          element: region as HTMLElement,
        });
      };
      doc.addEventListener("focusin", showForEvent);
      doc.addEventListener("click", showForEvent);
    },
    [],
  );

  /**
   * Mirror inline preview edits into the unified session (T011): one input
   * listener per preview document, attached with the overlay paint like the
   * rich-toolbar listeners. The ref indirection keeps the once-attached
   * listener calling the latest sync closure.
   */
  const attachAutosaveListeners = useCallback((doc: Document): void => {
    const root = doc.documentElement;
    if (
      root == null ||
      root.getAttribute("data-aa-autosave-listeners") === "true"
    ) {
      return;
    }
    root.setAttribute("data-aa-autosave-listeners", "true");
    doc.addEventListener("input", () => {
      syncSessionDraftRef.current(true);
    });
  }, []);

  const paintFieldOverlay = useCallback(() => {
    const doc = getPreviewDocument(frameRef.current);
    if (doc == null || contentId == null || !schemaReady) {
      setInlineFieldNames([]);
      // Without a preview document the field bar is the only painted
      // surface; snapshot its baseline once so dirty state is measurable.
      if (
        shouldSnapshotFieldBarBaseline({
          documentLoaded: doc != null,
          contentId,
          schemaReady,
          baselineSize: fieldBaselineRef.current.size,
        })
      ) {
        fieldBaselineRef.current = snapshotFieldBaseline(
          String(contentId),
          [fieldBarNode()],
        );
      }
      return;
    }
    const ownerId = String(contentId);
    const painted = repaintFieldOverlay(doc, overlayFields, ownerId);
    setInlineFieldNames([...new Set(painted.hits.map((h) => h.name))]);
    attachRichToolbarListeners(doc);
    attachAutosaveListeners(doc);
    // A repaint must not resurrect edit chrome while Preview Only is on (#8342).
    if (previewOnlyRef.current) {
      setPreviewOnly(doc, true);
    }
    // A second paint (iframe load after the author cleared a datetime) must
    // not adopt the in-progress values as the saved baseline. Repaints merge
    // the fresh preview-document snapshot into the existing baseline: doc
    // names take the new saved values, while field-bar-only names keep
    // their first-paint baseline so an iframe reload cannot silently adopt
    // unsaved bar edits as the baseline (which would drop them from the
    // next save and hide them from dirty tracking).
    if (!painted.preserved) {
      fieldBaselineRef.current =
        fieldBaselineRef.current.size === 0
          ? snapshotFieldBaseline(ownerId, [doc, fieldBarNode()])
          : mergeRepaintFieldBaseline(
              fieldBaselineRef.current,
              snapshotFieldBaseline(ownerId, [doc]),
            );
    }
    // A chosen autosave restore lands after the baseline snapshot so the
    // restored values read as dirty, never as the saved baseline. The
    // draft is consumed here only once choice catalogs are ready;
    // otherwise it stays armed for the catalog-ready effect.
    if (
      pendingRestoreDraftRef.current != null &&
      attemptPendingRestore()
    ) {
      syncSessionDraftRef.current();
    }
  }, [contentId, overlayFields, getPreviewDocument, schemaReady, attachRichToolbarListeners, attachAutosaveListeners]);

  useEffect(() => {
    paintFieldOverlay();
  }, [paintFieldOverlay, previewHref]);

  // Inject the origin-checked preview canvas sender bridge (#9322) once the
  // preview document has loaded and whenever the slot catalog changes, so
  // classic psAaLabel-only slot markers resolve against loaded slot labels.
  useEffect(() => {
    if (
      previewFrameLoadTick === 0 ||
      canvasOrigin == null ||
      previewHref == null
    ) {
      return;
    }
    const doc = getPreviewDocument(frameRef.current);
    if (doc == null) return;
    injectCanvasSenderBridge(
      doc,
      canvasOrigin,
      (canvas?.slots ?? []).map((slot) => ({
        slotId: slot.slotId,
        name: slot.name,
        label: slot.label,
        items: slot.items.map((item) => ({
          relationshipId: item.relationshipId,
          dependentId: item.dependentId,
        })),
      })),
    );
  }, [
    canvas,
    canvasOrigin,
    getPreviewDocument,
    previewFrameLoadTick,
    previewHref,
  ]);

  useEffect(() => {
    markAssemblyFieldErrors(getPreviewDocument(frameRef.current), fieldErrors);
    markAssemblyFieldErrors(fieldBarNode(), fieldErrors);
  }, [fieldErrors, getPreviewDocument, previewHref, inlineFieldNames]);

  /**
   * A new preview document drops the toolbar target (the outgoing iframe
   * document lingers until its onLoad fires).
   *
   * <p>Layout effect (#8420): the clear must land in the same commit
   * that renders the new preview frame. As a passive effect it could
   * flush after an early click on a freshly painted inline region —
   * the frame/marker were already observable while the clear was still
   * queued — wiping the toolbar that click had just opened (observed
   * as a full-suite Vitest flake in AssemblyHost.richToolbar under
   * host load; passes in isolation where passive effects flush
   * promptly).</p>
   */
  useLayoutEffect(() => {
    setRichField(null);
    // A new preview document has not painted yet; an armed restore draft
    // must survive until its load paint transfers the values.
    previewPaintedRef.current = false;
  }, [previewHref]);

  /**
   * Host canvas reload (#9277): host-originated refreshes bump
   * {@code slotCanvasVersion} so an open related panel remounts and
   * reloads instead of showing stale rows. Related-originated writes
   * pass {@code syncRelatedPanel=false} — the panel reloads itself
   * after its own mutations, and remounting it mid-operation would
   * destroy in-flight dialogs (e.g. the bulk-attach report).
   */
  const applyCanvasRefresh = useCallback(
    async (
      syncRelatedPanel: boolean,
      guard?: () => boolean,
      templateOverride?: number | null,
    ): Promise<boolean> => {
      // Shared generation (#9369 Codex P2): claiming the next generation
      // invalidates every earlier still-pending canvas read, so only the
      // newest read may commit. The revision refresh also bumps the
      // generation when it takes ownership (before any await), so a
      // pre-restore read landing mid-refresh drops instead of
      // overwriting restored slots.
      const gen = ++canvasGenRef.current;
      if (contentId == null) {
        setCanvas(null);
        return false;
      }
      // Callers that know the live template selection (the
      // post-revision-write refresh) pass it explicitly; the closure
      // template is stale by the time a multi-leg refresh finishes
      // (#9369 Codex P2: template switch during the promote confirm).
      const effectiveTemplateId =
        templateOverride !== undefined ? templateOverride : templateId;
      const isStale = (): boolean =>
        gen !== canvasGenRef.current || (guard != null && !guard());
      try {
        const next = await loadCanvas(contentId, effectiveTemplateId);
        // Codex P2 (#9369): check currency/generation BEFORE committing,
        // so a superseded or navigated-away read cannot land the
        // previous item's/template's slots (or bump the related-panel
        // version) over the current canvas.
        if (isStale()) {
          return false;
        }
        setCanvas(next);
      } catch {
        if (isStale()) {
          return false;
        }
        // Report the failure instead of swallowing it as an empty-canvas
        // success (#9369 Codex P2): the empty install stays for the
        // unguarded paths, but a guarded revision refresh reads the
        // false result and arms its refresh-retry state.
        setCanvas({ ownerId: contentId, templateId: effectiveTemplateId, slots: [] });
        if (syncRelatedPanel) {
          setSlotCanvasVersion((version) => version + 1);
        }
        return false;
      }
      if (syncRelatedPanel) {
        setSlotCanvasVersion((version) => version + 1);
      }
      return true;
    },
    [contentId, templateId, loadCanvas],
  );

  const refreshCanvas = useCallback(
    () => applyCanvasRefresh(true),
    [applyCanvasRefresh],
  );

  useEffect(() => {
    void refreshCanvas();
  }, [refreshCanvas]);

  /**
   * Stable related-canvas adapter (#9277 Codex P2): the related panel
   * lists {@code loadCanvas} in its loading-effect deps, so an inline
   * adapter would refetch both relationship reads on every host render
   * (e.g. each keystroke in a field) and flash-clear its insert form.
   */
  const relatedCanvasLoader = useCallback(
    (ownerId: number) => loadCanvas(ownerId, templateId),
    [loadCanvas, templateId],
  );

  /**
   * Preview-only write guard for related mutations (#9277 Codex P2):
   * the shared panel renders its mutation dialogs independent of
   * {@code readOnly}, so the host must refuse the write itself (the
   * panel surfaces the generic failure and sends nothing) even if a
   * dialog was opened before switching to Preview only.
   */
  function assertRelatedWritable(): void {
    if (previewOnlyRef.current) {
      throw new Error("Related content is read-only in Preview only.");
    }
    assertSlotMutationWritable();
  }

  /**
   * True while a revision restore/promote (or its failed-refresh retry
   * state) owns this item (#9369 Codex P2 round 5). Ref-based so a dialog
   * opened before the revision write started still refuses at write time,
   * mirroring the preview-only guard above.
   */
  function revisionWriteOwnsItem(): boolean {
    return (
      revisionWriteLockRef.current ||
      publishActionLockRef.current ||
      revisionRefreshErrorRef.current != null
    );
  }

  /** Refuse a slot/related write while a revision write owns the item. */
  function assertSlotMutationWritable(): void {
    if (slotMutationLockRef.current) {
      throw new Error("A slot change is already in progress.");
    }
    if (revisionWriteOwnsItem()) {
      throw new Error(
        "Slot changes are unavailable while a revision change is in progress.",
      );
    }
  }

  /**
   * Run one slot/related mutation under the slot lock (#9369 round 5):
   * revision writes refuse to start underneath it
   * ({@code revisionWriteBlocked}) and a second slot write refuses while
   * it is held. The finally releases only for the item that acquired it,
   * so a stale completion after navigation cannot clear a newer lock.
   */
  async function runSerializedSlotMutation<T>(
    write: () => Promise<T>,
  ): Promise<T> {
    assertSlotMutationWritable();
    const ownerId = activeContentIdRef.current;
    slotMutationLockRef.current = true;
    setSlotMutationBusy(true);
    try {
      return await write();
    } finally {
      if (activeContentIdRef.current === ownerId) {
        slotMutationLockRef.current = false;
        setSlotMutationBusy(false);
      }
    }
  }

  /**
   * Load the full {@code Page} document for Layout/Style overrides
   * (T014–T015). Failure (or a non-page item) leaves the context null:
   * the panels render their unavailable state and the slot bar — which
   * needs no page document — keeps working.
   */
  useEffect(() => {
    if (contentId == null || !isPageItem) {
      pageOverridesGenRef.current += 1;
      pageOverridesPendingRef.current = false;
      pageOverridesSettledRef.current = true;
      setPageOverridesSettled(true);
      pageOverrideContextRef.current = null;
      setPageOverrideContext(null);
      setPageRegions([]);
      setPageRegionsBaseline([]);
      setPageCssOverride("");
      setPageCssOverrideBaseline("");
      resetLayoutOverrideHistory([]);
      resetStyleOverrideHistory("");
      setLayoutOverrideNotice(null);
      setStyleOverrideNotice(null);
      return;
    }
    // Generation guard (#9369 Codex P2 round 5): a revision refresh bumps
    // the generation to invalidate this pre-restore read, so its late
    // response drops instead of installing pre-restore Layout/Style.
    const gen = ++pageOverridesGenRef.current;
    pageOverridesPendingRef.current = true;
    pageOverridesSettledRef.current = false;
    setPageOverridesSettled(false);
    let cancelled = false;
    const ownerId = String(contentId);
    setPageOverrideContext(null);
    pageOverrideContextRef.current = null;
    setPageRegions([]);
    setPageRegionsBaseline([]);
    setPageCssOverride("");
    setPageCssOverrideBaseline("");
    resetLayoutOverrideHistory([]);
    resetStyleOverrideHistory("");
    setLayoutOverrideNotice(null);
    setStyleOverrideNotice(null);
    void (async () => {
      try {
        const context = await loadPageOverrides(contentId);
        if (
          cancelled ||
          gen !== pageOverridesGenRef.current ||
          activeContentIdRef.current !== ownerId
        ) {
          return;
        }
        pageOverridesPendingRef.current = false;
        pageOverridesSettledRef.current = true;
        setPageOverridesSettled(true);
        pageOverrideContextRef.current = context;
        setPageOverrideContext(context);
        const regions = context?.page.body ?? [];
        setPageRegions(regions);
        setPageRegionsBaseline(regions);
        resetLayoutOverrideHistory(regions);
        const css = extractPageCssOverride(context?.page.head);
        setPageCssOverride(css);
        setPageCssOverrideBaseline(css);
        resetStyleOverrideHistory(css);
      } catch {
        if (
          !cancelled &&
          gen === pageOverridesGenRef.current &&
          activeContentIdRef.current === ownerId
        ) {
          pageOverridesPendingRef.current = false;
          pageOverridesSettledRef.current = true;
          setPageOverridesSettled(true);
          pageOverrideContextRef.current = null;
          setPageOverrideContext(null);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [contentId, isPageItem, loadPageOverrides]);

  /** Widget catalog for Layout add pickers; loaded only when a page context exists. */
  useEffect(() => {
    if (contentId == null || pageOverrideContext == null) {
      return;
    }
    let cancelled = false;
    void loadLayoutWidgets()
      .then((options) => {
        if (!cancelled) {
          setLayoutWidgetOptions(options ?? []);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLayoutWidgetOptions([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [contentId, pageOverrideContext, loadLayoutWidgets]);

  /**
   * Preloads binary-field support for each distinct widget-asset content
   * type in Layout mode (#9197). A type that fails to load stays uncached and
   * offers no upload action (fail closed); legacy wires without a type
   * resolve lazily when the author opens the upload panel.
   */
  useEffect(() => {
    if (
      editorMode !== "layout" ||
      contentId == null ||
      pageOverrideContext == null
    ) {
      return;
    }
    const types = new Set<string>();
    for (const region of pageRegions) {
      for (const widget of region.widgets) {
        const type = widgetAssetTypeOf(widget);
        if (type) {
          types.add(type);
        }
      }
    }
    for (const type of types) {
      if (
        Object.prototype.hasOwnProperty.call(
          assetBinaryTypeCacheRef.current,
          type,
        ) ||
        assetBinaryTypePendingRef.current.has(type)
      ) {
        continue;
      }
      assetBinaryTypePendingRef.current.add(type);
      void loadType(type)
        .then((detail) => {
          const fields = widgetAssetBinaryFields(detail.fields ?? []);
          assetBinaryTypeCacheRef.current = {
            ...assetBinaryTypeCacheRef.current,
            [type]: fields,
          };
          setAssetBinaryFieldsByType((prev) => ({ ...prev, [type]: fields }));
        })
        .catch(() => {
          // Leave uncached; a later layout change may retry.
        })
        .finally(() => {
          assetBinaryTypePendingRef.current.delete(type);
        });
    }
  }, [editorMode, contentId, pageOverrideContext, pageRegions, loadType]);

  useEffect(() => {
    setWorkflowState(null);
    setWorkflowNotice(null);
    setWorkflowNoticeRole("status");
    setWorkflowComment("");
    setWorkflowLoading(false);
    if (contentId == null) {
      return;
    }
    let cancelled = false;
    setWorkflowLoading(true);
    void (async () => {
      try {
        const state = await loadTransitions(String(contentId));
        if (!cancelled) {
          setWorkflowState(state);
        }
      } catch {
        if (!cancelled) {
          setWorkflowState(null);
          setWorkflowNoticeRole("alert");
          setWorkflowNotice(message(ASSEMBLY_MSG.WORKFLOW_LOAD_FAILED));
        }
      } finally {
        if (!cancelled) {
          setWorkflowLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [contentId, loadTransitions]);

  const refreshPageState = useCallback(async (): Promise<boolean> => {
    if (contentId == null) {
      return false;
    }
    const id = String(contentId);
    const [stateResult, fieldsResult] = await Promise.allSettled([
      loadTransitions(id),
      loadFields(id),
    ]);
    let refreshed = true;
    if (stateResult.status === "fulfilled") {
      setWorkflowState(stateResult.value);
    } else {
      refreshed = false;
      setWorkflowNoticeRole("alert");
      setWorkflowNotice(message(ASSEMBLY_MSG.WORKFLOW_LOAD_FAILED));
    }
    if (fieldsResult.status === "fulfilled") {
      setFieldPayload(fieldsResult.value);
    } else {
      refreshed = false;
      setWorkflowNoticeRole("alert");
      setWorkflowNotice(message(ASSEMBLY_MSG.PAGE_STATE_REFRESH_FAILED));
    }
    return refreshed;
  }, [contentId, loadTransitions, loadFields]);

  /**
   * Post-schedule state refresh (#9196): {@code setitemdates} auto-approves
   * the item, which can check it in and advance its workflow state and
   * revision ({@code PSItemService.setItemDates -> performApproveTransition}).
   * Refresh workflow transitions, checkout owner and tip revision from the
   * server, rebasing the saved field snapshot onto the refreshed payload so
   * untouched fields adopt the server's newer values while local draft edits
   * are preserved. Failures leave a retry that keeps the draft, and Content
   * saves stay blocked until the refresh settles (stale revision guard).
   */
  const refreshWorkflowAndCheckout = useCallback(
    async (itemId: string, isCurrentItem: () => boolean): Promise<boolean> => {
      setPostScheduleRefreshBusy(true);
      try {
        const [stateResult, fieldsResult] = await Promise.allSettled([
          loadTransitions(itemId),
          loadFields(itemId),
        ]);
        if (!isCurrentItem()) {
          return false;
        }
        let ok = true;
        if (stateResult.status === "fulfilled") {
          setWorkflowState(stateResult.value);
        } else {
          ok = false;
          setWorkflowNoticeRole("alert");
          setWorkflowNotice(message(ASSEMBLY_MSG.WORKFLOW_LOAD_FAILED));
        }
        if (fieldsResult.status === "fulfilled") {
          const refreshed = fieldsResult.value;
          const doc = getPreviewDocument(frameRef.current);
          const bar = fieldBarNode();
          const visible = collectVisibleFieldEdits(
            doc,
            bar,
            itemId,
            overlayFieldsRef.current,
          );
          const locallyEdited = new Set(
            changedOverlayEdits(visible, fieldBaselineRef.current).map(
              (edit) => edit.name,
            ),
          );
          const refreshedForDom = refreshed.fields
            .filter((field) => !locallyEdited.has(field.name))
            .map((field) => ({ name: field.name, value: field.value }));
          if (doc != null) {
            restoreOverlayValues(doc, refreshedForDom);
          }
          if (bar != null) {
            restoreOverlayValues(bar, refreshedForDom);
          }
          const nextBaseline = new Map(fieldBaselineRef.current);
          for (const field of refreshedForDom) {
            nextBaseline.set(
              overlayEditKey({ contentId: itemId, name: field.name }),
              field.value,
            );
          }
          fieldBaselineRef.current = nextBaseline;
          setFieldPayload(refreshed);
          setLockInfo((prev) =>
            prev == null
              ? prev
              : { ...prev, checkOutUser: refreshed.checkoutUser },
          );
        } else {
          ok = false;
        }
        if (ok) {
          setScheduleRefreshError(null);
        } else {
          setScheduleRefreshError(
            message(ASSEMBLY_MSG.PAGE_STATE_REFRESH_FAILED),
          );
        }
        return ok;
      } finally {
        if (isCurrentItem()) {
          setPostScheduleRefreshBusy(false);
        }
      }
    },
    [getPreviewDocument, loadTransitions, loadFields],
  );

  const effectiveCommentRequiredTriggers = resolveCommentRequiredTriggers(
    undefined,
    workflowState?.commentRequiredTriggers,
  );
  const transitionTriggers = uniqueTransitionTriggers(
    workflowState?.transitionTriggers,
  );
  const assigneeRequiredTriggers = uniqueTransitionTriggers(
    workflowState?.assigneeRequiredTriggers,
  );
  /**
   * Workflow dialog gates (#9321, mirrors EditorHost): quick Approve/Reject
   * resolves from the loaded allowlist and hides when neither is allowed;
   * incremental actions list in edit sessions only (Preview only maps to
   * the host's read-only view mode). The server repeats every permission
   * and eligibility check.
   */
  const approveRejectTriggers = resolveApproveRejectTriggers(transitionTriggers);
  const showApproveRejectBar =
    contentId != null &&
    fieldPayload != null &&
    !previewOnly &&
    (approveRejectTriggers.approve != null ||
      approveRejectTriggers.reject != null);
  const showIncrementalApprove =
    contentId != null && fieldPayload != null && !previewOnly;

  const selectedSlot = canvas?.slots.find((s) => s.slotId === selectedSlotId) ?? null;
  const selectedSlotItem =
    selectedSlot?.items.find((i) => i.relationshipId === selectedRelId) ?? null;
  const canPreviewSelectedSnippet =
    selectedSlotItem != null &&
    canPreviewSnippetRow(
      selectedSlotItem.dependentId,
      selectedSlotItem.templateId,
    );
  const slotCtx: AssemblySlotContext | null =
    contentId != null && selectedSlotId != null
      ? {
          ownerId: contentId,
          slotId: selectedSlotId,
          relationshipId: selectedRelId,
          snippetTemplateId: selectedSlotItem?.templateId ?? null,
          ownerTemplateId: templateId,
          folderPath: null,
        }
      : null;
  /**
   * Slot-bar disabled state (#9369 round 5): no slot mutation starts while
   * another slot mutation is in flight or a revision write owns the item
   * (handlers re-check via refs regardless of this render state).
   */
  const slotActionsBlocked =
    slotMutationBusy || publishActionPending || revisionRefreshError != null;

  const finishSlotDependentPick = useCallback((value: SlotDependentPick | null) => {
    const current = slotPickerRef.current;
    slotPickerRef.current = null;
    setDialog((open) => (open === "add" ? null : open));
    settleSlotDependentPickerSession(current, value);
  }, []);

  const finishSlotCreatePick = useCallback((value: SlotCreatePick | null) => {
    const current = slotCreatePickerRef.current;
    slotCreatePickerRef.current = null;
    setDialog((open) => (open === "create" ? null : open));
    settleSlotCreatePickerSession(current, value);
  }, []);

  const finishSlotTemplatePick = useCallback(
    (value: SlotTemplateSlotPick | null) => {
      const current = slotTemplatePickerRef.current;
      slotTemplatePickerRef.current = null;
      setDialog((open) => (open === "change" ? null : open));
      settleSlotTemplateSlotPickerSession(current, value);
    },
    [],
  );

  /**
   * Slot-action confirm (#8765, parent #4530). Resolves via the in-app
   * {@code ExplorerConfirmDialog} instead of this host's former native
   * confirm wrapper; cancel / Escape resolves false and nothing runs. A
   * second request resolves the displaced one false.
   */
  const confirmSlotViaDialog = useCallback((body: string) => {
    return new Promise<boolean>((resolve) => {
      const previous = slotConfirmResolveRef.current;
      slotConfirmResolveRef.current = resolve;
      setSlotConfirmRequest({ body: message(body) });
      if (previous) {
        previous(false);
      }
    });
  }, []);

  const finishSlotConfirm = useCallback((confirmed: boolean) => {
    const resolve = slotConfirmResolveRef.current;
    slotConfirmResolveRef.current = null;
    setSlotConfirmRequest(null);
    if (resolve) {
      resolve(confirmed);
    }
  }, []);

  const pickSlotDependent = useCallback(
    (slot: AssemblySlotContext) => {
      return new Promise<SlotDependentPick | null>((resolve) => {
        slotPickerRef.current = replaceSlotDependentPickerSession(
          slotPickerRef.current,
          { slot, resolve },
        );
        setDialog("add");
      });
    },
    [],
  );

  const pickSlotCreate = useCallback((slot: AssemblySlotContext) => {
    return new Promise<SlotCreatePick | null>((resolve) => {
      slotCreatePickerRef.current = replaceSlotCreatePickerSession(
        slotCreatePickerRef.current,
        { slot, resolve },
      );
      setDialog("create");
    });
  }, []);

  const pickSlotTemplateSlot = useCallback(
    (slot: AssemblySlotContext) => {
      return new Promise<SlotTemplateSlotPick | null>((resolve) => {
        const slots =
          canvas?.slots && canvas.slots.length > 0
            ? canvas.slots
            : slotsFromContext(slot);
        slotTemplatePickerRef.current = replaceSlotTemplateSlotPickerSession(
          slotTemplatePickerRef.current,
          { slot, slots, resolve },
        );
        setDialog("change");
      });
    },
    [canvas],
  );

  useEffect(() => {
    return () => {
      const current = slotPickerRef.current;
      slotPickerRef.current = null;
      settleSlotDependentPickerSession(current, null);
      const createCurrent = slotCreatePickerRef.current;
      slotCreatePickerRef.current = null;
      settleSlotCreatePickerSession(createCurrent, null);
      const changeCurrent = slotTemplatePickerRef.current;
      slotTemplatePickerRef.current = null;
      settleSlotTemplateSlotPickerSession(changeCurrent, null);
      const confirmResolve = slotConfirmResolveRef.current;
      slotConfirmResolveRef.current = null;
      if (confirmResolve) {
        confirmResolve(false);
      }
    };
  }, []);

  async function runSnippetPreview(): Promise<void> {
    setSlotNotice(null);
    if (selectedSlotItem == null || !canPreviewSelectedSnippet) {
      setSlotNotice(message(ASSEMBLY_MSG.SLOT_PREVIEW_FAILED));
      return;
    }
    try {
      await openSnippetPreview(
        {
          contentId: selectedSlotItem.dependentId,
          templateId: selectedSlotItem.templateId,
        },
        { fetchPreview, openWindow },
      );
    } catch {
      setSlotNotice(message(ASSEMBLY_MSG.SLOT_PREVIEW_FAILED));
    }
  }

  async function runEditSlotItem(): Promise<void> {
    setSlotNotice(null);
    if (selectedSlotItem == null) {
      setSlotNotice(message(ASSEMBLY_MSG.SLOT_NEEDS_ITEM));
      return;
    }
    const opened = await openEditorHost(
      { id: selectedSlotItem.dependentId, mode: "edit" },
      { openWindow },
    );
    if (!opened) {
      setSlotNotice(message(ASSEMBLY_MSG.SLOT_EDIT_FAILED));
    }
  }

  function beginSlotItemDrag(
    event: React.DragEvent<HTMLButtonElement>,
    relationshipId: number,
  ): void {
    dragRelIdRef.current = relationshipId;
    setDragRelId(relationshipId);
    try {
      event.dataTransfer.setData(SLOT_ITEM_DRAG_MIME, String(relationshipId));
      event.dataTransfer.setData("text/plain", String(relationshipId));
      event.dataTransfer.effectAllowed = "move";
    } catch {
      // DataTransfer is absent in some test/browser gestures; the ref keeps the source.
    }
  }

  function slotItemDragId(event: React.DragEvent): number | null {
    let raw = "";
    try {
      raw =
        event.dataTransfer?.getData(SLOT_ITEM_DRAG_MIME) ||
        event.dataTransfer?.getData("text/plain") ||
        "";
    } catch {
      raw = "";
    }
    const parsed = parsePositiveInt(raw) ?? dragRelIdRef.current;
    return parsed != null && parsed > 0 ? parsed : null;
  }

  async function handleSlotItemDrop(
    event: React.DragEvent<HTMLButtonElement>,
    targetRelationshipId: number,
  ): Promise<void> {
    event.preventDefault();
    event.stopPropagation();
    const draggedId = slotItemDragId(event);
    dragRelIdRef.current = null;
    setDragRelId(null);
    setDragOverRelId(null);
    if (
      draggedId == null ||
      draggedId === targetRelationshipId ||
      selectedSlot == null ||
      !selectedSlot.items.some((item) => item.relationshipId === draggedId)
    ) {
      return;
    }
    const targetIndex = selectedSlot.items.findIndex(
      (item) => item.relationshipId === targetRelationshipId,
    );
    if (targetIndex < 0) {
      return;
    }
    setSlotNotice(null);
    try {
      // Serialized with revision writes (#9369 round 5): refuse the drop
      // while a restore/promote owns the item instead of racing it.
      await runSerializedSlotMutation(async () => {
        await moveSlotRel(draggedId, "INDEX", targetIndex);
        setSelectedRelId(draggedId);
        await refreshCanvas();
      });
    } catch {
      setSlotNotice(message(ASSEMBLY_MSG.SLOT_FAILED));
    }
  }

  function findCanvasItem(
    relationshipId: number,
  ): { slotId: number; item: SlotRelationship } | null {
    for (const slot of canvas?.slots ?? []) {
      const item = slot.items.find((row) => row.relationshipId === relationshipId);
      if (item) {
        return { slotId: slot.slotId, item };
      }
    }
    return null;
  }

  /** True when the in-flight drag belongs to a different slot than {@code targetSlotId}. */
  function isCrossSlotDrag(targetSlotId: number): boolean {
    const draggedId = dragRelIdRef.current;
    if (draggedId == null) {
      return false;
    }
    const found = findCanvasItem(draggedId);
    return found != null && found.slotId !== targetSlotId;
  }

  /**
   * Cross-slot move (#8342): dropping a snippet chip on another slot chip writes
   * through {@code changeSlotTemplateSlot} with the snippet's current template,
   * then selects the target slot and the replacement relationship.
   */
  async function handleSlotChipDrop(
    event: React.DragEvent<HTMLButtonElement>,
    targetSlotId: number,
  ): Promise<void> {
    event.preventDefault();
    event.stopPropagation();
    const draggedId = slotItemDragId(event);
    dragRelIdRef.current = null;
    setDragRelId(null);
    setDragOverRelId(null);
    setDragOverSlotId(null);
    if (draggedId == null || canvas == null) {
      return;
    }
    const found = findCanvasItem(draggedId);
    if (found == null || found.slotId === targetSlotId) {
      return;
    }
    setSlotNotice(null);
    try {
      // Serialized with revision writes (#9369 round 5), as the item drop.
      await runSerializedSlotMutation(async () => {
        const created = await changeSlotTemplate(
          draggedId,
          targetSlotId,
          found.item.templateId,
        );
        setSelectedSlotId(targetSlotId);
        setSelectedRelId(created?.relationshipId ?? draggedId);
        await refreshCanvas();
      });
    } catch {
      setSlotNotice(message(ASSEMBLY_MSG.SLOT_FAILED));
    }
  }

  /** Edit Outlines / Preview-Only toggle (#8342): hide or restore inline edit chrome. */
  function togglePreviewOnly(next: boolean): void {
    previewOnlyRef.current = next;
    setPreviewOnlyState(next);
    setRichField(null);
    const doc = getPreviewDocument(frameRef.current);
    if (doc != null) {
      setPreviewOnly(doc, next);
    }
  }

  async function runCheckOut(): Promise<void> {
    if (
      contentId == null ||
      workflowRunning ||
      // Codex P2 (#9369): never check out underneath a revision write.
      revisionWriteLockRef.current
    ) {
      return;
    }
    setWorkflowRunning(true);
    setWorkflowNotice(null);
    setWorkflowNoticeRole("status");
    try {
      await checkOutPage(String(contentId));
      setCheckoutEstablished(true);
      if (!(await refreshPageState())) {
        return;
      }
      setWorkflowNotice(message(ASSEMBLY_MSG.CHECKOUT_DONE));
    } catch (err) {
      const reason = assemblyLockErrorReason(err);
      setWorkflowNoticeRole("alert");
      setWorkflowNotice(
        message(
          reason === "conflict"
            ? ASSEMBLY_MSG.CHECKOUT_CONFLICT
            : reason === "forbidden"
              ? ASSEMBLY_MSG.CHECKOUT_FORBIDDEN
              : ASSEMBLY_MSG.CHECKOUT_FAILED,
        ),
      );
    } finally {
      setWorkflowRunning(false);
    }
  }

  async function runCheckIn(): Promise<void> {
    if (
      contentId == null ||
      workflowRunning ||
      // Codex P2 (#9369): never check in underneath a revision write —
      // releasing the lock mid-restore would race its refresh.
      revisionWriteLockRef.current
    ) {
      return;
    }
    // Unified lifecycle (T011): unsaved Content edits must be saved or
    // discarded first, or the refresh after check-in would lose them.
    // Unsaved Layout/Style overrides (T014–T015) are part of the same
    // lifecycle: their panel saves are separate scoped override PUTs, so they
    // must be saved or discarded before check-in refreshes the item.
    if (
      syncSessionDraft().length > 0 ||
      layoutOverridesDirty ||
      styleOverridesDirty
    ) {
      setWorkflowNoticeRole("alert");
      setWorkflowNotice(message(ASSEMBLY_MSG.CHECKIN_DIRTY));
      return;
    }
    setWorkflowRunning(true);
    setWorkflowNotice(null);
    setWorkflowNoticeRole("status");
    try {
      await checkInPage(String(contentId));
      if (!(await refreshPageState())) {
        return;
      }
      setWorkflowNotice(message(ASSEMBLY_MSG.CHECKIN_DONE));
    } catch (err) {
      const reason = assemblyLockErrorReason(err);
      setWorkflowNoticeRole("alert");
      setWorkflowNotice(
        message(
          reason === "conflict"
            ? ASSEMBLY_MSG.CHECKIN_CONFLICT
            : reason === "forbidden"
              ? ASSEMBLY_MSG.CHECKIN_FORBIDDEN
              : ASSEMBLY_MSG.CHECKIN_FAILED,
        ),
      );
    } finally {
      setWorkflowRunning(false);
    }
  }

  type WorkflowWriteOutcome =
    | { status: "ok"; refreshed: boolean }
    | { status: "error"; error: string }
    | { status: "stale" };

  function workflowGateErrorKey(reason: string): string {
    if (reason === "unauthorized" || reason === "readonly") {
      return EDITOR_MSG.WORKFLOW_UNAUTHORIZED;
    }
    if (reason === "comment") {
      return ASSEMBLY_MSG.WORKFLOW_COMMENT_REQUIRED;
    }
    if (reason === "nul") {
      return ASSEMBLY_MSG.WORKFLOW_COMMENT_NUL;
    }
    if (reason === "assignees") {
      return EDITOR_MSG.WORKFLOW_ASSIGNEES_REQUIRED;
    }
    return ASSEMBLY_MSG.WORKFLOW_FAILED;
  }

  function workflowHttpErrorKey(status: number | undefined): string {
    const failure = editorTransitionHttpFailure(status);
    if (failure === "badRequest") {
      return EDITOR_MSG.WORKFLOW_BAD_REQUEST;
    }
    if (failure === "forbidden") {
      return EDITOR_MSG.WORKFLOW_UNAUTHORIZED;
    }
    if (failure === "conflict") {
      return EDITOR_MSG.WORKFLOW_CONFLICT;
    }
    return ASSEMBLY_MSG.WORKFLOW_FAILED;
  }

  /** User-visible workflow write failure (mirrors EditorHost error text, #9321). */
  function workflowFailureText(err: unknown): string {
    const status = isApiError(err) ? err.status : undefined;
    return `${message(workflowHttpErrorKey(status))} ${formatApiError(
      err,
      message(ASSEMBLY_MSG.WORKFLOW_FAILED),
    )}`.trim();
  }

  /**
   * Shared workflow transition write (#9321): runs the allowlisted trigger
   * with any ad-hoc assignees, then refreshes workflow state, checkout owner
   * and tip revision while preserving unsaved draft edits
   * ({@code refreshWorkflowAndCheckout}). Navigation during the write
   * returns {@code stale} so a late response never touches the new item.
   */
  async function executeWorkflowTransition(
    trigger: string,
    commentArg: string | undefined,
    assignees: readonly string[],
  ): Promise<WorkflowWriteOutcome> {
    if (contentId == null) {
      return { status: "error", error: message(ASSEMBLY_MSG.WORKFLOW_FAILED) };
    }
    // Codex P2 (#9369): workflow transitions serialize with revision
    // writes — a transition must not change state underneath a restore
    // refresh (or vice versa).
    if (revisionWriteLockRef.current) {
      return { status: "error", error: message(ASSEMBLY_MSG.WORKFLOW_FAILED) };
    }
    const itemId = String(contentId);
    const gen = ++workflowTransitionGenRef.current;
    const isCurrentItem = (): boolean =>
      activeContentIdRef.current === itemId &&
      gen === workflowTransitionGenRef.current;
    const names = normalizeAdhocAssignees(assignees);
    setWorkflowRunning(true);
    setWorkflowNotice(null);
    setWorkflowNoticeRole("status");
    try {
      if (names.length > 0) {
        await runWorkflowTransition(itemId, trigger, commentArg, names);
      } else {
        await runWorkflowTransition(itemId, trigger, commentArg);
      }
      if (!isCurrentItem()) {
        return { status: "stale" };
      }
      setWorkflowComment("");
      const refreshed = await refreshWorkflowAndCheckout(
        itemId,
        isCurrentItem,
      );
      if (!isCurrentItem()) {
        return { status: "stale" };
      }
      if (!refreshed) {
        // The workflow transition already committed; the refresh banner
        // offers a read-only retry instead of leaving the confirm dialog
        // open where a second click would repeat the mutation.
        return { status: "ok", refreshed: false };
      }
      // A transition may itself change ad-hoc assignees, so an open
      // delegation section reloads best-effort (#9277 peer EditorHost);
      // a closed section stays unloaded until opened.
      if (delegationOpen) {
        await loadDelegation(itemId, true);
      }
      if (!isCurrentItem()) {
        return { status: "stale" };
      }
      return { status: "ok", refreshed: true };
    } catch (err) {
      if (!isCurrentItem()) {
        return { status: "stale" };
      }
      if (isSessionRedirectError(err)) {
        return { status: "stale" };
      }
      return { status: "error", error: workflowFailureText(err) };
    } finally {
      if (isCurrentItem()) {
        setWorkflowRunning(false);
      }
    }
  }

  function addWorkflowAssignee(): void {
    setWorkflowAssignees((current) =>
      normalizeAdhocAssignees([...current, workflowAssigneeDraft]),
    );
    setWorkflowAssigneeDraft("");
  }

  function removeWorkflowAssignee(name: string): void {
    setWorkflowAssignees((current) =>
      current.filter((entry) => entry !== name),
    );
  }

  async function runWorkflowTransitionEditor(trigger: string): Promise<void> {
    if (
      contentId == null ||
      workflowRunning ||
      postScheduleRefreshBusy ||
      workflowAssigneeDialog != null
    ) {
      return;
    }
    const gate = canRunEditorTransition({
      mode: previewOnly ? "view" : "edit",
      trigger,
      allowed: transitionTriggers,
      comment: workflowComment,
      commentRequiredTriggers: effectiveCommentRequiredTriggers,
    });
    if (!gate.ok) {
      setWorkflowNoticeRole("alert");
      setWorkflowNotice(message(workflowGateErrorKey(gate.reason)));
      return;
    }
    const step = editorAssigneeStep({
      requiresAssignees: triggerRequiresAssignees(
        trigger,
        assigneeRequiredTriggers,
      ),
      assignees: workflowAssignees,
    });
    if (step.action === "confirm") {
      setWorkflowAssigneeError(null);
      setWorkflowNotice(null);
      setWorkflowNoticeRole("status");
      setWorkflowAssigneeDialog(trigger);
      return;
    }
    const outcome = await executeWorkflowTransition(
      trigger,
      workflowComment,
      step.assignees,
    );
    if (outcome.status === "error") {
      setWorkflowNoticeRole("alert");
      setWorkflowNotice(outcome.error);
      return;
    }
    if (outcome.status === "ok") {
      setWorkflowAssignees([]);
      setWorkflowAssigneeDraft("");
      if (outcome.refreshed) {
        setWorkflowNotice(message(ASSEMBLY_MSG.WORKFLOW_DONE));
      } else {
        setWorkflowNoticeRole("alert");
        setWorkflowNotice(message(ASSEMBLY_MSG.PAGE_STATE_REFRESH_FAILED));
      }
    }
  }

  function handleAssigneeCancel(): void {
    if (workflowRunning) {
      return;
    }
    setWorkflowAssigneeDialog(null);
    setWorkflowAssigneeError(null);
  }

  async function handleAssigneeConfirm(): Promise<void> {
    const trigger = workflowAssigneeDialog;
    if (!trigger || workflowRunning || postScheduleRefreshBusy) {
      return;
    }
    const gate = canRunEditorTransition({
      mode: previewOnly ? "view" : "edit",
      trigger,
      allowed: transitionTriggers,
      comment: workflowComment,
      commentRequiredTriggers: effectiveCommentRequiredTriggers,
    });
    if (!gate.ok) {
      setWorkflowAssigneeError(message(workflowGateErrorKey(gate.reason)));
      return;
    }
    const confirmed = confirmEditorAssignees(workflowAssignees);
    if (!confirmed.ok) {
      setWorkflowAssigneeError(
        message(workflowGateErrorKey(confirmed.reason)),
      );
      return;
    }
    setWorkflowAssigneeError(null);
    const comment = workflowComment.trim();
    const outcome = await executeWorkflowTransition(
      trigger,
      comment.length > 0 ? comment : undefined,
      confirmed.assignees,
    );
    if (outcome.status === "error") {
      setWorkflowAssigneeError(outcome.error);
      return;
    }
    if (outcome.status === "ok") {
      setWorkflowAssigneeDialog(null);
      setWorkflowAssigneeError(null);
      setWorkflowAssignees([]);
      setWorkflowAssigneeDraft("");
      if (outcome.refreshed) {
        setWorkflowNotice(message(ASSEMBLY_MSG.WORKFLOW_DONE));
      } else {
        setWorkflowNoticeRole("alert");
        setWorkflowNotice(message(ASSEMBLY_MSG.PAGE_STATE_REFRESH_FAILED));
      }
    }
  }

  async function runRefreshPageState(): Promise<void> {
    if (contentId == null || workflowRunning) {
      return;
    }
    setWorkflowLoading(true);
    setWorkflowNotice(null);
    setWorkflowNoticeRole("status");
    try {
      await refreshPageState();
    } finally {
      setWorkflowLoading(false);
    }
  }

  function toggleMetadataGroup(id: string): void {
    setMetadataOpenGroups((prev) => ({
      ...prev,
      [id]: !(prev[id] ?? false),
    }));
  }

  /**
   * Page metadata panel edit (spec 998 T016): mirror the value onto the
   * Content field bar and inline preview nodes so the unified baseline,
   * dirty badge, autosave draft, and fields PUT all see one value.
   */
  function handleMetadataFieldChange(row: EditorFieldRow, value: string): void {
    const nextDraft = { ...metadataDraftRef.current, [row.name]: value };
    metadataDraftRef.current = nextDraft;
    setMetadataDraft(nextDraft);
    setFieldErrors((prev) => {
      if (!Object.prototype.hasOwnProperty.call(prev, row.name)) {
        return prev;
      }
      const next = { ...prev };
      delete next[row.name];
      return next;
    });
    if (contentId != null) {
      const key = `${contentId}\n${row.name}`;
      const patch: Record<string, string> = {
        [key]: value,
        [row.name]: value,
      };
      const doc = getPreviewDocument(frameRef.current);
      if (doc != null) {
        applyOverlayDraft([doc], patch);
      }
      const bar = fieldBarNode();
      if (bar != null) {
        applyOverlayDraft([bar], patch);
      }
    }
    syncSessionDraft(true);
  }

  /**
   * Scheduled transitions wiring (#9196): same loader, dialogs, failure
   * mapping and refresh guards as EditorHost's schedule panel. Read-only
   * getitemdates load feeds the panel; Set/Clear write through setitemdates
   * and refresh only the dates payload so unsaved Content/Layout/Style draft
   * state stays untouched.
   */
  async function loadScheduledTransitionsDates(): Promise<void> {
    if (contentId == null || !canViewScheduledTransitionsFromEditor("edit")) {
      return;
    }
    const itemId = String(contentId);
    const isCurrentItem = (): boolean =>
      activeContentIdRef.current === itemId;
    setScheduledTransitionsBusy(true);
    setScheduledTransitionsLoadErrorKey(null);
    setScheduledTransitionsLoadErrorDetail("");
    try {
      const dates = await loadScheduleDates(itemId);
      if (!isCurrentItem()) {
        return;
      }
      setScheduledTransitionsDates({
        itemId,
        startDate: dates.startDate ?? "",
        endDate: dates.endDate ?? "",
        comments: dates.comments ?? "",
      });
    } catch (err) {
      if (isSessionRedirectError(err) || !isCurrentItem()) {
        return;
      }
      setScheduledTransitionsDates(null);
      setScheduledTransitionsLoadErrorKey(
        EDITOR_MSG.SCHEDULED_TRANSITIONS_LOAD_FAILED,
      );
      setScheduledTransitionsLoadErrorDetail(
        formatApiError(
          err,
          message(EDITOR_MSG.SCHEDULED_TRANSITIONS_LOAD_FAILED),
        ),
      );
    } finally {
      if (isCurrentItem()) {
        setScheduledTransitionsBusy(false);
      }
    }
  }

  async function handleScheduledTransitionsOpen(): Promise<void> {
    if (contentId == null || !canViewScheduledTransitionsFromEditor("edit")) {
      return;
    }
    setScheduledTransitionsOpen((prev) => !prev);
    if (scheduledTransitionsOpen) {
      return;
    }
    await loadScheduledTransitionsDates();
  }

  /**
   * Companion panels wiring (#9277): delegation and workflow-history
   * loaders/save mirror EditorHost (#7811 / #5829) including the
   * item+generation epoch guards, adapted to the assembly session —
   * none of these paths reload fields, so unsaved visual edits survive.
   */
  async function loadDelegation(
    itemId: string,
    /**
     * Best-effort refresh after a successful write: the persisted POST
     * names are already shown, so a reload failure keeps them instead of
     * raising the load notice (peer EditorHost quiet reload).
     */
    quietReload = false,
  ): Promise<void> {
    const gen = delegationGenRef.current + 1;
    delegationGenRef.current = gen;
    const currentGen = (): boolean =>
      gen === delegationGenRef.current && delegationItemRef.current === itemId;
    setDelegationLoading(true);
    try {
      const current = await loadAssignees(itemId);
      if (!currentGen()) {
        return;
      }
      setDelegationCurrent([...current.assignees]);
      setDelegationDraft([...current.assignees]);
      setDelegationLoadFailed(false);
    } catch {
      if (!currentGen()) {
        return;
      }
      if (!quietReload) {
        setDelegationLoadFailed(true);
      }
    } finally {
      if (currentGen()) {
        setDelegationLoading(false);
      }
    }
  }

  async function handleRetryDelegationLoad(): Promise<void> {
    if (contentId == null) {
      return;
    }
    await loadDelegation(String(contentId));
  }

  async function handleDelegationOpen(): Promise<void> {
    if (contentId == null || previewOnlyRef.current) {
      return;
    }
    setDelegationOpen((prev) => !prev);
    if (delegationOpen) {
      return;
    }
    await loadDelegation(String(contentId));
  }

  function delegationErrorForGate(reason: string): string | null {
    if (reason === "nul") {
      return EDITOR_MSG.DELEGATION_NUL;
    }
    return null;
  }

  function delegationHttpErrorKey(status: number | undefined): string {
    const failure = editorDelegationHttpFailure(status);
    if (failure === "badRequest") {
      return EDITOR_MSG.DELEGATION_BAD_REQUEST;
    }
    if (failure === "forbidden") {
      return EDITOR_MSG.DELEGATION_FORBIDDEN;
    }
    if (failure === "conflict") {
      return EDITOR_MSG.DELEGATION_CONFLICT;
    }
    return EDITOR_MSG.DELEGATION_FAILED;
  }

  function addDelegation(): void {
    const next = normalizeAdhocAssignees([...delegationDraft, delegationInput]);
    setDelegationDraft(next);
    setDelegationInput("");
    setDelegationSaved(false);
  }

  function removeDelegation(name: string): void {
    setDelegationDraft((current) => current.filter((entry) => entry !== name));
    setDelegationSaved(false);
  }

  function cancelDelegation(): void {
    setDelegationDraft([...delegationCurrent]);
    setDelegationInput("");
    setDelegationErrorKey(null);
    setDelegationErrorDetail("");
    setDelegationSaved(false);
  }

  async function handleSaveDelegation(): Promise<void> {
    if (
      contentId == null ||
      previewOnlyRef.current ||
      delegationBusy ||
      delegationLoading
    ) {
      return;
    }
    const gate = canSaveDelegation({
      mode: "edit",
      draft: delegationDraft,
      current: delegationCurrent,
    });
    if (!gate.ok) {
      setDelegationSaved(false);
      setDelegationErrorDetail("");
      setDelegationErrorKey(delegationErrorForGate(gate.reason));
      return;
    }
    setDelegationBusy(true);
    setDelegationSaved(false);
    setDelegationErrorKey(null);
    setDelegationErrorDetail("");
    const itemId = String(contentId);
    try {
      const saved = await delegateAssignees(itemId, delegationDraft);
      if (delegationItemRef.current !== itemId) {
        return;
      }
      setDelegationCurrent([...saved.assignees]);
      setDelegationDraft([...saved.assignees]);
      setDelegationInput("");
      setDelegationLoadFailed(false);
      setDelegationSaved(true);
      await loadDelegation(itemId, true);
    } catch (err) {
      if (delegationItemRef.current !== itemId) {
        return;
      }
      if (!isSessionRedirectError(err)) {
        const status = isApiError(err) ? err.status : undefined;
        setDelegationErrorDetail(
          formatApiError(err, message(EDITOR_MSG.DELEGATION_FAILED)),
        );
        setDelegationErrorKey(delegationHttpErrorKey(status));
      }
    } finally {
      setDelegationBusy(false);
    }
  }

  async function loadWorkflowHistory(): Promise<void> {
    if (contentId == null || !canViewWorkflowHistoryFromEditor("edit")) {
      return;
    }
    const itemId = String(contentId);
    const gen = workflowHistoryGenRef.current + 1;
    workflowHistoryGenRef.current = gen;
    const isCurrent = (): boolean =>
      gen === workflowHistoryGenRef.current &&
      activeContentIdRef.current === itemId;
    setWorkflowHistoryLoadErrorKey(null);
    setWorkflowHistoryLoadErrorDetail("");
    setWorkflowHistoryBusy(true);
    try {
      const summary = await loadRevisions(Number(itemId));
      if (!isCurrent()) {
        return;
      }
      setWorkflowHistoryComments(workflowHistoryEntries(summary));
    } catch (err) {
      if (isSessionRedirectError(err) || !isCurrent()) {
        return;
      }
      setWorkflowHistoryComments([]);
      setWorkflowHistoryLoadErrorKey(EDITOR_MSG.WORKFLOW_HISTORY_LOAD_FAILED);
      setWorkflowHistoryLoadErrorDetail(
        formatApiError(
          err,
          message(EDITOR_MSG.WORKFLOW_HISTORY_LOAD_FAILED),
        ),
      );
    } finally {
      if (isCurrent()) {
        setWorkflowHistoryBusy(false);
      }
    }
  }

  async function handleWorkflowHistoryOpen(): Promise<void> {
    if (contentId == null || !canViewWorkflowHistoryFromEditor("edit")) {
      return;
    }
    setWorkflowHistoryOpen((prev) => !prev);
    if (workflowHistoryOpen) {
      return;
    }
    await loadWorkflowHistory();
  }

  async function handleRetryScheduleRefresh(): Promise<void> {
    if (contentId == null) {
      return;
    }
    const itemId = String(contentId);
    const isCurrentItem = (): boolean =>
      activeContentIdRef.current === itemId;
    setWorkflowNotice(null);
    setWorkflowNoticeRole("status");
    await refreshWorkflowAndCheckout(itemId, isCurrentItem);
  }

  async function handleOpenSchedule(): Promise<void> {
    if (contentId == null || !canPublishFromEditor("edit", publishKind)) {
      return;
    }
    // EditorHost disables its schedule actions while a field save is in
    // flight; the panel buttons follow the same dirty/save guard here.
    // Codex P2 round 5 (#9661): the persisted template-switch lock
    // participates too, so a schedule dialog cannot open underneath
    // a switch PUT/refresh either.
    if (
      savingFields ||
      savingPageOverrides ||
      pageTemplateSwitchLockRef.current
    ) {
      return;
    }
    const itemId = String(contentId);
    const isCurrentItem = (): boolean =>
      activeContentIdRef.current === itemId;
    setScheduleBusy(true);
    setScheduleDone(false);
    setScheduleLoadError("");
    setScheduleServerError(null);
    try {
      const dates = await loadScheduleDates(itemId);
      if (!isCurrentItem() || pageTemplateSwitchLockRef.current) {
        return;
      }
      setScheduleCurrent({
        itemId,
        startDate: dates.startDate ?? "",
        endDate: dates.endDate ?? "",
        comments: dates.comments ?? "",
      });
      setScheduleOpen(true);
    } catch (err) {
      if (isSessionRedirectError(err) || !isCurrentItem()) {
        return;
      }
      setScheduleOpen(false);
      setScheduleLoadError(
        editorScheduleFailureMessage(err) ||
          message(EDITOR_MSG.SCHEDULE_LOAD_FAILED),
      );
    } finally {
      if (isCurrentItem()) {
        setScheduleBusy(false);
      }
    }
  }

  async function handleSaveSchedule(dates: ItemScheduleDates): Promise<void> {
    const itemId = dates.itemId.trim();
    const isCurrentItem = (): boolean =>
      activeContentIdRef.current === itemId;
    // Codex P2 round 4 (#9369): never save schedule dates underneath a
    // revision write — the schedule save auto-approves server-side and
    // would race the restore refresh. Round 5 (#9661): the persisted
    // template-switch lock serializes likewise.
    if (revisionWriteLockRef.current || pageTemplateSwitchLockRef.current) {
      setScheduleServerError(message(EDITOR_MSG.SCHEDULE_FAILED));
      return;
    }
    setScheduleSaving(true);
    setScheduleServerError(null);
    setScheduleDone(false);
    setScheduleLoadError("");
    try {
      await saveScheduleDates(dates);
      if (!isCurrentItem()) {
        return;
      }
      setScheduleCurrent(dates);
      setScheduledTransitionsDates(dates);
      setScheduleOpen(false);
      await refreshWorkflowAndCheckout(itemId, isCurrentItem);
      if (!isCurrentItem()) {
        return;
      }
      setScheduleDone(true);
      setClearScheduleDone(false);
    } catch (err) {
      if (isSessionRedirectError(err) || !isCurrentItem()) {
        return;
      }
      setScheduleDone(false);
      setScheduleServerError(
        editorScheduleFailureMessage(err) || message(EDITOR_MSG.SCHEDULE_FAILED),
      );
    } finally {
      if (isCurrentItem()) {
        setScheduleSaving(false);
      }
    }
  }

  async function handleOpenClearSchedule(): Promise<void> {
    if (contentId == null || !canPublishFromEditor("edit", publishKind)) {
      return;
    }
    if (
      savingFields ||
      savingPageOverrides ||
      pageTemplateSwitchLockRef.current
    ) {
      return;
    }
    const itemId = String(contentId);
    const isCurrentItem = (): boolean =>
      activeContentIdRef.current === itemId;
    setClearScheduleBusy(true);
    setClearScheduleDone(false);
    setClearScheduleLoadError("");
    setClearScheduleServerError(null);
    try {
      const dates = await loadScheduleDates(itemId);
      if (!isCurrentItem() || pageTemplateSwitchLockRef.current) {
        return;
      }
      setClearScheduleCurrent({
        itemId,
        startDate: dates.startDate ?? "",
        endDate: dates.endDate ?? "",
        comments: dates.comments ?? "",
      });
      setClearScheduleOpen(true);
    } catch (err) {
      if (isSessionRedirectError(err) || !isCurrentItem()) {
        return;
      }
      setClearScheduleOpen(false);
      setClearScheduleLoadError(
        editorClearScheduleFailureMessage(err) ||
          message(EDITOR_MSG.CLEAR_SCHEDULE_FAILED),
      );
    } finally {
      if (isCurrentItem()) {
        setClearScheduleBusy(false);
      }
    }
  }

  async function handleConfirmClearSchedule(): Promise<void> {
    if (contentId == null || clearScheduleSaving || clearScheduleCurrent == null) {
      return;
    }
    // Codex P2 round 4 (#9369): see handleSaveSchedule — clear-schedule
    // is the same server-side approval write and serializes likewise
    // (including the #9661 template-switch lock).
    if (revisionWriteLockRef.current || pageTemplateSwitchLockRef.current) {
      setClearScheduleServerError(message(EDITOR_MSG.CLEAR_SCHEDULE_FAILED));
      return;
    }
    const itemId = clearScheduleCurrent.itemId || String(contentId);
    const isCurrentItem = (): boolean =>
      activeContentIdRef.current === itemId;
    setClearScheduleSaving(true);
    setClearScheduleServerError(null);
    setClearScheduleDone(false);
    setScheduleDone(false);
    try {
      await saveScheduleDates(clearedEditorScheduleDates(itemId));
      if (!isCurrentItem()) {
        return;
      }
      const refreshed = await loadScheduleDates(itemId);
      if (!isCurrentItem()) {
        return;
      }
      const next: ItemScheduleDates = {
        itemId,
        startDate: refreshed.startDate ?? "",
        endDate: refreshed.endDate ?? "",
        comments: refreshed.comments ?? "",
      };
      setClearScheduleCurrent(next);
      if (!editorClearRefreshSucceeded(next)) {
        setClearScheduleDone(false);
        setClearScheduleServerError(message(EDITOR_MSG.CLEAR_SCHEDULE_STILL_SET));
        return;
      }
      setScheduleCurrent(next);
      setScheduledTransitionsDates(next);
      setClearScheduleOpen(false);
      await refreshWorkflowAndCheckout(itemId, isCurrentItem);
      if (!isCurrentItem()) {
        return;
      }
      setClearScheduleDone(true);
    } catch (err) {
      if (isSessionRedirectError(err) || !isCurrentItem()) {
        return;
      }
      setClearScheduleDone(false);
      setClearScheduleServerError(
        editorClearScheduleFailureMessage(err) ||
          message(EDITOR_MSG.CLEAR_SCHEDULE_FAILED),
      );
    } finally {
      if (isCurrentItem()) {
        setClearScheduleSaving(false);
      }
    }
  }

  function handleOpenPublishNow(): void {
    if (!showPublishNow || publishBusy || publishActionPending || lifecycleBusy) {
      return;
    }
    setPublishServerError(null);
    setPublishNotice(null);
    setPublishOpen(true);
  }

  async function handleConfirmPublishNow(): Promise<void> {
    if (contentId == null || publishBusy) {
      return;
    }
    setPublishBusy(true);
    setPublishNotice(null);
    setPublishServerError(null);
    try {
      const published = await publishPage(String(contentId), publishKind);
      if (!published) {
        setPublishServerError(message(EDITOR_MSG.PUBLISH_UNAVAILABLE));
        return;
      }
      setPublishOpen(false);
      setPublishNotice(message(EDITOR_MSG.PUBLISH_DONE));
    } catch (err) {
      setPublishServerError(
        editorPublishNowFailureMessage(err) ||
          message(EDITOR_MSG.PUBLISH_FAILED),
      );
    } finally {
      setPublishBusy(false);
    }
  }

  /** Map a {@link runEditorStage} outcome onto stage state (#9367, mirrors EditorHost #8850). */
  function applyEditorStageOutcome(outcome: EditorStageOutcome): void {
    switch (outcome.status) {
      case "unavailable":
        setStageDone(false);
        setStageErrorDetail("");
        setStageErrorKey(EDITOR_MSG.STAGE_UNAVAILABLE);
        break;
      case "not-staged":
        setStageErrorKey(EDITOR_MSG.STAGE_UNAVAILABLE);
        break;
      case "staged":
        setStageDone(true);
        break;
      case "failed":
        setStageErrorDetail(outcome.detail);
        setStageErrorKey(EDITOR_MSG.STAGE_FAILED);
        break;
      case "cancelled":
        break;
    }
  }

  /**
   * Stage the open page or asset (#9367, mirrors EditorHost #4915): confirm,
   * then call the sitemanage staging GET through {@link runEditorStage}. A
   * stale item/epoch after the confirm resolves cancels instead of writing,
   * and unsaved drafts are never reloaded or cleared.
   */
  async function handleStage(): Promise<void> {
    if (
      contentId == null ||
      postScheduleRefreshBusy ||
      publishActionPending ||
      publishActionLockRef.current ||
      publishBusy ||
      lifecycleBusy ||
      // Erlang P2 (#9369): a committed revision write whose refresh
      // failed must be retried to completion before Stage-family
      // writes start on the stale session (and before the retry can
      // be tempted to steal this action's lock).
      revisionRefreshError != null ||
      revisionWriteLockRef.current
    ) {
      return;
    }
    const itemId = String(contentId);
    const kind = resolveEditorPublishKind(fieldPayload?.contentType, {
      id: itemId,
    });
    const gen = ++stageGenRef.current;
    const isCurrent = (): boolean =>
      gen === stageGenRef.current && activeContentIdRef.current === itemId;
    const confirmFn = confirmStage ?? publishConfirmDialogs.confirm;
    publishActionLockRef.current = true;
    setPublishActionPending(true);
    try {
      const outcome = await runEditorStage({
        eligible: canStageFromEditor(publishActionMode, kind),
        confirm: async () => {
          const ok = await confirmFn(message(EDITOR_MSG.CONFIRM_STAGE));
          // Recheck the live read-only state after the confirm await (Codex
          // P2): switching to Preview only while the dialog is pending must
          // not stage the item.
          return (
            ok &&
            isCurrent() &&
            canStageFromEditor(
              previewOnlyRef.current ? "view" : "edit",
              kind,
            )
          );
        },
        stage: () => stageItem(itemId, kind),
        onStart: () => {
          if (!isCurrent()) {
            return;
          }
          setStageBusy(true);
          setStageDone(false);
          setStageErrorKey(null);
          setStageErrorDetail("");
        },
        onSettled: () => {
          if (isCurrent()) {
            setStageBusy(false);
          }
        },
      });
      if (!isCurrent()) {
        return;
      }
      applyEditorStageOutcome(outcome);
    } finally {
      if (isCurrent()) {
        publishActionLockRef.current = false;
        setPublishActionPending(false);
      }
    }
  }

  /**
   * Remove the open page or asset from staging (#9367, mirrors EditorHost
   * #4916): confirm, then call the sitemanage staging-takedown GET. A
   * failure stays on the host and never claims success.
   */
  async function handleRemoveFromStaging(): Promise<void> {
    if (
      contentId == null ||
      postScheduleRefreshBusy ||
      publishActionPending ||
      publishActionLockRef.current ||
      publishBusy ||
      lifecycleBusy ||
      // Erlang P2 (#9369): a committed revision write whose refresh
      // failed must be retried to completion before Stage-family
      // writes start on the stale session (and before the retry can
      // be tempted to steal this action's lock).
      revisionRefreshError != null ||
      revisionWriteLockRef.current
    ) {
      return;
    }
    const itemId = String(contentId);
    const kind = resolveEditorPublishKind(fieldPayload?.contentType, {
      id: itemId,
    });
    const gen = ++unstageGenRef.current;
    const isCurrent = (): boolean =>
      gen === unstageGenRef.current && activeContentIdRef.current === itemId;
    publishActionLockRef.current = true;
    setPublishActionPending(true);
    try {
      if (!canRemoveFromStagingFromEditor(publishActionMode, kind)) {
        if (isCurrent()) {
          setUnstageDone(false);
          setUnstageErrorDetail("");
          setUnstageErrorKey(EDITOR_MSG.REMOVE_FROM_STAGING_UNAVAILABLE);
        }
        return;
      }
      const confirmFn =
        confirmRemoveFromStaging ?? publishConfirmDialogs.confirm;
      const confirmed = await confirmFn(
        message(EDITOR_MSG.CONFIRM_REMOVE_FROM_STAGING),
      );
      // Recheck mode + item after the confirm await (Codex P2).
      if (
        !confirmed ||
        !isCurrent() ||
        !canRemoveFromStagingFromEditor(
          previewOnlyRef.current ? "view" : "edit",
          kind,
        )
      ) {
        return;
      }
      setUnstageBusy(true);
      setUnstageDone(false);
      setUnstageErrorKey(null);
      setUnstageErrorDetail("");
      try {
        const removed = await removeFromStaging(itemId, kind);
        if (!isCurrent()) {
          return;
        }
        if (!removed) {
          setUnstageErrorKey(EDITOR_MSG.REMOVE_FROM_STAGING_UNAVAILABLE);
          return;
        }
        setUnstageDone(true);
      } catch (err) {
        if (!isCurrent()) {
          return;
        }
        setUnstageErrorDetail(
          formatApiError(err, message(EDITOR_MSG.REMOVE_FROM_STAGING_FAILED)),
        );
        setUnstageErrorKey(EDITOR_MSG.REMOVE_FROM_STAGING_FAILED);
      } finally {
        if (isCurrent()) {
          setUnstageBusy(false);
        }
      }
    } finally {
      if (isCurrent()) {
        publishActionLockRef.current = false;
        setPublishActionPending(false);
      }
    }
  }

  /**
   * Take down (unpublish) the open page or asset (#9367, mirrors EditorHost
   * #4862): list linked pages on the confirm, then call the sitemanage
   * takedown GET (or PUT of the linked-page list when non-empty).
   */
  async function handleTakedown(): Promise<void> {
    if (
      contentId == null ||
      postScheduleRefreshBusy ||
      publishActionPending ||
      publishActionLockRef.current ||
      publishBusy ||
      lifecycleBusy ||
      // Erlang P2 (#9369): a committed revision write whose refresh
      // failed must be retried to completion before Stage-family
      // writes start on the stale session (and before the retry can
      // be tempted to steal this action's lock).
      revisionRefreshError != null ||
      revisionWriteLockRef.current
    ) {
      return;
    }
    const itemId = String(contentId);
    const kind = resolveEditorPublishKind(fieldPayload?.contentType, {
      id: itemId,
    });
    const gen = ++takedownGenRef.current;
    const isCurrent = (): boolean =>
      gen === takedownGenRef.current && activeContentIdRef.current === itemId;
    publishActionLockRef.current = true;
    setPublishActionPending(true);
    try {
      if (!canTakedownFromEditor(publishActionMode, kind)) {
        if (isCurrent()) {
          setTakedownDone(false);
          setTakedownErrorDetail("");
          setTakedownErrorKey(EDITOR_MSG.TAKEDOWN_UNAVAILABLE);
        }
        return;
      }
      const linked = await loadTakedownLinked(itemId);
      // Recheck live item + read-only mode after the linked-page await
      // (Codex P2): switching to Preview only must not open the confirm or
      // take the item down.
      if (
        !isCurrent() ||
        !canTakedownFromEditor(previewOnlyRef.current ? "view" : "edit", kind)
      ) {
        return;
      }
      const confirmFn = confirmTakedown ?? publishConfirmDialogs.confirm;
      const confirmed = await confirmFn(formatEditorTakedownConfirm(linked));
      if (
        !confirmed ||
        !isCurrent() ||
        !canTakedownFromEditor(previewOnlyRef.current ? "view" : "edit", kind)
      ) {
        return;
      }
      setTakedownBusy(true);
      setTakedownDone(false);
      setTakedownErrorKey(null);
      setTakedownErrorDetail("");
      try {
        const takenDown = await takedownItem(itemId, kind, linked);
        if (!isCurrent()) {
          return;
        }
        if (!takenDown) {
          setTakedownErrorKey(EDITOR_MSG.TAKEDOWN_UNAVAILABLE);
          return;
        }
        setTakedownDone(true);
      } catch (err) {
        if (!isCurrent()) {
          return;
        }
        setTakedownErrorDetail(
          formatApiError(err, message(EDITOR_MSG.TAKEDOWN_FAILED)),
        );
        setTakedownErrorKey(EDITOR_MSG.TAKEDOWN_FAILED);
      } finally {
        if (isCurrent()) {
          setTakedownBusy(false);
        }
      }
    } finally {
      if (isCurrent()) {
        publishActionLockRef.current = false;
        setPublishActionPending(false);
      }
    }
  }

  /** Map a force check-in failure onto the EditorHost notice keys (#9369). */
  function forceCheckinErrorKeyFor(reason: ReturnType<typeof editorLockErrorReason>): string {
    if (reason === "forbidden") {
      return EDITOR_MSG.FORCE_CHECKIN_FORBIDDEN;
    }
    if (reason === "not_found") {
      return EDITOR_MSG.FORCE_CHECKIN_NOT_FOUND;
    }
    if (reason === "conflict") {
      return EDITOR_MSG.FORCE_CHECKIN_CONFLICT;
    }
    return EDITOR_MSG.FORCE_CHECKIN_FAILED;
  }

  /** Map a revision restore failure onto the EditorHost notice keys (#9369). */
  function restoreErrorKeyFor(
    reason: ReturnType<typeof editorRevisionErrorReason>,
  ): string {
    if (reason === "forbidden") {
      return EDITOR_MSG.RESTORE_FORBIDDEN;
    }
    if (reason === "not_found") {
      return EDITOR_MSG.RESTORE_NOT_FOUND;
    }
    return EDITOR_MSG.RESTORE_FAILED;
  }

  /**
   * Same-item write serialization for revision restore/promote and force
   * check-in (#9369): publish actions, lifecycle writes, field/override
   * saves (via the callers' busy flags), workflow transitions, and the
   * post-schedule refresh all target the same item, so one in-flight
   * write refuses to start another.
   */
  function revisionWriteBlocked(): boolean {
    return (
      postScheduleRefreshBusy ||
      publishActionPending ||
      publishActionLockRef.current ||
      publishBusy ||
      lifecycleBusy ||
      workflowRunning ||
      // Codex P1 (#9369): a field/override save in flight must finish
      // before a revision write reloads the item underneath it.
      savingFields ||
      savingPageOverrides ||
      // Codex P2 round 4: schedule saves auto-approve server-side, so
      // they serialize with revision writes in both directions.
      scheduleSaving ||
      clearScheduleSaving ||
      // Erlang P2 (#9369): incremental approve/unapprove/remove run
      // server-side approval transitions that can advance the
      // revision and release the checkout, so they serialize with
      // revision writes in both directions.
      incrementalApproveBusy ||
      incrementalUnapproveBusy ||
      incrementalRemoveBusy ||
      // Codex P2 round 5 (#9369): a slot/related mutation rewrites the
      // same relationships a restore/promote replaces, so it serializes
      // with revision writes in both directions.
      slotMutationBusy ||
      slotMutationLockRef.current ||
      // Codex P2 (#9369): a widget-asset promote/detach rewrites the
      // same page relationships and reloads the override document a
      // revision write replaces, so it serializes with revision writes
      // in both directions (the asset handler refuses under the
      // revision lock; this refuses revision writes under it).
      assetActionBusyKey != null ||
      assetActionBusyRef.current ||
      revisionWriteLockRef.current ||
      // A committed revision write whose refresh failed must be retried
      // to completion before any new revision write starts.
      revisionRefreshError != null
    );
  }

  /**
   * Refresh item content/preview/revision state after a revision write
   * (#9369): reload workflow transitions + fields, repaint the overlay
   * and field bar with the restored values, rebase the saved snapshot,
   * reload page Layout/Style overrides from the restored document (so a
   * later override save can never overwrite restored regions/head with
   * the pre-restore working copy), drop every unsaved draft (restore
   * discards them by design — the confirm says so), fetch a fresh
   * revision-pinned preview URL, remount the preview iframe, and refresh
   * the slot canvas. A partially failed refresh (after the write already
   * committed) arms the save-blocking retry state instead of returning
   * to a stale editable session. Returns false when the refresh failed
   * or the item changed mid-flight; callers never claim success on false.
   */
  async function refreshAfterRevisionWrite(
    itemId: string,
    isCurrent: () => boolean,
  ): Promise<boolean> {
    // Invalidate pre-restore page-override reads up front (#9369 Codex P2
    // round 5): a mount read still in flight must never install its
    // pre-restore Layout/Style after this refresh. The reload requirement
    // comes from the live pending/context mirrors, not the render closure
    // (which is null while the initial read is pending — the round-5 bug).
    const overridesWerePending = pageOverridesPendingRef.current;
    pageOverridesGenRef.current += 1;
    // Invalidate pre-restore canvas reads the same way (#9369 Codex P2):
    // the canvas leg below claims a fresh generation, but reads still
    // in flight must drop from this moment, not only once that leg
    // starts fetching.
    canvasGenRef.current += 1;
    if (
      isPageItem &&
      (overridesWerePending || pageOverrideContextRef.current != null)
    ) {
      overridesReloadRequiredRef.current = true;
    }
    const [stateResult, fieldsResult] = await Promise.allSettled([
      loadTransitions(itemId),
      loadFields(itemId),
    ]);
    if (!isCurrent()) {
      return false;
    }
    let refreshed = true;
    if (stateResult.status === "fulfilled") {
      setWorkflowState(stateResult.value);
    } else {
      refreshed = false;
      setWorkflowNoticeRole("alert");
      setWorkflowNotice(message(ASSEMBLY_MSG.WORKFLOW_LOAD_FAILED));
    }
    const fieldsAdopted = fieldsResult.status === "fulfilled";
    if (fieldsAdopted) {
      const payload = fieldsResult.value;
      setFieldPayload(payload);
      setLockInfo((prev) =>
        prev == null
          ? prev
          : { ...prev, checkOutUser: payload.checkoutUser },
      );
      const restoredOverlay = contentOverlayFields(payload, schemaFields);
      const restoredDoc = getPreviewDocument(frameRef.current);
      const restoredBar = fieldBarNode();
      if (restoredDoc != null) {
        restoreOverlayValues(restoredDoc, restoredOverlay);
      }
      if (restoredBar != null) {
        restoreOverlayValues(restoredBar, restoredOverlay);
      }
      fieldBaselineRef.current = snapshotFieldBaseline(itemId, [
        restoredDoc,
        restoredBar,
      ]);
      if (pageOverrideContextRef.current != null) {
        overridesReloadRequiredRef.current = true;
      }
      if (overridesReloadRequiredRef.current) {
        // Own generation for this reload (#9369 round 5): the bump above
        // already invalidated the pre-restore mount read; this reload is
        // the only read that may install the restored document.
        const overridesGen = ++pageOverridesGenRef.current;
        pageOverridesPendingRef.current = true;
        try {
          const context = await loadPageOverrides(Number(itemId));
          if (
            !isCurrent() ||
            overridesGen !== pageOverridesGenRef.current
          ) {
            return false;
          }
          pageOverridesPendingRef.current = false;
          pageOverridesSettledRef.current = true;
          setPageOverridesSettled(true);
          pageOverrideContextRef.current = context;
          // Codex P2 round 3: a reload that yields no context for an
          // item that had one is a refresh failure, not an empty
          // document — Layout/Style must not silently lose its context.
          // The requirement ref stays set so the retry reloads again
          // (Codex P2 round 4) instead of skipping on the cleared state.
          if (context == null) {
            refreshed = false;
          } else {
            overridesReloadRequiredRef.current = false;
          }
          setPageOverrideContext(context);
          const regions = context?.page.body ?? [];
          setPageRegions(regions);
          setPageRegionsBaseline(regions);
          resetLayoutOverrideHistory(regions);
          const css = extractPageCssOverride(context?.page.head);
          setPageCssOverride(css);
          setPageCssOverrideBaseline(css);
          resetStyleOverrideHistory(css);
        } catch {
          if (
            !isCurrent() ||
            overridesGen !== pageOverridesGenRef.current
          ) {
            return false;
          }
          pageOverridesPendingRef.current = false;
          pageOverridesSettledRef.current = true;
          setPageOverridesSettled(true);
          pageOverrideContextRef.current = null;
          refreshed = false;
          setPageOverrideContext(null);
          setPageRegions([]);
          setPageRegionsBaseline([]);
          resetLayoutOverrideHistory([]);
          setPageCssOverride("");
          setPageCssOverrideBaseline("");
          resetStyleOverrideHistory("");
        }
      }
      // Adopt-then-clear (Codex P2 round 3): once the restored payload
      // is adopted, pre-restore drafts are dropped immediately — even
      // when a later refresh leg fails — so no save can submit the old
      // draft against the new revision. The retry state below blocks
      // saves until the refresh completes.
      clearMetadataDraft();
      setFieldErrors({});
      setFieldNotice(null);
      setFieldNoticeRole("status");
      setRichField(null);
      pendingRestoreDraftRef.current = null;
      failedRestoreKeysRef.current = new Set();
      restoreAttemptedRef.current = false;
      clearAutosavedEditorDraft(autosaveStore, itemId);
      setAutosaveNotice(null);
      setAutosaveDiscarded(false);
      setDirtyFieldNames([]);
    } else {
      refreshed = false;
    }
    // Fresh preview URL (Codex P1 round 3): the assembled preview URL is
    // revision-pinned (sys_revision), so remounting the unchanged href
    // would repaint the OLD revision. Fetch the new head's location
    // before the remount tick below.
    if (fieldsAdopted && isCurrent()) {
      // Erlang P2 (#9369): fetch the LIVE template selection, not the
      // template captured when the write started. A switch during the
      // promote confirm window (before any lock is held) must not be
      // overwritten here — and if the selection changes again while
      // this fetch is in flight, the preview effect owns the new
      // template's href, so this continuation must not write at all.
      const liveTemplateId = templateIdRef.current;
      if (liveTemplateId == null) {
        refreshed = false;
      } else {
        // Shared generation (#9369 Codex P2 round 5): bump before fetching
        // so an earlier still-pending preview-effect fetch for this same
        // template is invalidated — its late pre-promotion response must
        // not revert the href installed here.
        const previewGen = ++previewRequestGenRef.current;
        try {
          const loc = await fetchPreview(Number(itemId), liveTemplateId);
          if (!isCurrent()) {
            return false;
          }
          if (
            previewGen !== previewRequestGenRef.current ||
            templateIdRef.current !== liveTemplateId
          ) {
            // Stale response: a newer preview owner (effect for the
            // current selection) holds previewHref; leave it alone and
            // do not fail this refresh on its account.
          } else {
            const href = resolveAssemblerHref(loc.previewUrl);
            if (href == null) {
              refreshed = false;
              setLoading(false);
            } else {
              setPreviewHref(href);
              setLoading(false);
            }
          }
        } catch {
          if (!isCurrent()) {
            return false;
          }
          if (
            previewGen === previewRequestGenRef.current &&
            templateIdRef.current === liveTemplateId
          ) {
            refreshed = false;
            setLoading(false);
          }
        }
      }
    }
    if (!refreshed) {
      if (isCurrent()) {
        setRevisionRefreshError(
          message(ASSEMBLY_MSG.PAGE_STATE_REFRESH_FAILED),
        );
      }
      return false;
    }
    if (!isCurrent()) {
      return false;
    }
    setPreviewReloadTick((tick) => tick + 1);
    // Canvas leg (#9369 Codex P2 x2): fetch with the LIVE template
    // selection (a switch during the promote confirm must not leave
    // the slot canvas on the pre-switch template while the preview
    // leg above already uses the live one), and propagate failure:
    // a rejected canvas reload is a partially-failed refresh, so it
    // arms/retains the revisionRefreshError retry state instead of
    // reporting success over an empty canvas. The retry re-runs this
    // whole refresh, including this leg.
    const liveCanvasTemplateId = templateIdRef.current;
    if (liveCanvasTemplateId == null) {
      setRevisionRefreshError(
        message(ASSEMBLY_MSG.PAGE_STATE_REFRESH_FAILED),
      );
      return false;
    }
    const canvasRefreshed = await applyCanvasRefresh(
      true,
      isCurrent,
      liveCanvasTemplateId,
    );
    if (!canvasRefreshed) {
      if (isCurrent()) {
        setRevisionRefreshError(
          message(ASSEMBLY_MSG.PAGE_STATE_REFRESH_FAILED),
        );
      }
      return false;
    }
    if (!isCurrent()) {
      return false;
    }
    setRevisionRefreshError(null);
    return true;
  }

  /**
   * Refresh-only retry after a partial post-restore refresh (#9369
   * Codex P2 round 3): re-runs {@link refreshAfterRevisionWrite} under
   * the same locks without repeating the revision write. Success
   * clears the retry error, closes the restore panel, and announces
   * the restore — exactly like the first-attempt success path.
   */
  async function handleRetryRevisionRefresh(): Promise<void> {
    // Erlang P2 (#9369): refuse while ANY competing same-item action
    // owns the shared locks or is busy — acquiring here would
    // overwrite that action's publishActionLockRef and its finally
    // would release the competitor's lock mid-flight. The only
    // revisionWriteBlocked() condition this retry deliberately
    // ignores is revisionRefreshError itself (the state it recovers).
    if (
      contentId == null ||
      revisionRefreshBusy ||
      publishActionPending ||
      publishActionLockRef.current ||
      revisionWriteLockRef.current ||
      publishBusy ||
      lifecycleBusy ||
      workflowRunning ||
      postScheduleRefreshBusy ||
      savingFields ||
      savingPageOverrides ||
      scheduleSaving ||
      clearScheduleSaving ||
      stageBusy ||
      unstageBusy ||
      takedownBusy ||
      incrementalApproveBusy ||
      incrementalUnapproveBusy ||
      incrementalRemoveBusy ||
      slotMutationBusy ||
      slotMutationLockRef.current ||
      // Codex P2 (#9369): the retry is a revision refresh, so it must
      // also refuse underneath an in-flight widget-asset scope change.
      assetActionBusyKey != null ||
      assetActionBusyRef.current
    ) {
      return;
    }
    const itemId = String(contentId);
    const gen = ++restoreGenRef.current;
    const isCurrent = (): boolean =>
      gen === restoreGenRef.current && activeContentIdRef.current === itemId;
    publishActionLockRef.current = true;
    revisionWriteLockRef.current = true;
    setPublishActionPending(true);
    setRevisionRefreshBusy(true);
    try {
      if (await refreshAfterRevisionWrite(itemId, isCurrent)) {
        if (isCurrent()) {
          setRestoreDone(true);
          setRestoreErrorKey(null);
          setRestoreErrorDetail("");
          setRestoreOpen(false);
        }
      }
    } finally {
      if (isCurrent()) {
        publishActionLockRef.current = false;
        revisionWriteLockRef.current = false;
        setPublishActionPending(false);
        setRevisionRefreshBusy(false);
      }
    }
  }

  /**
   * Open/close the revision restore panel (#9369, mirrors EditorHost):
   * opening loads the revision list through the compare loader seam
   * ({@code loadRevisions}) and preselects via {@link restoreOpenSelection};
   * a stale completion for a previous item/request is dropped.
   */
  async function handleRestoreOpen(): Promise<void> {
    if (contentId == null || !showRestore || revisionWriteBlocked()) {
      return;
    }
    const itemId = String(contentId);
    const wasOpen = restoreOpen;
    setRestoreOpen((prev) => !prev);
    setRestoreLoadErrorKey(null);
    setRestoreErrorKey(null);
    setRestoreErrorDetail("");
    setRestoreDone(false);
    if (wasOpen) {
      return;
    }
    const gen = ++restoreGenRef.current;
    const isCurrent = (): boolean =>
      gen === restoreGenRef.current && activeContentIdRef.current === itemId;
    setRestoreBusy(true);
    try {
      const summary = await loadRevisions(contentId);
      if (!isCurrent()) {
        return;
      }
      const selection = restoreOpenSelection(summary);
      setRestoreRevisions(selection.revisions);
      setRestoreRestorable(selection.restorable);
      setRestoreSelected(selection.selected);
    } catch (err) {
      if (!isCurrent() || isSessionRedirectError(err)) {
        return;
      }
      setRestoreLoadErrorKey(EDITOR_MSG.RESTORE_LOAD_FAILED);
      setRestoreRevisions([]);
      setRestoreRestorable(false);
      setRestoreSelected("");
    } finally {
      if (isCurrent()) {
        setRestoreBusy(false);
      }
    }
  }

  /**
   * Restore the selected prior revision (#9369, mirrors EditorHost):
   * in-app confirm (names the revision; the copy warns unsaved edits are
   * lost), then restoreRevision, then a full content/preview refresh.
   * The panel closes on success with the restored notice staying in the
   * session bar; failures stay on the panel and never claim success.
   */
  async function handleRestoreConfirm(): Promise<void> {
    if (contentId == null || revisionWriteBlocked()) {
      return;
    }
    if (!canRestoreFromEditor(previewOnlyRef.current ? "view" : "edit")) {
      setRestoreErrorKey(EDITOR_MSG.RESTORE_UNAVAILABLE);
      setRestoreErrorDetail("");
      return;
    }
    const revId = parseRevisionId(restoreSelected);
    if (revId == null || !restoreRestorable) {
      setRestoreErrorKey(EDITOR_MSG.RESTORE_FAILED);
      setRestoreErrorDetail("");
      return;
    }
    const selectedRev = restoreRevisions.find((rev) => rev.revId === revId);
    if (!selectedRev) {
      setRestoreErrorKey(EDITOR_MSG.RESTORE_FAILED);
      setRestoreErrorDetail("");
      return;
    }
    const itemId = String(contentId);
    const gen = ++restoreGenRef.current;
    const isCurrent = (): boolean =>
      gen === restoreGenRef.current && activeContentIdRef.current === itemId;
    const confirmFn = confirmRestore ?? publishConfirmDialogs.confirm;
    publishActionLockRef.current = true;
    revisionWriteLockRef.current = true;
    setPublishActionPending(true);
    try {
      const body = restoreRevisionConfirmBody(
        summarizeRevisionRow(selectedRev),
        fieldPayload?.name ?? "",
      );
      const confirmed = await confirmFn(
        `${message(EDITOR_MSG.RESTORE_CONFIRM)} ${body}`,
      );
      if (
        !confirmed ||
        !isCurrent() ||
        !canRestoreFromEditor(previewOnlyRef.current ? "view" : "edit")
      ) {
        return;
      }
      setRestoreBusy(true);
      setRestoreErrorKey(null);
      setRestoreErrorDetail("");
      setRestoreDone(false);
      try {
        await restoreRevision(itemId, revId);
        if (!isCurrent()) {
          return;
        }
        if (!(await refreshAfterRevisionWrite(itemId, isCurrent))) {
          if (isCurrent()) {
            setRestoreErrorKey(EDITOR_MSG.RESTORE_FAILED);
            setRestoreErrorDetail(
              formatApiError(
                new Error(message(ASSEMBLY_MSG.PAGE_STATE_REFRESH_FAILED)),
                message(EDITOR_MSG.RESTORE_FAILED),
              ),
            );
          }
          return;
        }
        setRestoreDone(true);
        setRestoreOpen(false);
      } catch (err) {
        if (!isCurrent() || isSessionRedirectError(err)) {
          return;
        }
        const reason = editorRevisionErrorReason(err);
        const errorKey = restoreErrorKeyFor(reason);
        setRestoreErrorKey(errorKey);
        setRestoreErrorDetail(
          formatApiError(err, message(errorKey)),
        );
      } finally {
        if (isCurrent()) {
          setRestoreBusy(false);
        }
      }
    } finally {
      if (isCurrent()) {
        publishActionLockRef.current = false;
        revisionWriteLockRef.current = false;
        setPublishActionPending(false);
      }
    }
  }

  /**
   * Locked promote seam for the shared {@link PromoteForm} (#9369): holds
   * the shared publish-action lock (and restore busy) for the whole
   * restoreRevision flight so Stage/lifecycle/force writes cannot race
   * the promote, and refuses to start while another write is in flight.
   * PromoteForm invokes its latest {@code promoteRevision} callback after
   * the confirm await (#9369 Codex P2), so the {@code revisionWriteBlocked}
   * check below reads this render's busy state — a save started during
   * confirmation blocks the promote, and a save that finished during
   * confirmation no longer falsely blocks it.
   * The lock releases only for the captured epoch, so a stale completion
   * after an item switch never clears a newer action's lock.
   */
  async function handlePromoteRevision(
    itemId: string,
    revId: number,
  ): Promise<void> {
    // Codex P1 (#9369): the form's confirm may resolve after the author
    // navigated away or switched to Preview only (form unmounted, item
    // mirror stale). Validate the live item + mode BEFORE acquiring any
    // lock or writing, so a stale promote can neither write the previous
    // item nor leak the shared lock.
    if (
      activeContentIdRef.current !== itemId ||
      previewOnlyRef.current ||
      revisionWriteBlocked()
    ) {
      throw new Error(message(EDITOR_MSG.RESTORE_UNAVAILABLE));
    }
    const gen = ++restoreGenRef.current;
    const isCurrent = (): boolean =>
      gen === restoreGenRef.current && activeContentIdRef.current === itemId;
    publishActionLockRef.current = true;
    revisionWriteLockRef.current = true;
    setPublishActionPending(true);
    setRestoreBusy(true);
    try {
      await restoreRevision(itemId, revId);
      if (!isCurrent()) {
        return;
      }
      // Host-owned refresh (Codex P2 round 2): the refresh runs inside
      // this flight, not in the form's onPromoted continuation, so an
      // unmount mid-promotion (Preview only switch) cannot strand stale
      // fields/drafts over the newly promoted server revision.
      if (!(await refreshAfterRevisionWrite(itemId, isCurrent))) {
        throw new Error(message(ASSEMBLY_MSG.PAGE_STATE_REFRESH_FAILED));
      }
      if (isCurrent()) {
        setRestoreDone(true);
      }
    } finally {
      if (isCurrent()) {
        publishActionLockRef.current = false;
        revisionWriteLockRef.current = false;
        setPublishActionPending(false);
        setRestoreBusy(false);
      }
    }
  }

  /** Stable PromoteForm revision loader over the numeric compare seam (#9369). */
  const promoteLoadRevisions = useCallback(
    (itemId: string) => loadRevisions(Number(itemId)),
    [loadRevisions],
  );

  /**
   * Force check-in another user's checkout (#9369, mirrors EditorHost):
   * permission-gated by {@link canForceCheckInFromEditor}, confirmed
   * through the in-app dialog naming the lock owner (never native
   * confirm), then {@code forceCheckIn/{id}}. Success clears the lock
   * owner locally so the button hides; unsaved drafts are untouched
   * (force check-in only releases the lock — the next checkout/reload
   * owns the content). Failures stay on the host in an alert region.
   */
  async function handleForceCheckin(): Promise<void> {
    if (contentId == null || revisionWriteBlocked()) {
      return;
    }
    const itemId = String(contentId);
    const owner = checkoutOwner;
    const sessionUser = (lockInfo?.currentUser ?? "").trim();
    if (
      !canForceCheckInFromEditor(
        previewOnlyRef.current ? "view" : "edit",
        owner,
        sessionUser,
      )
    ) {
      return;
    }
    const gen = ++forceCheckinGenRef.current;
    const isCurrent = (): boolean =>
      gen === forceCheckinGenRef.current &&
      activeContentIdRef.current === itemId;
    const confirmFn = confirmForceCheckin ?? publishConfirmDialogs.confirm;
    publishActionLockRef.current = true;
    revisionWriteLockRef.current = true;
    setPublishActionPending(true);
    try {
      const confirmed = await confirmFn(
        formatLockOwnerNotice(message(EDITOR_MSG.CONFIRM_FORCE_CHECKIN), owner),
      );
      if (
        !confirmed ||
        !isCurrent() ||
        !canForceCheckInFromEditor(
          previewOnlyRef.current ? "view" : "edit",
          checkoutOwner,
          sessionUser,
        )
      ) {
        return;
      }
      setForceCheckinBusy(true);
      setForceCheckinDone(false);
      setForceCheckinErrorKey(null);
      setForceCheckinErrorDetail("");
      try {
        await forceCheckin(itemId);
        if (!isCurrent()) {
          return;
        }
        setLockInfo((prev) =>
          prev == null ? prev : { ...prev, checkOutUser: "" },
        );
        setFieldPayload((prev) =>
          prev ? { ...prev, checkoutUser: "" } : prev,
        );
        setForceCheckinDone(true);
      } catch (err) {
        if (!isCurrent() || isSessionRedirectError(err)) {
          return;
        }
        const reason = editorLockErrorReason(err);
        const errorKey = forceCheckinErrorKeyFor(reason);
        setForceCheckinErrorKey(errorKey);
        setForceCheckinErrorDetail(
          formatApiError(err, message(errorKey)),
        );
      } finally {
        if (isCurrent()) {
          setForceCheckinBusy(false);
        }
      }
    } finally {
      if (isCurrent()) {
        publishActionLockRef.current = false;
        revisionWriteLockRef.current = false;
        setPublishActionPending(false);
      }
    }
  }

  /**
   * Quick Approve/Reject bar (#9321, mirrors EditorHost #6483). Opens the
   * comment confirm for the resolved allowlisted trigger; an assignee-gated
   * trigger carries the typed comment into the panel-assignee dialog
   * instead of running here.
   */
  function handleOpenApproveReject(
    action: EditorApproveRejectAction,
    trigger: string,
  ): void {
    if (
      contentId == null ||
      previewOnly ||
      approveRejectBusy ||
      workflowRunning ||
      savingFields ||
      workflowAssigneeDialog != null ||
      publishOpen ||
      incrementalApproveOpen ||
      incrementalUnapproveOpen ||
      incrementalRemoveOpen
    ) {
      return;
    }
    setApproveRejectDone(null);
    setApproveRejectError(null);
    setApproveRejectComment("");
    setApproveReject({ action, trigger });
  }

  function handleCancelApproveReject(): void {
    if (approveRejectBusy) {
      return;
    }
    setApproveReject(null);
    setApproveRejectComment("");
    setApproveRejectError(null);
  }

  async function handleConfirmApproveReject(): Promise<void> {
    const current = approveReject;
    if (
      contentId == null ||
      current == null ||
      approveRejectBusy ||
      workflowRunning ||
      postScheduleRefreshBusy ||
      previewOnly
    ) {
      return;
    }
    const gate = canRunEditorTransition({
      mode: "edit",
      trigger: current.trigger,
      allowed: transitionTriggers,
      comment: approveRejectComment,
      commentRequiredTriggers: effectiveCommentRequiredTriggers,
    });
    if (!gate.ok) {
      setApproveRejectDone(null);
      setApproveRejectError(message(workflowGateErrorKey(gate.reason)));
      return;
    }
    if (
      triggerRequiresAssignees(current.trigger, assigneeRequiredTriggers)
    ) {
      setWorkflowComment(approveRejectComment);
      setApproveReject(null);
      setApproveRejectComment("");
      setApproveRejectError(null);
      setWorkflowAssigneeError(null);
      setWorkflowNotice(null);
      setWorkflowNoticeRole("status");
      setWorkflowAssigneeDialog(current.trigger);
      return;
    }
    const itemId = String(contentId);
    const gen = ++approveRejectWriteGenRef.current;
    const isCurrentWrite = (): boolean =>
      gen === approveRejectWriteGenRef.current &&
      activeContentIdRef.current === itemId;
    setApproveRejectBusy(true);
    setApproveRejectDone(null);
    setApproveRejectError(null);
    const comment = approveRejectComment.trim();
    try {
      const outcome = await executeWorkflowTransition(
        current.trigger,
        comment.length > 0 ? comment : undefined,
        [],
      );
      if (!isCurrentWrite()) {
        return;
      }
      if (outcome.status === "error") {
        setApproveRejectError(outcome.error);
      } else if (outcome.status === "ok") {
        // Committed: close the confirm (refresh failures surface through
        // the schedule-refresh retry banner, never a duplicate write).
        setApproveReject(null);
        setApproveRejectComment("");
        setApproveRejectDone(current.action);
      }
    } finally {
      if (isCurrentWrite()) {
        setApproveRejectBusy(false);
      }
    }
  }

  function handleOpenIncrementalApprove(): void {
    if (
      contentId == null ||
      previewOnly ||
      // Erlang P2 (#9369): incremental writes honor the same
      // exclusion as revision writes (locks, publish-action
      // pending, refresh-retry state) in both directions.
      revisionWriteBlocked() ||
      workflowRunning ||
      postScheduleRefreshBusy ||
      savingFields ||
      workflowAssigneeDialog != null ||
      approveReject != null ||
      publishOpen ||
      incrementalUnapproveOpen ||
      incrementalRemoveOpen
    ) {
      return;
    }
    setIncrementalApproveError(null);
    setIncrementalApproveOpen(true);
  }

  async function handleConfirmIncrementalApprove(): Promise<void> {
    if (
      contentId == null ||
      incrementalApproveBusy ||
      // Erlang P2 (#9369): a dialog opened before a restore/promote
      // started must not approve underneath it (or under a failed
      // refresh awaiting retry).
      revisionWriteBlocked() ||
      workflowRunning ||
      postScheduleRefreshBusy ||
      previewOnly
    ) {
      return;
    }
    const itemId = String(contentId);
    const gen = ++incrementalApproveGenRef.current;
    const isCurrentItem = (): boolean =>
      gen === incrementalApproveGenRef.current &&
      activeContentIdRef.current === itemId;
    const kind = resolveEditorPublishKind(fieldPayload?.contentType, {
      id: itemId,
    });
    setIncrementalApproveBusy(true);
    setIncrementalApproveError(null);
    try {
      if (!editorItemCanJoinIncrementalQueue(itemId, kind)) {
        setIncrementalApproveError(
          message(EDITOR_MSG.APPROVE_INCREMENTAL_UNAVAILABLE),
        );
        return;
      }
      const accepted = await approveIncremental(itemId, kind);
      if (!isCurrentItem()) {
        return;
      }
      if (!accepted) {
        setIncrementalApproveError(
          message(EDITOR_MSG.APPROVE_INCREMENTAL_UNAVAILABLE),
        );
        return;
      }
      // Backend approve runs performApproveTransition, which can check in
      // and advance the item (#9321 Codex P2): refresh workflow/checkout/
      // revision and keep unsaved drafts. The write is already committed,
      // so the confirm closes even if the refresh fails (the refresh
      // banner offers a read-only retry; a retry here would re-approve).
      await refreshWorkflowAndCheckout(itemId, isCurrentItem);
      if (!isCurrentItem()) {
        return;
      }
      setIncrementalApproveOpen(false);
      setIncrementalApproved(true);
      setIncrementalUnapproved(false);
      setIncrementalRemoved(false);
    } catch (err) {
      if (!isCurrentItem() || isSessionRedirectError(err)) {
        return;
      }
      setIncrementalApproveError(
        editorIncrementalApproveFailureMessage(err) ||
          message(EDITOR_MSG.APPROVE_INCREMENTAL_FAILED),
      );
    } finally {
      if (isCurrentItem()) {
        setIncrementalApproveBusy(false);
      }
    }
  }

  function handleOpenIncrementalUnapprove(): void {
    if (
      contentId == null ||
      previewOnly ||
      revisionWriteBlocked() ||
      workflowRunning ||
      postScheduleRefreshBusy ||
      savingFields ||
      workflowAssigneeDialog != null ||
      approveReject != null ||
      publishOpen ||
      incrementalApproveOpen ||
      incrementalRemoveOpen
    ) {
      return;
    }
    setIncrementalUnapproveError(null);
    setIncrementalUnapproveOpen(true);
  }

  async function handleConfirmIncrementalUnapprove(): Promise<void> {
    if (
      contentId == null ||
      incrementalUnapproveBusy ||
      revisionWriteBlocked() ||
      workflowRunning ||
      postScheduleRefreshBusy ||
      previewOnly
    ) {
      return;
    }
    const itemId = String(contentId);
    const gen = ++incrementalUnapproveGenRef.current;
    const isCurrentItem = (): boolean =>
      gen === incrementalUnapproveGenRef.current &&
      activeContentIdRef.current === itemId;
    const kind = resolveEditorPublishKind(fieldPayload?.contentType, {
      id: itemId,
    });
    setIncrementalUnapproveBusy(true);
    setIncrementalUnapproveError(null);
    try {
      if (!editorItemCanJoinIncrementalQueue(itemId, kind)) {
        setIncrementalUnapproveError(
          message(EDITOR_MSG.UNAPPROVE_INCREMENTAL_UNAVAILABLE),
        );
        return;
      }
      const accepted = await unapproveIncremental(itemId, kind);
      if (!isCurrentItem()) {
        return;
      }
      if (!accepted) {
        setIncrementalUnapproveError(
          message(EDITOR_MSG.UNAPPROVE_INCREMENTAL_UNAVAILABLE),
        );
        return;
      }
      // Backend unapprove runs a Reject transition (#9321 Codex P2):
      // refresh workflow/checkout/revision and keep unsaved drafts. The
      // write is committed, so close the confirm even if refresh fails.
      await refreshWorkflowAndCheckout(itemId, isCurrentItem);
      if (!isCurrentItem()) {
        return;
      }
      setIncrementalUnapproveOpen(false);
      setIncrementalApproved(false);
      setIncrementalUnapproved(true);
      setIncrementalRemoved(false);
    } catch (err) {
      if (!isCurrentItem() || isSessionRedirectError(err)) {
        return;
      }
      setIncrementalUnapproveError(
        editorIncrementalUnapproveFailureMessage(err) ||
          message(EDITOR_MSG.UNAPPROVE_INCREMENTAL_FAILED),
      );
    } finally {
      if (isCurrentItem()) {
        setIncrementalUnapproveBusy(false);
      }
    }
  }

  function handleOpenIncrementalRemove(): void {
    if (
      contentId == null ||
      previewOnly ||
      revisionWriteBlocked() ||
      workflowRunning ||
      postScheduleRefreshBusy ||
      savingFields ||
      workflowAssigneeDialog != null ||
      approveReject != null ||
      publishOpen ||
      incrementalApproveOpen ||
      incrementalUnapproveOpen
    ) {
      return;
    }
    setIncrementalRemoveError(null);
    setIncrementalRemoveOpen(true);
  }

  async function handleConfirmIncrementalRemove(): Promise<void> {
    if (
      contentId == null ||
      incrementalRemoveBusy ||
      revisionWriteBlocked() ||
      workflowRunning ||
      postScheduleRefreshBusy ||
      previewOnly
    ) {
      return;
    }
    const itemId = String(contentId);
    const gen = ++incrementalRemoveGenRef.current;
    const isCurrentItem = (): boolean =>
      gen === incrementalRemoveGenRef.current &&
      activeContentIdRef.current === itemId;
    const kind = resolveEditorPublishKind(fieldPayload?.contentType, {
      id: itemId,
    });
    setIncrementalRemoveBusy(true);
    setIncrementalRemoveError(null);
    try {
      if (!editorItemCanJoinIncrementalQueue(itemId, kind)) {
        setIncrementalRemoveError(
          message(EDITOR_MSG.REMOVE_INCREMENTAL_UNAVAILABLE),
        );
        return;
      }
      const accepted = await removeIncremental(itemId, kind);
      if (!isCurrentItem()) {
        return;
      }
      if (!accepted) {
        setIncrementalRemoveError(
          message(EDITOR_MSG.REMOVE_INCREMENTAL_UNAVAILABLE),
        );
        return;
      }
      setIncrementalRemoveOpen(false);
      setIncrementalApproved(false);
      setIncrementalUnapproved(false);
      setIncrementalRemoved(true);
    } catch (err) {
      if (!isCurrentItem() || isSessionRedirectError(err)) {
        return;
      }
      setIncrementalRemoveError(
        editorIncrementalRemoveFailureMessage(err) ||
          message(EDITOR_MSG.REMOVE_INCREMENTAL_FAILED),
      );
    } finally {
      if (isCurrentItem()) {
        setIncrementalRemoveBusy(false);
      }
    }
  }

  async function runSlotAction(name: string): Promise<void> {
    setSlotNotice(null);
    try {
      // Serialized with revision writes (#9369 Codex P2 round 5): the whole
      // dispatch (picker + relationship write + canvas refresh) holds the
      // slot lock, and refuses to start — or to write after a picker that
      // resolves late — while a restore/promote owns the item. The seam
      // wrappers below re-assert at the actual write moment inside
      // dispatchAction for write paths reached mid-flight.
      await runSerializedSlotMutation(async () => {
        const guardedSlotSeam = <Args extends unknown[], Result>(
          seam: (...args: Args) => Promise<Result>,
        ): ((...args: Args) => Promise<Result>) =>
          async (...args: Args) => {
            // This dispatch already holds the slot lock, so only the
            // revision-ownership half of the guard applies here.
            if (revisionWriteOwnsItem()) {
              throw new Error(
                "Slot changes are unavailable while a revision change is in progress.",
              );
            }
            return seam(...args);
          };
        const result = await dispatchAction(
          { name, label: name, url: "", sortRank: 0, menuType: "MENUITEM" },
          {
            item: null,
            slot: slotCtx,
            addToSlot: guardedSlotSeam(addToSlot),
            removeSlotRel: guardedSlotSeam(removeSlotRel),
            moveSlotRel: guardedSlotSeam(moveSlotRel),
            changeSlotTemplate: guardedSlotSeam(changeSlotTemplate),
            createItem,
            openWindow,
            pickSlotDependent,
            pickSlotCreate,
            pickSlotTemplateSlot,
            confirm: confirmSlotViaDialog,
          },
        );
        if (result.messageKey) {
          setSlotNotice(message(result.messageKey));
        }
        if (result.refresh) {
          await refreshCanvas();
        }
      });
    } catch {
      setSlotNotice(message(ASSEMBLY_MSG.SLOT_FAILED));
    }
  }

  async function handleSaveFields(): Promise<void> {
    if (
      contentId == null ||
      fieldPayload == null ||
      postScheduleRefreshBusy ||
      scheduleRefreshError != null ||
      // Codex P2 (#9369 round 3): saves stay blocked until a partial
      // post-restore refresh is retried to completion.
      revisionRefreshError != null ||
      lifecycleBusy ||
      // Codex P1 (#9369): never save underneath a revision write — the
      // restore refresh would discard (or be overwritten by) this save.
      revisionWriteLockRef.current
    ) {
      return;
    }
    setFieldNotice(null);
    setFieldNoticeRole("status");
    const ownerId = String(contentId);
    const doc = getPreviewDocument(frameRef.current);
    const bar = fieldBarNode();
    const visibleEdits = collectVisibleFieldEdits(
      doc,
      bar,
      ownerId,
      overlayFields,
    );
    const validation = validateFieldEdits(
      overlayFields,
      visibleEdits,
      fieldBaselineRef.current,
    );
    const metadataIssues = validateMetadataDraft(
      metadataRowsRef.current,
      metadataDraftRef.current,
    );
    if (validation.hasErrors || metadataIssues.length > 0) {
      const errors = buildFieldSaveErrors(overlayFields, validation);
      const metadataErrors = metadataValidationErrors(metadataIssues);
      Object.assign(errors, metadataErrors);
      restoreRefusedFieldEdits(doc, bar, overlayFields, validation);
      setFieldErrors(errors);
      markAssemblyFieldErrors(doc, errors);
      markAssemblyFieldErrors(bar, errors);
      setFieldNotice(
        validation.hasErrors
          ? pickFieldSaveNotice(overlayFields, validation)
          : (Object.values(metadataErrors)[0] ?? null),
      );
      setFieldNoticeRole("alert");
      syncSessionDraft();
      return;
    }
    setFieldErrors({});
    setSavingFields(true);
    const edits = changedOverlayEdits(visibleEdits, fieldBaselineRef.current);
    // Metadata panel edits join the same itemmanagement fields PUT; a
    // metadata row edit wins over the mirrored field-bar value for that name.
    const metadataEdits = metadataFieldEdits(
      contentId,
      metadataRowsRef.current,
      metadataDraftRef.current,
    );
    const editsByName = new Map(edits.map((edit) => [edit.name, edit]));
    for (const edit of metadataEdits) {
      editsByName.set(edit.name, edit);
    }
    const mergedEdits = [...editsByName.values()];
    try {
      const saved = await persistOverlayEdits({
        ownerId,
        ownerPayload: fieldPayload,
        edits: mergedEdits,
        loadFields,
        saveFields,
        checkout,
      });
      setFieldPayload(saved);
      clearMetadataDraft();
      setFieldErrors({});
      setFieldNoticeRole("status");
      setFieldNotice(message(ASSEMBLY_MSG.FIELD_SAVED));
      // Unresolved restored values (not yet applicable, e.g. catalog
      // unavailable) survive a successful save of other fields: keep
      // them armed and stored instead of silently discarding them.
      const pendingBeforeSave = pendingRestoreDraftRef.current;
      const unresolved: Record<string, string> = {};
      if (pendingBeforeSave != null) {
        for (const key of failedRestoreKeysRef.current) {
          if (pendingBeforeSave[key] !== undefined) {
            unresolved[key] = pendingBeforeSave[key];
          }
        }
      }
      if (Object.keys(unresolved).length > 0) {
        pendingRestoreDraftRef.current = unresolved;
        writeAutosavedEditorDraft(
          autosaveStore,
          ownerId,
          unresolved,
          saved.revision ?? null,
        );
      } else {
        clearAutosavedEditorDraft(autosaveStore, ownerId);
        pendingRestoreDraftRef.current = null;
        failedRestoreKeysRef.current = new Set();
        restoreAttemptedRef.current = false;
      }
      setDirtyFieldNames([]);
      setAutosaveNotice(null);
      setAutosaveDiscarded(false);
      // A completed save closes the toolbar; the author reselects to format more.
      setRichField(null);
      const savedOverlay = contentOverlayFields(saved, schemaFields);
      const savedDoc = getPreviewDocument(frameRef.current);
      if (savedDoc != null) {
        const hits = applyFieldOverlay(savedDoc, savedOverlay, ownerId);
        restoreOverlayValues(savedDoc, savedOverlay);
        setInlineFieldNames([...new Set(hits.map((hit) => hit.name))]);
      }
      const savedBar = fieldBarNode();
      if (savedBar != null) {
        restoreOverlayValues(savedBar, savedOverlay);
      }
      fieldBaselineRef.current = snapshotFieldBaseline(ownerId, [
        savedDoc,
        savedBar,
      ]);
    } catch (err) {
      const failedDoc = getPreviewDocument(frameRef.current);
      if (failedDoc != null) {
        restoreOverlayValues(failedDoc, overlayFields);
      }
      const failedBar = fieldBarNode();
      if (failedBar != null) {
        restoreOverlayValues(failedBar, overlayFields);
      }
      fieldBaselineRef.current = snapshotFieldBaseline(ownerId, [
        failedDoc,
        failedBar,
      ]);
      setFieldErrors({});
      clearMetadataDraft();
      setDirtyFieldNames([]);
      setAutosaveNotice(null);
      pendingRestoreDraftRef.current = null;
      failedRestoreKeysRef.current = new Set();
      restoreAttemptedRef.current = false;
      setFieldNoticeRole("alert");
      setFieldNotice(
        message(
          assemblySaveErrorReason(err) === "stale"
            ? ASSEMBLY_MSG.FIELD_SAVE_STALE
            : ASSEMBLY_MSG.FIELD_SAVE_FAILED,
        ),
      );
    } finally {
      setSavingFields(false);
    }
  }

  /**
   * Discard support (T013): restore every painted value to the loaded
   * baseline, drop the autosave draft, and close the rich toolbar. Shared
   * by the session bar Discard button in every mode.
   */
  /**
   * Freshest override context before a scoped save (#8967 P1 / #9052):
   * re-loads the override document so locked template regions and fresh
   * widget assets always win and working-only regions are dropped. A
   * failed re-load aborts the save — the scoped PUT never carries stale
   * locked-region work.
   */
  async function freshOverrideContextForSave(
    forContentId: number | null = contentId,
  ): Promise<PageOverrideContext | null> {
    if (forContentId == null) {
      return null;
    }
    try {
      return await loadPageOverrides(forContentId);
    } catch {
      return null;
    }
  }

  /**
   * The Pages PUT checks the page in server-side
   * ({@code PageAdaptor.createNewPage}), so an override save while
   * Content edits are unsaved would release the checkout under them
   * (Codex P1). Refuse with the panel notice, mirroring the check-in
   * dirty guard; the author saves or discards Content work first.
   */
  function overrideSaveBlockedByContentDirty(
    setNoticeRole: (role: "status" | "alert") => void,
    setNotice: (notice: string | null) => void,
  ): boolean {
    if (syncSessionDraft().length === 0) {
      return false;
    }
    setNoticeRole("alert");
    setNotice(message(ASSEMBLY_MSG.OVERRIDE_SAVE_CONTENT_DIRTY));
    return true;
  }

  /**
   * Persist Layout region overrides (T014 / scoped contract #9052):
   * re-fetch the current override document, merge the working regions
   * onto it (fresh locked regions win), and PUT only {@code body} to
   * {@code /pages/{id}/layout-style-overrides} — server-owned metadata
   * and head content stay untouched. The server re-enforces the
   * locked-region gate and returns the saved override document, which
   * becomes the new baseline; unsaved Style work is untouched. The save
   * refreshes the page lock state.
   */
  async function handleSaveLayoutOverrides(): Promise<void> {
    if (
      contentId == null ||
      pageOverrideContext == null ||
      savingPageOverrides ||
      lifecycleBusy ||
      revisionRefreshError != null ||
      // Codex P1 (#9369): never PUT overrides underneath a revision
      // write — the restore refresh reloads the override document.
      revisionWriteLockRef.current ||
      !layoutOverridesDirty
    ) {
      return;
    }
    if (
      overrideSaveBlockedByContentDirty(
        setLayoutOverrideNoticeRole,
        setLayoutOverrideNotice,
      )
    ) {
      return;
    }
    setSavingPageOverrides(true);
    setLayoutOverrideNotice(null);
    try {
      const base = await freshOverrideContextForSave();
      if (base == null) {
        setLayoutOverrideNoticeRole("alert");
        setLayoutOverrideNotice(message(ASSEMBLY_MSG.LAYOUT_OVERRIDE_FAILED));
        return;
      }
      // Content may have become dirty during the fresh load; the PUT
      // still must not check in underneath it (Codex P1 round 3).
      if (
        overrideSaveBlockedByContentDirty(
          setLayoutOverrideNoticeRole,
          setLayoutOverrideNotice,
        )
      ) {
        return;
      }
      const body = mergeWorkingPageRegions(
        base.page.body ?? [],
        pageRegions,
        pageRegionsBaseline,
      );
      const saved = await savePageOverrides(contentId, { body });
      const regions = Array.isArray(saved.body) ? saved.body : body;
      setPageOverrideContext({ ...base, page: saved });
      setPageRegions(regions);
      setPageRegionsBaseline(regions);
      // Saved state starts a fresh undo epoch (#9244, design peer):
      // undo must never resurrect the pre-save working copy.
      resetLayoutOverrideHistory(regions);
      const savedCss = extractPageCssOverride(saved.head);
      setPageCssOverrideBaseline(savedCss);
      // Clean Style work adopts the saved baseline too; unsaved CSS
      // edits keep their working text (Codex P2).
      if (!styleOverridesDirty) {
        setPageCssOverride(savedCss);
        resetStyleOverrideHistory(savedCss);
      }
      setLayoutOverrideNoticeRole("status");
      setLayoutOverrideNotice(message(ASSEMBLY_MSG.LAYOUT_OVERRIDE_SAVED));
      await refreshPageState();
      void refreshCanvas();
      setPreviewReloadTick((tick) => tick + 1);
      // An inline Content edit made during the PUT window (preview
      // nodes stay editable in Layout mode) survives in the autosave
      // draft; say so loudly instead of silently repainting over it.
      if (syncSessionDraft().length > 0) {
        setLayoutOverrideNoticeRole("alert");
        setLayoutOverrideNotice(
          message(ASSEMBLY_MSG.OVERRIDE_SAVE_CONTENT_DIRTY),
        );
      }
    } catch {
      setLayoutOverrideNoticeRole("alert");
      setLayoutOverrideNotice(message(ASSEMBLY_MSG.LAYOUT_OVERRIDE_FAILED));
    } finally {
      setSavingPageOverrides(false);
    }
  }

  /**
   * Persist Style CSS overrides (T015 / scoped contract #9052):
   * sanitizer-blocked CSS is refused before any PUT; otherwise the
   * current override document is re-fetched, the marked style block
   * replaced in its {@code head}, and only {@code head} is PUT to
   * {@code /pages/{id}/layout-style-overrides}. Unsaved Layout work keeps
   * its working copy (the region baseline adopts the saved document, so
   * discard returns to server-current regions).
   */
  async function handleSaveStyleOverrides(): Promise<void> {
    if (
      contentId == null ||
      pageOverrideContext == null ||
      savingPageOverrides ||
      lifecycleBusy ||
      revisionRefreshError != null ||
      // Codex P1 (#9369): see the Layout guard — no override PUT may
      // race a revision write's override reload.
      revisionWriteLockRef.current ||
      !styleOverridesDirty
    ) {
      return;
    }
    if (
      overrideSaveBlockedByContentDirty(
        setStyleOverrideNoticeRole,
        setStyleOverrideNotice,
      )
    ) {
      return;
    }
    const sanitized = sanitizeCssOverrideForPreview(pageCssOverride);
    if (sanitized.blocked) {
      setStyleOverrideNoticeRole("alert");
      setStyleOverrideNotice(
        message(ASSEMBLY_MSG.STYLE_CSS_BLOCKED, [
          sanitized.reasons.join(", "),
        ]),
      );
      return;
    }
    setSavingPageOverrides(true);
    setStyleOverrideNotice(null);
    try {
      const base = await freshOverrideContextForSave();
      if (base == null) {
        setStyleOverrideNoticeRole("alert");
        setStyleOverrideNotice(message(ASSEMBLY_MSG.STYLE_OVERRIDE_FAILED));
        return;
      }
      if (
        overrideSaveBlockedByContentDirty(
          setStyleOverrideNoticeRole,
          setStyleOverrideNotice,
        )
      ) {
        return;
      }
      const head = applyPageCssOverrideToHead(base.page.head, sanitized.css);
      const saved = await savePageOverrides(contentId, { head });
      setPageOverrideContext({ ...base, page: saved });
      if (Array.isArray(saved.body)) {
        setPageRegionsBaseline(saved.body);
        // Clean Layout work adopts the saved regions; unsaved region
        // edits keep their working copy (Codex P2).
        if (!layoutOverridesDirty) {
          setPageRegions(saved.body);
          resetLayoutOverrideHistory(saved.body);
        }
      }
      const savedCss = extractPageCssOverride(saved.head);
      setPageCssOverrideBaseline(savedCss);
      // Saved CSS starts a fresh style undo epoch (#9244).
      resetStyleOverrideHistory(savedCss);
      setStyleOverrideNoticeRole("status");
      setStyleOverrideNotice(message(ASSEMBLY_MSG.STYLE_OVERRIDE_SAVED));
      await refreshPageState();
      setPreviewReloadTick((tick) => tick + 1);
      if (syncSessionDraft().length > 0) {
        setStyleOverrideNoticeRole("alert");
        setStyleOverrideNotice(
          message(ASSEMBLY_MSG.OVERRIDE_SAVE_CONTENT_DIRTY),
        );
      }
    } catch {
      setStyleOverrideNoticeRole("alert");
      setStyleOverrideNotice(message(ASSEMBLY_MSG.STYLE_OVERRIDE_FAILED));
    } finally {
      setSavingPageOverrides(false);
    }
  }

  /**
   * Reloads the page override context after a widget asset scope change
   * (spec 998 T018–T019 / #8969). Promote/detach are immediate server
   * mutations, so the fresh document (with the new asset scope) becomes
   * both baseline and working copy; unsaved Style work keeps its working
   * CSS unless clean, mirroring the override save adoption.
   */
  async function reloadPageOverridesAfterAssetChange(
    ownerContentId: number,
    ownerId: string,
  ): Promise<boolean> {
    // Owner/generation guard (#9423 + #9369): the asset action captured
    // the item it belongs to. If the author already navigated away, do
    // not start a reload or claim the page-override generation — a stale
    // reload must neither install the old item's document on the new
    // item nor invalidate the new item's pending mount read. Claiming
    // the next generation also makes this reload the only read that may
    // install the post-asset-change document; a newer owner bumping
    // the generation mid-fetch drops this late response.
    if (activeContentIdRef.current !== ownerId) {
      return false;
    }
    const gen = ++pageOverridesGenRef.current;
    pageOverridesPendingRef.current = true;
    const fresh = await freshOverrideContextForSave(ownerContentId);
    if (
      gen !== pageOverridesGenRef.current ||
      activeContentIdRef.current !== ownerId
    ) {
      return false;
    }
    pageOverridesPendingRef.current = false;
    pageOverridesSettledRef.current = true;
    setPageOverridesSettled(true);
    if (fresh == null) {
      return false;
    }
    pageOverrideContextRef.current = fresh;
    setPageOverrideContext(fresh);
    const regions = Array.isArray(fresh.page.body) ? fresh.page.body : [];
    setPageRegionsBaseline(regions);
    setPageRegions(regions);
    // Immediate server mutation: fresh undo epoch at the reloaded
    // regions (#9244), mirroring the save adoption above.
    resetLayoutOverrideHistory(regions);
    if (!styleOverridesDirty) {
      const css = extractPageCssOverride(fresh.page.head);
      setPageCssOverride(css);
      setPageCssOverrideBaseline(css);
      resetStyleOverrideHistory(css);
    }
    return true;
  }

  /**
   * Promote (local-to-shared) / detach (shared-to-local) one widget asset
   * through the author-authorized Pages REST operations. Refused while
   * Layout working edits are unsaved (the reload would discard them) —
   * the author saves or discards first, mirroring the override-save
   * content-dirty guard.
   */
  async function runWidgetAssetScopeChange(
    kind: "promote" | "detach",
    regionName: string,
    widgetIndex: number,
    widget: PageWidgetWire,
    target?: { name: string; folderPath: string },
  ): Promise<void> {
    const failedKey =
      kind === "promote" ? ASSEMBLY_MSG.ASSET_PROMOTE_FAILED : ASSEMBLY_MSG.ASSET_DETACH_FAILED;
    if (
      contentId == null ||
      pageOverrideContext == null ||
      assetActionBusyKey != null ||
      assetActionBusyRef.current ||
      // Codex P2 (#9369): refuse underneath a revision write / its
      // failed-refresh retry state. The ref-based ownership check
      // covers dialogs opened before the revision flight started;
      // revision writes reciprocally refuse while this action is busy
      // (revisionWriteBlocked).
      revisionWriteOwnsItem() ||
      (kind === "promote" && target == null)
    ) {
      return;
    }
    if (layoutOverridesDirty) {
      setLayoutOverrideNoticeRole("alert");
      setLayoutOverrideNotice(message(ASSEMBLY_MSG.ASSET_CHANGE_LAYOUT_DIRTY));
      return;
    }
    const widgetId = (widget.id ?? "").trim();
    const widgetType = (widget.type ?? "").trim();
    if (!widgetId || !widgetType) {
      setLayoutOverrideNoticeRole("alert");
      setLayoutOverrideNotice(message(failedKey));
      return;
    }
    // Capture the item and its reset epoch this action owns (#9423): a
    // promote/detach continuation that resolves after the author navigated
    // must drop silently instead of reloading the old item's overrides,
    // reporting its success/failure notice on the new item, or clearing a
    // newer item's busy key. The busy ref is claimed here (#9369) so
    // revision writes see it even in a stale render closure.
    const assetOwnerContentId = contentId;
    const assetOwnerId = String(assetOwnerContentId);
    const assetOwnerEpoch = lifecycleGenRef.current;
    const staleAssetOwner = (): boolean =>
      assetOwnerEpoch !== lifecycleGenRef.current ||
      activeContentIdRef.current !== assetOwnerId;
    assetActionBusyRef.current = true;
    setAssetActionBusyKey(`${regionName}:${widgetIndex}`);
    setLayoutOverrideNotice(null);
    try {
      if (kind === "promote" && target != null) {
        await promoteWidgetAsset(contentId, widgetId, {
          widgetType,
          name: target.name,
          folderPath: target.folderPath,
        });
      } else {
        await detachWidgetAsset(contentId, widgetId, widgetType);
      }
      if (staleAssetOwner()) {
        return;
      }
      const reloaded = await reloadPageOverridesAfterAssetChange(
        assetOwnerContentId,
        assetOwnerId,
      );
      if (staleAssetOwner()) {
        return;
      }
      if (!reloaded) {
        throw new Error("Page reload after asset scope change failed");
      }
      setLayoutOverrideNoticeRole("status");
      setLayoutOverrideNotice(
        message(
          kind === "promote"
            ? ASSEMBLY_MSG.ASSET_PROMOTED
            : ASSEMBLY_MSG.ASSET_DETACHED,
        ),
      );
    } catch {
      if (staleAssetOwner()) {
        return;
      }
      setLayoutOverrideNoticeRole("alert");
      setLayoutOverrideNotice(message(failedKey));
    } finally {
      // Release only for the item that acquired the lock (#9423 +
      // #9369): a stale completion after navigation must not clear a
      // newer item's asset busy flag/key (the per-item reset already
      // cleared this owner's).
      if (!staleAssetOwner()) {
        assetActionBusyRef.current = false;
        setAssetActionBusyKey(null);
      }
    }
  }

  /**
   * Resolves the inline binary upload target for one widget asset (#9197):
   * the asset item id (wire id, or the existing widget-asset usage read when
   * a local asset wire omits it), the content type's image/file fields
   * (cached by type), and the asset checkout owner. Throws when the asset or
   * its editor fields cannot be loaded; the panel surfaces that inline.
   */
  async function resolveWidgetAssetBinary(
    widget: PageWidgetWire,
  ): Promise<ResolvedWidgetAssetBinary> {
    const widgetId = (widget.id ?? "").trim();
    let assetId = widgetAssetIdOf(widget);
    if (!assetId) {
      if (contentId == null || !widgetId) {
        throw new Error("Widget asset id unavailable");
      }
      const usage = await loadWidgetAssetUsage(contentId, widgetId);
      assetId = (usage.assetId ?? "").trim();
    }
    if (!assetId) {
      throw new Error("Widget asset id unavailable");
    }
    const payload = await loadFields(assetId);
    const contentType = (payload.contentType ?? "").trim();
    let binaryFields =
      contentType !== ""
        ? assetBinaryTypeCacheRef.current[contentType]
        : undefined;
    if (binaryFields == null && contentType !== "") {
      const detail = await loadType(contentType);
      const loaded = widgetAssetBinaryFields(detail.fields ?? []);
      assetBinaryTypeCacheRef.current = {
        ...assetBinaryTypeCacheRef.current,
        [contentType]: loaded,
      };
      setAssetBinaryFieldsByType((prev) => ({ ...prev, [contentType]: loaded }));
      binaryFields = loaded;
    }
    const checkoutUser =
      (payload.checkoutUser ?? "").trim() || widgetAssetCheckoutUser(widget);
    return {
      assetId,
      checkoutUser,
      binaryFields: binaryFields ?? [],
    };
  }

  /** Refreshes the canvas preview immediately after a binary upload (#9197). */
  function handleWidgetAssetBinaryUploaded(): void {
    setPreviewReloadTick((tick) => tick + 1);
  }

  /** Usage/impact loader seam for the panel drawer (T019); the panel localizes failures. */
  async function handleLoadWidgetAssetUsage(
    _regionName: string,
    _widgetIndex: number,
    widget: PageWidgetWire,
  ): Promise<WidgetAssetUsageWire> {
    const widgetId = (widget.id ?? "").trim();
    if (contentId == null || !widgetId) {
      throw new Error("Widget asset usage unavailable for this widget");
    }
    return loadWidgetAssetUsage(contentId, widgetId);
  }

  /** Places a dropped/picked shared asset into a region's working copy (T020). */
  function handleDropSharedAsset(
    regionName: string,
    payload: SharedAssetDragPayload,
  ): void {
    const placed = placeSharedAssetWidget(
      pageRegions,
      regionName,
      payload,
      layoutWidgetOptions,
    );
    if (!placed.placed) {
      setLayoutOverrideNoticeRole("alert");
      setLayoutOverrideNotice(message(ASSEMBLY_MSG.ASSET_PLACE_FAILED));
      return;
    }
    applyLayoutOverrideRegions(placed.regions);
    setLayoutOverrideNoticeRole("status");
    setLayoutOverrideNotice(message(ASSEMBLY_MSG.ASSET_PLACED));
  }

  /** Opens the content-browser picker targeting one region for shared-asset placement (T020). */
  function handleBrowseSharedAssets(regionName: string): void {
    setSharedAssetTargetRegion(regionName);
    setDialog("sharedAsset");
  }

  /**
   * Open the unsaved-changes review drawer (#9404). Entries are rebuilt
   * from the painted overlay at open time; the changed-field count is
   * announced for screen readers, and the shared escape hook returns
   * focus to this opener on close.
   */
  function openReview(opener: EventTarget | null): void {
    captureDialogOpener(opener);
    const entries = refreshReviewEntries();
    setReviewNotice(
      message(EDITOR_MSG.REVIEW_ANNOUNCE_OPEN, [entries.length]),
    );
    setReviewOpen(true);
  }

  /** Close the review drawer (#9404). Escape path: the draft is unchanged. */
  function closeReview(): void {
    setReviewOpen(false);
  }

  /**
   * Per-field revert from the review drawer (#9404): restore one field to
   * its baseline value client-side only — never a fields PUT. The painted
   * overlay node (preview iframe and/or field bar) takes the baseline
   * value through an owner-keyed draft apply, a metadata-panel edit is
   * dropped from the metadata draft, any armed autosave-restore entry
   * for the field is superseded, and {@link syncSessionDraft} then
   * rewrites (or clears) the stored autosave draft without the field.
   * The drawer stays open so the operator can keep reviewing; a no-op
   * while a field save is in flight, mirroring the EditorHost guard.
   * A non-owner row whose baseline snapshot entry is missing has no
   * safe restore value (#9473): the revert is refused with an announced
   * reason in the review notice and the painted value is left unchanged
   * — never the page owner's same-named stored value.
   */
  function revertReviewField(entry: AssemblyReviewEntry): void {
    if (savingFields || contentId == null) {
      return;
    }
    const ownerId = String(contentId);
    const baselineValue = fieldBaselineRef.current.get(entry.key);
    const storedOverlayValue = overlayFieldsRef.current.find(
      (field) => field.name === entry.name,
    )?.value;
    // Owner-gated stored fallback (#9474): a non-owner entry whose old
    // value is unknown resolves to undefined here, so the page owner's
    // same-named stored value is never injected into a snippet field.
    // Refuse with an announced reason (#9473): the review notice is the
    // always-mounted role=status region, so the refusal reaches screen
    // readers and sighted operators alike; the drawer, the painted
    // value, and the drafts stay untouched, and focus returns to the
    // row's revert button so the operator can act on the reason.
    const restoreValue = resolveAssemblyRevertValue(entry, {
      baselineValue,
      ownerId,
      storedOverlayValue,
    });
    if (restoreValue === undefined) {
      setReviewNotice(
        message(ASSEMBLY_MSG.REVIEW_REVERT_UNAVAILABLE, [entry.label]),
      );
      setReviewFocusTarget({ key: entry.key });
      return;
    }
    // Metadata panel rows are controlled React fields, not overlay
    // nodes: dropping the draft entry returns the panel to the stored
    // row value (the draft only holds edited rows).
    if (
      entry.contentId === ownerId &&
      Object.prototype.hasOwnProperty.call(
        metadataDraftRef.current,
        entry.name,
      )
    ) {
      const nextMetadataDraft = { ...metadataDraftRef.current };
      delete nextMetadataDraft[entry.name];
      metadataDraftRef.current = nextMetadataDraft;
      setMetadataDraft(nextMetadataDraft);
    }
    // An armed autosave restore must not resurrect the reverted value on
    // a later retry: supersede its entry (keyed and legacy bare name).
    const pending = pendingRestoreDraftRef.current;
    if (
      pending != null &&
      (entry.key in pending || entry.name in pending)
    ) {
      const nextPending = { ...pending };
      delete nextPending[entry.key];
      delete nextPending[entry.name];
      pendingRestoreDraftRef.current = nextPending;
    }
    failedRestoreKeysRef.current.delete(entry.key);
    failedRestoreKeysRef.current.delete(entry.name);
    applyOverlayDraftDetailed(
      [getPreviewDocument(frameRef.current), fieldBarNode()],
      assemblyRevertDraft({ ...entry, oldValue: restoreValue }),
    );
    if (richField?.name === entry.name) {
      setRichField(null);
    }
    setFieldErrors((prev) => errorsWithoutField(prev, entry.name));
    syncSessionDraft();
    const remainingEntries = refreshReviewEntries();
    setReviewNotice(
      remainingEntries.length <= 0
        ? message(EDITOR_MSG.REVIEW_ANNOUNCE_ALL_REVERTED)
        : message(EDITOR_MSG.REVIEW_ANNOUNCE_REVERTED, [
            entry.label,
            remainingEntries.length,
          ]),
    );
    setReviewFocusTarget(
      remainingEntries.length > 0
        ? { key: remainingEntries[0].key }
        : { close: true },
    );
  }

  /**
   * Bulk revert from the review drawer (#9404): restore every dirty
   * Content-mode field via the shared Cancel path (painted overlay,
   * metadata draft, field errors, autosave draft). Layout/Style page
   * overrides are a separate working copy and stay untouched. The drawer
   * stays open showing its empty state.
   */
  function handleReviewRevertAll(): void {
    if (savingFields) {
      return;
    }
    handleCancelFields();
    refreshReviewEntries();
    setReviewNotice(message(EDITOR_MSG.REVIEW_ANNOUNCE_ALL_REVERTED));
    setReviewFocusTarget({ close: true });
  }

  function handleCancelFields(): void {
    // Invalidate any in-flight rich-text browse insertion so a slow
    // render-link resolve cannot resurrect canceled edits (#9571).
    richBrowseGenRef.current += 1;
    if (contentId == null) {
      return;
    }
    const ownerId = String(contentId);
    const doc = getPreviewDocument(frameRef.current);
    const bar = fieldBarNode();
    // Owner-scoped restore (#9474): the page owner's stored values go
    // only to nodes owned by this item. The bare-name restore wrote the
    // page value into same-named snippet nodes, and the baseline
    // re-snapshot below then adopted the corrupted value as clean.
    if (doc != null) {
      restoreOverlayValuesForOwner(doc, overlayFields, ownerId);
    }
    if (bar != null) {
      restoreOverlayValuesForOwner(bar, overlayFields, ownerId);
    }
    // Non-owner (snippet) painted fields revert to their own baseline
    // values through an owner-keyed draft, so a changed snippet field is
    // discarded with its own old value — never the page owner's — and an
    // unchanged snippet field keeps its painted value. Baseline-less
    // non-owner keys have no safe restore value and stay untouched.
    const snippetRestoreDraft: Record<string, string> = {};
    for (const [key, value] of fieldBaselineRef.current) {
      const separator = key.indexOf("\n");
      if (separator > 0 && key.slice(0, separator) !== ownerId) {
        snippetRestoreDraft[key] = value;
      }
    }
    if (Object.keys(snippetRestoreDraft).length > 0) {
      applyOverlayDraftDetailed([doc, bar], snippetRestoreDraft);
    }
    fieldBaselineRef.current = snapshotFieldBaseline(ownerId, [doc, bar]);
    setFieldErrors({});
    clearMetadataDraft();
    setFieldNotice(null);
    setFieldNoticeRole("status");
    setRichField(null);
    pendingRestoreDraftRef.current = null;
    failedRestoreKeysRef.current = new Set();
    restoreAttemptedRef.current = false;
    clearAutosavedEditorDraft(autosaveStore, ownerId);
    setDirtyFieldNames([]);
    setAutosaveNotice(null);
    setAutosaveDiscarded(false);
  }

  /**
   * Discard every unsaved edit for the leave guard (#9368): fields +
   * metadata + Layout/Style overrides. Mirrors Cancel ({@link handleCancelFields})
   * and the panel baselines so a copy/recycle/rename leave never drops a
   * draft silently.
   */
  function discardUnsavedSessionEdits(): void {
    handleCancelFields();
    if (pageOverrideContext != null) {
      setPageRegions(pageRegionsBaseline);
      resetLayoutOverrideHistory(pageRegionsBaseline);
      setPageCssOverride(pageCssOverrideBaseline);
      resetStyleOverrideHistory(pageCssOverrideBaseline);
    }
    setLayoutOverrideNotice(null);
    setStyleOverrideNotice(null);
    sessionDirtyRef.current = false;
  }

  /**
   * Unsaved-changes guard for lifecycle actions that reload or leave the
   * item (#9368). Clean sessions continue immediately; a dirty session asks
   * through the in-app confirm dialog (never native confirm) and discards
   * drafts only after explicit approval. Cancel keeps everything.
   */
  async function confirmDiscardForLeave(): Promise<boolean> {
    if (!sessionDirtyRef.current) {
      return true;
    }
    // Capture the lifecycle epoch + live item before awaiting approval (#9509):
    // a confirmation approved after navigating to another item is stale and must
    // never discard the NEW item's drafts. Fail closed (return false, no discard)
    // when stale — callers also re-check lifecycleRequestStale, but the discard
    // happens here, before any caller check can run. Production wiring already
    // resolves fail-closed on item change (resetKey=contentId, #9368); this guard
    // makes the invariant hold for every confirm seam and call site.
    const genAtConfirm = lifecycleGenRef.current;
    const itemAtConfirm = activeContentIdRef.current ?? "";
    const confirmFn = confirmDiscardUnsaved ?? editorConfirmDialogs.confirm;
    if (!(await confirmFn(message(EDITOR_MSG.CONFIRM_LEAVE_UNSAVED)))) {
      return false;
    }
    if (lifecycleRequestStale(genAtConfirm, itemAtConfirm)) {
      return false;
    }
    discardUnsavedSessionEdits();
    return true;
  }

  /**
   * True when the open item changed while a lifecycle confirm or request
   * was pending (#9368 Codex P2): a confirmation opened for one item must
   * never act on the next item. Checks both the reset epoch and the live
   * item id mirror so pre-effect navigation is also rejected.
   */
  function lifecycleRequestStale(gen: number, itemId: string): boolean {
    return (
      gen !== lifecycleGenRef.current ||
      activeContentIdRef.current !== itemId
    );
  }

  /**
   * Apply refreshed server fields to the assembled overlay after a
   * lifecycle write (rename, #9368) and rebase the saved snapshot on them.
   * Edits made while the write was in flight are preserved: untouched
   * fields adopt the refreshed server values, locally edited fields keep
   * the author's draft, and the dirty/autosave state is recomputed instead
   * of silently overwritten (rename in-flight edit loss, Codex P2).
   */
  function applyLifecycleReloadedFields(refreshed: ItemEditorFields): void {
    const ownerId = String(contentId ?? "");
    const doc = getPreviewDocument(frameRef.current);
    const bar = fieldBarNode();
    const visible = collectVisibleFieldEdits(
      doc,
      bar,
      ownerId,
      overlayFieldsRef.current,
    );
    const metadataEdits = metadataFieldEdits(
      contentId,
      metadataRowsRef.current,
      metadataDraftRef.current,
    );
    const locallyEdited = new Set([
      ...changedOverlayEdits(visible, fieldBaselineRef.current).map(
        (edit) => edit.name,
      ),
      ...metadataEdits.map((edit) => edit.name),
    ]);
    const refreshedOverlay = contentOverlayFields(refreshed, schemaFields);
    setFieldPayload(refreshed);
    setFieldErrors({});
    if (locallyEdited.size > 0) {
      const untouched = refreshedOverlay
        .filter((field) => !locallyEdited.has(field.name))
        .map((field) => ({ name: field.name, value: field.value }));
      if (doc != null) {
        restoreOverlayValues(doc, untouched);
      }
      if (bar != null) {
        restoreOverlayValues(bar, untouched);
      }
      const nextBaseline = new Map(fieldBaselineRef.current);
      for (const field of untouched) {
        nextBaseline.set(
          overlayEditKey({ contentId: ownerId, name: field.name }),
          field.value,
        );
      }
      fieldBaselineRef.current = nextBaseline;
      // Keep the metadata draft (it only holds edited rows) and recompute
      // dirty/autosave so the newer edits stay guarded.
      syncSessionDraft();
      return;
    }
    clearMetadataDraft();
    if (doc != null) {
      const hits = applyFieldOverlay(doc, refreshedOverlay, ownerId);
      restoreOverlayValues(doc, refreshedOverlay);
      setInlineFieldNames([...new Set(hits.map((hit) => hit.name))]);
    }
    if (bar != null) {
      restoreOverlayValues(bar, refreshedOverlay);
    }
    fieldBaselineRef.current = snapshotFieldBaseline(ownerId, [doc, bar]);
    if (contentId != null) {
      clearAutosavedEditorDraft(autosaveStore, String(contentId));
    }
    pendingRestoreDraftRef.current = null;
    failedRestoreKeysRef.current = new Set();
    restoreAttemptedRef.current = false;
    setDirtyFieldNames([]);
    setAutosaveNotice(null);
    setAutosaveDiscarded(false);
    setRichField(null);
  }

  /** Switch the host to another item (new copy / promotable landing, #9368). */
  function switchOpenItem(nextId: number): void {
    setItemPath("");
    setSearchParams(assemblySwitchItemParams(params, nextId));
  }

  /**
   * Switch to a translation variant (#9403): opening an existing locale
   * copy or landing on the single newly created copy (EditorHost parity).
   * Unsaved session edits go through the same discard guard as copy
   * landings, and a confirmation resolved after navigating to another item
   * is dropped as stale (epoch + live item id), so it can never switch away
   * from under the item the author is now editing.
   */
  async function switchToTranslationVariant(nextId: number): Promise<void> {
    if (!nextId || contentId == null || nextId === contentId) {
      return;
    }
    const gen = lifecycleGenRef.current;
    const itemId = String(contentId);
    if (
      !(await confirmDiscardForLeave()) ||
      lifecycleRequestStale(gen, itemId)
    ) {
      return;
    }
    switchOpenItem(nextId);
  }

  /**
   * Persisted page-template switch (#9661): the session guards shared
   * by the open and confirm paths. Live refs cover the render gap
   * (the switch lock, revision/publish/slot/asset write locks, and the
   * preview-only + dirty mirrors); closure busy flags cover saves and
   * refreshes already rendering. The check-out lock is the other
   * user's hold on this page ({@code pageLockOwner}).
   */
  function pageTemplateSwitchWriteLocked(): boolean {
    return (
      pageTemplateSwitchLockRef.current ||
      // Create-template-from-page (#9802) writes the same page fields
      // and template pointer through its post-write refresh, so the
      // two flows serialize against each other in both directions.
      createFromPageLockRef.current ||
      revisionWriteLockRef.current ||
      publishActionLockRef.current ||
      slotMutationLockRef.current ||
      assetActionBusyRef.current ||
      savingFields ||
      savingPageOverrides ||
      workflowRunning ||
      publishActionPending ||
      restoreBusy ||
      revisionRefreshBusy ||
      revisionRefreshError != null ||
      // Codex P2 round 2 (#9661): item lifecycle writes (rename/move/
      // copy/recycle) and schedule writes reload the same fields a
      // switch refresh installs, so they serialize with the switch
      // in this direction too; lifecycleBlocked below carries the
      // switch busy flag in the reverse direction.
      lifecycleBusy ||
      scheduleSaving ||
      clearScheduleSaving ||
      postScheduleRefreshBusy
    );
  }

  function pageTemplateSwitchSessionBlock(): PageTemplateSwitchBlockReason | null {
    return pageTemplateSwitchSessionBlockReason({
      isPage: isPageItem,
      previewOnly: previewOnlyRef.current,
      dirty: sessionDirtyRef.current,
      checkedOutToOther: pageLockOwner.length > 0,
      writeLocked: pageTemplateSwitchWriteLocked(),
    });
  }

  function pageTemplateSwitchBlockNotice(
    reason: PageTemplateSwitchBlockReason,
  ): string {
    if (reason === "dirty") {
      return message(ASSEMBLY_MSG.PAGE_TEMPLATE_SWITCH_DIRTY);
    }
    if (reason === "checked-out") {
      return message(ASSEMBLY_MSG.PAGE_TEMPLATE_SWITCH_CHECKED_OUT, [
        pageLockOwner,
      ]);
    }
    return message(ASSEMBLY_MSG.PAGE_TEMPLATE_SWITCH_BLOCKED);
  }

  /**
   * Refresh the dialog's region-override warning for one target
   * (#9661): the saved baseline regions (the session is clean by
   * guard, so baseline == working copy) against the target layout's
   * region names, generation-guarded so a slow earlier target read
   * can never overwrite a newer selection's warning.
   */
  async function refreshPageTemplateSwitchWarning(
    targetId: string,
  ): Promise<void> {
    const gen = ++pageTemplateSwitchWarningGenRef.current;
    const itemId = activeContentIdRef.current ?? "";
    // Live context body wins over the render-closure baseline: the
    // dialog can open while the mount override read is still in
    // flight, and the context-change effect below recomputes once it
    // lands.
    const regions =
      pageOverrideContextRef.current?.page.body ?? pageRegionsBaseline;
    // Codex P2 round 2 (#9661): while the mount override read is
    // still pending there is no saved document to evaluate — report
    // loading (confirm stays disabled) instead of an empty warning.
    // The settled effect below recomputes when the read lands.
    if (
      pageOverrideContextRef.current == null &&
      !pageOverridesSettledRef.current
    ) {
      if (
        gen === pageTemplateSwitchWarningGenRef.current &&
        activeContentIdRef.current === itemId
      ) {
        setPageTemplateSwitchWarning(null);
        setPageTemplateSwitchWarningLoading(true);
      }
      return;
    }
    // Codex P2 round 3 (#9661): settled with no context means the
    // saved override document could not be read at all — that is not
    // proof the page has no overrides. Warn generically (source
    // unknown) instead of an empty-baseline all-clear.
    if (pageOverrideContextRef.current == null) {
      if (
        gen === pageTemplateSwitchWarningGenRef.current &&
        activeContentIdRef.current === itemId
      ) {
        setPageTemplateSwitchWarning({
          overrideNames: [],
          atRiskNames: [],
          targetKnown: false,
          sourceKnown: false,
        });
        setPageTemplateSwitchWarningLoading(false);
      }
      return;
    }
    const overrideNames = summarizePageTemplateSwitch(regions, []).overrideNames;
    if (overrideNames.length === 0) {
      if (
        gen === pageTemplateSwitchWarningGenRef.current &&
        activeContentIdRef.current === itemId
      ) {
        setPageTemplateSwitchWarning({
          overrideNames,
          atRiskNames: [],
          targetKnown: true,
          sourceKnown: true,
        });
        setPageTemplateSwitchWarningLoading(false);
      }
      return;
    }
    setPageTemplateSwitchWarningLoading(true);
    let targetNames: string[] | null = null;
    try {
      targetNames = await loadPageTemplateRegionNames(targetId);
    } catch {
      targetNames = null;
    }
    if (
      gen !== pageTemplateSwitchWarningGenRef.current ||
      activeContentIdRef.current !== itemId
    ) {
      return;
    }
    setPageTemplateSwitchWarning(
      summarizePageTemplateSwitch(regions, targetNames),
    );
    setPageTemplateSwitchWarningLoading(false);
  }

  /**
   * Open the persisted page-template switch (#9661): session guards
   * first (dirty/preview-only/write-lock/check-out refuse with a
   * notice and never open), then the choice catalog — the content
   * type's allowed page templates from {@code loadPageTemplates} —
   * and the persisted current template resolved from the loaded
   * {@code templateid} field by id or name.
   */
  async function handleOpenPageTemplateSwitch(): Promise<void> {
    if (contentId == null || fieldPayload == null) {
      return;
    }
    const sessionBlock = pageTemplateSwitchSessionBlock();
    if (sessionBlock != null) {
      setPageTemplateSwitchNoticeRole("alert");
      setPageTemplateSwitchNotice(
        pageTemplateSwitchBlockNotice(sessionBlock),
      );
      return;
    }
    const itemId = String(contentId);
    const payload = fieldPayload;
    const gen = ++pageTemplateSwitchGenRef.current;
    const isStale = (): boolean =>
      gen !== pageTemplateSwitchGenRef.current ||
      activeContentIdRef.current !== itemId;
    setPageTemplateSwitchLoading(true);
    setPageTemplateSwitchNotice(null);
    try {
      let folder =
        pageOverrideContextRef.current?.page.folderPath?.trim() ?? "";
      // Codex P2 round 6 (#9661): the override payload's folderPath is
      // site-relative (no Sites/<site> segment), which the catalog
      // loader's site fallback cannot parse. Reconstruct the
      // site-qualified CMS path (a logical folder path, never an OS
      // join) from the payload siteName; only fall back to the item
      // location lookup when that is impossible too.
      if (!siteNameFromFolderPath(folder)) {
        const siteName =
          pageOverrideContextRef.current?.page.siteName?.trim() ?? "";
        if (siteName) {
          folder = `//Sites/${siteName}${folder.startsWith("/") ? folder : `/${folder}`}`;
        }
      }
      if (!folder || !siteNameFromFolderPath(folder)) {
        try {
          folder = (await loadItemLocation(itemId)).path ?? "";
        } catch {
          folder = "";
        }
        if (isStale()) {
          return;
        }
      }
      let choices: PageTemplateChoice[] = [];
      try {
        choices = await loadPersistedPageTemplates(
          folder,
          payload.contentType,
        );
      } catch {
        choices = [];
      }
      if (isStale()) {
        return;
      }
      const seen = new Set<string>();
      choices = (choices ?? []).filter((row) => {
        const id = (row?.id ?? "").trim();
        if (!id || seen.has(id)) {
          return false;
        }
        seen.add(id);
        return true;
      });
      // No menu fallback (Codex P2 round 2, #9661): preview-menu ids
      // are numeric assembler ids, which the changeTemplate service
      // resolves as content-item ids, not typed template GUIDs — only
      // the persisted-template catalog may feed the PUT.
      if (choices.length === 0) {
        setPageTemplateSwitchNoticeRole("alert");
        setPageTemplateSwitchNotice(
          message(ASSEMBLY_MSG.PAGE_TEMPLATE_SWITCH_NO_CHOICES),
        );
        return;
      }
      const stored = pageTemplateIdFromFields(payload.fields);
      const byId = choices.find((row) => row.id === stored);
      const byName = byId
        ? undefined
        : choices.find(
            (row) =>
              stored.length > 0 &&
              row.name.trim().toLowerCase() === stored.toLowerCase(),
          );
      const currentId = byId?.id ?? byName?.id ?? "";
      const selectedId =
        choices.find((row) => row.id !== currentId)?.id ?? choices[0].id;
      setPageTemplateChoices(choices);
      setPageTemplateCurrentId(currentId);
      setPageTemplateSelectedId(selectedId);
      setPageTemplateSwitchError("");
      setPageTemplateSwitchWarning(null);
      setPageTemplateSwitchOpen(true);
      await refreshPageTemplateSwitchWarning(selectedId);
    } catch {
      if (!isStale()) {
        setPageTemplateSwitchNoticeRole("alert");
        setPageTemplateSwitchNotice(
          message(EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_FAILED),
        );
      }
    } finally {
      if (!isStale()) {
        setPageTemplateSwitchLoading(false);
      }
    }
  }

  /**
   * Recompute the switch warning when the override document lands
   * while the dialog is open (#9661): the dialog can open before the
   * mount override read settles, and the first warning computation
   * then sees an empty baseline. Context identity changes only on
   * load/refresh, so this never loops (the warning state itself is
   * not a dependency).
   */
  useEffect(() => {
    if (!pageTemplateSwitchOpen || !pageOverridesSettled) {
      return;
    }
    void refreshPageTemplateSwitchWarning(pageTemplateSelectedId);
    // pageRegionsBaseline intentionally rides the context change: the
    // mount read sets context and baseline in the same batch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    pageTemplateSwitchOpen,
    pageOverridesSettled,
    pageOverrideContext,
    pageTemplateSelectedId,
  ]);

  function handlePageTemplateSwitchSelect(templateId: string): void {
    setPageTemplateSelectedId(templateId);
    setPageTemplateSwitchError("");
    void refreshPageTemplateSwitchWarning(templateId);
  }

  function handleCancelPageTemplateSwitch(): void {
    if (pageTemplateSwitchBusy) {
      return;
    }
    pageTemplateSwitchGenRef.current += 1;
    pageTemplateSwitchWarningGenRef.current += 1;
    // Codex P2 (#9661): cancelling while the initial warning read is
    // pending must clear the opening loader here — the open handler's
    // finally skips clearing it once its generation is stale, which
    // would leave the Change button disabled until navigation.
    setPageTemplateSwitchLoading(false);
    setPageTemplateSwitchOpen(false);
    setPageTemplateSwitchError("");
    setPageTemplateSwitchWarning(null);
    setPageTemplateSwitchWarningLoading(false);
  }

  /**
   * Post-write refresh shared by the persisted page-template switch
   * (#9661) and create-template-from-page (#9802): after the server
   * has written the page's persisted template, adopt the reloaded
   * fields, reload the page layout/style overrides under their own
   * generation, re-sync the preview (numeric menu counterpart when
   * one resolves uniquely, otherwise an explicit fresh preview
   * fetch), and refresh the slot canvas. Returns whether every leg
   * refreshed; stale completions bail out through {@code isStale}
   * and the caller re-checks staleness before announcing.
   *
   * <p>{@code clearTransferredHeadFields} marks the create-from-page
   * write (#9802): unlike a template switch, that server write also
   * clears the page head fields it transferred into the new template,
   * so the failed-reload fallback must clear them locally too —
   * patching only {@code templateid} would leave stale head content
   * submittable by a later save.</p>
   */
  async function refreshAfterPageTemplateWrite(
    itemId: string,
    targetId: string,
    targetName: string,
    isStale: () => boolean,
    options: { clearTransferredHeadFields?: boolean } = {},
  ): Promise<boolean> {
    let refreshed = true;
    // Fields leg: adopt the reloaded payload and rebase the saved
    // snapshot (mirrors the revision-write refresh; the session was
    // clean by guard, so no draft can be lost here).
    try {
      const payload = await loadFields(itemId);
      if (isStale()) {
        return refreshed;
      }
      setFieldPayload(payload);
      setLockInfo((prev) =>
        prev == null
          ? prev
          : { ...prev, checkOutUser: payload.checkoutUser },
      );
      const refreshedOverlay = contentOverlayFields(payload, schemaFields);
      const refreshedDoc = getPreviewDocument(frameRef.current);
      const refreshedBar = fieldBarNode();
      if (refreshedDoc != null) {
        restoreOverlayValues(refreshedDoc, refreshedOverlay);
      }
      if (refreshedBar != null) {
        restoreOverlayValues(refreshedBar, refreshedOverlay);
      }
      fieldBaselineRef.current = snapshotFieldBaseline(itemId, [
        refreshedDoc,
        refreshedBar,
      ]);
      clearMetadataDraft();
      setFieldErrors({});
      setFieldNotice(null);
      setFieldNoticeRole("status");
      setRichField(null);
      pendingRestoreDraftRef.current = null;
      failedRestoreKeysRef.current = new Set();
      restoreAttemptedRef.current = false;
      clearAutosavedEditorDraft(autosaveStore, itemId);
      setAutosaveNotice(null);
      setAutosaveDiscarded(false);
      setDirtyFieldNames([]);
    } catch {
      if (isStale()) {
        return refreshed;
      }
      refreshed = false;
      // Codex P2 round 6 (#9661): the PUT already committed, so the
      // local payload's templateid row is now stale. Patch it to
      // the persisted target so a later field save can never submit
      // the old template back and silently undo the switch; a stale
      // revision still 409s honestly server-side. For a template
      // switch that is the only server-side field change. For
      // create-from-page (#9802 Erlang BLOCK) the committed write
      // also cleared the transferred page head fields, so clear
      // those too — otherwise the next save (which submits this
      // owner payload) would resurrect content the server moved
      // into the new template and cleared from the page.
      setFieldPayload((prev) => {
        if (prev == null) {
          return prev;
        }
        const withTemplate = withPageTemplateField(prev.fields, targetId);
        return {
          ...prev,
          fields: options.clearTransferredHeadFields
            ? withPostCreateClearedFields(withTemplate)
            : withTemplate,
        };
      });
    }
    // Overrides leg: reload the page document under its own
    // generation so a late pre-switch read can never reinstall the
    // old template's regions/head over the refreshed document.
    const overridesGen = ++pageOverridesGenRef.current;
    pageOverridesPendingRef.current = true;
    try {
      const context = await loadPageOverrides(Number(itemId));
      if (isStale() || overridesGen !== pageOverridesGenRef.current) {
        return refreshed;
      }
      pageOverridesPendingRef.current = false;
      pageOverridesSettledRef.current = true;
      setPageOverridesSettled(true);
      if (context == null && pageOverrideContextRef.current != null) {
        refreshed = false;
      }
      pageOverrideContextRef.current = context;
      setPageOverrideContext(context);
      const regions = context?.page.body ?? [];
      setPageRegions(regions);
      setPageRegionsBaseline(regions);
      resetLayoutOverrideHistory(regions);
      const css = extractPageCssOverride(context?.page.head);
      setPageCssOverride(css);
      setPageCssOverrideBaseline(css);
      resetStyleOverrideHistory(css);
    } catch {
      if (isStale() || overridesGen !== pageOverridesGenRef.current) {
        return refreshed;
      }
      pageOverridesPendingRef.current = false;
      pageOverridesSettledRef.current = true;
      setPageOverridesSettled(true);
      pageOverrideContextRef.current = null;
      refreshed = false;
      setPageOverrideContext(null);
      setPageRegions([]);
      setPageRegionsBaseline([]);
      resetLayoutOverrideHistory([]);
      setPageCssOverride("");
      setPageCssOverrideBaseline("");
      resetStyleOverrideHistory("");
    }
    if (isStale()) {
      return refreshed;
    }
    // Preview sync by identity (Codex P2 round 5, #9661): persisted
    // choice ids are GUIDs while the preview selector speaks numeric
    // menu ids. Resolve exact id, then a unique menu key-name match,
    // then a unique display-label match — never the first of several
    // same-label templates (duplicate labels are legal, e.g. copied
    // templates). Ambiguous or absent counterparts leave the preview
    // selection untouched instead of showing the wrong template.
    const numericTarget = ((): number | null => {
      const byId = templates.find((option) => String(option.id) === targetId);
      if (byId) {
        return byId.id;
      }
      const wanted = (
        targetName
      )
        .trim()
        .toLowerCase();
      if (!wanted) {
        return null;
      }
      const byName = templates.filter(
        (option) => (option.name ?? "").trim().toLowerCase() === wanted,
      );
      if (byName.length === 1) {
        return byName[0].id;
      }
      const byLabel = templates.filter(
        (option) => option.label.trim().toLowerCase() === wanted,
      );
      return byLabel.length === 1 ? byLabel[0].id : null;
    })();
    const previousTemplateId = templateIdRef.current;
    const numericChanged =
      numericTarget != null && numericTarget !== previousTemplateId;
    if (numericTarget != null) {
      setTemplateId(numericTarget);
    }
    if (numericChanged) {
      // Effect-owned preview refresh (Codex P2 round 3, #9661):
      // changing the numeric selection makes the preview effect
      // fetch the fresh URL under a newer generation, superseding
      // any handler fetch. Wait (bounded) for that effect-owned
      // request to settle and propagate its outcome instead of
      // claiming success over a failed preview load.
      const genBefore = previewRequestGenRef.current;
      const deadline = Date.now() + 5000;
      let previewSettled = false;
      while (!isStale() && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 25));
        if (
          previewRequestGenRef.current !== genBefore &&
          !loadingRef.current
        ) {
          previewSettled = true;
          break;
        }
      }
      if (isStale()) {
        return refreshed;
      }
      if (
        !previewSettled ||
        errorKeyRef.current === ASSEMBLY_MSG.PREVIEW_FAILED
      ) {
        refreshed = false;
      }
    } else {
      // Fresh preview location (Codex P2, #9661): the assembled URL
      // is revision-pinned, and the template write advances the
      // page revision — remounting the old href would repaint the
      // pre-switch revision whenever the numeric preview template
      // is unchanged (or has no menu counterpart), so setTemplateId
      // cannot trigger the effect fetch. Fetch explicitly under
      // the shared preview generation, mirroring the revision-write
      // refresh, and clear any stale preview error on adoption
      // (round 3: the error stage outranks the href).
      const liveTemplateId = numericTarget ?? templateIdRef.current;
      if (liveTemplateId == null) {
        refreshed = false;
      } else {
        const previewGen = ++previewRequestGenRef.current;
        try {
          const loc = await fetchPreview(Number(itemId), liveTemplateId);
          if (isStale()) {
            return refreshed;
          }
          if (
            previewGen === previewRequestGenRef.current &&
            templateIdRef.current === liveTemplateId
          ) {
            const href = resolveAssemblerHref(loc.previewUrl);
            if (href == null) {
              refreshed = false;
            } else {
              setPreviewHref(href);
              setErrorKey(null);
            }
          }
        } catch {
          if (isStale()) {
            return refreshed;
          }
          if (
            previewGen === previewRequestGenRef.current &&
            templateIdRef.current === liveTemplateId
          ) {
            refreshed = false;
          }
        }
      }
    }
    if (isStale()) {
      return refreshed;
    }
    // Slot-canvas leg (Codex P2 round 4, #9661): the canvas load
    // effect keys on content/template identity, so an unchanged
    // numeric preview template never reloads slots after the PUT,
    // and a changed template's effect failure would otherwise be
    // ignored. Claim the canvas generation here (invalidating any
    // effect-owned read) and propagate the outcome like the
    // revision-write refresh does.
    const liveCanvasTemplateId = numericTarget ?? templateIdRef.current;
    if (liveCanvasTemplateId == null) {
      refreshed = false;
    } else {
      const canvasRefreshed = await applyCanvasRefresh(
        true,
        () => !isStale(),
        liveCanvasTemplateId,
      );
      if (isStale()) {
        return refreshed;
      }
      if (!canvasRefreshed) {
        refreshed = false;
      }
    }
    if (isStale()) {
      return refreshed;
    }
    setPreviewReloadTick((tick) => tick + 1);
    return refreshed;
  }

  /**
   * Confirm the persisted page-template switch (#9661): re-check
   * every guard live (session + selection gate), write through the
   * existing {@code changeTemplate} PUT under the same-tick lock,
   * then refresh fields, page layout/style overrides, and the
   * preview/canvas on the new template. A failed PUT keeps the
   * dialog open with its error; a failed refresh after a committed
   * PUT closes the dialog with the saved-but-unrefreshed notice
   * instead of claiming a clean success.
   */
  async function handleConfirmPageTemplateSwitch(): Promise<void> {
    if (pageTemplateSwitchLockRef.current) {
      return;
    }
    const itemId = activeContentIdRef.current ?? "";
    if (!itemId || fieldPayload == null) {
      return;
    }
    // Defense in depth (Codex P2 round 2): never PUT before the saved
    // override document has loaded and its warning was evaluated —
    // the dialog disables confirm while loading, and this live guard
    // covers the render gap.
    if (!pageOverridesSettledRef.current) {
      setPageTemplateSwitchError(
        message(ASSEMBLY_MSG.PAGE_TEMPLATE_SWITCH_BLOCKED),
      );
      return;
    }
    const blocked = pageTemplateSwitchBlockReason({
      isPage: isPageItem,
      previewOnly: previewOnlyRef.current,
      dirty: sessionDirtyRef.current,
      checkedOutToOther: pageLockOwner.length > 0,
      writeLocked: pageTemplateSwitchWriteLocked(),
      selectedId: pageTemplateSelectedId,
      currentId: pageTemplateCurrentId,
      allowedIds: pageTemplateChoices.map((row) => row.id),
    });
    if (blocked != null) {
      setPageTemplateSwitchError(pageTemplateSwitchBlockNotice(blocked));
      return;
    }
    const targetId = pageTemplateSelectedId.trim();
    const gen = ++pageTemplateSwitchGenRef.current;
    const isStale = (): boolean =>
      gen !== pageTemplateSwitchGenRef.current ||
      activeContentIdRef.current !== itemId;
    pageTemplateSwitchLockRef.current = true;
    setPageTemplateSwitchBusy(true);
    setPageTemplateSwitchError("");
    try {
      try {
        await changePersistedPageTemplate(itemId, targetId);
      } catch {
        if (!isStale()) {
          setPageTemplateSwitchError(
            message(EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_FAILED),
          );
        }
        return;
      }
      if (isStale()) {
        return;
      }
      const refreshed = await refreshAfterPageTemplateWrite(
        itemId,
        targetId,
        pageTemplateChoices.find((row) => row.id === targetId)?.name ?? "",
        isStale,
      );
      if (isStale()) {
        return;
      }
      setPageTemplateSwitchOpen(false);
      setPageTemplateSwitchError("");
      setPageTemplateSwitchWarning(null);
      if (refreshed) {
        setPageTemplateSwitchNoticeRole("status");
        setPageTemplateSwitchNotice(
          message(EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_SAVED),
        );
      } else {
        setPageTemplateSwitchNoticeRole("alert");
        setPageTemplateSwitchNotice(
          message(ASSEMBLY_MSG.PAGE_TEMPLATE_SWITCH_REFRESH_FAILED),
        );
      }
    } finally {
      if (!isStale()) {
        pageTemplateSwitchLockRef.current = false;
        setPageTemplateSwitchBusy(false);
      }
    }
  }

  /**
   * Create-template-from-page guard notices (#9802): same session
   * guards as the persisted switch, with create-specific copy for the
   * dirty case (the server transfers the SAVED page head content, so
   * unsaved edits must be saved/discarded first or the post-write
   * refresh would silently rebase over them).
   */
  function createFromPageBlockNotice(
    reason: PageTemplateSwitchBlockReason,
  ): string {
    if (reason === "dirty") {
      return message(ASSEMBLY_MSG.CREATE_FROM_PAGE_DIRTY);
    }
    if (reason === "checked-out") {
      return message(ASSEMBLY_MSG.PAGE_TEMPLATE_SWITCH_CHECKED_OUT, [
        pageLockOwner,
      ]);
    }
    return message(ASSEMBLY_MSG.PAGE_TEMPLATE_SWITCH_BLOCKED);
  }

  function handleOpenCreateTemplateFromPage(): void {
    if (contentId == null || fieldPayload == null) {
      return;
    }
    const sessionBlock = pageTemplateSwitchSessionBlock();
    if (sessionBlock != null) {
      setPageTemplateSwitchNoticeRole("alert");
      setPageTemplateSwitchNotice(createFromPageBlockNotice(sessionBlock));
      return;
    }
    setCreateFromPageError("");
    setCreateFromPageOpen(true);
  }

  function handleCancelCreateTemplateFromPage(): void {
    if (createFromPageBusy) {
      return;
    }
    createFromPageGenRef.current += 1;
    setCreateFromPageOpen(false);
    setCreateFromPageError("");
  }

  /**
   * Site NAME for the create-from-page write (#9802): the legacy
   * contract carries the site name in the pair's siteId field. Prefer
   * the loaded override context's siteName, then its folder path, and
   * finally the item-location lookup (mirroring the switch dialog's
   * folder resolution).
   */
  async function resolveCreateFromPageSiteName(itemId: string): Promise<string> {
    const ctx = pageOverrideContextRef.current;
    const siteName = ctx?.page.siteName?.trim() ?? "";
    if (siteName) {
      return siteName;
    }
    const fromFolder = siteNameFromFolderPath(ctx?.page.folderPath ?? "") ?? "";
    if (fromFolder) {
      return fromFolder;
    }
    try {
      const loc = await loadItemLocation(itemId);
      return siteNameFromFolderPath(loc.path ?? "") ?? "";
    } catch {
      return "";
    }
  }

  /**
   * Confirm create-template-from-page (#9802): re-check the session
   * guards live, resolve the site name, POST through {@code
   * createFromPage} under the same-tick lock (the server clones the
   * page's template, moves the page head content into it, and switches
   * the page), then run the shared post-write refresh. A rejected
   * write (invalid/duplicate name) keeps the dialog open with the
   * server's reason; a committed write with a failed refresh closes
   * the dialog with the saved-but-unrefreshed notice and still offers
   * the created-template landing.
   */
  async function handleConfirmCreateTemplateFromPage(
    templateName: string,
  ): Promise<void> {
    if (createFromPageLockRef.current) {
      return;
    }
    const itemId = activeContentIdRef.current ?? "";
    if (!itemId || fieldPayload == null) {
      return;
    }
    const sessionBlock = pageTemplateSwitchSessionBlock();
    if (sessionBlock != null) {
      setCreateFromPageError(createFromPageBlockNotice(sessionBlock));
      return;
    }
    const gen = ++createFromPageGenRef.current;
    const isStale = (): boolean =>
      gen !== createFromPageGenRef.current ||
      activeContentIdRef.current !== itemId;
    createFromPageLockRef.current = true;
    setCreateFromPageBusy(true);
    setCreateFromPageError("");
    try {
      const siteName = await resolveCreateFromPageSiteName(itemId);
      if (isStale()) {
        return;
      }
      if (!siteName) {
        setCreateFromPageError(message(ASSEMBLY_MSG.CREATE_FROM_PAGE_NO_SITE));
        return;
      }
      let created: { id: string; name: string };
      try {
        created = await createTemplateFromPage({
          pageId: itemId,
          siteId: siteName,
          templateName,
        });
      } catch (err) {
        if (!isStale() && !isSessionRedirectError(err)) {
          setCreateFromPageError(
            formatApiError(err, message(ASSEMBLY_MSG.CREATE_FROM_PAGE_FAILED)),
          );
        }
        return;
      }
      if (isStale()) {
        return;
      }
      const refreshed = await refreshAfterPageTemplateWrite(
        itemId,
        created.id,
        created.name,
        isStale,
        { clearTransferredHeadFields: true },
      );
      if (isStale()) {
        return;
      }
      setCreateFromPageOpen(false);
      setCreatedTemplateFromPage(created);
      if (refreshed) {
        setPageTemplateSwitchNoticeRole("status");
        setPageTemplateSwitchNotice(
          message(ASSEMBLY_MSG.CREATE_FROM_PAGE_DONE, [created.name]),
        );
      } else {
        setPageTemplateSwitchNoticeRole("alert");
        setPageTemplateSwitchNotice(
          message(ASSEMBLY_MSG.PAGE_TEMPLATE_SWITCH_REFRESH_FAILED),
        );
      }
    } finally {
      if (!isStale()) {
        createFromPageLockRef.current = false;
        setCreateFromPageBusy(false);
      }
    }
  }

  function openExplorerOrNavigate(href: string): void {
    (openExplorer ?? ((next: string) => navigate(next)))(href);
  }

  async function handleRename(): Promise<void> {
    if (contentId == null) {
      return;
    }
    if (previewOnlyRef.current) {
      setRenameDone(false);
      setRenameErrorKey(EDITOR_MSG.RENAME_UNAVAILABLE);
      setRenameErrorDetail("");
      return;
    }
    const invalidKey = assemblyRenameNameError(renameName);
    if (invalidKey != null) {
      setRenameDone(false);
      setRenameErrorKey(invalidKey);
      setRenameErrorDetail("");
      return;
    }
    const wanted = renameName.trim();
    const gen = lifecycleGenRef.current;
    setRenameBusy(true);
    setRenameDone(false);
    setRenameErrorKey(null);
    setRenameErrorDetail("");
    const itemId = String(contentId);
    try {
      if (!(await confirmDiscardForLeave()) || lifecycleRequestStale(gen, itemId)) {
        return;
      }
      const located = await loadItemLocation(itemId);
      if (previewOnlyRef.current || lifecycleRequestStale(gen, itemId)) {
        return;
      }
      const itemPath = String(located?.path ?? "").trim();
      if (!itemPath) {
        setRenameErrorKey(EDITOR_MSG.RENAME_NO_FOLDER);
        return;
      }
      await renameItem(itemPath, wanted);
      if (lifecycleRequestStale(gen, itemId)) {
        return;
      }
      const refreshed = await loadFields(itemId);
      if (lifecycleRequestStale(gen, itemId)) {
        return;
      }
      const loaded = assemblyListingName(refreshed);
      if (!renameLanded(wanted, loaded)) {
        setRenameErrorKey(EDITOR_MSG.RENAME_FAILED);
        return;
      }
      applyLifecycleReloadedFields(refreshed);
      setRenameName(loaded);
      setItemPath(itemPathAfterRename(itemPath, wanted));
      setRenameDone(true);
    } catch (err) {
      if (isSessionRedirectError(err) || lifecycleRequestStale(gen, itemId)) {
        return;
      }
      const errorKey = assemblyRenameErrorKey(editorRenameErrorReason(err));
      setRenameErrorKey(errorKey);
      setRenameErrorDetail(formatApiError(err, message(errorKey)));
      setRenameDone(false);
    } finally {
      if (gen === lifecycleGenRef.current) {
        setRenameBusy(false);
      }
    }
  }

  async function handleMoveOpen(): Promise<void> {
    if (contentId == null) {
      return;
    }
    if (previewOnlyRef.current) {
      setMoveErrorDetail("");
      setMoveErrorKey(EDITOR_MSG.MOVE_UNAVAILABLE);
      return;
    }
    const gen = lifecycleGenRef.current;
    const itemId = String(contentId);
    setMoveBusy(true);
    setMoveDone(false);
    setMoveErrorKey(null);
    setMoveErrorDetail("");
    try {
      const located = await loadItemLocation(itemId);
      if (previewOnlyRef.current || lifecycleRequestStale(gen, itemId)) {
        return;
      }
      const parent = parentFolderOfItemPath(located?.path);
      if (!parent) {
        setMoveErrorKey(EDITOR_MSG.MOVE_NOT_FOUND);
        return;
      }
      setMoveSourceParent(parent);
      setMoveOpen(true);
    } catch (err) {
      if (isSessionRedirectError(err) || lifecycleRequestStale(gen, itemId)) {
        return;
      }
      const errorKey = assemblyMoveErrorKey(editorMoveErrorReason(err));
      setMoveErrorKey(errorKey);
      setMoveErrorDetail(formatApiError(err, message(errorKey)));
    } finally {
      if (gen === lifecycleGenRef.current) {
        setMoveBusy(false);
      }
    }
  }

  async function handleMovePick(targetFolderPath: string): Promise<void> {
    setMoveOpen(false);
    if (contentId == null || previewOnlyRef.current) {
      return;
    }
    const target = targetFolderPath.trim();
    if (!target) {
      return;
    }
    if (cmsFoldersEqual(moveSourceParent, target)) {
      setMoveErrorDetail("");
      setMoveErrorKey(EDITOR_MSG.MOVE_SAME_FOLDER);
      return;
    }
    const gen = lifecycleGenRef.current;
    const itemId = String(contentId);
    setMoveBusy(true);
    setMoveDone(false);
    setMoveErrorKey(null);
    setMoveErrorDetail("");
    try {
      const located = await loadItemLocation(itemId);
      if (previewOnlyRef.current || lifecycleRequestStale(gen, itemId)) {
        return;
      }
      const source = String(located?.path ?? "").trim();
      const parent = parentFolderOfItemPath(source);
      if (!source || !parent) {
        setMoveErrorKey(EDITOR_MSG.MOVE_NOT_FOUND);
        return;
      }
      if (cmsFoldersEqual(parent, target)) {
        setMoveErrorKey(EDITOR_MSG.MOVE_SAME_FOLDER);
        return;
      }
      await moveItem(source, target);
      if (lifecycleRequestStale(gen, itemId)) {
        return;
      }
      setMoveSourceParent(target);
      setItemPath(itemPathAfterMove(source, target));
      setMoveDone(true);
    } catch (err) {
      if (isSessionRedirectError(err) || lifecycleRequestStale(gen, itemId)) {
        return;
      }
      const errorKey = assemblyMoveErrorKey(editorMoveErrorReason(err));
      setMoveErrorKey(errorKey);
      setMoveErrorDetail(formatApiError(err, message(errorKey)));
    } finally {
      if (gen === lifecycleGenRef.current) {
        setMoveBusy(false);
      }
    }
  }

  async function handleCopy(kind: EditorCopyKind): Promise<void> {
    if (contentId == null) {
      return;
    }
    if (previewOnlyRef.current) {
      setCopyErrorDetail("");
      setCopyErrorKey(EDITOR_MSG.COPY_UNAVAILABLE);
      return;
    }
    const itemId = String(contentId);
    const gen = lifecycleGenRef.current;
    const confirmFn = confirmCopy ?? editorConfirmDialogs.confirm;
    if (!(await confirmFn(message(assemblyCopyConfirmKey(kind))))) {
      return;
    }
    if (lifecycleRequestStale(gen, itemId)) {
      return;
    }
    if (
      !(await confirmDiscardForLeave()) ||
      lifecycleRequestStale(gen, itemId)
    ) {
      return;
    }
    await continueCopy(kind, gen, itemId);
  }

  async function continueCopy(
    kind: EditorCopyKind,
    gen: number,
    itemId: string,
  ): Promise<void> {
    if (contentId == null || lifecycleRequestStale(gen, itemId)) {
      return;
    }
    if (previewOnlyRef.current) {
      setCopyErrorKey(EDITOR_MSG.COPY_UNAVAILABLE);
      setCopyErrorDetail("");
      return;
    }
    setCopyBusy(true);
    setCopyErrorKey(null);
    setCopyErrorDetail("");
    try {
      const result =
        kind === "promotable"
          ? await copyPromotable(itemId)
          : await copyItem(itemId);
      if (lifecycleRequestStale(gen, itemId)) {
        return;
      }
      const nextId = assemblyCopyLandingId(result);
      if (nextId == null) {
        setCopyErrorKey(EDITOR_MSG.COPY_FAILED);
        setCopyErrorDetail("Copy result was missing item id");
        return;
      }
      if (
        !(await confirmDiscardForLeave()) ||
        lifecycleRequestStale(gen, itemId)
      ) {
        return;
      }
      switchOpenItem(nextId);
    } catch (err) {
      if (isSessionRedirectError(err) || lifecycleRequestStale(gen, itemId)) {
        return;
      }
      const errorKey = assemblyCopyErrorKey(editorCopyErrorReason(err));
      setCopyErrorKey(errorKey);
      setCopyErrorDetail(formatApiError(err, message(errorKey)));
    } finally {
      if (!lifecycleRequestStale(gen, itemId)) {
        setCopyBusy(false);
      }
    }
  }

  async function handleCopyToFolderOpen(): Promise<void> {
    if (contentId == null) {
      return;
    }
    if (previewOnlyRef.current) {
      setCopyErrorDetail("");
      setCopyErrorKey(EDITOR_MSG.COPY_UNAVAILABLE);
      return;
    }
    const gen = lifecycleGenRef.current;
    const itemId = String(contentId);
    setCopyBusy(true);
    setCopyFolderDone("");
    setCopyErrorKey(null);
    setCopyErrorDetail("");
    setCopyFolderServerError(null);
    try {
      const located = await loadItemLocation(itemId);
      if (previewOnlyRef.current || lifecycleRequestStale(gen, itemId)) {
        return;
      }
      const parent = parentFolderOfItemPath(located?.path);
      if (!parent) {
        setCopyErrorKey(EDITOR_MSG.COPY_NOT_FOUND);
        return;
      }
      setCopyFolderDefault(parent);
      setCopyFolderOpen(true);
    } catch (err) {
      if (isSessionRedirectError(err) || lifecycleRequestStale(gen, itemId)) {
        return;
      }
      const errorKey = assemblyCopyErrorKey(editorCopyErrorReason(err));
      setCopyErrorKey(errorKey);
      setCopyErrorDetail(formatApiError(err, message(errorKey)));
    } finally {
      if (gen === lifecycleGenRef.current) {
        setCopyBusy(false);
      }
    }
  }

  async function handleCopyToFolderPick(
    targetFolderPath: string,
  ): Promise<void> {
    setCopyFolderOpen(false);
    setCopyFolderServerError(null);
    if (contentId == null || previewOnlyRef.current) {
      return;
    }
    const target = targetFolderPath.trim();
    if (!target) {
      setCopyFolderDone("");
      setCopyErrorKey(EDITOR_MSG.COPY_BAD_REQUEST);
      setCopyErrorDetail("");
      return;
    }
    const gen = lifecycleGenRef.current;
    const itemId = String(contentId);
    setCopyBusy(true);
    setCopyFolderDone("");
    setCopyErrorKey(null);
    setCopyErrorDetail("");
    try {
      const located = await loadItemLocation(itemId);
      if (previewOnlyRef.current || lifecycleRequestStale(gen, itemId)) {
        return;
      }
      const source = String(located?.path ?? "").trim();
      if (!source) {
        setCopyErrorKey(EDITOR_MSG.COPY_NOT_FOUND);
        return;
      }
      await copyItemToFolder(source, target);
      if (lifecycleRequestStale(gen, itemId)) {
        return;
      }
      setCopyFolderDone(target);
    } catch (err) {
      if (isSessionRedirectError(err) || lifecycleRequestStale(gen, itemId)) {
        return;
      }
      const reason = editorCopyErrorReason(err);
      const errorKey = assemblyCopyErrorKey(reason);
      // HTTP 403/409 keep the picker open with the named error (#6772):
      // the open item is unchanged and no success notice is shown.
      if (reason === "forbidden" || reason === "conflict") {
        setCopyFolderServerError(`${message(errorKey)} ${target}`);
        setCopyFolderDefault(target);
        setCopyFolderOpen(true);
        setCopyFolderDone("");
        return;
      }
      setCopyErrorKey(errorKey);
      setCopyErrorDetail(formatApiError(err, message(errorKey)));
      setCopyFolderDone("");
    } finally {
      if (gen === lifecycleGenRef.current) {
        setCopyBusy(false);
      }
    }
  }

  async function handleRecycle(): Promise<void> {
    if (contentId == null || previewOnlyRef.current) {
      setRecycleErrorDetail("");
      setRecycleErrorKey(EDITOR_MSG.RECYCLE_UNAVAILABLE);
      return;
    }
    const itemId = String(contentId);
    const gen = lifecycleGenRef.current;
    const confirmFn = confirmRecycle ?? editorConfirmDialogs.confirm;
    if (!(await confirmFn(message(EDITOR_MSG.CONFIRM_RECYCLE)))) {
      return;
    }
    if (lifecycleRequestStale(gen, itemId)) {
      return;
    }
    if (
      !(await confirmDiscardForLeave()) ||
      lifecycleRequestStale(gen, itemId)
    ) {
      return;
    }
    await continueRecycle(gen, itemId);
  }

  function resetRecycleOutcome(): void {
    setRecycledContentId(null);
    setRecycleErrorKey(null);
    setRecycleErrorDetail("");
  }

  async function continueRecycle(gen: number, itemId: string): Promise<void> {
    if (
      contentId == null ||
      previewOnlyRef.current ||
      lifecycleRequestStale(gen, itemId)
    ) {
      return;
    }
    setRecycleBusy(true);
    resetRecycleOutcome();
    try {
      const target = await resolveRecycleTarget(itemId);
      if (previewOnlyRef.current || lifecycleRequestStale(gen, itemId)) {
        return;
      }
      const resolved = editorRecycleItemPath(target);
      if (!resolved.ok) {
        setRecycleErrorKey(assemblyRecycleErrorKey(resolved.reason));
        setRecycleErrorDetail("");
        return;
      }
      // Edits made after the recycle confirmation while the lookup ran
      // (#9368 Codex P2): reconfirm before the destructive DELETE.
      if (
        !(await confirmDiscardForLeave()) ||
        lifecycleRequestStale(gen, itemId)
      ) {
        return;
      }
      await recycleItem(resolved.path);
      if (lifecycleRequestStale(gen, itemId)) {
        return;
      }
      // Protect edits made during the DELETE window: if the author keeps a
      // newer draft, stay on the page rather than navigating and dropping it.
      if (
        !(await confirmDiscardForLeave()) ||
        lifecycleRequestStale(gen, itemId)
      ) {
        if (!lifecycleRequestStale(gen, itemId)) {
          setRecycledContentId(Number(itemId));
        }
        return;
      }
      setRecycledContentId(Number(itemId));
      openExplorerOrNavigate(assemblyRecycleRoute(resolved.path));
    } catch (err) {
      if (isSessionRedirectError(err) || lifecycleRequestStale(gen, itemId)) {
        return;
      }
      const errorKey = assemblyRecycleErrorKey(editorRecycleErrorReason(err));
      setRecycleErrorKey(errorKey);
      setRecycleErrorDetail(formatApiError(err, message(errorKey)));
    } finally {
      if (!lifecycleRequestStale(gen, itemId)) {
        setRecycleBusy(false);
      }
    }
  }

  /** Focus the recycle error when a recycle failure lands (#6773 parity). */
  useEffect(() => {
    if (recycleErrorKey != null && recycleErrorRef.current != null) {
      recycleErrorRef.current.focus();
    }
  }, [recycleErrorKey]);

  /** Restore the offered autosave draft into the painted overlay (no PUT). */
  function handleRestoreAutosave(): void {
    if (autosaveNotice == null || contentId == null) {
      return;
    }
    pendingRestoreDraftRef.current = { ...autosaveNotice.draft };
    restoreAttemptedRef.current = false;
    failedRestoreKeysRef.current = new Set();
    attemptPendingRestore();
    setAutosaveNotice(null);
    setAutosaveDiscarded(false);
    syncSessionDraft();
  }

  /** Discard the offered autosave draft and drop the stored entry. */
  function handleDiscardAutosave(): void {
    if (contentId == null) {
      return;
    }
    pendingRestoreDraftRef.current = null;
    failedRestoreKeysRef.current = new Set();
    restoreAttemptedRef.current = false;
    clearAutosavedEditorDraft(autosaveStore, String(contentId));
    setAutosaveNotice(null);
    setAutosaveDiscarded(true);
  }

  /**
   * Mode tab travel through the shared visualCanvas roving-tabindex helper
   * (#9069): arrows/Home/End move selection, tabindex, and focus together.
   */
  function handleModeTabKeyDown(
    event: React.KeyboardEvent,
    current: AssemblyEditorMode,
  ): void {
    const currentIndex = Math.max(0, availableModes.indexOf(current));
    const elements = availableModes.map(
      (mode) => modeTabRefs.current[mode] ?? null,
    );
    const nextIndex = handleRovingKeyDown(
      { key: event.key, preventDefault: () => event.preventDefault() },
      elements,
      currentIndex,
      { orientation: "horizontal" },
    );
    if (nextIndex == null) {
      return;
    }
    const next = availableModes[nextIndex];
    if (next !== current) {
      setEditorMode(next);
    }
  }

  /** Resolve a positive slot selection to a typed visualCanvas target. */
  function slotCanvasTarget(
    slotId: number | null,
    relId: number | null,
  ): CanvasTarget | null {
    if (
      slotId == null ||
      !Number.isInteger(slotId) ||
      slotId <= 0
    ) {
      return null;
    }
    if (relId != null && Number.isInteger(relId) && relId > 0) {
      return { kind: "slot", slotId, relationshipId: relId };
    }
    return { kind: "slot", slotId };
  }

  /** Post the typed host/select selection to the preview canvas (#9069). */
  function postCanvasSelectionToPreview(): void {
    if (canvasOrigin == null) return;
    const targetWindow = frameRef.current?.contentWindow;
    if (targetWindow == null) return;
    const target = slotCanvasTarget(selectedSlotId, selectedRelId);
    postCanvasMessage(
      targetWindow,
      createCanvasMessage("host/select", { target }),
      canvasOrigin,
    );
  }

  /** Post the typed host/viewport preset to the live preview (#9244). */
  function postPreviewViewportToPreview(): void {
    if (canvasOrigin == null || resolvedPreviewViewport == null) {
      return;
    }
    const targetWindow = frameRef.current?.contentWindow;
    if (targetWindow == null) {
      return;
    }
    const resolved = resolvedPreviewViewport;
    postCanvasMessage(
      targetWindow,
      createCanvasMessage("host/viewport", {
        presetId: resolved.id,
        width: resolved.width,
        ...(resolved.height != null ? { height: resolved.height } : {}),
      }),
      canvasOrigin,
    );
  }

  /** Post a typed host/hover target to the preview canvas (#9069). */
  function postCanvasHoverToPreview(target: CanvasTarget | null): void {
    if (canvasOrigin == null) return;
    const targetWindow = frameRef.current?.contentWindow;
    if (targetWindow == null) return;
    postCanvasMessage(
      targetWindow,
      createCanvasMessage("host/hover", { target }),
      canvasOrigin,
    );
  }

  /** Reply to an inline canvas commit with host/inline-ack (#9405). */
  function postCanvasInlineAck(
    fieldName: string,
    status: "saved" | "rejected",
    detail?: string,
    ackContentId?: string,
  ): void {
    if (canvasOrigin == null) return;
    const targetWindow = frameRef.current?.contentWindow;
    if (targetWindow == null) return;
    postCanvasMessage(
      targetWindow,
      createCanvasMessage("host/inline-ack", {
        fieldName,
        status,
        ...(detail ? { message: detail } : {}),
        ...(ackContentId ? { contentId: ackContentId } : {}),
      }),
      canvasOrigin,
    );
  }

  /** Page region name for a canvas drop target, or null for non-region targets. */
  function canvasDropRegionName(target: CanvasTarget): string | null {
    if (target.kind === "region") return target.regionId;
    if (target.kind === "widget") return target.regionId;
    return null;
  }

  function canvasDropTargetKeyFor(
    target: CanvasTarget | null,
    position: CanvasDropPosition | null,
    index: number | null,
  ): string | null {
    if (target == null) return null;
    return JSON.stringify({ target, position, index });
  }

  /**
   * Inline field commit from the preview iframe ({@code canvas/inline-commit}).
   * Validates the single field through the same overlay gates as Save fields,
   * persists through the item fields PUT, repaints from the server values, and
   * answers with {@code host/inline-ack} saved/rejected (#9405).
   */
  async function handleCanvasInlineCommit(
    fieldName: string,
    value: string,
    kind: CanvasInlineFieldKind | null,
    commitContentId: string | null,
  ): Promise<void> {
    const doc = getPreviewDocument(frameRef.current);
    const pageOwnerId = contentId == null ? "" : String(contentId);
    // Snippet fields carry their dependent item id in
    // data-assembly-content-id; the sender propagates it so the edit
    // persists to the snippet item through the same grouped
    // persistOverlayEdits path Save fields uses (never the page item).
    const hintedOwnerId = (commitContentId ?? "").trim();
    const ownerId = hintedOwnerId || pageOwnerId;
    if (contentId == null || fieldPayload == null || savingFields) {
      const detail = message(ASSEMBLY_MSG.FIELD_SAVE_FAILED);
      setFieldNoticeRole("alert");
      setFieldNotice(detail);
      postCanvasInlineAck(fieldName, "rejected", detail, ownerId || undefined);
      return;
    }
    // Resolve, normalize, and validate against the commit OWNER's field
    // set, not the page's: a snippet field may be absent from the page
    // fields entirely, and a same-named snippet field can differ in
    // kind/read-only/required from the page field. Loading the owner
    // (snippet) payload and its content-type schema mirrors how
    // persistOverlayEdits loads and saves the snippet item below
    // (#9439 round 2).
    let ownerFields = overlayFields;
    if (ownerId !== pageOwnerId) {
      try {
        const ownerPayload = await loadFields(ownerId);
        // Fail closed when the owner schema cannot be loaded (#9453):
        // payload-only classification silently drops schema-only metadata
        // (readOnly, required, kind/dataType/numericFloat), so reject the
        // commit via the same path as a loadFields failure instead.
        const ownerContentType = (ownerPayload.contentType ?? "").trim();
        if (!ownerContentType) {
          throw new Error("owner content type unavailable");
        }
        const ownerDetail = await loadType(ownerContentType);
        if (ownerDetail == null || !Array.isArray(ownerDetail.fields)) {
          throw new Error("owner content type schema unavailable");
        }
        ownerFields = contentOverlayFields(ownerPayload, ownerDetail.fields);
      } catch {
        const detail = message(ASSEMBLY_MSG.FIELD_SAVE_FAILED);
        setFieldNoticeRole("alert");
        setFieldNotice(detail);
        postCanvasInlineAck(fieldName, "rejected", detail, ownerId);
        return;
      }
    }
    const field = ownerFields.find((row) => row.name === fieldName);
    if (field == null || field.readOnly) {
      const detail = message(ASSEMBLY_MSG.FIELD_SAVE_FAILED);
      setFieldNoticeRole("alert");
      setFieldNotice(detail);
      postCanvasInlineAck(fieldName, "rejected", detail, ownerId);
      return;
    }
    void kind;
    const normalized = normalizeOverlayFieldValue(field, value);
    const dataType = overlayEditDataType(field);
    const edit: OverlayFieldEdit = {
      contentId: ownerId,
      name: fieldName,
      value: normalized,
      ...(dataType ? { dataType } : {}),
    };
    const savedKey = overlayEditKey(edit);
    const previousBaseline = fieldBaselineRef.current;
    // Other fields the author has edited but not yet saved (the sender
    // commits one field at a time) must survive this save: capture them
    // against the pre-save baseline now and re-apply after the repaint.
    const captureDirtyDraft = (): Record<string, string> => {
      const visible = collectVisibleFieldEdits(
        getPreviewDocument(frameRef.current),
        fieldBarNode(),
        pageOwnerId,
        ownerId === pageOwnerId
          ? overlayFields
          : [...overlayFields, ...ownerFields],
      );
      const draft: Record<string, string> = {};
      for (const dirty of changedOverlayEdits(visible, previousBaseline)) {
        const dirtyKey = overlayEditKey(dirty);
        if (dirtyKey !== savedKey) {
          draft[dirtyKey] = dirty.value;
        }
      }
      return draft;
    };
    const validation = validateFieldEdits(
      ownerFields,
      [edit],
      fieldBaselineRef.current,
    );
    if (validation.hasErrors) {
      const errors = buildFieldSaveErrors(ownerFields, validation);
      const notice =
        pickFieldSaveNotice(ownerFields, validation) ||
        message(ASSEMBLY_MSG.FIELD_SAVE_FAILED);
      // Owner-keyed refused restore: a same-named node owned by another
      // item must not take this owner's saved value (the name-based
      // restoreRefusedFieldEdits would write it into every same-named
      // node in the preview).
      const refused = ownerFields.filter(
        (row) =>
          validation.badNumbers.includes(row.name) ||
          validation.badDates.includes(row.name) ||
          validation.badDatetimes.includes(row.name) ||
          validation.badYesNo.includes(row.name),
      );
      if (doc != null && refused.length > 0) {
        restoreOverlayValuesForOwner(doc, refused, ownerId);
      }
      setFieldErrors(errors);
      markAssemblyFieldErrors(doc, errors);
      setFieldNoticeRole("alert");
      setFieldNotice(notice);
      postCanvasInlineAck(fieldName, "rejected", notice, ownerId);
      return;
    }
    const changes = changedOverlayEdits([edit], fieldBaselineRef.current);
    if (changes.length === 0) {
      setFieldErrors({});
      setFieldNoticeRole("status");
      setFieldNotice(message(ASSEMBLY_MSG.FIELD_SAVED));
      postCanvasInlineAck(
        fieldName,
        "saved",
        message(ASSEMBLY_MSG.FIELD_SAVED),
        ownerId,
      );
      return;
    }
    setFieldErrors({});
    setSavingFields(true);
    try {
      // The page item stays the persist owner: persistOverlayEdits groups
      // by edit contentId, loads/checks out/saves a snippet item for a
      // snippet edit, and returns the page payload unchanged for it.
      const saved = await persistOverlayEdits({
        ownerId: pageOwnerId,
        ownerPayload: fieldPayload,
        edits: changes,
        loadFields,
        saveFields,
        checkout,
      });
      // Capture drafts typed before/during the save BEFORE the repaint:
      // the repaint below restores server values, which would otherwise
      // silently discard every field except the one just saved.
      const dirtyDraft = captureDirtyDraft();
      setFieldPayload(saved);
      const savedOverlay = contentOverlayFields(saved, schemaFields);
      const savedServerValue =
        ownerId === pageOwnerId
          ? (savedOverlay.find((row) => row.name === fieldName)?.value ??
            normalized)
          : normalized;
      const savedDoc = getPreviewDocument(frameRef.current);
      if (savedDoc != null) {
        const hits = applyFieldOverlay(savedDoc, savedOverlay, pageOwnerId);
        setInlineFieldNames([...new Set(hits.map((hit) => hit.name))]);
      }
      const savedBar = fieldBarNode();
      // Merge only this save: untouched page fields and the saved field
      // adopt server values (owner-keyed, so a same-named snippet node
      // is never overwritten with the page value); dirty drafts are
      // re-applied afterwards and keep their pre-save baseline.
      const serverDraft: Record<string, string> = {};
      const savedBarFields: Array<{ name: string; value: string }> = [];
      for (const row of savedOverlay) {
        const pageKey = overlayEditKey({
          contentId: pageOwnerId,
          name: row.name,
        });
        if (!Object.prototype.hasOwnProperty.call(dirtyDraft, pageKey)) {
          serverDraft[pageKey] = row.value;
          savedBarFields.push({ name: row.name, value: row.value });
        }
      }
      if (ownerId !== pageOwnerId) {
        serverDraft[savedKey] = savedServerValue;
      }
      if (savedDoc != null) {
        applyOverlayDraft([savedDoc], serverDraft);
      }
      if (savedBar != null) {
        applyOverlayDraft([savedBar], serverDraft);
        // The field bar is single-owner (page fields only), so the
        // name-based restore also reaches any bar node whose
        // content-id marker is absent.
        if (savedBarFields.length > 0) {
          restoreOverlayValues(savedBar, savedBarFields);
        }
      }
      const nextBaseline = snapshotFieldBaseline(pageOwnerId, [
        savedDoc,
        savedBar,
      ]);
      for (const dirtyKey of Object.keys(dirtyDraft)) {
        if (previousBaseline.has(dirtyKey)) {
          nextBaseline.set(dirtyKey, previousBaseline.get(dirtyKey) as string);
        } else {
          nextBaseline.delete(dirtyKey);
        }
      }
      nextBaseline.set(savedKey, savedServerValue);
      fieldBaselineRef.current = nextBaseline;
      if (Object.keys(dirtyDraft).length > 0) {
        applyOverlayDraft([savedDoc, savedBar], dirtyDraft);
        syncSessionDraft();
      }
      setFieldErrors({});
      setFieldNoticeRole("status");
      setFieldNotice(message(ASSEMBLY_MSG.FIELD_SAVED));
      postCanvasInlineAck(
        fieldName,
        "saved",
        message(ASSEMBLY_MSG.FIELD_SAVED),
        ownerId,
      );
    } catch (err) {
      const detail = message(
        assemblySaveErrorReason(err) === "stale"
          ? ASSEMBLY_MSG.FIELD_SAVE_STALE
          : ASSEMBLY_MSG.FIELD_SAVE_FAILED,
      );
      const dirtyDraft = captureDirtyDraft();
      const failedDoc = getPreviewDocument(frameRef.current);
      if (failedDoc != null) {
        // Owner-keyed restore of the failed commit's owner fields only:
        // the name-based restore would write this owner's values into a
        // same-named node owned by another item (only dirty keys were
        // repaired afterwards), violating the owner-keyed invariant of
        // the success path above (#9439 round 2).
        restoreOverlayValuesForOwner(failedDoc, ownerFields, ownerId);
        if (Object.keys(dirtyDraft).length > 0) {
          applyOverlayDraft([failedDoc], dirtyDraft);
        }
      }
      setFieldErrors({});
      setFieldNoticeRole("alert");
      setFieldNotice(detail);
      postCanvasInlineAck(fieldName, "rejected", detail, ownerId);
    } finally {
      setSavingFields(false);
    }
  }

  /** Track a validated canvas/drop-target; locked or unknown regions never advertise a drop. */
  function handleCanvasDropTarget(
    target: CanvasTarget | null,
    position: CanvasDropPosition | null,
    index: number | null,
  ): void {
    if (target == null) {
      setCanvasDropTargetKey(null);
      return;
    }
    const regionName = canvasDropRegionName(target);
    if (regionName == null) {
      setCanvasDropTargetKey(null);
      return;
    }
    const region = pageRegions.find((row) => row.name === regionName);
    if (region == null || isPageRegionLocked(region)) {
      setCanvasDropTargetKey(null);
      return;
    }
    setCanvasDropTargetKey(canvasDropTargetKeyFor(target, position, index));
  }

  /**
   * Apply a validated canvas/drop ({@code canvas/drop}) to unlocked page
   * regions: shared assets place through {@code placeSharedAssetWidget} and
   * widgets reorder/add through the guarded page region helpers. Locked
   * regions are refused with the locked hint and never change (#9405).
   */
  function handleCanvasDrop(
    target: CanvasTarget,
    item: CanvasDragItem,
    position: CanvasDropPosition | null,
    index: number | null,
  ): void {
    setCanvasDropTargetKey(null);
    void index;
    const regionName = canvasDropRegionName(target);
    if (regionName == null) {
      return;
    }
    const region = pageRegions.find((row) => row.name === regionName);
    if (region == null) {
      return;
    }
    if (isPageRegionLocked(region)) {
      setLayoutOverrideNoticeRole("alert");
      setLayoutOverrideNotice(message(ASSEMBLY_MSG.REGION_LOCKED_HINT));
      return;
    }
    if (item.kind === "asset") {
      const segments = item.path
        .replace(/\\/g, "/")
        .replace(/^\/+/, "")
        .split("/")
        .filter(Boolean);
      const assetName = (
        item.name ?? segments[segments.length - 1] ?? ""
      ).trim();
      if (!assetName) {
        setLayoutOverrideNoticeRole("alert");
        setLayoutOverrideNotice(message(ASSEMBLY_MSG.ASSET_PLACE_FAILED));
        return;
      }
      // The sender propagates the drag payload's authoritative asset
      // content type/id; the extension guess is only a fallback for
      // payloads that carry none.
      const authoritativeType = (item.type ?? "").trim();
      const authoritativeAssetId = (item.assetId ?? "").trim();
      const placed = placeSharedAssetWidget(
        pageRegions,
        regionName,
        {
          assetPath: item.path,
          name: assetName,
          type: authoritativeType || canvasAssetContentType(item.path),
          ...(authoritativeAssetId ? { assetId: authoritativeAssetId } : {}),
        },
        layoutWidgetOptions,
      );
      if (!placed.placed || placed.regions === pageRegions) {
        setLayoutOverrideNoticeRole("alert");
        setLayoutOverrideNotice(message(ASSEMBLY_MSG.ASSET_PLACE_FAILED));
        return;
      }
      applyLayoutOverrideRegions(placed.regions);
      setLayoutOverrideNoticeRole("status");
      setLayoutOverrideNotice(message(ASSEMBLY_MSG.ASSET_PLACED));
      return;
    }
    if (item.kind === "widget-move") {
      // Cross-region canvas moves (#9370): the guarded helper accepts
      // unlocked source/target regions and refuses locked or
      // out-of-range moves unchanged; same-region moves keep the
      // existing reorder path below.
      if (item.sourceRegionId != null && item.sourceRegionId !== regionName) {
        const sourceRegion = pageRegions.find(
          (row) => row.name === item.sourceRegionId,
        );
        const sourceWidget = sourceRegion?.widgets[item.sourceWidgetIndex];
        const crossTargetIndex =
          target.kind === "widget"
            ? region.widgets.findIndex(
                (row) =>
                  (row.id ?? "").trim() === target.widgetId ||
                  (row.name ?? "").trim() === target.widgetId,
              )
            : -1;
        const next = movePageRegionWidgetToRegion(
          pageRegions,
          item.sourceRegionId,
          item.sourceWidgetIndex,
          regionName,
          crossTargetIndex >= 0
            ? crossTargetIndex + (position === "after" ? 1 : 0)
            : undefined,
        );
        if (next === pageRegions) {
          return;
        }
        applyLayoutOverrideRegions(next);
        setLayoutOverrideNoticeRole("status");
        setLayoutOverrideNotice(
          message(ASSEMBLY_MSG.REGION_WIDGET_MOVED_TO_REGION, [
            sourceWidget?.name?.trim() ||
              sourceWidget?.type?.trim() ||
              "widget",
            regionName,
          ]),
        );
        return;
      }
      if (item.sourceRegionId == null) {
        return;
      }
      const moveTargetIndex =
        target.kind === "widget"
          ? region.widgets.findIndex(
              (row) =>
                (row.id ?? "").trim() === target.widgetId ||
                (row.name ?? "").trim() === target.widgetId,
            )
          : -1;
      if (target.kind === "widget" && moveTargetIndex < 0) {
        return;
      }
      let toIndex: number;
      if (moveTargetIndex >= 0) {
        toIndex =
          position === "after" ? moveTargetIndex + 1 : moveTargetIndex;
        if (item.sourceWidgetIndex < moveTargetIndex) {
          toIndex -= 1;
        }
      } else {
        toIndex = region.widgets.length - 1;
      }
      const next = reorderPageRegionWidget(
        pageRegions,
        regionName,
        item.sourceWidgetIndex,
        toIndex,
      );
      if (next === pageRegions) {
        return;
      }
      applyLayoutOverrideRegions(next);
      return;
    }
    if (item.kind === "widget") {
      const targetWidgetIndex =
        target.kind === "widget"
          ? region.widgets.findIndex(
              (row) =>
                (row.id ?? "").trim() === target.widgetId ||
                (row.name ?? "").trim() === target.widgetId,
            )
          : -1;
      const sourceWidgetIndex =
        item.sourceRegionId == null || item.sourceRegionId === regionName
          ? region.widgets.findIndex(
              (row) =>
                (item.sourceWidgetId != null &&
                  (row.id ?? "").trim() === item.sourceWidgetId) ||
                (item.sourceWidgetId == null &&
                  item.name != null &&
                  (row.name ?? "").trim() === item.name),
            )
          : -1;
      if (targetWidgetIndex >= 0 && sourceWidgetIndex >= 0) {
        let toIndex =
          position === "after" ? targetWidgetIndex + 1 : targetWidgetIndex;
        if (sourceWidgetIndex < targetWidgetIndex) {
          toIndex -= 1;
        }
        const next = reorderPageRegionWidget(
          pageRegions,
          regionName,
          sourceWidgetIndex,
          toIndex,
        );
        if (next === pageRegions) {
          return;
        }
        applyLayoutOverrideRegions(next);
        return;
      }
      const next = addPageRegionWidget(pageRegions, regionName, {
        name: item.name ?? item.definitionId,
        type: item.definitionId,
      });
      if (next === pageRegions) {
        return;
      }
      applyLayoutOverrideRegions(next);
      return;
    }
  }

  // Mirror host selection changes into the preview iframe as typed
  // host/select protocol messages.
  useEffect(() => {
    if (canvasOrigin == null || previewHref == null) return;
    postCanvasSelectionToPreview();
    // postCanvasSelectionToPreview reads the current selection state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    canvasOrigin,
    previewHref,
    previewReloadTick,
    selectedSlotId,
    selectedRelId,
  ]);

  // Mirror viewport preset changes into the live preview iframe as typed
  // host/viewport protocol messages (#9244). Invalid custom widths
  // (resolved == null) post nothing; the frame keeps its last width.
  // Gated on the frame-load tick (#9259): a reload-tick remount must not
  // post before the new preview document loads and registers its canvas
  // listener — the message would be dropped. The iframe onLoad bumps
  // the tick, which reposts the latest resolved preset; preset changes
  // on an already-loaded frame post immediately through the same effect.
  useEffect(() => {
    if (previewFrameLoadTick === 0 || canvasOrigin == null || previewHref == null) return;
    postPreviewViewportToPreview();
    // postPreviewViewportToPreview reads the resolved viewport state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasOrigin, previewHref, previewFrameLoadTick, resolvedPreviewViewport]);

  // Layout/Style override undo/redo shortcuts (#9244): Ctrl/Cmd+Z,
  // Ctrl/Cmd+Shift+Z (and Ctrl/Cmd+Y) act on the active mode's history
  // only, and never hijack focused text inputs — the shared helper
  // returns null inside input/textarea/select/contenteditable, where
  // native text undo wins. Content mode has no override history.
  useEffect(() => {
    if (typeof document === "undefined") return;
    const onKeyDown = (event: KeyboardEvent): void => {
      applyOverrideHistoryShortcut(
        event,
        {
          saving: savingPageOverrides,
          mode: editorMode,
          canUndoLayout: canUndoOverrideHistory(layoutOverrideHistory),
          canRedoLayout: canRedoOverrideHistory(layoutOverrideHistory),
          canUndoStyle: canUndoOverrideHistory(styleOverrideHistory),
          canRedoStyle: canRedoOverrideHistory(styleOverrideHistory),
        },
        {
          "undo-layout": handleUndoLayoutOverrides,
          "redo-layout": handleRedoLayoutOverrides,
          "undo-style": handleUndoStyleOverrides,
          "redo-style": handleRedoStyleOverrides,
        },
      );
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
    // Re-subscribe when the histories/mode change so shortcuts always
    // act on the latest present state (design-editor peer pattern).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    editorMode,
    savingPageOverrides,
    layoutOverrideHistory,
    styleOverrideHistory,
  ]);

  // Canvas -> host typed messages (#9322, #9405): exact-origin +
  // iframe-source + schema validation through the shared visualCanvas
  // protocol. The injected preview sender bridge posts canvas/select on
  // click, canvas/hover on pointer move, canvas/inline-commit on inline
  // field change/blur, and canvas/drop-target / canvas/drop on drags;
  // targets are checked against the loaded canvas so a stale or unknown
  // slot id never selects a slot the host does not know.
  useEffect(() => {
    return subscribeCanvasHostSelection({
      targetWindow: typeof window === "undefined" ? null : window,
      origin: canvasOrigin,
      source: frameRef.current?.contentWindow ?? null,
      slots: canvas?.slots ?? [],
      onSelect: (slotId, relationshipId) => {
        setSelectedSlotId(slotId);
        setSelectedRelId(relationshipId);
        if (slotId != null) {
          setSlotNotice(null);
        }
      },
      onHover: (slotId) => setCanvasHoverSlotId(slotId),
      onDropTarget: (target, position, index) =>
        handleCanvasDropTarget(target, position, index),
      onDrop: (target, item, position, index) =>
        handleCanvasDrop(target, item, position, index),
      onInlineCommit: (fieldName, value, kind, contentId) => {
        void handleCanvasInlineCommit(fieldName, value, kind, contentId);
      },
    });
  }, [
    canvas,
    canvasOrigin,
    previewHref,
    previewReloadTick,
    pageRegions,
    layoutWidgetOptions,
    overlayFields,
    fieldPayload,
    savingFields,
    schemaFields,
    layoutOverrideHistory,
  ]);

  // Return focus to the compare opener after the overlay closes (#9069).
  useEffect(() => {
    if (compareOpen) return;
    const restore = compareRestoreRef.current;
    compareRestoreRef.current = null;
    restore?.();
  }, [compareOpen]);

  return (
    <div
      className={styles.root}
      data-testid="assembly-host"
      data-item-class={itemClass}
      data-item-host={itemHost}
      data-item-path={itemPath || undefined}
      data-canvas-drop-target={canvasDropTargetKey ?? undefined}
    >
      {publishConfirmDialogs.element}
      {editorConfirmDialogs.element}
      {pageTemplateSwitchOpen ? (
        <PageTemplateSwitchDialog
          choices={pageTemplateChoices}
          currentId={pageTemplateCurrentId}
          currentName={
            pageTemplateChoices.find(
              (row) => row.id === pageTemplateCurrentId,
            )?.name ?? null
          }
          value={pageTemplateSelectedId}
          onChange={handlePageTemplateSwitchSelect}
          warning={pageTemplateSwitchWarning}
          warningLoading={pageTemplateSwitchWarningLoading}
          busy={pageTemplateSwitchBusy}
          error={pageTemplateSwitchError}
          onConfirm={() => void handleConfirmPageTemplateSwitch()}
          onCancel={handleCancelPageTemplateSwitch}
        />
      ) : null}
      {createFromPageOpen ? (
        <CreateTemplateFromPageDialog
          busy={createFromPageBusy}
          error={createFromPageError}
          onConfirm={(templateName) =>
            void handleConfirmCreateTemplateFromPage(templateName)
          }
          onCancel={handleCancelCreateTemplateFromPage}
        />
      ) : null}
      <header className={styles.bar} data-testid="assembly-overlay">
        <span className={styles.title}>{message(ASSEMBLY_MSG.TITLE)}</span>
        <span className={styles.badge}>{message(ASSEMBLY_MSG.BADGE_PREVIEW)}</span>
        {contentId != null ? (
          <span className={styles.meta} data-testid="assembly-content-id">
            <span className={styles.label}>{message(ASSEMBLY_MSG.CONTENT_ID)}</span>
            {contentId}
          </span>
        ) : null}
        {errorKey === ASSEMBLY_MSG.TEMPLATE_MISMATCH && requestedTemplateId != null ? (
          <span className={styles.meta} data-testid="assembly-requested-template">
            <span className={styles.label}>{message(ASSEMBLY_MSG.TEMPLATE_LABEL)}</span>
            {requestedTemplateId}
          </span>
        ) : null}
        {templates.length > 0 ? (
          <label>
            <span className={styles.label}>
              {message(ASSEMBLY_MSG.PAGE_TEMPLATE_PREVIEW_LABEL)}
            </span>
            <select
              className={styles.select}
              data-testid="assembly-template-select"
              aria-label={message(ASSEMBLY_MSG.PAGE_TEMPLATE_PREVIEW_LABEL)}
              value={templateId ?? ""}
              // Erlang P2 (#9369): no template switch while a
              // revision write (or its refresh retry) owns the item;
              // the onChange ref guard below covers the render gap
              // before this disabled state lands.
              disabled={
                publishActionPending || restoreBusy || revisionRefreshBusy
              }
              onChange={(e) => {
                if (
                  revisionWriteLockRef.current ||
                  publishActionLockRef.current
                ) {
                  return;
                }
                const next = parsePositiveInt(e.target.value);
                setTemplateId(next);
              }}
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
        ) : selectedLabel || templateId != null || requestedTemplateId != null ? (
          <span className={styles.meta} data-testid="assembly-template-id">
            <span className={styles.label}>
              {message(ASSEMBLY_MSG.PAGE_TEMPLATE_PREVIEW_LABEL)}
            </span>
            {selectedLabel ?? templateId ?? requestedTemplateId}
          </span>
        ) : null}
        {isPageItem && !previewOnly && contentId != null && fieldPayload != null ? (
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-change-page-template"
            disabled={
              pageTemplateSwitchLoading ||
              pageTemplateSwitchBusy ||
              createFromPageBusy
            }
            onClick={() => void handleOpenPageTemplateSwitch()}
          >
            {message(EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_TITLE)}
          </button>
        ) : null}
        {isPageItem && !previewOnly && contentId != null && fieldPayload != null ? (
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-create-template-from-page"
            disabled={createFromPageBusy || pageTemplateSwitchBusy}
            onClick={handleOpenCreateTemplateFromPage}
          >
            {message(ASSEMBLY_MSG.CREATE_FROM_PAGE_ACTION)}
          </button>
        ) : null}
        <span
          className={styles.meta}
          role={pageTemplateSwitchNoticeRole}
          tabIndex={-1}
          data-testid="assembly-page-template-switch-notice"
        >
          {pageTemplateSwitchNotice ?? ""}
        </span>
        {createdTemplateFromPage ? (
          <a
            className={styles.slotBtn}
            href={buildDesignPageTemplateUrl(
              createdTemplateFromPage.name,
              createdTemplateFromPage.id,
            )}
            data-testid="assembly-open-created-template"
          >
            {message(ASSEMBLY_MSG.CREATE_FROM_PAGE_OPEN_TEMPLATE)}
          </a>
        ) : null}
        <span className={styles.note}>{message(ASSEMBLY_MSG.NOTE)}</span>
        <button
          type="button"
          className={styles.slotBtn}
          data-testid="assembly-preview-only-toggle"
          aria-pressed={previewOnly}
          onClick={() => togglePreviewOnly(!previewOnly)}
        >
          {message(
            previewOnly ? ASSEMBLY_MSG.EDIT_OUTLINES : ASSEMBLY_MSG.PREVIEW_ONLY,
          )}
        </button>
        <button
          type="button"
          className={styles.close}
          data-testid="assembly-close"
          onClick={() => {
            if (typeof window !== "undefined") {
              window.close();
            }
          }}
        >
          {message(ASSEMBLY_MSG.CLOSE)}
        </button>
      </header>
      <div
        className={styles.workflowBar}
        data-testid="assembly-workflow-bar"
        role="group"
        aria-label={message(ASSEMBLY_MSG.WORKFLOW_BAR)}
      >
        <span className={styles.label}>
          {message(ASSEMBLY_MSG.WORKFLOW_STATE)}
        </span>
        {workflowState?.stateName ? (
          <span
            className={styles.workflowState}
            data-testid="assembly-workflow-state"
          >
            {workflowState.stateName}
          </span>
        ) : workflowLoading ? (
          <span data-testid="assembly-workflow-loading">
            {message(ASSEMBLY_MSG.WORKFLOW_LOADING)}
          </span>
        ) : null}
        <span className={styles.meta} data-testid="assembly-checkout-owner">
          {fieldPayload?.checkoutUser?.trim()
            ? `${message(ASSEMBLY_MSG.CHECKOUT_OWNER)} ${fieldPayload.checkoutUser.trim()}`
            : message(ASSEMBLY_MSG.CHECKOUT_NONE)}
        </span>
        <button
          type="button"
          className={styles.slotBtn}
          data-testid="assembly-checkout"
          disabled={
            contentId == null || workflowRunning || publishActionPending
          }
          onClick={() => void runCheckOut()}
        >
          {message(ASSEMBLY_MSG.CHECKOUT_ACTION)}
        </button>
        <button
          type="button"
          className={styles.slotBtn}
          data-testid="assembly-checkin"
          disabled={
            contentId == null || workflowRunning || publishActionPending
          }
          onClick={() => void runCheckIn()}
        >
          {message(ASSEMBLY_MSG.CHECKIN_ACTION)}
        </button>
        {showForceCheckin ? (
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-force-checkin"
            disabled={
              forceCheckinBusy ||
              publishActionPending ||
              lifecycleBusy ||
              workflowRunning ||
              loading ||
              fieldPayload == null ||
              savingFields ||
              postScheduleRefreshBusy ||
              revisionRefreshError != null ||
              incrementalApproveBusy ||
              incrementalUnapproveBusy ||
              incrementalRemoveBusy ||
              slotMutationBusy
            }
            onClick={() => void handleForceCheckin()}
          >
            {message(EDITOR_MSG.FORCE_CHECKIN)}
          </button>
        ) : null}
        <span
          className={styles.meta}
          role="status"
          tabIndex={-1}
          data-testid="assembly-force-checkin-done"
        >
          {forceCheckinDone ? message(ASSEMBLY_MSG.CHECKIN_DONE) : ""}
        </span>
        {forceCheckinErrorKey ? (
          <span role="alert" data-testid="assembly-force-checkin-error">
            {message(forceCheckinErrorKey)}
            {forceCheckinErrorDetail ? ` ${forceCheckinErrorDetail}` : ""}
          </span>
        ) : null}
        <button
          type="button"
          className={styles.slotBtn}
          data-testid="assembly-workflow-refresh"
          disabled={contentId == null || workflowLoading || workflowRunning}
          onClick={() => void runRefreshPageState()}
        >
          {message(ASSEMBLY_MSG.WORKFLOW_REFRESH)}
        </button>
        {showScheduledTransitions ? (
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-scheduled-transitions-toggle"
            aria-expanded={scheduledTransitionsOpen}
            aria-controls="editor-scheduled-transitions-panel"
            disabled={
              scheduledTransitionsBusy ||
              loading ||
              postScheduleRefreshBusy ||
              fieldPayload == null
            }
            onClick={() => void handleScheduledTransitionsOpen()}
          >
            {message(
              scheduledTransitionsOpen
                ? EDITOR_MSG.SCHEDULED_TRANSITIONS_HIDE
                : EDITOR_MSG.SCHEDULED_TRANSITIONS_OPEN,
            )}
          </button>
        ) : null}
        {showDelegation ? (
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-delegation-toggle"
            aria-expanded={delegationOpen}
            aria-controls="editor-workflow-delegation-panel"
            disabled={
              delegationBusy || delegationLoading || loading || fieldPayload == null
            }
            onClick={() => void handleDelegationOpen()}
          >
            {message(
              delegationOpen
                ? EDITOR_MSG.DELEGATION_HIDE
                : EDITOR_MSG.DELEGATION_OPEN,
            )}
          </button>
        ) : null}
        {showWorkflowHistory ? (
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-workflow-history-toggle"
            aria-expanded={workflowHistoryOpen}
            aria-controls="editor-workflow-history-panel"
            disabled={workflowHistoryBusy || loading || fieldPayload == null}
            onClick={() => void handleWorkflowHistoryOpen()}
          >
            {message(
              workflowHistoryOpen
                ? EDITOR_MSG.WORKFLOW_HISTORY_HIDE
                : EDITOR_MSG.WORKFLOW_HISTORY_OPEN,
            )}
          </button>
        ) : null}
        {showRelatedContent ? (
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-related-toggle"
            aria-expanded={relatedContentOpen}
            aria-controls="assembly-related-panel"
            disabled={loading || fieldPayload == null}
            onClick={() => setRelatedContentOpen((open) => !open)}
          >
            {message(EDITOR_MSG.RELATED_TITLE)}
          </button>
        ) : null}
        {showSiteImpact ? (
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-site-impact-toggle"
            aria-expanded={siteImpactOpen}
            aria-controls="editor-site-impact-panel"
            disabled={loading || fieldPayload == null}
            onClick={() => setSiteImpactOpen((open) => !open)}
          >
            {message(
              siteImpactOpen
                ? EDITOR_MSG.SITE_IMPACT_HIDE
                : EDITOR_MSG.SITE_IMPACT_SHOW,
            )}
          </button>
        ) : null}
        {showTranslations ? (
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-translations-toggle"
            aria-expanded={translationsOpen}
            aria-controls="assembly-translations-panel"
            disabled={loading || fieldPayload == null}
            onClick={() => setTranslationsOpen((open) => !open)}
          >
            {message(EXPLORER_MSG.TRANSLATIONS_TITLE)}
          </button>
        ) : null}
        {showRestore ? (
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-restore-toggle"
            aria-expanded={restoreOpen}
            aria-controls="assembly-restore-panel"
            disabled={
              restoreBusy ||
              loading ||
              fieldPayload == null ||
              postScheduleRefreshBusy ||
              publishActionPending ||
              lifecycleBusy ||
              workflowRunning ||
              savingFields ||
              savingPageOverrides ||
              revisionRefreshError != null ||
              incrementalApproveBusy ||
              incrementalUnapproveBusy ||
              incrementalRemoveBusy ||
              slotMutationBusy ||
              assetActionBusyKey != null
            }
            onClick={() => void handleRestoreOpen()}
          >
            {message(
              restoreOpen ? EDITOR_MSG.RESTORE_HIDE : EDITOR_MSG.RESTORE_OPEN,
            )}
          </button>
        ) : null}
        <div className={styles.workflowPanel}>
          <EditorWorkflowPanel
            stateName={workflowState?.stateName}
            triggers={transitionTriggers}
            comment={workflowComment}
            onCommentChange={setWorkflowComment}
            assignees={workflowAssignees}
            assigneeDraft={workflowAssigneeDraft}
            onAssigneeDraftChange={setWorkflowAssigneeDraft}
            onAddAssignee={addWorkflowAssignee}
            onRemoveAssignee={removeWorkflowAssignee}
            assigneeRequiredTriggers={assigneeRequiredTriggers}
            onTransition={(trigger) => void runWorkflowTransitionEditor(trigger)}
            busy={
              previewOnly ||
              workflowRunning ||
              postScheduleRefreshBusy ||
              // Codex P2 (#9369): transitions stay disabled while a
              // revision/publish write owns the item.
              publishActionPending ||
              workflowAssigneeDialog != null
            }
            transitionRunning={workflowRunning}
            showAssignees={!previewOnly}
            commentRequiredTriggers={effectiveCommentRequiredTriggers}
            loadErrorKey={
              contentId != null &&
              !workflowLoading &&
              workflowState == null
                ? ASSEMBLY_MSG.WORKFLOW_LOAD_FAILED
                : null
            }
            onRetryLoad={() => void runRefreshPageState()}
          />
        </div>
        {workflowNotice ? (
          <span
            role={workflowNoticeRole}
            data-testid="assembly-workflow-notice"
          >
            {workflowNotice}
          </span>
        ) : null}
        {scheduleLoadError ? (
          <span role="alert" data-testid="assembly-schedule-error">
            {scheduleLoadError}
          </span>
        ) : null}
        {clearScheduleLoadError ? (
          <span role="alert" data-testid="assembly-clear-schedule-error">
            {clearScheduleLoadError}
          </span>
        ) : null}
        {scheduleDone ? (
          <span role="status" data-testid="assembly-schedule-done">
            {message(EDITOR_MSG.SCHEDULE_DONE)}
          </span>
        ) : null}
        {clearScheduleDone ? (
          <span role="status" data-testid="assembly-clear-schedule-done">
            {message(EDITOR_MSG.CLEAR_SCHEDULE_DONE)}
          </span>
        ) : null}
        {scheduleRefreshError ? (
          <span role="alert" data-testid="assembly-schedule-refresh-error">
            {scheduleRefreshError}{" "}
            <button
              type="button"
              className={styles.slotBtn}
              data-testid="assembly-schedule-refresh-retry"
              disabled={postScheduleRefreshBusy}
              onClick={() => void handleRetryScheduleRefresh()}
            >
              {message(ASSEMBLY_MSG.WORKFLOW_REFRESH)}
            </button>
          </span>
        ) : null}
      </div>
      {showScheduledTransitions && scheduledTransitionsOpen ? (
        <section
          className={styles.scheduledTransitionsPanel}
          data-testid="assembly-scheduled-transitions-section"
        >
          <EditorScheduledTransitionsPanel
            entries={scheduledTransitionEntries(scheduledTransitionsDates)}
            loading={scheduledTransitionsBusy}
            loadErrorKey={scheduledTransitionsLoadErrorKey}
            loadErrorDetail={scheduledTransitionsLoadErrorDetail}
            onRetryLoad={() => void loadScheduledTransitionsDates()}
            canSet={canSetScheduledTransitions}
            busy={
              scheduleBusy ||
              scheduleSaving ||
              clearScheduleBusy ||
              clearScheduleSaving ||
              postScheduleRefreshBusy ||
              savingFields ||
              savingPageOverrides
            }
            onSetSchedule={() => void handleOpenSchedule()}
            onClearSchedule={() => void handleOpenClearSchedule()}
          />
        </section>
      ) : null}
      {showDelegation && delegationOpen ? (
        <section
          className={styles.companionPanel}
          data-testid="assembly-delegation-section"
        >
          <EditorDelegationPanel
            current={delegationCurrent}
            draft={delegationDraft}
            input={delegationInput}
            onInputChange={setDelegationInput}
            onAdd={() => addDelegation()}
            onRemove={(name) => removeDelegation(name)}
            onSave={() => void handleSaveDelegation()}
            onCancel={() => cancelDelegation()}
            busy={
              delegationBusy ||
              delegationLoading ||
              workflowRunning ||
              savingFields
            }
            saved={delegationSaved}
            errorKey={delegationErrorKey}
            errorDetail={delegationErrorDetail}
            loadFailed={delegationLoadFailed}
            onRetryLoad={() => void handleRetryDelegationLoad()}
          />
        </section>
      ) : null}
      {showWorkflowHistory && workflowHistoryOpen ? (
        <section
          className={styles.companionPanel}
          data-testid="assembly-workflow-history-section"
        >
          <EditorWorkflowHistoryPanel
            comments={workflowHistoryComments}
            loading={workflowHistoryBusy}
            loadErrorKey={workflowHistoryLoadErrorKey}
            loadErrorDetail={workflowHistoryLoadErrorDetail}
            onRetryLoad={() => void loadWorkflowHistory()}
          />
        </section>
      ) : null}
      {showRelatedContent && relatedContentOpen ? (
        <section
          className={styles.companionPanel}
          id="assembly-related-panel"
          data-testid="assembly-related-section"
        >
          {/* Keyed by item + mode + host canvas version (#9277 Codex
              P2s): navigating items, switching Preview only, or any
              host slot mutation remounts the panel so its dialogs and
              drafts can never act on stale rows or in read-only mode. */}
          <EditorRelatedContentPanel
            key={`${String(contentId)}|${previewOnly ? "view" : "edit"}|${slotCanvasVersion}`}
            itemId={String(contentId)}
            readOnly={previewOnly}
            hostMode={previewOnly ? "view" : "edit"}
            loadCanvas={loadRelatedCanvas ?? relatedCanvasLoader}
            loadLocal={loadRelatedLocal}
            insertRelationship={async (request) => {
              assertRelatedWritable();
              // Serialized slot mutations (#9369 round 5): the write and
              // its canvas refresh hold the slot lock, and every seam
              // refuses while a revision write owns the item.
              return runSerializedSlotMutation(async () => {
                const created = await addToSlot(request);
                await applyCanvasRefresh(false);
                return created;
              });
            }}
            removeRelationship={async (relationshipId) => {
              assertRelatedWritable();
              await runSerializedSlotMutation(async () => {
                await removeSlotRel(relationshipId);
                await applyCanvasRefresh(false);
              });
            }}
            moveRelationship={async (relationshipId, direction) => {
              assertRelatedWritable();
              await runSerializedSlotMutation(async () => {
                await moveSlotRel(relationshipId, direction);
                await applyCanvasRefresh(false);
              });
            }}
            changeSnippetTemplate={async (
              relationshipId,
              slotId,
              nextTemplateId,
            ) => {
              assertRelatedWritable();
              return runSerializedSlotMutation(async () => {
                const changed = await changeSlotTemplate(
                  relationshipId,
                  slotId,
                  nextTemplateId,
                );
                await applyCanvasRefresh(false);
                return changed;
              });
            }}
            loadAllowedTemplates={loadAllowedTemplates}
            listFolder={loadRelatedFolder}
            createRelatedItem={async (request) => {
              // Quick-add creates then inserts: refuse the create itself
              // while a revision write owns the item (#9369 round 5), so
              // no orphan item is created for an insert that must refuse.
              assertRelatedWritable();
              return createItem(request);
            }}
          />
        </section>
      ) : null}
      {showSiteImpact && siteImpactOpen ? (
        <section
          className={styles.companionPanel}
          data-testid="assembly-site-impact-section"
        >
          <EditorSiteImpactPanel
            itemId={String(contentId)}
            loadSiteImpact={loadSiteImpact}
          />
        </section>
      ) : null}
      {showTranslations && translationsOpen ? (
        <section
          className={styles.companionPanel}
          id="assembly-translations-panel"
          data-testid="assembly-translations-section"
        >
          <TranslationsPanel
            itemId={String(contentId)}
            loadVariants={loadTranslationVariants}
            loadLocaleCatalog={loadTranslationLocales}
            createVariants={async (body) => {
              // Capture the lifecycle epoch + live item BEFORE the POST
              // (#9471): onCreated fires after this seam resolves, so only
              // a pre-POST capture can tell a create that completed after
              // unmount/item navigation (epoch bumped, #9368) from one that
              // completed while this item was still open. The capture is a
              // per-invocation local, keyed below by THIS create's result,
              // so an overlapping create on another item cannot overwrite
              // it (#9503).
              const createEpoch = {
                gen: lifecycleGenRef.current,
                itemId: activeContentIdRef.current ?? "",
              };
              const result = await createTranslationVariants(body);
              const pending =
                translationCreateEpochsRef.current.get(result) ?? [];
              pending.push(createEpoch);
              translationCreateEpochsRef.current.set(result, pending);
              return result;
            }}
            onOpenVariant={(nextId) => {
              void switchToTranslationVariant(nextId);
            }}
            onCreated={(result) => {
              // Consume only THIS create's pre-POST capture (#9503): the
              // seam keyed it by this result object, so a late landing from
              // an earlier item validates against its own (now stale)
              // epoch — never the current item's — and is dropped BEFORE
              // switchToTranslationVariant can prompt/discard on the
              // current item's drafts. No entry means no seam call owned
              // this landing; drop rather than guess.
              const pending =
                translationCreateEpochsRef.current.get(result);
              const createEpoch = pending?.shift();
              if (pending != null && pending.length === 0) {
                translationCreateEpochsRef.current.delete(result);
              }
              // Single-created landing (EditorHost parity): only an
              // exactly-one result switches; multi-create stays on the
              // refreshed variant list.
              const created = result.created ?? [];
              if (created.length !== 1 || !created[0]?.contentId) {
                return;
              }
              // Drop a landing whose create completed after the host
              // unmounted or moved to another item (#9471): the epoch was
              // captured before the POST, so the unmount/item-change bump
              // makes it stale here even though the live refs have since
              // settled on fresh values.
              if (
                createEpoch == null ||
                lifecycleRequestStale(createEpoch.gen, createEpoch.itemId)
              ) {
                return;
              }
              void switchToTranslationVariant(created[0].contentId);
            }}
          />
        </section>
      ) : null}
      {showRestore && restoreOpen ? (
        <section
          className={styles.companionPanel}
          data-testid="assembly-restore-section"
        >
          <div id="assembly-restore-panel" data-testid="assembly-restore-panel">
            {restoreLoadErrorKey ? (
              <span role="alert" data-testid="assembly-restore-load-error">
                {message(restoreLoadErrorKey)}
              </span>
            ) : null}
            {restoreErrorKey ? (
              <span role="alert" data-testid="assembly-restore-error">
                {message(restoreErrorKey)}
                {restoreErrorDetail ? ` ${restoreErrorDetail}` : ""}
              </span>
            ) : null}
            {restoreRevisions.length === 0 && !restoreLoadErrorKey ? (
              <span data-testid="assembly-restore-empty">
                {message(EDITOR_MSG.RESTORE_NONE)}
              </span>
            ) : (
              <label className={styles.meta}>
                {message(EDITOR_MSG.RESTORE_REVISION_LABEL)}{" "}
                <select
                  className={styles.select}
                  data-testid="assembly-restore-select"
                  value={restoreSelected === "" ? "" : String(restoreSelected)}
                  onChange={(e) =>
                    setRestoreSelected(
                      e.target.value ? Number(e.target.value) : "",
                    )
                  }
                >
                  {restoreRevisions.map((rev) => (
                    <option key={rev.revId} value={rev.revId}>
                      {summarizeRevisionRow(rev, `#${rev.revId}`)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button
              type="button"
              className={styles.slotBtn}
              data-testid="assembly-restore-confirm"
              disabled={
                restoreBusy ||
                postScheduleRefreshBusy ||
                publishActionPending ||
                revisionRefreshError != null ||
                incrementalApproveBusy ||
                incrementalUnapproveBusy ||
                incrementalRemoveBusy ||
                slotMutationBusy ||
                assetActionBusyKey != null ||
                restoreRevisions.length === 0 ||
                !restoreRestorable ||
                parseRevisionId(restoreSelected) == null
              }
              onClick={() => void handleRestoreConfirm()}
            >
              {message(
                restoreBusy
                  ? EDITOR_MSG.RESTORING
                  : EDITOR_MSG.RESTORE_PRIOR_REVISION,
              )}
            </button>
            {/* Shared promote form (#9369): same restore endpoint behind
                the in-app confirm; the host-owned promote seam refreshes
                content/preview exactly like the restore-confirm flow. */}
            <PromoteForm
              itemId={String(contentId)}
              loadRevisions={promoteLoadRevisions}
              promoteRevision={handlePromoteRevision}
              confirmPromote={async (body) => {
                const confirmFn =
                  confirmRestore ?? publishConfirmDialogs.confirm;
                return confirmFn(
                  `${body} ${message(EDITOR_MSG.RESTORE_CONFIRM)}`,
                );
              }}
            />
          </div>
        </section>
      ) : null}
      <div
        className={styles.sessionBar}
        data-testid="assembly-session-bar"
        data-checked-out-to-self={
          sessionCheckedOutToSelf ? "true" : "false"
        }
        role="group"
        aria-label={message(ASSEMBLY_MSG.MODE_TABS_LABEL)}
      >
        {dirtyFieldNames.length > 0 ? (
          <span
            role="status"
            data-testid="assembly-session-dirty"
            data-dirty-count={dirtyFieldNames.length}
          >
            {`${message(ASSEMBLY_MSG.SESSION_DIRTY)} (${dirtyFieldNames.length})`}
          </span>
        ) : (
          <span data-testid="assembly-session-clean">
            {message(ASSEMBLY_MSG.SESSION_CLEAN)}
          </span>
        )}
        {dirtyFieldNames.length > 0 ? (
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-review-open"
            disabled={previewOnly || savingFields || fieldPayload == null}
            onClick={(e) => openReview(e.currentTarget)}
          >
            {message(EDITOR_MSG.REVIEW_OPEN)}
          </button>
        ) : null}
        <button
          type="button"
          className={styles.slotBtn}
          data-testid="assembly-field-save"
          disabled={
            previewOnly ||
            savingFields ||
            savingPageOverrides ||
            lifecycleBusy ||
            postScheduleRefreshBusy ||
            scheduleRefreshError != null ||
            revisionRefreshError != null ||
            fieldPayload == null ||
            (overlayFields.length === 0 && !showMetadataPanel)
          }
          onClick={() => void handleSaveFields()}
        >
          {message(
            savingFields ? ASSEMBLY_MSG.FIELD_SAVING : ASSEMBLY_MSG.FIELD_SAVE,
          )}
        </button>
        <button
          type="button"
          className={styles.slotBtn}
          data-testid="assembly-field-cancel"
          disabled={
            previewOnly ||
            savingFields ||
            savingPageOverrides ||
            lifecycleBusy ||
            fieldPayload == null ||
            (overlayFields.length === 0 && !showMetadataPanel)
          }
          onClick={handleCancelFields}
        >
          {message(ASSEMBLY_MSG.SLOT_CANCEL)}
        </button>
        {showItemLifecycle ? (
          <>
            {moveDone ? (
              <span className={styles.meta} role="status" data-testid="editor-move-done">
                {message(EDITOR_MSG.MOVE_DONE)}
              </span>
            ) : null}
            <button
              type="button"
              className={styles.slotBtn}
              data-testid="editor-move"
              disabled={lifecycleBlocked}
              onClick={() => void handleMoveOpen()}
            >
              {message(moveBusy ? EDITOR_MSG.MOVING : EDITOR_MSG.MOVE_TO_FOLDER)}
            </button>
            {renameDone ? (
              <span className={styles.meta} data-testid="editor-renamed">
                {message(EDITOR_MSG.RENAMED)}
              </span>
            ) : null}
            <label className={styles.meta}>
              {message(EDITOR_MSG.RENAME_NAME)}
              <input
                className={styles.metadataInput}
                data-testid="editor-rename-name"
                value={renameName}
                aria-invalid={
                  renameErrorKey === EDITOR_MSG.RENAME_NAME_NUL ? true : undefined
                }
                disabled={renameBusy || loading || fieldPayload == null || savingFields}
                onChange={(event) => setRenameName(event.target.value)}
              />
            </label>
            <button
              type="button"
              className={styles.slotBtn}
              data-testid="editor-rename"
              disabled={lifecycleBlocked}
              onClick={() => void handleRename()}
            >
              {message(renameBusy ? EDITOR_MSG.RENAMING : EDITOR_MSG.RENAME)}
            </button>
            <button
              type="button"
              className={styles.slotBtn}
              data-testid="editor-copy-to-folder"
              ref={copyToFolderButtonRef}
              disabled={lifecycleBlocked}
              onClick={() => void handleCopyToFolderOpen()}
            >
              {message(
                copyBusy ? EDITOR_MSG.COPYING : EDITOR_MSG.COPY_TO_FOLDER,
              )}
            </button>
            <button
              type="button"
              className={styles.slotBtn}
              data-testid="editor-new-copy"
              disabled={lifecycleBlocked}
              onClick={() => void handleCopy("copy")}
            >
              {message(copyBusy ? EDITOR_MSG.COPYING : EDITOR_MSG.NEW_COPY)}
            </button>
            <button
              type="button"
              className={styles.slotBtn}
              data-testid="editor-recycle"
              disabled={lifecycleBlocked}
              onClick={() => void handleRecycle()}
            >
              {message(recycleBusy ? EDITOR_MSG.RECYCLING : EDITOR_MSG.RECYCLE)}
            </button>
            <button
              type="button"
              className={styles.slotBtn}
              data-testid="editor-promotable-version"
              disabled={lifecycleBlocked}
              onClick={() => void handleCopy("promotable")}
            >
              {message(
                copyBusy ? EDITOR_MSG.COPYING : EDITOR_MSG.PROMOTABLE_VERSION,
              )}
            </button>
            {copyFolderDone ? (
              <span role="status" data-testid="editor-copy-to-folder-done">
                {message(EDITOR_MSG.COPY_TO_FOLDER_DONE)} {copyFolderDone}
              </span>
            ) : null}
            {closedAfterRecycle ? (
              <span className={styles.meta} role="status" data-testid="editor-recycle-done">
                {message(EDITOR_MSG.RECYCLED)}
              </span>
            ) : null}
            {renameErrorKey ? (
              <span role="alert" data-testid="editor-rename-error">
                {message(renameErrorKey)}
                {renameErrorDetail ? ` ${renameErrorDetail}` : ""}
              </span>
            ) : null}
            {copyErrorKey ? (
              <span role="alert" data-testid="editor-copy-error">
                {message(copyErrorKey)}
                {copyErrorDetail ? ` ${copyErrorDetail}` : ""}
              </span>
            ) : null}
            {moveErrorKey ? (
              <span role="alert" data-testid="editor-move-error">
                {message(moveErrorKey)}
                {moveErrorDetail ? ` ${moveErrorDetail}` : ""}
              </span>
            ) : null}
            {recycleErrorKey ? (
              <span
                ref={recycleErrorRef}
                role="alert"
                tabIndex={-1}
                data-testid="editor-recycle-error"
              >
                {assemblyRecycleErrorMessage(
                  recycleErrorKey,
                  recycleItemName,
                  message,
                )}
                {recycleErrorDetail ? ` ${recycleErrorDetail}` : ""}
              </span>
            ) : null}
          </>
        ) : null}
        {contentId != null ? (
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-compare-open"
            onClick={() => {
              compareRestoreRef.current = captureFocusRestorer(document);
              setCompareOpen(true);
            }}
          >
            {message(ASSEMBLY_MSG.COMPARE_TITLE)}
          </button>
        ) : null}
        {showPublishNow ? (
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-publish-now"
            disabled={
              publishBusy ||
              publishOpen ||
              savingFields ||
              publishActionPending ||
              lifecycleBusy
            }
            onClick={handleOpenPublishNow}
          >
            {message(
              publishBusy ? EDITOR_MSG.PUBLISHING : EDITOR_MSG.PUBLISH_NOW,
            )}
          </button>
        ) : null}
        {publishNotice ? (
          <span role="status" data-testid="assembly-publish-notice">
            {publishNotice}
          </span>
        ) : null}
        {showStage ? (
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-stage-item"
            disabled={
              stageBusy ||
              publishActionPending ||
              publishBusy ||
              publishOpen ||
              lifecycleBusy ||
              loading ||
              fieldPayload == null ||
              savingFields ||
              savingPageOverrides ||
              postScheduleRefreshBusy ||
              revisionRefreshError != null
            }
            onClick={() => void handleStage()}
          >
            {message(stageBusy ? EDITOR_MSG.STAGING : EDITOR_MSG.STAGE)}
          </button>
        ) : null}
        {showRemoveFromStaging ? (
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-unstage-item"
            disabled={
              unstageBusy ||
              publishActionPending ||
              publishBusy ||
              publishOpen ||
              lifecycleBusy ||
              loading ||
              fieldPayload == null ||
              savingFields ||
              savingPageOverrides ||
              postScheduleRefreshBusy ||
              revisionRefreshError != null
            }
            onClick={() => void handleRemoveFromStaging()}
          >
            {message(
              unstageBusy
                ? EDITOR_MSG.REMOVING_FROM_STAGING
                : EDITOR_MSG.REMOVE_FROM_STAGING,
            )}
          </button>
        ) : null}
        {showTakedown ? (
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-takedown"
            disabled={
              takedownBusy ||
              publishActionPending ||
              publishBusy ||
              publishOpen ||
              lifecycleBusy ||
              loading ||
              fieldPayload == null ||
              savingFields ||
              savingPageOverrides ||
              postScheduleRefreshBusy ||
              revisionRefreshError != null
            }
            onClick={() => void handleTakedown()}
          >
            {message(
              takedownBusy ? EDITOR_MSG.TAKING_DOWN : EDITOR_MSG.TAKE_DOWN,
            )}
          </button>
        ) : null}
        {showPublishingHistory ? (
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-publishing-history"
            disabled={loading || fieldPayload == null}
            onClick={() => setHistoryOpen(true)}
          >
            {message(EDITOR_MSG.PUBLISHING_HISTORY)}
          </button>
        ) : null}
        {/*
          Stage/takedown results (#9367, mirror of EditorHost #7169): each
          status region stays mounted and only its text changes so assistive
          tech announces the completion; failures stay in an alert region
          and never claim success.
        */}
        <span
          className={styles.meta}
          role="status"
          tabIndex={-1}
          data-testid="assembly-stage-done"
        >
          {stageDone ? message(EDITOR_MSG.STAGE_DONE) : ""}
        </span>
        <span
          className={styles.meta}
          role="status"
          tabIndex={-1}
          data-testid="assembly-unstage-done"
        >
          {unstageDone ? message(EDITOR_MSG.REMOVE_FROM_STAGING_DONE) : ""}
        </span>
        <span
          className={styles.meta}
          role="status"
          tabIndex={-1}
          data-testid="assembly-takedown-done"
        >
          {takedownDone ? message(EDITOR_MSG.TAKEDOWN_DONE) : ""}
        </span>
        <span
          className={styles.meta}
          role="status"
          tabIndex={-1}
          data-testid="assembly-restore-done"
        >
          {restoreDone ? message(EDITOR_MSG.RESTORED) : ""}
        </span>
        {revisionRefreshError ? (
          <span role="alert" data-testid="assembly-revision-refresh-error">
            {revisionRefreshError}{" "}
            <button
              type="button"
              className={styles.slotBtn}
              data-testid="assembly-revision-refresh-retry"
              disabled={
                revisionRefreshBusy ||
                publishActionPending ||
                publishBusy ||
                lifecycleBusy ||
                workflowRunning ||
                stageBusy ||
                unstageBusy ||
                takedownBusy ||
                incrementalApproveBusy ||
                incrementalUnapproveBusy ||
                incrementalRemoveBusy ||
                slotMutationBusy ||
                assetActionBusyKey != null
              }
              onClick={() => void handleRetryRevisionRefresh()}
            >
              {message(ASSEMBLY_MSG.WORKFLOW_REFRESH)}
            </button>
          </span>
        ) : null}
        {stageErrorKey ? (
          <span role="alert" data-testid="assembly-stage-error">
            {message(stageErrorKey)}
            {stageErrorDetail ? ` ${stageErrorDetail}` : ""}
          </span>
        ) : null}
        {unstageErrorKey ? (
          <span role="alert" data-testid="assembly-unstage-error">
            {message(unstageErrorKey)}
            {unstageErrorDetail ? ` ${unstageErrorDetail}` : ""}
          </span>
        ) : null}
        {takedownErrorKey ? (
          <span role="alert" data-testid="assembly-takedown-error">
            {message(takedownErrorKey)}
            {takedownErrorDetail ? ` ${takedownErrorDetail}` : ""}
          </span>
        ) : null}
        {showIncrementalApprove ? (
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="editor-incremental-approve"
            disabled={
              incrementalApproveBusy ||
              workflowRunning ||
              incrementalUnapproveBusy ||
              incrementalUnapproveOpen ||
              incrementalRemoveBusy ||
              incrementalRemoveOpen ||
              publishOpen ||
              publishActionPending ||
              revisionRefreshError != null ||
              postScheduleRefreshBusy ||
              loading ||
              fieldPayload == null ||
              savingFields
            }
            onClick={() => handleOpenIncrementalApprove()}
          >
            {message(EDITOR_MSG.APPROVE_INCREMENTAL)}
          </button>
        ) : null}
        {showIncrementalApprove ? (
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="editor-incremental-unapprove"
            disabled={
              incrementalUnapproveBusy ||
              workflowRunning ||
              incrementalApproveBusy ||
              incrementalApproveOpen ||
              publishOpen ||
              publishActionPending ||
              revisionRefreshError != null ||
              postScheduleRefreshBusy ||
              incrementalRemoveBusy ||
              incrementalRemoveOpen ||
              loading ||
              fieldPayload == null ||
              savingFields
            }
            onClick={() => handleOpenIncrementalUnapprove()}
          >
            {message(
              incrementalUnapproveBusy
                ? EDITOR_MSG.UNAPPROVE_INCREMENTAL_BUSY
                : EDITOR_MSG.UNAPPROVE_INCREMENTAL,
            )}
          </button>
        ) : null}
        {showIncrementalApprove ? (
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="editor-incremental-remove"
            disabled={
              incrementalRemoveBusy ||
              workflowRunning ||
              incrementalApproveBusy ||
              incrementalApproveOpen ||
              publishOpen ||
              publishActionPending ||
              revisionRefreshError != null ||
              postScheduleRefreshBusy ||
              incrementalUnapproveBusy ||
              incrementalUnapproveOpen ||
              loading ||
              fieldPayload == null ||
              savingFields
            }
            onClick={() => handleOpenIncrementalRemove()}
          >
            {message(
              incrementalRemoveBusy
                ? EDITOR_MSG.REMOVE_INCREMENTAL_BUSY
                : EDITOR_MSG.REMOVE_INCREMENTAL,
            )}
          </button>
        ) : null}
        {showApproveRejectBar ? (
          <span data-testid="editor-approve-reject-bar">
            {approveRejectTriggers.approve != null ? (
              <button
                type="button"
                className={styles.slotBtn}
                data-testid="editor-approve-quick"
                data-trigger={approveRejectTriggers.approve}
                disabled={
                  approveRejectBusy ||
                  workflowRunning ||
                  savingFields ||
                  loading ||
                  fieldPayload == null ||
                  publishOpen ||
                  incrementalApproveOpen ||
                  incrementalUnapproveOpen ||
                  incrementalRemoveOpen ||
                  workflowAssigneeDialog != null
                }
                onClick={(e) => {
                  captureDialogOpener(e.currentTarget);
                  handleOpenApproveReject(
                    "approve",
                    approveRejectTriggers.approve as string,
                  );
                }}
              >
                {message(EDITOR_MSG.APPROVE_REJECT_APPROVE)}
              </button>
            ) : null}
            {approveRejectTriggers.reject != null ? (
              <button
                type="button"
                className={styles.slotBtn}
                data-testid="editor-reject-quick"
                data-trigger={approveRejectTriggers.reject}
                disabled={
                  approveRejectBusy ||
                  workflowRunning ||
                  savingFields ||
                  loading ||
                  fieldPayload == null ||
                  publishOpen ||
                  incrementalApproveOpen ||
                  incrementalUnapproveOpen ||
                  incrementalRemoveOpen ||
                  workflowAssigneeDialog != null
                }
                onClick={(e) => {
                  captureDialogOpener(e.currentTarget);
                  handleOpenApproveReject(
                    "reject",
                    approveRejectTriggers.reject as string,
                  );
                }}
              >
                {message(EDITOR_MSG.APPROVE_REJECT_REJECT)}
              </button>
            ) : null}
          </span>
        ) : null}
        {incrementalApproved ? (
          <span role="status" data-testid="editor-incremental-approved">
            {message(EDITOR_MSG.APPROVE_INCREMENTAL_DONE)}
          </span>
        ) : null}
        {incrementalUnapproved ? (
          <span role="status" data-testid="editor-incremental-unapproved">
            {message(EDITOR_MSG.UNAPPROVE_INCREMENTAL_DONE)}
          </span>
        ) : null}
        {incrementalRemoved ? (
          <span role="status" data-testid="editor-incremental-removed">
            {message(EDITOR_MSG.REMOVE_INCREMENTAL_DONE)}
          </span>
        ) : null}
        {approveRejectDone != null ? (
          <span role="status" data-testid="editor-approve-reject-done">
            {message(
              approveRejectDone === "approve"
                ? EDITOR_MSG.APPROVE_REJECT_DONE_APPROVE
                : EDITOR_MSG.APPROVE_REJECT_DONE_REJECT,
            )}
          </span>
        ) : null}
        {autosaveNotice ? (
          <span
            className={styles.autosaveBanner}
            data-testid="assembly-autosave-banner"
            role="status"
          >
            {message(ASSEMBLY_MSG.AUTOSAVE_RESTORE_PROMPT, [
              autosaveNotice.savedAt || "—",
            ])}
            <button
              type="button"
              className={styles.slotBtn}
              data-testid="assembly-autosave-restore"
              onClick={handleRestoreAutosave}
            >
              {message(ASSEMBLY_MSG.AUTOSAVE_RESTORE)}
            </button>
            <button
              type="button"
              className={styles.slotBtn}
              data-testid="assembly-autosave-discard"
              onClick={handleDiscardAutosave}
            >
              {message(ASSEMBLY_MSG.AUTOSAVE_DISCARD)}
            </button>
          </span>
        ) : autosaveDiscarded ? (
          <span role="status" data-testid="assembly-autosave-discarded">
            {message(ASSEMBLY_MSG.AUTOSAVE_DISCARDED)}
          </span>
        ) : null}
        {fieldNotice ? (
          <span role={fieldNoticeRole} data-testid="assembly-field-notice">
            {fieldNotice}
          </span>
        ) : null}
      </div>
      {/*
        Review-drawer announcements (#9404, parent #8960): the status
        region stays mounted and only its text changes, so open/revert
        announcements are reliable for screen readers (same pattern as
        the EditorHost review drawer, #7524).
      */}
      <span
        className={styles.meta}
        role="status"
        data-testid="assembly-review-notice"
      >
        {reviewNotice}
      </span>
      {reviewOpen ? (
        <div
          className={styles.reviewDrawer}
          ref={reviewDialogRef}
          role="dialog"
          aria-labelledby="assembly-review-title"
          data-testid="assembly-review-drawer"
        >
          <p id="assembly-review-title" data-testid="assembly-review-title">
            {message(EDITOR_MSG.REVIEW_TITLE)}
          </p>
          {reviewEntries.length === 0 ? (
            <p data-testid="assembly-review-empty">
              {message(EDITOR_MSG.REVIEW_EMPTY)}
            </p>
          ) : (
            <ul className={styles.reviewList} data-testid="assembly-review-list">
              {reviewEntries.map((entry) => {
                const testIdKey = assemblyReviewTestIdKey(entry);
                return (
                  <li
                    key={entry.key}
                    className={styles.reviewRow}
                    data-testid={`assembly-review-row-${testIdKey}`}
                  >
                    <span className={styles.reviewLabel}>{entry.label}</span>
                    <span
                      className={styles.reviewOld}
                      data-testid={`assembly-review-old-${testIdKey}`}
                    >
                      {entry.oldValue}
                    </span>
                    <span className={styles.reviewArrow} aria-hidden="true">
                      {"→"}
                    </span>
                    <span
                      className={styles.reviewNew}
                      data-testid={`assembly-review-new-${testIdKey}`}
                    >
                      {entry.newValue}
                    </span>
                    <button
                      type="button"
                      className={styles.slotBtn}
                      data-testid={`assembly-review-revert-${testIdKey}`}
                      ref={(el) => {
                        reviewRevertRefs.current[entry.key] = el;
                      }}
                      aria-label={message(EDITOR_MSG.REVIEW_REVERT_FIELD, [
                        entry.label,
                      ])}
                      disabled={savingFields}
                      onClick={() => revertReviewField(entry)}
                    >
                      {message(EDITOR_MSG.REVIEW_REVERT_FIELD, [entry.label])}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <div className={styles.reviewActions}>
            {reviewEntries.length > 0 ? (
              <button
                type="button"
                className={styles.slotBtn}
                data-testid="assembly-review-revert-all"
                disabled={savingFields}
                onClick={handleReviewRevertAll}
              >
                {message(EDITOR_MSG.REVERT)}
              </button>
            ) : null}
            <button
              type="button"
              className={styles.slotBtn}
              ref={reviewCloseRef}
              data-testid="assembly-review-close"
              onClick={closeReview}
            >
              {message(EDITOR_MSG.REVIEW_CLOSE)}
            </button>
          </div>
        </div>
      ) : null}
      {showMetadataPanel ? (
        <section
          className={styles.metadataPanel}
          data-testid="assembly-metadata-section"
        >
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-metadata-toggle"
            aria-expanded={metadataPanelOpen}
            aria-controls="assembly-metadata-panel"
            onClick={() => setMetadataPanelOpen((open) => !open)}
          >
            {message(ASSEMBLY_MSG.METADATA_PANEL_TOGGLE)}
          </button>
          {metadataPanelOpen && pageMetadataPanel != null ? (
            <div
              className={styles.metadataPanelBody}
              id="assembly-metadata-panel"
              data-testid="assembly-metadata-panel"
            >
              <EditorPageMetadataPanel
                sections={pageMetadataPanel.sections}
                ungrouped={pageMetadataPanel.ungrouped}
                openGroups={metadataOpenGroups}
                onToggleGroup={toggleMetadataGroup}
                renderRow={(row) => (
                  <AssemblyMetadataRow
                    row={row}
                    metadataDraft={metadataDraft}
                    error={fieldErrors[row.name]}
                    recycleBusy={recycleBusy}
                    onValueChange={handleMetadataFieldChange}
                  />
                )}
              />
            </div>
          ) : null}
        </section>
      ) : null}
      {availableModes.length > 1 ? (
        <div
          className={styles.modeTabs}
          role="tablist"
          aria-label={message(ASSEMBLY_MSG.MODE_TABS_LABEL)}
          data-testid="assembly-mode-tabs"
        >
          {availableModes.map((mode) => (
          <button
            key={mode}
            type="button"
            role="tab"
            id={`assembly-mode-tab-${mode}`}
            ref={(element) => {
              modeTabRefs.current[mode] = element;
            }}
            aria-selected={editorMode === mode}
            aria-controls={`assembly-mode-panel-${mode}`}
            tabIndex={editorMode === mode ? 0 : -1}
            className={styles.modeTab}
            data-testid={`assembly-mode-tab-${mode}`}
            data-mode={mode}
            disabled={savingPageOverrides}
            onClick={() => setEditorMode(mode)}
            onKeyDown={(event) => handleModeTabKeyDown(event, mode)}
          >
            {message(
              mode === "content"
                ? ASSEMBLY_MSG.MODE_CONTENT
                : mode === "layout"
                  ? ASSEMBLY_MSG.MODE_LAYOUT
                  : ASSEMBLY_MSG.MODE_STYLE,
            )}
          </button>
        ))}
        </div>
      ) : null}
      <div
        role="tabpanel"
        id="assembly-mode-panel-layout"
        aria-labelledby="assembly-mode-tab-layout"
        data-testid="assembly-layout-panel"
        hidden={editorMode !== "layout"}
      >
      <div className={styles.slotBar} data-testid="assembly-slot-bar">
        <span className={styles.label}>{message(ASSEMBLY_MSG.SLOTS)}</span>
        {canvas == null || canvas.slots.length === 0 ? (
          <span data-testid="assembly-slot-empty">{message(ASSEMBLY_MSG.SLOT_EMPTY)}</span>
        ) : (
          <div className={styles.slotList} data-testid="assembly-slot-list">
            {canvas.slots.map((slot) => (
              <button
                key={slot.slotId}
                type="button"
                className={styles.slotChip}
                data-testid={`assembly-slot-${slot.slotId}`}
                data-selected={selectedSlotId === slot.slotId ? "true" : "false"}
                data-canvas-hover={
                  canvasHoverSlotId === slot.slotId ? "true" : undefined
                }
                data-drop-target={
                  dragOverSlotId === slot.slotId ? "true" : undefined
                }
                onMouseEnter={() => {
                  setCanvasHoverSlotId(slot.slotId);
                  postCanvasHoverToPreview({
                    kind: "slot",
                    slotId: slot.slotId,
                  });
                }}
                onMouseLeave={() => {
                  setCanvasHoverSlotId(null);
                  postCanvasHoverToPreview(null);
                }}
                onDragOver={(event) => {
                  if (!isCrossSlotDrag(slot.slotId)) {
                    return;
                  }
                  event.preventDefault();
                  event.stopPropagation();
                  try {
                    event.dataTransfer.dropEffect = "move";
                  } catch {
                    // Drop effect is best-effort feedback only.
                  }
                  setDragOverSlotId(slot.slotId);
                }}
                onDragLeave={() =>
                  setDragOverSlotId((current) =>
                    current === slot.slotId ? null : current,
                  )
                }
                onDrop={(event) => void handleSlotChipDrop(event, slot.slotId)}
                onClick={() => {
                  setSelectedSlotId(slot.slotId);
                  setSelectedRelId(null);
                  setSlotNotice(null);
                }}
              >
                {slot.label || slot.name || slot.slotId}
              </button>
            ))}
          </div>
        )}
        {selectedSlot && selectedSlot.items.length > 0 ? (
          <div className={styles.slotList} data-testid="assembly-slot-items">
            {selectedSlot.items.map((item) => (
              <button
                key={item.relationshipId}
                type="button"
                className={styles.itemChip}
                data-testid={`assembly-slot-item-${item.relationshipId}`}
                data-selected={selectedRelId === item.relationshipId ? "true" : "false"}
                data-dragging={
                  dragRelId === item.relationshipId ? "true" : undefined
                }
                data-drop-target={
                  dragOverRelId === item.relationshipId ? "true" : undefined
                }
                draggable={!slotActionsBlocked}
                title={
                  selectedSlot.items.length > 1
                    ? message(ASSEMBLY_MSG.SLOT_DRAG_HINT)
                    : message(ASSEMBLY_MSG.SLOT_CROSS_SLOT_HINT)
                }
                onDragStart={(event) =>
                  beginSlotItemDrag(event, item.relationshipId)
                }
                onDragOver={(event) => {
                  const draggingId = dragRelIdRef.current;
                  if (
                    draggingId == null ||
                    !selectedSlot.items.some(
                      (row) => row.relationshipId === draggingId,
                    )
                  ) {
                    return;
                  }
                  if (draggingId === item.relationshipId) {
                    setDragOverRelId(null);
                    return;
                  }
                  event.preventDefault();
                  event.stopPropagation();
                  try {
                    event.dataTransfer.dropEffect = "move";
                  } catch {
                    // Drop effect is best-effort feedback only.
                  }
                  setDragOverRelId(item.relationshipId);
                }}
                onDragLeave={() =>
                  setDragOverRelId((current) =>
                    current === item.relationshipId ? null : current,
                  )
                }
                onDragEnd={() => {
                  dragRelIdRef.current = null;
                  setDragRelId(null);
                  setDragOverRelId(null);
                  setDragOverSlotId(null);
                }}
                onDrop={(event) =>
                  void handleSlotItemDrop(event, item.relationshipId)
                }
                onClick={() => setSelectedRelId(item.relationshipId)}
              >
                {slotItemLabel(item)}
              </button>
            ))}
          </div>
        ) : null}
        <div className={styles.slotActions}>
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-slot-add"
            disabled={selectedSlotId == null || slotActionsBlocked}
            onClick={() => void runSlotAction("Slot_Add")}
          >
            {message(ASSEMBLY_MSG.SLOT_ADD)}
          </button>
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-slot-create"
            disabled={selectedSlotId == null || slotActionsBlocked}
            onClick={() => void runSlotAction("Slot_Create")}
          >
            {message(ASSEMBLY_MSG.SLOT_CREATE)}
          </button>
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-slot-edit"
            disabled={selectedSlotItem == null}
            aria-label={
              selectedSlotItem != null
                ? `${message(ASSEMBLY_MSG.SLOT_EDIT)} ${
                    selectedSlotItem.dependentTitle?.trim() ||
                    selectedSlotItem.dependentId
                  }`
                : undefined
            }
            onClick={() => void runEditSlotItem()}
          >
            {message(ASSEMBLY_MSG.SLOT_EDIT)}
          </button>
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-slot-move-up"
            disabled={selectedRelId == null || slotActionsBlocked}
            onClick={() => void runSlotAction("Arrange_MoveUpLeft")}
          >
            {message(ASSEMBLY_MSG.SLOT_MOVE_UP)}
          </button>
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-slot-move-down"
            disabled={selectedRelId == null || slotActionsBlocked}
            onClick={() => void runSlotAction("Arrange_MoveDownRight")}
          >
            {message(ASSEMBLY_MSG.SLOT_MOVE_DOWN)}
          </button>
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-slot-change"
            disabled={selectedRelId == null || slotActionsBlocked}
            onClick={() => void runSlotAction("Arrange_ChangeTemplateSlot")}
          >
            {message(ASSEMBLY_MSG.SLOT_CHANGE)}
          </button>
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-slot-preview"
            disabled={!canPreviewSelectedSnippet}
            onClick={() => void runSnippetPreview()}
          >
            {message(ASSEMBLY_MSG.SLOT_PREVIEW)}
          </button>
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-slot-remove"
            disabled={selectedRelId == null || slotActionsBlocked}
            onClick={() => void runSlotAction("Arrange_Remove")}
          >
            {message(ASSEMBLY_MSG.SLOT_REMOVE)}
          </button>
        </div>
        {slotNotice ? (
          <span role="status" data-testid="assembly-slot-notice">
            {slotNotice}
          </span>
        ) : null}
      </div>
      {isPageItem ? (
        <PageRegionOverridesPanel
          regions={pageOverrideContext ? pageRegions : null}
        widgetOptions={layoutWidgetOptions}
        saving={savingPageOverrides}
        dirty={layoutOverridesDirty}
        notice={layoutOverrideNotice}
        noticeRole={layoutOverrideNoticeRole}
        onMove={(regionName, widgetIndex, direction) =>
          applyLayoutOverrideRegions(
            movePageRegionWidget(pageRegions, regionName, widgetIndex, direction),
          )
        }
        onReorder={(regionName, fromIndex, toIndex) =>
          applyLayoutOverrideRegions(
            reorderPageRegionWidget(pageRegions, regionName, fromIndex, toIndex),
          )
        }
        onMoveToRegion={(fromRegionName, fromIndex, toRegionName, toIndex) => {
          const sourceWidget = pageRegions
            .find((row) => row.name === fromRegionName)
            ?.widgets[fromIndex];
          const next = movePageRegionWidgetToRegion(
            pageRegions,
            fromRegionName,
            fromIndex,
            toRegionName,
            toIndex,
          );
          if (next === pageRegions) {
            setLayoutOverrideNoticeRole("alert");
            setLayoutOverrideNotice(message(ASSEMBLY_MSG.REGION_LOCKED_HINT));
            return;
          }
          applyLayoutOverrideRegions(next);
          setLayoutOverrideNoticeRole("status");
          setLayoutOverrideNotice(
            message(ASSEMBLY_MSG.REGION_WIDGET_MOVED_TO_REGION, [
              sourceWidget?.name?.trim() ||
                sourceWidget?.type?.trim() ||
                "widget",
              toRegionName,
            ]),
          );
        }}
        onDuplicate={(regionName, widgetIndex) => {
          const sourceWidget = pageRegions
            .find((row) => row.name === regionName)?.widgets[widgetIndex];
          const next = duplicatePageRegionWidget(
            pageRegions,
            regionName,
            widgetIndex,
          );
          if (next === pageRegions) {
            setLayoutOverrideNoticeRole("alert");
            setLayoutOverrideNotice(message(ASSEMBLY_MSG.REGION_LOCKED_HINT));
            return;
          }
          applyLayoutOverrideRegions(next);
          setLayoutOverrideNoticeRole("status");
          setLayoutOverrideNotice(
            message(ASSEMBLY_MSG.REGION_WIDGET_DUPLICATED, [
              sourceWidget?.name?.trim() ||
                sourceWidget?.type?.trim() ||
                "widget",
            ]),
          );
        }}
        onCopyWidget={handleCopyPageWidget}
        onPasteWidget={handlePastePageWidget}
        widgetClipboard={pageWidgetClipboard}
        onUpdateWidgetField={(regionName, widgetIndex, field, value) =>
          applyLayoutOverrideRegions(
            updatePageRegionWidgetField(
              pageRegions,
              regionName,
              widgetIndex,
              field,
              value,
            ),
            true,
          )
        }
        onAddWidgetProperty={(regionName, widgetIndex, list) =>
          applyLayoutOverrideRegions(
            addPageRegionWidgetProperty(pageRegions, regionName, widgetIndex, list),
          )
        }
        onUpdateWidgetProperty={(regionName, widgetIndex, list, propIndex, patch) =>
          applyLayoutOverrideRegions(
            updatePageRegionWidgetProperty(
              pageRegions,
              regionName,
              widgetIndex,
              list,
              propIndex,
              patch,
            ),
            true,
          )
        }
        onRemoveWidgetProperty={(regionName, widgetIndex, list, propIndex) =>
          applyLayoutOverrideRegions(
            removePageRegionWidgetProperty(
              pageRegions,
              regionName,
              widgetIndex,
              list,
              propIndex,
            ),
          )
        }
        onUpdateRegionCssClass={(regionName, cssClass) =>
          applyLayoutOverrideRegions(
            updatePageRegionCssClass(pageRegions, regionName, cssClass),
            true,
          )
        }
        onUpdateRegionColumnSpan={(regionName, span) => {
          // Column-span edits (#9711) are discrete steps (select pick or
          // one Alt+[ / Alt+] press), so they never coalesce like
          // inspector typing: each press is one Layout undo step, and
          // the outcome is announced through the panel notice.
          const next = updatePageRegionColumnSpan(
            pageRegions,
            regionName,
            span,
          );
          if (next === pageRegions) {
            return;
          }
          applyLayoutOverrideRegions(next);
          setLayoutOverrideNoticeRole("status");
          setLayoutOverrideNotice(
            message(ASSEMBLY_MSG.REGION_COLUMN_SPAN_CHANGED, [
              regionName,
              span == null
                ? message(DESIGN_MSG.LAYOUT_REGION_COLUMN_SPAN_UNSPECIFIED)
                : message(DESIGN_MSG.LAYOUT_REGION_COLUMN_SPAN_OPTION, [
                    String(span),
                  ]),
            ]),
          );
        }}
        onRemove={(regionName, widgetIndex) =>
          applyLayoutOverrideRegions(
            removePageRegionWidget(pageRegions, regionName, widgetIndex),
          )
        }
        onAdd={(regionName, option) =>
          applyLayoutOverrideRegions(
            addPageRegionWidget(pageRegions, regionName, {
              // Wire type is the widget definition id (server passes it
              // to setDefinitionId); the catalog classification in
              // option.type is not a definition id (Codex P1).
              name: option.name,
              type: option.id,
            }),
          )
        }
        onSave={() => void handleSaveLayoutOverrides()}
        onDiscard={() => {
          setPageRegions(pageRegionsBaseline);
          resetLayoutOverrideHistory(pageRegionsBaseline);
          setLayoutOverrideNotice(null);
        }}
        canUndo={canUndoOverrideHistory(layoutOverrideHistory)}
        canRedo={canRedoOverrideHistory(layoutOverrideHistory)}
        onUndo={handleUndoLayoutOverrides}
        onRedo={handleRedoLayoutOverrides}
        onPromoteWidgetAsset={(regionName, widgetIndex, widget, target) =>
          void runWidgetAssetScopeChange("promote", regionName, widgetIndex, widget, target)
        }
        onDetachWidgetAsset={(regionName, widgetIndex, widget) =>
          void runWidgetAssetScopeChange("detach", regionName, widgetIndex, widget)
        }
        onLoadWidgetAssetUsage={handleLoadWidgetAssetUsage}
        onBrowseSharedAssets={handleBrowseSharedAssets}
        onDropSharedAsset={handleDropSharedAsset}
        assetActionBusyKey={assetActionBusyKey}
        defaultSharedFolder={
          pageOverrideContext?.page.siteName?.trim()
            ? `Assets/${pageOverrideContext.page.siteName.trim()}`
            : "Assets/shared"
        }
        assetBinaryFieldsByType={assetBinaryFieldsByType}
        currentUser={lockInfo?.currentUser ?? ""}
        pageLockOwner={pageLockOwner}
        onResolveWidgetAssetBinary={resolveWidgetAssetBinary}
        onUploadWidgetAssetBinary={uploadWidgetAssetBinary}
        onWidgetAssetBinaryUploaded={handleWidgetAssetBinaryUploaded}
        orphanPageId={
          pageOverrideContext?.page.id?.trim() ||
          (contentId != null ? String(contentId) : undefined)
        }
      />
      ) : null}
      </div>
      <div
        role="tabpanel"
        id="assembly-mode-panel-style"
        aria-labelledby="assembly-mode-tab-style"
        data-testid="assembly-style-panel"
        hidden={editorMode !== "style"}
      >
        <PageStyleOverridesPanel
          available={pageOverrideContext != null}
          cssOverride={pageCssOverride}
          onCssChange={applyStyleOverrideCss}
          theme={pageOverrideContext?.theme ?? ""}
          themeCssFilePath={pageOverrideContext?.themeCssFilePath}
          regions={stylePreviewRegions}
          saving={savingPageOverrides}
          dirty={styleOverridesDirty}
          notice={styleOverrideNotice}
          noticeRole={styleOverrideNoticeRole}
          onSave={() => void handleSaveStyleOverrides()}
          onDiscard={() => {
            setPageCssOverride(pageCssOverrideBaseline);
            resetStyleOverrideHistory(pageCssOverrideBaseline);
            setStyleOverrideNotice(null);
          }}
          canUndo={canUndoOverrideHistory(styleOverrideHistory)}
          canRedo={canRedoOverrideHistory(styleOverrideHistory)}
          onUndo={handleUndoStyleOverrides}
          onRedo={handleRedoStyleOverrides}
        />
      </div>
      <div
        role="tabpanel"
        id="assembly-mode-panel-content"
        aria-labelledby="assembly-mode-tab-content"
        data-testid="assembly-content-panel"
        hidden={editorMode !== "content"}
      >
      <div
        className={styles.fieldBar}
        data-testid="assembly-field-bar"
        data-preview-only={previewOnly ? "true" : undefined}
        onInput={() => syncSessionDraft(true)}
        onChange={() => syncSessionDraft(true)}
      >
        <span className={styles.label}>{message(ASSEMBLY_MSG.FIELDS)}</span>
        {overlayFields.length === 0 ? (
          <span data-testid="assembly-field-empty">
            {message(ASSEMBLY_MSG.FIELD_EMPTY)}
          </span>
        ) : (
          <>
            {previewOnly ? (
              <span data-testid="assembly-field-preview-only">
                {message(ASSEMBLY_MSG.PREVIEW_ONLY_ON)}
              </span>
            ) : null}
            {/* Keep the uncontrolled list mounted (hidden) in Preview Only so
                unsaved edits and the field baseline survive a toggle round-trip. */}
            <div
              className={styles.fieldList}
              data-testid="assembly-field-list"
              hidden={previewOnly || undefined}
            >
            {overlayFields.map((field) => {
              const inline = inlineFieldNames.includes(field.name);
              return (
                <label
                  key={field.name}
                  className={styles.fieldChip}
                  data-testid={`assembly-field-chip-${field.name}`}
                  data-required={
                    (field.kind === "text" ||
                      field.kind === "html" ||
                      field.kind === "link" ||
                      field.kind === "number" ||
                      field.kind === "date" ||
                      field.kind === "datetime" ||
                      field.kind === "keyword" ||
                      field.kind === "yesno" ||
                      field.kind === "singlechoice" ||
                      field.kind === "multichoice" ||
                      field.kind === "imagealt") &&
                    field.required
                      ? "true"
                      : "false"
                  }
                >
                  <span>{field.label}</span>
                  {inline ? (
                    <span data-testid={`assembly-field-inline-${field.name}`}>
                      {message(ASSEMBLY_MSG.FIELD_INLINE)}
                    </span>
                  ) : field.kind === "html" ? (
                    <textarea
                      className={styles.fieldEdit}
                      rows={4}
                      defaultValue={field.value}
                      data-assembly-field={field.name}
                      data-assembly-content-id={String(contentId ?? "")}
                      data-assembly-value="html"
                      data-assembly-required={field.required ? "true" : undefined}
                      data-testid={`assembly-overlay-field-${field.name}`}
                      disabled={recycleBusy}
                      aria-label={field.label}
                      aria-required={field.required ? true : undefined}
                      aria-invalid={fieldErrors[field.name] ? true : undefined}
                    />
                  ) : field.kind === "text" ? (
                    <input
                      className={styles.fieldEdit}
                      type="text"
                      defaultValue={field.value}
                      data-assembly-field={field.name}
                      data-assembly-content-id={String(contentId ?? "")}
                      data-assembly-value="text"
                      data-assembly-required={field.required ? "true" : undefined}
                      data-testid={`assembly-overlay-field-${field.name}`}
                      disabled={recycleBusy}
                      aria-label={field.label}
                      aria-required={field.required ? true : undefined}
                      aria-invalid={fieldErrors[field.name] ? true : undefined}
                      spellCheck={false}
                      autoComplete="off"
                    />
                  ) : field.kind === "link" ? (
                    <input
                      className={styles.fieldEdit}
                      type="text"
                      defaultValue={field.value}
                      data-assembly-field={field.name}
                      data-assembly-content-id={String(contentId ?? "")}
                      data-assembly-value="link"
                      data-assembly-required={field.required ? "true" : undefined}
                      data-testid={`assembly-overlay-field-${field.name}`}
                      disabled={recycleBusy}
                      aria-label={field.label}
                      aria-required={field.required ? true : undefined}
                      aria-invalid={fieldErrors[field.name] ? true : undefined}
                      spellCheck={false}
                      autoComplete="off"
                    />
                  ) : field.kind === "number" ? (
                    <input
                      className={styles.fieldEdit}
                      type="text"
                      inputMode={field.numericFloat ? "decimal" : "numeric"}
                      defaultValue={field.value}
                      data-assembly-field={field.name}
                      data-assembly-content-id={String(contentId ?? "")}
                      data-assembly-value="number"
                      data-assembly-number={field.numericFloat ? "float" : undefined}
                      data-assembly-required={field.required ? "true" : undefined}
                      data-testid={`assembly-overlay-field-${field.name}`}
                      disabled={recycleBusy}
                      aria-label={field.label}
                      aria-required={field.required ? true : undefined}
                      aria-invalid={fieldErrors[field.name] ? true : undefined}
                      spellCheck={false}
                      autoComplete="off"
                    />
                  ) : field.kind === "date" ? (
                    <input
                      className={styles.fieldEdit}
                      type="date"
                      defaultValue={field.value}
                      data-assembly-field={field.name}
                      data-assembly-content-id={String(contentId ?? "")}
                      data-assembly-value="date"
                      data-assembly-required={field.required ? "true" : undefined}
                      data-testid={`assembly-overlay-field-${field.name}`}
                      disabled={recycleBusy}
                      aria-label={field.label}
                      aria-required={field.required ? true : undefined}
                      aria-invalid={fieldErrors[field.name] ? true : undefined}
                    />
                  ) : field.kind === "datetime" ? (
                    <input
                      className={styles.fieldEdit}
                      type="datetime-local"
                      defaultValue={field.value}
                      data-assembly-field={field.name}
                      data-assembly-content-id={String(contentId ?? "")}
                      data-assembly-value="datetime"
                      data-assembly-required={field.required ? "true" : undefined}
                      data-testid={`assembly-overlay-field-${field.name}`}
                      disabled={recycleBusy}
                      aria-label={field.label}
                      aria-required={field.required ? true : undefined}
                      aria-invalid={fieldErrors[field.name] ? true : undefined}
                    />
                  ) : field.kind === "keyword" ? (
                    <select
                      className={styles.fieldEdit}
                      defaultValue={field.value}
                      data-assembly-field={field.name}
                      data-assembly-content-id={String(contentId ?? "")}
                      data-assembly-value="keyword"
                      data-assembly-required={field.required ? "true" : undefined}
                      data-testid={`assembly-overlay-field-${field.name}`}
                      disabled={recycleBusy}
                      aria-label={field.label}
                      aria-required={field.required ? true : undefined}
                      aria-invalid={fieldErrors[field.name] ? true : undefined}
                    >
                      <option value="">
                        {field.emptyChoiceLabel || message(ASSEMBLY_MSG.KEYWORD_EMPTY)}
                      </option>
                      {field.value &&
                      !(field.choices ?? []).some((choice) => choice.value === field.value) ? (
                        <option value={field.value}>{field.value}</option>
                      ) : null}
                      {(field.choices ?? []).map((choice) => (
                        <option key={choice.value} value={choice.value}>
                          {choice.label || choice.value}
                        </option>
                      ))}
                    </select>
                  ) : field.kind === "yesno" ? (
                    <select
                      className={styles.fieldEdit}
                      defaultValue={field.value}
                      data-assembly-field={field.name}
                      data-assembly-content-id={String(contentId ?? "")}
                      data-assembly-value="yesno"
                      data-assembly-required={field.required ? "true" : undefined}
                      data-testid={`assembly-overlay-field-${field.name}`}
                      disabled={recycleBusy}
                      aria-label={field.label}
                      aria-required={field.required ? true : undefined}
                      aria-invalid={fieldErrors[field.name] ? true : undefined}
                    >
                      <option value="">
                        {field.emptyChoiceLabel || message(ASSEMBLY_MSG.YESNO_EMPTY)}
                      </option>
                      <option value="yes">
                        {field.yesLabel || message(ASSEMBLY_MSG.YESNO_YES)}
                      </option>
                      <option value="no">
                        {field.noLabel || message(ASSEMBLY_MSG.YESNO_NO)}
                      </option>
                      {field.value && field.value !== "yes" && field.value !== "no" ? (
                        <option value={field.value}>{field.value}</option>
                      ) : null}
                    </select>
                  ) : field.kind === "imagealt" ? (
                    <input
                      className={styles.fieldEdit}
                      type="text"
                      defaultValue={field.value}
                      data-assembly-field={field.name}
                      data-assembly-content-id={String(contentId ?? "")}
                      data-assembly-value="text"
                      data-assembly-image-field={field.imageFieldName ?? ""}
                      data-assembly-required={field.required ? "true" : undefined}
                      data-testid={`assembly-overlay-field-${field.name}`}
                      disabled={recycleBusy}
                      aria-label={field.label}
                      aria-required={field.required ? true : undefined}
                      aria-invalid={fieldErrors[field.name] ? true : undefined}
                      spellCheck={false}
                      autoComplete="off"
                    />
                  ) : field.kind === "singlechoice" ? (
                    <select
                      // Remount when the async catalog lands: defaultValue only
                      // applies on mount, and the fallback-only options are
                      // replaced by catalog options (Codex P1 regression).
                      // Disabled until the catalog lands so an edit made
                      // during loading cannot be reset by that remount.
                      key={`singlechoice-${field.name}-${(field.choices ?? [])
                        .map((choice) => choice.value)
                        .join("\u0001")}`}
                      className={styles.fieldEdit}
                      defaultValue={field.value}
                      disabled={
                        !Object.prototype.hasOwnProperty.call(
                          choiceCatalogs,
                          field.name,
                        ) || recycleBusy
                      }
                      data-catalog-ready={
                        Object.prototype.hasOwnProperty.call(
                          choiceCatalogs,
                          field.name,
                        )
                          ? "true"
                          : "false"
                      }
                      data-assembly-field={field.name}
                      data-assembly-content-id={String(contentId ?? "")}
                      data-assembly-value={ASSEMBLY_VALUE_CHOICE}
                      data-assembly-required={field.required ? "true" : undefined}
                      data-testid={`assembly-overlay-field-${field.name}`}
                      aria-label={field.label}
                      aria-required={field.required ? true : undefined}
                      aria-invalid={fieldErrors[field.name] ? true : undefined}
                    >
                      <option value="">
                        {field.emptyChoiceLabel || message(ASSEMBLY_MSG.CHOICE_EMPTY)}
                      </option>
                      {field.value &&
                      !(field.choices ?? []).some((choice) => choice.value === field.value) ? (
                        <option value={field.value}>{field.value}</option>
                      ) : null}
                      {(field.choices ?? []).map((choice) => (
                        <option key={choice.value} value={choice.value}>
                          {choice.label || choice.value}
                        </option>
                      ))}
                    </select>
                  ) : field.kind === "multichoice" ? (
                    <select
                      // Remount when the async catalog lands so the stored
                      // selection reapplies instead of silently clearing
                      // (Codex P1 regression).
                      key={`multichoice-${field.name}-${(field.choices ?? [])
                        .map((choice) => choice.value)
                        .join("\u0001")}`}
                      className={styles.fieldEdit}
                      multiple
                      disabled={
                        !Object.prototype.hasOwnProperty.call(
                          choiceCatalogs,
                          field.name,
                        ) || recycleBusy
                      }
                      data-catalog-ready={
                        Object.prototype.hasOwnProperty.call(
                          choiceCatalogs,
                          field.name,
                        )
                          ? "true"
                          : "false"
                      }
                      defaultValue={
                        field.value ? field.value.split("\n") : []
                      }
                      data-assembly-field={field.name}
                      data-assembly-content-id={String(contentId ?? "")}
                      data-assembly-value={ASSEMBLY_VALUE_CHOICE}
                      data-assembly-required={field.required ? "true" : undefined}
                      data-testid={`assembly-overlay-field-${field.name}`}
                      aria-label={field.label}
                      aria-required={field.required ? true : undefined}
                      aria-invalid={fieldErrors[field.name] ? true : undefined}
                    >
                      {field.value
                        .split("\n")
                        .filter((value) => value.length > 0)
                        .filter(
                          (value) =>
                            !(field.choices ?? []).some(
                              (choice) => choice.value === value,
                            ),
                        )
                        .map((value) => (
                          <option key={value} value={value} selected>
                            {value}
                          </option>
                        ))}
                      {(field.choices ?? []).map((choice) => (
                        <option key={choice.value} value={choice.value}>
                          {choice.label || choice.value}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <textarea
                      className={styles.fieldEdit}
                      rows={4}
                      defaultValue={field.value}
                      data-assembly-field={field.name}
                      data-assembly-content-id={String(contentId ?? "")}
                      data-assembly-value={ASSEMBLY_VALUE_LONGTEXT}
                      data-testid={`assembly-overlay-field-${field.name}`}
                      disabled={recycleBusy}
                      aria-label={field.label}
                      spellCheck={false}
                    />
                  )}
                  {fieldErrors[field.name] ? (
                    <span
                      className={styles.fieldError}
                      role="alert"
                      data-testid={`assembly-field-error-${field.name}`}
                    >
                      {fieldErrors[field.name]}
                    </span>
                  ) : null}
                </label>
              );
            })}
            </div>
          </>
        )}
      </div>
      </div>
      {dialog === "add" && selectedSlotId != null && contentId != null ? (
        <div className={styles.dialog} data-testid="assembly-slot-add-dialog">
          <div className={styles.dialogPanel}>
            <ContentBrowser
              mode="select"
              allowItemSelect
              allowFolderSelect={false}
              enableSearch
              title={message(ASSEMBLY_MSG.SLOT_BROWSER_TITLE)}
              onCancel={() => finishSlotDependentPick(null)}
              onConfirm={(selection: SelectionResult) => {
                void runSlotDialogWork(
                  async () => {
                    const slotId =
                      slotPickerRef.current?.slot.slotId ?? selectedSlotId;
                    const picked = await resolveSlotDependentPick(
                      selection,
                      slotId,
                      loadAllowedTemplates,
                    );
                    finishSlotDependentPick(picked);
                  },
                  () => {
                    finishSlotDependentPick(null);
                    setSlotNotice(message(ASSEMBLY_MSG.SLOT_FAILED));
                  },
                );
              }}
            />
          </div>
        </div>
      ) : null}
      {dialog === "sharedAsset" && sharedAssetTargetRegion != null && contentId != null ? (
        <div className={styles.dialog} data-testid="assembly-shared-asset-dialog">
          <div className={styles.dialogPanel}>
            <ContentBrowser
              mode="select"
              allowItemSelect
              allowFolderSelect={false}
              enableSearch
              title={message(ASSEMBLY_MSG.ASSET_BROWSE_TITLE)}
              onCancel={() => {
                setDialog(null);
                setSharedAssetTargetRegion(null);
              }}
              onConfirm={async (selection: SelectionResult) => {
                const targetRegion = sharedAssetTargetRegion;
                setDialog(null);
                setSharedAssetTargetRegion(null);
                const picked = selection.items[0];
                const payload = picked
                  ? sharedAssetDragPayloadForItem({
                      id: picked.id,
                      path: picked.path,
                      name: picked.name,
                      type: picked.type,
                      category: picked.category,
                    })
                  : null;
                if (payload != null) {
                  handleDropSharedAsset(targetRegion, payload);
                } else {
                  setLayoutOverrideNoticeRole("alert");
                  setLayoutOverrideNotice(message(ASSEMBLY_MSG.ASSET_PLACE_FAILED));
                }
              }}
            />
          </div>
        </div>
      ) : null}
      {richBrowse != null && richBrowse.element.isConnected ? (
        <div className={styles.dialog} data-testid="assembly-rich-browse-dialog">
          <div className={styles.dialogPanel}>
            <ContentBrowser
              mode="select"
              allowItemSelect
              allowFolderSelect={false}
              enableSearch
              // No allowedTypes token list for images: it cannot express
              // the custom-type-aware isRichImagePick predicate, so the
              // confirm-side guard is the single eligibility rule (#9571).
              allowedTypes={null}
              title={message(
                richBrowse.kind === "link"
                  ? ASSEMBLY_MSG.RICH_LINK_BROWSE_TITLE
                  : ASSEMBLY_MSG.RICH_IMAGE_BROWSE_TITLE,
              )}
              onCancel={closeRichBrowseRestore}
              onConfirm={(selection: SelectionResult) => {
                void confirmRichBrowse(selection);
              }}
            />
          </div>
        </div>
      ) : null}
      {dialog === "create" && selectedSlotId != null && contentId != null ? (
        <SlotCreateDialog
          slotId={selectedSlotId}
          initialFolder=""
          loadTypes={loadAllowedTypes}
          loadTemplates={loadAllowedTemplates}
          onCancel={() => finishSlotCreatePick(null)}
          onApply={(pick) => finishSlotCreatePick(pick)}
        />
      ) : null}
      {dialog === "change" && selectedRelId != null ? (
        <SlotChangeDialog
          slots={
            slotTemplatePickerRef.current?.slots ??
            canvas?.slots ??
            []
          }
          initialSlotId={
            slotTemplatePickerRef.current?.slot.slotId ?? selectedSlotId ?? 0
          }
          initialTemplateId={slotCtx?.snippetTemplateId}
          loadTemplates={loadAllowedTemplates}
          onCancel={() => finishSlotTemplatePick(null)}
          onApply={(pick) => finishSlotTemplatePick(pick)}
        />
      ) : null}
      {slotConfirmRequest ? (
        <ExplorerConfirmDialog
          title={message(EXPLORER_MSG.CONFIRM_DIALOG_TITLE)}
          body={slotConfirmRequest.body}
          testIdPrefix="assembly-slot-confirm"
          onConfirm={() => finishSlotConfirm(true)}
          onCancel={() => finishSlotConfirm(false)}
        />
      ) : null}
      {historyOpen && contentId != null ? (
        <PublishingHistoryDialog
          itemId={String(contentId)}
          onClose={() => setHistoryOpen(false)}
        />
      ) : null}
      {copyFolderOpen ? (
        <CopyDestinationPickerDialog
          defaultPath={copyFolderDefault}
          serverError={copyFolderServerError}
          onServerErrorClear={() => setCopyFolderServerError(null)}
          onPick={(target) => {
            void handleCopyToFolderPick(target);
          }}
          onCancel={() => {
            setCopyFolderOpen(false);
            setCopyFolderServerError(null);
            copyToFolderButtonRef.current?.focus();
          }}
        />
      ) : null}
      {moveOpen ? (
        <MoveDestinationPickerDialog
          defaultPath={moveSourceParent}
          onPick={(target) => {
            void handleMovePick(target);
          }}
          onCancel={() => setMoveOpen(false)}
        />
      ) : null}
      {publishOpen ? (
        <EditorPublishNowDialog
          busy={publishBusy}
          serverError={publishServerError}
          onCancel={() => {
            if (publishBusy) {
              return;
            }
            setPublishOpen(false);
            setPublishServerError(null);
          }}
          onConfirm={() => void handleConfirmPublishNow()}
        />
      ) : null}
      {workflowAssigneeDialog ? (
        <EditorWorkflowAssigneeDialog
          trigger={workflowAssigneeDialog}
          assignees={workflowAssignees}
          busy={workflowRunning}
          serverError={workflowAssigneeError}
          onCancel={handleAssigneeCancel}
          onConfirm={() => void handleAssigneeConfirm()}
        />
      ) : null}
      {incrementalApproveOpen ? (
        <EditorIncrementalApproveDialog
          busy={incrementalApproveBusy}
          serverError={incrementalApproveError}
          onCancel={() => {
            if (incrementalApproveBusy) {
              return;
            }
            setIncrementalApproveOpen(false);
            setIncrementalApproveError(null);
          }}
          onConfirm={() => void handleConfirmIncrementalApprove()}
        />
      ) : null}
      {incrementalUnapproveOpen ? (
        <EditorIncrementalUnapproveDialog
          busy={incrementalUnapproveBusy}
          serverError={incrementalUnapproveError}
          onCancel={() => {
            if (incrementalUnapproveBusy) {
              return;
            }
            setIncrementalUnapproveOpen(false);
            setIncrementalUnapproveError(null);
          }}
          onConfirm={() => void handleConfirmIncrementalUnapprove()}
        />
      ) : null}
      {incrementalRemoveOpen ? (
        <EditorIncrementalRemoveDialog
          busy={incrementalRemoveBusy}
          serverError={incrementalRemoveError}
          onCancel={() => {
            if (incrementalRemoveBusy) {
              return;
            }
            setIncrementalRemoveOpen(false);
            setIncrementalRemoveError(null);
          }}
          onConfirm={() => void handleConfirmIncrementalRemove()}
        />
      ) : null}
      {approveReject ? (
        <EditorApproveRejectDialog
          action={approveReject.action}
          trigger={approveReject.trigger}
          comment={approveRejectComment}
          onCommentChange={setApproveRejectComment}
          commentRequired={triggerRequiresComment(
            approveReject.trigger,
            effectiveCommentRequiredTriggers,
          )}
          busy={approveRejectBusy}
          serverError={approveRejectError}
          onCancel={handleCancelApproveReject}
          onConfirm={() => void handleConfirmApproveReject()}
        />
      ) : null}
      {scheduleOpen && scheduleCurrent ? (
        <ScheduleDatesDialog
          current={scheduleCurrent}
          busy={scheduleSaving}
          serverError={scheduleServerError}
          onCancel={() => {
            if (scheduleSaving) {
              return;
            }
            setScheduleOpen(false);
            setScheduleServerError(null);
          }}
          onSave={(dates) => {
            void handleSaveSchedule(dates);
          }}
        />
      ) : null}
      {clearScheduleOpen && clearScheduleCurrent ? (
        <EditorClearScheduleDialog
          current={clearScheduleCurrent}
          busy={clearScheduleSaving}
          serverError={clearScheduleServerError}
          onCancel={() => {
            if (clearScheduleSaving) {
              return;
            }
            setClearScheduleOpen(false);
            setClearScheduleServerError(null);
          }}
          onConfirm={() => {
            void handleConfirmClearSchedule();
          }}
        />
      ) : null}
      {compareOpen && contentId != null ? (
        <div
          className={styles.compareOverlay}
          data-testid="assembly-compare-overlay"
        >
          <AssemblyCompareHost
            embedded
            contentId={contentId}
            templateId={templateId}
            loadTemplates={loadTemplates}
            loadCompare={loadCompare}
            loadRevisions={loadRevisions}
            onClose={() => setCompareOpen(false)}
          />
        </div>
      ) : null}
      <div
        className={styles.previewViewportBar}
        data-testid="assembly-preview-viewport-bar"
        role="radiogroup"
        aria-label={DESIGN_MSG.LAYOUT_VIEWPORT}
      >
        <span className={styles.label}>{DESIGN_MSG.LAYOUT_VIEWPORT}</span>
        {VIEWPORT_PRESET_IDS.map((presetId) => {
          const selected = previewViewportId === presetId;
          return (
            <button
              key={presetId}
              type="button"
              role="radio"
              aria-checked={selected}
              className={styles.previewViewportBtn}
              data-testid={`assembly-preview-viewport-${presetId}`}
              data-viewport-id={presetId}
              onClick={() => setPreviewViewportId(presetId)}
            >
              {previewViewportLabels[presetId]}
            </button>
          );
        })}
        {previewViewportId === "custom" ? (
          <span className={styles.previewViewportCustom}>
            <label htmlFor="assembly-preview-viewport-custom-width">
              {DESIGN_MSG.LAYOUT_VIEWPORT_CUSTOM_WIDTH}
            </label>
            <input
              id="assembly-preview-viewport-custom-width"
              className={styles.previewViewportCustomInput}
              data-testid="assembly-preview-viewport-custom-width"
              aria-label={DESIGN_MSG.LAYOUT_VIEWPORT_CUSTOM_WIDTH}
              inputMode="numeric"
              value={previewCustomWidth}
              onChange={(event) => setPreviewCustomWidth(event.target.value)}
            />
          </span>
        ) : null}
        {previewViewportInvalid ? (
          <span
            role="alert"
            className={styles.previewViewportInvalid}
            data-testid="assembly-preview-viewport-invalid"
          >
            {DESIGN_MSG.LAYOUT_VIEWPORT_CUSTOM_WIDTH_INVALID}
          </span>
        ) : null}
      </div>
      <div className={styles.stage} data-testid="assembly-stage">
        {richField != null ? (
          <RichTextToolbar
            key={richField.name}
            target={richField.element}
            fieldName={richField.name}
            fieldLabel={richField.label}
            onClose={() => setRichField(null)}
            onApplied={() => {
              syncSessionDraft(true);
            }}
            onBrowseManagedLink={(selection) => {
              richBrowseGenRef.current += 1;
              setRichBrowse({
                kind: "link",
                element: richField.element,
                selection,
                gen: richBrowseGenRef.current,
                htmlAtOpen: richField.element.innerHTML,
              });
            }}
            onBrowseManagedImage={(selection) => {
              richBrowseGenRef.current += 1;
              setRichBrowse({
                kind: "image",
                element: richField.element,
                selection,
                gen: richBrowseGenRef.current,
                htmlAtOpen: richField.element.innerHTML,
              });
            }}
          />
        ) : null}
        {errorKey ? (
          <div className={styles.status} role="alert" data-testid="assembly-error">
            {message(errorKey)}
          </div>
        ) : loading && !previewHref ? (
          <div className={styles.status} role="status" data-testid="assembly-loading">
            {message(ASSEMBLY_MSG.LOADING)}
          </div>
        ) : previewHref ? (
          <div
            className={styles.previewFrameScroll}
            data-testid="assembly-preview-frame-scroll"
            data-viewport={previewViewportId}
            data-viewport-width={String(previewFrameWidth)}
          >
            <iframe
              key={previewReloadTick}
              ref={frameRef}
              className={styles.iframe}
              data-testid="assembly-preview-frame"
              data-viewport={previewViewportId}
              data-viewport-width={String(previewFrameWidth)}
              style={{
                width: `${previewFrameWidth}px`,
                maxWidth: "none",
              }}
              title={message(ASSEMBLY_MSG.IFRAME_TITLE)}
              src={previewHref}
              onLoad={() => {
                // A reload replaces the preview document; drop the toolbar target.
                // The load paint is the first paint of the real preview
                // document, so it may consume an armed restore draft.
                previewPaintedRef.current = true;
                setRichField(null);
                paintFieldOverlay();
                postCanvasSelectionToPreview();
                // Repost the latest resolved viewport now that this
                // document can receive it (load-tick-gated effect, #9259).
                setPreviewFrameLoadTick((tick) => tick + 1);
              }}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
