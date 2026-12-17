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
  toContentTypeFieldPatch,
  type FieldDraft,
} from "../../../main/ts/developer/ContentTypeDetailPanel";

function draft(overrides: Partial<FieldDraft> = {}): FieldDraft {
  return {
    name: "body",
    fieldSet: "",
    searchable: false,
    required: false,
    label: "Body",
    local: true,
    storageSize: "",
    defaultValue: "",
    mimeTypeMode: "default",
    mimeTypeValue: "",
    mnemonic: "",
    errorLabel: "",
    showInSummary: false,
    showInPreview: false,
    showClearBinary: false,
    includeInMultiFieldQuery: false,
    visibleToGlobalQuery: false,
    enableTransformation: false,
    tokenizeSearchContent: false,
    userCustomizable: false,
    ...overrides,
  };
}

describe("toContentTypeFieldPatch", () => {
  it("emits base flags for a new field with no initial draft", () => {
    const patch = toContentTypeFieldPatch(draft(), undefined);
    expect(patch).toEqual({
      name: "body",
      searchable: false,
      required: false,
      includeInMultiFieldQuery: false,
      visibleToGlobalQuery: false,
      enableTransformation: false,
      tokenizeSearchContent: false,
      userCustomizable: false,
    });
  });

  it("emits changed FTS flags (#8348) and omits unchanged ones", () => {
    const initial = draft();
    const changed = toContentTypeFieldPatch(
      draft({
        visibleToGlobalQuery: true,
        includeInMultiFieldQuery: true,
        enableTransformation: true,
        tokenizeSearchContent: true,
      }),
      initial,
    );
    expect(changed.visibleToGlobalQuery).toBe(true);
    expect(changed.includeInMultiFieldQuery).toBe(true);
    expect(changed.enableTransformation).toBe(true);
    expect(changed.tokenizeSearchContent).toBe(true);
    expect(changed.userCustomizable).toBeUndefined();

    const unchanged = toContentTypeFieldPatch(draft(), initial);
    expect(unchanged.visibleToGlobalQuery).toBeUndefined();
    expect(unchanged.enableTransformation).toBeUndefined();
    expect(unchanged.tokenizeSearchContent).toBeUndefined();
    expect(unchanged.userCustomizable).toBeUndefined();
  });

  it("omits includeInMultiFieldQuery when unchanged against initial", () => {
    const initial = draft();
    const patch = toContentTypeFieldPatch(draft(), initial);
    expect(patch).toEqual({
      name: "body",
      searchable: false,
      required: false,
    });
  });

  it("emits includeInMultiFieldQuery when changed against initial", () => {
    const initial = draft({ includeInMultiFieldQuery: false });
    const patch = toContentTypeFieldPatch(
      draft({ includeInMultiFieldQuery: true }),
      initial,
    );
    expect(patch.includeInMultiFieldQuery).toBe(true);
  });

  it("emits fieldSet only when the draft carries one", () => {
    const withSet = toContentTypeFieldPatch(
      draft({ fieldSet: "childSet" }),
      undefined,
    );
    expect(withSet.fieldSet).toBe("childSet");
    const withoutSet = toContentTypeFieldPatch(draft(), undefined);
    expect(withoutSet.fieldSet).toBeUndefined();
  });

  it("emits no local-only fields for non-local drafts", () => {
    const initial = draft({ local: false, label: "Old" });
    const patch = toContentTypeFieldPatch(
      draft({ local: false, label: "New" }),
      initial,
    );
    expect(patch.label).toBeUndefined();
    expect(patch.mnemonic).toBeUndefined();
    expect(patch.showInSummary).toBeUndefined();
  });

  it("emits local text fields only when changed, trimming the label", () => {
    const initial = draft();
    const patch = toContentTypeFieldPatch(
      draft({ label: "  Padded  ", defaultValue: "v" }),
      initial,
    );
    expect(patch.label).toBe("Padded");
    expect(patch.defaultValue).toBe("v");
    expect(patch.mnemonic).toBeUndefined();
    expect(patch.errorLabel).toBeUndefined();
  });

  it("emits mimeType pair when either mime field changes", () => {
    const modeOnly = toContentTypeFieldPatch(
      draft({ mimeTypeMode: "text/html" }),
      draft(),
    );
    expect(modeOnly.mimeTypeMode).toBe("text/html");
    expect(modeOnly.mimeTypeValue).toBe("");

    const valueOnly = toContentTypeFieldPatch(
      draft({ mimeTypeMode: "default", mimeTypeValue: "text/plain" }),
      draft(),
    );
    expect(valueOnly.mimeTypeMode).toBe("default");
    expect(valueOnly.mimeTypeValue).toBe("text/plain");
  });

  it("emits mnemonic and errorLabel when changed", () => {
    const patch = toContentTypeFieldPatch(
      draft({ mnemonic: "mn", errorLabel: "err" }),
      draft(),
    );
    expect(patch.mnemonic).toBe("mn");
    expect(patch.errorLabel).toBe("err");
  });

  it("emits show flags only when changed", () => {
    const patch = toContentTypeFieldPatch(
      draft({ showInSummary: true, showInPreview: true, showClearBinary: true }),
      draft(),
    );
    expect(patch.showInSummary).toBe(true);
    expect(patch.showInPreview).toBe(true);
    expect(patch.showClearBinary).toBe(true);

    const unchanged = toContentTypeFieldPatch(draft(), draft());
    expect(unchanged.showInSummary).toBeUndefined();
    expect(unchanged.showInPreview).toBeUndefined();
    expect(unchanged.showClearBinary).toBeUndefined();
  });

  it("emits no local fields for a local draft with no initial", () => {
    const patch = toContentTypeFieldPatch(draft({ label: "New" }), undefined);
    expect(patch.label).toBeUndefined();
    expect(patch.includeInMultiFieldQuery).toBe(false);
  });
});
