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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  buildAssemblyHostUrl,
  assemblyWindowName,
} from "../assembly/assemblyHostUrl";
import {
  useDialogEscape,
  useDialogFocusTrap,
} from "../architecture/useDialogEscape";
import {
  extractRestErrorMessage,
  isApiError,
  isSessionRedirectError,
} from "../api/client";
import { parseExplorerContentId } from "../api/contentExplorer/pathItemId";
import {
  listPagesByTemplate,
  type ListPagesByTemplateParams,
  type PageTemplateUsageResult,
} from "../api/design/pageTemplateUsageApi";
import { catalogColors } from "../developer/catalogStyles";
import { DESIGN_MSG } from "./messages";

export type PageTemplateUsageLoader = (
  templateId: string,
  params: ListPagesByTemplateParams,
) => Promise<PageTemplateUsageResult>;

export interface PageTemplateUsagePanelProps {
  open: boolean;
  /** Template GUID/name passed to {@code pagesByTemplate}; null closes loading. */
  templateId: string | null;
  /** Operator-facing label shown in the title line. */
  templateLabel?: string;
  onClose: () => void;
  /** Loader seam for tests; defaults to {@link listPagesByTemplate}. */
  loadPages?: PageTemplateUsageLoader;
  /** Rows per page. Defaults to 10. */
  pageSize?: number;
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
  maxWidth: 560,
  width: "100%",
  maxHeight: "85vh",
  overflowY: "auto",
  padding: "1.25rem 1.5rem",
  boxShadow: "0 8px 24px rgba(0,0,0,0.12)",
};

const pagerButtonStyle: React.CSSProperties = {
  background: "transparent",
  border: `1px solid ${catalogColors.accent}`,
  color: catalogColors.accent,
  borderRadius: 4,
  padding: "4px 10px",
  cursor: "pointer",
  font: "inherit",
};

function usageErrMsg(err: unknown): string {
  if (isSessionRedirectError(err)) return DESIGN_MSG.SESSION_REDIRECT;
  if (isApiError(err)) {
    const fromBody = extractRestErrorMessage(err.body);
    if (fromBody) return `${DESIGN_MSG.PT_USAGE_ERROR} ${fromBody}`;
    return `${DESIGN_MSG.PT_USAGE_ERROR} (${err.status})`;
  }
  return DESIGN_MSG.PT_USAGE_ERROR;
}

/**
 * "Pages using this template" drawer (issue #9709): paginated
 * {@code pagesByTemplate} rows with Active Assembly links, opened from the
 * Page Templates library and the layout editor.
 */
export function PageTemplateUsagePanel({
  open,
  templateId,
  templateLabel,
  onClose,
  loadPages,
  pageSize = 10,
}: PageTemplateUsagePanelProps): React.ReactElement | null {
  const size = Math.max(1, Math.trunc(pageSize) || 10);
  const [startIndex, setStartIndex] = useState(1);
  const [result, setResult] = useState<PageTemplateUsageResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useDialogEscape(open, loading, onClose);
  // Keep Tab/Shift+Tab inside this aria-modal dialog and move initial
  // focus to the Close button (shared pattern, e.g. PageTemplateSitesDialog
  // post-#9720), so keyboard users cannot reach the background editor or
  // page-template library behind the drawer.
  useDialogFocusTrap(open, rootRef, closeRef);

  // The panel opens while the first page is still loading: at open time
  // every control is disabled, so the trap's initial-focus pass finds
  // nothing to focus and focus stays on the background opener. Once
  // loading settles, pull focus into the dialog if it escaped (or never
  // arrived) — the already-focused case is untouched.
  useEffect(() => {
    if (!open || loading) {
      return;
    }
    const root = rootRef.current;
    if (!root || root.contains(document.activeElement)) {
      return;
    }
    closeRef.current?.focus();
  }, [open, loading]);

  const load = useCallback(
    async (id: string, start: number): Promise<void> => {
      const requestId = ++requestIdRef.current;
      setLoading(true);
      setError(null);
      try {
        const loader: PageTemplateUsageLoader = loadPages ?? listPagesByTemplate;
        const next = await loader(id, {
          startIndex: start,
          maxResults: size,
          sortColumn: "name",
          sortOrder: "asc",
        });
        if (requestIdRef.current !== requestId) return;
        setResult(next);
      } catch (e: unknown) {
        if (requestIdRef.current !== requestId) return;
        setResult(null);
        setError(usageErrMsg(e));
      } finally {
        if (requestIdRef.current === requestId) {
          setLoading(false);
        }
      }
    },
    [loadPages, size],
  );

  // (Re)load the first page whenever the drawer opens for a template.
  useEffect(() => {
    if (!open || !templateId) {
      return;
    }
    setStartIndex(1);
    void load(templateId, 1);
  }, [open, templateId, load]);

  if (!open) {
    return null;
  }

  const pages = result?.pages ?? [];
  const totalCount = result?.totalCount ?? 0;
  const currentStart = result?.startIndex ?? startIndex;
  const hasPrev = currentStart > 1 && !loading;
  const hasNext = !loading && currentStart + size <= totalCount;

  const gotoPage = (start: number): void => {
    const clean = Math.max(1, Math.trunc(start) || 1);
    setStartIndex(clean);
    if (templateId) {
      void load(templateId, clean);
    }
  };

  return (
    <div
      ref={rootRef}
      style={overlayStyle}
      data-testid="design-layout-usage-panel"
      role="dialog"
      aria-modal="true"
      aria-labelledby="design-layout-usage-title"
    >
      <div style={panelStyle}>
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <h2 id="design-layout-usage-title" style={{ marginTop: 0 }}>
            {DESIGN_MSG.PT_USAGE_OPEN}
            {templateLabel ? ` — ${templateLabel}` : ""}
          </h2>
          <button
            ref={closeRef}
            type="button"
            data-testid="design-layout-usage-close"
            aria-label={DESIGN_MSG.DRAWER_CLOSE}
            disabled={loading}
            onClick={onClose}
            style={pagerButtonStyle}
          >
            {DESIGN_MSG.DRAWER_CLOSE}
          </button>
        </div>

        {loading ? (
          <div data-testid="design-layout-usage-loading">
            {DESIGN_MSG.PT_USAGE_LOADING}
          </div>
        ) : error ? (
          <div>
            <div
              role="alert"
              data-testid="design-layout-usage-error"
              style={{ color: catalogColors.error, marginBottom: 12 }}
            >
              {error}
            </div>
            <button
              type="button"
              data-testid="design-layout-usage-retry"
              onClick={() => {
                if (templateId) {
                  void load(templateId, startIndex);
                }
              }}
              style={pagerButtonStyle}
            >
              {DESIGN_MSG.PT_USAGE_RETRY}
            </button>
          </div>
        ) : result ? (
          <>
            <p data-testid="design-layout-usage-count">
              {DESIGN_MSG.PT_USAGE_COUNT.replace("{0}", String(totalCount))}
            </p>
            {pages.length === 0 ? (
              <div
                data-testid="design-layout-usage-empty"
                style={{ color: catalogColors.empty }}
              >
                {DESIGN_MSG.PT_USAGE_EMPTY}
              </div>
            ) : (
              <ul
                data-testid="design-layout-usage-list"
                style={{ listStyle: "none", margin: 0, padding: 0 }}
              >
                {pages.map((page, index) => {
                  const contentId = parseExplorerContentId(page.id);
                  const label = page.name || page.id;
                  return (
                    <li
                      key={`${page.id}-${index}`}
                      data-testid="design-layout-usage-row"
                      style={{ padding: "6px 0" }}
                    >
                      {contentId != null ? (
                        <a
                          href={buildAssemblyHostUrl(contentId)}
                          target={assemblyWindowName(contentId)}
                          rel="noopener"
                          data-testid="design-layout-usage-page-link"
                          aria-label={DESIGN_MSG.PT_USAGE_OPEN_PAGE_ARIA.replace(
                            "{0}",
                            label,
                          )}
                        >
                          {label}
                        </a>
                      ) : (
                        <span>{label}</span>
                      )}
                      {page.path ? (
                        <div
                          style={{
                            color: catalogColors.muted,
                            fontSize: "0.85rem",
                            fontFamily: "monospace",
                          }}
                        >
                          {page.path}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
            {totalCount > 0 ? (
              <div
                style={{
                  display: "flex",
                  gap: 8,
                  alignItems: "center",
                  marginTop: 12,
                }}
              >
                <button
                  type="button"
                  data-testid="design-layout-usage-prev"
                  disabled={!hasPrev}
                  onClick={() => gotoPage(currentStart - size)}
                  style={{
                    ...pagerButtonStyle,
                    ...(!hasPrev ? { opacity: 0.5, cursor: "not-allowed" } : {}),
                  }}
                >
                  {DESIGN_MSG.PT_USAGE_PREV}
                </button>
                <button
                  type="button"
                  data-testid="design-layout-usage-next"
                  disabled={!hasNext}
                  onClick={() => gotoPage(currentStart + size)}
                  style={{
                    ...pagerButtonStyle,
                    ...(!hasNext ? { opacity: 0.5, cursor: "not-allowed" } : {}),
                  }}
                >
                  {DESIGN_MSG.PT_USAGE_NEXT}
                </button>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
