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
import {
  CANVAS_PROTOCOL_CHANNEL,
  CANVAS_PROTOCOL_VERSION,
  createCanvasMessage,
  isAllowedCanvasOrigin,
  normalizeOrigin,
  parseCanvasMessage,
  postCanvasMessage,
  subscribeCanvasMessages,
  validateCanvasMessageEvent,
  type CanvasMessage,
  type CanvasMessageEventTarget,
  type CanvasPostTarget,
} from "../../../main/ts/visualCanvas/canvasProtocol";

const ORIGIN = "https://cms.example.com";

function hostEnvelope(
  type: string,
  payload: unknown,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    channel: CANVAS_PROTOCOL_CHANNEL,
    version: CANVAS_PROTOCOL_VERSION,
    direction: "host->canvas",
    type,
    payload,
    ...overrides,
  };
}

function canvasEnvelope(
  type: string,
  payload: unknown,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return hostEnvelope(type, payload, {
    direction: "canvas->host",
    ...overrides,
  });
}

describe("canvasProtocol — typed messages", () => {
  it("builds and parses every host and canvas message category", () => {
    const messages: CanvasMessage[] = [
      createCanvasMessage("host/select", {
        target: { kind: "region", regionId: "r1" },
      }),
      createCanvasMessage("host/hover", { target: null }),
      createCanvasMessage("host/viewport", {
        presetId: "tablet",
        width: 768,
        height: 1024,
      }),
      createCanvasMessage("host/inline-ack", {
        fieldName: "title",
        status: "rejected",
        message: "Required field",
      }),
      createCanvasMessage("canvas/select", {
        target: { kind: "widget", regionId: "r1", widgetId: "w1" },
      }),
      createCanvasMessage("canvas/hover", {
        target: { kind: "field", fieldName: "title" },
      }),
      createCanvasMessage("canvas/drop-target", {
        target: { kind: "slot", slotId: 12, relationshipId: 44 },
        position: "before",
        index: 0,
      }),
      createCanvasMessage("canvas/drop", {
        target: { kind: "region", regionId: "r1" },
        position: "inside",
        item: {
          kind: "widget",
          definitionId: "percWidgetOne",
          name: "Widget One",
        },
      }),
      createCanvasMessage("canvas/inline-commit", {
        fieldName: "body",
        value: "<p>Hello</p>",
        kind: "html",
      }),
    ];
    expect(messages).toHaveLength(9);
    for (const message of messages) {
      expect(message.channel).toBe(CANVAS_PROTOCOL_CHANNEL);
      expect(message.version).toBe(CANVAS_PROTOCOL_VERSION);
      expect(message.direction).toBe(
        message.type.startsWith("host/") ? "host->canvas" : "canvas->host",
      );
      const parsed = parseCanvasMessage(message);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.message).toEqual(message);
      }
    }
  });

  it("accepts optional request ids and optional target fields", () => {
    const withId = createCanvasMessage(
      "host/select",
      { target: null },
      { requestId: "req-1" },
    );
    expect(withId.requestId).toBe("req-1");
    expect(parseCanvasMessage(withId).ok).toBe(true);

    expect(
      parseCanvasMessage(
        canvasEnvelope("canvas/select", { target: null }),
      ).ok,
    ).toBe(true);
    expect(
      parseCanvasMessage(
        canvasEnvelope("canvas/drop", {
          target: { kind: "slot", slotId: 3 },
          item: {
            kind: "slot-item",
            slotId: 3,
            relationshipId: 9,
            sourceSlotId: 2,
          },
        }),
      ).ok,
    ).toBe(true);
    expect(
      parseCanvasMessage(
        canvasEnvelope("canvas/drop-target", {
          target: { kind: "slot", slotId: 3 },
          index: 0,
        }),
      ).ok,
    ).toBe(true);
    expect(
      parseCanvasMessage(
        canvasEnvelope("canvas/drop", {
          target: { kind: "region", regionId: "root" },
          item: { kind: "asset", path: "/Assets/logo.png", name: "Logo" },
        }),
      ).ok,
    ).toBe(true);
    expect(
      parseCanvasMessage(
        canvasEnvelope("canvas/drop", {
          target: { kind: "region", regionId: "root" },
          item: { kind: "region", sourceRegionId: "r2" },
        }),
      ).ok,
    ).toBe(true);
    expect(
      parseCanvasMessage(
        hostEnvelope("host/inline-ack", {
          fieldName: "title",
          status: "saved",
        }),
      ).ok,
    ).toBe(true);
    expect(
      parseCanvasMessage(
        canvasEnvelope("canvas/inline-commit", {
          fieldName: "title",
          value: "",
        }),
      ).ok,
    ).toBe(true);
    // Owner id, authoritative asset type/id, and widget-move items (#9439).
    expect(
      parseCanvasMessage(
        canvasEnvelope("canvas/inline-commit", {
          fieldName: "title",
          value: "x",
          contentId: "77",
        }),
      ).ok,
    ).toBe(true);
    expect(
      parseCanvasMessage(
        hostEnvelope("host/inline-ack", {
          fieldName: "title",
          status: "saved",
          contentId: "77",
        }),
      ).ok,
    ).toBe(true);
    expect(
      parseCanvasMessage(
        canvasEnvelope("canvas/drop", {
          target: { kind: "region", regionId: "root" },
          item: {
            kind: "asset",
            path: "Assets/SiteA/hero.jpg",
            type: "percImageAsset",
            assetId: "900",
          },
        }),
      ).ok,
    ).toBe(true);
    expect(
      parseCanvasMessage(
        canvasEnvelope("canvas/drop", {
          target: { kind: "widget", regionId: "Main", widgetId: "w1" },
          position: "before",
          item: {
            kind: "widget-move",
            sourceRegionId: "Main",
            sourceWidgetIndex: 2,
          },
        }),
      ).ok,
    ).toBe(true);
    expect(
      parseCanvasMessage(
        hostEnvelope("host/viewport", {
          presetId: "custom",
          width: 1024,
        }),
      ).ok,
    ).toBe(true);
    expect(
      parseCanvasMessage(
        hostEnvelope("host/viewport", {
          presetId: "desktop",
          width: 1280,
        }),
      ).ok,
    ).toBe(true);
  });

  it("throws from createCanvasMessage when payloads fail schema validation", () => {
    expect(() =>
      createCanvasMessage("host/select", {
        target: { kind: "region", regionId: " " },
      }),
    ).toThrow(TypeError);
    expect(() =>
      createCanvasMessage("host/viewport", {
        presetId: "custom",
        width: 10,
      }),
    ).toThrow(/payload\.width/);
    expect(() =>
      createCanvasMessage(
        "canvas/select",
        { target: { kind: "slot", slotId: 0 } },
      ),
    ).toThrow(TypeError);
    expect(() =>
      createCanvasMessage(
        "host/select",
        { target: null },
        { requestId: "   " },
      ),
    ).toThrow(TypeError);
    expect(() =>
      createCanvasMessage("host/unknown" as never, {} as never),
    ).toThrow(TypeError);
  });

  it("rejects malformed envelopes and payloads", () => {
    const select = createCanvasMessage("host/select", {
      target: { kind: "region", regionId: "r1" },
    });
    const canvasSelect = createCanvasMessage("canvas/select", {
      target: { kind: "region", regionId: "r1" },
    });
    const dropTarget = createCanvasMessage("canvas/drop-target", {
      target: null,
    });
    const drop = createCanvasMessage("canvas/drop", {
      target: { kind: "region", regionId: "r1" },
      item: { kind: "region", sourceRegionId: "r2" },
    });

    const cases: Array<[string, unknown]> = [
      ["null", null],
      ["array", []],
      ["string", "message"],
      ["number", 42],
      ["missing channel", { ...select, channel: undefined }],
      ["wrong channel", { ...select, channel: "other" }],
      ["wrong version", { ...select, version: 2 }],
      ["missing direction", { ...select, direction: undefined }],
      ["unknown direction", { ...select, direction: "sideways" }],
      ["unknown type", { ...select, type: "host/explode" }],
      ["direction mismatch", { ...select, direction: "canvas->host" }],
      ["extra envelope key", { ...select, extra: true }],
      ["missing payload", { channel: CANVAS_PROTOCOL_CHANNEL, version: 1, direction: "host->canvas", type: "host/select" }],
      ["blank requestId", { ...select, requestId: "   " }],
      ["long requestId", { ...select, requestId: "x".repeat(129) }],
      ["numeric requestId", { ...select, requestId: 5 }],
      ["payload not object", { ...select, payload: "x" }],
      ["select missing target", { ...select, payload: {} }],
      ["select extra payload key", { ...select, payload: { target: null, extra: 1 } }],
      ["target bad kind", { ...select, payload: { target: { kind: "bogus" } } }],
      ["target empty regionId", { ...select, payload: { target: { kind: "region", regionId: " " } } }],
      ["widget target missing widgetId", { ...select, payload: { target: { kind: "widget", regionId: "r1" } } }],
      ["widget target extra key", { ...select, payload: { target: { kind: "widget", regionId: "r1", widgetId: "w1", x: 1 } } }],
      ["slot target zero slotId", { ...canvasSelect, payload: { target: { kind: "slot", slotId: 0 } } }],
      ["slot target decimal slotId", { ...canvasSelect, payload: { target: { kind: "slot", slotId: 1.5 } } }],
      ["slot target negative relationshipId", { ...canvasSelect, payload: { target: { kind: "slot", slotId: 5, relationshipId: -1 } } }],
      ["field target blank fieldName", { ...canvasSelect, payload: { target: { kind: "field", fieldName: "" } } }],
      ["drop-target bad position", { ...dropTarget, payload: { target: null, position: "above" } }],
      ["drop-target negative index", { ...dropTarget, payload: { target: null, index: -1 } }],
      ["drop-target decimal index", { ...dropTarget, payload: { target: null, index: 1.5 } }],
      ["drop null target", { ...drop, payload: { target: null, item: { kind: "region", sourceRegionId: "r2" } } }],
      ["drop missing item", { ...drop, payload: { target: { kind: "region", regionId: "r1" } } }],
      ["drop unknown item kind", { ...drop, payload: { target: { kind: "region", regionId: "r1" }, item: { kind: "nope" } } }],
      ["drop widget item missing definitionId", { ...drop, payload: { target: { kind: "region", regionId: "r1" }, item: { kind: "widget" } } }],
      ["drop region item blank source", { ...drop, payload: { target: { kind: "region", regionId: "r1" }, item: { kind: "region", sourceRegionId: "" } } }],
      ["drop asset item blank path", { ...drop, payload: { target: { kind: "region", regionId: "r1" }, item: { kind: "asset", path: " " } } }],
      ["drop slot item bad relationshipId", { ...drop, payload: { target: { kind: "region", regionId: "r1" }, item: { kind: "slot-item", slotId: 1, relationshipId: 0 } } }],
      ["drop asset item numeric name", { ...drop, payload: { target: { kind: "region", regionId: "r1" }, item: { kind: "asset", path: "/a.png", name: 7 } } }],
      ["inline commit blank fieldName", canvasEnvelope("canvas/inline-commit", { fieldName: " ", value: "x" })],
      ["inline commit missing value", canvasEnvelope("canvas/inline-commit", { fieldName: "title" })],
      ["inline commit numeric value", canvasEnvelope("canvas/inline-commit", { fieldName: "title", value: 5 })],
      ["inline commit bad kind", canvasEnvelope("canvas/inline-commit", { fieldName: "title", value: "x", kind: "binary" })],
      ["inline commit non-numeric contentId", canvasEnvelope("canvas/inline-commit", { fieldName: "title", value: "x", contentId: "abc" })],
      ["inline commit blank contentId", canvasEnvelope("canvas/inline-commit", { fieldName: "title", value: "x", contentId: " " })],
      ["inline commit numeric contentId", canvasEnvelope("canvas/inline-commit", { fieldName: "title", value: "x", contentId: 42 })],
      ["inline commit zero contentId", canvasEnvelope("canvas/inline-commit", { fieldName: "title", value: "x", contentId: "0" })],
      ["inline ack bad status", hostEnvelope("host/inline-ack", { fieldName: "title", status: "ok" })],
      ["inline ack blank fieldName", hostEnvelope("host/inline-ack", { fieldName: "", status: "saved" })],
      ["inline ack numeric message", hostEnvelope("host/inline-ack", { fieldName: "title", status: "rejected", message: 4 })],
      ["inline ack non-numeric contentId", hostEnvelope("host/inline-ack", { fieldName: "title", status: "saved", contentId: "x" })],
      ["drop widget-move missing index", { ...drop, payload: { target: { kind: "region", regionId: "r1" }, item: { kind: "widget-move", sourceRegionId: "Main" } } }],
      ["drop widget-move negative index", { ...drop, payload: { target: { kind: "region", regionId: "r1" }, item: { kind: "widget-move", sourceRegionId: "Main", sourceWidgetIndex: -1 } } }],
      ["drop asset item blank type", { ...drop, payload: { target: { kind: "region", regionId: "r1" }, item: { kind: "asset", path: "/a.png", type: " " } } }],
      ["drop asset item numeric assetId", { ...drop, payload: { target: { kind: "region", regionId: "r1" }, item: { kind: "asset", path: "/a.png", assetId: 7 } } }],
      ["viewport missing width", hostEnvelope("host/viewport", { presetId: "desktop" })],
      ["viewport unknown preset", hostEnvelope("host/viewport", { presetId: "watch", width: 400 })],
      ["viewport custom too narrow", hostEnvelope("host/viewport", { presetId: "custom", width: 319 })],
      ["viewport custom too wide", hostEnvelope("host/viewport", { presetId: "custom", width: 3841 })],
      ["viewport custom decimal width", hostEnvelope("host/viewport", { presetId: "custom", width: 500.5 })],
      ["viewport custom bad height", hostEnvelope("host/viewport", { presetId: "custom", width: 500, height: 10 })],
      ["viewport desktop width mismatch", hostEnvelope("host/viewport", { presetId: "desktop", width: 1024 })],
      ["viewport mobile height mismatch", hostEnvelope("host/viewport", { presetId: "mobile", width: 375, height: 800 })],
      ["viewport extra key", hostEnvelope("host/viewport", { presetId: "desktop", width: 1280, extra: true })],
    ];

    for (const [label, raw] of cases) {
      const result = parseCanvasMessage(raw);
      expect(result.ok, label).toBe(false);
    }
  });
});

describe("canvasProtocol — origin checks", () => {
  it("normalizes http(s) origins and rejects wildcard or opaque values", () => {
    expect(normalizeOrigin("https://example.com")).toBe("https://example.com");
    expect(normalizeOrigin("  https://Example.COM:443/path  ")).toBe(
      "https://example.com",
    );
    expect(normalizeOrigin("http://127.0.0.1:9993")).toBe(
      "http://127.0.0.1:9993",
    );
    expect(normalizeOrigin("http://localhost:80")).toBe("http://localhost");

    for (const bad of [
      "",
      "   ",
      "*",
      "null",
      "NULL",
      "javascript:alert(1)",
      "file:///tmp/index.html",
      "data:text/html,hi",
      "not a url",
    ]) {
      expect(normalizeOrigin(bad), bad).toBeNull();
    }
  });

  it("only allows explicitly listed origins", () => {
    const allowed = ["https://cms.example.com", "http://127.0.0.1:9993"];
    expect(isAllowedCanvasOrigin("https://cms.example.com", allowed)).toBe(true);
    expect(isAllowedCanvasOrigin("https://cms.example.com/", allowed)).toBe(true);
    expect(isAllowedCanvasOrigin("https://CMS.EXAMPLE.COM:443", allowed)).toBe(
      true,
    );
    expect(isAllowedCanvasOrigin("http://127.0.0.1:9993", allowed)).toBe(true);
    expect(isAllowedCanvasOrigin("http://127.0.0.1:9994", allowed)).toBe(false);
    expect(isAllowedCanvasOrigin("http://cms.example.com", allowed)).toBe(false);
    expect(isAllowedCanvasOrigin("https://evil.example.com", allowed)).toBe(
      false,
    );
    expect(isAllowedCanvasOrigin("null", allowed)).toBe(false);
    expect(isAllowedCanvasOrigin(ORIGIN, ["*"])).toBe(false);
  });

  it("validates origin, source, and payload in order", () => {
    const sourceWindow = { name: "iframe" };
    const message = createCanvasMessage("canvas/select", {
      target: { kind: "region", regionId: "r1" },
    });

    const ok = validateCanvasMessageEvent(
      { origin: ORIGIN, source: sourceWindow, data: message },
      { allowedOrigins: [ORIGIN], expectedSource: sourceWindow },
    );
    expect(ok).toEqual({ ok: true, message });

    const badOrigin = validateCanvasMessageEvent(
      { origin: "https://evil.example.com", source: sourceWindow, data: message },
      { allowedOrigins: [ORIGIN], expectedSource: sourceWindow },
    );
    expect(badOrigin).toMatchObject({
      ok: false,
      reason: "origin-not-allowed",
    });

    const opaque = validateCanvasMessageEvent(
      { origin: "null", source: sourceWindow, data: message },
      { allowedOrigins: [ORIGIN], expectedSource: sourceWindow },
    );
    expect(opaque).toMatchObject({ ok: false, reason: "origin-not-allowed" });

    const badSource = validateCanvasMessageEvent(
      { origin: ORIGIN, source: { name: "other" }, data: message },
      { allowedOrigins: [ORIGIN], expectedSource: sourceWindow },
    );
    expect(badSource).toMatchObject({ ok: false, reason: "unexpected-source" });

    const noSourceCheck = validateCanvasMessageEvent(
      { origin: ORIGIN, source: { name: "other" }, data: message },
      { allowedOrigins: [ORIGIN] },
    );
    expect(noSourceCheck.ok).toBe(true);

    const badPayload = validateCanvasMessageEvent(
      {
        origin: ORIGIN,
        source: sourceWindow,
        data: { ...message, payload: { target: { kind: "bogus" } } },
      },
      { allowedOrigins: [ORIGIN], expectedSource: sourceWindow },
    );
    expect(badPayload).toMatchObject({
      ok: false,
      reason: "invalid-message",
    });

    const wrongDirection = validateCanvasMessageEvent(
      {
        origin: ORIGIN,
        source: sourceWindow,
        data: { ...message, direction: "host->canvas" },
      },
      { allowedOrigins: [ORIGIN], expectedSource: sourceWindow },
    );
    expect(wrongDirection).toMatchObject({
      ok: false,
      reason: "invalid-message",
    });
  });
});

describe("canvasProtocol — posting and subscription", () => {
  it("posts only with an explicit http(s) target origin", () => {
    const message = createCanvasMessage("host/select", { target: null });
    const postMessage = vi.fn();
    const target: CanvasPostTarget = { postMessage };

    expect(
      postCanvasMessage(target, message, "https://cms.example.com/"),
    ).toBe(true);
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage).toHaveBeenCalledWith(message, "https://cms.example.com");

    for (const badOrigin of [
      "*",
      "null",
      "",
      "   ",
      "javascript:alert(1)",
      "file:///tmp/x",
      "not-an-origin",
    ]) {
      expect(() => postCanvasMessage(target, message, badOrigin)).toThrow(
        TypeError,
      );
    }
    expect(postMessage).toHaveBeenCalledTimes(1);

    expect(() =>
      postCanvasMessage(
        target,
        { channel: "wrong" } as unknown as CanvasMessage,
        ORIGIN,
      ),
    ).toThrow(TypeError);
    expect(postMessage).toHaveBeenCalledTimes(1);

    expect(postCanvasMessage(null, message, ORIGIN)).toBe(false);
    expect(postCanvasMessage(undefined, message, ORIGIN)).toBe(false);
    expect(
      postCanvasMessage({} as CanvasPostTarget, message, ORIGIN),
    ).toBe(false);
  });

  it("subscribes to message events, validates them, and unsubscribes", () => {
    const listeners = new Set<(event: MessageEvent) => void>();
    const target: CanvasMessageEventTarget = {
      addEventListener: (type, listener) => {
        if (type === "message") {
          listeners.add(listener);
        }
      },
      removeEventListener: (type, listener) => {
        if (type === "message") {
          listeners.delete(listener);
        }
      },
    };
    const emit = (
      origin: string,
      source: unknown,
      data: unknown,
    ): void => {
      const event = { origin, source, data } as unknown as MessageEvent;
      for (const listener of Array.from(listeners)) {
        listener(event);
      }
    };
    const onMessage = vi.fn();
    const onRejected = vi.fn();
    const sourceWindow = { name: "iframe" };
    const message = createCanvasMessage("canvas/hover", {
      target: { kind: "field", fieldName: "title" },
    });

    const unsubscribe = subscribeCanvasMessages(target, {
      allowedOrigins: [ORIGIN],
      expectedSource: sourceWindow,
      onMessage,
      onRejected,
    });
    expect(listeners.size).toBe(1);

    emit(ORIGIN, sourceWindow, message);
    expect(onMessage).toHaveBeenCalledWith(message);

    emit("https://evil.example.com", sourceWindow, message);
    expect(onRejected).toHaveBeenLastCalledWith(
      expect.objectContaining({ ok: false, reason: "origin-not-allowed" }),
    );

    emit(ORIGIN, { name: "other" }, message);
    expect(onRejected).toHaveBeenLastCalledWith(
      expect.objectContaining({ ok: false, reason: "unexpected-source" }),
    );

    emit(ORIGIN, sourceWindow, { ...message, version: 99 });
    expect(onRejected).toHaveBeenLastCalledWith(
      expect.objectContaining({ ok: false, reason: "invalid-message" }),
    );
    expect(onMessage).toHaveBeenCalledTimes(1);

    unsubscribe();
    expect(listeners.size).toBe(0);
    emit(ORIGIN, sourceWindow, message);
    expect(onMessage).toHaveBeenCalledTimes(1);
  });

  it("ignores rejected messages when no rejection handler is supplied", () => {
    const listeners = new Set<(event: MessageEvent) => void>();
    const target: CanvasMessageEventTarget = {
      addEventListener: (type, listener) => {
        if (type === "message") {
          listeners.add(listener);
        }
      },
      removeEventListener: (type, listener) => {
        if (type === "message") {
          listeners.delete(listener);
        }
      },
    };
    const onMessage = vi.fn();
    subscribeCanvasMessages(target, {
      allowedOrigins: [ORIGIN],
      onMessage,
    });
    const listener = Array.from(listeners)[0];
    expect(() =>
      listener({
        origin: "https://evil.example.com",
        source: null,
        data: {},
      } as unknown as MessageEvent),
    ).not.toThrow();
    expect(onMessage).not.toHaveBeenCalled();
  });
});
