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

export type AuthCheckStatus = "PASS" | "WARN" | "FAIL";

export interface AuthInfraCheck {
  code: string;
  label: string;
  status: AuthCheckStatus;
  summary: string;
  remediation: string;
}

export interface AuthAccountReadinessSummary {
  totalAccounts: number;
  internalAccounts: number;
  directoryAccounts: number;
  readyCount: number;
  missingEmailCount: number;
  malformedEmailCount: number;
  duplicateEmailCount: number;
  unverifiedEmailCount: number;
  mfaEnrolledCount: number;
  totpEnrolledCount: number;
  passkeyEnrolledCount: number;
}

export interface AuthAccountReadinessItem {
  userName: string;
  providerType: string;
  email: string;
  emailVerified: boolean;
  mfaEnrollmentState: string;
  totpCount: number;
  passkeyCount: number;
  recoveryCodeCount: number;
  issues: string[];
}

export interface AuthReadinessReport {
  generatedAt: string;
  mfaMode: string;
  passwordMinLength: number;
  mailConfigured: boolean;
  mailSource: string;
  clusterKeyFingerprint: string;
  overallStatus: AuthCheckStatus;
  infraChecks: AuthInfraCheck[];
  accountSummary: AuthAccountReadinessSummary;
  accountIssues: AuthAccountReadinessItem[];
}

export interface AuthMailTestResult {
  sent: boolean;
  recipient: string;
  source: string;
  message: string;
}

export interface ProfileEmailStatus {
  userName: string;
  email: string;
  emailVerified: boolean;
  emailVerifiedAt: string | null;
  pendingEmail: string;
  emailEditable: boolean;
  emailRequired: boolean;
  providerType: string;
}

export interface ProfileEmailActionResult {
  verificationSent: boolean;
  appliedImmediately: boolean;
  email: string;
  pendingEmail: string;
  emailVerified: boolean;
  message: string;
}

export interface ProfileMfaStatus {
  userName: string;
  mfaMode: string;
  mfaRequired: boolean;
  totpEnabled: boolean;
  passkeyCount: number;
  recoveryCodesRemaining: number;
  canDisableTotp: boolean;
  stepUpActive: boolean;
  stepUpExpiresAt: string | null;
}

export interface MfaStepUpResponse {
  verified: boolean;
  expiresAtEpochMs: number;
  message: string;
}

export interface TotpEnrollStartResponse {
  totpId: string;
  otpauthUri: string;
  manualSecret: string;
  issuer: string;
  accountName: string;
  digits: number;
  periodSeconds: number;
}

export interface TotpEnrollConfirmResponse {
  enrolled: boolean;
  recoveryCodes: string[];
  message: string;
}

export interface RecoveryCodesRegenerateResponse {
  recoveryCodes: string[];
  message: string;
}

export interface MfaActionResult {
  success: boolean;
  message: string;
}

export interface PasskeySummary {
  passkeyId: string;
  label: string;
  aaguid: string | null;
  transports: string[];
  backupEligible: boolean;
  backupState: boolean;
  createdAt: string | null;
  lastUsedAt: string | null;
}

export interface PasskeyListResponse {
  passkeys: PasskeySummary[];
  canDeleteLastPasskey: boolean;
}

export interface PasskeyOptionsResponse {
  challengeTxId: string;
  optionsJson: string;
}

export interface PasskeyRegisterFinishResponse {
  registered: boolean;
  passkey: PasskeySummary | null;
  recoveryCodes: string[];
  message: string;
}

/** One trusted (remembered) device (#9320). Metadata only — never token material. */
export interface TrustedDeviceSummary {
  deviceId: string;
  label: string;
  createdAt: string | null;
  expiresAt: string | null;
  lastUsedAt: string | null;
}

export interface TrustedDeviceListResponse {
  trustedDevices: TrustedDeviceSummary[];
  rememberDeviceDays: number;
}

/**
 * One active SSO session for the signed-in user (#9909). Metadata only — never
 * raw IdP subjects, session indexes, tokens, or full registration hashes.
 */
export interface MySsoSessionSummary {
  protocol: string;
  providerId: string;
  registrationIdHashPrefix: string;
  createdAtEpochMs: number | null;
  expiresAtEpochMs: number | null;
}

export interface MySsoSessionListResponse {
  sessions: MySsoSessionSummary[];
  passkeyAvailable: boolean;
}

export interface AdminRecoveryRequest {
  targetUserName: string;
  verificationNote: string;
  resetImmediately: boolean;
}

export interface AdminRecoveryResponse {
  issued: boolean;
  targetUserName: string;
  recoveryMode: string;
  delivery: string;
  expiresAt: string;
  message: string;
}

/** Metadata-only TOTP factor summary for the Admin factor inspector (#9240). Never a secret. */
export interface AdminTotpFactorSummary {
  totpId: string;
  label: string;
  algorithm: string;
  digits: number;
  periodSeconds: number;
  status: string;
  createdAt: string | null;
  verifiedAt: string | null;
  lastUsedAt: string | null;
}

/** Enrolled MFA factor metadata for one user (#9240). */
export interface AdminUserFactorsResponse {
  userName: string;
  providerType: string;
  mfaEnrollmentState: string;
  passkeys: PasskeySummary[];
  totpFactors: AdminTotpFactorSummary[];
  /** Metadata-only trusted-device summaries (#9402). */
  trustedDevices: TrustedDeviceSummary[];
  trustedDeviceCount: number;
  recoveryCodesRemaining: number;
}

/** Per-user account security policy and MFA enforcement cohort (#9400). */
export interface AdminUserPolicy {
  userName: string;
  /** Provider type of the target account when the server reports it (#9400). */
  providerType?: string;
  accountPolicy: string;
  mfaEnforcementCohort: string | null;
  /** MFA enrollment state reported by the server when present (#9400). */
  mfaEnrollmentState?: string;
  systemServiceUser: boolean;
  /** ISO-8601 UTC last-update timestamp reported by the server, or null (#9400). */
  updatedAt?: string | null;
}

/** Admin update draft for a user's account security policy and cohort (#9400). */
export interface AdminUserPolicyUpdate {
  accountPolicy: string;
  mfaEnforcementCohort: string | null;
}

/**
 * PR #9758 naming aliases for the unified #9400 policy types (the endpoint shipped on main via
 * #9583 as {@code AdminUserPolicy*}; #9758's refinements were ported onto that contract).
 */
export type AdminUserSecurityPolicyRequest = AdminUserPolicyUpdate;
export type AdminUserSecurityPolicyResponse = AdminUserPolicy;

/** One linked external SSO identity for a target user (#9401). Metadata only. */
export interface AdminUserSsoLink {
  providerId: string;
  providerType: string;
  subject: string;
  linkedAtEpochMs: number | null;
}

/**
 * One active SSO session registration for a target user (#9657). Metadata only: protocol,
 * provider, opaque registration-hash prefix, and epoch-millis instants — never raw IdP subjects
 * or session indexes.
 */
export interface AdminSsoSessionSummary {
  protocol: string;
  providerId: string;
  registrationIdHashPrefix: string | null;
  createdAtEpochMs: number | null;
  expiresAtEpochMs: number | null;
}
