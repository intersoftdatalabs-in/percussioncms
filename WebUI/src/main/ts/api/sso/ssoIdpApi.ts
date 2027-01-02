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

import { del, get, isApiError, post, put } from "../client";
import { PATHS } from "../paths";
import type {
  SsoClaimMappingOutcome,
  SsoClaimMappingPreviewRequest,
  SsoClaimMappingPreviewResult,
  SsoIdpActiveSessions,
  SsoIdpCertificate,
  SsoIdpConfig,
  SsoIdpConfigImportResult,
  SsoIdpConfigImportRow,
  SsoIdpConfigTestResult,
  SsoIdpSessionRevocationResult,
  SsoIdpSessionSummary,
  SsoJwksDiagnostics,
  SsoOidcDiscoveryChange,
  SsoOidcDiscoveryRefreshResult,
  SsoRoleSyncMode,
  SsoSamlBinding,
} from "./types";

export class SsoIdpForbiddenError extends Error {
  readonly status = 403;
  constructor(message = "Admin role required to manage SSO identity providers") {
    super(message);
    this.name = "SsoIdpForbiddenError";
  }
}

/** True when the error is the typed SSO Admin 403 (safe to show in the panel). */
export function isSsoIdpForbiddenError(err: unknown): boolean {
  return err instanceof SsoIdpForbiddenError;
}

function rethrowIfForbidden(err: unknown): never {
  if (isApiError(err) && err.status === 403) {
    throw new SsoIdpForbiddenError();
  }
  throw err;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value != null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function unwrapList(raw: unknown): unknown[] {
  if (Array.isArray(raw)) {
    return raw;
  }
  const rec = asRecord(raw);
  if (!rec) {
    return [];
  }
  // CXF/Jackson may wrap list roots depending on providers: the production mapper
  // serializes the adaptor's ArrayList as {"ArrayList":[...]} (WRAP_ROOT_VALUE uses the
  // runtime class name), while a typed root yields {"SsoIdpConfig":[...]}.
  for (const key of ["ArrayList", "SsoIdpConfig", "ssoIdpConfig", "items", "configs"]) {
    const wrapped = rec[key];
    if (Array.isArray(wrapped)) {
      return wrapped;
    }
    if (wrapped != null && wrapped !== raw) {
      const nested = unwrapList(wrapped);
      if (nested.length > 0) {
        return nested;
      }
    }
  }
  return [raw];
}

function unwrapOne(raw: unknown): Record<string, unknown> | null {
  const rec = asRecord(raw);
  if (!rec) {
    return null;
  }
  for (const key of [
    "SsoIdpConfig",
    "ssoIdpConfig",
    "SsoIdpConfigTestResult",
    "SsoIdpConfigImportResult",
    "SsoIdpActiveSessions",
    "ssoIdpActiveSessions",
    "SsoIdpSessionRevocationResult",
    "ssoIdpSessionRevocationResult",
    "SsoJwksDiagnostics",
    "SsoClaimMappingPreviewResult",
    "SsoOidcDiscoveryRefreshResult",
  ]) {
    const inner = asRecord(rec[key]);
    if (inner) {
      return inner;
    }
  }
  return rec;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function asSamlBinding(value: unknown): SsoSamlBinding | undefined {
  return value === "post" || value === "redirect" ? value : undefined;
}

function asBoolean(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function asStringArray(value: unknown): string[] {
  // The production CXF writer collapses single-element lists to a scalar (verified live,
  // #9241: one matched role arrived as a bare string), so accept scalar-or-array everywhere.
  if (typeof value === "string") {
    return value.trim() ? [value] : [];
  }
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === "string")
    : [];
}

/** Normalize a possibly-collapsed list: scalar object → one-element array (#9241). */
function asArray(value: unknown): unknown[] {
  if (Array.isArray(value)) {
    return value;
  }
  const rec = asRecord(value);
  return rec ? [rec] : [];
}

function mapMapping(value: unknown): SsoIdpConfig["claimRoleMappings"] {
  // Single-element lists collapse to a bare object on the production writer (#9241).
  const items = asArray(value);
  const out: NonNullable<SsoIdpConfig["claimRoleMappings"]> = [];
  for (const item of items) {
    const rec = asRecord(item) ?? asRecord(asRecord(item)?.ClaimRoleMapping);
    if (!rec) {
      continue;
    }
    const sourceClaim = asString(rec.sourceClaim);
    const roleName = asString(rec.roleName);
    if (!sourceClaim || !roleName) {
      continue;
    }
    out.push({
      sourceClaim,
      externalValue: asString(rec.externalValue),
      roleName,
    });
  }
  return out;
}

function mapCertificates(value: unknown): SsoIdpCertificate[] {
  const out: SsoIdpCertificate[] = [];
  for (const item of asArray(value)) {
    const rec = asRecord(item) ?? asRecord(asRecord(item)?.SsoIdpCertificate);
    if (!rec) {
      continue;
    }
    const certificate = asString(rec.certificate);
    if (certificate) {
      out.push({ certificate, notAfter: asString(rec.notAfter) });
    }
  }
  return out;
}

function mapConfig(raw: unknown): SsoIdpConfig | null {
  const rec = unwrapOne(raw);
  if (!rec || typeof rec.id !== "string") {
    return null;
  }
  const type = rec.type === "SAML" ? "SAML" : "OIDC";
  return {
    id: rec.id,
    displayName: asString(rec.displayName),
    // Display order (#9567): integer when configured; absent on legacy responses.
    displayOrder: asNumber(rec.displayOrder),
    type,
    enabled: asBoolean(rec.enabled),
    policy: rec.policy === "SSO_ONLY" ? "SSO_ONLY" : "HYBRID",
    breakGlassLocalAdminEnabled: asBoolean(rec.breakGlassLocalAdminEnabled),
    jitProvisioningEnabled: asBoolean(rec.jitProvisioningEnabled),
    // Role sync mode (#9316): AUTHORITATIVE only when the server says so; absent = ADDITIVE.
    roleSyncMode:
      rec.roleSyncMode === "AUTHORITATIVE"
        ? ("AUTHORITATIVE" satisfies SsoRoleSyncMode)
        : ("ADDITIVE" satisfies SsoRoleSyncMode),
    issuer: asString(rec.issuer),
    clientId: asString(rec.clientId),
    // Secrets are write-only on the wire; never trust/map a returned secret value.
    clientSecretConfigured: asBoolean(rec.clientSecretConfigured),
    authorizationEndpoint: asString(rec.authorizationEndpoint),
    tokenEndpoint: asString(rec.tokenEndpoint),
    tokenEndpointAuthMethod:
      rec.tokenEndpointAuthMethod === "client_secret_basic" ||
      rec.tokenEndpointAuthMethod === "client_secret_post" ||
      rec.tokenEndpointAuthMethod === "private_key_jwt"
        ? rec.tokenEndpointAuthMethod
        : "auto",
    // Provenance round-trip (#9332): undefined when the server omits it (legacy response).
    tokenEndpointAuthMethodExplicit: asBoolean(rec.tokenEndpointAuthMethodExplicit),
    jwksUri: asString(rec.jwksUri),
    userInfoEndpoint: asString(rec.userInfoEndpoint),
    endSessionEndpoint: asString(rec.endSessionEndpoint),
    redirectUri: asString(rec.redirectUri),
    scopes: asStringArray(rec.scopes),
    // OIDC claim-name overrides (#9241); absent/blank keeps the server-side defaults.
    usernameClaim: asString(rec.usernameClaim),
    emailClaim: asString(rec.emailClaim),
    groupsClaim: asString(rec.groupsClaim),
    // OIDC authentication-policy controls (#9318); absent keeps the baseline behavior.
    prompt: asString(rec.prompt),
    acrValues: asStringArray(rec.acrValues),
    maxAge: asNumber(rec.maxAge),
    requiredAcrValues: asStringArray(rec.requiredAcrValues),
    entityId: asString(rec.entityId),
    ssoServiceUrl: asString(rec.ssoServiceUrl),
    ssoServiceBinding: asSamlBinding(rec.ssoServiceBinding),
    sloServiceUrl: asString(rec.sloServiceUrl),
    sloServiceBinding: asSamlBinding(rec.sloServiceBinding),
    idpCertificate: asString(rec.idpCertificate),
    idpCertificates: mapCertificates(rec.idpCertificates),
    signingCertificate: asString(rec.signingCertificate),
    signingPrivateKeyConfigured: asBoolean(rec.signingPrivateKeyConfigured),
    // SP encryption pair (#9272): certificate is public; the private key stays write-only.
    encryptionCertificate: asString(rec.encryptionCertificate),
    encryptionPrivateKeyConfigured: asBoolean(rec.encryptionPrivateKeyConfigured),
    claimRoleMappings: mapMapping(rec.claimRoleMappings),
    // SAML protocol options and staged SP pairs (#9317): certificates/options are public;
    // staged private keys stay write-only and are never mapped from a read.
    nameIdFormat: asString(rec.nameIdFormat),
    // Stable account-selection attribute (#9422/#9416): public option, mapped like the
    // other SAML protocol options so an edit round-trips it (and the transient gate).
    stableAttribute: asString(rec.stableAttribute),
    forceAuthn: asBoolean(rec.forceAuthn),
    allowIdpInitiated: asBoolean(rec.allowIdpInitiated),
    authnContextClassRef: asString(rec.authnContextClassRef),
    secondarySigningCertificate: asString(rec.secondarySigningCertificate),
    secondarySigningPrivateKeyConfigured: asBoolean(rec.secondarySigningPrivateKeyConfigured),
    secondaryEncryptionCertificate: asString(rec.secondaryEncryptionCertificate),
    secondaryEncryptionPrivateKeyConfigured: asBoolean(
      rec.secondaryEncryptionPrivateKeyConfigured,
    ),
    // SAML metadata refresh schedule + server-maintained result (#9364); absent on legacy
    // responses keeps the historical manual-only behavior.
    metadataUrl: asString(rec.metadataUrl),
    metadataRefreshIntervalHours: asNumber(rec.metadataRefreshIntervalHours),
    metadataLastRefreshedAt: asString(rec.metadataLastRefreshedAt),
    metadataLastRefreshError: asString(rec.metadataLastRefreshError),
  };
}

function mapTestResult(raw: unknown): SsoIdpConfigTestResult {
  const rec = unwrapOne(raw) ?? {};
  return {
    id: typeof rec.id === "string" ? rec.id : "",
    type: rec.type === "SAML" ? "SAML" : rec.type === "OIDC" ? "OIDC" : undefined,
    valid: asBoolean(rec.valid),
    live: asBoolean(rec.live),
    messages: asStringArray(rec.messages),
  };
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function mapClaimMappingOutcome(value: unknown): SsoClaimMappingOutcome | null {
  const rec = asRecord(value) ?? asRecord(asRecord(value)?.SsoClaimMappingOutcome);
  if (!rec) {
    return null;
  }
  return {
    sourceClaim: asString(rec.sourceClaim),
    externalValue: asString(rec.externalValue),
    roleName: asString(rec.roleName),
    matched: asBoolean(rec.matched),
    claimValues: asStringArray(rec.claimValues),
    reason: asString(rec.reason),
    reasonCode: asString(rec.reasonCode),
  };
}

function mapClaimMappingPreviewResult(
  raw: unknown,
): SsoClaimMappingPreviewResult {
  const rec = unwrapOne(raw) ?? {};
  const mappings = asArray(rec.mappings)
    .map(mapClaimMappingOutcome)
    .filter((m): m is SsoClaimMappingOutcome => m != null);
  return {
    id: typeof rec.id === "string" ? rec.id : "",
    type: rec.type === "SAML" ? "SAML" : rec.type === "OIDC" ? "OIDC" : undefined,
    resolvedUserName: asString(rec.resolvedUserName),
    userNameSource: asString(rec.userNameSource),
    resolvedEmail: asString(rec.resolvedEmail),
    resolvedDisplayName: asString(rec.resolvedDisplayName),
    emailVerified: asBoolean(rec.emailVerified),
    effectiveUsernameClaim: asString(rec.effectiveUsernameClaim),
    effectiveEmailClaim: asString(rec.effectiveEmailClaim),
    effectiveGroupsClaim: asString(rec.effectiveGroupsClaim),
    effectiveStableAttribute: asString(rec.effectiveStableAttribute),
    groupValues: asStringArray(rec.groupValues),
    matchedRoles: asStringArray(rec.matchedRoles),
    unmatchedRoles: asStringArray(rec.unmatchedRoles),
    mappings,
    rolesCanonicalized: asBoolean(rec.rolesCanonicalized),
    messages: asStringArray(rec.messages),
  };
}

function mapJwksDiagnostics(raw: unknown): SsoJwksDiagnostics {
  const rec = unwrapOne(raw) ?? {};
  return {
    id: typeof rec.id === "string" ? rec.id : "",
    type: rec.type === "SAML" ? "SAML" : rec.type === "OIDC" ? "OIDC" : undefined,
    jwksUri: asString(rec.jwksUri),
    cached: asBoolean(rec.cached),
    keyIds: asStringArray(rec.keyIds),
    keyCount: asNumber(rec.keyCount),
    lastFetchAt: asString(rec.lastFetchAt),
    nextRefreshAt: asString(rec.nextRefreshAt),
    lastError: asString(rec.lastError),
    lastSignatureError: asString(rec.lastSignatureError),
    lastRotationAt: asString(rec.lastRotationAt),
    valid: asBoolean(rec.valid),
    messages: asStringArray(rec.messages),
  };
}

function mapDiscoveryChanges(value: unknown): SsoOidcDiscoveryChange[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const out: SsoOidcDiscoveryChange[] = [];
  for (const item of value) {
    const rec =
      asRecord(item) ?? asRecord(asRecord(item)?.SsoOidcDiscoveryChange);
    if (!rec) {
      continue;
    }
    const field = asString(rec.field);
    if (!field) {
      continue;
    }
    out.push({
      field,
      previousValue: asString(rec.previousValue),
      newValue: asString(rec.newValue),
    });
  }
  return out;
}

function mapDiscoveryResult(raw: unknown): SsoOidcDiscoveryRefreshResult {
  const rec = unwrapOne(raw) ?? {};
  const configRaw = rec.config;
  return {
    id: typeof rec.id === "string" ? rec.id : "",
    type: rec.type === "SAML" ? "SAML" : rec.type === "OIDC" ? "OIDC" : undefined,
    issuer: asString(rec.issuer),
    changed: asBoolean(rec.changed),
    changes: mapDiscoveryChanges(rec.changes),
    config: configRaw != null ? mapConfig(configRaw) ?? undefined : undefined,
    messages: asStringArray(rec.messages),
  };
}

/** GET /sso/idp-configs — Admin only; secrets redacted. */
export async function fetchSsoIdpConfigs(): Promise<SsoIdpConfig[]> {
  try {
    const raw = await get<unknown>(PATHS.SSO_IDP_CONFIGS);
    return unwrapList(raw)
      .map(mapConfig)
      .filter((c): c is SsoIdpConfig => c != null);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/** Jackson/JAXB root for the bundle import request (#9568). */
export const SSO_IDP_CONFIG_IMPORT_ROOT = "SsoIdpConfigImportRequest";

/** Filename used for the secret-redacted configuration bundle download (#9568). */
export const SSO_IDP_CONFIG_BUNDLE_FILENAME = "sso-idp-configs-export.json";

function mapBundleImportRow(raw: unknown): SsoIdpConfigImportRow | null {
  const rec = asRecord(raw) ?? asRecord(asRecord(raw)?.SsoIdpConfigImportRow);
  if (!rec) {
    return null;
  }
  const action =
    rec.action === "CREATE" || rec.action === "UPDATE" || rec.action === "ERROR"
      ? rec.action
      : undefined;
  return {
    id: asString(rec.id),
    action,
    secretPreserved: asBoolean(rec.secretPreserved),
    applied: asBoolean(rec.applied),
    error: asString(rec.error),
  };
}

function mapBundleImportResult(raw: unknown): SsoIdpConfigImportResult {
  const rec = unwrapOne(raw) ?? {};
  const rows = asArray(rec.rows)
    .map(mapBundleImportRow)
    .filter((r): r is SsoIdpConfigImportRow => r != null);
  return {
    dryRun: asBoolean(rec.dryRun),
    applied: asBoolean(rec.applied),
    schemaVersion: asString(rec.schemaVersion),
    createdCount: asNumber(rec.createdCount),
    updatedCount: asNumber(rec.updatedCount),
    errorCount: asNumber(rec.errorCount),
    appliedCount: asNumber(rec.appliedCount),
    rows,
  };
}

/**
 * GET /sso/idp-configs/export — secret-redacted configuration bundle (#9568). Returns the
 * envelope object (secrets are placeholders only; this client never trusts secret values).
 */
export async function fetchSsoIdpConfigBundle(): Promise<unknown> {
  try {
    const raw = await get<unknown>(PATHS.SSO_IDP_CONFIGS_EXPORT);
    if (typeof raw === "string" && raw.trim().length > 0) {
      return JSON.parse(raw);
    }
    if (raw != null && typeof raw === "object") {
      return raw;
    }
    throw new Error("Configuration bundle export returned no document");
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/** Download the secret-redacted configuration bundle as `sso-idp-configs-export.json` (#9568). */
export async function downloadSsoIdpConfigBundle(): Promise<void> {
  const bundle = await fetchSsoIdpConfigBundle();
  triggerTextDownload(
    `${JSON.stringify(bundle, null, 2)}\n`,
    "application/json;charset=utf-8",
    SSO_IDP_CONFIG_BUNDLE_FILENAME,
  );
}

/**
 * Parse bundle JSON text client-side into an object (null when invalid). The export envelope is
 * a flat JSON object; the server validates format/schemaVersion/entries.
 */
export function parseSsoIdpConfigBundleText(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed != null && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    /* invalid JSON */
  }
  return null;
}

/**
 * POST /sso/idp-configs/import — preview (dryRun=true, default) or apply (dryRun=false) an SSO
 * configuration bundle (#9568). Redacted placeholders preserve stored secrets on update.
 */
export async function importSsoIdpConfigBundle(
  bundle: Record<string, unknown>,
  dryRun: boolean,
): Promise<SsoIdpConfigImportResult> {
  try {
    const raw = await post<unknown>(PATHS.SSO_IDP_CONFIGS_IMPORT, {
      [SSO_IDP_CONFIG_IMPORT_ROOT]: { ...bundle, dryRun },
    });
    return mapBundleImportResult(raw);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/** Jackson/JAXB root for SsoIdpConfig (UNWRAP_ROOT_VALUE on PUT, WRAP_ROOT_VALUE on reads). */
export const SSO_IDP_CONFIG_ROOT = "SsoIdpConfig";

/** Wire JSON for PUT — a flat body fails JAXB root unwrap on the production mapper. */
export function wrapSsoIdpConfigForWire(
  config: SsoIdpConfig,
): Record<string, SsoIdpConfig> {
  return { [SSO_IDP_CONFIG_ROOT]: config };
}

/** PUT /sso/idp-configs/{id} — create or replace (Admin). Secrets are sent once, never read back. */
export async function saveSsoIdpConfig(
  config: SsoIdpConfig,
): Promise<SsoIdpConfig> {
  try {
    const raw = await put<unknown>(
      PATHS.ssoIdpConfig(config.id),
      wrapSsoIdpConfigForWire(config),
    );
    const mapped = mapConfig(raw);
    if (!mapped) {
      throw new Error("SSO identity provider save returned no configuration");
    }
    return mapped;
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/** DELETE /sso/idp-configs/{id} — Admin only. */
export async function deleteSsoIdpConfig(id: string): Promise<void> {
  try {
    await del<unknown>(PATHS.ssoIdpConfig(id));
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/** POST /sso/idp-configs/{id}/test — local configuration test (Admin, no IdP network call). */
export async function testSsoIdpConfig(
  id: string,
): Promise<SsoIdpConfigTestResult> {
  try {
    const raw = await post<unknown>(`${PATHS.ssoIdpConfig(id)}/test`, {});
    return mapTestResult(raw);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/**
 * POST /sso/idp-configs/{id}/test?live=true — local test plus the SSRF-safe live IdP
 * reachability probe (#9123). The server probes only the stored provider endpoints
 * (OIDC discovery / SAML SSO URL); no URL is ever sent by the browser.
 */
export async function testSsoIdpConfigLive(
  id: string,
): Promise<SsoIdpConfigTestResult> {
  try {
    const raw = await post<unknown>(
      `${PATHS.ssoIdpConfig(id)}/test?live=true`,
      {},
    );
    return mapTestResult(raw);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/**
 * GET /sso/idp-configs/{id}/jwks — cached OIDC JWKS diagnostics (#9192). Reads the server's
 * in-memory cache only; never contacts the IdP.
 */
export async function fetchSsoJwksDiagnostics(
  id: string,
): Promise<SsoJwksDiagnostics> {
  try {
    const raw = await get<unknown>(PATHS.ssoIdpJwksDiagnostics(id));
    return mapJwksDiagnostics(raw);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/** Jackson/JAXB root for the metadata import request (#9193). */
export const SSO_SAML_METADATA_IMPORT_ROOT = "SsoSamlMetadataImportRequest";

/** Jackson/JAXB root for the metadata refresh request (#9193). */
export const SSO_SAML_METADATA_REFRESH_ROOT = "SsoSamlMetadataRefreshRequest";

/** POST /sso/idp-configs/{id}/metadata/import — XXE-hardened IdP metadata XML import (#9193). */
export async function importSamlMetadata(
  id: string,
  metadataXml: string,
): Promise<SsoIdpConfig> {
  try {
    const raw = await post<unknown>(
      `${PATHS.ssoIdpConfig(id)}/metadata/import`,
      { [SSO_SAML_METADATA_IMPORT_ROOT]: { metadataXml } },
    );
    const mapped = mapConfig(raw);
    if (!mapped) {
      throw new Error("SAML metadata import returned no configuration");
    }
    return mapped;
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/**
 * POST /sso/idp-configs/{id}/jwks/refresh — SSRF-safe manual JWKS refresh (#9192). The server
 * re-fetches only the stored provider's validated JWKS URI; no URL is ever sent by the browser.
 */
export async function refreshSsoJwks(id: string): Promise<SsoJwksDiagnostics> {
  try {
    const raw = await post<unknown>(PATHS.ssoIdpJwksRefresh(id), {});
    return mapJwksDiagnostics(raw);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/** Jackson/JAXB root for the claim-mapping preview request (#9241). */
export const SSO_CLAIM_MAPPING_PREVIEW_ROOT = "SsoClaimMappingPreviewRequest";

/**
 * POST /sso/idp-configs/{id}/claim-mapping/preview — claim-mapping dry-run (#9241 OIDC,
 * #9564 SAML). Strictly read-only on the server: sample claims (OIDC) or sample assertion
 * attributes plus an optional NameID (SAML) are evaluated exactly as sign-in would, with no
 * user, role, or configuration mutation. Request overrides left `undefined` fall back to the
 * stored provider values; supplied values (including `""`) preview unsaved editor edits for
 * this call only.
 */
export async function previewSsoClaimMapping(
  id: string,
  request: SsoClaimMappingPreviewRequest,
): Promise<SsoClaimMappingPreviewResult> {
  try {
    const raw = await post<unknown>(PATHS.ssoIdpClaimMappingPreview(id), {
      [SSO_CLAIM_MAPPING_PREVIEW_ROOT]: request,
    });
    return mapClaimMappingPreviewResult(raw);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/**
 * POST /sso/idp-configs/{id}/discovery/refresh — SSRF-safe OIDC discovery auto-import / refresh
 * (#9273). The server fetches only the stored provider's validated issuer discovery document;
 * no URL is ever sent by the browser.
 */
export async function refreshSsoOidcDiscovery(
  id: string,
): Promise<SsoOidcDiscoveryRefreshResult> {
  try {
    const raw = await post<unknown>(PATHS.ssoIdpDiscoveryRefresh(id), {});
    return mapDiscoveryResult(raw);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/** Shared POST + unwrap for the SP keypair promotion endpoints (#9799). */
async function promoteSsoIdpKeypair(path: string): Promise<SsoIdpConfig> {
  try {
    const raw = await post<unknown>(path, {});
    const mapped = mapConfig(raw);
    if (!mapped) {
      throw new Error("SSO SP keypair promotion returned no configuration");
    }
    return mapped;
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/**
 * POST /sso/idp-configs/{id}/signing-keypair/promote — Admin-only promotion of the staged
 * secondary SP signing keypair into primary (#9799). The server swaps certificate + encrypted
 * private key atomically and clears the secondary slot; HTTP 409 means no secondary pair is
 * staged, and HTTP 428 pauses for recent-MFA step-up (the caller retries once verified).
 */
export async function promoteSsoIdpSigningKeypair(id: string): Promise<SsoIdpConfig> {
  return promoteSsoIdpKeypair(PATHS.ssoIdpSigningKeypairPromote(id));
}

/**
 * POST /sso/idp-configs/{id}/encryption-keypair/promote — Admin-only promotion of a SAML
 * provider's staged secondary SP encryption keypair into primary (#9799). Same swap, 409, and
 * 428 step-up contract as the signing variant.
 */
export async function promoteSsoIdpEncryptionKeypair(id: string): Promise<SsoIdpConfig> {
  return promoteSsoIdpKeypair(PATHS.ssoIdpEncryptionKeypairPromote(id));
}

/** POST /sso/idp-configs/{id}/metadata/refresh — SSRF-safe metadata URL refresh (#9193). */
export async function refreshSamlMetadata(
  id: string,
  metadataUrl: string,
): Promise<SsoIdpConfig> {
  try {
    const raw = await post<unknown>(
      `${PATHS.ssoIdpConfig(id)}/metadata/refresh`,
      { [SSO_SAML_METADATA_REFRESH_ROOT]: { metadataUrl } },
    );
    const mapped = mapConfig(raw);
    if (!mapped) {
      throw new Error("SAML metadata refresh returned no configuration");
    }
    return mapped;
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/**
 * GET /sso/idp-configs/{id}/sp-jwks — public SP JWKS document (#9512): the JWKS built from the
 * stored SP signing certificate only (never the write-only private key), Admin only on this
 * surface. Returns the document text (pretty-printed when the client parsed it as JSON).
 */
export async function fetchSsoSpJwks(id: string): Promise<string> {
  try {
    const raw = await get<unknown>(PATHS.ssoIdpSpJwks(id));
    if (typeof raw === "string" && raw.trim().length > 0) {
      return raw;
    }
    if (raw != null && typeof raw === "object") {
      return `${JSON.stringify(raw, null, 2)}\n`;
    }
    throw new Error("SP JWKS download returned no document");
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/**
 * GET /sso/idp-configs/{id}/sp-signing-certificate — downloadable PEM form of the stored SP
 * signing certificate (#9512), Admin only. With {@code secondary} the staged secondary signing
 * certificate is fetched instead ({@code ?role=secondary}, #9659 rollover).
 */
export async function fetchSsoSpSigningCertificatePem(
  id: string,
  secondary = false,
): Promise<string> {
  try {
    const raw = await get<unknown>(PATHS.ssoIdpSpSigningCertificate(id, secondary));
    if (typeof raw === "string" && raw.trim().length > 0) {
      return raw.endsWith("\n") ? raw : `${raw}\n`;
    }
    throw new Error("SP signing certificate download returned no certificate");
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/**
 * Trigger a browser download of text content (mirrors the audit-log export helper): prefers an
 * object URL and falls back to a data URI; revocation is deferred so Firefox can start the
 * download. No-op outside a DOM runtime.
 */
function triggerTextDownload(content: string, mime: string, filename: string): void {
  if (typeof document === "undefined") {
    return;
  }
  const blob = new Blob([content], { type: mime });
  let href: string;
  let objectUrl: string | null = null;
  if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
    objectUrl = URL.createObjectURL(blob);
    href = objectUrl;
  } else {
    href = `data:${mime},${encodeURIComponent(content)}`;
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

/** Download the SP JWKS document as {@code sp-jwks-{id}.json} (#9512). */
export async function downloadSsoSpJwks(id: string): Promise<void> {
  const content = await fetchSsoSpJwks(id);
  triggerTextDownload(
    content,
    "application/json;charset=utf-8",
    `sp-jwks-${id}.json`,
  );
}

/**
 * Download the SP signing certificate as {@code sp-signing-certificate-{id}.pem} (#9512), or —
 * with {@code secondary} — the staged secondary signing certificate as
 * {@code sp-secondary-signing-certificate-{id}.pem} (#9659 rollover).
 */
export async function downloadSsoSpSigningCertificate(
  id: string,
  secondary = false,
): Promise<void> {
  const content = await fetchSsoSpSigningCertificatePem(id, secondary);
  triggerTextDownload(
    content,
    "application/x-pem-file;charset=utf-8",
    secondary
      ? `sp-secondary-signing-certificate-${id}.pem`
      : `sp-signing-certificate-${id}.pem`,
  );
}

function mapProviderSessionSummary(raw: unknown): SsoIdpSessionSummary | null {
  const rec = asRecord(raw) ?? asRecord(asRecord(raw)?.SsoIdpSessionSummary);
  if (!rec) {
    return null;
  }
  return {
    protocol: asString(rec.protocol),
    userName: asString(rec.userName),
    registrationIdHashPrefix: asString(rec.registrationIdHashPrefix),
    createdAtEpochMs: asNumber(rec.createdAtEpochMs),
    expiresAtEpochMs: asNumber(rec.expiresAtEpochMs),
  };
}

/** Normalize a possibly collapsed/wrapped session list (production writer quirks, #9241). */
function asSessionList(value: unknown): unknown[] {
  if (Array.isArray(value)) {
    return value;
  }
  const rec = asRecord(value);
  if (!rec) {
    return value ? [value] : [];
  }
  for (const key of ["ArrayList", "SsoIdpSessionSummary", "sessions", "items"]) {
    const inner = rec[key];
    if (Array.isArray(inner)) {
      return inner;
    }
    if (inner != null && inner !== value) {
      return asSessionList(inner);
    }
  }
  return [rec];
}

function mapActiveSessions(raw: unknown): SsoIdpActiveSessions {
  const rec = unwrapOne(raw) ?? {};
  const sessions = asSessionList(rec.sessions)
    .map(mapProviderSessionSummary)
    .filter((entry): entry is SsoIdpSessionSummary => entry != null);
  const count = asNumber(rec.count);
  return {
    id: asString(rec.id),
    count: typeof count === "number" && count >= 0 ? count : sessions.length,
    sessions,
  };
}

function mapSessionRevocationResult(raw: unknown): SsoIdpSessionRevocationResult {
  const rec = unwrapOne(raw) ?? {};
  const removed = asNumber(rec.registrationsRemoved);
  return {
    success: asBoolean(rec.success) ?? true,
    id: asString(rec.id),
    registrationsRemoved: typeof removed === "number" && removed >= 0 ? removed : 0,
    affectedUsers: asNumber(rec.affectedUsers),
    localSessionsTerminated: asNumber(rec.localSessionsTerminated),
    pendingLoginTxCancelled: asNumber(rec.pendingLoginTxCancelled),
    message: asString(rec.message),
  };
}

/**
 * GET /sso/idp-configs/{id}/sessions — Admin active SSO session inspection for one provider
 * (#9911): live count plus metadata-only summaries (protocol, CMS user name, opaque hash
 * prefix, timestamps). Read-only and never contacts the IdP.
 */
export async function fetchSsoIdpSessions(id: string): Promise<SsoIdpActiveSessions> {
  try {
    const raw = await get<unknown>(PATHS.ssoIdpSessions(id));
    return mapActiveSessions(raw);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/**
 * POST /sso/idp-configs/{id}/sessions/revoke-all — Admin-only emergency kill switch for one
 * provider (#9911). Revokes only that provider's active SSO sessions; HTTP 428 pauses for
 * recent-MFA step-up (the caller retries once verified).
 */
export async function revokeAllSsoIdpSessions(
  id: string,
): Promise<SsoIdpSessionRevocationResult> {
  try {
    const raw = await post<unknown>(PATHS.ssoIdpSessionsRevokeAll(id), {});
    return mapSessionRevocationResult(raw);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}
