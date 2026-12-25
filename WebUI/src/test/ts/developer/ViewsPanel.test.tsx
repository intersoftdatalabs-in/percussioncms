/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SessionRedirectError } from "../../../main/ts/api/client";
import {
  copyView,
  createView,
  getViewDetail,
  listViews,
} from "../../../main/ts/api/developer/viewsApi";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { upsertViewRow, ViewsPanel } from "../../../main/ts/developer/ViewsPanel";

vi.mock("../../../main/ts/api/developer/viewsApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../main/ts/api/developer/viewsApi")>();
  return {
    ...actual,
    listViews: vi.fn(),
    getViewDetail: vi.fn(),
    createView: vi.fn(),
    saveView: vi.fn(),
    deleteView: vi.fn(),
    copyView: vi.fn(),
  };
});

vi.mock("../../../main/ts/developer/ObjectAclSection", () => ({
  ObjectAclSection: (props: {
    objectGuid?: string | null;
    objectKind?: string | null;
    testIdPrefix?: string;
  }) => (
    <div
      data-testid={`${props.testIdPrefix ?? "developer-acl"}-stub`}
      data-object-guid={props.objectGuid ?? ""}
      data-object-kind={props.objectKind ?? ""}
    />
  ),
}));

const listMock = vi.mocked(listViews);
const detailMock = vi.mocked(getViewDetail);
const createMock = vi.mocked(createView);

const sampleView = {
  name: "My View",
  label: "My View",
  standardView: true,
  fields: [{ fieldName: "sys_title", operator: "=", fieldValue: "*" }],
};

const sampleDetail = {
  name: "My View",
  label: "My View",
  fields: [{ fieldName: "sys_title", operator: "=", fieldValue: "*" }],
  designGaps: [{ message: "gap" }],
};

describe("ViewsPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    listMock.mockReset();
    detailMock.mockReset();
    createMock.mockReset();
    vi.mocked(copyView).mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("lists views and opens detail", async () => {
    listMock.mockResolvedValue([sampleView]);
    detailMock.mockResolvedValue(sampleDetail);
    render(<ViewsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-table").textContent).toContain("My View");
    expect(screen.getByTestId("developer-vw-new")).toBeTruthy();
    expect(screen.getByTestId("developer-vw-writable-badge")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-vw-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-detail")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-fields-table")).toBeTruthy();
    expect(screen.getByTestId("developer-vw-lock-save")).toBeTruthy();
    expect(screen.getByTestId("developer-vw-delete")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-vw-back"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-table")).toBeTruthy();
    });
  });

  it("marks Inbox-family catalog rows as protected", async () => {
    listMock.mockResolvedValue([
      { name: "Inbox", label: "Inbox", customView: true, url: "../sys_cxViews/inbox.xml" },
      { name: "MyView", label: "Mine", standardView: true },
    ]);
    render(<ViewsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-protected-badge").textContent).toContain("Protected");
    expect(screen.getByTestId("developer-vw-writable-badge")).toBeTruthy();
  });

  it("upsertViewRow adds a created name and keeps existing rows", () => {
    const merged = upsertViewRow([{ name: "Inbox", label: "Inbox" }], {
      name: "QaView",
      label: "QA",
    });
    expect(merged.map((v) => v.name)).toEqual(["Inbox", "QaView"]);
    const updated = upsertViewRow(merged, { name: "QaView", label: "QA 2" });
    expect(updated).toHaveLength(2);
    expect(updated[1].label).toBe("QA 2");
  });

  it("keeps a created view in the catalog when GET list omits the name", async () => {
    listMock.mockResolvedValue([{ name: "Inbox", label: "Inbox", customView: true }]);
    createMock.mockResolvedValue({
      name: "QaView",
      label: "QA",
      type: "View",
      standardView: true,
      fields: [],
    });
    render(<ViewsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-new")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-vw-new"));
    fireEvent.change(screen.getByTestId("developer-vw-name"), {
      target: { value: "QaView" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-vw-save"));
    await waitFor(() => {
      expect(createMock).toHaveBeenCalled();
    });
    fireEvent.click(screen.getByTestId("developer-vw-back"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-panel")).toBeTruthy();
    });
    expect(document.querySelector('[data-vw-name="QaView"]')).toBeTruthy();
    expect(document.querySelector('[data-vw-name="Inbox"]')).toBeTruthy();
  });

  it("opens create chrome from New view", async () => {
    listMock.mockResolvedValue([]);
    render(<ViewsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-empty")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-vw-new"));
    expect(screen.getByTestId("developer-vw-detail")).toBeTruthy();
    // Save lives on the details step; the identity step gates Continue.
    expect(screen.queryByTestId("developer-vw-save")).toBeNull();
    expect(
      screen.getByTestId("developer-vw-create-wizard-next"),
    ).toBeTruthy();
    expect(detailMock).not.toHaveBeenCalled();
  });

  it("shows empty state when API returns no views", async () => {
    listMock.mockResolvedValue([]);
    render(<ViewsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-new")).toBeTruthy();
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    listMock.mockRejectedValue(new SessionRedirectError());
    render(<ViewsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-error").textContent).toBe(DEV_MSG.SESSION_REDIRECT);
    expect(screen.queryByTestId("developer-vw-empty")).toBeNull();
  });

  it("shows ApiError status via panelErrMsg", async () => {
    listMock.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    render(<ViewsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-error").textContent).toBe(`${DEV_MSG.VW_ERROR} (500)`);
  });

  it("shows Error.message via panelErrMsg", async () => {
    listMock.mockRejectedValue(new Error("network down"));
    render(<ViewsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-error").textContent).toBe(
      `${DEV_MSG.VW_ERROR} network down`,
    );
    expect(screen.queryByTestId("developer-vw-table")).toBeNull();
  });

  it("shows fallback when rejection has no message", async () => {
    listMock.mockRejectedValue("boom");
    render(<ViewsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-error").textContent).toBe(DEV_MSG.VW_ERROR);
  });

  it("offers Retry (no empty catalog) on load failure (#7836)", async () => {
    listMock.mockRejectedValue(new Error("network down"));
    render(<ViewsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-retry")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-retry").textContent).toBe(DEV_MSG.VW_RETRY);
    expect(screen.queryByTestId("developer-vw-empty")).toBeNull();
    expect(screen.queryByTestId("developer-vw-table")).toBeNull();
  });

  it("Retry reloads the catalog after a load failure (#7836)", async () => {
    listMock.mockRejectedValueOnce(new Error("network down")).mockResolvedValueOnce([
      sampleView,
    ]);
    render(<ViewsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-retry")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-vw-retry"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-table")).toBeTruthy();
    });
    expect(listMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId("developer-vw-error")).toBeNull();
    expect(screen.queryByTestId("developer-vw-empty")).toBeNull();
    expect(screen.getByTestId("developer-vw-table").textContent).toContain("My View");
  });

  it("opens the copied view after copy succeeds (#8548)", async () => {
    const copyMock = vi.mocked(copyView);
    listMock.mockResolvedValue([sampleView]);
    detailMock.mockImplementation((key: string) =>
      Promise.resolve(
        key === "MyViewCopy"
          ? { ...sampleDetail, name: "MyViewCopy", label: "Copied View" }
          : sampleDetail,
      ),
    );
    copyMock.mockResolvedValue({
      ...sampleDetail,
      name: "MyViewCopy",
      label: "Copied View",
    });
    render(<ViewsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-vw-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-copy-action")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-vw-copy-action"));
    fireEvent.change(screen.getByTestId("developer-vw-copy-name"), {
      target: { value: "MyViewCopy" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-copy-confirm"));
    await waitFor(() => {
      expect(copyMock).toHaveBeenCalledWith("My View", "MyViewCopy");
    });
    await waitFor(() => {
      expect(detailMock).toHaveBeenCalledWith("MyViewCopy");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-detail-title").textContent).toContain(
        "Copied View",
      );
    });
  });
});
