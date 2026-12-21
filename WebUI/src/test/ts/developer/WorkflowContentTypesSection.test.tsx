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
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as workflowsApi from "../../../main/ts/api/developer/workflowsApi";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { WorkflowContentTypesSection } from "../../../main/ts/developer/WorkflowContentTypesSection";

vi.mock("../../../main/ts/api/developer/workflowsApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/workflowsApi")
  >();
  return {
    ...actual,
    getWorkflowAllowedContentTypes: vi.fn(),
    setWorkflowAllowedContentTypes: vi.fn(),
  };
});

const getContentTypes = workflowsApi.getWorkflowAllowedContentTypes as ReturnType<typeof vi.fn>;
const setContentTypes = workflowsApi.setWorkflowAllowedContentTypes as ReturnType<typeof vi.fn>;

type I18NWindow = { I18N?: { message: (key: string) => string } };
const originalI18N = (window as unknown as I18NWindow).I18N;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createSaveRef(): React.MutableRefObject<(() => Promise<void>) | null> {
  return { current: null };
}

describe("WorkflowContentTypesSection", () => {
  beforeEach(() => {
    (window as unknown as I18NWindow).I18N = { message: (key: string) => key };
    getContentTypes.mockReset();
    setContentTypes.mockReset();
    getContentTypes.mockResolvedValue([{ name: "percPage", label: "Page" }]);
  });

  afterEach(() => {
    (window as unknown as I18NWindow).I18N = originalI18N;
  });

  it("shows loading then renders allowed content types with labels and names", async () => {
    const pending = deferred<Array<{ name?: string; label?: string; guid?: { stringValue?: string } }>>();
    getContentTypes.mockReturnValueOnce(pending.promise);
    const onDirtyChange = vi.fn();
    const onBusyChange = vi.fn();
    render(
      <WorkflowContentTypesSection
        name="Nightly QA"
        onDirtyChange={onDirtyChange}
        onBusyChange={onBusyChange}
      />,
    );
    expect(screen.getByTestId("developer-wf-ct-loading").textContent).toBe(DEV_MSG.WF_CT_LOADING);
    expect(screen.getByTestId("developer-wf-ct-add-name")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-ct-add")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-ct-save")).toBeDisabled();

    pending.resolve([
      { name: "percPage", label: "Page" },
      { name: "2-1-100", guid: { stringValue: "2-1-100" } },
    ]);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-row-0")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-wf-ct-loading")).toBeNull();
    expect(screen.getByTestId("developer-wf-ct-row-0").textContent).toContain("Page");
    expect(screen.getByTestId("developer-wf-ct-row-0").textContent).toContain("percPage");
    expect(screen.getByTestId("developer-wf-ct-row-1").textContent).toContain("2-1-100");
    expect(
      screen.getByLabelText(`${DEV_MSG.CT_ASSOC_REMOVE} percPage`),
    ).toBeTruthy();
    expect(getContentTypes).toHaveBeenCalledWith("Nightly QA");
    expect(screen.getByTestId("developer-wf-ct-add-name")).not.toBeDisabled();
    expect(screen.getByTestId("developer-wf-ct-save")).toBeDisabled();
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
    expect(onBusyChange).toHaveBeenLastCalledWith(false);
  });

  it("renders the empty state when no content types are associated", async () => {
    getContentTypes.mockResolvedValueOnce([]);
    render(<WorkflowContentTypesSection name="Empty WF" />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-ct-empty").textContent).toBe(DEV_MSG.WF_NONE);
    expect(screen.getByTestId("developer-wf-ct-save")).toBeDisabled();
  });

  it("shows the load error fallback without blocking the add editor", async () => {
    getContentTypes.mockRejectedValueOnce({ status: 500, statusText: "Internal Server Error", body: null });
    render(<WorkflowContentTypesSection name="Nightly QA" />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-ct-error").textContent).toContain(
      DEV_MSG.WF_CT_LOAD_ERROR,
    );
    expect(screen.getByTestId("developer-wf-ct-error").getAttribute("role")).toBe("alert");
    expect(screen.getByTestId("developer-wf-ct-empty")).toBeTruthy();
    expect(screen.queryByTestId("developer-wf-ct-loading")).toBeNull();
    expect(screen.getByTestId("developer-wf-ct-add-name")).not.toBeDisabled();
  });

  it("validates input, rejects duplicates, and adds via button and Enter", async () => {
    getContentTypes.mockResolvedValueOnce([{ name: "percPage", label: "Page" }]);
    const onDirtyChange = vi.fn();
    render(<WorkflowContentTypesSection name="Nightly QA" onDirtyChange={onDirtyChange} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-row-0")).toBeTruthy();
    });

    const input = screen.getByTestId("developer-wf-ct-add-name") as HTMLInputElement;
    const addButton = screen.getByTestId("developer-wf-ct-add") as HTMLButtonElement;
    expect(addButton).toBeDisabled();

    fireEvent.change(input, { target: { value: "bad name" } });
    expect(screen.getByTestId("developer-wf-ct-name-invalid").textContent).toBe(
      DEV_MSG.WF_CT_NAME_INVALID,
    );
    expect(addButton).toBeDisabled();

    fireEvent.change(input, { target: { value: "percImage" } });
    expect(screen.queryByTestId("developer-wf-ct-name-invalid")).toBeNull();
    expect(addButton).not.toBeDisabled();
    fireEvent.click(addButton);

    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-row-1").textContent).toContain("percImage");
    });
    expect(input.value).toBe("");
    expect(screen.getByTestId("developer-wf-ct-save")).not.toBeDisabled();
    await waitFor(() => {
      expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    });

    fireEvent.change(input, { target: { value: "PERCPAGE" } });
    fireEvent.click(addButton);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-error").textContent).toBe(DEV_MSG.WF_CT_DUP);
    });
    expect(screen.queryByTestId("developer-wf-ct-row-2")).toBeNull();

    fireEvent.change(input, { target: { value: "  percVideo  " } });
    expect(screen.queryByTestId("developer-wf-ct-error")).toBeNull();
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-row-2").textContent).toContain("percVideo");
    });
    expect(input.value).toBe("");
  });

  it("treats a Percussion GUID as valid input and dedupes by GUID", async () => {
    getContentTypes.mockResolvedValueOnce([
      { name: "percPage", guid: { stringValue: "2-1-100" } },
    ]);
    setContentTypes.mockImplementation(async (_id: string, body: { allowedContentTypes: unknown[] }) => body.allowedContentTypes);
    render(<WorkflowContentTypesSection name="Nightly QA" />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-row-0")).toBeTruthy();
    });
    const input = screen.getByTestId("developer-wf-ct-add-name") as HTMLInputElement;
    const addButton = screen.getByTestId("developer-wf-ct-add") as HTMLButtonElement;

    fireEvent.change(input, { target: { value: "2-1-100" } });
    expect(addButton).not.toBeDisabled();
    fireEvent.click(addButton);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-error").textContent).toBe(DEV_MSG.WF_CT_DUP);
    });
    expect(screen.queryByTestId("developer-wf-ct-row-1")).toBeNull();

    fireEvent.change(input, { target: { value: "2-1-200" } });
    fireEvent.click(addButton);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-row-1").textContent).toContain("2-1-200");
    });
    fireEvent.click(screen.getByTestId("developer-wf-ct-save"));
    await waitFor(() => {
      expect(setContentTypes).toHaveBeenCalledWith("Nightly QA", {
        allowedContentTypes: [
          { name: "percPage", guid: { stringValue: "2-1-100" } },
          { name: "2-1-200", guid: { stringValue: "2-1-200" } },
        ],
      });
    });
  });

  it("saves the replace body, disables controls while busy, and shows success notice", async () => {
    getContentTypes.mockResolvedValueOnce([{ name: "percPage", label: "Page" }]);
    const pending = deferred<Array<{ name?: string }>>();
    setContentTypes.mockReturnValueOnce(pending.promise);
    const onBusyChange = vi.fn();
    const onDirtyChange = vi.fn();
    render(
      <WorkflowContentTypesSection
        name="Nightly QA"
        onBusyChange={onBusyChange}
        onDirtyChange={onDirtyChange}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-row-0")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-wf-ct-add-name"), {
      target: { value: "percImage" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-ct-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-row-1")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-ct-save"));

    await waitFor(() => {
      expect(setContentTypes).toHaveBeenCalledWith("Nightly QA", {
        allowedContentTypes: [{ name: "percPage" }, { name: "percImage" }],
      });
    });
    expect(screen.getByTestId("developer-wf-ct-save").textContent).toBe(DEV_MSG.WF_CT_SAVING);
    expect(screen.getByTestId("developer-wf-ct-save")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-ct-add-name")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-ct-add")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-ct-remove-0")).toBeDisabled();
    expect(onBusyChange).toHaveBeenLastCalledWith(true);

    pending.resolve([{ name: "percPage" }, { name: "percImage" }]);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-notice").textContent).toBe(
        DEV_MSG.WF_CT_SAVE_SUCCESS,
      );
    });
    expect(screen.getByTestId("developer-wf-ct-notice").getAttribute("role")).toBe("status");
    expect(screen.getByTestId("developer-wf-ct-notice").getAttribute("aria-live")).toBe("polite");
    expect(screen.getByTestId("developer-wf-ct-save").textContent).toBe(DEV_MSG.WF_CT_SAVE);
    expect(screen.getByTestId("developer-wf-ct-save")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-ct-add-name")).not.toBeDisabled();
    expect(onBusyChange).toHaveBeenLastCalledWith(false);
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it("removes rows and saves an empty list to clear associations", async () => {
    getContentTypes.mockResolvedValueOnce([
      { name: "percPage", label: "Page" },
      { name: "percImage" },
    ]);
    setContentTypes.mockImplementation(async (_id: string, body: { allowedContentTypes: unknown[] }) => body.allowedContentTypes);
    render(<WorkflowContentTypesSection name="Nightly QA" />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-row-1")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-ct-remove-0"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-wf-ct-row-1")).toBeNull();
    });
    fireEvent.click(screen.getByTestId("developer-wf-ct-save"));
    await waitFor(() => {
      expect(setContentTypes).toHaveBeenCalledWith("Nightly QA", {
        allowedContentTypes: [{ name: "percImage" }],
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-save")).toBeDisabled();
    });

    fireEvent.click(screen.getByTestId("developer-wf-ct-remove-0"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-empty")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-ct-save"));
    await waitFor(() => {
      expect(setContentTypes).toHaveBeenLastCalledWith("Nightly QA", {
        allowedContentTypes: [],
      });
    });
    expect(screen.getByTestId("developer-wf-ct-notice").textContent).toBe(
      DEV_MSG.WF_CT_SAVE_SUCCESS,
    );
  });

  it("surfaces save errors and keeps the edited draft dirty", async () => {
    getContentTypes.mockResolvedValueOnce([{ name: "percPage" }]);
    setContentTypes.mockRejectedValueOnce({ status: 500, statusText: "Internal Server Error", body: null });
    render(<WorkflowContentTypesSection name="Nightly QA" />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-row-0")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-wf-ct-add-name"), {
      target: { value: "percImage" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-ct-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-row-1")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-ct-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-ct-error").textContent).toContain(
      DEV_MSG.WF_CT_SAVE_ERROR,
    );
    expect(screen.queryByTestId("developer-wf-ct-notice")).toBeNull();
    expect(screen.getByTestId("developer-wf-ct-row-1")).toBeTruthy();
    expect(screen.getByTestId("developer-wf-ct-save")).not.toBeDisabled();
    expect(screen.getByTestId("developer-wf-ct-add-name")).not.toBeDisabled();
  });

  it("discards drafts and clears errors when cancelToken increments", async () => {
    getContentTypes.mockResolvedValueOnce([{ name: "percPage" }]);
    const onDirtyChange = vi.fn();
    const { rerender } = render(
      <WorkflowContentTypesSection name="Nightly QA" onDirtyChange={onDirtyChange} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-row-0")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-wf-ct-add-name"), {
      target: { value: "percPage" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-ct-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-error")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-wf-ct-add-name"), {
      target: { value: "percImage" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-ct-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-row-1")).toBeTruthy();
    });

    rerender(<WorkflowContentTypesSection name="Nightly QA" cancelToken={1} onDirtyChange={onDirtyChange} />);
    await waitFor(() => {
      expect(screen.queryByTestId("developer-wf-ct-row-1")).toBeNull();
    });
    expect(screen.getByTestId("developer-wf-ct-row-0")).toBeTruthy();
    expect(screen.getByTestId("developer-wf-ct-add-name")).toHaveValue("");
    expect(screen.queryByTestId("developer-wf-ct-error")).toBeNull();
    expect(screen.queryByTestId("developer-wf-ct-notice")).toBeNull();
    expect(screen.getByTestId("developer-wf-ct-save")).toBeDisabled();
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it("gates inputs, add, remove, and save when fieldsLocked or toolbarBusy is set", async () => {
    getContentTypes.mockResolvedValueOnce([{ name: "percPage" }]);
    const { rerender } = render(<WorkflowContentTypesSection name="Nightly QA" fieldsLocked />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-row-0")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-ct-add-name")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-ct-add")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-ct-remove-0")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-ct-save")).toBeDisabled();

    rerender(<WorkflowContentTypesSection name="Nightly QA" toolbarBusy />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-row-0")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-ct-add-name")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-ct-add")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-ct-remove-0")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-ct-save")).toBeDisabled();
  });

  it("saveRef saves only when dirty and resets the baseline on success", async () => {
    getContentTypes.mockResolvedValueOnce([{ name: "percPage" }]);
    setContentTypes.mockImplementation(async (_id: string, body: { allowedContentTypes: Array<{ name?: string }> }) => body.allowedContentTypes);
    const saveRef = createSaveRef();
    render(<WorkflowContentTypesSection name="Nightly QA" saveRef={saveRef} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-row-0")).toBeTruthy();
    });
    expect(saveRef.current).toBeTypeOf("function");
    await saveRef.current?.();
    expect(setContentTypes).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("developer-wf-ct-add-name"), {
      target: { value: "percImage" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-ct-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-row-1")).toBeTruthy();
    });
    await saveRef.current?.();
    expect(setContentTypes).toHaveBeenCalledWith("Nightly QA", {
      allowedContentTypes: [{ name: "percPage" }, { name: "percImage" }],
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-save")).toBeDisabled();
    });
  });
});
