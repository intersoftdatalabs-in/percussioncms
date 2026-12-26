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
import type { ContentTypeFieldSummary } from "../../../main/ts/api/developer/types";
import type { PageWidgetWire } from "../../../main/ts/api/pages/pagesApi";
import {
  MAX_WIDGET_ASSET_BINARY_BYTES,
  validateWidgetAssetBinaryFile,
  widgetAssetBinaryAccept,
  widgetAssetBinaryFields,
  widgetAssetCheckoutUser,
  widgetAssetIdOf,
  widgetAssetLockedByOther,
  widgetAssetTypeOf,
} from "../../../main/ts/assembly/widgetAssetBinary";

describe("widgetAssetBinary helpers (#9197)", () => {
  it("discovers image and file fields and skips read-only, hidden, and sibling fields", () => {
    const schema: ContentTypeFieldSummary[] = [
      { name: "displaytitle", label: "Title", control: "sys_EditBox" },
      { name: "img", label: "Image", control: "sys_File" },
      { name: "img_filename", label: "Filename", control: "sys_EditBox" },
      { name: "img_width", label: "Width", control: "sys_EditBox" },
      {
        name: "item_file_attachment",
        label: "Attachment",
        control: "sys_File",
      },
      { name: "lockedImage", label: "Locked", control: "sys_Image", readOnly: true },
    ];
    expect(widgetAssetBinaryFields(schema)).toEqual([
      { name: "img", label: "Image", kind: "image" },
      { name: "item_file_attachment", label: "Attachment", kind: "file" },
    ]);
    expect(widgetAssetBinaryFields(null)).toEqual([]);
    expect(widgetAssetBinaryFields(undefined)).toEqual([]);
  });

  it("falls back to the field name when the catalog omits a label", () => {
    const schema: ContentTypeFieldSummary[] = [
      { name: "heroImage", control: "sys_Image" },
    ];
    expect(widgetAssetBinaryFields(schema)).toEqual([
      { name: "heroImage", label: "heroImage", kind: "image" },
    ]);
  });

  it("unwraps case-tolerant asset wire fields and ignores malformed assets", () => {
    const widget: PageWidgetWire = {
      id: "w2",
      asset: {
        Id: "99",
        Type: "percImageAsset",
        Workflow: { CheckedOutUser: "Admin" },
      },
    };
    expect(widgetAssetIdOf(widget)).toBe("99");
    expect(widgetAssetTypeOf(widget)).toBe("percImageAsset");
    expect(widgetAssetCheckoutUser(widget)).toBe("Admin");
    expect(widgetAssetIdOf({ id: "w3", asset: [] })).toBe("");
    expect(widgetAssetTypeOf({ id: "w3" })).toBe("");
    expect(widgetAssetCheckoutUser({ id: "w3", asset: {} })).toBe("");
  });

  it("detects a different named checkout owner only when the session user is known", () => {
    expect(widgetAssetLockedByOther("Other", "Admin")).toBe(true);
    expect(widgetAssetLockedByOther("Admin", "admin")).toBe(false);
    expect(widgetAssetLockedByOther("Admin", "")).toBe(false);
    expect(widgetAssetLockedByOther("", "Admin")).toBe(false);
  });

  it("accepts only images for image fields and enforces NUL and 50 MiB limits", () => {
    const png = { name: "hero.png", size: 1200, type: "image/png" } as File;
    const pngByExt = { name: "hero.JPG", size: 1, type: "" } as File;
    const text = { name: "notes.txt", size: 12, type: "text/plain" } as File;
    const huge = {
      name: "huge.png",
      size: MAX_WIDGET_ASSET_BINARY_BYTES + 1,
      type: "image/png",
    } as File;
    const nul = { name: "bad\u0000.png", size: 10, type: "image/png" } as File;

    expect(validateWidgetAssetBinaryFile(png, "image")).toBeNull();
    expect(validateWidgetAssetBinaryFile(pngByExt, "image")).toBeNull();
    expect(validateWidgetAssetBinaryFile(text, "image")).toBe("notImage");
    expect(validateWidgetAssetBinaryFile(text, "file")).toBeNull();
    expect(validateWidgetAssetBinaryFile(huge, "image")).toBe("tooLarge");
    expect(validateWidgetAssetBinaryFile(nul, "image")).toBe("nul");
    expect(validateWidgetAssetBinaryFile(null, "image")).toBeNull();
    expect(widgetAssetBinaryAccept("image")).toBe("image/*");
    expect(widgetAssetBinaryAccept("file")).toBeUndefined();
  });
});
