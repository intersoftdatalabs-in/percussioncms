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
import { SessionRedirectError } from "@/api/client";
import { message, MSG } from "@/i18n/message";
import { CONTEXT_VARIABLE_EXISTS } from "@/publishing/contextVariable";
import { mapContextVariableSaveError } from "@/publishing/contextVariableSaveErrors";

/**
 * Fallback branches of mapContextVariableSaveError (#9199). The
 * server-message branches for 400/403/409 live in contextVariable.test.ts;
 * here the body carries no usable message, the status is unmapped, or the
 * thrown value is not an ApiError at all.
 */
describe("mapContextVariableSaveError fallbacks (#9199)", () => {
  it("names the exists copy for a 409 with no server message", () => {
    const text = mapContextVariableSaveError({
      status: 409,
      statusText: "Conflict",
      body: {},
    });
    expect(text).toContain(CONTEXT_VARIABLE_EXISTS);
    expect(text).toContain("HTTP 409");
  });

  it("uses the generic publish error for a 400 with no server message", () => {
    const text = mapContextVariableSaveError({
      status: 400,
      statusText: "Bad Request",
      body: {},
    });
    expect(text).toContain(message(MSG.PUBLISH_ERROR));
    expect(text).toContain("HTTP 400");
  });

  it("uses the forbidden copy for a 403 with no server message", () => {
    const text = mapContextVariableSaveError({
      status: 403,
      statusText: "Forbidden",
      body: { message: "   " },
    });
    expect(text).toContain(message(MSG.PUBLISH_FORBIDDEN));
    expect(text).toContain("HTTP 403");
  });

  it("surfaces the server message for an unmapped status such as 500", () => {
    expect(
      mapContextVariableSaveError({
        status: 500,
        statusText: "Internal Server Error",
        body: { message: "database is down" },
      }),
    ).toBe("database is down");
  });

  it("falls back to the generic copy for a 500 with no server message", () => {
    const text = mapContextVariableSaveError({
      status: 500,
      statusText: "Internal Server Error",
      body: {},
    });
    expect(text).toContain(message(MSG.PUBLISH_ERROR));
    expect(text).toContain("HTTP 500");
  });

  it("surfaces a plain Error message instead of an object dump", () => {
    expect(mapContextVariableSaveError(new Error("network unreachable"))).toBe(
      "network unreachable",
    );
  });

  it("falls back to the generic copy for null, undefined, and shapeless values", () => {
    for (const err of [null, undefined, {}, "boom", 42]) {
      expect(mapContextVariableSaveError(err)).toBe(message(MSG.PUBLISH_ERROR));
    }
  });

  it("falls back to the generic copy for a session-redirect error", () => {
    expect(mapContextVariableSaveError(new SessionRedirectError())).toBe(
      message(MSG.PUBLISH_ERROR),
    );
  });
});
