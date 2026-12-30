# Pre-push local code review — issue #9484

Static gate: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`

## Summary

Machine analysis found **2** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 10 analyzed
- In-diff: 2 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: system/services/src/com/percussion/services/auth/readiness/impl/PSAuthReadinessService.java:496 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `checkSamlSpCertificates` cognitive=31 (max 20), cyclomatic=15 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: system/services/src/com/percussion/services/auth/readiness/impl/PSAuthReadinessService.java:585 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `checkSamlMetadataRefresh` cognitive=27 (max 20), cyclomatic=12 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-helium-low)

Codex review unavailable (usage limit reached); fell back to `agy --mode plan --model gemini-helium-low` per the night workflow.

no actionable regressions

Reviewed `git diff origin/main...HEAD` (commit `552537ff65`, 11 files, +945/-36):
- [PSAuthReadinessService.java](system/services/src/com/percussion/services/auth/readiness/impl/PSAuthReadinessService.java): `checkSamlSpCertificates` and `checkSamlMetadataRefresh` cleanly distinguish SP certificate roles, handle null/unparseable/expired/expiring-soon/stale/never-refreshed/unreadable states, avoid `int` overflow on `(long) intervalHours + SAML_METADATA_REFRESH_STALE_GRACE_HOURS`, and ignore disabled/non-SAML providers.
- [PSSsoProviderReadinessInput.java](system/services/src/com/percussion/services/auth/readiness/PSSsoProviderReadinessInput.java) & [AuthReadinessAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/AuthReadinessAdaptor.java): backward-compatible constructor preserved, defensive unmodifiable copy on `spCertificates`, and no private keys cross the snapshot boundary.
- [AuthReadinessPanel.tsx](WebUI/src/main/ts/admin/tools/AuthReadinessPanel.tsx), [authentication-mfa.md](product-docs/8.2/admin/authentication-mfa.md), and unit/Playwright tests ([PSAuthReadinessServiceTest.java](system/src/test/java/com/percussion/services/auth/readiness/impl/PSAuthReadinessServiceTest.java), [AuthReadinessAdaptorTest.java](projects/sitemanage/src/test/java/com/percussion/apibridge/AuthReadinessAdaptorTest.java), [AuthReadinessPanel.test.tsx](WebUI/src/test/ts/admin/AuthReadinessPanel.test.tsx), [admin-auth-readiness.spec.js](modules/perc-qa-automation/frontend/tests/admin-auth-readiness.spec.js)) cover the full change class including product docs and behavioral boundaries.
