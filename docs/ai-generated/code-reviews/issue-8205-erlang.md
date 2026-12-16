## Summary

Machine analysis found **2** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 21 analyzed
- In-diff: 0 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (2)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:2292` -- *Justification*: : adjudicated intentional (issue #6257) — (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:2580` -- *Justification*: : adjudicated intentional (issue #8113, (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon)

**Verdict: no actionable regressions** (0 `[BLOCK]` findings).

All change-class companions required by [AGENTS.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/AGENTS.md) are present and consistent across `rest`, `projects/sitemanage`, `WebUI`, `modules/perc-i18n`, `modules/perc-qa-automation`, and `product-docs/8.2`, with 2026 Intersoft Data Labs Apache 2.0 headers on new files and valid XML / non-duplicate TUIDs in [CmsUi.tmx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx).

### Non-blocking notes

- `[NON-BLOCKING]` [FolderAdaptor.java:1844-1848](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java#L1844-L1848) & [FolderAdaptor.java:1915-1919](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java#L1915-L1919): `if (e instanceof NotAuthorizedException nae)` inside `catch (Exception e)` is unreachable because `NotAuthorizedException` is already caught by the preceding `catch (NotAuthorizedException | FolderNotFoundException e)` clause.
- `[NON-BLOCKING]` [FolderAdaptorLinkUnlinkTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/test/java/com/percussion/apibridge/FolderAdaptorLinkUnlinkTest.java): `sourceItem.isFolder() -> 409` guards in `FolderAdaptor#linkFolderItem` ([line 1798](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java#L1798)) and `FolderAdaptor#unlinkFolderItem` ([line 1871](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java#L1871)) do not have dedicated unit test cases (the rest of the 403/404/409/200 matrix is covered).
- `[NON-BLOCKING]` [actionDispatch.ts:2727-2729](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/actionDispatch.ts#L2727-L2729): when `item` is valid but `ctx.folderPath` is blank, `handleFolderLinkAction` returns `EXPLORER_MSG.ACTION_NEEDS_ITEM` rather than `EXPLORER_MSG.ACTION_NEEDS_FOLDER` (unlike `handleUnlinkAction` at [line 2761](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/actionDispatch.ts#L2761)).
- `[NON-BLOCKING]` [messages.ts:229-243](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/messages.ts#L229-L243) & [messages.ts:420-428](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/messages.ts#L420-L428): `ACTION_LINK`, `UNLINK_FROM_FOLDER`, `UNLINK_FROM_FOLDER_DONE`, `UNLINK_FROM_FOLDER_LAST_FOLDER`, and `UNLINK_FROM_FOLDER_FAILED` are defined (and added to `CmsUi.tmx`) but currently unreferenced in WebUI.
- `[NON-BLOCKING]` [FoldersResource.java:766-771](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/rest/src/main/java/com/percussion/rest/folders/FoldersResource.java#L766-L771) & [FoldersResource.java:815-820](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/rest/src/main/java/com/percussion/rest/folders/FoldersResource.java#L815-L820): NUL-byte rejection (`rejectMoveDestNul`) only checks `targetFolderPath`, not `itemPath` (consistent with preexisting `moveFolderItem`/`moveFolder`).
