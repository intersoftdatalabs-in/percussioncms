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

import { describe, expect, it, vi } from "vitest";
import type { BulkUploadResult } from "../../../main/ts/api/dashboard/shellGadgetsApi";
import {
  appendUploadQueue,
  createUploadQueue,
  formatUploadQueueSummary,
  isUploadRetryable,
  normalizeUploadFolder,
  runUploadQueue,
  summarizeUploadQueue,
  uploadEntryPercent,
  uploadEntryStatusText,
  type UploadOne,
  type UploadQueueEntry,
} from "../../../main/ts/contentExplorer/uploadQueue";

function file(name: string, content = "data"): File {
  return new File([content], name, { type: "text/plain" });
}

function patchInto(
  entries: UploadQueueEntry[],
  onEntry: (id: string, patch: Partial<UploadQueueEntry>) => void,
) {
  return (id: string, patch: Partial<UploadQueueEntry>) => {
    const idx = entries.findIndex((e) => e.id === id);
    if (idx >= 0) {
      entries[idx] = { ...entries[idx], ...patch };
    }
    onEntry(id, patch);
  };
}

describe("uploadQueue (#9918, parent #4530)", () => {
  it("normalizes upload folder to a slash-terminated target", () => {
    expect(normalizeUploadFolder("/Assets/uploads")).toBe("/Assets/uploads/");
    expect(normalizeUploadFolder("/Assets/uploads///")).toBe("/Assets/uploads/");
    expect(normalizeUploadFolder("/")).toBe("/");
    expect(normalizeUploadFolder("  ")).toBe("/");
  });

  it("creates and appends queue entries with unique ids", () => {
    const first = createUploadQueue([file("a.txt"), file("b.txt")]);
    expect(first.map((e) => e.fileName)).toEqual(["a.txt", "b.txt"]);
    expect(first.every((e) => e.status === "queued")).toBe(true);
    expect(new Set(first.map((e) => e.id)).size).toBe(2);

    const next = appendUploadQueue(first, [file("c.txt")]);
    expect(next.map((e) => e.fileName)).toEqual(["a.txt", "b.txt", "c.txt"]);
    expect(new Set(next.map((e) => e.id)).size).toBe(3);
    expect(appendUploadQueue(first, [])).toHaveLength(2);
  });

  it("computes progress percent from loaded/total", () => {
    const [entry] = createUploadQueue([file("p.txt", "0123456789")]);
    expect(uploadEntryPercent(entry)).toBe(0);
    expect(uploadEntryPercent({ ...entry, status: "uploading" })).toBe(0);
    expect(
      uploadEntryPercent({ ...entry, status: "uploading", loaded: 5, total: 10 }),
    ).toBe(50);
    expect(
      uploadEntryPercent({ ...entry, status: "done", loaded: 0, total: 10 }),
    ).toBe(100);
    expect(
      uploadEntryPercent({ ...entry, status: "uploading", loaded: 0, total: 0 }),
    ).toBe(0);
  });

  it("classifies retryable statuses and summarizes counts", () => {
    const base = createUploadQueue([
      file("a.txt"),
      file("b.txt"),
      file("c.txt"),
      file("d.txt"),
      file("e.txt"),
    ]);
    const entries: UploadQueueEntry[] = [
      { ...base[0], status: "done" },
      { ...base[1], status: "skipped" },
      { ...base[2], status: "conflict" },
      { ...base[3], status: "failed", error: "HTTP 500" },
      { ...base[4], status: "canceled" },
    ];
    expect(isUploadRetryable(entries[0])).toBe(false);
    expect(isUploadRetryable(entries[1])).toBe(false);
    expect(isUploadRetryable(entries[2])).toBe(true);
    expect(isUploadRetryable(entries[3])).toBe(true);
    expect(isUploadRetryable(entries[4])).toBe(true);
    expect(summarizeUploadQueue(entries)).toEqual({
      total: 5,
      done: 1,
      skipped: 1,
      conflict: 1,
      failed: 1,
      canceled: 1,
      pending: 0,
    });
  });

  it("renders localized status text including duplicate-name conflicts", () => {
    const [entry] = createUploadQueue([file("dup.txt")]);
    expect(uploadEntryStatusText(entry)).toBe("Queued");
    expect(uploadEntryStatusText({ ...entry, status: "uploading" })).toBe(
      "Uploading",
    );
    expect(uploadEntryStatusText({ ...entry, status: "done" })).toBe(
      "Upload complete",
    );
    expect(uploadEntryStatusText({ ...entry, status: "canceled" })).toBe(
      "Canceled",
    );
    expect(
      uploadEntryStatusText({
        ...entry,
        status: "conflict",
        assetName: "dup.txt",
      }),
    ).toBe("An item named dup.txt already exists in that folder");
    expect(
      uploadEntryStatusText({
        ...entry,
        status: "skipped",
        assetName: "dup.txt",
      }),
    ).toContain("An item named dup.txt already exists in that folder");
    expect(
      uploadEntryStatusText({ ...entry, status: "failed", error: "HTTP 500" }),
    ).toBe("Failed: HTTP 500");
  });

  it("formats batch summaries without claiming partial success", () => {
    const base = createUploadQueue([file("a.txt"), file("b.txt")]);
    const success = formatUploadQueueSummary(
      [
        { ...base[0], status: "done" },
        { ...base[1], status: "done" },
      ],
      "/Assets/uploads",
    );
    expect(success.outcome).toBe("success");
    expect(success.uploaded).toBe(2);
    expect(success.text).toContain("Uploaded 2 file(s) to /Assets/uploads/");

    const partial = formatUploadQueueSummary(
      [
        { ...base[0], status: "done" },
        { ...base[1], status: "failed", error: "HTTP 500" },
      ],
      "/Assets/uploads/",
    );
    expect(partial.outcome).toBe("partial");
    expect(partial.uploaded).toBe(1);
    expect(partial.text).toContain("some files failed");
    expect(partial.text).toContain("b.txt");

    const none = formatUploadQueueSummary(
      [
        { ...base[0], status: "conflict", assetName: "a.txt" },
        { ...base[1], status: "failed", error: "HTTP 500" },
      ],
      "/Assets/uploads/",
    );
    expect(none.outcome).toBe("none");
    expect(none.uploaded).toBe(0);
    expect(none.text).toContain("No files were uploaded");
    expect(none.text).toContain("An item named a.txt already exists");
  });

  it("runs uploads sequentially with progress, skips, conflicts and failures", async () => {
    const entries = createUploadQueue([
      file("ok.txt"),
      file("dup.txt"),
      file("skip.txt"),
      file("bad.txt"),
    ]);
    const patches: Record<string, Partial<UploadQueueEntry>> = {};
    const uploadOne: UploadOne = vi.fn(async (f, folder, opts) => {
      expect(folder).toBe("/Assets/uploads/");
      opts.onProgress(f.size, f.size);
      if (f.name === "ok.txt") {
        return { fileName: f.name, ok: true, assetName: "ok.txt" };
      }
      if (f.name === "dup.txt") {
        return {
          fileName: f.name,
          ok: false,
          conflict: true,
          error: "exists",
          existingName: "dup.txt",
        };
      }
      if (f.name === "bad.txt") {
        return { fileName: f.name, ok: false, error: "HTTP 500" };
      }
      return { fileName: f.name, ok: true, assetName: "skip.txt", skipped: true };
    });

    const working = [...entries];
    const onEntry = patchInto(working, (id, patch) => {
      patches[id] = { ...(patches[id] ?? {}), ...patch };
    });
    await runUploadQueue(entries, {
      folder: "/Assets/uploads",
      conflictMode: "error",
      signal: new AbortController().signal,
      uploadOne,
      onEntry,
    });

    expect(uploadOne).toHaveBeenCalledTimes(4);
    const byName = Object.fromEntries(working.map((e) => [e.fileName, e]));
    expect(byName["ok.txt"].status).toBe("done");
    expect(byName["dup.txt"].status).toBe("conflict");
    expect(byName["dup.txt"].assetName).toBe("dup.txt");
    expect(byName["skip.txt"].status).toBe("skipped");
    expect(byName["bad.txt"].status).toBe("failed");
    expect(byName["bad.txt"].error).toBe("HTTP 500");
    expect(patches[byName["ok.txt"].id].loaded).toBe(
      byName["ok.txt"].file.size,
    );
  });

  it("retries only failed/conflict/canceled rows when onlyRetryable is set", async () => {
    const base = createUploadQueue([
      file("done.txt"),
      file("conflict.txt"),
      file("failed.txt"),
    ]);
    const entries: UploadQueueEntry[] = [
      { ...base[0], status: "done" },
      { ...base[1], status: "conflict", assetName: "conflict.txt" },
      { ...base[2], status: "failed", error: "HTTP 500" },
    ];
    const working = [...entries];
    const modes: string[] = [];
    const uploadOne: UploadOne = vi.fn(async (f, _folder, opts) => {
      modes.push(opts.conflictMode);
      return { fileName: f.name, ok: true, assetName: f.name };
    });
    await runUploadQueue(entries, {
      folder: "/Assets/uploads/",
      conflictMode: "overwrite",
      signal: new AbortController().signal,
      uploadOne,
      onEntry: patchInto(working, () => undefined),
      onlyRetryable: true,
    });
    expect(uploadOne).toHaveBeenCalledTimes(2);
    expect(modes).toEqual(["overwrite", "overwrite"]);
    expect(working.find((e) => e.fileName === "done.txt")?.status).toBe("done");
    expect(working.find((e) => e.fileName === "conflict.txt")?.status).toBe(
      "done",
    );
    expect(working.find((e) => e.fileName === "failed.txt")?.status).toBe("done");
  });

  it("marks the in-flight and remaining entries canceled when aborted", async () => {
    const entries = createUploadQueue([file("a.txt"), file("b.txt")]);
    const controller = new AbortController();
    const working = [...entries];
    const uploadOne: UploadOne = (f, _folder, opts) =>
      new Promise<BulkUploadResult>((resolve, reject) => {
        opts.signal.addEventListener("abort", () => {
          const err = new Error("aborted");
          err.name = "AbortError";
          reject(err);
        });
        if (f.name === "a.txt") {
          controller.abort();
        } else {
          resolve({ fileName: f.name, ok: true });
        }
      });
    await runUploadQueue(entries, {
      folder: "/Assets/uploads/",
      conflictMode: "error",
      signal: controller.signal,
      uploadOne,
      onEntry: patchInto(working, () => undefined),
    });
    expect(working.map((e) => e.status)).toEqual(["canceled", "canceled"]);
  });

  it("maps thrown transport errors to failed entries of the active row", async () => {
    const entries = createUploadQueue([file("boom.txt")]);
    const working = [...entries];
    const uploadOne: UploadOne = vi.fn(async () => {
      throw new Error("network down");
    });
    await runUploadQueue(entries, {
      folder: "/Assets/uploads/",
      conflictMode: "error",
      signal: new AbortController().signal,
      uploadOne,
      onEntry: patchInto(working, () => undefined),
    });
    expect(working[0].status).toBe("failed");
    expect(working[0].error).toBe("network down");
  });
});
