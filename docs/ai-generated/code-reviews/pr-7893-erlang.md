# Erlang review — PR #7893

Status: LGTM (approve)

Stamps: operator opencode / night-issue-prs, model:opencode-muse-spark-1.3-contributor, tool OpenCode 2.4.3.
Persona: erlang 0.1.1. Engine: mkd-code-review 0.6.0.
Mode: independent reviewer (did not author the change; no fixes implemented in this turn).

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD (pr-7893, `fix/issue-7891-stage-unstage-lock-guard`)
- Files: 6 analyzed
- Persona: erlang 0.1.1

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## Manual review (Erlang, independent)

Diff read in full (`actionDispatch.ts`, `messages.ts`, Vitest companion,
Playwright spec, product-docs, proofs, own report). Change class:
single-item Stage / Remove-from-Staging checked-out lock guard (issue
#7891, parent #4530 / stage-104).

- Generalization is exact and behavior-preserving: `takedownLockBlock`
  becomes `checkoutLockBlock(ctx, item, messageKey)` with a thin takedown
  wrapper passing the original key — the #7879 takedown path is untouched
  semantically (same fail-open on lookup failure, same own-checkout and
  case-insensitive holder comparison, same `{name}`/`{user}` substitution).
- Guards run before the confirm dialog in both `runSingleStageItem` and
  `runSingleUnstageItem`, mirroring the takedown ordering; bulk paths are
  not in scope for this slice (single-item only, as the issue titles it).
- New message keys (`STAGE_CHECKED_OUT`, `UNSTAGE_CHECKED_OUT`) follow the
  existing `TAKEDOWN_CHECKED_OUT` placeholder contract, so no i18n consumer
  change is needed.
- Change-class closure complete: 204-line Vitest addition (guard blocks
  other-holder, passes own/not-checked-out/lookup-failure), 298-line
  Playwright spec, 4-line product-docs note, proof screenshots. No new
  source files (no header question), no path/file I/O, no secrets.

## Residuals

None — zero machine findings (in-diff or preexisting) on PR-touched files.

### Codex review

Codex verdict (recorded 2026-12-08, `codex review --base origin/main`):

> No actionable defects were identified against the supplied merge base. The shared checkout guard preserves existing takedown behavior and adds targeted staging coverage. Tests were not run because frontend dependencies are absent.

Zero in-diff [P0]/[P1]. Dual-model leg satisfied (Erlang LGTM + Codex clean).

## Verdict

LGTM. All checks green. No `blocked` label, no open review threads. Merged via squash.
`Fixes #7891` close claim is supported: single-item stage and unstage both
stop pre-confirm on a foreign checkout with the holder named.
