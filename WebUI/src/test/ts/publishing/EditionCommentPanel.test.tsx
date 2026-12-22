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
import { updateEdition } from "@/api/publishing/designApi";
import type { EditionSummary } from "@/api/publishing/designApi";
import { EditionCommentPanel } from "@/publishing/design/EditionCommentPanel";

vi.mock("@/api/publishing/designApi", () => ({
  updateEdition: vi.fn(),
}));

const updateMock = vi.mocked(updateEdition);

const edition: EditionSummary = {
  editionId: "12",
  name: "NightEd",
  siteId: "1",
  comment: "old comment",
  priority: 2,
};

function renderPanel(value: EditionSummary = edition) {
  const onSaved = vi.fn();
  const onCancel = vi.fn();
  render(
    <EditionCommentPanel
      edition={value}
      onSaved={onSaved}
      onCancel={onCancel}
    />,
  );
  return { onSaved, onCancel };
}

describe("EditionCommentPanel", () => {
  beforeEach(() => {
    updateMock.mockReset();
  });

  it("renders the read-only name and priority and prefilled comment", () => {
    renderPanel();
    expect(screen.getByText("Edition comment")).toBeTruthy();
    expect(screen.getByTestId("edition-comment-name")).toHaveTextContent(
      "NightEd",
    );
    expect(screen.getByTestId("edition-comment-priority")).toHaveTextContent(
      "2",
    );
    expect(
      (screen.getByTestId("edition-comment-input") as HTMLInputElement).value,
    ).toBe("old comment");
  });

  it("renders a blank priority when the edition has none", () => {
    renderPanel({ ...edition, priority: undefined, comment: undefined });
    expect(screen.getByTestId("edition-comment-priority")).toHaveTextContent("");
    expect(
      (screen.getByTestId("edition-comment-input") as HTMLInputElement).value,
    ).toBe("");
  });

  it("saves the trimmed comment body only and reports the value", async () => {
    updateMock.mockResolvedValue({});
    const { onSaved } = renderPanel();
    fireEvent.change(screen.getByTestId("edition-comment-input"), {
      target: { value: "  new comment  " },
    });
    fireEvent.click(screen.getByTestId("edition-comment-save"));
    await waitFor(() => {
      expect(updateMock).toHaveBeenCalledWith("12", {
        comment: "new comment",
      });
    });
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith("new comment"));
    const body = updateMock.mock.calls[0][1];
    expect(body).not.toHaveProperty("name");
    expect(body).not.toHaveProperty("priority");
    expect(body).not.toHaveProperty("siteId");
  });

  it("clears the comment when the field is blank", async () => {
    updateMock.mockResolvedValue({});
    const { onSaved } = renderPanel();
    fireEvent.change(screen.getByTestId("edition-comment-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("edition-comment-save"));
    await waitFor(() => {
      expect(updateMock).toHaveBeenCalledWith("12", { comment: "" });
    });
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(""));
  });

  it("does not call the server when the edition has no id", () => {
    renderPanel({ ...edition, editionId: undefined });
    fireEvent.click(screen.getByTestId("edition-comment-save"));
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("calls onCancel without saving", () => {
    const { onCancel } = renderPanel();
    fireEvent.click(screen.getByTestId("edition-comment-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it.each([
    [403, "Publish Forbidden", /Forbidden|403/i],
    [409, "Edition name already exists", /Edition name already exists/i],
    [400, "Edition comment is invalid", /Edition comment is invalid/i],
    [500, "", /Error|500/i],
  ])("shows the HTTP %s alert and keeps the form", async (status, bodyMessage, pattern) => {
    updateMock.mockRejectedValue({
      status,
      statusText: String(status),
      body: bodyMessage ? { message: bodyMessage } : {},
    });
    const { onSaved } = renderPanel();
    fireEvent.change(screen.getByTestId("edition-comment-input"), {
      target: { value: "new comment" },
    });
    fireEvent.click(screen.getByTestId("edition-comment-save"));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(pattern);
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByTestId("edition-comment-form")).toBeTruthy();
    expect(screen.getByTestId("edition-comment-save")).not.toBeDisabled();
    expect(updateMock).toHaveBeenCalledTimes(1);
  });

  it("disables save/cancel while saving and ignores a repeat click", async () => {
    let resolveSave!: (value: unknown) => void;
    updateMock.mockReturnValue(
      new Promise<unknown>((resolve) => {
        resolveSave = resolve;
      }) as never,
    );
    const { onSaved } = renderPanel();
    fireEvent.change(screen.getByTestId("edition-comment-input"), {
      target: { value: "new comment" },
    });
    fireEvent.click(screen.getByTestId("edition-comment-save"));

    const save = screen.getByTestId("edition-comment-save");
    const cancel = screen.getByTestId("edition-comment-cancel");
    expect(save).toBeDisabled();
    expect(cancel).toBeDisabled();
    fireEvent.click(save);
    expect(updateMock).toHaveBeenCalledTimes(1);

    resolveSave({});
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith("new comment"));
    await waitFor(() => expect(save).not.toBeDisabled());
    expect(cancel).not.toBeDisabled();
  });
});
