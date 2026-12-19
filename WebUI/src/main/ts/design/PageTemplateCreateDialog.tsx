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
import type {
  PageTemplateSiteOption,
  PageTemplateSummary,
} from "../api/design/types";
import { catalogColors } from "../developer/catalogStyles";
import { DESIGN_MSG } from "./messages";

export interface PageTemplateCreateDialogProps {
  open: boolean;
  busy: boolean;
  error: string | null;
  /** Source templates the operator can clone from (current list rows). */
  sources: readonly PageTemplateSummary[];
  /** Prefilled new name (clone affordance on a row). */
  initialName?: string;
  /** Prefilled source template id (clone affordance on a row). */
  initialSourceId?: string;
  /**
   * Sites the clone is filed under (issue #8540): the pagemanagement
   * create endpoint clones site-less, and user templates are discovered
   * per site folder — the panel assigns the chosen site right after
   * create so the clone is visible in the list.
   */
  sites?: readonly PageTemplateSiteOption[];
  onCancel: () => void;
  onSubmit: (input: {
    name: string;
    sourceTemplateId: string;
    siteId: string;
  }) => void;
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
 * Create/clone a CM1 page template from a source template (issue #8540).
 * Persists via {@code GET /pagemanagement/template/create/{name}/{srcId}}.
 */
export function PageTemplateCreateDialog({
  open,
  busy,
  error,
  sources,
  initialName = "",
  initialSourceId = "",
  sites = [],
  onCancel,
  onSubmit,
}: PageTemplateCreateDialogProps): React.ReactElement | null {
  const [name, setName] = useState("");
  const [sourceId, setSourceId] = useState("");
  const [siteId, setSiteId] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  useDialogEscape(open, busy, onCancel);

  useEffect(() => {
    if (!open) {
      return;
    }
    setName(initialName);
    setSourceId(
      initialSourceId ||
        (sources.length > 0 ? sources[0].id : ""),
    );
    setSiteId(sites.length > 0 ? sites[0].id : "");
    setLocalError(null);
    // sources/sites/initial values are dialog-open seeds, not live dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialName, initialSourceId]);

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
      data-testid="design-layout-create-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="design-layout-create-title"
      aria-describedby="design-layout-create-hint"
    >
      <div style={panelStyle}>
        <h2 id="design-layout-create-title" style={{ marginTop: 0 }}>
          {DESIGN_MSG.PT_CREATE_TITLE}
        </h2>
        <p
          id="design-layout-create-hint"
          style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
        >
          {DESIGN_MSG.PT_CREATE_HINT}
        </p>
        <label htmlFor="design-layout-create-name">
          {DESIGN_MSG.PT_CREATE_NAME}
        </label>
        <input
          id="design-layout-create-name"
          data-testid="design-layout-create-name"
          style={fieldStyle}
          value={name}
          disabled={busy}
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
        />
        <label htmlFor="design-layout-create-source">
          {DESIGN_MSG.PT_CREATE_SOURCE}
        </label>
        <select
          id="design-layout-create-source"
          data-testid="design-layout-create-source"
          style={fieldStyle}
          value={sourceId}
          disabled={busy}
          onChange={(e) => setSourceId(e.target.value)}
        >
          {sources.map((source) => (
            <option key={source.id} value={source.id}>
              {`${source.label || source.name} (${source.name})`}
            </option>
          ))}
        </select>
        <label htmlFor="design-layout-create-site">
          {DESIGN_MSG.PT_CREATE_SITE}
        </label>
        <select
          id="design-layout-create-site"
          data-testid="design-layout-create-site"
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
        {shownError ? (
          <div
            role="alert"
            data-testid="design-layout-create-error"
            style={{ color: catalogColors.error, marginBottom: 12 }}
          >
            {shownError}
          </div>
        ) : null}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button
            type="button"
            data-testid="design-layout-create-cancel"
            disabled={busy}
            onClick={onCancel}
          >
            {DESIGN_MSG.PT_CREATE_CANCEL}
          </button>
          <button
            type="button"
            data-testid="design-layout-create-submit"
            disabled={busy}
            onClick={() => {
              const cleanName = name.trim();
              if (!cleanName || /\s/.test(cleanName) || cleanName.includes("/")) {
                setLocalError(DESIGN_MSG.PT_CREATE_NAME_REQUIRED);
                return;
              }
              if (!sourceId) {
                setLocalError(DESIGN_MSG.PT_CREATE_SOURCE_REQUIRED);
                return;
              }
              if (!effectiveSiteId) {
                setLocalError(DESIGN_MSG.PT_CREATE_SITE_REQUIRED);
                return;
              }
              setLocalError(null);
              onSubmit({
                name: cleanName,
                sourceTemplateId: sourceId,
                siteId: effectiveSiteId,
              });
            }}
          >
            {DESIGN_MSG.PT_CREATE_SUBMIT}
          </button>
        </div>
      </div>
    </div>
  );
}
