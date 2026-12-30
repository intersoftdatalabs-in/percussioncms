# Pre-push code review — issue #9451 (hermetic restoration of Batch-3 system tests)

## mkd-code-review (machine-only static gate)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 6 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## Independent LLM review — Codex unavailable; agy (gemini-helium-low) fallback

Codex review hit its usage limit; fell back to `agy --mode plan --model gemini-helium-low`.

### LLM review (agy / gemini-helium-low)

no actionable regressions

Reviewed the diff against `origin/main` across all 10 changed files:
- [PSSystemServiceLocalTest.java](system/src/test/java/com/percussion/services/system/PSSystemServiceLocalTest.java), [PSHierarchyNodeTest.java](system/src/test/java/com/percussion/services/ui/data/PSHierarchyNodeTest.java), and [PSDataCollectionHelperTest.java](system/src/test/java/com/percussion/services/utils/orm/PSDataCollectionHelperTest.java) hermetically restore the archived Batch-3 live-DB tests on `PSHermeticH2SpringTestSupport` with meaningful behavioral assertions and proper `try`-with-resources cleanup for `MockedStatic<PSGuidManagerLocator>` and Hibernate `Session`.
- [PSHermeticH2SpringTestConfig.java](system/src/test/java/com/percussion/testing/hermetic/PSHermeticH2SpringTestConfig.java), [persistence.xml](system/src/test/resources/com/percussion/testing/hermetic/persistence.xml), [schema.sql](system/src/test/resources/com/percussion/testing/hermetic/schema.sql), and [fastforward-fixtures.sql](system/src/test/resources/com/percussion/testing/hermetic/fastforward-fixtures.sql) add only the minimal beans, entities, DDL, and seed rows required by those tests (including `PSX_TEMPIDS` intentionally without a PK for RX-11516 duplicate rows).
- [README.md](system/src/test/legacy-batch3-9324/README.md) updates the Batch-3 archive tracker accurately.
- Test-only change; no product-docs or rule-file gates triggered.
