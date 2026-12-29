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
import {
  buildCanvasSenderBridgeScript,
  CANVAS_HOST_HOVERED_ATTRIBUTE,
  CANVAS_HOST_HOVERED_CLASS,
  CANVAS_HOST_SELECTED_ATTRIBUTE,
  CANVAS_HOST_SELECTED_CLASS,
  CANVAS_HOST_VIEWPORT_HEIGHT_ATTRIBUTE,
  CANVAS_HOST_VIEWPORT_HEIGHT_PROPERTY,
  CANVAS_HOST_VIEWPORT_PRESET_ATTRIBUTE,
  CANVAS_HOST_VIEWPORT_WIDTH_ATTRIBUTE,
  CANVAS_HOST_VIEWPORT_WIDTH_PROPERTY,
  createCanvasMessage,
  injectCanvasSenderBridge,
  parseCanvasMessage,
  resolveCanvasSenderBridgeTargetOrigin,
  type CanvasMessage,
} from "../../../main/ts/visualCanvas";

interface PostedMessage {
  readonly message: Record<string, unknown>;
  readonly targetOrigin: string;
}

interface FakeHostWindow {
  readonly location: { readonly origin: string } | (() => never);
  readonly document?: unknown;
  postMessage: (message: unknown, targetOrigin: string) => void;
}

function snippetObjectId(slotId: number, relationshipId: number): string {
  const row: unknown[] = new Array(15).fill(null);
  row[0] = 2;
  row[1] = 20;
  row[9] = slotId;
  row[10] = relationshipId;
  return JSON.stringify(row);
}

interface BridgeHarness {
  readonly frameWindow: Record<string, unknown>;
  readonly hostWindow: FakeHostWindow;
  readonly posted: PostedMessage[];
  execute: (scriptSource: string) => void;
  dispose: () => void;
  dispatchMessage: (event: {
    origin: string;
    source: unknown;
    data: unknown;
  }) => void;
}

function makeHarness(
  previewDoc: Document,
  hostOrigin = window.location.origin,
): BridgeHarness {
  const posted: PostedMessage[] = [];
  const hostWindow: FakeHostWindow = {
    location: { origin: hostOrigin },
    document: {},
    postMessage: (message: unknown, targetOrigin: string) => {
      posted.push({
        message: message as Record<string, unknown>,
        targetOrigin,
      });
    },
  };
  const listeners = new Map<
    string,
    Array<(event: unknown) => void>
  >();
  const frameWindow: Record<string, unknown> = {
    document: previewDoc,
    parent: hostWindow,
    addEventListener: (type: string, handler: (event: unknown) => void) => {
      const list = listeners.get(type) ?? [];
      list.push(handler);
      listeners.set(type, list);
    },
    removeEventListener: (type: string, handler: (event: unknown) => void) => {
      const list = listeners.get(type) ?? [];
      listeners.set(
        type,
        list.filter((entry) => entry !== handler),
      );
    },
  };
  const execute = (scriptSource: string): void => {
    const run = new Function("window", "document", scriptSource) as (
      win: unknown,
      doc: Document,
    ) => void;
    run(frameWindow, previewDoc);
  };
  return {
    frameWindow,
    hostWindow,
    posted,
    execute,
    dispose: () => {
      const handle = frameWindow.__percCanvasSenderBridge as
        | { dispose?: () => void }
        | undefined;
      handle?.dispose?.();
    },
    dispatchMessage: (event) => {
      for (const handler of listeners.get("message") ?? []) {
        handler(event);
      }
    },
  };
}

function runBridge(
  previewDoc: Document,
  scriptSource: string,
  hostOrigin = window.location.origin,
): BridgeHarness {
  const harness = makeHarness(previewDoc, hostOrigin);
  harness.execute(scriptSource);
  return harness;
}

function createPreviewDoc(html: string): Document {
  const doc = document.implementation.createHTMLDocument("preview");
  doc.body.innerHTML = html;
  return doc;
}

function lastCanvasMessage(posted: PostedMessage[]): CanvasMessage {
  const entry = posted[posted.length - 1];
  expect(entry).toBeTruthy();
  const parsed = parseCanvasMessage(entry.message);
  expect(parsed.ok).toBe(true);
  if (!parsed.ok) {
    throw new Error(parsed.reason);
  }
  return parsed.message;
}

describe("visualCanvas sender bridge (#9322)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("builds a script only for an exact http(s) origin (never a wildcard)", () => {
    expect(buildCanvasSenderBridgeScript("*")).toBeNull();
    expect(buildCanvasSenderBridgeScript("null")).toBeNull();
    expect(buildCanvasSenderBridgeScript("")).toBeNull();
    expect(buildCanvasSenderBridgeScript("file:///tmp/preview.html")).toBeNull();
    expect(buildCanvasSenderBridgeScript("javascript:alert(1)")).toBeNull();

    const script = buildCanvasSenderBridgeScript(
      "http://localhost:3000/some/path",
    );
    expect(script).toBeTruthy();
    expect(script).toContain('"targetOrigin":"http://localhost:3000"');
    expect(script).not.toContain('"targetOrigin":"*"');
  });

  it("posts origin-checked canvas/select and canvas/hover for annotated region and widget nodes", () => {
    const previewDoc = createPreviewDoc(
      `<div data-region-id="content" data-testid="region">` +
        `<div data-widget-id="w1" data-testid="widget"><span data-testid="widget-label">Hero</span></div>` +
        `<p data-testid="region-blank">Region body</p>` +
        `</div>` +
        `<p data-testid="outside">Outside</p>`,
    );
    const origin = "http://localhost:3000";
    const script = buildCanvasSenderBridgeScript(origin)!;
    const { posted } = runBridge(previewDoc, script, origin);

    const widgetLabel = previewDoc.querySelector(
      '[data-testid="widget-label"]',
    ) as HTMLElement;
    widgetLabel.dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    expect(posted).toHaveLength(1);
    expect(posted[0].targetOrigin).toBe(origin);
    const selected = lastCanvasMessage(posted);
    expect(selected).toMatchObject({
      channel: "percussion.visual-canvas",
      version: 1,
      direction: "canvas->host",
      type: "canvas/select",
      payload: {
        target: { kind: "widget", regionId: "content", widgetId: "w1" },
      },
    });

    // Hovering the widget posts, repeated moves dedupe, moving out clears.
    widgetLabel.dispatchEvent(
      new window.MouseEvent("mouseover", { bubbles: true, cancelable: true }),
    );
    widgetLabel.dispatchEvent(
      new window.MouseEvent("mouseover", { bubbles: true, cancelable: true }),
    );
    expect(posted).toHaveLength(2);
    expect(lastCanvasMessage(posted)).toMatchObject({
      type: "canvas/hover",
      payload: {
        target: { kind: "widget", regionId: "content", widgetId: "w1" },
      },
    });

    const regionBlank = previewDoc.querySelector(
      '[data-testid="region-blank"]',
    ) as HTMLElement;
    regionBlank.dispatchEvent(
      new window.MouseEvent("mouseover", { bubbles: true, cancelable: true }),
    );
    expect(lastCanvasMessage(posted)).toMatchObject({
      type: "canvas/hover",
      payload: { target: { kind: "region", regionId: "content" } },
    });

    const outside = previewDoc.querySelector(
      '[data-testid="outside"]',
    ) as HTMLElement;
    regionBlank.dispatchEvent(
      new window.MouseEvent("mouseout", {
        bubbles: true,
        cancelable: true,
        relatedTarget: outside,
      }),
    );
    expect(lastCanvasMessage(posted)).toMatchObject({
      type: "canvas/hover",
      payload: { target: null },
    });

    // Clicking the region background selects the region.
    regionBlank.dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    expect(lastCanvasMessage(posted)).toMatchObject({
      type: "canvas/select",
      payload: { target: { kind: "region", regionId: "content" } },
    });
    for (const entry of posted) {
      expect(entry.targetOrigin).toBe(origin);
    }
  });

  it("resolves classic PsAaSnippet/PsAaSlot ids and explicit slot markers", () => {
    const previewDoc = createPreviewDoc(
      `<div class="PsAaSnippet" id='${snippetObjectId(5, 99)}'><span data-testid="snippet">Hero</span></div>` +
        `<div data-assembly-slot-id="7" data-assembly-relationship-id="88"><b data-testid="explicit">Pick</b></div>`,
    );
    const origin = "http://localhost:3000";
    const { posted } = runBridge(
      previewDoc,
      buildCanvasSenderBridgeScript(origin)!,
      origin,
    );

    (previewDoc.querySelector('[data-testid="snippet"]') as HTMLElement).dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    expect(lastCanvasMessage(posted)).toMatchObject({
      type: "canvas/select",
      payload: {
        target: { kind: "slot", slotId: 5, relationshipId: 99 },
      },
    });

    (previewDoc.querySelector('[data-testid="explicit"]') as HTMLElement).dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    expect(lastCanvasMessage(posted)).toMatchObject({
      type: "canvas/select",
      payload: {
        target: { kind: "slot", slotId: 7, relationshipId: 88 },
      },
    });
  });

  it("resolves classic label-only PsAaSlot markers against the injected slot catalog", () => {
    const previewDoc = createPreviewDoc(
      `<div class="PsAaSlot" psAaLabel="Sidebar"><p data-testid="label-slot">Sidebar body</p></div>` +
        `<div class="PsAaSlot" psAaLabel="Unknown slot"><p data-testid="unknown-slot">Other</p></div>`,
    );
    const origin = "http://localhost:3000";
    const script = buildCanvasSenderBridgeScript(origin, [
      { slotId: 3, name: "sidebar", label: "Sidebar" },
      { slotId: 5, name: "main", label: "Main" },
    ])!;
    const { posted } = runBridge(previewDoc, script, origin);

    (previewDoc.querySelector('[data-testid="label-slot"]') as HTMLElement).dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    expect(posted).toHaveLength(1);
    expect(lastCanvasMessage(posted)).toMatchObject({
      type: "canvas/select",
      payload: { target: { kind: "slot", slotId: 3 } },
    });

    // Unresolvable clicks post nothing (no bogus null-select clear).
    (previewDoc.querySelector('[data-testid="unknown-slot"]') as HTMLElement).dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    expect(posted).toHaveLength(1);
  });

  it("maps dependent-id markers to relationship ids via the slot catalog", () => {
    const previewDoc = createPreviewDoc(
      `<div data-assembly-slot-id="5" data-assembly-dependent-id="20"><b data-testid="explicit-dependent">Pick</b></div>` +
        `<div class="PsAaSnippet" id='${snippetObjectId(5, 0)}'><span data-testid="snippet-dependent">Hero</span></div>`,
    );
    const origin = "http://localhost:3000";
    const script = buildCanvasSenderBridgeScript(origin, [
      {
        slotId: 5,
        name: "main",
        label: "Main",
        items: [{ relationshipId: 99, dependentId: 20 }],
      },
    ])!;
    const { posted } = runBridge(previewDoc, script, origin);

    (
      previewDoc.querySelector(
        '[data-testid="explicit-dependent"]',
      ) as HTMLElement
    ).dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    expect(lastCanvasMessage(posted)).toMatchObject({
      type: "canvas/select",
      payload: { target: { kind: "slot", slotId: 5, relationshipId: 99 } },
    });

    (
      previewDoc.querySelector(
        '[data-testid="snippet-dependent"]',
      ) as HTMLElement
    ).dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    expect(posted).toHaveLength(2);
    expect(lastCanvasMessage(posted)).toMatchObject({
      type: "canvas/select",
      payload: { target: { kind: "slot", slotId: 5, relationshipId: 99 } },
    });
  });

  it("removes all listeners on dispose, clears hover, and does not duplicate on reinstall", () => {
    const previewDoc = createPreviewDoc(
      `<div data-region-id="content"><span data-testid="hit">Body</span></div>`,
    );
    const origin = "http://localhost:3000";
    const script = buildCanvasSenderBridgeScript(origin)!;
    const harness = makeHarness(previewDoc, origin);
    const hit = previewDoc.querySelector('[data-testid="hit"]') as HTMLElement;
    hit.dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    expect(harness.posted).toHaveLength(0);

    harness.execute(script);
    hit.dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    expect(harness.posted).toHaveLength(1);

    // Re-running on the same window installs a single active bridge
    // (the previous handle is disposed first, so one post not two).
    harness.execute(script);
    hit.dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    expect(harness.posted).toHaveLength(2);

    // Hovering posts canvas/hover; disposing clears it with a null target so
    // a replaced bridge cannot strand a host highlight.
    hit.dispatchEvent(
      new window.MouseEvent("mouseover", { bubbles: true, cancelable: true }),
    );
    expect(harness.posted).toHaveLength(3);
    expect(lastCanvasMessage(harness.posted)).toMatchObject({
      type: "canvas/hover",
      payload: { target: { kind: "region", regionId: "content" } },
    });

    const handle = harness.frameWindow.__percCanvasSenderBridge as {
      dispose: () => void;
    };
    expect(handle).toBeTruthy();
    handle.dispose();
    expect(harness.frameWindow.__percCanvasSenderBridge).toBeUndefined();
    expect(harness.posted).toHaveLength(4);
    expect(lastCanvasMessage(harness.posted)).toMatchObject({
      type: "canvas/hover",
      payload: { target: null },
    });

    hit.dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    hit.dispatchEvent(
      new window.MouseEvent("mouseover", { bubbles: true, cancelable: true }),
    );
    expect(harness.posted).toHaveLength(4);
  });

  it("fails closed for cross-origin parents and mismatched host origins", () => {
    const previewDoc = createPreviewDoc(`<div data-region-id="content"></div>`);
    const origin = "http://localhost:3000";
    const script = buildCanvasSenderBridgeScript(origin)!;
    const hit = previewDoc.querySelector(
      '[data-region-id="content"]',
    ) as HTMLElement;

    const postingSpy = vi.fn();
    const crossOriginParent = {
      get location(): { origin: string } {
        throw new Error("SecurityError cross-origin");
      },
      get document(): unknown {
        throw new Error("SecurityError cross-origin");
      },
      postMessage: postingSpy,
    };
    const crossOriginWindow: Record<string, unknown> = {
      document: previewDoc,
      parent: crossOriginParent,
    };
    const run = new Function("window", "document", script) as (
      win: unknown,
      doc: Document,
    ) => void;
    run(crossOriginWindow, previewDoc);
    expect(crossOriginWindow.__percCanvasSenderBridge).toBeUndefined();
    hit.dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    expect(postingSpy).not.toHaveBeenCalled();

    // Host origin differs from the configured target origin.
    const otherHost = runBridge(previewDoc, script, "https://other.example");
    expect(otherHost.frameWindow.__percCanvasSenderBridge).toBeUndefined();
    hit.dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    expect(otherHost.posted).toHaveLength(0);
  });

  it("injects the bridge script once into a same-origin document, failing closed otherwise", () => {
    expect(injectCanvasSenderBridge(null, "http://localhost:3000")).toBe(false);
    expect(injectCanvasSenderBridge(createPreviewDoc(""), "*")).toBe(false);
    // Detached document has no live browsing context (no defaultView).
    expect(
      injectCanvasSenderBridge(
        createPreviewDoc("<div></div>"),
        "http://localhost:3000",
      ),
    ).toBe(false);

    const appended: Array<{
      attrs: Map<string, string>;
      textContent: string;
      setAttribute: (k: string, v: string) => void;
      getAttribute: (k: string) => string | null;
    }> = [];
    const fakeDoc = {
      defaultView: {
        location: { origin: "https://host.example" },
        parent: { document: {} },
      },
      querySelector: (selector: string) =>
        selector.includes("script") && appended.length > 0 ? appended[0] : null,
      createElement: () => {
        const el = {
          attrs: new Map<string, string>(),
          textContent: "",
          setAttribute(k: string, v: string) {
            el.attrs.set(k, v);
          },
          getAttribute(k: string) {
            return el.attrs.get(k) ?? null;
          },
        };
        return el;
      },
      head: {
        appendChild: (el: (typeof appended)[number]) => {
          appended.push(el);
        },
      },
    } as unknown as Document;

    expect(injectCanvasSenderBridge(fakeDoc, "https://host.example")).toBe(true);
    expect(appended).toHaveLength(1);
    expect(appended[0].getAttribute("data-perc-canvas-sender-bridge")).toBe(
      "https://host.example",
    );
    expect(appended[0].textContent).toContain(
      '"targetOrigin":"https://host.example"',
    );
    // Idempotent: second injection sees the existing script marker.
    expect(injectCanvasSenderBridge(fakeDoc, "https://host.example")).toBe(true);
    expect(appended).toHaveLength(1);

    const foreignDoc = {
      defaultView: {
        location: { origin: "https://foreign.example" },
        parent: { document: {} },
      },
      querySelector: () => null,
      createElement: () => {
        throw new Error("must not create a script for a foreign frame");
      },
      head: { appendChild: () => undefined },
    } as unknown as Document;
    expect(
      injectCanvasSenderBridge(foreignDoc, "https://host.example"),
    ).toBe(false);
  });

  it("posts canvas/inline-commit on inline field change/blur and renders host/inline-ack feedback", () => {
    const previewDoc = createPreviewDoc(
      `<h1 data-perc-field="displaytitle" data-assembly-field="displaytitle" ` +
        `data-assembly-value="text" contenteditable="true">Welcome</h1>` +
        `<input data-testid="link" data-assembly-field="pagelink" ` +
        `data-assembly-value="link" value="//Sites/Example/index" />`,
    );
    const origin = "http://localhost:3000";
    const script = buildCanvasSenderBridgeScript(origin)!;
    const harness = runBridge(previewDoc, script, origin);
    const title = previewDoc.querySelector(
      '[data-assembly-field="displaytitle"]',
    ) as HTMLElement;
    title.textContent = "Updated welcome";
    title.dispatchEvent(new Event("change", { bubbles: true }));
    expect(harness.posted).toHaveLength(1);
    expect(harness.posted[0].targetOrigin).toBe(origin);
    expect(lastCanvasMessage(harness.posted)).toMatchObject({
      channel: "percussion.visual-canvas",
      version: 1,
      direction: "canvas->host",
      type: "canvas/inline-commit",
      payload: {
        fieldName: "displaytitle",
        value: "Updated welcome",
        kind: "text",
      },
    });

    // A change followed by blur of the same value posts once (dedupe).
    title.dispatchEvent(new Event("focusin", { bubbles: true }));
    title.textContent = "Second edit";
    title.dispatchEvent(new Event("change", { bubbles: true }));
    title.dispatchEvent(new Event("focusout", { bubbles: true }));
    expect(harness.posted).toHaveLength(2);
    expect(lastCanvasMessage(harness.posted)).toMatchObject({
      type: "canvas/inline-commit",
      payload: { fieldName: "displaytitle", value: "Second edit" },
    });

    // Form controls post their value on change.
    const link = previewDoc.querySelector(
      '[data-assembly-field="pagelink"]',
    ) as HTMLInputElement;
    link.value = "//Sites/Example/contact";
    link.dispatchEvent(new Event("change", { bubbles: true }));
    expect(harness.posted).toHaveLength(3);
    expect(lastCanvasMessage(harness.posted)).toMatchObject({
      type: "canvas/inline-commit",
      payload: {
        fieldName: "pagelink",
        value: "//Sites/Example/contact",
        kind: "link",
      },
    });

    // host/inline-ack from a wrong origin or source is ignored.
    const ack = createCanvasMessage("host/inline-ack", {
      fieldName: "displaytitle",
      status: "saved",
      message: "Fields saved",
    });
    harness.dispatchMessage({
      origin: "https://evil.example",
      source: harness.hostWindow,
      data: ack,
    });
    harness.dispatchMessage({
      origin: origin,
      source: {},
      data: ack,
    });
    expect(previewDoc.querySelector('[data-testid="assembly-inline-ack"]')).toBeNull();

    harness.dispatchMessage({
      origin: origin,
      source: harness.hostWindow,
      data: ack,
    });
    let feedback = previewDoc.querySelector(
      '[data-testid="assembly-inline-ack"]',
    );
    expect(feedback).toBeTruthy();
    expect(feedback?.getAttribute("data-perc-inline-ack")).toBe("saved");
    expect(feedback?.textContent).toBe("Fields saved");
    expect(feedback?.getAttribute("role")).toBe("status");

    const rejected = createCanvasMessage("host/inline-ack", {
      fieldName: "displaytitle",
      status: "rejected",
      message: "This field is required.",
    });
    harness.dispatchMessage({
      origin: origin,
      source: harness.hostWindow,
      data: rejected,
    });
    feedback = previewDoc.querySelector(
      '[data-testid="assembly-inline-ack"]',
    );
    expect(feedback?.getAttribute("data-perc-inline-ack")).toBe("rejected");
    expect(feedback?.getAttribute("role")).toBe("alert");
    expect(feedback?.textContent).toBe("This field is required.");

    harness.dispose();
    expect(previewDoc.querySelector('[data-testid="assembly-inline-ack"]')).toBeNull();
  });

  it("posts canvas/drop-target and canvas/drop for annotated canvas targets", () => {
    const previewDoc = createPreviewDoc(
      `<div data-region-id="Main" data-testid="region">` +
        `<div data-widget-id="w1" data-testid="widget"><p data-testid="widget-body">Hero</p></div>` +
        `</div>`,
    );
    const origin = "http://localhost:3000";
    const script = buildCanvasSenderBridgeScript(origin)!;
    const harness = runBridge(previewDoc, script, origin);
    const region = previewDoc.querySelector(
      '[data-testid="region"]',
    ) as HTMLElement;
    const widgetBody = previewDoc.querySelector(
      '[data-testid="widget-body"]',
    ) as HTMLElement;

    const sharedAssetDt = {
      types: ["application/x-perc-shared-asset"],
      getData: (mime: string) =>
        mime === "application/x-perc-shared-asset"
          ? JSON.stringify({
              assetPath: "Assets/SiteA/hero.jpg",
              name: "hero.jpg",
            })
          : "",
    };
    const dragOver = new Event("dragover", {
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(dragOver, "dataTransfer", { value: sharedAssetDt });
    region.dispatchEvent(dragOver);
    region.dispatchEvent(dragOver);
    expect(harness.posted).toHaveLength(1);
    expect(lastCanvasMessage(harness.posted)).toMatchObject({
      type: "canvas/drop-target",
      payload: {
        target: { kind: "region", regionId: "Main" },
        position: "inside",
      },
    });

    // Widget drag position resolves before/after from the pointer.
    const widgetEl = previewDoc.querySelector(
      '[data-widget-id="w1"]',
    ) as HTMLElement;
    Object.defineProperty(widgetEl, "getBoundingClientRect", {
      value: () => ({
        top: 10,
        bottom: 50,
        height: 40,
        left: 0,
        right: 100,
        width: 100,
        x: 0,
        y: 10,
        toJSON: () => ({}),
      }),
    });
    // Real WidgetPalette producer payload (#9439): WIDGET_DRAG_MIME.
    const widgetDt = {
      types: ["application/x-perc-layout-widget"],
      getData: (mime: string) =>
        mime === "application/x-perc-layout-widget"
          ? JSON.stringify({
              kind: "widget",
              definitionId: "quote-def",
              name: "Quote",
            })
          : "",
    };
    const widgetDragOver = new Event("dragover", {
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(widgetDragOver, "dataTransfer", { value: widgetDt });
    Object.defineProperty(widgetDragOver, "clientY", { value: 0 });
    widgetBody.dispatchEvent(widgetDragOver);
    expect(lastCanvasMessage(harness.posted)).toMatchObject({
      type: "canvas/drop-target",
      payload: {
        target: { kind: "widget", regionId: "Main", widgetId: "w1" },
        position: "before",
      },
    });

    const drop = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(drop, "dataTransfer", { value: sharedAssetDt });
    region.dispatchEvent(drop);
    const dropMessage = lastCanvasMessage(harness.posted);
    expect(dropMessage).toMatchObject({
      type: "canvas/drop",
      payload: {
        target: { kind: "region", regionId: "Main" },
        position: "inside",
        item: {
          kind: "asset",
          path: "Assets/SiteA/hero.jpg",
          name: "hero.jpg",
        },
      },
    });
    expect(drop.defaultPrevented).toBe(true);

    // A drop without a recognized payload never posts canvas/drop.
    const countBefore = harness.posted.length;
    const foreignDrop = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(foreignDrop, "dataTransfer", {
      value: { types: ["text/plain"], getData: () => "foreign" },
    });
    region.dispatchEvent(foreignDrop);
    const after = harness.posted.slice(countBefore);
    expect(
      after.some((entry) => (entry.message as { type?: string }).type === "canvas/drop"),
    ).toBe(false);
  });

  it("propagates data-assembly-content-id and preserves longtext breaks (#9439)", () => {
    const previewDoc = createPreviewDoc(
      `<div data-testid="notes" data-assembly-field="notes" ` +
        `data-assembly-content-id="77" data-assembly-value="longtext" ` +
        `contenteditable="true">First line</div>`,
    );
    const origin = "http://localhost:3000";
    const harness = runBridge(
      previewDoc,
      buildCanvasSenderBridgeScript(origin)!,
      origin,
    );
    const notes = previewDoc.querySelector(
      '[data-testid="notes"]',
    ) as HTMLElement;
    notes.dispatchEvent(new Event("focusin", { bubbles: true }));
    notes.innerHTML = "Line one<br>Line two<p>Third para</p>";
    notes.dispatchEvent(new Event("focusout", { bubbles: true }));
    expect(harness.posted).toHaveLength(1);
    expect(lastCanvasMessage(harness.posted)).toMatchObject({
      type: "canvas/inline-commit",
      payload: {
        fieldName: "notes",
        value: "Line one\nLine two\nThird para",
        kind: "longtext",
        contentId: "77",
      },
    });
    harness.dispose();
  });

  it("does not let a first-ever focus baseline suppress an A->B->A repeat edit (#9439)", () => {
    const previewDoc = createPreviewDoc(
      `<h1 data-testid="title" data-assembly-field="displaytitle" ` +
        `data-assembly-value="text" contenteditable="true">Alpha</h1>`,
    );
    const origin = "http://localhost:3000";
    const harness = runBridge(
      previewDoc,
      buildCanvasSenderBridgeScript(origin)!,
      origin,
    );
    const title = previewDoc.querySelector(
      '[data-testid="title"]',
    ) as HTMLElement;

    title.dispatchEvent(new Event("focusin", { bubbles: true }));
    title.textContent = "Beta";
    title.dispatchEvent(new Event("focusout", { bubbles: true }));
    expect(harness.posted).toHaveLength(1);
    expect(lastCanvasMessage(harness.posted)).toMatchObject({
      type: "canvas/inline-commit",
      payload: { fieldName: "displaytitle", value: "Beta" },
    });
    harness.dispatchMessage({
      origin,
      source: harness.hostWindow,
      data: createCanvasMessage("host/inline-ack", {
        fieldName: "displaytitle",
        status: "saved",
      }),
    });

    // Refocus captures Beta; editing back to the original Alpha commits.
    title.dispatchEvent(new Event("focusin", { bubbles: true }));
    title.textContent = "Alpha";
    title.dispatchEvent(new Event("focusout", { bubbles: true }));
    expect(harness.posted).toHaveLength(2);
    expect(lastCanvasMessage(harness.posted)).toMatchObject({
      type: "canvas/inline-commit",
      payload: { fieldName: "displaytitle", value: "Alpha" },
    });
    harness.dispose();
  });

  it("retries a rejected value after the host ack instead of deduping it pre-ack (#9439)", () => {
    const previewDoc = createPreviewDoc(
      `<h1 data-testid="title" data-assembly-field="displaytitle" ` +
        `data-assembly-value="text" contenteditable="true">Alpha</h1>`,
    );
    const origin = "http://localhost:3000";
    const harness = runBridge(
      previewDoc,
      buildCanvasSenderBridgeScript(origin)!,
      origin,
    );
    const title = previewDoc.querySelector(
      '[data-testid="title"]',
    ) as HTMLElement;

    title.dispatchEvent(new Event("focusin", { bubbles: true }));
    title.textContent = "Beta";
    title.dispatchEvent(new Event("focusout", { bubbles: true }));
    expect(harness.posted).toHaveLength(1);

    // Change+blur of the same in-flight value still posts only once.
    title.dispatchEvent(new Event("change", { bubbles: true }));
    expect(harness.posted).toHaveLength(1);

    harness.dispatchMessage({
      origin,
      source: harness.hostWindow,
      data: createCanvasMessage("host/inline-ack", {
        fieldName: "displaytitle",
        status: "rejected",
        message: "Rejected",
      }),
    });

    // The host restores Alpha; the author retypes Beta and blurs again.
    title.textContent = "Alpha";
    title.dispatchEvent(new Event("focusin", { bubbles: true }));
    title.textContent = "Beta";
    title.dispatchEvent(new Event("focusout", { bubbles: true }));
    expect(harness.posted).toHaveLength(2);
    expect(lastCanvasMessage(harness.posted)).toMatchObject({
      type: "canvas/inline-commit",
      payload: { fieldName: "displaytitle", value: "Beta" },
    });
    harness.dispose();
  });

  it("resolves the real host-producer drag payloads and carries asset type/id (#9439)", () => {
    const previewDoc = createPreviewDoc(
      `<div data-region-id="Main" data-testid="region"><p data-testid="body">Body</p></div>`,
    );
    const origin = "http://localhost:3000";
    const harness = runBridge(
      previewDoc,
      buildCanvasSenderBridgeScript(origin)!,
      origin,
    );
    const region = previewDoc.querySelector(
      '[data-testid="region"]',
    ) as HTMLElement;
    const dropOnRegion = (dataTransfer: unknown): void => {
      const drop = new Event("drop", { bubbles: true, cancelable: true });
      Object.defineProperty(drop, "dataTransfer", { value: dataTransfer });
      region.dispatchEvent(drop);
    };

    // PageRegionOverridesPanel producer: {regionName, widgetIndex}.
    dropOnRegion({
      types: ["application/x-perc-page-region-widget"],
      getData: (mime: string) =>
        mime === "application/x-perc-page-region-widget"
          ? JSON.stringify({ regionName: "Main", widgetIndex: 1 })
          : "",
    });
    expect(lastCanvasMessage(harness.posted)).toMatchObject({
      type: "canvas/drop",
      payload: {
        item: {
          kind: "widget-move",
          sourceRegionId: "Main",
          sourceWidgetIndex: 1,
        },
      },
    });

    // Design LayoutCanvas move producer: {kind:"widget-move", regionId, widgetIndex}.
    dropOnRegion({
      types: ["application/x-perc-layout-widget-move"],
      getData: (mime: string) =>
        mime === "application/x-perc-layout-widget-move"
          ? JSON.stringify({
              kind: "widget-move",
              regionId: "Main",
              widgetIndex: 0,
            })
          : "",
    });
    expect(lastCanvasMessage(harness.posted)).toMatchObject({
      type: "canvas/drop",
      payload: {
        item: {
          kind: "widget-move",
          sourceRegionId: "Main",
          sourceWidgetIndex: 0,
        },
      },
    });

    // Shared-asset producer: authoritative type/id ride along.
    dropOnRegion({
      types: ["application/x-perc-shared-asset"],
      getData: (mime: string) =>
        mime === "application/x-perc-shared-asset"
          ? JSON.stringify({
              assetPath: "Assets/SiteA/notes.txt",
              name: "notes.txt",
              type: "percImageAsset",
              assetId: "900",
            })
          : "",
    });
    expect(lastCanvasMessage(harness.posted)).toMatchObject({
      type: "canvas/drop",
      payload: {
        item: {
          kind: "asset",
          path: "Assets/SiteA/notes.txt",
          name: "notes.txt",
          type: "percImageAsset",
          assetId: "900",
        },
      },
    });

    // The dead canvas-drag MIME no producer emits posts nothing.
    const before = harness.posted.length;
    dropOnRegion({
      types: ["application/x-perc-canvas-drag"],
      getData: (mime: string) =>
        mime === "application/x-perc-canvas-drag"
          ? JSON.stringify({ kind: "widget", definitionId: "quote-def" })
          : "",
    });
    expect(
      harness.posted
        .slice(before)
        .some(
          (entry) =>
            (entry.message as { type?: string }).type === "canvas/drop",
        ),
    ).toBe(false);
    harness.dispose();
  });

  it("resolves a normalized http(s) target origin and fails closed otherwise (#9374)", () => {
    expect(
      resolveCanvasSenderBridgeTargetOrigin("https://host.example:8443/path?q=1"),
    ).toBe("https://host.example:8443");
    expect(resolveCanvasSenderBridgeTargetOrigin("http://localhost:3000/")).toBe(
      "http://localhost:3000",
    );
    for (const invalid of [
      "",
      "   ",
      "*",
      "null",
      "NULL",
      "file:///tmp/preview.html",
      "javascript:alert(1)",
      "ftp://host.example",
    ]) {
      expect(resolveCanvasSenderBridgeTargetOrigin(invalid)).toBeNull();
    }
  });

  it("replaces the injected bridge script when the slot catalog changes (#9374)", () => {
    interface FakeScript {
      attrs: Map<string, string>;
      textContent: string;
      removed: boolean;
      setAttribute: (key: string, value: string) => void;
      getAttribute: (key: string) => string | null;
      remove: () => void;
    }
    const appended: FakeScript[] = [];
    let current: FakeScript | null = null;
    const fakeDoc = {
      defaultView: {
        location: { origin: "https://host.example" },
        parent: { document: {} },
      },
      querySelector: (selector: string) =>
        selector.includes("data-perc-canvas-sender-bridge") ? current : null,
      createElement: () => {
        const el: FakeScript = {
          attrs: new Map<string, string>(),
          textContent: "",
          removed: false,
          setAttribute(key: string, value: string) {
            el.attrs.set(key, value);
          },
          getAttribute(key: string) {
            return el.attrs.get(key) ?? null;
          },
          remove() {
            el.removed = true;
            if (current === el) {
              current = null;
            }
          },
        };
        return el;
      },
      head: {
        appendChild: (el: FakeScript) => {
          appended.push(el);
          current = el;
        },
      },
    } as unknown as Document;

    expect(
      injectCanvasSenderBridge(fakeDoc, "https://host.example", [
        { slotId: 1, name: "main" },
      ]),
    ).toBe(true);
    const first = appended[0];
    expect(injectCanvasSenderBridge(fakeDoc, "https://host.example", [
      { slotId: 1, name: "main" },
    ])).toBe(true);
    expect(appended).toHaveLength(1);

    expect(
      injectCanvasSenderBridge(fakeDoc, "https://host.example", [
        { slotId: 2, name: "sidebar" },
      ]),
    ).toBe(true);
    expect(first.removed).toBe(true);
    expect(appended).toHaveLength(2);
    expect(appended[1].textContent).toContain('"slotId":2');
  });

  it("does not let a malformed host/inline-ack envelope settle or render feedback (#9374)", () => {
    const previewDoc = createPreviewDoc(
      `<h1 data-testid="title" data-assembly-field="displaytitle" ` +
        `data-assembly-value="text" contenteditable="true">Alpha</h1>`,
    );
    const origin = "http://localhost:3000";
    const harness = runBridge(
      previewDoc,
      buildCanvasSenderBridgeScript(origin)!,
      origin,
    );
    const title = previewDoc.querySelector(
      '[data-testid="title"]',
    ) as HTMLElement;
    title.textContent = "Beta";
    title.dispatchEvent(new Event("change", { bubbles: true }));
    expect(harness.posted).toHaveLength(1);

    const validAck = createCanvasMessage("host/inline-ack", {
      fieldName: "displaytitle",
      status: "saved",
    });
    const withPayload = (payload: unknown) => ({ ...validAck, payload });
    const badEnvelopes: unknown[] = [
      { ...validAck, channel: "other" },
      { ...validAck, version: 2 },
      { ...validAck, direction: "canvas->host" },
      { ...validAck, type: "host/other" },
      withPayload({ fieldName: "", status: "saved" }),
      withPayload({ fieldName: "displaytitle", status: "pending" }),
      withPayload({
        fieldName: "displaytitle",
        status: "saved",
        contentId: 7,
      }),
      withPayload({ fieldName: "displaytitle", status: "saved", message: 9 }),
      withPayload(null),
      "not-an-object",
    ];
    for (const data of badEnvelopes) {
      harness.dispatchMessage({
        origin,
        source: harness.hostWindow,
        data,
      });
    }
    expect(
      previewDoc.querySelector('[data-testid="assembly-inline-ack"]'),
    ).toBeNull();

    // The pending value was not ack-settled, so a retry still posts.
    title.textContent = "Gamma";
    title.dispatchEvent(new Event("change", { bubbles: true }));
    expect(harness.posted).toHaveLength(2);
    harness.dispose();
  });

  it("mirrors host/select and host/hover onto annotated nodes without clobbering each other (#9487)", () => {
    const previewDoc = createPreviewDoc(
      `<div data-region-id="content" data-testid="region">` +
        `<div data-widget-id="w1" data-testid="widget"><span>Hero</span></div>` +
        `<div data-widget-id="w2" data-testid="widget-2"><span>Text</span></div>` +
        `</div>`,
    );
    const origin = "http://localhost:3000";
    const harness = runBridge(
      previewDoc,
      buildCanvasSenderBridgeScript(origin)!,
      origin,
    );
    const region = previewDoc.querySelector(
      '[data-testid="region"]',
    ) as HTMLElement;
    const widget = previewDoc.querySelector(
      '[data-testid="widget"]',
    ) as HTMLElement;
    const widget2 = previewDoc.querySelector(
      '[data-testid="widget-2"]',
    ) as HTMLElement;
    const send = (data: unknown) =>
      harness.dispatchMessage({ origin, source: harness.hostWindow, data });

    // host/select stamps the widget node with attribute + class and the
    // injected highlight stylesheet; the region stays unstamped.
    send(
      createCanvasMessage("host/select", {
        target: { kind: "widget", regionId: "content", widgetId: "w1" },
      }),
    );
    expect(widget.getAttribute(CANVAS_HOST_SELECTED_ATTRIBUTE)).toBe("true");
    expect(widget.classList.contains(CANVAS_HOST_SELECTED_CLASS)).toBe(true);
    expect(region.getAttribute(CANVAS_HOST_SELECTED_ATTRIBUTE)).toBeNull();
    expect(
      previewDoc.querySelector("style[data-perc-canvas-host-highlight]"),
    ).toBeTruthy();

    // host/hover stamps independently: selection survives a hover elsewhere.
    send(
      createCanvasMessage("host/hover", {
        target: { kind: "region", regionId: "content" },
      }),
    );
    expect(region.getAttribute(CANVAS_HOST_HOVERED_ATTRIBUTE)).toBe("true");
    expect(region.classList.contains(CANVAS_HOST_HOVERED_CLASS)).toBe(true);
    expect(widget.getAttribute(CANVAS_HOST_SELECTED_ATTRIBUTE)).toBe("true");

    // A new selection clears the previous one only.
    send(
      createCanvasMessage("host/select", {
        target: { kind: "widget", regionId: "content", widgetId: "w2" },
      }),
    );
    expect(widget.getAttribute(CANVAS_HOST_SELECTED_ATTRIBUTE)).toBeNull();
    expect(widget.classList.contains(CANVAS_HOST_SELECTED_CLASS)).toBe(false);
    expect(widget2.getAttribute(CANVAS_HOST_SELECTED_ATTRIBUTE)).toBe("true");
    expect(region.getAttribute(CANVAS_HOST_HOVERED_ATTRIBUTE)).toBe("true");

    // Null clears: hover null keeps selection, select null clears all.
    send(createCanvasMessage("host/hover", { target: null }));
    expect(region.getAttribute(CANVAS_HOST_HOVERED_ATTRIBUTE)).toBeNull();
    expect(widget2.getAttribute(CANVAS_HOST_SELECTED_ATTRIBUTE)).toBe("true");
    send(createCanvasMessage("host/select", { target: null }));
    expect(widget2.getAttribute(CANVAS_HOST_SELECTED_ATTRIBUTE)).toBeNull();
    expect(previewDoc.querySelector(`[${CANVAS_HOST_SELECTED_ATTRIBUTE}]`)).toBeNull();
    expect(previewDoc.querySelector(`[${CANVAS_HOST_HOVERED_ATTRIBUTE}]`)).toBeNull();
    harness.dispose();
  });

  it("mirrors host/select onto slot and field targets (#9487)", () => {
    const previewDoc = createPreviewDoc(
      `<div data-assembly-slot-id="7" data-assembly-relationship-id="88" data-testid="slot"><b>Pick</b></div>` +
        `<div class="PsAaSnippet" id='${snippetObjectId(5, 99)}' data-testid="snippet"><span>Hero</span></div>` +
        `<h1 data-testid="title" data-assembly-field="displaytitle" data-assembly-value="text">Welcome</h1>`,
    );
    const origin = "http://localhost:3000";
    const harness = runBridge(
      previewDoc,
      buildCanvasSenderBridgeScript(origin)!,
      origin,
    );
    const send = (data: unknown) =>
      harness.dispatchMessage({ origin, source: harness.hostWindow, data });
    const slot = previewDoc.querySelector('[data-testid="slot"]') as HTMLElement;
    const snippet = previewDoc.querySelector(
      '[data-testid="snippet"]',
    ) as HTMLElement;
    const title = previewDoc.querySelector(
      '[data-testid="title"]',
    ) as HTMLElement;

    send(
      createCanvasMessage("host/select", {
        target: { kind: "slot", slotId: 7, relationshipId: 88 },
      }),
    );
    expect(slot.getAttribute(CANVAS_HOST_SELECTED_ATTRIBUTE)).toBe("true");

    send(
      createCanvasMessage("host/select", {
        target: { kind: "slot", slotId: 5, relationshipId: 99 },
      }),
    );
    expect(snippet.getAttribute(CANVAS_HOST_SELECTED_ATTRIBUTE)).toBe("true");
    expect(slot.getAttribute(CANVAS_HOST_SELECTED_ATTRIBUTE)).toBeNull();

    // A less-specific slot target still stamps the resolved slot node.
    send(
      createCanvasMessage("host/select", { target: { kind: "slot", slotId: 5 } }),
    );
    expect(snippet.getAttribute(CANVAS_HOST_SELECTED_ATTRIBUTE)).toBe("true");

    send(
      createCanvasMessage("host/select", {
        target: { kind: "field", fieldName: "displaytitle" },
      }),
    );
    expect(title.getAttribute(CANVAS_HOST_SELECTED_ATTRIBUTE)).toBe("true");
    expect(snippet.getAttribute(CANVAS_HOST_SELECTED_ATTRIBUTE)).toBeNull();
    harness.dispose();
  });

  it("stamps only the owning marker when annotated descendants nest inside a slot or widget (#9487)", () => {
    const previewDoc = createPreviewDoc(
      `<div data-assembly-slot-id="7" data-testid="slot">` +
        `<h1 data-testid="slot-title" data-assembly-field="displaytitle">Title</h1>` +
        `<p data-testid="slot-body" data-assembly-field="body">Body</p>` +
        `</div>` +
        `<div data-region-id="content" data-testid="region">` +
        `<div data-widget-id="w1" data-testid="widget">` +
        `<span data-testid="widget-field" data-assembly-field="caption">Cap</span>` +
        `</div></div>`,
    );
    const origin = "http://localhost:3000";
    const harness = runBridge(
      previewDoc,
      buildCanvasSenderBridgeScript(origin)!,
      origin,
    );
    const send = (data: unknown) =>
      harness.dispatchMessage({ origin, source: harness.hostWindow, data });
    const selected = () =>
      [...previewDoc.querySelectorAll(`[${CANVAS_HOST_SELECTED_ATTRIBUTE}]`)].map(
        (el) => el.getAttribute("data-testid"),
      );

    // Selecting the slot stamps the slot marker only, not the annotated
    // fields nested inside it (Codex review on this change).
    send(
      createCanvasMessage("host/select", {
        target: { kind: "slot", slotId: 7 },
      }),
    );
    expect(selected()).toEqual(["slot"]);

    // Selecting the widget stamps the widget only, not its field child.
    send(
      createCanvasMessage("host/select", {
        target: { kind: "widget", regionId: "content", widgetId: "w1" },
      }),
    );
    expect(selected()).toEqual(["widget"]);

    // Selecting the nested field stamps the field only.
    send(
      createCanvasMessage("host/select", {
        target: { kind: "field", fieldName: "caption" },
      }),
    );
    expect(selected()).toEqual(["widget-field"]);
    harness.dispose();
  });

  it("applies host/viewport onto documentElement dataset and CSS vars (#9487)", () => {
    const previewDoc = createPreviewDoc(`<div data-region-id="content"></div>`);
    const origin = "http://localhost:3000";
    const harness = runBridge(
      previewDoc,
      buildCanvasSenderBridgeScript(origin)!,
      origin,
    );
    const root = previewDoc.documentElement;
    const send = (data: unknown) =>
      harness.dispatchMessage({ origin, source: harness.hostWindow, data });

    send(
      createCanvasMessage("host/viewport", {
        presetId: "tablet",
        width: 768,
        height: 1024,
      }),
    );
    expect(root.getAttribute(CANVAS_HOST_VIEWPORT_PRESET_ATTRIBUTE)).toBe(
      "tablet",
    );
    expect(root.getAttribute(CANVAS_HOST_VIEWPORT_WIDTH_ATTRIBUTE)).toBe("768");
    expect(root.getAttribute(CANVAS_HOST_VIEWPORT_HEIGHT_ATTRIBUTE)).toBe(
      "1024",
    );
    expect(
      root.style.getPropertyValue(CANVAS_HOST_VIEWPORT_WIDTH_PROPERTY),
    ).toBe("768px");
    expect(
      root.style.getPropertyValue(CANVAS_HOST_VIEWPORT_HEIGHT_PROPERTY),
    ).toBe("1024px");

    // Custom without a height clears the previous height markers.
    send(
      createCanvasMessage("host/viewport", { presetId: "custom", width: 1024 }),
    );
    expect(root.getAttribute(CANVAS_HOST_VIEWPORT_PRESET_ATTRIBUTE)).toBe(
      "custom",
    );
    expect(root.getAttribute(CANVAS_HOST_VIEWPORT_WIDTH_ATTRIBUTE)).toBe(
      "1024",
    );
    expect(root.getAttribute(CANVAS_HOST_VIEWPORT_HEIGHT_ATTRIBUTE)).toBeNull();
    expect(
      root.style.getPropertyValue(CANVAS_HOST_VIEWPORT_HEIGHT_PROPERTY),
    ).toBe("");
    harness.dispose();
  });

  it("ignores untrusted and malformed host/select, host/hover, and host/viewport envelopes (#9487)", () => {
    const previewDoc = createPreviewDoc(
      `<div data-region-id="content" data-testid="region">` +
        `<div data-widget-id="w1" data-testid="widget">Hero</div></div>`,
    );
    const origin = "http://localhost:3000";
    const harness = runBridge(
      previewDoc,
      buildCanvasSenderBridgeScript(origin)!,
      origin,
    );
    const widget = previewDoc.querySelector(
      '[data-testid="widget"]',
    ) as HTMLElement;
    const root = previewDoc.documentElement;
    const validSelect = createCanvasMessage("host/select", {
      target: { kind: "widget", regionId: "content", widgetId: "w1" },
    });
    const validViewport = createCanvasMessage("host/viewport", {
      presetId: "mobile",
      width: 375,
      height: 812,
    });

    // Wrong origin, wrong source window.
    harness.dispatchMessage({
      origin: "https://evil.example",
      source: harness.hostWindow,
      data: validSelect,
    });
    harness.dispatchMessage({ origin, source: {}, data: validSelect });
    harness.dispatchMessage({
      origin: "https://evil.example",
      source: harness.hostWindow,
      data: validViewport,
    });

    const withPayload = (base: object, payload: unknown) => ({
      ...base,
      payload,
    });
    const malformed: unknown[] = [
      { ...validSelect, channel: "other" },
      { ...validSelect, version: 2 },
      { ...validSelect, direction: "canvas->host" },
      { ...validSelect, type: "host/other" },
      withPayload(validSelect, {}),
      withPayload(validSelect, { target: { kind: "bogus" } }),
      withPayload(validSelect, {
        target: { kind: "region", regionId: "  " },
      }),
      withPayload(validSelect, {
        target: { kind: "widget", regionId: "content" },
      }),
      withPayload(validSelect, {
        target: { kind: "slot", slotId: 0 },
      }),
      withPayload(validSelect, {
        target: { kind: "slot", slotId: 1.5 },
      }),
      withPayload(validSelect, {
        target: { kind: "slot", slotId: "7" },
      }),
      withPayload(validSelect, {
        target: { kind: "field", fieldName: "" },
      }),
      withPayload(validSelect, {
        target: { kind: "region", regionId: "content", extra: true },
      }),
      withPayload(validSelect, null),
      withPayload(validViewport, { presetId: "desktop", width: 999 }),
      withPayload(validViewport, { presetId: "custom", width: 100 }),
      withPayload(validViewport, { presetId: "bogus", width: 800 }),
      withPayload(validViewport, {
        presetId: "custom",
        width: 800,
        height: "600",
      }),
      withPayload(validViewport, null),
      "not-an-object",
    ];
    for (const data of malformed) {
      harness.dispatchMessage({ origin, source: harness.hostWindow, data });
    }

    expect(widget.getAttribute(CANVAS_HOST_SELECTED_ATTRIBUTE)).toBeNull();
    expect(widget.getAttribute(CANVAS_HOST_HOVERED_ATTRIBUTE)).toBeNull();
    expect(root.getAttribute(CANVAS_HOST_VIEWPORT_PRESET_ATTRIBUTE)).toBeNull();
    expect(
      root.style.getPropertyValue(CANVAS_HOST_VIEWPORT_WIDTH_PROPERTY),
    ).toBe("");
    harness.dispose();
  });

  it("cleans host highlights, viewport markers, stylesheet, and listeners on dispose (#9487)", () => {
    const previewDoc = createPreviewDoc(
      `<div data-region-id="content" data-testid="region">` +
        `<div data-widget-id="w1" data-testid="widget">Hero</div></div>`,
    );
    const origin = "http://localhost:3000";
    const harness = runBridge(
      previewDoc,
      buildCanvasSenderBridgeScript(origin)!,
      origin,
    );
    const widget = previewDoc.querySelector(
      '[data-testid="widget"]',
    ) as HTMLElement;
    const root = previewDoc.documentElement;
    harness.dispatchMessage({
      origin,
      source: harness.hostWindow,
      data: createCanvasMessage("host/select", {
        target: { kind: "widget", regionId: "content", widgetId: "w1" },
      }),
    });
    harness.dispatchMessage({
      origin,
      source: harness.hostWindow,
      data: createCanvasMessage("host/hover", {
        target: { kind: "widget", regionId: "content", widgetId: "w1" },
      }),
    });
    harness.dispatchMessage({
      origin,
      source: harness.hostWindow,
      data: createCanvasMessage("host/viewport", {
        presetId: "desktop",
        width: 1280,
        height: 800,
      }),
    });
    expect(widget.getAttribute(CANVAS_HOST_SELECTED_ATTRIBUTE)).toBe("true");
    expect(
      previewDoc.querySelector("style[data-perc-canvas-host-highlight]"),
    ).toBeTruthy();
    expect(root.getAttribute(CANVAS_HOST_VIEWPORT_PRESET_ATTRIBUTE)).toBe(
      "desktop",
    );

    harness.dispose();
    expect(widget.getAttribute(CANVAS_HOST_SELECTED_ATTRIBUTE)).toBeNull();
    expect(widget.classList.contains(CANVAS_HOST_SELECTED_CLASS)).toBe(false);
    expect(widget.getAttribute(CANVAS_HOST_HOVERED_ATTRIBUTE)).toBeNull();
    expect(widget.classList.contains(CANVAS_HOST_HOVERED_CLASS)).toBe(false);
    expect(
      previewDoc.querySelector("style[data-perc-canvas-host-highlight]"),
    ).toBeNull();
    expect(root.getAttribute(CANVAS_HOST_VIEWPORT_PRESET_ATTRIBUTE)).toBeNull();
    expect(root.getAttribute(CANVAS_HOST_VIEWPORT_WIDTH_ATTRIBUTE)).toBeNull();
    expect(root.getAttribute(CANVAS_HOST_VIEWPORT_HEIGHT_ATTRIBUTE)).toBeNull();
    expect(
      root.style.getPropertyValue(CANVAS_HOST_VIEWPORT_WIDTH_PROPERTY),
    ).toBe("");

    // The message listener is gone: a later host/select stamps nothing.
    harness.dispatchMessage({
      origin,
      source: harness.hostWindow,
      data: createCanvasMessage("host/select", {
        target: { kind: "widget", regionId: "content", widgetId: "w1" },
      }),
    });
    expect(widget.getAttribute(CANVAS_HOST_SELECTED_ATTRIBUTE)).toBeNull();
  });
});
