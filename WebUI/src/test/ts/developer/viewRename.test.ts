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
  canOfferViewRename,
  isViewRenameReady,
} from "../../../main/ts/developer/viewRename";
import { VIEW_NAME_MAX } from "../../../main/ts/api/developer/viewsApi";

describe("canOfferViewRename", () => {
  it("withholds rename for Inbox-family and packaged sys_cxViews names", () => {
    expect(canOfferViewRename("Inbox")).toBe(false);
    expect(canOfferViewRename("inbox")).toBe(false);
    expect(canOfferViewRename("  Inbox  ")).toBe(false);
    expect(canOfferViewRename("//Views//MyContent/Inbox")).toBe(false);
    expect(canOfferViewRename("Outbox")).toBe(false);
    expect(canOfferViewRename("Recent")).toBe(false);
    expect(canOfferViewRename("Session")).toBe(false);
    expect(canOfferViewRename("Checked Out By Me")).toBe(false);
    expect(canOfferViewRename("duplicateFolderPaths")).toBe(false);
  });

  it("offers rename for custom views and blank/absent names", () => {
    expect(canOfferViewRename("Nightly QA")).toBe(true);
    expect(canOfferViewRename("")).toBe(true);
    expect(canOfferViewRename(null)).toBe(true);
    expect(canOfferViewRename(undefined)).toBe(true);
  });
});

describe("isViewRenameReady", () => {
  it("requires a non-empty next name within VIEW_NAME_MAX", () => {
    expect(isViewRenameReady("Current", "")).toBe(false);
    expect(isViewRenameReady("Current", "   ")).toBe(false);
    expect(isViewRenameReady("Current", null)).toBe(false);
    expect(isViewRenameReady("Current", undefined)).toBe(false);
    expect(isViewRenameReady("Current", "V".repeat(VIEW_NAME_MAX))).toBe(true);
    expect(isViewRenameReady("Current", "V".repeat(VIEW_NAME_MAX + 1))).toBe(
      false,
    );
  });

  it("rejects names with whitespace, wildcards, or path characters", () => {
    expect(isViewRenameReady("Current", "Bad Name")).toBe(false);
    expect(isViewRenameReady("Current", "Bad*Name")).toBe(false);
    expect(isViewRenameReady("Current", "Bad%Name")).toBe(false);
    expect(isViewRenameReady("Current", "Bad/Name")).toBe(false);
    expect(isViewRenameReady("Current", "Bad\\Name")).toBe(false);
    expect(isViewRenameReady("Current", "Bad..Name")).toBe(false);
    expect(isViewRenameReady("Current", "Bad\u0000Name")).toBe(false);
  });

  it("rejects packaged/Inbox-family names as the target name", () => {
    expect(isViewRenameReady("Current", "Inbox")).toBe(false);
    expect(isViewRenameReady("Current", "outbox")).toBe(false);
    expect(isViewRenameReady("Current", "Recent")).toBe(false);
    expect(isViewRenameReady("Current", "Checked Out By Me")).toBe(false);
  });

  it("requires the trimmed next name to differ from the trimmed current name", () => {
    expect(isViewRenameReady("NightlyQA", "NightlyQA")).toBe(false);
    expect(isViewRenameReady("  NightlyQA  ", " NightlyQA ")).toBe(false);
    expect(isViewRenameReady("NightlyQA", "nightlyqa")).toBe(true);
    expect(isViewRenameReady("NightlyQA", "NightlyQA2")).toBe(true);
  });

  it("treats missing current name as empty so any valid next name is ready", () => {
    expect(isViewRenameReady(null, "NightlyQA")).toBe(true);
    expect(isViewRenameReady(undefined, "NightlyQA")).toBe(true);
    expect(isViewRenameReady("", "NightlyQA")).toBe(true);
  });
});
