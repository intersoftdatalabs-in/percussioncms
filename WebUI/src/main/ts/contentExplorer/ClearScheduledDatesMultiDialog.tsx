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

import React, { useRef } from "react";
import type { PSPathItem } from "../api/contentExplorer/types";
import {
  useDialogEscape,
  useDialogFocusTrap,
} from "../architecture/useDialogEscape";
import { message } from "../i18n/message";
import { EXPLORER_MSG } from "./messages";

export interface ClearScheduledDatesMultiDialogProps {
  /** Eligible (non-folder) rows the confirm covers. */
  items: readonly PSPathItem[];
  onConfirm: () => void;
  onCancel: () => void;
}

function itemLabel(item: PSPathItem): string {
  const name = (item.name ?? "").trim();
  if (name) {
    return name;
  }
  const path = (item.path ?? "").trim();
  if (path) {
    return path;
  }
  return (item.id ?? "").trim() || "item";
}

/**
 * Accessible multi-select Clear scheduled dates confirm (#7633, parent
 * #4530). Replaces the native {@code window.confirm} for the multi-select
 * clear flow so the confirm is keyboard-trappable with managed focus:
 * {@code alertdialog} chrome, Tab cycles inside the dialog, {@code Escape}
 * cancels, and the shell returns focus to the invoking toolbar control on
 * close (mirrors {@code TakedownConfirmDialog}, #6996).
 *
 * <p>Initial focus lands on Cancel (not the destructive confirm) so an
 * accidental Enter does not clear dates. The body names the eligible count
 * and the list names every eligible row; folders stay out of the confirm
 * and are named in the Server actions result instead
 * ({@code describeClearScheduleSelection}). The run itself is unchanged and
 * stays with the dispatcher.</p>
 */
export function ClearScheduledDatesMultiDialog({
  items,
  onConfirm,
  onCancel,
}: ClearScheduledDatesMultiDialogProps): React.ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useDialogEscape(true, false, onCancel);

  useDialogFocusTrap(true, rootRef, cancelRef);

  const body = message(EXPLORER_MSG.CONFIRM_CLEAR_SCHEDULE_MULTI)
    .split("{count}")
    .join(String(items.length));

  return (
    <div
      ref={rootRef}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="explorer-clear-schedule-multi-title"
      aria-describedby="explorer-clear-schedule-multi-body"
      data-testid="explorer-clear-schedule-multi-confirm"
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
          minWidth: 280,
          maxWidth: 480,
          padding: 16,
          borderRadius: 8,
          boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
        }}
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm();
        }}
      >
        <h2
          id="explorer-clear-schedule-multi-title"
          style={{ fontSize: 16, margin: "0 0 12px" }}
        >
          {message(EXPLORER_MSG.CLEAR_SCHEDULE_TITLE)}
        </h2>
        <p
          id="explorer-clear-schedule-multi-body"
          style={{ margin: "0 0 16px", fontSize: 14 }}
        >
          {body}
        </p>
        <ul
          data-testid="explorer-clear-schedule-multi-items"
          aria-label={message(EXPLORER_MSG.CLEAR_SCHEDULE_TITLE)}
          style={{
            margin: "0 0 16px",
            paddingLeft: 20,
            fontSize: 13,
            maxHeight: 160,
            overflowY: "auto",
          }}
        >
          {items.map((item) => (
            <li key={(item.id ?? "").trim() || itemLabel(item)}>
              {itemLabel(item)}
            </li>
          ))}
        </ul>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button
            type="button"
            ref={cancelRef}
            data-testid="explorer-clear-schedule-multi-cancel"
            onClick={onCancel}
          >
            {message(EXPLORER_MSG.CONFIRM_CANCEL)}
          </button>
          <button
            type="submit"
            data-testid="explorer-clear-schedule-multi-confirm-ok"
          >
            {message(EXPLORER_MSG.CLEAR_SCHEDULE_CONFIRM)}
          </button>
        </div>
      </form>
    </div>
  );
}
