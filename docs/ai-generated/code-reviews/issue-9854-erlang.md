# Pre-push local code review — issue #9854

Behavior-preserving extraction of `PSRecycleService.recycleFolder` helpers
(`recycleFolderChildren`, `recycleFolderChild`, `recycleFolderItself`) in
`projects/sitemanage`. Cognitive complexity for `recycleFolder`: **23 before**
(`mkd-code-review complexity.cognitive`, max 20, per #9854) → **not reported
after** (≤20; no `complexity.cognitive` row in the post-refactor report below).
LLM stage of mkd-code-review skipped (`--machine-only`, no Ollama per operator
direction); Codex review run separately below.

## Summary

Machine analysis found **3** finding(s) (3 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 1 analyzed
- In-diff: 0 finding(s); preexisting: 3
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (3)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/recycle/service/impl/PSRecycleService.java:115` -- *Justification*: : adjudicated intentional (issue #6359, same as #5898/#5910/#5927/#6325/#6358) — CMS repository path, not an OS path. (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/recycle/service/impl/PSRecycleService.java:118` -- *Justification*: : adjudicated intentional (issue #6359, same as #5898/#5910/#5927/#6325/#6358) — CMS repository path, not an OS path. (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/recycle/service/impl/PSRecycleService.java:1257` -- *Justification*: : adjudicated intentional (issue #6359, (via in_source_mkd)

</details>


### Codex review

The change extracts existing folder-recycling logic into private helper methods while preserving operation order, branching, and exception handling. No actionable regressions were identified; tests were not run.
