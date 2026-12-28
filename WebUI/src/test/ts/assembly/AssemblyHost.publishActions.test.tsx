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
    checkout: vi.fn().mockResolvedValue({
      checkOutUser: "Admin",
      currentUser: "Admin",
    }),
    loadFields: vi.fn().mockResolvedValue(pageFields),
    saveFields: vi.fn((_id: string, payload: ItemEditorFields) =>
      Promise.resolve({ ...payload, revision: 4 }),
    ),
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

function mockPubHistory(
  handler: (url: string) => Response,
): ReturnType<typeof vi.spyOn> {
  return vi.spyOn(global, "fetch").mockImplementation(async (input) =>
    handler(String(input)),
  );
}

function rowsResponse(rows: unknown[]): Response {
  return new Response(JSON.stringify({ ItemPublishingHistory: rows }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

describe("AssemblyHost stage the open page (#9367)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("confirms then stages a percPage and reports success", async () => {
    const stageItem = vi.fn().mockResolvedValue(true);
    const confirmStage = vi.fn().mockReturnValue(true);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ stageItem, confirmStage }),
    );
    await awaitTitleField();
    await awaitEnabled("assembly-stage-item");
    fireEvent.click(screen.getByTestId("assembly-stage-item"));
    await waitFor(() => {
      expect(confirmStage).toHaveBeenCalled();
    });
    expect(String(confirmStage.mock.calls[0]?.[0] ?? "")).toMatch(
      /stage this item/i,
    );
    await waitFor(() => {
      expect(stageItem).toHaveBeenCalledWith("42", "page");
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-stage-done").textContent).toMatch(
        /staged/i,
      );
    });
    expect(screen.queryByTestId("assembly-stage-error")).toBeNull();
  });

  it("does not stage when the confirm is cancelled", async () => {
    const stageItem = vi.fn().mockResolvedValue(true);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ stageItem, confirmStage: () => false }),
    );
    await awaitTitleField();
    await awaitEnabled("assembly-stage-item");
    fireEvent.click(screen.getByTestId("assembly-stage-item"));
    await waitFor(() => {
      expect(stageItem).not.toHaveBeenCalled();
    });
    // Cancel leaves the persistently mounted done region empty (#7169).
    expect(screen.getByTestId("assembly-stage-done").textContent).toBe("");
  });

  it("uses the in-app confirm dialog when no seam is provided", async () => {
    const stageItem = vi.fn().mockResolvedValue(true);
    renderHost("?contentId=42&templateId=7", baseProps({ stageItem }));
    await awaitTitleField();
    await awaitEnabled("assembly-stage-item");
    fireEvent.click(screen.getByTestId("assembly-stage-item"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-confirm")).toBeTruthy();
    });
    expect(screen.getByTestId("assembly-confirm-body").textContent).toMatch(
      /stage this item/i,
    );
    fireEvent.click(screen.getByTestId("assembly-confirm-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("assembly-confirm")).toBeNull();
    });
    expect(stageItem).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("assembly-stage-item"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-confirm")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-confirm-ok"));
    await waitFor(() => {
      expect(stageItem).toHaveBeenCalledWith("42", "page");
    });
  });

  it("keeps HTTP 403 on the host and does not claim success", async () => {
    const stageItem = vi
      .fn()
      .mockRejectedValue({ status: 403, statusText: "Forbidden" });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ stageItem, confirmStage: () => true }),
    );
    await awaitTitleField();
    await awaitEnabled("assembly-stage-item");
    fireEvent.click(screen.getByTestId("assembly-stage-item"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-stage-error").textContent,
      ).toMatch(/403/);
    });
    expect(screen.getByTestId("assembly-stage-done").textContent).toBe("");
  });

  it("shows Stage unavailable when stageItem resolves false", async () => {
    const stageItem = vi.fn().mockResolvedValue(false);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ stageItem, confirmStage: () => true }),
    );
    await awaitTitleField();
    await awaitEnabled("assembly-stage-item");
    fireEvent.click(screen.getByTestId("assembly-stage-item"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-stage-error").textContent,
      ).toMatch(/only available for saved pages and assets/i);
    });
    expect(screen.getByTestId("assembly-stage-done").textContent).toBe("");
  });

  it("disables Stage while in flight and reports Staging", async () => {
    let resolveStage: ((value: boolean) => void) | null = null;
    const stageItem = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveStage = resolve;
        }),
    );
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ stageItem, confirmStage: () => true }),
    );
    await awaitTitleField();
    await awaitEnabled("assembly-stage-item");
    fireEvent.click(screen.getByTestId("assembly-stage-item"));
    await waitFor(() => {
      expect(stageItem).toHaveBeenCalledWith("42", "page");
    });
    const button = screen.getByTestId("assembly-stage-item") as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.textContent).toMatch(/staging/i);
    await act(async () => {
      resolveStage?.(true);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-stage-done").textContent).toMatch(
        /staged/i,
      );
    });
    expect(
      (screen.getByTestId("assembly-stage-item") as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("hides Stage for a template and in Preview only", async () => {
    const stageItem = vi.fn();
    const templateFields = { ...pageFields, contentType: "percTemplate" };
    const { unmount } = render(
      <MemoryRouter initialEntries={["/assembly?contentId=42&templateId=7"]}>
        <Routes>
          <Route
            path="/assembly"
            element={
              <AssemblyHost
                {...baseProps({
                  loadFields: vi.fn().mockResolvedValue(templateFields),
                  stageItem,
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await awaitTitleField();
    expect(screen.queryByTestId("assembly-stage-item")).toBeNull();
    expect(screen.queryByTestId("assembly-unstage-item")).toBeNull();
    expect(screen.queryByTestId("assembly-takedown")).toBeNull();
    expect(screen.queryByTestId("assembly-publishing-history")).toBeNull();
    unmount();

    renderHost("?contentId=42&templateId=7", baseProps({ stageItem }));
    await awaitTitleField();
    await awaitEnabled("assembly-stage-item");
    fireEvent.click(screen.getByTestId("assembly-preview-only-toggle"));
    await waitFor(() => {
      expect(screen.queryByTestId("assembly-stage-item")).toBeNull();
    });
    expect(screen.queryByTestId("assembly-unstage-item")).toBeNull();
    expect(screen.queryByTestId("assembly-takedown")).toBeNull();
    // Publishing history stays readable in view (Preview only) mode.
    expect(screen.getByTestId("assembly-publishing-history")).toBeTruthy();
    expect(stageItem).not.toHaveBeenCalled();
  });

  it("drops a stale stage completion after navigating to another item", async () => {
    let resolveStage: ((value: boolean) => void) | null = null;
    const stageItem = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveStage = resolve;
        }),
    );
    const loadFields = vi.fn(async (id: string) => ({
      ...pageFields,
      contentId: id,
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
                  {...baseProps({
                    stageItem,
                    confirmStage: () => true,
                    loadFields,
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
    await awaitEnabled("assembly-stage-item");
    fireEvent.click(screen.getByTestId("assembly-stage-item"));
    await waitFor(() => {
      expect(stageItem).toHaveBeenCalledWith("42", "page");
    });
    fireEvent.click(screen.getByTestId("nav-probe"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-content-id").textContent).toContain(
        "43",
      );
    });
    expect(screen.getByTestId("assembly-stage-done").textContent).toBe("");
    await act(async () => {
      resolveStage?.(true);
      await Promise.resolve();
    });
    expect(screen.getByTestId("assembly-stage-done").textContent).toBe("");
    expect(stageItem).toHaveBeenCalledTimes(1);
  });
});

describe("AssemblyHost serializes item-level publishing actions (#9367)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("disables and serializes other publish actions while Stage is in flight", async () => {
    let resolveStage: ((value: boolean) => void) | null = null;
    const stageItem = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveStage = resolve;
        }),
    );
    const removeFromStaging = vi.fn().mockResolvedValue(true);
    const takedownItem = vi.fn().mockResolvedValue(true);
    const publishPage = vi.fn().mockResolvedValue(true);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        stageItem,
        confirmStage: () => true,
        removeFromStaging,
        confirmRemoveFromStaging: () => true,
        takedownItem,
        loadTakedownLinked: vi.fn().mockResolvedValue([]),
        confirmTakedown: () => true,
        publishPage,
      }),
    );
    await awaitTitleField();
    await awaitEnabled("assembly-stage-item");
    fireEvent.click(screen.getByTestId("assembly-stage-item"));
    await waitFor(() => {
      expect(stageItem).toHaveBeenCalledWith("42", "page");
    });
    expect(
      (screen.getByTestId("assembly-unstage-item") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("assembly-takedown") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("assembly-publish-now") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.click(screen.getByTestId("assembly-unstage-item"));
    fireEvent.click(screen.getByTestId("assembly-takedown"));
    expect(removeFromStaging).not.toHaveBeenCalled();
    expect(takedownItem).not.toHaveBeenCalled();

    await act(async () => {
      resolveStage?.(true);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-stage-done").textContent).toMatch(
        /staged/i,
      );
    });
    await awaitEnabled("assembly-unstage-item");
    await awaitEnabled("assembly-takedown");
    await awaitEnabled("assembly-publish-now");
  });

  it("does not open the takedown confirm or take down after switching to Preview only during the linked-page lookup", async () => {
    let resolveLinked: ((rows: { pagePath: string }[]) => void) | null = null;
    const loadTakedownLinked = vi.fn(
      () =>
        new Promise<{ pagePath: string }[]>((resolve) => {
          resolveLinked = resolve;
        }),
    );
    const confirmTakedown = vi.fn().mockReturnValue(true);
    const takedownItem = vi.fn().mockResolvedValue(true);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadTakedownLinked,
        confirmTakedown,
        takedownItem,
      }),
    );
    await awaitTitleField();
    await awaitEnabled("assembly-takedown");
    fireEvent.click(screen.getByTestId("assembly-takedown"));
    await waitFor(() => {
      expect(loadTakedownLinked).toHaveBeenCalledWith("42");
    });
    fireEvent.click(screen.getByTestId("assembly-preview-only-toggle"));
    await waitFor(() => {
      expect(screen.queryByTestId("assembly-takedown")).toBeNull();
    });
    await act(async () => {
      resolveLinked?.([{ pagePath: "/Sites/Demo/Home" }]);
      await Promise.resolve();
    });
    expect(confirmTakedown).not.toHaveBeenCalled();
    expect(takedownItem).not.toHaveBeenCalled();
    expect(screen.queryByTestId("assembly-confirm")).toBeNull();

    // Leaving Preview only restores the controls; the cancelled action
    // released its pending lock.
    fireEvent.click(screen.getByTestId("assembly-preview-only-toggle"));
    await awaitEnabled("assembly-takedown");
  });
});

describe("AssemblyHost remove from staging (#9367)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("confirms then removes a percPage from staging and reports success", async () => {
    const removeFromStaging = vi.fn().mockResolvedValue(true);
    const confirmRemoveFromStaging = vi.fn().mockReturnValue(true);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ removeFromStaging, confirmRemoveFromStaging }),
    );
    await awaitTitleField();
    await awaitEnabled("assembly-unstage-item");
    fireEvent.click(screen.getByTestId("assembly-unstage-item"));
    await waitFor(() => {
      expect(confirmRemoveFromStaging).toHaveBeenCalled();
    });
    expect(
      String(confirmRemoveFromStaging.mock.calls[0]?.[0] ?? ""),
    ).toMatch(/remove this item from staging/i);
    await waitFor(() => {
      expect(removeFromStaging).toHaveBeenCalledWith("42", "page");
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-unstage-done").textContent).toMatch(
        /removed from staging/i,
      );
    });
    expect(screen.queryByTestId("assembly-unstage-error")).toBeNull();
  });

  it("does not remove from staging when the confirm is cancelled", async () => {
    const removeFromStaging = vi.fn().mockResolvedValue(true);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        removeFromStaging,
        confirmRemoveFromStaging: () => false,
      }),
    );
    await awaitTitleField();
    await awaitEnabled("assembly-unstage-item");
    fireEvent.click(screen.getByTestId("assembly-unstage-item"));
    await waitFor(() => {
      expect(removeFromStaging).not.toHaveBeenCalled();
    });
    expect(screen.getByTestId("assembly-unstage-done").textContent).toBe("");
  });

  it("keeps HTTP 403 and a false result on the host without claiming success", async () => {
    const removeFromStaging = vi
      .fn()
      .mockRejectedValueOnce({ status: 403, statusText: "Forbidden" })
      .mockResolvedValueOnce(false);
    const props = baseProps({
      removeFromStaging,
      confirmRemoveFromStaging: () => true,
    });
    renderHost("?contentId=42&templateId=7", props);
    await awaitTitleField();
    await awaitEnabled("assembly-unstage-item");
    fireEvent.click(screen.getByTestId("assembly-unstage-item"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-unstage-error").textContent,
      ).toMatch(/403/);
    });
    expect(screen.getByTestId("assembly-unstage-done").textContent).toBe("");
    fireEvent.click(screen.getByTestId("assembly-unstage-item"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-unstage-error").textContent,
      ).toMatch(/only available for saved pages and assets/i);
    });
    expect(screen.getByTestId("assembly-unstage-done").textContent).toBe("");
  });

  it("drops a stale remove-from-staging completion after navigating away", async () => {
    let resolveRemoval: ((value: boolean) => void) | null = null;
    const removeFromStaging = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveRemoval = resolve;
        }),
    );
    const loadFields = vi.fn(async (id: string) => ({
      ...pageFields,
      contentId: id,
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
                  {...baseProps({
                    removeFromStaging,
                    confirmRemoveFromStaging: () => true,
                    loadFields,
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
    await awaitEnabled("assembly-unstage-item");
    fireEvent.click(screen.getByTestId("assembly-unstage-item"));
    await waitFor(() => {
      expect(removeFromStaging).toHaveBeenCalledWith("42", "page");
    });
    fireEvent.click(screen.getByTestId("nav-probe"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-content-id").textContent).toContain(
        "43",
      );
    });
    await act(async () => {
      resolveRemoval?.(true);
      await Promise.resolve();
    });
    expect(screen.getByTestId("assembly-unstage-done").textContent).toBe("");
  });
});

describe("AssemblyHost takedown (#9367)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("lists linked pages on the confirm then takes down the open page", async () => {
    const takedownItem = vi.fn().mockResolvedValue(true);
    const loadTakedownLinked = vi
      .fn()
      .mockResolvedValue([{ pagePath: "/Sites/Demo/Home" }]);
    const confirmTakedown = vi.fn().mockReturnValue(true);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ takedownItem, loadTakedownLinked, confirmTakedown }),
    );
    await awaitTitleField();
    await awaitEnabled("assembly-takedown");
    fireEvent.click(screen.getByTestId("assembly-takedown"));
    await waitFor(() => {
      expect(confirmTakedown).toHaveBeenCalled();
    });
    const body = String(confirmTakedown.mock.calls[0]?.[0] ?? "");
    expect(body).toContain("/Sites/Demo/Home");
    await waitFor(() => {
      expect(takedownItem).toHaveBeenCalledWith("42", "page", [
        { pagePath: "/Sites/Demo/Home" },
      ]);
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-takedown-done").textContent).toMatch(
        /taken down/i,
      );
    });
    expect(screen.queryByTestId("assembly-takedown-error")).toBeNull();
  });

  it("does not take down when the confirm is cancelled", async () => {
    const takedownItem = vi.fn().mockResolvedValue(true);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        takedownItem,
        loadTakedownLinked: vi.fn().mockResolvedValue([]),
        confirmTakedown: () => false,
      }),
    );
    await awaitTitleField();
    await awaitEnabled("assembly-takedown");
    fireEvent.click(screen.getByTestId("assembly-takedown"));
    await waitFor(() => {
      expect(takedownItem).not.toHaveBeenCalled();
    });
    expect(screen.getByTestId("assembly-takedown-done").textContent).toBe("");
  });

  it("uses the in-app confirm dialog with linked pages when no seam is provided", async () => {
    const takedownItem = vi.fn().mockResolvedValue(true);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        takedownItem,
        loadTakedownLinked: vi
          .fn()
          .mockResolvedValue([{ pagePath: "/Sites/Demo/Home" }]),
      }),
    );
    await awaitTitleField();
    await awaitEnabled("assembly-takedown");
    fireEvent.click(screen.getByTestId("assembly-takedown"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-confirm")).toBeTruthy();
    });
    expect(screen.getByTestId("assembly-confirm-body").textContent).toContain(
      "/Sites/Demo/Home",
    );
    fireEvent.click(screen.getByTestId("assembly-confirm-ok"));
    await waitFor(() => {
      expect(takedownItem).toHaveBeenCalledWith("42", "page", [
        { pagePath: "/Sites/Demo/Home" },
      ]);
    });
  });

  it("surfaces FORBIDDEN as failure and never claims success", async () => {
    const takedownItem = vi.fn().mockRejectedValue(new Error("FORBIDDEN"));
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        takedownItem,
        loadTakedownLinked: vi.fn().mockResolvedValue([]),
        confirmTakedown: () => true,
      }),
    );
    await awaitTitleField();
    await awaitEnabled("assembly-takedown");
    fireEvent.click(screen.getByTestId("assembly-takedown"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-takedown-error").textContent,
      ).toMatch(/FORBIDDEN/);
    });
    expect(screen.getByTestId("assembly-takedown-done").textContent).toBe("");
  });

  it("takes down a percRichText item as an asset", async () => {
    const takedownItem = vi.fn().mockResolvedValue(true);
    const assetFields: ItemEditorFields = {
      contentId: "99",
      contentType: "percRichText",
      name: "Intro",
      checkoutUser: "Admin",
      revision: 1,
      fields: [{ name: "displaytitle", value: "Intro" }],
    };
    renderHost(
      "?contentId=99&templateId=7",
      baseProps({
        loadFields: vi.fn().mockResolvedValue(assetFields),
        takedownItem,
        loadTakedownLinked: vi.fn().mockResolvedValue([]),
        confirmTakedown: () => true,
      }),
    );
    await awaitTitleField();
    await awaitEnabled("assembly-takedown");
    fireEvent.click(screen.getByTestId("assembly-takedown"));
    await waitFor(() => {
      expect(takedownItem).toHaveBeenCalledWith("99", "asset", []);
    });
  });

  it("drops a stale takedown completion after navigating to another item", async () => {
    let resolveTakedown: ((value: boolean) => void) | null = null;
    const takedownItem = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveTakedown = resolve;
        }),
    );
    const loadFields = vi.fn(async (id: string) => ({
      ...pageFields,
      contentId: id,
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
                  {...baseProps({
                    takedownItem,
                    loadFields,
                    loadTakedownLinked: vi.fn().mockResolvedValue([]),
                    confirmTakedown: () => true,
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
    await awaitEnabled("assembly-takedown");
    fireEvent.click(screen.getByTestId("assembly-takedown"));
    await waitFor(() => {
      expect(takedownItem).toHaveBeenCalledWith("42", "page", []);
    });
    fireEvent.click(screen.getByTestId("nav-probe"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-content-id").textContent).toContain(
        "43",
      );
    });
    await act(async () => {
      resolveTakedown?.(true);
      await Promise.resolve();
    });
    expect(screen.getByTestId("assembly-takedown-done").textContent).toBe("");
  });
});

describe("AssemblyHost publishing history dialog (#9367)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("opens publishing history for the open page without publishing", async () => {
    const publishPage = vi.fn();
    const stageItem = vi.fn();
    const takedownItem = vi.fn();
    mockPubHistory((url) =>
      url.includes("/item/pubhistory/")
        ? rowsResponse([
            { server: "prod", operation: "publish", status: "SUCCESS" },
          ])
        : rowsResponse([]),
    );
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ publishPage, stageItem, takedownItem }),
    );
    await awaitTitleField();
    await awaitEnabled("assembly-publishing-history");
    fireEvent.click(screen.getByTestId("assembly-publishing-history"));
    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-publishing-history-dialog"),
      ).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.getByTestId("item-history-row").textContent).toMatch(
        /prod/,
      );
    });
    expect(publishPage).not.toHaveBeenCalled();
    expect(stageItem).not.toHaveBeenCalled();
    expect(takedownItem).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("explorer-publishing-history-close"));
    await waitFor(() => {
      expect(
        screen.queryByTestId("explorer-publishing-history-dialog"),
      ).toBeNull();
    });
  });

  it("is readable in Preview only and closes when the item changes", async () => {
    mockPubHistory(() => rowsResponse([]));
    const loadFields = vi.fn(async (id: string) => ({
      ...pageFields,
      contentId: id,
      name: id === "43" ? "About" : "Home",
    }));
    render(
      <MemoryRouter initialEntries={["/assembly?contentId=42&templateId=7"]}>
        <Routes>
          <Route
            path="/assembly"
            element={
              <>
                <AssemblyHost {...baseProps({ loadFields })} />
                <NavProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await awaitTitleField();
    fireEvent.click(screen.getByTestId("assembly-preview-only-toggle"));
    await waitFor(() => {
      expect(screen.queryByTestId("assembly-takedown")).toBeNull();
    });
    await awaitEnabled("assembly-publishing-history");
    fireEvent.click(screen.getByTestId("assembly-publishing-history"));
    await waitFor(() => {
      expect(screen.getByTestId("item-history-empty")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("nav-probe"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-content-id").textContent).toContain(
        "43",
      );
    });
    expect(
      screen.queryByTestId("explorer-publishing-history-dialog"),
    ).toBeNull();
  });

  it("shows an HTTP error instead of an empty history", async () => {
    mockPubHistory(
      () => new Response("missing", { status: 404, statusText: "Not Found" }),
    );
    renderHost("?contentId=42&templateId=7", baseProps());
    await awaitTitleField();
    await awaitEnabled("assembly-publishing-history");
    fireEvent.click(screen.getByTestId("assembly-publishing-history"));
    await waitFor(() => {
      expect(screen.getByTestId("item-history-error")).toBeTruthy();
    });
    expect(screen.queryByTestId("item-history-empty")).toBeNull();
  });

  it("preserves unsaved drafts across Stage, Remove from staging, Take down, and Publishing history", async () => {
    mockPubHistory(() => rowsResponse([]));
    const stageItem = vi.fn().mockResolvedValue(true);
    const removeFromStaging = vi.fn().mockResolvedValue(true);
    const takedownItem = vi.fn().mockResolvedValue(true);
    const saveFields = vi.fn();
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        stageItem,
        removeFromStaging,
        takedownItem,
        saveFields,
        confirmStage: () => true,
        confirmRemoveFromStaging: () => true,
        loadTakedownLinked: vi.fn().mockResolvedValue([]),
        confirmTakedown: () => true,
      }),
    );
    await awaitTitleField();
    await dirtyMetadataTitle("Draft survives publish actions");

    await awaitEnabled("assembly-stage-item");
    fireEvent.click(screen.getByTestId("assembly-stage-item"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-stage-done").textContent).toMatch(
        /staged/i,
      );
    });

    await awaitEnabled("assembly-unstage-item");
    fireEvent.click(screen.getByTestId("assembly-unstage-item"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-unstage-done").textContent).toMatch(
        /removed from staging/i,
      );
    });

    await awaitEnabled("assembly-takedown");
    fireEvent.click(screen.getByTestId("assembly-takedown"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-takedown-done").textContent).toMatch(
        /taken down/i,
      );
    });

    await awaitEnabled("assembly-publishing-history");
    fireEvent.click(screen.getByTestId("assembly-publishing-history"));
    await waitFor(() => {
      expect(screen.getByTestId("item-history-empty")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("explorer-publishing-history-close"));
    await waitFor(() => {
      expect(
        screen.queryByTestId("explorer-publishing-history-dialog"),
      ).toBeNull();
    });

    expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
    expect(
      (
        screen.getByTestId(
          "assembly-metadata-field-page_title",
        ) as HTMLInputElement
      ).value,
    ).toBe("Draft survives publish actions");
    expect(saveFields).not.toHaveBeenCalled();
  });
});
