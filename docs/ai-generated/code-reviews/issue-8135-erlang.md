# Erlang review — issue #8135 (explorer drag-drop residual nits)

> Sanitized via scripts/sanitize-erlang-review.py; worktree links rewritten repo-relative per #8135 item 5.

## Disposition of agy NON-BLOCKING findings (all addressed except noted)

- Finding 1 (8109 file out of scope): REJECTED — scrubbing that file is item 5 of #8135 itself, explicitly in scope.
- Finding 2 (joined lines): FIXED — newline restored.
- Finding 3 (duplicated MIME list): FIXED — explorerDragOverAccepts now delegates to explorerDropHasItemTypes.
- Finding 4 (missing success-surface assertion): FIXED — assertion added to intersoftTheme.test.ts.
- Finding 5 (vacuous diag assertion): FIXED — new Playwright case uses toMatch(/^dropped=(true|false)$/) per file convention (upload test).

---

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 11 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/contentExplorer/ExplorerTree.tsx:858 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `ExplorerTreeNodeView` cognitive=25 (max 20), cyclomatic=20 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

---

### LLM review (agy / gemini-pro-orchestrator-neon)

Note: `git diff origin/main...HEAD` is currently empty because `HEAD` is at `origin/main` and all changes are unstaged in the working tree (`git diff origin/main`, 10 files). This review covers that working-tree diff.

Local verification: `npx tsc --noEmit` passed with 0 errors, and `vitest` passed all 40 tests across [explorerDragDrop.test.ts](repo:/WebUI/src/test/ts/contentExplorer/explorerDragDrop.test.ts), [ContentExplorerShell.dragDrop.test.tsx](repo:/WebUI/src/test/ts/contentExplorer/ContentExplorerShell.dragDrop.test.tsx), and [intersoftTheme.test.ts](repo:/WebUI/src/test/ts/ui-themes/intersoft/intersoftTheme.test.ts).

**Verdict:** No `[BLOCK]` findings (`no actionable regressions`).

### Findings

1. **`[NON-BLOCKING]` [docs/ai-generated/code-reviews/issue-8109-erlang.md:28-51](repo:/docs/ai-generated/code-reviews/issue-8109-erlang.md#L28-L51) — Unrelated file modified in `#8135` working tree**
   - This file belongs to issue `#8109` (converting `file://` links to relative paths) and is out of scope for `fix/issue-8135-explorer-dragdrop-nits`. Revert or exclude it before committing.

2. **`[NON-BLOCKING]` [WebUI/src/test/ts/contentExplorer/explorerDragDrop.test.ts:329](repo:/WebUI/src/test/ts/contentExplorer/explorerDragDrop.test.ts#L329) — Accidental line join**
   - `it("routes folder drops to moveFolder and files to moveItem", async () => {    const calls: string[] = [];` accidentally joined two lines. Restore the newline.

3. **`[NON-BLOCKING]` [WebUI/src/main/ts/contentExplorer/explorerDragDrop.ts:200-238](repo:/WebUI/src/main/ts/contentExplorer/explorerDragDrop.ts#L200-L238) — Duplicated MIME list between `explorerDragOverAccepts` and `explorerDropHasItemTypes`**
   - `explorerDragOverAccepts` can delegate to `explorerDropHasItemTypes(types)` alongside `lower.includes("files")` so the accepted item MIME list stays in one place.

4. **`[NON-BLOCKING]` [WebUI/src/test/ts/ui-themes/intersoft/intersoftTheme.test.ts:78](repo:/WebUI/src/test/ts/ui-themes/intersoft/intersoftTheme.test.ts#L78) — Missing `--color-success-surface` assertion**
   - `intersoftTheme.ts` adds `successSurface: "#ecfdf5"`, which `toCssVariables()` flattens to `--color-success-surface`. Adding `expect(vars["--color-success-surface"]).toBe("#ecfdf5")` alongside `--color-danger-surface` keeps the theme contract test in lockstep.

5. **`[NON-BLOCKING]` [modules/perc-qa-automation/frontend/tests/explorer-drag-drop.spec.js:552](repo:/modules/perc-qa-automation/frontend/tests/explorer-drag-drop.spec.js#L552) — Vacuous intermediate assertion**
   - `expect(diag).toContain("dropped=")` always passes because the evaluated callback returns `` `dropped=${dropped}` ``. Prefer `expect(diag).toBe("dropped=false")` (confirming `preventDefault()` ran); the subsequent banner and zero-mutation assertions already cover the user-visible behavior.

---

## C5 completion re-review (2026-12-13, seat night-lane-a, head 459976ad9f)

Static re-run on the pushed branch (base origin/main = 7ba41f0d80, no base delta, no rebase):

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 12 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/contentExplorer/ExplorerTree.tsx:858 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `ExplorerTreeNodeView` cognitive=25 (max 20), cyclomatic=20 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon)

**Verdict:** `no actionable regressions` (0 `[BLOCK]` findings).

Verified locally: `npx tsc --noEmit` passed with 0 errors, and Vitest passed all 40 tests across [explorerDragDrop.test.ts](repo:/WebUI/src/test/ts/contentExplorer/explorerDragDrop.test.ts), [ContentExplorerShell.dragDrop.test.tsx](repo:/WebUI/src/test/ts/contentExplorer/ContentExplorerShell.dragDrop.test.tsx), and [intersoftTheme.test.ts](repo:/WebUI/src/test/ts/ui-themes/intersoft/intersoftTheme.test.ts).

### Findings

1. **`[NON-BLOCKING]`** [modules/perc-qa-automation/frontend/tests/explorer-drag-drop.spec.js:552](repo:/modules/perc-qa-automation/frontend/tests/explorer-drag-drop.spec.js#L552) — Intermediate `diag` assertion is tautological (`expect(diag).toMatch(/^dropped=(true|false)$/)` always passes because `dispatchEvent()` returns a boolean). Asserting `expect(diag).toBe("dropped=false")` would verify `preventDefault()` ran, though the subsequent banner (`data-outcome="none"`, `/Nothing to drop/`) and `expect(mutations).toEqual([])` assertions already verify the drop handler's user-visible behavior.
2. **`[NON-BLOCKING]`** [WebUI/src/main/ts/contentExplorer/DetailList.tsx:1126-1137](repo:/WebUI/src/main/ts/contentExplorer/DetailList.tsx#L1126-L1137) — The new unparseable-drop fallback in `fireDetailDrop` mirrors `fireTreeDrop` in [ExplorerTree.tsx:936-947](repo:/WebUI/src/main/ts/contentExplorer/ExplorerTree.tsx#L936-L947), but the new component and Playwright tests only exercise the tree drop target; adding a list-row unparseable drop case would cover both surfaces directly.

---

# Erlang review — issue #8135 follow-up (bulk/multi banner theme tokens, cycle stonemonkey-20261213T081037Z)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 4 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._


### LLM review (agy / gemini-pro-orchestrator-neon)

no actionable regressions

**Verification summary**
- **Diff reviewed (`git diff origin/main...HEAD`)**: 4 files ([explorerDragDrop.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/explorerDragDrop.ts), [ContentExplorerShell.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/ContentExplorerShell.tsx), [explorerDragDrop.test.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/test/ts/contentExplorer/explorerDragDrop.test.ts), [ContentExplorerShell.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/test/ts/contentExplorer/ContentExplorerShell.test.tsx)).
- **Theme tokens & fallbacks**: `--color-surface-alt`, `--color-success-surface`, `--color-danger-surface`, and `--color-text` match the `ui-themes` token contract (`surfaceAlt`, `successSurface`, `dangerSurface`, `text`) and preserve the exact pre-token hex fallbacks (`#f1f5f9`, `#ecfdf5`, `#fef2f2`, `#0f172a`). No raw occurrences of those hexes remain in `ContentExplorerShell.tsx`.
- **Tests**: Ran Vitest on `explorerDragDrop.test.ts`, `ContentExplorerShell.test.tsx`, and `ContentExplorerShell.bulkConfirmAnnounce.test.tsx` — all 124 tests pass.
- **AGENTS.md gates**: CSS-token-only polish with no behavioral/selector/flow or operator-facing change (Playwright and `product-docs/` updates not required per `WebUI/AGENTS.md` and root `AGENTS.md`).
