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
 * Folder security panel (US4 / T060). The server-driven surface that
 * lets an Admin user view + edit the {@code PSFolderPermission}
 * ACL on a folder; non-Admin users see the same panel read-only.
 *
 * <p>Components:</p>
 * <ul>
 *   <li>Loading state: shows the i18n {@code SECURITY_LOADING} key.</li>
 *   <li>Error state: surfaces the i18n {@code SECURITY_LOAD_ERROR} key with a retry button.</li>
 *   <li>Permission panel: renders the four principal lists
 *       ({@code adminPrincipals}, {@code writePrincipals},
 *       {@code readPrincipals}, {@code viewPrincipals}) with
 *       add / remove controls per row. Controls are disabled when
 *       {@link canEditSecurityPanel} returns false (FR-016).</li>
 *   <li>Self-lockout warning (FR-015): before invoking
 *       {@link FolderSecurityPanelProps.onSave}, the panel confirms with
 *       the host (or its own in-app lockout dialog when no host callback
 *       is supplied, #8764) and aborts the save on cancel.</li>
 *   <li>Read-only banner: shown when the user lacks ADMIN rights.</li>
 * </ul>
 *
 * <p>Server endpoints used (per the existing sitemanage path API):</p>
 * <ul>
 *   <li>{@code GET /Rhythmyx/rest/pathmanagement/path/folderproperties/{id}}</li>
 *   <li>{@code POST /Rhythmyx/rest/pathmanagement/path/saveFolderProperties}</li>
 * </ul>
 *
 * <p>This component is presentation-only: the host is responsible for
 * fetching the {@link PSFolderProperties}, calling save, surfacing
 * errors, and dispatching the lockout confirm dialog. The shared
 * helpers under {@link aclLockout} are pure functions and are
 * individually testable.</p>
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import { formatApiError } from "../api/client";
import {
  searchPrincipalDirectory,
  type PrincipalLookup,
} from "../api/contentExplorer/principalDirectoryApi";
import {
  folderProperties,
  saveFolderProperties,
} from "../api/contentExplorer/pathApi";
import type {
  PSFolderPermission,
  PSFolderProperties,
  PSPrincipal,
} from "../api/contentExplorer/types";
import { message } from "../i18n/message";
import { ExplorerConfirmDialog } from "./ExplorerConfirmDialog";
import { EXPLORER_MSG } from "./messages";
import {
  canEditSecurityPanel,
  canViewSecurityPanel,
  detectSelfLockout,
  type PrincipalListKey,
} from "./aclLockout";

export interface FolderSecurityPanelProps {
  /** The id of the folder whose permission to view / edit. */
  folderId: string;
  /** Identities the current user holds (USER name + ROLE names). */
  currentUserIdentities: ReadonlyArray<string>;
  /**
   * Optional initial properties (e.g. from parent prefetch). When
   * omitted the panel fetches via {@link folderProperties} on mount.
   */
  initial?: PSFolderProperties;
  /**
   * Override the load + save transport. Tests pass a stub; the
   * default uses the sitemanage path API.
   */
  load?: (folderId: string) => Promise<PSFolderProperties>;
  save?: (props: PSFolderProperties) => Promise<void>;
  /**
   * Called after the panel detects a self-lockout risk; the host
   * must return a promise that resolves to {@code true} when the
   * user confirmed (continue) or {@code false} when the user
   * cancelled. When omitted, the panel renders its own in-app
   * lockout confirm dialog (#8764).
   */
  confirmLockout?: (
    level: PrincipalListKey,
    identities: ReadonlyArray<string>,
  ) => Promise<boolean>;
  /**
   * Called when a successful save completes. The host typically
   * refreshes the tree / list. Errors raised from {@link save} are
   * caught and surfaced in the panel state.
   */
  onSaved?: (props: PSFolderProperties) => void;
  /**
   * Directory autocomplete for the add-principal row (#9848). Defaults
   * to {@link searchPrincipalDirectory} (existing users/roles list REST);
   * tests inject a stub. A rejected lookup surfaces a clear error state
   * but never blocks adding the typed name as free text.
   */
  lookupPrincipals?: PrincipalLookup;
}

export type Status =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; props: PSFolderProperties; dirty: boolean };

interface PrincipalListDraft {
  level: PrincipalListKey;
  principals: PSPrincipal[];
  label: string;
}

const PRINCIPAL_LABELS: Record<PrincipalListKey, string> = {
  adminPrincipals: "Admin",
  writePrincipals: "Write",
  readPrincipals: "Read",
  viewPrincipals: "View",
};

/**
 * Build the four principal-list drafts rendered by the panel body.
 * Pure helper extracted so {@link FolderSecurityPanel} only orchestrates
 * (residual #7706: cognitive=27/cyclomatic=21, max 15 each).
 */
function toPrincipalDrafts(
  permission: PSFolderPermission | undefined,
): PrincipalListDraft[] {
  if (!permission) {
    return [];
  }
  return (Object.keys(PRINCIPAL_LABELS) as PrincipalListKey[]).map((level) => ({
    level,
    label: PRINCIPAL_LABELS[level],
    principals: Array.isArray(permission[level]) ? permission[level]! : [],
  }));
}

/**
 * Self-lockout gate for a host-supplied callback (FR-015). A throwing host
 * {@code confirmLockout} is treated as "user cancelled" so the save does
 * NOT proceed with no confirmation (kilo-code-bot PR #1397 thread
 * 3614415910).
 */
async function confirmLockoutWithHost(
  confirmLockout: NonNullable<FolderSecurityPanelProps["confirmLockout"]>,
  level: PrincipalListKey,
  identities: ReadonlyArray<string>,
): Promise<boolean> {
  try {
    return await confirmLockout(level, identities);
  } catch (err: unknown) {
    console.warn(
      `[FolderSecurityPanel] confirmLockout rejected; aborting save: ${err instanceof Error ? err.message : String(err)}`,
    );
    return false;
  }
}

/**
 * Persist the edited properties. Resolves to {@code undefined} on
 * success or to the surfaced error message when {@code save} rejects.
 */
async function persistSecurityProps(
  save: (props: PSFolderProperties) => Promise<void>,
  current: PSFolderProperties,
): Promise<string | undefined> {
  try {
    await save(current);
    return undefined;
  } catch (err: unknown) {
    return formatApiError(err, message(EXPLORER_MSG.SECURITY_SAVE_ERROR));
  }
}

interface SecuritySaveCompletion {
  failure: string | undefined;
  current: PSFolderProperties;
  setError: (message: string) => void;
  markSaved: (saved: PSFolderProperties) => void;
  onSaved?: (props: PSFolderProperties) => void;
}

/**
 * Settle the panel after the save transport resolves. A throwing host
 * {@code onSaved} is surfaced as a save error — the same treatment the
 * pre-#7706 inline try/catch gave it — so the panel never strands
 * {@code pendingSave} and `attemptSave` never rejects to the caller.
 */
function completeSecuritySave(args: SecuritySaveCompletion): void {
  if (args.failure !== undefined) {
    args.setError(args.failure);
    return;
  }
  try {
    args.markSaved(args.current);
    args.onSaved?.(args.current);
  } catch (err: unknown) {
    args.setError(
      formatApiError(err, message(EXPLORER_MSG.SECURITY_SAVE_ERROR)),
    );
  }
}

interface SecurityLoadRequest {
  folderId: string;
  load: (folderId: string) => Promise<PSFolderProperties>;
  isCancelled: () => boolean;
  onLoaded: (props: PSFolderProperties) => void;
  onFailed: (message: string) => void;
}

/**
 * Fetch the folder properties for a panel without initial props and
 * route the outcome to the state-hook callbacks. Cancellation is
 * cooperative: late resolutions after unmount / folder switch are
 * dropped so a stale fetch cannot overwrite fresh state.
 */
async function fetchSecurityProps(
  request: SecurityLoadRequest,
): Promise<void> {
  try {
    const loaded = await request.load(request.folderId);
    if (request.isCancelled()) {
      return;
    }
    request.onLoaded(loaded);
  } catch (err: unknown) {
    if (request.isCancelled()) {
      return;
    }
    request.onFailed(formatApiError(err, message(EXPLORER_MSG.ERROR_GENERIC)));
  }
}

interface FolderSecurityState {
  folderId: string;
  initial?: PSFolderProperties;
  load: (folderId: string) => Promise<PSFolderProperties>;
  save: (props: PSFolderProperties) => Promise<void>;
  confirmLockout?: FolderSecurityPanelProps["confirmLockout"];
  currentUserIdentities: ReadonlyArray<string>;
  onSaved?: (props: PSFolderProperties) => void;
}

/**
 * Owns the panel status machine (load / patch / save / retry) so
 * {@link FolderSecurityPanel} only orchestrates render. Behavior is
 * identical to the pre-#7706 inline implementation: same initial state,
 * same load effect, same lockout gate, same post-save snapshot update.
 */
function useFolderSecurityState(args: FolderSecurityState): {
  status: Status;
  pendingSave: boolean;
  lockoutOpen: boolean;
  finishLockout: (confirmed: boolean) => void;
  patchProps: (updater: (p: PSFolderProperties) => PSFolderProperties) => void;
  attemptSave: () => Promise<void>;
  retry: () => void;
} {
  const {
    folderId,
    initial,
    load,
    save,
    confirmLockout,
    currentUserIdentities,
    onSaved,
  } = args;
  const [status, setStatus] = useState<Status>(
    initial
      ? { kind: "ready", props: initial, dirty: false }
      : { kind: "loading" },
  );
  const [pendingSave, setPendingSave] = useState(false);
  /**
   * Pending in-app lockout confirmation (#8764). Resolved by the dialog's
   * confirm/cancel/Escape; only set when no host {@code confirmLockout}
   * callback was supplied, so the save awaits the operator's answer.
   */
  const [lockoutResolver, setLockoutResolver] = useState<
    ((confirmed: boolean) => void) | null
  >(null);

  function finishLockout(confirmed: boolean): void {
    const resolve = lockoutResolver;
    setLockoutResolver(null);
    resolve?.(confirmed);
  }

  /**
   * Self-lockout gate (FR-015): true only when no level locks the current
   * user out, a host callback confirms, or the in-app dialog confirms.
   * Cancel / Escape / a throwing host callback resolve false.
   */
  function requestLockoutConfirmation(
    before: PSFolderPermission,
    after: PSFolderPermission,
  ): Promise<boolean> {
    const lockoutLevels = detectSelfLockout(
      before,
      after,
      currentUserIdentities,
    );
    if (lockoutLevels.length === 0) {
      return Promise.resolve(true);
    }
    if (confirmLockout) {
      return confirmLockoutWithHost(
        confirmLockout,
        lockoutLevels[0]!.level,
        currentUserIdentities,
      );
    }
    return new Promise<boolean>((resolve) => {
      // A re-triggered save while the dialog is open resolves the displaced
      // request false so the first attemptSave never hangs (#8764 review).
      setLockoutResolver(
        (current: ((confirmed: boolean) => void) | null) => {
          current?.(false);
          return resolve;
        },
      );
    });
  }
  /**
   * Snapshot of the permission object that was *originally loaded* from
   * the server. The lockout warning compares this against the
   * post-edit permission; without it, the `detectSelfLockout` check
   * always sees {@code before === after} (the current edited state)
   * and never fires. Reset on each successful load + whenever the
   * supplied {@code initial} prop changes.
   *
   * Mitigation for kilo-code-bot PR #1397 thread 3614415903.
   */
  const originalPermissionRef = React.useRef<PSFolderPermission | undefined>(
    initial?.permission,
  );

  React.useEffect(() => {
    if (initial) {
      originalPermissionRef.current = initial.permission;
      return;
    }
    let cancelled = false;
    setStatus({ kind: "loading" });
    void fetchSecurityProps({
      folderId,
      load,
      isCancelled: () => cancelled,
      onLoaded: (loaded) => {
        originalPermissionRef.current = loaded.permission;
        setStatus({ kind: "ready", props: loaded, dirty: false });
      },
      onFailed: (msg) => {
        setStatus({ kind: "error", message: msg });
      },
    });
    return () => {
      cancelled = true;
    };
  }, [folderId, initial, load]);

  function patchProps(
    updater: (p: PSFolderProperties) => PSFolderProperties,
  ): void {
    if (status.kind !== "ready") {
      return;
    }
    setStatus({ ...status, props: updater(status.props), dirty: true });
  }

  async function attemptSave(): Promise<void> {
    if (status.kind !== "ready" || pendingSave) {
      return;
    }
    const current = status.props;
    if (!current.permission) {
      return;
    }
    // Lockout check: compare the original loaded permission against the
    // current edited permission so removing the current user from any
    // level is detected. Without `originalPermissionRef`, `before`
    // and `after` collapse to the same object and the check never
    // fires. Mitigation for kilo-code-bot PR #1397 thread 3614415903.
    const proceed = await requestLockoutConfirmation(
      originalPermissionRef.current ?? current.permission,
      current.permission,
    );
    if (!proceed) {
      return;
    }
    setPendingSave(true);
    try {
      const failure = await persistSecurityProps(save, current);
      completeSecuritySave({
        failure,
        current,
        setError: (msg) => setStatus({ kind: "error", message: msg }),
        markSaved: (saved) => {
          // Snapshot is now the new post-save state.
          originalPermissionRef.current = saved.permission;
          setStatus({ ...status, dirty: false });
        },
        onSaved,
      });
    } finally {
      setPendingSave(false);
    }
  }

  function retry(): void {
    setStatus({ kind: "loading" });
  }

  return {
    status,
    pendingSave,
    lockoutOpen: lockoutResolver != null,
    finishLockout,
    patchProps,
    attemptSave,
    retry,
  };
}

export function FolderSecurityPanel(
  props: FolderSecurityPanelProps,
): React.JSX.Element {
  const {
    folderId,
    currentUserIdentities,
    initial,
    load = folderProperties,
    save = saveFolderProperties,
    confirmLockout,
    onSaved,
    lookupPrincipals = searchPrincipalDirectory,
  } = props;

  const {
    status,
    pendingSave,
    lockoutOpen,
    finishLockout,
    patchProps,
    attemptSave,
    retry,
  } = useFolderSecurityState({
      folderId,
      initial,
      load,
      save,
      confirmLockout,
      currentUserIdentities,
      onSaved,
    });

  // Hooks MUST be called in the same order on every render. The
  // loading / error / no-access branches are early returns below;
  // useMemo must run before them or React throws "Rendered more
  // hooks than during the previous render" on the second render
  // (when status transitions loading → ready).
  const drafts: PrincipalListDraft[] = useMemo(
    () =>
      toPrincipalDrafts(
        status.kind === "ready" ? status.props.permission : undefined,
      ),
    [status],
  );

  if (status.kind === "loading") {
    return (
      <div role="status" data-testid="folder-security-loading">
        {message(EXPLORER_MSG.SECURITY_LOADING)}
      </div>
    );
  }

  if (status.kind === "error") {
    return (
      <div role="alert" data-testid="folder-security-error">
        <p>{status.message}</p>
        <button
          type="button"
          onClick={retry}
          data-testid="folder-security-retry"
        >
          {message(EXPLORER_MSG.RETRY)}
        </button>
      </div>
    );
  }

  const { props: current, dirty } = status;
  const permission = current.permission;
  if (!canViewSecurityPanel(permission)) {
    return (
      <div role="status" data-testid="folder-security-no-access">
        {message(EXPLORER_MSG.PERMISSION_DENIED)}
      </div>
    );
  }

  const editable = canEditSecurityPanel(permission);

  return (
    <section
      role="region"
      aria-label={message(EXPLORER_MSG.SECURITY_TITLE)}
      data-testid="folder-security-panel"
    >
      <h2 style={{ fontSize: "1rem", margin: "0 0 8px 0" }}>
        {message(EXPLORER_MSG.SECURITY_TITLE)} — {current.name || current.id}
      </h2>
      {!editable ? (
        <p
          role="status"
          data-testid="folder-security-readonly"
          style={{ color: "#a00" }}
        >
          {message(EXPLORER_MSG.SECURITY_READ_ONLY)}
        </p>
      ) : null}
      <FolderPropertiesEditor
        props={current}
        editable={editable}
        onChange={(next) => patchProps(() => next)}
      />
      {drafts.map((d) => (
        <PrincipalListEditor
          key={d.level}
          draft={d}
          editable={editable}
          lookupPrincipals={lookupPrincipals}
          onChange={(next) =>
            patchProps((p) => ({
              ...p,
              permission: { ...p.permission!, [d.level]: next },
            }))
          }
        />
      ))}
      <FolderSecuritySaveBar
        editable={editable}
        dirty={dirty}
        pendingSave={pendingSave}
        onSave={() => void attemptSave()}
      />
      {lockoutOpen ? (
        <ExplorerConfirmDialog
          title={message(EXPLORER_MSG.SECURITY_LOCKOUT_WARNING_TITLE)}
          body={message(EXPLORER_MSG.SECURITY_LOCKOUT_WARNING_BODY)}
          confirmLabel={message(EXPLORER_MSG.SECURITY_LOCKOUT_WARNING_CONFIRM)}
          cancelLabel={message(EXPLORER_MSG.SECURITY_LOCKOUT_WARNING_CANCEL)}
          testIdPrefix="folder-security-lockout-confirm"
          onConfirm={() => finishLockout(true)}
          onCancel={() => finishLockout(false)}
        />
      ) : null}
    </section>
  );
}

/**
 * Save row for the security panel: the save button (enabled only when
 * the session may edit and the working copy is dirty) plus the
 * dirty indicator dot.
 */
function FolderSecuritySaveBar(props: {
  editable: boolean;
  dirty: boolean;
  pendingSave: boolean;
  onSave: () => void;
}): React.JSX.Element {
  const { editable, dirty, pendingSave, onSave } = props;
  return (
    <div style={{ marginTop: 12 }}>
      <button
        type="button"
        disabled={!editable || !dirty || pendingSave}
        onClick={onSave}
        data-testid="folder-security-save"
      >
        {pendingSave
          ? message(EXPLORER_MSG.SECURITY_LOADING)
          : message(EXPLORER_MSG.CONFIRM_OK)}
      </button>
      <span
        role="status"
        data-testid="folder-security-dirty"
        // #595959 keeps the idle dot at 7:1 on white (axe serious gate);
        // #888 was 3.5:1 (#8095).
        style={{ marginLeft: 8, color: dirty ? "#a00" : "#595959" }}
      >
        {dirty ? "●" : "○"}
      </span>
    </div>
  );
}

/**
 * Community / locale / display-format / workflow fields from
 * {@link PSFolderProperties} (pathmanagement REST). Editable when the
 * session has ADMIN on the folder; otherwise read-only display.
 */
function FolderPropertiesEditor(props: {
  props: PSFolderProperties;
  editable: boolean;
  onChange: (next: PSFolderProperties) => void;
}): React.JSX.Element {
  const { props: folder, editable, onChange } = props;

  function field(
    testId: string,
    labelKey: string,
    value: string,
    onValue: (v: string) => void,
  ): React.JSX.Element {
    const id = `folder-props-${testId}`;
    return (
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(8rem, 12rem) 1fr",
          gap: 8,
          alignItems: "center",
          marginBottom: 6,
        }}
      >
        <label htmlFor={id}>{message(labelKey)}</label>
        <input
          id={id}
          type="text"
          value={value}
          disabled={!editable}
          onChange={(e) => onValue(e.target.value)}
          data-testid={`folder-props-${testId}`}
          style={{ maxWidth: 320 }}
        />
      </div>
    );
  }

  return (
    <fieldset
      data-testid="folder-properties"
      style={{ border: "1px solid #ccc", padding: 8, marginBottom: 12 }}
    >
      <legend>{message(EXPLORER_MSG.FOLDER_PROPS_TITLE)}</legend>
      {field(
        "community-name",
        EXPLORER_MSG.FOLDER_PROPS_COMMUNITY,
        folder.communityName ?? "",
        (v) => onChange({ ...folder, communityName: v }),
      )}
      {field(
        "community-id",
        EXPLORER_MSG.FOLDER_PROPS_COMMUNITY_ID,
        folder.communityId != null ? String(folder.communityId) : "",
        (v) => onChange({ ...folder, communityId: v }),
      )}
      {field(
        "locale",
        EXPLORER_MSG.FOLDER_PROPS_LOCALE,
        folder.locale ?? "",
        (v) => onChange({ ...folder, locale: v }),
      )}
      {field(
        "display-format",
        EXPLORER_MSG.FOLDER_PROPS_DISPLAY_FORMAT,
        folder.displayFormatName ?? "",
        (v) => onChange({ ...folder, displayFormatName: v }),
      )}
      {field(
        "workflow-id",
        EXPLORER_MSG.FOLDER_PROPS_WORKFLOW_ID,
        folder.workflowId != null ? String(folder.workflowId) : "",
        (v) => onChange({ ...folder, workflowId: v }),
      )}
    </fieldset>
  );
}

type SuggestState = "idle" | "loading" | "done" | "error";

/** Minimum typed length before a directory lookup fires (#9848). */
const PRINCIPAL_SUGGEST_MIN_LENGTH = 2;
/** Debounce for directory lookups while typing (#9848). */
const PRINCIPAL_SUGGEST_DEBOUNCE_MS = 300;

/**
 * Debounced directory suggestions for the add-principal row. A lookup
 * refusal lands in the {@code error} state (clear copy, free-text add
 * still allowed); a name picked from the list suppresses the re-lookup
 * its own value would otherwise trigger.
 */
function usePrincipalSuggestions(args: {
  adding: boolean;
  draftName: string;
  principalType: PSPrincipal["type"];
  lookupPrincipals: PrincipalLookup;
  selectedNameRef: React.RefObject<string | null>;
}): {
  suggestions: string[];
  suggestState: SuggestState;
  suggestionsOpen: boolean;
  setSuggestionsOpen: (open: boolean) => void;
} {
  const { adding, draftName, principalType, lookupPrincipals, selectedNameRef } =
    args;
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [suggestState, setSuggestState] = useState<SuggestState>("idle");
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);

  useEffect(() => {
    const pattern = draftName.trim();
    if (
      !adding ||
      pattern.length < PRINCIPAL_SUGGEST_MIN_LENGTH ||
      pattern === selectedNameRef.current
    ) {
      setSuggestions([]);
      setSuggestState("idle");
      setSuggestionsOpen(false);
      return undefined;
    }
    let cancelled = false;
    // Clear stale results up front (codex r2): while the new lookup is
    // in flight the previous type/fragment's names must not be pickable.
    setSuggestions([]);
    setSuggestState("loading");
    setSuggestionsOpen(true);
    const timer = setTimeout(() => {
      lookupPrincipals(principalType, pattern)
        .then((names) => {
          if (cancelled) return;
          setSuggestions(names);
          setSuggestState("done");
        })
        .catch(() => {
          if (cancelled) return;
          setSuggestions([]);
          setSuggestState("error");
        });
    }, PRINCIPAL_SUGGEST_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [adding, draftName, principalType, lookupPrincipals, selectedNameRef]);

  return { suggestions, suggestState, suggestionsOpen, setSuggestionsOpen };
}

function PrincipalListEditor(props: {
  draft: PrincipalListDraft;
  editable: boolean;
  lookupPrincipals: PrincipalLookup;
  onChange: (next: PSPrincipal[]) => void;
}): React.JSX.Element {
  const { draft, editable, lookupPrincipals, onChange } = props;
  const [adding, setAdding] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [principalType, setPrincipalType] =
    useState<PSPrincipal["type"]>("USER");
  /** Exact name last picked from suggestions; suppresses its re-lookup. */
  const selectedNameRef = useRef<string | null>(null);
  const { suggestions, suggestState, suggestionsOpen, setSuggestionsOpen } =
    usePrincipalSuggestions({
      adding,
      draftName,
      principalType,
      lookupPrincipals,
      selectedNameRef,
    });
  /** Keyboard/mouse active suggestion index (-1 = none, #9848 codex P2). */
  const [activeSuggestion, setActiveSuggestion] = useState(-1);

  useEffect(() => {
    setActiveSuggestion(-1);
  }, [suggestions, principalType]);

  function onNameKeyDown(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.key === "ArrowDown" && suggestions.length > 0) {
      e.preventDefault();
      setSuggestionsOpen(true);
      setActiveSuggestion((i) => Math.min(i + 1, suggestions.length - 1));
    } else if (e.key === "ArrowUp" && suggestions.length > 0) {
      e.preventDefault();
      setActiveSuggestion((i) => (i <= 0 ? 0 : i - 1));
    } else if (
      e.key === "Enter" &&
      suggestionsOpen &&
      suggestState === "done" &&
      activeSuggestion >= 0 &&
      suggestions[activeSuggestion]
    ) {
      e.preventDefault();
      pickSuggestion(suggestions[activeSuggestion]!);
    } else if (e.key === "Escape" && suggestionsOpen) {
      setSuggestionsOpen(false);
      setActiveSuggestion(-1);
    }
  }

  function resetAdding(): void {
    setAdding(false);
    setDraftName("");
    setPrincipalType("USER");
    selectedNameRef.current = null;
    setSuggestionsOpen(false);
  }

  function pickSuggestion(name: string): void {
    selectedNameRef.current = name;
    setDraftName(name);
    setSuggestionsOpen(false);
  }

  return (
    <fieldset
      data-testid={`folder-security-list-${draft.level}`}
      style={{ border: "1px solid #ccc", padding: 8, marginBottom: 8 }}
    >
      <legend>{draft.label}</legend>
      {draft.principals.length === 0 ? (
        <div
          role="status"
          data-testid={`folder-security-list-${draft.level}-empty`}
          // #595959 keeps the placeholder at 7:1 on white (axe serious
          // gate); #888 was 3.5:1 (#8095).
          style={{ color: "#595959" }}
        >
          (none)
        </div>
      ) : (
        <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {draft.principals.map((p, idx) => (
            <li
              key={`${p.type}:${p.name}`}
              style={{ display: "flex", gap: 8, alignItems: "center" }}
            >
              <span>
                {p.name} <small>({p.type})</small>
              </span>
              <button
                type="button"
                disabled={!editable}
                onClick={() =>
                  onChange(draft.principals.filter((_, i) => i !== idx))
                }
                data-testid={`folder-security-list-${draft.level}-remove-${p.name}`}
              >
                {message(EXPLORER_MSG.SECURITY_PRINCIPAL_REMOVE)}
              </button>
            </li>
          ))}
        </ul>
      )}
      {editable ? (
        adding ? (
          <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap", alignItems: "flex-start" }}>
            <span>
              <label htmlFor={`folder-security-add-${draft.level}-type`}>
                {message(EXPLORER_MSG.SECURITY_PRINCIPAL_TYPE_LABEL)}
              </label>{" "}
              <select
                id={`folder-security-add-${draft.level}-type`}
                value={principalType}
                onChange={(e) => {
                  setPrincipalType(e.target.value as PSPrincipal["type"]);
                  selectedNameRef.current = null;
                }}
                data-testid={`folder-security-list-${draft.level}-type`}
              >
                <option value="USER">
                  {message(EXPLORER_MSG.SECURITY_PRINCIPAL_TYPE_USER)}
                </option>
                <option value="ROLE">
                  {message(EXPLORER_MSG.SECURITY_PRINCIPAL_TYPE_ROLE)}
                </option>
              </select>
            </span>
            <span>
              <label htmlFor={`folder-security-add-${draft.level}`}>
                {message(EXPLORER_MSG.SECURITY_PRINCIPAL_NAME_LABEL)}
              </label>{" "}
              <input
                id={`folder-security-add-${draft.level}`}
                type="text"
                role="combobox"
                value={draftName}
                autoComplete="off"
                aria-autocomplete="list"
                aria-expanded={
                  suggestionsOpen &&
                  suggestState === "done" &&
                  suggestions.length > 0
                }
                aria-controls={
                  suggestionsOpen &&
                  suggestState === "done" &&
                  suggestions.length > 0
                    ? `folder-security-list-${draft.level}-suggestions`
                    : undefined
                }
                aria-activedescendant={
                  suggestionsOpen && activeSuggestion >= 0
                    ? `folder-security-list-${draft.level}-suggestions-option-${activeSuggestion}`
                    : undefined
                }
                onChange={(e) => setDraftName(e.target.value)}
                onKeyDown={onNameKeyDown}
                data-testid={`folder-security-list-${draft.level}-input`}
              />
              <PrincipalSuggestions
                level={draft.level}
                suggestions={suggestions}
                suggestState={suggestState}
                open={suggestionsOpen}
                activeIndex={activeSuggestion}
                onPick={pickSuggestion}
                onActivate={setActiveSuggestion}
              />
            </span>
            <button
              type="button"
              onClick={() => {
                const trimmed = draftName.trim();
                if (!trimmed) return;
                const principal: PSPrincipal = {
                  type: principalType,
                  name: trimmed,
                };
                if (
                  draft.principals.some(
                    (p) =>
                      p.name === principal.name && p.type === principal.type,
                  )
                ) {
                  resetAdding();
                  return;
                }
                onChange([...draft.principals, principal]);
                resetAdding();
              }}
              data-testid={`folder-security-list-${draft.level}-add-confirm`}
            >
              {message(EXPLORER_MSG.SECURITY_PRINCIPAL_ADD)}
            </button>
            <button
              type="button"
              onClick={resetAdding}
              data-testid={`folder-security-list-${draft.level}-add-cancel`}
            >
              {message(EXPLORER_MSG.CONFIRM_CANCEL)}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            data-testid={`folder-security-list-${draft.level}-add`}
            style={{ marginTop: 8 }}
          >
            {message(EXPLORER_MSG.SECURITY_PRINCIPAL_ADD)}
          </button>
        )
      ) : null}
    </fieldset>
  );
}

/**
 * Suggestion list + status line for the add-principal row (#9848).
 * Loading / empty / lookup-failed are explicit states (never a silent
 * empty box); picking a suggestion fills the input with the exact
 * directory name. Options follow the listbox peer pattern
 * ({@code LocaleSelect}): {@code ul[role=listbox] > li[role=option]}.
 */
function PrincipalSuggestions(props: {
  level: PrincipalListKey;
  suggestions: string[];
  suggestState: SuggestState;
  open: boolean;
  activeIndex: number;
  onPick: (name: string) => void;
  onActivate: (index: number) => void;
}): React.JSX.Element | null {
  const { level, suggestions, suggestState, open, activeIndex, onPick, onActivate } =
    props;
  if (suggestState === "loading") {
    return (
      <div
        role="status"
        data-testid={`folder-security-list-${level}-suggest-loading`}
        style={{ color: "#595959" }}
      >
        {message(EXPLORER_MSG.SECURITY_PRINCIPAL_SEARCHING)}
      </div>
    );
  }
  if (suggestState === "error") {
    return (
      <div
        role="status"
        data-testid={`folder-security-list-${level}-suggest-error`}
        style={{ color: "#a00" }}
      >
        {message(EXPLORER_MSG.SECURITY_PRINCIPAL_LOOKUP_FAILED)}
      </div>
    );
  }
  if (suggestState === "done" && suggestions.length === 0) {
    return (
      <div
        role="status"
        data-testid={`folder-security-list-${level}-suggest-empty`}
        style={{ color: "#595959" }}
      >
        {message(EXPLORER_MSG.SECURITY_PRINCIPAL_NO_MATCHES)}
      </div>
    );
  }
  if (!open || suggestions.length === 0) {
    return null;
  }
  return (
    <ul
      id={`folder-security-list-${level}-suggestions`}
      role="listbox"
      aria-label={message(EXPLORER_MSG.SECURITY_PRINCIPAL_NAME_LABEL)}
      data-testid={`folder-security-list-${level}-suggestions`}
      style={{
        listStyle: "none",
        padding: 0,
        margin: "4px 0 0 0",
        border: "1px solid #ccc",
        maxWidth: 320,
      }}
    >
      {suggestions.map((name, index) => (
        <li
          key={name}
          id={`folder-security-list-${level}-suggestions-option-${index}`}
          role="option"
          aria-selected={index === activeIndex}
          data-testid={`folder-security-list-${level}-suggestion-${name}`}
          onMouseDown={(e) => e.preventDefault()}
          onMouseEnter={() => onActivate(index)}
          onClick={() => onPick(name)}
          style={{
            padding: "2px 8px",
            cursor: "pointer",
            backgroundColor: index === activeIndex ? "#e8e8e8" : undefined,
          }}
        >
          {name}
        </li>
      ))}
    </ul>
  );
}
