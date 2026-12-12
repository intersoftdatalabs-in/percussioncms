/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as workflowsApi from "../../../main/ts/api/developer/workflowsApi";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { WorkflowCopyPanel } from "../../../main/ts/developer/WorkflowCopyPanel";

vi.mock("../../../main/ts/api/developer/workflowsApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/workflowsApi")>();
  return {
    ...actual,
    copyWorkflow: vi.fn(),
  };
});

const copyWorkflow = workflowsApi.copyWorkflow as ReturnType<typeof vi.fn>;

describe("WorkflowCopyPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    copyWorkflow.mockReset();
  });

  function renderPanel(overrides?: {
    sourceName?: string;
    onBack?: () => void;
    onCopied?: (created: workflowsApi.WorkflowCreateResult) => void;
  }) {
    return render(
      <WorkflowCopyPanel
        sourceName={overrides?.sourceName ?? "Simple Workflow"}
        onBack={overrides?.onBack ?? (() => undefined)}
        onCopied={overrides?.onCopied}
      />,
    );
  }

  it("shows the source workflow and gates save on a valid name", () => {
    renderPanel();
    expect(screen.getByTestId("developer-wf-copy-panel")).toBeTruthy();
    expect(screen.getByTestId("developer-wf-copy-source").textContent).toContain(
      "Simple Workflow",
    );
    const save = screen.getByTestId("developer-wf-copy-save") as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-wf-copy-name"), {
      target: { value: "bad/name!" },
    });
    expect(
      (screen.getByTestId("developer-wf-copy-save") as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.change(screen.getByTestId("developer-wf-copy-name"), {
      target: { value: "Nightly QA" },
    });
    expect(
      (screen.getByTestId("developer-wf-copy-save") as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("back and cancel return without copying", () => {
    const onBack = vi.fn();
    renderPanel({ onBack });
    fireEvent.click(screen.getByTestId("developer-wf-copy-back"));
    expect(onBack).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByTestId("developer-wf-copy-name"), {
      target: { value: "Nightly QA" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-copy-cancel"));
    expect(onBack).toHaveBeenCalledTimes(2);
    expect(copyWorkflow).not.toHaveBeenCalled();
  });

  it("copies with trimmed name and description, then notifies", async () => {
    copyWorkflow.mockResolvedValue({
      workflowName: "Nightly QA",
      workflowDescription: "QA",
      defaultWorkflow: false,
    });
    const onCopied = vi.fn();
    renderPanel({ onCopied });
    fireEvent.change(screen.getByTestId("developer-wf-copy-name"), {
      target: { value: "  Nightly QA  " },
    });
    fireEvent.change(screen.getByTestId("developer-wf-copy-description"), {
      target: { value: "QA" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-copy-save"));
    await waitFor(() => {
      expect(onCopied).toHaveBeenCalled();
    });
    expect(copyWorkflow).toHaveBeenCalledWith(
      "Simple Workflow",
      expect.objectContaining({ name: "Nightly QA", description: "QA" }),
    );
    expect(screen.getByTestId("developer-wf-copy-notice").textContent).toBe(
      DEV_MSG.WF_COPIED,
    );
  });

  it("omits a blank description from the copy body", async () => {
    copyWorkflow.mockResolvedValue({ workflowName: "Nightly QA" });
    renderPanel();
    fireEvent.change(screen.getByTestId("developer-wf-copy-name"), {
      target: { value: "Nightly QA" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-copy-save"));
    await waitFor(() => {
      expect(copyWorkflow).toHaveBeenCalled();
    });
    expect(copyWorkflow).toHaveBeenCalledWith("Simple Workflow", { name: "Nightly QA" });
  });

  it("maps duplicate and invalid names to dedicated messages", async () => {
    const onCopied = vi.fn();
    renderPanel({ onCopied });
    fireEvent.change(screen.getByTestId("developer-wf-copy-name"), {
      target: { value: "Simple Workflow" },
    });
    copyWorkflow.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: { message: "Workflow already exists: Simple Workflow" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-copy-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-copy-error").textContent).toContain(
        DEV_MSG.WF_DUPLICATE,
      );
    });
    copyWorkflow.mockRejectedValueOnce({
      status: 400,
      statusText: "Bad Request",
      body: null,
    });
    fireEvent.click(screen.getByTestId("developer-wf-copy-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-copy-error").textContent).toContain(
        DEV_MSG.WF_INVALID_NAME,
      );
    });
    expect(onCopied).not.toHaveBeenCalled();
  });

  it("maps forbidden and missing sources without treating them as copied", async () => {
    const onCopied = vi.fn();
    renderPanel({ onCopied });
    fireEvent.change(screen.getByTestId("developer-wf-copy-name"), {
      target: { value: "Nightly QA" },
    });
    copyWorkflow.mockRejectedValueOnce({
      status: 403,
      statusText: "Forbidden",
      body: null,
    });
    fireEvent.click(screen.getByTestId("developer-wf-copy-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-copy-error").textContent).toContain(
        DEV_MSG.WF_FORBIDDEN,
      );
    });
    copyWorkflow.mockRejectedValueOnce({
      status: 404,
      statusText: "Not Found",
      body: null,
    });
    fireEvent.click(screen.getByTestId("developer-wf-copy-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-copy-error").textContent).toContain(
        DEV_MSG.WF_NOT_FOUND,
      );
    });
    expect(onCopied).not.toHaveBeenCalled();
  });

  it("does not POST copy twice when save is clicked twice", async () => {
    let resolveCopy!: (v: unknown) => void;
    copyWorkflow.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCopy = resolve;
        }),
    );
    renderPanel();
    fireEvent.change(screen.getByTestId("developer-wf-copy-name"), {
      target: { value: "Nightly QA" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-copy-save"));
    fireEvent.click(screen.getByTestId("developer-wf-copy-save"));
    resolveCopy({ workflowName: "Nightly QA" });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-copy-notice")).toBeTruthy();
    });
    expect(copyWorkflow).toHaveBeenCalledTimes(1);
  });
});
