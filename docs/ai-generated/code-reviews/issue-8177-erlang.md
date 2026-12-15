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

All three agy [BLOCK] findings were fixed and re-verified: (1) site-side template names resolved on read (UUID fallback); (2) 400 (not 500) for malformed association entries; (3) anchored GUID-triple regex on both panels. A later interface-@Transactional placement fix, native-SQL join sync, and CXF UNWRAP empty-array SiteJsonReader round out the review-driven changes.

> **Note:** `git diff origin/main...HEAD` was empty because the changes on `fix/issue-8177-template-site-assoc` are currently uncommitted in the working tree (20 modified files + 1 untracked test file). This review covers the working-tree diff against `origin/main` plus [SitesAdaptorAssociatedTemplatesTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/projects/sitemanage/src/test/java/com/percussion/apibridge/SitesAdaptorAssociatedTemplatesTest.java).

### `[BLOCK]`

1. **[SitesAdaptor.java:1782-1791](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/projects/sitemanage/src/main/java/com/percussion/apibridge/SitesAdaptor.java#L1782-L1791)** & **[SitesAdaptorAssociatedTemplatesTest.java:119-120,192-193](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/projects/sitemanage/src/test/java/com/percussion/apibridge/SitesAdaptorAssociatedTemplatesTest.java#L119-L120)** — `toTemplateRef(IPSGuid)` sets `ref.setName(String.valueOf(templateGuid.getUUID()))` instead of resolving the template's actual name.
   - **Impact:** Violates the `Site.associatedTemplates` contract (`name + guid`): the **Name** column in `SiteDetailPanel` displays numeric UUIDs (e.g. `"42"`) instead of template names (e.g. `"site.base"`), breaks client-side duplicate detection in `SiteDetailPanel.tsx:241` when a user enters the template's real name, and fails name-based resolution if `guid` is absent. `SitesAdaptorAssociatedTemplatesTest` masks this by asserting only `size() == 1` without checking `getName()`.
   - **Fix:** Resolve the template name (from `site.getAssociatedTemplates()` or `assemblyService()`), falling back to the UUID string only if lookup fails, and assert the resolved template name in `SitesAdaptorAssociatedTemplatesTest`.

2. **[SitesResource.java:177-190](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/rest/src/main/java/com/percussion/rest/sites/SitesResource.java#L177-L190)** & **[SitesAdaptor.java:1721,1748,1762,1773](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/projects/sitemanage/src/main/java/com/percussion/apibridge/SitesAdaptor.java#L1721-L1774)** — Invalid `associatedTemplates` input returns HTTP 500 instead of 400.
   - **Impact:** `SitesAdaptor` throws `IllegalArgumentException` for `null` elements, wildcard `*` names, missing `name`/`guid`, and malformed GUIDs, but unlike `TemplatesResource.updateTemplate`, `SitesResource.updateSite` does not catch `IllegalArgumentException` and wraps it in `500 INTERNAL_SERVER_ERROR`.
   - **Fix:** Catch `IllegalArgumentException` in `SitesResource.updateSite` and map it to `400 BAD_REQUEST` (or throw `WebApplicationException(..., 400)` in `SitesAdaptor`), and add a unit test verifying 400 on invalid `associatedTemplates` entries.

3. **[SiteDetailPanel.tsx:168-172,232](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/WebUI/src/main/ts/developer/SiteDetailPanel.tsx#L168-L172)** — Unanchored GUID regex misclassifies valid template names as GUIDs.
   - **Impact:** `const looksLikeGuid = /^\d+-\d+/.test(trimmed)` (line 232) has no `$` anchor and `isAllowedTemplateInput` (line 171) accepts 2-part `/^\d+-\d+(-\d+)?$/`. Any template name starting with digits and a hyphen (e.g. `2026-01-hero`) is sent as `{ guid: { stringValue: "2026-01-hero" } }` instead of `{ name: "2026-01-hero" }`, causing server-side GUID parsing to fail.
   - **Fix:** Use the anchored triple regex `/^\d+-\d+-\d+$/` (matching `PERC_GUID_RE` in `TemplateDetailPanel.tsx:440`) for both `isAllowedTemplateInput` and `looksLikeGuid`.

---

### `[NON-BLOCKING]`

1. **[TemplateAdaptor.java:1601-1610](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/projects/sitemanage/src/main/java/com/percussion/apibridge/TemplateAdaptor.java#L1601-L1610)** — If `associatedSites` is an empty list `[]` and `siteManager == null`, `validateAssociatedSites` does not check `siteManager == null`, so `asm.saveTemplate(current)` persists before `replaceAssociatedSites` throws 503. Checking `siteManager == null` up front in `validateAssociatedSites` keeps empty-list clears atomic too.
2. **[TemplateAdaptor.java:1743,1774](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/projects/sitemanage/src/main/java/com/percussion/apibridge/TemplateAdaptor.java#L1743-L1775)** — `addTemplateToSite` and `removeTemplateFromSite` call `siteManager.loadSite(site.getGUID())` instead of `siteManager.loadSiteModifiable(site.getGUID())`. Both delegate to `findSiteFromDatabase` in `PSSiteManager` today, but `loadSiteModifiable` matches the mutating contract used by `SitesAdaptor`.
3. **[sites.md:108](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/product-docs/8.2/admin/sites.md#L108)** — Prose still reads "and three tabs:" above the updated four-tab list (General, Source & Nav, Templates, Security).

### Codex review (fallback)

Overlapping [P2]s fixed as above; the site-side no-op was traced to CXF UNWRAP dropping empty arrays and fixed with SiteJsonReader (same pattern as #4465). Final static gate: 0 findings (0 blocking, 0 in-diff).

The site-side association read path can turn a load failure into destructive replacement and returns UUIDs in place of template names. The new site editor also lacks its required end-to-end coverage.

Full review comments:

- [P2] Preserve association-load failures instead of returning an empty set — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/projects/sitemanage/src/main/java/com/percussion/apibridge/SitesAdaptor.java:1671-1674
  If the association query fails, this catch returns a successful detail response with `associatedTemplates: []`. The editor treats that as the complete baseline, so adding a template and saving subsequently replaces all existing associations with only the new template. Propagate the failure or explicitly mark associations unavailable and disable association writes until they load successfully.

- [P2] Resolve template names for site association responses — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/projects/sitemanage/src/main/java/com/percussion/apibridge/SitesAdaptor.java:1789-1789
  Every existing or newly saved association is returned with its numeric UUID as `name`, rather than its actual template name. Consequently, the site's Templates tab displays numbers after saving or reopening, and its name-based duplicate check cannot recognize an already-associated template. Resolve the template's actual name when constructing this reference instead of labeling the UUID as a name.

- [P2] Add Playwright coverage for the site-side association editor — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/WebUI/src/main/ts/developer/SiteDetailPanel.tsx:502-506
  The new site Templates tab has only mocked component coverage: the changed Playwright spec exercises the template-side Sites tab and never opens this editor or calls its save flow. Add a site-side add/remove/save/reload scenario to verify the independent `associatedTemplates` endpoint and rendering. This companion is required by [WebUI/AGENTS.md:228–238](WebUI/AGENTS.md#L228-L238), which requires Playwright assertions for changed screen behavior even when a live CMS is unavailable locally.
