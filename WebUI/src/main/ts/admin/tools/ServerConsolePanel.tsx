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

import React, { useCallback, useRef, useState } from "react";
import {
  executeServerConsoleCommand,
  ServerConsoleCommandError,
  ServerConsoleForbiddenError,
  type ServerConsoleResult,
} from "../../api/adminconsole";
import { formatApiError, isSessionRedirectError } from "../../api/client";
import { message } from "../../i18n/message";
import { ADMIN_MSG } from "../messages";

export type ConsoleHistoryEntry = {
  id: number;
  command: string;
  result: ServerConsoleResult;
};

const inputStyle: React.CSSProperties = {
  flex: 1,
  minWidth: 0,
  padding: "8px 12px",
  border: "1px solid #cbd5e1",
  borderRadius: 6,
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
  fontSize: 13,
};

const buttonStyle: React.CSSProperties = {
  padding: "8px 16px",
  border: "1px solid #cbd5e1",
  borderRadius: 6,
  background: "#f8fafc",
  cursor: "pointer",
  fontSize: 13,
};

const runButtonStyle: React.CSSProperties = {
  ...buttonStyle,
  background: "#0284c7",
  borderColor: "#0284c7",
  color: "#fff",
  fontWeight: 600,
};

const outputStyle: React.CSSProperties = {
  marginTop: 12,
  maxHeight: 320,
  overflowY: "auto",
  background: "#0f172a",
  color: "#e2e8f0",
  borderRadius: 6,
  padding: "12px 16px",
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
  fontSize: 12,
  whiteSpace: "pre-wrap",
  wordBreak: "break-word",
};

/**
 * React Server Console panel (#8175) — replaces {@code ui/admin/console.jsp}.
 * Command input with Enter-to-run, append-output toggle, command history,
 * and clear/copy controls. Admin role enforced server-side (403 otherwise).
 */
export const ServerConsolePanel: React.FC = () => {
  const [command, setCommand] = useState("");
  const [appendOutput, setAppendOutput] = useState(true);
  const [history, setHistory] = useState<ConsoleHistoryEntry[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idRef = useRef(0);
  const outputRef = useRef<HTMLDivElement | null>(null);

  const scrollOutputToEnd = useCallback(() => {
    const el = outputRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, []);

  const runCommand = useCallback(async () => {
    const trimmed = command.trim();
    if (!trimmed || running) {
      return;
    }
    setRunning(true);
    setError(null);
    try {
      const result = await executeServerConsoleCommand(trimmed);
      idRef.current += 1;
      const entry: ConsoleHistoryEntry = {
        id: idRef.current,
        command: trimmed,
        result,
      };
      setHistory((prev) =>
        appendOutput ? [...prev, entry].slice(-50) : [entry],
      );
      setCommand("");
      requestAnimationFrame(scrollOutputToEnd);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        // Session redirect navigates away — do not surface or rethrow
        // (matches AuthReadinessPanel/SecurityAuditLogViewer; avoids an
        // unhandled rejection from the void runCommand() call sites).
        return;
      }
      if (
        err instanceof ServerConsoleForbiddenError ||
        err instanceof ServerConsoleCommandError
      ) {
        setError(err.message);
      } else {
        setError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
      }
    } finally {
      setRunning(false);
    }
  }, [appendOutput, command, running, scrollOutputToEnd]);

  const onKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        void runCommand();
      }
    },
    [runCommand],
  );

  const clearHistory = useCallback(() => {
    setHistory([]);
    setError(null);
  }, []);

  const copyOutput = useCallback(async () => {
    const text = history
      .map(
        (h) =>
          `> ${h.command}\n${h.result.resultText ?? ""}\n[${h.result.resultCode ?? "?"}]`,
      )
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard unavailable (permissions / insecure context) — non-fatal.
    }
  }, [history]);

  return (
    <div
      className="perc-server-console"
      data-testid="perc-server-console"
      style={{ padding: "4px 0" }}
    >
      <p style={{ color: "#475569", margin: "0 0 12px" }}>
        {message(ADMIN_MSG.SERVER_CONSOLE_DESCRIPTION)}
      </p>
      <div style={{ display: "flex", gap: 8 }}>
        <label
          htmlFor="perc-server-console-command"
          style={{
            position: "absolute",
            width: 1,
            height: 1,
            overflow: "hidden",
            clip: "rect(0 0 0 0)",
            whiteSpace: "nowrap",
          }}
        >
          {message(ADMIN_MSG.SERVER_CONSOLE_COMMAND_LABEL)}
        </label>
        <input
          id="perc-server-console-command"
          data-testid="server-console-command"
          style={inputStyle}
          value={command}
          onChange={(e) => setCommand(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={message(ADMIN_MSG.SERVER_CONSOLE_PLACEHOLDER)}
          disabled={running}
          autoComplete="off"
          spellCheck={false}
        />
        <button
          type="button"
          data-testid="server-console-run"
          style={runButtonStyle}
          onClick={() => void runCommand()}
          disabled={running || !command.trim()}
        >
          {running
            ? message(ADMIN_MSG.SERVER_CONSOLE_RUNNING)
            : message(ADMIN_MSG.SERVER_CONSOLE_RUN)}
        </button>
      </div>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "8px 16px",
          alignItems: "center",
          marginTop: 8,
        }}
      >
        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            fontSize: 13,
            color: "#475569",
          }}
        >
          <input
            type="checkbox"
            data-testid="server-console-append"
            checked={appendOutput}
            onChange={(e) => setAppendOutput(e.target.checked)}
          />
          {message(ADMIN_MSG.SERVER_CONSOLE_APPEND)}
        </label>
        <button
          type="button"
          data-testid="server-console-clear"
          style={buttonStyle}
          onClick={clearHistory}
          disabled={history.length === 0}
        >
          {message(ADMIN_MSG.SERVER_CONSOLE_CLEAR)}
        </button>
        <button
          type="button"
          data-testid="server-console-copy"
          style={buttonStyle}
          onClick={() => void copyOutput()}
          disabled={history.length === 0}
        >
          {message(ADMIN_MSG.SERVER_CONSOLE_COPY)}
        </button>
      </div>
      {error && (
        <p
          role="alert"
          data-testid="server-console-error"
          style={{ color: "#b91c1c", marginTop: 12 }}
        >
          {error}
        </p>
      )}
      <div
        ref={outputRef}
        data-testid="server-console-output"
        style={outputStyle}
        aria-live="polite"
      >
        {history.length === 0 ? (
          <span style={{ color: "#64748b" }}>
            {message(ADMIN_MSG.SERVER_CONSOLE_EMPTY)}
          </span>
        ) : (
          history.map((h) => (
            <div key={h.id} data-testid={`server-console-entry-${h.id}`}>
              <div style={{ color: "#7dd3fc" }}>&gt; {h.command}</div>
              <div
                style={{
                  color: h.result.success === false ? "#fca5a5" : "#e2e8f0",
                }}
              >
                {h.result.resultText || `(${h.result.resultCode ?? "?"})`}
              </div>
            </div>
          ))
        )}
      </div>
      {history.length > 0 && (
        <div
          data-testid="server-console-history-count"
          style={{ marginTop: 8, fontSize: 12, color: "#64748b" }}
        >
          {message(ADMIN_MSG.SERVER_CONSOLE_HISTORY, [String(history.length)])}
        </div>
      )}
    </div>
  );
};
