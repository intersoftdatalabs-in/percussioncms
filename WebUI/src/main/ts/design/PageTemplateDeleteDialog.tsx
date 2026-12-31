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

import React, { useEffect, useRef } from "react";
import {
  useDialogEscape,
  useDialogFocusTrap,
} from "../architecture/useDialogEscape";
import { catalogColors } from "../developer/catalogStyles";
import { DESIGN_MSG } from "./messages";

export interface PageTemplateDeleteDialogProps {
  open: boolean;
  busy: boolean;
  error: string | null;
  /** Operator-facing label or name shown in the confirm sentence. */
  label: string;
  /**
   * Pre-delete affected-pages check (issue #9709): total pages using this
   * template from {@code pagesByTemplate}. {@code null}/undefined hides the
   * section (check not run); {@link affectedLoading} shows the checking
   * state instead.
   */
  affectedCount?: number | null;
  /** Sample affected pages previewed in the warning (name + path). */
  affectedPages?: readonly { name: string; path?: string }[];
  affectedLoading?: boolean;
  /**
   * The usage lookup failed. The dialog degrades to a graceful fallback
   * sentence and deletion stays available — the check must never trap the
   * operator with no way to confirm.
   */
  affectedError?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

const overlayStyle: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  background: "rgba(15, 23, 42, 0.45)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  zIndex: 1000,
  padding: 16,
};

const panelStyle: React.CSSProperties = {
  background: "#fff",
  borderRadius: 8,
  border: `1px solid ${catalogColors.headerBorder}`,
  maxWidth: 480,
  width: "100%",
  padding: "1.25rem 1.5rem",
  boxShadow: "0 8px 24px rgba(0,0,0,0.12)",
};

/**
 * Confirm delete of a CM1 page template (issue #8540). Persists via
 * {@code DELETE /pagemanagement/template/{id}}.
 */
export function PageTemplateDeleteDialog({
  open,
  busy,
  error,
  label,
  affectedCount,
  affectedPages,
  affectedLoading = false,
  affectedError = false,
  onCancel,
  onConfirm,
}: PageTemplateDeleteDialogProps): React.ReactElement | null {
  const rootRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useDialogEscape(open, busy, onCancel);
  // Keep Tab/Shift+Tab inside this aria-modal dialog and move initial
  // focus to Cancel (destructive-confirm convention, e.g.
  // PageTemplateSitesDialog post-#9720), so keyboard users cannot reach
  // the background editor behind the dialog or confirm by accident.
  useDialogFocusTrap(open, rootRef, cancelRef);

  // While busy every control is disabled, so the trap's initial-focus
  // pass finds nothing to focus. Once busy settles, pull focus into the
  // dialog if it escaped (or never arrived) — the already-focused case
  // is untouched.
  useEffect(() => {
    if (!open || busy) {
      return;
    }
    const root = rootRef.current;
    if (!root || root.contains(document.activeElement)) {
      return;
    }
    cancelRef.current?.focus();
  }, [open, busy]);

  if (!open) {
    return null;
  }

  return (
    <div
      ref={rootRef}
      style={overlayStyle}
      data-testid="design-layout-delete-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="design-layout-delete-title"
      aria-describedby="design-layout-delete-hint"
    >
      <div style={panelStyle}>
        <h2 id="design-layout-delete-title" style={{ marginTop: 0 }}>
          {DESIGN_MSG.PT_DELETE_TITLE}
        </h2>
        <p
          id="design-layout-delete-hint"
          style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
        >
          {DESIGN_MSG.PT_DELETE_HINT}
        </p>
        <p data-testid="design-layout-delete-confirm">
          {DESIGN_MSG.PT_DELETE_CONFIRM.replace("{0}", label)}
        </p>
        {affectedLoading || affectedError || affectedCount != null ? (
          <div
            data-testid="design-layout-delete-affected"
            style={{ marginBottom: 12 }}
          >
            {affectedLoading ? (
              <p
                data-testid="design-layout-delete-affected-loading"
                style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
              >
                {DESIGN_MSG.PT_DELETE_AFFECTED_LOADING}
              </p>
            ) : affectedError ? (
              <p
                role="status"
                data-testid="design-layout-delete-affected-fallback"
                style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
              >
                {DESIGN_MSG.PT_DELETE_AFFECTED_FALLBACK}
              </p>
            ) : affectedCount === 0 ? (
              <p data-testid="design-layout-delete-affected-none">
                {DESIGN_MSG.PT_USAGE_EMPTY}
              </p>
            ) : (
              <>
                <p data-testid="design-layout-delete-affected-count">
                  {DESIGN_MSG.PT_USAGE_COUNT.replace(
                    "{0}",
                    String(affectedCount ?? 0),
                  )}
                </p>
                {affectedPages && affectedPages.length > 0 ? (
                  <ul
                    data-testid="design-layout-delete-affected-preview"
                    style={{ margin: "0 0 8px", paddingLeft: 18 }}
                  >
                    {affectedPages.map((page, index) => (
                      <li key={`${page.name}-${index}`}>
                        {page.name}
                        {page.path ? (
                          <span
                            style={{
                              color: catalogColors.muted,
                              fontSize: "0.85rem",
                              fontFamily: "monospace",
                            }}
                          >
                            {" "}
                            ({page.path})
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {affectedCount != null &&
                affectedPages &&
                affectedCount > affectedPages.length ? (
                  <p
                    data-testid="design-layout-delete-affected-more"
                    style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
                  >
                    {DESIGN_MSG.PT_USAGE_MORE.replace(
                      "{0}",
                      String(affectedCount - affectedPages.length),
                    )}
                  </p>
                ) : null}
              </>
            )}
          </div>
        ) : null}
        {error ? (
          <div
            role="alert"
            data-testid="design-layout-delete-error"
            style={{ color: catalogColors.error, marginBottom: 12 }}
          >
            {error}
          </div>
        ) : null}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button
            ref={cancelRef}
            type="button"
            data-testid="design-layout-delete-cancel"
            disabled={busy}
            onClick={onCancel}
          >
            {DESIGN_MSG.PT_DELETE_CANCEL}
          </button>
          <button
            type="button"
            data-testid="design-layout-delete-submit"
            disabled={busy}
            onClick={onConfirm}
            style={{
              background: catalogColors.error,
              color: "#fff",
              border: "none",
              borderRadius: 4,
              padding: "6px 12px",
              cursor: busy ? "not-allowed" : "pointer",
              font: "inherit",
            }}
          >
            {DESIGN_MSG.PT_DELETE_SUBMIT}
          </button>
        </div>
      </div>
    </div>
  );
}
