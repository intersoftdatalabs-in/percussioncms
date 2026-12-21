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
import { WorkflowMetadataSection } from "../../../main/ts/developer/WorkflowMetadataSection";

vi.mock("../../../main/ts/api/developer/workflowsApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/workflowsApi")
  >();
  return {
    ...actual,
    setDefaultWorkflow: vi.fn(),
  };
});

const setDefaultWorkflow = workflowsApi.setDefaultWorkflow as ReturnType<typeof vi.fn>;

type I18NWindow = { I18N?: { message: (key: string) => string } };
const originalI18N = (window as unknown as I18NWindow).I18N;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

type SectionProps = React.ComponentProps<typeof WorkflowMetadataSection>;

function renderSection(overrides?: Partial<SectionProps>) {
  const props: SectionProps = {
    name: "Nightly QA",
    detail: {
      workflowName: "Nightly QA",
      workflowDescription: "QA description",
      defaultWorkflow: false,
      stagingRoleNames: "Editor",
    },
    inflight: { current: false },
    onDefaultUpdated: vi.fn(),
    onDefaultChanged: vi.fn(),
    ...overrides,
  };
  const result = render(<WorkflowMetadataSection {...props} />);
  return { ...result, props };
}

describe("WorkflowMetadataSection", () => {
  beforeEach(() => {
    (window as unknown as I18NWindow).I18N = { message: (key: string) => key };
    setDefaultWorkflow.mockReset();
  });

  afterEach(() => {
    (window as unknown as I18NWindow).I18N = originalI18N;
  });

  it("renders workflow metadata and offers set-default for non-default workflows", () => {
    renderSection();
    const header = screen.getByTestId("developer-wf-default-flag");
    expect(header.textContent).toContain(DEV_MSG.WF_NO);
    expect(screen.getByText(DEV_MSG.WF_COL_NAME)).toBeTruthy();
    expect(screen.getByText("Nightly QA")).toBeTruthy();
    expect(screen.getByText(DEV_MSG.WF_COL_DESC)).toBeTruthy();
    expect(screen.getByText("QA description")).toBeTruthy();
    expect(screen.getByText(DEV_MSG.WF_COL_DEFAULT)).toBeTruthy();
    expect(screen.getByText(DEV_MSG.WF_COL_STAGING)).toBeTruthy();
    expect(screen.getByText("Editor")).toBeTruthy();
    const button = screen.getByTestId("developer-wf-set-default");
    expect(button.textContent).toBe(DEV_MSG.WF_DETAIL_SET_DEFAULT);
    expect(button).not.toBeDisabled();
    expect(screen.queryByTestId("developer-wf-default-current")).toBeNull();
  });

  it("marks an existing default and renders em-dash fallbacks for missing metadata", () => {
    renderSection({
      name: "Fallback",
      detail: { defaultWorkflow: true },
    });
    const flag = screen.getByTestId("developer-wf-default-flag");
    expect(flag.textContent).toContain(DEV_MSG.WF_YES);
    expect(screen.getByTestId("developer-wf-default-current").textContent).toBe(
      DEV_MSG.WF_DETAIL_SET_DEFAULT_DONE,
    );
    expect(screen.queryByTestId("developer-wf-set-default")).toBeNull();
    expect(screen.getAllByText("—")).toHaveLength(3);
  });

  it("sets the default, disables while in flight, and reports the resolved name", async () => {
    const pending = deferred<{ workflowName?: string; defaultWorkflow?: boolean }>();
    setDefaultWorkflow.mockReturnValueOnce(pending.promise);
    const inflight = { current: false };
    const onDefaultUpdated = vi.fn();
    const onDefaultChanged = vi.fn();
    renderSection({ inflight, onDefaultUpdated, onDefaultChanged });

    fireEvent.click(screen.getByTestId("developer-wf-set-default"));
    expect(setDefaultWorkflow).toHaveBeenCalledWith("Nightly QA");
    expect(inflight.current).toBe(true);
    const button = screen.getByTestId("developer-wf-set-default") as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe(DEV_MSG.WF_DETAIL_SET_DEFAULT_BUSY);
    fireEvent.click(button);
    expect(setDefaultWorkflow).toHaveBeenCalledTimes(1);

    pending.resolve({ workflowName: "Nightly QA Renamed", defaultWorkflow: true });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-default-notice").textContent).toBe(
        DEV_MSG.WF_DETAIL_SET_DEFAULT_SAVED,
      );
    });
    expect(onDefaultUpdated).toHaveBeenCalledWith("Nightly QA Renamed");
    expect(onDefaultChanged).toHaveBeenCalledWith("Nightly QA Renamed");
    expect(inflight.current).toBe(false);
    expect(screen.queryByTestId("developer-wf-default-error")).toBeNull();
    const settledButton = screen.getByTestId("developer-wf-set-default") as HTMLButtonElement;
    expect(settledButton.disabled).toBe(false);
    expect(settledButton.textContent).toBe(DEV_MSG.WF_DETAIL_SET_DEFAULT);
  });

  it("falls back to the target name when the server omits workflowName", async () => {
    setDefaultWorkflow.mockResolvedValueOnce({ defaultWorkflow: true });
    const onDefaultUpdated = vi.fn();
    renderSection({
      name: "  Trimmed Name  ",
      detail: { workflowName: "  Detail Name  ", defaultWorkflow: false },
      onDefaultUpdated,
    });
    fireEvent.click(screen.getByTestId("developer-wf-set-default"));
    await waitFor(() => {
      expect(setDefaultWorkflow).toHaveBeenCalledWith("Detail Name");
    });
    await waitFor(() => {
      expect(onDefaultUpdated).toHaveBeenCalledWith("Detail Name");
    });
    expect(screen.getByTestId("developer-wf-default-notice").textContent).toBe(
      DEV_MSG.WF_DETAIL_SET_DEFAULT_SAVED,
    );
  });

  it.each([
    [{ status: 403, statusText: "Forbidden", body: null }, DEV_MSG.WF_DETAIL_SET_DEFAULT_ERROR],
    [{ status: 500, statusText: "Internal Server Error", body: null }, DEV_MSG.WF_DETAIL_SET_DEFAULT_ERROR],
    [new Error("network down"), DEV_MSG.WF_DETAIL_SET_DEFAULT_ERROR],
    ["boom", DEV_MSG.WF_DETAIL_SET_DEFAULT_ERROR],
  ])("shows the default-update error %# without claiming success", async (error, expected) => {
    setDefaultWorkflow.mockRejectedValueOnce(error);
    const onDefaultUpdated = vi.fn();
    const onDefaultChanged = vi.fn();
    const inflight = { current: false };
    renderSection({ onDefaultUpdated, onDefaultChanged, inflight });
    fireEvent.click(screen.getByTestId("developer-wf-set-default"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-default-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-default-error").textContent).toContain(expected);
    expect(screen.getByTestId("developer-wf-default-error").getAttribute("role")).toBe("alert");
    expect(screen.queryByTestId("developer-wf-default-notice")).toBeNull();
    expect(onDefaultUpdated).not.toHaveBeenCalled();
    expect(onDefaultChanged).not.toHaveBeenCalled();
    expect(inflight.current).toBe(false);
    expect(screen.getByTestId("developer-wf-set-default")).not.toBeDisabled();
    expect(screen.getByTestId("developer-wf-set-default").textContent).toBe(
      DEV_MSG.WF_DETAIL_SET_DEFAULT,
    );
  });

  it("skips the request when another save is in flight or the target name is blank", () => {
    const inflight = { current: true };
    const { rerender, props } = renderSection({ inflight });
    fireEvent.click(screen.getByTestId("developer-wf-set-default"));
    expect(setDefaultWorkflow).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-wf-set-default").textContent).toBe(
      DEV_MSG.WF_DETAIL_SET_DEFAULT,
    );
    expect(inflight.current).toBe(true);

    rerender(
      <WorkflowMetadataSection
        {...props}
        name="   "
        detail={{ workflowName: "   ", defaultWorkflow: false }}
        inflight={{ current: false }}
      />,
    );
    fireEvent.click(screen.getByTestId("developer-wf-set-default"));
    expect(setDefaultWorkflow).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-wf-default-error")).toBeNull();
    expect(screen.queryByTestId("developer-wf-default-notice")).toBeNull();
  });

  it("clears stale error and notice when the workflow name changes", async () => {
    setDefaultWorkflow.mockRejectedValueOnce({ status: 500, statusText: "Internal Server Error", body: null });
    const { rerender, props } = renderSection();
    fireEvent.click(screen.getByTestId("developer-wf-set-default"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-default-error")).toBeTruthy();
    });

    setDefaultWorkflow.mockResolvedValueOnce({ workflowName: "Other", defaultWorkflow: true });
    rerender(
      <WorkflowMetadataSection
        {...props}
        name="Other"
        detail={{ ...props.detail, workflowName: "Other" }}
      />,
    );
    await waitFor(() => {
      expect(screen.queryByTestId("developer-wf-default-error")).toBeNull();
    });
    fireEvent.click(screen.getByTestId("developer-wf-set-default"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-default-notice")).toBeTruthy();
    });

    rerender(
      <WorkflowMetadataSection
        {...props}
        name="Third"
        detail={{ ...props.detail, workflowName: "Third" }}
      />,
    );
    await waitFor(() => {
      expect(screen.queryByTestId("developer-wf-default-notice")).toBeNull();
    });
  });
});
