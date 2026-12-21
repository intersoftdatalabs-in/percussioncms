## Summary

Machine analysis found **4** finding(s) (4 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- In-diff: 1 finding(s); preexisting: 3
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (4)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/AssetAdaptor.java:164` -- *Justification*: : adjudicated intentional (issue #8758, same as (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/AssetAdaptor.java:363` -- *Justification*: : adjudicated intentional (issue #8758, same as (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/AssetAdaptor.java:545` -- *Justification*: : adjudicated intentional (issue #8758, same as (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/AssetAdaptor.java:1067` -- *Justification*: : adjudicated intentional (issue #8758, same (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

No actionable regressions.

### Summary of Review (`origin/main...HEAD`)

- [AssetAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/AssetAdaptor.java): Behavior-preserving extraction of helpers from `updateSharedAsset` (`resolveUpdateEndState`, `transitionApprovedToQuickEdit`, `ensureCheckedOutForUpdate`, `applyUpdateFields`, `moveAssetToRequestedFolder`) and `psAssetToAsset` (`applyImageInfo`, `applyFileInfo`, `copyGenericAssetFields`, `toAssetField`, `isGenericAssetField`). The existing `mkd-code-review[paths.hardcoded_sep]` suppression comment was preserved in `moveAssetToRequestedFolder`.
- [AssetAdaptorMappingAndUpdateTest.java](projects/sitemanage/src/test/java/com/percussion/apibridge/AssetAdaptorMappingAndUpdateTest.java): New unit test file with the required `Copyright (c) 2026 Intersoft Data Labs, Inc.` Apache 2.0 header and no rule-file edits.

**Non-blocking preexisting notes** (unchanged by the refactor):
- [AssetAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/AssetAdaptor.java#L346-L353) `[NON-BLOCKING]` When `assetFolder` does not start with `/`, `asset.setFolderPath("/" + assetFolder)` updates the DTO without updating the local `assetFolder` variable used in the subsequent `equalsIgnoreCase` check and `PSMoveFolderItem` call (preexisting behavior preserved by extraction).
- [AssetAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/AssetAdaptor.java#L339-L341) `[NON-BLOCKING]` If `currentPath` ends with `/` and has length `1`, `currentPath.substring(1, currentPath.length() - 1)` would throw `StringIndexOutOfBoundsException` (preexisting behavior preserved by extraction).
