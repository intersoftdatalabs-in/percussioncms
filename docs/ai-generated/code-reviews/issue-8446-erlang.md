# Pre-push code review — issue #8446

Branch: `fix/issue-8446-sitemanage-cognitive-complexity` (commit `ff8204f7c4`).

Behavior-preserving decomposition of the two preexisting `complexity.cognitive` rows in
`PSSiteSectionService` (`getBlogPosts` and `loadSiteSection`): private helpers extracted,
public signatures unchanged, behavioral tests added for the decomposed paths. No product
behavior / REST / WebUI surface change (C5 N/A).

## Static review (`mkd-code-review --machine-only`)

## Summary

Machine analysis found **11** finding(s) (11 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 3 analyzed
- In-diff: 0 finding(s); preexisting: 11
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (11)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:323` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:384` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:398` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:416` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:550` -- *Justification*: : adjudicated FP (issue #8445) — escaped double (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:1218` -- *Justification*: : adjudicated FP (issue #8445) — escaped (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:2119` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:2124` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:2805` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:2851` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:2963` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon)

**Verdict:** no actionable regressions.

Reviewed `git diff origin/main...HEAD` (commit `ff8204f7c4`) across [PSSiteSectionService.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane2-a/projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java), [PSSiteSectionServiceBlogTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane2-a/projects/sitemanage/src/test/java/com/percussion/sitemanage/service/impl/PSSiteSectionServiceBlogTest.java), and [PSSiteSectionServiceLoadSiteSectionTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane2-a/projects/sitemanage/src/test/java/com/percussion/sitemanage/service/impl/PSSiteSectionServiceLoadSiteSectionTest.java). Both `getBlogPosts` and `loadSiteSection` decompositions are behavior-preserving, the new test file carries the required Intersoft 2026 Apache 2.0 header, no OS path portability issues were introduced, and `product-docs/` is N/A for a pure internal refactor.

### Findings

- **[NON-BLOCKING]** [PSSiteSectionServiceBlogTest.java:527-528](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane2-a/projects/sitemanage/src/test/java/com/percussion/sitemanage/service/impl/PSSiteSectionServiceBlogTest.java#L527-L528), [PSSiteSectionServiceBlogTest.java:565](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane2-a/projects/sitemanage/src/test/java/com/percussion/sitemanage/service/impl/PSSiteSectionServiceBlogTest.java#L565), [PSSiteSectionServiceBlogTest.java:605](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane2-a/projects/sitemanage/src/test/java/com/percussion/sitemanage/service/impl/PSSiteSectionServiceBlogTest.java#L605): Uses fully-qualified `java.util.List`, `java.util.ArrayList`, and `com.percussion.comments.data.PSCommentsSummary` inline even though `java.util.List` is already imported and the others can be imported.
- **[NON-BLOCKING]** [PSSiteSectionServiceLoadSiteSectionTest.java:709](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane2-a/projects/sitemanage/src/test/java/com/percussion/sitemanage/service/impl/PSSiteSectionServiceLoadSiteSectionTest.java#L709): `MockitoAnnotations.openMocks(this)` returns an `AutoCloseable` that is not closed in `@AfterEach` (or replaced with `@ExtendWith(MockitoExtension.class)`), though this matches the existing style in `PSSiteSectionServiceBlogTest`.

### Verification

- Ran `cd projects/sitemanage && ../../mvnw test -Dtest=PSSiteSectionServiceBlogTest,PSSiteSectionServiceLoadSiteSectionTest`: 19 tests run, 0 failures, 0 errors.
