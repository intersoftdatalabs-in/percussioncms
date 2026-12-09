## Summary

Machine analysis found **8** finding(s) (3 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- In-diff: 3 finding(s); preexisting: 5
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: modules/perc-i18n/src/test/java/com/percussion/i18n/PSTmxJsCatalogTest.java:201 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 201)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: modules/perc-i18n/src/test/java/com/percussion/i18n/PSTmxJsCatalogTest.java:202 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 202)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 3 -- Severity: bug

- File: modules/perc-i18n/src/test/java/com/percussion/i18n/PSTmxJsCatalogTest.java:203 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 203)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 4 -- Severity: bug

- File: modules/perc-i18n/src/test/java/com/percussion/i18n/PSTmxJsCatalogTest.java:204 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 204)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 5 -- Severity: bug

- File: modules/perc-i18n/src/test/java/com/percussion/i18n/PSTmxJsCatalogTest.java:205 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 205)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (3)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `modules/perc-i18n/src/test/java/com/percussion/i18n/PSTmxJsCatalogTest.java:169` -- *Justification*: : adjudicated intentional (issue #7955) — asserts (via in_source_mkd)
- `paths.hardcoded_sep` on `modules/perc-i18n/src/test/java/com/percussion/i18n/PSTmxJsCatalogTest.java:172` -- *Justification*: : adjudicated intentional (issue #7955) — asserts (via in_source_mkd)
- `paths.hardcoded_sep` on `modules/perc-i18n/src/test/java/com/percussion/i18n/PSTmxJsCatalogTest.java:362` -- *Justification*: : adjudicated intentional (issue #7955) — (via in_source_mkd)

</details>

### Codex review

The change correctly separates strict JSON escaping from JavaScript escaping while preserving the JavaScript output path. No actionable regressions were found; all 10 PSTmxJsCatalogTest tests passed under JDK 25.
