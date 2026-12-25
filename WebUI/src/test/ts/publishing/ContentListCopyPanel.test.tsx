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
import { copyContentList } from "@/api/publishing/designApi";
import type { ContentListSummary } from "@/api/publishing/designApi";
import { message, MSG } from "@/i18n/message";
import {
  CONTENT_LIST_NAME_MAX_LENGTH,
  CONTENT_LIST_NAME_REQUIRED,
  CONTENT_LIST_NAME_TOO_LONG,
} from "@/publishing/contentListCopy";
import { ContentListCopyPanel } from "@/publishing/design/ContentListCopyPanel";
import { DirtyFormProvider } from "@/publishing/dirtyFormContext";

vi.mock("@/api/publishing/designApi", () => ({
  copyContentList: vi.fn(),
}));

const copyMock = vi.mocked(copyContentList);

const source: ContentListSummary = {
  contentListId: "5",
  name: "NightList",
  listType: "modern",
};

function renderPanel(overrides?: {
  source?: ContentListSummary;
  onCopied?: ReturnType<typeof vi.fn>;
}) {
  const onCancel = vi.fn();
  const onCopied = overrides?.onCopied ?? vi.fn().mockResolvedValue(undefined);
  render(
    <DirtyFormProvider>
      <ContentListCopyPanel
        source={overrides?.source ?? source}
        onCopied={onCopied}
        onCancel={onCancel}
      />
    </DirtyFormProvider>,
  );
  return { onCancel, onCopied };
}

describe("ContentListCopyPanel", () => {
  beforeEach(() => {
    copyMock.mockReset();
  });

  it("renders the source, suggested copy name, and toolbar", () => {
    renderPanel();
    expect(screen.getByTestId("contentlist-copy")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Copy content list" })).toBeTruthy();
    expect(screen.getByText("Source: NightList")).toBeTruthy();
    expect(
      (screen.getByLabelText(/New name/i) as HTMLInputElement).value,
    ).toBe("NightList copy");
    expect(screen.getByTestId("contentlist-copy-submit")).not.toBeDisabled();
    expect(screen.getByTestId("contentlist-copy-cancel")).not.toBeDisabled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("falls back to the content list id when the source has no name", () => {
    renderPanel({ source: { contentListId: "77", listType: "modern" } });
    expect(screen.getByText("Source: 77")).toBeTruthy();
    expect(
      (screen.getByLabelText(/New name/i) as HTMLInputElement).value,
    ).toBe("");
  });

  it("cancel without edits calls onCancel and Escape does the same", async () => {
    const { onCancel } = renderPanel();
    fireEvent.click(screen.getByTestId("contentlist-copy-cancel"));
    await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));

    fireEvent.keyDown(screen.getByLabelText(/New name/i), { key: "Escape" });
    await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId("publishing-dirty-confirm")).toBeNull();
    expect(copyMock).not.toHaveBeenCalled();
  });

  it("asks before discarding a typed name and keeps the form on cancel", async () => {
    const { onCancel } = renderPanel();
    fireEvent.change(screen.getByLabelText(/New name/i), {
      target: { value: "RenamedCopy" },
    });
    fireEvent.click(screen.getByTestId("contentlist-copy-cancel"));
    expect(await screen.findByTestId("publishing-dirty-confirm")).toBeTruthy();
    fireEvent.click(screen.getByTestId("publishing-dirty-confirm-cancel"));
    await waitFor(() =>
      expect(screen.queryByTestId("publishing-dirty-confirm")).toBeNull(),
    );
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByTestId("contentlist-copy")).toBeTruthy();

    fireEvent.click(screen.getByTestId("contentlist-copy-cancel"));
    fireEvent.click(await screen.findByTestId("publishing-dirty-confirm-ok"));
    await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));
    expect(copyMock).not.toHaveBeenCalled();
  });

  it("asks before discarding a typed name on Escape", async () => {
    const { onCancel } = renderPanel();
    fireEvent.change(screen.getByLabelText(/New name/i), {
      target: { value: "RenamedCopy" },
    });
    fireEvent.keyDown(screen.getByLabelText(/New name/i), { key: "Escape" });
    expect(await screen.findByTestId("publishing-dirty-confirm")).toBeTruthy();
    expect(screen.getByTestId("contentlist-copy")).toBeTruthy();
    expect(onCancel).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("publishing-dirty-confirm-ok"));
    await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));
    expect(copyMock).not.toHaveBeenCalled();
  });

  it("rejects a blank or overlong name before calling the server", async () => {
    renderPanel();
    fireEvent.change(screen.getByLabelText(/New name/i), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("contentlist-copy-submit"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      CONTENT_LIST_NAME_REQUIRED,
    );

    fireEvent.change(screen.getByLabelText(/New name/i), {
      target: { value: "n".repeat(CONTENT_LIST_NAME_MAX_LENGTH + 1) },
    });
    fireEvent.click(screen.getByTestId("contentlist-copy-submit"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      CONTENT_LIST_NAME_TOO_LONG,
    );
    expect(copyMock).not.toHaveBeenCalled();
  });

  it("does not call the server when the source lacks an id", () => {
    renderPanel({ source: { name: "NoId", listType: "modern" } });
    fireEvent.click(screen.getByTestId("contentlist-copy-submit"));
    expect(copyMock).not.toHaveBeenCalled();
  });

  it("copies the trimmed name and passes the created list up", async () => {
    const created: ContentListSummary = {
      contentListId: "9",
      name: "FreshList",
      listType: "modern",
    };
    copyMock.mockResolvedValue(created);
    const { onCopied } = renderPanel();
    fireEvent.change(screen.getByLabelText(/New name/i), {
      target: { value: " FreshList " },
    });
    fireEvent.click(screen.getByTestId("contentlist-copy-submit"));
    await waitFor(() => {
      expect(copyMock).toHaveBeenCalledWith({
        sourceContentListId: "5",
        newName: "FreshList",
      });
    });
    await waitFor(() => expect(onCopied).toHaveBeenCalledWith(created));
  });

  it.each([
    [403, "Publish Forbidden", /Forbidden|403/i],
    [409, "Content list name already exists", /Content list name already exists/i],
    [500, "", /Error|500/i],
  ])("shows the HTTP %s alert and keeps the form", async (status, bodyMessage, pattern) => {
    copyMock.mockRejectedValue({
      status,
      statusText: String(status),
      body: bodyMessage ? { message: bodyMessage } : {},
    });
    const { onCopied } = renderPanel();
    fireEvent.change(screen.getByLabelText(/New name/i), {
      target: { value: "FreshList" },
    });
    fireEvent.click(screen.getByTestId("contentlist-copy-submit"));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(pattern);
    expect(onCopied).not.toHaveBeenCalled();
    expect(screen.getByTestId("contentlist-copy")).toBeTruthy();
    expect(screen.getByTestId("contentlist-copy-submit")).not.toBeDisabled();
    expect(copyMock).toHaveBeenCalledTimes(1);
  });

  it("disables submit and cancel while copying and ignores a second click", async () => {
    let resolveCopy!: (value: ContentListSummary) => void;
    copyMock.mockReturnValue(
      new Promise<ContentListSummary>((resolve) => {
        resolveCopy = resolve;
      }),
    );
    const created: ContentListSummary = {
      contentListId: "9",
      name: "FreshList",
      listType: "modern",
    };
    const { onCopied } = renderPanel();
    fireEvent.change(screen.getByLabelText(/New name/i), {
      target: { value: "FreshList" },
    });
    fireEvent.click(screen.getByTestId("contentlist-copy-submit"));

    const submit = screen.getByTestId("contentlist-copy-submit");
    const cancel = screen.getByTestId("contentlist-copy-cancel");
    expect(submit).toBeDisabled();
    expect(cancel).toBeDisabled();
    fireEvent.click(submit);
    expect(copyMock).toHaveBeenCalledTimes(1);

    resolveCopy(created);
    await waitFor(() => expect(onCopied).toHaveBeenCalledWith(created));
    await waitFor(() => expect(submit).not.toBeDisabled());
    expect(cancel).not.toBeDisabled();
  });
});
