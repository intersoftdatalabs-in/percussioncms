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
import { isApiError } from "../api/client";
import { resolveTemplateObjectGuid } from "../api/displayFormatGuid";
import { copyTemplate, listTemplates, listVariantTemplates } from "../api/developer/assemblyApi";
import type {
  TemplateDetail,
  TemplateSummary,
  UserFolderNode,
} from "../api/developer/types";
import { listUserFolders } from "../api/developer/userFoldersApi";
import { captureDialogOpener } from "../architecture/useDialogEscape";
import { CatalogHint, CatalogStatus, SimpleCatalogTable } from "./CatalogTable";
import { CatalogSearchFilter, matchesCatalogQuery } from "./CatalogSearchFilter";
import { catalogColors, monoCell, mutedCell, openButtonStyle } from "./catalogStyles";
import {
  formatMissingTargetNotice,
  matchTargetRow,
  useDeveloperObjectTarget,
} from "./developerObjectTarget";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";
import { DeveloperSectionErrorBoundary } from "./DeveloperSectionErrorBoundary";
import { TemplateCopyDialog } from "./TemplateCopyDialog";
import { TemplateCreatePanel } from "./TemplateCreatePanel";
import { TemplateDetailPanel } from "./TemplateDetailPanel";
import { TemplateImportWizard } from "./TemplateImportWizard";
import { UserFolderAssignSelect, UserFolderBar } from "./UserFolderBar";
import {
  FOLDER_FILTER_ALL,
  buildItemFolderMap,
  findItemFolderGuid,
  matchesFolderFilter,
} from "./userFolders";

/** Open-key for detail route; null when the row is not selectable. */
function selectionKey(t: TemplateSummary): string | null {
  if (t.templateName) return t.templateName;
  if (t.templateId != null) return String(t.templateId);
  return null;
}

type SelectedTemplate = {
  idOrName: string;
  catalogGuid?: string;
};

export function TemplatesPanel(): React.ReactElement {
  const [items, setItems] = useState<TemplateSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<SelectedTemplate | "new" | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  /** AS-10 (#7494): legacy-variant filter; loads GET /services/templates/variants. */
  const [variantsOnly, setVariantsOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [copySource, setCopySource] = useState<string | null>(null);
  const [copyBusy, setCopyBusy] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [folderNodes, setFolderNodes] = useState<UserFolderNode[]>([]);
  const [selectedFolder, setSelectedFolder] = useState(FOLDER_FILTER_ALL);
  /** Pending cross-panel deep-link hand-off (#8179). */
  const objectTarget = useDeveloperObjectTarget("templates");
  const [targetNotice, setTargetNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!objectTarget || items == null) return;
    const match = matchTargetRow(items, objectTarget.objectId, selectionKey);
    if (match) {
      openTemplate(match);
    } else {
      setTargetNotice(formatMissingTargetNotice(objectTarget.objectId));
    }
    objectTarget.consume();
  }, [objectTarget, items]);

  const reloadFolders = useCallback(() => {
    return listUserFolders("templates")
      .then((nodes) => setFolderNodes(nodes))
      .catch(() => {
        // Non-fatal: keep catalog usable if folder service is unavailable
      });
  }, []);

  const reloadCatalog = useCallback(() => {
    setReloadToken((n) => n + 1);
    void reloadFolders();
  }, [reloadFolders]);

  useEffect(() => {
    void reloadFolders();
  }, [reloadFolders]);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setItems(null);
    (variantsOnly ? listVariantTemplates() : listTemplates())
      .then((list) => {
        if (!cancelled) setItems(list);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        // Leave items null so the failure reads as a named load error
        // (with Retry) instead of an empty catalog (#5994).
        setError(panelErrMsg(e, DEV_MSG.TPL_ERROR));
      });
    return () => {
      cancelled = true;
    };
  }, [reloadToken, variantsOnly]);

  const sorted = useMemo(() => {
    if (!items) return [];
    return [...items].sort((a, b) =>
      (a.templateLabel || a.templateName || "").localeCompare(
        b.templateLabel || b.templateName || "",
        undefined,
        { sensitivity: "base" },
      ),
    );
  }, [items]);

  const itemFolderMap = useMemo(() => buildItemFolderMap(folderNodes), [folderNodes]);

  const filtered = useMemo(
    () =>
      sorted.filter((t) => {
        if (
          !matchesCatalogQuery(
            [t.templateLabel, t.templateName, t.templateId, t.templateDescription],
            query,
          )
        ) {
          return false;
        }
        const openKey = selectionKey(t);
        const assigned = findItemFolderGuid(
          itemFolderMap,
          openKey,
          resolveTemplateObjectGuid(t),
        );
        return matchesFolderFilter(selectedFolder, assigned, folderNodes);
      }),
    [sorted, query, itemFolderMap, selectedFolder, folderNodes],
  );

  function openTemplate(t: TemplateSummary) {
    const idOrName = selectionKey(t);
    if (!idOrName) return;
    setSelected({
      idOrName,
      catalogGuid: resolveTemplateObjectGuid(t),
    });
  }

  function openDetail(detail: TemplateDetail | null): void {
    reloadCatalog();
    const idOrName = detail?.name?.trim();
    if (idOrName) {
      setSelected({
        idOrName,
        catalogGuid: resolveTemplateObjectGuid(detail) || undefined,
      });
    } else {
      setSelected(null);
    }
  }

  function copyErrMsg(err: unknown): string {
    if (isApiError(err)) {
      if (err.status === 409) return panelErrMsg(err, DEV_MSG.TPL_IMPORT_DUPLICATE);
      if (err.status === 400) return panelErrMsg(err, DEV_MSG.TPL_INVALID_NAME);
      if (err.status === 403) return panelErrMsg(err, DEV_MSG.TPL_WRITE_FORBIDDEN);
      if (err.status === 404) return panelErrMsg(err, DEV_MSG.TPL_EXPORT_NOT_FOUND);
    }
    return panelErrMsg(err, DEV_MSG.TPL_COPY_ERROR);
  }

  function requestCopy(ev: React.MouseEvent<HTMLElement>, source: string): void {
    if (!source || copyBusy) return;
    captureDialogOpener(ev.currentTarget);
    setCopyError(null);
    setCopySource(source);
  }

  function closeCopyDialog(): void {
    if (copyBusy) return;
    setCopySource(null);
    setCopyError(null);
  }

  async function submitCopy(targetName: string): Promise<void> {
    if (!copySource || copyBusy) return;
    setCopyBusy(true);
    setCopyError(null);
    try {
      const copied = await copyTemplate(copySource, targetName);
      setCopySource(null);
      openDetail(copied);
    } catch (err: unknown) {
      setCopyError(copyErrMsg(err));
    } finally {
      setCopyBusy(false);
    }
  }

  if (selected === "new") {
    return (
      <DeveloperSectionErrorBoundary
        label={DEV_MSG.TAB_TEMPLATES}
        testId="developer-tpl-panel-error"
      >
        <TemplateCreatePanel
          onBack={() => setSelected(null)}
          onCreated={(detail) => openDetail(detail)}
        />
      </DeveloperSectionErrorBoundary>
    );
  }

  if (selected) {
    return (
      <DeveloperSectionErrorBoundary
        label={DEV_MSG.TAB_TEMPLATES}
        testId="developer-tpl-panel-error"
      >
        <TemplateDetailPanel
          idOrName={selected.idOrName}
          catalogGuid={selected.catalogGuid}
          onBack={() => setSelected(null)}
          onSaved={() => reloadCatalog()}
          onCopied={(detail) => openDetail(detail)}
          onDeleted={() => {
            setSelected(null);
            reloadCatalog();
          }}
        />
      </DeveloperSectionErrorBoundary>
    );
  }

  return (
    <div data-testid="developer-tpl-panel">
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <CatalogHint>{DEV_MSG.TPL_HINT}</CatalogHint>
        <button
          type="button"
          data-testid="developer-tpl-new"
          onClick={() => setSelected("new")}
          style={{
            padding: "8px 14px",
            background: catalogColors.accent,
            color: "#fff",
            border: "none",
            borderRadius: "4px",
            cursor: "pointer",
          }}
        >
          {DEV_MSG.TPL_NEW}
        </button>
      </div>
      {targetNotice ? (
        <CatalogStatus testId="developer-object-target-notice">
          {targetNotice}
        </CatalogStatus>
      ) : null}
      {copySource ? (
        <TemplateCopyDialog
          sourceName={copySource}
          busy={copyBusy}
          error={copyError}
          onCancel={closeCopyDialog}
          onConfirm={(targetName) => void submitCopy(targetName)}
        />
      ) : null}
      <TemplateImportWizard onImported={() => reloadCatalog()} />
      <UserFolderBar
        domain="templates"
        testIdPrefix="developer-tpl"
        nodes={folderNodes}
        selectedFolder={selectedFolder}
        onSelectFolder={setSelectedFolder}
        onChanged={reloadFolders}
      />
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: "12px",
          margin: "8px 0",
        }}
      >
        <CatalogSearchFilter
          testId="developer-tpl-search"
          query={query}
          onQueryChange={setQuery}
        />
        <label
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            marginBottom: "12px",
            fontSize: "0.9rem",
          }}
        >
          <input
            type="checkbox"
            data-testid="developer-tpl-variants-only"
            checked={variantsOnly}
            onChange={(ev) => setVariantsOnly(ev.target.checked)}
          />
          {DEV_MSG.TPL_VARIANTS_ONLY}
        </label>
      </div>
      {error ? (
        <>
          <CatalogStatus testId="developer-tpl-error" error>
            {error}
          </CatalogStatus>
          <button
            type="button"
            data-testid="developer-tpl-retry"
            onClick={() => reloadCatalog()}
            style={{
              padding: "8px 14px",
              background: catalogColors.accent,
              color: "#fff",
              border: "none",
              borderRadius: "4px",
              cursor: "pointer",
            }}
          >
            {DEV_MSG.TPL_RETRY}
          </button>
        </>
      ) : items == null ? (
        <CatalogStatus testId="developer-tpl-loading">{DEV_MSG.TPL_LOADING}</CatalogStatus>
      ) : items.length === 0 ? (
        <CatalogStatus
          testId={
            variantsOnly ? "developer-tpl-variants-empty" : "developer-tpl-empty"
          }
        >
          {variantsOnly ? DEV_MSG.TPL_VARIANTS_EMPTY : DEV_MSG.TPL_EMPTY}
        </CatalogStatus>
      ) : (
        <SimpleCatalogTable
          tableTestId="developer-tpl-table"
          rowTestId="developer-tpl-row"
          columns={[
            DEV_MSG.TPL_COL_LABEL,
            DEV_MSG.TPL_COL_NAME,
            DEV_MSG.TPL_COL_ID,
            DEV_MSG.TPL_COL_DESCRIPTION,
            DEV_MSG.FOLDER_COL,
            DEV_MSG.TPL_COPY,
          ]}
          rows={filtered.map((t, index) => {
            const openKey = selectionKey(t);
            return {
              key: String(t.templateId ?? t.templateName ?? `tpl-${index}`),
              dataAttrs: openKey ? { "data-tpl-name": openKey } : undefined,
              cells: [
                <span key="open-wrap">
                  {openKey ? (
                    <button
                      key="open"
                      type="button"
                      style={openButtonStyle}
                      aria-label={`Open ${t.templateLabel || t.templateName || openKey}`}
                      data-testid="developer-tpl-catalog-label"
                      data-tpl-label={t.templateLabel || ""}
                      onClick={() => openTemplate(t)}
                    >
                      {t.templateLabel || "—"}
                    </button>
                  ) : (
                    t.templateLabel || "—"
                  )}{" "}
                  {t.variant === true ? (
                    <span
                      key="variant-badge"
                      data-testid="developer-tpl-variant-badge"
                      style={{
                        ...mutedCell,
                        border: "1px solid",
                        borderRadius: "4px",
                        padding: "0 4px",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {DEV_MSG.TPL_VARIANT_BADGE}
                    </span>
                  ) : null}
                </span>,
                <span key="n" style={monoCell}>
                  {t.templateName || "—"}
                </span>,
                <span key="i" style={monoCell}>
                  {t.templateId != null ? String(t.templateId) : "—"}
                </span>,
                <span
                  key="d"
                  style={mutedCell}
                  data-testid="developer-tpl-catalog-description"
                  data-tpl-name={t.templateName || ""}
                  data-tpl-description={t.templateDescription || ""}
                >
                  {t.templateDescription || ""}
                </span>,
                openKey ? (
                  <UserFolderAssignSelect
                    key="folder"
                    domain="templates"
                    testId={`developer-tpl-folder-assign-${index}`}
                    nodes={folderNodes}
                    objectKey={openKey}
                    objectGuid={resolveTemplateObjectGuid(t)}
                    objectName={t.templateLabel || t.templateName || openKey}
                    currentFolderGuid={findItemFolderGuid(
                      itemFolderMap,
                      openKey,
                      resolveTemplateObjectGuid(t),
                    )}
                    onMoved={reloadFolders}
                  />
                ) : (
                  <span key="folder-off">—</span>
                ),
                openKey ? (
                  <button
                    key="copy"
                    type="button"
                    data-testid="developer-tpl-copy"
                    data-tpl-name={openKey}
                    onClick={(ev) => requestCopy(ev, openKey)}
                  >
                    {DEV_MSG.TPL_COPY}
                  </button>
                ) : (
                  <span key="copy-off">—</span>
                ),
              ],
            };
          })}
        />
      )}
    </div>
  );
}
