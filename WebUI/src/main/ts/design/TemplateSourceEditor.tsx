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

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  deleteTemplate,
  getTemplateDetail,
  lockTemplate,
  unlockTemplate,
  updateSlotDetail,
  updateTemplateDetail,
} from "../api/developer/assemblyApi";
import type {
  TemplateBindingSummary,
  TemplateDetail,
} from "../api/developer/types";
import {
  extractRestErrorMessage,
  isApiError,
  isSessionRedirectError,
} from "../api/client";
import { SimpleCatalogTable } from "../components/CatalogTable";
import {
  backButton,
  catalogColors,
  monoCell,
  mutedCell,
} from "../developer/catalogStyles";
import { AssemblerPicker } from "./AssemblerPicker";
import { DeleteTemplateDialog } from "./DeleteTemplateDialog";
import { DESIGN_MSG } from "./messages";
import {
  classifyTemplate,
  isBinaryTemplate,
  isVelocityTemplate,
  resolveTemplateHost,
} from "../editor/itemTemplateRouting";
import {
  getMigrationStatus,
  type MigrationStatus,
} from "../api/developer/migrationStatusApi";
import {
  detectionProvenanceLabel,
  isLegacyBackedTemplate,
  toLiveMigrationCounts,
  LEGACY_RUNBOOK_PAGE_ID,
  LEGACY_RUNBOOK_PAGE_TITLE,
  LEGACY_XSL_PAGE_ID,
  LEGACY_XSL_PAGE_TITLE,
} from "./legacyTemplate";
import { TemplateVersionHistoryPanel } from "./TemplateVersionHistoryPanel";
import {
  mergeSlotPutRowError,
  precheckSaveInputs,
  serverSlotErrorForRows,
  withRefreshedSlotBaselines,
} from "./templateSave";
import {
  dirtySlotSaves,
  slotRowsDirty,
  TemplateSlotsPanel,
  type SlotEditorRow,
} from "./TemplateSlotsPanel";
import {
  bindingsEqual,
  cloneBindings,
  normalizeBindingsForSave,
} from "./templateBindings";
import {
  clearTemplateAssemblyStale,
  markTemplateAssemblySaved,
  markTemplateAssemblyUnsaved,
  staleAssemblyStateFor,
  type StaleAssemblyState,
} from "./staleAssembly";

const inputStyle: React.CSSProperties = {
  padding: "8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  font: "inherit",
  width: "100%",
  boxSizing: "border-box",
};

const metaGrid: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "auto 1fr",
  gap: "6px 14px",
  marginTop: "12px",
  fontSize: "0.9rem",
};

const sourceArea: React.CSSProperties = {
  ...inputStyle,
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
  fontSize: "0.85rem",
  minHeight: "220px",
  resize: "vertical",
  whiteSpace: "pre",
  lineHeight: 1.45,
};

function editorErrMsg(err: unknown, fallback: string): string {
  if (isSessionRedirectError(err)) return DESIGN_MSG.SESSION_REDIRECT;
  if (isApiError(err)) {
    const fromBody = extractRestErrorMessage(err.body);
    if (fromBody) return `${fallback} ${fromBody}`;
    return `${fallback} (${err.status})`;
  }
  if (err instanceof Error && err.message) return `${fallback} ${err.message}`;
  return fallback;
}

function dash(value: string | number | null | undefined): string {
  if (value == null) return DESIGN_MSG.NONE;
  const s = String(value).trim();
  return s.length > 0 ? s : DESIGN_MSG.NONE;
}

/**
 * Design SPA template editor (#2809 source/JEXL + #2810 assembler/slots).
 * Loads and saves via public REST templates + slots endpoints.
 */
export function TemplateSourceEditor({
  idOrName,
  onBack,
  onDeleted,
}: {
  idOrName: string;
  onBack: () => void;
  onDeleted?: () => void;
}): React.ReactElement {
  const [detail, setDetail] = useState<TemplateDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [source, setSource] = useState("");
  const [bindings, setBindings] = useState<TemplateBindingSummary[]>([]);
  const [assembler, setAssembler] = useState("");
  const [slotRows, setSlotRows] = useState<SlotEditorRow[]>([]);
  const [slotRowErrors, setSlotRowErrors] = useState<Array<string | null>>([]);
  // Reload tick for post-restore resync (#7570): the restore writes a new
  // head revision server-side, so the editor refetches and resets its
  // baselines instead of reusing the pre-restore snapshot.
  const [historyTick, setHistoryTick] = useState(0);
  // Notice to surface after the post-restore refetch completes (the load
  // effect clears transient banners when it starts).
  const restoreNoticeRef = useRef<string | null>(null);
  // Bumped after every successful template save so the history panel picks
  // up the newly recorded revision (#7570).
  const [saveTick, setSaveTick] = useState(0);
  // True while the history panel runs a restore — Save stays disabled so a
  // concurrent save cannot overwrite the restored head mid-resync (#7570).
  const [historyRestoreBusy, setHistoryRestoreBusy] = useState(false);
  // Session stale-assembly mark for this template (saved-but-unpublished).
  // Unsaved dirtiness is derived below; both states share one banner.
  const [sessionStale, setSessionStale] = useState<StaleAssemblyState | null>(
    null,
  );
  // Live operator migration counts for the legacy banner (#7632): Admin
  // sessions fetch GET /services/migration/legacy-definition-xml/status.
  // Null means not loaded yet or unreachable — the banner keeps the
  // assembler-id heuristic body (fail-closed-safe fallback).
  const [migrationStatus, setMigrationStatus] =
    useState<MigrationStatus | null>(null);

  const onSlotRowsChange = useCallback((rows: SlotEditorRow[]) => {
    setSlotRows(rows);
    // Drafts changed: prior inline mapping errors are stale while the user edits.
    setSlotRowErrors([]);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setValidationError(null);
    setNotice(null);
    setDetail(null);
    setSlotRows([]);
    getTemplateDetail(idOrName)
      .then((d) => {
        if (cancelled) return;
        setDetail(d);
        setSource(d.templateSource || "");
        setBindings(cloneBindings(d.bindings));
        setAssembler((d.assembler || "").trim());
        if (restoreNoticeRef.current) {
          setNotice(restoreNoticeRef.current);
          restoreNoticeRef.current = null;
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(editorErrMsg(e, DESIGN_MSG.EDITOR_LOAD_ERROR));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [idOrName, historyTick]);

  const initialBindings = cloneBindings(detail?.bindings);
  const initialAssembler = (detail?.assembler || "").trim();
  const dirty =
    detail != null &&
    (source !== (detail.templateSource || "") ||
      assembler !== initialAssembler ||
      !bindingsEqual(bindings, initialBindings) ||
      slotRowsDirty(slotRows));
  const templateKey = detail?.name || idOrName;
  const routingDetail = {
    outputFormat: detail?.outputFormat,
    assembler: assembler || detail?.assembler,
  };
  const templateClass = classifyTemplate(routingDetail);
  const binaryTemplate = isBinaryTemplate(routingDetail);
  const velocityTemplate = isVelocityTemplate(routingDetail);
  const templateHost = resolveTemplateHost(routingDetail);

  // While assembly-affecting edits are dirty, the published output is stale
  // until the next save + republish (#6478). The session mark lets the
  // Publish Now panel warn at publish time even after navigating away.
  useEffect(() => {
    if (detail != null && dirty) {
      markTemplateAssemblyUnsaved(templateKey);
    }
  }, [detail, dirty, templateKey]);

  // A freshly loaded template picks up a pending session mark (saved in this
  // session but not yet republished); switching templates resets the banner.
  useEffect(() => {
    setSessionStale(staleAssemblyStateFor(templateKey));
  }, [templateKey, detail?.templateId]);

  function updateBinding(index: number, patch: Partial<TemplateBindingSummary>) {
    setBindings((prev) => prev.map((b, i) => (i === index ? { ...b, ...patch } : b)));
    setNotice(null);
    setValidationError(null);
  }

  function removeBinding(index: number) {
    setBindings((prev) => prev.filter((_, i) => i !== index));
    setNotice(null);
    setValidationError(null);
  }

  function addBinding() {
    setBindings((prev) => [
      ...prev,
      {
        executionOrder: prev.length + 1,
        variable: "",
        expression: "",
      },
    ]);
    setNotice(null);
    setValidationError(null);
  }

  /**
   * Persist dirty slot rows; stops at the first failure (#6477 partial save).
   * Returns the failed key + banner message, or null when all PUTs applied.
   */
  async function persistSlotPuts(
    slotPuts: ReturnType<typeof dirtySlotSaves>,
  ): Promise<{ key: string; message: string } | null> {
    for (const put of slotPuts) {
      try {
        await updateSlotDetail(put.key, {
          slotLayout: put.slotLayout,
          slotStyles: put.slotStyles,
        });
      } catch (slotErr: unknown) {
        return {
          key: put.key,
          message: editorErrMsg(slotErr, DESIGN_MSG.EDITOR_SLOT_SAVE_ERROR),
        };
      }
    }
    return null;
  }

  /** Resync editor state from a saved template + mark assembly stale (#6478). */
  function applySavedTemplate(
    saved: TemplateDetail,
    slotPuts: ReturnType<typeof dirtySlotSaves>,
  ): void {
    setDetail(saved);
    setSource(saved.templateSource || "");
    setBindings(cloneBindings(saved.bindings));
    setAssembler((saved.assembler || "").trim());
    // Refresh slot baselines after successful puts
    setSlotRows((prev) => withRefreshedSlotBaselines(prev, slotPuts));
    setNotice(DESIGN_MSG.EDITOR_SAVED);
    // Saved in this session but items not republished: published output is
    // stale until the next publish (#6478).
    markTemplateAssemblySaved(saved.name || detail?.name || idOrName);
    setSessionStale("saved");
  }

  /**
   * Keep a template save whose slot PUT failed: banner + inline row error,
   * then re-sync template state so slots can retry (#6477).
   */
  function applyPartialSlotSave(
    saved: TemplateDetail,
    failedKey: string,
    slotMessage: string,
  ): void {
    setError(slotMessage);
    // Surface the failure inline on the offending slot row (#6477) so
    // the user sees which mapping failed, not just the banner.
    const rowIndex = slotRows.findIndex((r) => r.key === failedKey);
    if (rowIndex >= 0) {
      setSlotRowErrors((prev) =>
        mergeSlotPutRowError(prev, slotRows.length, rowIndex, slotMessage),
      );
    }
    // Keep template save; re-sync template state so slots can retry.
    // The template itself persisted: published output is stale until
    // items are republished (#6478).
    markTemplateAssemblySaved(saved.name || detail?.name || idOrName);
    setSessionStale("saved");
    setDetail(saved);
    setSource(saved.templateSource || "");
    setBindings(cloneBindings(saved.bindings));
    setAssembler((saved.assembler || "").trim());
  }

  /** Map a failed template PUT onto slot rows + banner (#6477). */
  function applyServerSaveError(err: unknown): void {
    // Map server slot-mapping 400s (slots[i] ...) back onto the offending
    // rows inline (#6477); the banner keeps the full server message.
    const { indexes, serverMessage } = serverSlotErrorForRows(slotRows, err);
    if (indexes.length > 0) {
      const rowMessage =
        serverMessage || editorErrMsg(err, DESIGN_MSG.EDITOR_SAVE_ERROR);
      setSlotRowErrors(
        slotRows.map((_, j) => (indexes.includes(j) ? rowMessage : null)),
      );
    }
    setError(editorErrMsg(err, DESIGN_MSG.EDITOR_SAVE_ERROR));
  }

  async function handleSave() {
    const precheck = precheckSaveInputs(assembler, bindings, slotRows);
    if (!precheck.ok) {
      setValidationError(precheck.validationError);
      if (precheck.rowErrors != null) {
        setSlotRowErrors(precheck.rowErrors);
      }
      setError(null);
      setNotice(null);
      return;
    }
    setBusy(true);
    setError(null);
    setValidationError(null);
    setSlotRowErrors([]);
    setNotice(null);
    let acquiredLock = false;
    try {
      await lockTemplate(idOrName);
      acquiredLock = true;
      const saved = await updateTemplateDetail(idOrName, {
        // Binary output templates assemble from their $sys.binary /
        // $sys.mimetype bindings, not template source text: omit the source
        // field so a save never overwrites it with UTF-8 text (T021 / #8970).
        ...(binaryTemplate ? {} : { templateSource: source }),
        assembler: assembler.trim(),
        bindings: normalizeBindingsForSave(bindings),
      });
      // The save recorded a new revision — refresh the history panel (#7570).
      setSaveTick((n) => n + 1);

      const slotPuts = dirtySlotSaves(slotRows);
      const slotFailure = await persistSlotPuts(slotPuts);
      if (slotFailure != null) {
        applyPartialSlotSave(saved, slotFailure.key, slotFailure.message);
        return;
      }
      applySavedTemplate(saved, slotPuts);
    } catch (err: unknown) {
      applyServerSaveError(err);
    } finally {
      if (acquiredLock) {
        try {
          await unlockTemplate(idOrName);
        } catch {
          // Best-effort; PUT already applied or failed independently of unlock.
        }
      }
      setBusy(false);
    }
  }

  async function handleDelete() {
    setDeleteBusy(true);
    setDeleteError(null);
    setError(null);
    try {
      await deleteTemplate(idOrName);
      setDeleteOpen(false);
      if (onDeleted) {
        onDeleted();
      } else {
        onBack();
      }
    } catch (err: unknown) {
      setDeleteError(editorErrMsg(err, DESIGN_MSG.TPL_DELETE_ERROR));
    } finally {
      setDeleteBusy(false);
    }
  }

  const deleteLabel = detail?.label || detail?.name || idOrName;

  const showStaleBanner = detail != null && (dirty || sessionStale != null);

  function dismissStaleBanner(): void {
    clearTemplateAssemblyStale(templateKey);
    setSessionStale(null);
  }

  // Deprecation surfacing for legacy-backed templates (#7611 / parent #2626
  // shim-6): banner + runbook pointer + in-editor migration entry (the
  // Assembler picker below). Read-only for server-side definition-XML apply,
  // which runs from modules/perc-packages, not from Design.
  const showLegacyBanner = isLegacyBackedTemplate(detail);
  const liveCounts = toLiveMigrationCounts(migrationStatus);
  const liveProvenance = detectionProvenanceLabel(migrationStatus);

  // Live server counts for the legacy banner (#7632 / parent #2626): fetch
  // the operator migration status once the editor knows the template is
  // legacy-backed. Every failure (403 non-Admin, 503, offline) resolves to
  // the heuristic fallback — never an error banner. A mid-session 401 starts
  // the React Login redirect; no state update follows it.
  useEffect(() => {
    if (!showLegacyBanner || detail == null) {
      return;
    }
    let cancelled = false;
    setMigrationStatus(null);
    getMigrationStatus()
      .then((s) => {
        if (!cancelled) {
          setMigrationStatus(s);
        }
      })
      .catch((e: unknown) => {
        if (isSessionRedirectError(e)) {
          return;
        }
        if (!cancelled) {
          setMigrationStatus(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [showLegacyBanner, detail]);

  function reviewLegacyAssemblerOptions(): void {
    const select = document.getElementById("design-tpl-assembler-select");
    if (select instanceof HTMLElement) {
      select.focus();
      // jsdom (Vitest) has no scrollIntoView; real browsers do.
      if (typeof select.scrollIntoView === "function") {
        select.scrollIntoView({ block: "nearest" });
      }
    }
  }

  return (
    <div
      data-testid="design-tpl-editor"
      data-template-class={templateClass}
      data-template-host={templateHost}
      data-template-binary={binaryTemplate ? "true" : undefined}
      data-template-velocity={velocityTemplate ? "true" : undefined}
    >
      <button
        type="button"
        onClick={onBack}
        data-testid="design-tpl-editor-back"
        aria-label={DESIGN_MSG.EDITOR_BACK_ARIA}
        style={backButton}
      >
        {DESIGN_MSG.EDITOR_BACK}
      </button>

      {error ? (
        <div
          role="alert"
          data-testid="design-tpl-editor-error"
          style={{ color: catalogColors.error, marginBottom: "8px" }}
        >
          {error}
        </div>
      ) : null}
      {validationError ? (
        <div
          role="alert"
          data-testid="design-tpl-editor-validation"
          style={{ color: catalogColors.error, marginBottom: "8px" }}
        >
          {validationError}
        </div>
      ) : null}
      {notice ? (
        <div
          data-testid="design-tpl-editor-notice"
          role="status"
          style={{ color: "#276749", marginBottom: "8px" }}
        >
          {notice}
        </div>
      ) : null}
      {showStaleBanner ? (
        <div
          role="alert"
          data-testid="design-tpl-editor-stale-assembly"
          style={{
            border: `1px solid ${catalogColors.accent}`,
            borderRadius: "4px",
            padding: "8px 12px",
            marginBottom: "8px",
            background: "#fffbeb",
          }}
        >
          <span>
            {dirty
              ? DESIGN_MSG.STALE_BANNER_UNSAVED
              : DESIGN_MSG.STALE_BANNER_SAVED}
          </span>
          {!dirty ? (
            <button
              type="button"
              data-testid="design-tpl-editor-stale-dismiss"
              aria-label={DESIGN_MSG.STALE_BANNER_DISMISS_ARIA.split("{0}").join(
                templateKey,
              )}
              onClick={dismissStaleBanner}
              style={{
                marginLeft: "12px",
                background: "transparent",
                border: `1px solid ${catalogColors.softBorder}`,
                borderRadius: "4px",
                padding: "4px 8px",
                cursor: "pointer",
              }}
            >
              {DESIGN_MSG.STALE_BANNER_DISMISS}
            </button>
          ) : null}
        </div>
      ) : null}
      {showLegacyBanner && detail ? (
        <div
          role="status"
          data-testid="design-tpl-editor-legacy-banner"
          aria-label={DESIGN_MSG.LEGACY_BANNER_ARIA.split("{0}").join(
            detail.name || idOrName,
          )}
          style={{
            border: `1px solid ${catalogColors.accent}`,
            borderRadius: "4px",
            padding: "8px 12px",
            marginBottom: "8px",
            background: "#fff4e5",
          }}
        >
          <div style={{ fontWeight: 600 }}>
            {DESIGN_MSG.LEGACY_BANNER_TITLE}
          </div>
          <div style={{ marginTop: "4px" }}>
            {DESIGN_MSG.LEGACY_BANNER_BODY}
          </div>
          <div style={{ marginTop: "4px" }}>
            {DESIGN_MSG.LEGACY_BANNER_MIGRATE}
          </div>
          {liveCounts ? (
            <div
              style={{ marginTop: "4px" }}
              data-testid="design-tpl-editor-legacy-live-counts"
            >
              {liveCounts.clean
                ? DESIGN_MSG.LEGACY_BANNER_LIVE_CLEAN
                : DESIGN_MSG.LEGACY_BANNER_LIVE_COUNTS.split("{0}")
                    .join(String(liveCounts.legacyFileCount))
                    .split("{1}")
                    .join(String(liveCounts.malformedFileCount))}
            </div>
          ) : null}
          {liveCounts ? (
            <div
              style={{ marginTop: "4px" }}
              data-testid="design-tpl-editor-legacy-live-kinds"
            >
              {DESIGN_MSG.LEGACY_BANNER_LIVE_KINDS.split("{0}")
                .join(String(liveCounts.widgetCount))
                .split("{1}")
                .join(String(liveCounts.pageCount))
                .split("{2}")
                .join(String(liveCounts.gadgetCount))}
            </div>
          ) : null}
          {liveCounts && liveProvenance ? (
            <div
              style={{ marginTop: "4px" }}
              data-testid="design-tpl-editor-legacy-live-provenance"
            >
              {DESIGN_MSG.LEGACY_BANNER_LIVE_PROVENANCE.split("{0}").join(
                liveProvenance,
              )}
            </div>
          ) : null}
          {liveCounts && liveCounts.stale ? (
            <div
              style={{ marginTop: "4px" }}
              data-testid="design-tpl-editor-legacy-live-stale"
            >
              {DESIGN_MSG.LEGACY_BANNER_LIVE_STALE}
            </div>
          ) : null}
          <div
            style={{ marginTop: "4px" }}
            data-testid="design-tpl-editor-legacy-runbook"
          >
            {`${LEGACY_RUNBOOK_PAGE_TITLE} (${LEGACY_RUNBOOK_PAGE_ID}) · ${LEGACY_XSL_PAGE_TITLE} (${LEGACY_XSL_PAGE_ID})`}
          </div>
          <button
            type="button"
            data-testid="design-tpl-editor-legacy-review-assembler"
            aria-label={DESIGN_MSG.LEGACY_BANNER_REVIEW_ASSEMBLER_ARIA.split(
              "{0}",
            ).join(detail.name || idOrName)}
            onClick={reviewLegacyAssemblerOptions}
            style={{
              marginTop: "8px",
              background: "transparent",
              border: `1px solid ${catalogColors.softBorder}`,
              borderRadius: "4px",
              padding: "4px 8px",
              cursor: "pointer",
            }}
          >
            {DESIGN_MSG.LEGACY_BANNER_REVIEW_ASSEMBLER}
          </button>
        </div>
      ) : null}

      {loading && detail == null ? (
        <div data-testid="design-tpl-editor-loading">{DESIGN_MSG.EDITOR_LOADING}</div>
      ) : null}

      {detail ? (
        <>
          <header style={{ marginBottom: "16px" }}>
            <h2
              style={{ margin: "0 0 4px" }}
              data-testid="design-tpl-editor-title"
            >
              {detail.label || detail.name || idOrName}
            </h2>
            <div style={mutedCell}>
              <span style={monoCell} data-testid="design-tpl-editor-name">
                {detail.name}
                {detail.templateId != null ? ` · ${detail.templateId}` : ""}
              </span>
            </div>
            <dl style={metaGrid}>
              <dt style={{ color: catalogColors.muted }}>{DESIGN_MSG.FIELD_MIME}</dt>
              <dd style={{ margin: 0, ...monoCell }} data-testid="design-tpl-editor-mime">
                {dash(detail.mimeType)}
              </dd>
              <dt style={{ color: catalogColors.muted }}>{DESIGN_MSG.FIELD_TYPE}</dt>
              <dd style={{ margin: 0, ...monoCell }} data-testid="design-tpl-editor-type">
                {dash(detail.templateType)}
              </dd>
              <dt style={{ color: catalogColors.muted }}>
                {DESIGN_MSG.FIELD_OUTPUT_FORMAT}
              </dt>
              <dd
                style={{ margin: 0, ...monoCell }}
                data-testid="design-tpl-editor-output-format"
              >
                {dash(detail.outputFormat)}
              </dd>
              <dt style={{ color: catalogColors.muted }}>{DESIGN_MSG.FIELD_SLOTS}</dt>
              <dd style={{ margin: 0 }} data-testid="design-tpl-editor-slots">
                {detail.slots?.length ?? 0}
              </dd>
            </dl>
          </header>

          <AssemblerPicker
            value={assembler}
            disabled={busy}
            onChange={(next) => {
              setAssembler(next);
              setNotice(null);
              setValidationError(null);
            }}
          />

          <TemplateSlotsPanel
            slots={detail.slots}
            disabled={busy}
            rowErrors={slotRowErrors}
            onRowsChange={onSlotRowsChange}
          />

          <section style={{ marginBottom: "16px" }} data-testid="design-tpl-editor-bindings">
            <h3 style={{ fontSize: "1rem" }}>{DESIGN_MSG.EDITOR_BINDINGS}</h3>
            <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
              {DESIGN_MSG.EDITOR_BINDINGS_HINT}
            </p>
            {bindings.length === 0 ? (
              <p
                style={{ color: catalogColors.empty }}
                data-testid="design-tpl-editor-bindings-empty"
              >
                {DESIGN_MSG.EDITOR_BINDINGS_EMPTY}
              </p>
            ) : (
              <SimpleCatalogTable
                tableTestId="design-tpl-editor-bindings-table"
                rowTestId="design-tpl-binding-row"
                columns={[
                  DESIGN_MSG.EDITOR_COL_ORDER,
                  DESIGN_MSG.EDITOR_COL_VARIABLE,
                  DESIGN_MSG.EDITOR_COL_EXPRESSION,
                  DESIGN_MSG.EDITOR_COL_ACTIONS,
                ]}
                rows={bindings.map((b, i) => ({
                  key: `design-binding-${i}`,
                  cells: [
                    {
                      content: (
                        <input
                          type="number"
                          data-testid={`design-tpl-binding-order-${i}`}
                          style={{ ...inputStyle, width: 64 }}
                          value={b.executionOrder ?? i + 1}
                          min={1}
                          disabled={busy}
                          onChange={(e) =>
                            updateBinding(i, {
                              executionOrder: Number(e.target.value) || i + 1,
                            })
                          }
                        />
                      ),
                      style: { width: 72 },
                    },
                    <input
                      key="var"
                      data-testid={`design-tpl-binding-var-${i}`}
                      style={{ ...inputStyle, fontFamily: "monospace" }}
                      value={b.variable || ""}
                      disabled={busy}
                      onChange={(e) =>
                        updateBinding(i, { variable: e.target.value })
                      }
                    />,
                    <input
                      key="expr"
                      data-testid={`design-tpl-binding-expr-${i}`}
                      style={{ ...inputStyle, fontFamily: "monospace" }}
                      value={b.expression || ""}
                      disabled={busy}
                      onChange={(e) =>
                        updateBinding(i, { expression: e.target.value })
                      }
                    />,
                    <button
                      key="remove"
                      type="button"
                      data-testid={`design-tpl-binding-remove-${i}`}
                      disabled={busy}
                      onClick={() => removeBinding(i)}
                      style={{
                        background: "transparent",
                        border: `1px solid ${catalogColors.softBorder}`,
                        borderRadius: "4px",
                        padding: "4px 8px",
                        cursor: busy ? "not-allowed" : "pointer",
                      }}
                    >
                      {DESIGN_MSG.EDITOR_BINDING_REMOVE}
                    </button>,
                  ],
                }))}
              />
            )}
            <button
              type="button"
              data-testid="design-tpl-binding-add"
              disabled={busy}
              onClick={addBinding}
              style={{
                marginTop: 8,
                padding: "6px 12px",
                background: catalogColors.accent,
                color: "#fff",
                border: "none",
                borderRadius: "4px",
                cursor: busy ? "not-allowed" : "pointer",
              }}
            >
              {DESIGN_MSG.EDITOR_BINDING_ADD}
            </button>
          </section>

          <section style={{ marginBottom: "16px" }} data-testid="design-tpl-editor-source">
            <h3 style={{ fontSize: "1rem" }}>{DESIGN_MSG.EDITOR_SOURCE}</h3>
            {binaryTemplate ? (
              <p
                data-testid="design-tpl-editor-binary-note"
                style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
              >
                {DESIGN_MSG.EDITOR_BINARY_SOURCE_NOTE}
              </p>
            ) : (
              <>
                <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                  {DESIGN_MSG.EDITOR_SOURCE_HINT}
                </p>
                <textarea
                  data-testid="design-tpl-editor-source-edit"
                  aria-label={DESIGN_MSG.EDITOR_SOURCE}
                  style={sourceArea}
                  value={source}
                  disabled={busy}
                  spellCheck={false}
                  onChange={(e) => {
                    setSource(e.target.value);
                    setNotice(null);
                    setValidationError(null);
                  }}
                />
              </>
            )}
          </section>

          {detail?.templateId != null ? (
            <TemplateVersionHistoryPanel
              templateId={detail.templateId}
              templateKey={idOrName}
              hasUnsavedChanges={dirty}
              refreshKey={saveTick}
              actionsDisabled={busy || deleteBusy}
              onBusyChange={setHistoryRestoreBusy}
              onRestored={({ fromRevision, snapshot }) => {
                restoreNoticeRef.current = DESIGN_MSG.HIST_RESTORED.split(
                  "{0}",
                ).join(String(fromRevision)).split("{1}").join(
                  String(snapshot.versionNumber),
                );
                setHistoryTick((n) => n + 1);
                markTemplateAssemblySaved(detail?.name || idOrName);
                setSessionStale("saved");
              }}
            />
          ) : null}

          <div style={{ marginBottom: "16px", display: "flex", gap: 8 }}>
            <button
              type="button"
              data-testid="design-tpl-editor-save"
              aria-label={DESIGN_MSG.EDITOR_SAVE}
              disabled={busy || deleteBusy || historyRestoreBusy || !dirty}
              onClick={() => void handleSave()}
              style={{
                padding: "8px 16px",
                background: dirty ? catalogColors.accent : catalogColors.disabled,
                color: "#fff",
                border: "none",
                borderRadius: "4px",
                cursor:
                  busy || deleteBusy || historyRestoreBusy || !dirty
                    ? "not-allowed"
                    : "pointer",
              }}
            >
              {DESIGN_MSG.EDITOR_SAVE}
            </button>
            <button
              type="button"
              data-testid="design-tpl-editor-delete"
              aria-label={DESIGN_MSG.EDITOR_DELETE_ARIA}
              disabled={busy || deleteBusy}
              onClick={() => {
                setDeleteError(null);
                setDeleteOpen(true);
              }}
              style={{
                padding: "8px 16px",
                background: "transparent",
                color: catalogColors.error,
                border: `1px solid ${catalogColors.error}`,
                borderRadius: "4px",
                cursor: busy || deleteBusy ? "not-allowed" : "pointer",
              }}
            >
              {DESIGN_MSG.EDITOR_DELETE}
            </button>
          </div>
        </>
      ) : null}
      <DeleteTemplateDialog
        open={deleteOpen}
        busy={deleteBusy}
        error={deleteError}
        label={deleteLabel}
        onCancel={() => {
          if (!deleteBusy) {
            setDeleteOpen(false);
            setDeleteError(null);
          }
        }}
        onConfirm={() => {
          void handleDelete();
        }}
      />
    </div>
  );
}
