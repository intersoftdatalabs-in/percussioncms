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

import React, { useCallback, useEffect, useRef, useState } from "react";
import { formatApiError, isSessionRedirectError } from "../../api/client";
import { getMyMfaStatus, isStepUpRequiredError } from "../../api/auth";
import {
  clearScimDeactivatedUser,
  createScimToken,
  fetchScimAdminConfig,
  fetchScimDeactivatedUsers,
  isScimForbiddenError,
  revokeScimToken,
  rotateScimToken,
  scimBaseUrl,
  scimDiscoveryUrls,
  setScimEnabled,
  updateScimToken,
} from "../../api/scim/scimApi";
import { SCIM_SCOPES } from "../../api/scim/types";
import type {
  ScimAdminConfig,
  ScimDeactivatedUser,
  ScimTokenSummary,
  ScimUpdateTokenOptions,
} from "../../api/scim/types";
import { SimpleCatalogTable, type SimpleCatalogRow } from "../../components/CatalogTable";
import { message } from "../../i18n/message";
import { InlineStepUpPrompt } from "../../profile/InlineStepUpPrompt";
import { ADMIN_MSG } from "../messages";

/**
 * Admin → SSO Providers tab, SCIM 2.0 panel (#9124, #9366, parent #8977).
 *
 * <p>Enables/disables SCIM provisioning, displays the copyable SCIM base URL plus the RFC 7644
 * discovery endpoint URLs (ServiceProviderConfig, ResourceTypes, Schemas, #9194), and manages
 * named, scoped SCIM bearer tokens: create a token with a name, selected scopes, and optional
 * expiry; view the token table (name, scopes, created, expires, last used); edit a token's
 * metadata in place (name, scopes, expiry) without rotating its secret; rotate a token's secret
 * once with an optional overlap grace for the old secret; revoke any token independently
 * (#9910). The plaintext is shown exactly once on creation or rotation and never rendered again;
 * the server stores only its SHA-256 hash.
 *
 * <p>Also lists the users SCIM has deactivated ({@code active=false}, #9660) in a separate
 * Deactivated Users table so an Administrator can clear a stale entry after a user is restored
 * locally; clearing is gated by an inline in-app confirmation and written to the audit log.
 */

/** Milliseconds in one day — the near-expiry warning window for a token (#9239, #9366). */
const EXPIRING_SOON_MS = 7 * 24 * 60 * 60 * 1000;

/** Longest rotation overlap grace the server accepts: seven days (#9910). */
const MAX_OVERLAP_MINUTES = 7 * 24 * 60;

function parseOptionalInt(value: string): number | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  // Number() parses the complete numeric input (e.g. "1e2" -> 100); parseInt would silently
  // truncate it to 1 and issue a token with the wrong lifetime.
  const parsed = Number(trimmed);
  return Number.isInteger(parsed) ? parsed : undefined;
}

function fillPlaceholders(template: string, values: string[]): string {
  return values.reduce(
    (text, value, index) => text.replace(`{${index}}`, value),
    template,
  );
}

function scopeTestId(scope: string): string {
  return `scim-scope-${scope.replace(":", "-")}`;
}

export const ScimProvisioningSection: React.FC = () => {
  const [config, setConfig] = useState<ScimAdminConfig | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState<boolean>(false);
  const [enabledDraft, setEnabledDraft] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [pendingRevokeId, setPendingRevokeId] = useState<string | null>(null);
  const [pendingRotateId, setPendingRotateId] = useState<string | null>(null);
  const [rotateOverlapDraft, setRotateOverlapDraft] = useState<string>("");
  const rotateOverlapRef = useRef<HTMLInputElement | null>(null);
  // In-place metadata editor (#9910): opens from the per-row Edit action and saves via
  // PUT /scim/admin/tokens/{id} without touching the token secret.
  const [editingTokenId, setEditingTokenId] = useState<string | null>(null);
  const [editNameDraft, setEditNameDraft] = useState<string>("");
  const [editScopes, setEditScopes] = useState<string[]>([]);
  const [editExpiresDraft, setEditExpiresDraft] = useState<string>("");
  const [editClearExpiry, setEditClearExpiry] = useState<boolean>(false);
  const editExpiresRef = useRef<HTMLInputElement | null>(null);
  const [freshToken, setFreshToken] = useState<string | null>(null);
  // Id of the token whose plaintext is in freshToken, so revoking that same token clears the
  // shown-once field; revoking any other token leaves a still-valid fresh token untouched.
  const [freshTokenId, setFreshTokenId] = useState<string | null>(null);
  const [tokenNameDraft, setTokenNameDraft] = useState<string>("");
  const [selectedScopes, setSelectedScopes] = useState<string[]>([]);
  const [expiresInDaysDraft, setExpiresInDaysDraft] = useState<string>("");
  // Native number inputs report badInput for incomplete entries such as "1e" or "-" while
  // exposing an empty value; read the live validity at submit so an incomplete draft is never
  // mistaken for blank.
  const expiresInputRef = useRef<HTMLInputElement | null>(null);
  // SCIM deactivated-user registry (#9660): rows come from the Admin-only list endpoint.
  const [deactivated, setDeactivated] = useState<ScimDeactivatedUser[]>([]);
  const [deactivatedLoading, setDeactivatedLoading] = useState<boolean>(true);
  const [pendingReactivateName, setPendingReactivateName] = useState<string | null>(null);
  // Paused high-risk mutation awaiting recent-MFA step-up (#9707): the REST layer answers HTTP
  // 428 STEP_UP_REQUIRED, the inline prompt re-verifies, and the mutation is then retried once
  // with the same drafts/ids captured here.
  const [stepUpAction, setStepUpAction] = useState<
    | { kind: "setEnabled" }
    | { kind: "createToken" }
    | { kind: "revoke"; tokenId: string }
    | { kind: "reactivate"; userName: string }
    | { kind: "rotate"; tokenId: string; overlapMinutes: number }
    | { kind: "update"; tokenId: string; options: ScimUpdateTokenOptions }
    | null
  >(null);
  // Passkey availability for the acting admin's step-up prompt (#9777, mirroring
  // AuthReadinessPanel): fetched lazily when a prompt opens so passkey-only admins see the
  // passkey verification button instead of only TOTP/recovery-code entry.
  const [stepUpPasskeyAvailable, setStepUpPasskeyAvailable] = useState<boolean>(false);
  useEffect(() => {
    if (!stepUpAction) {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const status = await getMyMfaStatus();
        if (!cancelled) {
          setStepUpPasskeyAvailable((status?.passkeyCount ?? 0) > 0);
        }
      } catch {
        if (!cancelled) {
          setStepUpPasskeyAvailable(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [stepUpAction]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setForbidden(false);
    try {
      const loaded = await fetchScimAdminConfig();
      setConfig(loaded);
      setEnabledDraft(loaded.enabled);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (isScimForbiddenError(err)) {
        setForbidden(true);
      } else {
        setError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDeactivated = useCallback(async () => {
    setDeactivatedLoading(true);
    try {
      const loaded = await fetchScimDeactivatedUsers();
      setDeactivated(loaded.users);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (isScimForbiddenError(err)) {
        setForbidden(true);
      } else {
        setError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
      }
    } finally {
      setDeactivatedLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    void loadDeactivated();
  }, [load, loadDeactivated]);

  // Tick every 30s so expiry warning states stay current while the panel remains open.
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const report = (err: unknown): void => {
    if (isSessionRedirectError(err)) {
      return;
    }
    if (isScimForbiddenError(err)) {
      setForbidden(true);
    } else {
      setError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
    }
  };

  const onSaveEnabled = async (): Promise<void> => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await setScimEnabled(enabledDraft);
      setConfig(saved);
      setNotice(message(ADMIN_MSG.SCIM_SAVED));
    } catch (err) {
      if (isStepUpRequiredError(err)) {
        setStepUpAction({ kind: "setEnabled" });
        return;
      }
      report(err);
    } finally {
      setSaving(false);
    }
  };

  const toggleScope = (scope: string): void => {
    setSelectedScopes((current) =>
      current.includes(scope)
        ? current.filter((entry) => entry !== scope)
        : [...current, scope],
    );
  };

  const onGenerate = async (): Promise<void> => {
    // Validate drafts client-side before calling the server; mirrors server bounds
    // (name required, at least one scope, expiry 1..3650 days).
    const name = tokenNameDraft.trim();
    if (!name) {
      setError(message(ADMIN_MSG.SCIM_NAME_REQUIRED));
      return;
    }
    const scopes = SCIM_SCOPES.filter((scope) => selectedScopes.includes(scope));
    if (scopes.length === 0) {
      setError(message(ADMIN_MSG.SCIM_SCOPE_REQUIRED));
      return;
    }
    const expiresInDays = parseOptionalInt(expiresInDaysDraft);
    const expiryInvalid =
      expiresInputRef.current?.validity.badInput === true ||
      (expiresInDaysDraft.trim() !== "" &&
        (expiresInDays === undefined || expiresInDays < 1 || expiresInDays > 3650));
    if (expiryInvalid) {
      setError(message(ADMIN_MSG.ERROR_GENERIC));
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    setPendingRevokeId(null);
    setPendingRotateId(null);
    try {
      const issued = await createScimToken({ name, scopes, expiresInDays });
      setFreshToken(issued.token);
      setFreshTokenId(issued.tokenId ?? null);
      setTokenNameDraft("");
      setSelectedScopes([]);
      setExpiresInDaysDraft("");
      setNotice(message(ADMIN_MSG.SCIM_TOKEN_GENERATED));
      await load();
    } catch (err) {
      if (isStepUpRequiredError(err)) {
        setStepUpAction({ kind: "createToken" });
        return;
      }
      report(err);
    } finally {
      setSaving(false);
    }
  };

  const onRevoke = async (tokenId: string): Promise<void> => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await revokeScimToken(tokenId);
      if (freshTokenId !== null && tokenId === freshTokenId) {
        setFreshToken(null);
        setFreshTokenId(null);
      }
      if (editingTokenId === tokenId) {
        setEditingTokenId(null);
      }
      setPendingRevokeId(null);
      setNotice(message(ADMIN_MSG.SCIM_TOKEN_REVOKED));
      await load();
    } catch (err) {
      if (isStepUpRequiredError(err)) {
        setStepUpAction({ kind: "revoke", tokenId });
        return;
      }
      report(err);
    } finally {
      setSaving(false);
    }
  };

  /** Open the inline metadata editor for one token (#9910). */
  const onStartEdit = (token: ScimTokenSummary): void => {
    setPendingRevokeId(null);
    setPendingRotateId(null);
    setEditingTokenId(token.id);
    setEditNameDraft(token.name);
    setEditScopes(
      token.scopes.filter((scope) => (SCIM_SCOPES as readonly string[]).includes(scope)),
    );
    setEditExpiresDraft("");
    setEditClearExpiry(false);
    setError(null);
    setNotice(null);
  };

  const toggleEditScope = (scope: string): void => {
    setEditScopes((current) =>
      current.includes(scope)
        ? current.filter((entry) => entry !== scope)
        : [...current, scope],
    );
  };

  /** Persist an in-place metadata edit (never rotates the token secret) (#9910). */
  const onUpdate = async (tokenId: string, options: ScimUpdateTokenOptions): Promise<void> => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await updateScimToken(tokenId, options);
      setEditingTokenId(null);
      setNotice(message(ADMIN_MSG.SCIM_TOKEN_UPDATED));
      await load();
    } catch (err) {
      if (isStepUpRequiredError(err)) {
        setStepUpAction({ kind: "update", tokenId, options });
        return;
      }
      report(err);
    } finally {
      setSaving(false);
    }
  };

  const onSaveEdit = async (): Promise<void> => {
    const editingToken = (config?.tokens ?? []).find((token) => token.id === editingTokenId);
    if (!editingToken) {
      return;
    }
    // Validate drafts client-side before calling the server; mirrors server bounds
    // (name required, at least one scope, expiry 1..3650 days).
    const name = editNameDraft.trim();
    if (!name) {
      setError(message(ADMIN_MSG.SCIM_NAME_REQUIRED));
      return;
    }
    const scopes = SCIM_SCOPES.filter((scope) => editScopes.includes(scope));
    if (scopes.length === 0) {
      setError(message(ADMIN_MSG.SCIM_SCOPE_REQUIRED));
      return;
    }
    const expiresInDays = parseOptionalInt(editExpiresDraft);
    const expiryInvalid =
      !editClearExpiry &&
      (editExpiresRef.current?.validity.badInput === true ||
        (editExpiresDraft.trim() !== "" &&
          (expiresInDays === undefined || expiresInDays < 1 || expiresInDays > 3650)));
    if (expiryInvalid) {
      setError(message(ADMIN_MSG.ERROR_GENERIC));
      return;
    }
    const options: ScimUpdateTokenOptions = { name, scopes };
    if (editClearExpiry) {
      options.clearExpiry = true;
    } else if (expiresInDays !== undefined) {
      options.expiresInDays = expiresInDays;
    }
    await onUpdate(editingToken.id, options);
  };

  /** Open the inline rotate prompt for one token (#9910). */
  const onOpenRotate = (tokenId: string): void => {
    setPendingRevokeId(null);
    setEditingTokenId(null);
    setPendingRotateId(tokenId);
    setRotateOverlapDraft("");
    setError(null);
    setNotice(null);
  };

  /** Rotate one token's secret; the new plaintext is shown once via the existing reveal card. */
  const onRotate = async (tokenId: string, overlapMinutes: number): Promise<void> => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const issued = await rotateScimToken(
        tokenId,
        overlapMinutes > 0 ? { overlapMinutes } : {},
      );
      setFreshToken(issued.token);
      setFreshTokenId(issued.tokenId ?? tokenId);
      setPendingRotateId(null);
      setRotateOverlapDraft("");
      setNotice(message(ADMIN_MSG.SCIM_TOKEN_GENERATED));
      await load();
    } catch (err) {
      if (isStepUpRequiredError(err)) {
        setStepUpAction({ kind: "rotate", tokenId, overlapMinutes });
        return;
      }
      report(err);
    } finally {
      setSaving(false);
    }
  };

  const onRotateConfirm = (tokenId: string): void => {
    const overlapMinutes = parseOptionalInt(rotateOverlapDraft);
    const overlapInvalid =
      rotateOverlapRef.current?.validity.badInput === true ||
      (rotateOverlapDraft.trim() !== "" &&
        (overlapMinutes === undefined ||
          overlapMinutes < 0 ||
          overlapMinutes > MAX_OVERLAP_MINUTES));
    if (overlapInvalid) {
      setError(message(ADMIN_MSG.ERROR_GENERIC));
      return;
    }
    void onRotate(tokenId, overlapMinutes ?? 0);
  };

  /** Retry the paused mutation once recent-MFA step-up has been verified (#9707). */
  const onStepUpVerified = async (): Promise<void> => {
    const action = stepUpAction;
    setStepUpAction(null);
    if (action == null) {
      return;
    }
    if (action.kind === "setEnabled") {
      await onSaveEnabled();
    } else if (action.kind === "createToken") {
      await onGenerate();
    } else if (action.kind === "reactivate") {
      await onReactivate(action.userName);
    } else if (action.kind === "rotate") {
      await onRotate(action.tokenId, action.overlapMinutes);
    } else if (action.kind === "update") {
      await onUpdate(action.tokenId, action.options);
    } else {
      await onRevoke(action.tokenId);
    }
  };

  const onReactivate = async (userName: string): Promise<void> => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await clearScimDeactivatedUser(userName);
      setPendingReactivateName(null);
      setNotice(message(ADMIN_MSG.SCIM_REACTIVATED));
    } catch (err) {
      if (isStepUpRequiredError(err)) {
        setStepUpAction({ kind: "reactivate", userName });
        return;
      }
      report(err);
    } finally {
      setSaving(false);
      await loadDeactivated();
    }
  };

  if (forbidden) {
    return (
      <section data-testid="perc-scim-section" aria-label={message(ADMIN_MSG.SCIM_TITLE)}>
        <p role="alert" data-testid="scim-forbidden">
          {message(ADMIN_MSG.SCIM_FORBIDDEN)}
        </p>
      </section>
    );
  }

  const nowMs = nowTick;
  const tokens = config?.tokens ?? [];
  const editingToken = tokens.find((token) => token.id === editingTokenId) ?? null;

  return (
    <section data-testid="perc-scim-section" aria-label={message(ADMIN_MSG.SCIM_TITLE)}>
      <h2>{message(ADMIN_MSG.SCIM_TITLE)}</h2>
      <p>{message(ADMIN_MSG.SCIM_DESCRIPTION)}</p>

      {notice && (
        <p role="status" data-testid="scim-notice">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" data-testid="scim-error">
          {error}
        </p>
      )}
      {stepUpAction && (
        <InlineStepUpPrompt
          testIdPrefix="scim-stepup"
          passkeyAvailable={stepUpPasskeyAvailable}
          onVerified={() => void onStepUpVerified()}
          onCancel={() => setStepUpAction(null)}
        />
      )}

      {loading ? (
        <p data-testid="scim-loading">{message(ADMIN_MSG.LOADING)}</p>
      ) : (
        <>
          <label>
            <input
              type="checkbox"
              data-testid="scim-enabled"
              checked={enabledDraft}
              onChange={(e) => setEnabledDraft(e.target.checked)}
            />{" "}
            {message(ADMIN_MSG.SCIM_ENABLED)}
          </label>{" "}
          <button
            type="button"
            data-testid="scim-save-enabled"
            disabled={saving || (config != null && enabledDraft === config.enabled)}
            onClick={() => void onSaveEnabled()}
          >
            {message(ADMIN_MSG.SAVE)}
          </button>

          <p>
            <span>{message(ADMIN_MSG.SCIM_BASE_URL)}: </span>
            <code data-testid="scim-base-url">{scimBaseUrl()}</code>
          </p>

          <div data-testid="scim-discovery-endpoints">
            <span>{message(ADMIN_MSG.SCIM_DISCOVERY_ENDPOINTS)}:</span>
            <ul>
              {scimDiscoveryUrls().map((endpoint) => (
                <li key={endpoint.id}>
                  <span>{endpoint.label}: </span>
                  <code data-testid={`scim-discovery-${endpoint.id}`}>{endpoint.url}</code>
                </li>
              ))}
            </ul>
          </div>

          {freshToken && (
            <div data-testid="scim-fresh-token">
              <p role="alert">{message(ADMIN_MSG.SCIM_TOKEN_SHOWN_ONCE)}</p>
              <input
                data-testid="scim-fresh-token-value"
                readOnly
                value={freshToken}
                onFocus={(e) => e.currentTarget.select()}
              />
            </div>
          )}

          <p>
            <label>
              {message(ADMIN_MSG.SSO_COL_NAME)}{" "}
              <input
                type="text"
                data-testid="scim-token-name"
                maxLength={100}
                value={tokenNameDraft}
                onChange={(e) => setTokenNameDraft(e.target.value)}
              />
            </label>{" "}
            <label>
              {message(ADMIN_MSG.SCIM_EXPIRES_IN_DAYS)}{" "}
              <input
                ref={expiresInputRef}
                type="number"
                min="1"
                data-testid="scim-expires-in-days"
                value={expiresInDaysDraft}
                onChange={(e) => setExpiresInDaysDraft(e.target.value)}
              />
            </label>
          </p>

          <fieldset data-testid="scim-scopes">
            <legend>{message(ADMIN_MSG.SCIM_SCOPES)}</legend>
            {SCIM_SCOPES.map((scope) => (
              <label key={scope} data-testid={`scim-scope-label-${scope}`}>
                <input
                  type="checkbox"
                  data-testid={scopeTestId(scope)}
                  checked={selectedScopes.includes(scope)}
                  onChange={() => toggleScope(scope)}
                />{" "}
                <code>{scope}</code>
              </label>
            ))}
          </fieldset>

          <p>
            <button
              type="button"
              data-testid="scim-generate-token"
              disabled={saving}
              onClick={() => void onGenerate()}
            >
              {message(ADMIN_MSG.SCIM_GENERATE_TOKEN)}
            </button>
          </p>

          <p>
            <span>{message(ADMIN_MSG.SCIM_TOKEN_STATUS)}: </span>
            <span data-testid="scim-token-status">
              {config?.tokenConfigured
                ? message(ADMIN_MSG.SCIM_TOKEN_CONFIGURED)
                : message(ADMIN_MSG.SCIM_TOKEN_MISSING)}
            </span>
          </p>

          {tokens.length > 0 && (
            <>
              {editingToken && (
                <div data-testid="scim-edit-form">
                  <h3>
                    {message(ADMIN_MSG.SSO_EDIT)}: {editingToken.name}
                  </h3>
                  <p data-testid="scim-edit-current-expiry">
                    {fillPlaceholders(message(ADMIN_MSG.SCIM_TOKEN_EXPIRES_AT), [
                      editingToken.expiresAt ?? message(ADMIN_MSG.SCIM_NEVER),
                    ])}
                  </p>
                  <p>
                    <label>
                      {message(ADMIN_MSG.SSO_COL_NAME)}{" "}
                      <input
                        type="text"
                        data-testid="scim-edit-name"
                        maxLength={100}
                        value={editNameDraft}
                        onChange={(e) => setEditNameDraft(e.target.value)}
                      />
                    </label>{" "}
                    <label>
                      {message(ADMIN_MSG.SCIM_EDIT_EXPIRES_IN_DAYS)}{" "}
                      <input
                        ref={editExpiresRef}
                        type="number"
                        min="1"
                        data-testid="scim-edit-expires-in-days"
                        disabled={editClearExpiry}
                        value={editExpiresDraft}
                        onChange={(e) => setEditExpiresDraft(e.target.value)}
                      />
                    </label>{" "}
                    <label>
                      <input
                        type="checkbox"
                        data-testid="scim-edit-clear-expiry"
                        checked={editClearExpiry}
                        onChange={(e) => setEditClearExpiry(e.target.checked)}
                      />{" "}
                      {message(ADMIN_MSG.SCIM_CLEAR_EXPIRY)}
                    </label>
                  </p>
                  <fieldset data-testid="scim-edit-scopes">
                    <legend>{message(ADMIN_MSG.SCIM_SCOPES)}</legend>
                    {SCIM_SCOPES.map((scope) => (
                      <label key={scope} data-testid={`scim-edit-scope-label-${scope}`}>
                        <input
                          type="checkbox"
                          data-testid={`scim-edit-scope-${scope.replace(":", "-")}`}
                          checked={editScopes.includes(scope)}
                          onChange={() => toggleEditScope(scope)}
                        />{" "}
                        <code>{scope}</code>
                      </label>
                    ))}
                  </fieldset>
                  <p>
                    <button
                      type="button"
                      data-testid="scim-edit-save"
                      disabled={saving}
                      onClick={() => void onSaveEdit()}
                    >
                      {message(ADMIN_MSG.SAVE)}
                    </button>{" "}
                    <button
                      type="button"
                      data-testid="scim-edit-cancel"
                      onClick={() => setEditingTokenId(null)}
                    >
                      {message(ADMIN_MSG.CANCEL)}
                    </button>
                  </p>
                </div>
              )}
              <SimpleCatalogTable
                tableTestId="scim-token-table"
                tableAriaLabel={message(ADMIN_MSG.SCIM_TOKEN_TABLE)}
                rowTestId="scim-token-row"
                columns={[
                  { label: message(ADMIN_MSG.SSO_COL_NAME), scope: "col" },
                  { label: message(ADMIN_MSG.SCIM_SCOPES), scope: "col" },
                  { label: message(ADMIN_MSG.AUTH_FACTOR_COL_CREATED), scope: "col" },
                  { label: message(ADMIN_MSG.SCIM_EXPIRES_COL), scope: "col" },
                  { label: message(ADMIN_MSG.AUTH_FACTOR_COL_LAST_USED), scope: "col" },
                  {
                    label: "",
                    ariaLabel: message(ADMIN_MSG.AUTH_READINESS_COL_ACTIONS),
                    scope: "col",
                  },
                ]}
                rows={tokens.map((token): SimpleCatalogRow => {
                  const expiryMs = token.expiresAt ? Date.parse(token.expiresAt) : Number.NaN;
                  const tokenExpired = !Number.isNaN(expiryMs) && expiryMs <= nowMs;
                  const tokenExpiringSoon =
                    !Number.isNaN(expiryMs) &&
                    !tokenExpired &&
                    expiryMs - nowMs <= EXPIRING_SOON_MS;
                  return {
                    key: token.id,
                    testId: `scim-token-row-${token.id}`,
                    cells: [
                      { content: token.name, testId: `scim-token-name-${token.id}` },
                      {
                        content: token.scopes.join(", "),
                        testId: `scim-token-scopes-${token.id}`,
                      },
                      {
                        content: token.createdAt ?? "—",
                        testId: `scim-token-created-${token.id}`,
                      },
                      {
                        testId: `scim-token-expires-${token.id}`,
                        content: (
                          <>
                            {token.expiresAt ?? message(ADMIN_MSG.SCIM_NEVER)}
                            {tokenExpired && (
                              <>
                                {" "}
                                <span role="alert" data-testid={`scim-token-expired-${token.id}`}>
                                  {message(ADMIN_MSG.SCIM_TOKEN_EXPIRED)}
                                </span>
                              </>
                            )}
                            {tokenExpiringSoon && (
                              <>
                                {" "}
                                <span role="alert" data-testid={`scim-token-expiring-${token.id}`}>
                                  {message(ADMIN_MSG.SCIM_TOKEN_EXPIRING_SOON)}
                                </span>
                              </>
                            )}
                          </>
                        ),
                      },
                      {
                        content: token.lastUsedAt ?? message(ADMIN_MSG.SCIM_NEVER),
                        testId: `scim-token-last-used-${token.id}`,
                      },
                      {
                        content:
                          pendingRotateId === token.id ? (
                            <>
                              <span data-testid={`scim-rotate-prompt-${token.id}`}>
                                {fillPlaceholders(message(ADMIN_MSG.SCIM_ROTATE_PROMPT), [
                                  token.name,
                                ])}
                              </span>{" "}
                              <label>
                                {message(ADMIN_MSG.SCIM_OVERLAP_MINUTES)}{" "}
                                <input
                                  ref={rotateOverlapRef}
                                  type="number"
                                  min="0"
                                  max={MAX_OVERLAP_MINUTES}
                                  data-testid={`scim-rotate-overlap-${token.id}`}
                                  value={rotateOverlapDraft}
                                  onChange={(e) => setRotateOverlapDraft(e.target.value)}
                                />
                              </label>{" "}
                              <button
                                type="button"
                                data-testid={`scim-rotate-confirm-${token.id}`}
                                disabled={saving}
                                onClick={() => onRotateConfirm(token.id)}
                              >
                                {message(ADMIN_MSG.SCIM_ROTATE_TOKEN)}
                              </button>{" "}
                              <button
                                type="button"
                                data-testid={`scim-rotate-cancel-${token.id}`}
                                onClick={() => {
                                  setPendingRotateId(null);
                                  setRotateOverlapDraft("");
                                }}
                              >
                                {message(ADMIN_MSG.CANCEL)}
                              </button>
                            </>
                          ) : pendingRevokeId === token.id ? (
                            <>
                              <span data-testid={`scim-revoke-prompt-${token.id}`}>
                                {fillPlaceholders(message(ADMIN_MSG.SCIM_REVOKE_NAMED_PROMPT), [
                                  token.name,
                                ])}
                              </span>{" "}
                              <button
                                type="button"
                                data-testid={`scim-revoke-confirm-${token.id}`}
                                disabled={saving}
                                onClick={() => void onRevoke(token.id)}
                              >
                                {message(ADMIN_MSG.SCIM_REVOKE_TOKEN)}
                              </button>{" "}
                              <button
                                type="button"
                                data-testid={`scim-revoke-cancel-${token.id}`}
                                onClick={() => setPendingRevokeId(null)}
                              >
                                {message(ADMIN_MSG.CANCEL)}
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                data-testid={`scim-edit-token-${token.id}`}
                                disabled={saving}
                                onClick={() => onStartEdit(token)}
                              >
                                {message(ADMIN_MSG.SSO_EDIT)}
                              </button>{" "}
                              <button
                                type="button"
                                data-testid={`scim-rotate-token-${token.id}`}
                                disabled={saving}
                                onClick={() => onOpenRotate(token.id)}
                              >
                                {message(ADMIN_MSG.SCIM_ROTATE_TOKEN)}
                              </button>{" "}
                              <button
                                type="button"
                                data-testid={`scim-revoke-token-${token.id}`}
                                disabled={saving}
                                onClick={() => setPendingRevokeId(token.id)}
                              >
                                {message(ADMIN_MSG.SCIM_REVOKE_TOKEN)}
                              </button>
                            </>
                          ),
                      },
                    ],
                  };
                })}
              />
            </>
          )}
        </>
      )}

      <section
        data-testid="scim-deactivated-section"
        aria-label={message(ADMIN_MSG.SCIM_DEACTIVATED_TITLE)}
      >
        <h3>{message(ADMIN_MSG.SCIM_DEACTIVATED_TITLE)}</h3>
        <p>{message(ADMIN_MSG.SCIM_DEACTIVATED_DESCRIPTION)}</p>
        {deactivatedLoading ? (
          <p data-testid="scim-deactivated-loading">{message(ADMIN_MSG.LOADING)}</p>
        ) : deactivated.length === 0 ? (
          <p data-testid="scim-deactivated-empty">{message(ADMIN_MSG.SCIM_DEACTIVATED_EMPTY)}</p>
        ) : (
          <SimpleCatalogTable
            tableTestId="scim-deactivated-table"
            tableAriaLabel={message(ADMIN_MSG.SCIM_DEACTIVATED_TITLE)}
            rowTestId="scim-deactivated-row"
            columns={[
              message(ADMIN_MSG.SSO_COL_NAME),
              { label: "", ariaLabel: message(ADMIN_MSG.SCIM_REACTIVATE_USER) },
            ]}
            rows={deactivated.map(
              (entry): SimpleCatalogRow => ({
                key: entry.userName,
                testId: `scim-deactivated-row-${entry.userName}`,
                cells: [
                  entry.userName,
                  {
                    content:
                      pendingReactivateName === entry.userName ? (
                        <>
                          <span data-testid={`scim-reactivate-prompt-${entry.userName}`}>
                            {fillPlaceholders(message(ADMIN_MSG.SCIM_REACTIVATE_PROMPT), [
                              entry.userName,
                            ])}
                          </span>{" "}
                          <button
                            type="button"
                            data-testid={`scim-reactivate-confirm-${entry.userName}`}
                            disabled={saving}
                            onClick={() => void onReactivate(entry.userName)}
                          >
                            {message(ADMIN_MSG.SCIM_REACTIVATE_USER)}
                          </button>{" "}
                          <button
                            type="button"
                            data-testid={`scim-reactivate-cancel-${entry.userName}`}
                            onClick={() => setPendingReactivateName(null)}
                          >
                            {message(ADMIN_MSG.CANCEL)}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          data-testid={`scim-reactivate-${entry.userName}`}
                          disabled={saving}
                          onClick={() => setPendingReactivateName(entry.userName)}
                        >
                          {message(ADMIN_MSG.SCIM_REACTIVATE_USER)}
                        </button>
                      ),
                  },
                ],
              }),
            )}
          />
        )}
      </section>
    </section>
  );
};
