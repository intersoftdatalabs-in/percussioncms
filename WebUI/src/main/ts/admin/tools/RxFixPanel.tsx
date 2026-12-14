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
  executeFixes,
  listFixes,
  previewFixes,
  RxFixForbiddenError,
} from "../../api/admintools";
import type { RxFixReport } from "../../api/admintools";

type Phase = "select" | "results";

function errorLabel(err: unknown): string {
  if (err instanceof RxFixForbiddenError) {
    return message(ADMIN_MSG.RXFIX_FORBIDDEN);
  }
  return formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC));
}

/**
 * Admin &rarr; System Tools &rarr; Database Fix (RxFix) panel (#8176).
 *
 * <p>Replaces the retired {@code RxFix.jsp}/{@code RxFixPreview.jsp} JSF flow:
 * choose fixes, preview (dry run), then confirm and run. Every request is
 * Admin-gated server-side; a 403 renders the forbidden state.
 */
export const RxFixPanel: React.FC = () => {
  const [fixes, setFixes] = useState<string[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [phase, setPhase] = useState<Phase>("select");
  const [reports, setReports] = useState<RxFixReport[]>([]);
  const [executed, setExecuted] = useState<boolean>(false);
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
      const found = await listFixes();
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

  const run = async (preview: boolean): Promise<void> => {
    if (selected.size === 0) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const names = Array.from(selected);
      const result = preview ? await previewFixes(names) : await executeFixes(names);
      if (isMountedRef.current) {
        setReports(result);
        setExecuted(!preview);
        setPhase("results");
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

  const reset = (): void => {
    setPhase("select");
    setReports([]);
    setExecuted(false);
    setSelected(new Set());
    setError(null);
  };

  const buttonStyle = (primary: boolean): React.CSSProperties => ({
    padding: "8px 16px",
    borderRadius: "4px",
    border: primary ? "none" : "1px solid #cbd5e1",
    backgroundColor: primary ? "#0284c7" : "#ffffff",
    color: primary ? "#ffffff" : "#334155",
    cursor: busy || selected.size === 0 ? "not-allowed" : "pointer",
    opacity: busy || selected.size === 0 ? 0.6 : 1,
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
    <div style={{ padding: "16px" }} data-testid="perc-rxfix-panel">
      <div style={{ marginBottom: "16px" }}>
        <h2 style={{ fontSize: "18px", fontWeight: 600, margin: 0 }}>
          {message(ADMIN_MSG.RXFIX_TITLE)}
        </h2>
        <p style={{ color: "#64748b", margin: "4px 0 0 0", fontSize: "13px" }}>
          {message(ADMIN_MSG.RXFIX_DESCRIPTION)}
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
          data-testid="rxfix-error"
        >
          {error}
        </div>
      )}

      {phase === "select" && (
        <div>
          {!loaded ? (
            <p style={{ color: "#64748b" }} data-testid="rxfix-loading">
              {message(ADMIN_MSG.LOADING)}
            </p>
          ) : fixes.length === 0 ? (
            error ? null : (
              <p style={{ color: "#64748b" }} data-testid="rxfix-empty">
                {message(ADMIN_MSG.RXFIX_EMPTY)}
              </p>
            )
          ) : (
            <table
              style={{ borderCollapse: "collapse", marginBottom: "16px" }}
              data-testid="rxfix-fix-list"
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
                    {message(ADMIN_MSG.RXFIX_COL_FIX)}
                  </th>
                </tr>
              </thead>
              <tbody>
                {fixes.map((fixName, index) => (
                  <tr key={fixName} data-testid={`rxfix-fix-row-${index}`}>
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
                          data-testid={`rxfix-fix-checkbox-${index}`}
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
              onClick={() => void run(true)}
              disabled={busy || selected.size === 0}
              style={buttonStyle(true)}
              data-testid="rxfix-preview-btn"
            >
              {message(ADMIN_MSG.RXFIX_PREVIEW)}
            </button>
          </div>
        </div>
      )}

      {phase === "results" && (
        <div data-testid="rxfix-results">
          {reports.length === 0 ? (
            <p style={{ color: "#166534" }}>{message(ADMIN_MSG.RXFIX_NO_CHANGES)}</p>
          ) : (
            reports.map((report, index) => (
              <div
                key={`${report.fixName}-${index}`}
                style={{
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  borderRadius: "8px",
                  padding: "12px",
                  marginBottom: "12px",
                }}
                data-testid={`rxfix-report-${index}`}
              >
                <h3 style={{ fontSize: "14px", fontWeight: 600, margin: "0 0 8px 0" }}>
                  {report.fixName}
                </h3>
                {report.results.length === 0 ? (
                  <p style={{ color: "#64748b", fontSize: "13px", margin: 0 }}>
                    {message(ADMIN_MSG.RXFIX_NO_CHANGES)}
                  </p>
                ) : (
                  <table style={{ borderCollapse: "collapse", width: "100%" }}>
                    <thead>
                      <tr>
                        <th style={{ textAlign: "left", padding: "4px 8px" }}>
                          {message(ADMIN_MSG.RXFIX_COL_STATUS)}
                        </th>
                        <th style={{ textAlign: "left", padding: "4px 8px" }}>
                          {message(ADMIN_MSG.RXFIX_COL_ITEM)}
                        </th>
                        <th style={{ textAlign: "left", padding: "4px 8px" }}>
                          {message(ADMIN_MSG.RXFIX_COL_MESSAGE)}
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
            {!executed && (
              <button
                type="button"
                onClick={() => void run(false)}
                disabled={busy}
                style={buttonStyle(true)}
                data-testid="rxfix-execute-btn"
              >
                {message(ADMIN_MSG.RXFIX_EXECUTE)}
              </button>
            )}
            <button
              type="button"
              onClick={reset}
              disabled={busy}
              style={resetButtonStyle}
              data-testid="rxfix-reset-btn"
            >
              {message(ADMIN_MSG.RXFIX_RESET)}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
