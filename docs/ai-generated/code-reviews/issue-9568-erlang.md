# Pre-push local code review — issue #9568

Branch: `fix/issue-9568-sso-idp-bundle-export-import` (base `origin/main`)

## Static gate (`mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`)

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 20 analyzed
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

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java:1057 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `importBundle` cognitive=36 (max 20), cyclomatic=28 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

LLM review (codex/agy): codex usage-limited -> agy (gemini-helium-low) fallback.

no actionable regressions

Reviewed `git diff origin/main...HEAD` (commit `f0a2b8ea42`, 22 files changed, +2618 / -3) across the `rest` DTOs/resource, `sitemanage` adaptor, `WebUI` API/UI, i18n, tests, and `product-docs`. No `[BLOCK]` or `[NON-BLOCKING]` issues found in the reviewed diff:

- **Secret redaction & fail-closed import**: [SsoIdpConfigBundle.java](rest/src/main/java/com/percussion/rest/sso/SsoIdpConfigBundle.java#L118-L161) strips write-only secret fields before emitting `***REDACTED***` markers from `*Configured` flags; [SsoIdpConfigAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java#L1057-L1240) enforces Admin auth, validates format/schema version and all entries before writing atomically under `registryLock`, preserves stored secrets on redacted placeholders, rejects the whole apply on any row error, and logs redacted audit entries.
- **API & UI**: [SsoIdpConfigsResource.java](rest/src/main/java/com/percussion/rest/sso/SsoIdpConfigsResource.java) sets `Cache-Control: no-store` and `Content-Disposition: attachment` on export; [ssoIdpApi.ts](WebUI/src/main/ts/api/sso/ssoIdpApi.ts) and [SsoIdpSection.tsx](WebUI/src/main/ts/admin/sso/SsoIdpSection.tsx) handle preview/apply, busy states, and 403/session-redirect errors cleanly.
- **Companions**: Includes unit tests (`rest`, `sitemanage`, `WebUI`), i18n (`CmsUi.tmx` + `PSAdminSsoMessagesTmxParityTest.java`), Playwright coverage (`admin-sso-idp.spec.js`), and product docs (`product-docs/8.2/admin/authentication-mfa.md`).
