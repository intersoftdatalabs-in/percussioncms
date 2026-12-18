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
 * Blog section properties dialog for Architecture (#8396).
 * Edits title, description, and blog post template binding; parent posts
 * {@code POST /section/updateBlog}.
 */

import React, { useEffect, useState } from "react";
import { fetchBlogPostTemplates } from "../api/home/homeApi";
import type { TemplateSummary } from "../api/home/types";
import { formatApiError, isSessionRedirectError } from "../api/client";
import { catalogColors } from "../developer/catalogStyles";
import {
  validateBlogPropertiesForm,
  type BlogPropertiesFormValues,
} from "../api/architecture/sectionMutations";
import type { BlogPropertiesWire } from "../api/architecture/types";
import { ARCH_MSG } from "./messages";
import { useDialogEscape } from "./useDialogEscape";

export interface BlogPropertiesDialogProps {
  open: boolean;
  busy: boolean;
  loading: boolean;
  loadError: string | null;
  siteName: string;
  initial: BlogPropertiesWire | null;
  onCancel: () => void;
  onSubmit: (values: BlogPropertiesFormValues) => void;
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
  maxWidth: 520,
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

const emptyForm: BlogPropertiesFormValues = {
  title: "",
  description: "",
  blogPostTemplateId: "",
};

function formFromInitial(
  initial: BlogPropertiesWire | null,
): BlogPropertiesFormValues {
  if (!initial) {
    return { ...emptyForm };
  }
  return {
    title: initial.title ?? "",
    description: initial.description ?? "",
    blogPostTemplateId: initial.blogPostTemplateId ?? "",
  };
}

export function BlogPropertiesDialog({
  open,
  busy,
  loading,
  loadError,
  siteName,
  initial,
  onCancel,
  onSubmit,
}: BlogPropertiesDialogProps): React.ReactElement | null {
  const [form, setForm] = useState<BlogPropertiesFormValues>(emptyForm);
  const [localError, setLocalError] = useState<string | null>(null);
  const [templates, setTemplates] = useState<TemplateSummary[]>([]);
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [templatesError, setTemplatesError] = useState<string | null>(null);

  useDialogEscape(open, busy, onCancel);

  const seedKey = open
    ? `${initial?.id ?? ""}|${initial?.title ?? ""}|${initial?.description ?? ""}|${initial?.blogPostTemplateId ?? ""}`
    : "";
  useEffect(() => {
    if (!open) return;
    setForm(formFromInitial(initial));
    setLocalError(null);
    // seedKey collapses open + loaded identity so late GET still applies
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, seedKey]);

  useEffect(() => {
    if (!open) {
      return;
    }
    setTemplates([]);
    setTemplatesError(null);
    let cancelled = false;
    setTemplatesLoading(true);
    void (async () => {
      try {
        const list = await fetchBlogPostTemplates(siteName);
        if (cancelled) return;
        setTemplates(list);
        // If the blog has no binding yet, preselect the first eligible template.
        setForm((prev) =>
          !prev.blogPostTemplateId && list.length > 0
            ? { ...prev, blogPostTemplateId: list[0].id }
            : prev,
        );
      } catch (err) {
        if (cancelled) return;
        if (isSessionRedirectError(err)) return;
        setTemplatesError(formatApiError(err, ARCH_MSG.CREATE_TEMPLATE_EMPTY));
      } finally {
        if (!cancelled) setTemplatesLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, siteName]);

  if (!open) {
    return null;
  }

  const formDisabled = busy || loading || !initial || !!loadError;
  const currentTemplateId = form.blogPostTemplateId.trim();
  const hasCurrentInList =
    !!currentTemplateId && templates.some((t) => t.id === currentTemplateId);
  const showFallbackOption =
    !templatesLoading && !!currentTemplateId && !hasCurrentInList;

  const update = <K extends keyof BlogPropertiesFormValues>(
    key: K,
    value: BlogPropertiesFormValues[K],
  ) => {
    setLocalError(null);
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!initial || loadError) {
      return;
    }
    const err = validateBlogPropertiesForm(form);
    if (err) {
      setLocalError(err);
      return;
    }
    onSubmit({
      title: form.title.trim(),
      description: form.description.trim(),
      blogPostTemplateId: form.blogPostTemplateId.trim(),
    });
  };

  return (
    <div
      style={overlayStyle}
      data-testid="architecture-blog-properties-dialog"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="architecture-blog-properties-title"
        style={panelStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <h2
          id="architecture-blog-properties-title"
          style={{ marginTop: 0, marginBottom: 8, fontSize: "1.1rem" }}
        >
          {ARCH_MSG.BLOG_PROPERTIES_DIALOG_TITLE}
        </h2>
        <p
          style={{
            margin: "0 0 12px",
            color: catalogColors.muted,
            fontSize: "0.85rem",
          }}
        >
          {ARCH_MSG.BLOG_PROPERTIES_HINT}
        </p>
        {loading ? (
          <p
            data-testid="architecture-blog-properties-loading"
            aria-live="polite"
            style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
          >
            {ARCH_MSG.BLOG_PROPERTIES_LOADING}
          </p>
        ) : null}
        {loadError ? (
          <p
            role="alert"
            data-testid="architecture-blog-properties-load-error"
            style={{ color: catalogColors.error, fontSize: "0.9rem" }}
          >
            {loadError}
          </p>
        ) : null}
        <form onSubmit={handleSubmit}>
          <label
            htmlFor="architecture-blog-properties-title-input"
            style={{ display: "block", fontSize: "0.9rem" }}
          >
            {ARCH_MSG.PROPERTIES_TITLE_LABEL}
            <input
              id="architecture-blog-properties-title-input"
              data-testid="architecture-blog-properties-title"
              value={form.title}
              onChange={(e) => update("title", e.target.value)}
              required
              disabled={formDisabled}
              autoFocus={!loading}
              maxLength={512}
              style={fieldStyle}
            />
          </label>
          <label
            htmlFor="architecture-blog-properties-description"
            style={{ display: "block", fontSize: "0.9rem" }}
          >
            {ARCH_MSG.BLOG_PROPERTIES_DESCRIPTION_LABEL}
            <textarea
              id="architecture-blog-properties-description"
              data-testid="architecture-blog-properties-description"
              value={form.description}
              onChange={(e) => update("description", e.target.value)}
              disabled={formDisabled}
              rows={3}
              maxLength={4000}
              style={fieldStyle}
            />
          </label>
          {templatesLoading ? (
            <p
              data-testid="architecture-blog-properties-templates-loading"
              aria-live="polite"
              style={{ color: catalogColors.muted, fontSize: "0.85rem" }}
            >
              {ARCH_MSG.BLOG_PROPERTIES_TEMPLATES_LOADING}
            </p>
          ) : (
            <label
              htmlFor="architecture-blog-properties-post-template"
              style={{ display: "block", fontSize: "0.9rem" }}
            >
              {ARCH_MSG.BLOG_PROPERTIES_POST_TEMPLATE_LABEL}
              <select
                id="architecture-blog-properties-post-template"
                data-testid="architecture-blog-properties-post-template"
                value={form.blogPostTemplateId}
                onChange={(e) =>
                  update("blogPostTemplateId", e.target.value)
                }
                disabled={formDisabled || templates.length === 0}
                style={fieldStyle}
              >
                {templates.length === 0 ? (
                  <option value="">
                    {ARCH_MSG.BLOG_PROPERTIES_TEMPLATES_EMPTY}
                  </option>
                ) : null}
                {showFallbackOption ? (
                  <option value={currentTemplateId}>{currentTemplateId}</option>
                ) : null}
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name || t.id}
                  </option>
                ))}
              </select>
            </label>
          )}
          {templatesError ? (
            <p
              role="alert"
              data-testid="architecture-blog-properties-templates-error"
              style={{ color: catalogColors.error, fontSize: "0.85rem" }}
            >
              {templatesError}
            </p>
          ) : null}
          {initial?.path ? (
            <p
              data-testid="architecture-blog-properties-path"
              style={{
                margin: "0 0 12px",
                color: catalogColors.muted,
                fontSize: "0.85rem",
              }}
            >
              {ARCH_MSG.BLOG_PROPERTIES_PATH_LABEL}: {initial.path}
            </p>
          ) : null}
          {localError ? (
            <p
              role="alert"
              data-testid="architecture-blog-properties-error"
              style={{ color: catalogColors.error, fontSize: "0.9rem" }}
            >
              {localError}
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
              data-testid="architecture-blog-properties-cancel"
              onClick={onCancel}
              disabled={busy}
              style={{
                padding: "0.4rem 0.85rem",
                border: `1px solid ${catalogColors.softBorder}`,
                borderRadius: 4,
                background: "#fff",
                cursor: busy ? "not-allowed" : "pointer",
              }}
            >
              {ARCH_MSG.PROPERTIES_CANCEL}
            </button>
            <button
              type="submit"
              data-testid="architecture-blog-properties-submit"
              disabled={formDisabled}
              style={{
                padding: "0.4rem 0.85rem",
                border: `1px solid ${catalogColors.accent}`,
                borderRadius: 4,
                background: catalogColors.accent,
                color: "#fff",
                cursor: formDisabled ? "not-allowed" : "pointer",
              }}
            >
              {busy ? ARCH_MSG.ACTION_BUSY : ARCH_MSG.PROPERTIES_SUBMIT}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default BlogPropertiesDialog;
