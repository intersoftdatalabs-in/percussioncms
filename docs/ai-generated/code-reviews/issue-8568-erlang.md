## Summary

Machine analysis found **3** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- In-diff: 3 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:3458 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `onSavePager` cognitive=20 (max 20), cyclomatic=21 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:4168 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `onSavePageTank` cognitive=32 (max 20), cyclomatic=32 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:4695 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `onSaveBinaryResource` cognitive=31 (max 20), cyclomatic=31 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-helium-low)

`no actionable regressions`

Reviewed `git diff origin/main...HEAD` (`1e47e09cb9`, 2 files changed: [PipelineDetailPanel.tsx](WebUI/src/main/ts/developer/PipelineDetailPanel.tsx) and [PipelineDetailPanel.test.tsx](WebUI/src/test/ts/developer/PipelineDetailPanel.test.tsx)):

- `selectionGenRef` is bumped during render when `idOrName` changes (`PipelineDetailPanel.tsx:2256-2263`) and again in the selection reset effect (`PipelineDetailPanel.tsx:2326-2328`, covering `isAdmin` flips), with `isCurrentSelection(gen)` combining `mountedRef.current && gen === selectionGenRef.current`.
- All updated async handlers capture `gen`, bail out on stale settles before state updates, and guard `*Inflight.current = false` and `set*Busy(false)` resets in `finally`; no unguarded `*Inflight.current = false` lines were added.
- All `refreshIrSilently` call sites in the diff pass `gen`, and `refreshIrSilently` checks `isCurrentSelection(gen) && seq === irRefreshSeqRef.current`.
- The new behavioral tests in `PipelineDetailPanel.test.tsx` cover both a stale `executeResource` settle (verifying it neither renders stale output nor clears the new selection's inflight guard) and a stale `startApplication` rejection after switching applications.
- No product-docs update required (internal race-condition fix with no operator/admin/user-facing surface change).
