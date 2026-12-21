## Summary

Machine analysis found **6** finding(s) (4 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 3 analyzed
- In-diff: 4 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/AssetAdaptor.java:264 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `updateSharedAsset` cognitive=25 (max 20), cyclomatic=18 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/AssetAdaptor.java:958 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `recursivelyWorkflowAllAssets` cognitive=24 (max 20), cyclomatic=9 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (4)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/AssetAdaptor.java:164` -- *Justification*: : adjudicated intentional (issue #8758, same as (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/AssetAdaptor.java:324` -- *Justification*: : adjudicated intentional (issue #8758, same as (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/AssetAdaptor.java:493` -- *Justification*: : adjudicated intentional (issue #8758, same as (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/AssetAdaptor.java:976` -- *Justification*: : adjudicated intentional (issue #8758, same (via in_source_mkd)

</details>

## Adjudication notes (issue #8758)

Every `paths.hardcoded_sep` suppression added by this PR, recorded per repo
"Review finding suppressions" rules. All sites are CMS logical repository
(finder-form) paths consumed by `IPSPathService` (`find` / `moveItem` /
`findChildren`), where `/` is the repository separator and `//` is the
repository root prefix — never an OS filesystem join. Precedent: same-module
`SearchAdaptor` suppressions (#8582, same as #5978/#6145). No genuine OS-path
defect was found in the flagged rows; no executable production code changed.

| Site (AssetAdaptor.java) | Consumer | Adjudication |
|---|---|---|
| `:161` suppression, `:164` flagged — `getSharedAssetByPath`: `pathService.find(folder + "/" + filename)` | `IPSPathService.find` | CMS logical: folder/filename split from a CMS path on `/`; `find` expects finder form. Behavioral test verifies exact argument (incl. `thumb_` stripping). |
| `:321` suppression, `:324` flagged — `updateSharedAsset`: `request.setItemPath(currentPath + "/" + oldPSAsset.getName())` | `PSMoveFolderItem` → `IPSPathService.moveItem` | CMS logical finder path derived via `PSPathUtils.getFinderPath`. Behavioral test captures `PSMoveFolderItem` item/target paths. |
| `:490` suppression, `:493` flagged — `getBinary`: `pathService.find(folder + "/" + filename)` | `IPSPathService.find` | CMS logical, same split/find contract as above. Behavioral tests verify exact argument (incl. `thumb_` stripping). |
| `:973` suppression, `:976` flagged — `recursivelyWorkflowAllAssets`: `path + "/" + child.getName()` | recursion into `IPSPathService.find`/`findChildren` | CMS logical: joined path is fed back to the CMS path service. Behavioral test verifies `/Assets/folder/sub` lookup. |
| `:1064` suppression — `archiveAllAsets`: trailing-slash trim `folder.endsWith("/")` / `substringBeforeLast(folder, "/")` (issue rows 1053/1055, line-shifted) | `IPSPathService` via recursive workflow | CMS logical folder-path normalization, no filesystem join; current analyzer emits no `+ "/" +` finding here, suppression documents the adjudication. Behavioral test verifies trimmed lookup. |
| `:1090` suppression — `submitForReviewAllAsets`: identical trailing-slash trim (twin of the row above) | `IPSPathService` via recursive workflow | Same adjudication as `archiveAllAsets`; direct behavioral test added after agy review. |

Preexisting `complexity.cognitive` suggestions listed above are out of scope
(deferred to #8759); bulk-update leftovers remain #8760. Neither is touched.

### LLM review (agy / gemini-helium-low)

no actionable regressions

### Notes
- [AssetAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/AssetAdaptor.java): Only adds six `// mkd-code-review[paths.hardcoded_sep]` adjudication comments for CMS logical repository path joins/trims (issue `#8758`, matching precedents `#8582/#5978/#6145`). No executable code changed.
- [AssetAdaptorLogicalPathsTest.java](projects/sitemanage/src/test/java/com/percussion/apibridge/AssetAdaptorLogicalPathsTest.java): Proper 2026 Intersoft Data Labs Apache-2.0 header, `@Tag("UnitTest")`, `@TempDir`, `MockedStatic` closed in `@AfterEach`, and behavioral `verify`/`ArgumentCaptor` assertions for the adjudicated paths.
- `[NON-BLOCKING]` [AssetAdaptor.java:1087](projects/sitemanage/src/main/java/com/percussion/apibridge/AssetAdaptor.java#L1087): `submitForReviewAllAsets` is not directly exercised by a test method in `AssetAdaptorLogicalPathsTest.java`, though it is the exact twin of the tested `archiveAllAsets` trailing-slash trim.
