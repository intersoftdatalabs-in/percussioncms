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
 * Create blog section dialog for Architecture (#8396).
 * Collects title, URL name, landing page name, blog index template (Blog List
 * widget) and blog post template (Blog Post widget); persists via
 * {@code POST /section/create} with {@code sectionType=blog}.
 */

import React, { useEffect, useState } from "react";
import {
  fetchBlogListTemplates,
  fetchBlogPostTemplates,
} from "../api/home/homeApi";
import type { TemplateSummary } from "../api/home/types";
import { formatApiError, isSessionRedirectError } from "../api/client";
import { withCmsContextPrefix } from "../api/paths";
import {
  sanitizeFileNameInput,
  titleToPageFileName,
} from "../home/create/filenameUtils";
import { catalogColors } from "../developer/catalogStyles";
import {
  validateCreateBlogSectionForm,
  type CreateBlogSectionDialogFields,
} from "../api/architecture/sectionMutations";
import { ARCH_MSG } from "./messages";
import { useDialogEscape } from "./useDialogEscape";

export type { CreateBlogSectionDialogFields };

export interface CreateBlogSectionDialogProps {
  open: boolean;
  siteName: string;
  parentTitle: string;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (input: CreateBlogSectionDialogFields) => void;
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
  maxWidth: 480,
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

export function CreateBlogSectionDialog({
  open,
  siteName,
  parentTitle,
  busy,
  onCancel,
  onSubmit,
}: CreateBlogSectionDialogProps): React.ReactElement | null {
  const [title, setTitle] = useState("");
  const [urlName, setUrlName] = useState("");
  const [urlNameTouched, setUrlNameTouched] = useState(false);
  const [pageName, setPageName] = useState("");
  const [pageNameTouched, setPageNameTouched] = useState(false);
  const [indexTemplates, setIndexTemplates] = useState<TemplateSummary[]>([]);
  const [postTemplates, setPostTemplates] = useState<TemplateSummary[]>([]);
  const [indexTemplateId, setIndexTemplateId] = useState("");
  const [postTemplateId, setPostTemplateId] = useState("");
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [templatesError, setTemplatesError] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  useDialogEscape(open, busy, onCancel);

  useEffect(() => {
    if (!open) {
      return;
    }
    setTitle("");
    setUrlName("");
    setUrlNameTouched(false);
    setPageName("");
    setPageNameTouched(false);
    setIndexTemplateId("");
    setPostTemplateId("");
    setLocalError(null);
    setTemplatesError(null);
    setIndexTemplates([]);
    setPostTemplates([]);
    let cancelled = false;
    setTemplatesLoading(true);
    void (async () => {
      try {
        const [indexList, postList] = await Promise.all([
          fetchBlogListTemplates(siteName),
          fetchBlogPostTemplates(siteName),
        ]);
        if (cancelled) return;
        setIndexTemplates(indexList);
        setPostTemplates(postList);
        setIndexTemplateId(indexList[0]?.id ?? "");
        setPostTemplateId(postList[0]?.id ?? "");
      } catch (err) {
        if (cancelled) return;
        if (isSessionRedirectError(err)) return;
        setTemplatesError(
          formatApiError(err, ARCH_MSG.CREATE_TEMPLATE_EMPTY),
        );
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

  const noTemplates =
    !templatesLoading &&
    templatesError == null &&
    (indexTemplates.length === 0 || postTemplates.length === 0);

  const onTitleChange = (v: string) => {
    setTitle(v);
    setLocalError(null);
    const fileName = titleToPageFileName(v);
    if (!urlNameTouched) {
      const base = fileName.replace(/\.html$/i, "");
      setUrlName(sanitizeFileNameInput(base));
    }
    if (!pageNameTouched) {
      setPageName(sanitizeFileNameInput(fileName));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const form: CreateBlogSectionDialogFields = {
      title,
      urlName,
      pageName,
      blogIndexTemplateId: indexTemplateId,
      blogPostTemplateId: postTemplateId,
    };
    const formErr = validateCreateBlogSectionForm(form);
    if (formErr) {
      setLocalError(formErr);
      return;
    }
    onSubmit({
      title: title.trim(),
      urlName: urlName.trim(),
      pageName: pageName.trim(),
      blogIndexTemplateId: indexTemplateId.trim(),
      blogPostTemplateId: postTemplateId.trim(),
    });
  };

  const submitDisabled =
    busy ||
    templatesLoading ||
    indexTemplates.length === 0 ||
    postTemplates.length === 0;

  return (
    <div
      style={overlayStyle}
      data-testid="architecture-create-blog-dialog"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="architecture-create-blog-title"
        style={panelStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <h2
          id="architecture-create-blog-title"
          style={{ marginTop: 0, marginBottom: 8, fontSize: "1.1rem" }}
        >
          {ARCH_MSG.CREATE_BLOG_DIALOG_TITLE}
        </h2>
        <p
          style={{
            margin: "0 0 6px",
            color: catalogColors.muted,
            fontSize: "0.9rem",
          }}
          data-testid="architecture-create-blog-parent"
        >
          {ARCH_MSG.CREATE_PARENT_LABEL}: {parentTitle}
        </p>
        <p
          style={{
            margin: "0 0 12px",
            color: catalogColors.muted,
            fontSize: "0.85rem",
          }}
        >
          {ARCH_MSG.CREATE_BLOG_HINT}
        </p>
        <form onSubmit={handleSubmit}>
          <label
            htmlFor="architecture-create-blog-title-input"
            style={{ display: "block", fontSize: "0.9rem" }}
          >
            {ARCH_MSG.CREATE_TITLE_LABEL}
            <input
              id="architecture-create-blog-title-input"
              data-testid="architecture-create-blog-title"
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              required
              disabled={busy}
              style={fieldStyle}
              autoFocus
            />
          </label>
          <label
            htmlFor="architecture-create-blog-url-input"
            style={{ display: "block", fontSize: "0.9rem" }}
          >
            {ARCH_MSG.CREATE_URL_LABEL}
            <input
              id="architecture-create-blog-url-input"
              data-testid="architecture-create-blog-url"
              value={urlName}
              onChange={(e) => {
                setUrlNameTouched(true);
                setLocalError(null);
                setUrlName(sanitizeFileNameInput(e.target.value));
              }}
              required
              disabled={busy}
              style={fieldStyle}
            />
          </label>
          <label
            htmlFor="architecture-create-blog-page-name-input"
            style={{ display: "block", fontSize: "0.9rem" }}
          >
            {ARCH_MSG.CREATE_PAGE_NAME_LABEL}
            <input
              id="architecture-create-blog-page-name-input"
              data-testid="architecture-create-blog-page-name"
              value={pageName}
              onChange={(e) => {
                setPageNameTouched(true);
                setLocalError(null);
                setPageName(sanitizeFileNameInput(e.target.value));
              }}
              required
              disabled={busy}
              style={fieldStyle}
            />
          </label>
          {templatesLoading ? (
            <p
              data-testid="architecture-create-blog-templates-loading"
              aria-live="polite"
              style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
            >
              {ARCH_MSG.CREATE_BLOG_TEMPLATES_LOADING}
            </p>
          ) : (
            <>
              <label
                htmlFor="architecture-create-blog-index-template"
                style={{ display: "block", fontSize: "0.9rem" }}
              >
                {ARCH_MSG.CREATE_BLOG_INDEX_LABEL}
                <select
                  id="architecture-create-blog-index-template"
                  data-testid="architecture-create-blog-index-template"
                  value={indexTemplateId}
                  onChange={(e) => {
                    setLocalError(null);
                    setIndexTemplateId(e.target.value);
                  }}
                  required
                  disabled={busy || indexTemplates.length === 0}
                  style={fieldStyle}
                >
                  {indexTemplates.length === 0 ? (
                    <option value="">{ARCH_MSG.CREATE_BLOG_NO_INDEX}</option>
                  ) : (
                    indexTemplates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name || t.id}
                      </option>
                    ))
                  )}
                </select>
              </label>
              <label
                htmlFor="architecture-create-blog-post-template"
                style={{ display: "block", fontSize: "0.9rem" }}
              >
                {ARCH_MSG.CREATE_BLOG_POST_TEMPLATE_LABEL}
                <select
                  id="architecture-create-blog-post-template"
                  data-testid="architecture-create-blog-post-template"
                  value={postTemplateId}
                  onChange={(e) => {
                    setLocalError(null);
                    setPostTemplateId(e.target.value);
                  }}
                  required
                  disabled={busy || postTemplates.length === 0}
                  style={fieldStyle}
                >
                  {postTemplates.length === 0 ? (
                    <option value="">{ARCH_MSG.CREATE_BLOG_NO_POST}</option>
                  ) : (
                    postTemplates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name || t.id}
                      </option>
                    ))
                  )}
                </select>
              </label>
            </>
          )}
          {noTemplates ? (
            <p
              data-testid="architecture-create-blog-no-templates"
              style={{
                margin: "0 0 12px",
                color: "#664d03",
                background: "#fff8e1",
                padding: 8,
                fontSize: "0.85rem",
              }}
            >
              {ARCH_MSG.CREATE_BLOG_NO_TEMPLATES}{" "}
              <a
                data-testid="architecture-create-blog-open-design"
                href={withCmsContextPrefix(
                  "/cm/app/design/templates?blogBase=1",
                )}
                style={{ fontWeight: 600 }}
              >
                {ARCH_MSG.CREATE_BLOG_OPEN_DESIGN}
              </a>
            </p>
          ) : null}
          {templatesError || localError ? (
            <p
              role="alert"
              data-testid="architecture-create-blog-error"
              style={{ color: catalogColors.error, fontSize: "0.9rem" }}
            >
              {localError || templatesError}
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
              data-testid="architecture-create-blog-cancel"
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
              {ARCH_MSG.CREATE_CANCEL}
            </button>
            <button
              type="submit"
              data-testid="architecture-create-blog-submit"
              disabled={submitDisabled}
              style={{
                padding: "0.4rem 0.85rem",
                border: `1px solid ${catalogColors.accent}`,
                borderRadius: 4,
                background: catalogColors.accent,
                color: "#fff",
                cursor: submitDisabled ? "not-allowed" : "pointer",
              }}
            >
              {busy ? ARCH_MSG.ACTION_BUSY : ARCH_MSG.CREATE_SUBMIT}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default CreateBlogSectionDialog;
