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

import { fetchBlogEligibilityCatalog } from "../api/home/homeApi";
import type { BlogTemplateEligibility } from "../api/home/types";
import { DESIGN_MSG } from "./messages";

/**
 * Blog template eligibility for the Design library (issue #8343, gaps
 * G-02/G-03/G-04). A template is blog-list eligible when it contains the Blog
 * List widget ({@code percBlogIndexPage}) and blog-post eligible when it
 * contains the Blog Post widget ({@code percBlogPost}) — the same contract
 * Home Create Blog uses in {@code BlogsWidget}. {@code null} means eligibility
 * is unknown (template not loaded yet, or the load failed); unknown rows are
 * shown unbadged and excluded from the blog-specific filters.
 */
export interface BlogEligibility {
  blogList: boolean | null;
  blogPost: boolean | null;
}

export type BlogEligibilityFilter = "all" | "blog-list" | "blog-post";

/** Index eligibility catalog rows by template name (catalog names are unique). */
export function eligibilityByTemplateName(
  rows: readonly BlogTemplateEligibility[],
): Record<string, BlogEligibility> {
  const byName: Record<string, BlogEligibility> = {};
  for (const row of rows) {
    if (row.templateName) {
      byName[row.templateName] = { blogList: row.blogList, blogPost: row.blogPost };
    }
  }
  return byName;
}

/**
 * Names present in the eligibility catalog but absent from the panel's
 * assembly-template list (issue #8412).
 *
 * <p>The catalog is keyed by pagemanagement (site) template name, while
 * {@code TemplateLibraryPanel} lists modern assembly templates
 * ({@code GET /services/templates}) — two disjoint catalogs. Provisioned
 * blog base templates ({@code BlogIndexBase} / {@code BlogPostBase}) are
 * pagemanagement site templates, so they never appear as panel rows on
 * their own and the name-keyed badge join can never match them. The panel
 * surfaces these missing names as synthesized rows (badged, no assembly
 * editor actions) so provisioning results are visible and filterable.
 * Comparison is case-insensitive, matching the server-side unique-name
 * rule for templates.
 */
export function missingCatalogTemplateNames(
  templateNames: readonly (string | undefined)[],
  catalog: Record<string, BlogEligibility>,
): string[] {
  const present = new Set<string>();
  for (const name of templateNames) {
    if (name) {
      present.add(name.toLowerCase());
    }
  }
  return Object.keys(catalog).filter((name) => !present.has(name.toLowerCase()));
}

/**
 * Append synthesized rows for catalog templates missing from {@code items}
 * (issue #8412; see {@link missingCatalogTemplateNames}). Synthesized rows
 * carry only name/label — callers render them display-only (no assembly
 * editor actions). Returns the merged rows plus the synthesized names so
 * the caller can suppress per-row actions for them.
 */
export function withCatalogTemplates<T extends { templateName?: string }>(
  items: readonly T[],
  catalog: Record<string, BlogEligibility>,
): { rows: T[]; synthesizedNames: ReadonlySet<string> } {
  const synthesizedNames = new Set(
    missingCatalogTemplateNames(
      items.map((t) => t.templateName),
      catalog,
    ),
  );
  if (synthesizedNames.size === 0) {
    return { rows: [...items], synthesizedNames };
  }
  const extra = [...synthesizedNames].map(
    (name) =>
      ({
        templateName: name,
        templateLabel: name,
      }) as unknown as T,
  );
  return { rows: [...items, ...extra], synthesizedNames };
}

/** True when the row passes the blog eligibility filter. Unknown never matches a specific filter. */
export function matchesBlogFilter(
  eligibility: BlogEligibility | undefined,
  filter: BlogEligibilityFilter,
): boolean {
  if (filter === "all") {
    return true;
  }
  if (!eligibility) {
    return false;
  }
  return filter === "blog-list" ? eligibility.blogList === true : eligibility.blogPost === true;
}

/**
 * Default catalog loader wired by {@code DesignShell}: one sitemanage call
 * returns Blog List / Blog Post presence for every user template (computed
 * server-side via {@code PSTemplate#hasWidget}), indexed by template name.
 *
 * <p>Do NOT classify rows client-side via pagemanagement template loads:
 * the assembly catalog's numeric ids are not pagemanagement content ids, so
 * {@code load(id)} returns null and logs a mapped ERROR per row (observed
 * live on #8343: ~247 ERRORs for one Design panel render, by name and by
 * numeric id alike). Load failures resolve to an empty catalog (all rows
 * unknown) instead of breaking the library list.
 */
export async function loadBlogEligibilityByName(): Promise<
  Record<string, BlogEligibility>
> {
  try {
    return eligibilityByTemplateName(await fetchBlogEligibilityCatalog());
  } catch {
    return {};
  }
}

export const DEFAULT_BLOG_INDEX_TEMPLATE_NAME = "BlogIndexBase";
export const DEFAULT_BLOG_POST_TEMPLATE_NAME = "BlogPostBase";

/**
 * Must stay identical to {@code TemplateAdaptor.validateCreateName} Java regex
 * {@code [A-Za-z][A-Za-z0-9._-]*} (backend is the source of truth; same rule
 * as {@code templateCreate.ts}).
 */
const NAME_RE = /^[A-Za-z][A-Za-z0-9._-]*$/;

export interface BlogBaseProvisionInput {
  siteId: string;
  indexSourceTemplateId: string;
  postSourceTemplateId: string;
  indexTemplateName: string;
  postTemplateName: string;
}

/** Validate the provisioning dialog fields; returns an operator message or {@code null} when OK. */
export function validateBlogBaseInput(input: BlogBaseProvisionInput): string | null {
  if (!input.siteId.trim()) {
    return DESIGN_MSG.TPL_BLOG_BASE_SITE_REQUIRED;
  }
  if (!input.indexSourceTemplateId.trim() || !input.postSourceTemplateId.trim()) {
    return DESIGN_MSG.TPL_BLOG_BASE_SOURCE_REQUIRED;
  }
  for (const name of [input.indexTemplateName, input.postTemplateName]) {
    const trimmed = name.trim();
    if (!trimmed || /\s/.test(trimmed) || !NAME_RE.test(trimmed)) {
      return DESIGN_MSG.TPL_BLOG_BASE_NAME_REQUIRED;
    }
  }
  return null;
}

/** Query param that opens the blog base provisioning dialog from a deep link (BlogsWidget CTA). */
export const BLOG_BASE_QUERY_PARAM = "blogBase";

/** True when the current search string carries {@code ?blogBase=1}. */
export function isBlogBaseOpenRequest(search: string): boolean {
  return new URLSearchParams(search.startsWith("?") ? search.slice(1) : search).get(
    BLOG_BASE_QUERY_PARAM,
  ) === "1";
}
