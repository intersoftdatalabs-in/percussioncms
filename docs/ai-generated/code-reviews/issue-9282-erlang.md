## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 17 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### Codex review (round 1)

The metadata test fixture introduces three reproducible test failures. The restored DAO suite also remains excluded from normal Maven test discovery.

Full review comments:

- [P1] Avoid nested mock calls when restubbing concatPath — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2-20261229T0230Z-s3/projects/sitemanage/src/test/java/com/percussion/sitemanage/service/PSSiteSectionMetaDataServiceTest.java:76-81
  The tests that later call `when(folderHelper.concatPath(...)).thenReturn(...)` execute this existing answer during stubbing. Its nested `folderHelper.pathSeparator()` invocation causes the replacement value to be bound to the separator instead, corrupting subsequent paths. This produces three reproducible failures in the category-folder, category-listing, and reverse-lookup tests. Use `doReturn(...).when(...)` for those overrides, or avoid calling another mock inside this answer.

- [P2] Rename the restored DAO suite to match Maven discovery — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2-20261229T0230Z-s3/projects/sitemanage/src/test/java/com/percussion/sitemanage/dao/impl/PSUserLoginDaoTestIntegration.java:66-67
  Normal Maven builds will not execute these 12 restored tests: the inherited Surefire configuration includes only `**/*Test.java`, while Failsafe includes only `**/*IT.java`. Removing `@Disabled` and adding `@Tag("UnitTest")` does not override filename discovery, so an explicit `-Dtest=PSUserLoginDaoTestIntegration` run hides this coverage gap. Rename the class and file to end in `Test`, or explicitly include it in the module configuration.

Round-1 findings were fixed in commit a413e8b5fc (P1 doReturn restubs; P2 rename to PSUserLoginDaoTest for Surefire discovery). Codex re-review hit the usage limit; agy fallback below found no BLOCK.

### LLM review (agy / gemini-helium-low, round 2 fallback)

No actionable `[BLOCK]` regressions found in the diff against `origin/main` (`a413e8b5fc`).

### Summary of reviewed changes
- [PSBeanValidationUtils.java](modules/perc-exceptions-spring/src/main/java/com/percussion/share/service/exception/PSBeanValidationUtils.java#L83-L125): Re-throws/returns `PSBeanValidationException` before catching `PSValidationException`, preserving the populated binding result instead of wrapping it in a cause-only exception.
- [PSSpringValidationException.java](modules/perc-exceptions-spring/src/main/java/com/percussion/share/service/exception/PSSpringValidationException.java#L151-L154): Null-guards `getSpringValidationErrors()` in `getValidationErrors()`, and falls back to `springValidationErrors.reject(...)` on `NotReadablePropertyException` in the three `rejectValue(...)` overloads.
- [PSSiteTemplates.java](projects/sitemanage/src/main/java/com/percussion/sitemanage/service/PSSiteTemplates.java#L70-L88): Moves `@NotBlank @NotNull` from setter parameters to the `name` and `sourceTemplateId` fields on `CreateTemplate` so OVal enforces them.
- [PSBeanValidationExceptionTest.java](modules/perc-exceptions-spring/src/test/java/com/percussion/share/service/exception/PSBeanValidationExceptionTest.java#L65-L90) & [PSBeanValidationUtilsTest.java](modules/perc-exceptions-spring/src/test/java/com/percussion/share/service/exception/PSBeanValidationUtilsTest.java): Added focused behavioral regression tests for nested unreadable fields, readable root fields, `getValidationErrorsOrFailIfInvalid`, and cause-only wrappers.

### Findings
- `[NON-BLOCKING]` [PSSpringValidationException.java:519](modules/perc-exceptions-spring/src/main/java/com/percussion/share/service/exception/PSSpringValidationException.java#L519): In the 4-arg `rejectValue(String, String, Object[], String)` catch block, `errorArgs` is dropped when falling back to `springValidationErrors.reject(errorCode, defaultMessage)`. Consider forwarding `springValidationErrors.reject(errorCode, errorArgs, defaultMessage)` if message interpolation args are needed on global errors.
- `[NON-BLOCKING]` Working tree note: `docs/ai-generated/code-reviews/issue-9282-erlang.md` has unstaged modifications in `git status`.
