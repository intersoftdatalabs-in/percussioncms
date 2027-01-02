# Pre-push local code review — issue #9874

## Erlang static gate (mkd-code-review --machine-only)

## Summary

Machine analysis found **4** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 10 analyzed
- In-diff: 4 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/assembly/RichTextToolbar.tsx:160 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `describeFormatButton` cognitive=3 (max 20), cyclomatic=24 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: WebUI/src/main/ts/assembly/richTextCommands.ts:2155 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `buildRichTableGrid` cognitive=33 (max 20), cyclomatic=17 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: WebUI/src/main/ts/assembly/richTextCommands.ts:2266 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `mergeRichTableCells` cognitive=40 (max 20), cyclomatic=28 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 4 -- Severity: suggestion

- File: WebUI/src/main/ts/assembly/richTextCommands.ts:2388 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `splitRichTableCell` cognitive=21 (max 20), cyclomatic=16 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

Codex rounds 1–3 raised four real in-diff [P2] findings, all fixed with behavioral tests before this report:

1. (r1) Oversized `colspan`/`rowspan` attributes (HTML caps spans at 1000 / 65534; browsers clamp) could allocate unbounded grid occupancy or split into more cells than the rendered span — fixed by clamping spans to the HTML ceilings in the logical grid, refusing merge rectangles past the ceilings, and treating invalid negative spans as an effective span of one.
2. (r1) Table caption commands resolved the table through `caretTableContext` (requires a cell/row ancestor), so an enabled Table caption control silently failed when the caret sat inside an existing `<caption>` — fixed: caption read/set/remove resolve the innermost ancestor table of the selection start, and the caret-in-caption path has a behavioral test.
3. (r2) Explicit span attributes whose effective span is one (`rowspan="0"` in its group's last row, `rowspan="2"` in a one-row group) still tripped the #9845 merged-cell structural-edit guard while Split refused to act — fixed: Split normalizes such declared spans away.
4. (r2) Negative `rowspan` was clamped to `0` and thus read as "span to end of row group" instead of the browser's effective span of one — fixed: the raw integer is kept and only literal `0` keeps the end-of-group meaning.

Final Codex round (on the reviewed tip, after all fixes):

> No actionable regressions were identified in the changes. Both affected frontend test files passed, covering 144 tests; Maven and live-CMS verification were not run.

Static gate re-run on the final tip: approve, 0 blocking bugs (4 non-blocking complexity suggestions recorded above).
