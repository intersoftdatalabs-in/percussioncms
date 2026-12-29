# Erlang pre-commit review — #9167 writeRegistry extraction (SsoIdpConfigAdaptor)

**Status: cli-unavailable, manual review**
**Gate verdict: APPROVE (LGTM for commit of this exact diff) — no [BLOCK] findings, conditional on the implementer's already-running `SsoIdpConfigAdaptorTest` completing green (see Tests)**

## Scope

- Worktree: `.kilo/worktrees/9167-write-registry`, branch `refactor/9167-write-registry`, base `origin/main`; change is uncommitted (HEAD == `origin/main`).
- Diff reviewed: exactly one modified file, `projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java` (+118/−100, `git diff --check` clean). `git status` shows no other modified/untracked production files.
- Persona: canonical Erlang agent read in-worktree (`modules/ai-shared-develop/src/main/resources/agents/erlang-code-review.md` + `skills/erlang-review/SKILL.md` pointer stubs, and `skills/erlang-review/patterns.md`). The XDG persona install (`~/.agents/skills/erlang/`) is absent on this host and `mkd-code-review` is not on PATH (verified), so per the Erlang failure-mode rule this is the legacy manual path against the strict gate: block only on real in-diff bugs, missing behavioral tests, or non-portable path/file I/O. No CLI stdout existed, so nothing to pipe through `scripts/sanitize-erlang-review.py`; this report contains no raw CLI output, home paths, or provider identifiers.
- Independent LLM review (`codex` / `agy` fallback): unavailable on this host (neither binary on PATH) and not run per the pre-commit task brief. Recorded, not blocking this pre-commit verdict; PR-stage dual-model approval remains a host step.
- No builds were run by this reviewer (task brief: implementer's focused test is running in background; do not rerun). No code edits, no commit, no push.

## What changed

`writeRegistry` (`SsoIdpConfigAdaptor.java:3430`) previously inlined two blocks (issue #9167, cognitive 22). The diff extracts them verbatim into two new `private static` helpers, with `writeRegistry` reduced to: resolve file → create parent dirs → build `root/providers` → per-entry `putStoredIdp` → `writeRegistryAtomically(file, parent, root)`:

- `putStoredIdp(ObjectNode providers, String key, StoredIdp s)` — `:3456–3538`, per-provider JSON serialization.
- `writeRegistryAtomically(Path file, Path parent, ObjectNode root) throws IOException` — `:3545–3565`, temp-file write + atomic move.

No signature/API change (`writeRegistry` stays package-private, same parameters/return), no new imports (all types were already imported for the inline code), no other call sites affected (callers at `:425`, `:596`, `:998`, `:1672`, `:2036`, `:2257` unchanged).

## Independent parity verification (reviewer-run, not taken on trust)

A stripped-line comparison (reviewer script, `git show origin/main:…` vs worktree file) proves the extraction is a pure move:

- **Serialization block: 81/81 stripped lines identical** (only `providers.putObject(e.getKey())` → `providers.putObject(key)` and the loop-close/method-close brace differ by construction).
- **Temp-write block: 18/18 stripped lines identical** (createTempFile args, UTF-8 `writeString`, atomic-move with `AtomicMoveNotSupportedException` fallback, `finally` cleanup).

### JSON field order and presence rules — verbatim (`:3458–3537`)

Insertion order into each provider node, unchanged:

`displayName, type, enabled, policy, breakGlassLocalAdminEnabled, jitProvisioningEnabled, roleSyncMode, issuer, clientId, encryptedClientSecret, authorizationEndpoint, tokenEndpoint, tokenEndpointAuthMethod, [tokenEndpointAuthMethodExplicit], jwksUri, userInfoEndpoint, endSessionEndpoint, redirectUri, scopes[], usernameClaim, emailClaim, groupsClaim, prompt, acrValues[], [maxAge], requiredAcrValues[], entityId, ssoServiceUrl, ssoServiceBinding, sloServiceUrl, sloServiceBinding, idpCertificate, idpCertificates[], signingCertificate, encryptedSigningPrivateKey, encryptionCertificate, encryptedEncryptionPrivateKey, stableAttribute, nameIdFormat, [forceAuthn], authnContextClassRef, secondarySigningCertificate, encryptedSecondarySigningPrivateKey, secondaryEncryptionCertificate, encryptedSecondaryEncryptionPrivateKey, metadataUrl, [metadataRefreshIntervalHours], metadataLastRefreshedAt, metadataLastRefreshError, [allowIdpInitiated], claimRoleMappings[]{sourceClaim, externalValue, roleName}`

Presence rules preserved exactly:

- `putText` fields (`:3567–3571`, unchanged helper): written only when non-null and non-blank.
- Unconditional: `type`, `enabled`, `policy`, `breakGlassLocalAdminEnabled`, `jitProvisioningEnabled`, `roleSyncMode`.
- Conditional: `tokenEndpointAuthMethodExplicit` only when `tokenEndpointAuthMethod() != null` (`:3471`); `maxAge` only when non-null (`:3488`); `forceAuthn: true` only when true (`:3509`); `metadataRefreshIntervalHours` only when non-null (`:3524`); `allowIdpInitiated: true` only when true (`:3529`).
- Array fields (`scopes`, `acrValues`, `requiredAcrValues`, `idpCertificates`, `claimRoleMappings`): `withArrayProperty` only inside the loop, so an empty list emits no field — same as before.
- Providers iterate the caller's map in the same order inside the same `root.putObject("providers")` created before the loop (`:3440–3444`).

### Exception wrapping — verbatim

- `IOException` only: `Files.createDirectories` (`:3438`), and everything the helper declares `throws IOException` (`createTempFile :3548`, `MAPPER.writeValueAsString` — `JsonProcessingException ⊂ IOException` — `:3554`, `Files.move :3557/:3560`) propagates to the caller's unchanged catch (`:3446–3448`) → `IllegalStateException("Unable to persist SSO identity providers", e)`. Same type, message, and cause chain as before.
- `AtomicMoveNotSupportedException` only → plain-move fallback with `REPLACE_EXISTING` (`:3559–3561`); a fallback `IOException` is wrapped as above. Unchanged.
- Runtime exceptions propagate **unwrapped**, exactly as before: NPEs from enum `.name()` (`type :3459`, `policy :3461`, `roleSyncMode :3464`), null collections (`scopes()`, `acrValues()`, `requiredAcrValues()`, `idpCertificates()`, `claimRoleMappings()`), or null mapping elements. `putStoredIdp` has no try block and the caller's catch is `IOException`-only, so nothing new is caught or masked. Sequencing also preserved: serialization (`:3442–3444`) runs **before** temp-file creation (`:3445` → `:3547`), so a serialization NPE cannot leak a temp file — identical to the former inline order.
- `registryFile.get() == null` → `IllegalStateException("SSO IdP registry location unavailable")` (`:3432–3434`, outside the try) — unchanged context, not in the diff hunk.
- The only observable delta is stack-trace framing (new helper frames in NPE/`IOException` traces); exception type/message/cause contract is identical. Not a defect.

### Temp cleanup — verbatim

`finally { Files.deleteIfExists(tmp); }` (`:3562–3564`) covers success (path already moved away → no-op), write failure, move failure (including the AMNSE-fallback path), and runtime failure after temp creation. If `createTempFile` itself throws, no temp exists to clean — same as before. (Preexisting nuance, unchanged by this diff and not introduced here: a throwing `deleteIfExists` in `finally` could mask an in-flight failure. Out of scope; do not expand this refactor.)

### Cross-platform path handling — PASS

All filesystem work uses portable NIO: `file.toAbsolutePath().normalize().getParent()` (`:3436`), `Files.createDirectories`, `Files.createTempFile(dir, "idp-configs", ".tmp")`, `Files.writeString(…, UTF_8, TRUNCATE_EXISTING)`, `Files.move`, `Files.deleteIfExists`. No hardcoded `/` or `\` joins, no OS-specific roots. Parent-null fallback preserved verbatim: the caller-computed `parent` (null → skip `createDirectories`, `:3437–3439`) is passed through, and the helper falls back to `Path.of(System.getProperty("java.io.tmpdir"))` (`:3549`). `"idp-configs"`/`.tmp` are leaf-name arguments to the `createTempFile` API, not path joins. The target `file` argument is still the original (non-normalized) path, as before.

### Complexity intent (manual estimate; CLI unavailable, not machine-verified)

`writeRegistry` is now ~3 nesting increments (null-check, parent-check, loop). `putStoredIdp` is flat: 5 loops + 5 conditionals, all at depth 1 (≈10) — the extraction meets the #9167 cognitive-22 target without pushing the leaf over threshold. Host must still confirm with `mkd-code-review` at PR stage.

## Hard-gate scans

- **Behavioral tests:** no new logic is introduced (pure extraction), so no new test is required. The existing `SsoIdpConfigAdaptorTest` is the behavioral companion and exercises this exact path end-to-end (save → registry file → read round-trips): OIDC round-trip + secret redaction (`:123`), SAML signing/encryption/secondary pairs (`:305`, `:331`, `:695`), protocol options (`:423`), key rotation re-encryption (`:832`), delete (`:934`), corrupt-registry reads (`:1036`). Coverage is behavioral, not source-grep. No test files changed by this diff — correct for a behavior-identical move.
- **Change-class closure:** pure internal refactor of private helpers — no new beans, REST surface, WebUI, config keys, packaging, or Spring-context companions. Product docs: N/A (explicit pure-refactor exemption; no operator-visible behavior change). No rule/instruction files touched. No suppressions added. No secrets.
- **Copyright header:** file already carries `Copyright (c) 2026 Intersoft Data Labs, Inc.` (`:2`), untouched. PASS.
- **Patterns scan:** no swallowed exceptions introduced (catch posture identical), no false-green, no non-portable paths, no duplicate declarations (single definitions of both helpers; `grep` shows one definition each).

## Findings

### [BLOCK] — none

### Non-blocking observations (no action required for this diff)

1. `SsoIdpConfigAdaptor.java:3559` — unused catch variable `amnse`, carried over verbatim from the former inline code. Cosmetic/preexisting; not introduced here.
2. `SsoIdpConfigAdaptor.java:3545` — `parent` parameter is nullable by design (null → system temp dir); this is documented in the Javadoc at `:3540–3544`, so the contract is explicit. No annotation change needed in this slice.
3. Machine cognitive-complexity confirmation for #9167 is deferred to the host's PR-stage `mkd-code-review` run (CLI absent here); manual count above indicates the target is met.

## Tests

Not run by this reviewer, per task brief (implementer's focused `SsoIdpConfigAdaptorTest` run was in progress in the same worktree at review time; rerunning would collide). **This approval is conditional on that run completing green before commit; if it fails, this verdict lapses and the failure must be re-reviewed.** The static parity proof above (81/81 + 18/18 stripped lines identical) is the reviewer's independent evidence that the running test is exercising byte-identical serialization/write logic.

## Verdict

**APPROVE.** No in-diff bugs; JSON field order/presence, exception wrapping (`IOException` → `IllegalStateException` unchanged; runtime NPEs still unwrapped), temp cleanup, and cross-platform `Path` handling (including parent-null → `java.io.tmpdir` fallback) are all verbatim from `origin/main`. Pre-commit gate passes for this exact uncommitted diff, subject to (a) the implementer's in-flight `SsoIdpConfigAdaptorTest` finishing green, and (b) host PR-stage steps (`mkd-code-review` machine gate + independent LLM review) at PR time.

Reviewer made no production-code edits, no commit, and no push. Worktree kept as-is (implementer's task worktree; uncommitted change under review).
