## Summary

Machine analysis found **4** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 18 analyzed
- In-diff: 0 finding(s); preexisting: 4
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/SsoOidcLoginService.java:1003 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `mapClaims` cognitive=25 (max 20), cyclomatic=19 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/SsoSamlLoginService.java:1190 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `mapIdentity` cognitive=22 (max 20), cyclomatic=16 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (2)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:310` -- *Justification*: : adjudicated false positive (#8978) — fake (via in_source_mkd)
- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:319` -- *Justification*: : adjudicated false positive (#8978) — expected (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

Codex was unavailable (usage limit), so the agy fallback ran per night-gates step 6a. Sanitized output:

**no actionable regressions**

All changes are in the uncommitted working tree (`git diff origin/main...HEAD` is empty), plus 3 untracked files ([SsoRoleSync.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoRoleSync.java), [SsoRoleSyncMode.java](rest/src/main/java/com/percussion/rest/sso/SsoRoleSyncMode.java), and [live-proof-9316-sso-role-sync.png](docs/ai-generated/proofs/live-proof-9316-sso-role-sync.png)). Change-class closure is complete across REST, `sitemanage`, `WebUI`, `perc-i18n`, `perc-qa-automation`, and `product-docs/8.2`.

- `[NON-BLOCKING]` [authentication-mfa.md:441](product-docs/8.2/admin/authentication-mfa.md#L441) — Doc states that authoritative role sync records "the added and removed roles" in the SSO audit log; the diff does not modify audit logging in [SsoOidcLoginService.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoOidcLoginService.java) or [SsoSamlLoginService.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoSamlLoginService.java), so verify the preexisting audit call already emits both lists.
