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
import { copyManagedSite } from "@/api/architecture/siteAdminApi";
import { message, MSG } from "@/i18n/message";
import { CopySitePanel } from "@/publishing/components/CopySitePanel";

vi.mock("@/api/architecture/siteAdminApi", async () => {
  const actual = await vi.importActual<typeof import("@/api/architecture/siteAdminApi")>(
    "@/api/architecture/siteAdminApi",
  );
  return {
    ...actual,
    copyManagedSite: vi.fn(),
  };
});

const copyMock = vi.mocked(copyManagedSite);

function renderPanel(overrides?: {
  sourceName?: string;
  existingNames?: readonly string[];
}) {
  const onCancel = vi.fn();
  const onCopied = vi.fn();
  render(
    <CopySitePanel
      sourceName={overrides?.sourceName ?? "NightlySite"}
      existingNames={overrides?.existingNames ?? ["NightlySite", "OtherSite"]}
      onCancel={onCancel}
      onCopied={onCopied}
    />,
  );
  return { onCancel, onCopied };
}

describe("CopySitePanel", () => {
  beforeEach(() => {
    copyMock.mockReset();
  });

  it("renders the dialog with a suggested copy name and ready actions", () => {
    renderPanel();
    const dialog = screen.getByTestId("publish-site-copy");
    expect(dialog).toHaveAttribute("role", "dialog");
    expect(dialog).toHaveAttribute("aria-label", message(MSG.PUBLISH_COPY_SITE));
    const input = screen.getByTestId("publish-site-copy-name") as HTMLInputElement;
    expect(input.value).toBe("NightlySite-copy");
    expect(screen.getByTestId("publish-site-copy-save")).not.toBeDisabled();
    expect(screen.getByTestId("publish-site-copy-cancel")).not.toBeDisabled();
    expect(screen.queryByTestId("publish-site-copy-error")).toBeNull();
  });

  it("calls onCancel without a server call", () => {
    const { onCancel, onCopied } = renderPanel();
    fireEvent.click(screen.getByTestId("publish-site-copy-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onCopied).not.toHaveBeenCalled();
    expect(copyMock).not.toHaveBeenCalled();
  });

  it("disables save for a blank, invalid, or source name", () => {
    renderPanel();
    const input = screen.getByTestId("publish-site-copy-name");
    const save = screen.getByTestId("publish-site-copy-save");

    fireEvent.change(input, { target: { value: "   " } });
    expect(save).toBeDisabled();

    fireEvent.change(input, { target: { value: "1starts-with-digit" } });
    expect(save).toBeDisabled();

    fireEvent.change(input, { target: { value: "nightlysite" } });
    expect(save).toBeDisabled();

    fireEvent.change(input, { target: { value: "FreshCopy" } });
    expect(save).not.toBeDisabled();
  });

  it("does not call the server for an existing site name", () => {
    renderPanel();
    fireEvent.change(screen.getByTestId("publish-site-copy-name"), {
      target: { value: "othersite" },
    });
    fireEvent.click(screen.getByTestId("publish-site-copy-save"));
    expect(screen.getByTestId("publish-site-copy-error")).toHaveTextContent(
      message(MSG.PUBLISH_CREATE_SITE_DUPLICATE),
    );
    expect(copyMock).not.toHaveBeenCalled();
  });

  it("copies the trimmed name and reports the copy name", async () => {
    copyMock.mockResolvedValue({});
    const { onCopied } = renderPanel();
    fireEvent.change(screen.getByTestId("publish-site-copy-name"), {
      target: { value: " FreshCopy " },
    });
    fireEvent.click(screen.getByTestId("publish-site-copy-save"));
    await waitFor(() => {
      expect(copyMock).toHaveBeenCalledWith({
        srcSite: "NightlySite",
        copySite: "FreshCopy",
      });
    });
    await waitFor(() => expect(onCopied).toHaveBeenCalledWith("FreshCopy"));
  });

  it.each([
    [409, MSG.PUBLISH_CREATE_SITE_DUPLICATE],
    [400, MSG.PUBLISH_CREATE_SITE_INVALID],
    [403, MSG.PUBLISH_COPY_SITE_FORBIDDEN],
    [500, MSG.PUBLISH_COPY_SITE_ERROR],
  ])("shows the HTTP %s alert and keeps the panel open", async (status, key) => {
    copyMock.mockRejectedValue({
      status,
      statusText: String(status),
      body: {},
    });
    renderPanel();
    fireEvent.change(screen.getByTestId("publish-site-copy-name"), {
      target: { value: "FreshCopy" },
    });
    fireEvent.click(screen.getByTestId("publish-site-copy-save"));
    const alert = await screen.findByTestId("publish-site-copy-error");
    expect(alert).toHaveTextContent(message(key));
    expect(alert).toHaveAttribute("role", "alert");
    expect(screen.getByTestId("publish-site-copy")).toBeTruthy();
    expect(screen.getByTestId("publish-site-copy-save")).not.toBeDisabled();
    expect(copyMock).toHaveBeenCalledTimes(1);
  });

  it("disables the form while the copy is in flight and ignores a second click", async () => {
    let resolveCopy!: (value: unknown) => void;
    copyMock.mockReturnValue(
      new Promise<unknown>((resolve) => {
        resolveCopy = resolve;
      }),
    );
    const { onCopied } = renderPanel();
    fireEvent.change(screen.getByTestId("publish-site-copy-name"), {
      target: { value: "FreshCopy" },
    });
    fireEvent.click(screen.getByTestId("publish-site-copy-save"));

    const input = screen.getByTestId("publish-site-copy-name");
    const save = screen.getByTestId("publish-site-copy-save");
    const cancel = screen.getByTestId("publish-site-copy-cancel");
    expect(input).toBeDisabled();
    expect(save).toBeDisabled();
    expect(cancel).toBeDisabled();
    fireEvent.click(save);
    expect(copyMock).toHaveBeenCalledTimes(1);

    resolveCopy({});
    await waitFor(() => expect(onCopied).toHaveBeenCalledWith("FreshCopy"));
    await waitFor(() => expect(save).not.toBeDisabled());
    expect(cancel).not.toBeDisabled();
  });
});
