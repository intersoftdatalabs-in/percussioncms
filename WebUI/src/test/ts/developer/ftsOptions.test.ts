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
import {
  applyFtsOptions,
  ftsText,
  type FtsOptionValues,
} from "../../../main/ts/developer/ftsOptions";

const empty: FtsOptionValues = {
  searchEngineType: "",
  searchMode: "",
  fullTextQuery: "",
  queryType: "",
  expansionLevel: "",
  bodyFilter: "",
  folderPath: "",
  includeSubFolders: null,
};

describe("applyFtsOptions", () => {
  it("omits blank values and null includeSubFolders when not dirty", () => {
    const body: Record<string, unknown> = {};
    applyFtsOptions(body, false, empty);
    expect(body).toEqual({});
  });

  it("carries non-empty values when not dirty (create path)", () => {
    const body: Record<string, unknown> = {};
    applyFtsOptions(body, false, {
      ...empty,
      searchEngineType: "external",
      folderPath: "//Sites/Default",
      includeSubFolders: false,
    });
    expect(body).toEqual({
      searchEngineType: "external",
      folderPath: "//Sites/Default",
      includeSubFolders: false,
    });
  });

  it("emits blank values when dirty so the server clears them", () => {
    const body: Record<string, unknown> = {};
    applyFtsOptions(body, true, { ...empty, includeSubFolders: true });
    expect(body).toEqual({
      searchEngineType: "",
      searchMode: "",
      fullTextQuery: "",
      queryType: "",
      expansionLevel: "",
      bodyFilter: "",
      folderPath: "",
      includeSubFolders: true,
    });
  });

  it("always omits null includeSubFolders, even when dirty", () => {
    const body: Record<string, unknown> = {};
    applyFtsOptions(body, true, { ...empty, includeSubFolders: null });
    expect(body).not.toHaveProperty("includeSubFolders");
  });
});

describe("ftsText", () => {
  it("coerces wire scalars and keeps zero", () => {
    expect(ftsText(0)).toBe("0");
    expect(ftsText(301)).toBe("301");
    expect(ftsText("x")).toBe("x");
    expect(ftsText(null)).toBe("");
    expect(ftsText(undefined)).toBe("");
  });
});
