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
import {
  fetchScimAdminConfig,
  generateScimToken,
  isScimForbiddenError,
  revokePreviousScimToken,
  revokeScimToken,
  scimBaseUrl,
  scimDiscoveryUrls,
  setScimEnabled,
} from "../../api/scim/scimApi";
import type { ScimAdminConfig } from "../../api/scim/types";
import { message } from "../../i18n/message";
import { ADMIN_MSG } from "../messages";

/**
 * Admin → SSO Providers tab, SCIM 2.0 panel (#9124, parent #8977).
 *
 * <p>Enables/disables SCIM provisioning, displays the copyable SCIM base URL plus the RFC 7644
 * discovery endpoint URLs (ServiceProviderConfig, ResourceTypes, Schemas, #9194) for the identity
 * provider, and generates/rotates/revokes the bearer token. The token plaintext is shown exactly
 * once (on generate/rotate) and never rendered again; the server stores only its hash.
 *
 * <p>Expiry and zero-downtime rotation (#9239): optional expiry-days and overlap-grace inputs on
 * generate, an expiry timestamp with near-expiry/expired warning states, an overlap countdown
 * for the previous token, and a revoke-previous control that ends the grace window early.
 */

/** Milliseconds in one day — the near-expiry warning window for the primary token (#9239). */
const EXPIRING_SOON_MS = 7 * 24 * 60 * 60 * 1000;

function parseOptionalInt(value: string): number | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  // Number() parses the complete numeric input (e.g. "1e2" -> 100); parseInt would silently
  // truncate it to 1 and issue a token with the wrong lifetime/grace (Codex review, #9239).
  const parsed = Number(trimmed);
  return Number.isInteger(parsed) ? parsed : undefined;
}

function fillPlaceholders(template: string, values: string[]): string {
  return values.reduce(
    (text, value, index) => text.replace(`{${index}}`, value),
    template,
  );
}
export const ScimProvisioningSection: React.FC = () => {
  const [config, setConfig] = useState<ScimAdminConfig | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState<boolean>(false);
  const [enabledDraft, setEnabledDraft] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [pendingRevoke, setPendingRevoke] = useState<boolean>(false);
  const [pendingRevokePrevious, setPendingRevokePrevious] = useState<boolean>(false);
  const [freshToken, setFreshToken] = useState<string | null>(null);
  const [expiresInDaysDraft, setExpiresInDaysDraft] = useState<string>("");
  const [overlapMinutesDraft, setOverlapMinutesDraft] = useState<string>("");
  // Native number inputs report badInput for incomplete entries such as "1e" or "-" while
  // exposing an empty value; read the live validity at submit so an incomplete draft is never
  // mistaken for blank (Codex review, #9239).
  const expiresInputRef = useRef<HTMLInputElement | null>(null);
  const overlapInputRef = useRef<HTMLInputElement | null>(null);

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

  useEffect(() => {
    void load();
  }, [load]);

  // Tick every 30s so the overlap countdown and expiry warning states stay current while the
  // panel remains open (Codex review, #9239); renders recompute from nowTick below.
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
      report(err);
    } finally {
      setSaving(false);
    }
  };

  const onGenerate = async (): Promise<void> => {
    // Reject nonempty invalid drafts instead of silently omitting them: a fractional or
    // out-of-range expiry would otherwise create a never-expiring token, and an invalid
    // overlap would silently invalidate the previous token immediately (Codex review, #9239).
    // Bounds mirror the server-side validation in ScimAdminAdaptor.
    const expiresInDays = parseOptionalInt(expiresInDaysDraft);
    const overlapMinutes = parseOptionalInt(overlapMinutesDraft);
    const draftsInvalid =
      expiresInputRef.current?.validity.badInput === true ||
      overlapInputRef.current?.validity.badInput === true ||
      (expiresInDaysDraft.trim() !== "" &&
        (expiresInDays === undefined || expiresInDays < 1 || expiresInDays > 3650)) ||
      (overlapMinutesDraft.trim() !== "" &&
        (overlapMinutes === undefined || overlapMinutes < 0 || overlapMinutes > 10080));
    if (draftsInvalid) {
      setError(message(ADMIN_MSG.ERROR_GENERIC));
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    setPendingRevoke(false);
    setPendingRevokePrevious(false);
    try {
      const issued = await generateScimToken({ expiresInDays, overlapMinutes });
      setFreshToken(issued.token);
      setNotice(message(ADMIN_MSG.SCIM_TOKEN_GENERATED));
      await load();
    } catch (err) {
      report(err);
    } finally {
      setSaving(false);
    }
  };

  const onRevokePrevious = async (): Promise<void> => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await revokePreviousScimToken();
      setPendingRevokePrevious(false);
      setNotice(message(ADMIN_MSG.SCIM_PREVIOUS_TOKEN_REVOKED));
      await load();
    } catch (err) {
      report(err);
    } finally {
      setSaving(false);
    }
  };

  const onRevoke = async (): Promise<void> => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await revokeScimToken();
      setPendingRevoke(false);
      setFreshToken(null);
      setNotice(message(ADMIN_MSG.SCIM_TOKEN_REVOKED));
      await load();
    } catch (err) {
      report(err);
    } finally {
      setSaving(false);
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
  const expiryMs = config?.tokenExpiresAt ? Date.parse(config.tokenExpiresAt) : Number.NaN;
  const tokenExpired = !Number.isNaN(expiryMs) && expiryMs <= nowMs;
  const tokenExpiringSoon =
    !Number.isNaN(expiryMs) && !tokenExpired && expiryMs - nowMs <= EXPIRING_SOON_MS;
  const previousExpiryMs = config?.previousTokenExpiresAt
    ? Date.parse(config.previousTokenExpiresAt)
    : Number.NaN;
  const previousMinutesRemaining = Number.isNaN(previousExpiryMs)
    ? null
    : Math.max(0, Math.ceil((previousExpiryMs - nowMs) / 60000));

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

          <p>
            <span>{message(ADMIN_MSG.SCIM_TOKEN_STATUS)}: </span>
            <span data-testid="scim-token-status">
              {config?.tokenConfigured
                ? message(ADMIN_MSG.SCIM_TOKEN_CONFIGURED)
                : message(ADMIN_MSG.SCIM_TOKEN_MISSING)}
            </span>
            {config?.tokenConfigured && config.tokenCreatedAt ? (
              <span data-testid="scim-token-created">
                {" "}
                {message(ADMIN_MSG.SCIM_TOKEN_CREATED).replace(
                  "{0}",
                  config.tokenCreatedAt,
                )}
              </span>
            ) : null}
            {config?.tokenConfigured && config.tokenExpiresAt ? (
              <span data-testid="scim-token-expires">
                {" "}
                {message(ADMIN_MSG.SCIM_TOKEN_EXPIRES_AT).replace(
                  "{0}",
                  config.tokenExpiresAt,
                )}
              </span>
            ) : null}
            {tokenExpired ? (
              <span role="alert" data-testid="scim-token-expired">
                {" "}
                {message(ADMIN_MSG.SCIM_TOKEN_EXPIRED)}
              </span>
            ) : tokenExpiringSoon ? (
              <span role="alert" data-testid="scim-token-expiry-warning">
                {" "}
                {message(ADMIN_MSG.SCIM_TOKEN_EXPIRING_SOON)}
              </span>
            ) : null}
          </p>

          {config?.previousTokenConfigured &&
          config.previousTokenExpiresAt &&
          !Number.isNaN(previousExpiryMs) &&
          previousExpiryMs > nowMs ? (
            <p>
              <span data-testid="scim-previous-token-valid-until">
                {fillPlaceholders(message(ADMIN_MSG.SCIM_PREVIOUS_TOKEN_VALID_UNTIL), [
                  config.previousTokenExpiresAt,
                  String(previousMinutesRemaining ?? 0),
                ])}
              </span>{" "}
              {pendingRevokePrevious ? (
                <>
                  <span data-testid="scim-revoke-previous-prompt">
                    {message(ADMIN_MSG.SCIM_REVOKE_PREVIOUS_PROMPT)}
                  </span>{" "}
                  <button
                    type="button"
                    data-testid="scim-revoke-previous-confirm"
                    disabled={saving}
                    onClick={() => void onRevokePrevious()}
                  >
                    {message(ADMIN_MSG.SCIM_REVOKE_PREVIOUS_TOKEN)}
                  </button>{" "}
                  <button
                    type="button"
                    data-testid="scim-revoke-previous-cancel"
                    onClick={() => setPendingRevokePrevious(false)}
                  >
                    {message(ADMIN_MSG.CANCEL)}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  data-testid="scim-revoke-previous-token"
                  disabled={saving}
                  onClick={() => setPendingRevokePrevious(true)}
                >
                  {message(ADMIN_MSG.SCIM_REVOKE_PREVIOUS_TOKEN)}
                </button>
              )}
            </p>
          ) : null}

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
              {message(ADMIN_MSG.SCIM_EXPIRES_IN_DAYS)}{" "}
              <input
                ref={expiresInputRef}
                type="number"
                min="1"
                data-testid="scim-expires-in-days"
                value={expiresInDaysDraft}
                onChange={(e) => setExpiresInDaysDraft(e.target.value)}
              />
            </label>{" "}
            <label>
              {message(ADMIN_MSG.SCIM_OVERLAP_MINUTES)}{" "}
              <input
                ref={overlapInputRef}
                type="number"
                min="0"
                data-testid="scim-overlap-minutes"
                value={overlapMinutesDraft}
                onChange={(e) => setOverlapMinutesDraft(e.target.value)}
              />
            </label>
          </p>

          <p>
            <button
              type="button"
              data-testid="scim-generate-token"
              disabled={saving}
              onClick={() => void onGenerate()}
            >
              {config?.tokenConfigured
                ? message(ADMIN_MSG.SCIM_ROTATE_TOKEN)
                : message(ADMIN_MSG.SCIM_GENERATE_TOKEN)}
            </button>{" "}
            {config?.tokenConfigured &&
              (pendingRevoke ? (
                <>
                  <span data-testid="scim-revoke-prompt">
                    {message(ADMIN_MSG.SCIM_REVOKE_PROMPT)}
                  </span>{" "}
                  <button
                    type="button"
                    data-testid="scim-revoke-confirm"
                    disabled={saving}
                    onClick={() => void onRevoke()}
                  >
                    {message(ADMIN_MSG.SCIM_REVOKE_TOKEN)}
                  </button>{" "}
                  <button
                    type="button"
                    data-testid="scim-revoke-cancel"
                    onClick={() => setPendingRevoke(false)}
                  >
                    {message(ADMIN_MSG.CANCEL)}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  data-testid="scim-revoke-token"
                  disabled={saving}
                  onClick={() => setPendingRevoke(true)}
                >
                  {message(ADMIN_MSG.SCIM_REVOKE_TOKEN)}
                </button>
              ))}
          </p>
        </>
      )}
    </section>
  );
};
