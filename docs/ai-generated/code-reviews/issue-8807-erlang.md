## Summary

Machine analysis found **4** finding(s) (4 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- In-diff: 0 finding(s); preexisting: 4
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

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/AssetAdaptor.java:171` -- *Justification*: : adjudicated intentional (issue #8758, same as (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/AssetAdaptor.java:378` -- *Justification*: : adjudicated intentional (issue #8758, same as (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/AssetAdaptor.java:560` -- *Justification*: : adjudicated intentional (issue #8758, same as (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/AssetAdaptor.java:1129` -- *Justification*: : adjudicated intentional (issue #8758, same (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

no actionable regressions

### Notes

- `[NON-BLOCKING]` [AssetAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/AssetAdaptor.java#L378) (pre-existing / outside diff): when `currentPath` is `"/"`, `currentPath + "/" + oldPSAsset.getName()` produces `"//report.txt"` (pinned in [AssetAdaptorMappingAndUpdateTest.java](projects/sitemanage/src/test/java/com/percussion/apibridge/AssetAdaptorMappingAndUpdateTest.java#L712)). Not introduced by this diff.
