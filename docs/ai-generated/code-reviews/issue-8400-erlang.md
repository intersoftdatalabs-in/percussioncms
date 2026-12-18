# Erlang review — issue #8400

## Pre-push local code review (mkd-code-review, machine-only)

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 19 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/publishingdesign/impl/PSPublishingDesignRestService.java:2491 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `applyContentListFields` cognitive=57 (max 15), cyclomatic=49 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon)

Round 1 reported one in-diff [BLOCK] (create-time expander length bypass in
`PSPublishingDesignRestService.applyContentListFields`), fixed in commit
`49867a06c0` with create-time 400 unit tests. Round 2:

No `[BLOCK]` findings — **no actionable regressions**.

### `[NON-BLOCKING]`

- [ContentListEditor.tsx:491-495](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261218T034037Z/WebUI/src/main/ts/publishing/design/ContentListEditor.tsx#L491-L495) and [ContentListEditor.tsx:526-532](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261218T034037Z/WebUI/src/main/ts/publishing/design/ContentListEditor.tsx#L526-L532): When a stored `processingType` or `editionType` is outside the standard options (e.g., a deprecated `PSEditionType` like `MANUAL`), the fallback branch renders the standard options (`Normal`/`Incremental`, `Publish`/`Unpublish Then Publish`) as raw `{value}` strings instead of via `message(...)`.
- [designApi.ts:289-294](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261218T034037Z/WebUI/src/main/ts/api/publishing/designApi.ts#L289-L294): `namesForInterface` checks `matched.length > 0` before filtering out blank `extensionName` values; if every matched extension had a blank/missing name, it would return `[]` instead of falling back to `names`.

Round-2 [NON-BLOCKING] leftovers (recorded, not blocking): fallback
processing/edition-type options render standard labels raw for rare stored
legacy values; `namesForInterface` matched-check precedes blank-name
filtering (theoretical edge). Preexisting `complexity.cognitive` on
`applyContentListFields` filed as a residual under parent #1690.
