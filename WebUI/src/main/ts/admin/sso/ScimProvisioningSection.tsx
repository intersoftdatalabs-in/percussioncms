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

import React, { useCallback, useEffect, useState } from "react";
import { formatApiError, isSessionRedirectError } from "../../api/client";
import {
  fetchScimAdminConfig,
  generateScimToken,
  isScimForbiddenError,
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
 */
export const ScimProvisioningSection: React.FC = () => {
  const [config, setConfig] = useState<ScimAdminConfig | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState<boolean>(false);
  const [enabledDraft, setEnabledDraft] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [pendingRevoke, setPendingRevoke] = useState<boolean>(false);
  const [freshToken, setFreshToken] = useState<string | null>(null);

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
    setSaving(true);
    setError(null);
    setNotice(null);
    setPendingRevoke(false);
    try {
      const issued = await generateScimToken();
      setFreshToken(issued.token);
      setNotice(message(ADMIN_MSG.SCIM_TOKEN_GENERATED));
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
          </p>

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
