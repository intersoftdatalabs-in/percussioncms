# Erlang pre-push review — issue #9915

Static gate (`mkd-code-review analyze --pack percussion --gate advisory --machine-only`, base `origin/main`) re-run on the final tip after the LLM-review fix below; sanitized with `scripts/sanitize-erlang-review.py`.

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 6 analyzed
- In-diff: 1 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/assembly/RichTextToolbar.tsx:175 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `describeFormatButton` cognitive=5 (max 20), cyclomatic=26 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.


### LLM review (agy / gemini-helium-low) — codex usage-limited

`codex review` was attempted first and returned a usage-limit error, so the read-only `agy` fallback ran per night-gates §6a. Its single NON-BLOCKING finding (external-edit sync flag consumed by picker selection churn before a managed pick lands) was fixed in this branch: the flag is now consumed only once region markup actually differs from the history present, with a regression test (`a managed pick landing after picker selection churn records one step`). No `[BLOCK]` findings.

Reviewed `git diff origin/main...HEAD` (6 files: [RichTextToolbar.tsx](WebUI/src/main/ts/assembly/RichTextToolbar.tsx), [richTextHistory.ts](WebUI/src/main/ts/assembly/richTextHistory.ts), [RichTextToolbar.test.tsx](WebUI/src/test/ts/assembly/RichTextToolbar.test.tsx), [richTextHistory.test.ts](WebUI/src/test/ts/assembly/richTextHistory.test.ts), `assembly-richtext-undo-redo.spec.js`, and [active-assembly.md](product-docs/8.2/admin/active-assembly.md)).

### Findings

- **[NON-BLOCKING]** [RichTextToolbar.tsx:593-601](WebUI/src/main/ts/assembly/RichTextToolbar.tsx#L593-L601) — `expectExternalEditRef` can be cleared prematurely on `selectionchange` before the managed-link/image picker actually inserts markup. When the picker steals focus from the region, a `selectionchange` may fire with `target.innerHTML` still unchanged, resetting `expectExternalEditRef.current = false` before the user confirms the pick so the subsequent insertion isn't recorded as a history step. Consider only clearing `expectExternalEditRef` when `pushRichTextCommandHistory` actually returns a new history object (or having the host call an explicit callback / signal on pick confirmation).

### Verification notes
- Core stack logic in [richTextHistory.ts](WebUI/src/main/ts/assembly/richTextHistory.ts) is immutable, bounded (`MAX_RICH_TEXT_HISTORY = 100`), sanitizes snapshots via `sanitizeRichHtml` before assigning `innerHTML`, and cleanly separates command pushes from coalesced typing pushes.
- No path/portability, security, or `product-docs` regressions; tests in [RichTextToolbar.test.tsx](WebUI/src/test/ts/assembly/RichTextToolbar.test.tsx) cover buttons, keyboard chords, typing coalescing, redo clearing, and target-element epoch resets.

No `[BLOCK]` findings.

