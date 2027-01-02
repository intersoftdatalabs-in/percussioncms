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

import { del, get, getBinary, isApiError, post, put } from "../client";
import { PATHS } from "../paths";
import { isStepUpRequiredError, unwrapMfaActionResult } from "./authMfaApi";
import type {
  AdminRecoveryRequest,
  AdminRecoveryResponse,
  AdminTotpFactorSummary,
  AdminUserFactorsResponse,
  AdminSsoSessionSummary,
  AdminUserPolicy,
  AdminUserPolicyUpdate,
  AdminUserSsoLink,
  AuthAccountReadinessItem,
  AuthAccountReadinessSummary,
  AuthCheckStatus,
  AuthInfraCheck,
  AuthMailTestResult,
  AuthReadinessReport,
  MfaActionResult,
  PasskeySummary,
  TrustedDeviceSummary,
} from "./types";

export const AUTH_READINESS_REPORT_ROOT = "AuthReadinessReport";
export const AUTH_INFRA_CHECK_ROOT = "AuthInfraCheck";
export const AUTH_ACCOUNT_READINESS_ITEM_ROOT = "AuthAccountReadinessItem";
export const AUTH_MAIL_TEST_RESULT_ROOT = "AuthMailTestResult";
export const ADMIN_RECOVERY_RESPONSE_ROOT = "AdminRecoveryResponse";
export const ADMIN_USER_FACTORS_ROOT = "AdminUserFactorsResponse";
export const ADMIN_TOTP_FACTOR_ROOT = "AdminTotpFactorSummary";
export const PASSKEY_SUMMARY_ROOT = "PasskeySummary";
export const TRUSTED_DEVICE_SUMMARY_ROOT = "TrustedDeviceSummary";
export const ADMIN_USER_POLICY_ROOT = "AdminUserPolicyResponse";
/** PR #9758 alias root for the unified #9400 policy response (accepted on unwrap). */
export const ADMIN_USER_SECURITY_POLICY_ROOT = "AdminUserSecurityPolicyResponse";
export const ADMIN_USER_SECURITY_POLICY_REQUEST_ROOT = "AdminUserSecurityPolicyRequest";
export const ADMIN_SSO_SESSION_SUMMARY_ROOT = "AdminSsoSessionSummary";

export class AuthReadinessForbiddenError extends Error {
  readonly status = 403;
  constructor(message = "Admin role required to access auth readiness") {
    super(message);
    this.name = "AuthReadinessForbiddenError";
  }
}

export class StepUpRequiredError extends Error {
  readonly status = 428;
  constructor(
    message = "Confirm two-step verification before completing this action.",
  ) {
    super(message);
    this.name = "StepUpRequiredError";
  }
}

function rethrowIfForbidden(err: unknown): never {
  if (isApiError(err) && err.status === 403) {
    throw new AuthReadinessForbiddenError(
      typeof err.body === "string" && err.body.trim()
        ? err.body.trim()
        : "Admin role required to access auth readiness",
    );
  }
  throw err;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value != null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNumber(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim()) {
    const n = Number(value);
    if (Number.isFinite(n)) {
      return n;
    }
  }
  return fallback;
}

function asCheckStatus(value: unknown, fallback: AuthCheckStatus = "WARN"): AuthCheckStatus {
  if (value === "PASS" || value === "WARN" || value === "FAIL") {
    return value;
  }
  return fallback;
}

function unwrapList<T>(
  raw: unknown,
  rootKey: string,
  mapItem: (rec: Record<string, unknown>) => T | null,
): T[] {
  if (raw == null) {
    return [];
  }
  if (Array.isArray(raw)) {
    const out: T[] = [];
    for (const item of raw) {
      const rec = asRecord(item);
      if (!rec) continue;
      const inner = asRecord(rec[rootKey]) ?? rec;
      const mapped = mapItem(inner);
      if (mapped != null) out.push(mapped);
    }
    return out;
  }
  const rec = asRecord(raw);
  if (!rec) {
    return [];
  }
  const wrapped = rec[rootKey] ?? rec[rootKey.charAt(0).toLowerCase() + rootKey.slice(1)];
  if (wrapped != null && wrapped !== raw) {
    return unwrapList(wrapped, rootKey, mapItem);
  }
  const single = mapItem(rec);
  return single != null ? [single] : [];
}

function asStringArray(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.filter((v): v is string => typeof v === "string");
  }
  if (typeof raw === "string" && raw.trim()) {
    return [raw.trim()];
  }
  return [];
}

function mapInfraCheck(rec: Record<string, unknown>): AuthInfraCheck | null {
  if (typeof rec.code !== "string" && typeof rec.label !== "string") {
    return null;
  }
  return {
    code: asString(rec.code),
    label: asString(rec.label),
    status: asCheckStatus(rec.status, "WARN"),
    summary: asString(rec.summary),
    remediation: asString(rec.remediation),
  };
}

function mapAccountItem(rec: Record<string, unknown>): AuthAccountReadinessItem | null {
  if (typeof rec.userName !== "string") {
    return null;
  }
  return {
    userName: rec.userName,
    providerType: asString(rec.providerType, "INTERNAL"),
    email: asString(rec.email),
    emailVerified: Boolean(rec.emailVerified),
    mfaEnrollmentState: asString(rec.mfaEnrollmentState, "NONE"),
    totpCount: asNumber(rec.totpCount),
    passkeyCount: asNumber(rec.passkeyCount),
    recoveryCodeCount: asNumber(rec.recoveryCodeCount),
    issues: asStringArray(rec.issues),
  };
}

function mapSummary(raw: unknown): AuthAccountReadinessSummary {
  const rec = asRecord(raw) ?? {};
  return {
    totalAccounts: asNumber(rec.totalAccounts),
    internalAccounts: asNumber(rec.internalAccounts),
    directoryAccounts: asNumber(rec.directoryAccounts),
    readyCount: asNumber(rec.readyCount),
    missingEmailCount: asNumber(rec.missingEmailCount),
    malformedEmailCount: asNumber(rec.malformedEmailCount),
    duplicateEmailCount: asNumber(rec.duplicateEmailCount),
    unverifiedEmailCount: asNumber(rec.unverifiedEmailCount),
    mfaEnrolledCount: asNumber(rec.mfaEnrolledCount),
    totpEnrolledCount: asNumber(rec.totpEnrolledCount),
    passkeyEnrolledCount: asNumber(rec.passkeyEnrolledCount),
  };
}

function isReportShape(o: Record<string, unknown>): boolean {
  return (
    "overallStatus" in o ||
    "infraChecks" in o ||
    "accountSummary" in o ||
    "mfaMode" in o
  );
}

export function unwrapAuthReadinessReport(payload: unknown): AuthReadinessReport {
  const root = asRecord(payload) ?? {};
  const wrapped = asRecord(
    root[AUTH_READINESS_REPORT_ROOT] ?? root.authReadinessReport,
  );
  const body = wrapped && isReportShape(wrapped) ? wrapped : isReportShape(root) ? root : {};

  return {
    generatedAt: asString(body.generatedAt),
    mfaMode: asString(body.mfaMode, "optional"),
    passwordMinLength: asNumber(body.passwordMinLength, 12),
    mailConfigured: Boolean(body.mailConfigured),
    mailSource: asString(body.mailSource, "UNCONFIGURED"),
    clusterKeyFingerprint: asString(body.clusterKeyFingerprint),
    overallStatus: asCheckStatus(body.overallStatus, "WARN"),
    infraChecks: unwrapList(body.infraChecks, AUTH_INFRA_CHECK_ROOT, mapInfraCheck),
    accountSummary: mapSummary(body.accountSummary),
    accountIssues: unwrapList(
      body.accountIssues,
      AUTH_ACCOUNT_READINESS_ITEM_ROOT,
      mapAccountItem,
    ),
  };
}

export function unwrapAuthMailTestResult(payload: unknown): AuthMailTestResult {
  const root = asRecord(payload) ?? {};
  const wrapped = asRecord(
    root[AUTH_MAIL_TEST_RESULT_ROOT] ?? root.authMailTestResult,
  );
  const body =
    wrapped && ("sent" in wrapped || "message" in wrapped) ? wrapped : root;
  return {
    sent: Boolean(body.sent),
    recipient: asString(body.recipient),
    source: asString(body.source),
    message: asString(body.message),
  };
}

export async function fetchAuthReadinessReport(): Promise<AuthReadinessReport> {
  try {
    const payload = await get<unknown>(PATHS.AUTH_ADMIN_READINESS);
    return unwrapAuthReadinessReport(payload);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/** Download format for {@code GET /services/auth/admin/readiness/export} (#9566). */
export type AuthReadinessExportFormat = "json" | "csv";

/** Raw export payload with transport metadata for the download helper. */
export interface AuthReadinessExportResult {
  bytes: Uint8Array<ArrayBuffer>;
  contentType: string;
  contentDisposition: string;
  format: AuthReadinessExportFormat;
}

/** Fallback attachment filenames (fixed server-side, mirrored for offline parsing). */
export const AUTH_READINESS_EXPORT_DEFAULT_FILENAME: Record<
  AuthReadinessExportFormat,
  string
> = {
  json: "auth-readiness-report.json",
  csv: "auth-readiness-report.csv",
};

/** Normalize a caller-supplied format to {@code json} or {@code csv} (default json). */
export function normalizeAuthReadinessExportFormat(
  value: string | null | undefined,
): AuthReadinessExportFormat {
  return String(value ?? "")
    .trim()
    .toLowerCase() === "csv"
    ? "csv"
    : "json";
}

/** Build the query string (including leading {@code ?}) for the export endpoint. */
export function buildAuthReadinessExportQueryString(
  format: string | null | undefined,
): string {
  return `?format=${normalizeAuthReadinessExportFormat(format)}`;
}

/**
 * Download the secret-redacted auth readiness report as JSON or CSV.
 *
 * <p>Admin-only on the server; 403 maps to {@link AuthReadinessForbiddenError}. The response is
 * an attachment with {@code Cache-Control: no-store}.
 */
export async function exportAuthReadiness(
  format: string | null | undefined = "json",
): Promise<AuthReadinessExportResult> {
  const normalized = normalizeAuthReadinessExportFormat(format);
  try {
    const res = await getBinary(
      `${PATHS.AUTH_ADMIN_READINESS_EXPORT}${buildAuthReadinessExportQueryString(normalized)}`,
    );
    return {
      bytes: res.bytes,
      contentType: res.contentType,
      contentDisposition: res.contentDisposition,
      format: normalized,
    };
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/**
 * Filename from a {@code Content-Disposition} header. Prefers RFC 5987 {@code filename*};
 * falls back to the fixed default filename for the format. Never a filesystem path.
 */
export function parseAuthReadinessExportFilename(
  header: string | null | undefined,
  format: AuthReadinessExportFormat,
): string {
  const raw = header == null ? "" : String(header);
  if (raw.trim()) {
    const star = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(raw);
    if (star) {
      try {
        const decoded = decodeURIComponent(star[1].trim().replace(/^"+|"+$/g, ""));
        if (decoded.trim()) {
          return decoded.trim();
        }
      } catch {
        const fallback = star[1].trim().replace(/^"+|"+$/g, "");
        if (fallback) {
          return fallback;
        }
      }
    }
    const quoted = /filename\s*=\s*"([^"]+)"/i.exec(raw);
    if (quoted?.[1]?.trim()) {
      return quoted[1].trim();
    }
    const unquoted = /filename\s*=\s*([^;]+)/i.exec(raw);
    if (unquoted?.[1]?.trim()) {
      return unquoted[1].trim().replace(/^"+|"+$/g, "");
    }
  }
  return AUTH_READINESS_EXPORT_DEFAULT_FILENAME[format];
}

/**
 * Trigger a browser download of an exported readiness report. Prefers an object URL and falls
 * back to a data URI; revocation is deferred so Firefox can start the download. No-op outside
 * a DOM runtime. Not a filesystem write.
 */
export function downloadAuthReadinessExport(result: AuthReadinessExportResult): void {
  if (typeof document === "undefined") {
    return;
  }
  const filename = parseAuthReadinessExportFilename(
    result.contentDisposition,
    result.format,
  );
  const mime =
    result.format === "csv" ? "text/csv;charset=utf-8" : "application/json";
  const blob = new Blob([result.bytes as BlobPart], { type: mime });
  let href: string;
  let objectUrl: string | null = null;
  if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
    objectUrl = URL.createObjectURL(blob);
    href = objectUrl;
  } else {
    href = `data:${mime},${encodeURIComponent(new TextDecoder().decode(result.bytes))}`;
  }
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (objectUrl && typeof URL.revokeObjectURL === "function") {
    const toRevoke = objectUrl;
    globalThis.setTimeout(() => {
      URL.revokeObjectURL(toRevoke);
    }, 1000);
  }
}

export async function sendAuthMailTest(recipient: string): Promise<AuthMailTestResult> {
  const cleanRecipient = (recipient ?? "").trim();
  if (!cleanRecipient) {
    throw new Error("Recipient email address is required");
  }
  try {
    const payload = await post<unknown>(PATHS.AUTH_ADMIN_MAIL_TEST, {
      AuthMailTestRequest: { recipient: cleanRecipient },
    });
    return unwrapAuthMailTestResult(payload);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

export function unwrapAdminRecoveryResponse(
  payload: unknown,
): AdminRecoveryResponse {
  const root = asRecord(payload) ?? {};
  const wrapped = asRecord(
    root[ADMIN_RECOVERY_RESPONSE_ROOT] ?? root.adminRecoveryResponse,
  );
  const body =
    wrapped && ("issued" in wrapped || "recoveryMode" in wrapped) ? wrapped : root;
  return {
    issued: Boolean(body.issued),
    targetUserName: asString(body.targetUserName),
    recoveryMode: asString(body.recoveryMode),
    delivery: asString(body.delivery),
    expiresAt: asString(body.expiresAt),
    message: asString(body.message),
  };
}

export async function initiateAdminRecovery(
  request: AdminRecoveryRequest,
): Promise<AdminRecoveryResponse> {
  const cleanTarget = (request.targetUserName ?? "").trim();
  const cleanNote = (request.verificationNote ?? "").trim();
  if (!cleanTarget) {
    throw new Error("Target user name is required");
  }
  if (!cleanNote) {
    throw new Error("Verification note is required");
  }
  try {
    const payload = await post<unknown>(PATHS.AUTH_ADMIN_RECOVERY, {
      AdminRecoveryRequest: {
        targetUserName: cleanTarget,
        verificationNote: cleanNote,
        resetImmediately: Boolean(request.resetImmediately),
      },
    });
    return unwrapAdminRecoveryResponse(payload);
  } catch (err) {
    if (isStepUpRequiredError(err)) {
      const rec = asRecord((err as { body?: unknown }).body);
      const msg =
        rec && typeof rec.message === "string" && rec.message.trim()
          ? rec.message
          : undefined;
      throw new StepUpRequiredError(msg);
    }
    rethrowIfForbidden(err);
  }
}

function asNullableString(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

function mapPasskeySummary(rec: Record<string, unknown>): PasskeySummary | null {
  if (typeof rec.passkeyId !== "string") {
    return null;
  }
  return {
    passkeyId: rec.passkeyId,
    label: asString(rec.label),
    aaguid: asNullableString(rec.aaguid),
    transports: asStringArray(rec.transports),
    backupEligible: Boolean(rec.backupEligible),
    backupState: Boolean(rec.backupState),
    createdAt: asNullableString(rec.createdAt),
    lastUsedAt: asNullableString(rec.lastUsedAt),
  };
}

function mapTrustedDeviceSummary(
  rec: Record<string, unknown>,
): TrustedDeviceSummary | null {
  if (typeof rec.deviceId !== "string" || !rec.deviceId) {
    return null;
  }
  // Metadata only: raw token/tokenHash fields in a payload are deliberately dropped (#9402).
  return {
    deviceId: rec.deviceId,
    label: asString(rec.label, "Browser"),
    createdAt: asNullableString(rec.createdAt),
    expiresAt: asNullableString(rec.expiresAt),
    lastUsedAt: asNullableString(rec.lastUsedAt),
  };
}

function mapTotpFactorSummary(
  rec: Record<string, unknown>,
): AdminTotpFactorSummary | null {
  if (typeof rec.totpId !== "string") {
    return null;
  }
  // Metadata only: any secret-shaped fields in a payload are deliberately dropped (#9240).
  return {
    totpId: rec.totpId,
    label: asString(rec.label),
    algorithm: asString(rec.algorithm, "SHA1"),
    digits: asNumber(rec.digits, 6),
    periodSeconds: asNumber(rec.periodSeconds, 30),
    status: asString(rec.status, "ACTIVE"),
    createdAt: asNullableString(rec.createdAt),
    verifiedAt: asNullableString(rec.verifiedAt),
    lastUsedAt: asNullableString(rec.lastUsedAt),
  };
}

export function unwrapAdminUserFactorsResponse(
  payload: unknown,
): AdminUserFactorsResponse {
  const root = asRecord(payload) ?? {};
  const wrapped = asRecord(
    root[ADMIN_USER_FACTORS_ROOT] ?? root.adminUserFactorsResponse,
  );
  const body =
    wrapped && ("userName" in wrapped || "passkeys" in wrapped) ? wrapped : root;
  return {
    userName: asString(body.userName),
    providerType: asString(body.providerType, "INTERNAL"),
    mfaEnrollmentState: asString(body.mfaEnrollmentState, "NONE"),
    passkeys: unwrapList(body.passkeys, PASSKEY_SUMMARY_ROOT, mapPasskeySummary),
    totpFactors: unwrapList(
      body.totpFactors,
      ADMIN_TOTP_FACTOR_ROOT,
      mapTotpFactorSummary,
    ),
    trustedDevices: unwrapList(
      body.trustedDevices,
      TRUSTED_DEVICE_SUMMARY_ROOT,
      mapTrustedDeviceSummary,
    ),
    trustedDeviceCount: asNumber(
      body.trustedDeviceCount,
      Array.isArray(body.trustedDevices) ? body.trustedDevices.length : 0,
    ),
    recoveryCodesRemaining: asNumber(body.recoveryCodesRemaining),
  };
}

function rethrowStepUpOrForbidden(err: unknown): never {
  if (isStepUpRequiredError(err)) {
    const rec = asRecord((err as { body?: unknown }).body);
    const msg =
      rec && typeof rec.message === "string" && rec.message.trim()
        ? rec.message
        : undefined;
    throw new StepUpRequiredError(msg);
  }
  rethrowIfForbidden(err);
}

export async function fetchAdminUserFactors(
  userName: string,
): Promise<AdminUserFactorsResponse> {
  const cleanUser = (userName ?? "").trim();
  if (!cleanUser) {
    throw new Error("Target user name is required");
  }
  try {
    const payload = await get<unknown>(PATHS.authAdminUserFactors(cleanUser));
    return unwrapAdminUserFactorsResponse(payload);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

export async function revokeAdminUserPasskey(
  userName: string,
  passkeyId: string,
): Promise<MfaActionResult> {
  const cleanUser = (userName ?? "").trim();
  const cleanPasskeyId = (passkeyId ?? "").trim();
  if (!cleanUser) {
    throw new Error("Target user name is required");
  }
  if (!cleanPasskeyId) {
    throw new Error("Passkey identifier is required");
  }
  try {
    const payload = await del<unknown>(
      PATHS.authAdminUserPasskey(cleanUser, cleanPasskeyId),
    );
    return unwrapMfaActionResult(payload);
  } catch (err) {
    rethrowStepUpOrForbidden(err);
  }
}

export async function resetAdminUserTotp(
  userName: string,
): Promise<MfaActionResult> {
  const cleanUser = (userName ?? "").trim();
  if (!cleanUser) {
    throw new Error("Target user name is required");
  }
  try {
    const payload = await del<unknown>(PATHS.authAdminUserTotp(cleanUser));
    return unwrapMfaActionResult(payload);
  } catch (err) {
    rethrowStepUpOrForbidden(err);
  }
}

export async function revokeAdminUserTrustedDevice(
  userName: string,
  deviceId: string,
): Promise<MfaActionResult> {
  const cleanUser = (userName ?? "").trim();
  const cleanDeviceId = (deviceId ?? "").trim();
  if (!cleanUser) {
    throw new Error("Target user name is required");
  }
  if (!cleanDeviceId) {
    throw new Error("Trusted device identifier is required");
  }
  try {
    const payload = await del<unknown>(
      PATHS.authAdminUserTrustedDevice(cleanUser, cleanDeviceId),
    );
    return unwrapMfaActionResult(payload);
  } catch (err) {
    rethrowStepUpOrForbidden(err);
  }
}

export async function revokeAllAdminUserTrustedDevices(
  userName: string,
): Promise<MfaActionResult> {
  const cleanUser = (userName ?? "").trim();
  if (!cleanUser) {
    throw new Error("Target user name is required");
  }
  try {
    const payload = await del<unknown>(
      PATHS.authAdminUserTrustedDevices(cleanUser),
    );
    return unwrapMfaActionResult(payload);
  } catch (err) {
    rethrowStepUpOrForbidden(err);
  }
}

export function unwrapAdminUserPolicyResponse(payload: unknown): AdminUserPolicy {
  const root = asRecord(payload) ?? {};
  const wrapped = asRecord(
    root[ADMIN_USER_POLICY_ROOT] ??
      root.adminUserPolicyResponse ??
      root[ADMIN_USER_SECURITY_POLICY_ROOT] ??
      root.adminUserSecurityPolicyResponse,
  );
  const body =
    wrapped && ("accountPolicy" in wrapped || "userName" in wrapped) ? wrapped : root;
  return {
    userName: asString(body.userName),
    providerType: asString(body.providerType, "INTERNAL"),
    accountPolicy: asString(body.accountPolicy, "INTERACTIVE_MFA_REQUIRED"),
    mfaEnforcementCohort: asNullableString(body.mfaEnforcementCohort),
    mfaEnrollmentState: asString(body.mfaEnrollmentState, "NONE"),
    systemServiceUser: Boolean(body.systemServiceUser),
    updatedAt: asNullableString(body.updatedAt),
  };
}

/** PR #9758 alias for {@link unwrapAdminUserPolicyResponse}. */
export const unwrapAdminUserSecurityPolicyResponse = unwrapAdminUserPolicyResponse;

export async function fetchAdminUserPolicy(
  userName: string,
): Promise<AdminUserPolicy> {
  const cleanUser = (userName ?? "").trim();
  if (!cleanUser) {
    throw new Error("Target user name is required");
  }
  try {
    const payload = await get<unknown>(PATHS.authAdminUserPolicy(cleanUser));
    return unwrapAdminUserPolicyResponse(payload);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

export async function updateAdminUserPolicy(
  userName: string,
  update: AdminUserPolicyUpdate,
): Promise<AdminUserPolicy> {
  const cleanUser = (userName ?? "").trim();
  if (!cleanUser) {
    throw new Error("Target user name is required");
  }
  const cleanPolicy = (update?.accountPolicy ?? "").trim();
  if (!cleanPolicy) {
    throw new Error("Account policy is required");
  }
  const cleanCohort = (update?.mfaEnforcementCohort ?? "").trim();
  try {
    const payload = await put<unknown>(PATHS.authAdminUserPolicy(cleanUser), {
      AdminUserPolicyRequest: {
        accountPolicy: cleanPolicy,
        mfaEnforcementCohort: cleanCohort ? cleanCohort : null,
      },
    });
    return unwrapAdminUserPolicyResponse(payload);
  } catch (err) {
    rethrowStepUpOrForbidden(err);
  }
}

/** PR #9758 aliases for the unified #9400 policy endpoints. */
export const fetchAdminUserSecurityPolicy = fetchAdminUserPolicy;
export const updateAdminUserSecurityPolicy = updateAdminUserPolicy;

function unwrapAdminSsoLinkArray(raw: unknown): unknown[] {
  if (Array.isArray(raw)) {
    return raw;
  }
  const rec = asRecord(raw);
  if (!rec) {
    return [];
  }
  for (const key of [
    "ArrayList",
    "ssoLinks",
    "items",
    "links",
    "SsoLinkedIdentity",
    "ssoLinkedIdentity",
  ]) {
    const candidate = rec[key];
    if (Array.isArray(candidate)) {
      return candidate;
    }
  }
  if (typeof rec.providerId === "string" || asRecord(rec.SsoLinkedIdentity)) {
    return [raw];
  }
  return [];
}

function mapAdminUserSsoLink(rec: Record<string, unknown>): AdminUserSsoLink | null {
  if (typeof rec.providerId !== "string" || !rec.providerId) {
    return null;
  }
  if (typeof rec.subject !== "string") {
    return null;
  }
  // Metadata only: any token/secret-shaped fields in a payload are deliberately dropped (#9401).
  const type = rec.providerType;
  return {
    providerId: rec.providerId,
    providerType: type === "SAML" || type === "OIDC" ? type : "",
    subject: rec.subject,
    linkedAtEpochMs:
      typeof rec.linkedAtEpochMs === "number" ? rec.linkedAtEpochMs : null,
  };
}

export function unwrapAdminUserSsoLinks(payload: unknown): AdminUserSsoLink[] {
  const out: AdminUserSsoLink[] = [];
  for (const raw of unwrapAdminSsoLinkArray(payload)) {
    const rec = asRecord(raw);
    if (!rec) continue;
    const inner = asRecord(rec.SsoLinkedIdentity) ?? rec;
    const mapped = mapAdminUserSsoLink(inner);
    if (mapped) out.push(mapped);
  }
  return out;
}

export async function fetchAdminUserSsoLinks(
  userName: string,
): Promise<AdminUserSsoLink[]> {
  const cleanUser = (userName ?? "").trim();
  if (!cleanUser) {
    throw new Error("Target user name is required");
  }
  try {
    const payload = await get<unknown>(PATHS.authAdminUserSsoLinks(cleanUser));
    return unwrapAdminUserSsoLinks(payload);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

export async function unlinkAdminUserSsoLink(
  userName: string,
  providerId: string,
  subject: string,
): Promise<MfaActionResult> {
  const cleanUser = (userName ?? "").trim();
  const cleanProvider = (providerId ?? "").trim();
  const cleanSubject = (subject ?? "").trim();
  if (!cleanUser) {
    throw new Error("Target user name is required");
  }
  if (!cleanProvider) {
    throw new Error("Provider id is required");
  }
  if (!cleanSubject) {
    throw new Error("Identity subject is required");
  }
  try {
    const payload = await del<unknown>(
      PATHS.authAdminUserSsoLink(cleanUser, cleanProvider, cleanSubject),
    );
    return unwrapMfaActionResult(payload);
  } catch (err) {
    rethrowStepUpOrForbidden(err);
  }
}

function unwrapAdminSsoSessionArray(raw: unknown): unknown[] {
  if (Array.isArray(raw)) {
    return raw;
  }
  const rec = asRecord(raw);
  if (!rec) {
    return [];
  }
  for (const key of [
    "ArrayList",
    "sessions",
    "items",
    "AdminSsoSessionSummary",
    "adminSsoSessionSummary",
  ]) {
    const candidate = rec[key];
    if (Array.isArray(candidate)) {
      return candidate;
    }
  }
  if (typeof rec.providerId === "string" || asRecord(rec.AdminSsoSessionSummary)) {
    return [raw];
  }
  return [];
}

function asNullableNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim()) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function mapAdminSsoSessionSummary(
  rec: Record<string, unknown>,
): AdminSsoSessionSummary | null {
  if (typeof rec.providerId !== "string" || !rec.providerId) {
    return null;
  }
  // Metadata only: any subject/session-key/hash fields in a payload are deliberately dropped
  // (#9657) — only the opaque registration-hash prefix the server sends is surfaced.
  const protocol = rec.protocol;
  return {
    protocol: protocol === "SAML" || protocol === "OIDC" ? protocol : asString(protocol),
    providerId: rec.providerId,
    registrationIdHashPrefix:
      typeof rec.registrationIdHashPrefix === "string" && rec.registrationIdHashPrefix
        ? rec.registrationIdHashPrefix
        : null,
    createdAtEpochMs: asNullableNumber(rec.createdAtEpochMs),
    expiresAtEpochMs: asNullableNumber(rec.expiresAtEpochMs),
  };
}

export function unwrapAdminUserSsoSessions(
  payload: unknown,
): AdminSsoSessionSummary[] {
  const out: AdminSsoSessionSummary[] = [];
  for (const raw of unwrapAdminSsoSessionArray(payload)) {
    const rec = asRecord(raw);
    if (!rec) continue;
    const inner = asRecord(rec.AdminSsoSessionSummary) ?? rec;
    const mapped = mapAdminSsoSessionSummary(inner);
    if (mapped) out.push(mapped);
  }
  return out;
}

export async function fetchAdminUserSsoSessions(
  userName: string,
): Promise<AdminSsoSessionSummary[]> {
  const cleanUser = (userName ?? "").trim();
  if (!cleanUser) {
    throw new Error("Target user name is required");
  }
  try {
    const payload = await get<unknown>(PATHS.authAdminUserSsoSessions(cleanUser));
    return unwrapAdminUserSsoSessions(payload);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

export async function revokeAllAdminUserSsoSessions(
  userName: string,
): Promise<MfaActionResult> {
  const cleanUser = (userName ?? "").trim();
  if (!cleanUser) {
    throw new Error("Target user name is required");
  }
  try {
    const payload = await post<unknown>(
      PATHS.authAdminUserSsoSessionsRevokeAll(cleanUser),
    );
    return unwrapMfaActionResult(payload);
  } catch (err) {
    rethrowStepUpOrForbidden(err);
  }
}

export async function revokeAdminUserSsoSession(
  userName: string,
  sessionHandle: string,
): Promise<MfaActionResult> {
  const cleanUser = (userName ?? "").trim();
  if (!cleanUser) {
    throw new Error("Target user name is required");
  }
  const cleanHandle = (sessionHandle ?? "").trim();
  if (!cleanHandle) {
    throw new Error("Session handle is required");
  }
  try {
    const payload = await del<unknown>(
      PATHS.authAdminUserSsoSession(cleanUser, cleanHandle),
    );
    return unwrapMfaActionResult(payload);
  } catch (err) {
    rethrowStepUpOrForbidden(err);
  }
}
