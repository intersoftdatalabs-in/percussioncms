# Pre-push code review - issue #8329

Branch: `fix/issue-8329-dummy-location-url-path` (reviewed revision `a0e5fdeac0`).

## Static review (`mkd-code-review --machine-only`)

## Summary

Machine analysis found **1** finding(s) (1 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- In-diff: 1 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (1)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSitePublishStatusService.java:370` -- *Justification*: : adjudicated FP (issue #8329, (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon)

_Sanitizer note: generic home-prefix redaction collapses the fixture's leading path segment to `~`; the assertion pins the verbatim fixture value._

**no actionable regressions**

### Diff checked (`git diff origin/main...HEAD`, commit `a0e5fdeac0`)
- [PSSitePublishStatusService.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-d2/projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSitePublishStatusService.java#L365-L370): Verified `// mkd-code-review[paths.hardcoded_sep]` suppression complies with `AGENTS.md` (correct rule ID, placed directly above `setFileLocation("~/index.html")`, cites adjudicating issue `#8329` and precedents `#6145/#6642/#5898/#5910/#5927`, and accurately reflects that `PSSitePublishItem.fileLocation` carries a site-relative published URL location—same as `status.getLocation()` in `buildItem`—not an OS filesystem path).
- [PSSitePublishStatusServiceDummyDetailTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-d2/projects/sitemanage/src/test/java/com/percussion/sitemanage/service/impl/PSSitePublishStatusServiceDummyDetailTest.java#L1-L56): Uses the required `Copyright (c) 2026 Intersoft Data Labs, Inc.` Apache 2.0 header for new files, matches `PSSitePublishStatusService` and `PSSitePublishLogDetailsRequest` signatures, and exercises `getJobDetails` in dummy-data mode asserting `contentid`, `fileName`, and verbatim `fileLocation` (`"~/index.html"`).

### Verification note
- Static inspection of both files found no `[BLOCK]` or `[NON-BLOCKING]` issues.
- Running `../../mvnw test -Dtest=PSSitePublishStatusServiceDummyDetailTest` in `projects/sitemanage` hit a preexisting/out-of-scope compile error in `FolderAdaptor.java:133` against the local `~/.m2` `rest` snapshot (`unlinkFolderItem`), so test execution was not completed in this worktree without rebuilding `rest`.
