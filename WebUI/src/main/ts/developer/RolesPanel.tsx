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
import { isApiError } from "../api/client";
import {
  addRoleUser,
  browseRoles,
  copyOneRole,
  removeRoleUser,
  createRole,
  deleteRole,
  isRoleCreateReady,
  isSystemRoleName,
  loadRole,
  RoleCopyFailure,
  ROLE_BROWSE_GROUPS,
  rolesInBrowseGroup,
  updateRoleDescription,
  updateRoleHomePage,
  type RoleBrowseEntry,
  type RoleBrowseGroupKey,
  type RoleRead,
} from "../api/developer/rolesApi";
import { CatalogConfirmDialog } from "./CatalogConfirmDialog";
import { CatalogHint, CatalogStatus, SimpleCatalogTable } from "./CatalogTable";
import { CatalogSearchFilter, matchesCatalogQuery } from "./CatalogSearchFilter";
import { catalogColors, errorAlert, monoCell, mutedCell } from "./catalogStyles";
import {
  DeveloperCreateWizardShell,
  type DeveloperCreateWizardStep,
} from "./DeveloperCreateWizardShell";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";

function groupLabel(group: RoleBrowseGroupKey): string {
  switch (group) {
    case "community":
      return DEV_MSG.ROLES_GROUP_COMMUNITY;
    case "workflow":
      return DEV_MSG.ROLES_GROUP_WORKFLOW;
    case "unassigned":
      return DEV_MSG.ROLES_GROUP_UNASSIGNED;
  }
}

const filterChipStyle = (active: boolean): React.CSSProperties => ({
  padding: "6px 12px",
  borderRadius: "4px",
  border: `1px solid ${active ? catalogColors.accent : catalogColors.softBorder}`,
  background: active ? catalogColors.accent : catalogColors.surface,
  color: active ? "#fff" : catalogColors.text,
  cursor: "pointer",
  font: "inherit",
  fontWeight: active ? 600 : 400,
});

const groupHeaderStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "8px",
  width: "100%",
  textAlign: "left",
  padding: "8px 10px",
  border: `1px solid ${catalogColors.headerBorder}`,
  borderRadius: "4px",
  background: "#f7fafc",
  cursor: "pointer",
  font: "inherit",
  fontWeight: 600,
  color: catalogColors.text,
};

function joinNames(names: string[]): string {
  return names.length > 0 ? names.join(", ") : "—";
}

const fieldStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: "4px",
  marginBottom: "12px",
};

const inputStyle: React.CSSProperties = {
  padding: "8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  font: "inherit",
};

/** Create-flow wizard steps: identity first, details + create last (#7720, parent #1690). */
const ROLES_CREATE_STEPS: readonly DeveloperCreateWizardStep[] = [
  { id: "identity", title: DEV_MSG.ROLES_WIZ_STEP_IDENTITY },
  { id: "details", title: DEV_MSG.ROLES_WIZ_STEP_DETAILS },
];

function createFailureMessage(err: unknown): string {
  if (isApiError(err)) {
    if (err.status === 403) {
      return panelErrMsg(err, DEV_MSG.ROLES_CREATE_FORBIDDEN);
    }
    if (err.status === 400) {
      return panelErrMsg(err, DEV_MSG.ROLES_CREATE_INVALID);
    }
  }
  return panelErrMsg(err, DEV_MSG.ROLES_CREATE_ERROR);
}

function editFailureMessage(err: unknown): string {
  if (isApiError(err)) {
    if (err.status === 403) {
      return panelErrMsg(err, DEV_MSG.ROLES_EDIT_FORBIDDEN);
    }
    if (err.status === 404) {
      return panelErrMsg(err, DEV_MSG.ROLES_EDIT_NOT_FOUND);
    }
    if (err.status === 400) {
      return panelErrMsg(err, DEV_MSG.ROLES_EDIT_INVALID);
    }
  }
  return panelErrMsg(err, DEV_MSG.ROLES_EDIT_ERROR);
}

function homePageFailureMessage(err: unknown): string {
  if (isApiError(err)) {
    if (err.status === 403) {
      return panelErrMsg(err, DEV_MSG.ROLES_HOME_FORBIDDEN);
    }
    if (err.status === 404) {
      return panelErrMsg(err, DEV_MSG.ROLES_HOME_NOT_FOUND);
    }
    if (err.status === 400) {
      return panelErrMsg(err, DEV_MSG.ROLES_HOME_INVALID);
    }
  }
  return panelErrMsg(err, DEV_MSG.ROLES_HOME_ERROR);
}

function addUserFailureMessage(err: unknown): string {
  if (isApiError(err)) {
    if (err.status === 403) {
      return panelErrMsg(err, DEV_MSG.ROLES_ADD_USER_FORBIDDEN);
    }
    if (err.status === 409) {
      return panelErrMsg(err, DEV_MSG.ROLES_ADD_USER_CONFLICT);
    }
    if (err.status === 404) {
      return panelErrMsg(err, DEV_MSG.ROLES_ADD_USER_NOT_FOUND);
    }
    if (err.status === 400) {
      return panelErrMsg(err, DEV_MSG.ROLES_ADD_USER_INVALID);
    }
  }
  return panelErrMsg(err, DEV_MSG.ROLES_ADD_USER_ERROR);
}

function removeUserFailureMessage(err: unknown): string {
  if (isApiError(err)) {
    if (err.status === 403) {
      return panelErrMsg(err, DEV_MSG.ROLES_REMOVE_USER_FORBIDDEN);
    }
    if (err.status === 409) {
      return panelErrMsg(err, DEV_MSG.ROLES_REMOVE_USER_CONFLICT);
    }
    if (err.status === 404) {
      return panelErrMsg(err, DEV_MSG.ROLES_REMOVE_USER_NOT_FOUND);
    }
    if (err.status === 400) {
      return panelErrMsg(err, DEV_MSG.ROLES_REMOVE_USER_INVALID);
    }
  }
  return panelErrMsg(err, DEV_MSG.ROLES_REMOVE_USER_ERROR);
}

function copyFailureMessage(err: unknown, partial: boolean): string {
  if (partial) {
    if (isApiError(err)) {
      if (err.status === 403) {
        return panelErrMsg(err, DEV_MSG.ROLES_COPY_PARTIAL_FORBIDDEN);
      }
      if (err.status === 409) {
        return panelErrMsg(err, DEV_MSG.ROLES_COPY_PARTIAL_CONFLICT);
      }
      if (err.status === 400 || err.status === 404) {
        return panelErrMsg(err, DEV_MSG.ROLES_COPY_PARTIAL_INVALID);
      }
    }
    return panelErrMsg(err, DEV_MSG.ROLES_COPY_PARTIAL);
  }
  if (isApiError(err)) {
    if (err.status === 403) {
      return panelErrMsg(err, DEV_MSG.ROLES_COPY_FORBIDDEN);
    }
    if (err.status === 409) {
      return panelErrMsg(err, DEV_MSG.ROLES_COPY_CONFLICT);
    }
    if (err.status === 400) {
      return panelErrMsg(err, DEV_MSG.ROLES_COPY_INVALID);
    }
  }
  return panelErrMsg(err, DEV_MSG.ROLES_COPY_ERROR);
}

function deleteFailureMessage(err: unknown): string {
  if (isApiError(err)) {
    if (err.status === 403) {
      return panelErrMsg(err, DEV_MSG.ROLES_DELETE_FORBIDDEN);
    }
    if (err.status === 409) {
      return panelErrMsg(err, DEV_MSG.ROLES_DELETE_CONFLICT);
    }
    if (err.status === 400) {
      return panelErrMsg(err, DEV_MSG.ROLES_DELETE_INVALID);
    }
  }
  return panelErrMsg(err, DEV_MSG.ROLES_DELETE_ERROR);
}

function membersFailureMessage(err: unknown): string {
  if (isApiError(err)) {
    if (err.status === 403) {
      return panelErrMsg(err, DEV_MSG.ROLES_MEMBERS_FORBIDDEN);
    }
    if (err.status === 404) {
      return panelErrMsg(err, DEV_MSG.ROLES_MEMBERS_NOT_FOUND);
    }
  }
  return panelErrMsg(err, DEV_MSG.ROLES_MEMBERS_ERROR);
}

function sameRoleName(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

function RoleMembers({
  loading,
  error,
  users,
  removeBusy,
  onRemoveUser,
}: {
  loading: boolean;
  error: string | null;
  /** null until a successful read. An empty array is a real empty role. */
  users: string[] | null;
  removeBusy: boolean;
  onRemoveUser: (userName: string) => void;
}): React.ReactElement {
  return (
    <section
      aria-label={DEV_MSG.ROLES_MEMBERS_LABEL}
      data-testid="developer-roles-members"
      style={{ marginBottom: "12px" }}
    >
      <h3 style={{ margin: "0 0 4px", fontSize: "1rem" }} data-testid="developer-roles-members-title">
        {DEV_MSG.ROLES_MEMBERS_TITLE}
      </h3>
      <p style={{ color: catalogColors.muted, margin: "0 0 8px", fontSize: "0.85rem" }}>
        {DEV_MSG.ROLES_MEMBERS_HINT}
      </p>
      {loading ? (
        <CatalogStatus testId="developer-roles-members-loading">
          {DEV_MSG.ROLES_MEMBERS_LOADING}
        </CatalogStatus>
      ) : null}
      {error ? (
        <div role="alert" data-testid="developer-roles-members-error" style={errorAlert}>
          {error}
        </div>
      ) : null}
      {!loading && !error && users != null && users.length === 0 ? (
        <CatalogStatus testId="developer-roles-members-empty">
          {DEV_MSG.ROLES_MEMBERS_EMPTY}
        </CatalogStatus>
      ) : null}
      {!loading && !error && users != null && users.length > 0 ? (
        <ul
          data-testid="developer-roles-members-list"
          style={{ margin: "0", paddingLeft: "1.25rem" }}
        >
          {users.map((userName) => (
            <li
              key={userName}
              data-testid="developer-roles-member"
              data-user-name={userName}
              style={{ ...monoCell, display: "flex", alignItems: "center", gap: "8px" }}
            >
              <span>{userName}</span>
              <button
                type="button"
                data-testid="developer-roles-remove-user"
                data-user-name={userName}
                aria-label={`${DEV_MSG.ROLES_REMOVE_USER} ${userName}`}
                disabled={removeBusy || loading}
                onClick={() => onRemoveUser(userName)}
                style={{
                  padding: "2px 8px",
                  background: removeBusy ? catalogColors.disabled : catalogColors.error,
                  color: "#fff",
                  border: "none",
                  borderRadius: "4px",
                  cursor: removeBusy || loading ? "not-allowed" : "pointer",
                  font: "inherit",
                }}
              >
                {DEV_MSG.ROLES_REMOVE_USER}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function RoleGroupSection({
  group,
  roles,
  expanded,
  onToggle,
  onOpenRole,
  onCopyRole,
  onDeleteRole,
  copyBusy,
  deleteBusy,
}: {
  group: RoleBrowseGroupKey;
  roles: RoleBrowseEntry[];
  expanded: boolean;
  onToggle: () => void;
  onOpenRole: (role: RoleBrowseEntry) => void;
  onCopyRole: (role: RoleBrowseEntry) => void;
  onDeleteRole: (role: RoleBrowseEntry) => void;
  copyBusy: boolean;
  deleteBusy: boolean;
}): React.ReactElement {
  const label = groupLabel(group);
  return (
    <section
      data-testid={`developer-roles-group-${group}`}
      style={{ marginBottom: "16px" }}
    >
      <button
        type="button"
        data-testid={`developer-roles-group-toggle-${group}`}
        aria-expanded={expanded}
        onClick={onToggle}
        style={groupHeaderStyle}
      >
        <span aria-hidden="true">{expanded ? "▾" : "▸"}</span>
        <span>
          {label} ({roles.length})
        </span>
      </button>
      {expanded ? (
        roles.length === 0 ? (
          <CatalogStatus testId={`developer-roles-group-empty-${group}`}>
            {DEV_MSG.ROLES_GROUP_EMPTY}
          </CatalogStatus>
        ) : (
          <div style={{ marginTop: "8px" }}>
            <SimpleCatalogTable
              tableTestId={`developer-roles-table-${group}`}
              rowTestId={`developer-roles-row-${group}`}
              columns={[
                DEV_MSG.ROLES_COL_NAME,
                DEV_MSG.ROLES_COL_DESCRIPTION,
                DEV_MSG.ROLES_COL_HOMEPAGE,
                DEV_MSG.ROLES_COL_COMMUNITIES,
                DEV_MSG.ROLES_COL_WORKFLOWS,
                DEV_MSG.ROLES_COL_ACTIONS,
              ]}
              rows={roles.map((r, index) => ({
                key: r.name || `role-${group}-${index}`,
                dataAttrs: { "data-role-name": r.name },
                onClick: () => onOpenRole(r),
                cells: [
                  <span key="n" style={monoCell}>
                    {r.name}
                  </span>,
                  <span
                    key="d"
                    style={mutedCell}
                    data-role-description={r.name}
                  >
                    {r.description || ""}
                  </span>,
                  <span
                    key="h"
                    style={mutedCell}
                    data-role-homepage={r.name}
                  >
                    {r.homePage || ""}
                  </span>,
                  <span key="c" style={mutedCell}>
                    {joinNames(r.communities)}
                  </span>,
                  <span key="w" style={mutedCell}>
                    {joinNames(r.workflows)}
                  </span>,
                  <span key="actions" style={{ display: "flex", gap: "6px" }}>
                    <button
                      type="button"
                      data-testid="developer-roles-copy"
                      data-role-name={r.name}
                      aria-label={`${DEV_MSG.ROLES_COPY} ${r.name}`}
                      disabled={copyBusy || deleteBusy}
                      onClick={(event) => {
                        event.stopPropagation();
                        onCopyRole(r);
                      }}
                      onKeyDown={(event) => {
                        event.stopPropagation();
                      }}
                      style={{
                        padding: "4px 10px",
                        background:
                          copyBusy || deleteBusy
                            ? catalogColors.disabled
                            : catalogColors.accent,
                        color: "#fff",
                        border: "none",
                        borderRadius: "4px",
                        cursor: copyBusy || deleteBusy ? "not-allowed" : "pointer",
                        font: "inherit",
                      }}
                    >
                      {DEV_MSG.ROLES_COPY}
                    </button>
                    <button
                      type="button"
                      data-testid="developer-roles-delete"
                      data-role-name={r.name}
                      aria-label={`${DEV_MSG.ROLES_DELETE} ${r.name}`}
                      title={
                        isSystemRoleName(r.name) ? DEV_MSG.ROLES_DELETE_SYSTEM : undefined
                      }
                      disabled={deleteBusy || copyBusy || isSystemRoleName(r.name)}
                      onClick={(event) => {
                        event.stopPropagation();
                        onDeleteRole(r);
                      }}
                      onKeyDown={(event) => {
                        event.stopPropagation();
                      }}
                      style={{
                        padding: "4px 10px",
                        background:
                          isSystemRoleName(r.name) || copyBusy
                            ? catalogColors.disabled
                            : catalogColors.error,
                        color: "#fff",
                        border: "none",
                        borderRadius: "4px",
                        cursor:
                          deleteBusy || copyBusy || isSystemRoleName(r.name)
                            ? "not-allowed"
                            : "pointer",
                        font: "inherit",
                      }}
                    >
                      {DEV_MSG.ROLES_DELETE}
                    </button>
                  </span>,
                ],
              }))}
            />
          </div>
        )
      ) : null}
    </section>
  );
}

/**
 * SE-03 Roles catalog grouped by community / workflow / unassigned.
 * Admins create one role (name + description) via PUT ?create=true, copy one
 * role onto a new name (create, then description, home page, and one addUser
 * per member), edit one existing role's description via PUT ?update=true, set
 * or clear one role's home page via PUT ?homePage=true, add one existing user
 * via PUT ?addUser=true, remove one member via PUT ?removeUser=true after
 * confirm, and delete one non-system role via DELETE after confirm.
 * Opening a role GETs its stored users. An empty user list is an empty state.
 * HTTP 403 and 404 do not show members. The added user appears only after a
 * successful save. A removed user leaves the list only after a successful save.
 * HTTP 400, 403, and 409 leave the previous list, including a 409 that would
 * strand the user. Description and home-page saves do not send users.
 * A copied role appears in the catalog only after every copy step succeeds.
 * A failed create does not add a row. A later copy step that fails stays an
 * error and does not claim the copy finished.
 */
export function RolesPanel(): React.ReactElement {
  const [catalog, setCatalog] = useState<RoleBrowseEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** null = show all three Workbench folders (client-side). */
  const [filter, setFilter] = useState<RoleBrowseGroupKey | null>(null);
  /** Client-side text filter (#5995). Never triggers a fetch; never mutates. */
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Set<RoleBrowseGroupKey>>(
    () => new Set(ROLE_BROWSE_GROUPS),
  );
  const [creating, setCreating] = useState(false);
  /** Visible wizard step while creating (identity first, #7720). */
  const [createStep, setCreateStep] = useState(0);
  const [draftName, setDraftName] = useState("");
  const [draftDescription, setDraftDescription] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [createNotice, setCreateNotice] = useState<string | null>(null);
  const [createBusy, setCreateBusy] = useState(false);
  const [editName, setEditName] = useState<string | null>(null);
  const [editDescription, setEditDescription] = useState("");
  const [editHomePage, setEditHomePage] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [editNotice, setEditNotice] = useState<string | null>(null);
  const [editBusy, setEditBusy] = useState(false);
  const [homeError, setHomeError] = useState<string | null>(null);
  const [homeNotice, setHomeNotice] = useState<string | null>(null);
  const [homeBusy, setHomeBusy] = useState(false);
  const [draftUser, setDraftUser] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [addNotice, setAddNotice] = useState<string | null>(null);
  const [addBusy, setAddBusy] = useState(false);
  const [pendingRemove, setPendingRemove] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [removeNotice, setRemoveNotice] = useState<string | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteNotice, setDeleteNotice] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [copySourceName, setCopySourceName] = useState<string | null>(null);
  /** Stored role from GET. Null until that read succeeds. */
  const [copyRead, setCopyRead] = useState<RoleRead | null>(null);
  const [copyName, setCopyName] = useState("");
  const [copyUsersLoading, setCopyUsersLoading] = useState(false);
  const [copyUsersError, setCopyUsersError] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [copyNotice, setCopyNotice] = useState<string | null>(null);
  const [copyBusy, setCopyBusy] = useState(false);
  /** null until GET succeeds. [] is a real empty role; errors stay null. */
  const [memberUsers, setMemberUsers] = useState<string[] | null>(null);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [membersLoading, setMembersLoading] = useState(false);
  const mountedRef = useRef(true);
  const createInflight = useRef(false);
  const editInflight = useRef(false);
  const homeInflight = useRef(false);
  const addInflight = useRef(false);
  const removeInflight = useRef(false);
  const deleteInflight = useRef(false);
  const copyInflight = useRef(false);
  const membersGen = useRef(0);
  const copyUsersGen = useRef(0);
  const editNameRef = useRef<string | null>(null);
  const copySourceRef = useRef<string | null>(null);
  /** Role name whose edit form just closed; drives #6905 focus return. */
  const lastEditNameRef = useRef<string | null>(null);
  /** Armed row-focus return, satisfied once the row is in the DOM. */
  const focusReturnNameRef = useRef<string | null>(null);
  const prevEditOpenRef = useRef(false);

  function findRoleRow(name: string): HTMLElement | null {
    const row = Array.from(document.querySelectorAll("[data-role-name]")).find(
      (el) => el.getAttribute("data-role-name") === name,
    );
    return row instanceof HTMLElement ? row : null;
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      membersGen.current += 1;
    };
  }, []);

  const editOpen = editName != null;
  // #6905: when the edit form closes (Escape, Cancel, or save), return focus
  // to the catalog row that opened it so keyboard and screen-reader users keep
  // their place (mirrors #6733). A save reloads the catalog (setCatalog(null)
  // unmounts the row), so the return stays armed until the row is back in the
  // DOM. Layout effect so focus lands before paint.
  useLayoutEffect(() => {
    if (editOpen) {
      lastEditNameRef.current = editName;
      focusReturnNameRef.current = null;
    } else if (prevEditOpenRef.current) {
      focusReturnNameRef.current = lastEditNameRef.current;
    }
    prevEditOpenRef.current = editOpen;
    const name = focusReturnNameRef.current;
    // Only take focus when it was lost to <body> (form unmount); never steal
    // focus the user has since moved elsewhere while the reload settles.
    if (!editOpen && name != null && document.activeElement === document.body) {
      const row = findRoleRow(name);
      if (row != null && document.contains(row)) {
        focusReturnNameRef.current = null;
        row.focus();
      }
    }
  }, [editOpen, editName, catalog]);

  function clearMembers() {
    membersGen.current += 1;
    setMemberUsers(null);
    setMembersError(null);
    setMembersLoading(false);
  }

  function requestMembers(name: string) {
    const requested = name.trim();
    const gen = ++membersGen.current;
    setMemberUsers(null);
    setMembersError(null);
    setMembersLoading(true);
    void loadRole(requested)
      .then((read) => {
        if (!mountedRef.current || gen !== membersGen.current) return;
        const openName = editNameRef.current;
        if (openName == null || !sameRoleName(openName, requested)) return;
        if (!sameRoleName(read.name, requested)) {
          setMembersLoading(false);
          setMemberUsers(null);
          setMembersError(DEV_MSG.ROLES_MEMBERS_ERROR);
          return;
        }
        setMemberUsers(read.users);
        setMembersError(null);
        setMembersLoading(false);
      })
      .catch((err: unknown) => {
        if (!mountedRef.current || gen !== membersGen.current) return;
        setMembersLoading(false);
        setMemberUsers(null);
        setMembersError(membersFailureMessage(err));
      });
  }

  const reload = useCallback(() => {
    if (!mountedRef.current) {
      return Promise.resolve();
    }
    setCatalog(null);
    setError(null);
    // Pass chip filter to GET ?group= so server-side filter matches product-docs.
    return browseRoles(filter)
      .then((result) => {
        if (!mountedRef.current) return;
        setCatalog(result.roles);
      })
      .catch((e: unknown) => {
        if (!mountedRef.current) return;
        setError(panelErrMsg(e, DEV_MSG.ROLES_ERROR));
        setCatalog([]);
      });
  }, [filter]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const groupsToShow = useMemo(
    (): RoleBrowseGroupKey[] => (filter ? [filter] : [...ROLE_BROWSE_GROUPS]),
    [filter],
  );

  const searched = useMemo(() => {
    return (catalog ?? []).filter((r) =>
      matchesCatalogQuery([r.name, r.description, r.homePage], query),
    );
  }, [catalog, query]);

  const grouped = useMemo(() => {
    const roles = searched;
    const map = {} as Record<RoleBrowseGroupKey, RoleBrowseEntry[]>;
    for (const g of ROLE_BROWSE_GROUPS) {
      map[g] = rolesInBrowseGroup(roles, g);
    }
    return map;
  }, [searched]);

  function toggleGroup(group: RoleBrowseGroupKey) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });
  }

  function closeCopyDraft() {
    copyUsersGen.current += 1;
    copySourceRef.current = null;
    setCopySourceName(null);
    setCopyRead(null);
    setCopyName("");
    setCopyUsersLoading(false);
    setCopyUsersError(null);
    setCopyError(null);
  }

  function requestCopyUsers(name: string) {
    const requested = name.trim();
    const gen = ++copyUsersGen.current;
    setCopyRead(null);
    setCopyUsersError(null);
    setCopyUsersLoading(true);
    void loadRole(requested)
      .then((read) => {
        if (!mountedRef.current || gen !== copyUsersGen.current) return;
        const openName = copySourceRef.current;
        if (openName == null || !sameRoleName(openName, requested)) return;
        if (!sameRoleName(read.name, requested)) {
          setCopyUsersLoading(false);
          setCopyRead(null);
          setCopyUsersError(DEV_MSG.ROLES_COPY_USERS_ERROR);
          return;
        }
        setCopyRead(read);
        setCopyUsersError(null);
        setCopyUsersLoading(false);
      })
      .catch((err: unknown) => {
        if (!mountedRef.current || gen !== copyUsersGen.current) return;
        setCopyUsersLoading(false);
        setCopyRead(null);
        setCopyUsersError(membersFailureMessage(err));
      });
  }

  function openDelete(role: RoleBrowseEntry) {
    if (
      createBusy ||
      editBusy ||
      homeBusy ||
      addBusy ||
      removeBusy ||
      deleteBusy ||
      copyBusy ||
      !role.name
    ) {
      return;
    }
    if (isSystemRoleName(role.name)) return;
    setDeleteError(null);
    setDeleteNotice(null);
    setPendingDelete(role.name);
  }

  function cancelDelete() {
    if (deleteBusy) return;
    setPendingDelete(null);
  }

  async function handleDelete(): Promise<void> {
    if (!pendingDelete || deleteInflight.current || isSystemRoleName(pendingDelete)) {
      return;
    }
    const name = pendingDelete.trim();
    deleteInflight.current = true;
    setDeleteBusy(true);
    setDeleteError(null);
    setDeleteNotice(null);
    try {
      await deleteRole(name);
      if (!mountedRef.current) return;
      setPendingDelete(null);
      if (editName === name) {
        editNameRef.current = null;
        clearMembers();
        setEditName(null);
        setEditDescription("");
        setEditHomePage("");
        setEditError(null);
        setHomeError(null);
      }
      setDeleteNotice(DEV_MSG.ROLES_DELETED);
      await reload();
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      setPendingDelete(null);
      setDeleteError(deleteFailureMessage(err));
    } finally {
      deleteInflight.current = false;
      if (mountedRef.current) {
        setDeleteBusy(false);
      }
    }
  }

  function openCreate() {
    if (editBusy || homeBusy || addBusy || removeBusy || deleteBusy || copyBusy) return;
    closeCopyDraft();
    editNameRef.current = null;
    clearMembers();
    setEditName(null);
    setEditError(null);
    setHomeError(null);
    setAddError(null);
    setAddNotice(null);
    setRemoveError(null);
    setRemoveNotice(null);
    setPendingRemove(null);
    setDraftUser("");
    setEditDescription("");
    setEditHomePage("");
    setCreating(true);
    setCreateStep(0);
    setCreateError(null);
    setCreateNotice(null);
    setEditNotice(null);
    setDraftName("");
    setDraftDescription("");
  }

  function cancelCreate() {
    if (createBusy) return;
    setCreating(false);
    setCreateStep(0);
    setCreateError(null);
    setDraftName("");
    setDraftDescription("");
  }

  function openCopy(role: RoleBrowseEntry) {
    if (
      createBusy ||
      editBusy ||
      homeBusy ||
      addBusy ||
      removeBusy ||
      deleteBusy ||
      copyBusy ||
      !role.name
    ) {
      return;
    }
    setCreating(false);
    setCreateError(null);
    setCreateNotice(null);
    editNameRef.current = null;
    clearMembers();
    setEditName(null);
    setEditError(null);
    setHomeError(null);
    setAddError(null);
    setAddNotice(null);
    setRemoveError(null);
    setRemoveNotice(null);
    setPendingRemove(null);
    setDraftUser("");
    setEditDescription("");
    setEditHomePage("");
    setEditNotice(null);
    setHomeNotice(null);
    setCopyNotice(null);
    copySourceRef.current = role.name;
    setCopySourceName(role.name);
    setCopyName("");
    setCopyError(null);
    requestCopyUsers(role.name);
  }

  function cancelCopy() {
    if (copyBusy) return;
    closeCopyDraft();
  }

  async function handleCopy(): Promise<void> {
    if (
      !copySourceName ||
      !copyRead ||
      copyUsersLoading ||
      copyUsersError ||
      copyInflight.current
    ) {
      return;
    }
    const name = copyName.trim();
    if (!isRoleCreateReady(name)) return;
    const duplicate = (catalog ?? []).some((role) => sameRoleName(role.name, name));
    if (duplicate) {
      setCopyError(DEV_MSG.ROLES_COPY_DUPLICATE);
      setCopyNotice(null);
      return;
    }
    copyInflight.current = true;
    setCopyBusy(true);
    setCopyError(null);
    setCopyNotice(null);
    try {
      await copyOneRole(
        {
          description: copyRead.description,
          homePage: copyRead.homePage,
          users: copyRead.users,
        },
        name,
      );
      if (!mountedRef.current) return;
      closeCopyDraft();
      setCopyNotice(DEV_MSG.ROLES_COPIED);
      if (filter !== null) {
        setFilter(null);
      } else {
        await reload();
      }
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      const partial = err instanceof RoleCopyFailure && err.partial;
      const cause = err instanceof RoleCopyFailure ? err.cause : err;
      setCopyNotice(null);
      setCopyError(copyFailureMessage(cause, partial));
    } finally {
      copyInflight.current = false;
      if (mountedRef.current) {
        setCopyBusy(false);
      }
    }
  }

  function openEdit(role: RoleBrowseEntry) {
    if (
      createBusy ||
      editBusy ||
      homeBusy ||
      addBusy ||
      removeBusy ||
      deleteBusy ||
      copyBusy ||
      !role.name
    ) {
      return;
    }
    closeCopyDraft();
    setCreating(false);
    setCreateError(null);
    setCreateNotice(null);
    setEditError(null);
    setHomeError(null);
    setAddError(null);
    setAddNotice(null);
    setRemoveError(null);
    setRemoveNotice(null);
    setPendingRemove(null);
    setDraftUser("");
    setEditNotice(null);
    setHomeNotice(null);
    editNameRef.current = role.name;
    if (editName !== role.name) {
      setEditDescription(role.description ?? "");
      setEditHomePage(role.homePage ?? "");
      setEditName(role.name);
    }
    requestMembers(role.name);
  }

  function cancelEdit() {
    if (editBusy || homeBusy || addBusy || removeBusy) return;
    editNameRef.current = null;
    clearMembers();
    setEditName(null);
    setEditError(null);
    setHomeError(null);
    setAddError(null);
    setAddNotice(null);
    setRemoveError(null);
    setRemoveNotice(null);
    setPendingRemove(null);
    setDraftUser("");
    setEditDescription("");
    setEditHomePage("");
  }

  // #6905: Escape cancels the edit form without writing, reusing the existing
  // cancelEdit guards (busy/inflight stay, drafts cleared, stored values kept).
  function handleEditFormKeyDown(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.key === "Escape") {
      cancelEdit();
    }
  }

  async function handleCreate(): Promise<void> {
    if (!isRoleCreateReady(draftName) || createInflight.current) {
      return;
    }
    createInflight.current = true;
    setCreateBusy(true);
    setCreateError(null);
    setCreateNotice(null);
    const name = draftName.trim();
    const description = draftDescription.trim();
    try {
      await createRole({
        name,
        description: description || undefined,
      });
      if (!mountedRef.current) return;
      setCreating(false);
      setCreateStep(0);
      setDraftName("");
      setDraftDescription("");
      setCreateNotice(DEV_MSG.ROLES_CREATED);
      // Show every group so a workflow-assigned new role is visible after reload.
      if (filter !== null) {
        setFilter(null);
      } else {
        await reload();
      }
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      setCreateError(createFailureMessage(err));
    } finally {
      createInflight.current = false;
      if (mountedRef.current) {
        setCreateBusy(false);
      }
    }
  }

  async function handleEdit(): Promise<void> {
    if (
      !editName ||
      editInflight.current ||
      homeInflight.current ||
      addInflight.current ||
      removeInflight.current
    ) {
      return;
    }
    editInflight.current = true;
    setEditBusy(true);
    setEditError(null);
    setEditNotice(null);
    const name = editName.trim();
    const description = editDescription.trim();
    try {
      await updateRoleDescription({ name, description });
      if (!mountedRef.current) return;
      editNameRef.current = null;
      clearMembers();
      setEditName(null);
      setEditDescription("");
      setEditHomePage("");
      setEditNotice(DEV_MSG.ROLES_EDIT_SAVED);
      await reload();
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      setEditError(editFailureMessage(err));
    } finally {
      editInflight.current = false;
      if (mountedRef.current) {
        setEditBusy(false);
      }
    }
  }

  async function handleHomePage(): Promise<void> {
    if (
      !editName ||
      homeInflight.current ||
      editInflight.current ||
      addInflight.current ||
      removeInflight.current
    ) {
      return;
    }
    homeInflight.current = true;
    setHomeBusy(true);
    setHomeError(null);
    setHomeNotice(null);
    const name = editName.trim();
    const homePage = editHomePage.trim();
    try {
      await updateRoleHomePage({ name, homePage });
      if (!mountedRef.current) return;
      editNameRef.current = null;
      clearMembers();
      setEditName(null);
      setEditDescription("");
      setEditHomePage("");
      setHomeNotice(DEV_MSG.ROLES_HOME_SAVED);
      await reload();
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      setHomeError(homePageFailureMessage(err));
    } finally {
      homeInflight.current = false;
      if (mountedRef.current) {
        setHomeBusy(false);
      }
    }
  }

  async function handleAddUser(): Promise<void> {
    const userName = draftUser.trim();
    if (
      !editName ||
      !userName ||
      addInflight.current ||
      editInflight.current ||
      homeInflight.current ||
      removeInflight.current
    ) {
      return;
    }
    addInflight.current = true;
    setAddBusy(true);
    setAddError(null);
    setAddNotice(null);
    const name = editName.trim();
    const previousUsers = memberUsers;
    try {
      const saved = await addRoleUser({ name, userName });
      if (!mountedRef.current) return;
      if (!sameRoleName(saved.name, name)) {
        setAddError(DEV_MSG.ROLES_ADD_USER_ERROR);
        return;
      }
      setMemberUsers(saved.users);
      setMembersError(null);
      setMembersLoading(false);
      setDraftUser("");
      setAddNotice(DEV_MSG.ROLES_ADD_USER_SAVED);
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      setMemberUsers(previousUsers);
      setAddError(addUserFailureMessage(err));
    } finally {
      addInflight.current = false;
      if (mountedRef.current) {
        setAddBusy(false);
      }
    }
  }

  function openRemoveUser(userName: string): void {
    const name = userName.trim();
    if (!name || editBusy || homeBusy || addBusy || removeBusy || membersLoading || pendingRemove != null) {
      return;
    }
    setRemoveError(null);
    setRemoveNotice(null);
    setPendingRemove(name);
  }

  function cancelRemoveUser(): void {
    if (removeBusy) return;
    setPendingRemove(null);
  }

  async function handleRemoveUser(): Promise<void> {
    const userName = pendingRemove?.trim() ?? "";
    if (
      !editName ||
      !userName ||
      removeInflight.current ||
      addInflight.current ||
      editInflight.current ||
      homeInflight.current
    ) {
      return;
    }
    removeInflight.current = true;
    setRemoveBusy(true);
    setRemoveError(null);
    setRemoveNotice(null);
    const name = editName.trim();
    const previousUsers = memberUsers;
    try {
      const saved = await removeRoleUser({ name, userName });
      if (!mountedRef.current) return;
      const stillThere = saved.users.some(
        (member) => member.trim().toLowerCase() === userName.toLowerCase(),
      );
      if (!sameRoleName(saved.name, name) || stillThere) {
        setMemberUsers(previousUsers);
        setPendingRemove(null);
        setRemoveError(DEV_MSG.ROLES_REMOVE_USER_ERROR);
        return;
      }
      setMemberUsers(saved.users);
      setMembersError(null);
      setMembersLoading(false);
      setPendingRemove(null);
      setRemoveNotice(DEV_MSG.ROLES_REMOVE_USER_SAVED);
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      setMemberUsers(previousUsers);
      setPendingRemove(null);
      setRemoveError(removeUserFailureMessage(err));
      setRemoveNotice(null);
    } finally {
      removeInflight.current = false;
      if (mountedRef.current) {
        setRemoveBusy(false);
      }
    }
  }

  const canCreate = !createBusy && isRoleCreateReady(draftName);
  /** Step-0 (identity) may advance once the draft name is create-ready. */
  const canAdvanceCreate = !createBusy && isRoleCreateReady(draftName);
  const canCopy =
    !copyBusy &&
    !copyUsersLoading &&
    copyUsersError == null &&
    copyRead != null &&
    copySourceName != null &&
    isRoleCreateReady(copyName);
  const detailLocked = editBusy || homeBusy || addBusy || removeBusy;
  const canSaveDescription = !detailLocked && editName != null && editName.trim().length > 0;
  const canSaveHomePage = canSaveDescription;
  const canAddUser =
    canSaveDescription && !membersLoading && draftUser.trim().length > 0;

  if (error) {
    return (
      <CatalogStatus testId="developer-roles-error" error>
        {error}
      </CatalogStatus>
    );
  }
  if (catalog == null) {
    return (
      <CatalogStatus testId="developer-roles-loading">
        {DEV_MSG.ROLES_LOADING}
      </CatalogStatus>
    );
  }

  return (
    <div data-testid="developer-roles-panel">
      <CatalogHint>{DEV_MSG.ROLES_HINT}</CatalogHint>
      {createNotice ? (
        <div data-testid="developer-roles-create-notice" style={{ color: "#276749", marginBottom: "12px" }}>
          {createNotice}
        </div>
      ) : null}
      {editNotice ? (
        <div role="status" data-testid="developer-roles-edit-notice" style={{ color: "#276749", marginBottom: "12px" }}>
          {editNotice}
        </div>
      ) : null}
      {homeNotice ? (
        <div role="status" data-testid="developer-roles-homepage-notice" style={{ color: "#276749", marginBottom: "12px" }}>
          {homeNotice}
        </div>
      ) : null}
      {deleteNotice ? (
        <div data-testid="developer-roles-delete-notice" style={{ color: "#276749", marginBottom: "12px" }}>
          {deleteNotice}
        </div>
      ) : null}
      {copyNotice ? (
        <div data-testid="developer-roles-copy-notice" style={{ color: "#276749", marginBottom: "12px" }}>
          {copyNotice}
        </div>
      ) : null}
      {deleteError ? (
        <div role="alert" data-testid="developer-roles-delete-error" style={errorAlert}>
          {deleteError}
        </div>
      ) : null}
      {editName ? (
        <form
          data-testid="developer-roles-edit-form"
          onSubmit={(event) => {
            event.preventDefault();
            void handleEdit();
          }}
          style={{
            marginBottom: "16px",
            padding: "12px",
            border: `1px solid ${catalogColors.softBorder}`,
            borderRadius: "4px",
          }}
        >
          {editError ? (
            <div role="alert" data-testid="developer-roles-edit-error" style={errorAlert}>
              {editError}
            </div>
          ) : null}
          {homeError ? (
            <div role="alert" data-testid="developer-roles-homepage-error" style={errorAlert}>
              {homeError}
            </div>
          ) : null}
          <h2 style={{ margin: "0 0 12px" }} data-testid="developer-roles-edit-title">
            {DEV_MSG.ROLES_EDIT_TITLE}
          </h2>
          <p style={{ color: catalogColors.muted, margin: "0 0 12px", fontSize: "0.9rem" }}>
            {DEV_MSG.ROLES_EDIT_HINT}
          </p>
          <div style={fieldStyle}>
            <label htmlFor="developer-roles-edit-name">{DEV_MSG.ROLES_EDIT_NAME}</label>
            <input
              id="developer-roles-edit-name"
              data-testid="developer-roles-edit-name"
              style={{ ...inputStyle, fontFamily: "monospace" }}
              value={editName}
              readOnly
              disabled={detailLocked}
            />
          </div>
          <div style={fieldStyle}>
            <label htmlFor="developer-roles-edit-description">
              {DEV_MSG.ROLES_EDIT_DESCRIPTION}
            </label>
            <input
              id="developer-roles-edit-description"
              data-testid="developer-roles-edit-description"
              style={inputStyle}
              value={editDescription}
              disabled={detailLocked}
              autoFocus
              onChange={(event) => setEditDescription(event.target.value)}
              onKeyDown={handleEditFormKeyDown}
            />
          </div>
          <div style={fieldStyle}>
            <label htmlFor="developer-roles-edit-homepage">
              {DEV_MSG.ROLES_HOME_LABEL}
            </label>
            <input
              id="developer-roles-edit-homepage"
              data-testid="developer-roles-edit-homepage"
              style={inputStyle}
              value={editHomePage}
              disabled={detailLocked}
              onChange={(event) => setEditHomePage(event.target.value)}
              onKeyDown={handleEditFormKeyDown}
            />
            <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
              {DEV_MSG.ROLES_HOME_HINT}
            </span>
          </div>
          <RoleMembers
            loading={membersLoading}
            error={membersError}
            users={memberUsers}
            removeBusy={removeBusy}
            onRemoveUser={openRemoveUser}
          />
          {removeError ? (
            <div role="alert" data-testid="developer-roles-remove-user-error" style={errorAlert}>
              {removeError}
            </div>
          ) : null}
          {removeNotice ? (
            <div
              data-testid="developer-roles-remove-user-notice"
              style={{ color: "#276749", marginBottom: "8px" }}
            >
              {removeNotice}
            </div>
          ) : null}
          <section
            aria-label={DEV_MSG.ROLES_ADD_USER_LABEL}
            data-testid="developer-roles-add-user"
            style={{ marginBottom: "12px" }}
          >
            {addError ? (
              <div role="alert" data-testid="developer-roles-add-user-error" style={errorAlert}>
                {addError}
              </div>
            ) : null}
            {addNotice ? (
              <div
                data-testid="developer-roles-add-user-notice"
                style={{ color: "#276749", marginBottom: "8px" }}
              >
                {addNotice}
              </div>
            ) : null}
            <div style={fieldStyle}>
              <label htmlFor="developer-roles-add-user-name">{DEV_MSG.ROLES_ADD_USER_LABEL}</label>
              <input
                id="developer-roles-add-user-name"
                data-testid="developer-roles-add-user-name"
                style={inputStyle}
                value={draftUser}
                disabled={detailLocked || membersLoading}
                onChange={(event) => setDraftUser(event.target.value)}
              />
              <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
                {DEV_MSG.ROLES_ADD_USER_HINT}
              </span>
            </div>
            <button
              type="button"
              data-testid="developer-roles-add-user-save"
              aria-label={DEV_MSG.ROLES_ADD_USER_SAVE}
              disabled={!canAddUser}
              onClick={() => {
                void handleAddUser();
              }}
              style={{
                padding: "8px 16px",
                background: canAddUser ? catalogColors.accent : catalogColors.disabled,
                color: "#fff",
                border: "none",
                borderRadius: "4px",
                cursor: canAddUser ? "pointer" : "not-allowed",
              }}
            >
              {DEV_MSG.ROLES_ADD_USER_SAVE}
            </button>
          </section>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button
              type="submit"
              data-testid="developer-roles-edit-save"
              aria-label={DEV_MSG.ROLES_EDIT_SAVE}
              disabled={!canSaveDescription || homeBusy}
              style={{
                padding: "8px 16px",
                background: canSaveDescription ? catalogColors.accent : catalogColors.disabled,
                color: "#fff",
                border: "none",
                borderRadius: "4px",
                cursor: canSaveDescription ? "pointer" : "not-allowed",
              }}
            >
              {DEV_MSG.ROLES_EDIT_SAVE}
            </button>
            <button
              type="button"
              data-testid="developer-roles-homepage-save"
              aria-label={DEV_MSG.ROLES_HOME_SAVE}
              disabled={!canSaveHomePage}
              onClick={() => {
                void handleHomePage();
              }}
              style={{
                padding: "8px 16px",
                background: canSaveHomePage ? catalogColors.accent : catalogColors.disabled,
                color: "#fff",
                border: "none",
                borderRadius: "4px",
                cursor: canSaveHomePage ? "pointer" : "not-allowed",
              }}
            >
              {DEV_MSG.ROLES_HOME_SAVE}
            </button>
            <button
              type="button"
              data-testid="developer-roles-edit-cancel"
              disabled={detailLocked}
              onClick={cancelEdit}
              style={{
                padding: "8px 16px",
                background: "transparent",
                border: `1px solid ${catalogColors.softBorder}`,
                borderRadius: "4px",
                cursor: "pointer",
              }}
            >
              {DEV_MSG.ROLES_EDIT_CANCEL}
            </button>
          </div>
        </form>
      ) : null}
      {creating ? (
        <form
          data-testid="developer-roles-create-form"
          onSubmit={(event) => {
            event.preventDefault();
            // Implicit Enter submission on the identity step advances the
            // wizard instead of creating (creation lives on the final step).
            if (createStep === 0) {
              if (canAdvanceCreate) {
                setCreateStep(1);
              }
              return;
            }
            void handleCreate();
          }}
          style={{
            marginBottom: "16px",
            padding: "12px",
            border: `1px solid ${catalogColors.softBorder}`,
            borderRadius: "4px",
          }}
        >
          <DeveloperCreateWizardShell
            testIdPrefix="developer-roles-create"
            title={DEV_MSG.ROLES_CREATE_TITLE}
            titleTestId="developer-roles-create-title"
            exitLabel={DEV_MSG.ROLES_CREATE_CANCEL}
            exitTestId="developer-roles-create-back"
            exitAriaLabel={DEV_MSG.ROLES_CREATE_CANCEL}
            onExit={cancelCreate}
            steps={ROLES_CREATE_STEPS}
            stepIndex={createStep}
            onStepChange={setCreateStep}
            canAdvance={canAdvanceCreate}
            busy={createBusy}
            alerts={
              createError ? (
                <div role="alert" data-testid="developer-roles-create-error" style={errorAlert}>
                  {createError}
                </div>
              ) : null
            }
          >
            {createStep === 0 ? (
              <div style={fieldStyle}>
                <label htmlFor="developer-roles-create-name">{DEV_MSG.ROLES_CREATE_NAME}</label>
                <input
                  id="developer-roles-create-name"
                  data-testid="developer-roles-create-name"
                  style={{ ...inputStyle, fontFamily: "monospace" }}
                  value={draftName}
                  disabled={createBusy}
                  autoComplete="off"
                  onChange={(event) => setDraftName(event.target.value)}
                />
                <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
                  {DEV_MSG.ROLES_CREATE_NAME_REQUIRED}
                </span>
              </div>
            ) : (
              <>
                <div style={fieldStyle}>
                  <label htmlFor="developer-roles-create-description">
                    {DEV_MSG.ROLES_CREATE_DESCRIPTION}
                  </label>
                  <input
                    id="developer-roles-create-description"
                    data-testid="developer-roles-create-description"
                    style={inputStyle}
                    value={draftDescription}
                    disabled={createBusy}
                    onChange={(event) => setDraftDescription(event.target.value)}
                  />
                </div>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  <button
                    type="submit"
                    data-testid="developer-roles-create-save"
                    aria-label={DEV_MSG.ROLES_CREATE_SAVE}
                    disabled={!canCreate}
                    style={{
                      padding: "8px 16px",
                      background: canCreate ? catalogColors.accent : catalogColors.disabled,
                      color: "#fff",
                      border: "none",
                      borderRadius: "4px",
                      cursor: canCreate ? "pointer" : "not-allowed",
                    }}
                  >
                    {DEV_MSG.ROLES_CREATE_SAVE}
                  </button>
                  <button
                    type="button"
                    data-testid="developer-roles-create-cancel"
                    disabled={createBusy}
                    onClick={cancelCreate}
                    style={{
                      padding: "8px 16px",
                      background: "transparent",
                      border: `1px solid ${catalogColors.softBorder}`,
                      borderRadius: "4px",
                      cursor: "pointer",
                    }}
                  >
                    {DEV_MSG.ROLES_CREATE_CANCEL}
                  </button>
                </div>
              </>
            )}
          </DeveloperCreateWizardShell>
        </form>
      ) : editName || copySourceName ? null : (
        <div style={{ marginBottom: "16px" }}>
          <button
            type="button"
            data-testid="developer-roles-create"
            onClick={openCreate}
            style={{
              padding: "8px 16px",
              background: catalogColors.accent,
              color: "#fff",
              border: "none",
              borderRadius: "4px",
              cursor: "pointer",
            }}
          >
            {DEV_MSG.ROLES_CREATE}
          </button>
        </div>
      )}
      {!creating && !editName && copySourceName ? (
        <form
          data-testid="developer-roles-copy-form"
          onSubmit={(event) => {
            event.preventDefault();
            void handleCopy();
          }}
          style={{
            marginBottom: "16px",
            padding: "12px",
            border: `1px solid ${catalogColors.softBorder}`,
            borderRadius: "4px",
          }}
        >
          {copyError ? (
            <div role="alert" data-testid="developer-roles-copy-error" style={errorAlert}>
              {copyError}
            </div>
          ) : null}
          <h2 style={{ margin: "0 0 12px" }} data-testid="developer-roles-copy-title">
            {DEV_MSG.ROLES_COPY_TITLE}
          </h2>
          <p style={{ color: catalogColors.muted, margin: "0 0 12px", fontSize: "0.9rem" }}>
            {DEV_MSG.ROLES_COPY_HINT}
          </p>
          <div style={fieldStyle}>
            <label htmlFor="developer-roles-copy-source">{DEV_MSG.ROLES_COPY_SOURCE}</label>
            <input
              id="developer-roles-copy-source"
              data-testid="developer-roles-copy-source"
              style={{ ...inputStyle, fontFamily: "monospace" }}
              value={copySourceName}
              readOnly
              disabled={copyBusy}
            />
          </div>
          <div style={fieldStyle}>
            <label htmlFor="developer-roles-copy-name">{DEV_MSG.ROLES_COPY_NAME}</label>
            <input
              id="developer-roles-copy-name"
              data-testid="developer-roles-copy-name"
              style={{ ...inputStyle, fontFamily: "monospace" }}
              value={copyName}
              disabled={copyBusy}
              autoComplete="off"
              onChange={(event) => setCopyName(event.target.value)}
            />
            <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
              {DEV_MSG.ROLES_COPY_NAME_REQUIRED}
            </span>
          </div>
          <div style={fieldStyle}>
            <span>{DEV_MSG.ROLES_COPY_DESCRIPTION}</span>
            <span data-testid="developer-roles-copy-description">
              {copyRead?.description ?? ""}
            </span>
          </div>
          <div style={fieldStyle}>
            <span>{DEV_MSG.ROLES_COPY_HOME}</span>
            <span data-testid="developer-roles-copy-homepage">{copyRead?.homePage ?? ""}</span>
          </div>
          <div style={fieldStyle}>
            <span>{DEV_MSG.ROLES_COPY_USERS}</span>
            {copyUsersLoading ? (
              <CatalogStatus testId="developer-roles-copy-users-loading">
                {DEV_MSG.ROLES_COPY_USERS_LOADING}
              </CatalogStatus>
            ) : null}
            {copyUsersError ? (
              <div role="alert" data-testid="developer-roles-copy-users-error" style={errorAlert}>
                {copyUsersError}
              </div>
            ) : null}
            {!copyUsersLoading && !copyUsersError && copyRead && copyRead.users.length === 0 ? (
              <CatalogStatus testId="developer-roles-copy-users-empty">
                {DEV_MSG.ROLES_COPY_USERS_EMPTY}
              </CatalogStatus>
            ) : null}
            {!copyUsersLoading && !copyUsersError && copyRead && copyRead.users.length > 0 ? (
              <ul
                data-testid="developer-roles-copy-users"
                style={{ margin: "0", paddingLeft: "1.25rem" }}
              >
                {copyRead.users.map((userName) => (
                  <li
                    key={userName}
                    data-testid="developer-roles-copy-user"
                    data-user-name={userName}
                    style={monoCell}
                  >
                    {userName}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button
              type="submit"
              data-testid="developer-roles-copy-save"
              aria-label={DEV_MSG.ROLES_COPY_SAVE}
              disabled={!canCopy}
              style={{
                padding: "8px 16px",
                background: canCopy ? catalogColors.accent : catalogColors.disabled,
                color: "#fff",
                border: "none",
                borderRadius: "4px",
                cursor: canCopy ? "pointer" : "not-allowed",
              }}
            >
              {DEV_MSG.ROLES_COPY_SAVE}
            </button>
            <button
              type="button"
              data-testid="developer-roles-copy-cancel"
              disabled={copyBusy}
              onClick={cancelCopy}
              style={{
                padding: "8px 16px",
                background: "transparent",
                border: `1px solid ${catalogColors.softBorder}`,
                borderRadius: "4px",
                cursor: "pointer",
              }}
            >
              {DEV_MSG.ROLES_COPY_CANCEL}
            </button>
          </div>
        </form>
      ) : null}
      <div
        role="group"
        aria-label={DEV_MSG.ROLES_FILTER_LABEL}
        data-testid="developer-roles-filters"
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "8px",
          marginBottom: "16px",
        }}
      >
        <button
          type="button"
          data-testid="developer-roles-filter-all"
          aria-pressed={filter == null}
          onClick={() => setFilter(null)}
          style={filterChipStyle(filter == null)}
        >
          {DEV_MSG.ROLES_FILTER_ALL}
        </button>
        {ROLE_BROWSE_GROUPS.map((g) => (
          <button
            key={g}
            type="button"
            data-testid={`developer-roles-filter-${g}`}
            aria-pressed={filter === g}
            onClick={() => setFilter(g)}
            style={filterChipStyle(filter === g)}
          >
            {groupLabel(g)}
          </button>
        ))}
      </div>

      {catalog.length === 0 ? (
        <>
          <CatalogStatus testId="developer-roles-empty">
            {DEV_MSG.ROLES_EMPTY}
          </CatalogStatus>
          <div data-testid="developer-roles-empty-hint">{DEV_MSG.ROLES_EMPTY_HINT}</div>
          {!creating ? (
            <button
              type="button"
              data-testid="developer-roles-empty-new"
              onClick={openCreate}
              style={{
                padding: "8px 16px",
                background: catalogColors.accent,
                color: "#fff",
                border: "none",
                borderRadius: "4px",
                cursor: "pointer",
                marginTop: "8px",
              }}
            >
              {DEV_MSG.ROLES_CREATE}
            </button>
          ) : null}
        </>
      ) : (
        <>
          <CatalogSearchFilter
            testId="developer-roles-search"
            query={query}
            onQueryChange={setQuery}
          />
          {searched.length === 0 ? (
            <CatalogStatus testId="developer-roles-search-empty">
              {DEV_MSG.ROLES_SEARCH_EMPTY}
            </CatalogStatus>
          ) : (
        <div data-testid="developer-roles-groups">
          {groupsToShow.map((g) => (
            <RoleGroupSection
              key={g}
              group={g}
              roles={grouped[g]}
              expanded={expanded.has(g)}
              onToggle={() => toggleGroup(g)}
              onOpenRole={openEdit}
              onCopyRole={openCopy}
              onDeleteRole={openDelete}
              copyBusy={copyBusy}
              deleteBusy={deleteBusy}
            />
          ))}
        </div>
          )}
        </>
      )}
      <CatalogConfirmDialog
        open={pendingDelete != null}
        busy={deleteBusy}
        message={
          pendingDelete
            ? `${DEV_MSG.ROLES_DELETE_CONFIRM} ${pendingDelete}`
            : ""
        }
        onCancel={cancelDelete}
        onConfirm={() => void handleDelete()}
      />
      <CatalogConfirmDialog
        open={pendingRemove != null}
        busy={removeBusy}
        message={
          pendingRemove
            ? `${DEV_MSG.ROLES_REMOVE_USER_CONFIRM} ${pendingRemove}`
            : ""
        }
        onCancel={cancelRemoveUser}
        onConfirm={() => void handleRemoveUser()}
      />
    </div>
  );
}
