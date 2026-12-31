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
import type { PageTemplateSiteOption } from "../api/design/types";
import { catalogColors } from "../developer/catalogStyles";
import { DESIGN_MSG } from "./messages";

export interface PageTemplateSitesDialogProps {
  open: boolean;
  busy: boolean;
  loading: boolean;
  error: string | null;
  /** Operator-facing template label/name shown in the title hint. */
  label: string;
  sites: readonly PageTemplateSiteOption[];
  selectedSiteIds: readonly string[];
  onToggle: (siteId: string, checked: boolean) => void;
  onCancel: () => void;
  onSave: () => void;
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
 * Assign a CM1 page template to sites (issue #8540). Persists via
 * {@code POST /sitemanage/sitetemplates/} ({@code assignTemplates}); the
 * checked set is the full replacement assignment.
 */
export function PageTemplateSitesDialog({
  open,
  busy,
  loading,
  error,
  label,
  sites,
  selectedSiteIds,
  onToggle,
  onCancel,
  onSave,
}: PageTemplateSitesDialogProps): React.ReactElement | null {
  const rootRef = useRef<HTMLDivElement>(null);
  const firstSiteRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useDialogEscape(open, busy, onCancel);
  // Keep Tab/Shift+Tab inside this aria-modal dialog and move initial
  // focus to the first site checkbox (shared pattern, e.g.
  // ChangePageTemplateDialog), so keyboard users cannot reach the live
  // background editor (incl. its Save control) behind the dialog.
  useDialogFocusTrap(open, rootRef, firstSiteRef);

  // The panel opens this dialog while the site list is still loading:
  // at open time every control is disabled, so the trap's initial-focus
  // pass finds nothing to focus and focus stays on the background
  // opener. Once loading/busy settles, pull focus into the dialog if it
  // escaped (or never arrived) — the already-focused case is untouched.
  useEffect(() => {
    if (!open || loading || busy) {
      return;
    }
    const root = rootRef.current;
    if (!root || root.contains(document.activeElement)) {
      return;
    }
    (firstSiteRef.current ?? cancelRef.current)?.focus();
  }, [open, loading, busy]);

  if (!open) {
    return null;
  }

  const selected = new Set(selectedSiteIds);
  const disabled = busy || loading;

  return (
    <div
      ref={rootRef}
      style={overlayStyle}
      data-testid="design-layout-sites-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="design-layout-sites-title"
      aria-describedby="design-layout-sites-hint"
    >
      <div style={panelStyle}>
        <h2 id="design-layout-sites-title" style={{ marginTop: 0 }}>
          {DESIGN_MSG.PT_SITES_TITLE}
        </h2>
        <p
          id="design-layout-sites-hint"
          style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
        >
          {`${label} — ${DESIGN_MSG.PT_SITES_HINT}`}
        </p>
        {loading ? (
          <div data-testid="design-layout-sites-loading">
            {DESIGN_MSG.PT_SITES_LOADING}
          </div>
        ) : sites.length === 0 ? (
          <div data-testid="design-layout-sites-empty">
            {DESIGN_MSG.PT_SITES_EMPTY}
          </div>
        ) : (
          <div>
            {sites.map((site, index) => (
              <label
                key={site.id}
                htmlFor={`design-layout-site-${index}`}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  marginBottom: 8,
                }}
              >
                <input
                  ref={index === 0 ? firstSiteRef : undefined}
                  id={`design-layout-site-${index}`}
                  data-testid={`design-layout-site-${index}`}
                  type="checkbox"
                  checked={selected.has(site.id)}
                  disabled={disabled}
                  onChange={(e) => onToggle(site.id, e.target.checked)}
                />
                {site.name}
              </label>
            ))}
          </div>
        )}
        {error ? (
          <div
            role="alert"
            data-testid="design-layout-sites-error"
            style={{ color: catalogColors.error, marginBottom: 12 }}
          >
            {error}
          </div>
        ) : null}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button
            ref={cancelRef}
            type="button"
            data-testid="design-layout-sites-cancel"
            disabled={disabled}
            onClick={onCancel}
          >
            {DESIGN_MSG.PT_SITES_CANCEL}
          </button>
          <button
            type="button"
            data-testid="design-layout-sites-save"
            // Never save with an empty site catalog: a failed/empty load
            // would post siteIds=[] and wipe every existing assignment.
            disabled={disabled || sites.length === 0}
            onClick={onSave}
          >
            {DESIGN_MSG.PT_SITES_SAVE}
          </button>
        </div>
      </div>
    </div>
  );
}
