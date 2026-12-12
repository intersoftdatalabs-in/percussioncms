## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 32 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### Codex review

The folder implementation can mutate another object's assignment, reject valid assignments and folder names, and leave design-webservice hierarchy caches stale.

Full review comments:

- [P2] Rebuild initialized design-webservice hierarchy caches — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/main/java/com/percussion/apibridge/UserFoldersAdaptor.java:505-508
  Once the hierarchy maps have been initialized, `PSUiDesignWs.initializeHierarchyNodeMaps()` does nothing because it requires `objectIdToNodeIdMap == null`. Consequently, folder mutations through this adaptor leave `findHierarchyNodes()` and `objectIdToPath()` serving stale paths and assignments. Use the design-webservice mutation/invalidation mechanism that actually rebuilds these maps, consistent with [the module's Workbench backend guidance](projects/sitemanage/AGENTS.md#L53-L58).

- [P2] Restrict name fallback to placeholders without identity properties — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/main/java/com/percussion/apibridge/UserFoldersAdaptor.java:331-333
  If object A has key `alpha` and display label `beta`, assigning object B with key `beta` matches A's placeholder by name even when its stored object key and GUID identify A. Moving or unfiling B then modifies A's assignment instead. Only fall back to names for legacy placeholders lacking authoritative identity properties.

- [P2] Use unique object identities for placeholder node names — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/main/java/com/percussion/apibridge/UserFoldersAdaptor.java:294-296
  The UI supplies display labels as `objectName`, but `PSUiService.createHierarchyNode()` requires placeholder names to be unique within their parent. Two distinct templates or slots with the same label therefore cannot be assigned to the same folder: the second assignment fails with HTTP 400. Use a unique stable object identifier for the persisted node name and keep the display label separately.

- [P2] Preserve literal folder names through the creation backend — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/main/java/com/percussion/apibridge/UserFoldersAdaptor.java:174-176
  Although the preceding sibling check compares names literally, `PSUiService.createHierarchyNode()` repeats its uniqueness check using a SQL `LIKE` query. With sibling `fooXbar`, creating the valid folder name `foo_bar` fails as a duplicate because `_` is interpreted as a wildcard; `%` has the same problem. Ensure the actual creation path uses literal uniqueness semantics rather than relying only on this adaptor's precheck.

- [x] Mitigated `[P1]` child table/column binding alignment (`$db.child[n]` + `$child[n].*`) and canonical root names (`contentTypes`, `templates`, `slots`).
- [x] Mitigated `[P2]` unique `objectKey` placeholder naming and restricted name fallback.
- [ ] Remaining `[NON-BLOCKING]` `system/` out-of-scope items: `PSUiDesignWs.recreateStaticMaps()` is private (only `initializeHierarchyNodeMaps()` is public) and `PSUiService.createHierarchyNode()` uses SQL `LIKE` for uniqueness.
