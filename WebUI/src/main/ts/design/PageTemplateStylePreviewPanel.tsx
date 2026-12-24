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

import React from "react";
import { catalogColors } from "../developer/catalogStyles";
import { DESIGN_MSG } from "./messages";
import {
  buildTemplatePreviewModel,
  TEMPLATE_PREVIEW_VIEWPORT_IDS,
  type TemplatePreviewRegionInput,
  type TemplatePreviewViewportId,
} from "./pageTemplateStylePreview";

export interface PageTemplateStylePreviewPanelProps {
  /** Selected template theme (empty = no theme). */
   theme: string;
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
}

const VIEWPORT_LABEL_KEYS: Record<TemplatePreviewViewportId, string> = {
  desktop: DESIGN_MSG.LAYOUT_VIEWPORT_DESKTOP,
  tablet: DESIGN_MSG.LAYOUT_VIEWPORT_TABLET,
  mobile: DESIGN_MSG.LAYOUT_VIEWPORT_MOBILE,
  custom: DESIGN_MSG.LAYOUT_VIEWPORT_CUSTOM,
};

/**
 * CSS class/style override panel with live theme preview toggle and
 * responsive viewport switcher (Spec 998 T009, issue #8965).
 *
 * <p>Shared by the page-template layout editor (theme + CSS override +
 * region classes, persisted on layout save) and the HTML metadata panel
 * (style blocks extracted from the saved head content). The preview is a
 * structured in-page sketch — a width-constrained frame carrying the
 * theme class and region CSS classes, with the sanitized CSS applied in a
 * {@code <style>} text node — never an iframe replay of rendered output,
 * so no server round-trip is needed while editing.</p>
 */
export function PageTemplateStylePreviewPanel({
  theme,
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
}: PageTemplateStylePreviewPanelProps): React.ReactElement {
  const model = buildTemplatePreviewModel({
    theme,
    cssOverride,
    viewportId: viewport,
    customWidth,
    themePreviewEnabled,
    regions,
    extraCssClasses,
  });
  const frameWidth = model.viewport?.width;
  const blockedReasons = model.sanitizedCss.blocked
    ? model.sanitizedCss.reasons.join(", ")
    : model.sanitizedCss.reasons.join(", ");

  return (
    <section
      data-testid={testIdPrefix}
      style={{
        border: `1px solid ${catalogColors.softBorder}`,
        borderRadius: "6px",
        padding: "12px",
        marginTop: "12px",
        background: "#fff",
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
              aria-pressed={selected}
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
        className={model.frameClassName || undefined}
        style={{
          marginTop: "10px",
          border: `1px solid ${catalogColors.softBorder}`,
          borderRadius: "6px",
          padding: "12px",
          maxWidth: frameWidth != null ? `${frameWidth}px` : undefined,
          width: "100%",
          boxSizing: "border-box",
          background: "#fafbfc",
          transition: "max-width 120ms ease",
        }}
      >
        {model.sanitizedCss.css ? (
          <style data-testid={`${testIdPrefix}-css`}>{model.sanitizedCss.css}</style>
        ) : null}
        <div
          data-testid={`${testIdPrefix}-summary`}
          style={{ fontSize: "0.85rem", color: catalogColors.muted, marginBottom: "8px" }}
        >
          {`${VIEWPORT_LABEL_KEYS[viewport]}${frameWidth != null ? ` · ${frameWidth}px` : ""}${
            themePreviewEnabled && theme ? ` · ${theme}` : ""
          }`}
        </div>
        {model.regions.length === 0 ? (
          <div
            data-testid={`${testIdPrefix}-empty`}
            style={{ color: catalogColors.muted, fontSize: "0.85rem" }}
          >
            {DESIGN_MSG.LAYOUT_STYLE_PREVIEW_EMPTY}
          </div>
        ) : (
          model.regions.map((region, index) => (
            <div
              key={`${region.regionId}-${index}`}
              data-testid={`${testIdPrefix}-region-${index}`}
              data-region-id={region.regionId}
              className={region.classTokens.join(" ") || undefined}
              style={{
                border: `1px dashed ${catalogColors.softBorder}`,
                borderRadius: "4px",
                padding: "8px 10px",
                marginBottom: "8px",
                marginLeft: `${region.depth * 16}px`,
                background: "#fff",
                fontSize: "0.85rem",
              }}
            >
              <code>{region.regionId}</code>
              {region.cssClass ? (
                <span style={{ color: catalogColors.muted }}> · {region.cssClass}</span>
              ) : null}
            </div>
          ))
        )}
      </div>
    </section>
  );
}
