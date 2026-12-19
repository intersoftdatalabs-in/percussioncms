# Pre-push local code review — issue #8558

Sanitized `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` output (LLM stage skipped by operator direction; see agy review below). One in-diff `paths.hardcoded_sep` finding on the URL path passed to `PSUrlUtils.createUrl` is adjudicated intentional with an inline `// mkd-code-review[paths.hardcoded_sep]` suppression citing #8558 and precedents #8555/#6325/#5898/#5910 (same pattern as PSTemplateDao in #8555); all real filesystem sinks in the file were fixed with NIO instead of suppressed.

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

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/share/service/impl/PSThumbnailRunner.java:309` -- *Justification*: : adjudicated intentional (issue #8558, (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon)

First agy pass raised one real in-diff [BLOCK] (global `PSServer.setRxDir(previous)` restore in test teardown could throw on clean CI and skip queue cleanup); fixed by switching the test to the thread-only RxDir override (`PathUtils.setThreadOnlyRxDir`/`unsetThreadOnlyRxDir`, precedent PSAntEditionTaskTest) with cleanup in `finally`, then re-ran builds + both gates. Final sanitized agy output:

Reviewed `git diff origin/main...HEAD` (`a3cac00ac6`, 2 files) against repo `AGENTS.md` and `projects/sitemanage/AGENTS.md`, and verified `PSThumbnailRunnerPathTest` (`5/5` passing via `../../mvnw test -Dtest=PSThumbnailRunnerPathTest`).

**Result:** no actionable regressions.

### Verification notes
- **Cross-platform paths & callers:** All filesystem joins in [PSThumbnailRunner.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a4/projects/sitemanage/src/main/java/com/percussion/share/service/impl/PSThumbnailRunner.java) (`TPL_IMAGES_DIR`, `resolve*`, `delete`, `checkForPageThumbnail`, `handleThumbnailGeneration`, `buildThumbnailsForTemplatesPages`, `getSiteFolder`) use NIO `Path`/`Files` APIs without hardcoded OS separators. All consumers of `PSWorkPackage.getSiteFolderPath()` are internal to `PSThumbnailRunner` and now resolve children via `Path.of(...).resolve(...)` rather than relying on a trailing separator.
- **Suppression check:** The inline `mkd-code-review[paths.hardcoded_sep]` suppression at [PSThumbnailRunner.java:306-309](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a4/projects/sitemanage/src/main/java/com/percussion/share/service/impl/PSThumbnailRunner.java#L306-L309) is properly placed, cites `#8558` and precedents (`#8555/#6325/#5898/#5910`), and accurately guards a URL path passed to `PSUrlUtils.createUrl`.
- **Behavioral tests & cleanup:** [PSThumbnailRunnerPathTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a4/projects/sitemanage/src/test/java/com/percussion/share/service/impl/PSThumbnailRunnerPathTest.java) uses the 2026 Intersoft Data Labs Apache-2.0 header, exercises real filesystem behavior under `@TempDir` via `PathUtils.setThreadOnlyRxDir`, and cleans up both `inProcess`/`PSThumbnailProcessMonitor` and the thread-local RxDir in `@AfterEach`.
- **Other gates:** Pure internal portability refactor (no operator/user/API surface change, so `product-docs/` is N/A); no agent rule files modified.

*(Minor commit-message note, out-of-diff: the commit message still mentions `PSServer.setRxDir save/restore`, while the test itself correctly uses `PathUtils.setThreadOnlyRxDir`/`unsetThreadOnlyRxDir`.)*
