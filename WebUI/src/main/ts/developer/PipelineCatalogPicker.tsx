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
import { DEV_MSG } from "./messages";
import type { CatalogPickerOption } from "./pipelineCatalog";

/**
 * Compact live-catalog picker used beside the pipeline free-text inputs
 * (#8352, CAT-01..CAT-03). Selecting an option writes the value through the
 * same onChange the manual input uses, so manual entry remains a fallback.
 */
export function CatalogPickSelect({
  selectTestId,
  ariaLabel,
  value,
  options,
  onChange,
  disabled,
  placeholder,
  style,
}: {
  selectTestId: string;
  ariaLabel: string;
  value: string;
  options: CatalogPickerOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  style?: React.CSSProperties;
}): React.ReactElement {
  const list = options || [];
  const hasCurrent = !!value && list.some((o) => o.value === value);
  return (
    <select
      data-testid={selectTestId}
      aria-label={ariaLabel}
      value={value || ""}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      style={{ maxWidth: "16rem", ...(style || {}) }}
    >
      <option value="">{placeholder || DEV_MSG.PIPE_CATALOG_PICK_PLACEHOLDER}</option>
      {!hasCurrent && value ? <option value={value}>{value}</option> : null}
      {list.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label || opt.value}
        </option>
      ))}
    </select>
  );
}
