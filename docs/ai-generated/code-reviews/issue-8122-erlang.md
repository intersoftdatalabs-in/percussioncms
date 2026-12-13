# Erlang review — issue #8122 (Developer Workflows: notification definitions & transition assignment)

Base: `origin/main` · Head: `cceced4b68` · 27 files

## Static gate — mkd-code-review (machine-only, advisory)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 26 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## LLM review (agy / gemini-pro-orchestrator-neon)

**no actionable regressions**

Reviewed `git diff origin/main...HEAD` (27 files across `rest/`, `projects/sitemanage/`, `WebUI/`, `modules/perc-qa-automation/`, and `product-docs/`) against [AGENTS.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/AGENTS.md):

- **REST & Sitemanage contracts**: All 7 endpoints in [WorkflowsResource.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/rest/src/main/java/com/percussion/rest/workflows/WorkflowsResource.java) have distinct `@Path`/method bindings, enforce admin/session checks and packaged/default `403` guards in [WorkflowsAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/main/java/com/percussion/apibridge/WorkflowsAdaptor.java), match `cmsTableDef.xml` column limits (`SUBJECT` 998, `DESCRIPTION` 255, `ADDITIONALRECIPIENTLIST`/`CCLIST` 1024), detach deleted definitions from both regular and aging transitions, and cleanly share [WorkflowTransitionLocator.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/main/java/com/percussion/apibridge/WorkflowTransitionLocator.java) with [WorkflowTransitionCommentFlag.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/main/java/com/percussion/apibridge/WorkflowTransitionCommentFlag.java).
- **WebUI & tests**: [WorkflowNotificationsSection.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/developer/WorkflowNotificationsSection.tsx) fails closed until the workflow graph resolves, resets state on workflow/transition change, clears stale attachments on failed reads, and closes the delete modal on error. Unit tests ([WorkflowsAdaptorNotificationTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/test/java/com/percussion/apibridge/WorkflowsAdaptorNotificationTest.java), [WorkflowsResourceNotificationTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/rest/src/test/java/com/percussion/rest/workflows/WorkflowsResourceNotificationTest.java), [WorkflowNotificationDefSerialDeserialTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/rest/src/test/java/com/percussion/rest/workflows/WorkflowNotificationDefSerialDeserialTest.java), [workflowNotificationsApi.test.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/test/ts/api/workflowNotificationsApi.test.ts), [WorkflowNotificationsSection.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/test/ts/developer/WorkflowNotificationsSection.test.tsx)), Spring test stub ([TestWorkflowsAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/rest/src/test/java/com/percussion/rest/test/apibridge/TestWorkflowsAdaptor.java)), Playwright H2 spec ([developer-workflow-notifications.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/modules/perc-qa-automation/frontend/tests/developer-workflow-notifications.spec.js)), product docs ([developer-workflows.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/product-docs/8.2/admin/developer-workflows.md)), and `2026 Intersoft Data Labs, Inc.` Apache 2.0 headers on all new source/test files are in place.

### Findings

- `[NON-BLOCKING]` [WorkflowNotificationsSection.tsx:588-592](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/developer/WorkflowNotificationsSection.tsx#L588-L592): Switching the transition `<select>` clears `notice`, `attachError`, and `attachments`, but leaves the attach-form draft fields (`attachDefId`, `attachType`, `attachTo`, `attachCc`) populated if the user previously clicked **Update** on a row from another transition. Minor UX nit only; no write occurs unless the user explicitly clicks **Attach**.
