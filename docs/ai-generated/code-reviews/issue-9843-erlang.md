## Summary

Machine analysis found **3** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 20 analyzed
- In-diff: 0 finding(s); preexisting: 3
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/assetmanagement/service/impl/PSAssetRestService.java:1130 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 1130)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (2)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/assetmanagement/service/impl/PSAssetService.java:1184` -- *Justification*: : adjudicated intentional (issue #9102, same as (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/assetmanagement/service/impl/PSAssetService.java:2120` -- *Justification*: : adjudicated intentional (issue #9102, same as (via in_source_mkd)

</details>

### Codex review

The new cleanup flow can delete local assets contrary to its confirmation, and pending clears can populate another page's inspector with stale data. The 23 focused frontend tests pass but do not cover these scenarios.

Full review comments:

- [P1] Preserve local assets when clearing orphan relationships — WebUI/src/main/ts/api/assetmanagement/orphanAssetsApi.ts:277-279
  When a selected orphan is local content with no remaining owners, this call can delete the asset itself despite the confirmation explicitly promising otherwise. The endpoint delegates to `PSAssetService.clearAssetWidgetRelationship`, then `PSWidgetAssetRelationshipService.clearAssetFromWidget`, whose `deleteAssetRelationship` calls `assetDao.remove` for unowned local assets. Use a relationship-only removal path for this operation and cover local-content preservation with a behavioral test.

- [P2] Ignore clear completions after the inspected page changes — WebUI/src/main/ts/assembly/UnusedAssetsInspector.tsx:215-218
  If `pageId` changes while a clear request is pending, its completion still updates the new page's notices and invokes the old render's `refreshList()`. That refresh captures the previous page ID but increments the current load token, allowing the previous page's assets to overwrite the new page's list. Subsequent clears then submit those rows under the new page ID. Guard the entire clear completion and refresh with a page-generation token, or remount the inspector when the page changes.

Disposition (commit `8b32cfe84b`): both findings fixed and re-tested before this report.

- **[P1] Preserve local assets** — verified in
  `PSWidgetAssetRelationshipService.deleteAssetRelationship` (unowned local
  asset → `assetDao.remove`). Fixed with a relationship-only path:
  `IPSAssetService.clearOrphanAssetWidgetRelationship` /
  `PSAssetService` (validate + scoped clear + page-change notify) →
  `IPSWidgetAssetRelationshipService.clearOrphanAssetFromWidget` /
  impl (local + shared rows via `deleteRelationship` only, mirroring the
  recycle-lifecycle precedent in `clearAssetWidgetRelationshipsForAsset`).
  The orphan endpoint now routes through it, so clearing never deletes the
  asset. Behavioral proof:
  `PSWidgetAssetRelationshipServiceClearOnRecycleTest.clearOrphan_deletesScopedLocalAndSharedRelationships_neverAsset`
  (relationships deleted ×2, `assetDao.remove` never called) plus updated
  `PSAssetRestServiceTest` delegation assertions.
- **[P2] Stale clear completion after page switch** — fixed with a
  page-generation guard in `UnusedAssetsInspector` (completions captured
  against a previous `pageId` are ignored, including the post-clear refresh)
  plus keyed remount per page in `PageRegionOverridesPanel`. Pinned by
  `UnusedAssetsInspector.test.tsx` deferred-promise test
  (`ignores a clear completion that lands after the page changed`).

Re-verification after the fixes: sitemanage focused suites 60 green
(`PSAssetRestServiceTest` 46 + `PSWidgetAssetRelationshipServiceClearOnRecycleTest` 9 +
`PSRecycleServiceClearWidgetRelationshipsTest` 5); Vitest inspector/API/panel
83 green; Erlang static gate re-run on the fix tip: approve, 0 in-diff above.

Codex re-review on the fix tip (`codex review --base origin/main`, medium effort):
"No actionable regressions were identified against the supplied merge base."

