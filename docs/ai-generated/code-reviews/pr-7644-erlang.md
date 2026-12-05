# Erlang review — PR #7644

Status: clean, approve
PR: https://github.com/intersoftdatalabs-in/percussioncms/pull/7644
Branch: fix/issue-7637-takedown-forbidden-spec vs origin/main
Persona: erlang 0.1.1 (PATTERNS.md loaded)
Date (UTC): 2026-12-03
Cycle: stonemonkey-20261203T131050Z

## Verdict

Recommendation: **approve**. May merge: yes (dual-model gate satisfied, checks green).

- mkd-code-review 0.6.0 `--pack percussion --gate advisory --git-base origin/main --machine-only`: **0 findings, 0 blocking bugs** (sanitized below).
- Codex review (fresh `codex review --base origin/main` from PR head): **zero in-diff P0/P1** — "No actionable defects were found."
- Checks: CodeQL pass, Analyze (javascript-typescript) pass, Analyze (java-kotlin) skipped (no Java touched), QA wiring pass, H2 live skipped (optional), signed-commits ubuntu+windows pass. `mergeable: MERGEABLE` (mergeStateStatus BLOCKED = awaits review only).

## Scope

- Files in diff (2): `modules/perc-qa-automation/frontend/tests/explorer-action-dispatch.spec.js` (+65/−1), `docs/ai-generated/code-reviews/issue-7637-erlang.md` (+34, review record).
- No Maven modules touched; no product code touched.

## Pre-push local code review (sanitized CLI)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### Codex review

Fresh run from the PR head (`timeout 900 codex review --base origin/main -c model_reasoning_effort=medium`):

> The updated test confirms takedown through the React dialog and verifies the mocked FORBIDDEN response without native dialogs. No actionable defects were found. JavaScript syntax validation passed; live Playwright execution was not performed.

Zero in-diff P0/P1. (Live Playwright *was* performed by the Work seat after that review: 11/11 green on H2 lane-b cell, server.log delta 0 — see PR Build evidence.)

## Independent verification

1. **Drives the React dialog (not native-only):** shell always provides `ctx.confirmTakedown` (`WebUI/.../ContentExplorerShell.tsx:2327,2630,2741`) and `actionDispatch.ts:1455-1456` awaits it, so single-takedown goes through `TakedownConfirmDialog` (`data-testid="explorer-takedown-confirm"`, ok button `...-confirm-ok`). The old spec only auto-accepted native dialogs, so no request ever fired. The fix expects the React dialog visible, asserts it names `Home`, clicks ok, `waitForResponse` on `**/services/sitemanage/publish/takedown/**`, asserts the fired URL contains `/takedown/page/42`, and asserts the dialog closes. Correct path.
2. **FORBIDDEN assertion is meaningful:** mock returns HTTP 200 with `{status: "FORBIDDEN", warningMessage: "Publication stopped because of licensing issues"}`; the test then expects `[data-testid="explorer-server-actions-error"]` visible with `/FORBIDDEN|licensing|Publication stopped/i` — consistent with the sibling Publish/Schedule FORBIDDEN specs and the shell's generic dispatch catch rendering via `formatApiError`. Not vacuous.
3. **Native-dialog regression guard:** the `dialog` handler now records + dismisses and the test asserts `nativeConfirms` is empty — a regression back to `window.confirm` fails loudly instead of hanging. Good.
4. **No product-behavior smuggled:** diff is spec-only + committed review record. Benign lookup mocks (identity/batch, templates, checkout-owner, getTransitions) mirror the Schedule tests and only keep mocked row ids off the real server (server.log ERROR/FATAL 121 → 121). No WebUI/rest/sitemanage source changed.
5. **Change-class closure:** test-only Playwright fix — no Maven build, no product-docs (N/A correct, no operator-facing change), no rest/sitemanage adaptor surface. `node --check` + 11/11 surface run is the right evidence tier.
6. **Portability:** no filesystem paths; `/` appears only in URL route globs and endpoint assertions — correct per secret-scanning FP guards.

## Residuals

None. Machine gate found 0 rows (in-diff or preexisting); Codex found 0 P0/P1/P2/P3. No new `tech-debt` issues filed (cap 100/run, 0 qualifying). Parent issue #7637 remains the close target (`close_verdict fixes on cycle-verify`).

## Merge

Own-model-only PR with recorded dual-model approval (Erlang LGTM + Codex zero in-diff P0/P1) and green checks → approve + squash-merge authorized.
