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
 * Search panel for the modern Content Explorer (US5 / T068 + #2506 saved-search picker).
 *
 * <p>Renders a server-backed free-text search input + results list, and a
 * saved/design-search picker fed by {@code GET /services/searches} that
 * executes via {@code POST /services/searches/{idOrName}/execute}.</p>
 *
 * <p>The {@link SearchPanelProps.onOpen} callback receives the selected result
 * for the host (typically the explorer shell) to navigate to the item;
 * the {@link SearchPanelProps.onReveal} callback asks the host to
 * select the parent folder in the tree. Free-text results come from the
 * sitemanage extended-search REST endpoint via the typed
 * {@link searchExtended} client; saved searches use the design-search
 * execute façade. The panel defers all transport so the host can stub
 * it in tests.</p>
 *
 * <p>State machine (results):</p>
 * <ul>
 *   <li>{@code idle} — initial; submit the form or run a saved search.</li>
 *   <li>{@code loading} — fetch in flight.</li>
 *   <li>{@code ready} — has results (possibly empty).</li>
 *   <li>{@code invalid} — client gate (U+0000 in the query); no POST (#5575).</li>
 *   <li>{@code error} — fetch rejected / server error; Retry re-issues
 *       the last free-text query or last saved-search execute.</li>
 * </ul>
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  searchExtended,
  type PSItemProperties,
  type PSSearchCriteria,
  type PSSearchResults,
} from "../api/contentExplorer/searchApi";
import {
  createSearch as createSearchApi,
  deleteSearch as deleteSearchApi,
  executeSearch as executeSearchApi,
  getSearchDetail as getSearchDetailApi,
  isValidSearchName,
  listExplorerSavedSearches,
  saveSearch as saveSearchApi,
  SEARCH_TYPE_STANDARD,
} from "../api/developer/searchesApi";
import type { SearchWriteBody } from "../api/developer/searchesApi";
import type {
  SearchDef,
  SearchExecuteRequest,
  SearchExecuteResult,
  SearchFieldSummary,
  SearchResultItem,
  ViewDef,
} from "../api/developer/types";
import type { PSPathItem } from "../api/contentExplorer/types";
import { formatApiError } from "../api/client";
import {
  captureDialogOpener,
  useDialogEscape,
  useDialogFocusTrap,
} from "../architecture/useDialogEscape";
import { message } from "../i18n/message";
import { EXPLORER_MSG } from "./messages";
import {
  ResultCsvExportButton,
  SelectableResultRows,
} from "./viewSearchResultRows";
import {
  normalizeResultPageSize,
  normalizeResultSortColumn,
  normalizeResultSortDirection,
  ResultSortControls,
  type ResultSortDirection,
  type ResultSortState,
} from "./resultSortControls";
import { toRepositorySearchFolderPath } from "./folderPath";
import { searchQueryContainsNul } from "./searchQuery";
import {
  loadContentTypeFilterOptions,
  loadWorkflowStateFilterOptions,
} from "./searchFilterOptions";

export interface SearchPanelProps {
  /**
   * Optional shortcut hint/title for the query input when the host binds a
   * focus-search shortcut (#9714). Hosts without the shortcut omit it so the
   * input keeps no misleading key hint.
   */
  searchShortcutHint?: string;
  /** Optional initial query (e.g. URL hash / deep-link). */
  initialQuery?: string;
  /**
   * Optional draft-query observer (#9849, parent #4530): the host mirrors
   * the Search box text into the Explorer URL ({@code ?search=}). Fires on
   * mount and on every draft change; never triggers a search execute.
   */
  onQueryChange?: (query: string) => void;
  /** Optional initial criteria (folder scope + sortColumn + maxResults). */
  initialCriteria?: PSSearchCriteria;
  /** Override for the free-text search transport (default: {@link searchExtended}). */
  search?: (criteria: PSSearchCriteria) => Promise<PSSearchResults>;
  /**
   * Override for the saved-search catalog load
   * (default: {@link listExplorerSavedSearches}, includeViews).
   */
  listSavedSearches?: () => Promise<SearchDef[]>;
  /**
   * Override for design-search execute
   * (default: {@link executeSearchApi}). Return value is normalized to
   * {@link PSSearchResults} by the panel when callers return the wire
   * {@link SearchExecuteResult} shape — inject a function that already
   * returns {@link PSSearchResults} for simple test stubs.
   */
  executeSavedSearch?: (
    idOrName: string,
    request?: SearchExecuteRequest | null,
  ) => Promise<PSSearchResults | SearchExecuteResult>;
  /**
   * Override for saved-search rename (default: PUT display label via
   * {@link saveSearchApi}). The catalog name key is not renamed on PUT —
   * rename edits the display label only.
   */
  renameSavedSearch?: (idOrName: string, label: string) => Promise<SearchDef>;
  /**
   * Override for saved-search delete (default: {@link deleteSearchApi}).
   * On success the row is dropped from the catalog; on 400/403/404/409 the
   * rows are kept and the error is shown.
   */
  deleteSavedSearch?: (idOrName: string) => Promise<void>;
  /**
   * Override for the save-as-saved-search create
   * (default: {@link createSearchApi}). The current ad-hoc criteria are
   * encoded as design-search field rows (see
   * {@link buildSavedSearchFields}); on success the picker catalog reloads
   * so the new row is runnable from the list.
   */
  createSavedSearch?: (body: SearchWriteBody) => Promise<SearchDef>;
  /**
   * Override for the saved-search criteria load
   * (default: {@link getSearchDetailApi}). Hydrates the filter controls
   * from {@code GET /services/searches/{idOrName}} when the operator
   * selects "Edit criteria" (#8171).
   */
  getSearchDetail?: (idOrName: string) => Promise<SearchDef>;
  /**
   * Override for the saved-search criteria save
   * (default: {@link saveSearchApi}). Persists the current filter drafts
   * in place via {@code PUT /services/searches/{idOrName}}; the catalog
   * name key is not renamed on PUT (#8171).
   */
  updateSavedSearch?: (idOrName: string, body: SearchWriteBody) => Promise<SearchDef>;
  /**
   * Open a custom URL view in the host Views panel (#9668, parent #4530).
   * Custom URL views execute via the views surface, not the saved-search
   * execute here; hosts without a Views panel omit this and the picker
   * keeps the run-disabled explanation instead of offering the action.
   */
  onOpenInViews?: (view: ViewDef) => void;
  /** Triggered when the user clicks "Open" on a result. */
  onOpen?: (result: PSItemProperties) => void;
  /** Triggered when the user clicks "Reveal in folder" on a result. */
  onReveal?: (result: PSItemProperties) => void;
  /**
   * Selection sync with shell selection state (#8169, parent #4530):
   * the active item id, the checked multi-select keys, and the standard
   * detail-list callbacks (row click, checkbox toggle, context menu).
   * All optional so the panel still renders inert rows when unwired.
   */
  selectedItemId?: string | null;
  selectedItemIds?: ReadonlySet<string>;
  onSelectItem?: (item: PSPathItem) => void;
  onToggleSelectItem?: (item: PSPathItem, next: boolean) => void;
  onItemContextMenu?: (
    item: PSPathItem,
    clientX: number,
    clientY: number,
  ) => void;
  /**
   * Override for content-type filter suggestions (#9917). Suggestions only:
   * the input stays free-text so unknown/new types can still be typed.
   * Default: content-type catalog labels.
   */
  loadContentTypeOptions?: () => Promise<string[]>;
  /**
   * Override for workflow-state filter suggestions (#9917). Default: union
   * of workflow state choices.
   */
  loadWorkflowStateOptions?: () => Promise<string[]>;
  /** ARIA label override; defaults to "Search". */
  ariaLabel?: string;
  className?: string;
}

type Status =
  | { kind: "idle"; query: string }
  | { kind: "loading"; query: string }
  | { kind: "ready"; query: string; results: PSSearchResults }
  | {
      kind: "error";
      query: string;
      message: string;
      /**
       * Rows that were on screen when this execute failed (#6420).
       * A failed execute names the failure but keeps prior rows;
       * unset when the failure is the first load.
       */
      retained?: PSSearchResults;
    }
  | { kind: "invalid"; query: string; message: string };

type CatalogStatus =
  | { kind: "loading" }
  | { kind: "ready"; items: SearchDef[] }
  | { kind: "empty" }
  | { kind: "error"; message: string };

/** Last results request so Retry / pager can re-issue free-text or saved execute. */
type LastRun =
  | {
      mode: "query";
      query: string;
      startIndex: number;
      /** Filter drafts as executed — pager/save reuse the run criteria, not later edits. */
      advanced: SearchAdvancedCriteria;
    }
  | { mode: "saved"; idOrName: string; label: string; startIndex: number };

function searchKey(def: SearchDef): string {
  return (def.name || def.guid?.stringValue || (def.id != null ? String(def.id) : "")).trim();
}

function searchLabel(def: SearchDef): string {
  return (def.label || def.name || searchKey(def) || "—").trim();
}

/**
 * Custom URL views are listed with searches but execute on the Views tree.
 * Custom URL searches ({@code CustomSearch}) are runnable here (#4929).
 */
export function isCustomViewSavedSearch(
  def: SearchDef | null | undefined,
): boolean {
  if (def?.customSearch !== true) {
    return false;
  }
  return (def.type ?? "").trim().toLowerCase() === "view";
}

/**
 * Map a catalog custom URL view row onto the {@link ViewDef} the host Views
 * panel runs (#9668, parent #4530). The searches catalog and the views
 * catalog describe the same design object, so identity fields carry over
 * and {@code customView} marks the URL-backed kind for the view execute
 * contract.
 */
export function savedSearchToViewDef(def: SearchDef): ViewDef {
  return {
    guid: def.guid,
    id: def.id,
    name: searchKey(def) || undefined,
    label: searchLabel(def),
    description: def.description,
    type: def.type,
    displayFormatId: def.displayFormatId,
    url: def.url,
    parentCategory: def.parentCategory,
    customView: true,
  };
}

/**
 * Map design-search execute wire (or already-normalized results) into the
 * Explorer {@link PSSearchResults} shape used by the results list.
 *
 * CXF/JAXB collapses a one-row result list to a bare object instead of a
 * one-element array; wrap it so single-hit searches render (#7582).
 */
export function toSearchResults(
  payload: PSSearchResults | SearchExecuteResult | null | undefined,
): PSSearchResults {
  if (payload == null) {
    return { children: [], totalCount: 0, startIndex: 1 };
  }
  const rawChildren = Array.isArray(payload.children)
    ? payload.children
    : payload.children != null
      ? [payload.children as unknown as SearchResultItem]
      : [];
  const children = rawChildren.map((row) => ({
    id: row.id,
    name: row.name,
    title: row.title,
    folderPath: row.folderPath,
    type: row.type,
  }));
  const startIndex =
    typeof payload.startIndex === "number" ? payload.startIndex : 1;
  const totalCount =
    typeof payload.totalCount === "number" ? payload.totalCount : children.length;
  return { children, totalCount, startIndex };
}

/**
 * Default saved-search rename: PUT the display label only. The catalog name
 * key is not renamed on PUT (REST-GAPS-02 / #6075), so the picker-visible
 * label is what changes. Other stored fields are omitted and left unchanged.
 */
export async function defaultRenameSavedSearch(
  idOrName: string,
  label: string,
): Promise<SearchDef> {
  const key = (idOrName ?? "").trim();
  if (!key) {
    throw new Error("Search id or name is required");
  }
  return saveSearchApi(key, { name: key, label: label.trim() });
}

/** Saved-search manage dialog mode (rename label or confirm delete). */
type ManageMode = "rename" | "delete";

/**
 * Pure catalog update for a renamed row: refresh the display label by key,
 * keep every other row (and the catalog key) untouched.
 */
export function renameCatalogRow(
  prev: CatalogStatus,
  key: string,
  label: string,
): CatalogStatus {
  if (prev.kind !== "ready") return prev;
  return {
    kind: "ready",
    items: prev.items.map((d) =>
      searchKey(d) === key ? { ...d, label } : d,
    ),
  };
}

/**
 * Pure catalog update for a deleted row: drop the row by key, keep the rest.
 */
export function deleteCatalogRow(prev: CatalogStatus, key: string): CatalogStatus {
  if (prev.kind !== "ready") return prev;
  return {
    kind: "ready",
    items: prev.items.filter((d) => searchKey(d) !== key),
  };
}

/** Default page size when the host does not pin {@code maxResults} (#8112). */
export const SEARCH_PAGE_SIZE_DEFAULT = 25;

/**
 * Server item-field keys backing the advanced criteria controls (#8112).
 * Each key becomes one {@code PSWSSearchField(key, "=", value, AND)} via
 * {@code PSSearchService.searchForIds}; the same keys drive server-side
 * sort columns, so they are searchable field names, not inventions.
 */
export const SEARCH_FIELD_CONTENT_TYPE = "sys_contenttypename";
export const SEARCH_FIELD_WORKFLOW_STATE = "sys_statename";
export const SEARCH_FIELD_AUTHOR = "sys_contentcreatedby";
export const SEARCH_FIELD_CREATED_DATE = "sys_contentcreateddate";
export const SEARCH_FIELD_MODIFIED_DATE = "sys_contentlastmodifieddate";
export const SEARCH_FIELD_TITLE = "sys_title";

/** Operator for free-text-ish field rows (developer UI-08 vocabulary). */
export const SEARCH_SAVE_LIKE_OPERATOR = "like";
/** Operator for exact structured rows (developer UI-08 vocabulary). */
export const SEARCH_SAVE_EQUAL_OPERATOR = "equal";
/** Inclusive date-range operators stored on saved searches (#9917). */
export const SEARCH_SAVE_BETWEEN_OPERATOR = "between";
export const SEARCH_SAVE_GTE_OPERATOR = "greaterThanEqual";
export const SEARCH_SAVE_LTE_OPERATOR = "lessThanEqual";

/** Structured filter drafts backing the advanced criteria fieldset. */
export interface SearchAdvancedCriteria {
  folderScope: string;
  contentType: string;
  workflowState: string;
  author: string;
  createdFrom: string;
  createdTo: string;
  modifiedFrom: string;
  modifiedTo: string;
}

export const EMPTY_ADVANCED_CRITERIA: SearchAdvancedCriteria = {
  folderScope: "",
  contentType: "",
  workflowState: "",
  author: "",
  createdFrom: "",
  createdTo: "",
  modifiedFrom: "",
  modifiedTo: "",
};

/** True when any structured filter draft is non-blank (enables Clear filters). */
export function hasAdvancedFilterDrafts(
  advanced: SearchAdvancedCriteria,
): boolean {
  return Object.values(advanced).some(
    (value) => (value ?? "").trim().length > 0,
  );
}

/**
 * Effective page size: the host-pinned {@code maxResults} when positive,
 * else {@link SEARCH_PAGE_SIZE_DEFAULT}.
 */
export function searchPageSize(maxResults?: number): number {
  return typeof maxResults === "number" && Number.isFinite(maxResults) && maxResults > 0
    ? Math.floor(maxResults)
    : SEARCH_PAGE_SIZE_DEFAULT;
}

/** 1-based start index of a result set (wire may omit or send 0). */
export function searchResultsStartIndex(
  results: PSSearchResults | null | undefined,
): number {
  const raw = results?.startIndex;
  return typeof raw === "number" && Number.isFinite(raw) && raw >= 1
    ? Math.floor(raw)
    : 1;
}

export function searchResultsHasPreviousPage(startIndex: number): boolean {
  return startIndex > 1;
}

/**
 * Next is offered when {@code totalCount} says more rows remain, or —
 * without a server total — when this page arrived full.
 */
export function searchResultsHasNextPage(
  results: PSSearchResults | null | undefined,
  pageSize: number = SEARCH_PAGE_SIZE_DEFAULT,
): boolean {
  const len = Array.isArray(results?.children) ? results.children.length : 0;
  if (len === 0) {
    return false;
  }
  const start = searchResultsStartIndex(results);
  const total = results?.totalCount;
  if (typeof total === "number" && Number.isFinite(total)) {
    return start + len - 1 < total;
  }
  return len >= pageSize;
}

/** 1-based visible page number for a 1-based {@code startIndex}. */
export function searchResultsPageNumber(startIndex: number, pageSize: number): number {
  const size = searchPageSize(pageSize);
  const start = startIndex >= 1 ? Math.floor(startIndex) : 1;
  return Math.floor((start - 1) / size) + 1;
}

/** Page count when the server reported a total; {@code undefined} otherwise. */
export function searchResultsTotalPages(
  totalCount: number | undefined,
  pageSize: number,
): number | undefined {
  if (typeof totalCount !== "number" || !Number.isFinite(totalCount) || totalCount < 0) {
    return undefined;
  }
  const size = searchPageSize(pageSize);
  return Math.max(1, Math.ceil(totalCount / size));
}

/**
 * Non-blank exact advanced drafts as a wire {@code searchFields} map
 * (omitted when every draft is blank so the POST stays minimal). Typed date
 * ranges travel as top-level criteria fields — see
 * {@link buildDateRangeCriteria}.
 */
export function buildAdvancedSearchFields(
  advanced: SearchAdvancedCriteria,
): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  const put = (key: string, value: string): void => {
    const v = (value ?? "").trim();
    if (v) {
      out[key] = v;
    }
  };
  put(SEARCH_FIELD_CONTENT_TYPE, advanced.contentType);
  put(SEARCH_FIELD_WORKFLOW_STATE, advanced.workflowState);
  put(SEARCH_FIELD_AUTHOR, advanced.author);
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Typed date-range drafts as top-level wire criteria (#9917), omitting blank
 * bounds so a minimal POST stays minimal. A blank draft falls back to the
 * host's initial criteria bound when one is set.
 */
export function buildDateRangeCriteria(
  advanced: SearchAdvancedCriteria,
  base?: PSSearchCriteria,
): Pick<
  PSSearchCriteria,
  "createdFrom" | "createdTo" | "modifiedFrom" | "modifiedTo"
> {
  const out: Pick<
    PSSearchCriteria,
    "createdFrom" | "createdTo" | "modifiedFrom" | "modifiedTo"
  > = {};
  const pick = (draft: string, fallback: string | undefined) =>
    (draft ?? "").trim() || (fallback ?? "").trim() || undefined;
  const createdFrom = pick(advanced.createdFrom, base?.createdFrom);
  const createdTo = pick(advanced.createdTo, base?.createdTo);
  const modifiedFrom = pick(advanced.modifiedFrom, base?.modifiedFrom);
  const modifiedTo = pick(advanced.modifiedTo, base?.modifiedTo);
  if (createdFrom) out.createdFrom = createdFrom;
  if (createdTo) out.createdTo = createdTo;
  if (modifiedFrom) out.modifiedFrom = modifiedFrom;
  if (modifiedTo) out.modifiedTo = modifiedTo;
  return out;
}

/**
 * Encode the current ad-hoc criteria as design-search field rows for
 * {@code POST /services/searches} (#8112). The free-text query has no exact
 * field-criteria equivalent, so it is stored as a {@code sys_title}
 * {@code like} row (the closest executable encoding in the UI-08 operator
 * vocabulary); content type, workflow state, and author become {@code equal}
 * rows; date ranges become inclusive {@code between}/{@code greaterThanEqual}/
 * {@code lessThanEqual} rows (#9917). Folder scope is not stored — a saved
 * search re-run from this panel inherits the current folder through the
 * execute override.
 */
export function buildSavedSearchFields(
  query: string,
  advanced: SearchAdvancedCriteria,
): SearchFieldSummary[] {
  const rows: SearchFieldSummary[] = [];
  const q = (query ?? "").trim();
  if (q) {
    rows.push({
      fieldName: SEARCH_FIELD_TITLE,
      displayName: "Content Title",
      operator: SEARCH_SAVE_LIKE_OPERATOR,
      fieldValue: q,
      fieldType: "Text",
      position: rows.length,
    });
  }
  const push = (fieldName: string, displayName: string, value: string): void => {
    const v = (value ?? "").trim();
    if (!v) {
      return;
    }
    rows.push({
      fieldName,
      displayName,
      operator: SEARCH_SAVE_EQUAL_OPERATOR,
      fieldValue: v,
      fieldType: "Text",
      position: rows.length,
    });
  };
  push(SEARCH_FIELD_CONTENT_TYPE, "Content type", advanced.contentType);
  push(SEARCH_FIELD_WORKFLOW_STATE, "State", advanced.workflowState);
  push(SEARCH_FIELD_AUTHOR, "Created by", advanced.author);
  pushDateRangeRow(
    rows,
    SEARCH_FIELD_CREATED_DATE,
    "Created date",
    advanced.createdFrom,
    advanced.createdTo,
  );
  pushDateRangeRow(
    rows,
    SEARCH_FIELD_MODIFIED_DATE,
    "Last modified",
    advanced.modifiedFrom,
    advanced.modifiedTo,
  );
  return rows;
}

/**
 * Append one saved-search row for a date field's range draft (#9917):
 * {@code between "from,to"} when both bounds are set,
 * {@code greaterThanEqual "from"} / {@code lessThanEqual "to"} for one-sided
 * ranges, and no row when both are blank.
 */
function pushDateRangeRow(
  rows: SearchFieldSummary[],
  fieldName: string,
  displayName: string,
  from: string,
  to: string,
): void {
  const f = dateInputValue((from ?? "").trim());
  const t = dateInputValue((to ?? "").trim());
  if (!f && !t) {
    return;
  }
  if (f && t) {
    rows.push({
      fieldName,
      displayName,
      operator: SEARCH_SAVE_BETWEEN_OPERATOR,
      fieldValue: `${f},${savedRangeUpperBound(t)}`,
      fieldType: "Date",
      position: rows.length,
    });
  } else if (f) {
    rows.push({
      fieldName,
      displayName,
      operator: SEARCH_SAVE_GTE_OPERATOR,
      fieldValue: f,
      fieldType: "Date",
      position: rows.length,
    });
  } else {
    rows.push({
      fieldName,
      displayName,
      operator: SEARCH_SAVE_LTE_OPERATOR,
      fieldValue: savedRangeUpperBound(t),
      fieldType: "Date",
      position: rows.length,
    });
  }
}

/**
 * Saved-search upper date bounds must cover the whole day: the design-search
 * execution path treats a bare `yyyy-MM-dd` `<=` (and the upper leg of
 * `between`) as midnight, unlike the ad-hoc Lucene date-range query (#9917).
 * Encoding the upper bound at 23:59:59 keeps `between` / `lessThanEqual`
 * inclusive through the selected day.
 */
function savedRangeUpperBound(value: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value} 23:59:59` : value;
}

/** Editor date inputs only carry the calendar day; drop any stored time suffix. */
function dateInputValue(value: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})(?:$|[ T])/.exec(value);
  return match ? match[1] : value;
}

/** Transport + state contract for the saved-search manage hook (#6075). */
export interface SavedSearchManageApi {
  manageMode: ManageMode | null;
  renameDraft: string;
  manageBusy: boolean;
  manageError: string | null;
  manageNotice: string | null;
  setRenameDraft: (value: string) => void;
  openManage: (mode: ManageMode) => void;
  closeManage: () => void;
  handleRenameSave: () => void;
  handleDeleteConfirm: () => void;
}

/**
 * Saved-search rename/delete state machine (#6075 / parent #4530).
 *
 * <p>Rename PUTs the display label only (the catalog name key is not renamed
 * on PUT); delete confirms before DELETE. Cancel closes without transport.
 * Errors stay on the dialog; 400/403/404/409 keep every catalog row because
 * the catalog is only merged after the transport resolves.</p>
 */
export function useSavedSearchManage(opts: {
  selectedKey: string;
  selectedLabel: string;
  setCatalog: React.Dispatch<React.SetStateAction<CatalogStatus>>;
  setSelectedSaved: React.Dispatch<React.SetStateAction<string>>;
  renameSavedSearch: (idOrName: string, label: string) => Promise<SearchDef>;
  deleteSavedSearch: (idOrName: string) => Promise<void>;
}): SavedSearchManageApi {
  const {
    selectedKey,
    selectedLabel,
    setCatalog,
    setSelectedSaved,
    renameSavedSearch,
    deleteSavedSearch,
  } = opts;
  const [manageMode, setManageMode] = useState<ManageMode | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [manageBusy, setManageBusy] = useState(false);
  const [manageError, setManageError] = useState<string | null>(null);
  const [manageNotice, setManageNotice] = useState<string | null>(null);

  function openManage(mode: ManageMode): void {
    if (!selectedKey) return;
    setManageError(null);
    setManageNotice(null);
    setRenameDraft(selectedLabel);
    setManageMode(mode);
  }

  function closeManage(): void {
    if (manageBusy) return;
    setManageMode(null);
    setManageError(null);
  }

  async function handleRenameSave(): Promise<void> {
    if (!selectedKey || manageBusy) return;
    const next = renameDraft.trim();
    if (!next) {
      // Blank refused client-side: no PUT, rows untouched (#6075).
      setManageError(message(EXPLORER_MSG.SEARCH_SAVED_RENAME_EMPTY));
      return;
    }
    setManageBusy(true);
    setManageError(null);
    try {
      const updated = await renameSavedSearch(selectedKey, next);
      // Server echo preferred, draft as fallback; key never changes on PUT.
      const label = (updated.label ?? "").trim() || next;
      setCatalog((prev) => renameCatalogRow(prev, selectedKey, label));
      setManageNotice(message(EXPLORER_MSG.SEARCH_SAVED_RENAMED));
      setManageMode(null);
    } catch (err: unknown) {
      setManageError(
        formatApiError(err, message(EXPLORER_MSG.SEARCH_SAVED_RENAME_ERROR)),
      );
    } finally {
      setManageBusy(false);
    }
  }

  async function handleDeleteConfirm(): Promise<void> {
    if (!selectedKey || manageBusy) return;
    setManageBusy(true);
    setManageError(null);
    try {
      await deleteSavedSearch(selectedKey);
      setCatalog((prev) => deleteCatalogRow(prev, selectedKey));
      setSelectedSaved((prev) => (prev === selectedKey ? "" : prev));
      setManageNotice(message(EXPLORER_MSG.SEARCH_SAVED_DELETED));
      setManageMode(null);
    } catch (err: unknown) {
      setManageError(
        formatApiError(err, message(EXPLORER_MSG.SEARCH_SAVED_DELETE_ERROR)),
      );
    } finally {
      setManageBusy(false);
    }
  }

  return {
    manageMode,
    renameDraft,
    manageBusy,
    manageError,
    manageNotice,
    setRenameDraft,
    openManage,
    closeManage,
    handleRenameSave: () => void handleRenameSave(),
    handleDeleteConfirm: () => void handleDeleteConfirm(),
  };
}

/**
 * Free-text query encoded in stored field rows (#8171): the save-as flow
 * stores the ad-hoc query as a {@code sys_title} {@code like} row (see
 * {@link buildSavedSearchFields}), so loading criteria back recovers the
 * query from the first such row. Unknown rows are ignored, never thrown.
 */
export function queryFromSearchFields(
  fields: SearchFieldSummary[] | undefined | null,
): string {
  if (!Array.isArray(fields)) {
    return "";
  }
  for (const row of fields) {
    if (
      row != null &&
      (row.fieldName ?? "").trim().toLowerCase() ===
        SEARCH_FIELD_TITLE.toLowerCase() &&
      (row.operator ?? "").trim().toLowerCase() ===
        SEARCH_SAVE_LIKE_OPERATOR.toLowerCase()
    ) {
      return (row.fieldValue ?? "").trim();
    }
  }
  return "";
}

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const END_OF_DAY_PATTERN = /^\d{4}-\d{2}-\d{2} 23:59:59$/;

function isDateRangeFieldName(fieldName: string): boolean {
  return (
    fieldName === SEARCH_FIELD_CREATED_DATE ||
    fieldName === SEARCH_FIELD_MODIFIED_DATE
  );
}

/** Editor date drafts a stored row round-trips to exactly. */
interface ModeledDateRange {
  from: string;
  to: string;
}

/**
 * Parse a stored date-range row only when the date-only form can round-trip
 * it without changing the stored value (#9917): `between
 * "from,yyyy-MM-dd 23:59:59"`, `greaterThanEqual "yyyy-MM-dd"`, and
 * `lessThanEqual "yyyy-MM-dd 23:59:59"` (plus a legacy date-only `equal` day
 * row from the pre-#9917 form). Any timestamp bound the date inputs cannot
 * represent returns null so the row is carried unchanged instead of being
 * rewritten to midnight.
 */
function parseModeledDateRange(
  operator: string,
  value: string,
): ModeledDateRange | null {
  if (operator === SEARCH_SAVE_BETWEEN_OPERATOR.toLowerCase()) {
    const comma = value.indexOf(",");
    if (comma < 0) {
      return null;
    }
    const from = value.slice(0, comma).trim();
    const to = value.slice(comma + 1).trim();
    if (!DATE_ONLY_PATTERN.test(from) || !END_OF_DAY_PATTERN.test(to)) {
      return null;
    }
    return { from, to: to.slice(0, 10) };
  }
  if (operator === SEARCH_SAVE_GTE_OPERATOR.toLowerCase()) {
    return DATE_ONLY_PATTERN.test(value) ? { from: value, to: "" } : null;
  }
  if (operator === SEARCH_SAVE_LTE_OPERATOR.toLowerCase()) {
    return END_OF_DAY_PATTERN.test(value)
      ? { from: "", to: value.slice(0, 10) }
      : null;
  }
  // Legacy exact-date row: hydrates as a single-day inclusive range.
  if (operator === SEARCH_SAVE_EQUAL_OPERATOR.toLowerCase()) {
    return DATE_ONLY_PATTERN.test(value) ? { from: value, to: value } : null;
  }
  return null;
}

/** Apply one modeled date-range row onto the draft; unmodeled rows are ignored. */
function applyDateRangeRow(
  next: SearchAdvancedCriteria,
  fieldName: string,
  operator: string,
  value: string,
): void {
  const range = parseModeledDateRange(operator, value);
  if (range == null) {
    return;
  }
  if (fieldName === SEARCH_FIELD_CREATED_DATE) {
    next.createdFrom = range.from;
    next.createdTo = range.to;
  } else {
    next.modifiedFrom = range.from;
    next.modifiedTo = range.to;
  }
}

/**
 * Structured drafts encoded in stored field rows (#8171, date ranges #9917):
 * the save-as flow stores each non-blank structured draft keyed by the server
 * item-field name (see {@link buildSavedSearchFields}), so loading criteria
 * back repopulates the filter fieldset. Folder scope is not stored
 * server-side and stays blank. Unknown rows are ignored, never thrown.
 */
export function advancedFromSearchFields(
  fields: SearchFieldSummary[] | undefined | null,
): SearchAdvancedCriteria {
  const next: SearchAdvancedCriteria = { ...EMPTY_ADVANCED_CRITERIA };
  if (!Array.isArray(fields)) {
    return next;
  }
  for (const row of fields) {
    if (row == null) {
      continue;
    }
    const name = (row.fieldName ?? "").trim().toLowerCase();
    const operator = (row.operator ?? "").trim().toLowerCase();
    const value = (row.fieldValue ?? "").trim();
    if (!value) {
      continue;
    }
    if (operator === SEARCH_SAVE_EQUAL_OPERATOR.toLowerCase()) {
      switch (name) {
        case SEARCH_FIELD_CONTENT_TYPE:
          next.contentType = value;
          break;
        case SEARCH_FIELD_WORKFLOW_STATE:
          next.workflowState = value;
          break;
        case SEARCH_FIELD_AUTHOR:
          next.author = value;
          break;
        default:
          break;
      }
    }
    if (isDateRangeFieldName(name)) {
      applyDateRangeRow(next, name, operator, value);
    }
  }
  return next;
}

/**
 * Stored field rows the filter form cannot model (#8171 / #8264).
 *
 * <p>Mirrors {@link queryFromSearchFields} + {@link advancedFromSearchFields}:
 * the first {@code sys_title}/{@code like} row, every non-blank
 * {@code equal} row on the content type / workflow state / author field
 * names, and every round-trippable date-range row on the created / modified
 * date field names (see {@link parseModeledDateRange}; timestamp bounds the
 * date inputs cannot represent stay unmodeled) are modeled (the form
 * round-trips them); every other row — other field names, other operators,
 * repeat title rows — is unmodeled. Field-name matching is case-insensitive,
 * mirroring {@code SearchAdaptor.applyFields}. Callers preserve these rows across
 * Edit-criteria → Save-criteria so a PUT never silently drops server-side
 * criteria the form cannot display ({@code SearchAdaptor.applyFields}
 * replaces the whole field list).</p>
 */
export function unmodeledSearchFields(
  fields: SearchFieldSummary[] | undefined | null,
): SearchFieldSummary[] {
  if (!Array.isArray(fields)) {
    return [];
  }
  const out: SearchFieldSummary[] = [];
  let titleLikeConsumed = false;
  for (const row of fields) {
    if (row == null) {
      continue;
    }
    const name = (row.fieldName ?? "").trim().toLowerCase();
    const operator = (row.operator ?? "").trim().toLowerCase();
    const value = (row.fieldValue ?? "").trim();
    if (
      !titleLikeConsumed &&
      name === SEARCH_FIELD_TITLE.toLowerCase() &&
      operator === SEARCH_SAVE_LIKE_OPERATOR.toLowerCase()
    ) {
      titleLikeConsumed = true;
      continue;
    }
    if (
      operator === SEARCH_SAVE_EQUAL_OPERATOR.toLowerCase() &&
      value &&
      (name === SEARCH_FIELD_CONTENT_TYPE ||
        name === SEARCH_FIELD_WORKFLOW_STATE ||
        name === SEARCH_FIELD_AUTHOR)
    ) {
      continue;
    }
    if (
      value &&
      isDateRangeFieldName(name) &&
      parseModeledDateRange(operator, value) != null
    ) {
      continue;
    }
    out.push(row);
  }
  return out;
}

/** Edit-criteria / save-criteria stay disabled without a runnable selection (#8171). */
export function isEditCriteriaDisabled(
  editBusy: boolean,
  selectedKey: string,
  selectedDef: SearchDef | null | undefined,
): boolean {
  return (
    editBusy || !selectedKey || isCustomViewSavedSearch(selectedDef)
  );
}

/**
 * Deduplicated PUT field rows for Save-criteria (#8264).
 *
 * <p>{@code SearchAdaptor.applyFields} rejects duplicate {@code fieldName}
 * rows case-insensitively (HTTP 400), but the visible drafts and the carried
 * unmodeled rows can name the same field: the form round-trips the first
 * {@code sys_title}/{@code like} row and every non-blank {@code equal} row on
 * the four structured field names, while {@link unmodeledSearchFields} also
 * carries a same-named row (non-{@code like} title, non-{@code equal} or blank
 * structured value, repeat row, or case variant). The visible drafts win —
 * they are what the user just edited — and carried rows are deduplicated
 * against each other, so the PUT never emits duplicate field names.</p>
 *
 * <p>Positions are re-indexed contiguously from {@code 0}; carried rows with
 * a blank field name are dropped (the server rejects those as unknown).</p>
 */
export function mergeSavedSearchFieldsForPut(
  modeled: SearchFieldSummary[],
  carried: SearchFieldSummary[] | undefined | null,
): SearchFieldSummary[] {
  const seen = new Set<string>();
  const out: SearchFieldSummary[] = [];
  for (const row of modeled ?? []) {
    if (row == null) {
      continue;
    }
    seen.add((row.fieldName ?? "").trim().toLowerCase());
    out.push(row);
  }
  for (const row of carried ?? []) {
    if (row == null) {
      continue;
    }
    const key = (row.fieldName ?? "").trim().toLowerCase();
    if (!key || seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push(row);
  }
  return out.map((row, index) => ({ ...row, position: index }));
}

/**
 * Save-criteria stays disabled until this selection's criteria were loaded
 * via Edit-criteria (#8264): saving without a prior load would send only the
 * visible drafts and {@code applyFields} replace semantics would wipe the
 * target search's stored unmodeled rows.
 */
export function isEditSaveDisabled(
  editBusy: boolean,
  selectedKey: string,
  selectedDef: SearchDef | null | undefined,
  canSaveCriteria: boolean,
): boolean {
  return isEditCriteriaDisabled(editBusy, selectedKey, selectedDef) || !canSaveCriteria;
}

/** Transport + state contract for the saved-search edit-criteria flow (#8171). */
export interface SavedSearchEditCriteriaApi {
  editBusy: boolean;
  editError: string | null;
  editNotice: string | null;
  /**
   * True once this selection's criteria were loaded via Edit-criteria
   * (#8264): Save-criteria stays disabled until then so a save without a
   * prior load cannot wipe the target search's stored unmodeled rows.
   */
  canSaveCriteria: boolean;
  clearEditNotice: () => void;
  handleEditLoad: () => void;
  handleEditSave: () => void;
}

/** Options for {@link useSavedSearchEditCriteria}. */
export interface SavedSearchEditCriteriaOptions {
  selectedKey: string;
  selectedLabel: string;
  draft: string;
  advanced: SearchAdvancedCriteria;
  setDraft: (draft: string) => void;
  setAdvanced: (advanced: SearchAdvancedCriteria) => void;
  getSearchDetail: (idOrName: string) => Promise<SearchDef>;
  updateSavedSearch: (
    idOrName: string,
    body: SearchWriteBody,
  ) => Promise<SearchDef>;
  onCatalogReload: () => void;
}

/** Display name for saved-search edit notices: trimmed label, else the key. */
export function savedSearchDisplayName(
  label: string | null | undefined,
  key: string,
): string {
  return ((label || key) ?? "").trim() || key;
}

/**
 * Stale-load guard (#8264): true once a newer load took the token or the
 * picker moved off the search this load fetched.
 */
export function isStaleSavedSearchEditLoad(
  seq: number,
  latestSeq: number,
  currentSelectedKey: string,
  fetchedKey: string,
): boolean {
  return seq !== latestSeq || currentSelectedKey !== fetchedKey;
}

/** Save-criteria request prepared from drafts, or the refusal error. */
export interface SavedSearchEditSavePreparation {
  fields: SearchFieldSummary[];
  error: string | null;
}

/**
 * Save gate + PUT field builder (#8264): refuses until this selection was
 * loaded, then merges the visible drafts over the rows carried from that
 * load so unmodeled server criteria survive the replace.
 */
export function prepareSavedSearchEditSave(
  draft: string,
  advanced: SearchAdvancedCriteria,
  loadedKey: string | null,
  preserved: SearchFieldSummary[],
  key: string,
): SavedSearchEditSavePreparation {
  if (loadedKey !== key) {
    return {
      fields: [],
      error: message(EXPLORER_MSG.SEARCH_SAVED_EDIT_LOAD_FIRST),
    };
  }
  const modeled = buildSavedSearchFields(draft, advanced);
  // Re-append the rows the form cannot model (carried from this search's
  // last load) so the PUT replaces nothing it cannot display. Rows
  // carried from a different selection are never merged here; modeled
  // drafts win over same-named carried rows and positions are re-indexed
  // so the server never sees duplicate fieldNames (#8264).
  const fields = mergeSavedSearchFieldsForPut(
    modeled,
    loadedKey === key ? preserved : [],
  );
  if (fields.length === 0) {
    return {
      fields,
      error: message(EXPLORER_MSG.SEARCH_SAVED_EDIT_NO_CRITERIA),
    };
  }
  return { fields, error: null };
}

interface SavedSearchEditRefs {
  latestRef: { current: SavedSearchEditCriteriaOptions };
  loadSeqRef: { current: number };
  preservedRef: { current: SearchFieldSummary[] };
  loadedKeyRef: { current: string | null };
}

interface SavedSearchEditSetters {
  setLoadedKey: (key: string | null) => void;
  setEditBusy: (busy: boolean) => void;
  setEditError: (error: string | null) => void;
  setEditNotice: (notice: string | null) => void;
}

interface SavedSearchEditLoadContext
  extends SavedSearchEditRefs,
    SavedSearchEditSetters {
  getSearchDetail: (idOrName: string) => Promise<SearchDef>;
}

/** Hydrate the drafts and loaded-selection baseline from a fresh GET detail. */
function commitLoadedSavedSearchDetail(
  detail: SearchDef,
  key: string,
  setDraft: (draft: string) => void,
  setAdvanced: (advanced: SearchAdvancedCriteria) => void,
  ctx: SavedSearchEditRefs & SavedSearchEditSetters,
): void {
  ctx.preservedRef.current = unmodeledSearchFields(detail.fields);
  ctx.loadedKeyRef.current = key;
  ctx.setLoadedKey(key);
  setDraft(queryFromSearchFields(detail.fields));
  setAdvanced(advancedFromSearchFields(detail.fields));
  const label = savedSearchDisplayName(detail.label, key);
  ctx.setEditNotice(
    message(EXPLORER_MSG.SEARCH_SAVED_EDIT_LOADED).replace(
      "{name}",
      () => label,
    ),
  );
}

async function runSavedSearchEditLoad(
  key: string,
  seq: number,
  setDraft: (draft: string) => void,
  setAdvanced: (advanced: SearchAdvancedCriteria) => void,
  ctx: SavedSearchEditLoadContext,
): Promise<void> {
  try {
    const detail = await ctx.getSearchDetail(key);
    // Stale-load guard: a newer load started, or the picker moved on —
    // landing this detail would hydrate the wrong search (#8264).
    if (
      isStaleSavedSearchEditLoad(
        seq,
        ctx.loadSeqRef.current,
        ctx.latestRef.current.selectedKey,
        key,
      )
    ) {
      return;
    }
    commitLoadedSavedSearchDetail(detail, key, setDraft, setAdvanced, ctx);
  } catch (err: unknown) {
    // A superseded load reports nothing: the newer load (or the new
    // selection's cleared state) owns the panel outcome (#8264).
    if (
      isStaleSavedSearchEditLoad(
        seq,
        ctx.loadSeqRef.current,
        ctx.latestRef.current.selectedKey,
        key,
      )
    ) {
      return;
    }
    ctx.setEditError(
      formatApiError(err, message(EXPLORER_MSG.SEARCH_SAVED_EDIT_LOAD_ERROR)),
    );
  } finally {
    // Only the newest load releases the busy flag; a superseded load
    // must not re-enable the buttons mid-flight (#8264).
    if (seq === ctx.loadSeqRef.current) {
      ctx.setEditBusy(false);
    }
  }
}

/**
 * Stamp a saved PUT's outcome only while the saved selection is still
 * selected, refreshing the carried baseline from what the server now has.
 * The PUT already landed server-side on a selection switch, so the catalog
 * still reloads; only the outcome notice follows the saved selection.
 */
function commitSavedSearchEditSuccess(
  currentSelectedKey: string,
  key: string,
  label: string,
  fields: SearchFieldSummary[],
  ctx: Pick<SavedSearchEditRefs, "preservedRef"> &
    Pick<SavedSearchEditSetters, "setEditNotice">,
): void {
  if (currentSelectedKey !== key) {
    return;
  }
  // Baseline refresh (#8264): the PUT just superseded the carried rows via
  // modeled-wins dedupe, so the next save without a reload must carry what
  // the server now has — not the stale pre-PUT baseline, whose superseded
  // rows would otherwise resurrect.
  ctx.preservedRef.current = unmodeledSearchFields(fields);
  ctx.setEditNotice(
    message(EXPLORER_MSG.SEARCH_SAVED_EDIT_SAVED).replace(
      "{name}",
      () => label,
    ),
  );
}

interface SavedSearchEditSaveContext
  extends SavedSearchEditRefs,
    SavedSearchEditSetters {
  updateSavedSearch: (
    idOrName: string,
    body: SearchWriteBody,
  ) => Promise<SearchDef>;
  onCatalogReload: () => void;
}

async function runSavedSearchEditSave(
  key: string,
  selectedLabel: string,
  draft: string,
  advanced: SearchAdvancedCriteria,
  ctx: SavedSearchEditSaveContext,
): Promise<void> {
  // Clear the previous outcome first: a stale "loaded" notice must not
  // linger under a fresh error or satisfy a post-save visibility gate.
  ctx.setEditNotice(null);
  // Save gate, defense in depth (#8264): the button stays disabled until
  // this selection's criteria were loaded (see canSaveCriteria), and a
  // save without a carried baseline would wipe the target search's stored
  // unmodeled rows under applyFields replace semantics.
  const prepared = prepareSavedSearchEditSave(
    draft,
    advanced,
    ctx.loadedKeyRef.current,
    ctx.preservedRef.current,
    key,
  );
  if (prepared.error !== null) {
    ctx.setEditError(prepared.error);
    return;
  }
  ctx.setEditBusy(true);
  ctx.setEditError(null);
  try {
    // Minimal PUT: omitted label/type/displayFormatId leave the stored
    // values unchanged (REST updateSearch); fields replaces criteria.
    // The catalog name key is not renamed on PUT.
    await ctx.updateSavedSearch(key, { name: key, fields: prepared.fields });
    // Post-await selection guard (#8264): a picker switch (or delete)
    // settling mid-PUT must not stamp this save's notice under the new
    // selection.
    commitSavedSearchEditSuccess(
      ctx.latestRef.current.selectedKey,
      key,
      savedSearchDisplayName(selectedLabel, key),
      prepared.fields,
      ctx,
    );
    ctx.onCatalogReload();
  } catch (err: unknown) {
    // A save that settles after the picker moved on reports nothing: the
    // new selection's cleared state owns the panel outcome (#8264).
    if (ctx.latestRef.current.selectedKey !== key) {
      return;
    }
    ctx.setEditError(
      formatApiError(err, message(EXPLORER_MSG.SEARCH_SAVED_EDIT_SAVE_ERROR)),
    );
  } finally {
    ctx.setEditBusy(false);
  }
}

/**
 * Saved-search criteria edit state machine (#8171 / parent #4530).
 *
 * <p>"Edit criteria" hydrates the filter controls from
 * {@code GET /services/searches/{idOrName}} (free-text query + structured
 * drafts) and carries forward the stored rows the form cannot model (see
 * {@link unmodeledSearchFields}); "Save criteria" persists the current
 * drafts in place via {@code PUT /services/searches/{idOrName}} with the
 * field rows rebuilt by {@link buildSavedSearchFields} plus those carried
 * rows re-appended (the catalog name key is not renamed on PUT), so a PUT
 * never silently drops unmodeled server-side criteria (#8264). The catalog
 * reloads only after the transport resolves. Errors stay on the panel;
 * 400/403/404/409 keep the drafts and every catalog row because nothing is
 * merged until the transport resolves. Read-only / system rows surface the
 * server 403/409 message instead of a silent no-op.</p>
 *
 * <p>Stale-load guard (#8264): each load takes a sequence token and
 * re-checks the selection after the await — a superseded GET (selection
 * moved on, or a newer load started) hydrates nothing. Changing the picker
 * selection clears the carried rows and the edit notice/error.</p>
 */
export function useSavedSearchEditCriteria(
  opts: SavedSearchEditCriteriaOptions,
): SavedSearchEditCriteriaApi {
  const {
    getSearchDetail,
    updateSavedSearch,
    onCatalogReload,
  } = opts;
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editNotice, setEditNotice] = useState<string | null>(null);

  // Latest drafts/label at fire time + selection guard after awaits: the
  // handlers are invoked from button clicks after edits, so they read the
  // props through this ref instead of stale closures. The load sequence
  // token below disambiguates overlapping GETs (#8264).
  const latestRef = useRef(opts);
  latestRef.current = opts;
  // Monotonic load token: each Edit-criteria GET takes a token; only the
  // newest token may hydrate drafts (stale-load guard, #8264).
  const loadSeqRef = useRef(0);
  // Stored rows the form cannot model, carried from the last successful
  // load so Save-criteria re-appends them instead of dropping them (#8264).
  // Tied to loadedKeyRef: only merged back when saving the same search.
  const preservedRef = useRef<SearchFieldSummary[]>([]);
  const loadedKeyRef = useRef<string | null>(null);
  // Render-time mirror of loadedKeyRef so the Save-criteria button disables
  // until this selection's criteria were loaded (#8264). Refs alone would
  // not re-render the picker after the GET lands.
  const [loadedKey, setLoadedKey] = useState<string | null>(null);

  // A new picker selection starts a fresh edit cycle: drop rows carried
  // from the previous search and clear the previous outcome (#8264).
  const selectedKeySnapshot = opts.selectedKey;
  useEffect(() => {
    preservedRef.current = [];
    loadedKeyRef.current = null;
    setLoadedKey(null);
    setEditNotice(null);
    setEditError(null);
  }, [selectedKeySnapshot]);

  function clearEditNotice(): void {
    setEditNotice(null);
  }

  return {
    editBusy,
    editError,
    editNotice,
    canSaveCriteria:
      loadedKey != null && loadedKey === latestRef.current.selectedKey,
    clearEditNotice,
    handleEditLoad: () => {
      const { selectedKey: key, setDraft, setAdvanced } = latestRef.current;
      if (!key || editBusy) return;
      const seq = loadSeqRef.current + 1;
      loadSeqRef.current = seq;
      setEditBusy(true);
      setEditError(null);
      setEditNotice(null);
      void runSavedSearchEditLoad(key, seq, setDraft, setAdvanced, {
        latestRef,
        loadSeqRef,
        preservedRef,
        loadedKeyRef,
        setLoadedKey,
        setEditBusy,
        setEditError,
        setEditNotice,
        getSearchDetail,
      });
    },
    handleEditSave: () => {
      const {
        selectedKey: key,
        selectedLabel,
        draft,
        advanced,
      } = latestRef.current;
      if (!key || editBusy) return;
      void runSavedSearchEditSave(key, selectedLabel, draft, advanced, {
        latestRef,
        loadSeqRef,
        preservedRef,
        loadedKeyRef,
        setLoadedKey,
        setEditBusy,
        setEditError,
        setEditNotice,
        updateSavedSearch,
        onCatalogReload,
      });
    },
  };
}

/**
 * Normalize a requested page origin to the 1-based server contract (#8145):
 * out-of-range offsets clamp to the first page.
 */
export function normalizeSearchStartIndex(startIndex: number): number {
  return startIndex >= 1 ? Math.floor(startIndex) : 1;
}

/**
 * Merge the structured drafts over the host criteria (#8145, extracted from
 * {@link SearchPanel}): an operator-typed filter wins on a shared
 * {@code searchFields} key; a typed folder scope wins over the host folder,
 * and a blank scope falls back to it. An empty merged map is omitted so the
 * POST stays minimal.
 */
export function buildSearchCriteria(
  query: string,
  startIndex: number,
  adv: SearchAdvancedCriteria,
  initialCriteria: PSSearchCriteria,
  pageSize: number,
  sort?: ResultSortState,
): PSSearchCriteria {
  const folderDraft = adv.folderScope.trim();
  const searchFields = {
    ...initialCriteria.searchFields,
    ...buildAdvancedSearchFields(adv),
  };
  const sortColumn =
    sort !== undefined
      ? normalizeResultSortColumn(sort.sortColumn)
      : normalizeResultSortColumn(initialCriteria.sortColumn);
  const sortOrder =
    sort !== undefined
      ? normalizeResultSortDirection(sort.sortOrder)
      : normalizeResultSortDirection(initialCriteria.sortOrder);
  return {
    ...initialCriteria,
    ...buildDateRangeCriteria(adv, initialCriteria),
    query,
    startIndex,
    maxResults: pageSize,
    sortColumn: sortColumn || undefined,
    sortOrder: sortColumn ? sortOrder : undefined,
    folderPath: toRepositorySearchFolderPath(
      folderDraft ? folderDraft : initialCriteria.folderPath,
    ),
    searchFields:
      Object.keys(searchFields).length > 0 ? searchFields : undefined,
  };
}

/** ARIA label for the search landmark; defaults to "Search". */
export function searchPanelAriaLabel(ariaLabel: string | undefined): string {
  return ariaLabel ?? message(EXPLORER_MSG.SEARCH_TITLE);
}

/** Placeholder naming the host folder scope for the filter fieldset. */
export function searchFolderPlaceholder(
  folderPath: string | undefined,
): string {
  return folderPath ?? message(EXPLORER_MSG.SEARCH_FILTER_FOLDER_PLACEHOLDER);
}

/** Submit stays disabled while a run is in flight or the draft is blank. */
export function isSearchSubmitDisabled(
  statusKind: Status["kind"],
  draft: string,
): boolean {
  return statusKind === "loading" || draft.trim().length === 0;
}

/** Save-as stays disabled while loading or without an ad-hoc run to save. */
export function isSaveAsDisabled(
  statusKind: Status["kind"],
  lastRun: LastRun | null,
): boolean {
  return statusKind === "loading" || lastRun?.mode !== "query";
}

/** Saved-search Run stays disabled while loading, unselected, or custom-view. */
export function isSavedRunDisabled(
  statusKind: Status["kind"],
  selectedKey: string,
  selectedDef: SearchDef | null | undefined,
): boolean {
  return (
    statusKind === "loading" ||
    !selectedKey ||
    isCustomViewSavedSearch(selectedDef)
  );
}

/** Rename/delete stay disabled without a runnable selection (#6075). */
export function isManageDisabled(
  manageBusy: boolean,
  selectedKey: string,
  selectedDef: SearchDef | null | undefined,
): boolean {
  return (
    manageBusy || !selectedKey || isCustomViewSavedSearch(selectedDef)
  );
}

type FreeTextTransportOutcome =
  | { ok: true; results: PSSearchResults }
  | { ok: false; message: string };

/**
 * POST free-text criteria and normalize transport failures (#8145, extracted
 * from {@link SearchPanel} so the component keeps only status transitions).
 */
export async function executeFreeTextTransport(opts: {
  criteria: PSSearchCriteria;
  search: (criteria: PSSearchCriteria) => Promise<PSSearchResults>;
}): Promise<FreeTextTransportOutcome> {
  try {
    const results = await opts.search(opts.criteria);
    return { ok: true, results };
  } catch (err: unknown) {
    return {
      ok: false,
      message: formatApiError(err, message(EXPLORER_MSG.SEARCH_ERROR)),
    };
  }
}

type SavedTransportOutcome =
  | { ok: true; results: PSSearchResults }
  | { ok: false; message: string };

/**
 * POST a saved-search execute and normalize transport failures (#8145,
 * extracted from {@link SearchPanel} so the component keeps only status
 * transitions).
 */
export async function executeSavedTransport(opts: {
  idOrName: string;
  request: SearchExecuteRequest;
  executeSavedSearch: (
    idOrName: string,
    request?: SearchExecuteRequest | null,
  ) => Promise<PSSearchResults | SearchExecuteResult>;
}): Promise<SavedTransportOutcome> {
  try {
    const raw = await opts.executeSavedSearch(opts.idOrName, opts.request);
    return { ok: true, results: toSearchResults(raw) };
  } catch (err: unknown) {
    return {
      ok: false,
      message: formatApiError(err, message(EXPLORER_MSG.SEARCH_ERROR)),
    };
  }
}

/** Locale-sorted catalog rows for the picker (#8145). */
export function useSortedCatalog(catalog: CatalogStatus): SearchDef[] {
  return useMemo(() => {
    if (catalog.kind !== "ready") return [];
    return [...catalog.items].sort((a, b) =>
      searchLabel(a).localeCompare(searchLabel(b), undefined, {
        sensitivity: "base",
      }),
    );
  }, [catalog]);
}

/** Row matching the picker selection, if the catalog is ready (#8145). */
export function selectSavedSearchDef(
  catalog: CatalogStatus,
  sortedItems: SearchDef[],
  selectedKey: string,
): SearchDef | undefined {
  if (catalog.kind !== "ready") return undefined;
  return sortedItems.find((d) => searchKey(d) === selectedKey);
}

/** Display label for the selected row, blank when nothing is selected. */
export function selectedSearchLabel(
  selectedDef: SearchDef | undefined,
): string {
  return selectedDef ? searchLabel(selectedDef) : "";
}

/**
 * Retain the last successful rows and steer focus after a saved-search
 * execute lands (#6420, extracted from {@link SearchPanel}).
 */
export function useSearchResultRetention(
  status: Status,
  lastResultsRef: React.RefObject<PSSearchResults | null>,
  focusResultsPendingRef: React.RefObject<boolean>,
  resultsRef: React.RefObject<HTMLUListElement | null>,
): void {
  useEffect(() => {
    if (status.kind === "ready") {
      lastResultsRef.current = status.results;
      if (focusResultsPendingRef.current) {
        focusResultsPendingRef.current = false;
        resultsRef.current?.focus();
      }
    } else if (status.kind === "error") {
      focusResultsPendingRef.current = false;
    }
  }, [status, lastResultsRef, focusResultsPendingRef, resultsRef]);
}

/**
 * Mirror the host query into the draft and auto-run it on mount
 * (extracted from {@link SearchPanel}).
 */
export function useInitialQuerySearch(
  initialQuery: string,
  setDraft: (draft: string) => void,
  runSearch: (query: string) => Promise<void>,
): void {
  useEffect(() => {
    setDraft(initialQuery);
    if (initialQuery) {
      void runSearch(initialQuery);
    }
    // We intentionally exclude `runSearch` from deps — it captures
    // initialCriteria once via the SearchPanel closure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);
}

/** Saved-search catalog load keyed on an epoch bump (#8145). */
export interface SavedSearchCatalogApi {
  catalog: CatalogStatus;
  setCatalog: React.Dispatch<React.SetStateAction<CatalogStatus>>;
  reloadCatalog: () => void;
}

/**
 * Saved-search catalog load (extracted from {@link SearchPanel}). The epoch
 * bump reloads the picker so a newly saved row is runnable from the list.
 */
export function useSavedSearchCatalog(
  listSavedSearches: () => Promise<SearchDef[]>,
): SavedSearchCatalogApi {
  const [catalog, setCatalog] = useState<CatalogStatus>({ kind: "loading" });
  const [catalogEpoch, setCatalogEpoch] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setCatalog({ kind: "loading" });
    listSavedSearches()
      .then((items) => {
        if (cancelled) return;
        const list = Array.isArray(items) ? items : [];
        if (list.length === 0) {
          setCatalog({ kind: "empty" });
          return;
        }
        setCatalog({ kind: "ready", items: list });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setCatalog({
          kind: "error",
          message: formatApiError(err, message(EXPLORER_MSG.SEARCH_SAVED_ERROR)),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [listSavedSearches, catalogEpoch]);

  return {
    catalog,
    setCatalog,
    reloadCatalog: () => setCatalogEpoch((n) => n + 1),
  };
}

/** Save-as-saved-search dialog state machine (#8112, extracted from {@link SearchPanel}). */
export interface SaveSearchAsApi {
  saveOpen: boolean;
  saveName: string;
  saveLabel: string;
  saveBusy: boolean;
  saveError: string | null;
  saveNotice: string | null;
  setSaveName: (value: string) => void;
  setSaveLabel: (value: string) => void;
  clearSaveNotice: () => void;
  /** Unconditional close + notice clear for a fresh saved-search execute. */
  resetForExecute: () => void;
  handleSaveOpen: () => void;
  handleSaveClose: () => void;
  handleSaveConfirm: () => void;
}

export function useSaveSearchAsDialog(opts: {
  lastRun: LastRun | null;
  createSavedSearch: (body: SearchWriteBody) => Promise<SearchDef>;
  onCatalogReload: () => void;
}): SaveSearchAsApi {
  const { lastRun, createSavedSearch, onCatalogReload } = opts;
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [saveLabel, setSaveLabel] = useState("");
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  /** Open the save dialog seeded from the last ad-hoc run (#8112). */
  function handleSaveOpen(): void {
    setSaveError(null);
    setSaveNotice(null);
    setSaveLabel("");
    setSaveName("");
    setSaveOpen(true);
  }

  function handleSaveClose(): void {
    if (saveBusy) return;
    setSaveOpen(false);
    setSaveError(null);
  }

  function clearSaveNotice(): void {
    setSaveNotice(null);
  }

  function resetForExecute(): void {
    setSaveOpen(false);
    setSaveNotice(null);
  }

  async function handleSaveConfirm(): Promise<void> {
    if (saveBusy || lastRun?.mode !== "query") return;
    const name = saveName.trim();
    if (!isValidSearchName(name)) {
      setSaveError(message(EXPLORER_MSG.SEARCH_SAVE_NAME_INVALID));
      return;
    }
    const fields = buildSavedSearchFields(lastRun.query, lastRun.advanced);
    if (fields.length === 0) {
      setSaveError(message(EXPLORER_MSG.SEARCH_SAVE_NO_CRITERIA));
      return;
    }
    setSaveBusy(true);
    setSaveError(null);
    try {
      const created = await createSavedSearch({
        name,
        label: saveLabel.trim() || name,
        type: SEARCH_TYPE_STANDARD,
        fields,
      });
      const createdKey = searchKey(created);
      setSaveNotice(
        message(EXPLORER_MSG.SEARCH_SAVE_SUCCESS).replace("{name}", () => createdKey || name),
      );
      setSaveOpen(false);
      // Reload the picker so the new row is runnable from the list.
      onCatalogReload();
    } catch (err: unknown) {
      setSaveError(
        formatApiError(err, message(EXPLORER_MSG.SEARCH_SAVE_ERROR)),
      );
    } finally {
      setSaveBusy(false);
    }
  }

  return {
    saveOpen,
    saveName,
    saveLabel,
    saveBusy,
    saveError,
    saveNotice,
    setSaveName,
    setSaveLabel,
    clearSaveNotice,
    resetForExecute,
    handleSaveOpen,
    handleSaveClose,
    handleSaveConfirm: () => void handleSaveConfirm(),
  };
}

/** Per-request sort / page-size overrides for result-control reruns (#9713). */
export interface SearchResultOverrides {
  sortColumn?: string;
  sortOrder?: ResultSortDirection;
  pageSize?: number;
}

/** Free-text + saved-search execution (extracted from {@link SearchPanel}). */
export interface SearchExecutionApi {
  runSearch: (
    query: string,
    startIndex?: number,
    adv?: SearchAdvancedCriteria,
    overrides?: SearchResultOverrides,
  ) => Promise<void>;
  runSavedSearch: (
    idOrName: string,
    label: string,
    startIndex?: number,
    overrides?: SearchResultOverrides,
  ) => Promise<void>;
}

/**
 * Free-text + saved-search execution transport and status transitions
 * (#8145). The component keeps only the last-run state; this hook owns the
 * POST sequencing (NUL/empty guards, pager rebase, retained-rows fallback)
 * so the component stays under the cognitive-complexity threshold.
 */
export function useSearchExecution(opts: {
  search: (criteria: PSSearchCriteria) => Promise<PSSearchResults>;
  executeSavedSearch: (
    idOrName: string,
    request?: SearchExecuteRequest | null,
  ) => Promise<PSSearchResults | SearchExecuteResult>;
  initialCriteria: PSSearchCriteria;
  pageSize: number;
  sortColumn: string;
  sortOrder: ResultSortDirection;
  advanced: SearchAdvancedCriteria;
  setLastRun: React.Dispatch<React.SetStateAction<LastRun | null>>;
  setStatus: React.Dispatch<React.SetStateAction<Status>>;
  lastResultsRef: React.RefObject<PSSearchResults | null>;
  focusResultsPendingRef: React.RefObject<boolean>;
  resetSaveForExecute: () => void;
}): SearchExecutionApi {
  const {
    search,
    executeSavedSearch,
    initialCriteria,
    pageSize,
    sortColumn,
    sortOrder,
    advanced,
    setLastRun,
    setStatus,
    lastResultsRef,
    focusResultsPendingRef,
    resetSaveForExecute,
  } = opts;

  async function runSearch(
    query: string,
    startIndex = 1,
    adv: SearchAdvancedCriteria = advanced,
    overrides?: SearchResultOverrides,
  ): Promise<void> {
    // U+0000 stays in the panel and is not POSTed (#5575).
    if (searchQueryContainsNul(query)) {
      setStatus({
        kind: "invalid",
        query,
        message: message(EXPLORER_MSG.SEARCH_QUERY_NUL),
      });
      return;
    }
    const trimmed = query.trim();
    if (trimmed.length === 0) {
      setStatus({ kind: "idle", query: "" });
      return;
    }
    const page = normalizeSearchStartIndex(startIndex);
    const effPageSize = normalizeResultPageSize(overrides?.pageSize, pageSize);
    const effSort: ResultSortState = {
      sortColumn:
        overrides?.sortColumn !== undefined
          ? normalizeResultSortColumn(overrides.sortColumn)
          : sortColumn,
      sortOrder: overrides?.sortOrder ?? sortOrder,
    };
    setLastRun({ mode: "query", query: trimmed, startIndex: page, advanced: adv });
    setStatus({ kind: "loading", query: trimmed });
    const outcome = await executeFreeTextTransport({
      criteria: buildSearchCriteria(
        trimmed,
        page,
        adv,
        initialCriteria,
        effPageSize,
        effSort,
      ),
      search,
    });
    if (!outcome.ok) {
      setStatus({
        kind: "error",
        query: trimmed,
        message: outcome.message,
        retained: lastResultsRef.current ?? undefined,
      });
      return;
    }
    // Rebase the pager on the server-returned startIndex: the server
    // clamps out-of-range offsets to the last valid page, and the next
    // turn must compute from what is shown, not what was asked.
    setLastRun({
      mode: "query",
      query: trimmed,
      startIndex: searchResultsStartIndex(outcome.results),
      advanced: adv,
    });
    setStatus({ kind: "ready", query: trimmed, results: outcome.results });
  }

  async function runSavedSearch(
    idOrName: string,
    label: string,
    startIndex = 1,
    overrides?: SearchResultOverrides,
  ): Promise<void> {
    const key = idOrName.trim();
    if (!key) {
      return;
    }
    const display = (label || key).trim();
    const page = normalizeSearchStartIndex(startIndex);
    const effPageSize = normalizeResultPageSize(overrides?.pageSize, pageSize);
    const effSortColumn =
      overrides?.sortColumn !== undefined
        ? normalizeResultSortColumn(overrides.sortColumn)
        : sortColumn;
    const effSortOrder = overrides?.sortOrder ?? sortOrder;
    setLastRun({ mode: "saved", idOrName: key, label: display, startIndex: page });
    focusResultsPendingRef.current = true;
    // A fresh execute leaves the save dialog behind (its confirm only
    // applies to ad-hoc runs).
    resetSaveForExecute();
    setStatus({ kind: "loading", query: display });
    const request: SearchExecuteRequest = {
      folderPath: toRepositorySearchFolderPath(initialCriteria.folderPath),
      startIndex: page,
      maxResults: effPageSize,
    };
    if (effSortColumn) {
      request.sortColumn = effSortColumn;
      request.sortOrder = effSortOrder;
    }
    const outcome = await executeSavedTransport({
      idOrName: key,
      request,
      executeSavedSearch,
    });
    if (!outcome.ok) {
      focusResultsPendingRef.current = false;
      setStatus({
        kind: "error",
        query: display,
        message: outcome.message,
        retained: lastResultsRef.current ?? undefined,
      });
      return;
    }
    setLastRun({
      mode: "saved",
      idOrName: key,
      label: display,
      startIndex: searchResultsStartIndex(outcome.results),
    });
    setStatus({ kind: "ready", query: display, results: outcome.results });
  }

  return { runSearch, runSavedSearch };
}

/** Retry + pager re-issue of the last run (#8145, extracted from {@link SearchPanel}). */
export interface SearchRerunApi {
  handleRetry: () => void;
  handlePage: (delta: 1 | -1) => void;
  handleNextPage: () => void;
  handlePreviousPage: () => void;
}

export function useSearchRerun(opts: {
  lastRun: LastRun | null;
  status: Status;
  pageSize: number;
  runSearch: (
    query: string,
    startIndex?: number,
    adv?: SearchAdvancedCriteria,
  ) => Promise<void>;
  runSavedSearch: (
    idOrName: string,
    label: string,
    startIndex?: number,
  ) => Promise<void>;
}): SearchRerunApi {
  const { lastRun, status, pageSize, runSearch, runSavedSearch } = opts;

  function handleRetry(): void {
    if (lastRun?.mode === "saved") {
      void runSavedSearch(lastRun.idOrName, lastRun.label, lastRun.startIndex);
      return;
    }
    if (lastRun?.mode === "query") {
      void runSearch(lastRun.query, lastRun.startIndex, lastRun.advanced);
      return;
    }
    if (status.kind === "error") {
      void runSearch(status.query);
    }
  }

  /** Re-issue the last run on a neighbouring page (#8112). */
  function handlePage(delta: 1 | -1): void {
    if (lastRun == null || status.kind === "loading") {
      return;
    }
    const page = Math.max(1, lastRun.startIndex + delta * pageSize);
    if (lastRun.mode === "saved") {
      void runSavedSearch(lastRun.idOrName, lastRun.label, page);
      return;
    }
    // Free-text turns reuse the executed drafts, not later input edits.
    void runSearch(lastRun.query, page, lastRun.advanced);
  }

  function handleNextPage(): void {
    handlePage(1);
  }

  function handlePreviousPage(): void {
    handlePage(-1);
  }

  return { handleRetry, handlePage, handleNextPage, handlePreviousPage };
}

/**
 * Save-as-saved-search row: opener button, notice, and dialog (#8112,
 * extracted from {@link SearchPanel}).
 */
function SearchSaveAsSection(props: {
  statusKind: Status["kind"];
  lastRun: LastRun | null;
  save: SaveSearchAsApi;
}): React.JSX.Element {
  const { statusKind, lastRun, save } = props;
  return (
    <>
      <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
        <button
          type="button"
          data-testid="search-panel-save-open"
          disabled={isSaveAsDisabled(statusKind, lastRun)}
          onClick={(e) => {
            captureDialogOpener(e.currentTarget);
            save.handleSaveOpen();
          }}
          title={message(EXPLORER_MSG.SEARCH_SAVE_OPEN_TITLE)}
        >
          {message(EXPLORER_MSG.SEARCH_SAVE_OPEN)}
        </button>
      </div>
      {save.saveNotice ? (
        <p
          role="status"
          data-testid="search-panel-save-notice"
          style={{ marginTop: 8, color: "#276749" }}
        >
          {save.saveNotice}
        </p>
      ) : null}
      <SaveSearchDialog
        open={save.saveOpen}
        busy={save.saveBusy}
        error={save.saveError}
        name={save.saveName}
        label={save.saveLabel}
        onName={save.setSaveName}
        onLabel={save.setSaveLabel}
        onSave={save.handleSaveConfirm}
        onClose={save.handleSaveClose}
      />
    </>
  );
}

/**
 * Saved-search picker row: catalog picker, manage notice, and rename/delete
 * dialog (#6075, extracted from {@link SearchPanel}).
 */
function SavedSearchCatalogSection(props: {
  catalog: CatalogStatus;
  sortedItems: SearchDef[];
  selectedKey: string;
  selectedDef: SearchDef | undefined;
  statusKind: Status["kind"];
  manage: SavedSearchManageApi;
  edit: SavedSearchEditCriteriaApi;
  onSelectKey: (key: string) => void;
  onRun: () => void;
  /** Open the selected custom URL view in Views (#9668); absent in hosts without Views. */
  onOpenInViews?: () => void;
  onRetryCatalog: () => void;
}): React.JSX.Element {
  const {
    catalog,
    sortedItems,
    selectedKey,
    selectedDef,
    statusKind,
    manage,
    edit,
    onSelectKey,
    onRun,
    onOpenInViews,
    onRetryCatalog,
  } = props;
  // Mutual exclusion across the edit and manage dialogs (#8280): the picker
  // already locks on either busy flag, so edit/save pass the same union.
  const editControlsBusy = edit.editBusy || manage.manageBusy;
  // Save-criteria is blocked only because this editable selection's criteria
  // have not been loaded yet (#8264/#8280): the tooltip tells the operator to
  // load first instead of advertising save.
  const editSaveNeedsLoad =
    !edit.canSaveCriteria &&
    !isEditCriteriaDisabled(false, selectedKey, selectedDef);
  return (
    <>
      <SavedSearchPicker
        catalog={catalog}
        sortedItems={sortedItems}
        selectedKey={selectedKey}
        onSelectKey={onSelectKey}
        onRun={onRun}
        onOpenInViews={onOpenInViews}
        openInViewsDisabled={editControlsBusy}
        onRetryCatalog={onRetryCatalog}
        runDisabled={isSavedRunDisabled(statusKind, selectedKey, selectedDef)}
        selectedIsCustom={isCustomViewSavedSearch(selectedDef)}
        selectDisabled={editControlsBusy}
        manageDisabled={
          isManageDisabled(
            editControlsBusy,
            selectedKey,
            selectedDef,
          )
        }
        onRename={() => manage.openManage("rename")}
        onDelete={() => manage.openManage("delete")}
        editDisabled={isEditCriteriaDisabled(
          editControlsBusy,
          selectedKey,
          selectedDef,
        )}
        editSaveDisabled={isEditSaveDisabled(
          editControlsBusy,
          selectedKey,
          selectedDef,
          edit.canSaveCriteria,
        )}
        editSaveNeedsLoad={editSaveNeedsLoad}
        onEdit={edit.handleEditLoad}
        onEditSave={edit.handleEditSave}
      />
      {manage.manageNotice ? (
        <p
          role="status"
          data-testid="search-panel-saved-manage-notice"
          style={{ marginTop: 8, color: "#276749" }}
        >
          {manage.manageNotice}
        </p>
      ) : null}
      {edit.editNotice ? (
        <p
          role="status"
          data-testid="search-panel-saved-edit-notice"
          style={{ marginTop: 8, color: "#276749" }}
        >
          {edit.editNotice}
        </p>
      ) : null}
      {edit.editError ? (
        <p
          role="alert"
          data-testid="search-panel-saved-edit-error"
          style={{ color: "#a00", margin: "8px 0 0 0" }}
        >
          {edit.editError}
        </p>
      ) : null}
      <ManageSavedSearchDialog
        mode={manage.manageMode}
        busy={manage.manageBusy}
        error={manage.manageError}
        currentLabel={selectedDef ? searchLabel(selectedDef) : ""}
        renameDraft={manage.renameDraft}
        onRenameDraft={manage.setRenameDraft}
        onSaveRename={manage.handleRenameSave}
        onConfirmDelete={manage.handleDeleteConfirm}
        onClose={manage.closeManage}
      />
    </>
  );
}

export function SearchPanel(props: SearchPanelProps): React.JSX.Element {
  const {
    initialQuery = "",
    onQueryChange,
    initialCriteria = {},
    search = searchExtended,
    listSavedSearches = listExplorerSavedSearches,
    executeSavedSearch = executeSearchApi,
    renameSavedSearch = defaultRenameSavedSearch,
    deleteSavedSearch = deleteSearchApi,
    createSavedSearch = createSearchApi,
    getSearchDetail = getSearchDetailApi,
    updateSavedSearch = saveSearchApi,
    onOpenInViews,
    loadContentTypeOptions = loadContentTypeFilterOptions,
    loadWorkflowStateOptions = loadWorkflowStateFilterOptions,
    onOpen,
    onReveal,
    selectedItemId,
    selectedItemIds,
    onSelectItem,
    onToggleSelectItem,
    onItemContextMenu,
    ariaLabel,
    className,
    searchShortcutHint,
  } = props;
  const [status, setStatus] = useState<Status>({
    kind: "idle",
    query: initialQuery,
  });
  const [draft, setDraft] = useState(initialQuery);
  /**
   * Mirror the draft query to the host (#9849, parent #4530) so the Explorer
   * URL carries {@code ?search=}. The host stores it without feeding it back
   * as {@code initialQuery}, so typing never re-executes the search.
   */
  useEffect(() => {
    onQueryChange?.(draft);
  }, [draft, onQueryChange]);
  const [selectedSaved, setSelectedSaved] = useState("");
  const [lastRun, setLastRun] = useState<LastRun | null>(null);
  /**
   * Structured filter drafts. The folder scope starts blank so it tracks
   * the host folder dynamically (the placeholder names it); a typed scope
   * overrides the host folder for the next Submit.
   */
  const [advanced, setAdvanced] = useState<SearchAdvancedCriteria>({
    ...EMPTY_ADVANCED_CRITERIA,
  });
  /** Page size pinned by the host ({@code maxResults}) or the default. */
  const [pageSize, setPageSize] = useState<number>(() =>
    searchPageSize(initialCriteria.maxResults),
  );
  /** Active sort column; blank keeps the server's natural order (#9713). */
  const [sortColumn, setSortColumn] = useState<string>(() =>
    normalizeResultSortColumn(initialCriteria.sortColumn),
  );
  /** Active sort direction (#9713). */
  const [sortOrder, setSortOrder] = useState<ResultSortDirection>(() =>
    normalizeResultSortDirection(initialCriteria.sortOrder),
  );
  const resultsRef = useRef<HTMLUListElement>(null);
  /** Last successful result set so a failed execute keeps prior rows (#6420). */
  const lastResultsRef = useRef<PSSearchResults | null>(null);
  /**
   * Focus the results region once the pending saved-search execute lands
   * (#6420). Free-text submit keeps focus in the query input; only the
   * saved-search round-trip moves focus, and only on success.
   */
  const focusResultsPendingRef = useRef(false);

  useSearchResultRetention(
    status,
    lastResultsRef,
    focusResultsPendingRef,
    resultsRef,
  );
  const catalogApi = useSavedSearchCatalog(listSavedSearches);
  const sortedCatalog = useSortedCatalog(catalogApi.catalog);
  const selectedDef = selectSavedSearchDef(
    catalogApi.catalog,
    sortedCatalog,
    selectedSaved,
  );

  /** Rename/delete state machine for the selected saved search (#6075). */
  const manage = useSavedSearchManage({
    selectedKey: selectedSaved,
    selectedLabel: selectedSearchLabel(selectedDef),
    setCatalog: catalogApi.setCatalog,
    setSelectedSaved,
    renameSavedSearch,
    deleteSavedSearch,
  });

  /** Save-as-saved-search dialog state machine (#8112). */
  const save = useSaveSearchAsDialog({
    lastRun,
    createSavedSearch,
    onCatalogReload: catalogApi.reloadCatalog,
  });

  /** Saved-search criteria edit state machine (#8171). */
  const edit = useSavedSearchEditCriteria({
    selectedKey: selectedSaved,
    selectedLabel: selectedSearchLabel(selectedDef),
    draft,
    advanced,
    setDraft,
    setAdvanced,
    getSearchDetail,
    updateSavedSearch,
    onCatalogReload: catalogApi.reloadCatalog,
  });

  /** Free-text + saved-search execution transport (#8145). */
  const execution = useSearchExecution({
    search,
    executeSavedSearch,
    initialCriteria,
    pageSize,
    sortColumn,
    sortOrder,
    advanced,
    setLastRun,
    setStatus,
    lastResultsRef,
    focusResultsPendingRef,
    resetSaveForExecute: () => save.resetForExecute(),
  });
  useInitialQuerySearch(initialQuery, setDraft, execution.runSearch);

  /** Retry + pager re-issue of the last run. */
  const rerun = useSearchRerun({
    lastRun,
    status,
    pageSize,
    runSearch: execution.runSearch,
    runSavedSearch: execution.runSavedSearch,
  });

  /**
   * Apply a sort / page-size change (#9713): store the new criteria and,
   * when a run is already on screen, re-issue it from page 1 preserving
   * the executed query / saved search and its filter drafts.
   */
  function applyResultControls(
    nextSortColumn: string,
    nextSortOrder: ResultSortDirection,
    nextPageSize: number,
  ): void {
    const column = normalizeResultSortColumn(nextSortColumn);
    const order = normalizeResultSortDirection(nextSortOrder);
    const size = normalizeResultPageSize(
      nextPageSize,
      SEARCH_PAGE_SIZE_DEFAULT,
    );
    setSortColumn(column);
    setSortOrder(order);
    setPageSize(size);
    if (lastRun == null || status.kind === "loading") {
      return;
    }
    const overrides = { sortColumn: column, sortOrder: order, pageSize: size };
    if (lastRun.mode === "saved") {
      void execution.runSavedSearch(
        lastRun.idOrName,
        lastRun.label,
        1,
        overrides,
      );
      return;
    }
    void execution.runSearch(lastRun.query, 1, lastRun.advanced, overrides);
  }

  function handleSortChange(next: ResultSortState): void {
    applyResultControls(next.sortColumn, next.sortOrder, pageSize);
  }

  function handlePageSizeChange(nextPageSize: number): void {
    applyResultControls(sortColumn, sortOrder, nextPageSize);
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>): void {
    e.preventDefault();
    save.clearSaveNotice();
    edit.clearEditNotice();
    void execution.runSearch(draft);
  }

  /**
   * Submit parity for Enter inside the filter fieldset (the fieldset sits
   * outside the submit form): the same guards as the disabled Submit
   * button — no duplicate in-flight POST, no blank-query idle wipe.
   */
  function handleFiltersSubmit(): void {
    if (isSearchSubmitDisabled(status.kind, draft)) {
      return;
    }
    save.clearSaveNotice();
    edit.clearEditNotice();
    void execution.runSearch(draft);
  }

  /**
   * Escape-to-clear on the query input (#6420): clears the draft, stays on
   * the panel, and issues no POST. The cleared draft ("") is NUL-free by
   * construction and leaves Submit disabled, so an empty query never
   * executes. Focus stays in the input — no focus loss to body.
   */
  function handleQueryKeyDown(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.key !== "Escape") {
      return;
    }
    e.preventDefault();
    setDraft("");
  }

  function handleRunSaved(): void {
    if (!selectedDef) return;
    if (isCustomViewSavedSearch(selectedDef)) {
      // Custom URL views execute on the Views panel (#9668): route there
      // when the host wired it; hosts without Views keep the explanation.
      if (onOpenInViews) {
        onOpenInViews(savedSearchToViewDef(selectedDef));
        return;
      }
      setStatus({
        kind: "error",
        query: searchLabel(selectedDef),
        message: message(EXPLORER_MSG.SEARCH_SAVED_CUSTOM_UNSUPPORTED),
      });
      return;
    }
    void execution.runSavedSearch(searchKey(selectedDef), searchLabel(selectedDef));
  }

  /** Open-in-Views action for the selected custom URL view (#9668). */
  function handleOpenInViews(): void {
    if (!selectedDef || !onOpenInViews) return;
    if (!isCustomViewSavedSearch(selectedDef)) return;
    onOpenInViews(savedSearchToViewDef(selectedDef));
  }

  return (
    <section
      role="search"
      aria-label={searchPanelAriaLabel(ariaLabel)}
      className={className}
      data-testid="search-panel"
      style={{ border: "1px solid #ccc", padding: 12, background: "#fff" }}
    >
      <form onSubmit={handleSubmit} style={{ display: "flex", gap: 8 }}>
        <label htmlFor="search-panel-input" style={{ display: "none" }}>
          {message(EXPLORER_MSG.SEARCH_TITLE)}
        </label>
        <input
          id="search-panel-input"
          type="search"
          data-testid="search-panel-input"
          placeholder={message(EXPLORER_MSG.SEARCH_PLACEHOLDER)}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleQueryKeyDown}
          aria-keyshortcuts={
            searchShortcutHint ? "Escape Control+F Meta+F" : "Escape"
          }
          title={searchShortcutHint}
          style={{ flex: 1, padding: "4px 8px" }}
        />
        <button
          type="submit"
          data-testid="search-panel-submit"
          disabled={isSearchSubmitDisabled(status.kind, draft)}
        >
          {message(EXPLORER_MSG.SEARCH_SUBMIT)}
        </button>
      </form>

      <SearchFilters
        advanced={advanced}
        onChange={setAdvanced}
        onClear={() => setAdvanced({ ...EMPTY_ADVANCED_CRITERIA })}
        loadContentTypeOptions={loadContentTypeOptions}
        loadWorkflowStateOptions={loadWorkflowStateOptions}
        folderPlaceholder={searchFolderPlaceholder(initialCriteria.folderPath)}
        onSubmitDraft={handleFiltersSubmit}
      />

      <SearchSaveAsSection
        statusKind={status.kind}
        lastRun={lastRun}
        save={save}
      />

      <SavedSearchCatalogSection
        catalog={catalogApi.catalog}
        sortedItems={sortedCatalog}
        selectedKey={selectedSaved}
        selectedDef={selectedDef}
        statusKind={status.kind}
        manage={manage}
        edit={edit}
        onSelectKey={setSelectedSaved}
        onRun={handleRunSaved}
        onOpenInViews={onOpenInViews ? handleOpenInViews : undefined}
        onRetryCatalog={catalogApi.reloadCatalog}
      />

      <ResultSortControls
        testIdPrefix="search-panel"
        sortColumn={sortColumn}
        sortOrder={sortOrder}
        pageSize={pageSize}
        disabled={status.kind === "loading"}
        onSortColumnChange={(nextColumn) =>
          handleSortChange({ sortColumn: nextColumn, sortOrder })
        }
        onSortOrderChange={(nextOrder) =>
          handleSortChange({ sortColumn, sortOrder: nextOrder })
        }
        onPageSizeChange={handlePageSizeChange}
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 12,
          marginTop: 8,
        }}
      />

      <SearchStatusView
        status={status}
        resultsRef={resultsRef}
        onOpen={onOpen}
        onReveal={onReveal}
        selectedItemId={selectedItemId}
        selectedItemIds={selectedItemIds}
        onSelectItem={onSelectItem}
        onToggleSelectItem={onToggleSelectItem}
        onItemContextMenu={onItemContextMenu}
        onRetry={rerun.handleRetry}
        pageSize={pageSize}
        pagingDisabled={status.kind === "loading"}
        onNextPage={rerun.handleNextPage}
        onPreviousPage={rerun.handlePreviousPage}
      />
    </section>
  );
}

/**
 * Structured criteria controls (#8112, parent #4530). Drafts stay local
 * until Submit; a typed folder scope overrides the host folder, a blank
 * scope falls back to it, and blank text rows are omitted from the POST.
 */
/** Load filter suggestions without rejecting — failures fall back to free text. */
async function loadFilterOptionsSafely(
  load: () => Promise<string[]>,
): Promise<string[]> {
  try {
    const options = await load();
    return Array.isArray(options)
      ? options.filter(
          (value) => typeof value === "string" && value.trim().length > 0,
        )
      : [];
  } catch {
    return [];
  }
}

/** Native date-range filter group (From/To `input type=date`, #9917). */
function DateRangeFilter(props: {
  legend: string;
  testIdPrefix: string;
  from: string;
  to: string;
  onFrom: (value: string) => void;
  onTo: (value: string) => void;
}): React.JSX.Element {
  const { legend, testIdPrefix, from, to, onFrom, onTo } = props;
  const inputStyle = { padding: "4px 8px" };
  const labelStyle = {
    display: "flex",
    flexDirection: "column" as const,
    gap: 2,
    fontSize: 12,
    color: "#333",
  };
  return (
    <fieldset
      data-testid={`search-panel-filter-${testIdPrefix}-range`}
      style={{
        border: "1px solid #ccc",
        borderRadius: 4,
        padding: "4px 8px",
        margin: 0,
        display: "flex",
        gap: 8,
        alignItems: "flex-end",
      }}
    >
      <legend style={{ fontSize: 13, color: "#333" }}>{legend}</legend>
      <label style={labelStyle}>
        {message(EXPLORER_MSG.SEARCH_FILTER_FROM)}
        <input
          type="date"
          data-testid={`search-panel-filter-${testIdPrefix}-from`}
          value={from}
          onChange={(e) => onFrom(e.target.value)}
          style={inputStyle}
        />
      </label>
      <label style={labelStyle}>
        {message(EXPLORER_MSG.SEARCH_FILTER_TO)}
        <input
          type="date"
          data-testid={`search-panel-filter-${testIdPrefix}-to`}
          value={to}
          onChange={(e) => onTo(e.target.value)}
          style={inputStyle}
        />
      </label>
    </fieldset>
  );
}

/**
 * Structured criteria controls (#8112, selectors/date ranges/Clear filters
 * #9917). Drafts stay local until Submit; content type and workflow state
 * are catalog-suggested inputs that still accept free text; created and
 * modified dates use native `type=date` ranges; Clear filters resets every
 * draft without submitting.
 */
function SearchFilters(props: {
  advanced: SearchAdvancedCriteria;
  onChange: (next: SearchAdvancedCriteria) => void;
  onClear: () => void;
  loadContentTypeOptions: () => Promise<string[]>;
  loadWorkflowStateOptions: () => Promise<string[]>;
  folderPlaceholder: string;
  /** Submit the current drafts (the fieldset sits outside the submit form). */
  onSubmitDraft: () => void;
}): React.JSX.Element {
  const {
    advanced,
    onChange,
    onClear,
    loadContentTypeOptions,
    loadWorkflowStateOptions,
    folderPlaceholder,
    onSubmitDraft,
  } = props;
  const [contentTypeOptions, setContentTypeOptions] = useState<string[]>([]);
  const [workflowStateOptions, setWorkflowStateOptions] = useState<string[]>(
    [],
  );

  useEffect(() => {
    let active = true;
    void loadFilterOptionsSafely(loadContentTypeOptions).then((options) => {
      if (active && options.length > 0) {
        setContentTypeOptions(options);
      }
    });
    void loadFilterOptionsSafely(loadWorkflowStateOptions).then((options) => {
      if (active && options.length > 0) {
        setWorkflowStateOptions(options);
      }
    });
    return () => {
      active = false;
    };
  }, [loadContentTypeOptions, loadWorkflowStateOptions]);

  function set(key: keyof SearchAdvancedCriteria): (value: string) => void {
    return (value: string) => onChange({ ...advanced, [key]: value });
  }
  const field = (label: string, input: React.ReactNode): React.JSX.Element => (
    <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 13, color: "#333", flex: "1 1 140px", minWidth: 130 }}>
      {label}
      {input}
    </label>
  );
  const inputStyle = { padding: "4px 8px" };
  return (
    <fieldset
      data-testid="search-panel-filters"
      style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8, alignItems: "flex-end" }}
      onKeyDown={(e) => {
        // Filter inputs sit outside the submit form; Enter runs the search
        // with the current drafts instead of doing nothing. Buttons keep
        // their native Enter activation (Clear filters must not submit).
        if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) {
          e.preventDefault();
          onSubmitDraft();
        }
      }}
    >
      <legend style={{ fontSize: 13, color: "#333" }}>
        {message(EXPLORER_MSG.SEARCH_FILTERS_TITLE)}
      </legend>
      {field(
        message(EXPLORER_MSG.SEARCH_FILTER_FOLDER),
        <input
          type="text"
          data-testid="search-panel-filter-folder"
          placeholder={folderPlaceholder}
          value={advanced.folderScope}
          onChange={(e) => set("folderScope")(e.target.value)}
          style={inputStyle}
        />,
      )}
      {field(
        message(EXPLORER_MSG.SEARCH_FILTER_CONTENT_TYPE),
        <input
          type="text"
          list="search-panel-content-type-options"
          data-testid="search-panel-filter-content-type"
          value={advanced.contentType}
          onChange={(e) => set("contentType")(e.target.value)}
          style={inputStyle}
        />,
      )}
      {field(
        message(EXPLORER_MSG.SEARCH_FILTER_WORKFLOW_STATE),
        <input
          type="text"
          list="search-panel-workflow-state-options"
          data-testid="search-panel-filter-workflow-state"
          value={advanced.workflowState}
          onChange={(e) => set("workflowState")(e.target.value)}
          style={inputStyle}
        />,
      )}
      {field(
        message(EXPLORER_MSG.SEARCH_FILTER_AUTHOR),
        <input
          type="text"
          data-testid="search-panel-filter-author"
          value={advanced.author}
          onChange={(e) => set("author")(e.target.value)}
          style={inputStyle}
        />,
      )}
      <DateRangeFilter
        legend={message(EXPLORER_MSG.SEARCH_FILTER_CREATED_DATE)}
        testIdPrefix="created"
        from={advanced.createdFrom}
        to={advanced.createdTo}
        onFrom={set("createdFrom")}
        onTo={set("createdTo")}
      />
      <DateRangeFilter
        legend={message(EXPLORER_MSG.SEARCH_FILTER_MODIFIED_DATE)}
        testIdPrefix="modified"
        from={advanced.modifiedFrom}
        to={advanced.modifiedTo}
        onFrom={set("modifiedFrom")}
        onTo={set("modifiedTo")}
      />
      <button
        type="button"
        data-testid="search-panel-filter-clear"
        disabled={!hasAdvancedFilterDrafts(advanced)}
        onClick={onClear}
        style={{ alignSelf: "flex-end", padding: "4px 10px" }}
      >
        {message(EXPLORER_MSG.SEARCH_FILTER_CLEAR)}
      </button>
      <datalist id="search-panel-content-type-options">
        {contentTypeOptions.map((option) => (
          <option key={option} value={option} />
        ))}
      </datalist>
      <datalist id="search-panel-workflow-state-options">
        {workflowStateOptions.map((option) => (
          <option key={option} value={option} />
        ))}
      </datalist>
    </fieldset>
  );
}

function SavedSearchPicker(props: {
  catalog: CatalogStatus;
  sortedItems: SearchDef[];
  selectedKey: string;
  onSelectKey: (key: string) => void;
  onRun: () => void;
  /** Open-in-Views routing for a selected custom URL view (#9668); absent in hosts without Views. */
  onOpenInViews?: () => void;
  openInViewsDisabled: boolean;
  onRetryCatalog: () => void;
  runDisabled: boolean;
  selectedIsCustom: boolean;
  /** Picker selection locks while an edit load/save is in flight (#8264). */
  selectDisabled: boolean;
  /** Rename/delete stay disabled without a runnable selection (#6075). */
  manageDisabled: boolean;
  onRename: () => void;
  onDelete: () => void;
  /** Edit-criteria / save-criteria stay disabled without a runnable selection (#8171). */
  editDisabled: boolean;
  /**
   * Save-criteria additionally requires this selection's criteria to have
   * been loaded via Edit-criteria (#8264): saving without a prior load
   * would wipe the target search's stored unmodeled rows.
   */
  editSaveDisabled: boolean;
  /**
   * Save-criteria is disabled solely because this editable selection's
   * criteria have not been loaded yet (#8280): the tooltip says to load
   * first instead of advertising save.
   */
  editSaveNeedsLoad: boolean;
  onEdit: () => void;
  onEditSave: () => void;
}): React.JSX.Element {
  const {
    catalog,
    sortedItems,
    selectedKey,
    onSelectKey,
    onRun,
    onOpenInViews,
    openInViewsDisabled,
    onRetryCatalog,
    runDisabled,
    selectedIsCustom,
    selectDisabled,
    manageDisabled,
    onRename,
    onDelete,
    editDisabled,
    editSaveDisabled,
    editSaveNeedsLoad,
    onEdit,
    onEditSave,
  } = props;

  if (catalog.kind === "loading") {
    return (
      <p
        role="status"
        aria-live="polite"
        data-testid="search-panel-saved-loading"
        style={{ marginTop: 10, color: "#666" }}
      >
        {message(EXPLORER_MSG.SEARCH_SAVED_LOADING)}
      </p>
    );
  }

  if (catalog.kind === "error") {
    return (
      <div role="alert" style={{ marginTop: 10, color: "#a00" }}>
        <p data-testid="search-panel-saved-error" style={{ margin: "0 0 6px 0" }}>
          {message(EXPLORER_MSG.SEARCH_SAVED_ERROR)}: {catalog.message}
        </p>
        <button
          type="button"
          data-testid="search-panel-saved-retry"
          onClick={onRetryCatalog}
        >
          {message(EXPLORER_MSG.SEARCH_SAVED_RETRY)}
        </button>
      </div>
    );
  }

  if (catalog.kind === "empty") {
    return (
      <p
        role="status"
        data-testid="search-panel-saved-empty"
        style={{ marginTop: 10, color: "#595959" }}
      >
        {message(EXPLORER_MSG.SEARCH_SAVED_EMPTY)}
      </p>
    );
  }

  return (
    <div
      data-testid="search-panel-saved-picker"
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: 8,
        alignItems: "center",
        marginTop: 10,
      }}
    >
      <label
        htmlFor="search-panel-saved-select"
        style={{ fontSize: 13, color: "#333" }}
      >
        {message(EXPLORER_MSG.SEARCH_SAVED_LABEL)}
      </label>
      <select
        id="search-panel-saved-select"
        data-testid="search-panel-saved-select"
        value={selectedKey}
        disabled={selectDisabled}
        onChange={(e) => onSelectKey(e.target.value)}
        style={{ flex: "1 1 160px", minWidth: 140, padding: "4px 6px" }}
        aria-label={message(EXPLORER_MSG.SEARCH_SAVED_LABEL)}
      >
        <option value="">{message(EXPLORER_MSG.SEARCH_SAVED_PLACEHOLDER)}</option>
        {sortedItems.map((def, idx) => {
          const key = searchKey(def);
          if (!key) return null;
          return (
            <option key={`${key}-${idx}`} value={key}>
              {searchLabel(def)}
              {isCustomViewSavedSearch(def)
                ? " (view URL)"
                : def.customSearch
                  ? " (URL)"
                  : ""}
            </option>
          );
        })}
      </select>
      <button
        type="button"
        data-testid="search-panel-saved-run"
        disabled={runDisabled}
        onClick={onRun}
        title={
          selectedIsCustom
            ? message(EXPLORER_MSG.SEARCH_SAVED_CUSTOM_UNSUPPORTED)
            : undefined
        }
      >
        {message(EXPLORER_MSG.SEARCH_SAVED_RUN)}
      </button>
      {selectedIsCustom && onOpenInViews ? (
        <button
          type="button"
          data-testid="search-panel-saved-open-in-views"
          disabled={openInViewsDisabled}
          onClick={onOpenInViews}
        >
          {message(EXPLORER_MSG.SEARCH_SAVED_OPEN_IN_VIEWS)}
        </button>
      ) : null}
      <button
        type="button"
        data-testid="search-panel-saved-rename"
        disabled={manageDisabled}
        onClick={(e) => {
          captureDialogOpener(e.currentTarget);
          onRename();
        }}
        title={
          selectedIsCustom
            ? message(EXPLORER_MSG.SEARCH_SAVED_CUSTOM_MANAGE_TITLE)
            : undefined
        }
      >
        {message(EXPLORER_MSG.SEARCH_SAVED_RENAME)}
      </button>
      <button
        type="button"
        data-testid="search-panel-saved-delete"
        disabled={manageDisabled}
        onClick={(e) => {
          captureDialogOpener(e.currentTarget);
          onDelete();
        }}
        title={
          selectedIsCustom
            ? message(EXPLORER_MSG.SEARCH_SAVED_CUSTOM_MANAGE_TITLE)
            : undefined
        }
      >
        {message(EXPLORER_MSG.SEARCH_SAVED_DELETE)}
      </button>
      <button
        type="button"
        data-testid="search-panel-saved-edit"
        disabled={editDisabled}
        onClick={onEdit}
        title={
          selectedIsCustom
            ? message(EXPLORER_MSG.SEARCH_SAVED_CUSTOM_MANAGE_TITLE)
            : message(EXPLORER_MSG.SEARCH_SAVED_EDIT_TITLE)
        }
      >
        {message(EXPLORER_MSG.SEARCH_SAVED_EDIT)}
      </button>
      <button
        type="button"
        data-testid="search-panel-saved-edit-save"
        disabled={editSaveDisabled}
        onClick={onEditSave}
        title={
          selectedIsCustom
            ? message(EXPLORER_MSG.SEARCH_SAVED_CUSTOM_MANAGE_TITLE)
            : editSaveNeedsLoad
              ? message(EXPLORER_MSG.SEARCH_SAVED_EDIT_LOAD_FIRST)
              : message(EXPLORER_MSG.SEARCH_SAVED_EDIT_SAVE_TITLE)
        }
      >
        {message(EXPLORER_MSG.SEARCH_SAVED_EDIT_SAVE)}
      </button>
    </div>
  );
}

/**
 * Rename / delete dialog for the selected saved search (#6075).
 * Rename edits the display label (PUT); delete confirms before DELETE.
 * Cancel closes without transport. Errors stay on the dialog; rows are kept.
 *
 * <p>#6398 a11y: Escape dismisses (unless a save/delete is in flight),
 * Tab/Shift+Tab stay inside the dialog, and focus returns to the
 * Rename/Delete opener on close — peer of ContentTypePickerDialog.</p>
 */
function ManageSavedSearchDialog(props: {
  mode: ManageMode | null;
  busy: boolean;
  error: string | null;
  currentLabel: string;
  renameDraft: string;
  onRenameDraft: (value: string) => void;
  onSaveRename: () => void;
  onConfirmDelete: () => void;
  onClose: () => void;
}): React.JSX.Element {
  const {
    mode,
    busy,
    error,
    currentLabel,
    renameDraft,
    onRenameDraft,
    onSaveRename,
    onConfirmDelete,
    onClose,
  } = props;
  const open = mode != null;
  const rootRef = useRef<HTMLDivElement>(null);
  // Escape dismisses (busy-guarded) + focus returns to the opener (#6398).
  useDialogEscape(open, busy, onClose);
  // Tab cycles inside; first control takes focus on open (#6398).
  useDialogFocusTrap(open, rootRef);
  if (mode == null) {
    return <></>;
  }
  const renameSaveDisabled = busy || renameDraft.trim().length === 0;
  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={
        mode === "rename"
          ? message(EXPLORER_MSG.SEARCH_SAVED_RENAME_TITLE)
          : message(EXPLORER_MSG.SEARCH_SAVED_DELETE_TITLE)
      }
      data-testid="search-panel-saved-manage-dialog"
      style={{
        border: "1px solid #999",
        borderRadius: 4,
        padding: 12,
        marginTop: 10,
        background: "#fafafa",
      }}
    >
      {mode === "rename" ? (
        <>
          <p data-testid="search-panel-saved-manage-title" style={{ margin: "0 0 8px 0" }}>
            {message(EXPLORER_MSG.SEARCH_SAVED_RENAME_TITLE)}: {currentLabel}
          </p>
          <label
            htmlFor="search-panel-saved-rename-input"
            style={{ display: "block", fontSize: 13, color: "#333", marginBottom: 4 }}
          >
            {message(EXPLORER_MSG.SEARCH_SAVED_RENAME_NEW_LABEL)}
          </label>
          <input
            id="search-panel-saved-rename-input"
            type="text"
            data-testid="search-panel-saved-rename-input"
            value={renameDraft}
            onChange={(e) => onRenameDraft(e.target.value)}
            style={{ width: "100%", padding: "4px 8px", boxSizing: "border-box" }}
          />
        </>
      ) : (
        <p data-testid="search-panel-saved-manage-title" style={{ margin: "0 0 8px 0" }}>
          {message(EXPLORER_MSG.SEARCH_SAVED_DELETE_CONFIRM)} {currentLabel}
        </p>
      )}
      {error ? (
        <p
          role="alert"
          data-testid="search-panel-saved-manage-error"
          style={{ color: "#a00", margin: "8px 0 0 0" }}
        >
          {error}
        </p>
      ) : null}
      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
        {mode === "rename" ? (
          <button
            type="button"
            data-testid="search-panel-saved-rename-save"
            disabled={renameSaveDisabled}
            onClick={onSaveRename}
          >
            {message(EXPLORER_MSG.SEARCH_SAVED_RENAME_SAVE)}
          </button>
        ) : (
          <button
            type="button"
            data-testid="search-panel-saved-delete-confirm"
            disabled={busy}
            onClick={onConfirmDelete}
          >
            {message(EXPLORER_MSG.SEARCH_SAVED_DELETE_DELETE)}
          </button>
        )}
        <button
          type="button"
          data-testid="search-panel-saved-manage-cancel"
          disabled={busy}
          onClick={onClose}
        >
          {mode === "rename"
            ? message(EXPLORER_MSG.SEARCH_SAVED_RENAME_CANCEL)
            : message(EXPLORER_MSG.SEARCH_SAVED_DELETE_CANCEL)}
        </button>
      </div>
    </div>
  );
}

/**
 * Save-as-saved-search dialog (#8112). Stores the current ad-hoc criteria
 * as a StandardSearch via {@code POST /services/searches} (name key,
 * display label, field rows from {@link buildSavedSearchFields}). Cancel
 * closes without transport; errors stay on the dialog; success reloads the
 * picker catalog so the new row is runnable from the list.
 *
 * <p>A11y peer of {@code ManageSavedSearchDialog}: Escape dismisses
 * (busy-guarded), Tab cycles inside, focus returns to the Save opener.</p>
 */
function SaveSearchDialog(props: {
  open: boolean;
  busy: boolean;
  error: string | null;
  name: string;
  label: string;
  onName: (value: string) => void;
  onLabel: (value: string) => void;
  onSave: () => void;
  onClose: () => void;
}): React.JSX.Element {
  const { open, busy, error, name, label, onName, onLabel, onSave, onClose } =
    props;
  const rootRef = useRef<HTMLDivElement>(null);
  useDialogEscape(open, busy, onClose);
  useDialogFocusTrap(open, rootRef);
  if (!open) {
    return <></>;
  }
  const saveDisabled = busy || name.trim().length === 0;
  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={message(EXPLORER_MSG.SEARCH_SAVE_TITLE)}
      data-testid="search-panel-save-dialog"
      style={{
        border: "1px solid #999",
        borderRadius: 4,
        padding: 12,
        marginTop: 10,
        background: "#fafafa",
      }}
    >
      <p data-testid="search-panel-save-title" style={{ margin: "0 0 8px 0" }}>
        {message(EXPLORER_MSG.SEARCH_SAVE_TITLE)}
      </p>
      <p style={{ margin: "0 0 8px 0", fontSize: 13, color: "#595959" }}>
        {message(EXPLORER_MSG.SEARCH_SAVE_QUERY_NOTE)}
      </p>
      <label
        htmlFor="search-panel-save-name"
        style={{ display: "block", fontSize: 13, color: "#333", marginBottom: 4 }}
      >
        {message(EXPLORER_MSG.SEARCH_SAVE_NAME_LABEL)}
      </label>
      <input
        id="search-panel-save-name"
        type="text"
        data-testid="search-panel-save-name"
        value={name}
        onChange={(e) => onName(e.target.value)}
        style={{ width: "100%", padding: "4px 8px", boxSizing: "border-box" }}
      />
      <label
        htmlFor="search-panel-save-label"
        style={{
          display: "block",
          fontSize: 13,
          color: "#333",
          marginBottom: 4,
          marginTop: 8,
        }}
      >
        {message(EXPLORER_MSG.SEARCH_SAVE_LABEL_LABEL)}
      </label>
      <input
        id="search-panel-save-label"
        type="text"
        data-testid="search-panel-save-label"
        value={label}
        onChange={(e) => onLabel(e.target.value)}
        style={{ width: "100%", padding: "4px 8px", boxSizing: "border-box" }}
      />
      {error ? (
        <p
          role="alert"
          data-testid="search-panel-save-error"
          style={{ color: "#a00", margin: "8px 0 0 0" }}
        >
          {error}
        </p>
      ) : null}
      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
        <button
          type="button"
          data-testid="search-panel-save-confirm"
          disabled={saveDisabled}
          onClick={onSave}
        >
          {message(EXPLORER_MSG.SEARCH_SAVE_CONFIRM)}
        </button>
        <button
          type="button"
          data-testid="search-panel-save-cancel"
          disabled={busy}
          onClick={onClose}
        >
          {message(EXPLORER_MSG.SEARCH_SAVE_CANCEL)}
        </button>
      </div>
    </div>
  );
}

/** Rows currently on screen for the search CSV export (#9667). */
function searchStatusExportRows(status: Status): PSItemProperties[] {
  if (status.kind === "ready") {
    return status.results.children;
  }
  if (status.kind === "error" && status.retained) {
    return status.retained.children;
  }
  return [];
}

function SearchStatusView(props: {
  status: Status;
  /**
   * Focus target for the results region after a saved-search execute
   * (#6420). The parent moves focus here on success so keyboard and
   * screen-reader users land on the rows; the query input stays mounted
   * above with its default visible focus ring as the return path.
   */
  resultsRef?: React.RefObject<HTMLUListElement | null>;
  onOpen?: (r: PSItemProperties) => void;
  onReveal?: (r: PSItemProperties) => void;
  /**
   * Selection sync with shell selection state (#8169, parent #4530).
   * Same contract as {@code SearchPanelProps}: active id, checked keys,
   * and the standard detail-list callbacks.
   */
  selectedItemId?: string | null;
  selectedItemIds?: ReadonlySet<string>;
  onSelectItem?: (item: PSPathItem) => void;
  onToggleSelectItem?: (item: PSPathItem, next: boolean) => void;
  onItemContextMenu?: (
    item: PSPathItem,
    clientX: number,
    clientY: number,
  ) => void;
  /** Re-issues the failed search. Optional to keep the helper pure; the
   * parent {@link SearchPanel} wires its own retry closure
   * here so the parent stays the single owner of the transport.
   *
   * <p>(Plain-text reference; {@code SearchStatusView.onRetry} is a
   * destructured prop parameter rather than a property of the function,
   * so it cannot be the target of a {@code {@link ...}} tag.)</p>
   */
  onRetry?: () => void;
  /** Page size the current request was issued with (#8112). */
  pageSize?: number;
  /** True while a page turn is in flight; pager buttons stay disabled. */
  pagingDisabled?: boolean;
  onNextPage?: () => void;
  onPreviousPage?: () => void;
}): React.JSX.Element {
  const {
    status,
    resultsRef,
    onOpen,
    onReveal,
    selectedItemId,
    selectedItemIds,
    onSelectItem,
    onToggleSelectItem,
    onItemContextMenu,
    onRetry,
    pageSize = SEARCH_PAGE_SIZE_DEFAULT,
    pagingDisabled = false,
    onNextPage,
    onPreviousPage,
  } = props;
  const exportRows = searchStatusExportRows(status);
  const exportDisabled = status.kind === "loading" || exportRows.length === 0;
  const exportToolbar = (
    <ResultCsvExportButton
      rows={exportRows}
      disabled={exportDisabled}
      testId="search-panel-export-csv"
      fileStem="search-results"
    />
  );
  if (status.kind === "loading") {
    return (
      <>
        {exportToolbar}
        <p
          role="status"
          aria-live="polite"
          data-testid="search-panel-loading"
          style={{ marginTop: 8 }}
        >
          {message(EXPLORER_MSG.SEARCH_LOADING)}
        </p>
      </>
    );
  }
  if (status.kind === "invalid") {
    return (
      <>
        {exportToolbar}
        <div role="alert" style={{ color: "#a00", marginTop: 8 }}>
          <p data-testid="search-panel-query-error">{status.message}</p>
        </div>
      </>
    );
  }
  if (status.kind === "error") {
    const retained = status.retained;
    const hasRetained =
      retained != null && retained.children.length > 0;
    return (
      <>
        {exportToolbar}
        <div role="alert" style={{ color: "#a00", marginTop: 8 }}>
          <p data-testid="search-panel-error">
            {message(EXPLORER_MSG.SEARCH_ERROR)}: {status.message}
          </p>
          <button
            type="button"
            data-testid="search-panel-retry"
            disabled={!onRetry}
            onClick={() => onRetry?.()}
          >
            {message(EXPLORER_MSG.RETRY)}
          </button>
        </div>
        {hasRetained ? (
          <SearchResultRows
            query={status.query}
            results={retained}
            onOpen={onOpen}
            onReveal={onReveal}
            selectedItemId={selectedItemId}
            selectedItemIds={selectedItemIds}
            onSelectItem={onSelectItem}
            onToggleSelectItem={onToggleSelectItem}
            onItemContextMenu={onItemContextMenu}
          />
        ) : null}
      </>
    );
  }
  if (status.kind === "ready") {
    if (status.results.children.length === 0) {
      // An empty page past page 1 still offers the pager so the user can
      // step back (items may vanish between page turns); the pager hides
      // itself when neither direction applies.
      return (
        <>
          {exportToolbar}
          <p
            role="status"
            aria-live="polite"
            data-testid="search-panel-empty"
            style={{ marginTop: 8, color: "#595959" }}
          >
            {message(EXPLORER_MSG.SEARCH_EMPTY)}
          </p>
          <SearchResultsPager
            results={status.results}
            pageSize={pageSize}
            pagingDisabled={pagingDisabled}
            onNextPage={onNextPage}
            onPreviousPage={onPreviousPage}
          />
        </>
      );
    }
    return (
      <>
        {exportToolbar}
        <SearchResultRows
          query={status.query}
          results={status.results}
          listRef={resultsRef}
          onOpen={onOpen}
          onReveal={onReveal}
          selectedItemId={selectedItemId}
          selectedItemIds={selectedItemIds}
          onSelectItem={onSelectItem}
          onToggleSelectItem={onToggleSelectItem}
          onItemContextMenu={onItemContextMenu}
        />
        <SearchResultsPager
          results={status.results}
          pageSize={pageSize}
          pagingDisabled={pagingDisabled}
          onNextPage={onNextPage}
          onPreviousPage={onPreviousPage}
        />
      </>
    );
  }
  return <></>;
}

/**
 * Previous/Next pager for free-text and saved-search result sets (#8112,
 * parent #4530). Peer of the view-execute pager: Previous is offered past
 * the first page, Next while {@code totalCount} says more rows remain (or
 * the page arrived full when the server sent no total).
 */
function SearchResultsPager(props: {
  results: PSSearchResults;
  pageSize: number;
  pagingDisabled: boolean;
  onNextPage?: () => void;
  onPreviousPage?: () => void;
}): React.JSX.Element | null {
  const { results, pageSize, pagingDisabled, onNextPage, onPreviousPage } = props;
  const start = searchResultsStartIndex(results);
  const showPrev =
    onPreviousPage != null && searchResultsHasPreviousPage(start);
  const showNext =
    onNextPage != null && searchResultsHasNextPage(results, pageSize);
  if (!showPrev && !showNext) {
    return null;
  }
  const page = searchResultsPageNumber(start, pageSize);
  const totalPages = searchResultsTotalPages(results.totalCount, pageSize);
  const indicator =
    totalPages != null
      ? message(EXPLORER_MSG.SEARCH_PAGE_OF_TOTAL)
          .replace("{page}", String(page))
          .replace("{total}", String(totalPages))
      : message(EXPLORER_MSG.SEARCH_PAGE).replace("{page}", String(page));
  return (
    <nav
      data-testid="search-panel-pager"
      aria-label={message(EXPLORER_MSG.SEARCH_PAGE_REGION)}
      style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}
    >
      {showPrev ? (
        <button
          type="button"
          data-testid="search-panel-previous"
          disabled={pagingDisabled}
          onClick={() => onPreviousPage?.()}
        >
          {message(EXPLORER_MSG.SEARCH_PAGE_PREVIOUS)}
        </button>
      ) : null}
      <span data-testid="search-panel-page-indicator">{indicator}</span>
      {typeof results.totalCount === "number" ? (
        <span
          data-testid="search-panel-total-count"
          style={{ color: "#595959", fontSize: 13 }}
        >
          {message(EXPLORER_MSG.SEARCH_PAGE_TOTAL).replace(
            "{count}",
            String(results.totalCount),
          )}
        </span>
      ) : null}
      {showNext ? (
        <button
          type="button"
          data-testid="search-panel-next"
          disabled={pagingDisabled}
          onClick={() => onNextPage?.()}
        >
          {message(EXPLORER_MSG.SEARCH_PAGE_NEXT)}
        </button>
      ) : null}
    </nav>
  );
}

/**
 * Shared results list for the ready state and for rows retained under a
 * later execute failure (#6420). The list is programmatically focusable
 * (`tabIndex={-1}`) so the parent can move focus here after a saved-search
 * execute without inserting it into the Tab order twice.
 */
function SearchResultRows(props: {
  query: string;
  results: PSSearchResults;
  listRef?: React.RefObject<HTMLUListElement | null>;
  onOpen?: (r: PSItemProperties) => void;
  onReveal?: (r: PSItemProperties) => void;
  selectedItemId?: string | null;
  selectedItemIds?: ReadonlySet<string>;
  onSelectItem?: (item: PSPathItem) => void;
  onToggleSelectItem?: (item: PSPathItem, next: boolean) => void;
  onItemContextMenu?: (
    item: PSPathItem,
    clientX: number,
    clientY: number,
  ) => void;
}): React.JSX.Element {
  const {
    query,
    results,
    onOpen,
    onReveal,
    selectedItemId,
    selectedItemIds,
    onSelectItem,
    onToggleSelectItem,
    onItemContextMenu,
  } = props;
  return (
    <SelectableResultRows
      rows={results.children}
      label={`Search results for "${query}"`}
      listTestId="search-panel-results"
      listRef={props.listRef}
      listStyle={{ listStyle: "none", padding: 0, margin: "8px 0 0 0" }}
      rowTestId="search-panel-result-row"
      selectTestIdPrefix="search-panel-select-"
      openTestIdPrefix="search-panel-open-"
      revealTestIdPrefix="search-panel-reveal-"
      statusTestId="search-panel-selection-status"
      metaColor="#595959"
      selectedItemId={selectedItemId}
      selectedItemIds={selectedItemIds}
      onSelectItem={onSelectItem}
      onToggleSelectItem={onToggleSelectItem}
      onItemContextMenu={onItemContextMenu}
      onOpen={onOpen}
      onReveal={onReveal}
    />
  );
}
