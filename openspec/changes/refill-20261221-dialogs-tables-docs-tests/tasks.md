# Tasks: Refill `2026-12-21` (`#8764`–`#8776`)

- [ ] `#8764` (`#4530`) Explorer Native Dialogs (A): Replace `window.alert`/`confirm`/`prompt` in `ContentExplorerShell.tsx:2882,4444`, `FolderSecurityPanel.tsx:175`, and `ReducedActions.tsx:197,202` + Vitest + Playwright.
- [ ] `#8765` (`#4530`) Explorer Native Dialogs (B): Remove 34 `window.confirm`/`prompt` fallbacks in `WebUI/src/main/ts/contentExplorer/actionDispatch.ts` + Vitest + Playwright.
- [ ] `#8766` (`#4530`) Publishing Native Dialogs (A): Replace 13 `window.confirm`/`prompt` calls in `SiteWorkspace.tsx`, `RuntimeSection.tsx`, `StatusSection.tsx`, `DesignSection.tsx`, and `dirtyFormContext.tsx` + Vitest + Playwright.
- [ ] `#8767` (`#4530`) Publishing Native Dialogs (B): Replace 9 `window.confirm` calls in `ServerEditor.tsx`, `ContentListEditor.tsx`, `ContextsPanel.tsx`, `DeliveryTypesPanel.tsx`, and `EditionEditor.tsx` + Vitest + Playwright.
- [ ] `#8768` (`#4530`) Admin & Workflow Admin Native Dialogs: Replace 10 `alert`/`confirm`/`window.confirm` calls across `TaskLogsSection.tsx`, `TasksSection.tsx`, `CategoriesSection.tsx`, `RolesSection.tsx`, `UsersSection.tsx`, and `WorkflowSection.tsx` + externalize `TasksSection.tsx:83` to `CmsUi.tmx` + parity test + Vitest + Playwright.
- [ ] `#8769` (`#4530`) Editor & Shell Singleton Native Dialogs: Replace 12 `window.confirm` sites across `EditorHost.tsx` (8), `ArchitectureShell.tsx:216`, `AssemblyHost.tsx:1475`, `GoogleSetupWidget.tsx:177`, and `WidgetBuilderApp.tsx:209` + Vitest + Playwright.
- [ ] `#8770` (`#4530`) UI-TABLE-01 (Design & Editor): Convert 6 read-only raw `<table>` elements in `PageTemplateLayoutPanel.tsx:472`, `TemplateSourceEditor.tsx:719`, `TemplateVersionHistoryPanel.tsx:301`, `EditorSiteImpactPanel.tsx:187,213`, and `EditorWorkflowHistoryPanel.tsx:98` to `SimpleCatalogTable` + Vitest + Playwright check.
- [ ] `#8771` (`#4530`) Product docs: Document `/i18n/corrections` and index 16 missing `@Path` resources in `product-docs/8.2/developer/rest.md` + `scripts/ci-smoke-product-docs.sh`.
- [ ] `#8772` (`#4530`) QA Depth: Add `SiteRootBrowser.tsx` Playwright spec and expand `admin-auth-readiness.spec.js` & `admin-server-console.spec.js` on H2.
- [ ] `#8773` (`#1690`) Developer WebUI Vitest (A): Add behavioral unit tests for `WorkflowContentTypesSection`, `WorkflowDescriptionSection`, `WorkflowGeneralTabSection`, `WorkflowMetadataSection`, `WorkflowRenameSection`, `WorkflowStepsTabSection`, and `WorkflowCatalogTable`.
- [ ] `#8774` (`#1690`) Developer WebUI Vitest (B): Add behavioral unit tests for `ContentTypeItemExitsSection`, `DisplayFormatRenameSection`, `SearchRenameSection`, `SiteRenameSection`, and `ViewRenameSection`.
- [ ] `#8775` (`#1690`) Developer WebUI Vitest (C): Add behavioral unit tests for `CommunityCatalogTable`, `DeveloperShellContext`, `DisplayFormatCatalogTable`, `PipelineCatalogPicker`, `SystemDefConditionalEditor`, and `UserFolderBar`.
- [ ] `#8776` (`#1690`) Developer Backend: Resolve or retire dead `MkdGcmCorrectionService.java:76,90` `return null; // TODO` stub + JUnit coverage.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
