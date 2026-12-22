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
  CONTENT_LIST_DESCRIPTION_MAX_LENGTH,
  CONTENT_LIST_DESCRIPTION_TOO_LONG,
} from "@/publishing/contentListDescription";
import { ContentListDescriptionPanel } from "@/publishing/design/ContentListDescriptionPanel";

vi.mock("@/api/publishing/designApi", () => ({
  updateContentList: vi.fn(),
}));

const updateMock = vi.mocked(updateContentList);

const modern: ContentListSummary = {
  contentListId: "5",
  name: "NightCl",
  description: "old notes",
  listType: "modern",
  generator: "sys_Search",
  itemFilterName: "public",
};

const legacy: ContentListSummary = {
  contentListId: "8",
  name: "LegacyCl",
  description: "legacy notes",
  listType: "legacy",
  url: "/Rhythmyx/legacyList",
};

function renderPanel(contentList: ContentListSummary = modern) {
  const onSaved = vi.fn();
  const onCancel = vi.fn();
  render(
    <ContentListDescriptionPanel
      contentList={contentList}
      onSaved={onSaved}
      onCancel={onCancel}
    />,
  );
  return { onSaved, onCancel };
}

describe("ContentListDescriptionPanel", () => {
  beforeEach(() => {
    updateMock.mockReset();
  });

  it("renders the read-only summary and prefilled modern generator", () => {
    renderPanel();
    expect(screen.getByText("Content list description")).toBeTruthy();
    expect(screen.getByTestId("contentlist-description-name")).toHaveTextContent(
      "NightCl",
    );
    expect(screen.getByTestId("contentlist-description-type")).toHaveTextContent(
      "modern",
    );
    expect(screen.getByTestId("contentlist-description-source")).toHaveTextContent(
      "sys_Search",
    );
    expect(screen.getByTestId("contentlist-description-filter")).toHaveTextContent(
      "public",
    );
    expect(
      (screen.getByTestId("contentlist-description-input") as HTMLInputElement)
        .value,
    ).toBe("old notes");
  });

  it("shows the legacy URL source and no item filter label when unset", () => {
    renderPanel(legacy);
    expect(screen.getByTestId("contentlist-description-source")).toHaveTextContent(
      "/Rhythmyx/legacyList",
    );
    expect(screen.getByTestId("contentlist-description-filter")).toHaveTextContent(
      "No item filter",
    );
  });

  it("rejects an overlong description before calling the server", async () => {
    renderPanel();
    fireEvent.change(screen.getByTestId("contentlist-description-input"), {
      target: {
        value: "d".repeat(CONTENT_LIST_DESCRIPTION_MAX_LENGTH + 1),
      },
    });
    fireEvent.click(screen.getByTestId("contentlist-description-save"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      CONTENT_LIST_DESCRIPTION_TOO_LONG,
    );
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("does not call the server when the content list has no id", () => {
    renderPanel({ ...modern, contentListId: undefined });
    fireEvent.click(screen.getByTestId("contentlist-description-save"));
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("saves the trimmed description body only and reports the value", async () => {
    updateMock.mockResolvedValue({});
    const { onSaved } = renderPanel();
    fireEvent.change(screen.getByTestId("contentlist-description-input"), {
      target: { value: "  new notes  " },
    });
    fireEvent.click(screen.getByTestId("contentlist-description-save"));
    await waitFor(() => {
      expect(updateMock).toHaveBeenCalledWith("5", {
        description: "new notes",
      });
    });
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith("new notes"));
    const body = updateMock.mock.calls[0][1];
    expect(body).not.toHaveProperty("name");
    expect(body).not.toHaveProperty("listType");
    expect(body).not.toHaveProperty("generator");
    expect(body).not.toHaveProperty("itemFilterId");
  });

  it("clears the description with an empty string", async () => {
    updateMock.mockResolvedValue({});
    const { onSaved } = renderPanel();
    fireEvent.change(screen.getByTestId("contentlist-description-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("contentlist-description-save"));
    await waitFor(() => {
      expect(updateMock).toHaveBeenCalledWith("5", { description: "" });
    });
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(""));
  });

  it("calls onCancel from the cancel button and Escape", () => {
    const { onCancel } = renderPanel();
    fireEvent.click(screen.getByTestId("contentlist-description-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByTestId("contentlist-description-input"), {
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
    fireEvent.change(screen.getByTestId("contentlist-description-input"), {
      target: { value: "new notes" },
    });
    fireEvent.click(screen.getByTestId("contentlist-description-save"));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(pattern);
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByTestId("contentlist-description-form")).toBeTruthy();
    expect(
      screen.getByTestId("contentlist-description-save"),
    ).not.toBeDisabled();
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
    fireEvent.change(screen.getByTestId("contentlist-description-input"), {
      target: { value: "new notes" },
    });
    fireEvent.click(screen.getByTestId("contentlist-description-save"));

    const save = screen.getByTestId("contentlist-description-save");
    const cancel = screen.getByTestId("contentlist-description-cancel");
    expect(save).toBeDisabled();
    expect(cancel).toBeDisabled();
    fireEvent.click(save);
    fireEvent.keyDown(screen.getByTestId("contentlist-description-input"), {
      key: "Escape",
    });
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();

    resolveSave({});
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith("new notes"));
    await waitFor(() => expect(save).not.toBeDisabled());
    expect(cancel).not.toBeDisabled();
  });
});
