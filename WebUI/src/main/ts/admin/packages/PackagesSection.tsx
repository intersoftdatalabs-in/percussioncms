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

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatApiError, isSessionRedirectError } from "../../api/client";
import {
  checkPackageDependencies,
  convertPackageToSource,
  downloadPackageArchive,
  exportPackageArchive,
  fetchPackageElements,
  fetchPackages,
  getPackageValidationResults,
  reapplyPackageConfig,
  reapplyPackageVisibility,
  uninstallPackage,
  uploadAndInstallPackage,
  type PackageElements,
  type PackageInfo,
  type PkgUiResponse,
  type UninstallMessage,
} from "../../api/packages";
import { message } from "../../i18n/message";
import { ADMIN_MSG } from "../messages";
import { PackageBuilderView } from "./PackageBuilderView";
import { PackageVisibilityView } from "./PackageVisibilityView";
import styles from "./PackagesSection.module.css";

type PackagesSubView = "packages" | "visibility" | "builder";

type SortKey =
  | "name"
  | "publisher"
  | "version"
  | "installdate"
  | "packageStatus"
  | "configStatus"
  | "category"
  | "lockStatus";

type SortDir = "asc" | "desc";

type CategoryFilter = "ALL" | "User" | "System";

interface FeedbackState {
  kind: "success" | "error";
  text: string;
}

type ActiveModal =
  | {
      kind: "verify";
      pkg: PackageInfo;
      loading: boolean;
      result: PkgUiResponse | null;
      error: string | null;
    }
  | {
      kind: "uninstall";
      pkg: PackageInfo;
      step: "confirm" | "checking" | "deps-warning" | "uninstalling" | "done";
      messages: UninstallMessage[];
      error: string | null;
    }
  | {
      kind: "convert";
      pkg: PackageInfo;
      step: "confirm" | "converting" | "done";
      result: PkgUiResponse | null;
      error: string | null;
    }
  | {
      kind: "upload";
      file: File | null;
      step: "select" | "uploading" | "done";
      result: PkgUiResponse | null;
      error: string | null;
    }
  | {
      kind: "elements";
      pkg: PackageInfo;
      loading: boolean;
      result: PackageElements | null;
      error: string | null;
    };

function formatMessage(template: string, ...args: (string | number)[]): string {
  let out = template;
  for (let i = 0; i < args.length; i += 1) {
    out = out.replace(`{${i}}`, String(args[i]));
  }
  return out;
}

/**
 * Converts legacy SmartGWT HTML snippets ({@code <br/>}, {@code <br />},
 * {@code <b>...</b>}) from {@code PSPackageServiceHelper} /
 * {@code PSPackageUninstall} into readable plain text with preserved newlines.
 */
export function formatServerReportText(raw: string): string {
  if (!raw) {
    return "";
  }
  return raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?b>/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function formatInstallDate(raw: string | number | null): string {
  if (raw == null || raw === "") {
    return "—";
  }
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) {
    return String(raw);
  }
  return d.toLocaleString();
}

function isSelectable(pkg: PackageInfo): boolean {
  return pkg.packageStatus !== "Uninstall";
}

function statusBadgeClass(status: string): string {
  const s = status.trim().toLowerCase();
  if (s === "success" || s === "unlocked" || s === "user") {
    return `${styles.badge} ${styles.badgeSuccess}`;
  }
  if (s === "error" || s === "failure") {
    return `${styles.badge} ${styles.badgeError}`;
  }
  if (s === "warning" || s === "locked" || s === "system") {
    return `${styles.badge} ${styles.badgeWarn}`;
  }
  return `${styles.badge} ${styles.badgeNeutral}`;
}

export const PackagesSection: React.FC = () => {
  const [subView, setSubView] = useState<PackagesSubView>("packages");
  const [hasOpenedVisibility, setHasOpenedVisibility] = useState<boolean>(false);
  const [hasOpenedBuilder, setHasOpenedBuilder] = useState<boolean>(false);
  const [visibilityRefreshKey, setVisibilityRefreshKey] = useState<number>(0);
  const [packages, setPackages] = useState<PackageInfo[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const [filterText, setFilterText] = useState<string>("");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("ALL");
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [selectedNames, setSelectedNames] = useState<string[]>([]);
  const [busyAction, setBusyAction] = useState<boolean>(false);
  const [modal, setModal] = useState<ActiveModal | null>(null);

  const mountedRef = useRef<boolean>(true);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const wasModalOpenRef = useRef<boolean>(false);
  const verifyRequestIdRef = useRef<number>(0);
  const elementsRequestIdRef = useRef<number>(0);

  const isModalBusy =
    modal !== null &&
    ((modal.kind === "verify" && modal.loading) ||
      (modal.kind === "uninstall" &&
        (modal.step === "checking" || modal.step === "uninstalling")) ||
      (modal.kind === "convert" && modal.step === "converting") ||
      (modal.kind === "upload" && modal.step === "uploading") ||
      (modal.kind === "elements" && modal.loading));

  const loadPackages = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchPackages();
      if (!mountedRef.current) {
        return;
      }
      setPackages(list);
      setVisibilityRefreshKey((prev) => prev + 1);
      const validNames = new Set(
        list.filter(isSelectable).map((pkg) => pkg.name),
      );
      setSelectedNames((prev) => prev.filter((name) => validNames.has(name)));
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
    void loadPackages();
    return () => {
      mountedRef.current = false;
    };
  }, [loadPackages]);

  useEffect(() => {
    if (modal && !wasModalOpenRef.current) {
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      wasModalOpenRef.current = true;
      dialogRef.current?.focus();
    } else if (!modal && wasModalOpenRef.current) {
      wasModalOpenRef.current = false;
      previousFocusRef.current?.focus();
      previousFocusRef.current = null;
    }
  }, [modal]);

  const closeModalAndMaybeRefresh = useCallback(
    (shouldRefresh: boolean) => {
      setModal(null);
      if (shouldRefresh) {
        void loadPackages();
      }
    },
    [loadPackages],
  );

  useEffect(() => {
    if (!modal) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (!isModalBusy) {
          const shouldRefresh =
            ((modal.kind === "uninstall" || modal.kind === "convert") &&
              modal.step === "done") ||
            (modal.kind === "upload" &&
              modal.step === "done" &&
              modal.result?.type === "SUCCESS");
          closeModalAndMaybeRefresh(shouldRefresh);
        }
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (focusables.length === 0) {
          e.preventDefault();
          dialogRef.current.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (
            document.activeElement === first ||
            document.activeElement === dialogRef.current
          ) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modal, isModalBusy, closeModalAndMaybeRefresh]);

  const filteredAndSorted = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const filtered = packages.filter((pkg) => {
      if (categoryFilter !== "ALL" && pkg.category !== categoryFilter) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        pkg.name.toLowerCase().includes(q) ||
        pkg.desc.toLowerCase().includes(q) ||
        pkg.publisher.toLowerCase().includes(q) ||
        pkg.installer.toLowerCase().includes(q)
      );
    });

    const sorted = [...filtered].sort((a, b) => {
      const av = String(a[sortKey] ?? "").toLowerCase();
      const bv = String(b[sortKey] ?? "").toLowerCase();
      if (av < bv) {
        return sortDir === "asc" ? -1 : 1;
      }
      if (av > bv) {
        return sortDir === "asc" ? 1 : -1;
      }
      return 0;
    });

    return sorted;
  }, [packages, filterText, categoryFilter, sortKey, sortDir]);

  const selectableVisible = useMemo(
    () => filteredAndSorted.filter(isSelectable),
    [filteredAndSorted],
  );

  const selectedPackages = useMemo(() => {
    const selectedSet = new Set(selectedNames);
    return packages.filter((pkg) => selectedSet.has(pkg.name));
  }, [packages, selectedNames]);

  const singleSelected =
    selectedPackages.length === 1 ? selectedPackages[0] : null;
  const canVerify = singleSelected !== null && !busyAction;
  const canUninstall =
    singleSelected !== null &&
    singleSelected.category !== "System" &&
    !busyAction;
  const canConvert =
    singleSelected !== null &&
    singleSelected.lockStatus !== "Locked" &&
    !busyAction;
  const canReapply = selectedPackages.length >= 1 && !busyAction;
  const canInspectElements = singleSelected !== null && !busyAction;
  const canExport = singleSelected !== null && !busyAction;

  const allVisibleSelected =
    selectableVisible.length > 0 &&
    selectableVisible.every((pkg) => selectedNames.includes(pkg.name));

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  };

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(selectableVisible.map((p) => p.name));
      setSelectedNames((prev) => prev.filter((name) => !visibleSet.has(name)));
    } else {
      const next = new Set(selectedNames);
      for (const pkg of selectableVisible) {
        next.add(pkg.name);
      }
      setSelectedNames(Array.from(next));
    }
  };

  const toggleRow = (name: string) => {
    setSelectedNames((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name],
    );
  };

  const handleVerify = async () => {
    if (!singleSelected) {
      return;
    }
    const reqId = verifyRequestIdRef.current + 1;
    verifyRequestIdRef.current = reqId;
    const targetName = singleSelected.name;
    setModal({
      kind: "verify",
      pkg: singleSelected,
      loading: true,
      result: null,
      error: null,
    });
    try {
      const res = await getPackageValidationResults(targetName);
      if (!mountedRef.current || verifyRequestIdRef.current !== reqId) {
        return;
      }
      setModal((prev) =>
        prev && prev.kind === "verify" && prev.pkg.name === targetName
          ? { ...prev, loading: false, result: res }
          : prev,
      );
    } catch (err) {
      if (
        isSessionRedirectError(err) ||
        !mountedRef.current ||
        verifyRequestIdRef.current !== reqId
      ) {
        return;
      }
      setModal((prev) =>
        prev && prev.kind === "verify" && prev.pkg.name === targetName
          ? {
              ...prev,
              loading: false,
              error: formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)),
            }
          : prev,
      );
    }
  };

  const handleOpenUninstall = () => {
    if (!singleSelected) {
      return;
    }
    setModal({
      kind: "uninstall",
      pkg: singleSelected,
      step: "confirm",
      messages: [],
      error: null,
    });
  };

  const runUninstall = async (pkgName: string) => {
    setModal((prev) =>
      prev && prev.kind === "uninstall"
        ? { ...prev, step: "uninstalling", error: null }
        : prev,
    );
    try {
      const res = await uninstallPackage(pkgName);
      if (!mountedRef.current) {
        return;
      }
      const hasErrorMsg = res.messages.some(
        (m) => m.type.trim().toLowerCase() === "error",
      );
      setModal((prev) =>
        prev && prev.kind === "uninstall"
          ? {
              ...prev,
              step: "done",
              messages: res.messages,
              error: hasErrorMsg
                ? message(ADMIN_MSG.PKG_UNINSTALL_FAILED)
                : null,
            }
          : prev,
      );
    } catch (err) {
      if (isSessionRedirectError(err) || !mountedRef.current) {
        return;
      }
      setModal((prev) =>
        prev && prev.kind === "uninstall"
          ? {
              ...prev,
              step: "done",
              error: formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)),
            }
          : prev,
      );
    }
  };

  const handleConfirmUninstall = async () => {
    if (!modal || modal.kind !== "uninstall") {
      return;
    }
    const pkgName = modal.pkg.name;
    if (modal.step === "deps-warning") {
      await runUninstall(pkgName);
      return;
    }
    setModal((prev) =>
      prev && prev.kind === "uninstall"
        ? { ...prev, step: "checking", error: null }
        : prev,
    );
    try {
      const deps = await checkPackageDependencies(pkgName);
      if (!mountedRef.current) {
        return;
      }
      if (deps.messages.length > 0) {
        setModal((prev) =>
          prev && prev.kind === "uninstall"
            ? { ...prev, step: "deps-warning", messages: deps.messages }
            : prev,
        );
        return;
      }
      await runUninstall(pkgName);
    } catch (err) {
      if (isSessionRedirectError(err) || !mountedRef.current) {
        return;
      }
      setModal((prev) =>
        prev && prev.kind === "uninstall"
          ? {
              ...prev,
              step: "done",
              error: formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)),
            }
          : prev,
      );
    }
  };

  const handleOpenConvert = () => {
    if (!singleSelected) {
      return;
    }
    setModal({
      kind: "convert",
      pkg: singleSelected,
      step: "confirm",
      result: null,
      error: null,
    });
  };

  const handleConfirmConvert = async () => {
    if (!modal || modal.kind !== "convert") {
      return;
    }
    const pkgName = modal.pkg.name;
    setModal((prev) =>
      prev && prev.kind === "convert"
        ? { ...prev, step: "converting", error: null }
        : prev,
    );
    try {
      const res = await convertPackageToSource(pkgName);
      if (!mountedRef.current) {
        return;
      }
      setModal((prev) =>
        prev && prev.kind === "convert"
          ? { ...prev, step: "done", result: res }
          : prev,
      );
    } catch (err) {
      if (isSessionRedirectError(err) || !mountedRef.current) {
        return;
      }
      setModal((prev) =>
        prev && prev.kind === "convert"
          ? {
              ...prev,
              step: "done",
              error: formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)),
            }
          : prev,
      );
    }
  };

  const handleReapply = async (mode: "config" | "visibility") => {
    if (selectedPackages.length === 0) {
      return;
    }
    setBusyAction(true);
    setFeedback(null);
    const names = selectedPackages.map((p) => p.name);
    try {
      const res =
        mode === "config"
          ? await reapplyPackageConfig(names)
          : await reapplyPackageVisibility(names);
      if (!mountedRef.current) {
        return;
      }
      const formattedMessage = formatServerReportText(res.message);
      const fallbackText =
        res.type === "SUCCESS"
          ? mode === "config"
            ? message(ADMIN_MSG.PKG_REAPPLY_CONFIG_OK)
            : message(ADMIN_MSG.PKG_REAPPLY_VISIBILITY_OK)
          : message(ADMIN_MSG.ERROR_GENERIC);
      setFeedback({
        kind: res.type === "SUCCESS" ? "success" : "error",
        text: formattedMessage || fallbackText,
      });
      if (res.type === "SUCCESS") {
        await loadPackages();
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
        setBusyAction(false);
      }
    }
  };

  const handleOpenUpload = () => {
    setFeedback(null);
    setModal({
      kind: "upload",
      file: null,
      step: "select",
      result: null,
      error: null,
    });
  };

  const handleUploadFileChange = (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file =
      e.target.files && e.target.files.length > 0 ? e.target.files[0] : null;
    setModal((prev) =>
      prev && prev.kind === "upload"
        ? { ...prev, file, result: null, error: null }
        : prev,
    );
  };

  const handleConfirmUpload = async () => {
    if (!modal || modal.kind !== "upload") {
      return;
    }
    if (!modal.file) {
      setModal((prev) =>
        prev && prev.kind === "upload"
          ? { ...prev, error: message(ADMIN_MSG.PKG_UPLOAD_NO_FILE) }
          : prev,
      );
      return;
    }
    const file = modal.file;
    if (!file.name.toLowerCase().endsWith(".ppkg")) {
      setModal((prev) =>
        prev && prev.kind === "upload"
          ? { ...prev, error: message(ADMIN_MSG.PKG_UPLOAD_INVALID_EXTENSION) }
          : prev,
      );
      return;
    }
    setModal((prev) =>
      prev && prev.kind === "upload"
        ? { ...prev, step: "uploading", result: null, error: null }
        : prev,
    );
    try {
      const res = await uploadAndInstallPackage(file);
      if (!mountedRef.current) {
        return;
      }
      const succeeded = res.type === "SUCCESS";
      setModal((prev) =>
        prev && prev.kind === "upload"
          ? {
              ...prev,
              step: succeeded ? "done" : "select",
              result: succeeded ? res : null,
              error: succeeded
                ? null
                : formatServerReportText(res.message) ||
                  message(ADMIN_MSG.PKG_UPLOAD_FAILED),
            }
          : prev,
      );
    } catch (err) {
      if (isSessionRedirectError(err) || !mountedRef.current) {
        return;
      }
      setModal((prev) =>
        prev && prev.kind === "upload"
          ? {
              ...prev,
              step: "select",
              result: null,
              error: formatApiError(err, message(ADMIN_MSG.PKG_UPLOAD_FAILED)),
            }
          : prev,
      );
    }
  };

  const handleOpenElements = async () => {
    if (!singleSelected) {
      return;
    }
    const target = singleSelected;
    const reqId = elementsRequestIdRef.current + 1;
    elementsRequestIdRef.current = reqId;
    setModal({
      kind: "elements",
      pkg: target,
      loading: true,
      result: null,
      error: null,
    });
    try {
      const res = await fetchPackageElements(target.name);
      if (!mountedRef.current || elementsRequestIdRef.current !== reqId) {
        return;
      }
      setModal((prev) =>
        prev && prev.kind === "elements" && prev.pkg.name === target.name
          ? { ...prev, loading: false, result: res }
          : prev,
      );
    } catch (err) {
      if (
        isSessionRedirectError(err) ||
        !mountedRef.current ||
        elementsRequestIdRef.current !== reqId
      ) {
        return;
      }
      setModal((prev) =>
        prev && prev.kind === "elements" && prev.pkg.name === target.name
          ? {
              ...prev,
              loading: false,
              error: formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)),
            }
          : prev,
      );
    }
  };

  const handleExport = async () => {
    if (!singleSelected) {
      return;
    }
    const target = singleSelected;
    setBusyAction(true);
    setFeedback(null);
    try {
      const downloaded = await exportPackageArchive(target.name);
      if (!mountedRef.current) {
        return;
      }
      downloadPackageArchive(downloaded.bytes, downloaded.filename);
      setFeedback({
        kind: "success",
        text: formatMessage(
          message(ADMIN_MSG.PKG_EXPORT_OK),
          downloaded.filename,
        ),
      });
    } catch (err) {
      if (isSessionRedirectError(err) || !mountedRef.current) {
        return;
      }
      setFeedback({
        kind: "error",
        text: formatApiError(err, message(ADMIN_MSG.PKG_EXPORT_FAILED)),
      });
    } finally {
      if (mountedRef.current) {
        setBusyAction(false);
      }
    }
  };

  const renderSortHeader = (key: SortKey, label: string) => {
    const indicator =
      sortKey === key ? (sortDir === "asc" ? " ▲" : " ▼") : "";
    return (
      <th
        scope="col"
        aria-sort={
          sortKey === key
            ? sortDir === "asc"
              ? "ascending"
              : "descending"
            : "none"
        }
      >
        <button
          type="button"
          className={styles.sortButton}
          onClick={() => toggleSort(key)}
          data-testid={`packages-sort-${key}`}
        >
          {label}
          {indicator}
        </button>
      </th>
    );
  };

  return (
    <section
      className={styles.section}
      data-testid="perc-packages-section"
      aria-labelledby="packages-section-heading"
    >
      <div className={styles.header}>
        <h2 id="packages-section-heading">{message(ADMIN_MSG.PKG_TITLE)}</h2>
        <p className={styles.description}>
          {message(ADMIN_MSG.PKG_DESCRIPTION)}
        </p>
      </div>

      <div
        className={styles.subViewBar}
        role="group"
        aria-label={message(ADMIN_MSG.PKG_TITLE)}
      >
        <button
          type="button"
          className={`${styles.subViewBtn} ${subView === "packages" ? styles.subViewBtnActive : ""}`}
          aria-pressed={subView === "packages"}
          onClick={() => setSubView("packages")}
          data-testid="packages-subtab-packages"
        >
          {message(ADMIN_MSG.PKG_SUBTAB_PACKAGES)}
        </button>
        <button
          type="button"
          className={`${styles.subViewBtn} ${subView === "visibility" ? styles.subViewBtnActive : ""}`}
          aria-pressed={subView === "visibility"}
          onClick={() => {
            setHasOpenedVisibility(true);
            setSubView("visibility");
          }}
          data-testid="packages-subtab-visibility"
        >
          {message(ADMIN_MSG.PKG_SUBTAB_VISIBILITY)}
        </button>
        <button
          type="button"
          className={`${styles.subViewBtn} ${subView === "builder" ? styles.subViewBtnActive : ""}`}
          aria-pressed={subView === "builder"}
          onClick={() => {
            setHasOpenedBuilder(true);
            setSubView("builder");
          }}
          data-testid="packages-subtab-builder"
        >
          {message(ADMIN_MSG.PKG_SUBTAB_BUILDER)}
        </button>
      </div>

      {hasOpenedVisibility && (
        <div hidden={subView !== "visibility"}>
          <PackageVisibilityView refreshKey={visibilityRefreshKey} />
        </div>
      )}

      {hasOpenedBuilder && (
        <div hidden={subView !== "builder"}>
          <PackageBuilderView />
        </div>
      )}

      {subView === "packages" && (
        <>
          <div className={styles.toolbar}>
        <div className={styles.filters}>
          <input
            type="search"
            className={styles.filterInput}
            aria-label={message(ADMIN_MSG.PKG_FILTER_LABEL)}
            placeholder={message(ADMIN_MSG.PKG_FILTER_PLACEHOLDER)}
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            data-testid="packages-filter-input"
          />
          <select
            className={styles.categorySelect}
            aria-label={message(ADMIN_MSG.PKG_CATEGORY_FILTER)}
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as CategoryFilter)
            }
            data-testid="packages-category-filter"
          >
            <option value="ALL">{message(ADMIN_MSG.PKG_CATEGORY_ALL)}</option>
            <option value="User">{message(ADMIN_MSG.PKG_CATEGORY_USER)}</option>
            <option value="System">
              {message(ADMIN_MSG.PKG_CATEGORY_SYSTEM)}
            </option>
          </select>
          <button
            type="button"
            className={styles.btn}
            onClick={() => void loadPackages()}
            disabled={loading || busyAction}
            data-testid="packages-refresh-btn"
          >
            {message(ADMIN_MSG.PKG_REFRESH)}
          </button>
        </div>

        <div className={styles.actions}>
          {selectedNames.length > 0 && (
            <span
              className={styles.selectedCount}
              data-testid="packages-selected-count"
            >
              {formatMessage(
                message(ADMIN_MSG.PKG_SELECTED_COUNT),
                selectedNames.length,
              )}
            </span>
          )}
          <button
            type="button"
            className={styles.btn}
            disabled={busyAction}
            onClick={handleOpenUpload}
            data-testid="packages-upload-btn"
          >
            {message(ADMIN_MSG.PKG_UPLOAD)}
          </button>
          <button
            type="button"
            className={styles.btn}
            disabled={!canInspectElements}
            onClick={() => void handleOpenElements()}
            data-testid="packages-elements-btn"
          >
            {message(ADMIN_MSG.PKG_ELEMENTS)}
          </button>
          <button
            type="button"
            className={styles.btn}
            disabled={!canExport}
            onClick={() => void handleExport()}
            data-testid="packages-export-btn"
          >
            {message(ADMIN_MSG.PKG_EXPORT)}
          </button>
          <button
            type="button"
            className={styles.btn}
            disabled={!canVerify}
            onClick={() => void handleVerify()}
            data-testid="packages-verify-btn"
          >
            {message(ADMIN_MSG.PKG_VERIFY)}
          </button>
          <button
            type="button"
            className={styles.btn}
            disabled={!canReapply}
            onClick={() => void handleReapply("config")}
            data-testid="packages-reapply-config-btn"
          >
            {message(ADMIN_MSG.PKG_REAPPLY_CONFIG)}
          </button>
          <button
            type="button"
            className={styles.btn}
            disabled={!canReapply}
            onClick={() => void handleReapply("visibility")}
            data-testid="packages-reapply-visibility-btn"
          >
            {message(ADMIN_MSG.PKG_REAPPLY_VISIBILITY)}
          </button>
          <button
            type="button"
            className={styles.btn}
            disabled={!canConvert}
            onClick={handleOpenConvert}
            data-testid="packages-convert-btn"
          >
            {message(ADMIN_MSG.PKG_CONVERT_TO_SOURCE)}
          </button>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnDanger}`}
            disabled={!canUninstall}
            onClick={handleOpenUninstall}
            data-testid="packages-uninstall-btn"
          >
            {message(ADMIN_MSG.PKG_UNINSTALL)}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.kind === "error" ? "alert" : "status"}
          className={`${styles.banner} ${
            feedback.kind === "error"
              ? styles.bannerError
              : styles.bannerSuccess
          }`}
          data-testid="packages-feedback-banner"
        >
          <span className={styles.bannerText}>{feedback.text}</span>
          <button
            type="button"
            className={styles.btn}
            onClick={() => setFeedback(null)}
            data-testid="packages-feedback-dismiss"
          >
            {message(ADMIN_MSG.PKG_DISMISS)}
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className={`${styles.banner} ${styles.bannerError}`}
          data-testid="packages-error"
        >
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div role="status" data-testid="packages-loading">
          {message(ADMIN_MSG.LOADING)}
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table} data-testid="packages-table">
            <thead>
              <tr>
                <th scope="col">
                  <input
                    type="checkbox"
                    aria-label={message(ADMIN_MSG.PKG_SELECT_ALL)}
                    checked={allVisibleSelected}
                    disabled={selectableVisible.length === 0}
                    onChange={toggleSelectAll}
                    data-testid="packages-select-all"
                  />
                </th>
                {renderSortHeader("name", message(ADMIN_MSG.PKG_COL_NAME))}
                <th scope="col">{message(ADMIN_MSG.PKG_COL_DESC)}</th>
                {renderSortHeader(
                  "publisher",
                  message(ADMIN_MSG.PKG_COL_PUBLISHER),
                )}
                {renderSortHeader(
                  "version",
                  message(ADMIN_MSG.PKG_COL_VERSION),
                )}
                {renderSortHeader(
                  "installdate",
                  message(ADMIN_MSG.PKG_COL_INSTALL_DATE),
                )}
                <th scope="col">{message(ADMIN_MSG.PKG_COL_INSTALLER)}</th>
                {renderSortHeader(
                  "packageStatus",
                  message(ADMIN_MSG.PKG_COL_PACKAGE_STATUS),
                )}
                {renderSortHeader(
                  "configStatus",
                  message(ADMIN_MSG.PKG_COL_CONFIG_STATUS),
                )}
                {renderSortHeader(
                  "category",
                  message(ADMIN_MSG.PKG_COL_CATEGORY),
                )}
                {renderSortHeader(
                  "lockStatus",
                  message(ADMIN_MSG.PKG_COL_LOCK_STATUS),
                )}
              </tr>
            </thead>
            <tbody>
              {filteredAndSorted.length === 0 ? (
                <tr>
                  <td colSpan={11} className={styles.emptyState}>
                    {message(ADMIN_MSG.PKG_EMPTY)}
                  </td>
                </tr>
              ) : (
                filteredAndSorted.map((pkg) => {
                  const selectable = isSelectable(pkg);
                  const checked = selectedNames.includes(pkg.name);
                  return (
                    <tr
                      key={pkg.name}
                      className={selectable ? undefined : styles.rowDisabled}
                      data-testid={`package-row-${pkg.name}`}
                    >
                      <td>
                        <input
                          type="checkbox"
                          aria-label={formatMessage(
                            message(ADMIN_MSG.PKG_SELECT_ROW),
                            pkg.name,
                          )}
                          checked={checked}
                          disabled={!selectable}
                          onChange={() => toggleRow(pkg.name)}
                          data-testid={`package-select-${pkg.name}`}
                        />
                      </td>
                      <td>{pkg.name}</td>
                      <td>{pkg.desc || "—"}</td>
                      <td>{pkg.publisher || "—"}</td>
                      <td>{pkg.version || "—"}</td>
                      <td>{formatInstallDate(pkg.installdate)}</td>
                      <td>{pkg.installer || "—"}</td>
                      <td>
                        <span className={statusBadgeClass(pkg.packageStatus)}>
                          {pkg.packageStatus || "—"}
                        </span>
                      </td>
                      <td>
                        <span className={statusBadgeClass(pkg.configStatus)}>
                          {pkg.configStatus || "—"}
                        </span>
                      </td>
                      <td>
                        <span className={statusBadgeClass(pkg.category)}>
                          {pkg.category || "—"}
                        </span>
                      </td>
                      <td>
                        <span className={statusBadgeClass(pkg.lockStatus)}>
                          {pkg.lockStatus || "—"}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {modal && modal.kind === "verify" && (
        <div className={styles.modalBackdrop}>
          <div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="packages-verify-title"
            className={styles.modalDialog}
            data-testid="packages-verify-dialog"
          >
            <div className={styles.modalHeader}>
              <h3 id="packages-verify-title">
                {formatMessage(
                  message(ADMIN_MSG.PKG_VERIFY_TITLE),
                  modal.pkg.name,
                )}
              </h3>
            </div>
            <div className={styles.modalBody}>
              {modal.loading && (
                <p role="status">{message(ADMIN_MSG.PKG_VERIFY_LOADING)}</p>
              )}
              {modal.error && (
                <div
                  role="alert"
                  className={`${styles.banner} ${styles.bannerError}`}
                >
                  {modal.error}
                </div>
              )}
              {!modal.loading && modal.result && (
                <>
                  <div>
                    <span className={statusBadgeClass(modal.result.type)}>
                      {modal.result.type}
                    </span>
                  </div>
                  <pre className={styles.resultPre}>
                    {formatServerReportText(modal.result.message) ||
                      (modal.result.type.trim().toUpperCase() === "SUCCESS"
                        ? message(ADMIN_MSG.PKG_VERIFY_SUCCESS_DEFAULT)
                        : message(ADMIN_MSG.PKG_VERIFY_FAILURE_DEFAULT))}
                  </pre>
                </>
              )}
            </div>
            <div className={styles.modalFooter}>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnPrimary}`}
                onClick={() => closeModalAndMaybeRefresh(false)}
                data-testid="packages-verify-close"
              >
                {message(ADMIN_MSG.PKG_CLOSE)}
              </button>
            </div>
          </div>
        </div>
      )}

      {modal && modal.kind === "uninstall" && (
        <div className={styles.modalBackdrop}>
          <div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="packages-uninstall-title"
            className={styles.modalDialog}
            data-testid="packages-uninstall-dialog"
          >
            <div className={styles.modalHeader}>
              <h3 id="packages-uninstall-title">
                {formatMessage(
                  message(ADMIN_MSG.PKG_UNINSTALL_TITLE),
                  modal.pkg.name,
                )}
              </h3>
            </div>
            <div className={styles.modalBody}>
              {modal.pkg.category === "System" ? (
                <p>
                  {formatMessage(
                    message(ADMIN_MSG.PKG_UNINSTALL_SYSTEM_GUARD),
                    modal.pkg.name,
                  )}
                </p>
              ) : (
                <>
                  {modal.step === "confirm" && (
                    <p>
                      {formatMessage(
                        message(ADMIN_MSG.PKG_UNINSTALL_CONFIRM),
                        modal.pkg.name,
                      )}
                    </p>
                  )}
                  {modal.step === "checking" && (
                    <p role="status">
                      {message(ADMIN_MSG.PKG_UNINSTALL_CHECKING_DEPS)}
                    </p>
                  )}
                  {modal.step === "uninstalling" && (
                    <p role="status">
                      {message(ADMIN_MSG.PKG_UNINSTALL_RUNNING)}
                    </p>
                  )}
                  {modal.step === "deps-warning" && (
                    <p>
                      {formatMessage(
                        message(ADMIN_MSG.PKG_UNINSTALL_DEPS_FOUND),
                        modal.pkg.name,
                      )}
                    </p>
                  )}
                  {modal.step === "done" && !modal.error && (
                    <p>{message(ADMIN_MSG.PKG_UNINSTALL_DONE)}</p>
                  )}
                  {modal.error && (
                    <div
                      role="alert"
                      className={`${styles.banner} ${styles.bannerError}`}
                    >
                      {modal.error}
                    </div>
                  )}
                  {modal.messages.length > 0 && (
                    <table
                      className={styles.table}
                      data-testid="packages-uninstall-messages"
                    >
                      <thead>
                        <tr>
                          <th scope="col">{message(ADMIN_MSG.PKG_MSG_TYPE)}</th>
                          <th scope="col">{message(ADMIN_MSG.PKG_MSG_BODY)}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {modal.messages.map((m, idx) => (
                          <tr key={`${m.packageName}-${m.type}-${idx}`}>
                            <td>
                              <span className={statusBadgeClass(m.type)}>
                                {m.type || "Info"}
                              </span>
                            </td>
                            <td>
                              <pre className={styles.resultPre}>
                                {formatServerReportText(m.body)}
                              </pre>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </>
              )}
            </div>
            <div className={styles.modalFooter}>
              {modal.pkg.category === "System" || modal.step === "done" ? (
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnPrimary}`}
                  onClick={() =>
                    closeModalAndMaybeRefresh(modal.step === "done")
                  }
                  data-testid="packages-uninstall-close"
                >
                  {message(ADMIN_MSG.PKG_CLOSE)}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className={styles.btn}
                    disabled={
                      modal.step === "checking" || modal.step === "uninstalling"
                    }
                    onClick={() => closeModalAndMaybeRefresh(false)}
                    data-testid="packages-uninstall-cancel"
                  >
                    {message(ADMIN_MSG.CANCEL)}
                  </button>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnDanger}`}
                    disabled={
                      modal.step === "checking" || modal.step === "uninstalling"
                    }
                    onClick={() => void handleConfirmUninstall()}
                    data-testid="packages-uninstall-confirm"
                  >
                    {modal.step === "deps-warning"
                      ? message(ADMIN_MSG.PKG_UNINSTALL_CONTINUE)
                      : message(ADMIN_MSG.PKG_UNINSTALL_PROCEED)}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {modal && modal.kind === "convert" && (
        <div className={styles.modalBackdrop}>
          <div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="packages-convert-title"
            className={styles.modalDialog}
            data-testid="packages-convert-dialog"
          >
            <div className={styles.modalHeader}>
              <h3 id="packages-convert-title">
                {formatMessage(
                  message(ADMIN_MSG.PKG_CONVERT_TITLE),
                  modal.pkg.name,
                )}
              </h3>
            </div>
            <div className={styles.modalBody}>
              {modal.pkg.lockStatus === "Locked" ? (
                <p>
                  {formatMessage(
                    message(ADMIN_MSG.PKG_CONVERT_LOCKED_GUARD),
                    modal.pkg.name,
                  )}
                </p>
              ) : (
                <>
                  {modal.step === "confirm" && (
                    <p>
                      {formatMessage(
                        message(ADMIN_MSG.PKG_CONVERT_CONFIRM),
                        modal.pkg.name,
                      )}
                    </p>
                  )}
                  {modal.step === "converting" && (
                    <p role="status">{message(ADMIN_MSG.PKG_CONVERT_RUNNING)}</p>
                  )}
                  {modal.error && (
                    <div
                      role="alert"
                      className={`${styles.banner} ${styles.bannerError}`}
                    >
                      {modal.error}
                    </div>
                  )}
                  {modal.step === "done" && modal.result && (
                    <>
                      <div>
                        <span className={statusBadgeClass(modal.result.type)}>
                          {modal.result.type}
                        </span>
                      </div>
                      <pre className={styles.resultPre}>
                        {modal.result.message}
                      </pre>
                    </>
                  )}
                </>
              )}
            </div>
            <div className={styles.modalFooter}>
              {modal.pkg.lockStatus === "Locked" || modal.step === "done" ? (
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnPrimary}`}
                  onClick={() =>
                    closeModalAndMaybeRefresh(modal.step === "done")
                  }
                  data-testid="packages-convert-close"
                >
                  {message(ADMIN_MSG.PKG_CLOSE)}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className={styles.btn}
                    disabled={modal.step === "converting"}
                    onClick={() => closeModalAndMaybeRefresh(false)}
                    data-testid="packages-convert-cancel"
                  >
                    {message(ADMIN_MSG.CANCEL)}
                  </button>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnPrimary}`}
                    disabled={modal.step === "converting"}
                    onClick={() => void handleConfirmConvert()}
                    data-testid="packages-convert-confirm"
                  >
                    {message(ADMIN_MSG.PKG_CONVERT_SUBMIT)}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {modal && modal.kind === "upload" && (
        <div className={styles.modalBackdrop}>
          <div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="packages-upload-title"
            className={styles.modalDialog}
            data-testid="packages-upload-dialog"
          >
            <div className={styles.modalHeader}>
              <h3 id="packages-upload-title">
                {message(ADMIN_MSG.PKG_UPLOAD_TITLE)}
              </h3>
            </div>
            <div className={styles.modalBody}>
              <p>{message(ADMIN_MSG.PKG_UPLOAD_DESCRIPTION)}</p>
              {modal.step !== "done" && (
                <>
                  <label htmlFor="packages-upload-input">
                    {message(ADMIN_MSG.PKG_UPLOAD_FILE_LABEL)}
                  </label>
                  <input
                    id="packages-upload-input"
                    type="file"
                    accept=".ppkg"
                    disabled={modal.step === "uploading"}
                    onChange={handleUploadFileChange}
                    data-testid="packages-upload-input"
                  />
                </>
              )}
              {modal.step === "uploading" && (
                <p role="status">{message(ADMIN_MSG.PKG_UPLOAD_RUNNING)}</p>
              )}
              {modal.error && (
                <div
                  role="alert"
                  className={`${styles.banner} ${styles.bannerError}`}
                  data-testid="packages-upload-error"
                >
                  {modal.error}
                </div>
              )}
              {modal.step === "done" && modal.result && (
                <>
                  <div>
                    <span className={statusBadgeClass(modal.result.type)}>
                      {modal.result.type}
                    </span>
                  </div>
                  <pre
                    className={styles.resultPre}
                    data-testid="packages-upload-result"
                  >
                    {formatServerReportText(modal.result.message) ||
                      message(ADMIN_MSG.PKG_UPLOAD_DONE)}
                  </pre>
                </>
              )}
            </div>
            <div className={styles.modalFooter}>
              {modal.step === "done" ? (
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnPrimary}`}
                  onClick={() =>
                    closeModalAndMaybeRefresh(modal.result?.type === "SUCCESS")
                  }
                  data-testid="packages-upload-close"
                >
                  {message(ADMIN_MSG.PKG_CLOSE)}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className={styles.btn}
                    disabled={modal.step === "uploading"}
                    onClick={() => closeModalAndMaybeRefresh(false)}
                    data-testid="packages-upload-cancel"
                  >
                    {message(ADMIN_MSG.CANCEL)}
                  </button>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnPrimary}`}
                    disabled={modal.step === "uploading"}
                    onClick={() => void handleConfirmUpload()}
                    data-testid="packages-upload-submit"
                  >
                    {message(ADMIN_MSG.PKG_UPLOAD_SUBMIT)}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {modal && modal.kind === "elements" && (
        <div className={styles.modalBackdrop}>
          <div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="packages-elements-title"
            className={styles.modalDialog}
            data-testid="packages-elements-dialog"
          >
            <div className={styles.modalHeader}>
              <h3 id="packages-elements-title">
                {formatMessage(
                  message(ADMIN_MSG.PKG_ELEMENTS_TITLE),
                  modal.pkg.name,
                )}
              </h3>
            </div>
            <div className={styles.modalBody}>
              {modal.loading && (
                <p role="status">{message(ADMIN_MSG.PKG_ELEMENTS_LOADING)}</p>
              )}
              {modal.error && (
                <div
                  role="alert"
                  className={`${styles.banner} ${styles.bannerError}`}
                >
                  {modal.error}
                </div>
              )}
              {!modal.loading && modal.result && (
                <div className={styles.tableWrap}>
                  {modal.result.elements.length === 0 ? (
                    <p data-testid="packages-elements-empty">
                      {message(ADMIN_MSG.PKG_ELEMENTS_EMPTY)}
                    </p>
                  ) : (
                    <table
                      className={styles.table}
                      data-testid="packages-elements-table"
                    >
                      <thead>
                        <tr>
                          <th scope="col">
                            {message(ADMIN_MSG.PKG_ELEMENTS_COL_TYPE)}
                          </th>
                          <th scope="col">
                            {message(ADMIN_MSG.PKG_ELEMENTS_COL_GUID)}
                          </th>
                          <th scope="col">
                            {message(ADMIN_MSG.PKG_ELEMENTS_COL_VERSION)}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {modal.result.elements.map((element, idx) => (
                          <tr
                            key={`${element.objectGuid}-${element.objectType}-${idx}`}
                            data-testid={`package-element-row-${idx}`}
                          >
                            <td>{element.typeName || "—"}</td>
                            <td>{element.objectGuid || "—"}</td>
                            <td>{element.version}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </div>
            <div className={styles.modalFooter}>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnPrimary}`}
                onClick={() => closeModalAndMaybeRefresh(false)}
                data-testid="packages-elements-close"
              >
                {message(ADMIN_MSG.PKG_CLOSE)}
              </button>
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </section>
  );
};
