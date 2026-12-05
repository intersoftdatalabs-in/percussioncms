# Erlang review — PR #7590: fix(webui): BulkStageDialog Escape on report keeps completed outcome (#7536)

- Persona: erlang 0.1.1 (`~/.agents/skills/erlang/ERLANG.md` + `PATTERNS.md`)
- Mode: independent reviewer (not the Work implementer). Static gate re-run from
  this review on the PR head (`mkd-code-review --machine-only`); no Ollama, no
  `--require-llm`; LLM stage skipped per host direction (not a block: in-diff
  machine findings are 0).
- Labels: operator:opencode, operator:night-issue-prs, model:muse-spark-1.3-contributor

## Scope

- PR: https://github.com/intersoftdatalabs-in/percussioncms/pull/7590
- Files (5): `BulkStageDialog.tsx` (+16/−3: Escape on report returns completed
  outcome), `BulkStageDialog.test.tsx` (+25: regression spec), new Playwright
  `explorer-multi-stage.spec.js` surface test, proof PNG, plus the Work
  self-review `docs/ai-generated/code-reviews/issue-7536-erlang.md`.

## Evidence check (C1–C3/C5)

- modules_built: [WebUI] — present
- build_evidence: `clean install` BUILD SUCCESS; Surefire 84/0; full Vitest
  10656 passed; affected spec 9/9 — present
- Playwright surface 6 passed incl. the new #7536 test (H2 cell) — present
- downstream_checked: dialog-internal outcome mapping only — acceptable
- C5: live proof PNG + surface spec — present

## Static gate (this review, sanitized)

Machine analysis: **0** findings, **0** blocking bugs. LLM skipped (machine_only_mode).
Recommendation: approve.

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 4 analyzed
- Persona: erlang 0.1.1

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## Independent pass (this review)

- Read the full hunk: Escape while `busy` still returns early; Escape on the
  `report` step now calls `onDone({ ran: true, refresh: endedOkCount > 0 })` —
  identical to Close semantics — instead of `onDone({ ran: false, ... })`.
  Pre-report Escape keeps the cancel outcome. `endedOkCount` is derived from
  `rows` state at the report step (same source the sibling `okCount` used;
  hoisted, not recomputed differently). No path/secret/concurrency concerns.
- Change-class closure complete for a UI regression slice: component + Vitest
  regression + Playwright surface + proof. No product-docs companion (no
  operator-facing behavior change — a correctness fix to an already-documented
  dialog).

### Codex review

Escape now returns the same completed outcome as Close, preserving refresh behavior without announcing a cancellation. The added component and Playwright tests cover the regression; no actionable defects were found. Tests were not rerun because frontend dependencies are absent in this checkout.

Erlang verdict: no `[P0]`–`[P3]` findings. Clean.

## Verdict

- **LGTM** — static gate clean, Codex clean. No approve/merge by this review:
  own-model PR (model:muse-spark-1.3-contributor), per host direction all
  findings go to report only — hand-off to host for merge decision.
- Residuals: none (0 qualifying rows).
