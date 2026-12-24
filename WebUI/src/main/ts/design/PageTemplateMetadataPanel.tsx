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
import {
  extractRestErrorMessage,
  isApiError,
  isSessionRedirectError,
} from "../api/client";
import {
  loadPageTemplateHtmlMetadata,
  savePageTemplateHtmlMetadata,
} from "../api/design/pageTemplateLayoutApi";
import type { PageTemplateHtmlMetadata } from "../api/design/types";
import { catalogColors } from "../developer/catalogStyles";
import { DESIGN_MSG } from "./messages";
import { PageTemplateStylePreviewPanel } from "./PageTemplateStylePreviewPanel";
import {
  extractStyleBlocksFromHeadContent,
  type TemplatePreviewViewportId,
} from "./pageTemplateStylePreview";

function metadataErrMsg(err: unknown, fallback: string): string {
  if (isSessionRedirectError(err)) return DESIGN_MSG.SESSION_REDIRECT;
  if (isApiError(err)) {
    const fromBody = extractRestErrorMessage(err.body);
    if (fromBody) return `${fallback} ${fromBody}`;
    return `${fallback} (${err.status})`;
  }
  if (err instanceof Error && err.message) return `${fallback} ${err.message}`;
  return fallback;
}

const inputStyle: React.CSSProperties = {
  padding: "7px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  font: "inherit",
  width: "100%",
  boxSizing: "border-box",
};

const codeAreaStyle: React.CSSProperties = {
  ...inputStyle,
  fontFamily:
    "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
  fontSize: "0.85rem",
  minHeight: "90px",
  resize: "vertical",
  whiteSpace: "pre",
};

const labelStyle: React.CSSProperties = {
  display: "block",
  marginBottom: 4,
  fontWeight: 600,
};

const hintStyle: React.CSSProperties = {
  color: catalogColors.muted,
  fontSize: "0.85rem",
  margin: "0 0 6px",
};

/**
 * DocType kind to preselect. The server contract stores the option KEY in
 * {@code docType.selected} ({@code xhtml} / {@code html5} / {@code custom},
 * see {@code PSMetadataDocTypeUtils}) while {@code options[].value} carries
 * the doctype markup — match by key, with legacy {@code PERC_*} token and
 * value fallbacks for older payloads.
 */
function initialDocTypeKind(metadata: PageTemplateHtmlMetadata): string {
  const options = metadata.docType.options;
  const selectedKey = (metadata.docType.selected ?? "").trim().toLowerCase();
  const byKey = options.find(
    (option) => option.option.toLowerCase() === selectedKey,
  );
  if (byKey) return byKey.option;
  const legacyTokenKind =
    selectedKey === "perc_html5"
      ? "html5"
      : selectedKey === "perc_xhtml"
        ? "xhtml"
        : null;
  if (legacyTokenKind) {
    const byToken = options.find(
      (option) => option.option.toLowerCase() === legacyTokenKind,
    );
    if (byToken) return byToken.option;
  }
  const byValue = options.find(
    (option) => option.value === metadata.docType.selected,
  );
  if (byValue) return byValue.option;
  if (options.some((option) => option.option.toLowerCase() === "custom")) {
    return "custom";
  }
  return options[0]?.option ?? "custom";
}

function initialCustomDocType(metadata: PageTemplateHtmlMetadata): string {
  const custom = metadata.docType.options.find(
    (option) => option.option === "custom",
  );
  if (custom) return custom.value;
  const kind = initialDocTypeKind(metadata);
  return kind === "custom" ? metadata.docType.selected : "";
}

/**
 * CM1 page-template HTML metadata editor (issue #8540): head/body code
 * slots, protected regions, and doc type, persisted through
 * {@code loadTemplateMetadata} / {@code saveTemplateMetadata} — separate
 * from the layout XML save so metadata edits never rewrite regions.
 */
export function PageTemplateMetadataPanel({
  idOrName,
  onBack,
}: {
  idOrName: string;
  onBack: () => void;
}): React.ReactElement {
  const [metadata, setMetadata] =
    useState<PageTemplateHtmlMetadata | null>(null);
  const [docTypeKind, setDocTypeKind] = useState("custom");
  const [customDocType, setCustomDocType] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [previewViewport, setPreviewViewport] =
    useState<TemplatePreviewViewportId>("desktop");
  const [previewCustomWidth, setPreviewCustomWidth] = useState("1024");
  const [themePreviewEnabled, setThemePreviewEnabled] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setNotice(null);
    setMetadata(null);
    loadPageTemplateHtmlMetadata(idOrName)
      .then((loaded) => {
        if (cancelled) return;
        setMetadata(loaded);
        setDocTypeKind(initialDocTypeKind(loaded));
        setCustomDocType(initialCustomDocType(loaded));
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setError(metadataErrMsg(e, DESIGN_MSG.PT_METADATA_LOAD_ERROR));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [idOrName]);

  function patch(
    updater: (current: PageTemplateHtmlMetadata) => PageTemplateHtmlMetadata,
  ): void {
    if (!metadata) return;
    setMetadata(updater(metadata));
    setNotice(null);
    setError(null);
  }

  async function handleSave(): Promise<void> {
    if (!metadata) return;
    const loadedOptions = metadata.docType.options;
    const options = loadedOptions.map((option) =>
      option.option === "custom"
        ? { ...option, value: customDocType }
        : { ...option },
    );
    if (!options.some((option) => option.option === "custom")) {
      options.push({ option: "custom", value: customDocType });
    }
    // Server contract: selected is the option KEY; the markup travels in
    // options[].value (custom's value is the operator's custom doctype).
    const selected = docTypeKind;
    const toSave: PageTemplateHtmlMetadata = {
      ...metadata,
      docType: { selected, options },
    };
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await savePageTemplateHtmlMetadata(toSave);
      setMetadata(toSave);
      setNotice(DESIGN_MSG.PT_METADATA_SAVED);
    } catch (e: unknown) {
      setError(metadataErrMsg(e, DESIGN_MSG.PT_METADATA_SAVE_ERROR));
    } finally {
      setBusy(false);
    }
  }

  const disabled = busy || loading || metadata == null;
  const docTypeOptions =
    metadata?.docType.options.length && metadata.docType.options.length > 0
      ? metadata.docType.options
      : [{ option: "custom", value: customDocType }];

  return (
    <div data-testid="design-layout-metadata-panel">
      <button
        type="button"
        data-testid="design-layout-metadata-back"
        aria-label={DESIGN_MSG.PT_METADATA_BACK_ARIA}
        onClick={onBack}
        style={{
          marginBottom: "12px",
          background: "transparent",
          border: `1px solid ${catalogColors.softBorder}`,
          borderRadius: "4px",
          padding: "6px 12px",
          cursor: "pointer",
          font: "inherit",
        }}
      >
        {DESIGN_MSG.PT_METADATA_BACK}
      </button>
      <h2 style={{ margin: "0 0 12px" }} data-testid="design-layout-metadata-title">
        {DESIGN_MSG.PT_METADATA_TITLE}
      </h2>
      {error ? (
        <div
          role="alert"
          data-testid="design-layout-metadata-error"
          style={{ color: catalogColors.error, marginBottom: "8px" }}
        >
          {error}
        </div>
      ) : null}
      {notice ? (
        <div
          role="status"
          data-testid="design-layout-metadata-notice"
          style={{ color: "#276749", marginBottom: "8px" }}
        >
          {notice}
        </div>
      ) : null}
      {loading ? (
        <div data-testid="design-layout-metadata-loading">
          {DESIGN_MSG.PT_METADATA_LOADING}
        </div>
      ) : null}
      {metadata ? (
        <div style={{ maxWidth: 720 }}>
          <div style={{ marginBottom: 14 }}>
            <label htmlFor="design-layout-metadata-head" style={labelStyle}>
              {DESIGN_MSG.PT_METADATA_HEAD}
            </label>
            <p style={hintStyle}>{DESIGN_MSG.PT_METADATA_HEAD_HINT}</p>
            <textarea
              id="design-layout-metadata-head"
              data-testid="design-layout-metadata-head"
              aria-label={DESIGN_MSG.PT_METADATA_HEAD}
              style={codeAreaStyle}
              value={metadata.additionalHeadContent}
              disabled={disabled}
              spellCheck={false}
              onChange={(e) =>
                patch((current) => ({
                  ...current,
                  additionalHeadContent: e.target.value,
                }))
              }
            />
          </div>
          <div style={{ marginBottom: 14 }}>
            <label
              htmlFor="design-layout-metadata-after-body-start"
              style={labelStyle}
            >
              {DESIGN_MSG.PT_METADATA_AFTER_BODY_START}
            </label>
            <textarea
              id="design-layout-metadata-after-body-start"
              data-testid="design-layout-metadata-after-body-start"
              aria-label={DESIGN_MSG.PT_METADATA_AFTER_BODY_START}
              style={codeAreaStyle}
              value={metadata.afterBodyStartContent}
              disabled={disabled}
              spellCheck={false}
              onChange={(e) =>
                patch((current) => ({
                  ...current,
                  afterBodyStartContent: e.target.value,
                }))
              }
            />
          </div>
          <div style={{ marginBottom: 14 }}>
            <label
              htmlFor="design-layout-metadata-before-body-close"
              style={labelStyle}
            >
              {DESIGN_MSG.PT_METADATA_BEFORE_BODY_CLOSE}
            </label>
            <textarea
              id="design-layout-metadata-before-body-close"
              data-testid="design-layout-metadata-before-body-close"
              aria-label={DESIGN_MSG.PT_METADATA_BEFORE_BODY_CLOSE}
              style={codeAreaStyle}
              value={metadata.beforeBodyCloseContent}
              disabled={disabled}
              spellCheck={false}
              onChange={(e) =>
                patch((current) => ({
                  ...current,
                  beforeBodyCloseContent: e.target.value,
                }))
              }
            />
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: "12px",
              marginBottom: 14,
            }}
          >
            <div>
              <label
                htmlFor="design-layout-metadata-protected-region"
                style={labelStyle}
              >
                {DESIGN_MSG.PT_METADATA_PROTECTED_REGION}
              </label>
              <input
                id="design-layout-metadata-protected-region"
                data-testid="design-layout-metadata-protected-region"
                aria-label={DESIGN_MSG.PT_METADATA_PROTECTED_REGION}
                style={inputStyle}
                value={metadata.protectedRegion}
                disabled={disabled}
                onChange={(e) =>
                  patch((current) => ({
                    ...current,
                    protectedRegion: e.target.value,
                  }))
                }
              />
            </div>
            <div>
              <label
                htmlFor="design-layout-metadata-protected-region-text"
                style={labelStyle}
              >
                {DESIGN_MSG.PT_METADATA_PROTECTED_REGION_TEXT}
              </label>
              <input
                id="design-layout-metadata-protected-region-text"
                data-testid="design-layout-metadata-protected-region-text"
                aria-label={DESIGN_MSG.PT_METADATA_PROTECTED_REGION_TEXT}
                style={inputStyle}
                value={metadata.protectedRegionText}
                disabled={disabled}
                onChange={(e) =>
                  patch((current) => ({
                    ...current,
                    protectedRegionText: e.target.value,
                  }))
                }
              />
            </div>
          </div>
          <div style={{ marginBottom: 14, maxWidth: 420 }}>
            <label htmlFor="design-layout-metadata-doctype" style={labelStyle}>
              {DESIGN_MSG.PT_METADATA_DOCTYPE}
            </label>
            <select
              id="design-layout-metadata-doctype"
              data-testid="design-layout-metadata-doctype"
              aria-label={DESIGN_MSG.PT_METADATA_DOCTYPE}
              style={inputStyle}
              value={docTypeKind}
              disabled={disabled}
              onChange={(e) => setDocTypeKind(e.target.value)}
            >
              {docTypeOptions.map((option) => (
                <option key={option.option} value={option.option}>
                  {option.option}
                </option>
              ))}
            </select>
          </div>
          {docTypeKind === "custom" ? (
            <div style={{ marginBottom: 14 }}>
              <label
                htmlFor="design-layout-metadata-doctype-custom"
                style={labelStyle}
              >
                {DESIGN_MSG.PT_METADATA_DOCTYPE_CUSTOM}
              </label>
              <textarea
                id="design-layout-metadata-doctype-custom"
                data-testid="design-layout-metadata-doctype-custom"
                aria-label={DESIGN_MSG.PT_METADATA_DOCTYPE_CUSTOM}
                style={codeAreaStyle}
                value={customDocType}
                disabled={disabled}
                spellCheck={false}
                onChange={(e) => setCustomDocType(e.target.value)}
              />
            </div>
          ) : null}
          <PageTemplateStylePreviewPanel
            testIdPrefix="design-layout-metadata-style-preview"
            theme=""
            cssOverride={extractStyleBlocksFromHeadContent(
              metadata.additionalHeadContent,
            )}
            regions={
              metadata.protectedRegion.trim()
                ? [
                    {
                      regionId: metadata.protectedRegion.trim(),
                      cssClass: "",
                      depth: 0,
                    },
                  ]
                : []
            }
            viewport={previewViewport}
            onViewportChange={setPreviewViewport}
            customWidth={previewCustomWidth}
            onCustomWidthChange={setPreviewCustomWidth}
            themePreviewEnabled={themePreviewEnabled}
            onThemePreviewToggle={setThemePreviewEnabled}
          />
          <button
            type="button"
            data-testid="design-layout-metadata-save"
            disabled={disabled}
            onClick={() => void handleSave()}
            style={{
              marginTop: "12px",
              padding: "8px 16px",
              background: disabled
                ? catalogColors.disabled
                : catalogColors.accent,
              color: "#fff",
              border: "none",
              borderRadius: "4px",
              cursor: disabled ? "not-allowed" : "pointer",
              font: "inherit",
            }}
          >
            {DESIGN_MSG.PT_METADATA_SAVE}
          </button>
        </div>
      ) : null}
    </div>
  );
}
