# Pre-push code review - issue #8332

Branch: `fix/issue-8332-publish-webapp-errors` (reviewed revision `d7049c0bbc`).

## Static review (`mkd-code-review --machine-only`)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 7 analyzed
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

I am running the focused unit tests for `modules/utils` and `system` to verify the diff before reporting findings.
**No actionable regressions.**

Reviewed `git diff origin/main...HEAD` (`d7049c0bbc`, 8 files changed) against repo `AGENTS.md` and `system/AGENTS.md`, and verified the focused unit tests pass (`PSSaxParserFactoryImplTest`: 8/8, `SysAssemblyNullRelresultsGuardTest`: 3/3, `PSPublisherServiceSiteItemReplacementTest`: 6/6).

### Findings

- **[NON-BLOCKING]** [PSPublisherService.java:2862-2863](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/system/services/src/com/percussion/services/publisher/impl/PSPublisherService.java#L2862-L2863) — `siteItem.unpublishInfo = existing.unpublishInfo;` shares the `byte[]` reference between the removed managed entity and the replacement entity. Nothing currently mutates the array in place, so this is safe today, though cloning (`existing.unpublishInfo != null ? existing.unpublishInfo.clone() : null`) would avoid accidental aliasing if a caller ever modifies the byte array.
