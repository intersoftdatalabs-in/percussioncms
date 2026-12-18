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

/**
 * ContentBrowser — embeddable navigate / search / select dialog
 * (feature 992-react-content-explorer US2 + #2793 SearchPanel host).
 *
 * <p>Hosts call {@code window.PercModernUI.mount(el, "ContentBrowser", props)}
 * to render a dialog with a folder tree on the left, a list of items
 * (with pagination) on the right, and a {@link ReducedActions} action bar
 * for create-folder / rename / move / copy / delete when the host is in
 * select mode. On confirm, the component calls
 * {@code onConfirm(selectionResult)}; on cancel, {@code onCancel()}.</p>
 *
 * <p>When {@code enableSearch} is true, the shared {@link SearchPanel} is
 * mounted (same catalog + free-text + saved-search execute clients as the
 * product Explorer shell — no new REST). Open selects the hit for confirm;
 * Reveal navigates the tree/list to the result's parent folder.</p>
 *
 * <p>The component reuses {@code ExplorerTree} + {@code DetailList} +
 * {@code ReducedActions} + {@code SearchPanel} from the
 * {@code contentExplorer/} module. The selection filter is applied
 * client-side (defense in depth; the server is authoritative on AuthZ).</p>
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ExplorerTree,
  normalizeExplorerTreePathKey,
} from "../contentExplorer/ExplorerTree";
import { DetailList } from "../contentExplorer/DetailList";
import { ReducedActions } from "../contentExplorer/ReducedActions";
import {
  defaultReducedActionHandlers,
  type ReducedActionHandlers,
} from "../contentExplorer/ReducedActions";
import { SearchPanel } from "../contentExplorer/SearchPanel";
import { EXPLORER_MSG } from "../contentExplorer/messages";
import { message } from "../i18n/message";
import { canRead, isFolder } from "../contentExplorer/selection";
import type {
  PSItemProperties,
  PSPathItem,
  PreviewInfo,
  SelectionItem,
  SelectionResult,
} from "../api/contentExplorer/types";
import type { ContentBrowserProps } from "./types";
import {
  appendUniqueById,
  selectionItemFromSearchResult,
  toSelectionItem,
} from "./selectionHelpers";
import { passesFilters } from "./passesFilters";
import {
  isContentBrowserPathBrowsableWithinRoots,
  isContentBrowserPathWithinRoots,
  resolveContentBrowserRootPath,
  resolveContentBrowserRoots,
} from "./roots";
import { resolveContentBrowserPreview } from "./preview";
import {
  errorStateStyle,
  shellStyle,
  actionButtonStyle,
} from "../contentExplorer/styles";

/** CSS-only styling for the dialog chrome (re-uses the explorer shell layout). */
const dialogStyleBase: React.CSSProperties = {
  ...shellStyle,
  border: "1px solid #999",
  minWidth: 720,
  minHeight: 360,
  background: "#fff",
  position: "relative",
  padding: 0,
};

const searchPanelHostStyle: React.CSSProperties = {
  gridArea: "search",
  borderTop: "1px solid #ddd",
  padding: 8,
  background: "#fcfcfc",
  maxHeight: "36vh",
  overflow: "auto",
};

const headerStyle: React.CSSProperties = {
  gridArea: "header",
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 12,
  padding: "10px 14px",
  borderBottom: "1px solid #ddd",
  background: "#f7f7f7",
};

const footerStyle: React.CSSProperties = {
  gridArea: "footer",
  display: "flex",
  alignItems: "center",
  justifyContent: "flex-end",
  gap: 8,
  padding: "10px 14px",
  borderTop: "1px solid #ddd",
  background: "#fafafa",
};

const titleStyle: React.CSSProperties = {
  margin: 0,
  fontSize: "1rem",
  fontWeight: 600,
};

const previewPaneStyle: React.CSSProperties = {
  gridArea: "preview",
  borderTop: "1px solid #ddd",
  padding: 8,
  background: "#fcfcfc",
  minHeight: 160,
  display: "flex",
  flexDirection: "column",
  gap: 6,
};

const previewFrameStyle: React.CSSProperties = {
  width: "100%",
  height: 220,
  border: "1px solid #ddd",
  background: "#fff",
};

const previewPlaceholderStyle: React.CSSProperties = {
  fontSize: "0.9rem",
  color: "#555",
};

/** US2 (T042) TMX keys — fallback to the key when I18N is unavailable. */
const BROWSER_MSG = {
  TITLE: "perc.ui.contentBrowser@Content Browser",
  CONFIRM: "perc.ui.contentBrowser@Confirm",
  CANCEL: "perc.ui.contentBrowser@Cancel",
  EMPTY: "perc.ui.contentBrowser@No items selected",
  TYPE_MISMATCH: "perc.ui.contentBrowser@Selected item type is not allowed",
  CATEGORY_MISMATCH: "perc.ui.contentBrowser@Selected item category is not allowed",
  SEARCH_REGION: "perc.ui.contentBrowser@Search",
  PREVIEW_REGION: "perc.ui.contentBrowser@Preview",
  PREVIEW_EMPTY: "perc.ui.contentBrowser@Select an item to preview",
  PREVIEW_LOADING: "perc.ui.contentBrowser@Loading preview",
};

export const ContentBrowser: React.FC<ContentBrowserProps> = (props) => {
  const {
    mode = "select",
    multiSelect = false,
    allowFolderSelect = true,
    allowItemSelect = true,
    allowedTypes = null,
    allowedCategories = null,
    initialPath = null,
    roots,
    enableSearch = false,
    search: searchTransport,
    listSavedSearches,
    executeSavedSearch,
    enablePreview = true,
    previewTemplate = null,
    title = null,
    onConfirm,
    onCancel,
    onPreviewChange,
    onError,
  } = props;

  const rootPaths = useMemo(() => resolveContentBrowserRoots(roots), [roots]);
  const isBrowsablePath = useCallback(
    (path: string | null | undefined) =>
      isContentBrowserPathBrowsableWithinRoots(path, rootPaths),
    [rootPaths],
  );
  const isSelectablePath = useCallback(
    (path: string | null | undefined) =>
      isContentBrowserPathWithinRoots(path, rootPaths),
    [rootPaths],
  );
  const isBrowsableItem = useCallback(
    (item: Pick<PSPathItem, "path" | "folderPath">) =>
      isBrowsablePath(item.path) || isBrowsablePath(item.folderPath),
    [isBrowsablePath],
  );
  const isSelectableItem = useCallback(
    (item: Pick<PSPathItem, "path" | "folderPath">) =>
      isSelectablePath(item.path) || isSelectablePath(item.folderPath),
    [isSelectablePath],
  );
  const rowFilter = useCallback(
    (item: PSPathItem) => isBrowsableItem(item),
    [isBrowsableItem],
  );
  const resolvedInitialPath = useMemo(
    () => resolveContentBrowserRootPath(roots, initialPath),
    [roots, initialPath],
  );
  const [folderPath, setFolderPath] = useState<string | null>(
    resolvedInitialPath,
  );
  const [folderItem, setFolderItem] = useState<PSPathItem | null>(null);
  const [focusedItem, setFocusedItem] = useState<PSPathItem | null>(null);
  const [selected, setSelected] = useState<SelectionItem[]>([]);
  const [selectedPathMeta, setSelectedPathMeta] = useState<
    Record<string, PSPathItem>
  >({});
  const [preview, setPreview] = useState<PreviewInfo | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const titleText = title ?? message(BROWSER_MSG.TITLE);

  useEffect(() => {
    setFolderPath(resolvedInitialPath);
    setFolderItem(null);
    setFocusedItem(null);
  }, [resolvedInitialPath]);

  const dialogStyle = useMemo<React.CSSProperties>(() => {
    const rows = ["auto", "1fr"];
    const areas = ["header header", "tree list"];
    if (enablePreview) {
      rows.push("auto");
      areas.push("preview preview");
    }
    if (enableSearch) {
      rows.push("auto");
      areas.push("search search");
    }
    rows.push("auto");
    areas.push("footer footer");
    return {
      ...dialogStyleBase,
      gridTemplateRows: rows.join(" "),
      gridTemplateAreas: areas.map((area) => `"${area}"`).join(" "),
    };
  }, [enableSearch, enablePreview]);

  const rememberPathItem = useCallback((item: PSPathItem) => {
    const key = toSelectionItem(item).id;
    setSelectedPathMeta((prev) => {
      if (prev[key] === item) {
        return prev;
      }
      return { ...prev, [key]: item };
    });
  }, []);

  // Select mode helpers — single vs multi. Multi is a controlled list.
  const isSelected = useCallback(
    (id: string | undefined) => {
      if (!id) return false;
      return selected.some((s) => s.id === id);
    },
    [selected],
  );

  const toggleSelect = useCallback(
    (item: PSPathItem) => {
      if (mode !== "select") return;
      if (!isSelectableItem(item)) return;
      // Apply filters client-side; reject the toggle if it doesn't match.
      if (!passesFilters(item, allowedTypes, allowedCategories)) {
        setError(message(BROWSER_MSG.TYPE_MISMATCH));
        return;
      }
      const folder = isFolder(item);
      if (folder && !allowFolderSelect) return;
      if (!folder && !allowItemSelect) return;
      const sel = toSelectionItem(item);
      rememberPathItem(item);
      setSelected((prev) => {
        if (multiSelect) {
          return isSelected(sel.id)
            ? prev.filter((s) => s.id !== sel.id)
            : [...prev, sel];
        }
        return [sel];
      });
    },
    [
      mode,
      allowedTypes,
      allowedCategories,
      allowFolderSelect,
      allowItemSelect,
      multiSelect,
      isSelected,
      rememberPathItem,
      isSelectableItem,
    ],
  );

  const handleToggleSelectItem = useCallback(
    (item: PSPathItem, next: boolean) => {
      if (mode !== "select") return;
      const sel = toSelectionItem(item);
      if (!next) {
        setSelected((prev) => prev.filter((s) => s.id !== sel.id));
        return;
      }
      if (!passesFilters(item, allowedTypes, allowedCategories)) {
        setError(message(BROWSER_MSG.TYPE_MISMATCH));
        return;
      }
      const folder = isFolder(item);
      if (folder && !allowFolderSelect) return;
      if (!folder && !allowItemSelect) return;
      if (!isSelectableItem(item)) return;
      rememberPathItem(item);
      setSelected((prev) => appendUniqueById(prev, sel));
    },
    [
      mode,
      allowedTypes,
      allowedCategories,
      allowFolderSelect,
      allowItemSelect,
      rememberPathItem,
      isSelectableItem,
    ],
  );

  const handleConfirm = useCallback(async () => {
    if (mode !== "select" || !onConfirm) return;
    // Confirm is disabled when selection is empty (button disabled via
    // `selected.length === 0`), so this guard is a defense-in-depth that
    // also applies to programmatic triggers (e.g. Enter key on a focused
    // confirm button) — never invoke onConfirm with an empty items
    // array, regardless of multiSelect.
    if (selected.length === 0) return;
    setBusy(true);
    try {
      const result: SelectionResult = { items: selected };
      await onConfirm(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      onError?.(msg);
    } finally {
      setBusy(false);
    }
  }, [mode, onConfirm, onError, selected]);

  const handleCancel = useCallback(() => {
    onCancel?.();
  }, [onCancel]);

  // Reusable reduced-action handlers with a per-shell error surface.
  const actionHandlers = useMemo<ReducedActionHandlers>(
    () => ({
      ...defaultReducedActionHandlers(),
      onOpen: (item) => {
        if (
          (isFolder(item) || (item.leaf === false && item.id == null)) &&
          isBrowsableItem(item)
        ) {
          setFolderPath(item.path);
          setFolderItem(item);
          setFocusedItem(item);
        }
      },
      onPreview: (item) => {
        setFocusedItem(item);
      },
    }),
    [isBrowsableItem],
  );

  // Sync folder selection from the ExplorerTree. The tree fires onSelectFolder
  // when the user clicks a treeitem; folder-only pickers also select the folder.
  const handleTreeSelect = useCallback(
    (path: string, folder: PSPathItem | null) => {
      if (!isBrowsablePath(path)) {
        return;
      }
      setFolderPath(path);
      setError(null);
      const item =
        folder ??
        ({ id: undefined, path, name: path, type: "folder" } as PSPathItem);
      setFolderItem(item);
      setFocusedItem(item);
      if (
        mode === "select" &&
        allowFolderSelect &&
        !multiSelect &&
        isSelectableItem(item) &&
        passesFilters(item, allowedTypes, allowedCategories)
      ) {
        rememberPathItem(item);
        setSelected([toSelectionItem(item)]);
      }
    },
    [
      mode,
      allowFolderSelect,
      allowedTypes,
      allowedCategories,
      multiSelect,
      rememberPathItem,
      isBrowsablePath,
      isSelectableItem,
    ],
  );

  // Custom list row-click → select folders when allowed, and browse into them.
  const handleListSelect = useCallback(
    (item: PSPathItem) => {
      if (!isBrowsableItem(item)) {
        return;
      }
      setFocusedItem(item);
      if (isFolder(item)) {
        if (mode === "select" && allowFolderSelect && !multiSelect) {
          toggleSelect(item);
        }
        // Clicking a folder lists its children (browse / item-only picker too).
        setFolderPath(item.path);
        setFolderItem(item);
        return;
      }
      // Single-click in select mode toggles selection.
      if (mode === "select") {
        toggleSelect(item);
      }
    },
    [mode, allowFolderSelect, multiSelect, toggleSelect, isBrowsableItem],
  );

  const handleListActivate = useCallback(
    (item: PSPathItem) => {
      if (!isBrowsableItem(item)) {
        return;
      }
      setFocusedItem(item);
      if (isFolder(item)) {
        setFolderPath(item.path);
        setFolderItem(item);
        setError(null);
        return;
      }
      if (mode !== "select") return;
      if (!allowItemSelect) return;
      if (!isSelectableItem(item)) return;
      if (!passesFilters(item, allowedTypes, allowedCategories)) {
        setError(message(BROWSER_MSG.TYPE_MISMATCH));
        return;
      }
      const sel = toSelectionItem(item);
      rememberPathItem(item);
      if (multiSelect) {
        // Add to selection but skip if already present (no duplicates from
        // repeated double-click / Enter on the same item).
        setSelected((prev) => appendUniqueById(prev, sel));
      } else {
        // Single-select: replace selection. Activate does NOT auto-confirm;
        // the host calls onConfirm explicitly via the Confirm button (or
        // its own double-click handler). Activate in single-select mode is
        // equivalent to a high-visibility selection change.
        setSelected([sel]);
      }
    },
    [
      mode,
      multiSelect,
      allowItemSelect,
      allowedTypes,
      allowedCategories,
      rememberPathItem,
      isBrowsableItem,
      isSelectableItem,
    ],
  );

  // Resolve the inline preview for the currently-focused item (#8340).
  useEffect(() => {
    if (!enablePreview || !focusedItem || isFolder(focusedItem)) {
      setPreview(null);
      setPreviewLoading(false);
      return;
    }
    let cancelled = false;
    setPreview(null);
    setPreviewLoading(true);
    void resolveContentBrowserPreview(focusedItem, previewTemplate)
      .then((info) => {
        if (!cancelled) {
          setPreview(info);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPreview(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setPreviewLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [enablePreview, focusedItem, previewTemplate]);

  const onPreviewChangeRef = useRef(onPreviewChange);
  onPreviewChangeRef.current = onPreviewChange;
  useEffect(() => {
    onPreviewChangeRef.current?.(enablePreview ? preview : null);
  }, [enablePreview, preview]);

  // Selection error feedback (auto-clear after a tick so the message is visible briefly).
  useEffect(() => {
    if (!error) return;
    const t = window.setTimeout(() => setError(null), 4000);
    return () => window.clearTimeout(t);
  }, [error]);

  /**
   * SearchPanel "Open": map the hit into selection (select mode) so Confirm
   * can hand the host a SelectionResult. Filters still apply.
   */
  const handleSearchOpen = useCallback(
    (result: PSItemProperties) => {
      const sel = selectionItemFromSearchResult(result);
      // Synthesize a minimal PSPathItem for the same client-side filters.
      const probe: PSPathItem = {
        id: sel.id,
        path: sel.path,
        name: sel.name ?? sel.path,
        type: sel.type,
        category: sel.category,
      };
      if (!isSelectableItem(probe)) {
        return;
      }
      if (!passesFilters(probe, allowedTypes, allowedCategories)) {
        setError(message(BROWSER_MSG.TYPE_MISMATCH));
        return;
      }
      // CMS search hits carry Folder / FSFolder / Site / rffNav* type names;
      // isFolder(probe) matches toggleSelect (#8290 Erlang follow-up).
      const folder = isFolder(probe);
      if (folder && !allowFolderSelect) {
        return;
      }
      if (!folder && !allowItemSelect) {
        return;
      }
      if (mode !== "select") {
        // Browse hosts: navigate to parent when known.
        if (result.folderPath && isBrowsablePath(result.folderPath)) {
          setFolderPath(result.folderPath);
          setFolderItem(null);
        }
        return;
      }
      setFocusedItem(probe);
      setSelected((prev) => {
        if (multiSelect) {
          return appendUniqueById(prev, sel);
        }
        return [sel];
      });
      setError(null);
    },
    [
      mode,
      multiSelect,
      allowedTypes,
      allowedCategories,
      allowFolderSelect,
      allowItemSelect,
      isSelectableItem,
      isBrowsablePath,
    ],
  );

  /** SearchPanel "Reveal in folder": drive tree/list to the parent path. */
  const handleSearchReveal = useCallback((result: PSItemProperties) => {
    // Always clear selection/filter error on Reveal (matches handleTreeSelect),
    // even when the hit has no navigable folderPath — avoids a stale alert.
    setError(null);
    const folder = result.folderPath?.trim();
    if (folder && isBrowsablePath(folder)) {
      setFolderPath(folder);
      setFolderItem(null);
    }
  }, [isBrowsablePath]);

  // Render the row-level checkbox column when multi-select + select mode.
  const isSelectMode = mode === "select";
  const selectedIdSet = useMemo(
    () => new Set(selected.map((s) => s.id)),
    [selected],
  );
  const actionItem = useMemo<PSPathItem | null>(() => {
    if (selected.length !== 1) {
      return null;
    }
    const first = selected[0];
    return selectedPathMeta[first.id] ?? (first as unknown as PSPathItem);
  }, [selected, selectedPathMeta]);
  const actionFolder = useMemo<PSPathItem | null>(() => {
    if (!folderPath) {
      return null;
    }
    const normalized = normalizeExplorerTreePathKey(folderPath);
    if (
      folderItem &&
      (normalizeExplorerTreePathKey(folderItem.path) === normalized ||
        (folderItem.folderPath != null &&
          normalizeExplorerTreePathKey(folderItem.folderPath) === normalized))
    ) {
      return folderItem;
    }
    for (const meta of Object.values(selectedPathMeta)) {
      if (
        isFolder(meta) &&
        normalizeExplorerTreePathKey(meta.path) === normalized
      ) {
        return meta;
      }
    }
    return { id: undefined, path: folderPath, name: folderPath, type: "folder" };
  }, [folderPath, folderItem, selectedPathMeta]);

  return (
    <div
      style={dialogStyle}
      role="dialog"
      aria-label={titleText}
      data-component="ContentBrowser"
      data-feature="992-react-content-explorer"
      data-mode={mode}
      data-enable-search={enableSearch ? "true" : "false"}
      data-roots={
        roots == null
          ? "all"
          : Array.isArray(roots)
            ? roots.join(",")
            : roots
      }
      data-root-path={resolvedInitialPath}
      data-testid="content-browser"
    >
      <header style={headerStyle}>
        <h2 style={titleStyle}>{titleText}</h2>
        {isSelectMode && (
          <ReducedActions
            item={actionItem}
            folder={actionFolder}
            handlers={actionHandlers}
            hasPreviewHandler={enablePreview}
            onError={(msg) => {
              setError(msg);
              onError?.(msg);
            }}
          />
        )}
      </header>

      {error && (
        <div
          style={{ ...errorStateStyle, gridColumn: "1 / -1" }}
          role="alert"
          data-testid="content-browser-error"
        >
          {error}
        </div>
      )}

      <ExplorerTree
        initialPath={resolvedInitialPath}
        rootPaths={rootPaths.length > 1 ? rootPaths : undefined}
        selectedPath={folderPath}
        onSelectFolder={handleTreeSelect}
        onActivate={(path, folder) => {
          if (!isBrowsablePath(path)) {
            return;
          }
          setFolderPath(path);
          if (folder) {
            setFolderItem(folder);
            setFocusedItem(folder);
          }
        }}
      />

      <DetailList
        folderPath={folderPath}
        selectedItemId={selected[0]?.id ?? null}
        onSelectItem={handleListSelect}
        onActivateItem={handleListActivate}
        selectedItemIds={
          isSelectMode && multiSelect ? selectedIdSet : undefined
        }
        onToggleSelectItem={
          isSelectMode && multiSelect ? handleToggleSelectItem : undefined
        }
        rowFilter={rootPaths.length > 0 ? rowFilter : undefined}
      />

      {enablePreview && (
        <section
          style={previewPaneStyle}
          role="region"
          aria-label={message(BROWSER_MSG.PREVIEW_REGION)}
          aria-busy={previewLoading || undefined}
          data-testid="content-browser-preview"
          data-preview-template={preview?.templateId ?? ""}
        >
          {previewLoading && !preview ? (
            <div
              style={previewPlaceholderStyle}
              role="status"
              data-testid="content-browser-preview-loading"
            >
              {message(BROWSER_MSG.PREVIEW_LOADING)}
            </div>
          ) : preview ? (
            <iframe
              style={previewFrameStyle}
              data-testid="content-browser-preview-frame"
              title={message(BROWSER_MSG.PREVIEW_REGION)}
              src={preview.url}
            />
          ) : (
            <div
              style={previewPlaceholderStyle}
              role="status"
              data-testid="content-browser-preview-empty"
            >
              {focusedItem
                ? message(EXPLORER_MSG.PREVIEW_UNAVAILABLE)
                : message(BROWSER_MSG.PREVIEW_EMPTY)}
            </div>
          )}
        </section>
      )}

      {enableSearch && (
        <section
          style={searchPanelHostStyle}
          data-testid="content-browser-search-panel"
          aria-label={message(BROWSER_MSG.SEARCH_REGION)}
        >
          <SearchPanel
            search={searchTransport}
            listSavedSearches={listSavedSearches}
            executeSavedSearch={executeSavedSearch}
            onOpen={handleSearchOpen}
            onReveal={handleSearchReveal}
            initialCriteria={
              folderPath ? { folderPath } : undefined
            }
          />
        </section>
      )}

      <footer style={footerStyle} data-testid="content-browser-footer">
        {isSelectMode && (
          <span
            style={{ marginRight: "auto", fontSize: "0.85rem", color: "#555" }}
            data-testid="content-browser-selection-summary"
          >
            {selected.length === 0
              ? message(BROWSER_MSG.EMPTY)
              : `${selected.length} selected`}
          </span>
        )}
        <button
          type="button"
          style={actionButtonStyle(false)}
          onClick={handleCancel}
          data-testid="content-browser-cancel"
        >
          {message(BROWSER_MSG.CANCEL)}
        </button>
        {isSelectMode && (
          <button
            type="button"
            style={actionButtonStyle(selected.length === 0 || busy)}
            disabled={selected.length === 0 || busy}
            onClick={handleConfirm}
            data-testid="content-browser-confirm"
          >
            {message(BROWSER_MSG.CONFIRM)}
          </button>
        )}
      </footer>
    </div>
  );
};

// Re-export the canRead helper for tests that want to assert permission filtering.
export { canRead };

export default ContentBrowser;
