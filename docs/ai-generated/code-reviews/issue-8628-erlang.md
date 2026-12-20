# Pre-push local code review - issue #8628

## Summary

Machine analysis found **9** finding(s) (8 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 203 analyzed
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

- File: scripts/sanitize-erlang-review.py:329 (preexisting)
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
- `paths.hardcoded_sep` on `scripts/test_sanitize_erlang_review.py:255` -- *Justification*: : redactor fixture data (#8628); (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

**No actionable regressions.**

### Summary of checks
- [sanitize-erlang-review.py](scripts/sanitize-erlang-review.py#L96-L309): Helper decomposition is clean, `rewrite_file_urls` runs before home-directory collapse so `file:///home/<u>/...` links map to repo-relative paths instead of `file://~/...`, illustrative/elided/foreign URLs are left untouched, and filesystem checks use `pathlib.Path` with URL `'/'` handling documented via `# mkd-code-review[paths.hardcoded_sep]`.
- [test_sanitize_erlang_review.py](scripts/test_sanitize_erlang_review.py): All 17 unit tests pass (`python3 -m unittest scripts/test_sanitize_erlang_review.py -v` → `Ran 17 tests in 0.005s`, `OK`), covering worktree~/primary-checkout links, bare URLs, illustrative/elided/foreign URLs, `find_leaks`, idempotency, and `--fix-file-urls`.
- [README.md](scripts/README.md#L672-L685) & `docs/ai-generated/code-reviews/*.md`: Documentation matches the new `--fix-file-urls` mode and the sampled report diffs cleanly rewrite `file://` worktree URLs to repo-relative paths with anchors preserved.

## Suppression adjudications (#8628)

- `paths.hardcoded_sep` (8 suppressed findings in the gate output above):
  every flagged line is either a regex that parses foreign markdown/URL
  text or a redactor test fixture containing a foreign text path/URL.
  None is a filesystem join; all file I/O in the sanitizer uses
  `pathlib.Path` and URL segments are joined with `/` only when building
  a repo-relative link target. Same justification/precedent as the
  pre-existing suppressions in these two files. New suppressions cite
  #8628 inline.
- Preexisting suggestion (non-blocking): `complexity.cognitive` on
  `main()` in `scripts/sanitize-erlang-review.py` — `main` predates this
  change and the gate classifies it preexisting; added for the record,
  not in-diff scope.
