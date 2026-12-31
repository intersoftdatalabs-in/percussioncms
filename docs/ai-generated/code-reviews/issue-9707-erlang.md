## Pre-push local code review

### Erlang static gate (mkd-code-review, machine-only)

## Summary

Machine analysis found **3** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 15 analyzed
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

- File: modules/perc-qa-automation/frontend/tests/admin-scim-provisioning.spec.js:110 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 110)
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (2)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:368` -- *Justification*: : adjudicated false positive (#8978) — fake (via in_source_mkd)
- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:377` -- *Justification*: : adjudicated false positive (#8978) — expected (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

Codex primary was quota-limited (`You've hit your usage limit`); agy fallback used per work contract. Skipped LLM stage in the static gate above is the machine-only flag (no Ollama).

no actionable regressions

### Notes
- **[NON-BLOCKING]** [admin-sso-idp.spec.js](modules/perc-qa-automation/frontend/tests/admin-sso-idp.spec.js#L55-L56): `STEPUP_PROVIDER_ID` reuses the `Date.now() + 13` suffix used by `ORDER_SECOND_ID` (no collision because prefixes differ, just a minor naming/consistency nit).
- **[NON-BLOCKING]** [ScimAdminResource.java](rest/src/main/java/com/percussion/rest/scim/ScimAdminResource.java#L222-L223): `clearDeactivatedUser` catches `PSStepUpRequiredException` even though `ScimAdminAdaptor.clearDeactivatedUser` does not invoke `requireStepUpIfEnrolled()` (harmless defensive catch).

### Verified in diff
- Backend step-up enforcement (`requireStepUpIfEnrolled()`) is applied after `requireAdmin()` in all 6 high-risk mutations across `ScimAdminAdaptor` (`setEnabled`, `createToken`, `revokeToken`) and `SsoIdpConfigAdaptor` (`saveConfig`, `deleteConfig`, `importSamlMetadata`).
- Both REST resources map `PSStepUpRequiredException` to HTTP `428` with `{"error": "STEP_UP_REQUIRED", "message": ...}` and document `428` in OpenAPI annotations.
- Both WebUI sections handle `isStepUpRequiredError(err)`, render `InlineStepUpPrompt`, and retry the paused mutation once verified (including snapshotting `targetId`/`metadataXml`/`seq` for SAML metadata import).
- Behavioral unit tests (Java + Vitest), Playwright E2E specs, and [authentication-mfa.md](product-docs/8.2/admin/authentication-mfa.md) are all included and consistent.
