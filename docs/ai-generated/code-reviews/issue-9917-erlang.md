# Pre-push local code review — issue #9917

Static gate (`mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`, sanitized) and independent LLM review (`codex review --base origin/main`, rounds 1-3, sanitized; `--machine-only` skips the LLM stage inside mkd-code-review per host direction — no Ollama used).

Round history: r1 found two in-diff P2s (saved-search upper date bound only matched midnight; Playwright Clear filters assertion raced the now-enabled button) — both fixed. r2 found one in-diff P2 (timestamp bounds the date inputs cannot represent were being rewritten to midnight on edit/save) — fixed by modeling only canonical round-trippable encodings and carrying timestamp rows unchanged. r3: no actionable regressions. Static gate stayed at 0 findings / approve on every round (the one early `complexity.cognitive` hit on pre-existing `validateSearchCriteria` was removed by moving typed date-range validation into `PSSearchRestService.sanitizeCriteria` rather than suppressing it).

## Erlang static gate (final round)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 20 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### Codex review — round 1 (fixed)

Saved searches do not preserve the advertised inclusive upper-date semantics, and the new Playwright test contains a contradictory assertion. The three focused Vitest files passed all 26 tests, but they do not cover these defects.

Full review comments:

- [P2] Preserve the full upper-bound day in saved date ranges — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20270102T015954Z/WebUI/src/main/ts/contentExplorer/SearchPanel.tsx:619-620
  When a range is saved and executed, its date-only upper bound becomes midnight rather than the end of that day. `PSBaseExecutableSearch.addSearchFields` converts `between` into `>=` and `<=`, and `PSSearchCommandHandler` expands date-only values to a full day only for equality, not `<=`. Consequently, a saved January 1–31 search excludes items created during January 31, and a same-day range effectively matches only midnight, unlike the inclusive ad-hoc search. Normalize the saved range's execution boundary to include the entire upper-bound day while preserving date-only editor values.

- [P2] Assert Clear filters is enabled after entering a filter — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20270102T015954Z/modules/perc-qa-automation/frontend/tests/explorer-search-filters.spec.js:158-159
  This test fills the content-type filter with `Custom Content Type` immediately before asserting that Clear filters is disabled. The component correctly enables that button whenever any filter draft is nonblank, so this new Playwright scenario will consistently fail against the implemented UI. Check the disabled state before filling the input, or expect the button to be enabled afterward.

### Codex review — round 2 (fixed)

Editing saved searches can silently discard timestamp precision and change their results. The two focused frontend test files passed all 12 tests, but do not cover this regression.

Review comment:

- [P2] Preserve saved date criteria with time-of-day bounds — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20270102T015954Z/WebUI/src/main/ts/contentExplorer/SearchPanel.tsx:965-970
  When an existing saved search contains a bound such as `greaterThanEqual "2026-01-01 12:00:00"`, loading it strips the time in `applyDateRangeRow`, and this branch excludes the original row from preservation. Saving an unrelated filter then rewrites that bound as midnight, silently broadening the search. These operators were previously preserved as unmodeled rows. Only consume date criteria the form can round-trip exactly; preserve other timestamp bounds unchanged.

### Codex review — round 3 (final)

No actionable regressions were identified in the diff against the supplied merge base. TypeScript checking and 27 focused frontend tests passed; Java builds and live-CMS tests were not run.
