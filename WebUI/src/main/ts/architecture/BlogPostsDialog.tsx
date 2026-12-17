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
 * Blog posts dialog for Architecture (#8396).
 * Lists the posts in one blog section ({@code GET /section/blogPosts/{id}})
 * and quick-creates a post with the bound blog post template, then hands off
 * to the item editor.
 */

import React, { useEffect, useState } from "react";
import { formatApiError, isSessionRedirectError } from "../api/client";
import {
  createPageAndItem,
  type CreatedPage,
} from "../api/home/homeApi";
import type { CreatePageRequest } from "../api/home/types";
import {
  loadBlogPosts,
  deriveBlogFolderPath,
} from "../api/architecture/blogApi";
import type {
  BlogPostsWire,
  BlogPropertiesWire,
} from "../api/architecture/types";
import { validateBlogPostForm } from "../api/architecture/sectionMutations";
import { catalogColors } from "../developer/catalogStyles";
import {
  openEditorHost,
  type OpenEditorHostInput,
} from "../editor/openEditorHost";
import {
  sanitizeFileNameInput,
  titleToBlogFileName,
} from "../home/create/filenameUtils";
import { ARCH_MSG } from "./messages";
import { useDialogEscape } from "./useDialogEscape";

export interface BlogPostsDialogProps {
  open: boolean;
  blog: BlogPropertiesWire | null;
  onCancel: () => void;
  /** Test seams (default to the live REST / editor helpers). */
  loadPosts?: (blogId: string) => Promise<BlogPostsWire>;
  createPost?: (req: CreatePageRequest) => Promise<CreatedPage>;
  openCreated?: (input: OpenEditorHostInput) => Promise<boolean>;
}

const overlayStyle: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  background: "rgba(15, 23, 42, 0.45)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  zIndex: 1000,
  padding: 16,
};

const panelStyle: React.CSSProperties = {
  background: "#fff",
  borderRadius: 8,
  border: `1px solid ${catalogColors.headerBorder}`,
  maxWidth: 640,
  width: "100%",
  padding: "1.25rem 1.5rem",
  boxShadow: "0 8px 24px rgba(0,0,0,0.12)",
  maxHeight: "90vh",
  overflowY: "auto",
};

const fieldStyle: React.CSSProperties = {
  display: "block",
  width: "100%",
  marginTop: 4,
  marginBottom: 12,
  padding: "0.4rem 0.5rem",
  fontSize: "0.95rem",
  boxSizing: "border-box",
};

export function BlogPostsDialog({
  open,
  blog,
  onCancel,
  loadPosts = loadBlogPosts,
  createPost = createPageAndItem,
  openCreated = openEditorHost,
}: BlogPostsDialogProps): React.ReactElement | null {
  const [posts, setPosts] = useState<BlogPostsWire | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [postTitle, setPostTitle] = useState("");
  const [fileName, setFileName] = useState("");
  const [fileTouched, setFileTouched] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const blogId = blog?.id ?? "";

  useDialogEscape(open, creating, onCancel);

  useEffect(() => {
    if (!open) {
      return;
    }
    setPostTitle("");
    setFileName("");
    setFileTouched(false);
    setCreateError(null);
    setNotice(null);
    setPosts(null);
    setLoadError(null);
  }, [open, blogId]);

  useEffect(() => {
    if (!open || !blogId) {
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    void (async () => {
      try {
        const data = await loadPosts(blogId);
        if (cancelled) return;
        setPosts(data);
      } catch (err) {
        if (cancelled) return;
        if (isSessionRedirectError(err)) return;
        setLoadError(formatApiError(err, ARCH_MSG.BLOG_POSTS_LOAD_ERROR));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // loadPosts is a seam; re-fetch on blog/reload changes only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, blogId, reloadToken]);

  if (!open || !blog) {
    return null;
  }

  const effectiveTemplateId = (
    blog.blogPostTemplateId ||
    posts?.blogPostTemplateId ||
    ""
  ).trim();
  const folderPath =
    blog.folderPath?.trim() ||
    deriveBlogFolderPath(blog.path ?? null) ||
    posts?.blogSectionPath?.trim() ||
    "";
  const dialogTitle = blog.title || posts?.blogTitle || "";

  const onTitleChange = (v: string) => {
    setPostTitle(v);
    setCreateError(null);
    setNotice(null);
    if (!fileTouched) {
      setFileName(sanitizeFileNameInput(titleToBlogFileName(v)));
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setNotice(null);
    const err = validateBlogPostForm({
      title: postTitle,
      fileName,
    });
    if (err) {
      setCreateError(err);
      return;
    }
    if (!effectiveTemplateId) {
      setCreateError(ARCH_MSG.BLOG_POST_CREATE_ERROR);
      return;
    }
    if (!folderPath) {
      setCreateError(ARCH_MSG.BLOG_POST_CREATE_ERROR);
      return;
    }
    setCreating(true);
    try {
      const created = await createPost({
        name: fileName.trim(),
        title: postTitle.trim(),
        linkTitle: postTitle.trim(),
        templateId: effectiveTemplateId,
        folderPath,
      });
      const postName = fileName.trim();
      const opened = await openCreated({
        id: created.itemId,
        path: created.path,
      });
      setNotice(
        opened
          ? ARCH_MSG.BLOG_POST_CREATED.split("{0}").join(postName)
          : `${ARCH_MSG.BLOG_POST_CREATED.split("{0}").join(postName)} ${ARCH_MSG.BLOG_POST_OPEN_EDITOR_FAILED}`,
      );
      setPostTitle("");
      setFileName("");
      setFileTouched(false);
      setReloadToken((n) => n + 1);
    } catch (err: unknown) {
      if (isSessionRedirectError(err)) return;
      setCreateError(formatApiError(err, ARCH_MSG.BLOG_POST_CREATE_ERROR));
    } finally {
      setCreating(false);
    }
  };

  const rows = posts?.posts ?? [];

  return (
    <div
      style={overlayStyle}
      data-testid="architecture-blog-posts-dialog"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !creating) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="architecture-blog-posts-title"
        style={panelStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <h2
          id="architecture-blog-posts-title"
          style={{ marginTop: 0, marginBottom: 4, fontSize: "1.1rem" }}
        >
          {ARCH_MSG.BLOG_POSTS_DIALOG_TITLE}: {dialogTitle}
        </h2>
        <p
          style={{
            margin: "0 0 12px",
            color: catalogColors.muted,
            fontSize: "0.85rem",
          }}
        >
          {ARCH_MSG.BLOG_POSTS_HINT}
        </p>

        {loading ? (
          <p
            data-testid="architecture-blog-posts-loading"
            aria-live="polite"
            style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
          >
            {ARCH_MSG.BLOG_POSTS_LOADING}
          </p>
        ) : null}
        {loadError ? (
          <p
            role="alert"
            data-testid="architecture-blog-posts-load-error"
            style={{ color: catalogColors.error, fontSize: "0.9rem" }}
          >
            {loadError}
          </p>
        ) : null}
        {!loading && !loadError && rows.length === 0 ? (
          <p
            data-testid="architecture-blog-posts-empty"
            style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
          >
            {ARCH_MSG.BLOG_POSTS_EMPTY}
          </p>
        ) : null}
        {rows.length > 0 ? (
          <ul
            data-testid="architecture-blog-posts-list"
            style={{ listStyle: "none", margin: "0 0 12px", padding: 0 }}
          >
            {rows.map((post, index) => (
              <li
                key={post.id ?? post.path ?? `${post.name ?? "post"}-${index}`}
                data-testid={`architecture-blog-post-row-${index}`}
                style={{
                  padding: "6px 0",
                  borderBottom: "1px solid #eee",
                  fontSize: "0.9rem",
                }}
              >
                <div style={{ fontWeight: 600 }}>
                  {post.title || post.name || ""}
                </div>
                {post.path || post.postDate ? (
                  <div
                    data-testid={`architecture-blog-post-meta-${index}`}
                    style={{ color: catalogColors.muted, fontSize: "0.8rem" }}
                  >
                    {[post.postDate, post.path].filter(Boolean).join(" · ")}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}

        <form
          data-testid="architecture-blog-post-create-form"
          onSubmit={handleCreate}
          style={{
            borderTop: `1px solid ${catalogColors.softBorder}`,
            paddingTop: 12,
          }}
        >
          <h3 style={{ margin: "0 0 8px", fontSize: "0.95rem" }}>
            {ARCH_MSG.BLOG_POSTS_NEW_POST_LABEL}
          </h3>
          <label
            htmlFor="architecture-blog-post-title-input"
            style={{ display: "block", fontSize: "0.9rem" }}
          >
            {ARCH_MSG.BLOG_POST_TITLE_LABEL}
            <input
              id="architecture-blog-post-title-input"
              data-testid="architecture-blog-post-title-input"
              value={postTitle}
              onChange={(e) => onTitleChange(e.target.value)}
              required
              disabled={creating}
              style={fieldStyle}
            />
          </label>
          <label
            htmlFor="architecture-blog-post-filename-input"
            style={{ display: "block", fontSize: "0.9rem" }}
          >
            {ARCH_MSG.BLOG_POST_FILE_LABEL}
            <input
              id="architecture-blog-post-filename-input"
              data-testid="architecture-blog-post-filename-input"
              value={fileName}
              onChange={(e) => {
                setFileTouched(true);
                setCreateError(null);
                setFileName(sanitizeFileNameInput(e.target.value));
              }}
              required
              disabled={creating}
              style={fieldStyle}
            />
          </label>
          {createError ? (
            <p
              role="alert"
              data-testid="architecture-blog-post-create-error"
              style={{ color: catalogColors.error, fontSize: "0.9rem" }}
            >
              {createError}
            </p>
          ) : null}
          {notice ? (
            <p
              role="status"
              data-testid="architecture-blog-post-create-notice"
              style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
            >
              {notice}
            </p>
          ) : null}
          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              gap: 8,
              marginTop: 8,
            }}
          >
            <button
              type="button"
              data-testid="architecture-blog-posts-close"
              onClick={onCancel}
              disabled={creating}
              style={{
                padding: "0.4rem 0.85rem",
                border: `1px solid ${catalogColors.softBorder}`,
                borderRadius: 4,
                background: "#fff",
                cursor: creating ? "not-allowed" : "pointer",
              }}
            >
              {ARCH_MSG.BLOG_POSTS_CLOSE}
            </button>
            <button
              type="submit"
              data-testid="architecture-blog-post-create-submit"
              disabled={creating}
              style={{
                padding: "0.4rem 0.85rem",
                border: `1px solid ${catalogColors.accent}`,
                borderRadius: 4,
                background: catalogColors.accent,
                color: "#fff",
                cursor: creating ? "not-allowed" : "pointer",
              }}
            >
              {creating
                ? ARCH_MSG.BLOG_POST_CREATE_BUSY
                : ARCH_MSG.BLOG_POST_CREATE_SUBMIT}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default BlogPostsDialog;
