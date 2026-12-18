# Pre-push local code review — issue #8443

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

Reviewed `git diff origin/main...HEAD` (commit `0a6bb35f3c`) against repo `AGENTS.md`: **no actionable regressions**.

### Summary of checks
- **Production changes** ([sectionMutations.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-c-stonemonkey-20261218T034037Z/WebUI/src/main/ts/api/architecture/sectionMutations.ts), [folderAcl.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-c-stonemonkey-20261218T034037Z/WebUI/src/main/ts/architecture/folderAcl.ts), [ArchitectureShell.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-c-stonemonkey-20261218T034037Z/WebUI/src/main/ts/architecture/ArchitectureShell.tsx)):
  - `canRenameNavNode`, `canConvertSectionToFolder`, and `canEditFolderAcl` consistently delegate blog detection to `isBlogNode(node, blogIds)` with optional `blogIds` for backward compatibility.
  - All `ArchitectureShell` call sites (render-time button flags and `openFolderAcl` / `onConvertToFolder` handlers, including `useCallback` dependency arrays) thread `blogIds`.
  - `blogPropsLoadGen` is hoisted above the `[selectedSite]` effect, which closes `createBlogOpen` and `blogPropertiesOpen`, increments `blogPropsLoadGen.current`, and clears `blogPropertiesLoading` / `blogPropertiesLoadError` / `blogPropertiesInitial`.
- **Tests** ([sectionMutations.test.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-c-stonemonkey-20261218T034037Z/WebUI/src/test/ts/api/architecture/sectionMutations.test.ts), [folderAcl.test.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-c-stonemonkey-20261218T034037Z/WebUI/src/test/ts/architecture/folderAcl.test.ts), [ArchitectureShell.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-c-stonemonkey-20261218T034037Z/WebUI/src/test/ts/architecture/ArchitectureShell.test.tsx), [architecture-blog-section-authoring.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-c-stonemonkey-20261218T034037Z/modules/perc-qa-automation/frontend/tests/architecture-blog-section-authoring.spec.js)):
  - Unit tests cover legacy-blog gating (matching `blogIds`, non-matching `blogIds`, omitted `blogIds`) and `ArchitectureShell` UI gating plus dialog resets on site switch; Playwright spec extends live coverage to match.
- **Gates**: No new source files (copyright N/A), no OS path portability issues, and bug-fix parity with existing blog behavior (product-docs N/A).

### Findings
- `[NON-BLOCKING]` [ArchitectureShell.test.tsx:2167-2231](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-c-stonemonkey-20261218T034037Z/WebUI/src/test/ts/architecture/ArchitectureShell.test.tsx#L2167-L2231): In the `"closes the Blog properties dialog when the site changes (#8443)"` test, `loadSiteBlogs` resolves before Properties is clicked, so `openProperties` takes the cached `selectedBlog` fast path rather than exercising an in-flight `loadSiteBlogs` request being invalidated by `blogPropsLoadGen.current += 1` across the site change. The generation-counter logic itself mirrors the existing `blogPostsLoadGen` and `closeBlogProperties` guards and is sound, so this is optional coverage hardening only.
