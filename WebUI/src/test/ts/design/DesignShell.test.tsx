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
import * as assemblyApi from "../../../main/ts/api/developer/assemblyApi";
import * as layoutApi from "../../../main/ts/api/design/pageTemplateLayoutApi";
import * as homeApi from "../../../main/ts/api/home/homeApi";
import {
  DesignShell,
  normalizeDesignSection,
} from "../../../main/ts/design/DesignShell";
import { DESIGN_MSG } from "../../../main/ts/design/messages";

vi.mock("../../../main/ts/api/design/pageTemplateLayoutApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/design/pageTemplateLayoutApi")>();
  return { ...actual, listPageTemplates: vi.fn() };
});

vi.mock("../../../main/ts/api/developer/assemblyApi", () => ({
  listTemplates: vi.fn(),
  getTemplateDetail: vi.fn(),
  createTemplate: vi.fn(),
  deleteTemplate: vi.fn(),
  updateTemplateDetail: vi.fn(),
  getSlotDetail: vi.fn(),
  updateSlotDetail: vi.fn(),
  lockTemplate: vi.fn().mockResolvedValue({ locker: "Admin" }),
  unlockTemplate: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../../../main/ts/api/home/homeApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../main/ts/api/home/homeApi")>();
  return {
    ...actual,
    fetchSites: vi.fn().mockResolvedValue([{ name: "Demo" }]),
    fetchTemplatesForSite: vi
      .fn()
      .mockResolvedValue([{ id: "src-1", name: "Layout" }]),
    fetchReadonlyTemplateSummaries: vi.fn().mockResolvedValue([]),
    fetchBlogListTemplates: vi.fn().mockResolvedValue([]),
    fetchBlogPostTemplates: vi.fn().mockResolvedValue([]),
    provisionBlogBaseTemplates: vi.fn(),
    fetchBlogEligibilityCatalog: vi.fn().mockResolvedValue([]),
  };
});

const listTemplates = assemblyApi.listTemplates as ReturnType<typeof vi.fn>;
const listPageTemplates = layoutApi.listPageTemplates as ReturnType<typeof vi.fn>;
const fetchSites = homeApi.fetchSites as ReturnType<typeof vi.fn>;
const fetchTemplatesForSite = homeApi.fetchTemplatesForSite as ReturnType<typeof vi.fn>;
const fetchReadonlyTemplateSummaries =
  homeApi.fetchReadonlyTemplateSummaries as ReturnType<typeof vi.fn>;
const fetchBlogListTemplates = homeApi.fetchBlogListTemplates as ReturnType<typeof vi.fn>;
const fetchBlogPostTemplates = homeApi.fetchBlogPostTemplates as ReturnType<typeof vi.fn>;
const provisionBlogBaseTemplates = homeApi.provisionBlogBaseTemplates as ReturnType<typeof vi.fn>;
const fetchBlogEligibilityCatalog =
  homeApi.fetchBlogEligibilityCatalog as ReturnType<typeof vi.fn>;

describe("normalizeDesignSection", () => {
  it("defaults unknown to templates", () => {
    expect(normalizeDesignSection(undefined)).toBe("templates");
    expect(normalizeDesignSection("nope")).toBe("templates");
    expect(normalizeDesignSection("library")).toBe("templates");
    expect(normalizeDesignSection("templates")).toBe("templates");
  });

  it("normalizes page-template section aliases (#8395)", () => {
    expect(normalizeDesignSection("page-templates")).toBe("page-templates");
    expect(normalizeDesignSection("layouts")).toBe("page-templates");
    expect(normalizeDesignSection("page_layout")).toBe("page-templates");
  });
});

describe("DesignShell (#2808)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    listTemplates.mockReset();
    listTemplates.mockResolvedValue([]);
    listPageTemplates.mockReset();
    listPageTemplates.mockResolvedValue([]);
    fetchSites.mockReset();
    fetchSites.mockResolvedValue([{ name: "Demo" }]);
    fetchTemplatesForSite.mockReset();
    fetchTemplatesForSite.mockResolvedValue([{ id: "src-1", name: "Layout" }]);
    fetchReadonlyTemplateSummaries.mockReset();
    fetchReadonlyTemplateSummaries.mockResolvedValue([]);
    fetchBlogListTemplates.mockReset();
    fetchBlogListTemplates.mockResolvedValue([]);
    fetchBlogPostTemplates.mockReset();
    fetchBlogPostTemplates.mockResolvedValue([]);
    provisionBlogBaseTemplates.mockReset();
    fetchBlogEligibilityCatalog.mockReset();
    fetchBlogEligibilityCatalog.mockResolvedValue([]);
  });

  it("renders shell chrome, templates tab, and page templates tab (#8395)", async () => {
    render(<DesignShell embedded />);
    expect(screen.getByTestId("perc-design-shell")).toBeTruthy();
    expect(screen.getByTestId("perc-design-shell").getAttribute("data-embedded")).toBe(
      "true",
    );
    expect(screen.getByTestId("design-shell-title")).toBeTruthy();
    expect(screen.getByRole("tablist").getAttribute("aria-label")).toBe(
      DESIGN_MSG.SHELL_NAV_ARIA,
    );
    expect(screen.getByTestId("tab-design-templates")).toBeTruthy();
    expect(screen.getByTestId("tab-design-page-templates")).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-empty")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("tab-design-page-templates"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-empty")).toBeTruthy();
    });
    expect(listPageTemplates).toHaveBeenCalled();
  });

  it("jump action switches to the Page Templates tab (#8540)", async () => {
    fetchBlogEligibilityCatalog.mockResolvedValue([
      { templateName: "BlogIndexBase", blogList: true, blogPost: false },
    ]);
    render(<DesignShell embedded />);
    await waitFor(() => {
      expect(
        screen.getByTestId("design-tpl-open-page-templates-0"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-tpl-open-page-templates-0"));
    await waitFor(() => {
      expect(
        screen
          .getByTestId("tab-design-page-templates")
          .getAttribute("aria-selected"),
      ).toBe("true");
      expect(screen.getByTestId("panel-design-page-templates")).toBeTruthy();
    });
    await waitFor(() => {
      expect(listPageTemplates).toHaveBeenCalled();
    });
  });

  it("opens the blog base dialog from the BlogsWidget deep link (#8343)", async () => {
    render(<DesignShell embedded initialBlogBaseOpen />);
    await waitFor(() => {
      expect(screen.getByTestId("design-blog-base-dialog")).toBeTruthy();
    });
    await waitFor(() => {
      expect(fetchSites).toHaveBeenCalled();
    });
  });
});
