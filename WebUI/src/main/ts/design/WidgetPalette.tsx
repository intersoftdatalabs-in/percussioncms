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
import type { LayoutWidgetOption } from "../api/design/types";
import { catalogColors } from "../developer/catalogStyles";
import {
  encodeLayoutDrag,
  filterWidgetOptions,
  WIDGET_DRAG_MIME,
  widgetOptionLabel,
} from "./layoutDragDrop";
import { DESIGN_MSG } from "./messages";

export interface WidgetPaletteProps {
  options: readonly LayoutWidgetOption[];
  query: string;
  onQueryChange: (query: string) => void;
  selectedDefinitionId: string;
  onSelectDefinition: (definitionId: string) => void;
  disabled: boolean;
  /** Region id that keyboard "Add to selected region" targets, or "". */
  selectedRegionId: string;
  onAddToSelectedRegion: () => void;
}

/**
 * Searchable widget palette for the CM1 page-template layout editor
 * (Spec 998 T008, #8964). Widgets can be dragged onto a canvas region or
 * selected with the keyboard and added to the currently selected region.
 */
export function WidgetPalette({
  options,
  query,
  onQueryChange,
  selectedDefinitionId,
  onSelectDefinition,
  disabled,
  selectedRegionId,
  onAddToSelectedRegion,
}: WidgetPaletteProps): React.ReactElement {
  const filtered = filterWidgetOptions(options, query);
  const selectedOption = options.find(
    (option) => option.id === selectedDefinitionId,
  );
  const canAdd = Boolean(selectedDefinitionId && selectedRegionId) && !disabled;

  return (
    <section
      data-testid="design-layout-palette"
      aria-label={DESIGN_MSG.LAYOUT_PALETTE}
      style={{
        border: `1px solid ${catalogColors.softBorder}`,
        borderRadius: "6px",
        padding: "12px",
        marginBottom: "18px",
        background: "#fafbfc",
      }}
    >
      <h3 style={{ fontSize: "1rem", marginTop: 0 }}>
        {DESIGN_MSG.LAYOUT_PALETTE}
      </h3>
      <label
        htmlFor="design-layout-palette-search"
        style={{ display: "block", marginBottom: 4, fontSize: "0.85rem" }}
      >
        {DESIGN_MSG.LAYOUT_PALETTE_SEARCH}
      </label>
      <input
        id="design-layout-palette-search"
        type="search"
        data-testid="design-layout-palette-search"
        aria-label={DESIGN_MSG.LAYOUT_PALETTE_SEARCH}
        placeholder={DESIGN_MSG.LAYOUT_PALETTE_SEARCH}
        style={{
          padding: "7px",
          border: `1px solid ${catalogColors.softBorder}`,
          borderRadius: "4px",
          font: "inherit",
          width: "100%",
          maxWidth: 420,
          boxSizing: "border-box",
        }}
        value={query}
        disabled={disabled}
        onChange={(event) => onQueryChange(event.target.value)}
      />

      {filtered.length === 0 ? (
        <div
          data-testid="design-layout-palette-empty"
          style={{
            color: catalogColors.muted,
            fontSize: "0.85rem",
            marginTop: 8,
          }}
        >
          {DESIGN_MSG.LAYOUT_PALETTE_EMPTY}
        </div>
      ) : (
        <ul
          data-testid="design-layout-palette-list"
          style={{
            listStyle: "none",
            padding: 0,
            margin: "10px 0 0",
            display: "flex",
            flexWrap: "wrap",
            gap: 8,
          }}
        >
          {filtered.map((option, index) => {
            const label = widgetOptionLabel(option);
            const selected = option.id === selectedDefinitionId;
            return (
              <li key={option.id}>
                <button
                  type="button"
                  draggable={!disabled}
                  data-testid={`design-layout-palette-item-${index}`}
                  data-widget-id={option.id}
                  aria-pressed={selected}
                  aria-label={DESIGN_MSG.LAYOUT_PALETTE_ITEM_ARIA.replace(
                    "{0}",
                    label,
                  )}
                  disabled={disabled}
                  onClick={() => onSelectDefinition(option.id)}
                  onDragStart={(event) => {
                    event.stopPropagation();
                    event.dataTransfer?.setData(
                      WIDGET_DRAG_MIME,
                      encodeLayoutDrag({
                        kind: "widget",
                        definitionId: option.id,
                      }),
                    );
                    if (event.dataTransfer) {
                      event.dataTransfer.effectAllowed = "copy";
                    }
                  }}
                  style={{
                    padding: "6px 10px",
                    border: `1px solid ${
                      selected ? catalogColors.accent : catalogColors.softBorder
                    }`,
                    borderRadius: 4,
                    background: selected ? "#e8f1fb" : "#fff",
                    color: catalogColors.text,
                    cursor: disabled ? "not-allowed" : "grab",
                    font: "inherit",
                    opacity: disabled ? 0.6 : 1,
                  }}
                >
                  {label}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          flexWrap: "wrap",
          marginTop: 10,
        }}
      >
        <span
          data-testid="design-layout-palette-target"
          style={{ color: catalogColors.muted, fontSize: "0.85rem" }}
        >
          {selectedRegionId
            ? DESIGN_MSG.LAYOUT_PALETTE_TARGET.replace(
                "{0}",
                selectedRegionId,
              )
            : DESIGN_MSG.LAYOUT_PALETTE_TARGET_NONE}
        </span>
        <button
          type="button"
          data-testid="design-layout-palette-add"
          aria-label={
            selectedOption
              ? DESIGN_MSG.LAYOUT_PALETTE_ADD_ARIA.replace(
                  "{0}",
                  widgetOptionLabel(selectedOption),
                ).replace("{1}", selectedRegionId)
              : DESIGN_MSG.LAYOUT_PALETTE_ADD
          }
          disabled={!canAdd}
          onClick={onAddToSelectedRegion}
          style={{
            padding: "4px 8px",
            border: `1px solid ${catalogColors.softBorder}`,
            borderRadius: 4,
            background: "transparent",
            color: catalogColors.text,
            cursor: canAdd ? "pointer" : "not-allowed",
            opacity: canAdd ? 1 : 0.6,
            font: "inherit",
          }}
        >
          {DESIGN_MSG.LAYOUT_PALETTE_ADD}
        </button>
      </div>
    </section>
  );
}
