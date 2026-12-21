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
import * as viewsApi from "../../../main/ts/api/developer/viewsApi";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { ViewRenameSection } from "../../../main/ts/developer/ViewRenameSection";

vi.mock("../../../main/ts/api/developer/viewsApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/viewsApi")
  >();
  return {
    ...actual,
    renameView: vi.fn(),
  };
});

const renameView = viewsApi.renameView as ReturnType<typeof vi.fn>;

type I18NWindow = { I18N?: { message: (key: string) => string } };
const originalI18N = (window as unknown as I18NWindow).I18N;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

type SectionProps = React.ComponentProps<typeof ViewRenameSection>;

function renderSection(overrides?: Partial<SectionProps>) {
  const props: SectionProps = {
    name: "NightlyView",
    detailName: "NightlyView",
    inflight: { current: false },
    onRenamedSuccess: vi.fn(),
    ...overrides,
  };
  const result = render(<ViewRenameSection {...props} />);
  return { ...result, props };
}

function input(): HTMLInputElement {
  return screen.getByTestId("developer-vw-rename-name") as HTMLInputElement;
}

describe("ViewRenameSection", () => {
  beforeEach(() => {
    (window as unknown as I18NWindow).I18N = { message: (key: string) => key };
    renameView.mockReset();
  });

  afterEach(() => {
    (window as unknown as I18NWindow).I18N = originalI18N;
  });

  it.each([
    { name: "NightlyView", detailName: "NightlyView", packaged: true },
    { name: "Inbox", detailName: "Inbox", packaged: false },
    { name: "inbox", detailName: "", packaged: false },
    { name: "Recent", detailName: "", packaged: false },
    { name: "checked_out_by_me", detailName: "", packaged: false },
    { name: "", detailName: "  Outbox  ", packaged: false },
  ])(
    "withholds the rename form for packaged views (name=$name, detail=$detailName, packaged=$packaged)",
    (overrides) => {
      const onRenamedSuccess = vi.fn();
      renderSection({ ...overrides, onRenamedSuccess });
      const notice = screen.getByTestId("developer-vw-rename-unavailable");
      expect(notice.textContent).toBe(DEV_MSG.VW_RENAME_PACKAGED);
      expect(screen.queryByTestId("developer-vw-rename-name")).toBeNull();
      expect(screen.queryByTestId("developer-vw-rename-save")).toBeNull();
      expect(renameView).not.toHaveBeenCalled();
      expect(onRenamedSuccess).not.toHaveBeenCalled();
    },
  );

  it("renders title/hint and the trimmed current name", () => {
    renderSection({ name: "  FallbackView  ", detailName: "" });
    expect(screen.getByTestId("developer-vw-rename")).toBeTruthy();
    expect(screen.getByText(DEV_MSG.VW_RENAME_TITLE)).toBeTruthy();
    expect(screen.getByText(DEV_MSG.VW_RENAME_HINT)).toBeTruthy();
    expect(input().value).toBe("FallbackView");
    expect(input().getAttribute("aria-label")).toBe(DEV_MSG.VW_RENAME_TITLE);
    expect(screen.getByTestId("developer-vw-rename-save")).toBeDisabled();
    expect(screen.getByTestId("developer-vw-rename-save").textContent).toBe(
      DEV_MSG.VW_RENAME_SAVE,
    );
    expect(screen.getByTestId("developer-vw-rename-cancel").textContent).toBe(
      DEV_MSG.VW_CANCEL,
    );
    expect(screen.queryByTestId("developer-vw-rename-error")).toBeNull();
    expect(screen.queryByTestId("developer-vw-rename-notice")).toBeNull();
  });

  it("prefers detailName over name", () => {
    renderSection({ name: "CatalogView", detailName: "  DetailView  " });
    expect(input().value).toBe("DetailView");
  });

  it("gates save on legal changed non-packaged names", () => {
    renderSection();
    const save = () => screen.getByTestId("developer-vw-rename-save");

    for (const invalid of [
      "",
      "   ",
      "NightlyView",
      "  NightlyView  ",
      "Bad View",
      "Bad*View",
      "bad%view",
      "bad/view",
      "bad\\view",
      "bad..view",
      "Inbox",
      "Recent",
      "checked_out_by_me",
      "x".repeat(129),
    ]) {
      fireEvent.change(input(), { target: { value: invalid } });
      expect(save()).toBeDisabled();
    }

    fireEvent.change(input(), { target: { value: "RenamedView" } });
    expect(save()).not.toBeDisabled();

    // A case-only change still counts as a rename.
    fireEvent.change(input(), { target: { value: "nightlyview" } });
    expect(save()).not.toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-vw-rename-cancel"));
    expect(input().value).toBe("NightlyView");
    expect(save()).toBeDisabled();
    expect(renameView).not.toHaveBeenCalled();
  });

  it("renames with the trimmed draft and reports the renamed view", async () => {
    renameView.mockResolvedValueOnce({ name: "  RenamedView  ", label: "Renamed" });
    const onRenamedSuccess = vi.fn();
    renderSection({ onRenamedSuccess });
    fireEvent.change(input(), { target: { value: "  RenamedView  " } });
    fireEvent.click(screen.getByTestId("developer-vw-rename-save"));

    await waitFor(() => {
      expect(renameView).toHaveBeenCalledWith("NightlyView", { name: "RenamedView" });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-rename-notice").textContent).toBe(
        DEV_MSG.VW_RENAMED,
      );
    });
    expect(screen.getByTestId("developer-vw-rename-notice").getAttribute("role")).toBe(
      "status",
    );
    expect(
      screen.getByTestId("developer-vw-rename-notice").getAttribute("aria-live"),
    ).toBe("polite");
    expect(onRenamedSuccess).toHaveBeenCalledWith(
      "NightlyView",
      expect.objectContaining({ name: "RenamedView", label: "Renamed" }),
    );
    expect(input().value).toBe("RenamedView");
  });

  it("falls back to the next name when the server response omits the name", async () => {
    renameView.mockResolvedValueOnce({});
    const onRenamedSuccess = vi.fn();
    renderSection({ onRenamedSuccess });
    fireEvent.change(input(), { target: { value: "RenamedView" } });
    fireEvent.click(screen.getByTestId("developer-vw-rename-save"));
    await waitFor(() => {
      expect(onRenamedSuccess).toHaveBeenCalledWith(
        "NightlyView",
        expect.objectContaining({ name: "RenamedView" }),
      );
    });
    expect(input().value).toBe("RenamedView");
  });

  it("disables controls while renaming and ignores duplicate submits", async () => {
    const pending = deferred<{ name?: string }>();
    renameView.mockReturnValueOnce(pending.promise);
    const inflight = { current: false };
    const onRenamedSuccess = vi.fn();
    renderSection({ inflight, onRenamedSuccess });
    fireEvent.change(input(), { target: { value: "RenamedView" } });
    fireEvent.click(screen.getByTestId("developer-vw-rename-save"));

    expect(inflight.current).toBe(true);
    expect(input()).toBeDisabled();
    expect(screen.getByTestId("developer-vw-rename-save")).toBeDisabled();
    expect(screen.getByTestId("developer-vw-rename-save").textContent).toBe(
      DEV_MSG.VW_RENAME_BUSY,
    );
    expect(screen.getByTestId("developer-vw-rename-cancel")).toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-vw-rename-save"));
    fireEvent.click(screen.getByTestId("developer-vw-rename-cancel"));
    expect(renameView).toHaveBeenCalledTimes(1);
    expect(input().value).toBe("RenamedView");

    pending.resolve({ name: "RenamedView" });
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-rename-notice")).toBeTruthy();
    });
    expect(inflight.current).toBe(false);
    expect(input()).not.toBeDisabled();
    expect(screen.getByTestId("developer-vw-rename-cancel")).not.toBeDisabled();
    expect(screen.getByTestId("developer-vw-rename-save").textContent).toBe(
      DEV_MSG.VW_RENAME_SAVE,
    );
    expect(onRenamedSuccess).toHaveBeenCalledTimes(1);
  });

  it("does not start a rename while the parent inflight flag is held", () => {
    const inflight = { current: true };
    renderSection({ inflight });
    fireEvent.change(input(), { target: { value: "RenamedView" } });
    expect(screen.getByTestId("developer-vw-rename-save")).not.toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-vw-rename-save"));
    expect(renameView).not.toHaveBeenCalled();
    expect(inflight.current).toBe(true);
  });

  it.each([
    [
      { status: 409, statusText: "Conflict", body: { message: "View already exists: RenamedView" } },
      DEV_MSG.VW_DUPLICATE,
    ],
    [{ status: 400, statusText: "Bad Request", body: null }, DEV_MSG.VW_INVALID_NAME],
    [{ status: 403, statusText: "Forbidden", body: null }, DEV_MSG.VW_RENAME_PACKAGED],
    [{ status: 404, statusText: "Not Found", body: null }, DEV_MSG.VW_NOT_FOUND],
    [{ status: 500, statusText: "Internal Server Error", body: null }, DEV_MSG.VW_RENAME_ERROR],
    [new Error("network down"), DEV_MSG.VW_RENAME_ERROR],
    ["boom", DEV_MSG.VW_RENAME_ERROR],
  ])("maps rename failure %# without claiming success", async (error, expected) => {
    renameView.mockRejectedValueOnce(error);
    const inflight = { current: false };
    const onRenamedSuccess = vi.fn();
    renderSection({ inflight, onRenamedSuccess });
    fireEvent.change(input(), { target: { value: "RenamedView" } });
    fireEvent.click(screen.getByTestId("developer-vw-rename-save"));

    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-rename-error")).toBeTruthy();
    });
    const alert = screen.getByTestId("developer-vw-rename-error");
    expect(alert.textContent).toContain(expected);
    expect(alert.getAttribute("role")).toBe("alert");
    expect(screen.queryByTestId("developer-vw-rename-notice")).toBeNull();
    expect(onRenamedSuccess).not.toHaveBeenCalled();
    expect(inflight.current).toBe(false);
    expect(input()).not.toBeDisabled();
    expect(screen.getByTestId("developer-vw-rename-save").textContent).toBe(
      DEV_MSG.VW_RENAME_SAVE,
    );
  });

  it("surfaces the session redirect message when the session expires", async () => {
    renameView.mockRejectedValueOnce(new SessionRedirectError());
    renderSection();
    fireEvent.change(input(), { target: { value: "RenamedView" } });
    fireEvent.click(screen.getByTestId("developer-vw-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-rename-error").textContent).toContain(
        DEV_MSG.SESSION_REDIRECT,
      );
    });
  });

  it("clears error and notice when the draft changes", async () => {
    renameView.mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: null });
    renderSection();
    fireEvent.change(input(), { target: { value: "RenamedView" } });
    fireEvent.click(screen.getByTestId("developer-vw-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-rename-error")).toBeTruthy();
    });

    fireEvent.change(input(), { target: { value: "RenamedView2" } });
    expect(screen.queryByTestId("developer-vw-rename-error")).toBeNull();

    renameView.mockResolvedValueOnce({ name: "RenamedView2" });
    fireEvent.click(screen.getByTestId("developer-vw-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-rename-notice")).toBeTruthy();
    });

    fireEvent.change(input(), { target: { value: "RenamedView3" } });
    expect(screen.queryByTestId("developer-vw-rename-notice")).toBeNull();
  });

  it("discards the draft and clears messages when cancelToken increments", async () => {
    renameView.mockRejectedValueOnce({ status: 400, statusText: "Bad Request", body: null });
    const { rerender, props } = renderSection();
    fireEvent.change(input(), { target: { value: "RenamedView" } });
    fireEvent.click(screen.getByTestId("developer-vw-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-rename-error")).toBeTruthy();
    });

    rerender(<ViewRenameSection {...props} cancelToken={1} />);
    await waitFor(() => {
      expect(screen.queryByTestId("developer-vw-rename-error")).toBeNull();
    });
    expect(input().value).toBe("NightlyView");
    expect(screen.queryByTestId("developer-vw-rename-notice")).toBeNull();
    expect(screen.getByTestId("developer-vw-rename-save")).toBeDisabled();
  });

  it("resets the draft on prop name updates and clears messages", async () => {
    renameView.mockRejectedValueOnce({ status: 404, statusText: "Not Found", body: null });
    const { rerender, props } = renderSection();
    fireEvent.change(input(), { target: { value: "DraftView" } });
    fireEvent.click(screen.getByTestId("developer-vw-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-rename-error")).toBeTruthy();
    });

    rerender(
      <ViewRenameSection {...props} name="UpdatedView" detailName="UpdatedView" />,
    );
    expect(input().value).toBe("UpdatedView");
    expect(screen.queryByTestId("developer-vw-rename-error")).toBeNull();

    renameView.mockResolvedValueOnce({ name: "UpdatedView2" });
    fireEvent.change(input(), { target: { value: "UpdatedView2" } });
    fireEvent.click(screen.getByTestId("developer-vw-rename-save"));
    await waitFor(() => {
      expect(renameView).toHaveBeenLastCalledWith("UpdatedView", {
        name: "UpdatedView2",
      });
    });
  });

  it("keeps the success notice when the parent reselects under the renamed name", async () => {
    renameView.mockResolvedValueOnce({ name: "RenamedView" });
    const { rerender, props } = renderSection();
    fireEvent.change(input(), { target: { value: "RenamedView" } });
    fireEvent.click(screen.getByTestId("developer-vw-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-rename-notice")).toBeTruthy();
    });

    rerender(
      <ViewRenameSection {...props} name="RenamedView" detailName="RenamedView" />,
    );
    expect(input().value).toBe("RenamedView");
    expect(screen.getByTestId("developer-vw-rename-notice").textContent).toBe(
      DEV_MSG.VW_RENAMED,
    );
    expect(renameView).toHaveBeenCalledTimes(1);

    rerender(
      <ViewRenameSection {...props} name="AnotherView" detailName="AnotherView" />,
    );
    expect(input().value).toBe("AnotherView");
    expect(screen.queryByTestId("developer-vw-rename-notice")).toBeNull();
  });
});
