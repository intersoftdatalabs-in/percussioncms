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
import { message } from "../../i18n/message";
import { ADMIN_MSG } from "../messages";
import { formatApiError, isSessionRedirectError } from "../../api/client";
import {
  DoctorForbiddenError,
  executeFixes,
  listDoctorCommands,
  listFixes,
  previewFixes,
  runDoctorCommand,
} from "../../api/admintools";
import type {
  DoctorCommandReport,
  DoctorCommandSummary,
  DoctorFixReport,
} from "../../api/admintools";

type FixPhase = "select" | "results";

function errorLabel(err: unknown): string {
  if (err instanceof DoctorForbiddenError) {
    return message(ADMIN_MSG.DOCTOR_FORBIDDEN);
  }
  return formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC));
}

/**
 * Admin &rarr; System Tools &rarr; Doctor panel (#8197).
 *
 * <p>Unifies the retired standalone RxFix tab (#8176) with install-tree
 * diagnostics and cleanups: database fix-up modules (select, preview
 * dry-run, confirm &amp; run) plus a diagnostics &amp; cleanup command
 * runner (dry-run preview by default). Every request is Admin-gated
 * server-side; a 403 renders the forbidden state.
 */
export const DoctorPanel: React.FC = () => {
  const [fixes, setFixes] = useState<string[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [fixPhase, setFixPhase] = useState<FixPhase>("select");
  const [fixReports, setFixReports] = useState<DoctorFixReport[]>([]);
  const [fixesExecuted, setFixesExecuted] = useState<boolean>(false);

  const [commands, setCommands] = useState<DoctorCommandSummary[]>([]);
  const [activeCommand, setActiveCommand] = useState<string>("");
  const [dryRun, setDryRun] = useState<boolean>(true);
  const [commandReport, setCommandReport] = useState<DoctorCommandReport | null>(null);

  const [busy, setBusy] = useState<boolean>(false);
  const [loaded, setLoaded] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const [foundFixes, foundCommands] = await Promise.all([
        listFixes(),
        listDoctorCommands(),
      ]);
      if (isMountedRef.current) {
        setFixes(foundFixes.map((f) => f.fixName).filter((n) => n));
        // Only "commands" entries run through POST /services/doctor/commands/{command};
        // repository fixes run through the fixes section endpoints (#8197).
        const runnable = foundCommands.filter((c) => c.name && c.via === "commands");
        setCommands(runnable);
        const first = runnable[0];
        if (first) {
          setActiveCommand(first.name);
        }
      }
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (isMountedRef.current) {
        setError(errorLabel(err));
      }
    } finally {
      if (isMountedRef.current) {
        setBusy(false);
        setLoaded(true);
      }
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = (fixName: string): void => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(fixName)) {
        next.delete(fixName);
      } else {
        next.add(fixName);
      }
      return next;
    });
  };

  const runFixes = async (preview: boolean): Promise<void> => {
    if (selected.size === 0) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const names = Array.from(selected);
      const result = preview ? await previewFixes(names) : await executeFixes(names);
      if (isMountedRef.current) {
        setFixReports(result);
        setFixesExecuted(!preview);
        setFixPhase("results");
      }
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (isMountedRef.current) {
        setError(errorLabel(err));
      }
    } finally {
      if (isMountedRef.current) {
        setBusy(false);
      }
    }
  };

  const resetFixes = (): void => {
    setFixPhase("select");
    setFixReports([]);
    setFixesExecuted(false);
    setSelected(new Set());
    setError(null);
  };

  const runActiveCommand = async (): Promise<void> => {
    if (!activeCommand) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const report = await runDoctorCommand(activeCommand, { dryRun });
      if (isMountedRef.current) {
        setCommandReport(report);
      }
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (isMountedRef.current) {
        setError(errorLabel(err));
      }
    } finally {
      if (isMountedRef.current) {
        setBusy(false);
      }
    }
  };

  const buttonStyle = (primary: boolean): React.CSSProperties => ({
    padding: "8px 16px",
    borderRadius: "4px",
    border: primary ? "none" : "1px solid #cbd5e1",
    backgroundColor: primary ? "#0284c7" : "#ffffff",
    color: primary ? "#ffffff" : "#334155",
    cursor: busy ? "not-allowed" : "pointer",
    opacity: busy ? 0.6 : 1,
  });

  const selectButtonStyle = (enabled: boolean): React.CSSProperties => ({
    padding: "8px 16px",
    borderRadius: "4px",
    border: "none",
    backgroundColor: "#0284c7",
    color: "#ffffff",
    cursor: busy || !enabled ? "not-allowed" : "pointer",
    opacity: busy || !enabled ? 0.6 : 1,
  });

  const resetButtonStyle: React.CSSProperties = {
    padding: "8px 16px",
    borderRadius: "4px",
    border: "1px solid #cbd5e1",
    backgroundColor: "#ffffff",
    color: "#334155",
    cursor: busy ? "not-allowed" : "pointer",
    opacity: busy ? 0.6 : 1,
  };

  return (
    <div style={{ padding: "16px" }} data-testid="perc-doctor-panel">
      <div style={{ marginBottom: "16px" }}>
        <h2 style={{ fontSize: "18px", fontWeight: 600, margin: 0 }}>
          {message(ADMIN_MSG.DOCTOR_TITLE)}
        </h2>
        <p style={{ color: "#64748b", margin: "4px 0 0 0", fontSize: "13px" }}>
          {message(ADMIN_MSG.DOCTOR_DESCRIPTION)}
        </p>
      </div>

      {error && (
        <div
          style={{
            padding: "12px",
            background: "#fef2f2",
            color: "#991b1b",
            borderRadius: "4px",
            marginBottom: "16px",
          }}
          data-testid="doctor-error"
        >
          {error}
        </div>
      )}

      <section style={{ marginBottom: "24px" }}>
        <h3 style={{ fontSize: "15px", fontWeight: 600, margin: "0 0 8px 0" }}>
          {message(ADMIN_MSG.DOCTOR_SECTION_FIXES)}
        </h3>
        {fixPhase === "select" && (
          <div>
            {!loaded ? (
              <p style={{ color: "#64748b" }} data-testid="doctor-loading">
                {message(ADMIN_MSG.LOADING)}
              </p>
            ) : fixes.length === 0 ? (
              error ? null : (
                <p style={{ color: "#64748b" }} data-testid="doctor-empty">
                  {message(ADMIN_MSG.DOCTOR_EMPTY)}
                </p>
              )
            ) : (
              <table
                style={{ borderCollapse: "collapse", marginBottom: "16px" }}
                data-testid="doctor-fix-list"
              >
                <thead>
                  <tr>
                    <th
                      style={{
                        textAlign: "left",
                        padding: "6px 8px",
                        borderBottom: "1px solid #e2e8f0",
                      }}
                    >
                      {message(ADMIN_MSG.DOCTOR_COL_FIX)}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {fixes.map((fixName, index) => (
                    <tr key={fixName} data-testid={`doctor-fix-row-${index}`}>
                      <td style={{ padding: "6px 8px" }}>
                        <label
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "8px",
                            cursor: "pointer",
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={selected.has(fixName)}
                            onChange={() => toggle(fixName)}
                            data-testid={`doctor-fix-checkbox-${index}`}
                          />
                          <span style={{ fontSize: "13px" }}>{fixName}</span>
                        </label>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                onClick={() => void runFixes(true)}
                disabled={busy || selected.size === 0}
                style={selectButtonStyle(selected.size > 0)}
                data-testid="doctor-preview-btn"
              >
                {message(ADMIN_MSG.DOCTOR_PREVIEW)}
              </button>
            </div>
          </div>
        )}

        {fixPhase === "results" && (
          <div data-testid="doctor-results">
            {fixReports.length === 0 ? (
              <p style={{ color: "#166534" }}>{message(ADMIN_MSG.DOCTOR_NO_CHANGES)}</p>
            ) : (
              fixReports.map((report, index) => (
                <div
                  key={`${report.fixName}-${index}`}
                  style={{
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    borderRadius: "8px",
                    padding: "12px",
                    marginBottom: "12px",
                  }}
                  data-testid={`doctor-report-${index}`}
                >
                  <h4 style={{ fontSize: "14px", fontWeight: 600, margin: "0 0 8px 0" }}>
                    {report.fixName}
                  </h4>
                  {report.results.length === 0 ? (
                    <p style={{ color: "#64748b", fontSize: "13px", margin: 0 }}>
                      {message(ADMIN_MSG.DOCTOR_NO_CHANGES)}
                    </p>
                  ) : (
                    <table style={{ borderCollapse: "collapse", width: "100%" }}>
                      <thead>
                        <tr>
                          <th style={{ textAlign: "left", padding: "4px 8px" }}>
                            {message(ADMIN_MSG.DOCTOR_COL_STATUS)}
                          </th>
                          <th style={{ textAlign: "left", padding: "4px 8px" }}>
                            {message(ADMIN_MSG.DOCTOR_COL_ITEM)}
                          </th>
                          <th style={{ textAlign: "left", padding: "4px 8px" }}>
                            {message(ADMIN_MSG.DOCTOR_COL_MESSAGE)}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.results.map((result, rIndex) => (
                          <tr key={rIndex}>
                            <td style={{ padding: "4px 8px", fontSize: "12px" }}>
                              {result.status}
                            </td>
                            <td style={{ padding: "4px 8px", fontSize: "12px" }}>
                              {result.itemId}
                            </td>
                            <td style={{ padding: "4px 8px", fontSize: "12px" }}>
                              {result.message}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              ))
            )}

            <div style={{ display: "flex", gap: "8px" }}>
              {!fixesExecuted && (
                <button
                  type="button"
                  onClick={() => void runFixes(false)}
                  disabled={busy}
                  style={buttonStyle(true)}
                  data-testid="doctor-execute-btn"
                >
                  {message(ADMIN_MSG.DOCTOR_EXECUTE)}
                </button>
              )}
              <button
                type="button"
                onClick={resetFixes}
                disabled={busy}
                style={resetButtonStyle}
                data-testid="doctor-reset-btn"
              >
                {message(ADMIN_MSG.DOCTOR_RESET)}
              </button>
            </div>
          </div>
        )}
      </section>

      <section>
        <h3 style={{ fontSize: "15px", fontWeight: 600, margin: "0 0 8px 0" }}>
          {message(ADMIN_MSG.DOCTOR_SECTION_COMMANDS)}
        </h3>
        {!loaded ? (
          <p style={{ color: "#64748b" }} data-testid="doctor-commands-loading">
            {message(ADMIN_MSG.LOADING)}
          </p>
        ) : commands.length === 0 ? (
          error ? null : (
            <p style={{ color: "#64748b" }} data-testid="doctor-commands-empty">
              {message(ADMIN_MSG.DOCTOR_NO_COMMANDS)}
            </p>
          )
        ) : (
          <div>
            <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
              <select
                value={activeCommand}
                onChange={(e) => setActiveCommand(e.target.value)}
                disabled={busy}
                data-testid="doctor-command-select"
                style={{ padding: "8px", borderRadius: "4px", border: "1px solid #cbd5e1" }}
              >
                {commands.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  fontSize: "13px",
                  color: "#334155",
                }}
              >
                <input
                  type="checkbox"
                  checked={dryRun}
                  onChange={(e) => setDryRun(e.target.checked)}
                  disabled={busy}
                  data-testid="doctor-dryrun-checkbox"
                />
                {message(ADMIN_MSG.DOCTOR_DRY_RUN)}
              </label>
              <button
                type="button"
                onClick={() => void runActiveCommand()}
                disabled={busy || !activeCommand}
                style={selectButtonStyle(Boolean(activeCommand))}
                data-testid="doctor-run-btn"
              >
                {message(ADMIN_MSG.DOCTOR_RUN)}
              </button>
            </div>
            <p style={{ color: "#64748b", margin: "8px 0 0 0", fontSize: "12px" }}>
              {commands.find((c) => c.name === activeCommand)?.description ?? ""}
            </p>
            {commandReport !== null && (
              <div style={{ marginTop: "12px" }} data-testid="doctor-command-results">
                <p style={{ fontSize: "13px", color: "#334155", margin: "0 0 8px 0" }}>
                  {commandReport.command} · dry-run=
                  {String(commandReport.dryRun)} · candidates=
                  {commandReport.candidateCount} · failed=
                  {commandReport.failedCount}
                </p>
                {commandReport.entries.length === 0 ? (
                  <p style={{ color: "#64748b", fontSize: "13px", margin: 0 }}>
                    {message(ADMIN_MSG.DOCTOR_NO_CHANGES)}
                  </p>
                ) : (
                  <table style={{ borderCollapse: "collapse", width: "100%" }}>
                    <thead>
                      <tr>
                        <th style={{ textAlign: "left", padding: "4px 8px" }}>
                          {message(ADMIN_MSG.DOCTOR_COL_STATUS)}
                        </th>
                        <th style={{ textAlign: "left", padding: "4px 8px" }}>
                          {message(ADMIN_MSG.DOCTOR_COL_PATH)}
                        </th>
                        <th style={{ textAlign: "left", padding: "4px 8px" }}>
                          {message(ADMIN_MSG.DOCTOR_COL_DETAIL)}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {commandReport.entries.map((entry, eIndex) => (
                        <tr key={eIndex} data-testid={`doctor-command-row-${eIndex}`}>
                          <td style={{ padding: "4px 8px", fontSize: "12px" }}>
                            {entry.status}
                          </td>
                          <td style={{ padding: "4px 8px", fontSize: "12px" }}>
                            {entry.path}
                          </td>
                          <td style={{ padding: "4px 8px", fontSize: "12px" }}>
                            {entry.detail}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
