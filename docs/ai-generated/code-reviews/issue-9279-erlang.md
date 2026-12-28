## Summary

Machine analysis found **4** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 29 analyzed
- In-diff: 1 finding(s); preexisting: 3
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: system/src/main/java/com/percussion/data/PSConditionalEvaluator.java:952 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `makeComparable2Obj` cognitive=44 (max 20), cyclomatic=36 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: bug

- File: system/src/main/java/com/percussion/data/PSConditionalEvaluator.java:1143 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `compareWithNumericSet` cognitive=43 (max 20), cyclomatic=35 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: system/src/main/java/com/percussion/data/PSConditionalEvaluator.java:319 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `tokenize` cognitive=26 (max 20), cyclomatic=14 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 4 -- Severity: suggestion

- File: system/src/main/java/com/percussion/data/PSConditionalEvaluator.java:1282 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `compareWithTextSet` cognitive=34 (max 20), cyclomatic=16 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

Codex was unavailable (usage limit: ChatGPT/Codex usage limit reached); per contract the agy `gemini-helium-low` plan-mode fallback was used for the independent LLM review.

### LLM review (agy / gemini-helium-low)

No `[BLOCK]` findings.

### `[NON-BLOCKING]`

- [PSConditionalEvaluator.java:1225](system/src/main/java/com/percussion/data/PSConditionalEvaluator.java#L1225) — The `if (dateFormat != null)` guard was removed from the `BETWEEN` branch (lines 1225 and 1232), so a null `dateFormat` now relies on `catch (Exception ignore)` instead of a direct null check.
- [PSDataConverter.java:375](system/src/main/java/com/percussion/data/PSDataConverter.java#L375) — `case DATATYPE_NUMERIC:` and `default:` both return `number` redundantly.
- [PSCharacterSetTest.java:312](system/src/test/java/com/percussion/xsl/encoding/PSCharacterSetTest.java#L312) — `new InputStreamReader(actualIn, encoding)` replaces malformed bytes with `\uFFFD` instead of throwing, so the comment claiming parsing fails on invalid bytes in the expected encoding is slightly overstated (a mismatch still fails the XML equality check against `expectedDoc`).
- [PSSecurityProviderConverterTest.java:68](system/src/test/java/com/percussion/design/objectstore/legacy/PSSecurityProviderConverterTest.java#L68) — Pre-existing unclosed `new FileInputStream(legacyFile)` passed directly to `createXmlDocument`, and `getResourceAsStream` at line 90 has no null check before `Files.copy`.
