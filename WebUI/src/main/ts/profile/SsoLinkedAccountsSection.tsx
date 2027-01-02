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
import {
  getMyMfaStatus,
  isStepUpRequiredError,
  verifyMfaStepUp,
  type MfaStepUpResponse,
} from "../api/auth";
import { formatApiError, isSessionRedirectError } from "../api/client";
import { withCmsContextPrefix } from "../api/paths";
import {
  buildSsoLinkHref,
  sanitizeSsoProviders,
} from "../api/sso/ssoProviders";
import {
  fetchMySsoLinks,
  unlinkMySsoLink,
  type SsoAccountLink,
} from "../api/sso/ssoAccountLinksApi";
import { i18nKeyAttr } from "../i18n/i18nDom";
import { message } from "../i18n/message";
import type { LoginSsoProvider } from "../login/types";
import { InlineStepUpPrompt } from "./InlineStepUpPrompt";
import { PROFILE_MSG } from "./messages";
import styles from "./SecuritySection.module.css";

export interface SsoLinkedAccountsSectionProps {
  /** Optional test doubles — defaults to live REST/public provider listing. */
  loadLinks?: () => Promise<SsoAccountLink[]>;
  unlinkLink?: (providerId: string, subject: string) => Promise<void>;
  loadProviders?: () => Promise<LoginSsoProvider[]>;
  verifyStepUp?: (
    code: string,
    recoveryCode?: boolean,
  ) => Promise<MfaStepUpResponse>;
}

type LoadState =
  | { status: "loading" }
  | { status: "error"; messageText: string }
  | {
      status: "ready";
      links: SsoAccountLink[];
      providers: LoginSsoProvider[];
    };

async function loadPublicProviders(): Promise<LoginSsoProvider[]> {
  try {
    const res = await fetch(withCmsContextPrefix("/auth/sso/providers"), {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      return [];
    }
    return sanitizeSsoProviders(await res.json());
  } catch {
    return [];
  }
}

function linkKey(providerId: string, subject: string): string {
  return `${providerId}\u0000${subject}`;
}

function formatLinkedAt(epochMs: number | undefined): string | null {
  if (typeof epochMs !== "number" || !Number.isFinite(epochMs) || epochMs <= 0) {
    return null;
  }
  const date = new Date(epochMs);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

/**
 * Profile SSO account linking (#8981). Lists the signed-in user's own links, starts
 * explicit linking handshakes (authenticated-session + IdP proof on the server), and
 * unlinks with an inline confirmation. Never renders another user's links.
 *
 * <p>Unlinking requires recent MFA step-up when the user has an enrolled factor (#9912,
 * parent #8977): an HTTP 428 {@code STEP_UP_REQUIRED} response opens the inline step-up
 * prompt (with the passkey option when the user has a passkey) and retries the unlink
 * once verification succeeds.
 */
export function SsoLinkedAccountsSection({
  loadLinks = fetchMySsoLinks,
  unlinkLink = unlinkMySsoLink,
  loadProviders = loadPublicProviders,
  verifyStepUp = verifyMfaStepUp,
}: SsoLinkedAccountsSectionProps = {}): React.ReactElement {
  const [loadState, setLoadState] = useState<LoadState>({ status: "loading" });
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingStepUpLink, setPendingStepUpLink] =
    useState<SsoAccountLink | null>(null);
  const [stepUpPasskeyAvailable, setStepUpPasskeyAvailable] =
    useState<boolean>(false);

  // Passkey availability for the inline step-up prompt (#9912, matching #9777):
  // fetched lazily when the prompt opens so passkey-only users see the passkey
  // verification action instead of only TOTP/recovery-code entry.
  useEffect(() => {
    if (!pendingStepUpLink) {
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
  }, [pendingStepUpLink]);

  const load = useCallback(async () => {
    setLoadState({ status: "loading" });
    setActionError(null);
    setConfirmKey(null);
    setPendingStepUpLink(null);
    try {
      const [links, providers] = await Promise.all([loadLinks(), loadProviders()]);
      setLoadState({ status: "ready", links, providers });
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      setLoadState({
        status: "error",
        messageText: formatApiError(
          err,
          message(PROFILE_MSG.SSO_LINKS_LOAD_ERROR),
        ),
      });
    }
  }, [loadLinks, loadProviders]);

  useEffect(() => {
    void load();
  }, [load]);

  const executeUnlink = async (link: SsoAccountLink): Promise<void> => {
    const key = linkKey(link.providerId, link.subject);
    setBusyKey(key);
    setActionError(null);
    try {
      await unlinkLink(link.providerId, link.subject);
      setConfirmKey(null);
      setPendingStepUpLink(null);
      await load();
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (isStepUpRequiredError(err)) {
        setConfirmKey(null);
        setPendingStepUpLink(link);
        return;
      }
      setActionError(
        formatApiError(err, message(PROFILE_MSG.SSO_LINKS_ERROR)),
      );
    } finally {
      setBusyKey(null);
    }
  };

  const onUnlink = async (link: SsoAccountLink): Promise<void> => {
    const key = linkKey(link.providerId, link.subject);
    if (confirmKey !== key) {
      setConfirmKey(key);
      return;
    }
    setConfirmKey(null);
    await executeUnlink(link);
  };

  const onStepUpVerified = async (): Promise<void> => {
    const link = pendingStepUpLink;
    setPendingStepUpLink(null);
    if (link) {
      await executeUnlink(link);
    }
  };

  return (
    <section
      className={styles.root}
      data-testid="perc-profile-sso-links"
      aria-busy={loadState.status === "loading"}
    >
      <div className={styles.externalBox}>
        <p
          data-testid="perc-profile-sso-links-title"
          {...i18nKeyAttr(PROFILE_MSG.SSO_LINKS_TITLE)}
        >
          <strong>{message(PROFILE_MSG.SSO_LINKS_TITLE)}</strong>
        </p>
        <p {...i18nKeyAttr(PROFILE_MSG.SSO_LINKS_BODY)}>
          {message(PROFILE_MSG.SSO_LINKS_BODY)}
        </p>
        {loadState.status === "loading" ? (
          <p className={styles.muted} {...i18nKeyAttr(PROFILE_MSG.SSO_LINKS_LOADING)}>
            {message(PROFILE_MSG.SSO_LINKS_LOADING)}
          </p>
        ) : null}
        {loadState.status === "error" ? (
          <div role="alert">
            <p data-testid="perc-profile-sso-links-load-error">
              {loadState.messageText}
            </p>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => void load()}
              data-testid="perc-profile-sso-links-retry"
              {...i18nKeyAttr(PROFILE_MSG.SECURITY_RETRY)}
            >
              {message(PROFILE_MSG.SECURITY_RETRY)}
            </button>
          </div>
        ) : null}
        {actionError ? (
          <p role="alert" data-testid="perc-profile-sso-links-action-error">
            {actionError}
          </p>
        ) : null}
        {loadState.status === "ready" ? (
          <>
            {loadState.links.length === 0 ? (
              <p {...i18nKeyAttr(PROFILE_MSG.SSO_LINKS_EMPTY)}>
                {message(PROFILE_MSG.SSO_LINKS_EMPTY)}
              </p>
            ) : (
              <ul>
                {loadState.links.map((link) => {
                  const key = linkKey(link.providerId, link.subject);
                  const linkedAt = formatLinkedAt(link.linkedAtEpochMs);
                  return (
                    <li key={key}>
                      <span data-testid={`perc-profile-sso-link-row-${link.providerId}`}>
                        {link.providerId}
                        {link.providerType ? ` (${link.providerType})` : ""} —{" "}
                        {link.subject}
                        {linkedAt
                          ? ` · ${message(PROFILE_MSG.SSO_LINKS_LINKED_AT).replace("{0}", linkedAt)}`
                          : ""}
                      </span>{" "}
                      <button
                        type="button"
                        className={styles.secondaryButton}
                        disabled={busyKey === key}
                        aria-busy={busyKey === key}
                        onClick={() => void onUnlink(link)}
                        data-testid={`perc-profile-sso-unlink-${link.providerId}`}
                        {...i18nKeyAttr(
                          confirmKey === key
                            ? PROFILE_MSG.SSO_UNLINK_CONFIRM
                            : PROFILE_MSG.SSO_UNLINK_ACTION,
                        )}
                      >
                        {message(
                          confirmKey === key
                            ? PROFILE_MSG.SSO_UNLINK_CONFIRM
                            : PROFILE_MSG.SSO_UNLINK_ACTION,
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {loadState.providers
              .filter(
                (provider) =>
                  !loadState.links.some(
                    (link) =>
                      link.providerId.toLowerCase() ===
                      provider.id.toLowerCase(),
                  ),
              )
              .map((provider) => (
                <p key={provider.id}>
                  <a
                    href={buildSsoLinkHref(provider.id, provider.type)}
                    data-testid={`perc-profile-sso-link-${provider.id}`}
                    {...i18nKeyAttr(PROFILE_MSG.SSO_LINK_ACTION)}
                  >
                    {message(PROFILE_MSG.SSO_LINK_ACTION)} {provider.displayName}
                  </a>
                </p>
              ))}
          </>
        ) : null}
        {pendingStepUpLink ? (
          <InlineStepUpPrompt
            testIdPrefix="perc-profile-sso-links-stepup"
            passkeyAvailable={stepUpPasskeyAvailable}
            verifyStepUp={verifyStepUp}
            onVerified={onStepUpVerified}
            onCancel={() => setPendingStepUpLink(null)}
          />
        ) : null}
      </div>
    </section>
  );
}
