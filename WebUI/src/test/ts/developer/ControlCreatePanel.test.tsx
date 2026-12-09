/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as controlsApi from "../../../main/ts/api/developer/controlsApi";
import { ControlCreatePanel } from "../../../main/ts/developer/ControlCreatePanel";
import { DEV_MSG } from "../../../main/ts/developer/messages";

vi.mock("../../../main/ts/api/developer/controlsApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/controlsApi")>();
  return {
    ...actual,
    createControl: vi.fn(),
  };
});

const createControl = controlsApi.createControl as ReturnType<typeof vi.fn>;

/** Advance the create wizard past the gated identity step with a valid name. */
function advanceWithName(name: string): void {
  fireEvent.change(screen.getByTestId("developer-ctl-create-name"), {
    target: { value: name },
  });
  fireEvent.click(screen.getByTestId("developer-ctl-create-wizard-next"));
}

describe("ControlCreatePanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    createControl.mockReset();
  });

  it("gates Continue on a valid name and shows save only on the details step", () => {
    render(<ControlCreatePanel onBack={() => undefined} />);
    // Save lives on the details step — the identity step offers Continue.
    expect(screen.queryByTestId("developer-ctl-create-save")).toBeNull();
    const next = screen.getByTestId(
      "developer-ctl-create-wizard-next",
    ) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-ctl-create-name"), {
      target: { value: "bad name" },
    });
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-ctl-create-name"), {
      target: { value: "qaCtl" },
    });
    expect(next.disabled).toBe(false);
    fireEvent.click(next);
    expect(screen.getByTestId("developer-ctl-create-wizard-step-1")).toBeTruthy();
    expect(screen.queryByTestId("developer-ctl-create-wizard-next")).toBeNull();
    expect(
      (screen.getByTestId("developer-ctl-create-save") as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("walks the wizard: identity then details then back", () => {
    render(<ControlCreatePanel onBack={() => undefined} />);
    expect(screen.getByTestId("developer-ctl-create-wizard-step-0")).toBeTruthy();
    fireEvent.change(screen.getByTestId("developer-ctl-create-name"), {
      target: { value: "qaCtl" },
    });
    fireEvent.click(screen.getByTestId("developer-ctl-create-wizard-next"));
    expect(screen.getByTestId("developer-ctl-create-wizard-step-1")).toBeTruthy();
    expect(screen.getByTestId("developer-ctl-create-display")).toBeTruthy();
    expect(screen.getByTestId("developer-ctl-create-dimension")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-ctl-create-wizard-prev"));
    expect(screen.getByTestId("developer-ctl-create-wizard-step-0")).toBeTruthy();
    expect(screen.getByTestId("developer-ctl-create-name")).toBeTruthy();
  });

  it("does not POST an invalid name", () => {
    render(<ControlCreatePanel onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-ctl-create-name"), {
      target: { value: "bad name" },
    });
    // Invalid names cannot leave the identity step, so save never mounts.
    expect(
      (screen.getByTestId("developer-ctl-create-wizard-next") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(screen.queryByTestId("developer-ctl-create-save")).toBeNull();
    expect(createControl).not.toHaveBeenCalled();
  });

  it("disables Continue for wildcard names", () => {
    render(<ControlCreatePanel onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-ctl-create-name"), {
      target: { value: "qa*" },
    });
    expect(
      (screen.getByTestId("developer-ctl-create-wizard-next") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.change(screen.getByTestId("developer-ctl-create-name"), {
      target: { value: "qa%" },
    });
    expect(
      (screen.getByTestId("developer-ctl-create-wizard-next") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(screen.queryByTestId("developer-ctl-create-save")).toBeNull();
    expect(createControl).not.toHaveBeenCalled();
  });

  it("creates a user control when the name is valid", async () => {
    createControl.mockResolvedValue({
      name: "qaCtl",
      displayName: "QA",
      scope: "user",
    });
    const onCreated = vi.fn();
    render(<ControlCreatePanel onBack={() => undefined} onCreated={onCreated} />);
    advanceWithName("qaCtl");
    fireEvent.change(screen.getByTestId("developer-ctl-create-display"), {
      target: { value: "QA" },
    });
    fireEvent.click(screen.getByTestId("developer-ctl-create-save"));
    await waitFor(() => {
      expect(onCreated).toHaveBeenCalled();
    });
    expect(createControl).toHaveBeenCalledWith(
      expect.objectContaining({ name: "qaCtl", displayName: "QA" }),
    );
    expect(screen.getByTestId("developer-ctl-create-notice").textContent).toBe(
      DEV_MSG.CTL_CREATED,
    );
  });

  it("omits xslSource when the optional field is blank", async () => {
    createControl.mockResolvedValue({ name: "qaCtl", scope: "user" });
    render(<ControlCreatePanel onBack={() => undefined} />);
    advanceWithName("qaCtl");
    fireEvent.click(screen.getByTestId("developer-ctl-create-save"));
    await waitFor(() => {
      expect(createControl).toHaveBeenCalled();
    });
    expect(createControl.mock.calls[0][0].xslSource).toBeUndefined();
    expect(createControl.mock.calls[0][0].description).toBeUndefined();
  });

  it("sends xslSource when provided", async () => {
    createControl.mockResolvedValue({ name: "qaCtl", scope: "user" });
    render(<ControlCreatePanel onBack={() => undefined} />);
    advanceWithName("qaCtl");
    fireEvent.change(screen.getByTestId("developer-ctl-create-xsl"), {
      target: { value: "<xsl:stylesheet version=\"1.0\" xmlns:xsl=\"http://www.w3.org/1999/XSL/Transform\"/>" },
    });
    fireEvent.click(screen.getByTestId("developer-ctl-create-save"));
    await waitFor(() => {
      expect(createControl).toHaveBeenCalled();
    });
    expect(createControl.mock.calls[0][0].xslSource).toContain("xsl:stylesheet");
  });

  it("does not POST create twice when save is clicked twice", async () => {
    let resolveCreate: (value: { name: string }) => void = () => undefined;
    createControl.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        }),
    );
    render(<ControlCreatePanel onBack={() => undefined} />);
    advanceWithName("qaCtl");
    fireEvent.click(screen.getByTestId("developer-ctl-create-save"));
    fireEvent.click(screen.getByTestId("developer-ctl-create-save"));
    expect(createControl).toHaveBeenCalledTimes(1);
    resolveCreate({ name: "qaCtl" });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-create-notice")).toBeTruthy();
    });
  });

  it("surfaces 400 invalid name from REST", async () => {
    createControl.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "name cannot contain whitespace" },
    });
    const onCreated = vi.fn();
    render(<ControlCreatePanel onBack={() => undefined} onCreated={onCreated} />);
    advanceWithName("qaCtl");
    fireEvent.click(screen.getByTestId("developer-ctl-create-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-create-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ctl-create-error").textContent).toContain(
      DEV_MSG.CTL_INVALID_NAME,
    );
    expect(screen.getByTestId("developer-ctl-create-error").textContent).toContain(
      "name cannot contain whitespace",
    );
    expect(onCreated).not.toHaveBeenCalled();
  });

  it("surfaces 409 duplicate name", async () => {
    createControl.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "A control with that name already exists" },
    });
    const onCreated = vi.fn();
    render(<ControlCreatePanel onBack={() => undefined} onCreated={onCreated} />);
    advanceWithName("sys_EditBox");
    fireEvent.click(screen.getByTestId("developer-ctl-create-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-create-error")).toBeTruthy();
    });
    expect(createControl).toHaveBeenCalled();
    expect(screen.getByTestId("developer-ctl-create-error").textContent).toContain(
      DEV_MSG.CTL_DUPLICATE,
    );
    expect(onCreated).not.toHaveBeenCalled();
  });

  it("surfaces 403 non-Admin", async () => {
    createControl.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: { message: "Admin role required" },
    });
    render(<ControlCreatePanel onBack={() => undefined} />);
    advanceWithName("qaCtl");
    fireEvent.click(screen.getByTestId("developer-ctl-create-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-create-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ctl-create-error").textContent).toContain(
      DEV_MSG.CTL_FORBIDDEN,
    );
    expect(screen.getByTestId("developer-ctl-create-error").textContent).toContain(
      "Admin role required",
    );
  });

  it("exits the wizard with Escape from the identity step", async () => {
    const onBack = vi.fn();
    const { container } = render(<ControlCreatePanel onBack={onBack} />);
    fireEvent.change(screen.getByTestId("developer-ctl-create-name"), {
      target: { value: "qaCtl" },
    });
    const wizard = screen.getByTestId("developer-ctl-create-wizard");
    fireEvent.keyDown(wizard, { key: "Escape" });
    expect(onBack).toHaveBeenCalled();
    expect(container).toBeTruthy();
  });
});
