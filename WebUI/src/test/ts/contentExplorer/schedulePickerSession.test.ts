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

import { describe, expect, it, vi } from "vitest";
import type { ItemScheduleDates } from "../../../main/ts/contentExplorer/itemScheduleDates";
import {
  replaceSchedulePickerSession,
  settleSchedulePickerSession,
  type SchedulePickerSession,
} from "../../../main/ts/contentExplorer/schedulePickerSession";

function dates(
  partial: Partial<ItemScheduleDates> = {},
): ItemScheduleDates {
  return {
    itemId: "i-1",
    startDate: "2026-07-20T00:00:00.000Z",
    endDate: "2026-07-21T00:00:00.000Z",
    comments: "schedule",
    ...partial,
  };
}

function session(
  overrides: Partial<SchedulePickerSession> = {},
): SchedulePickerSession {
  return {
    current: dates(),
    applyCount: 1,
    openerTestId: "action-schedule",
    resolve: vi.fn(),
    ...overrides,
  };
}

describe("replaceSchedulePickerSession", () => {
  it("returns the next session when there was no previous one", () => {
    const next = session();
    expect(replaceSchedulePickerSession(null, next)).toBe(next);
    expect(next.resolve).not.toHaveBeenCalled();
  });

  it("resolves the replaced session with null so its caller does not hang", () => {
    const previous = session();
    const next = session({ applyCount: 3, openerTestId: "action-multi-schedule" });
    const result = replaceSchedulePickerSession(previous, next);
    expect(result).toBe(next);
    expect(previous.resolve).toHaveBeenCalledTimes(1);
    expect(previous.resolve).toHaveBeenCalledWith(null);
    expect(next.resolve).not.toHaveBeenCalled();
  });

  it("does not resolve a session when it is replaced by itself", () => {
    const same = session();
    expect(replaceSchedulePickerSession(same, same)).toBe(same);
    expect(same.resolve).not.toHaveBeenCalled();
  });

  it("chains replacements so each superseded session resolves once", () => {
    const first = session();
    const second = session();
    const third = session();
    replaceSchedulePickerSession(first, second);
    replaceSchedulePickerSession(second, third);
    expect(first.resolve).toHaveBeenCalledTimes(1);
    expect(second.resolve).toHaveBeenCalledTimes(1);
    expect(third.resolve).not.toHaveBeenCalled();
  });
});

describe("settleSchedulePickerSession", () => {
  it("resolves the session with the submitted dates and clears the session", () => {
    const active = session();
    const submitted = dates({ itemId: "i-2" });
    expect(settleSchedulePickerSession(active, submitted)).toBeNull();
    expect(active.resolve).toHaveBeenCalledTimes(1);
    expect(active.resolve).toHaveBeenCalledWith(submitted);
  });

  it("resolves null when the dialog is cancelled", () => {
    const active = session();
    expect(settleSchedulePickerSession(active, null)).toBeNull();
    expect(active.resolve).toHaveBeenCalledWith(null);
  });

  it("is a safe no-op when there is no open session", () => {
    expect(settleSchedulePickerSession(null, dates())).toBeNull();
    expect(settleSchedulePickerSession(null, null)).toBeNull();
  });
});
