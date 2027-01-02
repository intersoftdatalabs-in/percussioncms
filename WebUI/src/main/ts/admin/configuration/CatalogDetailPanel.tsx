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
  ConfigurationCatalogBackupCompare,
  ConfigurationCatalogEntry,
  ConfigurationCatalogExportFormat,
  ConfigurationCatalogHistoryEntry,
} from "../../api/configcatalog";
import { message } from "../../i18n/message";
import {
  SimpleCatalogTable,
  type SimpleCatalogRow,
} from "../../components/CatalogTable";
import { ADMIN_MSG } from "../messages";
import {
  buttonStyle,
  constraintHint,
  displayValue,
  initialEditValue,
  inputStyle,
  isBoundedNumeric,
  isListEntry,
  isSelectEntry,
  parseListValue,
  pendingRestartDetail,
  selectOptions,
  tdStyle,
  thStyle,
  visibilityLabel,
  yesNo,
} from "./configurationCatalogShared";
import { ListChipEditor } from "./ListChipEditor";

/**
 * Whole days since a secret was last rotated (its {@code lastModifiedAt}, #9797), or {@code null}
 * when the instant is absent/unparseable. Display-only — never derived from any secret value.
 */
function secretRotationAgeDays(entry: ConfigurationCatalogEntry): number | null {
  if (!entry.secret || !entry.lastModifiedAt) {
    return null;
  }
  const rotatedMs = Date.parse(entry.lastModifiedAt);
  if (Number.isNaN(rotatedMs)) {
    return null;
  }
  return Math.max(0, Math.floor((Date.now() - rotatedMs) / 86_400_000));
}

/**
 * True when this entry may be explicitly clear-secreted (#9797): a configured secret whose server
 * validation accepts an empty value ({@code allowEmpty}). Mirrors the server-side rejection rules
 * so the button never renders for a key the API would refuse; the server stays authoritative.
 */
function canClearSecret(entry: ConfigurationCatalogEntry): boolean {
  return entry.secret === true && entry.secretConfigured === true && entry.allowEmpty === true;
}

/** "2026-01-01T10:00:00Z by adminUser" when audit metadata exists (#9797), else {@code null}. */
function lastModifiedText(entry: ConfigurationCatalogEntry): string | null {
  const when = entry.lastModifiedAt ?? null;
  const by = entry.lastModifiedBy ?? null;
  if (when && by) {
    return message(ADMIN_MSG.CONFIG_LAST_MODIFIED_DETAIL, [when, by]);
  }
  return when ?? by;
}

export interface CatalogDetailPanelProps {
  selected: ConfigurationCatalogEntry;
  editValue: string;
  listDraft: string;
  listError: string | null;
  saving: boolean;
  rollingBack: boolean;
  resetting: boolean;
  /** Explicit secret clear in flight (#9797); disables the clear action while pending. */
  clearingSecret?: boolean;
  historyOpen: boolean;
  historyEntries: ConfigurationCatalogHistoryEntry[];
  historyLoading: boolean;
  historyError: string | null;
  rollingBackId: string | null;
  writeBusy: boolean;
  /** Caller is read-only (Designer, facets.canEdit=false, #9653): disable every write control. */
  readOnly?: boolean;
  detailLoading: boolean;
  editError: string | null;
  editSuccess: string | null;
  /**
   * Server 409 message with the masked current state (#9794), or {@code null} when no
   * optimistic-concurrency conflict is showing. The draft stays in the editor while set.
   */
  editConflict?: string | null;
  /**
   * Server 409 conflict message when a single-key action (reset / rollback / clear-secret) was
   * rejected because the entry changed since it was loaded (#9905), or {@code null}. No draft
   * exists for these actions, so the banner offers Reload latest server value only.
   */
  actionConflict?: string | null;
  /** Reload the latest server entry after an action conflict (#9905). */
  onReloadActionConflict?: () => void;
  onClose: () => void;
  /** Reload the latest server entry, discarding the draft (#9794 conflict banner). */
  onReloadConflict?: () => void;
  /** Retry the preserved draft with a fresh token (#9794 conflict banner). */
  onOverwriteConflict?: () => void;
  onEditValueChange: (value: string) => void;
  onListDraftChange: (value: string) => void;
  onAddListTokens: () => void;
  onRemoveListToken: (index: number) => void;
  onSave: (e: React.FormEvent) => void | Promise<void>;
  onRollbackEdit: () => void;
  onResetEdit: () => void;
  /**
   * Inline Revert draft (#9821): restores the editor to the currently saved/masked value
   * and clears dirty state in place, with no server round-trip. Omitted hides the button.
   */
  onRevertDraft?: () => void;
  /**
   * Explicit clear-secret action (#9797). Omitted hides the button; the button itself only
   * renders for a configured, nullable (allowEmpty) secret on a writable entry — blank saves
   * keep the stored secret, so this is the only removal path. The container owns the
   * confirmation dialog before invoking the API.
   */
  onClearSecret?: () => void;
  onToggleHistory: () => void;
  onRollbackToBackup: (entry: ConfigurationCatalogHistoryEntry) => void;
  /**
   * Backup snapshot comparison (#9796): the two selected snapshot ids plus the masked
   * file-wide diff between them. All optional — omitted handlers hide the compare/download
   * controls (peer of the audit shortcut above).
   */
  compareFromBackupId?: string;
  compareToBackupId?: string;
  onCompareFromChange?: (backupId: string) => void;
  onCompareToChange?: (backupId: string) => void;
  onCompareSnapshots?: () => void | Promise<void>;
  compareLoading?: boolean;
  compareError?: string | null;
  compareResult?: ConfigurationCatalogBackupCompare | null;
  /** Backup id whose redacted export download is in flight (#9796), or {@code null}. */
  exportingBackupId?: string | null;
  /**
   * Backup-snapshot download format (#9907): the format picker's current value (json default
   * keeps the #9796 behavior). One format for the whole history table.
   */
  backupDownloadFormat?: ConfigurationCatalogExportFormat;
  onBackupDownloadFormatChange?: (format: ConfigurationCatalogExportFormat) => void;
  onDownloadBackup?: (
    entry: ConfigurationCatalogHistoryEntry,
    format: ConfigurationCatalogExportFormat,
  ) => void | Promise<void>;
  backupExportError?: string | null;
  backupExportSuccess?: string | null;
  /**
   * Per-key audit shortcut (#9795): opens the audit panel pre-filtered to the selected key.
   * Omitted for read-only (Designer) callers — audit history is Admin-only server-side and
   * its toolbar control is hidden in that mode (#9653), so this shortcut stays hidden too.
   */
  onViewAuditHistory?: () => void;
}

/**
 * Selected key detail panel (#9029): read-only metadata, typed editor (schema select, bounded
 * numeric input, or chip editor), save / roll-back-last / reset-to-default / backup-history
 * actions, and the backup history/rollback table (#9121). Extracted from
 * ConfigurationCatalogSection.tsx (#9562).
 */
export function CatalogDetailPanel({
  selected,
  editValue,
  listDraft,
  listError,
  saving,
  rollingBack,
  resetting,
  clearingSecret = false,
  historyOpen,
  historyEntries,
  historyLoading,
  historyError,
  rollingBackId,
  writeBusy,
  readOnly = false,
  detailLoading,
  editError,
  editSuccess,
  editConflict = null,
  actionConflict = null,
  onReloadActionConflict,
  onClose,
  onReloadConflict,
  onOverwriteConflict,
  onEditValueChange,
  onListDraftChange,
  onAddListTokens,
  onRemoveListToken,
  onSave,
  onRollbackEdit,
  onResetEdit,
  onRevertDraft,
  onClearSecret,
  onToggleHistory,
  onRollbackToBackup,
  compareFromBackupId = "",
  compareToBackupId = "",
  onCompareFromChange,
  onCompareToChange,
  onCompareSnapshots,
  compareLoading = false,
  compareError = null,
  compareResult = null,
  exportingBackupId = null,
  backupDownloadFormat = "json",
  onBackupDownloadFormatChange,
  onDownloadBackup,
  backupExportError = null,
  backupExportSuccess = null,
  onViewAuditHistory,
}: CatalogDetailPanelProps): React.ReactElement {
  // Chips shown by the list editor (#9483): derived from the pending comma-separated value so
  // adds/removes (state updates through editValue) re-render the chip row immediately.
  const listTokens = isListEntry(selected) ? parseListValue(editValue) : [];
  // Effective read-only: either the discovered entry is read-only, or the caller role cannot
  // write (Designer with facets.canEdit=false, #9653).
  const entryReadOnly = selected.readOnly === true || readOnly === true;
  // Draft differs from the saved value (#9821): secrets start blank (keeping the stored
  // value), list keys also count a pending chip draft. Drives the inline Revert button.
  const draftDirty = editValue !== initialEditValue(selected) || listDraft.trim() !== "";

  return (
    <section
      aria-labelledby="config-detail-heading"
      data-testid="config-detail"
      style={{
        marginTop: 16,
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
        <h3 id="config-detail-heading" style={{ margin: 0 }}>
          {message(ADMIN_MSG.CONFIG_DETAIL_TITLE)}: {selected.key}
        </h3>
        <button
          type="button"
          data-testid="config-detail-close"
          style={buttonStyle}
          onClick={onClose}
        >
          {message(ADMIN_MSG.CONFIG_DETAIL_CLOSE)}
        </button>
      </div>
      {selected.description && <p style={{ color: "#475569" }}>{selected.description}</p>}
      <dl style={{ display: "grid", gridTemplateColumns: "180px 1fr", gap: "4px 12px" }}>
        <dt>{message(ADMIN_MSG.CONFIG_FIELD_CURRENT)}</dt>
        <dd data-testid="config-detail-current" style={{ margin: 0 }}>
          {displayValue(selected, selected.currentValue)}
        </dd>
        {/* Live in-memory vs on-disk comparison (#9838): rendered for server.properties
            entries when the file was readable (inMemoryDrift defined). Both values go
            through displayValue, so a secret entry only ever shows the mask. */}
        {selected.inMemoryDrift !== undefined && (
          <>
            <dt>{message(ADMIN_MSG.CONFIG_FIELD_ON_DISK)}</dt>
            <dd data-testid="config-detail-on-disk" style={{ margin: 0 }}>
              {displayValue(selected, selected.onDiskValue)}
            </dd>
            <dt>{message(ADMIN_MSG.CONFIG_FIELD_DRIFT)}</dt>
            <dd
              data-testid="config-detail-drift"
              style={{
                margin: 0,
                color: selected.inMemoryDrift ? "#b91c1c" : "#15803d",
                fontWeight: selected.inMemoryDrift ? 600 : 400,
              }}
            >
              {selected.inMemoryDrift
                ? message(ADMIN_MSG.CONFIG_DRIFT_DETECTED)
                : message(ADMIN_MSG.CONFIG_DRIFT_IN_SYNC)}
              {selected.inMemoryDrift && (
                <span
                  data-testid="config-detail-drift-compare"
                  style={{
                    display: "block",
                    color: "#334155",
                    fontWeight: 400,
                    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                  }}
                >
                  {`${displayValue(selected, selected.currentValue)} → ${displayValue(selected, selected.onDiskValue)}`}
                </span>
              )}
            </dd>
          </>
        )}
        <dt>{message(ADMIN_MSG.CONFIG_FIELD_DEFAULT)}</dt>
        <dd style={{ margin: 0 }}>{displayValue(selected, selected.defaultValue)}</dd>
        <dt>{message(ADMIN_MSG.CONFIG_FIELD_DATATYPE)}</dt>
        <dd style={{ margin: 0 }}>{selected.dataType ?? ""}</dd>
        <dt>{message(ADMIN_MSG.CONFIG_COL_CATEGORY2)}</dt>
        <dd style={{ margin: 0 }}>{selected.category ?? ""}</dd>
        <dt>{message(ADMIN_MSG.CONFIG_COL_SOURCE)}</dt>
        <dd style={{ margin: 0 }}>{selected.sourceFile ?? ""}</dd>
        <dt>{message(ADMIN_MSG.CONFIG_FIELD_VISIBILITY)}</dt>
        <dd data-testid="config-detail-visibility" style={{ margin: 0 }}>
          {visibilityLabel(selected.visibility)}
        </dd>
        <dt>{message(ADMIN_MSG.CONFIG_FIELD_READ_ONLY)}</dt>
        <dd data-testid="config-detail-readonly" style={{ margin: 0 }}>
          {yesNo(selected.readOnly)}
        </dd>
        <dt>{message(ADMIN_MSG.CONFIG_FIELD_SECRET)}</dt>
        <dd data-testid="config-detail-secret" style={{ margin: 0 }}>
          {selected.secret
            ? selected.secretConfigured
              ? message(ADMIN_MSG.CONFIG_SECRET_CONFIGURED)
              : message(ADMIN_MSG.CONFIG_SECRET_NOT_CONFIGURED)
            : yesNo(selected.secret)}
        </dd>
        <dt>{message(ADMIN_MSG.CONFIG_COL_RESTART)}</dt>
        <dd style={{ margin: 0 }}>
          {selected.restartRequired
            ? message(ADMIN_MSG.CONFIG_RESTART_REQUIRED)
            : message(ADMIN_MSG.CONFIG_RESTART_NOT_REQUIRED)}
          {selected.pendingRestart && (
            <span
              data-testid="config-detail-pending"
              style={{ display: "block", color: "#92400e", fontWeight: 600 }}
            >
              {message(ADMIN_MSG.CONFIG_PENDING_RESTART)}
              {pendingRestartDetail(selected) && (
                <span
                  data-testid="config-detail-pending-detail"
                  style={{ display: "block", fontWeight: 400, fontSize: 12 }}
                >
                  {pendingRestartDetail(selected)}
                </span>
              )}
            </span>
          )}
          {!selected.restartRequired && (
            <span style={{ display: "block", color: "#64748b", fontSize: 12 }}>
              {message(ADMIN_MSG.CONFIG_LIVE_RELOAD)}
            </span>
          )}
        </dd>
        <dt>{message(ADMIN_MSG.CONFIG_COL_MODIFIED)}</dt>
        <dd style={{ margin: 0 }}>{yesNo(selected.modifiedFromDefault)}</dd>
        <dt>{message(ADMIN_MSG.CONFIG_FIELD_LAST_MODIFIED)}</dt>
        <dd data-testid="config-detail-last-modified" style={{ margin: 0 }}>
          {lastModifiedText(selected) ?? ""}
          {secretRotationAgeDays(selected) != null && (
            <span
              data-testid="config-detail-secret-age"
              style={{ display: "block", color: "#64748b", fontSize: 12 }}
            >
              {message(ADMIN_MSG.CONFIG_SECRET_ROTATION_AGE, [
                String(secretRotationAgeDays(selected)),
              ])}
            </span>
          )}
        </dd>
      </dl>

      {selected.readOnly && (
        <p data-testid="config-readonly-hint" style={{ color: "#92400e", marginTop: 8 }}>
          {message(ADMIN_MSG.CONFIG_READ_ONLY_HINT, [selected.sourceFile ?? ""])}
        </p>
      )}
      <form
        noValidate
        onSubmit={onSave}
        style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "end", marginTop: 8 }}
      >
        <div>
          <label htmlFor="perc-config-edit-value" style={{ display: "block", fontSize: 12 }}>
            {message(ADMIN_MSG.CONFIG_EDIT_VALUE_LABEL)}
          </label>
          {isListEntry(selected) ? (
            <ListChipEditor
              entry={selected}
              tokens={listTokens}
              draft={listDraft}
              error={listError}
              disabled={entryReadOnly || writeBusy}
              onDraftChange={onListDraftChange}
              onAdd={onAddListTokens}
              onRemove={onRemoveListToken}
            />
          ) : isSelectEntry(selected) ? (
            <select
              id="perc-config-edit-value"
              data-testid="config-edit-input"
              style={inputStyle}
              value={editValue}
              onChange={(e) => onEditValueChange(e.target.value)}
              disabled={entryReadOnly}
            >
              {selected.allowEmpty === true && (
                <option value="">{message(ADMIN_MSG.CONFIG_NOT_SET)}</option>
              )}
              {selectOptions(selected).map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          ) : (
            <>
              <input
                id="perc-config-edit-value"
                data-testid="config-edit-input"
                style={{ ...inputStyle, minWidth: 260 }}
                type={
                  selected.secret ? "password" : isBoundedNumeric(selected) ? "number" : "text"
                }
                min={isBoundedNumeric(selected) ? selected.minValue : undefined}
                max={isBoundedNumeric(selected) ? selected.maxValue : undefined}
                step={isBoundedNumeric(selected) ? 1 : undefined}
                inputMode={
                  selected.dataType === "integer" || selected.dataType === "long"
                    ? "numeric"
                    : undefined
                }
                value={editValue}
                onChange={(e) => onEditValueChange(e.target.value)}
                placeholder={
                  selected.secret
                    ? message(
                        selected.secretConfigured
                          ? ADMIN_MSG.CONFIG_SECRET_CONFIGURED
                          : ADMIN_MSG.CONFIG_SECRET_NOT_CONFIGURED,
                      )
                    : undefined
                }
                autoComplete="off"
                disabled={entryReadOnly}
              />
              {constraintHint(selected) && (
                <div
                  data-testid="config-constraint-hint"
                  style={{ color: "#64748b", fontSize: 12, marginTop: 4 }}
                >
                  {constraintHint(selected)}
                </div>
              )}
            </>
          )}
          {selected.secret && !entryReadOnly && (
            <div
              data-testid="config-secret-keep-hint"
              style={{ color: "#64748b", fontSize: 12, marginTop: 4 }}
            >
              {message(ADMIN_MSG.CONFIG_SECRET_KEEP_HINT)}
            </div>
          )}
        </div>
        <button
          type="submit"
          data-testid="config-save-button"
          style={buttonStyle}
          disabled={writeBusy || entryReadOnly}
        >
          {saving ? message(ADMIN_MSG.CONFIG_SAVING) : message(ADMIN_MSG.CONFIG_SAVE)}
        </button>
        <button
          type="button"
          data-testid="config-rollback-button"
          style={buttonStyle}
          disabled={writeBusy || entryReadOnly}
          onClick={onRollbackEdit}
        >
          {rollingBack
            ? message(ADMIN_MSG.CONFIG_ROLLING_BACK)
            : message(ADMIN_MSG.CONFIG_ROLLBACK)}
        </button>
        <button
          type="button"
          data-testid="config-reset-button"
          style={buttonStyle}
          disabled={writeBusy || entryReadOnly || selected.modifiedFromDefault !== true}
          onClick={onResetEdit}
        >
          {resetting ? message(ADMIN_MSG.CONFIG_RESETTING) : message(ADMIN_MSG.CONFIG_RESET)}
        </button>
        {onRevertDraft && draftDirty && !entryReadOnly && (
          <button
            type="button"
            data-testid="config-revert-draft-button"
            style={buttonStyle}
            disabled={writeBusy}
            onClick={onRevertDraft}
          >
            {message(ADMIN_MSG.CONFIG_REVERT_DRAFT)}
          </button>
        )}
        {onClearSecret && !entryReadOnly && canClearSecret(selected) && (
          <button
            type="button"
            data-testid="config-clear-secret-button"
            style={buttonStyle}
            disabled={writeBusy || clearingSecret}
            onClick={onClearSecret}
          >
            {clearingSecret
              ? message(ADMIN_MSG.CONFIG_CLEARING_SECRET)
              : message(ADMIN_MSG.CONFIG_CLEAR_SECRET)}
          </button>
        )}
        <button
          type="button"
          data-testid="config-history-button"
          style={buttonStyle}
          disabled={historyLoading || detailLoading || entryReadOnly}
          onClick={onToggleHistory}
        >
          {historyLoading
            ? message(ADMIN_MSG.CONFIG_HISTORY_LOADING)
            : message(ADMIN_MSG.CONFIG_HISTORY)}
        </button>
        {onViewAuditHistory && (
          <button
            type="button"
            data-testid="config-detail-audit-button"
            style={buttonStyle}
            disabled={detailLoading}
            onClick={onViewAuditHistory}
          >
            {message(ADMIN_MSG.CONFIG_VIEW_AUDIT_HISTORY)}
          </button>
        )}
      </form>
      {actionConflict && (
        <div
          role="alert"
          data-testid="config-action-conflict"
          style={{
            marginTop: 12,
            border: "1px solid #f59e0b",
            borderRadius: 8,
            padding: 12,
            color: "#92400e",
          }}
        >
          <p style={{ margin: "0 0 4px", fontWeight: 600 }}>
            {message(ADMIN_MSG.CONFIG_ACTION_CONFLICT_HEADING)}
          </p>
          <p style={{ margin: "0 0 8px" }}>{actionConflict}</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button
              type="button"
              data-testid="config-action-conflict-reload"
              style={buttonStyle}
              disabled={writeBusy || entryReadOnly}
              onClick={onReloadActionConflict}
            >
              {message(ADMIN_MSG.CONFIG_CONFLICT_RELOAD)}
            </button>
          </div>
        </div>
      )}
      {editConflict && (
        <div
          role="alert"
          data-testid="config-edit-conflict"
          style={{
            marginTop: 12,
            border: "1px solid #f59e0b",
            borderRadius: 8,
            padding: 12,
            color: "#92400e",
          }}
        >
          <p style={{ margin: "0 0 4px", fontWeight: 600 }}>
            {message(ADMIN_MSG.CONFIG_CONFLICT_HEADING)}
          </p>
          <p style={{ margin: "0 0 8px" }}>{editConflict}</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button
              type="button"
              data-testid="config-conflict-reload"
              style={buttonStyle}
              disabled={writeBusy || entryReadOnly}
              onClick={onReloadConflict}
            >
              {message(ADMIN_MSG.CONFIG_CONFLICT_RELOAD)}
            </button>
            <button
              type="button"
              data-testid="config-conflict-overwrite"
              style={buttonStyle}
              disabled={writeBusy || entryReadOnly}
              onClick={onOverwriteConflict}
            >
              {message(ADMIN_MSG.CONFIG_CONFLICT_OVERWRITE)}
            </button>
          </div>
        </div>
      )}
      {historyOpen && (
        <div data-testid="config-history-panel" style={{ marginTop: 16 }}>
          <h4 id="config-history-heading" style={{ margin: "0 0 8px" }}>
            {message(ADMIN_MSG.CONFIG_HISTORY)}
          </h4>
          {historyLoading && (
            <p data-testid="config-history-loading" style={{ color: "#475569" }}>
              {message(ADMIN_MSG.CONFIG_HISTORY_LOADING)}
            </p>
          )}
          {historyError && (
            <p role="alert" data-testid="config-history-error" style={{ color: "#b91c1c" }}>
              {historyError}
            </p>
          )}
          {!historyLoading && !historyError && historyEntries.length === 0 && (
            <p data-testid="config-history-empty" style={{ color: "#475569" }}>
              {message(ADMIN_MSG.CONFIG_HISTORY_EMPTY)}
            </p>
          )}
          {onDownloadBackup && historyEntries.length > 0 && (
            <div style={{ marginBottom: 8 }}>
              <label
                htmlFor="perc-config-history-download-format"
                style={{ display: "block", fontSize: 12 }}
              >
                {message(ADMIN_MSG.CONFIG_EXPORT_FORMAT_LABEL)}
              </label>
              <select
                id="perc-config-history-download-format"
                data-testid="config-history-download-format"
                style={inputStyle}
                value={backupDownloadFormat}
                disabled={exportingBackupId != null}
                onChange={(e) =>
                  onBackupDownloadFormatChange?.(
                    e.target.value as ConfigurationCatalogExportFormat,
                  )
                }
              >
                <option value="json">JSON</option>
                <option value="csv">CSV</option>
                <option value="properties">.properties</option>
              </select>
            </div>
          )}
          {!historyLoading && historyEntries.length > 0 && (
            <SimpleCatalogTable
              tableTestId="config-history-table"
              tableAriaLabelledBy="config-history-heading"
              rowTestId="config-history-row"
              columns={[
                { label: message(ADMIN_MSG.CONFIG_HISTORY_TIMESTAMP), scope: "col", style: thStyle },
                { label: message(ADMIN_MSG.CONFIG_HISTORY_BACKUP_ID), scope: "col", style: thStyle },
                { label: message(ADMIN_MSG.CONFIG_HISTORY_BEFORE), scope: "col", style: thStyle },
                { label: message(ADMIN_MSG.CONFIG_HISTORY_AFTER), scope: "col", style: thStyle },
                { label: message(ADMIN_MSG.CONFIG_HISTORY_CHANGED), scope: "col", style: thStyle },
                { label: "", scope: "col", style: thStyle },
              ]}
              rows={historyEntries.map((entry, index): SimpleCatalogRow => {
                const rowId = entry.backupId ?? `history-${index}`;
                return {
                  key: rowId,
                  testId: `config-history-row-${rowId}`,
                  cells: [
                    { content: entry.timestamp ?? "", style: tdStyle },
                    { content: entry.backupId ?? "", style: tdStyle },
                    {
                      content: displayValue(selected, entry.currentValue),
                      testId: `config-history-current-${rowId}`,
                      style: tdStyle,
                    },
                    {
                      content: displayValue(selected, entry.backupValue),
                      testId: `config-history-backup-${rowId}`,
                      style: tdStyle,
                    },
                    { content: yesNo(entry.changed), style: tdStyle },
                    {
                      style: tdStyle,
                      content: (
                        <span style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                          <button
                            type="button"
                            data-testid={`config-history-rollback-${rowId}`}
                            style={buttonStyle}
                            disabled={
                              writeBusy ||
                              rollingBack ||
                              rollingBackId != null ||
                              saving ||
                              !entry.backupId ||
                              entryReadOnly
                            }
                            onClick={() => onRollbackToBackup(entry)}
                          >
                            {rollingBackId === entry.backupId
                              ? message(ADMIN_MSG.CONFIG_HISTORY_ROLLBACKING)
                              : message(ADMIN_MSG.CONFIG_HISTORY_ROLLBACK)}
                          </button>
                          {onDownloadBackup && (
                            <button
                              type="button"
                              data-testid={`config-history-download-${rowId}`}
                              style={buttonStyle}
                              disabled={
                                exportingBackupId != null || !entry.backupId || entryReadOnly
                              }
                              onClick={() => onDownloadBackup(entry, backupDownloadFormat)}
                            >
                              {exportingBackupId === entry.backupId
                                ? message(ADMIN_MSG.CONFIG_HISTORY_DOWNLOADING)
                                : message(ADMIN_MSG.CONFIG_HISTORY_DOWNLOAD)}
                            </button>
                          )}
                        </span>
                      ),
                    },
                  ],
                };
              })}
            />
          )}
          {backupExportError && (
            <p role="alert" data-testid="config-history-download-error" style={{ color: "#b91c1c" }}>
              {backupExportError}
            </p>
          )}
          {backupExportSuccess && (
            <p role="status" data-testid="config-history-download-ok" style={{ color: "#15803d" }}>
              {backupExportSuccess}
            </p>
          )}
          {onCompareSnapshots && historyEntries.length > 0 && (
            <div data-testid="config-history-compare" style={{ marginTop: 16 }}>
              <h5 id="config-history-compare-heading" style={{ margin: "0 0 8px" }}>
                {message(ADMIN_MSG.CONFIG_HISTORY_COMPARE_TITLE)}
              </h5>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "end" }}>
                <div>
                  <label
                    htmlFor="perc-config-compare-from"
                    style={{ display: "block", fontSize: 12 }}
                  >
                    {message(ADMIN_MSG.CONFIG_HISTORY_COMPARE_FROM)}
                  </label>
                  <select
                    id="perc-config-compare-from"
                    data-testid="config-history-compare-from"
                    style={inputStyle}
                    value={compareFromBackupId}
                    disabled={compareLoading || entryReadOnly}
                    onChange={(e) => onCompareFromChange?.(e.target.value)}
                  >
                    {historyEntries.map(
                      (entry, index) =>
                        entry.backupId && (
                          <option key={entry.backupId} value={entry.backupId}>
                            {`${entry.timestamp ?? ""} ${entry.backupId}`.trim() ||
                              `history-${index}`}
                          </option>
                        ),
                    )}
                  </select>
                </div>
                <div>
                  <label htmlFor="perc-config-compare-to" style={{ display: "block", fontSize: 12 }}>
                    {message(ADMIN_MSG.CONFIG_HISTORY_COMPARE_TO)}
                  </label>
                  <select
                    id="perc-config-compare-to"
                    data-testid="config-history-compare-to"
                    style={inputStyle}
                    value={compareToBackupId}
                    disabled={compareLoading || entryReadOnly}
                    onChange={(e) => onCompareToChange?.(e.target.value)}
                  >
                    {historyEntries.map(
                      (entry, index) =>
                        entry.backupId && (
                          <option key={entry.backupId} value={entry.backupId}>
                            {`${entry.timestamp ?? ""} ${entry.backupId}`.trim() ||
                              `history-${index}`}
                          </option>
                        ),
                    )}
                  </select>
                </div>
                <button
                  type="button"
                  data-testid="config-history-compare-button"
                  style={buttonStyle}
                  disabled={
                    compareLoading || entryReadOnly || !compareFromBackupId || !compareToBackupId
                  }
                  onClick={() => onCompareSnapshots()}
                >
                  {compareLoading
                    ? message(ADMIN_MSG.CONFIG_HISTORY_COMPARE_LOADING)
                    : message(ADMIN_MSG.CONFIG_HISTORY_COMPARE_BUTTON)}
                </button>
              </div>
              {compareLoading && (
                <p data-testid="config-history-compare-loading" style={{ color: "#475569" }}>
                  {message(ADMIN_MSG.CONFIG_HISTORY_COMPARE_LOADING)}
                </p>
              )}
              {compareError && (
                <p role="alert" data-testid="config-history-compare-error" style={{ color: "#b91c1c" }}>
                  {compareError}
                </p>
              )}
              {!compareLoading && compareResult && compareResult.rows.length === 0 && (
                <p data-testid="config-history-compare-empty" style={{ color: "#475569" }}>
                  {message(ADMIN_MSG.CONFIG_HISTORY_COMPARE_EMPTY)}
                </p>
              )}
              {!compareLoading && compareResult && compareResult.rows.length > 0 && (
                <SimpleCatalogTable
                  tableTestId="config-history-compare-table"
                  tableAriaLabelledBy="config-history-compare-heading"
                  rowTestId="config-history-compare-row"
                  columns={[
                    { label: message(ADMIN_MSG.CONFIG_COL_KEY), scope: "col", style: thStyle },
                    {
                      label: message(ADMIN_MSG.CONFIG_HISTORY_COMPARE_FROM_VALUE),
                      scope: "col",
                      style: thStyle,
                    },
                    {
                      label: message(ADMIN_MSG.CONFIG_HISTORY_COMPARE_TO_VALUE),
                      scope: "col",
                      style: thStyle,
                    },
                  ]}
                  rows={compareResult.rows.map((row, index): SimpleCatalogRow => {
                    const rowId = row.key ?? `compare-${index}`;
                    // Masking follows the row's own secret flag, not the anchor entry's, so a
                    // non-secret anchor never unmasks a secret sibling (and vice versa).
                    const rowEntry: ConfigurationCatalogEntry = { ...selected, secret: row.secret };
                    return {
                      key: rowId,
                      testId: `config-history-compare-row-${rowId}`,
                      cells: [
                        { content: row.key ?? "", style: tdStyle },
                        {
                          content: displayValue(rowEntry, row.fromValue),
                          testId: `config-history-compare-from-${rowId}`,
                          style: tdStyle,
                        },
                        {
                          content: displayValue(rowEntry, row.toValue),
                          testId: `config-history-compare-to-${rowId}`,
                          style: tdStyle,
                        },
                      ],
                    };
                  })}
                />
              )}
            </div>
          )}
        </div>
      )}
      {editError && (
        <p role="alert" data-testid="config-edit-error" style={{ color: "#b91c1c" }}>
          {editError}
        </p>
      )}
      {editSuccess && (
        <p role="status" data-testid="config-edit-success" style={{ color: "#15803d" }}>
          {editSuccess}
        </p>
      )}
    </section>
  );
}
