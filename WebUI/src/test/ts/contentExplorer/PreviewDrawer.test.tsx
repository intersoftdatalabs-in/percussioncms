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
import { captureDialogOpener } from "../../../main/ts/architecture/useDialogEscape";
import { PreviewDrawer } from "../../../main/ts/contentExplorer/PreviewDrawer";
import type { PreviewDrawerModel } from "../../../main/ts/contentExplorer/previewDrawerModel";
import { EXPLORER_MSG } from "../../../main/ts/contentExplorer/messages";
import { message } from "../../../main/ts/i18n/message";
import { renderA11yGate } from "./a11y";

const MODEL: PreviewDrawerModel = {
  kind: "page",
  name: "Home",
  desktopUrl: "/Rhythmyx/services/pagemanagement/render/page/42",
  mobileUrl:
    "/Rhythmyx/services/pagemanagement/render/page/42?percmobilepreview=true",
  available: true,
};

const UNAVAILABLE: PreviewDrawerModel = {
  kind: "asset",
  name: "logo.png",
  desktopUrl: "",
  mobileUrl: "",
  available: false,
};

function openButton(): HTMLButtonElement {
  const opener = document.createElement("button");
  opener.type = "button";
  opener.textContent = "Preview";
  document.body.appendChild(opener);
  return opener;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("PreviewDrawer (#9804)", () => {
  it("renders a sandboxed iframe for the desktop URL by default", () => {
    render(<PreviewDrawer model={MODEL} onClose={() => undefined} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("data-testid", "explorer-preview-drawer");
    expect(dialog).toHaveAttribute("data-viewport", "desktop");
    expect(dialog).toHaveAttribute("data-preview-available", "true");
    expect(screen.getByTestId("explorer-preview-viewport-desktop")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByTestId("explorer-preview-viewport-mobile")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    const frame = screen.getByTestId("explorer-preview-frame");
    expect(frame).toHaveAttribute("src", MODEL.desktopUrl);
    const sandbox = frame.getAttribute("sandbox") ?? "";
    expect(sandbox).toContain("allow-scripts");
    expect(sandbox).not.toContain("allow-same-origin");
    expect(sandbox).not.toContain("allow-top-navigation");
    expect(frame).toHaveAttribute("title");
  });

  it("toggles to the mobile URL and back to desktop", () => {
    render(<PreviewDrawer model={MODEL} onClose={() => undefined} />);
    fireEvent.click(screen.getByTestId("explorer-preview-viewport-mobile"));
    expect(screen.getByTestId("explorer-preview-drawer")).toHaveAttribute(
      "data-viewport",
      "mobile",
    );
    expect(screen.getByTestId("explorer-preview-viewport-mobile")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByTestId("explorer-preview-frame")).toHaveAttribute(
      "src",
      MODEL.mobileUrl,
    );
    fireEvent.click(screen.getByTestId("explorer-preview-viewport-desktop"));
    expect(screen.getByTestId("explorer-preview-frame")).toHaveAttribute(
      "src",
      MODEL.desktopUrl,
    );
  });

  it("starts in the mobile viewport when requested", () => {
    render(
      <PreviewDrawer
        model={MODEL}
        initialViewport="mobile"
        onClose={() => undefined}
      />,
    );
    expect(screen.getByTestId("explorer-preview-drawer")).toHaveAttribute(
      "data-viewport",
      "mobile",
    );
    expect(screen.getByTestId("explorer-preview-frame")).toHaveAttribute(
      "src",
      MODEL.mobileUrl,
    );
  });

  it("open-in-new-tab uses the active viewport URL", () => {
    const openNewTab = vi.fn();
    render(
      <PreviewDrawer
        model={MODEL}
        onClose={() => undefined}
        openNewTab={openNewTab}
      />,
    );
    fireEvent.click(screen.getByTestId("explorer-preview-open-new-tab"));
    expect(openNewTab).toHaveBeenLastCalledWith(MODEL.desktopUrl);
    fireEvent.click(screen.getByTestId("explorer-preview-viewport-mobile"));
    fireEvent.click(screen.getByTestId("explorer-preview-open-new-tab"));
    expect(openNewTab).toHaveBeenLastCalledWith(MODEL.mobileUrl);
  });

  it("open-in-new-tab defaults to window.open with noopener", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    try {
      render(<PreviewDrawer model={MODEL} onClose={() => undefined} />);
      fireEvent.click(screen.getByTestId("explorer-preview-open-new-tab"));
      expect(open).toHaveBeenCalledWith(
        MODEL.desktopUrl,
        "_blank",
        "noopener,noreferrer",
      );
    } finally {
      open.mockRestore();
    }
  });

  it("renders a graceful fallback message when the preview URL is unavailable", () => {
    render(<PreviewDrawer model={UNAVAILABLE} onClose={() => undefined} />);
    expect(screen.queryByTestId("explorer-preview-frame")).toBeNull();
    expect(screen.getByTestId("explorer-preview-fallback").textContent).toBe(
      message(EXPLORER_MSG.PREVIEW_UNAVAILABLE),
    );
    expect(screen.getByTestId("explorer-preview-drawer")).toHaveAttribute(
      "data-preview-available",
      "false",
    );
    expect(screen.getByTestId("explorer-preview-open-new-tab")).toBeDisabled();
    expect(screen.getByTestId("explorer-preview-viewport-desktop")).toBeDisabled();
    expect(screen.getByTestId("explorer-preview-viewport-mobile")).toBeDisabled();
  });

  it("closes from the Close button and on Escape", () => {
    const onClose = vi.fn();
    render(<PreviewDrawer model={MODEL} onClose={onClose} />);
    const close = screen.getByTestId("explorer-preview-close");
    expect(close).toHaveFocus();
    fireEvent.click(close);
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("restores focus to the captured opener when unmounted", () => {
    const opener = openButton();
    captureDialogOpener(opener);
    const { rerender } = render(
      <PreviewDrawer model={MODEL} onClose={() => undefined} />,
    );
    expect(screen.getByTestId("explorer-preview-close")).toHaveFocus();
    rerender(<div data-testid="closed" />);
    expect(opener).toHaveFocus();
  });

  it("makes the preview frame reachable by keyboard from the drawer chrome (#9804)", () => {
    render(<PreviewDrawer model={MODEL} onClose={() => undefined} />);
    const frame = screen.getByTestId("explorer-preview-frame");
    expect(frame).toHaveAttribute("tabindex", "0");
    const close = screen.getByTestId("explorer-preview-close");
    const desktop = screen.getByTestId("explorer-preview-viewport-desktop");

    // Tab from Close (last chrome control) must proceed natively into
    // the frame, not wrap back to Desktop.
    expect(close).toHaveFocus();
    const notPrevented = fireEvent.keyDown(close, { key: "Tab" });
    expect(notPrevented).toBe(true);
    expect(close).toHaveFocus();

    // Shift+Tab from the first control wraps onto the frame.
    desktop.focus();
    fireEvent.keyDown(desktop, { key: "Tab", shiftKey: true });
    expect(frame).toHaveFocus();

    // Tab from the frame wraps back to the first control.
    fireEvent.keyDown(frame, { key: "Tab" });
    expect(desktop).toHaveFocus();
  });

  it("redirects focus landing on the post-frame sentinel to the first control (#9804)", () => {
    render(<PreviewDrawer model={MODEL} onClose={() => undefined} />);
    const sentinel = screen.getByTestId("explorer-preview-trap-sentinel");
    expect(sentinel).toHaveAttribute("data-focus-trap-sentinel", "true");
    // Browsers fire focusin when Tab leaves the framed document and
    // lands on the sentinel; the drawer must bounce focus to Desktop
    // so the cycle stays inside the modal.
    fireEvent.focus(sentinel);
    expect(screen.getByTestId("explorer-preview-viewport-desktop")).toHaveFocus();
  });

  it("renders no frame or sentinel for the unavailable fallback (#9804)", () => {
    render(<PreviewDrawer model={UNAVAILABLE} onClose={() => undefined} />);
    expect(screen.queryByTestId("explorer-preview-frame")).toBeNull();
    expect(screen.queryByTestId("explorer-preview-trap-sentinel")).toBeNull();
  });

  it("passes the Content Explorer a11y gate for the fallback state", async () => {
    // axe-core cannot stage the sandboxed preview frame under jsdom
    // ("Respondable target must be a frame in the current window"), so the
    // Vitest gate covers the drawer chrome + fallback; the available-frame
    // surface is gated in Playwright via expectNoSeriousA11yViolations.
    const { container } = render(
      <PreviewDrawer model={UNAVAILABLE} onClose={() => undefined} />,
    );
    await renderA11yGate(container);
  });
});
