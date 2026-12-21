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
import * as localesApi from "../../../main/ts/api/developer/localesApi";
import type { LocaleDetail } from "../../../main/ts/api/developer/types";
import { LocaleFallbackChainSection } from "../../../main/ts/developer/LocaleFallbackChainSection";
import { LOC_FALLBACK_MSG } from "../../../main/ts/developer/localeFallbackChainMessages";

vi.mock("../../../main/ts/api/developer/localesApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/localesApi")>();
  return {
    ...actual,
    updateLocale: vi.fn(),
  };
});

const updateLocale = localesApi.updateLocale as unknown as ReturnType<typeof vi.fn>;

const BASELINE: LocaleDetail = {
  id: 1,
  languageString: "de-de",
  label: "German",
  description: "Standard German",
  status: "active",
  baseLocale: false,
  hasFormatProfile: true,
  format: {
    languageString: "de-de",
    calendar: "gregory",
    fallbackChain: ["en-us", "es"],
  },
};

function renderSection(opts?: {
  languageString?: string;
  initialChain?: string[];
  detail?: LocaleDetail;
}) {
  const detail = opts?.detail ?? BASELINE;
  return render(
    <LocaleFallbackChainSection
      languageString={opts?.languageString ?? "de-de"}
      initialChain={opts?.initialChain ?? ["en-us", "es"]}
      detail={detail}
    />,
  );
}

function editorCodes(): string[] {
  const editor = screen.getByTestId("developer-loc-set-fallback-editor");
  return Array.from(editor.querySelectorAll("ol li span")).map(
    (el) => el.textContent ?? "",
  );
}

describe("LocaleFallbackChainSection", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    updateLocale.mockReset();
  });

  it("renders the stored chain in order, the empty state, and invalid-locale errors", () => {
    const first = renderSection();
    const stored = screen.getByTestId("developer-loc-set-fallback-text");
    expect(stored.getAttribute("data-loc-fallback")).toBe("en-us,es");
    expect(Array.from(stored.querySelectorAll("li")).map((li) => li.textContent)).toEqual([
      "en-us",
      "es",
    ]);
    expect(screen.getByTestId("developer-loc-set-fallback-edit")).toBeTruthy();
    first.unmount();

    const second = renderSection({ initialChain: [] });
    const empty = screen.getByTestId("developer-loc-set-fallback-text");
    expect(empty.getAttribute("data-loc-fallback")).toBe("");
    expect(empty.textContent).toBe(LOC_FALLBACK_MSG.EMPTY);
    second.unmount();

    renderSection({ languageString: "  " });
    expect(screen.getByTestId("developer-loc-set-fallback-error").textContent).toBe(
      LOC_FALLBACK_MSG.ERROR,
    );
    expect(screen.queryByTestId("developer-loc-set-fallback-edit")).toBeNull();
  });

  it("validates entries, adds normalized codes, reorders, removes, and Cancel discards", () => {
    renderSection();
    fireEvent.click(screen.getByTestId("developer-loc-set-fallback-edit"));
    const input = screen.getByTestId(
      "developer-loc-set-fallback-input",
    ) as HTMLInputElement;
    const add = screen.getByTestId("developer-loc-set-fallback-add");

    fireEvent.change(input, { target: { value: "bad!!" } });
    fireEvent.click(add);
    expect(screen.getByTestId("developer-loc-set-fallback-error").textContent).toBe(
      LOC_FALLBACK_MSG.INVALID,
    );

    fireEvent.change(input, { target: { value: "de-de" } });
    fireEvent.click(add);
    expect(screen.getByTestId("developer-loc-set-fallback-error").textContent).toBe(
      LOC_FALLBACK_MSG.INVALID,
    );

    fireEvent.change(input, { target: { value: "EN_us" } });
    fireEvent.click(add);
    expect(input.value).toBe("");
    expect(screen.queryByTestId("developer-loc-set-fallback-error")).toBeNull();
    expect(editorCodes()).toEqual(["en-us", "es"]);

    fireEvent.change(input, { target: { value: "fr-fr" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(input.value).toBe("");
    expect(editorCodes()).toEqual(["en-us", "es", "fr-fr"]);

    expect(screen.getByTestId("developer-loc-set-fallback-up-0")).toBeDisabled();
    expect(screen.getByTestId("developer-loc-set-fallback-down-2")).toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-loc-set-fallback-up-1"));
    expect(editorCodes()).toEqual(["es", "en-us", "fr-fr"]);
    fireEvent.click(screen.getByTestId("developer-loc-set-fallback-down-0"));
    expect(editorCodes()).toEqual(["en-us", "es", "fr-fr"]);
    fireEvent.click(screen.getByTestId("developer-loc-set-fallback-remove-1"));
    expect(editorCodes()).toEqual(["en-us", "fr-fr"]);

    fireEvent.click(screen.getByTestId("developer-loc-set-fallback-cancel"));
    expect(screen.queryByTestId("developer-loc-set-fallback-editor")).toBeNull();
    expect(
      screen.getByTestId("developer-loc-set-fallback-text").getAttribute("data-loc-fallback"),
    ).toBe("en-us,es");
    expect(updateLocale).not.toHaveBeenCalled();
  });

  it("treats an unchanged draft save as a no-op and closes the editor", () => {
    renderSection();
    fireEvent.click(screen.getByTestId("developer-loc-set-fallback-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-fallback-save"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-loc-set-fallback-editor")).toBeNull();
    expect(
      screen.getByTestId("developer-loc-set-fallback-text").getAttribute("data-loc-fallback"),
    ).toBe("en-us,es");
  });

  it("saves a new chain with a chain-only PUT and shows the saved notice", async () => {
    updateLocale.mockResolvedValue({
      ...BASELINE,
      format: { ...BASELINE.format, fallbackChain: ["en-us", "es", "fr-fr"] },
    });
    renderSection();
    fireEvent.click(screen.getByTestId("developer-loc-set-fallback-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-fallback-input"), {
      target: { value: "fr-fr" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-fallback-add"));
    fireEvent.click(screen.getByTestId("developer-loc-set-fallback-save"));

    await waitFor(() => {
      expect(updateLocale).toHaveBeenCalledWith("de-de", {
        format: { fallbackChain: ["en-us", "es", "fr-fr"] },
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-fallback-notice").textContent).toBe(
        LOC_FALLBACK_MSG.SAVED,
      );
    });
    expect(screen.queryByTestId("developer-loc-set-fallback-editor")).toBeNull();
    expect(
      screen.getByTestId("developer-loc-set-fallback-text").getAttribute("data-loc-fallback"),
    ).toBe("en-us,es,fr-fr");
  });

  it("clears the chain with blank-only wire encoding and shows the cleared notice", async () => {
    updateLocale.mockResolvedValue({
      ...BASELINE,
      format: { ...BASELINE.format, fallbackChain: undefined },
    });
    renderSection();
    fireEvent.click(screen.getByTestId("developer-loc-set-fallback-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-fallback-remove-1"));
    fireEvent.click(screen.getByTestId("developer-loc-set-fallback-remove-0"));
    fireEvent.click(screen.getByTestId("developer-loc-set-fallback-save"));

    await waitFor(() => {
      expect(updateLocale).toHaveBeenCalledWith("de-de", {
        format: { fallbackChain: [""] },
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-fallback-notice").textContent).toBe(
        LOC_FALLBACK_MSG.CLEARED,
      );
    });
    const display = screen.getByTestId("developer-loc-set-fallback-text");
    expect(display.getAttribute("data-loc-fallback")).toBe("");
    expect(display.textContent).toBe(LOC_FALLBACK_MSG.EMPTY);
  });

  it("maps 400/403/409 and generic save failures to dedicated messages and keeps the chain", async () => {
    const cases: Array<[unknown, string]> = [
      [{ status: 400, statusText: "Bad Request", body: null }, LOC_FALLBACK_MSG.INVALID],
      [{ status: 403, statusText: "Forbidden", body: null }, LOC_FALLBACK_MSG.FORBIDDEN],
      [{ status: 409, statusText: "Conflict", body: null }, LOC_FALLBACK_MSG.CONFLICT],
      [new Error("boom"), LOC_FALLBACK_MSG.ERROR],
    ];
    for (const [err, expected] of cases) {
      updateLocale.mockReset();
      updateLocale.mockRejectedValueOnce(err);
      const view = renderSection();
      fireEvent.click(screen.getByTestId("developer-loc-set-fallback-edit"));
      fireEvent.change(screen.getByTestId("developer-loc-set-fallback-input"), {
        target: { value: "fr-fr" },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-fallback-add"));
      fireEvent.click(screen.getByTestId("developer-loc-set-fallback-save"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-loc-set-fallback-error").textContent).toContain(
          expected,
        );
      });
      expect(
        screen
          .getByTestId("developer-loc-set-fallback-text")
          .getAttribute("data-loc-fallback"),
      ).toBe("en-us,es");
      expect(screen.queryByTestId("developer-loc-set-fallback-notice")).toBeNull();
      view.unmount();
    }
  });

  it("rejects a mismatched save echo without changing the stored chain", async () => {
    updateLocale.mockResolvedValue({
      ...BASELINE,
      label: "Renamed",
      format: { ...BASELINE.format, fallbackChain: ["fr-fr"] },
    });
    renderSection();
    fireEvent.click(screen.getByTestId("developer-loc-set-fallback-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-fallback-input"), {
      target: { value: "fr-fr" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-fallback-add"));
    fireEvent.click(screen.getByTestId("developer-loc-set-fallback-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-fallback-error").textContent).toContain(
        LOC_FALLBACK_MSG.ERROR,
      );
    });
    expect(screen.queryByTestId("developer-loc-set-fallback-notice")).toBeNull();
    expect(
      screen.getByTestId("developer-loc-set-fallback-text").getAttribute("data-loc-fallback"),
    ).toBe("en-us,es");
    expect(screen.getByTestId("developer-loc-set-fallback-editor")).toBeTruthy();
  });

  it("disables controls and ignores a second save while a save is in flight", async () => {
    let resolveSave!: (value: LocaleDetail) => void;
    const pending = new Promise<LocaleDetail>((resolve) => {
      resolveSave = resolve;
    });
    updateLocale.mockReturnValueOnce(pending);
    renderSection();
    fireEvent.click(screen.getByTestId("developer-loc-set-fallback-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-fallback-input"), {
      target: { value: "fr-fr" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-fallback-add"));
    const save = screen.getByTestId("developer-loc-set-fallback-save");
    fireEvent.click(save);
    fireEvent.click(save);
    await waitFor(() => {
      expect(updateLocale).toHaveBeenCalledTimes(1);
    });
    expect(save).toBeDisabled();
    expect(screen.getByTestId("developer-loc-set-fallback-cancel")).toBeDisabled();
    expect(screen.getByTestId("developer-loc-set-fallback-add")).toBeDisabled();
    expect(screen.getByTestId("developer-loc-set-fallback-input")).toBeDisabled();

    await act(async () => {
      resolveSave({
        ...BASELINE,
        format: { ...BASELINE.format, fallbackChain: ["en-us", "es", "fr-fr"] },
      });
      await pending;
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-fallback-notice").textContent).toBe(
        LOC_FALLBACK_MSG.SAVED,
      );
    });
    expect(updateLocale).toHaveBeenCalledTimes(1);
  });
});
