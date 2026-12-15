## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 18 analyzed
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

No `[BLOCK]` findings — no actionable regressions.

### `[NON-BLOCKING]`

- [ContentTypeAdaptor.java:6591-6592](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/main/java/com/percussion/apibridge/ContentTypeAdaptor.java#L6591-L6592) & [ContentTypeAdaptor.java:2008-2013](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/main/java/com/percussion/apibridge/ContentTypeAdaptor.java#L2008-L2013): The primary runtime-UI clone branch in `materializeReadOnlyDisplayMapping` (when the locked definition has no mapping but `resolveItemDef` returns a merged runtime `PSUISet`) and the `reloadItemDef` fallback in `replaceFieldRuleExpressions` (when `ruleUiSet(def, field) == null`) are not exercised by [ContentTypeAdaptorFieldRuleExpressionsTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/test/java/com/percussion/apibridge/ContentTypeAdaptorFieldRuleExpressionsTest.java#L584-L615), because `stubDefinitionWithoutMapping()` returns the same empty-mapper `def` for both `itemDefManager` and `designWs`. Adding a test where `itemDefManager` returns a merged `PSUISet` with control/label/readOnlyRules would lock in that path too.
- [ContentTypeFieldRuleExpressions.java:32](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/rest/src/main/java/com/percussion/rest/contenttypes/ContentTypeFieldRuleExpressions.java#L32): Javadoc says `GET always returns the five lists`, though GET now returns six lists (`validation`, `visibility`, `inputTranslation`, `outputTranslation`, `applyWhen`, `readOnlyRules`).
- [ContentTypeFieldRuleExpressionsJsonReaderTest.java:84](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/rest/src/test/java/com/percussion/rest/contenttypes/ContentTypeFieldRuleExpressionsJsonReaderTest.java#L84): Uses fully qualified `org.junit.jupiter.api.Assertions.assertNull(...)` instead of a static import matching the rest of the test class.
