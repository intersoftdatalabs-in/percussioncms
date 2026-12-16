# Erlang pre-push review for issue #8300 (#4530 child-table companions)

## Static gate (mkd-code-review --machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 14 analyzed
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

Reviewed `git diff origin/main...HEAD` (17 files, #8300 child-table companions) against repo and module `AGENTS.md` (and verified `WebUI` Vitest: 3 test files, 37/37 passing).

No `[BLOCK]` findings.

### Findings

- `[NON-BLOCKING]` [childTable.ts:900](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-d1/WebUI/src/main/ts/editor/childTable.ts#L900) (also lines [926](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-d1/WebUI/src/main/ts/editor/childTable.ts#L926), [950](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-d1/WebUI/src/main/ts/editor/childTable.ts#L950)): Review-drawer labels hardcode the English word `"row"` (`${tableLabel} row ${rowIndex + 1}`), which renders in both the drawer list and revert button `aria-label`/text ([EditorHost.tsx:8371-8407](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-d1/WebUI/src/main/ts/editor/EditorHost.tsx#L8371-L8407)). `newRowLabel` and `removedLabel` are routed through `EDITOR_MSG` / `CmsUi.tmx`, so localizing the row-label template as well would align fully with `WebUI/AGENTS.md` i18n rules.
- `[NON-BLOCKING]` [childTable.ts:838-907](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-d1/WebUI/src/main/ts/editor/childTable.ts#L838-L907): `childReviewDrawerEntries` only diffs cell edits, added rows, and deleted rows, not pure row-order changes. Because `childDraftIsDirty` treats reordering (Move row up/down) as dirty, an author who only reorders stored rows sees a dirty editor with **Review changes** enabled, but opening the drawer displays the empty state.
- `[NON-BLOCKING]` [editorAutosave.ts:131-133](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-d1/WebUI/src/main/ts/editor/editorAutosave.ts#L131-L133): `readAutosavedEditorDraft` parses `parsed["childTables"]` whenever it is non-null rather than checking `Array.isArray(parsed["childTables"])`. If a stored `localStorage` entry has a corrupted non-array `childTables` value, `parseChildTableDrafts` returns `[]`, which `autosavedDraftDiffers` and restore would treat as deleting all stored child rows instead of ignoring the malformed field.
