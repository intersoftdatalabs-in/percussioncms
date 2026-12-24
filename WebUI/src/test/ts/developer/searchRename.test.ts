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
  canOfferSearchRename,
  isSearchRenameReady,
} from "../../../main/ts/developer/searchRename";
import { SEARCH_NAME_MAX } from "../../../main/ts/api/developer/searchesApi";

describe("canOfferSearchRename", () => {
  it("withholds rename for packaged searches regardless of case or padding", () => {
    expect(canOfferSearchRename("Default_Search")).toBe(false);
    expect(canOfferSearchRename("default_search")).toBe(false);
    expect(canOfferSearchRename("  RC_Search  ")).toBe(false);
    expect(canOfferSearchRename("rc_search")).toBe(false);
  });

  it("offers rename for custom searches and blank/absent names", () => {
    expect(canOfferSearchRename("Nightly QA")).toBe(true);
    expect(canOfferSearchRename("")).toBe(true);
    expect(canOfferSearchRename(null)).toBe(true);
    expect(canOfferSearchRename(undefined)).toBe(true);
  });
});

describe("isSearchRenameReady", () => {
  it("requires a non-empty next name within SEARCH_NAME_MAX", () => {
    expect(isSearchRenameReady("Current", "")).toBe(false);
    expect(isSearchRenameReady("Current", "   ")).toBe(false);
    expect(isSearchRenameReady("Current", null)).toBe(false);
    expect(isSearchRenameReady("Current", undefined)).toBe(false);
    expect(isSearchRenameReady("Current", "N".repeat(SEARCH_NAME_MAX))).toBe(
      true,
    );
    expect(isSearchRenameReady("Current", "N".repeat(SEARCH_NAME_MAX + 1))).toBe(
      false,
    );
  });

  it("rejects names with whitespace, wildcards, or path characters", () => {
    expect(isSearchRenameReady("Current", "Bad Name")).toBe(false);
    expect(isSearchRenameReady("Current", "Bad*Name")).toBe(false);
    expect(isSearchRenameReady("Current", "Bad%Name")).toBe(false);
    expect(isSearchRenameReady("Current", "Bad/Name")).toBe(false);
    expect(isSearchRenameReady("Current", "Bad\\Name")).toBe(false);
    expect(isSearchRenameReady("Current", "Bad..Name")).toBe(false);
    expect(isSearchRenameReady("Current", "Bad\u0000Name")).toBe(false);
  });

  it("rejects packaged search names as the target name", () => {
    expect(isSearchRenameReady("Current", "Default_Search")).toBe(false);
    expect(isSearchRenameReady("Current", "rc_search")).toBe(false);
  });

  it("requires the trimmed next name to differ from the trimmed current name", () => {
    expect(isSearchRenameReady("NightlyQA", "NightlyQA")).toBe(false);
    expect(isSearchRenameReady("  NightlyQA  ", " NightlyQA ")).toBe(false);
    expect(isSearchRenameReady("NightlyQA", "nightlyqa")).toBe(true);
    expect(isSearchRenameReady("NightlyQA", "NightlyQA2")).toBe(true);
  });

  it("treats missing current name as empty so any valid next name is ready", () => {
    expect(isSearchRenameReady(null, "NightlyQA")).toBe(true);
    expect(isSearchRenameReady(undefined, "NightlyQA")).toBe(true);
    expect(isSearchRenameReady("", "NightlyQA")).toBe(true);
  });
});
