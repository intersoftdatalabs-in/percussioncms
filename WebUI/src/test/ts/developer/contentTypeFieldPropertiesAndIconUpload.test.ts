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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { uploadContentTypeIcon } from "../../../main/ts/api/developer/contentTypesApi";
import { normalizeContentTypeFields } from "../../../main/ts/api/developer/contentTypeLists";
import {
  safeContentTypeIconPreviewSrc,
  SpecifiedContentTypeIconPreview,
} from "../../../main/ts/developer/ContentTypeDetailPanel";

describe("CD-05 field properties normalization", () => {
  it("preserves all CD-05 Workbench field properties from GET detail", () => {
    const fields = normalizeContentTypeFields([
      {
        name: "summary",
        label: "Summary:",
        fieldType: "local",
        dataType: "text",
        storageSize: "512",
        defaultValue: "Default summary",
        mimeTypeMode: "fromSelection",
        mimeTypeValue: "text/plain",
        mnemonic: "S",
        errorLabel: "Summary is required",
        showInSummary: true,
        showInPreview: false,
        showClearBinary: true,
        includeInMultiFieldQuery: true,
      },
    ]);

    expect(fields).toHaveLength(1);
    expect(fields[0]).toMatchObject({
      name: "summary",
      storageSize: "512",
      defaultValue: "Default summary",
      mimeTypeMode: "fromSelection",
      mimeTypeValue: "text/plain",
      mnemonic: "S",
      errorLabel: "Summary is required",
      showInSummary: true,
      showInPreview: false,
      showClearBinary: true,
      includeInMultiFieldQuery: true,
    });
  });
});

describe("CD-11 uploadContentTypeIcon", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("posts multipart FormData to /icon/upload and unwraps ContentTypeIcon", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          ContentTypeIcon: {
            source: "specified",
            value: "custom.png",
          },
        }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "custom.png", {
      type: "image/png",
    });

    const result = await uploadContentTypeIcon("percPage", file);

    expect(result).toEqual({ source: "specified", value: "custom.png" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/services/contenttypes/percPage/icon/upload");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
    expect(init.body).toBeInstanceOf(FormData);
  });

  it("throws structured error with status when server rejects upload", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 409,
      text: async () => JSON.stringify({ message: "Design lock required" }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const file = new File([new Uint8Array([1, 2, 3])], "custom.png", {
      type: "image/png",
    });

    await expect(uploadContentTypeIcon("percPage", file)).rejects.toMatchObject({
      status: 409,
      message: "Design lock required",
    });
  });
});

describe("CD-11 safeContentTypeIconPreviewSrc", () => {
  it("resolves bare filenames under /Rhythmyx/rx_resources/images/ContentTypeIcons/", () => {
    expect(safeContentTypeIconPreviewSrc("custom.png")).toBe(
      "/Rhythmyx/rx_resources/images/ContentTypeIcons/custom.png",
    );
    expect(safeContentTypeIconPreviewSrc("  my icon.png  ")).toBe(
      "/Rhythmyx/rx_resources/images/ContentTypeIcons/my%20icon.png",
    );
  });

  it("resolves relative paths with slashes under /Rhythmyx/ and encodes each segment", () => {
    expect(safeContentTypeIconPreviewSrc("rx_resources/images/ContentTypeIcons/custom.png")).toBe(
      "/Rhythmyx/rx_resources/images/ContentTypeIcons/custom.png",
    );
    expect(safeContentTypeIconPreviewSrc("/sys_resources/images/my icon.gif")).toBe(
      "/Rhythmyx/sys_resources/images/my%20icon.gif",
    );
    expect(safeContentTypeIconPreviewSrc("rx_resources/<img src=x>.png")).toBe(
      "/Rhythmyx/rx_resources/%3Cimg%20src%3Dx%3E.png",
    );
  });

  it("rejects empty, traversal, backslash, and scheme-colon inputs", () => {
    expect(safeContentTypeIconPreviewSrc("")).toBeNull();
    expect(safeContentTypeIconPreviewSrc("   ")).toBeNull();
    expect(safeContentTypeIconPreviewSrc("/")).toBeNull();
    expect(safeContentTypeIconPreviewSrc(".")).toBeNull();
    expect(safeContentTypeIconPreviewSrc("..")).toBeNull();
    expect(safeContentTypeIconPreviewSrc("../secret.png")).toBeNull();
    expect(safeContentTypeIconPreviewSrc("rx_resources/../secret.png")).toBeNull();
    expect(safeContentTypeIconPreviewSrc("rx_resources//custom.png")).toBeNull();
    expect(safeContentTypeIconPreviewSrc("rx_resources\\custom.png")).toBeNull();
    expect(safeContentTypeIconPreviewSrc("javascript:alert(1)/x")).toBeNull();
    expect(safeContentTypeIconPreviewSrc("http://evil.com/icon.png")).toBeNull();
  });
});

describe("#8109 SpecifiedContentTypeIconPreview", () => {
  // Each render below mounts a badge carrying data-testid
  // "developer-ct-icon-preview" into the shared document. Unmount between
  // tests so getByTestId stays unique (#8142: dynamic
  // `await import("@testing-library/react")` inside the test body binds a
  // lazily-initialized RTL copy whose auto-cleanup never fires for these
  // mounts, so badges accumulated across tests and getByTestId threw
  // "Found multiple elements"). Static top-level import + explicit cleanup
  // matches every other developer spec (e.g. PipelinesCrudPagerCache).
  afterEach(() => {
    cleanup();
  });

  it("renders a non-requesting badge carrying the file name (no fetch, no img)", () => {
    const fetchMock = vi.fn();
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    try {
      render(
        React.createElement(SpecifiedContentTypeIconPreview, {
          src: "/Rhythmyx/rx_resources/images/ContentTypeIcons/filetypeIconsArchiveList.png",
          alt: "icon preview",
        }),
      );
      const badge = screen.getByTestId("developer-ct-icon-preview");
      expect(badge).toBeInTheDocument();
      expect(badge.tagName).not.toBe("IMG");
      expect(badge).toHaveAttribute("title", "filetypeIconsArchiveList.png");
      expect(badge).toHaveAttribute("aria-label", "icon preview");
      expect(badge.textContent).toBe("png");
      // The badge must never trigger a browser request: an unserved static
      // path logs a console 404 for ANY request type (img, fetch HEAD/GET).
      expect(fetchMock).not.toHaveBeenCalled();
      expect(document.querySelector("img[src*='filetypeIconsArchiveList']")).toBeNull();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("decodes percent-escaped file names from safeContentTypeIconPreviewSrc", () => {
    const src = safeContentTypeIconPreviewSrc("my icon.png");
    expect(src).toBe("/Rhythmyx/rx_resources/images/ContentTypeIcons/my%20icon.png");

    render(
      React.createElement(SpecifiedContentTypeIconPreview, {
        src: src as string,
        alt: "icon preview",
      }),
    );
    const badge = screen.getByTestId("developer-ct-icon-preview");
    expect(badge).toHaveAttribute("title", "my icon.png");
    expect(badge.textContent).toBe("png");
  });

  it("falls back to the raw segment when decoding throws", () => {
    render(
      React.createElement(SpecifiedContentTypeIconPreview, {
        src: "/Rhythmyx/rx_resources/images/ContentTypeIcons/%E0%A4%A.png",
        alt: "icon preview",
      }),
    );
    const badge = screen.getByTestId("developer-ct-icon-preview");
    expect(badge).toHaveAttribute("title", "%E0%A4%A.png");
    expect(badge.textContent).toBe("png");
  });
});
