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

/**
 * Debounced async per-field server validation helpers (#7960, parent #4532).
 */

import { describe, expect, it } from "vitest";
import {
  ASYNC_FIELD_VALIDATION_DEBOUNCE_MS,
  asyncValidationTargetForRow,
  createAsyncValidationTracker,
  isLatestAsyncValidation,
  mergeAsyncFieldError,
  scheduleAsyncValidation,
} from "../../../main/ts/editor/editorAsyncFieldValidation";

describe("editorAsyncFieldValidation", () => {
  it("debounces past a typing pause", () => {
    expect(ASYNC_FIELD_VALIDATION_DEBOUNCE_MS).toBeGreaterThanOrEqual(200);
    expect(ASYNC_FIELD_VALIDATION_DEBOUNCE_MS).toBeLessThanOrEqual(1000);
  });

  it("only the latest scheduled check per field is current", () => {
    const tracker = createAsyncValidationTracker();
    const first = scheduleAsyncValidation(tracker, "qty");
    const second = scheduleAsyncValidation(tracker, "qty");
    expect(isLatestAsyncValidation(tracker, "qty", first)).toBe(false);
    expect(isLatestAsyncValidation(tracker, "qty", second)).toBe(true);
  });

  it("tracks fields independently", () => {
    const tracker = createAsyncValidationTracker();
    const qty = scheduleAsyncValidation(tracker, "qty");
    scheduleAsyncValidation(tracker, "qty");
    const title = scheduleAsyncValidation(tracker, "sys_title");
    expect(isLatestAsyncValidation(tracker, "qty", qty)).toBe(false);
    expect(isLatestAsyncValidation(tracker, "sys_title", title)).toBe(true);
  });

  it("sets the field error on a rejection message", () => {
    expect(
      mergeAsyncFieldError({}, "qty", "Enter a valid number."),
    ).toEqual({ qty: "Enter a valid number." });
  });

  it("drops the field error when the value validates", () => {
    expect(
      mergeAsyncFieldError({ qty: "Enter a valid number." }, "qty", null),
    ).toEqual({});
    expect(mergeAsyncFieldError({ qty: "stale" }, "qty", "")).toEqual({});
  });

  it("leaves other fields untouched", () => {
    expect(
      mergeAsyncFieldError({ sys_title: "Required." }, "qty", "Bad."),
    ).toEqual({ sys_title: "Required.", qty: "Bad." });
  });

  it("builds save-shaped targets per row kind", () => {
    expect(
      asyncValidationTargetForRow({
        name: "qty",
        value: "7",
        kind: "number",
        numericInteger: true,
        numericMinimum: "0",
        numericMaximum: "10",
      }),
    ).toEqual({
      name: "qty",
      value: "7",
      dataType: "integer",
      minimum: "0",
      maximum: "10",
    });
    expect(
      asyncValidationTargetForRow({
        name: "price",
        value: "1.5",
        kind: "number",
        numericInteger: false,
      }),
    ).toEqual({ name: "price", value: "1.5", dataType: "float" });
    expect(
      asyncValidationTargetForRow({ name: "page", value: "42", kind: "link" }),
    ).toEqual({ name: "page", value: "42", dataType: "link" });
    expect(
      asyncValidationTargetForRow({
        name: "flag",
        value: "yes",
        kind: "yesno",
      }),
    ).toEqual({ name: "flag", value: "yes", dataType: "boolean" });
    expect(
      asyncValidationTargetForRow({
        name: "sys_title",
        value: "Home",
        kind: "text",
      }),
    ).toEqual({ name: "sys_title", value: "Home" });
  });
});
