/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import React, { useEffect, useRef, useState } from "react";
import { captureDialogOpener } from "../architecture/useDialogEscape";
import { useSpaBootstrap } from "../app/bootstrap/BootstrapContext";
import { isApiError } from "../api/client";
import {
  APPLICATION_FILE_DESIGN_GAPS,
  getApplicationFileBytes,
  getApplicationFileDetail,
  lockApplicationFile,
  replaceApplicationFileBytes,
  unlockApplicationFile,
  updateApplicationFile,
} from "../api/developer/applicationFilesApi";
import { designGapCode, designGapKey, formatDesignGap } from "../api/developer/designGaps";
import type { ApplicationFileSummary } from "../api/developer/types";
import { catalogColors, errorAlert, metaGrid, monoCell } from "./catalogStyles";
import { CatalogConfirmDialog } from "./CatalogConfirmDialog";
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

/** Soft ceiling for in-browser text editing (bytes). Larger files stay read-blocked. */
export const APPFILE_MAX_EDIT_BYTES = 2 * 1024 * 1024;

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

function looksLikeXmlPath(path: string): boolean {
  const lower = (path || "").toLowerCase();
  return lower.endsWith(".xml") || lower.endsWith(".xsl") || lower.endsWith(".xslt");
}

const WRITE_ERROR_BY_STATUS: Record<number, string> = {
  403: DEV_MSG.APPFILE_FORBIDDEN,
  404: DEV_MSG.APPFILE_NOT_FOUND,
  409: DEV_MSG.APPFILE_LOCK_CONFLICT,
};

/** Map REST write errors (403/404/409) to user-facing messages, preserving API details. */
export function mapAppFileWriteError(err: unknown, defaultFallback: string): string {
  const fallback = isApiError(err)
    ? (WRITE_ERROR_BY_STATUS[err.status] ?? defaultFallback)
    : defaultFallback;
  return panelErrMsg(err, fallback);
}

/**
 * True when saving this body needs an operator confirmation because the path
 * looks like XML (or XSL/XSLT) and the content is not well-formed.
 */
export function needsMalformedXmlConfirmation(
  path: string,
  content: string,
): boolean {
  return looksLikeXmlPath(path) && hasXmlParseError(content);
}

/**
 * Guard saving malformed XML-like files behind an explicit operator answer.
 *
 * <p>The detail panel supplies the answer from its in-app
 * {@link CatalogConfirmDialog} ({@code true} = Save anyway, {@code false} =
 * Cancel). In headless / embedded hosts with no confirmation callback, the
 * guard defaults to blocking with {@link DEV_MSG.APPFILE_XML_BLOCKED} rather
 * than silently bypassing the well-formedness check.</p>
 */
export function confirmMalformedXmlSave(
  path: string,
  content: string,
  confirm?: (message: string) => boolean,
): { proceed: boolean; blockedError?: string } {
  if (!needsMalformedXmlConfirmation(path, content)) {
    return { proceed: true };
  }
  if (typeof confirm === "function") {
    return { proceed: confirm(DEV_MSG.APPFILE_XML_CONFIRM) };
  }
  return { proceed: false, blockedError: DEV_MSG.APPFILE_XML_BLOCKED };
}

/** Human-readable byte count for the file meta grid (portable, locale-free). */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) {
    return "—";
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = "B";
  for (const u of units) {
    value /= 1024;
    unit = u;
    if (value < 1024) {
      break;
    }
  }
  return `${Number.isInteger(value) ? value.toString() : value.toFixed(1)} ${unit}`;
}

/**
 * Drop comments, CDATA, and PIs with a linear scan — never {@code String.replace}
 * of {@code <!--…-->} (CodeQL {@code js/incomplete-multi-character-sanitization}:
 * a single non-greedy replace can leave leftover {@code <!--}).
 * Unclosed regions are parse errors for the soft well-formedness hint.
 */
export function stripXmlCommentsCdataAndPi(src: string): {
  text: string;
  unclosed: boolean;
} {
  const parts: string[] = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const commentAt = src.indexOf("<!--", i);
    const cdataAt = src.indexOf("<![CDATA[", i);
    const piAt = src.indexOf("<?", i);
    let next = n;
    let kind: "comment" | "cdata" | "pi" | null = null;
    if (commentAt >= 0 && commentAt < next) {
      next = commentAt;
      kind = "comment";
    }
    if (cdataAt >= 0 && cdataAt < next) {
      next = cdataAt;
      kind = "cdata";
    }
    if (piAt >= 0 && piAt < next) {
      next = piAt;
      kind = "pi";
    }
    if (kind == null) {
      parts.push(src.slice(i));
      break;
    }
    if (next > i) {
      parts.push(src.slice(i, next));
    }
    if (kind === "comment") {
      const end = src.indexOf("-->", next + 4);
      if (end < 0) {
        return { text: parts.join(""), unclosed: true };
      }
      i = end + 3;
    } else if (kind === "cdata") {
      const end = src.indexOf("]]>", next + 9);
      if (end < 0) {
        return { text: parts.join(""), unclosed: true };
      }
      i = end + 3;
    } else {
      const end = src.indexOf("?>", next + 2);
      if (end < 0) {
        return { text: parts.join(""), unclosed: true };
      }
      i = end + 2;
    }
  }
  return { text: parts.join(""), unclosed: false };
}

/**
 * Soft well-formedness hint for XML-ish paths. Tag-stack only — do not feed
 * operator XML into {@code DOMParser.parseFromString} (CodeQL
 * {@code js/xss-through-dom}; peers: templateImportExport / contentTypeImportExport).
 */
export function hasXmlParseError(content: string): boolean {
  const trimmed = (content ?? "").trim();
  if (!trimmed) {
    return false;
  }
  if (!trimmed.startsWith("<")) {
    return true;
  }
  const { text: stripped, unclosed } = stripXmlCommentsCdataAndPi(trimmed);
  if (unclosed) {
    return true;
  }
  const stack: string[] = [];
  const tagRe = /<\/?([A-Za-z_][\w:.-]*)\b[^>]*\/?>/g;
  let m: RegExpExecArray | null;
  let lastIndex = 0;
  while ((m = tagRe.exec(stripped)) !== null) {
    const between = stripped.slice(lastIndex, m.index);
    if (between.includes("<") || between.includes(">")) {
      return true;
    }
    lastIndex = m.index + m[0].length;
    const full = m[0];
    const name = m[1].toLowerCase();
    if (full.endsWith("/>")) {
      continue;
    }
    if (full.startsWith("</")) {
      if (stack.length === 0 || stack[stack.length - 1] !== name) {
        return true;
      }
      stack.pop();
    } else {
      stack.push(name);
    }
  }
  const rest = stripped.slice(lastIndex);
  if (rest.includes("<") || rest.includes(">")) {
    return true;
  }
  return stack.length !== 0;
}

/**
 * SY-05 — edit and save one application CMS/resource file body (Admin PUT).
 */
export function ApplicationFileDetailPanel({
  applicationName,
  path,
  onBack,
  onSaved,
}: {
  applicationName: string;
  path: string;
  onBack: () => void;
  onSaved?: (detail: ApplicationFileSummary) => void;
}): React.ReactElement {
  const { isAdmin } = useSpaBootstrap();
  const [activeTab, setActiveTab] = useState<string>("content");
  useDeveloperDetailActive(true);
  const [detail, setDetail] = useState<ApplicationFileSummary | null>(null);
  const [content, setContent] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [tooLarge, setTooLarge] = useState(false);
  const [heldLock, setHeldLock] = useState(false);
  const [lockInfo, setLockInfo] = useState<DeveloperLockInfo | null>(null);
  const [lockConflict, setLockConflict] = useState<DeveloperLockConflict | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<"xml" | "discard" | null>(null);
  const inflight = useRef(false);
  const heldLockRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    setDetail(null);
    setContent("");
    setError(null);
    setNotice(null);
    setTooLarge(false);
    setHeldLock(false);
    heldLockRef.current = false;
    setLockInfo(null);
    setLockConflict(null);
    setLoading(true);
    getApplicationFileDetail(applicationName, path)
      .then((d) => {
        if (cancelled) return;
        if (d.binary === true) {
          // Binary bodies are not editable as text: download/replace only.
          setDetail(d);
          setTooLarge(false);
          setContent("");
          setLoading(false);
          return;
        }
        const len =
          typeof d.contentLength === "number"
            ? d.contentLength
            : d.content != null
              ? new TextEncoder().encode(d.content).length
              : 0;
        if (len > APPFILE_MAX_EDIT_BYTES) {
          setDetail(d);
          setTooLarge(true);
          setContent("");
          setError(DEV_MSG.APPFILE_TOO_LARGE);
          setLoading(false);
          return;
        }
        setDetail(d);
        setContent(d.content ?? "");
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(panelErrMsg(err, DEV_MSG.APPFILE_DETAIL_ERROR));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [applicationName, path]);

  const isBinary = detail != null && detail.binary === true;

  const dirty = detail != null && !tooLarge && !isBinary && content !== (detail.content ?? "");
  const canSave =
    Boolean(isAdmin) &&
    heldLock &&
    !busy &&
    !loading &&
    !tooLarge &&
    !isBinary &&
    detail != null &&
    dirty;

  async function leaveDetail(): Promise<void> {
    if (heldLockRef.current) {
      try {
        await unlockApplicationFile(applicationName, path);
      } catch {
        // Best-effort release so Back cannot trap the operator on a stale lock.
      }
      heldLockRef.current = false;
      setHeldLock(false);
      setLockInfo((prev) =>
        prev?.lastSaveTime ? { lastSaveTime: prev.lastSaveTime } : null,
      );
      setLockConflict(null);
    }
    onBack();
  }

  function handleBack(): void {
    if (confirmDialog != null) {
      return;
    }
    if (!dirty) {
      void leaveDetail();
      return;
    }
    captureDialogOpener(document.activeElement);
    setConfirmDialog("discard");
  }

  async function handleConfirmDiscard(): Promise<void> {
    setConfirmDialog(null);
    await leaveDetail();
  }

  function touchLastSave(): void {
    const savedAt = new Date().toISOString();
    setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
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

  async function handleEdit(): Promise<void> {
    if (inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const summary = await lockApplicationFile(applicationName, path);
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
              : DEV_MSG.APPFILE_LOCK_CONFLICT,
          ),
        );
      } else {
        setLockConflict(null);
        setError(panelErrMsg(err, DEV_MSG.APPFILE_LOCK_ERROR));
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
      await unlockApplicationFile(applicationName, path);
      heldLockRef.current = false;
      setHeldLock(false);
      setLockInfo((prev) =>
        prev?.lastSaveTime ? { lastSaveTime: prev.lastSaveTime } : null,
      );
      setLockConflict(null);
      if (detail && !detail.binary) {
        setContent(detail.content ?? "");
      }
      setNotice(DEV_MSG.LOCK_EDIT_DISCARDED);
    } catch (err: unknown) {
      setError(panelErrMsg(err, DEV_MSG.APPFILE_UNLOCK_ERROR));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  async function performSave(xmlConfirmed: boolean): Promise<void> {
    const xmlCheck = confirmMalformedXmlSave(path, content, () => xmlConfirmed);
    if (!xmlCheck.proceed) {
      if (xmlCheck.blockedError) {
        setError(xmlCheck.blockedError);
      }
      return;
    }
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await updateApplicationFile(applicationName, path, { content });
      setDetail(saved);
      setContent(saved.content ?? content);
      onSaved?.(saved);
      // #8000 Edit / Save / Cancel: a successful save persists and releases
      // the lock, returning the screen to read-only. The save instant is
      // tracked locally until the server populates lastSaveTime.
      const savedAt = new Date().toISOString();
      try {
        await unlockApplicationFile(applicationName, path);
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
          setError(panelErrMsg(unlockErr, DEV_MSG.APPFILE_UNLOCK_ERROR));
        }
      }
    } catch (err: unknown) {
      setError(mapAppFileWriteError(err, DEV_MSG.APPFILE_SAVE_ERROR));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  async function handleSave(): Promise<void> {
    if (!heldLock) {
      setError(DEV_MSG.APPFILE_LOCK_REQUIRED);
      return;
    }
    if (!canSave || inflight.current) return;
    if (needsMalformedXmlConfirmation(path, content)) {
      captureDialogOpener(document.activeElement);
      setConfirmDialog("xml");
      return;
    }
    await performSave(true);
  }

  async function handleConfirmXmlSave(): Promise<void> {
    setConfirmDialog(null);
    await performSave(true);
  }

  const gaps =
    detail != null && detail.designGaps && detail.designGaps.length > 0
      ? detail.designGaps
      : [...APPLICATION_FILE_DESIGN_GAPS];

  async function handleDownload(): Promise<void> {
    if (inflight.current) return;
    if (!isBinary || !detail) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { bytes, contentType } = await getApplicationFileBytes(
        applicationName,
        path,
      );
      // Same browser-download pattern as PipelineDetailPanel (blob URL on an
      // <a download>). revokeObjectURL releases the blob after the click.
      const blob = new Blob([bytes], {
        type: contentType || "application/octet-stream",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = detail.name || path.split("/").pop() || "application-file";
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      setError(panelErrMsg(err, DEV_MSG.APPFILE_DOWNLOAD_ERROR));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  async function handleReplace(file: File): Promise<void> {
    if (inflight.current) return;
    if (!isBinary || !detail) return;
    if (!heldLock) {
      setError(DEV_MSG.APPFILE_LOCK_REQUIRED);
      return;
    }
    if (!isAdmin) {
      setError(DEV_MSG.APPFILE_FORBIDDEN);
      return;
    }
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const saved = await replaceApplicationFileBytes(applicationName, path, bytes);
      // A replacement that decodes as UTF-8 text flips the file back to the
      // text editor; anything else keeps the binary download/replace view.
      setDetail(saved);
      setContent(saved.binary === true ? "" : (saved.content ?? ""));
      setNotice(DEV_MSG.APPFILE_REPLACED);
      onSaved?.(saved);
    } catch (err: unknown) {
      setError(mapAppFileWriteError(err, DEV_MSG.APPFILE_REPLACE_ERROR));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  const lockToolbar =
    !loading && detail ? (
      <DeveloperLockToolbar
        prefix="developer-appfile"
        toolbarLabel={DEV_MSG.APPFILE_LOCK_TOOLBAR}
        locked={heldLock}
        lockInfo={lockInfo}
        conflict={lockConflict}
        busy={busy}
        dirty={dirty}
        canEdit={detail != null && Boolean(isAdmin) && !tooLarge}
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
            label: DEV_MSG.APPFILE_TAB_CONTENT,
            content: (
              <>
                <dl style={metaGrid}>
                  <dt>{DEV_MSG.APPFILE_COL_APP}</dt>
                  <dd style={{ margin: 0, ...monoCell }}>
                    {detail.applicationName || applicationName}
                  </dd>
                  <dt>{DEV_MSG.APPFILE_COL_PATH}</dt>
                  <dd style={{ margin: 0, ...monoCell }}>{detail.path || path}</dd>
                  <dt>{DEV_MSG.APPFILE_COL_MIME}</dt>
                  <dd style={{ margin: 0 }}>{detail.mimeType || "—"}</dd>
                  <dt>{DEV_MSG.APPFILE_COL_ENC}</dt>
                  <dd style={{ margin: 0 }}>{detail.characterEncoding || "—"}</dd>
                  <dt>{DEV_MSG.APPFILE_COL_SIZE}</dt>
                  <dd style={{ margin: 0 }}>{formatBytes(detail.contentLength)}</dd>
                </dl>

                {!tooLarge && !isBinary ? (
            <section data-testid="developer-appfile-content" style={fieldStyle}>
              <label htmlFor="appfile-content">{DEV_MSG.APPFILE_CONTENT}</label>
              <textarea
                id="appfile-content"
                data-testid="developer-appfile-content-editor"
                aria-label={DEV_MSG.APPFILE_CONTENT}
                style={textareaStyle}
                value={content}
                disabled={busy || !isAdmin || !heldLock}
                onChange={(e) => setContent(e.target.value)}
                spellCheck={false}
              />
              <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
                {DEV_MSG.APPFILE_CONTENT_HINT}
              </span>
            </section>
          ) : null}

          {isBinary ? (
            <section data-testid="developer-appfile-binary" style={fieldStyle}>
              <p
                style={{
                  margin: 0,
                  color: catalogColors.muted,
                  fontSize: "0.9rem",
                }}
              >
                {DEV_MSG.APPFILE_BINARY_HINT}
              </p>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                <button
                  type="button"
                  data-testid="developer-appfile-download"
                  aria-label={DEV_MSG.APPFILE_DOWNLOAD}
                  disabled={busy || !isAdmin}
                  onClick={() => void handleDownload()}
                  style={{
                    padding: "8px 16px",
                    background: busy || !isAdmin ? catalogColors.disabled : catalogColors.accent,
                    color: "#fff",
                    border: "none",
                    borderRadius: "4px",
                    cursor: busy || !isAdmin ? "not-allowed" : "pointer",
                  }}
                >
                  {DEV_MSG.APPFILE_DOWNLOAD}
                </button>
                <label
                  style={{
                    padding: "8px 16px",
                    background: busy || !isAdmin || !heldLock
                      ? catalogColors.disabled
                      : catalogColors.accent,
                    color: "#fff",
                    border: "none",
                    borderRadius: "4px",
                    cursor: busy || !isAdmin || !heldLock ? "not-allowed" : "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "8px",
                  }}
                >
                  {DEV_MSG.APPFILE_REPLACE}
                  <input
                    type="file"
                    data-testid="developer-appfile-replace"
                    aria-label={DEV_MSG.APPFILE_REPLACE}
                    disabled={busy || !isAdmin || !heldLock}
                    style={{ display: "none" }}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      // Allow re-picking the same file; clear after reading.
                      e.target.value = "";
                      if (file) {
                        void handleReplace(file);
                      }
                    }}
                  />
                </label>
              </div>
            </section>
          ) : null}

                {!isAdmin ? (
                  <div
                    role="status"
                    data-testid="developer-appfile-admin-hint"
                    style={{ color: catalogColors.muted, fontSize: "0.9rem", marginBottom: "12px" }}
                  >
                    {DEV_MSG.APPFILE_SAVE_ADMIN_ONLY}
                  </div>
                ) : null}

                <section style={{ marginTop: "16px" }} data-testid="developer-appfile-gaps">
                  <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.APPFILE_GAPS}</h3>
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
    <>
      <DeveloperObjectEditor
        testId="developer-appfile-detail"
        testIdPrefix="developer-appfile"
        title={!loading && detail ? detail.name || detail.path || path : undefined}
        titleTestId="developer-appfile-detail-title"
        backLabel={DEV_MSG.APPFILE_BACK_FILES}
        backAriaLabel={DEV_MSG.APPFILE_BACK_FILES}
        backTestId="developer-appfile-back"
        onBack={handleBack}
        toolbar={lockToolbar}
        banners={
          <>
            {error ? (
              <div role="alert" data-testid="developer-appfile-detail-error" style={errorAlert}>
                {error}
              </div>
            ) : null}

            {notice ? (
              <div
                role="status"
                data-testid="developer-appfile-editor-notice"
                style={{ color: "#276749" }}
              >
                {notice}
              </div>
            ) : null}
          </>
        }
        loading={
          loading ? (
            <div data-testid="developer-appfile-detail-loading">
              {DEV_MSG.APPFILE_DETAIL_LOADING}
            </div>
          ) : undefined
        }
        tabListLabel={DEV_MSG.APPFILE_TABS_LABEL}
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={setActiveTab}
      />
      <CatalogConfirmDialog
        open={confirmDialog === "xml"}
        busy={busy}
        destructive={false}
        title={DEV_MSG.APPFILE_XML_CONFIRM_TITLE}
        hint={DEV_MSG.APPFILE_XML_CONFIRM_HINT}
        message={DEV_MSG.APPFILE_XML_CONFIRM}
        confirmLabel={DEV_MSG.APPFILE_XML_CONFIRM_SUBMIT}
        onCancel={() => setConfirmDialog(null)}
        onConfirm={() => void handleConfirmXmlSave()}
      />
      <CatalogConfirmDialog
        open={confirmDialog === "discard"}
        busy={busy}
        destructive
        title={DEV_MSG.APPFILE_UNSAVED_CONFIRM_TITLE}
        hint={DEV_MSG.APPFILE_UNSAVED_CONFIRM_HINT}
        message={DEV_MSG.APPFILE_UNSAVED_CONFIRM}
        confirmLabel={DEV_MSG.APPFILE_UNSAVED_CONFIRM_SUBMIT}
        onCancel={() => setConfirmDialog(null)}
        onConfirm={() => void handleConfirmDiscard()}
      />
    </>
  );
}
