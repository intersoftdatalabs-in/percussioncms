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
import { EDITION_PRIORITY_OUT_OF_RANGE } from "@/publishing/editionPriority";
import { EDITION_PRIORITY_FORM_DEFAULT } from "@/publishing/editionRename";
import { EditionPriorityPanel } from "@/publishing/design/EditionPriorityPanel";

vi.mock("@/api/publishing/designApi", () => ({
  updateEdition: vi.fn(),
}));

const updateMock = vi.mocked(updateEdition);

const edition: EditionSummary = {
  editionId: "12",
  name: "NightEd",
  siteId: "1",
  comment: "keep-me",
  priority: 2,
};

function renderPanel(value: EditionSummary = edition) {
  const onSaved = vi.fn();
  const onCancel = vi.fn();
  render(
    <EditionPriorityPanel
      edition={value}
      onSaved={onSaved}
      onCancel={onCancel}
    />,
  );
  return { onSaved, onCancel };
}

describe("EditionPriorityPanel", () => {
  beforeEach(() => {
    updateMock.mockReset();
  });

  it("renders the read-only name and comment and prefilled priority", () => {
    renderPanel();
    expect(screen.getByText("Edition priority")).toBeTruthy();
    expect(screen.getByTestId("edition-priority-name")).toHaveTextContent(
      "NightEd",
    );
    expect(screen.getByTestId("edition-priority-comment")).toHaveTextContent(
      "keep-me",
    );
    expect(
      (screen.getByLabelText(/Priority/) as HTMLInputElement).value,
    ).toBe("2");
  });

  it("defaults the input when the edition has no priority", () => {
    renderPanel({ ...edition, priority: undefined, comment: undefined });
    expect(
      (screen.getByLabelText(/Priority/) as HTMLInputElement).value,
    ).toBe(String(EDITION_PRIORITY_FORM_DEFAULT));
    expect(screen.getByTestId("edition-priority-comment")).toHaveTextContent("");
  });

  it.each(["", "0", "6", "abc", "2.5"])(
    "rejects out-of-range priority %j without calling the server",
    async (value) => {
      renderPanel();
      fireEvent.change(screen.getByLabelText(/Priority/), {
        target: { value },
      });
      fireEvent.click(screen.getByTestId("edition-priority-save"));
      expect(await screen.findByRole("alert")).toHaveTextContent(
        EDITION_PRIORITY_OUT_OF_RANGE,
      );
      expect(updateMock).not.toHaveBeenCalled();
    },
  );

  it("saves the numeric priority body only and reports the value", async () => {
    updateMock.mockResolvedValue({});
    const { onSaved } = renderPanel();
    fireEvent.change(screen.getByLabelText(/Priority/), {
      target: { value: " 5 " },
    });
    fireEvent.click(screen.getByTestId("edition-priority-save"));
    await waitFor(() => {
      expect(updateMock).toHaveBeenCalledWith("12", { priority: 5 });
    });
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(5));
    const body = updateMock.mock.calls[0][1];
    expect(body).not.toHaveProperty("name");
    expect(body).not.toHaveProperty("comment");
    expect(body).not.toHaveProperty("siteId");
  });

  it("does not call the server when the edition has no id", () => {
    renderPanel({ ...edition, editionId: undefined });
    fireEvent.click(screen.getByTestId("edition-priority-save"));
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("calls onCancel without saving", () => {
    const { onCancel } = renderPanel();
    fireEvent.click(screen.getByTestId("edition-priority-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it.each([
    [403, "Publish Forbidden", /Forbidden|403/i],
    [409, "Edition name already exists", /Edition name already exists/i],
    [400, "Edition priority must be from 1 to 5", /1 to 5/i],
    [500, "", /Error|500/i],
  ])("shows the HTTP %s alert and keeps the form", async (status, bodyMessage, pattern) => {
    updateMock.mockRejectedValue({
      status,
      statusText: String(status),
      body: bodyMessage ? { message: bodyMessage } : {},
    });
    const { onSaved } = renderPanel();
    fireEvent.click(screen.getByTestId("edition-priority-save"));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(pattern);
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByTestId("edition-priority-form")).toBeTruthy();
    expect(screen.getByTestId("edition-priority-save")).not.toBeDisabled();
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
    fireEvent.click(screen.getByTestId("edition-priority-save"));

    const save = screen.getByTestId("edition-priority-save");
    const cancel = screen.getByTestId("edition-priority-cancel");
    expect(save).toBeDisabled();
    expect(cancel).toBeDisabled();
    fireEvent.click(save);
    expect(updateMock).toHaveBeenCalledTimes(1);

    resolveSave({});
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(2));
    await waitFor(() => expect(save).not.toBeDisabled());
    expect(cancel).not.toBeDisabled();
  });
});
