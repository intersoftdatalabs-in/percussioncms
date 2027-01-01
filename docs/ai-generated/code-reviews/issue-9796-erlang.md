# Issue #9796 — Erlang pre-push review

Branch: `fix/issue-9796-backup-snapshot-compare-export` (commits `f81e4ce00a`, `15d3050254`)
Static gate: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (LLM stage skipped by machine-only mode; no local Ollama per operator direction 2026-11-22).

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 17 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## Pre-push local code review (LLM)

### Codex review

- Round 1 (`f81e4ce00a`): one [P2] — reopening Backup history during a pending snapshot
  comparison could leave `compareLoading` stuck true (selectors and Compare disabled
  indefinitely) because `loadHistoryFor` invalidated the compare generation without
  clearing the loading state. Fixed in `15d3050254` (clear loading on invalidation and at
  the defaults reset) with a reopen-sequence regression test.
- Round 2 (`15d3050254`): no actionable defects.

Round 1 finding (sanitized, duplicate print trimmed):

A request-invalidation race can permanently disable snapshot comparison for the current inspection. The two focused frontend test files pass all 198 tests, but do not cover this sequence.

Review comment:

- [P2] Clear comparison loading state when invalidating its request — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20270101T171656Z/WebUI/src/main/ts/admin/configuration/ConfigurationCatalogSection.tsx:1054-1056
  If an Admin starts a comparison and closes/reopens Backup history before it finishes, `loadHistoryFor` increments the comparison generation without clearing `compareLoading`. The stale request's `finally` then skips clearing it because its generation no longer matches. Both snapshot selectors and Compare remain disabled indefinitely, even after history finishes loading. Reset the comparison loading state when invalidating the pending request, and cover this sequence with a regression test.

Round 2 (sanitized, verbatim):

No actionable defects were identified in the changes against the specified merge base. The focused frontend suites passed all 199 tests; Java builds and live-CMS verification were not run.
