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

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SessionRedirectError } from "../../../main/ts/api/client";
import * as searchesApi from "../../../main/ts/api/developer/searchesApi";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { SearchRenameSection } from "../../../main/ts/developer/SearchRenameSection";

vi.mock("../../../main/ts/api/developer/searchesApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/searchesApi")
  >();
  return {
    ...actual,
    renameSearch: vi.fn(),
  };
});

const renameSearch = searchesApi.renameSearch as ReturnType<typeof vi.fn>;

type I18NWindow = { I18N?: { message: (key: string) => string } };
const originalI18N = (window as unknown as I18NWindow).I18N;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

type SectionProps = React.ComponentProps<typeof SearchRenameSection>;

function renderSection(overrides?: Partial<SectionProps>) {
  const props: SectionProps = {
    name: "NightlyQA",
    detailName: "NightlyQA",
    inflight: { current: false },
    onRenamedSuccess: vi.fn(),
    ...overrides,
  };
  const result = render(<SearchRenameSection {...props} />);
  return { ...result, props };
}

function input(): HTMLInputElement {
  return screen.getByTestId("developer-sr-rename-name") as HTMLInputElement;
}

describe("SearchRenameSection", () => {
  beforeEach(() => {
    (window as unknown as I18NWindow).I18N = { message: (key: string) => key };
    renameSearch.mockReset();
  });

  afterEach(() => {
    (window as unknown as I18NWindow).I18N = originalI18N;
  });

  it.each([
    { name: "NightlyQA", detailName: "NightlyQA", packaged: true },
    { name: "Default_Search", detailName: "Default_Search", packaged: false },
    { name: "RC_Search", detailName: "", packaged: false },
    { name: "default_search", detailName: "", packaged: false },
    { name: "", detailName: "  RC_Search  ", packaged: false },
  ])(
    "withholds the rename form for packaged searches (name=$name, detail=$detailName, packaged=$packaged)",
    (overrides) => {
      const onRenamedSuccess = vi.fn();
      renderSection({ ...overrides, onRenamedSuccess });
      const notice = screen.getByTestId("developer-sr-rename-unavailable");
      expect(notice.textContent).toBe(DEV_MSG.SR_RENAME_PACKAGED);
      expect(screen.queryByTestId("developer-sr-rename-name")).toBeNull();
      expect(screen.queryByTestId("developer-sr-rename-save")).toBeNull();
      expect(renameSearch).not.toHaveBeenCalled();
      expect(onRenamedSuccess).not.toHaveBeenCalled();
    },
  );

  it("renders title/hint and the trimmed current name", () => {
    renderSection({ name: "  FallbackSearch  ", detailName: "" });
    expect(screen.getByTestId("developer-sr-rename")).toBeTruthy();
    expect(screen.getByText(DEV_MSG.SR_RENAME_TITLE)).toBeTruthy();
    expect(screen.getByText(DEV_MSG.SR_RENAME_HINT)).toBeTruthy();
    expect(input().value).toBe("FallbackSearch");
    expect(input().getAttribute("aria-label")).toBe(DEV_MSG.SR_RENAME_TITLE);
    expect(screen.getByTestId("developer-sr-rename-save")).toBeDisabled();
    expect(screen.getByTestId("developer-sr-rename-save").textContent).toBe(
      DEV_MSG.SR_RENAME_SAVE,
    );
    expect(screen.getByTestId("developer-sr-rename-cancel").textContent).toBe(
      DEV_MSG.SR_CANCEL,
    );
    expect(screen.queryByTestId("developer-sr-rename-error")).toBeNull();
    expect(screen.queryByTestId("developer-sr-rename-notice")).toBeNull();
  });

  it("prefers detailName over name", () => {
    renderSection({ name: "CatalogSearch", detailName: "  DetailSearch  " });
    expect(input().value).toBe("DetailSearch");
  });

  it("gates save on legal changed non-packaged names", () => {
    renderSection();
    const save = () => screen.getByTestId("developer-sr-rename-save");

    for (const invalid of [
      "",
      "   ",
      "NightlyQA",
      "  NightlyQA  ",
      "Bad Name",
      "Bad*Name",
      "bad%name",
      "bad/name",
      "bad\\name",
      "bad..name",
      "Default_Search",
      "RC_Search",
      "x".repeat(129),
    ]) {
      fireEvent.change(input(), { target: { value: invalid } });
      expect(save()).toBeDisabled();
    }

    fireEvent.change(input(), { target: { value: "RenamedSearch" } });
    expect(save()).not.toBeDisabled();

    // A case-only change still counts as a rename.
    fireEvent.change(input(), { target: { value: "nightlyqa" } });
    expect(save()).not.toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-sr-rename-cancel"));
    expect(input().value).toBe("NightlyQA");
    expect(save()).toBeDisabled();
    expect(renameSearch).not.toHaveBeenCalled();
  });

  it("renames with the trimmed draft and reports the renamed search", async () => {
    renameSearch.mockResolvedValueOnce({ name: "  RenamedSearch  ", label: "Renamed" });
    const onRenamedSuccess = vi.fn();
    renderSection({ onRenamedSuccess });
    fireEvent.change(input(), { target: { value: "  RenamedSearch  " } });
    fireEvent.click(screen.getByTestId("developer-sr-rename-save"));

    await waitFor(() => {
      expect(renameSearch).toHaveBeenCalledWith("NightlyQA", { name: "RenamedSearch" });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-rename-notice").textContent).toBe(
        DEV_MSG.SR_RENAMED,
      );
    });
    expect(screen.getByTestId("developer-sr-rename-notice").getAttribute("role")).toBe(
      "status",
    );
    expect(
      screen.getByTestId("developer-sr-rename-notice").getAttribute("aria-live"),
    ).toBe("polite");
    expect(onRenamedSuccess).toHaveBeenCalledWith(
      "NightlyQA",
      expect.objectContaining({ name: "RenamedSearch", label: "Renamed" }),
    );
    expect(input().value).toBe("RenamedSearch");
  });

  it("falls back to the next name when the server response omits the name", async () => {
    renameSearch.mockResolvedValueOnce({});
    const onRenamedSuccess = vi.fn();
    renderSection({ onRenamedSuccess });
    fireEvent.change(input(), { target: { value: "RenamedSearch" } });
    fireEvent.click(screen.getByTestId("developer-sr-rename-save"));
    await waitFor(() => {
      expect(onRenamedSuccess).toHaveBeenCalledWith(
        "NightlyQA",
        expect.objectContaining({ name: "RenamedSearch" }),
      );
    });
    expect(input().value).toBe("RenamedSearch");
  });

  it("disables controls while renaming and ignores duplicate submits", async () => {
    const pending = deferred<{ name?: string }>();
    renameSearch.mockReturnValueOnce(pending.promise);
    const inflight = { current: false };
    const onRenamedSuccess = vi.fn();
    renderSection({ inflight, onRenamedSuccess });
    fireEvent.change(input(), { target: { value: "RenamedSearch" } });
    fireEvent.click(screen.getByTestId("developer-sr-rename-save"));

    expect(inflight.current).toBe(true);
    expect(input()).toBeDisabled();
    expect(screen.getByTestId("developer-sr-rename-save")).toBeDisabled();
    expect(screen.getByTestId("developer-sr-rename-save").textContent).toBe(
      DEV_MSG.SR_RENAME_BUSY,
    );
    expect(screen.getByTestId("developer-sr-rename-cancel")).toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-sr-rename-save"));
    fireEvent.click(screen.getByTestId("developer-sr-rename-cancel"));
    expect(renameSearch).toHaveBeenCalledTimes(1);
    expect(input().value).toBe("RenamedSearch");

    pending.resolve({ name: "RenamedSearch" });
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-rename-notice")).toBeTruthy();
    });
    expect(inflight.current).toBe(false);
    expect(input()).not.toBeDisabled();
    expect(screen.getByTestId("developer-sr-rename-cancel")).not.toBeDisabled();
    expect(screen.getByTestId("developer-sr-rename-save").textContent).toBe(
      DEV_MSG.SR_RENAME_SAVE,
    );
    expect(onRenamedSuccess).toHaveBeenCalledTimes(1);
  });

  it("does not start a rename while the parent inflight flag is held", () => {
    const inflight = { current: true };
    renderSection({ inflight });
    fireEvent.change(input(), { target: { value: "RenamedSearch" } });
    expect(screen.getByTestId("developer-sr-rename-save")).not.toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-sr-rename-save"));
    expect(renameSearch).not.toHaveBeenCalled();
    expect(inflight.current).toBe(true);
  });

  it.each([
    [
      { status: 409, statusText: "Conflict", body: { message: "Search already exists: RenamedSearch" } },
      DEV_MSG.SR_DUPLICATE,
    ],
    [{ status: 400, statusText: "Bad Request", body: null }, DEV_MSG.SR_INVALID_NAME],
    [{ status: 403, statusText: "Forbidden", body: null }, DEV_MSG.SR_FORBIDDEN],
    [{ status: 404, statusText: "Not Found", body: null }, DEV_MSG.SR_NOT_FOUND],
    [{ status: 500, statusText: "Internal Server Error", body: null }, DEV_MSG.SR_RENAME_ERROR],
    [new Error("network down"), DEV_MSG.SR_RENAME_ERROR],
    ["boom", DEV_MSG.SR_RENAME_ERROR],
  ])("maps rename failure %# without claiming success", async (error, expected) => {
    renameSearch.mockRejectedValueOnce(error);
    const inflight = { current: false };
    const onRenamedSuccess = vi.fn();
    renderSection({ inflight, onRenamedSuccess });
    fireEvent.change(input(), { target: { value: "RenamedSearch" } });
    fireEvent.click(screen.getByTestId("developer-sr-rename-save"));

    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-rename-error")).toBeTruthy();
    });
    const alert = screen.getByTestId("developer-sr-rename-error");
    expect(alert.textContent).toContain(expected);
    expect(alert.getAttribute("role")).toBe("alert");
    expect(screen.queryByTestId("developer-sr-rename-notice")).toBeNull();
    expect(onRenamedSuccess).not.toHaveBeenCalled();
    expect(inflight.current).toBe(false);
    expect(input()).not.toBeDisabled();
    expect(screen.getByTestId("developer-sr-rename-save").textContent).toBe(
      DEV_MSG.SR_RENAME_SAVE,
    );
  });

  it("surfaces the session redirect message when the session expires", async () => {
    renameSearch.mockRejectedValueOnce(new SessionRedirectError());
    renderSection();
    fireEvent.change(input(), { target: { value: "RenamedSearch" } });
    fireEvent.click(screen.getByTestId("developer-sr-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-rename-error").textContent).toContain(
        DEV_MSG.SESSION_REDIRECT,
      );
    });
  });

  it("clears error and notice when the draft changes", async () => {
    renameSearch.mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: null });
    renderSection();
    fireEvent.change(input(), { target: { value: "RenamedSearch" } });
    fireEvent.click(screen.getByTestId("developer-sr-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-rename-error")).toBeTruthy();
    });

    fireEvent.change(input(), { target: { value: "RenamedSearch2" } });
    expect(screen.queryByTestId("developer-sr-rename-error")).toBeNull();

    renameSearch.mockResolvedValueOnce({ name: "RenamedSearch2" });
    fireEvent.click(screen.getByTestId("developer-sr-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-rename-notice")).toBeTruthy();
    });

    fireEvent.change(input(), { target: { value: "RenamedSearch3" } });
    expect(screen.queryByTestId("developer-sr-rename-notice")).toBeNull();
  });

  it("discards the draft and clears messages when cancelToken increments", async () => {
    renameSearch.mockRejectedValueOnce({ status: 400, statusText: "Bad Request", body: null });
    const { rerender, props } = renderSection();
    fireEvent.change(input(), { target: { value: "RenamedSearch" } });
    fireEvent.click(screen.getByTestId("developer-sr-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-rename-error")).toBeTruthy();
    });

    rerender(<SearchRenameSection {...props} cancelToken={1} />);
    await waitFor(() => {
      expect(screen.queryByTestId("developer-sr-rename-error")).toBeNull();
    });
    expect(input().value).toBe("NightlyQA");
    expect(screen.queryByTestId("developer-sr-rename-notice")).toBeNull();
    expect(screen.getByTestId("developer-sr-rename-save")).toBeDisabled();
  });

  it("resets the draft on prop name updates and clears messages", async () => {
    renameSearch.mockRejectedValueOnce({ status: 404, statusText: "Not Found", body: null });
    const { rerender, props } = renderSection();
    fireEvent.change(input(), { target: { value: "DraftSearch" } });
    fireEvent.click(screen.getByTestId("developer-sr-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-rename-error")).toBeTruthy();
    });

    rerender(
      <SearchRenameSection
        {...props}
        name="UpdatedSearch"
        detailName="UpdatedSearch"
      />,
    );
    expect(input().value).toBe("UpdatedSearch");
    expect(screen.queryByTestId("developer-sr-rename-error")).toBeNull();

    renameSearch.mockResolvedValueOnce({ name: "UpdatedSearch2" });
    fireEvent.change(input(), { target: { value: "UpdatedSearch2" } });
    fireEvent.click(screen.getByTestId("developer-sr-rename-save"));
    await waitFor(() => {
      expect(renameSearch).toHaveBeenLastCalledWith("UpdatedSearch", {
        name: "UpdatedSearch2",
      });
    });
  });

  it("keeps the success notice when the parent reselects under the renamed name", async () => {
    renameSearch.mockResolvedValueOnce({ name: "RenamedSearch" });
    const { rerender, props } = renderSection();
    fireEvent.change(input(), { target: { value: "RenamedSearch" } });
    fireEvent.click(screen.getByTestId("developer-sr-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-rename-notice")).toBeTruthy();
    });

    rerender(
      <SearchRenameSection
        {...props}
        name="RenamedSearch"
        detailName="RenamedSearch"
      />,
    );
    expect(input().value).toBe("RenamedSearch");
    expect(screen.getByTestId("developer-sr-rename-notice").textContent).toBe(
      DEV_MSG.SR_RENAMED,
    );
    expect(renameSearch).toHaveBeenCalledTimes(1);

    rerender(
      <SearchRenameSection
        {...props}
        name="AnotherSearch"
        detailName="AnotherSearch"
      />,
    );
    expect(input().value).toBe("AnotherSearch");
    expect(screen.queryByTestId("developer-sr-rename-notice")).toBeNull();
  });
});
