# Pre-push local code review — issue #8461

## Erlang (mkd-code-review, machine-only)

## Summary

Machine analysis found **3** finding(s) (3 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 6 analyzed
- In-diff: 0 finding(s); preexisting: 3
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (3)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:1537` -- *Justification*: : adjudicated intentional (issue #7495, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/test/java/com/percussion/apibridge/PipelinesAdaptorTest.java:4751` -- *Justification*: : adjudicated intentional (issue #8484) — JSON (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/test/java/com/percussion/apibridge/PipelinesAdaptorTest.java:4827` -- *Justification*: : adjudicated intentional (issue #8529, (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon)

**no actionable regressions**

Reviewed `git diff origin/main...HEAD` (commit `5835309ae4`, 6 files) against repo `AGENTS.md`:

- [pipelineCatalog.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3/WebUI/src/main/ts/developer/pipelineCatalog.ts#L265-L473) & [PipelineDetailPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L1762-L1766): Exposing `reloadSeq` from `usePipelineCatalog` and wiring it into `useDatasourceTables` cleanly keeps the create-from-table picker in lockstep with catalog reloads, with no broken `PipelineCatalogState` callers.
- [PipelineDetailPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L1953-L1954), [L3835](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L3835), [L5325-L5336](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L5325-L5336): Resetting `mapperGuessInflight` and `fromTableInflight` on `idOrName` change, resolving `detail.name || idOrName` in `onGuessMapper`, and surfacing `fromTableTables.error` with `DEV_MSG.PIPE_CATALOG_ERROR` all match existing panel patterns.
- [PipelinesAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L7525-L7534): The `only != null` guard in `resolveKeyTable` fails closed with HTTP 400 for both qualified and unqualified key columns without NPE, matching the multi-table branch.
- [PipelineDetailPanel.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3/WebUI/src/test/ts/developer/PipelineDetailPanel.test.tsx#L5181-L5386), [developer-pipelines-catalog-pickers.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3/modules/perc-qa-automation/frontend/tests/developer-pipelines-catalog-pickers.spec.js#L294-L498), and [PipelinesAdaptorTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3/projects/sitemanage/src/test/java/com/percussion/apibridge/PipelinesAdaptorTest.java#L10461-L10496): Behavioral unit and Playwright tests cover each change, with proper listener/route cleanup in `finally` blocks.

**Non-blocking notes:**
- `[NON-BLOCKING]` [PipelineDetailPanel.tsx:1953-1954](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L1953-L1954): Preexisting pattern across the panel's async handlers — if an in-flight `onGuessMapper` / `onCreateFromTable` promise from the previous `idOrName` settles after switching apps, it only checks `mountedRef.current` rather than an app-selection generation token, so a late response could still update state on the newly selected app. Consistent with all sibling handlers in this file; out of scope for this diff.
