/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  normalizeThemeSummary,
  resolveAssetUploadUrl,
  fetchThemeSummaries,
  uploadAssetFile,
  uploadAssetFiles,
} from "@/api/dashboard/shellGadgetsApi";
import * as client from "@/api/client";
import * as csrf from "@/api/csrf";
import { PATHS } from "@/api/paths";

vi.mock("@/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/client")>();
  return { ...actual, get: vi.fn() };
});

vi.mock("@/api/csrf", () => ({
  getCsrfToken: vi.fn(() => null),
}));

describe("shellGadgetsApi", () => {
  const originalPathname = window.location.pathname;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(csrf.getCsrfToken).mockReturnValue(null);
  });

  afterEach(() => {
    // restore pathname when tests rewrote it via history
    window.history.replaceState({}, "", originalPathname || "/");
  });

  it("resolveAssetUploadUrl defaults to exact /cm/uploadAssetFile", () => {
    // jsdom default pathname is often /
    expect(resolveAssetUploadUrl()).toBe("/cm/uploadAssetFile");
  });

  it("resolveAssetUploadUrl prefers /cm when on cm path", () => {
    window.history.replaceState({}, "", "/cm/app/home");
    expect(resolveAssetUploadUrl()).toBe("/cm/uploadAssetFile");
  });

  it("resolveAssetUploadUrl uses Rhythmyx context when on that path", () => {
    window.history.replaceState({}, "", "/Rhythmyx/ui/index.jsp");
    expect(resolveAssetUploadUrl()).toBe("/Rhythmyx/uploadAssetFile");
  });

  it("uploadAssetFile POSTs multipart to exact upload URL with folder and type", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ result: "uploaded.txt" }),
    });
    vi.stubGlobal("fetch", fetchMock);
    vi.mocked(csrf.getCsrfToken).mockReturnValue({
      // Match production csrf.ts DEFAULT_HEADER_NAME (hyphen, not underscore).
      headerName: "OWASP-CSRFTOKEN",
      token: "csrf-token-value",
    });

    const file = new File(["payload"], "uploaded.txt", { type: "text/plain" });
    const result = await uploadAssetFile({
      file,
      folder: "/Assets/uploads/",
      assetType: "file",
      approveOnUpload: true,
    });

    expect(result).toEqual({
      fileName: "uploaded.txt",
      ok: true,
      assetName: "uploaded.txt",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    // Exact path (no trailing slash / pathInfo) — must match web.xml exact mapping (GH-1812)
    expect(url).toBe("/cm/uploadAssetFile");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
    expect(init.body).toBeInstanceOf(FormData);
    const form = init.body as FormData;
    expect(form.get("folder")).toBe("/Assets/uploads/");
    expect(form.get("assetType")).toBe("file");
    expect(form.get("approveOnUpload")).toBe("true");
    expect(form.get("file")).toBeInstanceOf(File);
    const headers = init.headers as Headers;
    expect(headers.get("OWASP-CSRFTOKEN")).toBe("csrf-token-value");
    expect(headers.get("Accept")).toMatch(/json/);

    vi.unstubAllGlobals();
  });

  it("uploadAssetFile surfaces HTTP status when response is not ok", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 405,
      text: async () => "",
    });
    vi.stubGlobal("fetch", fetchMock);

    const file = new File(["x"], "x.txt", { type: "text/plain" });
    const result = await uploadAssetFile({ file });
    expect(result).toEqual({
      fileName: "x.txt",
      ok: false,
      error: "HTTP 405",
    });

    vi.unstubAllGlobals();
  });

  it("uploadAssetFiles uploads each file sequentially", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ result: "a.txt" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ result: "b.txt" }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const files = [
      new File(["a"], "a.txt", { type: "text/plain" }),
      new File(["b"], "b.txt", { type: "text/plain" }),
    ];
    const out = await uploadAssetFiles(files, { folder: "/Assets/uploads/" });
    expect(out).toHaveLength(2);
    expect(out.every((r) => r.ok)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    vi.unstubAllGlobals();
  });

  it("uploadAssetFile forwards conflictMode in the multipart form (#9918)", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 409,
      text: async () =>
        JSON.stringify({
          error: "An item named dup.txt already exists in this folder.",
          conflict: true,
          name: "dup.txt",
          existingName: "dup.txt",
        }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const file = new File(["x"], "dup.txt", { type: "text/plain" });
    const result = await uploadAssetFile({
      file,
      folder: "/Assets/uploads/",
      conflictMode: "error",
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.body as FormData).get("conflictMode")).toBe("error");
    expect(result).toEqual({
      fileName: "dup.txt",
      ok: false,
      error: "An item named dup.txt already exists in this folder.",
      conflict: true,
      existingName: "dup.txt",
    });

    vi.unstubAllGlobals();
  });

  it("uploadAssetFile maps skipped and overwritten server outcomes (#9918)", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({ result: "dup.txt", skipped: true, conflict: true }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ result: "dup.txt", overwritten: true }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const file = new File(["x"], "dup.txt", { type: "text/plain" });
    const skipped = await uploadAssetFile({
      file,
      folder: "/Assets/uploads/",
      conflictMode: "skip",
    });
    expect(skipped).toMatchObject({
      ok: true,
      assetName: "dup.txt",
      skipped: true,
      conflict: true,
    });
    const overwritten = await uploadAssetFile({
      file,
      folder: "/Assets/uploads/",
      conflictMode: "overwrite",
    });
    expect(overwritten).toMatchObject({
      ok: true,
      assetName: "dup.txt",
      overwritten: true,
    });

    vi.unstubAllGlobals();
  });

  describe("uploadAssetFile XHR progress/abort (#9918)", () => {
    class FakeXhr {
      static instances: FakeXhr[] = [];
      method = "";
      url = "";
      headers: Record<string, string> = {};
      withCredentials = false;
      status = 0;
      responseText = "";
      aborted = false;
      sentBody: unknown;
      upload: { onprogress?: (ev: ProgressEvent) => void } = {};
      onload?: () => void;
      onerror?: () => void;
      onabort?: () => void;
      ontimeout?: () => void;

      open(method: string, url: string) {
        this.method = method;
        this.url = url;
      }
      setRequestHeader(name: string, value: string) {
        this.headers[name] = value;
      }
      send(body: unknown) {
        this.sentBody = body;
        FakeXhr.instances.push(this);
      }
      abort() {
        if (this.aborted) return;
        this.aborted = true;
        this.onabort?.();
      }
    }

    const originalXhr = globalThis.XMLHttpRequest;

    beforeEach(() => {
      FakeXhr.instances = [];
      vi.stubGlobal("XMLHttpRequest", FakeXhr);
    });

    afterEach(() => {
      vi.stubGlobal("XMLHttpRequest", originalXhr);
    });

    it("reports upload progress and resolves on load", async () => {
      const progress: Array<[number, number]> = [];
      const file = new File(["0123456789"], "big.txt", { type: "text/plain" });
      const pending = uploadAssetFile({
        file,
        folder: "/Assets/uploads/",
        conflictMode: "error",
        onProgress: (loaded, total) => progress.push([loaded, total]),
      });
      expect(FakeXhr.instances).toHaveLength(1);
      const xhr = FakeXhr.instances[0];
      expect(xhr.url).toBe("/cm/uploadAssetFile");
      expect(xhr.method).toBe("POST");
      expect(xhr.withCredentials).toBe(true);
      expect((xhr.sentBody as FormData).get("conflictMode")).toBe("error");

      xhr.upload.onprogress?.({
        lengthComputable: true,
        loaded: 4,
        total: 10,
      } as ProgressEvent);
      xhr.upload.onprogress?.({
        lengthComputable: false,
        loaded: 6,
        total: 0,
      } as ProgressEvent);
      expect(progress).toEqual([
        [4, 10],
        [6, 10],
      ]);

      xhr.status = 200;
      xhr.responseText = JSON.stringify({ result: "big.txt" });
      xhr.onload?.();
      const result = await pending;
      expect(result).toEqual({
        fileName: "big.txt",
        ok: true,
        assetName: "big.txt",
      });
    });

    it("rejects with AbortError and aborts the request when the signal fires", async () => {
      const controller = new AbortController();
      const file = new File(["x"], "abort.txt", { type: "text/plain" });
      const pending = uploadAssetFile({
        file,
        folder: "/Assets/uploads/",
        onProgress: () => undefined,
        signal: controller.signal,
      });
      const xhr = FakeXhr.instances[0];
      controller.abort();
      expect(xhr.aborted).toBe(true);
      await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    });

    it("rejects immediately without sending when the signal is already aborted", async () => {
      const controller = new AbortController();
      controller.abort();
      const file = new File(["x"], "preabort.txt", { type: "text/plain" });
      await expect(
        uploadAssetFile({
          file,
          folder: "/Assets/uploads/",
          onProgress: () => undefined,
          signal: controller.signal,
        }),
      ).rejects.toMatchObject({ name: "AbortError" });
      expect(FakeXhr.instances).toHaveLength(0);
    });
  });

  it("normalizeThemeSummary", () => {
    expect(normalizeThemeSummary({ name: "t1", cssFilePath: "a.css" })).toEqual({
      name: "t1",
      cssFilePath: "a.css",
      thumbUrl: undefined,
    });
  });

  it("fetchThemeSummaries GETs theme summary all", async () => {
    vi.mocked(client.get).mockResolvedValue({
      ThemeSummary: [{ name: "perc-default" }],
    });
    const themes = await fetchThemeSummaries();
    expect(client.get).toHaveBeenCalledWith(PATHS.THEME_SUMMARY_ALL);
    expect(themes[0].name).toBe("perc-default");
  });
});
