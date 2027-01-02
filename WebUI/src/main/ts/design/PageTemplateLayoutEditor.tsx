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
  extractRestErrorMessage,
  isApiError,
  isSessionRedirectError,
} from "../api/client";
import { clearRegionCssCache } from "../api/design/themeRegionCssApi";
import type { ThemeSummaryRow } from "../api/design/themeManagementApi";
import {
  downloadPageTemplateXml,
  listLayoutThemes,
  listLayoutWidgets,
  loadPageTemplateLayout,
  savePageTemplateLayout,
} from "../api/design/pageTemplateLayoutApi";
import type {
  FlatRegionRow,
  LayoutPropertyRow,
  LayoutRegion,
  LayoutThemeOption,
  LayoutValidationIssue,
  LayoutWidgetItem,
  LayoutWidgetOption,
  PageTemplateLayout,
} from "../api/design/types";
import { useExplorerConfirmDialog } from "../contentExplorer/useExplorerConfirmDialog";
import { catalogColors } from "../developer/catalogStyles";
import { message } from "../i18n/message";
import { LayoutCanvas } from "./LayoutCanvas";
import { DESIGN_MSG } from "./messages";
import { PageTemplateRegionCssPanel } from "./PageTemplateRegionCssPanel";
import { PageTemplateUsagePanel } from "./PageTemplateUsagePanel";
import { ThemeManagementPanel } from "./ThemeManagementPanel";
import { PageTemplateStylePreviewPanel } from "./PageTemplateStylePreviewPanel";
import type { TemplatePreviewViewportId } from "./pageTemplateStylePreview";
import {
  addChildRegion,
  addWidget,
  addWidgetProperty,
  canRedoLayoutHistory,
  canRemoveRegion,
  clearThemeFromLayoutHistory,
  canUndoLayoutHistory,
  canvasSelectionsEqual,
  clampRegionColumnSpan,
  canNestRegion,
  canOutdentRegion,
  canReorderRegion,
  canSplitRegion,
  cloneLayout,
  createLayoutHistory,
  flattenRegions,
  hasFullInlineWidth,
  hasInlineWidth,
  isLayoutDirty,
  issuesForRegionPath,
  issuesForWidget,
  moveWidget,
  pushLayoutHistory,
  redoLayoutHistory,
  regionCanvasSelection,
  regionColumnSpan,
  regionCssSupportedRegionIds,
  regionRenameIssueCode,
  renameRegion,
  renameRegionInSelection,
  removeRegionColumnSpan,
  resizeRegion,
  removeRegion,
  removeWidget,
  removeWidgetProperty,
  regionPathKey,
  resolveCanvasSelection,
  undoLayoutHistory,
  layoutsEqual,
  locateWidget,
  MAX_REGION_COLUMN_SPAN,
  copyWidgetToClipboard,
  layoutWidgetShortcutAction,
  moveRegion,
  moveWidgetToRegion,
  duplicateWidget,
  pasteWidgetFromClipboard,
  resolveWidgetPasteRegionId,
  nestRegion,
  outdentRegion,
  previousSiblingRegionPath,
  reorderRegion,
  splitRegion,
  updateRegionCssClass,
  updateWidget,
  updateWidgetProperty,
  validatePageTemplateLayout,
  widgetCanvasSelection,
  widgetsForRegion,
  type LayoutCanvasSelection,
  type LayoutHistory,
  type RegionRenameIssueCode,
  type WidgetClipboard,
  type RegionDropPosition,
  type RegionSplitDirection,
  type WidgetPropertyListName,
} from "./pageTemplateLayoutModel";
import { WidgetPalette } from "./WidgetPalette";
import { WidgetPropertiesDrawer } from "./WidgetPropertiesDrawer";
import {
  focusElement,
  type CanvasMessage,
  type CanvasTarget,
} from "../visualCanvas";

function editorErrMsg(err: unknown, fallback: string): string {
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
 * Own-property record lookup. Region-id-keyed records must not fall
 * through to {@code Object.prototype}: valid region ids such as
 * {@code constructor} or {@code toString} would otherwise read inherited
 * functions instead of {@code undefined} and crash the editor (#9570
 * review round 2).
 */
function ownRecordValue<T>(
  record: Record<string, T>,
  key: string,
): T | undefined {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

/** Record without {@code key} (same reference when the key is absent). */
function withoutRecordKey<T>(
  record: Record<string, T>,
  key: string,
): Record<string, T> {
  if (!Object.prototype.hasOwnProperty.call(record, key)) return record;
  const next = { ...record };
  delete next[key];
  return next;
}

/**
 * Record without any of {@code keys} (same reference when none is present).
 * Used to prune region-id-keyed rename drafts/errors for every id in a
 * removed region subtree, descendants included.
 */
function withoutRecordKeys<T>(
  record: Record<string, T>,
  keys: ReadonlySet<string>,
): Record<string, T> {
  let touched = false;
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(record, key)) {
      touched = true;
      break;
    }
  }
  if (!touched) return record;
  const next = { ...record };
  for (const key of keys) {
    delete next[key];
  }
  return next;
}

/**
 * The single region rename between two layouts, if the transition is one:
 * identical tree paths in both layouts with exactly one path whose region
 * id changed. Structural edits (add/remove/reorder) change the path set
 * or several paths and return {@code null} — crucially, a deletion redo
 * must NOT retarget references to whichever sibling slid into the deleted
 * region's path (#9570 review round 3). Used to reverse selection,
 * clipboard, and control-state remaps across undo/redo of a rename only.
 */
function renamedRegionPair(
  previousLayout: PageTemplateLayout,
  nextLayout: PageTemplateLayout,
): { readonly from: string; readonly to: string } | null {
  const pathId = (layout: PageTemplateLayout): Map<string, string> => {
    const byPath = new Map<string, string>([
      [regionPathKey([]), layout.rootRegion.regionId],
    ]);
    for (const row of flattenRegions(layout.rootRegion)) {
      byPath.set(regionPathKey(row.path), row.region.regionId);
    }
    return byPath;
  };
  const previous = pathId(previousLayout);
  const next = pathId(nextLayout);
  if (previous.size !== next.size) return null;
  let pair: { from: string; to: string } | null = null;
  for (const [path, from] of previous) {
    const to = next.get(path);
    if (to === undefined) return null;
    if (to !== from) {
      if (pair) return null;
      pair = { from, to };
    }
  }
  return pair;
}

/** Record with the {@code from} key moved to {@code to} (same ref if absent). */
function remappedRecordKey<T>(
  record: Record<string, T>,
  from: string,
  to: string,
): Record<string, T> {
  const value = ownRecordValue(record, from);
  if (value === undefined) return record;
  return { ...withoutRecordKey(record, from), [to]: value };
}

/**
 * Remap pending widget-move destinations after a region rename (#9570):
 * both the {@code `${regionId}:${index}`} keys and the destination values
 * follow the renamed region. Same reference when nothing referenced it.
 */
function remappedWidgetMoveDestinations(
  prev: Record<string, string>,
  oldId: string,
  newId: string,
): Record<string, string> {
  let touched = false;
  const next: Record<string, string> = {};
  for (const [key, destination] of Object.entries(prev)) {
    const separator = key.lastIndexOf(":");
    const keyRegionId = separator > 0 ? key.slice(0, separator) : key;
    const nextKey =
      keyRegionId === oldId
        ? `${newId}${separator > 0 ? key.slice(separator) : ""}`
        : key;
    if (nextKey !== key || destination === oldId) touched = true;
    next[nextKey] = destination === oldId ? newId : destination;
  }
  return touched ? next : prev;
}

/** Localized inline message for a structured rename issue code (#9570). */
function regionRenameErrorMessage(
  code: RegionRenameIssueCode,
  oldId: string,
  newId: string,
): string {
  switch (code) {
    case "required":
      return DESIGN_MSG.LAYOUT_REGION_RENAME_ERROR_REQUIRED;
    case "invalid":
      return DESIGN_MSG.LAYOUT_REGION_RENAME_ERROR_INVALID.replace(
        "{0}",
        newId,
      );
    case "duplicate":
      return DESIGN_MSG.LAYOUT_REGION_RENAME_ERROR_DUPLICATE.replace(
        "{0}",
        newId,
      );
    case "not_found":
      return DESIGN_MSG.LAYOUT_REGION_RENAME_ERROR_NOT_FOUND.replace(
        "{0}",
        oldId,
      );
  }
}

const inputStyle: React.CSSProperties = {
  padding: "7px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  font: "inherit",
  width: "100%",
  boxSizing: "border-box",
};

const cardStyle: React.CSSProperties = {
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "6px",
  padding: "12px",
  marginBottom: "12px",
  background: "#fafbfc",
};

const widgetCardStyle: React.CSSProperties = {
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "6px",
  padding: "10px",
  marginTop: "10px",
  background: "#fff",
};

/** Map a host canvas selection to the shared visualCanvas target shape. */
function canvasSelectionTarget(
  selection: LayoutCanvasSelection | null,
): CanvasTarget | null {
  if (selection == null) return null;
  if (selection.kind === "widget" && selection.widgetId) {
    return {
      kind: "widget",
      regionId: selection.regionId,
      widgetId: selection.widgetId,
    };
  }
  return { kind: "region", regionId: selection.regionId };
}

/** Map a canvas protocol target back to a layout canvas selection. */
function layoutSelectionForTarget(
  layout: PageTemplateLayout | null,
  target: CanvasTarget | null,
): LayoutCanvasSelection | null {
  if (layout == null || target == null) return null;
  if (target.kind === "region") {
    return regionCanvasSelection(target.regionId);
  }
  if (target.kind === "widget") {
    const located = locateWidget(layout, target.widgetId);
    return located
      ? widgetCanvasSelection(
          located.regionId,
          located.widgetIndex,
          target.widgetId,
        )
      : null;
  }
  return null;
}

const buttonStyle: React.CSSProperties = {
  background: "transparent",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  padding: "4px 8px",
  cursor: "pointer",
  font: "inherit",
};

function ActionButton({
  testId,
  ariaLabel,
  disabled,
  onClick,
  children,
  danger,
  stopPropagation = false,
}: {
  testId: string;
  ariaLabel?: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
  danger?: boolean;
  /**
   * Stop the click bubbling to ancestors. The region-rename commit (#9570)
   * remaps selection to the NEW id; without this, the treeitem's bubbling
   * onClick would re-select the region under its stale pre-rename id and
   * immediately undo that remap.
   */
  stopPropagation?: boolean;
}): React.ReactElement {
  const color = danger ? catalogColors.error : catalogColors.text;
  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={(event) => {
        if (stopPropagation) event.stopPropagation();
        onClick();
      }}
      style={{
        ...buttonStyle,
        color,
        borderColor: danger ? catalogColors.error : catalogColors.softBorder,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.6 : 1,
      }}
    >
      {children}
    </button>
  );
}

export interface PageTemplateLayoutEditorProps {
  idOrName: string;
  onBack: () => void;
  /**
   * Direct jump to this template's HTML metadata panel (#9663). The
   * hosting panel keeps this editor mounted behind the metadata panel,
   * so unsaved layout edits survive the jump; when a host instead
   * unmounts the editor it must guard the callback with the same
   * dirty confirmation Back uses. Absent hides the action.
   */
  onOpenMetadata?: () => void;
  /**
   * Direct jump to this template's site-assignment dialog (#9663). The
   * hosting panel renders the dialog alongside the mounted editor, so
   * unsaved layout edits are preserved. Absent hides the action;
   * read-only templates disable it (mirrors the library row).
   */
  onOpenSites?: () => void;
  /**
   * Bumped by the hosting panel each time this template's HTML metadata
   * is saved through the editor-to-metadata jump (#9663 Codex P1): the
   * editor reloads the layout and merges only the metadata-bearing
   * {@code sourceXml} / {@code htmlHeader} into its current state and
   * baseline, preserving unsaved layout edits, so a subsequent layout
   * save (which serializes from {@code sourceXml}) cannot silently
   * revert the saved metadata with stale values. History snapshots
   * are refreshed in place, and Save/Export stay disabled until a
   * refresh succeeds (fail-closed on reload errors).
   */
  metadataRefreshKey?: number;
  /**
   * Suspends editor keyboard shortcuts and canvas interaction while a
   * foreground surface (metadata panel / sites dialog, #9663 Codex
   * round 2) owns the user: document-level shortcuts (undo/redo,
   * duplicate/copy/paste) use non-editable targets such as the
   * dialog's Back button or checkboxes, which the editable-target
   * guard does not cover, so they must not mutate the background
   * editor. While inactive the editor still renders its state.
   */
  inactive?: boolean;
  /**
   * True while a metadata save made through the editor jump is in
   * flight (#9663 Codex round 3): layout persistence stays blocked
   * from save start until the reconciliation reload settles, so no
   * save can serialize stale source XML in that window.
   */
  metadataSavePending?: boolean;
}

/**
 * CM1 page-template layout editor (Phase D4 / G-10, issue #8395): edit the
 * region tree, add/remove/reorder/configure widgets, select the theme and CSS
 * override, validate inline, and save through
 * {@code /services/pagemanagement/template}.
 */
export function PageTemplateLayoutEditor({
  idOrName,
  onBack,
  onOpenMetadata,
  onOpenSites,
  metadataRefreshKey = 0,
  inactive = false,
  metadataSavePending = false,
}: PageTemplateLayoutEditorProps): React.ReactElement {
  const [layout, setLayout] = useState<PageTemplateLayout | null>(null);
  const [baseline, setBaseline] = useState<PageTemplateLayout | null>(null);
  const [themes, setThemes] = useState<LayoutThemeOption[]>([]);
  const [widgetOptions, setWidgetOptions] = useState<LayoutWidgetOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [validation, setValidation] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [issues, setIssues] = useState<LayoutValidationIssue[]>([]);
  const [selectedWidgetByRegion, setSelectedWidgetByRegion] = useState<
    Record<string, string>
  >({});
  // Pending keyboard cross-region move destination per tree widget card
  // (`${regionId}:${widgetIndex}`); cleared after the move applies (#8964
  // round 3 — moveWidgetToRegion was drag-only, breaking FR-012).
  const [widgetMoveDestinationByWidget, setWidgetMoveDestinationByWidget] =
    useState<Record<string, string>>({});
  // Focus-restore target for keyboard region mutations (Alt+Arrow/S/Delete):
  // row elements are keyed by path, so a reorder/nest/outdent remounts the
  // focused node and focus would otherwise fall back to <body>.
  const regionFocusTargetRef = useRef<{
    regionId: string;
    index: number;
  } | null>(null);
  // Focus-restore target for widget mutations (#9572): remove unmounts the
  // focused card's controls and move up/down remounts them at a new index,
  // so focus would fall back to <body>. The target widget's select (card
  // identity) control is always enabled — unlike the move buttons, which
  // disable at the region boundaries a move can land on — so restoring
  // there keeps keyboard/screen-reader users on the affected widget:
  // the duplicated widget, the moved widget, or the adjacent remaining
  // widget after a removal (the region treeitem when the region empties).
  const widgetFocusTargetRef = useRef<{
    regionId: string;
    widgetIndex: number;
    // The exact layout object the mutation commits. The restore effect
    // only consumes the target when its commit's layout is this object:
    // a passive-effect flush from an earlier commit (effects can lag a
    // queued mutation under concurrent rendering) must not consume the
    // target and focus the pre-mutation DOM, which the mutation commit
    // then remounts — dropping focus to <body> anyway (#9572).
    layout: PageTemplateLayout;
  } | null>(null);
  // Set by duplicate (#9572) alongside the focus target: duplicating also
  // selects the copy, which mounts the properties drawer — and the
  // drawer's mount effect grabs initial focus, racing this restore (the
  // drawer may mount in a later commit than the layout commit). The
  // drawer consults-and-consumes this flag on mount via
  // `shouldSuppressInitialFocus`; if the drawer is already open
  // (no mount coming), the restore effect below clears it instead.
  const suppressNextDrawerInitialFocusRef = useRef(false);
  // True only while the focus-restore effect below programmatically focuses
  // a region treeitem whose queued target survived the layout commit. That
  // automatic focus must not run the treeitem's explicit-selection onFocus
  // handler: selectRegion clears selectedWidgetId, which would close the
  // moved widget's drawer and break the duplicate/copy shortcuts right
  // after a keyboard move (#9543). When Delete removed the target the
  // restore lands on a fallback region instead, and suppression is lifted
  // (see the effect) so the fallback becomes the selection. .focus()
  // dispatches its focus event synchronously, so the effect can bracket
  // the call and always clear the flag afterwards.
  const regionFocusRestoreRef = useRef(false);
  const regionTreeRef = useRef<HTMLDivElement | null>(null);
  const [history, setHistory] = useState<LayoutHistory | null>(null);
  const [selectedCanvas, setSelectedCanvas] =
    useState<LayoutCanvasSelection | null>(null);
  const [hoveredCanvas, setHoveredCanvas] =
    useState<LayoutCanvasSelection | null>(null);
  const [previewViewport, setPreviewViewport] =
    useState<TemplatePreviewViewportId>("desktop");
  const [previewCustomWidth, setPreviewCustomWidth] = useState("1024");
  const [themePreviewEnabled, setThemePreviewEnabled] = useState(true);
  // Region-rename drafts and per-region (by region id) validation errors
  // (#9570): typing in a rename input only edits the draft; the layout —
  // and undo history — change solely on an explicit commit (Rename button
  // or Enter), so intermediate/invalid text can never half-rename a region.
  const [regionIdDrafts, setRegionIdDrafts] = useState<Record<string, string>>(
    {},
  );
  const [regionRenameErrors, setRegionRenameErrors] = useState<
    Record<string, string>
  >({});
  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(null);
  const [selectedWidgetId, setSelectedWidgetId] = useState<string | null>(null);
  // Internal widget clipboard (#9489): a deep-copied snapshot plus its
  // source region (paste fallback). Cleared when a new template loads;
  // pasting never consumes it, so Ctrl+V / Paste can repeat.
  const [widgetClipboard, setWidgetClipboard] =
    useState<WidgetClipboard | null>(null);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [paletteDefinitionId, setPaletteDefinitionId] = useState("");
  // Pages-using-this-template drawer (#9709); opened from the header.
  const [usageOpen, setUsageOpen] = useState(false);
  // Theme management panel (#9822): theme CRUD + CSS view + custom styles,
  // surfaced from the Theme and CSS section. `themePanelBusy` covers an
  // in-flight mutation or the panel's delete confirmation dialog: the toggle
  // stays disabled (no unmount mid-mutation) and background shortcuts pause.
  const [themePanelOpen, setThemePanelOpen] = useState(false);
  const [themePanelBusy, setThemePanelBusy] = useState(false);
  // Per-region theme CSS editor (#9801): panel open state, its live-preview
  // rule CSS, and unsaved-edit flag feeding the editor's dirty guards.
  const [regionCssOpen, setRegionCssOpen] = useState(false);
  const [regionCssPreviewCss, setRegionCssPreviewCss] = useState("");
  const [regionCssDirty, setRegionCssDirty] = useState(false);
  // Cache-preparation keys for the region CSS session
  // (`theme\0templateName`): kept in the editor so closing/reopening the
  // panel or switching themes back and forth does not re-run prepareForEdit
  // over staged cache saves/resets.
  const [regionCssPreparedKeys, setRegionCssPreparedKeys] = useState<string[]>(
    [],
  );
  // Cache keys whose session cache holds saved/reset region CSS not merged.
  const [regionCssStagedKeys, setRegionCssStagedKeys] = useState<string[]>([]);
  // Latest deleted theme (monotonic token) forwarded to an open region CSS
  // panel so it purges prepared/staged/pending-deletion state for that theme
  // (#9822 review).
  const [themeInvalidation, setThemeInvalidation] = useState<{
    name: string;
    token: number;
  } | null>(null);
  // True while the region CSS panel has a cache mutation/load in flight.
  const [regionCssBusy, setRegionCssBusy] = useState(false);
  // True while Back awaits leave-time region CSS cache cleanup.
  const [regionCssLeaving, setRegionCssLeaving] = useState(false);
  // Bumped after a successful layout save so the region CSS panel reloads
  // (the server migrates region CSS when a region is renamed).
  const [regionCssReloadToken, setRegionCssReloadToken] = useState(0);
  // In-app dirty-back confirmation (#9126, parent #4530); replaces the last
  // native browser confirm in production WebUI sources.
  const dialogs = useExplorerConfirmDialog("design-layout-confirm");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setValidation(null);
    setNotice(null);
    setIssues([]);
    setLayout(null);
    setBaseline(null);
    setThemes([]);
    setWidgetOptions([]);
    setSelectedWidgetByRegion({});
    setWidgetMoveDestinationByWidget({});
    setHistory(null);
    setSelectedCanvas(null);
    setHoveredCanvas(null);
    setPreviewViewport("desktop");
    setPreviewCustomWidth("1024");
    setThemePreviewEnabled(true);
    setRegionIdDrafts({});
    setRegionRenameErrors({});
    setSelectedRegionId(null);
    setSelectedWidgetId(null);
    setWidgetClipboard(null);
    setPaletteQuery("");
    setPaletteDefinitionId("");
    setThemePanelOpen(false);
    setThemePanelBusy(false);
    setRegionCssOpen(false);
    setRegionCssPreviewCss("");
    setRegionCssDirty(false);
    setRegionCssPreparedKeys([]);
    setRegionCssStagedKeys([]);
    setRegionCssBusy(false);
    setRegionCssLeaving(false);
    setRegionCssReloadToken(0);

    const themesPromise = listLayoutThemes().catch(() => [] as LayoutThemeOption[]);
    const widgetsPromise = listLayoutWidgets().catch(() => [] as LayoutWidgetOption[]);
    Promise.all([loadPageTemplateLayout(idOrName), themesPromise, widgetsPromise])
      .then(([loaded, themeList, widgetList]) => {
        if (cancelled) return;
        setLayout(loaded);
        setBaseline(cloneLayout(loaded));
        setHistory(createLayoutHistory(loaded));
        setThemes(themeList);
        setWidgetOptions(widgetList);
        setSelectedRegionId(
          flattenRegions(loaded.rootRegion)[0]?.region.regionId ?? null,
        );
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(editorErrMsg(e, DESIGN_MSG.LAYOUT_LOAD_ERROR));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [idOrName]);

  // Metadata-save reconciliation (#9663 Codex rounds 1-2): when the
  // hosting panel bumps metadataRefreshKey after a metadata save made
  // through the editor-to-metadata jump, reload the layout and merge
  // only the metadata-bearing sourceXml/htmlHeader into the current
  // layout, the save baseline, and every history snapshot. Editable
  // fields (theme, CSS, regions, widgets) keep their in-editor values
  // — serializePageTemplateXml overlays them onto the fresh sourceXml
  // at save time — while the metadata elements preserved verbatim
  // from sourceXml become the just-saved values, so a layout save
  // cannot revert them. layoutSnapshot ignores sourceXml and every
  // snapshot takes the same htmlHeader, so dirty state is unchanged.
  //
  // Round-2 hardening: merges use functional updates against the
  // LATEST state (a slow reload must not clobber edits made after
  // returning to the editor, and history snapshots are refreshed in
  // place rather than reset), a sequence guard discards superseded
  // reloads, and a failed reload fails closed — Save/Export stay
  // disabled behind a Retry banner until reconciliation succeeds,
  // because saving from stale sourceXml would overwrite the metadata
  // that was just saved on the server.
  const [metadataRefreshState, setMetadataRefreshState] = useState<
    "idle" | "pending" | "failed"
  >("idle");
  const appliedMetadataRefreshRef = useRef(0);
  const metadataReconcileSeqRef = useRef(0);

  async function reconcileSavedMetadata(): Promise<void> {
    const seq = ++metadataReconcileSeqRef.current;
    setMetadataRefreshState("pending");
    try {
      const fresh = await loadPageTemplateLayout(idOrName);
      if (seq !== metadataReconcileSeqRef.current) return;
      const refreshSnapshot = (
        snapshot: PageTemplateLayout,
      ): PageTemplateLayout => ({
        ...snapshot,
        sourceXml: fresh.sourceXml,
        htmlHeader: fresh.htmlHeader,
        // A metadata save can change the template description, which the
        // layout save serializes from this snapshot (#9803 Codex P1);
        // never leave a stale description that would overwrite the save.
        description: fresh.description,
      });
      setLayout((prev) => (prev ? refreshSnapshot(prev) : prev));
      setBaseline((prev) => (prev ? refreshSnapshot(prev) : prev));
      setHistory((prev) =>
        prev
          ? {
              past: prev.past.map(refreshSnapshot),
              present: refreshSnapshot(prev.present),
              future: prev.future.map(refreshSnapshot),
            }
          : prev,
      );
      setMetadataRefreshState("idle");
    } catch {
      if (seq !== metadataReconcileSeqRef.current) return;
      setMetadataRefreshState("failed");
    }
  }

  useEffect(() => {
    if (
      metadataRefreshKey === 0 ||
      metadataRefreshKey === appliedMetadataRefreshRef.current
    ) {
      return;
    }
    appliedMetadataRefreshRef.current = metadataRefreshKey;
    void reconcileSavedMetadata();
    // Re-runs only when the hosting panel signals a metadata save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metadataRefreshKey, idOrName]);

  const metadataRefreshPending = metadataRefreshState === "pending";
  const metadataRefreshFailed = metadataRefreshState === "failed";
  const persistenceBlocked =
    metadataRefreshPending ||
    metadataRefreshFailed ||
    metadataSavePending ||
    regionCssBusy ||
    themePanelBusy;

  const readOnly = layout?.readOnly === true;
  const disabled = busy || readOnly || regionCssLeaving;
  // Theme catalog changes are installation-scoped (not template edits), so
  // they stay available on read-only templates but pause while a layout save
  // or region CSS session mutation is in flight.
  const themePanelDisabled =
    busy || regionCssLeaving || regionCssDirty || regionCssBusy;
  const themePanelToggleDisabled = themePanelDisabled || themePanelBusy;
  // While the discard confirmation or the theme panel's delete confirmation
  // is open, the focus-trapped modal owns the keyboard: background shortcuts
  // must not mutate the layout behind it (see the shortcut effect below).
  const confirmDialogOpen = dialogs.isOpen || themePanelBusy;
  const dirty = isLayoutDirty(layout, baseline);
  // Unsaved or unmerged staged region CSS also guards leaving the editor /
  // closing the tab, but only layout edits drive the layout Save button.
  const regionCssStaged = regionCssStagedKeys.length > 0;
  const anyDirty = dirty || regionCssDirty || regionCssStaged;
  const flatRegions = useMemo(
    () => (layout ? flattenRegions(layout.rootRegion) : []),
    [layout],
  );
  const regionCssRegionIds = useMemo(
    () => regionCssSupportedRegionIds(flatRegions),
    [flatRegions],
  );
  const flatIndexByRegionId = useMemo(() => {
    const byId = new Map<string, number>();
    flatRegions.forEach((row, index) => {
      if (!byId.has(row.region.regionId)) byId.set(row.region.regionId, index);
    });
    return byId;
  }, [flatRegions]);
  const knownWidgetIds = useMemo(
    () => new Set(widgetOptions.map((option) => option.id)),
    [widgetOptions],
  );
  const selectedWidgetLocation = useMemo(
    () =>
      layout && selectedWidgetId
        ? locateWidget(layout, selectedWidgetId)
        : null,
    [layout, selectedWidgetId],
  );
  const drawerRegionPath = useMemo(() => {
    if (!selectedWidgetLocation) return [];
    return (
      flatRegions.find(
        (row) => row.region.regionId === selectedWidgetLocation.regionId,
      )?.path ?? []
    );
  }, [flatRegions, selectedWidgetLocation]);
  const liveIssues = useMemo(() => {
    if (!layout) return [];
    return validatePageTemplateLayout(
      layout,
      knownWidgetIds.size > 0 ? knownWidgetIds : undefined,
    ).issues;
  }, [layout, knownWidgetIds]);
  const drawerErrors = selectedWidgetLocation
    ? issuesForWidget(
        liveIssues,
        drawerRegionPath,
        selectedWidgetLocation.widgetIndex,
      )
    : [];

  // Drop stale canvas/tree selections when a mutation removes the target.
  useEffect(() => {
    if (!layout) return;
    const ids = new Set(
      flattenRegions(layout.rootRegion).map((row) => row.region.regionId),
    );
    if (selectedRegionId && !ids.has(selectedRegionId)) {
      setSelectedRegionId(null);
    }
    if (selectedWidgetId && !locateWidget(layout, selectedWidgetId)) {
      setSelectedWidgetId(null);
    }
  }, [layout, selectedRegionId, selectedWidgetId]);

  /**
   * Prune rename drafts/errors keyed by region ids that no longer exist in
   * {@code nextLayout} ({@code removedIds} = previous ids minus next ids, so
   * a removed subtree contributes itself and every descendant). Centralised
   * here so every removal path inherits it — {@link handleRemoveRegion}
   * (canvas), the tree remove button (routed through that handler), and the
   * Delete/Backspace key path via {@code applyKeyMutation} — and so
   * {@code nextRegionId()} reusing a freed id ({@code region1}) can never
   * resurrect a deleted region's stale draft or error. A refused/no-op
   * mutation never reaches this (the {@code next === layout} guard above),
   * and a rename prunes only the old id that {@code handleRenameRegion}
   * already clears, so that path's behaviour is unchanged.
   */
  function pruneRenameStateForLayout(
    previousLayout: PageTemplateLayout,
    nextLayout: PageTemplateLayout,
  ): void {
    const idsOf = (candidate: PageTemplateLayout): Set<string> =>
      new Set([
        candidate.rootRegion.regionId,
        ...flattenRegions(candidate.rootRegion).map(
          (row) => row.region.regionId,
        ),
      ]);
    const nextIds = idsOf(nextLayout);
    const removedIds = new Set<string>();
    for (const id of idsOf(previousLayout)) {
      if (!nextIds.has(id)) removedIds.add(id);
    }
    if (removedIds.size === 0) return;
    setRegionIdDrafts((prev) => withoutRecordKeys(prev, removedIds));
    setRegionRenameErrors((prev) => withoutRecordKeys(prev, removedIds));
  }

  function patchLayout(
    updater: (current: PageTemplateLayout) => PageTemplateLayout,
  ): void {
    if (!layout) return;
    const next = updater(layout);
    if (next === layout) return;
    pruneRenameStateForLayout(layout, next);
    setLayout(next);
    setHistory((prev) =>
      prev ? pushLayoutHistory(prev, next) : createLayoutHistory(next),
    );
    setNotice(null);
    setValidation(null);
    setIssues([]);
    setError(null);
  }

  // Theme management (#9822): mirror the installed theme catalog reported by
  // the panel so the theme select reflects creates/deletes immediately.
  function handleThemeCatalogChanged(rows: readonly ThemeSummaryRow[]): void {
    setThemes(
      rows.map((row) => ({
        name: row.name,
        cssFilePath: row.cssFilePath,
        thumbUrl: row.thumbUrl,
      })),
    );
  }

  // Deleting the theme currently selected on this layout clears the
  // selection so the editor never keeps a dangling theme name. Theme
  // deletion is not an undoable layout edit: sanitize every history
  // snapshot too so undo/redo cannot bring the deleted theme name back.
  // Region CSS session entries scoped to the deleted theme are invalidated
  // here and in the mounted panel: the server drops the theme's session
  // cache (PSThemeService.delete), so a theme re-created under the same name
  // must re-prepare and can never merge the deleted theme's cached rules
  // (#9822 review).
  function handleThemeDeleted(name: string): void {
    const keyPrefix = `${name}\u0000`;
    const belongsToDeletedTheme = (key: string) => key.startsWith(keyPrefix);
    if (layout?.theme === name) {
      setLayout((current) =>
        current != null && current.theme === name
          ? { ...current, theme: "" }
          : current,
      );
      setNotice(null);
      setValidation(null);
      setIssues([]);
      setError(null);
      if (regionCssOpen) {
        setRegionCssOpen(false);
      }
      setRegionCssPreviewCss("");
      setRegionCssDirty(false);
    }
    setHistory((prev) =>
      prev ? clearThemeFromLayoutHistory(prev, name) : prev,
    );
    setRegionCssPreparedKeys((keys) =>
      keys.filter((key) => !belongsToDeletedTheme(key)),
    );
    setRegionCssStagedKeys((keys) =>
      keys.filter((key) => !belongsToDeletedTheme(key)),
    );
    setThemeInvalidation((prev) => ({
      name,
      token: (prev?.token ?? 0) + 1,
    }));
  }

  function applyHistory(nextHistory: LayoutHistory): void {
    if (nextHistory === history) return;
    // Undo/redo must reverse the region-id remaps a rename applied to
    // selection/clipboard/control state (#9570 review rounds 2-3), but
    // ONLY when the history transition is a single rename — see
    // renamedRegionPair. A copied widget's source region thus survives
    // rename -> undo -> paste, while deletion redo never retargets the
    // clipboard onto whichever sibling slid into the deleted path.
    if (layout) {
      const pair = renamedRegionPair(layout, nextHistory.present);
      if (pair) {
        setWidgetClipboard((prev) =>
          prev && prev.sourceRegionId === pair.from
            ? { ...prev, sourceRegionId: pair.to }
            : prev,
        );
        setSelectedRegionId((prev) => (prev === pair.from ? pair.to : prev));
        setSelectedCanvas((prev) =>
          prev && prev.regionId === pair.from
            ? { ...prev, regionId: pair.to }
            : prev,
        );
        setHoveredCanvas((prev) =>
          prev && prev.regionId === pair.from
            ? { ...prev, regionId: pair.to }
            : prev,
        );
        setSelectedWidgetByRegion((prev) =>
          remappedRecordKey(prev, pair.from, pair.to),
        );
        setWidgetMoveDestinationByWidget((prev) =>
          remappedWidgetMoveDestinations(prev, pair.from, pair.to),
        );
        setRegionIdDrafts((prev) => remappedRecordKey(prev, pair.from, pair.to));
        setRegionRenameErrors((prev) =>
          remappedRecordKey(prev, pair.from, pair.to),
        );
      }
      // Undo/redo of a structural edit (add/remove) goes through
      // applyHistory, not patchLayout, so prune rename drafts/errors for
      // ids present now but absent from the restored layout here too —
      // otherwise nextRegionId reusing such an id (region1) would inherit
      // the removed region's stale draft/error (#9585 round 3). After the
      // remap above this is a no-op for a rename: remappedRecordKey has
      // already moved pair.from's entry to pair.to, so pruning the now
      // absent pair.from key leaves the remapped entry untouched.
      pruneRenameStateForLayout(layout, nextHistory.present);
    }
    setHistory(nextHistory);
    setLayout(nextHistory.present);
    setNotice(null);
    setValidation(null);
    setIssues([]);
    setError(null);
  }

  function handleUndo(): void {
    if (!history || !canUndoLayoutHistory(history)) return;
    applyHistory(undoLayoutHistory(history));
  }

  function handleRedo(): void {
    if (!history || !canRedoLayoutHistory(history)) return;
    applyHistory(redoLayoutHistory(history));
  }

  /**
   * Commit a region rename (#9570): validate the draft first and surface
   * the issue inline (role="alert") without touching layout state; on
   * success apply the atomic model rename as one undoable history step and
   * remap every region-id-keyed selection/clipboard/draft reference in the
   * same commit, then announce via the shared role="status" notice.
   * patchLayout clears the notice, so the announcement is set after it.
   */
  function handleRenameRegion(row: FlatRegionRow): void {
    if (!layout) return;
    const oldId = row.region.regionId;
    // Drafts/errors are keyed by REGION ID, not tree path (#9570 review):
    // a path shifts when siblings are reordered/nested/removed, and a
    // path-keyed draft would be inherited by whichever region lands on
    // that path next. The id is stable across structural edits.
    const newId = (ownRecordValue(regionIdDrafts, oldId) ?? oldId).trim();
    if (newId === oldId) {
      setRegionRenameErrors((prev) => withoutRecordKey(prev, oldId));
      return;
    }
    const code = regionRenameIssueCode(layout, oldId, newId);
    if (code) {
      setRegionRenameErrors((prev) => ({
        ...prev,
        [oldId]: regionRenameErrorMessage(code, oldId, newId),
      }));
      return;
    }
    patchLayout((current) => renameRegion(current, oldId, newId));
    setSelectedRegionId((prev) => (prev === oldId ? newId : prev));
    setSelectedCanvas((prev) => renameRegionInSelection(prev, oldId, newId));
    setHoveredCanvas((prev) => renameRegionInSelection(prev, oldId, newId));
    setSelectedWidgetByRegion((prev) => {
      const chosen = ownRecordValue(prev, oldId);
      if (chosen === undefined) return prev;
      return { ...withoutRecordKey(prev, oldId), [newId]: chosen };
    });
    setWidgetMoveDestinationByWidget((prev) =>
      remappedWidgetMoveDestinations(prev, oldId, newId),
    );
    setWidgetClipboard((prev) =>
      prev && prev.sourceRegionId === oldId
        ? { ...prev, sourceRegionId: newId }
        : prev,
    );
    if (regionFocusTargetRef.current?.regionId === oldId) {
      regionFocusTargetRef.current = {
        ...regionFocusTargetRef.current,
        regionId: newId,
      };
    }
    setRegionIdDrafts((prev) => withoutRecordKey(prev, oldId));
    setRegionRenameErrors((prev) => withoutRecordKey(prev, oldId));
    setNotice(
      DESIGN_MSG.LAYOUT_REGION_RENAMED.replace("{0}", oldId).replace(
        "{1}",
        newId,
      ),
    );
  }

  /**
   * Dirty-state navigation guard (T006, #9126): confirm through the shared
   * in-app {@code ExplorerConfirmDialog} before discarding edits. Cancel,
   * Escape, a displaced request, and unmount resolve false (fail-closed).
   */
  async function handleBack(): Promise<void> {
    // Leaving while an installation-wide theme mutation is in flight would
    // unmount the panel and discard its completion/error notice (#9822).
    if (regionCssBusy || regionCssLeaving || themePanelBusy) return;
    if (
      anyDirty &&
      !(
        await dialogs.confirm(
          message(
            dirty
              ? DESIGN_MSG.LAYOUT_DIRTY_CONFIRM
              : regionCssDirty
                ? DESIGN_MSG.REGION_CSS_DIRTY_CONFIRM
                : DESIGN_MSG.REGION_CSS_STAGED_CONFIRM,
          ),
        )
      )
    ) {
      return;
    }
    if (regionCssDirty) {
      setRegionCssOpen(false);
      setRegionCssPreviewCss("");
      setRegionCssDirty(false);
    }
    if (regionCssStaged) {
      // Leaving without merging discards the session cache (legacy cancel
      // semantics). Single-flight lock covers cleanup settlement so Back is
      // not clickable again and no editor mutation can race the session-wide
      // deletion while navigation proceeds after settlement.
      setRegionCssLeaving(true);
      const [stagedTheme, stagedTemplate] = (
        regionCssStagedKeys[0] ?? ""
      ).split("\u0000");
      const clearTheme = stagedTheme || layout?.theme || "";
      const clearTemplate = stagedTemplate || layout?.name || "";
      if (clearTheme && clearTemplate) {
        // mkd-code-review[patterns.hard_gate]: adjudicated intentional best-effort cache clear on leave (issue #9801) — navigation proceeds after settlement; stale cache entries expire by session TTL.
        await clearRegionCssCache(clearTheme, clearTemplate).catch(
          () => undefined,
        );
      }
      setRegionCssStagedKeys([]);
      setRegionCssLeaving(false);
    }
    if (regionCssOpen) {
      setRegionCssPreparedKeys([]);
    }
    onBack();
  }

  function selectCanvas(selection: LayoutCanvasSelection): void {
    setSelectedCanvas(selection);
    setSelectedRegionId(selection.regionId);
    if (selection.kind === "widget" && selection.widgetId) {
      setSelectedWidgetId(selection.widgetId);
    } else {
      // A region (or id-less widget) selection must not leave a stale widget
      // selection from another region behind (#9489): the drawer would stay
      // open and shortcut resolution would keep targeting the old region.
      setSelectedWidgetId(null);
    }
  }

  function hoverCanvas(selection: LayoutCanvasSelection | null): void {
    setHoveredCanvas(selection);
  }

  /**
   * Typed canvas->host bridge from the shared visualCanvas protocol
   * (#9069): select/hover messages from the preview iframe update the same
   * layout selection state as tree/canvas interaction.
   */
  function handlePreviewCanvasMessage(message: CanvasMessage): void {
    if (message.type === "canvas/select") {
      const selection = layoutSelectionForTarget(
        layout,
        message.payload.target,
      );
      if (selection != null) {
        selectCanvas(selection);
      }
      return;
    }
    if (message.type === "canvas/hover") {
      hoverCanvas(layoutSelectionForTarget(layout, message.payload.target));
    }
  }

  // Drop stale canvas highlights when undo/removal deletes the target.
  useEffect(() => {
    if (!layout) return;
    if (
      selectedCanvas &&
      !resolveCanvasSelection(layout, selectedCanvas)
    ) {
      setSelectedCanvas(null);
    }
    if (hoveredCanvas && !resolveCanvasSelection(layout, hoveredCanvas)) {
      setHoveredCanvas(null);
    }
  }, [layout, selectedCanvas, hoveredCanvas]);

  // Browser-level dirty guard: warn on tab close/reload with unsaved edits.
  useEffect(() => {
    if (!anyDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [anyDirty]);

  // Keyboard undo/redo and widget duplicate/copy/paste outside editable
  // fields (native text undo/copy/paste wins inside). Classification and the
  // editable-target guard live in {@code layoutWidgetShortcutAction} (#9489);
  // duplicate/copy/paste only preventDefault when they can act (a widget is
  // selected / the clipboard resolves to a region), so bare browser
  // bookmark/copy chords are never hijacked. The listener is fully
  // suspended while the discard-confirmation modal is open: its Cancel
  // button is a non-editable target, so the editable guard alone would let
  // Ctrl+D/Ctrl+V/Ctrl+Z mutate the layout behind the modal. Likewise
  // suspended while `inactive` (metadata panel / sites dialog foreground,
  // #9663 round 2) for the same non-editable-target reason.
  useEffect(() => {
    if (!layout || disabled || confirmDialogOpen || inactive) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      const action = layoutWidgetShortcutAction(
        event,
        event.target as HTMLElement | null,
      );
      if (!action) return;
      if (action === "undo") {
        event.preventDefault();
        handleUndo();
        return;
      }
      if (action === "redo") {
        event.preventDefault();
        handleRedo();
        return;
      }
      if (action === "duplicate" || action === "copy") {
        if (!selectedWidgetLocation) return;
        event.preventDefault();
        if (action === "duplicate") {
          handleDuplicateWidget(
            selectedWidgetLocation.regionId,
            selectedWidgetLocation.widgetIndex,
          );
        } else {
          handleCopyWidget(
            selectedWidgetLocation.regionId,
            selectedWidgetLocation.widgetIndex,
          );
        }
        return;
      }
      // paste
      if (!widgetClipboard) return;
      if (
        !resolveWidgetPasteRegionId(
          layout,
          widgetClipboard,
          selectedWidgetLocation?.regionId ?? selectedRegionId,
        )
      ) {
        return;
      }
      event.preventDefault();
      handlePasteWidget();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
    // Re-subscribe when the layout/history/selection snapshot changes so
    // shortcuts always act on the latest present state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    layout,
    disabled,
    confirmDialogOpen,
    inactive,
    history,
    widgetClipboard,
    selectedWidgetLocation,
    selectedRegionId,
  ]);

  function handleAddWidget(regionId: string): void {
    // Own-property lookup (#9585): a prototype-named region id such as
    // "constructor" must not read the inherited Object constructor as the
    // chosen widget definition.
    const definitionId = ownRecordValue(selectedWidgetByRegion, regionId) || "";
    if (!definitionId) return;
    patchLayout((current) => addWidget(current, regionId, definitionId));
    setSelectedWidgetByRegion((prev) => ({ ...prev, [regionId]: "" }));
  }

  function handlePaletteAdd(): void {
    if (!selectedRegionId || !paletteDefinitionId) return;
    const definitionId = paletteDefinitionId;
    const regionId = selectedRegionId;
    patchLayout((current) => addWidget(current, regionId, definitionId));
    setPaletteDefinitionId("");
  }

  function handleSplitRegion(
    path: readonly number[],
    direction: RegionSplitDirection,
  ): void {
    patchLayout((current) => splitRegion(current, path, direction));
  }

  // Shared remove wrapper for the canvas ({@code onRemoveRegion}) and the
  // tree remove button: {@link patchLayout} prunes rename drafts/errors for
  // every id in the removed subtree (see pruneRenameStateForLayout), and
  // the Delete/Backspace key path reaches the same pruning via
  // {@code applyKeyMutation} -> {@code patchLayout}.
  function handleRemoveRegion(path: readonly number[]): void {
    patchLayout((current) => removeRegion(current, path));
  }

  /**
   * Column-span resize (#9245): same {@link patchLayout} history path
   * as split/remove, so a resize is one undo step. The canvas fires this
   * once per drag release / slider key press; the tree select and
   * Alt+[ / Alt+] keys call {@link resizeRegion} directly.
   */
  function handleResizeRegion(path: readonly number[], span: number): void {
    patchLayout((current) => resizeRegion(current, path, span));
  }

  function handleDropRegion(
    fromPath: readonly number[],
    targetPath: readonly number[],
    position: RegionDropPosition,
  ): void {
    patchLayout((current) => moveRegion(current, fromPath, targetPath, position));
  }

  function handleDropNewRegion(
    targetPath: readonly number[],
    position: RegionDropPosition,
    direction: RegionSplitDirection,
  ): void {
    patchLayout((current) =>
      position === "inside"
        ? addChildRegion(current, targetPath, direction)
        : splitRegion(
            current,
            targetPath,
            direction,
            position === "before" ? "before" : "after",
          ),
    );
  }

  function handleDropWidgetDefinition(
    regionId: string,
    definitionId: string,
  ): void {
    setSelectedRegionId(regionId);
    patchLayout((current) => addWidget(current, regionId, definitionId));
  }

  function handleDropWidgetMove(
    fromRegionId: string,
    fromIndex: number,
    toRegionId: string,
  ): void {
    setSelectedRegionId(toRegionId);
    patchLayout((current) =>
      moveWidgetToRegion(current, fromRegionId, fromIndex, toRegionId),
    );
  }

  /**
   * Keyboard equivalent of the canvas widget drag-move (Spec 998 FR-002
   * "reorder widgets across/within regions" + FR-012 keyboard-only; issue
   * #8964 acceptance "drop widgets onto regions via pointer or keyboard"):
   * the tree widget card's destination select + move button calls the same
   * {@link moveWidgetToRegion}, preserving the widget's id/name/bindings.
   * Selection follows the widget to its destination index, the move is
   * announced via the role=status notice, and focus is restored to the
   * destination region treeitem (the source card unmounts on commit).
   */
  function handleKeyboardWidgetMoveToRegion(
    fromRegionId: string,
    fromIndex: number,
    toRegionId: string,
  ): void {
    if (!layout || disabled) return;
    const widget = widgetsForRegion(layout, fromRegionId)[fromIndex];
    if (!widget || fromRegionId === toRegionId) return;
    const next = moveWidgetToRegion(
      layout,
      fromRegionId,
      fromIndex,
      toRegionId,
    );
    if (next === layout) return;
    const destinationIndex = widgetsForRegion(layout, toRegionId).length;
    const destinationRow = flatRegions.find(
      (row) => row.region.regionId === toRegionId,
    );
    if (destinationRow) queueRegionFocus(destinationRow);
    patchLayout(() => next);
    setSelectedRegionId(toRegionId);
    setSelectedWidgetId(widget.id ? widget.id : null);
    setSelectedCanvas(
      widgetCanvasSelection(
        toRegionId,
        destinationIndex,
        widget.id ? widget.id : undefined,
      ),
    );
    setWidgetMoveDestinationByWidget((prev) => {
      const key = `${fromRegionId}:${fromIndex}`;
      if (!(key in prev)) return prev;
      const nextByWidget = { ...prev };
      delete nextByWidget[key];
      return nextByWidget;
    });
    // After patchLayout, whose notice reset would otherwise clear this.
    setNotice(
      DESIGN_MSG.LAYOUT_WIDGET_MOVED_TO_REGION.replace(
        "{0}",
        widget.name || widget.definitionId || "widget",
      ).replace("{1}", toRegionId),
    );
  }

  /**
   * Duplicate a widget in its region (#9370): same model helper as the
   * canvas/tree controls, inserted after the source with a fresh id.
   * Selection follows the copy and the action is announced via the
   * role=status notice (set after {@code patchLayout}, whose notice
   * reset would otherwise clear it — mirroring the keyboard move).
   */
  function handleDuplicateWidget(regionId: string, widgetIndex: number): void {
    if (!layout || disabled) return;
    const widget = widgetsForRegion(layout, regionId)[widgetIndex];
    if (!widget) return;
    const next = duplicateWidget(layout, regionId, widgetIndex);
    if (next === layout) return;
    const copy = widgetsForRegion(next, regionId)[widgetIndex + 1];
    // Focus follows the copy (#9572): queue only once the duplicate is
    // known to apply, so a no-op never leaks a stale restore target.
    if (copy) {
      widgetFocusTargetRef.current = {
        regionId,
        widgetIndex: widgetIndex + 1,
        layout: next,
      };
      suppressNextDrawerInitialFocusRef.current = true;
    }
    patchLayout(() => next);
    setSelectedRegionId(regionId);
    if (copy) {
      setSelectedWidgetId(copy.id ? copy.id : null);
      setSelectedCanvas(
        widgetCanvasSelection(
          regionId,
          widgetIndex + 1,
          copy.id ? copy.id : undefined,
        ),
      );
    }
    setNotice(
      DESIGN_MSG.LAYOUT_WIDGET_DUPLICATED.replace(
        "{0}",
        widget.name || widget.definitionId || "widget",
      ),
    );
  }

  /**
   * Reorder one widget within its region via the tree card's Move up/down
   * buttons (#9572): focus follows the moved widget to its new index (the
   * restore effect targets the widget select control, which stays enabled
   * at both boundaries unlike the move buttons themselves). Boundary
   * moves are no-ops here (the buttons are also disabled), and no focus
   * target is queued unless the move actually applies.
   */
  function handleMoveWidget(
    regionId: string,
    widgetIndex: number,
    delta: -1 | 1,
  ): void {
    if (!layout || disabled) return;
    const widgets = widgetsForRegion(layout, regionId);
    const targetIndex = widgetIndex + delta;
    if (
      widgets[widgetIndex] === undefined ||
      targetIndex < 0 ||
      targetIndex >= widgets.length
    ) {
      return;
    }
    const next = moveWidget(layout, regionId, widgetIndex, delta);
    if (next === layout) return;
    widgetFocusTargetRef.current = {
      regionId,
      widgetIndex: targetIndex,
      layout: next,
    };
    patchLayout(() => next);
  }

  /**
   * Remove one widget via the tree card's Remove button (#9572): focus
   * moves to the adjacent remaining widget in the region (the widget that
   * shifts into the removed slot, or the new last widget), or — when the
   * region becomes empty — to the region treeitem, whose focus handler
   * selects the region. No focus target is queued for a no-op removal.
   */
  function handleRemoveWidget(regionId: string, widgetIndex: number): void {
    if (!layout || disabled) return;
    if (widgetsForRegion(layout, regionId)[widgetIndex] === undefined) {
      return;
    }
    const next = removeWidget(layout, regionId, widgetIndex);
    if (next === layout) return;
    const remaining = widgetsForRegion(next, regionId);
    widgetFocusTargetRef.current = {
      regionId,
      widgetIndex: Math.min(widgetIndex, Math.max(remaining.length - 1, 0)),
      layout: next,
    };
    patchLayout(() => next);
  }

  /**
   * Copy a widget to the internal clipboard (#9489): a deep-copied snapshot
   * (later source edits do not leak into it) plus its source region as the
   * paste fallback. Selection stays on the source widget so the author can
   * navigate to another region and paste there; the copy is announced via
   * the role=status notice.
   */
  function handleCopyWidget(regionId: string, widgetIndex: number): void {
    if (!layout || disabled) return;
    const widget = widgetsForRegion(layout, regionId)[widgetIndex];
    if (!widget) return;
    const clipboard = copyWidgetToClipboard(layout, regionId, widgetIndex);
    if (!clipboard) return;
    setWidgetClipboard(clipboard);
    setSelectedRegionId(regionId);
    setSelectedWidgetId(widget.id ? widget.id : null);
    setSelectedCanvas(
      widgetCanvasSelection(
        regionId,
        widgetIndex,
        widget.id ? widget.id : undefined,
      ),
    );
    setNotice(
      DESIGN_MSG.LAYOUT_WIDGET_COPIED.replace(
        "{0}",
        widget.name || widget.definitionId || "widget",
      ),
    );
  }

  /**
   * Paste the clipboard widget (#9489) through {@code patchLayout}, so the
   * paste is one undoable {@code LayoutHistory} step exactly like duplicate.
   * Target resolution: the explicit {@code requestedRegionId} when given,
   * else the selected widget's region, else the selected region, else the
   * clipboard's source region (model fallback). The pasted copy (fresh id,
   * uniquified name) becomes the selection and the paste is announced.
   * Returns whether a paste actually applied so keyboard handling can decide
   * about preventDefault.
   */
  function handlePasteWidget(requestedRegionId?: string): boolean {
    if (!layout || disabled || !widgetClipboard) return false;
    const targetRegionId = resolveWidgetPasteRegionId(
      layout,
      widgetClipboard,
      requestedRegionId ??
        selectedWidgetLocation?.regionId ??
        selectedRegionId,
    );
    if (!targetRegionId) return false;
    const next = pasteWidgetFromClipboard(
      layout,
      widgetClipboard,
      targetRegionId,
    );
    if (next === layout) return false;
    const pastedIndex = widgetsForRegion(next, targetRegionId).length - 1;
    const copy = widgetsForRegion(next, targetRegionId)[pastedIndex];
    patchLayout(() => next);
    setSelectedRegionId(targetRegionId);
    if (copy) {
      setSelectedWidgetId(copy.id ? copy.id : null);
      setSelectedCanvas(
        widgetCanvasSelection(
          targetRegionId,
          pastedIndex,
          copy.id ? copy.id : undefined,
        ),
      );
    }
    setNotice(
      DESIGN_MSG.LAYOUT_WIDGET_PASTED.replace(
        "{0}",
        widgetClipboard.widget.name ||
          widgetClipboard.widget.definitionId ||
          "widget",
      ).replace("{1}", targetRegionId),
    );
    return true;
  }

  function selectRegion(regionId: string | null): void {
    setSelectedRegionId(regionId);
    // Selecting a region replaces any widget selection (#9489): a stale
    // selectedWidgetId would keep the properties drawer open and hijack
    // Ctrl+V/D/C resolution (selectedWidgetLocation) back to the old region.
    setSelectedWidgetId(null);
    setSelectedCanvas(
      regionId ? regionCanvasSelection(regionId) : null,
    );
  }

  function selectWidget(widgetId: string): void {
    setSelectedWidgetId(widgetId || null);
    if (widgetId && layout) {
      const location = locateWidget(layout, widgetId);
      if (location) {
        setSelectedCanvas(
          widgetCanvasSelection(
            location.regionId,
            location.widgetIndex,
            widgetId,
          ),
        );
      }
    }
  }

  function queueRegionFocus(row: FlatRegionRow): void {
    regionFocusTargetRef.current = {
      regionId: row.region.regionId,
      index: flatIndexByRegionId.get(row.region.regionId) ?? 0,
    };
  }

  // Restore focus to the mutated region's treeitem after the layout commit.
  // Falls back to the same flat index (clamped) when the region was removed.
  useEffect(() => {
    const target = regionFocusTargetRef.current;
    if (!target) return;
    regionFocusTargetRef.current = null;
    const tree = regionTreeRef.current;
    if (!tree) return;
    const items = Array.from(
      tree.querySelectorAll<HTMLElement>("[data-region-id]"),
    );
    const byId = items.find(
      (element) => element.dataset.regionId === target.regionId,
    );
    const element =
      byId ?? items[Math.min(target.index, items.length - 1)];
    if (!element) return;
    // Automatic focus restoration is not an explicit region selection ONLY
    // when the queued target survived the commit: suppress the treeitem
    // onFocus -> selectRegion side effect for this programmatic focus so
    // any widget selection (e.g. the just-moved widget, #9543) survives
    // the restore. When Delete removed the target, `element` is a fallback
    // region at the clamped index: suppressing would leave it focused but
    // unselected (the stale-selection effect clears the deleted region
    // id), so do not suppress — onFocus selects it as on main — and also
    // select it explicitly below rather than relying solely on the
    // programmatic focus event being delivered.
    const isFallbackRegion = !byId;
    regionFocusRestoreRef.current = !isFallbackRegion;
    try {
      focusElement(element);
    } finally {
      regionFocusRestoreRef.current = false;
    }
    if (isFallbackRegion && element.dataset.regionId) {
      const fallbackRegionId = element.dataset.regionId;
      setSelectedRegionId(fallbackRegionId);
      setSelectedWidgetId(null);
      setSelectedCanvas(regionCanvasSelection(fallbackRegionId));
    }
  }, [layout]);

  // Restore focus to the affected widget's select control after a
  // duplicate/remove/move commit (#9572). The widget control testids are
  // keyed by the flat region index, so resolve the region's index from
  // DOM order (the same `[data-region-id]` order the region restore
  // above reads). When the target widget no longer exists — the region
  // emptied on removal — fall back to the region treeitem itself; its
  // onFocus handler selects the region, matching the empty-region rule.
  // The ref is consumed unconditionally so a target can never fire on a
  // later unrelated commit.
  useEffect(() => {
    const target = widgetFocusTargetRef.current;
    if (!target) return;
    // Stale passive flush from an earlier commit: leave the target
    // queued for the mutation commit's own effect pass (see the ref
    // declaration). Consuming it here would focus pre-mutation DOM
    // that the mutation commit is about to remount.
    if (target.layout !== layout) return;
    widgetFocusTargetRef.current = null;
    const tree = regionTreeRef.current;
    if (!tree) return;
    const regionItems = Array.from(
      tree.querySelectorAll<HTMLElement>("[data-region-id]"),
    );
    const regionIndex = regionItems.findIndex(
      (element) => element.dataset.regionId === target.regionId,
    );
    if (regionIndex < 0) return;
    const widgetControl = tree.querySelector<HTMLElement>(
      `[data-testid="design-layout-widget-select-${regionIndex}-${target.widgetIndex}"]`,
    );
    focusElement(widgetControl ?? regionItems[regionIndex]);
    // If the properties drawer is already open in this render, it will
    // not remount for this mutation, so nothing will consume the
    // duplicate suppression flag — clear it here. When the drawer is
    // closed, leave it set: the drawer consumes it if/when this
    // mutation's selection mounts it (#9572).
    if (selectedWidgetLocation) {
      suppressNextDrawerInitialFocusRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout]);

  /**
   * Apply a keyboard region mutation, queueing the post-commit focus restore
   * ONLY when the mutation actually applies. Queueing before the no-op check
   * leaked the target: {@link patchLayout} early-returns on {@code next ===
   * layout} (boundary Alt+Arrow, refused split/Delete), so the restore effect
   * never fired and the stale target yanked focus on the next unrelated commit.
   */
  function applyKeyMutation(
    row: FlatRegionRow,
    mutate: (current: PageTemplateLayout) => PageTemplateLayout,
  ): void {
    if (!layout) return;
    const next = mutate(layout);
    if (next === layout) return;
    queueRegionFocus(row);
    patchLayout(() => next);
  }

  /** Alt+ArrowRight: nest the focused region into its previous sibling. */
  function applyNestIntoPreviousSibling(row: FlatRegionRow): void {
    if (!layout) return;
    const previous = previousSiblingRegionPath(layout, row.path);
    if (!previous) return;
    applyKeyMutation(row, (current) =>
      nestRegion(current, row.path, previous),
    );
  }

  /**
   * Alt+Arrow reorder / nest / outdent shortcuts. Returns true when the
   * key was an Alt+Arrow chord (and so already preventDefaulted), even
   * when the mutation itself is a no-op.
   */
  function handleAltArrowKey(
    event: React.KeyboardEvent<HTMLDivElement>,
    row: FlatRegionRow,
  ): boolean {
    if (!event.altKey) return false;
    const { key } = event;
    if (key === "ArrowUp") {
      event.preventDefault();
      applyKeyMutation(row, (current) => reorderRegion(current, row.path, -1));
      return true;
    }
    if (key === "ArrowDown") {
      event.preventDefault();
      applyKeyMutation(row, (current) => reorderRegion(current, row.path, 1));
      return true;
    }
    if (key === "ArrowRight") {
      event.preventDefault();
      applyNestIntoPreviousSibling(row);
      return true;
    }
    if (key === "ArrowLeft") {
      event.preventDefault();
      applyKeyMutation(row, (current) => outdentRegion(current, row.path));
      return true;
    }
    return false;
  }

  /**
   * Alt+[ / Alt+] column-span shrink/grow (#9245), the keyboard equivalent
   * of the canvas resize handle and the tree Column span select. A
   * token-less region spans the full 12 columns, so growing it is a no-op
   * (no token materializes) while shrinking writes the first token — unless
   * an inline width overrides the reported span (#9290): a same-span
   * grow/shrink (or a token-less grow to 12) with an inline width still
   * commits so the model strips that override (or, when the inline
   * width is not already width:100%, enforces the full width).
   * Returns true when the key was an Alt+bracket chord.
   */
  function handleColumnSpanKey(
    event: React.KeyboardEvent<HTMLDivElement>,
    row: FlatRegionRow,
  ): boolean {
    const { key, altKey } = event;
    if (!altKey || (key !== "[" && key !== "]")) return false;
    event.preventDefault();
    const currentSpan = regionColumnSpan(row.region);
    const baseSpan = currentSpan ?? MAX_REGION_COLUMN_SPAN;
    const nextSpan = clampRegionColumnSpan(baseSpan + (key === "]" ? 1 : -1));
    // #9290: a same-span chord still commits when an inline width overrides
    // the reported span, so resizeRegion strips that override (or enforces
    // width:100% for a token-less region).
    if (currentSpan === nextSpan && !hasInlineWidth(row.region)) return true;
    if (
      currentSpan === null &&
      nextSpan === MAX_REGION_COLUMN_SPAN &&
      (!hasInlineWidth(row.region) || hasFullInlineWidth(row.region))
    ) {
      return true;
    }
    applyKeyMutation(row, (current) =>
      resizeRegion(current, row.path, nextSpan),
    );
    return true;
  }

  function handleRegionKeyDown(
    event: React.KeyboardEvent<HTMLDivElement>,
    row: FlatRegionRow,
  ): void {
    if (disabled || inactive) return;
    if (event.target !== event.currentTarget) return;
    if (handleAltArrowKey(event, row)) return;
    if (handleColumnSpanKey(event, row)) return;
    const { key, altKey, ctrlKey, metaKey } = event;
    if (!altKey && !ctrlKey && !metaKey && (key === "s" || key === "S")) {
      event.preventDefault();
      applyKeyMutation(row, (current) =>
        splitRegion(current, row.path, "horizontal"),
      );
      return;
    }
    if (key === "Delete" || key === "Backspace") {
      event.preventDefault();
      applyKeyMutation(row, (current) => removeRegion(current, row.path));
    }
  }

  async function handleSave(): Promise<void> {
    if (!layout || persistenceBlocked) return;
    const result = validatePageTemplateLayout(
      layout,
      knownWidgetIds.size > 0 ? knownWidgetIds : undefined,
    );
    if (!result.ok) {
      setIssues(result.issues);
      setValidation(result.message);
      setError(null);
      setNotice(null);
      return;
    }
    setBusy(true);
    setError(null);
    setValidation(null);
    setIssues([]);
    setNotice(null);
    // Capture the reconciliation epoch (#9663 Codex round 4): if a
    // metadata refresh lands while this save is in flight, the
    // response below is stale w.r.t. sourceXml and must be
    // re-reconciled after applying it instead of silently winning.
    const reconcileSeqAtStart = metadataReconcileSeqRef.current;
    try {
      const saved = await savePageTemplateLayout(layout);
      setLayout(saved);
      setBaseline(cloneLayout(saved));
      // Persisted state starts a fresh undo history epoch.
      setHistory(createLayoutHistory(saved));
      setNotice(DESIGN_MSG.LAYOUT_SAVED);
      // Region CSS may have migrated on save (region rename): ask an open
      // region CSS panel to reload without dropping an unsaved draft.
      setRegionCssReloadToken((token) => token + 1);
      if (reconcileSeqAtStart !== metadataReconcileSeqRef.current) {
        void reconcileSavedMetadata();
      }
    } catch (e: unknown) {
      setError(editorErrMsg(e, DESIGN_MSG.LAYOUT_SAVE_ERROR));
    } finally {
      setBusy(false);
    }
  }

  function handleExport(): void {
    if (!layout || persistenceBlocked) return;
    try {
      const filename = downloadPageTemplateXml(layout);
      setError(null);
      setNotice(DESIGN_MSG.PT_EXPORT_SUCCESS.replace("{0}", filename));
    } catch (e: unknown) {
      setNotice(null);
      setError(editorErrMsg(e, DESIGN_MSG.PT_EXPORT_ERROR));
    }
  }

  function renderPropertyList(
    regionId: string,
    regionIndex: number,
    widgetIndex: number,
    widget: LayoutWidgetItem,
    list: WidgetPropertyListName,
    heading: string,
    testPrefix: string,
  ): React.ReactElement {
    const rows: LayoutPropertyRow[] = widget[list];
    const base = `design-layout-widget-${testPrefix}`;
    return (
      <div style={{ marginTop: 10 }}>
        <div style={{ fontSize: "0.85rem", color: catalogColors.muted }}>
          {heading}
        </div>
        {rows.map((row, propIndex) => (
          <div
            key={`${base}-${regionIndex}-${widgetIndex}-${propIndex}`}
            data-testid={`${base}-row-${regionIndex}-${widgetIndex}-${propIndex}`}
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr auto",
              gap: "8px",
              marginTop: "6px",
              alignItems: "center",
            }}
          >
            <input
              data-testid={`${base}-name-${regionIndex}-${widgetIndex}-${propIndex}`}
              aria-label={DESIGN_MSG.LAYOUT_PROPERTY_NAME}
              placeholder={DESIGN_MSG.LAYOUT_PROPERTY_NAME}
              style={inputStyle}
              value={row.name}
              disabled={disabled}
              onChange={(e) =>
                patchLayout((current) =>
                  updateWidgetProperty(
                    current,
                    regionId,
                    widgetIndex,
                    list,
                    propIndex,
                    { name: e.target.value },
                  ),
                )
              }
            />
            <input
              data-testid={`${base}-value-${regionIndex}-${widgetIndex}-${propIndex}`}
              aria-label={DESIGN_MSG.LAYOUT_PROPERTY_VALUE}
              placeholder={DESIGN_MSG.LAYOUT_PROPERTY_VALUE}
              style={{ ...inputStyle, fontFamily: "monospace" }}
              value={row.valueJson}
              disabled={disabled}
              onChange={(e) =>
                patchLayout((current) =>
                  updateWidgetProperty(
                    current,
                    regionId,
                    widgetIndex,
                    list,
                    propIndex,
                    { valueJson: e.target.value },
                  ),
                )
              }
            />
            <ActionButton
              testId={`${base}-remove-${regionIndex}-${widgetIndex}-${propIndex}`}
              ariaLabel={DESIGN_MSG.LAYOUT_PROPERTY_REMOVE_ARIA.replace(
                "{0}",
                row.name || String(propIndex),
              )}
              disabled={disabled}
              danger
              onClick={() =>
                patchLayout((current) =>
                  removeWidgetProperty(
                    current,
                    regionId,
                    widgetIndex,
                    list,
                    propIndex,
                  ),
                )
              }
            >
              {DESIGN_MSG.EDITOR_BINDING_REMOVE}
            </ActionButton>
          </div>
        ))}
        <button
          type="button"
          data-testid={`${base}-add-${regionIndex}-${widgetIndex}`}
          disabled={disabled}
          onClick={() =>
            patchLayout((current) =>
              addWidgetProperty(current, regionId, widgetIndex, list),
            )
          }
          style={{
            marginTop: 6,
            padding: "4px 8px",
            background: "transparent",
            border: `1px solid ${catalogColors.softBorder}`,
            borderRadius: 4,
            cursor: disabled ? "not-allowed" : "pointer",
            font: "inherit",
          }}
        >
          {DESIGN_MSG.LAYOUT_PROPERTY_ADD}
        </button>
      </div>
    );
  }

  const editorTemplateLabel = layout?.label || layout?.name || idOrName;
  const headerActionStyle: React.CSSProperties = {
    background: "transparent",
    border: `1px solid ${catalogColors.softBorder}`,
    borderRadius: "4px",
    padding: "6px 12px",
    cursor: "pointer",
    font: "inherit",
  };

  return (
    <div data-testid="design-layout-editor" data-dirty={dirty || undefined}>
      <div
        style={{
          display: "flex",
          gap: 8,
          flexWrap: "wrap",
          marginBottom: "12px",
        }}
      >
        <button
          type="button"
          data-testid="design-layout-back"
          aria-label={DESIGN_MSG.LAYOUT_BACK_ARIA}
          disabled={regionCssBusy || regionCssLeaving || themePanelBusy}
          onClick={() => void handleBack()}
          style={headerActionStyle}
        >
          {DESIGN_MSG.LAYOUT_BACK}
        </button>
        {onOpenMetadata ? (
          // Disabled while a layout save is in flight or the initial
          // load has not settled: overlapping saves and a metadata
          // save reconciled into a null layout both race on stale
          // sourceXml (#9663 rounds 4-5).
          <button
            type="button"
            data-testid="design-layout-editor-metadata"
            aria-label={DESIGN_MSG.PT_METADATA_ARIA.replace(
              "{0}",
              editorTemplateLabel,
            )}
            disabled={busy || loading}
            onClick={onOpenMetadata}
            style={{
              ...headerActionStyle,
              ...(busy || loading
                ? { opacity: 0.5, cursor: "not-allowed" }
                : {}),
            }}
          >
            {DESIGN_MSG.PT_METADATA}
          </button>
        ) : null}
        {onOpenSites ? (
          <button
            type="button"
            data-testid="design-layout-editor-sites"
            aria-label={DESIGN_MSG.PT_SITES_ARIA.replace(
              "{0}",
              editorTemplateLabel,
            )}
            title={
              readOnly ? DESIGN_MSG.PT_SITES_READONLY_HINT : undefined
            }
            disabled={readOnly}
            onClick={onOpenSites}
            style={{
              ...headerActionStyle,
              ...(readOnly ? { opacity: 0.5, cursor: "not-allowed" } : {}),
            }}
          >
            {DESIGN_MSG.PT_SITES}
          </button>
        ) : null}
      </div>

      {error ? (
        <div
          role="alert"
          data-testid="design-layout-error"
          style={{ color: catalogColors.error, marginBottom: "8px" }}
        >
          {error}
        </div>
      ) : null}
      {validation ? (
        <div
          role="alert"
          data-testid="design-layout-validation"
          style={{ color: catalogColors.error, marginBottom: "8px" }}
        >
          {validation}
        </div>
      ) : null}
      {metadataRefreshFailed ? (
        <div
          role="alert"
          data-testid="design-layout-metadata-refresh-error"
          style={{ color: catalogColors.error, marginBottom: "8px" }}
        >
          {DESIGN_MSG.LAYOUT_METADATA_REFRESH_ERROR}{" "}
          <button
            type="button"
            data-testid="design-layout-metadata-refresh-retry"
            onClick={() => void reconcileSavedMetadata()}
            style={{
              background: "transparent",
              border: `1px solid ${catalogColors.error}`,
              color: catalogColors.error,
              borderRadius: 4,
              padding: "2px 8px",
              cursor: "pointer",
              font: "inherit",
            }}
          >
            {DESIGN_MSG.LAYOUT_METADATA_REFRESH_RETRY}
          </button>
        </div>
      ) : null}
      {notice ? (
        <div
          role="status"
          data-testid="design-layout-notice"
          style={{ color: "#276749", marginBottom: "8px" }}
        >
          {notice}
        </div>
      ) : null}
      {readOnly && layout ? (
        <div
          role="status"
          data-testid="design-layout-readonly"
          style={{
            border: `1px solid ${catalogColors.softBorder}`,
            borderRadius: "4px",
            padding: "8px 12px",
            marginBottom: "8px",
            background: "#f7fafc",
          }}
        >
          {DESIGN_MSG.LAYOUT_READONLY_NOTICE}
        </div>
      ) : null}
      {loading ? (
        <div data-testid="design-layout-loading">{DESIGN_MSG.LAYOUT_LOADING}</div>
      ) : null}

      {layout ? (
        <>
          <header style={{ marginBottom: "16px" }}>
            <h2
              style={{ margin: "0 0 4px" }}
              data-testid="design-layout-title"
            >
              {layout.label || layout.name || idOrName}
            </h2>
            <div
              data-testid="design-layout-name"
              style={{
                fontFamily:
                  "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                fontSize: "0.85rem",
                color: catalogColors.muted,
              }}
            >
              {layout.name}
              {layout.id ? ` · ${layout.id}` : ""}
            </div>
            {dirty ? (
              <div
                role="status"
                data-testid="design-layout-dirty"
                style={{
                  color: catalogColors.muted,
                  fontSize: "0.85rem",
                  marginTop: "4px",
                }}
              >
                {DESIGN_MSG.LAYOUT_DIRTY}
              </div>
            ) : null}
            <button
              type="button"
              data-testid="design-layout-editor-usage"
              aria-label={DESIGN_MSG.PT_USAGE_ARIA.replace(
                "{0}",
                layout.label || layout.name || idOrName,
              )}
              onClick={() => setUsageOpen(true)}
              style={{
                marginTop: "8px",
                background: "transparent",
                border: `1px solid ${catalogColors.accent}`,
                color: catalogColors.accent,
                borderRadius: "4px",
                padding: "4px 10px",
                cursor: "pointer",
                font: "inherit",
              }}
            >
              {DESIGN_MSG.PT_USAGE_OPEN}
            </button>
            <PageTemplateUsagePanel
              open={usageOpen}
              templateId={layout.id || idOrName}
              templateLabel={layout.label || layout.name || idOrName}
              onClose={() => setUsageOpen(false)}
            />
          </header>

          <section
            data-testid="design-layout-theme-css"
            style={{ marginBottom: "18px" }}
          >
            <h3 style={{ fontSize: "1rem" }}>{DESIGN_MSG.LAYOUT_THEME_CSS}</h3>
            <div style={{ marginBottom: "10px", maxWidth: 420 }}>
              <label
                htmlFor="design-layout-theme"
                style={{ display: "block", marginBottom: 4 }}
              >
                {DESIGN_MSG.LAYOUT_THEME}
              </label>
              <select
                id="design-layout-theme"
                data-testid="design-layout-theme"
                style={inputStyle}
                value={layout.theme}
                disabled={disabled || regionCssDirty}
                onChange={(e) =>
                  patchLayout((current) => ({
                    ...current,
                    theme: e.target.value,
                  }))
                }
              >
                <option value="">{DESIGN_MSG.LAYOUT_THEME_NONE}</option>
                {layout.theme &&
                !themes.some((theme) => theme.name === layout.theme) ? (
                  <option value={layout.theme}>{layout.theme}</option>
                ) : null}
                {themes.map((theme) => (
                  <option key={theme.name} value={theme.name}>
                    {theme.name}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ marginTop: "8px", marginBottom: "10px" }}>
              <button
                type="button"
                data-testid="design-layout-theme-manage-open"
                aria-label={message(DESIGN_MSG.THEME_MANAGE_OPEN_ARIA)}
                aria-expanded={themePanelOpen}
                disabled={themePanelToggleDisabled}
                onClick={() => setThemePanelOpen((open) => !open)}
                style={{
                  background: "transparent",
                  border: `1px solid ${catalogColors.softBorder}`,
                  borderRadius: "4px",
                  padding: "5px 10px",
                  cursor: themePanelToggleDisabled ? "not-allowed" : "pointer",
                  font: "inherit",
                }}
              >
                {message(DESIGN_MSG.THEME_MANAGE_OPEN)}
              </button>
              {themePanelOpen ? (
                <ThemeManagementPanel
                  selectedTheme={layout.theme}
                  disabled={themePanelDisabled}
                  onBusyChange={setThemePanelBusy}
                  onThemesChanged={handleThemeCatalogChanged}
                  onThemeDeleted={handleThemeDeleted}
                  onClose={() => setThemePanelOpen(false)}
                />
              ) : null}
            </div>
            <label
              htmlFor="design-layout-css-override"
              style={{ display: "block", marginBottom: 4 }}
            >
              {DESIGN_MSG.LAYOUT_CSS_OVERRIDE}
            </label>
            <p style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
              {DESIGN_MSG.LAYOUT_CSS_OVERRIDE_HINT}
            </p>
            <textarea
              id="design-layout-css-override"
              data-testid="design-layout-css-override"
              aria-label={DESIGN_MSG.LAYOUT_CSS_OVERRIDE}
              style={{
                ...inputStyle,
                fontFamily:
                  "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                fontSize: "0.85rem",
                minHeight: "110px",
                resize: "vertical",
                whiteSpace: "pre",
              }}
              value={layout.cssOverride}
              disabled={disabled}
              spellCheck={false}
              onChange={(e) =>
                patchLayout((current) => ({
                  ...current,
                  cssOverride: e.target.value,
                }))
              }
            />
            <div style={{ marginTop: "10px", marginBottom: "4px" }}>
              <button
                type="button"
                data-testid="design-layout-region-css-open"
                aria-label={message(
                  DESIGN_MSG.REGION_CSS_OPEN_ARIA,
                ).replace("{0}", selectedRegionId || "")}
                disabled={
                  disabled ||
                  !layout.theme ||
                  !selectedRegionId ||
                  !regionCssRegionIds.includes(selectedRegionId)
                }
                onClick={() => setRegionCssOpen(true)}
                style={{
                  background: "transparent",
                  border: `1px solid ${catalogColors.softBorder}`,
                  borderRadius: "4px",
                  padding: "5px 10px",
                  cursor:
                    disabled ||
                    !layout.theme ||
                    !selectedRegionId ||
                    !regionCssRegionIds.includes(selectedRegionId)
                      ? "not-allowed"
                      : "pointer",
                  font: "inherit",
                }}
              >
                {message(DESIGN_MSG.REGION_CSS_OPEN)}
              </button>
              {!layout.theme ? (
                <p
                  data-testid="design-layout-region-css-no-theme"
                  style={{
                    color: catalogColors.muted,
                    fontSize: "0.85rem",
                    margin: "4px 0 0",
                  }}
                >
                  {message(DESIGN_MSG.REGION_CSS_NO_THEME)}
                </p>
              ) : selectedRegionId &&
                !regionCssRegionIds.includes(selectedRegionId) ? (
                <p
                  data-testid="design-layout-region-css-unsupported"
                  style={{
                    color: catalogColors.muted,
                    fontSize: "0.85rem",
                    margin: "4px 0 0",
                  }}
                >
                  {message(DESIGN_MSG.REGION_CSS_UNSUPPORTED_REGION)}
                </p>
              ) : null}
            </div>
            {regionCssOpen ? (
              <PageTemplateRegionCssPanel
                theme={layout.theme}
                templateName={layout.name}
                templateId={layout.id || idOrName}
                outerRegionId={
                  flatRegions[0]?.region.regionId ??
                  layout.rootRegion.regionId
                }
                regionIds={regionCssRegionIds}
                selectedRegionId={selectedRegionId}
                preparedKeys={regionCssPreparedKeys}
                invalidatedTheme={themeInvalidation}
                onPreparedKeysChange={(keys) =>
                  setRegionCssPreparedKeys([...keys])
                }
                reloadToken={regionCssReloadToken}
                layoutDirty={dirty}
                disabled={disabled || themePanelBusy}
                onPreviewCssChange={(css) =>
                  setRegionCssPreviewCss(css ?? "")
                }
                onDirtyChange={setRegionCssDirty}
                stagedKeys={regionCssStagedKeys}
                onStagedKeysChange={(keys) =>
                  setRegionCssStagedKeys([...keys])
                }
                onBusyChange={setRegionCssBusy}
                onClose={() => {
                  setRegionCssOpen(false);
                  setRegionCssPreviewCss("");
                  setRegionCssDirty(false);
                }}
              />
            ) : null}
            <PageTemplateStylePreviewPanel
              theme={layout.theme}
              themeCssFilePath={
                themes.find((option) => option.name === layout.theme)
                  ?.cssFilePath
              }
              cssOverride={
                regionCssPreviewCss
                  ? // Production loads region CSS before the template CSS
                    // override; keep that cascade order in the preview.
                    `${regionCssPreviewCss}\n${layout.cssOverride}`.trim()
                  : layout.cssOverride
              }
              regions={flatRegions.map((row) => ({
                regionId: row.region.regionId,
                cssClass: row.region.cssClass,
                depth: row.depth,
                widgets: widgetsForRegion(layout, row.region.regionId).map(
                  (widget) => ({
                    widgetId: widget.id ?? "",
                    name: widget.name ?? "",
                  }),
                ),
              }))}
              viewport={previewViewport}
              onViewportChange={setPreviewViewport}
              customWidth={previewCustomWidth}
              onCustomWidthChange={setPreviewCustomWidth}
              themePreviewEnabled={themePreviewEnabled}
              onThemePreviewToggle={setThemePreviewEnabled}
              selectedTarget={canvasSelectionTarget(selectedCanvas)}
              hoveredTarget={canvasSelectionTarget(hoveredCanvas)}
              onCanvasMessage={handlePreviewCanvasMessage}
            />
          </section>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
              gap: "16px",
              alignItems: "start",
              marginBottom: "18px",
            }}
          >
          <WidgetPalette
            options={widgetOptions}
            query={paletteQuery}
            onQueryChange={setPaletteQuery}
            selectedDefinitionId={paletteDefinitionId}
            onSelectDefinition={setPaletteDefinitionId}
            disabled={disabled}
            selectedRegionId={selectedRegionId || ""}
            onAddToSelectedRegion={handlePaletteAdd}
          />

          <LayoutCanvas
            layout={layout}
            flatRegions={flatRegions}
            widgetOptions={widgetOptions}
            selectedRegionId={selectedRegionId || ""}
            selectedWidgetId={selectedWidgetId || ""}
            disabled={disabled || inactive}
            onSelectRegion={selectRegion}
            onSelectWidget={selectWidget}
            onDropRegion={handleDropRegion}
            onDropNewRegion={handleDropNewRegion}
            onDropWidgetDefinition={handleDropWidgetDefinition}
            onDropWidgetMove={handleDropWidgetMove}
            onSplitRegion={handleSplitRegion}
            onRemoveRegion={handleRemoveRegion}
            onResizeRegion={handleResizeRegion}
            onDuplicateWidget={handleDuplicateWidget}
            onCopyWidget={handleCopyWidget}
            onPasteWidget={(regionId) => {
              handlePasteWidget(regionId);
            }}
            clipboardAvailable={widgetClipboard != null}
            hoveredRegionId={
              hoveredCanvas?.kind === "region" ? hoveredCanvas.regionId : ""
            }
            hoveredWidgetId={
              hoveredCanvas?.kind === "widget"
                ? (hoveredCanvas.widgetId ?? "")
                : ""
            }
            onHoverRegion={(regionId) =>
              hoverCanvas(regionId ? regionCanvasSelection(regionId) : null)
            }
            onHoverWidget={(widget) =>
              hoverCanvas(
                widget
                  ? widgetCanvasSelection(
                      widget.regionId,
                      widget.widgetIndex,
                      widget.widgetId,
                    )
                  : null,
              )
            }
          />

          <section
            data-testid="design-layout-regions"
            style={{ marginBottom: "18px" }}
          >

            <h3 style={{ fontSize: "1rem" }}>{DESIGN_MSG.LAYOUT_REGIONS}</h3>
            <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
              {DESIGN_MSG.LAYOUT_REGIONS_HINT}
            </p>
            <p
              data-testid="design-layout-regions-keyboard-hint"
              style={{ color: catalogColors.muted, fontSize: "0.85rem" }}
            >
              {DESIGN_MSG.LAYOUT_REGION_KEYBOARD_HINT}
            </p>
            <p
              data-testid="design-layout-regions-resize-hint"
              style={{ color: catalogColors.muted, fontSize: "0.85rem" }}
            >
              {DESIGN_MSG.LAYOUT_REGION_RESIZE_HINT}
            </p>
            <p
              data-testid="design-layout-widget-clipboard-hint"
              style={{ color: catalogColors.muted, fontSize: "0.85rem" }}
            >
              {DESIGN_MSG.LAYOUT_WIDGET_CLIPBOARD_HINT}
            </p>
            {widgetOptions.length === 0 ? (
              <div
                data-testid="design-layout-widget-catalog-empty"
                style={{ color: catalogColors.muted, fontSize: "0.85rem" }}
              >
                {DESIGN_MSG.LAYOUT_WIDGET_CATALOG_EMPTY}
              </div>
            ) : null}

            <div role="tree" aria-label={DESIGN_MSG.LAYOUT_REGIONS} ref={regionTreeRef}>
            {flatRegions.map((row, regionIndex) => {
              const region = row.region;
              const widgets = widgetsForRegion(layout, region.regionId);
              const regionErrors = issuesForRegionPath(issues, row.path);
              // Own-property lookup (#9585): renaming a region to a
              // prototype-named id ("constructor", "toString", ...) with no
              // widget chosen yet must not surface the inherited
              // Object.prototype member as the selected widget (which would
              // wrongly enable Add-widget and crash handleAddWidget).
              const selectedWidget =
                ownRecordValue(selectedWidgetByRegion, region.regionId) || "";
              const regionSel = regionCanvasSelection(region.regionId);
              const regionSelected =
                canvasSelectionsEqual(selectedCanvas, regionSel) ||
                selectedRegionId === region.regionId;
              const regionHovered = canvasSelectionsEqual(
                hoveredCanvas,
                regionSel,
              );
              // Drafts/errors key by region id (see handleRenameRegion);
              // own-property lookups keep prototype-named ids safe.
              const renameDraft =
                ownRecordValue(regionIdDrafts, region.regionId) ??
                region.regionId;
              const renameError =
                ownRecordValue(regionRenameErrors, region.regionId) ?? null;
              const previousSibling = previousSiblingRegionPath(
                layout,
                row.path,
              );
              const canNestIntoPrevious =
                previousSibling !== null &&
                canNestRegion(layout, row.path, previousSibling);
              return (
                <div
                  key={row.path.join("-")}
                  data-testid={`design-layout-region-${regionIndex}`}
                  data-selected={regionSelected || undefined}
                  data-hovered={regionHovered || undefined}
                  role="treeitem"
                  aria-level={row.depth + 1}
                  aria-selected={selectedRegionId === region.regionId}
                  aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Alt+ArrowRight Alt+ArrowLeft Alt+[ Alt+] S Delete Ctrl+D Ctrl+C Ctrl+V"
                  tabIndex={0}
                  data-region-id={region.regionId}
                  onFocus={(event) => {
                    // Only a focus on the treeitem itself selects the region.
                    // Focus events bubble in React (focusin), so without this
                    // guard, focusing a descendant control (region Paste
                    // button, CSS-class input, ...) would re-select the region,
                    // clear the widget selection, and unmount the properties
                    // drawer mid-interaction (#9489).
                    if (event.target !== event.currentTarget) return;
                    // Programmatic focus restoration (post-move/mutation):
                    // the move handler already set region + widget
                    // selection, so re-selecting here would clear the
                    // widget selection and close its drawer (#9543).
                    if (regionFocusRestoreRef.current) return;
                    selectRegion(region.regionId);
                    hoverCanvas(regionSel);
                  }}
                  onClick={() => selectRegion(region.regionId)}
                  onKeyDown={(event) => handleRegionKeyDown(event, row)}
                  style={{
                    ...cardStyle,
                    marginLeft: `${row.depth * 16}px`,
                    outline: regionSelected
                      ? `2px solid ${catalogColors.accent}`
                      : regionHovered
                        ? `2px dashed ${catalogColors.accent}`
                        : "none",
                    outlineOffset: "1px",
                  }}
                  onMouseEnter={() => hoverCanvas(regionSel)}
                  onMouseLeave={() => hoverCanvas(null)}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "baseline",
                      gap: 8,
                      flexWrap: "wrap",
                    }}
                  >
                    <span style={{ fontWeight: 600 }}>
                      {DESIGN_MSG.LAYOUT_REGION_ID}
                    </span>
                    <button
                      type="button"
                      data-testid={`design-layout-region-select-${regionIndex}`}
                      aria-pressed={regionSelected}
                      onClick={() => selectCanvas(regionSel)}
                      style={{
                        background: "transparent",
                        border: "none",
                        padding: 0,
                        font: "inherit",
                        cursor: "pointer",
                      }}
                    >
                      <code data-testid={`design-layout-region-id-${regionIndex}`}>
                        {region.regionId}
                      </code>
                    </button>
                  </div>

                  {/* Stop rename clicks bubbling to the treeitem (#9585):
                      its onClick calls selectRegion, which clears the
                      widget selection/drawer before the rename can commit.
                      The container, label, and input all stop propagation,
                      matching the Rename button's existing stopPropagation. */}
                  <div
                    style={{ marginTop: 8, maxWidth: 420 }}
                    onClick={(event) => event.stopPropagation()}
                  >
                    <label
                      htmlFor={`design-layout-region-rename-input-${regionIndex}`}
                      style={{ display: "block", marginBottom: 4 }}
                      onClick={(event) => event.stopPropagation()}
                    >
                      {DESIGN_MSG.LAYOUT_REGION_ID}
                    </label>
                    <div style={{ display: "flex", gap: 8 }}>
                      <input
                        id={`design-layout-region-rename-input-${regionIndex}`}
                        data-testid={`design-layout-region-rename-input-${regionIndex}`}
                        style={inputStyle}
                        value={renameDraft}
                        disabled={disabled}
                        onClick={(event) => event.stopPropagation()}
                        aria-describedby={
                          renameError
                            ? `design-layout-region-rename-error-${regionIndex}`
                            : undefined
                        }
                        onChange={(e) => {
                          setRegionIdDrafts((prev) => ({
                            ...prev,
                            [region.regionId]: e.target.value,
                          }));
                          setRegionRenameErrors((prev) =>
                            withoutRecordKey(prev, region.regionId),
                          );
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleRenameRegion(row);
                          }
                        }}
                      />
                      <ActionButton
                        testId={`design-layout-region-rename-${regionIndex}`}
                        ariaLabel={DESIGN_MSG.LAYOUT_REGION_RENAME_ARIA.replace(
                          "{0}",
                          region.regionId,
                        )}
                        disabled={
                          disabled || renameDraft.trim() === region.regionId
                        }
                        stopPropagation
                        onClick={() => handleRenameRegion(row)}
                      >
                        {DESIGN_MSG.LAYOUT_REGION_RENAME}
                      </ActionButton>
                    </div>
                    {renameError ? (
                      <div
                        role="alert"
                        id={`design-layout-region-rename-error-${regionIndex}`}
                        data-testid={`design-layout-region-rename-error-${regionIndex}`}
                        style={{ color: catalogColors.error, marginTop: 6 }}
                      >
                        {renameError}
                      </div>
                    ) : null}
                  </div>
                  {regionErrors.length > 0 ? (
                    <div
                      role="alert"
                      data-testid={`design-layout-region-error-${regionIndex}`}
                      style={{ color: catalogColors.error, marginTop: 6 }}
                    >
                      {regionErrors.join(" ")}
                    </div>
                  ) : null}

                  <div style={{ marginTop: 8, maxWidth: 420 }}>
                    <label
                      htmlFor={`design-layout-region-cssclass-${regionIndex}`}
                      style={{ display: "block", marginBottom: 4 }}
                    >
                      {DESIGN_MSG.LAYOUT_REGION_CSS_CLASS}
                    </label>
                    <input
                      id={`design-layout-region-cssclass-${regionIndex}`}
                      data-testid={`design-layout-region-cssclass-${regionIndex}`}
                      style={inputStyle}
                      value={region.cssClass}
                      disabled={disabled}
                      onChange={(e) =>
                        patchLayout((current) =>
                          updateRegionCssClass(
                            current,
                            row.path,
                            e.target.value,
                          ),
                        )
                      }
                    />
                  </div>

                  <div style={{ marginTop: 8, maxWidth: 420 }}>
                    <label
                      htmlFor={`design-layout-region-span-${regionIndex}`}
                      style={{ display: "block", marginBottom: 4 }}
                    >
                      {DESIGN_MSG.LAYOUT_REGION_COLUMN_SPAN}
                    </label>
                    <select
                      id={`design-layout-region-span-${regionIndex}`}
                      data-testid={`design-layout-region-span-${regionIndex}`}
                      aria-label={DESIGN_MSG.LAYOUT_REGION_COLUMN_SPAN_ARIA.replace(
                        "{0}",
                        region.regionId,
                      )}
                      style={inputStyle}
                      value={regionColumnSpan(region) ?? ""}
                      disabled={disabled}
                      onChange={(e) => {
                        // Empty value = Full width (no span): remove the
                        // token and enforce width:100% through the same
                        // undoable patch path (#9290), so users can always
                        // return to the token-less state and a floated
                        // region in a horizontal split stays full width.
                        if (!e.target.value) {
                          patchLayout((current) =>
                            removeRegionColumnSpan(current, row.path),
                          );
                          return;
                        }
                        const nextSpan = Number(e.target.value);
                        patchLayout((current) =>
                          resizeRegion(current, row.path, nextSpan),
                        );
                      }}
                    >
                      <option value="">
                        {DESIGN_MSG.LAYOUT_REGION_COLUMN_SPAN_UNSPECIFIED}
                      </option>
                      {Array.from(
                        { length: MAX_REGION_COLUMN_SPAN },
                        (_unused, i) => i + 1,
                      ).map((span) => (
                        <option key={span} value={span}>
                          {DESIGN_MSG.LAYOUT_REGION_COLUMN_SPAN_OPTION.replace(
                            "{0}",
                            String(span),
                          )}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div
                    style={{
                      marginTop: 10,
                      display: "flex",
                      gap: 8,
                      flexWrap: "wrap",
                    }}
                  >
                    <ActionButton
                      testId={`design-layout-region-up-${regionIndex}`}
                      ariaLabel={DESIGN_MSG.LAYOUT_REGION_MOVE_UP_ARIA.replace(
                        "{0}",
                        region.regionId,
                      )}
                      disabled={
                        disabled || !canReorderRegion(layout, row.path, -1)
                      }
                      onClick={() =>
                        patchLayout((current) =>
                          reorderRegion(current, row.path, -1),
                        )
                      }
                    >
                      {DESIGN_MSG.LAYOUT_REGION_MOVE_UP}
                    </ActionButton>
                    <ActionButton
                      testId={`design-layout-region-down-${regionIndex}`}
                      ariaLabel={DESIGN_MSG.LAYOUT_REGION_MOVE_DOWN_ARIA.replace(
                        "{0}",
                        region.regionId,
                      )}
                      disabled={
                        disabled || !canReorderRegion(layout, row.path, 1)
                      }
                      onClick={() =>
                        patchLayout((current) =>
                          reorderRegion(current, row.path, 1),
                        )
                      }
                    >
                      {DESIGN_MSG.LAYOUT_REGION_MOVE_DOWN}
                    </ActionButton>
                    <ActionButton
                      testId={`design-layout-region-nest-${regionIndex}`}
                      ariaLabel={DESIGN_MSG.LAYOUT_REGION_NEST_ARIA.replace(
                        "{0}",
                        region.regionId,
                      )}
                      disabled={disabled || !canNestIntoPrevious}
                      onClick={() => {
                        if (!previousSibling) return;
                        patchLayout((current) =>
                          nestRegion(current, row.path, previousSibling),
                        );
                      }}
                    >
                      {DESIGN_MSG.LAYOUT_REGION_NEST}
                    </ActionButton>
                    <ActionButton
                      testId={`design-layout-region-outdent-${regionIndex}`}
                      ariaLabel={DESIGN_MSG.LAYOUT_REGION_OUTDENT_ARIA.replace(
                        "{0}",
                        region.regionId,
                      )}
                      disabled={
                        disabled || !canOutdentRegion(layout, row.path)
                      }
                      onClick={() =>
                        patchLayout((current) =>
                          outdentRegion(current, row.path),
                        )
                      }
                    >
                      {DESIGN_MSG.LAYOUT_REGION_OUTDENT}
                    </ActionButton>
                    <ActionButton
                      testId={`design-layout-region-split-${regionIndex}`}
                      ariaLabel={DESIGN_MSG.LAYOUT_REGION_SPLIT_ARIA.replace(
                        "{0}",
                        region.regionId,
                      )}
                      disabled={disabled || !canSplitRegion(layout, row.path)}
                      onClick={() =>
                        patchLayout((current) =>
                          splitRegion(current, row.path, "horizontal"),
                        )
                      }
                    >
                      {DESIGN_MSG.LAYOUT_REGION_SPLIT}
                    </ActionButton>
                    <ActionButton
                      testId={`design-layout-region-add-${regionIndex}`}
                      ariaLabel={DESIGN_MSG.LAYOUT_REGION_ADD_ARIA.replace(
                        "{0}",
                        region.regionId,
                      )}
                      disabled={disabled}
                      onClick={() =>
                        patchLayout((current) =>
                          addChildRegion(current, row.path),
                        )
                      }
                    >
                      {DESIGN_MSG.LAYOUT_REGION_ADD}
                    </ActionButton>
                    <ActionButton
                      testId={`design-layout-region-remove-${regionIndex}`}
                      ariaLabel={DESIGN_MSG.LAYOUT_REGION_REMOVE_ARIA.replace(
                        "{0}",
                        region.regionId,
                      )}
                      disabled={disabled || !canRemoveRegion(layout, row.path)}
                      danger
                      onClick={() => handleRemoveRegion(row.path)}
                    >
                      {DESIGN_MSG.LAYOUT_REGION_REMOVE}
                    </ActionButton>
                  </div>

                  <div style={{ marginTop: 12 }}>
                    <div
                      style={{
                        fontSize: "0.9rem",
                        fontWeight: 600,
                        color: catalogColors.muted,
                      }}
                    >
                      {DESIGN_MSG.LAYOUT_WIDGETS}
                    </div>
                    {widgets.length === 0 ? (
                      <div
                        data-testid={`design-layout-widgets-empty-${regionIndex}`}
                        style={{ color: catalogColors.empty, fontSize: "0.85rem" }}
                      >
                        {DESIGN_MSG.LAYOUT_WIDGETS_EMPTY}
                      </div>
                    ) : null}
                    {widgets.map((widget, widgetIndex) => {
                      const widgetErrors = issuesForWidget(
                        issues,
                        row.path,
                        widgetIndex,
                      );
                      const defOptions = widgetOptions.map((option) => option);
                      const hasCurrentOption = defOptions.some(
                        (option) => option.id === widget.definitionId,
                      );
                      const widgetSel = widgetCanvasSelection(
                        region.regionId,
                        widgetIndex,
                        widget.id ? widget.id : undefined,
                      );
                      const widgetSelected = canvasSelectionsEqual(
                        selectedCanvas,
                        widgetSel,
                      );
                      const widgetHovered = canvasSelectionsEqual(
                        hoveredCanvas,
                        widgetSel,
                      );
                      const widgetMoveKey = `${region.regionId}:${widgetIndex}`;
                      const widgetMoveDestination =
                        widgetMoveDestinationByWidget[widgetMoveKey] ?? "";
                      const widgetMoveTargets = flatRegions.filter(
                        (row) => row.region.regionId !== region.regionId,
                      );
                      return (
                        <div
                          key={`${widget.id || "new"}-${widgetIndex}`}
                          data-testid={`design-layout-widget-${regionIndex}-${widgetIndex}`}
                          data-selected={widgetSelected || undefined}
                          data-hovered={widgetHovered || undefined}
                          style={{
                            ...widgetCardStyle,
                            background: widgetSelected ? "#ebf4ff" : "#fff",
                            outline: widgetSelected
                              ? `2px solid ${catalogColors.accent}`
                              : widgetHovered
                                ? `2px dashed ${catalogColors.accent}`
                                : "none",
                            outlineOffset: "1px",
                          }}
                          onClick={(e) => {
                            // Widget clicks must not bubble to the region
                            // treeitem's selectRegion handler, which would
                            // overwrite the widget canvas selection.
                            e.stopPropagation();
                          }}
                          onMouseEnter={() => hoverCanvas(widgetSel)}
                          onMouseLeave={() => hoverCanvas(regionSel)}
                          onFocus={(e) => {
                            // Keep the containing region card from
                            // overwriting widget focus hover (focus bubbles).
                            e.stopPropagation();
                            hoverCanvas(widgetSel);
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: 8,
                              flexWrap: "wrap",
                            }}
                          >
                            <button
                              type="button"
                              data-testid={`design-layout-widget-select-${regionIndex}-${widgetIndex}`}
                              aria-pressed={widgetSelected}
                              onClick={(e) => {
                                e.stopPropagation();
                                selectCanvas(widgetSel);
                              }}
                              style={{
                                background: "transparent",
                                border: "none",
                                padding: 0,
                                font: "inherit",
                                cursor: "pointer",
                                textAlign: "left",
                              }}
                            >
                              <code
                                data-testid={`design-layout-widget-def-label-${regionIndex}-${widgetIndex}`}
                              >
                                {widget.definitionId || "(none)"}
                                {widget.id ? ` · ${widget.id}` : ""}
                              </code>
                            </button>
                            <div style={{ display: "flex", gap: 6 }}>
                              <ActionButton
                                testId={`design-layout-widget-up-${regionIndex}-${widgetIndex}`}
                                ariaLabel={DESIGN_MSG.LAYOUT_WIDGET_MOVE_UP_ARIA.replace(
                                  "{0}",
                                  widget.name || widget.definitionId || "widget",
                                )}
                                disabled={disabled || widgetIndex === 0}
                                onClick={() =>
                                  handleMoveWidget(region.regionId, widgetIndex, -1)
                                }
                              >
                                {DESIGN_MSG.LAYOUT_WIDGET_MOVE_UP}
                              </ActionButton>
                              <ActionButton
                                testId={`design-layout-widget-down-${regionIndex}-${widgetIndex}`}
                                ariaLabel={DESIGN_MSG.LAYOUT_WIDGET_MOVE_DOWN_ARIA.replace(
                                  "{0}",
                                  widget.name || widget.definitionId || "widget",
                                )}
                                disabled={
                                  disabled ||
                                  widgetIndex === widgets.length - 1
                                }
                                onClick={() =>
                                  handleMoveWidget(region.regionId, widgetIndex, 1)
                                }
                              >
                                {DESIGN_MSG.LAYOUT_WIDGET_MOVE_DOWN}
                              </ActionButton>
                              <ActionButton
                                testId={`design-layout-widget-remove-${regionIndex}-${widgetIndex}`}
                                ariaLabel={DESIGN_MSG.LAYOUT_WIDGET_REMOVE_ARIA.replace(
                                  "{0}",
                                  widget.name || widget.definitionId || "widget",
                                ).replace("{1}", region.regionId)}
                                disabled={disabled}
                                danger
                                onClick={() =>
                                  handleRemoveWidget(region.regionId, widgetIndex)
                                }
                              >
                                {DESIGN_MSG.LAYOUT_WIDGET_REMOVE}
                              </ActionButton>
                              <ActionButton
                                testId={`design-layout-widget-duplicate-${regionIndex}-${widgetIndex}`}
                                ariaLabel={DESIGN_MSG.LAYOUT_WIDGET_DUPLICATE_ARIA.replace(
                                  "{0}",
                                  widget.name || widget.definitionId || "widget",
                                )}
                                disabled={disabled}
                                onClick={() =>
                                  handleDuplicateWidget(
                                    region.regionId,
                                    widgetIndex,
                                  )
                                }
                              >
                                {DESIGN_MSG.LAYOUT_WIDGET_DUPLICATE}
                              </ActionButton>
                              <ActionButton
                                testId={`design-layout-widget-copy-${regionIndex}-${widgetIndex}`}
                                ariaLabel={DESIGN_MSG.LAYOUT_WIDGET_COPY_ARIA.replace(
                                  "{0}",
                                  widget.name || widget.definitionId || "widget",
                                )}
                                disabled={disabled}
                                onClick={() =>
                                  handleCopyWidget(
                                    region.regionId,
                                    widgetIndex,
                                  )
                                }
                              >
                                {DESIGN_MSG.LAYOUT_WIDGET_COPY}
                              </ActionButton>
                              <ActionButton
                                testId={`design-layout-widget-paste-${regionIndex}-${widgetIndex}`}
                                ariaLabel={DESIGN_MSG.LAYOUT_WIDGET_PASTE_ARIA.replace(
                                  "{0}",
                                  region.regionId,
                                )}
                                disabled={disabled || !widgetClipboard}
                                onClick={() =>
                                  handlePasteWidget(region.regionId)
                                }
                              >
                                {DESIGN_MSG.LAYOUT_WIDGET_PASTE}
                              </ActionButton>
                            </div>
                          </div>
                          {widgetMoveTargets.length > 0 ? (
                            <div
                              style={{
                                display: "flex",
                                gap: 8,
                                alignItems: "flex-end",
                                flexWrap: "wrap",
                                marginTop: 8,
                              }}
                            >
                              <div style={{ flex: "1 1 200px", maxWidth: 320 }}>
                                <label
                                  htmlFor={`design-layout-widget-move-region-${regionIndex}-${widgetIndex}`}
                                  style={{
                                    display: "block",
                                    marginBottom: 4,
                                    fontSize: "0.85rem",
                                  }}
                                >
                                  {DESIGN_MSG.LAYOUT_WIDGET_MOVE_DESTINATION}
                                </label>
                                <select
                                  id={`design-layout-widget-move-region-${regionIndex}-${widgetIndex}`}
                                  data-testid={`design-layout-widget-move-region-${regionIndex}-${widgetIndex}`}
                                  style={inputStyle}
                                  value={widgetMoveDestination}
                                  disabled={disabled}
                                  onChange={(e) =>
                                    setWidgetMoveDestinationByWidget((prev) => ({
                                      ...prev,
                                      [widgetMoveKey]: e.target.value,
                                    }))
                                  }
                                >
                                  <option value="">
                                    {
                                      DESIGN_MSG.LAYOUT_WIDGET_MOVE_DESTINATION_CHOOSE
                                    }
                                  </option>
                                  {widgetMoveTargets.map((row) => (
                                    <option
                                      key={row.region.regionId}
                                      value={row.region.regionId}
                                    >
                                      {row.region.regionId}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <ActionButton
                                testId={`design-layout-widget-move-to-region-${regionIndex}-${widgetIndex}`}
                                ariaLabel={DESIGN_MSG.LAYOUT_WIDGET_MOVE_TO_REGION_ARIA.replace(
                                  "{0}",
                                  widget.name ||
                                    widget.definitionId ||
                                    "widget",
                                ).replace("{1}", widgetMoveDestination)}
                                disabled={
                                  disabled ||
                                  !widgetMoveDestination ||
                                  widgetMoveDestination === region.regionId
                                }
                                onClick={() => {
                                  if (!widgetMoveDestination) return;
                                  handleKeyboardWidgetMoveToRegion(
                                    region.regionId,
                                    widgetIndex,
                                    widgetMoveDestination,
                                  );
                                }}
                              >
                                {DESIGN_MSG.LAYOUT_WIDGET_MOVE_TO_REGION}
                              </ActionButton>
                            </div>
                          ) : null}
                          {widgetErrors.length > 0 ? (
                            <div
                              role="alert"
                              data-testid={`design-layout-widget-error-${regionIndex}-${widgetIndex}`}
                              style={{
                                color: catalogColors.error,
                                marginTop: 6,
                              }}
                            >
                              {widgetErrors.join(" ")}
                            </div>
                          ) : null}

                          <div
                            style={{
                              display: "grid",
                              gridTemplateColumns:
                                "repeat(auto-fit, minmax(220px, 1fr))",
                              gap: "10px",
                              marginTop: 10,
                            }}
                          >
                            <div>
                              <label
                                htmlFor={`design-layout-widget-def-${regionIndex}-${widgetIndex}`}
                                style={{
                                  display: "block",
                                  marginBottom: 4,
                                  fontSize: "0.85rem",
                                }}
                              >
                                {DESIGN_MSG.LAYOUT_WIDGET_DEFINITION}
                              </label>
                              <select
                                id={`design-layout-widget-def-${regionIndex}-${widgetIndex}`}
                                data-testid={`design-layout-widget-def-${regionIndex}-${widgetIndex}`}
                                style={inputStyle}
                                value={widget.definitionId}
                                disabled={disabled}
                                onChange={(e) =>
                                  patchLayout((current) =>
                                    updateWidget(
                                      current,
                                      region.regionId,
                                      widgetIndex,
                                      (currentWidget) => ({
                                        ...currentWidget,
                                        definitionId: e.target.value,
                                      }),
                                    ),
                                  )
                                }
                              >
                                {!hasCurrentOption && widget.definitionId ? (
                                  <option value={widget.definitionId}>
                                    {`${DESIGN_MSG.LAYOUT_WIDGET_CURRENT} (${widget.definitionId})`}
                                  </option>
                                ) : null}
                                {defOptions.map((option) => (
                                  <option key={option.id} value={option.id}>
                                    {`${option.label || option.name} (${option.id})`}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label
                                htmlFor={`design-layout-widget-name-${regionIndex}-${widgetIndex}`}
                                style={{
                                  display: "block",
                                  marginBottom: 4,
                                  fontSize: "0.85rem",
                                }}
                              >
                                {DESIGN_MSG.LAYOUT_WIDGET_NAME}
                              </label>
                              <input
                                id={`design-layout-widget-name-${regionIndex}-${widgetIndex}`}
                                data-testid={`design-layout-widget-name-${regionIndex}-${widgetIndex}`}
                                style={inputStyle}
                                value={widget.name}
                                disabled={disabled}
                                onChange={(e) =>
                                  patchLayout((current) =>
                                    updateWidget(
                                      current,
                                      region.regionId,
                                      widgetIndex,
                                      (currentWidget) => ({
                                        ...currentWidget,
                                        name: e.target.value,
                                      }),
                                    ),
                                  )
                                }
                              />
                            </div>
                            <div>
                              <label
                                htmlFor={`design-layout-widget-desc-${regionIndex}-${widgetIndex}`}
                                style={{
                                  display: "block",
                                  marginBottom: 4,
                                  fontSize: "0.85rem",
                                }}
                              >
                                {DESIGN_MSG.LAYOUT_WIDGET_DESCRIPTION}
                              </label>
                              <input
                                id={`design-layout-widget-desc-${regionIndex}-${widgetIndex}`}
                                data-testid={`design-layout-widget-desc-${regionIndex}-${widgetIndex}`}
                                style={inputStyle}
                                value={widget.description}
                                disabled={disabled}
                                onChange={(e) =>
                                  patchLayout((current) =>
                                    updateWidget(
                                      current,
                                      region.regionId,
                                      widgetIndex,
                                      (currentWidget) => ({
                                        ...currentWidget,
                                        description: e.target.value,
                                      }),
                                    ),
                                  )
                                }
                              />
                            </div>
                          </div>

                          <div style={{ marginTop: 8 }}>
                            <div
                              style={{
                                fontSize: "0.85rem",
                                fontWeight: 600,
                                color: catalogColors.muted,
                              }}
                            >
                              {DESIGN_MSG.LAYOUT_WIDGET_CONFIG}
                            </div>
                            {renderPropertyList(
                              region.regionId,
                              regionIndex,
                              widgetIndex,
                              widget,
                              "properties",
                              DESIGN_MSG.LAYOUT_WIDGET_PROPERTIES,
                              "prop",
                            )}
                            {renderPropertyList(
                              region.regionId,
                              regionIndex,
                              widgetIndex,
                              widget,
                              "cssProperties",
                              DESIGN_MSG.LAYOUT_WIDGET_CSS_PROPERTIES,
                              "cssprop",
                            )}
                          </div>
                        </div>
                      );
                    })}

                    <div
                      style={{
                        marginTop: 10,
                        display: "flex",
                        gap: 8,
                        flexWrap: "wrap",
                        alignItems: "center",
                      }}
                    >
                      <label
                        htmlFor={`design-layout-add-widget-select-${regionIndex}`}
                        style={{ fontSize: "0.85rem" }}
                      >
                        {DESIGN_MSG.LAYOUT_WIDGET_DEFINITION}
                      </label>
                      <select
                        id={`design-layout-add-widget-select-${regionIndex}`}
                        data-testid={`design-layout-add-widget-select-${regionIndex}`}
                        style={{ ...inputStyle, width: "auto", minWidth: 220 }}
                        value={selectedWidget}
                        disabled={disabled}
                        onChange={(e) =>
                          setSelectedWidgetByRegion((prev) => ({
                            ...prev,
                            [region.regionId]: e.target.value,
                          }))
                        }
                      >
                        <option value="">{DESIGN_MSG.LAYOUT_WIDGET_CHOOSE}</option>
                        {widgetOptions.map((option) => (
                          <option key={option.id} value={option.id}>
                            {`${option.label || option.name} (${option.id})`}
                          </option>
                        ))}
                      </select>
                      <ActionButton
                        testId={`design-layout-add-widget-${regionIndex}`}
                        ariaLabel={DESIGN_MSG.LAYOUT_WIDGET_ADD_ARIA.replace(
                          "{0}",
                          region.regionId,
                        )}
                        disabled={disabled || !selectedWidget}
                        onClick={() => handleAddWidget(region.regionId)}
                      >
                        {DESIGN_MSG.LAYOUT_WIDGET_ADD}
                      </ActionButton>
                      {/* Stop propagation (#9489): this row sits inside the
                          region treeitem, whose onClick calls selectRegion —
                          without the stop, that runs after handlePasteWidget
                          and clears the pasted widget's selection (and its
                          properties drawer). */}
                      <span onClick={(e) => e.stopPropagation()}>
                        <ActionButton
                          testId={`design-layout-widget-paste-region-${regionIndex}`}
                          ariaLabel={DESIGN_MSG.LAYOUT_WIDGET_PASTE_ARIA.replace(
                            "{0}",
                            region.regionId,
                          )}
                          disabled={disabled || !widgetClipboard}
                          onClick={() => handlePasteWidget(region.regionId)}
                        >
                          {DESIGN_MSG.LAYOUT_WIDGET_PASTE}
                        </ActionButton>
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
            </div>
          </section>
          </div>

          {selectedWidgetLocation ? (
            <WidgetPropertiesDrawer
              regionId={selectedWidgetLocation.regionId}
              widgetIndex={selectedWidgetLocation.widgetIndex}
              widget={selectedWidgetLocation.widget}
              widgetOptions={widgetOptions}
              errors={drawerErrors}
              disabled={disabled}
              shouldSuppressInitialFocus={() => {
                const suppress =
                  suppressNextDrawerInitialFocusRef.current;
                suppressNextDrawerInitialFocusRef.current = false;
                return suppress;
              }}
              onClose={() => setSelectedWidgetId(null)}
              onPatch={patchLayout}
            />
          ) : null}

          <div style={{ display: "flex", gap: 8 }}>
            <ActionButton
              testId="design-layout-export"
              ariaLabel={DESIGN_MSG.PT_EXPORT_ARIA.replace(
                "{0}",
                layout.label || layout.name || idOrName,
              )}
              disabled={busy || persistenceBlocked}
              onClick={handleExport}
            >
              {DESIGN_MSG.PT_EXPORT}
            </ActionButton>
            <ActionButton
              testId="design-layout-undo"
              ariaLabel={DESIGN_MSG.LAYOUT_UNDO_ARIA}
              disabled={
                disabled || !history || !canUndoLayoutHistory(history)
              }
              onClick={handleUndo}
            >
              {DESIGN_MSG.LAYOUT_UNDO}
            </ActionButton>
            <ActionButton
              testId="design-layout-redo"
              ariaLabel={DESIGN_MSG.LAYOUT_REDO_ARIA}
              disabled={
                disabled || !history || !canRedoLayoutHistory(history)
              }
              onClick={handleRedo}
            >
              {DESIGN_MSG.LAYOUT_REDO}
            </ActionButton>
            <button
              type="button"
              data-testid="design-layout-save"
              aria-label={DESIGN_MSG.EDITOR_SAVE}
              disabled={disabled || !dirty || persistenceBlocked}
              onClick={() => void handleSave()}
              style={{
                padding: "8px 16px",
                background:
                  dirty && !persistenceBlocked
                    ? catalogColors.accent
                    : catalogColors.disabled,
                color: "#fff",
                border: "none",
                borderRadius: "4px",
                cursor:
                  disabled || !dirty || persistenceBlocked
                    ? "not-allowed"
                    : "pointer",
                font: "inherit",
              }}
            >
              {DESIGN_MSG.EDITOR_SAVE}
            </button>
          </div>
        </>
      ) : null}
      {dialogs.element}
    </div>
  );
}
