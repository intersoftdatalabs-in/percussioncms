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
import { describe, expect, it, vi } from "vitest";
import { ScheduleDatesDialog } from "../../../main/ts/contentExplorer/ScheduleDatesDialog";
import { renderA11yGate } from "./a11y";

const CURRENT = {
  itemId: "42",
  startDate: "09/18/2026 09:00 am",
  endDate: "09/19/2026 10:00 am",
  comments: "",
};

describe("ScheduleDatesDialog", () => {
  it("saves converted dates and comments", () => {
    const onSave = vi.fn();
    render(
      <ScheduleDatesDialog
        current={CURRENT}
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByTestId("explorer-schedule-start")).toHaveValue(
      "2026-09-18T09:00",
    );
    fireEvent.change(screen.getByTestId("explorer-schedule-comments"), {
      target: { value: "ship it" },
    });
    fireEvent.click(screen.getByTestId("explorer-schedule-save"));
    expect(onSave).toHaveBeenCalledWith({
      itemId: "42",
      startDate: "09/18/2026 09:00 am",
      endDate: "09/19/2026 10:00 am",
      comments: "ship it",
    });
  });

  it("refuses a blank save and points at Clear scheduled dates (#7436)", () => {
    const onSave = vi.fn();
    render(
      <ScheduleDatesDialog
        current={CURRENT}
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByTestId("explorer-schedule-clear"));
    fireEvent.click(screen.getByTestId("explorer-schedule-save"));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByTestId("explorer-schedule-dialog-error")).toHaveTextContent(
      /Clear scheduled dates/i,
    );
    // Dialog stays open with the emptied fields intact.
    expect(screen.getByTestId("explorer-schedule-dialog")).toBeVisible();
    expect(screen.getByTestId("explorer-schedule-start")).toHaveValue("");
    expect(screen.getByTestId("explorer-schedule-end")).toHaveValue("");
  });

  it("refuses a NUL comment and still saves a normal comment within the cap", async () => {
    const onSave = vi.fn();
    const { container } = render(
      <ScheduleDatesDialog
        current={{ ...CURRENT, comments: "first" }}
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByTestId("explorer-schedule-start"), {
      target: { value: "2026-09-20T09:00" },
    });
    fireEvent.change(screen.getByTestId("explorer-schedule-end"), {
      target: { value: "2026-09-21T10:00" },
    });
    fireEvent.change(screen.getByTestId("explorer-schedule-comments"), {
      target: { value: "keep\u0000me" },
    });
    fireEvent.click(screen.getByTestId("explorer-schedule-save"));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByTestId("explorer-schedule-dialog-error")).toHaveTextContent(
      /schedule comment contains a character that cannot be saved/i,
    );
    expect(screen.getByTestId("explorer-schedule-start")).toHaveValue(
      "2026-09-20T09:00",
    );
    expect(screen.getByTestId("explorer-schedule-end")).toHaveValue(
      "2026-09-21T10:00",
    );
    expect(screen.getByTestId("explorer-schedule-comments")).toHaveValue(
      "keep\u0000me",
    );
    await renderA11yGate(container);

    fireEvent.change(screen.getByTestId("explorer-schedule-comments"), {
      target: { value: "n".repeat(510) },
    });
    fireEvent.click(screen.getByTestId("explorer-schedule-save"));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith({
      itemId: "42",
      startDate: "09/20/2026 09:00 am",
      endDate: "09/21/2026 10:00 am",
      comments: "n".repeat(500),
    });
  });

  it("keeps the start-before-removal error ahead of a NUL comment", () => {
    const onSave = vi.fn();
    render(
      <ScheduleDatesDialog
        current={CURRENT}
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByTestId("explorer-schedule-start"), {
      target: { value: "2026-09-22T09:00" },
    });
    fireEvent.change(screen.getByTestId("explorer-schedule-end"), {
      target: { value: "2026-09-18T09:00" },
    });
    fireEvent.change(screen.getByTestId("explorer-schedule-comments"), {
      target: { value: "bad\u0000comment" },
    });
    fireEvent.click(screen.getByTestId("explorer-schedule-save"));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByTestId("explorer-schedule-dialog-error")).toHaveTextContent(
      /removal must be after publish/i,
    );
    expect(screen.getByTestId("explorer-schedule-dialog-error")).not.toHaveTextContent(
      /cannot be saved/i,
    );
  });

  it("blocks same publish and removal times", () => {
    const onSave = vi.fn();
    render(
      <ScheduleDatesDialog
        current={{
          itemId: "42",
          startDate: "09/18/2026 09:00 am",
          endDate: "09/18/2026 09:00 am",
          comments: "",
        }}
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByTestId("explorer-schedule-save"));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByTestId("explorer-schedule-dialog-error")).toHaveTextContent(
      /cannot be the same/i,
    );
  });

  it("cancels without saving", () => {
    const onCancel = vi.fn();
    const onSave = vi.fn();
    render(
      <ScheduleDatesDialog
        current={CURRENT}
        onSave={onSave}
        onCancel={onCancel}
      />,
    );
    fireEvent.click(screen.getByTestId("explorer-schedule-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });

  it("cancels on Escape", () => {
    const onCancel = vi.fn();
    render(
      <ScheduleDatesDialog
        current={CURRENT}
        onSave={vi.fn()}
        onCancel={onCancel}
      />,
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("states that one dialog covers a multi-selection", async () => {
    const { container } = render(
      <ScheduleDatesDialog
        current={CURRENT}
        applyCount={3}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByTestId("explorer-schedule-multi")).toHaveTextContent(
      /every selected item/i,
    );
    await renderA11yGate(container);
  });

  it("focuses the publish-date input on open", () => {
    render(
      <ScheduleDatesDialog
        current={CURRENT}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    // Form dialog: initial focus lands on the first field, not on Save.
    expect(screen.getByTestId("explorer-schedule-start")).toHaveFocus();
  });

  it("traps Tab inside the dialog", () => {
    render(
      <ScheduleDatesDialog
        current={CURRENT}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    const dialog = screen.getByTestId("explorer-schedule-dialog");
    const start = screen.getByTestId("explorer-schedule-start");
    const save = screen.getByTestId("explorer-schedule-save");
    expect(start).toHaveFocus();
    save.focus();
    expect(save).toHaveFocus();
    // Tab from the last control wraps to the first.
    fireEvent.keyDown(dialog, { key: "Tab" });
    expect(document.activeElement).toBe(start);
    // Shift+Tab from the first control wraps to the last.
    start.focus();
    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(save);
  });

  it("has no serious a11y violations", async () => {
    const { container } = render(
      <ScheduleDatesDialog
        current={CURRENT}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    await renderA11yGate(container);
  });
});
