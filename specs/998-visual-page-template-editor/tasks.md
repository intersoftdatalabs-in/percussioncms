# Tasks: Visual Item / Page / Template Editor (CM1 Parity)

**Spec**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Gap Matrix**: [checklists/cm1-parity-gap-matrix.md](./checklists/cm1-parity-gap-matrix.md)

## Phase 1 — Parity Audit & Canvas Protocol

- [x] **T001**: Audit legacy CM1 `view=design` / `editTemplate` / `view=editor` screens and confirm every row in `checklists/cm1-parity-gap-matrix.md` (status, owner, FR mapping). *(#8961, 2026-12-23: all 35 rows verified against live code; owner + evidence columns added; 0 status flips, 4 surface corrections.)*
- [x] **T002**: Audit `rest/` (`PagesResource.java`, `TemplatesResource.java`, `AssetsResource.java`) and `sitemanage` template/page layout endpoints; list any missing OpenAPI operations for layout overrides and shared/local asset promotion/detachment. *(#8961, 2026-12-23: see `checklists/public-rest-gap-inventory.md`, gaps G1–G6; G4/G5 filed as residual #8975, G1/G2/G6 owned by #8969, G3 by #8967.)*
- [ ] **T003**: Design and implement typed, origin-checked iframe `postMessage` canvas protocol module (shared by `WebUI/src/main/ts/design/` and `WebUI/src/main/ts/assembly/`) with Vitest unit tests.
- [ ] **T004**: Add shared responsive viewport preset helper (Desktop / Tablet / Mobile / Custom width) and keyboard focus-management helper with Vitest tests.

## Phase 2 — Page Template Visual Layout Canvas

- [x] **T005**: Integrate live visual preview canvas alongside the region tree in `WebUI/src/main/ts/design/PageTemplateLayoutEditor.tsx` with bidirectional hover/select synchronization and Vitest tests. *(#8963: in-page structured visual preview canvas (`design-layout-canvas`) sharing selection/hover state with the region tree; payload-free of the T003 iframe `postMessage` protocol, whose wiring lands with #8994 integration. Vitest: canvas↔tree region/widget sync in `PageTemplateLayoutEditor.test.tsx`; selection resolution in `pageTemplateLayoutModel.test.ts`.)*
- [x] **T006**: Add undo/redo history stack and dirty-state navigation guard to `pageTemplateLayoutModel.ts` / `PageTemplateLayoutEditor.tsx` with Vitest tests. *(#8963: pure `LayoutHistory` helpers in `pageTemplateLayoutModel.ts`; undo/redo toolbar + keyboard shortcuts, Back confirm guard, `beforeunload` warning, and unsaved-changes indicator. Vitest covers history push/undo/redo/caps and guard behavior.)*
- [x] **T007**: Implement drag-and-drop region split/nest/reorder/remove on the canvas with accessible keyboard equivalents in the region tree. *(#8964: `LayoutCanvas.tsx` nested region boxes with before/after/inside drop zones, split/new-region handles, widget-region drags; pure `splitRegion`/`reorderRegion`/`moveRegion`/`nestRegion`/`outdentRegion`/`moveWidgetToRegion` helpers in `pageTemplateLayoutModel.ts`; region-tree keyboard equivalents Alt+Arrow reorder/nest/outdent, S split, Delete remove plus explicit action buttons.)*
- [x] **T008**: Implement searchable widget palette with drag-and-drop placement onto canvas regions and contextual widget configuration/properties drawer. *(#8964: `WidgetPalette.tsx` searchable catalog with drag payload + keyboard add-to-selected-region; `WidgetPropertiesDrawer.tsx` opened by clicking a canvas widget with live validation from `validatePageTemplateLayout`/`issuesForWidget`; widget-drag payloads in `layoutDragDrop.ts`; Vitest covers mutations, validation, DnD payloads, keyboard flows, and drawer edits; Playwright extended in `design-page-template-layout.spec.js`.)*
- [x] **T009**: Add CSS class/style override panel, live theme preview toggle, and responsive viewport switcher integrated with `PageTemplateMetadataPanel.tsx`. *(#8965: shared `PageTemplateStylePreviewPanel` + pure `pageTemplateStylePreview` model (Desktop 1280 / Tablet 768 / Mobile 375 / Custom 320–3840, theme-class toggle, sanitized CSS application) integrated into `PageTemplateLayoutEditor.tsx` (theme/CSS override/region classes, live and persisted on layout save) and `PageTemplateMetadataPanel.tsx` (style blocks extracted from saved head content + protected region). Viewport dimensions mirror the T004/#8962 presets.)*
- [x] **T010**: Add Playwright E2E coverage in `modules/perc-qa-automation/` for visual Page Template layout editing (create/edit region, drop widget, undo/redo, viewport switch, save, verify rendered output). *(#8965: extended `design-page-template-layout.spec.js` with a CSS/theme/responsive-preview test — theme toggle, Desktop/Tablet/Mobile/Custom switching, live CSS + region-class preview, region create + widget add, save, reload persistence of preview output, and metadata-panel preview reuse. Undo/redo surface coverage lands with the T005–T006 spec extension in the same file.)*

## Phase 3 — Page Visual Editor (Content / Layout / Style)

- [x] **T011**: Unify checkout, dirty-state, autosave, and save/check-in state between `WebUI/src/main/ts/assembly/AssemblyHost.tsx` and `WebUI/src/main/ts/editor/` helpers (`editorCheckout.ts`, `editorSave.ts`, `editorAutosave.ts`). *(#8966: `assemblyEditorSession.ts` + session strip; dirty-guarded check-in, autosave draft restore, shared lock/save error classifiers.)*
- [x] **T012**: Add CM1-parity **Content / Layout / Style** mode tabs to `AssemblyHost.tsx` with Vitest tests and i18n keys (`ASSEMBLY_MSG` / `EDITOR_MSG`). *(#8966: tablist with keyboard travel and `?mode=` deep link; Layout hosts the slot bar, Style placeholder owned by #8967 T014–T015.)*
- [x] **T013**: Complete **Content** mode inline editing for rich HTML (`RichTextToolbar.tsx`/TipTap), images (with alt text via `imageAlt.ts`), raw HTML, and custom widget fields with validation and discard support. *(#8966: managed image-alt rows + single/multi-choice fields inline with required/NUL validation; discard/autosave in the unified session.)*
- [ ] **T014**: Implement **Layout** mode page-level region/widget overrides in unlocked template regions (preserving locked template regions as read-only) with save persistence and unit tests.
- [ ] **T015**: Implement **Style** mode CSS class/override controls and theme preview for pages.
- [ ] **T016**: Wire `EditorPageMetadataPanel.tsx`, `EditorWorkflowPanel.tsx`, `EditorPublishNowDialog.tsx`, and `AssemblyCompareHost.tsx` cleanly into the visual page editor chrome.
- [ ] **T017**: Add Playwright E2E coverage in `modules/perc-qa-automation/` for Page visual editing across Content, Layout, and Style modes, metadata/SEO update, workflow transition, and Publish Now.

## Phase 4 — Shared/Local Assets & Generic Rhythmyx Items

- [ ] **T018**: Implement any missing backend REST endpoints (OpenAPI + `sitemanage` adaptor + Spring test stub + Mockito/adaptor tests) for promoting local assets to shared and detaching shared assets to local.
- [ ] **T019**: Add Shared vs. Local asset badges, promote/detach actions, and usage/impact drawer (`EditorSiteImpactPanel.tsx`) inside the visual editor.
- [ ] **T020**: Implement drag-and-drop shared asset placement from `WebUI/src/main/ts/contentBrowser/` onto compatible regions/widgets on pages.
- [ ] **T021**: Verify and tighten routing for non-page Rhythmyx items and non-page templates (Velocity, snippet, binary) across `EditorHost.tsx`, `AssemblyHost.tsx`, and `TemplateSourceEditor.tsx` with Vitest + Playwright tests.

## Phase 5 — Cutover, QA Parity Sign-Off & Documentation

- [ ] **T022**: Retire remaining legacy jQuery/Dojo fallbacks for `view=editor`, `view=design`, and `editTemplate` on accepted flows.
- [ ] **T023**: Update `product-docs/8.2/admin/` (`design-templates.md`, `content-editor.md`, `content-explorer.md`) to document visual Page/Template editing and shared/local asset workflows; run `scripts/ci-smoke-product-docs.sh` (or `.bat`).
- [ ] **T024**: Complete human QA parity sign-off and update all rows in `checklists/cm1-parity-gap-matrix.md` to **Present** with PR and test evidence.
