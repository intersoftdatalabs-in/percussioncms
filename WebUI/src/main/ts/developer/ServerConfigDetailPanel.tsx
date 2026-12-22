/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import React, { useEffect, useRef, useState } from "react";
import { isApiError } from "../api/client";
import {
  designGapCode,
  designGapKey,
  formatDesignGap,
  type DesignGapWire,
} from "../api/developer/designGaps";
import {
  getServerConfigDetail,
  lockServerConfig,
  SERVER_CONFIG_DESIGN_GAPS,
  unlockServerConfig,
  updateServerConfig,
} from "../api/developer/serverConfigsApi";
import type { ServerConfigDef } from "../api/developer/types";
import { catalogColors, errorAlert, metaGrid, monoCell } from "./catalogStyles";
import {
  DeveloperLockToolbar,
  fillLockTemplate,
  type DeveloperLockConflict,
  type DeveloperLockInfo,
} from "./DeveloperLockToolbar";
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
  const [lockInfo, setLockInfo] = useState<DeveloperLockInfo | null>(null);
  const [lockConflict, setLockConflict] = useState<DeveloperLockConflict | null>(null);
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
        setLockInfo(null);
        setLockConflict(null);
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

  function touchLastSave(): void {
    const savedAt = new Date().toISOString();
    setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
  }

  function extractLockLocker(err: unknown): string | null {
    if (!isApiError(err)) {
      return err instanceof Error ? lockerFromText(err.message) : null;
    }
    const body = err.body as unknown;
    if (typeof body === "string") {
      return lockerFromText(body);
    }
    if (body != null && typeof body === "object" && !Array.isArray(body)) {
      return lockerFromRecord(body as Record<string, unknown>);
    }
    return null;
  }

  function lockerFromText(text: string): string | null {
    const m = /locked by ([A-Za-z0-9_@.\-]+)/i.exec(text || "");
    return m ? m[1] : null;
  }

  function lockerFromRecord(rec: Record<string, unknown>): string | null {
    for (const key of ["locker", "lockedBy", "user", "owner"]) {
      const v = rec[key];
      if (typeof v === "string" && v.trim()) {
        return v.trim();
      }
    }
    for (const v of Object.values(rec)) {
      if (typeof v === "string") {
        const found = lockerFromText(v);
        if (found) {
          return found;
        }
      } else if (v != null && typeof v === "object" && !Array.isArray(v)) {
        const found = lockerFromRecord(v as Record<string, unknown>);
        if (found) {
          return found;
        }
      }
    }
    return null;
  }

  async function handleEdit(): Promise<void> {
    if (inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const summary = await lockServerConfig(name);
      heldLockRef.current = true;
      setHeldLock(true);
      setLockConflict(null);
      setLockInfo((prev) => ({
        locker: summary.locker ?? null,
        lockAcquiredTime: summary.lockAcquiredTime ?? null,
        // The server reserves lastSaveTime; keep the session-tracked value
        // across re-locks so the toast never forgets a known save (#8000).
        lastSaveTime: summary.lastSaveTime ?? prev?.lastSaveTime ?? null,
      }));
    } catch (err: unknown) {
      heldLockRef.current = false;
      setHeldLock(false);
      if (isApiError(err) && err.status === 409) {
        const locker = extractLockLocker(err);
        setLockConflict({ locker });
        setError(
          panelErrMsg(
            err,
            locker
              ? fillLockTemplate(DEV_MSG.LOCK_EDIT_CONFLICT_ERROR, [locker])
              : DEV_MSG.CFG_LOCK_CONFLICT,
          ),
        );
      } else {
        setLockConflict(null);
        setError(panelErrMsg(err, DEV_MSG.CFG_LOCK_ERROR));
      }
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  async function handleCancel(): Promise<void> {
    if (inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await unlockServerConfig(name);
      heldLockRef.current = false;
      setHeldLock(false);
      setLockInfo((prev) =>
        prev?.lastSaveTime ? { lastSaveTime: prev.lastSaveTime } : null,
      );
      setLockConflict(null);
      if (detail) {
        setContent(detail.content ?? "");
      }
      setNotice(DEV_MSG.LOCK_EDIT_DISCARDED);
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
      onSaved?.(saved);
      // #8000 Edit / Save / Cancel: a successful save persists and releases
      // the lock, returning the screen to read-only. The save instant is
      // tracked locally until the server populates lastSaveTime.
      const savedAt = new Date().toISOString();
      try {
        await unlockServerConfig(name);
        heldLockRef.current = false;
        setHeldLock(false);
        setLockConflict(null);
        setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
        setNotice(DEV_MSG.LOCK_SAVED_RELEASED);
      } catch (unlockErr: unknown) {
        // Save succeeded but the release failed: the server may still hold
        // the lock, so stay in edit mode — Cancel retries the release.
        // A 404 means the lock is already gone: treat as released.
        if (isApiError(unlockErr) && unlockErr.status === 404) {
          heldLockRef.current = false;
          setHeldLock(false);
          setLockConflict(null);
          setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
          setNotice(DEV_MSG.LOCK_SAVED_RELEASED);
        } else {
          touchLastSave();
          setError(panelErrMsg(unlockErr, DEV_MSG.CFG_UNLOCK_ERROR));
        }
      }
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

  const gaps: DesignGapWire[] =
    detail != null
      ? detail.designGaps && detail.designGaps.length > 0
        ? detail.designGaps
        : [...SERVER_CONFIG_DESIGN_GAPS]
      : [];

  const actionToolbar =
    !loading && detail ? (
      <DeveloperLockToolbar
        prefix="developer-cfg"
        toolbarLabel={DEV_MSG.CFG_LOCK_TOOLBAR}
        locked={heldLock}
        lockInfo={lockInfo}
        conflict={lockConflict}
        busy={busy}
        dirty={dirty}
        canEdit={detail != null}
        onEdit={() => void handleEdit()}
        onSave={() => void handleSave()}
        onCancel={() => void handleCancel()}
        onRetry={() => void handleEdit()}
      />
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

                <section style={{ marginTop: "16px" }} data-testid="developer-cfg-gaps">
                  <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.CFG_GAPS}</h3>
                  <ul style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                    {gaps.map((g, i) => (
                      <li key={designGapKey(g, i)} data-gap-code={designGapCode(g)}>
                        {formatDesignGap(g)}
                      </li>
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
