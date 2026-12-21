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
import * as sitesApi from "../../../main/ts/api/developer/sitesApi";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { SiteRenameSection } from "../../../main/ts/developer/SiteRenameSection";

vi.mock("../../../main/ts/api/developer/sitesApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/sitesApi")
  >();
  return {
    ...actual,
    renameSite: vi.fn(),
  };
});

const renameSite = sitesApi.renameSite as ReturnType<typeof vi.fn>;

type I18NWindow = { I18N?: { message: (key: string) => string } };
const originalI18N = (window as unknown as I18NWindow).I18N;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const sampleSite = { name: "Corporate", description: "Corporate site", siteId: 1 };

type SectionProps = React.ComponentProps<typeof SiteRenameSection>;

function renderSection(overrides?: Partial<SectionProps>) {
  const props: SectionProps = {
    siteName: "Corporate",
    inflight: { current: false },
    onRenamedSuccess: vi.fn(),
    ...overrides,
  };
  const result = render(<SiteRenameSection {...props} />);
  return { ...result, props };
}

function input(): HTMLInputElement {
  return screen.getByTestId("developer-site-rename-name") as HTMLInputElement;
}

describe("SiteRenameSection", () => {
  beforeEach(() => {
    (window as unknown as I18NWindow).I18N = { message: (key: string) => key };
    renameSite.mockReset();
  });

  afterEach(() => {
    (window as unknown as I18NWindow).I18N = originalI18N;
  });

  it("renders title/hint and the trimmed current site name", () => {
    renderSection({ siteName: "  Corporate  " });
    expect(screen.getByTestId("developer-site-rename")).toBeTruthy();
    expect(screen.getByText(DEV_MSG.SITE_RENAME_TITLE)).toBeTruthy();
    expect(screen.getByText(DEV_MSG.SITE_RENAME_HINT)).toBeTruthy();
    expect(input().value).toBe("Corporate");
    expect(input().getAttribute("aria-label")).toBe(DEV_MSG.SITE_RENAME_TITLE);
    expect(screen.getByTestId("developer-site-rename-save")).toBeDisabled();
    expect(screen.getByTestId("developer-site-rename-save").textContent).toBe(
      DEV_MSG.SITE_RENAME_SAVE,
    );
    expect(screen.getByTestId("developer-site-rename-cancel").textContent).toBe(
      DEV_MSG.LOCK_CANCEL,
    );
    expect(screen.queryByTestId("developer-site-rename-error")).toBeNull();
    expect(screen.queryByTestId("developer-site-rename-notice")).toBeNull();
  });

  it("handles a blank site name without offering save", () => {
    renderSection({ siteName: "   " });
    expect(input().value).toBe("");
    expect(screen.getByTestId("developer-site-rename-save")).toBeDisabled();
  });

  it("gates save on legal changed site names", () => {
    renderSection();
    const save = () => screen.getByTestId("developer-site-rename-save");

    for (const invalid of [
      "",
      "   ",
      "Corporate",
      "  Corporate  ",
      "1Site",
      "-Site",
      "Bad.Site",
      "Bad*Site",
      "bad/site",
      "bad\\site",
      "A".repeat(51),
    ]) {
      fireEvent.change(input(), { target: { value: invalid } });
      expect(save()).toBeDisabled();
    }

    for (const valid of [
      "RenamedSite",
      "Nightly Site",
      "Site_2",
      "corporate",
      "A".repeat(50),
      "  Spaced Name  ",
    ]) {
      fireEvent.change(input(), { target: { value: valid } });
      expect(save()).not.toBeDisabled();
    }

    fireEvent.click(screen.getByTestId("developer-site-rename-cancel"));
    expect(input().value).toBe("Corporate");
    expect(save()).toBeDisabled();
    expect(renameSite).not.toHaveBeenCalled();
  });

  it("renames with the trimmed draft and reports the renamed site", async () => {
    const saved = { ...sampleSite, name: "RenamedSite" };
    renameSite.mockResolvedValueOnce(saved);
    const onRenamedSuccess = vi.fn();
    renderSection({ onRenamedSuccess });
    fireEvent.change(input(), { target: { value: "  RenamedSite  " } });
    fireEvent.click(screen.getByTestId("developer-site-rename-save"));

    await waitFor(() => {
      expect(renameSite).toHaveBeenCalledWith("Corporate", "RenamedSite");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-site-rename-notice").textContent).toBe(
        DEV_MSG.SITE_RENAMED,
      );
    });
    expect(screen.getByTestId("developer-site-rename-notice").getAttribute("role")).toBe(
      "status",
    );
    expect(
      screen.getByTestId("developer-site-rename-notice").getAttribute("aria-live"),
    ).toBe("polite");
    expect(onRenamedSuccess).toHaveBeenCalledWith(saved);
    expect(input().value).toBe("RenamedSite");
  });

  it("falls back to the submitted name when the saved site omits its name", async () => {
    renameSite.mockResolvedValueOnce({ description: "Saved without name" });
    const onRenamedSuccess = vi.fn();
    renderSection({ onRenamedSuccess });
    fireEvent.change(input(), { target: { value: "RenamedSite" } });
    fireEvent.click(screen.getByTestId("developer-site-rename-save"));
    await waitFor(() => {
      expect(onRenamedSuccess).toHaveBeenCalledWith({ description: "Saved without name" });
    });
    expect(input().value).toBe("RenamedSite");
    expect(screen.getByTestId("developer-site-rename-notice").textContent).toBe(
      DEV_MSG.SITE_RENAMED,
    );
  });

  it("disables controls while renaming and ignores duplicate submits", async () => {
    const pending = deferred<{ name?: string }>();
    renameSite.mockReturnValueOnce(pending.promise);
    const inflight = { current: false };
    const onRenamedSuccess = vi.fn();
    renderSection({ inflight, onRenamedSuccess });
    fireEvent.change(input(), { target: { value: "RenamedSite" } });
    fireEvent.click(screen.getByTestId("developer-site-rename-save"));

    expect(inflight.current).toBe(true);
    expect(input()).toBeDisabled();
    expect(screen.getByTestId("developer-site-rename-save")).toBeDisabled();
    expect(screen.getByTestId("developer-site-rename-save").textContent).toBe(
      DEV_MSG.SITE_RENAME_BUSY,
    );
    expect(screen.getByTestId("developer-site-rename-cancel")).toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-site-rename-save"));
    fireEvent.click(screen.getByTestId("developer-site-rename-cancel"));
    expect(renameSite).toHaveBeenCalledTimes(1);
    expect(input().value).toBe("RenamedSite");

    pending.resolve({ name: "RenamedSite" });
    await waitFor(() => {
      expect(screen.getByTestId("developer-site-rename-notice")).toBeTruthy();
    });
    expect(inflight.current).toBe(false);
    expect(input()).not.toBeDisabled();
    expect(screen.getByTestId("developer-site-rename-cancel")).not.toBeDisabled();
    expect(screen.getByTestId("developer-site-rename-save").textContent).toBe(
      DEV_MSG.SITE_RENAME_SAVE,
    );
    expect(onRenamedSuccess).toHaveBeenCalledTimes(1);
  });

  it("does not start a rename while the parent inflight flag is held", () => {
    const inflight = { current: true };
    renderSection({ inflight });
    fireEvent.change(input(), { target: { value: "RenamedSite" } });
    expect(screen.getByTestId("developer-site-rename-save")).not.toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-site-rename-save"));
    expect(renameSite).not.toHaveBeenCalled();
    expect(inflight.current).toBe(true);
  });

  it.each([
    [
      { status: 409, statusText: "Conflict", body: { message: "Site already exists: RenamedSite" } },
      DEV_MSG.SITE_DUPLICATE,
    ],
    [{ status: 400, statusText: "Bad Request", body: null }, DEV_MSG.SITE_INVALID_NAME],
    [{ status: 403, statusText: "Forbidden", body: null }, DEV_MSG.SITE_FORBIDDEN],
    [{ status: 404, statusText: "Not Found", body: null }, DEV_MSG.SITE_NOT_FOUND],
    [{ status: 500, statusText: "Internal Server Error", body: null }, DEV_MSG.SITE_RENAME_ERROR],
    [new Error("network down"), DEV_MSG.SITE_RENAME_ERROR],
    ["boom", DEV_MSG.SITE_RENAME_ERROR],
  ])("maps rename failure %# without claiming success", async (error, expected) => {
    renameSite.mockRejectedValueOnce(error);
    const inflight = { current: false };
    const onRenamedSuccess = vi.fn();
    renderSection({ inflight, onRenamedSuccess });
    fireEvent.change(input(), { target: { value: "RenamedSite" } });
    fireEvent.click(screen.getByTestId("developer-site-rename-save"));

    await waitFor(() => {
      expect(screen.getByTestId("developer-site-rename-error")).toBeTruthy();
    });
    const alert = screen.getByTestId("developer-site-rename-error");
    expect(alert.textContent).toContain(expected);
    expect(alert.getAttribute("role")).toBe("alert");
    expect(screen.queryByTestId("developer-site-rename-notice")).toBeNull();
    expect(onRenamedSuccess).not.toHaveBeenCalled();
    expect(inflight.current).toBe(false);
    expect(input()).not.toBeDisabled();
    expect(screen.getByTestId("developer-site-rename-save").textContent).toBe(
      DEV_MSG.SITE_RENAME_SAVE,
    );
  });

  it("surfaces the session redirect message when the session expires", async () => {
    renameSite.mockRejectedValueOnce(new SessionRedirectError());
    renderSection();
    fireEvent.change(input(), { target: { value: "RenamedSite" } });
    fireEvent.click(screen.getByTestId("developer-site-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-site-rename-error").textContent).toContain(
        DEV_MSG.SESSION_REDIRECT,
      );
    });
  });

  it("clears error and notice when the draft changes", async () => {
    renameSite.mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: null });
    renderSection();
    fireEvent.change(input(), { target: { value: "RenamedSite" } });
    fireEvent.click(screen.getByTestId("developer-site-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-site-rename-error")).toBeTruthy();
    });

    fireEvent.change(input(), { target: { value: "RenamedSite2" } });
    expect(screen.queryByTestId("developer-site-rename-error")).toBeNull();

    renameSite.mockResolvedValueOnce({ ...sampleSite, name: "RenamedSite2" });
    fireEvent.click(screen.getByTestId("developer-site-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-site-rename-notice")).toBeTruthy();
    });

    fireEvent.change(input(), { target: { value: "RenamedSite3" } });
    expect(screen.queryByTestId("developer-site-rename-notice")).toBeNull();
  });

  it("discards the draft and clears messages when cancelToken increments", async () => {
    renameSite.mockRejectedValueOnce({ status: 400, statusText: "Bad Request", body: null });
    const { rerender, props } = renderSection();
    fireEvent.change(input(), { target: { value: "RenamedSite" } });
    fireEvent.click(screen.getByTestId("developer-site-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-site-rename-error")).toBeTruthy();
    });

    rerender(<SiteRenameSection {...props} cancelToken={1} />);
    await waitFor(() => {
      expect(screen.queryByTestId("developer-site-rename-error")).toBeNull();
    });
    expect(input().value).toBe("Corporate");
    expect(screen.queryByTestId("developer-site-rename-notice")).toBeNull();
    expect(screen.getByTestId("developer-site-rename-save")).toBeDisabled();
  });

  it("resets the draft on prop siteName updates and clears messages", async () => {
    renameSite.mockRejectedValueOnce({ status: 404, statusText: "Not Found", body: null });
    const { rerender, props } = renderSection();
    fireEvent.change(input(), { target: { value: "DraftSite" } });
    fireEvent.click(screen.getByTestId("developer-site-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-site-rename-error")).toBeTruthy();
    });

    rerender(<SiteRenameSection {...props} siteName="UpdatedSite" />);
    expect(input().value).toBe("UpdatedSite");
    expect(screen.queryByTestId("developer-site-rename-error")).toBeNull();

    renameSite.mockResolvedValueOnce({ ...sampleSite, name: "UpdatedSite2" });
    fireEvent.change(input(), { target: { value: "UpdatedSite2" } });
    fireEvent.click(screen.getByTestId("developer-site-rename-save"));
    await waitFor(() => {
      expect(renameSite).toHaveBeenLastCalledWith("UpdatedSite", "UpdatedSite2");
    });
  });

  it("keeps the success notice when the parent reselects under the renamed name", async () => {
    renameSite.mockResolvedValueOnce({ ...sampleSite, name: "RenamedSite" });
    const { rerender, props } = renderSection();
    fireEvent.change(input(), { target: { value: "RenamedSite" } });
    fireEvent.click(screen.getByTestId("developer-site-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-site-rename-notice")).toBeTruthy();
    });

    rerender(<SiteRenameSection {...props} siteName="RenamedSite" />);
    expect(input().value).toBe("RenamedSite");
    expect(screen.getByTestId("developer-site-rename-notice").textContent).toBe(
      DEV_MSG.SITE_RENAMED,
    );
    expect(renameSite).toHaveBeenCalledTimes(1);

    rerender(<SiteRenameSection {...props} siteName="AnotherSite" />);
    expect(input().value).toBe("AnotherSite");
    expect(screen.queryByTestId("developer-site-rename-notice")).toBeNull();
  });
});
