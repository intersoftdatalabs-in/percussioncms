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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Visual Editor TranslationsPanel parity (#9403, parent #8960): AssemblyHost
 * mounts the shared TranslationsPanel behind a workflow-bar toggle (same
 * companion-panel pattern as #9277), loads variants only when opened, and
 * routes open-variant / single-created landings through the guarded item
 * switch (unsaved-changes discard guard + stale-response epoch).
 */

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AssemblyHost } from "../../../main/ts/assembly/AssemblyHost";
import type { MenuAction } from "../../../main/ts/api/contentExplorer/types";
import type { ContentTypeFieldSummary } from "../../../main/ts/api/developer/types";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";
import type { CreateTranslationsResult } from "../../../main/ts/api/contentExplorer/translationsApi";

const pageFields: ItemEditorFields = {
  contentId: "42",
  contentType: "percPage",
  name: "Home",
  checkoutUser: "Admin",
  revision: 3,
  fields: [
    { name: "sys_title", value: "Home" },
    { name: "displaytitle", value: "Welcome" },
    { name: "page_title", value: "Home page" },
  ],
};

const pageSchema: ContentTypeFieldSummary[] = [
  { name: "sys_title", label: "Title", control: "sys_EditBox", required: true },
  { name: "displaytitle", label: "Display title", control: "sys_EditBox" },
  {
    name: "page_title",
    label: "Browser title",
    control: "sys_EditBox",
    required: true,
  },
];

const templates: MenuAction[] = [
  {
    name: "rffPgGeneric",
    label: "Generic Page",
    url: "../assembler/render?sys_template=7",
    sortRank: 0,
    menuType: "MENUITEM",
  },
];

function variantsFor(itemId: string) {
  const sourceId = Number(itemId);
  return {
    itemId: sourceId,
    locale: "en-us",
    variants: [
      { contentId: sourceId, locale: "en-us", role: "source" },
      { contentId: 43, locale: "fr-fr", role: "translation" },
    ],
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
    loadTemplates: vi.fn().mockResolvedValue(templates),
    checkout: vi.fn().mockResolvedValue(undefined),
    loadFields: vi.fn(async (id: string) => ({
      ...pageFields,
      contentId: id,
      name: id === "42" ? "Home" : "About",
    })),
    saveFields: vi.fn((_id: string, payload: ItemEditorFields) =>
      Promise.resolve({ ...payload, revision: 4 }),
    ),
    loadType: vi.fn().mockResolvedValue({ fields: pageSchema }),
    loadCanvas: vi.fn().mockResolvedValue({ ownerId: 42, templateId: 7, slots: [] }),
    loadTransitions: vi.fn().mockResolvedValue({
      stateName: "Draft",
      transitionTriggers: [],
    }),
    loadPageOverrides: vi.fn().mockResolvedValue(null),
    getPreviewDocument: () => null,
    loadTranslationVariants: vi.fn(async (itemId: string) => variantsFor(itemId)),
    loadTranslationLocales: vi.fn().mockResolvedValue([
      { languageString: "en-us", label: "English" },
      { languageString: "fr-fr", label: "French" },
      { languageString: "de-de", label: "German" },
    ]),
    createTranslationVariants: vi.fn().mockResolvedValue({
      created: [{ contentId: 44, locale: "de-de", role: "translation" }],
    }),
    ...overrides,
  };
}

function renderHost(
  search: string,
  props: React.ComponentProps<typeof AssemblyHost>,
): void {
  render(
    <MemoryRouter initialEntries={[`/assembly${search}`]}>
      <Routes>
        <Route path="/assembly" element={<AssemblyHost {...props} />} />
      </Routes>
    </MemoryRouter>,
  );
}

function NavProbe(): React.ReactElement {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      data-testid="nav-probe"
      onClick={() => navigate("/assembly?contentId=46&templateId=7")}
    >
      Navigate to another item
    </button>
  );
}

async function awaitTitleField(): Promise<void> {
  await waitFor(() => {
    expect(
      screen.getByTestId("assembly-overlay-field-displaytitle"),
    ).toBeTruthy();
  });
}

async function awaitToggleEnabled(testId: string): Promise<HTMLElement> {
  await waitFor(() => {
    const toggle = screen.getByTestId(testId) as HTMLButtonElement;
    expect(toggle.disabled).toBe(false);
  });
  return screen.getByTestId(testId);
}

/** Dirty the unified session through the metadata panel (peer #9196). */
async function dirtyMetadataTitle(value: string): Promise<void> {
  fireEvent.click(screen.getByTestId("assembly-metadata-toggle"));
  fireEvent.click(screen.getByTestId("editor-metadata-group-toggle-seo"));
  fireEvent.change(screen.getByTestId("assembly-metadata-field-page_title"), {
    target: { value },
  });
  await waitFor(() => {
    expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
  });
}

async function openTranslationsPanel(): Promise<void> {
  fireEvent.click(await awaitToggleEnabled("assembly-translations-toggle"));
  await waitFor(() => {
    expect(screen.getByTestId("translations-panel")).toBeTruthy();
  });
}

describe("AssemblyHost TranslationsPanel parity (#9403)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("starts collapsed behind its toggle and loads no variants until opened", async () => {
    const loadTranslationVariants = vi.fn(async (itemId: string) =>
      variantsFor(itemId),
    );
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadTranslationVariants }),
    );
    await awaitTitleField();

    const toggle = await awaitToggleEnabled("assembly-translations-toggle");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.getAttribute("aria-controls")).toBe(
      "assembly-translations-panel",
    );
    expect(toggle.textContent).toContain("Translations");
    expect(screen.queryByTestId("translations-panel")).toBeNull();
    expect(loadTranslationVariants).not.toHaveBeenCalled();

    await openTranslationsPanel();
    expect(loadTranslationVariants).toHaveBeenCalledWith("42");
    await waitFor(() => {
      expect(screen.getByTestId("translations-panel").getAttribute("data-testid-state")).toBe("ok");
    });
    expect(
      screen.getByTestId("translations-current-locale-value").textContent,
    ).toContain("en-us");
    expect(screen.getByTestId("translations-variant-row-43")).toBeTruthy();
    expect(
      screen.getByTestId("assembly-translations-toggle").getAttribute("aria-expanded"),
    ).toBe("true");
  });

  it("opens a variant cleanly without the discard confirm and closes the panel on the new item", async () => {
    const loadFields = vi.fn(async (id: string) => ({
      ...pageFields,
      contentId: id,
      name: id === "42" ? "Home" : "About",
    }));
    const confirmDiscardUnsaved = vi.fn().mockResolvedValue(true);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadFields, confirmDiscardUnsaved }),
    );
    await awaitTitleField();
    await openTranslationsPanel();

    fireEvent.click(screen.getByTestId("translations-open-variant-43"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-content-id").textContent).toContain(
        "43",
      );
    });
    expect(loadFields).toHaveBeenCalledWith("43");
    // Clean session: the leave guard continues immediately, no confirm.
    expect(confirmDiscardUnsaved).not.toHaveBeenCalled();
    expect(screen.queryByTestId("translations-panel")).toBeNull();
    expect(
      screen.getByTestId("assembly-translations-toggle").getAttribute("aria-expanded"),
    ).toBe("false");
  });

  it("keeps the current item and draft when the unsaved-changes confirm is cancelled", async () => {
    const confirmDiscardUnsaved = vi.fn().mockResolvedValue(false);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ confirmDiscardUnsaved }),
    );
    await awaitTitleField();
    await dirtyMetadataTitle("Draft must survive cancelled switch");
    await openTranslationsPanel();

    fireEvent.click(screen.getByTestId("translations-open-variant-43"));
    await waitFor(() => {
      expect(confirmDiscardUnsaved).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByTestId("assembly-content-id").textContent).toContain(
      "42",
    );
    expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
    expect(
      (screen.getByTestId("assembly-metadata-field-page_title") as HTMLInputElement)
        .value,
    ).toBe("Draft must survive cancelled switch");
  });

  it("switches to the variant after the unsaved-changes confirm is approved", async () => {
    const loadFields = vi.fn(async (id: string) => ({
      ...pageFields,
      contentId: id,
      name: id === "42" ? "Home" : "About",
    }));
    const confirmDiscardUnsaved = vi.fn().mockResolvedValue(true);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadFields, confirmDiscardUnsaved }),
    );
    await awaitTitleField();
    await dirtyMetadataTitle("Draft discarded on variant switch");
    await openTranslationsPanel();

    fireEvent.click(screen.getByTestId("translations-open-variant-43"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-content-id").textContent).toContain(
        "43",
      );
    });
    expect(loadFields).toHaveBeenCalledWith("43");
    expect(confirmDiscardUnsaved).toHaveBeenCalledTimes(1);
  });

  it("drops a variant-switch confirm resolved after navigating to another item (stale epoch)", async () => {
    let resolveConfirm: ((value: boolean) => void) | null = null;
    const confirmDiscardUnsaved = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveConfirm = resolve;
        }),
    );
    const loadFields = vi.fn(async (id: string) => ({
      ...pageFields,
      contentId: id,
      name: id === "42" ? "Home" : "About",
    }));
    render(
      <MemoryRouter initialEntries={["/assembly?contentId=42&templateId=7"]}>
        <Routes>
          <Route
            path="/assembly"
            element={
              <>
                <AssemblyHost
                  {...baseProps({ loadFields, confirmDiscardUnsaved })}
                />
                <NavProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await awaitTitleField();
    await dirtyMetadataTitle("Draft for item 42");
    await openTranslationsPanel();

    fireEvent.click(screen.getByTestId("translations-open-variant-43"));
    await waitFor(() => {
      expect(confirmDiscardUnsaved).toHaveBeenCalledTimes(1);
    });

    // Navigate elsewhere while the confirm is still pending, dirty the new
    // item, then approve: the stale approval must neither switch away from
    // the new item nor discard its drafts (#9509 — the discard step itself
    // is epoch-guarded, not just the caller's post-confirm stale check).
    fireEvent.click(screen.getByTestId("nav-probe"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-content-id").textContent).toContain(
        "46",
      );
    });
    await awaitTitleField();
    // Dirty item 46 state-aware: the metadata panel/group may still be open
    // from item 42's session, so only toggle what is actually collapsed.
    if (!screen.queryByTestId("assembly-metadata-field-page_title")) {
      const metadataToggle = screen.getByTestId("assembly-metadata-toggle");
      if (metadataToggle.getAttribute("aria-expanded") !== "true") {
        fireEvent.click(metadataToggle);
      }
      await waitFor(() => {
        expect(screen.getByTestId("editor-metadata-group-toggle-seo")).toBeTruthy();
      });
      fireEvent.click(screen.getByTestId("editor-metadata-group-toggle-seo"));
      await waitFor(() => {
        expect(screen.getByTestId("assembly-metadata-field-page_title")).toBeTruthy();
      });
    }
    fireEvent.change(screen.getByTestId("assembly-metadata-field-page_title"), {
      target: { value: "Draft for item 46 must survive" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
    });
    await act(async () => {
      resolveConfirm?.(true);
      await Promise.resolve();
    });
    expect(screen.getByTestId("assembly-content-id").textContent).toContain(
      "46",
    );
    expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
    expect(
      (screen.getByTestId("assembly-metadata-field-page_title") as HTMLInputElement)
        .value,
    ).toBe("Draft for item 46 must survive");
    expect(
      loadFields.mock.calls.map((call) => call[0]),
    ).not.toContain("43");
  });

  it("lands on the single newly created variant", async () => {
    const loadFields = vi.fn(async (id: string) => ({
      ...pageFields,
      contentId: id,
      name: id === "42" ? "Home" : "About",
    }));
    const createTranslationVariants = vi.fn().mockResolvedValue({
      created: [{ contentId: 44, locale: "de-de", role: "translation" }],
    });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadFields, createTranslationVariants }),
    );
    await awaitTitleField();
    await openTranslationsPanel();
    await waitFor(() => {
      expect(
        screen.getByTestId("translations-locale-option-de-de"),
      ).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("translations-locale-option-de-de"));
    fireEvent.click(screen.getByTestId("translations-create-submit"));
    await waitFor(() => {
      expect(createTranslationVariants).toHaveBeenCalledWith({
        itemIds: [42],
        locales: ["de-de"],
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-content-id").textContent).toContain(
        "44",
      );
    });
    expect(loadFields).toHaveBeenCalledWith("44");
  });

  it("does not navigate when creation returns multiple variants", async () => {
    const createTranslationVariants = vi.fn().mockResolvedValue({
      created: [
        { contentId: 44, locale: "de-de", role: "translation" },
        { contentId: 45, locale: "es-es", role: "translation" },
      ],
    });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ createTranslationVariants }),
    );
    await awaitTitleField();
    await openTranslationsPanel();
    await waitFor(() => {
      expect(
        screen.getByTestId("translations-locale-option-de-de"),
      ).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("translations-locale-option-de-de"));
    fireEvent.click(screen.getByTestId("translations-create-submit"));
    await waitFor(() => {
      expect(createTranslationVariants).toHaveBeenCalledTimes(1);
    });
    // Give any (incorrect) landing a chance to fire, then assert we stayed.
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByTestId("assembly-content-id").textContent).toContain(
      "42",
    );
  });

  it("does not navigate when a create completes after leaving the editor (#9471)", async () => {
    let resolveCreate: ((value: CreateTranslationsResult) => void) | null =
      null;
    const createTranslationVariants = vi.fn(
      (_body: { itemIds: number[]; locales?: string[] }) =>
        new Promise<CreateTranslationsResult>((resolve) => {
          resolveCreate = resolve;
        }),
    );
    const loadFields = vi.fn(async (id: string) => ({
      ...pageFields,
      contentId: id,
      name: id === "42" ? "Home" : "About",
    }));
    function AwayProbe(): React.ReactElement {
      const navigate = useNavigate();
      return (
        <button
          type="button"
          data-testid="away-probe"
          onClick={() => navigate("/explorer")}
        >
          Leave editor
        </button>
      );
    }
    render(
      <MemoryRouter initialEntries={["/assembly?contentId=42&templateId=7"]}>
        <Routes>
          <Route
            path="/assembly"
            element={
              <>
                <AssemblyHost
                  {...baseProps({ loadFields, createTranslationVariants })}
                />
                <AwayProbe />
              </>
            }
          />
          <Route
            path="/explorer"
            element={<div data-testid="away-marker">Away</div>}
          />
        </Routes>
      </MemoryRouter>,
    );
    await awaitTitleField();
    await openTranslationsPanel();
    await waitFor(() => {
      expect(
        screen.getByTestId("translations-locale-option-de-de"),
      ).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("translations-locale-option-de-de"));
    fireEvent.click(screen.getByTestId("translations-create-submit"));
    await waitFor(() => {
      expect(createTranslationVariants).toHaveBeenCalledTimes(1);
    });

    // The author leaves the visual editor while the create POST is still
    // in flight: the host (and panel) unmount and the unmount cleanup
    // bumps the lifecycle epoch (#9368). The late onCreated landing must be
    // a no-op instead of navigating back over the author's navigation.
    fireEvent.click(screen.getByTestId("away-probe"));
    await waitFor(() => {
      expect(screen.getByTestId("away-marker")).toBeTruthy();
    });
    act(() => {
      resolveCreate?.({
        created: [{ contentId: 44, locale: "de-de", role: "translation" }],
      });
    });
    await act(async () => {});
    expect(screen.getByTestId("away-marker")).toBeTruthy();
    expect(loadFields.mock.calls.map((call) => call[0])).not.toContain("44");
  });

  it("does not discard the new item's drafts when an overlapping create from the previous item resolves late (#9503)", async () => {
    const resolvers: Array<(value: CreateTranslationsResult) => void> = [];
    const createTranslationVariants = vi.fn(
      (_body: { itemIds: number[]; locales?: string[] }) =>
        new Promise<CreateTranslationsResult>((resolve) => {
          resolvers.push(resolve);
        }),
    );
    const loadFields = vi.fn(async (id: string) => ({
      ...pageFields,
      contentId: id,
      name: id === "42" ? "Home" : "About",
    }));
    const confirmDiscardUnsaved = vi.fn().mockResolvedValue(true);
    render(
      <MemoryRouter initialEntries={["/assembly?contentId=42&templateId=7"]}>
        <Routes>
          <Route
            path="/assembly"
            element={
              <>
                <AssemblyHost
                  {...baseProps({
                    loadFields,
                    createTranslationVariants,
                    confirmDiscardUnsaved,
                  })}
                />
                <NavProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await awaitTitleField();
    await openTranslationsPanel();
    await waitFor(() => {
      expect(
        screen.getByTestId("translations-locale-option-de-de"),
      ).toBeTruthy();
    });

    // Create A on item 42 goes in flight and stays pending.
    fireEvent.click(screen.getByTestId("translations-locale-option-de-de"));
    fireEvent.click(screen.getByTestId("translations-create-submit"));
    await waitFor(() => {
      expect(createTranslationVariants).toHaveBeenCalledTimes(1);
    });
    expect(createTranslationVariants).toHaveBeenLastCalledWith({
      itemIds: [42],
      locales: ["de-de"],
    });

    // The author switches to item 46 while A is still in flight (lifecycle
    // epoch bumps, the item-42 panel closes/unmounts), then starts create
    // B there and dirties B's draft.
    fireEvent.click(screen.getByTestId("nav-probe"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-content-id").textContent).toContain(
        "46",
      );
    });
    await openTranslationsPanel();
    await waitFor(() => {
      expect(
        screen.getByTestId("translations-locale-option-de-de"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("translations-locale-option-de-de"));
    fireEvent.click(screen.getByTestId("translations-create-submit"));
    await waitFor(() => {
      expect(createTranslationVariants).toHaveBeenCalledTimes(2);
    });
    expect(createTranslationVariants).toHaveBeenLastCalledWith({
      itemIds: [46],
      locales: ["de-de"],
    });
    await dirtyMetadataTitle("B draft must survive the late A landing");

    // A resolves late, out of order (B still in flight). Its landing must
    // validate against A's own pre-POST epoch — now stale — so it never
    // reaches the discard guard: no confirm prompt, B's draft intact, no
    // navigation to A's created copy.
    act(() => {
      resolvers[0]?.({
        created: [{ contentId: 44, locale: "de-de", role: "translation" }],
      });
    });
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(confirmDiscardUnsaved).not.toHaveBeenCalled();
    expect(screen.getByTestId("assembly-content-id").textContent).toContain(
      "46",
    );
    expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
    expect(
      (screen.getByTestId("assembly-metadata-field-page_title") as HTMLInputElement)
        .value,
    ).toBe("B draft must survive the late A landing");
    expect(loadFields.mock.calls.map((call) => call[0])).not.toContain("44");

    // B then resolves: its own fresh epoch lands on B's created copy
    // through the discard guard exactly once (the user-approved switch).
    act(() => {
      resolvers[1]?.({
        created: [{ contentId: 47, locale: "de-de", role: "translation" }],
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-content-id").textContent).toContain(
        "47",
      );
    });
    expect(confirmDiscardUnsaved).toHaveBeenCalledTimes(1);
    expect(loadFields).toHaveBeenCalledWith("47");
    expect(loadFields.mock.calls.map((call) => call[0])).not.toContain("44");
  });
});
