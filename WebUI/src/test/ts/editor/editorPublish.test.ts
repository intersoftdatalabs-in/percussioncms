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
import { SessionRedirectError } from "../../../main/ts/api/client";
import {
  canPublishFromEditor,
  canRemoveFromStagingFromEditor,
  canStageFromEditor,
  canTakedownFromEditor,
  canViewPublishHistoryFromEditor,
  editorPublishNowFailureMessage,
  formatEditorStageFailure,
  formatEditorTakedownConfirm,
  publishEditorItem,
  removeEditorItemFromStaging,
  resolveEditorPublishKind,
  runEditorStage,
  stageEditorItem,
  takedownEditorItem,
} from "../../../main/ts/editor/editorPublish";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("resolveEditorPublishKind", () => {
  it("classifies percPage as page when an id is present", () => {
    expect(resolveEditorPublishKind("percPage", { id: "42" })).toBe("page");
  });

  it("classifies percRichText and percImageAsset as assets", () => {
    expect(resolveEditorPublishKind("percRichText", { id: "9" })).toBe("asset");
    expect(resolveEditorPublishKind("percImageAsset", { id: "9" })).toBe("asset");
  });

  it("classifies percBlogPost as a page", () => {
    expect(resolveEditorPublishKind("percBlogPost", { id: "7" })).toBe("page");
  });

  it("uses allowed templates as a page hint for custom types", () => {
    expect(
      resolveEditorPublishKind("acmeLanding", {
        id: "3",
        allowedTemplateCount: 2,
      }),
    ).toBe("page");
  });

  it("routes generic Rhythmyx items through the page/render endpoint affinity", () => {
    // Non-page, non-asset custom content types are generic items; Explorer
    // defaults an item with no page/asset affinity to the page endpoint, so
    // the editor host does the same instead of fabricating an asset URL.
    expect(resolveEditorPublishKind("acmeJobPosting", { id: "55" })).toBe(
      "page",
    );
    expect(resolveEditorPublishKind("rffImage", { id: "56" })).toBe("asset");
    expect(resolveEditorPublishKind("rffFile", { id: "57" })).toBe("asset");
  });

  it("returns none without an id, content type, or for templates", () => {
    expect(resolveEditorPublishKind("percPage", { id: "" })).toBe("none");
    expect(resolveEditorPublishKind("", { id: "42" })).toBe("none");
    expect(resolveEditorPublishKind("percTemplate", { id: "42" })).toBe("none");
  });
});

describe("canPublishFromEditor", () => {
  it("is true only in edit mode for page or asset", () => {
    expect(canPublishFromEditor("edit", "page")).toBe(true);
    expect(canPublishFromEditor("edit", "asset")).toBe(true);
    expect(canPublishFromEditor("view", "page")).toBe(false);
    expect(canPublishFromEditor("promote", "asset")).toBe(false);
    expect(canPublishFromEditor("edit", "none")).toBe(false);
  });
});

describe("publishEditorItem", () => {
  it("GETs sitemanage publish/page for a page", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect(await publishEditorItem("42", "page")).toBe(true);
    const url = String(global.fetch.mock.calls[0]?.[0] ?? "");
    expect(url).toContain("sitemanage/publish/page/42");
    expect(url).not.toContain("demandpublishing");
  });

  it("GETs sitemanage publish/resource for an asset", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect(await publishEditorItem("99", "asset")).toBe(true);
    expect(String(global.fetch.mock.calls[0]?.[0] ?? "")).toContain(
      "sitemanage/publish/resource/99",
    );
  });

  it("returns false without an id or for none", async () => {
    const fetchSpy = vi.spyOn(global, "fetch");
    expect(await publishEditorItem("", "page")).toBe(false);
    expect(await publishEditorItem("42", "none")).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("throws on HTTP 200 unwrapped FORBIDDEN instead of returning true", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ status: "FORBIDDEN" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await expect(publishEditorItem("42", "page")).rejects.toThrow("FORBIDDEN");
  });

  it("throws on wrapped SitePublishResponse BADCONFIG warning", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          SitePublishResponse: {
            status: "BADCONFIG",
            warningMessage:
              "Could not connect to publishing server, please check publishing server configuration.",
          },
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      ),
    );
    await expect(publishEditorItem("42", "page")).rejects.toThrow(
      "Could not connect to publishing server",
    );
  });
});

describe("editorPublishNowFailureMessage (#5939)", () => {
  it("maps HTTP 400, 403, and 409 as failures", () => {
    expect(
      editorPublishNowFailureMessage({
        status: 400,
        statusText: "Bad Request",
        body: {},
      }),
    ).toMatch(/rejected/i);
    expect(
      editorPublishNowFailureMessage({
        status: 403,
        statusText: "Forbidden",
        body: {},
      }),
    ).toMatch(/not allowed/i);
    expect(
      editorPublishNowFailureMessage({
        status: 409,
        statusText: "Conflict",
        body: {},
      }),
    ).toMatch(/cannot be published right now/i);
  });

  it("maps FORBIDDEN and CONFLICT failure text onto the item", () => {
    expect(editorPublishNowFailureMessage(new Error("FORBIDDEN"))).toMatch(
      /not allowed/i,
    );
    expect(editorPublishNowFailureMessage(new Error("CONFLICT"))).toMatch(
      /cannot be published right now/i,
    );
  });

  it("stays silent when the session is already redirecting", () => {
    expect(editorPublishNowFailureMessage(new SessionRedirectError())).toBe("");
  });
});

describe("canStageFromEditor", () => {
  it("is true only in edit mode for a page or asset", () => {
    expect(canStageFromEditor("edit", "page")).toBe(true);
    expect(canStageFromEditor("edit", "asset")).toBe(true);
    expect(canStageFromEditor("view", "page")).toBe(false);
    expect(canStageFromEditor("promote", "asset")).toBe(false);
    expect(canStageFromEditor("edit", "none")).toBe(false);
  });

  it("does not offer stage for a template", () => {
    expect(
      canStageFromEditor(
        "edit",
        resolveEditorPublishKind("percTemplate", { id: "42" }),
      ),
    ).toBe(false);
  });
});

describe("stageEditorItem", () => {
  it("GETs sitemanage publish/page/staging for a page", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect(await stageEditorItem("42", "page")).toBe(true);
    const url = String(global.fetch.mock.calls[0]?.[0] ?? "");
    expect(url).toContain("sitemanage/publish/page/staging/42");
    expect(url).not.toMatch(/\/publish\/page\/42$/);
  });

  it("GETs sitemanage publish/resource/staging for an asset", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect(await stageEditorItem("99", "asset")).toBe(true);
    expect(String(global.fetch.mock.calls[0]?.[0] ?? "")).toContain(
      "sitemanage/publish/resource/staging/99",
    );
  });

  it("returns false without an id or for none and does not fetch", async () => {
    const fetchSpy = vi.spyOn(global, "fetch");
    expect(await stageEditorItem("", "page")).toBe(false);
    expect(await stageEditorItem("42", "none")).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("throws on HTTP 403 and HTTP 400 instead of returning true", async () => {
    const fetchSpy = vi.spyOn(global, "fetch");
    fetchSpy.mockResolvedValueOnce(
      new Response("no", { status: 403, statusText: "Forbidden" }),
    );
    await expect(stageEditorItem("42", "page")).rejects.toMatchObject({
      status: 403,
    });
    fetchSpy.mockResolvedValueOnce(
      new Response("bad", { status: 400, statusText: "Bad Request" }),
    );
    await expect(stageEditorItem("42", "asset")).rejects.toMatchObject({
      status: 400,
    });
  });

  it("throws on HTTP 200 unwrapped FORBIDDEN instead of returning true", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ status: "FORBIDDEN" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await expect(stageEditorItem("42", "page")).rejects.toThrow("FORBIDDEN");
  });
});

describe("formatEditorStageFailure (#8850 characterization)", () => {
  it("surfaces an HTTP status for an API error", () => {
    expect(
      formatEditorStageFailure({
        status: 403,
        statusText: "Forbidden",
        body: {},
      }),
    ).toMatch(/403/);
    expect(
      formatEditorStageFailure({
        status: 403,
        statusText: "Forbidden",
        body: {},
      }),
    ).toMatch(/Could not stage this item/);
  });

  it("surfaces a plain Error message verbatim", () => {
    expect(formatEditorStageFailure(new Error("boom"))).toBe("boom");
  });

  it("falls back to the stage-failed copy for unknown errors", () => {
    expect(formatEditorStageFailure(null)).toBe("Could not stage this item.");
    expect(formatEditorStageFailure(42)).toBe("Could not stage this item.");
  });

  it("falls back (does not suppress) for a session-redirect error", () => {
    // Pin current EditorHost stage behavior: unlike most handlers, the
    // stage catch never special-cased session redirects, so formatApiError
    // returns the STAGE_FAILED fallback detail.
    expect(formatEditorStageFailure(new SessionRedirectError())).toBe(
      "Could not stage this item.",
    );
  });
});

describe("runEditorStage (#8850)", () => {
  function hooks(order: string[]) {
    return {
      onStart: vi.fn(() => {
        order.push("start");
      }),
      onSettled: vi.fn(() => {
        order.push("settled");
      }),
    };
  }

  it("returns unavailable without confirming, staging, or busy hooks", async () => {
    const confirm = vi.fn().mockResolvedValue(true);
    const stage = vi.fn().mockResolvedValue(true);
    const order: string[] = [];
    const outcome = await runEditorStage({
      eligible: false,
      confirm,
      stage,
      ...hooks(order),
    });
    expect(outcome).toEqual({ status: "unavailable" });
    expect(confirm).not.toHaveBeenCalled();
    expect(stage).not.toHaveBeenCalled();
    expect(order).toEqual([]);
  });

  it("returns cancelled without staging or busy hooks when confirm declines", async () => {
    const stage = vi.fn().mockResolvedValue(true);
    const order: string[] = [];
    const outcome = await runEditorStage({
      eligible: true,
      confirm: vi.fn().mockResolvedValue(false),
      stage,
      ...hooks(order),
    });
    expect(outcome).toEqual({ status: "cancelled" });
    expect(stage).not.toHaveBeenCalled();
    expect(order).toEqual([]);
  });

  it("runs onStart before stage and onSettled after, reporting staged", async () => {
    const order: string[] = [];
    const stage = vi.fn(async () => {
      order.push("stage");
      return true;
    });
    const outcome = await runEditorStage({
      eligible: true,
      confirm: vi.fn().mockResolvedValue(true),
      stage,
      ...hooks(order),
    });
    expect(outcome).toEqual({ status: "staged" });
    expect(order).toEqual(["start", "stage", "settled"]);
  });

  it("reports not-staged when the stage call resolves false, still settling", async () => {
    const order: string[] = [];
    const outcome = await runEditorStage({
      eligible: true,
      confirm: vi.fn().mockResolvedValue(true),
      stage: vi.fn().mockResolvedValue(false),
      ...hooks(order),
    });
    expect(outcome).toEqual({ status: "not-staged" });
    expect(order).toEqual(["start", "settled"]);
  });

  it("reports failed with the HTTP 403 detail and still settles", async () => {
    const order: string[] = [];
    const outcome = await runEditorStage({
      eligible: true,
      confirm: vi.fn().mockResolvedValue(true),
      stage: vi
        .fn()
        .mockRejectedValue({ status: 403, statusText: "Forbidden", body: {} }),
      ...hooks(order),
    });
    expect(outcome.status).toBe("failed");
    if (outcome.status === "failed") {
      expect(outcome.detail).toMatch(/403/);
    }
    expect(order).toEqual(["start", "settled"]);
  });

  it("reports failed with the Error message and still settles", async () => {
    const order: string[] = [];
    const outcome = await runEditorStage({
      eligible: true,
      confirm: vi.fn().mockResolvedValue(true),
      stage: vi.fn().mockRejectedValue(new Error("boom")),
      ...hooks(order),
    });
    expect(outcome).toEqual({ status: "failed", detail: "boom" });
    expect(order).toEqual(["start", "settled"]);
  });
});

describe("canRemoveFromStagingFromEditor", () => {
  it("matches stage eligibility", () => {
    expect(canRemoveFromStagingFromEditor("edit", "page")).toBe(true);
    expect(canRemoveFromStagingFromEditor("edit", "asset")).toBe(true);
    expect(canRemoveFromStagingFromEditor("view", "page")).toBe(false);
    expect(canRemoveFromStagingFromEditor("promote", "asset")).toBe(false);
    expect(canRemoveFromStagingFromEditor("edit", "none")).toBe(false);
  });
});

describe("removeEditorItemFromStaging", () => {
  it("GETs sitemanage takedown/page/staging for a page", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect(await removeEditorItemFromStaging("42", "page")).toBe(true);
    const url = String(global.fetch.mock.calls[0]?.[0] ?? "");
    expect(url).toContain("sitemanage/publish/takedown/page/staging/42");
    expect(url).not.toContain("/publish/page/staging/42");
  });

  it("GETs sitemanage takedown/resource/staging for an asset", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect(await removeEditorItemFromStaging("99", "asset")).toBe(true);
    expect(String(global.fetch.mock.calls[0]?.[0] ?? "")).toContain(
      "sitemanage/publish/takedown/resource/staging/99",
    );
  });

  it("returns false without an id or for none and does not fetch", async () => {
    const fetchSpy = vi.spyOn(global, "fetch");
    expect(await removeEditorItemFromStaging("", "page")).toBe(false);
    expect(await removeEditorItemFromStaging("42", "none")).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("throws on HTTP 403 and HTTP 400 instead of returning true", async () => {
    const fetchSpy = vi.spyOn(global, "fetch");
    fetchSpy.mockResolvedValueOnce(
      new Response("no", { status: 403, statusText: "Forbidden" }),
    );
    await expect(removeEditorItemFromStaging("42", "page")).rejects.toMatchObject({
      status: 403,
    });
    fetchSpy.mockResolvedValueOnce(
      new Response("bad", { status: 400, statusText: "Bad Request" }),
    );
    await expect(removeEditorItemFromStaging("42", "asset")).rejects.toMatchObject({
      status: 400,
    });
  });

  it("throws on HTTP 200 unwrapped FORBIDDEN instead of returning true", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ status: "FORBIDDEN" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await expect(removeEditorItemFromStaging("42", "page")).rejects.toThrow(
      "FORBIDDEN",
    );
  });
});

describe("canViewPublishHistoryFromEditor", () => {
  it("is true in edit and view for a page or asset, not promote or none", () => {
    expect(canViewPublishHistoryFromEditor("edit", "page")).toBe(true);
    expect(canViewPublishHistoryFromEditor("view", "asset")).toBe(true);
    expect(canViewPublishHistoryFromEditor("promote", "page")).toBe(false);
    expect(canViewPublishHistoryFromEditor("edit", "none")).toBe(false);
    expect(canViewPublishHistoryFromEditor("view", "none")).toBe(false);
  });
});

describe("canTakedownFromEditor", () => {
  it("matches publish eligibility: edit mode page or asset only", () => {
    expect(canTakedownFromEditor("edit", "page")).toBe(true);
    expect(canTakedownFromEditor("edit", "asset")).toBe(true);
    expect(canTakedownFromEditor("view", "page")).toBe(false);
    expect(canTakedownFromEditor("edit", "none")).toBe(false);
  });

  it("treats folders and missing ids as not takedown-eligible", () => {
    expect(resolveEditorPublishKind("Folder", { id: "8" })).toBe("none");
    expect(
      canTakedownFromEditor("edit", resolveEditorPublishKind("Folder", { id: "8" })),
    ).toBe(false);
    expect(
      canTakedownFromEditor("edit", resolveEditorPublishKind("percPage", { id: "" })),
    ).toBe(false);
  });
});

describe("takedownEditorItem", () => {
  it("GETs sitemanage takedown/page when there are no linked pages", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect(await takedownEditorItem("42", "page")).toBe(true);
    const req = global.fetch.mock.calls[0];
    expect(String(req?.[0] ?? "")).toContain(
      "sitemanage/publish/takedown/page/42",
    );
    expect(req?.[1]?.method ?? "GET").toBe("GET");
  });

  it("GETs sitemanage takedown/resource for an asset", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect(await takedownEditorItem("99", "asset")).toBe(true);
    expect(String(global.fetch.mock.calls[0]?.[0] ?? "")).toContain(
      "sitemanage/publish/takedown/resource/99",
    );
  });

  it("PUTs the linked-page list when it is non-empty", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const linked = [
      { id: "7", pagePath: "/Sites/Demo/Home", relationshipId: "rel-1" },
    ];
    expect(await takedownEditorItem("42", "page", linked)).toBe(true);
    const req = global.fetch.mock.calls[0];
    expect(req?.[1]?.method).toBe("PUT");
    expect(String(req?.[1]?.body ?? "")).toContain("/Sites/Demo/Home");
  });

  it("returns false without an id or for none", async () => {
    const fetchSpy = vi.spyOn(global, "fetch");
    expect(await takedownEditorItem("", "page")).toBe(false);
    expect(await takedownEditorItem("42", "none")).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("throws on HTTP 200 FORBIDDEN instead of returning true", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ status: "FORBIDDEN" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await expect(takedownEditorItem("42", "page")).rejects.toThrow("FORBIDDEN");
  });
});

describe("formatEditorTakedownConfirm", () => {
  it("lists linked page paths and stays plain when there are none", () => {
    expect(formatEditorTakedownConfirm([])).toMatch(/unpublish/i);
    expect(formatEditorTakedownConfirm([])).not.toMatch(/Sites\/Demo/);
    expect(
      formatEditorTakedownConfirm([{ pagePath: "/Sites/Demo/Home" }]),
    ).toContain("/Sites/Demo/Home");
  });
});
