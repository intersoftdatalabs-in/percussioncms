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

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  createTemplate,
  deleteTemplate,
  listTemplates,
} from "../api/developer/assemblyApi";
import type { TemplateSummary } from "../api/developer/types";
import {
  extractRestErrorMessage,
  isApiError,
  isSessionRedirectError,
} from "../api/client";
import {
  CatalogHint,
  CatalogStatus,
  SimpleCatalogTable,
} from "../developer/CatalogTable";
import {
  catalogColors,
  monoCell,
  mutedCell,
  openButtonStyle,
} from "../developer/catalogStyles";
import { BlogBaseTemplatesDialog } from "./BlogBaseTemplatesDialog";
import { CreateTemplateDialog } from "./CreateTemplateDialog";
import { DeleteTemplateDialog } from "./DeleteTemplateDialog";
import {
  matchesBlogFilter,
  withCatalogTemplates,
  type BlogEligibility,
  type BlogEligibilityFilter,
} from "./blogTemplates";
import { DESIGN_MSG } from "./messages";
import { TemplateSourceEditor } from "./TemplateSourceEditor";

/** Target for confirm-delete; {@code key} is the REST idOrName. */
export type TemplateDeleteTarget = {
  key: string;
  label: string;
};

/** Open-key for source editor; null when the row is not selectable. */
export function templateSelectionKey(t: TemplateSummary): string | null {
  if (t.templateName) return t.templateName;
  if (t.templateId != null) return String(t.templateId);
  return null;
}

function listErrMsg(err: unknown, fallback: string): string {
  if (isSessionRedirectError(err)) return DESIGN_MSG.SESSION_REDIRECT;
  if (isApiError(err)) {
    const fromBody = extractRestErrorMessage(err.body);
    if (fromBody) return `${fallback} ${fromBody}`;
    return `${fallback} (${err.status})`;
  }
  if (err instanceof Error && err.message) return `${fallback} ${err.message}`;
  return fallback;
}

/**
 * Design template library (#2808 list + #2809 source/JEXL + #2810 assembler/slots
 * + #3305 create + #3580 delete without Widget XML).
 *
 * @param initialSelected key of the template to open on mount — the retired
 *   editTemplate bridge selection (#8074), translated to
 *   {@code ?entry=design&templateId=} by the dispatcher.
 * @param initialBlogBaseOpen open the blog base provisioning dialog on mount
 *   (BlogsWidget deep link {@code ?blogBase=1}, issue #8343).
 * @param eligibilityCatalogLoader optional blog-eligibility catalog loader
 *   (wired by DesignShell; one server-side call indexed by template name);
 *   when absent, rows render unbadged and the blog filters match nothing
 *   beyond "all".
 */
export function TemplateLibraryPanel({
  initialSelected = null,
  initialBlogBaseOpen = false,
  eligibilityCatalogLoader,
  onOpenPageTemplates,
}: {
  initialSelected?: string | null;
  initialBlogBaseOpen?: boolean;
  eligibilityCatalogLoader?: () => Promise<Record<string, BlogEligibility>>;
  /**
   * Jump target for synthesized pagemanagement rows (issue #8540): opens
   * the Design shell's Page Templates tab focused on the named template.
   * When absent, synthesized rows stay display-only.
   */
  onOpenPageTemplates?: (templateName: string) => void;
} = {}): React.ReactElement {
  const [items, setItems] = useState<TemplateSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(initialSelected);
  const [createOpen, setCreateOpen] = useState(false);
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TemplateDeleteTarget | null>(
    null,
  );
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [blogFilter, setBlogFilter] = useState<BlogEligibilityFilter>("all");
  const [eligibilityCatalog, setEligibilityCatalog] = useState<
    Record<string, BlogEligibility>
  >({});
  const [blogBaseOpen, setBlogBaseOpen] = useState(initialBlogBaseOpen);
  const [blogBaseSuccess, setBlogBaseSuccess] = useState<string | null>(null);

  const reload = useCallback(() => {
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    listTemplates()
      .then((list) => {
        if (!cancelled) setItems(list);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(listErrMsg(e, DESIGN_MSG.TPL_ERROR));
        setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadTick]);

  // Rows = assembly templates plus synthesized rows for pagemanagement
  // templates that exist only in the eligibility catalog (issue #8412):
  // provisioned blog base templates live in the pagemanagement catalog, so
  // without synthesis they never render as panel rows and can never show
  // their Blog badges or pass the blog-eligibility filter. Synthesized
  // rows are display-only — the assembly source editor cannot open them.
  const merged = useMemo(() => {
    if (!items) return null;
    return withCatalogTemplates(items, eligibilityCatalog);
  }, [items, eligibilityCatalog]);
  const synthesizedNames = merged?.synthesizedNames ?? new Set<string>();

  const sorted = useMemo(() => {
    if (!merged) return [];
    return [...merged.rows].sort((a, b) =>
      (a.templateLabel || a.templateName || "").localeCompare(
        b.templateLabel || b.templateName || "",
        undefined,
        { sensitivity: "base" },
      ),
    );
  }, [merged]);

  // Best-effort blog eligibility catalog (issue #8343): one server-side call
  // indexed by template name; failures leave every row unknown (unbadged).
  useEffect(() => {
    if (!eligibilityCatalogLoader) {
      return;
    }
    let cancelled = false;
    eligibilityCatalogLoader()
      .then((catalog) => {
        if (!cancelled) {
          setEligibilityCatalog(catalog);
        }
      })
      .catch(() => {
        // Unknown eligibility is a display state, not a panel error.
      });
    return () => {
      cancelled = true;
    };
  }, [reloadTick, eligibilityCatalogLoader]);

  const visible = useMemo(
    () =>
      sorted.filter((t) =>
        matchesBlogFilter(
          eligibilityCatalog[t.templateName ?? ""],
          blogFilter,
        ),
      ),
    [sorted, eligibilityCatalog, blogFilter],
  );

  const blogBaseDialog = (
    <BlogBaseTemplatesDialog
      open={blogBaseOpen}
      onCancel={() => setBlogBaseOpen(false)}
      onProvisioned={(names) => {
        setBlogBaseOpen(false);
        setBlogBaseSuccess(
          DESIGN_MSG.TPL_BLOG_BASE_SUCCESS.replace("{0}", names.join(", ")),
        );
        setEligibilityCatalog({});
        reload();
      }}
    />
  );

  if (selected) {
    return (
      <TemplateSourceEditor
        idOrName={selected}
        onBack={() => setSelected(null)}
        onDeleted={() => {
          setSelected(null);
          reload();
        }}
      />
    );
  }

  const toolbar = (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: 12,
        flexWrap: "wrap",
        marginBottom: 12,
      }}
    >
      <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {DESIGN_MSG.TPL_BLOG_FILTER_LABEL}
        <select
          data-testid="design-tpl-blog-filter"
          aria-label={DESIGN_MSG.TPL_BLOG_FILTER_LABEL}
          value={blogFilter}
          onChange={(e) => setBlogFilter(e.target.value as BlogEligibilityFilter)}
        >
          <option value="all">{DESIGN_MSG.TPL_BLOG_FILTER_ALL}</option>
          <option value="blog-list">{DESIGN_MSG.TPL_BLOG_FILTER_LIST}</option>
          <option value="blog-post">{DESIGN_MSG.TPL_BLOG_FILTER_POST}</option>
        </select>
      </label>
      <div style={{ display: "flex", gap: 8 }}>
        <button
          type="button"
          data-testid="design-tpl-blog-base"
          aria-label={DESIGN_MSG.TPL_BLOG_BASE_ARIA}
          style={{
            background: "transparent",
            border: `1px solid ${catalogColors.accent}`,
            color: catalogColors.accent,
            borderRadius: 4,
            padding: "8px 14px",
            cursor: "pointer",
            font: "inherit",
          }}
          onClick={() => setBlogBaseOpen(true)}
        >
          {DESIGN_MSG.TPL_BLOG_BASE_CREATE}
        </button>
        <button
          type="button"
          data-testid="design-tpl-create"
          aria-label={DESIGN_MSG.TPL_CREATE_ARIA}
        style={{
          background: catalogColors.accent,
          color: "#fff",
          border: "none",
          borderRadius: 4,
          padding: "8px 14px",
          cursor: "pointer",
          font: "inherit",
        }}
        onClick={() => {
          setCreateError(null);
          setCreateOpen(true);
        }}
      >
        {DESIGN_MSG.TPL_CREATE}
        </button>
      </div>
    </div>
  );

  const dialog = (
    <CreateTemplateDialog
      open={createOpen}
      busy={createBusy}
      error={createError}
      onCancel={() => {
        if (!createBusy) setCreateOpen(false);
      }}
      onSubmit={(input) => {
        setCreateBusy(true);
        setCreateError(null);
        createTemplate({
          name: input.name,
          label: input.label || input.name,
          description: input.description,
          assembler: input.assembler,
        })
          .then(() => {
            setCreateOpen(false);
            reload();
          })
          .catch((e: unknown) => {
            setCreateError(listErrMsg(e, DESIGN_MSG.TPL_CREATE_ERROR));
          })
          .finally(() => {
            setCreateBusy(false);
          });
      }}
    />
  );

  const deleteDialog = (
    <DeleteTemplateDialog
      open={deleteTarget != null}
      busy={deleteBusy}
      error={deleteError}
      label={deleteTarget?.label || ""}
      onCancel={() => {
        if (!deleteBusy) {
          setDeleteTarget(null);
          setDeleteError(null);
        }
      }}
      onConfirm={() => {
        if (!deleteTarget) return;
        setDeleteBusy(true);
        setDeleteError(null);
        deleteTemplate(deleteTarget.key)
          .then(() => {
            setDeleteTarget(null);
            reload();
          })
          .catch((e: unknown) => {
            setDeleteError(listErrMsg(e, DESIGN_MSG.TPL_DELETE_ERROR));
          })
          .finally(() => {
            setDeleteBusy(false);
          });
      }}
    />
  );

  const successBanner = blogBaseSuccess ? (
    <CatalogStatus testId="design-tpl-blog-base-success">
      {blogBaseSuccess}
    </CatalogStatus>
  ) : null;

  if (error) {
    return (
      <div data-testid="design-tpl-panel">
        {toolbar}
        {successBanner}
        <CatalogStatus testId="design-tpl-error" error>
          {error}
        </CatalogStatus>
        {dialog}
        {deleteDialog}
        {blogBaseDialog}
      </div>
    );
  }
  if (items == null) {
    return (
      <CatalogStatus testId="design-tpl-loading">{DESIGN_MSG.TPL_LOADING}</CatalogStatus>
    );
  }
  if ((merged?.rows.length ?? 0) === 0) {
    return (
      <div data-testid="design-tpl-panel">
        {toolbar}
        {successBanner}
        <CatalogHint>{DESIGN_MSG.TPL_HINT}</CatalogHint>
        <CatalogStatus testId="design-tpl-empty">{DESIGN_MSG.TPL_EMPTY}</CatalogStatus>
        {dialog}
        {deleteDialog}
        {blogBaseDialog}
      </div>
    );
  }

  return (
    <div data-testid="design-tpl-panel">
      {toolbar}
      {successBanner}
      <CatalogHint>{DESIGN_MSG.TPL_HINT}</CatalogHint>
      {visible.length === 0 ? (
        <CatalogStatus testId="design-tpl-blog-filter-empty">
          {DESIGN_MSG.TPL_BLOG_FILTER_EMPTY}
        </CatalogStatus>
      ) : null}
      <SimpleCatalogTable
        tableTestId="design-tpl-table"
        rowTestId="design-tpl-row"
        columns={[
          DESIGN_MSG.TPL_COL_LABEL,
          DESIGN_MSG.TPL_COL_NAME,
          DESIGN_MSG.TPL_COL_ID,
          DESIGN_MSG.TPL_COL_DESCRIPTION,
          DESIGN_MSG.TPL_COL_BLOG,
          DESIGN_MSG.TPL_COL_ACTIONS,
        ]}
        rows={visible.map((t, index) => {
          // Synthesized pagemanagement rows have no assembly editor target.
          const openKey = synthesizedNames.has(t.templateName ?? "")
            ? null
            : templateSelectionKey(t);
          const label = t.templateLabel || t.templateName || openKey || "—";
          return {
            key: String(t.templateId ?? t.templateName ?? `tpl-${index}`),
            cells: [
              openKey ? (
                <button
                  key="open"
                  type="button"
                  style={openButtonStyle}
                  aria-label={DESIGN_MSG.TPL_OPEN_ARIA.replace("{0}", label)}
                  data-testid={`design-tpl-open-${index}`}
                  onClick={() => setSelected(openKey)}
                >
                  {t.templateLabel || "—"}
                </button>
              ) : (
                t.templateLabel || "—"
              ),
              <span key="n" style={monoCell}>
                {t.templateName || "—"}
              </span>,
              <span key="i" style={monoCell}>
                {t.templateId != null ? String(t.templateId) : "—"}
              </span>,
              <span key="d" style={mutedCell}>
                {t.templateDescription || ""}
              </span>,
              (() => {
                const eligibility = eligibilityCatalog[t.templateName ?? ""];
                return (
                  <span
                    key="b"
                    data-testid={`design-tpl-blog-${index}`}
                    style={{ display: "flex", gap: 6, flexWrap: "wrap" }}
                  >
                    {eligibility?.blogList ? (
                      <span
                        data-testid={`design-tpl-blog-badge-list-${index}`}
                        style={{
                          border: `1px solid ${catalogColors.accent}`,
                          color: catalogColors.accent,
                          borderRadius: 999,
                          padding: "1px 8px",
                          fontSize: "0.8rem",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {DESIGN_MSG.TPL_BLOG_LIST_BADGE}
                      </span>
                    ) : null}
                    {eligibility?.blogPost ? (
                      <span
                        data-testid={`design-tpl-blog-badge-post-${index}`}
                        style={{
                          border: `1px solid ${catalogColors.accent}`,
                          color: catalogColors.accent,
                          borderRadius: 999,
                          padding: "1px 8px",
                          fontSize: "0.8rem",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {DESIGN_MSG.TPL_BLOG_POST_BADGE}
                      </span>
                    ) : null}
                    {!eligibility?.blogList && !eligibility?.blogPost
                      ? DESIGN_MSG.NONE
                      : null}
                  </span>
                );
              })(),
              synthesizedNames.has(t.templateName ?? "") &&
              onOpenPageTemplates ? (
                <button
                  key="open-page-templates"
                  type="button"
                  data-testid={`design-tpl-open-page-templates-${index}`}
                  aria-label={DESIGN_MSG.PT_OPEN_PAGE_TEMPLATES_ARIA.replace(
                    "{0}",
                    label,
                  )}
                  style={openButtonStyle}
                  onClick={() =>
                    onOpenPageTemplates(t.templateName ?? label)
                  }
                >
                  {DESIGN_MSG.PT_OPEN_PAGE_TEMPLATES}
                </button>
              ) : openKey ? (
                <button
                  key="delete"
                  type="button"
                  data-testid={`design-tpl-delete-${index}`}
                  aria-label={DESIGN_MSG.TPL_DELETE_ARIA.replace("{0}", label)}
                  style={{
                    background: "transparent",
                    border: `1px solid ${catalogColors.error}`,
                    color: catalogColors.error,
                    borderRadius: 4,
                    padding: "4px 8px",
                    cursor: "pointer",
                    font: "inherit",
                  }}
                  onClick={() => {
                    setDeleteError(null);
                    setDeleteTarget({ key: openKey, label });
                  }}
                >
                  {DESIGN_MSG.TPL_DELETE}
                </button>
              ) : (
                "—"
              ),
            ],
          };
        })}
      />
      {dialog}
      {deleteDialog}
      {blogBaseDialog}
    </div>
  );
}
