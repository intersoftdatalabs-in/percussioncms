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

import React, { useEffect, useMemo, useRef, useState } from "react";
import { withCmsContextPrefix } from "../api/paths";
import { catalogColors } from "../developer/catalogStyles";
import {
  createCanvasMessage,
  normalizeOrigin,
  postCanvasMessage,
  subscribeCanvasMessages,
  type CanvasMessage,
  type CanvasTarget,
} from "../visualCanvas";
import { DESIGN_MSG } from "./messages";
import {
  buildTemplatePreviewDocument,
  buildTemplatePreviewModel,
  TEMPLATE_PREVIEW_VIEWPORT_IDS,
  type TemplatePreviewRegionInput,
  type TemplatePreviewViewportId,
} from "./pageTemplateStylePreview";

export interface PageTemplateStylePreviewPanelProps {
  /** Selected template theme (empty = no theme). */
  theme: string;
  /**
   * Catalog {@code cssFilePath} for the selected theme. When the theme
   * preview is enabled the resolved stylesheet is loaded inside the
   * preview iframe; omit when the caller has no catalog entry.
   */
  themeCssFilePath?: string;
  /** Operator CSS override text to preview (sanitized before applying). */
  cssOverride: string;
  /** Regions to sketch in the preview frame, in tree order. */
  regions?: readonly TemplatePreviewRegionInput[];
  /** Extra template-level classes applied to the preview frame. */
  extraCssClasses?: string;
  viewport: TemplatePreviewViewportId;
  onViewportChange: (viewport: TemplatePreviewViewportId) => void;
  customWidth?: string;
  onCustomWidthChange?: (value: string) => void;
  themePreviewEnabled: boolean;
  onThemePreviewToggle: (enabled: boolean) => void;
  /** data-testid prefix; defaults to the layout-editor surface. */
  testIdPrefix?: string;
  /**
   * Selected canvas target mirrored into the preview iframe through the
   * typed {@code host/select} protocol message (#9069). Null clears it.
   */
  selectedTarget?: CanvasTarget | null;
  /**
   * Hovered canvas target mirrored into the preview iframe through the
   * typed {@code host/hover} protocol message (#9069). Null clears it.
   */
  hoveredTarget?: CanvasTarget | null;
  /**
   * Receives validated {@code canvas/*} messages posted by the preview
   * iframe (origin-exact + source-window checked via {@code visualCanvas}).
   */
  onCanvasMessage?: (message: CanvasMessage) => void;
}

/** Stable key for a canvas target so effect deps ignore object identity drift. */
function canvasTargetKey(target: CanvasTarget | null | undefined): string {
  if (target == null) return "";
  switch (target.kind) {
    case "region":
      return `region:${target.regionId}`;
    case "widget":
      return `widget:${target.regionId}:${target.widgetId}`;
    case "slot":
      return `slot:${target.slotId}:${target.relationshipId ?? ""}`;
    case "field":
      return `field:${target.fieldName}`;
    default:
      return "";
  }
}

const VIEWPORT_LABEL_KEYS: Record<TemplatePreviewViewportId, string> = {
  desktop: DESIGN_MSG.LAYOUT_VIEWPORT_DESKTOP,
  tablet: DESIGN_MSG.LAYOUT_VIEWPORT_TABLET,
  mobile: DESIGN_MSG.LAYOUT_VIEWPORT_MOBILE,
  custom: DESIGN_MSG.LAYOUT_VIEWPORT_CUSTOM,
};

/** Resolve the preview base href to an absolute URL when the origin is known. */
function absolutePreviewBaseHref(href: string): string {
  if (!href) return "";
  try {
    const origin =
      typeof window !== "undefined" ? window.location?.origin : undefined;
    if (origin && origin !== "null") {
      return new URL(href, origin).href;
    }
  } catch {
    // Fall back to the already validated root-relative href.
  }
  return href;
}

/**
 * CSS class/style override panel with live theme preview toggle and
 * responsive viewport switcher (Spec 998 T009, issue #8965).
 *
 * <p>Shared by the page-template layout editor (theme + CSS override +
 * region classes, persisted on layout save) and the HTML metadata panel
 * (style blocks extracted from the saved head content). The preview is a
 * structured sketch rendered in an isolated {@code <iframe srcDoc>} at
 * exactly the preset viewport width: global selectors in the theme or
 * CSS override apply only inside that document (they cannot hide or
 * restyle editor chrome), {@code @media} queries evaluate against the
 * preset width, the selected theme's stylesheet is fetched and applied, and
 * the CSS override is applied last so it wins over the theme and over
 * the zero-specificity sketch chrome. It is a sketch of regions and
 * classes, not a replay of rendered output, so no server render
 * round-trip is needed while editing.</p>
 */
export function PageTemplateStylePreviewPanel({
  theme,
  themeCssFilePath,
  cssOverride,
  regions,
  extraCssClasses,
  viewport,
  onViewportChange,
  customWidth,
  onCustomWidthChange,
  themePreviewEnabled,
  onThemePreviewToggle,
  testIdPrefix = "design-layout-style-preview",
  selectedTarget,
  hoveredTarget,
  onCanvasMessage,
}: PageTemplateStylePreviewPanelProps): React.ReactElement {
  const model = buildTemplatePreviewModel({
    theme,
    themeCssFilePath,
    cssOverride,
    viewportId: viewport,
    customWidth,
    themePreviewEnabled,
    regions,
    extraCssClasses,
  });
  const frameWidth = model.viewport?.width;
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [frameLoadTick, setFrameLoadTick] = useState(0);
  const onCanvasMessageRef = useRef(onCanvasMessage);
  onCanvasMessageRef.current = onCanvasMessage;
  const previewOrigin = useMemo(
    () =>
      typeof window !== "undefined"
        ? normalizeOrigin(window.location?.origin ?? "")
        : null,
    [],
  );
  const viewportId = model.viewport?.id ?? null;
  const viewportWidth = model.viewport?.width ?? null;
  const viewportHeight = model.viewport?.height ?? null;
  const selectedTargetRef = useRef(selectedTarget);
  selectedTargetRef.current = selectedTarget;
  const hoveredTargetRef = useRef(hoveredTarget);
  hoveredTargetRef.current = hoveredTarget;
  const selectedKey = canvasTargetKey(selectedTarget);
  const hoveredKey = canvasTargetKey(hoveredTarget);

  // Host -> canvas typed protocol messages. Re-sent whenever the iframe
  // document (re)loads, the resolved viewport changes, or the selection /
  // hover target changes; each post carries an explicit http(s) target
  // origin (never "*") through the shared visualCanvas protocol.
  useEffect(() => {
    if (frameLoadTick === 0 || previewOrigin == null) return;
    const frame = iframeRef.current;
    const targetWindow = frame?.contentWindow;
    if (targetWindow == null) return;
    if (viewportId != null && viewportWidth != null) {
      const viewportMessage = createCanvasMessage("host/viewport", {
        presetId: viewportId,
        width: viewportWidth,
        ...(viewportHeight != null ? { height: viewportHeight } : {}),
      });
      postCanvasMessage(targetWindow, viewportMessage, previewOrigin);
    }
    const selectMessage = createCanvasMessage("host/select", {
      target: selectedTargetRef.current ?? null,
    });
    postCanvasMessage(targetWindow, selectMessage, previewOrigin);
    const hoverMessage = createCanvasMessage("host/hover", {
      target: hoveredTargetRef.current ?? null,
    });
    postCanvasMessage(targetWindow, hoverMessage, previewOrigin);
  }, [
    frameLoadTick,
    previewOrigin,
    viewportId,
    viewportWidth,
    viewportHeight,
    selectedKey,
    hoveredKey,
  ]);

  // Canvas -> host subscription: exact origin allow-list, iframe source
  // binding, and envelope/payload schema validation reject foreign or
  // malformed messages before they reach the host callback.
  useEffect(() => {
    if (previewOrigin == null || typeof window === "undefined") return;
    const frame = iframeRef.current;
    const source = frame?.contentWindow;
    if (source == null) return;
    return subscribeCanvasMessages(window, {
      allowedOrigins: [previewOrigin],
      expectedSource: source,
      onMessage: (message) => {
        onCanvasMessageRef.current?.(message);
      },
    });
  }, [previewOrigin, frameLoadTick]);

  const blockedReasons = model.sanitizedCss.reasons.join(", ");
  const themeStylesheetHref = model.themeStylesheetHref
    ? withCmsContextPrefix(model.themeStylesheetHref)
    : "";
  // Absolute base URL: Chromium's srcdoc parser resolves the theme CSS
  // @import/url references against the raw base value as well as the
  // document base, so a root-relative base href produced a second request
  // against the editor page path. Resolving to the page origin keeps
  // every relative reference under the fetched stylesheet URL.
  const themeBaseHref = absolutePreviewBaseHref(themeStylesheetHref);

  // Load the selected theme's stylesheet text for the preview document.
  // Fetched (not <link>ed) so the same-origin content-type check and
  // the builder's sanitizer always apply: a non-CSS response
  // (login/error HTML) or a failed request simply yields no theme
  // layer, with no console MIME errors. The builder anchors the
  // document base href at this fetched URL so relative @import and
  // url(...) rules resolve under the installed web_resources tree.
  const [themeCssState, setThemeCssState] = useState<{ href: string; css: string }>({
    href: "",
    css: "",
  });
  useEffect(() => {
    if (!themeStylesheetHref || typeof fetch !== "function") return;
    let cancelled = false;
    const href = themeStylesheetHref;
    fetch(href, {
      credentials: "same-origin",
      headers: { Accept: "text/css" },
    })
      .then(async (res) => {
        if (!res.ok) return "";
        const contentType = res.headers.get("content-type") ?? "";
        if (!contentType.includes("text/css") && !contentType.includes("text/plain")) {
          return "";
        }
        const text = await res.text();
        return text.trimStart().startsWith("<") ? "" : text;
      })
      .then((text) => {
        if (!cancelled) setThemeCssState({ href, css: text });
      })
      .catch(() => {
        if (!cancelled) setThemeCssState({ href, css: "" });
      });
    return () => {
      cancelled = true;
    };
  }, [themeStylesheetHref]);
  // Only the stylesheet fetched for the current href may be applied; a
  // stale fetch from a previous theme never survives an href change.
  const fetchedThemeCss =
    themeCssState.href === themeStylesheetHref ? themeCssState.css : "";

  const previewDocument = buildTemplatePreviewDocument({
    model,
    themeCss: fetchedThemeCss,
    themeBaseHref,
    testIdPrefix,
    emptyText: DESIGN_MSG.LAYOUT_STYLE_PREVIEW_EMPTY,
    bridgeTargetOrigin: previewOrigin ?? undefined,
  });

  return (
    <section
      data-testid={testIdPrefix}
      style={{
        border: `1px solid ${catalogColors.softBorder}`,
        borderRadius: "6px",
        padding: "12px",
        marginTop: "12px",
        background: "#fff",
        // The card is light; never inherit a dark editor's light text color
        // (WCAG AA contrast, #9218 full-root axe scan).
        color: catalogColors.text,
      }}
    >
      <h3 style={{ fontSize: "1rem", margin: "0 0 4px" }}>
        {DESIGN_MSG.LAYOUT_STYLE_PREVIEW_TITLE}
      </h3>
      <p style={{ color: catalogColors.muted, fontSize: "0.85rem", margin: "0 0 10px" }}>
        {DESIGN_MSG.LAYOUT_STYLE_PREVIEW_HINT}
      </p>

      <div
        role="radiogroup"
        aria-label={DESIGN_MSG.LAYOUT_VIEWPORT}
        style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}
      >
        {TEMPLATE_PREVIEW_VIEWPORT_IDS.map((presetId) => {
          const selected = viewport === presetId;
          return (
            <button
              key={presetId}
              type="button"
              role="radio"
              aria-checked={selected}
              data-testid={`${testIdPrefix}-viewport-${presetId}`}
              data-viewport-id={presetId}
              onClick={() => onViewportChange(presetId)}
              style={{
                padding: "4px 10px",
                borderRadius: "999px",
                border: `1px solid ${catalogColors.softBorder}`,
                background: selected ? catalogColors.accent : "transparent",
                color: selected ? "#fff" : catalogColors.text,
                cursor: "pointer",
                font: "inherit",
              }}
            >
              {VIEWPORT_LABEL_KEYS[presetId]}
            </button>
          );
        })}
        {viewport === "custom" ? (
          <span style={{ display: "inline-flex", gap: "6px", alignItems: "center" }}>
            <label htmlFor={`${testIdPrefix}-custom-width`} style={{ fontSize: "0.85rem" }}>
              {DESIGN_MSG.LAYOUT_VIEWPORT_CUSTOM_WIDTH}
            </label>
            <input
              id={`${testIdPrefix}-custom-width`}
              data-testid={`${testIdPrefix}-viewport-custom-width`}
              aria-label={DESIGN_MSG.LAYOUT_VIEWPORT_CUSTOM_WIDTH}
              inputMode="numeric"
              value={customWidth ?? ""}
              onChange={(e) => onCustomWidthChange?.(e.target.value)}
              style={{
                width: "90px",
                padding: "4px 6px",
                border: `1px solid ${catalogColors.softBorder}`,
                borderRadius: "4px",
                font: "inherit",
              }}
            />
          </span>
        ) : null}
      </div>

      <label
        style={{
          display: "inline-flex",
          gap: "8px",
          alignItems: "center",
          marginTop: "10px",
          cursor: "pointer",
        }}
      >
        <input
          type="checkbox"
          data-testid={`${testIdPrefix}-theme-toggle`}
          aria-label={DESIGN_MSG.LAYOUT_THEME_PREVIEW}
          checked={themePreviewEnabled}
          onChange={(e) => onThemePreviewToggle(e.target.checked)}
        />
        {DESIGN_MSG.LAYOUT_THEME_PREVIEW}
      </label>

      {model.sanitizedCss.blocked ? (
        <div
          role="alert"
          data-testid={`${testIdPrefix}-css-blocked`}
          style={{ color: catalogColors.error, fontSize: "0.85rem", marginTop: "8px" }}
        >
          {DESIGN_MSG.LAYOUT_STYLE_PREVIEW_CSS_BLOCKED.replace("{0}", blockedReasons)}
        </div>
      ) : null}
      {model.customWidthInvalid ? (
        <div
          role="alert"
          data-testid={`${testIdPrefix}-viewport-invalid`}
          style={{ color: catalogColors.error, fontSize: "0.85rem", marginTop: "8px" }}
        >
          {DESIGN_MSG.LAYOUT_VIEWPORT_CUSTOM_WIDTH_INVALID}
        </div>
      ) : null}

      <div
        data-testid={`${testIdPrefix}-frame`}
        data-viewport={viewport}
        data-viewport-width={frameWidth != null ? String(frameWidth) : ""}
        data-theme={themePreviewEnabled ? theme : ""}
        data-theme-preview={themePreviewEnabled ? "on" : "off"}
        data-theme-stylesheet-href={themeStylesheetHref}
        style={{
          marginTop: "10px",
          border: `1px solid ${catalogColors.softBorder}`,
          borderRadius: "6px",
          padding: "12px",
          width: "100%",
          boxSizing: "border-box",
          background: "#fafbfc",
        }}
      >
        <div
          data-testid={`${testIdPrefix}-summary`}
          style={{ fontSize: "0.85rem", color: catalogColors.muted, marginBottom: "8px" }}
        >
          {`${VIEWPORT_LABEL_KEYS[viewport]}${frameWidth != null ? ` · ${frameWidth}px` : ""}${
            themePreviewEnabled && theme ? ` · ${theme}` : ""
          }`}
        </div>
        {/* Horizontal scroll (not clipping) when the preset is wider
            than the panel: the iframe keeps the exact preset width so
            @media queries inside the preview evaluate truthfully. */}
        <div
          style={{ overflowX: "auto" }}
          tabIndex={0}
          role="region"
          aria-label={DESIGN_MSG.LAYOUT_STYLE_PREVIEW_TITLE}
          data-testid={`${testIdPrefix}-scroll-region`}
        >
          {/* No sandbox attribute: the srcDoc is fully generated here
              (escaped text, sanitized CSS, and at most the trusted
              origin-checked canvas sender-bridge script from
              visualCanvas/canvasSenderBridge), and a sandbox repeatedly
              logged blocked-script console errors in Chromium on every
              preview render. */}
          <iframe
            ref={iframeRef}
            data-testid={`${testIdPrefix}-iframe`}
            title={DESIGN_MSG.LAYOUT_STYLE_PREVIEW_TITLE}
            srcDoc={previewDocument}
            onLoad={() => setFrameLoadTick((tick) => tick + 1)}
            style={{
              display: "block",
              border: 0,
              background: "#fafbfc",
              width: frameWidth != null ? `${frameWidth}px` : "100%",
              maxWidth: "none",
              height: "480px",
              flex: "none",
            }}
          />
        </div>
      </div>
    </section>
  );
}
