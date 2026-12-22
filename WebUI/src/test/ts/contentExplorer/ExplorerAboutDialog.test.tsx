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
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExplorerAboutDialog } from "../../../main/ts/contentExplorer/ExplorerAboutDialog";
import { EXPLORER_MSG } from "../../../main/ts/contentExplorer/messages";
import { message } from "../../../main/ts/i18n/message";
import { renderA11yGate } from "./a11y";

describe("ExplorerAboutDialog (#8764)", () => {
  afterEach(() => {
    delete (window as unknown as { I18N?: unknown }).I18N;
  });

  it("renders an accessible dialog titled and described from the catalog", () => {
    render(<ExplorerAboutDialog onClose={() => undefined} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAttribute("aria-labelledby", "explorer-about-title");
    expect(dialog).toHaveAttribute("aria-describedby", "explorer-about-body");
    expect(screen.getByTestId("explorer-about")).toBe(dialog);
    expect(document.getElementById("explorer-about-title")?.textContent).toBe(
      message(EXPLORER_MSG.MENU_HELP_ABOUT),
    );
    expect(screen.getByTestId("explorer-about-body").textContent).toBe(
      message(EXPLORER_MSG.MENU_HELP_ABOUT_BODY),
    );
  });

  it("focuses the Close button and dismisses on click", () => {
    const onClose = vi.fn();
    render(<ExplorerAboutDialog onClose={onClose} />);
    const close = screen.getByTestId("explorer-about-close");
    expect(close).toHaveFocus();
    expect(close.textContent).toBe(message(EXPLORER_MSG.MENU_HELP_ABOUT_CLOSE));
    fireEvent.click(close);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("dismisses on Escape", () => {
    const onClose = vi.fn();
    render(<ExplorerAboutDialog onClose={onClose} />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("passes the Content Explorer a11y gate", async () => {
    const { container } = render(<ExplorerAboutDialog onClose={() => undefined} />);
    await renderA11yGate(container);
  });
});
