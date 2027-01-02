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

/** SSO identity-provider configuration wire types (#8978). Secrets are write-only. */

export type SsoProviderType = "OIDC" | "SAML";

export type SsoLoginPolicy = "HYBRID" | "SSO_ONLY";

/** Claim-driven role sync for existing users (#9316); absent means ADDITIVE. */
export type SsoRoleSyncMode = "ADDITIVE" | "AUTHORITATIVE";

/** SAML endpoint binding recorded by metadata import (#9219 follow-up); unset defaults to redirect. */
export type SsoSamlBinding = "redirect" | "post";

/**
 * OIDC token-endpoint client authentication override (#9056, #9361); `auto` defers to discovery.
 * `private_key_jwt` authenticates with a signed client assertion (SP signing keypair) instead of
 * a shared client secret.
 */
export type SsoTokenEndpointAuthMethod =
  | "auto"
  | "client_secret_basic"
  | "client_secret_post"
  | "private_key_jwt";

export interface ClaimRoleMapping {
  sourceClaim: string;
  externalValue?: string;
  roleName: string;
}

export interface SsoIdpCertificate {
  certificate?: string;
  /** Server-derived certificate expiry (ISO instant) on read; ignored on write (#9193). */
  notAfter?: string;
}

export interface SsoIdpConfig {
  id: string;
  displayName?: string;
  /**
   * Optional display order (#9567): ordered providers sort ascending before unordered ones
   * (ties by provider ID). Absent/undefined on save clears any stored order.
   */
  displayOrder?: number;
  type: SsoProviderType;
  enabled?: boolean;
  policy?: SsoLoginPolicy;
  breakGlassLocalAdminEnabled?: boolean;
  jitProvisioningEnabled?: boolean;
  roleSyncMode?: SsoRoleSyncMode;
  // OIDC
  issuer?: string;
  clientId?: string;
  /** Write-only: sent on PUT, never returned by reads. */
  clientSecret?: string;
  clientSecretConfigured?: boolean;
  authorizationEndpoint?: string;
  tokenEndpoint?: string;
  tokenEndpointAuthMethod?: SsoTokenEndpointAuthMethod;
  /**
   * Provenance of `tokenEndpointAuthMethod` (#9332): true only when an administrator explicitly
   * saved a basic/post override, false when the method is automatic or discovery-selected. Read
   * responses carry it for OIDC providers; send it back unchanged on save so an unrelated edit
   * does not freeze a discovery-derived value as an explicit override.
   */
  tokenEndpointAuthMethodExplicit?: boolean;
  jwksUri?: string;
  userInfoEndpoint?: string;
  endSessionEndpoint?: string;
  redirectUri?: string;
  scopes?: string[];
  /** OIDC claim tried first for the CMS user name; blank/absent keeps the default chain (#9241). */
  usernameClaim?: string;
  /** OIDC claim read for the email address; blank/absent uses the `email` claim (#9241). */
  emailClaim?: string;
  /** OIDC claim carrying group memberships, shown in dry-run previews; blank uses `groups` (#9241). */
  groupsClaim?: string;
  /** OIDC prompt parameter (space-separated; `none` alone) sent on authorization requests (#9318). */
  prompt?: string;
  /** OIDC acr_values requested on authorization requests (#9318). */
  acrValues?: string[];
  /** OIDC max_age seconds sent on authorization requests and enforced against `auth_time` (#9318). */
  maxAge?: number;
  /** acr values enforced on the ID token at sign-in; missing/mismatched `acr` fails closed (#9318). */
  requiredAcrValues?: string[];
  // SAML
  entityId?: string;
  ssoServiceUrl?: string;
  /** Binding of the SSO endpoint: manually selectable (#9485) or metadata-derived; preserved on edit. */
  ssoServiceBinding?: SsoSamlBinding;
  sloServiceUrl?: string;
  /** Binding of the SLO endpoint: manually selectable (#9485) or metadata-derived; preserved on edit. */
  sloServiceBinding?: SsoSamlBinding;
  idpCertificate?: string;
  /** Additional trusted signing certificates for rollover (#9193). */
  idpCertificates?: SsoIdpCertificate[];
  signingCertificate?: string;
  /** Write-only: sent on PUT, never returned by reads. */
  signingPrivateKey?: string;
  signingPrivateKeyConfigured?: boolean;
  /** Write-only clear instruction: true removes the stored primary SP signing keypair (#9485). */
  clearSigningKeypair?: boolean;
  /** SP encryption certificate (public; published in SP metadata, #9272). */
  encryptionCertificate?: string;
  /** Write-only: sent on PUT, never returned by reads. */
  encryptionPrivateKey?: string;
  encryptionPrivateKeyConfigured?: boolean;
  /** Write-only clear instruction: true removes the stored encryption keypair (#9272). */
  clearEncryptionKeypair?: boolean;
  claimRoleMappings?: ClaimRoleMapping[];
  /** SAML NameID format URN requested at sign-in (#9317); blank/absent uses unspecified. */
  nameIdFormat?: string;
  /**
   * SAML stable account-selection attribute (#9422): when set, sign-in resolves this
   * authenticated attribute before NameID mapping. Required for the transient NameID
   * format (#9416). Send "" to clear on update; omit to keep the stored value.
   */
  stableAttribute?: string;
  /** SAML ForceAuthn request flag (#9317); absent/false preserves current behavior. */
  forceAuthn?: boolean;
  /**
   * SAML IdP-initiated (unsolicited) SSO opt-in (#9363); absent/false preserves strict
   * SP-initiated-only sign-in. SAML only — omitted for OIDC.
   */
  allowIdpInitiated?: boolean;
  /** Required SAML AuthnContext class reference (#9317); blank/absent requires no context. */
  authnContextClassRef?: string;
  /** Staged secondary SP signing certificate (public; extra metadata KeyDescriptor, #9317). */
  secondarySigningCertificate?: string;
  /** Write-only: sent on PUT, never returned by reads. */
  secondarySigningPrivateKey?: string;
  secondarySigningPrivateKeyConfigured?: boolean;
  /** Write-only clear instruction: true removes the staged signing keypair (#9317). */
  clearSecondarySigningKeypair?: boolean;
  /** Staged secondary SP encryption certificate (public; extra metadata KeyDescriptor, #9317). */
  secondaryEncryptionCertificate?: string;
  /** Write-only: sent on PUT, never returned by reads. */
  secondaryEncryptionPrivateKey?: string;
  secondaryEncryptionPrivateKeyConfigured?: boolean;
  /** Write-only clear instruction: true removes the staged encryption keypair (#9317). */
  clearSecondaryEncryptionKeypair?: boolean;
  /**
   * SAML metadata document URL persisted for manual-reuse and scheduled refresh (#9364).
   * Blank/unset on a new provider means no scheduled refresh; send "" to clear it on update.
   */
  metadataUrl?: string;
  /**
   * Background SAML metadata refresh interval in hours (#9364): 0 = manual refresh only,
   * valid values 0–720. Read responses carry the effective value for SAML providers.
   */
  metadataRefreshIntervalHours?: number;
  /** ISO instant of the last successful metadata refresh (#9364); server-maintained, read-only. */
  metadataLastRefreshedAt?: string;
  /** Sanitized last metadata refresh failure (#9364); server-maintained, read-only. */
  metadataLastRefreshError?: string;
}

export interface SsoIdpConfigTestResult {
  id: string;
  type?: SsoProviderType;
  valid?: boolean;
  /** True when a live IdP reachability probe (`?live=true`, #9123) was attempted. */
  live?: boolean;
  messages?: string[];
}

/** Sample-claims or SAML-attributes input for the claim-mapping dry-run preview (#9241, #9564). */
export interface SsoClaimMappingPreviewRequest {
  /**
   * OIDC providers: sample IdP claims as a raw JSON-object string. A string (not a bound map)
   * because the production CXF provider does not bind Map fields reliably (#9241 live
   * verification).
   */
  claimsJson?: string;
  /**
   * SAML providers (#9564): sample assertion attributes as a raw JSON-object string mapping an
   * attribute name to a string or an array of strings (multi-valued attributes are evaluated as
   * at sign-in).
   */
  samlAttributesJson?: string;
  /**
   * SAML providers (#9564): optional sample NameID; used as the account selector when no
   * stable attribute is configured.
   */
  nameId?: string;
  /**
   * SAML providers (#9564): optional per-preview stable-attribute override. Absent uses the
   * stored provider value; supplied (including `""`, which restores the NameID mapping) previews
   * unsaved editor edits for this call only.
   */
  stableAttribute?: string;
  /**
   * OIDC providers: per-preview claim-name overrides. Absent (`undefined`) uses the stored
   * provider value; an explicitly supplied value — including `""`, which restores the default —
   * is used for this preview only.
   */
  usernameClaim?: string;
  emailClaim?: string;
  groupsClaim?: string;
  /**
   * Per-preview mappings as a JSON-array string (same provider-proof rationale as claimsJson);
   * absent uses the stored mappings, a supplied array replaces them for this preview.
   */
  claimRoleMappingsJson?: string;
}

/** Per-mapping outcome of a claim-mapping dry-run preview (#9241). */
export interface SsoClaimMappingOutcome {
  sourceClaim?: string;
  externalValue?: string;
  roleName?: string;
  matched?: boolean;
  claimValues?: string[];
  reason?: string;
  /** CLAIM_ABSENT | VALUE_MISMATCH | UNKNOWN_ROLE | INCOMPLETE_MAPPING (localize via TMX). */
  reasonCode?: string;
}

/** Dry-run outcome for sample OIDC claims or SAML attributes against one stored provider (#9241, #9564). */
export interface SsoClaimMappingPreviewResult {
  id: string;
  type?: SsoProviderType;
  resolvedUserName?: string;
  /** OIDC: usernameClaim | preferred_username | verifiedEmail | sub; SAML: stableAttribute | nameId */
  userNameSource?: string;
  resolvedEmail?: string;
  /** SAML only: display name sign-in would store for JIT provisioning (#9564). */
  resolvedDisplayName?: string;
  emailVerified?: boolean;
  effectiveUsernameClaim?: string;
  effectiveEmailClaim?: string;
  effectiveGroupsClaim?: string;
  /** SAML only: effective stable account-selection attribute used by the preview (#9564). */
  effectiveStableAttribute?: string;
  groupValues?: string[];
  matchedRoles?: string[];
  unmatchedRoles?: string[];
  mappings?: SsoClaimMappingOutcome[];
  /** False when the role directory was unavailable and names are uncanonicalized. */
  rolesCanonicalized?: boolean;
  messages?: string[];
}

/** One field changed by an OIDC discovery refresh (#9273). */
export interface SsoOidcDiscoveryChange {
  field: string;
  previousValue?: string;
  newValue?: string;
}

/** Result of an OIDC discovery auto-import / refresh for one provider (#9273). */
export interface SsoOidcDiscoveryRefreshResult {
  id: string;
  type?: SsoProviderType;
  issuer?: string;
  changed?: boolean;
  changes?: SsoOidcDiscoveryChange[];
  config?: SsoIdpConfig;
  messages?: string[];
}

/**
 * Per-provider row of an SSO configuration bundle import preview/apply (#9568). Never carries
 * secret material: `secretPreserved` only records that a redacted placeholder was supplied for an
 * existing provider so the stored secret is kept.
 */
export interface SsoIdpConfigImportRow {
  id?: string;
  /** CREATE | UPDATE | ERROR */
  action?: "CREATE" | "UPDATE" | "ERROR";
  secretPreserved?: boolean;
  applied?: boolean;
  error?: string;
}

/** Preview/apply result of `POST /sso/idp-configs/import` (#9568). */
export interface SsoIdpConfigImportResult {
  dryRun?: boolean;
  applied?: boolean;
  schemaVersion?: string;
  createdCount?: number;
  updatedCount?: number;
  errorCount?: number;
  appliedCount?: number;
  rows?: SsoIdpConfigImportRow[];
}

/**
 * Metadata-only summary of one active SSO session registration for a provider (#9911, parent
 * #8977). Never carries raw IdP subjects/session keys, tokens, or full registration hashes.
 */
export interface SsoIdpSessionSummary {
  protocol?: string;
  /** CMS user name recorded at sign-in (absent for legacy registrations). */
  userName?: string;
  registrationIdHashPrefix?: string;
  createdAtEpochMs?: number;
  expiresAtEpochMs?: number;
}

/** Active SSO sessions for one identity provider (#9911): live count plus metadata summaries. */
export interface SsoIdpActiveSessions {
  id?: string;
  count: number;
  sessions: SsoIdpSessionSummary[];
}

/** Outcome of the provider-scoped emergency kill switch (#9911): counts only. */
export interface SsoIdpSessionRevocationResult {
  success?: boolean;
  id?: string;
  registrationsRemoved?: number;
  affectedUsers?: number;
  localSessionsTerminated?: number;
  pendingLoginTxCancelled?: number;
  message?: string;
}

/** Cached OIDC JWKS diagnostics for one IdP (#9192; read-cache only, refresh is explicit). */
export interface SsoJwksDiagnostics {
  id: string;
  type?: SsoProviderType;
  jwksUri?: string;
  cached?: boolean;
  keyIds?: string[];
  keyCount?: number;
  lastFetchAt?: string;
  nextRefreshAt?: string;
  lastError?: string;
  lastSignatureError?: string;
  lastRotationAt?: string;
  valid?: boolean;
  messages?: string[];
}
