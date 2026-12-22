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

import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ItemScheduleDates } from "../../../main/ts/contentExplorer/itemScheduleDates";
import { EditorClearScheduleDialog } from "../../../main/ts/editor/EditorClearScheduleDialog";
import { EDITOR_MSG } from "../../../main/ts/editor/messages";

// EDITOR_MSG values are raw TMX keys; message() renders the English
// segment after "@" (see EditorHost.publishNowDialog test mock).
function label(key: string): string {
  return key.slice(key.lastIndexOf("@") + 1);
}

function dates(overrides?: Partial<ItemScheduleDates>): ItemScheduleDates {
  return {
    itemId: "42",
    startDate: "2026-01-01",
    endDate: "2026-02-01",
    comments: "",
    ...overrides,
  };
}

function renderDialog(props?: {
  current?: ItemScheduleDates;
  busy?: boolean;
  serverError?: string | null;
}) {
  const onCancel = vi.fn();
  const onConfirm = vi.fn();
  render(
    <EditorClearScheduleDialog
      current={props?.current ?? dates()}
      busy={props?.busy ?? false}
      serverError={props?.serverError ?? null}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />,
  );
  return { onCancel, onConfirm };
}

describe("EditorClearScheduleDialog (#8826)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key.slice(key.lastIndexOf("@") + 1),
    };
  });

  it("renders the title, body, and the current start–end range", () => {
    renderDialog();
    const dialog = screen.getByTestId("editor-clear-schedule-dialog");
    expect(dialog).toHaveAttribute("role", "dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByText(label(EDITOR_MSG.CLEAR_SCHEDULE_TITLE))).toBeTruthy();
    expect(screen.getByText(label(EDITOR_MSG.CLEAR_SCHEDULE_BODY))).toBeTruthy();
    expect(screen.getByTestId("editor-clear-schedule-current")).toHaveTextContent(
      `${label(EDITOR_MSG.CLEAR_SCHEDULE_CURRENT)}: 2026-01-01 – 2026-02-01`,
    );
    expect(screen.getByTestId("editor-clear-schedule-confirm")).toHaveTextContent(
      label(EDITOR_MSG.CLEAR_SCHEDULE_CONFIRM),
    );
    expect(screen.getByTestId("editor-clear-schedule-cancel")).toHaveTextContent(
      label(EDITOR_MSG.CLEAR_SCHEDULE_CANCEL),
    );
    expect(screen.queryByTestId("editor-clear-schedule-error")).toBeNull();
  });

  it("shows only the start date when there is no end date", () => {
    renderDialog({ current: dates({ startDate: "2026-03-01", endDate: "" }) });
    expect(screen.getByTestId("editor-clear-schedule-current")).toHaveTextContent(
      "2026-03-01",
    );
    expect(screen.getByTestId("editor-clear-schedule-current").textContent).not.toContain(
      "–",
    );
  });

  it("trims whitespace-only dates and reports no scheduled dates", () => {
    renderDialog({ current: dates({ startDate: "  ", endDate: " " }) });
    expect(screen.getByTestId("editor-clear-schedule-current")).toHaveTextContent(
      `${label(EDITOR_MSG.CLEAR_SCHEDULE_CURRENT)}: ${label(EDITOR_MSG.CLEAR_SCHEDULE_NONE)}`,
    );
  });

  it("disables confirm when the item id is blank or whitespace", () => {
    renderDialog({ current: dates({ itemId: "   " }) });
    expect(screen.getByTestId("editor-clear-schedule-confirm")).toBeDisabled();
    // Cancel stays available so a missing id cannot strand the dialog.
    expect(screen.getByTestId("editor-clear-schedule-cancel")).not.toBeDisabled();
  });

  it("enables confirm only with a real item id", () => {
    renderDialog({ current: dates({ itemId: "  42  " }) });
    expect(screen.getByTestId("editor-clear-schedule-confirm")).not.toBeDisabled();
  });

  it("calls onConfirm and onCancel from their buttons", () => {
    const { onCancel, onConfirm } = renderDialog();
    fireEvent.click(screen.getByTestId("editor-clear-schedule-confirm"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("editor-clear-schedule-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("shows the server error in the alert region", () => {
    renderDialog({ serverError: "schedule still set" });
    const error = screen.getByTestId("editor-clear-schedule-error");
    expect(error).toHaveTextContent("schedule still set");
    expect(error).toHaveAttribute("role", "alert");
  });

  it("disables both buttons and ignores Escape while busy", () => {
    const { onCancel, onConfirm } = renderDialog({ busy: true });
    expect(screen.getByTestId("editor-clear-schedule-cancel")).toBeDisabled();
    expect(screen.getByTestId("editor-clear-schedule-confirm")).toBeDisabled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("calls onCancel on Escape when not busy", () => {
    const { onCancel } = renderDialog();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
