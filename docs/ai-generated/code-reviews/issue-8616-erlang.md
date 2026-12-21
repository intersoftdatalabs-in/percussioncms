## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 8 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### LLM review (agy / gemini-helium-low)

**no actionable regressions**

Reviewed `git diff origin/main...HEAD` (commit `276d83e453`, 8 files changed):

- [pipelineFilterGroup.ts](WebUI/src/main/ts/developer/pipelineFilterGroup.ts): behavior-preserving extraction of `splitSqlFunctionTokens` into `consumeSqlTokenChar`, `consumeSqlTokenQuote`, `isDoubledQuote`, and `hasTrailingEmptyToken`.
- [PSPipelineFunctionCatalog.java](system/services/src/com/percussion/services/pipeline/PSPipelineFunctionCatalog.java): behavior-preserving extraction of `splitArguments` into `scanSqlFunctionArguments` / `SqlArgumentScan` and `parseLiteral` into `parseQuotedLiteral` / `unescapeSqlStringBody`.
- [PSPipelineUdfRegistry.java](system/services/src/com/percussion/services/pipeline/PSPipelineUdfRegistry.java): behavior-preserving split of the `IPSRequestContext` proxy dispatcher into `dispatchRequestContext`, `dispatchRequestContextRequest`, and `dispatchRequestContextObject` (and removal of the unused `ctx` local).
- [PSPipelineSqlPlanner.java](system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java): behavior-preserving extraction of `collectTransformFieldDependencies` and `applyMapperPostProjection` helpers.
- New characterization tests added with `Copyright (c) 2026 Intersoft Data Labs, Inc.` headers covering quoted-literal token edge cases, proxy dispatch, hidden dependency alias dedupe, and post-projection suppression/passthrough behavior.
