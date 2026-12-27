# Erlang review — issue #9280 (Batch 2 @Disabled tests)

## Pre-push local code review (mkd-code-review, machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 15 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### Codex review

LLM review (codex/agy): codex unavailable (usage limit) — fallback agy gemini-helium-low

### LLM review (agy / gemini-helium-low)

no actionable regressions

### Notes
- **[NON-BLOCKING]** [PSVariantMigrationBeanTest.java](system/src/test/java/com/percussion/services/assembly/ui/PSVariantMigrationBeanTest.java#L69-L108): `stubServices()` / `closeServices()` are managed via per-test `try`/`finally` blocks rather than `@BeforeEach`/`@AfterEach` (as done in `PSCacheUtilsTest`). Cleanup is still guaranteed on failure, so this is a pure style nit.

All 15 modified files in `system/src/test/java/com/percussion/services/` are cleanly scoped to adjudicating `@Disabled` tests—converting 7 classes to hermetic unit tests with real behavioral/validation assertions (and removing the hardcoded credential literals in [PSSiteImproveProviderServiceTest.java](system/src/test/java/com/percussion/services/integrations/siteimprove/PSSiteImproveProviderServiceTest.java)), re-enabling 2 tests (`PSDivTagCleanupTest`, `PSSlotItemOrderTest`), and documenting the remaining external-only repository tests with explicit `@Disabled` reasons.
