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

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  hasJexlExtensionInterface,
  isImmutableExtension,
  listExtensions,
} from "../api/developer/extensionsApi";
import {
  UNCATEGORIZED_EXTENSION_FILTER,
  extensionCategorySuggestions,
  extensionMatchesCategory,
  hasUncategorizedExtensions,
} from "../api/developer/extensionCategories";
import type { ExtensionDef } from "../api/developer/types";
import { CatalogHint, CatalogStatus, SimpleCatalogTable, type SimpleCatalogRow } from "./CatalogTable";
import { catalogColors, monoCell, mutedCell, openButtonStyle } from "./catalogStyles";
import {
  formatMissingTargetNotice,
  matchTargetRow,
  useDeveloperObjectTarget,
} from "./developerObjectTarget";
import { panelErrMsg } from "./errors";
import { ExtensionDetailPanel } from "./ExtensionDetailPanel";
import { DEV_MSG } from "./messages";

type SelectedExtension = {
  idOrName: string | "new";
};

/** Catalog key for opening an extension row. */
function extensionOpenKey(e: ExtensionDef): string {
  return e.fqn || e.extensionName || "";
}

function extensionFlags(e: ExtensionDef): string[] {
  const flags: string[] = [];
  if (isImmutableExtension(e)) flags.push(DEV_MSG.EX_FLAG_SYSTEM);
  // #9806: server-derived flag; fall back to deriving from the interfaces
  // when a catalog row omits the flag so list and detail agree.
  if (e.jexlExtension || hasJexlExtensionInterface(e.supportedInterfaces)) {
    flags.push(DEV_MSG.EX_FLAG_JEXL);
  }
  if (e.deprecated) flags.push(DEV_MSG.EX_FLAG_DEPRECATED);
  return flags;
}

function extensionNameCell(
  e: ExtensionDef,
  openKey: string,
  openExtension: (ext: ExtensionDef) => void,
): React.ReactNode {
  if (openKey.length === 0) {
    return (
      <span key="n" style={monoCell}>
        {e.extensionName || "—"}
      </span>
    );
  }
  return (
    <button
      key="open"
      type="button"
      data-testid="developer-ex-open"
      data-ex-name={e.extensionName || openKey}
      data-ex-context={e.context || ""}
      data-immutable={isImmutableExtension(e) ? "true" : "false"}
      aria-label={`Open ${e.extensionName || openKey}`}
      onClick={(ev) => {
        ev.stopPropagation();
        openExtension(e);
      }}
      style={{ ...openButtonStyle, fontFamily: "monospace" }}
    >
      {e.extensionName || "—"}
    </button>
  );
}

function toExtensionCatalogRow(
  e: ExtensionDef,
  index: number,
  openExtension: (ext: ExtensionDef) => void,
): SimpleCatalogRow {
  const openKey = extensionOpenKey(e);
  const interactive = openKey.length > 0;
  const flags = extensionFlags(e);
  return {
    key: e.fqn || e.extensionName || `ex-${index}`,
    onClick: interactive ? () => openExtension(e) : undefined,
    cells: [
      extensionNameCell(e, openKey, openExtension),
      <span key="h" style={monoCell}>
        {e.handlerName || "—"}
      </span>,
      <span key="c" style={mutedCell}>
        {e.context || ""}
      </span>,
      e.category || "—",
      <span key="f" style={{ fontSize: "0.85rem" }}>
        {flags.length ? flags.join(", ") : "—"}
      </span>,
    ],
  };
}

/**
 * SY-01 — server extension catalog with create / save / delete for user extensions.
 */
export function ExtensionsPanel(): React.ReactElement {
  const [items, setItems] = useState<ExtensionDef[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<SelectedExtension | null>(null);
  const [listNotice, setListNotice] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState("");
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
    return listExtensions()
      .then((list) => {
        if (!mountedRef.current) return;
        setItems(list);
      })
      .catch((e: unknown) => {
        if (!mountedRef.current) return;
        setError(panelErrMsg(e, DEV_MSG.EX_ERROR));
        setItems([]);
      });
  }, []);

  useEffect(() => {
    void reload({ showLoading: true });
  }, [reload]);

  const categories = useMemo(() => extensionCategorySuggestions(items), [items]);
  const hasUncategorized = useMemo(() => hasUncategorizedExtensions(items), [items]);

  // A reload (e.g. deleting the last extension in the filtered category) can
  // leave categoryFilter pointing at an option that no longer exists: the
  // controlled select shows no match and the list stays in its empty state
  // until the user re-picks "All". Reset to "All" once the filter is stale.
  useEffect(() => {
    if (!items || !categoryFilter) {
      return;
    }
    const stillValid =
      categoryFilter === UNCATEGORIZED_EXTENSION_FILTER
        ? hasUncategorized
        : categories.some((c) => c.toLowerCase() === categoryFilter.toLowerCase());
    if (!stillValid) {
      setCategoryFilter("");
    }
  }, [items, categories, hasUncategorized, categoryFilter]);
  const filtered = useMemo(() => {
    if (!items) return [];
    return items.filter((e) => extensionMatchesCategory(e, categoryFilter));
  }, [items, categoryFilter]);
  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) =>
      (a.extensionName || a.fqn || "").localeCompare(b.extensionName || b.fqn || "", undefined, {
        sensitivity: "base",
      }),
    );
  }, [filtered]);

  function handleDeleted(): void {
    setListNotice(DEV_MSG.EX_DELETED);
    setSelected(null);
    void reload();
  }

  const openExtension = (e: ExtensionDef) => {
    const openKey = extensionOpenKey(e);
    if (!openKey) return;
    setSelected({ idOrName: openKey });
  };

  /** Pending cross-panel deep-link hand-off (#8179): match by FQN/name. */
  const objectTarget = useDeveloperObjectTarget("extensions");
  const [targetNotice, setTargetNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!objectTarget || items == null) return;
    const match = matchTargetRow(
      items,
      objectTarget.objectId,
      (e) => e.fqn || e.extensionName || null,
    );
    const openKey = match ? extensionOpenKey(match) : "";
    if (openKey) {
      setSelected({ idOrName: openKey });
    } else {
      setTargetNotice(formatMissingTargetNotice(objectTarget.objectId));
    }
    objectTarget.consume();
  }, [objectTarget, items]);

  if (selected?.idOrName === "new") {
    return (
      <ExtensionDetailPanel
        idOrName={null}
        onBack={() => setSelected(null)}
        onSaved={() => void reload()}
        onDeleted={handleDeleted}
        categorySuggestions={categories}
      />
    );
  }

  if (selected) {
    return (
      <ExtensionDetailPanel
        idOrName={selected.idOrName}
        onBack={() => setSelected(null)}
        onSaved={() => void reload()}
        onDeleted={handleDeleted}
        categorySuggestions={categories}
      />
    );
  }

  if (error)
    return (
      <CatalogStatus testId="developer-ex-error" error>
        {error}
      </CatalogStatus>
    );
  if (items == null)
    return <CatalogStatus testId="developer-ex-loading">{DEV_MSG.EX_LOADING}</CatalogStatus>;

  return (
    <div data-testid="developer-ex-panel">
      {listNotice ? (
        <div
          data-testid="developer-ex-list-notice"
          style={{ color: "#276749", marginBottom: "12px" }}
        >
          {listNotice}
        </div>
      ) : null}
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
        <CatalogHint>{DEV_MSG.EX_HINT}</CatalogHint>
        <button
          type="button"
          data-testid="developer-ex-new"
          onClick={() => {
            setListNotice(null);
            setSelected({ idOrName: "new" });
          }}
          style={{
            padding: "8px 14px",
            background: catalogColors.accent,
            color: "#fff",
            border: "none",
            borderRadius: "4px",
            cursor: "pointer",
          }}
        >
          {DEV_MSG.EX_NEW}
        </button>
      </div>

      {items.length === 0 ? (
        <CatalogStatus testId="developer-ex-empty">{DEV_MSG.EX_EMPTY}</CatalogStatus>
      ) : (
        <>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              marginBottom: "12px",
              flexWrap: "wrap",
            }}
          >
            <label htmlFor="ex-category-filter" style={{ fontWeight: 600 }}>
              {DEV_MSG.EX_COL_CATEGORY}
            </label>
            <select
              id="ex-category-filter"
              data-testid="developer-ex-category-filter"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              style={{
                padding: "6px 8px",
                border: `1px solid ${catalogColors.softBorder}`,
                borderRadius: "4px",
                font: "inherit",
              }}
            >
              <option value="">{DEV_MSG.EX_CAT_ALL}</option>
              {categories.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
              {hasUncategorized ? (
                <option value={UNCATEGORIZED_EXTENSION_FILTER}>
                  {DEV_MSG.EX_CAT_UNCATEGORIZED}
                </option>
              ) : null}
            </select>
          </div>
          {sorted.length === 0 ? (
            <CatalogStatus testId="developer-ex-category-empty">
              {DEV_MSG.EX_EMPTY}
            </CatalogStatus>
          ) : (
            <SimpleCatalogTable
              tableTestId="developer-ex-table"
              rowTestId="developer-ex-row"
              columns={[
                DEV_MSG.EX_COL_NAME,
                DEV_MSG.EX_COL_HANDLER,
                DEV_MSG.EX_COL_CONTEXT,
                DEV_MSG.EX_COL_CATEGORY,
                DEV_MSG.EX_COL_FLAGS,
              ]}
              rows={sorted.map((e, index) => toExtensionCatalogRow(e, index, openExtension))}
            />
          )}
        </>
      )}
    </div>
  );
}
