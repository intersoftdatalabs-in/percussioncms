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
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renameSite } from "@/api/developer/sitesApi";
import { message, MSG } from "@/i18n/message";
import { RenameSitePanel } from "@/publishing/components/RenameSitePanel";

vi.mock("@/api/developer/sitesApi", async () => {
  const actual = await vi.importActual<typeof import("@/api/developer/sitesApi")>(
    "@/api/developer/sitesApi",
  );
  return {
    ...actual,
    renameSite: vi.fn(),
  };
});

const renameMock = vi.mocked(renameSite);

function renderPanel(
  overrides?: {
    currentName?: string;
    existingNames?: readonly string[];
  },
) {
  const onCancel = vi.fn();
  const onRenamed = vi.fn();
  render(
    <RenameSitePanel
      currentName={overrides?.currentName ?? "NightlySite"}
      existingNames={overrides?.existingNames ?? ["NightlySite", "OtherSite"]}
      onCancel={onCancel}
      onRenamed={onRenamed}
    />,
  );
  return { onCancel, onRenamed };
}

describe("RenameSitePanel", () => {
  beforeEach(() => {
    renameMock.mockReset();
  });

  it("renders prefilled with the current name and save disabled until changed", () => {
    renderPanel();
    const dialog = screen.getByTestId("publish-site-rename");
    expect(dialog).toHaveAttribute("role", "dialog");
    expect(dialog).toHaveAttribute("aria-label", message(MSG.PUBLISH_RENAME_SITE));
    expect(
      (screen.getByTestId("publish-site-rename-name") as HTMLInputElement).value,
    ).toBe("NightlySite");
    expect(screen.getByTestId("publish-site-rename-save")).toBeDisabled();
    expect(screen.queryByTestId("publish-site-rename-error")).toBeNull();
  });

  it("calls onCancel without a server call", () => {
    const { onCancel, onRenamed } = renderPanel();
    fireEvent.click(screen.getByTestId("publish-site-rename-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onRenamed).not.toHaveBeenCalled();
    expect(renameMock).not.toHaveBeenCalled();
  });

  it("disables save for blank, invalid, and unchanged names", () => {
    renderPanel();
    const input = screen.getByTestId("publish-site-rename-name");
    const save = screen.getByTestId("publish-site-rename-save");

    fireEvent.change(input, { target: { value: "   " } });
    expect(save).toBeDisabled();

    fireEvent.change(input, { target: { value: "1bad" } });
    expect(save).toBeDisabled();

    fireEvent.change(input, { target: { value: "nightlysite" } });
    expect(save).toBeDisabled();

    fireEvent.change(input, { target: { value: "RenamedSite" } });
    expect(save).not.toBeDisabled();
  });

  it("rejects another existing site name without calling the server", () => {
    renderPanel();
    fireEvent.change(screen.getByTestId("publish-site-rename-name"), {
      target: { value: "othersite" },
    });
    fireEvent.click(screen.getByTestId("publish-site-rename-save"));
    expect(screen.getByTestId("publish-site-rename-error")).toHaveTextContent(
      message(MSG.PUBLISH_CREATE_SITE_DUPLICATE),
    );
    expect(renameMock).not.toHaveBeenCalled();
  });

  it("renames with trimmed input and uses the server name when present", async () => {
    renameMock.mockResolvedValue({ name: " RenamedSite " });
    const { onRenamed } = renderPanel();
    fireEvent.change(screen.getByTestId("publish-site-rename-name"), {
      target: { value: " RenamedSite " },
    });
    fireEvent.click(screen.getByTestId("publish-site-rename-save"));
    await waitFor(() => {
      expect(renameMock).toHaveBeenCalledWith("NightlySite", "RenamedSite");
    });
    await waitFor(() => expect(onRenamed).toHaveBeenCalledWith("RenamedSite"));
  });

  it("falls back to the typed name when the server omits the saved name", async () => {
    renameMock.mockResolvedValue({});
    const { onRenamed } = renderPanel();
    fireEvent.change(screen.getByTestId("publish-site-rename-name"), {
      target: { value: "RenamedSite" },
    });
    fireEvent.click(screen.getByTestId("publish-site-rename-save"));
    await waitFor(() => expect(onRenamed).toHaveBeenCalledWith("RenamedSite"));
  });

  it.each([
    [409, MSG.PUBLISH_CREATE_SITE_DUPLICATE],
    [400, MSG.PUBLISH_CREATE_SITE_INVALID],
    [403, MSG.PUBLISH_RENAME_SITE_FORBIDDEN],
    [500, MSG.PUBLISH_RENAME_SITE_ERROR],
  ])("shows the HTTP %s alert and keeps the panel open", async (status, key) => {
    renameMock.mockRejectedValue({
      status,
      statusText: String(status),
      body: {},
    });
    renderPanel();
    fireEvent.change(screen.getByTestId("publish-site-rename-name"), {
      target: { value: "RenamedSite" },
    });
    fireEvent.click(screen.getByTestId("publish-site-rename-save"));
    const alert = await screen.findByTestId("publish-site-rename-error");
    expect(alert).toHaveTextContent(message(key));
    expect(alert).toHaveAttribute("role", "alert");
    expect(screen.getByTestId("publish-site-rename")).toBeTruthy();
    expect(screen.getByTestId("publish-site-rename-save")).not.toBeDisabled();
    expect(renameMock).toHaveBeenCalledTimes(1);
  });

  it("disables the form while renaming and ignores a second click", async () => {
    let resolveRename!: (value: unknown) => void;
    renameMock.mockReturnValue(
      new Promise<unknown>((resolve) => {
        resolveRename = resolve;
      }) as never,
    );
    const { onRenamed } = renderPanel();
    fireEvent.change(screen.getByTestId("publish-site-rename-name"), {
      target: { value: "RenamedSite" },
    });
    fireEvent.click(screen.getByTestId("publish-site-rename-save"));

    const input = screen.getByTestId("publish-site-rename-name");
    const save = screen.getByTestId("publish-site-rename-save");
    const cancel = screen.getByTestId("publish-site-rename-cancel");
    expect(input).toBeDisabled();
    expect(save).toBeDisabled();
    expect(cancel).toBeDisabled();
    fireEvent.click(save);
    expect(renameMock).toHaveBeenCalledTimes(1);

    resolveRename({ name: "RenamedSite" });
    await waitFor(() => expect(onRenamed).toHaveBeenCalledWith("RenamedSite"));
    await waitFor(() => expect(save).not.toBeDisabled());
    expect(cancel).not.toBeDisabled();
  });
});
