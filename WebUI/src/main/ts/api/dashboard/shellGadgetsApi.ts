/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * APIs for previously shell-only gadgets: bulk asset upload, themes, reports hub.
 */

import { get } from "../client";
import { getCsrfToken } from "../csrf";
import { PATHS } from "../paths";
import {
  fetchContentActivity,
  fetchFormsForDefaultSite,
  resolveDefaultActivityPath,
} from "./gadgetApi";
import {
  fetchNonSeoPages,
  fetchDefaultPagesWithComments,
} from "./deliveryGadgetsApi";

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
}

function unwrapList(data: unknown, rootName: string): unknown[] {
  if (Array.isArray(data)) return data;
  const o = asRecord(data);
  if (!o) return [];
  const named = o[rootName];
  if (Array.isArray(named)) return named;
  if (named && typeof named === "object") return [named];
  for (const v of Object.values(o)) {
    if (Array.isArray(v)) return v;
  }
  return [];
}

/**
 * Asset upload servlet URL (classic bulk upload gadget).
 * Mapped as {@code /uploadAssetFile} under the CM webapp (typically {@code /cm}).
 */
export function resolveAssetUploadUrl(): string {
  try {
    if (typeof window !== "undefined" && window.location?.pathname) {
      const p = window.location.pathname;
      if (p === "/cm" || p.startsWith("/cm/")) {
        return "/cm/uploadAssetFile";
      }
      if (p === "/Rhythmyx" || p.startsWith("/Rhythmyx/")) {
        return "/Rhythmyx/uploadAssetFile";
      }
    }
  } catch {
    /* ignore */
  }
  return "/cm/uploadAssetFile";
}

export type UploadAssetType = "file" | "image";

/**
 * Duplicate-name conflict mode forwarded to {@code PSAssetUploadServlet}
 * (#9918, parent #4530). {@code uniquify} keeps the legacy server-side
 * rename; {@code skip} reports the clash and leaves the item untouched;
 * {@code overwrite} replaces the existing binary asset; {@code error}
 * returns HTTP 409 so the upload dialog can report the conflict.
 */
export type UploadConflictMode = "uniquify" | "skip" | "overwrite" | "error";

export interface BulkUploadResult {
  fileName: string;
  ok: boolean;
  assetName?: string;
  error?: string;
  /** Duplicate-name clash reported by the server (skip or 409). */
  conflict?: boolean;
  /** Existing file skipped under {@code conflictMode=skip}. */
  skipped?: boolean;
  /** Existing binary asset replaced under {@code conflictMode=overwrite}. */
  overwritten?: boolean;
  /** Name of the clashing item when the server supplied one. */
  existingName?: string;
}

export interface UploadProgressOptions {
  /** Called while the request body is sent (XHR upload progress). */
  onProgress?: (loaded: number, total: number) => void;
  /** Aborts the in-flight upload; the promise rejects with AbortError. */
  signal?: AbortSignal;
}

interface UploadHttpResponse {
  status: number;
  ok: boolean;
  text: string;
}

function abortError(): Error {
  try {
    return new DOMException("The operation was aborted.", "AbortError");
  } catch {
    const err = new Error("The operation was aborted.");
    err.name = "AbortError";
    return err;
  }
}

/**
 * POST the multipart upload. Uses XMLHttpRequest when progress or abort
 * support is requested (only XHR exposes upload progress events), and the
 * plain fetch path otherwise so existing callers/tests are unchanged.
 */
async function sendUpload(
  form: FormData,
  headers: Headers,
  options: UploadProgressOptions & { fallbackTotal?: number },
): Promise<UploadHttpResponse> {
  const url = resolveAssetUploadUrl();
  if (!options.onProgress && !options.signal) {
    const response = await fetch(url, {
      method: "POST",
      headers,
      credentials: "same-origin",
      body: form,
    });
    let text = "";
    try {
      text = await response.text();
    } catch {
      text = "";
    }
    return { status: response.status, ok: response.ok, text };
  }
  return await new Promise<UploadHttpResponse>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let settled = false;
    const cleanup = () => {
      if (options.signal) {
        options.signal.removeEventListener("abort", onAbort);
      }
    };
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      cleanup();
      fn();
    };
    const onAbort = () => {
      try {
        xhr.abort();
      } catch {
        /* ignore */
      }
    };
    if (options.signal?.aborted) {
      reject(abortError());
      return;
    }
    options.signal?.addEventListener("abort", onAbort, { once: true });
    xhr.open("POST", url);
    xhr.withCredentials = true;
    headers.forEach((value, name) => xhr.setRequestHeader(name, value));
    if (options.onProgress) {
      xhr.upload.onprogress = (ev) => {
        const total = ev.lengthComputable && ev.total > 0
          ? ev.total
          : options.fallbackTotal ?? ev.loaded;
        options.onProgress?.(ev.loaded, total);
      };
    }
    xhr.onload = () =>
      finish(() =>
        resolve({
          status: xhr.status,
          ok: xhr.status >= 200 && xhr.status < 300,
          text: xhr.responseText ?? "",
        }),
      );
    xhr.onerror = () =>
      finish(() => reject(new Error("Upload failed due to a network error")));
    xhr.onabort = () => finish(() => reject(abortError()));
    xhr.ontimeout = () =>
      finish(() => reject(new Error("Upload timed out")));
    xhr.send(form);
  });
}

function parseUploadBody(text: string): unknown {
  try {
    return text ? JSON.parse(text) : undefined;
  } catch {
    return text;
  }
}

/**
 * Upload one file via PSAssetUploadServlet multipart form.
 * Params: folder, assetType, file part; optional approveOnUpload and
 * conflictMode (#9918); optional onProgress / signal for live progress and
 * cancellation.
 */
export async function uploadAssetFile(options: {
  file: File;
  folder?: string;
  assetType?: UploadAssetType;
  approveOnUpload?: boolean;
  conflictMode?: UploadConflictMode;
  onProgress?: (loaded: number, total: number) => void;
  signal?: AbortSignal;
}): Promise<BulkUploadResult> {
  const fileName = options.file.name;
  const form = new FormData();
  form.append("folder", options.folder?.trim() || "/Assets/uploads/");
  form.append("assetType", options.assetType || "file");
  if (options.approveOnUpload) {
    form.append("approveOnUpload", "true");
  }
  if (options.conflictMode) {
    form.append("conflictMode", options.conflictMode);
  }
  form.append("file", options.file, fileName);

  const headers = new Headers();
  headers.set("Accept", "application/json, text/plain, */*");
  const csrf = getCsrfToken();
  if (csrf) {
    headers.set(csrf.headerName, csrf.token);
  }

  const response = await sendUpload(form, headers, {
    onProgress: options.onProgress,
    signal: options.signal,
    fallbackTotal: options.file.size,
  });

  const body = parseUploadBody(response.text);

  if (!response.ok) {
    const o = asRecord(body);
    const conflict = o?.conflict === true;
    const existingName =
      o?.existingName != null ? String(o.existingName) : undefined;
    const err: BulkUploadResult = {
      fileName,
      ok: false,
      error:
        (o?.error != null && String(o.error)) ||
        `HTTP ${response.status}`,
    };
    if (conflict) {
      err.conflict = true;
    }
    if (existingName) {
      err.existingName = existingName;
    }
    return err;
  }
  const o = asRecord(body);
  const result: BulkUploadResult = {
    fileName,
    ok: true,
    assetName: o?.result != null ? String(o.result) : fileName,
  };
  if (o?.conflict === true) {
    result.conflict = true;
    if (o?.existingName != null) {
      result.existingName = String(o.existingName);
    }
  }
  if (o?.skipped === true) {
    result.skipped = true;
  }
  if (o?.overwritten === true) {
    result.overwritten = true;
  }
  return result;
}

export async function uploadAssetFiles(
  files: FileList | File[],
  options?: {
    folder?: string;
    assetType?: UploadAssetType;
    approveOnUpload?: boolean;
  },
): Promise<BulkUploadResult[]> {
  const list = Array.from(files);
  const out: BulkUploadResult[] = [];
  for (const file of list) {
    out.push(
      await uploadAssetFile({
        file,
        folder: options?.folder,
        assetType: options?.assetType,
        approveOnUpload: options?.approveOnUpload,
      }),
    );
  }
  return out;
}

// ---- Themes (Sitewide Framework) ----

export interface ThemeSummary {
  name: string;
  thumbUrl?: string;
  cssFilePath?: string;
}

export function normalizeThemeSummary(raw: unknown): ThemeSummary | null {
  const o = asRecord(raw);
  if (!o) return null;
  const name = o.name != null ? String(o.name).trim() : "";
  if (!name) return null;
  return {
    name,
    thumbUrl: o.thumbUrl != null ? String(o.thumbUrl) : undefined,
    cssFilePath: o.cssFilePath != null ? String(o.cssFilePath) : undefined,
  };
}

/** GET pagemanagement/theme/summary/all */
export async function fetchThemeSummaries(): Promise<ThemeSummary[]> {
  const data = await get<unknown>(PATHS.THEME_SUMMARY_ALL);
  return unwrapList(data, "ThemeSummary")
    .map(normalizeThemeSummary)
    .filter((t): t is ThemeSummary => t != null);
}

// ---- Reports hub (aggregates existing product data) ----

export interface ReportsHubSnapshot {
  path: string;
  seoIssuePages: number;
  formsCount: number;
  formsNewSubmissions: number;
  pagesWithComments: number;
  activityRows: number;
  activityNewItems: number;
}

export async function fetchReportsHubSnapshot(): Promise<ReportsHubSnapshot> {
  const path = await resolveDefaultActivityPath();
  const [seo, forms, comments, activity] = await Promise.allSettled([
    fetchNonSeoPages({ severity: "ALL" }),
    fetchFormsForDefaultSite(),
    fetchDefaultPagesWithComments(50),
    fetchContentActivity(path, "days", 30),
  ]);

  const seoRows = seo.status === "fulfilled" ? seo.value : [];
  const formsPack =
    forms.status === "fulfilled" ? forms.value : { site: null, forms: [] };
  const commentsPack =
    comments.status === "fulfilled"
      ? comments.value
      : { site: null, pages: [] };
  const activityRows = activity.status === "fulfilled" ? activity.value : [];

  return {
    path,
    seoIssuePages: seoRows.length,
    formsCount: formsPack.forms.length,
    formsNewSubmissions: formsPack.forms.reduce(
      (n, f) => n + (f.newSubmissions || 0),
      0,
    ),
    pagesWithComments: commentsPack.pages.length,
    activityRows: activityRows.length,
    activityNewItems: activityRows.reduce((n, r) => n + r.newItems, 0),
  };
}

