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
import { isDisplayFormatRenameReady } from "../../../main/ts/developer/displayFormatRename";

describe("displayFormatRename", () => {
  it("accepts a valid changed non-packaged name including case-only changes", () => {
    expect(isDisplayFormatRenameReady("MyFmt", "RenamedFmt")).toBe(true);
    expect(isDisplayFormatRenameReady("MyFmt", "myfmt")).toBe(true);
  });

  it("rejects blank, unchanged, invalid, packaged, and oversized names", () => {
    expect(isDisplayFormatRenameReady("MyFmt", "  ")).toBe(false);
    expect(isDisplayFormatRenameReady("MyFmt", "MyFmt")).toBe(false);
    expect(isDisplayFormatRenameReady("MyFmt", "has space")).toBe(false);
    expect(isDisplayFormatRenameReady("MyFmt", "wild*card")).toBe(false);
    expect(isDisplayFormatRenameReady("MyFmt", "By_Author")).toBe(false);
    expect(isDisplayFormatRenameReady("MyFmt", "x".repeat(129))).toBe(false);
  });
});
