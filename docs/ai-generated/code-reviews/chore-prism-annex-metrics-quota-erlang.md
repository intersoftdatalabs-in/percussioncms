# Erlang Pre-Commit Review — `chore/prism-annex-metrics-quota`

- **Base:** `origin/main`
- **Files analyzed:** 7 (`docs/prism/PRISM-ANNEX-percussioncms.md`, `scripts/night-decision-front.py`, `scripts/test_night_decision_front.py`, `scripts/opencode-night-issue-prs.py`, `scripts/test_opencode_night_issue_prs.py`, `scripts/night-prism-metrics.py`, `scripts/test_night_prism_metrics.py`)
- **Command:** `mkd-code-review analyze --pack percussion --format markdown --gate advisory --machine-only --diff <diff>`
- **Persona:** erlang 0.1.1

## Summary

Machine analysis found **0** in-diff finding(s), **0** blocking bug(s) (1 preexisting suppressed `paths.hardcoded_sep` on `scripts/opencode-night-issue-prs.py:123`, issue #6924). LLM skipped (`machine_only_mode`).

## Manual Checklist

- Annex drift row accurately reflects PR #8989 reconciling `AGENTS.md` and `.grok/workflows/README.md`.
- `compute_low_slots` uses integer ceiling division `(max_issues * quota_pct + 99) // 100` matching `.grok/workflows/README.md` (`12 @ 20% -> 3`, `3 @ 20% -> 1`).
- `verify_worktree_uc_seal` delegates to `scripts/night-seed-worktree.py` and logs cleanly on pass/fail.
- `scripts/night-prism-metrics.py` is cross-platform Python 3.9+ using `pathlib.Path` only, no `shell=True`.
- Behavioral tests: 137/137 passed across `test_night_decision_front.py` (21), `test_night_prism_metrics.py` (3), and `test_opencode_night_issue_prs.py` (113).
- Human rule gate: `.opencode/agents/*` edits are **not** included in this PR; drafted uncommitted for human review.

## Recommendation

**approve** — May commit/push: yes.
