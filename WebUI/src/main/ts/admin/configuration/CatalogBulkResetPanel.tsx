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
import type { ConfigurationCatalogBulkResetResult } from "../../api/configcatalog";
import { message } from "../../i18n/message";
import {
  SimpleCatalogTable,
  type SimpleCatalogRow,
} from "../../components/CatalogTable";
import { ADMIN_MSG } from "../messages";
import { buttonStyle, tdStyle, thStyle } from "./configurationCatalogShared";

export interface CatalogBulkResetPanelProps {
  bulkResetKeys: string[];
  result: ConfigurationCatalogBulkResetResult | null;
  loading: boolean;
  applying: boolean;
  /** True while any competing detail write/load holds the shared write lock. */
  writeBlocked: boolean;
  error: string | null;
  success: string | null;
  /**
   * Server 409 conflict message when the apply was rejected because a key changed since the
   * preview (#9905), or {@code null} when no conflict is showing. The preview stays visible
   * while set; re-preview fetches fresh tokens.
   */
  conflict: string | null;
  onClose: () => void;
  onApply: () => void;
  /** Re-run the dry-run preview to fetch fresh values and concurrency tokens (#9905). */
  onRepreview: () => void;
}

/**
 * Bulk reset dry-run preview and explicit apply panel (#9655, child of #9029). Shows the exact
 * current-to-default diff per selected key before applying; any invalid/unknown/read-only row
 * blocks the apply. The apply path asks for in-app confirmation via {@code useAdminDialogs}
 * owned by {@code ConfigurationCatalogSection} (never a native browser confirm).
 */
export function CatalogBulkResetPanel({
  bulkResetKeys,
  result,
  loading,
  applying,
  writeBlocked,
  error,
  success,
  conflict,
  onClose,
  onApply,
  onRepreview,
}: CatalogBulkResetPanelProps): React.ReactElement {
  const canApply =
    result != null &&
    result.dryRun &&
    result.changedCount > 0 &&
    result.invalidCount === 0 &&
    !applying &&
    !writeBlocked;

  return (
    <section
      aria-labelledby="config-bulk-reset-heading"
      data-testid="config-bulk-reset-panel"
      style={{
        marginBottom: 12,
        border: "1px solid #e2e8f0",
        borderRadius: 8,
        padding: 12,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <h3 id="config-bulk-reset-heading" style={{ margin: 0 }}>
          {message(ADMIN_MSG.CONFIG_BULK_RESET_TITLE)} ({bulkResetKeys.length})
        </h3>
        <button
          type="button"
          data-testid="config-bulk-reset-close"
          style={buttonStyle}
          disabled={loading || applying}
          onClick={onClose}
        >
          {message(ADMIN_MSG.CONFIG_BULK_RESET_CLOSE)}
        </button>
      </div>
      <p style={{ color: "#475569" }}>{message(ADMIN_MSG.CONFIG_BULK_RESET_HINT)}</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
        <button
          type="button"
          data-testid="config-bulk-reset-apply-button"
          style={buttonStyle}
          disabled={!canApply}
          onClick={onApply}
        >
          {applying
            ? message(ADMIN_MSG.CONFIG_BULK_RESET_APPLYING)
            : message(ADMIN_MSG.CONFIG_BULK_RESET_APPLY)}
        </button>
      </div>
      {loading && (
        <p data-testid="config-bulk-reset-loading" style={{ color: "#475569" }}>
          {message(ADMIN_MSG.CONFIG_BULK_RESET_LOADING)}
        </p>
      )}
      {conflict && (
        <div
          role="alert"
          data-testid="config-bulk-reset-conflict"
          style={{
            marginBottom: 8,
            border: "1px solid #f59e0b",
            borderRadius: 8,
            padding: 12,
            color: "#92400e",
          }}
        >
          <p style={{ margin: "0 0 4px", fontWeight: 600 }}>
            {message(ADMIN_MSG.CONFIG_BULK_RESET_CONFLICT_HEADING)}
          </p>
          <p style={{ margin: "0 0 8px" }}>{conflict}</p>
          <button
            type="button"
            data-testid="config-bulk-reset-conflict-repreview"
            style={buttonStyle}
            disabled={loading || applying || writeBlocked}
            onClick={onRepreview}
          >
            {message(ADMIN_MSG.CONFIG_CONFLICT_REPREVIEW)}
          </button>
        </div>
      )}
      {error && (
        <p role="alert" data-testid="config-bulk-reset-error" style={{ color: "#b91c1c" }}>
          {error}
        </p>
      )}
      {success && (
        <p role="status" data-testid="config-bulk-reset-success" style={{ color: "#15803d" }}>
          {success}
        </p>
      )}
      {result && (
        <>
          <p data-testid="config-bulk-reset-summary" style={{ color: "#334155" }}>
            {message(ADMIN_MSG.CONFIG_BULK_RESET_SUMMARY, [
              String(result.changedCount),
              String(result.unchangedCount),
              String(result.invalidCount),
            ])}
          </p>
          {result.invalidCount > 0 && (
            <p
              role="alert"
              data-testid="config-bulk-reset-blocked"
              style={{ color: "#92400e" }}
            >
              {message(ADMIN_MSG.CONFIG_BULK_RESET_BLOCKED)}
            </p>
          )}
          <SimpleCatalogTable
            tableTestId="config-bulk-reset-table"
            rowTestId="config-bulk-reset-row"
            columns={[
              { label: message(ADMIN_MSG.CONFIG_IMPORT_COL_KEY), style: thStyle },
              { label: message(ADMIN_MSG.CONFIG_IMPORT_COL_SOURCE), style: thStyle },
              { label: message(ADMIN_MSG.CONFIG_IMPORT_COL_CURRENT), style: thStyle },
              { label: message(ADMIN_MSG.CONFIG_FIELD_DEFAULT), style: thStyle },
              { label: message(ADMIN_MSG.CONFIG_IMPORT_COL_STATUS), style: thStyle },
              { label: message(ADMIN_MSG.CONFIG_IMPORT_COL_RESTART), style: thStyle },
              { label: message(ADMIN_MSG.CONFIG_IMPORT_COL_ERROR), style: thStyle },
            ]}
            rows={result.rows.map((row, index): SimpleCatalogRow => {
              const key = row.key ?? `row-${index}`;
              return {
                key: `${key}-${index}`,
                testId: `config-bulk-reset-row-${key}`,
                cells: [
                  { content: row.key ?? "", style: tdStyle },
                  { content: row.sourceFile ?? "", style: tdStyle },
                  {
                    content: row.currentValue ?? message(ADMIN_MSG.CONFIG_NOT_SET),
                    style: tdStyle,
                    testId: `config-bulk-reset-current-${key}`,
                  },
                  {
                    content: row.defaultValue ?? message(ADMIN_MSG.CONFIG_NOT_SET),
                    style: tdStyle,
                    testId: `config-bulk-reset-default-${key}`,
                  },
                  {
                    content: row.status ?? "",
                    style: tdStyle,
                    testId: `config-bulk-reset-status-${key}`,
                  },
                  {
                    content: row.restartRequired
                      ? message(ADMIN_MSG.CONFIG_RESTART_REQUIRED)
                      : message(ADMIN_MSG.CONFIG_RESTART_NOT_REQUIRED),
                    style: tdStyle,
                  },
                  {
                    content: row.validationError ?? "",
                    style: tdStyle,
                    testId: `config-bulk-reset-validation-${key}`,
                  },
                ],
              };
            })}
          />
          {result.backupFileNames.length > 0 && (
            <p data-testid="config-bulk-reset-backups" style={{ color: "#475569", fontSize: 12 }}>
              {message(ADMIN_MSG.CONFIG_IMPORT_BACKUPS, [result.backupFileNames.join(", ")])}
            </p>
          )}
        </>
      )}
    </section>
  );
}
