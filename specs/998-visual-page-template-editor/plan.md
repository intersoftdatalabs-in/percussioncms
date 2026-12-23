# Implementation Plan: Visual Item / Page / Template Editor (CM1 Parity)

**Spec**: [spec.md](./spec.md)
**Parity Checklist**: [checklists/cm1-parity-gap-matrix.md](./checklists/cm1-parity-gap-matrix.md)
**Tasks**: [tasks.md](./tasks.md)

## Technical architecture

Rather than building a fourth siloed editor, this effort unifies and extends the three existing React surfaces in `WebUI/src/main/ts/`:

1. **Shared visual canvas & overlay engine** (shared between `design/` and `assembly/`)
   - Renders the live assembled page or template preview inside a sandboxed preview iframe (preserving site CSS/JS isolation and matching `AssemblyHost.tsx` conventions).
   - Communicates via a typed, origin-checked `postMessage` protocol (select region, select widget, highlight hover, drag-over drop target, inline field commit, viewport resize).
   - Keeps **direct state ownership in React** (`pageTemplateLayoutModel.ts` for templates; checkout/draft state for pages) so undo/redo, dirty-state guards, and validation stay deterministic.
   - Provides a mirrored **Region / Widget Outline Tree** and **keyboard move/split/reorder controls** so every drag-and-drop operation has an accessible non-pointer equivalent.

2. **Page Template visual editor (`WebUI/src/main/ts/design/`)**
   - Evolves `PageTemplateLayoutEditor.tsx` and `PageTemplateLayoutPanel.tsx` into a split-view WYSIWYG canvas + collapsible region tree + widget palette + right-hand configuration drawer.
   - Reuses `PageTemplateMetadataPanel.tsx`, `TemplateVersionHistoryPanel.tsx`, `PageTemplateSitesDialog.tsx`, `PageTemplateImportDialog.tsx`, `slotMappingValidation.ts`, and `staleAssembly.ts`.
   - Adds responsive viewport switcher (Desktop / Tablet / Mobile / Custom) and undo/redo history stack over `PageTemplateLayout`.

3. **Page visual editor (`WebUI/src/main/ts/assembly/` + `WebUI/src/main/ts/editor/`)**
   - Extends `AssemblyHost.tsx` with CM1-parity **Content / Layout / Style** mode tabs sharing a single checkout/check-in/save session with `EditorHost.tsx` helpers (`editorCheckout.ts`, `editorSave.ts`, `editorAutosave.ts`, `editorWorkflow.ts`, `editorPublish.ts`).
   - **Content** mode reuses `overlayFields.ts`, `RichTextToolbar.tsx`, and TipTap/widget controls for inline editing of local and shared widget content.
   - **Layout** mode reuses the shared canvas overlay for unlocked page-level region/widget edits and slot arrange (`SlotCreateDialog.tsx`, `SlotChangeDialog.tsx`).
   - **Style** mode provides CSS class/override controls and theme preview.
   - Chrome integrates `EditorPageMetadataPanel.tsx`, `EditorWorkflowPanel.tsx`, `EditorPublishNowDialog.tsx`, `EditorSiteImpactPanel.tsx`, and `AssemblyCompareHost.tsx`.

4. **Assets & Generic Rhythmyx Items (`WebUI/src/main/ts/editor/`, `WebUI/src/main/ts/contentBrowser/`, `rest/`)**
   - Extends `EditorHost.tsx` / `AssemblyHost.tsx` / `contentBrowser/` with drag-and-drop asset placement, explicit Shared vs. Local badges, promote-to-shared and detach-to-local actions, and usage impact links via `EditorSiteImpactPanel.tsx`.
   - Ensures non-page Rhythmyx items and non-page templates route cleanly to `EditorHost.tsx`, `AssemblyHost.tsx`, or `TemplateSourceEditor.tsx` without assuming `percPage` structure.

5. **Backend & Public REST (`rest/` + `projects/sitemanage/`)**
   - Reuse existing endpoints in `rest/src/main/java/com/percussion/rest/pages/PagesResource.java`, `rest/src/main/java/com/percussion/rest/templates/TemplatesResource.java`, and `rest/src/main/java/com/percussion/rest/assets/AssetsResource.java` (plus `pageTemplateLayoutApi.ts` backing endpoints).
   - Add OpenAPI-documented `rest` endpoints only where parity requires missing operations (e.g., promote local asset to shared, detach shared asset to local, or atomic page-level layout override save).
   - Follow change-class completeness in `AGENTS.md`: wire DTOs, `sitemanage` adaptor impl, Spring test stub adaptor on `rest` test classpath, Mockito + adaptor tests, and full module clean install.

## Phased delivery

### Phase 1 — Parity Audit & Canvas Protocol
- Reconcile `checklists/cm1-parity-gap-matrix.md` against live legacy CM1 `view=editor`, `view=design`, and `editTemplate` flows.
- Define and type the shared iframe `postMessage` canvas protocol (selection, hover, drop zones, inline commit, viewport sizing) and origin checks.
- Confirm REST coverage and identify any missing public `rest` endpoints.

### Phase 2 — Page Template Visual Layout Canvas
- Embed live preview canvas beside `PageTemplateLayoutEditor.tsx` region tree with bidirectional sync.
- Add drag-and-drop region splitting/nesting/reordering and widget palette drag-and-drop (plus keyboard equivalents).
- Add widget properties drawer, CSS/style/theme preview controls, responsive viewport switcher, and undo/redo history stack.

### Phase 3 — Page Visual Editor (Content / Layout / Style)
- Introduce unified Content / Layout / Style mode tabs in `AssemblyHost.tsx` backed by shared `editor/` checkout & save state.
- Complete inline editing for rich text, images (with alt text), HTML, and custom widgets in Content mode.
- Enable page-level region/widget overrides in unlocked regions in Layout mode and style overrides in Style mode.
- Surface metadata/SEO, workflow, scheduling, revisions/compare, and Publish Now from the visual editor chrome.

### Phase 4 — Shared/Local Assets & Generic Rhythmyx Items
- Implement Shared vs. Local asset indicators, promote-local-to-shared, detach-shared-to-local, and impact preview.
- Add drag-and-drop asset placement from Content Browser / Library onto compatible regions/widgets.
- Verify non-page Rhythmyx items and non-page templates (Velocity/snippet/binary) dispatch cleanly to React editors with no CM1-only assumptions.

### Phase 5 — Cutover, QA Parity Sign-Off & Legacy Retirement
- Flip remaining entry points away from legacy `view=editor`, `view=design`, and `editTemplate` routes once parity gates are green.
- Complete Playwright E2E regression suite under `modules/perc-qa-automation/`.
- Update `product-docs/8.2/` pages covering visual Page/Template editing and asset workflows.
- Close out `checklists/cm1-parity-gap-matrix.md` with merged PR + human QA evidence.

## Verification strategy

- **Unit & component tests (Vitest)**: Canvas protocol serialization/origin guards, `pageTemplateLayoutModel.ts` undo/redo & drag-drop transforms, Content/Layout/Style mode switching, Shared/Local asset transitions, keyboard navigation, and i18n keys.
- **Backend tests (Maven)**: `rest` and `projects/sitemanage` suites for any new/modified adaptor and resource contracts.
- **E2E tests (Playwright)**: End-to-end specs under `modules/perc-qa-automation/` covering template layout drag-and-drop, page visual Content/Layout/Style edit + save + publish, shared/local asset promotion & impact, and generic item/template routing.
- **Product documentation**: Update peer pages in `product-docs/8.2/admin/` (`design-templates.md`, `content-editor.md`, `content-explorer.md`) and smoke-test docs build when those pages change.
