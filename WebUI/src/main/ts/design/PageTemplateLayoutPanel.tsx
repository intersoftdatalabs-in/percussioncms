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

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  extractRestErrorMessage,
  isApiError,
  isSessionRedirectError,
} from "../api/client";
import {
  assignPageTemplateToSites,
  createPageTemplateFromSource,
  deletePageTemplate,
  importPageTemplateXml,
  listPageTemplateSiteIds,
  listPageTemplateSites,
  listPageTemplates,
  type PageTemplateSiteOption,
  type PageTemplateSummary,
} from "../api/design/pageTemplateLayoutApi";
import { catalogColors } from "../developer/catalogStyles";
import { DESIGN_MSG } from "./messages";
import { PageTemplateCreateDialog } from "./PageTemplateCreateDialog";
import { PageTemplateDeleteDialog } from "./PageTemplateDeleteDialog";
import { PageTemplateImportDialog } from "./PageTemplateImportDialog";
import { PageTemplateLayoutEditor } from "./PageTemplateLayoutEditor";
import { PageTemplateMetadataPanel } from "./PageTemplateMetadataPanel";
import { PageTemplateSitesDialog } from "./PageTemplateSitesDialog";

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

const actionButtonStyle: React.CSSProperties = {
  background: "transparent",
  border: `1px solid ${catalogColors.accent}`,
  color: catalogColors.accent,
  borderRadius: 4,
  padding: "4px 8px",
  cursor: "pointer",
  font: "inherit",
  marginRight: 4,
};

const dangerButtonStyle: React.CSSProperties = {
  ...actionButtonStyle,
  border: `1px solid ${catalogColors.error}`,
  color: catalogColors.error,
};

/**
 * Design SPA CM1 Page Template Layout tab (Phase D4 / G-10, issue #8395;
 * lifecycle slice issue #8540): list CM1 page templates, open one in the
 * region/widget/theme editor, and create/clone, delete, assign to sites,
 * edit HTML metadata, or import a template XML file.
 *
 * @param initialSelectedName pagemanagement template name to open in the
 *   layout editor once the list loads — the TemplateLibraryPanel
 *   synthesized-row jump (issue #8540). Unknown names leave the list
 *   rendered (no crash).
 */
export function PageTemplateLayoutPanel({
  initialSelectedName = null,
}: {
  initialSelectedName?: string | null;
} = {}): React.ReactElement {
  const [items, setItems] = useState<PageTemplateSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [metadataId, setMetadataId] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [createSeed, setCreateSeed] = useState<{
    name: string;
    sourceId: string;
  }>({ name: "", sourceId: "" });
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] =
    useState<PageTemplateSummary | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [sitesTarget, setSitesTarget] =
    useState<PageTemplateSummary | null>(null);
  const [sites, setSites] = useState<PageTemplateSiteOption[]>([]);
  const [selectedSiteIds, setSelectedSiteIds] = useState<string[]>([]);
  const [sitesLoading, setSitesLoading] = useState(false);
  const [sitesBusy, setSitesBusy] = useState(false);
  const [sitesError, setSitesError] = useState<string | null>(null);

  const [importOpen, setImportOpen] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const appliedFocusRef = useRef<string | null>(null);

  const reload = useCallback(() => {
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setItems(null);
    listPageTemplates()
      .then((list) => {
        if (!cancelled) setItems(list);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(listErrMsg(e, DESIGN_MSG.LAYOUT_LIST_ERROR));
        setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadTick]);

  // TemplateLibraryPanel jump (issue #8540): open the named template in
  // the layout editor once the list has loaded. Applied once per name so
  // Back navigation does not re-open it.
  useEffect(() => {
    if (
      !initialSelectedName ||
      items == null ||
      appliedFocusRef.current === initialSelectedName
    ) {
      return;
    }
    const wanted = initialSelectedName.toLowerCase();
    const match = items.find(
      (item) => item.name.toLowerCase() === wanted,
    );
    appliedFocusRef.current = initialSelectedName;
    if (match) {
      setSelectedId(match.id);
    }
  }, [initialSelectedName, items]);

  const loadSites = useCallback(
    async (templateId: string | null): Promise<boolean> => {
      setSitesLoading(true);
      setSitesError(null);
      try {
        const [allSites, assignedIds] = await Promise.all([
          listPageTemplateSites(),
          templateId
            ? listPageTemplateSiteIds(templateId)
            : Promise.resolve<string[]>([]),
        ]);
        setSites(allSites);
        setSelectedSiteIds(assignedIds);
        return true;
      } catch (e: unknown) {
        setSitesError(listErrMsg(e, DESIGN_MSG.PT_SITES_LOAD_ERROR));
        setSites([]);
        setSelectedSiteIds([]);
        return false;
      } finally {
        setSitesLoading(false);
      }
    },
    [],
  );

  if (metadataId) {
    return (
      <PageTemplateMetadataPanel
        idOrName={metadataId}
        onBack={() => setMetadataId(null)}
      />
    );
  }

  if (selectedId) {
    return (
      <PageTemplateLayoutEditor
        idOrName={selectedId}
        onBack={() => {
          setSelectedId(null);
          reload();
        }}
      />
    );
  }

  const toolbar = (
    <div
      style={{
        display: "flex",
        gap: 8,
        flexWrap: "wrap",
        marginBottom: 12,
      }}
    >
      <button
        type="button"
        data-testid="design-layout-create"
        aria-label={DESIGN_MSG.PT_CREATE_ARIA}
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
          setCreateSeed({ name: "", sourceId: "" });
          setCreateError(null);
          // Load sites before opening so the dialog's site picker has its
          // default ready (a fast submit must not race the site list).
          void loadSites(null).then((ok) => {
            if (!ok) setCreateError(DESIGN_MSG.PT_SITES_LOAD_ERROR);
            setCreateOpen(true);
          });
        }}
      >
        {DESIGN_MSG.PT_CREATE}
      </button>
      <button
        type="button"
        data-testid="design-layout-import"
        aria-label={DESIGN_MSG.PT_IMPORT_ARIA}
        style={actionButtonStyle}
        onClick={() => {
          setImportError(null);
          void loadSites(null).then((ok) => {
            if (!ok) setImportError(DESIGN_MSG.PT_SITES_LOAD_ERROR);
            setImportOpen(true);
          });
        }}
      >
        {DESIGN_MSG.PT_IMPORT}
      </button>
    </div>
  );

  const createDialog = (
    <PageTemplateCreateDialog
      open={createOpen}
      busy={createBusy}
      error={createError}
      sources={items ?? []}
      initialName={createSeed.name}
      initialSourceId={createSeed.sourceId}
      sites={sites}
      onCancel={() => {
        if (!createBusy) setCreateOpen(false);
      }}
      onSubmit={({ name, sourceTemplateId, siteId }) => {
        setCreateBusy(true);
        setCreateError(null);
        // The pagemanagement create clones site-less; user templates are
        // discovered per site folder, so assign the chosen site right
        // away or the clone would not appear in the list (issue #8540).
        createPageTemplateFromSource(name, sourceTemplateId)
          .then((created) =>
            assignPageTemplateToSites(created.id, created.name, [siteId]),
          )
          .then(() => {
            setCreateOpen(false);
            reload();
          })
          .catch((e: unknown) => {
            setCreateError(listErrMsg(e, DESIGN_MSG.PT_CREATE_ERROR));
          })
          .finally(() => {
            setCreateBusy(false);
          });
      }}
    />
  );

  const deleteDialog = (
    <PageTemplateDeleteDialog
      open={deleteTarget != null}
      busy={deleteBusy}
      error={deleteError}
      label={deleteTarget?.label || deleteTarget?.name || ""}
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
        deletePageTemplate(deleteTarget.id)
          .then(() => {
            setDeleteTarget(null);
            reload();
          })
          .catch((e: unknown) => {
            setDeleteError(listErrMsg(e, DESIGN_MSG.PT_DELETE_ERROR));
          })
          .finally(() => {
            setDeleteBusy(false);
          });
      }}
    />
  );

  const sitesDialog = (
    <PageTemplateSitesDialog
      open={sitesTarget != null}
      busy={sitesBusy}
      loading={sitesLoading}
      error={sitesError}
      label={sitesTarget?.label || sitesTarget?.name || ""}
      sites={sites}
      selectedSiteIds={selectedSiteIds}
      onToggle={(siteId, checked) => {
        setSelectedSiteIds((prev) =>
          checked
            ? [...new Set([...prev, siteId])]
            : prev.filter((id) => id !== siteId),
        );
      }}
      onCancel={() => {
        if (!sitesBusy) {
          setSitesTarget(null);
          setSitesError(null);
        }
      }}
      onSave={() => {
        if (!sitesTarget) return;
        setSitesBusy(true);
        setSitesError(null);
        assignPageTemplateToSites(
          sitesTarget.id,
          sitesTarget.name,
          selectedSiteIds,
        )
          .then(() => {
            setNotice(
              DESIGN_MSG.PT_SITES_SAVED.replace(
                "{0}",
                sitesTarget.label || sitesTarget.name,
              ),
            );
            setSitesTarget(null);
          })
          .catch((e: unknown) => {
            setSitesError(listErrMsg(e, DESIGN_MSG.PT_SITES_ERROR));
          })
          .finally(() => {
            setSitesBusy(false);
          });
      }}
    />
  );

  const importDialog = (
    <PageTemplateImportDialog
      open={importOpen}
      busy={importBusy}
      error={importError}
      sites={sites}
      onCancel={() => {
        if (!importBusy) setImportOpen(false);
      }}
      onSubmit={({ siteId, file }) => {
        setImportBusy(true);
        setImportError(null);
        importPageTemplateXml(siteId, file)
          .then((importedName) => {
            setImportOpen(false);
            setNotice(
              DESIGN_MSG.PT_IMPORT_SUCCESS.replace("{0}", importedName),
            );
            reload();
          })
          .catch((e: unknown) => {
            setImportError(listErrMsg(e, DESIGN_MSG.PT_IMPORT_ERROR));
          })
          .finally(() => {
            setImportBusy(false);
          });
      }}
    />
  );

  const noticeBanner = notice ? (
    <div
      role="status"
      data-testid="design-layout-notice"
      style={{ color: "#276749", marginBottom: "8px" }}
    >
      {notice}
    </div>
  ) : null;

  if (error) {
    return (
      <div data-testid="design-layout-panel">
        {toolbar}
        {noticeBanner}
        <div
          role="alert"
          data-testid="design-layout-list-error"
          style={{ color: catalogColors.error, marginBottom: "8px" }}
        >
          {error}
        </div>
        {createDialog}
        {deleteDialog}
        {sitesDialog}
        {importDialog}
      </div>
    );
  }

  if (items == null) {
    return (
      <div
        data-testid="design-layout-list-loading"
        style={{ color: catalogColors.muted }}
      >
        {DESIGN_MSG.LAYOUT_LIST_LOADING}
      </div>
    );
  }

  return (
    <div data-testid="design-layout-panel">
      {toolbar}
      {noticeBanner}
      <p
        data-testid="design-layout-list-hint"
        style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
      >
        {DESIGN_MSG.LAYOUT_LIST_HINT}
      </p>
      {items.length === 0 ? (
        <div
          data-testid="design-layout-empty"
          style={{ color: catalogColors.empty }}
        >
          {DESIGN_MSG.LAYOUT_LIST_EMPTY}
        </div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table
            data-testid="design-layout-table"
            style={{
              width: "100%",
              borderCollapse: "collapse",
              fontSize: "0.95rem",
            }}
          >
            <thead>
              <tr style={{ borderBottom: `1px solid ${catalogColors.headerBorder}` }}>
                <th style={{ padding: "8px", textAlign: "left" }}>
                  {DESIGN_MSG.FIELD_LABEL}
                </th>
                <th style={{ padding: "8px", textAlign: "left" }}>
                  {DESIGN_MSG.FIELD_NAME}
                </th>
                <th style={{ padding: "8px", textAlign: "left" }}>
                  {DESIGN_MSG.FIELD_ID}
                </th>
                <th style={{ padding: "8px", textAlign: "left" }}>
                  {DESIGN_MSG.FIELD_DESCRIPTION}
                </th>
                <th style={{ padding: "8px", textAlign: "left" }}>
                  {DESIGN_MSG.LAYOUT_COL_READONLY}
                </th>
                <th style={{ padding: "8px", textAlign: "left" }}>
                  {DESIGN_MSG.TPL_COL_ACTIONS}
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, index) => {
                const label = item.label || item.name || item.id;
                return (
                  <tr
                    key={item.id}
                    data-testid={`design-layout-row-${index}`}
                    style={{ borderBottom: `1px solid ${catalogColors.softBorder}` }}
                  >
                    <td style={{ padding: "8px" }}>{item.label || "—"}</td>
                    <td
                      style={{
                        padding: "8px",
                        fontFamily: "monospace",
                      }}
                      data-testid={`design-layout-row-name-${index}`}
                    >
                      {item.name}
                    </td>
                    <td
                      style={{ padding: "8px", fontFamily: "monospace" }}
                      data-testid={`design-layout-row-id-${index}`}
                    >
                      {item.id}
                    </td>
                    <td
                      style={{ padding: "8px", color: catalogColors.muted }}
                    >
                      {item.description || ""}
                    </td>
                    <td style={{ padding: "8px" }}>
                      {item.readOnly ? DESIGN_MSG.LAYOUT_COL_READONLY : DESIGN_MSG.NONE}
                    </td>
                    <td style={{ padding: "8px", whiteSpace: "nowrap" }}>
                      <button
                        type="button"
                        data-testid={`design-layout-open-${index}`}
                        aria-label={DESIGN_MSG.LAYOUT_OPEN_ARIA.replace(
                          "{0}",
                          label,
                        )}
                        onClick={() => setSelectedId(item.id)}
                        style={actionButtonStyle}
                      >
                        {DESIGN_MSG.LAYOUT_OPEN}
                      </button>
                      <button
                        type="button"
                        data-testid={`design-layout-clone-${index}`}
                        aria-label={DESIGN_MSG.PT_CLONE_ARIA.replace(
                          "{0}",
                          label,
                        )}
                        onClick={() => {
                          setCreateSeed({
                            name: `${item.name}.copy`,
                            sourceId: item.id,
                          });
                          setCreateError(null);
                          void loadSites(null).then((ok) => {
                            if (!ok) {
                              setCreateError(DESIGN_MSG.PT_SITES_LOAD_ERROR);
                            }
                            setCreateOpen(true);
                          });
                        }}
                        style={actionButtonStyle}
                      >
                        {DESIGN_MSG.PT_CLONE}
                      </button>
                      <button
                        type="button"
                        data-testid={`design-layout-sites-${index}`}
                        aria-label={DESIGN_MSG.PT_SITES_ARIA.replace(
                          "{0}",
                          label,
                        )}
                        onClick={() => {
                          setSitesTarget(item);
                          setSitesError(null);
                          void loadSites(item.id);
                        }}
                        style={actionButtonStyle}
                      >
                        {DESIGN_MSG.PT_SITES}
                      </button>
                      <button
                        type="button"
                        data-testid={`design-layout-metadata-${index}`}
                        aria-label={DESIGN_MSG.PT_METADATA_ARIA.replace(
                          "{0}",
                          label,
                        )}
                        onClick={() => setMetadataId(item.id)}
                        style={actionButtonStyle}
                      >
                        {DESIGN_MSG.PT_METADATA}
                      </button>
                      <button
                        type="button"
                        data-testid={`design-layout-delete-${index}`}
                        aria-label={DESIGN_MSG.PT_DELETE_ARIA.replace(
                          "{0}",
                          label,
                        )}
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteTarget(item);
                        }}
                        style={dangerButtonStyle}
                      >
                        {DESIGN_MSG.PT_DELETE}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {createDialog}
      {deleteDialog}
      {sitesDialog}
      {importDialog}
    </div>
  );
}
