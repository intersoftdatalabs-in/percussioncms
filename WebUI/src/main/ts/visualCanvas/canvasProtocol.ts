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
 * Typed, origin-checked {@code postMessage} protocol shared by the visual
 * canvas host chrome (Design page-template editor and Assembly page editor)
 * and the preview iframe that renders an assembled page or template layout
 * (Spec 998 T003 / #8962).
 *
 * <p>Every envelope carries {@link CANVAS_PROTOCOL_CHANNEL} and
 * {@link CANVAS_PROTOCOL_VERSION}; message types are prefixed {@code host/}
 * or {@code canvas/} and the envelope direction must match. Receivers must
 * validate the event origin against an exact allow-list (never {@code *} or
 * an opaque {@code null} origin) and validate the payload with
 * {@link parseCanvasMessage}. Outgoing posts require an explicit http(s)
 * {@code targetOrigin}.</p>
 */

import {
  isViewportPresetId,
  isValidViewportHeight,
  isValidViewportWidth,
  VIEWPORT_PRESETS,
  type ViewportPresetId,
} from "./viewportPresets";

export const CANVAS_PROTOCOL_CHANNEL = "percussion.visual-canvas";
export const CANVAS_PROTOCOL_VERSION = 1;

export type CanvasMessageDirection = "host->canvas" | "canvas->host";

/** Element inside the preview iframe that a canvas message refers to. */
export type CanvasTarget =
  | { readonly kind: "region"; readonly regionId: string }
  | {
      readonly kind: "widget";
      readonly regionId: string;
      readonly widgetId: string;
    }
  | {
      readonly kind: "slot";
      readonly slotId: number;
      readonly relationshipId?: number;
    }
  | { readonly kind: "field"; readonly fieldName: string };

export type CanvasDropPosition = "inside" | "before" | "after";

/** Item being dragged from the host chrome onto a canvas drop target. */
export type CanvasDragItem =
  | {
      readonly kind: "widget";
      readonly definitionId: string;
      readonly name?: string;
      readonly sourceRegionId?: string;
      readonly sourceWidgetId?: string;
    }
  | {
      readonly kind: "widget-move";
      readonly sourceRegionId: string;
      readonly sourceWidgetIndex: number;
    }
  | { readonly kind: "region"; readonly sourceRegionId: string }
  | {
      readonly kind: "asset";
      readonly path: string;
      readonly name?: string;
      /** Authoritative shared-asset content type from the drag payload, when known. */
      readonly type?: string;
      /** Server item id of the shared asset, when the drag payload carries one. */
      readonly assetId?: string;
    }
  | {
      readonly kind: "slot-item";
      readonly slotId: number;
      readonly relationshipId: number;
      readonly sourceSlotId?: number;
    };

/** Inline field value kinds matching the Assembly overlay field kinds. */
export type CanvasInlineFieldKind =
  | "text"
  | "longtext"
  | "html"
  | "link"
  | "number"
  | "date"
  | "datetime"
  | "keyword"
  | "yesno";

export interface CanvasSelectPayload {
  readonly target: CanvasTarget | null;
}

export interface CanvasHoverPayload {
  readonly target: CanvasTarget | null;
}

export interface CanvasDropTargetPayload {
  readonly target: CanvasTarget | null;
  readonly position?: CanvasDropPosition;
  readonly index?: number;
}

export interface CanvasDropPayload {
  readonly target: CanvasTarget;
  readonly position?: CanvasDropPosition;
  readonly index?: number;
  readonly item: CanvasDragItem;
}

export interface CanvasInlineCommitPayload {
  readonly fieldName: string;
  readonly value: string;
  readonly kind?: CanvasInlineFieldKind;
  /**
   * Owning item id from the painted node's {@code data-assembly-content-id}
   * (page owner for page fields, snippet dependent id for snippet fields).
   * Absent when the node carries no owner marker; the host then falls back
   * to the page item it is editing.
   */
  readonly contentId?: string;
}

export interface HostInlineAckPayload {
  readonly fieldName: string;
  readonly status: "saved" | "rejected";
  readonly message?: string;
  /** Owning item id the commit was applied to (mirrors the commit contentId). */
  readonly contentId?: string;
}

export interface HostViewportPayload {
  readonly presetId: ViewportPresetId;
  readonly width: number;
  readonly height?: number;
}

export interface HostToCanvasPayloadMap {
  "host/select": CanvasSelectPayload;
  "host/hover": CanvasHoverPayload;
  "host/viewport": HostViewportPayload;
  "host/inline-ack": HostInlineAckPayload;
}

export interface CanvasToHostPayloadMap {
  "canvas/select": CanvasSelectPayload;
  "canvas/hover": CanvasHoverPayload;
  "canvas/drop-target": CanvasDropTargetPayload;
  "canvas/drop": CanvasDropPayload;
  "canvas/inline-commit": CanvasInlineCommitPayload;
}

export type HostToCanvasMessageType = keyof HostToCanvasPayloadMap;
export type CanvasToHostMessageType = keyof CanvasToHostPayloadMap;
export type CanvasMessageType =
  | HostToCanvasMessageType
  | CanvasToHostMessageType;

export type CanvasPayloadFor<T extends CanvasMessageType> =
  T extends HostToCanvasMessageType
    ? HostToCanvasPayloadMap[T]
    : T extends CanvasToHostMessageType
      ? CanvasToHostPayloadMap[T]
      : never;

export interface CanvasMessageEnvelope<
  TType extends CanvasMessageType,
  TPayload,
> {
  readonly channel: typeof CANVAS_PROTOCOL_CHANNEL;
  readonly version: typeof CANVAS_PROTOCOL_VERSION;
  readonly direction: CanvasMessageDirection;
  readonly type: TType;
  readonly payload: TPayload;
  readonly requestId?: string;
}

export type HostToCanvasMessage<
  T extends HostToCanvasMessageType = HostToCanvasMessageType,
> = {
  [K in T]: CanvasMessageEnvelope<K, HostToCanvasPayloadMap[K]>;
}[T];

export type CanvasToHostMessage<
  T extends CanvasToHostMessageType = CanvasToHostMessageType,
> = {
  [K in T]: CanvasMessageEnvelope<K, CanvasToHostPayloadMap[K]>;
}[T];

export type CanvasMessage = HostToCanvasMessage | CanvasToHostMessage;

export type CanvasMessageFor<T extends CanvasMessageType> =
  T extends HostToCanvasMessageType
    ? CanvasMessageEnvelope<T, HostToCanvasPayloadMap[T]>
    : T extends CanvasToHostMessageType
      ? CanvasMessageEnvelope<T, CanvasToHostPayloadMap[T]>
      : never;

const HOST_TO_CANVAS_TYPES: readonly HostToCanvasMessageType[] = Object.freeze([
  "host/select",
  "host/hover",
  "host/viewport",
  "host/inline-ack",
]);

const CANVAS_TO_HOST_TYPES: readonly CanvasToHostMessageType[] = Object.freeze([
  "canvas/select",
  "canvas/hover",
  "canvas/drop-target",
  "canvas/drop",
  "canvas/inline-commit",
]);

const INLINE_FIELD_KINDS: readonly CanvasInlineFieldKind[] = Object.freeze([
  "text",
  "longtext",
  "html",
  "link",
  "number",
  "date",
  "datetime",
  "keyword",
  "yesno",
]);

const ENVELOPE_KEYS = [
  "channel",
  "version",
  "direction",
  "type",
  "payload",
  "requestId",
] as const;

const MAX_REQUEST_ID_LENGTH = 128;

function isCanvasMessageType(value: unknown): value is CanvasMessageType {
  return (
    typeof value === "string" &&
    ((HOST_TO_CANVAS_TYPES as readonly string[]).includes(value) ||
      (CANVAS_TO_HOST_TYPES as readonly string[]).includes(value))
  );
}

function directionForType(type: CanvasMessageType): CanvasMessageDirection {
  return (HOST_TO_CANVAS_TYPES as readonly string[]).includes(type)
    ? "host->canvas"
    : "canvas->host";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Object.prototype.toString.call(value) === "[object Object]";
}

function checkAllowedKeys(
  record: Record<string, unknown>,
  allowed: readonly string[],
  path: string,
): string | null {
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) {
      return `${path}.${key} is not a supported field`;
    }
  }
  return null;
}

function checkRequiredKeys(
  record: Record<string, unknown>,
  required: readonly string[],
  path: string,
): string | null {
  for (const key of required) {
    if (!Object.prototype.hasOwnProperty.call(record, key)) {
      return `${path}.${key} is required`;
    }
  }
  return null;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function validateRegionTarget(
  value: Record<string, unknown>,
  path: string,
): string | null {
  const err =
    checkAllowedKeys(value, ["kind", "regionId"], path) ??
    checkRequiredKeys(value, ["kind", "regionId"], path);
  if (err) {
    return err;
  }
  return isNonEmptyString(value.regionId)
    ? null
    : `${path}.regionId must be a non-empty string`;
}

function validateWidgetTarget(
  value: Record<string, unknown>,
  path: string,
): string | null {
  const err =
    checkAllowedKeys(value, ["kind", "regionId", "widgetId"], path) ??
    checkRequiredKeys(value, ["kind", "regionId", "widgetId"], path);
  if (err) {
    return err;
  }
  if (!isNonEmptyString(value.regionId)) {
    return `${path}.regionId must be a non-empty string`;
  }
  return isNonEmptyString(value.widgetId)
    ? null
    : `${path}.widgetId must be a non-empty string`;
}

function validateSlotTarget(
  value: Record<string, unknown>,
  path: string,
): string | null {
  const err =
    checkAllowedKeys(value, ["kind", "slotId", "relationshipId"], path) ??
    checkRequiredKeys(value, ["kind", "slotId"], path);
  if (err) {
    return err;
  }
  if (!isPositiveInteger(value.slotId)) {
    return `${path}.slotId must be a positive integer`;
  }
  if (
    value.relationshipId !== undefined &&
    !isPositiveInteger(value.relationshipId)
  ) {
    return `${path}.relationshipId must be a positive integer`;
  }
  return null;
}

function validateFieldTarget(
  value: Record<string, unknown>,
  path: string,
): string | null {
  const err =
    checkAllowedKeys(value, ["kind", "fieldName"], path) ??
    checkRequiredKeys(value, ["kind", "fieldName"], path);
  if (err) {
    return err;
  }
  return isNonEmptyString(value.fieldName)
    ? null
    : `${path}.fieldName must be a non-empty string`;
}

function validateTarget(value: unknown, path: string): string | null {
  if (!isRecord(value)) {
    return `${path} must be an object`;
  }
  switch (value.kind) {
    case "region":
      return validateRegionTarget(value, path);
    case "widget":
      return validateWidgetTarget(value, path);
    case "slot":
      return validateSlotTarget(value, path);
    case "field":
      return validateFieldTarget(value, path);
    default:
      return `${path}.kind must be one of region, widget, slot, field`;
  }
}

function validateNullableTarget(value: unknown, path: string): string | null {
  return value === null ? null : validateTarget(value, path);
}

function validateWidgetDragItem(
  value: Record<string, unknown>,
  path: string,
): string | null {
  const err =
    checkAllowedKeys(
      value,
      ["kind", "definitionId", "name", "sourceRegionId", "sourceWidgetId"],
      path,
    ) ?? checkRequiredKeys(value, ["kind", "definitionId"], path);
  if (err) {
    return err;
  }
  if (!isNonEmptyString(value.definitionId)) {
    return `${path}.definitionId must be a non-empty string`;
  }
  if (value.name !== undefined && typeof value.name !== "string") {
    return `${path}.name must be a string`;
  }
  if (
    value.sourceRegionId !== undefined &&
    !isNonEmptyString(value.sourceRegionId)
  ) {
    return `${path}.sourceRegionId must be a non-empty string`;
  }
  if (
    value.sourceWidgetId !== undefined &&
    !isNonEmptyString(value.sourceWidgetId)
  ) {
    return `${path}.sourceWidgetId must be a non-empty string`;
  }
  return null;
}

function validateRegionDragItem(
  value: Record<string, unknown>,
  path: string,
): string | null {
  const err =
    checkAllowedKeys(value, ["kind", "sourceRegionId"], path) ??
    checkRequiredKeys(value, ["kind", "sourceRegionId"], path);
  if (err) {
    return err;
  }
  return isNonEmptyString(value.sourceRegionId)
    ? null
    : `${path}.sourceRegionId must be a non-empty string`;
}

function validateWidgetMoveDragItem(
  value: Record<string, unknown>,
  path: string,
): string | null {
  const err =
    checkAllowedKeys(
      value,
      ["kind", "sourceRegionId", "sourceWidgetIndex"],
      path,
    ) ?? checkRequiredKeys(value, ["kind", "sourceRegionId", "sourceWidgetIndex"], path);
  if (err) {
    return err;
  }
  if (!isNonEmptyString(value.sourceRegionId)) {
    return `${path}.sourceRegionId must be a non-empty string`;
  }
  if (!isNonNegativeInteger(value.sourceWidgetIndex)) {
    return `${path}.sourceWidgetIndex must be a non-negative integer`;
  }
  return null;
}

function validateAssetDragItem(
  value: Record<string, unknown>,
  path: string,
): string | null {
  const err =
    checkAllowedKeys(value, ["kind", "path", "name", "type", "assetId"], path) ??
    checkRequiredKeys(value, ["kind", "path"], path);
  if (err) {
    return err;
  }
  if (!isNonEmptyString(value.path)) {
    return `${path}.path must be a non-empty string`;
  }
  if (value.name !== undefined && typeof value.name !== "string") {
    return `${path}.name must be a string`;
  }
  if (value.type !== undefined && !isNonEmptyString(value.type)) {
    return `${path}.type must be a non-empty string`;
  }
  if (value.assetId !== undefined && !isNonEmptyString(value.assetId)) {
    return `${path}.assetId must be a non-empty string`;
  }
  return null;
}

function validateSlotItemDrag(
  value: Record<string, unknown>,
  path: string,
): string | null {
  const err =
    checkAllowedKeys(
      value,
      ["kind", "slotId", "relationshipId", "sourceSlotId"],
      path,
    ) ?? checkRequiredKeys(value, ["kind", "slotId", "relationshipId"], path);
  if (err) {
    return err;
  }
  if (!isPositiveInteger(value.slotId)) {
    return `${path}.slotId must be a positive integer`;
  }
  if (!isPositiveInteger(value.relationshipId)) {
    return `${path}.relationshipId must be a positive integer`;
  }
  if (
    value.sourceSlotId !== undefined &&
    !isPositiveInteger(value.sourceSlotId)
  ) {
    return `${path}.sourceSlotId must be a positive integer`;
  }
  return null;
}

function validateDragItem(value: unknown, path: string): string | null {
  if (!isRecord(value)) {
    return `${path} must be an object`;
  }
  switch (value.kind) {
    case "widget":
      return validateWidgetDragItem(value, path);
    case "widget-move":
      return validateWidgetMoveDragItem(value, path);
    case "region":
      return validateRegionDragItem(value, path);
    case "asset":
      return validateAssetDragItem(value, path);
    case "slot-item":
      return validateSlotItemDrag(value, path);
    default:
      return `${path}.kind must be one of widget, widget-move, region, asset, slot-item`;
  }
}

function validateDropPositionAndIndex(
  payload: Record<string, unknown>,
  path: string,
): string | null {
  if (payload.position !== undefined) {
    if (
      payload.position !== "inside" &&
      payload.position !== "before" &&
      payload.position !== "after"
    ) {
      return `${path}.position must be inside, before, or after`;
    }
  }
  if (
    payload.index !== undefined &&
    !isNonNegativeInteger(payload.index)
  ) {
    return `${path}.index must be a non-negative integer`;
  }
  return null;
}

function validateSelectOrHoverPayload(
  payload: Record<string, unknown>,
): string | null {
  const err =
    checkAllowedKeys(payload, ["target"], "payload") ??
    checkRequiredKeys(payload, ["target"], "payload");
  if (err) {
    return err;
  }
  return validateNullableTarget(payload.target, "payload.target");
}

function validateDropTargetPayload(
  payload: Record<string, unknown>,
): string | null {
  const err =
    checkAllowedKeys(
      payload,
      ["target", "position", "index"],
      "payload",
    ) ?? checkRequiredKeys(payload, ["target"], "payload");
  if (err) {
    return err;
  }
  return (
    validateNullableTarget(payload.target, "payload.target") ??
    validateDropPositionAndIndex(payload, "payload")
  );
}

function validateDropPayload(
  payload: Record<string, unknown>,
): string | null {
  const err =
    checkAllowedKeys(
      payload,
      ["target", "position", "index", "item"],
      "payload",
    ) ?? checkRequiredKeys(payload, ["target", "item"], "payload");
  if (err) {
    return err;
  }
  if (payload.target === null) {
    return "payload.target must be a target";
  }
  return (
    validateTarget(payload.target, "payload.target") ??
    validateDropPositionAndIndex(payload, "payload") ??
    validateDragItem(payload.item, "payload.item")
  );
}

/**
 * True for a CMS item id carried as a positive-integer decimal string
 * (the {@code data-assembly-content-id} marker form). Anything else is
 * not a content id the host may persist against.
 */
function isContentIdString(value: unknown): boolean {
  if (typeof value !== "string") {
    return false;
  }
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) {
    return false;
  }
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed > 0;
}

function validateInlineCommitPayload(
  payload: Record<string, unknown>,
): string | null {
  const err =
    checkAllowedKeys(
      payload,
      ["fieldName", "value", "kind", "contentId"],
      "payload",
    ) ?? checkRequiredKeys(payload, ["fieldName", "value"], "payload");
  if (err) {
    return err;
  }
  if (!isNonEmptyString(payload.fieldName)) {
    return "payload.fieldName must be a non-empty string";
  }
  if (typeof payload.value !== "string") {
    return "payload.value must be a string";
  }
  if (
    payload.kind !== undefined &&
    (typeof payload.kind !== "string" ||
      !(INLINE_FIELD_KINDS as readonly string[]).includes(payload.kind))
  ) {
    return "payload.kind is not a supported inline field kind";
  }
  if (payload.contentId !== undefined && !isContentIdString(payload.contentId)) {
    return "payload.contentId must be a positive integer string";
  }
  return null;
}

function validateInlineAckPayload(
  payload: Record<string, unknown>,
): string | null {
  const err =
    checkAllowedKeys(
      payload,
      ["fieldName", "status", "message", "contentId"],
      "payload",
    ) ?? checkRequiredKeys(payload, ["fieldName", "status"], "payload");
  if (err) {
    return err;
  }
  if (!isNonEmptyString(payload.fieldName)) {
    return "payload.fieldName must be a non-empty string";
  }
  if (payload.status !== "saved" && payload.status !== "rejected") {
    return "payload.status must be saved or rejected";
  }
  if (payload.message !== undefined && typeof payload.message !== "string") {
    return "payload.message must be a string";
  }
  if (payload.contentId !== undefined && !isContentIdString(payload.contentId)) {
    return "payload.contentId must be a positive integer string";
  }
  return null;
}

function validateViewportPayload(
  payload: Record<string, unknown>,
): string | null {
  const err =
    checkAllowedKeys(payload, ["presetId", "width", "height"], "payload") ??
    checkRequiredKeys(payload, ["presetId", "width"], "payload");
  if (err) {
    return err;
  }
  if (!isViewportPresetId(payload.presetId)) {
    return "payload.presetId must be desktop, tablet, mobile, or custom";
  }
  if (!isValidViewportWidth(payload.width)) {
    return "payload.width must be an integer between 320 and 3840";
  }
  const presetId = payload.presetId;
  if (presetId !== "custom") {
    const preset = VIEWPORT_PRESETS[presetId];
    if (payload.width !== preset.width) {
      return `payload.width must be ${preset.width} for the ${presetId} preset`;
    }
    if (payload.height !== undefined && payload.height !== preset.height) {
      return `payload.height must be ${preset.height} for the ${presetId} preset`;
    }
    return null;
  }
  if (
    payload.height !== undefined &&
    !isValidViewportHeight(payload.height)
  ) {
    return "payload.height must be an integer between 200 and 5000";
  }
  return null;
}

function validatePayloadForType(
  type: CanvasMessageType,
  payload: unknown,
): string | null {
  if (!isRecord(payload)) {
    return "payload must be an object";
  }
  switch (type) {
    case "host/select":
    case "canvas/select":
    case "host/hover":
    case "canvas/hover":
      return validateSelectOrHoverPayload(payload);
    case "canvas/drop-target":
      return validateDropTargetPayload(payload);
    case "canvas/drop":
      return validateDropPayload(payload);
    case "canvas/inline-commit":
      return validateInlineCommitPayload(payload);
    case "host/inline-ack":
      return validateInlineAckPayload(payload);
    case "host/viewport":
      return validateViewportPayload(payload);
    default:
      return "unsupported message type";
  }
}

export type CanvasParseResult =
  | { readonly ok: true; readonly message: CanvasMessage }
  | { readonly ok: false; readonly reason: string };

/**
 * Validate an unknown value as a canvas protocol envelope and payload.
 * Returns a diagnostic reason for any shape, version, direction, or payload
 * mismatch so receivers can drop untrusted messages without guessing.
 */
export function parseCanvasMessage(raw: unknown): CanvasParseResult {
  if (!isRecord(raw)) {
    return { ok: false, reason: "message must be an object" };
  }
  const keyErr = checkAllowedKeys(raw, ENVELOPE_KEYS, "message");
  if (keyErr) {
    return { ok: false, reason: keyErr };
  }
  const reqErr = checkRequiredKeys(
    raw,
    ["channel", "version", "direction", "type", "payload"],
    "message",
  );
  if (reqErr) {
    return { ok: false, reason: reqErr };
  }
  if (raw.channel !== CANVAS_PROTOCOL_CHANNEL) {
    return { ok: false, reason: "unsupported channel" };
  }
  if (raw.version !== CANVAS_PROTOCOL_VERSION) {
    return { ok: false, reason: "unsupported protocol version" };
  }
  if (raw.direction !== "host->canvas" && raw.direction !== "canvas->host") {
    return {
      ok: false,
      reason: "direction must be host->canvas or canvas->host",
    };
  }
  if (!isCanvasMessageType(raw.type)) {
    return { ok: false, reason: "unsupported message type" };
  }
  if (raw.direction !== directionForType(raw.type)) {
    return {
      ok: false,
      reason: `direction does not match message type ${raw.type}`,
    };
  }
  if (raw.requestId !== undefined) {
    if (
      typeof raw.requestId !== "string" ||
      raw.requestId.trim().length === 0 ||
      raw.requestId.length > MAX_REQUEST_ID_LENGTH
    ) {
      return {
        ok: false,
        reason: "requestId must be a non-empty string of at most 128 characters",
      };
    }
  }
  const payloadErr = validatePayloadForType(raw.type, raw.payload);
  if (payloadErr) {
    return { ok: false, reason: payloadErr };
  }
  return { ok: true, message: raw as unknown as CanvasMessage };
}

/**
 * Build and validate an outgoing message envelope. Throws a {@link TypeError}
 * when the payload fails schema validation so a malformed message cannot be
 * posted by construction.
 */
export function createCanvasMessage<T extends CanvasMessageType>(
  type: T,
  payload: CanvasPayloadFor<T>,
  options?: { readonly requestId?: string },
): CanvasMessageFor<T> {
  if (!isCanvasMessageType(type)) {
    throw new TypeError(`Unsupported canvas message type: ${String(type)}`);
  }
  const envelope: Record<string, unknown> = {
    channel: CANVAS_PROTOCOL_CHANNEL,
    version: CANVAS_PROTOCOL_VERSION,
    direction: directionForType(type),
    type,
    payload,
  };
  if (options?.requestId !== undefined) {
    envelope.requestId = options.requestId;
  }
  const parsed = parseCanvasMessage(envelope);
  if (!parsed.ok) {
    throw new TypeError(
      `Invalid canvas message ${String(type)}: ${parsed.reason}`,
    );
  }
  return parsed.message as CanvasMessageFor<T>;
}

/**
 * Normalize an http(s) origin (or URL) to its serialized origin. Rejects
 * blank strings, wildcards, opaque {@code null} origins, and non-http(s)
 * schemes so a misconfigured allow-list cannot admit arbitrary senders.
 */
export function normalizeOrigin(origin: string): string | null {
  if (typeof origin !== "string") {
    return null;
  }
  const trimmed = origin.trim();
  if (!trimmed || trimmed === "*" || trimmed.toLowerCase() === "null") {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * True when {@code origin} normalizes to one of the explicit http(s)
 * origins in {@code allowedOrigins}. Wildcards and opaque origins are never
 * allowed.
 */
export function isAllowedCanvasOrigin(
  origin: string,
  allowedOrigins: readonly string[],
): boolean {
  const normalized = normalizeOrigin(origin);
  if (normalized == null) {
    return false;
  }
  for (const candidate of allowedOrigins) {
    if (normalizeOrigin(candidate) === normalized) {
      return true;
    }
  }
  return false;
}

export interface CanvasMessageEventLike {
  readonly origin: string;
  readonly source?: unknown;
  readonly data: unknown;
}

export interface CanvasEventValidationOptions {
  readonly allowedOrigins: readonly string[];
  /**
   * When defined, the message source must be this exact window (for example
   * {@code iframe.contentWindow}). Pass {@code undefined} to skip the source
   * check.
   */
  readonly expectedSource?: unknown;
}

export type CanvasEventValidationResult =
  | { readonly ok: true; readonly message: CanvasMessage }
  | {
      readonly ok: false;
      readonly reason:
        | "origin-not-allowed"
        | "unexpected-source"
        | "invalid-message";
      readonly detail: string;
    };

/**
 * Validate a received message event: exact origin allow-list first, optional
 * source-window binding second, then envelope and payload schema.
 */
export function validateCanvasMessageEvent(
  event: CanvasMessageEventLike,
  options: CanvasEventValidationOptions,
): CanvasEventValidationResult {
  if (!isAllowedCanvasOrigin(event.origin, options.allowedOrigins)) {
    return {
      ok: false,
      reason: "origin-not-allowed",
      detail: `origin ${String(event.origin)} is not allowed`,
    };
  }
  if (
    options.expectedSource !== undefined &&
    event.source !== options.expectedSource
  ) {
    return {
      ok: false,
      reason: "unexpected-source",
      detail: "message source does not match the expected window",
    };
  }
  const parsed = parseCanvasMessage(event.data);
  if (!parsed.ok) {
    return { ok: false, reason: "invalid-message", detail: parsed.reason };
  }
  return { ok: true, message: parsed.message };
}

export interface CanvasPostTarget {
  postMessage(message: unknown, targetOrigin: string): void;
}

/**
 * Post a validated canvas message to {@code target} with an explicit http(s)
 * origin. Throws for wildcard/opaque/invalid target origins and invalid
 * envelopes. Returns {@code false} when the target window is not available
 * (for example before the iframe mounts).
 */
export function postCanvasMessage(
  target: CanvasPostTarget | null | undefined,
  message: CanvasMessage,
  targetOrigin: string,
): boolean {
  const normalizedTarget = normalizeOrigin(targetOrigin);
  if (normalizedTarget == null) {
    throw new TypeError("targetOrigin must be an explicit http(s) origin");
  }
  const parsed = parseCanvasMessage(message);
  if (!parsed.ok) {
    throw new TypeError(`Invalid canvas message: ${parsed.reason}`);
  }
  if (target == null || typeof target.postMessage !== "function") {
    return false;
  }
  target.postMessage(message, normalizedTarget);
  return true;
}

export interface CanvasMessageEventTarget {
  addEventListener(
    type: "message",
    listener: (event: MessageEvent) => void,
  ): void;
  removeEventListener(
    type: "message",
    listener: (event: MessageEvent) => void,
  ): void;
}

export interface CanvasSubscribeOptions {
  readonly allowedOrigins: readonly string[];
  readonly expectedSource?: unknown;
  readonly onMessage: (message: CanvasMessage) => void;
  readonly onRejected?: (
    rejection: Extract<CanvasEventValidationResult, { ok: false }>,
  ) => void;
}

/**
 * Subscribe to canvas messages on {@code target} (a window or document).
 * Rejected events never reach {@code onMessage}; an optional
 * {@code onRejected} callback observes origin/source/schema failures.
 * Returns an unsubscribe function.
 */
export function subscribeCanvasMessages(
  target: CanvasMessageEventTarget,
  options: CanvasSubscribeOptions,
): () => void {
  const listener = (event: MessageEvent): void => {
    const result = validateCanvasMessageEvent(
      { origin: event.origin, source: event.source, data: event.data },
      {
        allowedOrigins: options.allowedOrigins,
        expectedSource: options.expectedSource,
      },
    );
    if (result.ok) {
      options.onMessage(result.message);
      return;
    }
    if (options.onRejected) {
      options.onRejected(result);
    }
  };
  target.addEventListener("message", listener);
  return () => target.removeEventListener("message", listener);
}
