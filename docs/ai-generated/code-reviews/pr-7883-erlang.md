# Erlang review — PR #7883

Status: LGTM (approve)

Stamps: operator opencode / night-issue-prs, model:muse-spark-1.3-contributor, tool OpenCode 2.4.3.
Persona: erlang 0.1.1. Engine: mkd-code-review 0.6.0.
Mode: independent reviewer (did not author the change; no fixes implemented in this turn).

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD (pr-7883, `fix/issue-7879-explorer-takedown-lock-guard`)
- Files: 8 analyzed
- Persona: erlang 0.1.1

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## Manual review (Erlang, independent)

Diff read in full (`actionDispatch.ts`, `messages.ts`, Vitest, Playwright spec,
product-docs, proof PNG, own report). Change class: Explorer single-item
Take Down lock guard (issue #7879, parent #4530).

- Guard placement is correct: pre-confirm preflight in `runSingleTakedownItem`
  only (multi-select keeps its bulk-report flow). Fail-open on lookup failure
  matches the documented classic-Finder parity.
- Comparison semantics verified: case-insensitive (`toLowerCase` both sides),
  matching the server's `ItemIdentityLockAdaptor.heldByOther`
  (`equalsIgnoreCase`, read in this review) and
  `ItemIdentityAdaptor.toCheckoutStatus`. Empty holder (nobody checked out) and
  own checkout proceed; only another holder blocks. No new endpoint, no REST/
  sitemanage companion missing — the `checkout-owner` resource already exists.
- Message plumbing: `TAKEDOWN_CHECKED_OUT` key in `messages.ts` with `{name}` /
  `{user}` interpolation in product chrome (i18n gate: key-based, no bare
  English in the dispatch path). Error surfaces in the existing Server actions
  region; selection untouched; nothing unpublished on block.
- Change-class closure complete and exemplary: 4 new Vitest tests (258/258
  green, incl. case-only-own-checkout regression from the seat's Codex P2),
  Playwright surface 12/12 live on a suffixed Tier-L cell + golden smoke 2/2,
  zero console errors asserted, `server.log` clean of new ERROR/FATAL,
  committed proof screenshot linked with absolute URL, `product-docs/8.2/admin/
  content-explorer.md` Take Down row updated with stable frontmatter.
- C1: full WebUI `clean install` (Surefire 84/0/0, Vitest 10911) + QA unit 817
  + cell-prerequisite packages. C5 Tier L satisfied on `perc-matrix-cms-h2-lane-b`
  (hot-deploy, detached in-cell restart, `qa-health` before/after).
- Copyright: no new source files with wrong headers (`checkoutOwner.ts` is
  preexisting #4910). No path/file I/O, no secrets, no cross-platform surface
  (string compare only — locale-independent `toLowerCase` on usernames is
  consistent with the server's `equalsIgnoreCase`).

## Residuals

None — zero machine findings (in-diff or preexisting) on PR-touched files.

### Codex review

Codex verdict (recorded 2026-12-08, `codex review --base origin/main`):

> No actionable defects were found in the changes against the specified merge
> base. Static analysis also reported no findings; runtime tests were not run
> because frontend dependencies are unavailable in this checkout.

Zero in-diff [P0]/[P1]. (The seat's pre-push Codex [P2] on case sensitivity
was implemented and re-gated before this review.) Dual-model leg satisfied
(Erlang LGTM + Codex clean).

## Verdict

LGTM. Checks green (no red; BLOCKED state is REVIEW_REQUIRED only, satisfied by
this review). No `blocked` label, no open review threads. Merged via squash.
`Fixes #7879` close claim is supported: single-item takedown honors
checked-out-to-another state with a named-holder message; out-of-scope stage/
schedule/JSF slices untouched per the issue.
