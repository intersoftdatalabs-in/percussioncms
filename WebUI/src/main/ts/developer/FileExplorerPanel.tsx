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
import {
  downloadFileExplorerFile,
  getFileExplorerContent,
  listFileExplorerChildren,
  listFileExplorerRoots,
  parentFileExplorerPath,
  type FileExplorerContent,
  type FileExplorerEntry,
  type FileExplorerRoot,
} from "../api/developer/fileExplorerApi";
import { CatalogHint, CatalogStatus, SimpleCatalogTable } from "./CatalogTable";
import { backButton, catalogColors, monoCell, mutedCell, openButtonStyle } from "./catalogStyles";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";

function formatSize(size: number | undefined, directory: boolean): string {
  if (directory || size == null) return "—";
  return String(size);
}

function crumbStyle(active: boolean): React.CSSProperties {
  return {
    ...openButtonStyle,
    textDecoration: active ? "none" : "underline",
    fontWeight: active ? 600 : 400,
    cursor: active ? "default" : "pointer",
    color: active ? catalogColors.text : catalogColors.accent,
  };
}

/**
 * Browser download for a File Explorer preview (blob URL on an `<a download>`,
 * same pattern as ApplicationFileDetailPanel). `revokeObjectURL` releases the
 * blob after the click. Stale in-flight downloads (the user switched or closed
 * the file meanwhile) resolve `isCurrent() === false` and must not touch the
 * newly shown preview's busy/error state.
 */
async function downloadPreviewFile(
  rootId: string,
  entry: FileExplorerEntry,
  isCurrent: () => boolean,
  setDownloading: (busy: boolean) => void,
  setError: (message: string | null) => void,
): Promise<void> {
  setDownloading(true);
  setError(null);
  try {
    const { bytes, contentType } = await downloadFileExplorerFile(
      rootId,
      entry.relativePath,
    );
    if (!isCurrent()) return;
    const blob = new Blob([bytes], {
      type: contentType || "application/octet-stream",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = entry.name || entry.relativePath.split("/").pop() || "file-explorer-download";
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch (err: unknown) {
    if (isCurrent()) {
      setError(panelErrMsg(err, DEV_MSG.FE_DOWNLOAD_ERROR));
    }
  } finally {
    if (isCurrent()) {
      setDownloading(false);
    }
  }
}

function FilePreviewPane(props: {
  rootId: string;
  entry: FileExplorerEntry;
  preview: FileExplorerContent | null;
  loading: boolean;
  error: string | null;
  downloadError: string | null;
  downloading: boolean;
  onClose: () => void;
  onDownload: () => void;
}): React.ReactElement {
  const { entry, preview, loading, error, downloadError, downloading, onClose, onDownload } = props;
  const isBinary = preview != null && preview.binary === true;
  const isTruncated = preview != null && preview.truncated === true && !isBinary;
  const previewText = preview?.content ?? "";
  const previewBytes =
    previewText && typeof TextEncoder !== "undefined"
      ? new TextEncoder().encode(previewText).length
      : previewText.length;
  return (
    <section
      data-testid="developer-fe-preview"
      data-fe-path={entry.relativePath}
      aria-label={DEV_MSG.FE_PREVIEW_TITLE}
      style={{
        marginTop: "16px",
        border: `1px solid ${catalogColors.softBorder}`,
        borderRadius: "6px",
        padding: "12px",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "8px",
          marginBottom: "8px",
        }}
      >
        <strong data-testid="developer-fe-preview-title">
          {DEV_MSG.FE_PREVIEW_TITLE}:{" "}
          <span style={monoCell}>{entry.relativePath}</span>
        </strong>
        <button
          type="button"
          data-testid="developer-fe-preview-close"
          onClick={onClose}
          style={backButton}
        >
          {DEV_MSG.FE_PREVIEW_CLOSE}
        </button>
      </div>
      {loading ? (
        <CatalogStatus testId="developer-fe-preview-loading">
          {DEV_MSG.FE_PREVIEW_LOADING}
        </CatalogStatus>
      ) : error ? (
        <CatalogStatus testId="developer-fe-preview-error" error>
          {error}
        </CatalogStatus>
      ) : preview == null ? null : (
        <>
          {isBinary ? (
            <CatalogHint>
              <span data-testid="developer-fe-preview-binary">
                {DEV_MSG.FE_PREVIEW_BINARY}
              </span>
            </CatalogHint>
          ) : null}
          {isTruncated ? (
            <CatalogHint>
              <span data-testid="developer-fe-preview-truncated">
                {DEV_MSG.FE_PREVIEW_TRUNCATED.replace("{0}", String(previewBytes)).replace(
                  "{1}",
                  String(preview.size ?? "?"),
                )}
              </span>
            </CatalogHint>
          ) : null}
          {!isBinary ? (
            previewText ? (
              <pre
                data-testid="developer-fe-preview-content"
                style={{
                  ...monoCell,
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word",
                  maxHeight: "480px",
                  overflow: "auto",
                  border: `1px solid ${catalogColors.rowBorder}`,
                  padding: "8px",
                  borderRadius: "4px",
                }}
              >
                {previewText}
              </pre>
            ) : (
              <CatalogStatus testId="developer-fe-preview-empty">
                {DEV_MSG.FE_PREVIEW_EMPTY_TEXT}
              </CatalogStatus>
            )
          ) : null}
          <div style={{ marginTop: "8px", display: "flex", gap: "8px" }}>
            <button
              type="button"
              data-testid="developer-fe-download"
              data-fe-path={entry.relativePath}
              disabled={downloading}
              onClick={onDownload}
              style={openButtonStyle}
            >
              {downloading ? DEV_MSG.FE_DOWNLOADING : DEV_MSG.FE_DOWNLOAD}
            </button>
          </div>
          {downloadError ? (
            <CatalogStatus testId="developer-fe-download-error" error>
              {downloadError}
            </CatalogStatus>
          ) : null}
        </>
      )}
    </section>
  );
}

/**
 * Developer File Explorer — read-only allow-listed browse (#4326).
 * Distinct from Server Configs (SY-02) and application CMS files (SY-05).
 */
export function FileExplorerPanel(): React.ReactElement {
  const [roots, setRoots] = useState<FileExplorerRoot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<FileExplorerRoot | null>(null);
  const [relPath, setRelPath] = useState("");
  const [entries, setEntries] = useState<FileExplorerEntry[] | null>(null);
  const [childrenError, setChildrenError] = useState<string | null>(null);
  const [previewEntry, setPreviewEntry] = useState<FileExplorerEntry | null>(null);
  const [preview, setPreview] = useState<FileExplorerContent | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  // Monotonic preview request id: a stale in-flight preview (e.g. started on a
  // file that was then closed) must not overwrite the current pane.
  const previewSeq = useRef(0);

  useEffect(() => {
    let cancelled = false;
    listFileExplorerRoots()
      .then((list) => {
        if (!cancelled) setRoots(list);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(panelErrMsg(e, DEV_MSG.FE_ERROR));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selected) {
      setEntries(null);
      setChildrenError(null);
      return;
    }
    let cancelled = false;
    setEntries(null);
    setChildrenError(null);
    listFileExplorerChildren(selected.id, relPath)
      .then((list) => {
        if (!cancelled) setEntries(list);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setChildrenError(panelErrMsg(e, DEV_MSG.FE_CHILDREN_ERROR));
      });
    return () => {
      cancelled = true;
    };
  }, [selected, relPath]);

  useEffect(() => {
    if (!selected || !previewEntry) {
      previewSeq.current += 1;
      setPreview(null);
      setPreviewError(null);
      setDownloadError(null);
      setDownloading(false);
      setPreviewLoading(false);
      return;
    }
    let cancelled = false;
    const mySeq = previewSeq.current + 1;
    previewSeq.current = mySeq;
    const rootId = selected.id;
    const target = previewEntry;
    setPreview(null);
    setPreviewError(null);
    setDownloadError(null);
    setDownloading(false);
    setPreviewLoading(true);
    getFileExplorerContent(rootId, target.relativePath)
      .then((result) => {
        if (cancelled || previewSeq.current !== mySeq) return;
        setPreview(result);
        setPreviewLoading(false);
      })
      .catch((e: unknown) => {
        if (cancelled || previewSeq.current !== mySeq) return;
        setPreview(null);
        setPreviewLoading(false);
        setPreviewError(panelErrMsg(e, DEV_MSG.FE_PREVIEW_ERROR));
      });
    return () => {
      cancelled = true;
    };
  }, [selected, previewEntry]);

  const sortedRoots = useMemo(() => {
    if (!roots) return [];
    return [...roots].sort((a, b) =>
      a.displayName.localeCompare(b.displayName, undefined, { sensitivity: "base" }),
    );
  }, [roots]);

  const sortedEntries = useMemo(() => {
    if (!entries) return [];
    return [...entries].sort((a, b) => {
      if (a.directory !== b.directory) return a.directory ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    });
  }, [entries]);

  const pathCrumbs = useMemo(
    () => relPath.split("/").filter((p) => p.length > 0),
    [relPath],
  );

  if (error) {
    return (
      <CatalogStatus testId="developer-fe-error" error>
        {error}
      </CatalogStatus>
    );
  }
  if (roots == null) {
    return (
      <CatalogStatus testId="developer-fe-loading">{DEV_MSG.FE_LOADING}</CatalogStatus>
    );
  }

  if (selected) {
    return (
      <div data-testid="developer-fe-browse" data-fe-root={selected.id}>
        <button
          type="button"
          data-testid="developer-fe-back-roots"
          onClick={() => {
            setSelected(null);
            setRelPath("");
            setPreviewEntry(null);
          }}
          style={backButton}
        >
          {DEV_MSG.FE_BACK_ROOTS}
        </button>
        <CatalogHint>{DEV_MSG.FE_BROWSE_HINT}</CatalogHint>
        <nav
          aria-label={DEV_MSG.FE_BREADCRUMB}
          data-testid="developer-fe-breadcrumb"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "6px",
            marginBottom: "12px",
            fontSize: "0.95rem",
          }}
        >
          <button
            type="button"
            data-testid="developer-fe-crumb-root"
            onClick={() => {
              setRelPath("");
              setPreviewEntry(null);
            }}
            style={crumbStyle(relPath === "")}
          >
            {selected.displayName}
          </button>
          {pathCrumbs.map((seg, i) => {
            const target = pathCrumbs.slice(0, i + 1).join("/");
            const last = i === pathCrumbs.length - 1;
            return (
              <React.Fragment key={target}>
                <span aria-hidden="true" style={mutedCell}>
                  /
                </span>
                <button
                  type="button"
                  data-testid={`developer-fe-crumb-${i}`}
                  data-fe-path={target}
                  disabled={last}
                  onClick={() => {
                    if (!last) {
                      setRelPath(target);
                      setPreviewEntry(null);
                    }
                  }}
                  style={crumbStyle(last)}
                >
                  {seg}
                </button>
              </React.Fragment>
            );
          })}
        </nav>
        {relPath ? (
          <button
            type="button"
            data-testid="developer-fe-up"
            onClick={() => {
              setRelPath(parentFileExplorerPath(relPath));
              setPreviewEntry(null);
            }}
            style={{ ...backButton, marginBottom: "12px" }}
          >
            {DEV_MSG.FE_UP}
          </button>
        ) : null}
        {childrenError ? (
          <CatalogStatus testId="developer-fe-children-error" error>
            {childrenError}
          </CatalogStatus>
        ) : entries == null ? (
          <CatalogStatus testId="developer-fe-children-loading">
            {DEV_MSG.FE_CHILDREN_LOADING}
          </CatalogStatus>
        ) : sortedEntries.length === 0 ? (
          <CatalogStatus testId="developer-fe-children-empty">
            {DEV_MSG.FE_CHILDREN_EMPTY}
          </CatalogStatus>
        ) : (
          <SimpleCatalogTable
            tableTestId="developer-fe-children-table"
            rowTestId="developer-fe-child-row"
            columns={[
              DEV_MSG.FE_COL_NAME,
              DEV_MSG.FE_COL_TYPE,
              DEV_MSG.FE_COL_SIZE,
            ]}
            rows={sortedEntries.map((e) => ({
              key: e.relativePath,
              dataAttrs: {
                "data-fe-name": e.name,
                "data-fe-path": e.relativePath,
                "data-fe-dir": e.directory ? "true" : "false",
              },
              onClick: e.directory
                ? () => {
                    setRelPath(e.relativePath);
                    setPreviewEntry(null);
                  }
                : undefined,
              cells: [
                e.directory ? (
                  <button
                    key="n"
                    type="button"
                    data-testid="developer-fe-open-dir"
                    data-fe-path={e.relativePath}
                    aria-label={`${DEV_MSG.FE_OPEN_DIR} ${e.name}`}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      setRelPath(e.relativePath);
                      setPreviewEntry(null);
                    }}
                    style={openButtonStyle}
                  >
                    {e.name}
                  </button>
                ) : (
                  <button
                    key="n"
                    type="button"
                    data-testid="developer-fe-open-file"
                    data-fe-path={e.relativePath}
                    aria-label={`${DEV_MSG.FE_OPEN_FILE} ${e.name}`}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      setPreviewEntry(e);
                    }}
                    style={openButtonStyle}
                  >
                    {e.name}
                  </button>
                ),
                <span key="t" style={mutedCell}>
                  {e.directory ? DEV_MSG.FE_TYPE_DIR : DEV_MSG.FE_TYPE_FILE}
                </span>,
                <span key="s" style={monoCell}>
                  {formatSize(e.size, e.directory)}
                </span>,
              ],
            }))}
          />
        )}
        {previewEntry ? (
          <FilePreviewPane
            rootId={selected.id}
            entry={previewEntry}
            preview={preview}
            loading={previewLoading}
            error={previewError}
            downloadError={downloadError}
            downloading={downloading}
            onClose={() => setPreviewEntry(null)}
            onDownload={() => {
              const seq = previewSeq.current;
              void downloadPreviewFile(
                selected.id,
                previewEntry,
                () => previewSeq.current === seq,
                setDownloading,
                setDownloadError,
              );
            }}
          />
        ) : null}
      </div>
    );
  }

  if (sortedRoots.length === 0) {
    return (
      <div data-testid="developer-fe-panel">
        <CatalogHint>{DEV_MSG.FE_HINT}</CatalogHint>
        <CatalogStatus testId="developer-fe-empty">{DEV_MSG.FE_EMPTY}</CatalogStatus>
      </div>
    );
  }

  return (
    <div data-testid="developer-fe-panel">
      <CatalogHint>{DEV_MSG.FE_HINT}</CatalogHint>
      <SimpleCatalogTable
        tableTestId="developer-fe-roots-table"
        rowTestId="developer-fe-root-row"
        columns={[
          DEV_MSG.FE_COL_DISPLAY,
          DEV_MSG.FE_COL_ID,
          DEV_MSG.FE_COL_EXISTS,
        ]}
        rows={sortedRoots.map((r) => ({
          key: r.id,
          dataAttrs: { "data-fe-root": r.id },
          onClick: () => {
            setRelPath("");
            setSelected(r);
          },
          cells: [
            <button
              key="open"
              type="button"
              data-testid="developer-fe-open-root"
              data-fe-root={r.id}
              aria-label={`${DEV_MSG.FE_OPEN_ROOT} ${r.displayName}`}
              onClick={(ev) => {
                ev.stopPropagation();
                setRelPath("");
                setSelected(r);
              }}
              style={openButtonStyle}
            >
              {r.displayName}
            </button>,
            <span key="id" style={monoCell}>
              {r.id}
            </span>,
            <span key="ex" style={mutedCell}>
              {r.exists === false ? DEV_MSG.FE_MISSING : DEV_MSG.FE_PRESENT}
            </span>,
          ],
        }))}
      />
    </div>
  );
}
