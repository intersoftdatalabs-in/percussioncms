---
id: admin-authentication-mfa
title: Authentication, MFA, and Recovery Readiness
description: Configuring transactional auth mail, WebAuthn origins, cluster key fingerprints, and running the Admin Auth & MFA Readiness report
version: "8.2"
order: 43
tags: [admin, security, operations]
---

# Authentication, MFA, and Recovery Readiness

Percussion CMS 8.2 provides infrastructure readiness diagnostics, synchronous transactional
authentication email configuration, and account email/MFA inventory under **Admin → System
Tools → Auth & MFA Readiness**.

## Rollout policy (`server.properties`)

Authentication and recovery settings live in `rxconfig/Server/server.properties`:

| Property | Default | Purpose |
|---|---|---|
| `auth.mfa.mode` | `optional` | Rollout posture: `off`/`disabled`, `optional` (QA/rollout default), `cohort`, or `required`. |
| `auth.mfa.requiredCohorts` | *(empty)* | Comma-separated role or user cohort names requiring MFA when `auth.mfa.mode=cohort`. |
| `auth.mfa.issuer` | `Percussion CMS` | TOTP authenticator issuer label. |
| `auth.mfa.totpAllowedDriftSteps` | `1` | Adjacent 30-second TOTP time steps tolerated during verification (`±1` = ±30s, single-use anti-replay tracked). |
| `auth.mfa.maxFailedAttempts` | `5` | Consecutive failed MFA verifications before temporary account MFA lockout. |
| `auth.mfa.lockoutMinutes` | `15` | Duration in minutes for MFA verification lockouts (HTTP `423`). |
| `auth.mfa.challengeTtlMinutes` | `10` | Lifetime in minutes for pending sign-in MFA challenge/setup transactions (`PERC_AUTH_TX`). |
| `auth.mfa.stepUpWindowMinutes` | `5` | Recent-MFA step-up window in minutes before sensitive profile changes prompt re-verification (HTTP `428`). |
| `auth.mfa.rememberDeviceDays` | `0` | Trusted (remembered) MFA devices: days a trusted browser/device may skip the two-step challenge after password sign-in. `0` disables trusted devices (default, no cookie and no checkbox); maximum `90`. |
| `auth.password.minLength` | `12` | Minimum password length (allowed range `8`–`150`). |
| `auth.publicBaseUrl` | *(empty)* | Canonical external HTTPS base URL (for example `https://cms.example.com/Rhythmyx`). |
| `auth.webauthn.rpId` | *(empty)* | WebAuthn Relying Party hostname without scheme or port (for example `example.com`). |
| `auth.webauthn.rpName` | `Percussion CMS` | Human-readable WebAuthn Relying Party name. |
| `auth.webauthn.allowedOrigins` | *(empty)* | Comma-separated HTTPS origins (for example `https://cms.example.com`). Localhost HTTP is warned as development-only. |
| `auth.webauthn.userVerification` | `preferred` | WebAuthn user-verification requirement (`required`, `preferred`, or `discouraged`) for passkey registration and challenge assertions. |
| `auth.webauthn.attestation` | `none` | Attestation conveyance requested at passkey registration: `none` (default, no attestation statement requested) or `direct`. When `direct` is configured, registration finishes that return `none`-format attestation are rejected. |
| `auth.webauthn.allowedAaguids` | *(empty)* | Comma-separated authenticator AAGUID UUIDs permitted to register passkeys. Empty allows any authenticator. A blocklist match always wins over this list. |
| `auth.webauthn.blockedAaguids` | *(empty)* | Comma-separated authenticator AAGUID UUIDs denied at passkey registration, even when also allowlisted. Empty blocks none. |
| `auth.webauthn.trustAnchors.keystorePath` | *(empty)* | Path to a JKS or PKCS12 keystore containing manufacturer attestation root CA certificates for certificate-chain trust. Empty disables keystore trust anchors. |
| `auth.webauthn.trustAnchors.keystorePassword` | *(empty)* | Password for the WebAuthn attestation trust-anchor keystore. |
| `auth.webauthn.trustAnchors.keystoreType` | `JKS` | WebAuthn trust-anchor keystore format: `JKS` or `PKCS12`. |
| `auth.webauthn.trustAnchors.mdsMetadataUrl` | *(empty)* | Optional `https://` URL of a FIDO Metadata Service (MDS) metadata BLOB providing AAGUID-scoped attestation root certificates. Empty disables MDS fetching. |
| `auth.webauthn.trustAnchors.mdsRootCertificatePath` | *(empty)* | PEM or DER root certificate used to verify the MDS metadata BLOB signing chain; required when `mdsMetadataUrl` is set. |
| `auth.webauthn.trustAnchors.mdsCacheMinutes` | `1440` | In-memory cache lifetime in minutes (`1`–`10080`) for verified MDS metadata anchors. |
| `auth.token.emailVerifyTtlMinutes` | `30` | Lifetime for email verification tokens. |
| `auth.token.passwordResetTtlMinutes` | `20` | Lifetime for password reset tokens. |
| `auth.token.adminBreakGlassTtlMinutes` | `60` | Lifetime for admin break-glass recovery tokens. |
| `auth.email.required` | `true` | Require valid email addresses on internal human accounts (`PercussionAdmin` and `rxserver` service accounts are exempt). |
| `auth.email.uniqueForRecovery` | `false` | When `true`, suppress automated Forgot Username reminders if multiple verified accounts share one email address. |
| `auth.directory.trustEmailVerified` | `false` | Trust directory-synced emails as pre-verified (defaults `false`; directory email changes clear verification when false). |
| `auth.rateLimit.forgotUsernamePerIpPerHour` | `15` | Hourly Forgot Username request limit per client IP (returns HTTP `429` above threshold). |
| `auth.rateLimit.forgotUsernamePerEmailPerHour` | `5` | Hourly Forgot Username lookup limit per normalized email address (silently returns generic acknowledgment). |
| `auth.rateLimit.passwordResetPerIpPerHour` | `15` | Hourly Forgot Password request limit per client IP (returns HTTP `429` above threshold). |
| `auth.rateLimit.passwordResetPerAccountPerHour` | `5` | Hourly Forgot Password request limit per normalized account identifier (silently returns generic acknowledgment). |
| `auth.rateLimit.emailVerifyResendPerUserPerHour` | `5` | Hourly verification link issuance limit per user account. |
| `auth.rateLimit.mfaVerifyPerIpPerMinute` | `20` | Per-minute MFA challenge/step-up limit per client IP (returns HTTP `429`). |
| `auth.rateLimit.mfaVerifyPerUserPerMinute` | `10` | Per-minute MFA challenge/step-up limit per user account (returns HTTP `429`). |
| `auth.scim.rateLimit.failedAuthPerIpPerMinute` | `20` | Per-minute failed SCIM bearer authentication limit per client IP (returns SCIM `429` + `Retry-After`). |
| `auth.scim.rateLimit.requestsPerTokenPerMinute` | `600` | Per-minute valid SCIM request limit per bearer token (returns SCIM `429` + `Retry-After`). |
| `auth.scim.rateLimit.bulkPerTokenPerMinute` | `60` | Per-minute `POST /scim/v2/Bulk` request limit per bearer token (returns SCIM `429` + `Retry-After`). |
| `auth.sso.rateLimit.requestsPerIpPerMinute` | `60` | Per-minute OIDC and SAML SSO servlet request limit per client IP (returns HTTP `429` + `Retry-After`). |
| `auth.sso.rateLimit.loginPerProviderPerMinute` | `120` | Per-minute OIDC/SAML handshake request limit per provider (`/login`, `/callback`, `/acs`) (returns HTTP `429` + `Retry-After`). |
| `auth.sso.rateLimit.trustedProxies` | *(empty)* | Comma-separated trusted reverse-proxy IP addresses or CIDR blocks used to resolve the SSO client IP right-to-left from `X-Forwarded-For` when `requestBehindProxy=true`. Empty trusts the right-most valid `X-Forwarded-For` hop. |
| `auth.housekeeping.enabled` | `true` | Runs the scheduled background purge of expired authentication and SSO state rows (see [Expired-row housekeeping](#expired-row-housekeeping)). |
| `auth.housekeeping.intervalMinutes` | `60` | Minutes between background housekeeping runs; allowed range `1`–`1440` (`24` hours). Read live on each scheduler tick, so changes apply without a restart. |

## Expired-row housekeeping

Percussion CMS runs a bounded background task (`auth-housekeeping`) that deletes rows whose
expiry has passed from the authentication and SSO persistence tables so they do not grow
unboundedly:

- `PSX_AUTH_TOKEN` — expired verification, password-reset, and admin break-glass tokens.
- `PSX_AUTH_LOGIN_TX` — expired pending MFA/passkey login transactions.
- `PSX_MFA_TRUSTED_DEVICE` — expired remembered-device rows.
- SSO state (`PSX_SSO_*`) — expired assertion replay records, pending SAML/OIDC logins and
  logout correlations, session registrations, and revocation tombstones.

Behavior and safety:

- **Schedule:** controlled by `auth.housekeeping.enabled` and
  `auth.housekeeping.intervalMinutes`. When disabled, no scheduled purge runs (rows still expire
  logically; lazy pruning on SSO state writes continues to apply).
- **Per-table fail-safe isolation:** if one table purge throws, the other purges still run and the
  scheduler keeps ticking; the failure is logged with the table name and exception type only.
- **Sanitized logging:** the summary log line emits per-table row counts only — never tokens,
  secrets, or user PII.
- **Clean shutdown:** the housekeeping thread is a daemon and stops when the CMS Spring context
  shuts down.
- **Cluster behavior:** each node runs its own scheduler; the purges are safe to run concurrently
  across cluster nodes because they only delete already-expired rows.

## Verified email lifecycle and staged email changes

Percussion CMS tracks email verification independently from legacy role subject attributes in
`PSX_ACCOUNT_SECURITY`:

- **Staged internal email changes:** Internal users update their email under **My profile → Account**.
  When changing an email (or verifying via **My profile → Account** / `POST /services/auth/profile/email/change`),
  Percussion keeps the existing verified email address active in `PENDING_EMAIL` deferral until the user
  opens the verification link and clicks **Confirm email address**. When replacing an existing verified
  address, a security notification is also sent to the previous verified address.
- **Scanner-safe verification links:** `GET /auth/verify-email?token=...` renders a confirmation screen
  without consuming the token, preventing email security link scanners from invalidating links before the
  user clicks. Verification only executes on `POST /auth/verify-email` with an origin and CSRF check,
  backed by `auth.publicBaseUrl`.
- **Directory accounts:** Directory (`DIRECTORY`) account email remains read-only in **My profile → Account**.
  Whenever a directory email changes, Percussion clears prior verification unless
  `auth.directory.trustEmailVerified=true`.
- **Profile email APIs:** Signed-in users query and stage verification through
  `GET /services/auth/profile/email`, `POST /services/auth/profile/email/change`, and
  `POST /services/auth/profile/email/resend` (always scoped to the active session user).

## Forgot Username recovery

The sign-in page includes a **Forgot username?** link (`/auth/forgot-username`). Submitting an address
via `POST /auth/forgot-username`:

- Always returns the same generic acknowledgment message regardless of whether the address exists, is
  unverified, or matches a user account (protecting against account enumeration).
- Sends a username reminder email synchronously via `PSAuthMailService` **only** to **verified** email
  addresses stored in `PSX_ACCOUNT_SECURITY`.
- Enforces configurable per-IP and per-email Bucket4j rate limits.

## Dedicated synchronous auth mail (`auth.mail.*`)

Transactional authentication emails (verification links, password reset links, and admin test
messages) use a dedicated synchronous SMTP client rather than the asynchronous workflow mail queue.

- **`ENABLE_TEST_RUN_MODE` isolation:** Workflow's `ENABLE_TEST_RUN_MODE` property in
  `rxconfig/Workflow/rxworkflow.properties` is **never honored** for authentication email, ensuring
  verification/reset links and codes are never written to `notifications.log`.
- **Fallback behavior:** When `auth.mail.host` is blank and `auth.mail.fallbackWorkflowSmtp=true`
  (default), Percussion CMS reuses `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`,
  `SMTP_BOUNCEADDR`, `SMTP_TLSENABLED`, and `SMTP_SSLPORT` from
  `rxconfig/Workflow/rxworkflow.properties`. Set dedicated `auth.mail.*` keys to override or isolate
  authentication mail.

| Property | Default | Purpose |
|---|---|---|
| `auth.mail.host` | *(empty)* | SMTP server hostname. |
| `auth.mail.port` | `587` | SMTP server port (`1`–`65535`). |
| `auth.mail.username` | *(empty)* | Optional SMTP authentication user. |
| `auth.mail.password` | *(empty)* | SMTP password (supports `ENC(...)` encrypted properties via `rxconfig/secure/.key`). |
| `auth.mail.from` | *(empty)* | Sender email address (falls back to `SMTP_BOUNCEADDR` when workflow fallback is active). |
| `auth.mail.fromName` | `Percussion CMS` | Display name for the `From` header. |
| `auth.mail.startTls` | `true` | Enable STARTTLS upgrade. |
| `auth.mail.startTlsRequired` | `true` | Require STARTTLS before sending authentication emails. |
| `auth.mail.ssl` | `false` | Enable implicit SMTPS/SSL on connect. |
| `auth.mail.sslCheckServerIdentity` | `true` | Verify SMTP TLS server certificate hostname identity. |
| `auth.mail.connectTimeoutMs` | `10000` | Socket connection timeout in milliseconds. |
| `auth.mail.socketTimeoutMs` | `10000` | Socket read timeout in milliseconds. |
| `auth.mail.fallbackWorkflowSmtp` | `true` | Reuse `rxworkflow.properties` SMTP host/credentials when `auth.mail.host` is empty. |

## Cluster encryption key fingerprint

Encrypted server properties and TOTP secrets depend on `rxconfig/secure/.key`. In multi-node
clusters, open **Admin → System Tools → Auth & MFA Readiness** on each node and confirm the
**Cluster key fingerprint** (`sha256:...` prefix) matches across all nodes before enforcing MFA.

## Security boundary and session hardening

Percussion CMS separates credential verification from authenticated session creation:

- **Two-phase sign-in & MFA transactions:** Primary password or directory verification issues a short-lived opaque `PERC_AUTH_TX` transaction cookie instead of an authenticated CMS session whenever MFA verification (`/auth/challenge`) or mandatory enrollment (`/auth/setup`) is required.
- **Session ID rotation & global session invalidation (`SESSION_VERSION`):** Completing authentication calls `HttpServletRequest.changeSessionId()` to mitigate session fixation and binds the user's current `SESSION_VERSION` from `PSX_ACCOUNT_SECURITY`. Security-sensitive changes (disabling MFA, password changes, recovery revocations) increment `SESSION_VERSION` and release active sessions across the cluster. SSO callback and MFA challenge completion also fail closed when `SESSION_VERSION` has advanced beyond the generation captured before the sign-in handshake's revocation check, so a logout or force sign-out that commits mid-handshake cannot be adopted into the newly issued session.
- **Non-interactive Basic Auth & `RX_USEBASICAUTH` hardening:** Human accounts enrolled in MFA or required by policy receive HTTP `403` when attempting HTTP `Basic` authentication or `RX_USEBASICAUTH` bypass headers. Designated service accounts (`rxserver`, `PercussionAdmin`) remain non-interactive (`NON_INTERACTIVE_SERVICE`) where required by internal automation.
- **CSRF & origin validation:** State-changing `/auth/*` endpoints enforce `PSAuthCsrfGuard` origin checks (against request host, `auth.publicBaseUrl`, and `auth.webauthn.allowedOrigins`) plus double-submit/session CSRF tokens without reverse-proxy exemptions.

## Two-step verification (TOTP authenticator app and recovery codes)

Users manage authenticator enrollment under **My profile → Security**:

- **Authenticator app (TOTP):** Enrolling scans an `otpauth://` QR code or copies a Base32 setup key, encrypted at rest using AES-256-GCM derived from `rxconfig/secure/.key`. Confirming with a valid 6-digit code activates TOTP with anti-replay time-step tracking (`PSX_MFA_TOTP`).
- **Single-use recovery codes:** Initial TOTP enrollment issues 10 salted PBKDF2-HMAC-SHA256 hashed recovery codes (`XXXXX-XXXXX`) shown **once** for copying or downloading as `.txt`. Each code can only be used once during `/auth/challenge` or step-up verification; users can regenerate a fresh batch at any time (invalidating unused prior codes).
- **Mandatory enrollment on sign-in (`/auth/setup`):** When `auth.mfa.mode=required` or the user belongs to `auth.mfa.requiredCohorts` without an enrolled factor, signing in redirects through `/auth/setup` before an application session is issued. Users can complete mandatory onboarding with either an authenticator app (TOTP) or a WebAuthn passkey.
- **Last-factor protection:** When policy requires MFA for an account, Percussion prevents removing the user's last remaining MFA factor (`409 CONFLICT` in REST and disabled UI controls).

## Passkeys (WebAuthn / FIDO2)

Percussion CMS supports phishing-resistant WebAuthn / FIDO2 passkeys (platform biometrics, synced passkeys, and hardware security keys) alongside TOTP:

- **Profile enrollment and management:** Signed-in users add, rename, and remove passkeys under **My profile → Security**. Each enrolled passkey lists its label, creation and last-used timestamps (shown as **Never** until first use), backup status (**Synced** when the credential is backed up to a passkey provider, otherwise **Not synced** for device-bound credentials), authenticator metadata (the full authenticator AAGUID, or **Authenticator ID not reported** when the authenticator reported the all-zero AAGUID, plus **Backup eligible** / **Not backup eligible** and transports). Removal requires an inline confirmation. Browsers without WebAuthn display an unsupported notice and hide the registration controls. Adding a passkey when no active recovery codes exist generates initial one-time recovery codes (`XXXXX-XXXXX`) once.
- **Sign-in challenge & mandatory onboarding:** During sign-in, enrolled users can verify with a passkey via `/auth/challenge` (`POST /auth/challenge/passkey/options` and `POST /auth/challenge/passkey/verify`) or fall back to TOTP/recovery codes. Unenrolled users subject to mandatory MFA can enroll a passkey directly on `/auth/setup` (`POST /auth/setup/passkey/start` and `POST /auth/setup/passkey/finish`).
- **Login-page passkey sign-in:** The sign-in page offers **Sign in with a passkey** whenever the browser supports WebAuthn. Clicking it with an empty username starts a discoverable-credential (autofill/resident-key) assertion; entering a username first requests username-first options with that account's allowed credentials (unknown accounts fall back to discoverable options without revealing account existence). Browsers that support conditional mediation also offer passkeys from the username field's autofill menu (`autocomplete="username webauthn"`). Public endpoints: `POST /auth/login/passkey/options` and `POST /auth/login/passkey/verify` (CSRF/origin validated). Cancelled or failed prompts show fixed, accessible, non-leaking errors and leave password/SSO sign-in usable. A verified passkey assertion finalizes the normal CMS session (session rotation, `SESSION_VERSION` check, success audit, and step-up assurance refresh), while account lockout (`auth.mfa.maxFailedAttempts` / `lockoutMinutes`) and verification rate limits (`auth.rateLimit.mfaVerifyPerIpPerMinute` / `mfaVerifyPerUserPerMinute`) still apply.
- **Cryptographic and origin controls:** Server verification validates `ES256`, `RS256`, and `EdDSA` COSE public keys against configured `auth.webauthn.rpId`, `auth.webauthn.allowedOrigins` (or HTTPS canonical origin), single-use `PERC_AUTH_TX` challenge tokens, and `auth.webauthn.userVerification`. Synced/multi-device passkeys (`BE`/`BS` flags with `signCount=0`) remain compatible while non-zero counter regressions are rejected.
- **Assertion user-handle cross-check:** When a discoverable-credential assertion returns a user handle and the enrolled passkey stores one, server verification requires them to match (WebAuthn §7.2 step 6, constant-time comparison) and fails closed with the generic unrecognized-credential error — user-handle values are never echoed in error messages or logs. Assertions from non-discoverable authenticators that return no user handle remain compatible.
- **Attestation and authenticator (AAGUID) policy:** `auth.webauthn.attestation` controls the attestation conveyance requested when a passkey is created (`none` by default; `direct` requests an attestation statement, and finishes returning `none`-format attestation are then rejected). Whenever `direct` attestation or an AAGUID list is configured, registration finishes also verify the attestation statement signature (packed, FIDO U2F, Android Key, Apple Anonymous, and TPM statement verifiers); with the default policy the historical non-verifying path is unchanged. Certificate-based attestation (packed Basic and AttCA) must also chain to a configured trust anchor — a manufacturer root in the configured trust-anchor keystore and/or an AAGUID-scoped root published in verified FIDO MDS metadata. Unanchored or forged certificate chains are rejected fail-closed, and a Basic/AttCA registration is rejected when no configured trust anchor matches the attestation AAGUID (including when no trust anchors are configured at all). Self-attestation (packed without `x5c`) continues to be verified by the credential key, and under `direct` the AAGUID in a certificate-based attestation is bound to the attestation certificate and its anchored chain. `auth.webauthn.allowedAaguids` / `auth.webauthn.blockedAaguids` take comma-separated authenticator AAGUID UUIDs (the values shown per passkey under **My profile → Security**) and are enforced at registration finish, before the credential is stored: blocked authenticators are always rejected (the blocklist wins over the allowlist), authenticators outside a non-empty allowlist are rejected, and an authenticator that reports no AAGUID cannot satisfy a configured list. Rejected registrations surface a policy message in the profile UI and store nothing. Existing enrolled passkeys are unaffected by policy changes; the policy applies to new registrations. With the defaults (`none`, both lists empty) behavior is unchanged.
- **Provisioning attestation trust anchors:** Configure manufacturer root certificates (for example FIDO Alliance metadata roots or vendor root CAs) in a JKS/PKCS12 keystore referenced by `auth.webauthn.trustAnchors.keystorePath`, `keystorePassword`, and `keystoreType`. For example, create a PKCS12 store and import each root:
  ```bash
  keytool -importcert -noprompt -alias vendor-root -file vendor-root.pem \
    -keystore rxconfig/Server/webauthn-trust-anchors.p12 \
    -storetype PKCS12 -storepass changeit
  ```
  Then set `auth.webauthn.trustAnchors.keystorePath=rxconfig/Server/webauthn-trust-anchors.p12`, `keystorePassword=changeit`, and `keystoreType=PKCS12` in `rxconfig/Server/server.properties` (use an absolute path or a path relative to the server working directory). Alternatively, or in addition, set `auth.webauthn.trustAnchors.mdsMetadataUrl` to an `https://` FIDO MDS metadata BLOB URL together with `mdsRootCertificatePath` pointing at the MDS signing root certificate (PEM or DER); MDS metadata is fetched lazily on the first registration that needs it, verified against that root, cached in memory for `mdsCacheMinutes` (capped by the BLOB's `nextUpdate`), and ignored for entries that are expired or carry an applicable revoked/compromised status report. No MDS network request is made unless `mdsMetadataUrl` is configured. Configuration and verification failures (missing keystore, wrong password, unreachable/invalid/expired MDS BLOB, missing MDS root) fail closed and reject new certificate-attestation registrations; keystore and MDS trust-anchor settings are read live per registration.
- **Finding an AAGUID:** Enroll a passkey from the authenticator model you want to govern, then read its **Authenticator ID** under **My profile → Security → Passkeys**. Hardware keys report a stable AAGUID per model; platform/synced passkeys may report the all-zero AAGUID, so allowlists for those devices must list `00000000-0000-0000-0000-000000000000` explicitly (or leave the allowlist empty and use the blocklist only).
- **Readiness and health reporting:** **Admin → System Tools → Auth & MFA Readiness** reports the attestation policy, AAGUID lists, trust-anchor keystore, and FIDO MDS configuration as the `WEBAUTHN_TRUST_ANCHORS` check (see **The Auth & MFA Readiness panel** below) so invalid or expiring anchors are visible before a registration fails.

## Trusted (remembered) devices

Organizations can let users skip the two-step challenge on a device they trust, without weakening the first factor:

- **Opt-in only, policy-gated:** Set `auth.mfa.rememberDeviceDays` (0–90, default `0` = disabled) in `rxconfig/Server/server.properties`. When `0`, no "trust this device" checkbox is shown and no cookie is issued. When above `0`, the sign-in two-step page (`/auth/challenge`) shows **Trust this device for N days**; checking it (for TOTP, recovery-code, or passkey challenge completion) issues a trusted-device cookie.
- **Hashed tokens, hardened cookie:** The browser receives a random opaque token in an `HttpOnly`, `Secure` (on HTTPS), `SameSite=Lax` (or the configured `sameSiteCookieMode`) cookie named `PERC_MFA_TRUSTED`. Only the SHA-256 hash of the token is stored (`PSX_MFA_TRUSTED_DEVICE`), bound to the user, an expiry, and the account session version at issuance. Raw tokens are never stored or logged.
- **Challenge-only bypass:** On later sign-ins, after the password (first factor) succeeds, a valid trusted-device cookie skips only the MFA challenge step. Mandatory first-time enrollment (`/auth/setup`) is never skipped, and a trusted-device sign-in does **not** grant step-up assurance — sensitive actions still require a recent MFA verification.
- **Immediate revocation:** Trusted devices are revoked for a user when the password changes, an administrator performs break-glass MFA recovery/reset, the account `SESSION_VERSION` is bumped (including SSO back-channel logout and SCIM deactivation), or the user revokes devices in **My profile → Security** (individually or **Revoke all**; revocation requires recent step-up when MFA is enrolled). Disabling `auth.mfa.rememberDeviceDays` (back to `0`) also stops honoring existing cookies immediately.
- **User visibility:** **My profile → Security → Trusted devices** lists each remembered device with its label (browser user-agent), trusted-since date, and expiry, with per-device revoke and revoke-all controls. Issuance and revocation are written to the security audit log (device id only).
- **Administrator inspection and revocation:** Administrators inspect a target user's active trusted devices from **Admin → System Tools → Auth & MFA Readiness → Factor inspector** and can revoke one device or all of them after inline confirmation. Admin revocation requires the Admin role and recent Admin step-up MFA, is audited, and never exposes the raw cookie token or its stored hash.

## Step-up authentication for sensitive self-service changes

When a signed-in user already has an enrolled MFA factor, sensitive actions (changing a verified email address, disabling TOTP, registering or deleting a passkey, regenerating recovery codes, revoking trusted devices, signing out everywhere, or unlinking a linked SSO account) require a recent MFA verification within `auth.mfa.stepUpWindowMinutes`. Renaming a passkey label only does not require step-up. If step-up assurance has expired, REST returns HTTP `428` (`STEP_UP_REQUIRED`), prompting the user inline to verify with a passkey, TOTP code, or recovery code before automatically retrying the action.

The same gate protects the high-risk administrator mutations in this document: saving, deleting, or importing SAML metadata for an SSO identity provider (`PUT`/`DELETE /services/sso/idp-configs/{id}`, `POST /services/sso/idp-configs/{id}/metadata/import`), applying an SSO configuration bundle import (`POST /services/sso/idp-configs/import` with `dryRun=false` — the read-only dry-run preview is not blocked), refreshing OIDC discovery for a stored provider (`POST /services/sso/idp-configs/{id}/discovery/refresh`), manually refreshing SAML metadata from its URL (`POST /services/sso/idp-configs/{id}/metadata/refresh`; the scheduled background refresh is server-initiated and is not gated), enabling or disabling SCIM provisioning, creating, editing, rotating, or revoking a SCIM bearer token, or clearing (reactivating) a SCIM-deactivated user (`PUT /services/scim/admin/config`, `POST`/`DELETE /services/scim/admin/tokens`, `PUT /services/scim/admin/tokens/{tokenId}`, `POST /services/scim/admin/tokens/{tokenId}/rotate`, `DELETE /services/scim/admin/deactivated-users/{userName}`). When the acting administrator has an enrolled MFA factor but no recent verification, these endpoints return HTTP `428` (`STEP_UP_REQUIRED`) and the Admin UI prompts inline — with the passkey option when the administrator has a passkey enrolled — then retries the paused mutation once verification succeeds. Administrators without an enrolled MFA factor are not blocked. Provider-scoped SSO session revocation (`POST /services/sso/idp-configs/{id}/sessions/revoke-all`) is gated the same way. Single-session admin revocation (`DELETE /services/auth/admin/users/{userName}/sessions/{sessionHandle}`) follows the same enrolled-factor step-up gate (HTTP `428` when the step-up window has lapsed; administrators without an enrolled factor are not blocked).

## Profile MFA REST API (`/services/auth/mfa/*`)

Authenticated users query and manage TOTP, passkeys, and recovery codes through:

- `GET /services/auth/mfa/status` — Current user's MFA policy requirement, TOTP/passkey counts, remaining recovery codes, `canDisableTotp`, and step-up window status.
- `POST /services/auth/mfa/step-up` — Verify a TOTP or recovery code (`MfaStepUpRequest`) to refresh step-up assurance.
- `POST /services/auth/mfa/step-up/passkey/start` — Begin passkey step-up authentication by issuing WebAuthn assertion options for the signed-in user's active passkeys.
- `POST /services/auth/mfa/step-up/passkey/verify` — Complete passkey step-up verification (`PasskeyStepUpVerifyRequest`) and refresh the step-up window.
- `POST /services/auth/mfa/totp/start` — Begin pending TOTP enrollment (`TotpEnrollStartRequest`) returning setup URI and manual key.
- `POST /services/auth/mfa/totp/confirm` — Confirm pending TOTP setup (`TotpEnrollConfirmRequest`) and receive initial one-time recovery codes.
- `DELETE /services/auth/mfa/totp` — Disable TOTP authenticator (enforces step-up and last-factor policy).
- `GET /services/auth/mfa/passkeys` — List enrolled passkeys (`PasskeyListResponse`) and whether removing the last passkey is permitted.
- `POST /services/auth/mfa/passkeys/register/start` — Begin passkey registration (`PasskeyOptionsRequest`), returning `challengeTxId` and WebAuthn creation options.
- `POST /services/auth/mfa/passkeys/register/finish` — Verify passkey attestation (`PasskeyRegisterFinishRequest`), save the credential, and return one-time recovery codes when first enrolling MFA.
- `PUT /services/auth/mfa/passkeys/{passkeyId}` — Rename an enrolled passkey (`PasskeyRenameRequest`).
- `DELETE /services/auth/mfa/passkeys/{passkeyId}` — Remove an enrolled passkey (enforces step-up and last-factor policy).
- `POST /services/auth/mfa/recovery-codes/regenerate` — Invalidate prior codes and generate 10 fresh recovery codes (enforces step-up).
- `GET /services/auth/mfa/trusted-devices` — List the current user's valid trusted devices (`TrustedDeviceListResponse`: label/created/expires metadata only, plus `rememberDeviceDays`).
- `DELETE /services/auth/mfa/trusted-devices/{deviceId}` — Revoke one trusted device (enforces step-up when MFA is enrolled).
- `DELETE /services/auth/mfa/trusted-devices` — Revoke all of the current user's trusted devices (enforces step-up when MFA is enrolled).
- `GET /services/auth/mfa/sessions` — List the signed-in user's own active SSO sessions (`MySsoSessionListResponse`: metadata-only `sessions[]` summaries plus `passkeyAvailable` for the inline step-up prompt).
- `POST /services/auth/mfa/sessions/revoke-all` — Sign out everywhere for the signed-in user (enforces step-up when MFA is enrolled; returns HTTP `428` when the step-up window has lapsed).

## Audit logging & secret redaction

Authentication and MFA security events record structured entries under `AuthenticationErrorCodes` (`1005`–`1018`, including MFA challenge success/failure, lockouts, factor enrollment/removal, recovery code consumption/regeneration, policy blocks, password resets, admin break-glass recoveries, session version invalidations, and trusted-device issuance/revocation — device id only, never token material). `AuditRedactor` automatically scrubs `otpauth://` URIs, Base32 shared secrets, recovery codes, and verification query parameters before writing audit logs.

### SSO and SCIM audit events

SSO configuration, account linking, just-in-time provisioning, and SCIM provisioning mutations also write structured audit entries, under the dedicated **`SSO`** and **`SCIM`** audit modules. Review them in **Admin → System Tools → Security Audit Log** using the **SSO events** and **SCIM events** quick-filter presets, or by filtering on the module code directly.

- **SSO (`SSO-2001`–`SSO-2012`):** identity provider **created / updated / deleted** (including SAML metadata import), **secret rotated** (a new client secret or signing key supplied for an existing provider — the detail records only `secretChanged=true`, never the secret), **SAML metadata refreshed / refresh failed** (`SSO-2009` / `SSO-2010`) for both manual refreshes and the scheduled background refresher — the detail records only the trigger (`manual`/`scheduled`) and a sanitized, host-only error on failure, never the metadata document or credentials — **account linked / unlinked** (provider plus a short SHA-256 digest of the external subject — the raw subject is never recorded; admin-initiated force-unlinks record the acting administrator as `actor` and `admin=true` in the detail), **JIT provisioned** (a new CMS account created at first sign-in), **role sync** (claim-driven role changes for an existing account, with added/removed role names), and **IdP-initiated SAML login** (`SSO-2011`, recorded with `mode=idp-initiated` in the detail so unsolicited sign-ins are distinguishable from SP-initiated ones). Configuration events carry the provider type, enabled flag, login policy (`SSO_ONLY` / hybrid), break-glass flag, JIT flag, SSO role sync mode (`ADDITIVE` / `AUTHORITATIVE`), the metadata refresh interval (`0` = manual only), and the `allowIdpInitiated` flag in the redacted detail. Administrator-forced SSO sign-outs are recorded as **sessions revoked** (`SSO-2012`, counts only — never subjects or session identifiers). Self-service **sign out everywhere** is recorded under the same `SSO-2012` code with the signed-in user as both `actor` and `target` and `selfService=true` in the detail (counts only). Single-session revocations (self-service and Admin) are also recorded under `SSO-2012` with `singleSession=true` and counts only (`registrationsRemoved=1 localSessionsTerminated=<n>` — never the handle, provider, subject, or session identifiers). Provider-scoped emergency kill switches are recorded as **provider sessions revoked** (`SSO-2014`), with the provider id as `target` and counts only in the detail (`registrationsRemoved`, `affectedUsers`, `localSessionsTerminated`, `pendingLoginTxCancelled`) — never user names, subjects, or session identifiers.
- **SCIM admin (`SCIM-3001`–`SCIM-3008`):** provisioning **enabled / disabled**, named bearer token **created / revoked / updated (metadata edit) / rotated** (`SCIM-3007` / `SCIM-3008`, recording the token id, name, scopes, expiry, and rotation overlap minutes), and **scope denial** (`SCIM-3006`, `ACCESS_DENIED`/failure when a valid token lacks the endpoint's scope). Token events record only the non-secret token id, name, scopes, expiry, and timestamps — never the token value or its stored hash; `SCIM-3005` (previous overlap token revoked) is retained for historical audit records.
- **SCIM provisioning (`SCIM-3101`–`SCIM-3203`):** user **created / updated (including deactivation) / deleted**, **deactivated-user reactivation** (`SCIM-3104`, recorded with the acting administrator as `actor` when an Administrator clears a stale deactivation entry — see **Deactivated users** below), and group **created / membership-synchronized / deleted**, attributed to the `scim` integration identity. Details carry active flags, role names, member counts, and whether an external ID was present — never passwords, bearer tokens, or external ID values.

Raw secrets, bearer tokens, token hashes, private keys, certificates, SAML assertions, ID tokens, claim values, and user passwords never appear in audit records. The audit redactor additionally scrubs credential-like patterns from every field before an entry is written to `server.log` or the durable audit store.

## Password policy and constant-time verification

Percussion CMS enforces a shared password policy across internal user creation, admin password updates, self-service password changes (**My profile → Security**), and password reset (`/auth/reset-password`):

- **Length requirements (`auth.password.minLength`):** Defaults to `12` characters and is clamped to the allowed range `8`–`150` with a maximum length of `150` characters. Admins see the active minimum in **Admin → System Tools → Auth & MFA Readiness**, and reset screens read the effective bounds from server configuration.
- **Constant-time password digest comparison:** Internal password verification compares PBKDF2-HMAC-SHA512 password digests using constant-time byte comparison (`MessageDigest.isEqual`) with malformed Base64 and minimum-length guards.
- **Multi-session revocation:** Self-service password changes and resets increment the account's `SESSION_VERSION` in `PSX_ACCOUNT_SECURITY` and invalidate existing sessions for that user via `PSUserSessionManager` while keeping the active self-service session current when changing a password from **My profile → Security**.

## Forgot Password and self-service password reset

The sign-in page provides a **Forgot password?** link (`/auth/forgot-password`):

- **Enumeration-safe lookup & directory guidance:** Submitting a username or verified email address via `POST /auth/forgot-password` always returns the same generic acknowledgment regardless of whether the account exists or holds a verified email. If the matched account is directory/SSO-managed with a verified email, Percussion sends identity-provider guidance instead of a local password reset token.
- **Scanner-safe confirmation flow:** `GET /auth/reset-password?token=...` renders the new-password form without consuming the token, protecting links from email security scanners. `POST /auth/reset-password` validates the submitted password against the active password policy **before** atomically consuming the single-use hashed reset token, updates the internal password, invalidates existing sessions via `SESSION_VERSION`, preserves enrolled MFA factors (so password resets never bypass MFA), and logs `PASSWORD_RESET_EVENT` (`1015`).

## End-user authentication screens

The authentication pages under `/auth/*` are scanner-safe: opening a link from email never
consumes the token or posts the request until you explicitly submit the form.

### MFA Setup (`/auth/setup`)

When MFA is required for your account (`auth.mfa.mode=required` or your role/user is in
`auth.mfa.requiredCohorts`) and you have no enrolled factor, signing in redirects to
**Set up two-step verification** instead of issuing an application session.

1. If the setup session is missing or expired, the page shows **Your setup session has expired
   or is invalid. Return to sign in to start again.** and the **Back to sign in** link, with no
   enrollment controls. Sign in again to receive a fresh setup session.
2. When your browser supports WebAuthn, choose the **Authenticator app** (default) or
   **Passkey** tab. When WebAuthn is not supported, the tab bar is hidden and only the
   **Authenticator app** (TOTP) setup is shown: passkey enrollment is unavailable in that
   browser, but TOTP enrollment remains available.
3. Authenticator app:
   - The page prepares a QR code and a **Manual setup key** (showing **Preparing authenticator
     setup…** while loading). If the setup request fails, the server message is shown and a
     **Try again** button retries the request.
   - Scan the QR code with your authenticator app, or copy the manual key with **Copy setup
     key** (**Copied** confirms the clipboard write).
   - Enter the authenticator's **6-digit verification code** and click **Verify and activate**
     (**Activating…** while pending).
   - Errors stay inline on the form: a blank code shows **Enter a verification code.**; a
     rejected or expired code shows the server message, or **Verification failed. Check your
     code and try again.** when no message is returned. Correct the code and resubmit.
4. Passkey:
   - Optionally enter a **Passkey name** (for example, a laptop or security key), then click
     **Register passkey** (**Follow your browser prompt…** while the browser prompt is open).
   - Cancelling or rejecting the browser prompt shows **Passkey verification was cancelled or
     failed. Try again or use a verification code.**; server-side failures show the server
     error message. Retry the registration or switch back to the authenticator tab.
5. After either method succeeds, **Save your recovery codes** lists the one-time recovery
   codes. Copy them with **Copy recovery codes** (**Copied** confirms), download them with
   **Download (.txt)**, then click **Continue to Percussion CMS** (the page follows the
   validated server redirect URL, or the default application URL when none is supplied). The
   codes are shown only once; store them offline.
6. Clicking **Cancel sign-in** cancels the pending setup transaction and returns to the sign-in
   page (even if the cancel request fails).

### Reset Password (`/auth/reset-password?token=...`)

The password reset email link opens **Reset your password**. The page does not consume the
token until you submit a new password.

1. If the link has no token, the page shows **No password reset token was provided in this
   link.** and no form. Request a new reset email from **Forgot password?**.
2. Enter **New password** and **Confirm new password**. The hint under the field shows the
   active bounds (**Use N to M characters.**), where the minimum comes from
   `auth.password.minLength` (clamped to `8`–`150`) and the maximum defaults to `150`.
3. Inline validation runs before any request is sent and clears as you edit:
   - Blank password or confirmation: **Enter a new password.**
   - Too short: **Password must be at least N characters long.**
   - Too long: **Password must be at most N characters long.**
   - Mismatch: **Passwords do not match.**
4. Click **Reset password** (**Resetting password…** disables the fields and button while the
   request runs). On success the form is replaced by the server confirmation message and all
   existing sessions are signed out.
5. Failure states keep you on the form with an inline alert: an invalid, expired, or already
   used link shows the server message, or **Unable to reset your password. Request a new link
   and try again.** when the server returns no message or the network request fails.
6. Use **Back to sign in** to return to the sign-in page without changing your password.

### Verify Email (`/auth/verify-email?token=...`)

Opening the verification link shows **Confirm your email address**. The page never posts
automatically, so email link scanners cannot consume the token.

1. If the link has no token, the page shows **No verification token was provided in this
   link.** and no confirmation button.
2. Click **Confirm email address** (**Verifying…** disables the button while the request
   runs) to submit the token.
3. On success the server's confirmation message replaces the button.
4. Failure states keep the button visible so you can retry: an invalid or expired link shows
   the server message, or **Unable to verify your email address. Request a new link from your
   profile.** when the server returns no message or the network request fails. You can request
   a fresh verification email from **My profile → Account**.
5. Use **Back to sign in** to return to the sign-in page.

## Admin break-glass MFA recovery and last-administrator lockout runbook

Administrators can assist locked-out human accounts from **Admin → System Tools → Auth & MFA Readiness → Break-glass MFA recovery** or `POST /services/auth/admin/recovery` (`AdminRecoveryRequest` / `AdminRecoveryResponse`):

- **Mandatory guardrails:** Only users in the `Admin` role can initiate recovery, administrators cannot self-recover, MFA-enrolled admins must have a current step-up verification within `auth.mfa.stepUpWindowMinutes` (REST returns HTTP `428` `STEP_UP_REQUIRED` and prompts inline before retrying), and every request requires an identity verification note of at least `10` characters recorded under `ADMIN_RECOVERY_EVENT` (`1016`).
- **Recovery link vs. immediate MFA reset:**
  - **Emailed recovery link (default):** Sends a scanner-safe confirmation link (`/auth/admin-recovery?token=...`, TTL `auth.token.adminBreakGlassTtlMinutes`, default `60` minutes) to the user's verified email address. Clicking **Confirm MFA recovery** on the confirmation page (`POST /auth/admin-recovery`) clears TOTP, passkeys, and recovery codes, increments `SESSION_VERSION`, and ends existing sessions.
  - **Immediate reset (`resetImmediately=true`):** Immediately removes the target user's TOTP, passkey, and recovery code credentials and bumps `SESSION_VERSION` without waiting for email link redemption (useful when the user also lost access to their verified inbox). Users whose policy requires MFA are guided through `/auth/setup` on their next sign-in.

### Last-administrator MFA lockout runbook

If **every** account with the `Admin` role has lost access to all enrolled authenticators, passkeys, and offline recovery codes:

1. **Confirm authorization and maintenance window** on the CMS application server host before touching server configuration or database tables.
2. **Release MFA enforcement for recovery:**
   - Either set `auth.mfa.mode=optional` (or remove the locked-out administrator from `auth.mfa.requiredCohorts`) in `rxconfig/Server/server.properties`, **or**
   - Using authorized database maintenance tooling, remove only the locked-out administrator's credential rows from `PSX_MFA_TOTP`, `PSX_MFA_PASSKEY`, and `PSX_MFA_RECOVERY_CODE` and increment `SESSION_VERSION` for that user in `PSX_ACCOUNT_SECURITY`, capturing an internal change/audit ticket.
3. **Restart the CMS server** (`PercussionServer`) if `server.properties` was modified so configuration changes take effect.
4. **Sign in as the recovered administrator**, immediately enroll a fresh TOTP authenticator or passkey under **My profile → Security**, record the newly generated one-time recovery codes offline, and ensure a second break-glass administrator account also has enrolled MFA and offline recovery codes.
5. **Restore strict policy:** Revert `auth.mfa.mode` (for example `required` or `cohort`) in `rxconfig/Server/server.properties`, restart `PercussionServer` if changed, and verify readiness under **Admin → System Tools → Auth & MFA Readiness**.

## The Auth & MFA Readiness panel

The readiness report is rendered by the **AuthReadinessPanel** in the modern admin UI, under
**Admin → System Tools → Auth & MFA Readiness**. System Tools carries five tabs — Security Audit,
Doctor, Variant Migration, Auth & MFA Readiness, and Server Console — and deep links select the
Auth & MFA Readiness tab with the `auth-readiness` tool parameter. The panel requires the **Admin**
role: signing in as a non-admin shows a forbidden-error banner instead of the report, and an
expired session redirects to sign-in. A **Refresh** button reloads the report from the server.

At the top, eight summary cards report the overall status (`PASS`, `WARN`, or `FAIL`), the MFA
mode, the password-policy minimum length, the cluster key fingerprint, and four account counts:
total accounts, ready accounts, MFA-enrolled accounts, and accounts with at least one email issue
(missing + malformed + duplicate + unverified).

### Infrastructure prerequisites

The **Infrastructure prerequisites** table lists one row per check with a status badge, a short
summary, and a remediation hint when the check is not passing. The checks are `AUTH_MAIL`,
`PUBLIC_BASE_URL`, `WEBAUTHN_CONFIG`, `WEBAUTHN_TRUST_ANCHORS`, `MFA_MODE`, `PASSWORD_POLICY`,
`ENCRYPTION_KEY`, `AUTH_SCHEMA`, `SSO_SAML_CERTIFICATE`, `SSO_SAML_SP_CERTIFICATE`,
`SSO_SAML_METADATA_REFRESH`, `SSO_OIDC_CONFIGURATION`, `SSO_OIDC_SP_CERTIFICATE`,
`SSO_SCIM_TOKEN`, `SSO_ACCOUNT_LINKS`, `SSO_IDP_CONFIG_STORAGE`, and `SSO_SCIM_STORAGE` (see
**Rollout policy** and **Dedicated synchronous auth mail** above for the underlying
`server.properties` keys).

**WebAuthn attestation and trust-anchor health (#9840).** `WEBAUTHN_TRUST_ANCHORS` validates the
passkey attestation policy, AAGUID policy lists, trust-anchor keystore, and FIDO MDS settings in
`server.properties`. An `auth.webauthn.attestation` value other than `none` or `direct`, a malformed
AAGUID entry in `auth.webauthn.allowedAaguids` / `auth.webauthn.blockedAaguids`, or an allowlist
whose every entry is also blocked (blocked AAGUIDs always win, so no authenticator could register)
is `FAIL`. `auth.webauthn.attestation=direct` with no trust anchors configured at all is `WARN`,
because certificate-based attestation registrations are rejected until a trust-anchor keystore or
FIDO MDS metadata is configured. A configured trust-anchor keystore that is missing, unreadable
(including a wrong `keystorePassword`), empty, or contains only expired certificates is `FAIL`; a
mixed store with at least one valid certificate, or any certificate expiring within 30 days, is
`WARN`. A configured `auth.webauthn.trustAnchors.mdsMetadataUrl` that is not `https://`, a
missing/unreadable/expired `mdsRootCertificatePath`, or an out-of-range `mdsCacheMinutes` is `FAIL`,
and an MDS root expiring within 30 days (or a root path configured without a metadata URL) is
`WARN`. The check never fetches the MDS BLOB and is secret-free: the keystore password and
certificate material never appear in the readiness JSON, panel, logs, or exported reports; summaries
carry setting names, counts, paths, and expiry instants only.

**SSO provider health (#9276).** The SAML and OIDC SSO checks summarize every *enabled* identity provider;
disabled providers are ignored, and with no enabled providers of a type the check passes with a
"no enabled providers" summary. `SSO_SAML_CERTIFICATE` evaluates the trusted IdP signing
certificates (the primary certificate plus any additional rollover certificates) of each enabled
SAML provider: `FAIL` when a provider has no currently valid certificate (none configured, all
expired, or all unparseable as X.509), and `WARN` when a still-valid provider carries an expired
or unparseable certificate, a certificate expiring within 30 days, or — during multi-certificate
rollover — only one valid certificate remaining. `SSO_SAML_SP_CERTIFICATE` evaluates the optional
SAML **SP** signing and encryption keypairs configured on each enabled SAML provider — primary and
staged secondary certificates are checked separately and named by role (`primary signing`,
`secondary signing`, `primary encryption`, `secondary encryption`) — using the same 30-day window:
an expired SP certificate is `FAIL`, while an expiring or unparseable SP certificate is `WARN`.
`SSO_SAML_METADATA_REFRESH` evaluates the persisted SAML metadata refresh state for enabled
providers that configure a metadata URL: a recorded refresh error is `WARN`, and when a positive
refresh interval is scheduled a schedule that has never succeeded, carries an unreadable
last-refresh timestamp, or is overdue beyond its interval plus the hourly refresher tick grace is
`WARN`. Manual-only providers with no recorded refresh error pass.
`SSO_OIDC_CONFIGURATION` reports enabled OIDC
providers missing `issuer`, `authorizationEndpoint`, `tokenEndpoint`, or `jwksUri`: a missing
issuer is `FAIL` (sign-in cannot discover anything without it), while missing endpoints with an
issuer present is `WARN` because sign-in discovers those endpoints from the issuer at runtime —
run **OIDC discovery auto-import / refresh** for the provider to populate the stored endpoints.
`SSO_OIDC_SP_CERTIFICATE` evaluates the optional OIDC **SP signing** keypairs configured on each
enabled OIDC provider — primary and staged secondary certificates are checked separately and
named by role (`primary signing`, `secondary signing`) — using the same 30-day window: an
expired OIDC SP signing certificate is `FAIL`, while an expiring or unparseable one is `WARN`.
Providers using a client secret with no SP signing pair contribute nothing.
Below the table, the **SSO provider health** section repeats the guidance in localized text and
offers an **Open SSO Providers** action that switches to the SSO Providers tab, where metadata
refresh, certificate replacement, discovery refresh, and provider retest actions live. Health
evaluation is read-only: it never contacts the IdP and never surfaces secrets or certificate
material — summaries name providers and expiry instants only.

**SCIM bearer token expiry (#9433).** `SSO_SCIM_TOKEN` summarizes the configured SCIM
provisioning bearer tokens (see **SCIM 2.0 provisioning** below). Disabled provisioning, no
configured tokens, and tokens that never expire (blank expiry) are `PASS`. When provisioning is
enabled, an expired token — or one whose persisted expiry cannot be parsed (authentication fails
closed on it) — is `FAIL`, and a token expiring within 30 days is `WARN`. A legacy
`previousTokenHash` overlap token migrated from a pre-named-token config keeps its overlap
deadline as its expiry, so a closing overlap grace window is reported in the same 30-day `WARN`
window (and as `FAIL` once the grace deadline passes). Below the table, the **SSO provider health**
section shows the localized SCIM hint and the **Open SSO Providers** action switches to the SSO
Providers tab, where **SCIM Provisioning** lets you create a replacement token, revoke tokens that
are no longer used, or delete the old one. The check is secret-free: summaries carry token counts
and expiry instants only — never token values, hashes, names, or scopes.

**HA storage checks (#9706, #9798).** Three checks report whether SSO state is shared across
cluster nodes:

- `SSO_ACCOUNT_LINKS` — **SSO Account Links (HA Storage)**: `PASS` when explicit user-to-IdP
  links are stored in the shared database (`PSX_SSO_ACCOUNT_LINK`) and the one-time legacy
  import is recorded; `WARN` while the legacy node-local `rxconfig/SsoIdp/account-links.json`
  registry is in use, while the legacy import has not run yet, or when the storage status is
  unavailable. Summaries carry the link count only.
- `SSO_IDP_CONFIG_STORAGE` — **SSO IdP Configurations (HA Storage)**: `PASS` when identity-provider
  configurations are stored in the shared database (`PSX_SSO_IDP_CONFIG`) and either the one-time
  legacy import marker (`PSX_SSO_IDP_CONFIG_IMPORT`) is recorded or no legacy
  `rxconfig/SsoIdp/idp-configs.json` exists on the node (fresh installation, no migration
  required); `WARN` while the legacy registry is in use, while an existing legacy registry has
  not been imported yet (including a failed/unreadable legacy file — provider mutations stay
  blocked until it imports), or when the storage status is unavailable. Summaries carry the
  provider count only — never provider ids, endpoints, certificates, or secrets.
- `SSO_SCIM_STORAGE` — **SCIM Provisioning State (HA Storage)**: `PASS` when SCIM configuration,
  tokens, deactivations, and resource metadata are stored in the shared database tables
  (`PSX_SCIM_CONFIG` and siblings) and the legacy import marker (`PSX_SCIM_LEGACY_IMPORT`) is
  recorded; `WARN` while the legacy `rxconfig/Scim/*.json` registries are in use, while the
  legacy import has not run yet, or when the storage status is unavailable. Summaries carry the
  configured bearer-token count only — never token values, hashes, names, scopes, or deactivated
  user names.

All three checks appear in the **Infrastructure prerequisites** table and keep the **SSO provider
health** section visible even when no provider/certificate check is present.

### Send test auth email

The **Send test auth email** form sends a synchronous test message to a recipient address you
enter (an empty recipient is rejected inline before anything is sent). The result line shows the
server message together with the mail source that delivered it — the dedicated `auth.mail.*`
configuration or the workflow SMTP fallback — so a `sent` result also proves which configuration
is live. Delivery failures appear inline in red.

### Accounts requiring remediation

The accounts table lists every account that has at least one issue, with the count shown in the
heading. The filter above the table narrows the list by issue code: `MISSING_EMAIL`,
`MALFORMED_EMAIL`, `DUPLICATE_EMAIL`, `UNVERIFIED_EMAIL`, or `NO_MFA_ENROLLED` (the default `All
issues` shows every flagged account). Each row shows the user name, provider type, email address,
whether the email is verified, factor counts (`TOTP: n / Passkey: n`), and the issue codes. Factor
and recovery-code counts are matched to accounts case-insensitively, so factors recorded under a
different user-name casing (for example an identity-provider-supplied `Alice` for the CMS account
`alice`) are counted for the canonical account rather than reporting zero. When
the active filter matches nothing, the panel shows a no-issues message instead of an empty table.
The **Recover** action on a row copies that user name into the break-glass recovery form below.

### Break-glass MFA recovery form

The recovery form at the bottom of the panel is the UI for **Admin break-glass MFA recovery**
(documented above). Enter the target username and an identity verification note of at least 10
characters — shorter notes are rejected inline — optionally tick **Reset MFA immediately**, and
submit. If your step-up verification has expired, an inline step-up prompt appears first;
verifying with a passkey, TOTP code, or recovery code resubmits the recovery automatically. On
success the panel shows the server message and recovery mode and reloads the readiness report so
the account counts reflect the change.

The panel reads and writes through the Admin-only auth REST API: `GET
/services/auth/admin/readiness`, `GET /services/auth/admin/readiness/export?format=json|csv` for
report downloads, `POST /services/auth/admin/mail/test`, `POST /services/auth/admin/recovery`,
and — from the factor inspector user view — `GET`/`PUT
/services/auth/admin/users/{userName}/policy` for per-user account policy and MFA enforcement
cohort management (see **Admin passkey & MFA factor inspector** below).

### Export a readiness report

The panel header in **Admin → System Tools → Auth & MFA Readiness** offers **Download JSON** and
**Download CSV** buttons that download a point-in-time, secret-redacted readiness report for
compliance reviews or support tickets:

- **JSON export (`format=json`, default):** a `{schemaVersion, report}` envelope containing the
  same report fields as the panel (infrastructure checks, account summary counters, and accounts
  requiring remediation).
- **CSV export (`format=csv`):** an RFC 4180 table with header `section,item,field,value` — one
  row per report field, account-summary counter, infrastructure check field, and account-issue
  field. Every cell is spreadsheet-formula neutralized: a leading `=`, `+`, `-`, `@`, tab, or
  carriage return is prefixed with a single quote (`'`) so a value (such as an account name or
  email) can never execute as a formula.

Both exports are Admin-only (the UI hides the panel for non-admins and the endpoint returns HTTP
`403`), set `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`, and return a
`Content-Disposition: attachment` header with a fixed safe filename (`auth-readiness-report.json`
or `auth-readiness-report.csv`). Export generation never emits secrets, tokens, raw keys,
`otpauth://` URIs, private-key material, or credential assignments — credential-shaped text is
masked as `********` in both formats — and an unknown `format` value returns HTTP `400` only
after the Admin authorization check. The REST endpoints are `GET
/services/auth/admin/readiness/export?format=json` and `GET
/services/auth/admin/readiness/export?format=csv`; failed downloads report an inline error in the
panel.

## Running the Admin Auth & MFA Readiness check

1. Sign in as an **Admin** user and open **Admin → System Tools → Auth & MFA Readiness**.
2. Review **Infrastructure prerequisites** (`AUTH_MAIL`, `PUBLIC_BASE_URL`, `WEBAUTHN_CONFIG`,
   `WEBAUTHN_TRUST_ANCHORS`, `MFA_MODE`, `PASSWORD_POLICY`, `ENCRYPTION_KEY`, `AUTH_SCHEMA`,
   `SSO_SAML_CERTIFICATE`, `SSO_SAML_SP_CERTIFICATE`, `SSO_SAML_METADATA_REFRESH`,
   `SSO_OIDC_CONFIGURATION`, `SSO_OIDC_SP_CERTIFICATE`, `SSO_SCIM_TOKEN`, and
   `SSO_ACCOUNT_LINKS`). For any `WEBAUTHN_TRUST_ANCHORS` finding, fix the reported
   `auth.webauthn.attestation`, AAGUID list, or `auth.webauthn.trustAnchors.*` value in
   `server.properties` (or the Configuration Catalog) and re-check. For any SAML/OIDC finding, use the **SSO provider health** section's
   **Open SSO Providers** action to refresh IdP metadata, replace expiring certificates (keeping
   at least two valid during rollover), replace or promote SP signing/encryption keypairs,
   refresh stale or failed SAML metadata, or run OIDC discovery refresh, then re-check readiness.
   For a SCIM token finding, open **SSO Providers → SCIM Provisioning**, create a replacement
   token to hand to the identity provider, then revoke the expiring or expired token and
   re-check readiness.
3. Use **Send test auth email** to verify synchronous SMTP delivery to an administrator inbox.
4. Filter **Accounts requiring remediation** (`MISSING_EMAIL`, `MALFORMED_EMAIL`,
   `DUPLICATE_EMAIL`, `UNVERIFIED_EMAIL`, `NO_MFA_ENROLLED`) and resolve email hygiene before
   moving `auth.mfa.mode` to `required`.

## Pilot cohort rollout and audited rollback procedure

Move deployments from optional mode to universal enforcement in controlled stages so existing automation and un-onboarded editors are never locked out unexpectedly:

1. **Stage 0 — Baseline & remediation (`auth.mfa.mode=optional`):**
   - Verify synchronous SMTP test delivery, canonical HTTPS `auth.publicBaseUrl`, valid `auth.webauthn.rpId` / `allowedOrigins`, and identical **Cluster key fingerprint** values across all CMS cluster nodes.
   - Remediate `MISSING_EMAIL`, `MALFORMED_EMAIL`, `DUPLICATE_EMAIL`, and `UNVERIFIED_EMAIL` accounts in **Admin → System Tools → Auth & MFA Readiness**.
   - Tag unattended publishing/integration accounts under `NON_INTERACTIVE_SERVICE` (`PSX_ACCOUNT_SECURITY.ACCOUNT_POLICY`), keeping human operators on `INTERACTIVE_MFA_REQUIRED` (or `SSO_EXTERNAL_MFA` only where upstream IdP MFA is guaranteed).
   - Ensure **at least two** administrator accounts have enrolled MFA and stored offline recovery codes before turning on enforcement.
2. **Stage 1 — Pilot cohort enforcement (`auth.mfa.mode=cohort`):**
   - Set `auth.mfa.mode=cohort` and `auth.mfa.requiredCohorts=<cohort-or-role-list>` in `rxconfig/Server/server.properties` (matches case-insensitively against `PSX_ACCOUNT_SECURITY.MFA_ENFORCEMENT_COHORT`, CMS role names such as `Admin`, or explicit usernames).
   - Restart `PercussionServer` and validate interactive browser sign-in (`/auth/setup` mandatory enrollment for unenrolled pilot users, `/auth/challenge` TOTP + passkey + recovery code sign-in for enrolled users), inline step-up (`428`), `HTTP 403` denial of Basic Auth / `sys_use_basic_auth` and SOAP password-only logins for enforced human accounts, and **Admin break-glass recovery**.
3. **Stage 2 — Global interactive enforcement (`auth.mfa.mode=required`):**
   - Once pilot cohorts reach `PASS` readiness coverage and support procedures are validated, set `auth.mfa.mode=required` in `rxconfig/Server/server.properties` and restart `PercussionServer`.
4. **Non-destructive rollback (`optional`, `disabled`, or `off`):**
   - Setting `auth.mfa.mode=optional` lets unenrolled users sign in normally while **keeping MFA active for users who already enrolled**.
   - Setting `auth.mfa.mode=disabled` (or `off`) suspends interactive MFA challenges and re-allows non-interactive Basic/SOAP channels temporarily during an emergency **without deleting** `PSX_MFA_TOTP`, `PSX_MFA_PASSKEY`, or `PSX_MFA_RECOVERY_CODE` rows.
   - Restart `PercussionServer` after changing `server.properties`, review `PSX_SYSTEM_AUDIT_LOG` (`AuthenticationErrorCodes` `1005`–`1016`) to investigate any incident, and restore `cohort` or `required` once remediated.

## SSO identity providers (OIDC & SAML 2.0 configuration)

Administrators configure external identity providers under **Admin → SSO Providers**. Each
provider is an OpenID Connect (OIDC) or SAML 2.0 configuration stored in the shared database
(`PSX_SSO_IDP_CONFIG`) in clustered production — on single-node/test deployments without the
database store bean, or before the schema upgrade is applied, the legacy node-local registry
(`rxconfig/SsoIdp/idp-configs.json`) remains the fallback (see
[HA / clustered SSO state](#ha--clustered-sso-state-saml-replay-records-pending-logins-session-registries-revocations-and-single-logout)).
The **Admin** role is required for every read and write.

| Field | Applies to | Purpose |
|---|---|---|
| Provider ID | both | Stable key (letters, digits, dash, underscore, dot). Cannot change type afterwards — delete and recreate to switch protocol. |
| Enabled for sign-in | both | Disabled providers are saved but not offered at sign-in. New providers start disabled. |
| Login Policy | both | `Hybrid` keeps local password sign-in; `SSO only` hides local passwords for the SSO population. |
| Allow break-glass local admin sign-in | both | When on (default), local admin sign-in always remains available so an IdP outage or misconfiguration cannot lock administrators out. |
| Provision new users on first SSO sign-in (JIT) | both | Create CMS accounts automatically on first successful SSO sign-in. |
| SSO Role Sync Mode | both | How sign-in reconciles an existing user's CMS roles with the roles mapped from the current IdP claims. **Additive** (default) only adds mapped roles. **Authoritative** also revokes mapped roles the user no longer gets from the IdP — see [SSO role sync modes](#sso-role-sync-modes-additive-and-authoritative). |
| Display Order | both | Optional whole number (`displayOrder`) controlling where the provider appears in the Admin provider list and among the sign-in page buttons: providers with a value come first, lowest first; providers without one follow in Provider ID order, and ties break by Provider ID. Blank/unset means unordered — existing providers keep their historical Provider ID order until an order is configured, and clearing the field on save removes any stored order. Negative values simply sort before positive ones. |
| Issuer URL, Client ID, Client Secret, Scopes | OIDC | Issuer and client ID are required; the client secret is required when creating a provider **unless** the provider uses `private_key_jwt` (explicitly, or under **Automatic** with a complete SP signing keypair — see [OIDC `private_key_jwt` client authentication](#oidc-private_key_jwt-client-authentication)). The client secret is **write-only** — it is encrypted at rest with the cluster encryption key, never returned by the API or shown in the UI, and blank-on-edit keeps the stored secret. |
| Token Endpoint Auth Method | OIDC | How client credentials are presented at the token endpoint: **Automatic (from discovery)** (default), **Client secret (HTTP Basic header)** (`client_secret_basic`), **Client secret (form body)** (`client_secret_post`), or **Private key JWT** (`private_key_jwt`, RFC 7523 — no shared secret is sent; a short-lived client assertion is signed with the SP signing keypair). An explicit non-Automatic choice always wins over discovery metadata — including when explicit endpoint overrides skip discovery. Set this explicitly for IdPs that require Basic authentication but whose discovery metadata is unavailable or omits `token_endpoint_auth_methods_supported`. |
| SP Signing Certificate, SP Signing Private Key | OIDC (`private_key_jwt`) | Signing keypair used to sign `private_key_jwt` client assertions (the same pair SAML providers use for request signing). Supplied together; the certificate is public and returned on read for IdP registration, the private key is **write-only**, encrypted at rest, never returned, and blank-on-edit keeps the stored key (RSA PKCS#8/PKCS#1 or EC P-256/P-384/P-521 PKCS#8). The certificate and private-key fields are shown in the form only when **Private key JWT** is selected. To remove the pair, switch the **Token Endpoint Auth Method** to a client-secret method (with a client secret stored) and tick **Clear the SP signing keypair on save** in the same edit — the clear checkbox is shown while editing whenever a stored pair exists, regardless of the selected auth method, so the switch and the tick can be made in either order; the save is rejected while the effective token-endpoint auth method is `private_key_jwt`, so a clear cannot silently strand the provider without usable credentials. Via the provider API, `clearSigningKeypair: true` is the same write-only instruction and is never returned on read. When editing a saved OIDC provider that has a certificate, the form also shows the public SP JWKS URL (copyable, for JWKS-URI IdP registration) and **Download SP JWKS (JSON)** / **Download signing certificate (PEM)** buttons built from the saved certificate only — see [OIDC `private_key_jwt` client authentication](#oidc-private_key_jwt-client-authentication). |
| UserInfo Endpoint | OIDC | Optional override for the OpenID Connect **UserInfo** endpoint. When blank, the `userinfo_endpoint` from provider discovery is used. At sign-in the endpoint is called only when the verified ID token lacks a claim sign-in needs (see [UserInfo fallback](#userinfo-fallback-for-missing-id-token-claims)); it must share the issuer's origin (`https`, or loopback `http` for mock IdPs) or the fallback is skipped. |
| IdP Entity ID, IdP SSO URL, IdP SLO URL, IdP Signing Certificate, Additional IdP Signing Certificates | SAML | Entity ID and SSO URL are required, as is at least one trusted IdP signing certificate: the primary certificate, or an entry under **Additional IdP Signing Certificates** for rollover. The SP signing certificate and private key must be supplied together; the private key is likewise write-only and encrypted at rest. To remove the primary pair entirely (for example when retiring request signing), tick **Clear the SP signing keypair on save** — signing is optional, so a cleared pair (both halves together) saves cleanly and never affects the encryption or secondary keypairs; via the provider API use `clearSigningKeypair: true`, which is write-only and never returned on read. Clearing the fields alone is a half-pair error rather than a silent removal. |
| IdP SSO Binding, IdP SLO Binding | SAML | **HTTP-Redirect** or **HTTP-POST** binding of the configured IdP SingleSignOnService / SingleLogoutService endpoint, chosen manually in the Admin form for hand-configured providers (no metadata import needed) and prefilled from IdP metadata when imported. The selection is stored with its endpoint URL, survives edits, and reloads in the form; a binding without its URL is treated as absent (clearing the optional SLO URL removes its binding). An unset binding defaults to HTTP-Redirect. Via the provider API these are `ssoServiceBinding` / `sloServiceBinding` (`redirect` or `post`). |
| SP Encryption Certificate, SP Encryption Private Key | SAML | Optional pair, supplied together (an RSA key pair whose private key matches the certificate). The certificate is published in the SP metadata as an `encryption` KeyDescriptor so the IdP can encrypt assertions to it; the private key is write-only, encrypted at rest, never returned, and blank-on-edit keeps the stored key. To remove the pair, tick **Clear the SP encryption keypair on save** — clearing the fields alone is rejected as a half-pair rather than silently dropping the stored key. See [SAML 2.0 Service Provider sign-in](#saml-20-service-provider-sign-in). |
| NameID Format, Force authentication (ForceAuthn), Required AuthnContext ClassRef | SAML | Optional SAML 2.0 protocol choices, all blank/off by default so existing providers keep their current behavior. **NameID Format** chooses the standard nameid-format URN requested in the AuthnRequest and advertised in the SP metadata (blank = `unspecified`); the `transient` format is offered only together with a **Stable Attribute** (see below) — in the Admin form the transient option stays disabled while the Stable Attribute field is blank, and the server rejects the combination on save. **Force authentication** adds `ForceAuthn="true"` to the AuthnRequest so the IdP re-authenticates the user even with an existing IdP session. **Required AuthnContext ClassRef** sends a `RequestedAuthnContext` (exact match) and rejects assertions whose authentication context does not match it. See [SAML 2.0 Service Provider sign-in](#saml-20-service-provider-sign-in). |
| Allow IdP-initiated SSO (`allowIdpInitiated`) | SAML | Off by default. When on, this provider also accepts **unsolicited** SAML responses posted directly by the IdP (for example from an IdP app tile) with no pending SP sign-in request, after the same signature, Issuer, Audience, Recipient, validity-window, and replay validation as SP-initiated sign-in; assertions carrying any `InResponseTo` value are still rejected without a matching live request. The Admin form shows a security warning while the toggle is on. Only enablement for a trusted IdP is supported — see [IdP-initiated sign-in](#saml-20-service-provider-sign-in). On update via the provider API, omit the field to keep the stored value or send `false` to disable it again; OIDC providers drop it. |
| Stable Attribute (`stableAttribute`) | SAML | Optional SAML attribute name carrying a stable authenticated account identifier (for example `uid` or `employeeNumber`), resolved before NameID and account-link mapping. The assertion must carry exactly one usable value (missing or ambiguous values fail sign-in with no session); the value selects the linked CMS account, names a first-time JIT account, or matches an existing CMS user, and links are recorded under it. Ephemeral per-login NameIDs therefore never become CMS user names or link keys, which is why the `transient` NameID format requires a Stable Attribute: with one configured, account selection uses it instead of the ephemeral NameID (the AuthnRequest omits `AllowCreate` for transient, as SAML Errata E14 requires). Email attributes (`email`, `mail`, and the standard OID/WS-Federation email URIs) are rejected on save and at sign-in because email attributes never select a CMS user. Blank/absent on a new provider keeps the historical NameID mapping; on update via the provider API (`PUT /services/sso/idp-configs/{providerId}`), omit the field to keep the stored value or send it blank to clear it — never clear it while the NameID format is `transient`. In the Admin form the field sits under **NameID Format**, is prefilled from the stored provider, and blanking it clears the stored value. See [SAML 2.0 Service Provider sign-in](#saml-20-service-provider-sign-in). |
| Secondary SP Signing Certificate / Private Key, Secondary SP Encryption Certificate / Private Key | SAML; signing pair also OIDC | Optional staged keypairs for SP key rollover, each supplied together like its primary counterpart. For SAML, the secondary **certificates** are public and are published in the SP metadata as additional signing/encryption `KeyDescriptor` entries (in addition to the primary certificates), so the IdP can trust — and, for encryption, encrypt to — the new keys before rollover. For **OIDC `private_key_jwt`** providers only the secondary **signing** pair applies: the form shows it next to the primary pair when **Private key JWT** is selected, and the secondary certificate is published in the SP JWKS document (both the Admin download and the public JWKS URL) as an additional public key with its own `kid` thumbprint, so the IdP can register the new key before rollover; **Download secondary SP signing certificate (PEM)** (or `GET /{id}/sp-signing-certificate?role=secondary`) downloads it for certificate-upload registration. When a staged pair is stored, the edit form also offers **Promote to primary** (with a confirmation dialog and recent-MFA step-up retry on `428`), which atomically swaps the staged certificate and encrypted private key into the primary slot and clears the secondary slot without re-uploading the private key (`POST /{id}/signing-keypair/promote` and `POST /{id}/encryption-keypair/promote`; Admin-only, `409` when no secondary pair is staged, audit event `SSO-2013`). The secondary **private keys** are write-only, encrypted at rest, never returned, and blank-on-edit keeps the stored key; tick **Clear the secondary SP signing/encryption keypair on save** to remove a staged pair deliberately. During SAML rollover the IdP may encrypt assertions to either published encryption certificate and the server decrypts with either private key. See [SAML 2.0 Service Provider sign-in](#saml-20-service-provider-sign-in) and [OIDC `private_key_jwt` client authentication](#oidc-private_key_jwt-client-authentication). |
| IdP Metadata URL, Metadata Refresh Interval | SAML | Optional persisted metadata document URL (`metadataUrl`, absolute `https`, loopback `http` only for mock IdPs, no embedded credentials) and refresh interval in hours (`metadataRefreshIntervalHours`, `0` = manual only, otherwise `1`–`720`). A successful manual refresh stores the URL it used; with a positive interval the server re-fetches it in the background (hourly due check, same SSRF/timeout/size bounds as manual refresh) so certificate rollovers apply automatically, keeping the active certificates on transient failures. The form shows the server-maintained last successful refresh time and last sanitized error. See **Scheduled SAML metadata refresh** below. |
| Claim Role Mappings | both | External claim/attribute → CMS role rules (for example IdP `groups` value `cms-editors` → CMS role `Editor`). An empty external value matches any value for that claim. |
| Username Claim, Email Claim, Groups Claim | OIDC | Optional claim-name overrides for IdPs that do not assert the standard claim names (for example `upn`, `mail`, or `memberOf`). All three are optional: leaving a field blank keeps the historical defaults — user name from `preferred_username`, email from `email`, groups from `groups`. A configured username claim is tried first and sign-in then falls through to the default chain; the email claim is used only when `email_verified` is boolean `true`, exactly as with the default `email` claim. The groups claim names the claim whose values the dry-run preview reports; role granting always stays claim-role-mapping driven. |
| OIDC Prompt | OIDC | Optional `prompt` parameter sent on the authorization request: a space-separated combination of `none`, `login`, `consent`, and `select_account` (`none` cannot be combined with other values). Use `login` to force a fresh IdP sign-in (step-up), `consent` to re-prompt for consent, or `select_account` to let the user pick an account. Blank sends no `prompt` parameter. |
| Requested acr Values | OIDC | Optional `acr_values` requested on the authorization request (space-separated authentication context class references your IdP supports, for example `phr` or a URN). The IdP is asked — but not required by CMS — to satisfy them. Blank sends no `acr_values` parameter. |
| Required acr Values | OIDC | Optional enforcement: when set, sign-in succeeds only if the ID token's `acr` claim is present and one of these values; a missing or mismatched `acr` fails sign-in closed with no session. Set this together with **Requested acr Values** when your policy requires a specific authentication strength (for example MFA) at this IdP. |
| OIDC Max Age (seconds) | OIDC | Optional `max_age` (whole seconds, 0–604800) sent on the authorization request, asking the IdP to re-authenticate when the user's last authentication is older than this. When set, CMS also enforces it: the ID token must carry an `auth_time` claim within `max_age` of sign-in, otherwise sign-in fails closed with no session. Blank sends no `max_age` parameter and imposes no `auth_time` requirement. |

Service URLs must use `https` (plain `http` is accepted only for `localhost` loopback mock
IdPs in development/QA), and URLs with embedded credentials are rejected. Use **Test** on a
provider row to run a local configuration check (required fields, URL shape, secret presence,
mapping sanity); that test does not contact the IdP. Use **Test Live** (dialog title
**Live Connectivity Test**, backed by `POST /{id}/test?live=true`) to additionally probe the
live IdP reachability: for OIDC providers the server fetches the discovery document
(`<issuer>/.well-known/openid-configuration`) and verifies its `issuer` matches the configured
issuer; for SAML providers it issues a plain `GET` to the configured SSO URL and reports the
HTTP status (200 and 400-to-a-bare-GET both prove the endpoint responded). The live probe is
SSRF-safe by construction: it only ever contacts the stored provider's own endpoints (you cannot
supply an arbitrary URL), requires `https` (loopback `http` only for mock IdPs), never follows
redirects, is bounded by connect/read timeouts and a response-size cap, sends no credentials, and
never echoes credential or response-body content in its result messages. For saved SAML providers,
**Download SP Metadata** on the provider row downloads this CMS's SP metadata XML
(`GET /auth/saml/{providerId}/metadata`) for import into the IdP.

**Claim mapping dry-run preview (OIDC and SAML).** Before enabling a provider — and before
switching it to **SSO only** — administrators can test how sample IdP claims or SAML assertion
attributes would map at sign-in. Open a saved provider for editing, supply the sample data, and
choose **Run Dry-Run Preview**. The preview is strictly read-only
(`POST /services/sso/idp-configs/{providerId}/claim-mapping/preview`): no users are created, no
roles are assigned, and nothing is saved or audited, so it is safe to run against
production-shaped samples. All previews evaluate the claim-role mappings and overrides exactly as
sign-in does — including using the form's current, unsaved edits.

- **OIDC providers:** paste sample claims JSON (for example the claims an IdP administrator
  exported for a test user) into **Sample Claims JSON**. The panel reports the resolved CMS user
  name and email, the values of the configured groups claim, and the matched and unmatched CMS
  roles. Blank claim overrides in the preview restore the historical defaults
  (`preferred_username`, then a verified `email`, then `sub`); an unverified email is never used
  to resolve a user name, in the preview or at sign-in.
- **SAML providers:** paste sample assertion attributes as a JSON object mapping each attribute
  name to a string or an array of strings (multi-valued attributes are supported) into **Sample
  SAML Attributes JSON**, and optionally supply a **Sample NameID**. The preview resolves the CMS
  user name the same way sign-in does — the configured **Stable Attribute**'s single usable value
  when one is set, otherwise the NameID — and reports the resolved email and display name
  (from the standard assertion attributes), the matched and unmatched CMS roles, and warnings for
  rejected outcomes (a stable attribute that is an email attribute, missing, ambiguous, or
  unusable; an opaque account selector that is not linked to a CMS account).

**SSO role sync modes (additive and authoritative).** The **SSO Role Sync Mode** field decides
how a successful sign-in reconciles a pre-provisioned user's existing CMS roles with the roles
mapped from the current IdP claims:

- **Additive (default)** — the historical behavior. Existing CMS roles are kept and any newly
  mapped roles are added. Removing a user from an IdP group never revokes a CMS role. Providers
  configured before this field existed, and saves that omit it, use Additive.
- **Authoritative** — the IdP is the authority for the roles this provider maps. When a user is
  removed from an IdP group, the corresponding mapped CMS role is revoked on their next sign-in
  (the change is recorded in the SSO audit log as a role-sync event with the added and removed
  roles). Two guardrails always apply, so an IdP misconfiguration cannot lock operators out: the
  local **Admin** role is never revoked by SSO sync (even if a mapping targets Admin and the IdP
  stops asserting it), and CMS roles that this provider does not map (local/manual assignments)
  are preserved untouched. If authoritative sync would leave the account with no CMS role at
  all, sign-in is denied and the stored roles are left unchanged instead of persisting an empty
  role set — re-add the user to a mapped group (or grant a local role) to restore access. Choose
  Authoritative only for providers whose group membership is the intended lifecycle source for
  the mapped roles; Additive remains the safe choice for shared or break-glass populations.

For both protocols, JIT-provisioned accounts also store the user's display name when the IdP
asserts one: OIDC uses the `name` claim, and SAML uses the `displayName`/`name`/`cn` attributes
listed under [SAML 2.0 Service Provider sign-in](#saml-20-service-provider-sign-in). Existing
accounts keep their stored profile attributes; display-name population happens only at JIT
creation.

**SAML certificate rollover and IdP metadata import/refresh.** When an IdP rotates its signing
certificate, add the new certificate under **Additional IdP Signing Certificates** before the IdP
switches signing keys: assertions and logout messages signed by the primary *or* any additional
certificate validate, so rollover needs no sign-out gap. Each additional certificate shows its
expiry date (derived by the server from the X.509 certificate) so a staged certificate can be
retired deliberately once the old primary is no longer used; remove the retired entry, and keep at
least one trusted certificate configured at all times. Certificates signed by an unknown key are
always rejected. For a saved SAML provider, administrators can also paste the IdP's metadata XML
into **IdP Metadata XML** and choose **Import Metadata**
(`POST /services/sso/idp-configs/{providerId}/metadata/import`), or enter an `https` metadata URL
and choose **Refresh Metadata** (`POST /services/sso/idp-configs/{providerId}/metadata/refresh`).
Import and refresh replace the provider's Entity ID, SSO URL, SLO URL, and signing certificates
from the metadata document. When the metadata publishes different SSO or SLO Locations for the
HTTP-POST and HTTP-Redirect bindings, import records the Location *and its binding* for each
service (SSO prefers POST, SLO prefers Redirect), and sign-in/sign-out use the stored endpoint
with its own binding — POST endpoints receive an auto-submitting form instead of a redirect.
Both paths parse with XXE protections (DOCTYPE/ENTITY declarations
and external entities are forbidden); refresh additionally requires an absolute `https` URL
(loopback `http` only for mock IdPs), rejects embedded credentials, never follows redirects, and
bounds fetch time and response size. Documents without a usable SSO service or signing
certificate, or with a non-`https` endpoint, are rejected without changing the stored provider.

**Scheduled SAML metadata refresh.** A SAML provider can persist its IdP metadata URL
(**IdP Metadata URL (https, optional)** on the provider form, `metadataUrl` on
`PUT /services/sso/idp-configs/{providerId}`) together with a **Metadata Refresh Interval**
(`metadataRefreshIntervalHours`: `0` = manual refresh only, the default; otherwise `1`–`720`
hours). A successful **Refresh Metadata** stores the URL it fetched from, so later one-click
refreshes can reuse it without retyping, and stamps the last successful refresh time; failures
record a sanitized error (host and HTTP status only — never a response body, stack trace, or
credentials) that the provider form shows as **Last metadata refresh** / **Last metadata refresh
error**, and both result fields are server-maintained (values sent on save are ignored) and
audited as `SSO-2009`/`SSO-2010`. A failed manual **Refresh Metadata** with an ad-hoc URL
entered in the refresh field (distinct from the persisted **IdP Metadata URL** field) likewise
stores that ad-hoc URL as the retry target for the next attempt, keeping the currently active
certificates. The open editor reconciles the persisted URL, last-refresh time, and error
immediately — without a reload and without discarding unrelated unsaved edits — so saving the
provider afterwards keeps the retry target instead of silently reverting it to the previously
persisted URL. With a positive interval, a bounded background refresher
checks hourly (on a single daemon thread) for due providers — URL set, interval elapsed since
the last *successful* refresh — and re-fetches the persisted URL under exactly the same
SSRF-safe rules as a manual refresh (`https` only, loopback `http` only for mock IdPs, no
embedded credentials, redirects never followed, connect/read timeouts and the 256 KiB body cap),
so IdP certificate rollovers apply without operator intervention. A transient fetch or parse
failure keeps the currently active certificates and records the sanitized error for the next
tick to retry; a provider whose stored URL no longer passes the SSRF rules is skipped, never
fetched. To stop scheduled refreshes, set the interval back to `0` (manual only) or clear the
metadata URL; existing providers without these fields keep the historical manual-only behavior.
The Auth & MFA Readiness report surfaces a failed last refresh or an overdue/never-succeeded
scheduled refresh on the enabled provider as `SSO_SAML_METADATA_REFRESH` (`WARN`), so a
broken schedule is visible without checking the provider editor.

**OIDC discovery auto-import / refresh.** For a saved OIDC provider, the editor offers
**Fetch from discovery** (when no endpoint overrides are stored yet) or **Refresh discovery**,
backed by `POST /services/sso/idp-configs/{providerId}/discovery/refresh`. The server fetches the
stored provider's issuer discovery document (`<issuer>/.well-known/openid-configuration`)
SSRF-safely — the target is always the stored provider's issuer (no URL is accepted from the
caller), `https` is required (loopback `http` only for mock IdPs), embedded credentials are
rejected, redirects are never followed, timeouts and response size are bounded, and no
credentials are sent or echoed. The discovered `issuer` must match the configured issuer, and
every discovered endpoint must be an allowed URL on the issuer scheme/host/port; a mismatch,
fetch failure, or unsafe/cross-origin endpoint returns an error and leaves the stored provider
unchanged. On success the stored `authorizationEndpoint`, `tokenEndpoint`, `jwksUri`,
`userInfoEndpoint`, and `endSessionEndpoint` are updated from `authorization_endpoint`,
`token_endpoint`, `jwks_uri`, `userinfo_endpoint`, and `end_session_endpoint` (optional
endpoints absent from the document keep their stored values). `tokenEndpointAuthMethod` is set
to a supported method advertised by `token_endpoint_auth_methods_supported` when the provider is
on **Automatic**; an explicit **Client secret (HTTP Basic header)** or **Client secret (form
body)** choice is preserved. A method selected by discovery stays discovery-derived: saving the
provider for an unrelated edit (display name, scopes, endpoints) keeps following later discovery
changes, while explicitly choosing **Client secret (HTTP Basic header)** or **Client secret (form
body)** in the editor marks the value as an administrator override. The response carries a
field-level change summary (previous and new
values) and the updated configuration (secrets redacted), which the editor shows as an inline
diff next to the refreshed fields. Save issuer changes before refreshing discovery; if the
stored issuer changes while a refresh is in flight, the refresh is rejected (HTTP `409`) rather
than mixing endpoints from two issuers.

### OIDC sign-in (live handshake)

Enabled OIDC providers appear on the sign-in page as **Sign in with \<provider\>** buttons.
Selecting one starts an OpenID Connect Authorization Code flow with PKCE (`S256`), a CSRF
`state`, and a replay-resistant `nonce`:

1. The server discovers provider endpoints from the configured issuer
   (`<issuer>/.well-known/openid-configuration`) unless explicit authorization, token, and JWKS
   endpoint overrides are configured. Discovered and override endpoints must be `https`
   (`http` loopback only for local mock IdPs), contain no embedded credentials, and share the
   issuer's scheme, host, and port; the server never follows redirects from the IdP, so
   discovery metadata cannot pivot sign-in traffic to an arbitrary host.
2. The browser is redirected to the IdP, which returns the authorization code to
   `/auth/sso/{providerId}/callback` (register this URL — or the provider's explicit
   **Redirect URI** — with the IdP; the explicit **Redirect URI** wins when set). Pending
   `state`/`nonce`/PKCE verifier values are held server-side for 10 minutes and are single-use,
   and the handshake is bound to the initiating browser by a short-lived cookie (see
   [HA / clustered SSO state](#ha--clustered-sso-state-saml-replay-records-pending-logins-session-registries-and-revocations)).
3. The server exchanges the code at the token endpoint (PKCE `code_verifier` plus client
   credentials). Client authentication is governed by the provider's **Token Endpoint Auth
   Method** setting: an explicit `client_secret_basic` (HTTP Basic `Authorization` header),
   `client_secret_post` (form body `client_id` and `client_secret`), or `private_key_jwt`
   (signed client assertion, see [OIDC `private_key_jwt` client authentication](#oidc-private_key_jwt-client-authentication))
   choice always wins, including when explicit endpoint overrides skip discovery and when
   discovery advertises a different method. Under the default **Automatic (from discovery)**,
   the server follows the provider discovery metadata `token_endpoint_auth_methods_supported`:
   `client_secret_post` is used when the provider advertises it; when the provider advertises
   only `client_secret_basic`, the server sends the credentials in the Basic header instead;
   when the provider advertises only `private_key_jwt` and an SP signing keypair is configured,
   the server signs a client assertion instead. **Automatic** with omitted discovery
   metadata — or with discovery skipped by explicit endpoint overrides — deliberately keeps the
   `client_secret_post` fallback for backward compatibility (rather than the OIDC Discovery
   default of `client_secret_basic`); basic-only IdPs in that situation should set the explicit
   Basic override. Discovery metadata advertising none of those methods — or only
   `private_key_jwt` without a configured signing keypair — fails sign-in closed under
   **Automatic**. The server verifies
   the ID token signature against the IdP JWKS, and validates `iss`, `aud` (including
   authorized-party checks for multi-audience tokens), `exp`, `nbf`, and `nonce`. Any failure —
   invalid or replayed `state`, bad signature, wrong `iss`/`aud`/`exp`/`nbf`/`nonce`, or token
   endpoint rejection — returns the user to the sign-in page with a fixed error message and
   issues **no** CMS session. When the provider configures **OIDC Prompt**, **Requested acr
   Values**, or **OIDC Max Age**, those values ride along as the `prompt`, `acr_values`, and
   `max_age` authorization parameters; unconfigured providers send exactly the baseline
   parameters. After the standard token checks, a configured **Required acr Values** list is
   enforced against the ID token `acr` claim and a configured **OIDC Max Age** is enforced
   against `auth_time` (a missing or stale `auth_time` fails closed); either failure rejects
   sign-in with no session and an operator-visible log entry on the server. The `amr`
   (authentication methods references) claim is not separately enforced — gate on `acr` via
   **Required acr Values** when your IdP expresses its MFA/step-up assurance there.
4. Claims map to a CMS account in this order: the provider's optional **Username Claim** when
   configured, then `preferred_username`, then a valid email address from the provider's optional
   **Email Claim** (or `email` when blank) whose `email_verified` claim is boolean `true`, then
   `sub`. Leaving the claim overrides blank preserves exactly this default chain. The `sub` step
   applies only when the subject is itself a usable CMS user name: OIDC `sub` values are opaque
   pairwise identifiers and commonly are not CMS user names, so sign-in carries the bounded
   opaque subject through account linking (an explicit link, or the authenticated user from a
   profile-linking handshake, resolves before this claim chain) and validates the resulting CMS
   user name separately. A linked opaque subject therefore signs in as its linked CMS account,
   while an unlinked opaque subject with no other usable claim is rejected at sign-in and is
   never just-in-time provisioned as a CMS account under the opaque value. An email claim
   with a missing or false `email_verified` is never used to match an existing CMS account
   (sign-in falls through to `sub` instead) and is not stored on a JIT account. Claim-role mappings (for example
   `groups` containing `cms-editors` → CMS role `Editor`; an empty external value matches any
   value of that claim) are canonicalized against defined CMS roles. A pre-provisioned user
   (one that already holds at least one CMS role) keeps those roles and gains any mapped roles
   under the default **Additive** sync mode; under **Authoritative**, mapped roles the claims no
   longer assert are revoked instead (see [SSO role sync modes](#sso-role-sync-modes-additive-and-authoritative)).
   An unknown user is created only when **Provision new users on first SSO sign-in (JIT)** is
   enabled **and** at least one CMS role maps; the verified `email` claim and the `name` claim
   are stored on the JIT account when present.

#### OIDC `private_key_jwt` client authentication

Some enterprise IdPs (for example Microsoft Entra ID, Okta, Ping, or Keycloak app
registrations) disable shared-secret client authentication entirely. For those, set the
provider's **Token Endpoint Auth Method** to **Private key JWT** (`private_key_jwt`, RFC 7523):
at the token endpoint the server then presents a short-lived (two-minute) signed JWT client
assertion (`client_assertion_type=urn:ietf:params:oauth:client-assertion-type:jwt-bearer`)
with `iss` and `sub` set to the client ID, `aud` set to the token endpoint URL, and a unique
`jti` — and sends **no** `client_secret` in the body or header. RSA keypairs sign `RS256`;
EC keypairs sign `ES256`/`ES384`/`ES512` by curve. The assertion header carries the RFC 7638
thumbprint of the signing certificate's public key as `kid` plus the RFC 7515 X.509 certificate
thumbprints (`x5t` SHA-1 and `x5t#S256` SHA-256) so the IdP can select the registered key
whether it matches on a JWK thumbprint or on an uploaded certificate (for example Microsoft
Entra ID certificate registrations).

Setup:

1. Generate an RSA (2048-bit or stronger) or EC (P-256, P-384, or P-521) keypair. OpenSSL
   examples: `openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out client-key.pem`
   followed by `openssl req -new -x509 -key client-key.pem -out client-cert.pem -days 730
   -sha256`, or `openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out
   client-key.pem` with the same certificate command.
2. In the provider form select **Private key JWT**, paste the certificate into **SP Signing
   Certificate** and the private key into **SP Signing Private Key**, and save. The client
   secret field is not required for this method and no secret is sent. Saving without the
   complete pair is rejected; the private key is write-only, encrypted at rest, never
   returned by the API, and blank-on-edit keeps the stored key (the same behavior as the
   SAML SP signing pair, which this reuses).
3. Register the public side with the IdP: upload the certificate (or its thumbprint/`kid`)
   as the client's credential for `private_key_jwt` authentication, and make sure the IdP
   registration advertises/allows `private_key_jwt` at the token endpoint. The certificate
   stays visible on the provider form and in `GET` responses for this registration step. The
   provider form also offers ready-made registration artifacts from the saved certificate
   (whenever you edit a provider that has one): **Download SP JWKS (JSON)** and **Download
   signing certificate (PEM)** buttons, plus the public JWKS URL
   (`<cms-base>/auth/sso/{providerId}/jwks`, copyable) for IdPs that register clients by JWKS
   URI (for example Microsoft Entra ID, Okta, or Keycloak). The JWKS document contains only
   public key material derived from the signing certificate (`kid` thumbprint, `x5c`,
   `x5t#S256`); the private key is never included. The same artifacts are available from the
   provider API (`GET /{id}/sp-jwks` and `GET /{id}/sp-signing-certificate`, Admin-only downloads).
   To rotate the pair, save a new certificate/private key (the new key publishes immediately —
   re-register it with the IdP first if your IdP cannot fetch the JWKS URL), or switch to a
   client-secret method with a stored client secret and tick **Clear the SP signing keypair on
   save**; a clear while `private_key_jwt` is still the effective method is rejected so the
   provider is never stranded without usable credentials.
   For a zero-downtime rotation, stage the new pair in the **Secondary SP Signing Certificate /
   Private Key** fields first (shown next to the primary pair when **Private key JWT** is
   selected; supplied together, write-only key, blank-on-edit keeps the stored key). The SP
   JWKS document — the **Download SP JWKS (JSON)** button, `GET /{id}/sp-jwks`, and the public
   JWKS URL alike — then publishes **both** public keys with distinct `kid` thumbprints
   (primary first, identical certificates deduplicated), and **Download secondary SP signing
   certificate (PEM)** (`GET /{id}/sp-signing-certificate?role=secondary`) downloads the staged
   certificate for IdPs that register by certificate upload. Client assertions keep signing
   with the primary pair while the secondary is staged. To promote the staged pair once the IdP
   trusts it, click **Promote to primary** in the edit form and confirm the dialog: the server
   atomically swaps the staged certificate and encrypted private key into the primary slot and
   clears the secondary slot, so the private key never has to be re-uploaded (via the API,
   `POST /services/sso/idp-configs/{id}/signing-keypair/promote`, Admin-only; `409` when no
   secondary signing pair is staged; recent-MFA step-up `428` when enrolled; audit event
   `SSO-2013`). To keep the outgoing key usable during the transition instead, copy the staged
   pair into the primary fields and the outgoing primary pair into the secondary fields in the
   same save (do not tick **Clear the secondary SP signing keypair on save** in that save), then
   tick that clear box in a later save to retire the outgoing pair. AuthReadiness reports the
   staged pair's expiry like the primary's (`SSO_OIDC_SP_CERTIFICATE`: expired `FAIL`, expiring
   within 30 days or unparseable `WARN`), so a staged certificate never ages out unnoticed.
4. Alternatively leave the method on **Automatic (from discovery)** with the keypair
   configured: when discovery advertises only `private_key_jwt`, the server selects it
   automatically. An explicit **Private key JWT** choice always wins over discovery.

Sign-in fails closed with a configuration error if `private_key_jwt` ends up selected without
a usable keypair (missing, malformed, or a private key that does not match the configured
certificate) — no unsigned or secret-based fallback exchange is attempted.

#### UserInfo fallback for missing ID token claims

Some identity providers omit the email, user name, or group claims from the ID token and serve
them only from the OpenID Connect **UserInfo** endpoint. When a UserInfo endpoint is configured
(or advertised as `userinfo_endpoint` in discovery) **and** the verified ID token lacks a claim
sign-in needs — the effective **Username Claim** (or `preferred_username`; a missing configured
username claim triggers the fallback even when a fallback name is present, because the configured
claim outranks the fallbacks), the effective **Email Claim** (or `email`), the effective
**Groups Claim** (or `groups`), or any claim a claim-role mapping reads — the server calls that
endpoint once, presenting the token response's access token as a Bearer token. The call uses the same protections as the rest of the handshake: the
endpoint must be an allowed issuer-origin `https` URL (loopback `http` only for mock IdPs) with
no embedded credentials, redirects are never followed, and connect/read deadlines and a response
size cap bound the request.

The UserInfo response is merged defensively:

- Its `sub` must match the verified ID token's `sub` exactly. A mismatch **rejects sign-in** —
  claims belonging to a different subject are never merged.
- Only claims **absent** from the ID token are filled. Values the ID token asserts always win,
  and the registered ID-token claims (`iss`, `aud`, `exp`, `nbf`, `iat`, `jti`, `azp`, `nonce`),
  `sub`, and `sid` are never taken from UserInfo. In particular, the email address and its
  `email_verified` flag merge as a bound pair: a verification flag is filled only when the ID
  token does not assert it (an explicit `false` is never overwritten) and only for the address it
  verifies — when the ID token already asserts an email, UserInfo's flag merges only if UserInfo
  asserts the identical address, and an address filled from UserInfo never inherits verification
  the ID token asserted without an address — so an unverified email still never matches an
  existing account or is stored on a JIT account.
- If the endpoint is missing or unsafe, returns a non-2xx status, times out, or returns a
  malformed or subject-less body, sign-in continues with the ID token claims alone and the server
  log records a sanitized diagnostic (provider and HTTP status/host only — never access tokens,
  subjects, or claim values). When the ID token alone is insufficient (for example no mapped
  role), sign-in then fails with the usual message.

When the ID token already carries every required claim, the UserInfo endpoint is not called at
all, so providers that do not need the fallback see no behavior change.

Successful SSO sign-in creates the normal CMS session (including the interactive MFA policy
and audit logging) and honors the post-login redirect validated by the login flow. SAML 2.0
providers are likewise offered as live sign-in handshakes — see
[SAML 2.0 Service Provider sign-in](#saml-20-service-provider-sign-in) below.

### REST API (`/services/sso/idp-configs`)

Admin-only JSON endpoints: `GET` list/get one (secrets redacted, `…Configured` flags only),
`PUT /{id}` create or replace (secrets accepted once and encrypted at rest), `DELETE /{id}`,
`POST /{id}/test` for the local configuration test, `POST /{id}/claim-mapping/preview` for the
read-only claim-mapping dry-run preview described above (OIDC sample claims or SAML sample
assertion attributes plus an optional NameID), and `POST /{id}/test?live=true` to also
run the SSRF-safe live IdP reachability probe described above (the result's `live` flag marks
live-mode outcomes). Saving, deleting, and metadata import (`PUT`/`DELETE /{id}`,
`POST /{id}/metadata/import`) additionally require recent step-up MFA when the acting
administrator has an enrolled factor (HTTP `428`; see **Step-up authentication** above). OIDC providers also expose `GET /{id}/jwks` (cached JWKS diagnostics: key
ids, last fetch time, next refresh time, last fetch/signature error; reads the in-memory cache
only and never contacts the IdP) and `POST /{id}/jwks/refresh` (SSRF-safe manual refresh against
the stored provider's validated JWKS URI). OIDC providers also expose
`POST /{id}/discovery/refresh` to auto-import or refresh their endpoints from the stored issuer's
discovery document (Admin-only; 400 for non-OIDC providers or an unsafe stored issuer; 502 when
the discovery fetch, issuer check, or discovered-endpoint validation fails), returning a
field-level change summary. OIDC read responses include `tokenEndpointAuthMethodExplicit`
(`true` only for an administrator-saved non-Automatic override, `false` for Automatic or a
discovery-selected method); send it back unchanged on `PUT` so an unrelated edit preserves
discovery provenance. Read responses also carry `displayOrder` when one is configured
(omitted for unordered providers); like `maxAge`, it uses full-replace save semantics — omit
it on `PUT` to clear the stored order — and list responses are sorted by it (ascending,
unset last, Provider ID tie-break). For `private_key_jwt` providers the `signingCertificate` is returned on
read (public, for IdP registration) while `signingPrivateKey` stays write-only with only
`signingPrivateKeyConfigured` reported; `clientSecretConfigured` is `false` when no shared
secret is stored. OIDC providers with a configured signing certificate also expose the public
SP key publication artifacts: `GET /{id}/sp-jwks` (JWKS document built from the certificate
only — never the private key; when a staged secondary signing certificate is configured it is
published as a second key with a distinct `kid`, for zero-downtime rollover) and
`GET /{id}/sp-signing-certificate` (PEM download; append `?role=secondary` for the staged
secondary certificate, a clean 400 when none is configured, and an unknown role is always a
400), both
Admin-only on this API. The staged secondary keypairs are promoted to primary through
`POST /{id}/signing-keypair/promote` (OIDC and SAML) and
`POST /{id}/encryption-keypair/promote` (SAML only) — Admin-only, recent-MFA step-up `428`
when enrolled, `409` when no secondary pair is staged (leaving the stored configuration
unchanged), `400` for an OIDC encryption promotion, with an `SSO-2013` audit event; the
response is the updated configuration with secrets redacted. Two provider-scoped session
endpoints support incident response: `GET /{id}/sessions` (Admin-only, read-only) returns
`{id, count, sessions}` with metadata-only summaries (protocol, CMS user name, opaque
registration-hash prefix, registration/expiration instants — never IdP subjects, session keys,
tokens, or full registration hashes), and `POST /{id}/sessions/revoke-all` (Admin + recent
step-up MFA `428` when enrolled) is the emergency kill switch described under
**Provider-scoped active SSO sessions and emergency kill switch** below. The same JWKS document
is served without sign-in at
`GET /auth/sso/{providerId}/jwks` for JWKS-URI based IdP registrations
(`application/jwk-set+json`). Saved SAML providers also expose the SP metadata
download in Admin (**Download SP Metadata**, `GET /auth/saml/{providerId}/metadata`).

### Configuration bundle export and import (`/services/sso/idp-configs/export`, `/import`)

Administrators can back up and promote every SSO identity-provider configuration between
environments (for example dev → staging → prod) as a **secret-redacted JSON bundle**. On
**Admin → SSO Providers**, **Export Bundle** downloads the bundle
(`GET /services/sso/idp-configs/export`, `Content-Disposition: attachment;
filename="sso-idp-configs-export.json"`, `Cache-Control: no-store`), and **Import Bundle**
opens the import panel where you choose a bundle file, **Preview Import** to see the planned
creates/updates/errors, and **Apply Import** to commit them. The endpoints are Admin-only
(non-Admin callers receive `403`).

The bundle envelope is `{format, schemaVersion, exportedAt, providers}` where `format` is
`percussion-sso-idp-config-bundle`, `schemaVersion` is `"1"`, and `providers` holds each
stored provider's non-secret configuration. **Secrets are never exported**: a configured
client secret or SP signing/encryption private key (primary or staged secondary) is replaced
by the `***REDACTED***` placeholder and the corresponding `…Configured` flag is included, so
the file is safe to store or hand off. Public certificates are exported as-is.

`POST /services/sso/idp-configs/import` accepts the bundle envelope with an optional
`dryRun` flag that **defaults to `true`**:

- **Preview (`dryRun=true`, or omitted)** — validates every provider with the normal save
  rules and reports a per-provider row with action `CREATE`, `UPDATE`, or `ERROR` (plus the
  validation message) and summary counts. Nothing is written.
- **Apply (`dryRun=false`)** — validates the whole bundle first: if any entry is invalid the
  request is rejected with `400` and **nothing is written**. Otherwise every valid entry is
  written in one atomic registry update. Each create/update is audited with a redacted
  summary (`SSO-2001` created / `SSO-2002` updated; `SSO-2004` when a new secret is supplied
  on update).

When an update entry carries the `***REDACTED***` placeholder, the stored secret for that
provider is **preserved** (the placeholder is never stored or re-encrypted as a secret).
Existing providers keep their secrets across a dev → staging → prod promotion; a new provider
that still carries a placeholder fails save validation (fail closed), so supply the real
secret for a provider that does not exist in the target environment yet. Import never
bypasses provider validation and cannot change a provider's type.

### Provider-scoped active SSO sessions and emergency kill switch

When an IdP is compromised or must be retired urgently, administrators can inspect and revoke
every active SSO session belonging to one configured provider without affecting the others
(**Admin → SSO Providers**, or the Admin REST API). This complements per-user force sign-out.

- **Active session count:** each provider row on **Admin → SSO Providers** shows an
  **Active sessions** column (`{count} active`, or an em dash when the count cannot be loaded),
  loaded from `GET /services/sso/idp-configs/{id}/sessions`. The endpoint is Admin-only and
  read-only (no IdP network call and no step-up requirement) and returns `{id, count, sessions}`
  where each summary carries only the protocol, the CMS user name, a short opaque
  registration-hash prefix, and registration/retention instants. Raw IdP subjects, session
  keys, tokens, provider secrets, and full registration hashes are never returned.
- **Sign Out All Users (emergency kill switch):** each row offers **Sign Out All Users** with an
  inline confirmation step (**Confirm Sign Out All** / **Cancel**) before
  `POST /services/sso/idp-configs/{id}/sessions/revoke-all` is called. The endpoint is Admin-only
  and requires recent Admin step-up MFA when enrolled (HTTP `428`; the Admin UI shows the inline
  step-up prompt and retries once verified). On success the response reports counts only
  (`registrationsRemoved`, `affectedUsers`, `localSessionsTerminated`,
  `pendingLoginTxCancelled`) and the UI shows a localized success banner.
- **Enforcement:** a provider-wide revocation tombstone blocks any in-flight sign-in for that
  provider that started before the switch, even for accounts with no registration row yet. For
  each affected account (an account with at least one claimed registration for the provider),
  pending MFA/passkey login transactions are cancelled cluster-wide, `SESSION_VERSION` is bumped
  so any remaining session for that account ends at its next request on every node, and this
  node's local SSO sessions for the account are terminated — all before any claimed registration
  is deleted. Only after enforcement succeeds are exactly those claimed registrations removed
  (and per-row subject tombstones recorded); other providers' sessions are unaffected, and a
  session that completes concurrently during the switch is enforced and removed on a following
  pass. An enforcement failure still runs the remaining accounts and steps, leaves the claimed
  registrations intact so the switch can simply be retried, and returns a retryable HTTP `409`
  without reporting success or writing a success audit event.
- **Audit:** a successful kill switch emits a structured `SSO-2014` audit event with the
  provider id as the target and counts only in the detail — never user names, subjects, session
  keys, or tokens.

### SAML 2.0 Service Provider sign-in

Configured SAML 2.0 providers expose Service Provider endpoints under `/auth/saml/{providerId}/`:

| Endpoint | Method | Purpose |
|---|---|---|
| `/auth/saml/{providerId}/metadata` | `GET` | Download SP metadata XML (entityID, HTTP-POST ACS URL, SLO URL, and the configured SP signing and encryption certificates) for import into the IdP. |
| `/auth/saml/{providerId}/login` | `GET` | Start SP-initiated sign-in. Uses the binding recorded for the provider's SSO endpoint (from metadata import; HTTP-Redirect for manually entered endpoints); add `binding=post` or `binding=redirect` to override for one request. Optional `sys_redirect` and `j_locale` parameters preserve the post-login target and locale. |
| `/auth/saml/{providerId}/acs` | `POST` | Assertion Consumer Service callback receiving the IdP's `SAMLResponse` and `RelayState`. Also receives unsolicited IdP-initiated responses when the provider opted in via **Allow IdP-initiated SSO** (default off; see below). |
| `/auth/saml/{providerId}/slo` | `GET`/`POST` | Single Logout Service endpoint; clears the local CMS session and returns to sign-in. Also receives the IdP `LogoutResponse` that completes SP-initiated logout (see below). |

Absolute SP URLs use `auth.publicBaseUrl` from `rxconfig/Server/server.properties` when configured
(for example `https://cms.example.com/Rhythmyx`); otherwise they are derived from the incoming
request scheme, host, and context path. After importing the metadata into the IdP, configure at
least the IdP **Entity ID**, **SSO URL**, and **IdP Signing Certificate** (PEM or Base64 X.509) on
the provider; optionally supply the SP signing certificate/private key pair. When an SP signing
pair is configured, the certificate is published in the metadata
(`AuthnRequestsSigned="true"`), SP-initiated **AuthnRequest** messages are signed (HTTP-Redirect
binding signs the query string with `SigAlg`/`Signature`; HTTP-POST binding embeds an enveloped
XML signature), and SP-initiated SAML **LogoutRequest** redirects are signed the same way.
Without an SP signing pair, requests remain unsigned. Supported private-key encodings are PKCS#8
PEM (a `PRIVATE KEY` PEM block) or Base64 and PKCS#1 RSA PEM (an `RSA PRIVATE KEY` PEM block);
the private key is write-only and encrypted at rest, and an unusable or mismatched pair causes
SAML sign-in start and SLO redirect to fail closed.

**Encrypted assertions.** Optionally configure the SP encryption certificate/private key pair
(RSA; the private key must match the certificate and uses the same PKCS#8/PKCS#1 encodings as the
signing key). The certificate is published in the SP metadata with
`use="encryption"`, so configure the IdP to encrypt assertions to it. When an IdP returns an
`EncryptedAssertion`, the server decrypts it with the configured private key before running the
same validation as plaintext assertions (the decrypted XML is parsed with the same XXE
protections, and both Response and Assertion signatures are still verified — a Response signature
is checked over the encrypted form before decryption, an Assertion signature after). Supported
algorithms are an allowlist: AES-GCM (128/192/256) or AES-CBC (128/192/256) data encryption with
RSA-OAEP key transport using SHA-256/384/512 digests. When an IdP advertises key rollover with
multiple `EncryptedKey` entries, each entry is trial-unwrapped and sign-in proceeds with the
entry for the configured SP key. The legacy `rsa-oaep-mgf1p` key-transport URI is accepted only
when it carries explicit SHA-256-or-stronger `DigestMethod`/MGF parameters; omitted parameters
(the SHA-1 defaults) are rejected. RSA PKCS#1 v1.5 key transport, DES/3DES,
SHA-1 digests, and external cipher references are rejected. Receiving an encrypted assertion
without a configured encryption pair, decrypting with the wrong key, or using a non-allowlisted
algorithm fails sign-in with no CMS session issued. The encryption pair is independent of the
signing pair: either, both, or neither may be configured.

**Protocol options and SP key rollover.** Three optional SAML protocol settings shape each
sign-in request and its verification. **NameID Format** emits the chosen standard
nameid-format URN as the `NameIDPolicy` `Format` in the AuthnRequest and as the SP metadata
`NameIDFormat` (blank keeps the historical `unspecified` format). Supported values are
`unspecified`, `persistent`, and `emailAddress` — the stable formats the assertion parser
can consume — plus `transient`, which is accepted only together with a configured
**Stable Attribute** (see below): transient identifiers are ephemeral per login, so without
stable-attribute account selection they could not identify a returning user (a save without
one is rejected, and **Test** flags a stored provider that combines `transient` with no
usable stable attribute). With a stable attribute configured, the ephemeral NameID never
becomes a CMS user name or link key, returning users are recognized by the stable value on
every login, and the AuthnRequest omits `AllowCreate` for the transient format (which
SAML 2.0 Errata E14 forbids with transient). `persistent` values are opaque identifiers
(they commonly contain characters such as `=` padding or `/`): sign-in carries the bounded
opaque subject through account linking and validates the resulting CMS user name
separately, so a linked opaque subject signs in as its linked CMS account (link it first
from **Profile → Security → Linked identity providers**), while an unlinked opaque subject
is rejected at sign-in and is never just-in-time provisioned as a CMS account under the
opaque value. The other standard formats (`encrypted`, `kerberos`, `X509SubjectName`,
`WindowsDomainQualifiedName`) are likewise rejected on save until subject handling for
them exists.
**Stable-attribute account selection.** A SAML provider may configure a **Stable Attribute**
(`stableAttribute`) naming a stable authenticated attribute asserted by the IdP (for example
`uid`, `employeeNumber`, or `sAMAccountName`) — in the Admin form under **NameID Format**,
or through the provider API (`PUT /services/sso/idp-configs/{providerId}`). It is required
when the NameID format is `transient`. When configured, the attribute value is resolved before any
NameID or account-link mapping: the assertion must carry exactly one usable value, and a
missing, blank, or ambiguous value fails sign-in closed with no CMS session. The value is used
as the account-link subject (links are looked up and recorded under it), as the candidate CMS
user name, and as the first-time JIT account name, so an ephemeral or opaque NameID never
becomes a CMS user name or link key; the asserted NameID remains only the Single Logout
subject. Email attributes (`email`, `mail`, and the standard OID/WS-Federation email URIs) can
never be configured as the stable attribute — the save is rejected, and a legacy registry entry
naming one is refused at sign-in — because email attributes never select a CMS user. Blank
preserves the historical NameID-based mapping.
**Force authentication**
emits `ForceAuthn="true"` on the AuthnRequest, requiring the IdP to re-authenticate the user
even when an IdP session exists (blank/off emits nothing). **Required AuthnContext ClassRef**
emits a `RequestedAuthnContext` with `Comparison="exact"` naming the required
authentication-context class (a URI, for example
`urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport`); when set, sign-in
succeeds only if the assertion's `AuthnStatement` carries that exact `AuthnContextClassRef` —
a mismatching or missing context fails sign-in with no session issued, and the check runs
before the assertion ID is recorded for replay protection.

**IdP-initiated (unsolicited) sign-in.** Off by default, every provider keeps the strict
SP-initiated-only posture above: an ACS callback without a live pending request is rejected.
An administrator may opt a SAML provider in with **Allow IdP-initiated SSO** in the Admin SSO
form (the form shows a security warning while it is on), or through the provider API field
`allowIdpInitiated` (omit it on update to keep the stored value; send `false` to disable it
again). When opted in, the IdP may POST a `SAMLResponse` directly to the ACS endpoint — for
example when a user launches CMS from an Okta or Microsoft Entra app tile — with no preceding
SP AuthnRequest, no pending login state, and no browser correlation cookie. Such an assertion
is accepted only when **both** the Response and the bearer `SubjectConfirmationData` carry no
`InResponseTo` value at all: an assertion that claims to answer a request (`InResponseTo`
present) is rejected, because no live request exists for it to match. Every other validation
is unchanged — XML signature against the trusted IdP certificates, `Destination`, `Status`,
`Issuer`, `Conditions` validity window with bounded skew, `AudienceRestriction`, `Recipient`,
required AuthnContext when configured, identity/role mapping, and single-use assertion replay
protection — and a successful unsolicited sign-in is written to the audit log as `SSO-2011`
with `mode=idp-initiated` in the detail. The `RelayState` an IdP sends with an unsolicited
response is honored only when it is a same-origin relative path (for example
`/cm/app/spa.jsp?entry=home`); absolute URLs, protocol-relative values, and encoded or
backslash spellings fall back to the CMS home page, so an IdP-supplied `RelayState` cannot
redirect the browser off-origin. Because an unsolicited callback has no pending state to bind
it to the initiating browser, only enable this option for a trusted IdP whose assertions you
accept from a direct cross-site POST, and keep assertion validity windows short.

For **SP key rollover**, configure a secondary (staged) signing and/or encryption keypair
next to the primary pair. Each secondary certificate is published in the SP metadata as an
additional `KeyDescriptor` (primary first, secondary second; identical certificates are
deduplicated), so the IdP trusts the staged signing key and may encrypt assertions to the
staged encryption certificate while the primary keys remain active. Encrypted assertions are
decrypted with whichever configured private key (primary or secondary) unwraps them, so
rollover needs no sign-in gap. The staged private keys are write-only, encrypted at rest
(like every SSO secret, including under secure-key rotation), and never appear in API reads
or the SP metadata. Once the IdP trusts the staged pair, promote it with **Promote to
primary** in the edit form (confirm the dialog): the server atomically swaps the staged
certificate and encrypted private key into the primary signing and/or encryption slot and
clears the secondary slot without re-uploading the private key — `POST
/{id}/signing-keypair/promote` and `POST /{id}/encryption-keypair/promote` (Admin-only,
recent-MFA step-up `428` when enrolled, `409` when no secondary pair is staged, audit event
`SSO-2013`). Promotion retires the outgoing primary pair immediately, so for encryption
wait until the IdP has stopped encrypting to the old certificate **and** any outstanding
assertions encrypted to it have expired before promoting; to keep the outgoing key usable
during the transition instead, copy the staged (new) certificate and private key into the
**primary** SP signing/encryption fields and, in the same save, copy the outgoing primary
pair into the **secondary** fields, replacing the staged copy there — do **not** tick the
**Clear the secondary … keypair on save** box in that save — then tick the corresponding
clear box in a later save to retire the outgoing pair. The server tries only the primary and
secondary private keys when decrypting, so keeping the outgoing pair in the secondary slot
means assertions the IdP still encrypts to the old certificate (cached metadata or already in
flight) keep decrypting alongside assertions encrypted to the new certificate: rollover has
no sign-in gap. A staged pair is all-or-nothing like a primary pair: a certificate
without its private key (or vice versa) is rejected, and clearing the fields alone is a
half-pair error rather than a silent removal — use the explicit clear checkbox. The same
explicit-clear rule applies to the **primary** pairs: tick **Clear the SP signing keypair on
save** (or **Clear the SP encryption keypair on save**) in a save that supplies no new
material for that pair to retire it entirely — combining a clear with new certificate/key
material in one save is rejected, so promote first and clear only in a later save. Clearing a
primary pair never affects the other primary pair or either secondary pair. The
primary signing key remains the key that signs AuthnRequests until promotion, so an IdP that
has not yet imported the updated metadata keeps verifying requests exactly as before. The
`/auth/saml/{providerId}/acs` and `/slo` routes are exempted from the OWASP CSRFGuard token filter
because IdP POSTs cannot carry a CMS CSRF token; SP-initiated callbacks remain bound to the
initiating browser by the single-use pending state and `SameSite=None` correlation cookie,
plus signed-assertion and `InResponseTo` validation. IdP-initiated callbacks (opted in per
provider, off by default) have no pending state by design and rely on the provider opt-in,
signature validation, empty-`InResponseTo` correlation, and replay protection instead.

For each SAML sign-in the server builds an AuthnRequest with a unique request ID, single-use
RelayState, and single-use pending login state (10-minute lifetime). On the ACS callback the
assertion is accepted only when all of these hold, otherwise the browser returns to sign-in with a
fixed error message and **no** CMS session is issued:

- The XML Response is parsed with DOCTYPE, external entities, and external DTDs disabled (XXE-safe),
  contains exactly one Assertion — plain, or a single `EncryptedAssertion` decrypted with the
  configured SP encryption private key (allowlisted algorithms only; see above) — and its
  `Destination` matches this SP's ACS URL.
- Status is `Success` and Issuer matches the configured IdP Entity ID.
- The Response or Assertion carries a valid XML signature from a trusted IdP certificate — the
  primary certificate or any additional (staged) rollover certificate — (RSA/ECDSA
  SHA-256/384/512; SHA-1 and unrecognized transforms are rejected). Tampered or unsigned
  assertions, and assertions signed by an unknown certificate, are rejected.
- `Conditions` `NotBefore`/`NotOnOrAfter` are valid with a bounded 2-minute clock skew, and an
  `AudienceRestriction` contains this SP's entityID.
- Bearer `SubjectConfirmationData` has `Recipient` equal to the ACS URL, `InResponseTo` equal to
  the pending AuthnRequest ID (or, for an opted-in IdP-initiated sign-in with no pending
  request, no `InResponseTo` value at all — see above), and an unexpired `NotOnOrAfter`.
- When a **Required AuthnContext ClassRef** is configured, the assertion's `AuthnStatement`
  carries that exact `AuthnContextClassRef` (see above).
- The RelayState/AuthnRequest is single-use and the Assertion ID has not been replayed.

Identity mapping uses the configured **Stable Attribute** value when one is set, otherwise the
SAML `NameID`, as the CMS user name and account-link selector (see
[Stable-attribute account selection](#saml-20-service-provider-sign-in); email attributes never
select a user). Attributes named `email`/`mail` and
`displayName`/`name`/`cn` (including standard OID and WS-Federation URIs) populate the account's
email and display-name attributes when a new account is provisioned. Role mapping uses the
provider's **Claim Role Mappings**: the attribute name in `sourceClaim` (for example `groups`,
`roles`, or `memberOf`) with optional matching `externalValue` grants the canonical CMS role in
`roleName` (case-insensitive match against defined roles; an empty external value matches any
attribute value). Existing users keep their current roles and gain mapped roles under the
default **Additive** sync mode (revoked when unmapped under **Authoritative** — see
[SSO role sync modes](#sso-role-sync-modes-additive-and-authoritative)); unknown users
are created only when **Provision new users on first SSO sign-in (JIT)** is enabled and at least
one CMS role maps. Break-glass local administrator sign-in remains governed by the provider's
policy toggle.

### HA / clustered SSO state (SAML replay records, pending logins, session registries, revocations, and single logout)

In a multi-node (HA/clustered) deployment every node shares one CMS database, and short-lived SSO
state is stored there so sign-in works without sticky sessions, replay protection survives
restarts, and a logout processed on one node is enforced on the others:

- **SAML assertion replay records** (`PSX_SSO_ASSERTION_REPLAY`): when a node accepts a SAML
  assertion it records the assertion ID (as a SHA-256 hash — the raw ID is never stored) until the
  assertion expires. The table's primary key makes the insert atomic across nodes: an assertion ID
  accepted on one node is rejected as a replay on every other node and after a restart, including
  for IdP-initiated sign-in. At most 10,000 live records are retained; when that bound is reached
  new assertions fail closed (rejected) rather than evicting a live record. Expired rows are pruned
  opportunistically on each write and by store maintenance, so the table stays bounded by live
  assertion lifetimes (assertions living longer than 24 hours are rejected at sign-in).
- **Pending SAML and OIDC login transactions** (`PSX_SSO_PENDING_LOGIN`): SAML pending logins
  (RelayState, AuthnRequest ID, post-login target, locale, linking user, and a hash of the browser
  correlation token — never the raw token) and OIDC pending transactions (`state`, `nonce`, PKCE
  code verifier, redirect URI, post-login target, locale, linking user) are stored with a
  10-minute lifetime and consumed exactly once. A callback that lands on a different node than the
  one that started the login therefore still finds its pending state. At most 1,024 live pending
  logins per kind are retained (oldest evicted first after expired rows are pruned). Each OIDC
  handshake also sets its own short-lived `HttpOnly` `PERC_OIDC_STATE_<hash>` cookie carrying its
  `state` value: the callback must present the matching cookie for the state, proving it comes
  from the browser that started the handshake (login-CSRF defense) without storing pending state
  in the HTTP session, so no session affinity is needed for the handshake. At most 8 pending
  handshake cookies are kept per browser (an existing cookie is cleared when another login starts
  at the bound) and a handshake's cookie is deleted when its callback consumes the state. The PKCE
  verifier is a
  short-lived, single-use secret stored only in this table, never logged, and the table must be
  protected by the same database access controls as the CMS credential tables.
- **Single-logout replay and correlation records** (`PSX_SSO_PENDING_LOGIN`, dedicated
  single-logout kinds): the two short-lived records behind single logout are shared the same way,
  so they hold on every node and survive restarts. (1) **OIDC back-channel logout-token replay
  records**: when a node accepts an IdP-signed `logout_token`, it records the token's `jti` scoped
  to its provider (as a SHA-256 hash of the provider + `jti` pair — the raw `jti` is never stored
  as the key) until the token's full acceptance window (maximum token age plus clock skew) has
  passed. A replay of the same `logout_token` is then rejected on every other node and after a
  restart, not just on the node that first accepted it. At most 100,000 live records are retained;
  when that bound is reached, new logout tokens fail closed with a retryable server error rather
  than evicting a live record (evicting would reopen a replay window), so the IdP redelivers
  later. If session invalidation then fails downstream, the receiving node releases the record so
  the IdP's retry of the same token is accepted again after full revalidation. (2) **SAML pending
  logout correlations**: when this SP sends a `LogoutRequest`, it records the request ID (as a
  SHA-256 hash) bound to its provider for 10 minutes. The IdP's `LogoutResponse` can therefore
  land on a different node than the one that sent the request and still correlate by
  `InResponseTo`; consumption is strictly single-use, so a replayed response verifies on no node.
  At most 10,000 live correlations are retained (oldest evicted first after expired rows are
  pruned). A database outage makes back-channel logout-token processing fail retryably (the IdP
  can redeliver) instead of silently succeeding on one node only; local sign-out still completes
  when single logout cannot be started.
- **SSO session registrations and revocation tombstones** (`PSX_SSO_SESSION_REGISTRATION`,
  `PSX_SSO_SESSION_REVOCATION`): when an OIDC or SAML sign-in completes, the node records a
  registration row (provider, SHA-256 hashes of the subject — OIDC `sub` / SAML NameID — and the
  session key — OIDC `sid` / SAML SessionIndex — plus the CMS user name; raw subject/session-key
  values are never stored). Rows are removed when the HTTP session ends, expire after 24 hours as
  a crash backstop, and at most 10,000 live rows per protocol are retained (oldest evicted first).
  When an IdP-verified OIDC back-channel logout, a validated OIDC front-channel logout
notification, or a SAML single-logout request is processed, the
  receiving node records a **revocation tombstone** for that provider/subject/session-key identity
  (retained for the 10-minute pending-login lifetime plus 5 minutes, at most 10,000 live
  tombstones per protocol, expired rows pruned on write). Enforcement is then threefold: (1) the
  receiving node terminates its own matching sessions immediately; (2) it bumps the CMS
  `SESSION_VERSION` for every user the identity resolves to — including users whose sessions were
  registered on other nodes, resolved from the shared registration rows (this is what lets even a
  sid-only OIDC logout terminate sessions it cannot map through account linking) — so those
  sessions end on their next request on whichever node they live; and (3) any sign-in that
  started before the logout but completes afterwards on another node, or after a restart, is
  recognized by the tombstone and aborted before a CMS session is issued. A sign-in started
  after the logout is a fresh login and is not affected. The live HTTP session objects themselves
  necessarily stay on their owning node — only the registration metadata and tombstones are
  shared — and because the `SESSION_VERSION` bump and the tombstones live in the same database, a
  database outage makes logout processing fail retryably (the IdP can redeliver) rather than
  silently succeeding on one node only.

- **SSO account links** (`PSX_SSO_ACCOUNT_LINK`): explicit user-to-IdP identity links are stored in
  the shared database in clustered production, so linking or unlinking on one node is immediately
  visible on every other node and survives restarts. The table enforces one link per external
  identity (normalized provider + SHA-256 subject hash, with the primary key as the cross-node
  backstop), so an identity already linked to a different CMS account cannot be re-linked from any
  node; provider and user-name matching remain case-insensitive and subject comparison remains
  constant-time. A user may still hold several subjects for one provider. On first use after the
  schema upgrade, links from the legacy node-local `rxconfig/SsoIdp/account-links.json` registry
  are imported once when the table is empty (recorded by a marker row in
  `PSX_SSO_ACCOUNT_LINK_IMPORT`, so the import is idempotent across restarts and nodes and later
  unlinks are never resurrected from the stale file). The Admin Auth & MFA Readiness report shows
  an **SSO Account Links (HA Storage)** check: PASS when links are database-backed with the legacy
  import recorded, WARN while the legacy JSON registry is in use, the import has not run yet, or
  the storage status is unavailable. Until the schema upgrade is applied (or in isolated
  single-node/test deployments without the database store bean), the node-local JSON registry
  remains the fallback — it works on a single node but links diverge between cluster nodes, so
  clustered nodes must run the database-backed store.

- **SSO identity-provider configurations** (`PSX_SSO_IDP_CONFIG`): provider configurations —
  including encrypted client secrets and SP signing/encryption private keys (always stored as
  ciphertext; plaintext never reaches the database) and their public certificates — are stored
  one row per provider id in the shared database in clustered production, so a provider edit,
  delete, bundle import, discovery refresh, or metadata refresh on one node is immediately
  visible on every other node and survives restarts. A registry write replaces the provider
  snapshot in a single database transaction (matching the legacy atomic file replace, so a
  bundle import is all-or-nothing) guarded by a registry version row (`PSX_SSO_IDP_CONFIG_STATE`):
  if another node modified the registry after this node read it, the stale write is rejected
  with HTTP `409` (`Conflict`) instead of reverting the concurrent edit, and the administrator
  reloads and retries. Secure-key rotation re-encrypts the stored database rows exactly as it did
  the JSON registry.
  On first use after the schema upgrade, providers from the legacy node-local
  `rxconfig/SsoIdp/idp-configs.json` registry are imported once when the table is empty (recorded
  by a marker row in `PSX_SSO_IDP_CONFIG_IMPORT`, so the import is idempotent across restarts and
  nodes, later database edits win, and deleted providers are never resurrected from the stale
  file). While an existing legacy registry has not imported successfully, provider mutations
  refuse with HTTP `500` instead of populating an empty table that would strand the old
  configurations. The Admin Auth & MFA Readiness report shows an **SSO IdP Configurations (HA
  Storage)** check (`SSO_IDP_CONFIG_STORAGE`): PASS when providers are database-backed and the
  legacy import is recorded (or no legacy registry exists on a fresh install), WARN while the
  legacy JSON registry is in use, an existing legacy registry has not been imported yet, or the
  storage status is unavailable. Until the schema upgrade is applied (or in isolated
  single-node/test deployments without the database store bean), the node-local JSON registry
  remains the fallback — provider edits diverge between cluster nodes, so clustered nodes must run
  the database-backed store.

All of these SSO/SCIM state tables (`PSX_SSO_*`, `PSX_SCIM_*`) are created by the
installer/upgrade schema steps (`allowSchemaChanges`) like the other `PSX_AUTH_*`/`PSX_MFA_*`
tables (the single-logout records above reuse `PSX_SSO_PENDING_LOGIN` under dedicated kinds, so
no additional table is required).
The Admin Auth & MFA Readiness report also shows **SSO Account Links (HA Storage)**
(`SSO_ACCOUNT_LINKS`), **SSO IdP Configurations (HA Storage)** (`SSO_IDP_CONFIG_STORAGE`), and
**SCIM Provisioning State (HA Storage)** (`SSO_SCIM_STORAGE`) checks (PASS when database-backed
with the legacy import recorded, or for IdP configs on a fresh install with no legacy file;
WARN for the legacy file mode, a pending/failed legacy import, or an unavailable snapshot). If the shared store is unavailable, SAML sign-in fails closed
— the assertion is rejected and no session is issued — and OIDC login start/callback fail closed
with the standard sign-in error rather than falling back to weaker per-node state. Unit tests and
single-node deployments without the store bean use an equivalent in-memory store with the same
bounds and semantics; that fallback is JVM-local and loses pending logins, replay records,
registrations, tombstones, logout-token replay records, and pending logout correlations on
restart, so clustered production nodes must use the database-backed store. OIDC pending
transactions, assertion replay protection, session registrations, revocation tombstones, and the
single-logout replay/correlation records are fully shared across nodes; an OIDC callback
creates/captures its own HTTP session on whichever
node receives it (the normal servlet-container session management — sticky sessions or session
replication — still governs subsequent requests to the authenticated session).

### Login-page SSO buttons, account linking, break-glass, and single logout

The sign-in page renders one button per **enabled** SSO provider (OIDC and SAML), labeled
with the provider's display name. Selecting a button starts that provider's handshake
(`GET /auth/sso/{id}/login` for OIDC, `GET /auth/saml/{id}/login` for SAML) and returns the
user to the originally requested page after sign-in. If the provider list cannot be loaded,
the local sign-in form remains available.

Buttons appear in each provider's configured **Display Order** (see the field table above):
ordered providers first, lowest first, with unordered providers following in Provider ID
order and ties broken by Provider ID — the same deterministic order as the Admin provider
list, so what administrators see in **Admin → SSO Providers** is the order users see at
sign-in. Disabled providers never appear, whatever their display order.

**Login policy (`SSO only`) and break-glass.** When any enabled provider uses the
**SSO only** login policy, the local password form is hidden and local password (and
first-factor passkey) sign-in is rejected by the server after credential verification —
except for **break-glass administrators**: users holding the CMS `Admin` role while
break-glass is enabled. Break-glass is enabled by default and can be turned off per
provider (**Allow break-glass local admin sign-in**), or overridden for emergencies with
`auth.sso.breakGlassLocalAdminEnabled=true|false` in `rxconfig/Server/server.properties`
(the server property wins over provider flags). On the sign-in page, administrators reach
the local form through the **Local administrator sign-in (break-glass)** button, or directly
via `/login?percBreakGlass=1`. Without an enabled SSO-only provider (the default `Hybrid`
policy), local sign-in is unchanged. If SSO configuration is unreadable, sign-in falls back
to hybrid behavior so administrators are never locked out by an IdP misconfiguration.

**Account linking.** Users can explicitly link an external identity
(`provider + subject` — the OIDC `sub`, or for SAML the configured **Stable Attribute** value
when set and otherwise the SAML NameID) to their existing CMS account from
**Profile → Security → Linked identity providers**. Linking starts an IdP handshake from
the signed-in profile session: the server links the validated subject to that CMS account
and returns to the profile; no new session is issued for a claim-mapped account. A subject
already linked to a different CMS account cannot be re-linked. At SSO sign-in, a linked
subject resolves to its linked CMS account. This applies to opaque subjects on both protocols:
OIDC `sub` values and SAML `persistent` NameIDs need not look like CMS user names (they
commonly contain characters such as `=` padding or `/`); the bounded subject is carried
through link resolution and only the resulting CMS user name is validated. A link is also
recorded automatically when an
OIDC sign-in carries a **verified** email (`email_verified=true`); an unverified email
claim never creates a link and never selects an existing account. Unlinking is available
from the same profile section (with confirmation) and affects only the signed-in user's
own links. When the signed-in user has an enrolled MFA factor, unlinking requires a recent
step-up verification (HTTP `428` `STEP_UP_REQUIRED`); the profile prompts inline — with the
passkey option when a passkey is enrolled — and retries the unlink after verification, while
users without MFA enrolled unlink immediately. In clustered production links persist in the shared database table
`PSX_SSO_ACCOUNT_LINK` (see [HA / clustered SSO state](#ha--clustered-sso-state-saml-replay-records-pending-logins-session-registries-revocations-and-single-logout));
the legacy `rxconfig/SsoIdp/account-links.json` registry is imported once on first use after the
schema upgrade and otherwise remains only as the single-node/test fallback. Self-service REST:
`GET /services/sso/account-links` and
`DELETE /services/sso/account-links/{providerId}?subject=...`. Administrators can inspect and
force-unlink a target user's linked identities from **Admin → System Tools → Auth & MFA
Readiness → Factor inspector** (see **Admin SSO account-link management** below); admin
force-unlink requires an enrolled MFA factor, recent Admin step-up MFA, and is audited.

**Single logout (SLO).** Ending an SSO-authenticated CMS session also ends the IdP
session when the provider offers it: OIDC providers redirect to their
`end_session_endpoint` (configured override or discovery) with `id_token_hint` and
`post_logout_redirect_uri`; SAML providers receive a redirect-binding `LogoutRequest`
(NameID/SessionIndex) at their configured IdP SLO URL, signed with the provider's SP
signing key when one is configured (unsigned otherwise). IdP-initiated SAML logout
requests to `/auth/saml/{providerId}/slo` always terminate the receiving browser's CMS
session. When the request carries a valid IdP signature (redirect-binding query
`SigAlg`/`Signature` or POST-binding XML signature) and a matching Issuer, the server
also terminates every other active CMS session registered for the same provider and
NameID/SessionIndex (cross-session single logout); unsigned or unverifiable requests
never affect another user's session. When the IdP answers an SP-initiated logout, its SAML
`LogoutResponse` returns to the same `/auth/saml/{providerId}/slo` endpoint (POST binding with an
XML signature, or redirect binding with a signed query string): the server verifies the signature
against a trusted IdP certificate (primary or staged), the Issuer, the Destination, and — when
present — the `InResponseTo` correlation with the pending SP-initiated `LogoutRequest` it issued
(single-use, 10-minute lifetime, and shared across cluster nodes — see **HA / clustered SSO
state** above), then clears the local session and returns to sign-in. A verified
non-`Success` status is reported the same clean way; unsigned, tampered, or uncorrelated responses
never keep the browser signed in. Local-only sign-out (password/passkey sessions, or
providers without an SLO endpoint) behaves as before and shows the signed-out page.

### OIDC back-channel logout and JWKS rotation diagnostics

OIDC providers can end CMS sessions from the identity provider using **OpenID Connect
Back-Channel Logout 1.0**. Register this CMS's endpoint URL at the IdP as its back-channel logout
URI:

```text
POST /auth/sso/{providerId}/backchannel-logout
```

The IdP POSTs a form-encoded `logout_token` JWT. The server accepts the request (HTTP `200`) only
when the token is signed by a key in the provider's JWKS and:

- `iss` matches the configured Issuer URL and `aud` contains the configured Client ID;
- `iat` is present and no older than 15 minutes;
- `events` contains the `http://schemas.openid.net/event/backchannel-logout` member;
- `nonce` is absent and `jti` is present and not previously used (single-use replay guard);
- at least one of `sid` or `sub` is present.

A valid token terminates the matching CMS session(s) and bumps the `SESSION_VERSION` of every
resolved CMS user, which invalidates the user's remaining sessions on their next request. An
invalid signature, wrong issuer/audience, missing `events`, nonce present, or replayed `jti`
returns HTTP `400` and has **no** session side effects. `GET` on the endpoint returns HTTP `405`.

Admins can inspect OIDC signing-key state from **Admin → SSO Providers → JWKS Diagnostics** on an
OIDC provider row. The panel shows the provider's back-channel and front-channel logout endpoint
URLs, each with a Copy button, the cached signing key ids (`kid`), the last fetch time, the next
scheduled refresh, and
the last JWKS fetch or token-signature error. **Refresh JWKS** performs an SSRF-safe manual
refresh: the server re-fetches only the stored provider's issuer-origin-validated JWKS URI
(redirects never followed, bounded timeouts and response size, no credentials sent, no response
body echoed). The JWKS cache refreshes automatically every five minutes and once immediately when
a token carries a newly rotated signing key; the last good key set keeps serving if a refresh
fails.

### OIDC front-channel logout

OIDC providers that use browser-based logout notifications can instead (or additionally) use
**OpenID Connect Front-Channel Logout 1.0**. Register this CMS's endpoint URL at the IdP as its
front-channel logout URI (the copyable URL is shown, alongside the back-channel URL, in **Admin →
SSO Providers → JWKS Diagnostics** on the OIDC provider row):

```text
GET /auth/sso/{providerId}/frontchannel-logout
```

When the user signs out at the IdP, the IdP renders this URL in a hidden iframe in the browser
with two query parameters: `iss` (the IdP issuer identifier, required) and `sid` (the IdP session
identifier for the session being ended). The server accepts the notification only when the
provider is an enabled OIDC provider and `iss` matches the provider's configured Issuer URL; it
then terminates the CMS sessions registered for that provider and `sid` and bumps the
`SESSION_VERSION` of every resolved CMS user — including users whose sessions were registered on
other nodes — and records a revocation so a delayed sign-in callback for the ended session cannot
recreate it. A valid notification for a `sid` with no matching live session (for example, one
already ended by back-channel logout) still answers HTTP `200` as a no-op. The success response
is a minimal, non-cached page (`Cache-Control: no-store`) designed to load inside the IdP's
iframe; no CMS session is created or exposed by the request. A mismatched `iss`, a disabled or
unknown provider, or missing/invalid parameters return HTTP `400` with no session side effects,
and `POST` on the endpoint returns HTTP `405`.

Front-channel notifications are unsigned by design: the `iss`/`sid` query is the entire
notification, so the server only ever acts on sessions registered for the exact `sid` supplied
and never resolves users by subject. Treat the `sid` as a confidential, opaque session
identifier, and prefer back-channel logout (signed `logout_token`) where your IdP supports it;
front-channel logout complements it for IdPs that notify relying parties through the browser.

### SSO endpoint rate limiting (`429` and `Retry-After`)

The public OIDC (`/auth/sso/*`) and SAML (`/auth/saml/*`) servlet endpoints are protected by
Bucket4j rate limits backed by the shared `sys_authRateLimiter` bean, so unauthenticated
`/login`, `/callback`, `/acs`, `/slo`, `/metadata`, `/jwks`, and logout endpoints cannot be used
to flood the server, exhaust the pending-login state store, or trigger unbounded outbound IdP
calls:

- **Per-source client IP** (`auth.sso.rateLimit.requestsPerIpPerMinute`, default `60` per minute):
  every request to any OIDC or SAML SSO servlet route consumes one token from the caller's IP
  budget. When `requestBehindProxy=true` (read from `server.properties` regardless of the request
  `Host` header), the client address is resolved from `X-Forwarded-For`: with
  `auth.sso.rateLimit.trustedProxies` configured (comma-separated trusted reverse-proxy IP
  addresses or CIDR blocks, for example `10.0.0.0/8, 192.168.1.10`), the chain is walked from the
  socket peer right-to-left, each trusted-proxy hop is skipped, and the first untrusted IP
  literal is the client — so multi-proxy deployments keep distinct client budgets while
  attacker-supplied header prefixes are ignored (a socket peer that is not a listed trusted proxy
  has its headers ignored entirely). With the list empty, the right-most valid IP literal of
  `X-Forwarded-For` (the hop appended by the nearest proxy) is used; a nonempty but malformed
  trusted-proxy list ignores `X-Forwarded-For` and uses the socket peer. Without
  `requestBehindProxy=true` the TCP peer address is always used. The OIDC and SAML servlets share
  this budget.
- **Per-provider handshake** (`auth.sso.rateLimit.loginPerProviderPerMinute`, default `120` per
  minute): requests that start or complete an identity-provider handshake — OIDC `/login` and
  `/callback`, SAML `/login` and `/acs` — additionally consume a token for the addressed provider
  id.

When either budget is exhausted the request is answered with HTTP `429 Too Many Requests` and a
numeric `Retry-After` response header (seconds until the one-minute window refills) plus a fixed
JSON body (`{"status":"rate_limited"}`); no request or IdP data is echoed. The limit is checked
before route handling, so a throttled request creates no HTTP session, persists no pending-login
or replay state row, and performs no outbound identity-provider call. Both limits are read live
from `server.properties` (no restart) and must be at least `1`; invalid or non-positive values
fall back to the defaults. If the shared limiter bean cannot be resolved, both SSO servlets
enforce the limits with one shared node-local Bucket4j limiter (retrying the bean lookup on later
requests so accounting rejoins the shared bean once available); if the limiter itself throws the
request is denied (fail-closed) rather than opening the endpoint.

## SCIM 2.0 provisioning (`/services/scim/v2/*`)

Enterprise identity providers (Okta, Microsoft Entra ID, and similar) can automate user and
group lifecycle management — creation, updates, and immediate deprovisioning — against the
SCIM 2.0 endpoints under `/services/scim/v2/Users` and `/services/scim/v2/Groups`. Provisioning
is **off by default** and is managed by Administrators in **Admin → SSO Providers → SCIM
Provisioning**.

| Endpoint | Methods | Purpose |
|---|---|---|
| `/services/scim/v2/Users` | `GET` (list/filter/sort), `POST` | Create users (`POST` also accepts the `attributes`/`excludedAttributes` projection parameters for its response); list with `filter`, `sortBy`, `sortOrder`, `startIndex`, `count`, and the `attributes`/`excludedAttributes` projection parameters. |
| `/services/scim/v2/Users/{id}` | `GET`, `PUT`, `PATCH`, `DELETE` | Read, fully replace, patch, and deprovision one user. `GET` accepts the `attributes`/`excludedAttributes` projection parameters and honors `If-None-Match` (`304 Not Modified`); `PUT` and `PATCH` also accept the projection parameters for their responses. `PATCH` supports `active`, `displayName`, `externalId`, `emails`, `groups`, `password`, and Enterprise User extension operations. |
| `/services/scim/v2/Users/.search` | `POST` | RFC 7644 §3.4.3 search: a `SearchRequest` body (`filter`, `startIndex`, `count`, `sortBy`, `sortOrder`, `attributes`, `excludedAttributes`) returning the same `ListResponse` as `GET /Users`, for clients that cannot encode complex filters in a query string. |
| `/services/scim/v2/Groups/.search` | `POST` | RFC 7644 §3.4.3 search for groups; same `SearchRequest` body and `ListResponse` semantics as `GET /Groups`. |
| `/services/scim/v2/Groups` | `GET` (list/filter/sort), `POST` | Create groups (`POST` also accepts the `attributes`/`excludedAttributes` projection parameters for its response); list with `filter`, `sortBy`, `sortOrder`, `startIndex`, `count`, and the `attributes`/`excludedAttributes` projection parameters. |
| `/services/scim/v2/Groups/{id}` | `GET`, `PUT`, `PATCH`, `DELETE` | Read, replace membership, patch `members`/`externalId`, and delete one group. `GET` honors `If-None-Match` (`304 Not Modified`), and `GET`, `PUT`, and `PATCH` accept the `attributes`/`excludedAttributes` projection parameters for their response. |
| `/services/scim/v2/Bulk` | `POST` | Run a bounded batch of `POST`/`PUT`/`PATCH`/`DELETE` operations on `/Users` and `/Groups` in one request (max 100 operations, max 1 MiB payload). |
| `/services/scim/v2/ServiceProviderConfig` | `GET` | RFC 7644 discovery document describing the server's SCIM capabilities. |
| `/services/scim/v2/ResourceTypes`, `/services/scim/v2/ResourceTypes/{id}` | `GET` | Discover the `User` and `Group` resource types (`/Users`, `/Groups`). The `User` resource type advertises the optional Enterprise User extension in `schemaExtensions` (`required: false`). |
| `/services/scim/v2/Schemas`, `/services/scim/v2/Schemas/{id}` | `GET` | Discover the supported schemas (`urn:ietf:params:scim:schemas:core:2.0:User`, `urn:ietf:params:scim:schemas:core:2.0:Group`, and the Enterprise User extension `urn:ietf:params:scim:schemas:extension:enterprise:2.0:User`) and their attributes. |

**Discovery and capabilities.** The RFC 7644 discovery endpoints (`ServiceProviderConfig`,
`ResourceTypes`, `Schemas`) require the same SCIM bearer token as the provisioning endpoints.
`ServiceProviderConfig` reports the capabilities the server actually implements: `patch`
supported, `filter` supported (`maxResults` = 1000; RFC 7644 filter grammar with the attributes
listed below), `changePassword` supported, `etag` supported, `bulk` supported (`maxOperations` =
100, `maxPayloadSize` = 1048576), `sort` supported, and an `oauthbearertoken` authentication
scheme. The **Admin → SSO Providers → SCIM Provisioning** panel displays the full discovery
endpoint URLs alongside the SCIM base URL.

**ETag, projection, and conditional requests.** User and Group responses include a strong `ETag`
header whose value matches `meta.version`; the version changes whenever the resource state changes
(email, active flag, group memberships, Enterprise User extension attributes, or group members).
`attributes` and `excludedAttributes` (RFC 7644 §3.9) are accepted on list and single-resource
endpoints and on `POST`, `PUT`, and `PATCH` responses (for example
`POST /services/scim/v2/Users?attributes=userName,emails`). The body contains only the requested
attributes, while the `ETag` (and `meta.version` when `meta` is included) is always computed from
the full resource before projection, so projection never changes the version a client must send
back. Clients can send the `ETag` value in an `If-Match` header on `PUT`, `PATCH`, and `DELETE`: a
stale value returns `412 Precondition Failed` in the SCIM error schema without mutating state.
`If-Match: *` matches any existing resource, and omitting `If-Match` performs the mutation
unconditionally. On `GET /Users/{id}` and `GET /Groups/{id}`, an `If-None-Match` header that
matches the current `ETag` returns `304 Not Modified` with the current `ETag` header and an empty
body (RFC 9110 §13.1.2); matching uses weak comparison (a `W/` prefix on either side is ignored)
and accepts a comma-separated tag list or `*`. A missing or non-matching `If-None-Match` returns
`200 OK` with the resource, any requested projection, and its `ETag`.

**Mapping.** A SCIM user id is the CMS user name; `groups[].value` entries are CMS role names
(groups must already exist as roles before users can reference them). Because CMS users must
belong to at least one role, a group-less SCIM user is assigned the `Default` role when the
install defines one, otherwise the alphabetically first non-Admin role; normalize membership
with a follow-up group sync. A SCIM group is a CMS
role: its `displayName` is the role name and `members[].value` entries are CMS user names
(members must already exist). The primary SCIM email (`emails`, `type=work`) maps to the CMS
email address. SCIM passwords are write-only and never returned; users created without a
password receive a generated CMS password. Role names are immutable: a group `displayName` that
differs from its id is rejected.

**POST /.search.** `POST /services/scim/v2/Users/.search` and `/Groups/.search` (RFC 7644 §3.4.3)
accept a `urn:ietf:params:scim:api:messages:2.0:SearchRequest` body: `schemas`, `filter`,
`startIndex`, `count`, `sortBy`, `sortOrder`, `attributes`, and `excludedAttributes`. The semantics
— filtering, sorting, pagination, and §3.9 projection — are identical to the `GET` list endpoints;
search exists for enterprise IdPs (Microsoft Entra ID, Okta) that send complex requests as a POST
body instead of a query string. `attributes` and `excludedAttributes` are arrays in the RFC form
(a single comma-separated string is also accepted). Defaults match `GET` (`startIndex` = 1,
`count` = 100; `count` = 0 returns all matches up to the 1000-result cap). A missing body, a
`schemas` list that does not carry the SearchRequest URN, `startIndex` below 1, negative `count`,
or malformed projection names return `400` with `scimType: "invalidValue"`; a malformed filter
returns `400` with `scimType: "invalidFilter"`; unauthenticated requests return `401`, all in the
SCIM error schema.

**Enterprise User extension.** Users may carry the optional RFC 7643 §4.2 Enterprise User extension
under the `urn:ietf:params:scim:schemas:extension:enterprise:2.0:User` key: `employeeNumber`,
`costCenter`, `organization`, `division`, `department`, and `manager` (a single-valued reference
with `value`, `$ref`, and `displayName` sub-attributes; a bare manager user-name string is also
accepted and normalized to `{value}`). The extension is advertised as optional
(`schemaExtensions` with `required: false`) on the `User` resource type and is listed by the
`Schemas` discovery endpoint. `POST`, `PUT`, and `PATCH` values round-trip on `GET` and list
responses (the extension URN is added to `schemas` while present); a `PUT` that omits the extension
clears it, as with `externalId`. Like `externalId`, enterprise attributes are stored in the shared
`PSX_SCIM_RESOURCE_METADATA` database table because CMS users have no enterprise fields, and are
cleared when the user is deleted. `PATCH` supports enterprise scalar
paths (bare, e.g. `department`, or schema-qualified, e.g.
`urn:ietf:params:scim:schemas:extension:enterprise:2.0:User:department`), `manager` whole-value
and dot-path targets (`manager.value`, `manager.displayName`, `manager.$ref`), whole-extension
operations addressed by the extension URN itself or carried as a pathless member key, and `remove`
for any of them; unsupported enterprise attributes return `400` with `scimType: "invalidPath"`.

**Filters.** List and `.search` requests on both `/Users` and `/Groups` accept RFC 7644 filters: comparison
operators `eq`, `ne`, `co`, `sw`, `ew`, `pr`, `gt`, `ge`, `lt`, and `le`; boolean logic `and`,
`or`, and `not`; and parenthesized grouping (`not` binds tightest, then `and`, then `or`).
Attribute names, operators, and string comparisons are case-insensitive. Filters are bounded to
4096 characters, 10 nesting levels, and 100 clauses; malformed, unsupported, or excessively
nested expressions return `400` with `scimType: "invalidFilter"`. `pr` matches resources where the
attribute is present and non-empty; a comparison against an absent attribute evaluates to false
(wrap it in `not (...)` to match missing values, for example `not (active eq true)`).

| Resource | Filterable attributes | Type and allowed operators |
|---|---|---|
| Users | `userName`, `id`, `displayName`, `emails.value`, `externalId` | string — `eq`, `ne`, `co`, `sw`, `ew`, `pr`, `gt`, `ge`, `lt`, `le` |
| Users | `active` | boolean — `eq`, `ne`, `pr` (`active eq "false"` matches the inactive user) |
| Users and Groups | `meta.lastModified` | ISO-8601 date-time — `eq`, `ne`, `gt`, `ge`, `lt`, `le`, `pr` |
| Groups | `id`, `displayName`, `externalId` | string — `eq`, `ne`, `co`, `sw`, `ew`, `pr`, `gt`, `ge`, `lt`, `le` |
| Users | `employeeNumber`, `costCenter`, `organization`, `division`, `department`, `manager.value`, `manager.displayName` | string (Enterprise User extension; bare or schema-qualified names such as `urn:ietf:params:scim:schemas:extension:enterprise:2.0:User:department`) — `eq`, `ne`, `co`, `sw`, `ew`, `pr`, `gt`, `ge`, `lt`, `le` |
| Users | `manager` | complex single-valued (Enterprise User extension) — `pr`, or a value-path such as `manager[value eq "bob"]` |
| Users | `emails[type eq "work"].value`, `groups[value eq "Editors"]` | value-path — matches when any entry satisfies the bracketed filter (bare form and `pr` test presence); plain dotted forms such as `groups.value eq "Editors"` also match any entry |
| Groups | `members[value eq "alice"]` | value-path — matches when any member satisfies the bracketed filter; `members.value eq "alice"` likewise matches any member |

An `externalId` sent on `POST`, `PUT`, or `PATCH` is returned on the resource and stored in the
shared `PSX_SCIM_RESOURCE_METADATA` database table (previously the node-local
`rxconfig/Scim/scim-resource-metadata.json` file); `meta.lastModified` records the last SCIM
write, so both are filterable (for example `externalId eq "00u1abc"` or `displayName sw "Eng"
and active eq true`). Because the sidecar is database-backed, metadata written on one cluster node
is immediately visible on every other node.

**PATCH operations.** `PATCH` follows RFC 7644 §3.5.2, including the shapes Microsoft Entra ID
and Okta send: pathless `add`/`replace` operations whose `value` is an attribute object (for
example `{"op": "replace", "value": {"active": false}}` to deactivate, or `{"op": "add",
"value": {"members": [...]}}` on a group) apply each named attribute; `remove` must carry a
`path`. Supported target paths include the plain attributes (`active`, `displayName`,
`externalId`, `emails`, `groups`, `password` on users; `members`, `displayName`, `externalId` on
groups), the Enterprise User paths (scalar attributes, `manager` and its dotted sub-attributes,
and whole-extension operations addressed by the extension URN), the dotted `name.formatted` and
`emails.value` forms, and value-filter paths such as
`emails[type eq "work"].value`, `groups[value eq "Editors"]`, and `members[value eq "alice"]`
(optionally with a trailing `.value`). Semantics are deterministic: `add` on `emails`, `groups`,
and `members` merges with existing values instead of replacing them; a filtered `replace`/`add`
updates the first matching entry (collapsing later matches) or appends when nothing matches;
`remove` with a path but no `value` clears every value at that path, while `remove` with values
deletes only those values. A filtered whole-entry `replace` swaps the matching entries for the
complete payload collection (multi-reference payloads are preserved, never truncated), and a
multi-value payload sent to a scalar `.value` target is rejected with `400`. A malformed PATCH path or value filter returns `400` with
`scimType: "invalidPath"`. Because the CMS stores one primary email address per user, email
operations resolve through the primary (`type=work`) entry.

**Sorting.** List requests on `/Users` and `/Groups` accept `sortBy` with `sortOrder=ascending`
(the default) or `sortOrder=descending`. Sorting is deterministic (ties break by `id`) and is
applied before pagination, so `startIndex`/`count` pages are stable. Attribute names are
case-insensitive and may be schema-qualified. Supported sort attributes are `userName`, `id`,
`displayName`, `externalId`, `emails.value`, `active`, `meta.lastModified`, and the Enterprise
User attributes `employeeNumber`, `costCenter`, `organization`, `division`, `department`, and
`manager.value` for users, and
`id`, `displayName`, `externalId`, and `meta.lastModified` for groups; missing values sort last in
ascending order. An unsupported attribute or order returns `400` with `scimType: "invalidValue"`.

**Attribute projection.** `GET` requests on `/Users`, `/Users/{id}`, `/Groups`, and `/Groups/{id}`
(and the `.search` equivalents) accept the RFC 7644 §3.9 `attributes` and `excludedAttributes`
parameters. Each is a
comma-separated list of attribute names; names are case-insensitive, may be schema-qualified (for
example `urn:ietf:params:scim:schemas:core:2.0:User:emails.value`), and support dot notation for
sub-attributes. `schemas` and `id` are always returned. When `attributes` is supplied, only
`schemas`/`id` plus the requested attributes are returned and `excludedAttributes` is ignored;
otherwise `excludedAttributes` removes the named attributes from the default response.
Supported attributes are `userName`, `displayName`, `externalId`, `emails`
(`emails.value`, `emails.type`, `emails.primary`), `active`, `groups` (`groups.value`,
`groups.display`, `groups.$ref`), the Enterprise User attributes (`employeeNumber`, `costCenter`,
`organization`, `division`, `department`, `manager`, `manager.value`, `manager.displayName`,
`manager.$ref` — bare, schema-qualified, or the whole extension named by its URN), and `meta`
(`meta.resourceType`, `meta.version`,
`meta.location`, `meta.lastModified`) for users, and `displayName`, `externalId`, `members`
(`members.value`, `members.display`, `members.$ref`), and `meta` for groups. Naming a bare
complex attribute (`emails`) selects all of its sub-attributes; naming a sub-attribute
(`emails.value`) selects only that sub-attribute. Well-formed names this server does not support
(for example `name.givenName` — use `displayName` — or `password`) are ignored rather than
causing an error, and `password` is never returned. Malformed names (empty list entries,
leading/trailing/doubled dots, bracket value-paths, or more than one dot) return `400` with
`scimType: "invalidValue"`. For example, `GET /Users?attributes=userName,emails.value` returns
each user with only `schemas`, `id`, `userName`, and `emails[].value`, while
`GET /Groups/{id}?excludedAttributes=members` returns the group without its members. Projection
does not change filtering, sorting, pagination, or the `ETag`/`meta.version` values: the single-resource
`ETag` header is always derived from the full resource, even when `meta` is projected out of the
body.

**Bulk operations.** `POST /services/scim/v2/Bulk` runs a batch of operations against `/Users`
and `/Groups` in one request, using the same bearer authentication, mapping, deprovisioning, and
audit behavior as the single-resource endpoints (including Enterprise User extension values in
`POST`/`PUT`/`PATCH` user payloads). Each operation carries a `method` (`POST`,
`PUT`, `PATCH`, or `DELETE`), a `path` (`/Users`, `/Groups`, or either with a resource id), the
resource `data` (`POST`/`PUT`), and an optional `version` passed as the `If-Match` precondition
(`PUT`/`PATCH`/`DELETE`). A `POST` may also carry a `bulkId`; later operations in the same request
can reference the created resource as `bulkId:{bulkId}` in the path (for example
`/Users/bulkId:u1`) or in any id-carrying position of a `groups`/`members` reference — its
`value`, `display`, or `$ref`, where `$ref` may be the bare `bulkId:{bulkId}` token or a resource
URL ending in it (for example `../Groups/bulkId:g1`); a reference carried only by `$ref` supplies
the created id as its `value`. This is how an initial sync creates a user
and a group and links them in one batch. References must name an earlier successful `POST` of the
matching type; an unresolved or duplicate `bulkId` fails that operation with `400`.

The request is bounded: at most 100 operations and 1 MiB of payload (the values advertised in
`ServiceProviderConfig`); a larger request returns `413` before any operation runs. The response
is always a `200` BulkResponse whose `Operations` entries report each attempted operation's
`method`, `bulkId`, `location`, HTTP `status` (`201` created, `200` replaced/patched, `204`
deleted), and `response` (the resource on success, a SCIM error object on failure). `failOnErrors`
controls abort behavior: when omitted it aborts after the first failed operation, a value of `N`
aborts once `N` operations have failed (the failing operations are still reported; later ones are
not attempted), and `0` attempts every operation. A negative `failOnErrors` returns `400`.

**Authentication and named bearer tokens.** Every `/services/scim/v2/*` request requires
`Authorization: Bearer <token>`. Unauthenticated, invalid, expired, or revoked tokens — including
when provisioning is disabled or no token is configured — return `401` in the SCIM error schema
(`urn:ietf:params:scim:schemas:core:2.0:Error`); all SCIM errors use that schema.

Administrators create **named, scoped, independently revocable** tokens in **Admin → SSO Providers
→ SCIM Provisioning**. Each token has a display name, a subset of these scopes, and an optional
expiry in days (blank = never expires):

| Scope | Grants |
|---|---|
| `users:read` | `GET /Users`, `GET /Users/{id}`, `POST /Users/.search` |
| `users:write` | `POST`/`PUT`/`PATCH`/`DELETE` on `/Users` |
| `groups:read` | `GET /Groups`, `GET /Groups/{id}`, `POST /Groups/.search` |
| `groups:write` | `POST`/`PUT`/`PATCH`/`DELETE` on `/Groups` |
| `bulk` | `POST /Bulk` (in addition to each operation's `users:write`/`groups:write` scope) |

The discovery endpoints (`ServiceProviderConfig`, `ResourceTypes`, `Schemas`) accept any valid,
unexpired token regardless of scope. A valid token that lacks the scope an endpoint requires gets
`403 Forbidden` (SCIM error schema), and the denial is written to the security audit log; an
expired or revoked token gets `401`. The token plaintext is shown exactly once on creation; only
its SHA-256 hash is stored in the shared `PSX_SCIM_CONFIG` / `PSX_SCIM_TOKEN` database tables
(previously `rxconfig/Scim/scim-config.json`) and verification is constant-time.
The panel lists each token's name, scopes, created time, expiry, and last-used time (never token
values), and **Revoke token** removes one token immediately without affecting the others. Each
row also offers **Edit** and **Rotate token**. **Edit** updates the token's display name, scopes,
and expiry (set a new lifetime in days or choose **Never expires (clear expiry)**) in place
without rotating its secret, so existing IdP connections keep working. **Rotate token** mints a
new secret — shown exactly once in the same one-time reveal card as creation — while preserving
the token's id, name, scopes, and expiry; an optional **Overlap grace (minutes, 0 = immediate)**
keeps the previous secret authenticating until that deadline as a temporary
`<name> (previous)` token row (which appears in the table with its expiry and can be revoked
early). With `0` (or blank) the old secret stops authenticating immediately. Both actions require
recent step-up MFA when the administrator has an enrolled factor, prompt inline on HTTP `428`,
and write `SCIM-3007` (metadata updated) or `SCIM-3008` (rotated) audit events. Copy the displayed
SCIM base URL (`https://<cms-host>/Rhythmyx/services/scim/v2`) and discovery endpoint URLs into
the IdP, and enable provisioning.

**Clustered persistence and legacy JSON migration.** SCIM configuration and named bearer-token
hashes, deactivated users, and resource metadata (including `externalId`, `meta.lastModified`, and
Enterprise User extension values) persist in shared database tables (`PSX_SCIM_CONFIG`,
`PSX_SCIM_TOKEN`, `PSX_SCIM_DEACTIVATED_USER`, `PSX_SCIM_RESOURCE_METADATA`) rather than
node-local files, so every cluster node sees token revocations, deactivations, and metadata
updates immediately and the state survives restarts. On first startup with empty SCIM tables,
any existing `rxconfig/Scim/scim-config.json`, `rxconfig/Scim/scim-deactivated-users.json`, and
`rxconfig/Scim/scim-resource-metadata.json` files from a pre-clustered deployment are imported
once into the database (tracked by the `PSX_SCIM_LEGACY_IMPORT` marker row); token hashes,
expiry, deactivation entries, and metadata are preserved, and no plaintext bearer token is stored
or logged. Re-running the import never duplicates rows or restores entries that were later revoked
or reactivated. The JSON files remain only as the migration source (and for isolated unit tests);
after migration the database is authoritative. Database unavailable fails closed (SCIM requests
are treated as unconfigured rather than falling back to node-local files). The Admin Auth & MFA
Readiness report shows a **SCIM Provisioning State (HA Storage)** check (`SSO_SCIM_STORAGE`):
PASS when SCIM state is database-backed with the legacy import recorded, WARN while the legacy
`rxconfig/Scim/*.json` registries are in use, the legacy import has not run yet, or the storage
status is unavailable.

**Legacy single-token configs.** Existing `rxconfig/Scim/scim-config.json` files written before
named tokens (a single `tokenHash`, optional expiry, and the #9239 `previousTokenHash` overlap
slot) are migrated into named full-scope entries (`Legacy token` and, when present,
`Legacy previous token` whose expiry is the overlap deadline) during the one-time import, so
existing integrations keep working until the administrator revokes or replaces them. A
`previousTokenHash` without an overlap deadline is not migrated: under the legacy format it never
authenticated, so it is dropped rather than upgraded to a permanent token. The next configuration
write persists the named `tokens` format. Auth & MFA Readiness reports enabled SCIM tokens that are
expired or expiring within 30 days (including a legacy previous-overlap grace token whose deadline
is closing) as `SSO_SCIM_TOKEN`; rotate by creating a replacement token, updating the identity
provider, then revoking the old token.

<**Rate limiting and abuse protection.** SCIM provisioning enforces Bucket4j rate limits in
`server.properties` (read live, defaults shown in the rollout policy table above):
`auth.scim.rateLimit.failedAuthPerIpPerMinute` caps failed bearer authentication attempts from one
client IP (401 floods), `auth.scim.rateLimit.requestsPerTokenPerMinute` caps valid requests per
bearer token, and `auth.scim.rateLimit.bulkPerTokenPerMinute` applies a stricter per-token budget
to `POST /services/scim/v2/Bulk` requests. When a budget is exhausted the request returns HTTP
`429 Too Many Requests` with the RFC 7644 SCIM error body
(`urn:ietf:params:scim:schemas:core:2.0:Error`, `status: "429"`) and a `Retry-After` response
header (seconds, 60) telling the IdP when to retry. SCIM authentication resolves tokens against a
single loaded registry snapshot per request and persists the throttled `lastUsedAt` bookkeeping
through the same backend (database in clustered deployments, JSON registry otherwise), so
throttling also reduces registry I/O under flood or fast sync loops.

**Deprovisioning.** Setting `active=false` (PUT/PATCH) records the user as deactivated in the
shared `PSX_SCIM_DEACTIVATED_USER` database table (previously
`rxconfig/Scim/scim-deactivated-users.json`) and revokes the user's active CMS sessions
immediately via a `SESSION_VERSION` bump; `GET` and list responses then report `active: false`
and `filter=active eq "false"` matches, until the IdP sets `active=true` (PUT/PATCH), which
clears the deactivation record. `DELETE` revokes sessions, deletes the CMS user, and clears its
deactivation record. If the session revocation fails, the request returns `500` in the SCIM
error schema instead of a success response (`DELETE` leaves the user in place; a failed
inactive create is rolled back, so a retried `POST` can complete it) — configure the
IdP to retry deprovisioning requests that fail this way. System groups (`System`, `Default`)
cannot be deleted via SCIM. Admin configuration REST (`/services/scim/admin/*`, Admin-only,
session authenticated): `GET`/`PUT /services/scim/admin/config` (enable/disable and list
non-secret token summaries: id, name, scopes, created, expires, last-used timestamps),
`POST /services/scim/admin/tokens` (create a named scoped token; body `{name, scopes,
expiresInDays?}`; plaintext returned once), `PUT /services/scim/admin/tokens/{id}` (edit one
named token's non-secret metadata — body `{name, scopes, expiresInDays?}` or `clearExpiry: true`;
omitting both expiry fields keeps the current expiry; the secret is not rotated; returns the
updated token summary), `POST /services/scim/admin/tokens/{id}/rotate` (mint a new secret for one
named token, returned once; optional body `{overlapMinutes?, expiresInDays?}` where
`overlapMinutes` 0–10080 keeps the old secret valid until the grace deadline as a temporary
expiring `<name> (previous)` token and 0/omitted revokes it immediately; omitted `expiresInDays`
keeps the current expiry), `DELETE /services/scim/admin/tokens/{id}`
(revoke one named token immediately), `GET /services/scim/admin/deactivated-users` (list every
user name SCIM has marked `active=false`; body `{users: [{userName}], count}`), and
`DELETE /services/scim/admin/deactivated-users/{userName}` (clear/reactivate one entry, case
insensitive; returns `204`, `404` when the user has no deactivation record, `403` for
non-Admins). Enabling/disabling provisioning, creating/editing/rotating/revoking tokens, and
clearing a deactivated user additionally require recent step-up MFA when the acting administrator
has an enrolled factor (HTTP `428` `STEP_UP_REQUIRED`; the SCIM Provisioning panel prompts inline and
retries the paused mutation once verification succeeds — an enrolled administrator without recent
verification gets `428` and the user remains deactivated; administrators without an enrolled
factor are not blocked). Clearing only removes the deactivation record — the CMS user account is not
modified — so an administrator can reactivate a user whose account was restored locally (for
example after an IdP migration) and the user will be reported `active: true` again by SCIM. Each
cleared entry writes a `SCIM-3104` audit event (`USER_UPDATE`) naming the acting administrator.

**Deactivated users.** The **Admin → SSO Providers → SCIM Provisioning** panel includes a
separate **Deactivated users** table listing every user name in the shared SCIM deactivation
registry (`PSX_SCIM_DEACTIVATED_USER`). Each row has a **Reactivate** action gated by an
in-app confirmation; clearing removes the row, writes the `SCIM-3104` audit event, and makes the
user report `active: true` over SCIM again. Only Administrators can view or clear entries, and
an administrator with an enrolled MFA factor must complete recent step-up verification first
(HTTP `428`; the panel prompts inline and retries reactivation automatically).

## Admin passkey & MFA factor inspector (#9240)

Administrators can inspect one user's enrolled MFA factors — selectively revoking a lost or stolen
passkey or resetting an authenticator app — from **Admin → System Tools → Auth & MFA Readiness →
Factor inspector**, without falling back to full break-glass recovery. Each account row in the
readiness report has an **Inspect factors** action, and the inspector also accepts any username
directly.

The inspector shows enrollment metadata only:

- **Passkeys:** label, transports, creation time, and last-used time for each active passkey.
- **Authenticator app (TOTP):** label, status, creation time, and last-used time.
- **Unused recovery codes remaining** and the account's MFA enrollment state.

Credential secrets are never shown: TOTP seeds (`SECRET_ENC`), WebAuthn public keys, and credential
material are never returned by these APIs, logged, or audited.

Endpoints (all require the **Admin** role; `403` otherwise):

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/services/auth/admin/users/{userName}/factors` | Factor metadata for one user (`404` when the user does not exist). |
| `DELETE` | `/services/auth/admin/users/{userName}/passkeys/{passkeyId}` | Revoke exactly one passkey of the target user. |
| `DELETE` | `/services/auth/admin/users/{userName}/totp` | Reset the target user's TOTP factors. |
| `DELETE` | `/services/auth/admin/users/{userName}/trusted-devices/{deviceId}` | Revoke exactly one trusted MFA device of the target user (#9402). |
| `DELETE` | `/services/auth/admin/users/{userName}/trusted-devices` | Revoke all trusted MFA devices of the target user (#9402). |
| `GET` | `/services/auth/admin/users/{userName}/policy` | Read the user's `accountPolicy` and `mfaEnforcementCohort` (#9400). |
| `PUT` | `/services/auth/admin/users/{userName}/policy` | Update the user's `accountPolicy` and `mfaEnforcementCohort` (#9400). |

The factor inspector also returns metadata-only trusted-device summaries and a count
(`trustedDevices` / `trustedDeviceCount`) alongside passkeys and TOTP factors; raw tokens and
token hashes are never returned. Trusted-device revocation is selective: revoking one device leaves
the target user's other trusted devices valid (the target `SESSION_VERSION` is not bumped for
trusted-device revocation), and all successful admin trusted-device revocations write an audited
`admin_trusted_device_revoke` / `admin_trusted_devices_revoke_all` event with the acting
administrator, target user, and public device id (never token material).

Safety properties of the mutations:

- **Recent step-up MFA required:** the acting administrator must have completed MFA verification
  recently in the same session (HTTP `428` otherwise; the panel prompts inline). This mirrors the
  break-glass recovery requirement and applies to the administrator's own enrollment, not the
  target user's.
- **Selective blast radius:** revoking a passkey removes only that credential; other passkeys and
  the authenticator app stay enrolled. Resetting TOTP revokes the user's active and pending TOTP
  factors but leaves unused recovery codes intact, so a user who still holds another factor can
  re-enroll without break-glass recovery.
- **Sessions invalidated:** both mutations bump the target user's session version, signing out
  active sessions so a revoked credential cannot ride an existing session.
- **Audited:** every successful mutation writes a `PSSystemAuditLogger` security-audit event
  (`admin_passkey_revoke` / `admin_totp_reset`) recording the acting administrator, target user,
  and factor type — never secret material.
- **No self-targeting:** administrators cannot revoke factors on their own account through the
  inspector (use **My profile → Security** instead); the API rejects self-targets with `400`.

After a revocation or reset the target user re-enrolls the factor under **My profile → Security**
(or signs in with a remaining factor). If the revoked/reset factor was the user's only factor and
MFA is required for their cohort, the account returns to the mandatory-enrollment state at next
sign-in; administrators who intend a full lockout recovery should still prefer break-glass recovery.

### Per-user account security policy and MFA enforcement cohort (#9400)

The factor inspector also shows and edits the selected user's account security policy
(`PSX_ACCOUNT_SECURITY.ACCOUNT_POLICY`) and MFA enforcement cohort
(`MFA_ENFORCEMENT_COHORT`):

- **Account policy** is chosen from a strict allowlist: `INTERACTIVE_MFA_REQUIRED` (default for
  interactive human accounts), `SSO_EXTERNAL_MFA` (external identity-provider MFA — for example
  Okta or Entra ID — satisfies the interactive MFA requirement), or `NON_INTERACTIVE_SERVICE`
  (unattended publishing/integration accounts that bypass interactive MFA). The policy takes
  effect at the user's next sign-in evaluation; `auth.mfa.mode` and `auth.mfa.requiredCohorts`
  still apply as documented under **Pilot cohort rollout**.
- **MFA enforcement cohort** is an optional name used when `auth.mfa.mode=cohort` matches
  `auth.mfa.requiredCohorts`. It must be 1–64 characters of letters, digits, `.`, `_`, or `-`,
  starting with a letter or digit (commas, whitespace, and control characters are rejected);
  leave the field blank to clear it. Cohort matching is case-insensitive, so `Pilot-2026` and
  `pilot-2026` are the same cohort. The inspector's editor shows the current effective policy
  and cohort for the inspected user; this replaces direct SQL against `PSX_ACCOUNT_SECURITY`
  for common operations such as tagging an unattended publishing account as a service account.
- **Guardrails:** platform system service accounts (`PercussionAdmin`, `rxserver`, `internal`)
  are shown read-only and must be managed by the platform. Administrators cannot change the
  policy on their own account through the inspector (self-lockout guardrail — ask another
  Administrator), and every update requires the **Admin** role plus recent Admin step-up MFA
  (HTTP `428` otherwise; the panel prompts inline).
- **Audit:** every successful update writes a `PSSystemAuditLogger` event
  (`admin_account_policy_update`) recording the acting administrator, target user, and the
  previous and new policy/cohort values. The panel requires inline confirmation before the
  `PUT` is sent and validates the cohort pattern before arming the save.
- **Switching users mid-save:** selecting another user while a policy save is still in flight
  discards the stale save's result and loads the newly selected user's editor; the new user's
  policy controls stay usable (not left disabled by the earlier save), and the stale response
  never overwrites the displayed user's policy or shows a saved status.
- **Defaults without writes:** inspecting an account that has no `PSX_ACCOUNT_SECURITY` row yet
  reports the effective defaults (`INTERACTIVE_MFA_REQUIRED`, no cohort — or
  `NON_INTERACTIVE_SERVICE` for system accounts) without creating a row. A change takes effect
  the next time sign-in, step-up, or non-interactive channel policy is evaluated for the target
  user; it does not alter existing sessions.
- **Read-only / system-account responses:** `GET` and `PUT` return `{ userName, providerType,
  accountPolicy, mfaEnforcementCohort, mfaEnrollmentState, systemServiceUser, updatedAt }`
  (`updatedAt` is an ISO-8601 UTC timestamp or null when never persisted);
  `systemServiceUser=true` marks accounts whose policy cannot be edited, and updates to system
  accounts are rejected with `409`. Invalid policy or cohort values return `400`, unknown
  targets `404`, and step-up gaps `428`. Policy values are matched against the allowlist
  case-insensitively after trimming and stored in canonical form.

## Admin SSO account-link management (#9401)

Administrators can inspect and force-unlink a user's linked external SSO identities
(`(providerId, subject)`) from **Admin → System Tools → Auth & MFA Readiness → Factor
inspector** (the linked-account section in the user detail), without editing
`rxconfig/SsoIdp/account-links.json` directly. This is intended for offboarding, IdP `sub`
reassignment, and `ALREADY_LINKED_TO_OTHER` collisions where the user cannot unlink from
**My profile → Security** themselves.

Endpoints (all require the **Admin** role; `403` otherwise):

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/services/auth/admin/users/{userName}/sso-links` | List metadata for the target user's linked identities (`providerId`, `providerType`, `subject`, `linkedAtEpochMs`). `404` when the user does not exist. |
| `DELETE` | `/services/auth/admin/users/{userName}/sso-links/{providerId}?subject=...` | Force-unlink exactly one `(providerId, subject)` identity from the target user (`404` when the link does not exist). |

Safety properties:

- **Metadata only:** responses carry the provider id/type, IdP subject (OIDC `sub` or SAML
  NameID/stable attribute), and link timestamp; no secrets, tokens, or credentials ever cross
  this API.
- **Strict validation:** `providerId` must match the provider-id format (a letter followed by up
  to 63 letters, digits, `.`, `_`, or `-`), and `subject` must be non-blank and at most 512
  characters; invalid values return `400`.
- **Enrolled MFA and recent step-up required:** the acting administrator must have an enrolled
  MFA factor and have completed MFA verification recently in the same session. Administrators
  without an enrolled factor receive HTTP `409` until they enroll one; with an enrolled factor
  and no active step-up window the response is HTTP `428` and the panel prompts inline.
- **No self-targeting:** administrators cannot force-unlink their own CMS account's SSO links
  through this endpoint (use **My profile → Security**); self-targets return `400`.
- **Audited:** every successful force-unlink writes a structured `PSSystemAuditLogger` SSO audit
  event (`SSO-2006`, `ACCOUNT_UNLINKED`) with the acting administrator as `actor`, the target
  user as `target`, and detail `provider=<providerId> subjectDigest=<12-hex-prefix> admin=true` —
  the raw subject is never recorded.
- **Selective blast radius:** only the specified `(providerId, subject)` link is removed; the
  user's other linked identities stay intact.

## Admin active SSO session inspection & force sign-out (#9657)

Administrators can inspect a user's active SSO sessions and force a global sign-out from
**Admin → System Tools → Auth & MFA Readiness → Factor inspector** (the active SSO sessions
section in the user detail). Sessions are registered in the shared SSO state store
(`PSX_SSO_SESSION_REGISTRATION`) when an OIDC or SAML sign-in completes, on whichever cluster
node authenticated the user, and removed when the owning HTTP session ends.

Endpoints (all require the **Admin** role; the resource answers `403` otherwise — non-Admin REST
callers may also be rejected earlier by the platform REST auth filter with a `404` default-error
page before the resource runs):

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/services/auth/admin/users/{userName}/sessions` | List the target user's live SSO session registrations (`protocol`, `providerId`, `registrationIdHashPrefix`, `createdAtEpochMs`, `expiresAtEpochMs`). `404` when the user does not exist. |
| `POST` | `/services/auth/admin/users/{userName}/sessions/revoke-all` | Force sign-out everywhere: clear the target's registrations, bump `SESSION_VERSION`, and terminate this node's local SSO sessions. |
| `DELETE` | `/services/auth/admin/users/{userName}/sessions/{sessionHandle}` | Revoke one selected session (#9951): remove only that registration (the opaque `registrationIdHashPrefix` handle) and terminate the matching local session on this node; sibling sessions stay signed in. Returns `404` when the handle is unknown or owned by another user and `409` when the handle matches more than one session. |

Safety properties:

- **Metadata only:** listings carry the protocol, provider id, an opaque 12-hex-character prefix
  of the registration-id hash, and instants only. Raw IdP subjects (OIDC `sub`/SAML NameID),
  session identifiers (`sid`/SAML SessionIndex), and full registration hashes never cross this
  API.
- **Enrolled MFA and recent step-up required:** force sign-out requires the acting administrator
  to have an enrolled MFA factor and a recent MFA verification in the same session (HTTP `409`
  until enrolled, `428` when the step-up window has lapsed; the panel prompts inline and
  retries).
- **No self-targeting, no system accounts:** administrators cannot force sign-out their own
  account through this endpoint, and system service accounts are refused (both HTTP `400`) —
  their sessions are not interactive SSO sessions.
- **Everywhere, immediately:** registrations are removed from the shared store on every node
  (user-name matching is case-insensitive, so IdP-supplied casing cannot hide a session),
  subject-scoped and account-scoped revocation tombstones block sign-ins that were already in
  flight on any node — including a handshake that had no registration row yet — every pending
  MFA/passkey login transaction for the target user is cancelled in the shared database, this
  node's registered OIDC/SAML sessions are terminated at once, and the `SESSION_VERSION` bump
  ends every remaining session (SSO or not) at its next request. The user can sign in again
  normally afterwards.
- **Audited:** every successful force sign-out writes a structured `PSSystemAuditLogger` SSO
  audit event (`SSO-2012`, `SESSIONS_REVOKED`) with the acting administrator as `actor`, the
  target user as `target`, and counts only in the detail
  (`registrationsRemoved=<n> localSessionsTerminated=<n> pendingLoginTxCancelled=<n>`).
- **No false success when pending-login cancellation fails (#9751):** if cancelling the
  target's pending MFA/passkey login transactions fails (for example a transient database
  error), the endpoint answers HTTP `409` with a retry instruction instead of reporting the
  sign-out as complete — a pending challenge that could not be cancelled may still be live on
  another node, so it is never reported as revoked, and no `SSO-2012` success audit is written
  for the failed attempt. The registration removal, `SESSION_VERSION` bump, and local session
  termination have already run by then, and every step is safe to repeat: retry the force
  sign-out (step-up may need to be re-verified inline) until it returns success. Account-scoped
  matching for these operations — SSO registrations and tombstones, pending login transactions,
  and MFA factor, recovery-code, auth-token, and trusted-device rows — is case-insensitive, so
  a session or factor recorded under identity-provider casing (for example `Alice`) is matched
  by the canonical CMS account name (`alice`).
- **Single-session revoke (#9951):** `DELETE /services/auth/admin/users/{userName}/sessions/{sessionHandle}`
  removes exactly the selected registration (the opaque `registrationIdHashPrefix` handle) and
  terminates the matching local session on this node. It never bumps `SESSION_VERSION` and
  records no revocation tombstone, so the target user's sibling sessions stay signed in and
  in-flight sign-ins are unaffected. It still requires the Admin role, refuses the acting
  administrator's own account and system service accounts (HTTP `400`), enforces recent
  step-up MFA when the acting administrator is enrolled (HTTP `428`; administrators without
  an enrolled factor are not blocked), answers `404` when the handle is unknown or owned by
  another user, and `409` when the handle matches more than one session (refresh and retry).
  Every successful single-session revocation writes `SSO-2012` with the acting administrator
  as `actor`, the target user as `target`, and counts only in the detail
  (`singleSession=true registrationsRemoved=1 localSessionsTerminated=<n>` — never the handle,
  provider, subject, or session identifiers). Each session row in the Factor inspector has an
  inline-confirmed **Revoke** button that prompts for step-up MFA inline when the server
  answers `428` and retries.

## Self-service active SSO sessions and sign-out everywhere (#9909)

Signed-in users can see their own active SSO sessions and end them everywhere from
**My profile → Security → Active SSO sessions** (below the linked identity providers
section). Sessions are the same shared registrations (`PSX_SSO_SESSION_REGISTRATION`)
recorded when an OIDC or SAML sign-in completes, on whichever cluster node authenticated
the user.

Endpoints (authenticated self-service; always scoped to the signed-in user — no target
user name is accepted; HTTP `401` when not authenticated):

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/services/auth/mfa/sessions` | List the signed-in user's live SSO session registrations (`protocol`, `providerId`, `registrationIdHashPrefix`, `createdAtEpochMs`, `expiresAtEpochMs`) plus `passkeyAvailable`. |
| `POST` | `/services/auth/mfa/sessions/revoke-all` | Sign out everywhere: clear the signed-in user's registrations, cancel pending login transactions, bump `SESSION_VERSION`, terminate this node's local SSO sessions, and emit an SSO audit event. |
| `DELETE` | `/services/auth/mfa/sessions/{sessionHandle}` | Revoke one selected session (#9951): remove only that registration (the opaque `registrationIdHashPrefix` handle) and terminate the matching local session; sibling sessions stay signed in. Returns `404` when the handle is unknown or owned by another user and `409` when the handle matches more than one session (refresh and retry). |

Safety and behavior properties:

- **Metadata only:** listings carry the protocol, provider id, an opaque 12-hex-character
  prefix of the registration-id hash, and instants only. Raw IdP subjects (OIDC `sub`/SAML
  NameID), session identifiers (`sid`/SAML SessionIndex), tokens, and full registration
  hashes never cross this API, and the profile UI does not display the hash prefix.
- **Step-up when MFA is enrolled:** `POST .../sessions/revoke-all` and
  `DELETE .../sessions/{sessionHandle}` require a recent MFA verification when the signed-in
  user has an enrolled factor (HTTP `428` `STEP_UP_REQUIRED` when the window has lapsed);
  users without an enrolled factor are not blocked. The **Sign out everywhere** button and
  each session row's **Revoke** button open an inline confirmation first, then the inline
  step-up prompt (with the passkey option when a passkey is enrolled) and retry the
  revocation automatically.
- **Single-session revoke (#9951):** **Revoke** on one session row removes exactly that
  registration and terminates the matching session on this node — sibling sessions stay
  signed in, no `SESSION_VERSION` bump is performed, and no revocation tombstone is recorded,
  so in-flight sign-ins for the same account are unaffected. The handle is the same opaque
  12-hex-character registration-hash prefix shown in listings; a handle that does not exist
  or belongs to another user answers `404`, and raw registration ids never cross the API.
  The profile UI drops only the revoked row from the list; a successful single-session
  revocation is audited under `SSO-2012` with `selfService=true singleSession=true` and
  counts only in the detail.
- **Same enforcement as Admin force sign-out:** the self-service revocation reuses the
  shared sequence from the Admin endpoint (#9657), so it clears the shared registrations
  on every node (case-insensitive user matching), records subject-scoped and
  account-scoped revocation tombstones against in-flight sign-ins, cancels the user's
  pending MFA/passkey login transactions in the shared database, bumps `SESSION_VERSION`
  (ending every remaining session — SSO or not — on its next request everywhere), and
  terminates this node's registered OIDC/SAML sessions. The current browser session ends
  on its next request, so the UI shows the confirmation and asks the user to sign in
  again.
- **No false success when pending-login cancellation fails (#9751):** if cancelling pending
  login transactions fails, the endpoint answers HTTP `409` with a retry instruction and
  writes no success audit; the remaining enforcement steps have already run and the action
  is safe to retry.
- **Audited:** every successful self-service sign-out everywhere writes a structured
  `PSSystemAuditLogger` SSO audit event (`SSO-2012`, `SESSIONS_REVOKED`) with the
  signed-in user as `actor` and `target` and counts only in the detail
  (`selfService=true registrationsRemoved=<n> localSessionsTerminated=<n> pendingLoginTxCancelled=<n>`).

## Related

- [Users, roles & security](id:admin-users-roles)
- [Server Operations](id:admin-server-ops)
