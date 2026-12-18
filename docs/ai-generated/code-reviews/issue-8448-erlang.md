# Pre-push local code review — issue #8448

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

### LLM review (agy / gemini-pro-orchestrator-neon)

**no actionable regressions**

Reviewed `git diff origin/main...HEAD` (commit `24a7185dc9`, 7 files):

- [BlogPropertiesDialog.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261218/WebUI/src/main/ts/architecture/BlogPropertiesDialog.tsx#L118-L120): `seedKey` now includes `initial?.description ?? ""`, matching all fields seeded by `formFromInitial`.
- [BlogPropertiesDialog.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261218/WebUI/src/test/ts/architecture/BlogPropertiesDialog.test.tsx#L189-L272): Behavioral Vitest coverage verifies both late-loaded description reseeding and preservation of in-progress edits when seed fields are unchanged.
- [architecture-blog-section-authoring.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261218/modules/perc-qa-automation/frontend/tests/architecture-blog-section-authoring.spec.js#L361-L387): Playwright E2E check verifies description reseeding on dialog reopen, accompanied by proof screenshot [issue-8448-blog-properties-reseed.png](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261218/docs/ai-generated/proofs/issue-8448-blog-properties-reseed.png).
- [PSSiteSectionRestService.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261218/projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionRestService.java#L233-L240): Null request guard and `IllegalArgumentException` → HTTP 400 mapping match the existing `WebApplicationException(..., 400)` pattern in `changeLandingTemplate`.
- [PSSiteSectionRestServiceBlogTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261218/projects/sitemanage/src/test/java/com/percussion/sitemanage/service/impl/PSSiteSectionRestServiceBlogTest.java#L83-L101) and [PSSiteSectionServiceBlogTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261218/projects/sitemanage/src/test/java/com/percussion/sitemanage/service/impl/PSSiteSectionServiceBlogTest.java#L299-L303): Unit tests cover the null-body short-circuit, `IllegalArgumentException` 400 mapping, and service-layer null rejection without side effects.
