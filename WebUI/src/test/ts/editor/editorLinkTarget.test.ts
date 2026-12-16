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
import {
  linkPreviewText,
  linkTargetContentId,
  resolveLinkPreview,
} from "../../../main/ts/editor/editorLinkTarget";
import type { fetchInlineRenderLink } from "../../../main/ts/api/contentExplorer/renderLinkApi";

type FetchLink = typeof fetchInlineRenderLink;

describe("editorLinkTarget (#8204)", () => {
  it("reads a content id from a numeric id or the tail of a GUID", () => {
    expect(linkTargetContentId("42")).toBe("42");
    expect(linkTargetContentId("1-101-88")).toBe("88");
    expect(linkTargetContentId("//Sites/foo")).toBeNull();
    expect(linkTargetContentId("/Assets/img.png")).toBeNull();
    expect(linkTargetContentId("")).toBeNull();
  });

  it("previews a non-blank value and nothing for a blank one", () => {
    expect(linkPreviewText(" 42 ")).toBe("42");
    expect(linkPreviewText("//Sites/foo")).toBe("//Sites/foo");
    expect(linkPreviewText("   ")).toBeNull();
  });

  it("resolves ids through the render-link preview", async () => {
    const fetchLink = vi.fn(async () => ({
      title: "Home",
      url: "/home",
    })) as unknown as FetchLink;
    await expect(resolveLinkPreview("42", fetchLink)).resolves.toBe("Home (/home)");
    expect(fetchLink).toHaveBeenCalledWith("42");
    await expect(resolveLinkPreview("1-101-88", fetchLink)).resolves.toBe(
      "Home (/home)",
    );
    expect(fetchLink).toHaveBeenLastCalledWith("88");
  });

  it("returns a path as-is without a lookup", async () => {
    const fetchLink = vi.fn() as unknown as FetchLink;
    await expect(resolveLinkPreview("//Sites/foo", fetchLink)).resolves.toBe(
      "//Sites/foo",
    );
    expect(fetchLink).not.toHaveBeenCalled();
  });

  it("is silent for a blank value, an empty preview, or a failed lookup", async () => {
    const empty = vi.fn(async () => null) as unknown as FetchLink;
    await expect(resolveLinkPreview(" ", empty)).resolves.toBeNull();
    await expect(resolveLinkPreview("42", empty)).resolves.toBeNull();

    const failed = vi.fn(async () => {
      throw new Error("boom");
    }) as unknown as FetchLink;
    await expect(resolveLinkPreview("42", failed)).resolves.toBeNull();
  });

  it("keeps whichever preview field the server resolved", async () => {
    const titleOnly = vi.fn(async () => ({ title: "Home" })) as unknown as FetchLink;
    await expect(resolveLinkPreview("42", titleOnly)).resolves.toBe("Home");
    const urlOnly = vi.fn(async () => ({ url: "/home" })) as unknown as FetchLink;
    await expect(resolveLinkPreview("42", urlOnly)).resolves.toBe("/home");
  });
});
