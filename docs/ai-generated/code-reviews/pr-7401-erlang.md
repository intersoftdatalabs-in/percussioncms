# Erlang review — PR #7401 (pre-commit pass, 2026-11-28)

> Independent pre-commit review of the uncommitted test-only diff on branch
> `fix/night-launcher-windows-path`. Fixes the windows-latest
> `python-build-scripts` failure left by merged #7400 (Linux green).

## Verdict

APPROVE, may commit (tracked test file only; pre-existing unrelated README
hunk stays out per #7400 F1).

## Static gate (sanitized `mkd-code-review --machine-only`)

Machine analysis: 0 blocking bugs, 0 in-diff findings — approve, may
commit/push. (Single suppressed row is the pre-existing adjudicated FP
`paths.hardcoded_sep` doc example, #6924/#6779/#6781 — untouched.)

## Independent verification (reviewer-performed)

- Root cause confirmed: `assert str(wt) in listed` fails on Windows because
  git prints forward-slash/long-name paths while `str(Path)` yields
  backslashes/short names.
- Fix: parse porcelain `worktree` lines (C-quote stripped) and compare
  `os.path.normcase(os.path.realpath())` on both sides — exact, symmetric,
  `\r\n`-safe. `os` already imported. Production code untouched.
- `pytest scripts/test_opencode_night_issue_prs.py` → 71 passed (Linux);
  Windows leg re-runs on this PR's workflow.

## Codex review

No P0/P1. One non-blocking suggestion (porcelain C-quote stripping) folded
in before commit.
