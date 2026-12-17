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

/**
 * Typed blog REST client for the Architecture SPA (#8396).
 *
 * <p>Read: {@code GET /sitemanage/section/blogs/{siteName}} (blog properties for
 * the site) and {@code GET /sitemanage/section/blogPosts/{id}} (posts in one
 * blog). Update: {@code POST /sitemanage/section/updateBlog}.</p>
 */

import { get, post } from "../client";
import { PATHS } from "../paths";
import { buildUpdateBlogPropertiesBody } from "./sectionMutations";
import type {
  BlogPostWire,
  BlogPostsWire,
  BlogPropertiesWire,
} from "./types";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value != null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function asString(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value === "string") {
    const t = value.trim();
    return t.length > 0 ? t : null;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return null;
}

function asArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object") return [value];
  return [];
}

/** Derive the blog folder path from the landing-page path. */
export function deriveBlogFolderPath(rawPath: string | null): string | null {
  if (!rawPath) return null;
  const raw = rawPath.trim();
  if (!raw) return null;
  const normalized = raw.replace(/\/+$/, "");
  if (!normalized) return null;
  // A trailing slash already marks a folder path (e.g. //Sites/Demo/Blog/).
  if (raw.endsWith("/")) return normalized;
  const slash = normalized.lastIndexOf("/");
  if (slash <= 0) return normalized;
  return normalized.slice(0, slash);
}

/** Strip the rich-text wrapper the page summary field adds on read. */
function cleanBlogDescription(value: string | null): string {
  if (!value) return "";
  const trimmed = value.trim();
  const match = /^<div class="rxbodyfield">([\s\S]*)<\/div>$/i.exec(trimmed);
  return match ? match[1].trim() : trimmed;
}

function normalizeBlogProperties(raw: unknown): BlogPropertiesWire | null {
  const o = asRecord(raw);
  if (!o) return null;
  const id = asString(o.id);
  if (!id) return null;
  const path = asString(o.path) ?? asString(o.folderPath);
  return {
    id,
    pageId: asString(o.pageId),
    title: asString(o.title) ?? asString(o.name) ?? "",
    description: cleanBlogDescription(
      asString(o.description) ?? asString(o.summary),
    ),
    blogPostTemplateId:
      asString(o.blogPostTemplateId) ?? asString(o.templateId) ?? "",
    path,
    folderPath: deriveBlogFolderPath(path),
    lastPublishDate: asString(o.lastPublishDate),
  };
}

/**
 * Parse {@code SiteBlogProperties} list payloads: bare array, root-wrapped
 * array, or a single wrapped object.
 */
export function parseBlogPropertiesList(payload: unknown): BlogPropertiesWire[] {
  if (payload == null) return [];
  let rows: unknown[] = [];
  if (Array.isArray(payload)) {
    rows = payload;
  } else {
    const obj = asRecord(payload);
    if (!obj) return [];
    const keys = [
      "SiteBlogProperties",
      "siteBlogProperties",
      "PSSiteBlogPropertiesList",
      "blogs",
    ];
    let found = false;
    for (const key of keys) {
      if (obj[key] != null) {
        rows = asArray(obj[key]);
        found = true;
        break;
      }
    }
    if (!found) {
      // Single unwrapped blog object.
      rows = [payload];
    }
  }
  const out: BlogPropertiesWire[] = [];
  for (const row of rows) {
    const parsed = normalizeBlogProperties(row);
    if (parsed) out.push(parsed);
  }
  return out;
}

function normalizeBlogPost(raw: unknown): BlogPostWire | null {
  if (raw == null || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const name = asString(o.name);
  const title = asString(o.title) ?? asString(o.resource_link_title) ?? name;
  const path = asString(o.path);
  if (!name && !title && !path && !asString(o.id)) return null;
  return {
    id: asString(o.id),
    name,
    title,
    path,
    summary: asString(o.summary),
    postDate: asString(o.postDate),
    author: asString(o.author),
    status: asString(o.status),
  };
}

/** Parse {@code SiteBlogPosts} payload (root-wrapped or flat). */
export function parseBlogPostsPayload(payload: unknown): BlogPostsWire {
  const obj = asRecord(payload);
  const root =
    asRecord(obj?.SiteBlogPosts) ??
    asRecord(obj?.siteBlogPosts) ??
    asRecord(payload) ??
    {};
  const rawPosts = root.posts ?? root.Posts ?? root.items ?? [];
  const posts: BlogPostWire[] = [];
  for (const row of asArray(rawPosts)) {
    const parsed = normalizeBlogPost(row);
    if (parsed) posts.push(parsed);
  }
  return {
    blogTitle: asString(root.blogTitle) ?? asString(root.title) ?? "",
    blogSectionPath:
      asString(root.blogSectionPath) ?? asString(root.sectionPath) ?? "",
    blogPostTemplateId: asString(root.blogPostTemplateId) ?? "",
    posts,
  };
}

/** Build site blogs URL (exported for tests). */
export function siteBlogsUrl(siteName: string): string {
  return `${PATHS.BLOGS_FOR_SITE}/${encodeURIComponent(siteName.trim())}`;
}

/** Build blog posts URL (exported for tests). */
export function blogPostsUrl(blogId: string): string {
  return `${PATHS.SECTION_BLOG_POSTS}/${encodeURIComponent(blogId.trim())}`;
}

/** Load blog property rows for one site ({@code GET /section/blogs/{site}}). */
export async function loadSiteBlogs(
  siteName: string,
): Promise<BlogPropertiesWire[]> {
  const name = siteName.trim();
  if (!name) {
    throw new Error("Site name is required to load blogs");
  }
  const payload = await get<unknown>(siteBlogsUrl(name));
  return parseBlogPropertiesList(payload);
}

/** Load the post list for one blog section ({@code GET /section/blogPosts/{id}}). */
export async function loadBlogPosts(blogId: string): Promise<BlogPostsWire> {
  const id = blogId.trim();
  if (!id) {
    throw new Error("Blog section id is required to load blog posts");
  }
  const payload = await get<unknown>(blogPostsUrl(id));
  return parseBlogPostsPayload(payload);
}

/** Update blog title, description and post template binding. */
export async function updateBlogProperties(
  props: BlogPropertiesWire,
): Promise<unknown> {
  if (!props.id?.trim()) {
    throw new Error("Blog section id is required to update blog properties");
  }
  if (!props.title?.trim()) {
    throw new Error("Blog title is required to update blog properties");
  }
  const body = buildUpdateBlogPropertiesBody(props);
  return post<unknown>(PATHS.SECTION_UPDATE_BLOG, body);
}

export type { BlogPostWire, BlogPostsWire, BlogPropertiesWire };
