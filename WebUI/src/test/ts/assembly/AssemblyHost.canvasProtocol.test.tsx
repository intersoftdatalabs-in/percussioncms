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

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AssemblyHost,
  type PageOverrideContext,
} from "../../../main/ts/assembly/AssemblyHost";
import type { PageLayoutStyleOverridesWire } from "../../../main/ts/api/pages/pagesApi";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";
import type { ContentTypeFieldSummary } from "../../../main/ts/api/developer/types";
import {
  createCanvasMessage,
  type CanvasMessage,
} from "../../../main/ts/visualCanvas";

const pageSchema: ContentTypeFieldSummary[] = [
  { name: "displaytitle", label: "Title", control: "sys_EditBox", required: true },
  { name: "notes", label: "Notes", control: "sys_TextArea" },
];

function pageFields(title = "Welcome"): ItemEditorFields {
  return {
    contentId: "42",
    contentType: "percPage",
    name: "Home",
    checkoutUser: "Admin",
    revision: 3,
    fields: [
      { name: "displaytitle", value: title },
      { name: "notes", value: "Notes body" },
    ],
  };
}

function pageDocument(): PageLayoutStyleOverridesWire {
  return {
    id: "42",
    name: "Home",
    siteName: "SiteA",
    folderPath: "/About/",
    templateName: "Generic",
    head: '<meta name="generator" content="perc">',
    body: [
      {
        name: "Main",
        type: "PAGE",
        editable: true,
        widgets: [
          { id: "w2", name: "Hero", type: "hero", editable: true },
          { id: "w3", name: "Text", type: "text", editable: true },
        ],
      },
      {
        name: "Sidebar",
        type: "PAGE",
        editable: true,
        widgets: [
          { id: "w9", name: "Side", type: "side", editable: true },
        ],
      },
      {
        name: "Header",
        type: "PAGE",
        editable: false,
        widgets: [
          { id: "w1", name: "Template banner", type: "banner", editable: false },
        ],
      },
    ],
  };
}

function baseProps(
  overrides: React.ComponentProps<typeof AssemblyHost> = {},
): React.ComponentProps<typeof AssemblyHost> {
  const context: PageOverrideContext = {
    page: pageDocument(),
    theme: "perc-default",
  };
  return {
    fetchPreview: vi.fn().mockResolvedValue({
      previewUrl: "/assembler/render?sys_contentid=42&sys_template=7",
      contentId: 42,
      templateId: 7,
      revision: 1,
    }),
    loadTemplates: vi.fn().mockResolvedValue([
      {
        name: "rffPgGeneric",
        label: "Generic Page",
        url: "../assembler/render?sys_template=7",
        sortRank: 0,
        type: "MENUITEM",
      },
    ]),
    checkout: vi.fn().mockResolvedValue(undefined),
    loadFields: vi.fn().mockResolvedValue(pageFields()),
    loadType: vi.fn().mockResolvedValue({ fields: pageSchema }),
    loadCanvas: vi.fn().mockResolvedValue({
      ownerId: 42,
      templateId: 7,
      slots: [],
    }),
    loadTransitions: vi.fn().mockResolvedValue({
      stateName: "Draft",
      transitionTriggers: [],
    }),
    loadPageOverrides: vi.fn().mockResolvedValue(context),
    savePageOverrides: vi
      .fn()
      .mockImplementation(async (_id: number | string, overrides: object) => ({
        ...pageDocument(),
        ...overrides,
      })),
    loadLayoutWidgets: vi.fn().mockResolvedValue([
      { id: "quote-def", name: "Quote", type: "system" },
      { id: "image-def", name: "Image", type: "image" },
    ]),
    // Server drop criteria (#9844): page widgets accept images, so
    // canvas asset drops place as before.
    loadAssetWidgetDropCriteria: vi.fn().mockResolvedValue([
      { widgetId: "w2", supportedCtypes: ["percImageAsset"] },
    ]),
    ...overrides,
  };
}

function renderHost(
  props: React.ComponentProps<typeof AssemblyHost>,
): void {
  render(
    <MemoryRouter initialEntries={["/assembly?contentId=42&templateId=7"]}>
      <Routes>
        <Route path="/assembly" element={<AssemblyHost {...props} />} />
      </Routes>
    </MemoryRouter>,
  );
}

function dispatchCanvasMessage(
  frame: HTMLIFrameElement,
  message: CanvasMessage,
  options: { origin?: string; source?: unknown } = {},
): void {
  window.dispatchEvent(
    new MessageEvent("message", {
      data: message,
      origin: options.origin ?? window.location.origin,
      source: "source" in options ? (options.source as Window) : frame.contentWindow,
    }),
  );
}

function inlineAckCalls(
  postMessage: ReturnType<typeof vi.spyOn>,
): Array<Record<string, unknown>> {
  return (
    postMessage.mock.calls as Array<[Record<string, unknown>, string]>
  )
    .map(([message]) => message)
    .filter((message) => message.type === "host/inline-ack");
}

function createPreviewDoc(): Document {
  const doc = document.implementation.createHTMLDocument("preview");
  doc.body.innerHTML =
    `<h1 data-perc-field="displaytitle">Welcome</h1>` +
    `<p data-perc-field="notes">Notes body</p>`;
  return doc;
}

describe("AssemblyHost canvas protocol wiring (#9405)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("persists canvas/inline-commit, replies host/inline-ack saved/rejected, and rejects bad origin/source", async () => {
    const previewDoc = createPreviewDoc();
    let savedTitle = "Welcome";
    const saveFields = vi.fn().mockImplementation(
      async (_itemId: string, payload: ItemEditorFields) => {
        const rows = payload.fields.map((row) =>
          row.name === "displaytitle"
            ? { ...row, value: savedTitle }
            : row,
        );
        return { ...payload, fields: rows };
      },
    );
    const loadFields = vi.fn().mockImplementation(async () => pageFields(savedTitle));
    renderHost(
      baseProps({
        getPreviewDocument: () => previewDoc,
        saveFields,
        loadFields,
      }),
    );
    const frame = (await waitFor(() =>
      screen.getByTestId("assembly-preview-frame"),
    )) as HTMLIFrameElement;
    const postMessage = vi.spyOn(frame.contentWindow as Window, "postMessage");
    await waitFor(() => {
      const node = previewDoc.querySelector(
        '[data-assembly-field="displaytitle"]',
      );
      expect(node).toBeTruthy();
    });

    savedTitle = "Updated welcome";
    dispatchCanvasMessage(
      frame,
      createCanvasMessage("canvas/inline-commit", {
        fieldName: "displaytitle",
        value: "Updated welcome",
        kind: "text",
      }),
    );
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    const savedPayload = saveFields.mock.calls[0]?.[1] as ItemEditorFields;
    expect(
      savedPayload.fields.find((row) => row.name === "displaytitle")?.value,
    ).toBe("Updated welcome");
    await waitFor(() => {
      const acks = inlineAckCalls(postMessage);
      expect(
        acks.some(
          (message) =>
            (message.payload as Record<string, unknown>).status === "saved" &&
            (message.payload as Record<string, unknown>).fieldName ===
              "displaytitle",
        ),
      ).toBe(true);
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-field-notice").textContent,
      ).toContain("Fields saved");
    });

    // Required field blanked: rejected ack, no extra PUT, previous value restored.
    const saveCount = saveFields.mock.calls.length;
    dispatchCanvasMessage(
      frame,
      createCanvasMessage("canvas/inline-commit", {
        fieldName: "displaytitle",
        value: "   ",
        kind: "text",
      }),
    );
    await waitFor(() => {
      const acks = inlineAckCalls(postMessage);
      expect(
        acks.some(
          (message) =>
            (message.payload as Record<string, unknown>).status === "rejected",
        ),
      ).toBe(true);
    });
    expect(saveFields.mock.calls.length).toBe(saveCount);
    expect(
      previewDoc.querySelector('[data-assembly-field="displaytitle"]')
        ?.textContent,
    ).toBe("Updated welcome");

    // Unknown field: rejected ack without touching the fields PUT.
    dispatchCanvasMessage(
      frame,
      createCanvasMessage("canvas/inline-commit", {
        fieldName: "notAField",
        value: "Nope",
        kind: "text",
      }),
    );
    await waitFor(() => {
      expect(
        inlineAckCalls(postMessage).filter(
          (message) =>
            (message.payload as Record<string, unknown>).fieldName ===
            "notAField",
        ),
      ).toHaveLength(1);
    });

    // Wrong origin and wrong source are ignored before any host handling.
    const ackCount = inlineAckCalls(postMessage).length;
    dispatchCanvasMessage(
      frame,
      createCanvasMessage("canvas/inline-commit", {
        fieldName: "notes",
        value: "Evil",
      }),
      { origin: "https://evil.example" },
    );
    dispatchCanvasMessage(
      frame,
      createCanvasMessage("canvas/inline-commit", {
        fieldName: "notes",
        value: "Other source",
      }),
      { source: {} },
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(inlineAckCalls(postMessage).length).toBe(ackCount);
    expect(saveFields.mock.calls.length).toBe(saveCount);
  });

  it("wires canvas/drop-target and canvas/drop for unlocked regions and rejects locked regions", async () => {
    renderHost(baseProps());
    const frame = (await waitFor(() =>
      screen.getByTestId("assembly-preview-frame"),
    )) as HTMLIFrameElement;
    fireEvent.click(screen.getByTestId("assembly-mode-tab-layout"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-page-regions")).toBeTruthy();
    });

    // Unlocked drop target advertises on the host; locked target clears it.
    dispatchCanvasMessage(
      frame,
      createCanvasMessage("canvas/drop-target", {
        target: { kind: "region", regionId: "Main" },
        position: "inside",
      }),
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-host").getAttribute(
          "data-canvas-drop-target",
        ),
      ).toContain("Main");
    });
    dispatchCanvasMessage(
      frame,
      createCanvasMessage("canvas/drop-target", {
        target: { kind: "region", regionId: "Header" },
        position: "inside",
      }),
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-host").getAttribute(
          "data-canvas-drop-target",
        ),
      ).toBeNull();
    });

    // Dropping a widget definition on an unlocked region adds it.
    dispatchCanvasMessage(
      frame,
      createCanvasMessage("canvas/drop", {
        target: { kind: "region", regionId: "Main" },
        position: "inside",
        item: { kind: "widget", definitionId: "quote-def", name: "Quote" },
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("assembly-region-widget-Main-2").textContent)
        .toContain("Quote");
    });

    // Dropping a shared asset places an asset-backed widget.
    dispatchCanvasMessage(
      frame,
      createCanvasMessage("canvas/drop", {
        target: { kind: "region", regionId: "Main" },
        position: "inside",
        item: {
          kind: "asset",
          path: "Assets/SiteA/hero.jpg",
          name: "hero.jpg",
        },
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("assembly-region-widget-Main-3").textContent)
        .toContain("hero.jpg");
    });

    // Locked region rejects the drop and names the locked hint.
    const before = screen.getAllByTestId(/^assembly-region-widget-Header-/).length;
    dispatchCanvasMessage(
      frame,
      createCanvasMessage("canvas/drop", {
        target: { kind: "region", regionId: "Header" },
        position: "inside",
        item: { kind: "widget", definitionId: "quote-def", name: "Quote" },
      }),
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-layout-override-notice").textContent,
      ).toMatch(/Locked by the page template/);
    });
    expect(
      screen.getAllByTestId(/^assembly-region-widget-Header-/).length,
    ).toBe(before);

    // Locked-region canvas/drop-target never advertises a target either.
    dispatchCanvasMessage(
      frame,
      createCanvasMessage("canvas/drop-target", {
        target: { kind: "region", regionId: "Header" },
        position: "inside",
      }),
    );
    expect(
      screen.getByTestId("assembly-host").getAttribute("data-canvas-drop-target"),
    ).toBeNull();
  });

  it("commits a snippet inline edit to the snippet item, not the page (#9439)", async () => {
    const previewDoc = document.implementation.createHTMLDocument("preview");
    previewDoc.body.innerHTML =
      `<h1 data-perc-field="displaytitle">Welcome</h1>` +
      `<p data-perc-field="notes">Notes body</p>` +
      `<span data-perc-field="displaytitle" data-assembly-content-id="77">Snippet title</span>`;
    const snippetFields: ItemEditorFields = {
      contentId: "77",
      contentType: "percPage",
      name: "Snippet",
      checkoutUser: "Admin",
      revision: 1,
      fields: [
        { name: "displaytitle", value: "Snippet title" },
        { name: "notes", value: "Snippet notes" },
      ],
    };
    const saveFields = vi.fn().mockImplementation(
      async (_itemId: string, payload: ItemEditorFields) => payload,
    );
    const loadFields = vi.fn().mockImplementation(async (itemId: string) =>
      itemId === "77" ? snippetFields : pageFields(),
    );
    renderHost(
      baseProps({
        getPreviewDocument: () => previewDoc,
        saveFields,
        loadFields,
      }),
    );
    const frame = (await waitFor(() =>
      screen.getByTestId("assembly-preview-frame"),
    )) as HTMLIFrameElement;
    const postMessage = vi.spyOn(frame.contentWindow as Window, "postMessage");
    await waitFor(() => {
      const snippetNode = previewDoc.querySelector(
        '[data-assembly-content-id="77"]',
      );
      expect(snippetNode).toBeTruthy();
      expect(snippetNode?.getAttribute("data-assembly-field")).toBe(
        "displaytitle",
      );
    });

    dispatchCanvasMessage(
      frame,
      createCanvasMessage("canvas/inline-commit", {
        fieldName: "displaytitle",
        value: "Snippet updated",
        kind: "text",
        contentId: "77",
      }),
    );
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalledWith(
        "77",
        expect.objectContaining({
          fields: expect.arrayContaining([
            expect.objectContaining({
              name: "displaytitle",
              value: "Snippet updated",
            }),
          ]),
        }),
      );
    });
    expect(
      saveFields.mock.calls.some(([itemId]) => itemId === "42"),
    ).toBe(false);
    await waitFor(() => {
      const acks = inlineAckCalls(postMessage).filter(
        (message) =>
          (message.payload as Record<string, unknown>).contentId === "77",
      );
      expect(acks).toHaveLength(1);
      expect(
        (acks[0].payload as Record<string, unknown>).status,
      ).toBe("saved");
    });
    // The snippet node keeps its saved value; the page node is untouched.
    await waitFor(() => {
      expect(
        previewDoc.querySelector('[data-assembly-content-id="77"]')
          ?.textContent,
      ).toBe("Snippet updated");
    });
    expect(
      previewDoc.querySelector(
        '[data-assembly-field="displaytitle"]:not([data-assembly-content-id="77"])',
      )?.textContent,
    ).toBe("Welcome");
  });

  it("saves a snippet field absent from the page fields through the snippet payload (#9439 round 2)", async () => {
    const previewDoc = document.implementation.createHTMLDocument("preview");
    previewDoc.body.innerHTML =
      `<h1 data-perc-field="displaytitle">Welcome</h1>` +
      `<p data-perc-field="notes">Notes body</p>` +
      `<p data-perc-field="snippetbody" data-assembly-content-id="77">Snippet body</p>`;
    const snippetFields: ItemEditorFields = {
      contentId: "77",
      contentType: "percSnippet",
      name: "Snippet",
      checkoutUser: "Admin",
      revision: 1,
      fields: [{ name: "snippetbody", value: "Snippet body" }],
    };
    const snippetSchema: ContentTypeFieldSummary[] = [
      { name: "snippetbody", label: "Snippet body", control: "sys_TextArea" },
    ];
    const saveFields = vi.fn().mockImplementation(
      async (_itemId: string, payload: ItemEditorFields) => payload,
    );
    const loadFields = vi.fn().mockImplementation(async (itemId: string) =>
      itemId === "77" ? snippetFields : pageFields(),
    );
    const loadType = vi.fn().mockImplementation(async (typeName: string) =>
      typeName === "percSnippet"
        ? { fields: snippetSchema }
        : { fields: pageSchema },
    );
    renderHost(
      baseProps({
        getPreviewDocument: () => previewDoc,
        saveFields,
        loadFields,
        loadType,
      }),
    );
    const frame = (await waitFor(() =>
      screen.getByTestId("assembly-preview-frame"),
    )) as HTMLIFrameElement;
    const postMessage = vi.spyOn(frame.contentWindow as Window, "postMessage");
    await waitFor(() => {
      expect(
        previewDoc.querySelector('[data-assembly-field="displaytitle"]'),
      ).toBeTruthy();
    });

    // snippetbody exists only on the snippet item: the old page-field
    // lookup rejected it, the owner-field lookup must save it to 77.
    dispatchCanvasMessage(
      frame,
      createCanvasMessage("canvas/inline-commit", {
        fieldName: "snippetbody",
        value: "Updated snippet body",
        kind: "longtext",
        contentId: "77",
      }),
    );
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalledWith(
        "77",
        expect.objectContaining({
          fields: expect.arrayContaining([
            expect.objectContaining({
              name: "snippetbody",
              value: "Updated snippet body",
            }),
          ]),
        }),
      );
    });
    expect(
      saveFields.mock.calls.some(([itemId]) => itemId === "42"),
    ).toBe(false);
    await waitFor(() => {
      const acks = inlineAckCalls(postMessage).filter(
        (message) =>
          (message.payload as Record<string, unknown>).contentId === "77" &&
          (message.payload as Record<string, unknown>).fieldName ===
            "snippetbody",
      );
      expect(acks).toHaveLength(1);
      expect(
        (acks[0].payload as Record<string, unknown>).status,
      ).toBe("saved");
    });
  });

  it("validates a same-named snippet field against the snippet kind/read-only, not the page field (#9439 round 2)", async () => {
    const previewDoc = document.implementation.createHTMLDocument("preview");
    previewDoc.body.innerHTML =
      `<h1 data-perc-field="displaytitle">Welcome</h1>` +
      `<p data-perc-field="notes">Notes body</p>` +
      `<span data-perc-field="displaytitle" data-assembly-content-id="77">Snippet title</span>` +
      `<span data-perc-field="displaytitle" data-assembly-content-id="78">Locked snippet title</span>`;
    const snippetNumberFields: ItemEditorFields = {
      contentId: "77",
      contentType: "percSnippet",
      name: "Snippet",
      checkoutUser: "Admin",
      revision: 1,
      fields: [{ name: "displaytitle", value: "7" }],
    };
    const snippetLockedFields: ItemEditorFields = {
      contentId: "78",
      contentType: "percSnippetLocked",
      name: "Locked snippet",
      checkoutUser: "Admin",
      revision: 1,
      fields: [{ name: "displaytitle", value: "Locked snippet title" }],
    };
    const saveFields = vi.fn().mockImplementation(
      async (_itemId: string, payload: ItemEditorFields) => payload,
    );
    const loadFields = vi.fn().mockImplementation(async (itemId: string) => {
      if (itemId === "77") {
        return snippetNumberFields;
      }
      if (itemId === "78") {
        return snippetLockedFields;
      }
      return pageFields();
    });
    const loadType = vi.fn().mockImplementation(async (typeName: string) => {
      if (typeName === "percSnippet") {
        return {
          fields: [
            {
              name: "displaytitle",
              label: "Title",
              control: "sys_EditBox",
              dataType: "integer",
            },
          ] as ContentTypeFieldSummary[],
        };
      }
      if (typeName === "percSnippetLocked") {
        return {
          fields: [
            {
              name: "displaytitle",
              label: "Title",
              control: "sys_EditBox",
              readOnly: true,
            },
          ] as ContentTypeFieldSummary[],
        };
      }
      return { fields: pageSchema };
    });
    renderHost(
      baseProps({
        getPreviewDocument: () => previewDoc,
        saveFields,
        loadFields,
        loadType,
      }),
    );
    const frame = (await waitFor(() =>
      screen.getByTestId("assembly-preview-frame"),
    )) as HTMLIFrameElement;
    const postMessage = vi.spyOn(frame.contentWindow as Window, "postMessage");
    await waitFor(() => {
      expect(
        previewDoc.querySelector('[data-assembly-content-id="78"]'),
      ).toBeTruthy();
    });

    // The snippet displaytitle is a whole number (the page one is required
    // text): a non-numeric snippet commit must be refused under the
    // snippet kind, never saved through the page text validation.
    dispatchCanvasMessage(
      frame,
      createCanvasMessage("canvas/inline-commit", {
        fieldName: "displaytitle",
        value: "not-a-number",
        kind: "text",
        contentId: "77",
      }),
    );
    await waitFor(() => {
      expect(
        inlineAckCalls(postMessage).some(
          (message) =>
            (message.payload as Record<string, unknown>).contentId ===
              "77" &&
            (message.payload as Record<string, unknown>).status ===
              "rejected",
        ),
      ).toBe(true);
    });
    expect(
      saveFields.mock.calls.some(([itemId]) => itemId === "77"),
    ).toBe(false);
    // The refused restore is owner-keyed: the page node keeps its value.
    expect(
      previewDoc.querySelector(
        '[data-assembly-field="displaytitle"]:not([data-assembly-content-id="77"]):not([data-assembly-content-id="78"])',
      )?.textContent,
    ).toBe("Welcome");

    // A valid whole number saves to the snippet with the snippet dataType.
    dispatchCanvasMessage(
      frame,
      createCanvasMessage("canvas/inline-commit", {
        fieldName: "displaytitle",
        value: "42",
        kind: "text",
        contentId: "77",
      }),
    );
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalledWith(
        "77",
        expect.objectContaining({
          fields: expect.arrayContaining([
            expect.objectContaining({
              name: "displaytitle",
              value: "42",
              dataType: "integer",
            }),
          ]),
        }),
      );
    });

    // The locked snippet's read-only displaytitle rejects even though the
    // page displaytitle is writable.
    dispatchCanvasMessage(
      frame,
      createCanvasMessage("canvas/inline-commit", {
        fieldName: "displaytitle",
        value: "Hacked title",
        kind: "text",
        contentId: "78",
      }),
    );
    await waitFor(() => {
      expect(
        inlineAckCalls(postMessage).some(
          (message) =>
            (message.payload as Record<string, unknown>).contentId ===
              "78" &&
            (message.payload as Record<string, unknown>).status ===
              "rejected",
        ),
      ).toBe(true);
    });
    expect(
      saveFields.mock.calls.some(([itemId]) => itemId === "78"),
    ).toBe(false);
    expect(
      saveFields.mock.calls.some(([itemId]) => itemId === "42"),
    ).toBe(false);
  });

  it("rejects a snippet inline commit when the owner schema cannot be loaded (#9453)", async () => {
    const previewDoc = document.implementation.createHTMLDocument("preview");
    previewDoc.body.innerHTML =
      `<h1 data-perc-field="displaytitle">Welcome</h1>` +
      `<p data-perc-field="notes">Notes body</p>` +
      `<span data-perc-field="displaytitle" data-assembly-content-id="77">Snippet 77</span>` +
      `<span data-perc-field="displaytitle" data-assembly-content-id="78">Snippet 78</span>` +
      `<span data-perc-field="displaytitle" data-assembly-content-id="79">Snippet 79</span>`;
    const snippetPayload = (
      contentId: string,
      contentType: string,
      title: string,
    ): ItemEditorFields => ({
      contentId,
      contentType,
      name: `Snippet ${contentId}`,
      checkoutUser: "Admin",
      revision: 1,
      fields: [{ name: "displaytitle", value: title }],
    });
    const loadFields = vi.fn().mockImplementation(async (itemId: string) => {
      if (itemId === "77") {
        return snippetPayload("77", "percSnippetFail", "Snippet 77");
      }
      if (itemId === "78") {
        return snippetPayload("78", "percSnippetNoFields", "Snippet 78");
      }
      if (itemId === "79") {
        return snippetPayload("79", "", "Snippet 79");
      }
      return pageFields();
    });
    const loadType = vi.fn().mockImplementation(async (typeName: string) => {
      if (typeName === "percSnippetFail") {
        throw new Error("schema unavailable");
      }
      if (typeName === "percSnippetNoFields") {
        return {};
      }
      return { fields: pageSchema };
    });
    const saveFields = vi.fn().mockImplementation(
      async (_itemId: string, payload: ItemEditorFields) => payload,
    );
    renderHost(
      baseProps({
        getPreviewDocument: () => previewDoc,
        saveFields,
        loadFields,
        loadType,
      }),
    );
    const frame = (await waitFor(() =>
      screen.getByTestId("assembly-preview-frame"),
    )) as HTMLIFrameElement;
    const postMessage = vi.spyOn(frame.contentWindow as Window, "postMessage");
    await waitFor(() => {
      expect(screen.getByTestId("assembly-field-chip-displaytitle")).toBeTruthy();
    });

    for (const ownerId of ["77", "78", "79"]) {
      dispatchCanvasMessage(
        frame,
        createCanvasMessage("canvas/inline-commit", {
          fieldName: "displaytitle",
          value: `Changed ${ownerId}`,
          kind: "text",
          contentId: ownerId,
        }),
      );
      await waitFor(() => {
        expect(
          inlineAckCalls(postMessage).some(
            (message) =>
              (message.payload as Record<string, unknown>).contentId ===
                ownerId &&
              (message.payload as Record<string, unknown>).status ===
                "rejected",
          ),
        ).toBe(true);
      });
    }
    expect(saveFields).not.toHaveBeenCalled();
    expect(loadType).not.toHaveBeenCalledWith("");
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-field-notice").textContent,
      ).toContain("Could not save fields");
    });
  });

  it("fails closed when the page content-type schema cannot be loaded (#9453)", async () => {
    const previewDoc = createPreviewDoc();
    const loadType = vi.fn().mockRejectedValue(new Error("schema down"));
    renderHost(
      baseProps({
        getPreviewDocument: () => previewDoc,
        loadType,
      }),
    );
    await waitFor(() => {
      expect(loadType).toHaveBeenCalledWith("percPage");
      expect(screen.getByTestId("assembly-field-empty")).toBeTruthy();
    });
    expect(
      screen.queryByTestId("assembly-overlay-field-displaytitle"),
    ).toBeNull();
    expect(
      screen.queryByTestId("assembly-field-chip-displaytitle"),
    ).toBeNull();
    expect(
      (
        screen.getByTestId("assembly-field-save") as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it("restores only the failed commit owner's fields after a failed snippet save (#9439 round 2)", async () => {
    const previewDoc = document.implementation.createHTMLDocument("preview");
    previewDoc.body.innerHTML =
      `<h1 data-perc-field="displaytitle">Welcome</h1>` +
      `<p data-perc-field="notes">Notes body</p>` +
      `<span data-perc-field="displaytitle" data-assembly-content-id="77">Snippet title</span>`;
    const snippetFields: ItemEditorFields = {
      contentId: "77",
      contentType: "percPage",
      name: "Snippet",
      checkoutUser: "Admin",
      revision: 1,
      fields: [
        { name: "displaytitle", value: "Snippet title" },
        { name: "notes", value: "Snippet notes" },
      ],
    };
    const saveFields = vi.fn().mockImplementation(
      async (itemId: string, payload: ItemEditorFields) => {
        if (itemId === "77") {
          throw new Error("snippet save failed");
        }
        return payload;
      },
    );
    const loadFields = vi.fn().mockImplementation(async (itemId: string) =>
      itemId === "77" ? snippetFields : pageFields(),
    );
    renderHost(
      baseProps({
        getPreviewDocument: () => previewDoc,
        saveFields,
        loadFields,
      }),
    );
    const frame = (await waitFor(() =>
      screen.getByTestId("assembly-preview-frame"),
    )) as HTMLIFrameElement;
    const postMessage = vi.spyOn(frame.contentWindow as Window, "postMessage");
    await waitFor(() => {
      expect(
        previewDoc.querySelector('[data-assembly-field="displaytitle"]'),
      ).toBeTruthy();
      expect(
        previewDoc.querySelector('[data-assembly-content-id="77"]'),
      ).toBeTruthy();
    });

    const pageNode = previewDoc.querySelector(
      '[data-assembly-field="displaytitle"]:not([data-assembly-content-id="77"])',
    ) as HTMLElement;
    const snippetNode = previewDoc.querySelector(
      '[data-assembly-content-id="77"]',
    ) as HTMLElement;
    // Author has an unsaved page draft and has typed the snippet edit that
    // the failed save must revert (to the SNIPPET value, not the page one).
    pageNode.textContent = "Page draft title";
    snippetNode.textContent = "Snippet attempted";

    dispatchCanvasMessage(
      frame,
      createCanvasMessage("canvas/inline-commit", {
        fieldName: "displaytitle",
        value: "Snippet attempted",
        kind: "text",
        contentId: "77",
      }),
    );
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalledWith(
        "77",
        expect.objectContaining({
          fields: expect.arrayContaining([
            expect.objectContaining({
              name: "displaytitle",
              value: "Snippet attempted",
            }),
          ]),
        }),
      );
      expect(
        inlineAckCalls(postMessage).some(
          (message) =>
            (message.payload as Record<string, unknown>).contentId ===
              "77" &&
            (message.payload as Record<string, unknown>).status ===
              "rejected",
        ),
      ).toBe(true);
    });
    // Snippet node reverts to the snippet value; the same-named page node
    // is untouched (its unsaved draft survives the failed snippet save).
    expect(snippetNode.textContent).toBe("Snippet title");
    expect(pageNode.textContent).toBe("Page draft title");
  });

  it("preserves other dirty drafts when one inline field saves (#9439)", async () => {
    const previewDoc = createPreviewDoc();
    const saveFields = vi.fn().mockImplementation(
      async (_itemId: string, payload: ItemEditorFields) => payload,
    );
    renderHost(
      baseProps({
        getPreviewDocument: () => previewDoc,
        saveFields,
      }),
    );
    const frame = (await waitFor(() =>
      screen.getByTestId("assembly-preview-frame"),
    )) as HTMLIFrameElement;
    const postMessage = vi.spyOn(frame.contentWindow as Window, "postMessage");
    await waitFor(() => {
      expect(
        previewDoc.querySelector('[data-assembly-field="notes"]'),
      ).toBeTruthy();
    });

    // Author edits notes in the preview but has not committed it yet.
    const notesNode = previewDoc.querySelector(
      '[data-assembly-field="notes"]',
    ) as HTMLElement;
    notesNode.textContent = "Draft notes not yet saved";

    dispatchCanvasMessage(
      frame,
      createCanvasMessage("canvas/inline-commit", {
        fieldName: "displaytitle",
        value: "Updated welcome",
        kind: "text",
      }),
    );
    await waitFor(() => {
      expect(
        inlineAckCalls(postMessage).some(
          (message) =>
            (message.payload as Record<string, unknown>).status === "saved" &&
            (message.payload as Record<string, unknown>).fieldName ===
              "displaytitle",
        ),
      ).toBe(true);
    });
    // The unsaved notes draft survives the title save repaint.
    expect(notesNode.textContent).toBe("Draft notes not yet saved");
    expect(
      previewDoc.querySelector('[data-assembly-field="displaytitle"]')
        ?.textContent,
    ).toBe("Updated welcome");

    // ...and still saves afterwards (baseline was not rebased over it).
    dispatchCanvasMessage(
      frame,
      createCanvasMessage("canvas/inline-commit", {
        fieldName: "notes",
        value: "Draft notes not yet saved",
        kind: "longtext",
      }),
    );
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalledWith(
        "42",
        expect.objectContaining({
          fields: expect.arrayContaining([
            expect.objectContaining({
              name: "notes",
              value: "Draft notes not yet saved",
            }),
          ]),
        }),
      );
    });
  });

  it("uses the authoritative asset type and reorders on widget-move drops (#9439)", async () => {
    renderHost(baseProps());
    const frame = (await waitFor(() =>
      screen.getByTestId("assembly-preview-frame"),
    )) as HTMLIFrameElement;
    fireEvent.click(screen.getByTestId("assembly-mode-tab-layout"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-page-regions")).toBeTruthy();
    });

    // A .txt asset whose authoritative type is an image asset: the
    // extension guess (percSimpleTextAsset) matches no catalog widget,
    // so placement only succeeds through the payload type.
    dispatchCanvasMessage(
      frame,
      createCanvasMessage("canvas/drop", {
        target: { kind: "region", regionId: "Main" },
        position: "inside",
        item: {
          kind: "asset",
          path: "Assets/SiteA/notes.txt",
          name: "notes.txt",
          type: "percImageAsset",
          assetId: "900",
        },
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("assembly-region-widget-Main-2").textContent)
        .toContain("notes.txt");
    });

    // Widget-move drop reorders the placed widget before Hero (w2).
    dispatchCanvasMessage(
      frame,
      createCanvasMessage("canvas/drop", {
        target: { kind: "widget", regionId: "Main", widgetId: "w2" },
        position: "before",
        item: {
          kind: "widget-move",
          sourceRegionId: "Main",
          sourceWidgetIndex: 2,
        },
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("assembly-region-widget-Main-0").textContent)
        .toContain("notes.txt");
      expect(screen.getByTestId("assembly-region-widget-Main-1").textContent)
        .toContain("Hero");
    });
  });

  it("moves widgets across regions on canvas drops honoring after position (#9370)", async () => {
    renderHost(baseProps());
    const frame = (await waitFor(() =>
      screen.getByTestId("assembly-preview-frame"),
    )) as HTMLIFrameElement;
    fireEvent.click(screen.getByTestId("assembly-mode-tab-layout"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-page-regions")).toBeTruthy();
      expect(screen.getByTestId("assembly-region-widget-Sidebar-0")).toBeTruthy();
    });

    // Drop Text (Main index 1) after Side (Sidebar index 0): the moved
    // widget lands at Sidebar index 1, announced in the layout notice.
    dispatchCanvasMessage(
      frame,
      createCanvasMessage("canvas/drop", {
        target: { kind: "widget", regionId: "Sidebar", widgetId: "w9" },
        position: "after",
        item: {
          kind: "widget-move",
          sourceRegionId: "Main",
          sourceWidgetIndex: 1,
        },
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("assembly-region-widget-Sidebar-1").textContent)
        .toContain("Text");
      expect(
        screen.getByTestId("assembly-layout-override-notice").textContent,
      ).toMatch(/moved to region Sidebar/);
    });
    expect(screen.queryByTestId("assembly-region-widget-Main-1")).toBeNull();
    expect(screen.getByTestId("assembly-region-widget-Main-0").textContent).toContain(
      "Hero",
    );
  });
});
