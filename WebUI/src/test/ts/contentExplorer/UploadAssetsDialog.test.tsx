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

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { BulkUploadResult } from "../../../main/ts/api/dashboard/shellGadgetsApi";
import { UploadAssetsDialog } from "../../../main/ts/contentExplorer/UploadAssetsDialog";
import type { UploadOne } from "../../../main/ts/contentExplorer/uploadQueue";
import { renderA11yGate } from "./a11y";

function file(name: string, content = "hello"): File {
  return new File([content], name, { type: "text/plain" });
}

function renderDialog(overrides: {
  folder?: string;
  initialFiles?: File[];
  uploadOne?: UploadOne;
  onUploaded?: (count: number) => void;
  onClose?: () => void;
} = {}) {
  const onUploaded = overrides.onUploaded ?? vi.fn();
  const onClose = overrides.onClose ?? vi.fn();
  const uploadOne =
    overrides.uploadOne ??
    (vi.fn(async (f: File) => ({
      fileName: f.name,
      ok: true,
      assetName: f.name,
    })) as unknown as UploadOne);
  const view = render(
    <UploadAssetsDialog
      folder={overrides.folder ?? "/Assets/uploads"}
      initialFiles={overrides.initialFiles}
      uploadOne={uploadOne}
      onUploaded={onUploaded}
      onClose={onClose}
    />,
  );
  return { ...view, onUploaded, onClose, uploadOne };
}

function pickFiles(files: File[]) {
  fireEvent.change(screen.getByTestId("explorer-upload-file-input"), {
    target: { files },
  });
}

describe("UploadAssetsDialog (#9918, parent #4530)", () => {
  it("renders an accessible dialog with folder, picker and empty state", async () => {
    const { container, onUploaded } = renderDialog();
    expect(screen.getByTestId("explorer-upload-dialog")).toBeInTheDocument();
    expect(
      screen.getByRole("dialog", { name: /Upload files/i }),
    ).toHaveAttribute("aria-modal", "true");
    expect(screen.getByTestId("explorer-upload-folder")).toHaveTextContent(
      "/Assets/uploads",
    );
    expect(screen.getByTestId("explorer-upload-start")).toBeDisabled();
    expect(screen.getByTestId("explorer-upload-list")).toBeInTheDocument();
    await renderA11yGate(container);
    expect(onUploaded).not.toHaveBeenCalled();
  });

  it("uploads picked files with per-file status, progress and refreshes once", async () => {
    const progressSeen: number[] = [];
    const uploadOne: UploadOne = vi.fn(async (f, _folder, opts) => {
      opts.onProgress(Math.floor(f.size / 2), f.size);
      opts.onProgress(f.size, f.size);
      return { fileName: f.name, ok: true, assetName: f.name };
    }) as unknown as UploadOne;
    const { onUploaded } = renderDialog({ uploadOne });

    pickFiles([file("one.txt"), file("two.txt")]);
    const rows = screen.getAllByTestId("explorer-upload-row");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveAttribute("data-status", "queued");
    expect(rows[0]).toHaveTextContent("Queued");

    fireEvent.click(screen.getByTestId("explorer-upload-start"));

    await waitFor(() => {
      const doneRows = screen.getAllByTestId("explorer-upload-row");
      expect(doneRows.every((r) => r.getAttribute("data-status") === "done")).toBe(
        true,
      );
    });
    expect(uploadOne).toHaveBeenCalledTimes(2);
    const progressBars = screen.getAllByTestId("explorer-upload-progress");
    expect(progressBars).toHaveLength(2);
    progressBars.forEach((el) =>
      progressSeen.push(Math.round(Number((el as HTMLProgressElement).value))),
    );
    expect(progressSeen).toEqual([100, 100]);
    expect(screen.getByTestId("explorer-upload-summary")).toHaveAttribute(
      "data-outcome",
      "success",
    );
    expect(screen.getByTestId("explorer-upload-summary")).toHaveTextContent(
      "Uploaded 2 file(s) to /Assets/uploads/",
    );
    expect(onUploaded).toHaveBeenCalledTimes(1);
    expect(onUploaded).toHaveBeenCalledWith(2);
  });

  it("reports duplicate-name conflicts and retries after switching to overwrite", async () => {
    const modes: string[] = [];
    const uploadOne: UploadOne = vi.fn(async (f, _folder, opts) => {
      modes.push(opts.conflictMode);
      if (opts.conflictMode === "overwrite") {
        return { fileName: f.name, ok: true, assetName: f.name, overwritten: true };
      }
      const conflict: BulkUploadResult = {
        fileName: f.name,
        ok: false,
        conflict: true,
        existingName: "dup.txt",
        error: "An item named dup.txt already exists in this folder.",
      };
      return conflict;
    }) as unknown as UploadOne;
    const { onUploaded } = renderDialog({ uploadOne });

    pickFiles([file("dup.txt")]);
    fireEvent.click(screen.getByTestId("explorer-upload-start"));

    await waitFor(() =>
      expect(screen.getByTestId("explorer-upload-row")).toHaveAttribute(
        "data-status",
        "conflict",
      ),
    );
    expect(screen.getByTestId("explorer-upload-status")).toHaveTextContent(
      "An item named dup.txt already exists in that folder",
    );
    expect(screen.getByTestId("explorer-upload-summary")).toHaveAttribute(
      "data-outcome",
      "none",
    );
    expect(onUploaded).not.toHaveBeenCalled();

    const retry = screen.getByTestId("explorer-upload-retry");
    expect(retry).toHaveTextContent("Retry failed");
    fireEvent.change(screen.getByTestId("explorer-upload-conflict-mode"), {
      target: { value: "overwrite" },
    });
    fireEvent.click(retry);

    await waitFor(() =>
      expect(screen.getByTestId("explorer-upload-row")).toHaveAttribute(
        "data-status",
        "done",
      ),
    );
    expect(modes).toEqual(["error", "overwrite"]);
    expect(screen.getByTestId("explorer-upload-summary")).toHaveAttribute(
      "data-outcome",
      "success",
    );
    expect(onUploaded).toHaveBeenCalledWith(1);
  });

  it("skips existing files when skip policy is selected", async () => {
    const uploadOne: UploadOne = vi.fn(async (f) => ({
      fileName: f.name,
      ok: true,
      assetName: f.name,
      skipped: true,
      conflict: true,
    })) as unknown as UploadOne;
    renderDialog({ uploadOne });
    pickFiles([file("existing.txt")]);
    fireEvent.change(screen.getByTestId("explorer-upload-conflict-mode"), {
      target: { value: "skip" },
    });
    fireEvent.click(screen.getByTestId("explorer-upload-start"));
    await waitFor(() =>
      expect(screen.getByTestId("explorer-upload-row")).toHaveAttribute(
        "data-status",
        "skipped",
      ),
    );
    expect(screen.getByTestId("explorer-upload-status")).toHaveTextContent(
      "An item named existing.txt already exists in that folder",
    );
  });

  it("cancels in-flight uploads and marks remaining queued files canceled", async () => {
    let rejectFirst: (err: unknown) => void = () => undefined;
    const uploadOne: UploadOne = vi.fn((f, _folder, opts) => {
      if (f.name === "first.txt") {
        return new Promise<BulkUploadResult>((_resolve, reject) => {
          rejectFirst = reject;
          opts.signal.addEventListener("abort", () => {
            const err = new Error("aborted");
            err.name = "AbortError";
            reject(err);
          });
        });
      }
      return Promise.resolve({ fileName: f.name, ok: true });
    }) as unknown as UploadOne;
    const { onUploaded } = renderDialog({ uploadOne });
    pickFiles([file("first.txt"), file("second.txt")]);
    fireEvent.click(screen.getByTestId("explorer-upload-start"));
    await waitFor(() =>
      expect(screen.getAllByTestId("explorer-upload-row")[0]).toHaveAttribute(
        "data-status",
        "uploading",
      ),
    );
    fireEvent.click(screen.getByTestId("explorer-upload-cancel"));

    await waitFor(() => {
      const rows = screen.getAllByTestId("explorer-upload-row");
      expect(rows.every((r) => r.getAttribute("data-status") === "canceled")).toBe(
        true,
      );
    });
    expect(uploadOne).toHaveBeenCalledTimes(1);
    expect(rejectFirst).toBeTypeOf("function");
    expect(onUploaded).not.toHaveBeenCalled();
    screen
      .getAllByTestId("explorer-upload-status")
      .forEach((el) => expect(el).toHaveTextContent("Canceled"));
  });

  it("reuses the dialog from initialFiles (OS drop reuse) and closes on Close", async () => {
    const uploadOne: UploadOne = vi.fn(async (f) => ({
      fileName: f.name,
      ok: true,
      assetName: f.name,
    })) as unknown as UploadOne;
    const { onClose } = renderDialog({
      initialFiles: [file("dropped.txt")],
      uploadOne,
    });
    await waitFor(() =>
      expect(screen.getByTestId("explorer-upload-row")).toHaveAttribute(
        "data-status",
        "done",
      ),
    );
    expect(uploadOne).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("explorer-upload-close"));
    expect(onClose).toHaveBeenCalled();
  });

  it("keeps keyboard focus on the successor button across idle->running and running->idle swaps", async () => {
    // #9940 Codex [P2]: Start unmounts for Cancel when a run starts (and
    // Cancel unmounts when it ends); focus must land on the replacement
    // control instead of dropping to <body>.
    let resolveUpload: (result: BulkUploadResult) => void = () => undefined;
    const uploadOne: UploadOne = vi.fn(
      (f) =>
        new Promise<BulkUploadResult>((resolve) => {
          resolveUpload = resolve;
        }).then(() => ({ fileName: f.name, ok: true, assetName: f.name })),
    ) as unknown as UploadOne;
    renderDialog({ uploadOne });
    pickFiles([file("focused.txt")]);

    const start = screen.getByTestId("explorer-upload-start");
    start.focus();
    expect(document.activeElement).toBe(start);
    fireEvent.click(start);

    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByTestId("explorer-upload-cancel"),
      ),
    );

    await act(async () => {
      resolveUpload({ fileName: "focused.txt", ok: true, assetName: "focused.txt" });
    });
    await waitFor(() =>
      expect(screen.getByTestId("explorer-upload-row")).toHaveAttribute(
        "data-status",
        "done",
      ),
    );
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByTestId("explorer-upload-close"),
      ),
    );
  });
});
