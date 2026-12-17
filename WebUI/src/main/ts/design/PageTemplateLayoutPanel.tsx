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

import React, { useCallback, useEffect, useState } from "react";
import {
  extractRestErrorMessage,
  isApiError,
  isSessionRedirectError,
} from "../api/client";
import {
  listPageTemplates,
  type PageTemplateSummary,
} from "../api/design/pageTemplateLayoutApi";
import { catalogColors } from "../developer/catalogStyles";
import { DESIGN_MSG } from "./messages";
import { PageTemplateLayoutEditor } from "./PageTemplateLayoutEditor";

function listErrMsg(err: unknown, fallback: string): string {
  if (isSessionRedirectError(err)) return DESIGN_MSG.SESSION_REDIRECT;
  if (isApiError(err)) {
    const fromBody = extractRestErrorMessage(err.body);
    if (fromBody) return `${fallback} ${fromBody}`;
    return `${fallback} (${err.status})`;
  }
  if (err instanceof Error && err.message) return `${fallback} ${err.message}`;
  return fallback;
}

/**
 * Design SPA CM1 Page Template Layout tab (Phase D4 / G-10, issue #8395):
 * list CM1 page templates and open one in the region/widget/theme editor.
 */
export function PageTemplateLayoutPanel(): React.ReactElement {
  const [items, setItems] = useState<PageTemplateSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const reload = useCallback(() => {
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setItems(null);
    listPageTemplates()
      .then((list) => {
        if (!cancelled) setItems(list);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(listErrMsg(e, DESIGN_MSG.LAYOUT_LIST_ERROR));
        setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadTick]);

  if (selectedId) {
    return (
      <PageTemplateLayoutEditor
        idOrName={selectedId}
        onBack={() => {
          setSelectedId(null);
          reload();
        }}
      />
    );
  }

  if (error) {
    return (
      <div data-testid="design-layout-panel">
        <div
          role="alert"
          data-testid="design-layout-list-error"
          style={{ color: catalogColors.error, marginBottom: "8px" }}
        >
          {error}
        </div>
      </div>
    );
  }

  if (items == null) {
    return (
      <div
        data-testid="design-layout-list-loading"
        style={{ color: catalogColors.muted }}
      >
        {DESIGN_MSG.LAYOUT_LIST_LOADING}
      </div>
    );
  }

  return (
    <div data-testid="design-layout-panel">
      <p
        data-testid="design-layout-list-hint"
        style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
      >
        {DESIGN_MSG.LAYOUT_LIST_HINT}
      </p>
      {items.length === 0 ? (
        <div
          data-testid="design-layout-empty"
          style={{ color: catalogColors.empty }}
        >
          {DESIGN_MSG.LAYOUT_LIST_EMPTY}
        </div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table
            data-testid="design-layout-table"
            style={{
              width: "100%",
              borderCollapse: "collapse",
              fontSize: "0.95rem",
            }}
          >
            <thead>
              <tr style={{ borderBottom: `1px solid ${catalogColors.headerBorder}` }}>
                <th style={{ padding: "8px", textAlign: "left" }}>
                  {DESIGN_MSG.FIELD_LABEL}
                </th>
                <th style={{ padding: "8px", textAlign: "left" }}>
                  {DESIGN_MSG.FIELD_NAME}
                </th>
                <th style={{ padding: "8px", textAlign: "left" }}>
                  {DESIGN_MSG.FIELD_ID}
                </th>
                <th style={{ padding: "8px", textAlign: "left" }}>
                  {DESIGN_MSG.FIELD_DESCRIPTION}
                </th>
                <th style={{ padding: "8px", textAlign: "left" }}>
                  {DESIGN_MSG.LAYOUT_COL_READONLY}
                </th>
                <th style={{ padding: "8px", textAlign: "left" }}>
                  {DESIGN_MSG.TPL_COL_ACTIONS}
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, index) => {
                const label = item.label || item.name || item.id;
                return (
                  <tr
                    key={item.id}
                    data-testid={`design-layout-row-${index}`}
                    style={{ borderBottom: `1px solid ${catalogColors.softBorder}` }}
                  >
                    <td style={{ padding: "8px" }}>{item.label || "—"}</td>
                    <td
                      style={{
                        padding: "8px",
                        fontFamily: "monospace",
                      }}
                      data-testid={`design-layout-row-name-${index}`}
                    >
                      {item.name}
                    </td>
                    <td
                      style={{ padding: "8px", fontFamily: "monospace" }}
                      data-testid={`design-layout-row-id-${index}`}
                    >
                      {item.id}
                    </td>
                    <td
                      style={{ padding: "8px", color: catalogColors.muted }}
                    >
                      {item.description || ""}
                    </td>
                    <td style={{ padding: "8px" }}>
                      {item.readOnly ? DESIGN_MSG.LAYOUT_COL_READONLY : DESIGN_MSG.NONE}
                    </td>
                    <td style={{ padding: "8px" }}>
                      <button
                        type="button"
                        data-testid={`design-layout-open-${index}`}
                        aria-label={DESIGN_MSG.LAYOUT_OPEN_ARIA.replace(
                          "{0}",
                          label,
                        )}
                        onClick={() => setSelectedId(item.id)}
                        style={{
                          background: "transparent",
                          border: `1px solid ${catalogColors.accent}`,
                          color: catalogColors.accent,
                          borderRadius: 4,
                          padding: "4px 8px",
                          cursor: "pointer",
                          font: "inherit",
                        }}
                      >
                        {DESIGN_MSG.LAYOUT_OPEN}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
