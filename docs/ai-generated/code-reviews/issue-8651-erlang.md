## Summary

Machine analysis found **6** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 38 analyzed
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

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ControlAdaptor.java:343 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 343)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ControlAdaptor.java:601 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 601)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 3 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ControlAdaptor.java:603 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 603)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 4 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ControlAdaptor.java:605 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 605)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 5 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ControlAdaptor.java:607 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 607)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 6 -- Severity: bug

- File: projects/sitemanage/src/test/java/com/percussion/apibridge/ControlAdaptorWriteTest.java:496 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 496)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-helium-low)

no actionable regressions

Reviewed `git diff origin/main...HEAD` (2 commits, 39 files: 5 `rest` DTOs, 5 `apibridge` adaptors, `WebUI` API/panel updates, unit tests, Playwright spec + proof screenshot, and `product-docs/8.2/developer/rest.md`):

- **DTO & adaptor migration**: `ControlDef`, `LocaleDetail`, `ServerConfigSummary`, `SharedFieldGroupDetail`, and `SystemDefDetail` consistently switch `designGaps` from `List<String>` to `List<DesignGap>`, matching the adaptor `DESIGN_GAPS` constants and `DesignGap.of(code, message)` usage.
- **WebUI normalization & rendering**: `controlsApi.ts`, `localesApi.ts`, `serverConfigsApi.ts`, `systemDefApi.ts`, and the corresponding detail panels consistently use `normalizeContentTypeDesignGaps` / `designGapKey` / `designGapCode` / `formatDesignGap`. No remaining code references to removed helpers (`asControlGapList`, `withoutStaleControlWriteGap`, `withoutStaleServerConfigWriteGap`, `asServerConfigGapList`).
- **Tests & docs**: `DesignGapTest`, `DesignGapsPayloadDedupTest`, adaptor tests, WebUI tests, Playwright spec, and `product-docs/8.2/developer/rest.md` are updated in lockstep.
