# Code review — issue #8160 (Residual: FolderAdaptor.java complexity.cognitive)

Branch: fix/issue-8160-folderadaptor-complexity
Date (UTC): 2026-12-13

## Static gate (mkd-code-review --machine-only, advisory, vs origin/main)

## Summary

Machine analysis found **2** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 1 analyzed
- In-diff: 0 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (2)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:2079` -- *Justification*: : adjudicated intentional (issue #6257) — (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:2367` -- *Justification*: : adjudicated intentional (issue #8113, (via in_source_mkd)

</details>

## LLM review (agy / gemini-pro-orchestrator-neon, read-only plan mode)

Raw verdict is in `scratch/agy-review-8160-clean.md` (sanitized). Summary:

- One [BLOCK]: missing behavioral unit tests for the refactored non-trivial
  logic. Mitigation: added
  `projects/sitemanage/src/test/java/com/percussion/apibridge/FolderAdaptorRefactorTest.java`
  (4 tests) driving the same public entry points (`updateFolder` new-folder
  flow, public `getFolder`) — section-link missing-target error, default
  subsection type + template inheritance, site/path resolution with default
  workflow, and missing-path `FolderNotFoundException` mapping.
- Three [NON-BLOCKING]s recorded, not fixed (preexisting semantics carried
  verbatim on purpose: dead `extLinkPath` local, `loadFolderSummary` throws
  clause mirroring the method it was extracted from, `existingFolder`
  null-check asymmetry). No new logic, so no behavior change; the full
  `projects/sitemanage` suite stays green.
