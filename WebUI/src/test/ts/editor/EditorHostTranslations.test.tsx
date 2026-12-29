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
import { MemoryRouter, Route, Routes, useNavigate } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TranslationAuthError, TranslationConflictError, type CreateTranslationsResult } from "../../../main/ts/api/contentExplorer/translationsApi";
import * as localesApi from "../../../main/ts/api/developer/localesApi";
import { EditorHost } from "../../../main/ts/editor/EditorHost";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";

const fieldsFor = (id: string): ItemEditorFields => ({
  contentId: id,
  contentType: "percPage",
  name: "Home",
  checkoutUser: "admin",
  revision: 1,
  fields: [{ name: "sys_title", value: `Title ${id}` }],
});

function renderHost(
  props: Partial<React.ComponentProps<typeof EditorHost>> = {},
  entry = "/editor?contentId=42&mode=edit",
) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route
          path="/editor"
          element={
            <EditorHost
              loadFields={async (id) => fieldsFor(id)}
              checkout={async () => undefined}
              loadType={async () => ({
                fields: [{ name: "sys_title", label: "Title" }],
              })}
              loadTransitions={async () => ({ transitionTriggers: [] })}
              loadContentTypes={async () => []}
              loadTranslationLocales={async () => [
                { languageString: "en-us", label: "English" },
                { languageString: "fr-fr", label: "French" },
                { languageString: "de-de", label: "German" },
              ]}
              {...props}
            />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("EditorHost translation targets default to the content-usable slice (#6387)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("requests contentUsableOnly locales and hides system-only rows", async () => {
    const listLocales = vi.spyOn(localesApi, "listLocales").mockResolvedValue([
      { languageString: "fr-fr", label: "French", contentUsable: true },
      { languageString: "sys-only", label: "System only", contentUsable: false },
      { languageString: "de-de", label: "German" },
    ]);
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                loadFields={async (id) => fieldsFor(id)}
                checkout={async () => undefined}
                loadType={async () => ({
                  fields: [{ name: "sys_title", label: "Title" }],
                })}
                loadTransitions={async () => ({ transitionTriggers: [] })}
                loadContentTypes={async () => []}
                loadTranslationVariants={async () => ({
                  itemId: 42,
                  locale: "en-us",
                  variants: [
                    { contentId: 42, locale: "en-us", role: "source" },
                  ],
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByTestId("translations-locale-option-fr-fr")).toBeTruthy();
    expect(await screen.findByTestId("translations-locale-option-de-de")).toBeTruthy();
    expect(
      screen.queryByTestId("translations-locale-option-sys-only"),
    ).toBeNull();
    expect(listLocales).toHaveBeenCalledWith({ contentUsableOnly: true });
  });
});

describe("EditorHost translation variants (#4816)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("lists locales and opens the chosen variant", async () => {
    const loadFields = vi.fn(async (id: string) => fieldsFor(id));
    renderHost({
      loadFields,
      loadTranslationVariants: async () => ({
        itemId: 42,
        locale: "en-us",
        variants: [
          { contentId: 42, locale: "en-us", role: "source" },
          { contentId: 900, locale: "fr-fr", role: "translation" },
        ],
      }),
    });
    expect(await screen.findByTestId("translations-variant-row-900")).toBeTruthy();
    fireEvent.click(screen.getByTestId("translations-open-variant-900"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-content-id").textContent).toMatch(/900/);
    });
    expect(loadFields).toHaveBeenCalledWith("900");
    expect(screen.getByTestId("editor-host")).toBeTruthy();
  });

  it("creates one locale and opens that copy", async () => {
    const loadFields = vi.fn(async (id: string) => fieldsFor(id));
    const createTranslationVariants = vi.fn(async () => ({
      created: [{ contentId: 901, locale: "de-de", role: "translation" }],
    }));
    renderHost({
      loadFields,
      loadTranslationVariants: async (itemId) =>
        itemId === "901"
          ? {
              itemId: 901,
              locale: "de-de",
              variants: [{ contentId: 901, locale: "de-de", role: "translation" }],
            }
          : {
              itemId: 42,
              locale: "en-us",
              variants: [{ contentId: 42, locale: "en-us", role: "source" }],
            },
      createTranslationVariants,
    });
    fireEvent.click(await screen.findByTestId("translations-locale-option-de-de"));
    fireEvent.click(screen.getByTestId("translations-create-submit"));
    // createVariants resolves after the click's act(), so the content-id
    // render can commit before the load effect records the new id (#4830).
    await waitFor(() => {
      expect(screen.getByTestId("editor-content-id").textContent).toMatch(/901/);
      expect(loadFields).toHaveBeenCalledWith("901");
    });
    expect(createTranslationVariants).toHaveBeenCalledWith({
      itemIds: [42],
      locales: ["de-de"],
    });
  });

  it("shows permission and duplicate errors without blanking the host", async () => {
    const { unmount } = renderHost({
      loadTranslationVariants: async () => {
        throw new TranslationAuthError("Not allowed");
      },
    });
    expect(await screen.findByTestId("translations-panel")).toHaveAttribute(
      "data-testid-state",
      "auth",
    );
    expect(screen.getByTestId("editor-host")).toBeTruthy();
    expect(screen.getByTestId("editor-content-id")).toBeTruthy();
    unmount();

    renderHost({
      loadTranslationVariants: async () => ({
        itemId: 42,
        locale: "en-us",
        variants: [{ contentId: 42, locale: "en-us", role: "source" }],
      }),
      createTranslationVariants: async () => {
        throw new TranslationConflictError("exists");
      },
    });
    fireEvent.click(await screen.findByTestId("translations-locale-option-de-de"));
    fireEvent.click(screen.getByTestId("translations-create-submit"));
    expect(await screen.findByTestId("translations-create-error")).toBeTruthy();
    expect(screen.getByTestId("editor-host")).toBeTruthy();
    expect(screen.getByTestId("editor-field-sys_title")).toBeTruthy();
  });

  it("does not navigate when a create completes after leaving the editor (#9502)", async () => {
    let resolveCreate: ((value: CreateTranslationsResult) => void) | null =
      null;
    const createTranslationVariants = vi.fn(
      (_body: { itemIds: number[]; locales?: string[] }) =>
        new Promise<CreateTranslationsResult>((resolve) => {
          resolveCreate = resolve;
        }),
    );
    const loadFields = vi.fn(async (id: string) => fieldsFor(id));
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
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <>
                <EditorHost
                  loadFields={loadFields}
                  checkout={async () => undefined}
                  loadType={async () => ({
                    fields: [{ name: "sys_title", label: "Title" }],
                  })}
                  loadTransitions={async () => ({ transitionTriggers: [] })}
                  loadContentTypes={async () => []}
                  loadTranslationLocales={async () => [
                    { languageString: "de-de", label: "German" },
                  ]}
                  loadTranslationVariants={async (itemId) => ({
                    itemId: Number(itemId),
                    locale: "en-us",
                    variants: [
                      { contentId: Number(itemId), locale: "en-us", role: "source" },
                    ],
                  })}
                  createTranslationVariants={createTranslationVariants}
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
    fireEvent.click(await screen.findByTestId("translations-locale-option-de-de"));
    fireEvent.click(screen.getByTestId("translations-create-submit"));
    await waitFor(() => {
      expect(createTranslationVariants).toHaveBeenCalledTimes(1);
    });

    // The author leaves the editor while the create POST is still in
    // flight: the host (and panel) unmount and the unmount cleanup bumps
    // the schedule epoch. The late onCreated landing must be a no-op
    // instead of navigating back over the author's navigation (#9502).
    fireEvent.click(screen.getByTestId("away-probe"));
    await waitFor(() => {
      expect(screen.getByTestId("away-marker")).toBeTruthy();
    });
    act(() => {
      resolveCreate?.({
        created: [{ contentId: 901, locale: "de-de", role: "translation" }],
      });
    });
    await act(async () => {});
    expect(screen.getByTestId("away-marker")).toBeTruthy();
    expect(loadFields.mock.calls.map((call) => call[0])).not.toContain("901");
  });

  it("does not prompt or navigate when a create from the previous item resolves late (#9502)", async () => {
    const resolvers: Array<(value: CreateTranslationsResult) => void> = [];
    const createTranslationVariants = vi.fn(
      (_body: { itemIds: number[]; locales?: string[] }) =>
        new Promise<CreateTranslationsResult>((resolve) => {
          resolvers.push(resolve);
        }),
    );
    const loadFields = vi.fn(async (id: string) => fieldsFor(id));
    const confirmLeaveUnsaved = vi.fn(() => true);
    function NavProbe(): React.ReactElement {
      const navigate = useNavigate();
      return (
        <button
          type="button"
          data-testid="nav-probe"
          onClick={() => navigate("/editor?contentId=46&mode=edit")}
        >
          Open item 46
        </button>
      );
    }
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <>
                <EditorHost
                  loadFields={loadFields}
                  checkout={async () => undefined}
                  loadType={async () => ({
                    fields: [{ name: "sys_title", label: "Title" }],
                  })}
                  loadTransitions={async () => ({ transitionTriggers: [] })}
                  loadContentTypes={async () => []}
                  loadTranslationLocales={async () => [
                    { languageString: "de-de", label: "German" },
                  ]}
                  loadTranslationVariants={async (itemId) => ({
                    itemId: Number(itemId),
                    locale: "en-us",
                    variants: [
                      { contentId: Number(itemId), locale: "en-us", role: "source" },
                    ],
                  })}
                  createTranslationVariants={createTranslationVariants}
                  confirmLeaveUnsaved={confirmLeaveUnsaved}
                />
                <NavProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByTestId("translations-locale-option-de-de"));
    fireEvent.click(screen.getByTestId("translations-create-submit"));
    await waitFor(() => {
      expect(createTranslationVariants).toHaveBeenCalledTimes(1);
    });
    expect(createTranslationVariants).toHaveBeenLastCalledWith({
      itemIds: [42],
      locales: ["de-de"],
    });

    // The author switches to item 46 while the create on 42 is still in
    // flight, then dirties 46's draft.
    fireEvent.click(screen.getByTestId("nav-probe"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-content-id").textContent).toMatch(/46/);
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-sys_title")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-field-sys_title"), {
      target: { value: "B draft must survive the late landing" },
    });

    // The create on 42 resolves late. Its landing must validate against
    // its own pre-POST guard — now stale (live item is 46) — so it never
    // reaches the leave/discard prompt: no confirm, B's draft intact, no
    // navigation to the created copy (#9502, #9503 pattern).
    act(() => {
      resolvers[0]?.({
        created: [{ contentId: 901, locale: "de-de", role: "translation" }],
      });
    });
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(confirmLeaveUnsaved).not.toHaveBeenCalled();
    expect(screen.getByTestId("editor-content-id").textContent).toMatch(/46/);
    expect(
      (screen.getByTestId("editor-field-sys_title") as HTMLInputElement).value,
    ).toBe("B draft must survive the late landing");
    expect(loadFields.mock.calls.map((call) => call[0])).not.toContain("901");
  });
});
