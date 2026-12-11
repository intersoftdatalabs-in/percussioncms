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

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyFailedBinaryMeta,
  applyFileInputChange,
  applyLoadedBinaryMeta,
  blobPreviewSrc,
  clearFileField,
  displayBinaryFileName,
  FileFieldWidget,
  previewUrlForPick,
  requestStoredDownload,
  resolveInputTouchKind,
  saveBinaryDownload,
} from "../../../../main/ts/editor/widgets/FileFieldWidget";
import { ImageFieldWidget } from "../../../../main/ts/editor/widgets/ImageFieldWidget";

describe("FileFieldWidget", () => {
  afterEach(() => {
    cleanup();
  });

  it("disables the file input in read-only view mode", async () => {
    render(
      <FileFieldWidget
        itemId="42"
        name="item_file_attachment"
        readOnly
        loadMeta={async () => ({
          contentId: "42",
          field: "item_file_attachment",
          filename: "spec.pdf",
          contentType: "application/pdf",
          present: true,
        })}
        onFile={vi.fn()}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-item_file_attachment")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("editor-file-item_file_attachment") as HTMLInputElement).disabled,
    ).toBe(true);
    const download = (await screen.findByTestId(
      "editor-file-download-item_file_attachment",
    )) as HTMLButtonElement;
    expect(download.disabled).toBe(false);
    expect(screen.queryByTestId("editor-file-clear-item_file_attachment")).toBeNull();
  });

  it("marks a stored file cleared locally and does not download", async () => {
    const onClear = vi.fn();
    const onFile = vi.fn();
    const downloadBinary = vi.fn();
    render(
      <FileFieldWidget
        itemId="42"
        name="item_file_attachment"
        readOnly={false}
        loadMeta={async () => ({
          contentId: "42",
          field: "item_file_attachment",
          filename: "brief.pdf",
          contentType: "application/pdf",
          present: true,
        })}
        downloadBinary={downloadBinary}
        onFile={onFile}
        onClear={onClear}
      />,
    );
    const clear = (await screen.findByTestId(
      "editor-file-clear-item_file_attachment",
    )) as HTMLButtonElement;
    fireEvent.click(clear);
    expect(onClear).toHaveBeenCalledWith(true);
    expect(onFile).toHaveBeenCalledWith(null);
    expect(downloadBinary).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-file-clear-item_file_attachment")).toBeNull();
  });

  it("names a field with no binary and does not save an empty file", async () => {
    const downloadBinary = vi.fn();
    render(
      <FileFieldWidget
        itemId="42"
        name="img"
        readOnly
        loadMeta={async () => ({
          contentId: "42",
          field: "img",
          filename: "",
          contentType: "",
          present: false,
        })}
        downloadBinary={downloadBinary}
        onFile={vi.fn()}
      />,
    );
    const button = await screen.findByTestId("editor-file-download-img");
    fireEvent.click(button);
    expect(downloadBinary).not.toHaveBeenCalled();
    expect(screen.getByTestId("editor-file-download-error-img").textContent).toContain("img");
    expect(saveBinaryDownload(new Uint8Array(), "empty.bin")).toBe(false);
  });

  it("downloads the stored name, not an unsaved pick, and keeps 403 on the field", async () => {
    const downloadBinary = vi.fn(async () => ({
      filename: "stored.pdf",
      bytes: new Uint8Array([1, 2, 3]),
    }));
    const onFile = vi.fn();
    render(
      <FileFieldWidget
        itemId="42"
        name="item_file_attachment"
        readOnly={false}
        loadMeta={async () => ({
          contentId: "42",
          field: "item_file_attachment",
          filename: "stored.pdf",
          contentType: "application/pdf",
          present: true,
        })}
        downloadBinary={downloadBinary}
        onFile={onFile}
      />,
    );
    const input = (await screen.findByTestId(
      "editor-file-item_file_attachment",
    )) as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(["new"], "unsaved.pdf", { type: "application/pdf" })] },
    });
    fireEvent.click(screen.getByTestId("editor-file-download-item_file_attachment"));
    await waitFor(() => {
      expect(downloadBinary).toHaveBeenCalledWith(
        "42",
        "item_file_attachment",
        expect.any(String),
      );
    });
    expect(downloadBinary.mock.calls[0]?.[2]).toBe("stored.pdf");
    expect(saveBinaryDownload(new Uint8Array([9]), "stored.pdf")).toBe(true);

    downloadBinary.mockRejectedValueOnce({ status: 403 });
    fireEvent.click(screen.getByTestId("editor-file-download-item_file_attachment"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-file-download-error-item_file_attachment").textContent,
      ).toContain("item_file_attachment");
    });
  });

  it("shows existing filename and reports a chosen file", async () => {
    const onFile = vi.fn();
    render(
      <FileFieldWidget
        itemId="42"
        name="item_file_attachment"
        readOnly={false}
        loadMeta={async () => ({
          contentId: "42",
          field: "item_file_attachment",
          filename: "spec.pdf",
          contentType: "application/pdf",
          present: true,
        })}
        onFile={onFile}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-name-item_file_attachment").textContent).toContain(
        "spec.pdf",
      );
    });
    const input = screen.getByTestId("editor-file-item_file_attachment") as HTMLInputElement;
    const file = new File(["x"], "next.pdf", { type: "application/pdf" });
    fireEvent.change(input, { target: { files: [file] } });
    expect(onFile).toHaveBeenCalledWith(file);
  });

  it("restores the stored file name when the selection is empty", async () => {
    const onFile = vi.fn();
    const downloadBinary = vi.fn();
    render(
      <FileFieldWidget
        itemId="42"
        name="item_file_attachment"
        readOnly={false}
        loadMeta={async () => ({
          contentId: "42",
          field: "item_file_attachment",
          filename: "brief.pdf",
          contentType: "application/pdf",
          present: true,
        })}
        downloadBinary={downloadBinary}
        onFile={onFile}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-name-item_file_attachment").textContent).toBe(
        "brief.pdf",
      );
    });
    const input = screen.getByTestId("editor-file-item_file_attachment") as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(["y"], "next.pdf", { type: "application/pdf" })] },
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-name-item_file_attachment").textContent).toBe(
        "next.pdf",
      );
    });
    fireEvent.change(input, { target: { files: [] } });
    expect(onFile).toHaveBeenLastCalledWith(null);
    expect(downloadBinary).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-name-item_file_attachment").textContent).toBe(
        "brief.pdf",
      );
    });
  });

  it("image widget accepts image files", async () => {
    render(
      <ImageFieldWidget
        itemId="7"
        name="img"
        readOnly={false}
        loadMeta={async () => ({
          contentId: "7",
          field: "img",
          filename: "",
          contentType: "",
          present: false,
        })}
        onFile={vi.fn()}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-img").getAttribute("data-editor-kind")).toBe(
        "image",
      );
    });
    expect((screen.getByTestId("editor-file-img") as HTMLInputElement).accept).toBe("image/*");
  });

  it("disables the image input in read-only view mode", async () => {
    render(
      <ImageFieldWidget
        itemId="7"
        name="img"
        readOnly
        loadMeta={async () => ({
          contentId: "7",
          field: "img",
          filename: "hero.png",
          contentType: "image/png",
          present: true,
        })}
        onFile={vi.fn()}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-img")).toBeTruthy();
    });
    expect((screen.getByTestId("editor-file-img") as HTMLInputElement).disabled).toBe(
      true,
    );
  });

  it("strips HTML metacharacters from stored and chosen filenames", async () => {
    expect(displayBinaryFileName('<img src=x onerror=alert(1)>x.pdf')).toBe(
      "img src=x onerror=alert(1)x.pdf",
    );
    const onFile = vi.fn();
    render(
      <FileFieldWidget
        itemId="42"
        name="item_file_attachment"
        readOnly={false}
        loadMeta={async () => ({
          contentId: "42",
          field: "item_file_attachment",
          filename: '<script>alert(1)</script>stored.pdf',
          contentType: "application/pdf",
          present: true,
        })}
        onFile={onFile}
      />,
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-file-name-item_file_attachment").textContent,
      ).toBe("scriptalert(1)/scriptstored.pdf");
    });
    const label = screen.getByTestId("editor-file-name-item_file_attachment");
    expect(label.innerHTML).not.toMatch(/<script/i);
    const input = screen.getByTestId(
      "editor-file-item_file_attachment",
    ) as HTMLInputElement;
    const file = new File(["x"], '<img src=x onerror=alert(1)>next.pdf', {
      type: "application/pdf",
    });
    fireEvent.change(input, { target: { files: [file] } });
    expect(onFile).toHaveBeenCalledWith(file);
    await waitFor(() => {
      expect(label.textContent).toBe("img src=x onerror=alert(1)next.pdf");
    });
    expect(label.innerHTML).not.toMatch(/<img/i);
  });

  it("only assigns blob: URLs as the image preview src", async () => {
    expect(blobPreviewSrc("blob:http://localhost/abc")).toBe(
      "blob:http://localhost/abc",
    );
    expect(blobPreviewSrc("javascript:alert(1)")).toBe("");
    expect(blobPreviewSrc("https://evil.example/x.png")).toBe("");
    expect(blobPreviewSrc("<img src=x onerror=alert(1)>")).toBe("");

    render(
      <ImageFieldWidget
        itemId="7"
        name="img"
        readOnly={false}
        loadMeta={async () => ({
          contentId: "7",
          field: "img",
          filename: "",
          contentType: "",
          present: false,
        })}
        onFile={vi.fn()}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-img")).toBeTruthy();
    });
    const input = screen.getByTestId("editor-file-img") as HTMLInputElement;
    const file = new File(["x"], "hero.png", { type: "image/png" });
    fireEvent.change(input, { target: { files: [file] } });
    const preview = await waitFor(() => screen.getByTestId("editor-image-preview-img"));
    expect(preview.getAttribute("src") || "").toMatch(/^blob:/);
  });

  it("previewUrlForPick only mints blob previews for opted-in images", () => {
    expect(
      previewUrlForPick(false, new File(["x"], "hero.png", { type: "image/png" })),
    ).toBeNull();
    expect(
      previewUrlForPick(true, new File(["x"], "doc.pdf", { type: "application/pdf" })),
    ).toBeNull();
    const url = previewUrlForPick(
      true,
      new File(["x"], "hero.png", { type: "image/png" }),
    );
    expect(url || "").toMatch(/^blob:/);
    if (url) {
      URL.revokeObjectURL(url);
    }
  });

  it("applyFileInputChange restores the stored name on dialog cancel", () => {
    const onFile = vi.fn();
    const setFilename = vi.fn();
    const setPicked = vi.fn();
    const base = {
      preview: false,
      previousPreviewUrl: null,
      storedName: "brief.pdf",
      onFile,
      setFilename,
      setPicked,
      setCleared: vi.fn(),
      setPreviewUrl: vi.fn(),
    };
    applyFileInputChange({
      ...base,
      file: null,
      storedHasBinary: true,
      cleared: false,
    });
    expect(setPicked).toHaveBeenCalledWith(false);
    expect(setFilename).toHaveBeenCalledWith("brief.pdf");
    expect(onFile).toHaveBeenCalledWith(null);
    applyFileInputChange({
      ...base,
      file: null,
      storedHasBinary: false,
      cleared: false,
    });
    expect(setFilename).toHaveBeenCalledWith("");
  });

  it("requestStoredDownload reports empty without calling the server", async () => {
    const downloadBinary = vi.fn();
    const setDownloadError = vi.fn();
    requestStoredDownload({
      itemId: "42",
      field: "img",
      storedName: "",
      filename: "",
      present: false,
      downloadBinary,
      setDownloadError,
    });
    expect(downloadBinary).not.toHaveBeenCalled();
    expect(setDownloadError).toHaveBeenCalledWith(expect.stringContaining("img"));
  });

  it("clearFileField resets state and reports whether stored bytes were held", () => {
    const onFile = vi.fn();
    const onClear = vi.fn();
    const input = document.createElement("input");
    const setPreviewUrl = vi.fn();
    const base = {
      input,
      previewUrl: null,
      onFile,
      onClear,
      setFilename: vi.fn(),
      setStoredName: vi.fn(),
      setPresent: vi.fn(),
      setPicked: vi.fn(),
      setCleared: vi.fn(),
      setDownloadError: vi.fn(),
      setPreviewUrl,
    };
    clearFileField({ ...base, hadStored: true });
    expect(onFile).toHaveBeenCalledWith(null);
    expect(onClear).toHaveBeenCalledWith(true);
    expect(base.setCleared).toHaveBeenCalledWith(true);
    clearFileField({ ...base, hadStored: false });
    expect(onClear).toHaveBeenLastCalledWith(false);
  });

  it("keeps a locally picked filename when loadMeta resolves afterwards (#8050)", async () => {
    let resolveMeta!: (meta: {
      contentId: string;
      field: string;
      filename: string;
      contentType: string;
      present: boolean;
    }) => void;
    const loadMeta = vi.fn(
      () =>
        new Promise<{
          contentId: string;
          field: string;
          filename: string;
          contentType: string;
          present: boolean;
        }>((resolve) => {
          resolveMeta = resolve;
        }),
    );
    const onFile = vi.fn();
    render(
      <FileFieldWidget
        itemId="42"
        name="fileB"
        readOnly={false}
        loadMeta={loadMeta}
        onFile={onFile}
      />,
    );

    const input = screen.getByTestId("editor-file-fileB") as HTMLInputElement;
    const pickedFile = new File(["b-bytes"], "b.txt", { type: "text/plain" });
    fireEvent.change(input, { target: { files: [pickedFile] } });

    await waitFor(() => {
      expect(screen.getByTestId("editor-file-name-fileB").textContent).toBe("b.txt");
    });

    resolveMeta({
      contentId: "42",
      field: "fileB",
      filename: "",
      contentType: "",
      present: false,
    });

    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-file-download-fileB") as HTMLButtonElement).disabled,
      ).toBe(false);
    });
    expect(screen.getByTestId("editor-file-name-fileB").textContent).toBe("b.txt");
    expect(onFile).toHaveBeenCalledWith(pickedFile);
  });

  it("restores stored filename when a pending pick is cancelled before loadMeta resolves (#8050)", async () => {
    let resolveMeta!: (meta: {
      contentId: string;
      field: string;
      filename: string;
      contentType: string;
      present: boolean;
    }) => void;
    const loadMeta = vi.fn(
      () =>
        new Promise<{
          contentId: string;
          field: string;
          filename: string;
          contentType: string;
          present: boolean;
        }>((resolve) => {
          resolveMeta = resolve;
        }),
    );
    const onFile = vi.fn();
    render(
      <FileFieldWidget
        itemId="42"
        name="fileB"
        readOnly={false}
        loadMeta={loadMeta}
        onFile={onFile}
      />,
    );

    const input = screen.getByTestId("editor-file-fileB") as HTMLInputElement;
    const pickedFile = new File(["b-bytes"], "b.txt", { type: "text/plain" });
    fireEvent.change(input, { target: { files: [pickedFile] } });
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-name-fileB").textContent).toBe("b.txt");
    });

    // Cancel / clear selection to empty before loadMeta resolves.
    fireEvent.change(input, { target: { files: [] } });
    expect(onFile).toHaveBeenLastCalledWith(null);

    resolveMeta({
      contentId: "42",
      field: "fileB",
      filename: "saved.pdf",
      contentType: "application/pdf",
      present: true,
    });

    await waitFor(() => {
      expect(screen.getByTestId("editor-file-name-fileB").textContent).toBe("saved.pdf");
    });
  });

  it("keeps cleared state and notifies host when pick -> clear happens before loadMeta resolves with present:true (#8050)", async () => {
    let resolveMeta!: (meta: {
      contentId: string;
      field: string;
      filename: string;
      contentType: string;
      present: boolean;
    }) => void;
    const loadMeta = vi.fn(
      () =>
        new Promise<{
          contentId: string;
          field: string;
          filename: string;
          contentType: string;
          present: boolean;
        }>((resolve) => {
          resolveMeta = resolve;
        }),
    );
    const onFile = vi.fn();
    const onClear = vi.fn();
    const downloadBinary = vi.fn();
    render(
      <FileFieldWidget
        itemId="42"
        name="fileB"
        readOnly={false}
        loadMeta={loadMeta}
        downloadBinary={downloadBinary}
        onFile={onFile}
        onClear={onClear}
      />,
    );

    const input = screen.getByTestId("editor-file-fileB") as HTMLInputElement;
    const pickedFile = new File(["b-bytes"], "b.txt", { type: "text/plain" });
    fireEvent.change(input, { target: { files: [pickedFile] } });
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-name-fileB").textContent).toBe("b.txt");
    });

    fireEvent.click(screen.getByTestId("editor-file-clear-fileB"));
    expect(onClear).toHaveBeenCalledWith(false);
    expect(screen.queryByTestId("editor-file-clear-fileB")).toBeNull();

    resolveMeta({
      contentId: "42",
      field: "fileB",
      filename: "saved.pdf",
      contentType: "application/pdf",
      present: true,
    });

    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-file-download-fileB") as HTMLButtonElement).disabled,
      ).toBe(false);
    });
    expect(screen.getByTestId("editor-file-name-fileB").textContent).toBe("No file attached");
    expect(screen.queryByTestId("editor-file-clear-fileB")).toBeNull();
    expect(onClear).toHaveBeenLastCalledWith(true);

    fireEvent.click(screen.getByTestId("editor-file-download-fileB"));
    expect(downloadBinary).not.toHaveBeenCalled();
    expect(screen.getByTestId("editor-file-download-error-fileB")).toBeTruthy();
  });

  it("keeps cleared state when loadMeta rejects after pick -> clear (#8050)", async () => {
    let rejectMeta!: (reason?: unknown) => void;
    const loadMeta = vi.fn(
      () =>
        new Promise<{
          contentId: string;
          field: string;
          filename: string;
          contentType: string;
          present: boolean;
        }>((_, reject) => {
          rejectMeta = reject;
        }),
    );
    const onFile = vi.fn();
    const onClear = vi.fn();
    const downloadBinary = vi.fn();
    render(
      <FileFieldWidget
        itemId="42"
        name="fileB"
        readOnly={false}
        loadMeta={loadMeta}
        downloadBinary={downloadBinary}
        onFile={onFile}
        onClear={onClear}
      />,
    );

    const input = screen.getByTestId("editor-file-fileB") as HTMLInputElement;
    const pickedFile = new File(["b-bytes"], "b.txt", { type: "text/plain" });
    fireEvent.change(input, { target: { files: [pickedFile] } });
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-name-fileB").textContent).toBe("b.txt");
    });

    fireEvent.click(screen.getByTestId("editor-file-clear-fileB"));
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onClear).toHaveBeenCalledWith(false);

    rejectMeta(new Error("network failure"));

    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-file-download-fileB") as HTMLButtonElement).disabled,
      ).toBe(false);
    });
    expect(screen.getByTestId("editor-file-name-fileB").textContent).toBe("No file attached");
    expect(screen.queryByTestId("editor-file-clear-fileB")).toBeNull();
    expect(onClear).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("editor-file-download-fileB"));
    expect(downloadBinary).not.toHaveBeenCalled();
    expect(screen.getByTestId("editor-file-download-error-fileB")).toBeTruthy();
  });

  it("resolveInputTouchKind transitions pick, cancel, and clear states", () => {
    const file = new File(["x"], "x.txt", { type: "text/plain" });
    expect(resolveInputTouchKind(file, "none", false)).toBe("pick");
    expect(resolveInputTouchKind(null, "pick", false)).toBe("none");
    expect(resolveInputTouchKind(null, "clear", true)).toBe("clear");
    expect(resolveInputTouchKind(null, "none", true)).toBe("none");
  });

  it("applyLoadedBinaryMeta and applyFailedBinaryMeta respect touchKindRef", () => {
    const makeTargets = (touchKind: "none" | "pick" | "clear") => ({
      storedPresent: { current: false },
      touchKindRef: { current: touchKind },
      onClearRef: { current: vi.fn() },
      setStoredName: vi.fn(),
      setPresent: vi.fn(),
      setFilename: vi.fn(),
      setPicked: vi.fn(),
      setCleared: vi.fn(),
      setReady: vi.fn(),
    });

    const tNone = makeTargets("none");
    applyLoadedBinaryMeta(
      { contentId: "1", field: "f", filename: "a<b>.pdf", contentType: "application/pdf", present: true },
      tNone,
    );
    expect(tNone.storedPresent.current).toBe(true);
    expect(tNone.setStoredName).toHaveBeenCalledWith("ab.pdf");
    expect(tNone.setFilename).toHaveBeenCalledWith("ab.pdf");
    expect(tNone.setReady).toHaveBeenCalledWith(true);

    const tClear = makeTargets("clear");
    applyLoadedBinaryMeta(
      { contentId: "1", field: "f", filename: "a.pdf", contentType: "application/pdf", present: true },
      tClear,
    );
    expect(tClear.onClearRef.current).toHaveBeenCalledWith(true);
    expect(tClear.setFilename).not.toHaveBeenCalled();
    expect(tClear.setReady).toHaveBeenCalledWith(true);

    const tFailPick = makeTargets("pick");
    applyFailedBinaryMeta(tFailPick);
    expect(tFailPick.storedPresent.current).toBe(false);
    expect(tFailPick.setStoredName).toHaveBeenCalledWith("");
    expect(tFailPick.setFilename).not.toHaveBeenCalled();
    expect(tFailPick.setReady).toHaveBeenCalledWith(true);
  });
});
