## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 8 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### LLM review (agy / gemini-helium-low)

No actionable regressions.

### Summary
All 8 files in `git diff origin/main...HEAD` are in scope for `#8673` (`AclResource` community filter endpoints, `AclAdaptor` null-safety fixes, `IAclAdaptor` contract docs, `AclTestAdaptor` stub alignment, behavioral unit tests in both `rest` and `projects/sitemanage`, `product-docs/8.2/developer/rest.md`, and the review report). Both endpoints consistently return an empty `GuidList` (never `null`) for null/empty input or null adaptor/service results, handle `objectType == null` as all types, wrap failures into HTTP 500, and include the 2026 Intersoft Data Labs copyright header on the new test file.

### Findings
- `[NON-BLOCKING]` [AclResource.java](rest/src/main/java/com/percussion/rest/acls/AclResource.java#L341) — `@Consumes(MediaType.APPLICATION_JSON)` is retained on the `@GET /community` endpoint even though it takes no request body (preexisting annotation).

### Erlang independent verification (PR #8705, head 665ed0c45e)

- **Static gate:** `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` — 0 findings, 0 blocking bugs, 8 files analyzed (above).
- **LLM review (agy / gemini-helium-low):** zero in-diff `[BLOCK]` findings explicitly recorded above; one `[NON-BLOCKING]` preexisting nit (`@Consumes` on the body-less `@GET /community`, retained for peer consistency in this resource).
- **Null/empty semantics:** both resource endpoints return an empty `GuidList` (never `null`) for null/empty input and for a null adaptor result; `AclAdaptor` returns empty for null service results in both community methods; `AclTestAdaptor` stub aligned to return empty lists instead of `null`. Unknown communities flow to the service and yield an empty result (HTTP 200).
- **Error policy:** adaptor failures are wrapped as HTTP 500 `WebApplicationException`, consistent with every peer endpoint in `AclResource`.
- **NPE fix:** `AclAdaptor.findObjectsVisibleToCommunities` now maps a null `objectType` to a null `PSTypeEnum`; `PSAclService.findObjectsVisibleToCommunities` treats null type as unfiltered (all types), so the previous `objectType.name()` NPE is fixed, with a regression test. All 90 `ObjectTypeEnum` names exist in `PSTypeEnum`, so the non-null conversion cannot throw for a valid enum value.
- **Tests:** behavioral coverage in `AclResourceTest` (delegation, null/empty, adaptor-null, 500 mapping) and new `AclAdaptorCommunitiesTest` (visible-only filtering, unknown community, null objectType, service-null, failure wrapping, no-service-call on empty input); new test file carries the 2026 Intersoft Data Labs header.
- **Product docs:** `product-docs/8.2/developer/rest.md` "ACLs by community" subsection matches the shipped endpoints, parameters, never-null/empty behavior, and HTTP 500 policy; frontmatter `id` unchanged.
- **Independent build re-verification (JDK 25, disposable worktree, not seat evidence alone):** `cd rest && ../mvnw clean install` → BUILD SUCCESS, Tests run: 2375, Failures: 0. `cd projects/sitemanage && ../../mvnw clean install` → BUILD SUCCESS, Tests run: 5731, Failures: 0, Skipped: 124 (pre-existing). Note: a first sitemanage attempt failed testCompile on unrelated `LocalesAdaptorTest` (`DesignGap` String-vs-structured) because a concurrent lane overwrote the shared `~/.m2` rest SNAPSHOT between the rest install and the sitemanage build; reinstalling PR-head `rest` and building `sitemanage` in one chained shell was green — an environment race, not a PR defect.
- **CI at review:** CodeQL SUCCESS, product-docs build smoke SUCCESS, signed-commits SUCCESS; Windows job SKIPPED (path-filtered); no unresolved review threads.

**Verdict: approve (Erlang LGTM) + agy (gemini-helium-low) zero `[BLOCK]` = dual-model approval. No residuals filed (0 machine findings; the single agy nit is preexisting and non-blocking).**
