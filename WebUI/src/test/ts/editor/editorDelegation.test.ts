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
  canSaveDelegation,
  delegationDraftContainsNul,
  editorDelegationHttpFailure,
} from "../../../main/ts/editor/editorDelegation";

describe("editorDelegation (#7811)", () => {
  it("saves a changed draft in edit mode", () => {
    expect(
      canSaveDelegation({ mode: "edit", draft: ["bob"], current: ["alice"] }),
    ).toEqual({ ok: true });
  });

  it("saves clearing the delegation to nobody", () => {
    expect(canSaveDelegation({ mode: "edit", draft: [], current: ["alice"] })).toEqual({
      ok: true,
    });
  });

  it("blocks view and promote modes", () => {
    expect(canSaveDelegation({ mode: "view", draft: ["bob"], current: [] })).toEqual({
      ok: false,
      reason: "readonly",
    });
    expect(
      canSaveDelegation({ mode: "promote", draft: ["bob"], current: [] }),
    ).toEqual({ ok: false, reason: "readonly" });
  });

  it("refuses a NUL name before any request", () => {
    expect(
      canSaveDelegation({ mode: "edit", draft: ["a\u0000b"], current: [] }),
    ).toEqual({ ok: false, reason: "nul" });
    expect(delegationDraftContainsNul(["a\u0000b"])).toBe(true);
    expect(delegationDraftContainsNul(["alice"])).toBe(false);
    expect(delegationDraftContainsNul([])).toBe(false);
    expect(delegationDraftContainsNul(null)).toBe(false);
  });

  it("treats the same names in any order as unchanged", () => {
    expect(
      canSaveDelegation({ mode: "edit", draft: ["bob", "alice"], current: ["alice", "bob"] }),
    ).toEqual({ ok: false, reason: "unchanged" });
    expect(canSaveDelegation({ mode: "edit", draft: [], current: [] })).toEqual({
      ok: false,
      reason: "unchanged",
    });
  });

  it("deduplicates and trims before comparing", () => {
    expect(
      canSaveDelegation({ mode: "edit", draft: [" bob ", "bob"], current: ["bob"] }),
    ).toEqual({ ok: false, reason: "unchanged" });
  });

  it("maps 400, 403, and 409 to delegation failures", () => {
    expect(editorDelegationHttpFailure(400)).toBe("badRequest");
    expect(editorDelegationHttpFailure(403)).toBe("forbidden");
    expect(editorDelegationHttpFailure(409)).toBe("conflict");
    expect(editorDelegationHttpFailure(500)).toBe("failed");
    expect(editorDelegationHttpFailure(undefined)).toBe("failed");
  });
});
