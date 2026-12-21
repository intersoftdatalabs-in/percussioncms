## Summary

Machine analysis found **1** finding(s) (1 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 45 analyzed
- In-diff: 0 finding(s); preexisting: 1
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

- `paths.hardcoded_sep` on `projects/sitemanage/src/test/java/com/percussion/apibridge/ApplicationFileAdaptorTest.java:184` -- *Justification*: : adjudicated intentional (issue #8060, same as #6823) — Windows drive-letter security test vector, not an OS path join. (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

**Review summary:** no actionable regressions.

Reviewed `git diff origin/main...HEAD` (47 files, commit `d733751492`):
- **DTOs & Adaptors (`rest/`, `projects/sitemanage/`):** `ApplicationDetail`, `ApplicationFileSummary`, `RelationshipType`, `SearchDef`, and `ViewDef` are cleanly migrated from `List<String>` to `List<DesignGap>`, and their corresponding adaptors emit structured `{ code, message }` entries (`PIPE_IR_GRAPH_WRITE_UNSUPPORTED`, `SR_VIEWS_SEPARATE_CATALOG`, `VW_PACKAGED_IMMUTABLE`, `VW_SEARCHES_SEPARATE_CATALOG`) or empty lists.
- **WebUI (`WebUI/src/main/ts/`):** API helpers normalize `designGaps` via `normalizeContentTypeDesignGaps`, obsolete pipeline regex filters are removed, and all five detail panels render with `designGapKey(g, i)`, `data-gap-code={designGapCode(g)}`, and `formatDesignGap(g)`.
- **Tests & Docs:** Unit tests in `rest/`, `projects/sitemanage/`, and `WebUI/` cover the structured wire shape and rendering; a Playwright spec (`developer-design-gaps-structured-b.spec.js`) and `product-docs/8.2/developer/rest.md` are updated in lockstep.
