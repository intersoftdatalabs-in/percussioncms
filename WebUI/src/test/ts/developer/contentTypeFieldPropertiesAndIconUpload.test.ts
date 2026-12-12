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
import { uploadContentTypeIcon } from "../../../main/ts/api/developer/contentTypesApi";
import { normalizeContentTypeFields } from "../../../main/ts/api/developer/contentTypeLists";
import { safeContentTypeIconPreviewSrc } from "../../../main/ts/developer/ContentTypeDetailPanel";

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
