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
import { AssemblyHost } from "../../../main/ts/assembly/AssemblyHost";
import type { MenuAction } from "../../../main/ts/api/contentExplorer/types";
import type { ContentTypeFieldSummary } from "../../../main/ts/api/developer/types";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";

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
    { name: "page_description", value: "Welcome home" },
    { name: "page_noindex", value: "no" },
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
    loadFields: vi.fn().mockResolvedValue(pageFields),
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
    loadAssignees: vi.fn().mockResolvedValue({
      itemId: "42",
      assignees: ["editor1"],
    }),
    delegateAssignees: vi.fn().mockResolvedValue({
      itemId: "42",
      assignees: ["editor1", "reviewer2"],
    }),
    loadRevisions: vi.fn().mockResolvedValue({
      restorable: false,
      revisions: [],
      comments: [
        {
          comment: "Ready for review",
          commenter: "Admin",
          commentType: "Submit",
          commentDate: "2026-12-01",
        },
      ],
    }),
    loadSiteImpact: vi.fn().mockResolvedValue({
      pages: [
        {
          id: "7",
          name: "Landing",
          path: "/Sites/SiteA/Landing",
          site: "SiteA",
          status: "Live",
          type: "percPage",
        },
      ],
      templates: [{ name: "Generic", site: "SiteA" }],
    }),
    loadRelatedCanvas: vi.fn().mockResolvedValue({
      ownerId: 42,
      templateId: 7,
      slots: [],
    }),
    loadRelatedLocal: vi.fn().mockResolvedValue({ count: 0, links: [] }),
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

describe("AssemblyHost companion panels (#9277)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders all four toggles collapsed and fires no companion loads until opened", async () => {
    const loadAssignees = vi.fn().mockResolvedValue({
      itemId: "42",
      assignees: ["editor1"],
    });
    const loadRevisions = vi.fn().mockResolvedValue({
      restorable: false,
      revisions: [],
      comments: [],
    });
    const loadSiteImpact = vi.fn().mockResolvedValue({ pages: [], templates: [] });
    const loadRelatedLocal = vi.fn().mockResolvedValue({ count: 0, links: [] });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadAssignees, loadRevisions, loadSiteImpact, loadRelatedLocal }),
    );
    await awaitTitleField();

    for (const testId of [
      "assembly-delegation-toggle",
      "assembly-workflow-history-toggle",
      "assembly-related-toggle",
      "assembly-site-impact-toggle",
    ]) {
      const toggle = await awaitToggleEnabled(testId);
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
    }
    expect(screen.getByTestId("assembly-delegation-toggle").getAttribute("aria-controls")).toBe(
      "editor-workflow-delegation-panel",
    );
    expect(screen.getByTestId("assembly-workflow-history-toggle").getAttribute("aria-controls")).toBe(
      "editor-workflow-history-panel",
    );
    expect(screen.getByTestId("assembly-related-toggle").getAttribute("aria-controls")).toBe(
      "assembly-related-panel",
    );
    expect(screen.getByTestId("assembly-site-impact-toggle").getAttribute("aria-controls")).toBe(
      "editor-site-impact-panel",
    );
    expect(loadAssignees).not.toHaveBeenCalled();
    expect(loadRevisions).not.toHaveBeenCalled();
    expect(loadSiteImpact).not.toHaveBeenCalled();
    expect(loadRelatedLocal).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-workflow-delegation")).toBeNull();
    expect(screen.queryByTestId("editor-workflow-history")).toBeNull();
    expect(screen.queryByTestId("editor-related-panel")).toBeNull();
    expect(screen.queryByTestId("editor-site-impact-panel")).toBeNull();
  });

  it("opens delegation, saves new assignees, and preserves unsaved visual edits", async () => {
    const loadAssignees = vi
      .fn()
      .mockResolvedValueOnce({ itemId: "42", assignees: ["editor1"] })
      .mockResolvedValue({ itemId: "42", assignees: ["editor1", "reviewer2"] });
    const delegateAssignees = vi.fn().mockResolvedValue({
      itemId: "42",
      assignees: ["editor1", "reviewer2"],
    });
    const saveFields = vi.fn((_id: string, payload: ItemEditorFields) =>
      Promise.resolve({ ...payload, revision: 4 }),
    );
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadAssignees, delegateAssignees, saveFields }),
    );
    await awaitTitleField();
    await dirtyMetadataTitle("Draft survives delegation");

    fireEvent.click(await awaitToggleEnabled("assembly-delegation-toggle"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-delegation")).toBeTruthy();
    });
    expect(loadAssignees).toHaveBeenCalledWith("42");
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-workflow-delegation-current").textContent,
      ).toContain("editor1");
    });

    fireEvent.change(screen.getByTestId("editor-workflow-delegation-input"), {
      target: { value: "reviewer2" },
    });
    fireEvent.click(screen.getByTestId("editor-workflow-delegation-add"));
    fireEvent.click(screen.getByTestId("editor-workflow-delegation-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-delegation-saved")).toBeTruthy();
    });
    expect(delegateAssignees).toHaveBeenCalledWith("42", [
      "editor1",
      "reviewer2",
    ]);
    // State isolation: the delegation write never touches the field draft.
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
    expect(
      (screen.getByTestId("assembly-metadata-field-page_title") as HTMLInputElement)
        .value,
    ).toBe("Draft survives delegation");
  });

  it("shows a delegation load error instead of nobody-assigned and retries", async () => {
    const loadAssignees = vi
      .fn()
      .mockRejectedValueOnce(new Error("assignees down"))
      .mockResolvedValue({ itemId: "42", assignees: ["editor1"] });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadAssignees }),
    );
    await awaitTitleField();
    fireEvent.click(await awaitToggleEnabled("assembly-delegation-toggle"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-workflow-delegation-load-error"),
      ).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-workflow-delegation-current")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-retry-delegation-load"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-workflow-delegation-current").textContent,
      ).toContain("editor1");
    });
    expect(loadAssignees).toHaveBeenCalledTimes(2);
  });

  it("lists workflow history rows from the revisions summary and toggles closed", async () => {
    const loadRevisions = vi.fn().mockResolvedValue({
      restorable: false,
      revisions: [],
      comments: [
        {
          comment: "Ready for review",
          commenter: "Admin",
          commentType: "Submit",
          commentDate: "2026-12-01",
        },
      ],
    });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadRevisions }),
    );
    await awaitTitleField();
    fireEvent.click(
      await awaitToggleEnabled("assembly-workflow-history-toggle"),
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-history-row-0")).toBeTruthy();
    });
    expect(loadRevisions).toHaveBeenCalledWith(42);
    expect(
      screen.getByTestId("editor-workflow-history-date-0").textContent,
    ).toBe("2026-12-01");
    expect(
      screen.getByTestId("editor-workflow-history-user-0").textContent,
    ).toBe("Admin");
    expect(
      screen.getByTestId("editor-workflow-history-type-0").textContent,
    ).toBe("Submit");
    expect(
      screen.getByTestId("editor-workflow-history-comment-0").textContent,
    ).toBe("Ready for review");

    fireEvent.click(screen.getByTestId("assembly-workflow-history-toggle"));
    await waitFor(() => {
      expect(screen.queryByTestId("editor-workflow-history")).toBeNull();
    });
    expect(loadRevisions).toHaveBeenCalledTimes(1);
  });

  it("shows a workflow history load error and retries for the same item", async () => {
    const loadRevisions = vi
      .fn()
      .mockRejectedValueOnce(new Error("revisions down"))
      .mockResolvedValue({
        restorable: false,
        revisions: [],
        comments: [],
      });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadRevisions }),
    );
    await awaitTitleField();
    fireEvent.click(
      await awaitToggleEnabled("assembly-workflow-history-toggle"),
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-workflow-history-load-error"),
      ).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-workflow-history-empty")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-retry-workflow-history-load"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-history-empty")).toBeTruthy();
    });
    expect(loadRevisions).toHaveBeenCalledTimes(2);
  });

  it("opens site impact for pages and lists referencing pages and templates", async () => {
    const loadSiteImpact = vi.fn().mockResolvedValue({
      pages: [
        {
          id: "7",
          name: "Landing",
          path: "/Sites/SiteA/Landing",
          site: "SiteA",
          status: "Live",
          type: "percPage",
        },
      ],
      templates: [{ name: "Generic", site: "SiteA" }],
    });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadSiteImpact }),
    );
    await awaitTitleField();
    fireEvent.click(await awaitToggleEnabled("assembly-site-impact-toggle"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-site-impact-pages"),
      ).toBeTruthy();
    });
    expect(loadSiteImpact).toHaveBeenCalledWith("42");
    expect(screen.getByTestId("editor-site-impact-pages").textContent).toContain(
      "Landing",
    );
    expect(
      screen.getByTestId("editor-site-impact-templates").textContent,
    ).toContain("Generic");

    fireEvent.click(screen.getByTestId("assembly-site-impact-toggle"));
    await waitFor(() => {
      expect(screen.queryByTestId("editor-site-impact-panel")).toBeNull();
    });
  });

  it("opens related content, inserts through the host slot seams, and refreshes the slot canvas", async () => {
    const canvasWithSlot = {
      ownerId: 42,
      templateId: 7,
      slots: [{ slotId: 9, name: "content", label: "Content", items: [] }],
    };
    const loadRelatedCanvas = vi
      .fn()
      .mockResolvedValueOnce(canvasWithSlot)
      .mockResolvedValue({
        ...canvasWithSlot,
        slots: [
          {
            slotId: 9,
            name: "content",
            label: "Content",
            items: [
              {
                relationshipId: 3,
                ownerId: 42,
                dependentId: 55,
                slotId: 9,
                templateId: 7,
                sortRank: 0,
              },
            ],
          },
        ],
      });
    const addToSlot = vi.fn().mockResolvedValue({
      relationshipId: 3,
      ownerId: 42,
      dependentId: 55,
      slotId: 9,
      templateId: 7,
      sortRank: 0,
    });
    const loadCanvas = vi
      .fn()
      .mockResolvedValue({ ownerId: 42, templateId: 7, slots: [] });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadRelatedCanvas, addToSlot, loadCanvas }),
    );
    await awaitTitleField();
    await dirtyMetadataTitle("Draft survives related insert");
    const canvasCallsBefore = loadCanvas.mock.calls.length;

    fireEvent.click(await awaitToggleEnabled("assembly-related-toggle"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-panel")).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-insert")).toBeTruthy();
    });
    // The second related-canvas read (panel reload after insert) carries the new row.
    fireEvent.change(screen.getByTestId("editor-related-item"), {
      target: { value: "55" },
    });
    fireEvent.click(screen.getByTestId("editor-related-insert-submit"));
    await waitFor(() => {
      expect(addToSlot).toHaveBeenCalledWith(
        expect.objectContaining({ ownerId: 42, dependentId: 55, slotId: 9 }),
      );
    });
    // Host canvas refreshed through the assembly loader, draft untouched.
    await waitFor(() => {
      expect(loadCanvas.mock.calls.length).toBeGreaterThan(canvasCallsBefore);
    });
    expect(
      (screen.getByTestId("assembly-metadata-field-page_title") as HTMLInputElement)
        .value,
    ).toBe("Draft survives related insert");
    expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
  });

  it("drops a stale delegation load after navigating to another item", async () => {
    let resolveFor42: ((value: { itemId: string; assignees: string[] }) => void) | null =
      null;
    const loadAssignees = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFor42 = resolve;
          }),
      )
      .mockImplementation(async (itemId: string) => ({
        itemId,
        assignees: [`owner-${itemId}`],
      }));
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
                <AssemblyHost {...baseProps({ loadAssignees, loadFields })} />
                <NavProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await awaitTitleField();
    fireEvent.click(await awaitToggleEnabled("assembly-delegation-toggle"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-delegation")).toBeTruthy();
    });
    expect(loadAssignees).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("nav-probe"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-content-id").textContent).toContain(
        "43",
      );
    });
    // The reset guard closes the panel for the new item immediately.
    expect(screen.queryByTestId("editor-workflow-delegation")).toBeNull();
    await act(async () => {
      resolveFor42?.({ itemId: "42", assignees: ["stale-owner"] });
      await Promise.resolve();
    });
    fireEvent.click(await awaitToggleEnabled("assembly-delegation-toggle"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-workflow-delegation-current").textContent,
      ).toContain("owner-43");
    });
    expect(
      screen.getByTestId("editor-workflow-delegation-current").textContent,
    ).not.toContain("stale-owner");
  });

  it("hides site impact for non-page items while keeping the other panels", async () => {
    const nonPage: ItemEditorFields = {
      contentId: "42",
      contentType: "percTemplate",
      name: "Generic",
      checkoutUser: "Admin",
      fields: [{ name: "sys_title", value: "Generic" }],
    };
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadFields: vi.fn().mockResolvedValue(nonPage),
        loadType: vi.fn().mockResolvedValue({
          fields: [
            { name: "sys_title", label: "Title", control: "sys_EditBox" },
          ],
        }),
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("assembly-overlay-field-sys_title")).toBeTruthy();
    });
    expect(screen.queryByTestId("assembly-site-impact-toggle")).toBeNull();
    expect(screen.getByTestId("assembly-delegation-toggle")).toBeTruthy();
    expect(screen.getByTestId("assembly-workflow-history-toggle")).toBeTruthy();
    expect(screen.getByTestId("assembly-related-toggle")).toBeTruthy();
  });

  it("keeps the default related-canvas loader stable across host re-renders (Codex P2)", async () => {
    const loadCanvas = vi
      .fn()
      .mockResolvedValue({ ownerId: 42, templateId: 7, slots: [] });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadCanvas, loadRelatedCanvas: undefined }),
    );
    await awaitTitleField();
    fireEvent.click(await awaitToggleEnabled("assembly-related-toggle"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-empty")).toBeTruthy();
    });
    const relatedCanvasCalls = (): number =>
      loadCanvas.mock.calls.filter(
        (call) => call[0] === 42 && call[1] === 7,
      ).length;
    const baseline = relatedCanvasCalls();
    expect(baseline).toBeGreaterThan(0);

    // Field edits re-render the host; the related panel must not refetch.
    await dirtyMetadataTitle("Typing must not reload related");
    fireEvent.change(screen.getByTestId("assembly-metadata-field-page_title"), {
      target: { value: "Typing must not reload related either" },
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(relatedCanvasCalls()).toBe(baseline);
    expect(screen.getByTestId("editor-related-empty")).toBeTruthy();
  });

  it("remounts the related panel on item change so drafts cannot cross items (Codex P2)", async () => {
    const slotCanvas = {
      ownerId: 42,
      templateId: 7,
      slots: [{ slotId: 9, name: "content", label: "Content", items: [] }],
    };
    const loadRelatedCanvas = vi.fn(async (ownerId: number) => ({
      ...slotCanvas,
      ownerId,
    }));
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
                  {...baseProps({ loadRelatedCanvas, loadFields })}
                />
                <NavProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await awaitTitleField();
    fireEvent.click(await awaitToggleEnabled("assembly-related-toggle"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-insert")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-related-item"), {
      target: { value: "55" },
    });
    expect(
      (screen.getByTestId("editor-related-item") as HTMLInputElement).value,
    ).toBe("55");

    fireEvent.click(screen.getByTestId("nav-probe"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-content-id").textContent).toContain(
        "43",
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-insert")).toBeTruthy();
    });
    // Remounted for item 43: the previous item's insert draft is gone.
    expect(
      (screen.getByTestId("editor-related-item") as HTMLInputElement).value,
    ).toBe("");
    expect(loadRelatedCanvas).toHaveBeenCalledWith(43);
  });

  it("remounts the related panel in Preview only so drafts and dialogs cannot mutate (Codex P2)", async () => {
    const slotCanvas = {
      ownerId: 42,
      templateId: 7,
      slots: [{ slotId: 9, name: "content", label: "Content", items: [] }],
    };
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadRelatedCanvas: vi.fn().mockResolvedValue(slotCanvas),
      }),
    );
    await awaitTitleField();
    fireEvent.click(await awaitToggleEnabled("assembly-related-toggle"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-insert")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-related-item"), {
      target: { value: "55" },
    });
    expect(
      (screen.getByTestId("editor-related-item") as HTMLInputElement).value,
    ).toBe("55");

    fireEvent.click(screen.getByTestId("assembly-preview-only-toggle"));
    await waitFor(() => {
      expect(screen.queryByTestId("editor-related-insert")).toBeNull();
    });
    fireEvent.click(screen.getByTestId("assembly-preview-only-toggle"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-insert")).toBeTruthy();
    });
    // Remounted on the mode round-trip: the pre-Preview-only draft is gone.
    expect(
      (screen.getByTestId("editor-related-item") as HTMLInputElement).value,
    ).toBe("");
  });

  it("reloads the related panel after a host slot removal (Codex P2)", async () => {
    const hostCanvas = {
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
    const loadCanvas = vi.fn().mockResolvedValue(hostCanvas);
    const removeSlotRel = vi.fn().mockResolvedValue(undefined);
    const loadRelatedCanvas = vi
      .fn()
      .mockResolvedValue({ ownerId: 42, templateId: 7, slots: [] });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadCanvas, removeSlotRel, loadRelatedCanvas }),
    );
    await awaitTitleField();
    fireEvent.click(await awaitToggleEnabled("assembly-related-toggle"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-panel")).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-empty")).toBeTruthy();
    });
    const relatedCallsBefore = loadRelatedCanvas.mock.calls.length;
    expect(relatedCallsBefore).toBeGreaterThan(0);

    fireEvent.click(screen.getByTestId("assembly-slot-3"));
    fireEvent.click(screen.getByTestId("assembly-slot-item-88"));
    fireEvent.click(screen.getByTestId("assembly-slot-remove"));
    expect(await screen.findByTestId("assembly-slot-confirm")).toBeTruthy();
    fireEvent.click(screen.getByTestId("assembly-slot-confirm-ok"));
    await waitFor(() => {
      expect(removeSlotRel).toHaveBeenCalledWith(88);
    });
    // Host canvas refresh remounts the panel, which reloads its rows.
    await waitFor(() => {
      expect(loadRelatedCanvas.mock.calls.length).toBeGreaterThan(
        relatedCallsBefore,
      );
    });
    expect(screen.getByTestId("editor-related-panel")).toBeTruthy();
  });

  it("preserves the related bulk-attach dialog and report across its own inserts (Codex P2)", async () => {
    const slotCanvas = {
      ownerId: 42,
      templateId: 7,
      slots: [{ slotId: 9, name: "content", label: "Content", items: [] }],
    };
    const addToSlot = vi.fn(async (request: { dependentId: number }) => ({
      relationshipId: request.dependentId,
      ownerId: 42,
      dependentId: request.dependentId,
      slotId: 9,
      templateId: 7,
      sortRank: 0,
    }));
    const loadRelatedFolder = vi.fn().mockResolvedValue([
      { name: "News", path: "/Sites/News/", type: "folder" },
      { id: "1-101-77", name: "About", path: "/Sites/About", type: "page" },
      { id: "88", name: "Logo", path: "/Assets/logo", category: "asset" },
    ]);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadRelatedCanvas: vi.fn().mockResolvedValue(slotCanvas),
        loadRelatedFolder,
        addToSlot,
      }),
    );
    await awaitTitleField();
    fireEvent.click(await awaitToggleEnabled("assembly-related-toggle"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-bulk-attach")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-related-bulk-attach"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-bulk-dialog")).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.queryByTestId("editor-related-bulk-loading")).toBeNull();
    });
    const toggles = screen.getAllByTestId("editor-related-bulk-toggle");
    expect(toggles).toHaveLength(2);
    fireEvent.click(toggles[0]);
    fireEvent.click(toggles[1]);
    fireEvent.click(screen.getByTestId("editor-related-bulk-run"));
    // The dialog and its attached/skipped/failed report survive the
    // per-item inserts (quiet host refresh, no panel remount).
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-bulk-summary")).toHaveTextContent(
        /Attached 2, skipped 0, failed 0/,
      );
    });
    expect(addToSlot).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("editor-related-bulk-dialog")).toBeTruthy();
    const rows = screen.getAllByTestId("editor-related-bulk-row");
    expect(
      rows.filter((row) => row.getAttribute("data-outcome") === "attached"),
    ).toHaveLength(2);
  });

  it("hides delegation in Preview only while history stays available", async () => {
    renderHost("?contentId=42&templateId=7", baseProps());
    await awaitTitleField();
    expect(screen.getByTestId("assembly-delegation-toggle")).toBeTruthy();
    fireEvent.click(screen.getByTestId("assembly-preview-only-toggle"));
    await waitFor(() => {
      expect(screen.queryByTestId("assembly-delegation-toggle")).toBeNull();
    });
    expect(screen.getByTestId("assembly-workflow-history-toggle")).toBeTruthy();
  });
});
