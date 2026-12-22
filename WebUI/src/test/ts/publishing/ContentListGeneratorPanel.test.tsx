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
import {
  listContentListGeneratorExtensionNames,
  updateContentList,
} from "@/api/publishing/designApi";
import type { ContentListSummary } from "@/api/publishing/designApi";
import {
  CONTENT_LIST_GENERATOR_MAX_LENGTH,
  CONTENT_LIST_GENERATOR_REQUIRED,
  CONTENT_LIST_GENERATOR_TOO_LONG,
} from "@/publishing/contentListGenerator";
import { ContentListGeneratorPanel } from "@/publishing/design/ContentListGeneratorPanel";

vi.mock("@/api/publishing/designApi", () => ({
  listContentListGeneratorExtensionNames: vi.fn(),
  updateContentList: vi.fn(),
}));

const listNamesMock = vi.mocked(listContentListGeneratorExtensionNames);
const updateMock = vi.mocked(updateContentList);

const modern: ContentListSummary = {
  contentListId: "5",
  name: "NightCl",
  description: "Night notes",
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
  const view = render(
    <ContentListGeneratorPanel
      contentList={contentList}
      onSaved={onSaved}
      onCancel={onCancel}
    />,
  );
  return { onSaved, onCancel, view };
}

describe("ContentListGeneratorPanel", () => {
  beforeEach(() => {
    listNamesMock.mockReset();
    updateMock.mockReset();
    listNamesMock.mockResolvedValue(["sys_Search", "sys_Fast"]);
  });

  it("renders the read-only summary and prefilled generator", async () => {
    renderPanel();
    expect(screen.getByText("Content list generator")).toBeTruthy();
    expect(screen.getByTestId("contentlist-generator-name")).toHaveTextContent(
      "NightCl",
    );
    expect(
      screen.getByTestId("contentlist-generator-description"),
    ).toHaveTextContent("Night notes");
    expect(screen.getByTestId("contentlist-generator-type")).toHaveTextContent(
      "modern",
    );
    expect(screen.getByTestId("contentlist-generator-filter")).toHaveTextContent(
      "public",
    );
    expect(
      (screen.getByTestId("contentlist-generator-input") as HTMLInputElement)
        .value,
    ).toBe("sys_Search");
  });

  it("offers registered generator suggestions in the datalist", async () => {
    const { view } = renderPanel();
    await waitFor(() => {
      const options = Array.from(
        view.container.querySelectorAll(
          "#contentlist-generator-suggestions option",
        ),
      ).map((option) => option.getAttribute("value"));
      expect(options).toEqual(["sys_Search", "sys_Fast"]);
    });
  });

  it("keeps free text usable when suggestions fail to load", async () => {
    listNamesMock.mockRejectedValue(new Error("catalog unavailable"));
    updateMock.mockResolvedValue({});
    const { onSaved, view } = renderPanel();
    await waitFor(() => {
      expect(
        view.container.querySelectorAll(
          "#contentlist-generator-suggestions option",
        ),
      ).toHaveLength(0);
    });
    fireEvent.change(screen.getByTestId("contentlist-generator-input"), {
      target: { value: "sys_FreeText" },
    });
    fireEvent.click(screen.getByTestId("contentlist-generator-save"));
    await waitFor(() => {
      expect(updateMock).toHaveBeenCalledWith("5", {
        generator: "sys_FreeText",
      });
    });
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith("sys_FreeText"));
  });

  it("rejects a legacy content list without calling the server", async () => {
    renderPanel(legacy);
    fireEvent.click(screen.getByTestId("contentlist-generator-save"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A legacy content list does not use a generator",
    );
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("rejects a blank or overlong generator before calling the server", async () => {
    renderPanel();
    fireEvent.change(screen.getByTestId("contentlist-generator-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("contentlist-generator-save"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      CONTENT_LIST_GENERATOR_REQUIRED,
    );

    fireEvent.change(screen.getByTestId("contentlist-generator-input"), {
      target: { value: "g".repeat(CONTENT_LIST_GENERATOR_MAX_LENGTH + 1) },
    });
    fireEvent.click(screen.getByTestId("contentlist-generator-save"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      CONTENT_LIST_GENERATOR_TOO_LONG,
    );
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("does not call the server when the content list has no id", () => {
    renderPanel({ ...modern, contentListId: undefined });
    fireEvent.click(screen.getByTestId("contentlist-generator-save"));
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("saves the trimmed generator body only and reports the value", async () => {
    updateMock.mockResolvedValue({});
    const { onSaved } = renderPanel();
    fireEvent.change(screen.getByTestId("contentlist-generator-input"), {
      target: { value: "  sys_Fast  " },
    });
    fireEvent.click(screen.getByTestId("contentlist-generator-save"));
    await waitFor(() => {
      expect(updateMock).toHaveBeenCalledWith("5", { generator: "sys_Fast" });
    });
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith("sys_Fast"));
    const body = updateMock.mock.calls[0][1];
    expect(body).not.toHaveProperty("name");
    expect(body).not.toHaveProperty("description");
    expect(body).not.toHaveProperty("listType");
    expect(body).not.toHaveProperty("url");
    expect(body).not.toHaveProperty("itemFilterId");
  });

  it("calls onCancel from the cancel button and Escape", () => {
    const { onCancel } = renderPanel();
    fireEvent.click(screen.getByTestId("contentlist-generator-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByTestId("contentlist-generator-input"), {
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
    fireEvent.change(screen.getByTestId("contentlist-generator-input"), {
      target: { value: "sys_Fast" },
    });
    fireEvent.click(screen.getByTestId("contentlist-generator-save"));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(pattern);
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByTestId("contentlist-generator-form")).toBeTruthy();
    expect(screen.getByTestId("contentlist-generator-save")).not.toBeDisabled();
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
    fireEvent.change(screen.getByTestId("contentlist-generator-input"), {
      target: { value: "sys_Fast" },
    });
    fireEvent.click(screen.getByTestId("contentlist-generator-save"));

    const save = screen.getByTestId("contentlist-generator-save");
    const cancel = screen.getByTestId("contentlist-generator-cancel");
    expect(save).toBeDisabled();
    expect(cancel).toBeDisabled();
    fireEvent.click(save);
    fireEvent.keyDown(screen.getByTestId("contentlist-generator-input"), {
      key: "Escape",
    });
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();

    resolveSave({});
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith("sys_Fast"));
    await waitFor(() => expect(save).not.toBeDisabled());
    expect(cancel).not.toBeDisabled();
  });
});
