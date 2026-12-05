# Erlang review — PR #7520 (Fixes #7489, system resolveKeySpec complexity)

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode).
Corroborated by independent re-run from the PR-head checkout
(`mkd-code-review analyze --pack percussion --format markdown --gate advisory
--git-base origin/main --machine-only` on `fix/issue-7489-resolvekeyspec-complexity`
@ `dbfcc2df6a`): in-diff 0, preexisting 1 (`paths.hardcoded_sep` @ line 1684,
`quoteIdent` SQL quoting — likely FP, out of scope → residual). Own-model PR
(`model:muse-spark-1.3-contributor`) — review-only: no APPROVE, no merge.

## Scope

- Base: origin/main
- Head: PR #7520 (`fix/issue-7489-resolvekeyspec-complexity`)
- Files: 2 analyzed (`PSPipelineSqlPlanner.java` refactor + review record)
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

LGTM (review-only; own-model PR — no approve, no merge per hard ban).

## Gate

- Blocking bugs: 0
- May commit/push: n/a (review only)

## Issues

_Preexisting only (filed as residual, non-blocking). Manual review notes:_

1. **Semantics-preserving extraction (verified by reading).**
   `resolveRequestKeys` / `resolvePersistedKeys` / `resolveSharedParamKeys` keep
   the `request` > `persisted` > `params` if/else-if precedence, the
   `backendColumnOnly` flags (`false` request, `true` persisted), the bare-name
   mapping for qualified persisted keys, per-column dedupe, and the identical
   unrestricted-mutation rejection message via `requireNonEmptyKeys`. The
   `else if (!shared.isEmpty())` → `else` + loop change is a no-op for empty maps.
2. **No new tests required for a pure refactor.** Behavior is pinned by the
   existing `PSPipelineRuntimeServiceTest` precedence/fail-closed matrix cited in
   the body, and the module suite passes (Tests run: 3280, Failures: 0).
   Acceptable per the gate (no new/changed non-trivial logic — decomposition only).
3. **Preexisting `paths.hardcoded_sep` @ 1684 is untouched and out of scope.**
   The flagged line is `quoteIdent` (`"\"" + ident + "\""` — ANSI SQL identifier
   quoting, not a filesystem path), so it reads as a likely false positive; left
   for the residual rather than expanding this slice.
4. **No product-docs surface.** Private-static decomposition, signatures
   unchanged, `final` class — no operator/integrator impact. N/A justified.

## Pre-push local code review

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:1684 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 1684)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

The helper extraction preserves key-source precedence, mapping validation, deduplication, and unrestricted-mutation rejection. No actionable regressions were identified. Tests were not run.
