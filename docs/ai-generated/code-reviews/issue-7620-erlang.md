## Summary

Machine analysis found **6** finding(s) (6 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- In-diff: 5 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (6)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2268` -- *Justification*: : adjudicated intentional (issue #7615) — (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2454` -- *Justification*: : adjudicated intentional (issue (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2456` -- *Justification*: : same adjudication as above (issue #7615). (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2463` -- *Justification*: : adjudicated intentional (issue (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2465` -- *Justification*: : same adjudication as above (issue #7615). (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2474` -- *Justification*: : adjudicated intentional (issue (via in_source_mkd)

</details>
The extraction preserves the existing folder-copy behavior, and no actionable regressions were identified. Test execution was blocked by Mockito MockMaker initialization errors affecting all 10 tests, so runtime verification remains incomplete.

### Codex review

The extraction preserves the existing folder-copy behavior, and no actionable regressions were identified. Test execution was blocked by Mockito MockMaker initialization errors affecting all 10 tests, so runtime verification remains incomplete.

Reviewer note (2026-12-03): the MockMaker block is a Codex-sandbox environment artifact (default `java` on this host is 1.8). The module gate ran clean under the repo JDK 21 toolchain: FULL `projects/sitemanage` `clean install` → BUILD SUCCESS, Tests run: 4513, Failures: 0, Errors: 0, Skipped: 125, including `PSItemServiceCopyTest` 10/10 green.
