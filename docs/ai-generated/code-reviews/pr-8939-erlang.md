# Erlang independent review — PR #8939 (fixes #8930)

- Cycle: stonemonkey-20261223T154048Z · Repo: intersoftdatalabs-in/percussioncms · Base: main
- Reviewer: Erlang Shen (independent second review; not the Work implementer) · Model: muse-ember-1.1
- Head reviewed: d463b8748521bea5d1edeaec1d89aa11c1271934 · Date: 2026-12-23
- **Verdict: LGTM** — 0 in-diff bugs. Merge after green checks (dual-model trigger below).

## Static gate (mkd-code-review, sanitized)

## Summary

Machine analysis found **1** finding(s) (1 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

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

_No active issues._

### Suppressed Findings (1)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `scripts/opencode-night-issue-prs.py:123` -- *Justification*: : adjudicated FP (issue #6924, precedent #6779/#6781) — Windows-only Task Scheduler doc example, never an OS path join. (via in_source_mkd)

</details>

Run: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (no Ollama per operator direction 2026-11-22). The single suppressed row is **pre-existing, zero rows in-diff** (the diff adds no suppressions — verified by grep).

### Codex review

The helper extraction preserves the existing control flow, quota retry conditions, return codes, and cleanup behavior. All 112 launcher tests pass with NIGHT_M2_REPO unset; no actionable regressions were identified.

Dual-model evidence: this is an own-model PR (author model muse-ember-1.1, host muse-ember-1.1). The independent `codex review --base origin/main` pass above reports **zero in-diff [BLOCK] findings** and independently re-ran the suite (112 passed). Together with this Erlang LGTM and green checks, the dual-model merge trigger is satisfied.

## Independent verification (re-derived from the diff, not the PR body)

- Full production diff read line-by-line: the extraction is move-for-move. `_quota_tripped` predicate is logically identical to the pre-refactor inline condition (non-zero, non-124, no `--model`, per-lane no-prior-cooldown, live marker); the end-of-run cleanup `finally` remains in `main()` around the invocation; dry-run logging moved verbatim; m2 isolation still runs after `report.parent.mkdir` at the same point; gh-account early exit preserves the 0/2 mapping and dry-run-no-gh behavior. No return-code or env-construction drift found.
- Characterization tests (9 new) pin real behavior, not source strings: timeout-124 never retries even with a marker, explicit `--model` suppresses both cooldowns and the mid-run retry, quota-trip matrix (success/timeout/cooldown/model), dry-run creates nothing, m2 tripwire when isolation is disabled. The RED-first claim is consistent with the test shapes (helpers absent pre-refactor ⇒ AttributeError).
- Own test run: `env -u NIGHT_M2_REPO python3 -m pytest scripts/test_opencode_night_issue_prs.py -q` → **112 passed**, matching the PR body.
- Env-pollution claim **verified on untouched base**: using pristine `origin/main` copies of both files, `test_build_env_no_m2_isolate_opts_out` fails with `NIGHT_M2_REPO` set and passes unset — pre-existing host-env pollution, unchanged by this PR.
- Complexity re-measured (radon): `main` cyclomatic 8 on the PR head (35 on `origin/main` files under this radon version; PR body reports 33 — version delta, immaterial); extracted helpers ≤7 (`_quota_tripped` = 7 is the max). The #8930 `complexity.cognitive` suggestion on `main()` is genuinely resolved.
- Cross-platform: all new code uses `pathlib.Path`; no hardcoded separators, no Unix-only roots; helpers are module-private so no public API change. No secrets in the diff.
- Issue #8930 suggested slice (extract `main()` phases into named helpers with characterization tests first) is fully delivered; no residual scope. `Fixes #8930` is warranted.

> Co-Authored by OpenCode 2.6.6 using muse-ember-1.1 with agent night-issue-prs.
