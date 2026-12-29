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
 *       {@code PsAaSnippet} / {@code PsAaSlot} PSAAObjectId ids, and the
 *       per-hit {@code data-assembly-content-id} owner on painted inline
 *       field nodes (snippet fields commit to their snippet item).</li>
 *   <li>Host-to-canvas envelopes ({@code host/select}, {@code host/hover},
 *       {@code host/viewport}, {@code host/inline-ack}) are validated with
 *       the same strict origin/source/channel checks (#9487): selection and
 *       hover mirror onto the annotated node with
 *       {@code data-perc-canvas-selected} / {@code data-perc-canvas-hovered}
 *       attributes plus matching CSS classes (and an injected highlight
 *       stylesheet), never clobbering each other; the viewport preset lands
 *       on {@code document.documentElement} as {@code data-perc-viewport-*}
 *       dataset attributes and {@code --perc-viewport-*} CSS custom
 *       properties. Malformed or untrusted envelopes are ignored, and
 *       {@code dispose()} removes every highlight, viewport marker, and
 *       listener the bridge installed.</li>
 * </ul>
 */

import {
  CANVAS_PROTOCOL_CHANNEL,
  CANVAS_PROTOCOL_VERSION,
  normalizeOrigin,
} from "./canvasProtocol";
import { VIEWPORT_PRESETS } from "./viewportPresets";

/** Global handle key the injected bridge stores on the frame window. */
export const CANVAS_SENDER_BRIDGE_GLOBAL = "__percCanvasSenderBridge";

/**
 * Attribute + CSS class the bridge stamps on the annotated node matching a
 * validated {@code host/select} envelope (#9487). A {@code null} target
 * clears the previous stamp instead.
 */
export const CANVAS_HOST_SELECTED_ATTRIBUTE = "data-perc-canvas-selected";
export const CANVAS_HOST_SELECTED_CLASS = "perc-canvas-selected";

/**
 * Attribute + CSS class mirroring a validated {@code host/hover} envelope
 * (#9487). Independent of the selection stamp: hover never clears or
 * replaces the selected node.
 */
export const CANVAS_HOST_HOVERED_ATTRIBUTE = "data-perc-canvas-hovered";
export const CANVAS_HOST_HOVERED_CLASS = "perc-canvas-hovered";

/** Attribute marking the bridge-injected highlight stylesheet element. */
export const CANVAS_HOST_HIGHLIGHT_STYLE_ATTRIBUTE =
  "data-perc-canvas-host-highlight";

/**
 * {@code document.documentElement} dataset attributes + CSS custom
 * properties carrying the latest validated {@code host/viewport} envelope
 * (#9487), so preview documents can react to the host viewport preset.
 */
export const CANVAS_HOST_VIEWPORT_PRESET_ATTRIBUTE =
  "data-perc-viewport-preset";
export const CANVAS_HOST_VIEWPORT_WIDTH_ATTRIBUTE = "data-perc-viewport-width";
export const CANVAS_HOST_VIEWPORT_HEIGHT_ATTRIBUTE =
  "data-perc-viewport-height";
export const CANVAS_HOST_VIEWPORT_WIDTH_PROPERTY = "--perc-viewport-width";
export const CANVAS_HOST_VIEWPORT_HEIGHT_PROPERTY = "--perc-viewport-height";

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
    viewportPresets: {
      desktop: VIEWPORT_PRESETS.desktop,
      tablet: VIEWPORT_PRESETS.tablet,
      mobile: VIEWPORT_PRESETS.mobile,
      custom: { id: "custom", width: 0 },
    },
  }).replace(/</g, "\\u003c");
  return `(function () {
  "use strict";
  var GLOBAL_KEY = ${JSON.stringify(CANVAS_SENDER_BRIDGE_GLOBAL)};
  var SELECTED_ATTR = ${JSON.stringify(CANVAS_HOST_SELECTED_ATTRIBUTE)};
  var SELECTED_CLASS = ${JSON.stringify(CANVAS_HOST_SELECTED_CLASS)};
  var HOVERED_ATTR = ${JSON.stringify(CANVAS_HOST_HOVERED_ATTRIBUTE)};
  var HOVERED_CLASS = ${JSON.stringify(CANVAS_HOST_HOVERED_CLASS)};
  var HIGHLIGHT_STYLE_ATTR = ${JSON.stringify(CANVAS_HOST_HIGHLIGHT_STYLE_ATTRIBUTE)};
  var VIEWPORT_PRESET_ATTR = ${JSON.stringify(CANVAS_HOST_VIEWPORT_PRESET_ATTRIBUTE)};
  var VIEWPORT_WIDTH_ATTR = ${JSON.stringify(CANVAS_HOST_VIEWPORT_WIDTH_ATTRIBUTE)};
  var VIEWPORT_HEIGHT_ATTR = ${JSON.stringify(CANVAS_HOST_VIEWPORT_HEIGHT_ATTRIBUTE)};
  var VIEWPORT_WIDTH_PROP = ${JSON.stringify(CANVAS_HOST_VIEWPORT_WIDTH_PROPERTY)};
  var VIEWPORT_HEIGHT_PROP = ${JSON.stringify(CANVAS_HOST_VIEWPORT_HEIGHT_PROPERTY)};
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
  var pendingInlineKeys = {};
  var inlineFocusValues = {};
  var lastDropTargetKey = "";
  var selectedHostEls = [];
  var hoveredHostEls = [];
  var hostHighlightStyleEl = null;
  var hostViewportApplied = false;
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
    clearAllHostHighlights();
    clearHostViewport();
    removeHostHighlightStyle();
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
    var ownerEl = closest(fieldEl, "[data-assembly-content-id]");
    var contentId = attr(ownerEl || fieldEl, "data-assembly-content-id");
    return { el: fieldEl, fieldName: fieldName, contentId: contentId };
  }

  function inlineFieldKey(resolved) {
    return (resolved.contentId || "") + "\\n" + resolved.fieldName;
  }

  var LONG_TEXT_BLOCK =
    /^(ADDRESS|ARTICLE|BLOCKQUOTE|DD|DIV|DL|DT|FIGCAPTION|FIGURE|H1|H2|H3|H4|H5|H6|LI|P|PRE|SECTION|TR)$/;

  function normalizeLongText(value) {
    return String(value == null ? "" : value)
      .replace(/\\r\\n/g, "\\n")
      .replace(/\\r/g, "\\n")
      .trim();
  }

  function longTextFromElement(el) {
    if (!el || typeof el.childElementCount !== "number" || el.childElementCount === 0) {
      return normalizeLongText(el && el.textContent != null ? el.textContent : "");
    }
    var parts = [];
    function appendBreak() {
      if (parts.length > 0 && parts[parts.length - 1].charAt(parts[parts.length - 1].length - 1) !== "\\n") {
        parts.push("\\n");
      }
    }
    function walk(node) {
      if (node.nodeType === 3) {
        parts.push(node.textContent == null ? "" : String(node.textContent));
        return;
      }
      if (node.nodeType !== 1) return;
      if (node.tagName === "BR") {
        parts.push("\\n");
        return;
      }
      var block = LONG_TEXT_BLOCK.test(node.tagName || "");
      if (block) appendBreak();
      var children = node.childNodes || [];
      for (var i = 0; i < children.length; i++) walk(children[i]);
      if (block) appendBreak();
    }
    var children = el.childNodes || [];
    for (var i = 0; i < children.length; i++) walk(children[i]);
    return normalizeLongText(parts.join(""));
  }

  function readInlineFieldValue(fieldEl) {
    if (isFormValueElement(fieldEl)) {
      return String(fieldEl.value == null ? "" : fieldEl.value);
    }
    var kind = attr(fieldEl, "data-assembly-value");
    if (kind === "html") {
      return String(fieldEl.innerHTML == null ? "" : fieldEl.innerHTML).trim();
    }
    if (kind === "longtext") {
      return longTextFromElement(fieldEl);
    }
    return String(fieldEl.textContent == null ? "" : fieldEl.textContent).trim();
  }

  function postInlineCommit(fieldName, value, kind, contentId) {
    var payload = { fieldName: fieldName, value: value };
    if (kind != null) payload.kind = kind;
    if (contentId) payload.contentId = contentId;
    post("canvas/inline-commit", payload);
  }

  function commitInline(event, checkFocusBaseline) {
    var resolved = resolveInlineField(event ? event.target : null);
    if (!resolved) return;
    var key = inlineFieldKey(resolved);
    var value = readInlineFieldValue(resolved.el);
    if (
      checkFocusBaseline &&
      inlineFocusValues[key] !== undefined &&
      inlineFocusValues[key] === value
    ) {
      return;
    }
    // Already ack-saved by the host, or the same value is in flight.
    // A rejected value records neither, so it can be retried after the
    // host restores the field (dedupe only ever applies after the ack).
    if (lastInlineKeys[key] === value) return;
    if (pendingInlineKeys[key] === value) return;
    pendingInlineKeys[key] = value;
    inlineFocusValues[key] = value;
    postInlineCommit(
      resolved.fieldName,
      value,
      inlineKindFor(resolved.el),
      resolved.contentId || ""
    );
  }

  function onFieldFocusIn(event) {
    var resolved = resolveInlineField(event ? event.target : null);
    if (!resolved) return;
    // Recapture on every focus: a first-ever baseline would suppress a
    // later A->B->A edit back to the original value.
    inlineFocusValues[inlineFieldKey(resolved)] = readInlineFieldValue(resolved.el);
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

  function parseDragJson(event, mime) {
    var raw = readDragData(event, mime);
    if (!raw) return null;
    try {
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return null;
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function nonNegativeInt(value) {
    return (
      typeof value === "number" &&
      isFinite(value) &&
      Math.floor(value) === value &&
      value >= 0
    );
  }

  function nonEmptyString(value) {
    return typeof value === "string" && value.trim() !== "";
  }

  function resolveDragItem(event) {
    var types = dragMimeTypes(event);
    // Page-region widget reorder payload from the Assembly host panel
    // ({@code PAGE_REGION_WIDGET_DRAG_MIME}: {regionName, widgetIndex}).
    if (types.indexOf("application/x-perc-page-region-widget") >= 0) {
      var pageWidget = parseDragJson(event, "application/x-perc-page-region-widget");
      if (
        pageWidget &&
        nonEmptyString(pageWidget.regionName) &&
        nonNegativeInt(pageWidget.widgetIndex)
      ) {
        return {
          kind: "widget-move",
          sourceRegionId: String(pageWidget.regionName).trim(),
          sourceWidgetIndex: pageWidget.widgetIndex
        };
      }
      return null;
    }
    // Widget-move payload from the design layout canvas
    // ({@code WIDGET_MOVE_DRAG_MIME}: {kind:"widget-move", regionId, widgetIndex}).
    if (types.indexOf("application/x-perc-layout-widget-move") >= 0) {
      var layoutMove = parseDragJson(event, "application/x-perc-layout-widget-move");
      if (
        layoutMove &&
        layoutMove.kind === "widget-move" &&
        nonEmptyString(layoutMove.regionId) &&
        nonNegativeInt(layoutMove.widgetIndex)
      ) {
        return {
          kind: "widget-move",
          sourceRegionId: String(layoutMove.regionId).trim(),
          sourceWidgetIndex: layoutMove.widgetIndex
        };
      }
      return null;
    }
    // New-widget payload from the design widget palette
    // ({@code WIDGET_DRAG_MIME}: {kind:"widget", definitionId}).
    if (types.indexOf("application/x-perc-layout-widget") >= 0) {
      var layoutWidget = parseDragJson(event, "application/x-perc-layout-widget");
      if (
        layoutWidget &&
        layoutWidget.kind === "widget" &&
        nonEmptyString(layoutWidget.definitionId)
      ) {
        var widgetItem = {
          kind: "widget",
          definitionId: String(layoutWidget.definitionId).trim()
        };
        if (nonEmptyString(layoutWidget.name)) {
          widgetItem.name = String(layoutWidget.name).trim();
        }
        return widgetItem;
      }
      return null;
    }
    if (types.indexOf("application/x-perc-shared-asset") >= 0) {
      var asset = parseDragJson(event, "application/x-perc-shared-asset");
      if (!asset) return null;
      var assetPath = String(asset.assetPath || "").trim();
      if (!assetPath) return null;
      var assetName = String(asset.name || "").trim();
      var item = { kind: "asset", path: assetPath.replace(/\\\\/g, "/").replace(/^\\/+/, "") };
      if (assetName) item.name = assetName;
      // Carry the authoritative shared-asset type/id from the payload;
      // the host must not guess the type from the file extension when
      // the producer already knows it.
      if (nonEmptyString(asset.type)) item.type = String(asset.type).trim();
      if (nonEmptyString(asset.assetId)) item.assetId = String(asset.assetId).trim();
      return item;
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

  function settleInlineAck(payload) {
    var ackKey = (payload.contentId || "") + "\\n" + payload.fieldName;
    var pendingKey = ackKey;
    if (pendingInlineKeys[pendingKey] === undefined) {
      // The host resolves a missing commit content-id to the page owner,
      // so an ack may carry the page id for a commit keyed with none.
      var suffix = "\\n" + payload.fieldName;
      for (var key in pendingInlineKeys) {
        if (key.length >= suffix.length && key.slice(key.length - suffix.length) === suffix) {
          pendingKey = key;
          break;
        }
      }
    }
    var pendingValue = pendingInlineKeys[pendingKey];
    if (pendingValue === undefined) return;
    delete pendingInlineKeys[pendingKey];
    if (payload.status === "saved") {
      // Only an ack-saved value joins the dedupe set; a rejected value
      // stays retryable (the host restores the field, the author edits
      // and blurs again, and the same value must post once more).
      lastInlineKeys[pendingKey] = pendingValue;
      inlineFocusValues[pendingKey] = pendingValue;
    } else {
      delete inlineFocusValues[pendingKey];
    }
  }

  function isRecord(value) {
    return value != null && typeof value === "object" && !Array.isArray(value);
  }

  function hasOnlyKeys(value, allowed) {
    var keys = Object.keys(value);
    for (var i = 0; i < keys.length; i++) {
      if (allowed.indexOf(keys[i]) < 0) return false;
    }
    return true;
  }

  function isHostNonEmptyString(value) {
    return typeof value === "string" && value.trim() !== "";
  }

  function isHostPositiveInt(value) {
    return (
      typeof value === "number" &&
      isFinite(value) &&
      Math.floor(value) === value &&
      value > 0
    );
  }

  function isValidHostTarget(target) {
    if (target === null) return true;
    if (!isRecord(target)) return false;
    if (target.kind === "region") {
      return (
        hasOnlyKeys(target, ["kind", "regionId"]) &&
        isHostNonEmptyString(target.regionId)
      );
    }
    if (target.kind === "widget") {
      return (
        hasOnlyKeys(target, ["kind", "regionId", "widgetId"]) &&
        isHostNonEmptyString(target.regionId) &&
        isHostNonEmptyString(target.widgetId)
      );
    }
    if (target.kind === "slot") {
      return (
        hasOnlyKeys(target, ["kind", "slotId", "relationshipId"]) &&
        isHostPositiveInt(target.slotId) &&
        (target.relationshipId === undefined ||
          isHostPositiveInt(target.relationshipId))
      );
    }
    if (target.kind === "field") {
      return (
        hasOnlyKeys(target, ["kind", "fieldName"]) &&
        isHostNonEmptyString(target.fieldName)
      );
    }
    return false;
  }

  function isValidSelectOrHoverPayload(payload) {
    return (
      isRecord(payload) &&
      hasOnlyKeys(payload, ["target"]) &&
      Object.prototype.hasOwnProperty.call(payload, "target") &&
      isValidHostTarget(payload.target)
    );
  }

  function isValidViewportPayload(payload) {
    if (!isRecord(payload)) return false;
    if (!hasOnlyKeys(payload, ["presetId", "width", "height"])) return false;
    var presets = config.viewportPresets || {};
    var preset = presets[payload.presetId];
    if (!preset) return false;
    if (
      typeof payload.width !== "number" ||
      !isFinite(payload.width) ||
      Math.floor(payload.width) !== payload.width ||
      payload.width < 320 ||
      payload.width > 3840
    ) {
      return false;
    }
    if (payload.presetId !== "custom") {
      if (payload.width !== preset.width) return false;
      if (payload.height !== undefined && payload.height !== preset.height) {
        return false;
      }
      return true;
    }
    if (payload.height !== undefined) {
      if (
        typeof payload.height !== "number" ||
        !isFinite(payload.height) ||
        Math.floor(payload.height) !== payload.height ||
        payload.height < 200 ||
        payload.height > 5000
      ) {
        return false;
      }
    }
    return true;
  }

  function resolvedTargetMatches(resolved, target) {
    if (!resolved || !target || resolved.kind !== target.kind) return false;
    if (target.kind === "region") {
      return resolved.regionId === target.regionId;
    }
    if (target.kind === "widget") {
      return (
        resolved.regionId === target.regionId &&
        resolved.widgetId === target.widgetId
      );
    }
    if (target.kind === "slot") {
      if (resolved.slotId !== target.slotId) return false;
      // A less-specific host target (slot only) may stamp a node that
      // resolves with a relationship id, and a slot-level node may stamp
      // for a specific relationship target.
      return (
        target.relationshipId === undefined ||
        resolved.relationshipId === undefined ||
        resolved.relationshipId === target.relationshipId
      );
    }
    return false;
  }

  function hasClassToken(el, token) {
    if (el && typeof el.matches === "function") {
      try {
        return el.matches("." + token);
      } catch (e) {
        return false;
      }
    }
    var parts = String(attr(el, "class") || "").split(" ");
    return parts.indexOf(token) >= 0;
  }

  // True only when {@code el} itself carries the marker that owns the
  // target. Descendants (for example annotated inline fields inside a
  // widget or slot) resolve to their enclosing marker through
  // {@code resolveTarget}, but they must not receive the outline too.
  function isOwningHostMarker(el, target) {
    if (target.kind === "region") {
      return attr(el, "data-region-id") === target.regionId;
    }
    if (target.kind === "widget") {
      if (attr(el, "data-widget-id") !== target.widgetId) return false;
      var regionEl = closest(el, "[data-region-id]");
      return (
        !!regionEl && attr(regionEl, "data-region-id") === target.regionId
      );
    }
    if (target.kind === "slot") {
      if (attr(el, "data-assembly-slot-id") !== "") {
        return (
          positiveInt(attr(el, "data-assembly-slot-id")) === target.slotId
        );
      }
      return hasClassToken(el, "PsAaSnippet") || hasClassToken(el, "PsAaSlot");
    }
    return false;
  }

  function findHostTargetElements(target) {
    var found = [];
    if (!target || !doc || typeof doc.querySelectorAll !== "function") {
      return found;
    }
    var candidates = doc.querySelectorAll(
      "[data-region-id],[data-widget-id],[data-assembly-slot-id]," +
        "[data-assembly-field],[data-perc-field],[data-field-name],[data-field]," +
        ".PsAaSnippet,.PsAaSlot"
    );
    if (!candidates) return found;
    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      var matched = false;
      if (target.kind === "field") {
        var inline = resolveInlineField(el);
        matched =
          !!inline && inline.el === el && inline.fieldName === target.fieldName;
      } else {
        matched =
          isOwningHostMarker(el, target) &&
          resolvedTargetMatches(resolveTarget(el), target);
      }
      if (matched && found.indexOf(el) < 0) found.push(el);
    }
    return found;
  }

  function stampHostElements(els, attrName, className) {
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el && typeof el.setAttribute === "function") {
        el.setAttribute(attrName, "true");
      }
      if (
        el &&
        el.classList &&
        typeof el.classList.add === "function"
      ) {
        el.classList.add(className);
      }
    }
  }

  function clearHostHighlight(kind) {
    var els = kind === "select" ? selectedHostEls : hoveredHostEls;
    var attrName = kind === "select" ? SELECTED_ATTR : HOVERED_ATTR;
    var className = kind === "select" ? SELECTED_CLASS : HOVERED_CLASS;
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el && typeof el.removeAttribute === "function") {
        el.removeAttribute(attrName);
      }
      if (
        el &&
        el.classList &&
        typeof el.classList.remove === "function"
      ) {
        el.classList.remove(className);
      }
    }
    if (kind === "select") {
      selectedHostEls = [];
    } else {
      hoveredHostEls = [];
    }
  }

  function clearAllHostHighlights() {
    clearHostHighlight("select");
    clearHostHighlight("hover");
  }

  function ensureHostHighlightStyle() {
    if (hostHighlightStyleEl) return;
    if (!doc || typeof doc.createElement !== "function") return;
    var node = doc.createElement("style");
    if (!node || typeof node.setAttribute !== "function") return;
    node.setAttribute(HIGHLIGHT_STYLE_ATTR, "");
    node.textContent =
      "[" + SELECTED_ATTR + "=\\"true\\"],." + SELECTED_CLASS +
      "{outline:3px solid #2563eb!important;outline-offset:2px;" +
      "box-shadow:0 0 0 5px rgba(37,99,235,0.25)!important}" +
      "[" + HOVERED_ATTR + "=\\"true\\"],." + HOVERED_CLASS +
      "{outline:2px dashed #0e7490!important;outline-offset:2px}";
    var mount = doc.head || doc.documentElement;
    if (mount && typeof mount.appendChild === "function") {
      mount.appendChild(node);
      hostHighlightStyleEl = node;
    }
  }

  function removeHostHighlightStyle() {
    var node = hostHighlightStyleEl;
    hostHighlightStyleEl = null;
    if (node && node.parentNode) {
      try {
        node.parentNode.removeChild(node);
      } catch (e) {
        return;
      }
    }
  }

  function setHostHighlight(kind, target) {
    clearHostHighlight(kind);
    if (target == null) return;
    var els = findHostTargetElements(target);
    if (kind === "select") {
      selectedHostEls = els;
      stampHostElements(els, SELECTED_ATTR, SELECTED_CLASS);
    } else {
      hoveredHostEls = els;
      stampHostElements(els, HOVERED_ATTR, HOVERED_CLASS);
    }
    if (els.length > 0) ensureHostHighlightStyle();
  }

  function clearHostViewport() {
    if (!hostViewportApplied) return;
    hostViewportApplied = false;
    var root = doc ? doc.documentElement : null;
    if (!root) return;
    if (typeof root.removeAttribute === "function") {
      root.removeAttribute(VIEWPORT_PRESET_ATTR);
      root.removeAttribute(VIEWPORT_WIDTH_ATTR);
      root.removeAttribute(VIEWPORT_HEIGHT_ATTR);
    }
    var style = root.style;
    if (style && typeof style.removeProperty === "function") {
      style.removeProperty(VIEWPORT_WIDTH_PROP);
      style.removeProperty(VIEWPORT_HEIGHT_PROP);
    }
  }

  function applyHostViewport(payload) {
    var root = doc ? doc.documentElement : null;
    if (!root) return;
    if (typeof root.setAttribute === "function") {
      root.setAttribute(VIEWPORT_PRESET_ATTR, payload.presetId);
      root.setAttribute(VIEWPORT_WIDTH_ATTR, String(payload.width));
      if (payload.height !== undefined) {
        root.setAttribute(VIEWPORT_HEIGHT_ATTR, String(payload.height));
      } else if (typeof root.removeAttribute === "function") {
        root.removeAttribute(VIEWPORT_HEIGHT_ATTR);
      }
    }
    var style = root.style;
    if (style && typeof style.setProperty === "function") {
      style.setProperty(VIEWPORT_WIDTH_PROP, payload.width + "px");
      if (payload.height !== undefined) {
        style.setProperty(VIEWPORT_HEIGHT_PROP, payload.height + "px");
      } else if (typeof style.removeProperty === "function") {
        style.removeProperty(VIEWPORT_HEIGHT_PROP);
      }
    }
    hostViewportApplied = true;
  }

  function onHostMessage(event) {
    if (!event) return;
    if (event.origin !== config.targetOrigin) return;
    if (event.source !== host) return;
    var data = event.data;
    if (!data || typeof data !== "object") return;
    if (data.channel !== config.channel || data.version !== config.version) return;
    if (data.direction !== "host->canvas") return;
    var payload = data.payload;
    if (data.type === "host/select") {
      if (!isValidSelectOrHoverPayload(payload)) return;
      setHostHighlight("select", payload.target);
      return;
    }
    if (data.type === "host/hover") {
      if (!isValidSelectOrHoverPayload(payload)) return;
      setHostHighlight("hover", payload.target);
      return;
    }
    if (data.type === "host/viewport") {
      if (!isValidViewportPayload(payload)) return;
      applyHostViewport(payload);
      return;
    }
    if (data.type !== "host/inline-ack") return;
    if (!payload || typeof payload !== "object") return;
    if (typeof payload.fieldName !== "string" || !payload.fieldName) return;
    if (payload.status !== "saved" && payload.status !== "rejected") return;
    if (payload.message !== undefined && typeof payload.message !== "string") return;
    if (payload.contentId !== undefined && typeof payload.contentId !== "string") return;
    settleInlineAck(payload);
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
