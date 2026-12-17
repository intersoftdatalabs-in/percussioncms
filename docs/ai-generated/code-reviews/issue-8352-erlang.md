# Pre-push local code review — issue #8352

Base: `origin/main`. Final head reviewed: `4ab7e13024` (4 commits on `fix/issue-8352-catalog-pickers-db-introspection-guess`).

## Static Erlang review (`mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`)

LLM stage skipped (`--machine-only`): in-diff findings 0, blocking bugs 0, recommendation approve.

## Summary

Machine analysis found **3** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 20 analyzed
- In-diff: 0 finding(s); preexisting: 3
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:3394 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `onSaveMapper` cognitive=21 (max 15), cyclomatic=22 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (2)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:1363` -- *Justification*: : adjudicated intentional (issue #7495, (via in_source_mkd)
- `paths.hardcoded_sep` on `rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java:2045` -- *Justification*: : adjudicated intentional (issue #6759, (via in_source_mkd)

</details>

### Independent LLM review (agy / gemini-pro-orchestrator-neon)

No actionable regressions (**0 `[BLOCK]` findings**). All repo `AGENTS.md` gates are satisfied across the diff: REST contract + Spring test stub (`TestPipelinesAdaptor`), live H2 JDBC metadata tests (`PipelinesAdaptorTest`), Vitest unit/component tests, TMX key registration + test (`DeveloperUi.tmx` / `PSDeveloperPipelineCatalogKeysTmxTest`), Playwright E2E spec, `product-docs/8.2/admin/developer-pipelines.md`, portable path handling, and 2026 Intersoft Data Labs copyright headers on all new files.

Minor `[NON-BLOCKING]` notes:

- **[NON-BLOCKING]** [PipelinesAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-185537-b/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L5458-L5470): In `resolveKeyTable`, the single-table branch (`tables.size() == 1`) accesses `only.getTable()` without checking `only == null`, whereas the multi-table loop immediately below guards `if (ref == null) continue;`. Unreachable via normal tank persistence, but adding a null guard makes both branches consistent.
- **[NON-BLOCKING]** [PipelineDetailPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-185537-b/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L1698-L1712): The `[idOrName]` reset effect resets the other `*Inflight.current` refs (and resets `setMapperGuessBusy(false)` / `setFromTableBusy(false)`), but omits `mapperGuessInflight.current = false` and `fromTableInflight.current = false`. Each handler's `finally` block still clears its ref once settled, so this is only a brief edge case if switching apps mid-request.
- **[NON-BLOCKING]** [PipelineDetailPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-185537-b/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L3474): `onGuessMapper` passes `idOrName` while `onCreateFromTable` passes `detail.name || idOrName`. Both resolve on the server via `resolveApplicationName`, so this is purely a consistency nit.

Earlier agy rounds on pre-fix commits raised two [BLOCK] items (create-from-table IR refresh must not suppress editor sync; JDBC metadata extraction needed behavioral tests). Both were fixed in commit `4ab7e13024` and the re-review above reports no actionable regressions. Non-blocking notes are recorded here, not blocking.
