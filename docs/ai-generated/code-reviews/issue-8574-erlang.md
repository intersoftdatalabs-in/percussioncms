# Erlang review — issue #8574 (rest: paths.hardcoded_sep adjudication)

Branch: fix/issue-8574-templates-hardcoded-sep against origin/main.

## Pre-push local code review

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

- `paths.hardcoded_sep` on `rest/src/main/java/com/percussion/rest/templates/TemplatesResource.java:666` -- *Justification*: : adjudicated intentional (issue #8574, (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon)

**no actionable regressions**

Reviewed `git diff origin/main...HEAD` (`52846871cf`) against repo `AGENTS.md` and [rest/AGENTS.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a5/rest/AGENTS.md):

- **Implementation** ([TemplatesResource.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a5/rest/src/main/java/com/percussion/rest/templates/TemplatesResource.java#L606-L717)): Mirrors [ContentTypesResource.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a5/rest/src/main/java/com/percussion/rest/contenttypes/ContentTypesResource.java#L1077-L1168) for `EXPORT_FILENAME_FORBIDDEN`, `exportFilename`, `contentDispositionAttachment`, `asciiFilenameFallback`, and `rfc5987Encode`. Both `/` and `\` plus Windows-unsafe characters (`* ? < > | : "`) are sanitized at the HTTP filename layer, and UTF-8 percent-encoding is valid RFC 5987.
- **Suppression verification** ([TemplatesResource.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a5/rest/src/main/java/com/percussion/rest/templates/TemplatesResource.java#L661-L666)): `// mkd-code-review[paths.hardcoded_sep]` is placed immediately above the RFC 6266 wire literal (`"\"; filename*=UTF-8''"`), cites issue `#8574` and precedents (`#6525`, `#6759`), and accurately documents that `\"` is a Java string escape for a quoted header parameter rather than a filesystem path separator.
- **Tests** ([TemplatesResourceDetailTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a5/rest/src/test/java/com/percussion/rest/templates/TemplatesResourceDetailTest.java#L357-L423)): Covers all forbidden characters, ASCII and non-ASCII `contentDispositionAttachment`, and end-to-end `exportTemplate` responses; `./mvnw -pl rest -Dtest=TemplatesResourceDetailTest test` passed (41/41).
