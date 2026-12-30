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

import React from "react";
import type { ConfigurationCatalogEntry } from "../../api/configcatalog";
import { message } from "../../i18n/message";
import {
  SimpleCatalogTable,
  type SimpleCatalogRow,
} from "../../components/CatalogTable";
import { ADMIN_MSG } from "../messages";
import {
  displayValue,
  pendingRestartDetail,
  tdStyle,
  thStyle,
  visibilityLabel,
  yesNo,
} from "./configurationCatalogShared";

export interface CatalogEntriesTableProps {
  entries: ConfigurationCatalogEntry[];
  detailLoading: boolean;
  onInspect: (key: string, trigger: HTMLButtonElement) => void;
}

/**
 * Browse table for the Configuration Catalog (#9029): key/current/category/source/type/
 * visibility/restart/modified columns, with the row's inspect button as the keyboard-operable
 * detail trigger. Extracted from ConfigurationCatalogSection.tsx (#9562).
 */
export function CatalogEntriesTable({
  entries,
  detailLoading,
  onInspect,
}: CatalogEntriesTableProps): React.ReactElement {
  return (
    <SimpleCatalogTable
      tableTestId="config-catalog-table"
      rowTestId="config-row"
      columns={[
        { label: message(ADMIN_MSG.CONFIG_COL_KEY), style: thStyle },
        { label: message(ADMIN_MSG.CONFIG_COL_CURRENT), style: thStyle },
        { label: message(ADMIN_MSG.CONFIG_COL_CATEGORY2), style: thStyle },
        { label: message(ADMIN_MSG.CONFIG_COL_SOURCE), style: thStyle },
        { label: message(ADMIN_MSG.CONFIG_COL_TYPE), style: thStyle },
        { label: message(ADMIN_MSG.CONFIG_COL_VISIBILITY), style: thStyle },
        { label: message(ADMIN_MSG.CONFIG_COL_RESTART), style: thStyle },
        { label: message(ADMIN_MSG.CONFIG_COL_MODIFIED), style: thStyle },
      ]}
      rows={entries.map((entry, index): SimpleCatalogRow => {
        const key = entry.key ?? "";
        return {
          key: `${key}-${index}`,
          testId: `config-row-${key}`,
          cells: [
            {
              style: tdStyle,
              content: (
                <>
                  <button
                    type="button"
                    data-testid={`config-inspect-${key}`}
                    aria-label={message(ADMIN_MSG.CONFIG_INSPECT, [key])}
                    style={{
                      background: "none",
                      border: "none",
                      padding: 0,
                      color: "#0284c7",
                      cursor: "pointer",
                      fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                      fontSize: 13,
                      textAlign: "left",
                    }}
                    onClick={(e) => onInspect(key, e.currentTarget)}
                    disabled={detailLoading}
                  >
                    {key}
                  </button>
                  {entry.displayName && (
                    <div style={{ color: "#64748b", fontSize: 12 }}>{entry.displayName}</div>
                  )}
                  {entry.readOnly && (
                    <span
                      data-testid={`config-readonly-${key}`}
                      style={{
                        display: "inline-block",
                        marginTop: 2,
                        padding: "1px 8px",
                        borderRadius: 999,
                        border: "1px solid #cbd5e1",
                        background: "#f1f5f9",
                        color: "#475569",
                        fontSize: 11,
                        fontWeight: 600,
                      }}
                    >
                      {message(ADMIN_MSG.CONFIG_READ_ONLY)}
                    </span>
                  )}
                </>
              ),
            },
            {
              style: tdStyle,
              testId: `config-current-${key}`,
              content: displayValue(entry, entry.currentValue ?? entry.defaultValue),
            },
            { style: tdStyle, content: entry.category ?? "" },
            { style: tdStyle, content: entry.sourceFile ?? "" },
            { style: tdStyle, content: entry.dataType ?? "" },
            {
              style: tdStyle,
              content: (
                <>
                  <span
                    data-testid={`config-visibility-${key}`}
                    style={{
                      display: "inline-block",
                      padding: "1px 8px",
                      borderRadius: 999,
                      border: "1px solid #cbd5e1",
                      background: entry.visibility === "ADMIN" ? "#fef3c7" : "#e0f2fe",
                      color: "#334155",
                      fontSize: 12,
                      fontWeight: 600,
                    }}
                  >
                    {visibilityLabel(entry.visibility)}
                  </span>
                </>
              ),
            },
            {
              style: tdStyle,
              content: (
                <>
                  <span data-testid={`config-restart-${key}`}>
                    {entry.restartRequired
                      ? message(ADMIN_MSG.CONFIG_RESTART_REQUIRED)
                      : message(ADMIN_MSG.CONFIG_RESTART_NOT_REQUIRED)}
                  </span>
                  {entry.pendingRestart && (
                    <span
                      data-testid={`config-pending-${key}`}
                      style={{ display: "block", color: "#92400e", fontWeight: 600 }}
                    >
                      {message(ADMIN_MSG.CONFIG_PENDING_RESTART)}
                      {pendingRestartDetail(entry) && (
                        <span
                          data-testid={`config-pending-detail-${key}`}
                          style={{ display: "block", fontWeight: 400, fontSize: 12 }}
                        >
                          {pendingRestartDetail(entry)}
                        </span>
                      )}
                    </span>
                  )}
                  {!entry.restartRequired && (
                    <span style={{ display: "block", color: "#64748b", fontSize: 12 }}>
                      {message(ADMIN_MSG.CONFIG_LIVE_RELOAD)}
                    </span>
                  )}
                </>
              ),
            },
            { style: tdStyle, content: yesNo(entry.modifiedFromDefault) },
          ],
        };
      })}
    />
  );
}
