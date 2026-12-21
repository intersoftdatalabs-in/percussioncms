## Pre-push local code review

Command: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base "origin/main" --machine-only` (CLI 0.6.3, erlang 0.1.1).

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 5 analyzed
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

Checked `git diff origin/main...HEAD` (commit `214016a27c`, 5 files: `PipelineDetailPanel.tsx`, `pipelineMapperValidation.ts`, `pipelineSectionSave.ts`, and their two new test files):

- `pipelineMapperValidation.ts` preserves the original `clientMapperRowError` validation rules (built-in arity checks, `replace` non-blank first arg, custom UDF passthrough) and is re-exported from `PipelineDetailPanel.tsx`.
- `pipelineSectionSave.ts` preserves the original guard, `inflight`/`busy` lifecycle, `isCurrent(gen)` stale-selection checks, `refreshAfterSettle` ordering, conflict callback handling, and `seqRef` stale-response guard for HTTP target checks.
- Apache 2.0 / 2026 Intersoft Data Labs copyright headers are present on the new files, and no path-portability, security, or behavioral regressions were found.
