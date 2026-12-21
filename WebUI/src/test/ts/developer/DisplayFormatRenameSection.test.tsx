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
import * as displayFormatsApi from "../../../main/ts/api/developer/displayFormatsApi";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { DisplayFormatRenameSection } from "../../../main/ts/developer/DisplayFormatRenameSection";

vi.mock("../../../main/ts/api/developer/displayFormatsApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/displayFormatsApi")
  >();
  return {
    ...actual,
    renameDisplayFormat: vi.fn(),
  };
});

const renameDisplayFormat = displayFormatsApi.renameDisplayFormat as ReturnType<
  typeof vi.fn
>;

type I18NWindow = { I18N?: { message: (key: string) => string } };
const originalI18N = (window as unknown as I18NWindow).I18N;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

type SectionProps = React.ComponentProps<typeof DisplayFormatRenameSection>;

function renderSection(overrides?: Partial<SectionProps>) {
  const props: SectionProps = {
    name: "MyFmt",
    detailName: "MyFmt",
    inflight: { current: false },
    onRenamedSuccess: vi.fn(),
    ...overrides,
  };
  const result = render(<DisplayFormatRenameSection {...props} />);
  return { ...result, props };
}

function input(): HTMLInputElement {
  return screen.getByTestId("developer-df-rename-name") as HTMLInputElement;
}

describe("DisplayFormatRenameSection", () => {
  beforeEach(() => {
    (window as unknown as I18NWindow).I18N = { message: (key: string) => key };
    renameDisplayFormat.mockReset();
  });

  afterEach(() => {
    (window as unknown as I18NWindow).I18N = originalI18N;
  });

  it("shows the packaged unavailable message instead of the rename form", () => {
    const onRenamedSuccess = vi.fn();
    renderSection({ packaged: true, onRenamedSuccess });
    const notice = screen.getByTestId("developer-df-rename-unavailable");
    expect(notice.textContent).toBe(DEV_MSG.DF_RENAME_PACKAGED);
    expect(screen.queryByTestId("developer-df-rename-name")).toBeNull();
    expect(screen.queryByTestId("developer-df-rename-save")).toBeNull();
    expect(screen.queryByTestId("developer-df-rename-cancel")).toBeNull();
    expect(renameDisplayFormat).not.toHaveBeenCalled();
    expect(onRenamedSuccess).not.toHaveBeenCalled();
  });

  it("renders title/hint and the normalized current name", () => {
    renderSection({ name: "  FallbackName  ", detailName: "" });
    expect(screen.getByTestId("developer-df-rename")).toBeTruthy();
    expect(screen.getByText(DEV_MSG.DF_RENAME_TITLE)).toBeTruthy();
    expect(screen.getByText(DEV_MSG.DF_RENAME_HINT)).toBeTruthy();
    expect(screen.getByLabelText(DEV_MSG.DF_RENAME_TITLE).tagName).toBe("INPUT");
    expect(input().value).toBe("FallbackName");
    expect(input().getAttribute("aria-label")).toBe(DEV_MSG.DF_RENAME_TITLE);
    expect(screen.getByTestId("developer-df-rename-save")).toBeDisabled();
    expect(screen.getByTestId("developer-df-rename-save").textContent).toBe(
      DEV_MSG.DF_RENAME_SAVE,
    );
    expect(screen.getByTestId("developer-df-rename-cancel").textContent).toBe(
      DEV_MSG.DF_CANCEL,
    );
    expect(screen.queryByTestId("developer-df-rename-error")).toBeNull();
    expect(screen.queryByTestId("developer-df-rename-notice")).toBeNull();
  });

  it("prefers detailName over name and trims both", () => {
    renderSection({ name: "CatalogName", detailName: "  DetailName  " });
    expect(input().value).toBe("DetailName");
  });

  it("gates save on legal changed non-packaged names", () => {
    renderSection({ name: "MyFmt", detailName: "MyFmt" });
    const save = () => screen.getByTestId("developer-df-rename-save");

    for (const invalid of [
      "",
      "   ",
      "MyFmt",
      "  MyFmt  ",
      "has space",
      "wild*card",
      "bad%name",
      "bad/name",
      "bad\\name",
      "By_Author",
      "Default",
      "x".repeat(129),
    ]) {
      fireEvent.change(input(), { target: { value: invalid } });
      expect(save()).toBeDisabled();
    }

    fireEvent.change(input(), { target: { value: "RenamedFmt" } });
    expect(save()).not.toBeDisabled();

    // A case-only change still counts as a rename.
    fireEvent.change(input(), { target: { value: "myfmt" } });
    expect(save()).not.toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-df-rename-cancel"));
    expect(input().value).toBe("MyFmt");
    expect(save()).toBeDisabled();
    expect(renameDisplayFormat).not.toHaveBeenCalled();
  });

  it("renames with the normalized draft and reports the renamed format", async () => {
    renameDisplayFormat.mockResolvedValueOnce({ name: "  RenamedFmt  " });
    const onRenamedSuccess = vi.fn();
    renderSection({ onRenamedSuccess });
    fireEvent.change(input(), { target: { value: "  RenamedFmt  " } });
    fireEvent.click(screen.getByTestId("developer-df-rename-save"));

    await waitFor(() => {
      expect(renameDisplayFormat).toHaveBeenCalledWith("MyFmt", "RenamedFmt");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-rename-notice").textContent).toBe(
        DEV_MSG.DF_RENAMED,
      );
    });
    expect(screen.getByTestId("developer-df-rename-notice").getAttribute("role")).toBe(
      "status",
    );
    expect(
      screen.getByTestId("developer-df-rename-notice").getAttribute("aria-live"),
    ).toBe("polite");
    expect(onRenamedSuccess).toHaveBeenCalledWith(
      "MyFmt",
      expect.objectContaining({ name: "RenamedFmt" }),
    );
    expect(input().value).toBe("RenamedFmt");
  });

  it("falls back to detailName/name/internalName/next when the saved name is missing", async () => {
    renameDisplayFormat.mockResolvedValueOnce({ internalName: "InternalFmt" });
    const onRenamedSuccess = vi.fn();
    renderSection({ onRenamedSuccess });
    fireEvent.change(input(), { target: { value: "RenamedFmt" } });
    fireEvent.click(screen.getByTestId("developer-df-rename-save"));
    await waitFor(() => {
      expect(onRenamedSuccess).toHaveBeenCalledWith(
        "MyFmt",
        expect.objectContaining({ name: "InternalFmt" }),
      );
    });
    expect(input().value).toBe("InternalFmt");

    renameDisplayFormat.mockResolvedValueOnce({});
    fireEvent.change(input(), { target: { value: "NextFmt" } });
    fireEvent.click(screen.getByTestId("developer-df-rename-save"));
    await waitFor(() => {
      expect(onRenamedSuccess).toHaveBeenLastCalledWith(
        "MyFmt",
        expect.objectContaining({ name: "NextFmt" }),
      );
    });
    expect(input().value).toBe("NextFmt");
  });

  it("disables controls while renaming and ignores duplicate submits", async () => {
    const pending = deferred<{ name?: string }>();
    renameDisplayFormat.mockReturnValueOnce(pending.promise);
    const inflight = { current: false };
    const onRenamedSuccess = vi.fn();
    renderSection({ inflight, onRenamedSuccess });
    fireEvent.change(input(), { target: { value: "RenamedFmt" } });
    fireEvent.click(screen.getByTestId("developer-df-rename-save"));

    expect(inflight.current).toBe(true);
    expect(input()).toBeDisabled();
    expect(screen.getByTestId("developer-df-rename-save")).toBeDisabled();
    expect(screen.getByTestId("developer-df-rename-save").textContent).toBe(
      DEV_MSG.DF_RENAME_BUSY,
    );
    expect(screen.getByTestId("developer-df-rename-cancel")).toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-df-rename-save"));
    fireEvent.click(screen.getByTestId("developer-df-rename-cancel"));
    expect(renameDisplayFormat).toHaveBeenCalledTimes(1);
    expect(input().value).toBe("RenamedFmt");

    pending.resolve({ name: "RenamedFmt" });
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-rename-notice")).toBeTruthy();
    });
    expect(inflight.current).toBe(false);
    expect(input()).not.toBeDisabled();
    expect(screen.getByTestId("developer-df-rename-cancel")).not.toBeDisabled();
    expect(screen.getByTestId("developer-df-rename-save").textContent).toBe(
      DEV_MSG.DF_RENAME_SAVE,
    );
    expect(onRenamedSuccess).toHaveBeenCalledTimes(1);
  });

  it("does not start a rename while the parent inflight flag is held", () => {
    const inflight = { current: true };
    renderSection({ inflight });
    fireEvent.change(input(), { target: { value: "RenamedFmt" } });
    expect(screen.getByTestId("developer-df-rename-save")).not.toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-df-rename-save"));
    expect(renameDisplayFormat).not.toHaveBeenCalled();
    expect(inflight.current).toBe(true);
    expect(screen.getByTestId("developer-df-rename-save").textContent).toBe(
      DEV_MSG.DF_RENAME_SAVE,
    );
  });

  it.each([
    [
      { status: 409, statusText: "Conflict", body: { message: "Display format already exists: RenamedFmt" } },
      DEV_MSG.DF_DUPLICATE,
    ],
    [{ status: 400, statusText: "Bad Request", body: null }, DEV_MSG.DF_INVALID_NAME],
    [{ status: 403, statusText: "Forbidden", body: null }, DEV_MSG.DF_RENAME_PACKAGED],
    [{ status: 404, statusText: "Not Found", body: null }, DEV_MSG.DF_NOT_FOUND],
    [{ status: 500, statusText: "Internal Server Error", body: null }, DEV_MSG.DF_RENAME_ERROR],
    [new Error("network down"), DEV_MSG.DF_RENAME_ERROR],
    ["boom", DEV_MSG.DF_RENAME_ERROR],
  ])("maps rename failure %# without claiming success", async (error, expected) => {
    renameDisplayFormat.mockRejectedValueOnce(error);
    const inflight = { current: false };
    const onRenamedSuccess = vi.fn();
    renderSection({ inflight, onRenamedSuccess });
    fireEvent.change(input(), { target: { value: "RenamedFmt" } });
    fireEvent.click(screen.getByTestId("developer-df-rename-save"));

    await waitFor(() => {
      expect(screen.getByTestId("developer-df-rename-error")).toBeTruthy();
    });
    const alert = screen.getByTestId("developer-df-rename-error");
    expect(alert.textContent).toContain(expected);
    expect(alert.getAttribute("role")).toBe("alert");
    expect(screen.queryByTestId("developer-df-rename-notice")).toBeNull();
    expect(onRenamedSuccess).not.toHaveBeenCalled();
    expect(inflight.current).toBe(false);
    expect(input()).not.toBeDisabled();
    expect(screen.getByTestId("developer-df-rename-save").textContent).toBe(
      DEV_MSG.DF_RENAME_SAVE,
    );
  });

  it("surfaces the session redirect message when the session expires", async () => {
    renameDisplayFormat.mockRejectedValueOnce(new SessionRedirectError());
    renderSection();
    fireEvent.change(input(), { target: { value: "RenamedFmt" } });
    fireEvent.click(screen.getByTestId("developer-df-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-rename-error").textContent).toContain(
        DEV_MSG.SESSION_REDIRECT,
      );
    });
  });

  it("clears error and notice when the draft changes", async () => {
    renameDisplayFormat.mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: null });
    renderSection();
    fireEvent.change(input(), { target: { value: "RenamedFmt" } });
    fireEvent.click(screen.getByTestId("developer-df-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-rename-error")).toBeTruthy();
    });

    fireEvent.change(input(), { target: { value: "RenamedFmt2" } });
    expect(screen.queryByTestId("developer-df-rename-error")).toBeNull();

    renameDisplayFormat.mockResolvedValueOnce({ name: "RenamedFmt2" });
    fireEvent.click(screen.getByTestId("developer-df-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-rename-notice")).toBeTruthy();
    });

    fireEvent.change(input(), { target: { value: "RenamedFmt3" } });
    expect(screen.queryByTestId("developer-df-rename-notice")).toBeNull();
  });

  it("discards the draft and clears messages when cancelToken increments", async () => {
    renameDisplayFormat.mockRejectedValueOnce({ status: 400, statusText: "Bad Request", body: null });
    const { rerender, props } = renderSection();
    fireEvent.change(input(), { target: { value: "RenamedFmt" } });
    fireEvent.click(screen.getByTestId("developer-df-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-rename-error")).toBeTruthy();
    });

    rerender(<DisplayFormatRenameSection {...props} cancelToken={1} />);
    await waitFor(() => {
      expect(screen.queryByTestId("developer-df-rename-error")).toBeNull();
    });
    expect(input().value).toBe("MyFmt");
    expect(screen.queryByTestId("developer-df-rename-notice")).toBeNull();
    expect(screen.getByTestId("developer-df-rename-save")).toBeDisabled();
  });

  it("resets the draft on prop name updates and clears messages", async () => {
    renameDisplayFormat.mockRejectedValueOnce({ status: 404, statusText: "Not Found", body: null });
    const { rerender, props } = renderSection();
    fireEvent.change(input(), { target: { value: "DraftFmt" } });
    fireEvent.click(screen.getByTestId("developer-df-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-rename-error")).toBeTruthy();
    });

    rerender(
      <DisplayFormatRenameSection
        {...props}
        name="UpdatedFmt"
        detailName="UpdatedFmt"
      />,
    );
    expect(input().value).toBe("UpdatedFmt");
    expect(screen.queryByTestId("developer-df-rename-error")).toBeNull();

    renameDisplayFormat.mockResolvedValueOnce({ name: "UpdatedFmt2" });
    fireEvent.change(input(), { target: { value: "UpdatedFmt2" } });
    fireEvent.click(screen.getByTestId("developer-df-rename-save"));
    await waitFor(() => {
      expect(renameDisplayFormat).toHaveBeenLastCalledWith("UpdatedFmt", "UpdatedFmt2");
    });
  });

  it("keeps the success notice when the parent reselects under the renamed name", async () => {
    renameDisplayFormat.mockResolvedValueOnce({ name: "RenamedFmt" });
    const { rerender, props } = renderSection();
    fireEvent.change(input(), { target: { value: "RenamedFmt" } });
    fireEvent.click(screen.getByTestId("developer-df-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-rename-notice")).toBeTruthy();
    });

    rerender(
      <DisplayFormatRenameSection
        {...props}
        name="RenamedFmt"
        detailName="RenamedFmt"
      />,
    );
    expect(input().value).toBe("RenamedFmt");
    expect(screen.getByTestId("developer-df-rename-notice").textContent).toBe(
      DEV_MSG.DF_RENAMED,
    );
    expect(renameDisplayFormat).toHaveBeenCalledTimes(1);

    rerender(
      <DisplayFormatRenameSection
        {...props}
        name="AnotherFmt"
        detailName="AnotherFmt"
      />,
    );
    expect(input().value).toBe("AnotherFmt");
    expect(screen.queryByTestId("developer-df-rename-notice")).toBeNull();
  });
});
