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

import { describe, expect, it } from "vitest";
import {
  canOfferSearchRename,
  isSearchRenameReady,
} from "../../../main/ts/developer/searchRename";
import {
  canOfferViewRename,
  isViewRenameReady,
} from "../../../main/ts/developer/viewRename";

describe("search rename policy (#8125)", () => {
  it("withholds rename for packaged/system searches", () => {
    expect(canOfferSearchRename("Default_Search")).toBe(false);
    expect(canOfferSearchRename("RC_Search")).toBe(false);
    expect(canOfferSearchRename("default_search")).toBe(false);
    expect(canOfferSearchRename("Nightly QA")).toBe(true);
  });

  it("requires a different legal name before confirm", () => {
    expect(isSearchRenameReady("NightlyQA", "NightlyQA")).toBe(false);
    expect(isSearchRenameReady("NightlyQA", "  NightlyQA  ")).toBe(false);
    expect(isSearchRenameReady("NightlyQA", "nightlyqa")).toBe(true);
    expect(isSearchRenameReady("NightlyQA", "NightlyQA2")).toBe(true);
    expect(isSearchRenameReady("NightlyQA", "Bad Name")).toBe(false);
    expect(isSearchRenameReady("NightlyQA", "Bad*Name")).toBe(false);
    expect(isSearchRenameReady("NightlyQA", "Default_Search")).toBe(false);
    expect(isSearchRenameReady("NightlyQA", "N".repeat(129))).toBe(false);
    expect(isSearchRenameReady("NightlyQA", "  ")).toBe(false);
  });
});

describe("view rename policy (#8125)", () => {
  it("withholds rename for Inbox-family and packaged sys_cxViews views", () => {
    expect(canOfferViewRename("Inbox")).toBe(false);
    expect(canOfferViewRename("inbox")).toBe(false);
    expect(canOfferViewRename("Recent")).toBe(false);
    expect(canOfferViewRename("checked_out_by_me")).toBe(false);
    expect(canOfferViewRename("Nightly QA")).toBe(true);
  });

  it("requires a different legal non-packaged name before confirm", () => {
    expect(isViewRenameReady("NightlyQA", "NightlyQA")).toBe(false);
    expect(isViewRenameReady("NightlyQA", "  NightlyQA  ")).toBe(false);
    expect(isViewRenameReady("NightlyQA", "nightlyqa")).toBe(true);
    expect(isViewRenameReady("NightlyQA", "NightlyQA2")).toBe(true);
    expect(isViewRenameReady("NightlyQA", "Bad Name")).toBe(false);
    expect(isViewRenameReady("NightlyQA", "Bad*Name")).toBe(false);
    expect(isViewRenameReady("NightlyQA", "Inbox")).toBe(false);
    expect(isViewRenameReady("NightlyQA", "N".repeat(129))).toBe(false);
    expect(isViewRenameReady("NightlyQA", "  ")).toBe(false);
  });
});
