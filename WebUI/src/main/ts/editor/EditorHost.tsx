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
 * React Content Editor host (995): checkout + content-type field form.
 * Rich controls persist through itemmanagement fields / binary APIs.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import {
  getContentTypeDetail,
  listContentTypes,
} from "../api/developer/contentTypesApi";
import { listKeywords } from "../api/developer/keywordsApi";
import type {
  CommunitySummary,
  ContentTypeFieldSummary,
  ContentTypeSummary,
  KeywordSummary,
} from "../api/developer/types";
import type { NamedObjectRef } from "../api/developer/types";
import type { PSLocalDependencySummary } from "../api/contentExplorer/relationship";
import type { SlotCanvas } from "../api/contentExplorer/slotRelationshipApi";
import type { ItemEditorBinaryMeta } from "./itemBinaryApi";
import {
  createNewCopy,
  createPromotableVersion,
  type ItemCopyResult,
} from "../api/contentExplorer/itemCopyApi";
import {
  changeItemWorkflow,
  delegateItemAssignees,
  getItemAssignees,
  getItemWorkflowChoices,
  getItemWorkflowTransitions,
  transitionItem,
  type ItemAssignees,
  type ItemStateTransition,
  type ItemWorkflowChoices,
} from "../api/contentExplorer/itemWorkflowApi";
import { deleteFolderItem, findItemById, renameFolderItem } from "../api/contentExplorer/pathApi";
import { formatApiError, isApiError, isSessionRedirectError } from "../api/client";
import { CopyDestinationPickerDialog } from "../contentExplorer/CopyDestinationPickerDialog";
import { MoveDestinationPickerDialog } from "../contentExplorer/MoveDestinationPickerDialog";
import { useExplorerConfirmDialog } from "../contentExplorer/useExplorerConfirmDialog";
import { parsePositiveInt } from "../assembly/assemblyHostUrl";
import { captureDialogOpener, useDialogEscape, useDialogFocusTrap } from "../architecture/useDialogEscape";
import { message } from "../i18n/message";
import {
  applyContentTypeDefaults,
  mergeEditorRows,
  isGroupedChoiceRow,
  type EditorFieldRow,
} from "./controlKinds";
import {
  browserFieldErrorAnchorStorage,
  clearPersistedEditorFieldErrors,
  collectFieldErrorSummaryEntries,
  collectInvalidDateFieldErrors,
  collectRequiredFieldErrors,
  dropPersistedEditorFieldError,
  dropPersistedEditorFieldErrorsByPrefix,
  editorFieldErrorId,
  editorFieldLabelId,
  firstInvalidEditorFieldName,
  focusInvalidEditorField,
  mapSaveApiErrorToFieldErrors,
  readPersistedEditorFieldErrors,
  writePersistedEditorFieldErrors,
} from "./editorFieldErrors";
import {
  ASYNC_FIELD_VALIDATION_DEBOUNCE_MS,
  asyncValidationKey,
  asyncValidationTargetForRow,
  createAsyncValidationTracker,
  invalidateAsyncValidations,
  isLatestAsyncValidation,
  mergeAsyncFieldError,
  scheduleAsyncValidation,
  type AsyncFieldValidateFn,
  type AsyncFieldValidationTarget,
  type AsyncValidationTracker,
} from "./editorAsyncFieldValidation";
import {
  collectInvalidHtmlFieldErrors,
  collectUnsafeHtmlFieldErrors,
} from "./htmlField";
import { collectInvalidLongTextFieldErrors } from "./longTextField";
import { collectInvalidSingleLineTextFieldErrors } from "./singleLineTextField";
import {
  collectInvalidLinkFieldErrors,
  collectLinkNulFieldErrors,
} from "./linkField";
import {
  collectDecimalNulFieldErrors,
  collectInvalidNumericFieldErrors,
  collectNumberNulFieldErrors,
  numberContainsNul,
} from "./numericField";
import {
  collectYesNoNulFieldErrors,
  yesNoContainsNul,
} from "./yesnoField";
import { collectTableNulFieldErrors } from "./tableField";
import {
  buildChildTableRenderModels,
  childCellKey,
  childCellValueForKey,
  childDraftFromPayload,
  childDraftIsDirty,
  childReviewDrawerEntries,
  childTablesForEditorSave,
  collectChildTableNulFieldErrors,
  collectRequiredChildFieldErrors,
  isChildReviewEntry,
  maxLocalChildRowCounter,
  parseChildTableDrafts,
  revertChildTableReviewEntry,
  type ChildTableColumn,
  type ChildTableDraft,
  type ChildTableModel,
} from "./childTable";
import {
  collectDateNulFieldErrors,
  collectDatetimeNulFieldErrors,
} from "./dateField";
import { collectFileNulFieldErrors } from "./fileField";
import {
  collectImageAltRequiredFieldErrors,
  IMAGE_ALT_SUFFIX,
  imageAltCurrentValue,
  imageAltFieldName,
  imageAltIsDirty,
  imageAltSaveEntries,
  imageAltStoredValue,
  managedImageAltNames,
} from "./imageAlt";
import { DateFieldWidget } from "./widgets/DateFieldWidget";
import { ChildTableWidget } from "./widgets/ChildTableWidget";
import { TableFieldWidget } from "./widgets/TableFieldWidget";
import {
  SimpleCatalogTable,
  type SimpleCatalogRow,
} from "../components/CatalogTable";
import {
  canCopyFromEditor,
  copyEditorItemToFolder,
  editorCopyErrorReason,
  parseCopyLandingContentId,
  type EditorCopyKind,
} from "./editorCopy";
import {
  canRenameFromEditor,
  editorItemPathFromLookup,
  editorListingName,
  editorRenameErrorReason,
  renameLanded,
  renameNameContainsNul,
} from "./editorRename";
import {
  canMoveFromEditor,
  cmsFoldersEqual,
  editorMoveErrorReason,
  moveEditorItemToFolder,
  parentFolderOfItemPath,
} from "./editorMove";
import {
  explorerRouteForItemPath,
  openFolderNotice,
  type OpenFolderNotice,
} from "./editorOpenFolder";
import {
  canRecycleFromEditor,
  editorClosedAfterRecycle,
  editorRecycleErrorReason,
  editorRecycleItemPath,
  focusRecycleError,
  formatRecycleItemNotice,
  type EditorRecycleTarget,
} from "./editorRecycle";
import {
  canForceCheckInFromEditor,
  canUseEditorCheckoutActions,
  checkinCommentContainsNul,
  editorLockErrorReason,
  formatLockOwnerNotice,
  isCheckedOutToSelf,
  type EditorCheckoutUserInfo,
} from "./editorCheckout";
import { forceCheckInItem } from "../api/contentExplorer/itemWorkflowApi";
import {
  fetchItemRevisionCompare,
  fetchItemRevisions,
  restoreItemRevision,
  type ItemAuditComment,
  type ItemRevision,
  type ItemRevisionCompare,
  type ItemRevisionsSummary,
} from "../api/contentExplorer/itemRevisionsApi";
import {
  applyRevisionFieldValue,
  canRestoreFromEditor,
  changedCompareFieldNames,
  collapseWordDiffCell,
  collapsedWordDiffHiddenWords,
  computeWordDiff,
  describeRestoredCompareField,
  editorRevisionErrorReason,
  formatCollapsedWordDiffCount,
  formatCompareNavStatus,
  isEmptyRevisionCompare,
  parseRevisionId,
  restoreOpenSelection,
  restoreRevisionConfirmBody,
  revisionCompareSelection,
  summarizeRevisionRow,
  type RestoredCompareField,
  type WordDiffSegment,
} from "./editorRevisions";
import {
  canViewWorkflowHistoryFromEditor,
  workflowHistoryEntries,
} from "./editorWorkflowHistory";
import {
  canViewScheduledTransitionsFromEditor,
  scheduledTransitionEntries,
} from "./editorScheduledTransitions";
import { fetchPreviewLocation } from "../api/contentExplorer/assemblyApi";
import {
  canPreviewFromEditor,
  editorChosenTemplateFrameUrl,
  editorDefaultPreviewFrameUrl,
  editorDraftIsDirty,
  numericPreviewTemplates,
  positivePreviewTemplateId,
  previewEditorItem,
  PREVIEW_TEMPLATE_CURRENT,
} from "./editorPreview";
import {
  canRevertFromEditor,
  editorDirtyFieldNames,
  revertedEditorDraft,
} from "./editorRevert";
import {
  errorsWithoutField,
  revertedDraftValueForField,
  reviewDrawerEntries,
  reviewEntryLabel,
  takeStagedBinaryRevert,
  type ReviewFieldDiff,
} from "./editorReviewDrawer";
import {
  browserAutosaveStorage,
  clearAutosavedEditorDraft,
  readAutosavedEditorDraft,
  shouldOfferAutosaveRestore,
  writeAutosavedEditorDraft,
  type AutosavedEditorDraft,
} from "./editorAutosave";
import {
  loadLinkedPagesForTakedown,
  type LinkedPageForTakedown,
} from "../contentExplorer/itemPublish";
import { PublishingHistoryDialog } from "../contentExplorer/PublishingHistoryDialog";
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
} from "./editorPublish";
import {
  classifyContentItem,
  resolveContentItemHost,
} from "./itemTemplateRouting";
import { ScheduleDatesDialog } from "../contentExplorer/ScheduleDatesDialog";
import type { ItemScheduleDates } from "../contentExplorer/itemScheduleDates";
import { EditorClearScheduleDialog } from "./EditorClearScheduleDialog";
import { EditorApproveRejectDialog } from "./EditorApproveRejectDialog";
import type { EditorApproveRejectAction } from "./EditorApproveRejectDialog";
import { EditorIncrementalApproveDialog } from "./EditorIncrementalApproveDialog";
import { EditorPublishNowDialog } from "./EditorPublishNowDialog";
import { EditorIncrementalRemoveDialog } from "./EditorIncrementalRemoveDialog";
import { EditorIncrementalUnapproveDialog } from "./EditorIncrementalUnapproveDialog";
import {
  clearedEditorScheduleDates,
  editorClearRefreshSucceeded,
  editorClearScheduleFailureMessage,
  editorScheduleFailureMessage,
  loadEditorScheduleDates,
  saveEditorScheduleDates,
} from "./editorSchedule";
import {
  approveEditorItemToIncrementalQueue,
  editorIncrementalApproveFailureMessage,
  editorItemCanJoinIncrementalQueue,
} from "./editorIncrementalApprove";
import {
  editorIncrementalRemoveFailureMessage,
  removeEditorItemFromIncrementalQueue,
} from "./editorIncrementalRemove";
import {
  editorIncrementalUnapproveFailureMessage,
  unapproveEditorItemOnIncrementalQueue,
} from "./editorIncrementalUnapprove";
import {
  canCreateFromEditor,
  editorCreateErrorKey,
  editorCreateErrorReason,
  parseCreateLandingContentId,
  validateEditorCreateInput,
} from "./editorCreate";
import {
  editorBinaryErrorReason,
  isImageFile,
  type EditorBinaryErrorReason,
} from "./editorBinary";
import { editorSaveErrorReason, type EditorSaveErrorReason } from "./editorSave";
import {
  fieldsForEditorSave,
  schemaReadOnlyFieldNames,
} from "./editorReadOnlySave";
import {
  changePageTemplate,
  isAllowedPageTemplate,
  pageTemplateIdFromFields,
  resolvePageTemplateSelection,
  withPageTemplateField,
} from "./editorPageTemplate";
import {
  isExplorerPageType,
  loadPageTemplates,
  templatesFromContentType,
  type PageTemplateChoice,
} from "./pageTemplates";
import {
  canChangeEditorWorkflow,
  canRunEditorTransition,
  confirmEditorAssignees,
  editorAssigneeStep,
  editorTransitionHttpFailure,
  formatDelegationNotice,
  normalizeAdhocAssignees,
  resolveCommentRequiredTriggers,
  triggerRequiresAssignees,
  triggerRequiresComment,
  uniqueTransitionTriggers,
  workflowCommentContainsNul,
  focusWorkflowComment,
  focusWorkflowDone,
  focusWorkflowTrigger,
  isTransitionFocusInside,
} from "./editorWorkflow";
import {
  canSaveDelegation,
  editorDelegationHttpFailure,
} from "./editorDelegation";
import {
  createEditorItem,
  type ItemCreateRequest,
  type ItemCreateResult,
} from "./itemCreateApi";
import {
  checkinEditorItem,
  checkoutEditorItem,
  fetchItemEditorFields,
  saveItemEditorFields,
  validateItemEditorField,
  visibleEditorRevision,
  type ItemEditorChildTable,
  type ItemEditorFields,
} from "./itemFieldsApi";
import {
  clearItemEditorBinary,
  downloadItemEditorBinary,
  uploadItemEditorBinary,
} from "./itemBinaryApi";
import styles from "./EditorHost.module.css";
import { normalizeEditorMode, type EditorHostMode } from "./editorHostUrl";
import { ContentPickerDialog } from "./tiptap/ContentPickerDialog";
import { linkPreviewText } from "./editorLinkPreview";
import { resolveLinkPreview } from "./editorLinkTarget";
import { EditorRelatedContentPanel } from "./EditorRelatedContentPanel";
import {
  EditorPageMetadataPanel,
  PageSummaryPreview,
} from "./EditorPageMetadataPanel";
import { EditorSiteImpactPanel } from "./EditorSiteImpactPanel";
import {
  defaultPageMetadataOpenGroups,
  groupPageMetadataRows,
  isAutoSummaryOn,
  PAGE_METADATA_ARIA_REQUIRED_FIELDS,
  PAGE_METADATA_AUTO_SUMMARY_FIELD,
  PAGE_METADATA_SUMMARY_FIELD,
  pageMetadataGroupsWithErrors,
  withPageFilenameField,
} from "./editorPageMetadata";
import { EditorWorkflowAssigneeDialog } from "./EditorWorkflowAssigneeDialog";
import { resolveApproveRejectTriggers } from "./editorApproveReject";
import { EditorScheduledTransitionsPanel } from "./EditorScheduledTransitionsPanel";
import { EditorWorkflowHistoryPanel } from "./EditorWorkflowHistoryPanel";
import { EditorWorkflowPanel } from "./EditorWorkflowPanel";
import { EditorDelegationPanel } from "./EditorDelegationPanel";
import { EDITOR_MSG } from "./messages";
import { TranslationsPanel } from "../contentExplorer/TranslationsPanel";
import {
  createTranslations,
  listItemTranslationVariants,
  type CreateTranslationsResult,
  type ItemTranslationVariants,
} from "../api/contentExplorer/translationsApi";
import { listLocales } from "../api/developer/localesApi";
import type { LocaleSummary } from "../api/developer/types";
import {
  collectCommunityNulFieldErrors,
  CommunityFieldWidget,
} from "./widgets/CommunityFieldWidget";
import {
  choiceOutsideCatalogMessage,
  collectChoiceNulFieldErrors,
  collectChoiceOutsideCatalogErrors,
  fetchFieldChoiceCatalog,
  type ChoiceOption,
} from "./choiceField";
import { FileFieldWidget } from "./widgets/FileFieldWidget";
import { HtmlFieldWidget } from "./widgets/HtmlFieldWidget";
import {
  collectImageNulFieldErrors,
  ImageFieldWidget,
} from "./widgets/ImageFieldWidget";
import {
  collectKeywordNulFieldErrors,
  collectKeywordOutsideCatalogErrors,
  KeywordFieldWidget,
  keywordOutsideCatalogMessage,
  type KeywordOption,
} from "./widgets/KeywordFieldWidget";
import { MultiChoiceFieldWidget } from "./widgets/MultiChoiceFieldWidget";
import { CheckboxTreeFieldWidget } from "./widgets/CheckboxTreeFieldWidget";
import { PromoteForm } from "./widgets/PromoteForm";
import { SingleChoiceFieldWidget } from "./widgets/SingleChoiceFieldWidget";
import { isFieldReadOnly, isFieldVisible } from "./fieldRulesEval";
import {
  getContentTypeFieldRuleExpressions,
  type ContentTypeFieldRuleExpressions,
} from "../api/developer/contentTypeFieldRules";
import { fetchCategoryTree } from "../api/categoryTree";
import type { CategoryNode } from "../workflowAdmin/category/CategoriesSection";

export { mergeEditorRows } from "./controlKinds";

/** Default taxonomy loader for {@code sys_CheckBoxTree} rows (#8341). */
async function defaultLoadCategoryTree(): Promise<CategoryNode[]> {
  const tree = await fetchCategoryTree();
  return tree.topLevelNodes;
}

/**
 * Render one compare cell with word-level inline diff spans (#6533).
 *
 * <p>The older cell keeps {@code same + removed} segments (removals in
 * {@code <del>}), the newer cell keeps {@code same + added} segments
 * (additions in {@code <ins>}). Unchanged text renders as a plain span so
 * screen readers read the cell value without markup noise.</p>
 */
export function renderWordDiffCell(
  segments: WordDiffSegment[],
  side: "older" | "newer",
): React.ReactNode {
  const keep: Record<WordDiffSegment["kind"], boolean> = {
    same: true,
    removed: side === "older",
    added: side === "newer",
  };
  return (
    <>
      {segments
        .filter((segment) => keep[segment.kind])
        .map((segment, index) =>
          segment.kind === "same" ? (
            <span key={index}>{segment.text}</span>
          ) : side === "older" ? (
            <del key={index} className={styles.compareRemoved}>
              {segment.text}
            </del>
          ) : (
            <ins key={index} className={styles.compareAdded}>
              {segment.text}
            </ins>
          ),
        )}
    </>
  );
}

/**
 * One compare cell with collapsible unchanged runs (#6672).
 *
 * <p>Long unchanged stretches collapse to an ellipsis with the hidden word
 * count; one toggle per cell expands them again. The open/closed state is
 * component state keyed by the caller (revision pair + field + side), so a
 * parent re-render keeps the author's choice while a new compare starts
 * collapsed. The toggle is a native button ({@code aria-expanded}), and
 * {@code Escape} collapses an open cell without moving focus — the toggle
 * itself stays mounted. Cells with no collapsed run render exactly what
 * {@link renderWordDiffCell} renders, with no toggle.</p>
 */
function CollapsibleWordDiffCell({
  segments,
  side,
  fieldName,
}: {
  segments: WordDiffSegment[];
  side: "older" | "newer";
  fieldName: string;
}): React.ReactNode {
  const [expanded, setExpanded] = useState(false);
  const parts = collapseWordDiffCell(segments, side);
  const hidden = collapsedWordDiffHiddenWords(parts);
  const testSide = side === "older" ? "left" : "right";
  if (hidden === 0) {
    return renderWordDiffCell(segments, side);
  }
  return (
    <>
      {expanded ? (
        renderWordDiffCell(segments, side)
      ) : (
        <>
          {parts.map((part, index) =>
            part.collapsed ? (
              <span
                key={index}
                aria-hidden="true"
                className={styles.compareEllipsis}
              >
                …
              </span>
            ) : part.kind === "same" ? (
              <span key={index}>{part.text}</span>
            ) : side === "older" ? (
              <del key={index} className={styles.compareRemoved}>
                {part.text}
              </del>
            ) : (
              <ins key={index} className={styles.compareAdded}>
                {part.text}
              </ins>
            ),
          )}
        </>
      )}{" "}
      <button
        type="button"
        className={styles.compareCellToggle}
        data-testid={`editor-compare-cell-toggle-${testSide}-${fieldName}`}
        aria-expanded={expanded}
        onClick={() => setExpanded((open) => !open)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && expanded) {
            setExpanded(false);
          }
        }}
      >
        {expanded
          ? message(EDITOR_MSG.COMPARE_CELL_COLLAPSE)
          : formatCollapsedWordDiffCount(
              message(EDITOR_MSG.COMPARE_CELL_EXPAND),
              hidden,
            )}
      </button>
    </>
  );
}

/** Coerce item-field JSON so controlled inputs never receive a number. */
export function fieldValueAsString(value: unknown): string {
  return value == null ? "" : String(value);
}

/**
 * Default async per-field server check (#7960, parent #4532): one field to
 * {@code POST …/itemmanagement/item/fields/validate/{id}}. Resolves to the
 * server rejection message, or {@code null} when the value validates. A
 * session redirect resolves as valid — the global session handler owns that
 * navigation, not the field row. A transport failure (no HTTP response)
 * also resolves as valid so offline typing never flags the row; save
 * remains the source of truth.
 */
async function defaultAsyncFieldValidate(
  itemId: string,
  field: AsyncFieldValidationTarget,
): Promise<string | null> {
  try {
    await validateItemEditorField(itemId, field);
    return null;
  } catch (err) {
    if (isSessionRedirectError(err)) {
      return null;
    }
    if (isApiError(err)) {
      return asyncFieldRejectionMessage(err);
    }
    return null;
  }
}

/**
 * Rejection text for an async field check that threw. The validate endpoint
 * names the field in the 400/404 body, so the body text is the inline
 * message; an empty body falls back to the generic save failure.
 */
export function asyncFieldRejectionMessage(err: unknown): string {
  return formatApiError(err, "") || message(EDITOR_MSG.SAVE_FAILED);
}

/**
 * Save-time binary upload failure copy (#5794). A missing entry (generic
 * failures) means the error is rethrown for the generic save-failure path.
 */
const BINARY_UPLOAD_SAVE_KEYS: Record<
  EditorBinaryErrorReason,
  { image: string; file: string } | undefined
> = {
  forbidden: {
    image: EDITOR_MSG.IMAGE_FORBIDDEN,
    file: EDITOR_MSG.FILE_FORBIDDEN,
  },
  tooLarge: {
    image: EDITOR_MSG.IMAGE_TOO_LARGE,
    file: EDITOR_MSG.FILE_TOO_LARGE,
  },
  badRequest: {
    image: EDITOR_MSG.IMAGE_BAD_REQUEST,
    file: EDITOR_MSG.FILE_BAD_REQUEST,
  },
  conflict: {
    image: EDITOR_MSG.IMAGE_CONFLICT,
    file: EDITOR_MSG.FILE_CONFLICT,
  },
  failed: undefined,
};

type SaveFailureKindRule = {
  /** Row kinds covered by this rule, in save-banner priority order. */
  kinds: readonly string[];
  /** Save reasons that map onto this group (link additionally maps notFound). */
  statuses: readonly EditorSaveErrorReason[];
  forbiddenKey?: string;
  notFoundKey?: string;
  badRequestKey: string;
};

/**
 * Per-kind save-failure mapping (#5794: replaces nine near-identical inline
 * blocks in handleSave). The first rule (in order) whose status matches and
 * whose kind is either named by the server error or is the only field of
 * its kind wins the banner; an earlier badRequest winner blocks later
 * rules, mirroring the original `!html400 && …` chain.
 */
const SAVE_FAILURE_KIND_RULES: readonly SaveFailureKindRule[] = [
  {
    kinds: ["html"],
    statuses: ["badRequest", "forbidden"],
    forbiddenKey: EDITOR_MSG.HTML_FORBIDDEN,
    badRequestKey: EDITOR_MSG.HTML_BAD_REQUEST,
  },
  {
    kinds: ["longtext"],
    statuses: ["badRequest", "forbidden"],
    forbiddenKey: EDITOR_MSG.LONGTEXT_FORBIDDEN,
    badRequestKey: EDITOR_MSG.LONGTEXT_BAD_REQUEST,
  },
  {
    kinds: ["number"],
    statuses: ["badRequest", "forbidden"],
    forbiddenKey: EDITOR_MSG.NUMBER_FORBIDDEN,
    badRequestKey: EDITOR_MSG.NUMBER_BAD_REQUEST,
  },
  {
    kinds: ["link"],
    statuses: ["notFound", "forbidden", "badRequest"],
    forbiddenKey: EDITOR_MSG.LINK_FORBIDDEN,
    notFoundKey: EDITOR_MSG.LINK_NOT_FOUND,
    badRequestKey: EDITOR_MSG.LINK_BAD_REQUEST,
  },
  {
    kinds: ["keyword"],
    statuses: ["forbidden", "badRequest"],
    forbiddenKey: EDITOR_MSG.KEYWORD_FORBIDDEN,
    badRequestKey: EDITOR_MSG.KEYWORD_BAD_REQUEST,
  },
  {
    kinds: ["singlechoice", "multichoice"],
    statuses: ["forbidden", "badRequest"],
    forbiddenKey: EDITOR_MSG.CHOICE_FORBIDDEN,
    badRequestKey: EDITOR_MSG.CHOICE_BAD_REQUEST,
  },
  {
    kinds: ["date", "datetime"],
    statuses: ["forbidden", "badRequest"],
    forbiddenKey: EDITOR_MSG.DATE_FORBIDDEN,
    badRequestKey: EDITOR_MSG.DATE_BAD_REQUEST,
  },
  {
    kinds: ["yesno"],
    statuses: ["forbidden", "badRequest"],
    forbiddenKey: EDITOR_MSG.YESNO_FORBIDDEN,
    badRequestKey: EDITOR_MSG.YESNO_BAD_REQUEST,
  },
  {
    kinds: ["community"],
    statuses: ["forbidden", "badRequest"],
    forbiddenKey: EDITOR_MSG.COMMUNITY_FORBIDDEN,
    badRequestKey: EDITOR_MSG.COMMUNITY_BAD_REQUEST,
  },
  {
    kinds: ["text"],
    statuses: ["forbidden", "badRequest"],
    forbiddenKey: EDITOR_MSG.TEXT_FORBIDDEN,
    badRequestKey: EDITOR_MSG.TEXT_BAD_REQUEST,
  },
];

/**
 * Banner key for the winning save-failure rule (#5794).
 */
function saveFailureMessageKey(
  saveReason: EditorSaveErrorReason,
  rule: SaveFailureKindRule,
): string {
  if (saveReason === "notFound" && rule.notFoundKey != null) {
    return rule.notFoundKey;
  }
  if (saveReason === "forbidden" && rule.forbiddenKey != null) {
    return rule.forbiddenKey;
  }
  return rule.badRequestKey;
}

/**
 * Stable default keyword-catalog loader (#7986). The content editor route
 * renders `<EditorHost />` with no `loadKeywords` seam, so without a
 * module-level default every keyword widget would fall back to its own
 * per-render loader identity and refetch the catalog in a loop.
 */
function defaultLoadKeywords(): Promise<KeywordSummary[]> {
  return listKeywords(true);
}

export interface EditorHostProps {
  loadFields?: (itemId: string) => Promise<ItemEditorFields>;
  saveFields?: (
    itemId: string,
    payload: ItemEditorFields,
  ) => Promise<ItemEditorFields>;
  /**
   * Test seam: async per-field server check (#7960). Defaults to the
   * {@code fields/validate/{id}} endpoint; resolves to the rejection message
   * or {@code null} when the value validates.
   */
  validateField?: AsyncFieldValidateFn;
  checkout?: (itemId: string) => Promise<EditorCheckoutUserInfo | void>;
  checkin?: (itemId: string, comment?: string) => Promise<void>;
  /** Admin force check-in of another user's checkout ({@code forceCheckIn/{id}}). */
  forceCheckin?: (itemId: string) => Promise<void>;
  /** Test seam: confirm force check-in (defaults to the in-app confirm dialog). */
  confirmForceCheckin?: (body: string) => boolean | Promise<boolean>;
  loadType?: (typeName: string) => Promise<{
    fields?: ContentTypeFieldSummary[];
    childFieldSets?: string[];
    allowedTemplates?: unknown[];
  }>;
  /**
   * Test seam: field-level visibility / read-only rules (#8341). Defaults to
   * {@code GET /services/contenttypes/{type}/fields/{field}/ruleExpressions}.
   */
  loadFieldRules?: (
    contentType: string,
    fieldName: string,
  ) => Promise<ContentTypeFieldRuleExpressions>;
  /** Test seam: taxonomy tree for {@code sys_CheckBoxTree} rows (#8341). */
  loadCategoryTree?: () => Promise<CategoryNode[]>;
  uploadBinary?: (
    itemId: string,
    field: string,
    file: File,
  ) => Promise<unknown>;
  /** Test seam: DELETE stored binary ({@code binary/{id}/{field}}). */
  clearBinary?: (itemId: string, field: string) => Promise<unknown>;
  loadKeywords?: () => Promise<KeywordSummary[]>;
  /**
   * Choice-catalog loader (#8170): CD-07 controlProperties for one
   * content-type field. Defaults to {@code fetchFieldChoiceCatalog}; tests
   * inject a stub. The host binds it per field with a stable identity so
   * choice widgets never refetch on re-render.
   */
  loadChoiceCatalog?: (
    contentType: string,
    fieldName: string,
  ) => Promise<ChoiceOption[]>;
  loadCommunities?: () => Promise<CommunitySummary[]>;
  loadBinaryMeta?: (itemId: string, field: string) => Promise<ItemEditorBinaryMeta>;
  /** Test seam: stored binary GET ({@code binary/{id}/{field}/content}). */
  downloadBinary?: (
    itemId: string,
    field: string,
    storedName: string,
  ) => Promise<{ filename: string; bytes: Uint8Array<ArrayBuffer> }>;
  /** Test seam: allowed transitions ({@code getTransitions}). */
  loadTransitions?: (itemId: string) => Promise<ItemStateTransition>;
  /** Test seam: content-type workflow catalog ({@code allowedWorkflows}). */
  loadWorkflowChoices?: (itemId: string) => Promise<ItemWorkflowChoices>;
  /** Test seam: {@code POST changeWorkflow}. */
  changeWorkflow?: (itemId: string, workflowId: string) => Promise<ItemStateTransition>;
  /** Test seam: {@code transitionWithComments}. Fourth arg is ad-hoc assignees. */
  runTransition?: (
    itemId: string,
    trigger: string,
    comment?: string,
    adhocAssignees?: readonly string[],
  ) => Promise<unknown>;
  /** Test seam: current ad-hoc assignees ({@code GET …/workflow/assignees/{id}}). */
  loadAssignees?: (itemId: string) => Promise<ItemAssignees>;
  /** Test seam: replace ad-hoc assignees ({@code POST …/workflow/assignees/{id}}). */
  delegateAssignees?: (
    itemId: string,
    assignees: readonly string[],
  ) => Promise<ItemAssignees>;
  /** Override for comment-required triggers (tests). Replaces the built-in base; the loaded server-driven list still extends it (#5828). */
  commentRequiredTriggers?: readonly string[];
  /** Test seam: sitemanage demand-publish ({@code publish/page|resource/{id}}). */
  publishItem?: (itemId: string, kind: EditorPublishKind) => Promise<boolean>;
  /** Test seam: {@code GET item/getitemdates/{id}}. */
  loadScheduleDates?: (itemId: string) => Promise<ItemScheduleDates>;
  /** Test seam: {@code POST item/setitemdates}. */
  saveScheduleDates?: (dates: ItemScheduleDates) => Promise<void>;
  /**
   * Test seam: Explorer incremental approve
   * ({@code POST …/incremental/explorer/{id}/approve}). False when the item
   * cannot be queued (no HTTP). HTTP errors throw and are not success.
   */
  approveIncremental?: (
    itemId: string,
    kind: EditorPublishKind,
  ) => Promise<boolean>;
  /**
   * Test seam: Explorer incremental unapprove
   * ({@code POST …/incremental/explorer/{id}/unapprove}). False when the item
   * cannot be unapproved (no HTTP). HTTP errors throw and are not success.
   */
  unapproveIncremental?: (
    itemId: string,
    kind: EditorPublishKind,
  ) => Promise<boolean>;
  /**
   * Test seam: Explorer incremental remove
   * ({@code POST …/incremental/explorer/{id}/remove}). False when the item
   * cannot be removed (no HTTP). HTTP errors throw and are not success.
   * This is not unapprove.
   */
  removeIncremental?: (
    itemId: string,
    kind: EditorPublishKind,
  ) => Promise<boolean>;
  /** Test seam: sitemanage stage ({@code publish/page|resource/staging/{id}}). */
  stageItem?: (itemId: string, kind: EditorPublishKind) => Promise<boolean>;
  /** Test seam: confirm before Stage (defaults to the in-app confirm dialog). */
  confirmStage?: (body: string) => boolean | Promise<boolean>;
  /** Test seam: sitemanage staging takedown ({@code takedown/page|resource/staging/{id}}). */
  removeFromStaging?: (itemId: string, kind: EditorPublishKind) => Promise<boolean>;
  /** Test seam: confirm before Remove from staging (defaults to the in-app confirm dialog). */
  confirmRemoveFromStaging?: (body: string) => boolean | Promise<boolean>;
  /** Test seam: sitemanage takedown ({@code takedown/page|resource/{id}}). */
  takedownItem?: (
    itemId: string,
    kind: EditorPublishKind,
    linked: LinkedPageForTakedown[],
  ) => Promise<boolean>;
  /** Test seam: linked pages listed on the takedown confirm. */
  loadTakedownLinked?: (itemId: string) => Promise<LinkedPageForTakedown[]>;
  /** Test seam: confirm before Take down (defaults to the in-app confirm dialog). */
  confirmTakedown?: (body: string) => boolean | Promise<boolean>;
  /** Test seam: Explorer {@code openPreviewItem} wrapper. */
  previewItem?: (itemId: string, kind: EditorPublishKind) => Promise<void>;
  /**
   * Test seam: {@code GET /assembly/preview-location} for a chosen template.
   * Does not change the saved page template.
   */
  loadPreviewLocation?: (
    contentId: number,
    templateId: number,
  ) => Promise<{ previewUrl: string }>;
  /** Test seam: confirm unsaved preview (defaults to the in-app confirm dialog). */
  confirmUnsavedPreview?: (body: string) => boolean | Promise<boolean>;
  /**
   * Test seam: confirm leaving with unsaved field edits. Without the seam
   * the unsaved-changes dialog decides (Save &amp; close / Discard /
   * Cancel, #7523); with the seam the legacy boolean confirm applies.
   * Cancel stays. Confirm does not save.
   */
  confirmLeaveUnsaved?: (body: string) => boolean;
  /** Test seam: itemmanagement {@code newCopy}. */
  copyItem?: (itemId: string) => Promise<ItemCopyResult>;
  /** Test seam: itemmanagement {@code promotableVersion}. */
  copyPromotable?: (itemId: string) => Promise<ItemCopyResult>;
  /** Test seam: confirm new copy / promotable (defaults to the in-app confirm dialog). */
  confirmCopy?: (body: string) => boolean | Promise<boolean>;
  /** Test seam: {@code POST /rest/folders/copy/item} into a chosen folder. */
  copyItemToFolder?: (itemPath: string, targetFolderPath: string) => Promise<void>;
  /** Test seam: folders {@code POST /folders/rename/item}. */
  renameItem?: (itemPath: string, newName: string) => Promise<void>;
  /** Test seam: pathmanagement item path for the open content id. */
  loadItemLocation?: (itemId: string) => Promise<{ path: string }>;
  /** Test seam: navigate to the React explorer route (defaults to the router). */
  openExplorer?: (href: string) => void;
  /** Test seam: {@code POST /rest/folders/move/item}. */
  moveItem?: (itemPath: string, targetFolderPath: string) => Promise<void>;
  /** Test seam: pathmanagement lookup of the open item. */
  resolveRecycleTarget?: (itemId: string) => Promise<EditorRecycleTarget>;
  /** Test seam: public REST item recycle ({@code DELETE /rest/folders/item}). */
  recycleItem?: (itemPath: string) => Promise<void>;
  /** Test seam: confirm recycle (defaults to the in-app confirm dialog). */
  confirmRecycle?: (body: string) => boolean | Promise<boolean>;
  /** Test seam: itemmanagement {@code revisions/{id}}. */
  loadRevisions?: (itemId: string) => Promise<ItemRevisionsSummary>;
  /** Test seam: itemmanagement {@code restoreRevision/{guid}}. */
  restoreRevision?: (itemId: string, revId: number) => Promise<void>;
  /** Test seam: itemmanagement {@code compare/{id}/{rev1}/{rev2}}. */
  compareRevisions?: (
    itemId: string,
    rev1: number,
    rev2: number,
  ) => Promise<ItemRevisionCompare>;
  /** Test seam: confirm restore (defaults to the in-app confirm dialog). */
  confirmRestore?: (body: string) => boolean | Promise<boolean>;
  /** Test seam: slot-relationships canvas for related content browse. */
  loadRelatedCanvas?: (ownerId: number) => Promise<SlotCanvas>;
  /** Test seam: local/inline related items. */
  loadRelatedLocal?: (itemId: string) => Promise<PSLocalDependencySummary>;
  /** Test seam: content-type catalog for New item. */
  loadContentTypes?: () => Promise<ContentTypeSummary[]>;
  /** Test seam: itemmanagement create. */
  createItem?: (req: ItemCreateRequest) => Promise<ItemCreateResult>;
  /** Test seam: GET translation variants for the open item. */
  loadTranslationVariants?: (itemId: string) => Promise<ItemTranslationVariants>;
  /** Test seam: locale catalog for create-variant targets. */
  loadTranslationLocales?: () => Promise<LocaleSummary[]>;
  /** Test seam: POST one or more locale copies. */
  createTranslationVariants?: (body: {
    itemIds: number[];
    locales?: string[];
  }) => Promise<CreateTranslationsResult>;
  /** Test seam: allowed page templates ({@code loadPageTemplates}). */
  loadTemplates?: (
    folderPath: string,
    contentType: string,
  ) => Promise<PageTemplateChoice[]>;
  /** Test seam: {@code PUT …/page/changeTemplate/{pageId}/{templateId}}. */
  changeTemplate?: (pageId: string, templateId: string) => Promise<void>;
}

function badgeKey(mode: EditorHostMode): string {
  if (mode === "view") {
    return EDITOR_MSG.BADGE_VIEW;
  }
  if (mode === "promote") {
    return EDITOR_MSG.BADGE_PROMOTE;
  }
  return EDITOR_MSG.BADGE_EDIT;
}

function EditorFieldControl({
  row,
  itemId,
  locked,
  invalid,
  describedById,
  forceAriaRequired,
  onChange,
  onFile,
  onClear,
  imageAltValue,
  onImageAlt,
  loadKeywords,
  onKeywordChoices,
  loadChoicesFor,
  onChoiceChoices,
  labelledById,
  loadCommunities,
  loadBinaryMeta,
  downloadBinary,
  loadCategoryTree,
  linkPreview,
  onBrowseLink,
  onBrowseLinkButtonRef,
  onResolveLink,
}: {
  row: EditorFieldRow;
  itemId: string;
  locked: boolean;
  invalid?: boolean;
  /**
   * DOM id of the row's inline error text (#6933). Defined only while the
   * row carries an error, so controls can point {@code aria-describedby} at
   * it without a dangling reference when the row is valid.
   */
  describedById?: string;
  /**
   * Page-metadata parity (#5739): force {@code aria-required} on filename /
   * link-text / browser-title without changing schema validation.
   */
  forceAriaRequired?: boolean;
  onChange: (name: string, value: string) => void;
  onFile: (name: string, file: File | null) => void;
  onClear: (name: string, hadStored: boolean) => void;
  /**
   * Alternative text for the image row (#6263). Resolved by the host from
   * the unsaved draft over the stored {@code <name>_alt} sibling value.
   */
  imageAltValue?: string;
  onImageAlt?: (name: string, value: string) => void;
  loadKeywords?: () => Promise<KeywordSummary[]>;
  onKeywordChoices?: (name: string, options: KeywordOption[]) => void;
  /**
   * Stable per-field choice-catalog loader (#8170). Bound once per row so
   * the widget effect never refetches on re-render (#7986 pattern).
   */
  loadChoicesFor?: (fieldName: string) => Promise<ChoiceOption[]>;
  onChoiceChoices?: (name: string, options: ChoiceOption[]) => void;
  /**
   * DOM id of the row's visible label text. Set for grouped (radio /
   * checkbox) choice rows so the group names itself with
   * {@code aria-labelledby} instead of nesting labels.
   */
  labelledById?: string;
  loadCommunities?: () => Promise<CommunitySummary[]>;
  loadBinaryMeta?: (itemId: string, field: string) => Promise<ItemEditorBinaryMeta>;
  /** Taxonomy tree loader for checkbox-tree rows (#8341). */
  loadCategoryTree?: () => Promise<CategoryNode[]>;
  /** Test seam: stored binary GET ({@code binary/{id}/{field}/content}). */
  downloadBinary?: (
    itemId: string,
    field: string,
    storedName: string,
  ) => Promise<{ filename: string; bytes: Uint8Array<ArrayBuffer> }>;
  /**
   * Managed-link resolved target text (#8204), shown under the input. Undefined
   * while blank or unresolved.
   */
  linkPreview?: string;
  /** Opens the Content Picker for a managed-link row (#8204). */
  onBrowseLink?: (name: string) => void;
  /**
   * Registers the managed-link Browse button (#8324) so the host can return
   * focus to it when the Content Picker closes.
   */
  onBrowseLinkButtonRef?: (button: HTMLButtonElement | null) => void;
  /** Resolves the preview text for the current manual link value (#8204). */
  onResolveLink?: (name: string, value: string) => void;
}): React.ReactElement {
  const ariaRequired = row.required || forceAriaRequired === true;
  /**
   * Stable per-row choice loader (#8170, #7986 pattern). Identity changes
   * only when the field or the host loader changes, so the choice widgets
   * fetch once per mount instead of on every host re-render.
   */
  const loadRowChoices = useCallback(
    () => loadChoicesFor?.(row.name) ?? Promise.resolve([]),
    [loadChoicesFor, row.name],
  );
  if (row.kind === "html") {
    const showClear = !locked && row.value.length > 0;
    return (
      <div className={styles.linkRow}>
        <HtmlFieldWidget
          name={row.name}
          value={row.value}
          readOnly={locked}
          invalid={invalid}
          describedById={describedById}
          onChange={(value) => onChange(row.name, value)}
        />
        {showClear ? (
          <button
            type="button"
            className={styles.button}
            data-testid={`editor-html-clear-${row.name}`}
            aria-label={message(EDITOR_MSG.HTML_CLEAR)}
            onClick={() => onChange(row.name, "")}
          >
            {message(EDITOR_MSG.HTML_CLEAR)}
          </button>
        ) : null}
      </div>
    );
  }
  if (row.kind === "file") {
    return (
      <FileFieldWidget
        itemId={itemId}
        name={row.name}
        readOnly={locked}
        invalid={invalid}
        describedById={describedById}
        loadMeta={loadBinaryMeta}
        downloadBinary={downloadBinary}
        showClear={row.showClearBinary !== false}
        onFile={(file) => onFile(row.name, file)}
        onClear={(hadStored) => onClear(row.name, hadStored)}
      />
    );
  }
  if (row.kind === "image") {
    return (
      <ImageFieldWidget
        itemId={itemId}
        name={row.name}
        readOnly={locked}
        invalid={invalid}
        describedById={describedById}
        showClear={row.showClearBinary !== false}
        altValue={imageAltValue ?? ""}
        onAlt={(value) => onImageAlt?.(row.name, value)}
        loadMeta={loadBinaryMeta}
        downloadBinary={downloadBinary}
        onFile={(file) => onFile(row.name, file)}
        onClear={(hadStored) => onClear(row.name, hadStored)}
      />
    );
  }
  if (row.kind === "keyword") {
    return (
      <KeywordFieldWidget
        name={row.name}
        value={fieldValueAsString(row.value)}
        readOnly={locked}
        invalid={invalid}
        describedById={describedById}
        required={row.required}
        loadKeywords={loadKeywords}
        onChoices={
          onKeywordChoices
            ? (options) => onKeywordChoices(row.name, options)
            : undefined
        }
        onChange={(value) => onChange(row.name, value)}
      />
    );
  }
  if (row.kind === "community") {
    return (
      <CommunityFieldWidget
        name={row.name}
        value={row.value}
        readOnly={locked}
        invalid={invalid}
        describedById={describedById}
        required={row.required}
        loadCommunities={loadCommunities}
        onChange={(value) => onChange(row.name, value)}
      />
    );
  }
  if (row.kind === "singlechoice") {
    return (
      <SingleChoiceFieldWidget
        name={row.name}
        value={fieldValueAsString(row.value)}
        readOnly={locked}
        invalid={invalid}
        describedById={describedById}
        required={row.required}
        variant={
          row.choiceVariant === "radio" || row.choiceVariant === "listbox"
            ? row.choiceVariant
            : "dropdown"
        }
        labelledById={labelledById}
        loadChoices={loadRowChoices}
        onChoices={
          onChoiceChoices
            ? (options) => onChoiceChoices(row.name, options)
            : undefined
        }
        onChange={(value) => onChange(row.name, value)}
      />
    );
  }
  if (row.kind === "multichoice") {
    return (
      <MultiChoiceFieldWidget
        name={row.name}
        value={fieldValueAsString(row.value)}
        readOnly={locked}
        invalid={invalid}
        describedById={describedById}
        required={row.required}
        variant={
          row.choiceVariant === "checkbox" || row.choiceVariant === "listbox"
            ? row.choiceVariant
            : "dropdown"
        }
        labelledById={labelledById}
        loadChoices={loadRowChoices}
        onChoices={
          onChoiceChoices
            ? (options) => onChoiceChoices(row.name, options)
            : undefined
        }
        onChange={(value) => onChange(row.name, value)}
      />
    );
  }
  if (row.kind === "checkboxtree") {
    return (
      <CheckboxTreeFieldWidget
        name={row.name}
        value={fieldValueAsString(row.value)}
        readOnly={locked}
        invalid={invalid}
        describedById={describedById}
        required={row.required}
        labelledById={labelledById}
        loadTree={loadCategoryTree ?? defaultLoadCategoryTree}
        onChange={(value) => onChange(row.name, value)}
      />
    );
  }
  if (row.kind === "date" || row.kind === "datetime") {
    return (
      <DateFieldWidget
        name={row.name}
        value={fieldValueAsString(row.value)}
        kind={row.kind}
        readOnly={locked}
        invalid={invalid}
        describedById={describedById}
        required={row.required}
        onChange={(value) => onChange(row.name, value)}
      />
    );
  }
  if (row.kind === "table") {
    return (
      <TableFieldWidget
        name={row.name}
        value={fieldValueAsString(row.value)}
        readOnly={locked}
        invalid={invalid}
        describedById={describedById}
        labelledById={editorFieldLabelId(row.name)}
        required={row.required}
        onChange={(value) => onChange(row.name, value)}
      />
    );
  }
  if (row.kind === "link") {
    const showClear = !locked && row.value.length > 0;
    const preview = linkPreview;
    return (
      <div className={styles.linkRow}>
        <input
          className={`${styles.input} ${locked ? styles.readonly : ""}`}
          data-testid={`editor-field-${row.name}`}
          data-editor-kind="link"
          name={row.name}
          value={row.value}
          readOnly={locked}
          aria-invalid={invalid ? true : undefined}
          aria-required={ariaRequired ? true : undefined}
          aria-describedby={describedById}
          onChange={(e) => onChange(row.name, e.target.value)}
          onBlur={() => onResolveLink?.(row.name, row.value)}
        />
        {!locked ? (
          <button
            type="button"
            className={styles.button}
            data-testid={`editor-link-browse-${row.name}`}
            aria-label={message(EDITOR_MSG.LINK_BROWSE)}
            ref={onBrowseLinkButtonRef}
            onClick={() => onBrowseLink?.(row.name)}
          >
            {message(EDITOR_MSG.LINK_BROWSE)}
          </button>
        ) : null}
        {showClear ? (
          <button
            type="button"
            className={styles.button}
            data-testid={`editor-link-clear-${row.name}`}
            aria-label={message(EDITOR_MSG.LINK_CLEAR)}
            onClick={() => {
              onChange(row.name, "");
              onResolveLink?.(row.name, "");
            }}
          >
            {message(EDITOR_MSG.LINK_CLEAR)}
          </button>
        ) : null}
        {preview ? (
          <span
            className={styles.linkPreview}
            data-testid={`editor-link-preview-${row.name}`}
          >
            {message(EDITOR_MSG.LINK_TARGET)}: {preview}
          </span>
        ) : null}
      </div>
    );
  }
  if (row.kind === "yesno") {
    const value = fieldValueAsString(row.value);
    const showClear = !locked && value.length > 0;
    const draft =
      value.length > 0 && value !== "yes" && value !== "no" ? value : null;
    return (
      <div className={styles.linkRow}>
        <select
          className={`${styles.input} ${locked ? styles.readonly : ""}`}
          data-testid={`editor-field-${row.name}`}
          data-editor-kind="yesno"
          data-editor-has-nul={yesNoContainsNul(value) ? "true" : undefined}
          name={row.name}
          value={value}
          disabled={locked}
          aria-invalid={invalid ? true : undefined}
          aria-required={ariaRequired ? true : undefined}
          aria-describedby={describedById}
          onChange={(e) => onChange(row.name, e.target.value)}
        >
          <option value="">{message(EDITOR_MSG.YESNO_EMPTY)}</option>
          <option value="yes">{message(EDITOR_MSG.YESNO_YES)}</option>
          <option value="no">{message(EDITOR_MSG.YESNO_NO)}</option>
          {draft != null ? <option value={draft}>{draft}</option> : null}
        </select>
        {showClear ? (
          <button
            type="button"
            className={styles.button}
            data-testid={`editor-yesno-clear-${row.name}`}
            aria-label={message(EDITOR_MSG.YESNO_CLEAR)}
            onClick={() => onChange(row.name, "")}
          >
            {message(EDITOR_MSG.YESNO_CLEAR)}
          </button>
        ) : null}
      </div>
    );
  }
  if (row.kind === "number") {
    const showClear = !locked && row.value.length > 0;
    return (
      <div className={styles.linkRow}>
        <input
          className={`${styles.input} ${locked ? styles.readonly : ""}`}
          data-testid={`editor-field-${row.name}`}
          data-editor-kind="number"
          data-editor-numeric={row.numericInteger === false ? "float" : "integer"}
          data-editor-has-nul={numberContainsNul(row.value) ? "true" : undefined}
          name={row.name}
          inputMode={row.numericInteger === false ? "decimal" : "numeric"}
          value={row.value}
          readOnly={locked}
          aria-invalid={invalid ? true : undefined}
          aria-required={ariaRequired ? true : undefined}
          aria-describedby={describedById}
          onChange={(e) => onChange(row.name, e.target.value)}
        />
        {showClear ? (
          <button
            type="button"
            className={styles.button}
            data-testid={`editor-number-clear-${row.name}`}
            data-editor-numeric={row.numericInteger === false ? "float" : "integer"}
            aria-label={message(EDITOR_MSG.NUMBER_CLEAR)}
            onClick={() => onChange(row.name, "")}
          >
            {message(EDITOR_MSG.NUMBER_CLEAR)}
          </button>
        ) : null}
      </div>
    );
  }
  if (row.kind === "longtext") {
    const showClear = !locked && row.value.length > 0;
    return (
      <div className={styles.linkRow}>
        <textarea
          className={`${styles.textarea} ${locked ? styles.readonly : ""}`}
          data-testid={`editor-field-${row.name}`}
          data-editor-kind="longtext"
          name={row.name}
          value={row.value}
          readOnly={locked}
          maxLength={row.maxLength}
          aria-invalid={invalid ? true : undefined}
          aria-required={ariaRequired ? true : undefined}
          aria-describedby={describedById}
          onChange={(e) => onChange(row.name, e.target.value)}
        />
        {row.maxLength !== undefined ? (
          <span
            className={styles.fieldCounter}
            data-testid={`editor-field-counter-${row.name}`}
            aria-label={message(EDITOR_MSG.FIELD_MAX_LENGTH, [row.maxLength])}
            data-over-limit={
              row.value.length > row.maxLength ? "true" : "false"
            }
          >
            {message(EDITOR_MSG.FIELD_LENGTH_COUNTER, [
              row.value.length,
              row.maxLength,
            ])}
          </span>
        ) : null}
        {showClear ? (
          <button
            type="button"
            className={styles.button}
            data-testid={`editor-longtext-clear-${row.name}`}
            aria-label={message(EDITOR_MSG.LONGTEXT_CLEAR)}
            onClick={() => onChange(row.name, "")}
          >
            {message(EDITOR_MSG.LONGTEXT_CLEAR)}
          </button>
        ) : null}
      </div>
    );
  }
  const showTextClear = !locked && row.value.length > 0;
  return (
    <div className={styles.linkRow}>
      <input
        className={`${styles.input} ${locked ? styles.readonly : ""}`}
        data-testid={`editor-field-${row.name}`}
        data-editor-kind="text"
        name={row.name}
        value={row.value}
        readOnly={locked}
        maxLength={row.maxLength}
        aria-invalid={invalid ? true : undefined}
        aria-required={ariaRequired ? true : undefined}
        aria-describedby={describedById}
        onChange={(e) => onChange(row.name, e.target.value)}
      />
      {row.maxLength !== undefined ? (
        <span
          className={styles.fieldCounter}
          data-testid={`editor-field-counter-${row.name}`}
          aria-label={message(EDITOR_MSG.FIELD_MAX_LENGTH, [row.maxLength])}
          data-over-limit={row.value.length > row.maxLength ? "true" : "false"}
        >
          {message(EDITOR_MSG.FIELD_LENGTH_COUNTER, [
            row.value.length,
            row.maxLength,
          ])}
        </span>
      ) : null}
      {showTextClear ? (
        <button
          type="button"
          className={styles.button}
          data-testid={`editor-text-clear-${row.name}`}
          aria-label={message(EDITOR_MSG.TEXT_CLEAR)}
          onClick={() => onChange(row.name, "")}
        >
          {message(EDITOR_MSG.TEXT_CLEAR)}
        </button>
      ) : null}
    </div>
  );
}

/**
 * Next managed-link preview map (#8204): drop the entry for an unresolved or
 * blank target, keep the same object when nothing changed, else set the text.
 * Extracted from the state updater to keep its cognitive complexity small.
 */
function withLinkPreview(
  prev: Record<string, string>,
  name: string,
  resolved: string | null,
): Record<string, string> {
  if (resolved == null) {
    if (!(name in prev)) {
      return prev;
    }
    const next = { ...prev };
    delete next[name];
    return next;
  }
  if (prev[name] === resolved) {
    return prev;
  }
  return { ...prev, [name]: resolved };
}

export function EditorHost({
  loadFields = fetchItemEditorFields,
  saveFields = saveItemEditorFields,
  validateField = defaultAsyncFieldValidate,
  checkout = checkoutEditorItem,
  checkin = checkinEditorItem,
  forceCheckin = forceCheckInItem,
  confirmForceCheckin,
  loadType = getContentTypeDetail,
  loadFieldRules = getContentTypeFieldRuleExpressions,
  loadCategoryTree = defaultLoadCategoryTree,
  uploadBinary = uploadItemEditorBinary,
  clearBinary = clearItemEditorBinary,
  loadKeywords = defaultLoadKeywords,
  loadChoiceCatalog = fetchFieldChoiceCatalog,
  loadCommunities,
  loadBinaryMeta,
  downloadBinary = downloadItemEditorBinary,
  loadTransitions = getItemWorkflowTransitions,
  loadWorkflowChoices = getItemWorkflowChoices,
  changeWorkflow = changeItemWorkflow,
  runTransition = transitionItem,
  loadAssignees = getItemAssignees,
  delegateAssignees = delegateItemAssignees,
  commentRequiredTriggers,
  publishItem = publishEditorItem,
  loadScheduleDates = loadEditorScheduleDates,
  saveScheduleDates = saveEditorScheduleDates,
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
  previewItem = previewEditorItem,
  loadPreviewLocation = fetchPreviewLocation,
  confirmUnsavedPreview,
  confirmLeaveUnsaved,
  copyItem = createNewCopy,
  copyPromotable = createPromotableVersion,
  confirmCopy,
  copyItemToFolder = copyEditorItemToFolder,
  renameItem = async (itemPath: string, newName: string) => {
    await renameFolderItem({ itemPath, newName });
  },
  openExplorer,
  loadItemLocation = async (itemId: string) => {
    const item = await findItemById(itemId);
    const path = editorItemPathFromLookup(item);
    if (!path) {
      const missing = { status: 404, statusText: "Not Found", body: {} };
      throw missing;
    }
    return { path };
  },
  moveItem = moveEditorItemToFolder,
  resolveRecycleTarget = findItemById,
  recycleItem = deleteFolderItem,
  confirmRecycle,
  loadRevisions = fetchItemRevisions,
  restoreRevision = restoreItemRevision,
  compareRevisions = fetchItemRevisionCompare,
  confirmRestore,
  loadRelatedCanvas,
  loadRelatedLocal,
  loadContentTypes = listContentTypes,
  createItem = createEditorItem,
  loadTranslationVariants = listItemTranslationVariants,
  // Translation targets only: system-only locales are excluded server-side;
  // TranslationsPanel additionally skips contentUsable === false rows (#6387).
  loadTranslationLocales = () => listLocales({ contentUsableOnly: true }),
  createTranslationVariants = createTranslations,
  loadTemplates = loadPageTemplates,
  changeTemplate = changePageTemplate,
}: EditorHostProps = {}): React.ReactElement {
  /**
   * In-app confirm for stage / unstage / takedown / preview / copy /
   * recycle / force-check-in / restore (#8769). Each handler's test seam
   * overrides this default; Cancel / Escape / unmount resolve false.
   */
  const editorConfirmDialogs = useExplorerConfirmDialog("editor-confirm");
  const navigate = useNavigate();
  const [params, setSearchParams] = useSearchParams();
  const routeContentId = parsePositiveInt(params.get("contentId"));
  // URL updates are deferred (router startTransition). Close the item in this
  // render so the recycled confirmation does not still show edit mode.
  const [recycledContentId, setRecycledContentId] = useState<number | null>(null);
  const closedAfterRecycle = editorClosedAfterRecycle(
    recycledContentId,
    routeContentId,
  );
  const contentId = closedAfterRecycle ? null : routeContentId;
  const mode: EditorHostMode = closedAfterRecycle
    ? "view"
    : normalizeEditorMode(params.get("mode"));
  const linkbackWarning = (params.get("warningMessage") ?? "").trim();
  const readOnly = mode === "view";
  const promote = mode === "promote";

  const [payload, setPayload] = useState<ItemEditorFields | null>(null);
  const [schema, setSchema] = useState<ContentTypeFieldSummary[]>([]);
  /**
   * Content type the loaded {@code schema} belongs to (#8341). Rules are
   * fetched for a (type, field) pair, so keying the fetch on this instead of
   * the just-opened payload avoids a transient fan-out of the previous
   * type's field names against the new type while the detail GET is in
   * flight.
   */
  const [schemaContentType, setSchemaContentType] = useState("");
  const schemaReadOnlyNames = useMemo(
    () => schemaReadOnlyFieldNames(schema),
    [schema],
  );
  /**
   * Complex-child sets for the loaded content type (#8202). The detail GET
   * names them on {@code childFieldSets}; columns come from schema fields
   * scoped to each set.
   */
  const [childFieldSets, setChildFieldSets] = useState<string[]>([]);
  /**
   * Editable child-table rows, initialized from the fields payload and
   * re-synced on every full payload replace (load, save, revert, restore).
   * Row order on screen is the order the server persists for sequenced
   * child sets.
   */
  const [childTables, setChildTables] = useState<ChildTableDraft[]>([]);
  const childTableKeyCounter = useRef(0);
  const [allowedTemplateCount, setAllowedTemplateCount] = useState(0);
  const [loadedAllowedTemplates, setLoadedAllowedTemplates] = useState<
    NamedObjectRef[] | null
  >(null);
  const [pageTemplateChoices, setPageTemplateChoices] = useState<PageTemplateChoice[]>(
    [],
  );
  const [pageTemplateId, setPageTemplateId] = useState("");
  const [pageTemplateBaseline, setPageTemplateBaseline] = useState("");
  /** True while the async fallback template lookup is pending; Content saves wait for it (#9212). */
  const [pageTemplateLookupBusy, setPageTemplateLookupBusy] = useState(false);
  /**
   * One-shot preserve flag for the template-selection effect (#9212 Codex
   * P2): the post-schedule refresh replaces {@code payload}, which would
   * make that effect reset an unsaved page-template choice back to the
   * server selection. The refresh sets this flag when the selection is
   * locally dirty; the effect then rebases only the baseline onto the
   * refreshed server selection and keeps the author's choice. Cleared on
   * item change in the load effect below.
   */
  const pageTemplatePreserveRef = useRef(false);
  /**
   * Item the author's latest template selection was made for (#9212 Codex
   * P2 round 6): the template effect also preserves a selection that only
   * became dirty while its async fallback lookup was pending, but never
   * across an item switch (the ref still names the previous item then).
   */
  const pageTemplateChoiceItemRef = useRef<string | null>(null);
  /**
   * Schedule-refresh template window (#9212 Codex P2 round 7): opened by
   * the post-schedule refresh when it swaps the payload, closed by the
   * template effect when that swap's lookup settles (and by revision
   * restore, which discards draft edits by design). Settle-time dirty
   * preservation applies only inside this window, never to restore/save
   * payload swaps.
   */
  const pageTemplateRefreshWindowRef = useRef(false);
  const loadTemplatesRef = useRef(loadTemplates);
  loadTemplatesRef.current = loadTemplates;
  const loadItemLocationRef = useRef(loadItemLocation);
  loadItemLocationRef.current = loadItemLocation;
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [pendingFiles, setPendingFiles] = useState<Record<string, File>>({});
  const [pendingClears, setPendingClears] = useState<Record<string, boolean>>(
    {},
  );
  const [discardEpoch, setDiscardEpoch] = useState(0);
  /**
   * Managed-link browse/preview state (#8204): the row whose Content Picker is
   * open, and the resolved target text per field. A per-field request counter
   * drops out-of-order resolves so a stale answer never overwrites a newer one.
   */
  const [linkPickerField, setLinkPickerField] = useState<string | null>(null);
  const [linkPreviews, setLinkPreviews] = useState<Record<string, string>>({});
  const linkPreviewSeq = useRef<Record<string, number>>({});
  /**
   * Browse buttons of the managed-link rows, keyed by field name (#8324): the
   * Content Picker is opened from one of them, so closing or picking returns
   * focus there instead of dropping it on the document body.
   */
  const linkBrowseButtons = useRef(new Map<string, HTMLButtonElement>());
  /**
   * Generation of the current item/draft. Bumped on item switch and discard so
   * an in-flight resolve started before the change can never write its preview
   * onto the next item, even when no newer resolve for that field has started.
   */
  const linkPreviewEpoch = useRef(0);
  /** Item id just created from the editor; defaults seed its first load only. */
  const createdItemIdRef = useRef<string | null>(null);
  /** Remounts file/image widgets after a saved replace so meta reload shows the new name. */
  const [binaryEpoch, setBinaryEpoch] = useState(0);
  /**
   * Per-field binary remounts for review-drawer reverts (#7524). Bumping the
   * shared {@code discardEpoch} here would remount every file/image widget:
   * siblings with staged picks would lose their picked filename and preview
   * (that state lives in the widget, not in props) while the host still
   * holds the staged file, so the form would lie about what Save uploads.
   * Only the reverted field remounts; bulk revert still uses the shared
   * epoch since it drops all pending state at once.
   */
  const [binaryRemountEpoch, setBinaryRemountEpoch] = useState<
    Record<string, number>
  >({});
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string>(
    contentId == null ? linkbackWarning : "",
  );
  /**
   * Bumped by the load-failure Retry button so the item-load effect below
   * re-runs for the same contentId. A failed retry keeps the alert; it
   * never claims success and never touches checkout/save state.
   */
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loading, setLoading] = useState(contentId != null && !promote);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveErrorKey, setSaveErrorKey] = useState<string | null>(null);
  const [saveErrorDetail, setSaveErrorDetail] = useState("");
  /**
   * Post-save reload notice (#5768). The fields PUT already succeeded when
   * this is set, so the saved indicator stays truthful while the save
   * status region reports the stale refresh with Retry semantics.
   */
  const [saveReloadErrorKey, setSaveReloadErrorKey] = useState<string | null>(null);
  const [saveReloadErrorDetail, setSaveReloadErrorDetail] = useState("");
  /**
   * Stale autosave draft offered after a reload (#6076). Restoring only
   * fills the local draft — it never PUTs — so a newer server save is
   * never clobbered; only an explicit Save writes.
   */
  const [autosaveNotice, setAutosaveNotice] =
    useState<AutosavedEditorDraft | null>(null);
  /**
   * Discard confirm step (#6416). The first Discard click only arms this
   * flag — storage is untouched until the confirm button fires, so a
   * mis-click (or Cancel) keeps the stored draft and the notice.
   */
  const [autosaveDiscardConfirm, setAutosaveDiscardConfirm] = useState(false);
  /**
   * Post-discard dismissed state (#6416). The stored draft is gone, so the
   * recovery notice cannot return; this banner confirms the discard until
   * the operator dismisses it or the item reloads.
   */
  const [autosaveDiscarded, setAutosaveDiscarded] = useState(false);
  /**
   * Post-notice fresh field errors (#7878, parent #4532). The item-load
   * effect restores persisted anchors (pre-reload draft errors) alongside
   * the recovery notice; any persistFieldErrorAnchors write while the
   * notice is open records errors for the CURRENT draft (post-notice edits
   * plus save validation). Confirmed discard clears only the discarded
   * draft's errors and preserves these.
   */
  const autosaveFreshErrorsRef = useRef(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const keywordChoicesRef = useRef<Record<string, KeywordOption[]>>({});
  const reportKeywordChoices = (name: string, options: KeywordOption[]): void => {
    keywordChoicesRef.current[name] = options;
  };
  /**
   * Choice catalogs by field (#8170), mirroring the keyword pattern. Only
   * fields whose catalog loaded with options publish; catalog-less fields
   * (free-text/textarea fallback) never trip the outside-catalog gate.
   */
  const choiceChoicesRef = useRef<Record<string, ChoiceOption[]>>({});
  const reportChoiceChoices = (name: string, options: ChoiceOption[]): void => {
    choiceChoicesRef.current[name] = options;
  };
  /**
   * Stable per-field choice loader. The content type is read from the
   * loaded payload so the callback identity survives draft edits and the
   * choice widgets never refetch on re-render (#7986 pattern).
   */
  const choiceContentType = payload?.contentType ?? "";
  const loadChoicesFor = useCallback(
    (fieldName: string): Promise<ChoiceOption[]> =>
      loadChoiceCatalog(choiceContentType, fieldName),
    [choiceContentType, loadChoiceCatalog],
  );
  /**
   * Drop published choice catalogs when the open item's type changes: a new
   * type brings new catalogs, and widgets for removed fields never publish
   * again to overwrite the stale entries.
   */
  useEffect(() => {
    choiceChoicesRef.current = {};
  }, [choiceContentType]);
  /**
   * Field-level visibility / read-only rules by field (#8341, parent #4530).
   * Fetched once per content type + field and cached across items; a failed
   * fetch leaves that field's rules unknown (visible, editable).
   */
  const ruleContentType = schemaContentType;
  const [fieldRules, setFieldRules] = useState<
    Record<string, ContentTypeFieldRuleExpressions>
  >({});
  const fieldRulesCacheRef = useRef<
    Record<string, ContentTypeFieldRuleExpressions>
  >({});
  useEffect(() => {
    // Reset before fetching: an item switch between content types must not
    // keep the previous type's rules active on same-named fields while the
    // new requests settle.
    setFieldRules({});
    if (ruleContentType === "") {
      return;
    }
    let cancelled = false;
    const names = schema
      .map((field) => (field.name ?? "").trim())
      .filter((name) => name !== "");
    void Promise.allSettled(
      names.map(async (fieldName) => {
        const cacheKey = `${ruleContentType}\u0000${fieldName}`;
        const cached = fieldRulesCacheRef.current[cacheKey];
        if (cached) {
          return [fieldName, cached] as const;
        }
        const rules = await loadFieldRules(ruleContentType, fieldName);
        fieldRulesCacheRef.current[cacheKey] = rules;
        return [fieldName, rules] as const;
      }),
    ).then((results) => {
      if (cancelled) {
        return;
      }
      const next: Record<string, ContentTypeFieldRuleExpressions> = {};
      for (const result of results) {
        if (result.status === "fulfilled") {
          next[result.value[0]] = result.value[1];
        }
      }
      setFieldRules(next);
    });
    return () => {
      cancelled = true;
    };
  }, [ruleContentType, schema, loadFieldRules]);
  const focusInvalidRef = useRef<Record<string, string> | null>(null);
  /**
   * Async per-field server validation state (#7960, parent #4532). The
   * tracker guards out-of-order responses per field; the timers map holds
   * one pending debounce per edited field. Both reset when the item
   * changes, on save commit, and on unmount.
   */
  const asyncValidationTrackerRef = useRef(createAsyncValidationTracker());
  const asyncValidationTimersRef = useRef<
    Record<string, ReturnType<typeof setTimeout>>
  >({});
  /** Latest draft mirror so a debounced check drops when the value moved on. */
  const draftRef = useRef(draft);
  draftRef.current = draft;
  /** Latest child-table draft mirror for debounced async cell checks (#8300). */
  const childTablesRef = useRef(childTables);
  childTablesRef.current = childTables;
  /** Latest check mirror so a pending timer never calls a stale seam. */
  const validateFieldRef = useRef(validateField);
  validateFieldRef.current = validateField;
  const [workflowTriggers, setWorkflowTriggers] = useState<string[]>([]);
  const [workflowState, setWorkflowState] = useState<string>("");
  const [workflowComment, setWorkflowComment] = useState("");
  /**
   * Server-driven comment-required triggers from the loaded
   * `getTransitions` DTO (#5828). `null` while never loaded or after a load
   * failure; a loaded list extends the built-in reject-style list like the
   * classic surface.
   */
  const [serverCommentRequiredTriggers, setServerCommentRequiredTriggers] =
    useState<string[] | null>(null);
  const [assigneeRequiredTriggers, setAssigneeRequiredTriggers] = useState<string[]>(
    [],
  );
  const [workflowAssignees, setWorkflowAssignees] = useState<string[]>([]);
  const [workflowAssigneeDraft, setWorkflowAssigneeDraft] = useState("");
  const [workflowAssigneeDialog, setWorkflowAssigneeDialog] = useState<string | null>(
    null,
  );
  /**
   * Deferred focus target after the assignee dialog closes (#6632). The
   * panel stays disabled while the modal is open, so focus moves in an
   * effect after the close re-enables it: the comment box when the pending
   * trigger is comment-gated with a blank/NUL comment, else the trigger
   * button that opened the dialog.
   */
  const [assigneeCancelFocus, setAssigneeCancelFocus] = useState<
    { kind: "comment" } | { kind: "trigger"; trigger: string } | null
  >(null);
  const [workflowErrorKey, setWorkflowErrorKey] = useState<string | null>(null);
  const [workflowErrorDetail, setWorkflowErrorDetail] = useState("");
  /**
   * Panel-level workflow-list load failure (#5769). Either `loadTransitions`
   * or `loadWorkflowChoices` throwing surfaces this notice with retry
   * instead of a silent empty trigger list.
   */
  const [workflowLoadErrorKey, setWorkflowLoadErrorKey] = useState<string | null>(
    null,
  );
  const [workflowLoadErrorDetail, setWorkflowLoadErrorDetail] = useState("");
  const [workflowBusy, setWorkflowBusy] = useState(false);
  const [workflowDone, setWorkflowDone] = useState(false);
  /**
   * Deferred focus onto the announced transition result (#7134). Set when
   * a user-initiated run completes; consumed by the effect below after
   * the result renders (and, on the assignee-dialog path, after the
   * dialog closes so its opener-restore layout effect cannot overwrite
   * the move).
   */
  const [workflowDoneFocusPending, setWorkflowDoneFocusPending] = useState(false);
  /**
   * Assignees the last successful transition delegated to (#5890). Set only
   * after the transition call succeeds; cleared when a new run starts so a
   * later 400/403/409 never shows a stale delegation notice.
   */
  const [workflowDelegatedTo, setWorkflowDelegatedTo] = useState<string[]>([]);
  const [workflowChoices, setWorkflowChoices] = useState<
    { id: string; name: string }[]
  >([]);
  const [currentWorkflowId, setCurrentWorkflowId] = useState("");
  const [selectedWorkflowId, setSelectedWorkflowId] = useState("");
  const [workflowChanged, setWorkflowChanged] = useState(false);
  /**
   * Delegation (assignee change, #7811). `delegationCurrent` is the last
   * server-loaded list; `delegationDraft` is the editable copy. Save posts
   * the draft and reloads, so the notice names persisted names, never the
   * draft. Cancel restores the draft from the loaded list without a request.
   */
  const [delegationCurrent, setDelegationCurrent] = useState<string[]>([]);
  const [delegationDraft, setDelegationDraft] = useState<string[]>([]);
  const [delegationInput, setDelegationInput] = useState("");
  const [delegationBusy, setDelegationBusy] = useState(false);
  const [delegationSaved, setDelegationSaved] = useState(false);
  const [delegationErrorKey, setDelegationErrorKey] = useState<string | null>(
    null,
  );
  const [delegationErrorDetail, setDelegationErrorDetail] = useState("");
  /**
   * Delegation-list load failure (#7811). Either the toggle-open load or the
   * post-save reload throwing surfaces this notice with retry instead of a
   * silent "nobody assigned" row.
   */
  const [delegationLoadFailed, setDelegationLoadFailed] = useState(false);
  /**
   * True while the delegation list is loading (#7811). Editing and saving
   * stay disabled until the persisted list has loaded so a slow GET cannot
   * clobber a staged draft or send a save against the initial empty list.
   */
  const [delegationLoading, setDelegationLoading] = useState(false);
  /**
   * Item the delegation state belongs to (#7811). Loads and saves capture
   * the item they were issued for; a completion for a previous item is
   * discarded so a pending request cannot contaminate the newly opened item
   * after navigation.
   */
  const delegationItemRef = useRef<string | null>(null);
  /**
   * Delegation request generation (#7811). Every load bumps it; a completion
   * whose generation is stale is discarded. Together with the item guard
   * above this keeps a late response from clearing another request's loading
   * flag or overwriting its names.
   */
  const delegationGenRef = useRef(0);
  /**
   * Reset delegation whenever a different item opens (#7811). The host does
   * not remount across items (translation open changes contentId in place),
   * so without this an open panel would keep showing the previous item's
   * names — and a staged draft saved afterwards would target the new item.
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
  /**
   * Header delegation toggle (#7811, mirrors the workflow-history toggle).
   * The section loads only when opened, so edit-mode editor loads never
   * request assignees until the author asks for them.
   */
  const [delegationOpen, setDelegationOpen] = useState(false);
  const [publishBusy, setPublishBusy] = useState(false);
  const [publishDone, setPublishDone] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishServerError, setPublishServerError] = useState<string | null>(
    null,
  );
  /**
   * Publish now opener for focus return (#6932). The confirm dialog
   * unmounts on close, so the shared escape hook cannot restore focus —
   * the close paths below return focus here explicitly.
   */
  const publishButtonRef = useRef<HTMLButtonElement | null>(null);

  function focusPublishButton(): void {
    const el = publishButtonRef.current;
    if (el && typeof el.focus === "function" && document.contains(el)) {
      el.focus();
    }
  }

  // Return focus to Publish now after the confirm closes (#6932). The
  // confirm unmounts on close while its button is still disabled, so focus
  // must wait for the commit that re-enables the button.
  const prevPublishOpenRef = useRef(false);
  useEffect(() => {
    if (prevPublishOpenRef.current && !publishOpen) {
      focusPublishButton();
    }
    prevPublishOpenRef.current = publishOpen;
  }, [publishOpen]);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleBusy, setScheduleBusy] = useState(false);
  const [scheduleSaving, setScheduleSaving] = useState(false);
  const [scheduleDone, setScheduleDone] = useState(false);
  const [scheduleCurrent, setScheduleCurrent] = useState<ItemScheduleDates | null>(
    null,
  );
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
   * Post-schedule state refresh (#9212, parent #4530): {@code setitemdates}
   * auto-approves schedulable items, which can check the item in and advance
   * its workflow state and tip revision
   * ({@code PSItemService.setItemDates -> performApproveTransition}). True
   * while that refresh is in flight; Content saves stay blocked until it
   * settles so a stale revision token cannot be submitted.
   */
  const [postScheduleRefreshBusy, setPostScheduleRefreshBusy] = useState(false);
  /** Post-schedule refresh failure; offers a draft-preserving retry (#9212). */
  const [scheduleRefreshError, setScheduleRefreshError] = useState<string | null>(
    null,
  );
  /**
   * Active item id mirror for async schedule continuations (#9212): a
   * response that lands after navigating to another item is dropped so it
   * cannot reopen A's schedule dialog (or refresh B with A's state) over B.
   * Mirrors the AssemblyHost guard from #9196.
   */
  const activeContentIdRef = useRef<string | null>(null);
  activeContentIdRef.current = contentId != null ? String(contentId) : null;
  /**
   * Mode/epoch mirrors for schedule continuations (#9212 Codex P2 round 2):
   * switching Edit -> View (same contentId) must also invalidate an
   * in-flight schedule refresh, or its late check-in response would call
   * {@code checkout()} over the View host and move the item into Quick
   * Edit. The epoch bumps on every mode change so even Edit -> View -> Edit
   * cannot resurrect a stale continuation. Captured guards compare all
   * three (item, mode, epoch).
   */
  const activeModeRef = useRef(mode);
  const scheduleEpochRef = useRef(0);
  const prevScheduleModeRef = useRef(mode);
  if (prevScheduleModeRef.current !== mode) {
    prevScheduleModeRef.current = mode;
    scheduleEpochRef.current += 1;
  }
  activeModeRef.current = mode;
  /**
   * Refresh generation (#9212 Codex P2 round 2): overlapping refreshes (a
   * retry racing a later schedule write) must not let the older result
   * overwrite the newer payload/revision when it resolves last. Each
   * refresh run takes the next generation; superseded runs stop after
   * their current await and never clear the shared busy flag.
   */
  const scheduleRefreshGenRef = useRef(0);
  type ScheduleContinuationGuard = {
    itemId: string;
    mode: EditorHostMode;
    epoch: number;
  };
  const captureScheduleGuard = (
    itemId: string,
  ): ScheduleContinuationGuard => ({
    itemId,
    mode,
    epoch: scheduleEpochRef.current,
  });
  const isScheduleGuardCurrent = (
    guard: ScheduleContinuationGuard,
  ): boolean =>
    activeContentIdRef.current === guard.itemId &&
    activeModeRef.current === guard.mode &&
    scheduleEpochRef.current === guard.epoch;
  // Unmount invalidation (#9212 Codex P2 round 3): the refs above keep their
  // last values after the host leaves the route, so without this a pending
  // refresh could still pass its guard after unmount and call checkout()
  // on a closed editor (locking the item / moving it to Quick Edit). Bump
  // the epoch + generation so every outstanding continuation goes stale.
  useEffect(() => {
    return () => {
      scheduleEpochRef.current += 1;
      scheduleRefreshGenRef.current += 1;
    };
  }, []);
  /**
   * Per-create schedule guards for translation creates (#9502, peer of the
   * #9471 AssemblyHost fix): each guard is captured BEFORE its own create
   * POST starts and stored keyed by that create's resolved result object.
   * TranslationsPanel awaits the create seam and only then fires onCreated
   * with the same result object, so onCreated consumes exactly its own
   * create's capture — overlapping creates (a create on item A still in
   * flight while the author switches to B) can never validate against
   * each other's guard (#9503 pattern). The guard reuses the schedule
   * epoch above, which bumps on mode change and on unmount, plus the live
   * item/mode mirrors, so a create that completes after unmount or after
   * an item/mode switch is stale here. Entries are consumed on use (a
   * per-result queue tolerates a seam resolving overlapping creates with
   * the same result object), and a missing entry drops the landing.
   */
  const translationCreateGuardsRef = useRef<
    Map<CreateTranslationsResult, Array<ScheduleContinuationGuard>>
  >(new Map());
  const [incrementalApproveOpen, setIncrementalApproveOpen] = useState(false);
  const [incrementalApproveBusy, setIncrementalApproveBusy] = useState(false);
  const [incrementalApproved, setIncrementalApproved] = useState(false);
  const [incrementalApproveError, setIncrementalApproveError] = useState<
    string | null
  >(null);
  const [incrementalUnapproveOpen, setIncrementalUnapproveOpen] = useState(false);
  const [incrementalUnapproveBusy, setIncrementalUnapproveBusy] = useState(false);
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
  const [stageBusy, setStageBusy] = useState(false);
  const [stageDone, setStageDone] = useState(false);
  const [stageErrorKey, setStageErrorKey] = useState<string | null>(null);
  const [stageErrorDetail, setStageErrorDetail] = useState("");
  const [unstageBusy, setUnstageBusy] = useState(false);
  const [unstageDone, setUnstageDone] = useState(false);
  const [unstageErrorKey, setUnstageErrorKey] = useState<string | null>(null);
  const [unstageErrorDetail, setUnstageErrorDetail] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [takedownBusy, setTakedownBusy] = useState(false);
  const [takedownDone, setTakedownDone] = useState(false);
  const [takedownErrorKey, setTakedownErrorKey] = useState<string | null>(null);
  const [takedownErrorDetail, setTakedownErrorDetail] = useState("");
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewDone, setPreviewDone] = useState(false);
  const [previewErrorKey, setPreviewErrorKey] = useState<string | null>(null);
  const [previewErrorDetail, setPreviewErrorDetail] = useState("");
  const [previewTemplateId, setPreviewTemplateId] = useState(
    PREVIEW_TEMPLATE_CURRENT,
  );
  const [previewFrameUrl, setPreviewFrameUrl] = useState("");
  const [previewFrameError, setPreviewFrameError] = useState(false);
  const [folderBusy, setFolderBusy] = useState(false);
  const [folderErrorKey, setFolderErrorKey] = useState<string | null>(null);
  const [folderErrorDetail, setFolderErrorDetail] = useState("");
  /**
   * Unsaved-changes leave dialog (#7523, parent #4532). Open when a
   * closing/navigating action meets a dirty draft and no
   * {@code confirmLeaveUnsaved} test seam is provided; the seam keeps the
   * legacy boolean confirm so existing Vitest flows are unaffected.
   */
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const pendingLeaveRef = useRef<(() => void) | null>(null);
  const leaveDialogRef = useRef<HTMLDivElement>(null);
  const leaveCancelRef = useRef<HTMLButtonElement>(null);
  /**
   * Render-scope snapshot of the dirty inputs (#7523). Async continuations
   * (route lookup after a save) must read this instead of their stale
   * closure draft, or a just-saved form looks dirty and a concurrently
   * dirtied form looks clean. Assigned during render like the
   * {@code loadTemplatesRef} mirror below.
   */
  const guardStateRef = useRef({
    draft,
    payloadFields: payload?.fields,
    payloadChildTables: payload?.childTables,
    childTables,
    pendingFiles,
    pendingClears,
    schemaReadOnlyNames,
    pageTemplateId,
    pageTemplateBaseline,
  });
  guardStateRef.current = {
    draft,
    payloadFields: payload?.fields,
    payloadChildTables: payload?.childTables,
    childTables,
    pendingFiles,
    pendingClears,
    schemaReadOnlyNames,
    pageTemplateId,
    pageTemplateBaseline,
  };
  /** Escape on the unsaved-changes dialog is Cancel: nothing is called. */
  useDialogEscape(leaveConfirmOpen, saving, () => {
    pendingLeaveRef.current = null;
    setLeaveConfirmOpen(false);
  });  /**
   * Keep keyboard focus inside the unsaved-changes dialog while it is
   * open (#7523): Tab cycles the three decision buttons and focus starts
   * on Cancel, so screen readers announce the choice.
   */
  useDialogFocusTrap(leaveConfirmOpen, leaveDialogRef, leaveCancelRef);
  /**
   * Unsaved-changes review drawer (#7524, parent #4532). Lists per-field
   * old→new diffs for the dirty draft; Escape closes without touching the
   * draft, and focus returns to the invoking control via the shared hook.
   */
  const [reviewOpen, setReviewOpen] = useState(false);
  const reviewDialogRef = useRef<HTMLDivElement>(null);
  const reviewCloseRef = useRef<HTMLButtonElement>(null);
  /**
   * Screen-reader announcements for the review drawer (#7524): the status
   * region below stays mounted and only its text changes, so open, revert,
   * and revert-all are announced (same pattern as the transition result
   * region, #7134).
   */
  const [reviewNotice, setReviewNotice] = useState("");
  /**
   * Deferred focus after a per-field review revert (#7524). Reverting
   * removes the row (and its focused button) from the drawer, which would
   * drop focus to the document body; the effect below moves it to the next
   * remaining revert button, or Close review when none remains.
   */
  const [reviewFocusTarget, setReviewFocusTarget] = useState<
    { name: string } | { close: true } | null
  >(null);
  /** Revert buttons by entry name for the post-revert focus move. */
  const reviewRevertRefs = useRef<Record<string, HTMLButtonElement | null>>(
    {},
  );
  /** Escape on the review drawer is Close: the draft is unchanged. */
  useDialogEscape(reviewOpen, false, () => {
    setReviewOpen(false);
  });
  /** Keep keyboard focus inside the review drawer while it is open. */
  useDialogFocusTrap(reviewOpen, reviewDialogRef, reviewCloseRef);
  /**
   * Stable focus fallback for the review drawer close (#7550). A full
   * revert unmounts the Review-changes opener while the drawer is still
   * open, so the shared escape hook has nothing attached to restore —
   * the close effect below moves focus here instead of the body. The
   * Save control is always rendered while the drawer can be open (the
   * drawer requires {@code canEdit}), so it outlives the opener.
   */
  const saveButtonRef = useRef<HTMLButtonElement | null>(null);
  const [copyBusy, setCopyBusy] = useState(false);
  const [copyErrorKey, setCopyErrorKey] = useState<string | null>(null);
  const [copyErrorDetail, setCopyErrorDetail] = useState("");
  const [copyFolderOpen, setCopyFolderOpen] = useState(false);
  const [copyFolderDefault, setCopyFolderDefault] = useState("");
  const [copyFolderDone, setCopyFolderDone] = useState("");
  /** HTTP 403/409 from a copy-to-folder pick. The picker stays open (#6772). */
  const [copyFolderServerError, setCopyFolderServerError] = useState<string | null>(null);
  const copyToFolderButtonRef = useRef<HTMLButtonElement>(null);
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
  const [recycleBusy, setRecycleBusy] = useState(false);
  const [recycleErrorKey, setRecycleErrorKey] = useState<string | null>(null);
  const [recycleErrorDetail, setRecycleErrorDetail] = useState("");
  const recycleErrorRef = useRef<HTMLDivElement>(null);
  const [sessionUser, setSessionUser] = useState("");
  const [lockUser, setLockUser] = useState("");
  /** User-info checkOutUser from the last checkout response (empty if omitted). */
  const [restLockUser, setRestLockUser] = useState("");
  const [lockBusy, setLockBusy] = useState(false);
  const [lockErrorKey, setLockErrorKey] = useState<string | null>(null);
  const [lockErrorDetail, setLockErrorDetail] = useState("");
  const [checkoutOk, setCheckoutOk] = useState(false);
  const [checkinPrompt, setCheckinPrompt] = useState(false);
  const [checkinComment, setCheckinComment] = useState("");
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [restoreRevisions, setRestoreRevisions] = useState<ItemRevision[]>([]);
  const [restoreSelected, setRestoreSelected] = useState<number | "">("");
  const [restoreRestorable, setRestoreRestorable] = useState(false);
  const [restoreErrorKey, setRestoreErrorKey] = useState<string | null>(null);
  const [restoreErrorDetail, setRestoreErrorDetail] = useState("");
  const [restoreLoadErrorKey, setRestoreLoadErrorKey] = useState<string | null>(
    null,
  );
  const [restoreDone, setRestoreDone] = useState(false);
  const [compareLeft, setCompareLeft] = useState<number | "">("");
  const [compareRight, setCompareRight] = useState<number | "">("");
  const [compareBusy, setCompareBusy] = useState(false);
  const [compareResult, setCompareResult] = useState<ItemRevisionCompare | null>(
    null,
  );
  const [compareErrorKey, setCompareErrorKey] = useState<string | null>(null);
  const [compareErrorDetail, setCompareErrorDetail] = useState("");
  const [compareFieldRestored, setCompareFieldRestored] =
    useState<RestoredCompareField | null>(null);
  const [compareFieldUnavailable, setCompareFieldUnavailable] = useState(false);
  /** Diff legibility (#6475): hide unchanged rows so authors scan only edits. */
  const [compareChangedOnly, setCompareChangedOnly] = useState(false);
  /** Word-level inline diff within changed cells (#6533), on by default. */
  const [compareWordDiff, setCompareWordDiff] = useState(true);
  /** Diff navigation position over the changed compare rows (#6597). */
  const [compareNavIndex, setCompareNavIndex] = useState(0);
  const compareRowRefs = useRef(new Map<string, HTMLTableRowElement>());
  const compareResultsRef = useRef<HTMLDivElement | null>(null);
  const compareRestoredRef = useRef<HTMLDivElement | null>(null);
  /**
   * Pending diff-navigation focus target (#7711). handleCompareNav records
   * the row name here and the post-commit effect below moves focus, so the
   * focus lands on the committed row node even when the setCompareNavIndex
   * re-render reconciles rows. A synchronous .focus() before the commit can
   * be lost when the commit replaces the node, which surfaced as a
   * full-suite-only flake (status correct, activeElement wrong).
   */
  const compareNavFocusPending = useRef<string | null>(null);
  const [workflowHistoryOpen, setWorkflowHistoryOpen] = useState(false);
  const [workflowHistoryBusy, setWorkflowHistoryBusy] = useState(false);
  const [workflowHistoryComments, setWorkflowHistoryComments] = useState<
    ItemAuditComment[]
  >([]);
  const [workflowHistoryLoadErrorKey, setWorkflowHistoryLoadErrorKey] =
    useState<string | null>(null);
  const [workflowHistoryLoadErrorDetail, setWorkflowHistoryLoadErrorDetail] =
    useState("");
  const [scheduledTransitionsOpen, setScheduledTransitionsOpen] =
    useState(false);
  const [scheduledTransitionsBusy, setScheduledTransitionsBusy] =
    useState(false);
  const [scheduledTransitionsDates, setScheduledTransitionsDates] =
    useState<ItemScheduleDates | null>(null);
  const [scheduledTransitionsLoadErrorKey, setScheduledTransitionsLoadErrorKey] =
    useState<string | null>(null);
  const [scheduledTransitionsLoadErrorDetail, setScheduledTransitionsLoadErrorDetail] =
    useState("");
  /**
   * Site-impact section collapsed state (#6897, parent #4532). Open by
   * default so the panel stays visible on load exactly as before; the new
   * header toggle only adds collapsibility plus an exposed expanded state.
   */
  const [siteImpactOpen, setSiteImpactOpen] = useState(true);
  const [createOpen, setCreateOpen] = useState(contentId == null);
  const [createTypes, setCreateTypes] = useState<ContentTypeSummary[]>([]);
  const [createType, setCreateType] = useState("");
  const [createFolder, setCreateFolder] = useState("");
  const [createName, setCreateName] = useState("");
  const [createBusy, setCreateBusy] = useState(false);
  const [createErrorKey, setCreateErrorKey] = useState<string | null>(null);
  const [createErrorDetail, setCreateErrorDetail] = useState("");

  useEffect(() => {
    document.title = message(EDITOR_MSG.TITLE);
  }, []);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (
        !editorDraftIsDirty(
          payload?.fields,
          draft,
          pendingFiles,
          pendingClears,
          schemaReadOnlyNames,
        ) &&
        !childDraftIsDirty(payload?.childTables, childTables)
      ) {
        return;
      }
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [payload, draft, pendingFiles, pendingClears, schemaReadOnlyNames, childTables]);

  useEffect(() => {
    // Pending async checks belong to the previous item: cancel on item
    // change and on unmount so a late response never writes another item's
    // rows (#7960).
    cancelPendingAsyncValidation();
    return () => cancelPendingAsyncValidation();
  }, [contentId]);

  useEffect(() => {
    // Drop binaries from the previous item or mode. A confirmed leave and a
    // contentId change share this effect; leaving them set lets a later save
    // upload or clear a file the operator already discarded.
    setPendingFiles({});
    setPendingClears({});
    // Post-schedule refresh session state belongs to the previous item
    // (#9212): a late refresh for A must not block (or error-flag) saves on B,
    // and a stuck busy flag from a guarded finally must not leak across items.
    setPostScheduleRefreshBusy(false);
    scheduleRefreshGenRef.current += 1;
    setScheduleRefreshError(null);
    setScheduleSaving(false);
    setClearScheduleSaving(false);
    // The guarded schedule finalizers skip clearing busy flags for a stale
    // item (#9212 Codex P2), so reset the loaders here too or the new item's
    // Schedule/Clear controls and scheduled-transitions panel stay stuck.
    setScheduleBusy(false);
    setClearScheduleBusy(false);
    setScheduledTransitionsBusy(false);
    pageTemplatePreserveRef.current = false;
    pageTemplateRefreshWindowRef.current = false;
    setPageTemplateLookupBusy(false);
    // Managed-link browse/preview state belongs to the previous item too
    // (#8204): a leaked preview or open picker would describe the wrong item,
    // and an in-flight resolve must not land on the new one.
    setLinkPickerField(null);
    setLinkPreviews({});
    // Bump the generation (and never reset the per-field sequence): an
    // in-flight resolve from the previous item can no longer match.
    linkPreviewEpoch.current += 1;
    // Per-field save errors belong to the previous item too (#7842): a stale
    // summary must not bleed across items before the fresh load restores its
    // own persisted anchors. The post-notice freshness flag (#7878) resets
    // with the item so a previous item's validation cannot spare the next
    // item's discarded-draft errors from the confirm-discard clear.
    focusInvalidRef.current = null;
    autosaveFreshErrorsRef.current = false;
    setFieldErrors({});
    if (contentId == null || promote) {
      setAutosaveNotice(null);
      return;
    }
    const itemId = String(contentId);
    let cancelled = false;
    setLoading(true);
    setErrorKey(null);
    setErrorDetail("");
    setLockErrorKey(null);
    setLockErrorDetail("");
    setCheckoutOk(false);
    setRestLockUser("");
    setLoadedAllowedTemplates(null);
    void (async () => {
      try {
        const fields = await loadFields(itemId);
        if (cancelled) {
          return;
        }
        setPayload(fields);
        setRenameName(editorListingName(fields));
        setLockUser(fields.checkoutUser ?? "");
        if (!readOnly) {
          try {
            const info = await checkout(itemId);
            if (!cancelled) {
              setCheckoutOk(true);
              if (info) {
                const nextLock = (info.checkOutUser ?? "").trim();
                const nextSession = (info.currentUser ?? "").trim();
                setRestLockUser(nextLock);
                if (nextLock) {
                  setLockUser(nextLock);
                }
                if (nextSession) {
                  setSessionUser(nextSession);
                }
              }
            }
          } catch (err) {
            if (!cancelled) {
              const reason = editorLockErrorReason(err);
              setLockErrorKey(
                reason === "forbidden"
                  ? EDITOR_MSG.CHECKOUT_FORBIDDEN
                  : reason === "conflict"
                    ? EDITOR_MSG.CHECKOUT_CONFLICT
                    : EDITOR_MSG.CHECKOUT_FAILED,
              );
              setLockErrorDetail(
                formatApiError(err, message(EDITOR_MSG.CHECKOUT_FAILED)),
              );
            }
          }
        }
        setDraft(
          Object.fromEntries(
            fields.fields.map((f) => [f.name, fieldValueAsString(f.value)]),
          ),
        );
        syncChildDraft(fields);
        if (!readOnly) {
          // Persisted per-field error anchors (#7842) survive a browser
          // reload: re-render the same summary entries and return focus to
          // the first invalid field. Edit mode only — view and promote never
          // show the save summary.
          const persisted = readPersistedEditorFieldErrors(
            browserFieldErrorAnchorStorage(),
            itemId,
          );
          if (persisted) {
            queueFocusFirstInvalid(persisted);
            setFieldErrors(persisted);
          }
          const stored = readAutosavedEditorDraft(
            browserAutosaveStorage(),
            itemId,
          );
          setAutosaveNotice(
            stored &&
              shouldOfferAutosaveRestore(
                stored,
                fields.fields,
                fields.childTables,
              )
              ? stored
              : null,
          );
          setAutosaveDiscardConfirm(false);
          setAutosaveDiscarded(false);
        } else {
          setAutosaveNotice(null);
          setAutosaveDiscardConfirm(false);
          setAutosaveDiscarded(false);
        }
        if (fields.contentType) {
          try {
            const detail = await loadType(fields.contentType);
            if (!cancelled) {
              setSchema(detail.fields ?? []);
              setSchemaContentType(fields.contentType);
              setChildFieldSets(detail.childFieldSets ?? []);
              setAllowedTemplateCount(detail.allowedTemplates?.length ?? 0);
              setLoadedAllowedTemplates(
                (detail.allowedTemplates ?? []) as NamedObjectRef[],
              );
              // New-item create (#8204): seed content-type defaults into the
              // draft once, on the first load of the item the create landed on.
              // Stored values always win; the flag is consumed here.
              if (createdItemIdRef.current === itemId) {
                createdItemIdRef.current = null;
                const childSetsForDefaults = [
                  ...(detail.childFieldSets ?? []),
                  ...(fields.childTables ?? []).map((table) => table?.name ?? ""),
                ];
                setDraft((prev) =>
                  applyContentTypeDefaults(
                    prev,
                    detail.fields ?? [],
                    childSetsForDefaults,
                  ),
                );
              }
            }
          } catch {
            if (!cancelled) {
              setSchema([]);
              setSchemaContentType("");
              setChildFieldSets([]);
              setAllowedTemplateCount(0);
              setLoadedAllowedTemplates([]);
            }
          }
        } else {
          // Payload without a content type: drop the previous item's rule
          // context so its rules cannot apply to unrelated field names.
          setSchemaContentType("");
        }
        if (!readOnly) {
          await loadWorkflowPanel(itemId, () => cancelled);
        }
      } catch (err) {
        if (!cancelled) {
          setPayload(null);
          syncChildDraft(null);
          setAutosaveNotice(null);
          setErrorDetail(err instanceof Error ? err.message : String(err));
          setErrorKey(EDITOR_MSG.LOAD_FAILED);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    contentId,
    readOnly,
    promote,
    checkout,
    loadFields,
    loadType,
    loadTransitions,
    loadWorkflowChoices,
    loadAttempt,
  ]);

  useEffect(() => {
    if (
      contentId == null ||
      payload == null ||
      !isExplorerPageType(payload.contentType)
    ) {
      setPageTemplateChoices([]);
      setPageTemplateId("");
      setPageTemplateBaseline("");
      setPageTemplateLookupBusy(false);
      return;
    }
    if (loadedAllowedTemplates == null) {
      return;
    }
    // Preserve an unsaved selection made before the payload swap (flag) or
    // while this effect's async lookup was pending (settle-time dirty check
    // scoped to this item via the choice ref, #9212 Codex P2 round 6).
    const preserveTemplateSelection = (): boolean => {
      const snap = guardStateRef.current;
      const dirtyNow = snap.pageTemplateId !== snap.pageTemplateBaseline;
      const chosenForThisItem =
        pageTemplateChoiceItemRef.current ===
        (contentId != null ? String(contentId) : null);
      return (
        pageTemplatePreserveRef.current ||
        (pageTemplateRefreshWindowRef.current && dirtyNow && chosenForThisItem)
      );
    };
    const fromType = templatesFromContentType(loadedAllowedTemplates);
    if (fromType.length > 0) {
      const selected = resolvePageTemplateSelection(
        pageTemplateIdFromFields(payload.fields),
        fromType,
      );
      setPageTemplateChoices(fromType);
      if (preserveTemplateSelection()) {
        // Post-schedule refresh (#9212): keep the author's unsaved template
        // choice, rebase only the baseline onto the server selection.
        pageTemplatePreserveRef.current = false;
        pageTemplateRefreshWindowRef.current = false;
        setPageTemplateLookupBusy(false);
        setPageTemplateBaseline(selected);
      } else {
        pageTemplateRefreshWindowRef.current = false;
        setPageTemplateLookupBusy(false);
        setPageTemplateId(selected);
        setPageTemplateBaseline(selected);
      }
      return;
    }
    let cancelled = false;
    void (async () => {
      // Only the schedule-refresh lookup blocks saves (#9212 round 9):
      // an initial-load lookup cannot stale-submit (no selection exists
      // yet), and blocking on it would stall saves behind a slow lookup.
      if (pageTemplateRefreshWindowRef.current) {
        setPageTemplateLookupBusy(true);
      }
      let folder = "";
      try {
        const loc = await loadItemLocationRef.current(String(contentId));
        folder = loc.path ?? "";
      } catch {
        folder = "";
      }
      if (!folder.trim()) {
        if (!cancelled && preserveTemplateSelection()) {
          // Post-schedule refresh (#9212 Codex P2 round 4): a failed/empty
          // fallback lookup after the payload swap must not discard the
          // preserved unsaved choice, its choices, or its baseline.
          pageTemplatePreserveRef.current = false;
          pageTemplateRefreshWindowRef.current = false;
          setPageTemplateLookupBusy(false);
        } else if (!cancelled) {
          pageTemplateRefreshWindowRef.current = false;
          setPageTemplateLookupBusy(false);
          setPageTemplateChoices([]);
          setPageTemplateId("");
          setPageTemplateBaseline("");
        }
        return;
      }
      try {
        const choices = await loadTemplatesRef.current(folder, payload.contentType);
        if (cancelled) {
          return;
        }
        const selected = resolvePageTemplateSelection(
          pageTemplateIdFromFields(payload.fields),
          choices,
        );
        setPageTemplateChoices(choices);
        if (preserveTemplateSelection()) {
          pageTemplatePreserveRef.current = false;
          pageTemplateRefreshWindowRef.current = false;
          setPageTemplateLookupBusy(false);
          setPageTemplateBaseline(selected);
        } else {
          pageTemplateRefreshWindowRef.current = false;
          setPageTemplateLookupBusy(false);
          setPageTemplateId(selected);
          setPageTemplateBaseline(selected);
        }
      } catch {
        if (!cancelled && preserveTemplateSelection()) {
          // Same preserve rule as the empty-folder branch above (#9212
          // Codex P2 round 4): keep choices/selection/baseline untouched.
          pageTemplatePreserveRef.current = false;
          pageTemplateRefreshWindowRef.current = false;
          setPageTemplateLookupBusy(false);
        } else if (!cancelled) {
          pageTemplateRefreshWindowRef.current = false;
          setPageTemplateLookupBusy(false);
          setPageTemplateChoices([]);
          setPageTemplateId("");
          setPageTemplateBaseline("");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [contentId, payload, loadedAllowedTemplates]);

  const rows = useMemo(() => {
    if (!payload) {
      return [];
    }
    // Complex-child columns live in the repeatable grids, never as scalar
    // rows: a complex-child-scoped schema field must not merge into the form
    // or its schema-injected kinds would render twice (#8202). A fieldSet
    // names a complex child set only when the detail GET lists it in
    // childFieldSets (or a stored child table carries it): nested
    // simple-child fields (non-empty fieldSet) stay scalar so their label,
    // kind, choices, required, and readOnly survive mergeEditorRows.
    const complexChildSets = new Set<string>([
      ...childFieldSets.map((name) => (name ?? "").trim()).filter(Boolean),
      ...(payload.childTables ?? [])
        .map((table) => (table?.name ?? "").trim())
        .filter(Boolean),
    ]);
    const scalarSchema = schema.filter((field) => {
      const set = (field?.fieldSet ?? "").trim();
      return set === "" || !complexChildSets.has(set);
    });
    const storedByName = new Map(
      payload.fields.map((field) => [field.name, fieldValueAsString(field.value)]),
    );
    const merged = mergeEditorRows(
      {
        ...payload,
        fields: payload.fields.map((f) => ({
          name: f.name,
          value: schemaReadOnlyNames.has(f.name)
            ? (storedByName.get(f.name) ?? "")
            : fieldValueAsString(draft[f.name] ?? f.value),
        })),
      },
      scalarSchema,
    ).filter(
      (row) =>
        !(
          isExplorerPageType(payload.contentType) &&
          row.name.trim().toLowerCase() === "templateid"
        ),
    );
    /**
     * Alternative-text siblings hide behind their image row (#6263): the
     * image widget edits {@code <name>_alt} directly, so a stored sibling
     * text row would duplicate the input. Unpaired siblings keep rendering.
     */
    const altNames = new Set(
      merged
        .filter((row) => row.kind === "image")
        .map((row) => imageAltFieldName(row.name)),
    );
    const ruleValues: Record<string, string> = {};
    for (const field of payload.fields) {
      ruleValues[field.name] = fieldValueAsString(field.value);
    }
    Object.assign(ruleValues, draft);
    return merged
      .filter(
        (row) =>
          row.kind === "image" || row.kind === "file" || !altNames.has(row.name),
      )
      .map((row) => {
        const rules = fieldRules[row.name];
        const previewHidden = mode === "view" && row.showInPreview === false;
        const ruleHidden = previewHidden || !isFieldVisible(rules, ruleValues);
        const ruleReadOnly = isFieldReadOnly(rules, ruleValues);
        return {
          ...row,
          value: row.readOnly
            ? (storedByName.get(row.name) ?? "")
            : fieldValueAsString(draft[row.name] ?? row.value),
          ...(ruleHidden ? { ruleHidden: true } : {}),
          ...(ruleReadOnly ? { ruleReadOnly: true } : {}),
        };
      });
  }, [payload, draft, schema, schemaReadOnlyNames, childFieldSets, fieldRules, mode]);

  /**
   * Per-field dirty tracking (#5889): names whose draft differs from the
   * loaded values, plus staged binaries. Drives the row markers and the
   * revert control visibility.
   */
  const dirtyFieldNames = useMemo(
    () =>
      new Set([
        ...editorDirtyFieldNames(
          payload?.fields,
          draft,
          pendingFiles,
          pendingClears,
          schemaReadOnlyNames,
        ),
        // The alt sibling hides behind its image row: the image row carries
        // the dirty marker for an unsaved alternative-text edit (#6263).
        ...rows
          .filter(
            (row) =>
              row.kind === "image" &&
              imageAltIsDirty(payload?.fields, draft, row.name),
          )
          .map((row) => row.name),
      ]),
    [payload, draft, pendingFiles, pendingClears, schemaReadOnlyNames, rows],
  );

  /**
   * Review-drawer inputs (#7524): row labels (plus alternative-text labels
   * for managed image rows, whose {@code <name>_alt} sibling has no row of
   * its own) and the file/image row names that render as summaries.
   */
  const reviewLabels = useMemo(() => {
    const labels: Record<string, string> = Object.fromEntries(
      rows.map((row) => [row.name, row.label]),
    );
    for (const row of rows) {
      if (row.kind === "image") {
        labels[`${row.name}${IMAGE_ALT_SUFFIX}`] = message(
          EDITOR_MSG.REVIEW_ALT_LABEL,
          [row.label],
        );
      }
    }
    return labels;
  }, [rows]);
  const reviewBinaryNames = useMemo(
    () =>
      new Set(
        rows
          .filter((row) => row.kind === "file" || row.kind === "image")
          .map((row) => row.name),
      ),
    [rows],
  );
  /**
   * Per-field old→new entries for the review drawer (#7524), in loaded
   * order with staged binaries appended. Message templates for the binary
   * summaries come from the catalog so the drawer never renders bare
   * English chrome outside {@code message()}.
   */
  const reviewEntries: ReviewFieldDiff[] = useMemo(
    () => [
      ...reviewDrawerEntries(payload?.fields, draft, pendingFiles, pendingClears, {
        binaryNames: reviewBinaryNames,
        ignoredNames: schemaReadOnlyNames,
        clearedLabel: message(EDITOR_MSG.REVIEW_REMOVED),
        stagedLabel: message(EDITOR_MSG.REVIEW_STAGED),
        storedLabel: message(EDITOR_MSG.REVIEW_STORED_FILE),
      }),
      // Child-table row edits, additions, and deletions follow the scalar
      // entries (#8300) so the pre-leave review counts pending grid saves.
      ...childReviewDrawerEntries(
        payload?.childTables,
        childTables,
        schema,
        childFieldSets,
        {
          newRowLabel: message(EDITOR_MSG.REVIEW_CHILD_NEW_ROW),
          removedLabel: message(EDITOR_MSG.REVIEW_REMOVED),
        },
      ),
    ],
    [
      payload,
      draft,
      pendingFiles,
      pendingClears,
      reviewBinaryNames,
      schemaReadOnlyNames,
      childTables,
      schema,
      childFieldSets,
    ],
  );

  /**
   * Post-revert focus move for the review drawer (#7524). Runs after the
   * entries re-render so the next revert button (or Close review) exists;
   * the target clears itself so unrelated re-renders never steal focus.
   */
  useEffect(() => {
    if (!reviewOpen || reviewFocusTarget == null) {
      return;
    }
    const el =
      "close" in reviewFocusTarget
        ? reviewCloseRef.current
        : reviewRevertRefs.current[reviewFocusTarget.name];
    if (el && document.contains(el)) {
      el.focus();
    }
    setReviewFocusTarget(null);
  }, [reviewOpen, reviewFocusTarget, reviewEntries]);

  /**
   * Fallback focus after the review drawer closes (#7550). The shared
   * escape hook restores the invoking control, but a full revert
   * unmounts the Review-changes opener while the drawer is still open —
   * closing then (Close review or Escape) would drop keyboard focus to
   * the document body. This runs after the shared restore (passive
   * effect, after the hook's layout effect): when the close leaves
   * focus on the body, move it to the stable Save control, else to the
   * first enabled field. The opener-still-attached path keeps its
   * existing restore and is untouched.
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
    const save = saveButtonRef.current;
    if (save && document.contains(save) && !save.disabled) {
      save.focus();
      return;
    }
    const firstField = document.querySelector<HTMLElement>(
      '[data-testid^="editor-field-"]:not([disabled])',
    );
    if (firstField && document.contains(firstField)) {
      firstField.focus();
    }
  }, [reviewOpen]);

  /**
   * Page-metadata dialog chrome (#5739): collapsible groups, auto-summary
   * preview, filename filter, and site-impact panel for {@code percPage}
   * items. Other content types keep the flat field list. The site-impact
   * section is open by default and collapses through its header toggle
   * (#6897).
   */
  const isPageMetadata = payload != null && isExplorerPageType(payload.contentType);
  const pageMetadata = useMemo(
    () => (isPageMetadata ? groupPageMetadataRows(rows) : null),
    [isPageMetadata, rows],
  );
  const [metadataOpenGroups, setMetadataOpenGroups] = useState<
    Record<string, boolean>
  >(() => defaultPageMetadataOpenGroups());

  function toggleMetadataGroup(id: string): void {
    setMetadataOpenGroups((prev) => ({
      ...prev,
      [id]: !(prev[id] ?? false),
    }));
  }

  useEffect(() => {
    if (!pageMetadata) {
      return;
    }
    const ids = pageMetadataGroupsWithErrors(pageMetadata.sections, fieldErrors);
    if (ids.length === 0) {
      return;
    }
    setMetadataOpenGroups((prev) => {
      if (ids.every((id) => prev[id] === true)) {
        return prev;
      }
      return { ...prev, ...Object.fromEntries(ids.map((id) => [id, true])) };
    });
  }, [pageMetadata, fieldErrors]);

  const autoSummaryRow = isPageMetadata
    ? rows.find(
        (row) =>
          row.name.trim().toLowerCase() === PAGE_METADATA_AUTO_SUMMARY_FIELD,
      )
    : undefined;
  const autoSummaryOn = isAutoSummaryOn(autoSummaryRow?.value);
  const pageSummaryValue =
    rows.find(
      (row) => row.name.trim().toLowerCase() === PAGE_METADATA_SUMMARY_FIELD,
    )?.value ?? "";

  useEffect(() => {
    const errors = focusInvalidRef.current;
    if (!errors) {
      return;
    }
    const name = firstInvalidEditorFieldName(
      rows.map((row) => row.name),
      errors,
    );
    if (!name) {
      // Rows not loaded yet (e.g. a persisted anchor restored right after
      // a reload, #7842): keep the queue so the focus pass retries once
      // the rows arrive instead of dropping the deep link. The load gate
      // matters too: schema-only rows are injected after the scalar
      // payload rows exist, so a nonempty row list is not proof the
      // target row is present until loading lifts.
      if (rows.length === 0 || loading) {
        return;
      }
      focusInvalidRef.current = null;
      return;
    }
    if (focusInvalidEditorField(name)) {
      focusInvalidRef.current = null;
    }
    // Loading gates the form (#7842): a restore queued while the load
    // skeleton is showing must retry once loading lifts, so loading is a
    // dep even though the pass itself only reads errors and rows.
  }, [fieldErrors, rows, loading]);

  /**
   * True when the summary editor hides behind the sanitized read-only
   * preview: {@code percPage} items with auto-summary on, on the summary
   * row only (#5739). Extracted from {@code renderFieldRow} so the row
   * renderer stays under the cognitive-complexity gate (#6959).
   */
  function isSummaryPreviewRow(row: EditorFieldRow): boolean {
    return (
      isPageMetadata &&
      autoSummaryOn &&
      row.name.trim().toLowerCase() === PAGE_METADATA_SUMMARY_FIELD
    );
  }

  /**
   * Editable control for one metadata field row (#5739). Extracted from
   * {@code renderFieldRow} for the cognitive-complexity gate (#6959);
   * props and wiring are unchanged.
   */
  function renderRowControl(row: EditorFieldRow): React.ReactElement {
    return (
      <EditorFieldControl
        row={row}
        itemId={String(contentId)}
        locked={readOnly || !canEdit || row.readOnly || row.ruleReadOnly === true}
        invalid={Boolean(fieldErrors[row.name])}
        describedById={
          fieldErrors[row.name] ? editorFieldErrorId(row.name) : undefined
        }
        forceAriaRequired={
          isPageMetadata &&
          PAGE_METADATA_ARIA_REQUIRED_FIELDS.has(row.name.trim().toLowerCase())
        }
        onChange={setField}
        onFile={setFile}
        onClear={markBinaryClear}
        imageAltValue={row.kind === "image" ? imageAltFor(row.name) : undefined}
        onImageAlt={setImageAlt}
        loadKeywords={loadKeywords}
        onKeywordChoices={reportKeywordChoices}
        loadChoicesFor={loadChoicesFor}
        onChoiceChoices={reportChoiceChoices}
        labelledById={
          isGroupedChoiceRow(row.kind, row.choiceVariant)
            ? editorFieldLabelId(row.name)
            : undefined
        }
        loadCommunities={loadCommunities}
        loadBinaryMeta={loadBinaryMeta}
        downloadBinary={downloadBinary}
        loadCategoryTree={loadCategoryTree}
        linkPreview={linkPreviews[row.name]}
        onBrowseLink={setLinkPickerField}
        onBrowseLinkButtonRef={(button) => {
          if (button) {
            linkBrowseButtons.current.set(row.name, button);
          } else {
            linkBrowseButtons.current.delete(row.name);
          }
        }}
        onResolveLink={resolveLinkTarget}
      />
    );
  }

  /**
   * Inline error text for one metadata field row (#6933). Extracted from
   * {@code renderFieldRow} for the cognitive-complexity gate (#6959);
   * markup, ids, and testids are unchanged.
   */
  function renderRowError(row: EditorFieldRow): React.ReactElement | null {
    const errorText = fieldErrors[row.name];
    if (!errorText) {
      return null;
    }
    // Content-type errorLabel (CD-05, #8204) prefixes the message so the
    // catalog's wording is visible without masking a server-mapped error
    // (HTTP 400/403/404, upload failure) with a static label.
    const errorLabel = (row.errorLabel ?? "").trim();
    return (
      <span
        className={styles.fieldError}
        role="alert"
        id={editorFieldErrorId(row.name)}
        data-testid={`editor-field-error-${row.name}`}
      >
        {errorLabel ? `${errorLabel}: ` : ""}
        {errorText}
      </span>
    );
  }

  /**
   * One metadata field row. Shared by the flat list and the page-metadata
   * groups (#5739): for {@code percPage} items the summary editor hides
   * behind the sanitized read-only preview while auto-summary is on, and
   * filename / link-text / browser-title carry {@code aria-required}.
   */
  function renderFieldRow(row: EditorFieldRow): React.ReactElement {
    const showSummaryPreview = isSummaryPreviewRow(row);
    const isBinaryRow = row.kind === "file" || row.kind === "image";
    const key = `${row.name}:${discardEpoch}:${
      isBinaryRow ? binaryEpoch + (binaryRemountEpoch[row.name] ?? 0) : 0
    }`;
    // Hidden fields (#8204) and rule-/preview-hidden rows (#8341) keep their
    // value in the form so save round-trips it, but render no label, control
    // chrome, or error slot.
    if (row.kind === "hidden" || row.ruleHidden) {
      return (
        <input
          key={key}
          type="hidden"
          name={row.name}
          value={row.value}
          data-testid={`editor-field-${row.name}`}
          data-editor-kind={row.kind === "hidden" ? "hidden" : "rule-hidden"}
        />
      );
    }
    const label = (
      <span className={styles.label} id={editorFieldLabelId(row.name)}>
        {row.label}
        {row.required ? (
          <span className={styles.requiredMark} aria-hidden="true">
            {" "}
            *
          </span>
        ) : null}
      </span>
    );
    const control = showSummaryPreview ? (
      <PageSummaryPreview html={pageSummaryValue} />
    ) : (
      renderRowControl(row)
    );
    const error = renderRowError(row);
    // Grouped choice rows (radio / checkbox) render one input per option, so
    // the row must not use the implicit label wrapper: a label must not wrap
    // several labelable elements, and an enclosing label does not name a
    // group role. The div names the group with aria-labelledby instead.
    if (isGroupedChoiceRow(row.kind, row.choiceVariant)) {
      return (
        <div
          key={key}
          className={styles.field}
          data-testid={`editor-field-row-${row.name}`}
          data-required={row.required ? "true" : "false"}
          data-editor-dirty={dirtyFieldNames.has(row.name) ? "true" : undefined}
        >
          {label}
          {control}
          {error}
        </div>
      );
    }
    // The plain-row implicit label names its single control; both branches
    // share the same span id so grouped and plain rows use one scheme.
    return (
      <label
        key={key}
        className={styles.field}
        data-testid={`editor-field-row-${row.name}`}
        data-required={row.required ? "true" : "false"}
        data-editor-dirty={dirtyFieldNames.has(row.name) ? "true" : undefined}
      >
        {label}
        {control}
        {error}
      </label>
    );
  }

  function queueFocusFirstInvalid(errors: Record<string, string>): void {
    if (Object.keys(errors).length === 0) {
      return;
    }
    focusInvalidRef.current = errors;
  }

  /**
   * Persist the save-blocked field errors for the open item (#7842, parent
   * #4532): the per-field summary anchors survive a browser reload through
   * tab-scoped sessionStorage and are restored on the next item load (see
   * the item-load effect). An empty map removes the entry; callers pass the
   * same object they hand to setFieldErrors so memory and storage agree.
   */
  function persistFieldErrorAnchors(errors: Record<string, string>): void {
    if (contentId == null) {
      return;
    }
    // Fresh errors for the current draft (#7878): any anchor write while
    // the recovery notice is open means post-notice validation ran, so a
    // later confirmed discard must preserve (not clear) these errors. All
    // fresh-error sets funnel through here; restores and per-field edits
    // use the drop/clear helpers and never set this flag.
    if (autosaveNotice != null) {
      autosaveFreshErrorsRef.current = true;
    }
    writePersistedEditorFieldErrors(
      browserFieldErrorAnchorStorage(),
      String(contentId),
      errors,
    );
  }

  /** Drop the persisted anchors for the open item (save success, revert, restore). */
  function clearPersistedFieldErrorAnchors(): void {
    if (contentId == null) {
      return;
    }
    clearPersistedEditorFieldErrors(
      browserFieldErrorAnchorStorage(),
      String(contentId),
    );
  }

  /** Drop one field's persisted anchor when its in-memory error clears. */
  function dropPersistedFieldErrorAnchor(name: string): void {
    if (contentId == null) {
      return;
    }
    dropPersistedEditorFieldError(
      browserFieldErrorAnchorStorage(),
      String(contentId),
      name,
    );
  }

  /**
   * Drop one child table's persisted cell-error anchors when its
   * in-memory errors clear (#8300): child-cell errors persist through the
   * same anchors as scalar fields, so clearing only React state would
   * resurrect them on the next load. Writes directly instead of going
   * through persistFieldErrorAnchors so a clear never flips the
   * fresh-errors flag for the autosave recovery notice.
   */
  function dropPersistedChildTableErrorAnchors(tableName: string): void {
    if (contentId == null) {
      return;
    }
    dropPersistedEditorFieldErrorsByPrefix(
      browserFieldErrorAnchorStorage(),
      String(contentId),
      `child:${tableName}:`,
    );
  }

  /**
   * Render models for the repeatable child-table sections (#8202): draft
   * rows joined with the content-type schema columns.
   */
  const childTableModels: ChildTableModel[] = useMemo(
    () => buildChildTableRenderModels(childTables, schema, childFieldSets),
    [childTables, schema, childFieldSets],
  );

  /**
   * Re-sync the editable child rows from a freshly loaded or saved fields
   * payload. Every full payload replace (load, save refresh, revert,
   * restore) funnels here so the grid never shows rows from another item
   * or revision.
   */
  function syncChildDraft(source: ItemEditorFields | null): void {
    setChildTables(childDraftFromPayload(source?.childTables));
  }

  function setChildCell(
    tableName: string,
    rowKey: string,
    field: string,
    value: string,
  ): void {
    const rowIndex =
      childTables
        .find((table) => table.name === tableName)
        ?.rows.findIndex((row) => row.key === rowKey) ?? -1;
    const column = childTableModels
      .find((model) => model.name === tableName)
      ?.columns.find((candidate) => candidate.name === field);
    setChildTables((prev) =>
      prev.map((table) =>
        table.name === tableName
          ? {
              ...table,
              rows: table.rows.map((row) =>
                row.key === rowKey
                  ? { ...row, cells: { ...row.cells, [field]: value } }
                  : row,
              ),
            }
          : table,
      ),
    );
    // A cell edit does not shift row indexes, so only the edited cell's
    // error, pending check, and persisted anchor clear — sibling cells
    // keep their independent errors and validations (#8300 review).
    if (rowIndex >= 0) {
      clearChildCellError(tableName, rowIndex, field);
    }
    if (rowIndex >= 0 && column) {
      scheduleAsyncChildCheck(tableName, rowIndex, column, value);
    }
  }

  function addChildRow(tableName: string): void {
    childTableKeyCounter.current += 1;
    const key = `new:${tableName}:local:${childTableKeyCounter.current}`;
    const fresh = { key, rowId: 0, cells: {} };
    setChildTables((prev) => {
      // Schema-declared sets render before any stored row exists (#8202):
      // appending the first row must create the draft table, not no-op.
      if (!prev.some((table) => table.name === tableName)) {
        return [...prev, { name: tableName, displayName: tableName, rows: [fresh] }];
      }
      return prev.map((table) =>
        table.name === tableName
          ? { ...table, rows: [...table.rows, fresh] }
          : table,
      );
    });
  }

  /**
   * Drop one child cell's error state (#8388 review): its pending debounce
   * timer, in-flight async check (via tracker sequence bump), in-memory
   * field error, and persisted sessionStorage anchor. Sibling cells are
   * untouched — a cell edit shifts no row indexes, so their errors and
   * pending validations stay valid. Mirrors the scalar {@code setField}
   * clear for one key.
   */
  function clearChildCellError(
    tableName: string,
    rowIndex: number,
    field: string,
  ): void {
    const key = childCellKey(tableName, rowIndex, field);
    const timers = asyncValidationTimersRef.current;
    const pending = timers[key];
    if (pending !== undefined) {
      clearTimeout(pending);
      delete timers[key];
    }
    invalidateAsyncValidations(asyncValidationTrackerRef.current, [key]);
    dropPersistedFieldErrorAnchor(key);
    setFieldErrors((prev) => {
      if (!(key in prev)) {
        return prev;
      }
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  /**
   * Drop one child table's index-keyed errors. Row indexes shift on
   * remove/move (and on review-drawer reverts that drop/re-insert rows),
   * so structural changes clear the whole table's errors rather than one
   * possibly restyled key (#8202). Plain cell edits use
   * {@code clearChildCellError} instead (#8388 review).
   */
  function clearChildTableErrors(tableName: string): void {
    const prefix = `child:${tableName}:`;
    // Drop any pending/in-flight child async checks for this table too
    // (#8300): row moves and deletes shift index-keyed cells, so a late
    // response must never land on the wrong row.
    const timers = asyncValidationTimersRef.current;
    for (const key of Object.keys(timers)) {
      if (key.startsWith(prefix)) {
        clearTimeout(timers[key]);
        delete timers[key];
      }
    }
    const tracker = asyncValidationTrackerRef.current;
    invalidateAsyncValidations(
      tracker,
      Object.keys(tracker.next).filter((key) => key.startsWith(prefix)),
    );
    // Persisted anchors must clear with the in-memory errors (#8300):
    // otherwise a cleared child-cell error resurrects on the next load,
    // unlike scalar fields whose clears drop their anchor.
    dropPersistedChildTableErrorAnchors(tableName);
    setFieldErrors((prev) => {
      let touched = false;
      const next = { ...prev };
      for (const key of Object.keys(next)) {
        if (key.startsWith(prefix)) {
          delete next[key];
          touched = true;
        }
      }
      return touched ? next : prev;
    });
  }

  function removeChildRow(tableName: string, rowKey: string): void {
    setChildTables((prev) =>
      prev.map((table) =>
        table.name === tableName
          ? { ...table, rows: table.rows.filter((row) => row.key !== rowKey) }
          : table,
      ),
    );
    clearChildTableErrors(tableName);
  }

  function moveChildRow(tableName: string, rowKey: string, delta: -1 | 1): void {
    setChildTables((prev) =>
      prev.map((table) => {
        if (table.name !== tableName) {
          return table;
        }
        const index = table.rows.findIndex((row) => row.key === rowKey);
        const target = index + delta;
        if (index < 0 || target < 0 || target >= table.rows.length) {
          return table;
        }
        const rows = [...table.rows];
        const [moved] = rows.splice(index, 1);
        rows.splice(target, 0, moved);
        return { ...table, rows };
      }),
    );
    // A move restyles every index-keyed error below the table: clear them
    // so a resolved cell cannot pin an error to the wrong row (#8202).
    clearChildTableErrors(tableName);
  }

  const fieldErrorSummary = useMemo(
    () => {
      // Rule-hidden rows (#8341) have no visible control or error slot: an
      // error left over from before a rule hid the field must not sit in the
      // summary banner pointing at nothing.
      const visibleRows = rows.filter((row) => !row.ruleHidden);
      const scalar = collectFieldErrorSummaryEntries(
        visibleRows.map((row) => row.name),
        fieldErrors,
        Object.fromEntries(visibleRows.map((row) => [row.name, row.label])),
      );
      // Child-cell errors append after scalar rows in grid order (#8202).
      const child: { name: string; label: string; message: string }[] = [];
      for (const model of childTableModels) {
        model.rows.forEach((row, rowIndex) => {
          for (const column of model.columns) {
            const name = childCellKey(model.name, rowIndex, column.name);
            const text = fieldErrors[name];
            if (typeof text === "string" && text.length > 0) {
              child.push({
                name,
                label: `${model.displayName} row ${rowIndex + 1}, ${column.label}`,
                message: text,
              });
            }
          }
        });
      }
      return [...scalar, ...child];
    },
    [rows, fieldErrors, childTableModels],
  );

  function setField(name: string, value: string): void {
    if (schemaReadOnlyNames.has(name)) {
      return;
    }
    setDraft((prev) => ({ ...prev, [name]: value }));
    setFieldErrors((prev) => {
      if (!(name in prev)) {
        return prev;
      }
      const next = { ...prev };
      delete next[name];
      return next;
    });
    dropPersistedFieldErrorAnchor(name);
    scheduleAsyncFieldCheck(name, value);
  }

  /**
   * Drop every pending async field check without writing errors (#7960).
   * Save commit, item change, and unmount share this: a newer validation
   * (save) or a different item owns the rows afterwards, so late responses
   * must not write. Clearing the timers plus resetting the tracker drops
   * both unsent and in-flight checks.
   */
  function cancelPendingAsyncValidation(): void {
    for (const timer of Object.values(asyncValidationTimersRef.current)) {
      clearTimeout(timer);
    }
    asyncValidationTimersRef.current = {};
    asyncValidationTrackerRef.current = createAsyncValidationTracker();
  }

  /**
   * Resolve one debounced async check and merge it into the field errors
   * (#7960). Drops (without writing) when a newer check superseded it, the
   * draft moved on, the item changed, or the transport failed — save
   * remains the source of truth for those. A rejection renders through the
   * same inline message + summary plumbing as save-time errors, without
   * stealing focus.
   */
  async function runAsyncFieldValidation(
    itemId: string,
    field: AsyncFieldValidationTarget,
    seq: number,
    tracker: AsyncValidationTracker,
  ): Promise<void> {
    let failure: string | null = null;
    try {
      failure = await validateFieldRef.current(itemId, field);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (!isApiError(err)) {
        return;
      }
      failure = asyncFieldRejectionMessage(err);
    }
    const validationKey = asyncValidationKey(field);
    if (
      asyncValidationTrackerRef.current !== tracker ||
      !isLatestAsyncValidation(tracker, validationKey, seq)
    ) {
      return;
    }
    // Scalar rows read the draft map; child cells (#8300) read the grid
    // draft by error key so a moved/deleted cell drops the response.
    const currentValue =
      field.key != null
        ? childCellValueForKey(childTablesRef.current, field.key)
        : draftRef.current[field.name];
    if (currentValue !== field.value) {
      return;
    }
    if (contentId == null || String(contentId) !== itemId) {
      return;
    }
    // Functional merge: two fields resolving in the same frame must not
    // clobber each other (#7960 Codex review). The storage write is
    // idempotent, so repeating it under StrictMode double-invoke is safe.
    setFieldErrors((prev) => {
      const merged = mergeAsyncFieldError(prev, validationKey, failure);
      persistFieldErrorAnchors(merged);
      return merged;
    });
  }

  /**
   * Schedule one debounced async check under {@code validationKey} (#7960,
   * #8300): scalar rows key by field name, child cells by cell error key so
   * two rows of the same column never overwrite each other.
   */
  function scheduleAsyncValidationCheck(
    validationKey: string,
    field: AsyncFieldValidationTarget,
  ): void {
    if (contentId == null) {
      return;
    }
    const itemId = String(contentId);
    const timers = asyncValidationTimersRef.current;
    const pending = timers[validationKey];
    if (pending !== undefined) {
      clearTimeout(pending);
    }
    const seq = scheduleAsyncValidation(
      asyncValidationTrackerRef.current,
      validationKey,
    );
    // Tracker identity permanently invalidates this check when a later
    // cancel replaces the tracker, even if sequence numbers repeat (#7960
    // Codex review: save-then-retype must not resurrect the old response).
    const tracker = asyncValidationTrackerRef.current;
    timers[validationKey] = setTimeout(() => {
      delete asyncValidationTimersRef.current[validationKey];
      void runAsyncFieldValidation(itemId, field, seq, tracker);
    }, ASYNC_FIELD_VALIDATION_DEBOUNCE_MS);
  }

  /**
   * Schedule the debounced async server check for one edited scalar field
   * (#7960). Blanks skip: required-ness and optional clears stay save-time
   * concerns. Read-only and unknown rows skip. Re-scheduling replaces the
   * pending timer so only the latest value per field is ever checked.
   */
  function scheduleAsyncFieldCheck(name: string, value: string): void {
    if (contentId == null || !canEdit) {
      return;
    }
    if (value.trim().length === 0) {
      return;
    }
    const row = rows.find((candidate) => candidate.name === name);
    if (!row || row.readOnly) {
      return;
    }
    const field: AsyncFieldValidationTarget = {
      ...asyncValidationTargetForRow({ ...row, value }),
    };
    scheduleAsyncValidationCheck(name, field);
  }

  /**
   * Schedule the advisory per-field check for one edited child cell (#8300).
   * The wire field keeps the real column name so server rejection text names
   * it; the cell error key keeps per-row errors separate. Blank cells skip
   * like scalar rows (required-ness stays save-time).
   */
  function scheduleAsyncChildCheck(
    tableName: string,
    rowIndex: number,
    column: ChildTableColumn,
    value: string,
  ): void {
    if (contentId == null || !canEdit) {
      return;
    }
    if (value.trim().length === 0 || column.readOnly) {
      return;
    }
    const key = childCellKey(tableName, rowIndex, column.name);
    const target = asyncValidationTargetForRow({
      name: column.name,
      value,
      kind: column.kind,
      numericInteger: column.numericInteger,
      numericMinimum: column.numericMinimum,
      numericMaximum: column.numericMaximum,
    });
    scheduleAsyncValidationCheck(key, { ...target, key });
  }

  function setFile(name: string, file: File | null): void {
    if (schemaReadOnlyNames.has(name)) {
      return;
    }
    setPendingFiles((prev) => {
      const next = { ...prev };
      if (file) {
        next[name] = file;
      } else {
        delete next[name];
      }
      return next;
    });
    if (file) {
      setPendingClears((prev) => {
        if (!(name in prev)) {
          return prev;
        }
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
  }

  function setImageAlt(imageName: string, value: string): void {
    if (schemaReadOnlyNames.has(imageName)) {
      return;
    }
    setDraft((prev) => ({ ...prev, [imageAltFieldName(imageName)]: value }));
    setFieldErrors((prev) => {
      if (!(imageName in prev)) {
        return prev;
      }
      const next = { ...prev };
      delete next[imageName];
      return next;
    });
    dropPersistedFieldErrorAnchor(imageName);
  }

  /**
   * Current alternative text for an image row: the unsaved draft entry over
   * the stored {@code <name>_alt} sibling value (#6263).
   */
  function imageAltFor(imageName: string): string {
    return imageAltCurrentValue(draft, payload?.fields, imageName);
  }

  /**
   * Resolve and cache the preview text for one managed-link row (#8204).
   * Out-of-order responses are dropped by a per-field sequence number. A
   * failed resolve clears the preview; the manual value stays untouched.
   */
  function resolveLinkTarget(name: string, value: string): void {
    const seq = (linkPreviewSeq.current[name] ?? 0) + 1;
    linkPreviewSeq.current[name] = seq;
    const epoch = linkPreviewEpoch.current;
    if ((value ?? "").trim() === "") {
      setLinkPreviews((prev) => withLinkPreview(prev, name, null));
      return;
    }
    void resolveLinkPreview(value).then((resolved) => {
      if (
        linkPreviewEpoch.current !== epoch ||
        linkPreviewSeq.current[name] !== seq
      ) {
        return;
      }
      setLinkPreviews((prev) => withLinkPreview(prev, name, resolved));
    });
  }

  function markBinaryClear(name: string, hadStored: boolean): void {
    if (schemaReadOnlyNames.has(name)) {
      return;
    }
    setPendingFiles((prev) => {
      if (!(name in prev)) {
        return prev;
      }
      const next = { ...prev };
      delete next[name];
      return next;
    });
    setPendingClears((prev) => {
      const next = { ...prev };
      if (hadStored) {
        next[name] = true;
      } else {
        delete next[name];
      }
      return next;
    });
  }

  function requiredErrorsForDraft(): Record<string, string> {
    return {
      ...collectRequiredFieldErrors(
        // Hidden fields (#8204) have no visible control, so a required-blank
        // hidden value must never block Save with nothing the author can see
        // or fix. Server gates still validate the value on the PUT.
        rows
          .filter((row) => row.kind !== "hidden" && !row.ruleHidden)
          .map((row) => ({
            name: row.name,
            kind: row.kind,
            required: row.required,
            value: row.value,
          })),
        pendingFiles,
        message(EDITOR_MSG.FIELD_REQUIRED),
        pendingClears,
      ),
      // Required child columns block Save like scalar required rows (#8300);
      // inert blank new rows are dropped from the save payload and exempt.
      ...collectRequiredChildFieldErrors(
        childTableModels,
        message(EDITOR_MSG.FIELD_REQUIRED),
      ),
    };
  }

  type SaveValidationFailure = {
    errors: Record<string, string>;
    saveKey: string;
    focusFirst: boolean;
  };

  /**
   * First failing save validation in submit order (#5794: extracted from
   * handleSave so each function stays within the complexity budget). Every
   * step still runs (#7821): the banner keeps the first failing step's
   * message key and focus flag, but the error map merges all steps
   * (first-wins per field) so one summary banner names every offending
   * field instead of only the first failing category. All collectors are
   * pure reads over the draft rows, so running the later steps has no
   * save side effects.
   */
  function firstSaveValidationFailure(): SaveValidationFailure | null {
    // Rule-hidden rows (#8341) render an invisible input with no control or
    // error slot: validating them would block Save on an error the author
    // cannot see or fix. Their values still round-trip through the PUT.
    const visibleRows = rows.filter((row) => !row.ruleHidden);
    const invalidDates = collectInvalidDateFieldErrors(
      visibleRows.map((row) => ({
        name: row.name,
        kind: row.kind,
        required: row.required,
        value: row.value,
      })),
      message(EDITOR_MSG.FIELD_INVALID_DATE),
    );
    const steps: ReadonlyArray<{
      collect: () => Record<string, string>;
      saveKey: string;
      focusFirst: boolean;
    }> = [
      {
        collect: () => {
          const missing = requiredErrorsForDraft();
          if (Object.keys(missing).length === 0) {
            return missing;
          }
          return { ...invalidDates, ...missing };
        },
        saveKey: EDITOR_MSG.REQUIRED_SAVE,
        focusFirst: true,
      },
      {
        collect: () => {
          const imageNames = visibleRows
            .filter((row) => row.kind === "image")
            .map((row) => row.name);
          // Blank or whitespace-only alt on a required image refuses the
          // save before the PUT with a named entry on the image row (#6263).
          // Only content types that define the <name>_alt sibling are gated:
          // image fields without an alt slot keep their existing behavior.
          const managed = new Set(
            managedImageAltNames(imageNames, payload?.fields),
          );
          return collectImageAltRequiredFieldErrors(
            visibleRows
              .filter((row) => managed.has(row.name))
              .map((row) => ({
                name: row.name,
                kind: row.kind,
                required: row.required,
              })),
            Object.fromEntries(
              [...managed].map((name) => [name, imageAltFor(name)]),
            ),
            message(EDITOR_MSG.FIELD_REQUIRED),
          );
        },
        saveKey: EDITOR_MSG.REQUIRED_SAVE,
        focusFirst: true,
      },
      {
        collect: () =>
          collectDateNulFieldErrors(
            visibleRows.map((row) => ({
              name: row.name,
              kind: row.kind,
              value: row.value,
            })),
            message(EDITOR_MSG.DATE_NUL)
          ),
        saveKey: EDITOR_MSG.DATE_NUL_SAVE,
        focusFirst: true,
      },
      {
        collect: () =>
          collectDatetimeNulFieldErrors(
            visibleRows.map((row) => ({
              name: row.name,
              kind: row.kind,
              value: row.value,
            })),
            message(EDITOR_MSG.DATETIME_NUL)
          ),
        saveKey: EDITOR_MSG.DATETIME_NUL_SAVE,
        focusFirst: true,
      },
      {
        collect: () =>
          invalidDates,
        saveKey: EDITOR_MSG.INVALID_DATE_SAVE,
        focusFirst: false,
      },
      {
        collect: () =>
          collectUnsafeHtmlFieldErrors(
            visibleRows.map((row) => ({
              name: row.name,
              kind: row.kind,
              value: row.value,
            })),
            message(EDITOR_MSG.HTML_UNSAFE)
          ),
        saveKey: EDITOR_MSG.HTML_INVALID_SAVE,
        focusFirst: true,
      },
      {
        collect: () =>
          collectInvalidLongTextFieldErrors(
            visibleRows.map((row) => ({
              name: row.name,
              kind: row.kind,
              value: row.value,
            })),
            message(EDITOR_MSG.LONGTEXT_INVALID)
          ),
        saveKey: EDITOR_MSG.LONGTEXT_INVALID_SAVE,
        focusFirst: false,
      },
      {
        collect: () =>
          collectInvalidSingleLineTextFieldErrors(
            visibleRows.map((row) => ({
              name: row.name,
              kind: row.kind,
              value: row.value,
            })),
            message(EDITOR_MSG.TEXT_INVALID)
          ),
        saveKey: EDITOR_MSG.TEXT_INVALID_SAVE,
        focusFirst: false,
      },
      {
        collect: () =>
          collectInvalidHtmlFieldErrors(
            visibleRows.map((row) => ({
              name: row.name,
              kind: row.kind,
              value: row.value,
            })),
            message(EDITOR_MSG.HTML_NUL)
          ),
        saveKey: EDITOR_MSG.HTML_INVALID_SAVE,
        focusFirst: true,
      },
      {
        collect: () =>
          collectNumberNulFieldErrors(
            visibleRows.map((row) => ({
              name: row.name,
              kind: row.kind,
              value: row.value,
              numericInteger: row.numericInteger,
              numericMinimum: row.numericMinimum,
              numericMaximum: row.numericMaximum,
            })),
            message(EDITOR_MSG.NUMBER_NUL)
          ),
        saveKey: EDITOR_MSG.NUMBER_NUL_SAVE,
        focusFirst: true,
      },
      {
        collect: () =>
          collectDecimalNulFieldErrors(
            visibleRows.map((row) => ({
              name: row.name,
              kind: row.kind,
              value: row.value,
              numericInteger: row.numericInteger,
              numericMinimum: row.numericMinimum,
              numericMaximum: row.numericMaximum,
            })),
            message(EDITOR_MSG.NUMBER_NUL)
          ),
        saveKey: EDITOR_MSG.NUMBER_NUL_SAVE,
        focusFirst: true,
      },
      {
        collect: () =>
          collectYesNoNulFieldErrors(
            visibleRows.map((row) => ({
              name: row.name,
              kind: row.kind,
              value: row.value,
            })),
            message(EDITOR_MSG.YESNO_NUL)
          ),
        saveKey: EDITOR_MSG.YESNO_NUL_SAVE,
        focusFirst: true,
      },
      {
        collect: () =>
          collectInvalidNumericFieldErrors(
            visibleRows.map((row) => ({
              name: row.name,
              kind: row.kind,
              value: row.value,
              numericInteger: row.numericInteger,
              numericMinimum: row.numericMinimum,
              numericMaximum: row.numericMaximum,
            })),
            message(EDITOR_MSG.NUMBER_INVALID),
            message(EDITOR_MSG.NUMBER_RANGE)
          ),
        saveKey: EDITOR_MSG.NUMBER_INVALID_SAVE,
        focusFirst: true,
      },
      {
        collect: () =>
          collectLinkNulFieldErrors(
            visibleRows.map((row) => ({
              name: row.name,
              kind: row.kind,
              value: row.value,
            })),
            message(EDITOR_MSG.LINK_NUL)
          ),
        saveKey: EDITOR_MSG.LINK_INVALID_SAVE,
        focusFirst: true,
      },
      {
        collect: () =>
          collectInvalidLinkFieldErrors(
            visibleRows.map((row) => ({
              name: row.name,
              kind: row.kind,
              value: row.value,
            })),
            message(EDITOR_MSG.LINK_INVALID)
          ),
        saveKey: EDITOR_MSG.LINK_INVALID_SAVE,
        focusFirst: false,
      },
      {
        collect: () =>
          collectTableNulFieldErrors(
            visibleRows.map((row) => ({
              name: row.name,
              kind: row.kind,
              value: row.value,
            })),
            message(EDITOR_MSG.TABLE_NUL)
          ),
        saveKey: EDITOR_MSG.TABLE_NUL_SAVE,
        focusFirst: true,
      },
      {
        collect: () =>
          collectChildTableNulFieldErrors(
            childTableModels,
            message(EDITOR_MSG.TABLE_NUL),
          ),
        saveKey: EDITOR_MSG.TABLE_NUL_SAVE,
        focusFirst: true,
      },
      {
        collect: () =>
          collectKeywordNulFieldErrors(
            visibleRows.map((row) => ({
              name: row.name,
              kind: row.kind,
              value: row.value,
            })),
            message(EDITOR_MSG.KEYWORD_NUL)
          ),
        saveKey: EDITOR_MSG.KEYWORD_INVALID_SAVE,
        focusFirst: true,
      },
      {
        collect: () =>
          collectFileNulFieldErrors(
            visibleRows.map((row) => ({
              name: row.name,
              kind: row.kind,
              value: row.value,
            })),
            pendingFiles,
            message(EDITOR_MSG.FILE_NUL)
          ),
        saveKey: EDITOR_MSG.FILE_NUL_SAVE,
        focusFirst: true,
      },
      {
        collect: () =>
          collectImageNulFieldErrors(
            visibleRows.map((row) => ({
              name: row.name,
              kind: row.kind,
              value: row.value,
            })),
            pendingFiles,
            message(EDITOR_MSG.IMAGE_NUL)
          ),
        saveKey: EDITOR_MSG.IMAGE_NUL_SAVE,
        focusFirst: true,
      },
      {
        collect: () =>
          collectCommunityNulFieldErrors(
            visibleRows.map((row) => ({
              name: row.name,
              kind: row.kind,
              value: row.value,
            })),
            message(EDITOR_MSG.COMMUNITY_NUL)
          ),
        saveKey: EDITOR_MSG.COMMUNITY_NUL_SAVE,
        focusFirst: true,
      },
      {
        collect: () =>
          collectKeywordOutsideCatalogErrors(
            visibleRows.map((row) => ({
              name: row.name,
              kind: row.kind,
              label: row.label,
              value: row.value,
            })),
            keywordChoicesRef.current,
            keywordOutsideCatalogMessage
          ),
        saveKey: EDITOR_MSG.KEYWORD_INVALID_SAVE,
        focusFirst: true,
      },
      {
        collect: () =>
          collectChoiceNulFieldErrors(
            visibleRows.map((row) => ({
              name: row.name,
              kind: row.kind,
              value: row.value,
            })),
            message(EDITOR_MSG.CHOICE_NUL)
          ),
        saveKey: EDITOR_MSG.CHOICE_INVALID_SAVE,
        focusFirst: true,
      },
      {
        collect: () =>
          collectChoiceOutsideCatalogErrors(
            visibleRows.map((row) => ({
              name: row.name,
              kind: row.kind,
              label: row.label,
              value: row.value,
            })),
            choiceChoicesRef.current,
            (label) =>
              choiceOutsideCatalogMessage(
                (text) => message(EDITOR_MSG.CHOICE_NOT_IN_CATALOG, [text]),
                label,
              )
          ),
        saveKey: EDITOR_MSG.CHOICE_INVALID_SAVE,
        focusFirst: true,
      },
    ];
    let firstFailure: { saveKey: string; focusFirst: boolean } | null = null;
    const mergedErrors: Record<string, string> = {};
    for (const step of steps) {
      const errors = step.collect();
      if (Object.keys(errors).length === 0) {
        continue;
      }
      if (firstFailure == null) {
        firstFailure = { saveKey: step.saveKey, focusFirst: step.focusFirst };
      }
      for (const [name, text] of Object.entries(errors)) {
        if (!(name in mergedErrors)) {
          mergedErrors[name] = text;
        }
      }
    }
    if (firstFailure == null) {
      return null;
    }
    return {
      errors: mergedErrors,
      saveKey: firstFailure.saveKey,
      focusFirst: firstFailure.focusFirst,
    };
  }

  /**
   * Rejects non-image uploads staged on image fields (#5794: extracted
   * from handleSave).
   */
  function hasInvalidImageUpload(imageFieldNames: ReadonlySet<string>): boolean {
    for (const [field, file] of Object.entries(pendingFiles)) {
      if (imageFieldNames.has(field) && !isImageFile(file)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Assembles the fields PUT payload including classic page parity (#5739:
   * filename trim/dot-strip, allowed template stamp) and image alternative
   * text (#6263: one {@code <name>_alt} entry per editable image row through
   * the existing fields path) (#5794: extracted from handleSave).
   */
  function buildSaveSubmitFields(
    source: ItemEditorFields,
    fieldRows: typeof rows = rows,
    templateId: string = pageTemplateId,
    altFor: (imageName: string) => string = imageAltFor,
    saveChildTables: ItemEditorChildTable[] = childTablesForEditorSave(
      childTableModels,
    ),
  ): ItemEditorFields {
    const imageRows = fieldRows.filter(
      (row) => row.kind === "image" && !row.readOnly,
    );
    const altByImage = Object.fromEntries(
      imageRows.map((row) => [row.name, altFor(row.name)]),
    );
    const next: ItemEditorFields = {
      ...source,
      fields: [
        ...fieldsForEditorSave(fieldRows),
        ...imageAltSaveEntries(
          imageRows.map((row) => row.name),
          altByImage,
        ),
      ],
      // Repeatable child rows always serialize from the caller's grid
      // draft, never from the loaded payload (#8202). The 409 retry passes
      // the refreshed server grid here when the author never touched child
      // tables so the retry cannot clobber another author's child rows.
      childTables: saveChildTables,
    };
    if (!isExplorerPageType(source.contentType)) {
      return next;
    }
    // Classic `_saveMetadata` parity (#5739): trim + trailing-dot
    // strip on the filename before submit. The echoed PUT response
    // re-syncs the draft below.
    next.fields = withPageFilenameField(next.fields);
    if (isAllowedPageTemplate(templateId, pageTemplateChoices)) {
      next.fields = withPageTemplateField(next.fields, templateId);
    }
    return next;
  }

  /**
   * Persists a changed page template after the fields PUT (#5794:
   * extracted from handleSave).
   */
  async function syncSavePageTemplate(
    itemId: string,
    contentType: string,
  ): Promise<void> {
    if (!isExplorerPageType(contentType)) {
      return;
    }
    if (!isAllowedPageTemplate(pageTemplateId, pageTemplateChoices)) {
      return;
    }
    if (pageTemplateId === pageTemplateBaseline) {
      return;
    }
    await changeTemplate(itemId, pageTemplateId);
    setPageTemplateBaseline(pageTemplateId);
  }

  /**
   * Uploads staged binaries after the fields PUT (#5794: extracted from
   * handleSave). Returns true when the caller must stop (a failure banner
   * was already surfaced); rethrows unmapped errors for the generic
   * save-failure path.
   */
  async function uploadPendingSaveBinaries(
    itemId: string,
    imageFieldNames: ReadonlySet<string>,
  ): Promise<boolean> {
    try {
      for (const [field, file] of Object.entries(pendingFiles)) {
        await uploadBinary(itemId, field, file);
      }
    } catch (binErr) {
      if (isSessionRedirectError(binErr)) {
        return true;
      }
      const mapping = BINARY_UPLOAD_SAVE_KEYS[editorBinaryErrorReason(binErr)];
      if (mapping == null) {
        throw binErr;
      }
      const imageUpload = Object.keys(pendingFiles).some((name) =>
        imageFieldNames.has(name),
      );
      setFieldErrors({});
      setSaveErrorKey(imageUpload ? mapping.image : mapping.file);
      setSaveErrorDetail("");
      return true;
    }
    return false;
  }

  /**
   * Clears binaries staged for removal (#5794: extracted from handleSave).
   * Same true-means-stop contract as uploadPendingSaveBinaries.
   */
  async function clearPendingSaveBinaries(itemId: string): Promise<boolean> {
    for (const field of Object.keys(pendingClears)) {
      if (pendingFiles[field]) {
        continue;
      }
      try {
        await clearBinary(itemId, field);
      } catch (binErr) {
        if (isSessionRedirectError(binErr)) {
          return true;
        }
        const binaryReason = editorBinaryErrorReason(binErr);
        if (binaryReason === "forbidden" || binaryReason === "badRequest") {
          const errors = {
            [field]:
              message(
                binaryReason === "forbidden"
                  ? EDITOR_MSG.FILE_CLEAR_FORBIDDEN
                  : EDITOR_MSG.FILE_CLEAR_BAD_REQUEST,
              ) + ` (${field})`,
          };
          if (binaryReason === "badRequest") {
            queueFocusFirstInvalid(errors);
          }
          setFieldErrors(errors);
          persistFieldErrorAnchors(errors);
          setSaveErrorKey(null);
          setSaveErrorDetail("");
          return true;
        }
        throw binErr;
      }
    }
    return false;
  }

  /**
   * Re-reads the item after a successful save so the draft reflects stored
   * values; a stale refresh keeps the truthful saved indicator and raises
   * the save-region retry notice instead (#5768, #5794: extracted from
   * handleSave). Returns whether the refresh left the form clean — Save
   * &amp; close (#7523) must not navigate while the reload error is showing.
   */
  async function refreshPayloadAfterSave(itemId: string): Promise<boolean> {
    try {
      const refreshed = await loadFields(itemId);
      setPayload(refreshed);
      syncChildDraft(refreshed);
      setDraft(
        Object.fromEntries(
          refreshed.fields.map((f) => [f.name, fieldValueAsString(f.value)]),
        ),
      );
      setSaveReloadErrorKey(null);
      setSaveReloadErrorDetail("");
      return true;
    } catch (reloadErr) {
      if (isSessionRedirectError(reloadErr)) {
        return false;
      }
      // The PUT already succeeded: keep the saved indicator truthful and
      // surface the stale refresh on the save status region with Retry
      // semantics instead of silently showing unrefreshed values.
      setSaveReloadErrorKey(EDITOR_MSG.SAVE_RELOAD_FAILED);
      setSaveReloadErrorDetail(formatApiError(reloadErr, ""));
      return false;
    }
  }

  /**
   * Surfaces a fields-PUT failure: stale-revision banner, then the first
   * per-kind rule matching the server error (#5794: extracted from
   * handleSave; the rule table replaces nine near-identical inline
   * blocks).
   */
  function applySaveFailure(err: unknown): void {
    if (editorSaveErrorReason(err) === "stale") {
      setFieldErrors({});
      // The stale banner replaces the field summary (#7877): drop the
      // persisted anchors too, or a reload would resurrect the obsolete
      // validation summary from the prior blocked save.
      clearPersistedFieldErrorAnchors();
      // A stale revision also invalidates pending async checks (#7960).
      cancelPendingAsyncValidation();
      setSaveErrorKey(EDITOR_MSG.SAVE_STALE);
      setSaveErrorDetail("");
      return;
    }
    const fallback = message(EDITOR_MSG.SAVE_FAILED);
    const mapped = mapSaveApiErrorToFieldErrors(
      err,
      rows.map((row) => row.name),
      fallback,
    );
    const saveReason = editorSaveErrorReason(err);
    let saveKey: string = EDITOR_MSG.SAVE_FAILED;
    for (const rule of SAVE_FAILURE_KIND_RULES) {
      if (!rule.statuses.includes(saveReason)) {
        continue;
      }
      const names = rows
        .filter((row) => rule.kinds.includes(row.kind))
        .map((row) => row.name);
      const named = Object.keys(mapped.fieldErrors).some((name) =>
        names.includes(name),
      );
      const single =
        Object.keys(mapped.fieldErrors).length === 0 && names.length === 1;
      if (!named && !single) {
        continue;
      }
      if (single) {
        mapped.fieldErrors[names[0]] = message(
          saveFailureMessageKey(saveReason, rule),
        );
      }
      saveKey = saveFailureMessageKey(saveReason, rule);
      break;
    }
    if (
      saveReason === "badRequest" &&
      Object.keys(mapped.fieldErrors).length > 0
    ) {
      queueFocusFirstInvalid(mapped.fieldErrors);
    }
    setFieldErrors(mapped.fieldErrors);
    persistFieldErrorAnchors(mapped.fieldErrors);
    setSaveErrorKey(saveKey);
    setSaveErrorDetail(mapped.banner === fallback ? "" : mapped.banner);
  }

  /**
   * Commits a fields PUT through the shared post-PUT path: page-template
   * sync, staged binaries, draft/payload resync, and the post-save reload
   * (#7586, parent #4532: extracted from handleSave so the stale-revision
   * retry reuses the same commit path instead of duplicating it).
   */
  async function completeFieldsSave(
    itemId: string,
    next: ItemEditorFields,
    imageFieldNames: ReadonlySet<string>,
  ): Promise<boolean> {
    const savedPayload = await saveFields(itemId, next);
    await syncSavePageTemplate(itemId, next.contentType);
    if (await uploadPendingSaveBinaries(itemId, imageFieldNames)) {
      return false;
    }
    if (await clearPendingSaveBinaries(itemId)) {
      return false;
    }
    const replacedBinary =
      Object.keys(pendingFiles).length + Object.keys(pendingClears).length > 0;
    setPendingFiles({});
    setPendingClears({});
    if (replacedBinary) {
      setBinaryEpoch((epoch) => epoch + 1);
    }
    setPayload(savedPayload);
    syncChildDraft(savedPayload);
    setDraft(
      Object.fromEntries(
        savedPayload.fields.map((f) => [f.name, fieldValueAsString(f.value)]),
      ),
    );
    clearAutosavedEditorDraft(browserAutosaveStorage(), itemId);
    clearPersistedFieldErrorAnchors();
    // Stored values replaced the draft: pending async checks describe the
    // pre-save draft and must not write afterwards (#7960).
    cancelPendingAsyncValidation();
    setAutosaveNotice(null);
    setAutosaveDiscardConfirm(false);
    setAutosaveDiscarded(false);
    setSaved(true);
    return await refreshPayloadAfterSave(itemId);
  }

  /**
   * Retries a stale-revision (HTTP 409) fields save (#7586, parent #4532).
   * Reloads the latest server fields, keeps exactly the fields the author
   * edited, and lets untouched fields — text values, image alternative
   * text, and the page template selection — take the fresh values so a
   * concurrent edit elsewhere is not clobbered. The retry re-issues the
   * same validation gates and fields PUT commit path as Save. A repeated
   * 409 — or any other failure — re-surfaces through applySaveFailure and
   * is never a false success.
   */
  async function handleRetryStaleSave(): Promise<void> {
    // A stale-revision retry is still a fields PUT: it stays blocked while
    // the post-schedule refresh is in flight or failed (#9212), so it can
    // never submit the pre-refresh revision token.
    if (
      contentId == null ||
      payload == null ||
      !canEdit ||
      postScheduleRefreshBusy ||
      scheduleRefreshError != null ||
      pageTemplateLookupBusy
    ) {
      return;
    }
    const stalePayload = payload;
    const itemId = String(contentId);
    setSaveErrorKey(null);
    setSaveErrorDetail("");
    setSaving(true);
    // A retry owns validation from here (#8373): drop a queued focus pass
    // restored from stale error anchors so a clean retry never steals focus
    // from the field the author is editing.
    focusInvalidRef.current = null;
    // Same save-owns-validation contract as handleSave (#7960).
    cancelPendingAsyncValidation();
    const validationFailure = firstSaveValidationFailure();
    if (validationFailure != null) {
      if (validationFailure.focusFirst) {
        queueFocusFirstInvalid(validationFailure.errors);
      }
      setFieldErrors(validationFailure.errors);
      persistFieldErrorAnchors(validationFailure.errors);
      setSaveErrorKey(validationFailure.saveKey);
      setSaving(false);
      return;
    }
    setFieldErrors({});
    try {
      const refreshed = await loadFields(itemId);
      const editedNames = new Set(
        stalePayload.fields
          .filter(
            (field) =>
              Object.prototype.hasOwnProperty.call(draft, field.name) &&
              draft[field.name] !== fieldValueAsString(field.value),
          )
          .map((field) => field.name),
      );
      const refreshedByName = new Map(
        refreshed.fields.map((field) => [
          field.name,
          fieldValueAsString(field.value),
        ]),
      );
      // Schema-injected rows (rendered from the content-type schema but
      // absent from the loaded fields) never appear in stalePayload.fields:
      // a non-blank draft entry for such a name is an author edit and must
      // be kept, or the retry would silently discard it.
      const staleNames = new Set(stalePayload.fields.map((field) => field.name));
      for (const [name, value] of Object.entries(draft)) {
        if (!staleNames.has(name) && value !== "") {
          editedNames.add(name);
        }
      }
      const submitRows = rows.map((row) =>
        editedNames.has(row.name)
          ? row
          : { ...row, value: refreshedByName.get(row.name) ?? row.value },
      );
      const merged: ItemEditorFields = {
        ...refreshed,
        fields: refreshed.fields.map((field) =>
          editedNames.has(field.name) && draft[field.name] !== undefined
            ? { ...field, value: draft[field.name] }
            : field,
        ),
        // An untouched child grid retries from the refreshed server grid:
        // resubmitting the stale draft would delete or clobber another
        // author's child rows made after this editor loaded (#8202). Only
        // an edited grid resubmits the author's draft. A refreshed payload
        // without child tables submits none, which the server apply treats
        // as a no-op rather than a delete.
        childTables: childDraftIsDirty(stalePayload.childTables, childTables)
          ? childTablesForEditorSave(childTableModels)
          : (refreshed.childTables ?? []),
      };
      const imageFieldNames = new Set(
        submitRows
          .filter((row) => row.kind === "image")
          .map((row) => row.name),
      );
      if (hasInvalidImageUpload(imageFieldNames)) {
        setSaveErrorKey(EDITOR_MSG.IMAGE_BAD_REQUEST);
        setSaveErrorDetail("");
        return;
      }
      // Untouched alternative text takes the refreshed sibling value. Only
      // an author edit — a draft entry that differs from the stale stored
      // value — wins, because the draft also carries initialized (unedited)
      // entries that must not shadow the reload.
      const retryAltFor = (imageName: string): string => {
        const altName = imageAltFieldName(imageName);
        if (
          Object.prototype.hasOwnProperty.call(draft, altName) &&
          String(draft[altName] ?? "") !==
            imageAltStoredValue(stalePayload.fields, imageName)
        ) {
          return String(draft[altName] ?? "");
        }
        return imageAltStoredValue(merged.fields, imageName);
      };
      // An untouched template selection follows the refreshed server
      // template; an author-changed selection wins and still flows through
      // the template change path in completeFieldsSave.
      const templateUntouched = pageTemplateId === pageTemplateBaseline;
      const retryTemplateId =
        templateUntouched && isExplorerPageType(refreshed.contentType)
          ? resolvePageTemplateSelection(
              pageTemplateIdFromFields(refreshed.fields),
              pageTemplateChoices,
            )
          : pageTemplateId;
      if (templateUntouched && retryTemplateId !== pageTemplateId) {
        setPageTemplateId(retryTemplateId);
        setPageTemplateBaseline(retryTemplateId);
      }
      const next = buildSaveSubmitFields(
        merged,
        submitRows,
        retryTemplateId,
        retryAltFor,
        merged.childTables ?? [],
      );
      await completeFieldsSave(itemId, next, imageFieldNames);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      applySaveFailure(err);
    } finally {
      setSaving(false);
    }
  }

  /**
   * Persist the draft through the fields PUT (#4645). Returns whether the
   * save completed: validation failures, binary-upload failures, PUT
   * failures, and post-save reload failures all return false and leave
   * the field-error summary on the item. Save &amp; close (#7523) and the
   * unsaved-changes dialog navigate only on true.
   */
  async function handleSave(): Promise<boolean> {
    // Blocked while the post-schedule workflow/revision refresh is in flight
    // or failed (#9212): submitting now would PUT the stale revision token
    // that the auto-approve check-in may have advanced, losing this draft
    // on the 409 path. The schedule-refresh retry unblocks the save.
    if (
      contentId == null ||
      payload == null ||
      postScheduleRefreshBusy ||
      scheduleRefreshError != null ||
      pageTemplateLookupBusy
    ) {
      return false;
    }
    setSaving(true);
    setSaved(false);
    setSaveErrorKey(null);
    setSaveErrorDetail("");
    setSaveReloadErrorKey(null);
    setSaveReloadErrorDetail("");
    // A save owns validation from here (#8373): a focus pass queued while
    // restored error anchors were loading must not fire after a clean save
    // and pull focus off the field the author is working in.
    focusInvalidRef.current = null;
    // A save owns validation from here: drop pending async checks so a late
    // response cannot clobber the save-time errors below (#7960).
    cancelPendingAsyncValidation();
    const validationFailure = firstSaveValidationFailure();
    if (validationFailure != null) {
      if (validationFailure.focusFirst) {
        queueFocusFirstInvalid(validationFailure.errors);
      }
      setFieldErrors(validationFailure.errors);
      persistFieldErrorAnchors(validationFailure.errors);
      setSaveErrorKey(validationFailure.saveKey);
      setSaving(false);
      return false;
    }
    setFieldErrors({});
    const imageFieldNames = new Set(
      rows.filter((row) => row.kind === "image").map((row) => row.name),
    );
    if (hasInvalidImageUpload(imageFieldNames)) {
      setSaveErrorKey(EDITOR_MSG.IMAGE_BAD_REQUEST);
      setSaveErrorDetail("");
      setSaving(false);
      return false;
    }
    try {
      const itemId = String(contentId);
      const next = buildSaveSubmitFields(payload);
      return await completeFieldsSave(itemId, next, imageFieldNames);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return false;
      }
      applySaveFailure(err);
      return false;
    } finally {
      setSaving(false);
    }
  }

  /**
   * Save &amp; close / return-to-list (#7523, parent #4532). Persists the
   * draft through the same fields PUT as Save, then navigates back to the
   * invoking Explorer/list route (the same route Open folder resolves). A
   * clean form skips the PUT and navigates at once; a failed or
   * save-blocked attempt stays on the item with the field-error summary
   * and never navigates.
   */
  async function handleSaveAndClose(): Promise<void> {
    if (contentId == null || payload == null) {
      return;
    }
    const before = takeGuardSnapshot();
    if (!draftIsClean()) {
      const saved = await handleSave();
      if (!saved) {
        return;
      }
    }
    setFolderBusy(true);
    setFolderErrorKey(null);
    setFolderErrorDetail("");
    try {
      const located = await loadItemLocation(String(contentId));
      const href = explorerRouteForItemPath(located?.path);
      if (!href) {
        setFolderErrorKey(EDITOR_MSG.OPEN_FOLDER_NONE);
        return;
      }
      navigateAfterLookup(href, before);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      const notice = openFolderNotice(err);
      const errorKey = folderErrorKeyFor(notice);
      setFolderErrorKey(errorKey);
      setFolderErrorDetail(formatApiError(err, message(errorKey)));
    } finally {
      setFolderBusy(false);
    }
  }

  /**
   * Re-runs the post-save reload for the same contentId after a save whose
   * refresh failed (#5768). Never re-sends the fields PUT; a repeated
   * failure keeps the save-region notice and the truthful saved indicator.
   */
  async function handleRetrySaveReload(): Promise<void> {
    if (contentId == null) {
      return;
    }
    const itemId = String(contentId);
    try {
      const refreshed = await loadFields(itemId);
      setPayload(refreshed);
      syncChildDraft(refreshed);
      setDraft(
        Object.fromEntries(
          refreshed.fields.map((f) => [f.name, fieldValueAsString(f.value)]),
        ),
      );
      setSaveReloadErrorKey(null);
      setSaveReloadErrorDetail("");
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      setSaveReloadErrorKey(EDITOR_MSG.SAVE_RELOAD_FAILED);
      setSaveReloadErrorDetail(formatApiError(err, ""));
    }
  }

  /**
   * Loads workflow transitions + choices for the same contentId (#5769).
   * Either load throwing surfaces the panel-level load notice with retry
   * instead of a silent empty trigger list; both succeeding clears the
   * notice and renders the triggers.
   */
  async function loadWorkflowPanel(
    itemId: string,
    isCancelled?: () => boolean,
  ): Promise<void> {
    const alive = (): boolean => !(isCancelled?.() ?? false);
    let failed = false;
    try {
      const trans = await loadTransitions(itemId);
      if (alive()) {
        setWorkflowTriggers(
          uniqueTransitionTriggers(trans.transitionTriggers),
        );
        setWorkflowState(trans.stateName ?? "");
        setServerCommentRequiredTriggers(
          trans.commentRequiredTriggers == null
            ? null
            : uniqueTransitionTriggers(trans.commentRequiredTriggers),
        );
        setAssigneeRequiredTriggers(
          uniqueTransitionTriggers(trans.assigneeRequiredTriggers),
        );
        if (trans.workflowId) {
          setCurrentWorkflowId(trans.workflowId);
        }
      }
    } catch (err) {
      failed = true;
      if (alive()) {
        setWorkflowTriggers([]);
        setWorkflowState("");
        setServerCommentRequiredTriggers(null);
        setAssigneeRequiredTriggers([]);
        setWorkflowLoadErrorKey(EDITOR_MSG.WORKFLOW_LOAD_FAILED);
        setWorkflowLoadErrorDetail(formatApiError(err, ""));
      }
    }
    try {
      const catalog = await loadWorkflowChoices(itemId);
      if (alive()) {
        setWorkflowChoices(catalog.choices ?? []);
        const current = catalog.currentWorkflowId ?? "";
        if (current) {
          setCurrentWorkflowId(current);
        }
        setSelectedWorkflowId("");
      }
    } catch (err) {
      failed = true;
      if (alive()) {
        setWorkflowChoices([]);
        setWorkflowLoadErrorKey(EDITOR_MSG.WORKFLOW_LOAD_FAILED);
        setWorkflowLoadErrorDetail(formatApiError(err, ""));
      }
    }
    if (!failed && alive()) {
      setWorkflowLoadErrorKey(null);
      setWorkflowLoadErrorDetail("");
    }
  }

  /**
   * Re-runs the workflow transition load for the same contentId after a
   * panel load failure (#5769). Success renders the triggers; a repeated
   * failure keeps the notice without claiming a load.
   */
  async function handleRetryWorkflowLoad(): Promise<void> {
    if (contentId == null) {
      return;
    }
    await loadWorkflowPanel(String(contentId));
  }

  function workflowErrorFor(reason: string): string {
    if (reason === "unauthorized") {
      return EDITOR_MSG.WORKFLOW_UNAUTHORIZED;
    }
    if (reason === "comment") {
      return EDITOR_MSG.WORKFLOW_COMMENT_REQUIRED;
    }
    if (reason === "nul") {
      return EDITOR_MSG.WORKFLOW_COMMENT_NUL;
    }
    if (reason === "assignees") {
      return EDITOR_MSG.WORKFLOW_ASSIGNEES_REQUIRED;
    }
    return EDITOR_MSG.WORKFLOW_FAILED;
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
    return EDITOR_MSG.WORKFLOW_FAILED;
  }

  /**
   * True when the visible workflow error is a comment-gate failure (#6931).
   * Only those errors mark the panel comment box invalid; transport and
   * allowlist failures leave it unmarked.
   */
  function isCommentGateError(key: string | null | undefined): boolean {
    return (
      key === EDITOR_MSG.WORKFLOW_COMMENT_REQUIRED ||
      key === EDITOR_MSG.WORKFLOW_COMMENT_NUL
    );
  }

  function addWorkflowAssignee(): void {
    const next = normalizeAdhocAssignees([
      ...workflowAssignees,
      workflowAssigneeDraft,
    ]);
    setWorkflowAssignees(next);
    setWorkflowAssigneeDraft("");
  }

  /**
   * Load the item's current delegation (#7811). Success replaces both the
   * loaded list and the editable draft so the section always edits from
   * persisted names; a failure keeps the previous lists and shows the load
   * notice with retry instead of a silent "nobody assigned" row.
   */
  async function loadDelegation(
    itemId: string,
    isCancelled?: () => boolean,
    /**
     * Best-effort refresh after a successful write (#7811): the persisted
     * POST names are already shown, so a reload failure keeps them instead
     * of raising the load notice. A delegating author may lose read access
     * with the write itself, making the reload 403 while the save succeeded.
     */
    quietReload = false,
  ): Promise<void> {
    const alive = (): boolean => !(isCancelled?.() ?? false);
    const gen = delegationGenRef.current + 1;
    delegationGenRef.current = gen;
    const currentGen = (): boolean =>
      gen === delegationGenRef.current && delegationItemRef.current === itemId;
    if (alive()) {
      setDelegationLoading(true);
    }
    try {
      const current = await loadAssignees(itemId);
      if (!currentGen()) {
        return;
      }
      if (alive()) {
        setDelegationCurrent([...current.assignees]);
        setDelegationDraft([...current.assignees]);
        setDelegationLoadFailed(false);
      }
    } catch {
      if (!currentGen()) {
        return;
      }
      if (alive() && !quietReload) {
        setDelegationLoadFailed(true);
      }
    } finally {
      if (currentGen() && alive()) {
        setDelegationLoading(false);
      }
    }
  }

  /**
   * Retry the delegation load for the same contentId. Success renders the
   * loaded names; a repeated failure keeps the notice.
   */
  async function handleRetryDelegationLoad(): Promise<void> {
    if (contentId == null) {
      return;
    }
    await loadDelegation(String(contentId));
  }

  /**
   * Header delegation toggle (#7811, mirrors the workflow-history toggle).
   * Closing keeps the staged draft; reopening reloads the persisted names.
   */
  async function handleDelegationOpen(): Promise<void> {
    if (contentId == null || !canEdit) {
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

  function delegationHttpErrorKey(
    status: number | undefined,
  ): string {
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

  /**
   * Save the delegation draft (#7811). The gate stops view/promote, NUL
   * names, and unchanged drafts before any request. Success clears the
   * notice state, then reloads the delegation from the server so the
   * section shows persisted names. HTTP 400/403/409 keep the draft and show
   * the mapped error — never the saved notice.
   */
  async function handleSaveDelegation(): Promise<void> {
    if (contentId == null || delegationBusy || delegationLoading) {
      return;
    }
    const gate = canSaveDelegation({
      mode,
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
      // Reload from the server so the section shows persisted names even
      // when another change lands between the write and the render. The
      // reload is best-effort: the POST names are already shown with the
      // saved notice, so a reload failure (including a 403 after delegating
      // away your own assignment) keeps them instead of raising the load
      // notice. A reload failure after a transition is likewise silent.
      await loadDelegation(itemId, undefined, true);
    } catch (err) {
      // A rejection that lands after navigating away belongs to the previous
      // item: leave the new item's panel untouched (busy still resets below).
      if (delegationItemRef.current !== itemId) {
        return;
      }
      if (!isSessionRedirectError(err)) {
        const status = isApiError(err) ? err.status : undefined;
        setDelegationErrorDetail(formatApiError(err, message(EDITOR_MSG.DELEGATION_FAILED)));
        setDelegationErrorKey(delegationHttpErrorKey(status));
      }
    } finally {
      setDelegationBusy(false);
    }
  }

  /**
   * Comment-required triggers actually enforced (#5828): the test-seam
   * override (or the built-in reject-style list) extended with the loaded
   * server-driven `getTransitions` `commentRequiredTriggers` list. The panel
   * marking and both transition gates share this value.
   */
  const effectiveCommentRequiredTriggers = resolveCommentRequiredTriggers(
    commentRequiredTriggers,
    serverCommentRequiredTriggers,
  );

  /**
   * Reload {@code getTransitions} lists after a successful transition. The
   * panel run and the quick Approve/Reject bar (#6483) share this so both
   * surfaces show the post-transition triggers and state.
   */
  async function reloadWorkflowLists(itemId: string): Promise<void> {
    const trans = await loadTransitions(itemId);
    setWorkflowTriggers(uniqueTransitionTriggers(trans.transitionTriggers));
    setWorkflowState(trans.stateName ?? "");
    setServerCommentRequiredTriggers(
      trans.commentRequiredTriggers == null
        ? null
        : uniqueTransitionTriggers(trans.commentRequiredTriggers),
    );
    setAssigneeRequiredTriggers(
      uniqueTransitionTriggers(trans.assigneeRequiredTriggers),
    );
    // Transitions demonstrably load now; drop any earlier panel notice.
    setWorkflowLoadErrorKey(null);
    setWorkflowLoadErrorDetail("");
    // A transition may itself change the delegation (adhoc assignees), so an
    // open delegation section reloads from the server too. A closed section
    // stays unloaded — opening it later loads the persisted names. Best-effort
    // like the post-save reload: the transition notice already names the new
    // assignees, so a reload failure stays silent instead of masking it.
    if (delegationOpen) {
      await loadDelegation(itemId, undefined, true);
    }
  }

  async function runEditorTransition(
    trigger: string,
    assignees: readonly string[],
  ): Promise<boolean> {
    if (contentId == null) {
      return false;
    }
    if (workflowCommentContainsNul(workflowComment)) {
      setWorkflowDone(false);
      setWorkflowErrorDetail("");
      setWorkflowErrorKey(EDITOR_MSG.WORKFLOW_COMMENT_NUL);
      return false;
    }
    // A new run clears any earlier completion state (#7134).
    setWorkflowBusy(true);
    setWorkflowDone(false);
    setWorkflowDoneFocusPending(false);
    setWorkflowDelegatedTo([]);
    setWorkflowChanged(false);
    setWorkflowErrorKey(null);
    setWorkflowErrorDetail("");
    const itemId = String(contentId);
    const comment = workflowComment.trim();
    const names = normalizeAdhocAssignees(assignees);
    const commentArg = comment.length > 0 ? comment : undefined;
    try {
      if (names.length > 0) {
        await runTransition(itemId, trigger, commentArg, names);
      } else {
        await runTransition(itemId, trigger, commentArg);
      }
      setWorkflowComment("");
      if (!readOnly) {
        try {
          await checkout(itemId);
        } catch {
          // Transition already succeeded; stay on the host without a second checkout.
        }
        await reloadWorkflowLists(itemId);
      }
      setWorkflowDone(true);
      setWorkflowDelegatedTo(names);
      // Defer the completion focus to the effect below (#7134): the
      // assignee dialog's opener-restore layout effect would overwrite a
      // direct move when the dialog closes after this returns.
      setWorkflowDoneFocusPending(true);
      return true;
    } catch (err) {
      if (!isSessionRedirectError(err)) {
        const status = isApiError(err) ? err.status : undefined;
        setWorkflowErrorDetail(formatApiError(err, message(EDITOR_MSG.WORKFLOW_FAILED)));
        setWorkflowErrorKey(workflowHttpErrorKey(status));
      }
      return false;
    } finally {
      setWorkflowBusy(false);
    }
  }

  async function handleTransition(trigger: string): Promise<void> {
    // A transition mutates workflow state + revision server-side; running
    // one while the post-schedule refresh is pending would let that refresh
    // overwrite the newer state with its older reads (#9212 Codex P2
    // round 5). The panel is busy-disabled in this window; guard here too.
    if (contentId == null || workflowAssigneeDialog || postScheduleRefreshBusy) {
      return;
    }
    const gate = canRunEditorTransition({
      mode,
      trigger,
      allowed: workflowTriggers,
      comment: workflowComment,
      commentRequiredTriggers: effectiveCommentRequiredTriggers,
    });
    if (!gate.ok) {
      setWorkflowDone(false);
      setWorkflowErrorDetail("");
      setWorkflowErrorKey(workflowErrorFor(gate.reason));
      if (gate.reason === "comment" || gate.reason === "nul") {
        // No dialog is open on this path (guarded above), so focusing the
        // panel comment box is safe. handleAssigneeConfirm deliberately
        // skips this: its modal stays open above the panel.
        focusWorkflowComment();
      }
      return;
    }
    const step = editorAssigneeStep({
      requiresAssignees: triggerRequiresAssignees(trigger, assigneeRequiredTriggers),
      assignees: workflowAssignees,
    });
    if (step.action === "confirm") {
      setWorkflowDone(false);
      setWorkflowErrorKey(null);
      setWorkflowErrorDetail("");
      setWorkflowAssigneeDialog(trigger);
      return;
    }
    const ok = await runEditorTransition(trigger, step.assignees);
    if (ok) {
      setWorkflowAssignees([]);
      setWorkflowAssigneeDraft("");
    }
  }

  async function handleAssigneeConfirm(): Promise<void> {
    const trigger = workflowAssigneeDialog;
    if (!trigger || workflowBusy || postScheduleRefreshBusy) {
      return;
    }
    const gate = canRunEditorTransition({
      mode,
      trigger,
      allowed: workflowTriggers,
      comment: workflowComment,
      commentRequiredTriggers: effectiveCommentRequiredTriggers,
    });
    if (!gate.ok) {
      setWorkflowDone(false);
      setWorkflowErrorDetail("");
      setWorkflowErrorKey(workflowErrorFor(gate.reason));
      return;
    }
    const confirmed = confirmEditorAssignees(workflowAssignees);
    if (!confirmed.ok) {
      setWorkflowDone(false);
      setWorkflowErrorDetail("");
      setWorkflowErrorKey(workflowErrorFor(confirmed.reason));
      return;
    }
    const ok = await runEditorTransition(trigger, confirmed.assignees);
    if (ok) {
      setWorkflowAssigneeDialog(null);
      setWorkflowAssignees([]);
      setWorkflowAssigneeDraft("");
    }
  }

  function handleAssigneeCancel(): void {
    if (workflowBusy) {
      return;
    }
    const trigger = workflowAssigneeDialog;
    setWorkflowAssigneeDialog(null);
    if (
      trigger != null &&
      triggerRequiresComment(trigger, effectiveCommentRequiredTriggers) &&
      (workflowComment.trim().length === 0 ||
        workflowCommentContainsNul(workflowComment))
    ) {
      // Comment-gate failure outlives the modal (#6632): keep the message
      // on the panel (it was suppressed while the dialog was open). The
      // close effect below lands focus where the fix happens.
      setWorkflowDone(false);
      setWorkflowErrorDetail("");
      setWorkflowErrorKey(
        workflowErrorFor(
          workflowCommentContainsNul(workflowComment) ? "nul" : "comment",
        ),
      );
      setAssigneeCancelFocus({ kind: "comment" });
      return;
    }
    setWorkflowErrorKey(null);
    setWorkflowErrorDetail("");
    // Return focus to the trigger that opened the dialog (#6632). The
    // close effect runs after the panel re-enables.
    setAssigneeCancelFocus(
      trigger != null ? { kind: "trigger", trigger } : null,
    );
  }

  /**
   * Assignee-dialog close focus (#6632). Runs after the close re-renders
   * with the panel re-enabled (controls stay disabled while the modal is
   * open): the comment box for a comment-gate failure, otherwise the
   * trigger button that opened the dialog.
   */
  useEffect(() => {
    if (assigneeCancelFocus == null || workflowAssigneeDialog != null) {
      return;
    }
    if (assigneeCancelFocus.kind === "comment") {
      focusWorkflowComment();
    } else {
      focusWorkflowTrigger(assigneeCancelFocus.trigger);
    }
    setAssigneeCancelFocus(null);
  }, [assigneeCancelFocus, workflowAssigneeDialog]);

  /**
   * Land on the announced transition result after a user-initiated run
   * completes (#7134). Passive, so it runs after the assignee dialog's
   * opener-restore layout effect on close; held while that dialog is
   * still open. Intent is rechecked here — not at run start — so tabbing
   * elsewhere mid-run is never yanked back. HTTP failures keep the
   * existing role=alert error path without a focus move.
   */
  useEffect(() => {
    if (!workflowDoneFocusPending || workflowAssigneeDialog != null) {
      return;
    }
    setWorkflowDoneFocusPending(false);
    if (
      typeof document !== "undefined" &&
      (document.activeElement === document.body || isTransitionFocusInside())
    ) {
      focusWorkflowDone();
    }
  }, [workflowDoneFocusPending, workflowAssigneeDialog]);

  /**
   * Quick Approve/Reject action bar (#6483). Opens the comment confirm for
   * the resolved allowlisted trigger instead of scrolling to the panel.
   */
  function handleOpenApproveReject(
    action: EditorApproveRejectAction,
    trigger: string,
  ): void {
    if (
      contentId == null ||
      mode !== "edit" ||
      approveRejectBusy ||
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

  /**
   * Quick-bar confirm (#6483). Gates and error text mirror the panel run
   * (comment-required, NUL, 400/403/409 named, never success on failure),
   * but notices stay on the quick dialog so the panel is untouched. An
   * assignee-gated trigger carries the typed comment into the panel flow
   * and reuses the existing assignee confirm instead of running here.
   */
  async function handleConfirmApproveReject(): Promise<void> {
    const current = approveReject;
    if (
      contentId == null ||
      current == null ||
      approveRejectBusy ||
      postScheduleRefreshBusy ||
      mode !== "edit"
    ) {
      return;
    }
    const gate = canRunEditorTransition({
      mode,
      trigger: current.trigger,
      allowed: workflowTriggers,
      comment: approveRejectComment,
      commentRequiredTriggers: effectiveCommentRequiredTriggers,
    });
    if (!gate.ok) {
      setApproveRejectDone(null);
      setApproveRejectError(message(workflowErrorFor(gate.reason)));
      return;
    }
    if (triggerRequiresAssignees(current.trigger, assigneeRequiredTriggers)) {
      setWorkflowComment(approveRejectComment);
      setApproveReject(null);
      setApproveRejectComment("");
      setApproveRejectError(null);
      setWorkflowDone(false);
      setWorkflowErrorKey(null);
      setWorkflowErrorDetail("");
      setWorkflowAssigneeDialog(current.trigger);
      return;
    }
    const itemId = String(contentId);
    const comment = approveRejectComment.trim();
    setApproveRejectBusy(true);
    setApproveRejectDone(null);
    setApproveRejectError(null);
    try {
      await runTransition(
        itemId,
        current.trigger,
        comment.length > 0 ? comment : undefined,
      );
      if (!readOnly) {
        try {
          await checkout(itemId);
        } catch {
          // Transition already succeeded; stay on the host.
        }
        await reloadWorkflowLists(itemId);
      }
      setApproveReject(null);
      setApproveRejectComment("");
      setApproveRejectDone(current.action);
    } catch (err) {
      if (!isSessionRedirectError(err)) {
        const status = isApiError(err) ? err.status : undefined;
        setApproveRejectError(
          `${message(workflowHttpErrorKey(status))} ${formatApiError(
            err,
            message(EDITOR_MSG.WORKFLOW_FAILED),
          )}`.trim(),
        );
      }
    } finally {
      setApproveRejectBusy(false);
    }
  }

  function workflowChangeErrorFor(reason: string): string {
    if (reason === "blank") {
      return EDITOR_MSG.WORKFLOW_CHANGE_EMPTY;
    }
    if (reason === "unchanged") {
      return EDITOR_MSG.WORKFLOW_CHANGE_UNCHANGED;
    }
    if (reason === "forbidden") {
      return EDITOR_MSG.WORKFLOW_CHANGE_FORBIDDEN;
    }
    return EDITOR_MSG.WORKFLOW_CHANGE_FAILED;
  }

  async function handleChangeWorkflow(): Promise<void> {
    if (contentId == null || postScheduleRefreshBusy) {
      return;
    }
    const gate = canChangeEditorWorkflow({
      selectedId: selectedWorkflowId,
      currentId: currentWorkflowId,
      allowedIds: workflowChoices.map((choice) => choice.id),
    });
    if (!gate.ok) {
      setWorkflowChanged(false);
      setWorkflowDone(false);
      setWorkflowErrorDetail("");
      setWorkflowErrorKey(workflowChangeErrorFor(gate.reason));
      return;
    }
    setWorkflowBusy(true);
    setWorkflowChanged(false);
    setWorkflowDone(false);
    setWorkflowErrorKey(null);
    setWorkflowErrorDetail("");
    try {
      const trans = await changeWorkflow(String(contentId), gate.workflowId);
      setWorkflowTriggers(uniqueTransitionTriggers(trans.transitionTriggers));
      setWorkflowState(trans.stateName ?? "");
      setServerCommentRequiredTriggers(
        trans.commentRequiredTriggers == null
          ? null
          : uniqueTransitionTriggers(trans.commentRequiredTriggers),
      );
      setAssigneeRequiredTriggers(
        uniqueTransitionTriggers(trans.assigneeRequiredTriggers),
      );
      const nextId = trans.workflowId ?? gate.workflowId;
      setCurrentWorkflowId(nextId);
      setSelectedWorkflowId("");
      setWorkflowChanged(true);
    } catch (err) {
      setWorkflowChanged(false);
      setWorkflowErrorDetail(err instanceof Error ? err.message : String(err));
      setWorkflowErrorKey(EDITOR_MSG.WORKFLOW_CHANGE_FAILED);
    } finally {
      setWorkflowBusy(false);
    }
  }

  function handleOpenPublish(): void {
    if (
      contentId == null ||
      mode !== "edit" ||
      publishBusy ||
      incrementalApproveOpen ||
      incrementalUnapproveOpen ||
      incrementalRemoveOpen ||
      approveReject != null
    ) {
      return;
    }
    setPublishServerError(null);
    setPublishOpen(true);
  }

  async function handleConfirmPublish(): Promise<void> {
    if (contentId == null || publishBusy || postScheduleRefreshBusy || mode !== "edit") {
      return;
    }
    const itemId = String(contentId);
    const kind = resolveEditorPublishKind(payload?.contentType, {
      id: itemId,
      allowedTemplateCount,
    });
    setPublishBusy(true);
    setPublishDone(false);
    setPublishServerError(null);
    try {
      if (!canPublishFromEditor(mode, kind)) {
        setPublishServerError(message(EDITOR_MSG.PUBLISH_UNAVAILABLE));
        return;
      }
      const published = await publishItem(itemId, kind);
      if (!published) {
        setPublishServerError(message(EDITOR_MSG.PUBLISH_UNAVAILABLE));
        return;
      }
      setPublishOpen(false);
      setPublishDone(true);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      setPublishServerError(
        editorPublishNowFailureMessage(err) ||
          message(EDITOR_MSG.PUBLISH_FAILED),
      );
    } finally {
      setPublishBusy(false);
    }
  }

  /**
   * Post-schedule state refresh (#9212, parent #4530; mirrors the AssemblyHost
   * refresh from #9196): {@code setitemdates} auto-approves the item, which
   * can check it in and advance its workflow state and tip revision
   * ({@code PSItemService.setItemDates -> performApproveTransition}). Refresh
   * workflow transitions, checkout owner and tip revision from the server,
   * rebasing the draft onto the refreshed payload so untouched fields (and
   * untouched child grids) adopt the server's newer values while local draft
   * edits — text, schema-only rows, staged binaries, page-template choice —
   * are preserved. The refreshed payload becomes the new dirty baseline, so
   * preserved edits stay dirty against it. Failures leave a retry that keeps
   * the draft, and Content saves stay blocked until the refresh settles
   * (stale revision guard in {@code handleSave}).
   */
  async function refreshWorkflowAndCheckout(
    itemId: string,
    isCurrentItem: () => boolean,
  ): Promise<boolean> {
    const refreshGen = ++scheduleRefreshGenRef.current;
    const isCurrentRefresh = (): boolean =>
      refreshGen === scheduleRefreshGenRef.current && isCurrentItem();
    setPostScheduleRefreshBusy(true);
    try {
      let [stateResult, fieldsResult] = await Promise.allSettled([
        loadTransitions(itemId),
        loadFields(itemId),
      ]);
      if (!isCurrentRefresh()) {
        return false;
      }
      let ok = true;
      let checkoutInfo: EditorCheckoutUserInfo | void = undefined;
      // The auto-approve check-in leaves the item checked out to nobody,
      // which would flip {@code heldBySelf}/{@code canEdit} off and take the
      // workflow panel and Save button with it. Re-check-out to self — the
      // same recovery the transition handlers use after a check-in
      // transition (see {@code handleTransition}) — BEFORE the reads below
      // are applied: production check-out ({@code PSContentWs.prepareForEdit})
      // moves publishable items into Quick Edit and advances the tip
      // revision, so state read before it is already stale (#9212 Codex P1).
      // When the first fields read shows the check-in, check out and re-read
      // transitions + fields so the applied state, revision token, and
      // checkout owner are all post-check-out. A failed check-out (e.g.
      // another author grabbed the item) fails the refresh instead: the
      // retry re-runs only these reads plus the check-out, never the
      // schedule write.
      if (
        !readOnly &&
        fieldsResult.status === "fulfilled" &&
        (fieldsResult.value.checkoutUser ?? "").trim() === ""
      ) {
        try {
          checkoutInfo = await checkout(itemId);
          if (!isCurrentRefresh()) {
            return false;
          }
          const secondReads = await Promise.allSettled([
            loadTransitions(itemId),
            loadFields(itemId),
          ]);
          if (!isCurrentRefresh()) {
            return false;
          }
          [stateResult, fieldsResult] = secondReads;
        } catch {
          ok = false;
        }
        // A checkout rejection bypassed the in-try freshness checks: if the
        // author navigated, switched mode, or a newer refresh superseded
        // this one while checkout was pending, drop everything instead of
        // applying the previous item's state to the current host (#9212
        // Codex P1 round 3).
        if (!isCurrentRefresh()) {
          return false;
        }
      }
      if (stateResult.status === "fulfilled") {
        const trans = stateResult.value;
        setWorkflowTriggers(
          uniqueTransitionTriggers(trans.transitionTriggers),
        );
        setWorkflowState(trans.stateName ?? "");
        setServerCommentRequiredTriggers(
          trans.commentRequiredTriggers == null
            ? null
            : uniqueTransitionTriggers(trans.commentRequiredTriggers),
        );
        setAssigneeRequiredTriggers(
          uniqueTransitionTriggers(trans.assigneeRequiredTriggers),
        );
        if (trans.workflowId) {
          setCurrentWorkflowId(trans.workflowId);
        }
        setWorkflowLoadErrorKey(null);
        setWorkflowLoadErrorDetail("");
      } else {
        ok = false;
        setWorkflowTriggers([]);
        setWorkflowState("");
        setServerCommentRequiredTriggers(null);
        setAssigneeRequiredTriggers([]);
        setWorkflowLoadErrorKey(EDITOR_MSG.WORKFLOW_LOAD_FAILED);
        setWorkflowLoadErrorDetail(formatApiError(stateResult.reason, ""));
      }
      if (fieldsResult.status === "fulfilled") {
        const refreshed = fieldsResult.value;
        // Read the draft/baseline mirrors at settle time, not call time: an
        // edit committed while the refresh was in flight must survive the
        // rebase exactly like one made before the schedule save.
        const snap = guardStateRef.current;
        const baselineFields = snap.payloadFields ?? payload?.fields ?? [];
        const currentDraft = snap.draft;
        const editedNames = new Set<string>();
        for (const field of baselineFields) {
          if (
            Object.prototype.hasOwnProperty.call(currentDraft, field.name) &&
            currentDraft[field.name] !== fieldValueAsString(field.value)
          ) {
            editedNames.add(field.name);
          }
        }
        // Schema-injected rows (rendered from the content-type schema but
        // absent from the loaded fields) never appear in the baseline: a
        // non-blank draft entry for such a name is an author edit and must
        // be kept (same rule as the stale-revision retry, #7586).
        const baselineNames = new Set(baselineFields.map((field) => field.name));
        for (const [name, value] of Object.entries(currentDraft)) {
          if (!baselineNames.has(name) && value !== "") {
            editedNames.add(name);
          }
        }
        const nextDraft: Record<string, string> = Object.fromEntries(
          refreshed.fields.map((field) => [
            field.name,
            fieldValueAsString(field.value),
          ]),
        );
        for (const name of editedNames) {
          if (currentDraft[name] !== undefined) {
            nextDraft[name] = currentDraft[name];
          }
        }
        setDraft(nextDraft);
        // An untouched child grid rebases onto the refreshed server grid;
        // only a locally edited grid keeps its draft (same rule as #8202).
        if (!childDraftIsDirty(snap.payloadChildTables, snap.childTables)) {
          syncChildDraft(refreshed);
        }
        // The refreshed payload carries the new tip revision and checkout
        // owner, so the header and the next fields PUT both stop using the
        // pre-auto-approve tokens without discarding the draft above.
        // Replacing the payload retriggers the page-template effect, which
        // would reset an unsaved template choice to the server selection
        // (#9212 Codex P2). Flag it so the effect rebases only the baseline
        // and keeps the author's choice (mirrors the draft rebase above).
        if (isExplorerPageType(refreshed.contentType)) {
          // Open the refresh window for the template effect this payload
          // swap triggers: settle-time selections made during a pending
          // async lookup are preserved only inside this window (#9212).
          pageTemplateRefreshWindowRef.current = true;
          if (snap.pageTemplateId !== snap.pageTemplateBaseline) {
            pageTemplatePreserveRef.current = true;
          } else if (pageTemplateChoices.length > 0) {
            // Untouched selection: rebase it synchronously onto the
            // refreshed server template so a save landing before the
            // async fallback lookup settles cannot submit the stale
            // templateid (#9212 Codex P2 round 9). Saves also stay
            // blocked while that lookup is pending (lookupBusy).
            const serverSelection = resolvePageTemplateSelection(
              pageTemplateIdFromFields(refreshed.fields),
              pageTemplateChoices,
            );
            setPageTemplateId(serverSelection);
            setPageTemplateBaseline(serverSelection);
          }
        }
        setPayload(refreshed);
        const nextLock = refreshed.checkoutUser ?? "";
        setLockUser(nextLock);
        setRestLockUser(nextLock);
        // Apply the re-check-out lock info last (same merge as the initial
        // load): it wins over the refreshed payload's pre-check-out owner
        // so {@code heldBySelf} sees the session holder after the re-read.
        if (checkoutInfo) {
          const nextRestLock = (checkoutInfo.checkOutUser ?? "").trim();
          const nextSession = (checkoutInfo.currentUser ?? "").trim();
          setRestLockUser(nextRestLock);
          if (nextRestLock) {
            setLockUser(nextRestLock);
          }
          if (nextSession) {
            setSessionUser(nextSession);
          }
        }
      } else {
        ok = false;
      }
      if (ok) {
        setScheduleRefreshError(null);
      } else {
        setScheduleRefreshError(message(EDITOR_MSG.SCHEDULE_REFRESH_FAILED));
      }
      return ok;
    } finally {
      // A superseded run must not clear the busy flag the newer run owns.
      if (isCurrentRefresh()) {
        setPostScheduleRefreshBusy(false);
      }
    }
  }

  /**
   * Retries the post-schedule refresh for the active item (#9212). Re-runs
   * only the workflow/fields reloads — never the schedule write — so a
   * transient failure cannot double-apply dates, and the draft rebase in
   * {@code refreshWorkflowAndCheckout} keeps local edits intact.
   */
  async function handleRetryScheduleRefresh(): Promise<void> {
    if (contentId == null) {
      return;
    }
    const itemId = String(contentId);
    const scheduleGuard = captureScheduleGuard(itemId);
    const isCurrentItem = (): boolean =>
      isScheduleGuardCurrent(scheduleGuard);
    setWorkflowLoadErrorKey(null);
    setWorkflowLoadErrorDetail("");
    await refreshWorkflowAndCheckout(itemId, isCurrentItem);
  }

  async function handleOpenSchedule(): Promise<void> {
    if (contentId == null) {
      return;
    }
    const itemId = String(contentId);
    const kind = resolveEditorPublishKind(payload?.contentType, {
      id: itemId,
      allowedTemplateCount,
    });
    if (!canPublishFromEditor(mode, kind)) {
      return;
    }
    const scheduleGuard = captureScheduleGuard(itemId);
    const isCurrentItem = (): boolean =>
      isScheduleGuardCurrent(scheduleGuard);
    setScheduleBusy(true);
    setScheduleDone(false);
    setScheduleLoadError("");
    setScheduleServerError(null);
    try {
      const dates = await loadScheduleDates(itemId);
      if (!isCurrentItem()) {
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
    const itemId =
      dates.itemId?.trim() ||
      (contentId != null ? String(contentId) : "");
    const scheduleGuard = captureScheduleGuard(itemId);
    const isCurrentItem = (): boolean =>
      isScheduleGuardCurrent(scheduleGuard);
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
      // The write may have auto-approved/checked-in the item (#9212): refresh
      // workflow transitions, checkout owner and tip revision, rebasing the
      // draft, before the done notice (and Content saves) resume.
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
    if (contentId == null) {
      return;
    }
    const itemId = String(contentId);
    const kind = resolveEditorPublishKind(payload?.contentType, {
      id: itemId,
      allowedTemplateCount,
    });
    if (!canPublishFromEditor(mode, kind)) {
      return;
    }
    const scheduleGuard = captureScheduleGuard(itemId);
    const isCurrentItem = (): boolean =>
      isScheduleGuardCurrent(scheduleGuard);
    setClearScheduleBusy(true);
    setClearScheduleDone(false);
    setClearScheduleLoadError("");
    setClearScheduleServerError(null);
    try {
      const dates = await loadScheduleDates(itemId);
      if (!isCurrentItem()) {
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
    const itemId = clearScheduleCurrent.itemId || String(contentId);
    const scheduleGuard = captureScheduleGuard(itemId);
    const isCurrentItem = (): boolean =>
      isScheduleGuardCurrent(scheduleGuard);
    setClearScheduleSaving(true);
    setClearScheduleServerError(null);
    setClearScheduleDone(false);
    setScheduleDone(false);
    try {
      await saveScheduleDates(clearedEditorScheduleDates(itemId));
      if (!isCurrentItem()) {
        return;
      }
      // Refresh workflow/revision independently of the dates verification
      // below (#9212 Codex P2 round 3): the clear write may already have
      // auto-approved and checked in the item, so if the dates read fails
      // or still reports dates, Content Save must not resume on the old
      // revision token. The refresh's own failure banner blocks saves
      // until its retry succeeds.
      await refreshWorkflowAndCheckout(itemId, isCurrentItem);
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

  function handleOpenIncrementalApprove(): void {
    if (
      contentId == null ||
      mode !== "edit" ||
      postScheduleRefreshBusy ||
      publishOpen ||
      incrementalUnapproveOpen ||
      incrementalRemoveOpen ||
      approveReject != null
    ) {
      return;
    }
    setIncrementalApproveError(null);
    setIncrementalApproveOpen(true);
  }

  async function handleConfirmIncrementalApprove(): Promise<void> {
    if (contentId == null || incrementalApproveBusy || postScheduleRefreshBusy || mode !== "edit") {
      return;
    }
    const itemId = String(contentId);
    const kind = resolveEditorPublishKind(payload?.contentType, {
      id: itemId,
      allowedTemplateCount,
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
      if (!accepted) {
        setIncrementalApproveError(
          message(EDITOR_MSG.APPROVE_INCREMENTAL_UNAVAILABLE),
        );
        return;
      }
      setIncrementalApproveOpen(false);
      setIncrementalApproved(true);
      setIncrementalUnapproved(false);
      setIncrementalRemoved(false);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      setIncrementalApproveError(
        editorIncrementalApproveFailureMessage(err) ||
          message(EDITOR_MSG.APPROVE_INCREMENTAL_FAILED),
      );
    } finally {
      setIncrementalApproveBusy(false);
    }
  }

  function handleOpenIncrementalUnapprove(): void {
    if (
      contentId == null ||
      mode !== "edit" ||
      postScheduleRefreshBusy ||
      publishOpen ||
      incrementalApproveOpen ||
      incrementalRemoveOpen ||
      approveReject != null
    ) {
      return;
    }
    setIncrementalUnapproveError(null);
    setIncrementalUnapproveOpen(true);
  }

  async function handleConfirmIncrementalUnapprove(): Promise<void> {
    if (contentId == null || incrementalUnapproveBusy || postScheduleRefreshBusy || mode !== "edit") {
      return;
    }
    const itemId = String(contentId);
    const kind = resolveEditorPublishKind(payload?.contentType, {
      id: itemId,
      allowedTemplateCount,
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
      if (!accepted) {
        setIncrementalUnapproveError(
          message(EDITOR_MSG.UNAPPROVE_INCREMENTAL_UNAVAILABLE),
        );
        return;
      }
      setIncrementalUnapproveOpen(false);
      setIncrementalApproved(false);
      setIncrementalUnapproved(true);
      setIncrementalRemoved(false);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      setIncrementalUnapproveError(
        editorIncrementalUnapproveFailureMessage(err) ||
          message(EDITOR_MSG.UNAPPROVE_INCREMENTAL_FAILED),
      );
    } finally {
      setIncrementalUnapproveBusy(false);
    }
  }

  function handleOpenIncrementalRemove(): void {
    if (
      contentId == null ||
      mode !== "edit" ||
      postScheduleRefreshBusy ||
      publishOpen ||
      incrementalApproveOpen ||
      incrementalUnapproveOpen ||
      approveReject != null
    ) {
      return;
    }
    setIncrementalRemoveError(null);
    setIncrementalRemoveOpen(true);
  }

  async function handleConfirmIncrementalRemove(): Promise<void> {
    if (contentId == null || incrementalRemoveBusy || postScheduleRefreshBusy || mode !== "edit") {
      return;
    }
    const itemId = String(contentId);
    const kind = resolveEditorPublishKind(payload?.contentType, {
      id: itemId,
      allowedTemplateCount,
    });
    setIncrementalRemoveBusy(true);
    setIncrementalRemoveError(null);
    try {
      if (!editorItemCanJoinIncrementalQueue(itemId, kind)) {
        setIncrementalRemoveError(message(EDITOR_MSG.REMOVE_INCREMENTAL_UNAVAILABLE));
        return;
      }
      const accepted = await removeIncremental(itemId, kind);
      if (!accepted) {
        setIncrementalRemoveError(message(EDITOR_MSG.REMOVE_INCREMENTAL_UNAVAILABLE));
        return;
      }
      setIncrementalRemoveOpen(false);
      setIncrementalApproved(false);
      setIncrementalUnapproved(false);
      setIncrementalRemoved(true);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      setIncrementalRemoveError(
        editorIncrementalRemoveFailureMessage(err) ||
          message(EDITOR_MSG.REMOVE_INCREMENTAL_FAILED),
      );
    } finally {
      setIncrementalRemoveBusy(false);
    }
  }

  /** Map a {@link runEditorStage} outcome onto stage state (#8850). */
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

  async function handleStage(): Promise<void> {
    if (contentId == null || postScheduleRefreshBusy) {
      return;
    }
    const itemId = String(contentId);
    const kind = resolveEditorPublishKind(payload?.contentType, {
      id: itemId,
      allowedTemplateCount,
    });
    const outcome = await runEditorStage({
      eligible: canStageFromEditor(mode, kind),
      confirm: async () =>
        (confirmStage ?? editorConfirmDialogs.confirm)(
          message(EDITOR_MSG.CONFIRM_STAGE),
        ),
      stage: () => stageItem(itemId, kind),
      onStart: () => {
        setStageBusy(true);
        setStageDone(false);
        setStageErrorKey(null);
        setStageErrorDetail("");
      },
      onSettled: () => setStageBusy(false),
    });
    applyEditorStageOutcome(outcome);
  }

  async function handleRemoveFromStaging(): Promise<void> {
    if (contentId == null || postScheduleRefreshBusy) {
      return;
    }
    const itemId = String(contentId);
    const kind = resolveEditorPublishKind(payload?.contentType, {
      id: itemId,
      allowedTemplateCount,
    });
    if (!canRemoveFromStagingFromEditor(mode, kind)) {
      setUnstageDone(false);
      setUnstageErrorDetail("");
      setUnstageErrorKey(EDITOR_MSG.REMOVE_FROM_STAGING_UNAVAILABLE);
      return;
    }
    const confirmFn = confirmRemoveFromStaging ?? editorConfirmDialogs.confirm;
    if (!(await confirmFn(message(EDITOR_MSG.CONFIRM_REMOVE_FROM_STAGING)))) {
      return;
    }
    setUnstageBusy(true);
    setUnstageDone(false);
    setUnstageErrorKey(null);
    setUnstageErrorDetail("");
    try {
      const removed = await removeFromStaging(itemId, kind);
      if (!removed) {
        setUnstageErrorKey(EDITOR_MSG.REMOVE_FROM_STAGING_UNAVAILABLE);
        return;
      }
      setUnstageDone(true);
    } catch (err) {
      setUnstageErrorDetail(
        formatApiError(err, message(EDITOR_MSG.REMOVE_FROM_STAGING_FAILED)),
      );
      setUnstageErrorKey(EDITOR_MSG.REMOVE_FROM_STAGING_FAILED);
    } finally {
      setUnstageBusy(false);
    }
  }

  async function handleTakedown(): Promise<void> {
    if (contentId == null || postScheduleRefreshBusy) {
      return;
    }
    const itemId = String(contentId);
    const kind = resolveEditorPublishKind(payload?.contentType, {
      id: itemId,
      allowedTemplateCount,
    });
    if (!canTakedownFromEditor(mode, kind)) {
      setTakedownDone(false);
      setTakedownErrorDetail("");
      setTakedownErrorKey(EDITOR_MSG.TAKEDOWN_UNAVAILABLE);
      return;
    }
    const linked = await loadTakedownLinked(itemId);
    const confirmFn = confirmTakedown ?? editorConfirmDialogs.confirm;
    if (!(await confirmFn(formatEditorTakedownConfirm(linked)))) {
      return;
    }
    setTakedownBusy(true);
    setTakedownDone(false);
    setTakedownErrorKey(null);
    setTakedownErrorDetail("");
    try {
      const takenDown = await takedownItem(itemId, kind, linked);
      if (!takenDown) {
        setTakedownErrorKey(EDITOR_MSG.TAKEDOWN_UNAVAILABLE);
        return;
      }
      setTakedownDone(true);
    } catch (err) {
      setTakedownErrorDetail(
        formatApiError(err, message(EDITOR_MSG.TAKEDOWN_FAILED)),
      );
      setTakedownErrorKey(EDITOR_MSG.TAKEDOWN_FAILED);
    } finally {
      setTakedownBusy(false);
    }
  }

  async function handlePreview(): Promise<void> {
    if (contentId == null) {
      return;
    }
    const itemId = String(contentId);
    const kind = resolveEditorPublishKind(payload?.contentType, {
      id: itemId,
      allowedTemplateCount,
    });
    if (!canPreviewFromEditor(mode, kind)) {
      setPreviewDone(false);
      setPreviewErrorDetail("");
      setPreviewErrorKey(EDITOR_MSG.PREVIEW_UNAVAILABLE);
      return;
    }
    if (
      editorDraftIsDirty(
        payload?.fields,
        draft,
        pendingFiles,
        pendingClears,
        schemaReadOnlyNames,
      ) ||
      childDraftIsDirty(payload?.childTables, childTables)
    ) {
      const confirmFn =
        confirmUnsavedPreview ?? editorConfirmDialogs.confirm;
      if (!(await confirmFn(message(EDITOR_MSG.CONFIRM_PREVIEW_UNSAVED)))) {
        return;
      }
    }
    setPreviewBusy(true);
    setPreviewDone(false);
    setPreviewErrorKey(null);
    setPreviewErrorDetail("");
    try {
      await previewItem(itemId, kind);
      setPreviewDone(true);
      if (positivePreviewTemplateId(previewTemplateId) == null) {
        setPreviewFrameUrl(editorDefaultPreviewFrameUrl(itemId, kind));
      }
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      setPreviewErrorDetail(formatApiError(err, message(EDITOR_MSG.PREVIEW_FAILED)));
      setPreviewErrorKey(EDITOR_MSG.PREVIEW_FAILED);
    } finally {
      setPreviewBusy(false);
    }
  }

  async function applyPreviewTemplate(nextId: string): Promise<void> {
    setPreviewTemplateId(nextId);
    setPreviewFrameError(false);
    if (contentId == null) {
      setPreviewFrameUrl("");
      return;
    }
    const kind = resolveEditorPublishKind(payload?.contentType, {
      id: String(contentId),
      allowedTemplateCount,
    });
    const templateId = positivePreviewTemplateId(nextId);
    if (templateId == null) {
      setPreviewFrameUrl(editorDefaultPreviewFrameUrl(String(contentId), kind));
      return;
    }
    try {
      const loc = await loadPreviewLocation(contentId, templateId);
      setPreviewFrameUrl(editorChosenTemplateFrameUrl(loc.previewUrl));
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      setPreviewFrameUrl("");
      setPreviewFrameError(true);
    }
  }

  function copyErrorKeyFor(reason: ReturnType<typeof editorCopyErrorReason>): string {
    if (reason === "bad_request") {
      return EDITOR_MSG.COPY_BAD_REQUEST;
    }
    if (reason === "forbidden") {
      return EDITOR_MSG.COPY_FORBIDDEN;
    }
    if (reason === "not_found") {
      return EDITOR_MSG.COPY_NOT_FOUND;
    }
    if (reason === "conflict") {
      return EDITOR_MSG.COPY_CONFLICT;
    }
    return EDITOR_MSG.COPY_FAILED;
  }

  async function handleCopy(kind: EditorCopyKind): Promise<void> {
    if (contentId == null) {
      return;
    }
    if (!canCopyFromEditor(mode)) {
      setCopyErrorDetail("");
      setCopyErrorKey(EDITOR_MSG.COPY_UNAVAILABLE);
      return;
    }
    const confirmFn = confirmCopy ?? editorConfirmDialogs.confirm;
    const confirmKey =
      kind === "promotable"
        ? EDITOR_MSG.CONFIRM_PROMOTABLE
        : EDITOR_MSG.CONFIRM_NEW_COPY;
    if (!(await confirmFn(message(confirmKey)))) {
      return;
    }
    requestLeave(() => {
      void continueCopy(kind);
    });
  }

  /**
   * Post-guard half of {@code handleCopy}. Split out so the
   * unsaved-changes dialog (#7523) can run it as the pending leave action.
   */
  async function continueCopy(kind: EditorCopyKind): Promise<void> {
    if (contentId == null) {
      return;
    }
    setCopyBusy(true);
    setCopyErrorKey(null);
    setCopyErrorDetail("");
    const itemId = String(contentId);
    try {
      const result =
        kind === "promotable"
          ? await copyPromotable(itemId)
          : await copyItem(itemId);
      const nextId = parseCopyLandingContentId(result.itemId);
      if (nextId == null) {
        setCopyErrorKey(EDITOR_MSG.COPY_FAILED);
        setCopyErrorDetail("Copy result was missing item id");
        return;
      }
      switchOpenItem(nextId, "edit", true);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      const reason = editorCopyErrorReason(err);
      setCopyErrorKey(copyErrorKeyFor(reason));
      setCopyErrorDetail(formatApiError(err, message(copyErrorKeyFor(reason))));
    } finally {
      setCopyBusy(false);
    }
  }

  function discardUnsavedEdits(): void {
    setPendingFiles({});
    setPendingClears({});
    // A discarded link edit takes its resolved preview and open picker with
    // it (#8204); the epoch bump drops any resolve still in flight.
    setLinkPickerField(null);
    setLinkPreviews({});
    linkPreviewEpoch.current += 1;
    setDiscardEpoch((epoch) => epoch + 1);
    // A changed page-template selection is unsaved state too (#7523):
    // discarding restores the loaded template instead of keeping a
    // selection the pending navigation would silently drop.
    setPageTemplateId(pageTemplateBaseline);
    // Persisted error anchors describe the discarded draft (#7842): every
    // discard path (revert, leave-dialog discard, sync confirm-leave)
    // shares this cleanup so a later reload cannot resurrect them. The
    // in-memory summary goes with them: it names the discarded draft's
    // failures, not the restored values.
    focusInvalidRef.current = null;
    setFieldErrors({});
    clearPersistedFieldErrorAnchors();
    if (payload) {
      setDraft(revertedEditorDraft(payload.fields));
      syncChildDraft(payload);
    }
  }

  /**
   * Close the managed-link Content Picker and return focus to the Browse
   * button that opened it (#8324) — the same opener-return contract the
   * TipTap host dialogs already implement. Keeps the picker's Escape/Use/✕
   * paths uniform instead of dropping focus on the document body.
   */
  function closeLinkPicker(): void {
    const name = linkPickerField;
    setLinkPickerField(null);
    if (name) {
      linkBrowseButtons.current.get(name)?.focus();
    }
  }

  /**
   * Bulk revert (#5889): restore the loaded values and drop staged
   * binaries. Client-side only — never issues a fields PUT/POST. Stale
   * field errors refer to the discarded draft, so they clear too; the
   * saved indicator still describes the last successful save.
   */
  function handleRevert(): void {
    discardUnsavedEdits();
  }

  /**
   * Open the unsaved-changes review drawer (#7524). Announces the changed
   * field count for screen readers; the shared escape hook returns focus
   * to the invoking control on close.
   */
  function openReview(opener: EventTarget | null): void {
    captureDialogOpener(opener);
    setReviewNotice(
      message(EDITOR_MSG.REVIEW_ANNOUNCE_OPEN, [reviewEntries.length]),
    );
    setReviewOpen(true);
  }

  /** Close the review drawer (#7524). Escape path: the draft is unchanged. */
  function closeReview(): void {
    setReviewOpen(false);
  }

  /**
   * Per-field revert from the review drawer (#7524). Restores one field to
   * its stored value (or drops its staged pick / clear) client-side only —
   * never a fields PUT. Binary reverts remount the field widgets (same
   * epoch bump as bulk revert) so a picked or cleared file widget shows the
   * stored state again. Announces the revert and the remaining count; the
   * drawer stays open so the operator can keep reviewing. A no-op while a
   * save is in flight (#7549): the button is disabled (same pattern as the
   * bulk-revert button) and this guard covers the race where a click lands
   * after Save started — handleSave already captured the draft, so a revert
   * here would persist anyway and be overwritten by the response.
   */
  function revertReviewField(name: string): void {
    if (saving) {
      return;
    }
    if (isChildReviewEntry(name)) {
      // Child-table entry (#8300): revert restores one stored cell, drops an
      // added row, or re-inserts a deleted stored row — client-side only.
      const reverted = revertChildTableReviewEntry(
        payload?.childTables,
        childTables,
        name,
      );
      if (reverted == null) {
        return;
      }
      setChildTables(reverted.draft);
      clearChildTableErrors(reverted.tableName);
      announceFieldRevert(name);
      return;
    }
    if (!applyStagedBinaryRevert(name)) {
      const restored = revertedDraftValueForField(payload?.fields, name);
      if (restored == null) {
        return;
      }
      setDraft((prev) => ({ ...prev, [name]: restored }));
    }
    setFieldErrors((prev) => errorsWithoutField(prev, name));
    dropPersistedFieldErrorAnchor(name);
    announceFieldRevert(name);
  }

  /**
   * Staged-binary half of a per-field review revert (#7875). Drops the
   * staged pick or clear and remounts the field widget so it shows the
   * stored state again. Returns whether staged state was dropped; the
   * text path (restore the stored draft value) runs on false.
   */
  function applyStagedBinaryRevert(name: string): boolean {
    const staged = takeStagedBinaryRevert(pendingFiles, pendingClears, name);
    if (staged.kind === "pick") {
      setPendingFiles(staged.nextFiles);
    } else if (staged.kind === "clear") {
      setPendingClears(staged.nextClears);
    } else {
      return false;
    }
    setBinaryRemountEpoch((prev) => ({
      ...prev,
      [name]: (prev[name] ?? 0) + 1,
    }));
    return true;
  }

  /**
   * Post-revert drawer update for a per-field review revert (#7875). The
   * drawer stays open so the operator can keep reviewing; focus moves to
   * the next revert button (or Close review) via the focus-target effect.
   */
  function announceFieldRevert(name: string): void {
    const entry = reviewEntries.find((candidate) => candidate.name === name);
    const label = entry?.label ?? reviewEntryLabel(name, reviewLabels);
    const remaining = reviewEntries.length - 1;
    setReviewNotice(
      remaining <= 0
        ? message(EDITOR_MSG.REVIEW_ANNOUNCE_ALL_REVERTED)
        : message(EDITOR_MSG.REVIEW_ANNOUNCE_REVERTED, [label, remaining]),
    );
    const remainingEntries = reviewEntries.filter(
      (entry) => entry.name !== name,
    );
    setReviewFocusTarget(
      remainingEntries.length > 0
        ? { name: remainingEntries[0].name }
        : { close: true },
    );
  }

  /**
   * Autosave recovery (#6076). Restore fills the local draft from the
   * stored pre-reload edit and remounts field widgets (same epoch bump as
   * revert) — client-side only, never a fields PUT, so a newer server save
   * is never clobbered. The operator still saves explicitly.
   */
  function handleRestoreAutosave(): void {
    if (autosaveNotice == null) {
      return;
    }
    setDraft({ ...autosaveNotice.draft });
    // Rehydrate the child-table draft with the scalar draft (#8300). An
    // older scalar-only entry carries no childTables field: keep the loaded
    // server rows rather than inventing grid edits that were never stored.
    if (autosaveNotice.childTables != null) {
      const restored = parseChildTableDrafts(autosaveNotice.childTables);
      setChildTables(restored);
      // Resume the local row-key counter past restored keys (#8300) so an
      // Add row after restore never duplicates a restored row identity.
      childTableKeyCounter.current = Math.max(
        childTableKeyCounter.current,
        maxLocalChildRowCounter(restored),
      );
    }
    setDiscardEpoch((epoch) => epoch + 1);
    focusInvalidRef.current = null;
    setFieldErrors({});
    clearPersistedFieldErrorAnchors();
    setAutosaveDiscardConfirm(false);
    setAutosaveNotice(null);
  }

  /**
   * Autosave recovery (#6416). Discard is two-step: the first click only
   * arms the inline confirm; nothing is cleared until the operator
   * confirms. Cancelling (or a mis-click elsewhere) keeps the stored
   * draft, so a later reload still offers restore.
   */
  function handleDiscardAutosave(): void {
    setAutosaveDiscardConfirm(true);
  }

  /**
   * Autosave recovery (#6416). Confirmed discard drops the stored
   * pre-reload edit and keeps the freshly loaded values; it never writes
   * to the server. The recovery notice cannot return (storage is empty),
   * so a dismissed-state banner confirms the discard instead.
   */
  function handleConfirmDiscardAutosave(): void {
    if (contentId != null) {
      clearAutosavedEditorDraft(
        browserAutosaveStorage(),
        String(contentId),
      );
    }
    if (autosaveFreshErrorsRef.current) {
      // Post-notice validation errors describe the kept values, not the
      // discarded pre-reload draft (#7878): the in-memory summary and its
      // persisted anchors already agree on the current draft, so both stay.
      // Only the stored recovery draft goes. The flag resets with the
      // dismissed notice so a later notice starts unmarked.
      autosaveFreshErrorsRef.current = false;
    } else {
      // The persisted anchors describe the discarded pre-reload draft, not
      // the kept values (#7842): drop them with the in-memory summary so a
      // later reload cannot resurrect errors for values no longer present.
      focusInvalidRef.current = null;
      setFieldErrors({});
      clearPersistedFieldErrorAnchors();
    }
    setAutosaveDiscardConfirm(false);
    setAutosaveNotice(null);
    setAutosaveDiscarded(true);
  }

  /**
   * Autosave recovery (#6416). Cancelling the discard confirm keeps the
   * notice and the stored draft untouched.
   */
  function handleCancelDiscardAutosave(): void {
    setAutosaveDiscardConfirm(false);
  }

  /**
   * Autosave recovery (#6416). Dismiss the post-discard banner; the draft
   * stays cleared and the loaded values stay in the form.
   */
  function handleDismissAutosaveDiscarded(): void {
    setAutosaveDiscarded(false);
  }

  /**
   * Save and close readiness (#7523, parent #4532). True when the form
   * carries no unsaved edits: the field-draft inputs, the child-table
   * draft (#8202), plus a changed page-template selection, so a
   * child-only or template-only edit still saves instead of navigating
   * silently.
   */
  function draftIsClean(): boolean {
    return (
      pageTemplateId === pageTemplateBaseline &&
      !editorDraftIsDirty(
        payload?.fields,
        draft,
        pendingFiles,
        pendingClears,
        schemaReadOnlyNames,
      ) &&
      !childDraftIsDirty(payload?.childTables, childTables)
    );
  }

  /**
   * Current cleanliness for async continuations (#7523): same predicate as
   * {@code draftIsClean} but read from the render-scope mirror, so a route
   * lookup that resolves after a save (or after concurrent edits) decides
   * on the latest form instead of a stale closure.
   */
  function draftIsCleanNow(): boolean {
    const snap = guardStateRef.current;
    return (
      snap.pageTemplateId === snap.pageTemplateBaseline &&
      !editorDraftIsDirty(
        snap.payloadFields,
        snap.draft,
        snap.pendingFiles,
        snap.pendingClears,
        snap.schemaReadOnlyNames,
      ) &&
      !childDraftIsDirty(snap.payloadChildTables, snap.childTables)
    );
  }

  /**
   * Click-time snapshot of the dirty inputs (#7523). Compared by reference:
   * any committed edit replaces the draft/files objects, so an identical
   * mirror means no render has committed since the action started (a save
   * or discard whose state has not flushed yet, or a quiet form).
   */
  function takeGuardSnapshot() {
    return {
      draft,
      payloadFields: payload?.fields,
      payloadChildTables: payload?.childTables,
      childTables,
      pendingFiles,
      pendingClears,
      schemaReadOnlyNames,
      pageTemplateId,
      pageTemplateBaseline,
    };
  }

  type GuardSnapshot = ReturnType<typeof takeGuardSnapshot>;

  function sameGuardSnapshot(a: GuardSnapshot, b: GuardSnapshot): boolean {
    return (
      a.draft === b.draft &&
      a.payloadFields === b.payloadFields &&
      a.payloadChildTables === b.payloadChildTables &&
      a.childTables === b.childTables &&
      a.pendingFiles === b.pendingFiles &&
      a.pendingClears === b.pendingClears &&
      a.schemaReadOnlyNames === b.schemaReadOnlyNames &&
      a.pageTemplateId === b.pageTemplateId &&
      a.pageTemplateBaseline === b.pageTemplateBaseline
    );
  }

  /**
   * Post-lookup navigation decision (#7523). Navigates at once when nothing
   * committed since the action started (an unflushed save/discard, or a
   * quiet form) or when the latest form is clean; otherwise routes back
   * through the unsaved-changes guard so concurrent edits are never
   * dropped silently.
   */
  function navigateAfterLookup(href: string, before: GuardSnapshot): void {
    if (
      !sameGuardSnapshot(before, guardStateRef.current) &&
      !draftIsCleanNow()
    ) {
      requestLeave(() => openExplorerOrNavigate(href));
      return;
    }
    openExplorerOrNavigate(href);
  }

  /**
   * Unsaved-changes guard (#7523, parent #4532). Runs {@code next} at once
   * on a clean form (or when the caller already confirmed). On a dirty
   * draft the {@code confirmLeaveUnsaved} test seam keeps the legacy
   * boolean confirm (confirm discards and continues, cancel stays);
   * without the seam the three-option dialog decides (Save &amp; close /
   * Discard / Cancel). Cancel changes nothing and calls nothing.
   *
   * Reads the render-scope mirror ({@code draftIsCleanNow}) instead of the
   * closure predicate so async continuations (Save &amp; close and Open
   * folder route lookups that resolve after concurrent edits) guard on the
   * latest form instead of a stale click-time draft. The mirror is assigned
   * every render, so sync event handlers observe identical values.
   */
  function requestLeave(next: () => void, alreadyConfirmed = false): void {
    if (alreadyConfirmed || draftIsCleanNow()) {
      next();
      return;
    }
    if (confirmLeaveUnsaved) {
      if (confirmLeaveUnsaved(message(EDITOR_MSG.CONFIRM_LEAVE_UNSAVED))) {
        discardUnsavedEdits();
        next();
      }
      return;
    }
    /**
     * A leave is already awaiting a decision (#7539): keep the first
     * pending action so a background interaction cannot silently replace
     * the action the visible dialog will resolve. The modal backdrop below
     * blocks pointer re-entry; this covers keyboard and programmatic paths.
     */
    if (pendingLeaveRef.current != null) {
      return;
    }
    pendingLeaveRef.current = next;
    setLeaveConfirmOpen(true);
  }

  function cancelLeaveDialog(): void {
    pendingLeaveRef.current = null;
    setLeaveConfirmOpen(false);
  }

  function discardAndLeave(): void {
    const pending = pendingLeaveRef.current;
    pendingLeaveRef.current = null;
    setLeaveConfirmOpen(false);
    discardUnsavedEdits();
    pending?.();
  }

  /**
   * Dialog Save &amp; close (#7523): persist through the same fields PUT as
   * Save, then continue the pending closing/navigating action. A failed
   * or save-blocked attempt closes the dialog and stays on the item with
   * the field-error summary - never continues the pending navigation.
   */
  /**
   * Close the editor host window (#7523). Extracted so the unsaved-changes
   * dialog can run it as the pending leave action after Discard.
   */
  function closeEditorWindow(): void {
    if (typeof window === "object" && typeof window.close === "function") {
      window.close();
    }
  }

  async function saveAndLeave(): Promise<void> {
    const pending = pendingLeaveRef.current;
    const saved = await handleSave();
    pendingLeaveRef.current = null;
    setLeaveConfirmOpen(false);
    if (!saved) {
      return;
    }
    pending?.();
  }

  function switchOpenItem(
    nextId: number,
    nextMode: string,
    leaveAlreadyConfirmed = false,
  ): void {
    const go = (): void => {
      const next = new URLSearchParams(params);
      next.set("contentId", String(nextId));
      next.set("mode", nextMode);
      next.delete("warningMessage");
      setSearchParams(next);
    };
    if (leaveAlreadyConfirmed) {
      go();
      return;
    }
    requestLeave(go);
  }

  function handleModeChange(): void {
    if (contentId == null || promote) {
      return;
    }
    requestLeave(() => {
      const next = new URLSearchParams(params);
      next.set("mode", mode === "view" ? "edit" : "view");
      next.delete("warningMessage");
      setSearchParams(next);
    });
  }

  function folderErrorKeyFor(notice: OpenFolderNotice): string {
    if (notice === "missing") {
      return EDITOR_MSG.OPEN_FOLDER_NONE;
    }
    if (notice === "forbidden") {
      return EDITOR_MSG.OPEN_FOLDER_FORBIDDEN;
    }
    if (notice === "not_found") {
      return EDITOR_MSG.OPEN_FOLDER_NOT_FOUND;
    }
    return EDITOR_MSG.OPEN_FOLDER_FAILED;
  }

  async function handleOpenFolder(): Promise<void> {
    if (contentId == null) {
      return;
    }
    requestLeave(() => {
      void continueOpenFolder();
    });
  }

  /**
   * Post-guard half of {@link handleOpenFolder}. Split out so the
   * unsaved-changes dialog (#7523) can run it as the pending leave action.
   */
  async function continueOpenFolder(): Promise<void> {
    if (contentId == null) {
      return;
    }
    const before = takeGuardSnapshot();
    setFolderBusy(true);
    setFolderErrorKey(null);
    setFolderErrorDetail("");
    try {
      const located = await loadItemLocation(String(contentId));
      const href = explorerRouteForItemPath(located?.path);
      if (!href) {
        setFolderErrorKey(EDITOR_MSG.OPEN_FOLDER_NONE);
        return;
      }
      navigateAfterLookup(href, before);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      const notice = openFolderNotice(err);
      const errorKey = folderErrorKeyFor(notice);
      setFolderErrorKey(errorKey);
      setFolderErrorDetail(formatApiError(err, message(errorKey)));
    } finally {
      setFolderBusy(false);
    }
  }

  /**
   * Explorer/list route for the open item. Shared by Open folder and
   * Save &amp; close so both land on the same route.
   */
  function openExplorerOrNavigate(href: string): void {
    (openExplorer ?? ((next: string) => navigate(next)))(href);
  }

  async function handleCopyToFolderOpen(): Promise<void> {
    if (contentId == null) {
      return;
    }
    if (!canCopyFromEditor(mode)) {
      setCopyErrorDetail("");
      setCopyErrorKey(EDITOR_MSG.COPY_UNAVAILABLE);
      return;
    }
    setCopyBusy(true);
    setCopyFolderDone("");
    setCopyErrorKey(null);
    setCopyErrorDetail("");
    setCopyFolderServerError(null);
    try {
      const located = await loadItemLocation(String(contentId));
      const parent = parentFolderOfItemPath(located.path);
      if (!parent) {
        setCopyErrorKey(EDITOR_MSG.COPY_NOT_FOUND);
        return;
      }
      setCopyFolderDefault(parent);
      setCopyFolderOpen(true);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      const reason = editorCopyErrorReason(err);
      setCopyErrorKey(copyErrorKeyFor(reason));
      setCopyErrorDetail(formatApiError(err, message(copyErrorKeyFor(reason))));
    } finally {
      setCopyBusy(false);
    }
  }

  async function handleCopyToFolderPick(targetFolderPath: string): Promise<void> {
    setCopyFolderOpen(false);
    setCopyFolderServerError(null);
    if (contentId == null || !canCopyFromEditor(mode)) {
      return;
    }
    const target = targetFolderPath.trim();
    if (!target) {
      setCopyFolderDone("");
      setCopyErrorKey(EDITOR_MSG.COPY_BAD_REQUEST);
      setCopyErrorDetail("");
      return;
    }
    setCopyBusy(true);
    setCopyFolderDone("");
    setCopyErrorKey(null);
    setCopyErrorDetail("");
    try {
      const located = await loadItemLocation(String(contentId));
      const source = String(located.path ?? "").trim();
      if (!source) {
        setCopyErrorKey(EDITOR_MSG.COPY_NOT_FOUND);
        return;
      }
      await copyItemToFolder(source, target);
      setCopyFolderDone(target);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      const reason = editorCopyErrorReason(err);
      // HTTP 403/409 keep the picker open with the named error (#6772):
      // the open item is unchanged and no success notice is shown.
      if (reason === "forbidden" || reason === "conflict") {
        const errorKey = copyErrorKeyFor(reason);
        setCopyFolderServerError(`${message(errorKey)} ${target}`);
        setCopyFolderDefault(target);
        setCopyFolderOpen(true);
        setCopyFolderDone("");
        return;
      }
      setCopyErrorKey(copyErrorKeyFor(reason));
      setCopyErrorDetail(formatApiError(err, message(copyErrorKeyFor(reason))));
      setCopyFolderDone("");
    } finally {
      setCopyBusy(false);
    }
  }

  function renameErrorKeyFor(
    reason: ReturnType<typeof editorRenameErrorReason>,
  ): string {
    if (reason === "bad_request") {
      return EDITOR_MSG.RENAME_BAD_REQUEST;
    }
    if (reason === "forbidden") {
      return EDITOR_MSG.RENAME_FORBIDDEN;
    }
    if (reason === "not_found") {
      return EDITOR_MSG.RENAME_NOT_FOUND;
    }
    return EDITOR_MSG.RENAME_FAILED;
  }

  async function handleRename(): Promise<void> {
    if (contentId == null) {
      return;
    }
    if (!canRenameFromEditor(mode)) {
      setRenameDone(false);
      setRenameErrorDetail("");
      setRenameErrorKey(EDITOR_MSG.RENAME_UNAVAILABLE);
      return;
    }
    const wanted = renameName.trim();
    if (renameNameContainsNul(renameName) || renameNameContainsNul(wanted)) {
      setRenameDone(false);
      setRenameErrorDetail("");
      setRenameErrorKey(EDITOR_MSG.RENAME_NAME_NUL);
      return;
    }
    if (!wanted || wanted.includes("/") || wanted.includes("\\")) {
      setRenameDone(false);
      setRenameErrorDetail("");
      setRenameErrorKey(EDITOR_MSG.RENAME_BAD_REQUEST);
      return;
    }
    setRenameBusy(true);
    setRenameDone(false);
    setRenameErrorKey(null);
    setRenameErrorDetail("");
    const itemId = String(contentId);
    try {
      const located = await loadItemLocation(itemId);
      const itemPath = String(located?.path ?? "").trim();
      if (!itemPath) {
        setRenameErrorKey(EDITOR_MSG.RENAME_NO_FOLDER);
        return;
      }
      await renameItem(itemPath, wanted);
      const refreshed = await loadFields(itemId);
      const loaded = editorListingName(refreshed);
      if (!renameLanded(wanted, loaded)) {
        setRenameErrorKey(EDITOR_MSG.RENAME_FAILED);
        return;
      }
      setPayload(refreshed);
      setRenameName(loaded);
      setDraft((prev) => ({ ...prev, sys_title: loaded }));
      setRenameDone(true);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      const reason = editorRenameErrorReason(err);
      const errorKey = renameErrorKeyFor(reason);
      setRenameErrorKey(errorKey);
      setRenameErrorDetail(formatApiError(err, message(errorKey)));
      setRenameDone(false);
    } finally {
      setRenameBusy(false);
    }
  }

  function moveErrorKeyFor(
    reason: ReturnType<typeof editorMoveErrorReason>,
  ): string {
    if (reason === "forbidden") {
      return EDITOR_MSG.MOVE_FORBIDDEN;
    }
    if (reason === "not_found") {
      return EDITOR_MSG.MOVE_NOT_FOUND;
    }
    if (reason === "conflict") {
      return EDITOR_MSG.MOVE_CONFLICT;
    }
    return EDITOR_MSG.MOVE_FAILED;
  }

  async function handleMoveOpen(): Promise<void> {
    if (contentId == null) {
      return;
    }
    if (!canMoveFromEditor(mode)) {
      setMoveErrorDetail("");
      setMoveErrorKey(EDITOR_MSG.MOVE_UNAVAILABLE);
      return;
    }
    setMoveBusy(true);
    setMoveDone(false);
    setMoveErrorKey(null);
    setMoveErrorDetail("");
    try {
      const located = await loadItemLocation(String(contentId));
      const parent = parentFolderOfItemPath(located.path);
      if (!parent) {
        setMoveErrorKey(EDITOR_MSG.MOVE_NOT_FOUND);
        setMoveErrorDetail("");
        return;
      }
      setMoveSourceParent(parent);
      setMoveOpen(true);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      const reason = editorMoveErrorReason(err);
      setMoveErrorKey(moveErrorKeyFor(reason));
      setMoveErrorDetail(formatApiError(err, message(moveErrorKeyFor(reason))));
    } finally {
      setMoveBusy(false);
    }
  }

  async function handleMovePick(targetFolderPath: string): Promise<void> {
    setMoveOpen(false);
    if (contentId == null || !canMoveFromEditor(mode)) {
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
    setMoveBusy(true);
    setMoveDone(false);
    setMoveErrorKey(null);
    setMoveErrorDetail("");
    try {
      const located = await loadItemLocation(String(contentId));
      const source = String(located.path ?? "").trim();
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
      setMoveSourceParent(target);
      setMoveDone(true);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      const reason = editorMoveErrorReason(err);
      setMoveErrorKey(moveErrorKeyFor(reason));
      setMoveErrorDetail(formatApiError(err, message(moveErrorKeyFor(reason))));
    } finally {
      setMoveBusy(false);
    }
  }

  function recycleErrorKeyFor(
    reason: ReturnType<typeof editorRecycleErrorReason> | "folder",
  ): string {
    if (reason === "forbidden") {
      return EDITOR_MSG.RECYCLE_FORBIDDEN;
    }
    if (reason === "not_found") {
      return EDITOR_MSG.RECYCLE_NOT_FOUND;
    }
    if (reason === "conflict") {
      return EDITOR_MSG.RECYCLE_CONFLICT;
    }
    if (reason === "folder") {
      return EDITOR_MSG.RECYCLE_FOLDER;
    }
    return EDITOR_MSG.RECYCLE_FAILED;
  }

  async function handleRecycle(): Promise<void> {
    if (contentId == null || !canRecycleFromEditor(mode)) {
      setRecycleErrorDetail("");
      setRecycleErrorKey(EDITOR_MSG.RECYCLE_UNAVAILABLE);
      return;
    }
    const confirmFn = confirmRecycle ?? editorConfirmDialogs.confirm;
    if (!(await confirmFn(message(EDITOR_MSG.CONFIRM_RECYCLE)))) {
      return;
    }
    requestLeave(() => {
      void continueRecycle();
    });
  }

  /**
   * Post-guard half of {@code handleRecycle}. Split out so the
   * unsaved-changes dialog (#7523) can run it as the pending leave action.
   *
   * Kept flat on purpose (#7548): the resolve/recycle/navigate attempt and
   * the failure mapping live in the helpers below so this orchestrator
   * stays under the cognitive-complexity gate.
   */
  async function continueRecycle(): Promise<void> {
    if (contentId == null || !canRecycleFromEditor(mode)) {
      return;
    }
    setRecycleBusy(true);
    resetRecycleOutcome();
    const itemId = String(contentId);
    try {
      await runRecycleAttempt(itemId);
    } catch (err) {
      reportRecycleFailure(err);
    } finally {
      setRecycleBusy(false);
    }
  }

  /** Clears the previous recycle outcome before a new attempt starts. */
  function resetRecycleOutcome(): void {
    setRecycledContentId(null);
    setRecycleErrorKey(null);
    setRecycleErrorDetail("");
  }

  /**
   * Resolves the recycle target, recycles it, and navigates the editor to
   * view mode. Throws session/API failures to {@code reportRecycleFailure};
   * an unresolvable path reports inline and returns normally.
   */
  async function runRecycleAttempt(itemId: string): Promise<void> {
    const target = await resolveRecycleTarget(itemId);
    const resolved = editorRecycleItemPath(target);
    if (!resolved.ok) {
      setRecycleErrorKey(recycleErrorKeyFor(resolved.reason));
      setRecycleErrorDetail("");
      return;
    }
    await recycleItem(resolved.path);
    setRecycledContentId(contentId);
    const next = new URLSearchParams(params);
    next.delete("contentId");
    next.set("mode", "view");
    next.delete("warningMessage");
    setSearchParams(next);
  }

  /** Maps a recycle attempt failure onto the recycle error notice. */
  function reportRecycleFailure(err: unknown): void {
    if (isSessionRedirectError(err)) {
      return;
    }
    const reason = editorRecycleErrorReason(err);
    setRecycleErrorKey(recycleErrorKeyFor(reason));
    setRecycleErrorDetail(
      formatApiError(err, message(recycleErrorKeyFor(reason))),
    );
  }

  /**
   * Focus the recycle error when a recycle failure lands (#6773). A 404
   * (missing item) or 409 (in use / checked out) failure otherwise leaves
   * focus on the Recycle trigger while the notice is further down the
   * status stack; authors using a screen reader or keyboard land on what
   * just failed instead. Mirrors the compare-results focus above.
   */
  useEffect(() => {
    if (recycleErrorKey != null) {
      if (recycleErrorRef.current != null) {
        recycleErrorRef.current.focus();
      } else {
        focusRecycleError();
      }
    }
  }, [recycleErrorKey]);

  useEffect(() => {
    if (!createOpen || !canCreateFromEditor(mode)) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const types = await loadContentTypes();
        if (!cancelled) {
          setCreateTypes(types);
        }
      } catch {
        if (!cancelled) {
          setCreateTypes([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [createOpen, mode, loadContentTypes]);

  async function handleCreate(): Promise<void> {
    const validated = validateEditorCreateInput(
      mode,
      createType,
      createFolder,
      createName,
    );
    if (!validated.ok) {
      setCreateErrorDetail("");
      setCreateErrorKey(validated.errorKey);
      return;
    }
    requestLeave(() => {
      void continueCreate(validated.req);
    });
  }

  /**
   * Post-guard half of {@code handleCreate}. Split out so the
   * unsaved-changes dialog (#7523) can run it as the pending leave action.
   */
  async function continueCreate(req: ItemCreateRequest): Promise<void> {
    setCreateBusy(true);
    setCreateErrorKey(null);
    setCreateErrorDetail("");
    try {
      const result = await createItem(req);
      const nextId = parseCreateLandingContentId(result.itemId);
      if (nextId == null) {
        setCreateErrorKey(EDITOR_MSG.CREATE_FAILED);
        setCreateErrorDetail("Create result was missing item id");
        return;
      }
      setCreateOpen(false);
      createdItemIdRef.current = String(nextId);
      switchOpenItem(nextId, "edit", true);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      const reason = editorCreateErrorReason(err);
      const errorKey = editorCreateErrorKey(reason);
      setCreateErrorKey(errorKey);
      setCreateErrorDetail(formatApiError(err, message(errorKey)));
    } finally {
      setCreateBusy(false);
    }
  }

  function lockErrorKeyFor(
    reason: ReturnType<typeof editorLockErrorReason>,
    kind: "in" | "out" | "force",
  ): string {
    if (kind === "force") {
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
    if (reason === "forbidden") {
      return kind === "in" ? EDITOR_MSG.CHECKIN_FORBIDDEN : EDITOR_MSG.CHECKOUT_FORBIDDEN;
    }
    if (reason === "conflict") {
      return kind === "in" ? EDITOR_MSG.CHECKIN_CONFLICT : EDITOR_MSG.CHECKOUT_CONFLICT;
    }
    return kind === "in" ? EDITOR_MSG.CHECKIN_FAILED : EDITOR_MSG.CHECKOUT_FAILED;
  }

  async function handleCheckout(): Promise<void> {
    // Lock actions serialize with the post-schedule refresh (#9212 Codex
    // P2 round 6): a check-out/check-in landing mid-refresh would be
    // overwritten (or undo the author's lock action) when the refresh's
    // re-check-out continuation applies its older lock information.
    if (
      contentId == null ||
      !canUseEditorCheckoutActions(mode) ||
      postScheduleRefreshBusy
    ) {
      return;
    }
    setLockBusy(true);
    setLockErrorKey(null);
    setLockErrorDetail("");
    try {
      const info = await checkout(String(contentId));
      setCheckoutOk(true);
      const nextLock = (info?.checkOutUser ?? "").trim();
      const nextSession = (info?.currentUser ?? "").trim();
      setRestLockUser(nextLock);
      if (nextLock) {
        setLockUser(nextLock);
      }
      if (nextSession) {
        setSessionUser(nextSession);
      }
      if (
        !isCheckedOutToSelf(
          nextLock,
          nextSession,
          payload?.checkoutUser,
          true,
        )
      ) {
        setLockErrorKey(EDITOR_MSG.CHECKOUT_CONFLICT);
      }
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      const reason = editorLockErrorReason(err);
      setLockErrorKey(lockErrorKeyFor(reason, "out"));
      setLockErrorDetail(formatApiError(err, message(lockErrorKeyFor(reason, "out"))));
    } finally {
      setLockBusy(false);
    }
  }

  async function handleCheckin(): Promise<void> {
    if (contentId == null || postScheduleRefreshBusy) {
      return;
    }
    const missing = requiredErrorsForDraft();
    if (Object.keys(missing).length > 0) {
      setFieldErrors(missing);
      persistFieldErrorAnchors(missing);
      setSaveErrorKey(EDITOR_MSG.REQUIRED_CHECKIN);
      setSaveErrorDetail("");
      queueFocusFirstInvalid(missing);
      return;
    }
    setCheckinComment("");
    setCheckinPrompt(true);
  }

  function cancelCheckin(): void {
    setCheckinPrompt(false);
    setCheckinComment("");
  }

  async function confirmCheckin(): Promise<void> {
    if (contentId == null || postScheduleRefreshBusy) {
      return;
    }
    const comment = checkinComment.trim();
    if (checkinCommentContainsNul(checkinComment)) {
      setLockErrorKey(EDITOR_MSG.CHECKIN_COMMENT_NUL);
      setLockErrorDetail("");
      return;
    }
    // The comment prompt is not modal — the draft stays editable behind it —
    // so re-validate required fields at confirm time (#7433). An item emptied
    // after the prompt opened stays blocked: inline errors name the fields,
    // focus moves to the first one, and no check-in request is sent.
    const missing = requiredErrorsForDraft();
    if (Object.keys(missing).length > 0) {
      setFieldErrors(missing);
      persistFieldErrorAnchors(missing);
      setSaveErrorKey(EDITOR_MSG.REQUIRED_CHECKIN);
      setSaveErrorDetail("");
      queueFocusFirstInvalid(missing);
      return;
    }
    setLockBusy(true);
    setLockErrorKey(null);
    setLockErrorDetail("");
    try {
      await checkin(String(contentId), comment.length > 0 ? comment : undefined);
      setCheckinPrompt(false);
      setCheckinComment("");
      setLockUser("");
      try {
        const refreshed = await loadFields(String(contentId));
        setPayload(refreshed);
      } catch {
        // A failed reload must not invent a revision id.
      }
      if (typeof window !== "undefined") {
        window.close();
      }
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      const reason = editorLockErrorReason(err);
      setLockErrorKey(lockErrorKeyFor(reason, "in"));
      setLockErrorDetail(formatApiError(err, message(lockErrorKeyFor(reason, "in"))));
    } finally {
      setLockBusy(false);
    }
  }

  async function handleForceCheckin(): Promise<void> {
    const owner = (restLockUser || lockUser || payload?.checkoutUser || "").trim();
    if (
      contentId == null ||
      postScheduleRefreshBusy ||
      !canForceCheckInFromEditor(mode, owner, sessionUser)
    ) {
      return;
    }
    const confirmFn = confirmForceCheckin ?? editorConfirmDialogs.confirm;
    if (
      !(await confirmFn(
        formatLockOwnerNotice(message(EDITOR_MSG.CONFIRM_FORCE_CHECKIN), owner),
      ))
    ) {
      return;
    }
    setLockBusy(true);
    setLockErrorKey(null);
    setLockErrorDetail("");
    try {
      await forceCheckin(String(contentId));
      setRestLockUser("");
      setLockUser("");
      setCheckoutOk(false);
      setPayload((prev) => (prev ? { ...prev, checkoutUser: "" } : prev));
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      const reason = editorLockErrorReason(err);
      const errorKey = lockErrorKeyFor(reason, "force");
      setLockErrorKey(errorKey);
      setLockErrorDetail(formatApiError(err, message(errorKey)));
    } finally {
      setLockBusy(false);
    }
  }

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

  async function handleRestoreOpen(): Promise<void> {
    if (
      contentId == null ||
      !canRestoreFromEditor(mode) ||
      postScheduleRefreshBusy
    ) {
      return;
    }
    setRestoreOpen((prev) => !prev);
    setRestoreLoadErrorKey(null);
    setRestoreErrorKey(null);
    setRestoreErrorDetail("");
    setRestoreDone(false);
    setCompareResult(null);
    setCompareFieldRestored(null);
    setCompareFieldUnavailable(false);
    setCompareErrorKey(null);
    setCompareErrorDetail("");
    if (restoreOpen) {
      return;
    }
    setRestoreBusy(true);
    try {
      const summary = await loadRevisions(String(contentId));
      const selection = restoreOpenSelection(summary);
      setRestoreRevisions(selection.revisions);
      setRestoreRestorable(selection.restorable);
      setRestoreSelected(selection.selected);
      setCompareLeft(selection.compareLeft);
      setCompareRight(selection.compareRight);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      setRestoreLoadErrorKey(EDITOR_MSG.RESTORE_LOAD_FAILED);
      setRestoreRevisions([]);
      setRestoreRestorable(false);
      setRestoreSelected("");
      setCompareLeft("");
      setCompareRight("");
    } finally {
      setRestoreBusy(false);
    }
  }

  async function loadWorkflowHistory(): Promise<void> {
    if (contentId == null || !canViewWorkflowHistoryFromEditor(mode)) {
      return;
    }
    setWorkflowHistoryLoadErrorKey(null);
    setWorkflowHistoryLoadErrorDetail("");
    setWorkflowHistoryBusy(true);
    try {
      const summary = await loadRevisions(String(contentId));
      setWorkflowHistoryComments(workflowHistoryEntries(summary));
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      setWorkflowHistoryComments([]);
      setWorkflowHistoryLoadErrorKey(EDITOR_MSG.WORKFLOW_HISTORY_LOAD_FAILED);
      setWorkflowHistoryLoadErrorDetail(
        formatApiError(err, message(EDITOR_MSG.WORKFLOW_HISTORY_LOAD_FAILED)),
      );
    } finally {
      setWorkflowHistoryBusy(false);
    }
  }

  async function handleWorkflowHistoryOpen(): Promise<void> {
    if (contentId == null || !canViewWorkflowHistoryFromEditor(mode)) {
      return;
    }
    setWorkflowHistoryOpen((prev) => !prev);
    if (workflowHistoryOpen) {
      return;
    }
    await loadWorkflowHistory();
  }

  async function loadScheduledTransitionsDates(): Promise<void> {
    if (contentId == null || !canViewScheduledTransitionsFromEditor(mode)) {
      return;
    }
    const itemId = String(contentId);
    const scheduleGuard = captureScheduleGuard(itemId);
    const isCurrentItem = (): boolean =>
      isScheduleGuardCurrent(scheduleGuard);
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
    if (contentId == null || !canViewScheduledTransitionsFromEditor(mode)) {
      return;
    }
    setScheduledTransitionsOpen((prev) => !prev);
    if (scheduledTransitionsOpen) {
      return;
    }
    await loadScheduledTransitionsDates();
  }

  function compareErrorKeyFor(
    reason: ReturnType<typeof editorRevisionErrorReason>,
  ): string {
    if (reason === "forbidden") {
      return EDITOR_MSG.COMPARE_FORBIDDEN;
    }
    if (reason === "not_found") {
      return EDITOR_MSG.COMPARE_NOT_FOUND;
    }
    return EDITOR_MSG.COMPARE_FAILED;
  }

  async function handleCompareRevisions(): Promise<void> {
    if (contentId == null || !canRestoreFromEditor(mode)) {
      return;
    }
    const selection = revisionCompareSelection(compareLeft, compareRight);
    setCompareResult(null);
    setCompareNavIndex(0);
    setCompareFieldRestored(null);
    setCompareFieldUnavailable(false);
    if (!selection.ok) {
      setCompareErrorKey(
        selection.reason === "same"
          ? EDITOR_MSG.COMPARE_SAME
          : EDITOR_MSG.COMPARE_NEED_TWO,
      );
      setCompareErrorDetail("");
      return;
    }
    setCompareBusy(true);
    setCompareErrorKey(null);
    setCompareErrorDetail("");
    try {
      const result = await compareRevisions(
        String(contentId),
        selection.left,
        selection.right,
      );
      setCompareResult(result);
      setCompareNavIndex(0);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      const reason = editorRevisionErrorReason(err);
      const errorKey = compareErrorKeyFor(reason);
      setCompareErrorKey(errorKey);
      setCompareErrorDetail(formatApiError(err, message(errorKey)));
    } finally {
      setCompareBusy(false);
    }
  }

  /**
   * Field-level restore (#6080, #6475): copy one compare row value into the
   * local draft. Nothing is written until the author saves, so a compare-time
   * misclick never touches the server and Cancel/close still asks first. The
   * stored notice names the source revision so the author can tell afterwards
   * whether the older or the newer value landed in the draft.
   */
  function handleRestoreCompareField(
    name: string,
    value: string,
    revId: number,
  ): void {
    if (!canEdit) {
      setCompareFieldRestored(null);
      setCompareFieldUnavailable(true);
      return;
    }
    const field = name.trim();
    setDraft((current) => applyRevisionFieldValue(current, name, value));
    setCompareFieldUnavailable(false);
    setCompareFieldRestored(field ? { field, revId } : null);
  }

  /**
   * Step keyboard/screen-reader focus through the changed compare rows
   * (#6597). The live status announces "Change X of Y: field" on every
   * step; the buttons clamp at the ends instead of wrapping so the
   * position stays predictable. Unchanged rows are never stops.
   */
  function handleCompareNav(delta: 1 | -1): void {
    const names = changedCompareFieldNames(compareResult?.fields);
    if (names.length === 0) {
      return;
    }
    const next = Math.min(
      Math.max(compareNavIndex + delta, 0),
      names.length - 1,
    );
    compareNavFocusPending.current = names[next] ?? null;
    setCompareNavIndex(next);
  }

  /** Changed compare rows in table order — the diff navigation stops (#6597). */
  const changedCompareNames = changedCompareFieldNames(compareResult?.fields);

  /**
   * Focus the compare results when a new diff arrives, and the restore
   * notice when a field value lands in the draft (#6475). Authors using a
   * screen reader or keyboard land on what just changed instead of staying
   * on the Run button. Errors already use role="alert" and keep focus.
   */
  useEffect(() => {
    if (compareResult != null) {
      compareResultsRef.current?.focus();
    }
  }, [compareResult]);
  /**
   * Post-commit diff-navigation focus (#7711). Consumes the pending row name
   * recorded by handleCompareNav so focus moves after the navigation render
   * commits. Guarded on the pending ref (not the index) so the compare-run
   * commit — which resets the index without navigating — keeps focus on the
   * results region per #6475.
   */
  useEffect(() => {
    const name = compareNavFocusPending.current;
    if (name == null || compareResult == null) {
      return;
    }
    compareNavFocusPending.current = null;
    compareRowRefs.current.get(name)?.focus();
  }, [compareNavIndex, compareResult]);
  useEffect(() => {
    if (compareFieldRestored != null) {
      compareRestoredRef.current?.focus();
    }
  }, [compareFieldRestored]);

  async function handleRestoreConfirm(): Promise<void> {
    if (contentId == null || postScheduleRefreshBusy) {
      return;
    }    if (!canRestoreFromEditor(mode)) {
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
    const confirmFn = confirmRestore ?? editorConfirmDialogs.confirm;
    const body = restoreRevisionConfirmBody(
      summarizeRevisionRow(selectedRev),
      payload?.name ?? "",
    );
    if (!(await confirmFn(`${message(EDITOR_MSG.RESTORE_CONFIRM)} ${body}`))) {
      return;
    }
    setRestoreBusy(true);
    setRestoreErrorKey(null);
    setRestoreErrorDetail("");
    setRestoreDone(false);
    try {
      const itemId = String(contentId);
      // Invalidate any refresh that started before this restore (#9212
      // Codex P2 round 8): its late reads must not overwrite the restored
      // payload/draft. Clear busy here because a superseded refresh
      // never clears the shared flag itself.
      scheduleRefreshGenRef.current += 1;
      setPostScheduleRefreshBusy(false);
      await restoreRevision(itemId, revId);
      const refreshed = await loadFields(itemId);
      // Restore discards draft edits by design (#9212 Codex P2 round 7):
      // close any schedule-refresh template window so its preservation
      // cannot resurrect the pre-restore template choice.
      pageTemplatePreserveRef.current = false;
      pageTemplateRefreshWindowRef.current = false;
      setPageTemplateLookupBusy(false);
      setPayload(refreshed);
      syncChildDraft(refreshed);
      setDraft(
        Object.fromEntries(
          refreshed.fields.map((f) => [f.name, fieldValueAsString(f.value)]),
        ),
      );
      setPendingFiles({});
      setFieldErrors({});
      clearPersistedFieldErrorAnchors();
      setSaveErrorKey(null);
      setSaveErrorDetail("");
      setRestoreDone(true);
      setRestoreOpen(false);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      const reason = editorRevisionErrorReason(err);
      const errorKey = restoreErrorKeyFor(reason);
      setRestoreErrorKey(errorKey);
      setRestoreErrorDetail(formatApiError(err, message(errorKey)));
    } finally {
      setRestoreBusy(false);
    }
  }

  const heldBySelf = isCheckedOutToSelf(
    restLockUser,
    sessionUser,
    payload?.checkoutUser,
    checkoutOk,
  );
  const canEdit = !readOnly && !promote && heldBySelf;
  const draftDirty = editorDraftIsDirty(
    payload?.fields,
    draft,
    pendingFiles,
    pendingClears,
    schemaReadOnlyNames,
  ) || childDraftIsDirty(payload?.childTables, childTables);
  const showRevert = canEdit && canRevertFromEditor(mode, draftDirty);
  /**
   * Item name for the autosave discard confirm (#6416). Falls back to the
   * content id when the payload has no display name yet.
   */
  const autosaveItemName =
    (payload?.name ?? "").trim() || (contentId != null ? String(contentId) : "");
  /**
   * Autosave mirror (#6076): while the form is dirty in Edit mode the text
   * draft is mirrored to localStorage so a reload can offer recovery. A
   * clean form clears the entry so a revert or save never resurfaces a
   * stale banner. Binary picks are not serializable and stay out.
   *
   * <p>(#6416) While the recovery notice (or its discard confirm) is still
   * offered the entry is left alone: the form is clean by definition right
   * after a reload, and clearing here would destroy the very draft the
   * notice offers — cancelling the discard confirm must keep a later
   * reload able to offer restore.</p>
   */
  useEffect(() => {
    if (contentId == null || payload == null || !canEdit) {
      return;
    }
    const itemId = String(contentId);
    if (draftDirty) {
      writeAutosavedEditorDraft(
        browserAutosaveStorage(),
        itemId,
        draft,
        visibleEditorRevision(payload.revision),
        childTables,
      );
    } else if (autosaveNotice == null && !autosaveDiscarded) {
      clearAutosavedEditorDraft(browserAutosaveStorage(), itemId);
    }
  }, [
    contentId,
    payload,
    draft,
    draftDirty,
    canEdit,
    autosaveNotice,
    autosaveDiscarded,
    childTables,
  ]);
  const checkoutOwner = (
    restLockUser ||
    lockUser ||
    payload?.checkoutUser ||
    ""
  ).trim();
  const showCheckoutAction =
    canUseEditorCheckoutActions(mode) && contentId != null && !heldBySelf;
  const showForceCheckin = canForceCheckInFromEditor(
    mode,
    checkoutOwner,
    sessionUser,
  );
  const publishKind = resolveEditorPublishKind(payload?.contentType, {
    id: contentId != null ? String(contentId) : "",
    allowedTemplateCount,
  });
  const itemClass = classifyContentItem({ contentType: payload?.contentType });
  const itemHost = resolveContentItemHost(
    { contentType: payload?.contentType },
    "edit",
  );
  const showPublish = canPublishFromEditor(mode, publishKind);
  const showIncrementalApprove =
    mode === "edit" && contentId != null && payload != null;
  const approveRejectTriggers = resolveApproveRejectTriggers(workflowTriggers);
  const showApproveRejectBar =
    mode === "edit" &&
    contentId != null &&
    payload != null &&
    (approveRejectTriggers.approve != null ||
      approveRejectTriggers.reject != null);
  const showStage = canStageFromEditor(mode, publishKind);
  const showRemoveFromStaging = canRemoveFromStagingFromEditor(mode, publishKind);
  const showTakedown = canTakedownFromEditor(mode, publishKind);
  const showPublishHistory = canViewPublishHistoryFromEditor(mode, publishKind);
  const showPreview = canPreviewFromEditor(mode, publishKind);
  const previewChoices = useMemo(
    () =>
      numericPreviewTemplates(
        pageTemplateChoices.length > 0
          ? pageTemplateChoices
          : templatesFromContentType(loadedAllowedTemplates ?? undefined),
      ),
    [pageTemplateChoices, loadedAllowedTemplates],
  );
  const showCopy = canCopyFromEditor(mode) && contentId != null;
  const showOpenFolder = contentId != null;
  const showRename = canRenameFromEditor(mode) && contentId != null;
  const showMove = canMoveFromEditor(mode) && contentId != null;
  const showRecycle = canRecycleFromEditor(mode) && contentId != null;
  /**
   * Item name for the recycle error notice (#6773). Falls back to the
   * content id when the payload has no display name yet, mirroring
   * {@code autosaveItemName} below.
   */
  const recycleItemName =
    (payload?.name ?? "").trim() || (contentId != null ? String(contentId) : "");
  const showRestore = canRestoreFromEditor(mode) && contentId != null;
  const showWorkflowHistory =
    canViewWorkflowHistoryFromEditor(mode) && contentId != null;
  const showDelegation = canEdit && contentId != null;
  const showScheduledTransitions =
    canViewScheduledTransitionsFromEditor(mode) && contentId != null;
  const showCreate = canCreateFromEditor(mode);

  return (
    <div
      className={styles.root}
      data-testid="editor-host"
      data-item-class={itemClass}
      data-item-host={itemHost}
    >
      {editorConfirmDialogs.element}
      <header className={styles.bar} data-testid="editor-overlay">
        <span className={styles.title}>{message(EDITOR_MSG.TITLE)}</span>
        <span className={styles.badge}>{message(badgeKey(mode))}</span>
        {contentId != null ? (
          <span className={styles.meta} data-testid="editor-content-id">
            {message(EDITOR_MSG.CONTENT_ID)} {contentId}
          </span>
        ) : null}
        {visibleEditorRevision(payload?.revision) != null ? (
          <span className={styles.meta} data-testid="editor-revision">
            {message(EDITOR_MSG.REVISION)} {visibleEditorRevision(payload?.revision)}
          </span>
        ) : null}
        {payload?.contentType ? (
          <span className={styles.meta} data-testid="editor-content-type">
            {message(EDITOR_MSG.TYPE_LABEL)} {payload.contentType}
          </span>
        ) : null}
        {pageTemplateChoices.length > 0 ? (
          <label className={styles.meta} data-testid="editor-page-template-label">
            {message(EDITOR_MSG.PAGE_TEMPLATE)}
            <select
              className={styles.input}
              data-testid="editor-page-template"
              value={pageTemplateId}
              disabled={
                !canEdit || saving || loading || pageTemplateChoices.length < 2
              }
              onChange={(e) => {
                pageTemplateChoiceItemRef.current =
                  contentId != null ? String(contentId) : null;
                setPageTemplateId(e.target.value);
              }}
            >
              {pageTemplateChoices.map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {choice.name || choice.id}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {(lockUser || payload?.checkoutUser) ? (
          <span className={styles.meta} data-testid="editor-checkout-user">
            {message(EDITOR_MSG.CHECKOUT)} {lockUser || payload?.checkoutUser}
          </span>
        ) : null}
        <div className={styles.actions}>
          {saved ? (
            <span className={styles.meta} data-testid="editor-saved">
              {message(EDITOR_MSG.SAVED)}
            </span>
          ) : null}
          {/*
            Transition result (#7134, parent #4532): the status region
            stays mounted and only its text changes. A live region mounted
            together with its text is missed by most SR/browser combos, so
            the completion announcement would be unreliable (same pattern
            as the publish/takedown loading rows, #7087/#7125).
          */}
          <span
            className={styles.meta}
            role="status"
            tabIndex={-1}
            data-testid="editor-workflow-done"
          >
            {workflowDone ? message(EDITOR_MSG.WORKFLOW_DONE) : ""}
          </span>          {workflowDone && workflowDelegatedTo.length > 0 ? (
            <span className={styles.meta} data-testid="editor-workflow-delegated">
              {formatDelegationNotice(
                message(EDITOR_MSG.WORKFLOW_DELEGATED),
                workflowDelegatedTo,
              )}
            </span>
          ) : null}
          {approveRejectDone != null ? (
            <span className={styles.meta} data-testid="editor-approve-reject-done">
              {message(
                approveRejectDone === "approve"
                  ? EDITOR_MSG.APPROVE_REJECT_DONE_APPROVE
                  : EDITOR_MSG.APPROVE_REJECT_DONE_REJECT,
              )}
            </span>
          ) : null}
          {/*
            Publish result (#7135, parent #4532): the status region stays
            mounted and only its text changes. A live region mounted
            together with its text is missed by most SR/browser combos, so
            the completion announcement would be unreliable (same pattern
            as the workflow transition result, #7134).
          */}
          <span
            className={styles.meta}
            role="status"
            tabIndex={-1}
            data-testid="editor-publish-done"
          >
            {publishDone ? message(EDITOR_MSG.PUBLISH_DONE) : ""}
          </span>
          {scheduleDone ? (
            <span className={styles.meta} data-testid="editor-schedule-done">
              {message(EDITOR_MSG.SCHEDULE_DONE)}
            </span>
          ) : null}
          {clearScheduleDone ? (
            <span className={styles.meta} data-testid="editor-clear-schedule-done">
              {message(EDITOR_MSG.CLEAR_SCHEDULE_DONE)}
            </span>
          ) : null}
          {scheduleRefreshError ? (
            <span
              className={styles.meta}
              role="alert"
              data-testid="editor-schedule-refresh-error"
            >
              {scheduleRefreshError}{" "}
              <button
                type="button"
                className={styles.button}
                data-testid="editor-schedule-refresh-retry"
                disabled={postScheduleRefreshBusy}
                onClick={() => void handleRetryScheduleRefresh()}
              >
                {message(EDITOR_MSG.LOAD_RETRY)}
              </button>
            </span>
          ) : null}
          {incrementalApproved ? (
            <span className={styles.meta} data-testid="editor-incremental-approved">
              {message(EDITOR_MSG.APPROVE_INCREMENTAL_DONE)}
            </span>
          ) : null}
          {incrementalUnapproved ? (
            <span className={styles.meta} data-testid="editor-incremental-unapproved">
              {message(EDITOR_MSG.UNAPPROVE_INCREMENTAL_DONE)}
            </span>
          ) : null}
          {incrementalRemoved ? (
            <span className={styles.meta} data-testid="editor-incremental-removed">
              {message(EDITOR_MSG.REMOVE_INCREMENTAL_DONE)}
            </span>
          ) : null}
          {/*
            Stage/takedown/preview results (#7169, parent #4532): each status
            region stays mounted and only its text changes. A live region
            mounted together with its text is missed by most SR/browser
            combos, so the completion announcement would be unreliable (same
            pattern as the workflow transition result, #7134, and the publish
            result, #7135).
          */}
          <span
            className={styles.meta}
            role="status"
            tabIndex={-1}
            data-testid="editor-stage-done"
          >
            {stageDone ? message(EDITOR_MSG.STAGE_DONE) : ""}
          </span>
          <span
            className={styles.meta}
            role="status"
            tabIndex={-1}
            data-testid="editor-unstage-done"
          >
            {unstageDone ? message(EDITOR_MSG.REMOVE_FROM_STAGING_DONE) : ""}
          </span>
          <span
            className={styles.meta}
            role="status"
            tabIndex={-1}
            data-testid="editor-takedown-done"
          >
            {takedownDone ? message(EDITOR_MSG.TAKEDOWN_DONE) : ""}
          </span>
          <span
            className={styles.meta}
            role="status"
            tabIndex={-1}
            data-testid="editor-preview-done"
          >
            {previewDone ? message(EDITOR_MSG.PREVIEW_DONE) : ""}
          </span>
          {closedAfterRecycle ? (
            <span className={styles.meta} data-testid="editor-recycle-done">
              {message(EDITOR_MSG.RECYCLED)}
            </span>
          ) : null}
          {canEdit ? (
            <button
              type="button"
              ref={saveButtonRef}
              className={`${styles.button} ${styles.buttonPrimary}`}
              data-testid="editor-save"
              disabled={
                saving ||
                loading ||
                payload == null ||
                pageTemplateLookupBusy ||
                postScheduleRefreshBusy ||
                scheduleRefreshError != null
              }
              onClick={() => void handleSave()}
            >
              {message(saving ? EDITOR_MSG.SAVING : EDITOR_MSG.SAVE)}
            </button>
          ) : null}
          {canEdit ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-save-close"
              disabled={
                saving ||
                loading ||
                payload == null ||
                pageTemplateLookupBusy ||
                postScheduleRefreshBusy ||
                scheduleRefreshError != null
              }
              onClick={() => void handleSaveAndClose()}
            >
              {message(saving ? EDITOR_MSG.SAVING : EDITOR_MSG.SAVE_AND_CLOSE)}
            </button>
          ) : null}
          {showRevert ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-review-open"
              disabled={saving || loading || payload == null}
              onClick={(e) => openReview(e.currentTarget)}
            >
              {message(EDITOR_MSG.REVIEW_OPEN)}
            </button>
          ) : null}
          {showRevert ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-revert"
              disabled={saving || loading || payload == null}
              onClick={handleRevert}
            >
              {message(EDITOR_MSG.REVERT)}
            </button>
          ) : null}
          {showPublish ? (
            <button
              type="button"
              ref={publishButtonRef}
              className={styles.button}
              data-testid="editor-publish-now"
              disabled={
                publishBusy ||
                publishOpen ||
                postScheduleRefreshBusy ||
                loading ||
                payload == null ||
                saving
              }
              onClick={(e) => {
                captureDialogOpener(e.currentTarget);
                handleOpenPublish();
              }}
            >
              {message(publishBusy ? EDITOR_MSG.PUBLISHING : EDITOR_MSG.PUBLISH_NOW)}
            </button>
          ) : null}
          {showPublish ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-schedule"
              disabled={
                scheduleBusy ||
                scheduleSaving ||
                postScheduleRefreshBusy ||
                loading ||
                payload == null ||
                saving
              }
              onClick={() => void handleOpenSchedule()}
            >
              {message(
                scheduleBusy ? EDITOR_MSG.SCHEDULE_LOADING : EDITOR_MSG.SCHEDULE,
              )}
            </button>
          ) : null}
          {showPublish ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-clear-schedule"
              disabled={
                clearScheduleBusy ||
                clearScheduleSaving ||
                scheduleBusy ||
                scheduleSaving ||
                postScheduleRefreshBusy ||
                loading ||
                payload == null ||
                saving
              }
              onClick={() => void handleOpenClearSchedule()}
            >
              {message(
                clearScheduleBusy
                  ? EDITOR_MSG.CLEAR_SCHEDULE_LOADING
                  : EDITOR_MSG.CLEAR_SCHEDULE,
              )}
            </button>
          ) : null}
          {showIncrementalApprove ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-incremental-approve"
              disabled={
                incrementalApproveBusy ||
                incrementalUnapproveBusy ||
                incrementalUnapproveOpen ||
                incrementalRemoveBusy ||
                incrementalRemoveOpen ||
                publishOpen ||
                postScheduleRefreshBusy ||
                loading ||
                payload == null ||
                saving
              }
              onClick={() => handleOpenIncrementalApprove()}
            >
              {message(EDITOR_MSG.APPROVE_INCREMENTAL)}
            </button>
          ) : null}
          {showIncrementalApprove ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-incremental-unapprove"
              disabled={
                incrementalUnapproveBusy ||
                incrementalApproveBusy ||
                incrementalApproveOpen ||
                publishOpen ||
                postScheduleRefreshBusy ||
                incrementalRemoveBusy ||
                incrementalRemoveOpen ||
                loading ||
                payload == null ||
                saving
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
              className={styles.button}
              data-testid="editor-incremental-remove"
              disabled={
                incrementalRemoveBusy ||
                incrementalApproveBusy ||
                incrementalApproveOpen ||
                publishOpen ||
                postScheduleRefreshBusy ||
                incrementalUnapproveBusy ||
                incrementalUnapproveOpen ||
                loading ||
                payload == null ||
                saving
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
                  className={styles.button}
                  data-testid="editor-approve-quick"
                  data-trigger={approveRejectTriggers.approve}
                  disabled={
                    approveRejectBusy ||
                    workflowBusy ||
                    saving ||
                    loading ||
                    payload == null ||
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
                  className={styles.button}
                  data-testid="editor-reject-quick"
                  data-trigger={approveRejectTriggers.reject}
                  disabled={
                    approveRejectBusy ||
                    workflowBusy ||
                    saving ||
                    loading ||
                    payload == null ||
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
          {showStage ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-stage-item"
              disabled={
                stageBusy || loading || payload == null || saving || postScheduleRefreshBusy
              }
              onClick={() => void handleStage()}
            >
              {message(stageBusy ? EDITOR_MSG.STAGING : EDITOR_MSG.STAGE)}
            </button>
          ) : null}
          {showRemoveFromStaging ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-unstage-item"
              disabled={
                unstageBusy || loading || payload == null || saving || postScheduleRefreshBusy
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
              className={styles.button}
              data-testid="editor-takedown"
              disabled={
                takedownBusy || loading || payload == null || saving || postScheduleRefreshBusy
              }
              onClick={() => void handleTakedown()}
            >
              {message(takedownBusy ? EDITOR_MSG.TAKING_DOWN : EDITOR_MSG.TAKE_DOWN)}
            </button>
          ) : null}
          {showPublishHistory ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-publishing-history"
              disabled={loading || payload == null}
              onClick={() => setHistoryOpen(true)}
            >
              {message(EDITOR_MSG.PUBLISHING_HISTORY)}
            </button>
          ) : null}
          {showMove ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-move"
              disabled={moveBusy || loading || payload == null || saving}
              onClick={() => void handleMoveOpen()}
            >
              {message(moveBusy ? EDITOR_MSG.MOVING : EDITOR_MSG.MOVE_TO_FOLDER)}
            </button>
          ) : null}
          {renameDone ? (
            <span className={styles.meta} data-testid="editor-renamed">
              {message(EDITOR_MSG.RENAMED)}
            </span>
          ) : null}
          {showRename ? (
            <label className={styles.meta}>
              {message(EDITOR_MSG.RENAME_NAME)}
              <input
                className={styles.input}
                data-testid="editor-rename-name"
                value={renameName}
                aria-invalid={
                  renameErrorKey === EDITOR_MSG.RENAME_NAME_NUL ? true : undefined
                }
                disabled={renameBusy || loading || payload == null || saving}
                onChange={(e) => setRenameName(e.target.value)}
              />
            </label>
          ) : null}
          {showRename ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-rename"
              disabled={renameBusy || loading || payload == null || saving}
              onClick={() => void handleRename()}
            >
              {message(renameBusy ? EDITOR_MSG.RENAMING : EDITOR_MSG.RENAME)}
            </button>
          ) : null}
          {showOpenFolder ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-open-folder"
              disabled={folderBusy || loading || payload == null}
              onClick={() => void handleOpenFolder()}
            >
              {message(folderBusy ? EDITOR_MSG.OPENING_FOLDER : EDITOR_MSG.OPEN_FOLDER)}
            </button>
          ) : null}
          {showCopy ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-copy-to-folder"
              ref={copyToFolderButtonRef}
              disabled={copyBusy || loading || payload == null || saving}
              onClick={() => void handleCopyToFolderOpen()}
            >
              {message(copyBusy ? EDITOR_MSG.COPYING : EDITOR_MSG.COPY_TO_FOLDER)}
            </button>
          ) : null}
          {showCopy ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-new-copy"
              disabled={copyBusy || loading || payload == null || saving}
              onClick={() => void handleCopy("copy")}
            >
              {message(copyBusy ? EDITOR_MSG.COPYING : EDITOR_MSG.NEW_COPY)}
            </button>
          ) : null}
          {showRecycle ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-recycle"
              disabled={recycleBusy || loading || payload == null || saving}
              onClick={() => void handleRecycle()}
            >
              {message(recycleBusy ? EDITOR_MSG.RECYCLING : EDITOR_MSG.RECYCLE)}
            </button>
          ) : null}
          {showCopy ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-promotable-version"
              disabled={copyBusy || loading || payload == null || saving}
              onClick={() => void handleCopy("promotable")}
            >
              {message(EDITOR_MSG.PROMOTABLE_VERSION)}
            </button>
          ) : null}
          {showCheckoutAction ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-checkout"
              disabled={
                lockBusy || loading || payload == null || postScheduleRefreshBusy
              }
              onClick={() => void handleCheckout()}
            >
              {message(EDITOR_MSG.CHECKOUT_ACTION)}
            </button>
          ) : null}
          {showForceCheckin ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-force-checkin"
              disabled={
                lockBusy || loading || payload == null || postScheduleRefreshBusy
              }
              onClick={() => void handleForceCheckin()}
            >
              {message(EDITOR_MSG.FORCE_CHECKIN)}
            </button>
          ) : null}
          {canEdit ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-checkin"
              disabled={
                lockBusy || loading || payload == null || postScheduleRefreshBusy
              }
              onClick={() => void handleCheckin()}
            >
              {message(EDITOR_MSG.CHECKIN)}
            </button>
          ) : null}
          {showPreview ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-preview"
              disabled={previewBusy || loading || payload == null}
              onClick={() => void handlePreview()}
            >
              {message(previewBusy ? EDITOR_MSG.PREVIEWING : EDITOR_MSG.PREVIEW)}
            </button>
          ) : null}
          {showRestore ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-restore-toggle"
              aria-expanded={restoreOpen}
              aria-controls="editor-restore-panel"
              disabled={
                restoreBusy ||
                postScheduleRefreshBusy ||
                loading ||
                payload == null
              }
              onClick={() => void handleRestoreOpen()}
            >
              {message(
                restoreOpen ? EDITOR_MSG.RESTORE_HIDE : EDITOR_MSG.RESTORE_OPEN,
              )}
            </button>
          ) : null}
          {showWorkflowHistory ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-workflow-history-toggle"
              aria-expanded={workflowHistoryOpen}
              aria-controls="editor-workflow-history-panel"
              disabled={workflowHistoryBusy || loading || payload == null}
              onClick={() => void handleWorkflowHistoryOpen()}
            >
              {message(
                workflowHistoryOpen
                  ? EDITOR_MSG.WORKFLOW_HISTORY_HIDE
                  : EDITOR_MSG.WORKFLOW_HISTORY_OPEN,
              )}
            </button>
          ) : null}
          {showScheduledTransitions ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-scheduled-transitions-toggle"
              aria-expanded={scheduledTransitionsOpen}
              aria-controls="editor-scheduled-transitions-panel"
              disabled={
                scheduledTransitionsBusy || loading || payload == null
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
              className={styles.button}
              data-testid="editor-delegation-toggle"
              aria-expanded={delegationOpen}
              aria-controls="editor-workflow-delegation-panel"
              disabled={delegationBusy || loading || payload == null}
              onClick={() => void handleDelegationOpen()}
            >
              {message(
                delegationOpen
                  ? EDITOR_MSG.DELEGATION_HIDE
                  : EDITOR_MSG.DELEGATION_OPEN,
              )}
            </button>
          ) : null}
          {isPageMetadata && contentId != null ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-site-impact-toggle"
              aria-expanded={siteImpactOpen}
              aria-controls="editor-site-impact-panel"
              disabled={loading || payload == null}
              onClick={() => setSiteImpactOpen((open) => !open)}
            >
              {message(
                siteImpactOpen
                  ? EDITOR_MSG.SITE_IMPACT_HIDE
                  : EDITOR_MSG.SITE_IMPACT_SHOW,
              )}
            </button>
          ) : null}
          {showCreate ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-new-item"
              disabled={createBusy}
              onClick={() => {
                setCreateOpen((open) => !open);
                setCreateErrorKey(null);
                setCreateErrorDetail("");
              }}
            >
              {message(EDITOR_MSG.NEW_ITEM)}
            </button>
          ) : null}
          {contentId != null && !promote ? (
            <button
              type="button"
              className={styles.button}
              data-testid="editor-mode"
              disabled={loading}
              onClick={handleModeChange}
            >
              {message(mode === "view" ? EDITOR_MSG.BADGE_EDIT : EDITOR_MSG.BADGE_VIEW)}
            </button>
          ) : null}
          <button
            type="button"
            className={styles.button}
            data-testid="editor-close"
            onClick={(e) => {
              captureDialogOpener(e.currentTarget);
              requestLeave(() => {
                closeEditorWindow();
              });
            }}
          >
            {message(EDITOR_MSG.CLOSE)}
          </button>
        </div>
      </header>
      <div className={styles.stage} data-testid="editor-stage">
        {checkinPrompt ? (
          <div
            className={styles.form}
            role="dialog"
            aria-labelledby="editor-checkin-comment-title"
            data-testid="editor-checkin-comment"
          >
            <p id="editor-checkin-comment-title" data-testid="editor-checkin-comment-title">
              {message(EDITOR_MSG.CHECKIN_COMMENT)}
            </p>
            <p>{message(EDITOR_MSG.CHECKIN_COMMENT_HINT)}</p>
            <label className={styles.field}>
              <span className={styles.label}>{message(EDITOR_MSG.CHECKIN_COMMENT)}</span>
              <textarea
                className={styles.textarea}
                data-testid="editor-checkin-comment-input"
                value={checkinComment}
                onChange={(e) => setCheckinComment(e.target.value)}
              />
            </label>
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.button}
                data-testid="editor-checkin-cancel"
                disabled={lockBusy}
                onClick={cancelCheckin}
              >
                {message(EDITOR_MSG.CHECKIN_CANCEL)}
              </button>
              <button
                type="button"
                className={`${styles.button} ${styles.buttonPrimary}`}
                data-testid="editor-checkin-confirm"
                disabled={lockBusy}
                onClick={() => void confirmCheckin()}
              >
                {message(EDITOR_MSG.CHECKIN_CONFIRM)}
              </button>
            </div>
          </div>
        ) : null}
        {leaveConfirmOpen ? (
          <div
            className={styles.leaveBackdrop}
            data-testid="editor-unsaved-close-backdrop"
          >
            <div
              className={`${styles.form} ${styles.leaveDialog}`}
              ref={leaveDialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="editor-unsaved-close-title"
              data-testid="editor-unsaved-close"
            >
              <p id="editor-unsaved-close-title" data-testid="editor-unsaved-close-title">
                {message(EDITOR_MSG.UNSAVED_CLOSE_TITLE)}
              </p>
              <p>{message(EDITOR_MSG.UNSAVED_CLOSE_BODY)}</p>
              <div className={styles.actions}>
                <button
                  type="button"
                  className={styles.button}
                  ref={leaveCancelRef}
                  data-testid="editor-unsaved-close-cancel"
                  disabled={saving}
                  onClick={cancelLeaveDialog}
                >
                  {message(EDITOR_MSG.UNSAVED_CLOSE_CANCEL)}
                </button>
                <button
                  type="button"
                  className={styles.button}
                  data-testid="editor-unsaved-close-discard"
                  disabled={saving}
                  onClick={discardAndLeave}
                >
                  {message(EDITOR_MSG.UNSAVED_CLOSE_DISCARD)}
                </button>
                <button
                  type="button"
                  className={`${styles.button} ${styles.buttonPrimary}`}
                  data-testid="editor-unsaved-close-save"
                  disabled={saving}
                  onClick={() => void saveAndLeave()}
                >
                  {message(saving ? EDITOR_MSG.SAVING : EDITOR_MSG.SAVE_AND_CLOSE)}
                </button>
              </div>
            </div>
          </div>
        ) : null}
        {/*
          Review-drawer announcements (#7524, parent #4532): the status
          region stays mounted and only its text changes. A live region
          mounted together with its text is missed by most SR/browser
          combos, so the open/revert announcements would be unreliable
          (same pattern as the transition result region, #7134).
        */}
        <span
          className={styles.meta}
          role="status"
          data-testid="editor-review-notice"
        >
          {reviewNotice}
        </span>
        {reviewOpen ? (
          <div
            className={styles.reviewDrawer}
            ref={reviewDialogRef}
            role="dialog"
            aria-labelledby="editor-review-title"
            data-testid="editor-review-drawer"
          >
            <p id="editor-review-title" data-testid="editor-review-title">
              {message(EDITOR_MSG.REVIEW_TITLE)}
            </p>
            {reviewEntries.length === 0 ? (
              <p data-testid="editor-review-empty">
                {message(EDITOR_MSG.REVIEW_EMPTY)}
              </p>
            ) : (
              <ul
                className={styles.reviewList}
                data-testid="editor-review-list"
              >
                {reviewEntries.map((entry) => {
                  const entryLabel =
                    entry.label ?? reviewEntryLabel(entry.name, reviewLabels);
                  return (
                    <li
                      key={entry.name}
                      className={styles.reviewRow}
                      data-testid={`editor-review-row-${entry.name}`}
                    >
                      <span className={styles.reviewLabel}>{entryLabel}</span>
                      <span
                        className={styles.reviewOld}
                        data-testid={`editor-review-old-${entry.name}`}
                      >
                        {entry.oldValue}
                      </span>
                      <span className={styles.reviewArrow} aria-hidden="true">
                        {"→"}
                      </span>
                      <span
                        className={styles.reviewNew}
                        data-testid={`editor-review-new-${entry.name}`}
                      >
                        {entry.newValue}
                      </span>
                      <button
                        type="button"
                        className={styles.button}
                        data-testid={`editor-review-revert-${entry.name}`}
                        ref={(el) => {
                          reviewRevertRefs.current[entry.name] = el;
                        }}
                        aria-label={message(EDITOR_MSG.REVIEW_REVERT_FIELD, [
                          entryLabel,
                        ])}
                        disabled={saving}
                        onClick={() => revertReviewField(entry.name)}
                      >
                        {message(EDITOR_MSG.REVIEW_REVERT_FIELD, [entryLabel])}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.button}
                ref={reviewCloseRef}
                data-testid="editor-review-close"
                onClick={closeReview}
              >
                {message(EDITOR_MSG.REVIEW_CLOSE)}
              </button>
            </div>
          </div>
        ) : null}
        {createOpen && showCreate ? (
          <div className={styles.form} data-testid="editor-create-panel">
            <p data-testid="editor-create-hint">{message(EDITOR_MSG.CREATE_HINT)}</p>
            {linkbackWarning && contentId == null ? (
              <div className={styles.status} role="status" data-testid="editor-error">
                {message(EDITOR_MSG.MISSING_ITEM)} {linkbackWarning}
              </div>
            ) : contentId == null ? (
              <p data-testid="editor-create-empty">{message(EDITOR_MSG.MISSING_ITEM)}</p>
            ) : null}
            <label>
              {message(EDITOR_MSG.CREATE_TYPE)}
              <select
                data-testid="editor-create-type"
                value={createType}
                onChange={(e) => setCreateType(e.target.value)}
              >
                <option value="">{message(EDITOR_MSG.CREATE_TYPE)}</option>
                {createTypes.map((t) => (
                  <option key={t.name} value={t.name}>
                    {t.label || t.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {message(EDITOR_MSG.CREATE_FOLDER)}
              <input
                type="text"
                data-testid="editor-create-folder"
                value={createFolder}
                aria-invalid={
                  createErrorKey === EDITOR_MSG.CREATE_FOLDER_NUL ? true : undefined
                }
                onChange={(e) => setCreateFolder(e.target.value)}
              />
            </label>
            <label>
              {message(EDITOR_MSG.CREATE_NAME)}
              <input
                type="text"
                data-testid="editor-create-name"
                value={createName}
                aria-invalid={
                  createErrorKey === EDITOR_MSG.CREATE_NAME_NUL ? true : undefined
                }
                onChange={(e) => setCreateName(e.target.value)}
              />
            </label>
            {createErrorKey ? (
              <div
                className={styles.status}
                role="alert"
                data-testid="editor-create-error"
              >
                {message(createErrorKey)}
                {createErrorDetail ? ` ${createErrorDetail}` : ""}
              </div>
            ) : null}
            <button
              type="button"
              className={`${styles.button} ${styles.buttonPrimary}`}
              data-testid="editor-create-submit"
              disabled={createBusy}
              onClick={() => void handleCreate()}
            >
              {message(createBusy ? EDITOR_MSG.CREATING : EDITOR_MSG.CREATE)}
            </button>
          </div>
        ) : null}
        {contentId != null && promote ? (
          <PromoteForm itemId={String(contentId)} />
        ) : contentId == null ? null : errorKey ? (
          <div className={styles.status} role="alert" data-testid="editor-error">
            {message(errorKey)}
            {errorDetail ? ` ${errorDetail}` : ""}
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.button}
                data-testid="editor-retry-load"
                onClick={() => setLoadAttempt((attempt) => attempt + 1)}
              >
                {message(EDITOR_MSG.LOAD_RETRY)}
              </button>
            </div>
          </div>
        ) : loading ? (
          <div className={styles.status} role="status" data-testid="editor-loading">
            {message(EDITOR_MSG.LOADING)}
          </div>
        ) : (
          <>
            {saveErrorKey ? (
              <div
                className={styles.status}
                role="alert"
                data-testid="editor-save-error"
              >
                {message(saveErrorKey)}
                {saveErrorDetail ? ` ${saveErrorDetail}` : ""}
                {saveErrorKey === EDITOR_MSG.SAVE_STALE && canEdit ? (
                  <div className={styles.actions}>
                    <button
                      type="button"
                      className={styles.button}
                      data-testid="editor-retry-stale-save"
                      onClick={() => void handleRetryStaleSave()}
                    >
                      {message(EDITOR_MSG.SAVE_STALE_RETRY)}
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
            {saveReloadErrorKey ? (
              <div
                className={styles.status}
                role="alert"
                data-testid="editor-save-reload-error"
              >
                {message(saveReloadErrorKey)}
                {saveReloadErrorDetail ? ` ${saveReloadErrorDetail}` : ""}
                <div className={styles.actions}>
                  <button
                    type="button"
                    className={styles.button}
                    data-testid="editor-retry-save-reload"
                    onClick={() => void handleRetrySaveReload()}
                  >
                    {message(EDITOR_MSG.LOAD_RETRY)}
                  </button>
                </div>
              </div>
            ) : null}
            {autosaveNotice && canEdit ? (
              <div
                className={styles.status}
                role="status"
                data-testid="editor-autosave-notice"
              >
                <div className={styles.noticeRow}>
                  <span className={styles.noticeText}>
                    {autosaveDiscardConfirm
                      ? message(EDITOR_MSG.AUTOSAVE_DISCARD_CONFIRM)
                      : message(EDITOR_MSG.AUTOSAVE_NOTICE)}
                    {autosaveDiscardConfirm && autosaveItemName ? (
                      <>
                        {" “"}
                        {autosaveItemName}
                        {"”"}
                      </>
                    ) : null}
                  </span>
                  <div className={styles.actions}>
                    {autosaveDiscardConfirm ? (
                      <>
                        <button
                          type="button"
                          className={`${styles.button} ${styles.buttonPrimary}`}
                          data-testid="editor-autosave-discard-confirm"
                          onClick={handleConfirmDiscardAutosave}
                        >
                          {message(EDITOR_MSG.AUTOSAVE_DISCARD_CONFIRM_BUTTON)}
                        </button>
                        <button
                          type="button"
                          className={styles.button}
                          data-testid="editor-autosave-discard-cancel"
                          onClick={handleCancelDiscardAutosave}
                        >
                          {message(EDITOR_MSG.AUTOSAVE_DISCARD_KEEP)}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className={styles.button}
                          data-testid="editor-autosave-restore"
                          onClick={handleRestoreAutosave}
                        >
                          {message(EDITOR_MSG.AUTOSAVE_RESTORE)}
                        </button>
                        <button
                          type="button"
                          className={styles.button}
                          data-testid="editor-autosave-discard"
                          onClick={handleDiscardAutosave}
                        >
                          {message(EDITOR_MSG.AUTOSAVE_DISCARD)}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ) : null}
            {autosaveDiscarded && canEdit ? (
              <div
                className={styles.status}
                role="status"
                data-testid="editor-autosave-dismissed"
              >
                <div className={styles.noticeRow}>
                  <span className={styles.noticeText}>
                    {message(EDITOR_MSG.AUTOSAVE_DISCARDED)}
                  </span>
                  <div className={styles.actions}>
                    <button
                      type="button"
                      className={styles.button}
                      data-testid="editor-autosave-dismissed-close"
                      onClick={handleDismissAutosaveDiscarded}
                    >
                      {message(EDITOR_MSG.AUTOSAVE_DISCARDED_DISMISS)}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
            {scheduleLoadError ? (
              <div
                className={styles.status}
                role="alert"
                data-testid="editor-schedule-error"
              >
                {scheduleLoadError}
              </div>
            ) : null}
            {clearScheduleLoadError ? (
              <div
                className={styles.status}
                role="alert"
                data-testid="editor-clear-schedule-load-error"
              >
                {clearScheduleLoadError}
              </div>
            ) : null}
            {stageErrorKey ? (
              <div
                className={styles.status}
                role="alert"
                data-testid="editor-stage-error"
              >
                {message(stageErrorKey)}
                {stageErrorDetail ? ` ${stageErrorDetail}` : ""}
              </div>
            ) : null}
            {unstageErrorKey ? (
              <div
                className={styles.status}
                role="alert"
                data-testid="editor-unstage-error"
              >
                {message(unstageErrorKey)}
                {unstageErrorDetail ? ` ${unstageErrorDetail}` : ""}
              </div>
            ) : null}
            {takedownErrorKey ? (
              <div
                className={styles.status}
                role="alert"
                data-testid="editor-takedown-error"
              >
                {message(takedownErrorKey)}
                {takedownErrorDetail ? ` ${takedownErrorDetail}` : ""}
              </div>
            ) : null}
            {previewErrorKey ? (
              <div
                className={styles.status}
                role="alert"
                data-testid="editor-preview-error"
              >
                {message(previewErrorKey)}
                {previewErrorDetail ? ` ${previewErrorDetail}` : ""}
              </div>
            ) : null}
            {renameErrorKey ? (
              <div
                className={styles.status}
                role="alert"
                data-testid="editor-rename-error"
              >
                {message(renameErrorKey)}
                {renameErrorDetail ? ` ${renameErrorDetail}` : ""}
              </div>
            ) : null}
            {folderErrorKey ? (
              <div
                className={styles.status}
                role="alert"
                data-testid="editor-open-folder-error"
              >
                {message(folderErrorKey)}
                {folderErrorDetail ? ` ${folderErrorDetail}` : ""}
              </div>
            ) : null}
            {copyErrorKey ? (
              <div
                className={styles.status}
                role="alert"
                data-testid="editor-copy-error"
              >
                {message(copyErrorKey)}
                {copyErrorDetail ? ` ${copyErrorDetail}` : ""}
              </div>
            ) : null}
            {copyFolderDone ? (
              <div
                className={styles.status}
                role="status"
                data-testid="editor-copy-to-folder-done"
              >
                {message(EDITOR_MSG.COPY_TO_FOLDER_DONE)} {copyFolderDone}
              </div>
            ) : null}
            {moveDone ? (
              <div
                className={styles.status}
                role="status"
                data-testid="editor-move-done"
              >
                {message(EDITOR_MSG.MOVE_DONE)}
              </div>
            ) : null}
            {moveErrorKey ? (
              <div
                className={styles.status}
                role="alert"
                data-testid="editor-move-error"
              >
                {message(moveErrorKey)}
                {moveErrorDetail ? ` ${moveErrorDetail}` : ""}
              </div>
            ) : null}
            {recycleErrorKey ? (
              <div
                ref={recycleErrorRef}
                tabIndex={-1}
                className={styles.status}
                role="alert"
                data-testid="editor-recycle-error"
              >
                {formatRecycleItemNotice(message(recycleErrorKey), recycleItemName)}
                {recycleErrorDetail ? ` ${recycleErrorDetail}` : ""}
              </div>
            ) : null}
            {lockErrorKey ? (
              <div
                className={styles.status}
                role="alert"
                data-testid="editor-lock-error"
              >
                {message(lockErrorKey)}
                {lockErrorDetail ? ` ${lockErrorDetail}` : ""}
              </div>
            ) : null}
            {!canEdit && !readOnly && !promote && payload != null ? (
              <div className={styles.status} data-testid="editor-locked">
                {formatLockOwnerNotice(message(EDITOR_MSG.LOCKED), checkoutOwner)}
              </div>
            ) : null}
            {restoreDone ? (
              <div
                className={styles.status}
                role="status"
                data-testid="editor-restore-done"
              >
                {message(EDITOR_MSG.RESTORED)}
              </div>
            ) : null}
            {showRestore && restoreOpen ? (
              <div
                className={styles.form}
                id="editor-restore-panel"
                data-testid="editor-restore-panel"
              >
                {restoreLoadErrorKey ? (
                  <div
                    className={styles.status}
                    role="alert"
                    data-testid="editor-restore-load-error"
                  >
                    {message(restoreLoadErrorKey)}
                  </div>
                ) : null}
                {restoreErrorKey ? (
                  <div
                    className={styles.status}
                    role="alert"
                    data-testid="editor-restore-error"
                  >
                    {message(restoreErrorKey)}
                    {restoreErrorDetail ? ` ${restoreErrorDetail}` : ""}
                  </div>
                ) : null}
                {restoreRevisions.length === 0 && !restoreLoadErrorKey ? (
                  <div
                    className={styles.status}
                    data-testid="editor-restore-empty"
                  >
                    {message(EDITOR_MSG.RESTORE_NONE)}
                  </div>
                ) : (
                  <label className={styles.field}>
                    <span className={styles.label}>
                      {message(EDITOR_MSG.RESTORE_REVISION_LABEL)}
                    </span>
                    <select
                      className={styles.input}
                      data-testid="editor-restore-select"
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
                <div className={styles.actions}>
                  <button
                    type="button"
                    className={`${styles.button} ${styles.buttonPrimary}`}
                    data-testid="editor-restore-confirm"
                    disabled={
                      restoreBusy ||
                      postScheduleRefreshBusy ||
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
                </div>
                <div data-testid="editor-compare" className={styles.form}>
                  {restoreLoadErrorKey ? (
                    <div
                      className={styles.status}
                      data-testid="editor-compare-unavailable"
                    >
                      {message(EDITOR_MSG.COMPARE_LOAD_HINT)}
                    </div>
                  ) : restoreRevisions.length < 2 ? (
                    <div
                      className={styles.status}
                      data-testid="editor-compare-need-two"
                    >
                      {message(EDITOR_MSG.COMPARE_NEED_TWO)}
                    </div>
                  ) : (
                    <div
                      role="toolbar"
                      aria-label={message(EDITOR_MSG.COMPARE_TOOLBAR_LABEL)}
                      data-testid="editor-compare-toolbar"
                      className={styles.compareToolbar}
                    >
                      <label className={styles.field}>
                        <span className={styles.label}>
                          {message(EDITOR_MSG.COMPARE_FROM)}
                        </span>
                        <select
                          className={styles.input}
                          data-testid="editor-compare-left"
                          value={compareLeft === "" ? "" : String(compareLeft)}
                          onChange={(e) => {
                            setCompareLeft(
                              e.target.value ? Number(e.target.value) : "",
                            );
                            setCompareResult(null);
                            setCompareNavIndex(0);
                            setCompareErrorKey(null);
                          }}
                        >
                          {restoreRevisions.map((rev) => (
                            <option key={`cmp-l-${rev.revId}`} value={rev.revId}>
                              {summarizeRevisionRow(rev, `#${rev.revId}`)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className={styles.field}>
                        <span className={styles.label}>
                          {message(EDITOR_MSG.COMPARE_TO)}
                        </span>
                        <select
                          className={styles.input}
                          data-testid="editor-compare-right"
                          value={compareRight === "" ? "" : String(compareRight)}
                          onChange={(e) => {
                            setCompareRight(
                              e.target.value ? Number(e.target.value) : "",
                            );
                            setCompareResult(null);
                            setCompareNavIndex(0);
                            setCompareErrorKey(null);
                          }}
                        >
                          {restoreRevisions.map((rev) => (
                            <option key={`cmp-r-${rev.revId}`} value={rev.revId}>
                              {summarizeRevisionRow(rev, `#${rev.revId}`)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className={styles.actions}>
                        <button
                          type="button"
                          className={styles.button}
                          data-testid="editor-compare-run"
                          disabled={
                            compareBusy ||
                            !revisionCompareSelection(compareLeft, compareRight)
                              .ok
                          }
                          onClick={() => void handleCompareRevisions()}
                        >
                          {message(
                            compareBusy
                              ? EDITOR_MSG.COMPARING
                              : EDITOR_MSG.COMPARE,
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                  {compareBusy ? (
                    <div
                      className={styles.status}
                      role="status"
                      data-testid="editor-compare-loading"
                    >
                      {message(EDITOR_MSG.COMPARING)}
                    </div>
                  ) : null}
                  {compareErrorKey ? (
                    <div
                      className={styles.status}
                      role="alert"
                      data-testid="editor-compare-error"
                    >
                      {message(compareErrorKey)}
                      {compareErrorDetail ? ` ${compareErrorDetail}` : ""}
                    </div>
                  ) : null}
                  {compareResult ? (
                    <div
                      ref={compareResultsRef}
                      tabIndex={-1}
                      role="region"
                      aria-label={message(EDITOR_MSG.COMPARE)}
                      aria-live="polite"
                      data-testid="editor-compare-results"
                    >
                    {isEmptyRevisionCompare(compareResult.fields) ? (
                    <div
                      className={styles.status}
                      data-testid="editor-compare-empty"
                    >
                      {message(EDITOR_MSG.COMPARE_EMPTY)}
                    </div>
                    ) : (
                    <>
                    <label className={styles.field}>
                      <input
                        type="checkbox"
                        data-testid="editor-compare-changed-only"
                        checked={compareChangedOnly}
                        onChange={(e) =>
                          setCompareChangedOnly(e.target.checked)
                        }
                      />{" "}
                      {message(EDITOR_MSG.COMPARE_CHANGED_ONLY)}
                    </label>
                    <label className={styles.field}>
                      <input
                        type="checkbox"
                        data-testid="editor-compare-word-diff"
                        checked={compareWordDiff}
                        onChange={(e) => setCompareWordDiff(e.target.checked)}
                      />{" "}
                      {message(EDITOR_MSG.COMPARE_WORD_DIFF)}
                    </label>
                    {changedCompareNames.length > 0 ? (
                      <div
                        className={styles.actions}
                        data-testid="editor-compare-nav"
                      >
                        <button
                          type="button"
                          className={styles.button}
                          data-testid="editor-compare-prev-change"
                          disabled={compareNavIndex <= 0}
                          onClick={() => handleCompareNav(-1)}
                        >
                          {message(EDITOR_MSG.COMPARE_PREV_CHANGE)}
                        </button>
                        <button
                          type="button"
                          className={styles.button}
                          data-testid="editor-compare-next-change"
                          disabled={
                            compareNavIndex >= changedCompareNames.length - 1
                          }
                          onClick={() => handleCompareNav(1)}
                        >
                          {message(EDITOR_MSG.COMPARE_NEXT_CHANGE)}
                        </button>
                        <span
                          role="status"
                          data-testid="editor-compare-nav-status"
                        >
                          {formatCompareNavStatus(
                            message(EDITOR_MSG.COMPARE_NAV_STATUS),
                            Math.min(
                              compareNavIndex,
                              changedCompareNames.length - 1,
                            ),
                            changedCompareNames.length,
                            changedCompareNames[
                              Math.min(
                                compareNavIndex,
                                changedCompareNames.length - 1,
                              )
                            ] ?? "",
                          )}
                        </span>
                      </div>
                    ) : null}
                    <SimpleCatalogTable
                      tableTestId="editor-compare-table"
                      tableAriaLabel={message(EDITOR_MSG.COMPARE)}
                      rowTestId="editor-compare-row"
                      columns={[
                        { label: message(EDITOR_MSG.COMPARE_COL_FIELD), scope: "col" },
                        { label: message(EDITOR_MSG.COMPARE_COL_LEFT), scope: "col" },
                        { label: message(EDITOR_MSG.COMPARE_COL_RIGHT), scope: "col" },
                        { label: message(EDITOR_MSG.COMPARE_COL_RESTORE), scope: "col" },
                      ]}
                      rows={compareResult.fields
                        .filter((field) => !compareChangedOnly || field.changed)
                        .map((field): SimpleCatalogRow => {
                          const segments =
                            compareWordDiff && field.changed
                              ? computeWordDiff(field.leftValue, field.rightValue)
                              : null;
                          return {
                            key: field.name,
                            testId: `editor-compare-row-${field.name}`,
                            rowRef: (row) => {
                              if (row) {
                                compareRowRefs.current.set(field.name, row);
                              } else {
                                compareRowRefs.current.delete(field.name);
                              }
                            },
                            tabIndex: field.changed ? -1 : undefined,
                            className: field.changed
                              ? styles.compareRow
                              : undefined,
                            dataAttrs: {
                              "data-changed": field.changed ? "true" : "false",
                            },
                            cells: [
                              field.name,
                              segments ? (
                                <span
                                  data-testid={`editor-compare-word-left-${field.name}`}
                                >
                                  <CollapsibleWordDiffCell
                                    key={`${compareResult.rev1}:${compareResult.rev2}:${field.name}:older`}
                                    segments={segments}
                                    side="older"
                                    fieldName={field.name}
                                  />
                                </span>
                              ) : (
                                field.leftValue
                              ),
                              segments ? (
                                <span
                                  data-testid={`editor-compare-word-right-${field.name}`}
                                >
                                  <CollapsibleWordDiffCell
                                    key={`${compareResult.rev1}:${compareResult.rev2}:${field.name}:newer`}
                                    segments={segments}
                                    side="newer"
                                    fieldName={field.name}
                                  />
                                </span>
                              ) : (
                                field.rightValue
                              ),
                              field.changed ? (
                                <>
                                  <span>
                                    {message(EDITOR_MSG.COMPARE_CHANGED)}
                                  </span>{" "}
                                  <button
                                    type="button"
                                    data-testid={`editor-compare-use-left-${field.name}`}
                                    disabled={!canEdit}
                                    onClick={() =>
                                      handleRestoreCompareField(
                                        field.name,
                                        field.leftValue,
                                        compareResult.rev1,
                                      )
                                    }
                                  >
                                    {message(EDITOR_MSG.COMPARE_USE_LEFT)}
                                  </button>{" "}
                                  <button
                                    type="button"
                                    data-testid={`editor-compare-use-right-${field.name}`}
                                    disabled={!canEdit}
                                    onClick={() =>
                                      handleRestoreCompareField(
                                        field.name,
                                        field.rightValue,
                                        compareResult.rev2,
                                      )
                                    }
                                  >
                                    {message(EDITOR_MSG.COMPARE_USE_RIGHT)}
                                  </button>
                                </>
                              ) : (
                                message(EDITOR_MSG.COMPARE_UNCHANGED)
                              ),
                            ],
                          };
                        })}
                    />
                    </>
                    )}
                    </div>
                  ) : null}
                  {compareFieldRestored ? (
                    <div
                      ref={compareRestoredRef}
                      tabIndex={-1}
                      className={styles.status}
                      role="status"
                      data-testid="editor-compare-field-restored"
                    >
                      {message(EDITOR_MSG.COMPARE_FIELD_RESTORED)}{" "}
                      {describeRestoredCompareField(
                        compareFieldRestored.field,
                        compareFieldRestored.revId,
                      )}
                    </div>
                  ) : null}
                  {compareFieldUnavailable ? (
                    <div
                      className={styles.status}
                      data-testid="editor-compare-field-unavailable"
                      role="alert"
                    >
                      {message(EDITOR_MSG.COMPARE_FIELD_UNAVAILABLE)}
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}
            {showPreview ? (
              <section data-testid="editor-preview-panel">
                <label data-testid="editor-preview-template-label">
                  {message(EDITOR_MSG.PREVIEW_TEMPLATE)}
                  <select
                    className={styles.input}
                    data-testid="editor-preview-template"
                    value={previewTemplateId}
                    disabled={loading || payload == null}
                    onChange={(e) => void applyPreviewTemplate(e.target.value)}
                  >
                    <option value={PREVIEW_TEMPLATE_CURRENT}>
                      {message(EDITOR_MSG.PREVIEW_TEMPLATE_CURRENT)}
                    </option>
                    {previewChoices.map((choice) => (
                      <option key={choice.id} value={choice.id}>
                        {choice.name || choice.id}
                      </option>
                    ))}
                  </select>
                </label>
                {previewFrameError ? (
                  <div className={styles.status} data-testid="editor-preview-template-error" role="alert">
                    {message(EDITOR_MSG.PREVIEW_TEMPLATE_FAILED)}
                  </div>
                ) : null}
                {previewFrameUrl ? (
                  <iframe
                    className={styles.form}
                    data-testid="editor-preview-frame"
                    data-preview-template={previewTemplateId || "current"}
                    title={message(EDITOR_MSG.PREVIEW)}
                    src={previewFrameUrl}
                  />
                ) : null}
              </section>
            ) : null}
            {contentId != null && payload != null ? (
              <EditorRelatedContentPanel
                itemId={String(contentId)}
                readOnly={!canEdit}
                hostMode={mode}
                loadCanvas={loadRelatedCanvas}
                loadLocal={loadRelatedLocal}
              />
            ) : null}
            {canEdit ? (
              <EditorWorkflowPanel
                stateName={workflowState}
                triggers={workflowTriggers}
                comment={workflowComment}
                onCommentChange={setWorkflowComment}
                assignees={workflowAssignees}
                assigneeDraft={workflowAssigneeDraft}
                onAssigneeDraftChange={setWorkflowAssigneeDraft}
                onAddAssignee={addWorkflowAssignee}
                onRemoveAssignee={(name) =>
                  setWorkflowAssignees((current) =>
                    current.filter((entry) => entry !== name),
                  )
                }
                assigneeRequiredTriggers={assigneeRequiredTriggers}
                onTransition={(t) => void handleTransition(t)}
                busy={
                  workflowBusy ||
                  saving ||
                  postScheduleRefreshBusy ||
                  workflowAssigneeDialog != null
                }
                transitionRunning={workflowBusy}
                errorKey={workflowAssigneeDialog ? null : workflowErrorKey}
                errorDetail={workflowAssigneeDialog ? "" : workflowErrorDetail}
                commentInvalid={
                  workflowAssigneeDialog == null &&
                  isCommentGateError(workflowErrorKey)
                }
                loadErrorKey={workflowLoadErrorKey}
                loadErrorDetail={workflowLoadErrorDetail}
                onRetryLoad={() => void handleRetryWorkflowLoad()}
                commentRequiredTriggers={effectiveCommentRequiredTriggers}
                workflowChoices={workflowChoices}
                selectedWorkflowId={selectedWorkflowId}
                onWorkflowIdChange={setSelectedWorkflowId}
                onChangeWorkflow={() => void handleChangeWorkflow()}
                workflowChanged={workflowChanged}
              />
            ) : null}
            {showDelegation && delegationOpen ? (
              <EditorDelegationPanel
                current={delegationCurrent}
                draft={delegationDraft}
                input={delegationInput}
                onInputChange={setDelegationInput}
                onAdd={() => addDelegation()}
                onRemove={(name) => removeDelegation(name)}
                onSave={() => void handleSaveDelegation()}
                onCancel={() => cancelDelegation()}
                busy={delegationBusy || delegationLoading || workflowBusy || saving}
                saved={delegationSaved}
                errorKey={delegationErrorKey}
                errorDetail={delegationErrorDetail}
                loadFailed={delegationLoadFailed}
                onRetryLoad={() => void handleRetryDelegationLoad()}
              />
            ) : null}
            {showWorkflowHistory && workflowHistoryOpen ? (
              <EditorWorkflowHistoryPanel
                comments={workflowHistoryComments}
                loading={workflowHistoryBusy}
                loadErrorKey={workflowHistoryLoadErrorKey}
                loadErrorDetail={workflowHistoryLoadErrorDetail}
                onRetryLoad={() => void loadWorkflowHistory()}
              />
            ) : null}
            {showScheduledTransitions && scheduledTransitionsOpen ? (
              <EditorScheduledTransitionsPanel
                entries={scheduledTransitionEntries(
                  scheduledTransitionsDates,
                )}
                loading={scheduledTransitionsBusy}
                loadErrorKey={scheduledTransitionsLoadErrorKey}
                loadErrorDetail={scheduledTransitionsLoadErrorDetail}
                onRetryLoad={() => void loadScheduledTransitionsDates()}
                canSet={mode === "edit"}
                busy={
                  scheduleBusy ||
                  scheduleSaving ||
                  clearScheduleBusy ||
                  clearScheduleSaving ||
                  postScheduleRefreshBusy
                }
                onSetSchedule={() => void handleOpenSchedule()}
                onClearSchedule={() => void handleOpenClearSchedule()}
              />
            ) : null}
            {rows.length === 0 ? (
              <div className={styles.status} data-testid="editor-empty">
                {message(EDITOR_MSG.EMPTY)}
              </div>
            ) : (
              <>
                {fieldErrorSummary.length > 0 ? (
                  <div
                    className={styles.fieldErrorSummary}
                    role="alert"
                    data-testid="editor-field-error-summary"
                  >
                    {message(EDITOR_MSG.FIELD_ERROR_SUMMARY)}
                    <ul className={styles.fieldErrorSummaryList}>
                      {fieldErrorSummary.map((entry) => (
                        <li key={entry.name}>
                          <button
                            type="button"
                            className={styles.fieldErrorSummaryLink}
                            data-testid={`editor-field-error-summary-${entry.name}`}
                            onClick={() => {
                              focusInvalidEditorField(entry.name);
                            }}
                          >
                            {entry.label}: {entry.message}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <form
                  className={styles.form}
                  data-testid="editor-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (canEdit) {
                      void handleSave();
                    }
                  }}
                >
                  {pageMetadata ? (
                    <EditorPageMetadataPanel
                      sections={pageMetadata.sections}
                      ungrouped={pageMetadata.ungrouped}
                      openGroups={metadataOpenGroups}
                      onToggleGroup={toggleMetadataGroup}
                      renderRow={renderFieldRow}
                    />
                  ) : (
                    rows.map((row) => renderFieldRow(row))
                  )}
                </form>
                {childTableModels.length > 0 ? (
                  <div data-testid="editor-child-tables">
                    {childTableModels.map((model) => (
                      <section
                        key={model.name}
                        aria-label={model.displayName}
                        data-testid={`editor-child-section-${model.name}`}
                      >
                        <h3 className={styles.label}>{model.displayName}</h3>
                        <ChildTableWidget
                          table={model}
                          locked={readOnly || !canEdit}
                          errors={fieldErrors}
                          onCell={(rowKey, field, value) =>
                            setChildCell(model.name, rowKey, field, value)
                          }
                          onAddRow={() => addChildRow(model.name)}
                          onRemoveRow={(rowKey) => removeChildRow(model.name, rowKey)}
                          onMoveRow={(rowKey, delta) =>
                            moveChildRow(model.name, rowKey, delta)
                          }
                        />
                      </section>
                    ))}
                  </div>
                ) : null}
                {isPageMetadata && contentId != null && siteImpactOpen ? (
                  <EditorSiteImpactPanel itemId={String(contentId)} />
                ) : null}
              </>
            )}
          </>
        )}
      </div>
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
      {historyOpen && contentId != null ? (
        <PublishingHistoryDialog
          itemId={String(contentId)}
          onClose={() => setHistoryOpen(false)}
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
      {workflowAssigneeDialog ? (
        <EditorWorkflowAssigneeDialog
          trigger={workflowAssigneeDialog}
          assignees={workflowAssignees}
          busy={workflowBusy}
          serverError={
            workflowErrorKey
              ? `${message(workflowErrorKey)}${
                  workflowErrorDetail ? ` ${workflowErrorDetail}` : ""
                }`
              : null
          }
          onCancel={handleAssigneeCancel}
          onConfirm={() => {
            void handleAssigneeConfirm();
          }}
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
          onConfirm={() => {
            void handleConfirmPublish();
          }}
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
          onConfirm={() => {
            void handleConfirmIncrementalApprove();
          }}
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
          onConfirm={() => {
            void handleConfirmIncrementalUnapprove();
          }}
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
          onConfirm={() => {
            void handleConfirmIncrementalRemove();
          }}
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
          onConfirm={() => {
            void handleConfirmApproveReject();
          }}
        />
      ) : null}
      {linkPickerField ? (
        <ContentPickerDialog
          name={linkPickerField}
          mode="link"
          onPick={(selection) => {
            const name = linkPickerField;
            if (!name) {
              return;
            }
            setField(name, selection.path);
            // The pick wins over any in-flight blur resolve for this field.
            linkPreviewSeq.current[name] = (linkPreviewSeq.current[name] ?? 0) + 1;
            setLinkPreviews((prev) => ({
              ...prev,
              // An unnamed selection previews its path alone instead of a
              // dangling " (path)" (#8324).
              [name]: linkPreviewText(selection.name, selection.path),
            }));
            closeLinkPicker();
          }}
          onClose={closeLinkPicker}
        />
      ) : null}
      {contentId != null && !promote ? (
        <TranslationsPanel
          itemId={String(contentId)}
          loadVariants={loadTranslationVariants}
          loadLocaleCatalog={loadTranslationLocales}
          createVariants={async (body) => {
            // Capture the schedule guard (item, mode, epoch) BEFORE the
            // POST (#9502): onCreated fires after this seam resolves, so
            // only a pre-POST capture can tell a create that completed
            // after unmount/item/mode navigation (epoch bumped or live
            // mirrors moved on) from one that completed while this item
            // was still open. The capture is a per-invocation local, keyed
            // below by THIS create's result, so an overlapping create on
            // another item cannot overwrite it (#9503).
            const guard = captureScheduleGuard(String(contentId));
            const result = await createTranslationVariants(body);
            const pending =
              translationCreateGuardsRef.current.get(result) ?? [];
            pending.push(guard);
            translationCreateGuardsRef.current.set(result, pending);
            return result;
          }}
          onOpenVariant={(nextId) => {
            if (!nextId || nextId === contentId) {
              return;
            }
            switchOpenItem(nextId, mode === "view" ? "view" : "edit");
          }}
          onCreated={(result) => {
            // Consume only THIS create's pre-POST capture (#9502): the
            // seam keyed it by this result object, so a late landing from
            // an earlier item/mode validates against its own (now stale)
            // guard — never the current one — and is dropped BEFORE
            // switchOpenItem can prompt/discard on the current item's
            // drafts. No entry means no seam call owned this landing;
            // drop rather than guess.
            const pending = translationCreateGuardsRef.current.get(result);
            const guard = pending?.shift();
            if (pending != null && pending.length === 0) {
              translationCreateGuardsRef.current.delete(result);
            }
            const created = result.created ?? [];
            if (created.length !== 1 || !created[0]?.contentId) {
              return;
            }
            // Drop a landing whose create completed after the host
            // unmounted or moved to another item/mode (#9502): the guard
            // was captured before the POST, so the unmount epoch bump /
            // mode change / live item switch makes it stale here even
            // though the live refs have since settled on fresh values.
            if (guard == null || !isScheduleGuardCurrent(guard)) {
              return;
            }
            const nextId = created[0].contentId;
            if (nextId === contentId) {
              return;
            }
            switchOpenItem(nextId, "edit");
          }}
        />
      ) : null}
    </div>
  );
}
