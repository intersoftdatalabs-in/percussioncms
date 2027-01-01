## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 27 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java:1221 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `importBundle` cognitive=38 (max 20), cyclomatic=29 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

LLM review (codex): unavailable (OpenAI Codex usage limit reached; fallback to agy/gemini-helium-low).

### LLM review (agy / gemini-helium-low)

no actionable regressions

Reviewed `git diff origin/main...HEAD` (commit `838560b5af`, 28 files) per repo `AGENTS.md`:

- **Persistence & concurrency (`system/services/src/com/percussion/services/auth/impl/PSSsoIdpConfigDao.java`, `projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java`)**: Per-provider row mutations with optimistic version checking (`replaceProvidersIfVersion` / `bumpVersion`), proper transaction demarcation, provider ID validation, and constraint-violation race handling. Secrets remain encrypted; no plaintext secret logging or exposure.
- **Legacy migration (`projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigStoreResolver.java`)**: Idempotent one-time import guarded by the DB marker row (`legacy-json-v1`), safe `Path`/`Files` APIs with UTF-8 encoding, and retryable on unreadable/missing file.
- **Schema & companions**: `cmsTableDef.xml` and hermetic test `schema.sql`/`persistence.xml` match the new entities; `AuthReadinessPanel.tsx`, `AuthReadinessAdaptor.java`, `PSAuthReadinessService.java`, `product-docs/8.2/admin/authentication-mfa.md`, unit/hermetic tests, and Playwright spec (`modules/perc-qa-automation/frontend/tests/admin-auth-readiness.spec.js`) are all updated in lockstep.
