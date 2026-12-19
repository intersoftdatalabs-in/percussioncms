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
import { message, MSG } from "../../i18n/message";
import { actionButtonStyle, formRowStyle } from "../home.styles";
import type { CreateScope } from "./recentFilter";

export interface RecentScopeToggleProps {
  value: CreateScope;
  onChange: (scope: CreateScope) => void;
  /** testid prefix, e.g. {@code page-wizard} → {@code page-wizard-scope-recent}. */
  testIdPrefix: string;
}

/** Recent vs All toggle for Page/Asset create wizards (#8543). */
export function RecentScopeToggle({
  value,
  onChange,
  testIdPrefix,
}: RecentScopeToggleProps): React.ReactElement {
  return (
    <div style={formRowStyle} role="group" aria-label={message(MSG.CREATE_RECENT_TOGGLE)}>
      <span>{message(MSG.CREATE_RECENT_TOGGLE)}</span>
      <button
        type="button"
        data-testid={`${testIdPrefix}-scope-recent`}
        aria-pressed={value === "recent"}
        style={actionButtonStyle(value === "recent" ? "primary" : "secondary")}
        onClick={() => onChange("recent")}
      >
        {message(MSG.CREATE_SCOPE_RECENT)}
      </button>
      <button
        type="button"
        data-testid={`${testIdPrefix}-scope-all`}
        aria-pressed={value === "all"}
        style={actionButtonStyle(value === "all" ? "primary" : "secondary")}
        onClick={() => onChange("all")}
      >
        {message(MSG.CREATE_SCOPE_ALL)}
      </button>
    </div>
  );
}
