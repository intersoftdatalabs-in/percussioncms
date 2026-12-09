## Summary

Machine analysis found **8** finding(s) (3 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 3 analyzed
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

The change correctly separates strict JSON escaping from JavaScript escaping while preserving existing JavaScript output. No actionable regressions were found; all 10 PSTmxJsCatalogTest tests passed under JDK 25.

Verdict: zero in-diff [P0]/[P1]; no [P2]/[P3] recorded. Codex approval holds for the dual-model gate.

## Erlang verdict: LGTM (no in-diff bugs)

Reviewer: Erlang (independent of Work implementer). Date: 2026-12-09 (leftover sweep).
Model: muse-spark-1.3-contributor (own-model PR — dual-model approval recorded; merge authorized by host rule).

- **Correctness (full diff read):** `escapeJson` is strict-JSON correct — apostrophe passes through literally (no escape needed inside double-quoted JSON strings), `"` and `\` escaped, `/` keeps the `\/` form (valid JSON, preserves the `</script>` break-out mitigation), `\b \f \n \r \t`, U+2028/U+2029 and remaining C0 controls emitted as `\uXXXX`. `toJsonDocument` uses `escapeJson` for keys and values; `toJsObjectEntries`/`escapeJs` (`mode=js`) byte-for-byte unchanged, with a test pinning `\'` still present in JS output. The catch-fallback restores the bare apostrophe after `fallbackEscape`. No BLOCK.
- **Behavioral unit tests:** present — `escapeJson_apostropheStaysLiteralAndControlsEscaped` pins, `toJsonDocument_apostropheLocalesStrictJsonValid` covers the literal backslash-apostrophe dashboard wart plus quotes/newlines/slashes and asserts strict validity, `productTmx_apostropheLocales_jsonHasNoInvalidEscapes` validates every backslash escape over full `perc.ui.` documents for 7 ship locales (fr, de, it, es, pt, nl, en-us) and pins the exact reported fr segment. Pass.
- **Portable paths:** new test code uses `Paths.get("src", "main", "resources", "i18n")` (portable); the 3 in-diff suppressions re-verified — correct rule id (`paths.hardcoded_sep`), genuine FPs (JSON-escape assertion strings, not OS paths), issue #7955 + precedent cited. Valid suppressions, gate-exempt.
- **Change-class companions:** no TMX data change, justified — hand-editing translated `<seg>` is forbidden by `modules/perc-i18n/AGENTS.md` (owned by `i18n_translate.py`); the dashboard wart parses correctly under the new escaper and is covered by test. Playwright full-prefix fr leg deferred to follow-up #7957 (blocked on sibling #7956 merge; editing that spec here would thrash) — documented in body, acceptable. Complete.
- **Copyright / product-docs:** no new source files; N/A on product-docs (behavior bug fix, no operator/admin/API surface change). Pass.
- **Preexisting rows (201-205):** same FP class as the adjudicated in-diff suppressions. Covered by open residual #7959 (reuse-and-link; no new issue filed). Non-blocking.

## Residuals

- Reused #7959 (open, p7 tech-debt) for the 5 preexisting `paths.hardcoded_sep` rows in `PSTmxJsCatalogTest.java` (fallbackEscape unicode-escape assertions). Zero new issues filed; `bugs_found` empty.
