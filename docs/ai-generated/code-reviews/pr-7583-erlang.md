# Erlang review — PR #7583: fix(qa): Journeys B-D trials (#7529)

- Persona: erlang 0.1.1 (`~/.agents/skills/erlang/ERLANG.md` + `PATTERNS.md`)
- Mode: independent reviewer (not the Work implementer). Static gate re-run from
  this review on the PR head (`mkd-code-review --machine-only`); no Ollama, no
  `--require-llm`; LLM stage skipped per host direction (not a block: in-diff
  machine findings are 0).
- Labels: operator:opencode, operator:night-issue-prs, model:muse-spark-1.3-contributor

## Scope

- PR: https://github.com/intersoftdatalabs-in/percussioncms/pull/7583
- Files (9): new Playwright spec
  `modules/perc-qa-automation/frontend/tests/developer-create-wizard-journeys-bcd.spec.js`
  (590 lines, Journeys B/C/D), 4 product-docs Journey notes, 3 live-proof PNGs,
  plus the Work self-review `docs/ai-generated/code-reviews/issue-7529-erlang.md`.
- No Java/API/signature changes; QA + docs only.

## Evidence check (C1–C3/C5)

- modules_built: [perc-qa-automation] — present
- build_evidence: module `clean install` BUILD SUCCESS; surface run 3 passed
  (B 6.9s, C 10.5s, D 3.1s), zero console/page errors per-spec guards — present
- Tier L H2 cell: qa-up → healthy → surface → healthy → 0 ERROR/FATAL →
  live-proof PNGs → qa-down — present
- downstream_checked: none (no production code touched) — acceptable
- product-docs checkbox: 4 pages updated with Journey notes — present
- C5: live-proof PNGs ×3 in-diff — present

## Static gate (this review, sanitized)

Machine analysis: **0** findings, **0** blocking bugs. LLM skipped (machine_only_mode).
Recommendation: approve.

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 6 analyzed
- Persona: erlang 0.1.1

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## Independent pass (this review)

- Read the new spec in full: each journey creates trial objects under unique
  names, settles to terminal states (rows / empty / named error), restores
  mutations (template disassociation, field-rule restore), and deletes trial
  objects (lock-held UI delete; REST DELETE for the import). Console/page-error
  guards present per spec. No secrets in committed files (Admin password passed
  via env at runtime).
- Change-class closure complete for a QA-only slice: surface spec +
  product-docs notes + live proofs + module build. No production companions
  required (no Java/API surface touched).
- Residuals #7581 (GET deleted template 500 vs 404) and #7582 (item-save
  trials need live item-create surface) are genuinely out of scope here.
- One test-hygiene note below (Codex P2) — recorded as residual #7595, not a
  merge blocker.

### Codex review

The new tests leave persistent server state behind on failure because cleanup only runs on the successful path. Syntax validation and machine analysis passed; live CMS tests were not run.

Review comment:

- [P2] Run trial-object cleanup even when assertions fail — `modules/perc-qa-automation/frontend/tests/developer-create-wizard-journeys-bcd.spec.js:560-563`
  If a save, round-trip assertion, or screenshot fails, the remaining cleanup is skipped, leaving trial objects and potentially locked content types behind. This affects all three journeys, including supported dev-mode runs where the CMS is persistent rather than a disposable QA cell. Track created objects and perform best-effort restoration/deletion in fixture teardown or `finally`, preserving the original failure. The module explicitly requires [cleaning up test-created state](modules/perc-qa-automation/AGENTS.md#L404-L408).

Erlang verdict on Codex P2: genuine test-hygiene suggestion, verified by
independent read of the Journey D tail (restore + `deleteTrialTypeViaUi` run
inline; any earlier `throw` skips them). In-diff but suggestion-grade —
recorded, not blocking. Filed as residual
https://github.com/intersoftdatalabs-in/percussioncms/issues/7595 (tech-debt,
p8). No `[P0]`/`[P1]` findings.

## Verdict

- **LGTM** — static gate clean (0 in-diff machine findings), Codex clean
  except one recorded P2 (residual #7595). No approve/merge by this review:
  own-model PR (model:muse-spark-1.3-contributor), per host direction all
  findings go to report only — hand-off to host for merge decision.
- Residuals: https://github.com/intersoftdatalabs-in/percussioncms/issues/7595
