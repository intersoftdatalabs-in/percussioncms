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
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as regionCssApi from "../../../main/ts/api/design/themeRegionCssApi";
import { PageTemplateRegionCssPanel } from "../../../main/ts/design/PageTemplateRegionCssPanel";

vi.mock("../../../main/ts/api/design/themeRegionCssApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/design/themeRegionCssApi")>();
  return {
    ...actual,
    prepareRegionCssForEdit: vi.fn(),
    getRegionCss: vi.fn(),
    saveRegionCss: vi.fn(),
    deleteRegionCss: vi.fn(),
    mergeRegionCss: vi.fn(),
    clearRegionCssCache: vi.fn(),
  };
});

const prepareRegionCssForEdit =
  regionCssApi.prepareRegionCssForEdit as ReturnType<typeof vi.fn>;
const getRegionCss = regionCssApi.getRegionCss as ReturnType<typeof vi.fn>;
const saveRegionCss = regionCssApi.saveRegionCss as ReturnType<typeof vi.fn>;
const deleteRegionCss = regionCssApi.deleteRegionCss as ReturnType<typeof vi.fn>;
const mergeRegionCss = regionCssApi.mergeRegionCss as ReturnType<typeof vi.fn>;
const clearRegionCssCache =
  regionCssApi.clearRegionCssCache as ReturnType<typeof vi.fn>;

function renderPanel(overrides: Partial<React.ComponentProps<typeof PageTemplateRegionCssPanel>> = {}) {
  const onPreviewCssChange = vi.fn();
  const onDirtyChange = vi.fn();
  const onClose = vi.fn();
  render(
    <PageTemplateRegionCssPanel
      theme="perc-default"
      templateName="sample.layout"
      templateId="1-101-7"
      outerRegionId="percRoot"
      regionIds={["percRoot", "container", "content"]}
      selectedRegionId="container"
      onPreviewCssChange={onPreviewCssChange}
      onDirtyChange={onDirtyChange}
      onClose={onClose}
      {...overrides}
    />,
  );
  return { onPreviewCssChange, onDirtyChange, onClose };
}

describe("PageTemplateRegionCssPanel (#9801)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    vi.clearAllMocks();
    prepareRegionCssForEdit.mockResolvedValue(undefined);
    getRegionCss.mockResolvedValue({
      outerRegionName: "percRoot",
      regionName: "container",
      properties: [{ name: "color", value: "red" }],
    });
    saveRegionCss.mockResolvedValue(undefined);
    deleteRegionCss.mockResolvedValue(undefined);
    mergeRegionCss.mockResolvedValue(undefined);
    clearRegionCssCache.mockResolvedValue(undefined);
  });

  it("prepares the cache and loads the selected region's CSS into the live preview", async () => {
    const { onPreviewCssChange } = renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-prop-name-0")).toBeTruthy();
    });
    expect(prepareRegionCssForEdit).toHaveBeenCalledWith(
      "perc-default",
      "sample.layout",
    );
    expect(getRegionCss).toHaveBeenCalledWith(
      "perc-default",
      "sample.layout",
      "percRoot",
      "container",
    );
    expect(
      (screen.getByTestId("design-layout-region-css-prop-name-0") as HTMLInputElement)
        .value,
    ).toBe("color");
    expect(
      (screen.getByTestId("design-layout-region-css-prop-value-0") as HTMLInputElement)
        .value,
    ).toBe("red");
    await waitFor(() => {
      expect(onPreviewCssChange).toHaveBeenCalledWith(
        "#percRoot.perc-region #container.perc-region {\n   color: red;\n}\n",
      );
    });
  });

  it("tracks dirty edits, validates, saves, and blocks unsafe preview values", async () => {
    const { onPreviewCssChange, onDirtyChange } = renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-prop-name-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-layout-region-css-prop-add"));
    fireEvent.change(screen.getByTestId("design-layout-region-css-prop-name-1"), {
      target: { value: "margin" },
    });
    fireEvent.change(screen.getByTestId("design-layout-region-css-prop-value-1"), {
      target: { value: "0 1px" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-dirty")).toBeTruthy();
    });
    expect(onDirtyChange).toHaveBeenCalledWith(true);
    await waitFor(() => {
      expect(onPreviewCssChange).toHaveBeenLastCalledWith(
        "#percRoot.perc-region #container.perc-region {\n   color: red;\n   margin: 0 1px;\n}\n",
      );
    });

    // A script-bearing value is blocked in the live preview by the shared
    // sanitizer, so nothing is applied to the iframe and a warning shows.
    fireEvent.change(screen.getByTestId("design-layout-region-css-prop-value-1"), {
      target: { value: "url(javascript:alert(1))" },
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-region-css-preview-blocked"),
      ).toBeTruthy();
    });
    expect(onPreviewCssChange).toHaveBeenLastCalledWith(null);

    // Saving with a script-bearing value is rejected by the same sanitizer.
    fireEvent.click(screen.getByTestId("design-layout-region-css-save"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-error")).toBeTruthy();
    });
    expect(saveRegionCss).not.toHaveBeenCalled();

    // A structurally unsafe value (closing style tag) is excluded from the
    // preview and surfaces the live validation error.
    fireEvent.change(screen.getByTestId("design-layout-region-css-prop-value-1"), {
      target: { value: "url(</style><script>x</script>)" },
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-region-css-validation"),
      ).toBeTruthy();
    });
    await waitFor(() => {
      expect(onPreviewCssChange).toHaveBeenLastCalledWith(
        "#percRoot.perc-region #container.perc-region {\n   color: red;\n}\n",
      );
    });

    fireEvent.change(screen.getByTestId("design-layout-region-css-prop-value-1"), {
      target: { value: "0 1px" },
    });
    fireEvent.click(screen.getByTestId("design-layout-region-css-save"));
    await waitFor(() => {
      expect(saveRegionCss).toHaveBeenCalledWith("perc-default", "sample.layout", {
        outerRegionName: "percRoot",
        regionName: "container",
        properties: [
          { name: "color", value: "red" },
          { name: "margin", value: "0 1px" },
        ],
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-notice")).toBeTruthy();
    });
    expect(screen.queryByTestId("design-layout-region-css-dirty")).toBeNull();
  });

  it("resets/deletes a region rule and merges deleted regions to the theme", async () => {
    renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-prop-name-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-layout-region-css-reset"));
    await waitFor(() => {
      expect(deleteRegionCss).toHaveBeenCalledWith(
        "perc-default",
        "sample.layout",
        "percRoot",
        "container",
      );
    });
    expect(screen.getByTestId("design-layout-region-css-empty")).toBeTruthy();
    fireEvent.click(screen.getByTestId("design-layout-region-css-merge"));
    await waitFor(() => {
      expect(mergeRegionCss).toHaveBeenCalledWith("perc-default", "1-101-7", [
        { outerRegionName: "percRoot", regionName: "container" },
      ]);
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-notice")).toBeTruthy();
    });
  });

  it("clears the cache, re-prepares, and reloads the persisted rule", async () => {
    renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-prop-name-0")).toBeTruthy();
    });
    prepareRegionCssForEdit.mockClear();
    getRegionCss.mockClear();
    getRegionCss.mockResolvedValue({
      outerRegionName: "percRoot",
      regionName: "container",
      properties: [{ name: "color", value: "blue" }],
    });
    fireEvent.click(screen.getByTestId("design-layout-region-css-clear-cache"));
    await waitFor(() => {
      expect(clearRegionCssCache).toHaveBeenCalledWith(
        "perc-default",
        "sample.layout",
      );
    });
    await waitFor(() => {
      expect(prepareRegionCssForEdit).toHaveBeenCalled();
      expect(getRegionCss).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-region-css-prop-value-0") as HTMLInputElement)
          .value,
      ).toBe("blue");
    });
  });

  it("guards dirty edits when switching regions and supports discard", async () => {
    getRegionCss.mockImplementation(async (_theme, _tpl, _outer, region) => ({
      outerRegionName: "percRoot",
      regionName: region,
      properties:
        region === "container" ? [{ name: "color", value: "red" }] : [],
    }));
    renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-prop-name-0")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-layout-region-css-prop-value-0"), {
      target: { value: "green" },
    });
    fireEvent.change(screen.getByTestId("design-layout-region-css-region"), {
      target: { value: "content" },
    });
    expect(screen.getByTestId("design-layout-region-css-switch-guard")).toBeTruthy();
    expect(getRegionCss).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("design-layout-region-css-switch-discard"));
    await waitFor(() => {
      expect(getRegionCss).toHaveBeenLastCalledWith(
        "perc-default",
        "sample.layout",
        "percRoot",
        "content",
      );
    });
    expect(screen.queryByTestId("design-layout-region-css-dirty")).toBeNull();
  });

  it("guards closing with unsaved edits", async () => {
    const { onClose } = renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-prop-name-0")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-layout-region-css-prop-value-0"), {
      target: { value: "green" },
    });
    fireEvent.click(screen.getByTestId("design-layout-region-css-close"));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByTestId("design-layout-region-css-discard-guard")).toBeTruthy();
    // While the discard guard is open, conflicting mutations stay disabled.
    expect(
      (screen.getByTestId("design-layout-region-css-save") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.click(screen.getByTestId("design-layout-region-css-discard"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("surfaces server error messages on load and merge failures", async () => {
    getRegionCss.mockRejectedValue({
      status: 500,
      statusText: "Server Error",
      body: { message: "theme folder missing" },
    });
    renderPanel();
    await waitFor(() => {
      const error = screen.getByTestId("design-layout-region-css-error");
      expect(error.textContent).toContain("theme folder missing");
    });
  });

  it("blocks mutations while the active region is still loading (#9801 Codex P1)", async () => {
    let resolveLoad: (value: unknown) => void = () => {};
    getRegionCss.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLoad = resolve;
        }),
    );
    renderPanel();
    await waitFor(() => {
      expect(getRegionCss).toHaveBeenCalledTimes(1);
    });
    const save = screen.getByTestId(
      "design-layout-region-css-save",
    ) as HTMLButtonElement;
    const reset = screen.getByTestId(
      "design-layout-region-css-reset",
    ) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    expect(reset.disabled).toBe(true);
    expect(
      (screen.getByTestId("design-layout-region-css-close") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.click(save);
    fireEvent.click(reset);
    fireEvent.click(screen.getByTestId("design-layout-region-css-close"));
    expect(saveRegionCss).not.toHaveBeenCalled();
    expect(deleteRegionCss).not.toHaveBeenCalled();
    resolveLoad({
      outerRegionName: "percRoot",
      regionName: "container",
      properties: [{ name: "color", value: "red" }],
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-region-css-save") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });
  });

  it("keeps a panel dropdown selection when the editor selection is unchanged (#9801 Codex P2)", async () => {
    getRegionCss.mockImplementation(async (_theme, _tpl, _outer, region) => ({
      outerRegionName: "percRoot",
      regionName: region,
      properties: region === "container" ? [{ name: "color", value: "red" }] : [],
    }));
    const props = {
      theme: "perc-default",
      templateName: "sample.layout",
      templateId: "1-101-7",
      outerRegionId: "percRoot",
      regionIds: ["percRoot", "container", "content"],
      selectedRegionId: "container",
      onPreviewCssChange: vi.fn(),
      onDirtyChange: vi.fn(),
      onClose: vi.fn(),
    };
    const { rerender } = render(<PageTemplateRegionCssPanel {...props} />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-prop-name-0")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-layout-region-css-region"), {
      target: { value: "content" },
    });
    await waitFor(() => {
      expect(getRegionCss).toHaveBeenLastCalledWith(
        "perc-default",
        "sample.layout",
        "percRoot",
        "content",
      );
    });
    expect(
      (screen.getByTestId("design-layout-region-css-region") as HTMLSelectElement)
        .value,
    ).toBe("content");
    // Re-rendering with the same editor selection must not snap the panel back.
    rerender(<PageTemplateRegionCssPanel {...props} />);
    expect(
      (screen.getByTestId("design-layout-region-css-region") as HTMLSelectElement)
        .value,
    ).toBe("content");
    // A real editor selection change still follows.
    rerender(<PageTemplateRegionCssPanel {...props} selectedRegionId="percRoot" />);
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-region-css-region") as HTMLSelectElement)
          .value,
      ).toBe("percRoot");
    });
  });

  it("skips prepareForEdit when the editor already prepared the cache (#9801 Codex P2)", async () => {
    renderPanel({ preparedKeys: ["perc-default\u0000sample.layout"] });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-prop-name-0")).toBeTruthy();
    });
    expect(prepareRegionCssForEdit).not.toHaveBeenCalled();
    expect(getRegionCss).toHaveBeenCalledWith(
      "perc-default",
      "sample.layout",
      "percRoot",
      "container",
    );
  });

  it("prepares each theme once so switching themes preserves staged cache CSS (#9801 Codex P2)", async () => {
    const props = {
      theme: "themeA",
      templateName: "sample.layout",
      templateId: "1-101-7",
      outerRegionId: "percRoot",
      regionIds: ["percRoot", "container"],
      selectedRegionId: "container",
      onPreviewCssChange: vi.fn(),
      onDirtyChange: vi.fn(),
      onClose: vi.fn(),
    };
    const { rerender } = render(<PageTemplateRegionCssPanel {...props} />);
    await waitFor(() => {
      expect(prepareRegionCssForEdit).toHaveBeenCalledWith(
        "themeA",
        "sample.layout",
      );
    });
    rerender(<PageTemplateRegionCssPanel {...props} theme="themeB" />);
    await waitFor(() => {
      expect(prepareRegionCssForEdit).toHaveBeenCalledWith(
        "themeB",
        "sample.layout",
      );
    });
    rerender(<PageTemplateRegionCssPanel {...props} theme="themeA" />);
    await waitFor(() => {
      expect(getRegionCss).toHaveBeenLastCalledWith(
        "themeA",
        "sample.layout",
        "percRoot",
        "container",
      );
    });
    // Switching back to themeA must not run prepareForEdit again: it would
    // overwrite themeA's staged session cache with persisted CSS.
    expect(prepareRegionCssForEdit).toHaveBeenCalledTimes(2);
  });

  it("reloads region CSS after a layout save but preserves an unsaved draft (#9801 Codex P2)", async () => {
    let stored = [{ name: "color", value: "red" }];
    getRegionCss.mockImplementation(async () => ({
      outerRegionName: "percRoot",
      regionName: "container",
      properties: stored,
    }));
    const props = {
      theme: "perc-default",
      templateName: "sample.layout",
      templateId: "1-101-7",
      outerRegionId: "percRoot",
      regionIds: ["percRoot", "container"],
      selectedRegionId: "container",
      onPreviewCssChange: vi.fn(),
      onDirtyChange: vi.fn(),
      onClose: vi.fn(),
    };
    const { rerender } = render(<PageTemplateRegionCssPanel {...props} />);
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-region-css-prop-value-0") as HTMLInputElement)
          .value,
      ).toBe("red");
    });
    // A layout save migrated the region rule on the server.
    stored = [{ name: "color", value: "blue" }];
    rerender(<PageTemplateRegionCssPanel {...props} reloadToken={1} />);
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-region-css-prop-value-0") as HTMLInputElement)
          .value,
      ).toBe("blue");
    });
    expect(getRegionCss).toHaveBeenCalledTimes(2);
    // With an unsaved draft, the post-save reload keeps the draft instead.
    fireEvent.change(screen.getByTestId("design-layout-region-css-prop-value-0"), {
      target: { value: "green" },
    });
    stored = [{ name: "color", value: "orange" }];
    rerender(<PageTemplateRegionCssPanel {...props} reloadToken={2} />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-dirty")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("design-layout-region-css-prop-value-0") as HTMLInputElement)
        .value,
    ).toBe("green");
    expect(getRegionCss).toHaveBeenCalledTimes(2);
  });

  it("blocks merge while the template layout has unpersisted changes (#9801 Codex P2)", async () => {
    renderPanel({ layoutDirty: true });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-prop-name-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-layout-region-css-merge"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-error")).toBeTruthy();
    });
    expect(mergeRegionCss).not.toHaveBeenCalled();
  });

  it("defers an editor selection switch during an in-flight reset so stale rows cannot overwrite it (#9801 Codex P2)", async () => {
    let resolveDelete: () => void = () => {};
    deleteRegionCss.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveDelete = resolve;
        }),
    );
    getRegionCss.mockImplementation(async (_theme, _tpl, _outer, region) => ({
      outerRegionName: "percRoot",
      regionName: region,
      properties:
        region === "content"
          ? [{ name: "padding", value: "8px" }]
          : [{ name: "color", value: "red" }],
    }));
    const baseProps = {
      theme: "perc-default",
      templateName: "sample.layout",
      templateId: "1-101-7",
      outerRegionId: "percRoot",
      regionIds: ["percRoot", "container", "content"],
      selectedRegionId: "container",
      onPreviewCssChange: vi.fn(),
      onDirtyChange: vi.fn(),
      onClose: vi.fn(),
    };
    const { rerender } = render(<PageTemplateRegionCssPanel {...baseProps} />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-prop-name-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-layout-region-css-reset"));
    await waitFor(() => {
      expect(deleteRegionCss).toHaveBeenCalledTimes(1);
    });
    // Editor selection changes while the DELETE is still in flight: the panel
    // keeps the captured region until the mutation settles.
    rerender(
      <PageTemplateRegionCssPanel {...baseProps} selectedRegionId="content" />,
    );
    expect(
      (screen.getByTestId("design-layout-region-css-region") as HTMLSelectElement)
        .value,
    ).toBe("container");
    expect(getRegionCss).toHaveBeenCalledTimes(1);
    resolveDelete();
    // After the reset settles, the deferred selection loads the new region
    // and its rows survive the settled mutation.
    await waitFor(() => {
      expect(getRegionCss).toHaveBeenLastCalledWith(
        "perc-default",
        "sample.layout",
        "percRoot",
        "content",
      );
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-region-css-prop-name-0") as HTMLInputElement)
          .value,
      ).toBe("padding");
      expect(
        (screen.getByTestId("design-layout-region-css-prop-value-0") as HTMLInputElement)
          .value,
      ).toBe("8px");
    });
  });

  it("guards unsaved edits when the outer region changes (rename) before reloading (#9801 Codex P2)", async () => {
    getRegionCss.mockImplementation(async (_theme, _tpl, outer, region) => ({
      outerRegionName: outer,
      regionName: region,
      properties:
        outer === "renamedOuter"
          ? [{ name: "color", value: "blue" }]
          : [{ name: "color", value: "red" }],
    }));
    const props = {
      theme: "perc-default",
      templateName: "sample.layout",
      templateId: "1-101-7",
      outerRegionId: "percRoot",
      regionIds: ["percRoot", "container", "content"],
      selectedRegionId: "container",
      onPreviewCssChange: vi.fn(),
      onDirtyChange: vi.fn(),
      onClose: vi.fn(),
    };
    const { rerender } = render(<PageTemplateRegionCssPanel {...props} />);
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-region-css-prop-value-0") as HTMLInputElement)
          .value,
      ).toBe("red");
    });
    fireEvent.change(screen.getByTestId("design-layout-region-css-prop-value-0"), {
      target: { value: "green" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-dirty")).toBeTruthy();
    });
    // Renaming the outermost region changes outerRegionId while rows are dirty.
    rerender(
      <PageTemplateRegionCssPanel {...props} outerRegionId="renamedOuter" />,
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-region-css-reload-guard"),
      ).toBeTruthy();
    });
    expect(
      (screen.getByTestId("design-layout-region-css-prop-value-0") as HTMLInputElement)
        .value,
    ).toBe("green");
    expect(getRegionCss).toHaveBeenCalledTimes(1);
    fireEvent.click(
      screen.getByTestId("design-layout-region-css-reload-discard"),
    );
    await waitFor(() => {
      expect(getRegionCss).toHaveBeenLastCalledWith(
        "perc-default",
        "sample.layout",
        "renamedOuter",
        "container",
      );
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-region-css-prop-value-0") as HTMLInputElement)
          .value,
      ).toBe("blue");
    });
  });

  it("guards a dirty draft when the theme is cleared (undo) (#9801 Codex P2)", async () => {
    const props = {
      theme: "perc-default",
      templateName: "sample.layout",
      templateId: "1-101-7",
      outerRegionId: "percRoot",
      regionIds: ["percRoot", "container"],
      selectedRegionId: "container",
      onPreviewCssChange: vi.fn(),
      onDirtyChange: vi.fn(),
      onClose: vi.fn(),
    };
    const { rerender } = render(<PageTemplateRegionCssPanel {...props} />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-prop-name-0")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-layout-region-css-prop-value-0"), {
      target: { value: "green" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-dirty")).toBeTruthy();
    });
    rerender(<PageTemplateRegionCssPanel {...props} theme="" />);
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-region-css-reload-guard"),
      ).toBeTruthy();
    });
    expect(
      (screen.getByTestId("design-layout-region-css-prop-value-0") as HTMLInputElement)
        .value,
    ).toBe("green");
    expect(getRegionCss).toHaveBeenCalledTimes(1);
    fireEvent.click(
      screen.getByTestId("design-layout-region-css-reload-discard"),
    );
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-empty")).toBeTruthy();
    });
    expect(getRegionCss).toHaveBeenCalledTimes(1);
  });

  it("guards a dirty draft when the active region is removed from the layout (#9801 Codex P2)", async () => {
    getRegionCss.mockImplementation(async (_theme, _tpl, _outer, region) => ({
      outerRegionName: "percRoot",
      regionName: region,
      properties:
        region === "content"
          ? [{ name: "padding", value: "8px" }]
          : [{ name: "color", value: "red" }],
    }));
    const props = {
      theme: "perc-default",
      templateName: "sample.layout",
      templateId: "1-101-7",
      outerRegionId: "percRoot",
      regionIds: ["percRoot", "container", "content"],
      selectedRegionId: "container",
      onPreviewCssChange: vi.fn(),
      onDirtyChange: vi.fn(),
      onClose: vi.fn(),
    };
    const { rerender } = render(<PageTemplateRegionCssPanel {...props} />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-prop-name-0")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-layout-region-css-prop-value-0"), {
      target: { value: "green" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-dirty")).toBeTruthy();
    });
    // The edited region is removed; the host selects a replacement.
    rerender(
      <PageTemplateRegionCssPanel
        {...props}
        regionIds={["percRoot", "content"]}
        selectedRegionId="content"
      />,
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-region-css-reload-guard"),
      ).toBeTruthy();
    });
    expect(
      (screen.getByTestId("design-layout-region-css-prop-value-0") as HTMLInputElement)
        .value,
    ).toBe("green");
    expect(getRegionCss).toHaveBeenCalledTimes(1);
    fireEvent.click(
      screen.getByTestId("design-layout-region-css-reload-discard"),
    );
    await waitFor(() => {
      expect(getRegionCss).toHaveBeenLastCalledWith(
        "perc-default",
        "sample.layout",
        "percRoot",
        "content",
      );
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-region-css-prop-name-0") as HTMLInputElement)
          .value,
      ).toBe("padding");
    });
  });

  it("allows retrying a failed initial load via Refresh (#9801 Codex P2)", async () => {
    getRegionCss.mockRejectedValueOnce({
      status: 500,
      statusText: "Server Error",
      body: { message: "temporary failure" },
    });
    renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-error")).toBeTruthy();
    });
    const refresh = screen.getByTestId(
      "design-layout-region-css-refresh",
    ) as HTMLButtonElement;
    expect(refresh.disabled).toBe(false);
    fireEvent.click(refresh);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-prop-name-0")).toBeTruthy();
    });
    expect(screen.queryByTestId("design-layout-region-css-error")).toBeNull();
  });

  it("scopes pending deletions to their theme when merging (#9801 Codex P1)", async () => {
    getRegionCss.mockImplementation(async (theme, _tpl, _outer, region) => ({
      outerRegionName: "percRoot",
      regionName: region,
      properties:
        theme === "themeA"
          ? [{ name: "color", value: "red" }]
          : [{ name: "padding", value: "4px" }],
    }));
    const onStagedKeysChange = vi.fn();
    const props = {
      theme: "themeA",
      templateName: "sample.layout",
      templateId: "1-101-7",
      outerRegionId: "percRoot",
      regionIds: ["percRoot", "container"],
      selectedRegionId: "container",
      onPreviewCssChange: vi.fn(),
      onDirtyChange: vi.fn(),
      onStagedKeysChange,
      onClose: vi.fn(),
    };
    const { rerender } = render(<PageTemplateRegionCssPanel {...props} />);
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-region-css-prop-value-0") as HTMLInputElement)
          .value,
      ).toBe("red");
    });
    // Reset the rule in themeA.
    fireEvent.click(screen.getByTestId("design-layout-region-css-reset"));
    await waitFor(() => {
      expect(deleteRegionCss).toHaveBeenCalledWith(
        "themeA",
        "sample.layout",
        "percRoot",
        "container",
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-empty")).toBeTruthy();
    });
    // Switch to themeB and merge: themeA's deletion must not be submitted.
    rerender(<PageTemplateRegionCssPanel {...props} theme="themeB" />);
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-region-css-prop-value-0") as HTMLInputElement)
          .value,
      ).toBe("4px");
    });
    expect(onStagedKeysChange).toHaveBeenLastCalledWith([
      "themeA\u0000sample.layout",
    ]);
    fireEvent.click(screen.getByTestId("design-layout-region-css-merge"));
    await waitFor(() => {
      expect(mergeRegionCss).toHaveBeenCalledWith(
        "themeB",
        "1-101-7",
        [],
      );
    });
    // Merging themeB must leave themeA's staged key tracked.
    await waitFor(() => {
      expect(onStagedKeysChange).toHaveBeenLastCalledWith([
        "themeA\u0000sample.layout",
      ]);
    });
    // Switching back to themeA still merges themeA's pending deletion.
    rerender(<PageTemplateRegionCssPanel {...props} theme="themeA" />);
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-region-css-prop-value-0") as HTMLInputElement)
          .value,
      ).toBe("red");
    });
    mergeRegionCss.mockClear();
    fireEvent.click(screen.getByTestId("design-layout-region-css-merge"));
    await waitFor(() => {
      expect(mergeRegionCss).toHaveBeenCalledWith("themeA", "1-101-7", [
        { outerRegionName: "percRoot", regionName: "container" },
      ]);
    });
    await waitFor(() => {
      expect(onStagedKeysChange).toHaveBeenLastCalledWith([]);
    });
  });

  it("reports staged cache changes and resolves relative region urls in the preview (#9801 Codex P2)", async () => {
    getRegionCss.mockResolvedValue({
      outerRegionName: "percRoot",
      regionName: "container",
      properties: [
        { name: "background-image", value: "url('../images/bg.png')" },
      ],
    });
    const onStagedKeysChange = vi.fn();
    const onPreviewCssChange = vi.fn();
    const props = {
      theme: "perc-default",
      templateName: "sample.layout",
      templateId: "1-101-7",
      outerRegionId: "percRoot",
      regionIds: ["percRoot", "container"],
      selectedRegionId: "container",
      onPreviewCssChange,
      onDirtyChange: vi.fn(),
      onStagedKeysChange,
      onClose: vi.fn(),
    };
    render(<PageTemplateRegionCssPanel {...props} />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-prop-name-0")).toBeTruthy();
    });
    await waitFor(() => {
      expect(onPreviewCssChange).toHaveBeenLastCalledWith(
        expect.stringContaining(
          "url('/web_resources/themes/perc-default/images/bg.png')",
        ),
      );
    });
    fireEvent.change(screen.getByTestId("design-layout-region-css-prop-value-0"), {
      target: { value: "url('../images/bg2.png')" },
    });
    fireEvent.click(screen.getByTestId("design-layout-region-css-save"));
    await waitFor(() => {
      expect(onStagedKeysChange).toHaveBeenCalledWith([
        "perc-default\u0000sample.layout",
      ]);
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-notice")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-layout-region-css-merge"));
    await waitFor(() => {
      expect(onStagedKeysChange).toHaveBeenLastCalledWith([]);
    });
  });

  it("records a completed reset against its captured theme after a theme switch (#9801 Codex P2)", async () => {
    let resolveDelete: () => void = () => {};
    deleteRegionCss.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveDelete = resolve;
        }),
    );
    getRegionCss.mockImplementation(async (theme, _tpl, _outer, region) => ({
      outerRegionName: "percRoot",
      regionName: region,
      properties:
        theme === "themeA"
          ? [{ name: "color", value: "red" }]
          : [{ name: "padding", value: "4px" }],
    }));
    const onStagedKeysChange = vi.fn();
    const props = {
      theme: "themeA",
      templateName: "sample.layout",
      templateId: "1-101-7",
      outerRegionId: "percRoot",
      regionIds: ["percRoot", "container"],
      selectedRegionId: "container",
      onPreviewCssChange: vi.fn(),
      onDirtyChange: vi.fn(),
      onStagedKeysChange,
      onClose: vi.fn(),
    };
    const { rerender } = render(<PageTemplateRegionCssPanel {...props} />);
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-region-css-prop-value-0") as HTMLInputElement)
          .value,
      ).toBe("red");
    });
    fireEvent.click(screen.getByTestId("design-layout-region-css-reset"));
    await waitFor(() => {
      expect(deleteRegionCss).toHaveBeenCalledTimes(1);
    });
    // Host switches theme while DELETE is in flight.
    rerender(<PageTemplateRegionCssPanel {...props} theme="themeB" />);
    await waitFor(() => {
      expect(getRegionCss).toHaveBeenLastCalledWith(
        "themeB",
        "sample.layout",
        "percRoot",
        "container",
      );
    });
    resolveDelete();
    // The completed reset is still tracked for themeA even though the panel
    // now displays themeB.
    await waitFor(() => {
      expect(onStagedKeysChange).toHaveBeenLastCalledWith([
        "themeA\u0000sample.layout",
      ]);
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-region-css-prop-value-0") as HTMLInputElement)
          .value,
      ).toBe("4px");
    });
  });

  it("preserves a dirty draft when a rename is undone back to the original target (#9801 Codex P2)", async () => {
    getRegionCss.mockResolvedValue({
      outerRegionName: "percRoot",
      regionName: "container",
      properties: [{ name: "color", value: "red" }],
    });
    const props = {
      theme: "perc-default",
      templateName: "sample.layout",
      templateId: "1-101-7",
      outerRegionId: "percRoot",
      regionIds: ["percRoot", "container"],
      selectedRegionId: "container",
      onPreviewCssChange: vi.fn(),
      onDirtyChange: vi.fn(),
      onClose: vi.fn(),
    };
    const { rerender } = render(<PageTemplateRegionCssPanel {...props} />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-prop-name-0")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-layout-region-css-prop-value-0"), {
      target: { value: "green" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-dirty")).toBeTruthy();
    });
    rerender(
      <PageTemplateRegionCssPanel {...props} outerRegionId="renamedOuter" />,
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-region-css-reload-guard"),
      ).toBeTruthy();
    });
    // Undo the rename: back to the original loaded target, draft kept.
    rerender(<PageTemplateRegionCssPanel {...props} outerRegionId="percRoot" />);
    await waitFor(() => {
      expect(
        screen.queryByTestId("design-layout-region-css-reload-guard"),
      ).toBeNull();
    });
    expect(
      (screen.getByTestId("design-layout-region-css-prop-value-0") as HTMLInputElement)
        .value,
    ).toBe("green");
    expect(getRegionCss).toHaveBeenCalledTimes(1);
  });

  it("invalidates the loaded rule when cache-clear reload fails, and retries (#9801 Codex P2)", async () => {
    renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-prop-name-0")).toBeTruthy();
    });
    prepareRegionCssForEdit.mockRejectedValueOnce(new Error("prepare failed"));
    fireEvent.click(screen.getByTestId("design-layout-region-css-clear-cache"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-error")).toBeTruthy();
    });
    expect(screen.getByTestId("design-layout-region-css-empty")).toBeTruthy();
    expect(
      (screen.getByTestId("design-layout-region-css-save") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("design-layout-region-css-merge") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    const refresh = screen.getByTestId(
      "design-layout-region-css-refresh",
    ) as HTMLButtonElement;
    expect(refresh.disabled).toBe(false);
    fireEvent.click(refresh);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-prop-name-0")).toBeTruthy();
    });
    expect(screen.queryByTestId("design-layout-region-css-error")).toBeNull();
  });

  it("clears the loading busy state when the theme becomes empty mid-load (#9801 Codex P2)", async () => {
    let resolveLoad: (value: unknown) => void = () => {};
    getRegionCss.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLoad = resolve;
        }),
    );
    const props = {
      theme: "perc-default",
      templateName: "sample.layout",
      templateId: "1-101-7",
      outerRegionId: "percRoot",
      regionIds: ["percRoot", "container"],
      selectedRegionId: "container",
      onPreviewCssChange: vi.fn(),
      onDirtyChange: vi.fn(),
      onClose: vi.fn(),
    };
    const { rerender } = render(<PageTemplateRegionCssPanel {...props} />);
    await waitFor(() => {
      expect(getRegionCss).toHaveBeenCalledTimes(1);
    });
    expect(
      (screen.getByTestId("design-layout-region-css-close") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    rerender(<PageTemplateRegionCssPanel {...props} theme="" />);
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-region-css-close") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });
    expect(
      screen.queryByTestId("design-layout-region-css-loading"),
    ).toBeNull();
    // Resolving the cancelled request must not resurrect the loading state.
    resolveLoad({
      outerRegionName: "percRoot",
      regionName: "container",
      properties: [],
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-region-css-close") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });
  });

  it("blocks merge with unsaved edits", async () => {
    renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-prop-name-0")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-layout-region-css-prop-value-0"), {
      target: { value: "green" },
    });
    fireEvent.click(screen.getByTestId("design-layout-region-css-merge"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-error")).toBeTruthy();
    });
    expect(mergeRegionCss).not.toHaveBeenCalled();
  });

  it("purges a deleted theme's session state so a recreated theme re-prepares and cannot merge stale deletions (#9822 review)", async () => {
    const onPreparedKeysChange = vi.fn();
    const onStagedKeysChange = vi.fn();
    const props = {
      theme: "themeA",
      templateName: "sample.layout",
      templateId: "1-101-7",
      outerRegionId: "percRoot",
      regionIds: ["percRoot", "container"],
      selectedRegionId: "container",
      onPreparedKeysChange,
      onStagedKeysChange,
      onPreviewCssChange: vi.fn(),
      onDirtyChange: vi.fn(),
      onClose: vi.fn(),
    };
    const { rerender } = render(<PageTemplateRegionCssPanel {...props} />);
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-region-css-prop-value-0") as HTMLInputElement)
          .value,
      ).toBe("red");
    });
    await waitFor(() => {
      expect(onPreparedKeysChange).toHaveBeenLastCalledWith([
        "themeA\u0000sample.layout",
      ]);
    });
    // Stage a rule reset (a pending deletion scoped to themeA's cache key).
    fireEvent.click(screen.getByTestId("design-layout-region-css-reset"));
    await waitFor(() => {
      expect(deleteRegionCss).toHaveBeenCalledWith(
        "themeA",
        "sample.layout",
        "percRoot",
        "container",
      );
    });
    await waitFor(() => {
      expect(onStagedKeysChange).toHaveBeenLastCalledWith([
        "themeA\u0000sample.layout",
      ]);
    });
    // Host deletes themeA: the layout's theme is cleared and the panel gets
    // the invalidation token in the same render.
    rerender(
      <PageTemplateRegionCssPanel
        {...props}
        theme=""
        invalidatedTheme={{ name: "themeA", token: 1 }}
      />,
    );
    await waitFor(() => {
      expect(onPreparedKeysChange).toHaveBeenLastCalledWith([]);
    });
    expect(onStagedKeysChange).toHaveBeenLastCalledWith([]);
    expect(screen.queryByTestId("design-layout-region-css-prop-name-0")).toBeNull();
    expect(screen.queryByTestId("design-layout-region-css-reload-guard")).toBeNull();
    // A same-named theme is created and selected: it must prepare the cache
    // again and merge without the deleted theme's pending deletion.
    rerender(
      <PageTemplateRegionCssPanel
        {...props}
        theme="themeA"
        invalidatedTheme={{ name: "themeA", token: 1 }}
      />,
    );
    await waitFor(() => {
      expect(prepareRegionCssForEdit).toHaveBeenCalledTimes(2);
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-region-css-prop-value-0") as HTMLInputElement)
          .value,
      ).toBe("red");
    });
    fireEvent.click(screen.getByTestId("design-layout-region-css-merge"));
    await waitFor(() => {
      expect(mergeRegionCss).toHaveBeenCalledWith("themeA", "1-101-7", []);
    });
  });
});
