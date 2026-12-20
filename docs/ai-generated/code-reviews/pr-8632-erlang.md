# Pre-push local code review - PR #8632

## Summary

Machine analysis found **7** finding(s) (6 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 204 analyzed
- In-diff: 4 finding(s); preexisting: 3
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: scripts/sanitize-erlang-review.py:329 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `main` cognitive=22 (max 20), cyclomatic=14 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (6)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `scripts/test_sanitize_erlang_review.py:51` -- *Justification*: : fixture data for the redactor; (via in_source_mkd)
- `paths.hardcoded_sep` on `scripts/test_sanitize_erlang_review.py:63` -- *Justification*: : redactor fixture data (#8628); (via in_source_mkd)
- `paths.hardcoded_sep` on `scripts/test_sanitize_erlang_review.py:91` -- *Justification*: : redactor fixture data; (via in_source_mkd)
- `paths.hardcoded_sep` on `scripts/test_sanitize_erlang_review.py:95` -- *Justification*: : redactor fixture data; (via in_source_mkd)
- `paths.hardcoded_sep` on `scripts/test_sanitize_erlang_review.py:137` -- *Justification*: : redactor fixture data (#8628); (via in_source_mkd)
- `paths.hardcoded_sep` on `scripts/test_sanitize_erlang_review.py:255` -- *Justification*: : redactor fixture data (#8628); (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

no actionable regressions

Reviewed `git diff origin/main...HEAD` (204 files changed: [sanitize-erlang-review.py](scripts/sanitize-erlang-review.py), [test_sanitize_erlang_review.py](scripts/test_sanitize_erlang_review.py), [README.md](scripts/README.md), and sanitized reports under `docs/ai-generated/code-reviews/`).

- Verification: `python3 -m unittest scripts/test_sanitize_erlang_review.py` — 17 tests passed (`OK`).
- Path portability: filesystem I/O uses `pathlib.Path`; URL regex/segment joins are intentionally `/` and carry `mkd-code-review[paths.hardcoded_sep]` suppressions referencing `#8628`.
- Behavior: `rewrite_file_urls` runs before home-collapse, validates worktree/repo-name/existing suffixes against the detected repo root, preserves illustrative/elided URLs (including trailing `...`), and is idempotent.

### Erlang independent findings (this review)

Verdict: **BLOCK (request-changes)** — one in-diff bug found by manual probe; machine gate and agy below are clean.

- **[bug][BLOCK] Username segment equal to a worktree anchor is mangled** —
  `scripts/sanitize-erlang-review.py:140-148` (`_validated_worktree_suffix`) +
  `scripts/sanitize-erlang-review.py:165-184` (`_worktree_anchor_suffix`) +
  `scripts/sanitize-erlang-review.py:123-137` (`_suffix_accepted` weak
  top-level-entry acceptance): the anchor loop returns the first weakly
  accepted suffix. When the username segment itself is `worktrees` (or
  `.worktrees`), drop-0 at that spurious anchor is accepted because
  `.opencode` is a tracked top-level entry, so the real later anchor is
  never reached:
  `file:///home/worktrees/.opencode/worktrees/ws/wt/scripts/README.md`
  sanitizes to `.opencode/worktrees/ws/wt/scripts/README.md` instead of
  `scripts/README.md` (same for `/home/.worktrees/...`).
  Partial-prefix usernames are fine (`nat`, `worktree`, `nate-worktrees`,
  `percussion` all rewrite correctly — segment equality holds), and
  Windows/macOS layouts, illustrative/elided examples, `--check`
  (exit 1 on raw concrete link, 0 on swept reports) and
  `--fix-file-urls` idempotence were verified. Fix direction: collect
  candidates across all anchors/drops and prefer a strong
  (existing-path) validation before any weak top-level-entry acceptance;
  add behavioral tests for username `worktrees`/`.worktrees` plus the
  partial-prefix cases above. Hand to erlang-fix; do not merge over this.

Verified clean (independent re-runs in this review): pytest 17 passed;
sweep equivalence audit — re-running `rewrite_file_urls` on every
`origin/main` original of the 200 swept reports reproduces HEAD exactly
(0 mismatches, 886 changed lines, all link-target-only, line counts
unchanged); 0 linked `file://` URLs remain in
`docs/ai-generated/code-reviews/`; no agent rule/skill files in the diff
(`scripts/README.md` is the script companion doc); PR-body C3 sections
present (product-docs N/A, tests, cross-platform).

### Suppression adjudications (#8628)

- `paths.hardcoded_sep` (6 suppressed in this run): every flagged line is
  a regex that parses foreign markdown/URL text or a redactor test
  fixture containing a foreign text path/URL. None is a filesystem join;
  all file I/O uses `pathlib.Path` and URL segments are joined with `/`
  only when building a repo-relative link target. Rule id and
  justifications verified against the code reality; recorded here and in
  the PR body per repo suppression rules.
- Preexisting suggestion (non-blocking, residual filed): `complexity.cognitive`
  on `main()` in `scripts/sanitize-erlang-review.py` —
  https://github.com/intersoftdatalabs-in/percussioncms/issues/8633 (p8).

