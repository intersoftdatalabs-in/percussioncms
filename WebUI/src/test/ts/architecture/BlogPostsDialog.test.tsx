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
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BlogPostsDialog } from "../../../main/ts/architecture/BlogPostsDialog";
import type {
  BlogPostsWire,
  BlogPropertiesWire,
} from "../../../main/ts/api/architecture/types";

const blog: BlogPropertiesWire = {
  id: "blog-1",
  title: "News blog",
  description: "",
  blogPostTemplateId: "tpl-post",
  path: "/Sites/Demo/Blog/index.html",
  folderPath: "/Sites/Demo/Blog",
};

const postsPayload: BlogPostsWire = {
  blogTitle: "News blog",
  blogSectionPath: "//Sites/Demo/Blog",
  blogPostTemplateId: "tpl-post",
  posts: [
    {
      id: "10-1",
      name: "hello.html",
      title: "Hello world",
      path: "/Sites/Demo/Blog/hello.html",
      postDate: "2026-12-17",
    },
  ],
};

describe("BlogPostsDialog (#8396)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N =
      {
        message: (key: string) => {
          const at = key.indexOf("@");
          return at >= 0 ? key.slice(at + 1) : key;
        },
      };
  });

  afterEach(() => {
    cleanup();
  });

  it("lists existing posts", async () => {
    const loadPosts = vi.fn().mockResolvedValue(postsPayload);
    render(
      <BlogPostsDialog
        open
        blog={blog}
        onCancel={() => undefined}
        loadPosts={loadPosts}
        createPost={vi.fn()}
        openCreated={vi.fn()}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("architecture-blog-posts-list")).toBeTruthy();
    });
    expect(loadPosts).toHaveBeenCalledWith("blog-1");
    expect(
      screen.getByTestId("architecture-blog-post-row-0").textContent,
    ).toContain("Hello world");
  });

  it("shows the empty state when the blog has no posts", async () => {
    const loadPosts = vi
      .fn()
      .mockResolvedValue({ ...postsPayload, posts: [] });
    render(
      <BlogPostsDialog
        open
        blog={blog}
        onCancel={() => undefined}
        loadPosts={loadPosts}
        createPost={vi.fn()}
        openCreated={vi.fn()}
      />,
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("architecture-blog-posts-empty"),
      ).toBeTruthy();
    });
  });

  it("quick-creates a post with the bound template and opens the editor", async () => {
    const loadPosts = vi.fn().mockResolvedValue({ ...postsPayload, posts: [] });
    const createPost = vi.fn().mockResolvedValue({
      path: "/Sites/Demo/Blog/post.html",
      itemId: "20-1",
    });
    const openCreated = vi.fn().mockResolvedValue(true);
    render(
      <BlogPostsDialog
        open
        blog={blog}
        onCancel={() => undefined}
        loadPosts={loadPosts}
        createPost={createPost}
        openCreated={openCreated}
      />,
    );
    await waitFor(() => screen.getByTestId("architecture-blog-posts-empty"));
    fireEvent.change(
      screen.getByTestId("architecture-blog-post-title-input"),
      { target: { value: "Launch Post" } },
    );
    expect(
      (
        screen.getByTestId(
          "architecture-blog-post-filename-input",
        ) as HTMLInputElement
      ).value,
    ).toBe("launch-post.html");
    fireEvent.click(screen.getByTestId("architecture-blog-post-create-submit"));
    await waitFor(() => {
      expect(createPost).toHaveBeenCalledWith({
        name: "launch-post.html",
        title: "Launch Post",
        linkTitle: "Launch Post",
        templateId: "tpl-post",
        folderPath: "/Sites/Demo/Blog",
      });
    });
    expect(openCreated).toHaveBeenCalledWith({
      id: "20-1",
      path: "/Sites/Demo/Blog/post.html",
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("architecture-blog-post-create-notice").textContent,
      ).toContain("launch-post.html");
    });
  });

  it("validates before creating and surfaces create failures", async () => {
    const loadPosts = vi.fn().mockResolvedValue({ ...postsPayload, posts: [] });
    const createPost = vi.fn().mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: { message: "Not authorized" },
    });
    render(
      <BlogPostsDialog
        open
        blog={blog}
        onCancel={() => undefined}
        loadPosts={loadPosts}
        createPost={createPost}
        openCreated={vi.fn()}
      />,
    );
    await waitFor(() => screen.getByTestId("architecture-blog-posts-empty"));
    // Whitespace title passes HTML required but fails our trim validation.
    fireEvent.change(
      screen.getByTestId("architecture-blog-post-title-input"),
      { target: { value: "   " } },
    );
    fireEvent.change(
      screen.getByTestId("architecture-blog-post-filename-input"),
      { target: { value: "post.html" } },
    );
    fireEvent.click(screen.getByTestId("architecture-blog-post-create-submit"));
    expect(createPost).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("architecture-blog-post-create-error").textContent,
    ).toMatch(/title/i);

    fireEvent.change(
      screen.getByTestId("architecture-blog-post-title-input"),
      { target: { value: "Post" } },
    );
    fireEvent.click(screen.getByTestId("architecture-blog-post-create-submit"));
    await waitFor(() => {
      expect(createPost).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("architecture-blog-post-create-error").textContent,
      ).toMatch(/Not authorized|Could not create/i);
    });
  });
});
