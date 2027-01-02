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
  ConfigurationCatalogExportFormat,
  ConfigurationCatalogFacets,
} from "../../api/configcatalog";
import { message } from "../../i18n/message";
import { ADMIN_MSG } from "../messages";
import {
  buttonStyle,
  inputStyle,
  VISIBILITY_OPTIONS,
  visibilityLabel,
  type AccessFilter,
} from "./configurationCatalogShared";

export interface CatalogFilterBarProps {
  query: string;
  category: string;
  sourceFile: string;
  visibility: string;
  modifiedOnly: boolean;
  accessFilter: AccessFilter;
  pendingRestartOnly: boolean;
  /** Live in-memory vs on-disk drift filter (#9838): server-side `driftedOnly=true`. */
  driftedOnly: boolean;
  /** Secret-only facet toggle (#9908): server-side `secret=true`. */
  secretOnly: boolean;
  /** Restart-required facet toggle (#9908): server-side `restartRequired=true`. */
  restartRequiredOnly: boolean;
  /** Exact data-type facet (#9908): server-side `type=`; empty = all types. */
  dataType: string;
  facets: ConfigurationCatalogFacets | null;
  categoryOptions: string[];
  sourceFileOptions: string[];
  dataTypeOptions: string[];
  loading: boolean;
  exporting: boolean;
  selectedCount: number;
  bulkResetOpen: boolean;
  bulkResetBusy: boolean;
  exportFormat: ConfigurationCatalogExportFormat;
  /** Caller is read-only (Designer, facets.canEdit=false, #9653): hide Admin-only actions. */
  readOnly?: boolean;
  importOpen: boolean;
  auditOpen: boolean;
  importButtonRef: React.RefObject<HTMLButtonElement | null>;
  auditButtonRef: React.RefObject<HTMLButtonElement | null>;
  bulkResetButtonRef: React.RefObject<HTMLButtonElement | null>;
  onQueryChange: (value: string) => void;
  onCategoryChange: (value: string) => void;
  onSourceFileChange: (value: string) => void;
  onVisibilityChange: (value: string) => void;
  onModifiedOnlyChange: (value: boolean) => void;
  onAccessFilterChange: (value: AccessFilter) => void;
  onPendingRestartOnlyChange: (value: boolean) => void;
  onDriftedOnlyChange: (value: boolean) => void;
  onSecretOnlyChange: (value: boolean) => void;
  onRestartRequiredOnlyChange: (value: boolean) => void;
  onDataTypeChange: (value: string) => void;
  onClearFilters: () => void;
  onSearchSubmit: () => void;
  onExportFormatChange: (value: ConfigurationCatalogExportFormat) => void;
  onExport: () => void;
  onOpenBulkReset: () => void;
  onToggleImport: () => void;
  onToggleAudit: () => void;
}

/** Pill style for the Show (All/Writable/Read-only) group (#9358): pressed pill is tinted. */
function pillStyleFor(pressed: boolean): React.CSSProperties {
  return {
    ...buttonStyle,
    borderRadius: 999,
    background: pressed ? "#e0f2fe" : "#ffffff",
    fontWeight: pressed ? 600 : 400,
  };
}

/**
 * Browse filters and toolbar actions for the Configuration Catalog (#9029): search, category,
 * source file, visibility, modified-only, Show access pills, pending-restart-only, Clear
 * filters, Refresh, Export, Import, and Audit triggers. The import/audit trigger refs let the
 * section restore focus to the invoking button when a panel is dismissed with Escape.
 */
export function CatalogFilterBar({
  query,
  category,
  sourceFile,
  visibility,
  modifiedOnly,
  accessFilter,
  pendingRestartOnly,
  driftedOnly,
  secretOnly,
  restartRequiredOnly,
  dataType,
  facets,
  categoryOptions,
  sourceFileOptions,
  dataTypeOptions,
  loading,
  exporting,
  selectedCount,
  bulkResetOpen,
  bulkResetBusy,
  exportFormat,
  readOnly = false,
  importOpen,
  auditOpen,
  importButtonRef,
  auditButtonRef,
  bulkResetButtonRef,
  onQueryChange,
  onCategoryChange,
  onSourceFileChange,
  onVisibilityChange,
  onModifiedOnlyChange,
  onAccessFilterChange,
  onPendingRestartOnlyChange,
  onDriftedOnlyChange,
  onSecretOnlyChange,
  onRestartRequiredOnlyChange,
  onDataTypeChange,
  onClearFilters,
  onSearchSubmit,
  onExportFormatChange,
  onExport,
  onOpenBulkReset,
  onToggleImport,
  onToggleAudit,
}: CatalogFilterBarProps): React.ReactElement {
  // Role-aware read-only mode (#9653): Designer callers cannot request ADMIN-visibility rows.
  const visibilityOptions = VISIBILITY_OPTIONS.filter(
    (v) => Boolean(v) && !(readOnly && v === "ADMIN"),
  );
  return (
    <form
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: 8,
        alignItems: "end",
        marginBottom: 12,
      }}
      onSubmit={(e) => {
        e.preventDefault();
        onSearchSubmit();
      }}
    >
      <div>
        <label htmlFor="perc-config-search" style={{ display: "block", fontSize: 12 }}>
          {message(ADMIN_MSG.CONFIG_SEARCH_LABEL)}
        </label>
        <input
          id="perc-config-search"
          data-testid="config-search-input"
          style={{ ...inputStyle, minWidth: 260 }}
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={message(ADMIN_MSG.CONFIG_SEARCH_PLACEHOLDER)}
          autoComplete="off"
        />
      </div>
      <div>
        <label htmlFor="perc-config-category" style={{ display: "block", fontSize: 12 }}>
          {message(ADMIN_MSG.CONFIG_CATEGORY_LABEL)}
        </label>
        <select
          id="perc-config-category"
          data-testid="config-category-filter"
          style={inputStyle}
          value={category}
          onChange={(e) => onCategoryChange(e.target.value)}
        >
          <option value="">{message(ADMIN_MSG.CONFIG_CATEGORY_ALL)}</option>
          {categoryOptions.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="perc-config-source" style={{ display: "block", fontSize: 12 }}>
          {message(ADMIN_MSG.CONFIG_SOURCE_LABEL)}
        </label>
        <select
          id="perc-config-source"
          data-testid="config-source-filter"
          style={inputStyle}
          value={sourceFile}
          onChange={(e) => onSourceFileChange(e.target.value)}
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
        <label htmlFor="perc-config-visibility" style={{ display: "block", fontSize: 12 }}>
          {message(ADMIN_MSG.CONFIG_VISIBILITY_LABEL)}
        </label>
        <select
          id="perc-config-visibility"
          data-testid="config-visibility-filter"
          style={inputStyle}
          value={visibility}
          onChange={(e) => onVisibilityChange(e.target.value)}
        >
          <option value="">{message(ADMIN_MSG.CONFIG_VISIBILITY_ALL)}</option>
          {visibilityOptions.map((v) => (
            <option key={v} value={v}>
              {visibilityLabel(v)}
            </option>
          ))}
        </select>
      </div>
      <label
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          fontSize: 13,
          color: "#475569",
          paddingBottom: 6,
        }}
      >
        <input
          type="checkbox"
          data-testid="config-modified-only"
          checked={modifiedOnly}
          onChange={(e) => onModifiedOnlyChange(e.target.checked)}
        />
        {message(ADMIN_MSG.CONFIG_MODIFIED_ONLY)}
        {facets ? ` (${facets.modifiedCount})` : ""}
      </label>
      <div
        role="group"
        aria-label={message(ADMIN_MSG.CONFIG_SHOW_LABEL)}
        data-testid="config-access-filter"
        style={{ display: "flex", alignItems: "center", gap: 6, paddingBottom: 6 }}
      >
        <span style={{ fontSize: 13, color: "#475569" }}>
          {message(ADMIN_MSG.CONFIG_SHOW_LABEL)}
        </span>
        <button
          type="button"
          data-testid="config-access-all"
          aria-pressed={accessFilter === "all"}
          style={pillStyleFor(accessFilter === "all")}
          onClick={() => onAccessFilterChange("all")}
        >
          {message(ADMIN_MSG.CONFIG_ACCESS_ALL)}
          {facets ? ` (${facets.total})` : ""}
        </button>
        <button
          type="button"
          data-testid="config-access-writable"
          aria-pressed={accessFilter === "writable"}
          style={pillStyleFor(accessFilter === "writable")}
          onClick={() => onAccessFilterChange("writable")}
        >
          {message(ADMIN_MSG.CONFIG_ACCESS_WRITABLE)}
          {facets ? ` (${facets.writableCount})` : ""}
        </button>
        <button
          type="button"
          data-testid="config-access-readonly"
          aria-pressed={accessFilter === "readonly"}
          style={pillStyleFor(accessFilter === "readonly")}
          onClick={() => onAccessFilterChange("readonly")}
        >
          {message(ADMIN_MSG.CONFIG_READ_ONLY)}
          {facets ? ` (${facets.readOnlyCount})` : ""}
        </button>
      </div>
      <label
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          fontSize: 13,
          color: "#475569",
          paddingBottom: 6,
        }}
      >
        <input
          type="checkbox"
          data-testid="config-pending-restart-only"
          checked={pendingRestartOnly}
          onChange={(e) => onPendingRestartOnlyChange(e.target.checked)}
        />
        {message(ADMIN_MSG.CONFIG_PENDING_RESTART_ONLY)}
        {facets ? ` (${facets.pendingRestartCount})` : ""}
      </label>
      {/* Live in-memory vs on-disk drift filter (#9838): server-side `driftedOnly=true`,
          count from facets.inMemoryDriftCount (server.properties entries whose running value
          differs from the file on disk). */}
      <label
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          fontSize: 13,
          color: "#475569",
          paddingBottom: 6,
        }}
      >
        <input
          type="checkbox"
          data-testid="config-drifted-only"
          checked={driftedOnly}
          onChange={(e) => onDriftedOnlyChange(e.target.checked)}
        />
        {message(ADMIN_MSG.CONFIG_DRIFTED_ONLY)}
        {facets ? ` (${facets.inMemoryDriftCount ?? 0})` : ""}
      </label>
      {/* Facet filters (#9908): secret / restart-required toggles (counts from facets) and the
          data-type dropdown (options from facets.types). All three are short server query
          params (`secret=true`, `restartRequired=true`, `type=<token>`). */}
      <label
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          fontSize: 13,
          color: "#475569",
          paddingBottom: 6,
        }}
      >
        <input
          type="checkbox"
          data-testid="config-secret-only"
          checked={secretOnly}
          onChange={(e) => onSecretOnlyChange(e.target.checked)}
        />
        {message(ADMIN_MSG.CONFIG_SECRET_ONLY)}
        {facets ? ` (${facets.secretCount ?? 0})` : ""}
      </label>
      <label
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          fontSize: 13,
          color: "#475569",
          paddingBottom: 6,
        }}
      >
        <input
          type="checkbox"
          data-testid="config-restart-required-only"
          checked={restartRequiredOnly}
          onChange={(e) => onRestartRequiredOnlyChange(e.target.checked)}
        />
        {message(ADMIN_MSG.CONFIG_RESTART_REQUIRED_ONLY)}
        {facets ? ` (${facets.restartRequiredCount ?? 0})` : ""}
      </label>
      <div>
        <label htmlFor="perc-config-data-type" style={{ display: "block", fontSize: 12 }}>
          {message(ADMIN_MSG.CONFIG_DATA_TYPE_LABEL)}
        </label>
        <select
          id="perc-config-data-type"
          data-testid="config-type-filter"
          style={inputStyle}
          value={dataType}
          onChange={(e) => onDataTypeChange(e.target.value)}
        >
          <option value="">{message(ADMIN_MSG.CONFIG_DATA_TYPE_ALL)}</option>
          {(dataType && !dataTypeOptions.includes(dataType)
            ? [dataType, ...dataTypeOptions]
            : dataTypeOptions
          ).map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>
      <button
        type="button"
        data-testid="config-clear-filters"
        style={buttonStyle}
        onClick={onClearFilters}
      >
        {message(ADMIN_MSG.CONFIG_CLEAR_FILTERS)}
      </button>
      <button
        type="submit"
        data-testid="config-refresh"
        style={buttonStyle}
        disabled={loading}
      >
        {message(ADMIN_MSG.CONFIG_REFRESH)}
      </button>
      {/* Bulk reset is Admin-only (#9655): hidden for read-only Designer callers (#9653),
          mirroring the Import/Audit buttons below. */}
      {!readOnly && (
        <button
          type="button"
          data-testid="config-bulk-reset-button"
          ref={bulkResetButtonRef}
          style={buttonStyle}
          aria-expanded={bulkResetOpen}
          disabled={selectedCount === 0 || bulkResetBusy}
          onClick={onOpenBulkReset}
        >
          {message(ADMIN_MSG.CONFIG_BULK_RESET_SELECTED, [String(selectedCount)])}
        </button>
      )}
      <div>
        <label htmlFor="perc-config-export-format" style={{ display: "block", fontSize: 12 }}>
          {message(ADMIN_MSG.CONFIG_EXPORT_FORMAT_LABEL)}
        </label>
        <select
          id="perc-config-export-format"
          data-testid="config-export-format"
          style={inputStyle}
          value={exportFormat}
          disabled={exporting}
          onChange={(e) =>
            onExportFormatChange(e.target.value as ConfigurationCatalogExportFormat)
          }
        >
          <option value="json">JSON</option>
          <option value="csv">CSV</option>
          <option value="properties">.properties</option>
        </select>
      </div>
      <button
        type="button"
        data-testid="config-export-button"
        style={buttonStyle}
        disabled={exporting}
        onClick={onExport}
      >
        {exporting
          ? message(ADMIN_MSG.CONFIG_EXPORTING)
          : exportFormat === "csv"
            ? message(ADMIN_MSG.CONFIG_EXPORT_CSV)
            : exportFormat === "properties"
              ? message(ADMIN_MSG.CONFIG_EXPORT_PROPERTIES)
              : message(ADMIN_MSG.CONFIG_EXPORT)}
      </button>
      {!readOnly && (
        <button
          type="button"
          data-testid="config-import-button"
          ref={importButtonRef}
          style={buttonStyle}
          aria-expanded={importOpen}
          onClick={onToggleImport}
        >
          {message(ADMIN_MSG.CONFIG_IMPORT)}
        </button>
      )}
      {!readOnly && (
        <button
          type="button"
          data-testid="config-audit-button"
          ref={auditButtonRef}
          style={buttonStyle}
          aria-expanded={auditOpen}
          onClick={onToggleAudit}
        >
          {message(ADMIN_MSG.CONFIG_AUDIT)}
        </button>
      )}
    </form>
  );
}
