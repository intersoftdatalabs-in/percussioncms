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

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useSpaBootstrap } from "../app/bootstrap/BootstrapContext";
import { isApiError } from "../api/client";
import {
  createPipelineApplication,
  importPipelineNativeIr,
  listApplications,
} from "../api/developer/pipelinesApi";
import {
  importPipelineApplication,
  importPipelineBundle,
  invalidPipelineApplicationImportName,
  isPipelineBundleFilename,
  pipelineApplicationNameFromDesignXml,
  pipelineBundleNameFromFilename,
  rewritePipelineApplicationXmlName,
} from "../api/developer/pipelineImportExport";
import type { ApplicationDetail, ApplicationSummary } from "../api/developer/types";
import { CatalogHint, CatalogStatus, SimpleCatalogTable } from "./CatalogTable";
import {
  formatMissingTargetNotice,
  matchTargetRow,
  useDeveloperObjectTarget,
} from "./developerObjectTarget";
import {
  DeveloperCreateWizardShell,
  type DeveloperCreateWizardStep,
} from "./DeveloperCreateWizardShell";
import {
  catalogColors,
  errorAlert,
  monoCell,
  mutedCell,
  mutedMonoCell,
  openButtonStyle,
} from "./catalogStyles";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";
import { PipelineDetailPanel } from "./PipelineDetailPanel";

/**
 * P0.6 / P0.6b — classic XML Application catalog + read-only detail.
 */

/** Create-flow wizard steps for the XML-application import (#7720, parent #1690). */
const PIPE_IMPORT_STEPS: readonly DeveloperCreateWizardStep[] = [
  { id: "file", title: DEV_MSG.PIPE_IMPORT_FILE },
  { id: "name", title: DEV_MSG.PIPE_IMPORT_NAME },
];

/** Keep a loaded catalog when a later list GET fails (#4384). */
export function retainCatalogOnListError<T>(prev: T[] | null): T[] {
  return prev ?? [];
}

async function readFileText(file: File): Promise<string> {
  if (typeof file.text === "function") {
    return file.text();
  }
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () =>
      reject(reader.error ?? new Error("Could not read the selected file"));
    reader.readAsText(file);
  });
}

/**
 * Read a bundle zip as bytes for {@code POST /services/pipelines/importBundle}.
 * The File System Access shape ({@code arrayBuffer}) is preferred; the
 * FileReader fallback covers older engines.
 */
async function readFileBytes(file: File): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof file.arrayBuffer === "function") {
    return new Uint8Array(await file.arrayBuffer());
  }
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (result instanceof ArrayBuffer) {
        resolve(new Uint8Array(result));
        return;
      }
      reject(new Error("Could not read the selected bundle file"));
    };
    reader.onerror = () =>
      reject(reader.error ?? new Error("Could not read the selected bundle file"));
    reader.readAsArrayBuffer(file);
  });
}

function pipeImportErrMsg(err: unknown, isBundle = false): string {
  if (isApiError(err) && err.status === 400) {
    return panelErrMsg(err, isBundle ? DEV_MSG.PIPE_IMPORT_BUNDLE_INVALID : DEV_MSG.PIPE_IMPORT_INVALID);
  }
  if (isApiError(err) && err.status === 409) {
    return panelErrMsg(err, DEV_MSG.PIPE_IMPORT_DUPLICATE);
  }
  if (isApiError(err) && err.status === 403) {
    return DEV_MSG.PIPE_IMPORT_EXPORT_FORBIDDEN;
  }
  if (
    err instanceof Error &&
    /pipeline application design XML|missing name|design XML is required|bundle/i.test(err.message)
  ) {
    return panelErrMsg(err, isBundle ? DEV_MSG.PIPE_IMPORT_BUNDLE_INVALID : DEV_MSG.PIPE_IMPORT_INVALID);
  }
  return panelErrMsg(err, DEV_MSG.PIPE_IMPORT_ERROR);
}

export function PipelinesPanel(): React.ReactElement {
  const { isAdmin } = useSpaBootstrap();
  const [items, setItems] = useState<ApplicationSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  /** Staged import payload: XML text for design imports, bytes for bundle zips. */
  const [importXml, setImportXml] = useState("");
  const [importZip, setImportZip] = useState<Uint8Array<ArrayBuffer> | null>(null);
  const [importFileName, setImportFileName] = useState("");
  const [importName, setImportName] = useState("");
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  /** Visible wizard step for the import flow (file first, #7720). */
  const [importStep, setImportStep] = useState(0);
  // Remount key for the native file input: reset() must drop the DOM
  // selection too, otherwise re-picking the same file fires no change
  // event and Continue stays disabled (mirrors TemplateImportWizard).
  const [importFileKey, setImportFileKey] = useState(0);
  const [createName, setCreateName] = useState("");
  const [createDesc, setCreateDesc] = useState("");
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createNotice, setCreateNotice] = useState<string | null>(null);
  /** Native IR JSON import (APP-05, #8406): pasted pipeline-ir-v1 document text. */
  const [irImportJson, setIrImportJson] = useState("");
  const [irImportBusy, setIrImportBusy] = useState(false);
  const [irImportError, setIrImportError] = useState<string | null>(null);
  const [irImportNotice, setIrImportNotice] = useState<string | null>(null);
  // Generation guard: reset() while a file read is pending must invalidate
  // the late completion, otherwise it repopulates the cleared wizard.
  const importReadGen = useRef(0);

  async function refresh(): Promise<void> {
    try {
      const list = await listApplications();
      setItems(list);
    } catch (e: unknown) {
      setError(panelErrMsg(e, DEV_MSG.PIPE_ERROR));
      // Keep a previously loaded catalog (#4384) instead of wiping to empty.
      setItems((prev) => retainCatalogOnListError(prev));
    }
  }

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const list = await listApplications();
        if (!cancelled) setItems(list);
      } catch (e: unknown) {
        if (cancelled) return;
        setError(panelErrMsg(e, DEV_MSG.PIPE_ERROR));
        // Keep a previously loaded catalog (#4384) instead of wiping to empty.
        setItems((prev) => retainCatalogOnListError(prev));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function onImportFileChange(file: File | null): Promise<void> {
    const gen = importReadGen.current;
    setImportError(null);
    setImportNotice(null);
    if (!file) {
      setImportXml("");
      setImportZip(null);
      setImportFileName("");
      return;
    }
    if (isPipelineBundleFilename(file.name)) {
      try {
        const bytes = await readFileBytes(file);
        if (gen !== importReadGen.current) {
          return;
        }
        setImportXml("");
        setImportZip(bytes);
        setImportFileName(file.name);
        const fromBundle = pipelineBundleNameFromFilename(file.name);
        if (fromBundle && !importName.trim()) {
          setImportName(fromBundle);
        }
      } catch (e: unknown) {
        if (gen !== importReadGen.current) {
          return;
        }
        setImportXml("");
        setImportZip(null);
        setImportFileName("");
        setImportError(panelErrMsg(e, DEV_MSG.PIPE_IMPORT_ERROR));
      }
      return;
    }
    try {
      const text = await readFileText(file);
      if (gen !== importReadGen.current) {
        return;
      }
      setImportXml(text);
      setImportZip(null);
      setImportFileName(file.name);
      const fromXml = pipelineApplicationNameFromDesignXml(text);
      if (fromXml && !importName.trim()) {
        setImportName(fromXml);
      }
    } catch (e: unknown) {
      if (gen !== importReadGen.current) {
        return;
      }
      setImportXml("");
      setImportZip(null);
      setImportFileName("");
      setImportError(panelErrMsg(e, DEV_MSG.PIPE_IMPORT_ERROR));
    }
  }

  /** Wizard exit: clear the in-progress import and return to the file step. */
  function resetImport(): void {
    if (importBusy) {
      return;
    }
    importReadGen.current += 1;
    setImportXml("");
    setImportZip(null);
    setImportFileName("");
    setImportName("");
    setImportError(null);
    setImportNotice(null);
    setImportStep(0);
    setImportFileKey((k) => k + 1);
  }

  async function handleImport(): Promise<void> {
    setImportError(null);
    setImportNotice(null);
    const name = importName.trim();
    if (name) {
      const invalid = invalidPipelineApplicationImportName(name);
      if (invalid) {
        setImportError(DEV_MSG.PIPE_IMPORT_BAD_NAME);
        return;
      }
    }
    const zip = importZip;
    if (!zip) {
      const body = importXml.trim();
      if (!body) {
        setImportError(DEV_MSG.PIPE_IMPORT_NO_FILE);
        return;
      }
      setImportBusy(true);
      try {
        const payload = name ? rewritePipelineApplicationXmlName(body, name) : body;
        const created: ApplicationDetail = await importPipelineApplication(payload);
        setImportNotice(
          created?.name ? `${DEV_MSG.PIPE_IMPORTED} ${created.name}` : DEV_MSG.PIPE_IMPORTED,
        );
        setImportXml("");
        setImportZip(null);
        setImportFileName("");
        setImportName("");
        await refresh();
      } catch (e: unknown) {
        setImportError(pipeImportErrMsg(e));
      } finally {
        setImportBusy(false);
      }
      return;
    }
    setImportBusy(true);
    try {
      const created: ApplicationDetail = await importPipelineBundle(zip, name || undefined);
      setImportNotice(
        created?.name ? `${DEV_MSG.PIPE_IMPORTED} ${created.name}` : DEV_MSG.PIPE_IMPORTED,
      );
      setImportXml("");
      setImportZip(null);
      setImportFileName("");
      setImportName("");
      await refresh();
    } catch (e: unknown) {
      setImportError(pipeImportErrMsg(e, true));
    } finally {
      setImportBusy(false);
    }
  }

  // Step 0 (file) may advance once a design XML file or bundle zip has been read; the
  // final step keeps the caller's own Import action so its testid is stable.
  const canAdvanceImport = importXml.trim().length > 0 || importZip != null;

  async function handleCreateBlank(): Promise<void> {
    if (createBusy) return;
    const trimmedName = createName.trim();
    if (!trimmedName || invalidPipelineApplicationImportName(trimmedName)) {
      setCreateError(DEV_MSG.PIPE_CREATE_BAD_NAME);
      setCreateNotice(null);
      return;
    }
    setCreateBusy(true);
    setCreateError(null);
    setCreateNotice(null);
    try {
      const created = await createPipelineApplication({
        name: trimmedName,
        description: createDesc.trim() || undefined,
      });
      setCreateName("");
      setCreateDesc("");
      setCreateNotice(
        created.name ? `${DEV_MSG.PIPE_CREATED} (${created.name})` : DEV_MSG.PIPE_CREATED,
      );
      await refresh();
    } catch (err) {
      if (isApiError(err) && err.status === 409) {
        setCreateError(DEV_MSG.PIPE_CREATE_DUPLICATE);
      } else {
        setCreateError(panelErrMsg(err, DEV_MSG.PIPE_CREATE_ERROR));
      }
    } finally {
      setCreateBusy(false);
    }
  }

  async function handleImportNativeIr(): Promise<void> {
    const json = irImportJson.trim();
    if (!json) {
      setIrImportError(DEV_MSG.PIPE_IR_IMPORT_EMPTY);
      setIrImportNotice(null);
      return;
    }
    setIrImportBusy(true);
    setIrImportError(null);
    setIrImportNotice(null);
    try {
      const created = await importPipelineNativeIr(json);
      setIrImportJson("");
      setIrImportNotice(
        created.name ? `${DEV_MSG.PIPE_IR_IMPORTED} (${created.name})` : DEV_MSG.PIPE_IR_IMPORTED,
      );
      await refresh();
    } catch (err) {
      if (isApiError(err) && err.status === 409) {
        setIrImportError(DEV_MSG.PIPE_IMPORT_DUPLICATE);
      } else {
        setIrImportError(panelErrMsg(err, DEV_MSG.PIPE_IR_IMPORT_ERROR));
      }
    } finally {
      setIrImportBusy(false);
    }
  }

  const irImportSection = isAdmin ? (
    <section
      data-testid="developer-pipe-ir-import"
      style={{
        marginBottom: "16px",
        padding: "12px",
        border: `1px solid ${catalogColors.softBorder}`,
        borderRadius: "4px",
      }}
    >
      <h3 style={{ fontSize: "1rem", margin: "0 0 4px" }}>{DEV_MSG.PIPE_IR_IMPORT}</h3>
      <p style={{ color: catalogColors.muted, fontSize: "0.9rem", margin: "0 0 8px" }}>
        {DEV_MSG.PIPE_IR_IMPORT_HINT}
      </p>
      <textarea
        aria-label={DEV_MSG.PIPE_IR_IMPORT}
        data-testid="developer-pipe-ir-import-json"
        value={irImportJson}
        disabled={irImportBusy}
        onChange={(e) => setIrImportJson(e.target.value)}
        rows={8}
        style={{ width: "100%", font: "inherit", marginBottom: "8px" }}
      />
      <button
        type="button"
        data-testid="developer-pipe-ir-import-submit"
        disabled={irImportBusy}
        onClick={() => void handleImportNativeIr()}
        style={openButtonStyle}
      >
        {irImportBusy ? DEV_MSG.PIPE_IR_IMPORTING : DEV_MSG.PIPE_IR_IMPORT_SUBMIT}
      </button>
      {irImportNotice ? (
        <div role="status" data-testid="developer-pipe-ir-import-notice" style={{ marginTop: "8px" }}>
          {irImportNotice}
        </div>
      ) : null}
      {irImportError ? (
        <div role="alert" data-testid="developer-pipe-ir-import-error" style={{ ...errorAlert, marginTop: "8px" }}>
          {irImportError}
        </div>
      ) : null}
    </section>
  ) : null;

  const createSection = isAdmin ? (
    <section
      data-testid="developer-pipe-create"
      style={{
        marginBottom: "16px",
        padding: "12px",
        border: `1px solid ${catalogColors.softBorder}`,
        borderRadius: "4px",
      }}
    >
      <h3 style={{ fontSize: "1rem", margin: "0 0 4px" }}>{DEV_MSG.PIPE_CREATE_SECTION}</h3>
      <p style={{ color: catalogColors.muted, fontSize: "0.9rem", margin: "0 0 8px" }}>
        {DEV_MSG.PIPE_CREATE_HINT}
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
        <label style={{ fontSize: "0.9rem" }}>
          {DEV_MSG.PIPE_CREATE_NAME}:{" "}
          <input
            type="text"
            data-testid="developer-pipe-create-name"
            placeholder={DEV_MSG.PIPE_CREATE_NAME_PLACEHOLDER}
            value={createName}
            disabled={createBusy}
            onChange={(e) => setCreateName(e.target.value)}
            style={{ padding: "6px", font: "inherit" }}
          />
        </label>
        <label style={{ fontSize: "0.9rem" }}>
          {DEV_MSG.PIPE_CREATE_DESC}:{" "}
          <input
            type="text"
            data-testid="developer-pipe-create-desc"
            placeholder={DEV_MSG.PIPE_CREATE_DESC_PLACEHOLDER}
            value={createDesc}
            disabled={createBusy}
            onChange={(e) => setCreateDesc(e.target.value)}
            style={{ padding: "6px", font: "inherit" }}
          />
        </label>
        <button
          type="button"
          data-testid="developer-pipe-create-submit"
          disabled={createBusy}
          onClick={() => void handleCreateBlank()}
          style={openButtonStyle}
        >
          {createBusy ? DEV_MSG.PIPE_CREATING : DEV_MSG.PIPE_CREATE_SUBMIT}
        </button>
      </div>
      {createNotice ? (
        <div role="status" data-testid="developer-pipe-create-notice" style={{ marginTop: "8px" }}>
          {createNotice}
        </div>
      ) : null}
      {createError ? (
        <div
          role="alert"
          data-testid="developer-pipe-create-error"
          style={{ ...errorAlert, marginTop: "8px" }}
        >
          {createError}
        </div>
      ) : null}
    </section>
  ) : null;

  const importSection =
    isAdmin ? (
      <section
        data-testid="developer-pipe-import"
        style={{
          marginBottom: "16px",
          padding: "12px",
          border: `1px solid ${catalogColors.softBorder}`,
          borderRadius: "4px",
        }}
      >
        <h3 style={{ fontSize: "1rem", margin: "0 0 4px" }}>{DEV_MSG.PIPE_IMPORT_SECTION}</h3>
        <p style={{ color: catalogColors.muted, fontSize: "0.9rem", margin: "0 0 8px" }}>
          {DEV_MSG.PIPE_IMPORT_HINT}
        </p>
        <DeveloperCreateWizardShell
          testIdPrefix="developer-pipe-import"
          title={DEV_MSG.PIPE_IMPORT_SECTION}
          titleTestId="developer-pipe-import-title"
          exitLabel={DEV_MSG.CATALOG_CONFIRM_CANCEL}
          exitTestId="developer-pipe-import-exit"
          exitAriaLabel={DEV_MSG.CATALOG_CONFIRM_CANCEL}
          onExit={resetImport}
          steps={PIPE_IMPORT_STEPS}
          stepIndex={importStep}
          onStepChange={setImportStep}
          canAdvance={canAdvanceImport}
          busy={importBusy}
          alerts={
            <>
              {importNotice ? (
                <div
                  role="status"
                  data-testid="developer-pipe-import-notice"
                  style={{ marginTop: "8px" }}
                >
                  {importNotice}
                </div>
              ) : null}
              {importError ? (
                <div
                  role="alert"
                  data-testid="developer-pipe-import-error"
                  style={{ ...errorAlert, marginTop: "8px" }}
                >
                  {importError}
                </div>
              ) : null}
            </>
          }
        >
          {importStep === 0 ? (
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "8px",
                alignItems: "center",
              }}
            >
              <label style={{ fontSize: "0.9rem" }}>
                {DEV_MSG.PIPE_IMPORT_FILE}:{" "}
                <input
                  key={importFileKey}
                  type="file"
                  accept=".xml,.zip,application/xml,text/xml,application/zip"
                  data-testid="developer-pipe-import-file"
                  aria-label={DEV_MSG.PIPE_IMPORT_FILE}
                  disabled={importBusy}
                  onChange={(e) => void onImportFileChange(e.target.files?.[0] ?? null)}
                />
              </label>
              {importFileName ? (
                <p
                  data-testid="developer-pipe-import-filename"
                  style={{ color: catalogColors.muted, fontSize: "0.85rem", margin: "8px 0 0" }}
                >
                  {importFileName}
                </p>
              ) : null}
            </div>
          ) : (
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "8px",
                alignItems: "center",
              }}
            >
              <label style={{ fontSize: "0.9rem" }}>
                {DEV_MSG.PIPE_IMPORT_NAME}:{" "}
                <input
                  type="text"
                  data-testid="developer-pipe-import-name"
                  placeholder={
                    importZip != null
                      ? DEV_MSG.PIPE_IMPORT_NAME_BUNDLE_PLACEHOLDER
                      : DEV_MSG.PIPE_IMPORT_NAME_PLACEHOLDER
                  }
                  value={importName}
                  disabled={importBusy}
                  onChange={(e) => setImportName(e.target.value)}
                  style={{ padding: "6px", font: "inherit" }}
                />
              </label>
              <button
                type="button"
                data-testid="developer-pipe-import-submit"
                disabled={importBusy}
                onClick={() => void handleImport()}
                style={openButtonStyle}
              >
                {importBusy ? DEV_MSG.PIPE_IMPORTING : DEV_MSG.PIPE_IMPORT_SUBMIT}
              </button>
              {importFileName ? (
                <p
                  data-testid="developer-pipe-import-filename"
                  style={{ color: catalogColors.muted, fontSize: "0.85rem", margin: "8px 0 0" }}
                >
                  {importFileName}
                </p>
              ) : null}
            </div>
          )}
        </DeveloperCreateWizardShell>
      </section>
    ) : null;

  const sorted = useMemo(() => {
    if (!items) return [];
    return [...items].sort((a, b) =>
      (a.name || "").localeCompare(b.name || "", undefined, { sensitivity: "base" }),
    );
  }, [items]);

  /** Pending cross-panel deep-link hand-off (#8179): match by app name. */
  const objectTarget = useDeveloperObjectTarget("pipelines");
  const [targetNotice, setTargetNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!objectTarget || items == null) return;
    const match = matchTargetRow(
      items,
      objectTarget.objectId,
      (app) => app.name || (app.id != null ? String(app.id) : null),
    );
    if (match && (match.name || match.id != null)) {
      setSelected(match.name || String(match.id));
    } else {
      setTargetNotice(formatMissingTargetNotice(objectTarget.objectId));
    }
    objectTarget.consume();
  }, [objectTarget, items]);

  if (selected) {
    return (
      <PipelineDetailPanel
        idOrName={selected}
        onBack={() => setSelected(null)}
        onDeleted={(name) => {
          // Row drops only after a successful delete — no refetch, no optimistic removal.
          setItems((prev) =>
            prev == null ? prev : prev.filter((row) => row.name !== name),
          );
          setSelected(null);
        }}
      />
    );
  }

  if (error && (items == null || items.length === 0))
    return (
      <CatalogStatus testId="developer-pipe-error" error>
        {error}
      </CatalogStatus>
    );
  if (items == null)
    return (
      <CatalogStatus testId="developer-pipe-loading">{DEV_MSG.PIPE_LOADING}</CatalogStatus>
    );
  if (items.length === 0)
    return (
      <div data-testid="developer-pipe-panel">
        {createSection}
        {importSection}
        {irImportSection}
        {targetNotice ? (
          <CatalogStatus testId="developer-object-target-notice">
            {targetNotice}
          </CatalogStatus>
        ) : null}
        <CatalogStatus testId="developer-pipe-empty">{DEV_MSG.PIPE_EMPTY}</CatalogStatus>
      </div>
    );

  return (
    <div data-testid="developer-pipe-panel">
      {createSection}
      {importSection}
      {irImportSection}
      <CatalogHint>{DEV_MSG.PIPE_HINT}</CatalogHint>
      {targetNotice ? (
        <CatalogStatus testId="developer-object-target-notice">
          {targetNotice}
        </CatalogStatus>
      ) : null}
      <SimpleCatalogTable
        tableTestId="developer-pipe-table"
        rowTestId="developer-pipe-row"
        columns={[
          DEV_MSG.PIPE_COL_NAME,
          DEV_MSG.PIPE_COL_ID,
          DEV_MSG.PIPE_COL_TYPE,
          DEV_MSG.PIPE_COL_ENABLED,
          DEV_MSG.PIPE_COL_ROOT,
          DEV_MSG.PIPE_COL_DESCRIPTION,
        ]}
        rows={sorted.map((app, index) => {
          const openKey = app.name || (app.id != null ? String(app.id) : "");
          const interactive = openKey.length > 0;
          return {
            key: String(app.id ?? app.name ?? `pipe-${index}`),
            onClick: interactive ? () => setSelected(openKey) : undefined,
            cells: [
              interactive ? (
                <button
                  key="open"
                  type="button"
                  data-testid="developer-pipe-open"
                  data-pipe-name={app.name || openKey}
                  aria-label={`Open ${app.name || openKey}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelected(openKey);
                  }}
                  style={{ ...openButtonStyle, fontFamily: "monospace" }}
                >
                  {app.name || "—"}
                </button>
              ) : (
                <span key="n" style={monoCell}>
                  {app.name || "—"}
                </span>
              ),
              <span key="i" style={monoCell}>
                {app.id != null ? String(app.id) : "—"}
              </span>,
              app.appType || "—",
              app.enabled == null ? "—" : app.enabled ? DEV_MSG.YES : DEV_MSG.NO,
              <span key="r" style={mutedMonoCell}>
                {app.appRoot || ""}
              </span>,
              <span key="d" style={mutedCell}>
                {app.description || ""}
              </span>,
            ],
          };
        })}
      />
    </div>
  );
}
