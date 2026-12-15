# Pre-push local code review — issue #8171

## Static gate (mkd-code-review --machine-only, advisory, final head)

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 15 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ViewAdaptor.java:271 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `saveView` cognitive=21 (max 20), cyclomatic=25 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

(Preexisting — untouched by this diff, out of scope; in-diff findings: 0.)

## LLM review (agy / gemini-pro-orchestrator-neon)

Note: agy ran against the unstaged worktree diff before the final fixes below.

### [BLOCK] Findings

1. **Missing `CmsUi.tmx` entries break `PSExplorerMessagesTmxParityTest`** — messages.ts
   - The 9 new `perc.ui.explorer@` keys were not cataloged in
     `modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx` (with `en-us` and
     `lou` segments).

2. **Stale `editNotice` is never cleared on load/save start or error** —
   SearchPanel.tsx
   - `handleEditLoad` and `handleEditSave` reset `editError` but never
     cleared the green `role="status"` notice, so a stale "loaded" notice
     lingered above a fresh error.

3. **Playwright save assertion races on the stale `"loaded"` notice** —
   explorer-saved-search-manage.spec.js
   - The post-save `notice.or(error)` gate resolved immediately against the
     already-visible "loaded" notice before the PUT completed.

### [NON-BLOCKING] Findings

1. **Unused destructured variable** — SearchPanel.tsx
   - `selectedKey` destructured from `opts` in `useSavedSearchEditCriteria`
     but never referenced.

## Mitigations (all applied before PR, commit `fix/issue-8171-*`)

1. Added all 9 keys to `CmsUi.tmx` with `en-us` + `lou` segments;
   `PSExplorerMessagesTmxParityTest` passes and the full `perc-i18n`
   module suite is green (104 tests, 0 failures).
2. `setEditNotice(null)` now runs at the start of both `handleEditLoad`
   and `handleEditSave` (before the blank-draft check); the 409 Vitest
   asserts the notice is gone.
3. Playwright post-save gate now matches the outcome explicitly
   (`editNotice.filter({ hasText: /updated/i }).or(editError)`).
4. Removed the unused destructure; `tsc --noEmit` clean.
