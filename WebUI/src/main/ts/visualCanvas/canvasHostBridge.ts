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
 * Canvas -> host target resolution for the Assembly visual editor
 * (#9322, #9385). The preview iframe posts typed `canvas/select` and
 * `canvas/hover` messages; this module resolves them against the loaded
 * canvas slots into an explicit host update so the React host only wires
 * state setters and never re-implements the protocol guards.
 */

import {
  subscribeCanvasMessages,
  type CanvasDragItem,
  type CanvasDropPosition,
  type CanvasInlineFieldKind,
  type CanvasMessage,
  type CanvasMessageEventTarget,
  type CanvasTarget,
} from "./canvasProtocol";

/** Loaded canvas slot shape needed to validate canvas -> host targets. */
export interface CanvasHostSlotLike {
  readonly slotId: number;
  readonly items: readonly { readonly relationshipId: number }[];
}

/** Host state change requested by a canvas -> host message. */
export type CanvasHostUpdate =
  | {
      readonly kind: "select";
      readonly slotId: number | null;
      readonly relationshipId: number | null;
      readonly clearNotice: boolean;
    }
  | { readonly kind: "hover"; readonly slotId: number | null }
  | {
      readonly kind: "drop-target";
      readonly target: CanvasTarget | null;
      readonly position: CanvasDropPosition | null;
      readonly index: number | null;
    }
  | {
      readonly kind: "drop";
      readonly target: CanvasTarget;
      readonly position: CanvasDropPosition | null;
      readonly index: number | null;
      readonly item: CanvasDragItem;
    }
  | {
      readonly kind: "inline-commit";
      readonly fieldName: string;
      readonly value: string;
      readonly kindHint: CanvasInlineFieldKind | null;
      /** Owning item id (snippet dependent) or null for the page owner. */
      readonly contentId: string | null;
    }
  | { readonly kind: "ignore" };

function findKnownSlot(
  slots: readonly CanvasHostSlotLike[],
  slotId: number,
): CanvasHostSlotLike | null {
  return slots.find((row) => row.slotId === slotId) ?? null;
}

function validRelationshipId(
  slot: CanvasHostSlotLike,
  relationshipId: number | null | undefined,
): number | null {
  if (
    relationshipId == null ||
    !slot.items.some((item) => item.relationshipId === relationshipId)
  ) {
    return null;
  }
  return relationshipId;
}

function resolveSelectTarget(
  target: CanvasTarget | null,
  slots: readonly CanvasHostSlotLike[],
): CanvasHostUpdate {
  if (target == null) {
    return {
      kind: "select",
      slotId: null,
      relationshipId: null,
      clearNotice: false,
    };
  }
  if (target.kind !== "slot") {
    return { kind: "ignore" };
  }
  const slot = findKnownSlot(slots, target.slotId);
  if (slot == null) {
    return { kind: "ignore" };
  }
  return {
    kind: "select",
    slotId: slot.slotId,
    relationshipId: validRelationshipId(slot, target.relationshipId),
    clearNotice: true,
  };
}

function resolveHoverTarget(
  target: CanvasTarget | null,
  slots: readonly CanvasHostSlotLike[],
): CanvasHostUpdate {
  if (target?.kind !== "slot") {
    return { kind: "hover", slotId: null };
  }
  const slot = findKnownSlot(slots, target.slotId);
  return { kind: "hover", slotId: slot?.slotId ?? null };
}

/**
 * Resolve a validated canvas -> host message against the loaded slots.
 * Select targets are accepted only for known slot ids; the relationship id
 * is kept only when it belongs to the slot. An explicit null select target
 * clears the selection (and notice); unknown or non-slot targets are
 * ignored. Hover always resolves to a slot id or null.
 */
export function resolveCanvasHostMessage(
  message: CanvasMessage,
  slots: readonly CanvasHostSlotLike[],
): CanvasHostUpdate {
  if (message.type === "canvas/select") {
    return resolveSelectTarget(message.payload.target, slots);
  }
  if (message.type === "canvas/hover") {
    return resolveHoverTarget(message.payload.target, slots);
  }
  if (message.type === "canvas/drop-target") {
    return {
      kind: "drop-target",
      target: message.payload.target,
      position: message.payload.position ?? null,
      index: message.payload.index ?? null,
    };
  }
  if (message.type === "canvas/drop") {
    return {
      kind: "drop",
      target: message.payload.target,
      position: message.payload.position ?? null,
      index: message.payload.index ?? null,
      item: message.payload.item,
    };
  }
  if (message.type === "canvas/inline-commit") {
    return {
      kind: "inline-commit",
      fieldName: message.payload.fieldName,
      value: message.payload.value,
      kindHint: message.payload.kind ?? null,
      contentId: message.payload.contentId?.trim() || null,
    };
  }
  return { kind: "ignore" };
}

/** Subscription inputs for host-side canvas selection/hover messages. */
export interface CanvasHostSubscription {
  readonly targetWindow: CanvasMessageEventTarget | null;
  readonly origin: string | null;
  readonly source: unknown;
  readonly slots: readonly CanvasHostSlotLike[];
  readonly onSelect: (
    slotId: number | null,
    relationshipId: number | null,
  ) => void;
  readonly onHover: (slotId: number | null) => void;
  readonly onDropTarget?: (
    target: CanvasTarget | null,
    position: CanvasDropPosition | null,
    index: number | null,
  ) => void;
  readonly onDrop?: (
    target: CanvasTarget,
    item: CanvasDragItem,
    position: CanvasDropPosition | null,
    index: number | null,
  ) => void;
  readonly onInlineCommit?: (
    fieldName: string,
    value: string,
    kind: CanvasInlineFieldKind | null,
    contentId: string | null,
  ) => void;
}

/**
 * Subscribe to exact-origin, iframe-source canvas selection/hover messages.
 * Returns a no-op unsubscribe when the window, origin, or preview source is
 * not available yet.
 */
export function subscribeCanvasHostSelection(
  options: CanvasHostSubscription,
): () => void {
  const { targetWindow, origin, source } = options;
  if (targetWindow == null || origin == null || source == null) {
    return () => {};
  }
  return subscribeCanvasMessages(targetWindow, {
    allowedOrigins: [origin],
    expectedSource: source,
    onMessage: (message) => {
      const update = resolveCanvasHostMessage(message, options.slots);
      if (update.kind === "select") {
        options.onSelect(update.slotId, update.relationshipId);
      } else if (update.kind === "hover") {
        options.onHover(update.slotId);
      } else if (update.kind === "drop-target") {
        options.onDropTarget?.(update.target, update.position, update.index);
      } else if (update.kind === "drop") {
        options.onDrop?.(
          update.target,
          update.item,
          update.position,
          update.index,
        );
      } else if (update.kind === "inline-commit") {
        options.onInlineCommit?.(
          update.fieldName,
          update.value,
          update.kindHint,
          update.contentId,
        );
      }
    },
  });
}
