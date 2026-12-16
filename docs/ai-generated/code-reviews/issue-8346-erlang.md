## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 22 analyzed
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
Reviewed `git diff origin/main...HEAD` (23 files across `rest`, `projects/sitemanage`, `WebUI`, `modules/perc-i18n`, `modules/perc-qa-automation`, and `product-docs/8.2/admin`) per `AGENTS.md`:

**Result:** No `[BLOCK]` findings (`no actionable regressions`).

### Findings

- **[NON-BLOCKING]** [SearchAdaptor.java:958](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-e1/projects/sitemanage/src/main/java/com/percussion/apibridge/SearchAdaptor.java#L958) — Minor formatting nit: `readIncludeSubFolders` has its first statement on the same line as the opening brace (`static Boolean readIncludeSubFolders(PSSearch s) {    String recurse = ...`).
- **[NON-BLOCKING]** [SearchDetailPanel.tsx:710](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-e1/WebUI/src/main/ts/developer/SearchDetailPanel.tsx#L710), [ViewDetailPanel.tsx:780](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-e1/WebUI/src/main/ts/developer/ViewDetailPanel.tsx#L780) — `checked={includeSubFolders ?? false}` renders the "Include sub-folders" checkbox unchecked when the property is absent (`null`), even if `folderPath` is set, whereas runtime execution ([PSBaseExecutableSearch.java:241-245](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-e1/system/src/main/java/com/percussion/search/PSBaseExecutableSearch.java#L241-L245)) defaults an absent `includeSubFolders` property to `true` when `folderPath` is non-empty. Leaving `null` omitted on save preserves existing stored state, so this is only a minor display discrepancy for legacy rows with `folderPath` set and `includeSubFolders` absent.

### Verification notes
- **Backend contract & guards:** `SearchDef` / `ViewDef` wire fields, `SearchAdaptor` / `ViewAdaptor` read/write mapping (null-preserves, blank-clears, `useExternalSearch` fallback, packaged-search 409 guard), and `TestSearchAdaptor` / `TestViewAdaptor` stubs are complete and covered by behavioral unit tests.
- **UI, i18n, QA & docs:** Lock-gated controls in both detail panels, `applyFtsOptions` helper + Vitest coverage, all new `DEV_MSG_KEYS` matched in [DeveloperUi.tmx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-e1/modules/perc-i18n/src/main/resources/i18n/DeveloperUi.tmx) (reusing existing `perc.ui.developer@Default`), Playwright persistence spec added, `product-docs/8.2/admin` updated, and new files carry 2026 Intersoft Apache-2.0 headers.
