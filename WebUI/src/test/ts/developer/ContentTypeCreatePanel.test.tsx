/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as assemblyApi from "../../../main/ts/api/developer/assemblyApi";
import * as contentTypesApi from "../../../main/ts/api/developer/contentTypesApi";
import * as workflowsApi from "../../../main/ts/api/developer/workflowsApi";
import { ContentTypeCreatePanel } from "../../../main/ts/developer/ContentTypeCreatePanel";
import { DEV_MSG } from "../../../main/ts/developer/messages";

vi.mock("../../../main/ts/api/developer/contentTypesApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/contentTypesApi")>();
  return {
    ...actual,
    createContentType: vi.fn(),
  };
});

vi.mock("../../../main/ts/api/developer/workflowsApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/workflowsApi")>();
  return {
    ...actual,
    listWorkflows: vi.fn(),
  };
});

vi.mock("../../../main/ts/api/developer/assemblyApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/assemblyApi")>();
  return {
    ...actual,
    listCommunities: vi.fn(),
  };
});

const createContentType = contentTypesApi.createContentType as ReturnType<typeof vi.fn>;
const listWorkflows = workflowsApi.listWorkflows as ReturnType<typeof vi.fn>;
const listCommunities = assemblyApi.listCommunities as ReturnType<typeof vi.fn>;

describe("ContentTypeCreatePanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    createContentType.mockReset();
    listWorkflows.mockReset();
    listWorkflows.mockResolvedValue([]);
    listCommunities.mockReset();
    listCommunities.mockResolvedValue([]);
  });

  it("gates Continue on a valid name before the details step", () => {
    render(<ContentTypeCreatePanel onBack={() => undefined} />);
    // Save lives on the details step — the identity step offers Continue.
    expect(screen.queryByTestId("developer-ct-create-save")).toBeNull();
    const next = screen.getByTestId(
      "developer-ct-create-wizard-next",
    ) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-ct-create-name"), {
      target: { value: "bad name" },
    });
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-ct-create-name"), {
      target: { value: "qaType" },
    });
    expect(next.disabled).toBe(false);
  });

  it("does not POST an invalid name", () => {
    render(<ContentTypeCreatePanel onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-ct-create-name"), {
      target: { value: "bad name" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-create-wizard-next"));
    expect(createContentType).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-ct-create-save")).toBeNull();
  });

  it("walks the wizard: identity then details then communities/workflows then back", () => {
    render(<ContentTypeCreatePanel onBack={() => undefined} />);
    expect(
      screen
        .getByTestId("developer-ct-create-wizard-step-0")
        .getAttribute("aria-current"),
    ).toBe("step");
    fireEvent.change(screen.getByTestId("developer-ct-create-name"), {
      target: { value: "qaType" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-create-wizard-next"));
    expect(
      screen
        .getByTestId("developer-ct-create-wizard-step-1")
        .getAttribute("aria-current"),
    ).toBe("step");
    // Save lives on the final Communities & Workflows step (#8348).
    expect(screen.queryByTestId("developer-ct-create-save")).toBeNull();
    fireEvent.click(screen.getByTestId("developer-ct-create-wizard-next"));
    expect(
      screen
        .getByTestId("developer-ct-create-wizard-step-2")
        .getAttribute("aria-current"),
    ).toBe("step");
    expect(screen.getByTestId("developer-ct-create-save")).toBeTruthy();
    expect(screen.queryByTestId("developer-ct-create-wizard-next")).toBeNull();
    fireEvent.click(screen.getByTestId("developer-ct-create-wizard-prev"));
    expect(
      screen
        .getByTestId("developer-ct-create-wizard-step-1")
        .getAttribute("aria-current"),
    ).toBe("step");
    fireEvent.click(screen.getByTestId("developer-ct-create-wizard-prev"));
    expect(
      screen
        .getByTestId("developer-ct-create-wizard-step-0")
        .getAttribute("aria-current"),
    ).toBe("step");
  });

  it("creates a type when the name is valid", async () => {
    createContentType.mockResolvedValue({
      name: "qaType",
      label: "QA",
      enabled: true,
    });
    const onCreated = vi.fn();
    render(<ContentTypeCreatePanel onBack={() => undefined} onCreated={onCreated} />);
    fireEvent.change(screen.getByTestId("developer-ct-create-name"), {
      target: { value: "qaType" },
    });
    fireEvent.change(screen.getByTestId("developer-ct-create-label"), {
      target: { value: "QA" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-ct-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-ct-create-save"));
    await waitFor(() => {
      expect(onCreated).toHaveBeenCalled();
    });
    expect(createContentType).toHaveBeenCalledWith(
      expect.objectContaining({ name: "qaType", label: "QA", enabled: true }),
    );
    expect(screen.getByTestId("developer-ct-create-notice").textContent).toBe(
      DEV_MSG.CT_CREATED,
    );
  });

  it("does not POST create twice when save is clicked twice", async () => {
    let resolveCreate: (value: { name: string }) => void = () => undefined;
    createContentType.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        }),
    );
    render(<ContentTypeCreatePanel onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-ct-create-name"), {
      target: { value: "qaType" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-ct-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-ct-create-save"));
    fireEvent.click(screen.getByTestId("developer-ct-create-save"));
    expect(createContentType).toHaveBeenCalledTimes(1);
    resolveCreate({ name: "qaType" });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-create-notice")).toBeTruthy();
    });
  });

  it("surfaces 400 invalid name from REST", async () => {
    createContentType.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "name cannot contain spaces" },
    });
    const onCreated = vi.fn();
    render(<ContentTypeCreatePanel onBack={() => undefined} onCreated={onCreated} />);
    fireEvent.change(screen.getByTestId("developer-ct-create-name"), {
      target: { value: "qaType" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-ct-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-ct-create-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-create-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-create-error").textContent).toContain(
      DEV_MSG.CT_INVALID_NAME,
    );
    expect(screen.getByTestId("developer-ct-create-error").textContent).toContain(
      "name cannot contain spaces",
    );
    expect(onCreated).not.toHaveBeenCalled();
  });

  it("surfaces 409 duplicate name", async () => {
    createContentType.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Content type name already exists: percPage" },
    });
    const onCreated = vi.fn();
    render(<ContentTypeCreatePanel onBack={() => undefined} onCreated={onCreated} />);
    fireEvent.change(screen.getByTestId("developer-ct-create-name"), {
      target: { value: "percPage" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-ct-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-ct-create-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-create-error")).toBeTruthy();
    });
    expect(createContentType).toHaveBeenCalled();
    expect(screen.getByTestId("developer-ct-create-error").textContent).toContain(
      DEV_MSG.CT_DUPLICATE,
    );
    expect(onCreated).not.toHaveBeenCalled();
  });

  it("surfaces 403 non-Admin", async () => {
    createContentType.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: { message: "Admin role required" },
    });
    render(<ContentTypeCreatePanel onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-ct-create-name"), {
      target: { value: "qaType" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-ct-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-ct-create-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-create-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-create-error").textContent).toContain(
      DEV_MSG.CT_FORBIDDEN,
    );
    expect(screen.getByTestId("developer-ct-create-error").textContent).toContain(
      "Admin role required",
    );
  });

  it("sends picked workflows and default on create (#8348)", async () => {
    listWorkflows.mockResolvedValue([
      { workflowName: "Review Workflow" },
      { workflowName: "Simple Workflow" },
    ]);
    listCommunities.mockResolvedValue([{ name: "Main Site" }]);
    createContentType.mockResolvedValue({ name: "qaType", enabled: true });
    const onCreated = vi.fn();
    render(<ContentTypeCreatePanel onBack={() => undefined} onCreated={onCreated} />);
    fireEvent.change(screen.getByTestId("developer-ct-create-name"), {
      target: { value: "qaType" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-ct-create-wizard-next"));
    // Communities list is reference-only (ACL-owned visibility, CD-19).
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-create-community-0").textContent).toContain(
        "Main Site",
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-create-workflow-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-create-workflow-select-0"));
    fireEvent.click(screen.getByTestId("developer-ct-create-workflow-select-1"));
    fireEvent.click(screen.getByTestId("developer-ct-create-workflow-default-1"));
    fireEvent.click(screen.getByTestId("developer-ct-create-save"));
    await waitFor(() => {
      expect(onCreated).toHaveBeenCalled();
    });
    expect(createContentType).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "qaType",
        allowedWorkflows: [
          { name: "Review Workflow", label: "Review Workflow" },
          { name: "Simple Workflow", label: "Simple Workflow" },
        ],
        defaultWorkflow: { name: "Simple Workflow", label: "Simple Workflow" },
      }),
    );
    const body = createContentType.mock.calls[0][0] as Record<string, unknown>;
    expect(body.communities).toBeUndefined();
  });

  it("omits workflows from the create body when none are picked (#8348)", async () => {
    listWorkflows.mockResolvedValue([{ workflowName: "Review Workflow" }]);
    createContentType.mockResolvedValue({ name: "qaType", enabled: true });
    const onCreated = vi.fn();
    render(<ContentTypeCreatePanel onBack={() => undefined} onCreated={onCreated} />);
    fireEvent.change(screen.getByTestId("developer-ct-create-name"), {
      target: { value: "qaType" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-ct-create-wizard-next"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-create-workflow-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-create-save"));
    await waitFor(() => {
      expect(onCreated).toHaveBeenCalled();
    });
    const body = createContentType.mock.calls[0][0] as Record<string, unknown>;
    expect(body.allowedWorkflows).toBeUndefined();
    expect(body.defaultWorkflow).toBeUndefined();
  });
});
