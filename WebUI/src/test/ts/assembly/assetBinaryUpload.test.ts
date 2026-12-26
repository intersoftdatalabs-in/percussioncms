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
  ASSET_BINARY_FILE_FIELD,
  ASSET_BINARY_IMAGE_FIELD,
  ASSET_BINARY_MAX_BYTES,
  assetBinaryKind,
  assetBinaryUploadErrorMessage,
  assetBinaryUploadLocked,
  assetBinaryUploadTarget,
  assetBinaryValidationMessage,
  validateAssetBinaryFile,
} from "../../../main/ts/assembly/assetBinaryUpload";

function fakeFile(
  name: string,
  type: string,
  size = 4,
): File {
  const file = new File(["data"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

describe("assetBinaryUpload target resolution (#9197)", () => {
  it("resolves an image asset from the wire type and id", () => {
    const target = assetBinaryUploadTarget({
      name: "Hero",
      asset: {
        id: "1-101-55",
        name: "hero.jpg",
        type: "percImageAsset",
        fields: [{ name: "img_filename", value: "hero.jpg" }],
      },
    });
    expect(target).toEqual({
      assetId: "1-101-55",
      field: ASSET_BINARY_IMAGE_FIELD,
      kind: "image",
    });
  });

  it("resolves a file asset from the wire type and id", () => {
    const target = assetBinaryUploadTarget({
      asset: {
        id: "1-101-77",
        type: "percFileAsset",
        fields: [{ name: "item_file_attachment_filename", value: "a.pdf" }],
      },
    });
    expect(target).toEqual({
      assetId: "1-101-77",
      field: ASSET_BINARY_FILE_FIELD,
      kind: "file",
    });
  });

  it("infers the binary kind from asset fields when the type is absent", () => {
    expect(
      assetBinaryKind({ asset: { fields: [{ name: "img_filename", value: "x" }] } }),
    ).toBe("image");
    expect(
      assetBinaryKind({
        asset: { fields: { item_file_attachment_type: "application/pdf" } },
      }),
    ).toBe("file");
  });

  it("fails closed for missing id or non-binary assets", () => {
    expect(
      assetBinaryUploadTarget({
        asset: { type: "percImageAsset", fields: [{ name: "img_filename" }] },
      }),
    ).toBeNull();
    expect(
      assetBinaryUploadTarget({
        asset: {
          id: "1-101-5",
          type: "percRichTextAsset",
          fields: [{ name: "text", value: "hi" }],
        },
      }),
    ).toBeNull();
    expect(assetBinaryUploadTarget({ name: "No asset" })).toBeNull();
    expect(assetBinaryUploadTarget({ asset: {} })).toBeNull();
  });
});

describe("assetBinaryUpload validation (#9197)", () => {
  const imageTarget = {
    assetId: "1-101-55",
    field: ASSET_BINARY_IMAGE_FIELD,
    kind: "image" as const,
  };
  const fileTarget = {
    assetId: "1-101-77",
    field: ASSET_BINARY_FILE_FIELD,
    kind: "file" as const,
  };

  it("requires an image for image assets and accepts one", () => {
    expect(
      validateAssetBinaryFile(imageTarget, fakeFile("notes.txt", "text/plain")),
    ).toBe("image_required");
    expect(
      validateAssetBinaryFile(imageTarget, fakeFile("photo.png", "image/png")),
    ).toBeNull();
    // Extension-only image (blank MIME) still passes the shared isImageFile gate.
    expect(
      validateAssetBinaryFile(imageTarget, fakeFile("photo.JPG", "")),
    ).toBeNull();
  });

  it("accepts non-image files on file assets", () => {
    expect(
      validateAssetBinaryFile(fileTarget, fakeFile("guide.pdf", "application/pdf")),
    ).toBeNull();
  });

  it("refuses files over the 50 MiB limit and NUL names", () => {
    expect(
      validateAssetBinaryFile(
        imageTarget,
        fakeFile("huge.png", "image/png", ASSET_BINARY_MAX_BYTES + 1),
      ),
    ).toBe("too_large");
    expect(
      validateAssetBinaryFile(
        imageTarget,
        fakeFile("ok.png", "image/png", ASSET_BINARY_MAX_BYTES),
      ),
    ).toBeNull();
    expect(
      validateAssetBinaryFile(imageTarget, fakeFile("bad\u0000.png", "image/png")),
    ).toBe("file_name_nul");
    expect(validateAssetBinaryFile(imageTarget, null)).toBe("empty");
  });

  it("maps validation reasons to localized inline messages", () => {
    expect(assetBinaryValidationMessage("image_required", "image")).toMatch(
      /Only an image file/,
    );
    expect(assetBinaryValidationMessage("too_large", "file")).toMatch(/50 MB/);
    expect(assetBinaryValidationMessage("file_name_nul", "image")).toMatch(/image name/);
    expect(assetBinaryValidationMessage("file_name_nul", "file")).toMatch(/file name/);
    expect(assetBinaryValidationMessage("empty", "image")).toMatch(/Choose a file/);
  });
});

describe("assetBinaryUpload error and lock mapping (#9197)", () => {
  it("maps upload HTTP statuses to the editor messages", () => {
    const forbidden = { status: 403, statusText: "Forbidden", body: null };
    const tooLarge = { status: 413, statusText: "Payload Too Large", body: null };
    const badRequest = { status: 400, statusText: "Bad Request", body: null };
    const conflict = { status: 409, statusText: "Conflict", body: null };
    expect(assetBinaryUploadErrorMessage(forbidden, "image")).toMatch(
      /not allowed to upload an image/,
    );
    expect(assetBinaryUploadErrorMessage(forbidden, "file")).toMatch(
      /not allowed to upload a file/,
    );
    expect(assetBinaryUploadErrorMessage(tooLarge, "image")).toMatch(/too large/);
    expect(assetBinaryUploadErrorMessage(badRequest, "file")).toMatch(/could not be uploaded/);
    expect(assetBinaryUploadErrorMessage(conflict, "image")).toMatch(/not replaced/);
    expect(assetBinaryUploadErrorMessage(new Error("boom"), "image")).toMatch(
      /Could not upload the asset file/,
    );
  });

  it("blocks uploads only when a checkout holder is not the session user", () => {
    expect(assetBinaryUploadLocked("Other", false)).toBe(true);
    expect(assetBinaryUploadLocked("Admin", true)).toBe(false);
    expect(assetBinaryUploadLocked("  ", false)).toBe(false);
    expect(assetBinaryUploadLocked(undefined, false)).toBe(false);
  });
});
