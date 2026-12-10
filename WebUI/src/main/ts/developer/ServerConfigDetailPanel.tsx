/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import React, { useEffect, useRef, useState } from "react";
import { isApiError } from "../api/client";
import {
  getServerConfigDetail,
  lockServerConfig,
  SERVER_CONFIG_DESIGN_GAPS,
  unlockServerConfig,
  updateServerConfig,
  withoutStaleServerConfigWriteGap,
} from "../api/developer/serverConfigsApi";
import type { ServerConfigDef } from "../api/developer/types";
import { catalogColors, errorAlert, metaGrid, monoCell } from "./catalogStyles";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";
import {
  DeveloperObjectEditor,
  type DeveloperObjectTab,
} from "./DeveloperObjectEditor";
import { useDeveloperDetailActive } from "./DeveloperShellContext";

const fieldStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: "4px",
  marginBottom: "12px",
};

const textareaStyle: React.CSSProperties = {
  padding: "8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  font: "inherit",
  fontFamily: "monospace",
  minHeight: "16rem",
  maxHeight: "28rem",
  overflow: "auto",
  whiteSpace: "pre",
  wordBreak: "normal",
};

export function ServerConfigDetailPanel({
  name,
  onBack,
  onSaved,
}: {
  name: string;
  onBack: () => void;
  onSaved?: (detail: ServerConfigDef) => void;
}): React.ReactElement {
  const [activeTab, setActiveTab] = useState<string>("content");
  useDeveloperDetailActive(true);
  const [detail, setDetail] = useState<ServerConfigDef | null>(null);
  const [content, setContent] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [heldLock, setHeldLock] = useState(false);
  const inflight = useRef(false);
  const heldLockRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    setDetail(null);
    setContent("");
    setError(null);
    setNotice(null);
    setLoading(true);
    getServerConfigDetail(name)
      .then((d) => {
        if (cancelled) return;
        setDetail(d);
        setContent(d.content ?? "");
        setHeldLock(false);
        heldLockRef.current = false;
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(panelErrMsg(err, DEV_MSG.CFG_DETAIL_ERROR));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [name]);

  const dirty = detail != null && content !== (detail.content ?? "");
  const canSave = !busy && !loading && detail != null && dirty && heldLock;

  async function handleLock(): Promise<void> {
    if (inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await lockServerConfig(name);
      heldLockRef.current = true;
      setHeldLock(true);
      setNotice(DEV_MSG.CFG_LOCKED);
    } catch (err: unknown) {
      heldLockRef.current = false;
      setHeldLock(false);
      const fallback =
        isApiError(err) && err.status === 409
          ? DEV_MSG.CFG_LOCK_CONFLICT
          : DEV_MSG.CFG_LOCK_ERROR;
      setError(panelErrMsg(err, fallback));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  async function handleUnlock(): Promise<void> {
    if (inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await unlockServerConfig(name);
      heldLockRef.current = false;
      setHeldLock(false);
      if (detail) {
        setContent(detail.content ?? "");
      }
      setNotice(DEV_MSG.CFG_UNLOCKED_NOTICE);
    } catch (err: unknown) {
      const fallback =
        isApiError(err) && err.status === 409
          ? DEV_MSG.CFG_LOCK_CONFLICT
          : DEV_MSG.CFG_UNLOCK_ERROR;
      setError(panelErrMsg(err, fallback));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  async function handleBack(): Promise<void> {
    if (heldLockRef.current) {
      try {
        await unlockServerConfig(name);
      } catch {
        // Best-effort release so Back cannot trap the operator on a stale lock.
      }
      heldLockRef.current = false;
      setHeldLock(false);
    }
    onBack();
  }

  async function handleSave(): Promise<void> {
    if (!canSave || inflight.current) return;
    if (!heldLock) {
      setError(DEV_MSG.CFG_LOCK_REQUIRED);
      return;
    }
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await updateServerConfig(name, { content });
      setDetail(saved);
      setContent(saved.content ?? content);
      setNotice(DEV_MSG.CFG_SAVED);
      onSaved?.(saved);
    } catch (err: unknown) {
      const fallback =
        isApiError(err) && err.status === 403
          ? DEV_MSG.CFG_FORBIDDEN
          : isApiError(err) && err.status === 404
            ? DEV_MSG.CFG_NOT_FOUND
            : isApiError(err) && err.status === 409
              ? DEV_MSG.CFG_LOCK_CONFLICT
              : DEV_MSG.CFG_SAVE_ERROR;
      setError(panelErrMsg(err, fallback));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  const gaps =
    detail != null
      ? (() => {
          const filtered = withoutStaleServerConfigWriteGap(detail.designGaps);
          if (filtered.length > 0) return filtered;
          return SERVER_CONFIG_DESIGN_GAPS.length > 0
            ? SERVER_CONFIG_DESIGN_GAPS
            : [];
        })()
      : [];

  const actionToolbar =
    !loading && detail ? (
      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
        <button
          type="button"
          data-testid="developer-cfg-lock"
          aria-label={DEV_MSG.CFG_LOCK}
          disabled={busy || heldLock}
          onClick={() => void handleLock()}
          style={{
            padding: "8px 16px",
            background: !busy && !heldLock ? catalogColors.accent : catalogColors.disabled,
            color: "#fff",
            border: "none",
            borderRadius: "4px",
            cursor: !busy && !heldLock ? "pointer" : "not-allowed",
          }}
        >
          {DEV_MSG.CFG_LOCK}
        </button>
        <button
          type="button"
          data-testid="developer-cfg-unlock"
          aria-label={DEV_MSG.CFG_UNLOCK}
          disabled={busy || !heldLock}
          onClick={() => void handleUnlock()}
          style={{
            padding: "8px 16px",
            background: "transparent",
            color: catalogColors.text,
            border: `1px solid ${catalogColors.softBorder}`,
            borderRadius: "4px",
            cursor: busy || !heldLock ? "not-allowed" : "pointer",
          }}
        >
          {DEV_MSG.CFG_UNLOCK}
        </button>
        <button
          type="button"
          data-testid="developer-cfg-save"
          aria-label={DEV_MSG.CFG_SAVE}
          disabled={!canSave}
          onClick={() => void handleSave()}
          style={{
            padding: "8px 16px",
            background: canSave ? catalogColors.accent : catalogColors.disabled,
            color: "#fff",
            border: "none",
            borderRadius: "4px",
            cursor: canSave ? "pointer" : "not-allowed",
          }}
        >
          {DEV_MSG.CFG_SAVE}
        </button>
        <button
          type="button"
          data-testid="developer-cfg-cancel"
          disabled={busy}
          onClick={() => void handleBack()}
          style={{
            padding: "8px 16px",
            background: "transparent",
            color: catalogColors.text,
            border: `1px solid ${catalogColors.softBorder}`,
            borderRadius: "4px",
            cursor: busy ? "not-allowed" : "pointer",
          }}
        >
          {DEV_MSG.CFG_CANCEL}
        </button>
      </div>
    ) : undefined;

  const tabs: DeveloperObjectTab[] =
    !loading && detail
      ? [
          {
            id: "content",
            label: DEV_MSG.CFG_TAB_CONTENT,
            content: (
              <>
                <dl style={metaGrid}>
                  <dt>{DEV_MSG.CFG_COL_KEY}</dt>
                  <dd style={{ margin: 0, ...monoCell }}>{detail.name || "—"}</dd>
                  <dt>{DEV_MSG.CFG_COL_FILE}</dt>
                  <dd style={{ margin: 0, ...monoCell }}>{detail.fileName || "—"}</dd>
                  <dt>{DEV_MSG.CFG_COL_MIME}</dt>
                  <dd style={{ margin: 0 }}>{detail.mimeType || "—"}</dd>
                  <dt>{DEV_MSG.CFG_COL_ENC}</dt>
                  <dd style={{ margin: 0 }}>{detail.characterEncoding || "—"}</dd>
                </dl>

                <section data-testid="developer-cfg-content" style={fieldStyle}>
                  <label htmlFor="cfg-content">{DEV_MSG.CFG_CONTENT}</label>
                  <textarea
                    id="cfg-content"
                    data-testid="developer-cfg-content-editor"
                    aria-label={DEV_MSG.CFG_CONTENT}
                    style={textareaStyle}
                    value={content}
                    disabled={busy || !heldLock}
                    onChange={(e) => setContent(e.target.value)}
                    spellCheck={false}
                  />
                  <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
                    {DEV_MSG.CFG_CONTENT_HINT}
                  </span>
                </section>

                <p data-testid="developer-cfg-lock-status" style={{ color: catalogColors.muted }}>
                  {heldLock ? DEV_MSG.CFG_LOCKED : DEV_MSG.CFG_LOCK_REQUIRED}
                </p>

                <section style={{ marginTop: "16px" }} data-testid="developer-cfg-gaps">
                  <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.CFG_GAPS}</h3>
                  <ul style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                    {gaps.map((g, i) => (
                      <li key={`${g}-${i}`}>{g}</li>
                    ))}
                  </ul>
                </section>
              </>
            ),
          },
        ]
      : [];

  return (
    <DeveloperObjectEditor
      testId="developer-cfg-detail"
      testIdPrefix="developer-cfg"
      title={!loading && detail ? detail.displayName || detail.name || name : undefined}
      titleTestId="developer-cfg-detail-title"
      backLabel={DEV_MSG.CFG_BACK}
      backAriaLabel={DEV_MSG.CFG_BACK}
      backTestId="developer-cfg-back"
      onBack={() => void handleBack()}
      toolbar={actionToolbar}
      banners={
        <>
          {error ? (
            <div role="alert" data-testid="developer-cfg-detail-error" style={errorAlert}>
              {error}
            </div>
          ) : null}

          {notice ? (
            <div
              role="status"
              data-testid="developer-cfg-editor-notice"
              style={{ color: "#276749" }}
            >
              {notice}
            </div>
          ) : null}
        </>
      }
      loading={
        loading ? (
          <div data-testid="developer-cfg-detail-loading">{DEV_MSG.CFG_DETAIL_LOADING}</div>
        ) : undefined
      }
      tabListLabel={DEV_MSG.CFG_TABS_LABEL}
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
    />
  );
}
