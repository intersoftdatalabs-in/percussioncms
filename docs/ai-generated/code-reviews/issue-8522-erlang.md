# Erlang review — issue #8522 (PSLocaleSpecificLuceneAnalyzer complexity refactor)

## Pre-push local code review

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### LLM review (agy / gemini-pro-orchestrator-neon)

First `agy` pass: no `[BLOCK]` findings; one `[NON-BLOCKING]` finding (the
`ANALYZER_FACTORIES` table had been inserted between `getAnalyzer`'s Javadoc and
the method, orphaning the `@param`/`@return`/`@throws` docs) — fixed in
b60be75699, plus the stray blank line it noted on re-review removed in 4e0cf0f7c4.

Re-review after the fix:

Reviewed `git diff origin/main...HEAD` (2 commits on `fix/issue-8522-analyzer-complexity`: [PSLocaleSpecificLuceneAnalyzer.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/system/src/main/java/com/percussion/search/lucene/analyzer/PSLocaleSpecificLuceneAnalyzer.java) and [PSLocaleSpecificLuceneAnalyzerTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/system/src/test/java/com/percussion/search/lucene/analyzer/PSLocaleSpecificLuceneAnalyzerTest.java)) and ran `./mvnw -pl system test -Dtest=PSLocaleSpecificLuceneAnalyzerTest` (39/39 passing).

**Verdict: no actionable regressions** (0 `[BLOCK]` findings).

All 36 prior `switch` language cases, the explicit `"en"` entry, the `EnglishAnalyzer` fallback, and per-call instantiation semantics are preserved, license headers match `AGENTS.md` (legacy header preserved on the modified file; 2026 Intersoft Data Labs Apache 2.0 header on the new test), and this is a pure behavior-preserving refactor exempt from `product-docs/`.

### Findings

- `[NON-BLOCKING]` [PSLocaleSpecificLuceneAnalyzer.java:158](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/system/src/main/java/com/percussion/search/lucene/analyzer/PSLocaleSpecificLuceneAnalyzer.java#L157-L160): Stray blank line between the `getAnalyzer` Javadoc closing `*/` and `@Override`.
- `[NON-BLOCKING]` [PSLocaleSpecificLuceneAnalyzerTest.java:116](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/system/src/test/java/com/percussion/search/lucene/analyzer/PSLocaleSpecificLuceneAnalyzerTest.java#L116-L141): Lucene `Analyzer` implements `Closeable`; closing returned instances in try-with-resources would be slightly cleaner (harmless here since no `TokenStream` is opened).
