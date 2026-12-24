# Erlang Pre-Commit Review — `chore/prism-uc-seal-preflight`

- **Base:** `origin/main`
- **Files analyzed:** 2 (`scripts/night-seed-worktree.py`, `scripts/test_night_seed_worktree.py`)
- **Command:** `mkd-code-review analyze --pack percussion --format markdown --gate advisory --machine-only --diff <diff>`
- **Persona:** erlang 0.1.1

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (`machine_only_mode`).

## Manual Checklist

- Cross-platform path handling: `Path` joins used for `UC_EMBED_RELPATH` and `UC_ALLOWED_SIGNERS_RELPATH`; `shell=False`; no hardcoded OS path separators.
- Error handling: handles missing embed, missing allowed signers, missing `hashseal` binary (`FileNotFoundError`), timeout (`subprocess.TimeoutExpired`), and non-zero exit code.
- Backward compatibility: `--verify-uc` is opt-in; existing `--check` callers are unaffected.
- Behavioral tests: 6 new pytest cases covering pass, missing embed, missing signers, non-zero exit, missing binary, and CLI exit codes (0 vs 3). All 25 tests in `scripts/test_night_seed_worktree.py` pass.
- Human rule gate: `AGENTS.md` and `.grok/workflows/README.md` are **not** included in this PR; drafted uncommitted for human review.

## Recommendation

**approve** — May commit/push: yes.
