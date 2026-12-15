# Erlang review — issue #8279

## mkd-code-review (machine-only)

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

No actionable regressions.

**Summary:**
- Pure refactor in [PSTaskManagementService.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-cycle-8279/projects/sitemanage/src/main/java/com/percussion/schedule/web/service/impl/PSTaskManagementService.java#L310-L377) extracting `applyNotify`, `applyNotifyWhen`, `applyParameters`, and `applyNotificationTemplate` from `updateTaskFromPayload`; behavior and error contracts are preserved identically.
- [PSTaskManagementServicePayloadTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-cycle-8279/projects/sitemanage/src/test/java/com/percussion/schedule/web/service/impl/PSTaskManagementServicePayloadTest.java#L1-L198) provides 5 behavioral unit tests over the public `createTask`/`updateTask` paths with the required 2026 Intersoft Data Labs Apache 2.0 header.
- Verified with `cd projects/sitemanage && ../../mvnw test-compile test -Dtest=PSTaskManagementServicePayloadTest,PSTaskManagementServiceTest,PSTaskManagementServiceConsistencyTest -Dsurefire.failIfNoSpecifiedTests=false` (`Tests run: 18, Failures: 0, Errors: 0, Skipped: 0`).
- Product docs are N/A (pure refactor with no behavior/API/operator change); no file I/O, path, or rule-file changes.

**Minor notes:**
- `[NON-BLOCKING]` [PSTaskManagementService.java:346](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-cycle-8279/projects/sitemanage/src/main/java/com/percussion/schedule/web/service/impl/PSTaskManagementService.java#L346): `com.percussion.services.schedule.data.PSNotifyWhen` is still fully qualified instead of imported (preexisting).
- `[NON-BLOCKING]` [PSTaskManagementService.java:360-361](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-cycle-8279/projects/sitemanage/src/main/java/com/percussion/schedule/web/service/impl/PSTaskManagementService.java#L360-L361): `paramsObj instanceof Map` + explicit cast could use JDK 25 pattern matching `if (paramsObj instanceof Map<?, ?> rawMap)` (preexisting).
- `[NON-BLOCKING]` [PSTaskManagementServicePayloadTest.java:144](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-cycle-8279/projects/sitemanage/src/test/java/com/percussion/schedule/web/service/impl/PSTaskManagementServicePayloadTest.java#L144): Uses bare `mock(IPSGuid.class)` rather than the `taskGuid("task-4")` helper used at line 162 (harmless since the test throws before `serializeTask`).
