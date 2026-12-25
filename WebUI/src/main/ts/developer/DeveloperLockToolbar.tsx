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

import React, { useState } from "react";
import { isApiError } from "../api/client";
import { catalogColors } from "./catalogStyles";
import { DEV_MSG } from "./messages";

/**
 * Lock ownership / timestamp snapshot for the shared detail toolbar (#8000).
 * All fields are nullable: older REST responses omit the timestamps and the
 * server reserves {@code lastSaveTime} until it can populate it — callers
 * track the last save locally and the toolbar renders a fallback.
 */
export interface DeveloperLockInfo {
  locker?: string | null;
  /** ISO-8601 server-stamped acquisition instant. */
  lockAcquiredTime?: string | null;
  /** ISO-8601 last-save instant (client-tracked until the server populates it). */
  lastSaveTime?: string | null;
}

/** Another user holds the lock, so Edit is unavailable until released. */
export interface DeveloperLockConflict {
  locker?: string | null;
}

export interface DeveloperLockToolbarProps {
  /** Test-id + aria namespace, e.g. {@code "developer-ct"}. */
  prefix: string;
  /** Accessible label for the toolbar region. */
  toolbarLabel: string;
  /** True while the current user holds the server lock (or is in local edit mode). */
  locked: boolean;
  /**
   * True only when the panel's backend object type exposes no persistent
   * lock/unlock REST endpoint, so no server design-session lock can be held
   * across Edit → Save. The toolbar then renders local-edit copy and Save
   * detects lock conflicts (HTTP 409). Audited per object type in #9072:
   * callers keep the audit rationale inline and pin this mode with a test.
   */
  localEditMode?: boolean;
  /** Ownership snapshot shown on the icon tooltip / toast. */
  lockInfo?: DeveloperLockInfo | null;
  /** Set when another user holds the lock. Disables Edit. */
  conflict?: DeveloperLockConflict | null;
  busy: boolean;
  dirty: boolean;
  /** Detail loaded and editable (false while loading / on fetch error). */
  canEdit: boolean;
  onEdit: () => void;
  onSave: () => void;
  onCancel: () => void;
  onRetry?: () => void;
  /** Override for tests / locale control. */
  formatDateTime?: (iso: string) => string;
  /** Extra trailing actions (e.g. Export, Rename). */
  extra?: React.ReactNode;
}

/** Best-effort locale rendering of an ISO-8601 instant; never throws. */
export function formatLockDateTime(iso: string): string {
  const trimmed = (iso || "").trim();
  if (!trimmed) {
    return "";
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return trimmed;
  }
  try {
    return parsed.toLocaleString();
  } catch {
    return trimmed;
  }
}

function describeLockMoment(
  iso: string | null | undefined,
  format: (value: string) => string,
): string {
  const text = (iso || "").trim();
  if (!text) {
    return DEV_MSG.LOCK_TIP_UNKNOWN_TIME;
  }
  return format(text);
}

/**
 * Substitute {0}, {1}, … placeholders in an already-resolved DEV_MSG string.
 * DEV_MSG properties resolve through {@code message()} at access time, so
 * positional args must be applied with replace — never by calling
 * {@code message(resolvedText, args)} (see DeveloperSectionErrorBoundary).
 */
export function fillLockTemplate(template: string, args: unknown[]): string {
  return template.replace(/\{(\d+)\}/g, (token, index: string) => {
    const i = Number(index);
    if (i < args.length && args[i] != null) {
      return String(args[i]);
    }
    return token;
  });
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

/** Extract lock-owner name from a 409 lock-conflict error when present. */
export function extractLockLocker(err: unknown): string | null {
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

function LockGlyph({ locked }: { locked: boolean }): React.ReactElement {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      {locked ? (
        <>
          <rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor" />
          <path
            d="M5.5 7V5.5a2.5 2.5 0 0 1 5 0V7"
            stroke="currentColor"
            strokeWidth="1.8"
            fill="none"
          />
          <circle cx="8" cy="10.5" r="1.2" fill="#fff" />
        </>
      ) : (
        <>
          <rect
            x="3"
            y="7"
            width="10"
            height="7"
            rx="1.5"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <path
            d="M5.5 7V5.5a2.5 2.5 0 0 1 5 0"
            stroke="currentColor"
            strokeWidth="1.8"
            fill="none"
          />
        </>
      )}
    </svg>
  );
}

/**
 * Shared Edit / Save / Cancel toolbar with an interactive lock-status icon
 * (#8000). Panels pass this to {@code DeveloperObjectEditor}'s {@code toolbar}
 * prop so every detail screen behaves identically:
 *
 * - **Edit** acquires the server lock and switches fields to editable mode.
 * - **Save** persists, releases the lock, and returns to read-only.
 * - **Cancel** releases the lock without saving (discards local edits).
 * - The lock icon replaces the old Locked / Unlocked text badge: hover (or
 *   keyboard-focus) tooltip shows lock user + date/time, and activating it
 *   opens a toast with lock user, lock date/time, and last-save details.
 */
export function DeveloperLockToolbar({
  prefix,
  toolbarLabel,
  locked,
  localEditMode = false,
  lockInfo,
  conflict,
  busy,
  dirty,
  canEdit,
  onEdit,
  onSave,
  onCancel,
  onRetry,
  formatDateTime,
  extra,
}: DeveloperLockToolbarProps): React.ReactElement {
  const [toastOpen, setToastOpen] = useState(false);
  const format = formatDateTime ?? formatLockDateTime;

  const locker = (lockInfo?.locker || "").trim();
  const activeConflict = !locked && conflict != null;
  const lockMoment = describeLockMoment(lockInfo?.lockAcquiredTime, format);
  const saveMoment = describeLockMoment(lockInfo?.lastSaveTime, format);
  const hasSaveMoment = (lockInfo?.lastSaveTime || "").trim() !== "";

  const tooltip = locked
    ? fillLockTemplate(
        localEditMode ? DEV_MSG.LOCK_TIP_LOCAL : DEV_MSG.LOCK_TIP_LOCKED,
        [locker || DEV_MSG.LOCK_CONFLICT_UNKNOWN_USER, lockMoment],
      )
    : DEV_MSG.LOCK_TIP_UNLOCKED;

  const iconLabel = locked
    ? localEditMode
      ? DEV_MSG.LOCK_ICON_LOCAL_LABEL
      : DEV_MSG.LOCK_ICON_LOCKED_LABEL
    : DEV_MSG.LOCK_ICON_UNLOCKED_LABEL;

  const editDisabled = busy || locked || !canEdit || activeConflict;
  const saveDisabled = busy || !locked || !dirty;
  const cancelDisabled = busy || !locked;

  function handleIconActivate(): void {
    if (!locked) {
      return;
    }
    setToastOpen((prev) => !prev);
  }

  function handleIconKeyDown(e: React.KeyboardEvent<HTMLButtonElement>): void {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      handleIconActivate();
    } else if (e.key === "Escape") {
      setToastOpen(false);
    }
  }

  return (
    <div
      role="toolbar"
      aria-label={toolbarLabel}
      data-testid={`${prefix}-lock-toolbar`}
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: "8px",
        alignItems: "center",
        background: catalogColors.surface,
        position: "relative",
      }}
    >
      <button
        type="button"
        data-testid={`${prefix}-lock-icon`}
        aria-label={iconLabel}
        title={tooltip}
        aria-expanded={locked ? toastOpen : undefined}
        onClick={handleIconActivate}
        onKeyDown={handleIconKeyDown}
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: "32px",
          height: "32px",
          padding: 0,
          background: locked ? "#e6fffa" : "#edf2f7",
          color: locked ? "#234e52" : catalogColors.muted,
          border: `1px solid ${locked ? "#81e6d9" : catalogColors.headerBorder}`,
          borderRadius: "50%",
          cursor: locked ? "pointer" : "default",
        }}
      >
        <LockGlyph locked={locked} />
      </button>
      <button
        type="button"
        data-testid={`${prefix}-lock-edit`}
        aria-label={DEV_MSG.LOCK_EDIT}
        disabled={editDisabled}
        onClick={onEdit}
        style={{
          padding: "8px 16px",
          background: editDisabled ? catalogColors.disabled : catalogColors.accent,
          color: "#fff",
          border: "none",
          borderRadius: "4px",
          cursor: editDisabled ? "not-allowed" : "pointer",
        }}
      >
        {DEV_MSG.LOCK_EDIT}
      </button>
      <button
        type="button"
        data-testid={`${prefix}-lock-save`}
        aria-label={DEV_MSG.LOCK_SAVE}
        disabled={saveDisabled}
        onClick={onSave}
        style={{
          padding: "8px 16px",
          background: saveDisabled ? catalogColors.disabled : catalogColors.accent,
          color: "#fff",
          border: "none",
          borderRadius: "4px",
          cursor: saveDisabled ? "not-allowed" : "pointer",
        }}
      >
        {DEV_MSG.LOCK_SAVE}
      </button>
      <button
        type="button"
        data-testid={`${prefix}-lock-cancel`}
        aria-label={DEV_MSG.LOCK_CANCEL}
        disabled={cancelDisabled}
        onClick={onCancel}
        style={{
          padding: "8px 16px",
          background: "transparent",
          color: "inherit",
          border: `1px solid ${catalogColors.softBorder}`,
          borderRadius: "4px",
          cursor: cancelDisabled ? "not-allowed" : "pointer",
        }}
      >
        {DEV_MSG.LOCK_CANCEL}
      </button>
      {activeConflict && onRetry ? (
        <button
          type="button"
          data-testid={`${prefix}-lock-retry`}
          aria-label={DEV_MSG.LOCK_RETRY}
          disabled={busy}
          onClick={onRetry}
          style={{
            padding: "8px 16px",
            background: "transparent",
            color: "inherit",
            border: `1px solid ${catalogColors.softBorder}`,
            borderRadius: "4px",
            cursor: busy ? "not-allowed" : "pointer",
          }}
        >
          {DEV_MSG.LOCK_RETRY}
        </button>
      ) : null}
      {extra}
      {locked && toastOpen ? (
        <div
          role="status"
          data-testid={`${prefix}-lock-toast`}
          style={{
            position: "absolute",
            top: "calc(100% + 6px)",
            left: 0,
            zIndex: 20,
            minWidth: "260px",
            maxWidth: "360px",
            background: "#fff",
            color: catalogColors.text,
            border: `1px solid ${catalogColors.headerBorder}`,
            borderRadius: "6px",
            boxShadow: "0 4px 16px rgba(0, 0, 0, 0.15)",
            padding: "12px 14px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <strong style={{ fontSize: "0.85rem" }}>
              {localEditMode ? DEV_MSG.LOCK_TOAST_LOCAL_TITLE : DEV_MSG.LOCK_TOAST_TITLE}
            </strong>
            <button
              type="button"
              data-testid={`${prefix}-lock-toast-close`}
              aria-label={DEV_MSG.LOCK_TOAST_CLOSE}
              onClick={() => setToastOpen(false)}
              style={{
                marginLeft: "auto",
                background: "transparent",
                border: "none",
                cursor: "pointer",
                font: "inherit",
                color: catalogColors.muted,
              }}
            >
              ×
            </button>
          </div>
          <div
            data-testid={`${prefix}-lock-toast-user`}
            style={{ marginTop: "8px", fontSize: "0.82rem" }}
          >
            {fillLockTemplate(
              localEditMode ? DEV_MSG.LOCK_TOAST_LOCAL_USER : DEV_MSG.LOCK_TOAST_LOCKED_BY,
              [locker || DEV_MSG.LOCK_CONFLICT_UNKNOWN_USER],
            )}
          </div>
          <div
            data-testid={`${prefix}-lock-toast-at`}
            style={{ marginTop: "4px", fontSize: "0.82rem" }}
          >
            {fillLockTemplate(
              localEditMode ? DEV_MSG.LOCK_TOAST_LOCAL_AT : DEV_MSG.LOCK_TOAST_LOCKED_AT,
              [lockMoment],
            )}
          </div>
          <div
            data-testid={`${prefix}-lock-toast-saved`}
            style={{ marginTop: "4px", fontSize: "0.82rem" }}
          >
            {hasSaveMoment
              ? fillLockTemplate(DEV_MSG.LOCK_TOAST_LAST_SAVE, [saveMoment])
              : DEV_MSG.LOCK_TOAST_LAST_SAVE_UNKNOWN}
          </div>
        </div>
      ) : null}
    </div>
  );
}
