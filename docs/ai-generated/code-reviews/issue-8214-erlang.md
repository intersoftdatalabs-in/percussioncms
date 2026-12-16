## Summary

Machine analysis found **2** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 20 analyzed
- In-diff: 1 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:2658 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `onSavePageTank` cognitive=21 (max 20), cyclomatic=21 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:3644 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `handleToolbarSave` cognitive=32 (max 20), cyclomatic=35 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon)

**Verdict:** `no actionable regressions`

No `[BLOCK]` findings. Change-class companions (REST DTOs, `IPipelinesAdaptor`, `PipelinesResource`, `TestPipelinesAdaptor`, `PipelinesAdaptor`, shared `PSPipelineSqlPlanner.validateNativeSelectStatement`, WebUI API/panel/messages, unit + wire + Playwright tests, `product-docs/8.2`, and 2026 Intersoft Apache 2.0 headers) are complete and consistent.

### Findings

- `[NON-BLOCKING]` [PipelinesAdaptor.java:1559-1579](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261216/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L1559-L1579): `requireValidSchemaSource` accepts `file://` URIs with a non-empty host/authority (e.g., `file://host/share/content.dtd`). `PageTankStageIr.schemaSource` is stored as metadata and not dereferenced at runtime today, so there is no active SSRF/UNC defect, but rejecting a non-blank `uri.getHost()` for `file` URIs would harden it against future consumers.
- `[NON-BLOCKING]` [PipelineDetailPanel.tsx:2614-2625](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261216/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L2614-L2625) and [PipelineDetailPanel.tsx:2674-2685](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261216/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L2674-L2685): Clicking **Save selector** or **Save Page Data Tank** with no effective field changes (`Object.keys(body).length === 0`) clears any prior saved notice and returns `true` without user feedback. Pure UX nit; partial-update behavior is sound.
- `[NON-BLOCKING]` [issue-8214-erlang.md:47](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261216/docs/ai-generated/code-reviews/issue-8214-erlang.md#L47): The recorded Erlang report references an earlier commit (`0397d9eef4`, 19 files) prior to commit `94350bc4a9` on [developer-pipelines-selector-page-tank.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261216/modules/perc-qa-automation/frontend/tests/developer-pipelines-selector-page-tank.spec.js). Process/doc freshness nit only.
