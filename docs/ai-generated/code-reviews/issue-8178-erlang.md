## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 22 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/WorkflowGraphProjector.java:157 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `collect` cognitive=39 (max 20), cyclomatic=17 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon)

**Verdict:** No `[BLOCK]` findings (`no actionable regressions`). All required change-class companions are present (`rest` DTOs/resource/interface/Spring test stub/unit tests, `sitemanage` projector/locator/writers/adaptor/unit tests, `WebUI` types/API/UI/messages/Vitest tests, Playwright spec, `product-docs/8.2/admin/developer-workflows.md`, and 2026 Intersoft Apache headers on all new files).

### Findings

- `[NON-BLOCKING]` [WorkflowsAdaptor.java:544-558](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/projects/sitemanage/src/main/java/com/percussion/apibridge/WorkflowsAdaptor.java#L544-L558) — `listWorkflowActions()` preserves raw iterator order from `IPSExtensionService.getExtensionNames(...)` in a `LinkedHashSet`, which can vary across runs. Sorting (e.g., `TreeSet` or `String.CASE_INSENSITIVE_ORDER`) would keep `WorkflowGraph.transitionActions` and the UI picker deterministic.
- `[NON-BLOCKING]` [WorkflowsResource.java:1230-1255](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/rest/src/main/java/com/percussion/rest/workflows/WorkflowsResource.java#L1230-L1255) — `@Operation` descriptions were updated for `createWorkflowTransition` and `updateWorkflowTransition` to document optional `transitionAction`, but `createAbsoluteAgingTransition` (`POST /{idOrName}/aging-transitions`) was not updated to mention `transitionAction` or `400` for an unknown action.
- `[NON-BLOCKING]` [developer-workflow-transition-action.spec.js:147-152](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/modules/perc-qa-automation/frontend/tests/developer-workflow-transition-action.spec.js#L147-L152) (and [lines 226-228](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/modules/perc-qa-automation/frontend/tests/developer-workflow-transition-action.spec.js#L226-L228)) — `const actions = graphPayload(before).transitionActions || []` assumes an array; normalizing a single-element string (`Array.isArray(raw) ? raw : raw ? [raw] : []`) would match the defensive CXF wire handling in `workflowsApi.ts` if an environment ever registers only one `IPSWorkflowAction`.
