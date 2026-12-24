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
 * Layout-mode page region overrides (spec 998 T014 / #8967, FR-008).
 *
 * <p>Renders the page regions returned by {@code GET /pages/{id}}.
 * Locked template regions are visibly protected: a Locked badge, the
 * read-only hint, plain widget rows, and no edit controls. Unlocked
 * regions expose add (widget catalog pick), move up/down, and remove
 * per editable widget; every mutation is applied through the guarded
 * pure helpers in {@code pageLayoutOverrides.ts} and only persists when
 * the author saves — the parent Page Template is never touched.</p>
 */

import React, { useState } from "react";
import type { LayoutWidgetOption } from "../api/design/types";
import type { PageRegionWire, PageWidgetWire } from "../api/pages/pagesApi";
import { message } from "../i18n/message";
import styles from "./AssemblyHost.module.css";
import { ASSEMBLY_MSG } from "./messages";
import {
  isPageRegionLocked,
  isPageWidgetLocked,
} from "./pageLayoutOverrides";

export interface PageRegionOverridesPanelProps {
  /** Working-copy regions, or {@code null} when overrides are unavailable. */
  regions: readonly PageRegionWire[] | null;
  /** Widget catalog choices for the add-widget pickers (unlocked regions). */
  widgetOptions: readonly LayoutWidgetOption[];
  saving: boolean;
  dirty: boolean;
  notice: string | null;
  noticeRole: "status" | "alert";
  onMove: (regionName: string, widgetIndex: number, direction: "up" | "down") => void;
  onRemove: (regionName: string, widgetIndex: number) => void;
  onAdd: (regionName: string, option: LayoutWidgetOption) => void;
  onSave: () => void;
  onDiscard: () => void;
}

function widgetLabel(widget: PageWidgetWire): string {
  const primary = widget.name?.trim() || widget.type?.trim() || widget.id?.trim();
  return primary || message(ASSEMBLY_MSG.REGION_WIDGET);
}

export function PageRegionOverridesPanel({
  regions,
  widgetOptions,
  saving,
  dirty,
  notice,
  noticeRole,
  onMove,
  onRemove,
  onAdd,
  onSave,
  onDiscard,
}: PageRegionOverridesPanelProps): React.ReactElement {
  const [addSelection, setAddSelection] = useState<Record<string, string>>({});

  return (
    <section
      className={styles.overridePanel}
      data-testid="assembly-page-regions"
      aria-label={message(ASSEMBLY_MSG.PAGE_REGIONS_TITLE)}
    >
      <h3 className={styles.overrideTitle}>
        {message(ASSEMBLY_MSG.PAGE_REGIONS_TITLE)}
      </h3>
      {regions == null ? (
        <p className={styles.overrideNote} data-testid="assembly-page-regions-unavailable">
          {message(ASSEMBLY_MSG.PAGE_REGIONS_UNAVAILABLE)}
        </p>
      ) : regions.length === 0 ? (
        <p className={styles.overrideNote} data-testid="assembly-page-regions-empty">
          {message(ASSEMBLY_MSG.PAGE_REGIONS_EMPTY)}
        </p>
      ) : (
        <>
          {regions.map((region) => {
            const locked = isPageRegionLocked(region);
            const selectedOptionId = addSelection[region.name] ?? "";
            const selectedOption = widgetOptions.find(
              (option) => option.id === selectedOptionId,
            );
            return (
              <div
                key={region.name}
                className={styles.overrideRegion}
                data-testid={`assembly-region-${region.name}`}
                data-locked={locked ? "true" : "false"}
              >
                <div className={styles.overrideRegionHead}>
                  <strong>{region.name}</strong>
                  {locked ? (
                    <span
                      className={styles.overrideBadgeLocked}
                      data-testid={`assembly-region-${region.name}-locked`}
                    >
                      {message(ASSEMBLY_MSG.REGION_LOCKED)}
                    </span>
                  ) : (
                    <span
                      className={styles.overrideBadgeUnlocked}
                      data-testid={`assembly-region-${region.name}-unlocked`}
                    >
                      {message(ASSEMBLY_MSG.REGION_UNLOCKED)}
                    </span>
                  )}
                  {locked ? (
                    <span className={styles.overrideNote}>
                      {message(ASSEMBLY_MSG.REGION_LOCKED_HINT)}
                    </span>
                  ) : null}
                </div>
                {region.widgets.length > 0 ? (
                  <ul className={styles.overrideWidgetList}>
                    {region.widgets.map((widget, index) => {
                      const label = widgetLabel(widget);
                      const editableWidget = !isPageWidgetLocked(region, widget);
                      return (
                        <li
                          key={`${region.name}-${index}-${widget.id ?? widget.name ?? widget.type ?? ""}`}
                          className={styles.overrideWidgetRow}
                          data-testid={`assembly-region-widget-${region.name}-${index}`}
                        >
                          <span>{label}</span>
                          {editableWidget ? (
                            <>
                              <button
                                type="button"
                                className={styles.slotBtn}
                                data-testid={`assembly-region-widget-move-up-${region.name}-${index}`}
                                aria-label={message(
                                  ASSEMBLY_MSG.REGION_WIDGET_MOVE_UP_LABEL,
                                  [label],
                                )}
                                disabled={saving || index === 0}
                                onClick={() => onMove(region.name, index, "up")}
                              >
                                {message(ASSEMBLY_MSG.SLOT_MOVE_UP)}
                              </button>
                              <button
                                type="button"
                                className={styles.slotBtn}
                                data-testid={`assembly-region-widget-move-down-${region.name}-${index}`}
                                aria-label={message(
                                  ASSEMBLY_MSG.REGION_WIDGET_MOVE_DOWN_LABEL,
                                  [label],
                                )}
                                disabled={saving || index >= region.widgets.length - 1}
                                onClick={() => onMove(region.name, index, "down")}
                              >
                                {message(ASSEMBLY_MSG.SLOT_MOVE_DOWN)}
                              </button>
                              <button
                                type="button"
                                className={styles.slotBtn}
                                data-testid={`assembly-region-widget-remove-${region.name}-${index}`}
                                aria-label={message(
                                  ASSEMBLY_MSG.REGION_WIDGET_REMOVE_LABEL,
                                  [label],
                                )}
                                disabled={saving}
                                onClick={() => onRemove(region.name, index)}
                              >
                                {message(ASSEMBLY_MSG.SLOT_REMOVE)}
                              </button>
                            </>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
                {!locked ? (
                  <div className={styles.overrideAddRow}>
                    <label htmlFor={`assembly-region-add-type-${region.name}`}>
                      {message(ASSEMBLY_MSG.REGION_WIDGET_TYPE_LABEL)}
                    </label>
                    <select
                      id={`assembly-region-add-type-${region.name}`}
                      data-testid={`assembly-region-add-type-${region.name}`}
                      value={selectedOptionId}
                      disabled={saving || widgetOptions.length === 0}
                      onChange={(event) =>
                        setAddSelection((prev) => ({
                          ...prev,
                          [region.name]: event.target.value,
                        }))
                      }
                    >
                      <option value="">{message(ASSEMBLY_MSG.REGION_WIDGET)}</option>
                      {widgetOptions.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label?.trim() || option.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className={styles.slotBtn}
                      data-testid={`assembly-region-add-${region.name}`}
                      disabled={saving || selectedOption == null}
                      onClick={() => {
                        if (selectedOption != null) {
                          onAdd(region.name, selectedOption);
                        }
                      }}
                    >
                      {message(ASSEMBLY_MSG.REGION_WIDGET_ADD)}
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
          <div className={styles.overrideActions}>
            <button
              type="button"
              className={styles.slotBtn}
              data-testid="assembly-layout-override-save"
              disabled={saving || !dirty}
              onClick={onSave}
            >
              {message(ASSEMBLY_MSG.LAYOUT_OVERRIDE_SAVE)}
            </button>
            <button
              type="button"
              className={styles.slotBtn}
              data-testid="assembly-layout-override-discard"
              disabled={saving || !dirty}
              onClick={onDiscard}
            >
              {message(ASSEMBLY_MSG.SLOT_CANCEL)}
            </button>
            {notice ? (
              <span role={noticeRole} data-testid="assembly-layout-override-notice">
                {notice}
              </span>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}
