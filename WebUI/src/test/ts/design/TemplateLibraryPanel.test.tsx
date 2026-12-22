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

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionRedirectError } from "../../../main/ts/api/client";
import * as assemblyApi from "../../../main/ts/api/developer/assemblyApi";
import * as homeApi from "../../../main/ts/api/home/homeApi";
import {
  TemplateLibraryPanel,
  templateSelectionKey,
} from "../../../main/ts/design/TemplateLibraryPanel";
import { DESIGN_MSG } from "../../../main/ts/design/messages";

vi.mock("../../../main/ts/api/developer/assemblyApi", () => ({
  listTemplates: vi.fn(),
  getTemplateDetail: vi.fn(),
  updateTemplateDetail: vi.fn(),
  createTemplate: vi.fn(),
  deleteTemplate: vi.fn(),
  getSlotDetail: vi.fn(),
  updateSlotDetail: vi.fn(),
  lockTemplate: vi.fn().mockResolvedValue({ locker: "Admin" }),
  unlockTemplate: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../../../main/ts/api/home/homeApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../main/ts/api/home/homeApi")>();
  return {
    ...actual,
    fetchSites: vi.fn(),
    fetchTemplatesForSite: vi.fn(),
    fetchReadonlyTemplateSummaries: vi.fn(),
    fetchBlogListTemplates: vi.fn(),
    fetchBlogPostTemplates: vi.fn(),
    provisionBlogBaseTemplates: vi.fn(),
  };
});

const provisionBlogBaseTemplates = homeApi.provisionBlogBaseTemplates as ReturnType<
  typeof vi.fn
>;

const listTemplates = assemblyApi.listTemplates as ReturnType<typeof vi.fn>;
const createTemplate = assemblyApi.createTemplate as ReturnType<typeof vi.fn>;
const deleteTemplate = assemblyApi.deleteTemplate as ReturnType<typeof vi.fn>;
const getTemplateDetail = assemblyApi.getTemplateDetail as ReturnType<
  typeof vi.fn
>;
const getSlotDetail = assemblyApi.getSlotDetail as ReturnType<typeof vi.fn>;

describe("templateSelectionKey", () => {
  it("prefers name then id", () => {
    expect(
      templateSelectionKey({ templateName: "a", templateId: 1 }),
    ).toBe("a");
    expect(templateSelectionKey({ templateId: 9 })).toBe("9");
    expect(templateSelectionKey({})).toBeNull();
  });
});

describe("TemplateLibraryPanel (#2808)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    listTemplates.mockReset();
    createTemplate.mockReset();
    deleteTemplate.mockReset();
    getTemplateDetail.mockReset();
    getSlotDetail.mockReset();
    getSlotDetail.mockResolvedValue({
      name: "main",
      slotLayout: { schemaVersion: 1 },
      slotStyles: { schemaVersion: 1 },
    });
    vi.mocked(homeApi.fetchSites).mockReset().mockResolvedValue([{ name: "Demo" }]);
    vi.mocked(homeApi.fetchTemplatesForSite)
      .mockReset()
      .mockResolvedValue([{ id: "src-1", name: "Layout" }]);
    vi.mocked(homeApi.fetchReadonlyTemplateSummaries).mockReset().mockResolvedValue([]);
    vi.mocked(homeApi.fetchBlogListTemplates).mockReset().mockResolvedValue([]);
    vi.mocked(homeApi.fetchBlogPostTemplates).mockReset().mockResolvedValue([]);
    provisionBlogBaseTemplates.mockReset();
  });

  it("badges blog-eligible templates and filters by eligibility (#8343)", async () => {
    listTemplates.mockResolvedValue([
      {
        templateId: 1,
        templateName: "blog.index",
        templateLabel: "BlogIndex",
        templateDescription: "index",
      },
      {
        templateId: 2,
        templateName: "plain.page",
        templateLabel: "Plain",
        templateDescription: "page",
      },
    ]);
    const eligibilityCatalogLoader = vi.fn(async () => ({
      "blog.index": { blogList: true, blogPost: false },
      "plain.page": { blogList: false, blogPost: false },
    }));
    render(
      <TemplateLibraryPanel eligibilityCatalogLoader={eligibilityCatalogLoader} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-blog-badge-list-0")).toBeTruthy();
    });
    expect(screen.getByTestId("design-tpl-blog-1").textContent).not.toContain(
      "Blog List",
    );

    fireEvent.change(screen.getByTestId("design-tpl-blog-filter"), {
      target: { value: "blog-post" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-blog-filter-empty")).toBeTruthy();
    });

    fireEvent.change(screen.getByTestId("design-tpl-blog-filter"), {
      target: { value: "blog-list" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-table").textContent).toContain(
        "blog.index",
      );
      expect(screen.getByTestId("design-tpl-table").textContent).not.toContain(
        "plain.page",
      );
    });
  });

  it("surfaces catalog-only blog templates with badges, no editor actions (#8412)", async () => {
    // Provisioned BlogIndexBase/BlogPostBase are pagemanagement templates:
    // they are in the eligibility catalog but NOT in the assembly list.
    listTemplates.mockResolvedValue([
      {
        templateId: 2,
        templateName: "plain.page",
        templateLabel: "Plain",
        templateDescription: "page",
      },
    ]);
    const eligibilityCatalogLoader = vi.fn(async () => ({
      BlogIndexBase: { blogList: true, blogPost: false },
      BlogPostBase: { blogList: false, blogPost: true },
      "plain.page": { blogList: false, blogPost: false },
    }));
    render(
      <TemplateLibraryPanel eligibilityCatalogLoader={eligibilityCatalogLoader} />,
    );
    // Sorted rows: BlogIndexBase (synthesized), BlogPostBase (synthesized), Plain.
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-blog-badge-list-0")).toBeTruthy();
      expect(screen.getByTestId("design-tpl-blog-badge-post-1")).toBeTruthy();
    });
    const tableText = screen.getByTestId("design-tpl-table").textContent || "";
    expect(tableText).toContain("BlogIndexBase");
    expect(tableText).toContain("BlogPostBase");
    // Synthesized rows are display-only: no assembly open/delete actions.
    expect(screen.queryByTestId("design-tpl-open-0")).toBeNull();
    expect(screen.queryByTestId("design-tpl-delete-0")).toBeNull();
    expect(screen.queryByTestId("design-tpl-open-1")).toBeNull();
    expect(screen.queryByTestId("design-tpl-delete-1")).toBeNull();
    // The assembly row keeps its actions.
    expect(screen.getByTestId("design-tpl-open-2")).toBeTruthy();
    expect(screen.getByTestId("design-tpl-delete-2")).toBeTruthy();

    fireEvent.change(screen.getByTestId("design-tpl-blog-filter"), {
      target: { value: "blog-list" },
    });
    await waitFor(() => {
      const filtered = screen.getByTestId("design-tpl-table").textContent || "";
      expect(filtered).toContain("BlogIndexBase");
      expect(filtered).not.toContain("BlogPostBase");
      expect(filtered).not.toContain("plain.page");
      expect(screen.getByTestId("design-tpl-blog-badge-list-0")).toBeTruthy();
    });
  });

  it("synthesized rows expose Open in Page Templates jump (#8540)", async () => {
    listTemplates.mockResolvedValue([
      {
        templateId: 2,
        templateName: "plain.page",
        templateLabel: "Plain",
        templateDescription: "page",
      },
    ]);
    const eligibilityCatalogLoader = vi.fn(async () => ({
      BlogIndexBase: { blogList: true, blogPost: false },
    }));
    const onOpenPageTemplates = vi.fn();
    render(
      <TemplateLibraryPanel
        eligibilityCatalogLoader={eligibilityCatalogLoader}
        onOpenPageTemplates={onOpenPageTemplates}
      />,
    );
    // Sorted rows: BlogIndexBase (synthesized) first, Plain second.
    await waitFor(() => {
      expect(
        screen.getByTestId("design-tpl-open-page-templates-0"),
      ).toBeTruthy();
    });
    // Assembly rows do not get the jump action.
    expect(screen.queryByTestId("design-tpl-open-page-templates-1")).toBeNull();
    fireEvent.click(screen.getByTestId("design-tpl-open-page-templates-0"));
    expect(onOpenPageTemplates).toHaveBeenCalledWith("BlogIndexBase");
  });

  it("provisions blog base templates from the guided dialog (#8343)", async () => {
    listTemplates
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          templateId: 201,
          templateName: "BlogIndexBase",
          templateLabel: "BlogIndexBase",
        },
      ]);
    provisionBlogBaseTemplates.mockResolvedValue([
      { id: "201", name: "BlogIndexBase" },
      { id: "202", name: "BlogPostBase" },
    ]);
    render(<TemplateLibraryPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-blog-base")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-tpl-blog-base"));
    await waitFor(() => {
      expect(screen.getByTestId("design-blog-base-dialog")).toBeTruthy();
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-blog-base-index-source") as HTMLSelectElement)
          .value,
      ).toBe("src-1");
    });
    fireEvent.click(screen.getByTestId("design-blog-base-submit"));
    await waitFor(() => {
      expect(provisionBlogBaseTemplates).toHaveBeenCalledWith(
        expect.objectContaining({
          siteId: "Demo",
          indexSourceTemplateId: "src-1",
          postSourceTemplateId: "src-1",
          indexTemplateName: "BlogIndexBase",
          postTemplateName: "BlogPostBase",
        }),
      );
    });
    await waitFor(() => {
      expect(screen.queryByTestId("design-blog-base-dialog")).toBeNull();
      expect(screen.getByTestId("design-tpl-blog-base-success").textContent).toContain(
        "BlogIndexBase",
      );
    });
  });

  it("lists templates on success", async () => {
    listTemplates.mockResolvedValue([
      {
        templateId: 42,
        templateName: "perc.page",
        templateLabel: "Page",
        templateDescription: "Page template",
      },
    ]);
    render(<TemplateLibraryPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-table")).toBeTruthy();
    });
    expect(screen.getByTestId("design-tpl-table").textContent).toContain("Page");
    expect(screen.getByTestId("design-tpl-table").textContent).toContain(
      "perc.page",
    );
  });

  it("shows empty state when API returns no templates", async () => {
    listTemplates.mockResolvedValue([]);
    render(<TemplateLibraryPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-empty")).toBeTruthy();
    });
  });

  it("shows session-redirect message on SessionRedirectError", async () => {
    listTemplates.mockRejectedValue(new SessionRedirectError());
    render(<TemplateLibraryPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-error")).toBeTruthy();
    });
    expect(screen.getByTestId("design-tpl-error").textContent).toBe(
      DESIGN_MSG.SESSION_REDIRECT,
    );
    expect(screen.queryByTestId("design-tpl-empty")).toBeNull();
  });

  it("shows ApiError status", async () => {
    listTemplates.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    render(<TemplateLibraryPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-error")).toBeTruthy();
    });
    expect(screen.getByTestId("design-tpl-error").textContent).toBe(
      `${DESIGN_MSG.TPL_ERROR} (500)`,
    );
  });

  it("opens source + JEXL editor when a row is opened", async () => {
    listTemplates.mockResolvedValue([
      {
        templateId: 7,
        templateName: "site.base",
        templateLabel: "Base",
        templateDescription: "Base template",
      },
    ]);
    getTemplateDetail.mockResolvedValue({
      templateId: 7,
      name: "site.base",
      label: "Base",
      description: "Base template",
      assembler: "Java/global/percussion/assembly/velocityAssembler",
      mimeType: "text/html",
      templateType: "page",
      templateSource: "$sys.template",
      bindings: [{ variable: "x", expression: "1" }],
      slots: [{ name: "main" }],
    });
    render(<TemplateLibraryPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-open-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-tpl-open-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-editor")).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-editor-source-edit")).toBeTruthy();
    });
    expect(screen.getByTestId("design-tpl-editor-name").textContent).toContain(
      "site.base",
    );
    expect(
      (screen.getByTestId("design-tpl-assembler-select") as HTMLSelectElement).value,
    ).toContain("velocityAssembler");
    expect(screen.getByTestId("design-tpl-editor-bindings-table")).toBeTruthy();
    // SimpleCatalogTable conversion (#8770): bindings row and its
    // editable order/variable/expression/remove controls are preserved.
    expect(screen.getByTestId("design-tpl-binding-row-0")).toBeTruthy();
    expect(screen.getByTestId("design-tpl-binding-order-0")).toBeTruthy();
    expect(screen.getByTestId("design-tpl-binding-var-0")).toBeTruthy();
    expect(screen.getByTestId("design-tpl-binding-expr-0")).toBeTruthy();
    expect(screen.getByTestId("design-tpl-binding-remove-0")).toBeTruthy();
    fireEvent.click(screen.getByTestId("design-tpl-editor-back"));
    await waitFor(() => {
      expect(screen.queryByTestId("design-tpl-editor")).toBeNull();
      expect(screen.getByTestId("design-tpl-table")).toBeTruthy();
    });
  });

  it("creates a template and refreshes the list", async () => {
    listTemplates
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          templateId: 101,
          templateName: "site.html.snippet",
          templateLabel: "site.html.snippet",
        },
      ]);
    createTemplate.mockResolvedValue({
      name: "site.html.snippet",
      assembler: "Java/global/percussion/assembly/htmlAssembler",
    });
    render(<TemplateLibraryPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-create")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-tpl-create"));
    expect(
      screen.getByTestId("design-tpl-create-dialog").getAttribute("aria-describedby"),
    ).toBe("design-tpl-create-hint");
    fireEvent.change(screen.getByTestId("design-tpl-create-name"), {
      target: { value: "site.html.snippet" },
    });
    fireEvent.click(screen.getByTestId("design-tpl-create-submit"));
    await waitFor(() => {
      expect(createTemplate).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "site.html.snippet",
          assembler: "Java/global/percussion/assembly/htmlAssembler",
        }),
      );
    });
    await waitFor(() => {
      expect(screen.queryByTestId("design-tpl-create-dialog")).toBeNull();
      expect(screen.getByTestId("design-tpl-table").textContent).toContain(
        "site.html.snippet",
      );
    });
  });

  it("shows operator-facing create errors", async () => {
    listTemplates.mockResolvedValue([]);
    createTemplate.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "template name already exists: site.html.snippet" },
    });
    render(<TemplateLibraryPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-create")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-tpl-create"));
    fireEvent.change(screen.getByTestId("design-tpl-create-name"), {
      target: { value: "site.html.snippet" },
    });
    fireEvent.click(screen.getByTestId("design-tpl-create-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-create-error").textContent).toContain(
        "already exists",
      );
    });
  });

  it("deletes a template from the library after confirm", async () => {
    listTemplates
      .mockResolvedValueOnce([
        {
          templateId: 101,
          templateName: "site.html.snippet",
          templateLabel: "HTML snippet",
        },
      ])
      .mockResolvedValueOnce([]);
    deleteTemplate.mockResolvedValue(undefined);
    render(<TemplateLibraryPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-delete-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-tpl-delete-0"));
    expect(screen.getByTestId("design-tpl-delete-dialog")).toBeTruthy();
    expect(screen.getByTestId("design-tpl-delete-confirm").textContent).toContain(
      "HTML snippet",
    );
    fireEvent.click(screen.getByTestId("design-tpl-delete-submit"));
    await waitFor(() => {
      expect(deleteTemplate).toHaveBeenCalledWith("site.html.snippet");
    });
    await waitFor(() => {
      expect(screen.queryByTestId("design-tpl-delete-dialog")).toBeNull();
      expect(screen.getByTestId("design-tpl-empty")).toBeTruthy();
    });
  });

  it("cancel on delete confirm does not call deleteTemplate", async () => {
    listTemplates.mockResolvedValue([
      {
        templateId: 101,
        templateName: "site.html.snippet",
        templateLabel: "HTML snippet",
      },
    ]);
    render(<TemplateLibraryPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-delete-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-tpl-delete-0"));
    fireEvent.click(screen.getByTestId("design-tpl-delete-cancel"));
    expect(deleteTemplate).not.toHaveBeenCalled();
    expect(screen.queryByTestId("design-tpl-delete-dialog")).toBeNull();
    expect(screen.getByTestId("design-tpl-table").textContent).toContain(
      "site.html.snippet",
    );
  });

  it("shows operator-facing delete errors", async () => {
    listTemplates.mockResolvedValue([
      {
        templateId: 101,
        templateName: "site.html.snippet",
        templateLabel: "HTML snippet",
      },
    ]);
    deleteTemplate.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: { message: "in use" },
    });
    render(<TemplateLibraryPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-delete-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-tpl-delete-0"));
    fireEvent.click(screen.getByTestId("design-tpl-delete-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-delete-error").textContent).toContain(
        "in use",
      );
    });
    expect(screen.getByTestId("design-tpl-delete-dialog")).toBeTruthy();
  });
});
