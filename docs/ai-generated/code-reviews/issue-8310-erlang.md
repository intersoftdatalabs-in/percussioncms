## Summary

Machine analysis found **2** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 41 analyzed
- In-diff: 0 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSitePublishStatusService.java:365 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 365)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: system/business/src/com/percussion/rx/publisher/impl/PSRxPublisherService.java:875 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 875)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon)

**Review verdict: no actionable regressions.**

Reviewed `git diff origin/main...HEAD` (44 files, commit `46c8a1a380`) against repo `AGENTS.md` gates (correctness, data/schema safety, cross-platform portability, behavioral tests, Apache 2.0 / 2026 copyright headers, and `product-docs/` coverage):

- **Backend failure persistence & job lifecycle**:
  - [PSPublisherService.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261216/system/services/src/com/percussion/services/publisher/impl/PSPublisherService.java#L3305-L3367) and [PSEditionTaskLog.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261216/system/services/src/com/percussion/services/publisher/data/PSEditionTaskLog.java#L150-L154) store job-level failure reasons in `PSX_EDITION_TASK_LOG` (`TASK_ID = 0L`, no FK constraint, `MESSAGE` is `CLOB`), ordered by `referenceId asc` and cleaned up by existing job log purges.
  - [PSPublishingJob.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261216/system/business/src/com/percussion/rx/publisher/impl/PSPublishingJob.java#L787-L995) and [PSPublishingJobFailureSupport.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261216/system/business/src/com/percussion/rx/publisher/impl/PSPublishingJobFailureSupport.java#L43-L81) ensure failed/cancelled jobs always reach a terminal state, preserve the root cause when JMS cancel delivery fails, and finish bookkeeping in `finally`.
  - [PSRxPublisherService.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261216/system/business/src/com/percussion/rx/publisher/impl/PSRxPublisherService.java#L275-L388) prevents dead-thread jobs from blocking new starts and reaps stale jobs after `JOB_THREAD_START_GRACE_MS`.
- **SiteManage REST & status mapping**:
  - [PSSitePublishStatusService.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261216/projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSitePublishStatusService.java#L503-L799) and [PSSitePublishJobDetailFields.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261216/projects/sitemanage/src/main/java/com/percussion/sitemanage/data/PSSitePublishJobDetailFields.java#L33-L100) surface interrupted `STARTED` rows, persisted failure reasons, and fallback messages cleanly.
  - [PSSitePublishServiceWebAdapter.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261216/projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSitePublishServiceWebAdapter.java#L113-L125) and [PSPublishingRuntimeSupport.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261216/projects/sitemanage/src/main/java/com/percussion/publishingdesign/impl/PSPublishingRuntimeSupport.java#L186-L194) map already-running edition conflicts to HTTP 409 with human-readable messages (handled by `PSRuntimeExceptionMapper`).
- **WebUI, QA & Docs**:
  - [publishActions.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261216/WebUI/src/main/ts/publishing/publishActions.ts#L102-L219), [LogsSection.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261216/WebUI/src/main/ts/publishing/sections/LogsSection.tsx#L88-L218), [StatusSection.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261216/WebUI/src/main/ts/publishing/sections/StatusSection.tsx#L331-L346), and [PublishingShell.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261216/WebUI/src/main/ts/publishing/PublishingShell.tsx#L206-L285) remove raw JSON error fallback, auto-load Logs without double-fetching on deep links, and surface failure reasons across Status, Logs, and history views.
  - Behavioral unit tests (JUnit 5 + Vitest), Playwright surface test ([statusFailedTrace.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261216/modules/perc-qa-automation/frontend/tests/publishing/statusFailedTrace.spec.js)), 2026 Intersoft Apache 2.0 headers on all new files, and [publishing.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261216/product-docs/8.2/admin/publishing.md#L34-L39) product docs are all present and consistent.
