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
import {
  AuthReadinessForbiddenError,
  downloadAuthReadinessExport,
  exportAuthReadiness,
  fetchAdminUserFactors,
  fetchAdminUserPolicy,
  fetchAdminUserSsoLinks,
  fetchAdminUserSsoSessions,
  fetchAuthReadinessReport,
  getMyMfaStatus,
  initiateAdminRecovery,
  isStepUpRequiredError,
  resetAdminUserTotp,
  revokeAdminUserPasskey,
  revokeAdminUserTrustedDevice,
  revokeAdminUserSsoSession,
  revokeAllAdminUserSsoSessions,
  revokeAllAdminUserTrustedDevices,
  sendAuthMailTest,
  StepUpRequiredError,
  updateAdminUserPolicy,
  unlinkAdminUserSsoLink,
  type AdminRecoveryResponse,
  type AdminSsoSessionSummary,
  type AdminUserFactorsResponse,
  type AdminUserPolicy,
  type AdminUserSsoLink,
  type AuthCheckStatus,
  type AuthMailTestResult,
  type AuthReadinessExportFormat,
  type AuthReadinessReport,
  type MfaActionResult,
} from "../../api/auth";
import { formatApiError, isSessionRedirectError } from "../../api/client";
import { message } from "../../i18n/message";
import { InlineStepUpPrompt } from "../../profile/InlineStepUpPrompt";
import { ADMIN_MSG } from "../messages";
import { SimpleCatalogTable } from "../../components/CatalogTable";

const ISSUE_FILTER_OPTIONS = [
  "ALL",
  "MISSING_EMAIL",
  "MALFORMED_EMAIL",
  "DUPLICATE_EMAIL",
  "UNVERIFIED_EMAIL",
  "NO_MFA_ENROLLED",
] as const;

/** Strict allowlist of per-account security policy values (#9400). */
const ACCOUNT_POLICY_OPTIONS = [
  "INTERACTIVE_MFA_REQUIRED",
  "SSO_EXTERNAL_MFA",
  "NON_INTERACTIVE_SERVICE",
] as const;

/** Safe cohort-name shape enforced by the server (#9400). */
const COHORT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

function statusColors(status: AuthCheckStatus): { bg: string; fg: string; border: string } {
  switch (status) {
    case "PASS":
      return { bg: "#dcfce7", fg: "#166534", border: "#86efac" };
    case "FAIL":
      return { bg: "#fee2e2", fg: "#991b1b", border: "#fca5a5" };
    default:
      return { bg: "#fef3c7", fg: "#92400e", border: "#fcd34d" };
  }
}

function formatSsoLinkedAt(epochMs: number | null): string {
  if (epochMs == null || !Number.isFinite(epochMs) || epochMs <= 0) {
    return "—";
  }
  const date = new Date(epochMs);
  return Number.isNaN(date.getTime()) ? "—" : date.toISOString();
}

const StatusBadge: React.FC<{ status: AuthCheckStatus }> = ({ status }) => {
  const c = statusColors(status);
  return (
    <span
      style={{
        display: "inline-block",
        padding: "2px 8px",
        borderRadius: 9999,
        fontSize: 12,
        fontWeight: 600,
        backgroundColor: c.bg,
        color: c.fg,
        border: `1px solid ${c.border}`,
      }}
    >
      {status}
    </span>
  );
};

export interface AuthReadinessPanelProps {
  /**
   * Opens the SSO Providers admin tab (#9276). Optional so isolated panel renders (tests,
   * stories) still show the SSO health hint without shell navigation wiring.
   */
  onOpenSsoConfig?: () => void;
}

export const AuthReadinessPanel: React.FC<AuthReadinessPanelProps> = ({
  onOpenSsoConfig,
}) => {
  const [report, setReport] = useState<AuthReadinessReport | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [issueFilter, setIssueFilter] = useState<string>("ALL");
  const [exporting, setExporting] = useState<AuthReadinessExportFormat | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const [recipient, setRecipient] = useState<string>("");
  const [sendingTest, setSendingTest] = useState<boolean>(false);
  const [mailTestResult, setMailTestResult] = useState<AuthMailTestResult | null>(null);
  const [mailTestError, setMailTestError] = useState<string | null>(null);

  const [recoveryTarget, setRecoveryTarget] = useState<string>("");
  const [recoveryNote, setRecoveryNote] = useState<string>("");
  const [resetImmediately, setResetImmediately] = useState<boolean>(false);
  const [sendingRecovery, setSendingRecovery] = useState<boolean>(false);
  const [recoveryResult, setRecoveryResult] = useState<AdminRecoveryResponse | null>(null);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [recoveryStepUpOpen, setRecoveryStepUpOpen] = useState<boolean>(false);

  const [factorTarget, setFactorTarget] = useState<string>("");
  const [factors, setFactors] = useState<AdminUserFactorsResponse | null>(null);
  const [factorsLoading, setFactorsLoading] = useState<boolean>(false);
  const [factorError, setFactorError] = useState<string | null>(null);
  const [factorStatus, setFactorStatus] = useState<MfaActionResult | null>(null);
  const [pendingRevoke, setPendingRevoke] = useState<
    { userName: string; passkeyId: string } | null
  >(null);
  const [pendingTrustedRevoke, setPendingTrustedRevoke] = useState<
    { userName: string; deviceId: string } | null
  >(null);
  const [confirmRevokeAllTrusted, setConfirmRevokeAllTrusted] = useState<
    string | null
  >(null);
  const [confirmResetUser, setConfirmResetUser] = useState<string | null>(null);
  const [ssoLinks, setSsoLinks] = useState<AdminUserSsoLink[]>([]);
  const [ssoLinksError, setSsoLinksError] = useState<string | null>(null);
  const [pendingSsoUnlink, setPendingSsoUnlink] = useState<
    { userName: string; providerId: string; subject: string } | null
  >(null);
  const [ssoSessions, setSsoSessions] = useState<AdminSsoSessionSummary[]>([]);
  const [ssoSessionsError, setSsoSessionsError] = useState<string | null>(null);
  const [confirmSignOutAllSessions, setConfirmSignOutAllSessions] = useState<
    string | null
  >(null);
  const [confirmRevokeSession, setConfirmRevokeSession] = useState<
    { userName: string; handle: string } | null
  >(null);
  const [factorBusy, setFactorBusy] = useState<string | null>(null);
  const [factorStepUpAction, setFactorStepUpAction] = useState<
    | { type: "revoke"; userName: string; passkeyId: string }
    | { type: "resetTotp"; userName: string }
    | { type: "revokeTrustedDevice"; userName: string; deviceId: string }
    | { type: "revokeAllTrustedDevices"; userName: string }
    | {
        type: "policy";
        userName: string;
        accountPolicy: string;
        mfaEnforcementCohort: string;
        inspectSeq: number;
      }
    | { type: "unlinkSso"; userName: string; providerId: string; subject: string }
    | { type: "revokeAllSsoSessions"; userName: string }
    | { type: "revokeSsoSession"; userName: string; sessionHandle: string }
    | null
  >(null);
  const [adminPasskeyAvailable, setAdminPasskeyAvailable] = useState<boolean>(false);

  const [policy, setPolicy] = useState<AdminUserPolicy | null>(null);
  const [policyDraft, setPolicyDraft] = useState<{
    accountPolicy: string;
    mfaEnforcementCohort: string;
  }>({
    accountPolicy: "INTERACTIVE_MFA_REQUIRED",
    mfaEnforcementCohort: "",
  });
  const [policyDraftError, setPolicyDraftError] = useState<string | null>(null);
  const [confirmPolicySave, setConfirmPolicySave] = useState<boolean>(false);
  const [policyBusy, setPolicyBusy] = useState<boolean>(false);
  const [policyLoading, setPolicyLoading] = useState<boolean>(false);
  const [policyStatus, setPolicyStatus] = useState<string | null>(null);
  const [policyError, setPolicyError] = useState<string | null>(null);
  // Monotonic generation token so an overlapping inspect's policy response can
  // never overwrite the currently displayed user's editor (#9400 review).
  const inspectSeq = useRef<number>(0);

  // The acting administrator's own step-up prompt needs passkey availability so
  // passkey-only admins (no TOTP) can verify inline instead of hunting for a
  // recovery code (#9240 review). Fetched lazily when a prompt opens.
  useEffect(() => {
    if (!recoveryStepUpOpen && !factorStepUpAction) {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const status = await getMyMfaStatus();
        if (!cancelled) {
          setAdminPasskeyAvailable((status?.passkeyCount ?? 0) > 0);
        }
      } catch {
        if (!cancelled) {
          setAdminPasskeyAvailable(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [recoveryStepUpOpen, factorStepUpAction]);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAuthReadinessReport();
      setReport(data);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (err instanceof AuthReadinessForbiddenError) {
        setError(message(ADMIN_MSG.AUTH_READINESS_FORBIDDEN));
      } else {
        setError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const onExport = useCallback(
    async (format: AuthReadinessExportFormat): Promise<void> => {
      if (exporting) {
        return;
      }
      setExporting(format);
      setExportError(null);
      try {
        const result = await exportAuthReadiness(format);
        downloadAuthReadinessExport(result);
      } catch (err) {
        if (isSessionRedirectError(err)) {
          return;
        }
        if (err instanceof AuthReadinessForbiddenError) {
          setExportError(message(ADMIN_MSG.AUTH_READINESS_FORBIDDEN));
        } else {
          setExportError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
        }
      } finally {
        setExporting(null);
      }
    },
    [exporting],
  );

  const onSendTestEmail = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    const target = recipient.trim();
    if (!target) {
      setMailTestError("Recipient email address is required.");
      setMailTestResult(null);
      return;
    }
    setSendingTest(true);
    setMailTestError(null);
    setMailTestResult(null);
    try {
      const res = await sendAuthMailTest(target);
      setMailTestResult(res);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      setMailTestError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
    } finally {
      setSendingTest(false);
    }
  };

  const executeAdminRecovery = async (): Promise<void> => {
    const cleanTarget = recoveryTarget.trim();
    const cleanNote = recoveryNote.trim();
    if (!cleanTarget) {
      setRecoveryError("Target username is required.");
      setRecoveryResult(null);
      return;
    }
    if (cleanNote.length < 10) {
      setRecoveryError("Enter an identity verification note (at least 10 characters).");
      setRecoveryResult(null);
      return;
    }
    setSendingRecovery(true);
    setRecoveryError(null);
    setRecoveryResult(null);
    try {
      const res = await initiateAdminRecovery({
        targetUserName: cleanTarget,
        verificationNote: cleanNote,
        resetImmediately,
      });
      setRecoveryResult(res);
      setRecoveryNote("");
      await loadReport();
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (err instanceof StepUpRequiredError || isStepUpRequiredError(err)) {
        setRecoveryStepUpOpen(true);
      } else {
        setRecoveryError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
      }
    } finally {
      setSendingRecovery(false);
    }
  };

  const onSubmitRecovery = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    await executeAdminRecovery();
  };

  const onRecoveryStepUpVerified = async (): Promise<void> => {
    setRecoveryStepUpOpen(false);
    await executeAdminRecovery();
  };

  const inspectUserFactors = useCallback(async (userName: string): Promise<void> => {
    const cleanTarget = userName.trim();
    if (!cleanTarget) {
      setFactorError(message(ADMIN_MSG.AUTH_FACTOR_TARGET_REQUIRED));
      setFactors(null);
      return;
    }
    setFactorsLoading(true);
    setFactorError(null);
    setFactorStatus(null);
    setPendingRevoke(null);
    setPendingTrustedRevoke(null);
    setConfirmRevokeAllTrusted(null);
    setConfirmResetUser(null);
    setPendingSsoUnlink(null);
    setSsoLinks([]);
    setSsoLinksError(null);
    setSsoSessions([]);
    setSsoSessionsError(null);
    setConfirmSignOutAllSessions(null);
    setConfirmRevokeSession(null);
    setFactorStepUpAction(null);
    setPolicy(null);
    setPolicyDraftError(null);
    setConfirmPolicySave(false);
    setPolicyStatus(null);
    setPolicyError(null);
    // Switching the inspected user mid-save must release the previous user's
    // policy-busy lock: the old save's finally only clears when its seq is still
    // current, so without this the new user's policy editor stays disabled (#9767).
    setPolicyBusy(false);
    setPolicyLoading(true);
    const seq = ++inspectSeq.current;
    try {
      const data = await fetchAdminUserFactors(cleanTarget);
      if (seq !== inspectSeq.current) {
        return;
      }
      setFactors(data);
      setFactorTarget(data.userName);
      try {
        const policyData = await fetchAdminUserPolicy(data.userName);
        if (seq !== inspectSeq.current) {
          return;
        }
        setPolicy(policyData);
        setPolicyDraft({
          accountPolicy: policyData.accountPolicy,
          mfaEnforcementCohort: policyData.mfaEnforcementCohort ?? "",
        });
      } catch (policyErr) {
        if (seq !== inspectSeq.current || isSessionRedirectError(policyErr)) {
          return;
        }
        setPolicy(null);
        setPolicyError(formatApiError(policyErr, message(ADMIN_MSG.ERROR_GENERIC)));
      } finally {
        if (seq === inspectSeq.current) {
          setPolicyLoading(false);
        }
      }
      try {
        const links = await fetchAdminUserSsoLinks(data.userName);
        if (seq !== inspectSeq.current) {
          return;
        }
        setSsoLinks(Array.isArray(links) ? links : []);
      } catch (linkErr) {
        if (seq !== inspectSeq.current || isSessionRedirectError(linkErr)) {
          return;
        }
        setSsoLinks([]);
        if (linkErr instanceof AuthReadinessForbiddenError) {
          setSsoLinksError(message(ADMIN_MSG.AUTH_READINESS_FORBIDDEN));
        } else {
          setSsoLinksError(formatApiError(linkErr, message(ADMIN_MSG.ERROR_GENERIC)));
        }
      }
      try {
        const sessions = await fetchAdminUserSsoSessions(data.userName);
        if (seq !== inspectSeq.current) {
          return;
        }
        setSsoSessions(Array.isArray(sessions) ? sessions : []);
      } catch (sessionErr) {
        if (seq !== inspectSeq.current || isSessionRedirectError(sessionErr)) {
          return;
        }
        setSsoSessions([]);
        if (sessionErr instanceof AuthReadinessForbiddenError) {
          setSsoSessionsError(message(ADMIN_MSG.AUTH_READINESS_FORBIDDEN));
        } else {
          setSsoSessionsError(
            formatApiError(sessionErr, message(ADMIN_MSG.ERROR_GENERIC)),
          );
        }
      }
    } catch (err) {
      if (seq !== inspectSeq.current || isSessionRedirectError(err)) {
        return;
      }
      setFactors(null);
      if (err instanceof AuthReadinessForbiddenError) {
        setFactorError(message(ADMIN_MSG.AUTH_READINESS_FORBIDDEN));
      } else {
        setFactorError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
      }
    } finally {
      if (seq === inspectSeq.current) {
        setFactorsLoading(false);
        setPolicyLoading(false);
      }
    }
  }, []);

  const refreshFactorsAfterMutation = useCallback(async (): Promise<void> => {
    const target = factors?.userName ?? factorTarget.trim();
    if (target) {
      await inspectUserFactors(target);
    }
    await loadReport();
  }, [factors, factorTarget, inspectUserFactors, loadReport]);

  const executeRevokePasskey = async (
    targetUserName: string,
    passkeyId: string,
  ): Promise<void> => {
    const target = targetUserName.trim();
    if (!target) {
      return;
    }
    setFactorBusy(`revoke:${passkeyId}`);
    setFactorError(null);
    setFactorStatus(null);
    try {
      const res = await revokeAdminUserPasskey(target, passkeyId);
      setPendingRevoke(null);
      await refreshFactorsAfterMutation();
      setFactorStatus(res);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (err instanceof StepUpRequiredError || isStepUpRequiredError(err)) {
        // Bind the retry to the user confirmed at click time: the admin may
        // inspect someone else while this request is in flight (#9240 review).
        setFactorStepUpAction({ type: "revoke", userName: target, passkeyId });
      } else {
        setFactorError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
      }
    } finally {
      setFactorBusy(null);
    }
  };

  const executeResetTotp = async (targetUserName: string): Promise<void> => {
    const target = targetUserName.trim();
    if (!target) {
      return;
    }
    setFactorBusy("reset-totp");
    setFactorError(null);
    setFactorStatus(null);
    try {
      const res = await resetAdminUserTotp(target);
      setConfirmResetUser(null);
      await refreshFactorsAfterMutation();
      setFactorStatus(res);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (err instanceof StepUpRequiredError || isStepUpRequiredError(err)) {
        setFactorStepUpAction({ type: "resetTotp", userName: target });
      } else {
        setFactorError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
      }
    } finally {
      setFactorBusy(null);
    }
  };

  const executeRevokeTrustedDevice = async (
    targetUserName: string,
    deviceId: string,
  ): Promise<void> => {
    const target = targetUserName.trim();
    if (!target) {
      return;
    }
    setFactorBusy(`trusted:${deviceId}`);
    setFactorError(null);
    setFactorStatus(null);
    try {
      const res = await revokeAdminUserTrustedDevice(target, deviceId);
      setPendingTrustedRevoke(null);
      await refreshFactorsAfterMutation();
      setFactorStatus(res);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (err instanceof StepUpRequiredError || isStepUpRequiredError(err)) {
        setFactorStepUpAction({
          type: "revokeTrustedDevice",
          userName: target,
          deviceId,
        });
      } else {
        setFactorError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
      }
    } finally {
      setFactorBusy(null);
    }
  };

  const executeRevokeAllTrustedDevices = async (
    targetUserName: string,
  ): Promise<void> => {
    const target = targetUserName.trim();
    if (!target) {
      return;
    }
    setFactorBusy("trusted-all");
    setFactorError(null);
    setFactorStatus(null);
    try {
      const res = await revokeAllAdminUserTrustedDevices(target);
      setConfirmRevokeAllTrusted(null);
      await refreshFactorsAfterMutation();
      setFactorStatus(res);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (err instanceof StepUpRequiredError || isStepUpRequiredError(err)) {
        setFactorStepUpAction({ type: "revokeAllTrustedDevices", userName: target });
      } else {
        setFactorError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
      }
    } finally {
      setFactorBusy(null);
    }
  };

  const armPolicySave = (): void => {
    if (!policy) {
      return;
    }
    const allowance: readonly string[] = ACCOUNT_POLICY_OPTIONS;
    if (!allowance.includes(policyDraft.accountPolicy)) {
      setPolicyDraftError(message(ADMIN_MSG.ERROR_GENERIC));
      setConfirmPolicySave(false);
      return;
    }
    const cohort = policyDraft.mfaEnforcementCohort.trim();
    if (cohort && !COHORT_PATTERN.test(cohort)) {
      setPolicyDraftError(message(ADMIN_MSG.AUTH_POLICY_COHORT_INVALID));
      setConfirmPolicySave(false);
      return;
    }
    setPolicyDraftError(null);
    setConfirmPolicySave(true);
  };

  const executePolicySave = async (
    targetUserName: string,
    accountPolicy: string,
    mfaEnforcementCohort: string,
    expectedSeq: number,
  ): Promise<void> => {
    const target = targetUserName.trim();
    if (!target) {
      return;
    }
    const seq = expectedSeq;
    setPolicyBusy(true);
    setPolicyError(null);
    setPolicyStatus(null);
    try {
      const updated = await updateAdminUserPolicy(target, {
        accountPolicy,
        mfaEnforcementCohort: mfaEnforcementCohort.trim()
          ? mfaEnforcementCohort.trim()
          : null,
      });
      if (seq !== inspectSeq.current) {
        await loadReport();
        return;
      }
      setPolicy(updated);
      setPolicyDraft({
        accountPolicy: updated.accountPolicy,
        mfaEnforcementCohort: updated.mfaEnforcementCohort ?? "",
      });
      setConfirmPolicySave(false);
      setPolicyDraftError(null);
      setPolicyStatus(message(ADMIN_MSG.AUTH_POLICY_UPDATED));
      await loadReport();
    } catch (err) {
      if (seq !== inspectSeq.current || isSessionRedirectError(err)) {
        return;
      }
      if (err instanceof StepUpRequiredError || isStepUpRequiredError(err)) {
        setFactorStepUpAction({
          type: "policy",
          userName: target,
          accountPolicy,
          mfaEnforcementCohort,
          inspectSeq: seq,
        });
      } else {
        setPolicyError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
      }
    } finally {
      if (seq === inspectSeq.current) {
        setPolicyBusy(false);
      }
    }
  };


  const executeUnlinkSsoLink = async (
    targetUserName: string,
    providerId: string,
    subject: string,
  ): Promise<void> => {
    const target = targetUserName.trim();
    if (!target) {
      return;
    }
    setFactorBusy("sso");
    setFactorError(null);
    setFactorStatus(null);
    try {
      const res = await unlinkAdminUserSsoLink(target, providerId, subject);
      setPendingSsoUnlink(null);
      await refreshFactorsAfterMutation();
      setFactorStatus(res);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (err instanceof StepUpRequiredError || isStepUpRequiredError(err)) {
        setFactorStepUpAction({
          type: "unlinkSso",
          userName: target,
          providerId,
          subject,
        });
      } else {
        setFactorError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
      }
    } finally {
      setFactorBusy(null);
    }
  };


  const executeRevokeAllSsoSessions = async (
    targetUserName: string,
  ): Promise<void> => {
    const target = targetUserName.trim();
    if (!target) {
      return;
    }
    setFactorBusy("sso-sessions-all");
    setFactorError(null);
    setFactorStatus(null);
    try {
      const res = await revokeAllAdminUserSsoSessions(target);
      setConfirmSignOutAllSessions(null);
      await refreshFactorsAfterMutation();
      setFactorStatus(res);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (err instanceof StepUpRequiredError || isStepUpRequiredError(err)) {
        setFactorStepUpAction({ type: "revokeAllSsoSessions", userName: target });
      } else {
        setFactorError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
      }
    } finally {
      setFactorBusy(null);
    }
  };

  const executeRevokeSsoSession = async (
    targetUserName: string,
    sessionHandle: string,
  ): Promise<void> => {
    const target = targetUserName.trim();
    if (!target || !sessionHandle) {
      return;
    }
    setFactorBusy(`sso-session:${sessionHandle}`);
    setFactorError(null);
    setFactorStatus(null);
    setSsoSessionsError(null);
    try {
      const res = await revokeAdminUserSsoSession(target, sessionHandle);
      setConfirmRevokeSession(null);
      await refreshFactorsAfterMutation();
      setFactorStatus(res);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (err instanceof StepUpRequiredError || isStepUpRequiredError(err)) {
        setConfirmRevokeSession(null);
        setFactorStepUpAction({
          type: "revokeSsoSession",
          userName: target,
          sessionHandle,
        });
      } else {
        setSsoSessionsError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
      }
    } finally {
      setFactorBusy(null);
    }
  };

  const onFactorStepUpVerified = async (): Promise<void> => {
    const action = factorStepUpAction;
    setFactorStepUpAction(null);
    if (action?.type === "revoke") {
      await executeRevokePasskey(action.userName, action.passkeyId);
    } else if (action?.type === "resetTotp") {
      await executeResetTotp(action.userName);
    } else if (action?.type === "revokeTrustedDevice") {
      await executeRevokeTrustedDevice(action.userName, action.deviceId);
    } else if (action?.type === "revokeAllTrustedDevices") {
      await executeRevokeAllTrustedDevices(action.userName);
    } else if (action?.type === "policy") {
      if (action.inspectSeq === inspectSeq.current) {
        await executePolicySave(
          action.userName,
          action.accountPolicy,
          action.mfaEnforcementCohort,
          action.inspectSeq,
        );
      }
    } else if (action?.type === "unlinkSso") {
      await executeUnlinkSsoLink(action.userName, action.providerId, action.subject);
    } else if (action?.type === "revokeAllSsoSessions") {
      await executeRevokeAllSsoSessions(action.userName);
    } else if (action?.type === "revokeSsoSession") {
      await executeRevokeSsoSession(action.userName, action.sessionHandle);
    }
  };

  const filteredIssues = (report?.accountIssues ?? []).filter((item) =>
    issueFilter === "ALL" ? true : item.issues.includes(issueFilter),
  );

  return (
    <div className="perc-auth-readiness" data-testid="perc-auth-readiness">
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: 12,
          marginBottom: 16,
        }}
      >
        <div>
          <h2 style={{ margin: "0 0 4px" }}>{message(ADMIN_MSG.AUTH_READINESS_TITLE)}</h2>
          <p style={{ margin: 0, color: "#64748b", fontSize: 14 }}>
            {message(ADMIN_MSG.AUTH_READINESS_DESCRIPTION)}
          </p>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <button
            type="button"
            onClick={() => void loadReport()}
            disabled={loading}
            data-testid="auth-readiness-refresh"
            style={buttonStyle}
          >
            {message(ADMIN_MSG.AUTH_READINESS_REFRESH)}
          </button>
          <button
            type="button"
            onClick={() => void onExport("json")}
            disabled={loading || exporting !== null}
            aria-busy={exporting === "json"}
            data-testid="auth-readiness-export-json"
            style={secondaryButtonStyle}
          >
            {exporting === "json"
              ? message(ADMIN_MSG.AUTH_READINESS_EXPORTING)
              : message(ADMIN_MSG.AUTH_READINESS_EXPORT_JSON)}
          </button>
          <button
            type="button"
            onClick={() => void onExport("csv")}
            disabled={loading || exporting !== null}
            aria-busy={exporting === "csv"}
            data-testid="auth-readiness-export-csv"
            style={secondaryButtonStyle}
          >
            {exporting === "csv"
              ? message(ADMIN_MSG.AUTH_READINESS_EXPORTING)
              : message(ADMIN_MSG.AUTH_READINESS_EXPORT_CSV)}
          </button>
        </div>
      </header>

      {exportError && (
        <div
          role="alert"
          data-testid="auth-readiness-export-error"
          style={{
            padding: 12,
            marginBottom: 16,
            borderRadius: 6,
            background: "#fef2f2",
            border: "1px solid #fecaca",
            color: "#991b1b",
          }}
        >
          {exportError}
        </div>
      )}

      {error && (
        <div
          role="alert"
          data-testid="auth-readiness-error"
          style={{
            padding: 12,
            marginBottom: 16,
            borderRadius: 6,
            background: "#fef2f2",
            border: "1px solid #fecaca",
            color: "#991b1b",
          }}
        >
          {error}
        </div>
      )}

      {loading && !report && (
        <p data-testid="auth-readiness-loading">{message(ADMIN_MSG.LOADING)}</p>
      )}

      {report && (
        <>
          <section
            data-testid="auth-readiness-summary"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
              gap: 12,
              marginBottom: 20,
            }}
          >
            <SummaryCard label={message(ADMIN_MSG.AUTH_READINESS_OVERALL_STATUS)}>
              <StatusBadge status={report.overallStatus} />
            </SummaryCard>
            <SummaryCard label={message(ADMIN_MSG.AUTH_READINESS_MFA_MODE)}>
              <code>{report.mfaMode}</code>
            </SummaryCard>
            <SummaryCard label={message(ADMIN_MSG.AUTH_READINESS_PASSWORD_POLICY)}>
              <span>{report.passwordMinLength} chars</span>
            </SummaryCard>
            <SummaryCard label={message(ADMIN_MSG.AUTH_READINESS_KEY_FINGERPRINT)}>
              <code style={{ fontSize: 12 }}>
                {report.clusterKeyFingerprint || "—"}
              </code>
            </SummaryCard>
            <SummaryCard label={message(ADMIN_MSG.AUTH_READINESS_TOTAL_ACCOUNTS)}>
              <span>{report.accountSummary.totalAccounts}</span>
            </SummaryCard>
            <SummaryCard label={message(ADMIN_MSG.AUTH_READINESS_READY_ACCOUNTS)}>
              <span>{report.accountSummary.readyCount}</span>
            </SummaryCard>
            <SummaryCard label={message(ADMIN_MSG.AUTH_READINESS_MFA_ENROLLED)}>
              <span>{report.accountSummary.mfaEnrolledCount}</span>
            </SummaryCard>
            <SummaryCard label={message(ADMIN_MSG.AUTH_READINESS_EMAIL_ISSUES)}>
              <span>
                {report.accountSummary.missingEmailCount +
                  report.accountSummary.malformedEmailCount +
                  report.accountSummary.duplicateEmailCount +
                  report.accountSummary.unverifiedEmailCount}
              </span>
            </SummaryCard>
          </section>

          <section style={{ marginBottom: 24 }}>
            <h3 style={{ margin: "0 0 8px", fontSize: 16 }}>
              {message(ADMIN_MSG.AUTH_READINESS_INFRA_TITLE)}
            </h3>
            <SimpleCatalogTable
              tableTestId="auth-readiness-infra-table"
              tableStyle={tableStyle}
              wrapInScrollContainer={false}
              rowTestId="auth-infra-row"
              columns={[
                { label: message(ADMIN_MSG.AUTH_READINESS_COL_CHECK), style: thStyle },
                { label: message(ADMIN_MSG.AUTH_READINESS_COL_STATUS), style: thStyle },
                { label: message(ADMIN_MSG.AUTH_READINESS_COL_SUMMARY), style: thStyle },
                { label: message(ADMIN_MSG.AUTH_READINESS_COL_REMEDIATION), style: thStyle },
              ]}
              rows={report.infraChecks.map((check) => ({
                key: check.code,
                testId: `auth-infra-row-${check.code}`,
                cells: [
                  { content: <strong>{check.label}</strong>, style: tdStyle },
                  { content: <StatusBadge status={check.status} />, style: tdStyle },
                  { content: check.summary || "—", style: tdStyle },
                  { content: check.remediation || "—", style: tdStyle },
                ],
              }))}
            />
          </section>

          {report.infraChecks.some(
            (check) =>
              check.code === "SSO_SAML_CERTIFICATE" ||
              check.code === "SSO_SAML_SP_CERTIFICATE" ||
              check.code === "SSO_SAML_METADATA_REFRESH" ||
              check.code === "SSO_OIDC_CONFIGURATION" ||
              check.code === "SSO_OIDC_SP_CERTIFICATE" ||
              check.code === "SSO_SCIM_TOKEN" ||
              check.code === "SSO_ACCOUNT_LINKS" ||
              check.code === "SSO_IDP_CONFIG_STORAGE" ||
              check.code === "SSO_SCIM_STORAGE",
          ) && (
            <section
              data-testid="auth-readiness-sso-health"
              style={{
                marginBottom: 24,
                padding: 12,
                background: "#f8fafc",
                borderRadius: 6,
                border: "1px solid #e2e8f0",
              }}
            >
              <h3 style={{ margin: "0 0 4px", fontSize: 16 }}>
                {message(ADMIN_MSG.AUTH_READINESS_SSO_TITLE)}
              </h3>
              <p
                data-testid="auth-readiness-sso-hint"
                style={{ margin: "0 0 8px", color: "#64748b", fontSize: 13 }}
              >
                {message(ADMIN_MSG.AUTH_READINESS_SSO_HINT)}
              </p>
              {report.infraChecks.some(
                (check) => check.code === "SSO_SCIM_TOKEN",
              ) && (
                <p
                  data-testid="auth-readiness-scim-hint"
                  style={{ margin: "0 0 8px", color: "#64748b", fontSize: 13 }}
                >
                  {message(ADMIN_MSG.AUTH_READINESS_SCIM_HINT)}
                </p>
              )}
              {onOpenSsoConfig && (
                <button
                  type="button"
                  onClick={onOpenSsoConfig}
                  data-testid="auth-readiness-sso-open"
                  style={secondaryButtonStyle}
                >
                  {message(ADMIN_MSG.AUTH_READINESS_SSO_OPEN_BTN)}
                </button>
              )}
            </section>
          )}

          <section
            style={{
              marginBottom: 24,
              padding: 12,
              background: "#f8fafc",
              borderRadius: 6,
              border: "1px solid #e2e8f0",
            }}
          >
            <h3 style={{ margin: "0 0 8px", fontSize: 16 }}>
              {message(ADMIN_MSG.AUTH_READINESS_MAIL_TEST_TITLE)}
            </h3>
            <form
              data-testid="auth-readiness-mail-test-form"
              onSubmit={(e) => void onSendTestEmail(e)}
              style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "flex-end" }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <label htmlFor="auth-mail-test-recipient" style={{ fontSize: 12, fontWeight: 600 }}>
                  {message(ADMIN_MSG.AUTH_READINESS_MAIL_TEST_LABEL)}
                </label>
                {/* #9203: externalized to ADMIN_MSG; fallbackLabelFromKey now splits
                    at the first @ so the example address after the namespace
                    separator is preserved without TMX. Pinned by
                    AuthReadinessPanel.test.tsx. */}
                <input
                  id="auth-mail-test-recipient"
                  type="email"
                  value={recipient}
                  onChange={(e) => setRecipient(e.target.value)}
                  placeholder={message(
                    ADMIN_MSG.AUTH_READINESS_MAIL_TEST_PLACEHOLDER,
                  )}
                  data-testid="auth-readiness-mail-test-input"
                  style={{
                    padding: "6px 10px",
                    borderRadius: 4,
                    border: "1px solid #cbd5e1",
                    minWidth: 260,
                  }}
                />
              </div>
              <button
                type="submit"
                disabled={sendingTest}
                data-testid="auth-readiness-mail-test-submit"
                style={buttonStyle}
              >
                {sendingTest
                  ? message(ADMIN_MSG.AUTH_READINESS_MAIL_TEST_SENDING)
                  : message(ADMIN_MSG.AUTH_READINESS_MAIL_TEST_SEND)}
              </button>
            </form>
            {mailTestError && (
              <div
                role="alert"
                data-testid="auth-readiness-mail-test-result"
                style={{ marginTop: 8, color: "#991b1b", fontSize: 13 }}
              >
                {mailTestError}
              </div>
            )}
            {mailTestResult && (
              <div
                role="status"
                data-testid="auth-readiness-mail-test-result"
                style={{
                  marginTop: 8,
                  color: mailTestResult.sent ? "#166534" : "#991b1b",
                  fontSize: 13,
                }}
              >
                {mailTestResult.message} ({mailTestResult.source})
              </div>
            )}
          </section>

          <section>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 8,
                marginBottom: 8,
              }}
            >
              <h3 style={{ margin: 0, fontSize: 16 }}>
                {message(ADMIN_MSG.AUTH_READINESS_ACCOUNTS_TITLE)} ({filteredIssues.length})
              </h3>
              <label style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>
                <span>{message(ADMIN_MSG.AUTH_READINESS_ISSUE_FILTER)}</span>
                <select
                  value={issueFilter}
                  onChange={(e) => setIssueFilter(e.target.value)}
                  data-testid="auth-readiness-issue-filter"
                  style={{ padding: "4px 8px", borderRadius: 4, border: "1px solid #cbd5e1" }}
                >
                  {ISSUE_FILTER_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt === "ALL" ? message(ADMIN_MSG.AUTH_READINESS_FILTER_ALL) : opt}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {filteredIssues.length === 0 ? (
              <p data-testid="auth-readiness-accounts-empty" style={{ color: "#64748b" }}>
                {message(ADMIN_MSG.AUTH_READINESS_NO_ISSUES)}
              </p>
            ) : (
              <SimpleCatalogTable
                tableTestId="auth-readiness-accounts-table"
                tableStyle={tableStyle}
                wrapInScrollContainer={false}
                rowTestId="auth-account-row"
                columns={[
                  { label: message(ADMIN_MSG.AUTH_READINESS_COL_USER), style: thStyle },
                  { label: message(ADMIN_MSG.AUTH_READINESS_COL_PROVIDER), style: thStyle },
                  { label: message(ADMIN_MSG.AUTH_READINESS_COL_EMAIL), style: thStyle },
                  { label: message(ADMIN_MSG.AUTH_READINESS_COL_VERIFIED), style: thStyle },
                  { label: message(ADMIN_MSG.AUTH_READINESS_COL_FACTORS), style: thStyle },
                  { label: message(ADMIN_MSG.AUTH_READINESS_COL_ISSUES), style: thStyle },
                  { label: message(ADMIN_MSG.AUTH_READINESS_COL_ACTIONS), style: thStyle },
                ]}
                rows={filteredIssues.map((item) => ({
                  key: item.userName,
                  testId: `auth-account-row-${item.userName}`,
                  cells: [
                    { content: item.userName, style: tdStyle },
                    { content: item.providerType, style: tdStyle },
                    { content: item.email || "—", style: tdStyle },
                    { content: item.emailVerified ? "Yes" : "No", style: tdStyle },
                    {
                      content: `TOTP: ${item.totpCount} / Passkey: ${item.passkeyCount}`,
                      style: tdStyle,
                    },
                    { content: item.issues.join(", "), style: tdStyle },
                    {
                      content: (
                        <span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            onClick={() => {
                              setFactorTarget(item.userName);
                              void inspectUserFactors(item.userName);
                            }}
                            data-testid={`auth-account-inspect-${item.userName}`}
                            style={secondaryButtonStyle}
                          >
                            {message(ADMIN_MSG.AUTH_FACTOR_INSPECT_BTN)}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRecoveryTarget(item.userName);
                              setRecoveryError(null);
                              setRecoveryResult(null);
                            }}
                            data-testid={`auth-account-recover-${item.userName}`}
                            style={secondaryButtonStyle}
                          >
                            {message(ADMIN_MSG.AUTH_READINESS_RECOVER_BTN)}
                          </button>
                        </span>
                      ),
                      style: tdStyle,
                    },
                  ],
                }))}
              />
            )}
          </section>

          <section
            data-testid="auth-factor-inspector-section"
            style={{
              marginTop: 24,
              padding: 14,
              background: "#f8fafc",
              borderRadius: 6,
              border: "1px solid #e2e8f0",
            }}
          >
            <h3 style={{ margin: "0 0 4px", fontSize: 16 }}>
              {message(ADMIN_MSG.AUTH_FACTOR_TITLE)}
            </h3>
            <p style={{ margin: "0 0 12px", color: "#64748b", fontSize: 13 }}>
              {message(ADMIN_MSG.AUTH_FACTOR_DESC)}
            </p>
            <form
              data-testid="auth-factor-inspector-form"
              onSubmit={(e) => {
                e.preventDefault();
                void inspectUserFactors(factorTarget);
              }}
              style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "flex-end" }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <label htmlFor="auth-factor-target" style={{ fontSize: 12, fontWeight: 600 }}>
                  {message(ADMIN_MSG.AUTH_FACTOR_TARGET_LABEL)}
                </label>
                <input
                  id="auth-factor-target"
                  type="text"
                  value={factorTarget}
                  onChange={(e) => setFactorTarget(e.target.value)}
                  disabled={factorsLoading}
                  data-testid="auth-factor-target-input"
                  style={{
                    padding: "6px 10px",
                    borderRadius: 4,
                    border: "1px solid #cbd5e1",
                    minWidth: 220,
                  }}
                />
              </div>
              <button
                type="submit"
                disabled={factorsLoading}
                data-testid="auth-factor-inspect-submit"
                style={buttonStyle}
              >
                {message(ADMIN_MSG.AUTH_FACTOR_INSPECT_BTN)}
              </button>
            </form>

            {factorsLoading && (
              <p data-testid="auth-factor-loading" style={{ marginTop: 12, color: "#64748b" }}>
                {message(ADMIN_MSG.LOADING)}
              </p>
            )}

            {factorError && (
              <div
                role="alert"
                data-testid="auth-factor-error"
                style={{ marginTop: 8, color: "#991b1b", fontSize: 13 }}
              >
                {factorError}
              </div>
            )}

            {factorStatus && (
              <div
                role="status"
                data-testid="auth-factor-status"
                style={{
                  marginTop: 8,
                  color: factorStatus.success ? "#166534" : "#991b1b",
                  fontSize: 13,
                }}
              >
                {factorStatus.message}
              </div>
            )}

            {factorStepUpAction && (
              <InlineStepUpPrompt
                testIdPrefix="auth-factor-stepup"
                passkeyAvailable={adminPasskeyAvailable}
                onVerified={() => void onFactorStepUpVerified()}
                onCancel={() => setFactorStepUpAction(null)}
              />
            )}

            {factors && (
              <div data-testid="auth-factor-inspector-result" style={{ marginTop: 16 }}>
                <p style={{ margin: "0 0 8px", fontSize: 13, color: "#334155" }}>
                  <strong>{factors.userName}</strong> · {factors.providerType} ·{" "}
                  {factors.mfaEnrollmentState} ·{" "}
                  {message(ADMIN_MSG.AUTH_FACTOR_RECOVERY_CODES)}:{" "}
                  {factors.recoveryCodesRemaining}
                </p>

                {policyLoading && (
                  <p data-testid="auth-policy-loading" style={{ color: "#64748b", fontSize: 13 }}>
                    {message(ADMIN_MSG.LOADING)}
                  </p>
                )}

                {policyError && (
                  <div
                    role="alert"
                    data-testid="auth-policy-error"
                    style={{ margin: "0 0 8px", color: "#991b1b", fontSize: 13 }}
                  >
                    {policyError}
                  </div>
                )}

                {policy && (
                  <div data-testid="auth-policy-section" style={{ marginTop: 4 }}>
                    <h4 style={{ margin: "12px 0 6px", fontSize: 14 }}>
                      {message(ADMIN_MSG.AUTH_POLICY_TITLE)}
                    </h4>
                    <p style={{ margin: "0 0 8px", color: "#64748b", fontSize: 13 }}>
                      {message(ADMIN_MSG.AUTH_POLICY_DESC)}
                    </p>
                    <div data-testid="auth-policy-current" style={{ fontSize: 13 }}>
                      <p style={{ margin: "0 0 10px", color: "#334155" }}>
                        {message(ADMIN_MSG.AUTH_POLICY_CURRENT)}:{" "}
                        <code>{policy.accountPolicy}</code> ·{" "}
                        {message(ADMIN_MSG.AUTH_POLICY_COHORT_LABEL)}:{" "}
                        <code>{policy.mfaEnforcementCohort || "—"}</code>
                      </p>
                    </div>
                    {policy.systemServiceUser ? (
                      <p
                        data-testid="auth-policy-system-user"
                        style={{ margin: "0 0 8px", color: "#92400e", fontSize: 13 }}
                      >
                        {message(ADMIN_MSG.AUTH_POLICY_SYSTEM_READONLY)}
                      </p>
                    ) : (
                      <div data-testid="auth-policy-form">
                        <label
                          htmlFor="auth-policy-account-policy"
                          style={{ display: "block", fontSize: 13, marginBottom: 4 }}
                        >
                          {message(ADMIN_MSG.AUTH_POLICY_ACCOUNT_POLICY_LABEL)}
                        </label>
                        <select
                          id="auth-policy-account-policy"
                          data-testid="auth-policy-account-policy"
                          value={policyDraft.accountPolicy}
                          disabled={policyBusy}
                          onChange={(e) => {
                            setPolicyDraft((prev) => ({
                              ...prev,
                              accountPolicy: e.target.value,
                            }));
                            setConfirmPolicySave(false);
                            setPolicyDraftError(null);
                          }}
                        >
                          <option value="INTERACTIVE_MFA_REQUIRED">
                            {message(ADMIN_MSG.AUTH_POLICY_OPT_INTERACTIVE)}
                          </option>
                          <option value="SSO_EXTERNAL_MFA">
                            {message(ADMIN_MSG.AUTH_POLICY_OPT_SSO)}
                          </option>
                          <option value="NON_INTERACTIVE_SERVICE">
                            {message(ADMIN_MSG.AUTH_POLICY_OPT_SERVICE)}
                          </option>
                        </select>
                        <label
                          htmlFor="auth-policy-cohort"
                          style={{ display: "block", fontSize: 13, margin: "8px 0 4px" }}
                        >
                          {message(ADMIN_MSG.AUTH_POLICY_COHORT_LABEL)}
                        </label>
                        <input
                          id="auth-policy-cohort"
                          data-testid="auth-policy-cohort"
                          type="text"
                          placeholder={message(ADMIN_MSG.AUTH_POLICY_COHORT_PLACEHOLDER)}
                          value={policyDraft.mfaEnforcementCohort}
                          disabled={policyBusy}
                          onChange={(e) => {
                            setPolicyDraft((prev) => ({
                              ...prev,
                              mfaEnforcementCohort: e.target.value,
                            }));
                            setConfirmPolicySave(false);
                            setPolicyDraftError(null);
                          }}
                        />
                        {policyDraftError && (
                          <div
                            role="alert"
                            data-testid="auth-policy-validation"
                            style={{ marginTop: 6, color: "#991b1b", fontSize: 13 }}
                          >
                            {policyDraftError}
                          </div>
                        )}
                        <div style={{ marginTop: 8, display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
                          {confirmPolicySave ? (
                            <>
                              <button
                                type="button"
                                disabled={policyBusy}
                                onClick={() =>
                                  void executePolicySave(
                                    factors.userName,
                                    policyDraft.accountPolicy,
                                    policyDraft.mfaEnforcementCohort,
                                    inspectSeq.current,
                                  )
                                }
                                data-testid="auth-policy-save-confirm"
                                style={dangerButtonStyle}
                              >
                                {policyBusy
                                  ? message(ADMIN_MSG.AUTH_POLICY_BUSY_SAVE)
                                  : message(ADMIN_MSG.AUTH_POLICY_SAVE_CONFIRM)}
                              </button>
                              <button
                                type="button"
                                disabled={policyBusy}
                                onClick={() => setConfirmPolicySave(false)}
                                data-testid="auth-policy-save-cancel"
                                style={secondaryButtonStyle}
                              >
                                {message(ADMIN_MSG.AUTH_FACTOR_CANCEL_BTN)}
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={policyBusy}
                              onClick={armPolicySave}
                              data-testid="auth-policy-save"
                              style={secondaryButtonStyle}
                            >
                              {message(ADMIN_MSG.AUTH_POLICY_SAVE_BTN)}
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                    {policyStatus && (
                      <div
                        role="status"
                        data-testid="auth-policy-status"
                        style={{ marginTop: 8, color: "#166534", fontSize: 13 }}
                      >
                        {policyStatus}
                      </div>
                    )}
                  </div>
                )}

                <h4 style={{ margin: "12px 0 6px", fontSize: 14 }}>
                  {message(ADMIN_MSG.AUTH_FACTOR_PASSKEYS_TITLE)} ({factors.passkeys.length})
                </h4>
                {factors.passkeys.length === 0 ? (
                  <p
                    data-testid="auth-factor-passkeys-empty"
                    style={{ color: "#64748b", fontSize: 13 }}
                  >
                    {message(ADMIN_MSG.AUTH_FACTOR_NO_PASSKEYS)}
                  </p>
                ) : (
                  <SimpleCatalogTable
                    tableTestId="auth-factor-passkeys-table"
                    tableStyle={tableStyle}
                    wrapInScrollContainer={false}
                    rowTestId="auth-factor-passkey-row"
                    columns={[
                      { label: message(ADMIN_MSG.AUTH_READINESS_COL_USER), style: thStyle },
                      { label: message(ADMIN_MSG.AUTH_FACTOR_COL_CREATED), style: thStyle },
                      { label: message(ADMIN_MSG.AUTH_FACTOR_COL_LAST_USED), style: thStyle },
                      { label: message(ADMIN_MSG.AUTH_READINESS_COL_ACTIONS), style: thStyle },
                    ]}
                    rows={factors.passkeys.map((pk) => {
                      const busy = factorBusy === `revoke:${pk.passkeyId}`;
                      const confirming =
                        pendingRevoke?.userName === factors.userName &&
                        pendingRevoke.passkeyId === pk.passkeyId;
                      return {
                        key: pk.passkeyId,
                        testId: `auth-factor-passkey-row-${pk.passkeyId}`,
                        cells: [
                          {
                            content: (
                              <span>
                                <strong>{pk.label || pk.passkeyId}</strong>
                                {pk.transports.length > 0 && (
                                  <span style={{ color: "#64748b" }}>
                                    {" "}
                                    ({pk.transports.join(", ")})
                                  </span>
                                )}
                              </span>
                            ),
                            style: tdStyle,
                          },
                          { content: pk.createdAt || "—", style: tdStyle },
                          { content: pk.lastUsedAt || "—", style: tdStyle },
                          {
                            content: confirming ? (
                              <span
                                style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}
                              >
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void executeRevokePasskey(factors.userName, pk.passkeyId)
                                  }
                                  data-testid={`auth-factor-passkey-revoke-confirm-${pk.passkeyId}`}
                                  style={dangerButtonStyle}
                                >
                                  {busy
                                    ? message(ADMIN_MSG.AUTH_FACTOR_BUSY_REVOKE)
                                    : message(ADMIN_MSG.AUTH_FACTOR_REVOKE_CONFIRM)}
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => setPendingRevoke(null)}
                                  data-testid={`auth-factor-passkey-revoke-cancel-${pk.passkeyId}`}
                                  style={secondaryButtonStyle}
                                >
                                  {message(ADMIN_MSG.AUTH_FACTOR_CANCEL_BTN)}
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  setPendingRevoke({
                                    userName: factors.userName,
                                    passkeyId: pk.passkeyId,
                                  })
                                }
                                data-testid={`auth-factor-passkey-revoke-${pk.passkeyId}`}
                                style={secondaryButtonStyle}
                              >
                                {message(ADMIN_MSG.AUTH_FACTOR_REVOKE_BTN)}
                              </button>
                            ),
                            style: tdStyle,
                          },
                        ],
                      };
                    })}
                  />
                )}

                <h4 style={{ margin: "16px 0 6px", fontSize: 14 }}>
                  {message(ADMIN_MSG.AUTH_FACTOR_TOTP_TITLE)} ({factors.totpFactors.length})
                </h4>
                {factors.totpFactors.length === 0 ? (
                  <p
                    data-testid="auth-factor-totp-empty"
                    style={{ color: "#64748b", fontSize: 13 }}
                  >
                    {message(ADMIN_MSG.AUTH_FACTOR_NO_TOTP)}
                  </p>
                ) : (
                  <div data-testid="auth-factor-totp-list">
                    {factors.totpFactors.map((totp) => (
                      <p
                        key={totp.totpId}
                        data-testid={`auth-factor-totp-row-${totp.totpId}`}
                        style={{ margin: "0 0 6px", fontSize: 13 }}
                      >
                        <strong>{totp.label || totp.totpId}</strong> · {totp.status} ·{" "}
                        {message(ADMIN_MSG.AUTH_FACTOR_COL_CREATED)}: {totp.createdAt || "—"} ·{" "}
                        {message(ADMIN_MSG.AUTH_FACTOR_COL_LAST_USED)}:{" "}
                        {totp.lastUsedAt || "—"}
                      </p>
                    ))}
                    {confirmResetUser === factors.userName ? (
                      <span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          disabled={factorBusy === "reset-totp"}
                          onClick={() => void executeResetTotp(factors.userName)}
                          data-testid="auth-factor-totp-reset-confirm"
                          style={dangerButtonStyle}
                        >
                          {factorBusy === "reset-totp"
                            ? message(ADMIN_MSG.AUTH_FACTOR_BUSY_RESET)
                            : message(ADMIN_MSG.AUTH_FACTOR_RESET_CONFIRM)}
                        </button>
                        <button
                          type="button"
                          disabled={factorBusy === "reset-totp"}
                          onClick={() => setConfirmResetUser(null)}
                          data-testid="auth-factor-totp-reset-cancel"
                          style={secondaryButtonStyle}
                        >
                          {message(ADMIN_MSG.AUTH_FACTOR_CANCEL_BTN)}
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmResetUser(factors.userName)}
                        data-testid="auth-factor-totp-reset"
                        style={secondaryButtonStyle}
                      >
                        {message(ADMIN_MSG.AUTH_FACTOR_RESET_TOTP_BTN)}
                      </button>
                    )}
                  </div>
                )}

                <h4 style={{ margin: "16px 0 6px", fontSize: 14 }}>
                  {message(ADMIN_MSG.AUTH_FACTOR_TRUSTED_TITLE)} (
                  {factors.trustedDeviceCount})
                </h4>
                <p style={{ margin: "0 0 8px", color: "#64748b", fontSize: 13 }}>
                  {message(ADMIN_MSG.AUTH_FACTOR_TRUSTED_DESC)}
                </p>
                {factors.trustedDevices.length === 0 ? (
                  <p
                    data-testid="auth-factor-trusted-devices-empty"
                    style={{ color: "#64748b", fontSize: 13 }}
                  >
                    {message(ADMIN_MSG.AUTH_FACTOR_TRUSTED_EMPTY)}
                  </p>
                ) : (
                  <div data-testid="auth-factor-trusted-devices-list">
                    {factors.trustedDevices.map((device) => {
                      const busy =
                        factorBusy === `trusted:${device.deviceId}` ||
                        factorBusy === "trusted-all";
                      const confirming =
                        pendingTrustedRevoke?.userName === factors.userName &&
                        pendingTrustedRevoke.deviceId === device.deviceId;
                      return (
                        <div
                          key={device.deviceId}
                          data-testid={`auth-factor-trusted-device-row-${device.deviceId}`}
                          style={{ marginBottom: 8 }}
                        >
                          <p style={{ margin: "0 0 4px", fontSize: 13 }}>
                            <strong>{device.label || device.deviceId}</strong> ·{" "}
                            {message(ADMIN_MSG.AUTH_FACTOR_TRUSTED_SINCE, [
                              device.createdAt || "—",
                            ])}{" "}
                            ·{" "}
                            {message(ADMIN_MSG.AUTH_FACTOR_TRUSTED_EXPIRES, [
                              device.expiresAt || "—",
                            ])}{" "}
                            · {message(ADMIN_MSG.AUTH_FACTOR_COL_LAST_USED)}:{" "}
                            {device.lastUsedAt || "—"}
                          </p>
                          {confirming ? (
                            <span
                              style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}
                            >
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void executeRevokeTrustedDevice(
                                    factors.userName,
                                    device.deviceId,
                                  )
                                }
                                data-testid={`auth-factor-trusted-device-revoke-confirm-${device.deviceId}`}
                                style={dangerButtonStyle}
                              >
                                {busy
                                  ? message(ADMIN_MSG.AUTH_FACTOR_BUSY_REVOKE)
                                  : message(ADMIN_MSG.AUTH_FACTOR_REVOKE_CONFIRM)}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setPendingTrustedRevoke(null)}
                                data-testid={`auth-factor-trusted-device-revoke-cancel-${device.deviceId}`}
                                style={secondaryButtonStyle}
                              >
                                {message(ADMIN_MSG.AUTH_FACTOR_CANCEL_BTN)}
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setPendingTrustedRevoke({
                                  userName: factors.userName,
                                  deviceId: device.deviceId,
                                })
                              }
                              data-testid={`auth-factor-trusted-device-revoke-${device.deviceId}`}
                              style={secondaryButtonStyle}
                            >
                              {message(ADMIN_MSG.AUTH_FACTOR_TRUSTED_REVOKE_BTN)}
                            </button>
                          )}
                        </div>
                      );
                    })}
                    <div style={{ marginTop: 8 }}>
                      {confirmRevokeAllTrusted === factors.userName ? (
                        <span
                          style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}
                        >
                          <button
                            type="button"
                            disabled={factorBusy === "trusted-all"}
                            onClick={() =>
                              void executeRevokeAllTrustedDevices(factors.userName)
                            }
                            data-testid="auth-factor-trusted-devices-revoke-all-confirm"
                            style={dangerButtonStyle}
                          >
                            {factorBusy === "trusted-all"
                              ? message(ADMIN_MSG.AUTH_FACTOR_BUSY_REVOKE)
                              : message(ADMIN_MSG.AUTH_FACTOR_TRUSTED_CONFIRM_REVOKE_ALL)}
                          </button>
                          <button
                            type="button"
                            disabled={factorBusy === "trusted-all"}
                            onClick={() => setConfirmRevokeAllTrusted(null)}
                            data-testid="auth-factor-trusted-devices-revoke-all-cancel"
                            style={secondaryButtonStyle}
                          >
                            {message(ADMIN_MSG.AUTH_FACTOR_CANCEL_BTN)}
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRevokeAllTrusted(factors.userName)}
                          data-testid="auth-factor-trusted-devices-revoke-all"
                          style={secondaryButtonStyle}
                        >
                          {message(ADMIN_MSG.AUTH_FACTOR_TRUSTED_REVOKE_ALL_BTN)}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <h4 style={{ margin: "16px 0 6px", fontSize: 14 }}>
                  {message(ADMIN_MSG.AUTH_FACTOR_SSO_LINKS_TITLE)} ({ssoLinks.length})
                </h4>
                <p style={{ margin: "0 0 8px", color: "#64748b", fontSize: 13 }}>
                  {message(ADMIN_MSG.AUTH_FACTOR_SSO_LINKS_DESC)}
                </p>
                {ssoLinksError && (
                  <div
                    role="alert"
                    data-testid="auth-factor-sso-links-error"
                    style={{ marginBottom: 8, color: "#991b1b", fontSize: 13 }}
                  >
                    {ssoLinksError}
                  </div>
                )}
                {ssoLinks.length === 0 ? (
                  <p
                    data-testid="auth-factor-sso-links-empty"
                    style={{ color: "#64748b", fontSize: 13 }}
                  >
                    {message(ADMIN_MSG.AUTH_FACTOR_SSO_LINKS_EMPTY)}
                  </p>
                ) : (
                  <div data-testid="auth-factor-sso-links-list">
                    {ssoLinks.map((link, idx) => {
                      const busy = factorBusy === "sso";
                      const confirming =
                        pendingSsoUnlink?.userName === factors.userName &&
                        pendingSsoUnlink.providerId === link.providerId &&
                        pendingSsoUnlink.subject === link.subject;
                      return (
                        <div
                          key={`${link.providerId}\u0000${link.subject}\u0000${idx}`}
                          data-testid={`auth-factor-sso-link-row-${idx}`}
                          style={{ marginBottom: 8 }}
                        >
                          <p style={{ margin: "0 0 4px", fontSize: 13 }}>
                            <strong>{link.providerId}</strong>
                            {link.providerType ? ` · ${link.providerType}` : ""} ·{" "}
                            {link.subject} ·{" "}
                            {message(ADMIN_MSG.AUTH_FACTOR_SSO_LINKED_AT, [
                              formatSsoLinkedAt(link.linkedAtEpochMs),
                            ])}
                          </p>
                          {confirming ? (
                            <span
                              style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}
                            >
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void executeUnlinkSsoLink(
                                    factors.userName,
                                    link.providerId,
                                    link.subject,
                                  )
                                }
                                data-testid={`auth-factor-sso-link-unlink-confirm-${idx}`}
                                style={dangerButtonStyle}
                              >
                                {busy
                                  ? message(ADMIN_MSG.AUTH_FACTOR_BUSY_REVOKE)
                                  : message(ADMIN_MSG.AUTH_FACTOR_SSO_UNLINK_CONFIRM)}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setPendingSsoUnlink(null)}
                                data-testid={`auth-factor-sso-link-unlink-cancel-${idx}`}
                                style={secondaryButtonStyle}
                              >
                                {message(ADMIN_MSG.AUTH_FACTOR_CANCEL_BTN)}
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setPendingSsoUnlink({
                                  userName: factors.userName,
                                  providerId: link.providerId,
                                  subject: link.subject,
                                })
                              }
                              data-testid={`auth-factor-sso-link-unlink-${idx}`}
                              style={secondaryButtonStyle}
                            >
                              {message(ADMIN_MSG.AUTH_FACTOR_SSO_UNLINK_BTN)}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <h4 style={{ margin: "16px 0 6px", fontSize: 14 }}>
                  {message(ADMIN_MSG.AUTH_FACTOR_SSO_SESSIONS_TITLE)} (
                  {ssoSessions.length})
                </h4>
                <p style={{ margin: "0 0 8px", color: "#64748b", fontSize: 13 }}>
                  {message(ADMIN_MSG.AUTH_FACTOR_SSO_SESSIONS_DESC)}
                </p>
                {ssoSessionsError && (
                  <div
                    role="alert"
                    data-testid="auth-factor-sso-sessions-error"
                    style={{ marginBottom: 8, color: "#991b1b", fontSize: 13 }}
                  >
                    {ssoSessionsError}
                  </div>
                )}
                {ssoSessions.length === 0 ? (
                  <p
                    data-testid="auth-factor-sso-sessions-empty"
                    style={{ color: "#64748b", fontSize: 13 }}
                  >
                    {message(ADMIN_MSG.AUTH_FACTOR_SSO_SESSIONS_EMPTY)}
                  </p>
                ) : (
                  <div data-testid="auth-factor-sso-sessions-list">
                    {ssoSessions.map((session, idx) => {
                      const handle = session.registrationIdHashPrefix ?? "";
                      const busy = factorBusy === `sso-session:${handle}`;
                      const confirming =
                        !!handle &&
                        confirmRevokeSession?.userName === factors.userName &&
                        confirmRevokeSession.handle === handle;
                      return (
                        <div
                          key={`${session.providerId}|${session.protocol}|${session.registrationIdHashPrefix ?? ""}|${idx}`}
                          data-testid={`auth-factor-sso-session-row-${idx}`}
                          style={{ margin: "0 0 8px", fontSize: 13 }}
                        >
                          <p style={{ margin: "0 0 4px" }}>
                            <strong>{session.providerId}</strong>
                            {session.protocol ? ` · ${session.protocol}` : ""} ·{" "}
                            {message(ADMIN_MSG.AUTH_FACTOR_COL_CREATED)}:{" "}
                            {formatSsoLinkedAt(session.createdAtEpochMs)} ·{" "}
                            {message(ADMIN_MSG.AUTH_FACTOR_TRUSTED_EXPIRES, [
                              formatSsoLinkedAt(session.expiresAtEpochMs),
                            ])}
                            {session.registrationIdHashPrefix
                              ? ` · ${message(ADMIN_MSG.AUTH_FACTOR_SSO_SESSION_REF, [
                                  session.registrationIdHashPrefix,
                                ])}`
                              : ""}
                          </p>
                          {handle ? (
                            confirming ? (
                              <span
                                style={{
                                  display: "inline-flex",
                                  gap: 6,
                                  flexWrap: "wrap",
                                  alignItems: "center",
                                }}
                              >
                                <span
                                  data-testid={`auth-factor-sso-session-confirm-text-${idx}`}
                                  style={{ fontSize: 12, color: "#64748b" }}
                                >
                                  {message(
                                    ADMIN_MSG.AUTH_FACTOR_SSO_SESSION_CONFIRM_PROMPT,
                                  )}
                                </span>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void executeRevokeSsoSession(factors.userName, handle)
                                  }
                                  data-testid={`auth-factor-sso-session-revoke-confirm-${idx}`}
                                  style={dangerButtonStyle}
                                >
                                  {busy
                                    ? message(ADMIN_MSG.AUTH_FACTOR_BUSY_REVOKE)
                                    : message(
                                        ADMIN_MSG.AUTH_FACTOR_SSO_SESSION_REVOKE_CONFIRM,
                                      )}
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => setConfirmRevokeSession(null)}
                                  data-testid={`auth-factor-sso-session-revoke-cancel-${idx}`}
                                  style={secondaryButtonStyle}
                                >
                                  {message(ADMIN_MSG.AUTH_FACTOR_CANCEL_BTN)}
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setSsoSessionsError(null);
                                  setConfirmSignOutAllSessions(null);
                                  setConfirmRevokeSession({
                                    userName: factors.userName,
                                    handle,
                                  });
                                }}
                                data-testid={`auth-factor-sso-session-revoke-${idx}`}
                                style={secondaryButtonStyle}
                              >
                                {message(ADMIN_MSG.AUTH_FACTOR_SSO_SESSION_REVOKE_BTN)}
                              </button>
                            )
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
                <div style={{ marginTop: 8 }}>
                  {confirmSignOutAllSessions === factors.userName ? (
                    <span
                      style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}
                    >
                      <button
                        type="button"
                        disabled={factorBusy === "sso-sessions-all"}
                        onClick={() =>
                          void executeRevokeAllSsoSessions(factors.userName)
                        }
                        data-testid="auth-factor-sso-sessions-sign-out-all-confirm"
                        style={dangerButtonStyle}
                      >
                        {factorBusy === "sso-sessions-all"
                          ? message(ADMIN_MSG.AUTH_FACTOR_BUSY_REVOKE)
                          : message(ADMIN_MSG.AUTH_FACTOR_SSO_SIGN_OUT_ALL_CONFIRM)}
                      </button>
                      <button
                        type="button"
                        disabled={factorBusy === "sso-sessions-all"}
                        onClick={() => setConfirmSignOutAllSessions(null)}
                        data-testid="auth-factor-sso-sessions-sign-out-all-cancel"
                        style={secondaryButtonStyle}
                      >
                        {message(ADMIN_MSG.AUTH_FACTOR_CANCEL_BTN)}
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmSignOutAllSessions(factors.userName)}
                      data-testid="auth-factor-sso-sessions-sign-out-all"
                      style={secondaryButtonStyle}
                    >
                      {message(ADMIN_MSG.AUTH_FACTOR_SSO_SIGN_OUT_ALL_BTN)}
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>

          <section
            data-testid="auth-admin-recovery-section"
            style={{
              marginTop: 24,
              padding: 14,
              background: "#f8fafc",
              borderRadius: 6,
              border: "1px solid #e2e8f0",
            }}
          >
            <h3 style={{ margin: "0 0 4px", fontSize: 16 }}>
              {message(ADMIN_MSG.AUTH_RECOVERY_TITLE)}
            </h3>
            <p style={{ margin: "0 0 12px", color: "#64748b", fontSize: 13 }}>
              {message(ADMIN_MSG.AUTH_RECOVERY_DESC)}
            </p>
            <form
              data-testid="auth-admin-recovery-form"
              onSubmit={(e) => void onSubmitRecovery(e)}
              style={{ display: "flex", flexDirection: "column", gap: 10 }}
            >
              <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <label
                    htmlFor="auth-admin-recovery-user"
                    style={{ fontSize: 12, fontWeight: 600 }}
                  >
                    {message(ADMIN_MSG.AUTH_RECOVERY_TARGET_LABEL)}
                  </label>
                  <input
                    id="auth-admin-recovery-user"
                    type="text"
                    value={recoveryTarget}
                    onChange={(e) => setRecoveryTarget(e.target.value)}
                    disabled={sendingRecovery}
                    data-testid="auth-admin-recovery-user"
                    style={{
                      padding: "6px 10px",
                      borderRadius: 4,
                      border: "1px solid #cbd5e1",
                      minWidth: 200,
                    }}
                  />
                </div>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                    flex: "1 1 320px",
                  }}
                >
                  <label
                    htmlFor="auth-admin-recovery-note"
                    style={{ fontSize: 12, fontWeight: 600 }}
                  >
                    {message(ADMIN_MSG.AUTH_RECOVERY_NOTE_LABEL)}
                  </label>
                  <input
                    id="auth-admin-recovery-note"
                    type="text"
                    value={recoveryNote}
                    onChange={(e) => setRecoveryNote(e.target.value)}
                    placeholder={message(ADMIN_MSG.AUTH_RECOVERY_NOTE_PLACEHOLDER)}
                    disabled={sendingRecovery}
                    data-testid="auth-admin-recovery-note"
                    style={{
                      padding: "6px 10px",
                      borderRadius: 4,
                      border: "1px solid #cbd5e1",
                      width: "100%",
                    }}
                  />
                </div>
              </div>

              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  fontSize: 13,
                }}
              >
                <input
                  type="checkbox"
                  checked={resetImmediately}
                  onChange={(e) => setResetImmediately(e.target.checked)}
                  disabled={sendingRecovery}
                  data-testid="auth-admin-recovery-immediate"
                />
                <span>{message(ADMIN_MSG.AUTH_RECOVERY_IMMEDIATE_LABEL)}</span>
              </label>

              <div>
                <button
                  type="submit"
                  disabled={sendingRecovery}
                  data-testid="auth-admin-recovery-submit"
                  style={buttonStyle}
                >
                  {sendingRecovery
                    ? message(ADMIN_MSG.AUTH_RECOVERY_SUBMITTING)
                    : message(ADMIN_MSG.AUTH_RECOVERY_SUBMIT)}
                </button>
              </div>
            </form>

            {recoveryStepUpOpen && (
              <InlineStepUpPrompt
                testIdPrefix="auth-admin-recovery-stepup"
                passkeyAvailable={adminPasskeyAvailable}
                onVerified={onRecoveryStepUpVerified}
                onCancel={() => setRecoveryStepUpOpen(false)}
              />
            )}

            {recoveryError && (
              <div
                role="alert"
                data-testid="auth-admin-recovery-error"
                style={{ marginTop: 8, color: "#991b1b", fontSize: 13 }}
              >
                {recoveryError}
              </div>
            )}

            {recoveryResult && (
              <div
                role="status"
                data-testid="auth-admin-recovery-status"
                style={{ marginTop: 8, color: "#166534", fontSize: 13 }}
              >
                {recoveryResult.message} ({recoveryResult.recoveryMode})
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};

const SummaryCard: React.FC<{ label: string; children: React.ReactNode }> = ({
  label,
  children,
}) => (
  <div
    style={{
      padding: 12,
      background: "#ffffff",
      border: "1px solid #e2e8f0",
      borderRadius: 6,
    }}
  >
    <div style={{ fontSize: 12, color: "#64748b", marginBottom: 4 }}>{label}</div>
    <div style={{ fontSize: 16, fontWeight: 600 }}>{children}</div>
  </div>
);

const buttonStyle: React.CSSProperties = {
  padding: "6px 14px",
  borderRadius: 4,
  border: "1px solid #0284c7",
  backgroundColor: "#0284c7",
  color: "#ffffff",
  fontWeight: 600,
  cursor: "pointer",
};

const dangerButtonStyle: React.CSSProperties = {
  padding: "4px 10px",
  borderRadius: 4,
  border: "1px solid #dc2626",
  backgroundColor: "#dc2626",
  color: "#ffffff",
  fontWeight: 600,
  fontSize: 12,
  cursor: "pointer",
};

const secondaryButtonStyle: React.CSSProperties = {
  padding: "4px 10px",
  borderRadius: 4,
  border: "1px solid #cbd5e1",
  backgroundColor: "#ffffff",
  color: "#0f172a",
  fontWeight: 600,
  fontSize: 12,
  cursor: "pointer",
};

const tableStyle: React.CSSProperties = {
  width: "100%",
  borderCollapse: "collapse",
  fontSize: 13,
};

const thStyle: React.CSSProperties = {
  textAlign: "left",
  padding: "8px 10px",
  borderBottom: "2px solid #e2e8f0",
  background: "#f8fafc",
};

const tdStyle: React.CSSProperties = {
  padding: "8px 10px",
  borderBottom: "1px solid #e2e8f0",
  verticalAlign: "top",
};
