# OpenSpec Refill Design: FAT Vertical-Slice Grouping

- **Baseline:** `origin/main` (`2ee8cd852d`)
- **Parents:** `#4530` (slices 1–7), `#1690` (slices 8–13)

## Design Principles

Each slice is scoped as a **FAT vertical slice** that ships backend/DTO + UI + unit/Playwright verification + `product-docs/8.2/` check in one cohesive PR rather than micro-slices.

### Slice Group 1: Public `rest/actions` Stub Closure (#4530, Slices 1–3)
- `rest/src/main/java/com/percussion/rest/actions/ActionMenuResource.java:214-217` and `projects/sitemanage/src/main/java/com/percussion/apibridge/ActionMenuAdaptor.java:296-303` return empty lists (`// Not implemented yet (UI-03 later)`), and `ActionMenuResourceTest.java:604-607` pins the stub. Wire to workflow transitions service.
- `ActionMenuAdaptor.java:306-316` ignores `contentIds` and calls `getContentTypeMenus(null)`. Honor folder/selection context.
- `ActionMenuResource.java:193-196` returns `new ActionMenu[0]`. Wire to `IActionMenuAdaptor` / `IPSUiDesignWs`.

### Slice Group 2: Active Assembly & Content Editor TMX Parity (#4530, Slices 4–5)
- Direct script verification against `modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx` on `2ee8cd852d`:
  - `WebUI/src/main/ts/assembly/messages.ts`: 121 keys defined, 4 in `CmsUi.tmx`, **117 missing**.
  - `WebUI/src/main/ts/editor/messages.ts`: 658 keys defined, 138 in `CmsUi.tmx`, **520 missing**.
  - `WebUI/src/main/ts/contentExplorer/messages.ts`: 1131 keys defined, 1128 in `CmsUi.tmx`, **3 missing** (not filed as a separate backlog slice; non-en backfill is already tracked in `#8079`/`#8486`/`#8487`).
- Each slice adds the missing English catalog entries (plus ship-matrix baseline parity consistent with `perc-i18n` tests) and adds an automated parity gate test.

### Slice Group 3: Product Docs & Explorer QA Hardening (#4530, Slices 6–7)
- `product-docs/8.2/admin/` currently lacks dedicated pages for Content Editor and Active Assembly (including Assembly Compare, `RichTextToolbar`, and slot drag-and-drop). Add pages with stable `id:` frontmatter and smoke-check with `scripts/ci-smoke-product-docs.*`.
- `modules/perc-qa-automation/frontend/tests/contentExplorer.spec.js:26-28,59,77` carries two `test.skip` markers from 2026-07-19; `explorer-inbox.spec.js:173,232` and `explorer-preview-view.spec.js:487` carry conditional skips tied to `specs/2400-dce-explorer-parity/contracts/gap-matrix.md:19,24`.

### Slice Group 4: `REST-GAPS-01` Completion (#1690, Slices 8–9)
- `DesignGap` (`rest/src/main/java/com/percussion/rest/DesignGap.java:28,59`) is adopted on 6 DTOs (`#2903`).
- `git grep -n "List<String> designGaps" rest/src/main/java/` confirms **10 DTOs** still use `List<String>`:
  - **Slice 8 (Core/Content & System):** `SharedFieldGroupDetail.java:41`, `SystemDefDetail.java:39`, `ControlDef.java:31`, `LocaleDetail.java:44`, `ServerConfigSummary.java:33`.
  - **Slice 9 (Pipelines/Apps/Relationships/UI):** `ApplicationDetail.java:69`, `ApplicationFileSummary.java:61`, `RelationshipType.java:100`, `SearchDef.java:102`, `ViewDef.java:91`.
- Fold removal of stale-gap stripping helpers (`LocaleDetailPanel.tsx:230-232`, `ActionMenuDetailPanel.tsx:1501`, `ExtensionDetailPanel.tsx:502`, `ServerConfigDetailPanel.tsx:297`) into the corresponding slice where the backend adaptor stops emitting stale gap text.

### Slice Group 5: `UI-TABLE-01` Residual (#1690, Slices 10–12)
- `#2087` adopted `CatalogTable`/`SimpleCatalogTable` on list catalogs and control params. Raw `<table>` remains in ~17 Developer detail/dialog files. Split by module family into 3 cohesive slices:
  - **Slice 10:** `PipelineDetailPanel.tsx` (7 tables: lines 1721, 1764, 1811, 5700, 7759, 8091, 8870).
  - **Slice 11:** Assembly & UI Elements (`ActionMenuDetailPanel.tsx`, `TemplateDetailPanel.tsx`, `SlotDetailPanel.tsx`, `DisplayFormatDetailPanel.tsx`, `SearchDetailPanel.tsx`, `ViewDetailPanel.tsx`).
  - **Slice 12:** Content, Relationships, Security & Workflow (`RelationshipTypeDetailPanel.tsx`, `ContentTypeDetailPanel.tsx`, `SharedFieldGroupDetailPanel.tsx`, `CommunityDetailPanel.tsx`, `ItemFilterDetailPanel.tsx`, `SiteDetailPanel.tsx`, `ObjectAclSection.tsx`, `WorkflowStepsTabSection.tsx`, `WorkflowStepRoleAssignmentSection.tsx`, `AutoTranslationsPanel.tsx`, `LocaleAutoTranslationsSection.tsx`, `DeveloperPreferencesPanel.tsx`, `SnippetLibraryDialog.tsx`, `SystemDefConditionalEditor.tsx`, `WorkflowAssociationDialog.tsx`).

### Slice Group 6: Stale Tracker & Doc Reconciliation (#1690, Slice 13)
- Update stale claims in `specs/008-dce-phase3-action-depth/`, `specs/992-react-content-explorer/`, `specs/996-react-active-assembly/`, `docs/developer-module/data-pipeline-server-runtime-map.md:98-107`, and `docs/ai-generated/tasks/developer-module-p0/content-type-api-gaps.md:83`.
