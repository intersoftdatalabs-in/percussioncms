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
import { WorkflowRenameSection } from "../../../main/ts/developer/WorkflowRenameSection";

vi.mock("../../../main/ts/api/developer/workflowsApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/workflowsApi")
  >();
  return {
    ...actual,
    renameWorkflow: vi.fn(),
  };
});

const renameWorkflow = workflowsApi.renameWorkflow as ReturnType<typeof vi.fn>;

type I18NWindow = { I18N?: { message: (key: string) => string } };
const originalI18N = (window as unknown as I18NWindow).I18N;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

type SectionProps = React.ComponentProps<typeof WorkflowRenameSection>;

function renderSection(overrides?: Partial<SectionProps>) {
  const props: SectionProps = {
    name: "Nightly QA",
    detailName: "Nightly QA",
    defaultWorkflow: false,
    inflight: { current: false },
    onRenamedSuccess: vi.fn(),
    ...overrides,
  };
  const result = render(<WorkflowRenameSection {...props} />);
  return { ...result, props };
}

describe("WorkflowRenameSection", () => {
  beforeEach(() => {
    (window as unknown as I18NWindow).I18N = { message: (key: string) => key };
    renameWorkflow.mockReset();
  });

  afterEach(() => {
    (window as unknown as I18NWindow).I18N = originalI18N;
  });

  it.each([
    { name: "Simple Workflow", detailName: "Simple Workflow", defaultWorkflow: false },
    { name: "Default Workflow", detailName: "Default Workflow", defaultWorkflow: false },
    { name: "Local Content", detailName: "Local Content", defaultWorkflow: false },
    { name: "localcontent", detailName: "localcontent", defaultWorkflow: false },
    { name: "Nightly QA", detailName: "Nightly QA", defaultWorkflow: true },
  ])(
    "shows the rename-unavailable message for $detailName (default: $defaultWorkflow)",
    (props) => {
      renderSection(props);
      const notice = screen.getByTestId("developer-wf-rename-unavailable");
      expect(notice.textContent).toBe(DEV_MSG.WF_RENAME_PACKAGED);
      expect(screen.queryByTestId("developer-wf-rename-name")).toBeNull();
      expect(screen.queryByTestId("developer-wf-rename-save")).toBeNull();
      expect(renameWorkflow).not.toHaveBeenCalled();
    },
  );

  it("renders the current name and gates save on valid changed names", () => {
    renderSection();
    const input = screen.getByTestId("developer-wf-rename-name") as HTMLInputElement;
    expect(screen.getByTestId("developer-wf-rename")).toBeTruthy();
    expect(input.value).toBe("Nightly QA");
    expect(input.getAttribute("aria-label")).toBe(DEV_MSG.WF_RENAME_TITLE);
    expect(screen.getByTestId("developer-wf-rename-save")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-rename-cancel")).not.toBeDisabled();
    expect(screen.getByTestId("developer-wf-rename-save").textContent).toBe(
      DEV_MSG.WF_RENAME_SAVE,
    );

    for (const invalid of [
      "",
      "   ",
      "a".repeat(51),
      "bad*name",
      "bad%name",
      "bad/name",
      "Nightly QA ",
    ]) {
      fireEvent.change(input, { target: { value: invalid } });
      expect(screen.getByTestId("developer-wf-rename-save")).toBeDisabled();
    }

    fireEvent.change(input, { target: { value: "Nightly QA 2" } });
    expect(screen.getByTestId("developer-wf-rename-save")).not.toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-wf-rename-cancel"));
    expect((screen.getByTestId("developer-wf-rename-name") as HTMLInputElement).value).toBe(
      "Nightly QA",
    );
    expect(screen.getByTestId("developer-wf-rename-save")).toBeDisabled();
    expect(renameWorkflow).not.toHaveBeenCalled();
  });

  it("renames with trimmed input and notifies on success", async () => {
    renameWorkflow.mockResolvedValueOnce({ workflowName: "  Nightly QA 2  " });
    const onRenamedSuccess = vi.fn();
    renderSection({ onRenamedSuccess });
    fireEvent.change(screen.getByTestId("developer-wf-rename-name"), {
      target: { value: "  Nightly QA 2  " },
    });
    fireEvent.click(screen.getByTestId("developer-wf-rename-save"));
    await waitFor(() => {
      expect(renameWorkflow).toHaveBeenCalledWith("Nightly QA", { name: "Nightly QA 2" });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-rename-notice").textContent).toBe(
        DEV_MSG.WF_RENAMED,
      );
    });
    expect(screen.getByTestId("developer-wf-rename-notice").getAttribute("role")).toBe(
      "status",
    );
    expect(screen.getByTestId("developer-wf-rename-notice").getAttribute("aria-live")).toBe(
      "polite",
    );
    expect(onRenamedSuccess).toHaveBeenCalledWith("Nightly QA", "Nightly QA 2");
    expect((screen.getByTestId("developer-wf-rename-name") as HTMLInputElement).value).toBe(
      "Nightly QA 2",
    );
  });

  it("falls back to the trimmed name when detailName is blank and uses next name without server echo", async () => {
    renameWorkflow.mockResolvedValueOnce({ defaultWorkflow: false });
    const onRenamedSuccess = vi.fn();
    renderSection({
      name: "  Trimmed Name  ",
      detailName: "",
      onRenamedSuccess,
    });
    const input = screen.getByTestId("developer-wf-rename-name") as HTMLInputElement;
    expect(input.value).toBe("Trimmed Name");
    fireEvent.change(input, { target: { value: "  Renamed Name  " } });
    fireEvent.click(screen.getByTestId("developer-wf-rename-save"));
    await waitFor(() => {
      expect(renameWorkflow).toHaveBeenCalledWith("Trimmed Name", {
        name: "Renamed Name",
      });
    });
    await waitFor(() => {
      expect(onRenamedSuccess).toHaveBeenCalledWith("Trimmed Name", "Renamed Name");
    });
    expect((screen.getByTestId("developer-wf-rename-name") as HTMLInputElement).value).toBe(
      "Renamed Name",
    );
  });

  it("disables controls while renaming and holds the request in flight", async () => {
    const pending = deferred<{ workflowName?: string }>();
    renameWorkflow.mockReturnValueOnce(pending.promise);
    const inflight = { current: false };
    const onRenamedSuccess = vi.fn();
    renderSection({ inflight, onRenamedSuccess });
    fireEvent.change(screen.getByTestId("developer-wf-rename-name"), {
      target: { value: "Nightly QA 2" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-rename-save"));

    expect(inflight.current).toBe(true);
    expect(screen.getByTestId("developer-wf-rename-name")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-rename-save")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-rename-save").textContent).toBe(
      DEV_MSG.WF_RENAME_BUSY,
    );
    expect(screen.getByTestId("developer-wf-rename-cancel")).toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-wf-rename-save"));
    expect(renameWorkflow).toHaveBeenCalledTimes(1);

    pending.resolve({ workflowName: "Nightly QA 2" });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-rename-notice")).toBeTruthy();
    });
    expect(inflight.current).toBe(false);
    expect(screen.getByTestId("developer-wf-rename-name")).not.toBeDisabled();
    expect(screen.getByTestId("developer-wf-rename-cancel")).not.toBeDisabled();
    expect(screen.getByTestId("developer-wf-rename-save").textContent).toBe(
      DEV_MSG.WF_RENAME_SAVE,
    );
    expect(onRenamedSuccess).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ status: 409, statusText: "Conflict", body: "already exists" }, DEV_MSG.WF_DUPLICATE],
    [{ status: 400, statusText: "Bad Request", body: null }, DEV_MSG.WF_INVALID_NAME],
    [{ status: 403, statusText: "Forbidden", body: null }, DEV_MSG.WF_RENAME_PACKAGED],
    [{ status: 404, statusText: "Not Found", body: null }, DEV_MSG.WF_NOT_FOUND],
    [{ status: 500, statusText: "Internal Server Error", body: null }, DEV_MSG.WF_RENAME_ERROR],
    [new Error("network down"), DEV_MSG.WF_RENAME_ERROR],
    ["boom", DEV_MSG.WF_RENAME_ERROR],
  ])("maps rename failure %# without claiming success", async (error, expected) => {
    renameWorkflow.mockRejectedValueOnce(error);
    const inflight = { current: false };
    const onRenamedSuccess = vi.fn();
    renderSection({ inflight, onRenamedSuccess });
    fireEvent.change(screen.getByTestId("developer-wf-rename-name"), {
      target: { value: "Nightly QA 2" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-rename-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-rename-error").textContent).toContain(expected);
    expect(screen.getByTestId("developer-wf-rename-error").getAttribute("role")).toBe("alert");
    expect(screen.queryByTestId("developer-wf-rename-notice")).toBeNull();
    expect(onRenamedSuccess).not.toHaveBeenCalled();
    expect(inflight.current).toBe(false);
    expect(screen.getByTestId("developer-wf-rename-name")).not.toBeDisabled();
    expect(screen.getByTestId("developer-wf-rename-save").textContent).toBe(
      DEV_MSG.WF_RENAME_SAVE,
    );
  });

  it("gates the input and save behind fieldsLocked and respects an in-flight aggregate save", () => {
    const inflight = { current: false };
    const { rerender, props } = renderSection({ inflight });
    fireEvent.change(screen.getByTestId("developer-wf-rename-name"), {
      target: { value: "Nightly QA 2" },
    });
    expect(screen.getByTestId("developer-wf-rename-save")).not.toBeDisabled();

    inflight.current = true;
    fireEvent.click(screen.getByTestId("developer-wf-rename-save"));
    expect(renameWorkflow).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-wf-rename-save").textContent).toBe(
      DEV_MSG.WF_RENAME_SAVE,
    );
    inflight.current = false;

    rerender(<WorkflowRenameSection {...props} fieldsLocked />);
    expect(screen.getByTestId("developer-wf-rename-name")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-rename-save")).toBeDisabled();
  });

  it("discards the draft and clears messages when cancelToken increments", async () => {
    renameWorkflow.mockRejectedValueOnce({ status: 400, statusText: "Bad Request", body: null });
    const { rerender, props } = renderSection();
    fireEvent.change(screen.getByTestId("developer-wf-rename-name"), {
      target: { value: "Nightly QA 2" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-rename-error")).toBeTruthy();
    });

    rerender(<WorkflowRenameSection {...props} cancelToken={1} />);
    await waitFor(() => {
      expect(screen.queryByTestId("developer-wf-rename-error")).toBeNull();
    });
    expect((screen.getByTestId("developer-wf-rename-name") as HTMLInputElement).value).toBe(
      "Nightly QA",
    );
    expect(screen.queryByTestId("developer-wf-rename-notice")).toBeNull();
    expect(screen.getByTestId("developer-wf-rename-save")).toBeDisabled();
  });

  it("clears error and notice when the draft changes and resets on prop name updates", async () => {
    renameWorkflow.mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: null });
    const { rerender, props } = renderSection();
    const input = () => screen.getByTestId("developer-wf-rename-name") as HTMLInputElement;
    fireEvent.change(input(), { target: { value: "Nightly QA 2" } });
    fireEvent.click(screen.getByTestId("developer-wf-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-rename-error")).toBeTruthy();
    });
    fireEvent.change(input(), { target: { value: "Nightly QA 3" } });
    expect(screen.queryByTestId("developer-wf-rename-error")).toBeNull();

    renameWorkflow.mockResolvedValueOnce({ workflowName: "Nightly QA 3" });
    fireEvent.click(screen.getByTestId("developer-wf-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-rename-notice")).toBeTruthy();
    });
    fireEvent.change(input(), { target: { value: "Nightly QA 4" } });
    expect(screen.queryByTestId("developer-wf-rename-notice")).toBeNull();

    rerender(
      <WorkflowRenameSection
        {...props}
        name="Updated Workflow"
        detailName="Updated Workflow"
      />,
    );
    expect(input().value).toBe("Updated Workflow");
    renameWorkflow.mockResolvedValueOnce({ workflowName: "Updated Workflow 2" });
    fireEvent.change(input(), { target: { value: "Updated Workflow 2" } });
    fireEvent.click(screen.getByTestId("developer-wf-rename-save"));
    await waitFor(() => {
      expect(renameWorkflow).toHaveBeenLastCalledWith("Updated Workflow", {
        name: "Updated Workflow 2",
      });
    });
  });
});
