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

import { describe, expect, it, vi } from "vitest";
import * as homeApi from "../../../main/ts/api/home/homeApi";

vi.mock("../../../main/ts/api/home/homeApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../main/ts/api/home/homeApi")>();
  return { ...actual, fetchBlogEligibilityCatalog: vi.fn() };
});

import {
  eligibilityByTemplateName,
  isBlogBaseOpenRequest,
  loadBlogEligibilityByName,
  matchesBlogFilter,
  missingCatalogTemplateNames,
  withCatalogTemplates,
  validateBlogBaseInput,
  DEFAULT_BLOG_INDEX_TEMPLATE_NAME,
  DEFAULT_BLOG_POST_TEMPLATE_NAME,
} from "../../../main/ts/design/blogTemplates";
import { DESIGN_MSG } from "../../../main/ts/design/messages";

describe("blogTemplates (#8343)", () => {
  it("indexes eligibility catalog rows by template name", () => {
    expect(
      eligibilityByTemplateName([
        { templateName: "blog.index", blogList: true, blogPost: false },
        { templateName: "blog.post", blogList: false, blogPost: true },
        { templateName: "", blogList: true, blogPost: true },
      ]),
    ).toEqual({
      "blog.index": { blogList: true, blogPost: false },
      "blog.post": { blogList: false, blogPost: true },
    });
  });

  it("loads the catalog via the sitemanage endpoint and tolerates failure", async () => {
    const fetchCatalog = vi.mocked(homeApi.fetchBlogEligibilityCatalog);
    fetchCatalog.mockReset();
    fetchCatalog.mockResolvedValue([
      { templateName: "blog.index", blogList: true, blogPost: false },
    ]);
    await expect(loadBlogEligibilityByName()).resolves.toEqual({
      "blog.index": { blogList: true, blogPost: false },
    });

    fetchCatalog.mockRejectedValue(new Error("down"));
    await expect(loadBlogEligibilityByName()).resolves.toEqual({});
  });

  it("matches filters; unknown eligibility only passes 'all'", () => {
    const listOnly = { blogList: true, blogPost: false };
    expect(matchesBlogFilter(listOnly, "all")).toBe(true);
    expect(matchesBlogFilter(listOnly, "blog-list")).toBe(true);
    expect(matchesBlogFilter(listOnly, "blog-post")).toBe(false);
    expect(matchesBlogFilter(undefined, "all")).toBe(true);
    expect(matchesBlogFilter(undefined, "blog-list")).toBe(false);
    expect(matchesBlogFilter({ blogList: null, blogPost: null }, "blog-post")).toBe(false);
  });

  it("finds catalog names missing from the assembly list (#8412)", () => {
    const catalog = {
      BlogIndexBase: { blogList: true, blogPost: false },
      BlogPostBase: { blogList: false, blogPost: true },
      "plain.page": { blogList: false, blogPost: false },
    };
    // Provisioned pagemanagement templates are absent from the assembly list.
    expect(missingCatalogTemplateNames(["plain.page", undefined], catalog)).toEqual([
      "BlogIndexBase",
      "BlogPostBase",
    ]);
    // Case-insensitive presence match avoids duplicate synthesized rows.
    expect(
      missingCatalogTemplateNames(["PLAIN.PAGE", "blogindexbase"], catalog),
    ).toEqual(["BlogPostBase"]);
    expect(missingCatalogTemplateNames([], {})).toEqual([]);
  });

  it("appends synthesized rows for catalog-only templates (#8412)", () => {
    const items = [{ templateName: "plain.page", templateLabel: "Plain" }];
    const catalog = {
      BlogIndexBase: { blogList: true, blogPost: false },
      "plain.page": { blogList: false, blogPost: false },
    };
    const merged = withCatalogTemplates(items, catalog);
    expect(merged.rows).toEqual([
      { templateName: "plain.page", templateLabel: "Plain" },
      { templateName: "BlogIndexBase", templateLabel: "BlogIndexBase" },
    ]);
    expect([...merged.synthesizedNames]).toEqual(["BlogIndexBase"]);
    // No catalog-only names: rows pass through unchanged, empty synthesized set.
    const plain = withCatalogTemplates(items, {
      "plain.page": { blogList: false, blogPost: false },
    });
    expect(plain.rows).toEqual(items);
    expect(plain.synthesizedNames.size).toBe(0);
  });

  it("validates provisioning input with operator messages", () => {
    const ok = {
      siteId: "Demo",
      indexSourceTemplateId: "src-1",
      postSourceTemplateId: "src-2",
      indexTemplateName: DEFAULT_BLOG_INDEX_TEMPLATE_NAME,
      postTemplateName: DEFAULT_BLOG_POST_TEMPLATE_NAME,
    };
    expect(validateBlogBaseInput(ok)).toBeNull();
    expect(validateBlogBaseInput({ ...ok, siteId: " " })).toBe(
      DESIGN_MSG.TPL_BLOG_BASE_SITE_REQUIRED,
    );
    expect(validateBlogBaseInput({ ...ok, postSourceTemplateId: "" })).toBe(
      DESIGN_MSG.TPL_BLOG_BASE_SOURCE_REQUIRED,
    );
    expect(validateBlogBaseInput({ ...ok, indexTemplateName: "has space" })).toBe(
      DESIGN_MSG.TPL_BLOG_BASE_NAME_REQUIRED,
    );
    expect(validateBlogBaseInput({ ...ok, postTemplateName: "1bad" })).toBe(
      DESIGN_MSG.TPL_BLOG_BASE_NAME_REQUIRED,
    );
  });

  it("recognizes the BlogsWidget deep-link query", () => {
    expect(isBlogBaseOpenRequest("?blogBase=1")).toBe(true);
    expect(isBlogBaseOpenRequest("blogBase=1&x=2")).toBe(true);
    expect(isBlogBaseOpenRequest("?blogBase=0")).toBe(false);
    expect(isBlogBaseOpenRequest("")).toBe(false);
  });
});
