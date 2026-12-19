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
import { isProtectedViewWrite, listViews } from "../api/developer/viewsApi";
import { resolveViewObjectGuid } from "../api/displayFormatGuid";
import type { ViewDef } from "../api/developer/types";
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
import { ViewDetailPanel } from "./ViewDetailPanel";

type SelectedView = {
  idOrName: string | "new";
  /** List-row GUID fallback when detail payload omits stringValue (#3380). */
  catalogGuid?: string;
};

/**
 * UI-07 — CX view catalog with create / save / delete.
 */
export function ViewsPanel(): React.ReactElement {
  const [items, setItems] = useState<ViewDef[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<SelectedView | null>(null);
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
    return listViews()
      .then((list) => {
        applyViewListLoaded(mountedRef, setItems, list);
      })
      .catch((e: unknown) => {
        applyViewListFailed(mountedRef, setError, e);
      });
  }, []);

  useEffect(() => {
    void reload({ showLoading: true });
  }, [reload]);

  const sorted = useMemo(() => sortViews(items), [items]);

  function handleDeleted(): void {
    setSelected(null);
    void reload();
  }

  /**
   * Keep a just-saved row in the catalog when GET list lags (H2 XML cache).
   * A later reload that already includes the name replaces this merge.
   */
  function handleSaved(detail: ViewDef): void {
    setItems((prev) => upsertViewRow(prev, detail));
    void listViews()
      .then((list) => {
        applySavedViewList(mountedRef, setItems, list, detail);
      })
      .catch((e: unknown) => {
        applyViewSaveFailed(mountedRef, setError, e);
      });
  }

  /**
   * Rename changes the catalog key: drop the previous-name row, merge the
   * renamed row, reselect under the new name, then reconcile with GET list.
   */
  function handleRenamed(previousName: string, detail: ViewDef): void {
    const nextName = (detail.name || "").trim() || previousName;
    const prevKey = previousName.trim().toLowerCase();
    setItems((prev) =>
      upsertViewRow(
        (prev ?? []).filter((v) => (v.name || "").trim().toLowerCase() !== prevKey),
        detail,
      ),
    );
    setSelected((current) =>
      current == null || current.idOrName === "new"
        ? current
        : {
            ...current,
            idOrName: nextName,
            catalogGuid: resolveViewObjectGuid(detail) ?? current.catalogGuid,
          },
    );
    void listViews()
      .then((list) => {
        applySavedViewList(mountedRef, setItems, list, detail);
      })
      .catch((e: unknown) => {
        applyViewSaveFailed(mountedRef, setError, e);
      });
  }

  const openView = (v: ViewDef) => {
    const idOrName = viewOpenKey(v);
    if (!idOrName) return;
    setSelected({
      idOrName,
      catalogGuid: resolveViewObjectGuid(v),
    });
  };

  /** Pending cross-panel deep-link hand-off (#8179): match by view name. */
  const objectTarget = useDeveloperObjectTarget("views");
  const [targetNotice, setTargetNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!objectTarget || items == null) return;
    const match = matchTargetRow(items, objectTarget.objectId, viewOpenKey);
    const idOrName = match ? viewOpenKey(match) : "";
    if (idOrName) {
      setSelected({
        idOrName,
        catalogGuid: match ? resolveViewObjectGuid(match) : undefined,
      });
    } else {
      setTargetNotice(formatMissingTargetNotice(objectTarget.objectId));
    }
    objectTarget.consume();
  }, [objectTarget, items]);

  /** Open the newly copied view after a 2xx copy response. */
  function handleCopied(detail: ViewDef): void {
    handleSaved(detail);
    const name = viewOpenKey(detail);
    if (name) {
      setSelected({
        idOrName: name,
        catalogGuid: resolveViewObjectGuid(detail),
      });
    }
  }

  if (selected) {
    return (
      <ViewDetailPanel
        idOrName={selected.idOrName === "new" ? null : selected.idOrName}
        catalogGuid={selected.catalogGuid}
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
        <CatalogStatus testId="developer-vw-error" error>
          {error}
        </CatalogStatus>
        <button
          type="button"
          data-testid="developer-vw-retry"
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
          {DEV_MSG.VW_RETRY}
        </button>
      </>
    );
  if (items == null)
    return <CatalogStatus testId="developer-vw-loading">{DEV_MSG.VW_LOADING}</CatalogStatus>;

  return (
    <div data-testid="developer-vw-panel">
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
        <CatalogHint>{DEV_MSG.VW_HINT}</CatalogHint>
        <button
          type="button"
          data-testid="developer-vw-new"
          onClick={() => setSelected({ idOrName: "new" })}
          style={{
            padding: "8px 14px",
            background: catalogColors.accent,
            color: "#fff",
            border: "none",
            borderRadius: "4px",
            cursor: "pointer",
          }}
        >
          {DEV_MSG.VW_NEW}
        </button>
      </div>

      <ViewsCatalogBody sorted={sorted} onOpen={openView} />
    </div>
  );
}

/** Minimal live-component sink so list-result helpers stay outside the panel. */
type ViewListSink = {
  mounted: { current: boolean };
  setItems: (items: ViewDef[]) => void;
  setError: (message: string) => void;
};

function applyViewListLoaded(
  mounted: ViewListSink["mounted"],
  setItems: ViewListSink["setItems"],
  list: ViewDef[],
): void {
  if (!mounted.current) return;
  setItems(list);
}

function applyViewListFailed(
  mounted: ViewListSink["mounted"],
  setError: ViewListSink["setError"],
  e: unknown,
): void {
  if (!mounted.current) return;
  // Leave items null so the failure reads as a named load error
  // (with Retry) instead of an empty catalog (#7836, parent #1690,
  // mirroring #5993 content-types / #5994 templates).
  setError(panelErrMsg(e, DEV_MSG.VW_ERROR));
}

function applySavedViewList(
  mounted: ViewListSink["mounted"],
  setItems: ViewListSink["setItems"],
  list: ViewDef[],
  detail: ViewDef,
): void {
  if (!mounted.current) return;
  setItems(mergeSavedViewRow(list, detail));
}

function applyViewSaveFailed(
  mounted: ViewListSink["mounted"],
  setError: ViewListSink["setError"],
  e: unknown,
): void {
  if (!mounted.current) return;
  setError(panelErrMsg(e, DEV_MSG.VW_ERROR));
}

/** Reconcile a just-saved row with a fresh GET list (create or update by name). */
function mergeSavedViewRow(list: ViewDef[], detail: ViewDef): ViewDef[] {
  const name = (detail.name || "").trim();
  if (!name) {
    return list;
  }
  if (isViewNameListed(list, name)) {
    return list;
  }
  return upsertViewRow(list, detail);
}

function isViewNameListed(list: ViewDef[], name: string): boolean {
  const key = name.trim().toLowerCase();
  return list.some((v) => (v.name || "").trim().toLowerCase() === key);
}

/** Null-safe catalog sort by display name (base sensitivity). */
function sortViews(items: ViewDef[] | null): ViewDef[] {
  if (items == null) {
    return [];
  }
  return [...items].sort(compareViewsByName);
}

function compareViewsByName(a: ViewDef, b: ViewDef): number {
  return viewDisplayName(a).localeCompare(viewDisplayName(b), undefined, {
    sensitivity: "base",
  });
}

function viewDisplayName(v: ViewDef): string {
  return v.name || v.label || "";
}

/** Row key that opens detail: name preferred, GUID fallback. */
function viewOpenKey(v: ViewDef): string {
  return v.name || resolveViewObjectGuid(v) || "";
}

function viewRowKey(v: ViewDef, index: number): string {
  return resolveViewObjectGuid(v) || v.name || `vw-${index}`;
}

function viewKindLabel(v: ViewDef): string {
  if (v.customView) {
    return DEV_MSG.VW_KIND_CUSTOM;
  }
  if (v.standardView) {
    return DEV_MSG.VW_KIND_STANDARD;
  }
  return v.type || "—";
}

function viewFieldCount(v: ViewDef): number {
  if (!Array.isArray(v.fields)) {
    return 0;
  }
  return v.fields.length;
}

/** Catalog body: empty state or the browse table. Header stays with the panel. */
function ViewsCatalogBody({
  sorted,
  onOpen,
}: {
  sorted: ViewDef[];
  onOpen: (v: ViewDef) => void;
}): React.ReactElement {
  if (sorted.length === 0) {
    return <CatalogStatus testId="developer-vw-empty">{DEV_MSG.VW_EMPTY}</CatalogStatus>;
  }
  return (
    <SimpleCatalogTable
      tableTestId="developer-vw-table"
      rowTestId="developer-vw-row"
      columns={[
        DEV_MSG.VW_COL_NAME,
        DEV_MSG.VW_COL_LABEL,
        DEV_MSG.VW_COL_KIND,
        DEV_MSG.VW_COL_WRITE,
        DEV_MSG.VW_COL_FIELDS,
        DEV_MSG.VW_COL_DESCRIPTION,
      ]}
      rows={sorted.map((v, index) => toViewCatalogRow(v, index, onOpen))}
    />
  );
}

function toViewCatalogRow(
  v: ViewDef,
  index: number,
  onOpen: (v: ViewDef) => void,
): SimpleCatalogRow {
  const openKey = viewOpenKey(v);
  const interactive = openKey.length > 0;
  return {
    key: viewRowKey(v, index),
    onClick: interactive ? () => onOpen(v) : undefined,
    cells: [
      viewNameCell(v, openKey, interactive, onOpen),
      v.label || "",
      viewKindLabel(v),
      viewWriteCell(v),
      viewFieldCount(v),
      <span key="d" style={mutedCell}>
        {v.description || ""}
      </span>,
    ],
  };
}

function viewNameCell(
  v: ViewDef,
  openKey: string,
  interactive: boolean,
  onOpen: (view: ViewDef) => void,
): React.ReactElement {
  if (!interactive) {
    return (
      <span key="n" style={monoCell}>
        {v.name || "—"}
      </span>
    );
  }
  return (
    <button
      key="open"
      type="button"
      data-testid="developer-vw-open"
      data-vw-name={v.name || openKey}
      aria-label={`Open ${v.name || openKey}`}
      onClick={(e) => {
        e.stopPropagation();
        onOpen(v);
      }}
      style={{ ...openButtonStyle, fontFamily: "monospace" }}
    >
      {v.name || "—"}
    </button>
  );
}

function viewWriteCell(v: ViewDef): React.ReactElement {
  if (isProtectedViewWrite(v)) {
    return (
      <span
        key="w"
        data-testid="developer-vw-protected-badge"
        data-vw-protected={v.name || viewOpenKey(v)}
        style={mutedCell}
      >
        {DEV_MSG.VW_WRITE_PROTECTED}
      </span>
    );
  }
  return (
    <span key="w" data-testid="developer-vw-writable-badge" style={mutedCell}>
      {DEV_MSG.VW_WRITE_USER}
    </span>
  );
}

/** Merge a saved view into a catalog snapshot (create or update by name). */
export function upsertViewRow(items: ViewDef[] | null, detail: ViewDef): ViewDef[] {
  const current = items == null ? [] : items;
  const name = (detail?.name || "").trim();
  if (!name) {
    return current;
  }
  const key = name.toLowerCase();
  const idx = current.findIndex((v) => (v.name || "").trim().toLowerCase() === key);
  if (idx >= 0) {
    const next = current.slice();
    next[idx] = { ...current[idx], ...detail, name: current[idx].name || detail.name };
    return next;
  }
  return [...current, detail];
}
