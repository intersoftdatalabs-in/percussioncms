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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import React, { useMemo, useState } from "react";
import { catalogColors } from "./catalogStyles";
import { DEV_MSG } from "./messages";

/** One assignable item in {@link DeveloperSlushBucket}. */
export interface DeveloperSlushBucketItem {
  key: string;
  label: string;
  subtitle?: string;
  selected: boolean;
  checkboxTestId?: string;
  checkboxAriaLabel?: string;
  dataAttributes?: Record<string, string | undefined>;
}

/** Props for {@link DeveloperSlushBucket}. */
export interface DeveloperSlushBucketProps {
  testId?: string;
  testIdPrefix: string;
  items: DeveloperSlushBucketItem[];
  onToggle: (key: string, nextSelected: boolean) => void;
  onToggleMany?: (keys: string[], nextSelected: boolean) => void;
  disabled?: boolean;
  availableTitle?: string;
  selectedTitle?: string;
  emptyAvailableText?: string;
  emptySelectedText?: string;
  availableFilter?: string;
  onAvailableFilterChange?: (value: string) => void;
  availableFilterTestId?: string;
  availableFilterPlaceholder?: string;
  availableFilterAriaLabel?: string;
  filterBothPanes?: boolean;
  renderSelectedAction?: (item: DeveloperSlushBucketItem) => React.ReactNode;
  showBulkActions?: boolean;
}

const paneStyle: React.CSSProperties = {
  border: `1px solid ${catalogColors.headerBorder}`,
  borderRadius: "6px",
  background: "#fff",
  display: "flex",
  flexDirection: "column",
  minWidth: 0,
};

const paneHeaderStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: "8px",
  padding: "8px 12px",
  borderBottom: `1px solid ${catalogColors.headerBorder}`,
  background: "#f8fafc",
  borderTopLeftRadius: "6px",
  borderTopRightRadius: "6px",
};

const countBadgeStyle: React.CSSProperties = {
  fontSize: "0.75rem",
  padding: "1px 7px",
  borderRadius: "999px",
  background: "#e2e8f0",
  color: catalogColors.text,
  fontWeight: 600,
};

const filterInputStyle: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  padding: "6px 8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  font: "inherit",
  fontSize: "0.9rem",
};

const listContainerStyle: React.CSSProperties = {
  maxHeight: "320px",
  overflowY: "auto",
  listStyle: "none",
  margin: 0,
  padding: "4px 0",
};

const rowStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "8px",
  padding: "6px 12px",
  borderBottom: `1px solid ${catalogColors.headerBorder}`,
};

const actionButtonStyle = (disabled: boolean): React.CSSProperties => ({
  background: "transparent",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  padding: "2px 8px",
  fontSize: "0.8rem",
  cursor: disabled ? "not-allowed" : "pointer",
  color: disabled ? catalogColors.muted : catalogColors.text,
  whiteSpace: "nowrap",
});

function matchesFilter(item: DeveloperSlushBucketItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) {
    return true;
  }
  return (
    item.label.toLowerCase().includes(q) ||
    (item.subtitle ? item.subtitle.toLowerCase().includes(q) : false)
  );
}

/**
 * Shared Workbench-style dual-list ("slush bucket") association picker.
 * Renders Available items on the left and Selected items on the right with
 * per-pane filtering, optional bulk Add all / Remove all, and optional per-item
 * trailing actions in the Selected pane.
 */
export function DeveloperSlushBucket({
  testId,
  testIdPrefix,
  items,
  onToggle,
  onToggleMany,
  disabled = false,
  availableTitle = DEV_MSG.SLUSH_AVAILABLE,
  selectedTitle = DEV_MSG.SLUSH_SELECTED,
  emptyAvailableText = DEV_MSG.SLUSH_EMPTY_AVAILABLE,
  emptySelectedText = DEV_MSG.SLUSH_EMPTY_SELECTED,
  availableFilter,
  onAvailableFilterChange,
  availableFilterTestId,
  availableFilterPlaceholder = DEV_MSG.SLUSH_FILTER_AVAILABLE,
  availableFilterAriaLabel = DEV_MSG.SLUSH_FILTER_AVAILABLE,
  filterBothPanes = false,
  renderSelectedAction,
  showBulkActions = true,
}: DeveloperSlushBucketProps): React.ReactElement {
  const [internalAvailFilter, setInternalAvailFilter] = useState("");
  const [selectedFilter, setSelectedFilter] = useState("");

  const effectiveAvailFilter =
    availableFilter !== undefined ? availableFilter : internalAvailFilter;
  const setEffectiveAvailFilter =
    onAvailableFilterChange ?? setInternalAvailFilter;

  const availableItems = useMemo(
    () => items.filter((item) => !item.selected),
    [items],
  );
  const selectedItems = useMemo(
    () => items.filter((item) => item.selected),
    [items],
  );

  const filteredAvailable = useMemo(
    () => availableItems.filter((item) => matchesFilter(item, effectiveAvailFilter)),
    [availableItems, effectiveAvailFilter],
  );
  const filteredSelected = useMemo(
    () =>
      selectedItems.filter(
        (item) =>
          matchesFilter(item, selectedFilter) &&
          (!filterBothPanes || matchesFilter(item, effectiveAvailFilter)),
      ),
    [selectedItems, selectedFilter, filterBothPanes, effectiveAvailFilter],
  );

  function triggerMany(keys: string[], nextSelected: boolean): void {
    if (disabled || keys.length === 0) {
      return;
    }
    if (onToggleMany) {
      onToggleMany(keys, nextSelected);
      return;
    }
    for (const k of keys) {
      onToggle(k, nextSelected);
    }
  }

  return (
    <div
      data-testid={testId || testIdPrefix}
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
        gap: "12px",
        alignItems: "start",
      }}
    >
      <div data-testid={`${testIdPrefix}-available`} style={paneStyle}>
        <div style={paneHeaderStyle}>
          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <strong style={{ fontSize: "0.9rem" }}>{availableTitle}</strong>
            <span
              data-testid={`${testIdPrefix}-available-count`}
              style={countBadgeStyle}
            >
              {availableItems.length}
            </span>
          </div>
          {showBulkActions ? (
            <button
              type="button"
              data-testid={`${testIdPrefix}-add-all`}
              disabled={disabled || filteredAvailable.length === 0}
              onClick={() =>
                triggerMany(
                  filteredAvailable.map((i) => i.key),
                  true,
                )
              }
              style={actionButtonStyle(disabled || filteredAvailable.length === 0)}
            >
              {DEV_MSG.SLUSH_ADD_ALL}
            </button>
          ) : null}
        </div>
        <div style={{ padding: "8px 12px", borderBottom: `1px solid ${catalogColors.headerBorder}` }}>
          <input
            type="search"
            data-testid={availableFilterTestId || `${testIdPrefix}-available-filter`}
            aria-label={availableFilterAriaLabel}
            placeholder={availableFilterPlaceholder}
            value={effectiveAvailFilter}
            onChange={(e) => setEffectiveAvailFilter(e.target.value)}
            style={filterInputStyle}
          />
        </div>
        {filteredAvailable.length === 0 ? (
          <p
            data-testid={`${testIdPrefix}-available-empty`}
            style={{ color: catalogColors.empty, padding: "12px", margin: 0, fontSize: "0.9rem" }}
          >
            {emptyAvailableText}
          </p>
        ) : (
          <ul style={listContainerStyle}>
            {filteredAvailable.map((item) => (
              <li key={item.key} style={rowStyle}>
                <input
                  type="checkbox"
                  data-testid={item.checkboxTestId}
                  aria-label={item.checkboxAriaLabel || item.label}
                  checked={false}
                  disabled={disabled}
                  onChange={() => onToggle(item.key, true)}
                  {...(item.dataAttributes || {})}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: "0.92rem", overflowWrap: "anywhere" }}>
                    {item.label}
                  </div>
                  {item.subtitle ? (
                    <div
                      style={{
                        fontFamily: "monospace",
                        fontSize: "0.8rem",
                        color: catalogColors.muted,
                        overflowWrap: "anywhere",
                      }}
                    >
                      {item.subtitle}
                    </div>
                  ) : null}
                </div>
                <button
                  type="button"
                  data-testid={`${testIdPrefix}-add-${item.key}`}
                  aria-label={`${DEV_MSG.SLUSH_ADD_ITEM} ${item.label}`}
                  disabled={disabled}
                  onClick={() => onToggle(item.key, true)}
                  style={actionButtonStyle(disabled)}
                >
                  +
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div data-testid={`${testIdPrefix}-selected`} style={paneStyle}>
        <div style={paneHeaderStyle}>
          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <strong style={{ fontSize: "0.9rem" }}>{selectedTitle}</strong>
            <span
              data-testid={`${testIdPrefix}-selected-count`}
              style={countBadgeStyle}
            >
              {selectedItems.length}
            </span>
          </div>
          {showBulkActions ? (
            <button
              type="button"
              data-testid={`${testIdPrefix}-remove-all`}
              disabled={disabled || filteredSelected.length === 0}
              onClick={() =>
                triggerMany(
                  filteredSelected.map((i) => i.key),
                  false,
                )
              }
              style={actionButtonStyle(disabled || filteredSelected.length === 0)}
            >
              {DEV_MSG.SLUSH_REMOVE_ALL}
            </button>
          ) : null}
        </div>
        <div style={{ padding: "8px 12px", borderBottom: `1px solid ${catalogColors.headerBorder}` }}>
          <input
            type="search"
            data-testid={`${testIdPrefix}-selected-filter`}
            aria-label={DEV_MSG.SLUSH_FILTER_SELECTED}
            placeholder={DEV_MSG.SLUSH_FILTER_SELECTED}
            value={selectedFilter}
            onChange={(e) => setSelectedFilter(e.target.value)}
            style={filterInputStyle}
          />
        </div>
        {filteredSelected.length === 0 ? (
          <p
            data-testid={`${testIdPrefix}-selected-empty`}
            style={{ color: catalogColors.empty, padding: "12px", margin: 0, fontSize: "0.9rem" }}
          >
            {emptySelectedText}
          </p>
        ) : (
          <ul style={listContainerStyle}>
            {filteredSelected.map((item) => (
              <li key={item.key} style={rowStyle}>
                <input
                  type="checkbox"
                  data-testid={item.checkboxTestId}
                  aria-label={item.checkboxAriaLabel || item.label}
                  checked={true}
                  disabled={disabled}
                  onChange={() => onToggle(item.key, false)}
                  {...(item.dataAttributes || {})}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: "0.92rem", overflowWrap: "anywhere" }}>
                    {item.label}
                  </div>
                  {item.subtitle ? (
                    <div
                      style={{
                        fontFamily: "monospace",
                        fontSize: "0.8rem",
                        color: catalogColors.muted,
                        overflowWrap: "anywhere",
                      }}
                    >
                      {item.subtitle}
                    </div>
                  ) : null}
                </div>
                {renderSelectedAction ? (
                  renderSelectedAction(item)
                ) : (
                  <button
                    type="button"
                    data-testid={`${testIdPrefix}-remove-${item.key}`}
                    aria-label={`${DEV_MSG.SLUSH_REMOVE_ITEM} ${item.label}`}
                    disabled={disabled}
                    onClick={() => onToggle(item.key, false)}
                    style={actionButtonStyle(disabled)}
                  >
                    ×
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
