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
 * Create-template-from-page in the visual editor (#9802, parent
 * #8960): the header action opens a name dialog (distinct from the
 * preview selector and the persisted switch), validates the name
 * client-side, writes through the createFromPage seam with the page
 * id + site NAME, refreshes fields/overrides/preview, confirms the
 * switch in the header notice, and offers the Design landing for the
 * new template. Server rejections (duplicate name) keep the dialog
 * open with the reason; a dirty session refuses to open; cancel
 * writes nothing.
 */

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AssemblyHost, type PageOverrideContext } from "../../../main/ts/assembly/AssemblyHost";
import type { PageLayoutStyleOverridesWire } from "../../../main/ts/api/pages/pagesApi";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";
import type { ContentTypeFieldSummary } from "../../../main/ts/api/developer/types";

const { listPageTemplateSitesMock } = vi.hoisted(() => ({
  listPageTemplateSitesMock: vi.fn(async () => [] as { id: string; name: string }[]),
}));
vi.mock("../../../main/ts/api/design/pageTemplateLayoutApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/design/pageTemplateLayoutApi")>();
  return { ...actual, listPageTemplateSites: listPageTemplateSitesMock };
});

const pageFields: ItemEditorFields = {
  contentId: "42",
  contentType: "percPage",
  name: "Home",
  checkoutUser: "Admin",
  revision: 3,
  fields: [
    { name: "displaytitle", value: "Welcome" },
    { name: "templateid", value: "7" },
  ],
};

const pageSchema: ContentTypeFieldSummary[] = [
  { name: "displaytitle", label: "Title", control: "sys_EditBox" },
];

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
        name: "Header",
        type: "TEMPLATE",
        editable: false,
        widgets: [{ id: "w1", name: "Nav", type: "nav", editable: false }],
      },
      {
        name: "Main",
        type: "PAGE",
        editable: true,
        widgets: [
          { id: "w2", name: "Hero", type: "hero", editable: true },
          { id: "w3", name: "Text", type: "text", editable: true },
        ],
      },
    ],
  };
}

function context(): PageOverrideContext {
  return { page: pageDocument(), theme: "perc-default" };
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
    loadFields: vi.fn(async (id: string) => ({
      ...pageFields,
      contentId: id,
    })),
    loadType: vi.fn().mockResolvedValue({ fields: pageSchema }),
    loadCanvas: vi.fn().mockResolvedValue({ ownerId: 42, templateId: 7, slots: [] }),
    loadTransitions: vi.fn().mockResolvedValue({
      stateName: "Draft",
      transitionTriggers: [],
    }),
    loadPageOverrides: vi.fn().mockResolvedValue(context()),
    loadLayoutWidgets: vi.fn().mockResolvedValue([]),
    getPreviewDocument: () => null,
    createTemplateFromPage: vi
      .fn()
      .mockResolvedValue({ id: "99", name: "FromPageTpl" }),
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

async function flushAsync(): Promise<void> {
  await act(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  });
}

async function awaitHost(): Promise<void> {
  await waitFor(() => {
    expect(screen.getByTestId("assembly-overlay")).toBeTruthy();
    expect(screen.getByTestId("assembly-create-template-from-page")).toBeTruthy();
  });
  await flushAsync();
  await flushAsync();
}

async function openCreateDialog(): Promise<void> {
  fireEvent.click(screen.getByTestId("assembly-create-template-from-page"));
  await waitFor(() => {
    expect(screen.getByTestId("assembly-create-from-page-dialog")).toBeTruthy();
  });
}

describe("AssemblyHost create template from page (#9802)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("creates the template via the seam, confirms the switch, and links to Design", async () => {
    const createTemplateFromPage = vi
      .fn()
      .mockResolvedValue({ id: "99", name: "FromPageTpl" });
    renderHost("?contentId=42&templateId=7", baseProps({ createTemplateFromPage }));
    await awaitHost();
    await openCreateDialog();

    fireEvent.change(screen.getByTestId("assembly-create-from-page-name"), {
      target: { value: "FromPageTpl" },
    });
    fireEvent.click(screen.getByTestId("assembly-create-from-page-confirm"));

    await waitFor(() => {
      expect(
        screen
          .getByTestId("assembly-page-template-switch-notice")
          .textContent,
      ).toMatch(/Template FromPageTpl created from this page/);
    });
    // siteId carries the site NAME (legacy contract), resolved from the
    // loaded page context.
    expect(createTemplateFromPage).toHaveBeenCalledWith({
      pageId: "42",
      siteId: "SiteA",
      templateName: "FromPageTpl",
    });
    expect(screen.queryByTestId("assembly-create-from-page-dialog")).toBeNull();
    const openLink = screen.getByTestId("assembly-open-created-template");
    expect(openLink.getAttribute("href")).toContain(
      "/cm/app/design/page-templates?templateName=FromPageTpl",
    );
    // Identity, not name alone: a same-named template on another site
    // must never be the one Design opens (#9802 Erlang BLOCK).
    expect(openLink.getAttribute("href")).toContain("templateId=99");
  });

  it("sends the catalog DB site name when only the folder display name is known (#9827)", async () => {
    // Live folder segment is the display form "Corporate Investments";
    // the DAO write contract needs the DB natural id
    // "Corporate_Investments" (underscore-miss NPEd PSTemplateDao.save).
    listPageTemplateSitesMock.mockResolvedValue([
      { id: "0-9-303", name: "Corporate_Investments" },
    ]);
    const createTemplateFromPage = vi
      .fn()
      .mockResolvedValue({ id: "99", name: "FromPageTpl" });
    const folderContext: PageOverrideContext = {
      page: {
        ...pageDocument(),
        siteName: "",
        folderPath: "//Sites/Corporate Investments/Home",
      },
      theme: "perc-default",
    };
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        createTemplateFromPage,
        loadPageOverrides: vi.fn().mockResolvedValue(folderContext),
      }),
    );
    await awaitHost();
    await openCreateDialog();

    fireEvent.change(screen.getByTestId("assembly-create-from-page-name"), {
      target: { value: "FromPageTpl" },
    });
    fireEvent.click(screen.getByTestId("assembly-create-from-page-confirm"));

    await waitFor(() => {
      expect(
        screen
          .getByTestId("assembly-page-template-switch-notice")
          .textContent,
      ).toMatch(/Template FromPageTpl created from this page/);
    });
    expect(createTemplateFromPage).toHaveBeenCalledWith({
      pageId: "42",
      siteId: "Corporate_Investments",
      templateName: "FromPageTpl",
    });
    listPageTemplateSitesMock.mockResolvedValue([]);
  });

  it("clears transferred head fields in a later save when the post-create refresh fails (#9802 Erlang BLOCK)", async () => {
    const headFields = [
      { name: "displaytitle", value: "Welcome" },
      { name: "templateid", value: "7" },
      { name: "additional_head_content", value: "<meta x>" },
      { name: "code_insert_after_body_start", value: "after-start" },
      { name: "code_insert_before_body_close", value: "before-close" },
      { name: "page_description", value: "page desc" },
    ];
    let loadCount = 0;
    const loadFields = vi.fn(async (id: string) => {
      loadCount += 1;
      if (loadCount > 1) {
        throw new Error("fields boom");
      }
      return { ...pageFields, contentId: id, fields: headFields };
    });
    const saveFields = vi.fn(
      async (_id: string, payload: ItemEditorFields) => ({
        ...payload,
        revision: 4,
      }),
    );
    const createTemplateFromPage = vi
      .fn()
      .mockResolvedValue({ id: "99", name: "FromPageTpl" });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ createTemplateFromPage, loadFields, saveFields }),
    );
    await awaitHost();
    await openCreateDialog();
    fireEvent.change(screen.getByTestId("assembly-create-from-page-name"), {
      target: { value: "FromPageTpl" },
    });
    fireEvent.click(screen.getByTestId("assembly-create-from-page-confirm"));
    await waitFor(() => {
      expect(
        screen
          .getByTestId("assembly-page-template-switch-notice")
          .textContent,
      ).toMatch(/could not be refreshed/);
    });
    expect(screen.queryByTestId("assembly-create-from-page-dialog")).toBeNull();

    // A later Content save submits the (locally patched) owner
    // payload: templateid must be the created template and every
    // head field the server transferred + cleared must submit
    // empty, never resurrecting the transferred content.
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-overlay-field-displaytitle"),
      ).toBeTruthy();
    });
    // Let the first paint snapshot the field baseline before the edit (#9820).
    await flushAsync();
    fireEvent.change(screen.getByTestId("assembly-overlay-field-displaytitle"), {
      target: { value: "Changed title" },
    });
    fireEvent.click(screen.getByTestId("assembly-field-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalledTimes(1);
    });
    const savedPayload = saveFields.mock.calls[0]?.[1] as ItemEditorFields;
    const byName = new Map(
      savedPayload.fields.map((field) => [field.name, field.value]),
    );
    expect(byName.get("templateid")).toBe("99");
    expect(byName.get("additional_head_content")).toBe("");
    expect(byName.get("code_insert_after_body_start")).toBe("");
    expect(byName.get("code_insert_before_body_close")).toBe("");
    expect(byName.get("page_description")).toBe("");
    expect(byName.get("displaytitle")).toBe("Changed title");
  });

  it("validates the name client-side and never calls the seam for invalid input", async () => {
    const createTemplateFromPage = vi
      .fn()
      .mockResolvedValue({ id: "99", name: "FromPageTpl" });
    renderHost("?contentId=42&templateId=7", baseProps({ createTemplateFromPage }));
    await awaitHost();
    await openCreateDialog();

    fireEvent.click(screen.getByTestId("assembly-create-from-page-confirm"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-create-from-page-error").textContent,
      ).toMatch(/Name is required/);
    });

    fireEvent.change(screen.getByTestId("assembly-create-from-page-name"), {
      target: { value: "bad name" },
    });
    fireEvent.click(screen.getByTestId("assembly-create-from-page-confirm"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-create-from-page-error").textContent,
      ).toMatch(/cannot contain spaces/);
    });

    fireEvent.change(screen.getByTestId("assembly-create-from-page-name"), {
      target: { value: "9bad" },
    });
    fireEvent.click(screen.getByTestId("assembly-create-from-page-confirm"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-create-from-page-error").textContent,
      ).toMatch(/must start with a letter/);
    });
    expect(createTemplateFromPage).not.toHaveBeenCalled();
  });

  it("keeps the dialog open with the server reason on duplicate-name rejection", async () => {
    const createTemplateFromPage = vi
      .fn()
      .mockRejectedValue(
        new Error("A template named 'FromPageTpl' already exists for this site."),
      );
    renderHost("?contentId=42&templateId=7", baseProps({ createTemplateFromPage }));
    await awaitHost();
    await openCreateDialog();

    fireEvent.change(screen.getByTestId("assembly-create-from-page-name"), {
      target: { value: "FromPageTpl" },
    });
    fireEvent.click(screen.getByTestId("assembly-create-from-page-confirm"));

    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-create-from-page-error").textContent,
      ).toMatch(/already exists for this site/);
    });
    expect(createTemplateFromPage).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("assembly-create-from-page-dialog")).toBeTruthy();
    expect(
      screen.queryByTestId("assembly-open-created-template"),
    ).toBeNull();
  });

  it("refuses to open while the session is dirty", async () => {
    const createTemplateFromPage = vi
      .fn()
      .mockResolvedValue({ id: "99", name: "FromPageTpl" });
    renderHost("?contentId=42&templateId=7", baseProps({ createTemplateFromPage }));
    await awaitHost();

    fireEvent.click(screen.getByTestId("assembly-mode-tab-layout"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-page-regions")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-region-widget-move-up-Main-1"));
    await flushAsync();

    fireEvent.click(screen.getByTestId("assembly-create-template-from-page"));
    await waitFor(() => {
      expect(
        screen
          .getByTestId("assembly-page-template-switch-notice")
          .textContent,
      ).toMatch(/before creating a template from this page/);
    });
    expect(screen.queryByTestId("assembly-create-from-page-dialog")).toBeNull();
    expect(createTemplateFromPage).not.toHaveBeenCalled();
  });

  it("cancel writes nothing", async () => {
    const createTemplateFromPage = vi
      .fn()
      .mockResolvedValue({ id: "99", name: "FromPageTpl" });
    renderHost("?contentId=42&templateId=7", baseProps({ createTemplateFromPage }));
    await awaitHost();
    await openCreateDialog();

    fireEvent.change(screen.getByTestId("assembly-create-from-page-name"), {
      target: { value: "FromPageTpl" },
    });
    fireEvent.click(screen.getByTestId("assembly-create-from-page-cancel"));
    await flushAsync();

    expect(createTemplateFromPage).not.toHaveBeenCalled();
    expect(screen.queryByTestId("assembly-create-from-page-dialog")).toBeNull();
  });
});
