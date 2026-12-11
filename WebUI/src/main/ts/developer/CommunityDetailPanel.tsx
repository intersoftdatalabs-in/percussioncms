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

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSpaBootstrap } from "../app/bootstrap/BootstrapContext";
import { detailSectionGroup } from "./catalogStyles";
import {
  DeveloperLockToolbar,
  extractLockLocker,
  type DeveloperLockConflict,
  type DeveloperLockInfo,
} from "./DeveloperLockToolbar";
import { DeveloperObjectEditor, type DeveloperObjectTab } from "./DeveloperObjectEditor";
import { DeveloperSlushBucket } from "./DeveloperSlushBucket";
import { useDeveloperDetailActive } from "./DeveloperShellContext";
import { captureDialogOpener } from "../architecture/useDialogEscape";
import { isApiError } from "../api/client";
import {
  asCommunityNewSearchRefs,
  communityGuidForWrite,
  createCommunity,
  deleteCommunity,
  getCommunityDetail,
  getCommunityNewSearchDefaults,
  getCommunityVisibility,
  COMMUNITY_DESCRIPTION_MAX_LENGTH,
  COMMUNITY_NAME_MAX_LENGTH,
  isCommunityDescriptionReady,
  isCommunityRenameReady,
  isCommunityWriteReady,
  isValidCommunityRenameName,
  listAvailableRoles,
  renameCommunity,
  replaceCommunityNewSearchDefaults,
  updateCommunityDescription,
  updateCommunityRoles,
} from "../api/developer/assemblyApi";
import { listSearches } from "../api/developer/searchesApi";
import type {
  CommunityDetail,
  CommunityNewSearchRef,
  CommunityRoleSummary,
  CommunitySummary,
  CommunityVisibleObject,
  RestGuid,
  SearchDef,
} from "../api/developer/types";
import {
  catalogColors,
  backButton,
  errorAlert,
  metaGrid,
  monoCell,
  tableHeaderRow,
  tableRow,
} from "./catalogStyles";
import { CatalogConfirmDialog } from "./CatalogConfirmDialog";
import {
  DeveloperCreateWizardShell,
  type DeveloperCreateWizardStep,
} from "./DeveloperCreateWizardShell";
import {
  collectSearchRefKeys,
  mergeSearchPickerRows,
  searchRefIsSelected,
  searchRefPrimaryKey,
  selectedPickerPrimaryKeys,
  sameSearchKeySet,
  toNewSearchWriteRefs,
  toggleSearchRefSelection,
} from "./communityNewSearchDefaults";
import {
  COMMUNITY_VISIBILITY_TYPE_OPTIONS,
  filterVisibleObjects,
  visibilityEmptyKind,
  visibilitySummaryCounts,
} from "./communityVisibilityFilters";
import { panelErrMsg } from "./errors";
import { COMM_EDIT_MSG } from "./communityEditMessages";
import { DEV_MSG } from "./messages";

const filterControlStyle: React.CSSProperties = {
  padding: "8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  font: "inherit",
  minWidth: "12rem",
};

const successNoticeStyle: React.CSSProperties = {
  color: "#276749",
  background: "#f0fff4",
  border: "1px solid #9ae6b4",
  borderRadius: "4px",
  padding: "8px 12px",
  marginBottom: "8px",
};

const dirtyNoticeStyle: React.CSSProperties = {
  color: "#744210",
  background: "#fffff0",
  border: "1px solid #f6e05e",
  borderRadius: "4px",
  padding: "8px 12px",
  marginBottom: "8px",
  fontSize: "0.9rem",
};

function asRoles(detail: CommunityDetail | null): CommunityRoleSummary[] {
  if (!detail?.roleList) return [];
  if (Array.isArray(detail.roleList)) return detail.roleList;
  const env = detail.roleList as {
    CommunityRole?: CommunityRoleSummary[] | CommunityRoleSummary;
    roleName?: string;
    roleId?: number;
    roleGuid?: CommunityRoleSummary["roleGuid"];
  };
  if (Array.isArray(env.CommunityRole)) return env.CommunityRole;
  if (env.CommunityRole && typeof env.CommunityRole === "object") {
    return [env.CommunityRole];
  }
  // Jackson/JAXB one-item list: roleList is a bare CommunityRole object.
  if (env.roleName != null || env.roleId != null || env.roleGuid != null) {
    return [env as CommunityRoleSummary];
  }
  return [];
}

function roleKey(r: CommunityRoleSummary, index = 0): string {
  if (r.roleGuid?.stringValue) return r.roleGuid.stringValue;
  if (r.roleId != null) return `id:${r.roleId}`;
  if (r.roleName) return `name:${r.roleName}`;
  // Stable synthetic key so checkbox rows remain selectable even without ids
  return `role-idx:${index}`;
}

function formatSavedRolesNotice(roleCount: number): string {
  return DEV_MSG.COMM_ROLES_SAVED_COUNT.replace("{0}", String(roleCount));
}

function formatVisibilitySummary(shown: number, total: number, filtered: boolean): string {
  if (filtered) {
    return DEV_MSG.COMM_VISIBILITY_SUMMARY.replace("{0}", String(shown)).replace(
      "{1}",
      String(total),
    );
  }
  return DEV_MSG.COMM_VISIBILITY_SUMMARY_ALL.replace("{0}", String(total));
}

const fieldStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: "4px",
  marginBottom: "12px",
};

/** Create-flow wizard steps (name first, review and create last). */
const COMM_CREATE_STEPS: readonly DeveloperCreateWizardStep[] = [
  { id: "name", title: DEV_MSG.COMM_WIZ_STEP_NAME },
  { id: "review", title: DEV_MSG.COMM_WIZ_STEP_REVIEW },
];

const inputStyle: React.CSSProperties = {
  padding: "8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  font: "inherit",
};

function createFallback(err: unknown): string {
  if (!isApiError(err)) return DEV_MSG.COMM_SAVE_ERROR;
  if (err.status === 409) return DEV_MSG.COMM_DUPLICATE;
  if (err.status === 403) return DEV_MSG.COMM_FORBIDDEN;
  if (err.status === 400) return DEV_MSG.COMM_NAME_INVALID;
  return DEV_MSG.COMM_SAVE_ERROR;
}

function deleteFallback(err: unknown): string {
  if (!isApiError(err)) return DEV_MSG.COMM_DELETE_ERROR;
  if (err.status === 403) return DEV_MSG.COMM_FORBIDDEN;
  if (err.status === 409) return DEV_MSG.COMM_IN_USE;
  if (err.status === 404) return DEV_MSG.COMM_MISSING;
  return DEV_MSG.COMM_DELETE_ERROR;
}

function communityRenameDraftTooLong(draft: string): boolean {
  return draft.trim().length > COMMUNITY_NAME_MAX_LENGTH;
}

function communityDescriptionDraftTooLong(draft: string): boolean {
  return draft.trim().length > COMMUNITY_DESCRIPTION_MAX_LENGTH;
}

function renameFallback(err: unknown): string {
  if (!isApiError(err)) return DEV_MSG.COMM_RENAME_ERROR;
  if (err.status === 409) return DEV_MSG.COMM_DUPLICATE;
  if (err.status === 403) return DEV_MSG.COMM_FORBIDDEN;
  if (err.status === 400) {
    const raw = typeof err.body === "string" ? err.body : "";
    const msg = `${raw} ${err.statusText || ""}`.toLowerCase();
    if (msg.includes("50") || msg.includes("long") || msg.includes("character")) {
      return DEV_MSG.COMM_NAME_TOO_LONG;
    }
    return DEV_MSG.COMM_NAME_INVALID;
  }
  if (err.status === 404) return DEV_MSG.COMM_MISSING;
  return DEV_MSG.COMM_RENAME_ERROR;
}

function descriptionFallback(err: unknown): string {
  if (!isApiError(err)) return DEV_MSG.COMM_DESCRIPTION_ERROR;
  if (err.status === 409) return DEV_MSG.COMM_DESCRIPTION_LOCK;
  if (err.status === 403) return DEV_MSG.COMM_FORBIDDEN;
  if (err.status === 400) {
    const raw = typeof err.body === "string" ? err.body : "";
    const msg = `${raw} ${err.statusText || ""}`.toLowerCase();
    if (msg.includes("255") || msg.includes("long") || msg.includes("character")) {
      return DEV_MSG.COMM_DESCRIPTION_TOO_LONG;
    }
    return DEV_MSG.COMM_DESCRIPTION_ERROR;
  }
  if (err.status === 404) return DEV_MSG.COMM_MISSING;
  return DEV_MSG.COMM_DESCRIPTION_ERROR;
}

function nsdLoadFallback(err: unknown): string {
  if (!isApiError(err)) return DEV_MSG.COMM_NSD_ERROR;
  if (err.status === 403) return DEV_MSG.COMM_FORBIDDEN;
  if (err.status === 404) return DEV_MSG.COMM_MISSING;
  return DEV_MSG.COMM_NSD_ERROR;
}

function nsdSaveFallback(err: unknown): string {
  if (!isApiError(err)) return DEV_MSG.COMM_NSD_SAVE_ERROR;
  if (err.status === 403) return DEV_MSG.COMM_FORBIDDEN;
  if (err.status === 400) return DEV_MSG.COMM_NSD_UNKNOWN_SEARCH;
  if (err.status === 409) return DEV_MSG.COMM_NSD_LOCK;
  if (err.status === 404) return DEV_MSG.COMM_MISSING;
  return DEV_MSG.COMM_NSD_SAVE_ERROR;
}

function formatSavedNsdNotice(searchCount: number): string {
  if (searchCount === 0) {
    return DEV_MSG.COMM_NSD_CLEARED;
  }
  return DEV_MSG.COMM_NSD_SAVED_COUNT.replace("{0}", String(searchCount));
}

function resolveCommunityGuid(
  detail: CommunityDetail | null,
  fallback?: RestGuid | null,
): RestGuid | null {
  return communityGuidForWrite(detail, fallback);
}

export function CommunityDetailPanel({
  idOrName,
  onBack,
  onSaved,
  onDeleted,
  onRenamed,
  onDescriptionSaved,
}: {
  /** null = create mode */
  idOrName: string | null;
  onBack: () => void;
  onSaved?: (detail: CommunityDetail | CommunitySummary) => void;
  onDeleted?: () => void;
  /** Fired only after a rename POST succeeds. */
  onRenamed?: (previousName: string, newName: string) => void;
  /** Fired only after a description POST succeeds. */
  onDescriptionSaved?: (communityName: string, description: string) => void;
}): React.ReactElement {
  const bootstrap = useSpaBootstrap();
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const isNew = idOrName == null && createdKey == null;
  /** Create-flow wizard step (0 = name, 1 = review and create). */
  const [createStep, setCreateStep] = useState(0);
  const [detail, setDetail] = useState<CommunityDetail | null>(null);
  const [name, setName] = useState("");
  const [renameDraft, setRenameDraft] = useState("");
  const [descriptionDraft, setDescriptionDraft] = useState("");
  /** #6906: inline rename/description editors open on demand (autofocus) and
   * return focus to the invoking edit button on close (Escape/Cancel/save). */
  const [renameEditing, setRenameEditing] = useState(false);
  const [descriptionEditing, setDescriptionEditing] = useState(false);
  const renameEditButtonRef = useRef<HTMLButtonElement | null>(null);
  const descriptionEditButtonRef = useRef<HTMLButtonElement | null>(null);
  const renameWasEditingRef = useRef(false);
  const descriptionWasEditingRef = useRef(false);
  const [allRoles, setAllRoles] = useState<CommunityRoleSummary[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<string>("general");
  const [visibleObjects, setVisibleObjects] = useState<CommunityVisibleObject[]>([]);
  const [visibilityLoading, setVisibilityLoading] = useState(false);
  const [visibilityError, setVisibilityError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState("");
  const [nameFilter, setNameFilter] = useState("");
  const [communityGuid, setCommunityGuid] = useState<RestGuid | null>(null);
  /** Monotonic id so stale visibility responses (type filter / remount) are ignored. */
  const visibilityReqId = useRef(0);
  const nsdReqId = useRef(0);
  const [searchCatalog, setSearchCatalog] = useState<CommunityNewSearchRef[]>([]);
  const [nsdSelectedKeys, setNsdSelectedKeys] = useState<Set<string>>(new Set());
  const [nsdInitialKeys, setNsdInitialKeys] = useState<Set<string>>(new Set());
  const [nsdLoading, setNsdLoading] = useState(false);
  const [nsdError, setNsdError] = useState<string | null>(null);
  const [heldLock, setHeldLock] = useState(false);
  const [lockInfo, setLockInfo] = useState<DeveloperLockInfo | null>(null);
  const [lockConflict, setLockConflict] = useState<DeveloperLockConflict | null>(null);
  const inflight = useRef(false);

  const applyNewSearchDefaults = useCallback(
    (assigned: CommunityNewSearchRef[], catalog: SearchDef[]) => {
      const picker = mergeSearchPickerRows(catalog, assigned);
      const selected = collectSearchRefKeys(assigned);
      setSearchCatalog(picker);
      setNsdSelectedKeys(selected);
      setNsdInitialKeys(selectedPickerPrimaryKeys(picker, selected));
    },
    [],
  );

  const loadNewSearchDefaults = useCallback(
    (key: string) => {
      const req = ++nsdReqId.current;
      setNsdLoading(true);
      setNsdError(null);
      Promise.all([getCommunityNewSearchDefaults(key), listSearches()])
        .then(([defaults, catalog]) => {
          if (req !== nsdReqId.current) return;
          applyNewSearchDefaults(asCommunityNewSearchRefs(defaults.searches), catalog);
          setNsdLoading(false);
        })
        .catch((err: unknown) => {
          if (req !== nsdReqId.current) return;
          setNsdLoading(false);
          setSearchCatalog([]);
          setNsdSelectedKeys(new Set());
          setNsdInitialKeys(new Set());
          setNsdError(panelErrMsg(err, nsdLoadFallback(err)));
        });
    },
    [applyNewSearchDefaults],
  );

  const loadVisibility = useCallback((guid: RestGuid, objectType: string) => {
    const req = ++visibilityReqId.current;
    setVisibilityLoading(true);
    setVisibilityError(null);
    const typeArg = objectType.trim() || undefined;
    getCommunityVisibility(guid, typeArg)
      .then((objs) => {
        if (req !== visibilityReqId.current) return;
        setVisibleObjects(objs);
        setVisibilityLoading(false);
      })
      .catch((err: unknown) => {
        if (req !== visibilityReqId.current) return;
        setVisibilityLoading(false);
        setVisibleObjects([]);
        setVisibilityError(panelErrMsg(err, DEV_MSG.COMM_VISIBILITY_ERROR));
      });
  }, []);

  useEffect(() => {
    if (idOrName == null) {
      return;
    }
    let cancelled = false;
    // Invalidate any in-flight visibility from a prior community / type filter.
    visibilityReqId.current += 1;
    setDetail(null);
    setRenameDraft("");
    setDescriptionDraft("");
    setRenameEditing(false);
    setDescriptionEditing(false);
    setError(null);
    setNotice(null);
    setVisibleObjects([]);
    setVisibilityError(null);
    setCommunityGuid(null);
    setTypeFilter("");
    setNameFilter("");
    nsdReqId.current += 1;
    setSearchCatalog([]);
    setNsdSelectedKeys(new Set());
    setNsdInitialKeys(new Set());
    setNsdError(null);
    setNsdLoading(true);
    Promise.all([getCommunityDetail(idOrName), listAvailableRoles()])
      .then(([d, roles]) => {
        if (cancelled) return;
        setDetail(d);
        setName(d.name || idOrName);
        setRenameDraft(d.name || idOrName);
        setDescriptionDraft(d.description || "");
        setAllRoles(roles);
        setSelectedKeys(
          new Set(asRoles(d).map((r, i) => roleKey(r, i)).filter((k) => k.length > 0)),
        );
        const g = communityGuidForWrite(d);
        if (g) {
          setCommunityGuid(g);
          const req = ++visibilityReqId.current;
          setVisibilityLoading(true);
          getCommunityVisibility(g)
            .then((objs) => {
              if (cancelled || req !== visibilityReqId.current) return;
              setVisibleObjects(objs);
              setVisibilityLoading(false);
            })
            .catch((err: unknown) => {
              if (cancelled || req !== visibilityReqId.current) return;
              setVisibilityLoading(false);
              setVisibilityError(panelErrMsg(err, DEV_MSG.COMM_VISIBILITY_ERROR));
            });
        } else {
          setVisibilityError(DEV_MSG.COMM_VISIBILITY_NO_GUID);
        }
        loadNewSearchDefaults(d.name || idOrName);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setNsdLoading(false);
        setError(panelErrMsg(err, DEV_MSG.COMM_DETAIL_ERROR));
      });
    return () => {
      cancelled = true;
      visibilityReqId.current += 1;
      nsdReqId.current += 1;
    };
  }, [idOrName, loadNewSearchDefaults]);

  // #6906: when an inline rename / description editor closes (Escape, Cancel,
  // or save), the input unmounts and focus would fall back to <body>. Return
  // focus to the invoking edit button so keyboard and screen-reader users
  // keep their place on the page. Layout effect (same as useDialogEscape) so
  // focus lands before paint with no body flash.
  useLayoutEffect(() => {
    if (renameWasEditingRef.current && !renameEditing) {
      const btn = renameEditButtonRef.current;
      if (btn && !btn.disabled && typeof btn.focus === "function") {
        btn.focus();
      }
    }
    renameWasEditingRef.current = renameEditing;
  }, [renameEditing]);

  useLayoutEffect(() => {
    if (descriptionWasEditingRef.current && !descriptionEditing) {
      const btn = descriptionEditButtonRef.current;
      if (btn && !btn.disabled && typeof btn.focus === "function") {
        btn.focus();
      }
    }
    descriptionWasEditingRef.current = descriptionEditing;
  }, [descriptionEditing]);

  const initialKeys = useMemo(
    () =>
      new Set(
        asRoles(detail)
          .map((r, i) => roleKey(r, i))
          .filter((k) => k.length > 0),
      ),
    [detail],
  );
  const dirty =
    selectedKeys.size !== initialKeys.size ||
    [...selectedKeys].some((k) => !initialKeys.has(k));
  const nsdDirty = !sameSearchKeySet(
    selectedPickerPrimaryKeys(searchCatalog, nsdSelectedKeys),
    nsdInitialKeys,
  );

  const displayedObjects = useMemo(
    () => filterVisibleObjects(visibleObjects, nameFilter),
    [visibleObjects, nameFilter],
  );
  const emptyKind = visibilityEmptyKind(
    visibleObjects.length,
    displayedObjects.length,
    typeFilter,
    nameFilter,
  );
  const summary = visibilitySummaryCounts(visibleObjects.length, displayedObjects.length);

  function toggle(key: string) {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
    setNotice(null);
  }

  function handleTypeFilterChange(next: string) {
    setTypeFilter(next);
    setNameFilter("");
    if (communityGuid) {
      loadVisibility(communityGuid, next);
    }
  }

  const writeKey = idOrName || createdKey || name.trim();
  const canCreate = isNew && !busy && isCommunityWriteReady({ name });

  async function applyLoadedCommunity(
    d: CommunityDetail,
    roles: CommunityRoleSummary[],
    key: string,
  ) {
    setDetail(d);
    setName(d.name || key);
    setDescriptionDraft(d.description || "");
    setAllRoles(roles);
    setSelectedKeys(
      new Set(asRoles(d).map((r, i) => roleKey(r, i)).filter((k) => k.length > 0)),
    );
    const g = communityGuidForWrite(d);
    if (g) {
      setCommunityGuid(g);
      const req = ++visibilityReqId.current;
      setVisibilityLoading(true);
      setVisibilityError(null);
      try {
        const objs = await getCommunityVisibility(g);
        if (req !== visibilityReqId.current) return;
        setVisibleObjects(objs);
        setVisibilityLoading(false);
      } catch (err: unknown) {
        if (req !== visibilityReqId.current) return;
        setVisibilityLoading(false);
        setVisibilityError(panelErrMsg(err, DEV_MSG.COMM_VISIBILITY_ERROR));
      }
    } else {
      setVisibilityError(DEV_MSG.COMM_VISIBILITY_NO_GUID);
    }
    loadNewSearchDefaults(d.name || key);
  }

  async function handleCreate(): Promise<void> {
    if (!canCreate || inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const created = await createCommunity(name);
      const key = created.name || name.trim();
      setCreatedKey(key);
      setName(key);
      try {
        const [d, roles] = await Promise.all([getCommunityDetail(key), listAvailableRoles()]);
        const merged: CommunityDetail = {
          ...d,
          guid: d.guid ?? created.guid,
          id: d.id ?? created.id,
          name: d.name || created.name || key,
        };
        await applyLoadedCommunity(merged, roles, key);
      } catch {
        setDetail(created as CommunityDetail);
        setCommunityGuid(communityGuidForWrite(created));
        loadNewSearchDefaults(key);
      }
      setNotice(DEV_MSG.COMM_CREATED);
      onSaved?.(created);
    } catch (err: unknown) {
      setError(panelErrMsg(err, createFallback(err)));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  function openDescriptionEdit(): void {
    if (busy || inflight.current) return;
    setDescriptionDraft(detail?.description || "");
    setError(null);
    setDescriptionEditing(true);
  }

  function handleDescriptionCancel(): void {
    if (busy || inflight.current) return;
    setDescriptionDraft(detail?.description || "");
    setDescriptionEditing(false);
    setError(null);
  }

  // #6906: Escape cancels the description editor without writing, reusing the
  // existing cancel guard (busy/inflight stay, draft cleared, stored kept).
  function handleDescriptionKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>): void {
    if (e.key === "Escape") {
      handleDescriptionCancel();
    }
  }

  async function handleDescription(): Promise<void> {
    const currentName = (detail?.name || "").trim();
    const stored = detail?.description || "";
    if (isNew || !detail || busy || inflight.current) return;
    if (!isCommunityDescriptionReady(stored, descriptionDraft)) {
      if (communityDescriptionDraftTooLong(descriptionDraft)) {
        setError(DEV_MSG.COMM_DESCRIPTION_TOO_LONG);
      }
      return;
    }
    const next = descriptionDraft.trim();
    const key = idOrName || currentName;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await updateCommunityDescription(key, { description: next });
      const savedDescription =
        typeof saved.description === "string" ? saved.description : next;
      setDetail((prev) =>
        prev == null
          ? prev
          : {
              ...prev,
              description: savedDescription,
            },
      );
      setDescriptionDraft(savedDescription);
      setDescriptionEditing(false);
      setNotice(
        savedDescription
          ? DEV_MSG.COMM_DESCRIPTION_SAVED
          : DEV_MSG.COMM_DESCRIPTION_CLEARED,
      );
      onDescriptionSaved?.(currentName, savedDescription);
    } catch (err: unknown) {
      setError(panelErrMsg(err, descriptionFallback(err)));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  function openRenameEdit(): void {
    if (busy || inflight.current) return;
    setRenameDraft(detail?.name || "");
    setError(null);
    setRenameEditing(true);
  }

  function handleRenameCancel(): void {
    if (busy || inflight.current) return;
    setRenameDraft(detail?.name || "");
    setRenameEditing(false);
    setError(null);
  }

  // #6906: Escape cancels the rename editor without writing, reusing the
  // existing cancel guard (busy/inflight stay, draft cleared, stored kept).
  function handleRenameKeyDown(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.key === "Escape") {
      handleRenameCancel();
    }
  }

  async function handleRename(): Promise<void> {
    const current = (detail?.name || "").trim();
    if (isNew || !detail || busy || inflight.current) return;
    if (!isCommunityRenameReady(current, renameDraft)) {
      if (!isValidCommunityRenameName(renameDraft)) {
        const trimmed = renameDraft.trim();
        setError(trimmed.length === 0 ? DEV_MSG.COMM_NAME_INVALID : DEV_MSG.COMM_NAME_TOO_LONG);
      }
      return;
    }
    const next = renameDraft.trim();
    const key = idOrName || current;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await renameCommunity(key, { name: next });
      const renamed = (saved.name || next).trim();
      setDetail((prev) =>
        prev == null
          ? prev
          : {
              ...prev,
              name: renamed,
              label: renamed,
            },
      );
      setRenameDraft(renamed);
      setName(renamed);
      setRenameEditing(false);
      setNotice(DEV_MSG.COMM_RENAMED);
      onRenamed?.(current, renamed);
    } catch (err: unknown) {
      setError(panelErrMsg(err, renameFallback(err)));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  function requestDelete(ev: React.MouseEvent<HTMLElement>): void {
    if (isNew || inflight.current) return;
    const guid = resolveCommunityGuid(detail, communityGuid);
    if (!guid) {
      setError(DEV_MSG.COMM_DELETE_NO_GUID);
      return;
    }
    captureDialogOpener(ev.currentTarget);
    setConfirmOpen(true);
  }

  async function handleDelete(): Promise<void> {
    if (isNew || inflight.current) return;
    const guid = resolveCommunityGuid(detail, communityGuid);
    if (!guid) {
      setError(DEV_MSG.COMM_DELETE_NO_GUID);
      return;
    }
    setConfirmOpen(false);
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await deleteCommunity(guid, false);
      setNotice(DEV_MSG.COMM_DELETED);
      onDeleted?.();
    } catch (err: unknown) {
      setError(panelErrMsg(err, deleteFallback(err)));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  async function handleSave() {
    if (!writeKey || inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    const body = allRoles.filter((r, i) => selectedKeys.has(roleKey(r, i)));
    try {
      const saved = await updateCommunityRoles(writeKey, body);
      setDetail(saved);
      const nextRoles = asRoles(saved);
      setSelectedKeys(
        new Set(nextRoles.map((r, i) => roleKey(r, i)).filter((k) => k.length > 0)),
      );
      setNotice(formatSavedRolesNotice(nextRoles.length));
      onSaved?.(saved);
    } catch (err: unknown) {
      setError(panelErrMsg(err, DEV_MSG.COMM_ROLES_SAVE_ERROR));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  function toggleNsd(row: CommunityNewSearchRef) {
    setNsdSelectedKeys((prev) => toggleSearchRefSelection(row, prev));
    setNotice(null);
  }

  async function handleSaveNsd() {
    if (!writeKey || inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    setNsdError(null);
    const body = toNewSearchWriteRefs(searchCatalog, nsdSelectedKeys);
    try {
      const saved = await replaceCommunityNewSearchDefaults(writeKey, body);
      const assigned = asCommunityNewSearchRefs(saved.searches);
      const selected = collectSearchRefKeys(assigned);
      setNsdSelectedKeys(selected);
      setNsdInitialKeys(selectedPickerPrimaryKeys(searchCatalog, selected));
      setNotice(formatSavedNsdNotice(assigned.length));
    } catch (err: unknown) {
      setError(panelErrMsg(err, nsdSaveFallback(err)));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  const rolesForTable = allRoles.length > 0 ? allRoles : asRoles(detail);
  const guidLabel = communityGuidForWrite(detail)?.stringValue;

  useDeveloperDetailActive(true);

  useEffect(() => {
    setActiveTab("general");
    setHeldLock(false);
    setLockInfo(null);
    setLockConflict(null);
  }, [idOrName]);

  function handleEdit(): void {
    if (isNew || detail == null || busy || inflight.current) return;
    setError(null);
    setNotice(null);
    setLockConflict(null);
    setHeldLock(true);
    setLockInfo((prev) => ({
      locker: (bootstrap.userName || "").trim() || null,
      lockAcquiredTime: new Date().toISOString(),
      lastSaveTime: prev?.lastSaveTime ?? null,
    }));
  }

  function handleCancelEdit(): void {
    if (isNew || busy || inflight.current) return;
    setHeldLock(false);
    setLockConflict(null);
    setLockInfo((prev) =>
      prev?.lastSaveTime ? { lastSaveTime: prev.lastSaveTime } : null,
    );
    setRenameEditing(false);
    setRenameDraft("");
    setDescriptionEditing(false);
    setDescriptionDraft("");
    if (detail) {
      const nextRoles = asRoles(detail);
      setSelectedKeys(
        new Set(nextRoles.map((r, i) => roleKey(r, i)).filter((k) => k.length > 0)),
      );
    }
    setNsdSelectedKeys(new Set(nsdInitialKeys));
    setError(null);
    setNotice(DEV_MSG.LOCK_EDIT_DISCARDED);
  }

  async function handleToolbarSave(): Promise<void> {
    if (
      isNew ||
      !writeKey ||
      !heldLock ||
      inflight.current ||
      renameEditing ||
      descriptionEditing ||
      (!dirty && !nsdDirty)
    ) {
      return;
    }
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    setNsdError(null);
    let savingPhase: "roles" | "nsd" = dirty ? "roles" : "nsd";
    try {
      if (dirty) {
        savingPhase = "roles";
        const body = allRoles.filter((r, i) => selectedKeys.has(roleKey(r, i)));
        const saved = await updateCommunityRoles(writeKey, body);
        setDetail(saved);
        const nextRoles = asRoles(saved);
        setSelectedKeys(
          new Set(nextRoles.map((r, i) => roleKey(r, i)).filter((k) => k.length > 0)),
        );
        onSaved?.(saved);
      }
      if (nsdDirty) {
        savingPhase = "nsd";
        const nsdBody = toNewSearchWriteRefs(searchCatalog, nsdSelectedKeys);
        const savedNsd = await replaceCommunityNewSearchDefaults(writeKey, nsdBody);
        const assigned = asCommunityNewSearchRefs(savedNsd.searches);
        const selected = collectSearchRefKeys(assigned);
        setNsdSelectedKeys(selected);
        setNsdInitialKeys(selectedPickerPrimaryKeys(searchCatalog, selected));
      }
      const savedAt = new Date().toISOString();
      setHeldLock(false);
      setLockConflict(null);
      setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
      setNotice(DEV_MSG.LOCK_SAVED_RELEASED);
    } catch (err: unknown) {
      if (isApiError(err) && err.status === 409) {
        setHeldLock(false);
        setLockInfo(null);
        setLockConflict({ locker: extractLockLocker(err) });
      }
      setError(
        panelErrMsg(
          err,
          savingPhase === "roles" ? DEV_MSG.COMM_ROLES_SAVE_ERROR : nsdSaveFallback(err),
        ),
      );
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  if (isNew) {
    return (
      <div data-testid="developer-comm-detail">
        {error ? (
          <div role="alert" data-testid="developer-comm-detail-error" style={errorAlert}>
            {error}
          </div>
        ) : null}
        {notice ? (
          <div data-testid="developer-comm-detail-notice" style={{ color: "#276749" }}>
            {notice}
          </div>
        ) : null}
        <DeveloperCreateWizardShell
          testIdPrefix="developer-comm-create"
          title={DEV_MSG.COMM_NEW}
          titleTestId="developer-comm-detail-title"
          exitLabel={DEV_MSG.COMM_BACK}
          exitTestId="developer-comm-back"
          onExit={onBack}
          steps={COMM_CREATE_STEPS}
          stepIndex={createStep}
          onStepChange={setCreateStep}
          canAdvance={canCreate}
          busy={busy}
          alerts={
            <>
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                {DEV_MSG.COMM_NAME_HINT}
              </p>
            </>
          }
        >
          {createStep === 0 ? (
            <div style={fieldStyle}>
              <label htmlFor="comm-name">{DEV_MSG.COMM_FORM_NAME}</label>
              <input
                id="comm-name"
                data-testid="developer-comm-name"
                style={{ ...inputStyle, fontFamily: "monospace" }}
                value={name}
                disabled={busy}
                onChange={(e) => setName(e.target.value)}
                autoComplete="off"
              />
            </div>
          ) : (
            <>
              <dl style={{ ...metaGrid, marginBottom: "12px" }}>
                <dt style={{ color: catalogColors.muted }}>
                  {DEV_MSG.COMM_WIZ_REVIEW_NAME}
                </dt>
                <dd
                  data-testid="developer-comm-review"
                  style={{ margin: 0, fontFamily: "monospace" }}
                >
                  {name.trim()}
                </dd>
              </dl>
              <div
                style={{
                  display: "flex",
                  gap: "8px",
                  flexWrap: "wrap",
                  marginBottom: "16px",
                }}
              >
                <button
                  type="button"
                  data-testid="developer-comm-create"
                  aria-label={DEV_MSG.COMM_CREATE}
                  disabled={!canCreate}
                  onClick={() => void handleCreate()}
                  style={{
                    padding: "8px 16px",
                    background: canCreate
                      ? catalogColors.accent
                      : catalogColors.disabled,
                    color: "#fff",
                    border: "none",
                    borderRadius: "4px",
                    cursor: canCreate ? "pointer" : "not-allowed",
                  }}
                >
                  {DEV_MSG.COMM_CREATE}
                </button>
                <button
                  type="button"
                  data-testid="developer-comm-cancel"
                  disabled={busy}
                  onClick={onBack}
                  style={{
                    padding: "8px 16px",
                    background: "transparent",
                    border: `1px solid ${catalogColors.softBorder}`,
                    borderRadius: "4px",
                    cursor: "pointer",
                  }}
                >
                  {DEV_MSG.COMM_CANCEL}
                </button>
              </div>
            </>
          )}
        </DeveloperCreateWizardShell>
      <CatalogConfirmDialog
        open={confirmOpen}
        busy={busy}
        message={DEV_MSG.COMM_DELETE_CONFIRM}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void handleDelete()}
      />
      </div>
    );
  }

  const commBanners = (
    <>
      {error ? (
        <div role="alert" data-testid="developer-comm-detail-error" style={errorAlert}>
          {error}
        </div>
      ) : null}
      {notice ? (
        <div role="status" data-testid="developer-comm-detail-notice" style={{ color: "#276749" }}>
          {notice}
        </div>
      ) : null}
    </>
  );

  const commTabs: DeveloperObjectTab[] = detail
    ? [
        {
          id: "general",
          label: DEV_MSG.COMM_TAB_GENERAL,
          content: (
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <div style={{ ...detailSectionGroup, padding: "16px" }}>
          <header style={{ marginBottom: "16px" }}>
            <div style={{ fontFamily: "monospace", color: catalogColors.muted }}>
              {detail.name}
              {detail.id != null ? ` · id ${detail.id}` : ""}
              {guidLabel ? ` · ${guidLabel}` : ""}
            </div>
            <p
              data-testid="developer-comm-description"
              style={{ marginTop: "8px", color: catalogColors.text, whiteSpace: "pre-wrap" }}
            >
              {detail.description || ""}
            </p>
            <section
              data-testid="developer-comm-description-form"
              style={{ marginTop: "12px", marginBottom: "12px" }}
            >
              <h3 style={{ fontSize: "1rem", margin: "0 0 4px" }}>{DEV_MSG.COMM_DESCRIPTION}</h3>
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem", margin: "0 0 8px" }}>
                {DEV_MSG.COMM_DESCRIPTION_HINT}
              </p>
              {descriptionEditing ? (
                <>
                  {communityDescriptionDraftTooLong(descriptionDraft) ? (
                    <div
                      role="alert"
                      data-testid="developer-comm-description-error"
                      style={{ ...errorAlert, marginBottom: "8px" }}
                    >
                      {DEV_MSG.COMM_DESCRIPTION_TOO_LONG}
                    </div>
                  ) : null}
                  <label
                    htmlFor="comm-description"
                    style={{ display: "block", marginBottom: "4px" }}
                  >
                    {DEV_MSG.COMM_DESCRIPTION_LABEL}
                  </label>
                  <textarea
                    id="comm-description"
                    data-testid="developer-comm-description-input"
                    style={{ ...inputStyle, minHeight: "4.5rem", resize: "vertical" }}
                    value={descriptionDraft}
                    disabled={busy}
                    aria-label={DEV_MSG.COMM_DESCRIPTION}
                    autoFocus
                    onChange={(e) => {
                      setDescriptionDraft(e.target.value);
                      if (error) setError(null);
                    }}
                    onKeyDown={handleDescriptionKeyDown}
                  />
                  <div style={{ marginTop: "8px", display: "flex", gap: "8px" }}>
                    <button
                      type="button"
                      data-testid="developer-comm-description-save"
                      disabled={
                        busy || !isCommunityDescriptionReady(detail.description, descriptionDraft)
                      }
                      onClick={() => void handleDescription()}
                      style={{
                        padding: "8px 16px",
                        background:
                          busy || !isCommunityDescriptionReady(detail.description, descriptionDraft)
                            ? catalogColors.disabled
                            : catalogColors.accent,
                        color: "#fff",
                        border: "none",
                        borderRadius: "4px",
                        cursor:
                          busy || !isCommunityDescriptionReady(detail.description, descriptionDraft)
                            ? "not-allowed"
                            : "pointer",
                      }}
                    >
                      {busy ? DEV_MSG.COMM_DESCRIPTION_BUSY : DEV_MSG.COMM_DESCRIPTION_SAVE}
                    </button>
                    <button
                      type="button"
                      data-testid="developer-comm-description-cancel"
                      disabled={busy}
                      onClick={handleDescriptionCancel}
                      style={{
                        padding: "8px 16px",
                        background: "transparent",
                        border: `1px solid ${catalogColors.softBorder}`,
                        borderRadius: "4px",
                        cursor: busy ? "wait" : "pointer",
                      }}
                    >
                      {DEV_MSG.COMM_CANCEL}
                    </button>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  ref={descriptionEditButtonRef}
                  data-testid="developer-comm-description-edit"
                  aria-label={COMM_EDIT_MSG.DESCRIPTION_EDIT}
                  disabled={busy || !heldLock}
                  onClick={openDescriptionEdit}
                  style={{
                    padding: "8px 16px",
                    background: "transparent",
                    border: `1px solid ${catalogColors.softBorder}`,
                    borderRadius: "4px",
                    cursor: busy ? "wait" : "pointer",
                  }}
                >
                  {COMM_EDIT_MSG.DESCRIPTION_EDIT}
                </button>
              )}
            </section>
            <dl style={metaGrid}>
              <dt>{DEV_MSG.COMM_META_ID}</dt>
              <dd style={{ margin: 0, ...monoCell }}>
                {detail.id != null ? String(detail.id) : "—"}
              </dd>
              <dt>{DEV_MSG.COMM_META_GUID}</dt>
              <dd style={{ margin: 0, ...monoCell }}>
                {guidLabel || "—"}
              </dd>
            </dl>
            <section
              data-testid="developer-comm-rename"
              style={{ marginTop: "12px", marginBottom: "12px" }}
            >
              <h3 style={{ fontSize: "1rem", margin: "0 0 4px" }}>{DEV_MSG.COMM_RENAME}</h3>
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem", margin: "0 0 8px" }}>
                {DEV_MSG.COMM_RENAME_HINT}
              </p>
              {renameEditing ? (
                <>
                  {communityRenameDraftTooLong(renameDraft) ? (
                    <div
                      role="alert"
                      data-testid="developer-comm-rename-error"
                      style={{ ...errorAlert, marginBottom: "8px" }}
                    >
                      {DEV_MSG.COMM_NAME_TOO_LONG}
                    </div>
                  ) : null}
                  <label htmlFor="comm-rename-name" style={{ display: "block", marginBottom: "4px" }}>
                    {DEV_MSG.COMM_FORM_NAME}
                  </label>
                  <input
                    id="comm-rename-name"
                    data-testid="developer-comm-rename-name"
                    style={inputStyle}
                    value={renameDraft}
                    disabled={busy}
                    aria-label={DEV_MSG.COMM_RENAME}
                    autoFocus
                    onChange={(e) => {
                      setRenameDraft(e.target.value);
                      if (error) setError(null);
                    }}
                    onKeyDown={handleRenameKeyDown}
                  />
                  <div style={{ marginTop: "8px", display: "flex", gap: "8px" }}>
                    <button
                      type="button"
                      data-testid="developer-comm-rename-save"
                      disabled={busy || !isCommunityRenameReady(detail.name, renameDraft)}
                      onClick={() => void handleRename()}
                      style={{
                        padding: "8px 16px",
                        background:
                          busy || !isCommunityRenameReady(detail.name, renameDraft)
                            ? catalogColors.disabled
                            : catalogColors.accent,
                        color: "#fff",
                        border: "none",
                        borderRadius: "4px",
                        cursor:
                          busy || !isCommunityRenameReady(detail.name, renameDraft)
                            ? "not-allowed"
                            : "pointer",
                      }}
                    >
                      {busy ? DEV_MSG.COMM_RENAME_BUSY : DEV_MSG.COMM_RENAME_SAVE}
                    </button>
                    <button
                      type="button"
                      data-testid="developer-comm-rename-cancel"
                      disabled={busy}
                      onClick={handleRenameCancel}
                      style={{
                        padding: "8px 16px",
                        background: "transparent",
                        border: `1px solid ${catalogColors.softBorder}`,
                        borderRadius: "4px",
                        cursor: busy ? "wait" : "pointer",
                      }}
                    >
                      {DEV_MSG.COMM_CANCEL}
                    </button>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  ref={renameEditButtonRef}
                  data-testid="developer-comm-rename-edit"
                  aria-label={COMM_EDIT_MSG.RENAME_EDIT}
                  disabled={busy || !heldLock}
                  onClick={openRenameEdit}
                  style={{
                    padding: "8px 16px",
                    background: "transparent",
                    border: `1px solid ${catalogColors.softBorder}`,
                    borderRadius: "4px",
                    cursor: busy ? "wait" : "pointer",
                  }}
                >
                  {COMM_EDIT_MSG.RENAME_EDIT}
                </button>
              )}
            </section>
          </header>
              </div>
              <div style={{ ...detailSectionGroup, padding: "16px" }}>
          <section style={{ marginBottom: "16px" }} data-testid="developer-comm-nsd">
            <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.COMM_NSD}</h3>
            <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
              {DEV_MSG.COMM_NSD_HINT}
            </p>
            {nsdDirty ? (
              <div data-testid="developer-comm-nsd-dirty" style={dirtyNoticeStyle}>
                {DEV_MSG.COMM_NSD_DIRTY}
              </div>
            ) : null}
            {nsdLoading ? (
              <div data-testid="developer-comm-nsd-loading">{DEV_MSG.COMM_NSD_LOADING}</div>
            ) : null}
            {nsdError ? (
              <div
                role="alert"
                data-testid="developer-comm-nsd-error"
                style={errorAlert}
              >
                {nsdError}
              </div>
            ) : null}
            {!nsdLoading && !nsdError && searchCatalog.length === 0 ? (
              <p data-testid="developer-comm-nsd-empty" style={{ color: catalogColors.empty }}>
                {DEV_MSG.COMM_NSD_EMPTY}
              </p>
            ) : null}
            {!nsdLoading && !nsdError && searchCatalog.length > 0 ? (
              <DeveloperSlushBucket
                testId="developer-comm-nsd-table"
                testIdPrefix="developer-comm-nsd-slush"
                disabled={busy || nsdLoading || !heldLock}
                items={searchCatalog.map((row, i) => {
                  const key = searchRefPrimaryKey(row) || `nsd-idx:${i}`;
                  return {
                    key,
                    label: row.label || row.name || key,
                    subtitle: row.name || undefined,
                    selected: searchRefIsSelected(row, nsdSelectedKeys),
                    checkboxTestId: `developer-comm-nsd-check-${key}`,
                    checkboxAriaLabel: `Include search ${row.name || row.label || key}`,
                  };
                })}
                onToggle={(key) => {
                  const idx = searchCatalog.findIndex(
                    (r, i) => (searchRefPrimaryKey(r) || `nsd-idx:${i}`) === key,
                  );
                  if (idx >= 0) {
                    toggleNsd(searchCatalog[idx]);
                  }
                }}
                onToggleMany={(keys, nextSelected) => {
                  setNsdSelectedKeys((prev) => {
                    let next = prev;
                    for (const k of keys) {
                      const idx = searchCatalog.findIndex(
                        (r, i) => (searchRefPrimaryKey(r) || `nsd-idx:${i}`) === k,
                      );
                      if (idx >= 0) {
                        const row = searchCatalog[idx];
                        const isSel = searchRefIsSelected(row, next);
                        if (isSel !== nextSelected) {
                          next = toggleSearchRefSelection(row, next);
                        }
                      }
                    }
                    return next;
                  });
                  setNotice(null);
                }}
              />
            ) : null}
            <div style={{ marginTop: "12px", display: "flex", gap: "8px", alignItems: "center" }}>
              <button
                type="button"
                data-testid="developer-comm-nsd-save"
                aria-label={DEV_MSG.COMM_NSD_SAVE}
                disabled={busy || nsdLoading || !nsdDirty || !heldLock}
                onClick={() => void handleSaveNsd()}
                style={{
                  padding: "8px 16px",
                  background: nsdDirty ? catalogColors.accent : catalogColors.disabled,
                  color: "#fff",
                  border: "none",
                  borderRadius: "4px",
                  cursor: busy || nsdLoading || !nsdDirty ? "not-allowed" : "pointer",
                }}
              >
                {DEV_MSG.COMM_NSD_SAVE}
              </button>
            </div>
          </section>
              </div>
              <div style={{ ...detailSectionGroup, padding: "16px" }}>
          <section data-testid="developer-comm-gaps">
            <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.COMM_GAPS}</h3>
            <ul style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
              <li>{DEV_MSG.COMM_GAP_ACL}</li>
            </ul>
          </section>
              </div>
            </div>
          ),
        },
        {
          id: "roles",
          label: DEV_MSG.COMM_TAB_ROLES,
          content: (
            <div style={{ ...detailSectionGroup, padding: "16px" }}>
          <section style={{ marginBottom: "16px" }} data-testid="developer-comm-roles">
            <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.COMM_ROLES}</h3>
            <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>{DEV_MSG.COMM_ROLES_HINT}</p>
            {dirty ? (
              <div data-testid="developer-comm-roles-dirty" style={dirtyNoticeStyle}>
                {DEV_MSG.COMM_ROLES_DIRTY}
              </div>
            ) : null}
            {rolesForTable.length === 0 ? (
              <p style={{ color: catalogColors.empty }}>
                {allRoles.length === 0 && asRoles(detail).length === 0
                  ? DEV_MSG.COMM_NO_ROLES_SYSTEM
                  : DEV_MSG.COMM_NO_ROLES}
              </p>
            ) : (
              <DeveloperSlushBucket
                testId="developer-comm-roles-table"
                testIdPrefix="developer-comm-role-slush"
                disabled={busy || !heldLock}
                items={rolesForTable.map((r, i) => {
                  const key = roleKey(r, i);
                  return {
                    key,
                    label: r.roleName || key,
                    subtitle: r.roleId != null ? `id ${r.roleId}` : undefined,
                    selected: selectedKeys.has(key),
                    checkboxTestId: `developer-comm-role-check-${key}`,
                    checkboxAriaLabel: `Include role ${r.roleName || key}`,
                  };
                })}
                onToggle={(key) => toggle(key)}
                onToggleMany={(keys, nextSelected) => {
                  setSelectedKeys((prev) => {
                    const next = new Set(prev);
                    for (const k of keys) {
                      if (nextSelected) next.add(k);
                      else next.delete(k);
                    }
                    return next;
                  });
                  setNotice(null);
                }}
              />
            )}
            <div style={{ marginTop: "12px", display: "flex", gap: "8px", alignItems: "center" }}>
              <button
                type="button"
                data-testid="developer-comm-roles-save"
                disabled={busy || !dirty || !heldLock}
                onClick={() => void handleSave()}
                style={{
                  padding: "8px 16px",
                  background: dirty ? catalogColors.accent : catalogColors.disabled,
                  color: "#fff",
                  border: "none",
                  borderRadius: "4px",
                  cursor: busy || !dirty ? "not-allowed" : "pointer",
                }}
              >
                {DEV_MSG.COMM_ROLES_SAVE}
              </button>
            </div>
          </section>
            </div>
          ),
        },
        {
          id: "visibility",
          label: DEV_MSG.COMM_TAB_VISIBILITY,
          content: (
            <div style={{ ...detailSectionGroup, padding: "16px" }}>
          <section style={{ marginBottom: "16px" }} data-testid="developer-comm-visibility">
            <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.COMM_VISIBILITY}</h3>
            <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
              {DEV_MSG.COMM_VISIBILITY_HINT}
            </p>

            <div
              data-testid="developer-comm-visibility-filters"
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "12px",
                marginBottom: "12px",
                alignItems: "flex-end",
              }}
            >
              <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.9rem" }}>
                <span>{DEV_MSG.COMM_VISIBILITY_TYPE_LABEL}</span>
                <select
                  data-testid="developer-comm-visibility-type-filter"
                  value={typeFilter}
                  disabled={!communityGuid || visibilityLoading}
                  onChange={(e) => handleTypeFilterChange(e.target.value)}
                  style={filterControlStyle}
                  aria-label={DEV_MSG.COMM_VISIBILITY_TYPE_LABEL}
                >
                  {COMMUNITY_VISIBILITY_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value || "all"} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.9rem", flex: "1 1 12rem" }}>
                <span>{DEV_MSG.COMM_VISIBILITY_NAME_LABEL}</span>
                <input
                  type="search"
                  data-testid="developer-comm-visibility-name-filter"
                  value={nameFilter}
                  disabled={visibilityLoading}
                  placeholder={DEV_MSG.COMM_VISIBILITY_NAME_PLACEHOLDER}
                  onChange={(e) => setNameFilter(e.target.value)}
                  style={{ ...filterControlStyle, width: "100%", boxSizing: "border-box" }}
                  aria-label={DEV_MSG.COMM_VISIBILITY_NAME_LABEL}
                />
              </label>
            </div>

            {visibilityLoading ? (
              <div data-testid="developer-comm-visibility-loading">
                {DEV_MSG.COMM_VISIBILITY_LOADING}
              </div>
            ) : null}
            {visibilityError ? (
              <div
                role="alert"
                data-testid="developer-comm-visibility-error"
                style={errorAlert}
              >
                {visibilityError}
              </div>
            ) : null}

            {!visibilityLoading && !visibilityError && emptyKind === "none" ? (
              <p data-testid="developer-comm-visibility-empty" style={{ color: catalogColors.empty }}>
                {DEV_MSG.COMM_VISIBILITY_EMPTY}
              </p>
            ) : null}
            {!visibilityLoading && !visibilityError && emptyKind === "type-filter" ? (
              <p
                data-testid="developer-comm-visibility-empty-type"
                style={{ color: catalogColors.empty }}
              >
                {DEV_MSG.COMM_VISIBILITY_EMPTY_TYPE}
              </p>
            ) : null}
            {!visibilityLoading && !visibilityError && emptyKind === "name-filter" ? (
              <p
                data-testid="developer-comm-visibility-empty-name"
                style={{ color: catalogColors.empty }}
              >
                {DEV_MSG.COMM_VISIBILITY_EMPTY_NAME}
              </p>
            ) : null}

            {!visibilityLoading && !visibilityError && visibleObjects.length > 0 ? (
              <p
                data-testid="developer-comm-visibility-summary"
                style={{ color: catalogColors.muted, fontSize: "0.9rem", margin: "0 0 8px" }}
              >
                {formatVisibilitySummary(summary.shown, summary.total, summary.filtered)}
              </p>
            ) : null}

            {displayedObjects.length > 0 ? (
              <div style={{ overflowX: "auto" }}>
                <table
                  data-testid="developer-comm-visibility-table"
                  style={{
                    width: "100%",
                    borderCollapse: "collapse",
                    fontSize: "0.95rem",
                  }}
                >
                  <thead>
                    <tr style={tableHeaderRow}>
                      <th style={{ padding: "8px" }}>{DEV_MSG.COMM_COL_OBJ_TYPE}</th>
                      <th style={{ padding: "8px" }}>{DEV_MSG.COMM_COL_OBJ_NAME}</th>
                      <th style={{ padding: "8px" }}>{DEV_MSG.COMM_COL_OBJ_LABEL}</th>
                      <th style={{ padding: "8px" }}>{DEV_MSG.COMM_COL_OBJ_GUID}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayedObjects.map((o, i) => (
                      <tr
                        key={
                          o.guid?.stringValue ||
                          `${o.type || "obj"}:${o.name || o.id || i}`
                        }
                        style={tableRow}
                      >
                        <td style={{ padding: "8px", fontFamily: "monospace" }}>
                          {o.type || "—"}
                        </td>
                        <td style={{ padding: "8px", fontFamily: "monospace" }}>
                          {o.name || "—"}
                        </td>
                        <td style={{ padding: "8px" }}>{o.label || "—"}</td>
                        <td style={{ padding: "8px", fontFamily: "monospace", fontSize: "0.85rem" }}>
                          {o.guid?.stringValue ||
                            (o.id != null ? String(o.id) : "—")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </section>
            </div>
          ),
        },
      ]
    : [];

  const deleteExtra =
    detail != null && writeKey ? (
      <button
        type="button"
        data-testid="developer-comm-delete"
        aria-label={DEV_MSG.COMM_DELETE}
        disabled={busy}
        onClick={requestDelete}
        style={{
          padding: "8px 16px",
          background: "#c53030",
          color: "#fff",
          border: "none",
          borderRadius: "4px",
          cursor: busy ? "wait" : "pointer",
          marginLeft: "auto",
        }}
      >
        {DEV_MSG.COMM_DELETE}
      </button>
    ) : null;

  const lockToolbar = detail ? (
    <DeveloperLockToolbar
      prefix="developer-comm"
      toolbarLabel={DEV_MSG.COMM_LOCK_TOOLBAR}
      locked={heldLock}
      lockInfo={lockInfo}
      conflict={lockConflict}
      busy={busy}
      dirty={(dirty || nsdDirty) && !renameEditing && !descriptionEditing}
      canEdit={detail != null}
      onEdit={handleEdit}
      onSave={() => void handleToolbarSave()}
      onCancel={handleCancelEdit}
      onRetry={handleEdit}
      extra={deleteExtra}
    />
  ) : undefined;

  return (
    <DeveloperObjectEditor
      testId="developer-comm-detail"
      testIdPrefix="developer-comm"
      backLabel={DEV_MSG.COMM_BACK}
      backTestId="developer-comm-back"
      onBack={onBack}
      toolbar={lockToolbar}
      title={detail ? detail.label || detail.name || idOrName : undefined}
      titleTestId={detail ? "developer-comm-detail-title" : undefined}
      banners={commBanners}
      loading={
        !detail ? (
          !error ? (
            <div data-testid="developer-comm-detail-loading">
              {DEV_MSG.COMM_DETAIL_LOADING}
            </div>
          ) : (
            <></>
          )
        ) : undefined
      }
      tabs={commTabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      tabListLabel={DEV_MSG.COMM_TABS_LABEL}
      extra={
        <>
      <CatalogConfirmDialog
        open={confirmOpen}
        busy={busy}
        message={DEV_MSG.COMM_DELETE_CONFIRM}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void handleDelete()}
      />
        </>
      }
    />
  );
}
