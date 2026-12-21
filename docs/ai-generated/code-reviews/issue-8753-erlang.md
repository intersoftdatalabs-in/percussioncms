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

### LLM review (agy / gemini-helium-low)

`git diff origin/main...HEAD` is empty (no commits ahead of `origin/main`).

Reviewing the unstaged working-tree diff instead (`rest/src/main/java/com/percussion/rest/DesignGap.java`, `rest/src/test/java/com/percussion/rest/DesignGapTest.java`):

- `DesignGap.java:40-50` updates the `@Schema` `example` values for `code` and `message` from the retired `CT_FIELD_RULE_EXPR` example to `CT_TEMPLATE_ASSOC_SAVE_ORDER` and its corresponding message.
- `DesignGapTest.java:46-59` adds `schemaExamplesIllustrateStillEmittedGap()` asserting both `@Schema` annotation `example()` values via reflection.

Verdict: **no actionable regressions**.
