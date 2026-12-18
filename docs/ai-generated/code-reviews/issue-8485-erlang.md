# Erlang review — issue #8485 (filter builder SEL-01..06 + BDT-06)

## Summary

Machine analysis found **5** finding(s) (3 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 13 analyzed
- In-diff: 0 finding(s); preexisting: 5
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: WebUI/src/main/ts/developer/pipelineFilterGroup.ts:146 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `clientNodeError` cognitive=47 (max 15), cyclomatic=41 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: bug

- File: system/services/src/com/percussion/services/pipeline/PSPipelineFilterGroup.java:64 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `validateNode` cognitive=49 (max 15), cyclomatic=55 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (3)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:1536` -- *Justification*: : adjudicated intentional (issue #7495, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/test/java/com/percussion/apibridge/PipelinesAdaptorTest.java:4751` -- *Justification*: : adjudicated intentional (issue #8484) — JSON (via in_source_mkd)
- `paths.hardcoded_sep` on `system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:2758` -- *Justification*: : adjudicated FP (issue #7521, cf. #6759/#6730) — (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon)

Round 1 returned one `[BLOCK]` (unary-operator switch trapping stale hidden
right-operand state); fixed at all three layers (Panel reset, client validator,
server validator) with behavioral tests, then re-reviewed:

Reviewed `git diff origin/main...HEAD` (2 commits, 13 files) per `AGENTS.md`: **no actionable regressions** (no `[BLOCK]` findings).

### Summary of verified areas
- **Server validation & SQL planning**: [PSPipelineFilterGroup.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-221041/system/services/src/com/percussion/services/pipeline/PSPipelineFilterGroup.java#L42-L169) enforces `SUPPORTED_OPERATORS` at save time in alignment with the SQL planner and in-memory evaluator, and skips right-operand checks for unary operators; [PSPipelineSqlPlanner.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-221041/system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java#L75-L76) and [planNativeSelect](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-221041/system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java#L1502-L1602) reject `PSXPARAM`/`${`/`?` outside string literals, preserve `::cast` syntax, and avoid binding `:param` inside single-quoted literals; [PipelinesAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-221041/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L1980-L1990) revalidates unique-index key coverage before `ir.save(doc)` on SQL tank switches.
- **WebUI, QA, & Docs**: [PipelineDetailPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-221041/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L298-L315) resets stale right-operand state on unary operator switch and supports dynamic add/remove root and nested predicates while preserving extra API-authored groups in [pipelineFilterGroup.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-221041/WebUI/src/main/ts/developer/pipelineFilterGroup.ts#L262-L297). Unit tests, Playwright companion ([developer-pipelines-filter-builder-sel.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-221041/modules/perc-qa-automation/frontend/tests/developer-pipelines-filter-builder-sel.spec.js), with 2026 Intersoft Apache 2.0 header), and [developer-pipelines.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-221041/product-docs/8.2/admin/developer-pipelines.md) are all present and consistent.

### Findings
- **[NON-BLOCKING]** [WebUI/src/main/ts/developer/pipelineFilterGroup.ts:200](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-221041/WebUI/src/main/ts/developer/pipelineFilterGroup.ts#L200): `!unary &&` is now redundant because `if (unary) { return null; }` already returns at line 172. Purely dead condition / style nit.

Notes: the static gate ran `--machine-only` (no local Ollama, per operator
direction); its skipped LLM stage does not block because in-diff machine
findings are 0. The two `complexity.cognitive` rows in the static report are
preexisting (`clientNodeError`, `validateNode`) and tracked by the existing
parent-#1690 complexity residuals; they do not block this slice.
