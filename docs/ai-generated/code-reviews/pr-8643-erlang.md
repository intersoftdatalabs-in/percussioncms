# Erlang pre-commit review — night-refill-product-count (uncommitted diff)

- **Verdict: APPROVE** (no BLOCK findings; may commit: yes)
- **Persona:** erlang 0.1.1 (`~/.agents/skills/erlang/ERLANG.md` + PATTERNS.md)
- **Engine:** `mkd-code-review` 0.6.2, `--pack percussion --gate advisory --git-base origin/main --machine-only` (no Ollama; LLM stage skipped by `--machine-only`, independent `agy` review run separately below)
- **Date:** 2026-12-20
- **Scope:** uncommitted diff in worktree `refill-debt-count-fix`, branch `fix/night-refill-product-count` (base `origin/main`): `scripts/night-backlog-refill.py`, `scripts/test_night_backlog_refill.py`, `scripts/README.md`
- **Tests independently re-run by reviewer:** `python3 -m pytest scripts/test_night_backlog_refill.py -q` → **17 passed**
- **Residual filed:** https://github.com/intersoftdatalabs-in/percussioncms/issues/8642 (preexisting `complexity.cognitive` suggestion in `run_refill`, p8; does not block)

## Manual Erlang findings

No in-diff bugs. Checks performed beyond the machine gate:

- **Classification correctness (`scripts/night-backlog-refill.py:104-112`):** `_label_names` lowercases/strips, so `tech-debt`/`p7`/`p8` match case-insensitively; `bool(labels & DEBT_LABELS or labels & DEBT_PRIORITY_LABELS)` has correct precedence. The definition mirrors the existing peer `is_debt()` in `scripts/night-decision-front.py:204-209` (tech-debt label OR p7/p8 priority) — a peer-consistent debt definition, not invented here.
- **Deficit wiring (`scripts/night-backlog-refill.py:425-429`):** `actionable` = actionable minus debt; `compute_refill_deficit(len(actionable), …)` now uses the product-only count. `actionable_debt_count` counts only *actionable* debt (blocked/assigned/epic debt excluded by the first filter) — the name and audit intent match.
- **Behavioral tests (not vacuous):** `test_is_debt_issue_and_product_actionable_classification` exercises the classifiers; `test_run_refill_deficit_ignores_actionable_debt` drives `run_refill` through its DI seams with the live 4-product/16-debt shape and asserts status, `actionable_count=4`, `actionable_debt_count=16`, `actionable_total_count=20`, `deficit=18`, plus the at-low-water suppression case (12 product → `above_low_water`). Real behavior, not source-string grepping.
- **Cross-platform path checklist:** n/a for this diff — no new filesystem path construction or path assertions; existing `Path` state-file handling is untouched. Tests use pytest `tmp_path`.
- **Payload consumers:** no in-repo consumer parses `actionable_count` (grep across `scripts/`, `.opencode/`); the additive debt/total fields cannot break a consumer, and the renamed semantics are the intended fix.
- **Copyright headers:** touched files already carry the 2026 Intersoft header; no new source files.
- **Change-class closure:** prompt wording (`build_refill_prompt` → "actionable product backlog"), payloads, tests, and `scripts/README.md` documentation all updated in the same diff.

### [NON-BLOCKING] nit — `actionable_total_count` missing on completion/failure payloads

`scripts/night-backlog-refill.py:519,545,558` — `actionable_total_count` is emitted on `above_low_water` (line 436) and `dry_run_would_refill` (line 450) but omitted on `refill_completed` (agy/codex) and `refill_failed` payloads, which carry only `actionable_count` + `actionable_debt_count`. (This also corrects the author summary's "in all payloads" — the total is in 2 of 5 payloads.) Not blocking: the total is derivable (`actionable_count + actionable_debt_count`), no in-repo consumer reads it, and the deficit logic is unaffected. Optional one-line-per-site consistency fix in a follow-up.

### [NON-BLOCKING] nit — helper defined but inlined

`is_product_actionable_issue()` (`scripts/night-backlog-refill.py:110-112`) is exercised by tests but `run_refill` inlines the equivalent two-step filter (needed to derive the debt count anyway). Harmless duplication; prefer the helper for symmetry in a future touch.

## Pre-push local code review (machine report, sanitized)

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 3 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: scripts/night-backlog-refill.py:348 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `run_refill` cognitive=25 (max 20), cyclomatic=19 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon)

Run after the machine gate was clean, read-only plan mode from the worktree checkout (`agy` 1.6.1). Zero `[BLOCK]` findings — this is the independent LLM approval half of the dual-model gate.

No actionable regressions. All 17 tests in [test_night_backlog_refill.py](scripts/test_night_backlog_refill.py) pass, and the diff (`git diff`; `git diff origin/main...HEAD` is empty) has no `[BLOCK]` issues.

- `[NON-BLOCKING]` [scripts/night-backlog-refill.py:519](scripts/night-backlog-refill.py#L519), [545](scripts/night-backlog-refill.py#L545), [558](scripts/night-backlog-refill.py#L558): `actionable_total_count` is emitted on `above_low_water` and `dry_run_would_refill` payloads (lines 436, 450) but omitted on `refill_completed` / `refill_failed` payloads. Minor schema-consistency nit only (it is already derivable from `actionable_count + actionable_debt_count`).

## Gate verdict

- In-diff blocking bugs: **0** (machine gate + manual read + `agy`)
- Independent LLM approval: **yes** (`agy` gemini-pro-orchestrator-neon, zero in-diff `[BLOCK]`)
- Preexisting machine findings in touched files: 1 suggestion (`complexity.cognitive` on `run_refill`) → residual https://github.com/intersoftdatalabs-in/percussioncms/issues/8642 (p8), non-blocking
- **Recommendation: approve. May commit/push: yes.** (No PR exists yet for this uncommitted diff; when the PR is opened, replace its `## Pre-push local code review` section with the sanitized reports above and record the LLM verdict line.)

## Delta addendum — 2026-12-20 (nit #1 fix re-review)

**Verdict: APPROVE (delta).** The author fixed non-blocking nit #1 only; no other changes in `scripts/night-backlog-refill.py` / `scripts/test_night_backlog_refill.py` beyond the previously reviewed diff (README unchanged in this delta).

- **Payload consistency verified line-by-line:** all five post-fetch payloads now carry the identical triple `actionable_count` / `actionable_debt_count` / `actionable_total_count` — `above_low_water` (scripts/night-backlog-refill.py:434-436), `dry_run_would_refill` (:448-450), `refill_completed` via agy (:518-520), `refill_completed`/`refill_failed` via codex fallback (:545-547), `refill_failed` via agy (:559-561). The only payloads without counts remain the pre-fetch early exits `auth_blocked` (:387) and `skipped_cooldown` (:398), where no counts exist yet — preexisting behavior, unchanged.
- **Test leg verified behavioral:** `test_run_refill_deficit_ignores_actionable_debt` third leg runs non-dry-run with `invoke_agy` returning 0 and asserts `refill_completed` with 4/16/20 breakdown for the 4-product/16-debt fixture.
- **Machine gate re-run on delta:** identical result — 0 in-diff findings, 0 blocking bugs, same 1 preexisting `complexity.cognitive` suggestion (residual #8642, unchanged).
- **LLM delta review** (`agy` gemini-pro-orchestrator-neon, sanitized): "no actionable regressions"; confirms all 5 payloads consistent and the test leg exercises the fix; no `[BLOCK]` or `[NON-BLOCKING]` findings.
- **Tests independently re-run:** `python3 -m pytest scripts/test_night_backlog_refill.py -q` → **17 passed**.

Nit #1 is closed. Nit #2 (inlined `is_product_actionable_issue`) remains an untouched, non-blocking nit. **May commit: yes.**
