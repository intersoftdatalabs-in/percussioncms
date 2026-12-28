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
 * Preview-side sender bridge for the typed, origin-checked visual canvas
 * protocol (Spec 998 #9322, sender side of #8962 / #9069).
 *
 * <p>The host chrome subscribes to {@code canvas/select} and
 * {@code canvas/hover} (see {@code canvasProtocol.ts}); this module injects
 * the matching sender script inside the same-origin preview iframe documents
 * (Assembly server-rendered preview and the Page Template Designer
 * {@code srcDoc} sketch). The script is a plain, self-contained browser
 * function so it can run inside the preview realm: messages must originate
 * from the iframe window for the host source-window check to pass.</p>
 *
 * <p>Safety contract:</p>
 * <ul>
 *   <li>Every post targets an exact normalized http(s) origin — never
 *       {@code *}, {@code null}, blank, or non-http(s). A missing or invalid
 *       origin fails closed (nothing is injected/posted).</li>
 *   <li>The script so the preview document and its parent are same-origin
 *       (a cross-origin frame throws on access and aborts) and the parent
 *       origin matches the configured host origin.</li>
 *   <li>Listeners are attached once; installing again disposes the previous
 *       bridge first, and {@code dispose()} removes every listener.</li>
 *   <li>Only DOM annotations are read: widget ({@code data-widget-id} inside
 *       {@code data-region-id}), region ({@code data-region-id}), explicit
 *       assembly slot markers ({@code data-assembly-slot-id} /
 *       {@code data-assembly-relationship-id}), and classic
 *       {@code PsAaSnippet} / {@code PsAaSlot} PSAAObjectId ids.</li>
 * </ul>
 */

import {
  CANVAS_PROTOCOL_CHANNEL,
  CANVAS_PROTOCOL_VERSION,
  normalizeOrigin,
} from "./canvasProtocol";

/** Global handle key the injected bridge stores on the frame window. */
export const CANVAS_SENDER_BRIDGE_GLOBAL = "__percCanvasSenderBridge";

/** Selector marking an injected sender-bridge script element. */
export const CANVAS_SENDER_BRIDGE_SCRIPT_SELECTOR =
  "script[data-perc-canvas-sender-bridge]";

/**
 * Minimal slot catalog context mirrored into the preview bridge so classic
 * {@code .PsAaSlot} markers without a numeric PSAAObjectId can still resolve
 * their {@code psAaLabel} against loaded slot names/labels (#9322).
 */
export interface CanvasSenderBridgeSlotItemHint {
  readonly relationshipId: number;
  readonly dependentId?: number;
}

export interface CanvasSenderBridgeSlotHint {
  readonly slotId: number;
  readonly name?: string;
  readonly label?: string;
  readonly items?: readonly CanvasSenderBridgeSlotItemHint[];
}

interface NormalizedSlotItemHint {
  readonly relationshipId: number;
  readonly dependentId?: number;
}

interface NormalizedSlotHint {
  readonly slotId: number;
  readonly name: string;
  readonly label: string;
  readonly items: readonly NormalizedSlotItemHint[];
}

function normalizeSlotHints(
  slots?: readonly CanvasSenderBridgeSlotHint[],
): NormalizedSlotHint[] {
  return (slots ?? [])
    .map((slot) => ({
      slotId:
        Number.isInteger(slot.slotId) && slot.slotId > 0 ? slot.slotId : 0,
      name: typeof slot.name === "string" ? slot.name.trim() : "",
      label: typeof slot.label === "string" ? slot.label.trim() : "",
      items: (slot.items ?? [])
        .map((item) => ({
          relationshipId:
            Number.isInteger(item.relationshipId) && item.relationshipId > 0
              ? item.relationshipId
              : 0,
          ...(Number.isInteger(item.dependentId) &&
          (item.dependentId ?? 0) > 0
            ? { dependentId: item.dependentId }
            : {}),
        }))
        .filter((item) => item.relationshipId > 0),
    }))
    .filter((slot) => slot.slotId > 0);
}

/**
 * Normalize the configured host origin, or return {@code null} for wildcard,
 * opaque, blank, and non-http(s) values (fail closed).
 */
export function resolveCanvasSenderBridgeTargetOrigin(
  targetOrigin: string,
): string | null {
  return normalizeOrigin(targetOrigin);
}

/**
 * Build the self-contained bridge script injected into a same-origin preview
 * document. Returns {@code null} for an invalid/wildcard target origin so no
 * unsafe emitter can ever be produced.
 */
export function buildCanvasSenderBridgeScript(
  targetOrigin: string,
  slots?: readonly CanvasSenderBridgeSlotHint[],
): string | null {
  const normalizedTarget = normalizeOrigin(targetOrigin);
  if (normalizedTarget == null) {
    return null;
  }
  const configJson = JSON.stringify({
    channel: CANVAS_PROTOCOL_CHANNEL,
    version: CANVAS_PROTOCOL_VERSION,
    targetOrigin: normalizedTarget,
    slots: normalizeSlotHints(slots),
  }).replace(/</g, "\\u003c");
  return `(function () {
  "use strict";
  var GLOBAL_KEY = ${JSON.stringify(CANVAS_SENDER_BRIDGE_GLOBAL)};
  var config = ${configJson};

  function normalizeOrigin(value) {
    if (typeof value !== "string") return null;
    var trimmed = value.trim();
    if (!trimmed || trimmed === "*" || trimmed.toLowerCase() === "null") return null;
    if (!/^https?:\\/\\/[^\\/?#\\s]+$/i.test(trimmed)) return null;
    try {
      var parsed = new URL(trimmed);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
      return parsed.origin;
    } catch (e) {
      return null;
    }
  }

  if (typeof window === "undefined" || !window) return;
  if (normalizeOrigin(config.targetOrigin) !== config.targetOrigin) return;
  var host = window.parent;
  if (host == null || host === window) return;
  var hostOrigin = null;
  try {
    hostOrigin = normalizeOrigin(host.location && host.location.origin);
    /* Reading the parent document throws for cross-origin frames. */
    void host.document;
  } catch (e) {
    return;
  }
  if (hostOrigin == null || hostOrigin !== config.targetOrigin) return;
  if (typeof host.postMessage !== "function") return;
  var doc = window.document;
  if (!doc || typeof doc.addEventListener !== "function") return;

  var existing = window[GLOBAL_KEY];
  if (existing && typeof existing.dispose === "function") {
    // mkd-code-review[patterns.hard_gate]: adjudicated intentional tests.empty-catch (issue #9322; precedent #8957) — stale bridge teardown is best-effort; a failed dispose must not block reinstall or log console errors.
    try { existing.dispose(); } catch (e) {}
  }

  var listeners = [];
  var lastHoverKey = "";
  var lastInlineKeys = {};
  var inlineFocusValues = {};
  var lastDropTargetKey = "";
  var handle = null;

  function listen(target, type, handler, capture) {
    if (!target || typeof target.addEventListener !== "function") return;
    target.addEventListener(type, handler, capture === true);
    listeners.push([target, type, handler, capture === true]);
  }

  function dispose() {
    if (lastHoverKey !== "") {
      lastHoverKey = "";
      post("canvas/hover", { target: null });
    }
    lastDropTargetKey = "";
    removeInlineAck();
    while (listeners.length > 0) {
      var entry = listeners.pop();
      // mkd-code-review[patterns.hard_gate]: adjudicated intentional tests.empty-catch (issue #9322; precedent #8957) — listener teardown is best-effort during iframe document unload/dispose; each listener removal is independent.
      try { entry[0].removeEventListener(entry[1], entry[2], entry[3]); } catch (e) {}
    }
    if (handle != null && window[GLOBAL_KEY] === handle) {
      try { delete window[GLOBAL_KEY]; } catch (e) { window[GLOBAL_KEY] = undefined; }
    }
  }

  function positiveInt(value) {
    if (value == null) return null;
    var text = String(value).trim();
    if (text === "") return null;
    var n = Number(text);
    if (!isFinite(n) || Math.floor(n) !== n || n <= 0) return null;
    return n;
  }

  function attr(el, name) {
    if (!el || typeof el.getAttribute !== "function") return "";
    var value = el.getAttribute(name);
    return value == null ? "" : String(value).trim();
  }

  function asElement(node) {
    if (!node) return null;
    if (node.nodeType === 1) return node;
    var current = node.parentElement || node.parentNode || null;
    while (current) {
      if (current.nodeType === 1) return current;
      current = current.parentNode || null;
    }
    return null;
  }

  function closest(el, selector) {
    if (!el) return null;
    if (typeof el.closest === "function") {
      try { return el.closest(selector); } catch (e) { return null; }
    }
    var current = el;
    while (current) {
      if (typeof current.matches === "function") {
        // mkd-code-review[patterns.hard_gate]: adjudicated intentional tests.empty-catch (issue #9322; precedent #8957) — selector is a fixed constant; an unsupported/legacy matches() call simply continues the ancestor walk.
        try { if (current.matches(selector)) return current; } catch (e) {}
      }
      current = current.parentElement || null;
    }
    return null;
  }

  function decodeAaObjectId(raw) {
    return String(raw == null ? "" : raw)
      .replace(/&quot;/gi, '"')
      .replace(/&#34;/g, '"')
      .replace(/&amp;/gi, '&')
      .trim();
  }

  function parseAaSlotTarget(raw) {
    var text = decodeAaObjectId(raw);
    if (text.charAt(0) !== "[") return null;
    try {
      var parsed = JSON.parse(text);
      if (!parsed || typeof parsed.length !== "number" || parsed.length <= 10) return null;
      return {
        slotId: positiveInt(parsed[9]),
        relationshipId: positiveInt(parsed[10]),
        dependentId: positiveInt(parsed[1])
      };
    } catch (e) {
      return null;
    }
  }

  function slotHintById(slotId) {
    if (slotId == null) return null;
    var slots = config.slots || [];
    for (var i = 0; i < slots.length; i++) {
      if (slots[i].slotId === slotId) return slots[i];
    }
    return null;
  }

  function slotHintByRelationshipId(relationshipId) {
    if (relationshipId == null) return null;
    var slots = config.slots || [];
    for (var i = 0; i < slots.length; i++) {
      var items = slots[i].items || [];
      for (var j = 0; j < items.length; j++) {
        if (items[j].relationshipId === relationshipId) return slots[i];
      }
    }
    return null;
  }

  function resolveSlotHintTarget(slotId, relationshipId, dependentId) {
    if (slotId == null) return null;
    var hint = slotHintById(slotId);
    if (!hint) {
      var rawTarget = { kind: "slot", slotId: slotId };
      if (relationshipId != null) rawTarget.relationshipId = relationshipId;
      return rawTarget;
    }
    var items = hint.items || [];
    if (relationshipId != null) {
      for (var i = 0; i < items.length; i++) {
        if (items[i].relationshipId === relationshipId) {
          return {
            kind: "slot",
            slotId: hint.slotId,
            relationshipId: relationshipId
          };
        }
      }
    }
    if (dependentId != null) {
      for (var j = 0; j < items.length; j++) {
        if (items[j].dependentId === dependentId) {
          return {
            kind: "slot",
            slotId: hint.slotId,
            relationshipId: items[j].relationshipId
          };
        }
      }
    }
    return { kind: "slot", slotId: hint.slotId };
  }

  function slotHintByLabel(label) {
    if (!label) return null;
    var slots = config.slots || [];
    for (var i = 0; i < slots.length; i++) {
      var row = slots[i];
      if ((row.label && row.label === label) || (row.name && row.name === label)) {
        return row;
      }
    }
    return null;
  }

  function resolveTarget(node) {
    var el = asElement(node);
    if (!el) return null;
    var widgetEl = closest(el, "[data-widget-id]");
    if (widgetEl) {
      var widgetId = attr(widgetEl, "data-widget-id");
      var widgetRegionEl = closest(widgetEl, "[data-region-id]");
      var widgetRegionId = attr(widgetRegionEl, "data-region-id");
      if (widgetId && widgetRegionId) {
        return { kind: "widget", regionId: widgetRegionId, widgetId: widgetId };
      }
    }
    var explicitSlotEl = closest(el, "[data-assembly-slot-id]");
    if (explicitSlotEl) {
      var slotId = positiveInt(attr(explicitSlotEl, "data-assembly-slot-id"));
      if (slotId != null) {
        return resolveSlotHintTarget(
          slotId,
          positiveInt(attr(explicitSlotEl, "data-assembly-relationship-id")),
          positiveInt(attr(explicitSlotEl, "data-assembly-dependent-id"))
        );
      }
    }
    var snippetEl = closest(el, ".PsAaSnippet");
    if (snippetEl) {
      var snippetMarker = parseAaSlotTarget(attr(snippetEl, "id"));
      if (snippetMarker) {
        var snippetHint =
          slotHintById(snippetMarker.slotId) ||
          slotHintByRelationshipId(snippetMarker.relationshipId);
        if (snippetHint) {
          return resolveSlotHintTarget(
            snippetHint.slotId,
            snippetMarker.relationshipId,
            snippetMarker.dependentId
          );
        }
        if (snippetMarker.slotId != null) {
          return resolveSlotHintTarget(
            snippetMarker.slotId,
            snippetMarker.relationshipId,
            snippetMarker.dependentId
          );
        }
      }
    }
    var slotEl = closest(el, ".PsAaSlot");
    if (slotEl) {
      var classicSlotMarker = parseAaSlotTarget(attr(slotEl, "id"));
      if (
        classicSlotMarker &&
        classicSlotMarker.slotId != null &&
        slotHintById(classicSlotMarker.slotId)
      ) {
        return { kind: "slot", slotId: classicSlotMarker.slotId };
      }
      var classicLabel = (
        attr(slotEl, "psaalabel") ||
        attr(slotEl, "psAaLabel") ||
        ""
      ).trim();
      var byLabel = slotHintByLabel(classicLabel);
      if (byLabel) return { kind: "slot", slotId: byLabel.slotId };
      if (classicSlotMarker && classicSlotMarker.slotId != null) {
        return { kind: "slot", slotId: classicSlotMarker.slotId };
      }
    }
    var regionEl = closest(el, "[data-region-id]");
    if (regionEl) {
      var regionId = attr(regionEl, "data-region-id");
      if (regionId) return { kind: "region", regionId: regionId };
    }
    return null;
  }

  function isFormValueElement(el) {
    return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT";
  }

  function inlineKindFor(el) {
    var kind = attr(el, "data-assembly-value");
    if (
      kind === "text" ||
      kind === "longtext" ||
      kind === "html" ||
      kind === "link" ||
      kind === "number" ||
      kind === "date" ||
      kind === "datetime" ||
      kind === "keyword" ||
      kind === "yesno"
    ) {
      return kind;
    }
    return null;
  }

  function resolveInlineField(node) {
    var el = asElement(node);
    if (!el) return null;
    var fieldEl = closest(
      el,
      "[data-assembly-field],[data-perc-field],[data-field-name],[data-field]"
    );
    if (!fieldEl) return null;
    var fieldName =
      attr(fieldEl, "data-assembly-field") ||
      attr(fieldEl, "data-perc-field") ||
      attr(fieldEl, "data-field-name") ||
      attr(fieldEl, "data-field");
    if (!fieldName) return null;
    return { el: fieldEl, fieldName: fieldName };
  }

  function readInlineFieldValue(fieldEl) {
    if (isFormValueElement(fieldEl)) {
      return String(fieldEl.value == null ? "" : fieldEl.value);
    }
    var kind = attr(fieldEl, "data-assembly-value");
    if (kind === "html") {
      return String(fieldEl.innerHTML == null ? "" : fieldEl.innerHTML).trim();
    }
    return String(fieldEl.textContent == null ? "" : fieldEl.textContent).trim();
  }

  function postInlineCommit(fieldName, value, kind) {
    var payload = { fieldName: fieldName, value: value };
    if (kind != null) payload.kind = kind;
    post("canvas/inline-commit", payload);
  }

  function commitInline(event, checkFocusBaseline) {
    var resolved = resolveInlineField(event ? event.target : null);
    if (!resolved) return;
    var value = readInlineFieldValue(resolved.el);
    if (
      checkFocusBaseline &&
      inlineFocusValues[resolved.fieldName] !== undefined &&
      inlineFocusValues[resolved.fieldName] === value
    ) {
      return;
    }
    if (lastInlineKeys[resolved.fieldName] === value) return;
    lastInlineKeys[resolved.fieldName] = value;
    postInlineCommit(resolved.fieldName, value, inlineKindFor(resolved.el));
  }

  function onFieldFocusIn(event) {
    var resolved = resolveInlineField(event ? event.target : null);
    if (!resolved) return;
    if (inlineFocusValues[resolved.fieldName] === undefined) {
      inlineFocusValues[resolved.fieldName] = readInlineFieldValue(resolved.el);
    }
  }

  function onFieldChange(event) {
    commitInline(event, false);
  }

  function onFieldFocusOut(event) {
    commitInline(event, true);
  }

  function readDragData(event, mime) {
    try {
      var dt = event ? event.dataTransfer : null;
      if (!dt || typeof dt.getData !== "function") return "";
      return dt.getData(mime) || "";
    } catch (e) {
      return "";
    }
  }

  function dragMimeTypes(event) {
    try {
      var dt = event ? event.dataTransfer : null;
      if (!dt || !dt.types) return [];
      var out = [];
      for (var i = 0; i < dt.types.length; i++) out.push(String(dt.types[i]));
      return out;
    } catch (e) {
      return [];
    }
  }

  function resolveDragItem(event) {
    var types = dragMimeTypes(event);
    if (types.indexOf("application/x-perc-canvas-drag") >= 0) {
      var raw = readDragData(event, "application/x-perc-canvas-drag");
      if (!raw) return null;
      try {
        var parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object" || typeof parsed.kind !== "string") {
          return null;
        }
        return parsed;
      } catch (e) {
        return null;
      }
    }
    if (types.indexOf("application/x-perc-shared-asset") >= 0) {
      var rawAsset = readDragData(event, "application/x-perc-shared-asset");
      if (!rawAsset) return null;
      try {
        var asset = JSON.parse(rawAsset);
        if (!asset || typeof asset !== "object") return null;
        var assetPath = String(asset.assetPath || "").trim();
        if (!assetPath) return null;
        var assetName = String(asset.name || "").trim();
        var item = { kind: "asset", path: assetPath.replace(/\\\\/g, "/").replace(/^\\/+/, "") };
        if (assetName) item.name = assetName;
        return item;
      } catch (e) {
        return null;
      }
    }
    return null;
  }

  function dropPositionFor(target, event) {
    if (!target) return null;
    if (target.kind === "widget") {
      var widgetEl = event && event.target
        ? closest(asElement(event.target), "[data-widget-id]")
        : null;
      if (
        widgetEl &&
        typeof widgetEl.getBoundingClientRect === "function" &&
        event &&
        typeof event.clientY === "number"
      ) {
        try {
          var rect = widgetEl.getBoundingClientRect();
          if (rect && rect.height > 0) {
            return event.clientY < rect.top + rect.height / 2 ? "before" : "after";
          }
        } catch (e) {
          return "inside";
        }
      }
      return "inside";
    }
    return "inside";
  }

  function postDropTarget(target, position) {
    var payload = { target: target };
    if (target != null && position != null) payload.position = position;
    var key = targetKey(payload);
    if (key === lastDropTargetKey) return;
    lastDropTargetKey = key;
    post("canvas/drop-target", payload);
  }

  function onDragOver(event) {
    var target = resolveTarget(event ? event.target : null);
    if (target == null) {
      postDropTarget(null, null);
      return;
    }
    if (event && typeof event.preventDefault === "function") event.preventDefault();
    postDropTarget(target, dropPositionFor(target, event));
  }

  function onDragLeave(event) {
    if (event && event.relatedTarget) return;
    postDropTarget(null, null);
  }

  function onDrop(event) {
    var target = resolveTarget(event ? event.target : null);
    if (target == null) {
      postDropTarget(null, null);
      return;
    }
    var item = resolveDragItem(event);
    if (item == null) {
      postDropTarget(null, null);
      return;
    }
    if (event && typeof event.preventDefault === "function") event.preventDefault();
    postDropTarget(null, null);
    post("canvas/drop", {
      target: target,
      position: dropPositionFor(target, event),
      item: item
    });
  }

  function removeInlineAck() {
    var doc = window.document;
    if (!doc || typeof doc.querySelector !== "function") return;
    var existing = doc.querySelector("[data-perc-inline-ack]");
    if (existing && existing.parentNode) {
      try {
        existing.parentNode.removeChild(existing);
      } catch (e) {
        return;
      }
    }
  }

  function showInlineAck(payload) {
    var doc = window.document;
    if (!doc || typeof doc.createElement !== "function") return;
    removeInlineAck();
    var node = doc.createElement("div");
    node.setAttribute("data-perc-inline-ack", payload.status);
    node.setAttribute("data-testid", "assembly-inline-ack");
    node.setAttribute("role", payload.status === "rejected" ? "alert" : "status");
    var color = payload.status === "saved" ? "#166534" : "#b91c1c";
    node.setAttribute(
      "style",
      "position:fixed;right:12px;bottom:12px;z-index:2147483647;padding:6px 10px;" +
        "border-radius:4px;font:12px/1.4 sans-serif;color:#fff;background:" +
        color +
        ";box-shadow:0 1px 4px rgba(0,0,0,0.3);"
    );
    node.textContent = payload.message || payload.fieldName + ": " + payload.status;
    var mount = doc.body || doc.documentElement;
    if (mount && typeof mount.appendChild === "function") {
      try {
        mount.appendChild(node);
      } catch (e) {
        return;
      }
    }
  }

  function onHostMessage(event) {
    if (!event) return;
    if (event.origin !== config.targetOrigin) return;
    if (event.source !== host) return;
    var data = event.data;
    if (!data || typeof data !== "object") return;
    if (data.channel !== config.channel || data.version !== config.version) return;
    if (data.direction !== "host->canvas") return;
    if (data.type !== "host/inline-ack") return;
    var payload = data.payload;
    if (!payload || typeof payload !== "object") return;
    if (typeof payload.fieldName !== "string" || !payload.fieldName) return;
    if (payload.status !== "saved" && payload.status !== "rejected") return;
    if (payload.message !== undefined && typeof payload.message !== "string") return;
    showInlineAck(payload);
  }

  function post(type, payload) {
    var envelope = {
      channel: config.channel,
      version: config.version,
      direction: "canvas->host",
      type: type,
      payload: payload
    };
    // mkd-code-review[patterns.hard_gate]: adjudicated intentional tests.empty-catch (issue #9322; precedent #8957) — target origin is validated http(s) (never *); a vanished/detached parent window must not throw a console error from an input listener.
    try { host.postMessage(envelope, config.targetOrigin); } catch (e) {}
  }

  function targetKey(target) {
    return target == null ? "" : JSON.stringify(target);
  }

  function postHover(target) {
    var key = targetKey(target);
    if (key === lastHoverKey) return;
    lastHoverKey = key;
    post("canvas/hover", { target: target });
  }

  function onClick(event) {
    var target = resolveTarget(event ? event.target : null);
    if (target == null) return;
    post("canvas/select", { target: target });
  }

  function onMouseOver(event) {
    postHover(resolveTarget(event ? event.target : null));
  }

  function onMouseOut(event) {
    var related = event ? event.relatedTarget : null;
    if (related && resolveTarget(related)) return;
    postHover(null);
  }

  function onMouseLeave() {
    postHover(null);
  }

  handle = { version: 1, targetOrigin: config.targetOrigin, dispose: dispose };
  window[GLOBAL_KEY] = handle;
  listen(doc, "click", onClick, true);
  listen(doc, "mouseover", onMouseOver, true);
  listen(doc, "mouseout", onMouseOut, true);
  listen(doc, "change", onFieldChange, true);
  listen(doc, "focusin", onFieldFocusIn, true);
  listen(doc, "focusout", onFieldFocusOut, true);
  listen(doc, "dragenter", onDragOver, true);
  listen(doc, "dragover", onDragOver, true);
  listen(doc, "dragleave", onDragLeave, true);
  listen(doc, "drop", onDrop, true);
  listen(window, "message", onHostMessage, false);
  if (doc.documentElement) {
    listen(doc.documentElement, "mouseleave", onMouseLeave, false);
  }
})();`;
}

/**
 * Inject the sender bridge into a same-origin preview document. Re-injecting
 * with the same origin + slot hints is idempotent (one script element); a
 * changed slot catalog replaces the script so the new config takes effect and
 * disposes the previous listeners. Fails closed (returns {@code false}) when
 * the target origin is invalid, the document has no live same-origin browsing
 * context, the frame origin differs from the host origin, or the parent
 * document is inaccessible.
 */
export function injectCanvasSenderBridge(
  doc: Document | null | undefined,
  targetOrigin: string,
  slots?: readonly CanvasSenderBridgeSlotHint[],
): boolean {
  const normalizedTarget = normalizeOrigin(targetOrigin);
  if (normalizedTarget == null || doc == null) return false;
  const view = doc.defaultView;
  if (view == null || view.parent == null || view.parent === view) {
    return false;
  }
  let frameOrigin: string | null = null;
  try {
    frameOrigin = normalizeOrigin(view.location?.origin ?? "");
    /* Same-origin contexts can read the parent document; cross-origin throws. */
    void view.parent.document;
  } catch {
    return false;
  }
  if (frameOrigin !== normalizedTarget) return false;
  const slotsSignature = JSON.stringify(normalizeSlotHints(slots));
  const existing = doc.querySelector(CANVAS_SENDER_BRIDGE_SCRIPT_SELECTOR);
  if (existing != null) {
    if (
      (existing.getAttribute("data-perc-canvas-slots") ?? "[]") ===
      slotsSignature
    ) {
      return true;
    }
    existing.remove();
  }
  const scriptSource = buildCanvasSenderBridgeScript(normalizedTarget, slots);
  if (scriptSource == null) return false;
  try {
    const script = doc.createElement("script");
    script.setAttribute("data-perc-canvas-sender-bridge", normalizedTarget);
    script.setAttribute("data-perc-canvas-slots", slotsSignature);
    script.textContent = scriptSource;
    const mount = doc.head ?? doc.documentElement;
    if (mount == null) return false;
    mount.appendChild(script);
    return true;
  } catch {
    return false;
  }
}
