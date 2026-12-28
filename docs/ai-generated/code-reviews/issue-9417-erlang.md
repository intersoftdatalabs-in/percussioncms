# Pre-push local code review — issue #9417 (opaque OIDC sub through account linking)

Static gate: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (LLM stage skipped by `--machine-only`; no Ollama). Sanitized via `scripts/sanitize-erlang-review.py`.

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 6 analyzed
- In-diff: 1 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/SsoOidcLoginService.java:1473 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `mapClaims` cognitive=24 (max 20), cyclomatic=18 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

Note (author disposition): non-blocking suggestion. The effective-user-name selection was extracted into `effectiveUserName(...)` in response to the first pass of this finding (cyclomatic 22 → 18); the remaining cognitive-complexity excess is the preexisting role-sync/JIT body of `mapClaims`, out of this slice's scope.

### LLM review (agy / gemini-helium-low)

`codex review` was attempted first and is unavailable on this host right now (usage limit reached); the `agy` fallback ran in read-only plan mode. Sanitized stdout:

no actionable regressions

Reviewed `git diff origin/main...HEAD` (commit `a561aaa737`, 6 files, `+265/-21`):

- [SsoOidcLoginService.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoOidcLoginService.java#L1629-L1671): `boundedSubject` enforces the shared `SsoAccountLinkService.MAX_SUBJECT_LENGTH` (512) and rejects blank or ASCII control-character subjects; `effectiveUserName` resolves `linkedUserName` → `linkingUser` → `resolveUserName` and validates only the resulting CMS user name against `isUsableUserName`, throwing `PROVISIONING_DENIED` before any JIT provisioning or linking when unusable. Auto-linking runs only when `linkedUserName == null && (emailVerified || linkingUser != null)`.
- [SsoAccountLinkService.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoAccountLinkService.java#L71-L75) & [SsoOidcClaimResolution.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoOidcClaimResolution.java#L45-L49): Javadoc-only updates matching the new behavior.
- [authentication-mfa.md](product-docs/8.2/admin/authentication-mfa.md#L572-L580) & [L818-L822](product-docs/8.2/admin/authentication-mfa.md#L818-L822): Product documentation updated in lockstep.
- [SsoOidcClaimResolutionTest.java](projects/sitemanage/src/test/java/com/percussion/apibridge/SsoOidcClaimResolutionTest.java) & [SsoOidcLoginServiceTest.java](projects/sitemanage/src/test/java/com/percussion/apibridge/SsoOidcLoginServiceTest.java#L873-L976): Behavioral unit tests cover linked opaque `sub`, rejected unlinked opaque `sub` with JIT enabled, profile-linking handshake enrollment with `email_verified=false`, and verified-email auto-linking with opaque `sub` preserved.
