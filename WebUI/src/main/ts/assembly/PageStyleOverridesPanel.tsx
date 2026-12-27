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

/**
 * Style-mode page CSS overrides with live theme preview (spec 998
 * T015 / #8967, FR-008).
 *
 * <p>The author edits the page-level CSS override text; the shared
 * design style-preview panel renders it (sanitized, applied last over
 * the page template theme) in an isolated srcDoc iframe at the chosen
 * viewport, sketching the page regions. Saving persists the CSS into
 * the marked style block of the override {@code head} via the
 * author-authorized scoped {@code PUT /pages/{id}/layout-style-overrides}
 * (#9052) — the Page Template itself is never changed. The host refuses
 * sanitizer-blocked CSS before saving; the preview panel surfaces the
 * same block notice while editing.</p>
 */

import React, { useState } from "react";
import { PageTemplateStylePreviewPanel } from "../design/PageTemplateStylePreviewPanel";
import type { TemplatePreviewRegionInput } from "../design/pageTemplateStylePreview";
import type { TemplatePreviewViewportId } from "../design/pageTemplateStylePreview";
import { message } from "../i18n/message";
import { DESIGN_MSG } from "../design/messages";
import styles from "./AssemblyHost.module.css";
import { ASSEMBLY_MSG } from "./messages";

export interface PageStyleOverridesPanelProps {
  /** False when no page document could be loaded for this item. */
  available: boolean;
  cssOverride: string;
  onCssChange: (css: string) => void;
  /** Page template theme name ("" when unknown); preview-only when blank. */
  theme: string;
  themeCssFilePath?: string;
  regions: readonly TemplatePreviewRegionInput[];
  saving: boolean;
  dirty: boolean;
  notice: string | null;
  noticeRole: "status" | "alert";
  onSave: () => void;
  onDiscard: () => void;
  /**
   * Bounded Style override undo/redo (#9244). Optional so panel-only
   * callers/tests render no history buttons; AssemblyHost wires them to
   * its style history stack with proper disabled states.
   */
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
}

export function PageStyleOverridesPanel({
  available,
  cssOverride,
  onCssChange,
  theme,
  themeCssFilePath,
  regions,
  saving,
  dirty,
  notice,
  noticeRole,
  onSave,
  onDiscard,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
}: PageStyleOverridesPanelProps): React.ReactElement {
  const [viewport, setViewport] = useState<TemplatePreviewViewportId>("desktop");
  const [customWidth, setCustomWidth] = useState("");
  const [themePreviewEnabled, setThemePreviewEnabled] = useState(true);
  // Accessible names are composed from the translated visible label so
  // they always contain it (WCAG 2.5.3 label-in-name, #9259): the TMX
  // sentence for the aria explanation does not necessarily contain the
  // visible Undo/Redo wording in every locale (e.g. de Redo).
  const undoLabel = DESIGN_MSG.LAYOUT_UNDO;
  const redoLabel = DESIGN_MSG.LAYOUT_REDO;

  return (
    <section
      className={styles.overridePanel}
      data-testid="assembly-style-overrides"
      aria-label={message(ASSEMBLY_MSG.MODE_STYLE_TITLE)}
    >
      <h3 className={styles.overrideTitle}>
        {message(ASSEMBLY_MSG.MODE_STYLE_TITLE)}
      </h3>
      <p className={styles.styleNote} data-testid="assembly-style-note">
        {message(ASSEMBLY_MSG.MODE_STYLE_NOTE)}
      </p>
      {!available ? (
        <p className={styles.overrideNote} data-testid="assembly-style-unavailable">
          {message(ASSEMBLY_MSG.STYLE_UNAVAILABLE)}
        </p>
      ) : (
        <>
          <div className={styles.styleControls}>
            <label htmlFor="assembly-style-css">
              {message(ASSEMBLY_MSG.STYLE_CSS_LABEL)}
            </label>
            <textarea
              id="assembly-style-css"
              className={styles.styleCssInput}
              data-testid="assembly-style-css"
              rows={5}
              value={cssOverride}
              placeholder={message(ASSEMBLY_MSG.STYLE_CSS_PLACEHOLDER)}
              disabled={saving}
              spellCheck={false}
              onChange={(event) => onCssChange(event.target.value)}
            />
            <div className={styles.overrideActions}>
              {onUndo ? (
                <button
                  type="button"
                  className={styles.slotBtn}
                  data-testid="assembly-style-undo"
                  aria-label={`${undoLabel} — ${message(ASSEMBLY_MSG.OVERRIDE_UNDO_ARIA)}`}
                  disabled={saving || !canUndo}
                  onClick={onUndo}
                >
                  {undoLabel}
                </button>
              ) : null}
              {onRedo ? (
                <button
                  type="button"
                  className={styles.slotBtn}
                  data-testid="assembly-style-redo"
                  aria-label={`${redoLabel} — ${message(ASSEMBLY_MSG.OVERRIDE_REDO_ARIA)}`}
                  disabled={saving || !canRedo}
                  onClick={onRedo}
                >
                  {redoLabel}
                </button>
              ) : null}
              <button
                type="button"
                className={styles.slotBtn}
                data-testid="assembly-style-save"
                disabled={saving || !dirty}
                onClick={onSave}
              >
                {message(ASSEMBLY_MSG.STYLE_OVERRIDE_SAVE)}
              </button>
              <button
                type="button"
                className={styles.slotBtn}
                data-testid="assembly-style-discard"
                disabled={saving || !dirty}
                onClick={onDiscard}
              >
                {message(ASSEMBLY_MSG.SLOT_CANCEL)}
              </button>
              {notice ? (
                <span role={noticeRole} data-testid="assembly-style-notice">
                  {notice}
                </span>
              ) : null}
            </div>
          </div>
          <PageTemplateStylePreviewPanel
            testIdPrefix="assembly-style-preview"
            theme={theme}
            themeCssFilePath={themeCssFilePath}
            cssOverride={cssOverride}
            regions={regions}
            viewport={viewport}
            onViewportChange={setViewport}
            customWidth={customWidth}
            onCustomWidthChange={setCustomWidth}
            themePreviewEnabled={themePreviewEnabled}
            onThemePreviewToggle={setThemePreviewEnabled}
          />
        </>
      )}
    </section>
  );
}
