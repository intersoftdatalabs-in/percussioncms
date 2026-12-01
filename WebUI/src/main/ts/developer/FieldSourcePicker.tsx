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
import { catalogColors } from "./catalogStyles";

/**
 * One shared field-source picker for the UI-08 field-selection surfaces
 * (parent #1690, issue #7492).
 *
 * Display-format columns, search field criteria, and view field criteria
 * share the CX system-field catalog
 * ({@code DISPLAY_FORMAT_FIELD_CATALOG}) but historically rendered three
 * divergent select + add controls. This component owns the common chrome —
 * source {@code <select>}, optional per-surface extra controls (operator /
 * value / type via {@code renderExtras}), and the accent Add button — while
 * callers keep their panel-specific {@code data-testid} values so existing
 * Playwright surfaces keep passing unchanged.
 */
export interface FieldSourceOption {
  source: string;
  label: string;
}

interface FieldSourcePickerProps {
  /** DOM id of the source {@code <select>} (label htmlFor target). */
  selectId: string;
  /** Stable {@code data-testid} for the source {@code <select>}. */
  selectTestId: string;
  /** Stable {@code data-testid} for the Add button. */
  addTestId: string;
  /** Visible picker label (already through {@code DEV_MSG}). */
  pickerLabel: string;
  /** Add button text + aria-label (already through {@code DEV_MSG}). */
  addLabel: string;
  /** Empty-catalog option text (already through {@code DEV_MSG}). */
  noneLabel: string;
  /** Catalog options not already in use. */
  options: readonly FieldSourceOption[];
  /** Currently selected source value. */
  value: string;
  /** Busy disables every control. */
  busy: boolean;
  /** Validity of the current value; drives the Add enabled state. */
  canAdd: boolean;
  onChange: (value: string) => void;
  onAdd: () => void;
  /** Per-surface extra add-time controls (operator / value / type). */
  renderExtras?: () => React.ReactNode;
}

const pickerInputStyle: React.CSSProperties = {
  padding: "8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  font: "inherit",
};

const pickerActionButton: React.CSSProperties = {
  padding: "4px 8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  background: catalogColors.surface,
  cursor: "pointer",
  font: "inherit",
};

const pickerLabelStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: "4px",
};

export function FieldSourcePicker({
  selectId,
  selectTestId,
  addTestId,
  pickerLabel,
  addLabel,
  noneLabel,
  options,
  value,
  busy,
  canAdd,
  onChange,
  onAdd,
  renderExtras,
}: FieldSourcePickerProps): React.ReactElement {
  const addEnabled = !busy && canAdd;
  return (
    <>
      <label htmlFor={selectId} style={pickerLabelStyle}>
        {pickerLabel}
        <select
          id={selectId}
          data-testid={selectTestId}
          style={pickerInputStyle}
          value={value}
          disabled={busy || options.length === 0}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">{options.length ? "—" : noneLabel}</option>
          {options.map((f) => (
            <option key={f.source} value={f.source}>
              {f.label} ({f.source})
            </option>
          ))}
        </select>
      </label>
      {renderExtras ? renderExtras() : null}
      <button
        type="button"
        data-testid={addTestId}
        aria-label={addLabel}
        disabled={!addEnabled}
        onClick={onAdd}
        style={{
          ...pickerActionButton,
          padding: "8px 12px",
          background: addEnabled ? catalogColors.accent : catalogColors.disabled,
          color: "#fff",
          border: "none",
          cursor: addEnabled ? "pointer" : "not-allowed",
        }}
      >
        {addLabel}
      </button>
    </>
  );
}
