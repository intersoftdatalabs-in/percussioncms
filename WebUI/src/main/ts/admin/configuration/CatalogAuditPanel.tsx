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
import type {
  ConfigurationCatalogAuditEntry,
  ConfigurationCatalogAuditExportFormat,
  ConfigurationCatalogAuditPage,
  ConfigurationCatalogAuditStats,
} from "../../api/configcatalog";
import { message } from "../../i18n/message";
import {
  SimpleCatalogTable,
  type SimpleCatalogRow,
} from "../../components/CatalogTable";
import { ADMIN_MSG } from "../messages";
import {
  AUDIT_ACTION_OPTIONS,
  AUDIT_PAGE_SIZE,
  buttonStyle,
  inputStyle,
  tdStyle,
  thStyle,
} from "./configurationCatalogShared";

export interface CatalogAuditPanelProps {
  auditKeyFilter: string;
  auditActorFilter: string;
  auditActionFilter: string;
  auditSourceFilter: string;
  auditSinceFilter: string;
  auditUntilFilter: string;
  sourceFileOptions: string[];
  auditEntries: ConfigurationCatalogAuditEntry[];
  auditPage: ConfigurationCatalogAuditPage | null;
  auditStats: ConfigurationCatalogAuditStats | null;
  auditOffset: number;
  auditLoading: boolean;
  auditError: string | null;
  auditExportingFormat: ConfigurationCatalogAuditExportFormat | null;
  auditExportError: string | null;
  auditExportSuccess: string | null;
  onClose: () => void;
  onKeyFilterChange: (value: string) => void;
  onActorFilterChange: (value: string) => void;
  onActionFilterChange: (value: string) => void;
  onSourceFilterChange: (value: string) => void;
  onSinceFilterChange: (value: string) => void;
  onUntilFilterChange: (value: string) => void;
  onApplyFilters: () => void;
  onClearFilters: () => void;
  onExport: (format: ConfigurationCatalogAuditExportFormat) => void;
  onPrevPage: () => void;
  onNextPage: () => void;
}

/**
 * Durable change-audit drawer (#9190/#9269): server-side filters (draft inputs + explicit
 * Apply), masked before/after table, pagination over the applied snapshot, and CSV/JSON
 * export. Extracted from ConfigurationCatalogSection.tsx (#9562).
 */
export function CatalogAuditPanel({
  auditKeyFilter,
  auditActorFilter,
  auditActionFilter,
  auditSourceFilter,
  auditSinceFilter,
  auditUntilFilter,
  sourceFileOptions,
  auditEntries,
  auditPage,
  auditStats,
  auditOffset,
  auditLoading,
  auditError,
  auditExportingFormat,
  auditExportError,
  auditExportSuccess,
  onClose,
  onKeyFilterChange,
  onActorFilterChange,
  onActionFilterChange,
  onSourceFilterChange,
  onSinceFilterChange,
  onUntilFilterChange,
  onApplyFilters,
  onClearFilters,
  onExport,
  onPrevPage,
  onNextPage,
}: CatalogAuditPanelProps): React.ReactElement {
  return (
    <section
      aria-labelledby="config-audit-heading"
      data-testid="config-audit-panel"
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
        <h3 id="config-audit-heading" style={{ margin: 0 }}>
          {message(ADMIN_MSG.CONFIG_AUDIT_TITLE)}
        </h3>
        <button
          type="button"
          data-testid="config-audit-close"
          style={buttonStyle}
          disabled={auditLoading}
          onClick={onClose}
        >
          {message(ADMIN_MSG.CONFIG_AUDIT_CLOSE)}
        </button>
      </div>
      <p style={{ color: "#475569" }}>{message(ADMIN_MSG.CONFIG_AUDIT_HINT)}</p>
      {auditStats && (
        <div data-testid="config-audit-retention" style={{ marginBottom: 8 }}>
          <p role="status" style={{ color: "#475569", margin: "0 0 4px" }}>
            {message(ADMIN_MSG.CONFIG_AUDIT_RETENTION_SUMMARY, [
              auditStats.retainedCount,
              auditStats.maxEntries,
              auditStats.oldestTimestamp ?? message(ADMIN_MSG.CONFIG_NOT_SET),
              auditStats.newestTimestamp ?? message(ADMIN_MSG.CONFIG_NOT_SET),
            ])}
          </p>
          {auditStats.pruningOccurred && (
            <p
              role="status"
              data-testid="config-audit-retention-pruned"
              style={{ color: "#b45309", margin: 0 }}
            >
              {message(ADMIN_MSG.CONFIG_AUDIT_RETENTION_PRUNED, [
                auditStats.prunedCount,
                auditStats.rotatedCount,
              ])}
            </p>
          )}
        </div>
      )}
      <form
        data-testid="config-audit-filters"
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 8,
          alignItems: "end",
          marginBottom: 8,
        }}
        onSubmit={(e) => {
          e.preventDefault();
          // Apply: promote the draft inputs to the applied snapshot and
          // restart pagination at offset 0 for the new filter set (#9215).
          onApplyFilters();
        }}
      >
        <div>
          <label htmlFor="perc-config-audit-key" style={{ display: "block", fontSize: 12 }}>
            {message(ADMIN_MSG.CONFIG_AUDIT_KEY_LABEL)}
          </label>
          <input
            id="perc-config-audit-key"
            data-testid="config-audit-filter-key"
            style={inputStyle}
            value={auditKeyFilter}
            onChange={(e) => onKeyFilterChange(e.target.value)}
            autoComplete="off"
            disabled={auditLoading}
          />
        </div>
        <div>
          <label htmlFor="perc-config-audit-actor" style={{ display: "block", fontSize: 12 }}>
            {message(ADMIN_MSG.CONFIG_AUDIT_ACTOR_LABEL)}
          </label>
          <input
            id="perc-config-audit-actor"
            data-testid="config-audit-filter-actor"
            style={inputStyle}
            value={auditActorFilter}
            onChange={(e) => onActorFilterChange(e.target.value)}
            autoComplete="off"
            disabled={auditLoading}
          />
        </div>
        <div>
          <label htmlFor="perc-config-audit-action" style={{ display: "block", fontSize: 12 }}>
            {message(ADMIN_MSG.CONFIG_AUDIT_COL_ACTION)}
          </label>
          <select
            id="perc-config-audit-action"
            data-testid="config-audit-filter-action"
            style={inputStyle}
            value={auditActionFilter}
            onChange={(e) => onActionFilterChange(e.target.value)}
            disabled={auditLoading}
          >
            <option value="">{message(ADMIN_MSG.CONFIG_AUDIT_ACTION_ALL)}</option>
            {AUDIT_ACTION_OPTIONS.map((action) => (
              <option key={action} value={action}>
                {action}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="perc-config-audit-source" style={{ display: "block", fontSize: 12 }}>
            {message(ADMIN_MSG.CONFIG_AUDIT_SOURCE_LABEL)}
          </label>
          <select
            id="perc-config-audit-source"
            data-testid="config-audit-filter-source"
            style={inputStyle}
            value={auditSourceFilter}
            onChange={(e) => onSourceFilterChange(e.target.value)}
            disabled={auditLoading}
          >
            <option value="">{message(ADMIN_MSG.CONFIG_SOURCE_ALL)}</option>
            {sourceFileOptions.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="perc-config-audit-since" style={{ display: "block", fontSize: 12 }}>
            {message(ADMIN_MSG.CONFIG_AUDIT_SINCE_LABEL)}
          </label>
          <input
            id="perc-config-audit-since"
            data-testid="config-audit-filter-since"
            style={inputStyle}
            value={auditSinceFilter}
            onChange={(e) => onSinceFilterChange(e.target.value)}
            placeholder={message(ADMIN_MSG.CONFIG_AUDIT_SINCE_PLACEHOLDER)}
            autoComplete="off"
            disabled={auditLoading}
          />
        </div>
        <div>
          <label htmlFor="perc-config-audit-until" style={{ display: "block", fontSize: 12 }}>
            {message(ADMIN_MSG.CONFIG_AUDIT_UNTIL_LABEL)}
          </label>
          <input
            id="perc-config-audit-until"
            data-testid="config-audit-filter-until"
            style={inputStyle}
            value={auditUntilFilter}
            onChange={(e) => onUntilFilterChange(e.target.value)}
            placeholder={message(ADMIN_MSG.CONFIG_AUDIT_UNTIL_PLACEHOLDER)}
            autoComplete="off"
            disabled={auditLoading}
          />
        </div>
        <button
          type="submit"
          data-testid="config-audit-apply"
          style={buttonStyle}
          disabled={auditLoading}
        >
          {message(ADMIN_MSG.CONFIG_AUDIT_APPLY)}
        </button>
        <button
          type="button"
          data-testid="config-audit-clear-filters"
          style={buttonStyle}
          disabled={auditLoading}
          onClick={onClearFilters}
        >
          {message(ADMIN_MSG.CONFIG_AUDIT_CLEAR_FILTERS)}
        </button>
      </form>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
        <button
          type="button"
          data-testid="config-audit-export-csv"
          style={buttonStyle}
          disabled={auditLoading || auditExportingFormat !== null}
          onClick={() => void onExport("csv")}
        >
          {auditExportingFormat === "csv"
            ? message(ADMIN_MSG.CONFIG_EXPORTING)
            : message(ADMIN_MSG.CONFIG_AUDIT_EXPORT_CSV)}
        </button>
        <button
          type="button"
          data-testid="config-audit-export-json"
          style={buttonStyle}
          disabled={auditLoading || auditExportingFormat !== null}
          onClick={() => void onExport("json")}
        >
          {auditExportingFormat === "json"
            ? message(ADMIN_MSG.CONFIG_EXPORTING)
            : message(ADMIN_MSG.CONFIG_AUDIT_EXPORT_JSON)}
        </button>
      </div>
      {auditExportError && (
        <p role="alert" data-testid="config-audit-export-error" style={{ color: "#b91c1c" }}>
          {auditExportError}
        </p>
      )}
      {auditExportSuccess && (
        <p role="status" data-testid="config-audit-export-success" style={{ color: "#15803d" }}>
          {auditExportSuccess}
        </p>
      )}
      {auditLoading && (
        <p data-testid="config-audit-loading" style={{ color: "#475569" }}>
          {message(ADMIN_MSG.CONFIG_AUDIT_LOADING)}
        </p>
      )}
      {auditError && (
        <p role="alert" data-testid="config-audit-error" style={{ color: "#b91c1c" }}>
          {auditError}
        </p>
      )}
      {!auditLoading && !auditError && auditEntries.length === 0 && (
        <p data-testid="config-audit-empty" style={{ color: "#475569" }}>
          {message(ADMIN_MSG.CONFIG_AUDIT_EMPTY)}
        </p>
      )}
      {!auditError && auditEntries.length > 0 && (
        <SimpleCatalogTable
          tableTestId="config-audit-table"
          rowTestId="config-audit-row"
          columns={[
            { label: message(ADMIN_MSG.CONFIG_AUDIT_COL_TIMESTAMP), style: thStyle },
            { label: message(ADMIN_MSG.CONFIG_AUDIT_COL_KEY), style: thStyle },
            { label: message(ADMIN_MSG.CONFIG_AUDIT_COL_ACTION), style: thStyle },
            { label: message(ADMIN_MSG.CONFIG_AUDIT_COL_ACTOR), style: thStyle },
            { label: message(ADMIN_MSG.CONFIG_AUDIT_COL_SOURCE), style: thStyle },
            { label: message(ADMIN_MSG.CONFIG_AUDIT_COL_BEFORE), style: thStyle },
            { label: message(ADMIN_MSG.CONFIG_AUDIT_COL_AFTER), style: thStyle },
            { label: message(ADMIN_MSG.CONFIG_AUDIT_COL_BACKUP), style: thStyle },
          ]}
          rows={auditEntries.map((entry, index): SimpleCatalogRow => {
            const rowId = `${entry.key ?? "audit"}-${index}`;
            return {
              key: `${rowId}-${entry.timestamp ?? ""}`,
              testId: `config-audit-row-${rowId}`,
              cells: [
                { style: tdStyle, content: entry.timestamp ?? "" },
                { style: tdStyle, content: entry.key ?? "" },
                { style: tdStyle, content: entry.action ?? "" },
                { style: tdStyle, content: entry.actor ?? "" },
                { style: tdStyle, content: entry.sourceFile ?? "" },
                {
                  style: tdStyle,
                  testId: `config-audit-before-${rowId}`,
                  content: entry.oldValueMasked ?? message(ADMIN_MSG.CONFIG_NOT_SET),
                },
                {
                  style: tdStyle,
                  testId: `config-audit-after-${rowId}`,
                  content: entry.newValueMasked ?? message(ADMIN_MSG.CONFIG_NOT_SET),
                },
                { style: tdStyle, content: entry.backupFileName ?? "" },
              ],
            };
          })}
        />
      )}
      {auditPage && !auditError && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
          <button
            type="button"
            data-testid="config-audit-prev"
            style={buttonStyle}
            disabled={auditLoading || auditOffset <= 0}
            onClick={onPrevPage}
          >
            {message(ADMIN_MSG.CONFIG_AUDIT_PREV)}
          </button>
          <span data-testid="config-audit-summary" style={{ color: "#475569", fontSize: 12 }}>
            {message(ADMIN_MSG.CONFIG_AUDIT_SUMMARY, [
              auditEntries.length > 0 ? auditOffset + 1 : 0,
              auditEntries.length > 0 ? auditOffset + auditEntries.length : 0,
              auditPage.total,
            ])}
          </span>
          <button
            type="button"
            data-testid="config-audit-next"
            style={buttonStyle}
            disabled={
              auditLoading ||
              auditPage == null ||
              auditOffset + AUDIT_PAGE_SIZE >= auditPage.total
            }
            onClick={onNextPage}
          >
            {message(ADMIN_MSG.CONFIG_AUDIT_NEXT)}
          </button>
        </div>
      )}
    </section>
  );
}
