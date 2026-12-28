## Summary

Machine analysis found **4** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 7 analyzed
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

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java:2873 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `writeRegistry` cognitive=22 (max 20), cyclomatic=15 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/SsoSamlLoginService.java:1378 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `mapIdentity` cognitive=22 (max 20), cyclomatic=16 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (2)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:312` -- *Justification*: : adjudicated false positive (#8978) — fake (via in_source_mkd)
- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:321` -- *Justification*: : adjudicated false positive (#8978) — expected (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

_Codex initial review flagged two in-diff P2 findings (exact-name stable-attribute lookup; preserve the stored stable attribute when an existing Admin save omits it); both were fixed and re-verified before this final pass. The Codex re-run hit the provider usage limit, so the agy fallback ran against the corrected working diff._

Note: `git diff origin/main...HEAD` returned no output because the changes on `fix/issue-9422-saml-stable-attribute` are currently unstaged in the working tree. The review below covers `git diff`.

**no actionable regressions**

All seven modified files are consistent, narrowly scoped to `#9422`, and follow repo conventions:
- **Wire & storage contract:** [SsoIdpConfig.java](rest/src/main/java/com/percussion/rest/sso/SsoIdpConfig.java) adds `stableAttribute` and `effectiveStableAttribute()` (non-bean helper). [SsoIdpConfigAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java) preserves the stored value when omitted (`null`), clears it on explicit blank, rejects email attribute names on save and in `collectSamlProblems`, and persists/reads it through `StoredIdp`, `storedFromNode`, `writeRegistry`, `toWire`, `applyParsedMetadata`, `withOidcDiscovery`, and `withSecrets`.
- **Login & security:** [SsoSamlLoginService.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoSamlLoginService.java) resolves the account selector by exact (case-sensitive) attribute name, fails closed on missing/ambiguous/control-char/overlong values, refuses email attributes as defense in depth, records account links under `linkSubject`, and keeps the asserted `nameId` as the result subject for Single Logout.
- **Docs & tests:** [authentication-mfa.md](product-docs/8.2/admin/authentication-mfa.md) documents the new option, and [SsoIdpConfigsResourceTest.java](rest/src/test/java/com/percussion/rest/sso/SsoIdpConfigsResourceTest.java) covers wire round-tripping (alongside the modified `SsoIdpConfigAdaptorTest.java` and `SsoSamlLoginServiceTest.java`).
