# Erlang review — PR #7516 (Fixes #7480)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode).
Corroborated by independent re-run from the PR-head checkout (this
worktree, `fix/issue-7480-toolbar-enablement-fastpath`):
`mkd-code-review analyze --pack percussion --gate advisory --git-base origin/main
--machine-only` on both touched TS files: 0 findings. Codex step skipped
(machine gate clean; PR-embedded Codex section records no P0/P1).

## Scope

- Base: origin/main
- Head: PR #7516 (`fix/issue-7480-toolbar-enablement-fastpath`)
- Files: 4 (1-line production change + 1 regression test + review/proof)
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

LGTM (review-only; own-model PR — no approve, no merge per hard ban).

## Gate

- Blocking bugs: 0
- May commit/push: n/a (review only)

## Issues

_No machine issues. Manual review notes (all non-blocking):_

1. **Enablement equivalence (verified, not a bug).** Old:
   `getTablePropertiesState(editor) !== null`; new:
   `getTablePos(editor) !== null`. Both helpers return non-null iff the
   same `findTable(state)` lookup succeeds (`getTablePropertiesState`
   returns null exactly when `!found`; `getTablePos` returns `found.pos`
   under the same condition). The armed condition is therefore identical
   in every editor state — pure perf change, no behavior delta. No new
   import needed (`getTablePos` was already imported; still used at the
   dialog-open pin site, so no unused-import risk — and
   `getTablePropertiesState` remains used by the open path).
2. **Deferred full read (verified).** The comment correctly states the
   full per-cell scan now runs only when the dialog opens
   (`openPropsEditor`), and the new test asserts exactly that: render
   twice with `<40` `findCell` calls, then click through and assert the
   full scan ran (`>= 150*12`) with the summary prefill present.
3. **Spy bound robustness (acceptable).** The `<40` bound covers the
   shallow ancestry walk plus the toolbar's other table-command probes on
   a 150×12 table; a per-cell scan would issue thousands. Wide margin as
   claimed; no flakiness vector identified (deterministicjsdom render,
   no timing).
4. **CI status.** `Analyze (javascript-typescript)` was IN_PROGRESS at
   review time; all other checks SUCCESS, none red. No action (review-only,
   host merges on green).

## Change-class closure

- Production: 1-line enablement fast path + explanatory comment.
- Tests: 1 behavioral regression pinning both halves (fast render +
   deferred full read on dialog open).
- Docs: N/A — no operator-visible surface (same button, same states,
   faster render). Proof PNG attached to PR.
- C5: Tier-L 4/4 claimed in body; consistent with the Playwright-free
  shape (Vitest + proof screenshot).

## Evidence cross-check (scratch/work-7480.json)

`close_verdict: fixes`, `status: pr_opened`. Claimed C1 (WebUI 84 +
10503 Vitest) consistent with a TS-only slice.

## Residuals

Machine reports 0 findings on all touched files; no preexisting bug or
complexity rows qualify. Nothing filed.
