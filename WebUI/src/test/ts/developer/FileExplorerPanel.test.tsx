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
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionRedirectError } from "../../../main/ts/api/client";
import * as api from "../../../main/ts/api/developer/fileExplorerApi";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { FileExplorerPanel } from "../../../main/ts/developer/FileExplorerPanel";

vi.mock("../../../main/ts/api/developer/fileExplorerApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/fileExplorerApi")>();
  return {
    ...actual,
    listFileExplorerRoots: vi.fn(),
    listFileExplorerChildren: vi.fn(),
    getFileExplorerContent: vi.fn(),
    downloadFileExplorerFile: vi.fn(),
  };
});

const listFileExplorerRoots = api.listFileExplorerRoots as ReturnType<typeof vi.fn>;
const listFileExplorerChildren = api.listFileExplorerChildren as ReturnType<typeof vi.fn>;
const getFileExplorerContent = api.getFileExplorerContent as ReturnType<typeof vi.fn>;
const downloadFileExplorerFile = api.downloadFileExplorerFile as ReturnType<typeof vi.fn>;

describe("FileExplorerPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    listFileExplorerRoots.mockReset();
    listFileExplorerChildren.mockReset();
    getFileExplorerContent.mockReset();
    downloadFileExplorerFile.mockReset();
    getFileExplorerContent.mockRejectedValue(new Error("not stubbed"));
  });

  it("lists roots and drills into a directory then back", async () => {
    listFileExplorerRoots.mockResolvedValue([
      { id: "rx_resources", displayName: "rx_resources", exists: true },
    ]);
    listFileExplorerChildren.mockImplementation(async (_id: string, path?: string | null) => {
      if (!path) {
        return [
          { name: "css", relativePath: "css", directory: true },
          { name: "readme.txt", relativePath: "readme.txt", directory: false, size: 40 },
        ];
      }
      if (path === "css") {
        return [{ name: "theme.css", relativePath: "css/theme.css", directory: false, size: 8 }];
      }
      return [];
    });
    render(<FileExplorerPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-roots-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-fe-open-root"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-children-table")).toBeTruthy();
    });
    expect(listFileExplorerChildren).toHaveBeenCalledWith("rx_resources", "");
    expect(screen.getByTestId("developer-fe-open-file").textContent).toBe("readme.txt");
    fireEvent.click(screen.getByTestId("developer-fe-open-dir"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-open-file").textContent).toBe("theme.css");
    });
    expect(listFileExplorerChildren).toHaveBeenCalledWith("rx_resources", "css");
    fireEvent.click(screen.getByTestId("developer-fe-up"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-open-dir")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-fe-back-roots"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-roots-table")).toBeTruthy();
    });
  });

  it("shows empty state when no roots are configured", async () => {
    listFileExplorerRoots.mockResolvedValue([]);
    render(<FileExplorerPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-fe-empty").textContent).toBe(DEV_MSG.FE_EMPTY);
  });

  it("shows empty children when a root has no entries", async () => {
    listFileExplorerRoots.mockResolvedValue([
      { id: "drop", displayName: "Drop", exists: true },
    ]);
    listFileExplorerChildren.mockResolvedValue([]);
    render(<FileExplorerPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-open-root")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-fe-open-root"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-children-empty")).toBeTruthy();
    });
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    listFileExplorerRoots.mockRejectedValue(new SessionRedirectError());
    render(<FileExplorerPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-fe-error").textContent).toBe(DEV_MSG.SESSION_REDIRECT);
  });

  it("shows children error without leaving browse chrome", async () => {
    listFileExplorerRoots.mockResolvedValue([
      { id: "drop", displayName: "Drop", exists: false },
    ]);
    listFileExplorerChildren.mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: { message: "Path not found" },
    });
    render(<FileExplorerPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-open-root")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-fe-open-root"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-children-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-fe-browse")).toBeTruthy();
    expect(screen.getByTestId("developer-fe-children-error").textContent).toContain(
      DEV_MSG.FE_CHILDREN_ERROR,
    );
  });

  async function openSingleFile() {
    listFileExplorerRoots.mockResolvedValue([
      { id: "rx_resources", displayName: "rx_resources", exists: true },
    ]);
    listFileExplorerChildren.mockResolvedValue([
      { name: "readme.txt", relativePath: "readme.txt", directory: false, size: 5 },
    ]);
    render(<FileExplorerPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-open-root")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-fe-open-root"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-open-file")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-fe-open-file"));
  }

  it("opens a read-only text preview with download for a file", async () => {
    getFileExplorerContent.mockResolvedValue({
      name: "readme.txt",
      relativePath: "readme.txt",
      size: 5,
      truncated: false,
      binary: false,
      content: "hello",
    });
    await openSingleFile();
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-preview-content")).toBeTruthy();
    });
    expect(getFileExplorerContent).toHaveBeenCalledWith("rx_resources", "readme.txt");
    expect(screen.getByTestId("developer-fe-preview-content").textContent).toBe("hello");
    expect(screen.queryByTestId("developer-fe-preview-binary")).toBeNull();
    expect(screen.getByTestId("developer-fe-download")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-fe-preview-close"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-fe-preview")).toBeNull();
    });
  });

  it("shows a binary notice with download instead of crashing", async () => {
    getFileExplorerContent.mockResolvedValue({
      name: "logo.png",
      relativePath: "logo.png",
      size: 40,
      truncated: false,
      binary: true,
    });
    await openSingleFile();
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-preview-binary")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-fe-preview-content")).toBeNull();
    expect(screen.getByTestId("developer-fe-download")).toBeTruthy();
  });

  it("hides the truncation banner for oversized binary files", async () => {
    getFileExplorerContent.mockResolvedValue({
      name: "big.bin",
      relativePath: "big.bin",
      size: 300000,
      truncated: true,
      binary: true,
    });
    await openSingleFile();
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-preview-binary")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-fe-preview-truncated")).toBeNull();
  });

  it("shows a truncation notice for oversized files", async () => {
    getFileExplorerContent.mockResolvedValue({
      name: "big.txt",
      relativePath: "big.txt",
      size: 300000,
      truncated: true,
      binary: false,
      content: "aaa",
    });
    await openSingleFile();
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-preview-truncated")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-fe-preview-content").textContent).toBe("aaa");
  });

  it("closes the preview when navigating into a directory row", async () => {
    getFileExplorerContent.mockResolvedValue({
      name: "readme.txt",
      relativePath: "readme.txt",
      size: 5,
      binary: false,
      content: "hello",
    });
    listFileExplorerRoots.mockResolvedValue([
      { id: "rx_resources", displayName: "rx_resources", exists: true },
    ]);
    listFileExplorerChildren.mockImplementation(async (_id: string, path?: string | null) => {
      if (!path) {
        return [
          { name: "css", relativePath: "css", directory: true },
          { name: "readme.txt", relativePath: "readme.txt", directory: false, size: 5 },
        ];
      }
      return [];
    });
    render(<FileExplorerPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-open-root")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-fe-open-root"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-open-file")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-fe-open-file"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-preview")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-fe-child-row-0"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-fe-preview")).toBeNull();
    });
  });

  it("shows a preview error without crashing on REST failure", async () => {
    getFileExplorerContent.mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: { message: "Path not found" },
    });
    await openSingleFile();
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-preview-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-fe-preview-error").textContent).toContain(
      DEV_MSG.FE_PREVIEW_ERROR,
    );
  });

  it("download streams bytes through a blob anchor and reports errors", async () => {
    getFileExplorerContent.mockResolvedValue({
      name: "readme.txt",
      relativePath: "readme.txt",
      size: 5,
      binary: false,
      content: "hello",
    });
    const bytes = new Uint8Array([104, 101, 108, 108, 111]);
    downloadFileExplorerFile.mockResolvedValue({
      bytes,
      contentType: "text/plain",
      contentDisposition: 'attachment; filename="readme.txt"',
    });
    const urls: string[] = [];
    const created: { href: string; download: string }[] = [];
    const realCreate = URL.createObjectURL;
    const realRevoke = URL.revokeObjectURL;
    URL.createObjectURL = ((blob: Blob) => {
      urls.push(`blob:${(blob as Blob).size}`);
      return "blob:mock";
    }) as typeof URL.createObjectURL;
    const realCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((tag: string, ...rest: unknown[]) => {
      const el = realCreateElement(tag as "a", ...(rest as []));
      if (tag === "a") {
        const anchor = el as HTMLAnchorElement;
        const origClick = anchor.click.bind(anchor);
        anchor.click = () => {
          created.push({ href: anchor.href, download: anchor.download });
        };
        void origClick;
      }
      return el;
    }) as typeof document.createElement);
    try {
      await openSingleFile();
      await waitFor(() => {
        expect(screen.getByTestId("developer-fe-download")).toBeTruthy();
      });
      fireEvent.click(screen.getByTestId("developer-fe-download"));
      await waitFor(() => {
        expect(downloadFileExplorerFile).toHaveBeenCalledWith(
          "rx_resources",
          "readme.txt",
        );
      });
      await waitFor(() => {
        expect(created.length).toBe(1);
      });
      expect(created[0].download).toBe("readme.txt");
      expect(urls.length).toBe(1);
    } finally {
      URL.createObjectURL = realCreate;
      URL.revokeObjectURL = realRevoke;
      vi.restoreAllMocks();
    }
  });

  it("download failure surfaces a download error without losing the preview", async () => {
    getFileExplorerContent.mockResolvedValue({
      name: "readme.txt",
      relativePath: "readme.txt",
      size: 5,
      binary: false,
      content: "hello",
    });
    downloadFileExplorerFile.mockRejectedValue({
      status: 500,
      statusText: "Error",
      body: {},
    });
    await openSingleFile();
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-download")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-fe-download"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-download-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-fe-download-error").textContent).toContain(
      DEV_MSG.FE_DOWNLOAD_ERROR,
    );
    expect(screen.getByTestId("developer-fe-preview-content")).toBeTruthy();
    expect(screen.getByTestId("developer-fe-download")).toBeTruthy();
  });

  it("discards a stale in-flight download when the preview switches", async () => {
    getFileExplorerContent.mockResolvedValue({
      name: "readme.txt",
      relativePath: "readme.txt",
      size: 5,
      binary: false,
      content: "hello",
    });
    let resolveDownload: ((value: unknown) => void) | null = null;
    downloadFileExplorerFile.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveDownload = resolve;
        }),
    );
    await openSingleFile();
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-download")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-fe-download"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-download")).toBeDisabled();
    });
    fireEvent.click(screen.getByTestId("developer-fe-preview-close"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-fe-preview")).toBeNull();
    });
    resolveDownload?.({
      bytes: new Uint8Array([104, 105]),
      contentType: "text/plain",
      contentDisposition: "",
    });
    fireEvent.click(screen.getByTestId("developer-fe-open-file"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-download")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-fe-download")).not.toBeDisabled();
    expect(screen.queryByTestId("developer-fe-download-error")).toBeNull();
  });
});
