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

import React, { useEffect, useMemo, useState } from "react";
import {
  extractRestErrorMessage,
  isApiError,
  isSessionRedirectError,
} from "../api/client";
import {
  listLayoutThemes,
  loadPageTemplateHtmlMetadata,
  loadPageTemplateLayout,
  savePageTemplateHtmlMetadata,
} from "../api/design/pageTemplateLayoutApi";
import type {
  LayoutThemeOption,
  PageTemplateHtmlMetadata,
  PageTemplateLayout,
} from "../api/design/types";
import { useExplorerConfirmDialog } from "../contentExplorer/useExplorerConfirmDialog";
import { catalogColors } from "../developer/catalogStyles";
import { message } from "../i18n/message";
import { DESIGN_MSG } from "./messages";
import { flattenRegions, widgetsForRegion } from "./pageTemplateLayoutModel";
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
 * Stable fingerprint of the editable metadata fields plus the derived
 * docType kind / custom value (#9662). The derived kind (not the raw
 * stored selection) is snapshotted so legacy {@code PERC_*} selections
 * that map to a kind on load do not read as immediately dirty; the
 * custom value participates only while the custom kind is selected, so
 * switching away and back to the loaded kind is clean again.
 */
function metadataSnapshot(
  metadata: PageTemplateHtmlMetadata,
  docTypeKind: string,
  customDocType: string,
): string {
  return JSON.stringify({
    additionalHeadContent: metadata.additionalHeadContent ?? "",
    afterBodyStartContent: metadata.afterBodyStartContent ?? "",
    beforeBodyCloseContent: metadata.beforeBodyCloseContent ?? "",
    protectedRegion: metadata.protectedRegion ?? "",
    protectedRegionText: metadata.protectedRegionText ?? "",
    description: metadata.description ?? "",
    docTypeKind,
    customDocType: docTypeKind === "custom" ? customDocType : "",
  });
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
  onEditLayout,
  onSaved,
  onSavingChange,
}: {
  idOrName: string;
  onBack: () => void;
  /**
   * Reverse navigation to the layout editor (#9803). Rendered as an
   * **Edit layout** button when provided; guarded by the same
   * dirty-state discard confirmation as Back.
   */
  onEditLayout?: () => void;
  /**
   * Fired after a successful metadata save (#9663). The layout panel
   * uses it to reconcile the freshly saved metadata into a mounted
   * layout editor kept behind this panel, so a later layout save
   * cannot revert the metadata with stale source XML.
   */
  onSaved?: () => void;
  /**
   * Fired with `true` when a save request starts and `false` when it
   * settles (#9663 Codex round 3). The layout panel blocks editor
   * persistence across that window so no layout save can serialize
   * stale source XML while the metadata POST (and the reconciliation
   * reload after it) is still in flight.
   */
  onSavingChange?: (saving: boolean) => void;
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
  const [baselineSnapshot, setBaselineSnapshot] = useState<string | null>(
    null,
  );
  const [previewLayout, setPreviewLayout] =
    useState<PageTemplateLayout | null>(null);
  const [layoutThemes, setLayoutThemes] = useState<LayoutThemeOption[]>([]);
  // In-app dirty-back confirmation, matching PageTemplateLayoutEditor
  // (#9126): never the native browser confirm.
  const dialogs = useExplorerConfirmDialog("design-layout-metadata-confirm");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setNotice(null);
    setMetadata(null);
    setBaselineSnapshot(null);
    setPreviewLayout(null);
    setLayoutThemes([]);
    loadPageTemplateHtmlMetadata(idOrName)
      .then((loaded) => {
        if (cancelled) return;
        const kind = initialDocTypeKind(loaded);
        const custom = initialCustomDocType(loaded);
        setMetadata(loaded);
        setDocTypeKind(kind);
        setCustomDocType(custom);
        setBaselineSnapshot(metadataSnapshot(loaded, kind, custom));
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setError(metadataErrMsg(e, DESIGN_MSG.PT_METADATA_LOAD_ERROR));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    // Best-effort live preview inputs (#9662): the metadata load above is
    // authoritative, so layout/theme failures degrade to the protected
    // region sketch instead of blocking the metadata editor.
    listLayoutThemes()
      .then((themes) => {
        if (!cancelled) setLayoutThemes(themes);
      })
      .catch(() => {
        // Degrade: preview renders without a theme stylesheet.
      });
    loadPageTemplateLayout(idOrName)
      .then((loaded) => {
        if (!cancelled) setPreviewLayout(loaded);
      })
      .catch(() => {
        // Degrade: preview falls back to the protected-region sketch.
      });
    return () => {
      cancelled = true;
    };
  }, [idOrName]);

  const dirty =
    metadata != null &&
    baselineSnapshot != null &&
    metadataSnapshot(metadata, docTypeKind, customDocType) !==
      baselineSnapshot;

  // Browser-level dirty guard: warn on tab close/reload with unsaved edits.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  /**
   * Dirty-state navigation guard (#9662), matching the layout editor:
   * confirm through the shared in-app dialog before discarding edits.
   * Cancel resolves false (fail-closed) and keeps the panel mounted.
   */
  async function handleBack(): Promise<void> {
    // Never leave while a save is in flight (#9663 Codex round 3):
    // the panel unmounts before onSaved can reconcile a mounted
    // editor, and its result/error would be lost.
    if (busy) return;
    if (
      dirty &&
      !(await dialogs.confirm(message(DESIGN_MSG.PT_METADATA_DIRTY_CONFIRM)))
    ) {
      return;
    }
    onBack();
  }

  /**
   * Reverse navigation to the layout editor (#9803): same in-flight and
   * dirty-state guard as Back so unsaved metadata is never discarded
   * silently.
   */
  async function handleEditLayout(): Promise<void> {
    if (busy || !onEditLayout) return;
    if (
      dirty &&
      !(await dialogs.confirm(message(DESIGN_MSG.PT_METADATA_DIRTY_CONFIRM)))
    ) {
      return;
    }
    onEditLayout();
  }

  const previewRegions = useMemo(() => {
    if (previewLayout) {
      return flattenRegions(previewLayout.rootRegion).map((row) => ({
        regionId: row.region.regionId,
        cssClass: row.region.cssClass,
        depth: row.depth,
        widgets: widgetsForRegion(previewLayout, row.region.regionId).map(
          (widget) => ({
            widgetId: widget.id ?? "",
            name: widget.name ?? "",
          }),
        ),
      }));
    }
    const protectedRegion = metadata?.protectedRegion.trim() ?? "";
    return protectedRegion
      ? [{ regionId: protectedRegion, cssClass: "", depth: 0 }]
      : [];
  }, [metadata?.protectedRegion, previewLayout]);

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
    onSavingChange?.(true);
    setError(null);
    setNotice(null);
    try {
      await savePageTemplateHtmlMetadata(toSave);
      setMetadata(toSave);
      setBaselineSnapshot(
        metadataSnapshot(toSave, docTypeKind, customDocType),
      );
      setNotice(DESIGN_MSG.PT_METADATA_SAVED);
      onSaved?.();
    } catch (e: unknown) {
      setError(metadataErrMsg(e, DESIGN_MSG.PT_METADATA_SAVE_ERROR));
    } finally {
      setBusy(false);
      onSavingChange?.(false);
    }
  }

  const disabled = busy || loading || metadata == null;
  const saveDisabled = disabled || !dirty;
  const docTypeOptions =
    metadata?.docType.options.length && metadata.docType.options.length > 0
      ? metadata.docType.options
      : [{ option: "custom", value: customDocType }];

  return (
    <div
      data-testid="design-layout-metadata-panel"
      data-dirty={dirty || undefined}
    >
      <div
        style={{
          display: "flex",
          gap: 8,
          flexWrap: "wrap",
          marginBottom: "12px",
        }}
      >
        <button
          type="button"
          data-testid="design-layout-metadata-back"
          aria-label={DESIGN_MSG.PT_METADATA_BACK_ARIA}
          disabled={busy}
          onClick={() => void handleBack()}
          style={{
            background: "transparent",
            border: `1px solid ${catalogColors.softBorder}`,
            borderRadius: "4px",
            padding: "6px 12px",
            cursor: busy ? "not-allowed" : "pointer",
            opacity: busy ? 0.6 : 1,
            font: "inherit",
          }}
        >
          {DESIGN_MSG.PT_METADATA_BACK}
        </button>
        {onEditLayout ? (
          <button
            type="button"
            data-testid="design-layout-metadata-edit-layout"
            aria-label={DESIGN_MSG.LAYOUT_OPEN_ARIA.replace(
              "{0}",
              idOrName,
            )}
            disabled={busy}
            onClick={() => void handleEditLayout()}
            style={{
              background: "transparent",
              border: `1px solid ${catalogColors.softBorder}`,
              borderRadius: "4px",
              padding: "6px 12px",
              cursor: busy ? "not-allowed" : "pointer",
              opacity: busy ? 0.6 : 1,
              font: "inherit",
            }}
          >
            {DESIGN_MSG.LAYOUT_OPEN}
          </button>
        ) : null}
      </div>
      <h2 style={{ margin: "0 0 12px" }} data-testid="design-layout-metadata-title">
        {DESIGN_MSG.PT_METADATA_TITLE}
      </h2>
      {dirty ? (
        <div
          role="status"
          data-testid="design-layout-metadata-dirty"
          style={{
            color: catalogColors.muted,
            fontSize: "0.85rem",
            margin: "0 0 8px",
          }}
        >
          {DESIGN_MSG.PT_METADATA_DIRTY}
        </div>
      ) : null}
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
          <div style={{ marginBottom: 14 }}>
            <label
              htmlFor="design-layout-metadata-description"
              style={labelStyle}
            >
              {DESIGN_MSG.TPL_CREATE_DESCRIPTION}
            </label>
            <textarea
              id="design-layout-metadata-description"
              data-testid="design-layout-metadata-description"
              aria-label={DESIGN_MSG.TPL_CREATE_DESCRIPTION}
              style={{ ...inputStyle, minHeight: "60px", resize: "vertical" }}
              value={metadata.description ?? ""}
              disabled={disabled}
              onChange={(e) =>
                patch((current) => ({
                  ...current,
                  description: e.target.value,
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
              onChange={(e) => {
                setDocTypeKind(e.target.value);
                setNotice(null);
                setError(null);
              }}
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
                onChange={(e) => {
                  setCustomDocType(e.target.value);
                  setNotice(null);
                  setError(null);
                }}
              />
            </div>
          ) : null}
          <PageTemplateStylePreviewPanel
            testIdPrefix="design-layout-metadata-style-preview"
            theme={previewLayout?.theme ?? ""}
            themeCssFilePath={
              layoutThemes.find((option) => option.name === previewLayout?.theme)
                ?.cssFilePath
            }
            cssOverride={extractStyleBlocksFromHeadContent(
              metadata.additionalHeadContent,
            )}
            regions={previewRegions}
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
            disabled={saveDisabled}
            onClick={() => void handleSave()}
            style={{
              marginTop: "12px",
              padding: "8px 16px",
              background: saveDisabled
                ? catalogColors.disabled
                : catalogColors.accent,
              color: "#fff",
              border: "none",
              borderRadius: "4px",
              cursor: saveDisabled ? "not-allowed" : "pointer",
              font: "inherit",
            }}
          >
            {DESIGN_MSG.PT_METADATA_SAVE}
          </button>
        </div>
      ) : null}
      {dialogs.element}
    </div>
  );
}
