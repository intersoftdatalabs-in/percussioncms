# Erlang review — issue 8730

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

Reviewed `git diff origin/main...HEAD` (`e235df7f14 feat(WebUI): promote SimpleCatalogTable and migrate Explorer tables`):

- [WebUI/src/main/ts/components/CatalogTable.tsx](WebUI/src/main/ts/components/CatalogTable.tsx): Promotes `SimpleCatalogTable`, `CatalogHint`, and `CatalogStatus` with Apache 2.0 / 2026 Intersoft Data Labs copyright header, safe `rowDataProps` filtering (skips non-`data-*` and `data-testid` overrides), `isCellSpec` narrowing, optional `wrapInScrollContainer` (defaults to `true`), and customizable `role`/`tabIndex`/`onKeyDown` on rows.
- [WebUI/src/main/ts/developer/CatalogTable.tsx](WebUI/src/main/ts/developer/CatalogTable.tsx): Re-exports the promoted implementation to preserve existing imports.
- Explorer migrations ([DetailList.tsx](WebUI/src/main/ts/contentExplorer/DetailList.tsx), [LifecycleAnalysisPanel.tsx](WebUI/src/main/ts/contentExplorer/LifecycleAnalysisPanel.tsx), [RevisionRestoreConfirmDialog.tsx](WebUI/src/main/ts/contentExplorer/RevisionRestoreConfirmDialog.tsx), [RevisionsPanel.tsx](WebUI/src/main/ts/contentExplorer/RevisionsPanel.tsx), [TranslationsPanel.tsx](WebUI/src/main/ts/contentExplorer/TranslationsPanel.tsx)): Preserve existing `data-testid`, `scope`, `dataAttrs`, and styling contracts.
- [WebUI/src/test/ts/developer/CatalogTable.test.tsx](WebUI/src/test/ts/developer/CatalogTable.test.tsx): Adds behavioral tests covering the re-export identity, cell specs, column ARIA attributes, custom row keyboard/drag handlers, `wrapInScrollContainer={false}`, and `onKeyDown` replacing default Enter/Space activation.
