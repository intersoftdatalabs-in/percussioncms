# Design: Backlog Refill Vertical Slices — 2026-12-23

Each of the 10 filed issues (`#8949`–`#8958`) is structured as an independent, non-overlapping FAT vertical slice aligned to a single parent epic (`#4530` or `#1690`), milestone `8.2`, priority `p2`, unassigned, unblocked, and labeled `backlog-refill`.

## Slice Allocation

| Issue | Parent | Area | Key Deliverables |
|---|---|---|---|
| `#8949` | `#4530` | i18n / TMX | 10 uncovered `perc.ui.editor@` keys (21 locales) + 8 empty-`<seg>` `CmsUi.tmx` TUs + `SystemResources.tmx` `16363` `fr` fix + empty-`<seg>` guard in `PSTmxCatalogIntegrityTest` |
| `#8950` | `#4530` | i18n / WebUI | Externalize hardcoded English JSX text in `ContextsPanel`, `LogsSection`, `SiteDesignPanel`, `TasksSection`, `ContentList*`, `ServerEditor`, `Edition*`, `DeliveryTypesPanel`, `LogDetailsPanel`, `RoleEditor`, `WorkflowSiteAssign` + 21-locale `CmsUi.tmx` entries |
| `#8951` | `#4530` | Tests + Docs | Vitest suites for 5 zero-ref `auth/` pages + 3 zero-ref `profile/` components + end-user UI walkthroughs for MFA Setup, Reset Password, Verify Email in `product-docs/8.2/admin/authentication-mfa.md` |
| `#8952` | `#4530` | Tests + Hygiene | Dedicated Vitest for `SitePicker`, `StructureActionBar`, `AssemblerPicker`, `SiteRootBrowser`, `useBookmarks`, `pageTemplateXml` + remove `Dashboard.tsx:347` `console.log` + triage `TemplateDetailDrawer.tsx` |
| `#8953` | `#4530` | Tests (Explorer) | Dedicated Vitest for 10 `contentExplorer/*.ts` helpers + `ExplorerListColumnsPanel.tsx` + `ExplorerTreeInlineFolder.tsx` |
| `#8954` | `#1690` | Tests (Developer) | Dedicated Vitest for `slotLists.ts` (15 callers, 0 refs), `contentTypeLists.ts`, `sitesApi.ts`, `userFoldersApi.ts`, and 5 `developer/*.ts` helpers |
| `#8955` | `#4530` | QA (Explorer) | Replace tautological/simulated assertions in `us8-edge-cases-network-failure.spec.js`, `us8-edge-cases-cross-frame.spec.js`, and `us8-edge-cases-concurrent-move.spec.js` |
| `#8956` | `#4530` | QA (Explorer/Pub) | Playwright coverage for `ClearScheduledDates*Dialog`, `OpenTranslationVariantDialog`, `RevisionRestoreConfirmDialog`, `ItemStagedStatusPanel`, `SitePublishingHistoryPanel` + expand 49L `siteOperations.spec.js` |
| `#8957` | `#1690` | QA (Developer) | Playwright coverage for `PipelineHooksEditor`, `VirtualSiteSourcePanel`, `KeywordEditorPanel`, `ItemFilterDetailPanel` |
| `#8958` | `#4530` | QA + Docs | Playwright coverage for `PageTemplateImportDialog`, `PageTemplateDeleteDialog`, `PageTemplateSitesDialog`, `TemplateSlotsPanel` + index `/migration`, `/pages`, `/users` in `developer/rest.md` + fix 4 stale refs in `#000-unified-ui-plan/` |

## Isolation & Merge Safety

- **TMX partitions:** `#8949` strictly excludes `perc.ui.home.modern@Select` (inside `#8894`) and all keys owned by `#8889`–`#8895` and `#8079`/`#8486`/`#8487`. `#8950` adds new keys for previously hardcoded JSX literals only.
- **Test-only slices (`#8952`–`#8954`):** Target disjoint `WebUI/src/test/<area>/` directories so lanes can execute in parallel with minimal conflict risk.
- **QA-only slices (`#8955`–`#8957`):** Target disjoint Playwright spec files (`us8-edge-cases-*`, Explorer/Publishing dialogs & panels, Developer Workbench panels).
- **Docs verification:** Any slice touching `product-docs/8.2/` (`#8951`, `#8958`) preserves frontmatter `id:` stability and verifies via `./scripts/ci-smoke-product-docs.sh`.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
