# Pre-push local code review — #8202 complex child fieldsets

> Static gate: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (0 blocking bugs, approve). LLM gate: `agy --mode plan --model gemini-pro-orchestrator-neon` re-review after fixes (all 5 prior BLOCKs verified fixed; 1 new literal-NUL BLOCK fixed; rest NON-BLOCKING or recorded).

## Static gate (mkd-code-review)

## Summary

Machine analysis found **5** finding(s) (1 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 18 analyzed
- In-diff: 4 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/editor/childTable.ts:214 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `buildChildTableRenderModels` cognitive=33 (max 20), cyclomatic=18 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: WebUI/src/main/ts/editor/childTable.ts:293 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `childTablesForEditorSave` cognitive=29 (max 20), cyclomatic=8 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemEditorFieldsMapper.java:427 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `rejectEmbeddedNulInChildTables` cognitive=25 (max 20), cyclomatic=14 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 4 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemEditorFieldsMapper.java:491 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `applyChildTable` cognitive=23 (max 20), cyclomatic=13 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (1)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2488` -- *Justification*: : adjudicated intentional (issue #7615) — (via in_source_mkd)

</details>

## LLM review (agy / gemini-pro-orchestrator-neon)

### Verification of Prior Findings

*(Note: All 7 fixes are currently **unstaged** in the working tree; `git diff --cached` still has the pre-fix versions on those 8 `MM`/`AM` files.)*

1. **`addChildRow` no-op on schema-only tables — Fixed.** [EditorHost.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/editor/EditorHost.tsx#L2803-L2819) now creates `{ name: tableName, displayName: tableName, rows: [fresh] }` when `tableName` is absent from `childTables`. Covered by `EditorHost.childTables.test.tsx:207-237`.
2. **Child columns leaking into scalar `mergeEditorRows` — Fixed.** [EditorHost.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/editor/EditorHost.tsx#L2297-L2317) filters `schema` to `scalarSchema` (`(field?.fieldSet ?? "").trim() === ""`) before passing it to `mergeEditorRows`. Covered by `EditorHost.childTables.test.tsx:239-272`.
3. **`childDraftIsDirty` empty-table mismatch — Fixed.** [childTable.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/editor/childTable.ts#L399-L401) and [childTable.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/editor/childTable.ts#L421-L423) both drop tables with `rows.length === 0` after filtering inert new rows. Covered by [childTable.test.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/test/ts/editor/childTable.test.ts).
4. **Duplicate `rowId` aliasing in `applyChildTable` — Fixed.** [PSItemEditorFieldsMapper.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemEditorFieldsMapper.java#L518-L519) consumes each entry via `byRowId.remove(row.getRowId())`, so a repeated `rowId` inserts a new entry instead of aliasing the first. Covered by [PSItemEditorChildTablesTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/test/java/com/percussion/itemmanagement/service/impl/PSItemEditorChildTablesTest.java#L238-L267).
5. **`moveChildRow` not clearing errors — Fixed.** [EditorHost.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/editor/EditorHost.tsx#L2852-L2872) calls `clearChildTableErrors(tableName)`. Covered by `EditorHost.childTables.test.tsx:274-296`.
6. **Persist 500-vs-400 — Fixed.** [PSItemService.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java#L686-L690) catches `IllegalArgumentException` and throws `WebApplicationException(..., Response.Status.BAD_REQUEST)`.
7. **`rowId` string coercion — Fixed.** [itemFieldsApi.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/editor/itemFieldsApi.ts#L131-L139) adds `asRowId` to coerce positive integer strings (matching `visibleEditorRevision`).

---

### Remaining In-Diff Findings

- **`[BLOCK]`** [EditorHost.childTables.test.tsx:281](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/test/ts/editor/EditorHost.childTables.test.tsx#L281): **Literal NUL byte (`0x00`) embedded in TypeScript source.** Line 281 contains a raw `0x00` byte (`{ target: { value: "bad\x00cell" } }`) instead of an escaped `\0` / `\u0000` literal. This causes git, editors, and diff/text tooling to treat the `.tsx` file as binary. Replace the raw byte with `"\u0000"` (or `"\0"`).
- **`[NON-BLOCKING]`** **Fixes are unstaged (`MM`/`AM` in `git status`).** Stage the working-tree edits across the 8 modified files before committing so the pre-fix index snapshot is not committed by mistake.
- **`[NON-BLOCKING]`** [EditorHost.tsx:2041-2059](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/editor/EditorHost.tsx#L2041-L2059) and [EditorHost.tsx:5288-5296](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/editor/EditorHost.tsx#L5288-L5296): **`beforeunload` and unsaved-preview checks omit `childDraftIsDirty`.** While the navigation guard and `draftDirty` (Revert) include `childDraftIsDirty(payload?.childTables, childTables)`, `onBeforeUnload` and the preview confirmation only check `editorDraftIsDirty(...)`, so child-table-only edits will not warn on tab close/reload or preview.
- **`[NON-BLOCKING]`** [itemFieldsApi.test.ts:140-203](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/test/ts/editor/itemFieldsApi.test.ts#L140-L203) and [PSItemServiceEditorChildTablesTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/test/java/com/percussion/itemmanagement/service/impl/PSItemServiceEditorChildTablesTest.java): **No direct test cases for the two non-blocking fixes** (string `rowId` coercion in `itemFieldsApi.test.ts`, and `IllegalArgumentException` → HTTP 400 mapping in `persistChildTables`).
