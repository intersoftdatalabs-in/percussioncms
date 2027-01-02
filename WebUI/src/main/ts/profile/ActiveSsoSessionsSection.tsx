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

import React, { useCallback, useEffect, useState } from "react";
import {
  isStepUpRequiredError,
  listMySsoSessions,
  revokeAllMySsoSessions,
  revokeMySsoSession,
  type MfaActionResult,
  type MfaStepUpResponse,
  type MySsoSessionListResponse,
  type MySsoSessionSummary,
} from "../api/auth";
import { formatApiError, isSessionRedirectError } from "../api/client";
import { i18nKeyAttr } from "../i18n/i18nDom";
import { message } from "../i18n/message";
import { InlineStepUpPrompt } from "./InlineStepUpPrompt";
import { PROFILE_MSG } from "./messages";
import styles from "./SecuritySection.module.css";

export interface ActiveSsoSessionsSectionProps {
  /** Optional test doubles — defaults to live REST. */
  loadSessions?: () => Promise<MySsoSessionListResponse>;
  revokeAll?: () => Promise<MfaActionResult>;
  revokeSession?: (registrationIdHashPrefix: string) => Promise<MfaActionResult>;
  verifyStepUp?: (
    code: string,
    recoveryCode?: boolean,
  ) => Promise<MfaStepUpResponse>;
}

type PendingStepUp =
  | { kind: "all" }
  | { kind: "session"; handle: string };

type LoadState =
  | { status: "loading" }
  | { status: "error"; messageText: string }
  | {
      status: "ready";
      sessions: MySsoSessionSummary[];
      passkeyAvailable: boolean;
    };

function formatIssuedAt(epochMs: number | null): string | null {
  if (typeof epochMs !== "number" || !Number.isFinite(epochMs) || epochMs <= 0) {
    return null;
  }
  const date = new Date(epochMs);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

function sessionKey(session: MySsoSessionSummary, index: number): string {
  return `${session.protocol}\u0000${session.providerId}\u0000${session.registrationIdHashPrefix}\u0000${session.createdAtEpochMs ?? ""}\u0000${index}`;
}

/**
 * Self-service active SSO sessions, single-session revoke, and "Sign out
 * everywhere" (#9909 / #9951, parent #8977). Lists the signed-in user's own SSO
 * sessions (metadata only — never secrets, tokens, raw IdP subjects, or full
 * registration hashes), revokes one selected session after inline confirmation
 * (sibling sessions stay signed in), and revokes them all after inline
 * confirmation, prompting inline for step-up MFA when the server answers
 * HTTP 428.
 */
export function ActiveSsoSessionsSection({
  loadSessions = listMySsoSessions,
  revokeAll = revokeAllMySsoSessions,
  revokeSession = revokeMySsoSession,
  verifyStepUp,
}: ActiveSsoSessionsSectionProps = {}): React.ReactElement {
  const [loadState, setLoadState] = useState<LoadState>({ status: "loading" });
  const [confirming, setConfirming] = useState(false);
  const [confirmingHandle, setConfirmingHandle] = useState<string | null>(null);
  const [pendingStepUp, setPendingStepUp] = useState<PendingStepUp | null>(null);
  const [busy, setBusy] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadState({ status: "loading" });
    setConfirming(false);
    setConfirmingHandle(null);
    setErrorMsg(null);
    try {
      const res = await loadSessions();
      setLoadState({
        status: "ready",
        sessions: res.sessions,
        passkeyAvailable: res.passkeyAvailable,
      });
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      setLoadState({
        status: "error",
        messageText: formatApiError(
          err,
          message(PROFILE_MSG.SSO_SESSIONS_LOAD_ERROR),
        ),
      });
    }
  }, [loadSessions]);

  useEffect(() => {
    void load();
  }, [load]);

  const executeRevokeAll = async (): Promise<void> => {
    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await revokeAll();
      setSuccessMsg(message(PROFILE_MSG.SSO_SESSIONS_REVOKED_SUCCESS));
      setConfirming(false);
      setPendingStepUp(null);
      // The server bumped SESSION_VERSION, so this browser session ends on its
      // next request; clear the list locally instead of re-fetching (a fetch
      // would immediately redirect to the login page and hide the outcome).
      setLoadState((prev) =>
        prev.status === "ready" ? { ...prev, sessions: [] } : prev,
      );
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (isStepUpRequiredError(err)) {
        setConfirming(false);
        setPendingStepUp({ kind: "all" });
      } else {
        setErrorMsg(formatApiError(err, message(PROFILE_MSG.SSO_SESSIONS_ERROR)));
      }
    } finally {
      setBusy(false);
    }
  };

  const executeRevokeSession = async (handle: string): Promise<void> => {
    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await revokeSession(handle);
      setSuccessMsg(message(PROFILE_MSG.SSO_SESSION_REVOKED_SUCCESS));
      setConfirmingHandle(null);
      setPendingStepUp(null);
      // Only the selected session ends: drop just that row and keep the
      // sibling sessions rendered.
      setLoadState((prev) =>
        prev.status === "ready"
          ? {
              ...prev,
              sessions: prev.sessions.filter(
                (session) => session.registrationIdHashPrefix !== handle,
              ),
            }
          : prev,
      );
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (isStepUpRequiredError(err)) {
        setConfirmingHandle(null);
        setPendingStepUp({ kind: "session", handle });
      } else {
        setErrorMsg(formatApiError(err, message(PROFILE_MSG.SSO_SESSION_ERROR)));
      }
    } finally {
      setBusy(false);
    }
  };

  const onStepUpVerified = async (): Promise<void> => {
    const pending = pendingStepUp;
    setPendingStepUp(null);
    if (pending?.kind === "session") {
      await executeRevokeSession(pending.handle);
    } else {
      await executeRevokeAll();
    }
  };

  return (
    <section
      className={styles.root}
      data-testid="perc-profile-sso-sessions"
      aria-busy={loadState.status === "loading"}
    >
      <div className={styles.externalBox}>
        <p
          data-testid="perc-profile-sso-sessions-title"
          {...i18nKeyAttr(PROFILE_MSG.SSO_SESSIONS_TITLE)}
        >
          <strong>{message(PROFILE_MSG.SSO_SESSIONS_TITLE)}</strong>
        </p>
        <p {...i18nKeyAttr(PROFILE_MSG.SSO_SESSIONS_BODY)}>
          {message(PROFILE_MSG.SSO_SESSIONS_BODY)}
        </p>

        {loadState.status === "loading" ? (
          <p
            className={styles.muted}
            {...i18nKeyAttr(PROFILE_MSG.SSO_SESSIONS_LOADING)}
          >
            {message(PROFILE_MSG.SSO_SESSIONS_LOADING)}
          </p>
        ) : null}

        {loadState.status === "error" ? (
          <div role="alert">
            <p data-testid="perc-profile-sso-sessions-load-error">
              {loadState.messageText}
            </p>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => void load()}
              data-testid="perc-profile-sso-sessions-retry"
              {...i18nKeyAttr(PROFILE_MSG.SECURITY_RETRY)}
            >
              {message(PROFILE_MSG.SECURITY_RETRY)}
            </button>
          </div>
        ) : null}

        {loadState.status === "ready" ? (
          <>
            {loadState.sessions.length === 0 ? (
              <p
                className={styles.muted}
                data-testid="perc-profile-sso-sessions-empty"
                {...i18nKeyAttr(PROFILE_MSG.SSO_SESSIONS_EMPTY)}
              >
                {message(PROFILE_MSG.SSO_SESSIONS_EMPTY)}
              </p>
            ) : (
              <ul data-testid="perc-profile-sso-sessions-list">
                {loadState.sessions.map((session, index) => {
                  const issuedAt = formatIssuedAt(session.createdAtEpochMs);
                  const handle = session.registrationIdHashPrefix;
                  const isConfirming = !!handle && confirmingHandle === handle;
                  return (
                    <li
                      key={sessionKey(session, index)}
                      data-testid="perc-profile-sso-session-item"
                    >
                      <span>
                        {session.providerId}
                        {session.protocol ? ` (${session.protocol})` : ""}
                        {issuedAt
                          ? ` — ${message(PROFILE_MSG.SSO_SESSIONS_ISSUED_AT).replace("{0}", issuedAt)}`
                          : ""}
                      </span>
                      {handle ? (
                        isConfirming ? (
                          <span className={styles.actions}>
                            <span
                              className={styles.hint}
                              data-testid={`perc-profile-sso-session-confirm-text-${index}`}
                              {...i18nKeyAttr(PROFILE_MSG.SSO_SESSION_CONFIRM)}
                            >
                              {message(PROFILE_MSG.SSO_SESSION_CONFIRM)}
                            </span>
                            <button
                              type="button"
                              className={styles.dangerButton}
                              disabled={busy}
                              aria-busy={busy}
                              onClick={() => void executeRevokeSession(handle)}
                              data-testid={`perc-profile-sso-session-revoke-confirm-${index}`}
                              {...i18nKeyAttr(PROFILE_MSG.SSO_SESSION_REVOKE_CONFIRM)}
                            >
                              {message(PROFILE_MSG.SSO_SESSION_REVOKE_CONFIRM)}
                            </button>
                            <button
                              type="button"
                              className={styles.secondaryButton}
                              disabled={busy}
                              onClick={() => setConfirmingHandle(null)}
                              data-testid={`perc-profile-sso-session-revoke-cancel-${index}`}
                              {...i18nKeyAttr(PROFILE_MSG.PASSKEYS_CANCEL)}
                            >
                              {message(PROFILE_MSG.PASSKEYS_CANCEL)}
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className={styles.secondaryButton}
                            disabled={busy}
                            onClick={() => {
                              setErrorMsg(null);
                              setSuccessMsg(null);
                              setConfirming(false);
                              setConfirmingHandle(handle);
                            }}
                            data-testid={`perc-profile-sso-session-revoke-${index}`}
                            {...i18nKeyAttr(PROFILE_MSG.SSO_SESSION_REVOKE)}
                          >
                            {message(PROFILE_MSG.SSO_SESSION_REVOKE)}
                          </button>
                        )
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}

            {confirming ? (
              <div className={styles.actions}>
                <p
                  className={styles.hint}
                  data-testid="perc-profile-sso-sessions-confirm-text"
                  {...i18nKeyAttr(PROFILE_MSG.SSO_SESSIONS_CONFIRM)}
                >
                  {message(PROFILE_MSG.SSO_SESSIONS_CONFIRM)}
                </p>
                <button
                  type="button"
                  className={styles.dangerButton}
                  disabled={busy}
                  aria-busy={busy}
                  onClick={() => void executeRevokeAll()}
                  data-testid="perc-profile-sso-sessions-revoke-all-confirm"
                  {...i18nKeyAttr(PROFILE_MSG.SSO_SESSIONS_SIGN_OUT_ALL)}
                >
                  {message(PROFILE_MSG.SSO_SESSIONS_SIGN_OUT_ALL)}
                </button>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  disabled={busy}
                  onClick={() => setConfirming(false)}
                  data-testid="perc-profile-sso-sessions-revoke-cancel"
                  {...i18nKeyAttr(PROFILE_MSG.PASSKEYS_CANCEL)}
                >
                  {message(PROFILE_MSG.PASSKEYS_CANCEL)}
                </button>
              </div>
            ) : (
              <button
                type="button"
                className={styles.dangerButton}
                disabled={busy}
                aria-busy={busy}
                onClick={() => {
                  setErrorMsg(null);
                  setSuccessMsg(null);
                  setConfirming(true);
                }}
                data-testid="perc-profile-sso-sessions-revoke-all"
                {...i18nKeyAttr(PROFILE_MSG.SSO_SESSIONS_SIGN_OUT_ALL)}
              >
                {message(PROFILE_MSG.SSO_SESSIONS_SIGN_OUT_ALL)}
              </button>
            )}

            {pendingStepUp ? (
              <InlineStepUpPrompt
                testIdPrefix="perc-profile-sso-sessions-stepup"
                passkeyAvailable={loadState.passkeyAvailable}
                verifyStepUp={verifyStepUp}
                onVerified={onStepUpVerified}
                onCancel={() => setPendingStepUp(null)}
              />
            ) : null}
          </>
        ) : null}

        {successMsg ? (
          <p
            className={styles.success}
            role="status"
            data-testid="perc-profile-sso-sessions-success"
          >
            {successMsg}
          </p>
        ) : null}
        {errorMsg ? (
          <p
            className={styles.formError}
            role="alert"
            data-testid="perc-profile-sso-sessions-error"
          >
            {errorMsg}
          </p>
        ) : null}
      </div>
    </section>
  );
}
