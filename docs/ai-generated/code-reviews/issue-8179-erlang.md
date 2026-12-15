## Summary

Machine analysis found **4** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 33 analyzed
- In-diff: 0 finding(s); preexisting: 4
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/ActionMenusPanel.tsx:41 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `ActionMenusPanel` cognitive=29 (max 20), cyclomatic=27 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/ExtensionsPanel.tsx:41 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `ExtensionsPanel` cognitive=27 (max 20), cyclomatic=22 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/ItemFiltersPanel.tsx:36 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `ItemFiltersPanel` cognitive=24 (max 20), cyclomatic=17 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 4 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/SitesPanel.tsx:34 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `SitesPanel` cognitive=24 (max 20), cyclomatic=16 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon)

Reviewed the full branch diff against `origin/main` (merge-base `6bcf255a09`, commit `e6cef17d7f` plus the 7 uncommitted working-tree edits).

### Verification
- `npx tsc --noEmit` in `WebUI/src/main/frontend`: passed (exit 0).
- `npx vitest run` on all 8 touched test files: 8 files, 164 tests passed.
- Verified all 12 peer panels consume `objectTarget` once after `items != null`, render `developer-object-target-notice` on both non-empty and empty-catalog paths (including the uncommitted fix in [SitesPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/WebUI/src/main/ts/developer/SitesPanel.tsx#L179-L186)), and that all 12 detail panels expose `[data-testid$="-detail-title"]` scoped inside `[data-testid="panel-developer-${section}"]`.
- Verified `product-docs` updates ([developer-problems.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/product-docs/8.2/admin/developer-problems.md), [shell-ia.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/product-docs/8.2/developer/shell-ia.md)), Playwright spec coverage, and Apache 2026 copyright headers on new files.

### Findings

No **[BLOCK]** findings / no actionable regressions.

#### `[NON-BLOCKING]`
- [DeveloperShell.tsx:388](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/WebUI/src/main/ts/developer/DeveloperShell.tsx#L388): `ProblemsPanel` receives `onNavigateToSource={setActive}` rather than `handleSelectSection`. Using `handleSelectSection` would also clear any unconsumed `objectTarget` if the user entered via `/developer/problems?object=...` and clicked a section-only problem row.
- [DeveloperShellContext.tsx:86-96](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/WebUI/src/main/ts/developer/DeveloperShellContext.tsx#L86-L96): `initialObjectTarget` is read only in the `useState` initializer (mirroring preexisting `initialSection` behavior in `DeveloperShellInner`). Full-page deep links and login returns work as intended, but an in-SPA router transition between `/developer/:section?object=a` and `/developer/:section?object=b` while `DeveloperRoute` stays mounted will not update `objectTarget`.
- [allowlists.ts:250](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/WebUI/src/main/ts/app/deepLinks/allowlists.ts#L250): `OBJECT_TOKEN_RE` (`/^[A-Za-z0-9_.-]{1,128}$/`) intentionally excludes spaces for query-contract hygiene, so URL deep links (`?object=`) drop catalog names containing spaces (e.g., `"Default Workflow"`), whereas in-shell cross-panel navigation from Problems / Community Visibility supports them via `DeveloperShellContext`.
- [issue-8179-erlang.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/docs/ai-generated/code-reviews/issue-8179-erlang.md): Committed report predates the 7 uncommitted working-tree fixes; refresh or commit the working-tree edits before pushing.
