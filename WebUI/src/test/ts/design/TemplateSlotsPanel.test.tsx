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

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getSlotDetail } from "../../../main/ts/api/developer/assemblyApi";
import { SessionRedirectError } from "../../../main/ts/api/client";
import type { TemplateSlotSummary } from "../../../main/ts/api/developer/types";
import { DESIGN_MSG } from "../../../main/ts/design/messages";
import { emptyLayoutDraft, emptyStylesDraft } from "../../../main/ts/design/slotLayoutStyles";
import {
  dirtySlotSaves,
  slotRowsDirty,
  TemplateSlotsPanel,
  type SlotEditorRow,
} from "../../../main/ts/design/TemplateSlotsPanel";

vi.mock("../../../main/ts/api/developer/assemblyApi", () => ({
  getSlotDetail: vi.fn(),
}));

const getSlotDetailMock = getSlotDetail as unknown as ReturnType<typeof vi.fn>;

const SLOTS: TemplateSlotSummary[] = [
  { name: "main", label: "Main" },
  { name: "sidebar", label: "Sidebar" },
];

const DETAILS: Record<string, unknown> = {
  main: {
    name: "main",
    slotLayout: {
      schemaVersion: 1,
      orientation: "horizontal",
      columns: "2",
      maxItems: "10",
      emptyState: "No items",
      wrapperClassPolicy: "append",
    },
    slotStyles: { schemaVersion: 1, rootclass: "slot-main", itemclass: "slot-item" },
  },
  sidebar: {
    name: "sidebar",
    slotLayout: { schemaVersion: 1, orientation: "" },
    slotStyles: { schemaVersion: 1 },
  },
};

describe("TemplateSlotsPanel (#2810)", () => {
  afterEach(() => {
    cleanup();
    getSlotDetailMock.mockReset();
  });

  it("shows the empty state and reports no rows when there are no slots", () => {
    const onRowsChange = vi.fn();
    const { rerender } = render(
      <TemplateSlotsPanel slots={undefined} onRowsChange={onRowsChange} />,
    );
    expect(screen.getByTestId("design-tpl-slots")).toBeTruthy();
    expect(screen.getByTestId("design-tpl-slots-empty").textContent).toBe(
      DESIGN_MSG.EDITOR_SLOTS_EMPTY,
    );
    expect(onRowsChange).toHaveBeenCalledWith([]);

    rerender(<TemplateSlotsPanel slots={[]} onRowsChange={onRowsChange} />);
    expect(screen.getByTestId("design-tpl-slots-empty")).toBeTruthy();
    expect(getSlotDetailMock).not.toHaveBeenCalled();
  });

  it("shows loading, then renders each loaded slot with its layout and styles", async () => {
    let resolveMain: (value: unknown) => void = () => undefined;
    getSlotDetailMock.mockImplementation((key: string) => {
      if (key === "main") {
        return new Promise((resolve) => {
          resolveMain = resolve;
        });
      }
      return Promise.resolve(DETAILS.sidebar);
    });
    const onRowsChange = vi.fn();
    render(<TemplateSlotsPanel slots={SLOTS} onRowsChange={onRowsChange} />);
    expect(screen.getByTestId("design-tpl-slots-loading").textContent).toBe(
      DESIGN_MSG.EDITOR_SLOTS_LOADING,
    );

    await act(async () => {
      resolveMain(DETAILS.main);
    });

    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-slot-card-0")).toBeTruthy();
      expect(screen.getByTestId("design-tpl-slot-card-1")).toBeTruthy();
    });
    expect(getSlotDetailMock).toHaveBeenNthCalledWith(1, "main");
    expect(getSlotDetailMock).toHaveBeenNthCalledWith(2, "sidebar");
    expect(screen.getByTestId("design-tpl-slot-title-0").textContent).toContain(
      "Main",
    );
    expect(
      (screen.getByTestId("design-tpl-slot-orientation-0") as HTMLSelectElement)
        .value,
    ).toBe("horizontal");
    expect(screen.getByTestId("design-tpl-slot-columns-0")).toHaveValue("2");
    expect(screen.getByTestId("design-tpl-slot-maxitems-0")).toHaveValue("10");
    expect(screen.getByTestId("design-tpl-slot-emptystate-0")).toHaveValue(
      "No items",
    );
    expect(screen.getByTestId("design-tpl-slot-wrapper-0")).toHaveValue("append");
    expect(screen.getByTestId("design-tpl-slot-rootclass-0")).toHaveValue(
      "slot-main",
    );
    expect(screen.getByTestId("design-tpl-slot-itemclass-0")).toHaveValue(
      "slot-item",
    );

    const reported = onRowsChange.mock.calls.at(-1)?.[0] as SlotEditorRow[];
    expect(reported).toHaveLength(2);
    expect(reported[0]).toMatchObject({ key: "main", label: "Main", name: "main" });
    expect(reported[0]?.loadError).toBeUndefined();
  });

  it("keeps a slot card with a named load error when getSlotDetail fails", async () => {
    getSlotDetailMock
      .mockResolvedValueOnce(DETAILS.main)
      .mockRejectedValueOnce({ status: 500, statusText: "Server Error", body: {} });
    const onRowsChange = vi.fn();
    render(<TemplateSlotsPanel slots={SLOTS} onRowsChange={onRowsChange} />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-slot-error-1")).toBeTruthy();
    });
    expect(screen.getByTestId("design-tpl-slot-error-1").textContent).toBe(
      `${DESIGN_MSG.EDITOR_SLOTS_ERROR} (500)`,
    );
    expect(screen.getByTestId("design-tpl-slot-orientation-1")).toBeDisabled();
    expect(screen.getByTestId("design-tpl-slot-rootclass-1")).toBeDisabled();

    const rows = onRowsChange.mock.calls.at(-1)?.[0] as SlotEditorRow[];
    expect(rows[1]?.loadError).toContain(DESIGN_MSG.EDITOR_SLOTS_ERROR);
    expect(slotRowsDirty(rows)).toBe(false);
    expect(dirtySlotSaves(rows)).toEqual([]);
  });

  it("maps a session redirect load failure to the session message", async () => {
    getSlotDetailMock.mockRejectedValue(new SessionRedirectError());
    render(<TemplateSlotsPanel slots={SLOTS} onRowsChange={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-slot-error-0").textContent).toBe(
        DESIGN_MSG.SESSION_REDIRECT,
      );
    });
  });

  it("reports row edits to the parent without changing the initial baseline", async () => {
    getSlotDetailMock.mockImplementation((key: string) =>
      Promise.resolve(DETAILS[key]),
    );
    const onRowsChange = vi.fn();
    render(<TemplateSlotsPanel slots={SLOTS} onRowsChange={onRowsChange} />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-slot-card-0")).toBeTruthy();
    });

    fireEvent.change(screen.getByTestId("design-tpl-slot-orientation-0"), {
      target: { value: "vertical" },
    });
    fireEvent.change(screen.getByTestId("design-tpl-slot-columns-0"), {
      target: { value: "3" },
    });
    fireEvent.change(screen.getByTestId("design-tpl-slot-rootclass-0"), {
      target: { value: "  new-root  " },
    });

    const rows = onRowsChange.mock.calls.at(-1)?.[0] as SlotEditorRow[];
    expect(rows[0]?.layout.orientation).toBe("vertical");
    expect(rows[0]?.layout.columns).toBe("3");
    expect(rows[0]?.styles.rootclass).toBe("  new-root  ");
    expect(rows[0]?.initialLayout.orientation).toBe("horizontal");
    expect(rows[0]?.initialStyles.rootclass).toBe("slot-main");
    expect(rows[1]?.layout.orientation).toBe("");
    expect(slotRowsDirty(rows)).toBe(true);
    expect(dirtySlotSaves(rows)).toEqual([
      {
        key: "main",
        slotLayout: {
          schemaVersion: 1,
          orientation: "vertical",
          columns: "3",
          maxItems: "10",
          emptyState: "No items",
          wrapperClassPolicy: "append",
        },
        slotStyles: { schemaVersion: 1, rootclass: "new-root", itemclass: "slot-item" },
      },
    ]);
  });

  it("shows mapped row validation errors and marks controls invalid/describedby", async () => {
    getSlotDetailMock.mockImplementation((key: string) =>
      Promise.resolve(DETAILS[key]),
    );
    render(
      <TemplateSlotsPanel
        slots={SLOTS}
        rowErrors={["slots[0].columns must be a non-negative whole number", null]}
        onRowsChange={vi.fn()}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-slot-validation-0")).toBeTruthy();
    });
    expect(screen.getByTestId("design-tpl-slot-validation-0").textContent).toMatch(
      /slots\[0\]\.columns/,
    );
    const columns = screen.getByTestId("design-tpl-slot-columns-0");
    expect(columns).toHaveAttribute("aria-invalid", "true");
    expect(columns).toHaveAttribute(
      "aria-describedby",
      "design-tpl-slot-validation-msg-0",
    );
    // Row 1 has no error.
    expect(screen.queryByTestId("design-tpl-slot-validation-1")).toBeNull();
    expect(screen.getByTestId("design-tpl-slot-columns-1")).not.toHaveAttribute(
      "aria-invalid",
    );
  });

  it("disables every slot input when the template is disabled", async () => {
    getSlotDetailMock.mockImplementation((key: string) =>
      Promise.resolve(DETAILS[key]),
    );
    render(
      <TemplateSlotsPanel slots={SLOTS} disabled onRowsChange={vi.fn()} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-slot-card-0")).toBeTruthy();
    });
    expect(screen.getByTestId("design-tpl-slot-orientation-0")).toBeDisabled();
    expect(screen.getByTestId("design-tpl-slot-columns-0")).toBeDisabled();
    expect(screen.getByTestId("design-tpl-slot-rootclass-0")).toBeDisabled();
    expect(screen.getByTestId("design-tpl-slot-itemclass-0")).toBeDisabled();
  });
});

describe("TemplateSlotsPanel save helpers (#2810)", () => {
  function row(patch: Partial<SlotEditorRow> = {}): SlotEditorRow {
    const layout = emptyLayoutDraft();
    const styles = emptyStylesDraft();
    return {
      key: "main",
      label: "Main",
      name: "main",
      layout: { ...layout },
      styles: { ...styles },
      initialLayout: { ...layout },
      initialStyles: { ...styles },
      ...patch,
    };
  }

  it("slotRowsDirty ignores unchanged and load-error rows", () => {
    expect(slotRowsDirty([row()])).toBe(false);
    expect(
      slotRowsDirty([
        row({
          layout: { ...emptyLayoutDraft(), columns: "2" },
          initialLayout: emptyLayoutDraft(),
        }),
      ]),
    ).toBe(true);
    expect(
      slotRowsDirty([row({ loadError: "boom", layout: { ...emptyLayoutDraft(), columns: "2" } })]),
    ).toBe(false);
  });

  it("dirtySlotSaves emits trimmed schema-versioned payloads for dirty rows only", () => {
    const dirty = row({
      key: "sidebar",
      styles: { ...emptyStylesDraft(), itemclass: "  item-cls  " },
      initialStyles: emptyStylesDraft(),
    });
    const clean = row({ key: "main" });
    expect(dirtySlotSaves([clean, dirty])).toEqual([
      {
        key: "sidebar",
        slotLayout: { schemaVersion: 1 },
        slotStyles: { schemaVersion: 1, itemclass: "item-cls" },
      },
    ]);
  });
});
