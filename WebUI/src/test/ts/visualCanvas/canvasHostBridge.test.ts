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
  resolveCanvasHostMessage,
  subscribeCanvasHostSelection,
  type CanvasHostSlotLike,
} from "../../../main/ts/visualCanvas/canvasHostBridge";
import {
  createCanvasMessage,
  type CanvasMessageEventTarget,
  type CanvasTarget,
} from "../../../main/ts/visualCanvas/canvasProtocol";

const ORIGIN = "https://cms.example.com";

const SLOTS: readonly CanvasHostSlotLike[] = [
  { slotId: 5, items: [{ relationshipId: 9 }, { relationshipId: 10 }] },
  { slotId: 6, items: [] },
];

function canvasSelect(target: CanvasTarget | null) {
  return createCanvasMessage("canvas/select", { target });
}

function canvasHover(target: CanvasTarget | null) {
  return createCanvasMessage("canvas/hover", { target });
}

describe("canvasHostBridge — host message resolution (#9385)", () => {
  it("resolves a known slot selection and keeps a valid relationship id", () => {
    expect(
      resolveCanvasHostMessage(
        canvasSelect({ kind: "slot", slotId: 5, relationshipId: 9 }),
        SLOTS,
      ),
    ).toEqual({
      kind: "select",
      slotId: 5,
      relationshipId: 9,
      clearNotice: true,
    });
  });

  it("drops a relationship id that does not belong to the slot", () => {
    expect(
      resolveCanvasHostMessage(
        canvasSelect({ kind: "slot", slotId: 5, relationshipId: 99 }),
        SLOTS,
      ),
    ).toEqual({
      kind: "select",
      slotId: 5,
      relationshipId: null,
      clearNotice: true,
    });
    expect(
      resolveCanvasHostMessage(
        canvasSelect({ kind: "slot", slotId: 5 }),
        SLOTS,
      ),
    ).toEqual({
      kind: "select",
      slotId: 5,
      relationshipId: null,
      clearNotice: true,
    });
  });

  it("clears only the selection on an explicit null select target", () => {
    expect(resolveCanvasHostMessage(canvasSelect(null), SLOTS)).toEqual({
      kind: "select",
      slotId: null,
      relationshipId: null,
      clearNotice: false,
    });
  });

  it("ignores non-slot and unknown slot selections", () => {
    expect(
      resolveCanvasHostMessage(
        canvasSelect({ kind: "region", regionId: "Main" }),
        SLOTS,
      ),
    ).toEqual({ kind: "ignore" });
    expect(
      resolveCanvasHostMessage(
        canvasSelect({ kind: "slot", slotId: 404 }),
        SLOTS,
      ),
    ).toEqual({ kind: "ignore" });
  });

  it("resolves hover to the known slot id or null", () => {
    expect(
      resolveCanvasHostMessage(
        canvasHover({ kind: "slot", slotId: 6 }),
        SLOTS,
      ),
    ).toEqual({ kind: "hover", slotId: 6 });
    expect(
      resolveCanvasHostMessage(
        canvasHover({ kind: "slot", slotId: 404 }),
        SLOTS,
      ),
    ).toEqual({ kind: "hover", slotId: null });
    expect(resolveCanvasHostMessage(canvasHover(null), SLOTS)).toEqual({
      kind: "hover",
      slotId: null,
    });
    expect(
      resolveCanvasHostMessage(
        canvasHover({ kind: "field", fieldName: "title" }),
        SLOTS,
      ),
    ).toEqual({ kind: "hover", slotId: null });
  });

  it("ignores other message types", () => {
    expect(
      resolveCanvasHostMessage(
        createCanvasMessage("host/select", {
          target: { kind: "slot", slotId: 5 },
        }),
        SLOTS,
      ),
    ).toEqual({ kind: "ignore" });
  });

  it("resolves canvas/drop-target, canvas/drop, and canvas/inline-commit (#9405)", () => {
    expect(
      resolveCanvasHostMessage(
        createCanvasMessage("canvas/drop-target", {
          target: { kind: "region", regionId: "Main" },
          position: "inside",
        }),
        SLOTS,
      ),
    ).toEqual({
      kind: "drop-target",
      target: { kind: "region", regionId: "Main" },
      position: "inside",
      index: null,
    });
    expect(
      resolveCanvasHostMessage(
        createCanvasMessage("canvas/drop-target", { target: null }),
        SLOTS,
      ),
    ).toEqual({
      kind: "drop-target",
      target: null,
      position: null,
      index: null,
    });
    expect(
      resolveCanvasHostMessage(
        createCanvasMessage("canvas/drop", {
          target: { kind: "widget", regionId: "Main", widgetId: "w1" },
          position: "before",
          index: 1,
          item: { kind: "asset", path: "Assets/SiteA/hero.jpg", name: "hero.jpg" },
        }),
        SLOTS,
      ),
    ).toEqual({
      kind: "drop",
      target: { kind: "widget", regionId: "Main", widgetId: "w1" },
      position: "before",
      index: 1,
      item: {
        kind: "asset",
        path: "Assets/SiteA/hero.jpg",
        name: "hero.jpg",
      },
    });
    expect(
      resolveCanvasHostMessage(
        createCanvasMessage("canvas/inline-commit", {
          fieldName: "displaytitle",
          value: "Updated",
          kind: "text",
        }),
        SLOTS,
      ),
    ).toEqual({
      kind: "inline-commit",
      fieldName: "displaytitle",
      value: "Updated",
      kindHint: "text",
      contentId: null,
    });
    // Snippet owner ids propagate; widget-move items pass through (#9439).
    expect(
      resolveCanvasHostMessage(
        createCanvasMessage("canvas/inline-commit", {
          fieldName: "displaytitle",
          value: "Snippet edit",
          contentId: "77",
        }),
        SLOTS,
      ),
    ).toEqual({
      kind: "inline-commit",
      fieldName: "displaytitle",
      value: "Snippet edit",
      kindHint: null,
      contentId: "77",
    });
    expect(
      resolveCanvasHostMessage(
        createCanvasMessage("canvas/drop", {
          target: { kind: "widget", regionId: "Main", widgetId: "w2" },
          position: "before",
          item: {
            kind: "widget-move",
            sourceRegionId: "Main",
            sourceWidgetIndex: 1,
          },
        }),
        SLOTS,
      ),
    ).toEqual({
      kind: "drop",
      target: { kind: "widget", regionId: "Main", widgetId: "w2" },
      position: "before",
      index: null,
      item: {
        kind: "widget-move",
        sourceRegionId: "Main",
        sourceWidgetIndex: 1,
      },
    });
  });
});

describe("canvasHostBridge — host subscription (#9385)", () => {
  it("returns a no-op unsubscribe until window, origin, and source are available", () => {
    const targetWindow: CanvasMessageEventTarget = {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    const base = {
      targetWindow,
      origin: ORIGIN,
      source: { name: "iframe" },
      slots: SLOTS,
      onSelect: vi.fn(),
      onHover: vi.fn(),
    };
    for (const missing of [
      { targetWindow: null },
      { origin: null },
      { source: null },
    ]) {
      const unsubscribe = subscribeCanvasHostSelection({
        ...base,
        ...missing,
      });
      unsubscribe();
      expect(targetWindow.addEventListener).not.toHaveBeenCalled();
    }
  });

  it("subscribes with exact origin/source checks and maps messages to callbacks", () => {
    const listeners = new Set<(event: MessageEvent) => void>();
    const targetWindow: CanvasMessageEventTarget = {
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
    const source = { name: "preview-iframe" } as unknown as Window;
    const onSelect = vi.fn();
    const onHover = vi.fn();
    const unsubscribe = subscribeCanvasHostSelection({
      targetWindow,
      origin: ORIGIN,
      source,
      slots: SLOTS,
      onSelect,
      onHover,
    });
    const emit = (origin: string, eventSource: unknown, data: unknown): void => {
      const event = {
        origin,
        source: eventSource,
        data,
      } as unknown as MessageEvent;
      listeners.forEach((listener) => listener(event));
    };

    expect(listeners.size).toBe(1);
    emit(
      ORIGIN,
      source,
      canvasSelect({ kind: "slot", slotId: 5, relationshipId: 10 }),
    );
    expect(onSelect).toHaveBeenLastCalledWith(5, 10);
    emit(ORIGIN, source, canvasSelect(null));
    expect(onSelect).toHaveBeenLastCalledWith(null, null);
    emit(ORIGIN, source, canvasHover({ kind: "slot", slotId: 6 }));
    expect(onHover).toHaveBeenLastCalledWith(6);
    emit(ORIGIN, source, canvasSelect({ kind: "slot", slotId: 404 }));
    expect(onSelect).toHaveBeenCalledTimes(2);

    // Wrong origin and wrong source are rejected before onMessage.
    emit("https://evil.example.com", source, canvasHover({ kind: "slot", slotId: 5 }));
    emit(ORIGIN, { name: "other" }, canvasHover({ kind: "slot", slotId: 5 }));
    emit(ORIGIN, source, canvasHover({ kind: "slot", slotId: 6 }));
    expect(onHover).toHaveBeenCalledTimes(2);

    unsubscribe();
    expect(listeners.size).toBe(0);
  });

  it("maps drop-target, drop, and inline-commit callbacks with origin/source rejection (#9405)", () => {
    const listeners = new Set<(event: MessageEvent) => void>();
    const targetWindow: CanvasMessageEventTarget = {
      addEventListener: (type, listener) => {
        if (type === "message") listeners.add(listener);
      },
      removeEventListener: (type, listener) => {
        if (type === "message") listeners.delete(listener);
      },
    };
    const source = { name: "preview-iframe" } as unknown as Window;
    const onSelect = vi.fn();
    const onHover = vi.fn();
    const onDropTarget = vi.fn();
    const onDrop = vi.fn();
    const onInlineCommit = vi.fn();
    const unsubscribe = subscribeCanvasHostSelection({
      targetWindow,
      origin: ORIGIN,
      source,
      slots: SLOTS,
      onSelect,
      onHover,
      onDropTarget,
      onDrop,
      onInlineCommit,
    });
    const emit = (origin: string, eventSource: unknown, data: unknown): void => {
      const event = { origin, source: eventSource, data } as unknown as MessageEvent;
      listeners.forEach((listener) => listener(event));
    };

    emit(
      ORIGIN,
      source,
      createCanvasMessage("canvas/drop-target", {
        target: { kind: "region", regionId: "Main" },
        position: "inside",
      }),
    );
    expect(onDropTarget).toHaveBeenLastCalledWith(
      { kind: "region", regionId: "Main" },
      "inside",
      null,
    );

    emit(
      ORIGIN,
      source,
      createCanvasMessage("canvas/drop", {
        target: { kind: "region", regionId: "Main" },
        item: { kind: "widget", definitionId: "quote-def", name: "Quote" },
      }),
    );
    expect(onDrop).toHaveBeenLastCalledWith(
      { kind: "region", regionId: "Main" },
      { kind: "widget", definitionId: "quote-def", name: "Quote" },
      null,
      null,
    );

    emit(
      ORIGIN,
      source,
      createCanvasMessage("canvas/inline-commit", {
        fieldName: "displaytitle",
        value: "Updated",
      }),
    );
    expect(onInlineCommit).toHaveBeenLastCalledWith(
      "displaytitle",
      "Updated",
      null,
      null,
    );
    emit(
      ORIGIN,
      source,
      createCanvasMessage("canvas/inline-commit", {
        fieldName: "displaytitle",
        value: "Snippet edit",
        contentId: "77",
      }),
    );
    expect(onInlineCommit).toHaveBeenLastCalledWith(
      "displaytitle",
      "Snippet edit",
      null,
      "77",
    );

    // Wrong origin, wrong source, and invalid schema never reach callbacks.
    emit(
      "https://evil.example.com",
      source,
      createCanvasMessage("canvas/inline-commit", {
        fieldName: "displaytitle",
        value: "Evil",
      }),
    );
    emit(
      ORIGIN,
      { name: "other" },
      createCanvasMessage("canvas/drop", {
        target: { kind: "region", regionId: "Main" },
        item: { kind: "widget", definitionId: "quote-def" },
      }),
    );
    emit(ORIGIN, source, {
      channel: "percussion.visual-canvas",
      version: 1,
      direction: "canvas->host",
      type: "canvas/drop",
      payload: { target: { kind: "region", regionId: "Main" } },
    });
    expect(onInlineCommit).toHaveBeenCalledTimes(2);
    expect(onDrop).toHaveBeenCalledTimes(1);
    unsubscribe();
    expect(listeners.size).toBe(0);
  });
});
