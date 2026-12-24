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
import { formatPurgeItemError } from "../../../main/ts/contentExplorer/purgeItemErrors";
import { EXPLORER_MSG } from "../../../main/ts/contentExplorer/messages";
import { message } from "../../../main/ts/i18n/message";

describe("formatPurgeItemError (#4763)", () => {
  it("maps HTTP 403 to permission denied", () => {
    expect(formatPurgeItemError({ status: 403, statusText: "Forbidden" })).toBe(
      message(EXPLORER_MSG.PERMISSION_DENIED),
    );
  });

  it("maps HTTP 404 to recycled item not found", () => {
    expect(formatPurgeItemError({ status: 404, statusText: "Not Found" })).toBe(
      message(EXPLORER_MSG.ACTION_PURGE_NOT_FOUND),
    );
  });

  it("maps HTTP 409 to the purge conflict", () => {
    expect(formatPurgeItemError({ status: 409, statusText: "Conflict" })).toBe(
      message(EXPLORER_MSG.ACTION_PURGE_CONFLICT),
    );
  });

  it("never maps HTTP 400 or 500 to success", () => {
    expect(formatPurgeItemError({ status: 400, statusText: "Bad Request" })).toContain(
      "HTTP 400",
    );
    expect(formatPurgeItemError({ status: 500, statusText: "Error" })).toContain(
      "HTTP 500",
    );
  });

  it("surfaces a REST body message for unmapped statuses", () => {
    expect(
      formatPurgeItemError({
        status: 500,
        statusText: "Error",
        body: { detailMessage: "item is locked" },
      }),
    ).toBe("item is locked");
  });

  it("uses an Error message verbatim", () => {
    expect(formatPurgeItemError(new Error("gateway timeout"))).toBe(
      "gateway timeout",
    );
  });

  it("falls back to the generic error for unknown error values", () => {
    expect(formatPurgeItemError(null)).toBe(
      message(EXPLORER_MSG.ERROR_GENERIC),
    );
  });
});
