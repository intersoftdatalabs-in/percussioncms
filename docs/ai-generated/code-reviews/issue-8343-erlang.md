## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 29 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### LLM review (agy / gemini-pro-orchestrator-neon)

> First pass findings; both [BLOCK]s fixed in 590929b437 (wire-shaped list wrappers + context-prefixed CTA) with Jackson wire tests. [NON-BLOCKING] rows recorded, not acted on (mount-only deep-link init is fine for route mounts; OVal annotations mirror PSSiteTemplates peer DTO).

### Findings (`git diff origin/main...HEAD`)

#### [BLOCK] 1. Raw `ArrayList` returns break JSON/XML wire serialization under `JacksonContextResolver` (`WRAP_ROOT_VALUE`)
- [PSSiteTemplateService.java:413-430](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-a/projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteTemplateService.java#L413-L430) (`provisionBlogBaseTemplates` returns `new ArrayList<PSTemplateSummary>()` instead of `new PSTemplateSummaryList(results)`).
- [PSSiteTemplateService.java:448-467](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-a/projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteTemplateService.java#L448-L467) (`findBlogTemplateEligibility` returns `new ArrayList<PSBlogTemplateEligibility>()` with no `@JsonRootName`/`@XmlRootElement` + `@JsonFormat(shape = JsonFormat.Shape.ARRAY)` list wrapper).
- [homeApi.ts:535-579](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-a/WebUI/src/main/ts/api~#L535-L579) (`provisionBlogBaseTemplates` uses `unwrapTemplateSummaries`, whose `TEMPLATE_LIST_KEYS` does not include `"ArrayList"`; `fetchBlogEligibilityCatalog` only checks `Array.isArray(data)` or `data.BlogTemplateEligibility`).
- **Impact:** `sitemanage-jax-rs` uses `JacksonContextResolver` (`SerializationFeature.WRAP_ROOT_VALUE`), which serializes raw `ArrayList` instances as `{"ArrayList": [...]}` (every other `List<PSTemplateSummary>` method in `PSSiteTemplateService` wraps its return in `new PSTemplateSummaryList(...)` for this reason). Against a live server:
  1. `fetchBlogEligibilityCatalog()` silently parses `{"ArrayList": [...]}` as `[]`, so no Design template rows show `Blog List` / `Blog Post` badges and both blog-eligibility filters match nothing.
  2. `provisionBlogBaseTemplates()` parses `{"ArrayList": [...]}` as `[]`, so the success banner renders empty names (`"Blog base templates ready: "`).
- **Test gap:** No `JacksonContextResolver` wire-serialization test covers the new endpoints/DTOs (cf. [PSTemplateSummaryListJacksonTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-a/projects/sitemanage/src/test/java/com/percussion/pagemanagement/data/PSTemplateSummaryListJacksonTest.java)), and [design-blog-base-templates.spec.js:108-110](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-a/modules/perc-qa-automation/frontend/tests/design-blog-base-templates.spec.js#L108-L110) only checks `toBeVisible()` on the success banner without asserting template names or verifying any eligibility badge/filter.
- **Fix:** Return `new PSTemplateSummaryList(results)` from `provisionBlogBaseTemplates`; add a `PSBlogTemplateEligibilityList` wrapper (mirroring `PSTemplateSummaryList`) and return it from `findBlogTemplateEligibility()`; add a `JacksonContextResolver` wire test for both response lists and `PSBlogBaseTemplatesRequest`, and assert non-empty names + eligibility badges/filtering in the Playwright spec.

#### [BLOCK] 2. Hardcoded root-relative href drops the `/Rhythmyx` servlet context prefix
- [BlogsWidget.tsx:446](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-a/WebUI/src/main/ts/dashboard/BlogsWidget.tsx#L446) (`href="/cm/app/design/templates?blogBase=1"`).
- **Impact:** When the CMS is served under a servlet context prefix such as `/Rhythmyx` (the default QA/production mount used in [design-blog-base-templates.spec.js:45](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-a/modules/perc-qa-automation/frontend/tests/design-blog-base-templates.spec.js#L45)), clicking this link from `/Rhythmyx/cm/app~` navigates to `/cm/app/design/templates?blogBase=1` and 404s.
- **Fix:** Use `withCmsContextPrefix("/cm/app/design/templates?blogBase=1")` from [paths.ts:52](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-a/WebUI/src/main/ts/api/paths.ts#L52) (or React Router navigation), which preserves `/Rhythmyx` when present and stays `/cm/app/design/templates?blogBase=1` at root.

#### [NON-BLOCKING] 3. `initialBlogBaseOpen` only initializes on mount
- [TemplateLibraryPanel.tsx:115](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-a/WebUI/src/main/ts/design/TemplateLibraryPanel.tsx#L115) (`useState(initialBlogBaseOpen)`).
- If a user navigates to `?blogBase=1` while `TemplateLibraryPanel` is already mounted via in-SPA routing, the prop change will not open the dialog unless synced in a `useEffect`.

#### [NON-BLOCKING] 4. Unused OVal constraints on `PSBlogBaseTemplatesRequest`
- [PSBlogBaseTemplatesRequest.java:40-44](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-a/projects/sitemanage/src/main/java/com/percussion/sitemanage/service/PSBlogBaseTemplatesRequest.java#L40-L44) (`@NotBlank @NotNull`).
- `provisionBlogBaseTemplates` validates blank fields manually (lines 395–401) rather than calling `PSBeanValidationUtils`, so the OVal annotations are currently declarative only.
