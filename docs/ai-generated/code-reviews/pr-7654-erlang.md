# Erlang review — PR #7654

Independent Erlang re-review (this-run, cycle stonemonkey-20261203T174041Z).
Implementer model: `model:muse-spark-1.3-contributor` (own-model PR — dual-model
trigger applies: Erlang LGTM + recorded Codex zero in-diff P0/P1 + green checks).

## Sanitized machine report (re-run on head `8d13a65` by Erlang)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 7 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## Independent verification (Erlang, not the implementer)

- **Diff read:** `RevisionRestoreConfirmDialog.tsx` (+91, read-only verify section),
  `RevisionsPanel.tsx` (+47, verify-first `useEffect` with `alive` + `itemIdRef`
  staleness guards, `pendingRev === head` short-circuit to empty diff),
  `messages.ts` (+9 `REVISIONS_RESTORE_VERIFY_*` keys following the existing
  `perc.ui.explorer@<default>` fallback pattern), `RevisionsPanel.test.tsx`
  (+163: 4 behavioral tests), `explorer-restore-revision.spec.js` (+138),
  `product-docs/8.2/admin/content-explorer.md` (+1/−1), live-proof PNG, plus the
  implementer's `docs/ai-generated/code-reviews/issue-7648-erlang.md`.
- **Wiring verified:** `headRev = currentRevisionId(data)` is defined at the call
  site; dialog receives `currentRevId={headRev}`; `runRestore` path untouched —
  Cancel calls nothing, Confirm restores the pending rev; 404/403 verify errors
  render in-dialog (`role="alert"`) and block neither Cancel nor Confirm (tested).
- **Tests are behavioral:** compare called with `("42", 2, 1)`; restore not called
  before confirm; read-only section asserts zero `input/select/textarea/button`;
  empty-diff and error paths covered. No token-grep tests.
- **Cross-platform:** the only `/`-shaped strings in diff are a URL query-param
  read (`folderPath` via `searchParams`) and a Playwright URL substring — both
  URL-space, correctly `/`. No filesystem joins.
- **Suppressions:** none in diff; none needed.
- **Change-class closure:** component + i18n + Vitest + Playwright surface spec +
  product-docs row + C5 Tier L live proof (qa-up healthy, 5 passed, zero
  console/server.log errors, PNG, qa-down OK) — full companion set in one PR.
  No Java/API change; existing sitemanage compare endpoint reused (`downstream_checked: none` correct).
- **Codex:** recorded review reports no actionable defects; focused suite 23/23
  pass noted. Zero in-diff P0/P1.
- **No rule/instruction files** in diff.
- **Review threads:** 0. **Residual:** #7653 filed for the out-of-scope identity-batch
  500-vs-omit discovery (open, correctly linked).
- **Close gate:** `Fixes #7648` evidenced — restore confirm now shows the read-only
  current-vs-revision diff before restore, with tests + live proof.

## Verdict

**LGTM.** No in-diff bugs. Merge eligibility: dual-model trigger satisfied
(Erlang LGTM + recorded Codex zero in-diff P0/P1), but `Analyze
(javascript-typescript)` was still IN_PROGRESS at review time — merge only once
checks are green (`merge_blocked_by: checks_pending` until then). No `--admin`
merge over a pending language analysis.
