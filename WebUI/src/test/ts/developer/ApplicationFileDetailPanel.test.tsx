/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BootstrapProvider } from "../../../main/ts/app/bootstrap/BootstrapContext";
import { DEFAULT_SPA_BOOTSTRAP } from "../../../main/ts/app/bootstrap/types";
import * as appFilesApi from "../../../main/ts/api/developer/applicationFilesApi";
import {
  ApplicationFileDetailPanel,
  confirmMalformedXmlSave,
  formatBytes,
  hasXmlParseError,
  mapAppFileWriteError,
  needsMalformedXmlConfirmation,
  stripXmlCommentsCdataAndPi,
} from "../../../main/ts/developer/ApplicationFileDetailPanel";
import { DEV_MSG } from "../../../main/ts/developer/messages";

vi.mock("../../../main/ts/api/developer/applicationFilesApi", () => ({
  getApplicationFileDetail: vi.fn(),
  updateApplicationFile: vi.fn(),
  lockApplicationFile: vi.fn(),
  unlockApplicationFile: vi.fn(),
  getApplicationFileBytes: vi.fn(),
  replaceApplicationFileBytes: vi.fn(),
  APPLICATION_FILE_DESIGN_GAPS: [{ message: "gap-binary" }],
}));

const getApplicationFileDetail = appFilesApi.getApplicationFileDetail as ReturnType<
  typeof vi.fn
>;
const updateApplicationFile = appFilesApi.updateApplicationFile as ReturnType<typeof vi.fn>;
const lockApplicationFile = appFilesApi.lockApplicationFile as ReturnType<typeof vi.fn>;
const unlockApplicationFile = appFilesApi.unlockApplicationFile as ReturnType<typeof vi.fn>;
const getApplicationFileBytes = appFilesApi.getApplicationFileBytes as ReturnType<
  typeof vi.fn
>;
const replaceApplicationFileBytes = appFilesApi.replaceApplicationFileBytes as ReturnType<
  typeof vi.fn
>;

function renderDetail(
  isAdmin: boolean,
  path = "ApplicationFiles/a.css",
  onBack: () => void = () => undefined,
) {
  return render(
    <BootstrapProvider value={{ ...DEFAULT_SPA_BOOTSTRAP, isAdmin }}>
      <ApplicationFileDetailPanel
        applicationName="sys_resources"
        path={path}
        onBack={onBack}
      />
    </BootstrapProvider>,
  );
}

describe("stripXmlCommentsCdataAndPi", () => {
  it("drops comments even when the body contains extra <!-- (CodeQL leftover)", () => {
    const { text, unclosed } = stripXmlCommentsCdataAndPi(
      "<!--<!-- --><root/>",
    );
    expect(unclosed).toBe(false);
    expect(text).toBe("<root/>");
    expect(text.includes("<!--")).toBe(false);
  });

  it("flags unclosed comments instead of leaving <!-- in the output", () => {
    const { text, unclosed } = stripXmlCommentsCdataAndPi("<root><!-- oops");
    expect(unclosed).toBe(true);
    expect(text.includes("<!--")).toBe(false);
  });
});

describe("hasXmlParseError", () => {
  it("accepts empty, self-closing, and balanced tags", () => {
    expect(hasXmlParseError("")).toBe(false);
    expect(hasXmlParseError("   ")).toBe(false);
    expect(hasXmlParseError("<root/>")).toBe(false);
    expect(hasXmlParseError("<root></root>")).toBe(false);
    expect(hasXmlParseError("<a><b/></a>")).toBe(false);
  });

  it("flags non-XML text and unbalanced tags", () => {
    expect(hasXmlParseError("not xml")).toBe(true);
    expect(hasXmlParseError("<root><unclosed>")).toBe(true);
    expect(hasXmlParseError("<a></b>")).toBe(true);
  });

  it("ignores comments, CDATA, and PIs for the tag stack", () => {
    expect(hasXmlParseError("<!--<!-- --><root/>")).toBe(false);
    expect(hasXmlParseError("<?xml version=\"1.0\"?><root></root>")).toBe(false);
    expect(hasXmlParseError("<root><![CDATA[<notatag>]]></root>")).toBe(false);
  });

  it("flags unclosed comments as a parse error", () => {
    expect(hasXmlParseError("<root><!-- oops")).toBe(true);
  });
});

describe("ApplicationFileDetailPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    vi.spyOn(window, "confirm").mockReturnValue(true);
    getApplicationFileDetail.mockReset();
    updateApplicationFile.mockReset();
    lockApplicationFile.mockReset();
    unlockApplicationFile.mockReset();
    getApplicationFileBytes.mockReset();
    replaceApplicationFileBytes.mockReset();
    lockApplicationFile.mockResolvedValue({ locker: "Admin", session: "s1" });
    unlockApplicationFile.mockResolvedValue(undefined);
  });

  it("shows detail load 404 via APPFILE_DETAIL_ERROR path", async () => {
    getApplicationFileDetail.mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: null,
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-appfile-detail-error").textContent).toContain(
      DEV_MSG.APPFILE_DETAIL_ERROR,
    );
  });

  it("renders structured designGaps entries with machine code", async () => {
    getApplicationFileDetail.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/a.css",
      name: "a.css",
      content: "body{}",
      designGaps: [{ code: "APPFILE_GAP", message: "Application file design gap" }],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-gaps")).toBeTruthy();
    });
    const gaps = screen.getByTestId("developer-appfile-gaps");
    expect(gaps.textContent).toContain("Application file design gap");
    expect(gaps.querySelector('li[data-gap-code="APPFILE_GAP"]')).toBeTruthy();
  });

  it("falls back to APPLICATION_FILE_DESIGN_GAPS when detail omits gaps (#8905)", async () => {
    getApplicationFileDetail.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/a.css",
      name: "a.css",
      content: "body{}",
      designGaps: [],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-gaps")).toBeTruthy();
    });
    // The mocked fallback constant carries the entry { message: "gap-binary" }.
    expect(screen.getByTestId("developer-appfile-gaps").textContent).toContain("gap-binary");
  });

  it("shows detail load 500", async () => {
    getApplicationFileDetail.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-detail-error").textContent).toContain(
        "(500)",
      );
    });
  });

  it("maps save 403 to APPFILE_FORBIDDEN", async () => {
    getApplicationFileDetail.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/a.css",
      name: "a.css",
      content: "body{}",
      designGaps: [{ message: "gap-lock" }],
    });
    updateApplicationFile.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: null,
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-content-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-appfile-lock-edit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-appfile-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    fireEvent.change(screen.getByTestId("developer-appfile-content-editor"), {
      target: { value: "body{color:red}" },
    });
    fireEvent.click(screen.getByTestId("developer-appfile-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-detail-error").textContent).toContain(
        DEV_MSG.APPFILE_FORBIDDEN,
      );
    });
  });

  it("maps save 500 to APPFILE_SAVE_ERROR", async () => {
    getApplicationFileDetail.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/a.css",
      name: "a.css",
      content: "body{}",
      designGaps: [{ message: "gap-lock" }],
    });
    updateApplicationFile.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-content-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-appfile-lock-edit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-appfile-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    fireEvent.change(screen.getByTestId("developer-appfile-content-editor"), {
      target: { value: "body{color:red}" },
    });
    fireEvent.click(screen.getByTestId("developer-appfile-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-detail-error").textContent).toContain(
        DEV_MSG.APPFILE_SAVE_ERROR,
      );
    });
  });

  it("disables save for non-admin and shows admin hint", async () => {
    getApplicationFileDetail.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/a.css",
      name: "a.css",
      content: "body{}",
      designGaps: [{ message: "gap-lock" }],
    });
    renderDetail(false);
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-lock-save")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("developer-appfile-lock-save") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByTestId("developer-appfile-admin-hint").textContent).toBe(
      DEV_MSG.APPFILE_SAVE_ADMIN_ONLY,
    );
    expect(updateApplicationFile).not.toHaveBeenCalled();
  });

  it("blocks editor when contentLength exceeds ceiling", async () => {
    getApplicationFileDetail.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/big.bin",
      name: "big.bin",
      content: "x",
      contentLength: 3 * 1024 * 1024,
      designGaps: [{ message: "gap-lock" }],
    });
    renderDetail(true, "ApplicationFiles/big.bin");
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-detail-error").textContent).toBe(
        DEV_MSG.APPFILE_TOO_LARGE,
      );
    });
    expect(screen.queryByTestId("developer-appfile-content-editor")).toBeNull();
  });

  it("confirms malformed XML save through in-app dialog without window.confirm", async () => {
    const confirmSpy = vi.spyOn(window, "confirm");
    getApplicationFileDetail.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/a.xml",
      name: "a.xml",
      content: "<root/>",
      designGaps: [{ message: "gap-lock" }],
    });
    updateApplicationFile.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/a.xml",
      name: "a.xml",
      content: "<root><unclosed>",
      designGaps: [{ message: "gap-lock" }],
    });
    renderDetail(true, "ApplicationFiles/a.xml");
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-content-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-appfile-lock-edit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-appfile-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    fireEvent.change(screen.getByTestId("developer-appfile-content-editor"), {
      target: { value: "<root><unclosed>" },
    });
    fireEvent.click(screen.getByTestId("developer-appfile-lock-save"));

    const dialog = screen.getByTestId("developer-catalog-confirm-dialog");
    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(screen.getByTestId("developer-catalog-confirm-body").textContent).toBe(
      DEV_MSG.APPFILE_XML_CONFIRM,
    );
    expect(screen.getByTestId("developer-catalog-confirm-submit").textContent).toBe(
      DEV_MSG.APPFILE_XML_CONFIRM_SUBMIT,
    );
    expect(document.getElementById("developer-catalog-confirm-title")?.textContent).toBe(
      DEV_MSG.APPFILE_XML_CONFIRM_TITLE,
    );
    expect(document.activeElement).toBe(
      screen.getByTestId("developer-catalog-confirm-cancel"),
    );
    expect(updateApplicationFile).not.toHaveBeenCalled();

    // Cancel closes without saving.
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-cancel"));
    expect(screen.queryByTestId("developer-catalog-confirm-dialog")).toBeNull();
    expect(updateApplicationFile).not.toHaveBeenCalled();

    // Escape closes without saving.
    fireEvent.click(screen.getByTestId("developer-appfile-lock-save"));
    expect(screen.getByTestId("developer-catalog-confirm-dialog")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("developer-catalog-confirm-dialog")).toBeNull();
    expect(updateApplicationFile).not.toHaveBeenCalled();

    // Confirm proceeds with the save.
    fireEvent.click(screen.getByTestId("developer-appfile-lock-save"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(updateApplicationFile).toHaveBeenCalledWith(
        "sys_resources",
        "ApplicationFiles/a.xml",
        { content: "<root><unclosed>" },
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-editor-notice").textContent).toBe(
        DEV_MSG.LOCK_SAVED_RELEASED,
      );
    });
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it("keeps malformed XML save guarded when window.confirm is unavailable", async () => {
    const desc = Object.getOwnPropertyDescriptor(window, "confirm");
    Object.defineProperty(window, "confirm", {
      configurable: true,
      value: undefined,
    });
    try {
      getApplicationFileDetail.mockResolvedValue({
        applicationName: "sys_resources",
        path: "ApplicationFiles/a.xml",
        name: "a.xml",
        content: "<root/>",
        designGaps: [{ message: "gap-lock" }],
      });
      renderDetail(true, "ApplicationFiles/a.xml");
      await waitFor(() => {
        expect(screen.getByTestId("developer-appfile-content-editor")).toBeTruthy();
      });
      fireEvent.click(screen.getByTestId("developer-appfile-lock-edit"));
      await waitFor(() => {
        expect(
          screen.getByTestId("developer-appfile-lock-icon").getAttribute("title"),
        ).toMatch(/Locked by/i);
      });
      fireEvent.change(screen.getByTestId("developer-appfile-content-editor"), {
        target: { value: "<root><unclosed>" },
      });
      fireEvent.click(screen.getByTestId("developer-appfile-lock-save"));
      expect(screen.getByTestId("developer-catalog-confirm-dialog")).toBeTruthy();
      fireEvent.click(screen.getByTestId("developer-catalog-confirm-cancel"));
      expect(updateApplicationFile).not.toHaveBeenCalled();
      // Direct headless use of the guard still blocks without an answer.
      expect(confirmMalformedXmlSave("a.xml", "<broken")).toEqual({
        proceed: false,
        blockedError: DEV_MSG.APPFILE_XML_BLOCKED,
      });
    } finally {
      if (desc) {
        Object.defineProperty(window, "confirm", desc);
      } else {
        delete (window as unknown as { confirm?: unknown }).confirm;
      }
    }
  });

  it("confirms dirty discard through in-app dialog on Back without window.confirm", async () => {
    const confirmSpy = vi.spyOn(window, "confirm");
    const onBack = vi.fn();
    getApplicationFileDetail.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/a.css",
      name: "a.css",
      content: "body{}",
      designGaps: [{ message: "gap-binary" }],
    });
    renderDetail(true, "ApplicationFiles/a.css", onBack);
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-content-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-appfile-lock-edit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-appfile-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    fireEvent.change(screen.getByTestId("developer-appfile-content-editor"), {
      target: { value: "body{color:blue}" },
    });

    fireEvent.click(screen.getByTestId("developer-appfile-back"));
    const dialog = screen.getByTestId("developer-catalog-confirm-dialog");
    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(screen.getByTestId("developer-catalog-confirm-body").textContent).toBe(
      DEV_MSG.APPFILE_UNSAVED_CONFIRM,
    );
    expect(screen.getByTestId("developer-catalog-confirm-submit").textContent).toBe(
      DEV_MSG.APPFILE_UNSAVED_CONFIRM_SUBMIT,
    );
    expect(document.getElementById("developer-catalog-confirm-title")?.textContent).toBe(
      DEV_MSG.APPFILE_UNSAVED_CONFIRM_TITLE,
    );
    expect(document.activeElement).toBe(
      screen.getByTestId("developer-catalog-confirm-cancel"),
    );

    // Cancel keeps the editor and the lock.
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-cancel"));
    expect(screen.queryByTestId("developer-catalog-confirm-dialog")).toBeNull();
    expect(onBack).not.toHaveBeenCalled();
    expect(unlockApplicationFile).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-appfile-detail")).toBeTruthy();

    // Escape also cancels.
    fireEvent.click(screen.getByTestId("developer-appfile-back"));
    expect(screen.getByTestId("developer-catalog-confirm-dialog")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("developer-catalog-confirm-dialog")).toBeNull();
    expect(onBack).not.toHaveBeenCalled();

    // Confirm releases the lock and leaves without saving.
    fireEvent.click(screen.getByTestId("developer-appfile-back"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(onBack).toHaveBeenCalled();
    });
    expect(unlockApplicationFile).toHaveBeenCalledWith(
      "sys_resources",
      "ApplicationFiles/a.css",
    );
    expect(updateApplicationFile).not.toHaveBeenCalled();
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it("disables save until lock is held then unlocks", async () => {
    getApplicationFileDetail.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/a.css",
      name: "a.css",
      content: "body{}",
      designGaps: [{ message: "gap-binary" }],
    });
    updateApplicationFile.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/a.css",
      name: "a.css",
      content: "body{color:red}",
      designGaps: [{ message: "gap-binary" }],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-lock-save")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-appfile-lock-save") as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByTestId("developer-appfile-lock-edit"));
    await waitFor(() => {
      expect(lockApplicationFile).toHaveBeenCalledWith(
        "sys_resources",
        "ApplicationFiles/a.css",
      );
    });
    fireEvent.change(screen.getByTestId("developer-appfile-content-editor"), {
      target: { value: "body{color:red}" },
    });
    fireEvent.click(screen.getByTestId("developer-appfile-lock-save"));
    await waitFor(() => {
      expect(updateApplicationFile).toHaveBeenCalled();
    });
    // Save releases the lock (#8008): Cancel is disabled once unlocked.
    await waitFor(() => {
      expect(unlockApplicationFile).toHaveBeenCalledWith(
        "sys_resources",
        "ApplicationFiles/a.css",
      );
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-appfile-lock-icon").getAttribute("title"),
      ).toBe("Not locked");
    });
    expect(
      (screen.getByTestId("developer-appfile-lock-cancel") as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("cancel discards edits and releases the lock without saving", async () => {
    getApplicationFileDetail.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/a.css",
      name: "a.css",
      content: "body{}",
      designGaps: [{ message: "gap-binary" }],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-content-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-appfile-lock-edit"));
    await waitFor(() => {
      expect(lockApplicationFile).toHaveBeenCalledWith(
        "sys_resources",
        "ApplicationFiles/a.css",
      );
    });
    fireEvent.change(screen.getByTestId("developer-appfile-content-editor"), {
      target: { value: "body{color:blue}" },
    });
    fireEvent.click(screen.getByTestId("developer-appfile-lock-cancel"));
    await waitFor(() => {
      expect(unlockApplicationFile).toHaveBeenCalledWith(
        "sys_resources",
        "ApplicationFiles/a.css",
      );
    });
    expect(updateApplicationFile).not.toHaveBeenCalled();
    expect(
      (screen.getByTestId("developer-appfile-content-editor") as HTMLTextAreaElement).value,
    ).toBe("body{}");
  });

  it("formatBytes renders portable human-readable sizes", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(null)).toBe("—");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(3.5 * 1024 * 1024)).toBe("3.5 MB");
  });

  it("shows the binary download/replace view instead of the text editor", async () => {
    getApplicationFileDetail.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/blob.bin",
      name: "blob.bin",
      binary: true,
      contentLength: 3 * 1024 * 1024,
      designGaps: [],
    });
    renderDetail(true, "ApplicationFiles/blob.bin");
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-binary")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-appfile-content-editor")).toBeNull();
    // Shared toolbar always renders Save (disabled for binary: no text dirty).
    expect((screen.getByTestId("developer-appfile-lock-save") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("developer-appfile-download")).toBeTruthy();
    expect(screen.getByTestId("developer-appfile-replace")).toBeTruthy();
    // Binary view is not a text-too-large error: the >2MB gate is bypassed.
    expect(screen.queryByTestId("developer-appfile-detail-error")).toBeNull();
  });

  it("downloads binary bytes through a blob anchor", async () => {
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => "blob:mock");
    URL.revokeObjectURL = vi.fn();
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    try {
      getApplicationFileDetail.mockResolvedValue({
        applicationName: "sys_resources",
        path: "ApplicationFiles/blob.bin",
        name: "blob.bin",
        binary: true,
        contentLength: 12,
        designGaps: [],
      });
      getApplicationFileBytes.mockResolvedValue({
        bytes: new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
        contentType: "application/octet-stream",
      });
      renderDetail(true, "ApplicationFiles/blob.bin");
      await waitFor(() => {
        expect(screen.getByTestId("developer-appfile-download")).toBeTruthy();
      });
      fireEvent.click(screen.getByTestId("developer-appfile-download"));
      await waitFor(() => {
        expect(getApplicationFileBytes).toHaveBeenCalledWith(
          "sys_resources",
          "ApplicationFiles/blob.bin",
        );
      });
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(URL.createObjectURL).toHaveBeenCalledWith(
        expect.objectContaining({ type: "application/octet-stream" }),
      );
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:mock");
    } finally {
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
      clickSpy.mockRestore();
    }
  });

  it("download failure maps to APPFILE_DOWNLOAD_ERROR", async () => {
    getApplicationFileDetail.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/blob.bin",
      name: "blob.bin",
      binary: true,
      contentLength: 12,
      designGaps: [],
    });
    getApplicationFileBytes.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    renderDetail(true, "ApplicationFiles/blob.bin");
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-download")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-appfile-download"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-detail-error").textContent).toContain(
        DEV_MSG.APPFILE_DOWNLOAD_ERROR,
      );
    });
  });

  it("keeps replace disabled until the file is locked", async () => {
    getApplicationFileDetail.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/blob.bin",
      name: "blob.bin",
      binary: true,
      contentLength: 12,
      designGaps: [],
    });
    renderDetail(true, "ApplicationFiles/blob.bin");
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-replace")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("developer-appfile-replace") as HTMLInputElement).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByTestId("developer-appfile-lock-edit"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-appfile-replace") as HTMLInputElement).disabled,
      ).toBe(false);
    });
  });

  it("replaces binary bytes after acquiring the lock", async () => {
    getApplicationFileDetail.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/blob.bin",
      name: "blob.bin",
      binary: true,
      contentLength: 12,
      designGaps: [],
    });
    replaceApplicationFileBytes.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/blob.bin",
      name: "blob.bin",
      binary: true,
      contentLength: 21,
      designGaps: [],
    });
    renderDetail(true, "ApplicationFiles/blob.bin");
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-replace")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-appfile-lock-edit"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-appfile-replace") as HTMLInputElement).disabled,
      ).toBe(false);
    });
    // Plain file-like object: host Blob.arrayBuffer() is not reliable in jsdom.
    const file = {
      name: "replacement.bin",
      arrayBuffer: vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3, 4]).buffer),
    };
    fireEvent.change(screen.getByTestId("developer-appfile-replace"), {
      target: { files: [file] },
    });
    await waitFor(() => {
      expect(replaceApplicationFileBytes).toHaveBeenCalledTimes(1);
    });
    const [app, p, bytes] = replaceApplicationFileBytes.mock.calls[0];
    expect(app).toBe("sys_resources");
    expect(p).toBe("ApplicationFiles/blob.bin");
    expect(Array.from(bytes)).toEqual([1, 2, 3, 4]);
    expect(screen.getByTestId("developer-appfile-editor-notice").textContent).toBe(
      DEV_MSG.APPFILE_REPLACED,
    );
    expect((screen.getByTestId("developer-appfile-replace") as HTMLInputElement).value).toBe(
      "",
    );
  });

  it("flips back to the text editor when a replacement is UTF-8 text", async () => {
    getApplicationFileDetail.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/blob.txt",
      name: "blob.txt",
      binary: true,
      contentLength: 5,
      designGaps: [],
    });
    replaceApplicationFileBytes.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/blob.txt",
      name: "blob.txt",
      binary: false,
      content: "hello",
      contentLength: 5,
      designGaps: [],
    });
    renderDetail(true, "ApplicationFiles/blob.txt");
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-replace")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-appfile-lock-edit"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-appfile-replace") as HTMLInputElement).disabled,
      ).toBe(false);
    });
    const file = {
      name: "text.txt",
      arrayBuffer: vi.fn().mockResolvedValue(new Uint8Array([104, 105]).buffer),
    };
    fireEvent.change(screen.getByTestId("developer-appfile-replace"), {
      target: { files: [file] },
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-content-editor")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-appfile-content-editor") as HTMLTextAreaElement).value)
      .toBe("hello");
  });

  it("maps replace 404 to APPFILE_NOT_FOUND", async () => {
    getApplicationFileDetail.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/blob.bin",
      name: "blob.bin",
      binary: true,
      contentLength: 12,
      designGaps: [],
    });
    replaceApplicationFileBytes.mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: null,
    });
    renderDetail(true, "ApplicationFiles/blob.bin");
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-replace")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-appfile-lock-edit"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-appfile-replace") as HTMLInputElement).disabled,
      ).toBe(false);
    });
    const file = {
      name: "replacement.bin",
      arrayBuffer: vi.fn().mockResolvedValue(new Uint8Array([1]).buffer),
    };
    fireEvent.change(screen.getByTestId("developer-appfile-replace"), {
      target: { files: [file] },
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-detail-error").textContent).toContain(
        DEV_MSG.APPFILE_NOT_FOUND,
      );
    });
  });

  it("mapAppFileWriteError maps 403/404/409 and falls back to default", () => {
    expect(mapAppFileWriteError({ status: 403, statusText: "Forbidden", body: null }, "def")).toContain(
      DEV_MSG.APPFILE_FORBIDDEN,
    );
    expect(mapAppFileWriteError({ status: 404, statusText: "Not Found", body: null }, "def")).toContain(
      DEV_MSG.APPFILE_NOT_FOUND,
    );
    expect(mapAppFileWriteError({ status: 409, statusText: "Conflict", body: null }, "def")).toContain(
      DEV_MSG.APPFILE_LOCK_CONFLICT,
    );
    expect(mapAppFileWriteError({ status: 500, statusText: "Err", body: null }, "def")).toContain(
      "def",
    );
  });

  it("confirmMalformedXmlSave uses the supplied answer and blocks when unavailable", () => {
    expect(confirmMalformedXmlSave("a.css", "not xml")).toEqual({ proceed: true });
    expect(confirmMalformedXmlSave("a.xml", "<root/>")).toEqual({ proceed: true });
    expect(needsMalformedXmlConfirmation("a.css", "not xml")).toBe(false);
    expect(needsMalformedXmlConfirmation("a.xml", "<broken")).toBe(true);

    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
    expect(confirmMalformedXmlSave("a.xml", "<broken", confirm)).toEqual({ proceed: false });
    expect(confirmMalformedXmlSave("a.xml", "<broken", confirm)).toEqual({ proceed: true });
    expect(confirm).toHaveBeenNthCalledWith(1, DEV_MSG.APPFILE_XML_CONFIRM);

    const confirmSpy = vi.spyOn(window, "confirm");
    expect(confirmMalformedXmlSave("a.xsl", "<broken")).toEqual({
      proceed: false,
      blockedError: DEV_MSG.APPFILE_XML_BLOCKED,
    });
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it("shows 409 locker name with retry and recovers on retry (#8008)", async () => {
    getApplicationFileDetail.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/a.css",
      name: "a.css",
      content: "body{}",
      designGaps: [{ message: "gap-binary" }],
    });
    lockApplicationFile
      .mockRejectedValueOnce({
        status: 409,
        statusText: "Conflict",
        body: { locker: "Mallory" },
      })
      .mockResolvedValueOnce({ locker: "Admin", session: "s1" });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-appfile-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-detail-error").textContent).toContain(
        "Mallory",
      );
    });
    expect(
      (screen.getByTestId("developer-appfile-lock-edit") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByTestId("developer-appfile-lock-retry")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-appfile-lock-retry"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-appfile-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    expect(screen.queryByTestId("developer-appfile-lock-retry")).toBeNull();
  });

  it("lock toast shows locker, lock time, and last save (#8008)", async () => {
    getApplicationFileDetail.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/a.css",
      name: "a.css",
      content: "body{}",
      designGaps: [{ message: "gap-binary" }],
    });
    lockApplicationFile.mockResolvedValue({
      locker: "Admin",
      session: "s1",
      lockAcquiredTime: "2026-01-01T00:00:00.000Z",
    });
    updateApplicationFile.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/a.css",
      name: "a.css",
      content: "body{color:red}",
      designGaps: [{ message: "gap-binary" }],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-content-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-appfile-lock-edit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-appfile-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    fireEvent.click(screen.getByTestId("developer-appfile-lock-icon"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-lock-toast")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-appfile-lock-toast-user").textContent).toContain(
      "Admin",
    );
    expect(screen.getByTestId("developer-appfile-lock-toast-at")).toBeTruthy();
    expect(screen.getByTestId("developer-appfile-lock-toast-saved").textContent).toContain(
      "Not saved yet",
    );
    fireEvent.click(screen.getByTestId("developer-appfile-lock-toast-close"));
    // Save, then re-lock: the toast remembers the last save.
    fireEvent.change(screen.getByTestId("developer-appfile-content-editor"), {
      target: { value: "body{color:red}" },
    });
    fireEvent.click(screen.getByTestId("developer-appfile-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-editor-notice").textContent).toBe(
        DEV_MSG.LOCK_SAVED_RELEASED,
      );
    });
    fireEvent.click(screen.getByTestId("developer-appfile-lock-edit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-appfile-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    fireEvent.click(screen.getByTestId("developer-appfile-lock-icon"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-appfile-lock-toast-saved").textContent,
      ).toContain("Last saved");
    });
  });

  it("save-release 404 is treated as released (#8008)", async () => {
    getApplicationFileDetail.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/a.css",
      name: "a.css",
      content: "body{}",
      designGaps: [{ message: "gap-binary" }],
    });
    updateApplicationFile.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/a.css",
      name: "a.css",
      content: "body{color:red}",
      designGaps: [{ message: "gap-binary" }],
    });
    unlockApplicationFile.mockRejectedValueOnce({
      status: 404,
      statusText: "Not Found",
      body: null,
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-content-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-appfile-lock-edit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-appfile-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    fireEvent.change(screen.getByTestId("developer-appfile-content-editor"), {
      target: { value: "body{color:red}" },
    });
    fireEvent.click(screen.getByTestId("developer-appfile-lock-save"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-appfile-lock-icon").getAttribute("title"),
      ).toBe("Not locked");
    });
    expect(screen.getByTestId("developer-appfile-editor-notice").textContent).toBe(
      DEV_MSG.LOCK_SAVED_RELEASED,
    );
  });

  it("save-release failure keeps edit mode and surfaces unlock error (#8008)", async () => {
    getApplicationFileDetail.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/a.css",
      name: "a.css",
      content: "body{}",
      designGaps: [{ message: "gap-binary" }],
    });
    updateApplicationFile.mockResolvedValue({
      applicationName: "sys_resources",
      path: "ApplicationFiles/a.css",
      name: "a.css",
      content: "body{color:red}",
      designGaps: [{ message: "gap-binary" }],
    });
    unlockApplicationFile.mockRejectedValueOnce({
      status: 500,
      statusText: "Server Error",
      body: null,
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-content-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-appfile-lock-edit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-appfile-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    fireEvent.change(screen.getByTestId("developer-appfile-content-editor"), {
      target: { value: "body{color:red}" },
    });
    fireEvent.click(screen.getByTestId("developer-appfile-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-detail-error").textContent).toContain(
        DEV_MSG.APPFILE_UNLOCK_ERROR,
      );
    });
    // Still holds the lock so Cancel can retry the release.
    expect(
      screen.getByTestId("developer-appfile-lock-icon").getAttribute("title"),
    ).toMatch(/Locked by/i);
    expect(
      (screen.getByTestId("developer-appfile-lock-cancel") as HTMLButtonElement).disabled,
    ).toBe(false);
  });
});
