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
import { deleteSite } from "@/api/developer/sitesApi";
import { message, MSG } from "@/i18n/message";
import { DeleteSitePanel } from "@/publishing/components/DeleteSitePanel";

vi.mock("@/api/developer/sitesApi", async () => {
  const actual = await vi.importActual<typeof import("@/api/developer/sitesApi")>(
    "@/api/developer/sitesApi",
  );
  return {
    ...actual,
    deleteSite: vi.fn(),
  };
});

const deleteMock = vi.mocked(deleteSite);

function renderPanel(siteName = "NightlySite") {
  const onCancel = vi.fn();
  const onDeleted = vi.fn();
  render(
    <DeleteSitePanel
      siteName={siteName}
      onCancel={onCancel}
      onDeleted={onDeleted}
    />,
  );
  return { onCancel, onDeleted };
}

describe("DeleteSitePanel", () => {
  beforeEach(() => {
    deleteMock.mockReset();
  });

  it("renders the confirm dialog and keeps delete disabled for a blank site", () => {
    renderPanel("   ");
    const dialog = screen.getByTestId("publish-site-delete");
    expect(dialog).toHaveAttribute("role", "dialog");
    expect(dialog).toHaveAttribute("aria-label", message(MSG.PUBLISH_DELETE_SITE));
    expect(screen.getByTestId("publish-site-delete-prompt")).toHaveTextContent(
      message(MSG.PUBLISH_DELETE_SITE_CONFIRM),
    );
    expect(screen.getByTestId("publish-site-delete-confirm")).toBeDisabled();
    fireEvent.click(screen.getByTestId("publish-site-delete-confirm"));
    expect(deleteMock).not.toHaveBeenCalled();
  });

  it("calls onCancel without deleting", () => {
    const { onCancel, onDeleted } = renderPanel();
    fireEvent.click(screen.getByTestId("publish-site-delete-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onDeleted).not.toHaveBeenCalled();
    expect(deleteMock).not.toHaveBeenCalled();
  });

  it("deletes the trimmed site name and reports success", async () => {
    deleteMock.mockResolvedValue(undefined);
    const { onDeleted } = renderPanel(" NightlySite ");
    fireEvent.click(screen.getByTestId("publish-site-delete-confirm"));
    await waitFor(() => {
      expect(deleteMock).toHaveBeenCalledWith("NightlySite");
    });
    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
  });

  it.each([
    [403, MSG.PUBLISH_DELETE_SITE_FORBIDDEN],
    [404, MSG.PUBLISH_DELETE_SITE_NOT_FOUND],
    [409, MSG.PUBLISH_DELETE_SITE_CONFLICT],
    [500, MSG.PUBLISH_DELETE_SITE_ERROR],
  ])("shows the HTTP %s alert and keeps the panel open", async (status, key) => {
    deleteMock.mockRejectedValue({
      status,
      statusText: String(status),
      body: {},
    });
    const { onDeleted } = renderPanel();
    fireEvent.click(screen.getByTestId("publish-site-delete-confirm"));
    const alert = await screen.findByTestId("publish-site-delete-error");
    expect(alert).toHaveTextContent(message(key));
    expect(alert).toHaveAttribute("role", "alert");
    expect(onDeleted).not.toHaveBeenCalled();
    expect(screen.getByTestId("publish-site-delete")).toBeTruthy();
    expect(screen.getByTestId("publish-site-delete-confirm")).not.toBeDisabled();
    expect(deleteMock).toHaveBeenCalledTimes(1);
  });

  it("disables the form while deleting and ignores a second click", async () => {
    let resolveDelete!: () => void;
    deleteMock.mockReturnValue(
      new Promise<void>((resolve) => {
        resolveDelete = resolve;
      }),
    );
    const { onDeleted } = renderPanel();
    fireEvent.click(screen.getByTestId("publish-site-delete-confirm"));

    const confirm = screen.getByTestId("publish-site-delete-confirm");
    const cancel = screen.getByTestId("publish-site-delete-cancel");
    expect(confirm).toBeDisabled();
    expect(cancel).toBeDisabled();
    fireEvent.click(confirm);
    expect(deleteMock).toHaveBeenCalledTimes(1);

    resolveDelete();
    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(confirm).not.toBeDisabled());
    expect(cancel).not.toBeDisabled();
  });
});
