# Erlang review — PR #7904

Status: LGTM (approve)

Stamps: operator opencode / night-issue-prs, model:muse-spark-1.3-contributor, tool OpenCode 2.4.3.
Persona: erlang 0.1.1. Engine: mkd-code-review 0.6.0.
Mode: independent reviewer (did not author the change; no fixes implemented in this turn).

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD (pr-7904, `fix/issue-4530-s107-bulk-takedown-lock-guard`)
- Files: 10 analyzed
- Persona: erlang 0.1.1

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## Manual review (Erlang, independent)

Diff read in full (`itemPublish.ts`, `actionDispatch.ts`,
`BulkTakedownDialog.tsx`, `messages.ts`, 3 Vitest files, Playwright spec,
product-docs, proof PNG present at 124109 bytes, own report). Change class:
Explorer bulk Take Down checked-out lock guard (issue #7903, parent #4530 /
slice-107), mirroring the single-item guard (#7879) and single-stage guard
(#7891).

- Guard semantics are an exact port of the proven single-item
  `checkoutLockBlock`: holder non-empty + case-insensitive compare against
  current user (server `equalsIgnoreCase` parity), fail-open on lookup
  throw (classic-Finder parity). Verified line-by-line against
  `actionDispatch.ts` `checkoutLockBlock` — no drift.
- No bypass path: `takedownMultiSelection` always routes through
  `runTakedownBatch`, which preflights every eligible row before either the
  production `takedownSelectedItems` leg or the injected `onTakedown` hook
  leg fires. No takedown HTTP fires for a locked row; the rest of the
  batch still runs. The same-name `publishing/itemTakedownBatch.ts::
  runTakedownBatch` is a separate PublishingShell helper (different
  signature), not the Explorer bulk path — out of scope for this slice, not
  a bypass.
- Report plumbing is sound: locked failures carry no `status`, and
  `describeTakedownBatch` renders those as `{name} ({message})`, i.e.
  `About (Checked out to Editor2)` under `TAKEDOWN_BATCH_INCOMPLETE`
  semantics — asserted in tests, not just eyeballed.
- Backwards compatible: additive optional params only (`opts?`,
  `lookupLock?`, `ctx.lookupTakedownLock?`); `ContentExplorerShell` uses the
  dialog without the new prop. New catalog key `BULK_TAKEDOWN_CHECKED_OUT`
  (`perc.ui.explorer@…`) follows the existing placeholder contract — the
  row/batch reports already name the item, so the detail names only the
  holder.
- Tests are behavioral, not token-grep: batch preflight asserts
  `takenDownIds`, failure objects, and actual fetch URLs (takedown fired
  for 42, never for 43); own-checkout case-insensitive + lookup-failure
  fail-open covered; dispatch fallback asserts `onTakedown` called exactly
  once for the unlocked row with `TAKEDOWN_BATCH_INCOMPLETE`; dialog test
  runs the production batch with a stub lock lookup and asserts the
  `1 taken down, 0 skipped, 1 failed` summary. Playwright leg asserts the
  per-row report, takedown-URL scoping, list refresh, and zero page errors.
- Change-class closure complete: source + Vitest (4 new tests) + Playwright
  leg (+ `identity/batch`, `find/templates`, `getTransitions` mocks keeping
  fake ids off the real server) + product-docs Take Down row + live-proof
  PNG. No new source files (no header question), no path/file I/O, no
  secrets, no rule files.
- Nit (non-blocking, not filed): the dialog passes `{ lookupLock }` even
  when undefined — harmless given the `??` production default inside
  `takedownSelectedItems`.

## Residuals

None — zero machine findings (in-diff or preexisting) on PR-touched files.

### Codex review

Codex verdict (recorded 2026-12-08, `codex review --base origin/main`,
medium reasoning):

> No actionable regressions were identified. The bulk checkout guard follows existing single-item semantics, and all 335 tests across the three affected Vitest suites passed. Live Playwright and Maven verification were not performed.

Zero in-diff [P0]/[P1]. Dual-model leg satisfied (Erlang LGTM + Codex clean).
(Codex reviews the static diff only; live Playwright + Maven evidence is the
implementer's C5 section above, corroborated by green CI including the QA
wiring job.)

## Verdict

LGTM. All checks green at review time (CodeQL JS/TS, product-docs smoke, QA
wiring, signed-commits). No `blocked` label, no open review threads.
Squash-merge authorized under dual-model approval (Erlang LGTM + Codex zero
in-diff P0/P1).
`Fixes #7903` close claim is supported: bulk Take Down preflights the
checkout lock per row, names locked rows (`Failed (Checked out to {user})`),
and still takes down the rest.
