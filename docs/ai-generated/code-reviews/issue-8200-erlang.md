## Summary

Machine analysis found **4** finding(s) (4 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 4 analyzed
- In-diff: 4 finding(s); preexisting: 0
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

- `paths.hardcoded_sep` on `projects/sitemanage/src/test/java/com/percussion/pubserver/impl/PSPubServerServiceExplicitFolderCreateTest.java:70` -- *Justification*: : Windows folder typed on the Publishing shell (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/test/java/com/percussion/pubserver/impl/PSPubServerServiceExplicitFolderCreateTest.java:74` -- *Justification*: : legacy ownServer property value, Windows form (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/test/java/com/percussion/pubserver/impl/PSPubServerServiceFolderFlagsTest.java:32` -- *Justification*: : Windows folder typed on the Publishing shell (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/test/java/com/percussion/pubserver/impl/PSPubServerServiceFolderFlagsTest.java:36` -- *Justification*: : legacy ownServer property value, Windows form (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon)

I've started running the targeted `sitemanage` unit tests (`PSPubServerServiceFolderFlagsTest` and `PSPubServerServiceExplicitFolderCreateTest`); waiting for the Maven run to complete before finalizing the review.
**Result:** no actionable regressions.

### Review summary (`git diff origin/main...HEAD`)

- **[PSPubServerService.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/projects/sitemanage/src/main/java/com/percussion/pubserver/impl/PSPubServerService.java#L1754-L1761)** / **[#L1823-L1828](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/projects/sitemanage/src/main/java/com/percussion/pubserver/impl/PSPubServerService.java#L1823-L1828)**: `resolveOwnServerFolder(publishFolderValue, ownServerVal)` resolves the explicit `folder` from the Publishing shell when non-blank and falls back to the legacy `ownServer` property (matching Minuet's Local-driver payload, which omits `folder` and sends `ownServer`).
- **[PSPubServerService.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/projects/sitemanage/src/main/java/com/percussion/pubserver/impl/PSPubServerService.java#L2826-L2831)**: Null guard in `normalizePath` returns `EMPTY` instead of throwing an NPE; safe across all callers.
- **[PSPubServerServiceExplicitFolderCreateTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/projects/sitemanage/src/test/java/com/percussion/pubserver/impl/PSPubServerServiceExplicitFolderCreateTest.java#L1-L213)** & **[PSPubServerServiceFolderFlagsTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/projects/sitemanage/src/test/java/com/percussion/pubserver/impl/PSPubServerServiceFolderFlagsTest.java#L29-L79)**: Behavioral unit tests cover both the Publishing shell create path (`folder` set, `ownServer` absent) and the legacy `ownServer` path, with proper 2026 Intersoft Apache header, portable `Path.of(...)`, and justified `mkd-code-review[paths.hardcoded_sep]` suppressions citing `#8200` and `#5927/#5898`.
- **[sitesDeliveryServerLocalFolder.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/modules/perc-qa-automation/frontend/tests/publishing/sitesDeliveryServerLocalFolder.spec.js#L111-L131)**: Playwright regression test covers creating a Local server with an explicit folder via Add server and verifying it persists in the Local folder panel without JS/console errors.

### Findings

- `[NON-BLOCKING]` [PSPubServerService.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/projects/sitemanage/src/main/java/com/percussion/pubserver/impl/PSPubServerService.java#L1759-L1761): `resolveOwnServerFolder` gives `publishFolderValue` precedence over `ownServerVal` whenever `publishFolderValue` is non-blank. That is required for the Publishing shell (which edits `folder` while preserving `ownServer` on update) and compatible with Minuet (which omits `folder` for Local), though a hypothetical direct REST caller that round-trips `getPubServer` (which populates both `folder` and `ownServer`) and mutates only `ownServer` would have its `ownServer` edit ignored unless `folder` is also updated or omitted.
- `[NON-BLOCKING]` [PSPubServerServiceExplicitFolderCreateTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/projects/sitemanage/src/test/java/com/percussion/pubserver/impl/PSPubServerServiceExplicitFolderCreateTest.java#L180): `org.mockito.Mockito.atLeastOnce()` is fully qualified while the other `Mockito` helpers are statically imported.

*(Note: Targeted Maven test execution in `projects/sitemanage` hit preexisting compile errors in unrelated `apibridge` classes against the local `~/.m2` `rest` snapshot; none of the touched files had compile errors.)*
