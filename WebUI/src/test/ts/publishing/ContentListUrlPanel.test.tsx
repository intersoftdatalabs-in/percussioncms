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
import { updateContentList } from "@/api/publishing/designApi";
import type { ContentListSummary } from "@/api/publishing/designApi";
import {
  CONTENT_LIST_URL_MAX_LENGTH,
  CONTENT_LIST_URL_MODERN,
  CONTENT_LIST_URL_REQUIRED,
  CONTENT_LIST_URL_TOO_LONG,
} from "@/publishing/contentListUrl";
import { ContentListUrlPanel } from "@/publishing/design/ContentListUrlPanel";

vi.mock("@/api/publishing/designApi", () => ({
  updateContentList: vi.fn(),
}));

const updateMock = vi.mocked(updateContentList);

const legacy: ContentListSummary = {
  contentListId: "8",
  name: "LegacyCl",
  description: "legacy notes",
  listType: "legacy",
  url: "/Rhythmyx/legacyList",
  itemFilterName: "public",
};

const modern: ContentListSummary = {
  contentListId: "5",
  name: "NightCl",
  description: "Night notes",
  listType: "modern",
  generator: "sys_Search",
};

function renderPanel(contentList: ContentListSummary = legacy) {
  const onSaved = vi.fn();
  const onCancel = vi.fn();
  render(
    <ContentListUrlPanel
      contentList={contentList}
      onSaved={onSaved}
      onCancel={onCancel}
    />,
  );
  return { onSaved, onCancel };
}

describe("ContentListUrlPanel", () => {
  beforeEach(() => {
    updateMock.mockReset();
  });

  it("renders the read-only summary and prefilled legacy URL", () => {
    renderPanel();
    expect(screen.getByText("Legacy content list URL")).toBeTruthy();
    expect(screen.getByTestId("contentlist-url-name")).toHaveTextContent(
      "LegacyCl",
    );
    expect(screen.getByTestId("contentlist-url-description")).toHaveTextContent(
      "legacy notes",
    );
    expect(screen.getByTestId("contentlist-url-type")).toHaveTextContent(
      "legacy",
    );
    expect(screen.getByTestId("contentlist-url-filter")).toHaveTextContent(
      "public",
    );
    expect(
      (screen.getByTestId("contentlist-url-input") as HTMLInputElement).value,
    ).toBe("/Rhythmyx/legacyList");
  });

  it("shows the no-filter label when the list has none", () => {
    renderPanel({ ...legacy, itemFilterName: undefined, itemFilterId: "" });
    expect(screen.getByTestId("contentlist-url-filter")).toHaveTextContent(
      "No item filter",
    );
  });

  it("rejects save on a modern content list without calling the server", async () => {
    renderPanel(modern);
    fireEvent.click(screen.getByTestId("contentlist-url-save"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      CONTENT_LIST_URL_MODERN,
    );
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("rejects a blank or overlong URL before calling the server", async () => {
    renderPanel();
    fireEvent.change(screen.getByTestId("contentlist-url-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("contentlist-url-save"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      CONTENT_LIST_URL_REQUIRED,
    );

    fireEvent.change(screen.getByTestId("contentlist-url-input"), {
      target: { value: "u".repeat(CONTENT_LIST_URL_MAX_LENGTH + 1) },
    });
    fireEvent.click(screen.getByTestId("contentlist-url-save"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      CONTENT_LIST_URL_TOO_LONG,
    );
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("does not call the server when the content list has no id", () => {
    renderPanel({ ...legacy, contentListId: undefined });
    fireEvent.click(screen.getByTestId("contentlist-url-save"));
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("saves the trimmed URL body only and reports the value", async () => {
    updateMock.mockResolvedValue({});
    const { onSaved } = renderPanel();
    fireEvent.change(screen.getByTestId("contentlist-url-input"), {
      target: { value: "  /Rhythmyx/night-next  " },
    });
    fireEvent.click(screen.getByTestId("contentlist-url-save"));
    await waitFor(() => {
      expect(updateMock).toHaveBeenCalledWith("8", {
        url: "/Rhythmyx/night-next",
      });
    });
    await waitFor(() =>
      expect(onSaved).toHaveBeenCalledWith("/Rhythmyx/night-next"),
    );
    const body = updateMock.mock.calls[0][1];
    expect(body).not.toHaveProperty("name");
    expect(body).not.toHaveProperty("description");
    expect(body).not.toHaveProperty("listType");
    expect(body).not.toHaveProperty("generator");
    expect(body).not.toHaveProperty("itemFilterId");
  });

  it("calls onCancel from the cancel button and Escape", () => {
    const { onCancel } = renderPanel();
    fireEvent.click(screen.getByTestId("contentlist-url-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByTestId("contentlist-url-input"), {
      key: "Escape",
    });
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it.each([
    [403, "Publish Forbidden", /Forbidden|403/i],
    [409, "Content list name already exists", /Content list name already exists/i],
    [500, "", /Error|500/i],
  ])("shows the HTTP %s alert and keeps the form", async (status, bodyMessage, pattern) => {
    updateMock.mockRejectedValue({
      status,
      statusText: String(status),
      body: bodyMessage ? { message: bodyMessage } : {},
    });
    const { onSaved } = renderPanel();
    fireEvent.change(screen.getByTestId("contentlist-url-input"), {
      target: { value: "/Rhythmyx/night-next" },
    });
    fireEvent.click(screen.getByTestId("contentlist-url-save"));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(pattern);
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByTestId("contentlist-url-form")).toBeTruthy();
    expect(screen.getByTestId("contentlist-url-save")).not.toBeDisabled();
    expect(updateMock).toHaveBeenCalledTimes(1);
  });

  it("disables save/cancel while saving and ignores Escape and a repeat click", async () => {
    let resolveSave!: (value: unknown) => void;
    updateMock.mockReturnValue(
      new Promise<unknown>((resolve) => {
        resolveSave = resolve;
      }) as never,
    );
    const { onSaved, onCancel } = renderPanel();
    fireEvent.change(screen.getByTestId("contentlist-url-input"), {
      target: { value: "/Rhythmyx/night-next" },
    });
    fireEvent.click(screen.getByTestId("contentlist-url-save"));

    const save = screen.getByTestId("contentlist-url-save");
    const cancel = screen.getByTestId("contentlist-url-cancel");
    expect(save).toBeDisabled();
    expect(cancel).toBeDisabled();
    fireEvent.click(save);
    fireEvent.keyDown(screen.getByTestId("contentlist-url-input"), {
      key: "Escape",
    });
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();

    resolveSave({});
    await waitFor(() =>
      expect(onSaved).toHaveBeenCalledWith("/Rhythmyx/night-next"),
    );
    await waitFor(() => expect(save).not.toBeDisabled());
    expect(cancel).not.toBeDisabled();
  });
});
