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

import React, { useRef, useState } from "react";
import {
  useDialogEscape,
  useDialogFocusTrap,
} from "../architecture/useDialogEscape";
import { message } from "../i18n/message";
import { EXPLORER_MSG } from "./messages";

export interface ExplorerPromptDialogProps {
  /** Prompt sentence and dialog heading (already resolved by the caller). */
  label: string;
  /** Initial input value, mirroring the native prompt default argument. */
  defaultValue?: string;
  /** Stable test-id prefix: dialog, ``${prefix}-input``, ``-ok``, ``-cancel``. */
  testIdPrefix: string;
  submitLabel?: string;
  /** Called with the raw entered value (no trimming; callers validate). */
  onSubmit: (value: string) => void;
  onCancel: () => void;
}

/**
 * Single-line text prompt for Content Explorer (#8764, parent #4530).
 *
 * <p>Replaces the blocking native prompt used by {@code ReducedActions}
 * (create folder / rename item). Mirrors {@code CheckinCommentDialog}:
 * Escape cancels via {@code useDialogEscape}, Tab stays trapped, initial
 * focus lands in the input, and Enter submits the form. Cancel / Escape
 * never call {@link ExplorerPromptDialogProps.onSubmit}.</p>
 */
export function ExplorerPromptDialog({
  label,
  defaultValue = "",
  testIdPrefix,
  submitLabel,
  onSubmit,
  onCancel,
}: ExplorerPromptDialogProps): React.ReactElement {
  const [value, setValue] = useState(defaultValue);
  const rootRef = useRef<HTMLDivElement>(null);

  useDialogEscape(true, false, onCancel);
  useDialogFocusTrap(true, rootRef);

  const titleId = `${testIdPrefix}-title`;
  const inputId = `${testIdPrefix}-input`;
  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid={testIdPrefix}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(15,23,42,0.45)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 40,
      }}
    >
      <form
        style={{
          background: "#fff",
          color: "#0f172a",
          minWidth: 320,
          maxWidth: 480,
          padding: 16,
          borderRadius: 8,
          boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
        }}
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit(value);
        }}
      >
        <h2 id={titleId} style={{ fontSize: 16, margin: "0 0 12px" }}>
          {label}
        </h2>
        <label
          htmlFor={inputId}
          style={{ display: "block", fontSize: 13, marginBottom: 12 }}
        >
          {/* Heading above already carries the prompt text (#8764 review);
              the input gets the same string as its accessible name. */}
          <input
            id={inputId}
            data-testid={inputId}
            type="text"
            aria-label={label}
            value={value}
            style={{ display: "block", width: "100%", marginTop: 4, boxSizing: "border-box" }}
            onChange={(event) => setValue(event.target.value)}
          />
        </label>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button
            type="button"
            data-testid={`${testIdPrefix}-cancel`}
            onClick={onCancel}
          >
            {message(EXPLORER_MSG.CONFIRM_CANCEL)}
          </button>
          <button type="submit" data-testid={`${testIdPrefix}-ok`}>
            {submitLabel ?? message(EXPLORER_MSG.CONFIRM_OK)}
          </button>
        </div>
      </form>
    </div>
  );
}
