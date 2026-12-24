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
import { PageTemplateStylePreviewPanel } from "../../../main/ts/design/PageTemplateStylePreviewPanel";
import { DESIGN_MSG } from "../../../main/ts/design/messages";
import type { TemplatePreviewViewportId } from "../../../main/ts/design/pageTemplateStylePreview";

function renderPanel(
  overrides?: Partial<React.ComponentProps<typeof PageTemplateStylePreviewPanel>>,
) {
  const onViewportChange = vi.fn<(v: TemplatePreviewViewportId) => void>();
  const onCustomWidthChange = vi.fn<(v: string) => void>();
  const onThemePreviewToggle = vi.fn<(enabled: boolean) => void>();
  render(
    <PageTemplateStylePreviewPanel
      theme="perc-alt"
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

describe("PageTemplateStylePreviewPanel (#8965)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
  });

  it("renders viewport switcher, theme toggle, frame, css and regions", () => {
    renderPanel();
    const frame = screen.getByTestId("design-layout-style-preview-frame");
    expect(frame.getAttribute("data-viewport")).toBe("desktop");
    expect(frame.getAttribute("data-viewport-width")).toBe("1280");
    expect(frame.getAttribute("data-theme")).toBe("perc-alt");
    expect(frame.getAttribute("data-theme-preview")).toBe("on");
    expect(frame.className).toContain("theme-perc-alt");
    expect(screen.getByTestId("design-layout-style-preview-css").textContent).toBe(
      ".qa { color: #123456; }",
    );
    expect(screen.getByTestId("design-layout-style-preview-region-0")).toHaveClass(
      "hero",
    );
    expect(screen.getByTestId("design-layout-style-preview-region-1")).toHaveAttribute(
      "data-region-id",
      "content",
    );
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

  it("shows the empty state and blocks dangerous CSS instead of applying it", () => {
    renderPanel({
      regions: [],
      cssOverride: "</style><script>alert(1)</script>",
      themePreviewEnabled: false,
    });
    expect(screen.getByTestId("design-layout-style-preview-empty").textContent).toBe(
      DESIGN_MSG.LAYOUT_STYLE_PREVIEW_EMPTY,
    );
    expect(screen.queryByTestId("design-layout-style-preview-css")).toBeNull();
    expect(
      screen.getByTestId("design-layout-style-preview-css-blocked").textContent,
    ).toContain("style-close-tag");
    const frame = screen.getByTestId("design-layout-style-preview-frame");
    expect(frame.getAttribute("data-theme-preview")).toBe("off");
    expect(frame.className).not.toContain("theme-");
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
});
