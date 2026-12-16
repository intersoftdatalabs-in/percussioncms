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

import { describe, expect, it } from "vitest";
import { linkPreviewText } from "../../../main/ts/editor/editorLinkPreview";

describe("linkPreviewText (#8324)", () => {
  it("formats a named selection as name and path", () => {
    expect(linkPreviewText("Home", "/Sites/Corporate/Home")).toBe(
      "Home (/Sites/Corporate/Home)",
    );
  });

  it("falls back to the path alone for an empty or blank name", () => {
    expect(linkPreviewText("", "/Sites/Corporate/Home")).toBe(
      "/Sites/Corporate/Home",
    );
    expect(linkPreviewText("   ", "/Sites/Corporate/Home")).toBe(
      "/Sites/Corporate/Home",
    );
    expect(linkPreviewText(undefined, "/Sites/Corporate/Home")).toBe(
      "/Sites/Corporate/Home",
    );
  });
});
