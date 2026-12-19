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

import React, { useEffect, useState } from "react";
import { useDialogEscape } from "../architecture/useDialogEscape";
import type { PageTemplateSiteOption } from "../api/design/types";
import { catalogColors } from "../developer/catalogStyles";
import { DESIGN_MSG } from "./messages";

export interface PageTemplateImportDialogProps {
  open: boolean;
  busy: boolean;
  error: string | null;
  sites: readonly PageTemplateSiteOption[];
  onCancel: () => void;
  onSubmit: (input: { siteId: string; file: File }) => void;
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
  maxWidth: 520,
  width: "100%",
  padding: "1.25rem 1.5rem",
  boxShadow: "0 8px 24px rgba(0,0,0,0.12)",
};

const fieldStyle: React.CSSProperties = {
  display: "block",
  width: "100%",
  marginTop: 4,
  marginBottom: 12,
  padding: "0.4rem 0.5rem",
  fontSize: "0.95rem",
  boxSizing: "border-box",
};

/**
 * Import a CM1 page template XML file for a site (issue #8540). Persists
 * via the site-filed save
 * {@code POST /pagemanagement/template/site/{siteId}} (see
 * {@code importPageTemplateXml} — the legacy multipart import servlet is
 * stubbed in this build).
 */
export function PageTemplateImportDialog({
  open,
  busy,
  error,
  sites,
  onCancel,
  onSubmit,
}: PageTemplateImportDialogProps): React.ReactElement | null {
  const [siteId, setSiteId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  useDialogEscape(open, busy, onCancel);

  useEffect(() => {
    if (!open) {
      return;
    }
    setSiteId(sites.length > 0 ? sites[0].id : "");
    setFile(null);
    setLocalError(null);
    // sites is the dialog-open seed for the default site selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Sites load asynchronously after the dialog opens; fall back to the
  // first loaded site until the operator changes the selection.
  const effectiveSiteId = siteId || (sites.length > 0 ? sites[0].id : "");

  if (!open) {
    return null;
  }

  const shownError = localError || error;

  return (
    <div
      style={overlayStyle}
      data-testid="design-layout-import-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="design-layout-import-title"
      aria-describedby="design-layout-import-hint"
    >
      <div style={panelStyle}>
        <h2 id="design-layout-import-title" style={{ marginTop: 0 }}>
          {DESIGN_MSG.PT_IMPORT_TITLE}
        </h2>
        <p
          id="design-layout-import-hint"
          style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
        >
          {DESIGN_MSG.PT_IMPORT_HINT}
        </p>
        <label htmlFor="design-layout-import-site">
          {DESIGN_MSG.PT_IMPORT_SITE}
        </label>
        <select
          id="design-layout-import-site"
          data-testid="design-layout-import-site"
          style={fieldStyle}
          value={effectiveSiteId}
          disabled={busy}
          onChange={(e) => setSiteId(e.target.value)}
        >
          {sites.map((site) => (
            <option key={site.id} value={site.id}>
              {site.name}
            </option>
          ))}
        </select>
        <label htmlFor="design-layout-import-file">
          {DESIGN_MSG.PT_IMPORT_FILE}
        </label>
        <input
          id="design-layout-import-file"
          data-testid="design-layout-import-file"
          type="file"
          accept=".xml,text/xml,application/xml"
          style={fieldStyle}
          disabled={busy}
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        {shownError ? (
          <div
            role="alert"
            data-testid="design-layout-import-error"
            style={{ color: catalogColors.error, marginBottom: 12 }}
          >
            {shownError}
          </div>
        ) : null}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button
            type="button"
            data-testid="design-layout-import-cancel"
            disabled={busy}
            onClick={onCancel}
          >
            {DESIGN_MSG.PT_IMPORT_CANCEL}
          </button>
          <button
            type="button"
            data-testid="design-layout-import-submit"
            disabled={busy}
            onClick={() => {
              if (!effectiveSiteId) {
                setLocalError(DESIGN_MSG.PT_IMPORT_SITE_REQUIRED);
                return;
              }
              if (!file) {
                setLocalError(DESIGN_MSG.PT_IMPORT_FILE_REQUIRED);
                return;
              }
              setLocalError(null);
              onSubmit({ siteId: effectiveSiteId, file });
            }}
          >
            {DESIGN_MSG.PT_IMPORT_SUBMIT}
          </button>
        </div>
      </div>
    </div>
  );
}
