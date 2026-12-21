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
import { WorkflowDescriptionSection } from "../../../main/ts/developer/WorkflowDescriptionSection";

vi.mock("../../../main/ts/api/developer/workflowsApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/workflowsApi")
  >();
  return {
    ...actual,
    updateWorkflow: vi.fn(),
  };
});

const updateWorkflow = workflowsApi.updateWorkflow as ReturnType<typeof vi.fn>;

type I18NWindow = { I18N?: { message: (key: string) => string } };
const originalI18N = (window as unknown as I18NWindow).I18N;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

type SectionProps = React.ComponentProps<typeof WorkflowDescriptionSection>;

function renderSection(overrides?: Partial<SectionProps>) {
  const props: SectionProps = {
    name: "Nightly QA",
    detailName: "Nightly Detail",
    initialDescription: "Initial description",
    inflight: { current: false },
    onDescriptionUpdated: vi.fn(),
    ...overrides,
  };
  const result = render(<WorkflowDescriptionSection {...props} />);
  return { ...result, props };
}

describe("WorkflowDescriptionSection", () => {
  beforeEach(() => {
    (window as unknown as I18NWindow).I18N = { message: (key: string) => key };
    updateWorkflow.mockReset();
  });

  afterEach(() => {
    (window as unknown as I18NWindow).I18N = originalI18N;
  });

  it("renders the initial draft and gates save on dirty edits", () => {
    const onDirtyChange = vi.fn();
    renderSection({ onDirtyChange });
    const input = screen.getByTestId("developer-wf-description-input") as HTMLInputElement;
    expect(screen.getByTestId("developer-wf-description-editor")).toBeTruthy();
    expect(screen.getByRole("heading").textContent).toBe(
      DEV_MSG.WF_DETAIL_DESCRIPTION_EDIT_LABEL,
    );
    expect(input.value).toBe("Initial description");
    expect(input.getAttribute("aria-label")).toBe(DEV_MSG.WF_DETAIL_DESCRIPTION_EDIT_LABEL);
    expect(screen.getByTestId("developer-wf-description-save")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-description-save").textContent).toBe(
      DEV_MSG.WF_DETAIL_SAVE,
    );

    fireEvent.change(input, { target: { value: "Edited description" } });
    expect(screen.getByTestId("developer-wf-description-save")).not.toBeDisabled();
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);

    fireEvent.change(input, { target: { value: "Initial description" } });
    expect(screen.getByTestId("developer-wf-description-save")).toBeDisabled();
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
    expect(updateWorkflow).not.toHaveBeenCalled();
  });

  it("saves the draft, disables controls while in flight, and applies the server value", async () => {
    const pending = deferred<{ workflowName?: string; workflowDescription?: string }>();
    updateWorkflow.mockReturnValueOnce(pending.promise);
    const inflight = { current: false };
    const onDescriptionUpdated = vi.fn();
    const onDirtyChange = vi.fn();
    renderSection({ inflight, onDescriptionUpdated, onDirtyChange });

    fireEvent.change(screen.getByTestId("developer-wf-description-input"), {
      target: { value: "Edited description" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-description-save"));

    expect(updateWorkflow).toHaveBeenCalledWith("Nightly Detail", {
      name: "Nightly Detail",
      description: "Edited description",
    });
    expect(inflight.current).toBe(true);
    expect(screen.getByTestId("developer-wf-description-input")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-description-save")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-description-save").textContent).toBe(
      DEV_MSG.WF_DETAIL_SAVING,
    );

    pending.resolve({
      workflowName: "Nightly Renamed",
      workflowDescription: "Server value",
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-description-notice").textContent).toBe(
        DEV_MSG.WF_DETAIL_SAVED,
      );
    });
    expect(screen.getByTestId("developer-wf-description-notice").getAttribute("role")).toBe(
      "status",
    );
    expect(screen.getByTestId("developer-wf-description-notice").getAttribute("aria-live")).toBe(
      "polite",
    );
    expect(screen.getByTestId("developer-wf-description-input")).toHaveValue(
      "Server value",
    );
    expect(screen.getByTestId("developer-wf-description-input")).not.toBeDisabled();
    expect(screen.getByTestId("developer-wf-description-save")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-description-save").textContent).toBe(
      DEV_MSG.WF_DETAIL_SAVE,
    );
    expect(inflight.current).toBe(false);
    expect(onDescriptionUpdated).toHaveBeenCalledWith("Nightly Renamed", "Server value");
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it("falls back to name when detailName is blank and maps a missing description to empty", async () => {
    updateWorkflow.mockResolvedValueOnce({ workflowName: "Nightly QA" });
    const onDescriptionUpdated = vi.fn();
    renderSection({
      name: "Nightly QA",
      detailName: "",
      initialDescription: "Old",
      onDescriptionUpdated,
    });
    fireEvent.change(screen.getByTestId("developer-wf-description-input"), {
      target: { value: "New" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-description-save"));
    await waitFor(() => {
      expect(updateWorkflow).toHaveBeenCalledWith("Nightly QA", {
        name: "Nightly QA",
        description: "New",
      });
    });
    await waitFor(() => {
      expect(onDescriptionUpdated).toHaveBeenCalledWith("Nightly QA", "");
    });
    expect(screen.getByTestId("developer-wf-description-input")).toHaveValue("");
    expect(screen.getByTestId("developer-wf-description-notice").textContent).toBe(
      DEV_MSG.WF_DETAIL_SAVED,
    );
  });

  it("rejects a blank target name before calling the server", async () => {
    const inflight = { current: false };
    renderSection({ name: "   ", detailName: "", inflight });
    fireEvent.change(screen.getByTestId("developer-wf-description-input"), {
      target: { value: "Edited" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-description-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-description-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-description-error").textContent).toContain(
      DEV_MSG.WF_DETAIL_NAME_MISMATCH,
    );
    expect(screen.getByTestId("developer-wf-description-error").getAttribute("role")).toBe(
      "alert",
    );
    expect(updateWorkflow).not.toHaveBeenCalled();
    expect(inflight.current).toBe(false);
    expect(screen.getByTestId("developer-wf-description-save").textContent).toBe(
      DEV_MSG.WF_DETAIL_SAVE,
    );
  });

  it.each([
    [{ status: 400, statusText: "Bad Request", body: null }, DEV_MSG.WF_DETAIL_NAME_MISMATCH],
    [{ status: 403, statusText: "Forbidden", body: null }, DEV_MSG.WF_FORBIDDEN],
    [{ status: 404, statusText: "Not Found", body: null }, DEV_MSG.WF_DETAIL_ERROR],
    [{ status: 500, statusText: "Internal Server Error", body: null }, DEV_MSG.WF_DETAIL_SAVE_ERROR],
    [new Error("network down"), DEV_MSG.WF_DETAIL_SAVE_ERROR],
  ])("maps save failure %# to its message and keeps the draft", async (error, expected) => {
    updateWorkflow.mockRejectedValueOnce(error);
    const onDescriptionUpdated = vi.fn();
    const inflight = { current: false };
    renderSection({ onDescriptionUpdated, inflight });
    fireEvent.change(screen.getByTestId("developer-wf-description-input"), {
      target: { value: "Unsaved" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-description-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-description-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-description-error").textContent).toContain(expected);
    expect(screen.queryByTestId("developer-wf-description-notice")).toBeNull();
    expect(onDescriptionUpdated).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-wf-description-input")).toHaveValue("Unsaved");
    expect(screen.getByTestId("developer-wf-description-input")).not.toBeDisabled();
    expect(screen.getByTestId("developer-wf-description-save").textContent).toBe(
      DEV_MSG.WF_DETAIL_SAVE,
    );
    expect(inflight.current).toBe(false);
  });

  it("honors fieldsLocked and toolbarBusy read-only states", () => {
    const { rerender, props } = renderSection({});
    fireEvent.change(screen.getByTestId("developer-wf-description-input"), {
      target: { value: "Dirty" },
    });
    expect(screen.getByTestId("developer-wf-description-save")).not.toBeDisabled();

    rerender(<WorkflowDescriptionSection {...props} fieldsLocked />);
    expect(screen.getByTestId("developer-wf-description-input")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-description-save")).toBeDisabled();

    rerender(<WorkflowDescriptionSection {...props} toolbarBusy />);
    expect(screen.getByTestId("developer-wf-description-input")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-description-save")).toBeDisabled();
  });

  it("does not save while another panel save is in flight", async () => {
    const inflight = { current: true };
    renderSection({ inflight });
    fireEvent.change(screen.getByTestId("developer-wf-description-input"), {
      target: { value: "Edited" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-description-save"));
    expect(updateWorkflow).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-wf-description-error")).toBeNull();
    expect(screen.getByTestId("developer-wf-description-save").textContent).toBe(
      DEV_MSG.WF_DETAIL_SAVE,
    );
    expect(inflight.current).toBe(true);
  });

  it("discards drafts and clears messages when cancelToken increments", async () => {
    updateWorkflow.mockRejectedValueOnce({ status: 400, statusText: "Bad Request", body: null });
    const onDirtyChange = vi.fn();
    const { rerender, props } = renderSection({ onDirtyChange });
    fireEvent.change(screen.getByTestId("developer-wf-description-input"), {
      target: { value: "Draft text" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-description-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-description-error")).toBeTruthy();
    });

    rerender(<WorkflowDescriptionSection {...props} cancelToken={1} />);
    await waitFor(() => {
      expect(screen.queryByTestId("developer-wf-description-error")).toBeNull();
    });
    expect(screen.getByTestId("developer-wf-description-input")).toHaveValue(
      "Initial description",
    );
    expect(screen.getByTestId("developer-wf-description-save")).toBeDisabled();
    expect(screen.queryByTestId("developer-wf-description-notice")).toBeNull();
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it("clears error and notice when the draft is edited again", async () => {
    updateWorkflow.mockRejectedValueOnce({ status: 403, statusText: "Forbidden", body: null });
    renderSection();
    fireEvent.change(screen.getByTestId("developer-wf-description-input"), {
      target: { value: "Edited" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-description-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-description-error")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-wf-description-input"), {
      target: { value: "Edited again" },
    });
    expect(screen.queryByTestId("developer-wf-description-error")).toBeNull();

    updateWorkflow.mockResolvedValueOnce({
      workflowName: "Nightly Detail",
      workflowDescription: "Saved",
    });
    fireEvent.click(screen.getByTestId("developer-wf-description-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-description-notice")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-wf-description-input"), {
      target: { value: "Changed once more" },
    });
    expect(screen.queryByTestId("developer-wf-description-notice")).toBeNull();
  });

  it("resets on workflow name changes and updates clean drafts on new initial values", () => {
    const { rerender, props } = renderSection({
      name: "A",
      detailName: "A",
      initialDescription: "Desc A",
    });
    expect(screen.getByTestId("developer-wf-description-input")).toHaveValue("Desc A");

    fireEvent.change(screen.getByTestId("developer-wf-description-input"), {
      target: { value: "Draft text" },
    });
    rerender(
      <WorkflowDescriptionSection
        {...props}
        name="A"
        detailName="A"
        initialDescription="Desc B"
      />,
    );
    // Dirty draft is preserved while the same workflow receives a new initial value.
    expect(screen.getByTestId("developer-wf-description-input")).toHaveValue("Draft text");

    rerender(
      <WorkflowDescriptionSection
        {...props}
        name="B"
        detailName="B"
        initialDescription="Desc B"
      />,
    );
    expect(screen.getByTestId("developer-wf-description-input")).toHaveValue("Desc B");
    expect(screen.getByTestId("developer-wf-description-save")).toBeDisabled();
  });

  it("saveRef saves only when dirty and updates baseline without a notice", async () => {
    updateWorkflow.mockResolvedValue({
      workflowName: "Nightly Detail",
      workflowDescription: "Saved via ref",
    });
    const saveRef = { current: null as (() => Promise<void>) | null };
    const onDescriptionUpdated = vi.fn();
    const onDirtyChange = vi.fn();
    renderSection({ saveRef, onDescriptionUpdated, onDirtyChange });
    expect(saveRef.current).toBeTypeOf("function");
    await saveRef.current?.();
    expect(updateWorkflow).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("developer-wf-description-input"), {
      target: { value: "Ref edit" },
    });
    await saveRef.current?.();
    expect(updateWorkflow).toHaveBeenCalledWith("Nightly Detail", {
      name: "Nightly Detail",
      description: "Ref edit",
    });
    expect(onDescriptionUpdated).toHaveBeenCalledWith("Nightly Detail", "Saved via ref");
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-description-input")).toHaveValue(
        "Saved via ref",
      );
    });
    expect(screen.getByTestId("developer-wf-description-save")).toBeDisabled();
    expect(screen.queryByTestId("developer-wf-description-notice")).toBeNull();
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });
});
