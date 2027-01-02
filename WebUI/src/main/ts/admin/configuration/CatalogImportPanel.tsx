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

import React, { useMemo, useState } from "react";
import type { ConfigurationCatalogImportResult } from "../../api/configcatalog";
import { message } from "../../i18n/message";
import {
  SimpleCatalogTable,
  type SimpleCatalogRow,
} from "../../components/CatalogTable";
import { ADMIN_MSG } from "../messages";
import { buttonStyle, tdStyle, thStyle } from "./configurationCatalogShared";

export interface CatalogImportPanelProps {
  importText: string;
  importError: string | null;
  importResult: ConfigurationCatalogImportResult | null;
  importPreviewing: boolean;
  importApplying: boolean;
  /** True while another configuration write (save/rollback/bulk reset) holds the write lock. */
  writeBlocked: boolean;
  importConfirming: boolean;
  importSuccess: string | null;
  /**
   * Server 409 conflict message when the apply was rejected because a key changed since the
   * preview (#9905), or {@code null} when no conflict is showing. The preview stays visible
   * while set; re-preview fetches fresh tokens.
   */
  importConflict: string | null;
  onClose: () => void;
  onTextChange: (value: string) => void;
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onPreview: () => void;
  /** Re-run the dry-run preview to fetch fresh values and concurrency tokens (#9905). */
  onRepreview: () => void;
  /** Selective apply (#9703): receives the operator-selected actionable row keys in diff order. */
  onApply: (selectedKeys: string[]) => void;
  onConfirmingChange: (confirming: boolean) => void;
}

/**
 * Redacted export import panel (#9120 JSON, #9561 .properties, #9907 CSV): paste or pick JSON,
 * .properties, or CSV text, preview the dry-run diff table,
 * then apply with explicit confirmation. Extracted from ConfigurationCatalogSection.tsx (#9562).
 */
export function CatalogImportPanel({
  importText,
  importError,
  importResult,
  importPreviewing,
  importApplying,
  writeBlocked,
  importConfirming,
  importSuccess,
  importConflict,
  onClose,
  onTextChange,
  onFileChange,
  onPreview,
  onRepreview,
  onApply,
  onConfirmingChange,
}: CatalogImportPanelProps): React.ReactElement {
  // Selective import (#9703): per-row selection + changed/issues-only filter are panel-local
  // view state; the selection is handed to onApply so the section submits exactly those keys
  // (the server re-validates the selected-only combined state). A fresh preview defaults to
  // every CHANGED row selected; INVALID rows (e.g. a cross-key pair member) are selectable so
  // an operator can try a selected-only subset the server re-checks, while UNKNOWN_KEY,
  // UNCHANGED, and SKIPPED_SECRET rows can never be written and stay unselectable.
  const [changedOnly, setChangedOnly] = useState(false);
  // Default selection is derived synchronously from the current preview result:
  // every CHANGED row starts selected. Initializing it in a post-commit effect
  // committed one intermediate frame with the diff table shown but no Apply
  // action (#9878 flake). Operator toggles are kept per result object identity,
  // so a fresh preview falls back to the derived default on the same commit.
  const defaultSelectedImportKeys = useMemo<ReadonlySet<string>>(
    () =>
      new Set(
        (importResult?.rows ?? [])
          .filter((row) => row.key && row.status === "CHANGED")
          .map((row) => row.key as string),
      ),
    [importResult],
  );
  const [manualImportSelection, setManualImportSelection] = useState<{
    result: ConfigurationCatalogImportResult | null;
    keys: ReadonlySet<string>;
  } | null>(null);
  const selectedImportKeys =
    manualImportSelection && manualImportSelection.result === importResult
      ? manualImportSelection.keys
      : defaultSelectedImportKeys;

  const importRows = importResult?.rows ?? [];
  const isSelectableImportRow = (status?: string): boolean =>
    status === "CHANGED" || status === "INVALID";
  const visibleImportRows = changedOnly
    ? importRows.filter(
        (row) =>
          row.status === "CHANGED" || row.status === "INVALID" || row.status === "UNKNOWN_KEY",
      )
    : importRows;
  const visibleChangedKeys = visibleImportRows
    .filter((row) => row.key && row.status === "CHANGED")
    .map((row) => row.key as string);
  const allVisibleChangedSelected =
    visibleChangedKeys.length > 0 &&
    visibleChangedKeys.every((key) => selectedImportKeys.has(key));
  const someVisibleChangedSelected = visibleChangedKeys.some((key) =>
    selectedImportKeys.has(key),
  );
  const selectedActionableKeys = importRows
    .filter(
      (row) => row.key && selectedImportKeys.has(row.key) && isSelectableImportRow(row.status),
    )
    .map((row) => row.key as string);

  const toggleImportSelection = (key: string, checked: boolean): void => {
    const next = new Set(selectedImportKeys);
    if (checked) {
      next.add(key);
    } else {
      next.delete(key);
    }
    setManualImportSelection({ result: importResult, keys: next });
    // A changed selection invalidates any in-flight apply confirmation (#9703): the operator
    // must re-confirm for the new Apply selected (N) count.
    onConfirmingChange(false);
  };
  const toggleSelectAllVisible = (checked: boolean): void => {
    const next = new Set(selectedImportKeys);
    for (const key of visibleChangedKeys) {
      if (checked) {
        next.add(key);
      } else {
        next.delete(key);
      }
    }
    setManualImportSelection({ result: importResult, keys: next });
    onConfirmingChange(false);
  };

  return (
    <section
      aria-labelledby="config-import-heading"
      data-testid="config-import-panel"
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
        <h3 id="config-import-heading" style={{ margin: 0 }}>
          {message(ADMIN_MSG.CONFIG_IMPORT_TITLE)}
        </h3>
        <button
          type="button"
          data-testid="config-import-close"
          style={buttonStyle}
          disabled={importPreviewing || importApplying}
          onClick={onClose}
        >
          {message(ADMIN_MSG.CONFIG_IMPORT_CLOSE)}
        </button>
      </div>
      <p style={{ color: "#475569" }}>
        {message(ADMIN_MSG.CONFIG_IMPORT_HINT)} {message(ADMIN_MSG.CONFIG_IMPORT_FORMAT_HINT)}
      </p>
      <div style={{ marginBottom: 8 }}>
        <label htmlFor="perc-config-import-file" style={{ display: "block", fontSize: 12 }}>
          {message(ADMIN_MSG.CONFIG_IMPORT_FILE_LABEL)}
        </label>
        <input
          id="perc-config-import-file"
          data-testid="config-import-file"
          type="file"
          accept=".json,.properties,.csv,application/json,text/plain,text/csv"
          onChange={(e) => void onFileChange(e)}
          disabled={importPreviewing || importApplying}
        />
      </div>
      <label htmlFor="perc-config-import-text" style={{ display: "block", fontSize: 12 }}>
        {message(ADMIN_MSG.CONFIG_IMPORT_PASTE_LABEL)}
      </label>
      <textarea
        id="perc-config-import-text"
        data-testid="config-import-textarea"
        value={importText}
        onChange={(e) => onTextChange(e.target.value)}
        placeholder={message(ADMIN_MSG.CONFIG_IMPORT_PLACEHOLDER)}
        rows={6}
        disabled={importPreviewing || importApplying}
        style={{
          width: "100%",
          boxSizing: "border-box",
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
          fontSize: 12,
          padding: 8,
          border: "1px solid #cbd5e1",
          borderRadius: 6,
        }}
      />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
        <button
          type="button"
          data-testid="config-import-preview-button"
          style={buttonStyle}
          disabled={
            importPreviewing || importApplying || writeBlocked || importText.trim() === ""
          }
          onClick={onPreview}
        >
          {importPreviewing
            ? message(ADMIN_MSG.CONFIG_IMPORT_PREVIEWING)
            : message(ADMIN_MSG.CONFIG_IMPORT_PREVIEW)}
        </button>
        {importResult &&
          importResult.dryRun &&
          selectedActionableKeys.length > 0 &&
          !importConfirming && (
            <button
              type="button"
              data-testid="config-import-apply-button"
              style={buttonStyle}
              disabled={importApplying || importPreviewing || writeBlocked}
              onClick={() => onConfirmingChange(true)}
            >
              {message(ADMIN_MSG.CONFIG_IMPORT_APPLY_SELECTED, [selectedActionableKeys.length])}
            </button>
          )}
        {importConfirming && (
          <>
            <button
              type="button"
              data-testid="config-import-confirm-button"
              style={buttonStyle}
              disabled={importApplying || writeBlocked}
              onClick={() => onApply(selectedActionableKeys)}
            >
              {importApplying
                ? message(ADMIN_MSG.CONFIG_IMPORT_APPLYING)
                : message(ADMIN_MSG.CONFIG_IMPORT_CONFIRM)}
            </button>
            <button
              type="button"
              data-testid="config-import-cancel-button"
              style={buttonStyle}
              disabled={importApplying}
              onClick={() => onConfirmingChange(false)}
            >
              {message(ADMIN_MSG.CONFIG_IMPORT_CANCEL)}
            </button>
          </>
        )}
      </div>
      {importConfirming && (
        <p data-testid="config-import-confirm-hint" style={{ color: "#92400e" }}>
          {message(ADMIN_MSG.CONFIG_IMPORT_CONFIRM_HINT)}
        </p>
      )}
      {importConflict && (
        <div
          role="alert"
          data-testid="config-import-conflict"
          style={{
            marginTop: 8,
            border: "1px solid #f59e0b",
            borderRadius: 8,
            padding: 12,
            color: "#92400e",
          }}
        >
          <p style={{ margin: "0 0 4px", fontWeight: 600 }}>
            {message(ADMIN_MSG.CONFIG_IMPORT_CONFLICT_HEADING)}
          </p>
          <p style={{ margin: "0 0 8px" }}>{importConflict}</p>
          <button
            type="button"
            data-testid="config-import-conflict-repreview"
            style={buttonStyle}
            disabled={importPreviewing || importApplying || writeBlocked}
            onClick={onRepreview}
          >
            {message(ADMIN_MSG.CONFIG_CONFLICT_REPREVIEW)}
          </button>
        </div>
      )}
      {importError && (
        <p role="alert" data-testid="config-import-error" style={{ color: "#b91c1c" }}>
          {importError}
        </p>
      )}
      {importSuccess && (
        <p role="status" data-testid="config-import-success" style={{ color: "#15803d" }}>
          {importSuccess}
        </p>
      )}
      {importResult && (
        <>
          <p data-testid="config-import-summary" style={{ color: "#334155" }}>
            {message(ADMIN_MSG.CONFIG_IMPORT_SUMMARY, [
              importResult.changedCount,
              importResult.unchangedCount,
              importResult.invalidCount,
              importResult.skippedCount,
            ])}
          </p>
          {importResult.rows.length > 0 && (
            <div style={{ marginBottom: 8 }}>
              <label htmlFor="perc-config-import-changed-only" style={{ fontSize: 12 }}>
                <input
                  id="perc-config-import-changed-only"
                  type="checkbox"
                  data-testid="config-import-changed-only"
                  checked={changedOnly}
                  disabled={importPreviewing || importApplying}
                  onChange={(e) => setChangedOnly(e.target.checked)}
                />{" "}
                {message(ADMIN_MSG.CONFIG_IMPORT_CHANGED_ONLY)}
              </label>
            </div>
          )}
          {importResult.rows.length === 0 ? (
            <p data-testid="config-import-no-rows">
              {message(ADMIN_MSG.CONFIG_IMPORT_NO_ROWS)}
            </p>
          ) : (
            <SimpleCatalogTable
              tableTestId="config-import-diff-table"
              rowTestId="config-import-row"
              columns={[
                {
                  label: (
                    <input
                      type="checkbox"
                      data-testid="config-import-select-all"
                      aria-label={message(ADMIN_MSG.CONFIG_IMPORT_SELECT_ALL_VISIBLE)}
                      checked={allVisibleChangedSelected}
                      disabled={
                        !importResult.dryRun ||
                        importPreviewing ||
                        importApplying ||
                        visibleChangedKeys.length === 0
                      }
                      ref={(el) => {
                        if (el) {
                          el.indeterminate =
                            someVisibleChangedSelected && !allVisibleChangedSelected;
                        }
                      }}
                      onChange={(e) => toggleSelectAllVisible(e.target.checked)}
                    />
                  ),
                  testId: "config-import-select-all-header",
                  ariaLabel: message(ADMIN_MSG.CONFIG_IMPORT_SELECT_ALL_VISIBLE),
                  style: thStyle,
                  scope: "col",
                },
                { label: message(ADMIN_MSG.CONFIG_IMPORT_COL_KEY), style: thStyle },
                { label: message(ADMIN_MSG.CONFIG_IMPORT_COL_SOURCE), style: thStyle },
                { label: message(ADMIN_MSG.CONFIG_IMPORT_COL_CURRENT), style: thStyle },
                { label: message(ADMIN_MSG.CONFIG_IMPORT_COL_PROPOSED), style: thStyle },
                { label: message(ADMIN_MSG.CONFIG_IMPORT_COL_STATUS), style: thStyle },
                { label: message(ADMIN_MSG.CONFIG_IMPORT_COL_RESTART), style: thStyle },
                { label: message(ADMIN_MSG.CONFIG_IMPORT_COL_ERROR), style: thStyle },
              ]}
              rows={visibleImportRows.map((row, index): SimpleCatalogRow => {
                const key = row.key ?? `row-${index}`;
                const selectable =
                  Boolean(row.key) && importResult.dryRun && isSelectableImportRow(row.status);
                return {
                  key: `${key}-${index}`,
                  testId: `config-import-row-${key}`,
                  cells: [
                    {
                      style: tdStyle,
                      content: (
                        <input
                          type="checkbox"
                          data-testid={`config-import-select-${key}`}
                          aria-label={message(ADMIN_MSG.CONFIG_IMPORT_SELECT_KEY, [key])}
                          checked={selectable && selectedImportKeys.has(key)}
                          disabled={
                            !selectable || importPreviewing || importApplying || writeBlocked
                          }
                          onChange={(e) => toggleImportSelection(key, e.target.checked)}
                        />
                      ),
                    },
                    { content: row.key ?? "", style: tdStyle },
                    { content: row.sourceFile ?? "", style: tdStyle },
                    {
                      content: row.currentValue ?? message(ADMIN_MSG.CONFIG_NOT_SET),
                      style: tdStyle,
                      testId: `config-import-current-${key}`,
                    },
                    {
                      content: row.proposedValue ?? message(ADMIN_MSG.CONFIG_NOT_SET),
                      style: tdStyle,
                      testId: `config-import-proposed-${key}`,
                    },
                    {
                      content: row.status ?? "",
                      style: tdStyle,
                      testId: `config-import-status-${key}`,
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
                      testId: `config-import-validation-${key}`,
                    },
                  ],
                };
              })}
            />
          )}
          {importResult.backupFileNames.length > 0 && (
            <p data-testid="config-import-backups" style={{ color: "#475569", fontSize: 12 }}>
              {message(ADMIN_MSG.CONFIG_IMPORT_BACKUPS, [
                importResult.backupFileNames.join(", "),
              ])}
            </p>
          )}
        </>
      )}
    </section>
  );
}
