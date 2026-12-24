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
import { SessionRedirectError } from "../../../main/ts/api/client";
import {
  createAssetFieldMessage,
  formatCreateAssetError,
} from "../../../main/ts/contentExplorer/createAssetErrors";
import { EXPLORER_MSG } from "../../../main/ts/contentExplorer/messages";
import { message } from "../../../main/ts/i18n/message";

function apiError(
  status: number,
  statusText = "",
  body: unknown = {},
): { status: number; statusText: string; body: unknown } {
  return { status, statusText, body };
}

describe("createAssetFieldMessage", () => {
  it("maps a missing type to the type prompt", () => {
    expect(createAssetFieldMessage("missing_type")).toBe(
      message(EXPLORER_MSG.ACTION_CREATE_ASSET_NEEDS_TYPE),
    );
  });

  it("maps an invalid name to the path-separator prompt", () => {
    expect(createAssetFieldMessage("invalid_name")).toBe(
      message(EXPLORER_MSG.ACTION_CREATE_ASSET_INVALID),
    );
  });

  it("maps a missing name to the name prompt", () => {
    expect(createAssetFieldMessage("missing_name")).toBe(
      message(EXPLORER_MSG.ACTION_CREATE_ASSET_NEEDS_NAME),
    );
  });
});

describe("formatCreateAssetError", () => {
  it("maps HTTP 403 to permission denied", () => {
    expect(formatCreateAssetError(apiError(403, "Forbidden"))).toBe(
      message(EXPLORER_MSG.PERMISSION_DENIED),
    );
  });

  it("maps HTTP 404 to destination folder not found", () => {
    expect(formatCreateAssetError(apiError(404, "Not Found"))).toBe(
      message(EXPLORER_MSG.ACTION_CREATE_ASSET_NOT_FOUND),
    );
  });

  it("maps HTTP 409 to the create conflict message", () => {
    expect(formatCreateAssetError(apiError(409, "Conflict"))).toBe(
      message(EXPLORER_MSG.ACTION_CREATE_ASSET_CONFLICT),
    );
  });

  it("maps HTTP 400 to the invalid-name message", () => {
    expect(formatCreateAssetError(apiError(400, "Bad Request"))).toBe(
      message(EXPLORER_MSG.ACTION_CREATE_ASSET_INVALID),
    );
  });

  it("surfaces the REST body message for unmapped statuses", () => {
    expect(
      formatCreateAssetError(
        apiError(500, "Server Error", { message: "resource type missing" }),
      ),
    ).toBe("resource type missing");
  });

  it("keeps the fallback plus HTTP status for unmapped statuses without body text", () => {
    const formatted = formatCreateAssetError(apiError(500, "Server Error"));
    expect(formatted).toContain(
      message(EXPLORER_MSG.ERROR_GENERIC),
    );
    expect(formatted).toContain("HTTP 500");
    expect(formatted).toContain("Server Error");
  });

  it("uses an Error message verbatim (never maps a thrown failure to success)", () => {
    expect(formatCreateAssetError(new Error("network down"))).toBe(
      "network down",
    );
  });

  it("falls back to the generic error for an unknown error value", () => {
    expect(formatCreateAssetError("boom")).toBe(
      message(EXPLORER_MSG.ERROR_GENERIC),
    );
    expect(formatCreateAssetError(undefined)).toBe(
      message(EXPLORER_MSG.ERROR_GENERIC),
    );
  });

  it("keeps a session redirect as the generic failure text", () => {
    expect(formatCreateAssetError(new SessionRedirectError())).toBe(
      message(EXPLORER_MSG.ERROR_GENERIC),
    );
  });
});
