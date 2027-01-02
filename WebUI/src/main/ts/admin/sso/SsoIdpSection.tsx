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
  deleteSsoIdpConfig,
  downloadSsoIdpConfigBundle,
  downloadSsoSpJwks,
  downloadSsoSpSigningCertificate,
  fetchSsoIdpConfigs,
  fetchSsoIdpSessions,
  fetchSsoJwksDiagnostics,
  importSsoIdpConfigBundle,
  isSsoIdpForbiddenError,
  parseSsoIdpConfigBundleText,
  refreshSsoJwks,
  revokeAllSsoIdpSessions,
  refreshSsoOidcDiscovery,
  importSamlMetadata,
  previewSsoClaimMapping,
  promoteSsoIdpEncryptionKeypair,
  promoteSsoIdpSigningKeypair,
  refreshSamlMetadata,
  saveSsoIdpConfig,
  testSsoIdpConfig,
  testSsoIdpConfigLive,
} from "../../api/sso/ssoIdpApi";
import {
  ssoOidcBackChannelLogoutUrl,
  ssoOidcFrontChannelLogoutUrl,
  ssoOidcSpJwksUrl,
  ssoSamlSpMetadataPath,
} from "../../api/sso/ssoProviders";
import type {
  ClaimRoleMapping,
  SsoClaimMappingPreviewResult,
  SsoIdpConfig,
  SsoIdpConfigImportResult,
  SsoIdpConfigTestResult,
  SsoJwksDiagnostics,
  SsoOidcDiscoveryRefreshResult,
  SsoProviderType,
  SsoRoleSyncMode,
  SsoSamlBinding,
  SsoTokenEndpointAuthMethod,
} from "../../api/sso/types";
import { message } from "../../i18n/message";
import { SimpleCatalogTable, type SimpleCatalogRow } from "../../components/CatalogTable";
import { InlineStepUpPrompt } from "../../profile/InlineStepUpPrompt";
import {
  useDialogEscape,
  useDialogFocusTrap,
} from "../../architecture/useDialogEscape";
import { ADMIN_MSG } from "../messages";

const ID_RE = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/;

/**
 * SAML NameID formats offered in the provider form (#9317). Option labels are the format
 * URNs themselves (technical identifiers administrators copy); the empty value keeps the
 * server-side unspecified default. `transient` is offered only with a Stable Attribute
 * (#9416): its ephemeral per-login identifiers cannot identify a returning user, but with a
 * stable attribute configured account selection resolves that attribute before any NameID
 * mapping (#9422) — the option is disabled while the Stable Attribute field is blank, and
 * the server rejects the combination on save regardless.
 */
const NAMEID_FORMAT_UNSPECIFIED =
  "urn:oasis:names:tc:SAML:1.1:nameid-format:unspecified";
const NAMEID_FORMAT_TRANSIENT =
  "urn:oasis:names:tc:SAML:2.0:nameid-format:transient";
/**
 * Extended NameID formats (#9952): kerberos / X509SubjectName /
 * WindowsDomainQualifiedName. The server canonicalizes their values before account-link
 * matching and rejects malformed ones at sign-in; unlike transient they need no Stable
 * Attribute gate.
 */
const EXTENDED_NAMEID_FORMATS: string[] = [
  "urn:oasis:names:tc:SAML:2.0:nameid-format:kerberos",
  "urn:oasis:names:tc:SAML:1.1:nameid-format:X509SubjectName",
  "urn:oasis:names:tc:SAML:1.1:nameid-format:WindowsDomainQualifiedName",
];
const NAMEID_FORMAT_OPTIONS: string[] = [
  "",
  "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent",
  NAMEID_FORMAT_TRANSIENT,
  "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress",
  ...EXTENDED_NAMEID_FORMATS,
];

/** Mirror of the server URL rule: https, or http only to a loopback host (mock IdPs). */
function isSafeServiceUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    if (url.username || url.password) {
      return false;
    }
    if (url.protocol === "https:") {
      return true;
    }
    // Browser URL.hostname retains IPv6 brackets ("[::1]"); normalize before comparing.
    const host = url.hostname.replace(/^\[|\]$/g, "");
    return (
      url.protocol === "http:" &&
      (host === "localhost" || host === "127.0.0.1" || host === "::1")
    );
  } catch {
    return false;
  }
}

/**
 * Compare issuer URLs ignoring trailing slashes and scheme/host case, while preserving path case
 * (URL paths such as /realms/Team vs /realms/team identify different issuers; mirrors the
 * server comparison).
 */
function normalizeIssuer(value: string | undefined): string {
  let out = (value ?? "").trim();
  while (out.endsWith("/")) {
    out = out.slice(0, -1);
  }
  if (!out) {
    return "";
  }
  try {
    const url = new URL(out);
    return `${url.protocol.toLowerCase()}//${url.host.toLowerCase()}${url.pathname}${url.search}`;
  } catch {
    return out;
  }
}

function blankForm(type: SsoProviderType = "OIDC"): SsoIdpConfig {
  return {
    id: "",
    displayName: "",
    type,
    enabled: false,
    policy: "HYBRID",
    breakGlassLocalAdminEnabled: true,
    jitProvisioningEnabled: false,
    roleSyncMode: "ADDITIVE",
    tokenEndpointAuthMethod: "auto",
    tokenEndpointAuthMethodExplicit: false,
    scopes: [],
    claimRoleMappings: [{ sourceClaim: "", externalValue: "", roleName: "" }],
  };
}

/** Starter sample claims for the dry-run preview panel (#9241); admins edit to taste. */
const DEFAULT_PREVIEW_CLAIMS_JSON = [
  "{",
  '  "preferred_username": "preview.user",',
  '  "email": "preview.user@example.com",',
  '  "email_verified": true,',
  '  "groups": ["cms-editors"]',
  "}",
].join("\n");

/** Starter sample SAML attributes for the dry-run preview panel (#9564); admins edit to taste. */
const DEFAULT_PREVIEW_SAML_ATTRIBUTES_JSON = [
  "{",
  '  "uid": "preview.user",',
  '  "mail": "preview.user@example.com",',
  '  "displayName": "Preview User",',
  '  "groups": ["cms-editors"]',
  "}",
].join("\n");

function cleanOptional(value: string | undefined): string | undefined {
  const trimmed = value?.trim() ?? "";
  return trimmed ? trimmed : undefined;
}

/**
 * Admin → SSO Providers tab (#8978, parent #8977 Track A).
 *
 * <p>Creates/edits OIDC and SAML 2.0 IdP configurations via {@code /services/sso/idp-configs}.
 * Secret inputs are write-only: the form never renders a stored secret, and blank secret fields
 * on edit keep the server-side value.
 */
export const SsoIdpSection: React.FC = () => {
  const [configs, setConfigs] = useState<SsoIdpConfig[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState<boolean>(false);

  const [formOpen, setFormOpen] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<SsoIdpConfig>(() => blankForm());
  const [scopesText, setScopesText] = useState<string>("");
  // OIDC authentication-policy controls (#9318): space-separated acr lists + max_age seconds.
  const [acrValuesText, setAcrValuesText] = useState<string>("");
  const [requiredAcrValuesText, setRequiredAcrValuesText] = useState<string>("");
  const [maxAgeText, setMaxAgeText] = useState<string>("");
  // Display order (#9567): blank means unordered (after every ordered provider, by ID).
  const [displayOrderText, setDisplayOrderText] = useState<string>("");
  // SAML metadata refresh interval in hours (#9364): blank means 0 (manual refresh only).
  const [metadataIntervalText, setMetadataIntervalText] = useState<string>("");
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState<boolean>(false);

  const [metadataXmlText, setMetadataXmlText] = useState<string>("");
  const [metadataUrlText, setMetadataUrlText] = useState<string>("");
  const [metadataBusy, setMetadataBusy] = useState<boolean>(false);
  // Claim-mapping dry-run preview (#9241 OIDC, #9564 SAML): sample claims/attributes JSON,
  // optional sample NameID, and the latest preview outcome.
  const [previewClaimsText, setPreviewClaimsText] = useState<string>(
    DEFAULT_PREVIEW_CLAIMS_JSON,
  );
  const [previewSamlAttributesText, setPreviewSamlAttributesText] = useState<string>(
    DEFAULT_PREVIEW_SAML_ATTRIBUTES_JSON,
  );
  const [previewNameId, setPreviewNameId] = useState<string>("");
  const [previewResult, setPreviewResult] =
    useState<SsoClaimMappingPreviewResult | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewBusy, setPreviewBusy] = useState<boolean>(false);
  // OIDC discovery auto-import / refresh (#9273).
  const [discoveryBusy, setDiscoveryBusy] = useState<boolean>(false);
  // Provider whose discovery refresh is in flight (independent of the active editor) (#9273 P2).
  const [discoveryProviderId, setDiscoveryProviderId] = useState<string | null>(null);
  const [discoveryResult, setDiscoveryResult] =
    useState<SsoOidcDiscoveryRefreshResult | null>(null);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);
  // Latest issuer input value for async discovery completion guards (#9273 Codex P2).
  const issuerValueRef = useRef<string>("");
  // True when the admin edited the token-endpoint auth method in this editor session; an
  // unsaved explicit choice must win over the discovery result on merge (#9273 Codex P2).
  const authMethodDirtyRef = useRef<boolean>(false);
  // Latest auth-method selection (including edits made while discovery is in flight).
  const authMethodValueRef = useRef<string>("auto");
  // Monotonic editor-session sequence (cf. jwksRequestSeq below): bumping it on every
  // openCreate/openEdit/Cancel/save-close invalidates a metadata import/refresh that is
  // still in flight, so its late completion cannot reopen a cancelled editor or
  // overwrite a newer editor session's unsaved edits (#9219 Erlang BLOCK).
  const editorSeq = useRef<number>(0);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  // Paused high-risk mutation awaiting recent-MFA step-up (#9707): the REST layer answers HTTP
  // 428 STEP_UP_REQUIRED, the inline prompt re-verifies, and the mutation is then retried once.
  // The import variant snapshots the target/XML/editor sequence at pause time so the retry
  // replays exactly the paused operation even if the editor text changed meanwhile.
  const [stepUpAction, setStepUpAction] = useState<
    | { kind: "save" }
    | { kind: "delete"; id: string }
    | { kind: "import"; targetId: string; metadataXml: string; seq: number }
    | { kind: "refreshMetadata"; targetId: string; metadataUrl: string; seq: number }
    | { kind: "refreshDiscovery"; targetId: string; seq: number }
    | { kind: "bundleImport"; bundleText: string }
    | { kind: "promote"; id: string; keypair: "signing" | "encryption" }
    | { kind: "revokeSessions"; id: string }
    | null
  >(null);
  // Provider-scoped active SSO session counts (#9911): undefined means the count could not be
  // loaded (shown as an em dash) — an actionable kill-switch button is always offered.
  const [sessionCounts, setSessionCounts] = useState<Record<string, number | undefined>>({});
  // Provider awaiting inline confirmation before the emergency "Sign Out All Users" kill switch.
  const [pendingRevokeSessionsId, setPendingRevokeSessionsId] = useState<string | null>(null);
  const [revokingSessionsId, setRevokingSessionsId] = useState<string | null>(null);
  // Staged secondary SP keypair awaiting in-app promotion confirmation (#9799): the dialog
  // names the keypair role; confirming calls the promote endpoint (428 pauses for step-up).
  const [promoteTarget, setPromoteTarget] = useState<
    { id: string; keypair: "signing" | "encryption" } | null
  >(null);
  const [promoteBusy, setPromoteBusy] = useState<boolean>(false);
  // Provider with a promotion in flight (#9799 Codex P2): its Edit action is blocked until the
  // promoted configuration reloads so the editor can never reopen the retired primary pair.
  const [promotingId, setPromotingId] = useState<string | null>(null);
  // Synchronous mirrors of the editor state used by async promotion completions: a cancelled
  // editor is never reopened, and a different provider's editor is never overwritten.
  const editingIdRef = useRef<string | null>(null);
  const formOpenRef = useRef<boolean>(false);
  // Promote confirmation modal focus management (#9799 Codex P2 round 7): Escape cancels
  // (unless the promotion is busy), Tab stays trapped, initial focus lands on Cancel so an
  // accidental Enter cannot promote, and focus returns to the opener on close.
  const promoteDialogRef = useRef<HTMLDivElement>(null);
  const promoteCancelRef = useRef<HTMLButtonElement>(null);
  useDialogEscape(promoteTarget != null, promoteBusy, () => setPromoteTarget(null));
  useDialogFocusTrap(promoteTarget != null, promoteDialogRef, promoteCancelRef);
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
  const [testResult, setTestResult] = useState<SsoIdpConfigTestResult | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [liveTestingId, setLiveTestingId] = useState<string | null>(null);

  // OIDC JWKS rotation diagnostics and back-channel logout endpoint (#9192).
  const [jwksProviderId, setJwksProviderId] = useState<string | null>(null);
  // Monotonic sequence: a superseded provider/refresh response must never overwrite the
  // currently displayed provider's diagnostics (Codex P2, #9192).
  const jwksRequestSeq = useRef<number>(0);
  const [jwks, setJwks] = useState<SsoJwksDiagnostics | null>(null);
  const [jwksLoading, setJwksLoading] = useState<boolean>(false);
  const [jwksRefreshing, setJwksRefreshing] = useState<boolean>(false);
  const [jwksError, setJwksError] = useState<string | null>(null);
  const [backChannelCopied, setBackChannelCopied] = useState<boolean>(false);
  const [frontChannelCopied, setFrontChannelCopied] = useState<boolean>(false);
  const [spJwksCopied, setSpJwksCopied] = useState<boolean>(false);

  // Secret-redacted configuration bundle export/import (#9568).
  const [bundlePanelOpen, setBundlePanelOpen] = useState<boolean>(false);
  const [bundleText, setBundleText] = useState<string>("");
  const [bundleBusy, setBundleBusy] = useState<boolean>(false);
  const [bundleApplying, setBundleApplying] = useState<boolean>(false);
  const [bundleError, setBundleError] = useState<string | null>(null);
  const [bundlePreview, setBundlePreview] =
    useState<SsoIdpConfigImportResult | null>(null);

  // Load the active SSO session count for every configured provider (#9911). Per-provider
  // failures leave that count unavailable (em dash) without failing the provider table.
  const loadSessionCounts = useCallback(async (ids: string[]): Promise<void> => {
    const next: Record<string, number | undefined> = {};
    await Promise.all(
      ids.map(async (id) => {
        try {
          const result = await fetchSsoIdpSessions(id);
          next[id] = result.count;
        } catch {
          next[id] = undefined;
        }
      }),
    );
    setSessionCounts(next);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setForbidden(false);
    try {
      const loaded = await fetchSsoIdpConfigs();
      setConfigs(loaded);
      await loadSessionCounts(loaded.map((config) => config.id));
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (isSsoIdpForbiddenError(err)) {
        setForbidden(true);
      } else {
        setError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
      }
    } finally {
      setLoading(false);
    }
  }, [loadSessionCounts]);

  useEffect(() => {
    void load();
  }, [load]);

  const resetClaimPreview = (): void => {
    setPreviewClaimsText(DEFAULT_PREVIEW_CLAIMS_JSON);
    setPreviewSamlAttributesText(DEFAULT_PREVIEW_SAML_ATTRIBUTES_JSON);
    setPreviewNameId("");
    setPreviewResult(null);
    setPreviewError(null);
    setPreviewBusy(false);
  };
  useEffect(() => {
    issuerValueRef.current = form.issuer ?? "";
  }, [form.issuer]);

  useEffect(() => {
    authMethodValueRef.current = form.tokenEndpointAuthMethod ?? "auto";
  }, [form.tokenEndpointAuthMethod]);

  const openCreate = (): void => {
    editorSeq.current += 1;
    editingIdRef.current = null;
    formOpenRef.current = true;
    setEditingId(null);
    setForm(blankForm());
    setScopesText("");
    setAcrValuesText("");
    setRequiredAcrValuesText("");
    setMaxAgeText("");
    setDisplayOrderText("");
    setMetadataIntervalText("");
    setMetadataXmlText("");
    setMetadataUrlText("");
    resetClaimPreview();
    setDiscoveryResult(null);
    setDiscoveryError(null);
    authMethodDirtyRef.current = false;
    setFormErrors([]);
    setTestResult(null);
    setFormOpen(true);
  };

  const openEdit = (config: SsoIdpConfig): void => {
    // Reopening the provider that is currently refreshing discovery would load stale endpoints
    // that a later save could restore over the persisted refresh (#9273 Codex P2). Track the
    // refreshing provider independently of the active editor so switching editors cannot bypass
    // this guard.
    if (discoveryBusy && config.id === discoveryProviderId) {
      return;
    }
    // Never reopen the provider whose keypair promotion is still in flight: the list still
    // holds the pre-promotion pair, and a save of that stale form would fail server validation
    // (#9799 Codex P2). The Edit action is disabled while promoting as well.
    if (promotingId === config.id) {
      return;
    }
    editorSeq.current += 1;
    editingIdRef.current = config.id;
    formOpenRef.current = true;
    authMethodDirtyRef.current = false;
    setSpJwksCopied(false);
    setEditingId(config.id);
    setForm({
      ...config,
      // Secrets are never prefilled: blank keeps the stored value on save.
      clientSecret: undefined,
      signingPrivateKey: undefined,
      clearSigningKeypair: undefined,
      encryptionPrivateKey: undefined,
      clearEncryptionKeypair: undefined,
      secondarySigningPrivateKey: undefined,
      clearSecondarySigningKeypair: undefined,
      secondaryEncryptionPrivateKey: undefined,
      clearSecondaryEncryptionKeypair: undefined,
      claimRoleMappings:
        config.claimRoleMappings && config.claimRoleMappings.length > 0
          ? config.claimRoleMappings.map((m) => ({ ...m }))
          : [{ sourceClaim: "", externalValue: "", roleName: "" }],
    });
    setScopesText((config.scopes ?? []).join(" "));
    setAcrValuesText((config.acrValues ?? []).join(" "));
    setRequiredAcrValuesText((config.requiredAcrValues ?? []).join(" "));
    setMaxAgeText(config.maxAge != null ? String(config.maxAge) : "");
    setDisplayOrderText(config.displayOrder != null ? String(config.displayOrder) : "");
    setMetadataIntervalText(
      config.metadataRefreshIntervalHours != null
        ? String(config.metadataRefreshIntervalHours)
        : "0",
    );
    setMetadataXmlText("");
    setMetadataUrlText("");
    resetClaimPreview();
    setDiscoveryResult(null);
    setDiscoveryError(null);
    setFormErrors([]);
    setFormOpen(true);
  };

  const validate = (): string[] => {
    const errors: string[] = [];
    const isCreate = editingId == null;
    if (isCreate && !ID_RE.test(form.id.trim())) {
      errors.push(message(ADMIN_MSG.SSO_ERR_ID_REQUIRED));
    }
    // Display order (#9567, both protocols): blank means unordered; otherwise a whole
    // number in the server's 32-bit integer range, mirroring server save semantics.
    const displayOrderRaw = displayOrderText.trim();
    if (displayOrderRaw) {
      const parsed = /^-?\d+$/.test(displayOrderRaw)
        ? Number(displayOrderRaw)
        : Number.NaN;
      if (
        !Number.isSafeInteger(parsed) ||
        parsed < -2147483648 ||
        parsed > 2147483647
      ) {
        errors.push(message(ADMIN_MSG.SSO_ERR_DISPLAY_ORDER));
      }
    }
    if (form.type === "OIDC") {
      if (!cleanOptional(form.issuer)) {
        errors.push(message(ADMIN_MSG.SSO_ERR_ISSUER_REQUIRED));
      } else if (!isSafeServiceUrl(form.issuer ?? "")) {
        errors.push(message(ADMIN_MSG.SSO_ERR_URL_HTTPS));
      }
      if (!cleanOptional(form.clientId)) {
        errors.push(message(ADMIN_MSG.SSO_ERR_CLIENT_ID_REQUIRED));
      }
      // private_key_jwt (#9361) authenticates with the SP signing keypair instead of a shared
      // client secret: the secret is not required, but the signing certificate + private key
      // pair is (fail closed here, mirrored server-side). Automatic (discovery-driven) with a
      // complete pair also waives the secret, matching the server's save validation (#9361).
      const authMethod = form.tokenEndpointAuthMethod ?? "auto";
      const usePrivateKeyJwt = authMethod === "private_key_jwt";
      // Explicit primary-pair clear (#9485): the stored pair is being removed, so it cannot
      // satisfy private_key_jwt (or waive the client secret) for this save — the checks below
      // then mirror the server's candidate validation instead of the prefilled form values.
      const signingClear = Boolean(form.clearSigningKeypair);
      const certPresent = !signingClear && Boolean(cleanOptional(form.signingCertificate));
      const keyPresent =
        !signingClear &&
        (Boolean(cleanOptional(form.signingPrivateKey)) ||
          Boolean(form.signingPrivateKeyConfigured));
      const hasSigningPair = certPresent && keyPresent;
      const automaticWithPair = authMethod === "auto" && hasSigningPair;
      if (
        !usePrivateKeyJwt &&
        !automaticWithPair &&
        !cleanOptional(form.clientSecret) &&
        (isCreate || !form.clientSecretConfigured)
      ) {
        errors.push(message(ADMIN_MSG.SSO_ERR_CLIENT_SECRET_REQUIRED));
      }
      if (usePrivateKeyJwt && !hasSigningPair) {
        errors.push(message(ADMIN_MSG.SSO_ERR_PRIVATE_KEY_JWT_KEY_REQUIRED));
      }
      // Staged secondary signing pair (#9659): optional, but all-or-nothing like the primary
      // pair — unless explicitly cleared — whenever the selected method can use the SP signing
      // pair (private_key_jwt, or Automatic where discovery may select it). Secret-only methods
      // omit the pair from the payload, so a stale hidden half-pair must not block their save.
      const secondarySigningPairMethod = usePrivateKeyJwt || authMethod === "auto";
      const secondarySigningClear = Boolean(form.clearSecondarySigningKeypair);
      const secondarySigningCertPresent =
        !secondarySigningClear &&
        Boolean(cleanOptional(form.secondarySigningCertificate));
      const secondarySigningKeyPresent =
        !secondarySigningClear &&
        (Boolean(cleanOptional(form.secondarySigningPrivateKey)) ||
          Boolean(form.secondarySigningPrivateKeyConfigured));
      if (
        secondarySigningPairMethod &&
        secondarySigningCertPresent !== secondarySigningKeyPresent
      ) {
        errors.push(message(ADMIN_MSG.SSO_ERR_SECONDARY_SIGNING_PAIR));
      }
      // OIDC authentication-policy controls (#9318), mirroring server save validation.
      const promptText = cleanOptional(form.prompt);
      if (promptText) {
        const tokens = promptText.toLowerCase().split(/\s+/);
        const allowed = ["none", "login", "consent", "select_account"];
        if (
          tokens.some((token) => !allowed.includes(token)) ||
          (tokens.includes("none") && tokens.length > 1)
        ) {
          errors.push(message(ADMIN_MSG.SSO_ERR_OIDC_PROMPT));
        }
      }
      const maxAgeRaw = maxAgeText.trim();
      if (maxAgeRaw) {
        const parsed = /^\d+$/.test(maxAgeRaw) ? Number(maxAgeRaw) : Number.NaN;
        if (!Number.isInteger(parsed) || parsed < 0 || parsed > 604800) {
          errors.push(message(ADMIN_MSG.SSO_ERR_OIDC_MAX_AGE));
        }
      }
    } else {
      if (!cleanOptional(form.entityId)) {
        errors.push(message(ADMIN_MSG.SSO_ERR_ENTITY_REQUIRED));
      }
      if (!cleanOptional(form.ssoServiceUrl)) {
        errors.push(message(ADMIN_MSG.SSO_ERR_SSO_URL_REQUIRED));
      } else if (!isSafeServiceUrl(form.ssoServiceUrl ?? "")) {
        errors.push(message(ADMIN_MSG.SSO_ERR_URL_HTTPS));
      }
      const hasAdditionalCert = (form.idpCertificates ?? []).some((entry) =>
        cleanOptional(entry.certificate),
      );
      if (!cleanOptional(form.idpCertificate) && !hasAdditionalCert) {
        errors.push(message(ADMIN_MSG.SSO_ERR_IDP_CERT_REQUIRED));
      }
      // Transient NameID requires a Stable Attribute (#9416), mirroring the server gate:
      // ephemeral NameIDs never select or name an account when one is configured (#9422).
      if (
        cleanOptional(form.nameIdFormat) === NAMEID_FORMAT_TRANSIENT &&
        !cleanOptional(form.stableAttribute)
      ) {
        errors.push(message(ADMIN_MSG.SSO_ERR_TRANSIENT_STABLE_REQUIRED));
      }
      // Primary signing pair (#9485): optional and all-or-nothing like encryption — unless the
      // admin explicitly clears the stored pair, which removes both halves on save. The shared
      // cert/key textarea names (data-testid) are the SAML ones below.
      const signingClear = Boolean(form.clearSigningKeypair);
      const certPresent = Boolean(cleanOptional(form.signingCertificate));
      const keyPresent =
        Boolean(cleanOptional(form.signingPrivateKey)) ||
        Boolean(form.signingPrivateKeyConfigured);
      if (!signingClear && certPresent !== keyPresent) {
        errors.push(message(ADMIN_MSG.SSO_ERR_SIGNING_PAIR));
      }
      // SP encryption pair (#9272): optional, but all-or-nothing like signing — unless the
      // admin explicitly clears the stored pair, which removes both halves on save.
      const encryptionClear = Boolean(form.clearEncryptionKeypair);
      const encryptionCertPresent = Boolean(
        cleanOptional(form.encryptionCertificate),
      );
      const encryptionKeyPresent =
        Boolean(cleanOptional(form.encryptionPrivateKey)) ||
        Boolean(form.encryptionPrivateKeyConfigured);
      if (!encryptionClear && encryptionCertPresent !== encryptionKeyPresent) {
        errors.push(message(ADMIN_MSG.SSO_ERR_ENCRYPTION_PAIR));
      }
      // Staged secondary pairs (#9317): optional, but all-or-nothing like the primary pairs —
      // unless the admin explicitly clears the staged pair, which removes both halves on save.
      const secondarySigningClear = Boolean(form.clearSecondarySigningKeypair);
      const secondarySigningCertPresent = Boolean(
        cleanOptional(form.secondarySigningCertificate),
      );
      const secondarySigningKeyPresent =
        Boolean(cleanOptional(form.secondarySigningPrivateKey)) ||
        Boolean(form.secondarySigningPrivateKeyConfigured);
      if (!secondarySigningClear && secondarySigningCertPresent !== secondarySigningKeyPresent) {
        errors.push(message(ADMIN_MSG.SSO_ERR_SECONDARY_SIGNING_PAIR));
      }
      const secondaryEncryptionClear = Boolean(form.clearSecondaryEncryptionKeypair);
      const secondaryEncryptionCertPresent = Boolean(
        cleanOptional(form.secondaryEncryptionCertificate),
      );
      const secondaryEncryptionKeyPresent =
        Boolean(cleanOptional(form.secondaryEncryptionPrivateKey)) ||
        Boolean(form.secondaryEncryptionPrivateKeyConfigured);
      if (
        !secondaryEncryptionClear &&
        secondaryEncryptionCertPresent !== secondaryEncryptionKeyPresent
      ) {
        errors.push(message(ADMIN_MSG.SSO_ERR_SECONDARY_ENCRYPTION_PAIR));
      }
      // Persisted SAML metadata refresh schedule (#9364), mirroring server save validation:
      // the URL must be SSRF-safe when present; the interval is blank (= 0, manual only) or a
      // whole number of hours between 0 and 720.
      const metadataUrlValue = cleanOptional(form.metadataUrl);
      if (metadataUrlValue && !isSafeServiceUrl(metadataUrlValue)) {
        errors.push(message(ADMIN_MSG.SSO_ERR_URL_HTTPS));
      }
      const metadataIntervalRaw = metadataIntervalText.trim();
      if (metadataIntervalRaw) {
        const parsed = /^\d+$/.test(metadataIntervalRaw)
          ? Number(metadataIntervalRaw)
          : Number.NaN;
        if (!Number.isInteger(parsed) || parsed < 0 || parsed > 720) {
          errors.push(message(ADMIN_MSG.SSO_ERR_METADATA_INTERVAL));
        }
      }
      // With Clear ticked, typed cert/key values stay in form state (so unticking restores
      // them) but are never submitted — payload construction defers the actual clearing.
    }
    // SLO is a SAML-only field: a stale hidden value must not block an OIDC save.
    if (form.type === "SAML") {
      for (const url of [form.sloServiceUrl]) {
        if (cleanOptional(url) && !isSafeServiceUrl(url ?? "")) {
          errors.push(message(ADMIN_MSG.SSO_ERR_URL_HTTPS));
        }
      }
    }
    for (const mapping of form.claimRoleMappings ?? []) {
      const anyFilled =
        cleanOptional(mapping.sourceClaim) || cleanOptional(mapping.roleName);
      if (anyFilled && (!cleanOptional(mapping.sourceClaim) || !cleanOptional(mapping.roleName))) {
        errors.push(message(ADMIN_MSG.SSO_ERR_MAPPING_INCOMPLETE));
        break;
      }
    }
    return errors;
  };

  // The event is optional so the step-up retry (#9707) can re-run the save without a DOM event;
  // the payload is rebuilt from the still-open editor form, exactly as on first submit.
  const onSave = async (e?: React.FormEvent): Promise<void> => {
    e?.preventDefault();
    // Serialize the editor writes: a save while discovery is refreshing could overwrite the
    // endpoints the refresh just persisted (#9273 Codex P2), and a save while a keypair
    // promotion is in flight would submit pre-promotion keypair fields (#9799 Codex P2).
    if (discoveryBusy || promoteBusy) {
      return;
    }
    const errors = validate();
    setFormErrors(errors);
    if (errors.length > 0) {
      return;
    }
    const mappings: ClaimRoleMapping[] = (form.claimRoleMappings ?? [])
      .map((m) => ({
        sourceClaim: m.sourceClaim.trim(),
        externalValue: cleanOptional(m.externalValue),
        roleName: m.roleName.trim(),
      }))
      .filter((m) => m.sourceClaim && m.roleName);
    const isOidc = form.type === "OIDC";
    // OIDC methods that can authenticate with the SP signing pair (#9361): explicit
    // private_key_jwt, or Automatic where discovery may select it. Mirrors validate().
    const oidcAuthMethod = form.tokenEndpointAuthMethod ?? "auto";
    const isOidcSigningPairMethod =
      oidcAuthMethod === "private_key_jwt" || oidcAuthMethod === "auto";
    // SAML metadata refresh interval (#9364): blank means 0 (manual refresh only); validate()
    // has already rejected non-numeric/out-of-range text.
    const metadataIntervalRaw = metadataIntervalText.trim();
    const parsedMetadataInterval =
      metadataIntervalRaw === "" ? 0 : Number(metadataIntervalRaw);
    const payload: SsoIdpConfig = {
      ...form,
      id: (editingId ?? form.id).trim(),
      displayName: cleanOptional(form.displayName),
      // Display order (#9567): both protocols; blank sends no value, clearing any stored
      // order server-side (unordered providers sort after ordered ones, by ID).
      displayOrder: displayOrderText.trim()
        ? Number.parseInt(displayOrderText.trim(), 10)
        : undefined,
      // Role sync mode (#9316): both protocols; legacy configs without the field save ADDITIVE.
      roleSyncMode: form.roleSyncMode ?? "ADDITIVE",
      // Only fields for the selected protocol are submitted. Hidden fields for the
      // other protocol can hold stale values (e.g. an issuer typed before switching
      // OIDC -> SAML on create); submitting them made the server reject an
      // otherwise valid single-protocol save. (Erlang P2, #8978)
      issuer: isOidc ? cleanOptional(form.issuer) : undefined,
      clientId: isOidc ? cleanOptional(form.clientId) : undefined,
      clientSecretConfigured: isOidc ? form.clientSecretConfigured : undefined,
      // Secrets are opaque: preserve significant whitespace (Codex round-3 P2, #8978);
      // only an all-whitespace value means "keep the stored secret".
      clientSecret: isOidc
        ? form.clientSecret && form.clientSecret.trim()
          ? form.clientSecret
          : undefined
        : undefined,
      authorizationEndpoint: isOidc
        ? cleanOptional(form.authorizationEndpoint)
        : undefined,
      tokenEndpoint: isOidc ? cleanOptional(form.tokenEndpoint) : undefined,
      tokenEndpointAuthMethod: isOidc
        ? (form.tokenEndpointAuthMethod ?? "auto")
        : undefined,
      // Provenance round-trip (#9332): an unchanged form echoes the stored flag so an ordinary
      // save never freezes a discovery-derived method as an explicit administrator override.
      // Operators changing the select set the flag in the change handler.
      tokenEndpointAuthMethodExplicit: isOidc
        ? form.tokenEndpointAuthMethodExplicit
        : undefined,
      jwksUri: isOidc ? cleanOptional(form.jwksUri) : undefined,
      userInfoEndpoint: isOidc ? cleanOptional(form.userInfoEndpoint) : undefined,
      endSessionEndpoint: isOidc ? cleanOptional(form.endSessionEndpoint) : undefined,
      redirectUri: isOidc ? cleanOptional(form.redirectUri) : undefined,
      scopes:
        isOidc && scopesText.trim() ? scopesText.trim().split(/\s+/) : [],
      // Claim-name overrides (#9241): OIDC only; blank keeps the historical defaults.
      usernameClaim: isOidc ? cleanOptional(form.usernameClaim) : undefined,
      emailClaim: isOidc ? cleanOptional(form.emailClaim) : undefined,
      groupsClaim: isOidc ? cleanOptional(form.groupsClaim) : undefined,
      // Authentication-policy controls (#9318): OIDC only; blank sends no policy parameters.
      prompt: isOidc ? cleanOptional(form.prompt) : undefined,
      acrValues:
        isOidc && acrValuesText.trim() ? acrValuesText.trim().split(/\s+/) : [],
      maxAge:
        isOidc && maxAgeText.trim() ? Number.parseInt(maxAgeText.trim(), 10) : undefined,
      requiredAcrValues:
        isOidc && requiredAcrValuesText.trim()
          ? requiredAcrValuesText.trim().split(/\s+/)
          : [],
      entityId: isOidc ? undefined : cleanOptional(form.entityId),
      ssoServiceUrl: isOidc ? undefined : cleanOptional(form.ssoServiceUrl),
      // Endpoint bindings (#9219 follow-up, manually selectable #9485): the select value is
      // submitted while its endpoint URL remains, so a metadata-derived binding survives edits
      // and a manual choice persists/reloads. Clearing the optional SLO URL must omit its stale
      // binding, otherwise the server rejects binding-without-URL.
      ssoServiceBinding:
        isOidc || !cleanOptional(form.ssoServiceUrl) ? undefined : form.ssoServiceBinding,
      sloServiceUrl: isOidc ? undefined : cleanOptional(form.sloServiceUrl),
      sloServiceBinding:
        isOidc || !cleanOptional(form.sloServiceUrl) ? undefined : form.sloServiceBinding,
      idpCertificate: isOidc ? undefined : cleanOptional(form.idpCertificate),
      idpCertificates: isOidc
        ? undefined
        : (form.idpCertificates ?? [])
            .map((entry) => ({ certificate: cleanOptional(entry.certificate) ?? "" }))
            .filter((entry) => entry.certificate),
      // SP signing pair (#9361): for OIDC it is submitted when private_key_jwt is selected or
      // under Automatic (discovery may select private_key_jwt, so validation accepts and must
      // preserve a supplied pair); secret-based OIDC methods omit it so the stored pair is kept
      // server-side. For SAML it is always submitted as before.
      // An explicit primary-pair clear (#9485) sends the clear instruction alone (no cert/key
      // material) for either protocol, so the server removes the stored pair instead of
      // rejecting the echoed public certificate as combined new material.
      signingCertificate: form.clearSigningKeypair
        ? undefined
        : isOidc
          ? isOidcSigningPairMethod
            ? cleanOptional(form.signingCertificate)
            : undefined
          : cleanOptional(form.signingCertificate),
      signingPrivateKeyConfigured: isOidc
        ? isOidcSigningPairMethod
          ? form.signingPrivateKeyConfigured
          : undefined
        : form.signingPrivateKeyConfigured,
      signingPrivateKey: form.clearSigningKeypair
        ? undefined
        : !isOidc || isOidcSigningPairMethod
          ? form.signingPrivateKey && form.signingPrivateKey.trim()
            ? form.signingPrivateKey
            : undefined
          : undefined,
      clearSigningKeypair: form.clearSigningKeypair ? true : undefined,
      // SP encryption pair (#9272): submitted only for SAML; an explicit clear sends the
      // clear instruction alone (no cert/key material) so the server removes the stored pair.
      encryptionCertificate:
        isOidc || form.clearEncryptionKeypair
          ? undefined
          : cleanOptional(form.encryptionCertificate),
      encryptionPrivateKeyConfigured: isOidc
        ? undefined
        : form.encryptionPrivateKeyConfigured,
      encryptionPrivateKey:
        isOidc || form.clearEncryptionKeypair
          ? undefined
          : form.encryptionPrivateKey && form.encryptionPrivateKey.trim()
            ? form.encryptionPrivateKey
            : undefined,
      clearEncryptionKeypair:
        !isOidc && form.clearEncryptionKeypair ? true : undefined,
      // SAML protocol options (#9317): SAML only; blank keeps the historical defaults
      // (unspecified NameID format, no ForceAuthn, no required AuthnContext).
      nameIdFormat: isOidc ? undefined : cleanOptional(form.nameIdFormat),
      // Stable account-selection attribute (#9422/#9416): SAML only. The trimmed value is
      // always sent for SAML — "" explicitly clears the stored attribute (the form is
      // prefilled from the stored config, so blank means the admin cleared it); the server's
      // omitted-keeps semantics still cover API clients that never send the field.
      stableAttribute: isOidc ? undefined : (form.stableAttribute ?? "").trim(),
      forceAuthn: isOidc ? undefined : Boolean(form.forceAuthn),
      // IdP-initiated SSO opt-in (#9363): SAML only; the explicit boolean is always sent
      // for SAML so unchecking the toggle disables a previously stored opt-in.
      allowIdpInitiated: isOidc ? undefined : Boolean(form.allowIdpInitiated),
      authnContextClassRef: isOidc ? undefined : cleanOptional(form.authnContextClassRef),
      // Persisted SAML metadata refresh schedule (#9364): the URL is sent trimmed — an explicit
      // "" clears the stored URL while an omitted field (OIDC) drops it server-side. The
      // last-refresh result fields are server-maintained: never sent (the form spread above
      // would otherwise echo the read values back; the server ignores them regardless).
      metadataUrl: isOidc ? undefined : (form.metadataUrl ?? "").trim(),
      metadataRefreshIntervalHours: isOidc ? undefined : parsedMetadataInterval,
      metadataLastRefreshedAt: undefined,
      metadataLastRefreshError: undefined,
      // Staged secondary SP signing pair (#9317 SAML; #9659 OIDC private_key_jwt rollover):
      // submitted for SAML always, and for OIDC under the same signing-pair methods as the
      // primary pair (private_key_jwt / Automatic); secret-based OIDC methods omit it so the
      // stored pair is kept server-side. An explicit clear sends the clear instruction alone
      // (no cert/key material) for either protocol so the server removes the pair.
      secondarySigningCertificate: form.clearSecondarySigningKeypair
        ? undefined
        : isOidc
          ? isOidcSigningPairMethod
            ? cleanOptional(form.secondarySigningCertificate)
            : undefined
          : cleanOptional(form.secondarySigningCertificate),
      secondarySigningPrivateKeyConfigured: isOidc
        ? isOidcSigningPairMethod
          ? form.secondarySigningPrivateKeyConfigured
          : undefined
        : form.secondarySigningPrivateKeyConfigured,
      secondarySigningPrivateKey:
        form.clearSecondarySigningKeypair
          ? undefined
          : isOidc && !isOidcSigningPairMethod
            ? undefined
            : form.secondarySigningPrivateKey &&
                form.secondarySigningPrivateKey.trim()
              ? form.secondarySigningPrivateKey
              : undefined,
      clearSecondarySigningKeypair: form.clearSecondarySigningKeypair
        ? true
        : undefined,
      secondaryEncryptionCertificate:
        isOidc || form.clearSecondaryEncryptionKeypair
          ? undefined
          : cleanOptional(form.secondaryEncryptionCertificate),
      secondaryEncryptionPrivateKeyConfigured: isOidc
        ? undefined
        : form.secondaryEncryptionPrivateKeyConfigured,
      secondaryEncryptionPrivateKey:
        isOidc || form.clearSecondaryEncryptionKeypair
          ? undefined
          : form.secondaryEncryptionPrivateKey && form.secondaryEncryptionPrivateKey.trim()
            ? form.secondaryEncryptionPrivateKey
            : undefined,
      clearSecondaryEncryptionKeypair:
        !isOidc && form.clearSecondaryEncryptionKeypair ? true : undefined,
      claimRoleMappings: mappings,
    };
    setSaving(true);
    setError(null);
    try {
      await saveSsoIdpConfig(payload);
      // Closing this editor session invalidates any in-flight metadata/discovery completion.
      editorSeq.current += 1;
      formOpenRef.current = false;
      setFormOpen(false);
      setDiscoveryResult(null);
      setDiscoveryError(null);
      authMethodDirtyRef.current = false;
      setNotice(message(ADMIN_MSG.SSO_SAVED));
      await load();
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (isStepUpRequiredError(err)) {
        setStepUpAction({ kind: "save" });
        return;
      }
      if (isSsoIdpForbiddenError(err)) {
        setForbidden(true);
      } else {
        setError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
      }
    } finally {
      setSaving(false);
    }
  };

  const onDelete = async (id: string): Promise<void> => {
    setError(null);
    try {
      await deleteSsoIdpConfig(id);
      setPendingDeleteId(null);
      setNotice(message(ADMIN_MSG.SSO_DELETED));
      await load();
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (isStepUpRequiredError(err)) {
        setStepUpAction({ kind: "delete", id });
        return;
      }
      if (isSsoIdpForbiddenError(err)) {
        setForbidden(true);
      } else {
        setError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
      }
    }
  };

  /**
   * Promote a saved provider's staged secondary SP keypair into the primary slot (#9799). The
   * server swaps certificate + encrypted private key atomically and clears the secondary pair,
   * so the admin never re-uploads the write-only private key. HTTP 428 pauses the operation for
   * recent-MFA step-up and replays it once verified; the confirmation dialog closes on confirm.
   */
  const onPromoteKeypair = async (override?: {
    id: string;
    keypair: "signing" | "encryption";
  }): Promise<void> => {
    const target = override ?? promoteTarget;
    if (!target) {
      return;
    }
    // Serialize with configuration saves (#9799 Codex P2): a concurrent save would submit
    // pre-promotion keypair fields; the promotion result must reconcile the editor first.
    if (promoteBusy || saving || metadataBusy || bundleApplying) {
      return;
    }
    // Serialize with an in-flight discovery refresh of the same provider (#9799 Codex P2
    // rounds 3-4): openEdit cannot reconcile the editor while that refresh owns the endpoints
    // or while a SAML metadata mutation persists different certificates/endpoints, so the
    // promoted pair would otherwise stay stale in the form.
    if (discoveryBusy && discoveryProviderId === target.id) {
      return;
    }
    setPromoteTarget(null);
    setPromoteBusy(true);
    setPromotingId(target.id);
    setError(null);
    try {
      const updated =
        target.keypair === "signing"
          ? await promoteSsoIdpSigningKeypair(target.id)
          : await promoteSsoIdpEncryptionKeypair(target.id);
      // Merge the authoritative promotion response into the cached provider list first so a
      // failed background reload can never restore the pre-promotion certificates on reopen
      // (#9799 Codex P2 round 3); load() then refreshes the full list when it succeeds.
      setConfigs((prev) => {
        const exists = prev.some((c) => c.id === updated.id);
        return exists
          ? prev.map((c) => (c.id === updated.id ? updated : c))
          : [...prev, updated];
      });
      setNotice(message(ADMIN_MSG.SSO_PROMOTED));
      await load();
      // Reconcile an open editor for the promoted provider with the refreshed configuration
      // (new primary pair, cleared secondary). A cancelled editor is never reopened and a
      // different provider's editor (or a create form) is never overwritten (#9799 Codex P2).
      if (formOpenRef.current && editingIdRef.current === target.id) {
        // Merge only the promoted role's keypair fields from the authoritative response so
        // unrelated unsaved edits (including the other role's keypair edits) are preserved,
        // and clear any stale typed private-key / clear inputs for the promoted role so the
        // next save can never resubmit an old key against the newly promoted certificate
        // (#9799 Codex P2 rounds 5-6).
        setForm((prev) =>
          target.keypair === "signing"
            ? {
                ...prev,
                signingCertificate: updated.signingCertificate,
                signingPrivateKeyConfigured: updated.signingPrivateKeyConfigured,
                signingPrivateKey: undefined,
                clearSigningKeypair: undefined,
                secondarySigningCertificate: updated.secondarySigningCertificate,
                secondarySigningPrivateKeyConfigured:
                  updated.secondarySigningPrivateKeyConfigured,
                secondarySigningPrivateKey: undefined,
                clearSecondarySigningKeypair: undefined,
              }
            : {
                ...prev,
                encryptionCertificate: updated.encryptionCertificate,
                encryptionPrivateKeyConfigured: updated.encryptionPrivateKeyConfigured,
                encryptionPrivateKey: undefined,
                clearEncryptionKeypair: undefined,
                secondaryEncryptionCertificate: updated.secondaryEncryptionCertificate,
                secondaryEncryptionPrivateKeyConfigured:
                  updated.secondaryEncryptionPrivateKeyConfigured,
                secondaryEncryptionPrivateKey: undefined,
                clearSecondaryEncryptionKeypair: undefined,
              },
        );
      }
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (isStepUpRequiredError(err)) {
        setStepUpAction({ kind: "promote", id: target.id, keypair: target.keypair });
        return;
      }
      if (isSsoIdpForbiddenError(err)) {
        setForbidden(true);
      } else {
        setError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
      }
    } finally {
      setPromoteBusy(false);
      setPromotingId(null);
    }
  };

  /**
   * Emergency provider-scoped kill switch (#9911): sign out every active SSO session belonging
   * to one identity provider. Only the target provider's sessions are revoked; the server
   * requires recent Admin step-up MFA when enrolled, so HTTP 428 pauses the action for inline
   * verification and replays it once verified.
   */
  const onRevokeProviderSessions = async (id: string): Promise<void> => {
    if (promoteBusy || saving || metadataBusy || bundleApplying) {
      return;
    }
    setPendingRevokeSessionsId(null);
    setRevokingSessionsId(id);
    setError(null);
    setNotice(null);
    try {
      const result = await revokeAllSsoIdpSessions(id);
      const removed = result.registrationsRemoved ?? 0;
      setNotice(
        message(ADMIN_MSG.SSO_SESSIONS_REVOKED)
          .replace("{0}", String(removed))
          .replace("{1}", id),
      );
      // The server cleared every live registration for this provider; reflect it locally
      // without forcing a page reload (other providers' counts are untouched).
      setSessionCounts((prev) => ({ ...prev, [id]: 0 }));
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (isStepUpRequiredError(err)) {
        setStepUpAction({ kind: "revokeSessions", id });
        return;
      }
      if (isSsoIdpForbiddenError(err)) {
        setForbidden(true);
      } else {
        setError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
      }
    } finally {
      setRevokingSessionsId(null);
    }
  };

  const onTest = async (id: string): Promise<void> => {
    setTestingId(id);
    setError(null);
    setTestResult(null);
    try {
      setTestResult(await testSsoIdpConfig(id));
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (isSsoIdpForbiddenError(err)) {
        setForbidden(true);
      } else {
        setError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
      }
    } finally {
      setTestingId(null);
    }
  };

  /** SSRF-safe live reachability probe (#9123): the server probes only stored endpoints. */
  const onTestLive = async (id: string): Promise<void> => {
    setLiveTestingId(id);
    setError(null);
    setTestResult(null);
    try {
      setTestResult(await testSsoIdpConfigLive(id));
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (isSsoIdpForbiddenError(err)) {
        setForbidden(true);
      } else {
        setError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
      }
    } finally {
      setLiveTestingId(null);
    }
  };

  /** Load cached JWKS diagnostics (in-memory cache only; never contacts the IdP). */
  const openJwks = async (id: string): Promise<void> => {
    const seq = ++jwksRequestSeq.current;
    setJwksProviderId(id);
    setJwks(null);
    setJwksError(null);
    setBackChannelCopied(false);
    setFrontChannelCopied(false);
    // A superseded refresh can no longer clear its own flag; reset both pending flags here.
    setJwksRefreshing(false);
    setJwksLoading(true);
    try {
      const result = await fetchSsoJwksDiagnostics(id);
      if (jwksRequestSeq.current === seq) {
        setJwks(result);
      }
    } catch (err) {
      if (jwksRequestSeq.current !== seq) {
        return;
      }
      if (isSessionRedirectError(err)) {
        return;
      }
      if (isSsoIdpForbiddenError(err)) {
        setForbidden(true);
      } else {
        setJwksError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
      }
    } finally {
      if (jwksRequestSeq.current === seq) {
        setJwksLoading(false);
      }
    }
  };

  /** SSRF-safe manual JWKS refresh (#9192): the server fetches only the stored JWKS URI. */
  const onRefreshJwks = async (id: string): Promise<void> => {
    const seq = ++jwksRequestSeq.current;
    // Superseding a pending open/refresh resets the other flag so neither stays stuck.
    setJwksLoading(false);
    setJwksRefreshing(true);
    setJwksError(null);
    try {
      const result = await refreshSsoJwks(id);
      if (jwksRequestSeq.current === seq) {
        setJwks(result);
      }
    } catch (err) {
      if (jwksRequestSeq.current !== seq) {
        return;
      }
      if (isSessionRedirectError(err)) {
        return;
      }
      if (isSsoIdpForbiddenError(err)) {
        setForbidden(true);
      } else {
        setJwksError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
      }
    } finally {
      if (jwksRequestSeq.current === seq) {
        setJwksRefreshing(false);
      }
    }
  };

  const onCopyBackChannel = async (url: string): Promise<void> => {
    try {
      if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
        // No Clipboard API (e.g. non-localhost HTTP): do not claim the copy succeeded.
        setBackChannelCopied(false);
        return;
      }
      await navigator.clipboard.writeText(url);
      setBackChannelCopied(true);
    } catch {
      setBackChannelCopied(false);
    }
  };

  /** Copy the front-channel logout endpoint URL (#9563); same no-Clipboard honesty rule. */
  const onCopyFrontChannel = async (url: string): Promise<void> => {
    try {
      if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
        // No Clipboard API (e.g. non-localhost HTTP): do not claim the copy succeeded.
        setFrontChannelCopied(false);
        return;
      }
      await navigator.clipboard.writeText(url);
      setFrontChannelCopied(true);
    } catch {
      setFrontChannelCopied(false);
    }
  };

  /** Copy the public SP JWKS URL (#9512); same no-Clipboard honesty rule as the back-channel copy. */
  const onCopySpJwksUrl = async (url: string): Promise<void> => {
    try {
      if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
        setSpJwksCopied(false);
        return;
      }
      await navigator.clipboard.writeText(url);
      setSpJwksCopied(true);
    } catch {
      setSpJwksCopied(false);
    }
  };

  /**
   * Download a saved-provider SP publication artifact (#9512): the JWKS document or the PEM
   * certificate, both built server-side from the stored signing certificate only. Downloads act
   * on the saved provider, never on unsaved textarea edits.
   */
  const onDownloadSpArtifact = async (
    kind: "jwks" | "pem" | "secondary-pem",
  ): Promise<void> => {
    if (editingId == null) {
      return;
    }
    setError(null);
    try {
      if (kind === "jwks") {
        await downloadSsoSpJwks(editingId);
      } else if (kind === "secondary-pem") {
        await downloadSsoSpSigningCertificate(editingId, true);
      } else {
        await downloadSsoSpSigningCertificate(editingId);
      }
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (isSsoIdpForbiddenError(err)) {
        setForbidden(true);
      } else {
        setError(message(ADMIN_MSG.SSO_SP_PUBLICATION_FAILED));
      }
    }
  };

  const applyMetadataOutcome = async (
    updated: SsoIdpConfig,
    noticeKey: string,
    editorSeqAtStart: number,
  ): Promise<void> => {
    setNotice(message(noticeKey));
    await load();
    // Only repopulate the editor when it is still the session the import/refresh was
    // started from. A switch/cancel/create/save-close during the await (including
    // during load()) bumped editorSeq; reopening here would discard that newer
    // session's unsaved edits — or resurrect a cancelled editor (#9219 Erlang BLOCK).
    if (editorSeq.current === editorSeqAtStart) {
      openEdit(updated);
    }
  };

  const handleApiError = (err: unknown): void => {
    if (isSessionRedirectError(err)) {
      return;
    }
    if (isSsoIdpForbiddenError(err)) {
      setForbidden(true);
    } else {
      setError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
    }
  };

  /**
   * Import pasted IdP metadata XML into the edited provider (#9193). The optional override
   * replays the paused operation after step-up verification (#9707) with the target/XML/editor
   * sequence snapshotted when the 428 paused it.
   */
  const onImportMetadata = async (override?: {
    targetId: string;
    metadataXml: string;
    seq: number;
  }): Promise<void> => {
    const targetId = override?.targetId ?? editingId;
    const xml = override?.metadataXml ?? metadataXmlText;
    if (!targetId || !xml.trim() || promoteBusy) {
      return;
    }
    const seq = override?.seq ?? editorSeq.current;
    setMetadataBusy(true);
    setError(null);
    try {
      const updated = await importSamlMetadata(targetId, xml);
      await applyMetadataOutcome(updated, ADMIN_MSG.SSO_METADATA_IMPORTED, seq);
    } catch (err) {
      if (isStepUpRequiredError(err)) {
        setStepUpAction({ kind: "import", targetId, metadataXml: xml, seq });
        return;
      }
      handleApiError(err);
    } finally {
      setMetadataBusy(false);
    }
  };

  /** Retry the paused mutation once recent-MFA step-up has been verified (#9707). */
  const onStepUpVerified = async (): Promise<void> => {
    const action = stepUpAction;
    setStepUpAction(null);
    if (action == null) {
      return;
    }
    if (action.kind === "save") {
      await onSave();
    } else if (action.kind === "delete") {
      await onDelete(action.id);
    } else if (action.kind === "import") {
      await onImportMetadata(action);
    } else if (action.kind === "refreshMetadata") {
      await onRefreshMetadata(action);
    } else if (action.kind === "refreshDiscovery") {
      await onRefreshDiscovery(action);
    } else if (action.kind === "promote") {
      await onPromoteKeypair(action);
    } else if (action.kind === "revokeSessions") {
      await onRevokeProviderSessions(action.id);
    } else {
      await runBundleImport(false, action.bundleText);
    }
  };

  /**
   * SSRF-safe refresh of the edited provider from an https metadata URL (#9193). The ad-hoc
   * refresh URL wins when typed; otherwise the provider's persisted metadata URL (the form's
   * saved value, #9364) is reused for one-click refresh.
   *
   * <p>Failure reconciliation (#9449): a fetch/parse failure still persists the URL used as
   * the retry target plus the sanitized error/timestamp server-side (#9364) before the server
   * rethrows, so the catch refetches the config and merges only those server-maintained
   * fields back into the still-open editor. Without this the form kept the pre-refresh
   * {@code metadataUrl} and a later save silently reverted the persisted retry target (and
   * the displayed last-refresh error stayed stale until reload).
   */
  const onRefreshMetadata = async (override?: {
    targetId: string;
    metadataUrl: string;
    seq: number;
  }): Promise<void> => {
    const targetId = override?.targetId ?? editingId;
    const effectiveMetadataUrl =
      override?.metadataUrl ??
      (metadataUrlText.trim() || form.metadataUrl?.trim() || "");
    if (!targetId || !effectiveMetadataUrl || promoteBusy) {
      return;
    }
    const seq = override?.seq ?? editorSeq.current;
    // Persisted metadata URL at click time (#9449): if the admin retypes the persisted
    // field while this refresh is in flight, that newer unsaved value must win over the
    // server-persisted retry target reconciled below.
    const metadataUrlAtStart = form.metadataUrl?.trim() ?? "";
    setMetadataBusy(true);
    setError(null);
    try {
      const updated = await refreshSamlMetadata(targetId, effectiveMetadataUrl);
      await applyMetadataOutcome(updated, ADMIN_MSG.SSO_METADATA_REFRESHED, seq);
    } catch (err) {
      // Step-up pause (#9777): the server gated before any fetch, so nothing was persisted
      // and no failure reconciliation is due — snapshot the paused refresh and retry it
      // verbatim once verification succeeds.
      if (isStepUpRequiredError(err)) {
        setStepUpAction({
          kind: "refreshMetadata",
          targetId,
          metadataUrl: effectiveMetadataUrl,
          seq,
        });
        return;
      }
      handleApiError(err);
      if (isSessionRedirectError(err)) {
        return;
      }
      try {
        const fresh = await fetchSsoIdpConfigs();
        setConfigs(fresh);
        // A switch/cancel/create/save-close during the await bumped editorSeq: the fresh
        // list above is still fine to show, but this editor session's form must not be
        // touched by a completion from a superseded session (#9219 guard).
        if (editorSeq.current !== seq) {
          return;
        }
        const persisted = fresh.find((c) => c.id === targetId);
        if (!persisted) {
          return;
        }
        // The server persists the attempted URL only on a recorded fetch/parse
        // failure; pre-persistence rejections (unsafe URL, wrong type) leave the
        // stored URL untouched. Reconciling that unchanged stored URL would
        // overwrite an unsaved edit to the persisted field made before the click,
        // so the retry target is merged only when the server actually persisted
        // the attempted URL.
        const serverPersistedAttempt =
          (persisted.metadataUrl?.trim() ?? "") === effectiveMetadataUrl;
        setForm((prev) => {
          const metadataUrlEditedDuringFlight =
            (prev.metadataUrl?.trim() ?? "") !== metadataUrlAtStart;
          return {
            ...prev,
            // Unrelated unsaved edits survive: only the server-maintained refresh fields
            // are reconciled, and the URL only when it is the persisted retry target.
            ...(metadataUrlEditedDuringFlight || !serverPersistedAttempt
              ? {}
              : { metadataUrl: persisted.metadataUrl }),
            metadataLastRefreshedAt: persisted.metadataLastRefreshedAt,
            metadataLastRefreshError: persisted.metadataLastRefreshError,
          };
        });
      } catch {
        // The refetch failed (e.g. forbidden, already surfaced by handleApiError above):
        // keep the original refresh error visible; the editor resyncs on the next load.
      }
    } finally {
      setMetadataBusy(false);
    }
  };

  /**
   * Dry-run the sample claims against the edited provider (#9241). Sends the current form's
   * claim overrides and complete mappings (explicit blank restores the historical defaults),
   * so unsaved editor edits preview exactly as they would save — without saving anything.
   * The editorSeq guard keeps a late response from landing in a newer editor session.
   */
  const onRunClaimPreview = async (): Promise<void> => {
    const targetId = editingId;
    if (!targetId) {
      return;
    }
    const isSaml = form.type === "SAML";
    const sampleText = isSaml ? previewSamlAttributesText : previewClaimsText;
    const invalidJsonMessage = message(
      isSaml
        ? ADMIN_MSG.SSO_CLAIM_PREVIEW_SAML_INVALID_JSON
        : ADMIN_MSG.SSO_CLAIM_PREVIEW_INVALID_JSON,
    );
    let parsed: unknown;
    try {
      parsed = JSON.parse(sampleText);
    } catch {
      setPreviewResult(null);
      setPreviewError(invalidJsonMessage);
      return;
    }
    if (parsed == null || typeof parsed !== "object" || Array.isArray(parsed)) {
      setPreviewResult(null);
      setPreviewError(invalidJsonMessage);
      return;
    }
    const seq = editorSeq.current;
    setPreviewBusy(true);
    setPreviewError(null);
    // A rerun must never leave a previous success visible beside a new error (#9241 Codex P2).
    setPreviewResult(null);
    try {
      const mappings: ClaimRoleMapping[] = (form.claimRoleMappings ?? [])
        .map((m) => ({
          sourceClaim: m.sourceClaim.trim(),
          externalValue: cleanOptional(m.externalValue),
          roleName: m.roleName.trim(),
        }))
        .filter((m) => m.sourceClaim && m.roleName);
      // Raw JSON strings (already validated above): the server parses them — bound Map or
      // bean-list fields do not survive the production CXF provider (#9241).
      const common = { claimRoleMappingsJson: JSON.stringify(mappings) };
      const result = isSaml
        ? await previewSsoClaimMapping(targetId, {
            samlAttributesJson: previewSamlAttributesText,
            nameId: previewNameId.trim(),
            // Three-state override: the form's current value previews unsaved edits.
            stableAttribute: form.stableAttribute?.trim() ?? "",
            ...common,
          })
        : await previewSsoClaimMapping(targetId, {
            claimsJson: previewClaimsText,
            usernameClaim: form.usernameClaim?.trim() ?? "",
            emailClaim: form.emailClaim?.trim() ?? "",
            groupsClaim: form.groupsClaim?.trim() ?? "",
            ...common,
          });
      if (editorSeq.current === seq) {
        setPreviewResult(result);
      }
    } catch (err) {
      if (editorSeq.current !== seq) {
        return;
      }
      if (isSessionRedirectError(err)) {
        return;
      }
      if (isSsoIdpForbiddenError(err)) {
        setForbidden(true);
      } else {
        setPreviewError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
      }
    } finally {
      if (editorSeq.current === seq) {
        setPreviewBusy(false);
      }
    }
  };

  /**
   * Localized explanation for an unmatched preview mapping (#9241): the server sends a
   * machine-readable reasonCode (plus the English reason for API consumers); the panel
   * renders the TMX string for the code so non-English sessions never see raw English chrome.
   */
  const previewOutcomeReason = (outcome: {
    reasonCode?: string;
    reason?: string;
    sourceClaim?: string;
    externalValue?: string;
    roleName?: string;
  }): string => {
    switch (outcome.reasonCode) {
      case "CLAIM_ABSENT":
        return message(ADMIN_MSG.SSO_CLAIM_REASON_ABSENT).replace(
          "{0}",
          outcome.sourceClaim ?? "",
        );
      case "VALUE_MISMATCH":
        return message(ADMIN_MSG.SSO_CLAIM_REASON_VALUE_MISMATCH)
          .replace("{0}", outcome.sourceClaim ?? "")
          .replace("{1}", outcome.externalValue ?? "");
      case "UNKNOWN_ROLE":
        return message(ADMIN_MSG.SSO_CLAIM_REASON_UNKNOWN_ROLE).replace(
          "{0}",
          outcome.roleName ?? "",
        );
      case "INCOMPLETE_MAPPING":
        return message(ADMIN_MSG.SSO_CLAIM_REASON_INCOMPLETE);
      default:
        return outcome.reason ?? message(ADMIN_MSG.SSO_CLAIM_PREVIEW_UNMATCHED);
    }
  };

  /**
   * SSRF-safe OIDC discovery auto-import / refresh (#9273). The server fetches only the
   * stored provider's issuer discovery document; on success the refreshed endpoints are
   * applied to the form and the field-level diff is shown inline.
   */
  const onRefreshDiscovery = async (override?: {
    targetId: string;
    seq: number;
  }): Promise<void> => {
    const targetId = override?.targetId ?? editingId;
    if (!targetId) {
      return;
    }
    // Discovery targets the SAVED issuer: unsaved issuer changes must be saved first so the
    // refreshed endpoints cannot be mixed with a different issuer (#9273 Codex P2).
    const stored = configs.find((c) => c.id === targetId);
    const storedIssuer = normalizeIssuer(stored?.issuer);
    if (!storedIssuer || normalizeIssuer(form.issuer) !== storedIssuer) {
      setDiscoveryError(message(ADMIN_MSG.SSO_DISCOVERY_ISSUER_UNSAVED));
      setDiscoveryResult(null);
      return;
    }
    const seq = override?.seq ?? editorSeq.current;
    setDiscoveryProviderId(targetId);
    setDiscoveryBusy(true);
    setDiscoveryError(null);
    setDiscoveryResult(null);
    setError(null);
    try {
      const result = await refreshSsoOidcDiscovery(targetId);
      await load();
      if (editorSeq.current !== seq) {
        return;
      }
      // If the issuer was edited (or another save changed it) while the fetch was in flight,
      // do not merge endpoints validated against a different issuer (#9273 Codex P2).
      const resultIssuer = normalizeIssuer(result.issuer);
      if (!resultIssuer || normalizeIssuer(issuerValueRef.current) !== resultIssuer) {
        setDiscoveryError(message(ADMIN_MSG.SSO_DISCOVERY_ISSUER_CHANGED));
        return;
      }
      const updated = result.config;
      if (updated) {
        // Preserve only an unsaved EXPLICIT basic/post choice; a selected Automatic must take
        // the method discovery persisted (#9273 Codex P2).
        const preserveExplicitAuthChoice =
          authMethodDirtyRef.current && authMethodValueRef.current !== "auto";
        setForm((prev) => ({
          ...prev,
          authorizationEndpoint: updated.authorizationEndpoint,
          tokenEndpoint: updated.tokenEndpoint,
          tokenEndpointAuthMethod: preserveExplicitAuthChoice
            ? prev.tokenEndpointAuthMethod
            : updated.tokenEndpointAuthMethod ?? prev.tokenEndpointAuthMethod,
          // Carry discovery provenance from the refreshed config (#9332): a discovery-selected
          // method stays explicit=false so a later unrelated save does not freeze it.
          tokenEndpointAuthMethodExplicit: preserveExplicitAuthChoice
            ? prev.tokenEndpointAuthMethodExplicit
            : updated.tokenEndpointAuthMethodExplicit ??
              prev.tokenEndpointAuthMethodExplicit,
          jwksUri: updated.jwksUri,
          userInfoEndpoint: updated.userInfoEndpoint,
          endSessionEndpoint: updated.endSessionEndpoint,
        }));
      }
      setDiscoveryResult(result);
    } catch (err) {
      // A failure from a superseded editor session must not surface in the current editor.
      if (editorSeq.current !== seq) {
        return;
      }
      if (isSessionRedirectError(err)) {
        return;
      }
      // Step-up pause (#9777): the server gated before any IdP fetch, so snapshot the paused
      // refresh and retry it verbatim once verification succeeds.
      if (isStepUpRequiredError(err)) {
        setStepUpAction({ kind: "refreshDiscovery", targetId, seq });
        return;
      }
      if (isSsoIdpForbiddenError(err)) {
        setForbidden(true);
      } else {
        setDiscoveryError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
      }
    } finally {
      setDiscoveryProviderId(null);
      setDiscoveryBusy(false);
    }
  };


  const updateMapping = (index: number, patch: Partial<ClaimRoleMapping>): void => {
    setForm((prev) => ({
      ...prev,
      claimRoleMappings: (prev.claimRoleMappings ?? []).map((m, i) =>
        i === index ? { ...m, ...patch } : m,
      ),
    }));
  };

  const updateType = (nextType: SsoProviderType): void => {
    // Clear inactive-protocol fields when changing provider type so values typed
    // for the previous protocol cannot leak into the save for the new one.
    setScopesText("");
    setAcrValuesText("");
    setRequiredAcrValuesText("");
    setMaxAgeText("");
    setMetadataIntervalText("");
    setForm((prev) => ({
      ...prev,
      type: nextType,
      ...(nextType === "OIDC"
        ? {
            entityId: undefined,
            ssoServiceUrl: undefined,
            ssoServiceBinding: undefined,
            sloServiceUrl: undefined,
            sloServiceBinding: undefined,
            idpCertificate: undefined,
            idpCertificates: undefined,
            signingCertificate: undefined,
            signingPrivateKey: undefined,
            signingPrivateKeyConfigured: undefined,
            clearSigningKeypair: undefined,
            encryptionCertificate: undefined,
            encryptionPrivateKey: undefined,
            encryptionPrivateKeyConfigured: undefined,
            clearEncryptionKeypair: undefined,
            nameIdFormat: undefined,
            stableAttribute: undefined,
            forceAuthn: undefined,
            allowIdpInitiated: undefined,
            authnContextClassRef: undefined,
            secondarySigningCertificate: undefined,
            secondarySigningPrivateKey: undefined,
            secondarySigningPrivateKeyConfigured: undefined,
            clearSecondarySigningKeypair: undefined,
            secondaryEncryptionCertificate: undefined,
            secondaryEncryptionPrivateKey: undefined,
            secondaryEncryptionPrivateKeyConfigured: undefined,
            clearSecondaryEncryptionKeypair: undefined,
            metadataUrl: undefined,
            metadataRefreshIntervalHours: undefined,
            metadataLastRefreshedAt: undefined,
            metadataLastRefreshError: undefined,
          }
        : {
            issuer: undefined,
            clientId: undefined,
            clientSecret: undefined,
            clientSecretConfigured: undefined,
            authorizationEndpoint: undefined,
            tokenEndpoint: undefined,
            tokenEndpointAuthMethod: undefined,
            tokenEndpointAuthMethodExplicit: undefined,
            jwksUri: undefined,
            userInfoEndpoint: undefined,
            endSessionEndpoint: undefined,
            redirectUri: undefined,
            scopes: [],
            usernameClaim: undefined,
            emailClaim: undefined,
            groupsClaim: undefined,
            prompt: undefined,
            acrValues: [],
            maxAge: undefined,
            requiredAcrValues: [],
          }),
    }));
  };

  // Secret-redacted configuration bundle export/import (#9568).
  const onExportBundle = async (): Promise<void> => {
    setBundleBusy(true);
    setBundleError(null);
    try {
      await downloadSsoIdpConfigBundle();
      setNotice(message(ADMIN_MSG.SSO_BUNDLE_EXPORTED));
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (isSsoIdpForbiddenError(err)) {
        setForbidden(true);
      } else {
        setBundleError(formatApiError(err, message(ADMIN_MSG.SSO_BUNDLE_FAILED)));
      }
    } finally {
      setBundleBusy(false);
    }
  };

  const onBundleFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ): Promise<void> => {
    const file = e.target.files?.[0];
    if (!file) {
      return;
    }
    try {
      const content = await file.text();
      setBundleText(content);
      setBundlePreview(null);
      setBundleError(null);
    } catch {
      setBundleError(message(ADMIN_MSG.SSO_BUNDLE_INVALID_JSON));
    }
  };

  const runBundleImport = async (
    dryRun: boolean,
    textOverride?: string,
  ): Promise<void> => {
    setBundleError(null);
    const sourceText = textOverride ?? bundleText;
    if (!dryRun && promoteBusy) {
      return;
    }
    const parsed = parseSsoIdpConfigBundleText(sourceText);
    if (!parsed) {
      setBundleError(message(ADMIN_MSG.SSO_BUNDLE_INVALID_JSON));
      return;
    }
    if (dryRun) {
      setBundleBusy(true);
    } else {
      setBundleApplying(true);
    }
    try {
      const result = await importSsoIdpConfigBundle(parsed, dryRun);
      setBundlePreview(result);
      if (!dryRun) {
        setNotice(message(ADMIN_MSG.SSO_BUNDLE_APPLIED));
        await load();
      }
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      // Step-up pause (#9777): only the apply path is gated server-side (dry-run preview is
      // read-only). Snapshot the bundle text at pause time so the retry applies exactly the
      // previewed bundle even if the textarea changed meanwhile.
      if (!dryRun && isStepUpRequiredError(err)) {
        setStepUpAction({ kind: "bundleImport", bundleText: sourceText });
        return;
      }
      if (isSsoIdpForbiddenError(err)) {
        setForbidden(true);
      } else {
        setBundleError(formatApiError(err, message(ADMIN_MSG.SSO_BUNDLE_FAILED)));
      }
    } finally {
      if (dryRun) {
        setBundleBusy(false);
      } else {
        setBundleApplying(false);
      }
    }
  };

  const bundleRowActionLabel = (action: string | undefined): string => {
    if (action === "CREATE") {
      return message(ADMIN_MSG.SSO_BUNDLE_ACTION_CREATE);
    }
    if (action === "UPDATE") {
      return message(ADMIN_MSG.SSO_BUNDLE_ACTION_UPDATE);
    }
    if (action === "ERROR") {
      return message(ADMIN_MSG.SSO_BUNDLE_ACTION_ERROR);
    }
    return action ?? "";
  };

  const text = (value: string | undefined): string => value ?? "";
  const hasDiscoveryEndpoints = Boolean(
    cleanOptional(form.authorizationEndpoint) ||
      cleanOptional(form.tokenEndpoint) ||
      cleanOptional(form.jwksUri),
  );

  if (forbidden) {
    return (
      <section data-testid="perc-sso-idp-section" aria-label={message(ADMIN_MSG.SSO_TITLE)}>
        <p role="alert" data-testid="sso-idp-forbidden">
          {message(ADMIN_MSG.SSO_FORBIDDEN)}
        </p>
      </section>
    );
  }

  return (
    <section data-testid="perc-sso-idp-section" aria-label={message(ADMIN_MSG.SSO_TITLE)}>
      <h2>{message(ADMIN_MSG.SSO_TITLE)}</h2>
      <p>{message(ADMIN_MSG.SSO_DESCRIPTION)}</p>

      {notice && (
        <p role="status" data-testid="sso-idp-notice">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" data-testid="sso-idp-error">
          {error}
        </p>
      )}
      {stepUpAction && (
        <InlineStepUpPrompt
          testIdPrefix="sso-idp-stepup"
          passkeyAvailable={stepUpPasskeyAvailable}
          onVerified={() => void onStepUpVerified()}
          onCancel={() => setStepUpAction(null)}
        />
      )}
      {promoteTarget && (
        <div
          ref={promoteDialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="sso-idp-promote-dialog-title"
          data-testid="sso-idp-promote-dialog"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15,23,42,0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 40,
          }}
        >
          <div
            style={{
              background: "#fff",
              color: "#0f172a",
              minWidth: 320,
              maxWidth: 560,
              maxHeight: "90vh",
              overflowY: "auto",
              padding: 16,
              borderRadius: 8,
              boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
            }}
          >
            <h3
              id="sso-idp-promote-dialog-title"
              data-testid="sso-idp-promote-dialog-title"
              style={{ fontSize: 16, margin: "0 0 12px" }}
            >
              {message(ADMIN_MSG.SSO_PROMOTE_CONFIRM_TITLE)}
            </h3>
            <p
              data-testid="sso-idp-promote-dialog-body"
              style={{ margin: "0 0 12px", fontSize: 14 }}
            >
              {promoteTarget.keypair === "signing"
                ? message(ADMIN_MSG.SSO_PROMOTE_SIGNING_CONFIRM)
                : message(ADMIN_MSG.SSO_PROMOTE_ENCRYPTION_CONFIRM)}
            </p>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button
                type="button"
                ref={promoteCancelRef}
                data-testid="sso-idp-promote-cancel"
                disabled={promoteBusy}
                onClick={() => setPromoteTarget(null)}
              >
                {message(ADMIN_MSG.CANCEL)}
              </button>{" "}
              <button
                type="button"
                data-testid="sso-idp-promote-confirm"
                disabled={promoteBusy || saving}
                onClick={() => void onPromoteKeypair()}
              >
                {message(ADMIN_MSG.SSO_PROMOTE_CONFIRM)}
              </button>
            </div>
          </div>
        </div>
      )}

      <button type="button" data-testid="sso-idp-add" onClick={openCreate}>
        {message(ADMIN_MSG.SSO_ADD)}
      </button>{" "}
      <button
        type="button"
        data-testid="sso-idp-bundle-export"
        disabled={bundleBusy}
        onClick={() => void onExportBundle()}
      >
        {message(ADMIN_MSG.SSO_BUNDLE_EXPORT)}
      </button>{" "}
      <button
        type="button"
        data-testid="sso-idp-bundle-toggle"
        aria-expanded={bundlePanelOpen}
        onClick={() => {
          setBundlePanelOpen((open) => !open);
          setBundleError(null);
        }}
      >
        {message(ADMIN_MSG.SSO_BUNDLE_IMPORT)}
      </button>

      {bundlePanelOpen && (
        <div data-testid="sso-idp-bundle-panel">
          <h3>{message(ADMIN_MSG.SSO_BUNDLE_TITLE)}</h3>
          <p data-testid="sso-idp-bundle-hint">{message(ADMIN_MSG.SSO_BUNDLE_HINT)}</p>
          <label htmlFor="perc-sso-idp-bundle-file">
            {message(ADMIN_MSG.SSO_BUNDLE_FILE_LABEL)}
          </label>
          <input
            id="perc-sso-idp-bundle-file"
            data-testid="sso-idp-bundle-file"
            type="file"
            accept=".json,application/json"
            disabled={bundleBusy || bundleApplying}
            onChange={(e) => void onBundleFileChange(e)}
          />
          <div>
            <button
              type="button"
              data-testid="sso-idp-bundle-preview"
              disabled={
                bundleBusy || bundleApplying || promoteBusy || bundleText.trim() === ""
              }
              onClick={() => void runBundleImport(true)}
            >
              {message(ADMIN_MSG.SSO_BUNDLE_PREVIEW)}
            </button>{" "}
            {bundlePreview &&
              bundlePreview.dryRun &&
              (bundlePreview.errorCount ?? 0) === 0 &&
              (bundlePreview.createdCount ?? 0) + (bundlePreview.updatedCount ?? 0) > 0 && (
                <button
                  type="button"
                  data-testid="sso-idp-bundle-apply"
                  disabled={bundleBusy || bundleApplying || promoteBusy}
                  onClick={() => void runBundleImport(false)}
                >
                  {message(ADMIN_MSG.SSO_BUNDLE_APPLY)}
                </button>
              )}
          </div>
          {bundleError && (
            <p role="alert" data-testid="sso-idp-bundle-error">
              {bundleError}
            </p>
          )}
          {bundlePreview && (
            <div data-testid="sso-idp-bundle-result">
              <p data-testid="sso-idp-bundle-summary">
                {bundlePreview.dryRun
                  ? message(ADMIN_MSG.SSO_BUNDLE_PREVIEWED)
                  : message(ADMIN_MSG.SSO_BUNDLE_APPLIED)}
              </p>
              <ul data-testid="sso-idp-bundle-rows">
                {(bundlePreview.rows ?? []).map((row, i) => (
                  <li key={`${row.id ?? "row"}-${i}`} data-testid={`sso-idp-bundle-row-${i}`}>
                    {bundleRowActionLabel(row.action)} {row.id ?? ""}
                    {row.secretPreserved
                      ? ` (${message(ADMIN_MSG.SSO_BUNDLE_SECRET_PRESERVED)})`
                      : ""}
                    {row.error ? `: ${row.error}` : ""}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {loading ? (
        <p data-testid="sso-idp-loading">{message(ADMIN_MSG.LOADING)}</p>
      ) : configs.length === 0 ? (
        <p data-testid="sso-idp-empty">{message(ADMIN_MSG.SSO_EMPTY)}</p>
      ) : (
        <SimpleCatalogTable
          tableTestId="sso-idp-list"
          rowTestId="sso-idp-row"
          columns={[
            message(ADMIN_MSG.SSO_COL_NAME),
            message(ADMIN_MSG.SSO_COL_TYPE),
            message(ADMIN_MSG.SSO_COL_POLICY),
            message(ADMIN_MSG.SSO_COL_ENABLED),
            message(ADMIN_MSG.SSO_SESSIONS_COL),
            message(ADMIN_MSG.SSO_COL_SECRET),
            { label: "", ariaLabel: message(ADMIN_MSG.SSO_MAPPING_REMOVE) },
          ]}
          rows={configs.map(
            (config): SimpleCatalogRow => ({
              key: config.id,
              testId: `sso-idp-row-${config.id}`,
              cells: [
                config.displayName || config.id,
                config.type,
                config.policy === "SSO_ONLY"
                  ? message(ADMIN_MSG.SSO_POLICY_SSO_ONLY)
                  : message(ADMIN_MSG.SSO_POLICY_HYBRID),
                config.enabled
                  ? message(ADMIN_MSG.SSO_ENABLED_YES)
                  : message(ADMIN_MSG.SSO_ENABLED_NO),
                {
                  content: (
                    <span data-testid={`sso-idp-sessions-count-${config.id}`}>
                      {typeof sessionCounts[config.id] === "number"
                        ? message(ADMIN_MSG.SSO_SESSIONS_COUNT).replace(
                            "{0}",
                            String(sessionCounts[config.id]),
                          )
                        : "—"}
                    </span>
                  ),
                },
                config.type === "OIDC"
                  ? config.clientSecretConfigured
                    ? message(ADMIN_MSG.SSO_SECRET_CONFIGURED)
                    : message(ADMIN_MSG.SSO_SECRET_MISSING)
                  : config.signingPrivateKeyConfigured
                    ? message(ADMIN_MSG.SSO_SECRET_CONFIGURED)
                    : message(ADMIN_MSG.SSO_SECRET_MISSING),
                {
                  content: (
                    <>
                  <button
                    type="button"
                    data-testid={`sso-idp-edit-${config.id}`}
                    disabled={
                      (discoveryBusy && discoveryProviderId === config.id) ||
                      promotingId === config.id
                    }
                    onClick={() => openEdit(config)}
                  >
                    {message(ADMIN_MSG.SSO_EDIT)}
                  </button>{" "}
                  <button
                    type="button"
                    data-testid={`sso-idp-test-${config.id}`}
                    disabled={testingId === config.id}
                    onClick={() => void onTest(config.id)}
                  >
                    {message(ADMIN_MSG.SSO_TEST)}
                  </button>{" "}
                  <button
                    type="button"
                    data-testid={`sso-idp-test-live-${config.id}`}
                    disabled={liveTestingId === config.id}
                    onClick={() => void onTestLive(config.id)}
                  >
                    {message(ADMIN_MSG.SSO_TEST_LIVE)}
                  </button>{" "}
                  {config.type === "OIDC" && (
                    <>
                      <button
                        type="button"
                        data-testid={`sso-idp-jwks-${config.id}`}
                        onClick={() => void openJwks(config.id)}
                      >
                        {message(ADMIN_MSG.SSO_JWKS_ACTION)}
                      </button>{" "}
                    </>
                  )}
                  {config.type === "SAML" && (
                    <>
                      <a
                        data-testid={`sso-idp-metadata-${config.id}`}
                        href={ssoSamlSpMetadataPath(config.id)}
                      >
                        {message(ADMIN_MSG.SSO_METADATA_DOWNLOAD)}
                      </a>{" "}
                    </>
                  )}
                  {pendingRevokeSessionsId === config.id ? (
                    <>
                      <span data-testid={`sso-idp-sessions-prompt-${config.id}`}>
                        {message(ADMIN_MSG.SSO_SESSIONS_CONFIRM_PROMPT)
                          .replace("{0}", String(sessionCounts[config.id] ?? 0))
                          .replace("{1}", config.id)}
                      </span>{" "}
                      <button
                        type="button"
                        data-testid={`sso-idp-sessions-confirm-${config.id}`}
                        disabled={revokingSessionsId === config.id}
                        onClick={() => void onRevokeProviderSessions(config.id)}
                      >
                        {message(ADMIN_MSG.SSO_SESSIONS_CONFIRM)}
                      </button>{" "}
                      <button
                        type="button"
                        data-testid={`sso-idp-sessions-cancel-${config.id}`}
                        disabled={revokingSessionsId === config.id}
                        onClick={() => setPendingRevokeSessionsId(null)}
                      >
                        {message(ADMIN_MSG.CANCEL)}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      data-testid={`sso-idp-sessions-revoke-${config.id}`}
                      disabled={revokingSessionsId === config.id}
                      onClick={() => setPendingRevokeSessionsId(config.id)}
                    >
                      {message(ADMIN_MSG.SSO_SESSIONS_SIGN_OUT_ALL)}
                    </button>
                  )}{" "}
                  {pendingDeleteId === config.id ? (
                    <>
                      <span data-testid={`sso-idp-delete-prompt-${config.id}`}>
                        {message(ADMIN_MSG.SSO_DELETE_PROMPT).replace("{0}", config.id)}
                      </span>{" "}
                      <button
                        type="button"
                        data-testid={`sso-idp-delete-confirm-${config.id}`}
                        onClick={() => void onDelete(config.id)}
                      >
                        {message(ADMIN_MSG.SSO_CONFIRM_DELETE)}
                      </button>{" "}
                      <button
                        type="button"
                        data-testid={`sso-idp-delete-cancel-${config.id}`}
                        onClick={() => setPendingDeleteId(null)}
                      >
                        {message(ADMIN_MSG.CANCEL)}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      data-testid={`sso-idp-delete-${config.id}`}
                      onClick={() => setPendingDeleteId(config.id)}
                    >
                      {message(ADMIN_MSG.SSO_DELETE)}
                    </button>
                  )}
                    </>
                  ),
                },
              ],
            }),
          )}
        />
      )}

      {testResult && (
        <div role="status" data-testid="sso-idp-test-result">
          <h3>
            {testResult.live
              ? message(ADMIN_MSG.SSO_TEST_LIVE_TITLE)
              : message(ADMIN_MSG.SSO_TEST_TITLE)}
          </h3>
          {testResult.valid ? (
            <p>{message(ADMIN_MSG.SSO_TEST_VALID)}</p>
          ) : (
            <p>{message(ADMIN_MSG.SSO_TEST_INVALID)}</p>
          )}
          <ul>
            {(testResult.messages ?? []).map((msg, i) => (
              <li key={i}>{msg}</li>
            ))}
          </ul>
        </div>
      )}

      {jwksProviderId && (
        <div role="status" data-testid="sso-idp-jwks-panel">
          <h3>
            {message(ADMIN_MSG.SSO_JWKS_ACTION)}: {jwksProviderId}
          </h3>
          <label htmlFor="sso-idp-backchannel-url">
            {message(ADMIN_MSG.SSO_JWKS_BACKCHANNEL_LABEL)}
          </label>
          <input
            id="sso-idp-backchannel-url"
            data-testid="sso-idp-backchannel-url"
            readOnly
            value={ssoOidcBackChannelLogoutUrl(jwksProviderId)}
          />
          <button
            type="button"
            data-testid="sso-idp-backchannel-copy"
            onClick={() =>
              void onCopyBackChannel(ssoOidcBackChannelLogoutUrl(jwksProviderId))
            }
          >
            {backChannelCopied
              ? message(ADMIN_MSG.SSO_JWKS_COPIED)
              : message(ADMIN_MSG.SSO_JWKS_COPY)}
          </button>
          <label htmlFor="sso-idp-frontchannel-url">
            {message(ADMIN_MSG.SSO_JWKS_FRONTCHANNEL_LABEL)}
          </label>
          <input
            id="sso-idp-frontchannel-url"
            data-testid="sso-idp-frontchannel-url"
            readOnly
            value={ssoOidcFrontChannelLogoutUrl(jwksProviderId)}
          />
          <button
            type="button"
            data-testid="sso-idp-frontchannel-copy"
            onClick={() =>
              void onCopyFrontChannel(ssoOidcFrontChannelLogoutUrl(jwksProviderId))
            }
          >
            {frontChannelCopied
              ? message(ADMIN_MSG.SSO_JWKS_COPIED)
              : message(ADMIN_MSG.SSO_JWKS_COPY)}
          </button>

          {jwksError && (
            <p role="alert" data-testid="sso-idp-jwks-error">
              {jwksError}
            </p>
          )}
          {jwksLoading ? (
            <p data-testid="sso-idp-jwks-loading">{message(ADMIN_MSG.LOADING)}</p>
          ) : (
            jwks && (
              <div data-testid="sso-idp-jwks-details">
                <p data-testid="sso-idp-jwks-kids-label">
                  {message(ADMIN_MSG.SSO_JWKS_KIDS_LABEL)}
                </p>
                {jwks.keyIds && jwks.keyIds.length > 0 ? (
                  <ul data-testid="sso-idp-jwks-kids">
                    {jwks.keyIds.map((kid) => (
                      <li key={kid}>{kid}</li>
                    ))}
                  </ul>
                ) : (
                  <p data-testid="sso-idp-jwks-no-kids">
                    {message(ADMIN_MSG.SSO_JWKS_NO_KIDS)}
                  </p>
                )}
                {!jwks.cached && (
                  <p data-testid="sso-idp-jwks-not-fetched">
                    {message(ADMIN_MSG.SSO_JWKS_NOT_FETCHED)}
                  </p>
                )}
                <p data-testid="sso-idp-jwks-last-fetch">
                  {message(ADMIN_MSG.SSO_JWKS_LAST_FETCH)}:{" "}
                  {jwks.lastFetchAt ?? "\u2014"}
                </p>
                <p data-testid="sso-idp-jwks-next-refresh">
                  {message(ADMIN_MSG.SSO_JWKS_NEXT_REFRESH)}:{" "}
                  {jwks.nextRefreshAt ?? "\u2014"}
                </p>
                {jwks.lastError && (
                  <p data-testid="sso-idp-jwks-last-error">
                    {message(ADMIN_MSG.SSO_JWKS_LAST_ERROR)}: {jwks.lastError}
                  </p>
                )}
                {jwks.lastSignatureError && (
                  <p data-testid="sso-idp-jwks-last-signature-error">
                    {message(ADMIN_MSG.SSO_JWKS_LAST_SIGNATURE_ERROR)}:{" "}
                    {jwks.lastSignatureError}
                  </p>
                )}
                {(jwks.messages ?? []).length > 0 && (
                  <ul data-testid="sso-idp-jwks-messages">
                    {(jwks.messages ?? []).map((msg, i) => (
                      <li key={i}>{msg}</li>
                    ))}
                  </ul>
                )}
              </div>
            )
          )}
          <button
            type="button"
            data-testid="sso-idp-jwks-refresh"
            disabled={jwksRefreshing}
            onClick={() => void onRefreshJwks(jwksProviderId)}
          >
            {message(ADMIN_MSG.SSO_JWKS_REFRESH)}
          </button>
        </div>
      )}

      {formOpen && (
        <form data-testid="sso-idp-form" onSubmit={(e) => void onSave(e)}>
          <h3>{editingId ? message(ADMIN_MSG.SSO_EDIT) : message(ADMIN_MSG.SSO_ADD)}</h3>
          {formErrors.length > 0 && (
            <ul role="alert" data-testid="sso-idp-form-errors">
              {formErrors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          )}

          <label htmlFor="sso-idp-id">{message(ADMIN_MSG.SSO_FORM_ID)}</label>
          <input
            id="sso-idp-id"
            data-testid="sso-idp-id"
            value={form.id}
            disabled={editingId != null}
            onChange={(e) => setForm({ ...form, id: e.target.value })}
          />

          <label htmlFor="sso-idp-display-name">{message(ADMIN_MSG.SSO_FORM_DISPLAY_NAME)}</label>
          <input
            id="sso-idp-display-name"
            data-testid="sso-idp-display-name"
            value={text(form.displayName)}
            onChange={(e) => setForm({ ...form, displayName: e.target.value })}
          />

          <label htmlFor="sso-idp-display-order">
            {message(ADMIN_MSG.SSO_FORM_DISPLAY_ORDER)}
          </label>
          <input
            id="sso-idp-display-order"
            data-testid="sso-idp-display-order"
            value={displayOrderText}
            onChange={(e) => setDisplayOrderText(e.target.value)}
          />
          <p data-testid="sso-idp-display-order-help">
            {message(ADMIN_MSG.SSO_DISPLAY_ORDER_HELP)}
          </p>

          <label htmlFor="sso-idp-type">{message(ADMIN_MSG.SSO_FORM_TYPE)}</label>
          <select
            id="sso-idp-type"
            data-testid="sso-idp-type"
            value={form.type}
            disabled={editingId != null}
            onChange={(e) => updateType(e.target.value as SsoProviderType)}
          >
            <option value="OIDC">OIDC</option>
            <option value="SAML">SAML</option>
          </select>

          <label htmlFor="sso-idp-policy">{message(ADMIN_MSG.SSO_FORM_POLICY)}</label>
          <select
            id="sso-idp-policy"
            data-testid="sso-idp-policy"
            value={form.policy ?? "HYBRID"}
            onChange={(e) =>
              setForm({
                ...form,
                policy: e.target.value === "SSO_ONLY" ? "SSO_ONLY" : "HYBRID",
              })
            }
          >
            <option value="HYBRID">{message(ADMIN_MSG.SSO_POLICY_HYBRID)}</option>
            <option value="SSO_ONLY">{message(ADMIN_MSG.SSO_POLICY_SSO_ONLY)}</option>
          </select>

          <label htmlFor="sso-idp-role-sync-mode">
            {message(ADMIN_MSG.SSO_FORM_ROLE_SYNC_MODE)}
          </label>
          <select
            id="sso-idp-role-sync-mode"
            data-testid="sso-idp-role-sync-mode"
            value={form.roleSyncMode ?? "ADDITIVE"}
            onChange={(e) =>
              setForm({
                ...form,
                roleSyncMode:
                  e.target.value === "AUTHORITATIVE"
                    ? ("AUTHORITATIVE" satisfies SsoRoleSyncMode)
                    : ("ADDITIVE" satisfies SsoRoleSyncMode),
              })
            }
          >
            <option value="ADDITIVE">{message(ADMIN_MSG.SSO_ROLE_SYNC_ADDITIVE)}</option>
            <option value="AUTHORITATIVE">
              {message(ADMIN_MSG.SSO_ROLE_SYNC_AUTHORITATIVE)}
            </option>
          </select>
          <p data-testid="sso-idp-role-sync-help">{message(ADMIN_MSG.SSO_ROLE_SYNC_HELP)}</p>

          <label>
            <input
              type="checkbox"
              data-testid="sso-idp-enabled"
              checked={Boolean(form.enabled)}
              onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
            />{" "}
            {message(ADMIN_MSG.SSO_FORM_ENABLED)}
          </label>
          <label>
            <input
              type="checkbox"
              data-testid="sso-idp-break-glass"
              checked={form.breakGlassLocalAdminEnabled !== false}
              onChange={(e) =>
                setForm({ ...form, breakGlassLocalAdminEnabled: e.target.checked })
              }
            />{" "}
            {message(ADMIN_MSG.SSO_FORM_BREAK_GLASS)}
          </label>
          <label>
            <input
              type="checkbox"
              data-testid="sso-idp-jit"
              checked={Boolean(form.jitProvisioningEnabled)}
              onChange={(e) =>
                setForm({ ...form, jitProvisioningEnabled: e.target.checked })
              }
            />{" "}
            {message(ADMIN_MSG.SSO_FORM_JIT)}
          </label>

          {form.type === "OIDC" ? (
            <>
              <label htmlFor="sso-idp-issuer">{message(ADMIN_MSG.SSO_FORM_ISSUER)}</label>
              <input
                id="sso-idp-issuer"
                data-testid="sso-idp-issuer"
                value={text(form.issuer)}
                onChange={(e) => setForm({ ...form, issuer: e.target.value })}
              />
              {editingId != null && (
                <>
                  <p data-testid="sso-idp-discovery-hint">
                    {message(ADMIN_MSG.SSO_DISCOVERY_HINT)}
                  </p>
                  <button
                    type="button"
                    data-testid="sso-idp-discovery-refresh"
                    disabled={
                      discoveryBusy ||
                      saving ||
                      promoteBusy ||
                      (stepUpAction?.kind === "promote" &&
                        stepUpAction.id === editingId) ||
                      !cleanOptional(form.issuer)
                    }
                    onClick={() => void onRefreshDiscovery()}
                  >
                    {discoveryBusy
                      ? message(ADMIN_MSG.SSO_DISCOVERY_BUSY)
                      : hasDiscoveryEndpoints
                        ? message(ADMIN_MSG.SSO_DISCOVERY_REFRESH)
                        : message(ADMIN_MSG.SSO_DISCOVERY_FETCH)}
                  </button>
                  {discoveryError && (
                    <p role="alert" data-testid="sso-idp-discovery-error">
                      {discoveryError}
                    </p>
                  )}
                  {discoveryResult && (
                    <div role="status" data-testid="sso-idp-discovery-result">
                      <p data-testid="sso-idp-discovery-status">
                        {discoveryResult.changed
                          ? message(ADMIN_MSG.SSO_DISCOVERY_UPDATED, [
                              discoveryResult.changes?.length ?? 0,
                            ])
                          : message(ADMIN_MSG.SSO_DISCOVERY_NO_CHANGES)}
                      </p>
                      {(discoveryResult.changes ?? []).length > 0 && (
                        <ul data-testid="sso-idp-discovery-changes">
                          {(discoveryResult.changes ?? []).map((change) => (
                            <li
                              key={change.field}
                              data-testid={`sso-idp-discovery-change-${change.field}`}
                            >
                              {message(ADMIN_MSG.SSO_DISCOVERY_CHANGE_LINE, [
                                change.field,
                                change.previousValue ?? "-",
                                change.newValue ?? "-",
                              ])}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </>
              )}
              <label htmlFor="sso-idp-client-id">{message(ADMIN_MSG.SSO_FORM_CLIENT_ID)}</label>
              <input
                id="sso-idp-client-id"
                data-testid="sso-idp-client-id"
                value={text(form.clientId)}
                onChange={(e) => setForm({ ...form, clientId: e.target.value })}
              />
              <label htmlFor="sso-idp-client-secret">
                {message(ADMIN_MSG.SSO_FORM_CLIENT_SECRET)}
              </label>
              <input
                id="sso-idp-client-secret"
                type="password"
                autoComplete="new-password"
                data-testid="sso-idp-client-secret"
                value={text(form.clientSecret)}
                onChange={(e) => setForm({ ...form, clientSecret: e.target.value })}
              />
              {editingId != null && form.clientSecretConfigured && (
                <p data-testid="sso-idp-client-secret-keep">
                  {message(ADMIN_MSG.SSO_FORM_CLIENT_SECRET_KEEP)}
                </p>
              )}
              <label htmlFor="sso-idp-token-auth-method">
                {message(ADMIN_MSG.SSO_FORM_TOKEN_AUTH_METHOD)}
              </label>
              <select
                id="sso-idp-token-auth-method"
                data-testid="sso-idp-token-auth-method"
                value={form.tokenEndpointAuthMethod ?? "auto"}
                onChange={(e) => {
                  authMethodDirtyRef.current = true;
                  const nextMethod = e.target.value as SsoTokenEndpointAuthMethod;
                  setForm({
                    ...form,
                    tokenEndpointAuthMethod: nextMethod,
                    // An operator-selected basic/post choice is an explicit override (#9332).
                    tokenEndpointAuthMethodExplicit: nextMethod !== "auto",
                  });
                }}
              >
                <option value="auto">{message(ADMIN_MSG.SSO_TOKEN_AUTH_AUTO)}</option>
                <option value="client_secret_basic">
                  {message(ADMIN_MSG.SSO_TOKEN_AUTH_BASIC)}
                </option>
                <option value="client_secret_post">
                  {message(ADMIN_MSG.SSO_TOKEN_AUTH_POST)}
                </option>
                <option value="private_key_jwt">
                  {message(ADMIN_MSG.SSO_TOKEN_AUTH_PRIVATE_KEY_JWT)}
                </option>
              </select>
              {form.tokenEndpointAuthMethod === "private_key_jwt" && (
                <>
                  <label htmlFor="sso-idp-signing-cert">
                    {message(ADMIN_MSG.SSO_FORM_SIGNING_CERT)}
                  </label>
                  <textarea
                    id="sso-idp-signing-cert"
                    data-testid="sso-idp-signing-cert"
                    disabled={Boolean(form.clearSigningKeypair)}
                    value={text(form.signingCertificate)}
                    onChange={(e) =>
                      setForm({ ...form, signingCertificate: e.target.value })
                    }
                  />
                  <label htmlFor="sso-idp-signing-key">
                    {message(ADMIN_MSG.SSO_FORM_SIGNING_KEY)}
                  </label>
                  <textarea
                    id="sso-idp-signing-key"
                    data-testid="sso-idp-signing-key"
                    autoComplete="off"
                    disabled={Boolean(form.clearSigningKeypair)}
                    value={text(form.signingPrivateKey)}
                    onChange={(e) =>
                      setForm({ ...form, signingPrivateKey: e.target.value })
                    }
                  />
                  {editingId != null &&
                    form.signingPrivateKeyConfigured &&
                    !form.clearSigningKeypair && (
                      <p data-testid="sso-idp-signing-key-keep">
                        {message(ADMIN_MSG.SSO_FORM_SIGNING_KEY_KEEP)}
                      </p>
                    )}
                {/* Staged secondary signing pair (#9659): the OIDC counterpart of the SAML
                    rollover fields below (same field/testid names — only one protocol branch
                    renders at a time). Shown with the primary pair under private_key_jwt; the
                    clear checkbox further down stays method-independent like the primary one. */}
                <p data-testid="sso-idp-oidc-rollover-help">
                  {message(ADMIN_MSG.SSO_FORM_OIDC_ROLLOVER_HELP)}
                </p>
                <label htmlFor="sso-idp-secondary-signing-cert">
                  {message(ADMIN_MSG.SSO_FORM_SECONDARY_SIGNING_CERT)}
                </label>
                <textarea
                  id="sso-idp-secondary-signing-cert"
                  data-testid="sso-idp-secondary-signing-cert"
                  disabled={Boolean(form.clearSecondarySigningKeypair)}
                  value={text(form.secondarySigningCertificate)}
                  onChange={(e) =>
                    setForm({ ...form, secondarySigningCertificate: e.target.value })
                  }
                />
                <label htmlFor="sso-idp-secondary-signing-key">
                  {message(ADMIN_MSG.SSO_FORM_SECONDARY_SIGNING_KEY)}
                </label>
                <textarea
                  id="sso-idp-secondary-signing-key"
                  data-testid="sso-idp-secondary-signing-key"
                  autoComplete="off"
                  disabled={Boolean(form.clearSecondarySigningKeypair)}
                  value={text(form.secondarySigningPrivateKey)}
                  onChange={(e) =>
                    setForm({ ...form, secondarySigningPrivateKey: e.target.value })
                  }
                />
                {editingId != null &&
                  form.secondarySigningPrivateKeyConfigured &&
                  !form.clearSecondarySigningKeypair && (
                    <p data-testid="sso-idp-secondary-signing-key-keep">
                      {message(ADMIN_MSG.SSO_FORM_SECONDARY_SIGNING_KEY_KEEP)}
                    </p>
                  )}
                </>
              )}
              {/* Clear control (#9485): rendered independently of the selected auth method
                  whenever a stored signing key exists. The server rejects a clear while
                  private_key_jwt remains selected, so the documented workflow — switch to a
                  client-secret method first, then tick clear (or tick, then switch) in the
                  same edit — must not hide the checkbox once the method changes. The
                  cert/key fields above stay private_key_jwt-only and disabled while ticked. */}
              {editingId != null && form.signingPrivateKeyConfigured && (
                <label>
                  <input
                    type="checkbox"
                    data-testid="sso-idp-signing-clear"
                    checked={Boolean(form.clearSigningKeypair)}
                    onChange={(e) => {
                      // Do NOT blank the fields here (#9485, #9272 pattern): unchecking
                      // must restore the administrator's cert/key exactly. The inputs are
                      // disabled while ticked and payload construction omits them.
                      setForm({ ...form, clearSigningKeypair: e.target.checked });
                    }}
                  />{" "}
                  {message(ADMIN_MSG.SSO_FORM_SIGNING_CLEAR)}
                </label>
              )}
              {/* Secondary signing clear (#9659): method-independent like the primary clear
                  above, whenever a stored secondary signing key exists (OIDC branch only; the
                  SAML branch renders its own clear control next to the SAML fields). */}
              {editingId != null &&
                form.type === "OIDC" &&
                form.secondarySigningPrivateKeyConfigured && (
                  <label>
                    <input
                      type="checkbox"
                      data-testid="sso-idp-secondary-signing-clear"
                      checked={Boolean(form.clearSecondarySigningKeypair)}
                      onChange={(e) => {
                        // Do NOT blank the fields here (#9659, primary-clear pattern):
                        // unchecking must restore the administrator's cert/key exactly.
                        setForm({
                          ...form,
                          clearSecondarySigningKeypair: e.target.checked,
                        });
                      }}
                    />{" "}
                    {message(ADMIN_MSG.SSO_FORM_SECONDARY_SIGNING_CLEAR)}
                  </label>
                )}
              {/* Promote the staged secondary signing pair to primary (#9799): acts on the
                  saved provider's staged pair; hidden while the pending clear tick is set. */}
              {editingId != null &&
                form.type === "OIDC" &&
                form.secondarySigningPrivateKeyConfigured &&
                !form.clearSecondarySigningKeypair && (
                  <button
                    type="button"
                    data-testid="sso-idp-promote-signing"
                    disabled={
                      promoteBusy ||
                      saving ||
                      metadataBusy ||
                      bundleApplying ||
                      stepUpAction != null ||
                      (discoveryBusy && discoveryProviderId === editingId)
                    }
                    onClick={() =>
                      setPromoteTarget({ id: editingId, keypair: "signing" })
                    }
                  >
                    {message(ADMIN_MSG.SSO_PROMOTE_TO_PRIMARY)}
                  </button>
                )}
              {/* SP publication artifacts (#9512): rendered independently of the selected auth
                  method (like the clear control above) whenever editing an OIDC provider with a
                  certificate in the form. Downloads/URL act on the saved provider's certificate;
                  the JWKS URL is the public no-sign-in endpoint IdPs fetch directly. */}
              {editingId != null &&
                form.type === "OIDC" &&
                Boolean(cleanOptional(form.signingCertificate)) &&
                !form.clearSigningKeypair && (
                  <>
                    <p data-testid="sso-idp-sp-publication-hint">
                      {message(ADMIN_MSG.SSO_SP_JWKS_ACTIONS_HINT)}
                    </p>
                    <label htmlFor="sso-idp-sp-jwks-url">
                      {message(ADMIN_MSG.SSO_SP_JWKS_URL_LABEL)}
                    </label>
                    <input
                      id="sso-idp-sp-jwks-url"
                      data-testid="sso-idp-sp-jwks-url"
                      readOnly
                      value={ssoOidcSpJwksUrl(editingId)}
                    />
                    <div>
                      <button
                        type="button"
                        data-testid="sso-idp-sp-jwks-copy"
                        onClick={() =>
                          void onCopySpJwksUrl(ssoOidcSpJwksUrl(editingId))
                        }
                      >
                        {spJwksCopied
                          ? message(ADMIN_MSG.SSO_JWKS_COPIED)
                          : message(ADMIN_MSG.SSO_JWKS_COPY)}
                      </button>{" "}
                      <button
                        type="button"
                        data-testid="sso-idp-sp-jwks-download"
                        onClick={() => void onDownloadSpArtifact("jwks")}
                      >
                        {message(ADMIN_MSG.SSO_SP_JWKS_DOWNLOAD)}
                      </button>{" "}
                      <button
                        type="button"
                        data-testid="sso-idp-sp-cert-download"
                        onClick={() => void onDownloadSpArtifact("pem")}
                      >
                        {message(ADMIN_MSG.SSO_SP_CERT_DOWNLOAD)}
                      </button>{" "}
                      {/* Staged secondary PEM download (#9659): shown whenever the form carries
                          a secondary certificate that is not being cleared; the download itself
                          acts on the saved provider's secondary certificate. */}
                      {Boolean(cleanOptional(form.secondarySigningCertificate)) &&
                        !form.clearSecondarySigningKeypair && (
                          <button
                            type="button"
                            data-testid="sso-idp-secondary-sp-cert-download"
                            onClick={() => void onDownloadSpArtifact("secondary-pem")}
                          >
                            {message(ADMIN_MSG.SSO_SP_SECONDARY_CERT_DOWNLOAD)}
                          </button>
                        )}
                    </div>
                  </>
                )}
              <label htmlFor="sso-idp-scopes">{message(ADMIN_MSG.SSO_FORM_SCOPES)}</label>
              <input
                id="sso-idp-scopes"
                data-testid="sso-idp-scopes"
                value={scopesText}
                onChange={(e) => setScopesText(e.target.value)}
              />
              <label htmlFor="sso-idp-username-claim">
                {message(ADMIN_MSG.SSO_FORM_USERNAME_CLAIM)}
              </label>
              <input
                id="sso-idp-username-claim"
                data-testid="sso-idp-username-claim"
                placeholder="preferred_username"
                value={text(form.usernameClaim)}
                onChange={(e) => setForm({ ...form, usernameClaim: e.target.value })}
              />
              <label htmlFor="sso-idp-email-claim">
                {message(ADMIN_MSG.SSO_FORM_EMAIL_CLAIM)}
              </label>
              <input
                id="sso-idp-email-claim"
                data-testid="sso-idp-email-claim"
                placeholder="email"
                value={text(form.emailClaim)}
                onChange={(e) => setForm({ ...form, emailClaim: e.target.value })}
              />
              <label htmlFor="sso-idp-groups-claim">
                {message(ADMIN_MSG.SSO_FORM_GROUPS_CLAIM)}
              </label>
              <input
                id="sso-idp-groups-claim"
                data-testid="sso-idp-groups-claim"
                placeholder="groups"
                value={text(form.groupsClaim)}
                onChange={(e) => setForm({ ...form, groupsClaim: e.target.value })}
              />
              <label htmlFor="sso-idp-prompt">{message(ADMIN_MSG.SSO_FORM_OIDC_PROMPT)}</label>
              <input
                id="sso-idp-prompt"
                data-testid="sso-idp-prompt"
                placeholder="login"
                value={text(form.prompt)}
                onChange={(e) => setForm({ ...form, prompt: e.target.value })}
              />
              <label htmlFor="sso-idp-acr-values">
                {message(ADMIN_MSG.SSO_FORM_ACR_VALUES)}
              </label>
              <input
                id="sso-idp-acr-values"
                data-testid="sso-idp-acr-values"
                placeholder="phr"
                value={acrValuesText}
                onChange={(e) => setAcrValuesText(e.target.value)}
              />
              <label htmlFor="sso-idp-required-acr">
                {message(ADMIN_MSG.SSO_FORM_REQUIRED_ACR)}
              </label>
              <input
                id="sso-idp-required-acr"
                data-testid="sso-idp-required-acr"
                placeholder="phr"
                value={requiredAcrValuesText}
                onChange={(e) => setRequiredAcrValuesText(e.target.value)}
              />
              <label htmlFor="sso-idp-max-age">{message(ADMIN_MSG.SSO_FORM_MAX_AGE)}</label>
              <input
                id="sso-idp-max-age"
                data-testid="sso-idp-max-age"
                inputMode="numeric"
                placeholder="300"
                value={maxAgeText}
                onChange={(e) => setMaxAgeText(e.target.value)}
              />
            </>
          ) : (
            <>
              <label htmlFor="sso-idp-entity-id">{message(ADMIN_MSG.SSO_FORM_ENTITY_ID)}</label>
              <input
                id="sso-idp-entity-id"
                data-testid="sso-idp-entity-id"
                value={text(form.entityId)}
                onChange={(e) => setForm({ ...form, entityId: e.target.value })}
              />
              <label htmlFor="sso-idp-sso-url">{message(ADMIN_MSG.SSO_FORM_SSO_URL)}</label>
              <input
                id="sso-idp-sso-url"
                data-testid="sso-idp-sso-url"
                value={text(form.ssoServiceUrl)}
                onChange={(e) => setForm({ ...form, ssoServiceUrl: e.target.value })}
              />
              {/* Manual binding selection (#9485): option labels are the SAML binding names
                  themselves (technical identifiers, like the NameID URNs below); an unset
                  stored binding displays as redirect, matching the server-side default. */}
              <label htmlFor="sso-idp-sso-binding">
                {message(ADMIN_MSG.SSO_FORM_SSO_BINDING)}
              </label>
              <select
                id="sso-idp-sso-binding"
                data-testid="sso-idp-sso-binding"
                value={form.ssoServiceBinding ?? "redirect"}
                onChange={(e) =>
                  setForm({
                    ...form,
                    ssoServiceBinding: e.target.value as SsoSamlBinding,
                  })
                }
              >
                <option value="redirect">HTTP-Redirect</option>
                <option value="post">HTTP-POST</option>
              </select>
              <label htmlFor="sso-idp-slo-url">{message(ADMIN_MSG.SSO_FORM_SLO_URL)}</label>
              <input
                id="sso-idp-slo-url"
                data-testid="sso-idp-slo-url"
                value={text(form.sloServiceUrl)}
                onChange={(e) => setForm({ ...form, sloServiceUrl: e.target.value })}
              />
              <label htmlFor="sso-idp-slo-binding">
                {message(ADMIN_MSG.SSO_FORM_SLO_BINDING)}
              </label>
              <select
                id="sso-idp-slo-binding"
                data-testid="sso-idp-slo-binding"
                value={form.sloServiceBinding ?? "redirect"}
                onChange={(e) =>
                  setForm({
                    ...form,
                    sloServiceBinding: e.target.value as SsoSamlBinding,
                  })
                }
              >
                <option value="redirect">HTTP-Redirect</option>
                <option value="post">HTTP-POST</option>
              </select>
              <label htmlFor="sso-idp-idp-cert">{message(ADMIN_MSG.SSO_FORM_IDP_CERT)}</label>
              <textarea
                id="sso-idp-idp-cert"
                data-testid="sso-idp-idp-cert"
                value={text(form.idpCertificate)}
                onChange={(e) => setForm({ ...form, idpCertificate: e.target.value })}
              />
              <label htmlFor="sso-idp-signing-cert">
                {message(ADMIN_MSG.SSO_FORM_SIGNING_CERT)}
              </label>
              <textarea
                id="sso-idp-signing-cert"
                data-testid="sso-idp-signing-cert"
                disabled={Boolean(form.clearSigningKeypair)}
                value={text(form.signingCertificate)}
                onChange={(e) => setForm({ ...form, signingCertificate: e.target.value })}
              />
              <label htmlFor="sso-idp-signing-key">
                {message(ADMIN_MSG.SSO_FORM_SIGNING_KEY)}
              </label>
              <textarea
                id="sso-idp-signing-key"
                data-testid="sso-idp-signing-key"
                autoComplete="off"
                disabled={Boolean(form.clearSigningKeypair)}
                value={text(form.signingPrivateKey)}
                onChange={(e) => setForm({ ...form, signingPrivateKey: e.target.value })}
              />
              {editingId != null &&
                form.signingPrivateKeyConfigured &&
                !form.clearSigningKeypair && (
                  <p data-testid="sso-idp-signing-key-keep">
                    {message(ADMIN_MSG.SSO_FORM_SIGNING_KEY_KEEP)}
                  </p>
                )}
              {editingId != null && form.signingPrivateKeyConfigured && (
                <label>
                  <input
                    type="checkbox"
                    data-testid="sso-idp-signing-clear"
                    checked={Boolean(form.clearSigningKeypair)}
                    onChange={(e) => {
                      // Do NOT blank the fields here (#9485, #9272 pattern): unchecking must
                      // restore the administrator's cert/key exactly. The inputs are disabled
                      // while ticked and payload construction omits them.
                      setForm({ ...form, clearSigningKeypair: e.target.checked });
                    }}
                  />{" "}
                  {message(ADMIN_MSG.SSO_FORM_SIGNING_CLEAR)}
                </label>
              )}
              <label htmlFor="sso-idp-encryption-cert">
                {message(ADMIN_MSG.SSO_FORM_ENCRYPTION_CERT)}
              </label>
              <textarea
                id="sso-idp-encryption-cert"
                data-testid="sso-idp-encryption-cert"
                disabled={Boolean(form.clearEncryptionKeypair)}
                value={text(form.encryptionCertificate)}
                onChange={(e) =>
                  setForm({ ...form, encryptionCertificate: e.target.value })
                }
              />
              <label htmlFor="sso-idp-encryption-key">
                {message(ADMIN_MSG.SSO_FORM_ENCRYPTION_KEY)}
              </label>
              <textarea
                id="sso-idp-encryption-key"
                data-testid="sso-idp-encryption-key"
                autoComplete="off"
                disabled={Boolean(form.clearEncryptionKeypair)}
                value={text(form.encryptionPrivateKey)}
                onChange={(e) =>
                  setForm({ ...form, encryptionPrivateKey: e.target.value })
                }
              />
              {editingId != null &&
                form.encryptionPrivateKeyConfigured &&
                !form.clearEncryptionKeypair && (
                  <p data-testid="sso-idp-encryption-key-keep">
                    {message(ADMIN_MSG.SSO_FORM_ENCRYPTION_KEY_KEEP)}
                  </p>
                )}
              {editingId != null && form.encryptionPrivateKeyConfigured && (
                <label>
                  <input
                    type="checkbox"
                    data-testid="sso-idp-encryption-clear"
                    checked={Boolean(form.clearEncryptionKeypair)}
                    onChange={(e) => {
                      // Do NOT blank the fields here (Codex P2, #9272): unchecking must
                      // restore the administrator's cert/key exactly. The inputs are
                      // disabled while ticked and payload construction omits them.
                      setForm({ ...form, clearEncryptionKeypair: e.target.checked });
                    }}
                  />{" "}
                  {message(ADMIN_MSG.SSO_FORM_ENCRYPTION_CLEAR)}
                </label>
              )}
              <label htmlFor="sso-idp-nameid-format">
                {message(ADMIN_MSG.SSO_FORM_NAMEID_FORMAT)}
              </label>
              <select
                id="sso-idp-nameid-format"
                data-testid="sso-idp-nameid-format"
                value={text(form.nameIdFormat)}
                onChange={(e) => setForm({ ...form, nameIdFormat: e.target.value })}
              >
                {NAMEID_FORMAT_OPTIONS.map((value) => (
                  <option
                    key={value || "unspecified"}
                    value={value}
                    disabled={
                      value === NAMEID_FORMAT_TRANSIENT &&
                      !cleanOptional(form.stableAttribute)
                    }
                  >
                    {value || NAMEID_FORMAT_UNSPECIFIED}
                  </option>
                ))}
              </select>
              <label htmlFor="sso-idp-stable-attribute">
                {message(ADMIN_MSG.SSO_FORM_STABLE_ATTRIBUTE)}
              </label>
              <input
                id="sso-idp-stable-attribute"
                data-testid="sso-idp-stable-attribute"
                placeholder="uid"
                value={text(form.stableAttribute)}
                onChange={(e) =>
                  setForm({ ...form, stableAttribute: e.target.value })
                }
              />
              {(cleanOptional(form.nameIdFormat) === NAMEID_FORMAT_TRANSIENT ||
                !cleanOptional(form.stableAttribute)) && (
                <p data-testid="sso-idp-transient-stable-help">
                  {message(ADMIN_MSG.SSO_FORM_TRANSIENT_STABLE_HELP)}
                </p>
              )}
              {EXTENDED_NAMEID_FORMATS.includes(
                cleanOptional(form.nameIdFormat) ?? "",
              ) && (
                <p data-testid="sso-idp-extended-nameid-help">
                  {message(ADMIN_MSG.SSO_FORM_EXTENDED_NAMEID_HELP)}
                </p>
              )}
              <label>
                <input
                  type="checkbox"
                  data-testid="sso-idp-force-authn"
                  checked={Boolean(form.forceAuthn)}
                  onChange={(e) => setForm({ ...form, forceAuthn: e.target.checked })}
                />{" "}
                {message(ADMIN_MSG.SSO_FORM_FORCE_AUTHN)}
              </label>
              <label>
                <input
                  type="checkbox"
                  data-testid="sso-idp-allow-idp-initiated"
                  checked={Boolean(form.allowIdpInitiated)}
                  onChange={(e) =>
                    setForm({ ...form, allowIdpInitiated: e.target.checked })
                  }
                />{" "}
                {message(ADMIN_MSG.SSO_FORM_ALLOW_IDP_INITIATED)}
              </label>
              {Boolean(form.allowIdpInitiated) && (
                <p role="alert" data-testid="sso-idp-allow-idp-initiated-warning">
                  {message(ADMIN_MSG.SSO_FORM_ALLOW_IDP_INITIATED_WARNING)}
                </p>
              )}
              <label htmlFor="sso-idp-authn-context">
                {message(ADMIN_MSG.SSO_FORM_AUTHN_CONTEXT)}
              </label>
              <input
                id="sso-idp-authn-context"
                data-testid="sso-idp-authn-context"
                placeholder="urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport"
                value={text(form.authnContextClassRef)}
                onChange={(e) => setForm({ ...form, authnContextClassRef: e.target.value })}
              />
              <label htmlFor="sso-idp-config-metadata-url">
                {message(ADMIN_MSG.SSO_FORM_METADATA_URL)}
              </label>
              <input
                id="sso-idp-config-metadata-url"
                data-testid="sso-idp-config-metadata-url"
                placeholder="https://idp.example.com/metadata.xml"
                value={text(form.metadataUrl)}
                onChange={(e) => setForm({ ...form, metadataUrl: e.target.value })}
              />
              <label htmlFor="sso-idp-config-metadata-interval">
                {message(ADMIN_MSG.SSO_FORM_METADATA_INTERVAL)}
              </label>
              <input
                id="sso-idp-config-metadata-interval"
                data-testid="sso-idp-config-metadata-interval"
                inputMode="numeric"
                placeholder="0"
                value={metadataIntervalText}
                onChange={(e) => setMetadataIntervalText(e.target.value)}
              />
              {form.metadataLastRefreshedAt && (
                <p data-testid="sso-idp-metadata-last-refreshed">
                  {message(ADMIN_MSG.SSO_FORM_METADATA_LAST_REFRESHED)}{" "}
                  {form.metadataLastRefreshedAt}
                </p>
              )}
              {form.metadataLastRefreshError && (
                <p data-testid="sso-idp-metadata-last-error">
                  {message(ADMIN_MSG.SSO_FORM_METADATA_LAST_ERROR)}{" "}
                  {form.metadataLastRefreshError}
                </p>
              )}
              <p data-testid="sso-idp-saml-rollover-help">
                {message(ADMIN_MSG.SSO_FORM_SAML_ROLLOVER_HELP)}
              </p>
              <label htmlFor="sso-idp-secondary-signing-cert">
                {message(ADMIN_MSG.SSO_FORM_SECONDARY_SIGNING_CERT)}
              </label>
              <textarea
                id="sso-idp-secondary-signing-cert"
                data-testid="sso-idp-secondary-signing-cert"
                disabled={Boolean(form.clearSecondarySigningKeypair)}
                value={text(form.secondarySigningCertificate)}
                onChange={(e) =>
                  setForm({ ...form, secondarySigningCertificate: e.target.value })
                }
              />
              <label htmlFor="sso-idp-secondary-signing-key">
                {message(ADMIN_MSG.SSO_FORM_SECONDARY_SIGNING_KEY)}
              </label>
              <textarea
                id="sso-idp-secondary-signing-key"
                data-testid="sso-idp-secondary-signing-key"
                autoComplete="off"
                disabled={Boolean(form.clearSecondarySigningKeypair)}
                value={text(form.secondarySigningPrivateKey)}
                onChange={(e) =>
                  setForm({ ...form, secondarySigningPrivateKey: e.target.value })
                }
              />
              {editingId != null &&
                form.secondarySigningPrivateKeyConfigured &&
                !form.clearSecondarySigningKeypair && (
                  <p data-testid="sso-idp-secondary-signing-key-keep">
                    {message(ADMIN_MSG.SSO_FORM_SECONDARY_SIGNING_KEY_KEEP)}
                  </p>
                )}
              {editingId != null && form.secondarySigningPrivateKeyConfigured && (
                <label>
                  <input
                    type="checkbox"
                    data-testid="sso-idp-secondary-signing-clear"
                    checked={Boolean(form.clearSecondarySigningKeypair)}
                    onChange={(e) => {
                      // Do NOT blank the fields here (Codex P2, #9272 pattern): unchecking
                      // must restore the administrator's cert/key exactly.
                      setForm({ ...form, clearSecondarySigningKeypair: e.target.checked });
                    }}
                  />{" "}
                  {message(ADMIN_MSG.SSO_FORM_SECONDARY_SIGNING_CLEAR)}
                </label>
              )}
              {editingId != null &&
                form.secondarySigningPrivateKeyConfigured &&
                !form.clearSecondarySigningKeypair && (
                  <button
                    type="button"
                    data-testid="sso-idp-promote-signing"
                    disabled={
                      promoteBusy ||
                      saving ||
                      metadataBusy ||
                      bundleApplying ||
                      stepUpAction != null ||
                      (discoveryBusy && discoveryProviderId === editingId)
                    }
                    onClick={() =>
                      setPromoteTarget({ id: editingId, keypair: "signing" })
                    }
                  >
                    {message(ADMIN_MSG.SSO_PROMOTE_TO_PRIMARY)}
                  </button>
                )}
              <label htmlFor="sso-idp-secondary-encryption-cert">
                {message(ADMIN_MSG.SSO_FORM_SECONDARY_ENCRYPTION_CERT)}
              </label>
              <textarea
                id="sso-idp-secondary-encryption-cert"
                data-testid="sso-idp-secondary-encryption-cert"
                disabled={Boolean(form.clearSecondaryEncryptionKeypair)}
                value={text(form.secondaryEncryptionCertificate)}
                onChange={(e) =>
                  setForm({ ...form, secondaryEncryptionCertificate: e.target.value })
                }
              />
              <label htmlFor="sso-idp-secondary-encryption-key">
                {message(ADMIN_MSG.SSO_FORM_SECONDARY_ENCRYPTION_KEY)}
              </label>
              <textarea
                id="sso-idp-secondary-encryption-key"
                data-testid="sso-idp-secondary-encryption-key"
                autoComplete="off"
                disabled={Boolean(form.clearSecondaryEncryptionKeypair)}
                value={text(form.secondaryEncryptionPrivateKey)}
                onChange={(e) =>
                  setForm({ ...form, secondaryEncryptionPrivateKey: e.target.value })
                }
              />
              {editingId != null &&
                form.secondaryEncryptionPrivateKeyConfigured &&
                !form.clearSecondaryEncryptionKeypair && (
                  <p data-testid="sso-idp-secondary-encryption-key-keep">
                    {message(ADMIN_MSG.SSO_FORM_SECONDARY_ENCRYPTION_KEY_KEEP)}
                  </p>
                )}
              {editingId != null && form.secondaryEncryptionPrivateKeyConfigured && (
                <label>
                  <input
                    type="checkbox"
                    data-testid="sso-idp-secondary-encryption-clear"
                    checked={Boolean(form.clearSecondaryEncryptionKeypair)}
                    onChange={(e) => {
                      setForm({ ...form, clearSecondaryEncryptionKeypair: e.target.checked });
                    }}
                  />{" "}
                  {message(ADMIN_MSG.SSO_FORM_SECONDARY_ENCRYPTION_CLEAR)}
                </label>
              )}
              {editingId != null &&
                form.secondaryEncryptionPrivateKeyConfigured &&
                !form.clearSecondaryEncryptionKeypair && (
                  <button
                    type="button"
                    data-testid="sso-idp-promote-encryption"
                    disabled={
                      promoteBusy ||
                      saving ||
                      metadataBusy ||
                      bundleApplying ||
                      stepUpAction != null ||
                      (discoveryBusy && discoveryProviderId === editingId)
                    }
                    onClick={() =>
                      setPromoteTarget({ id: editingId, keypair: "encryption" })
                    }
                  >
                    {message(ADMIN_MSG.SSO_PROMOTE_TO_PRIMARY)}
                  </button>
                )}
              <span>{message(ADMIN_MSG.SSO_FORM_IDP_CERTS_ADD)}</span>
              {(form.idpCertificates ?? []).map((entry, index) => (
                <div key={index} data-testid={`sso-idp-cert-${index}`}>
                  <label htmlFor={`sso-idp-cert-text-${index}`}>
                    {message(ADMIN_MSG.SSO_FORM_IDP_CERTS_ADD)}
                  </label>
                  <textarea
                    id={`sso-idp-cert-text-${index}`}
                    data-testid={`sso-idp-cert-text-${index}`}
                    value={entry.certificate ?? ""}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        idpCertificates: (prev.idpCertificates ?? []).map(
                          (item, i) =>
                            i === index
                              ? { ...item, certificate: e.target.value }
                              : item,
                        ),
                      }))
                    }
                  />
                  {entry.notAfter && (
                    <p data-testid={`sso-idp-cert-expiry-${index}`}>
                      {message(ADMIN_MSG.SSO_FORM_IDP_CERT_EXPIRY).replace(
                        "{0}",
                        entry.notAfter,
                      )}
                    </p>
                  )}
                  <button
                    type="button"
                    data-testid={`sso-idp-cert-remove-${index}`}
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        idpCertificates: (prev.idpCertificates ?? []).filter(
                          (_, i) => i !== index,
                        ),
                      }))
                    }
                  >
                    {message(ADMIN_MSG.SSO_MAPPING_REMOVE)}
                  </button>
                </div>
              ))}
              <button
                type="button"
                data-testid="sso-idp-cert-add"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    idpCertificates: [
                      ...(prev.idpCertificates ?? []),
                      { certificate: "" },
                    ],
                  }))
                }
              >
                {message(ADMIN_MSG.SSO_FORM_IDP_CERT_ADD)}
              </button>
              {editingId != null && (
                <>
                  <label htmlFor="sso-idp-metadata-xml">
                    {message(ADMIN_MSG.SSO_METADATA_IMPORT_LABEL)}
                  </label>
                  <textarea
                    id="sso-idp-metadata-xml"
                    data-testid="sso-idp-metadata-xml"
                    value={metadataXmlText}
                    onChange={(e) => setMetadataXmlText(e.target.value)}
                  />
                  <button
                    type="button"
                    data-testid="sso-idp-metadata-import-btn"
                    disabled={
                      metadataBusy || promoteBusy || stepUpAction != null || !metadataXmlText.trim()
                    }
                    onClick={() => void onImportMetadata()}
                  >
                    {message(ADMIN_MSG.SSO_METADATA_IMPORT_BUTTON)}
                  </button>{" "}
                  <label htmlFor="sso-idp-metadata-url">
                    {message(ADMIN_MSG.SSO_METADATA_REFRESH_LABEL)}
                  </label>
                  <input
                    id="sso-idp-metadata-url"
                    data-testid="sso-idp-metadata-url"
                    value={metadataUrlText}
                    onChange={(e) => setMetadataUrlText(e.target.value)}
                  />
                  <button
                    type="button"
                    data-testid="sso-idp-metadata-refresh-btn"
                    disabled={
                      metadataBusy ||
                      promoteBusy ||
                      stepUpAction != null ||
                      !(metadataUrlText.trim() || form.metadataUrl?.trim())
                    }
                    onClick={() => void onRefreshMetadata()}
                  >
                    {message(ADMIN_MSG.SSO_METADATA_REFRESH_BUTTON)}
                  </button>
                </>
              )}
            </>
          )}

          <fieldset>
            <legend>{message(ADMIN_MSG.SSO_MAPPINGS_TITLE)}</legend>
            {(form.claimRoleMappings ?? []).map((mapping, index) => (
              <div key={index} data-testid={`sso-idp-mapping-${index}`}>
                <label htmlFor={`sso-idp-mapping-claim-${index}`}>
                  {message(ADMIN_MSG.SSO_MAPPING_CLAIM)}
                </label>
                <input
                  id={`sso-idp-mapping-claim-${index}`}
                  data-testid={`sso-idp-mapping-claim-${index}`}
                  value={mapping.sourceClaim}
                  onChange={(e) => updateMapping(index, { sourceClaim: e.target.value })}
                />
                <label htmlFor={`sso-idp-mapping-value-${index}`}>
                  {message(ADMIN_MSG.SSO_MAPPING_VALUE)}
                </label>
                <input
                  id={`sso-idp-mapping-value-${index}`}
                  data-testid={`sso-idp-mapping-value-${index}`}
                  value={mapping.externalValue ?? ""}
                  onChange={(e) => updateMapping(index, { externalValue: e.target.value })}
                />
                <label htmlFor={`sso-idp-mapping-role-${index}`}>
                  {message(ADMIN_MSG.SSO_MAPPING_ROLE)}
                </label>
                <input
                  id={`sso-idp-mapping-role-${index}`}
                  data-testid={`sso-idp-mapping-role-${index}`}
                  value={mapping.roleName}
                  onChange={(e) => updateMapping(index, { roleName: e.target.value })}
                />
                <button
                  type="button"
                  data-testid={`sso-idp-mapping-remove-${index}`}
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      claimRoleMappings: (prev.claimRoleMappings ?? []).filter(
                        (_, i) => i !== index,
                      ),
                    }))
                  }
                >
                  {message(ADMIN_MSG.SSO_MAPPING_REMOVE)}
                </button>
              </div>
            ))}
            <button
              type="button"
              data-testid="sso-idp-mapping-add"
              onClick={() =>
                setForm((prev) => ({
                  ...prev,
                  claimRoleMappings: [
                    ...(prev.claimRoleMappings ?? []),
                    { sourceClaim: "", externalValue: "", roleName: "" },
                  ],
                }))
              }
            >
              {message(ADMIN_MSG.SSO_MAPPING_ADD)}
            </button>
          </fieldset>

          {editingId != null && (form.type === "OIDC" || form.type === "SAML") && (
            <div data-testid="sso-idp-claim-preview-panel">
              <h4>{message(ADMIN_MSG.SSO_CLAIM_PREVIEW_TITLE)}</h4>
              {form.type === "SAML" ? (
                <>
                  <p data-testid="sso-idp-claim-preview-saml-hint">
                    {message(ADMIN_MSG.SSO_CLAIM_PREVIEW_SAML_HINT)}
                  </p>
                  <label htmlFor="sso-idp-claim-preview-saml-attributes">
                    {message(ADMIN_MSG.SSO_CLAIM_PREVIEW_SAML_LABEL)}
                  </label>
                  <textarea
                    id="sso-idp-claim-preview-saml-attributes"
                    data-testid="sso-idp-claim-preview-saml-attributes"
                    value={previewSamlAttributesText}
                    onChange={(e) => setPreviewSamlAttributesText(e.target.value)}
                  />
                  <label htmlFor="sso-idp-claim-preview-nameid">
                    {message(ADMIN_MSG.SSO_CLAIM_PREVIEW_SAML_NAMEID)}
                  </label>
                  <input
                    id="sso-idp-claim-preview-nameid"
                    data-testid="sso-idp-claim-preview-nameid"
                    placeholder="preview.user"
                    value={previewNameId}
                    onChange={(e) => setPreviewNameId(e.target.value)}
                  />
                </>
              ) : (
                <>
                  <label htmlFor="sso-idp-claim-preview-claims">
                    {message(ADMIN_MSG.SSO_CLAIM_PREVIEW_LABEL)}
                  </label>
                  <textarea
                    id="sso-idp-claim-preview-claims"
                    data-testid="sso-idp-claim-preview-claims"
                    value={previewClaimsText}
                    onChange={(e) => setPreviewClaimsText(e.target.value)}
                  />
                </>
              )}
              <button
                type="button"
                data-testid="sso-idp-claim-preview-run"
                disabled={previewBusy}
                onClick={() => void onRunClaimPreview()}
              >
                {message(ADMIN_MSG.SSO_CLAIM_PREVIEW_RUN)}
              </button>
              {previewError && (
                <p role="alert" data-testid="sso-idp-claim-preview-error">
                  {previewError}
                </p>
              )}
              {previewResult && (
                <div role="status" data-testid="sso-idp-claim-preview-result">
                  <p data-testid="sso-idp-claim-preview-username">
                    {message(ADMIN_MSG.SSO_CLAIM_PREVIEW_USERNAME)}:{" "}
                    {previewResult.resolvedUserName ??
                      message(
                        form.type === "SAML"
                          ? ADMIN_MSG.SSO_CLAIM_PREVIEW_SAML_UNRESOLVED
                          : ADMIN_MSG.SSO_CLAIM_PREVIEW_UNRESOLVED,
                      )}
                  </p>
                  {form.type === "SAML" && (
                    <p data-testid="sso-idp-claim-preview-display-name">
                      {message(ADMIN_MSG.SSO_CLAIM_PREVIEW_DISPLAY_NAME)}:{" "}
                      {previewResult.resolvedDisplayName ??
                        message(ADMIN_MSG.SSO_CLAIM_PREVIEW_NONE)}
                    </p>
                  )}
                  <p data-testid="sso-idp-claim-preview-email">
                    {message(ADMIN_MSG.SSO_CLAIM_PREVIEW_EMAIL)}:{" "}
                    {previewResult.resolvedEmail ?? message(ADMIN_MSG.SSO_CLAIM_PREVIEW_NONE)}
                  </p>
                  {form.type === "OIDC" && (
                    <p data-testid="sso-idp-claim-preview-groups">
                      {message(ADMIN_MSG.SSO_CLAIM_PREVIEW_GROUPS)}:{" "}
                      {(previewResult.groupValues ?? []).join(", ") ||
                        message(ADMIN_MSG.SSO_CLAIM_PREVIEW_NONE)}
                    </p>
                  )}
                  <p data-testid="sso-idp-claim-preview-matched">
                    {message(ADMIN_MSG.SSO_CLAIM_PREVIEW_MATCHED)}:{" "}
                    {(previewResult.matchedRoles ?? []).join(", ") ||
                      message(ADMIN_MSG.SSO_CLAIM_PREVIEW_NONE)}
                  </p>
                  <p data-testid="sso-idp-claim-preview-unmatched">
                    {message(ADMIN_MSG.SSO_CLAIM_PREVIEW_UNMATCHED)}:{" "}
                    {(previewResult.unmatchedRoles ?? []).join(", ") ||
                      message(ADMIN_MSG.SSO_CLAIM_PREVIEW_NONE)}
                  </p>
                  {(previewResult.mappings ?? []).length > 0 && (
                    <ul data-testid="sso-idp-claim-preview-mappings">
                      {(previewResult.mappings ?? []).map((outcome, i) => (
                        <li key={i}>
                          {outcome.sourceClaim ?? ""} {"->"} {outcome.roleName ?? ""}:{" "}
                          {outcome.matched
                            ? message(ADMIN_MSG.SSO_CLAIM_PREVIEW_MATCHED)
                            : previewOutcomeReason(outcome)}
                        </li>
                      ))}
                    </ul>
                  )}
                  {previewResult.rolesCanonicalized === false && (
                    <p data-testid="sso-idp-claim-preview-roles-unavailable">
                      {message(ADMIN_MSG.SSO_CLAIM_PREVIEW_ROLES_UNAVAILABLE)}
                    </p>
                  )}
                  <p data-testid="sso-idp-claim-preview-notice">
                    {message(ADMIN_MSG.SSO_CLAIM_PREVIEW_NOTICE)}
                  </p>
                </div>
              )}
            </div>
          )}

          <button
            type="submit"
            data-testid="sso-idp-save"
            disabled={saving || discoveryBusy || promoteBusy}
          >
            {message(ADMIN_MSG.SAVE)}
          </button>{" "}
          <button
            type="button"
            data-testid="sso-idp-cancel"
            onClick={() => {
              // Cancelling invalidates any in-flight metadata completion so it
              // cannot reopen this editor when it resolves (#9219 Erlang BLOCK).
              editorSeq.current += 1;
              formOpenRef.current = false;
              setFormOpen(false);
              setFormErrors([]);
              resetClaimPreview();
              setDiscoveryResult(null);
              setDiscoveryError(null);
            }}
          >
            {message(ADMIN_MSG.CANCEL)}
          </button>
        </form>
      )}
    </section>
  );
};
