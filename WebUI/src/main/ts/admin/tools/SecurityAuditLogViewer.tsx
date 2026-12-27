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

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AUDIT_LOG_PAGE_SIZE_OPTIONS,
  AuditLogForbiddenError,
  DEFAULT_AUDIT_LOG_PAGE_SIZE,
  datetimeLocalToIso,
  downloadAuditLogExport,
  exportAuditLog,
  getAuditLogEntry,
  queryAuditLogEntries,
  type AuditLogExportFormat,
  type SystemAuditLogEntry,
} from "../../api/auditlog";
import { formatApiError, isSessionRedirectError } from "../../api/client";
import { message } from "../../i18n/message";
import { ADMIN_MSG } from "../messages";
import {
  SimpleCatalogTable,
  type SimpleCatalogRow,
} from "../../components/CatalogTable";

export type AuditLogFilterDraft = {
  fromLocal: string;
  toLocal: string;
  module: string;
  eventType: string;
  outcome: string;
  actor: string;
};

const EMPTY_FILTERS: AuditLogFilterDraft = {
  fromLocal: "",
  toLocal: "",
  module: "",
  eventType: "",
  outcome: "",
  actor: "",
};

/**
 * Quick filter presets (#9238): SSO and SCIM administration/provisioning events live under
 * dedicated {@code SSO}/{@code SCIM} audit modules, so a preset is a module filter that also
 * clears any event-type text left over from a previous module.
 */
export const AUDIT_LOG_PRESETS = [
  { id: "sso", module: "SSO" },
  { id: "scim", module: "SCIM" },
] as const;

export type AuditLogPresetId = (typeof AUDIT_LOG_PRESETS)[number]["id"];

/** Draft produced by a preset click: preset module, event type cleared, other fields kept. */
export function applyAuditLogPreset(
  draft: AuditLogFilterDraft,
  presetId: AuditLogPresetId,
): AuditLogFilterDraft {
  const preset = AUDIT_LOG_PRESETS.find((p) => p.id === presetId);
  if (!preset) {
    return { ...draft };
  }
  return { ...draft, module: preset.module, eventType: "" };
}

/**
 * Format an audit eventTime for the table. Always returns a string so Jackson
 * Instant objects cannot become a React child (RouteErrorBoundary).
 */
export function formatEventTime(value: unknown): string {
  if (value == null || value === "") {
    return "—";
  }
  if (typeof value === "string") {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) {
      return value;
    }
    return d.toLocaleString();
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString();
  }
  const rec =
    value != null && typeof value === "object"
      ? (value as Record<string, unknown>)
      : null;
  if (rec) {
    if (typeof rec.epochSecond === "number") {
      const ms =
        rec.epochSecond * 1000 +
        (typeof rec.nano === "number" ? rec.nano / 1e6 : 0);
      const d = new Date(ms);
      return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString();
    }
    if (typeof rec.seconds === "number") {
      const ms =
        rec.seconds * 1000 +
        (typeof rec.nanos === "number" ? rec.nanos / 1e6 : 0);
      const d = new Date(ms);
      return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString();
    }
  }
  return "—";
}

/**
 * Coerce a wire field to display text. Jackson / WRAP_ROOT may deliver
 * numbers (content-id targets) or objects; calling {@code .trim()} on those
 * throws and blanks the Security Audit Log via AdminSectionErrorBoundary.
 */
export function auditCellText(value: unknown): string {
  if (value == null || value === "") {
    return "";
  }
  if (typeof value === "string") {
    return value.trim();
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  const rec =
    typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  if (rec) {
    for (const key of ["text", "value", "name", "label"] as const) {
      const inner = rec[key];
      if (typeof inner === "string" && inner.trim()) {
        return inner.trim();
      }
    }
  }
  return "";
}

/** Truncate for table cells; when longer than max, keeps {@code max} chars then ellipsis. */
export function truncate(text: unknown, max = 80): string {
  const t = auditCellText(text);
  if (!t) {
    return "—";
  }
  if (t.length <= max) {
    return t;
  }
  return `${t.slice(0, max)}…`;
}

/** Apply simple {0}/{1}/… placeholders after TMX resolve (works with key fallbacks). */
export function formatAuditPageSummary(
  start: number,
  end: number,
  total: number,
): string {
  const template = message(ADMIN_MSG.AUDIT_PAGE_SUMMARY);
  return template
    .replace("{0}", String(start))
    .replace("{1}", String(end))
    .replace("{2}", String(total));
}

const filterFieldStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 4,
  minWidth: 140,
  maxWidth: 220,
};

const labelStyle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 600,
  color: "#475569",
};

const inputStyle: React.CSSProperties = {
  padding: "6px 8px",
  border: "1px solid #cbd5e1",
  borderRadius: 4,
  font: "inherit",
};

const thStyle: React.CSSProperties = {
  padding: "10px 12px",
  textAlign: "left",
  borderBottom: "2px solid #e2e8f0",
  color: "#475569",
  fontWeight: 600,
  whiteSpace: "nowrap",
};

const tdStyle: React.CSSProperties = {
  padding: "10px 12px",
  borderBottom: "1px solid #e2e8f0",
  verticalAlign: "top",
};

/**
 * Admin Security Audit Log viewer — list with filters/pagination + detail
 * panel for userMessage / logMessage (Phase 4 / #2619).
 *
 * Backed by existing REST {@code GET /services/auditlog/entries}.
 */
export const SecurityAuditLogViewer: React.FC = () => {
  const [draft, setDraft] = useState<AuditLogFilterDraft>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<AuditLogFilterDraft>(EMPTY_FILTERS);
  const [offset, setOffset] = useState(0);
  const [limit, setLimit] = useState(DEFAULT_AUDIT_LOG_PAGE_SIZE);
  const [entries, setEntries] = useState<SystemAuditLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SystemAuditLogEntry | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<AuditLogExportFormat | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const mountedRef = useRef(true);

  const loadPage = useCallback(async () => {
    setLoading(true);
    setError(null);
    setForbidden(false);
    try {
      const page = await queryAuditLogEntries({
        from: datetimeLocalToIso(applied.fromLocal),
        to: datetimeLocalToIso(applied.toLocal),
        module: applied.module,
        eventType: applied.eventType,
        outcome: applied.outcome,
        actor: applied.actor,
        offset,
        limit,
      });
      if (!mountedRef.current) {
        return;
      }
      setEntries(Array.isArray(page.entries) ? page.entries : []);
      setTotal(typeof page.total === "number" ? page.total : 0);
    } catch (err) {
      if (!mountedRef.current || isSessionRedirectError(err)) {
        return;
      }
      if (err instanceof AuditLogForbiddenError) {
        setForbidden(true);
        setEntries([]);
        setTotal(0);
        setError(message(ADMIN_MSG.AUDIT_FORBIDDEN));
      } else {
        setError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [applied, offset, limit]);

  useEffect(() => {
    mountedRef.current = true;
    void loadPage();
    return () => {
      mountedRef.current = false;
    };
  }, [loadPage]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      setDetailError(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setDetailError(null);
    void getAuditLogEntry(selectedId)
      .then((entry) => {
        if (!cancelled) {
          setDetail(entry);
        }
      })
      .catch((err) => {
        if (cancelled || isSessionRedirectError(err)) {
          return;
        }
        if (err instanceof AuditLogForbiddenError) {
          setDetailError(message(ADMIN_MSG.AUDIT_FORBIDDEN));
        } else {
          setDetailError(
            formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)),
          );
        }
        setDetail(null);
      })
      .finally(() => {
        if (!cancelled) {
          setDetailLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const onApplyFilters = (): void => {
    setApplied({ ...draft });
    setOffset(0);
    setSelectedId(null);
    setExportError(null);
  };

  const onResetFilters = (): void => {
    setDraft(EMPTY_FILTERS);
    setApplied(EMPTY_FILTERS);
    setOffset(0);
    setSelectedId(null);
    setExportError(null);
  };

  /** One-click SSO/SCIM preset (#9238): updates the draft inputs and applies immediately. */
  const onApplyPreset = (presetId: AuditLogPresetId): void => {
    const next = applyAuditLogPreset(draft, presetId);
    setDraft(next);
    setApplied(next);
    setOffset(0);
    setSelectedId(null);
    setExportError(null);
  };

  /**
   * Download the current filtered result set as CSV or JSON (#8208).
   * Preserves the applied (not draft) filters; the list endpoint's paging
   * is not sent — the server exports the full filtered set up to its clamp.
   */
  const onExport = useCallback(
    async (format: AuditLogExportFormat): Promise<void> => {
      if (exporting) {
        return;
      }
      setExporting(format);
      setExportError(null);
      try {
        const result = await exportAuditLog({
          from: datetimeLocalToIso(applied.fromLocal),
          to: datetimeLocalToIso(applied.toLocal),
          module: applied.module,
          eventType: applied.eventType,
          outcome: applied.outcome,
          actor: applied.actor,
          format,
        });
        if (!mountedRef.current) {
          return;
        }
        downloadAuditLogExport(result);
      } catch (err) {
        if (!mountedRef.current || isSessionRedirectError(err)) {
          return;
        }
        if (err instanceof AuditLogForbiddenError) {
          setExportError(message(ADMIN_MSG.AUDIT_FORBIDDEN));
        } else {
          setExportError(
            formatApiError(err, message(ADMIN_MSG.AUDIT_EXPORT_FAILED)),
          );
        }
      } finally {
        setExporting(null);
      }
    },
    [applied, exporting],
  );

  const pageStart = total === 0 ? 0 : offset + 1;
  const pageEnd = Math.min(offset + limit, total);
  const canPrev = offset > 0;
  const canNext = offset + limit < total;

  return (
    <div
      className="perc-security-audit-log"
      data-testid="perc-security-audit-log"
    >
      <header style={{ marginBottom: 16 }}>
        <h2 style={{ margin: "0 0 4px" }}>
          {message(ADMIN_MSG.AUDIT_TITLE)}
        </h2>
        <p style={{ margin: 0, color: "#64748b", fontSize: 14 }}>
          {message(ADMIN_MSG.AUDIT_DESCRIPTION)}
        </p>
      </header>

      <div
        role="group"
        aria-label={message(ADMIN_MSG.AUDIT_PRESETS_LABEL)}
        data-testid="audit-log-presets"
        style={{
          display: "flex",
          gap: 8,
          alignItems: "center",
          flexWrap: "wrap",
          marginBottom: 12,
        }}
      >
        <span style={labelStyle}>{message(ADMIN_MSG.AUDIT_PRESETS_LABEL)}</span>
        <button
          type="button"
          onClick={() => onApplyPreset("sso")}
          data-testid="audit-preset-sso"
          style={{
            padding: "6px 12px",
            background: "#fff",
            color: "#334155",
            border: "1px solid #cbd5e1",
            borderRadius: 4,
            cursor: "pointer",
          }}
        >
          {message(ADMIN_MSG.AUDIT_PRESET_SSO)}
        </button>
        <button
          type="button"
          onClick={() => onApplyPreset("scim")}
          data-testid="audit-preset-scim"
          style={{
            padding: "6px 12px",
            background: "#fff",
            color: "#334155",
            border: "1px solid #cbd5e1",
            borderRadius: 4,
            cursor: "pointer",
          }}
        >
          {message(ADMIN_MSG.AUDIT_PRESET_SCIM)}
        </button>
      </div>

      <form
        data-testid="audit-log-filters"
        onSubmit={(e) => {
          e.preventDefault();
          onApplyFilters();
        }}
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 12,
          alignItems: "flex-end",
          marginBottom: 16,
          padding: 12,
          background: "#f8fafc",
          borderRadius: 6,
          border: "1px solid #e2e8f0",
        }}
      >
        <div style={filterFieldStyle}>
          <label htmlFor="audit-from" style={labelStyle}>
            {message(ADMIN_MSG.AUDIT_FILTER_FROM)}
          </label>
          <input
            id="audit-from"
            type="datetime-local"
            value={draft.fromLocal}
            onChange={(e) =>
              setDraft((d) => ({ ...d, fromLocal: e.target.value }))
            }
            style={inputStyle}
            data-testid="audit-filter-from"
          />
        </div>
        <div style={filterFieldStyle}>
          <label htmlFor="audit-to" style={labelStyle}>
            {message(ADMIN_MSG.AUDIT_FILTER_TO)}
          </label>
          <input
            id="audit-to"
            type="datetime-local"
            value={draft.toLocal}
            onChange={(e) =>
              setDraft((d) => ({ ...d, toLocal: e.target.value }))
            }
            style={inputStyle}
            data-testid="audit-filter-to"
          />
        </div>
        <div style={filterFieldStyle}>
          <label htmlFor="audit-module" style={labelStyle}>
            {message(ADMIN_MSG.AUDIT_FILTER_MODULE)}
          </label>
          <input
            id="audit-module"
            type="text"
            value={draft.module}
            onChange={(e) =>
              setDraft((d) => ({ ...d, module: e.target.value }))
            }
            placeholder={message(ADMIN_MSG.AUDIT_FILTER_MODULE_PLACEHOLDER)}
            style={inputStyle}
            data-testid="audit-filter-module"
          />
        </div>
        <div style={filterFieldStyle}>
          <label htmlFor="audit-event-type" style={labelStyle}>
            {message(ADMIN_MSG.AUDIT_FILTER_EVENT_TYPE)}
          </label>
          <input
            id="audit-event-type"
            type="text"
            value={draft.eventType}
            onChange={(e) =>
              setDraft((d) => ({ ...d, eventType: e.target.value }))
            }
            style={inputStyle}
            data-testid="audit-filter-event-type"
          />
        </div>
        <div style={filterFieldStyle}>
          <label htmlFor="audit-outcome" style={labelStyle}>
            {message(ADMIN_MSG.AUDIT_FILTER_OUTCOME)}
          </label>
          <select
            id="audit-outcome"
            value={draft.outcome}
            onChange={(e) =>
              setDraft((d) => ({ ...d, outcome: e.target.value }))
            }
            style={inputStyle}
            data-testid="audit-filter-outcome"
          >
            <option value="">{message(ADMIN_MSG.AUDIT_FILTER_ALL)}</option>
            <option value="SUCCESS">SUCCESS</option>
            <option value="FAILURE">FAILURE</option>
          </select>
        </div>
        <div style={filterFieldStyle}>
          <label htmlFor="audit-actor" style={labelStyle}>
            {message(ADMIN_MSG.AUDIT_FILTER_ACTOR)}
          </label>
          <input
            id="audit-actor"
            type="text"
            value={draft.actor}
            onChange={(e) =>
              setDraft((d) => ({ ...d, actor: e.target.value }))
            }
            style={inputStyle}
            data-testid="audit-filter-actor"
          />
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="submit"
            className="perc-button-primary"
            data-testid="audit-filter-apply"
            style={{
              padding: "8px 14px",
              background: "#0284c7",
              color: "#fff",
              border: "none",
              borderRadius: 4,
              cursor: "pointer",
              fontWeight: 600,
            }}
          >
            {message(ADMIN_MSG.AUDIT_APPLY_FILTERS)}
          </button>
          <button
            type="button"
            onClick={onResetFilters}
            data-testid="audit-filter-reset"
            style={{
              padding: "8px 14px",
              background: "#fff",
              color: "#334155",
              border: "1px solid #cbd5e1",
              borderRadius: 4,
              cursor: "pointer",
            }}
          >
            {message(ADMIN_MSG.AUDIT_RESET_FILTERS)}
          </button>
        </div>
      </form>

      {error && (
        <div
          role="alert"
          style={{
            color: forbidden ? "#b45309" : "#b91c1c",
            background: forbidden ? "#fffbeb" : "#fef2f2",
            border: `1px solid ${forbidden ? "#fcd34d" : "#fecaca"}`,
            padding: "10px 12px",
            borderRadius: 4,
            marginBottom: 12,
          }}
          data-testid="audit-log-error"
        >
          {error}
        </div>
      )}

      <div
        role="group"
        aria-label={message(ADMIN_MSG.AUDIT_EXPORT_LABEL)}
        data-testid="audit-log-export"
        style={{
          display: "flex",
          gap: 8,
          alignItems: "center",
          flexWrap: "wrap",
          marginBottom: 12,
        }}
      >
        <button
          type="button"
          disabled={exporting !== null || loading}
          onClick={() => void onExport("csv")}
          aria-busy={exporting === "csv"}
          data-testid="audit-export-csv"
          style={{
            padding: "6px 12px",
            background: "#fff",
            color: "#334155",
            border: "1px solid #cbd5e1",
            borderRadius: 4,
            cursor: exporting !== null || loading ? "not-allowed" : "pointer",
          }}
        >
          {exporting === "csv"
            ? message(ADMIN_MSG.AUDIT_EXPORTING)
            : message(ADMIN_MSG.AUDIT_EXPORT_CSV)}
        </button>
        <button
          type="button"
          disabled={exporting !== null || loading}
          onClick={() => void onExport("json")}
          aria-busy={exporting === "json"}
          data-testid="audit-export-json"
          style={{
            padding: "6px 12px",
            background: "#fff",
            color: "#334155",
            border: "1px solid #cbd5e1",
            borderRadius: 4,
            cursor: exporting !== null || loading ? "not-allowed" : "pointer",
          }}
        >
          {exporting === "json"
            ? message(ADMIN_MSG.AUDIT_EXPORTING)
            : message(ADMIN_MSG.AUDIT_EXPORT_JSON)}
        </button>
      </div>

      {exportError && (
        <div
          role="alert"
          style={{
            color: "#b91c1c",
            background: "#fef2f2",
            border: "1px solid #fecaca",
            padding: "10px 12px",
            borderRadius: 4,
            marginBottom: 12,
          }}
          data-testid="audit-export-error"
        >
          {exportError}
        </div>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: selectedId ? "minmax(0, 1fr) minmax(280px, 360px)" : "1fr",
          gap: 16,
          alignItems: "start",
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
              marginBottom: 8,
            }}
          >
            <div
              data-testid="audit-log-page-summary"
              style={{ fontSize: 13, color: "#475569" }}
            >
              {loading
                ? message(ADMIN_MSG.LOADING)
                : formatAuditPageSummary(pageStart, pageEnd, total)}
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <label htmlFor="audit-page-size" style={labelStyle}>
                {message(ADMIN_MSG.AUDIT_PAGE_SIZE)}
              </label>
              <select
                id="audit-page-size"
                value={limit}
                onChange={(e) => {
                  setLimit(Number(e.target.value));
                  setOffset(0);
                }}
                style={inputStyle}
                data-testid="audit-page-size"
              >
                {(AUDIT_LOG_PAGE_SIZE_OPTIONS ?? []).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!canPrev || loading}
                onClick={() => setOffset((o) => Math.max(0, o - limit))}
                data-testid="audit-page-prev"
                style={{
                  padding: "6px 10px",
                  cursor: canPrev && !loading ? "pointer" : "not-allowed",
                }}
              >
                {message(ADMIN_MSG.AUDIT_PREV)}
              </button>
              <button
                type="button"
                disabled={!canNext || loading}
                onClick={() => setOffset((o) => o + limit)}
                data-testid="audit-page-next"
                style={{
                  padding: "6px 10px",
                  cursor: canNext && !loading ? "pointer" : "not-allowed",
                }}
              >
                {message(ADMIN_MSG.AUDIT_NEXT)}
              </button>
            </div>
          </div>

          <div style={{ overflowX: "auto" }}>
            <SimpleCatalogTable
              tableTestId="audit-log-table"
              tableStyle={{ minWidth: 720 }}
              wrapInScrollContainer={false}
              rowTestId="audit-log-row"
              columns={[
                { label: message(ADMIN_MSG.AUDIT_COL_TIME), style: thStyle },
                { label: message(ADMIN_MSG.AUDIT_COL_MODULE), style: thStyle },
                { label: message(ADMIN_MSG.AUDIT_COL_EVENT_TYPE), style: thStyle },
                { label: message(ADMIN_MSG.AUDIT_COL_OUTCOME), style: thStyle },
                { label: message(ADMIN_MSG.AUDIT_COL_ACTOR), style: thStyle },
                { label: message(ADMIN_MSG.AUDIT_COL_TARGET), style: thStyle },
                { label: message(ADMIN_MSG.AUDIT_COL_USER_MESSAGE), style: thStyle },
              ]}
              rows={
                !loading && entries.length === 0
                  ? [
                      {
                        key: "empty",
                        testId: null,
                        cells: [
                          {
                            content: message(ADMIN_MSG.AUDIT_EMPTY),
                            testId: "audit-log-empty",
                            colSpan: 7,
                            style: {
                              ...tdStyle,
                              textAlign: "center",
                              color: "#94a3b8",
                            },
                          },
                        ],
                      },
                    ]
                  : (Array.isArray(entries) ? entries : []).map(
                      (row): SimpleCatalogRow => {
                        const id = row.auditId ?? "";
                        const selected = id !== "" && id === selectedId;
                        return {
                          key: id || `${row.eventTime}-${row.actor}`,
                          testId: id ? `audit-log-row-${id}` : "audit-log-row",
                          dataAttrs: { "data-audit-id": id || undefined },
                          onClick: id ? () => setSelectedId(id) : undefined,
                          tabIndex: id ? 0 : undefined,
                          role: "button",
                          ariaSelected: selected,
                          style: {
                            cursor: id ? "pointer" : "default",
                            background: selected ? "#e0f2fe" : undefined,
                          },
                          cells: [
                            { content: formatEventTime(row.eventTime), style: tdStyle },
                            {
                              content: auditCellText(row.moduleCode) || "—",
                              style: tdStyle,
                            },
                            {
                              content: auditCellText(row.eventType) || "—",
                              style: tdStyle,
                            },
                            {
                              content: auditCellText(row.outcome) || "—",
                              style: tdStyle,
                            },
                            { content: auditCellText(row.actor) || "—", style: tdStyle },
                            { content: truncate(row.target, 40), style: tdStyle },
                            { content: truncate(row.userMessage, 60), style: tdStyle },
                          ],
                        };
                      },
                    )
              }
            />
          </div>
        </div>

        {selectedId && (
          <aside
            data-testid="audit-log-detail"
            aria-label={message(ADMIN_MSG.AUDIT_DETAIL_TITLE)}
            style={{
              border: "1px solid #e2e8f0",
              borderRadius: 6,
              padding: 12,
              background: "#fff",
              position: "sticky",
              top: 8,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 12,
              }}
            >
              <h3 style={{ margin: 0, fontSize: 16 }}>
                {message(ADMIN_MSG.AUDIT_DETAIL_TITLE)}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                data-testid="audit-detail-close"
                aria-label={message(ADMIN_MSG.CANCEL)}
                style={{
                  border: "none",
                  background: "transparent",
                  cursor: "pointer",
                  fontSize: 18,
                  lineHeight: 1,
                }}
              >
                ×
              </button>
            </div>
            {detailLoading && (
              <div data-testid="audit-detail-loading">
                {message(ADMIN_MSG.LOADING)}
              </div>
            )}
            {detailError && (
              <div role="alert" data-testid="audit-detail-error" style={{ color: "#b91c1c" }}>
                {detailError}
              </div>
            )}
            {!detailLoading && detail && (
              <dl
                style={{
                  margin: 0,
                  display: "grid",
                  gridTemplateColumns: "auto 1fr",
                  gap: "6px 10px",
                  fontSize: 13,
                }}
                data-testid="audit-detail-fields"
              >
                <DetailRow
                  label={message(ADMIN_MSG.AUDIT_COL_ID)}
                  value={detail.auditId}
                  testId="audit-detail-id"
                />
                <DetailRow
                  label={message(ADMIN_MSG.AUDIT_COL_TIME)}
                  value={formatEventTime(detail.eventTime)}
                />
                <DetailRow
                  label={message(ADMIN_MSG.AUDIT_COL_MODULE)}
                  value={detail.moduleCode}
                />
                <DetailRow
                  label={message(ADMIN_MSG.AUDIT_COL_EVENT_TYPE)}
                  value={detail.eventType}
                />
                <DetailRow
                  label={message(ADMIN_MSG.AUDIT_COL_OUTCOME)}
                  value={detail.outcome}
                />
                <DetailRow
                  label={message(ADMIN_MSG.AUDIT_COL_ACTOR)}
                  value={detail.actor}
                />
                <DetailRow
                  label={message(ADMIN_MSG.AUDIT_COL_TARGET)}
                  value={detail.target}
                />
                <DetailRow
                  label={message(ADMIN_MSG.AUDIT_COL_SOURCE_IP)}
                  value={detail.sourceIp}
                />
                <DetailRow
                  label={message(ADMIN_MSG.AUDIT_COL_SERVER)}
                  value={detail.serverNode}
                />
                <dt style={{ fontWeight: 600, gridColumn: "1 / -1", marginTop: 8 }}>
                  {message(ADMIN_MSG.AUDIT_COL_USER_MESSAGE)}
                </dt>
                <dd
                  style={{
                    gridColumn: "1 / -1",
                    margin: 0,
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                    background: "#f8fafc",
                    padding: 8,
                    borderRadius: 4,
                  }}
                  data-testid="audit-detail-user-message"
                >
                  {auditCellText(detail.userMessage) || "—"}
                </dd>
                <dt style={{ fontWeight: 600, gridColumn: "1 / -1", marginTop: 8 }}>
                  {message(ADMIN_MSG.AUDIT_COL_LOG_MESSAGE)}
                </dt>
                <dd
                  style={{
                    gridColumn: "1 / -1",
                    margin: 0,
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                    fontFamily: "ui-monospace, monospace",
                    fontSize: 12,
                    background: "#0f172a",
                    color: "#e2e8f0",
                    padding: 8,
                    borderRadius: 4,
                  }}
                  data-testid="audit-detail-log-message"
                >
                  {auditCellText(detail.logMessage) || "—"}
                </dd>
              </dl>
            )}
          </aside>
        )}
      </div>
    </div>
  );
};

function DetailRow({
  label,
  value,
  testId,
}: {
  label: string;
  value?: unknown;
  testId?: string;
}): React.ReactElement {
  const text = auditCellText(value);
  return (
    <>
      <dt style={{ fontWeight: 600, color: "#64748b" }}>{label}</dt>
      <dd style={{ margin: 0 }} data-testid={testId}>
        {text || "—"}
      </dd>
    </>
  );
}
