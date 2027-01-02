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
import {
  buildRegionCssRuleCss,
  clearRegionCssCache,
  deleteRegionCss,
  getRegionCss,
  mergeRegionCss,
  nonBlankRegionCssProperties,
  prepareRegionCssForEdit,
  saveRegionCss,
  validateRegionCssProperties,
  type RegionCssValidationIssue,
  type ThemeRegionCssDeletedEntry,
  type ThemeRegionCssProperty,
} from "../api/design/themeRegionCssApi";
import { withCmsContextPrefix } from "../api/paths";
import { catalogColors } from "../developer/catalogStyles";
import { message } from "../i18n/message";
import { DESIGN_MSG } from "./messages";
import {
  resolveCssUrlsAgainstStylesheet,
  sanitizeCssOverrideForPreview,
  themeRegionStylesheetPreviewUrl,
} from "./pageTemplateStylePreview";

export interface PageTemplateRegionCssPanelProps {
  theme: string;
  templateName: string;
  templateId: string;
  /** Most outer region id — the rule's outer selector segment. */
  outerRegionId: string;
  /** Every current template region id, in tree order. */
  regionIds: readonly string[];
  /** Region currently selected in the editor (tree or canvas). */
  selectedRegionId: string | null;
  /**
   * Cache-preparation keys ({@code theme + "\0" + templateName}) owned by the
   * editor session: once prepareForEdit ran for a theme/template the panel
   * must not run it again on reopen or when switching themes back and forth,
   * because prepareForEdit overwrites the session cache from persisted CSS
   * and would drop staged saves/resets.
   */
  preparedKeys?: readonly string[];
  /** Reports the cache-preparation keys this panel session has prepared. */
  onPreparedKeysChange?: (keys: readonly string[]) => void;
  /**
   * Incremented by the host editor after a successful layout save so the
   * panel reloads region CSS (the server migrates region CSS on rename).
   * A dirty draft is preserved rather than overwritten.
   */
  reloadToken?: number;
  /**
   * True while the hosting layout editor has unpersisted layout edits.
   * mergeRegionCSS filters cached rules against the persisted template's
   * region tree, so a merge is refused until the layout is saved.
   */
  layoutDirty?: boolean;
  disabled?: boolean;
  /** Sanitized region rule CSS for the live preview (null clears it). */
  onPreviewCssChange?: (css: string | null) => void;
  /** Reports whether the region CSS panel holds unsaved edits. */
  onDirtyChange?: (dirty: boolean) => void;
  /**
   * Cache keys whose session cache holds staged (saved/reset) region CSS
   * changes not yet merged into the persisted theme CSS; owned by the editor
   * so closing/reopening the panel keeps every theme's unmerged warning.
   */
  stagedKeys?: readonly string[];
  /** Reports the current staged cache keys after every cache mutation. */
  onStagedKeysChange?: (keys: readonly string[]) => void;
  /**
   * Latest theme deleted by the host editor (#9822), with a monotonic token
   * so repeat deletions of a re-created name re-trigger invalidation. The
   * panel purges every prepared/staged/pending-deletion entry scoped to that
   * theme and drops a loaded draft for it, so a theme re-created under the
   * same name can never load or merge the deleted theme's cached rules.
   */
  invalidatedTheme?: { name: string; token: number } | null;
  /** Reports whether a cache mutation / load is currently in flight. */
  onBusyChange?: (busy: boolean) => void;
  onClose: () => void;
}

type PendingDiscardAction =
  | { kind: "switch"; regionId: string }
  | { kind: "refresh" }
  | { kind: "reset" }
  | { kind: "clear-cache" }
  | { kind: "close" };

const inputStyle: React.CSSProperties = {
  padding: "7px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  font: "inherit",
  width: "100%",
  boxSizing: "border-box",
};

const actionButtonStyle: React.CSSProperties = {
  padding: "5px 10px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  background: "transparent",
  color: catalogColors.text,
  cursor: "pointer",
  font: "inherit",
};

function errMsg(err: unknown, fallback: string): string {
  if (isSessionRedirectError(err)) return message(DESIGN_MSG.SESSION_REDIRECT);
  if (isApiError(err)) {
    const fromBody = extractRestErrorMessage(err.body);
    if (fromBody) return `${fallback} ${fromBody}`;
    return `${fallback} (${err.status})`;
  }
  if (err instanceof Error && err.message) return `${fallback} ${err.message}`;
  return fallback;
}

function normalizeRow(row: ThemeRegionCssProperty): ThemeRegionCssProperty {
  return { name: row.name ?? "", value: row.value ?? "" };
}

function rowsKey(rows: readonly ThemeRegionCssProperty[]): string {
  return JSON.stringify(rows.map(normalizeRow));
}

function validationMessage(issue: RegionCssValidationIssue): string {
  if (issue.code === "region-id") {
    return message(DESIGN_MSG.REGION_CSS_ERROR_REGION_ID);
  }
  if (issue.code === "property-name") {
    return message(DESIGN_MSG.REGION_CSS_ERROR_PROPERTY_NAME);
  }
  return message(DESIGN_MSG.REGION_CSS_ERROR_PROPERTY_VALUE);
}

/**
 * Per-region theme CSS editor and cache lifecycle panel (#9801).
 *
 * <p>Selecting a region in the template layout editor and choosing
 * **Edit region CSS** opens this panel. It stages edits through the
 * server's session cache ({@code prepareForEdit} -> {@code getRegionCSS} ->
 * {@code saveRegionCSS}/{@code deleteRegionCSS}), exposes {@code merge} to
 * persist the cache into the theme's {@code perc/perc_region.css}, and
 * {@code clearCache} to discard the cache and reload from the theme.
 * Unsaved edits are guarded before switching region, refreshing, resetting,
 * clearing the cache, or closing. A region rule is only previewed after the
 * shared preview sanitizer accepts it.</p>
 */
export function PageTemplateRegionCssPanel({
  theme,
  templateName,
  templateId,
  outerRegionId,
  regionIds,
  selectedRegionId,
  preparedKeys,
  onPreparedKeysChange,
  reloadToken = 0,
  layoutDirty = false,
  disabled = false,
  stagedKeys,
  invalidatedTheme,
  onPreviewCssChange,
  onDirtyChange,
  onStagedKeysChange,
  onBusyChange,
  onClose,
}: PageTemplateRegionCssPanelProps): React.ReactElement {
  const initialRegion =
    selectedRegionId && regionIds.includes(selectedRegionId)
      ? selectedRegionId
      : (regionIds[0] ?? "");
  const [activeRegionId, setActiveRegionId] = useState(initialRegion);
  const [rows, setRows] = useState<ThemeRegionCssProperty[]>([]);
  const [baselineRows, setBaselineRows] = useState<ThemeRegionCssProperty[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [previewBlocked, setPreviewBlocked] = useState<string | null>(null);
  // Pending deletions are scoped to the theme/template cache key they were
  // performed in: merging theme B must never submit theme A's deletions.
  const [deletedRegionsByKey, setDeletedRegionsByKey] = useState<
    Record<string, ThemeRegionCssDeletedEntry[]>
  >({});
  const [pendingDiscard, setPendingDiscard] =
    useState<PendingDiscardAction | null>(null);
  const [pendingSwitchRegion, setPendingSwitchRegion] = useState<string | null>(
    null,
  );
  const [pendingOuterReload, setPendingOuterReload] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const preparedKeysRef = useRef<Set<string>>(new Set(preparedKeys ?? []));
  const onPreparedKeysRef = useRef(onPreparedKeysChange);
  onPreparedKeysRef.current = onPreparedKeysChange;
  useEffect(() => {
    for (const key of preparedKeys ?? []) preparedKeysRef.current.add(key);
  }, [preparedKeys]);
  const lastLoadedTargetRef = useRef("");
  const lastReloadTokenRef = useRef(reloadToken);
  const allowDirtyReloadRef = useRef(false);
  const pendingRemovedReplacementRef = useRef<string | undefined>(undefined);
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const onPreviewRef = useRef(onPreviewCssChange);
  onPreviewRef.current = onPreviewCssChange;
  const onDirtyRef = useRef(onDirtyChange);
  onDirtyRef.current = onDirtyChange;
  const stagedKeysRef = useRef<Set<string>>(new Set(stagedKeys ?? []));
  const onStagedKeysRef = useRef(onStagedKeysChange);
  onStagedKeysRef.current = onStagedKeysChange;
  const onBusyRef = useRef(onBusyChange);
  onBusyRef.current = onBusyChange;
  const mountedRef = useRef(true);
  useEffect(() => {
    for (const key of stagedKeys ?? []) stagedKeysRef.current.add(key);
  }, [stagedKeys]);
  useEffect(() => {
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Deleting a theme invalidates every region-CSS session entry scoped to it
  // (the server drops its session cache in PSThemeService.delete) so a theme
  // re-created under the same name must re-prepare and can never merge the
  // deleted theme's staged rules or pending deletions (#9822 review).
  // Declared before the load effect so a forced dirty-draft discard is
  // visible to it in the same commit.
  const invalidatedThemeTokenRef = useRef(invalidatedTheme?.token ?? 0);
  useEffect(() => {
    if (
      !invalidatedTheme ||
      invalidatedTheme.token === invalidatedThemeTokenRef.current
    ) {
      return;
    }
    invalidatedThemeTokenRef.current = invalidatedTheme.token;
    const themeName = invalidatedTheme.name;
    if (!themeName) return;
    const prefix = `${themeName}\u0000`;
    let preparedChanged = false;
    for (const key of [...preparedKeysRef.current]) {
      if (key.startsWith(prefix)) {
        preparedKeysRef.current.delete(key);
        preparedChanged = true;
      }
    }
    if (preparedChanged) {
      onPreparedKeysRef.current?.([...preparedKeysRef.current]);
    }
    let stagedChanged = false;
    for (const key of [...stagedKeysRef.current]) {
      if (key.startsWith(prefix)) {
        stagedKeysRef.current.delete(key);
        stagedChanged = true;
      }
    }
    if (stagedChanged) {
      onStagedKeysRef.current?.([...stagedKeysRef.current]);
    }
    setDeletedRegionsByKey((prev) => {
      const stale = Object.keys(prev).filter((key) => key.startsWith(prefix));
      if (stale.length === 0) return prev;
      const next = { ...prev };
      for (const key of stale) delete next[key];
      return next;
    });
    if (lastLoadedTargetRef.current.startsWith(prefix)) {
      // The deleted theme's loaded rows/draft can no longer be saved: drop
      // them without a discard guard and let the load effect reset state.
      allowDirtyReloadRef.current = true;
      setPendingDiscard(null);
      setPendingSwitchRegion(null);
      setPendingOuterReload(false);
    }
  }, [invalidatedTheme]);

  const dirty = useMemo(
    () => rowsKey(rows) !== rowsKey(baselineRows),
    [rows, baselineRows],
  );

  useEffect(() => {
    onDirtyRef.current?.(dirty);
  }, [dirty]);

  useEffect(() => {
    onBusyRef.current?.(busy || loading);
  }, [busy, loading]);

  useEffect(() => {
    return () => {
      onBusyRef.current?.(false);
    };
  }, []);

  useEffect(() => {
    return () => {
      onDirtyRef.current?.(false);
      onPreviewRef.current?.(null);
    };
  }, []);

  // Follow the editor's selected region only when the editor selection
  // actually changes (a dropdown pick in this panel must not be snapped
  // back while the editor's own selection stays put). Guard when dirty, and
  // defer switches while a mutation or region load is in flight so a stale
  // mutation response can never overwrite the newly selected region's rows.
  const lastEditorSelectionRef = useRef<string | null>(selectedRegionId);
  const deferredEditorSelectionRef = useRef<string | null>(null);
  useEffect(() => {
    const previous = lastEditorSelectionRef.current;
    if (selectedRegionId !== previous) {
      lastEditorSelectionRef.current = selectedRegionId;
      if (selectedRegionId && regionIds.includes(selectedRegionId)) {
        deferredEditorSelectionRef.current = selectedRegionId;
      }
    }
    if (busy || loading) return;
    const pending = deferredEditorSelectionRef.current;
    if (!pending) return;
    deferredEditorSelectionRef.current = null;
    if (pending === activeRegionId) {
      setPendingSwitchRegion(null);
      return;
    }
    if (dirty) {
      setPendingSwitchRegion(pending);
      return;
    }
    setPendingSwitchRegion(null);
    setActiveRegionId(pending);
  }, [selectedRegionId, regionIds, activeRegionId, dirty, busy, loading]);

  // If the active region is removed from the layout, reconcile to a valid
  // replacement (guard a dirty draft first so obsolete rows cannot be saved
  // or silently discarded).
  useEffect(() => {
    if (!activeRegionId || regionIds.includes(activeRegionId)) return;
    if (busy || loading) return;
    const replacement =
      selectedRegionId && regionIds.includes(selectedRegionId)
        ? selectedRegionId
        : (regionIds[0] ?? "");
    if (dirty) {
      pendingRemovedReplacementRef.current = replacement;
      setPendingOuterReload(true);
      return;
    }
    pendingRemovedReplacementRef.current = undefined;
    setPendingSwitchRegion(null);
    setPendingOuterReload(false);
    setRows(baselineRows);
    setActiveRegionId(replacement);
  }, [
    activeRegionId,
    regionIds,
    selectedRegionId,
    dirty,
    busy,
    loading,
    baselineRows,
  ]);

  // Load the active region's rule: prepareForEdit once per theme/template
  // cache session (parent-owned so closing/reopening the panel keeps staged
  // cache edits), then GET the region rule from the cache.
  useEffect(() => {
    if (!theme || !templateName || !outerRegionId || !activeRegionId) {
      // Undo/redo (or a layout target change) can clear the theme while a
      // draft is dirty: guard the discard instead of wiping the rows.
      if (dirty && lastLoadedTargetRef.current !== "") {
        if (!allowDirtyReloadRef.current) {
          setPendingOuterReload(true);
          return;
        }
      }
      allowDirtyReloadRef.current = false;
      setPendingOuterReload(false);
      setRows([]);
      setBaselineRows([]);
      setLoadedKey(null);
      setLoading(false);
      setLoadFailed(false);
      setError(null);
      lastLoadedTargetRef.current = "";
      return;
    }
    let cancelled = false;
    const cacheKey = `${theme}\u0000${templateName}`;
    const targetKey = `${cacheKey}\u0000${outerRegionId}\u0000${activeRegionId}`;
    const tokenChanged = reloadToken !== lastReloadTokenRef.current;
    lastReloadTokenRef.current = reloadToken;
    const targetChanged =
      lastLoadedTargetRef.current !== "" &&
      lastLoadedTargetRef.current !== targetKey;
    // A region rename can change the outer region id (or theme/template
    // identity) while rows hold unsaved edits. Never silently discard them:
    // surface a guard until the operator confirms the reload.
    if (dirty && targetChanged && !allowDirtyReloadRef.current) {
      setPendingOuterReload(true);
      return;
    }
    // A layout save reloads the same target (for example a renamed region's
    // migrated CSS) but must not overwrite an unsaved draft.
    if (dirty && tokenChanged && !targetChanged) {
      return;
    }
    // Undoing a rename/removal restores the original target while a draft is
    // still dirty: keep the draft and clear any earlier reload guard.
    if (dirty && !targetChanged && !tokenChanged) {
      setPendingOuterReload(false);
      return;
    }
    allowDirtyReloadRef.current = false;
    setPendingOuterReload(false);
    setLoading(true);
    setLoadedKey(null);
    setLoadFailed(false);
    setError(null);
    (async () => {
      try {
        if (!disabledRef.current && !preparedKeysRef.current.has(cacheKey)) {
          await prepareRegionCssForEdit(theme, templateName);
          preparedKeysRef.current.add(cacheKey);
          onPreparedKeysRef.current?.([...preparedKeysRef.current]);
        }
        const rule = await getRegionCss(
          theme,
          templateName,
          outerRegionId,
          activeRegionId,
        );
        if (cancelled) return;
        const loaded = rule.properties.map(normalizeRow);
        setRows(loaded);
        setBaselineRows(loaded);
        setLoadedKey(targetKey);
        setLoadFailed(false);
        lastLoadedTargetRef.current = targetKey;
      } catch (err) {
        if (cancelled) return;
        setRows([]);
        setBaselineRows([]);
        setLoadedKey(null);
        setLoadFailed(true);
        setError(errMsg(err, message(DESIGN_MSG.REGION_CSS_LOAD_ERROR)));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // dirty is read only when a target change triggers this effect; it is
    // intentionally not a dependency (typing must not re-run the load).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, templateName, outerRegionId, activeRegionId, reloadNonce, reloadToken]);

  const cacheKey = `${theme}\u0000${templateName}`;
  const targetKey = `${cacheKey}\u0000${outerRegionId}\u0000${activeRegionId}`;
  const ready = Boolean(theme && templateName && outerRegionId && activeRegionId) &&
    loadedKey === targetKey &&
    !loading;

  // Live preview: build the same CSS rule the server writes, then run it
  // through the shared preview sanitizer. A blocked payload applies nothing.
  // Emit nothing until the active region's rule has loaded so a region
  // switch never previews the previous region's rows under the new id.
  useEffect(() => {
    if (!ready || !outerRegionId || !activeRegionId) {
      setPreviewBlocked(null);
      onPreviewRef.current?.(null);
      return;
    }
    const ruleCss = buildRegionCssRuleCss({
      outerRegionName: outerRegionId,
      regionName: activeRegionId,
      properties: rows,
    });
    if (!ruleCss) {
      setPreviewBlocked(null);
      onPreviewRef.current?.(null);
      return;
    }
    // Region CSS lives at <theme>/perc/perc_region.css in production, so
    // relative url(...) values must resolve against that location rather
    // than the preview document base (the main theme stylesheet).
    const resolvedRuleCss = resolveCssUrlsAgainstStylesheet(
      ruleCss,
      withCmsContextPrefix(themeRegionStylesheetPreviewUrl(theme)),
    );
    const sanitized = sanitizeCssOverrideForPreview(resolvedRuleCss);
    if (sanitized.blocked) {
      setPreviewBlocked(sanitized.reasons.join(", "));
      onPreviewRef.current?.(null);
      return;
    }
    setPreviewBlocked(null);
    onPreviewRef.current?.(sanitized.css);
  }, [rows, outerRegionId, activeRegionId, ready, theme]);

  const liveIssue = useMemo(
    () =>
      ready
        ? validateRegionCssProperties(outerRegionId, activeRegionId, rows)
        : null,
    [ready, outerRegionId, activeRegionId, rows],
  );

  function requestRegionSwitch(next: string): void {
    if (!next || next === activeRegionId || disabled || busy || !ready) return;
    if (dirty) {
      setPendingSwitchRegion(next);
      return;
    }
    setPendingSwitchRegion(null);
    setActiveRegionId(next);
  }

  function confirmPendingSwitch(): void {
    if (!pendingSwitchRegion) return;
    setPendingSwitchRegion(null);
    setPendingDiscard(null);
    // Drop the dirty draft before switching so the load effect treats the
    // region change as an explicit discard, not an outer-reload guard.
    setRows(baselineRows);
    setActiveRegionId(pendingSwitchRegion);
  }

  function addDeleted(
    cacheKeyValue: string,
    outerRegionName: string,
    regionId: string,
  ): void {
    setDeletedRegionsByKey((prev) => {
      const list = prev[cacheKeyValue] ?? [];
      if (list.some((entry) => entry.regionName === regionId)) return prev;
      return {
        ...prev,
        [cacheKeyValue]: [
          ...list,
          { outerRegionName, regionName: regionId },
        ],
      };
    });
  }

  function removeDeleted(cacheKeyValue: string, regionId: string): void {
    setDeletedRegionsByKey((prev) => {
      const list = prev[cacheKeyValue];
      if (!list) return prev;
      return {
        ...prev,
        [cacheKeyValue]: list.filter((entry) => entry.regionName !== regionId),
      };
    });
  }

  function notifyStagedKeys(): void {
    if (!mountedRef.current) return;
    onStagedKeysRef.current?.([...stagedKeysRef.current]);
  }

  function markStaged(cacheKeyValue: string): void {
    stagedKeysRef.current.add(cacheKeyValue);
    notifyStagedKeys();
  }

  function clearStaged(cacheKeyValue: string | null): void {
    if (cacheKeyValue === null) {
      stagedKeysRef.current.clear();
    } else {
      stagedKeysRef.current.delete(cacheKeyValue);
    }
    notifyStagedKeys();
  }

  function updateRow(
    index: number,
    patch: Partial<ThemeRegionCssProperty>,
  ): void {
    setRows((prev) =>
      prev.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    );
  }

  function addRow(): void {
    setRows((prev) => [...prev, { name: "", value: "" }]);
  }

  function removeRow(index: number): void {
    setRows((prev) => prev.filter((_, i) => i !== index));
  }

  const currentTargetKey = `${theme}\u0000${templateName}\u0000${outerRegionId}\u0000${activeRegionId}`;
  const currentTargetRef = useRef(currentTargetKey);
  currentTargetRef.current = currentTargetKey;

  async function reloadActiveRegion(): Promise<void> {
    if (!theme || !templateName || !activeRegionId) return;
    const capturedTarget = currentTargetKey;
    setLoading(true);
    setError(null);
    try {
      const rule = await getRegionCss(
        theme,
        templateName,
        outerRegionId,
        activeRegionId,
      );
      if (currentTargetRef.current !== capturedTarget) return;
      const loaded = rule.properties.map(normalizeRow);
      setRows(loaded);
      setBaselineRows(loaded);
      setLoadedKey(capturedTarget);
      setLoadFailed(false);
    } catch (err) {
      if (currentTargetRef.current !== capturedTarget) return;
      setError(errMsg(err, message(DESIGN_MSG.REGION_CSS_REFRESH_ERROR)));
    } finally {
      setLoading(false);
    }
  }

  async function handleRefresh(): Promise<void> {
    if (disabled || busy) return;
    if (!ready) {
      if (!loadFailed) return;
      setNotice(null);
      setError(null);
      setReloadNonce((value) => value + 1);
      return;
    }
    setNotice(null);
    setError(null);
    await reloadActiveRegion();
  }

  async function handleSave(): Promise<void> {
    if (disabled || busy || !ready || !theme || !templateName || !activeRegionId) return;
    setError(null);
    setNotice(null);
    const issue = validateRegionCssProperties(
      outerRegionId,
      activeRegionId,
      rows,
    );
    if (issue) {
      setError(validationMessage(issue));
      return;
    }
    const properties = nonBlankRegionCssProperties(rows);
    const capturedTarget = currentTargetKey;
    const capturedCacheKey = cacheKey;
    const capturedOuter = outerRegionId;
    const capturedRegion = activeRegionId;
    setBusy(true);
    try {
      if (properties.length === 0) {
        await deleteRegionCss(
          theme,
          templateName,
          capturedOuter,
          capturedRegion,
        );
        // The server cache mutated for the captured theme/region even if the
        // editor target changed while the request was in flight.
        addDeleted(capturedCacheKey, capturedOuter, capturedRegion);
        markStaged(capturedCacheKey);
        if (currentTargetRef.current !== capturedTarget) return;
        setRows([]);
        setBaselineRows([]);
        setNotice(message(DESIGN_MSG.REGION_CSS_DELETED));
      } else {
        await saveRegionCss(theme, templateName, {
          outerRegionName: capturedOuter,
          regionName: capturedRegion,
          properties,
        });
        removeDeleted(capturedCacheKey, capturedRegion);
        markStaged(capturedCacheKey);
        if (currentTargetRef.current !== capturedTarget) return;
        setRows(properties);
        setBaselineRows(properties);
        setNotice(message(DESIGN_MSG.REGION_CSS_SAVED));
      }
    } catch (err) {
      setError(
        errMsg(
          err,
          message(
            properties.length === 0
              ? DESIGN_MSG.REGION_CSS_DELETE_ERROR
              : DESIGN_MSG.REGION_CSS_SAVE_ERROR,
          ),
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleReset(): Promise<void> {
    if (disabled || busy || !ready || !theme || !templateName || !activeRegionId) return;
    setError(null);
    setNotice(null);
    const capturedTarget = currentTargetKey;
    const capturedCacheKey = cacheKey;
    const capturedOuter = outerRegionId;
    const resetRegionId = activeRegionId;
    setBusy(true);
    try {
      await deleteRegionCss(
        theme,
        templateName,
        capturedOuter,
        resetRegionId,
      );
      addDeleted(capturedCacheKey, capturedOuter, resetRegionId);
      markStaged(capturedCacheKey);
      if (currentTargetRef.current !== capturedTarget) return;
      setRows([]);
      setBaselineRows([]);
      setNotice(message(DESIGN_MSG.REGION_CSS_DELETED));
    } catch (err) {
      if (currentTargetRef.current !== capturedTarget) return;
      setError(
        errMsg(err, message(DESIGN_MSG.REGION_CSS_DELETE_ERROR)),
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleMerge(): Promise<void> {
    if (disabled || busy || !ready || !theme || !templateId) return;
    setError(null);
    setNotice(null);
    if (dirty) {
      setError(message(DESIGN_MSG.REGION_CSS_MERGE_DIRTY));
      return;
    }
    if (layoutDirty) {
      setError(message(DESIGN_MSG.REGION_CSS_MERGE_LAYOUT_DIRTY));
      return;
    }
    const capturedTarget = currentTargetKey;
    const capturedCacheKey = cacheKey;
    const pendingDeletions = deletedRegionsByKey[capturedCacheKey] ?? [];
    setBusy(true);
    try {
      await mergeRegionCss(theme, templateId, pendingDeletions);
      setDeletedRegionsByKey((prev) => ({
        ...prev,
        [capturedCacheKey]: [],
      }));
      clearStaged(capturedCacheKey);
      if (currentTargetRef.current !== capturedTarget) return;
      setNotice(message(DESIGN_MSG.REGION_CSS_MERGED));
    } catch (err) {
      setError(errMsg(err, message(DESIGN_MSG.REGION_CSS_MERGE_ERROR)));
    } finally {
      setBusy(false);
    }
  }

  async function handleClearCache(): Promise<void> {
    if (disabled || busy || !theme || !templateName) return;
    setError(null);
    setNotice(null);
    const capturedTarget = currentTargetKey;
    const capturedCacheKey = cacheKey;
    const capturedOuter = outerRegionId;
    const capturedRegion = activeRegionId;
    let cleared = false;
    setBusy(true);
    try {
      await clearRegionCssCache(theme, templateName);
      cleared = true;
      preparedKeysRef.current.clear();
      // clearCacheRegionCSS removes the whole session cache directory.
      setDeletedRegionsByKey({});
      clearStaged(null);
      if (capturedOuter && capturedRegion) {
        await prepareRegionCssForEdit(theme, templateName);
        preparedKeysRef.current.add(capturedCacheKey);
        onPreparedKeysRef.current?.([...preparedKeysRef.current]);
        const rule = await getRegionCss(
          theme,
          templateName,
          capturedOuter,
          capturedRegion,
        );
        if (currentTargetRef.current !== capturedTarget) return;
        const loaded = rule.properties.map(normalizeRow);
        setRows(loaded);
        setBaselineRows(loaded);
        setLoadedKey(capturedTarget);
      }
      if (currentTargetRef.current !== capturedTarget) return;
      setLoadFailed(false);
      setNotice(message(DESIGN_MSG.REGION_CSS_CACHE_CLEARED));
    } catch (err) {
      if (cleared) {
        // The cache is gone: invalidate the previously loaded rule so Save/
        // Merge cannot act on stale values; Refresh/re-prepare recovers.
        setLoadedKey(null);
        setRows([]);
        setBaselineRows([]);
        lastLoadedTargetRef.current = "";
        setLoadFailed(true);
      }
      setError(
        errMsg(err, message(DESIGN_MSG.REGION_CSS_CLEAR_CACHE_ERROR)),
      );
    } finally {
      setBusy(false);
    }
  }

  async function runPendingDiscard(action: PendingDiscardAction): Promise<void> {
    if (busy || loading) return;
    setPendingDiscard(null);
    setPendingSwitchRegion(null);
    if (action.kind === "close") {
      onClose();
      return;
    }
    if (action.kind === "switch") {
      setRows(baselineRows);
      setActiveRegionId(action.regionId);
      return;
    }
    if (action.kind === "refresh") {
      await handleRefresh();
      return;
    }
    if (action.kind === "reset") {
      await handleReset();
      return;
    }
    await handleClearCache();
  }

  function requestGuarded(action: PendingDiscardAction): void {
    if (dirty) {
      setPendingDiscard(action);
      return;
    }
    void runPendingDiscard(action);
  }

  function handleClose(): void {
    if (busy || loading || pendingDiscard) return;
    if (dirty) {
      setPendingDiscard({ kind: "close" });
      return;
    }
    onClose();
  }

  function discardBannerLabel(): string {
    if (!pendingDiscard) return "";
    if (pendingDiscard.kind === "switch") {
      return pendingDiscard.regionId;
    }
    if (pendingDiscard.kind === "refresh") {
      return message(DESIGN_MSG.REGION_CSS_REFRESH);
    }
    if (pendingDiscard.kind === "reset") {
      return message(DESIGN_MSG.REGION_CSS_RESET);
    }
    if (pendingDiscard.kind === "clear-cache") {
      return message(DESIGN_MSG.REGION_CSS_CLEAR_CACHE);
    }
    return "";
  }

  const guardPending = pendingDiscard !== null;
  const controlsDisabled =
    disabled ||
    busy ||
    loading ||
    !ready ||
    pendingOuterReload ||
    guardPending;
  const retryDisabled =
    disabled ||
    busy ||
    loading ||
    pendingOuterReload ||
    guardPending ||
    (!ready && !loadFailed);
  const regionLabel = (regionId: string): string => regionId || "(none)";

  return (
    <section
      data-testid="design-layout-region-css-panel"
      aria-label={message(DESIGN_MSG.REGION_CSS_TITLE)}
      style={{
        border: `1px solid ${catalogColors.softBorder}`,
        borderRadius: "6px",
        padding: "12px",
        marginTop: "12px",
        background: "#fbfcfd",
        color: catalogColors.text,
      }}
    >
      <div
        style={{
          display: "flex",
          gap: 8,
          alignItems: "center",
          flexWrap: "wrap",
          marginBottom: 8,
        }}
      >
        <h4 style={{ margin: 0, fontSize: "0.95rem" }}>
          {message(DESIGN_MSG.REGION_CSS_TITLE)}
        </h4>
        {dirty ? (
          <span
            role="status"
            data-testid="design-layout-region-css-dirty"
            style={{ color: "#b7791f", fontSize: "0.85rem" }}
          >
            {message(DESIGN_MSG.REGION_CSS_DIRTY)}
          </span>
        ) : null}
        <button
          type="button"
          data-testid="design-layout-region-css-close"
          disabled={busy || loading || pendingDiscard !== null}
          onClick={handleClose}
          style={{ ...actionButtonStyle, marginLeft: "auto" }}
        >
          {message(DESIGN_MSG.REGION_CSS_CLOSE)}
        </button>
      </div>
      <p style={{ color: catalogColors.muted, fontSize: "0.85rem", margin: "0 0 8px" }}>
        {message(DESIGN_MSG.REGION_CSS_HINT)}
      </p>

      <label
        htmlFor="design-layout-region-css-region"
        style={{ display: "block", marginBottom: 4, fontSize: "0.85rem" }}
      >
        {message(DESIGN_MSG.REGION_CSS_REGION)}
      </label>
      <select
        id="design-layout-region-css-region"
        data-testid="design-layout-region-css-region"
        style={{ ...inputStyle, maxWidth: 280 }}
        value={activeRegionId}
        disabled={controlsDisabled}
        onChange={(event) => requestRegionSwitch(event.target.value)}
      >
        {regionIds.map((regionId) => (
          <option key={regionId} value={regionId}>
            {regionLabel(regionId)}
          </option>
        ))}
      </select>

      {pendingSwitchRegion ? (
        <div
          role="alert"
          data-testid="design-layout-region-css-switch-guard"
          style={{
            marginTop: 8,
            padding: "8px 10px",
            border: `1px solid ${catalogColors.softBorder}`,
            borderRadius: 4,
            background: "#fffbea",
          }}
        >
          <div style={{ fontSize: "0.85rem", marginBottom: 6 }}>
            {message(DESIGN_MSG.REGION_CSS_DIRTY_DISCARD)}
          </div>
          <button
            type="button"
            data-testid="design-layout-region-css-switch-discard"
            onClick={confirmPendingSwitch}
            style={{ ...actionButtonStyle, marginRight: 8 }}
          >
            {message(DESIGN_MSG.REGION_CSS_DISCARD)}
          </button>
          <button
            type="button"
            data-testid="design-layout-region-css-switch-cancel"
            onClick={() => setPendingSwitchRegion(null)}
            style={actionButtonStyle}
          >
            {message(DESIGN_MSG.REGION_CSS_CANCEL)}
          </button>
        </div>
      ) : null}

      {pendingOuterReload ? (
        <div
          role="alert"
          data-testid="design-layout-region-css-reload-guard"
          style={{
            marginTop: 8,
            padding: "8px 10px",
            border: `1px solid ${catalogColors.softBorder}`,
            borderRadius: 4,
            background: "#fffbea",
          }}
        >
          <div style={{ fontSize: "0.85rem", marginBottom: 6 }}>
            {message(DESIGN_MSG.REGION_CSS_DIRTY_DISCARD)}
          </div>
          <button
            type="button"
            data-testid="design-layout-region-css-reload-discard"
            onClick={() => {
              allowDirtyReloadRef.current = true;
              const removedReplacement = pendingRemovedReplacementRef.current;
              pendingRemovedReplacementRef.current = undefined;
              setPendingOuterReload(false);
              if (removedReplacement !== undefined) {
                setRows(baselineRows);
                setActiveRegionId(removedReplacement);
              }
              setReloadNonce((value) => value + 1);
            }}
            style={actionButtonStyle}
          >
            {message(DESIGN_MSG.REGION_CSS_DISCARD)}
          </button>
        </div>
      ) : null}

      {pendingDiscard ? (
        <div
          role="alert"
          data-testid="design-layout-region-css-discard-guard"
          style={{
            marginTop: 8,
            padding: "8px 10px",
            border: `1px solid ${catalogColors.softBorder}`,
            borderRadius: 4,
            background: "#fffbea",
          }}
        >
          <div style={{ fontSize: "0.85rem", marginBottom: 6 }}>
            {message(DESIGN_MSG.REGION_CSS_DIRTY_DISCARD)}{" "}
            {discardBannerLabel() ? `(${discardBannerLabel()})` : ""}
          </div>
          <button
            type="button"
            data-testid="design-layout-region-css-discard"
            onClick={() => void runPendingDiscard(pendingDiscard)}
            style={{ ...actionButtonStyle, marginRight: 8 }}
          >
            {message(DESIGN_MSG.REGION_CSS_DISCARD)}
          </button>
          <button
            type="button"
            data-testid="design-layout-region-css-discard-cancel"
            onClick={() => setPendingDiscard(null)}
            style={actionButtonStyle}
          >
            {message(DESIGN_MSG.REGION_CSS_CANCEL)}
          </button>
        </div>
      ) : null}

      {loading ? (
        <div
          role="status"
          data-testid="design-layout-region-css-loading"
          style={{ marginTop: 8, fontSize: "0.85rem" }}
        >
          {message(DESIGN_MSG.REGION_CSS_LOADING)}
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          data-testid="design-layout-region-css-error"
          style={{ color: catalogColors.error, marginTop: 8, fontSize: "0.9rem" }}
        >
          {error}
        </div>
      ) : null}

      {notice ? (
        <div
          role="status"
          data-testid="design-layout-region-css-notice"
          style={{ color: "#276749", marginTop: 8, fontSize: "0.9rem" }}
        >
          {notice}
        </div>
      ) : null}

      {previewBlocked ? (
        <div
          role="alert"
          data-testid="design-layout-region-css-preview-blocked"
          style={{ color: catalogColors.error, marginTop: 8, fontSize: "0.85rem" }}
        >
          {message(DESIGN_MSG.REGION_CSS_PREVIEW_BLOCKED).replace(
            "{0}",
            previewBlocked,
          )}
        </div>
      ) : null}

      {liveIssue ? (
        <div
          role="alert"
          data-testid="design-layout-region-css-validation"
          style={{ color: catalogColors.error, marginTop: 8, fontSize: "0.85rem" }}
        >
          {validationMessage(liveIssue)}
        </div>
      ) : null}

      <div style={{ marginTop: 10 }}>
        {rows.length === 0 ? (
          <div
            data-testid="design-layout-region-css-empty"
            style={{ color: catalogColors.muted, fontSize: "0.85rem" }}
          >
            {message(DESIGN_MSG.REGION_CSS_EMPTY)}
          </div>
        ) : null}
        {rows.map((row, index) => (
          <div
            key={`region-css-row-${index}`}
            data-testid={`design-layout-region-css-property-${index}`}
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr auto",
              gap: 8,
              marginTop: 6,
              alignItems: "center",
            }}
          >
            <input
              data-testid={`design-layout-region-css-prop-name-${index}`}
              aria-label={message(DESIGN_MSG.REGION_CSS_PROPERTY_NAME)}
              placeholder={message(DESIGN_MSG.REGION_CSS_PROPERTY_NAME)}
              style={inputStyle}
              value={row.name}
              disabled={controlsDisabled}
              spellCheck={false}
              onChange={(event) =>
                updateRow(index, { name: event.target.value })
              }
            />
            <input
              data-testid={`design-layout-region-css-prop-value-${index}`}
              aria-label={message(DESIGN_MSG.REGION_CSS_PROPERTY_VALUE)}
              placeholder={message(DESIGN_MSG.REGION_CSS_PROPERTY_VALUE)}
              style={{ ...inputStyle, fontFamily: "monospace" }}
              value={row.value}
              disabled={controlsDisabled}
              spellCheck={false}
              onChange={(event) =>
                updateRow(index, { value: event.target.value })
              }
            />
            <button
              type="button"
              data-testid={`design-layout-region-css-prop-remove-${index}`}
              aria-label={message(
                DESIGN_MSG.REGION_CSS_PROPERTY_REMOVE_ARIA,
              ).replace("{0}", row.name || String(index))}
              disabled={controlsDisabled}
              onClick={() => removeRow(index)}
              style={actionButtonStyle}
            >
              {message(DESIGN_MSG.REGION_CSS_PROPERTY_REMOVE)}
            </button>
          </div>
        ))}
        <button
          type="button"
          data-testid="design-layout-region-css-prop-add"
          disabled={controlsDisabled}
          onClick={addRow}
          style={{ ...actionButtonStyle, marginTop: 8 }}
        >
          {message(DESIGN_MSG.REGION_CSS_PROPERTY_ADD)}
        </button>
      </div>

      <div
        style={{
          display: "flex",
          gap: 8,
          flexWrap: "wrap",
          marginTop: 12,
        }}
      >
        <button
          type="button"
          data-testid="design-layout-region-css-save"
          disabled={controlsDisabled}
          onClick={() => void handleSave()}
          style={actionButtonStyle}
        >
          {message(DESIGN_MSG.REGION_CSS_SAVE)}
        </button>
        <button
          type="button"
          data-testid="design-layout-region-css-reset"
          disabled={controlsDisabled}
          onClick={() => requestGuarded({ kind: "reset" })}
          style={actionButtonStyle}
        >
          {message(DESIGN_MSG.REGION_CSS_RESET)}
        </button>
        <button
          type="button"
          data-testid="design-layout-region-css-refresh"
          disabled={retryDisabled}
          onClick={() => requestGuarded({ kind: "refresh" })}
          style={actionButtonStyle}
        >
          {message(DESIGN_MSG.REGION_CSS_REFRESH)}
        </button>
        <button
          type="button"
          data-testid="design-layout-region-css-clear-cache"
          disabled={retryDisabled}
          onClick={() => requestGuarded({ kind: "clear-cache" })}
          style={actionButtonStyle}
        >
          {message(DESIGN_MSG.REGION_CSS_CLEAR_CACHE)}
        </button>
        <button
          type="button"
          data-testid="design-layout-region-css-merge"
          disabled={controlsDisabled}
          onClick={() => void handleMerge()}
          style={actionButtonStyle}
        >
          {message(DESIGN_MSG.REGION_CSS_MERGE)}
        </button>
      </div>
    </section>
  );
}
