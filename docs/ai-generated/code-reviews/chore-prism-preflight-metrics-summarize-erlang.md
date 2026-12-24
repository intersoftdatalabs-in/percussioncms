# Erlang Pre-Commit Review — `chore/prism-preflight-metrics-summarize`

- **Base:** `origin/main`
- **Files analyzed:** 4 (`scripts/opencode-night-issue-prs.py`, `scripts/test_opencode_night_issue_prs.py`, `scripts/night-prism-metrics.py`, `scripts/test_night_prism_metrics.py`)
- **Command:** `mkd-code-review analyze --pack percussion --format markdown --gate advisory --machine-only --diff <diff>`
- **Persona:** erlang 0.1.1

## Summary

Machine analysis found **0** in-diff finding(s), **0** blocking bug(s) (1 preexisting suppressed `paths.hardcoded_sep` on `scripts/opencode-night-issue-prs.py:123`, issue #6924). LLM skipped (`machine_only_mode`).

## Manual Checklist

- `opencode-night-issue-prs.py` fails closed (exit `2`) when `.hashseal/allowed_signers` exists in the worktree and `verify_worktree_uc_seal()` returns `False`.
- `night-prism-metrics.py` adds `load_records()`, `summarize_records()`, and `--summarize <jsonl>` with clean handling of empty files and missing model names (`unknown`).
- Behavioral tests: 120/120 passed across `test_night_prism_metrics.py` (6) and `test_opencode_night_issue_prs.py` (114).
- Human rule gate: `.opencode/agents/*` edits are **not** included in this PR; drafted uncommitted for human review.

## Recommendation

**approve** — May commit/push: yes.
