## Summary

Machine analysis found **2** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 33 analyzed
- In-diff: 0 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: system/src/main/java/com/percussion/servlets/PSActionPanelServlet.java:66 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `service` cognitive=45 (max 20), cyclomatic=28 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: WebUI/src/main/ts/app/deepLinks/parseEntryQuery.ts:357 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `toSpaEntryUrl` cognitive=22 (max 20), cyclomatic=24 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon)

No `[BLOCK]` findings — **no actionable regressions** against `origin/main` (checked diff across all 39 files, change-class companions, REST/SPA wiring, security/no-access leakage, copyright headers, cross-platform paths, and tests).

### Non-blocking observations

- `[NON-BLOCKING]` [ActionPageHost.tsx:175](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-c2/WebUI/src/main/ts/actionPage/ActionPageHost.tsx#L175): `panelVisible` checks `contentId != null && info != null && !params.choose && info.accessible`, omitting `!params.noAccess`. If a user visits `?contentId=42&noAccess=true` while `info.accessible` is `true`, `<NoAccess>` renders at line 288, but the template and workflow effects (lines 177–217) still fire unnecessarily. Adding `&& !params.noAccess` keeps those effects gated cleanly.
- `[NON-BLOCKING]` [parseEntryQuery.ts:295-307](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-c2/WebUI/src/main/ts/app/deepLinks/parseEntryQuery.ts#L295-L307): `buildActionPageEntry` sets `title` and `returnUrl` to `""` when absent instead of `undefined` (unlike `contentId`, `folderId`, `siteId`, `choose`, `noAccess`). `toSpaEntryUrl` still omits them because `""` is falsy, so this is only a consistency nit (`title: title || undefined`).
- `[NON-BLOCKING]` [ActionPageHost.tsx:251-269](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-c2/WebUI/src/main/ts/actionPage/ActionPageHost.tsx#L251-L269): `handleTransition` invokes `transitionItem(String(contentId), trigger)` without prompting for `commentRequiredTriggers` or `assigneeRequiredTriggers`, so transitions that require a comment or ad-hoc assignees will surface the generic `ACTION_FAILED` error banner.
- `[NON-BLOCKING]` [action-page.md:47-48](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-c2/product-docs/8.2/admin/action-page.md#L47-L48): Docs state **Preview** "renders the item with the first allowed template", whereas [ActionPageHost.tsx:234](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-c2/WebUI/src/main/ts/actionPage/ActionPageHost.tsx#L234) prefers `info.defaultTemplateId` and falls back to the first allowed template.
