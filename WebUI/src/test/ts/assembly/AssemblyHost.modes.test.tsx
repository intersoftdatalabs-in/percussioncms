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

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AssemblyHost } from "../../../main/ts/assembly/AssemblyHost";
import type { AutosaveStorage } from "../../../main/ts/editor/editorAutosave";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";
import type { ContentTypeFieldSummary } from "../../../main/ts/api/developer/types";
import {
  createCanvasMessage,
  normalizeOrigin,
} from "../../../main/ts/visualCanvas";

/**
 * Full-suite load backstop (#9768): under the ~1400-spec Vitest suite and a
 * busy night host the testing-library 1s waitFor default is the cliff. The
 * catalog-arrival waits below resolve as soon as the deferred mock resolves;
 * this budget only matters when the worker is starved.
 */
const CHOICE_CATALOG_WAIT_TIMEOUT = 8_000;

const pageFields: ItemEditorFields = {
  contentId: "42",
  contentType: "percPage",
  name: "Home",
  checkoutUser: "Admin",
  revision: 3,
  fields: [{ name: "displaytitle", value: "Welcome" }],
};

const pageSchema: ContentTypeFieldSummary[] = [
  { name: "displaytitle", label: "Title", control: "sys_EditBox" },
];

function fakeStorage(): AutosaveStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

function baseProps(
  overrides: React.ComponentProps<typeof AssemblyHost> = {},
): React.ComponentProps<typeof AssemblyHost> {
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
        menuType: "MENUITEM",
      },
    ]),
    checkout: vi.fn().mockResolvedValue(undefined),
    loadFields: vi.fn().mockResolvedValue(pageFields),
    loadType: vi.fn().mockResolvedValue({ fields: pageSchema }),
    loadCanvas: vi.fn().mockResolvedValue({ ownerId: 42, templateId: 7, slots: [] }),
    loadTransitions: vi.fn().mockResolvedValue({
      stateName: "Draft",
      transitionTriggers: [],
    }),
    ...overrides,
  };
}

function renderHost(
  search: string,
  props: React.ComponentProps<typeof AssemblyHost>,
): { unmount: () => void } {
  return render(
    <MemoryRouter initialEntries={[`/assembly${search}`]}>
      <Routes>
        <Route path="/assembly" element={<AssemblyHost {...props} />} />
      </Routes>
    </MemoryRouter>,
  );
}

/**
 * Let pending React work/effects finish before a spec edits a field-bar input
 * (#9820, same flake class as PR #9781): the host snapshots the field baseline
 * in a passive paint effect. Under full-suite load that paint can land after
 * the spec's first change, capturing the edit as baseline so the session never
 * goes dirty and the edit is dropped from saves. Draining macrotask rounds
 * inside act runs the pending paint effects before the caller re-queries the
 * live node.
 */
async function flushAsync(): Promise<void> {
  await act(async () => {
    for (let round = 0; round < 3; round += 1) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  });
}

async function awaitTitleField(): Promise<HTMLInputElement> {
  await waitFor(() => {
    expect(screen.getByTestId("assembly-overlay-field-displaytitle")).toBeTruthy();
  });
  await flushAsync();
  return screen.getByTestId(
    "assembly-overlay-field-displaytitle",
  ) as HTMLInputElement;
}

describe("AssemblyHost visual editor modes and unified session (#8966)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders Content/Layout/Style tabs with Content selected by default", async () => {
    renderHost("?contentId=42&templateId=7", baseProps());
    await awaitTitleField();
    const contentTab = screen.getByTestId("assembly-mode-tab-content");
    const layoutTab = screen.getByTestId("assembly-mode-tab-layout");
    const styleTab = screen.getByTestId("assembly-mode-tab-style");
    expect(contentTab.getAttribute("role")).toBe("tab");
    expect(contentTab.getAttribute("aria-selected")).toBe("true");
    expect(layoutTab.getAttribute("aria-selected")).toBe("false");
    expect(styleTab.getAttribute("aria-selected")).toBe("false");
    expect(contentTab.getAttribute("tabindex")).toBe("0");
    expect(layoutTab.getAttribute("tabindex")).toBe("-1");
    expect(
      (screen.getByTestId("assembly-content-panel") as HTMLElement).hidden,
    ).toBe(false);
    expect(
      (screen.getByTestId("assembly-layout-panel") as HTMLElement).hidden,
    ).toBe(true);
    expect(
      (screen.getByTestId("assembly-style-panel") as HTMLElement).hidden,
    ).toBe(true);
    expect(screen.getByTestId("assembly-session-bar")).toBeTruthy();
    expect(screen.getByTestId("assembly-session-clean")).toBeTruthy();
  });

  it("switches panels by click and keeps the session bar reachable", async () => {
    renderHost("?contentId=42&templateId=7", baseProps());
    await awaitTitleField();
    fireEvent.click(screen.getByTestId("assembly-mode-tab-layout"));
    expect(
      (screen.getByTestId("assembly-layout-panel") as HTMLElement).hidden,
    ).toBe(false);
    expect(
      (screen.getByTestId("assembly-content-panel") as HTMLElement).hidden,
    ).toBe(true);
    expect(screen.getByTestId("assembly-slot-bar")).toBeTruthy();
    fireEvent.click(screen.getByTestId("assembly-mode-tab-style"));
    expect(
      (screen.getByTestId("assembly-style-panel") as HTMLElement).hidden,
    ).toBe(false);
    expect(screen.getByTestId("assembly-style-panel").textContent).toMatch(
      /style overrides/i,
    );
    expect(screen.getByTestId("assembly-field-save")).toBeTruthy();
  });

  it("travels between tabs with arrow, Home, and End keys", async () => {
    renderHost("?contentId=42&templateId=7", baseProps());
    await awaitTitleField();
    const contentTab = screen.getByTestId("assembly-mode-tab-content");
    contentTab.focus();
    fireEvent.keyDown(contentTab, { key: "ArrowRight" });
    expect(
      screen.getByTestId("assembly-mode-tab-layout").getAttribute("aria-selected"),
    ).toBe("true");
    fireEvent.keyDown(screen.getByTestId("assembly-mode-tab-layout"), {
      key: "End",
    });
    expect(
      screen.getByTestId("assembly-mode-tab-style").getAttribute("aria-selected"),
    ).toBe("true");
    fireEvent.keyDown(screen.getByTestId("assembly-mode-tab-style"), {
      key: "Home",
    });
    expect(
      screen.getByTestId("assembly-mode-tab-content").getAttribute("aria-selected"),
    ).toBe("true");
  });

  it("honors the ?mode= deep link", async () => {
    renderHost("?contentId=42&templateId=7&mode=layout", baseProps());
    await awaitTitleField();
    expect(
      screen.getByTestId("assembly-mode-tab-layout").getAttribute("aria-selected"),
    ).toBe("true");
    expect(
      (screen.getByTestId("assembly-layout-panel") as HTMLElement).hidden,
    ).toBe(false);
  });

  it("preserves Content edits and dirty state across mode switches", async () => {
    renderHost("?contentId=42&templateId=7", baseProps());
    const input = await awaitTitleField();
    fireEvent.change(input, { target: { value: "Edited title" } });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-mode-tab-layout"));
    expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
    fireEvent.click(screen.getByTestId("assembly-mode-tab-content"));
    expect(
      (screen.getByTestId("assembly-overlay-field-displaytitle") as HTMLInputElement)
        .value,
    ).toBe("Edited title");
    fireEvent.click(screen.getByTestId("assembly-field-cancel"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-session-clean")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("assembly-overlay-field-displaytitle") as HTMLInputElement)
        .value,
    ).toBe("Welcome");
  });

  it("mirrors edits to an autosave draft and offers restore after remount", async () => {
    const storage = fakeStorage();
    const first = renderHost(
      "?contentId=42&templateId=7",
      baseProps({ autosaveStorage: storage }),
    );
    const input = await awaitTitleField();
    fireEvent.change(input, { target: { value: "Draft title" } });
    await waitFor(() => {
      expect(storage.map.has("perc-assembly-autosave-42")).toBe(true);
    });
    const stored = JSON.parse(storage.map.get("perc-assembly-autosave-42") ?? "{}");
    expect(stored.draft["42\ndisplaytitle"]).toBe("Draft title");
    first.unmount();

    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ autosaveStorage: storage }),
    );
    await awaitTitleField();
    await waitFor(() => {
      expect(screen.getByTestId("assembly-autosave-banner")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-autosave-restore"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("assembly-overlay-field-displaytitle") as HTMLInputElement)
          .value,
      ).toBe("Draft title");
    });
    expect(screen.queryByTestId("assembly-autosave-banner")).toBeNull();
    expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
  });

  it("discarding an offered draft clears storage and confirms the discard", async () => {
    const storage = fakeStorage();
    storage.map.set(
      "perc-assembly-autosave-42",
      JSON.stringify({
        version: 1,
        contentId: "42",
        savedAt: "2026-12-24T00:00:00.000Z",
        revision: 3,
        draft: { "42\ndisplaytitle": "Stale draft" },
      }),
    );
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ autosaveStorage: storage }),
    );
    await awaitTitleField();
    await waitFor(() => {
      expect(screen.getByTestId("assembly-autosave-banner")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-autosave-discard"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-autosave-discarded")).toBeTruthy();
    });
    expect(storage.map.has("perc-assembly-autosave-42")).toBe(false);
    expect(
      (screen.getByTestId("assembly-overlay-field-displaytitle") as HTMLInputElement)
        .value,
    ).toBe("Welcome");
  });

  it("clears the autosave draft after a successful save", async () => {
    const storage = fakeStorage();
    const saveFields = vi.fn().mockImplementation((_id: string, payload: ItemEditorFields) =>
      Promise.resolve(payload),
    );
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ autosaveStorage: storage, saveFields }),
    );
    const input = await awaitTitleField();
    fireEvent.change(input, { target: { value: "Saved title" } });
    await waitFor(() => {
      expect(storage.map.has("perc-assembly-autosave-42")).toBe(true);
    });
    fireEvent.click(screen.getByTestId("assembly-field-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(storage.map.has("perc-assembly-autosave-42")).toBe(false);
      expect(screen.getByTestId("assembly-session-clean")).toBeTruthy();
    });
  });

  it("refuses check-in while edits are dirty, then allows it after discard", async () => {
    const checkInPage = vi.fn().mockResolvedValue(undefined);
    renderHost("?contentId=42&templateId=7", baseProps({ checkInPage }));
    const input = await awaitTitleField();
    fireEvent.change(input, { target: { value: "Unsaved" } });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-checkin"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-workflow-notice").textContent).toMatch(
        /save or discard/i,
      );
    });
    expect(checkInPage).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("assembly-field-cancel"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-session-clean")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-checkin"));
    await waitFor(() => {
      expect(checkInPage).toHaveBeenCalledWith("42");
    });
  });

  it("preserves stored multi-choice selections when the catalog arrives (Codex P1)", async () => {
    const payload: ItemEditorFields = {
      ...pageFields,
      fields: [
        { name: "displaytitle", value: "Welcome" },
        { name: "audience", value: "a\nb" },
      ],
    };
    const schema: ContentTypeFieldSummary[] = [
      { name: "displaytitle", label: "Title", control: "sys_EditBox" },
      { name: "audience", label: "Audience", control: "sys_DropDownMultiple" },
    ];
    let resolveChoices: (options: { value: string; label: string }[]) => void =
      () => {};
    const loadChoices = vi.fn(
      () =>
        new Promise<{ value: string; label: string }[]>((resolve) => {
          resolveChoices = resolve;
        }),
    );
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadFields: vi.fn().mockResolvedValue(payload),
        loadType: vi.fn().mockResolvedValue({ fields: schema }),
        loadChoices,
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("assembly-overlay-field-audience")).toBeTruthy();
    });
    // Re-query on every read: the select remounts when the catalog lands.
    const currentSelect = () =>
      screen.getByTestId(
        "assembly-overlay-field-audience",
      ) as HTMLSelectElement;
    const selectedValues = () =>
      [...currentSelect().selectedOptions].map((option) => option.value);
    expect(selectedValues()).toEqual(["a", "b"]);
    // The catalog request must be in flight before resolving its deferred:
    // resolving before the effect calls loadChoices would be a lost no-op.
    await waitFor(
      () => {
        expect(loadChoices).toHaveBeenCalled();
      },
      { timeout: CHOICE_CATALOG_WAIT_TIMEOUT },
    );
    resolveChoices([
      { value: "a", label: "A" },
      { value: "b", label: "B" },
      { value: "c", label: "C" },
    ]);
    await waitFor(
      () => {
        expect(currentSelect().querySelector('option[value="c"]')).toBeTruthy();
      },
      { timeout: CHOICE_CATALOG_WAIT_TIMEOUT },
    );
    expect(selectedValues()).toEqual(["a", "b"]);
  });

  it("does not reapply a restored draft after cancel and repaint (Codex P2)", async () => {
    const storage = fakeStorage();
    storage.map.set(
      "perc-assembly-autosave-42",
      JSON.stringify({
        version: 1,
        contentId: "42",
        savedAt: "2026-12-24T00:00:00.000Z",
        revision: 3,
        draft: { "42\ndisplaytitle": "Draft title" },
      }),
    );
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        autosaveStorage: storage,
        fetchPreview: vi.fn().mockImplementation((_c: number, t: number) =>
          Promise.resolve({
            previewUrl: `/assembler/render?sys_contentid=42&sys_template=${t}`,
            contentId: 42,
            templateId: t,
            revision: 1,
          }),
        ),
        loadTemplates: vi.fn().mockResolvedValue([
          {
            name: "rffPgGeneric",
            label: "Generic Page",
            url: "../assembler/render?sys_template=7",
            sortRank: 0,
            menuType: "MENUITEM",
          },
          {
            name: "rffPgAlt",
            label: "Alt Page",
            url: "../assembler/render?sys_template=9",
            sortRank: 1,
            menuType: "MENUITEM",
          },
        ]),
      }),
    );
    await awaitTitleField();
    await waitFor(() => {
      expect(screen.getByTestId("assembly-autosave-banner")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-autosave-restore"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("assembly-overlay-field-displaytitle") as HTMLInputElement)
          .value,
      ).toBe("Draft title");
    });
    fireEvent.click(screen.getByTestId("assembly-field-cancel"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("assembly-overlay-field-displaytitle") as HTMLInputElement)
          .value,
      ).toBe("Welcome");
    });
    // A template switch forces a repaint; the discarded draft must not return.
    fireEvent.change(screen.getByTestId("assembly-template-select"), {
      target: { value: "9" },
    });
    await waitFor(() => {
      expect(
        screen
          .getByTestId("assembly-preview-frame")
          .getAttribute("src"),
      ).toContain("sys_template=9");
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("assembly-overlay-field-displaytitle") as HTMLInputElement)
          .value,
      ).toBe("Welcome");
    });
    expect(screen.getByTestId("assembly-session-clean")).toBeTruthy();
  });

  it("keeps a restored choice when its catalog arrives later (Codex round-2 P2)", async () => {
    const storage = fakeStorage();
    storage.map.set(
      "perc-assembly-autosave-42",
      JSON.stringify({
        version: 1,
        contentId: "42",
        savedAt: "2026-12-24T00:00:00.000Z",
        revision: 3,
        draft: { "42\nlayoutKind": "wide" },
      }),
    );
    const payload: ItemEditorFields = {
      ...pageFields,
      fields: [
        { name: "displaytitle", value: "Welcome" },
        { name: "layoutKind", value: "narrow" },
      ],
    };
    const schema: ContentTypeFieldSummary[] = [
      { name: "displaytitle", label: "Title", control: "sys_EditBox" },
      { name: "layoutKind", label: "Layout", control: "sys_DropDownSingle" },
    ];
    let resolveChoices: (options: { value: string; label: string }[]) => void =
      () => {};
    const loadChoices = vi.fn(
      () =>
        new Promise<{ value: string; label: string }[]>((resolve) => {
          resolveChoices = resolve;
        }),
    );
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        autosaveStorage: storage,
        loadFields: vi.fn().mockResolvedValue(payload),
        loadType: vi.fn().mockResolvedValue({ fields: schema }),
        loadChoices,
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("assembly-overlay-field-layoutKind")).toBeTruthy();
      expect(screen.getByTestId("assembly-autosave-banner")).toBeTruthy();
    });
    // Restore while the catalog is still in flight.
    fireEvent.click(screen.getByTestId("assembly-autosave-restore"));
    await waitFor(
      () => {
        expect(loadChoices).toHaveBeenCalled();
      },
      { timeout: CHOICE_CATALOG_WAIT_TIMEOUT },
    );
    resolveChoices([
      { value: "narrow", label: "Narrow" },
      { value: "wide", label: "Wide" },
    ]);
    await waitFor(
      () => {
        expect(
          (screen.getByTestId("assembly-overlay-field-layoutKind") as HTMLSelectElement)
            .value,
        ).toBe("wide");
      },
      { timeout: CHOICE_CATALOG_WAIT_TIMEOUT },
    );
  });

  it("transfers a restored draft through the first preview paint (Codex round-3 P2)", async () => {
    const storage = fakeStorage();
    storage.map.set(
      "perc-assembly-autosave-42",
      JSON.stringify({
        version: 1,
        contentId: "42",
        savedAt: "2026-12-24T00:00:00.000Z",
        revision: 3,
        draft: { "42\ndisplaytitle": "Draft title" },
      }),
    );
    const previewDoc = document.createElement("div");
    previewDoc.innerHTML = `<h1 data-perc-field="displaytitle">Welcome</h1>`;
    let previewReady = false;
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        autosaveStorage: storage,
        getPreviewDocument: () =>
          previewReady ? (previewDoc as unknown as Document) : null,
      }),
    );
    await awaitTitleField();
    await waitFor(() => {
      expect(screen.getByTestId("assembly-autosave-banner")).toBeTruthy();
    });
    // Restore lands on the field bar while the preview has not loaded.
    fireEvent.click(screen.getByTestId("assembly-autosave-restore"));
    expect(
      (screen.getByTestId("assembly-overlay-field-displaytitle") as HTMLInputElement)
        .value,
    ).toBe("Draft title");
    // The iframe load paint must carry the draft onto the inline node
    // instead of replacing it with the server value.
    previewReady = true;
    fireEvent.load(screen.getByTestId("assembly-preview-frame"));
    await waitFor(() => {
      const node = previewDoc.querySelector(
        '[data-testid="assembly-inline-field-displaytitle"]',
      );
      expect(node?.textContent).toBe("Draft title");
    });
    expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
  });

  it("disables choice selects until their catalogs load (Codex round-3 P2)", async () => {
    const payload: ItemEditorFields = {
      ...pageFields,
      fields: [
        { name: "displaytitle", value: "Welcome" },
        { name: "layoutKind", value: "narrow" },
      ],
    };
    const schema: ContentTypeFieldSummary[] = [
      { name: "displaytitle", label: "Title", control: "sys_EditBox" },
      { name: "layoutKind", label: "Layout", control: "sys_DropDownSingle" },
    ];
    let resolveChoices: (options: { value: string; label: string }[]) => void =
      () => {};
    const loadChoices = vi.fn(
      () =>
        new Promise<{ value: string; label: string }[]>((resolve) => {
          resolveChoices = resolve;
        }),
    );
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadFields: vi.fn().mockResolvedValue(payload),
        loadType: vi.fn().mockResolvedValue({ fields: schema }),
        loadChoices,
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("assembly-overlay-field-layoutKind")).toBeTruthy();
    });
    const select = screen.getByTestId(
      "assembly-overlay-field-layoutKind",
    ) as HTMLSelectElement;
    expect(select.disabled).toBe(true);
    expect(select.getAttribute("data-catalog-ready")).toBe("false");
    await waitFor(
      () => {
        expect(loadChoices).toHaveBeenCalled();
      },
      { timeout: CHOICE_CATALOG_WAIT_TIMEOUT },
    );
    resolveChoices([{ value: "wide", label: "Wide" }]);
    await waitFor(
      () => {
        expect(
          (screen.getByTestId("assembly-overlay-field-layoutKind") as HTMLSelectElement)
            .disabled,
        ).toBe(false);
      },
      { timeout: CHOICE_CATALOG_WAIT_TIMEOUT },
    );
  });

  it("retains an unavailable restored choice in the draft when its catalog fails (Codex round-4 P1)", async () => {
    const storage = fakeStorage();
    storage.map.set(
      "perc-assembly-autosave-42",
      JSON.stringify({
        version: 1,
        contentId: "42",
        savedAt: "2026-12-24T00:00:00.000Z",
        revision: 3,
        draft: { "42\nlayoutKind": "wide" },
      }),
    );
    const payload: ItemEditorFields = {
      ...pageFields,
      fields: [
        { name: "displaytitle", value: "Welcome" },
        { name: "layoutKind", value: "narrow" },
      ],
    };
    const schema: ContentTypeFieldSummary[] = [
      { name: "displaytitle", label: "Title", control: "sys_EditBox" },
      { name: "layoutKind", label: "Layout", control: "sys_DropDownSingle" },
    ];
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        autosaveStorage: storage,
        loadFields: vi.fn().mockResolvedValue(payload),
        loadType: vi.fn().mockResolvedValue({ fields: schema }),
        loadChoices: vi.fn().mockRejectedValue(new Error("catalog down")),
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("assembly-autosave-banner")).toBeTruthy();
      expect(
        (screen.getByTestId("assembly-overlay-field-layoutKind") as HTMLSelectElement)
          .disabled,
      ).toBe(false);
    });
    fireEvent.click(screen.getByTestId("assembly-autosave-restore"));
    // The wide option does not exist (catalog failed): the visible
    // selection stays on the server value and the draft keeps wide.
    await waitFor(() => {
      expect(
        (screen.getByTestId("assembly-overlay-field-layoutKind") as HTMLSelectElement)
          .value,
      ).toBe("narrow");
    });
    const stored = JSON.parse(
      storage.map.get("perc-assembly-autosave-42") ?? "{}",
    );
    expect(stored.draft["42\nlayoutKind"]).toBe("wide");
    expect(screen.getByTestId("assembly-session-clean")).toBeTruthy();
  });

  it("retries only unresolved draft entries so newer edits survive (Codex round-5 P2)", async () => {
    const storage = fakeStorage();
    storage.map.set(
      "perc-assembly-autosave-42",
      JSON.stringify({
        version: 1,
        contentId: "42",
        savedAt: "2026-12-24T00:00:00.000Z",
        revision: 3,
        draft: {
          "42\ndisplaytitle": "Draft title",
          "42\nlayoutKind": "wide",
        },
      }),
    );
    const payload: ItemEditorFields = {
      ...pageFields,
      fields: [
        { name: "displaytitle", value: "Welcome" },
        { name: "layoutKind", value: "narrow" },
      ],
    };
    const schema: ContentTypeFieldSummary[] = [
      { name: "displaytitle", label: "Title", control: "sys_EditBox" },
      { name: "layoutKind", label: "Layout", control: "sys_DropDownSingle" },
    ];
    let resolveChoices: (options: { value: string; label: string }[]) => void =
      () => {};
    const loadChoices = vi.fn(
      () =>
        new Promise<{ value: string; label: string }[]>((resolve) => {
          resolveChoices = resolve;
        }),
    );
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        autosaveStorage: storage,
        loadFields: vi.fn().mockResolvedValue(payload),
        loadType: vi.fn().mockResolvedValue({ fields: schema }),
        loadChoices,
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("assembly-autosave-banner")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-autosave-restore"));
    await flushAsync();
    const title = screen.getByTestId(
      "assembly-overlay-field-displaytitle",
    ) as HTMLInputElement;
    expect(title.value).toBe("Draft title");
    // Newer edit after restore, while the choice catalog is still loading.
    fireEvent.change(title, { target: { value: "Newer title" } });
    await waitFor(
      () => {
        expect(loadChoices).toHaveBeenCalled();
      },
      { timeout: CHOICE_CATALOG_WAIT_TIMEOUT },
    );
    resolveChoices([
      { value: "narrow", label: "Narrow" },
      { value: "wide", label: "Wide" },
    ]);
    await waitFor(
      () => {
        expect(
          (screen.getByTestId("assembly-overlay-field-layoutKind") as HTMLSelectElement)
            .value,
        ).toBe("wide");
      },
      { timeout: CHOICE_CATALOG_WAIT_TIMEOUT },
    );
    expect(
      (screen.getByTestId("assembly-overlay-field-displaytitle") as HTMLInputElement)
        .value,
    ).toBe("Newer title");
  });

  it("keeps unresolved restored choices after saving other fields (Codex round-5 P2)", async () => {
    const storage = fakeStorage();
    storage.map.set(
      "perc-assembly-autosave-42",
      JSON.stringify({
        version: 1,
        contentId: "42",
        savedAt: "2026-12-24T00:00:00.000Z",
        revision: 3,
        draft: { "42\nlayoutKind": "wide" },
      }),
    );
    const payload: ItemEditorFields = {
      ...pageFields,
      fields: [
        { name: "displaytitle", value: "Welcome" },
        { name: "layoutKind", value: "narrow" },
      ],
    };
    const schema: ContentTypeFieldSummary[] = [
      { name: "displaytitle", label: "Title", control: "sys_EditBox" },
      { name: "layoutKind", label: "Layout", control: "sys_DropDownSingle" },
    ];
    const saveFields = vi.fn().mockImplementation((_id: string, body: ItemEditorFields) =>
      Promise.resolve(body),
    );
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        autosaveStorage: storage,
        loadFields: vi.fn().mockResolvedValue(payload),
        loadType: vi.fn().mockResolvedValue({ fields: schema }),
        loadChoices: vi.fn().mockRejectedValue(new Error("catalog down")),
        saveFields,
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("assembly-autosave-banner")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-autosave-restore"));
    await flushAsync();
    fireEvent.change(screen.getByTestId("assembly-overlay-field-displaytitle"), {
      target: { value: "Saved title" },
    });
    fireEvent.click(screen.getByTestId("assembly-field-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-session-clean")).toBeTruthy();
    });
    const stored = JSON.parse(
      storage.map.get("perc-assembly-autosave-42") ?? "{}",
    );
    expect(stored.draft["42\nlayoutKind"]).toBe("wide");
    expect(
      (screen.getByTestId("assembly-overlay-field-layoutKind") as HTMLSelectElement)
        .value,
    ).toBe("narrow");
  });

  it("keeps a restored empty choice across the catalog remount (Codex round-6 P2)", async () => {
    const storage = fakeStorage();
    storage.map.set(
      "perc-assembly-autosave-42",
      JSON.stringify({
        version: 1,
        contentId: "42",
        savedAt: "2026-12-24T00:00:00.000Z",
        revision: 3,
        draft: { "42\nlayoutKind": "" },
      }),
    );
    const payload: ItemEditorFields = {
      ...pageFields,
      fields: [
        { name: "displaytitle", value: "Welcome" },
        { name: "layoutKind", value: "narrow" },
      ],
    };
    const schema: ContentTypeFieldSummary[] = [
      { name: "displaytitle", label: "Title", control: "sys_EditBox" },
      { name: "layoutKind", label: "Layout", control: "sys_DropDownSingle" },
    ];
    let resolveChoices: (options: { value: string; label: string }[]) => void =
      () => {};
    const loadChoices = vi.fn(
      () =>
        new Promise<{ value: string; label: string }[]>((resolve) => {
          resolveChoices = resolve;
        }),
    );
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        autosaveStorage: storage,
        loadFields: vi.fn().mockResolvedValue(payload),
        loadType: vi.fn().mockResolvedValue({ fields: schema }),
        loadChoices,
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("assembly-autosave-banner")).toBeTruthy();
    });
    // Preview already loaded; catalog still pending. Restoring "" lands
    // on the fallback empty option but must survive the remount.
    fireEvent.load(screen.getByTestId("assembly-preview-frame"));
    fireEvent.click(screen.getByTestId("assembly-autosave-restore"));
    expect(
      (screen.getByTestId("assembly-overlay-field-layoutKind") as HTMLSelectElement)
        .value,
    ).toBe("");
    await waitFor(
      () => {
        expect(loadChoices).toHaveBeenCalled();
      },
      { timeout: CHOICE_CATALOG_WAIT_TIMEOUT },
    );
    resolveChoices([
      { value: "narrow", label: "Narrow" },
      { value: "wide", label: "Wide" },
    ]);
    await waitFor(
      () => {
        expect(
          (screen.getByTestId("assembly-overlay-field-layoutKind") as HTMLSelectElement)
            .disabled,
        ).toBe(false);
      },
      { timeout: CHOICE_CATALOG_WAIT_TIMEOUT },
    );
    expect(
      (screen.getByTestId("assembly-overlay-field-layoutKind") as HTMLSelectElement)
        .value,
    ).toBe("");
    expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
  });

  it("edits image alt text and choice fields inline with validation (T013)", async () => {
    const payload: ItemEditorFields = {
      ...pageFields,
      fields: [
        { name: "displaytitle", value: "Welcome" },
        { name: "heroImage", value: "hero.jpg" },
        { name: "heroImage_alt", value: "Team photo" },
        { name: "layoutKind", value: "narrow" },
      ],
    };
    const schema: ContentTypeFieldSummary[] = [
      { name: "displaytitle", label: "Title", control: "sys_EditBox" },
      { name: "heroImage", label: "Hero image", control: "sys_Image", required: true },
      { name: "heroImage_alt", label: "Hero image", control: "sys_EditBox" },
      { name: "layoutKind", label: "Layout", control: "sys_DropDownSingle" },
    ];
    const saveFields = vi.fn().mockImplementation((_id: string, body: ItemEditorFields) =>
      Promise.resolve(body),
    );
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadFields: vi.fn().mockResolvedValue(payload),
        loadType: vi.fn().mockResolvedValue({ fields: schema }),
        loadChoices: vi.fn().mockResolvedValue([
          { value: "narrow", label: "Narrow" },
          { value: "wide", label: "Wide" },
        ]),
        saveFields,
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("assembly-overlay-field-heroImage_alt")).toBeTruthy();
      expect(screen.getByTestId("assembly-overlay-field-layoutKind")).toBeTruthy();
    });
    await waitFor(
      () => {
        expect(
          screen
            .getByTestId("assembly-overlay-field-layoutKind")
            .getAttribute("data-catalog-ready"),
        ).toBe("true");
      },
      { timeout: CHOICE_CATALOG_WAIT_TIMEOUT },
    );
    await flushAsync();
    const altInput = screen.getByTestId(
      "assembly-overlay-field-heroImage_alt",
    ) as HTMLInputElement;
    expect(altInput.value).toBe("Team photo");
    expect(altInput.getAttribute("aria-label")).toMatch(/alt text/i);

    fireEvent.change(altInput, { target: { value: "   " } });
    fireEvent.click(screen.getByTestId("assembly-field-save"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-field-error-heroImage_alt")).toBeTruthy();
    });
    expect(saveFields).not.toHaveBeenCalled();

    fireEvent.change(altInput, { target: { value: "Crew portrait" } });
    fireEvent.change(screen.getByTestId("assembly-overlay-field-layoutKind"), {
      target: { value: "wide" },
    });
    fireEvent.click(screen.getByTestId("assembly-field-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    const savedPayload = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(
      savedPayload.fields.find((field) => field.name === "heroImage_alt")?.value,
    ).toBe("Crew portrait");
    expect(
      savedPayload.fields.find((field) => field.name === "layoutKind")?.value,
    ).toBe("wide");
  });

  it("bridges the assembly preview iframe with typed visualCanvas select/hover messages (#9069)", async () => {
    const loadCanvas = vi.fn().mockResolvedValue({
      ownerId: 42,
      templateId: 7,
      slots: [
        { slotId: 1, name: "body", label: "Body", items: [] },
        { slotId: 2, name: "nav", label: "Nav", items: [] },
      ],
    });
    renderHost(
      "?contentId=42&templateId=7&mode=layout",
      baseProps({ loadCanvas }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("assembly-slot-1")).toBeTruthy();
      expect(screen.getByTestId("assembly-slot-2")).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-preview-frame")).toBeTruthy();
    });
    const frame = screen.getByTestId(
      "assembly-preview-frame",
    ) as HTMLIFrameElement;
    const source = frame.contentWindow as Window;
    const postMessage = vi.spyOn(source, "postMessage");
    const origin = normalizeOrigin(window.location.origin);

    // Host -> canvas: selecting a slot chip posts typed host/select.
    fireEvent.click(screen.getByTestId("assembly-slot-1"));
    await waitFor(() => {
      const select = (postMessage.mock.calls as Array<[Record<string, unknown>, string]>)
        .find(([message]) => message.type === "host/select");
      expect(select?.[0]).toMatchObject({
        channel: "percussion.visual-canvas",
        version: 1,
        direction: "host->canvas",
        payload: { target: { kind: "slot", slotId: 1 } },
      });
      expect(select?.[1]).toBe(origin);
    });

    // Host -> canvas hover on the chip and canvas -> host hover back.
    fireEvent.mouseEnter(screen.getByTestId("assembly-slot-2"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-slot-2").getAttribute("data-canvas-hover"),
      ).toBe("true");
      expect(
        (postMessage.mock.calls as Array<[Record<string, unknown>, string]>)
          .some(
            ([message]) =>
              message.type === "host/hover" &&
              (message.payload as { target?: { slotId?: number } }).target
                ?.slotId === 2,
          ),
      ).toBe(true);
    });

    // Canvas -> host: valid select from the iframe source selects slot 2;
    // invalid origin and invalid schema are rejected.
    window.dispatchEvent(
      new MessageEvent("message", {
        data: createCanvasMessage("canvas/select", {
          target: { kind: "slot", slotId: 2 },
        }),
        origin: window.location.origin,
        source,
      }),
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-slot-2").getAttribute("data-selected"),
      ).toBe("true");
    });
    window.dispatchEvent(
      new MessageEvent("message", {
        data: createCanvasMessage("canvas/select", {
          target: { kind: "slot", slotId: 1 },
        }),
        origin: "https://evil.example",
        source,
      }),
    );
    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          channel: "percussion.visual-canvas",
          version: 1,
          direction: "canvas->host",
          type: "canvas/select",
          payload: { target: { kind: "unknown-target" } },
        },
        origin: window.location.origin,
        source,
      }),
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-slot-2").getAttribute("data-selected"),
      ).toBe("true");
      expect(
        screen.getByTestId("assembly-slot-1").getAttribute("data-selected"),
      ).toBe("false");
    });

    // Canvas -> host hover clears when the pointer leaves.
    fireEvent.mouseLeave(screen.getByTestId("assembly-slot-2"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-slot-2").getAttribute("data-canvas-hover"),
      ).toBeNull();
    });
  });
});
