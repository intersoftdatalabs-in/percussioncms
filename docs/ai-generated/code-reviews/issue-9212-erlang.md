## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 6 analyzed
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

- File: WebUI/src/main/ts/editor/EditorHost.tsx:7684 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `setCompareLeft` cognitive=25 (max 20), cyclomatic=18 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

## LLM review

### Codex review (rounds 1-9, all findings fixed in successive commits)

- Round 1: re-read workflow/revision after re-check-out (P1); preserve unsaved page-template selection (P2); reset schedule busy flags on item change (P2).
- Round 2: serialize overlapping refreshes via generation token + header busy (P2); invalidate schedule continuations on mode change via mode+epoch guard (P2).
- Round 3: recheck refresh ownership after checkout rejection (P1); refresh workflow after every successful clear write regardless of dates verification (P2); invalidate continuations on unmount (P2).
- Round 4: preserve dirty template choices when the fallback lookup fails (P2).
- Round 5: serialize workflow actions with the refresh (panel busy + transition guards) (P2).
- Round 6: serialize lock actions with the refresh (P2); preserve template edits made during the fallback lookup at settle time (P2).
- Round 7: scope template preservation to the schedule-refresh window so revision restore is unaffected (P2).
- Round 8: serialize/invalidate pending refreshes before revision restore (P2).
- Round 9: serialize publishing mutations (Publish Now, incremental, stage/unstage/takedown) with the refresh (P2); block Content Save until the refresh-window template lookup settles and rebase untouched selections synchronously (P2).
- Round 10: Codex unavailable (usage limit reached); agy fallback used instead (below).

### LLM review (agy / gemini-helium-low)

Review of `git diff origin/main...HEAD` (10 commits, `fix/issue-9212-editorhost-schedule-refresh`):

**No actionable regressions.**

Summary of what was checked:
- **Async continuation & concurrency guards** (`EditorHost.tsx`): `captureScheduleGuard` / `isScheduleGuardCurrent` validate `itemId`, `mode`, and `epoch` across all schedule and refresh continuations; `scheduleRefreshGenRef` prevents superseded refreshes from overwriting newer state or clearing `postScheduleRefreshBusy`; unmount and item-switch effects invalidate/reset all refs and busy flags.
- **Re-checkout & state refresh** (`EditorHost.tsx`): When `setitemdates` auto-approves/checks in an item, `refreshWorkflowAndCheckout` re-checks out and re-reads both transitions and fields before applying state, revision, and lock owner, and runs on `handleClearScheduleConfirm` before the dates verification read.
- **Draft & template preservation** (`EditorHost.tsx`): Unsaved field edits (including schema-only rows), dirty child grids, and page-template choices are preserved; `pageTemplateRefreshWindowRef` scopes settle-time preservation and `pageTemplateLookupBusy` save blocking strictly to the schedule-refresh window and clears them on item switch and revision restore.
- **Mutation serialization** (`EditorHost.tsx`): Content save/retry, workflow transitions, publish/incremental/stage/takedown, lock actions, and revision restore are all guarded and disabled while `postScheduleRefreshBusy` is true (and save/retry also wait on `scheduleRefreshError` and `pageTemplateLookupBusy`).
- **Companions**: `messages.ts`, unit tests (`EditorHost.scheduleRefresh.test.tsx`), Playwright spec (`editor-host-scheduled-transitions.spec.js`), `docs/ai-generated/code-reviews/issue-9212-erlang.md`, proof screenshot, and `product-docs/8.2/admin/content-editor.md` are all present.

Note: I did not run the test suites as part of this diff review.
