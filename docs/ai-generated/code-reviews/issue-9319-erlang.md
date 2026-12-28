# Pre-push local code review — issue #9319

## mkd-code-review (Erlang, machine-only)

## Summary

Machine analysis found **2** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 15 analyzed
- In-diff: 1 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ConfigurationCatalog.java:745 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `validateAndNormalize` cognitive=24 (max 20), cyclomatic=19 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ConfigurationCatalog.java:800 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `validateInteger` cognitive=24 (max 20), cyclomatic=17 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

Notes: LLM stage skipped (`--machine-only`, no local Ollama per operator direction); the two `complexity.cognitive` suggestions are pre-existing in `ConfigurationCatalog.validateAndNormalize`/`validateInteger` (the latter flagged in-diff only because the file gained new definitions above it). 0 blocking bugs.

### Codex review

Round 1 (`codex review --base origin/main`, medium effort) — findings and resolutions:

The new authenticator restrictions rely on unverified attestation identities, and malformed nonblank allowlists can silently become unrestricted. Both issues undermine the advertised policy enforcement.

Full review comments:

- [P1] Verify attestation before enforcing authenticator identity policy — system/services/src/com/percussion/services/auth/mfa/impl/PSPasskeyService.java:409-414
  When direct attestation or AAGUID restrictions are configured, this check still relies on `WebAuthnManager.createNonStrictWebAuthnManager`, which installs null attestation-statement and certificate-trust verifiers. Rejecting only the `none` format therefore does not establish that the attestation or claimed authenticator identity is trustworthy, making the new restrictions ineffective as security controls. Configure real statement verification and an appropriate trust policy before treating AAGUIDs as authenticated device identities.

- [P2] Reject empty entries in nonblank AAGUID policy lists — system/services/src/com/percussion/services/auth/mfa/impl/PSWebAuthnConfigResolver.java:130-133
  When an operator sets `auth.webauthn.allowedAaguids` directly in server.properties to a nonblank value containing only commas or comma-separated whitespace, this parser returns an empty set, which permits every authenticator instead of failing closed. It also silently accepts empty entries that the configuration catalog rejects. Split with trailing-empty preservation and reject blank entries whenever the overall property is nonblank.

Resolutions (commit `8ac952562c`):
- P2 fixed: `PSWebAuthnConfigResolver.parseAaguidsCsv` splits with trailing-empty preservation and rejects blank entries in any non-blank list (fail closed), matching ConfigurationCatalog validation; resolver tests cover commas-only and trailing-comma values.
- P1 partially fixed in-scope: when `direct` attestation or an AAGUID list is configured, registration finish now uses a manager with real attestation statement verifiers (packed, FIDO U2F, Android Key, Apple Anonymous, TPM) plus self-attestation trustworthiness, so forged packed signatures are rejected (behavioral test with corrupted packed signature). Certificate-chain trust to manufacturer roots / FIDO MDS remains unconfigured (`NullCertPathTrustworthinessVerifier`) and is filed as residual #9436; docs state this boundary explicitly.

Round 2 (same command, on the fixed diff):

No actionable regressions were identified relative to the supplied merge base. The changes preserve default enrollment behavior and add policy validation, tests, UI metadata, and product documentation.
