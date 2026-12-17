# Erlang review — issue #8349 (parent #1690)

Developer Pipelines: lifecycle hooks / Java exits, named parameters, conditional execution & error policy (HOK-01..HOK-06, CND-03, FN-02).

## Pre-push local code review

## Summary

Machine analysis found **5** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 41 analyzed
- In-diff: 0 finding(s); preexisting: 5
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:2857 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `onSaveWebhookHooks` cognitive=16 (max 15), cyclomatic=16 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:804 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `testInvoke` cognitive=16 (max 15), cyclomatic=17 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/model/PipelineResourceIr.java:163 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `presentStageInventory` cognitive=25 (max 15), cyclomatic=26 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (2)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:930` -- *Justification*: : adjudicated intentional (issue #7495, (via in_source_mkd)
- `paths.hardcoded_sep` on `rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java:1961` -- *Justification*: : adjudicated intentional (issue #6759, (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon)

**Verdict: no actionable regressions** (0 `[BLOCK]` findings).

Checked the 43-file diff (`origin/main...HEAD`) across `system/services`, `rest`, `projects/sitemanage`, `WebUI`, `modules/perc-i18n`, `modules/perc-qa-automation`, and `product-docs` against repo `AGENTS.md`:
- **Change-class completeness**: all required companions are present — IR/runtime/validator/classic importer, REST DTOs & resource, `PipelinesAdaptor` + `TestPipelinesAdaptor` Spring stub, WebUI editor + API + i18n (`DeveloperUi.tmx` + `PSDeveloperPipelineHooksKeysTmxTest`), Playwright spec, and `product-docs/8.2/` updates.
- **Security & fail-closed behavior**: `PSPipelineDefaultHookInvoker` loads classes with `initialize=false` and verifies `IPSPipelineLifecycleExit.class.isAssignableFrom` before instantiation; `PSPipelineHooksValidator` rejects blank/unsafe refs, malformed conditions, duplicate params, and uncoercible/null `NUMBER`/`BOOLEAN` literals; `PipelinesAdaptor.testInvoke` enforces `confirm=true` when lifecycle hooks are configured; live request/meta maps are re-read between hooks.
- **Headers & rules**: all newly added source/test files carry `Copyright (c) 2026 Intersoft Data Labs, Inc.`; no agent rule files were modified.

### Minor observations
- `[NON-BLOCKING]` [PipelineDetailPanel.tsx:1974](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-8349/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L1974) vs [PipelineDetailPanel.tsx:2933](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-8349/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L2933): `getHooks` passes `detail.name || idOrName` while `putHooks` passes `idOrName` (matching `putWebhookHooks`; both resolve through `PipelinesAdaptor.resolveApplicationName`).
- `[NON-BLOCKING]` [developer-pipelines-lifecycle-hooks.spec.js:353-355](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-8349/modules/perc-qa-automation/frontend/tests/developer-pipelines-lifecycle-hooks.spec.js#L353-L355): screenshot path `"test-results/live-proof-8349-lifecycle-hooks.png"` works in Node/Playwright across OSes, though `path.join("test-results", ...)` is slightly cleaner for cross-platform path consistency.

> Co-Authored by OpenCode 2.5.1 using deepseek-v4.1-flash with agent night-issue-prs.
