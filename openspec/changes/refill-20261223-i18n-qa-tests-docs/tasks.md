# Tasks: Backlog Refill — 2026-12-23

- [ ] `#8949` (`#4530`) `CmsUi.tmx` uncovered residual & empty-`<seg>` parity: 10 `perc.ui.editor@` non-N–Z keys + 8 empty-`<seg>` TUs + `SystemResources.tmx` `16363` `fr` fix + empty-`<seg>` guard in `PSTmxCatalogIntegrityTest`
- [ ] `#8950` (`#4530`) Externalize remaining hardcoded English JSX UI text in Publishing (`ContextsPanel`, `LogsSection`, `SiteDesignPanel`, `ContentList*`, `ServerEditor`, `Edition*`, `DeliveryTypesPanel`, `LogDetailsPanel`), Admin (`TasksSection`), & WorkflowAdmin (`RoleEditor`, `WorkflowSiteAssign`) + 21-locale `CmsUi.tmx`
- [ ] `#8951` (`#4530`) Auth & Profile vertical slice: Vitest for 5 zero-ref `auth/` pages + 3 zero-ref `profile/` components + end-user UI walkthroughs for MFA Setup, Reset Password, Verify Email in `product-docs/8.2/admin/authentication-mfa.md`
- [ ] `#8952` (`#4530`) WebUI untested active components/hook/API (`SitePicker`, `StructureActionBar`, `AssemblerPicker`, `SiteRootBrowser`, `useBookmarks`, `pageTemplateXml`) + remove `Dashboard.tsx:347` `console.log` + triage `TemplateDetailDrawer.tsx`
- [ ] `#8953` (`#4530`) Content Explorer helper & subcomponent Vitest closure (10 `contentExplorer/*.ts` helpers + `ExplorerListColumnsPanel.tsx`, `ExplorerTreeInlineFolder.tsx`)
- [ ] `#8954` (`#1690`) Developer API & helper Vitest closure (`slotLists.ts` with 15 callers/0 refs + `contentTypeLists.ts`, `sitesApi.ts`, `userFoldersApi.ts` + 5 `developer/*.ts` helpers)
- [ ] `#8955` (`#4530`) Explorer QA: replace 3 tautological/simulated `us8-edge-cases-*.spec.js` Playwright specs with real E2E assertions
- [ ] `#8956` (`#4530`) Explorer & Publishing Playwright coverage: `ClearScheduledDates*Dialog`, `OpenTranslationVariantDialog`, `RevisionRestoreConfirmDialog`, `ItemStagedStatusPanel`, `SitePublishingHistoryPanel` + expand 49L `publishing/siteOperations.spec.js`
- [ ] `#8957` (`#1690`) Developer Workbench Playwright coverage: `PipelineHooksEditor`, `VirtualSiteSourcePanel`, `KeywordEditorPanel`, `ItemFilterDetailPanel`
- [ ] `#8958` (`#4530`) Design SPA Playwright coverage (`PageTemplateImportDialog`, `PageTemplateDeleteDialog`, `PageTemplateSitesDialog`, `TemplateSlotsPanel`) + index `/migration`, `/pages`, `/users` in `product-docs/8.2/developer/rest.md` + fix 4 stale refs in `docs/ai-generated/tasks/#000-unified-ui-plan/`

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
