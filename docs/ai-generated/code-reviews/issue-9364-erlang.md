# Pre-push local code review — issue #9364

Erlang static gate (`mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`, sanitized):

## Summary

Machine analysis found **6** finding(s) (3 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 28 analyzed
- In-diff: 0 finding(s); preexisting: 6
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: system/src/main/java/com/percussion/extension/PSExtensionHandler.java:583 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 583)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ExtensionAdaptor.java:425 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `buildDef` cognitive=26 (max 20), cyclomatic=16 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java:3290 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `writeRegistry` cognitive=24 (max 20), cyclomatic=16 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (3)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:314` -- *Justification*: : adjudicated false positive (#8978) — fake (via in_source_mkd)
- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:323` -- *Justification*: : adjudicated false positive (#8978) — expected (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/ExtensionAdaptor.java:223` -- *Justification*: : adjudicated FP (issue #8261, precedent #6325/#5898/#5910/#5927) (via in_source_mkd)

</details>


### LLM review (agy / gemini-helium-low)

Codex (`codex review`) was attempted first and is unavailable on this host right now (usage limit); per work.md step 6a the agy fallback in read-only plan mode was used instead. Its single [NON-BLOCKING] finding (scheduled refresh reporting applied when the stored-URL guard skipped) was fixed before this report was finalized.

Reviewed `git diff origin/main...HEAD` (empty) and the uncommitted working-tree diff (`git diff origin/main`, 17 files, +1301/−37).

No `[BLOCK]` findings.

### Findings

- `[NON-BLOCKING]` [SsoIdpConfigAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java#L2099-L2106): `refreshSamlMetadataInBackground` unconditionally returns `true` after calling `applyParsedMetadata(...)`, even when `applyParsedMetadata` skipped applying the fetched metadata because `stored metadataUrl changed during fetch`. (`refreshDueSamlMetadataProviders` ignores the return value, so this only affects direct callers/tests checking the boolean.)

### Summary

All required change-class companions are present (REST DTO/Javadoc, sitemanage adaptor + unit tests, `SsoAuditErrorCodes` `SSO-2009`/`SSO-2010` + test, WebUI API/types/form + Vitest tests, `CmsUi.tmx` + parity test, Playwright spec, and `product-docs/8.2/admin/authentication-mfa.md`). SSRF validation, lock-free fetching, error sanitization/length capping, and server-maintained field preservation on save are all properly handled.

No actionable regressions.
