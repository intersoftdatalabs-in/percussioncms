## Summary

Machine analysis found **3** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 43 analyzed
- In-diff: 0 finding(s); preexisting: 3
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: WebUI/src/main/ts/assembly/AssemblyHost.tsx:1344 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `AssemblyHost` cognitive=1350 (max 20), cyclomatic=1266 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (2)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:417` -- *Justification*: : adjudicated false positive (#8978) — fake (via in_source_mkd)
- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:426` -- *Justification*: : adjudicated false positive (#8978) — expected (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

Codex review unavailable (usage limit); fell back to agy in plan mode.

no actionable regressions

Note: `git diff origin/main...HEAD` was empty; I reviewed the uncommitted working tree diff (`git diff`) and the untracked files ([SiteCanonicalWireTest.java](rest/src/test/java/com/percussion/rest/sites/SiteCanonicalWireTest.java), [developer-site-canonical.spec.js](modules/perc-qa-automation/frontend/tests/developer-site-canonical.spec.js), and the proof screenshot [issue-9851-site-canonical.png](docs/ai-generated/proofs/issue-9851-site-canonical.png)).

- **REST / sitemanage**: [Site.java](rest/src/main/java/com/percussion/rest/sites/Site.java) tracks `canonicalSpecified` (transient, `@JsonIgnore`, `@XmlTransient`) with `@JsonAlias("isCanonical")` on `setCanonical`, and [SitesAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SitesAdaptor.java) only writes the flag on update when `isCanonicalSpecified()` (or on create), preventing partial PUTs from resetting the stored value.
- **WebUI**: [sitesApi.ts](WebUI/src/main/ts/api/developer/sitesApi.ts) and [SiteDetailPanel.tsx](WebUI/src/main/ts/developer/SiteDetailPanel.tsx) wire `canonical` / `isCanonical` with dirty-checking, Cancel reset, Edit-lock gating, and baseline updates.
- **Tests & Docs**: Unit tests ([SiteCanonicalWireTest.java](rest/src/test/java/com/percussion/rest/sites/SiteCanonicalWireTest.java), [SitesAdaptorCreateUpdateDeleteTest.java](projects/sitemanage/src/test/java/com/percussion/apibridge/SitesAdaptorCreateUpdateDeleteTest.java), [sitesApi.cud.test.ts](WebUI/src/test/ts/api/developer/sitesApi.cud.test.ts), [SiteDetailPanel.test.tsx](WebUI/src/test/ts/developer/SiteDetailPanel.test.tsx)), Playwright E2E ([developer-site-canonical.spec.js](modules/perc-qa-automation/frontend/tests/developer-site-canonical.spec.js)), and product docs ([publishing.md](product-docs/8.2/admin/publishing.md), [sites.md](product-docs/8.2/admin/sites.md)) are all present and consistent.

