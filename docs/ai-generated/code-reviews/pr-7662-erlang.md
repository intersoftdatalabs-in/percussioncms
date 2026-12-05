## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 22 analyzed
- Persona: erlang 0.1.1

## Recommendation

request-changes

## Gate

- Blocking bugs: 1
- May commit/push: no

## Issues

### Bug (BLOCKING): two existing display-format Playwright specs broken by the wizard fan-out

- Files:
  - `modules/perc-qa-automation/frontend/tests/developer-display-format-label.spec.js`
    (`createDisplayFormat` helper — New, fill name/label/description, click
    `developer-df-save`, await POST 201)
  - `modules/perc-qa-automation/frontend/tests/developer-display-format-description.spec.js`
    (same `createDisplayFormat` helper shape)
- In create mode the component now renders only `identityFields` on wizard
  step 0; `saveRow` (which owns `developer-df-save`) mounts only on step 1+
  (`WebUI/src/main/ts/developer/DisplayFormatDetailPanel.tsx`, create branch
  of the detail render). The PR's own updated editor spec asserts
  `developer-df-save` count 0 on step 1. Both helpers above click
  `developer-df-save` immediately after New+fill — i.e. on step 0, where the
  element does not exist — so the click times out and the awaited POST never
  fires. Both specs are live (real POST/201 awaits, no create stub, not
  skipped), so this is a deterministic regression, not a stale-helper nit.
- Every other `*-save`-referencing spec for these flows was updated in this
  PR (editor, relationship-type editor, extension editors, readback); only
  these two helpers were missed. The C5 surface (24 passed) did not include
  them, so the live proof does not cover the regressed companions.
- Gate: broken existing tests = bug under the strict gate; incomplete
  change-class closure for a WebUI interaction change (companion-spec
  updates required). Do not merge until fixed.
- Fix (for erlang-fix): add the wizard-advance click
  (`developer-df-create-wizard-next`) after the identity fills in both
  `createDisplayFormat` helpers, mirroring the updated
  `developer-display-format-editor.spec.js` flow; re-run both specs on a
  live cell.

## Other manual notes (non-blocking)

- RT/EX flows: all `developer-rt-save` / `developer-ex-save` specs were
  updated in-set; no missed sibling found by grep.
- `developer-df-back` clicks later in both specs occur on existing formats
  (edit mode), where the button still exists — not affected.
- `messages.ts` additions follow the existing `perc.ui.developer@` key
  pattern with English fallback; no TMX touched, consistent with peers.
- Product docs updated in-set (display-formats, relationship-types,
  extensions wizard paths).
- Residuals: none filed (0 machine rows in PR-touched files).

### Codex review

The wizard conversion leaves two existing Playwright specs incompatible with the creation flow. Both fail during setup because they attempt to click Save before advancing.

Review comment:

- [P2] Update the remaining display-format creation helpers — the existing `developer-display-format-label.spec.js` and `developer-display-format-description.spec.js` helpers still fill the identity fields and immediately click `developer-df-save`, without advancing the wizard. Since Save now only mounts on step 2, both specs time out during setup, preventing their label/description regression checks from running. Add the Continue click to both helpers, consistent with the interaction-change Playwright requirement in WebUI/AGENTS.md.

Erlang adjudication: Codex labeled this P2, but under the Erlang strict
gate broken existing tests are a **bug** (regression + incomplete
change-class closure), so this BLOCKs merge. Hand to erlang-fix as a
hard-gate bug; re-run the static gate and Codex after the fix.

## Re-review after erlang-fix (commit 94d254d5)

- Fix delta (vs prior reviewed head `087e7e3`): both `createDisplayFormat`
  helpers (`developer-display-format-label.spec.js:142-146`,
  `developer-display-format-description.spec.js:146-150`) now click
  `developer-df-create-wizard-next` after the identity fills and assert
  `developer-df-create-wizard-step-1[aria-current=step]` before the
  POST/201 save — exactly the prescribed repair, mirroring the updated
  editor spec. Verified in the diff; save click now happens on step 1+
  where `saveRow` is mounted.
- Static gate re-run on new head (`94d254d5`, sanitized
  `mkd-code-review analyze --pack percussion --gate advisory
  --git-base origin/main --machine-only`): **0 findings, 0 blocking**
  (24 files analyzed), recommendation **approve**.
- Codex re-run on new head (`codex review --base origin/main`):
  "No actionable regressions were identified against the supplied merge
  base." Zero in-diff P0/P1. (Codex did not execute tests — frontend
  deps not installed in its checkout; live proof comes from erlang-fix's
  H2 cell run below.)
- erlang-fix live evidence (mitigation comment on PR): both specs 4/4
  passed on live H2 cell + Vitest 65/65 + server.log clean.
- Checks on new head: all green (Analyze javascript-typescript pass,
  CodeQL pass, product-docs build smoke pass, QA wiring pass,
  signed-commits ubuntu+windows pass; java-kotlin/H2-live correctly
  skipping). 0 review threads.
- Residuals: none (0 machine rows in PR-touched files, same as before).
- Verdict: BLOCK condition cleared → **LGTM**. Dual-model approval
  (Erlang LGTM + Codex zero in-diff P0/P1) with green checks.
