## Summary

Machine analysis found **2** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 19 analyzed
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

Reviewed `git diff origin/main...HEAD` (commit `0397d9eef4`, 19 files) against repo `AGENTS.md` (including change-class completeness, product-docs gate, Apache/copyright headers, cross-platform path portability, and behavioral test coverage).

**Verdict:** `no actionable regressions`

### Findings

- `[NON-BLOCKING]` [PipelinesAdaptor.java:1559-1579](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261216/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L1559-L1579): `requireValidSchemaSource` allows `file://` URIs with a non-empty authority/host (e.g., `file://host/share/content.dtd`). Because `PageTankStageIr.schemaSource` is stored as metadata and not dereferenced at runtime, this is not an active SSRF/UNC risk today, but rejecting `uri.getHost() != null && !uri.getHost().isBlank()` for `file` URLs would harden it if a future consumer resolves schema sources.
- `[NON-BLOCKING]` [PipelineDetailPanel.tsx:2614-2625](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261216/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L2614-L2625) and [PipelineDetailPanel.tsx:2674-2685](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261216/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L2674-L2685): When clicking **Save selector** or **Save Page Data Tank** with no effective field changes (`Object.keys(body).length === 0`), `setSelectorNotice(null)` / `setPageTankNotice(null)` clears any prior saved notice and returns `true` without feedback. Minor UX nit only; partial-update behavior is correct.
