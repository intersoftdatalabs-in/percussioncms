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
import type { ConfigurationCatalogEntry } from "../../api/configcatalog";
import { message } from "../../i18n/message";
import { ADMIN_MSG } from "../messages";
import {
  buttonStyle,
  chipRemoveStyle,
  chipStyle,
  inputStyle,
  listFormatHint,
} from "./configurationCatalogShared";

export interface ListChipEditorProps {
  entry: ConfigurationCatalogEntry;
  tokens: string[];
  draft: string;
  error: string | null;
  disabled: boolean;
  onDraftChange: (value: string) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
}

/**
 * Schema-driven multi-token / chip editor for `list` keys (#9483): added chips derive from
 * the pending comma-separated value, Enter adds the draft (unless an IME composition is in
 * progress), Backspace on an empty draft removes the last chip, and the hint/guard error
 * render inline. Extracted from ConfigurationCatalogSection.tsx (#9562).
 */
export function ListChipEditor({
  entry,
  tokens,
  draft,
  error,
  disabled,
  onDraftChange,
  onAdd,
  onRemove,
}: ListChipEditorProps): React.ReactElement {
  return (
    <div data-testid="config-list-editor">
      {tokens.length > 0 && (
        <ul
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 6,
            listStyle: "none",
            padding: 0,
            margin: "0 0 8px",
          }}
        >
          {tokens.map((token, index) => (
            <li
              key={`${index}-${token}`}
              data-testid={`config-list-token-${index}`}
              style={chipStyle}
            >
              <span>{token}</span>
              <button
                type="button"
                data-testid={`config-list-remove-${index}`}
                aria-label={message(ADMIN_MSG.CONFIG_LIST_REMOVE_ENTRY, [token])}
                style={chipRemoveStyle}
                onClick={() => onRemove(index)}
                disabled={disabled}
              >
                {"×"}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <input
          id="perc-config-edit-value"
          data-testid="config-list-input"
          style={{ ...inputStyle, minWidth: 260 }}
          type="text"
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          onKeyDown={(e) => {
            // During IME composition Enter confirms the composition, it must
            // not add the unfinished draft as a chip (#9483 Erlang re-review).
            // keyCode 229 is the legacy "IME processing" marker some browsers
            // still report on the confirming keydown.
            if (e.nativeEvent.isComposing || e.keyCode === 229) {
              return;
            }
            if (e.key === "Enter") {
              // Enter adds the draft as a chip (#9483) — it must not submit the form.
              e.preventDefault();
              onAdd();
            } else if (e.key === "Backspace" && draft === "" && tokens.length > 0) {
              onRemove(tokens.length - 1);
            }
          }}
          autoComplete="off"
          disabled={disabled}
        />
        <button
          type="button"
          data-testid="config-list-add-button"
          style={buttonStyle}
          onClick={onAdd}
          disabled={disabled}
        >
          {message(ADMIN_MSG.CONFIG_LIST_ADD)}
        </button>
      </div>
      <div
        data-testid="config-list-hint"
        style={{ color: "#64748b", fontSize: 12, marginTop: 4 }}
      >
        {listFormatHint(entry)}
      </div>
      {error && (
        <p
          role="alert"
          data-testid="config-list-error"
          style={{ color: "#b91c1c", fontSize: 12, marginTop: 4 }}
        >
          {error}
        </p>
      )}
    </div>
  );
}
