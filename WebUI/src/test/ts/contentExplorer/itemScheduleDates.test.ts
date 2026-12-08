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

import { afterEach, describe, expect, it, vi } from "vitest";
import type { PSPathItem } from "../../../main/ts/api/contentExplorer/types";
import { EXPLORER_MSG } from "../../../main/ts/contentExplorer/messages";
import {
  datetimeLocalToServerDate,
  formatServerScheduleDate,
  getItemScheduleDates,
  clearScheduleFailureMessage,
  clearScheduledDatesOnSelection,
  describeClearScheduleSelection,
  isClearScheduledDatesActionName,
  isScheduleActionName,
  rowScheduleDates,
  parseItemScheduleDates,
  parseServerScheduleDate,
  formatScheduleBatchFailure,
  publishableScheduleTargets,
  scheduleSelectedItem,
  scheduleSelectedItems,
  scheduleCommentContainsNul,
  isScheduleSaveBlank,
  serverDateToDatetimeLocal,
  setItemScheduleDates,
  validateScheduleDateRange,
} from "../../../main/ts/contentExplorer/itemScheduleDates";

afterEach(() => {
  vi.restoreAllMocks();
});

function item(overrides: Partial<PSPathItem> = {}): PSPathItem {
  return {
    name: "page",
    path: "/Sites/Demo/page",
    type: "percPage",
    id: "42",
    ...overrides,
  };
}

/**
 * Benign lock stub (#7909): nothing is checked out, so batch tests keep
 * asserting POST sequencing without the production checkout-owner GETs
 * consuming (or polluting) the fetch mock. Tests that cover the guard
 * itself inject a holder via this same {@code lookupLock} seam.
 */
function noLock() {
  return Promise.resolve({
    itemName: "",
    checkOutUser: "",
    currentUser: "Admin",
  });
}

describe("scheduleCommentContainsNul", () => {
  it("is only a NUL character (#5444)", () => {
    expect(scheduleCommentContainsNul(null)).toBe(false);
    expect(scheduleCommentContainsNul(undefined)).toBe(false);
    expect(scheduleCommentContainsNul("")).toBe(false);
    expect(scheduleCommentContainsNul("   ")).toBe(false);
    expect(scheduleCommentContainsNul("ship window")).toBe(false);
    expect(scheduleCommentContainsNul("line\nbreak")).toBe(false);
    expect(scheduleCommentContainsNul("keep\u0000me")).toBe(true);
    expect(scheduleCommentContainsNul("\u0000")).toBe(true);
  });
});

describe("parseItemScheduleDates", () => {
  it("unwraps JAXB ItemDates", () => {
    expect(
      parseItemScheduleDates(
        {
          ItemDates: {
            itemId: "42",
            startDate: "09/18/2026 09:00 am",
            endDate: "09/19/2026 10:00 am",
            comments: "note",
          },
        },
        "fallback",
      ),
    ).toEqual({
      itemId: "42",
      startDate: "09/18/2026 09:00 am",
      endDate: "09/19/2026 10:00 am",
      comments: "note",
    });
  });

  it("accepts an unwrapped body", () => {
    expect(
      parseItemScheduleDates({ itemId: "7", startDate: "", endDate: "" }, "x"),
    ).toEqual({
      itemId: "7",
      startDate: "",
      endDate: "",
      comments: "",
    });
  });
});

describe("isScheduleSaveBlank", () => {
  it("refuses only the both-blank save (#7436)", () => {
    expect(isScheduleSaveBlank("", "")).toBe(true);
    expect(isScheduleSaveBlank("   ", "  ")).toBe(true);
    expect(isScheduleSaveBlank("09/18/2026 09:00 am", "")).toBe(false);
    expect(isScheduleSaveBlank("", "09/19/2026 09:00 am")).toBe(false);
    expect(
      isScheduleSaveBlank("09/18/2026 09:00 am", "09/19/2026 09:00 am"),
    ).toBe(false);
  });
});

describe("server date conversion", () => {
  it("round-trips local MM/dd/yyyy hh:mm a through datetime-local", () => {
    const server = "09/18/2026 03:00 pm";
    const local = serverDateToDatetimeLocal(server);
    expect(local).toBe("2026-09-18T15:00");
    expect(datetimeLocalToServerDate(local)).toBe(server);
    const parsed = parseServerScheduleDate(server);
    expect(parsed).not.toBeNull();
    expect(formatServerScheduleDate(parsed as Date)).toBe(server);
  });

  it("maps midnight and noon", () => {
    expect(serverDateToDatetimeLocal("01/02/2026 12:00 am")).toBe(
      "2026-01-02T00:00",
    );
    expect(datetimeLocalToServerDate("2026-01-02T00:00")).toBe(
      "01/02/2026 12:00 am",
    );
    expect(datetimeLocalToServerDate("2026-01-02T12:00")).toBe(
      "01/02/2026 12:00 pm",
    );
  });

  it("validates same and inverted ranges", () => {
    expect(
      validateScheduleDateRange(
        "09/18/2026 09:00 am",
        "09/18/2026 09:00 am",
      ),
    ).toBe(EXPLORER_MSG.SCHEDULE_DATES_SAME);
    expect(
      validateScheduleDateRange(
        "09/19/2026 09:00 am",
        "09/18/2026 09:00 am",
      ),
    ).toBe(EXPLORER_MSG.SCHEDULE_DATE_RANGE);
    expect(
      validateScheduleDateRange(
        "09/18/2026 09:00 am",
        "09/19/2026 09:00 am",
      ),
    ).toBeNull();
    expect(validateScheduleDateRange("", "")).toBeNull();
  });
});

describe("get/set schedule dates", () => {
  it("GETs getitemdates/{id}", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ItemDates: { itemId: "42", startDate: "09/18/2026 09:00 am" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const dates = await getItemScheduleDates("42");
    expect(dates.startDate).toBe("09/18/2026 09:00 am");
    expect(String(global.fetch.mock.calls[0]?.[0] ?? "")).toContain(
      "itemmanagement/item/getitemdates/42",
    );
  });

  it("POSTs ItemDates envelope and throws on HTTP 200 FORBIDDEN", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ status: "FORBIDDEN" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await expect(
      setItemScheduleDates({
        itemId: "42",
        startDate: "",
        endDate: "",
        comments: "",
      }),
    ).rejects.toThrow("FORBIDDEN");
    const req = global.fetch.mock.calls[0];
    expect(String(req?.[0] ?? "")).toContain(
      "itemmanagement/item/setitemdates",
    );
    expect(req?.[1]?.method).toBe("POST");
    expect(JSON.parse(String(req?.[1]?.body ?? "{}"))).toEqual({
      ItemDates: {
        itemId: "42",
        startDate: "",
        endDate: "",
        comments: "",
      },
    });
  });

  it("throws on wrapped BADCONFIG", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          SitePublishResponse: {
            status: "BADCONFIG",
            warningMessage: "Could not connect to publishing server",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    await expect(
      setItemScheduleDates({
        itemId: "42",
        startDate: "",
        endDate: "",
        comments: "",
      }),
    ).rejects.toThrow("Could not connect to publishing server");
  });

  it("throws on HTTP 200 INVALID", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ status: "INVALID" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await expect(
      setItemScheduleDates({
        itemId: "42",
        startDate: "09/18/2026 09:00 am",
        endDate: "",
        comments: "",
      }),
    ).rejects.toThrow("INVALID");
  });

  it("writes the same dates to pages, assets, and generic items, skipping folders", async () => {
    const bodies: unknown[] = [];
    vi.spyOn(global, "fetch").mockImplementation(async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body ?? "{}")));
      return new Response(JSON.stringify({ status: "SUCCESS" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const dates = {
      itemId: "ignored",
      startDate: "09/18/2026 09:00 am",
      endDate: "",
      comments: "batch",
    };
    const folder = item({
      id: "1",
      name: "Sites",
      path: "/Sites",
      type: "folder",
      leaf: false,
    });
    const page = item({ id: "42", name: "Home" });
    const asset = item({
      id: "43",
      name: "Logo",
      path: "/Assets/Logo",
      type: "percAsset",
      category: "asset",
    });
    const generic = item({
      id: "9001999",
      name: "PromoSnippet",
      path: "/ContentLib/PromoSnippet",
      type: "MyCustomArticle",
      category: "item",
    });
    expect(
      publishableScheduleTargets([folder, page, page, asset, generic]).map((r) => r.id),
    ).toEqual(["42", "43", "9001999"]);
    const batch = await scheduleSelectedItems([folder, page, asset, generic], dates, {
      lookupLock: noLock,
    });
    expect(batch.saved).toBe(3);
    expect(batch.skipped).toBe(1);
    expect(batch.failures).toEqual([]);
    expect(bodies).toEqual([
      {
        ItemDates: {
          itemId: "42",
          startDate: dates.startDate,
          endDate: "",
          comments: "batch",
        },
      },
      {
        ItemDates: {
          itemId: "43",
          startDate: dates.startDate,
          endDate: "",
          comments: "batch",
        },
      },
      {
        ItemDates: {
          itemId: "9001999",
          startDate: dates.startDate,
          endDate: "",
          comments: "batch",
        },
      },
    ]);
  });

  it("keeps going after a partial failure and does not report full success", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: "SUCCESS" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: "FORBIDDEN",
            warningMessage: "Publication stopped",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    const batch = await scheduleSelectedItems(
      [item({ id: "42", name: "Home" }), item({ id: "43", name: "About" })],
      { itemId: "", startDate: "", endDate: "", comments: "" },
      { lookupLock: noLock },
    );
    expect(batch.saved).toBe(1);
    expect(batch.failures).toEqual([
      { id: "43", name: "About", message: "Publication stopped" },
    ]);
    expect(formatScheduleBatchFailure(batch)).toMatch(/not saved for every/i);
    expect(formatScheduleBatchFailure(batch)).toContain("About");
    expect(
      await scheduleSelectedItem(item({ id: "9", type: "folder", path: "/Sites" }), {
        itemId: "9",
        startDate: "",
        endDate: "",
        comments: "",
      }),
    ).toBe(false);
  });

  it("scheduleSelectedItem returns false for folders", async () => {
    const fetchSpy = vi.spyOn(global, "fetch");
    expect(
      await scheduleSelectedItem(
        item({
          id: "1",
          name: "Sites",
          path: "/Sites",
          type: "folder",
          leaf: false,
        }),
        { itemId: "1", startDate: "", endDate: "", comments: "" },
      ),
    ).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("recognizes Schedule action names", () => {
    expect(isScheduleActionName("Schedule")).toBe(true);
    expect(isScheduleActionName("schedule dates")).toBe(true);
    expect(isScheduleActionName("Publish_Now")).toBe(false);
    expect(isScheduleActionName("Clear_Scheduled_Dates")).toBe(false);
    expect(isClearScheduledDatesActionName("Clear scheduled dates")).toBe(true);
    expect(isClearScheduledDatesActionName("Schedule")).toBe(false);
  });

  it("reads schedule dates from the row display properties", () => {
    expect(
      rowScheduleDates(
        item({
          displayProperties: {
            startDate: "09/18/2026 09:00 am",
            endDate: "09/19/2026 10:00 am",
          },
        }),
      ),
    ).toEqual({
      startDate: "09/18/2026 09:00 am",
      endDate: "09/19/2026 10:00 am",
    });
    expect(rowScheduleDates(item())).toEqual({ startDate: "", endDate: "" });
  });

  it("clearScheduleFailureMessage keeps HTTP 403 text", () => {
    expect(
      clearScheduleFailureMessage({
        status: 403,
        statusText: "Forbidden",
        body: { message: "not allowed" },
      }),
    ).toMatch(/not allowed|HTTP 403/i);
  });

  it("clears empty dates on each page and names a skipped folder", async () => {
    const bodies: unknown[] = [];
    vi.spyOn(global, "fetch").mockImplementation(async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body ?? "{}")));
      return new Response(JSON.stringify({ status: "SUCCESS" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const folder = item({
      id: "1",
      name: "Sites",
      path: "/Sites",
      type: "folder",
      leaf: false,
    });
    const result = await clearScheduledDatesOnSelection(
      [
        folder,
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About", path: "/Sites/Demo/About" }),
      ],
      { lookupLock: noLock },
    );
    expect(result.saved).toBe(2);
    expect(result.failures).toEqual([]);
    expect(result.skippedFolderNames).toEqual(["Sites"]);
    expect(bodies).toEqual([
      { ItemDates: { itemId: "42", startDate: "", endDate: "", comments: "" } },
      { ItemDates: { itemId: "43", startDate: "", endDate: "", comments: "" } },
    ]);
    expect(describeClearScheduleSelection(result).messageText).toMatch(/Sites/);
    expect(describeClearScheduleSelection(result).refresh).toBe(true);
  });

  it("does not treat a per-item HTTP 409 as a full clear", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: "SUCCESS" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "checked out" }), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        }),
      );
    const result = await clearScheduledDatesOnSelection(
      [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About", path: "/Sites/Demo/About" }),
      ],
      { lookupLock: noLock },
    );
    expect(result.saved).toBe(1);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]?.name).toBe("About");
    expect(result.failures[0]?.message).toMatch(/409|checked out/i);
    const described = describeClearScheduleSelection(result);
    expect(described.messageKey).toBe(EXPLORER_MSG.CLEAR_SCHEDULE_PARTIAL);
    expect(described.messageText).toMatch(/About/);
    expect(described.refresh).toBe(true);
  });
});

describe("scheduleSelectedItems lock preflight (#7909)", () => {
  function lockLookup(locks: Record<string, string>) {
    return (id: string) =>
      Promise.resolve({
        itemName: id,
        checkOutUser: locks[id] ?? "",
        currentUser: "Admin",
      });
  }

  const dates = {
    itemId: "ignored",
    startDate: "09/20/2026 09:00 am",
    endDate: "",
    comments: "batch",
  };

  it("names and skips a locked row without posting for it", async () => {
    const bodies: unknown[] = [];
    vi.spyOn(global, "fetch").mockImplementation(async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body ?? "{}")));
      return new Response(JSON.stringify({ status: "SUCCESS" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const batch = await scheduleSelectedItems(
      [item({ id: "42", name: "Home" }), item({ id: "43", name: "About" })],
      dates,
      { lookupLock: lockLookup({ "43": "Editor2" }) },
    );
    expect(batch.saved).toBe(1);
    expect(batch.failures).toEqual([
      expect.objectContaining({
        id: "43",
        name: "About",
        message: expect.stringContaining("Editor2"),
      }),
    ]);
    expect(batch.failures[0]).not.toHaveProperty("status");
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatchObject({ ItemDates: { itemId: "42" } });
    // Locked rows keep SCHEDULE_PARTIAL semantics: the batch names the
    // row instead of claiming whole-selection success.
    expect(formatScheduleBatchFailure(batch)).toContain("About");
    expect(formatScheduleBatchFailure(batch)).toContain("Editor2");
  });

  it("proceeds on own checkout (case-insensitive) and fails open on lookup errors", async () => {
    const bodies: unknown[] = [];
    vi.spyOn(global, "fetch").mockImplementation(async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body ?? "{}")));
      return new Response(JSON.stringify({ status: "SUCCESS" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const batch = await scheduleSelectedItems(
      [
        item({ id: "42", name: "Home" }),
        item({ id: "44", name: "Contact" }),
      ],
      dates,
      {
        lookupLock: (id: string) => {
          if (id === "44") {
            return Promise.reject(new Error("lock service down"));
          }
          return Promise.resolve({
            itemName: id,
            checkOutUser: "admin",
            currentUser: "Admin",
          });
        },
      },
    );
    expect(batch.saved).toBe(2);
    expect(batch.failures).toEqual([]);
    expect(bodies).toHaveLength(2);
  });
});

describe("clearScheduledDatesOnSelection lock preflight (#7909)", () => {
  function lockLookup(locks: Record<string, string>) {
    return (id: string) =>
      Promise.resolve({
        itemName: id,
        checkOutUser: locks[id] ?? "",
        currentUser: "Admin",
      });
  }

  it("names and skips a locked row without clearing it", async () => {
    const bodies: unknown[] = [];
    vi.spyOn(global, "fetch").mockImplementation(async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body ?? "{}")));
      return new Response(JSON.stringify({ status: "SUCCESS" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const result = await clearScheduledDatesOnSelection(
      [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About", path: "/Sites/Demo/About" }),
      ],
      { lookupLock: lockLookup({ "43": "Editor2" }) },
    );
    expect(result.saved).toBe(1);
    expect(result.failures).toEqual([
      expect.objectContaining({
        id: "43",
        name: "About",
        message: expect.stringContaining("Editor2"),
      }),
    ]);
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatchObject({ ItemDates: { itemId: "42" } });
    const described = describeClearScheduleSelection(result);
    expect(described.messageKey).toBe(EXPLORER_MSG.CLEAR_SCHEDULE_PARTIAL);
    expect(described.messageText).toContain("About");
    expect(described.messageText).toContain("Editor2");
    expect(described.refresh).toBe(true);
  });
});
