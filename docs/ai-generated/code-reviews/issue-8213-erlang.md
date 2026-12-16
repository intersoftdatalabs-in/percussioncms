# Pre-push local code review — issue #8213 (SQL Backend Tank authoring + runtime datasourceId routing)

Static gate: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (0 blocking, 0 in-diff; approve).
LLM gate: `agy --mode plan --model gemini-pro-orchestrator-neon` (final run: no actionable regressions, 0 [BLOCK]).
Sanitized with `scripts/sanitize-erlang-review.py` before commit (raw CLI stdout never committed).

## Static review (sanitized)

## Summary

Machine analysis found **2** finding(s) (1 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 28 analyzed
- In-diff: 0 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:3440 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `handleToolbarSave` cognitive=28 (max 20), cyclomatic=31 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (1)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `scripts/opencode-night-issue-prs.py:109` -- *Justification*: : adjudicated FP (issue #6924, precedent #6779/#6781) — Windows-only Task Scheduler doc example, never an OS path join. (via in_source_mkd)

</details>


## LLM review (agy / gemini-pro-orchestrator-neon, sanitized)

Note: `git diff origin/main...HEAD` is currently empty because all changes on `fix/issue-8213-sql-backend-tables-joins` are uncommitted in the working tree (15 modified tracked files + 5 untracked files). The review below covers the full working-tree diff and untracked files per [AGENTS.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/AGENTS.md).

**Result: no actionable regressions** (0 `[BLOCK]` findings; 1 minor `[NON-BLOCKING]` UI nit).

### Findings

- `[NON-BLOCKING]` [PipelineDetailPanel.tsx:1460-1511](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L1460-L1511) — The `useEffect([ir, resourceName])` sync clears `sqlError` and `sqlNotice` in the `!match` branch (when switching to an unknown/new resource), but not when switching between two existing resources present in `ir`, so a prior save notice/error from resource A can remain visible after selecting resource B until the next save.

### Checked Gates (all clean)
- **Correctness & security**: Admin-gated (`requireAdmin()`), fail-closed identifier validation via `PSPipelineSqlPlanner.isSafePipelineIdent`, single- vs multi-table join rules, self-join rejection, undirected join-graph connectivity check, 409 guard against clobbering HTTP tanks, allow-listed `datasourceId` validation, and fail-closed runtime datasource routing in [PSPipelineRuntimeService.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java).
- **Wire / CXF parity**: `WRAP_ROOT` serialization and `jacksonSingularAsList` normalization handled in [pipelinesApi.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/api/developer/pipelinesApi.ts) and [PipelineDetailPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx).
- **Change-class completeness**: REST DTOs, `IPipelinesAdaptor`, `PipelinesResource`, `TestPipelinesAdaptor`, `PipelinesAdaptor`, runtime routing, WebUI + messages, behavioral unit/component tests, Playwright spec ([developer-pipelines-sql-backend.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/modules/perc-qa-automation/frontend/tests/developer-pipelines-sql-backend.spec.js)), and product docs ([developer-pipelines.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/product-docs/8.2/admin/developer-pipelines.md)) are all present.
- **Portability & licensing**: No OS-specific file/path issues; all 5 new files carry the `Copyright (c) 2026 Intersoft Data Labs, Inc.` Apache 2.0 header; no agent rule files modified.

