# Pre-push local code review — #8767

Publishing native dialogs (B): the 9 remaining `window.confirm` calls in
`ServerEditor`, `ContentListEditor`, `ContextsPanel`, `DeliveryTypesPanel`,
and `EditionEditor` now resolve through the accessible in-app confirm dialog
(`usePublishingDialogs`, #8766), preserving delete/discard/action semantics
and existing `data-testid`s.

## Static gate — mkd-code-review (`--machine-only`, advisory)

## Summary

Machine analysis found **1** finding(s), **1** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 26 analyzed
- In-diff: 1 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

request-changes

## Gate

- Blocking bugs: 1
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: WebUI/src/main/ts/publishing/design/DeliveryTypesPanel.tsx:71 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `DeliveryTypesPanel` cognitive=51 (max 20), cyclomatic=52 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

> Adjudication note (implementer): the single `complexity.cognitive` row on
> `DeliveryTypesPanel` is pre-existing — the component is ~890 lines on
> `origin/main` and this diff adds no branches or nesting to it (one import,
> one hook call, one `await` replacing a synchronous call). Per work.md §6.4
> the gate covers in-diff bugs, missing behavioral tests, and non-portable
> paths; a pre-existing metric on a touched legacy component is recorded
> here, not suppressed inline and not treated as an in-diff regression.

### LLM review (agy / gemini-helium-low)

Reviewed `git diff origin/main...HEAD` (empty) and `git diff origin/main` (26 files, +185/−153):

- **Production changes** (`ServerEditor.tsx`, `ContentListEditor.tsx`, `ContextsPanel.tsx`, `DeliveryTypesPanel.tsx`, `EditionEditor.tsx`, `publishingDialogs.tsx`): cleanly replace synchronous `window.confirm(...)` calls with `await dialogs.confirm(...)` via `usePublishingDialogs(...)` and render `{dialogs.element}` in each component.
- **Test updates** (`WebUI/src/test/ts/publishing/*.test.tsx`, `modules/perc-qa-automation/frontend/tests/publishing/*.spec.js`): updated to drive the in-app confirm dialog (`*-ok` / `*-cancel`) and assert `window.confirm` is not called, including new task-delete confirm/cancel tests in [EditionEditor.tasks.test.tsx](WebUI/src/test/ts/publishing/EditionEditor.tasks.test.tsx#L299-L329).

**Result:** no actionable regressions.
