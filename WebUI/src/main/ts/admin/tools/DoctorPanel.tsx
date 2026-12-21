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
  executeDoctorFixes,
  listDoctorCommands,
  listDoctorFixes,
  previewDoctorFixes,
  runDoctorCommand,
} from "../../api/admintools";
import type {
  DoctorCommandReport,
  DoctorCommandSummary,
  DoctorFixReport,
} from "../../api/admintools";
import { SimpleCatalogTable } from "../../components/CatalogTable";

type FixPhase = "select" | "results";

function errorLabel(err: unknown): string {
  if (err instanceof DoctorForbiddenError) {
    return message(ADMIN_MSG.DOCTOR_FORBIDDEN);
  }
  return formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC));
}

function commandSummary(report: DoctorCommandReport): string {
  const parts = [`command=${report.command}`, `dryRun=${report.dryRun}`];
  if (report.healthy !== null) {
    parts.push(`healthy=${report.healthy}`);
  }
  if (report.checkCount > 0) {
    parts.push(
      `checks=${report.checkCount}`,
      `pass=${report.passCount}`,
      `warn=${report.warnCount}`,
      `fail=${report.failCount}`,
    );
  }
  if (report.skipCount > 0) {
    parts.push(`skip=${report.skipCount}`);
  }
  if (report.candidateCount > 0) {
    parts.push(`candidates=${report.candidateCount}`);
  }
  if (report.changedCount > 0) {
    parts.push(`changed=${report.changedCount}`);
  }
  if (report.wouldChangeCount > 0) {
    parts.push(`wouldChange=${report.wouldChangeCount}`);
  }
  if (report.failedCount > 0) {
    parts.push(`failed=${report.failedCount}`);
  }
  if (report.totalBytes > 0) {
    parts.push(`bytes=${report.totalBytes}`);
  }
  return parts.join(" ");
}

/**
 * Admin &rarr; System Tools &rarr; Doctor panel (#8197).
 *
 * <p>Unified replacement for the standalone RxFix panel: runs doctor
 * diagnostics and cleanups (preview/dry-run first, then confirm &amp; apply for
 * mutating commands) and the folded PSRxFix repository/DB fix modules (select,
 * preview, confirm &amp; run). Every request is Admin-gated server-side; a 403
 * renders the forbidden state.
 */
export const DoctorPanel: React.FC = () => {
  const [commands, setCommands] = useState<DoctorCommandSummary[]>([]);
  const [selectedCommand, setSelectedCommand] = useState<string>("");
  const [commandsLoaded, setCommandsLoaded] = useState<boolean>(false);
  const [commandBusy, setCommandBusy] = useState<boolean>(false);
  const [commandReport, setCommandReport] = useState<DoctorCommandReport | null>(
    null,
  );
  const [previewedCommand, setPreviewedCommand] = useState<string | null>(null);

  const [fixes, setFixes] = useState<string[]>([]);
  const [selectedFixes, setSelectedFixes] = useState<Set<string>>(new Set());
  const [fixPhase, setFixPhase] = useState<FixPhase>("select");
  const [fixReports, setFixReports] = useState<DoctorFixReport[]>([]);
  const [fixExecuted, setFixExecuted] = useState<boolean>(false);
  const [fixBusy, setFixBusy] = useState<boolean>(false);
  const [fixesLoaded, setFixesLoaded] = useState<boolean>(false);

  const [error, setError] = useState<string | null>(null);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadCommands = useCallback(async () => {
    try {
      const found = await listDoctorCommands();
      if (!isMountedRef.current) {
        return;
      }
      const valid = found.filter((c) => c.name);
      setCommands(valid);
      setSelectedCommand((current) =>
        current && valid.some((c) => c.name === current)
          ? current
          : valid[0]?.name ?? "",
      );
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (isMountedRef.current) {
        setError(errorLabel(err));
      }
    } finally {
      if (isMountedRef.current) {
        setCommandsLoaded(true);
      }
    }
  }, []);

  const loadFixes = useCallback(async () => {
    try {
      const found = await listDoctorFixes();
      if (isMountedRef.current) {
        setFixes(found.map((f) => f.fixName).filter((n) => n));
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
        setFixesLoaded(true);
      }
    }
  }, []);

  useEffect(() => {
    void loadCommands();
    void loadFixes();
  }, [loadCommands, loadFixes]);

  const selectedMeta =
    commands.find((c) => c.name === selectedCommand) ?? null;

  const onSelectCommand = (name: string): void => {
    setSelectedCommand(name);
    setCommandReport(null);
    setPreviewedCommand(null);
    setError(null);
  };

  const runCommand = async (dryRun: boolean): Promise<void> => {
    if (!selectedCommand) {
      return;
    }
    setCommandBusy(true);
    setError(null);
    try {
      const report = await runDoctorCommand(selectedCommand, { dryRun });
      if (isMountedRef.current) {
        setCommandReport(report);
        setPreviewedCommand(
          dryRun && selectedMeta?.mutating ? selectedCommand : null,
        );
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
        setCommandBusy(false);
      }
    }
  };

  const toggleFix = (fixName: string): void => {
    setSelectedFixes((prev) => {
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
    if (selectedFixes.size === 0) {
      return;
    }
    setFixBusy(true);
    setError(null);
    try {
      const names = Array.from(selectedFixes);
      const result = preview
        ? await previewDoctorFixes(names)
        : await executeDoctorFixes(names);
      if (isMountedRef.current) {
        setFixReports(result);
        setFixExecuted(!preview);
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
        setFixBusy(false);
      }
    }
  };

  const resetFixes = (): void => {
    setFixPhase("select");
    setFixReports([]);
    setFixExecuted(false);
    setSelectedFixes(new Set());
    setError(null);
  };

  const buttonStyle = (primary: boolean, disabled: boolean): React.CSSProperties => ({
    padding: "8px 16px",
    borderRadius: "4px",
    border: primary ? "none" : "1px solid #cbd5e1",
    backgroundColor: primary ? "#0284c7" : "#ffffff",
    color: primary ? "#ffffff" : "#334155",
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.6 : 1,
  });

  const cellStyle: React.CSSProperties = { padding: "4px 8px", fontSize: "12px" };
  const headStyle: React.CSSProperties = { textAlign: "left", padding: "4px 8px" };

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

      <section style={{ marginBottom: "24px" }} data-testid="doctor-diagnostics">
        <h3 style={{ fontSize: "15px", fontWeight: 600, margin: "0 0 8px 0" }}>
          {message(ADMIN_MSG.DOCTOR_DIAGNOSTICS_TITLE)}
        </h3>

        {!commandsLoaded ? (
          <p style={{ color: "#64748b" }} data-testid="doctor-commands-loading">
            {message(ADMIN_MSG.DOCTOR_COMMANDS_LOADING)}
          </p>
        ) : commands.length === 0 ? (
          error ? null : (
            <p style={{ color: "#64748b" }} data-testid="doctor-commands-empty">
              {message(ADMIN_MSG.DOCTOR_COMMANDS_EMPTY)}
            </p>
          )
        ) : (
          <div>
            <label
              htmlFor="doctor-command-select"
              style={{ display: "block", fontSize: "13px", marginBottom: "4px" }}
            >
              {message(ADMIN_MSG.DOCTOR_COMMAND_LABEL)}
            </label>
            <select
              id="doctor-command-select"
              value={selectedCommand}
              onChange={(e) => onSelectCommand(e.target.value)}
              disabled={commandBusy}
              style={{ padding: "6px 8px", marginBottom: "8px" }}
              data-testid="doctor-command-select"
            >
              {commands.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
            {selectedMeta?.description && (
              <p
                style={{ color: "#64748b", margin: "0 0 8px 0", fontSize: "13px" }}
                data-testid="doctor-command-description"
              >
                {selectedMeta.description}
              </p>
            )}
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => void runCommand(true)}
                disabled={commandBusy || !selectedCommand}
                style={buttonStyle(true, commandBusy || !selectedCommand)}
                data-testid="doctor-run-command-btn"
              >
                {selectedMeta?.mutating
                  ? message(ADMIN_MSG.DOCTOR_PREVIEW_COMMAND)
                  : message(ADMIN_MSG.DOCTOR_RUN_COMMAND)}
              </button>
              {previewedCommand &&
                previewedCommand === selectedCommand &&
                selectedMeta?.mutating && (
                  <button
                    type="button"
                    onClick={() => void runCommand(false)}
                    disabled={commandBusy}
                    style={buttonStyle(true, commandBusy)}
                    data-testid="doctor-apply-command-btn"
                  >
                    {message(ADMIN_MSG.DOCTOR_APPLY_COMMAND)}
                  </button>
                )}
            </div>
          </div>
        )}

        {commandReport && (
          <div
            style={{
              marginTop: "12px",
              background: "#f8fafc",
              border: "1px solid #e2e8f0",
              borderRadius: "8px",
              padding: "12px",
            }}
            data-testid="doctor-command-report"
          >
            <div
              style={{ fontSize: "13px", marginBottom: "8px" }}
              data-testid="doctor-report-summary"
            >
              {commandSummary(commandReport)}
            </div>
            {commandReport.entries.length > 0 && (
              <SimpleCatalogTable
                tableTestId="doctor-report-entries"
                wrapInScrollContainer={false}
                rowTestId="doctor-report-row"
                columns={[
                  { label: message(ADMIN_MSG.DOCTOR_COL_STATUS), style: headStyle },
                  { label: message(ADMIN_MSG.DOCTOR_COL_ITEM), style: headStyle },
                  { label: message(ADMIN_MSG.DOCTOR_COL_MESSAGE), style: headStyle },
                ]}
                rows={commandReport.entries.map((entry, index) => ({
                  key: String(index),
                  cells: [
                    { content: entry.status, style: cellStyle },
                    {
                      content: [entry.id, entry.path].filter(Boolean).join(" "),
                      style: cellStyle,
                    },
                    {
                      content: [entry.message, entry.detail].filter(Boolean).join(" "),
                      style: cellStyle,
                    },
                  ],
                }))}
              />
            )}
          </div>
        )}
      </section>

      <section data-testid="doctor-repository-fixes">
        <h3 style={{ fontSize: "15px", fontWeight: 600, margin: "0 0 8px 0" }}>
          {message(ADMIN_MSG.DOCTOR_FIXES_TITLE)}
        </h3>
        <p style={{ color: "#64748b", margin: "0 0 12px 0", fontSize: "13px" }}>
          {message(ADMIN_MSG.DOCTOR_FIXES_DESCRIPTION)}
        </p>

        {!fixesLoaded ? (
          <p style={{ color: "#64748b" }} data-testid="doctor-fixes-loading">
            {message(ADMIN_MSG.LOADING)}
          </p>
        ) : fixes.length === 0 ? (
          error ? null : (
            <p style={{ color: "#64748b" }} data-testid="doctor-fixes-empty">
              {message(ADMIN_MSG.DOCTOR_FIXES_EMPTY)}
            </p>
          )
        ) : fixPhase === "select" ? (
          <div>
            <SimpleCatalogTable
              tableTestId="doctor-fix-list"
              tableStyle={{ marginBottom: "16px", width: "auto" }}
              wrapInScrollContainer={false}
              rowTestId="doctor-fix-row"
              columns={[
                {
                  label: message(ADMIN_MSG.DOCTOR_COL_FIX),
                  style: {
                    textAlign: "left",
                    padding: "6px 8px",
                    borderBottom: "1px solid #e2e8f0",
                  },
                },
              ]}
              rows={fixes.map((fixName, index) => ({
                key: fixName,
                cells: [
                  {
                    content: (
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
                          checked={selectedFixes.has(fixName)}
                          onChange={() => toggleFix(fixName)}
                          data-testid={`doctor-fix-checkbox-${index}`}
                        />
                        <span style={{ fontSize: "13px" }}>{fixName}</span>
                      </label>
                    ),
                    style: { padding: "6px 8px" },
                  },
                ],
              }))}
            />
            <button
              type="button"
              onClick={() => void runFixes(true)}
              disabled={fixBusy || selectedFixes.size === 0}
              style={buttonStyle(true, fixBusy || selectedFixes.size === 0)}
              data-testid="doctor-fix-preview-btn"
            >
              {message(ADMIN_MSG.DOCTOR_PREVIEW)}
            </button>
          </div>
        ) : (
          <div data-testid="doctor-fix-results">
            {fixReports.length === 0 ? (
              <p style={{ color: "#166534" }}>
                {message(ADMIN_MSG.DOCTOR_NO_CHANGES)}
              </p>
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
                  data-testid={`doctor-fix-report-${index}`}
                >
                  <h4 style={{ fontSize: "14px", fontWeight: 600, margin: "0 0 8px 0" }}>
                    {report.fixName}
                  </h4>
                  {report.results.length === 0 ? (
                    <p style={{ color: "#64748b", fontSize: "13px", margin: 0 }}>
                      {message(ADMIN_MSG.DOCTOR_NO_CHANGES)}
                    </p>
                  ) : (
                    <SimpleCatalogTable
                      tableTestId={`doctor-fix-report-table-${index}`}
                      wrapInScrollContainer={false}
                      rowTestId={`doctor-fix-report-row-${index}`}
                      columns={[
                        { label: message(ADMIN_MSG.DOCTOR_COL_STATUS), style: headStyle },
                        { label: message(ADMIN_MSG.DOCTOR_COL_ITEM), style: headStyle },
                        { label: message(ADMIN_MSG.DOCTOR_COL_MESSAGE), style: headStyle },
                      ]}
                      rows={report.results.map((result, rIndex) => ({
                        key: String(rIndex),
                        cells: [
                          { content: result.status, style: cellStyle },
                          { content: result.itemId, style: cellStyle },
                          { content: result.message, style: cellStyle },
                        ],
                      }))}
                    />
                  )}
                </div>
              ))
            )}

            <div style={{ display: "flex", gap: "8px" }}>
              {!fixExecuted && (
                <button
                  type="button"
                  onClick={() => void runFixes(false)}
                  disabled={fixBusy}
                  style={buttonStyle(true, fixBusy)}
                  data-testid="doctor-fix-execute-btn"
                >
                  {message(ADMIN_MSG.DOCTOR_EXECUTE)}
                </button>
              )}
              <button
                type="button"
                onClick={resetFixes}
                disabled={fixBusy}
                style={buttonStyle(false, fixBusy)}
                data-testid="doctor-fix-reset-btn"
              >
                {message(ADMIN_MSG.DOCTOR_RESET)}
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
