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

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as themeApi from "../../../main/ts/api/design/themeManagementApi";
import { ThemeManagementPanel } from "../../../main/ts/design/ThemeManagementPanel";

vi.mock("../../../main/ts/api/design/themeManagementApi", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../../../main/ts/api/design/themeManagementApi")
    >();
  return {
    ...actual,
    listThemes: vi.fn(),
    loadThemeCss: vi.fn(),
    createTheme: vi.fn(),
    deleteTheme: vi.fn(),
    listRichTextCustomStyles: vi.fn(),
  };
});

const listThemes = themeApi.listThemes as ReturnType<typeof vi.fn>;
const loadThemeCss = themeApi.loadThemeCss as ReturnType<typeof vi.fn>;
const createTheme = themeApi.createTheme as ReturnType<typeof vi.fn>;
const deleteTheme = themeApi.deleteTheme as ReturnType<typeof vi.fn>;
const listRichTextCustomStyles =
  themeApi.listRichTextCustomStyles as ReturnType<typeof vi.fn>;

const THEMES = [
  { name: "perc-default", cssFilePath: "perc-default/perc.css" },
  { name: "perc-alt" },
];

function renderPanel(
  overrides: Partial<React.ComponentProps<typeof ThemeManagementPanel>> = {},
) {
  const onClose = vi.fn();
  const onThemesChanged = vi.fn();
  const onThemeDeleted = vi.fn();
  render(
    <ThemeManagementPanel
      selectedTheme="perc-default"
      onThemesChanged={onThemesChanged}
      onThemeDeleted={onThemeDeleted}
      onClose={onClose}
      {...overrides}
    />,
  );
  return { onClose, onThemesChanged, onThemeDeleted };
}

describe("ThemeManagementPanel (#9822)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    vi.clearAllMocks();
    listThemes.mockReset().mockResolvedValue(THEMES);
    listRichTextCustomStyles.mockReset().mockResolvedValue([
      { className: "perc-body-text-1", classLabel: "Body text 1" },
    ]);
    loadThemeCss.mockReset().mockResolvedValue({
      theme: "perc-default",
      css: "body { color: red; }",
    });
    createTheme.mockReset().mockResolvedValue({ name: "qa-new" });
    deleteTheme.mockReset().mockResolvedValue(undefined);
  });

  it("lists themes, marks the selected theme, and lists custom rich-text styles", async () => {
    const { onThemesChanged } = renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-row-0")).toBeTruthy();
    });
    expect(screen.getByTestId("design-theme-name-0").textContent).toBe(
      "perc-default",
    );
    expect(screen.getByTestId("design-theme-current-0")).toBeTruthy();
    expect(screen.getByTestId("design-theme-name-1").textContent).toBe(
      "perc-alt",
    );
    expect(screen.queryByTestId("design-theme-current-1")).toBeNull();
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-custom-style-0").textContent).toContain(
        "Body text 1",
      );
    });
    expect(screen.getByTestId("design-theme-custom-style-0").textContent).toContain(
      "perc-body-text-1",
    );
    expect(listThemes).toHaveBeenCalledTimes(1);
    expect(listRichTextCustomStyles).toHaveBeenCalledTimes(1);
    expect(onThemesChanged).toHaveBeenCalledWith(THEMES);
  });

  it("views a theme's CSS read-only and closes the viewer", async () => {
    renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-view-css-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-theme-view-css-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-css-view")).toBeTruthy();
    });
    expect(loadThemeCss).toHaveBeenCalledWith("perc-default");
    expect(screen.getByTestId("design-theme-css-view").textContent).toBe(
      "body { color: red; }",
    );
    expect(
      screen.getByTestId("design-theme-css-view-title").textContent,
    ).toContain("perc-default");
    fireEvent.click(screen.getByTestId("design-theme-css-close"));
    expect(screen.queryByTestId("design-theme-css-view-section")).toBeNull();
  });

  it("shows an empty note for a blank theme CSS and an error when the load fails", async () => {
    loadThemeCss.mockResolvedValueOnce({ theme: "perc-default", css: "" });
    renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-view-css-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-theme-view-css-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-css-empty")).toBeTruthy();
    });

    loadThemeCss.mockRejectedValueOnce(new Error("boom"));
    fireEvent.click(screen.getByTestId("design-theme-view-css-1"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-css-error").textContent).toContain(
        "Could not load theme CSS",
      );
    });
  });

  it("rejects invalid, blank, and duplicate theme names client-side", async () => {
    renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-row-0")).toBeTruthy();
    });
    const submit = screen.getByTestId("design-theme-create-submit");
    const nameInput = screen.getByTestId("design-theme-create-name");

    fireEvent.click(submit);
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-create-error").textContent).toContain(
        "Theme name is required",
      );
    });

    fireEvent.change(nameInput, { target: { value: "bad/name" } });
    fireEvent.click(submit);
    await waitFor(() => {
      expect(
        screen.getByTestId("design-theme-create-error").textContent,
      ).toContain("Theme name cannot contain");
    });

    fireEvent.change(nameInput, { target: { value: ".." } });
    fireEvent.click(submit);
    await waitFor(() => {
      expect(
        screen.getByTestId("design-theme-create-error").textContent,
      ).toContain("Theme name cannot contain");
    });

    fireEvent.change(nameInput, { target: { value: "perc-alt" } });
    fireEvent.click(submit);
    await waitFor(() => {
      expect(
        screen.getByTestId("design-theme-create-error").textContent,
      ).toContain("already exists");
    });

    // Case-insensitive collision (Windows / default macOS volumes treat
    // PERC-ALT and perc-alt as the same folder).
    fireEvent.change(nameInput, { target: { value: "PERC-ALT" } });
    fireEvent.click(submit);
    await waitFor(() => {
      expect(
        screen.getByTestId("design-theme-create-error").textContent,
      ).toContain("already exists");
    });
    expect(createTheme).not.toHaveBeenCalled();
  });

  it("reports busy while a create/delete is pending or the delete confirmation is open", async () => {
    let resolveCreate: ((value: unknown) => void) | undefined;
    createTheme.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCreate = resolve;
      }),
    );
    const onBusyChange = vi.fn();
    renderPanel({ onBusyChange });
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-create-name")).toBeTruthy();
    });
    await waitFor(() => {
      expect(onBusyChange).toHaveBeenLastCalledWith(false);
    });

    fireEvent.change(screen.getByTestId("design-theme-create-name"), {
      target: { value: "qa-new" },
    });
    fireEvent.click(screen.getByTestId("design-theme-create-submit"));
    await waitFor(() => {
      expect(onBusyChange).toHaveBeenLastCalledWith(true);
    });
    await act(async () => {
      resolveCreate?.({ name: "qa-new" });
    });
    await waitFor(() => {
      expect(onBusyChange).toHaveBeenLastCalledWith(false);
    });

    fireEvent.click(screen.getByTestId("design-theme-delete-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-delete")).toBeTruthy();
    });
    expect(onBusyChange).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByTestId("design-theme-delete-cancel"));
    await waitFor(() => {
      expect(onBusyChange).toHaveBeenLastCalledWith(false);
    });
  });

  it("creates a theme from the default theme and refreshes the list", async () => {
    listThemes
      .mockReset()
      .mockResolvedValueOnce(THEMES)
      .mockResolvedValueOnce([...THEMES, { name: "qa-new" }]);
    const { onThemesChanged } = renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-create-name")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-theme-create-name"), {
      target: { value: "qa-new" },
    });
    fireEvent.click(screen.getByTestId("design-theme-create-submit"));
    await waitFor(() => {
      expect(createTheme).toHaveBeenCalledWith("qa-new", undefined);
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-name-2").textContent).toBe(
        "qa-new",
      );
    });
    expect(screen.getByTestId("design-theme-panel-notice").textContent).toContain(
      "qa-new",
    );
    expect(
      (screen.getByTestId("design-theme-create-name") as HTMLInputElement)
        .value,
    ).toBe("");
    expect(listThemes).toHaveBeenCalledTimes(2);
    expect(onThemesChanged).toHaveBeenLastCalledWith([
      ...THEMES,
      { name: "qa-new" },
    ]);
  });

  it("creates a theme from an existing theme and surfaces create failures", async () => {
    createTheme.mockResolvedValueOnce({ name: "copy-alt" });
    renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-create-source")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-theme-create-name"), {
      target: { value: "copy-alt" },
    });
    fireEvent.change(screen.getByTestId("design-theme-create-source"), {
      target: { value: "perc-alt" },
    });
    fireEvent.click(screen.getByTestId("design-theme-create-submit"));
    await waitFor(() => {
      expect(createTheme).toHaveBeenCalledWith("copy-alt", "perc-alt");
    });

    createTheme.mockRejectedValueOnce(new Error("disk full"));
    fireEvent.change(screen.getByTestId("design-theme-create-name"), {
      target: { value: "broken-theme" },
    });
    fireEvent.change(screen.getByTestId("design-theme-create-source"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("design-theme-create-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-create-error").textContent).toContain(
        "disk full",
      );
    });
  });

  it("deletes a theme only after an in-app confirmation and never calls window.confirm", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    const { onThemeDeleted } = renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-delete-1")).toBeTruthy();
    });

    // Cancel keeps the theme and never deletes.
    fireEvent.click(screen.getByTestId("design-theme-delete-1"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-delete")).toBeTruthy();
    });
    expect(
      screen.getByTestId("design-theme-delete-body").textContent,
    ).toContain("perc-alt");
    fireEvent.click(screen.getByTestId("design-theme-delete-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("design-theme-delete")).toBeNull();
    });
    expect(deleteTheme).not.toHaveBeenCalled();

    // Confirm deletes and refreshes the list.
    fireEvent.click(screen.getByTestId("design-theme-delete-1"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-delete-ok")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-theme-delete-ok"));
    await waitFor(() => {
      expect(deleteTheme).toHaveBeenCalledWith("perc-alt");
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-panel-notice").textContent).toContain(
        "perc-alt",
      );
    });
    expect(onThemeDeleted).toHaveBeenCalledWith("perc-alt");
    expect(listThemes).toHaveBeenCalledTimes(2);
    expect(confirmSpy).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  it("serializes theme mutations: create blocked during delete and delete blocked during create", async () => {
    let resolveDelete: (() => void) | undefined;
    deleteTheme.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveDelete = resolve;
      }),
    );
    renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-delete-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-theme-delete-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-delete-ok")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-theme-delete-ok"));
    await waitFor(() => {
      expect(deleteTheme).toHaveBeenCalledWith("perc-default");
    });

    const nameInput = screen.getByTestId(
      "design-theme-create-name",
    ) as HTMLInputElement;
    const submit = screen.getByTestId(
      "design-theme-create-submit",
    ) as HTMLButtonElement;
    await waitFor(() => {
      expect(nameInput.disabled).toBe(true);
      expect(submit.disabled).toBe(true);
    });
    fireEvent.change(nameInput, { target: { value: "qa-new" } });
    fireEvent.click(submit);
    expect(createTheme).not.toHaveBeenCalled();

    await act(async () => {
      resolveDelete?.();
    });
    await waitFor(() => {
      expect(nameInput.disabled).toBe(false);
    });

    let resolveCreate: ((value: unknown) => void) | undefined;
    createTheme.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCreate = resolve;
      }),
    );
    fireEvent.change(nameInput, { target: { value: "qa-new" } });
    fireEvent.click(submit);
    await waitFor(() => {
      expect(createTheme).toHaveBeenCalledWith("qa-new", undefined);
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-theme-delete-1") as HTMLButtonElement)
          .disabled,
      ).toBe(true);
    });
    await act(async () => {
      resolveCreate?.({ name: "qa-new" });
    });
  });

  it("closes the CSS viewer when its theme is deleted and reports delete failures", async () => {
    renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-view-css-1")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-theme-view-css-1"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-css-view-section")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-theme-delete-1"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-delete-ok")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-theme-delete-ok"));
    await waitFor(() => {
      expect(screen.queryByTestId("design-theme-css-view-section")).toBeNull();
    });

    deleteTheme.mockRejectedValueOnce(new Error("locked theme"));
    fireEvent.click(screen.getByTestId("design-theme-delete-1"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-delete-ok")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-theme-delete-ok"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-delete-error").textContent).toContain(
        "locked theme",
      );
    });
  });

  it("shows load errors with retry for themes and custom rich-text styles", async () => {
    listThemes
      .mockReset()
      .mockRejectedValueOnce(new Error("themes down"))
      .mockResolvedValueOnce(THEMES);
    listRichTextCustomStyles
      .mockReset()
      .mockRejectedValueOnce(new Error("styles down"))
      .mockResolvedValueOnce([
        { className: "perc-box-1", classLabel: "Box 1" },
      ]);
    renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-panel-error").textContent).toContain(
        "themes down",
      );
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("design-theme-custom-styles-error").textContent,
      ).toContain("styles down");
    });
    fireEvent.click(screen.getByTestId("design-theme-panel-retry"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-row-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-theme-custom-styles-retry"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-custom-style-0").textContent).toContain(
        "Box 1",
      );
    });
  });

  it("disables theme creation while the initial catalog is loading (#9895 review)", async () => {
    let resolveInitial:
      | ((value: typeof THEMES) => void)
      | undefined;
    listThemes
      .mockReset()
      .mockReturnValueOnce(
        new Promise<typeof THEMES>((resolve) => {
          resolveInitial = resolve;
        }),
      );
    renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-create-submit")).toBeTruthy();
    });
    const submit = screen.getByTestId(
      "design-theme-create-submit",
    ) as HTMLButtonElement;
    const nameInput = screen.getByTestId(
      "design-theme-create-name",
    ) as HTMLInputElement;
    const sourceSelect = screen.getByTestId(
      "design-theme-create-source",
    ) as HTMLSelectElement;
    await waitFor(() => {
      expect(submit.disabled).toBe(true);
      expect(nameInput.disabled).toBe(true);
      expect(sourceSelect.disabled).toBe(true);
    });
    fireEvent.change(nameInput, { target: { value: "qa-new" } });
    fireEvent.click(submit);
    expect(createTheme).not.toHaveBeenCalled();

    await act(async () => {
      resolveInitial?.(THEMES);
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-row-0")).toBeTruthy();
      expect(submit.disabled).toBe(false);
    });
  });

  it("ignores a superseded catalog response so a newer refresh is not overwritten (#9895 review)", async () => {
    const postDeleteThemes = [
      { name: "perc-default" },
      { name: "qa-new" },
    ];
    let resolveStale:
      | ((value: typeof THEMES) => void)
      | undefined;
    listThemes
      .mockReset()
      .mockResolvedValueOnce(THEMES)
      // Post-create refresh fails, surfacing the Retry button.
      .mockRejectedValueOnce(new Error("themes down"))
      // Retry load stays pending (the slow, soon-to-be-stale response).
      .mockReturnValueOnce(
        new Promise<typeof THEMES>((resolve) => {
          resolveStale = resolve;
        }),
      )
      // Post-delete refresh finishes first and must win.
      .mockResolvedValueOnce(postDeleteThemes);
    const { onThemesChanged } = renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-row-0")).toBeTruthy();
    });

    // Create qa-new; its refresh fails so Retry becomes available.
    fireEvent.change(screen.getByTestId("design-theme-create-name"), {
      target: { value: "qa-new" },
    });
    fireEvent.click(screen.getByTestId("design-theme-create-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-panel-retry")).toBeTruthy();
    });

    // Start the slow retry load, then delete perc-alt while it is pending;
    // the post-delete refresh is the newer catalog response.
    fireEvent.click(screen.getByTestId("design-theme-panel-retry"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-delete-1")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-theme-delete-1"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-delete-ok")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-theme-delete-ok"));
    await waitFor(() => {
      expect(deleteTheme).toHaveBeenCalledWith("perc-alt");
      expect(screen.getByTestId("design-theme-name-1").textContent).toBe(
        "qa-new",
      );
    });
    expect(onThemesChanged).toHaveBeenLastCalledWith(postDeleteThemes);

    // The stale retry response resolving late must not resurrect perc-alt
    // or overwrite the editor catalog with the older rows.
    await act(async () => {
      resolveStale?.(THEMES);
    });
    expect(screen.getByTestId("design-theme-name-0").textContent).toBe(
      "perc-default",
    );
    expect(screen.getByTestId("design-theme-name-1").textContent).toBe(
      "qa-new",
    );
    expect(screen.queryByTestId("design-theme-row-2")).toBeNull();
    expect(onThemesChanged).toHaveBeenLastCalledWith(postDeleteThemes);
  });

  it("clears the creation source when the selected source theme is deleted (#9895 review)", async () => {
    listThemes
      .mockReset()
      .mockResolvedValueOnce(THEMES)
      .mockResolvedValueOnce([{ name: "perc-default" }])
      .mockResolvedValueOnce([
        { name: "perc-default" },
        { name: "after-delete" },
      ]);
    renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-row-1")).toBeTruthy();
    });
    const sourceSelect = screen.getByTestId(
      "design-theme-create-source",
    ) as HTMLSelectElement;
    fireEvent.change(sourceSelect, { target: { value: "perc-alt" } });
    expect(sourceSelect.value).toBe("perc-alt");

    fireEvent.click(screen.getByTestId("design-theme-delete-1"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-delete-ok")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-theme-delete-ok"));
    await waitFor(() => {
      expect(deleteTheme).toHaveBeenCalledWith("perc-alt");
      expect(sourceSelect.value).toBe("");
    });
    expect(sourceSelect.querySelector('option[value="perc-alt"]')).toBeNull();

    // Creating now sends no source instead of the deleted theme name.
    fireEvent.change(screen.getByTestId("design-theme-create-name"), {
      target: { value: "after-delete" },
    });
    fireEvent.click(screen.getByTestId("design-theme-create-submit"));
    await waitFor(() => {
      expect(createTheme).toHaveBeenCalledWith("after-delete", undefined);
    });
  });

  it("closes via the close button and disables mutations when disabled", async () => {
    const { onClose } = renderPanel({ disabled: true });
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-row-0")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("design-theme-create-submit") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("design-theme-delete-0") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.click(screen.getByTestId("design-theme-panel-close"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
