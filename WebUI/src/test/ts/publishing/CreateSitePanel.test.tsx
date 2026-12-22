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
import { createSite } from "@/api/developer/sitesApi";
import { message, MSG } from "@/i18n/message";
import { CreateSitePanel } from "@/publishing/components/CreateSitePanel";

vi.mock("@/api/developer/sitesApi", async () => {
  const actual = await vi.importActual<typeof import("@/api/developer/sitesApi")>(
    "@/api/developer/sitesApi",
  );
  return {
    ...actual,
    createSite: vi.fn(),
  };
});

const createMock = vi.mocked(createSite);

function renderPanel(existingNames: readonly string[] = ["OtherSite"]) {
  const onCancel = vi.fn();
  const onCreated = vi.fn();
  render(
    <CreateSitePanel
      existingNames={existingNames}
      onCancel={onCancel}
      onCreated={onCreated}
    />,
  );
  return { onCancel, onCreated };
}

describe("CreateSitePanel", () => {
  beforeEach(() => {
    createMock.mockReset();
  });

  it("renders an empty dialog with save disabled and cancel enabled", () => {
    renderPanel();
    const dialog = screen.getByTestId("publish-site-create");
    expect(dialog).toHaveAttribute("role", "dialog");
    expect(dialog).toHaveAttribute("aria-label", message(MSG.PUBLISH_CREATE_SITE));
    expect(
      (screen.getByTestId("publish-site-create-name") as HTMLInputElement).value,
    ).toBe("");
    expect(screen.getByTestId("publish-site-create-save")).toBeDisabled();
    expect(screen.getByTestId("publish-site-create-cancel")).not.toBeDisabled();
    expect(screen.queryByTestId("publish-site-create-error")).toBeNull();
  });

  it("calls onCancel without a server call", () => {
    const { onCancel, onCreated } = renderPanel();
    fireEvent.click(screen.getByTestId("publish-site-create-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onCreated).not.toHaveBeenCalled();
    expect(createMock).not.toHaveBeenCalled();
  });

  it("enables save only for a valid site name", () => {
    renderPanel();
    const input = screen.getByTestId("publish-site-create-name");
    const save = screen.getByTestId("publish-site-create-save");

    fireEvent.change(input, { target: { value: "   " } });
    expect(save).toBeDisabled();

    fireEvent.change(input, { target: { value: "bad!name" } });
    expect(save).toBeDisabled();

    fireEvent.change(input, { target: { value: "FreshSite" } });
    expect(save).not.toBeDisabled();
  });

  it("rejects an existing site name without calling the server", () => {
    renderPanel(["OtherSite"]);
    fireEvent.change(screen.getByTestId("publish-site-create-name"), {
      target: { value: " othersite " },
    });
    fireEvent.click(screen.getByTestId("publish-site-create-save"));
    expect(screen.getByTestId("publish-site-create-error")).toHaveTextContent(
      message(MSG.PUBLISH_CREATE_SITE_DUPLICATE),
    );
    expect(createMock).not.toHaveBeenCalled();
  });

  it("creates the normalized name and passes the saved site up", async () => {
    createMock.mockResolvedValue({ name: " FreshSite " });
    const { onCreated } = renderPanel();
    fireEvent.change(screen.getByTestId("publish-site-create-name"), {
      target: { value: " FreshSite " },
    });
    fireEvent.click(screen.getByTestId("publish-site-create-save"));
    await waitFor(() => {
      expect(createMock).toHaveBeenCalledWith({ name: "FreshSite" });
    });
    await waitFor(() => {
      expect(onCreated).toHaveBeenCalledWith(
        expect.objectContaining({ name: "FreshSite" }),
      );
    });
  });

  it("shows an error when the server response has no name", async () => {
    createMock.mockResolvedValue({ name: "   " });
    const { onCreated } = renderPanel();
    fireEvent.change(screen.getByTestId("publish-site-create-name"), {
      target: { value: "FreshSite" },
    });
    fireEvent.click(screen.getByTestId("publish-site-create-save"));
    expect(
      await screen.findByTestId("publish-site-create-error"),
    ).toHaveTextContent(message(MSG.PUBLISH_CREATE_SITE_ERROR));
    expect(onCreated).not.toHaveBeenCalled();
  });

  it.each([
    [409, MSG.PUBLISH_CREATE_SITE_DUPLICATE],
    [400, MSG.PUBLISH_CREATE_SITE_INVALID],
    [403, MSG.PUBLISH_CREATE_SITE_FORBIDDEN],
    [500, MSG.PUBLISH_CREATE_SITE_ERROR],
  ])("shows the HTTP %s alert and keeps the panel open", async (status, key) => {
    createMock.mockRejectedValue({
      status,
      statusText: String(status),
      body: {},
    });
    renderPanel();
    fireEvent.change(screen.getByTestId("publish-site-create-name"), {
      target: { value: "FreshSite" },
    });
    fireEvent.click(screen.getByTestId("publish-site-create-save"));
    const alert = await screen.findByTestId("publish-site-create-error");
    expect(alert).toHaveTextContent(message(key));
    expect(alert).toHaveAttribute("role", "alert");
    expect(screen.getByTestId("publish-site-create")).toBeTruthy();
    expect(screen.getByTestId("publish-site-create-save")).not.toBeDisabled();
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it("disables the form while creating and ignores a second click", async () => {
    let resolveCreate!: (value: unknown) => void;
    createMock.mockReturnValue(
      new Promise<unknown>((resolve) => {
        resolveCreate = resolve;
      }) as never,
    );
    const { onCreated } = renderPanel();
    fireEvent.change(screen.getByTestId("publish-site-create-name"), {
      target: { value: "FreshSite" },
    });
    fireEvent.click(screen.getByTestId("publish-site-create-save"));

    const input = screen.getByTestId("publish-site-create-name");
    const save = screen.getByTestId("publish-site-create-save");
    const cancel = screen.getByTestId("publish-site-create-cancel");
    expect(input).toBeDisabled();
    expect(save).toBeDisabled();
    expect(cancel).toBeDisabled();
    fireEvent.click(save);
    expect(createMock).toHaveBeenCalledTimes(1);

    resolveCreate({ name: "FreshSite" });
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    await waitFor(() => expect(save).not.toBeDisabled());
    expect(cancel).not.toBeDisabled();
  });
});
