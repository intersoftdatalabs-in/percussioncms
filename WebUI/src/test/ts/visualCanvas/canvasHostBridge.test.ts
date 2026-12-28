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
});
