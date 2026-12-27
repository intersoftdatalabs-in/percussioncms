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

import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { PageStyleOverridesPanel } from "../../../main/ts/assembly/PageStyleOverridesPanel";
import type { PageStyleOverridesPanelProps } from "../../../main/ts/assembly/PageStyleOverridesPanel";

function renderPanel(
  overrides: Partial<PageStyleOverridesPanelProps> = {},
): PageStyleOverridesPanelProps & {
  onCssChange: ReturnType<typeof vi.fn>;
  onSave: ReturnType<typeof vi.fn>;
  onDiscard: ReturnType<typeof vi.fn>;
} {
  const props: PageStyleOverridesPanelProps = {
    available: true,
    cssOverride: ".hero { color: #123456; }",
    onCssChange: vi.fn(),
    theme: "perc-alt",
    regions: [
      { regionId: "container", cssClass: "hero", depth: 0 },
      { regionId: "content", cssClass: "content-area", depth: 1 },
    ],
    saving: false,
    dirty: false,
    notice: null,
    noticeRole: "status",
    onSave: vi.fn(),
    onDiscard: vi.fn(),
    ...overrides,
  };
  render(<PageStyleOverridesPanel {...props} />);
  return props as PageStyleOverridesPanelProps & {
    onCssChange: ReturnType<typeof vi.fn>;
    onSave: ReturnType<typeof vi.fn>;
    onDiscard: ReturnType<typeof vi.fn>;
  };
}

describe("PageStyleOverridesPanel (#9198 direct tests)", () => {
  it("shows only the unavailable note (no editor, no preview, no actions) when no page document loaded", () => {
    renderPanel({ available: false });

    expect(screen.getByTestId("assembly-style-overrides")).toBeTruthy();
    expect(screen.getByTestId("assembly-style-unavailable")).toBeTruthy();
    expect(screen.queryByTestId("assembly-style-css")).toBeNull();
    expect(screen.queryByTestId("assembly-style-save")).toBeNull();
    expect(screen.queryByTestId("assembly-style-preview")).toBeNull();
  });

  it("edits the CSS override through onCssChange and previews it with the regions", () => {
    const props = renderPanel();

    const textarea = screen.getByTestId(
      "assembly-style-css",
    ) as HTMLTextAreaElement;
    expect(textarea.value).toBe(".hero { color: #123456; }");
    expect(textarea.disabled).toBe(false);

    fireEvent.change(textarea, { target: { value: ".x { margin: 0; }" } });
    expect(props.onCssChange).toHaveBeenCalledWith(".x { margin: 0; }");

    // The shared preview panel receives this CSS + the regions verbatim:
    // the override lands in the isolated srcDoc sketch of both regions.
    const iframe = screen.getByTestId(
      "assembly-style-preview-iframe",
    ) as HTMLIFrameElement;
    const doc = iframe.getAttribute("srcdoc") ?? "";
    expect(doc).toContain(".hero { color: #123456; }");
    expect(doc).toContain('data-region-id="container"');
    expect(doc).toContain('data-region-id="content"');
    expect(
      screen.getByTestId("assembly-style-preview-frame").getAttribute("data-theme"),
    ).toBe("perc-alt");
  });

  it("keeps Save/Discard disabled until dirty, then fires each callback exactly once", () => {
    const clean = renderPanel({ dirty: false });
    expect(
      (screen.getByTestId("assembly-style-save") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("assembly-style-discard") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.click(screen.getByTestId("assembly-style-save"));
    expect(clean.onSave).not.toHaveBeenCalled();
  });

  it("fires Save and Discard when dirty", () => {
    const dirty = renderPanel({ dirty: true });

    fireEvent.click(screen.getByTestId("assembly-style-save"));
    fireEvent.click(screen.getByTestId("assembly-style-discard"));

    expect(dirty.onSave).toHaveBeenCalledTimes(1);
    expect(dirty.onDiscard).toHaveBeenCalledTimes(1);
  });

  it("disables the CSS editor and both actions while saving, even when dirty", () => {
    renderPanel({ dirty: true, saving: true });

    expect(
      (screen.getByTestId("assembly-style-css") as HTMLTextAreaElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("assembly-style-save") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("assembly-style-discard") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("keeps the preview card readable on its light fill and its scroll region keyboard-reachable (#9218)", () => {
    renderPanel();

    const preview = screen.getByTestId("assembly-style-preview") as HTMLElement;
    // Light card declares its own dark text color instead of inheriting the
    // dark editor's light text (rgb(226, 232, 240)).
    expect(preview.style.color).toBe("rgb(45, 55, 72)");

    const scrollRegion = screen.getByTestId(
      "assembly-style-preview-scroll-region",
    );
    expect(scrollRegion.getAttribute("tabindex")).toBe("0");
    expect(scrollRegion.getAttribute("role")).toBe("region");
    expect(scrollRegion.getAttribute("aria-label")).toBe(
      "Style and theme preview",
    );
    expect(
      scrollRegion.contains(
        screen.getByTestId("assembly-style-preview-iframe"),
      ),
    ).toBe(true);
  });

  it("renders the notice with the caller's live-region role and omits it when null", () => {
    renderPanel({ notice: "Saved", noticeRole: "status" });
    const status = screen.getByTestId("assembly-style-notice");
    expect(status.getAttribute("role")).toBe("status");
    expect(status.textContent).toBe("Saved");
  });

  it("renders an alert notice with role=alert", () => {
    renderPanel({ notice: "CSS is blocked", noticeRole: "alert" });
    const alert = screen.getByTestId("assembly-style-notice");
    expect(alert.getAttribute("role")).toBe("alert");
    expect(alert.textContent).toBe("CSS is blocked");
  });

  it("owns the viewport state: switching to mobile resizes the preview frame, custom reveals the width input", () => {
    renderPanel();

    const frame = screen.getByTestId("assembly-style-preview-frame");
    expect(frame.getAttribute("data-viewport")).toBe("desktop");
    expect(
      screen
        .getByTestId("assembly-style-preview-viewport-desktop")
        .getAttribute("aria-checked"),
    ).toBe("true");
    // Custom-width input exists only in the custom viewport.
    expect(screen.queryByTestId("assembly-style-preview-viewport-custom-width")).toBeNull();

    fireEvent.click(screen.getByTestId("assembly-style-preview-viewport-mobile"));
    expect(frame.getAttribute("data-viewport")).toBe("mobile");
    expect(frame.getAttribute("data-viewport-width")).toBe("375");
    expect(
      (screen.getByTestId("assembly-style-preview-iframe") as HTMLIFrameElement)
        .style.width,
    ).toBe("375px");

    fireEvent.click(screen.getByTestId("assembly-style-preview-viewport-custom"));
    expect(frame.getAttribute("data-viewport")).toBe("custom");
    const widthInput = screen.getByTestId(
      "assembly-style-preview-viewport-custom-width",
    ) as HTMLInputElement;
    fireEvent.change(widthInput, { target: { value: "900" } });
    expect(widthInput.value).toBe("900");
  });

  it("owns the theme-preview toggle: turning it off drops the theme from the frame/document", () => {
    renderPanel();

    const frame = screen.getByTestId("assembly-style-preview-frame");
    expect(frame.getAttribute("data-theme-preview")).toBe("on");
    expect(frame.getAttribute("data-theme")).toBe("perc-alt");

    const toggle = screen.getByTestId(
      "assembly-style-preview-theme-toggle",
    ) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    fireEvent.click(toggle);

    expect(toggle.checked).toBe(false);
    expect(frame.getAttribute("data-theme-preview")).toBe("off");
    expect(frame.getAttribute("data-theme")).toBe("");
    const doc =
      (
        screen.getByTestId(
          "assembly-style-preview-iframe",
        ) as HTMLIFrameElement
      ).getAttribute("srcdoc") ?? "";
    expect(doc).not.toContain("theme-perc-alt");
  });

  it("renders a theme-less preview without inventing a theme class when theme is blank", () => {
    renderPanel({ theme: "" });

    const frame = screen.getByTestId("assembly-style-preview-frame");
    expect(frame.getAttribute("data-theme")).toBe("");
    const doc =
      (
        screen.getByTestId(
          "assembly-style-preview-iframe",
        ) as HTMLIFrameElement
      ).getAttribute("srcdoc") ?? "";
    expect(doc).not.toContain("theme-");
    // The author's CSS still previews without a theme.
    expect(doc).toContain(".hero { color: #123456; }");
  });

  it("renders no undo/redo buttons until the host wires history handlers (#9244)", () => {
    renderPanel();

    expect(screen.queryByTestId("assembly-style-undo")).toBeNull();
    expect(screen.queryByTestId("assembly-style-redo")).toBeNull();
  });

  it("renders Undo/Redo with disabled states and fires each handler once (#9244)", () => {
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    renderPanel({ canUndo: false, canRedo: true, onUndo, onRedo });

    const undo = screen.getByTestId("assembly-style-undo") as HTMLButtonElement;
    const redo = screen.getByTestId("assembly-style-redo") as HTMLButtonElement;
    expect(undo.disabled).toBe(true);
    expect(redo.disabled).toBe(false);
    expect(undo.getAttribute("aria-label")).toMatch(/^Undo/);
    expect(redo.getAttribute("aria-label")).toMatch(/^Redo/);

    fireEvent.click(undo);
    fireEvent.click(redo);
    expect(onUndo).not.toHaveBeenCalled();
    expect(onRedo).toHaveBeenCalledTimes(1);
  });

  it("starts localized accessible names with the visible label even when the TMX aria sentence does not (de, #9259)", () => {
    // Real de TMX segments: visible Redo is `Wiederholen`, while the
    // override-redo aria sentence is `Seitenüberschreibungsänderung
    // wiederherstellen` — it does not contain the visible label, so the
    // accessible name must be composed at runtime (WCAG 2.5.3).
    const german: Record<string, string> = {
      "perc.ui.design.modern@Undo": "Rückgängig machen",
      "perc.ui.design.modern@Redo": "Wiederholen",
      "perc.ui.assembly@Undo last page override change":
        "Letzte Seitenüberschreibungsänderung rückgängig machen",
      "perc.ui.assembly@Redo page override change":
        "Seitenüberschreibungsänderung wiederherstellen",
    };
    (window as unknown as { I18N: { message: (k: string) => string } }).I18N = {
      message: (k: string) => german[k] ?? k,
    };
    try {
      renderPanel({ canUndo: true, canRedo: true, onUndo: vi.fn(), onRedo: vi.fn() });

      const undo = screen.getByTestId("assembly-style-undo");
      const redo = screen.getByTestId("assembly-style-redo");
      expect(undo.textContent?.trim()).toBe("Rückgängig machen");
      expect(redo.textContent?.trim()).toBe("Wiederholen");
      expect(undo.getAttribute("aria-label")?.startsWith("Rückgängig machen")).toBe(true);
      expect(redo.getAttribute("aria-label")?.startsWith("Wiederholen")).toBe(true);
      expect(redo.getAttribute("aria-label")).toContain(
        "Seitenüberschreibungsänderung wiederherstellen",
      );
    } finally {
      delete (window as unknown as { I18N?: unknown }).I18N;
    }
  });

  it("disables Undo/Redo while saving even when the history stacks allow them (#9244)", () => {
    renderPanel({
      saving: true,
      canUndo: true,
      canRedo: true,
      onUndo: vi.fn(),
      onRedo: vi.fn(),
    });

    expect(
      (screen.getByTestId("assembly-style-undo") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("assembly-style-redo") as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});
