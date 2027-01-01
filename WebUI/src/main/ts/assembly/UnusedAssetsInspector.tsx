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

/**
 * Unused / orphan assets inspector (#9843, parent #8960).
 *
 * <p>Drawer section in the Layout-mode page regions panel listing the
 * orphaned asset-widget relationships the server reports for this page
 * ({@code GET /asset/unusedAssets/{pageId}} — relationships left behind when
 * widgets are removed or the page template is switched). Authors select
 * assets and clear their orphan relationships through a confirmation-gated
 * action ({@code POST /asset/clearOrphanAssetsWidgetRelationship}); the
 * structured per-item result is announced, failed items stay listed with
 * their server error, and the list refreshes cleanly afterwards. Clearing
 * removes only the relationship rows — the assets themselves are kept (they
 * remain in the asset library and can be re-placed).</p>
 *
 * <p>The list loads lazily on first open (and on Refresh), so mounting the
 * panel never fires a request for authors who do not open the inspector.
 * The load/clear seams default to {@code orphanAssetsApi} and are injectable
 * for panel-level tests.</p>
 */

import React, { useEffect, useRef, useState } from "react";
import {
  clearOrphanAssetRelationships,
  fetchUnusedAssets,
  unusedAssetTitle,
  type ClearOrphanAssetsResultWire,
  type UnusedAssetWire,
} from "../api/assetmanagement/orphanAssetsApi";
import { withCmsContextPrefix } from "../api/paths";
import { message } from "../i18n/message";
import styles from "./AssemblyHost.module.css";
import { ASSEMBLY_MSG } from "./messages";

export interface UnusedAssetsInspectorProps {
  /** Page whose unused assets are inspected (GUID id from the override payload). */
  pageId: string;
  /** Injectable list loader (defaults to the assetmanagement REST client). */
  loadUnusedAssets?: (pageId: string) => Promise<UnusedAssetWire[]>;
  /** Injectable clear action (defaults to the assetmanagement REST client). */
  clearOrphanAssets?: (
    pageId: string,
    assets: readonly UnusedAssetWire[],
  ) => Promise<{ result: ClearOrphanAssetsResultWire; skipped: UnusedAssetWire[] }>;
}

interface FailedOrphanItem {
  title: string;
  /** Server failure message as data; absent for locally skipped items. */
  error?: string;
  skipped?: boolean;
}

/** Stable row identity: one asset can be orphaned by more than one relationship. */
function orphanRowKey(asset: UnusedAssetWire): string {
  return `${asset.id}:${asset.relationshipId ?? ""}:${asset.widgetId ?? ""}`;
}

export function UnusedAssetsInspector({
  pageId,
  loadUnusedAssets = fetchUnusedAssets,
  clearOrphanAssets = clearOrphanAssetRelationships,
}: UnusedAssetsInspectorProps): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [assets, setAssets] = useState<readonly UnusedAssetWire[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<ReadonlySet<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeIsAlert, setNoticeIsAlert] = useState(false);
  const [failedItems, setFailedItems] = useState<readonly FailedOrphanItem[]>([]);
  /** Monotonic load token: stale responses for a previous page never land. */
  const loadSeqRef = useRef(0);
  /** Latest page id, for ignoring clear completions that land after a page switch (Codex P2). */
  const pageIdRef = useRef(pageId);

  // Switching pages resets the inspector (the new page's orphans differ).
  useEffect(() => {
    pageIdRef.current = pageId;
    loadSeqRef.current += 1;
    setOpen(false);
    setLoaded(false);
    setLoading(false);
    setLoadFailed(false);
    setAssets([]);
    setSelectedKeys(new Set());
    setConfirming(false);
    setClearing(false);
    setNotice(null);
    setFailedItems([]);
  }, [pageId]);

  const refreshList = async (): Promise<boolean> => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setLoadFailed(false);
    try {
      const rows = await loadUnusedAssets(pageId);
      if (loadSeqRef.current !== seq) {
        return false;
      }
      setAssets(rows);
      setSelectedKeys(new Set());
      setLoaded(true);
      return true;
    } catch {
      if (loadSeqRef.current === seq) {
        setLoadFailed(true);
      }
      return false;
    } finally {
      if (loadSeqRef.current === seq) {
        setLoading(false);
      }
    }
  };

  const handleToggle = (): void => {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen && !loaded && !loading) {
      void refreshList();
    }
  };

  const handleRefresh = (): void => {
    setConfirming(false);
    setNotice(null);
    setFailedItems([]);
    void refreshList();
  };

  const toggleSelected = (asset: UnusedAssetWire, checked: boolean): void => {
    const key = orphanRowKey(asset);
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (checked) {
        next.add(key);
      } else {
        next.delete(key);
      }
      return next;
    });
  };

  const selectedAssets = assets.filter((asset) => selectedKeys.has(orphanRowKey(asset)));

  const handleConfirmClear = async (): Promise<void> => {
    if (selectedAssets.length === 0 || clearing) {
      return;
    }
    const targets = selectedAssets;
    const clearPageId = pageId;
    setClearing(true);
    setConfirming(false);
    setNotice(null);
    setFailedItems([]);
    try {
      const { result, skipped } = await clearOrphanAssets(clearPageId, targets);
      // The author switched pages while the clear was in flight: this
      // completion belongs to the previous page and must not touch the new
      // page's inspector (its rows would be submitted under the new page id).
      if (pageIdRef.current !== clearPageId) {
        return;
      }
      const failedCount = result.failedCount + skipped.length;
      const parts: string[] = [];
      if (result.clearedCount > 0) {
        parts.push(
          message(ASSEMBLY_MSG.ORPHAN_ASSETS_CLEARED, [String(result.clearedCount)]),
        );
      }
      if (failedCount > 0) {
        parts.push(
          message(ASSEMBLY_MSG.ORPHAN_ASSETS_CLEAR_FAILED_COUNT, [String(failedCount)]),
        );
      }
      setNotice(parts.join(" "));
      setNoticeIsAlert(result.clearedCount === 0 && failedCount > 0);
      const failures: FailedOrphanItem[] = [];
      for (const item of result.results) {
        if (item.success) {
          continue;
        }
        const match = targets.find(
          (asset) =>
            asset.id === item.assetId &&
            (item.relationshipId == null || asset.relationshipId === item.relationshipId),
        );
        failures.push({
          title: match ? unusedAssetTitle(match) : (item.assetId ?? ""),
          error: item.error,
        });
      }
      for (const asset of skipped) {
        failures.push({ title: unusedAssetTitle(asset), skipped: true });
      }
      setFailedItems(failures);
    } catch {
      if (pageIdRef.current !== clearPageId) {
        return;
      }
      setNotice(message(ASSEMBLY_MSG.ORPHAN_ASSETS_CLEAR_FAILED));
      setNoticeIsAlert(true);
      setFailedItems(targets.map((asset) => ({ title: unusedAssetTitle(asset) })));
    } finally {
      setClearing(false);
    }
    if (pageIdRef.current !== clearPageId) {
      return;
    }
    // Refresh the list cleanly: cleared rows disappear, failed rows remain
    // listed with their outcome above. A failed refresh keeps the stale list
    // (and surfaces the load error) instead of hiding the outcome.
    await refreshList();
  };

  const title = message(ASSEMBLY_MSG.ORPHAN_ASSETS_TITLE);

  return (
    <div className={styles.overrideRegion} data-testid="assembly-orphan-assets">
      <div className={styles.overrideRegionHead}>
        <button
          type="button"
          className={styles.slotBtn}
          data-testid="assembly-orphan-assets-toggle"
          aria-expanded={open}
          onClick={handleToggle}
        >
          {title}
          {loaded && !loading ? (
            <span
              className={styles.overrideBadgeUnlocked}
              data-testid="assembly-orphan-assets-count"
            >
              {assets.length}
            </span>
          ) : null}
        </button>
        {open ? (
          <button
            type="button"
            className={styles.slotBtn}
            data-testid="assembly-orphan-assets-refresh"
            disabled={loading || clearing}
            onClick={handleRefresh}
          >
            {message(ASSEMBLY_MSG.WORKFLOW_REFRESH)}
          </button>
        ) : null}
      </div>
      {open ? (
        <>
          <p className={styles.overrideNote}>{message(ASSEMBLY_MSG.ORPHAN_ASSETS_NOTE)}</p>
          {loading ? (
            <p
              className={styles.overrideNote}
              role="status"
              data-testid="assembly-orphan-assets-loading"
            >
              {message(ASSEMBLY_MSG.ORPHAN_ASSETS_LOADING)}
            </p>
          ) : null}
          {loadFailed ? (
            <p role="alert" data-testid="assembly-orphan-assets-load-error">
              {message(ASSEMBLY_MSG.ORPHAN_ASSETS_LOAD_FAILED)}
            </p>
          ) : null}
          {!loading && !loadFailed && loaded && assets.length === 0 ? (
            <p className={styles.overrideNote} data-testid="assembly-orphan-assets-empty">
              {message(ASSEMBLY_MSG.ORPHAN_ASSETS_EMPTY)}
            </p>
          ) : null}
          {assets.length > 0 ? (
            <>
              <ul className={styles.overrideWidgetList}>
                {assets.map((asset) => {
                  const key = orphanRowKey(asset);
                  const label = unusedAssetTitle(asset);
                  const meta = [asset.label, asset.folderPaths[0]]
                    .filter((part) => part != null && part.trim().length > 0)
                    .join(" · ");
                  return (
                    <li
                      key={key}
                      className={styles.overrideWidgetRow}
                      data-testid={`assembly-orphan-asset-${asset.id}-${asset.relationshipId ?? "x"}`}
                    >
                      <input
                        type="checkbox"
                        checked={selectedKeys.has(key)}
                        aria-label={message(ASSEMBLY_MSG.ORPHAN_ASSETS_SELECT_LABEL, [label])}
                        onChange={(event) => toggleSelected(asset, event.target.checked)}
                      />
                      {asset.icon ? (
                        <img
                          className={styles.orphanAssetIcon}
                          src={withCmsContextPrefix(asset.icon)}
                          alt=""
                          width={16}
                          height={16}
                        />
                      ) : null}
                      <span className={styles.orphanAssetTitle}>{label}</span>
                      {meta ? <span className={styles.orphanAssetMeta}>{meta}</span> : null}
                    </li>
                  );
                })}
              </ul>
              <div className={styles.overrideActions}>
                <button
                  type="button"
                  className={styles.slotBtn}
                  data-testid="assembly-orphan-assets-clear"
                  disabled={selectedAssets.length === 0 || clearing || loading}
                  onClick={() => setConfirming(true)}
                >
                  {message(ASSEMBLY_MSG.ORPHAN_ASSETS_CLEAR)}
                </button>
              </div>
            </>
          ) : null}
          {confirming ? (
            <div
              className={styles.assetBinarySharedWarning}
              role="alert"
              data-testid="assembly-orphan-assets-confirm"
            >
              <span>
                {message(ASSEMBLY_MSG.ORPHAN_ASSETS_CLEAR_CONFIRM_PROMPT, [
                  String(selectedAssets.length),
                ])}
              </span>
              <button
                type="button"
                className={styles.slotBtn}
                data-testid="assembly-orphan-assets-confirm-execute"
                disabled={clearing}
                onClick={() => void handleConfirmClear()}
              >
                {message(ASSEMBLY_MSG.ORPHAN_ASSETS_CLEAR_CONFIRM)}
              </button>
              <button
                type="button"
                className={styles.slotBtn}
                data-testid="assembly-orphan-assets-confirm-cancel"
                disabled={clearing}
                onClick={() => setConfirming(false)}
              >
                {message(ASSEMBLY_MSG.SLOT_CANCEL)}
              </button>
            </div>
          ) : null}
          {notice ? (
            <p
              role={noticeIsAlert ? "alert" : "status"}
              data-testid="assembly-orphan-assets-notice"
            >
              {notice}
            </p>
          ) : null}
          {failedItems.length > 0 ? (
            <ul
              className={styles.overrideWidgetList}
              data-testid="assembly-orphan-assets-failed-list"
            >
              {failedItems.map((item, index) => (
                <li
                  key={`${item.title}:${index}`}
                  className={styles.orphanAssetMeta}
                  data-testid="assembly-orphan-assets-failed-item"
                >
                  {item.skipped
                    ? message(ASSEMBLY_MSG.ORPHAN_ASSETS_SKIPPED, [item.title])
                    : item.error
                      ? `${item.title}: ${item.error}`
                      : item.title}
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
