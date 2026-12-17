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

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as client from "../../../../main/ts/api/client";
import { PATHS } from "../../../../main/ts/api/paths";
import {
  blogPostsUrl,
  deriveBlogFolderPath,
  loadBlogPosts,
  loadSiteBlogs,
  parseBlogPostsPayload,
  parseBlogPropertiesList,
  siteBlogsUrl,
  updateBlogProperties,
} from "../../../../main/ts/api/architecture/blogApi";

describe("blogApi (#8396)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("builds encoded blog URLs", () => {
    expect(siteBlogsUrl("Demo Site")).toBe(
      `${PATHS.BLOGS_FOR_SITE}/${encodeURIComponent("Demo Site")}`,
    );
    expect(blogPostsUrl("guid/1")).toBe(
      `${PATHS.SECTION_BLOG_POSTS}/${encodeURIComponent("guid/1")}`,
    );
  });

  it("derives the blog folder path from the landing page path", () => {
    expect(deriveBlogFolderPath("/Sites/Demo/Blog/index.html")).toBe(
      "/Sites/Demo/Blog",
    );
    expect(deriveBlogFolderPath("//Sites/Demo/Blog/")).toBe(
      "//Sites/Demo/Blog",
    );
    expect(deriveBlogFolderPath(null)).toBeNull();
  });

  it("parses root-wrapped, single, and bare array blog property lists", () => {
    const row = {
      id: "blog-1",
      pageId: "page-1",
      title: "News blog",
      description: "News desc",
      blogPostTemplateId: "tpl-post",
      path: "/Sites/Demo/Blog/index.html",
    };
    const expected = {
      id: "blog-1",
      pageId: "page-1",
      title: "News blog",
      description: "News desc",
      blogPostTemplateId: "tpl-post",
      path: "/Sites/Demo/Blog/index.html",
      folderPath: "/Sites/Demo/Blog",
      lastPublishDate: null,
    };
    expect(parseBlogPropertiesList([row])).toEqual([expected]);
    expect(parseBlogPropertiesList({ SiteBlogProperties: [row] })).toEqual([
      expected,
    ]);
    expect(parseBlogPropertiesList({ SiteBlogProperties: row })).toEqual([
      expected,
    ]);
    expect(parseBlogPropertiesList(row)).toEqual([expected]);
    expect(parseBlogPropertiesList([{ title: "No id" }])).toEqual([]);
    expect(parseBlogPropertiesList(null)).toEqual([]);
    // Page summary rich-text wrapper is stripped for the dialog textarea.
    const wrapped = parseBlogPropertiesList([
      {
        ...row,
        description: '<div class="rxbodyfield">Wrapped description</div>',
      },
    ]);
    expect(wrapped[0].description).toBe("Wrapped description");
  });

  it("parses blog post list payloads", () => {
    const payload = {
      SiteBlogPosts: {
        blogTitle: "News blog",
        blogSectionPath: "//Sites/Demo/Blog",
        blogPostTemplateId: "tpl-post",
        posts: [
          {
            id: "10-1",
            name: "hello.html",
            path: "/Sites/Demo/Blog/hello.html",
            summary: "Hello",
            postDate: "2026-12-17",
            author: "Admin",
          },
        ],
      },
    };
    const parsed = parseBlogPostsPayload(payload);
    expect(parsed.blogTitle).toBe("News blog");
    expect(parsed.blogSectionPath).toBe("//Sites/Demo/Blog");
    expect(parsed.blogPostTemplateId).toBe("tpl-post");
    expect(parsed.posts).toHaveLength(1);
    expect(parsed.posts[0]).toMatchObject({
      id: "10-1",
      name: "hello.html",
      title: "hello.html",
      path: "/Sites/Demo/Blog/hello.html",
      postDate: "2026-12-17",
    });
    const flat = parseBlogPostsPayload({
      blogTitle: "Flat",
      posts: [{ name: "p.html", title: "Post title" }],
    });
    expect(flat.blogTitle).toBe("Flat");
    expect(flat.posts[0].title).toBe("Post title");
  });

  it("loads site blogs and blog posts over GET", async () => {
    const getSpy = vi
      .spyOn(client, "get")
      .mockResolvedValueOnce({
        SiteBlogProperties: [
          { id: "b1", title: "Blog", blogPostTemplateId: "tpl-post" },
        ],
      })
      .mockResolvedValueOnce({
        SiteBlogPosts: { blogTitle: "Blog", posts: [] },
      });
    const blogs = await loadSiteBlogs("Demo");
    expect(blogs[0].id).toBe("b1");
    expect(blogs[0].blogPostTemplateId).toBe("tpl-post");
    const posts = await loadBlogPosts("b1");
    expect(posts.posts).toEqual([]);
    expect(getSpy).toHaveBeenNthCalledWith(1, siteBlogsUrl("Demo"));
    expect(getSpy).toHaveBeenNthCalledWith(2, blogPostsUrl("b1"));
  });

  it("updates blog properties with a SiteBlogProperties body", async () => {
    const postSpy = vi.spyOn(client, "post").mockResolvedValue({});
    await updateBlogProperties({
      id: " b1 ",
      title: " Blog ",
      description: " Desc ",
      blogPostTemplateId: " tpl-post ",
    });
    expect(postSpy).toHaveBeenCalledWith(PATHS.SECTION_UPDATE_BLOG, {
      SiteBlogProperties: {
        id: "b1",
        title: "Blog",
        description: "Desc",
        blogPostTemplateId: "tpl-post",
      },
    });
  });

  it("rejects blank site/blog ids before calling the server", async () => {
    await expect(loadSiteBlogs(" ")).rejects.toThrow(/Site name/i);
    await expect(loadBlogPosts(" ")).rejects.toThrow(/Blog section id/i);
    await expect(
      updateBlogProperties({
        id: "",
        title: "Blog",
        description: "",
        blogPostTemplateId: "tpl-post",
      }),
    ).rejects.toThrow(/Blog section id/i);
  });
});
