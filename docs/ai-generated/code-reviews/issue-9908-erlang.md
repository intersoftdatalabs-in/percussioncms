## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 21 analyzed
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

Codex review unavailable (usage limit); agy fallback used per contract.

No actionable regressions.

Reviewed `git diff origin/main...HEAD` (22 files, `+1429 / -82`):
- **REST / API bridge**: `secret`, `restartRequired`, and `type` facet filters are added consistently across [IConfigurationCatalogAdaptor.java](rest/src/main/java/com/percussion/rest/configcatalog/IConfigurationCatalogAdaptor.java), [ConfigurationCatalogAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/ConfigurationCatalogAdaptor.java), [ConfigurationCatalogFacets.java](rest/src/main/java/com/percussion/rest/configcatalog/ConfigurationCatalogFacets.java), and [ConfigurationCatalogResource.java](rest/src/main/java/com/percussion/rest/configcatalog/ConfigurationCatalogResource.java), with invalid booleans rejected with HTTP 400, `exportEntries` delegating to `listEntries` for parity and masking, and `facets.getTypes()` null-guarded and derived from visible entries only.
- **WebUI / tests / docs**: [CatalogFilterBar.tsx](WebUI/src/main/ts/admin/configuration/CatalogFilterBar.tsx), [ConfigurationCatalogSection.tsx](WebUI/src/main/ts/admin/configuration/ConfigurationCatalogSection.tsx), [configurationCatalogUrl.ts](WebUI/src/main/ts/admin/configuration/configurationCatalogUrl.ts), [configcatalog.ts](WebUI/src/main/ts/api/configcatalog.ts), [configuration-catalog.md](product-docs/8.2/admin/configuration-catalog.md), and matching JUnit/Vitest/Playwright tests are in sync.

Note: I did not run the Maven/Vitest/Playwright suites during this read-only diff review.
