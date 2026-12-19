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

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listSearches } from "../api/developer/searchesApi";
import type { SearchDef } from "../api/developer/types";
import {
  CatalogHint,
  CatalogStatus,
  SimpleCatalogTable,
  type SimpleCatalogRow,
} from "./CatalogTable";
import { catalogColors, monoCell, mutedCell, openButtonStyle } from "./catalogStyles";
import {
  formatMissingTargetNotice,
  matchTargetRow,
  useDeveloperObjectTarget,
} from "./developerObjectTarget";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";
import { SearchDetailPanel } from "./SearchDetailPanel";

/**
 * UI-06 — CX search catalog with create / save / delete.
 */
export function SearchesPanel(): React.ReactElement {
  const [items, setItems] = useState<SearchDef[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** null = catalog; "new" = create; otherwise name or GUID. */
  const [selected, setSelected] = useState<string | "new" | null>(null);
  /** Pending cross-panel deep-link hand-off (#8179): match by search name. */
  const objectTarget = useDeveloperObjectTarget("searches");
  const [targetNotice, setTargetNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!objectTarget || items == null) return;
    const match = matchTargetRow(items, objectTarget.objectId, (s) => s.name);
    if (match?.name) {
      setSelected(match.name);
    } else {
      setTargetNotice(formatMissingTargetNotice(objectTarget.objectId));
    }
    objectTarget.consume();
  }, [objectTarget, items]);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const reload = useCallback((opts?: { showLoading?: boolean }) => {
    if (!mountedRef.current) {
      return Promise.resolve();
    }
    if (opts?.showLoading) {
      setItems(null);
    }
    setError(null);
    return listSearches()
      .then((list) => {
        applySearchListLoaded(mountedRef, setItems, list);
      })
      .catch((e: unknown) => {
        applySearchListFailed(mountedRef, setError, e);
      });
  }, []);

  useEffect(() => {
    void reload({ showLoading: true });
  }, [reload]);

  const sorted = useMemo(() => sortSearches(items), [items]);

  function handleDeleted(): void {
    setSelected(null);
    void reload();
  }

  /**
   * Keep a just-saved row in the catalog when GET list lags (H2 XML cache).
   * A later reload that already includes the name replaces this merge.
   */
  function handleSaved(detail: SearchDef): void {
    setItems((prev) => upsertSearchRow(prev, detail));
    void listSearches()
      .then((list) => {
        applySavedSearchList(mountedRef, setItems, list, detail);
      })
      .catch((e: unknown) => {
        applySearchSaveFailed(mountedRef, setError, e);
      });
  }

  /**
   * Rename changes the catalog key: drop the previous-name row, merge the
   * renamed row, reselect under the new name, then reconcile with GET list.
   */
  function handleRenamed(previousName: string, detail: SearchDef): void {
    const nextName = (detail.name || "").trim() || previousName;
    const prevKey = previousName.trim().toLowerCase();
    setItems((prev) =>
      upsertSearchRow(
        (prev ?? []).filter((s) => (s.name || "").trim().toLowerCase() !== prevKey),
        detail,
      ),
    );
    setSelected(nextName);
    void listSearches()
      .then((list) => {
        applySavedSearchList(mountedRef, setItems, list, detail);
      })
      .catch((e: unknown) => {
        applySearchSaveFailed(mountedRef, setError, e);
      });
  }

  /** Open the newly copied search after a 2xx copy response. */
  function handleCopied(detail: SearchDef): void {
    handleSaved(detail);
    const name = (detail.name || "").trim();
    if (name) {
      setSelected(name);
    }
  }

  if (selected) {
    return (
      <SearchDetailPanel
        idOrName={selected === "new" ? null : selected}
        onBack={() => setSelected(null)}
        onSaved={handleSaved}
        onDeleted={handleDeleted}
        onRenamed={handleRenamed}
        onCopied={handleCopied}
      />
    );
  }

  if (error)
    return (
      <>
        <CatalogStatus testId="developer-sr-error" error>
          {error}
        </CatalogStatus>
        <button
          type="button"
          data-testid="developer-sr-retry"
          onClick={() => reload({ showLoading: true })}
          style={{
            padding: "8px 14px",
            background: catalogColors.accent,
            color: "#fff",
            border: "none",
            borderRadius: "4px",
            cursor: "pointer",
          }}
        >
          {DEV_MSG.SR_RETRY}
        </button>
      </>
    );
  if (items == null)
    return <CatalogStatus testId="developer-sr-loading">{DEV_MSG.SR_LOADING}</CatalogStatus>;

  return (
    <div data-testid="developer-sr-panel">
      {targetNotice ? (
        <CatalogStatus testId="developer-object-target-notice">
          {targetNotice}
        </CatalogStatus>
      ) : null}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "12px",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <CatalogHint>{DEV_MSG.SR_HINT}</CatalogHint>
        <button
          type="button"
          data-testid="developer-sr-new"
          onClick={() => setSelected("new")}
          style={{
            padding: "8px 14px",
            background: catalogColors.accent,
            color: "#fff",
            border: "none",
            borderRadius: "4px",
            cursor: "pointer",
          }}
        >
          {DEV_MSG.SR_NEW}
        </button>
      </div>

      <SearchCatalogBody sorted={sorted} onOpen={setSelected} />
    </div>
  );
}

/** Minimal live-component sink so list-result helpers stay outside the panel. */
type SearchListSink = {
  mounted: { current: boolean };
  setItems: (items: SearchDef[]) => void;
  setError: (message: string) => void;
};

function applySearchListLoaded(
  mounted: SearchListSink["mounted"],
  setItems: SearchListSink["setItems"],
  list: SearchDef[],
): void {
  if (!mounted.current) return;
  setItems(list);
}

function applySearchListFailed(
  mounted: SearchListSink["mounted"],
  setError: SearchListSink["setError"],
  e: unknown,
): void {
  if (!mounted.current) return;
  // Leave items null so the failure reads as a named load error
  // (with Retry) instead of an empty catalog (#7836, parent #1690,
  // mirroring #5993 content-types / #5994 templates).
  setError(panelErrMsg(e, DEV_MSG.SR_ERROR));
}

function applySavedSearchList(
  mounted: SearchListSink["mounted"],
  setItems: SearchListSink["setItems"],
  list: SearchDef[],
  detail: SearchDef,
): void {
  if (!mounted.current) return;
  setItems(mergeSavedSearchRow(list, detail));
}

function applySearchSaveFailed(
  mounted: SearchListSink["mounted"],
  setError: SearchListSink["setError"],
  e: unknown,
): void {
  if (!mounted.current) return;
  setError(panelErrMsg(e, DEV_MSG.SR_ERROR));
}

/** Reconcile a just-saved row with a fresh GET list (create or update by name). */
function mergeSavedSearchRow(list: SearchDef[], detail: SearchDef): SearchDef[] {
  const name = (detail.name || "").trim();
  if (!name) {
    return list;
  }
  if (isSearchNameListed(list, name)) {
    return list;
  }
  return upsertSearchRow(list, detail);
}

function isSearchNameListed(list: SearchDef[], name: string): boolean {
  const key = name.trim().toLowerCase();
  return list.some((s) => (s.name || "").trim().toLowerCase() === key);
}

/** Null-safe catalog sort by display name (base sensitivity). */
function sortSearches(items: SearchDef[] | null): SearchDef[] {
  if (items == null) {
    return [];
  }
  return [...items].sort(compareSearchesByName);
}

function compareSearchesByName(a: SearchDef, b: SearchDef): number {
  return searchDisplayName(a).localeCompare(searchDisplayName(b), undefined, {
    sensitivity: "base",
  });
}

function searchDisplayName(s: SearchDef): string {
  return s.name || s.label || "";
}

/** Row key that opens detail: name preferred, GUID fallback. */
function searchOpenKey(s: SearchDef): string {
  return s.name || s.guid?.stringValue || "";
}

function searchKindLabel(s: SearchDef): string {
  if (s.customSearch) {
    return DEV_MSG.SR_KIND_CUSTOM;
  }
  if (s.userSearch) {
    return DEV_MSG.SR_KIND_USER;
  }
  if (s.standardSearch) {
    return DEV_MSG.SR_KIND_STANDARD;
  }
  return s.type || "—";
}

/** Catalog body: empty state or the browse table. Header stays with the panel. */
function SearchCatalogBody({
  sorted,
  onOpen,
}: {
  sorted: SearchDef[];
  onOpen: (key: string) => void;
}): React.ReactElement {
  if (sorted.length === 0) {
    return <CatalogStatus testId="developer-sr-empty">{DEV_MSG.SR_EMPTY}</CatalogStatus>;
  }
  return (
    <SimpleCatalogTable
      tableTestId="developer-sr-table"
      rowTestId="developer-sr-row"
      columns={[
        DEV_MSG.SR_COL_NAME,
        DEV_MSG.SR_COL_LABEL,
        DEV_MSG.SR_COL_KIND,
        DEV_MSG.SR_COL_FIELDS,
        DEV_MSG.SR_COL_DESCRIPTION,
      ]}
      rows={sorted.map((s, index) => toSearchCatalogRow(s, index, onOpen))}
    />
  );
}

function toSearchCatalogRow(
  s: SearchDef,
  index: number,
  onOpen: (key: string) => void,
): SimpleCatalogRow {
  const openKey = searchOpenKey(s);
  const interactive = openKey.length > 0;
  const fieldCount = Array.isArray(s.fields) ? s.fields.length : 0;
  return {
    key: s.guid?.stringValue || s.name || `sr-${index}`,
    onClick: interactive ? () => onOpen(openKey) : undefined,
    cells: [
      searchNameCell(s, openKey, interactive, onOpen),
      s.label || "",
      searchKindLabel(s),
      fieldCount,
      <span key="d" style={mutedCell}>
        {s.description || ""}
      </span>,
    ],
  };
}

function searchNameCell(
  s: SearchDef,
  openKey: string,
  interactive: boolean,
  onOpen: (key: string) => void,
): React.ReactNode {
  if (!interactive) {
    return (
      <span key="n" style={monoCell}>
        {s.name || "—"}
      </span>
    );
  }
  return (
    <button
      key="open"
      type="button"
      data-testid="developer-sr-open"
      data-sr-name={s.name || openKey}
      aria-label={`Open ${s.name || openKey}`}
      onClick={(e) => {
        e.stopPropagation();
        onOpen(openKey);
      }}
      style={{ ...openButtonStyle, fontFamily: "monospace" }}
    >
      {s.name || "—"}
    </button>
  );
}

/** Merge a saved search into a catalog snapshot (create or update by name). */
export function upsertSearchRow(items: SearchDef[] | null, detail: SearchDef): SearchDef[] {
  const current = items == null ? [] : items;
  const name = (detail?.name || "").trim();
  if (!name) {
    return current;
  }
  const key = name.toLowerCase();
  const idx = current.findIndex((s) => (s.name || "").trim().toLowerCase() === key);
  if (idx >= 0) {
    const next = current.slice();
    next[idx] = { ...current[idx], ...detail, name: current[idx].name || detail.name };
    return next;
  }
  return [...current, detail];
}
