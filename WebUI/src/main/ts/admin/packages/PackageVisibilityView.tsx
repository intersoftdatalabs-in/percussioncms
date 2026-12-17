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

import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { formatApiError, isSessionRedirectError } from "../../api/client";
import {
  fetchCommunityPackages,
  fetchPackageCommunities,
  updateCommunityPackages,
  updatePackageCommunities,
  type CommunityPackagesData,
  type PackageCommunitiesData,
} from "../../api/packages";
import { message } from "../../i18n/message";
import { ADMIN_MSG } from "../messages";
import styles from "./PackageVisibilityView.module.css";

type VisibilityMode = "package" | "community";

interface FeedbackState {
  kind: "success" | "error";
  text: string;
}

function formatMessage(template: string, ...args: (string | number)[]): string {
  let out = template;
  for (let i = 0; i < args.length; i += 1) {
    out = out.replace(`{${i}}`, String(args[i]));
  }
  return out;
}

function sameStringSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  const setA = new Set(a);
  if (setA.size !== b.length) {
    return false;
  }
  return b.every((item) => setA.has(item));
}

interface PackageVisibilityViewProps {
  refreshKey?: number;
}

export const PackageVisibilityView: React.FC<PackageVisibilityViewProps> = ({
  refreshKey = 0,
}) => {
  const [mode, setMode] = useState<VisibilityMode>("package");
  const [pkgData, setPkgData] = useState<PackageCommunitiesData>({
    items: [],
    allCommunities: [],
  });
  const [commData, setCommData] = useState<CommunityPackagesData>({
    items: [],
    allPackages: [],
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const [masterFilter, setMasterFilter] = useState<string>("");
  const [selectedOwner, setSelectedOwner] = useState<string | null>(null);
  const [draftsByKey, setDraftsByKey] = useState<Record<string, string[]>>({});
  const [availableHighlight, setAvailableHighlight] = useState<string[]>([]);
  const [assignedHighlight, setAssignedHighlight] = useState<string[]>([]);

  const mountedRef = useRef<boolean>(true);
  const availableSelectId = useId();
  const assignedSelectId = useId();
  const masterFilterId = useId();

  const loadVisibilityData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [pkgRes, commRes] = await Promise.all([
        fetchPackageCommunities(),
        fetchCommunityPackages(),
      ]);
      if (!mountedRef.current) {
        return;
      }
      setPkgData(pkgRes);
      setCommData(commRes);
    } catch (err) {
      if (isSessionRedirectError(err) || !mountedRef.current) {
        return;
      }
      setError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void loadVisibilityData();
    return () => {
      mountedRef.current = false;
    };
  }, [loadVisibilityData, refreshKey]);

  const masterEntries = useMemo(() => {
    if (mode === "package") {
      return [...pkgData.items]
        .map((item) => ({
          name: item.packageName,
          assigned: item.communities,
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
    }
    return [...commData.items]
      .map((item) => ({
        name: item.communityName,
        assigned: item.packages,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [mode, pkgData.items, commData.items]);

  const filteredMasterEntries = useMemo(() => {
    const q = masterFilter.trim().toLowerCase();
    if (!q) {
      return masterEntries;
    }
    return masterEntries.filter((entry) =>
      entry.name.toLowerCase().includes(q),
    );
  }, [masterEntries, masterFilter]);

  const effectiveOwner = useMemo(() => {
    if (masterEntries.length === 0) {
      return null;
    }
    if (
      selectedOwner &&
      masterEntries.some((entry) => entry.name === selectedOwner)
    ) {
      return selectedOwner;
    }
    return masterEntries[0].name;
  }, [masterEntries, selectedOwner]);

  const selectedEntry = useMemo(
    () =>
      effectiveOwner
        ? (masterEntries.find((entry) => entry.name === effectiveOwner) ?? null)
        : null,
    [masterEntries, effectiveOwner],
  );

  const savedAssigned = useMemo(
    () => selectedEntry?.assigned ?? [],
    [selectedEntry],
  );

  const draftKey = effectiveOwner ? `${mode}:${effectiveOwner}` : "";

  const draftAssigned = useMemo(
    () => (draftKey && draftsByKey[draftKey] ? draftsByKey[draftKey] : savedAssigned),
    [draftKey, draftsByKey, savedAssigned],
  );

  // Layout effect (same class as #8420 / #8423): the highlight reset must land
  // in the same commit as the owner/mode change. As a passive effect it could
  // flush after the test/user selects an option on the freshly rendered list,
  // wiping that selection and leaving the transfer button permanently disabled
  // under full-suite jsdom contention (#8429).
  useLayoutEffect(() => {
    setAvailableHighlight([]);
    setAssignedHighlight([]);
  }, [mode, effectiveOwner]);

  const allPool = useMemo(() => {
    const base =
      mode === "package" ? pkgData.allCommunities : commData.allPackages;
    const union = new Set<string>(base);
    for (const item of savedAssigned) {
      union.add(item);
    }
    return Array.from(union).sort((a, b) => a.localeCompare(b));
  }, [mode, pkgData.allCommunities, commData.allPackages, savedAssigned]);

  const availableItems = useMemo(() => {
    const assignedSet = new Set(draftAssigned);
    return allPool.filter((item) => !assignedSet.has(item));
  }, [allPool, draftAssigned]);

  const sortedDraftAssigned = useMemo(
    () => [...draftAssigned].sort((a, b) => a.localeCompare(b)),
    [draftAssigned],
  );

  const isDirty = useMemo(
    () => !sameStringSet(draftAssigned, savedAssigned),
    [draftAssigned, savedAssigned],
  );

  const handleModeChange = (nextMode: VisibilityMode) => {
    if (nextMode === mode) {
      return;
    }
    setMode(nextMode);
    setMasterFilter("");
    setSelectedOwner(null);
    setFeedback(null);
  };

  const handleSelectOwner = (name: string) => {
    setSelectedOwner(name);
    setFeedback(null);
  };

  const setCurrentDraft = (updater: (prev: string[]) => string[]) => {
    if (!draftKey) {
      return;
    }
    setDraftsByKey((prev) => {
      const base = prev[draftKey] ?? savedAssigned;
      const next = updater(base);
      if (sameStringSet(next, savedAssigned)) {
        const copy = { ...prev };
        delete copy[draftKey];
        return copy;
      }
      return { ...prev, [draftKey]: next };
    });
  };

  const handleAdd = () => {
    if (availableHighlight.length === 0) {
      return;
    }
    setCurrentDraft((prev) => {
      const next = new Set(prev);
      for (const item of availableHighlight) {
        next.add(item);
      }
      return Array.from(next);
    });
    setAvailableHighlight([]);
  };

  const handleAddAll = () => {
    if (availableItems.length === 0) {
      return;
    }
    setCurrentDraft((prev) => Array.from(new Set([...prev, ...availableItems])));
    setAvailableHighlight([]);
  };

  const handleRemove = () => {
    if (assignedHighlight.length === 0) {
      return;
    }
    const removeSet = new Set(assignedHighlight);
    setCurrentDraft((prev) => prev.filter((item) => !removeSet.has(item)));
    setAssignedHighlight([]);
  };

  const handleRemoveAll = () => {
    if (draftAssigned.length === 0) {
      return;
    }
    setCurrentDraft(() => []);
    setAssignedHighlight([]);
  };

  const handleReset = () => {
    if (draftKey) {
      setDraftsByKey((prev) => {
        const copy = { ...prev };
        delete copy[draftKey];
        return copy;
      });
    }
    setAvailableHighlight([]);
    setAssignedHighlight([]);
    setFeedback(null);
  };

  const handleSave = async () => {
    if (!effectiveOwner || !isDirty || saving) {
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const submittedOwner = effectiveOwner;
      const submittedList = sortedDraftAssigned;
      const prevSavedSet = new Set(savedAssigned);
      const savedSet = new Set(submittedList);
      const addedSet = new Set(
        submittedList.filter((item) => !prevSavedSet.has(item)),
      );
      const removedSet = new Set(
        savedAssigned.filter((item) => !savedSet.has(item)),
      );
      const res =
        mode === "package"
          ? await updatePackageCommunities(submittedOwner, submittedList)
          : await updateCommunityPackages(submittedOwner, submittedList);
      if (res.type === "SUCCESS") {
        const oppositePrefix =
          mode === "package" ? "community:" : "package:";
        setDraftsByKey((prev) => {
          const copy: Record<string, string[]> = {};
          for (const [k, v] of Object.entries(prev)) {
            if (k === draftKey) {
              if (!sameStringSet(v, submittedList)) {
                copy[k] = v;
              }
              continue;
            }
            if (k.startsWith(oppositePrefix)) {
              const otherName = k.slice(oppositePrefix.length);
              if (addedSet.has(otherName)) {
                copy[k] = v.includes(submittedOwner)
                  ? v
                  : [...v, submittedOwner];
              } else if (removedSet.has(otherName)) {
                copy[k] = v.filter((item) => item !== submittedOwner);
              } else {
                copy[k] = v;
              }
            } else {
              copy[k] = v;
            }
          }
          return copy;
        });
      }
      if (!mountedRef.current) {
        return;
      }
      if (res.type === "SUCCESS") {
        setFeedback({
          kind: "success",
          text:
            res.message.trim() || message(ADMIN_MSG.PKG_VIS_SAVE_OK),
        });
        await loadVisibilityData();
      } else {
        setFeedback({
          kind: "error",
          text: res.message.trim() || message(ADMIN_MSG.ERROR_GENERIC),
        });
      }
    } catch (err) {
      if (isSessionRedirectError(err) || !mountedRef.current) {
        return;
      }
      setFeedback({
        kind: "error",
        text: formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)),
      });
    } finally {
      if (mountedRef.current) {
        setSaving(false);
      }
    }
  };

  return (
    <div
      className={styles.container}
      data-testid="perc-package-visibility"
    >
      <div className={styles.topBar}>
        <div
          className={styles.modeGroup}
          role="group"
          aria-label={message(ADMIN_MSG.PKG_VIS_MODE_LABEL)}
        >
          <button
            type="button"
            className={`${styles.modeBtn} ${mode === "package" ? styles.modeBtnActive : ""}`}
            aria-pressed={mode === "package"}
            onClick={() => handleModeChange("package")}
            data-testid="visibility-mode-package"
          >
            {message(ADMIN_MSG.PKG_VIS_BY_PACKAGE)}
          </button>
          <button
            type="button"
            className={`${styles.modeBtn} ${mode === "community" ? styles.modeBtnActive : ""}`}
            aria-pressed={mode === "community"}
            onClick={() => handleModeChange("community")}
            data-testid="visibility-mode-community"
          >
            {message(ADMIN_MSG.PKG_VIS_BY_COMMUNITY)}
          </button>
        </div>

        <div className={styles.saveActions}>
          {isDirty && (
            <span
              className={styles.dirtyBadge}
              role="status"
              data-testid="visibility-dirty-badge"
            >
              {message(ADMIN_MSG.PKG_VIS_DIRTY_INDICATOR)}
            </span>
          )}
          <button
            type="button"
            className={styles.btn}
            onClick={handleReset}
            disabled={!isDirty || saving}
            data-testid="visibility-reset-btn"
          >
            {message(ADMIN_MSG.PKG_VIS_RESET)}
          </button>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnPrimary}`}
            onClick={() => void handleSave()}
            disabled={!effectiveOwner || !isDirty || saving}
            data-testid="visibility-save-btn"
          >
            {saving
              ? message(ADMIN_MSG.PKG_VIS_SAVING)
              : message(ADMIN_MSG.PKG_VIS_SAVE)}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={
            feedback.kind === "success"
              ? styles.feedbackSuccess
              : styles.feedbackError
          }
          role={feedback.kind === "error" ? "alert" : "status"}
          aria-live="polite"
          data-testid="visibility-feedback"
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            className={styles.btn}
            onClick={() => setFeedback(null)}
            data-testid="visibility-feedback-dismiss"
          >
            {message(ADMIN_MSG.PKG_DISMISS)}
          </button>
        </div>
      )}

      {error && (
        <div
          className={styles.feedbackError}
          role="alert"
          data-testid="visibility-error"
        >
          <span>{error}</span>
          <button
            type="button"
            className={styles.btn}
            onClick={() => void loadVisibilityData()}
          >
            {message(ADMIN_MSG.PKG_REFRESH)}
          </button>
        </div>
      )}

      {loading ? (
        <p className={styles.emptyText} data-testid="visibility-loading">
          {message(ADMIN_MSG.LOADING)}
        </p>
      ) : (
        <div className={styles.splitLayout}>
          <div className={styles.masterPane}>
            <h3 className={styles.paneHeading}>
              {mode === "package"
                ? message(ADMIN_MSG.PKG_VIS_PACKAGES_LIST)
                : message(ADMIN_MSG.PKG_VIS_COMMUNITIES_LIST)}
            </h3>
            <input
              id={masterFilterId}
              type="search"
              className={styles.filterInput}
              aria-label={message(ADMIN_MSG.PKG_VIS_MASTER_FILTER)}
              placeholder={
                mode === "package"
                  ? message(ADMIN_MSG.PKG_VIS_MASTER_FILTER_PKG_PLACEHOLDER)
                  : message(ADMIN_MSG.PKG_VIS_MASTER_FILTER_COMM_PLACEHOLDER)
              }
              value={masterFilter}
              onChange={(e) => setMasterFilter(e.target.value)}
              data-testid="visibility-master-filter"
            />
            {filteredMasterEntries.length === 0 ? (
              <p
                className={styles.emptyText}
                data-testid="visibility-master-empty"
              >
                {message(ADMIN_MSG.PKG_VIS_NO_MASTER_MATCH)}
              </p>
            ) : (
              <ul
                className={styles.masterList}
                data-testid="visibility-master-list"
              >
                {filteredMasterEntries.map((entry) => {
                  const isSelected = entry.name === effectiveOwner;
                  return (
                    <li key={entry.name}>
                      <button
                        type="button"
                        className={`${styles.masterItemBtn} ${isSelected ? styles.masterItemSelected : ""}`}
                        aria-pressed={isSelected}
                        onClick={() => handleSelectOwner(entry.name)}
                        data-testid={`visibility-master-item-${entry.name}`}
                      >
                        <span>{entry.name}</span>
                        <span className={styles.countBadge}>
                          {entry.assigned.length}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className={styles.detailPane}>
            {!effectiveOwner ? (
              <p className={styles.emptyText}>
                {message(ADMIN_MSG.PKG_VIS_SELECT_PROMPT)}
              </p>
            ) : (
              <>
                <h3
                  className={styles.paneHeading}
                  data-testid="visibility-editing-heading"
                >
                  {formatMessage(
                    mode === "package"
                      ? message(ADMIN_MSG.PKG_VIS_EDITING_PACKAGE)
                      : message(ADMIN_MSG.PKG_VIS_EDITING_COMMUNITY),
                    effectiveOwner,
                  )}
                </h3>
                <div
                  className={styles.dualList}
                  data-testid="visibility-dual-list"
                >
                  <div className={styles.listColumn}>
                    <label
                      htmlFor={availableSelectId}
                      className={styles.listLabel}
                    >
                      {mode === "package"
                        ? message(ADMIN_MSG.PKG_VIS_AVAILABLE_COMMS)
                        : message(ADMIN_MSG.PKG_VIS_AVAILABLE_PKGS)}
                    </label>
                    <select
                      id={availableSelectId}
                      multiple
                      className={styles.selectBox}
                      value={availableHighlight}
                      onChange={(e) =>
                        setAvailableHighlight(
                          Array.from(
                            e.target.selectedOptions,
                            (opt) => opt.value,
                          ),
                        )
                      }
                      data-testid="visibility-available-select"
                    >
                      {availableItems.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className={styles.transferControls}>
                    <button
                      type="button"
                      className={styles.btn}
                      onClick={handleAdd}
                      disabled={availableHighlight.length === 0 || saving}
                      data-testid="visibility-add-btn"
                    >
                      {message(ADMIN_MSG.PKG_VIS_ADD)} &rsaquo;
                    </button>
                    <button
                      type="button"
                      className={styles.btn}
                      onClick={handleAddAll}
                      disabled={availableItems.length === 0 || saving}
                      data-testid="visibility-add-all-btn"
                    >
                      {message(ADMIN_MSG.PKG_VIS_ADD_ALL)} &raquo;
                    </button>
                    <button
                      type="button"
                      className={styles.btn}
                      onClick={handleRemove}
                      disabled={assignedHighlight.length === 0 || saving}
                      data-testid="visibility-remove-btn"
                    >
                      &lsaquo; {message(ADMIN_MSG.PKG_VIS_REMOVE)}
                    </button>
                    <button
                      type="button"
                      className={styles.btn}
                      onClick={handleRemoveAll}
                      disabled={sortedDraftAssigned.length === 0 || saving}
                      data-testid="visibility-remove-all-btn"
                    >
                      &laquo; {message(ADMIN_MSG.PKG_VIS_REMOVE_ALL)}
                    </button>
                  </div>

                  <div className={styles.listColumn}>
                    <label
                      htmlFor={assignedSelectId}
                      className={styles.listLabel}
                    >
                      {mode === "package"
                        ? message(ADMIN_MSG.PKG_VIS_ASSIGNED_COMMS)
                        : message(ADMIN_MSG.PKG_VIS_ASSIGNED_PKGS)}
                    </label>
                    <select
                      id={assignedSelectId}
                      multiple
                      className={styles.selectBox}
                      value={assignedHighlight}
                      onChange={(e) =>
                        setAssignedHighlight(
                          Array.from(
                            e.target.selectedOptions,
                            (opt) => opt.value,
                          ),
                        )
                      }
                      data-testid="visibility-assigned-select"
                    >
                      {sortedDraftAssigned.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
