# Pre-push code review — issue #9846

## Erlang static review (mkd-code-review `analyze --format markdown --gate advisory --machine-only`)

## Summary

Machine analysis found **2** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 15 analyzed
- In-diff: 0 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/assembly/AssemblyHost.tsx:1243 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `metadataValidationErrors` cognitive=26 (max 20), cyclomatic=7 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: WebUI/src/main/ts/assembly/RichTextToolbar.tsx:156 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `describeFormatButton` cognitive=3 (max 20), cyclomatic=24 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

No actionable defects were identified in the changes against the supplied merge base. All 161 tests across the four affected focused suites passed; live-CMS Playwright verification was not performed.

Codex round history: in-diff findings were fixed across rounds (managed inline-template relationship ids, semantic/nested block classification, anchor-hosted and enclosing-link insert refusals, SVG SMIL animation rejection, cross-cell inline insert refusal, attribute-aware changed-only unsafe HTML save gate including parsed-root attributes, manual path invalidation of the picked variant, preserving author-entered text during async resolution, and keeping region focus after apply so the preview does not auto-commit before Save). Every finding shipped with a Vitest regression test; the final round reported no actionable defects. LLM stage of mkd-code-review skipped by `--machine-only` (no local Ollama); machine findings 0 in-diff.
