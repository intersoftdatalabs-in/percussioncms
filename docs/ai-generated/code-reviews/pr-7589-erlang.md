# Erlang review — PR #7589: fix(WebUI): editor stale-conflict banner gains reload-and-retry save (#7586)

- Persona: erlang 0.1.1 (`~/.agents/skills/erlang/ERLANG.md` + `PATTERNS.md`)
- Mode: independent reviewer (not the Work implementer). Static gate re-run from
  this review on the PR head (`mkd-code-review --machine-only`); no Ollama, no
  `--require-llm`; LLM stage skipped per host direction (not a block: in-diff
  machine findings are 0).
- Labels: operator:opencode, operator:night-issue-prs, model:muse-spark-1.3-contributor

## Scope

- PR: https://github.com/intersoftdatalabs-in/percussioncms/pull/7589
- Files (6): `EditorHost.tsx` (+225/−33: extracted `completeFieldsSave` commit
  path + `handleRetryStaleSave`), `messages.ts` (+2), new Vitest spec
  `EditorHost.saveStaleRetry.test.tsx` (9 tests), new Playwright spec
  `editor-host-save-stale-retry.spec.js`, 1 product-docs line, plus the Work
  self-review `docs/ai-generated/code-reviews/issue-7586-erlang.md`.
- No REST wire change (409 contract preexists). Edit-mode only.

## Evidence check (C1–C3/C5)

- modules_built: [WebUI] — present
- build_evidence: `clean install` BUILD SUCCESS, Java 84/0; editor Vitest
  1344 passed; full frontend 10663 passed + 1 documented flake (#3894,
  136/136 isolated, untouched module); new spec 9 passed — present
- Playwright surface 2 passed on final bundle (H2 QA cell, zero console/page
  errors, a11y gate green); qa-health 200; 0 server ERROR/FATAL — present
- downstream_checked: `buildSaveSubmitFields` gained optional params with
  defaults; no signature changes — acceptable
- product-docs checkbox: editor page line — present
- C5: live proof via surface spec — present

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

- Read the retry hunk: `handleRetryStaleSave` reloads latest server fields,
  derives the edited set by diffing `draft` against the stale payload, keeps
  schema-injected rows (non-blank draft entries absent from stale fields are
  treated as author edits — no silent discard), lets untouched text/alt-text/
  page-template take fresh values, re-runs the same validation gates
  (`firstSaveValidationFailure`) and the extracted shared commit path
  (`completeFieldsSave`). Repeated 409 / any failure re-surfaces through
  `applySaveFailure` — no false success. Guarded to edit mode
  (`contentId/payload/canEdit`).
- No URL/path joins in new code; no secrets; optional-param refactor is
  backward compatible for existing callers.
- Change-class closure complete for a UI slice: component + Vitest + Playwright
  + product-docs + live surface proof. No REST companion (wire unchanged).
- The PR body notes a prior-round Codex P1 (alt-text merge) was fixed with
  2 new Vitest tests before this review ran — verified present in the new spec
  scope (9 tests).

### Codex review

No actionable regressions were identified in the changes against the supplied merge base. The retry preserves edited fields while incorporating refreshed server values and reuses the existing save-completion path. Tests were inspected but not executed.

Erlang verdict: no `[P0]`–`[P3]` findings. Clean.

## Verdict

- **LGTM** — static gate clean, Codex clean. No approve/merge by this review:
  own-model PR (model:muse-spark-1.3-contributor), per host direction all
  findings go to report only — hand-off to host for merge decision.
- Residuals: none (0 qualifying rows).
