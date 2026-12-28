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
import {
  AssemblyHost,
  SLOT_ITEM_DRAG_MIME,
} from "../../../main/ts/assembly/AssemblyHost";
import type { MenuAction } from "../../../main/ts/api/contentExplorer/types";
import type { ContentTypeFieldSummary } from "../../../main/ts/api/developer/types";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";

function pageFields(restored = false): ItemEditorFields {
  return {
    contentId: "42",
    contentType: "percPage",
    name: "Home",
    checkoutUser: "Admin",
    revision: restored ? 4 : 3,
    fields: [
      { name: "sys_title", value: "Home" },
      {
        name: "displaytitle",
        value: restored ? "Restored welcome" : "Welcome",
      },
      {
        name: "page_title",
        value: restored ? "Restored home page" : "Home page",
      },
      { name: "page_description", value: "Welcome home" },
      { name: "page_noindex", value: "no" },
    ],
  };
}

const pageSchema: ContentTypeFieldSummary[] = [
  { name: "sys_title", label: "Title", control: "sys_EditBox", required: true },
  { name: "displaytitle", label: "Display title", control: "sys_EditBox" },
  {
    name: "page_title",
    label: "Browser title",
    control: "sys_EditBox",
    required: true,
  },
  {
    name: "page_description",
    label: "Description",
    control: "sys_TextArea",
  },
  {
    name: "page_noindex",
    label: "No index",
    control: "sys_SingleCheckBox",
    dataType: "boolean",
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

function revisionsSummary(restorable = true) {
  return {
    restorable,
    currentRevision: 2,
    revisions: [
      {
        revId: 1,
        lastModifiedDate: "2026-12-01T00:00:00Z",
        lastModifier: "editor1",
        status: "Draft",
      },
      {
        revId: 2,
        lastModifiedDate: "2026-12-02T00:00:00Z",
        lastModifier: "Admin",
        status: "Draft",
      },
    ],
    comments: [],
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
    checkout: vi.fn().mockResolvedValue({
      checkOutUser: "Admin",
      currentUser: "Admin",
    }),
    loadFields: vi.fn().mockResolvedValue(pageFields()),
    loadType: vi.fn().mockResolvedValue({ fields: pageSchema }),
    loadCanvas: vi
      .fn()
      .mockResolvedValue({ ownerId: 42, templateId: 7, slots: [] }),
    loadTransitions: vi.fn().mockResolvedValue({
      stateName: "Draft",
      transitionTriggers: [],
    }),
    loadPageOverrides: vi.fn().mockResolvedValue(null),
    getPreviewDocument: () => null,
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
      onClick={() => navigate("/assembly?contentId=43&templateId=7")}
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

async function awaitEnabled(testId: string): Promise<void> {
  await waitFor(() => {
    const button = screen.getByTestId(testId) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
  });
}

async function openRestorePanel(
  loadRevisions: ReturnType<typeof vi.fn>,
): Promise<void> {
  await awaitTitleField();
  expect(loadRevisions).not.toHaveBeenCalled();
  await awaitEnabled("assembly-restore-toggle");
  fireEvent.click(screen.getByTestId("assembly-restore-toggle"));
  await waitFor(() => {
    expect(screen.getByTestId("assembly-restore-panel")).toBeTruthy();
  });
  await waitFor(() => {
    expect(loadRevisions).toHaveBeenCalledWith(42);
  });
}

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

describe("AssemblyHost revision restore (#9369)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("confirms, restores the selected revision, and refreshes content + preview", async () => {
    let restored = false;
    const loadFields = vi.fn(async (id: string) => ({
      ...pageFields(restored),
      contentId: id,
    }));
    const restoreRevision = vi.fn(async () => {
      restored = true;
    });
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    const confirmRestore = vi.fn().mockReturnValue(true);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadFields, loadRevisions, restoreRevision, confirmRestore }),
    );
    await openRestorePanel(loadRevisions);
    await waitFor(() => {
      expect(screen.getByTestId("assembly-restore-select")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("assembly-overlay-field-displaytitle") as HTMLInputElement)
        .value,
    ).toBe("Welcome");

    fireEvent.change(screen.getByTestId("assembly-restore-select"), {
      target: { value: "1" },
    });
    fireEvent.click(screen.getByTestId("assembly-restore-confirm"));
    await waitFor(() => {
      expect(confirmRestore).toHaveBeenCalled();
    });
    const body = String(confirmRestore.mock.calls[0]?.[0] ?? "");
    expect(body).toMatch(/restore the selected revision/i);
    expect(body).toMatch(/unsaved edits will be lost/i);
    expect(body).toContain("#1");
    await waitFor(() => {
      expect(restoreRevision).toHaveBeenCalledWith("42", 1);
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-restore-done").textContent).toMatch(
        /prior revision restored/i,
      );
    });
    // Refreshed payload repainted the field bar; panel closed.
    await waitFor(() => {
      expect(
        (
          screen.getByTestId(
            "assembly-overlay-field-displaytitle",
          ) as HTMLInputElement
        ).value,
      ).toBe("Restored welcome");
    });
    expect(screen.queryByTestId("assembly-restore-panel")).toBeNull();
    expect(screen.queryByTestId("assembly-restore-error")).toBeNull();
    expect(loadFields.mock.calls.filter(([id]) => id === "42").length).toBeGreaterThan(1);
  });

  it("discards unsaved drafts on restore (confirm copy warns first)", async () => {
    let restored = false;
    const loadFields = vi.fn(async (id: string) => ({
      ...pageFields(restored),
      contentId: id,
    }));
    const restoreRevision = vi.fn(async () => {
      restored = true;
    });
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadFields,
        loadRevisions,
        restoreRevision,
        confirmRestore: () => true,
      }),
    );
    await openRestorePanel(loadRevisions);
    await dirtyMetadataTitle("Draft the restore must drop");
    fireEvent.click(screen.getByTestId("assembly-restore-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-restore-done").textContent).toMatch(
        /prior revision restored/i,
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-session-clean")).toBeTruthy();
    });
    expect(
      (
        screen.getByTestId(
          "assembly-metadata-field-page_title",
        ) as HTMLInputElement
      ).value,
    ).toBe("Restored home page");
  });

  it("does not restore when the confirm is cancelled", async () => {
    const restoreRevision = vi.fn().mockResolvedValue(undefined);
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadRevisions,
        restoreRevision,
        confirmRestore: () => false,
      }),
    );
    await openRestorePanel(loadRevisions);
    fireEvent.click(screen.getByTestId("assembly-restore-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-restore-select")).toBeTruthy();
    });
    expect(restoreRevision).not.toHaveBeenCalled();
    expect(screen.getByTestId("assembly-restore-done").textContent).toBe("");
    // Panel stays open so the author can pick again.
    expect(screen.getByTestId("assembly-restore-panel")).toBeTruthy();
  });

  it("uses the in-app confirm dialog when no seam is provided", async () => {
    const restoreRevision = vi.fn().mockResolvedValue(undefined);
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadRevisions, restoreRevision }),
    );
    await openRestorePanel(loadRevisions);
    fireEvent.click(screen.getByTestId("assembly-restore-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-confirm")).toBeTruthy();
    });
    expect(screen.getByTestId("assembly-confirm-body").textContent).toMatch(
      /restore the selected revision/i,
    );
    fireEvent.click(screen.getByTestId("assembly-confirm-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("assembly-confirm")).toBeNull();
    });
    expect(restoreRevision).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("assembly-restore-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-confirm")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-confirm-ok"));
    await waitFor(() => {
      expect(restoreRevision).toHaveBeenCalledWith("42", 1);
    });
  });

  it("keeps HTTP 403 on the panel and does not claim success", async () => {
    const restoreRevision = vi
      .fn()
      .mockRejectedValue({ status: 403, statusText: "Forbidden" });
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadRevisions,
        restoreRevision,
        confirmRestore: () => true,
      }),
    );
    await openRestorePanel(loadRevisions);
    fireEvent.click(screen.getByTestId("assembly-restore-confirm"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-restore-error").textContent,
      ).toMatch(/not allowed to restore/i);
    });
    expect(screen.getByTestId("assembly-restore-done").textContent).toBe("");
    expect(screen.getByTestId("assembly-restore-panel")).toBeTruthy();
  });

  it("shows a load error (not an empty list) when revisions fail to load", async () => {
    const loadRevisions = vi.fn().mockRejectedValue(new Error("boom"));
    renderHost("?contentId=42&templateId=7", baseProps({ loadRevisions }));
    await awaitTitleField();
    await awaitEnabled("assembly-restore-toggle");
    fireEvent.click(screen.getByTestId("assembly-restore-toggle"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-restore-load-error").textContent,
      ).toMatch(/could not load the revisions/i);
    });
    expect(screen.queryByTestId("assembly-restore-empty")).toBeNull();
  });

  it("shows the empty state and disables restore when there are no revisions", async () => {
    const loadRevisions = vi
      .fn()
      .mockResolvedValue({ restorable: true, revisions: [], comments: [] });
    renderHost("?contentId=42&templateId=7", baseProps({ loadRevisions }));
    await openRestorePanel(loadRevisions);
    await waitFor(() => {
      expect(screen.getByTestId("assembly-restore-empty").textContent).toMatch(
        /no prior revisions/i,
      );
    });
    expect(
      (screen.getByTestId("assembly-restore-confirm") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("disables restore when the server says the item is not restorable", async () => {
    const loadRevisions = vi
      .fn()
      .mockResolvedValue(revisionsSummary(false));
    renderHost("?contentId=42&templateId=7", baseProps({ loadRevisions }));
    await openRestorePanel(loadRevisions);
    await waitFor(() => {
      expect(screen.getByTestId("assembly-restore-select")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("assembly-restore-confirm") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("mounts the shared PromoteForm in the panel and refreshes after promote", async () => {
    let restored = false;
    const loadFields = vi.fn(async (id: string) => ({
      ...pageFields(restored),
      contentId: id,
    }));
    const restoreRevision = vi.fn(async () => {
      restored = true;
    });
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    const confirmRestore = vi.fn().mockReturnValue(true);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadFields, loadRevisions, restoreRevision, confirmRestore }),
    );
    await openRestorePanel(loadRevisions);
    await waitFor(() => {
      expect(screen.getByTestId("editor-promote-form")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-promote"));
    await waitFor(() => {
      expect(confirmRestore).toHaveBeenCalled();
    });
    const body = String(confirmRestore.mock.calls[0]?.[0] ?? "");
    expect(body).toMatch(/promote revision/i);
    expect(body).toMatch(/unsaved edits will be lost/i);
    await waitFor(() => {
      expect(restoreRevision).toHaveBeenCalledWith("42", 1);
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-promote-ok")).toBeTruthy();
    });
    await waitFor(() => {
      expect(
        (
          screen.getByTestId(
            "assembly-overlay-field-displaytitle",
          ) as HTMLInputElement
        ).value,
      ).toBe("Restored welcome");
    });
    expect(screen.getByTestId("assembly-restore-done").textContent).toMatch(
      /prior revision restored/i,
    );
    expect(screen.getByTestId("assembly-session-clean")).toBeTruthy();
  });

  it("drops a stale restore completion after navigating to another item", async () => {
    let resolveRestore: (() => void) | null = null;
    const restoreRevision = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveRestore = resolve;
        }),
    );
    const loadFields = vi.fn(async (id: string) => ({
      ...pageFields(false),
      contentId: id,
      name: id === "43" ? "About" : "Home",
    }));
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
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
                    loadRevisions,
                    restoreRevision,
                    confirmRestore: () => true,
                  })}
                />
                <NavProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await openRestorePanel(loadRevisions);
    fireEvent.click(screen.getByTestId("assembly-restore-confirm"));
    await waitFor(() => {
      expect(restoreRevision).toHaveBeenCalledWith("42", 1);
    });
    const callsBeforeNav = loadFields.mock.calls.length;
    fireEvent.click(screen.getByTestId("nav-probe"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-content-id").textContent).toContain(
        "43",
      );
    });
    expect(screen.getByTestId("assembly-restore-done").textContent).toBe("");
    await act(async () => {
      resolveRestore?.();
      await Promise.resolve();
    });
    expect(screen.getByTestId("assembly-restore-done").textContent).toBe("");
    // The stale completion must not refresh fields for the previous item.
    expect(
      loadFields.mock.calls.slice(callsBeforeNav).every(([id]) => id === "43"),
    ).toBe(true);
  });

  it("refuses a field save while a restore is in flight (Codex P1 serialization)", async () => {
    let resolveRestore: (() => void) | null = null;
    const restoreRevision = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveRestore = resolve;
        }),
    );
    const saveFields = vi.fn().mockResolvedValue(pageFields());
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadRevisions,
        restoreRevision,
        confirmRestore: () => true,
        saveFields: saveFields as never,
      }),
    );
    await openRestorePanel(loadRevisions);
    await dirtyMetadataTitle("Draft that must not save mid-restore");
    fireEvent.click(screen.getByTestId("assembly-restore-confirm"));
    await waitFor(() => {
      expect(restoreRevision).toHaveBeenCalledWith("42", 1);
    });
    fireEvent.click(screen.getByTestId("assembly-field-save"));
    expect(saveFields).not.toHaveBeenCalled();
    await act(async () => {
      resolveRestore?.();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-restore-done").textContent).toMatch(
        /prior revision restored/i,
      );
    });
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("does not promote after switching to Preview only during the promote confirm (Codex P1)", async () => {
    let resolveConfirm: ((value: boolean) => void) | null = null;
    const confirmRestore = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveConfirm = resolve;
        }),
    );
    const restoreRevision = vi.fn().mockResolvedValue(undefined);
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadRevisions, restoreRevision, confirmRestore }),
    );
    await openRestorePanel(loadRevisions);
    await waitFor(() => {
      expect(screen.getByTestId("editor-promote-form")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-promote"));
    await waitFor(() => {
      expect(confirmRestore).toHaveBeenCalled();
    });
    // Preview only unmounts the panel while the confirm is pending.
    fireEvent.click(screen.getByTestId("assembly-preview-only-toggle"));
    await waitFor(() => {
      expect(screen.queryByTestId("assembly-restore-panel")).toBeNull();
    });
    await act(async () => {
      resolveConfirm?.(true);
      await Promise.resolve();
    });
    expect(restoreRevision).not.toHaveBeenCalled();
    // No lock leaked: leaving Preview only re-enables Stage immediately.
    fireEvent.click(screen.getByTestId("assembly-preview-only-toggle"));
    await awaitEnabled("assembly-stage-item");
  });

  it("refuses promote when a field save starts during the promote confirm (Codex P2 stale busy-state)", async () => {
    let resolveConfirm: ((value: boolean) => void) | null = null;
    const confirmRestore = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveConfirm = resolve;
        }),
    );
    let resolveSave: ((value: ItemEditorFields) => void) | null = null;
    const saveFields = vi.fn(
      () =>
        new Promise<ItemEditorFields>((resolve) => {
          resolveSave = resolve;
        }),
    );
    const restoreRevision = vi.fn().mockResolvedValue(undefined);
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadRevisions,
        restoreRevision,
        confirmRestore,
        saveFields: saveFields as never,
      }),
    );
    await openRestorePanel(loadRevisions);
    await waitFor(() => {
      expect(screen.getByTestId("editor-promote-form")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-promote"));
    await waitFor(() => {
      expect(confirmRestore).toHaveBeenCalled();
    });
    // A field save starts while the promote confirm is still pending.
    // The promote seam must see the live saving state after the confirm,
    // not the click-time closure (savingFields was false then).
    await dirtyMetadataTitle("Save started during the promote confirm");
    fireEvent.click(screen.getByTestId("assembly-field-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    await act(async () => {
      resolveConfirm?.(true);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-promote-error")).toBeTruthy();
    });
    expect(restoreRevision).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-promote-ok")).toBeNull();
    await act(async () => {
      resolveSave?.(pageFields());
      await Promise.resolve();
    });
  });

  it("promotes when a field save in flight at the promote click finishes during the confirm (Codex P2 stale busy-state)", async () => {
    let resolveConfirm: ((value: boolean) => void) | null = null;
    const confirmRestore = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveConfirm = resolve;
        }),
    );
    let resolveSave: ((value: ItemEditorFields) => void) | null = null;
    const saveFields = vi.fn(
      () =>
        new Promise<ItemEditorFields>((resolve) => {
          resolveSave = resolve;
        }),
    );
    const restoreRevision = vi.fn().mockResolvedValue(undefined);
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadRevisions,
        restoreRevision,
        confirmRestore,
        saveFields: saveFields as never,
      }),
    );
    await openRestorePanel(loadRevisions);
    await waitFor(() => {
      expect(screen.getByTestId("editor-promote-form")).toBeTruthy();
    });
    // The save is in flight when the promote is clicked (the stale
    // closure would still see savingFields=true after it finishes).
    await dirtyMetadataTitle("Save in flight at the promote click");
    fireEvent.click(screen.getByTestId("assembly-field-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    fireEvent.click(screen.getByTestId("editor-promote"));
    await waitFor(() => {
      expect(confirmRestore).toHaveBeenCalled();
    });
    await act(async () => {
      resolveSave?.(pageFields());
      await Promise.resolve();
    });
    await awaitEnabled("assembly-field-save");
    await act(async () => {
      resolveConfirm?.(true);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(restoreRevision).toHaveBeenCalledWith("42", 1);
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-promote-ok")).toBeTruthy();
    });
  });

  it("does not apply a stale canvas refresh after navigating mid-refresh (Codex P2)", async () => {
    let restored = false;
    let resolveCanvas: ((canvas: unknown) => void) | null = null;
    const loadCanvas = vi.fn((ownerId: number) => {
      if (restored && ownerId === 42) {
        return new Promise((resolve) => {
          resolveCanvas = resolve;
        });
      }
      return Promise.resolve({ ownerId, templateId: 7, slots: [] });
    });
    const restoreRevision = vi.fn(async () => {
      restored = true;
    });
    const loadFields = vi.fn(async (id: string) => ({
      ...pageFields(false),
      contentId: id,
      name: id === "43" ? "About" : "Home",
    }));
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    render(
      <MemoryRouter initialEntries={["/assembly?contentId=42&templateId=7"]}>
        <Routes>
          <Route
            path="/assembly"
            element={
              <>
                <AssemblyHost
                  {...baseProps({
                    loadCanvas: loadCanvas as never,
                    loadFields,
                    loadRevisions,
                    restoreRevision,
                    confirmRestore: () => true,
                  })}
                />
                <NavProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await openRestorePanel(loadRevisions);
    fireEvent.click(screen.getByTestId("assembly-restore-confirm"));
    await waitFor(() => {
      expect(restoreRevision).toHaveBeenCalledWith("42", 1);
    });
    await waitFor(() => {
      expect(resolveCanvas).not.toBeNull();
    });
    fireEvent.click(screen.getByTestId("nav-probe"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-content-id").textContent).toContain(
        "43",
      );
    });
    await act(async () => {
      resolveCanvas?.({
        ownerId: 42,
        templateId: 7,
        slots: [{ slotId: 9, name: "Stale", label: "Stale", items: [] }],
      });
      await Promise.resolve();
    });
    expect(screen.getByTestId("assembly-restore-done").textContent).toBe("");
    await waitFor(() => {
      expect(screen.getByTestId("assembly-slot-empty")).toBeTruthy();
    });
    expect(screen.queryByTestId("assembly-slot-list")).toBeNull();
  });

  it("refreshes promoted content even when Preview only unmounts the form mid-flight (Codex P2 round 2)", async () => {
    let restored = false;
    let resolveRestore: (() => void) | null = null;
    const restoreRevision = vi.fn(() => {
      restored = true;
      return new Promise<void>((resolve) => {
        resolveRestore = resolve;
      });
    });
    const loadFields = vi.fn(async (id: string) => ({
      ...pageFields(restored),
      contentId: id,
    }));
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadFields,
        loadRevisions,
        restoreRevision,
        confirmRestore: () => true,
      }),
    );
    await openRestorePanel(loadRevisions);
    await waitFor(() => {
      expect(screen.getByTestId("editor-promote-form")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-promote"));
    await waitFor(() => {
      expect(restoreRevision).toHaveBeenCalledWith("42", 1);
    });
    // Preview only unmounts the form while the promote flight is pending.
    fireEvent.click(screen.getByTestId("assembly-preview-only-toggle"));
    await waitFor(() => {
      expect(screen.queryByTestId("assembly-restore-panel")).toBeNull();
    });
    await act(async () => {
      resolveRestore?.();
      await Promise.resolve();
    });
    fireEvent.click(screen.getByTestId("assembly-preview-only-toggle"));
    await waitFor(() => {
      expect(
        (
          screen.getByTestId(
            "assembly-overlay-field-displaytitle",
          ) as HTMLInputElement
        ).value,
      ).toBe("Restored welcome");
    });
    expect(screen.getByTestId("assembly-restore-done").textContent).toMatch(
      /prior revision restored/i,
    );
  });

  it("refuses check-in, check-out, and workflow transitions during a restore flight (Codex P2 round 2)", async () => {
    let resolveRestore: (() => void) | null = null;
    const restoreRevision = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveRestore = resolve;
        }),
    );
    const checkInPage = vi.fn().mockResolvedValue(undefined);
    const checkOutPage = vi.fn().mockResolvedValue(undefined);
    const runWorkflowTransition = vi.fn().mockResolvedValue(undefined);
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadRevisions,
        restoreRevision,
        confirmRestore: () => true,
        checkInPage,
        checkOutPage,
        runWorkflowTransition: runWorkflowTransition as never,
        loadTransitions: vi.fn().mockResolvedValue({
          stateName: "Draft",
          transitionTriggers: ["Submit"],
        }),
      }),
    );
    await openRestorePanel(loadRevisions);
    fireEvent.click(screen.getByTestId("assembly-restore-confirm"));
    await waitFor(() => {
      expect(restoreRevision).toHaveBeenCalledWith("42", 1);
    });
    fireEvent.click(screen.getByTestId("assembly-checkin"));
    fireEvent.click(screen.getByTestId("assembly-checkout"));
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
    expect(checkInPage).not.toHaveBeenCalled();
    expect(checkOutPage).not.toHaveBeenCalled();
    expect(runWorkflowTransition).not.toHaveBeenCalled();
    await act(async () => {
      resolveRestore?.();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-restore-done").textContent).toMatch(
        /prior revision restored/i,
      );
    });
    expect(checkInPage).not.toHaveBeenCalled();
    expect(checkOutPage).not.toHaveBeenCalled();
    expect(runWorkflowTransition).not.toHaveBeenCalled();
  });

  it("fetches a fresh revision-pinned preview URL after restore (Codex P1 round 3)", async () => {
    let restored = false;
    const fetchPreview = vi.fn(async () => ({
      previewUrl: `/assembler/render?sys_contentid=42&sys_template=7&sys_revision=${
        restored ? 1 : 2
      }`,
      contentId: 42,
      templateId: 7,
      revision: restored ? 1 : 2,
    }));
    const restoreRevision = vi.fn(async () => {
      restored = true;
    });
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ fetchPreview, loadRevisions, restoreRevision, confirmRestore: () => true }),
    );
    await openRestorePanel(loadRevisions);
    await waitFor(() => {
      const frame = screen.getByTestId(
        "assembly-preview-frame",
      ) as HTMLIFrameElement;
      expect(frame.src).toContain("sys_revision=2");
    });
    const callsBefore = fetchPreview.mock.calls.length;
    fireEvent.click(screen.getByTestId("assembly-restore-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-restore-done").textContent).toMatch(
        /prior revision restored/i,
      );
    });
    await waitFor(() => {
      const frame = screen.getByTestId(
        "assembly-preview-frame",
      ) as HTMLIFrameElement;
      expect(frame.src).toContain("sys_revision=1");
    });
    expect(fetchPreview.mock.calls.length).toBeGreaterThan(callsBefore);
    expect(fetchPreview).toHaveBeenCalledWith(42, 7);
  });

  it("blocks saves and offers a refresh retry when the post-restore transition reload fails (Codex P2 round 3)", async () => {
    let transitionCalls = 0;
    const loadTransitions = vi.fn(async () => {
      transitionCalls += 1;
      if (transitionCalls === 2) {
        throw new Error("transition reload failed");
      }
      return { stateName: "Draft", transitionTriggers: [] };
    });
    let restored = false;
    const loadFields = vi.fn(async (id: string) => ({
      ...pageFields(restored),
      contentId: id,
    }));
    const restoreRevision = vi.fn(async () => {
      restored = true;
    });
    const saveFields = vi.fn().mockResolvedValue(pageFields(true));
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadTransitions: loadTransitions as never,
        loadFields,
        loadRevisions,
        restoreRevision,
        confirmRestore: () => true,
        saveFields: saveFields as never,
      }),
    );
    await openRestorePanel(loadRevisions);
    await dirtyMetadataTitle("Draft the restore must drop");
    fireEvent.click(screen.getByTestId("assembly-restore-confirm"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-revision-refresh-error"),
      ).toBeTruthy();
    });
    // Adopted restored payload: drafts already dropped, no success claimed.
    expect(screen.getByTestId("assembly-restore-done").textContent).toBe("");
    await waitFor(() => {
      expect(screen.getByTestId("assembly-session-clean")).toBeTruthy();
    });
    expect(
      (
        screen.getByTestId(
          "assembly-metadata-field-page_title",
        ) as HTMLInputElement
      ).value,
    ).toBe("Restored home page");
    // Saves stay blocked behind the retry state.
    fireEvent.click(screen.getByTestId("assembly-field-save"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(
      (screen.getByTestId("assembly-field-save") as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    fireEvent.click(screen.getByTestId("assembly-revision-refresh-retry"));
    await waitFor(() => {
      expect(
        screen.queryByTestId("assembly-revision-refresh-error"),
      ).toBeNull();
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-restore-done").textContent).toMatch(
        /prior revision restored/i,
      );
    });
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("treats a page-override reload failure as a refresh failure with retry (Codex P2 round 3)", async () => {
    const overrideContext = {
      page: { body: [], head: "<head></head>" },
      theme: "",
    };
    let overrideCalls = 0;
    const loadPageOverrides = vi.fn(async () => {
      overrideCalls += 1;
      if (overrideCalls === 2) {
        throw new Error("override reload failed");
      }
      return overrideContext;
    });
    const restoreRevision = vi.fn().mockResolvedValue(undefined);
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadPageOverrides: loadPageOverrides as never,
        loadRevisions,
        restoreRevision,
        confirmRestore: () => true,
      }),
    );
    await openRestorePanel(loadRevisions);
    // Mount effect loaded the override context (call 1).
    await waitFor(() => {
      expect(overrideCalls).toBeGreaterThanOrEqual(1);
    });
    fireEvent.click(screen.getByTestId("assembly-restore-confirm"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-revision-refresh-error"),
      ).toBeTruthy();
    });
    expect(screen.getByTestId("assembly-restore-done").textContent).toBe("");

    fireEvent.click(screen.getByTestId("assembly-revision-refresh-retry"));
    await waitFor(() => {
      expect(
        screen.queryByTestId("assembly-revision-refresh-error"),
      ).toBeNull();
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-restore-done").textContent).toMatch(
        /prior revision restored/i,
      );
    });
    // Round 4: the retry must actually reload overrides (3rd call),
    // not announce success over the cleared context.
    expect(overrideCalls).toBeGreaterThanOrEqual(3);
  });

  it("refuses schedule saves during a restore flight and revision writes during a schedule save (Codex P2 round 4)", async () => {
    let resolveRestore: (() => void) | null = null;
    const restoreRevision = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveRestore = resolve;
        }),
    );
    const saveScheduleDates = vi.fn().mockResolvedValue(undefined);
    const loadScheduleDates = vi.fn(async () => ({
      itemId: "42",
      startDate: "09/18/2026 09:00 am",
      endDate: "09/19/2026 10:00 am",
      comments: "",
    }));
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadRevisions,
        restoreRevision,
        confirmRestore: () => true,
        loadScheduleDates: loadScheduleDates as never,
        saveScheduleDates: saveScheduleDates as never,
      }),
    );
    await openRestorePanel(loadRevisions);
    fireEvent.click(screen.getByTestId("assembly-restore-confirm"));
    await waitFor(() => {
      expect(restoreRevision).toHaveBeenCalledWith("42", 1);
    });
    // Open the schedule dialog underneath the pending restore and save.
    fireEvent.click(
      screen.getByTestId("assembly-scheduled-transitions-toggle"),
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-scheduled-transitions-set"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-scheduled-transitions-set"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-schedule-save")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("explorer-schedule-save"));
    expect(saveScheduleDates).not.toHaveBeenCalled();

    await act(async () => {
      resolveRestore?.();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-restore-done").textContent).toMatch(
        /prior revision restored/i,
      );
    });
    // After the restore settles the same save goes through.
    await waitFor(() => {
      expect(
        (screen.getByTestId("explorer-schedule-save") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });
    fireEvent.click(screen.getByTestId("explorer-schedule-save"));
    await waitFor(() => {
      expect(saveScheduleDates).toHaveBeenCalled();
    });
  });

  it("hides restore in Preview only and does not restore there", async () => {
    const restoreRevision = vi.fn().mockResolvedValue(undefined);
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadRevisions, restoreRevision, confirmRestore: () => true }),
    );
    await openRestorePanel(loadRevisions);
    fireEvent.click(screen.getByTestId("assembly-preview-only-toggle"));
    await waitFor(() => {
      expect(screen.queryByTestId("assembly-restore-toggle")).toBeNull();
    });
    expect(screen.queryByTestId("assembly-restore-panel")).toBeNull();
    expect(restoreRevision).not.toHaveBeenCalled();
  });
});

describe("AssemblyHost force check-in (#9369)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function otherLockProps(
    overrides: React.ComponentProps<typeof AssemblyHost> = {},
  ): React.ComponentProps<typeof AssemblyHost> {
    return baseProps({
      checkout: vi.fn().mockResolvedValue({
        checkOutUser: "editor1",
        currentUser: "Admin",
      }),
      loadFields: vi.fn().mockResolvedValue({
        ...pageFields(),
        checkoutUser: "editor1",
      }),
      ...overrides,
    });
  }

  it("confirms naming the lock owner, force checks in, and hides the button", async () => {
    const forceCheckin = vi.fn().mockResolvedValue(undefined);
    const confirmForceCheckin = vi.fn().mockReturnValue(true);
    renderHost(
      "?contentId=42&templateId=7",
      otherLockProps({ forceCheckin, confirmForceCheckin }),
    );
    await awaitTitleField();
    await awaitEnabled("assembly-force-checkin");
    fireEvent.click(screen.getByTestId("assembly-force-checkin"));
    await waitFor(() => {
      expect(confirmForceCheckin).toHaveBeenCalled();
    });
    const body = String(confirmForceCheckin.mock.calls[0]?.[0] ?? "");
    expect(body).toMatch(/force check-in this item/i);
    expect(body).toMatch(/lose their checkout/i);
    expect(body).toContain("editor1");
    await waitFor(() => {
      expect(forceCheckin).toHaveBeenCalledWith("42");
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-force-checkin-done").textContent,
      ).toMatch(/checked in/i);
    });
    await waitFor(() => {
      expect(screen.queryByTestId("assembly-force-checkin")).toBeNull();
    });
    expect(screen.queryByTestId("assembly-force-checkin-error")).toBeNull();
  });

  it("does not force check in when the confirm is cancelled", async () => {
    const forceCheckin = vi.fn().mockResolvedValue(undefined);
    renderHost(
      "?contentId=42&templateId=7",
      otherLockProps({ forceCheckin, confirmForceCheckin: () => false }),
    );
    await awaitTitleField();
    await awaitEnabled("assembly-force-checkin");
    fireEvent.click(screen.getByTestId("assembly-force-checkin"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-force-checkin")).toBeTruthy();
    });
    expect(forceCheckin).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("assembly-force-checkin-done").textContent,
    ).toBe("");
  });

  it("uses the in-app confirm dialog when no seam is provided (no native confirm)", async () => {
    const forceCheckin = vi.fn().mockResolvedValue(undefined);
    renderHost("?contentId=42&templateId=7", otherLockProps({ forceCheckin }));
    await awaitTitleField();
    await awaitEnabled("assembly-force-checkin");
    fireEvent.click(screen.getByTestId("assembly-force-checkin"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-confirm")).toBeTruthy();
    });
    expect(screen.getByTestId("assembly-confirm-body").textContent).toContain(
      "editor1",
    );
    fireEvent.click(screen.getByTestId("assembly-confirm-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("assembly-confirm")).toBeNull();
    });
    expect(forceCheckin).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("assembly-force-checkin"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-confirm")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-confirm-ok"));
    await waitFor(() => {
      expect(forceCheckin).toHaveBeenCalledWith("42");
    });
  });

  it("keeps HTTP 403 on the host and does not claim success", async () => {
    const forceCheckin = vi
      .fn()
      .mockRejectedValue({ status: 403, statusText: "Forbidden" });
    renderHost(
      "?contentId=42&templateId=7",
      otherLockProps({ forceCheckin, confirmForceCheckin: () => true }),
    );
    await awaitTitleField();
    await awaitEnabled("assembly-force-checkin");
    fireEvent.click(screen.getByTestId("assembly-force-checkin"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-force-checkin-error").textContent,
      ).toMatch(/not allowed to force check-in/i);
    });
    expect(
      screen.getByTestId("assembly-force-checkin-done").textContent,
    ).toBe("");
    expect(screen.getByTestId("assembly-force-checkin")).toBeTruthy();
  });

  it("hides force check-in when checked out to self, unlocked, or in Preview only", async () => {
    // Checked out to self (base fixture).
    const selfView = render(
      <MemoryRouter initialEntries={["/assembly?contentId=42&templateId=7"]}>
        <Routes>
          <Route path="/assembly" element={<AssemblyHost {...baseProps()} />} />
        </Routes>
      </MemoryRouter>,
    );
    await awaitTitleField();
    expect(screen.queryByTestId("assembly-force-checkin")).toBeNull();
    selfView.unmount();

    // Unlocked.
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        checkout: vi.fn().mockResolvedValue({
          checkOutUser: "",
          currentUser: "Admin",
        }),
        loadFields: vi.fn().mockResolvedValue({
          ...pageFields(),
          checkoutUser: "",
        }),
      }),
    );
    await awaitTitleField();
    expect(screen.queryByTestId("assembly-force-checkin")).toBeNull();
    cleanup();

    // Locked by another user but Preview only (read-only view).
    renderHost("?contentId=42&templateId=7", otherLockProps());
    await awaitTitleField();
    await awaitEnabled("assembly-force-checkin");
    fireEvent.click(screen.getByTestId("assembly-preview-only-toggle"));
    await waitFor(() => {
      expect(screen.queryByTestId("assembly-force-checkin")).toBeNull();
    });
  });

  it("refuses to force check in after switching to Preview only during the confirm", async () => {
    let resolveConfirm: ((value: boolean) => void) | null = null;
    const confirmForceCheckin = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveConfirm = resolve;
        }),
    );
    const forceCheckin = vi.fn().mockResolvedValue(undefined);
    renderHost(
      "?contentId=42&templateId=7",
      otherLockProps({ forceCheckin, confirmForceCheckin }),
    );
    await awaitTitleField();
    await awaitEnabled("assembly-force-checkin");
    fireEvent.click(screen.getByTestId("assembly-force-checkin"));
    await waitFor(() => {
      expect(confirmForceCheckin).toHaveBeenCalled();
    });
    fireEvent.click(screen.getByTestId("assembly-preview-only-toggle"));
    await act(async () => {
      resolveConfirm?.(true);
      await Promise.resolve();
    });
    expect(forceCheckin).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("assembly-force-checkin-done").textContent,
    ).toBe("");
  });

  it("drops a stale force check-in completion after navigating away", async () => {
    let resolveForce: (() => void) | null = null;
    const forceCheckin = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveForce = resolve;
        }),
    );
    const loadFields = vi.fn(async (id: string) => ({
      ...pageFields(),
      contentId: id,
      checkoutUser: "editor1",
      name: id === "43" ? "About" : "Home",
    }));
    render(
      <MemoryRouter initialEntries={["/assembly?contentId=42&templateId=7"]}>
        <Routes>
          <Route
            path="/assembly"
            element={
              <>
                <AssemblyHost
                  {...otherLockProps({
                    loadFields,
                    forceCheckin,
                    confirmForceCheckin: () => true,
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
    await awaitEnabled("assembly-force-checkin");
    fireEvent.click(screen.getByTestId("assembly-force-checkin"));
    await waitFor(() => {
      expect(forceCheckin).toHaveBeenCalledWith("42");
    });
    fireEvent.click(screen.getByTestId("nav-probe"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-content-id").textContent).toContain(
        "43",
      );
    });
    await act(async () => {
      resolveForce?.();
      await Promise.resolve();
    });
    expect(
      screen.getByTestId("assembly-force-checkin-done").textContent,
    ).toBe("");
  });

  it("serializes against publish actions while force check-in is in flight", async () => {
    let resolveForce: (() => void) | null = null;
    const forceCheckin = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveForce = resolve;
        }),
    );
    const stageItem = vi.fn().mockResolvedValue(true);
    renderHost(
      "?contentId=42&templateId=7",
      otherLockProps({
        forceCheckin,
        confirmForceCheckin: () => true,
        stageItem,
        confirmStage: () => true,
      }),
    );
    await awaitTitleField();
    await awaitEnabled("assembly-force-checkin");
    fireEvent.click(screen.getByTestId("assembly-force-checkin"));
    await waitFor(() => {
      expect(forceCheckin).toHaveBeenCalledWith("42");
    });
    expect(
      (screen.getByTestId("assembly-stage-item") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.click(screen.getByTestId("assembly-stage-item"));
    expect(stageItem).not.toHaveBeenCalled();
    await act(async () => {
      resolveForce?.();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-force-checkin-done").textContent,
      ).toMatch(/checked in/i);
    });
    await awaitEnabled("assembly-stage-item");
  });
});

describe("AssemblyHost revision-write serialization (Erlang P2 x3, #9369)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("refuses incremental approve under a pending restore, then allows it after (Erlang P2 1)", async () => {
    let resolveRestore: (() => void) | null = null;
    const restoreRevision = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveRestore = resolve;
        }),
    );
    const approveIncremental = vi.fn(async () => true);
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadRevisions,
        restoreRevision,
        confirmRestore: () => true,
        approveIncremental,
      }),
    );
    await awaitTitleField();
    // Open the incremental dialog BEFORE the restore starts.
    await awaitEnabled("editor-incremental-approve");
    fireEvent.click(screen.getByTestId("editor-incremental-approve"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-approve-dialog"),
      ).toBeTruthy();
    });
    await openRestorePanel(loadRevisions);
    fireEvent.click(screen.getByTestId("assembly-restore-confirm"));
    await waitFor(() => {
      expect(restoreRevision).toHaveBeenCalledWith("42", 1);
    });
    // All incremental buttons lock while the revision write flies.
    for (const testId of [
      "editor-incremental-approve",
      "editor-incremental-unapprove",
      "editor-incremental-remove",
    ]) {
      expect(
        (screen.getByTestId(testId) as HTMLButtonElement).disabled,
      ).toBe(true);
    }
    // Confirming the already-open dialog must not approve mid-restore.
    fireEvent.click(
      screen.getByTestId("editor-incremental-approve-confirm"),
    );
    expect(approveIncremental).not.toHaveBeenCalled();

    await act(async () => {
      resolveRestore?.();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-restore-done").textContent).toMatch(
        /prior revision restored/i,
      );
    });
    expect(approveIncremental).not.toHaveBeenCalled();
    // The same confirm goes through once the restore settles.
    fireEvent.click(
      screen.getByTestId("editor-incremental-approve-confirm"),
    );
    await waitFor(() => {
      expect(approveIncremental).toHaveBeenCalledWith("42", "page");
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-approved"),
      ).toBeTruthy();
    });
  });

  it("refuses revision writes while an incremental approve is in flight (Erlang P2 1, reverse)", async () => {
    let resolveApprove: ((value: boolean) => void) | null = null;
    const approveIncremental = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveApprove = resolve;
        }),
    );
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadRevisions, approveIncremental }),
    );
    await awaitTitleField();
    await awaitEnabled("editor-incremental-approve");
    fireEvent.click(screen.getByTestId("editor-incremental-approve"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-approve-dialog"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-incremental-approve-confirm"));
    await waitFor(() => {
      expect(approveIncremental).toHaveBeenCalledWith("42", "page");
    });
    // Restore toggle locks and refuses while the approve flies.
    expect(
      (screen.getByTestId("assembly-restore-toggle") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.click(screen.getByTestId("assembly-restore-toggle"));
    expect(loadRevisions).not.toHaveBeenCalled();
    expect(screen.queryByTestId("assembly-restore-panel")).toBeNull();

    await act(async () => {
      resolveApprove?.(true);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-approved"),
      ).toBeTruthy();
    });
    await awaitEnabled("assembly-restore-toggle");
  });

  it("refuses Stage and the refresh retry while a competing write owns the item (Erlang P2 2)", async () => {
    let transitionCalls = 0;
    const loadTransitions = vi.fn(async () => {
      transitionCalls += 1;
      if (transitionCalls === 2) {
        throw new Error("transition reload failed");
      }
      return { stateName: "Draft", transitionTriggers: ["Submit"] };
    });
    let resolveTransition: ((value: unknown) => void) | null = null;
    const runWorkflowTransition = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveTransition = resolve;
        }),
    );
    const stageItem = vi.fn().mockResolvedValue(true);
    const restoreRevision = vi.fn().mockResolvedValue(undefined);
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    const loadFields = vi.fn(async (id: string) => ({
      ...pageFields(true),
      contentId: id,
    }));
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadTransitions: loadTransitions as never,
        loadFields,
        loadRevisions,
        restoreRevision,
        confirmRestore: () => true,
        runWorkflowTransition: runWorkflowTransition as never,
        stageItem,
        confirmStage: () => true,
      }),
    );
    await openRestorePanel(loadRevisions);
    fireEvent.click(screen.getByTestId("assembly-restore-confirm"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-revision-refresh-error"),
      ).toBeTruthy();
    });
    // Stage-family writes stay gated behind the refresh retry state.
    expect(
      (screen.getByTestId("assembly-stage-item") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.click(screen.getByTestId("assembly-stage-item"));
    expect(stageItem).not.toHaveBeenCalled();

    // A workflow transition legitimately in flight owns the item;
    // the retry must not steal its lock or refresh underneath it.
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
    await waitFor(() => {
      expect(runWorkflowTransition).toHaveBeenCalled();
    });
    expect(
      (
        screen.getByTestId(
          "assembly-revision-refresh-retry",
        ) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    const fieldsCalls = loadFields.mock.calls.length;
    const transitionCallsBeforeRetry = transitionCalls;
    fireEvent.click(
      screen.getByTestId("assembly-revision-refresh-retry"),
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(loadFields.mock.calls.length).toBe(fieldsCalls);
    expect(transitionCalls).toBe(transitionCallsBeforeRetry);
    expect(
      screen.getByTestId("assembly-revision-refresh-error"),
    ).toBeTruthy();
    expect(screen.getByTestId("assembly-restore-done").textContent).toBe("");

    await act(async () => {
      resolveTransition?.(undefined);
      await Promise.resolve();
    });
    await waitFor(() => {
      const retry = screen.getByTestId(
        "assembly-revision-refresh-retry",
      ) as HTMLButtonElement;
      expect(retry.disabled).toBe(false);
    });
    // Stage releases its lock in finally; the retry still owns the
    // recovery and must not have been consumed by the blocked click.
    expect(stageItem).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByTestId("assembly-revision-refresh-retry"),
    );
    await waitFor(() => {
      expect(
        screen.queryByTestId("assembly-revision-refresh-error"),
      ).toBeNull();
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-restore-done").textContent).toMatch(
        /prior revision restored/i,
      );
    });
  });

  it("keeps the template selector locked to the current template during a restore (Erlang P2 3)", async () => {
    let resolveRestore: (() => void) | null = null;
    let restored = false;
    const restoreRevision = vi.fn(() => {
      restored = true;
      return new Promise<void>((resolve) => {
        resolveRestore = resolve;
      });
    });
    const fetchPreview = vi.fn(async (_content: number, template: number) => ({
      previewUrl: `/assembler/render?sys_contentid=42&sys_template=${template}&sys_revision=${restored ? 1 : 2}`,
      contentId: 42,
      templateId: template,
      revision: restored ? 1 : 2,
    }));
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        fetchPreview,
        loadTemplates: vi.fn().mockResolvedValue([
          ...templates,
          {
            name: "rffPgAlt",
            label: "Alt Page",
            url: "../assembler/render?sys_template=9",
            sortRank: 1,
            menuType: "MENUITEM",
          },
        ]),
        loadRevisions,
        restoreRevision,
        confirmRestore: () => true,
      }),
    );
    await openRestorePanel(loadRevisions);
    await waitFor(() => {
      const frame = screen.getByTestId(
        "assembly-preview-frame",
      ) as HTMLIFrameElement;
      expect(frame.src).toContain("sys_template=7");
    });
    fireEvent.click(screen.getByTestId("assembly-restore-confirm"));
    await waitFor(() => {
      expect(restoreRevision).toHaveBeenCalledWith("42", 1);
    });
    const select = screen.getByTestId(
      "assembly-template-select",
    ) as HTMLSelectElement;
    await waitFor(() => {
      expect(select.disabled).toBe(true);
    });
    // A switch attempt mid-flight changes neither selection nor preview.
    fireEvent.change(select, { target: { value: "9" } });
    expect(select.value).toBe("7");
    expect(
      fetchPreview.mock.calls.filter(([, template]) => template === 9),
    ).toHaveLength(0);

    await act(async () => {
      resolveRestore?.();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-restore-done").textContent).toMatch(
        /prior revision restored/i,
      );
    });
    await waitFor(() => {
      const frame = screen.getByTestId(
        "assembly-preview-frame",
      ) as HTMLIFrameElement;
      expect(frame.src).toContain("sys_template=7");
      expect(frame.src).toContain("sys_revision=1");
    });
    expect(
      fetchPreview.mock.calls.filter(([, template]) => template === 9),
    ).toHaveLength(0);
    // The selector unlocks after the write and switches normally again.
    await waitFor(() => {
      expect(select.disabled).toBe(false);
    });
    fireEvent.change(select, { target: { value: "9" } });
    await waitFor(() => {
      const frame = screen.getByTestId(
        "assembly-preview-frame",
      ) as HTMLIFrameElement;
      expect(frame.src).toContain("sys_template=9");
    });
  });
});

describe("AssemblyHost revision races round 5 (#9369 Codex P2 x3)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function regionContext(regionName: string) {
    return {
      page: {
        body: [{ name: regionName, type: "PAGE", editable: true, widgets: [] }],
        head: "<head></head>",
      },
      theme: "",
    };
  }

  it("reloads overrides when the initial override read is still pending at restore time, and drops its late response", async () => {
    let resolveStale: ((context: unknown) => void) | null = null;
    let overrideCalls = 0;
    const loadPageOverrides = vi.fn(() => {
      overrideCalls += 1;
      if (overrideCalls === 1) {
        // Initial mount read stays pending across the restore.
        return new Promise((resolve) => {
          resolveStale = resolve;
        });
      }
      return Promise.resolve(regionContext("RestoredRegion"));
    });
    const restoreRevision = vi.fn().mockResolvedValue(undefined);
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadPageOverrides: loadPageOverrides as never,
        loadRevisions,
        restoreRevision,
        confirmRestore: () => true,
        loadLayoutWidgets: vi.fn().mockResolvedValue([]) as never,
      }),
    );
    await awaitTitleField();
    await waitFor(() => {
      expect(overrideCalls).toBe(1);
    });
    await openRestorePanel(loadRevisions);
    fireEvent.click(screen.getByTestId("assembly-restore-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-restore-done").textContent).toMatch(
        /prior revision restored/i,
      );
    });
    // The refresh must reload overrides even though no context had landed
    // when it started, and must announce success only over restored data.
    expect(overrideCalls).toBeGreaterThanOrEqual(2);
    expect(
      screen.getByTestId("assembly-region-RestoredRegion"),
    ).toBeTruthy();
    expect(screen.queryByTestId("assembly-region-StaleRegion")).toBeNull();
    expect(screen.queryByTestId("assembly-revision-refresh-error")).toBeNull();

    // The late pre-restore response drops instead of installing stale
    // Layout/Style that a later save could PUT onto the restored page.
    await act(async () => {
      resolveStale?.(regionContext("StaleRegion"));
      await Promise.resolve();
    });
    expect(
      screen.getByTestId("assembly-region-RestoredRegion"),
    ).toBeTruthy();
    expect(screen.queryByTestId("assembly-region-StaleRegion")).toBeNull();
    expect(screen.getByTestId("assembly-restore-done").textContent).toMatch(
      /prior revision restored/i,
    );
  });

  it("does not let a pending preview-effect fetch revert the post-promotion preview", async () => {
    let resolveSwitchPreview: ((loc: unknown) => void) | null = null;
    let template9Calls = 0;
    const fetchPreview = vi.fn(async (_content: number, template: number) => {
      if (template === 9) {
        template9Calls += 1;
        if (template9Calls === 1) {
          // Preview-effect fetch for the switched template (pre-promotion
          // revision) stays pending across the promote.
          return new Promise((resolve) => {
            resolveSwitchPreview = resolve;
          });
        }
        return {
          previewUrl:
            "/assembler/render?sys_contentid=42&sys_template=9&sys_revision=1",
          contentId: 42,
          templateId: 9,
          revision: 1,
        };
      }
      return {
        previewUrl:
          "/assembler/render?sys_contentid=42&sys_template=7&sys_revision=2",
        contentId: 42,
        templateId: 7,
        revision: 2,
      };
    });
    const restoreRevision = vi.fn().mockResolvedValue(undefined);
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        fetchPreview,
        loadTemplates: vi.fn().mockResolvedValue([
          ...templates,
          {
            name: "rffPgAlt",
            label: "Alt Page",
            url: "../assembler/render?sys_template=9",
            sortRank: 1,
            menuType: "MENUITEM",
          },
        ]),
        loadRevisions,
        restoreRevision,
        confirmRestore: () => true,
      }),
    );
    await openRestorePanel(loadRevisions);
    await waitFor(() => {
      const frame = screen.getByTestId(
        "assembly-preview-frame",
      ) as HTMLIFrameElement;
      expect(frame.src).toContain("sys_template=7");
      expect(frame.src).toContain("sys_revision=2");
    });
    // Switch templates: the effect fetch for template 9 goes pending.
    fireEvent.change(screen.getByTestId("assembly-template-select"), {
      target: { value: "9" },
    });
    await waitFor(() => {
      expect(fetchPreview).toHaveBeenCalledWith(42, 9);
    });
    fireEvent.click(screen.getByTestId("editor-promote"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-restore-done").textContent).toMatch(
        /prior revision restored/i,
      );
    });
    await waitFor(() => {
      const frame = screen.getByTestId(
        "assembly-preview-frame",
      ) as HTMLIFrameElement;
      expect(frame.src).toContain("sys_template=9");
      expect(frame.src).toContain("sys_revision=1");
    });

    // The stale effect response lands late: the promoted href must hold.
    await act(async () => {
      resolveSwitchPreview?.({
        previewUrl:
          "/assembler/render?sys_contentid=42&sys_template=9&sys_revision=2",
        contentId: 42,
        templateId: 9,
        revision: 2,
      });
      await Promise.resolve();
    });
    const frame = screen.getByTestId(
      "assembly-preview-frame",
    ) as HTMLIFrameElement;
    expect(frame.src).toContain("sys_template=9");
    expect(frame.src).toContain("sys_revision=1");
    expect(screen.getByTestId("assembly-restore-done").textContent).toMatch(
      /prior revision restored/i,
    );
    expect(screen.queryByTestId("assembly-revision-refresh-error")).toBeNull();
  });

  const slotCanvasFixture = {
    ownerId: 42,
    templateId: 7,
    slots: [
      {
        slotId: 3,
        name: "sidebar",
        label: "Sidebar",
        items: [
          {
            relationshipId: 88,
            ownerId: 42,
            dependentId: 7,
            slotId: 3,
            templateId: 4,
            sortRank: 0,
          },
          {
            relationshipId: 89,
            ownerId: 42,
            dependentId: 8,
            slotId: 3,
            templateId: 4,
            sortRank: 1,
          },
        ],
      },
      { slotId: 5, name: "footer", label: "Footer", items: [] },
    ],
  };

  it("blocks slot-bar, related-panel, and drag-drop mutations during a pending restore, then allows them", async () => {
    let resolveRestore: (() => void) | null = null;
    const restoreRevision = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveRestore = resolve;
        }),
    );
    const moveSlotRel = vi.fn().mockResolvedValue(undefined);
    const changeSlotTemplate = vi
      .fn()
      .mockResolvedValue({ relationshipId: 90 });
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadCanvas: vi.fn().mockResolvedValue(slotCanvasFixture) as never,
        loadRelatedCanvas: vi
          .fn()
          .mockResolvedValue(slotCanvasFixture) as never,
        moveSlotRel: moveSlotRel as never,
        changeSlotTemplate: changeSlotTemplate as never,
        loadRevisions,
        restoreRevision,
        confirmRestore: () => true,
      }),
    );
    await awaitTitleField();
    await waitFor(() => {
      expect(screen.getByTestId("assembly-slot-3")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-slot-3"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-slot-item-88")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-slot-item-88"));
    // Open the related panel before the restore starts.
    await awaitEnabled("assembly-related-toggle");
    fireEvent.click(screen.getByTestId("assembly-related-toggle"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-move-up")).toBeTruthy();
    });

    await openRestorePanel(loadRevisions);
    fireEvent.click(screen.getByTestId("assembly-restore-confirm"));
    await waitFor(() => {
      expect(restoreRevision).toHaveBeenCalledWith("42", 1);
    });

    // Slot bar: disabled, and the handler itself refuses.
    expect(
      (screen.getByTestId("assembly-slot-move-up") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.click(screen.getByTestId("assembly-slot-move-up"));
    expect(moveSlotRel).not.toHaveBeenCalled();
    // Related panel: host seam refuses despite the panel button.
    fireEvent.click(screen.getByTestId("editor-related-move-up"));
    await act(async () => {
      await Promise.resolve();
    });
    expect(moveSlotRel).not.toHaveBeenCalled();
    // Drag-drop item reorder and cross-slot chip drop both refuse.
    const getData = (format: string) =>
      format === SLOT_ITEM_DRAG_MIME || format === "text/plain" ? "88" : "";
    fireEvent.dragStart(screen.getByTestId("assembly-slot-item-88"), {
      dataTransfer: { setData: vi.fn(), getData, effectAllowed: "move" },
    });
    fireEvent.drop(screen.getByTestId("assembly-slot-item-89"), {
      dataTransfer: { getData, dropEffect: "" },
    });
    expect(moveSlotRel).not.toHaveBeenCalled();
    fireEvent.dragStart(screen.getByTestId("assembly-slot-item-88"), {
      dataTransfer: { setData: vi.fn(), getData, effectAllowed: "move" },
    });
    fireEvent.drop(screen.getByTestId("assembly-slot-5"), {
      dataTransfer: { getData, dropEffect: "" },
    });
    expect(changeSlotTemplate).not.toHaveBeenCalled();

    await act(async () => {
      resolveRestore?.();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-restore-done").textContent).toMatch(
        /prior revision restored/i,
      );
    });
    await awaitEnabled("assembly-slot-move-up");
    await waitFor(() => {
      expect(screen.getByTestId("assembly-slot-item-88")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-slot-item-88"));
    fireEvent.click(screen.getByTestId("assembly-slot-move-up"));
    await waitFor(() => {
      expect(moveSlotRel).toHaveBeenCalledWith(88, "UP");
    });
    // The related panel (remounted by the refresh) moves again too.
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-move-up")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-related-move-up"));
    await waitFor(() => {
      expect(moveSlotRel.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
    expect(moveSlotRel.mock.calls).toContainEqual([88, "UP"]);
  });

  it("refuses revision writes while a slot mutation is in flight (reverse)", async () => {
    let resolveMove: (() => void) | null = null;
    const moveSlotRel = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveMove = resolve;
        }),
    );
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadCanvas: vi.fn().mockResolvedValue(slotCanvasFixture) as never,
        moveSlotRel: moveSlotRel as never,
        loadRevisions,
      }),
    );
    await awaitTitleField();
    await waitFor(() => {
      expect(screen.getByTestId("assembly-slot-3")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-slot-3"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-slot-item-88")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-slot-item-88"));
    fireEvent.click(screen.getByTestId("assembly-slot-move-up"));
    await waitFor(() => {
      expect(moveSlotRel).toHaveBeenCalledWith(88, "UP");
    });
    // Restore toggle locks and refuses while the slot write flies.
    expect(
      (screen.getByTestId("assembly-restore-toggle") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.click(screen.getByTestId("assembly-restore-toggle"));
    expect(loadRevisions).not.toHaveBeenCalled();
    expect(screen.queryByTestId("assembly-restore-panel")).toBeNull();

    await act(async () => {
      resolveMove?.();
      await Promise.resolve();
    });
    await awaitEnabled("assembly-restore-toggle");
    await awaitEnabled("assembly-slot-move-up");
  });
});

describe("AssemblyHost revision races round 6 (#9369 Codex P2 x3 + stale template)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const restoredCanvas = {
    ownerId: 42,
    templateId: 7,
    slots: [
      {
        slotId: 3,
        name: "sidebar",
        label: "Sidebar",
        items: [
          {
            relationshipId: 88,
            ownerId: 42,
            dependentId: 7,
            slotId: 3,
            templateId: 4,
            sortRank: 0,
          },
        ],
      },
    ],
  };

  const staleCanvas = {
    ownerId: 42,
    templateId: 7,
    slots: [{ slotId: 99, name: "stale", label: "Stale", items: [] }],
  };

  function assetPageContext() {
    return {
      page: {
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
              {
                id: "w2",
                name: "Hero",
                type: "hero",
                editable: true,
                scope: "local",
                asset: { fields: [{ name: "text", value: "hi" }] },
              },
              {
                id: "w3",
                name: "Text",
                type: "text",
                editable: true,
                scope: "shared",
                asset: { id: "99", name: "shared-text", folderPath: "Assets/SiteA" },
              },
            ],
          },
        ],
      },
      theme: "perc-default",
    };
  }

  async function openLayoutTab(): Promise<void> {
    fireEvent.click(screen.getByTestId("assembly-mode-tab-layout"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-page-regions")).toBeTruthy();
    });
  }

  it("drops a pre-restore canvas read that lands after the restored canvas (Codex P2)", async () => {
    let resolveStale: ((canvas: unknown) => void) | null = null;
    let canvasCalls = 0;
    const loadCanvas = vi.fn(() => {
      canvasCalls += 1;
      if (canvasCalls === 1) {
        // Initial mount canvas read stays pending across the restore.
        return new Promise((resolve) => {
          resolveStale = resolve;
        });
      }
      return Promise.resolve(restoredCanvas);
    });
    const restoreRevision = vi.fn().mockResolvedValue(undefined);
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadCanvas: loadCanvas as never,
        loadRevisions,
        restoreRevision,
        confirmRestore: () => true,
      }),
    );
    await awaitTitleField();
    // The second (templated) read commits the pre-restore canvas; the
    // first read is still pending and must never overwrite later state.
    await waitFor(() => {
      expect(screen.getByTestId("assembly-slot-3")).toBeTruthy();
    });
    await openRestorePanel(loadRevisions);
    fireEvent.click(screen.getByTestId("assembly-restore-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-restore-done").textContent).toMatch(
        /prior revision restored/i,
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-slot-3")).toBeTruthy();
    });

    // The late pre-restore response drops instead of reinstalling
    // pre-restore slots over the restored canvas.
    await act(async () => {
      resolveStale?.(staleCanvas);
      await Promise.resolve();
    });
    expect(screen.getByTestId("assembly-slot-3")).toBeTruthy();
    expect(screen.queryByTestId("assembly-slot-99")).toBeNull();
    expect(screen.queryByTestId("assembly-revision-refresh-error")).toBeNull();
  });

  it("arms the refresh retry when the post-restore canvas reload fails, then recovers (Codex P2)", async () => {
    let restored = false;
    let failPostRestoreCanvas = true;
    const loadCanvas = vi.fn(
      async (_ownerId: number, templateId?: number | null) => {
        if (restored && failPostRestoreCanvas) {
          failPostRestoreCanvas = false;
          throw new Error("canvas reload failed");
        }
        return { ...restoredCanvas, templateId: templateId ?? 7 };
      },
    );
    const restoreRevision = vi.fn(async () => {
      restored = true;
    });
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadCanvas: loadCanvas as never,
        loadRevisions,
        restoreRevision,
        confirmRestore: () => true,
      }),
    );
    await awaitTitleField();
    await waitFor(() => {
      expect(screen.getByTestId("assembly-slot-3")).toBeTruthy();
    });
    await openRestorePanel(loadRevisions);
    fireEvent.click(screen.getByTestId("assembly-restore-confirm"));

    // The canvas leg rejects: no success claim, panel/retry state stays
    // armed instead of closing over an empty canvas.
    await waitFor(() => {
      expect(screen.getByTestId("assembly-revision-refresh-error")).toBeTruthy();
    });
    expect(screen.getByTestId("assembly-restore-done").textContent).toBe("");
    expect(screen.queryByTestId("assembly-slot-3")).toBeNull();
    await awaitEnabled("assembly-revision-refresh-retry");

    fireEvent.click(screen.getByTestId("assembly-revision-refresh-retry"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-restore-done").textContent).toMatch(
        /prior revision restored/i,
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-slot-3")).toBeTruthy();
    });
    expect(screen.queryByTestId("assembly-revision-refresh-error")).toBeNull();
    expect(screen.queryByTestId("assembly-restore-panel")).toBeNull();
  });

  it("refreshes the canvas with the live template after a switch during the promote confirm (Codex P2)", async () => {
    let restored = false;
    let resolveConfirm: ((confirmed: boolean) => void) | null = null;
    const confirmRestore = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveConfirm = resolve;
        }),
    );
    const postRestoreCanvasCalls: Array<[number, number | null | undefined]> = [];
    const loadCanvas = vi.fn(
      async (ownerId: number, templateId?: number | null) => {
        if (restored) {
          postRestoreCanvasCalls.push([ownerId, templateId]);
        }
        return { ownerId, templateId: templateId ?? null, slots: [] };
      },
    );
    const fetchPreview = vi.fn(async (_content: number, template: number) => ({
      previewUrl: `/assembler/render?sys_contentid=42&sys_template=${template}&sys_revision=1`,
      contentId: 42,
      templateId: template,
      revision: 1,
    }));
    const restoreRevision = vi.fn(async () => {
      restored = true;
    });
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        fetchPreview,
        loadTemplates: vi.fn().mockResolvedValue([
          ...templates,
          {
            name: "rffPgAlt",
            label: "Alt Page",
            url: "../assembler/render?sys_template=9",
            sortRank: 1,
            menuType: "MENUITEM",
          },
        ]),
        loadCanvas: loadCanvas as never,
        loadRevisions,
        restoreRevision,
        confirmRestore: confirmRestore as never,
      }),
    );
    await openRestorePanel(loadRevisions);
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-promote") as HTMLButtonElement).disabled,
      ).toBe(false);
    });
    fireEvent.click(screen.getByTestId("editor-promote"));
    await waitFor(() => {
      expect(confirmRestore).toHaveBeenCalled();
    });
    // Switch templates while the promote confirm is still pending:
    // no revision lock is held yet, so the switch legitimately lands.
    fireEvent.change(screen.getByTestId("assembly-template-select"), {
      target: { value: "9" },
    });
    await waitFor(() => {
      expect(fetchPreview).toHaveBeenCalledWith(42, 9);
    });
    await act(async () => {
      resolveConfirm?.(true);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-restore-done").textContent).toMatch(
        /prior revision restored/i,
      );
    });
    // The post-restore canvas leg used the live template (9), not the
    // stale closure captured when the promote click started (7).
    expect(postRestoreCanvasCalls).toEqual([[42, 9]]);
    expect(screen.queryByTestId("assembly-revision-refresh-error")).toBeNull();
  });

  it("refuses revision writes while a widget asset promote is in flight, then allows them (Codex P2)", async () => {
    let resolvePromote: ((result: unknown) => void) | null = null;
    const promoteWidgetAsset = vi.fn(
      () =>
        new Promise((resolve) => {
          resolvePromote = resolve;
        }),
    );
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadPageOverrides: vi
          .fn()
          .mockResolvedValue(assetPageContext()) as never,
        loadLayoutWidgets: vi.fn().mockResolvedValue([]) as never,
        promoteWidgetAsset: promoteWidgetAsset as never,
        detachWidgetAsset: vi
          .fn()
          .mockResolvedValue({ assetId: "100", scope: "local" }) as never,
        loadRevisions,
      }),
    );
    await awaitTitleField();
    await openLayoutTab();
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-asset-promote-Main-0"),
      ).toBeTruthy();
    });
    fireEvent.click(
      screen.getByTestId("assembly-region-widget-asset-promote-Main-0"),
    );
    fireEvent.change(
      screen.getByTestId("assembly-region-widget-asset-promote-name-Main-0"),
      { target: { value: "shared-hero" } },
    );
    fireEvent.click(
      screen.getByTestId("assembly-region-widget-asset-promote-confirm-Main-0"),
    );
    await waitFor(() => {
      expect(promoteWidgetAsset).toHaveBeenCalled();
    });

    // Revision toggle locks and refuses while the asset write flies.
    expect(
      (screen.getByTestId("assembly-restore-toggle") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.click(screen.getByTestId("assembly-restore-toggle"));
    expect(loadRevisions).not.toHaveBeenCalled();
    expect(screen.queryByTestId("assembly-restore-panel")).toBeNull();

    await act(async () => {
      resolvePromote?.({ assetId: "99", scope: "shared" });
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-layout-override-notice").textContent).toMatch(
        /promoted/i,
      );
    });
    await awaitEnabled("assembly-restore-toggle");
    fireEvent.click(screen.getByTestId("assembly-restore-toggle"));
    await waitFor(() => {
      expect(loadRevisions).toHaveBeenCalledWith(42);
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-restore-panel")).toBeTruthy();
    });
  });

  it("refuses widget asset promote/detach while a restore is in flight, then allows them (Codex P2)", async () => {
    let resolveRestore: (() => void) | null = null;
    const restoreRevision = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveRestore = resolve;
        }),
    );
    const promoteWidgetAsset = vi
      .fn()
      .mockResolvedValue({ assetId: "99", scope: "shared" });
    const detachWidgetAsset = vi
      .fn()
      .mockResolvedValue({ assetId: "100", scope: "local" });
    const loadRevisions = vi.fn().mockResolvedValue(revisionsSummary());
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadPageOverrides: vi
          .fn()
          .mockResolvedValue(assetPageContext()) as never,
        loadLayoutWidgets: vi.fn().mockResolvedValue([]) as never,
        promoteWidgetAsset: promoteWidgetAsset as never,
        detachWidgetAsset: detachWidgetAsset as never,
        loadRevisions,
        restoreRevision,
        confirmRestore: () => true,
      }),
    );
    await awaitTitleField();
    await openLayoutTab();
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-asset-detach-Main-1"),
      ).toBeTruthy();
    });
    await openRestorePanel(loadRevisions);
    fireEvent.click(screen.getByTestId("assembly-restore-confirm"));
    await waitFor(() => {
      expect(restoreRevision).toHaveBeenCalledWith("42", 1);
    });

    // Detach refuses at the host handler while the restore owns the item.
    fireEvent.click(
      screen.getByTestId("assembly-region-widget-asset-detach-Main-1"),
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(detachWidgetAsset).not.toHaveBeenCalled();
    // Promote (through its form confirm) refuses the same way.
    fireEvent.click(
      screen.getByTestId("assembly-region-widget-asset-promote-Main-0"),
    );
    fireEvent.click(
      screen.getByTestId("assembly-region-widget-asset-promote-confirm-Main-0"),
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(promoteWidgetAsset).not.toHaveBeenCalled();

    await act(async () => {
      resolveRestore?.();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-restore-done").textContent).toMatch(
        /prior revision restored/i,
      );
    });
    // After the restore releases the item, detach runs and reloads.
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-asset-detach-Main-1"),
      ).toBeTruthy();
    });
    fireEvent.click(
      screen.getByTestId("assembly-region-widget-asset-detach-Main-1"),
    );
    await waitFor(() => {
      expect(detachWidgetAsset).toHaveBeenCalledWith(42, "w3", "text");
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-layout-override-notice").textContent).toMatch(
        /detached/i,
      );
    });
  });

  it("drops a late asset-change override reload after navigating to another item (Codex P2)", async () => {
    let resolveReload: ((context: unknown) => void) | null = null;
    let overrideCalls = 0;
    const newRegionContext = {
      page: {
        id: "43",
        name: "About",
        siteName: "SiteA",
        folderPath: "/About/",
        templateName: "Generic",
        head: "<head></head>",
        body: [
          { name: "NewRegion", type: "PAGE", editable: true, widgets: [] },
        ],
      },
      theme: "perc-default",
    };
    const loadPageOverrides = vi.fn((id: number) => {
      overrideCalls += 1;
      if (id === 42 && overrideCalls === 2) {
        // Post-detach reload for item 42 stays pending across navigation.
        return new Promise((resolve) => {
          resolveReload = resolve;
        });
      }
      if (id === 43) {
        return Promise.resolve(newRegionContext);
      }
      return Promise.resolve(assetPageContext());
    });
    const loadFields = vi.fn(async (id: string) => ({
      ...pageFields(false),
      contentId: id,
      name: id === "43" ? "About" : "Home",
    }));
    const detachWidgetAsset = vi
      .fn()
      .mockResolvedValue({ assetId: "100", scope: "local" });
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
                    loadPageOverrides: loadPageOverrides as never,
                    loadLayoutWidgets: vi.fn().mockResolvedValue([]) as never,
                    detachWidgetAsset: detachWidgetAsset as never,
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
    await openLayoutTab();
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-asset-detach-Main-1"),
      ).toBeTruthy();
    });
    fireEvent.click(
      screen.getByTestId("assembly-region-widget-asset-detach-Main-1"),
    );
    await waitFor(() => {
      expect(detachWidgetAsset).toHaveBeenCalledWith(42, "w3", "text");
      expect(overrideCalls).toBe(2);
    });

    // Navigate away while the asset reload is still in flight; the new
    // item's own override read claims the generation and installs.
    fireEvent.click(screen.getByTestId("nav-probe"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-content-id").textContent).toContain(
        "43",
      );
      expect(screen.getByTestId("assembly-region-NewRegion")).toBeTruthy();
    });

    // The stale item-42 reload lands late: generation guard drops it
    // instead of installing item 42's regions over item 43.
    await act(async () => {
      resolveReload?.(assetPageContext());
      await Promise.resolve();
    });
    expect(screen.getByTestId("assembly-region-NewRegion")).toBeTruthy();
    expect(screen.queryByTestId("assembly-region-Main")).toBeNull();
  });
});
