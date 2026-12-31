## Pre-push local code review

### Erlang static gate (mkd-code-review, machine-only)

## Summary

Machine analysis found **3** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 11 analyzed
- In-diff: 0 finding(s); preexisting: 3
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java:1130 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `importBundle` cognitive=37 (max 20), cyclomatic=29 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (2)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:417` -- *Justification*: : adjudicated false positive (#8978) — fake (via in_source_mkd)
- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:426` -- *Justification*: : adjudicated false positive (#8978) — expected (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

codex review unavailable (usage limit); agy fallback per night-gates step 6a.

No actionable regressions found in `git diff origin/main...HEAD` (11 files, `39c7b3e3be`).

Summary of what was checked:
- **Backend gating** ([SsoIdpConfigAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java)): `importBundle` (`!dryRun`), `refreshOidcDiscovery`, and `refreshSamlMetadata` all call `requireStepUpIfEnrolled()` before mutating state or contacting the external IdP, while keeping dry-run previews and scheduled background refreshes ungated.
- **REST contract** ([SsoIdpConfigsResource.java](rest/src/main/java/com/percussion/rest/sso/SsoIdpConfigsResource.java)): HTTP `428` OpenAPI annotations added for all three endpoints; `PSStepUpRequiredException` mapping verified by [SsoIdpConfigsResourceTest.java](rest/src/test/java/com/percussion/rest/sso/SsoIdpConfigsResourceTest.java).
- **WebUI** ([SsoIdpSection.tsx](WebUI/src/main/ts/admin/sso/SsoIdpSection.tsx), [ScimProvisioningSection.tsx](WebUI/src/main/ts/admin/sso/ScimProvisioningSection.tsx)): step-up pause/retry snapshots preserve the target ID, URL/bundle text, and `editorSeq` cleanly; lazy `getMyMfaStatus()` fetch has a `cancelled` cleanup guard and fails safe to `false`.
- **Tests & docs**: unit tests in `SsoIdpConfigAdaptorBundleTest.java`, `SsoIdpConfigAdaptorTest.java`, `SsoIdpConfigsResourceTest.java`, `SsoIdpSection.test.tsx`, `ScimProvisioningSection.test.tsx`, Playwright E2E in [admin-sso-idp.spec.js](modules/perc-qa-automation/frontend/tests/admin-sso-idp.spec.js), and operator docs updated in [authentication-mfa.md](product-docs/8.2/admin/authentication-mfa.md).

**Non-blocking note:**
- [ScimProvisioningSection.tsx](WebUI/src/main/ts/admin/sso/ScimProvisioningSection.tsx#L114-L135) and [SsoIdpSection.tsx](WebUI/src/main/ts/admin/sso/SsoIdpSection.tsx#L250-L271): `[NON-BLOCKING]` identical lazy `getMyMfaStatus()` effect is duplicated across both components (could be a shared helper later if more step-up prompts are added).
