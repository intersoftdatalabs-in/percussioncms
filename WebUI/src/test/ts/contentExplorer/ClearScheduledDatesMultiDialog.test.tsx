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
import type { PSPathItem } from "../../../main/ts/api/contentExplorer/types";
import { ClearScheduledDatesMultiDialog } from "../../../main/ts/contentExplorer/ClearScheduledDatesMultiDialog";
import { renderA11yGate } from "./a11y";

function item(overrides: Partial<PSPathItem> = {}): PSPathItem {
  return {
    name: "Home",
    path: "/Sites/Demo/Home",
    type: "percPage",
    id: "42",
    ...overrides,
  };
}

describe("ClearScheduledDatesMultiDialog (#7633, parent #4530)", () => {
  it("multi-select names the count and lists every eligible row", async () => {
    const onConfirm = vi.fn();
    const { container } = render(
      <ClearScheduledDatesMultiDialog
        items={[
          item(),
          item({ id: "43", name: "About", path: "/Sites/Demo/About" }),
        ]}
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />,
    );
    expect(
      screen.getByTestId("explorer-clear-schedule-multi-confirm"),
    ).toHaveTextContent(/Clear start and end publish dates on 2 selected items/);
    const list = screen.getByTestId("explorer-clear-schedule-multi-items");
    expect(list).toHaveTextContent(/Home/);
    expect(list).toHaveTextContent(/About/);
    // Folders stay out of the confirm; the Server actions result names them.
    expect(list).not.toHaveTextContent(/Sites/);
    // Destructive confirm: initial focus lands on Cancel, not Clear dates.
    expect(
      screen.getByTestId("explorer-clear-schedule-multi-cancel"),
    ).toHaveFocus();
    fireEvent.click(
      screen.getByTestId("explorer-clear-schedule-multi-confirm-ok"),
    );
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await renderA11yGate(container);
  });

  it("Escape and Cancel decline without confirming", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ClearScheduledDatesMultiDialog
        items={[item()]}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("explorer-clear-schedule-multi-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("Tab cycles focus inside the dialog", () => {
    render(
      <ClearScheduledDatesMultiDialog
        items={[item()]}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    const cancel = screen.getByTestId("explorer-clear-schedule-multi-cancel");
    const ok = screen.getByTestId("explorer-clear-schedule-multi-confirm-ok");
    expect(cancel).toHaveFocus();
    fireEvent.keyDown(
      screen.getByTestId("explorer-clear-schedule-multi-confirm"),
      { key: "Tab" },
    );
    ok.focus();
    expect(ok).toHaveFocus();
    // Shift+Tab from the first control wraps to the last.
    cancel.focus();
    fireEvent.keyDown(
      screen.getByTestId("explorer-clear-schedule-multi-confirm"),
      { key: "Tab", shiftKey: true },
    );
    expect(document.activeElement).toBe(ok);
  });
});
