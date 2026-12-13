## Pre-push local code review — issue #8112

### Static gate (mkd-code-review --machine-only)

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 5 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: WebUI/src/main/ts/contentExplorer/SearchPanel.tsx (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `SearchPanel` cognitive=52 (max 20), cyclomatic=39 (max 20)
- Status: open

Preexisting complexity (already over the threshold on `main`); the slice adds
branches but every new branch carries behavioral tests. No suppression added —
suppression is for false positives, and this is a true-but-preexisting
observation. Recorded, not blocking.

### LLM review (agy / gemini-pro-orchestrator-neon)

First round found 4 in-diff [BLOCK]s; all were fixed before push:

1. New `EXPLORER_MSG` keys without `CmsUi.tmx` entries (would fail
   `PSExplorerMessagesTmxParityTest`) — fixed by cataloging 18 new entries
   in `CmsUi.tmx` (6 keys already cataloged); parity test green.
2. `folderScope` pre-fill pinned stale mount-time folders — fixed by
   initializing the draft to `""` so a blank scope tracks
   `initialCriteria.folderPath` dynamically.
3. Empty page past page 1 hid the pager — fixed by rendering
   `SearchResultsPager` alongside the empty message (self-hiding when
   neither direction applies); added a stranded-page regression test.
4. Missing saved-search pagination / failed page-turn tests — fixed by
   adding saved-execute paging, failed-turn Retry, and empty-page-Previous
   behavioral tests.

Second round (on the fixed diff): no actionable regressions
(0 `[BLOCK]`; 3 `[NON-BLOCKING]` nits). All three nits were then
addressed in the final diff: `saveNotice` clears on Submit/save-dialog
reopen, Enter in a filter input submits via `onSubmitDraft` (with a
Vitest test), and the Playwright save-dialog test asserts no
error/notice chrome on open.

### LLM re-review (agy, final diff) — 2 [BLOCK] + 2 [NON-BLOCKING], all fixed

1. Enter in `SearchFilters` bypassed the loading/blank guards (duplicate
   in-flight POST; blank Enter wiped shown rows) — fixed with
   `handleFiltersSubmit` carrying the Submit-button guards, plus Vitest
   tests (in-flight drop, blank no-op).
2. `handlePage` computed from requested rather than server-clamped
   `startIndex` — fixed by rebasing `lastRun.startIndex` on the
   server-returned `searchResultsStartIndex(results)` on every success
   (free-text and saved paths), plus a clamp-round-trip Vitest test.
3. `[NON-BLOCKING]` Save dialog stayed open across a saved-search run
   (dead confirm) — fixed by closing it in `runSavedSearch`, plus a
   Vitest test.
4. `[NON-BLOCKING]` `$`-pattern expansion in the save-success
   `.replace` — fixed with a replacer function.
