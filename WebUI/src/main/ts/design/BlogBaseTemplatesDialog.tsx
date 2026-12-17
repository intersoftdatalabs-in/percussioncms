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

import React, { useEffect, useState } from "react";
import { useDialogEscape } from "../architecture/useDialogEscape";
import {
  fetchBlogListTemplates,
  fetchBlogPostTemplates,
  fetchReadonlyTemplateSummaries,
  fetchSites,
  fetchTemplatesForSite,
  formatApiError,
  provisionBlogBaseTemplates,
} from "../api/home/homeApi";
import type { SiteSummary, TemplateSummary } from "../api/home/types";
import { isSessionRedirectError } from "../api/client";
import { catalogColors } from "../developer/catalogStyles";
import {
  DEFAULT_BLOG_INDEX_TEMPLATE_NAME,
  DEFAULT_BLOG_POST_TEMPLATE_NAME,
  validateBlogBaseInput,
} from "./blogTemplates";
import { DESIGN_MSG } from "./messages";

export interface BlogBaseTemplatesDialogProps {
  open: boolean;
  onCancel: () => void;
  /** Called with the created/reused template names after a successful provision. */
  onProvisioned: (names: string[]) => void;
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

/**
 * Guided "Create Blog Base Templates" flow (issue #8343, gaps G-02/G-03/G-04).
 * The operator picks a site and a layout template for the blog index and the
 * blog post; the server clones each layout onto the site and adds the Blog
 * List / Blog Post widget to the clone so Home Create Blog can use them.
 */
export function BlogBaseTemplatesDialog({
  open,
  onCancel,
  onProvisioned,
}: BlogBaseTemplatesDialogProps): React.ReactElement | null {
  const [sites, setSites] = useState<SiteSummary[]>([]);
  const [siteId, setSiteId] = useState("");
  const [sources, setSources] = useState<TemplateSummary[]>([]);
  const [indexSourceId, setIndexSourceId] = useState("");
  const [postSourceId, setPostSourceId] = useState("");
  const [indexName, setIndexName] = useState(DEFAULT_BLOG_INDEX_TEMPLATE_NAME);
  const [postName, setPostName] = useState(DEFAULT_BLOG_POST_TEMPLATE_NAME);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [eligibleNote, setEligibleNote] = useState<string | null>(null);

  useDialogEscape(open, busy, onCancel);

  useEffect(() => {
    if (!open) {
      return;
    }
    setIndexName(DEFAULT_BLOG_INDEX_TEMPLATE_NAME);
    setPostName(DEFAULT_BLOG_POST_TEMPLATE_NAME);
    setError(null);
    setEligibleNote(null);
    setBusy(false);
    let cancelled = false;
    fetchSites()
      .then((list) => {
        if (cancelled) return;
        setSites(list);
        if (list.length > 0) {
          setSiteId((prev) => prev || list[0].name);
        }
      })
      .catch((e: unknown) => {
        if (!cancelled && !isSessionRedirectError(e)) {
          setError(formatApiError(e, DESIGN_MSG.TPL_BLOG_BASE_ERROR));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open || !siteId) {
      return;
    }
    let cancelled = false;
    setEligibleNote(null);
    Promise.all([
      fetchTemplatesForSite(siteId).catch(() => [] as TemplateSummary[]),
      fetchReadonlyTemplateSummaries().catch(() => [] as TemplateSummary[]),
    ])
      .then(([siteTemplates, readonlyTemplates]) => {
        if (cancelled) return;
        const byId = new Map<string, TemplateSummary>();
        for (const t of [...siteTemplates, ...readonlyTemplates]) {
          if (t.id && !byId.has(t.id)) {
            byId.set(t.id, t);
          }
        }
        const merged = Array.from(byId.values());
        setSources(merged);
        setIndexSourceId((prev) =>
          prev && byId.has(prev) ? prev : (merged[0]?.id ?? ""),
        );
        setPostSourceId((prev) =>
          prev && byId.has(prev) ? prev : (merged[0]?.id ?? ""),
        );
      })
      .catch(() => {
        if (!cancelled) {
          setSources([]);
        }
      });
    Promise.all([
      fetchBlogListTemplates(siteId).catch(() => [] as TemplateSummary[]),
      fetchBlogPostTemplates(siteId).catch(() => [] as TemplateSummary[]),
    ]).then(([list, post]) => {
      if (cancelled) return;
      setEligibleNote(
        list.length === 0 && post.length === 0
          ? DESIGN_MSG.TPL_BLOG_BASE_ELIGIBLE_NONE
          : DESIGN_MSG.TPL_BLOG_BASE_ELIGIBLE_SOME,
      );
    });
    return () => {
      cancelled = true;
    };
  }, [open, siteId]);

  if (!open) {
    return null;
  }

  const submit = () => {
    const validation = validateBlogBaseInput({
      siteId,
      indexSourceTemplateId: indexSourceId,
      postSourceTemplateId: postSourceId,
      indexTemplateName: indexName,
      postTemplateName: postName,
    });
    if (validation) {
      setError(validation);
      return;
    }
    setBusy(true);
    setError(null);
    provisionBlogBaseTemplates({
      siteId: siteId.trim(),
      indexSourceTemplateId: indexSourceId.trim(),
      postSourceTemplateId: postSourceId.trim(),
      indexTemplateName: indexName.trim(),
      postTemplateName: postName.trim(),
    })
      .then((created) => {
        onProvisioned(created.map((t) => t.name).filter(Boolean));
      })
      .catch((e: unknown) => {
        if (!isSessionRedirectError(e)) {
          setError(formatApiError(e, DESIGN_MSG.TPL_BLOG_BASE_ERROR));
        }
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <div
      style={overlayStyle}
      data-testid="design-blog-base-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="design-blog-base-title"
      aria-describedby="design-blog-base-hint"
    >
      <div style={panelStyle}>
        <h2 id="design-blog-base-title" style={{ marginTop: 0 }}>
          {DESIGN_MSG.TPL_BLOG_BASE_TITLE}
        </h2>
        <p
          id="design-blog-base-hint"
          style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
        >
          {DESIGN_MSG.TPL_BLOG_BASE_HINT}
        </p>
        <label htmlFor="design-blog-base-site">{DESIGN_MSG.TPL_BLOG_BASE_SITE}</label>
        <select
          id="design-blog-base-site"
          data-testid="design-blog-base-site"
          style={fieldStyle}
          value={siteId}
          disabled={busy}
          onChange={(e) => setSiteId(e.target.value)}
        >
          <option value="">{`${DESIGN_MSG.TPL_BLOG_BASE_SITE}…`}</option>
          {sites.map((s) => (
            <option key={s.name} value={s.name}>
              {s.name}
            </option>
          ))}
        </select>
        {eligibleNote ? (
          <p
            data-testid="design-blog-base-eligibility"
            style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
          >
            {eligibleNote}
          </p>
        ) : null}
        <label htmlFor="design-blog-base-index-source">
          {DESIGN_MSG.TPL_BLOG_BASE_INDEX_SOURCE}
        </label>
        <select
          id="design-blog-base-index-source"
          data-testid="design-blog-base-index-source"
          style={fieldStyle}
          value={indexSourceId}
          disabled={busy || sources.length === 0}
          onChange={(e) => setIndexSourceId(e.target.value)}
        >
          {sources.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <label htmlFor="design-blog-base-post-source">
          {DESIGN_MSG.TPL_BLOG_BASE_POST_SOURCE}
        </label>
        <select
          id="design-blog-base-post-source"
          data-testid="design-blog-base-post-source"
          style={fieldStyle}
          value={postSourceId}
          disabled={busy || sources.length === 0}
          onChange={(e) => setPostSourceId(e.target.value)}
        >
          {sources.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <label htmlFor="design-blog-base-index-name">
          {DESIGN_MSG.TPL_BLOG_BASE_INDEX_NAME}
        </label>
        <input
          id="design-blog-base-index-name"
          data-testid="design-blog-base-index-name"
          style={fieldStyle}
          value={indexName}
          disabled={busy}
          autoComplete="off"
          onChange={(e) => setIndexName(e.target.value)}
        />
        <label htmlFor="design-blog-base-post-name">
          {DESIGN_MSG.TPL_BLOG_BASE_POST_NAME}
        </label>
        <input
          id="design-blog-base-post-name"
          data-testid="design-blog-base-post-name"
          style={fieldStyle}
          value={postName}
          disabled={busy}
          autoComplete="off"
          onChange={(e) => setPostName(e.target.value)}
        />
        {error ? (
          <div
            role="alert"
            data-testid="design-blog-base-error"
            style={{ color: catalogColors.error, marginBottom: 12 }}
          >
            {error}
          </div>
        ) : null}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button
            type="button"
            data-testid="design-blog-base-cancel"
            disabled={busy}
            onClick={onCancel}
          >
            {DESIGN_MSG.TPL_BLOG_BASE_CANCEL}
          </button>
          <button
            type="button"
            data-testid="design-blog-base-submit"
            disabled={busy}
            onClick={submit}
          >
            {busy ? DESIGN_MSG.TPL_BLOG_BASE_BUSY : DESIGN_MSG.TPL_BLOG_BASE_SUBMIT}
          </button>
        </div>
      </div>
    </div>
  );
}
