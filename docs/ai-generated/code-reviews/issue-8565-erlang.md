# Erlang pre-push review — issue #8565 (PSActionBar complexity)

Static gate: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (sanitized).
Complexity: `buildWorkflowActionDivs` cognitive 31 (max 15) before -> 1 after; extracted helpers stay under the threshold (`appendActionLinkDiv` cognitive 3, `extractTransitionParams` cognitive 7, probed with `--threshold-cognitive 1`).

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

No `[BLOCK]` findings — the extraction in [PSActionBar.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a4/system/services/src/com/percussion/services/aaclient/PSActionBar.java#L80-L84) / [PSActionBar.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a4/system/services/src/com/percussion/services/aaclient/PSActionBar.java#L310-L407) is behavior-preserving, the new test file uses the required 2026 Intersoft Data Labs Apache-2.0 header, and `../mvnw test -Dtest=PSActionBarWorkflowActionDivsTest` in `system/` passes (`Tests run: 12, Failures: 0, Errors: 0, Skipped: 0`).

### Findings

- `[NON-BLOCKING]` [PSActionBarWorkflowActionDivsTest.java:25](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a4/system/src/test/java/com/percussion/services/aaclient/PSActionBarWorkflowActionDivsTest.java#L25): Unused import `org.w3c.dom.Document`.
- `[NON-BLOCKING]` [PSActionBarWorkflowActionDivsTest.java:126](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a4/system/src/test/java/com/percussion/services/aaclient/PSActionBarWorkflowActionDivsTest.java#L126): Test method is named `checkoutTakesPrecedenceOverTransitionFlag`, but the fixture exercises `name="checkin"` (`false` flag). Renaming to `checkinTakesPrecedenceOverTransitionFlag` (or testing `checkout`) would align the name with the assertion.
