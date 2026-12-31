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

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  extractRestErrorMessage,
  isApiError,
  isSessionRedirectError,
} from "../api/client";
import {
  assignPageTemplateToSites,
  createPageTemplateFromSource,
  deletePageTemplate,
  downloadPageTemplateXml,
  importPageTemplateXml,
  listPageTemplateSiteIds,
  listPageTemplateSites,
  listPageTemplates,
  loadPageTemplateLayout,
  type PageTemplateSiteOption,
  type PageTemplateSummary,
} from "../api/design/pageTemplateLayoutApi";
import { SimpleCatalogTable } from "../components/CatalogTable";
import { catalogColors } from "../developer/catalogStyles";
import { listPagesByTemplate } from "../api/design/pageTemplateUsageApi";
import { DESIGN_MSG } from "./messages";
import { PageTemplateCreateDialog } from "./PageTemplateCreateDialog";
import { PageTemplateDeleteDialog } from "./PageTemplateDeleteDialog";
import { PageTemplateUsagePanel } from "./PageTemplateUsagePanel";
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
  // Bumped on every metadata save made from the editor jump (#9663):
  // the mounted editor reconciles its sourceXml from it (Codex P1).
  const [editorMetadataRefreshKey, setEditorMetadataRefreshKey] = useState(0);
  // True from metadata-save start until it settles (#9663 round 3):
  // handed to the editor so persistence stays blocked across the
  // whole save → reconcile window with no gap.
  const [metadataSaving, setMetadataSaving] = useState(false);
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
  // Pre-delete affected-pages check (#9709): preview sample + total count.
  const [deleteAffectedCount, setDeleteAffectedCount] = useState<
    number | null
  >(null);
  const [deleteAffectedPages, setDeleteAffectedPages] = useState<
    { name: string; path: string }[]
  >([]);
  const [deleteAffectedLoading, setDeleteAffectedLoading] = useState(false);
  const [deleteAffectedError, setDeleteAffectedError] = useState(false);

  const [usageTarget, setUsageTarget] =
    useState<PageTemplateSummary | null>(null);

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

  const [exportBusyId, setExportBusyId] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  // Library search/filter (#9663): free-text match on name/id/label plus
  // a type filter (all / custom writable / read-only base). Client-side
  // only — the list endpoint already returns every template.
  const [layoutSearch, setLayoutSearch] = useState("");
  const [layoutTypeFilter, setLayoutTypeFilter] = useState<
    "all" | "custom" | "readonly-base"
  >("all");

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

  // Load the affected-pages preview when the delete dialog opens (#9709).
  // Failure degrades to the dialog's graceful fallback; it never blocks
  // deletion setup.
  useEffect(() => {
    const targetId = deleteTarget?.id ?? null;
    if (!targetId) {
      setDeleteAffectedCount(null);
      setDeleteAffectedPages([]);
      setDeleteAffectedLoading(false);
      setDeleteAffectedError(false);
      return;
    }
    let cancelled = false;
    setDeleteAffectedLoading(true);
    setDeleteAffectedError(false);
    setDeleteAffectedCount(null);
    setDeleteAffectedPages([]);
    listPagesByTemplate(targetId, { startIndex: 1, maxResults: 5 })
      .then((result) => {
        if (cancelled) return;
        setDeleteAffectedCount(result.totalCount);
        setDeleteAffectedPages(
          result.pages.map((page) => ({ name: page.name, path: page.path })),
        );
      })
      .catch(() => {
        if (cancelled) return;
        setDeleteAffectedError(true);
      })
      .finally(() => {
        if (!cancelled) setDeleteAffectedLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [deleteTarget]);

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

  const visibleItems = useMemo(() => {
    if (items == null) return [];
    const needle = layoutSearch.trim().toLowerCase();
    return items.filter((item) => {
      if (layoutTypeFilter === "custom" && item.readOnly) return false;
      if (layoutTypeFilter === "readonly-base" && !item.readOnly) return false;
      if (!needle) return true;
      return (
        item.name.toLowerCase().includes(needle) ||
        item.id.toLowerCase().includes(needle) ||
        (item.label || "").toLowerCase().includes(needle)
      );
    });
  }, [items, layoutSearch, layoutTypeFilter]);

  const selectedItem =
    items?.find((item) => item.id === selectedId) ?? null;

  const openSitesForSelected = useCallback(() => {
    if (!selectedItem || selectedItem.readOnly) return;
    setSitesTarget(selectedItem);
    setSitesError(null);
    void loadSites(selectedItem.id);
  }, [loadSites, selectedItem]);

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

  if (metadataId && !selectedId) {
    return (
      <PageTemplateMetadataPanel
        idOrName={metadataId}
        onBack={() => setMetadataId(null)}
      />
    );
  }

  if (selectedId) {
    // Editor -> Metadata/Sites (#9663): the editor stays mounted in the
    // same wrapper at the same tree position in both states (only the
    // wrapper hides), so React preserves its state across the jump —
    // unsaved layout edits survive both the metadata panel (rendered
    // behind/below it) and the sites dialog (rendered alongside). No
    // discard confirmation is needed for either jump and no edit is
    // ever dropped silently. The editor's own Back still uses the
    // dirty-confirm guard. From the list (no editor open) metadata
    // Back returns to the list as above. Read-only base templates show
    // a disabled Sites action (mirrors the list row) and never load
    // assignments. While the Sites dialog is open the editor wrapper
    // is inert as well as inactive, so its controls (incl. Save) are
    // unreachable behind the aria-modal dialog; the dialog's own
    // focus trap contains Tab in both the editor and list flows.
    return (
      <>
        <div
          style={metadataId ? { display: "none" } : undefined}
          inert={sitesTarget != null}
        >
          <PageTemplateLayoutEditor
            idOrName={selectedId}
            onBack={() => {
              setSelectedId(null);
              setMetadataId(null);
              reload();
            }}
            onOpenMetadata={() => setMetadataId(selectedId)}
            onOpenSites={selectedItem ? openSitesForSelected : undefined}
            metadataRefreshKey={editorMetadataRefreshKey}
            inactive={metadataId != null || sitesTarget != null}
            metadataSavePending={metadataSaving}
          />
        </div>
        {metadataId ? (
          <PageTemplateMetadataPanel
            idOrName={metadataId}
            onBack={() => {
              setMetadataId(null);
              setMetadataSaving(false);
            }}
            onSaved={() =>
              setEditorMetadataRefreshKey((n) => n + 1)
            }
            onSavingChange={setMetadataSaving}
          />
        ) : null}
        {sitesDialog}
        {notice ? (
          <div
            role="status"
            data-testid="design-layout-editor-sites-notice"
            style={{ color: "#276749", marginBottom: "8px" }}
          >
            {notice}
          </div>
        ) : null}
      </>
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
      affectedCount={deleteAffectedCount}
      affectedPages={deleteAffectedPages}
      affectedLoading={deleteAffectedLoading}
      affectedError={deleteAffectedError}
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

  const usagePanel = (
    <PageTemplateUsagePanel
      open={usageTarget != null}
      templateId={usageTarget?.id ?? null}
      templateLabel={usageTarget?.label || usageTarget?.name || ""}
      onClose={() => setUsageTarget(null)}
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

  const exportErrorBanner = exportError ? (
    <div
      role="alert"
      data-testid="design-layout-export-error"
      style={{ color: catalogColors.error, marginBottom: "8px" }}
    >
      {exportError}
    </div>
  ) : null;

  if (error) {
    return (
      <div data-testid="design-layout-panel">
        {toolbar}
        {noticeBanner}
        {exportErrorBanner}
        <div
          role="alert"
          data-testid="design-layout-list-error"
          style={{ color: catalogColors.error, marginBottom: "8px" }}
        >
          {error}
        </div>
        {createDialog}
        {deleteDialog}
        {usagePanel}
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
      {exportErrorBanner}
      <p
        data-testid="design-layout-list-hint"
        style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
      >
        {DESIGN_MSG.LAYOUT_LIST_HINT}
      </p>
      <div
        data-testid="design-layout-filter"
        style={{
          display: "flex",
          gap: 12,
          flexWrap: "wrap",
          alignItems: "end",
          marginBottom: 12,
        }}
      >
        <div>
          <label
            htmlFor="design-layout-search"
            style={{ display: "block", marginBottom: 4 }}
          >
            {DESIGN_MSG.LAYOUT_SEARCH_LABEL}
          </label>
          <input
            id="design-layout-search"
            data-testid="design-layout-search"
            type="search"
            aria-label={DESIGN_MSG.LAYOUT_SEARCH_LABEL}
            placeholder={DESIGN_MSG.LAYOUT_SEARCH_LABEL}
            value={layoutSearch}
            onChange={(e) => setLayoutSearch(e.target.value)}
            style={{
              padding: "7px",
              border: `1px solid ${catalogColors.softBorder}`,
              borderRadius: 4,
              font: "inherit",
              minWidth: 220,
            }}
          />
        </div>
        <div>
          <label
            htmlFor="design-layout-type-filter"
            style={{ display: "block", marginBottom: 4 }}
          >
            {DESIGN_MSG.LAYOUT_FILTER_LABEL}
          </label>
          <select
            id="design-layout-type-filter"
            data-testid="design-layout-type-filter"
            aria-label={DESIGN_MSG.LAYOUT_FILTER_LABEL}
            value={layoutTypeFilter}
            onChange={(e) =>
              setLayoutTypeFilter(
                e.target.value as "all" | "custom" | "readonly-base",
              )
            }
            style={{
              padding: "7px",
              border: `1px solid ${catalogColors.softBorder}`,
              borderRadius: 4,
              font: "inherit",
            }}
          >
            <option value="all">{DESIGN_MSG.LAYOUT_FILTER_ALL}</option>
            <option value="custom">{DESIGN_MSG.LAYOUT_FILTER_CUSTOM}</option>
            <option value="readonly-base">
              {DESIGN_MSG.LAYOUT_FILTER_READONLY_BASE}
            </option>
          </select>
        </div>
      </div>
      {items.length === 0 ? (
        <div
          data-testid="design-layout-empty"
          style={{ color: catalogColors.empty }}
        >
          {DESIGN_MSG.LAYOUT_LIST_EMPTY}
        </div>
      ) : visibleItems.length === 0 ? (
        <div
          role="status"
          data-testid="design-layout-filter-empty"
          style={{ color: catalogColors.empty }}
        >
          {DESIGN_MSG.LAYOUT_FILTER_EMPTY}
        </div>
      ) : (
        <SimpleCatalogTable
          tableTestId="design-layout-table"
          rowTestId="design-layout-row"
          columns={[
            DESIGN_MSG.FIELD_LABEL,
            DESIGN_MSG.FIELD_NAME,
            DESIGN_MSG.FIELD_ID,
            DESIGN_MSG.FIELD_DESCRIPTION,
            DESIGN_MSG.LAYOUT_COL_READONLY,
            DESIGN_MSG.TPL_COL_ACTIONS,
          ]}
          rows={visibleItems.map((item, index) => {
            const label = item.label || item.name || item.id;
            return {
              key: item.id,
              cells: [
                item.label || "—",
                {
                  content: item.name,
                  testId: `design-layout-row-name-${index}`,
                  style: { fontFamily: "monospace" },
                },
                {
                  content: item.id,
                  testId: `design-layout-row-id-${index}`,
                  style: { fontFamily: "monospace" },
                },
                {
                  content: item.description || "",
                  style: { color: catalogColors.muted },
                },
                item.readOnly ? DESIGN_MSG.LAYOUT_COL_READONLY : DESIGN_MSG.NONE,
                {
                  content: (
                    <>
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
                        title={
                          item.readOnly
                            ? DESIGN_MSG.PT_SITES_READONLY_HINT
                            : undefined
                        }
                        disabled={item.readOnly}
                        onClick={() => {
                          // Read-only base templates are assembly-library
                          // templates stored by a TEMPLATE-type GUID (0-4-N),
                          // not a site-filed legacy content id. Site assignment
                          // only applies to writable user templates: loading
                          // assignments for a base template fails server-side
                          // (PSItemSummaryService cannot load a non-legacy
                          // GUID) and logs server ERRORs (#9105).
                          if (item.readOnly) return;
                          setSitesTarget(item);
                          setSitesError(null);
                          void loadSites(item.id);
                        }}
                        style={{
                          ...actionButtonStyle,
                          ...(item.readOnly
                            ? { opacity: 0.5, cursor: "not-allowed" }
                            : {}),
                        }}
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
                        data-testid={`design-layout-usage-${index}`}
                        aria-label={DESIGN_MSG.PT_USAGE_ARIA.replace(
                          "{0}",
                          label,
                        )}
                        onClick={() => setUsageTarget(item)}
                        style={actionButtonStyle}
                      >
                        {DESIGN_MSG.PT_USAGE_OPEN}
                      </button>
                      <button
                        type="button"
                        data-testid={`design-layout-export-${index}`}
                        aria-label={DESIGN_MSG.PT_EXPORT_ARIA.replace(
                          "{0}",
                          label,
                        )}
                        disabled={exportBusyId != null}
                        onClick={() => {
                          setExportBusyId(item.id);
                          setExportError(null);
                          setNotice(null);
                          loadPageTemplateLayout(item.id)
                            .then((layout) => {
                              const filename =
                                downloadPageTemplateXml(layout);
                              setNotice(
                                DESIGN_MSG.PT_EXPORT_SUCCESS.replace(
                                  "{0}",
                                  filename,
                                ),
                              );
                            })
                            .catch((e: unknown) => {
                              setExportError(
                                listErrMsg(e, DESIGN_MSG.PT_EXPORT_ERROR),
                              );
                            })
                            .finally(() => {
                              setExportBusyId(null);
                            });
                        }}
                        style={{
                          ...actionButtonStyle,
                          ...(exportBusyId != null
                            ? { opacity: 0.5, cursor: "not-allowed" }
                            : {}),
                        }}
                      >
                        {DESIGN_MSG.PT_EXPORT}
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
                    </>
                  ),
                  style: { whiteSpace: "nowrap" },
                },
              ],
            };
          })}
        />
      )}
      {createDialog}
      {deleteDialog}
      {usagePanel}
      {sitesDialog}
      {importDialog}
    </div>
  );
}
