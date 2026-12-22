/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionRedirectError } from "../../../main/ts/api/client";
import * as serverConfigsApi from "../../../main/ts/api/developer/serverConfigsApi";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { ServerConfigDetailPanel } from "../../../main/ts/developer/ServerConfigDetailPanel";

vi.mock("../../../main/ts/api/developer/serverConfigsApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/serverConfigsApi")>();
  return {
    ...actual,
    listServerConfigs: vi.fn(),
    getServerConfigDetail: vi.fn(),
    updateServerConfig: vi.fn(),
    lockServerConfig: vi.fn(),
    unlockServerConfig: vi.fn(),
  };
});

const getServerConfigDetail = serverConfigsApi.getServerConfigDetail as ReturnType<typeof vi.fn>;
const updateServerConfig = serverConfigsApi.updateServerConfig as ReturnType<typeof vi.fn>;
const lockServerConfig = serverConfigsApi.lockServerConfig as ReturnType<typeof vi.fn>;
const unlockServerConfig = serverConfigsApi.unlockServerConfig as ReturnType<typeof vi.fn>;

const sampleDetail = {
  name: "LOG_CONFIG",
  displayName: "Logging configuration",
  fileName: "log4j.xml",
  mimeType: "application/xml",
  characterEncoding: "UTF-8",
  content: "<Configuration/>",
  designGaps: [
    {
      code: "CFG_CREATE_UNSUPPORTED",
      message:
        "Configuration create is not supported via this API (fixed allow-listed set only)",
    },
  ],
};

describe("ServerConfigDetailPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    getServerConfigDetail.mockReset();
    updateServerConfig.mockReset();
    lockServerConfig.mockReset();
    unlockServerConfig.mockReset();
    lockServerConfig.mockResolvedValue({ locker: "Admin", remainingTime: 30 });
    unlockServerConfig.mockResolvedValue(undefined);
  });

  it("loads detail on success and supports back", async () => {
    getServerConfigDetail.mockResolvedValue(sampleDetail);
    const onBack = vi.fn();
    render(<ServerConfigDetailPanel name="LOG_CONFIG" onBack={onBack} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-detail-title")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-cfg-detail-title").textContent).toContain(
      "Logging configuration",
    );
    expect(
      (screen.getByTestId("developer-cfg-content-editor") as HTMLTextAreaElement).value,
    ).toContain("Configuration");
    expect(screen.getByTestId("developer-cfg-gaps").textContent).toContain("create");
    expect(screen.getByTestId("developer-cfg-gaps").textContent).not.toMatch(/Locking/i);
    expect(screen.getByTestId("developer-cfg-gaps").textContent).not.toMatch(
      /create\s*\/\s*update\s*\/\s*save/i,
    );
    expect(getServerConfigDetail).toHaveBeenCalledWith("LOG_CONFIG");
    fireEvent.click(screen.getByTestId("developer-cfg-back"));
    expect(onBack).toHaveBeenCalled();
  });

  it("shows empty editor when detail has no content", async () => {
    getServerConfigDetail.mockResolvedValue({
      ...sampleDetail,
      content: "",
    });
    render(<ServerConfigDetailPanel name="LOG_CONFIG" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-content-editor")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("developer-cfg-content-editor") as HTMLTextAreaElement).value,
    ).toBe("");
  });

  it("saves edited content and refreshes detail", async () => {
    getServerConfigDetail.mockResolvedValue(sampleDetail);
    updateServerConfig.mockResolvedValue({
      ...sampleDetail,
      content: "<Configuration updated/>",
    });
    const onSaved = vi.fn();
    render(
      <ServerConfigDetailPanel name="LOG_CONFIG" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-content-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-cfg-lock-edit"));
    await waitFor(() => {
      expect(lockServerConfig).toHaveBeenCalledWith("LOG_CONFIG");
    });
    fireEvent.change(screen.getByTestId("developer-cfg-content-editor"), {
      target: { value: "<Configuration updated/>" },
    });
    fireEvent.click(screen.getByTestId("developer-cfg-lock-save"));
    await waitFor(() => {
      expect(updateServerConfig).toHaveBeenCalledWith("LOG_CONFIG", {
        content: "<Configuration updated/>",
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-editor-notice").textContent).toBe(
        DEV_MSG.LOCK_SAVED_RELEASED,
      );
    });
    expect(screen.getByTestId("developer-cfg-editor-notice").getAttribute("role")).toBe(
      "status",
    );
    expect(
      (screen.getByTestId("developer-cfg-content-editor") as HTMLTextAreaElement).value,
    ).toBe("<Configuration updated/>");
    expect(onSaved).toHaveBeenCalled();
  });

  it("disables save when content is unchanged", async () => {
    getServerConfigDetail.mockResolvedValue(sampleDetail);
    render(<ServerConfigDetailPanel name="LOG_CONFIG" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-lock-save")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-cfg-lock-save") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId("developer-cfg-lock-save"));
    expect(updateServerConfig).not.toHaveBeenCalled();
  });

  it("shows save error via panelErrMsg", async () => {
    getServerConfigDetail.mockResolvedValue(sampleDetail);
    updateServerConfig.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    render(<ServerConfigDetailPanel name="LOG_CONFIG" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-content-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-cfg-lock-edit"));
    await waitFor(() => expect(lockServerConfig).toHaveBeenCalled());
    fireEvent.change(screen.getByTestId("developer-cfg-content-editor"), {
      target: { value: "<Configuration boom/>" },
    });
    fireEvent.click(screen.getByTestId("developer-cfg-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-cfg-detail-error").textContent).toBe(
      `${DEV_MSG.CFG_SAVE_ERROR} (500)`,
    );
  });

  it("shows forbidden message on 403 save", async () => {
    getServerConfigDetail.mockResolvedValue(sampleDetail);
    updateServerConfig.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: null,
    });
    render(<ServerConfigDetailPanel name="LOG_CONFIG" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-content-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-cfg-lock-edit"));
    await waitFor(() => expect(lockServerConfig).toHaveBeenCalled());
    fireEvent.change(screen.getByTestId("developer-cfg-content-editor"), {
      target: { value: "<Configuration forbidden/>" },
    });
    fireEvent.click(screen.getByTestId("developer-cfg-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-detail-error").textContent).toContain(
        DEV_MSG.CFG_FORBIDDEN,
      );
    });
  });

  it("renders structured {code,message} design gaps", async () => {
    getServerConfigDetail.mockResolvedValue({
      ...sampleDetail,
      designGaps: [
        {
          code: "CFG_CREATE_UNSUPPORTED",
          message:
            "Configuration create is not supported via this API (fixed allow-listed set only)",
        },
      ],
    });
    render(<ServerConfigDetailPanel name="LOG_CONFIG" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-gaps")).toBeTruthy();
    });
    const gaps = screen.getByTestId("developer-cfg-gaps");
    expect(gaps.textContent).toContain("Configuration create is not supported");
    expect(gaps.querySelector('[data-gap-code="CFG_CREATE_UNSUPPORTED"]')).toBeTruthy();
  });

  it("falls back to SERVER_CONFIG_DESIGN_GAPS when detail omits gaps (#8905)", async () => {
    getServerConfigDetail.mockResolvedValue({ ...sampleDetail, designGaps: [] });
    render(<ServerConfigDetailPanel name="LOG_CONFIG" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-gaps")).toBeTruthy();
    });
    const gaps = screen.getByTestId("developer-cfg-gaps");
    expect(gaps.textContent).toContain("Configuration create is not supported");
    expect(gaps.querySelector('[data-gap-code="CFG_CREATE_UNSUPPORTED"]')).toBeTruthy();
  });

  it("disables save until lock is held then unlocks", async () => {
    getServerConfigDetail.mockResolvedValue(sampleDetail);
    render(<ServerConfigDetailPanel name="LOG_CONFIG" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-lock-save")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-cfg-content-editor"), {
      target: { value: "<Configuration dirty/>" },
    });
    expect((screen.getByTestId("developer-cfg-lock-save") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId("developer-cfg-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-lock-icon").getAttribute("title")).toMatch(
        /Locked by/i,
      );
    });
    fireEvent.change(screen.getByTestId("developer-cfg-content-editor"), {
      target: { value: "<Configuration dirty/>" },
    });
    expect((screen.getByTestId("developer-cfg-lock-save") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByTestId("developer-cfg-lock-cancel"));
    await waitFor(() => {
      expect(unlockServerConfig).toHaveBeenCalledWith("LOG_CONFIG");
    });
  });

  it("shows conflict on 409 lock", async () => {
    getServerConfigDetail.mockResolvedValue(sampleDetail);
    lockServerConfig.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: null,
    });
    render(<ServerConfigDetailPanel name="LOG_CONFIG" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-cfg-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-detail-error").textContent).toContain(
        DEV_MSG.CFG_LOCK_CONFLICT,
      );
    });
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    getServerConfigDetail.mockRejectedValue(new SessionRedirectError());
    render(<ServerConfigDetailPanel name="LOG_CONFIG" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-cfg-detail-error").textContent).toBe(
      DEV_MSG.SESSION_REDIRECT,
    );
    expect(screen.queryByTestId("developer-cfg-detail-loading")).toBeNull();
    expect(screen.queryByTestId("developer-cfg-detail-title")).toBeNull();
  });

  it("shows ApiError status via panelErrMsg", async () => {
    getServerConfigDetail.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    render(<ServerConfigDetailPanel name="LOG_CONFIG" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-cfg-detail-error").textContent).toBe(
      `${DEV_MSG.CFG_DETAIL_ERROR} (500)`,
    );
  });

  it("shows Error.message via panelErrMsg", async () => {
    getServerConfigDetail.mockRejectedValue(new Error("network down"));
    render(<ServerConfigDetailPanel name="LOG_CONFIG" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-cfg-detail-error").textContent).toBe(
      `${DEV_MSG.CFG_DETAIL_ERROR} network down`,
    );
    expect(screen.queryByTestId("developer-cfg-detail-title")).toBeNull();
  });

  it("shows fallback when rejection has no message", async () => {
    getServerConfigDetail.mockRejectedValue("boom");
    render(<ServerConfigDetailPanel name="LOG_CONFIG" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-cfg-detail-error").textContent).toBe(
      DEV_MSG.CFG_DETAIL_ERROR,
    );
  });

  it("shows 409 locker name with retry and recovers on retry (#8008)", async () => {
    getServerConfigDetail.mockResolvedValue(sampleDetail);
    lockServerConfig
      .mockRejectedValueOnce({
        status: 409,
        statusText: "Conflict",
        body: { locker: "Mallory" },
      })
      .mockResolvedValueOnce({
        locker: "Admin",
        lockAcquiredTime: "2026-01-01T00:00:00.000Z",
      });
    render(<ServerConfigDetailPanel name="LOG_CONFIG" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-cfg-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-detail-error").textContent).toContain(
        "Mallory",
      );
    });
    // Conflict disables Edit and offers Retry; the icon stays unlocked.
    expect(
      (screen.getByTestId("developer-cfg-lock-edit") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByTestId("developer-cfg-lock-retry")).toBeTruthy();
    expect(screen.getByTestId("developer-cfg-lock-icon").getAttribute("title")).toBe(
      "Not locked",
    );
    fireEvent.click(screen.getByTestId("developer-cfg-lock-retry"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-cfg-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    expect(screen.queryByTestId("developer-cfg-lock-retry")).toBeNull();
    expect(
      (screen.getByTestId("developer-cfg-lock-edit") as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("lock toast shows locker, lock time, and last save (#8008)", async () => {
    getServerConfigDetail.mockResolvedValue(sampleDetail);
    lockServerConfig.mockResolvedValue({
      locker: "Admin",
      lockAcquiredTime: "2026-01-01T00:00:00.000Z",
    });
    updateServerConfig.mockResolvedValue({
      ...sampleDetail,
      content: "<Configuration updated/>",
    });
    render(<ServerConfigDetailPanel name="LOG_CONFIG" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-content-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-cfg-lock-edit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-cfg-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    fireEvent.click(screen.getByTestId("developer-cfg-lock-icon"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-lock-toast")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-cfg-lock-toast-user").textContent).toContain(
      "Admin",
    );
    expect(screen.getByTestId("developer-cfg-lock-toast-at")).toBeTruthy();
    // No save yet in this session.
    expect(screen.getByTestId("developer-cfg-lock-toast-saved").textContent).toContain(
      "Not saved yet",
    );
    fireEvent.click(screen.getByTestId("developer-cfg-lock-toast-close"));
    // Save, then re-lock: the toast remembers the last save.
    fireEvent.change(screen.getByTestId("developer-cfg-content-editor"), {
      target: { value: "<Configuration updated/>" },
    });
    fireEvent.click(screen.getByTestId("developer-cfg-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-editor-notice").textContent).toBe(
        DEV_MSG.LOCK_SAVED_RELEASED,
      );
    });
    fireEvent.click(screen.getByTestId("developer-cfg-lock-edit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-cfg-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    fireEvent.click(screen.getByTestId("developer-cfg-lock-icon"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-lock-toast-saved").textContent).toContain(
        "Last saved",
      );
    });
  });

  it("save-release 404 is treated as released (#8008)", async () => {
    getServerConfigDetail.mockResolvedValue(sampleDetail);
    updateServerConfig.mockResolvedValue({
      ...sampleDetail,
      content: "<Configuration updated/>",
    });
    unlockServerConfig.mockRejectedValueOnce({
      status: 404,
      statusText: "Not Found",
      body: null,
    });
    render(<ServerConfigDetailPanel name="LOG_CONFIG" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-content-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-cfg-lock-edit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-cfg-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    fireEvent.change(screen.getByTestId("developer-cfg-content-editor"), {
      target: { value: "<Configuration updated/>" },
    });
    fireEvent.click(screen.getByTestId("developer-cfg-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-lock-icon").getAttribute("title")).toBe(
        "Not locked",
      );
    });
    expect(screen.getByTestId("developer-cfg-editor-notice").textContent).toBe(
      DEV_MSG.LOCK_SAVED_RELEASED,
    );
  });

  it("save-release failure keeps edit mode and surfaces unlock error (#8008)", async () => {
    getServerConfigDetail.mockResolvedValue(sampleDetail);
    updateServerConfig.mockResolvedValue({
      ...sampleDetail,
      content: "<Configuration updated/>",
    });
    unlockServerConfig.mockRejectedValueOnce({
      status: 500,
      statusText: "Server Error",
      body: null,
    });
    render(<ServerConfigDetailPanel name="LOG_CONFIG" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-content-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-cfg-lock-edit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-cfg-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    fireEvent.change(screen.getByTestId("developer-cfg-content-editor"), {
      target: { value: "<Configuration updated/>" },
    });
    fireEvent.click(screen.getByTestId("developer-cfg-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-detail-error").textContent).toContain(
        DEV_MSG.CFG_UNLOCK_ERROR,
      );
    });
    // Still holds the lock so Cancel can retry the release.
    expect(screen.getByTestId("developer-cfg-lock-icon").getAttribute("title")).toMatch(
      /Locked by/i,
    );
    expect(
      (screen.getByTestId("developer-cfg-lock-cancel") as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("cancel discards edits and releases the lock (#8008)", async () => {
    getServerConfigDetail.mockResolvedValue(sampleDetail);
    render(<ServerConfigDetailPanel name="LOG_CONFIG" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-content-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-cfg-lock-edit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-cfg-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    fireEvent.change(screen.getByTestId("developer-cfg-content-editor"), {
      target: { value: "<Configuration dirty/>" },
    });
    fireEvent.click(screen.getByTestId("developer-cfg-lock-cancel"));
    await waitFor(() => {
      expect(unlockServerConfig).toHaveBeenCalledWith("LOG_CONFIG");
    });
    expect(updateServerConfig).not.toHaveBeenCalled();
    expect(
      (screen.getByTestId("developer-cfg-content-editor") as HTMLTextAreaElement).value,
    ).toBe(sampleDetail.content);
    expect(screen.getByTestId("developer-cfg-editor-notice").textContent).toBe(
      DEV_MSG.LOCK_EDIT_DISCARDED,
    );
    expect(screen.getByTestId("developer-cfg-lock-icon").getAttribute("title")).toBe(
      "Not locked",
    );
  });
});
