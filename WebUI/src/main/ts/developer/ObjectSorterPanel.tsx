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

import React, { useEffect, useMemo, useState } from "react";
import type { ObjectSorterRow } from "./objectSorter";
import { DEV_MSG } from "./messages";
import {
  OBJECT_SORTER_CATALOGS,
  applyObjectSorter,
  customOrderFromRows,
  DEFAULT_OBJECT_SORTER_CATALOG,
  DEFAULT_OBJECT_SORTER_MODE,
  isObjectSorterCatalog,
  isObjectSorterMode,
  moveObjectSorterId,
  type ObjectSorterCatalog,
  type ObjectSorterMode,
} from "./objectSorter";
import {
  loadObjectSorterCatalog,
  objectSorterCatalogLabel,
} from "./objectSorterCatalog";
import { useObjectSorterPreference } from "./objectSorterPreferences";
import { CatalogHint, CatalogStatus, SimpleCatalogTable } from "./CatalogTable";
import { catalogColors, mutedCell, openButtonStyle } from "./catalogStyles";
import { panelErrMsg } from "./errors";
import { useSpaBootstrap } from "../app/bootstrap/BootstrapContext";

function modeLabel(mode: ObjectSorterMode): string {
  switch (mode) {
    case "name-asc":
      return DEV_MSG.OS_MODE_NAME_ASC;
    case "name-desc":
      return DEV_MSG.OS_MODE_NAME_DESC;
    case "label-desc":
      return DEV_MSG.OS_MODE_LABEL_DESC;
    case "custom":
      return DEV_MSG.OS_MODE_CUSTOM;
    case "label-asc":
    default:
      return DEV_MSG.OS_MODE_LABEL_ASC;
  }
}

const selectStyle: React.CSSProperties = {
  padding: "6px 8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  font: "inherit",
};

/**
 * Developer Object Sorter — organize a Developer design catalog and persist
 * the sort order per catalog as a CMS user preference (#8124 / parent #1690).
 *
 * <p>Catalogs: Content Types (default), Templates, Slots, Keywords, and
 * Workflows. Each catalog stores its own {@code developer.objectSorter.<catalog>}
 * preference through {@code /services/preferences}, so a saved order survives
 * a closed tab and another browser.</p>
 */
export function ObjectSorterPanel(): React.ReactElement {
  const bootstrap = useSpaBootstrap();
  const userName = (bootstrap.userName || "").trim();
  const [catalog, setCatalog] = useState<ObjectSorterCatalog>(
    DEFAULT_OBJECT_SORTER_CATALOG,
  );
  const [rows, setRows] = useState<ObjectSorterRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { pref, saving, saved, saveError, loadError, loadedCatalog, persist } =
    useObjectSorterPreference(catalog, userName);

  useEffect(() => {
    let cancelled = false;
    setRows(null);
    setError(null);
    loadObjectSorterCatalog(catalog)
      .then((list) => {
        if (!cancelled) setRows(list);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(panelErrMsg(e, DEV_MSG.OS_ERROR));
        setRows([]);
      });
    return () => {
      cancelled = true;
    };
  }, [catalog]);

  const sorted = useMemo(() => {
    if (!rows) return [];
    return applyObjectSorter(rows, (row) => row, pref);
  }, [rows, pref]);

  function handleCatalogChange(raw: string): void {
    if (!isObjectSorterCatalog(raw)) {
      return;
    }
    setCatalog(raw);
  }

  function handleModeChange(raw: string): void {
    if (!isObjectSorterMode(raw)) {
      return;
    }
    if (raw === "custom") {
      const order = customOrderFromRows(
        applyObjectSorter(rows ?? [], (row) => row, {
          ...pref,
          mode: pref.mode === "custom" ? DEFAULT_OBJECT_SORTER_MODE : pref.mode,
        }),
      );
      persist({ ...pref, mode: "custom", customOrder: order });
      return;
    }
    persist({ ...pref, mode: raw });
  }

  function handleMove(id: string, direction: "up" | "down"): void {
    const order =
      pref.customOrder.length > 0
        ? pref.customOrder
        : customOrderFromRows(sorted);
    persist({
      ...pref,
      mode: "custom",
      customOrder: moveObjectSorterId(order, id, direction),
    });
  }

  const saveState: string = saving
    ? DEV_MSG.OS_SAVING
    : saved
      ? DEV_MSG.OS_SAVED
      : "";

  return (
    <div
      data-testid="developer-os-panel"
      data-os-mode={pref.mode}
      data-os-catalog={catalog}
      data-os-pref-loaded={loadedCatalog ?? ""}
    >
      <CatalogHint>{DEV_MSG.OS_HINT}</CatalogHint>
      <p
        data-testid="developer-os-persistence-note"
        style={{ color: catalogColors.muted, fontSize: "0.9rem", marginBottom: "12px" }}
      >
        {DEV_MSG.OS_PERSISTED_NOTE}
      </p>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "8px",
          alignItems: "center",
          marginBottom: "12px",
        }}
      >
        <label htmlFor="developer-os-catalog" style={{ fontWeight: 600 }}>
          {DEV_MSG.OS_CATALOG_LABEL}
        </label>
        <select
          id="developer-os-catalog"
          data-testid="developer-os-catalog"
          value={catalog}
          onChange={(e) => handleCatalogChange(e.target.value)}
          style={selectStyle}
        >
          {OBJECT_SORTER_CATALOGS.map((value) => (
            <option key={value} value={value}>
              {objectSorterCatalogLabel(value)}
            </option>
          ))}
        </select>
        <label htmlFor="developer-os-mode" style={{ fontWeight: 600 }}>
          {DEV_MSG.OS_SORT_LABEL}
        </label>
        <select
          id="developer-os-mode"
          data-testid="developer-os-mode"
          value={pref.mode}
          onChange={(e) => handleModeChange(e.target.value)}
          style={selectStyle}
        >
          {(["label-asc", "label-desc", "name-asc", "name-desc", "custom"] as const).map(
            (mode) => (
              <option key={mode} value={mode}>
                {modeLabel(mode)}
              </option>
            ),
          )}
        </select>
        <span
          data-testid="developer-os-save-state"
          data-os-saving={saving ? "true" : "false"}
          data-os-saved={saved ? "true" : "false"}
          style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
        >
          {saveState}
        </span>
      </div>
      {loadError != null ? (
        <CatalogStatus testId="developer-os-pref-error" error>
          {panelErrMsg(loadError, DEV_MSG.OS_PREF_ERROR)}
        </CatalogStatus>
      ) : null}
      {saveError != null ? (
        <CatalogStatus testId="developer-os-save-error" error>
          {panelErrMsg(saveError, DEV_MSG.OS_SAVE_ERROR)}
        </CatalogStatus>
      ) : null}
      {error ? (
        <CatalogStatus testId="developer-os-error" error>
          {error}
        </CatalogStatus>
      ) : rows == null ? (
        <CatalogStatus testId="developer-os-loading">
          {DEV_MSG.OS_LOADING}
        </CatalogStatus>
      ) : sorted.length === 0 ? (
        <CatalogStatus testId="developer-os-empty">{DEV_MSG.OS_EMPTY}</CatalogStatus>
      ) : (
        <SimpleCatalogTable
          tableTestId="developer-os-table"
          rowTestId="developer-os-row"
          columns={[
            DEV_MSG.OS_COL_NAME,
            DEV_MSG.OS_COL_LABEL,
            pref.mode === "custom" ? DEV_MSG.OS_COL_ORDER : "",
          ]}
          rows={sorted.map((row, index) => {
            return {
              key: row.id || `row-${index}`,
              dataAttrs: {
                "data-os-id": row.id,
                "data-os-name": row.name,
              },
              cells: [
                <span key="n" data-testid="developer-os-name" style={mutedCell}>
                  {row.name || "—"}
                </span>,
                <span key="l" data-testid="developer-os-label">
                  {row.label || row.name || "—"}
                </span>,
                pref.mode === "custom" ? (
                  <span key="ord" style={{ display: "inline-flex", gap: "8px" }}>
                    <button
                      type="button"
                      data-testid="developer-os-move-up"
                      data-os-id={row.id}
                      disabled={index === 0}
                      aria-label={`${DEV_MSG.OS_MOVE_UP} ${row.name || row.label}`}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        handleMove(row.id, "up");
                      }}
                      style={{
                        ...openButtonStyle,
                        opacity: index === 0 ? 0.4 : 1,
                        cursor: index === 0 ? "default" : "pointer",
                      }}
                    >
                      {DEV_MSG.OS_MOVE_UP}
                    </button>
                    <button
                      type="button"
                      data-testid="developer-os-move-down"
                      data-os-id={row.id}
                      disabled={index === sorted.length - 1}
                      aria-label={`${DEV_MSG.OS_MOVE_DOWN} ${row.name || row.label}`}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        handleMove(row.id, "down");
                      }}
                      style={{
                        ...openButtonStyle,
                        opacity: index === sorted.length - 1 ? 0.4 : 1,
                        cursor: index === sorted.length - 1 ? "default" : "pointer",
                      }}
                    >
                      {DEV_MSG.OS_MOVE_DOWN}
                    </button>
                  </span>
                ) : (
                  <span key="ord" />
                ),
              ],
            };
          })}
        />
      )}
    </div>
  );
}
