## Summary

Machine analysis found **5** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 68 analyzed
- In-diff: 4 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: projects/sitemanage/src/test/java/com/percussion/apibridge/ApplicationFileAdaptorTest.java:183 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 183)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/ActionMenuDetailPanel.tsx:557 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `handleSave` cognitive=29 (max 20), cyclomatic=39 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:1524 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `onSaveHttpTank` cognitive=24 (max 20), cyclomatic=25 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 4 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:2615 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `handleToolbarSave` cognitive=22 (max 20), cyclomatic=25 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 5 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/SharedFieldGroupDetailPanel.tsx:383 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `handleSave` cognitive=40 (max 20), cyclomatic=40 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review (codex review)

The new toolbar reports lock ownership without acquiring locks, can leave concurrent edits unpersisted during bulk saves, and does not reliably discard collection drafts. Existing focused suites passed, but targeted regressions reproduced the latter two defects.

Full review comments:

- [P2] Acquire a server lock before reporting lock ownership — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261211/WebUI/src/main/ts/developer/ActionMenuDetailPanel.tsx:529-532
  When two administrators edit the same object, both handlers immediately report ownership without making any server request. The save endpoints acquire request-scoped locks, so sequential saves can overwrite each other's changes despite both editors displaying “Locked by” their current user. This pattern appears across the eight panels. Acquire and release an actual backend lock, or present this as local edit mode rather than exclusive lock ownership.

- [P2] Disable all stage editors during a toolbar save — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261211/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:2485-2486
  While a toolbar save awaits an HTTP backend write, other stage fields remain editable because they check only their own busy flags. If the user changes a previously clean mapper during that wait, `handleToolbarSave` uses its captured `mapperDirty=false`, skips the mapper write, and then clears the snapshot and reports success. Re-entering Edit treats the unpersisted text as the baseline, leaving Save disabled. A focused regression reproduced this; include `toolbarBusy` in the shared field-disable condition.

- [P2] Restore collection drafts unconditionally when cancelling — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261211/WebUI/src/main/ts/developer/ActionMenuDetailPanel.tsx:544-546
  When action-menu detail has `partialOverlay=true` and empty collections, adding a parameter and pressing Cancel leaves that parameter in the editor. `hydrate(..., false)` still enables `keepCollections` for partial overlays, so it preserves the draft instead of restoring the loaded state; visibility and UI-context rows have the same problem. A focused regression reproduced this. Restore the exact pre-edit collections on Cancel independently of save-response hydration rules.

### Resolution status (erlang-fix on PR #8056)

All 3 Codex P2 regressions above are resolved on PR #8056:

1. **Local edit mode presentation:** Added `localEditMode` prop to `DeveloperLockToolbar` and enabled it on all 8 slice-4 panels (`ActionMenuDetailPanel`, `PipelineDetailPanel`, `RelationshipTypeDetailPanel`, `SearchDetailPanel`, `SharedFieldGroupDetailPanel`, `SiteDetailPanel`, `ViewDetailPanel`, `WorkflowDetailPanel`), so the toolbar, tooltip, toast, and Save/Cancel notices present local edit mode ("Editing locally as ... (no exclusive server lock)", "Saved.", "Changes discarded.") rather than claiming exclusive server lock ownership.
2. **Pipeline toolbar-save race:** `PipelineDetailPanel` disables all stage editors during `handleToolbarSave` via `fieldsLocked = !heldLock || busy` and defers IR refresh/sync cleanup across partial multi-stage saves, backed by regression tests in `PipelineDetailPanel.test.tsx`.
3. **ActionMenu cancel draft restoration:** `ActionMenuDetailPanel.handleCancelEdit` unconditionally restores `loaded.parameters`, `loaded.visibility`, and `loaded.uiContexts` on Cancel, backed by a regression test for `partialOverlay: true` + empty collections in `ActionMenuDetailPanel.test.tsx`.
