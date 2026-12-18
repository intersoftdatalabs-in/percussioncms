# Pre-push local code review — issue #8401

## Pre-push local code review

`mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`
(sanitized with `scripts/sanitize-erlang-review.py`). LLM stage skipped by
`--machine-only` per operator direction (no local Ollama); the independent
agy review below ran after the static gate. Gate: **0 blocking bugs in-diff**
(1 in-diff `complexity.cognitive` suggestion on the touched
`createStepInWorkflow`, 4 preexisting complexity findings — recorded as a
residual; see PR body).

## Summary

Machine analysis found **5** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 22 analyzed
- In-diff: 1 finding(s); preexisting: 4
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/workflow/service/impl/PSSteppedWorkflowService.java:1303 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `toPSUiWorkflow` cognitive=49 (max 15), cyclomatic=16 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/WorkflowGraphProjector.java:47 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `project` cognitive=28 (max 15), cyclomatic=16 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/workflow/service/impl/PSSteppedWorkflowService.java:616 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `createStepInWorkflow` cognitive=17 (max 15), cyclomatic=11 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 4 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/workflow/service/impl/PSSteppedWorkflowService.java:701 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `updateStep` cognitive=22 (max 15), cyclomatic=19 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 5 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/workflow/service/impl/PSSteppedWorkflowService.java:1410 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `getApprovedState` cognitive=23 (max 15), cyclomatic=9 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.


### LLM review (agy / gemini-pro-orchestrator-neon)

Round 1 reported three `[BLOCK]` findings, all fixed before this PR:
Playwright reload re-opens the workflow from the catalog; new
`PSSteppedWorkflowService` step-field helpers gained direct behavioral unit
tests; product-docs step-PUT contract corrected (rename + role replacement).

Here is the review of `git diff origin/main...HEAD` (commit `093e5fdd03`, `#8401`) per `AGENTS.md`:

### `[BLOCK]` Findings

1. **`[BLOCK]` Playwright reload assertion will deterministically fail/timeout** — [developer-workflow-step-eligibility.spec.js:126-129](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261218/modules/perc-qa-automation/frontend/tests/developer-workflow-step-eligibility.spec.js#L126-L129)
   - After creating `wfName` and saving the step, the spec calls `await page.reload({ waitUntil: "networkidle" })` and immediately expects `[data-testid="developer-wf-detail"]` to be visible.
   - `WorkflowsPanel` ([WorkflowsPanel.tsx:79-98](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261218/WebUI/src/main/ts/developer/WorkflowsPanel.tsx#L79-L98)) keeps `selected` only in local React `useState` and does not write the workflow name into the URL. Reloading `spa.jsp?entry=developer&section=workflows` resets `selected` to `null` and lands back on the workflow catalog list, so the `developer-wf-detail` assertion will time out.
   - **Fix:** After `page.reload(...)`, re-open `wfName` from the workflow catalog table before clicking `developer-wf-tab-steps`.

2. **`[BLOCK]` Missing behavioral unit tests for new logic in `PSSteppedWorkflowService`** — [PSSteppedWorkflowService.java:615-630](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261218/projects/sitemanage/src/main/java/com/percussion/workflow/service/impl/PSSteppedWorkflowService.java#L615-L630), [PSSteppedWorkflowService.java:732-744](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261218/projects/sitemanage/src/main/java/com/percussion/workflow/service/impl/PSSteppedWorkflowService.java#L732-L744), [PSSteppedWorkflowService.java:1304-1306](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261218/projects/sitemanage/src/main/java/com/percussion/workflow/service/impl/PSSteppedWorkflowService.java#L1304-L1306), [PSSteppedWorkflowService.java:1399-1401](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261218/projects/sitemanage/src/main/java/com/percussion/workflow/service/impl/PSSteppedWorkflowService.java#L1399-L1401)
   - `WorkflowsAdaptorStepWriteTest` mocks `IPSSteppedWorkflowService`, so none of the new branches in `PSSteppedWorkflowService` are covered by unit tests:
     - `createStepInWorkflow`: explicit vs blank/null `description` fallback to step name, explicit vs null `contentValidValue`, explicit vs null `sortOrder`.
     - `updateStep`: non-null updates (including `""` clearing `description`) vs `null` preserving existing stored `PSState` fields.
     - `toPSUiWorkflow` / `getApprovedState`: projecting `description`, `contentValidValue`, and `sortOrder` from `PSState` onto `PSUiWorkflowStep`.
   - Per `AGENTS.md`, missing behavioral unit tests for new/changed non-trivial logic is a hard gate.

3. **`[BLOCK]` Product documentation states a false/data-loss-risk API contract** — [developer-workflows.md:129-130](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261218/product-docs/8.2/admin/developer-workflows.md#L129-L130)
   - Lines 129–130 state: *"These writes do not rename the step, replace roles, or move transitions."*
   - That contradicts the actual behavior of `PUT /services/workflows/{idOrName}/steps/{stepName}` ([WorkflowsResource.java:568-573](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261218/rest/src/main/java/com/percussion/rest/workflows/WorkflowsResource.java#L568-L573), [WorkflowsAdaptor.java:1817-1829](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261218/projects/sitemanage/src/main/java/com/percussion/apibridge/WorkflowsAdaptor.java#L1817-L1829), [PSSteppedWorkflowService.java:722,756-758](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261218/projects/sitemanage/src/main/java/com/percussion/workflow/service/impl/PSSteppedWorkflowService.java#L722-L758)), which **does** rename the step when `name` differs from `{stepName}` and **does** replace assigned roles (even resetting them to `Admin` when `roleNames` is omitted/empty).
   - **Fix:** Correct the doc so integrators know `PUT .../steps/{stepName}` renames when `name` changes and replaces `roleNames` (defaulting to `Admin` if omitted/empty), while keeping transitions unchanged.

---

### `[NON-BLOCKING]` Findings

1. **`[NON-BLOCKING]` Stale validation error on sort-order edit** — [WorkflowStepsTabSection.tsx:532](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261218/WebUI/src/main/ts/developer/WorkflowStepsTabSection.tsx#L532)
   - `onStepSortChange={setStepSortDraft}` does not clear `stepError` when the user fixes an invalid sort order, unlike `onStepNameChange` (lines 522–527).

2. **`[NON-BLOCKING]` Test workflow cleanup is not in `try / finally`** — [developer-workflow-step-eligibility.spec.js:156-159](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261218/modules/perc-qa-automation/frontend/tests/developer-workflow-step-eligibility.spec.js#L156-L159)
   - `request.delete(...)` runs only if the entire test passes; wrapping the test steps in `try { ... } finally { ... }` avoids leaking `Nightly Elig ...` workflows on failure.


Round 2 (after fixes): no `[BLOCK]` findings. The sort-order 32-bit overflow
non-blocking note was fixed; the spec cleanup-in-finally note is left as-is
(ephemeral QA cell, unique workflow names).

No `[BLOCK]` findings — **no actionable regressions**.

### Optional `[NON-BLOCKING]` notes

- `[NON-BLOCKING]` [workflowsApi.ts:1265](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261218/WebUI/src/main/ts/api/developer/workflowsApi.ts#L1250-L1266): `parseWorkflowStepSortOrder` checks `Number.isSafeInteger(parsed)` (up to `2^53 - 1`), whereas [WorkflowStepWrite.java:83](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261218/rest/src/main/java/com/percussion/rest/workflows/WorkflowStepWrite.java#L83) binds `sortOrder` to a 32-bit Java `Integer` (`<= 2147483647`). Bounding client-side validation to `<= 2147483647` (and adding `max="2147483647"` on the `<input>` in [WorkflowStepsTabSection.tsx:346](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261218/WebUI/src/main/ts/developer/WorkflowStepsTabSection.tsx#L343-L353)) would catch 32-bit overflow before hitting the server.
- `[NON-BLOCKING]` [developer-workflow-step-eligibility.spec.js:167](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261218/modules/perc-qa-automation/frontend/tests/developer-workflow-step-eligibility.spec.js#L167-L170): the `request.delete(...)` workflow cleanup runs at the end of the test rather than in a `try`/`finally` block, so an early assertion failure would leave the temporary `Nightly Elig …` workflow on the QA instance.

