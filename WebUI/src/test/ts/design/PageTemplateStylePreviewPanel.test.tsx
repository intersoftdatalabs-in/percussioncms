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

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PageTemplateStylePreviewPanel } from "../../../main/ts/design/PageTemplateStylePreviewPanel";
import { DESIGN_MSG } from "../../../main/ts/design/messages";
import type { TemplatePreviewViewportId } from "../../../main/ts/design/pageTemplateStylePreview";
import {
  createCanvasMessage,
  normalizeOrigin,
} from "../../../main/ts/visualCanvas";

function renderPanel(
  overrides?: Partial<React.ComponentProps<typeof PageTemplateStylePreviewPanel>>,
) {
  const onViewportChange = vi.fn<(v: TemplatePreviewViewportId) => void>();
  const onCustomWidthChange = vi.fn<(v: string) => void>();
  const onThemePreviewToggle = vi.fn<(enabled: boolean) => void>();
  render(
    <PageTemplateStylePreviewPanel
      theme="perc-alt"
      themeCssFilePath="perc-alt/alt-theme.css"
      cssOverride=".qa { color: #123456; }"
      regions={[
        { regionId: "container", cssClass: "hero", depth: 0 },
        { regionId: "content", cssClass: "content-area", depth: 1 },
      ]}
      viewport="desktop"
      onViewportChange={onViewportChange}
      customWidth="1024"
      onCustomWidthChange={onCustomWidthChange}
      themePreviewEnabled
      onThemePreviewToggle={onThemePreviewToggle}
      {...overrides}
    />,
  );
  return { onViewportChange, onCustomWidthChange, onThemePreviewToggle };
}

function previewIframe(): HTMLIFrameElement {
  return screen.getByTestId(
    "design-layout-style-preview-iframe",
  ) as HTMLIFrameElement;
}

describe("PageTemplateStylePreviewPanel (#8965)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders the preview in an isolated iframe at the exact viewport width", () => {
    renderPanel();
    const frame = screen.getByTestId("design-layout-style-preview-frame");
    expect(frame.getAttribute("data-viewport")).toBe("desktop");
    expect(frame.getAttribute("data-viewport-width")).toBe("1280");
    expect(frame.getAttribute("data-theme")).toBe("perc-alt");
    expect(frame.getAttribute("data-theme-preview")).toBe("on");
    expect(frame.getAttribute("data-theme-stylesheet-href")).toBe(
      "/web_resources/themes/perc-alt/alt-theme.css",
    );

    const iframe = previewIframe();
    // The iframe itself carries the preset width, so @media queries in
    // the preview document evaluate against 1280px, not the window.
    expect(iframe.style.width).toBe("1280px");
    // No sandbox: it logged blocked-script console errors per render.
    expect(iframe.getAttribute("sandbox")).toBeNull();

    const doc = iframe.getAttribute("srcdoc") ?? "";
    expect(doc).toContain(".qa { color: #123456; }");
    expect(doc).toContain('data-testid="design-layout-style-preview-css"');
    expect(doc).not.toContain("<link");
    expect(doc).toContain('data-testid="design-layout-style-preview-region-0"');
    expect(doc).toContain('data-region-id="container"');
    expect(doc).toContain('class="perc-preview-region perc-region hero"');
    expect(doc).toContain('data-region-id="content"');
    expect(doc).toContain("theme-perc-alt");

    // Nothing preview-scoped leaks into the editor document: no style
    // element and no region sketch in the parent DOM.
    expect(screen.queryByTestId("design-layout-style-preview-css")).toBeNull();
    expect(
      screen.queryByTestId("design-layout-style-preview-region-0"),
    ).toBeNull();
    expect(document.querySelectorAll("style").length).toBe(0);

    expect(
      (screen.getByTestId("design-layout-style-preview-theme-toggle") as HTMLInputElement)
        .checked,
    ).toBe(true);
    expect(
      screen.getByTestId("design-layout-style-preview-viewport-desktop").getAttribute("aria-checked"),
    ).toBe("true");
    expect(
      screen.getByTestId("design-layout-style-preview-viewport-mobile").getAttribute("aria-checked"),
    ).toBe("false");
  });

  it("sizes the iframe to the mobile preset so media queries see 375px", () => {
    renderPanel({ viewport: "mobile" });
    expect(previewIframe().style.width).toBe("375px");
    expect(
      screen
        .getByTestId("design-layout-style-preview-frame")
        .getAttribute("data-viewport-width"),
    ).toBe("375");
  });

  it("drops the theme stylesheet and class from the document when the toggle is off", () => {
    renderPanel({ themePreviewEnabled: false });
    const doc = previewIframe().getAttribute("srcdoc") ?? "";
    expect(doc).not.toContain("data-perc-preview-theme");
    expect(doc).not.toContain("theme-perc-alt");
    expect(
      screen
        .getByTestId("design-layout-style-preview-frame")
        .getAttribute("data-theme-stylesheet-href"),
    ).toBe("");
  });

  it("fetches the theme stylesheet and inlines it before the CSS override", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => "text/css" },
      text: async () => ".hero { outline: 1px solid red; }",
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPanel();
    await waitFor(() => {
      expect(previewIframe().getAttribute("srcdoc") ?? "").toContain(
        "<style data-perc-preview-theme>.hero { outline: 1px solid red; }</style>",
      );
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/web_resources/themes/perc-alt/alt-theme.css",
      expect.objectContaining({ credentials: "same-origin" }),
    );
    const doc = previewIframe().getAttribute("srcdoc") ?? "";
    expect(doc.indexOf("data-perc-preview-theme")).toBeLessThan(
      doc.indexOf('data-testid="design-layout-style-preview-css"'),
    );
    expect(doc).toContain(
      `<base href="${new URL(
        "/web_resources/themes/perc-alt/alt-theme.css",
        window.location.origin,
      ).href}">`,
    );
  });

  it("ignores a non-CSS theme response (login/error HTML) without applying it", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => "text/html" },
      text: async () => "<html>login</html>",
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPanel();
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });
    // Give the promise chain a chance to (not) apply anything.
    await waitFor(() => {
      expect(previewIframe().getAttribute("srcdoc") ?? "").not.toContain(
        "data-perc-preview-theme",
      );
    });
    expect(previewIframe().getAttribute("srcdoc") ?? "").not.toContain("<html>login</html>");
    expect(previewIframe().getAttribute("srcdoc") ?? "").not.toContain("<base");
  });

  it("loads no theme stylesheet when the catalog has no cssFilePath for the theme", () => {
    renderPanel({ themeCssFilePath: undefined });
    const doc = previewIframe().getAttribute("srcdoc") ?? "";
    expect(doc).not.toContain("data-perc-preview-theme");
    expect(doc).toContain("theme-perc-alt");
  });

  it("fires viewport, custom width, and theme toggle callbacks", () => {
    const { onViewportChange, onCustomWidthChange, onThemePreviewToggle } =
      renderPanel({ viewport: "custom" });
    fireEvent.click(screen.getByTestId("design-layout-style-preview-viewport-tablet"));
    expect(onViewportChange).toHaveBeenCalledWith("tablet");
    fireEvent.change(
      screen.getByTestId("design-layout-style-preview-viewport-custom-width"),
      { target: { value: "900" } },
    );
    expect(onCustomWidthChange).toHaveBeenCalledWith("900");
    fireEvent.click(screen.getByTestId("design-layout-style-preview-theme-toggle"));
    expect(onThemePreviewToggle).toHaveBeenCalledWith(false);
  });

  it("shows the blocked-CSS alert and applies nothing for dangerous CSS", () => {
    renderPanel({
      regions: [],
      cssOverride: "</style><script>alert(1)</script>",
      themePreviewEnabled: false,
    });
    const doc = previewIframe().getAttribute("srcdoc") ?? "";
    expect(doc).toContain('data-testid="design-layout-style-preview-empty"');
    expect(doc).toContain(DESIGN_MSG.LAYOUT_STYLE_PREVIEW_EMPTY);
    expect(doc).not.toContain("alert(1)");
    expect(screen.queryByTestId("design-layout-style-preview-css")).toBeNull();
    expect(
      screen.getByTestId("design-layout-style-preview-css-blocked").textContent,
    ).toContain("style-close-tag");
    const frame = screen.getByTestId("design-layout-style-preview-frame");
    expect(frame.getAttribute("data-theme-preview")).toBe("off");
  });

  it("flags an invalid custom width", () => {
    renderPanel({ viewport: "custom", customWidth: "bogus" });
    expect(
      screen.getByTestId("design-layout-style-preview-viewport-invalid").textContent,
    ).toBe(DESIGN_MSG.LAYOUT_VIEWPORT_CUSTOM_WIDTH_INVALID);
    expect(
      screen
        .getByTestId("design-layout-style-preview-frame")
        .getAttribute("data-viewport-width"),
    ).toBe("");
  });

  it("posts typed host/viewport, host/select, and host/hover messages to the preview iframe (#9069)", async () => {
    renderPanel({
      selectedTarget: { kind: "region", regionId: "content" },
      hoveredTarget: { kind: "widget", regionId: "content", widgetId: "w1" },
    });
    const frame = previewIframe();
    const postMessage = vi.spyOn(frame.contentWindow!, "postMessage");
    fireEvent.load(frame);
    await waitFor(() => {
      expect(postMessage).toHaveBeenCalled();
    });
    const origin = normalizeOrigin(window.location.origin);
    const calls = postMessage.mock.calls as Array<[Record<string, unknown>, string]>;
    expect(calls.length).toBeGreaterThanOrEqual(3);
    for (const [, targetOrigin] of calls) {
      expect(targetOrigin).toBe(origin);
    }
    const byType = new Map(calls.map(([message]) => [message.type, message]));
    expect(byType.get("host/viewport")).toMatchObject({
      channel: "percussion.visual-canvas",
      version: 1,
      direction: "host->canvas",
      payload: { presetId: "desktop", width: 1280, height: 800 },
    });
    expect(byType.get("host/select")).toMatchObject({
      direction: "host->canvas",
      payload: { target: { kind: "region", regionId: "content" } },
    });
    expect(byType.get("host/hover")).toMatchObject({
      direction: "host->canvas",
      payload: {
        target: { kind: "widget", regionId: "content", widgetId: "w1" },
      },
    });
  });

  it("rejects canvas messages with an invalid origin, source, or schema and accepts valid ones (#9069)", async () => {
    const onCanvasMessage = vi.fn();
    renderPanel({ onCanvasMessage });
    const frame = previewIframe();
    const source = frame.contentWindow as Window;
    const valid = createCanvasMessage("canvas/select", {
      target: { kind: "region", regionId: "content" },
    });
    const dispatch = (
      data: unknown,
      origin: string,
      eventSource: unknown = source,
    ): void => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data,
          origin,
          source: eventSource as MessageEventSource,
        }),
      );
    };

    dispatch(valid, "https://evil.example");
    dispatch(valid, window.location.origin, {});
    dispatch(
      {
        channel: "percussion.visual-canvas",
        version: 1,
        direction: "canvas->host",
        type: "canvas/select",
        payload: { target: { kind: "unknown-target" } },
      },
      window.location.origin,
    );
    expect(onCanvasMessage).not.toHaveBeenCalled();

    dispatch(valid, window.location.origin);
    await waitFor(() => {
      expect(onCanvasMessage).toHaveBeenCalledTimes(1);
    });
    expect(onCanvasMessage.mock.calls[0][0]).toMatchObject({
      type: "canvas/select",
      payload: { target: { kind: "region", regionId: "content" } },
    });
  });

  it("embeds the origin-checked canvas sender bridge and widget annotations in the preview document (#9322)", () => {
    renderPanel({
      regions: [
        {
          regionId: "content",
          cssClass: "hero",
          depth: 0,
          widgets: [{ widgetId: "w-1", name: "Hero" }],
        },
      ],
    });
    const doc = previewIframe().getAttribute("srcdoc") ?? "";
    const origin = normalizeOrigin(window.location.origin);
    expect(origin).toBeTruthy();
    expect(doc).toContain("<script data-perc-preview-canvas-bridge>");
    expect(doc).toContain(`"targetOrigin":"${origin}"`);
    expect(doc).not.toContain('"targetOrigin":"*"');
    expect(doc).toContain('data-widget-id="w-1"');
    expect(doc).toContain('data-region-id="content"');
  });
});
