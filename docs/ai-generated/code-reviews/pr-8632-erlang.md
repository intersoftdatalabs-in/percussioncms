# Pre-push local code review - PR #8632 (round 2)

## Summary

Machine analysis found **9** finding(s) (8 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 205 analyzed
- In-diff: 4 finding(s); preexisting: 5
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: scripts/sanitize-erlang-review.py:359 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `main` cognitive=22 (max 15), cyclomatic=14 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (8)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `scripts/sanitize-erlang-review.py:72` -- *Justification*: : regex matches foreign markdown text paths (via in_source_mkd)
- `paths.hardcoded_sep` on `scripts/sanitize-erlang-review.py:87` -- *Justification*: : regex matches foreign markdown text (via in_source_mkd)
- `paths.hardcoded_sep` on `scripts/test_sanitize_erlang_review.py:51` -- *Justification*: : fixture data for the redactor; (via in_source_mkd)
- `paths.hardcoded_sep` on `scripts/test_sanitize_erlang_review.py:63` -- *Justification*: : redactor fixture data (#8628); (via in_source_mkd)
- `paths.hardcoded_sep` on `scripts/test_sanitize_erlang_review.py:91` -- *Justification*: : redactor fixture data; (via in_source_mkd)
- `paths.hardcoded_sep` on `scripts/test_sanitize_erlang_review.py:95` -- *Justification*: : redactor fixture data; (via in_source_mkd)
- `paths.hardcoded_sep` on `scripts/test_sanitize_erlang_review.py:137` -- *Justification*: : redactor fixture data (#8628); (via in_source_mkd)
- `paths.hardcoded_sep` on `scripts/test_sanitize_erlang_review.py:308` -- *Justification*: : redactor fixture data (#8628); (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

**No actionable regressions.**

### Summary of checks
- **Core logic** ([sanitize-erlang-review.py](scripts/sanitize-erlang-review.py#L96-L360)): `rewrite_file_urls` runs before home-directory collapse, validates candidate suffixes against the detected repo root (with strong existing-path matching prioritized over weak top-level-entry matching to avoid spurious `worktrees` / `.worktrees` anchors), leaves illustrative/elided URLs (`file:///C:/...`, `file://localhost/...`, `...` suffixes) untouched, and adds `--fix-file-urls` for targeted backlog sweeps without unrelated byte churn.
- **Path portability & suppressions**: All filesystem I/O uses `pathlib.Path`. Inline `# mkd-code-review[paths.hardcoded_sep]` suppressions are scoped to URL regexes/parsing/joining and include rationale.
- **Tests** ([test_sanitize_erlang_review.py](scripts/test_sanitize_erlang_review.py)): Ran `python3 -m unittest scripts/test_sanitize_erlang_review.py` — 20 tests run, 0 failures, 0 errors.
- **Docs backlog**: Sampled `docs/ai-generated/code-reviews/` diffs confirm only `file://` worktree URLs were rewritten to repo-relative links.

### Findings
- `[NON-BLOCKING]` [sanitize-erlang-review.py:272](scripts/sanitize-erlang-review.py#L272): `_top_level_entries(repo_root)` re-reads `repo_root.iterdir()` on every URL match. Passing precomputed `entries` from `rewrite_file_urls` / `find_leaks` would avoid repeated directory scans on large review files.
### Erlang independent findings (round 2 — re-review of fix `66c0e52df6`)

Verdict: **approve (LGTM)** — round-1 BLOCK verified fixed for the demonstrated input class; machine gate clean; independent LLM review (`agy` / `gemini-helium-low`) reports no actionable regressions (zero in-diff `[BLOCK]`).

Verified independently in a disposable worktree at head `66c0e52df6`:

- **Round-1 demonstrations fixed** (repo root detected, target exists): username segment `worktrees` and username segment `.worktrees` in the `.opencode/worktrees/ws/wt/scripts/README.md` layout both rewrite to `scripts/README.md` (not the mangled `.opencode/...` prefix). Windows (`C:~`) and macOS (`~`) username-collision variants also rewrite correctly.
- **Partial-prefix usernames fixed**: `nat`, `worktree`, `nate-worktrees`, `percussion` all rewrite to `scripts/README.md`.
- **Tests**: `python3 -m pytest scripts/test_sanitize_erlang_review.py -v` → **20 passed** (17 pre-existing + 3 new behavioral tests for both collision usernames and partial prefixes at `scripts/test_sanitize_erlang_review.py` `test_file_link_username_*` / `test_file_link_partial_prefix_usernames_rewritten`). Tests assert the rewritten link target, not just absence of `file://`.
- **Sweep equivalence re-run**: applying the new `rewrite_file_urls` to every `origin/main` original of the 200 swept reports reproduces HEAD exactly (**0 mismatches**, **886 changed lines**, all link-target-only, line counts unchanged); **0** linked `file://` URLs remain in the swept files; `--check` exits 0 on sampled swept reports; `--fix-file-urls` re-run on a copy rewrites 0 files (idempotent).
- **Machine gate**: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` → approve, **0 blocking bugs** (report above). Read the fix diff (`_strong_first_worktree_suffix` at `scripts/sanitize-erlang-review.py:169-189`, `_worktree_anchor_suffix` at `:192-214`) for new collisions: strong validation only (`_suffix_accepted(..., strong=True)` requires an existing path under the detected repo root) is attempted across all anchors/drops before any weak top-level-entry acceptance; weak fallback order is unchanged from round 1.
- **Not-in-worktree / nonexistent-target behaviour (non-blocking residual)**: when no candidate exists on disk in the detected checkout (deleted or not-yet-added target, sparse/other-branch checkout) or no repo root is detected (sanitizer piped from outside a checkout, structural fallback), behaviour degrades to the pre-fix weak/structural ordering — for the contrived double-edge of a username literally equal to `worktrees`/`.worktrees` *plus* a nonexistent target in the `.opencode` layout, the spurious anchor can still win. Normal usernames rewrite correctly via weak top-entry acceptance in all these cases, no tracked path in this repo contains a `worktrees`/`.worktrees` segment, and the backlog sweep is unaffected (0 mismatches above). Recorded as a suggestion-level residual rather than a merge block: https://github.com/intersoftdatalabs-in/percussioncms/issues/8634 (p8). A hypothetical nested `/worktrees/<a>/<b>/` repo-path segment is noted in the same residual (not present in the tree today).
- **agy non-blocking nit** (recorded, not filing): `scripts/sanitize-erlang-review.py:272` — `_top_level_entries` re-reads the repo root per URL match. Pre-existing shape, negligible at backlog scale; `[NON-BLOCKING]` per the LLM review below.
- **Change-class closure**: script companion doc `scripts/README.md` updated in the PR; no Maven module, WebUI screen, or product surface in the diff (product-docs N/A with reason in the checklist above); no agent rule/skill files in the diff.
- **Review-thread status**: GraphQL `reviewThreads` for PR #8632 is empty (0 threads) — the round-1 BLOCK was a review-body COMMENT (review `6428020951`), answered by the erlang-fix mitigation comment citing `66c0e52df6` (issue comment `7879781425`), verified above. No thread required `resolveReviewThread`; none was bare-resolved.

### Suppression adjudications (#8628)

- `paths.hardcoded_sep` (8 suppressed in the machine run above): every flagged line is a regex that parses foreign markdown/URL text or a redactor test fixture containing a foreign text path/URL (including the 3 new round-2 tests). None is a filesystem join; all file I/O uses `pathlib.Path` and URL segments are joined with `/` only when building a repo-relative link target. Rule id and justifications verified against the code reality at `scripts/sanitize-erlang-review.py:72,87` and `scripts/test_sanitize_erlang_review.py:51,63,91,95,137,308`; recorded here and in the PR body per repo suppression rules.

### Residuals (non-blocking)

- Preexisting suggestion (deduped, not refiled): `complexity.cognitive` on `main()` in `scripts/sanitize-erlang-review.py:359` (cognitive=22) — https://github.com/intersoftdatalabs-in/percussioncms/issues/8633 (p8); round-2 re-observation appended there as a comment.
- Nonexistent-target / no-repo-root username-collision edge + hypothetical nested-anchor strong false positive (see above) — https://github.com/intersoftdatalabs-in/percussioncms/issues/8634 (p8).
