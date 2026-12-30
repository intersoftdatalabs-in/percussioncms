# Erlang review — issue #9646 (assetViewUrl / XSL PSSecureXSLUtils TransformerException)

## Pre-push local code review

```text
## Summary

Machine analysis found **2** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 5 analyzed
- In-diff: 0 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: modules/extensions-main/src/main/java/com/percussion/cas/PSAddAssemblerInfo.java:773 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 773)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: suggestion

- File: modules/extensions-main/src/main/java/com/percussion/cas/PSAddAssemblerInfo.java:877 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `transformStylesheet` cognitive=39 (max 20), cyclomatic=31 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.
```

### Codex review

```text
No actionable defects were identified. The XML-security module build and new tests passed; system-module verification was blocked by a stale locally installed XML-security dependency missing the new method.
```

Codex note: its standalone attempt to compile the `system` module resolved the
previously installed `perc-xml-security` SNAPSHOT from `~/.m2` (missing the new
method). The reactor build in this branch (`./mvnw -pl
modules/perc-xml-security,system,modules/extensions-main -am package`) compiled
and ran the full suites green (see PR build evidence).
