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

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AssemblyHost,
  type PageOverrideContext,
} from "../../../main/ts/assembly/AssemblyHost";
import type { PageLayoutStyleOverridesWire } from "../../../main/ts/api/pages/pagesApi";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";
import type { ContentTypeFieldSummary } from "../../../main/ts/api/developer/types";

const pageFields: ItemEditorFields = {
  contentId: "42",
  contentType: "percPage",
  name: "Home",
  checkoutUser: "Admin",
  revision: 3,
  fields: [{ name: "displaytitle", value: "Welcome" }],
};

const pageSchema: ContentTypeFieldSummary[] = [
  { name: "displaytitle", label: "Title", control: "sys_EditBox" },
];

function pageDocument(): PageLayoutStyleOverridesWire {
  return {
    id: "42",
    name: "Home",
    siteName: "SiteA",
    folderPath: "/About/",
    templateName: "Generic",
    head: '<meta name="generator" content="perc">',
    body: [
      {
        name: "Main",
        type: "PAGE",
        editable: true,
        widgets: [
          { id: "w2", name: "Hero", type: "hero", editable: true },
          { id: "w3", name: "Text", type: "text", editable: true },
        ],
      },
    ],
  };
}

function baseProps(
  overrides: React.ComponentProps<typeof AssemblyHost> = {},
): React.ComponentProps<typeof AssemblyHost> {
  const context: PageOverrideContext = {
    page: pageDocument(),
    theme: "perc-default",
  };
  return {
    fetchPreview: vi.fn().mockResolvedValue({
      previewUrl: "/assembler/render?sys_contentid=42&sys_template=7",
      contentId: 42,
      templateId: 7,
      revision: 1,
    }),
    loadTemplates: vi.fn().mockResolvedValue([
      {
        name: "rffPgGeneric",
        label: "Generic Page",
        url: "../assembler/render?sys_template=7",
        sortRank: 0,
        type: "MENUITEM",
      },
    ]),
    checkout: vi.fn().mockResolvedValue(undefined),
    loadFields: vi.fn().mockResolvedValue(pageFields),
    loadType: vi.fn().mockResolvedValue({ fields: pageSchema }),
    loadCanvas: vi.fn().mockResolvedValue({ ownerId: 42, templateId: 7, slots: [] }),
    loadTransitions: vi.fn().mockResolvedValue({
      stateName: "Draft",
      transitionTriggers: [],
    }),
    loadPageOverrides: vi.fn().mockResolvedValue(context),
    savePageOverrides: vi
      .fn()
      .mockImplementation(async (_id: number | string, overrides: object) => ({
        ...pageDocument(),
        ...overrides,
      })),
    loadLayoutWidgets: vi.fn().mockResolvedValue([
      { id: "quote-def", name: "Quote", type: "system" },
    ]),
    ...overrides,
  };
}

function renderHost(
  props: React.ComponentProps<typeof AssemblyHost>,
): void {
  render(
    <MemoryRouter initialEntries={["/assembly?contentId=42&templateId=7"]}>
      <Routes>
        <Route path="/assembly" element={<AssemblyHost {...props} />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function awaitPreviewFrame(): Promise<HTMLIFrameElement> {
  return waitFor(() =>
    screen.getByTestId("assembly-preview-frame"),
  ) as unknown as HTMLIFrameElement;
}

describe("AssemblyHost live-preview viewport + override undo/redo (#9244)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("switches the live preview frame width across Desktop/Tablet/Mobile presets", async () => {
    renderHost(baseProps());
    const frame = await awaitPreviewFrame();

    // Default: desktop preset (1280) from visualCanvas/viewportPresets.
    expect(frame.getAttribute("data-viewport")).toBe("desktop");
    expect(frame.getAttribute("data-viewport-width")).toBe("1280");
    expect(frame.style.width).toBe("1280px");
    expect(
      screen
        .getByTestId("assembly-preview-viewport-desktop")
        .getAttribute("aria-checked"),
    ).toBe("true");

    fireEvent.click(screen.getByTestId("assembly-preview-viewport-tablet"));
    await waitFor(() => {
      expect(frame.getAttribute("data-viewport-width")).toBe("768");
    });
    expect(frame.style.width).toBe("768px");

    fireEvent.click(screen.getByTestId("assembly-preview-viewport-mobile"));
    await waitFor(() => {
      expect(frame.getAttribute("data-viewport-width")).toBe("375");
    });
    expect(frame.style.width).toBe("375px");
    expect(
      screen
        .getByTestId("assembly-preview-viewport-mobile")
        .getAttribute("aria-checked"),
    ).toBe("true");
    expect(
      screen
        .getByTestId("assembly-preview-viewport-desktop")
        .getAttribute("aria-checked"),
    ).toBe("false");
  });

  it("accepts a valid custom width and keeps the last valid width (with alert) for invalid input", async () => {
    renderHost(baseProps());
    const frame = await awaitPreviewFrame();

    fireEvent.click(screen.getByTestId("assembly-preview-viewport-custom"));
    const widthInput = (await waitFor(() =>
      screen.getByTestId("assembly-preview-viewport-custom-width"),
    )) as HTMLInputElement;
    // Blank custom width falls back to the catalog default (1024).
    await waitFor(() => {
      expect(frame.getAttribute("data-viewport-width")).toBe("1024");
    });

    fireEvent.change(widthInput, { target: { value: "900" } });
    await waitFor(() => {
      expect(frame.getAttribute("data-viewport-width")).toBe("900");
    });
    expect(screen.queryByTestId("assembly-preview-viewport-invalid")).toBeNull();

    // Below the 320 catalog floor: alert shows, frame keeps 900px.
    fireEvent.change(widthInput, { target: { value: "100" } });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-preview-viewport-invalid")).toBeTruthy();
    });
    expect(frame.getAttribute("data-viewport-width")).toBe("900");
    expect(frame.style.width).toBe("900px");

    // Above the 3840 catalog ceiling: still invalid, still 900px.
    fireEvent.change(widthInput, { target: { value: "9999" } });
    expect(screen.getByTestId("assembly-preview-viewport-invalid")).toBeTruthy();
    expect(frame.getAttribute("data-viewport-width")).toBe("900");

    // Recovering to a valid width clears the alert and resizes.
    fireEvent.change(widthInput, { target: { value: "1440" } });
    await waitFor(() => {
      expect(frame.getAttribute("data-viewport-width")).toBe("1440");
    });
    expect(screen.queryByTestId("assembly-preview-viewport-invalid")).toBeNull();
  });

  it("posts host/viewport only after iframe load, including after a reload tick (#9259)", async () => {
    renderHost(baseProps());
    const frame = await awaitPreviewFrame();
    const source = frame.contentWindow as Window;
    const postMessage = vi.spyOn(source, "postMessage");
    const viewportCalls = (): Array<[Record<string, unknown>, string]> =>
      (postMessage.mock.calls as Array<[Record<string, unknown>, string]>).filter(
        ([message]) => message.type === "host/viewport",
      );

    // A preset change before the first load resizes the frame but must
    // not post yet: the preview document has no canvas listener until
    // it loads, so an early host/viewport would be dropped.
    fireEvent.click(screen.getByTestId("assembly-preview-viewport-tablet"));
    await waitFor(() => {
      expect(frame.getAttribute("data-viewport-width")).toBe("768");
    });
    expect(viewportCalls()).toHaveLength(0);

    fireEvent.load(frame);
    await waitFor(() => {
      expect(viewportCalls().length).toBeGreaterThan(0);
    });
    expect(viewportCalls()[0]?.[0]).toMatchObject({
      channel: "percussion.visual-canvas",
      version: 1,
      direction: "host->canvas",
      payload: { presetId: "tablet", width: 768, height: 1024 },
    });
    expect(viewportCalls()[0]?.[1]).toBe(window.location.origin);

    // An already-loaded frame still receives preset changes immediately.
    fireEvent.click(screen.getByTestId("assembly-preview-viewport-mobile"));
    await waitFor(() => {
      expect(
        viewportCalls().some(
          ([message]) =>
            (message.payload as { presetId?: string }).presetId === "mobile",
        ),
      ).toBe(true);
    });

    // A reload tick (override save remounts the iframe via key) must not
    // post to the remounted frame before its load; the load reposts the
    // latest resolved preset (mobile, chosen above).
    fireEvent.click(screen.getByTestId("assembly-mode-tab-layout"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-page-regions")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-region-widget-move-up-Main-1"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-Main-0").textContent,
      ).toContain("Text");
    });
    fireEvent.click(screen.getByTestId("assembly-layout-override-save"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-layout-override-notice").textContent,
      ).toMatch(/Layout overrides saved/);
    });
    let reloadedFrame: HTMLIFrameElement | undefined;
    await waitFor(() => {
      const next = screen.getByTestId(
        "assembly-preview-frame",
      ) as HTMLIFrameElement;
      if (next !== frame) {
        reloadedFrame = next;
      }
      expect(reloadedFrame).toBeTruthy();
    });
    const frameAfterReload = reloadedFrame as HTMLIFrameElement;
    const postMessageAfterReload = vi.spyOn(
      frameAfterReload.contentWindow as Window,
      "postMessage",
    );
    const viewportCallsAfterReload =
      (): Array<[Record<string, unknown>, string]> =>
        (
          postMessageAfterReload.mock
            .calls as Array<[Record<string, unknown>, string]>
        ).filter(([message]) => message.type === "host/viewport");
    expect(viewportCallsAfterReload()).toHaveLength(0);

    fireEvent.load(frameAfterReload);
    await waitFor(() => {
      expect(viewportCallsAfterReload().length).toBeGreaterThan(0);
    });
    expect(viewportCallsAfterReload()[0]?.[0]).toMatchObject({
      payload: { presetId: "mobile", width: 375, height: 812 },
    });
  });

  it("undoes/redoes Layout widget edits via panel buttons with disabled states", async () => {
    renderHost(baseProps());
    await awaitPreviewFrame();
    fireEvent.click(screen.getByTestId("assembly-mode-tab-layout"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-page-regions")).toBeTruthy();
    });

    const undo = screen.getByTestId(
      "assembly-layout-override-undo",
    ) as HTMLButtonElement;
    const redo = screen.getByTestId(
      "assembly-layout-override-redo",
    ) as HTMLButtonElement;
    expect(undo.disabled).toBe(true);
    expect(redo.disabled).toBe(true);
    // Accessible names start with the visible Undo/Redo label.
    expect(undo.getAttribute("aria-label")).toMatch(/^Undo/);
    expect(redo.getAttribute("aria-label")).toMatch(/^Redo/);

    fireEvent.click(screen.getByTestId("assembly-region-widget-move-up-Main-1"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-region-widget-Main-0").textContent).toContain(
        "Text",
      );
    });
    expect(undo.disabled).toBe(false);
    expect(redo.disabled).toBe(true);

    fireEvent.click(undo);
    await waitFor(() => {
      expect(screen.getByTestId("assembly-region-widget-Main-0").textContent).toContain(
        "Hero",
      );
    });
    expect(redo.disabled).toBe(false);

    fireEvent.click(redo);
    await waitFor(() => {
      expect(screen.getByTestId("assembly-region-widget-Main-0").textContent).toContain(
        "Text",
      );
    });

    // Undo back to the baseline makes the panel clean again (discard off).
    fireEvent.click(undo);
    await waitFor(() => {
      expect(
        (screen.getByTestId("assembly-layout-override-save") as HTMLButtonElement)
          .disabled,
      ).toBe(true);
    });
  });

  it("undoes/redoes Layout edits with Ctrl+Z / Ctrl+Shift+Z outside text inputs", async () => {
    renderHost(baseProps());
    await awaitPreviewFrame();
    fireEvent.click(screen.getByTestId("assembly-mode-tab-layout"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-page-regions")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-region-widget-move-up-Main-1"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-region-widget-Main-0").textContent).toContain(
        "Text",
      );
    });

    // Focus a non-editing control so the shortcut targets the host.
    fireEvent.keyDown(document, { key: "z", ctrlKey: true });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-region-widget-Main-0").textContent).toContain(
        "Hero",
      );
    });

    fireEvent.keyDown(document, {
      key: "Z",
      metaKey: true,
      shiftKey: true,
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-region-widget-Main-0").textContent).toContain(
        "Text",
      );
    });
  });

  it("undoes/redoes Style CSS edits via panel buttons, but never hijacks Ctrl+Z inside the CSS textarea", async () => {
    renderHost(baseProps());
    await awaitPreviewFrame();
    fireEvent.click(screen.getByTestId("assembly-mode-tab-style"));
    const css = (await waitFor(() =>
      screen.getByTestId("assembly-style-css"),
    )) as HTMLTextAreaElement;

    const undo = screen.getByTestId("assembly-style-undo") as HTMLButtonElement;
    const redo = screen.getByTestId("assembly-style-redo") as HTMLButtonElement;
    expect(undo.disabled).toBe(true);
    expect(redo.disabled).toBe(true);

    fireEvent.change(css, { target: { value: ".hero { color: red; }" } });
    expect(undo.disabled).toBe(false);

    // Focused textarea: Ctrl+Z is native text undo, not override undo.
    css.focus();
    fireEvent.keyDown(css, { key: "z", ctrlKey: true });
    expect(css.value).toBe(".hero { color: red; }");

    fireEvent.click(undo);
    await waitFor(() => {
      expect(css.value).toBe("");
    });
    expect(redo.disabled).toBe(false);

    fireEvent.click(redo);
    await waitFor(() => {
      expect(css.value).toBe(".hero { color: red; }");
    });
  });

  it("discard resets the layout history epoch so redo cannot resurrect discarded edits", async () => {
    renderHost(baseProps());
    await awaitPreviewFrame();
    fireEvent.click(screen.getByTestId("assembly-mode-tab-layout"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-page-regions")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-region-widget-move-up-Main-1"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-region-widget-Main-0").textContent).toContain(
        "Text",
      );
    });

    fireEvent.click(screen.getByTestId("assembly-layout-override-discard"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-region-widget-Main-0").textContent).toContain(
        "Hero",
      );
    });
    expect(
      (screen.getByTestId("assembly-layout-override-undo") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("assembly-layout-override-redo") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });
});
