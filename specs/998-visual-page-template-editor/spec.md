# Feature Specification: Visual Item / Page / Template Editor (CM1 Parity)

**Feature Branch**: `spec-998-visual-page-template-editor`
**Created**: 2026-12-23
**Status**: Draft
**Parity target**: Legacy CM1 WebUI (`view=editor`, `view=design`, `editTemplate`) + Rhythmyx generic content items & non-page templates
**Related specs & docs**:
- [specs/995-react-content-editor/spec.md](../995-react-content-editor/spec.md) (schema-driven form editor, checkout, page metadata, workflow, publish)
- [specs/996-react-active-assembly/spec.md](../996-react-active-assembly/spec.md) (preview-first assembly host, inline scalar/rich-text `contenteditable` overlay, slot add/create/arrange, compare)
- [specs/997-developer-workbench-parity/spec.md](../997-developer-workbench-parity/spec.md) (Workbench catalog parity & closeout rules)
- [docs/ai-generated/tasks/design-templates-item-types/README.md](../../docs/ai-generated/tasks/design-templates-item-types/README.md) (Phase D0–D4 Design/templates/item-types placeholder plan)

## Why this spec exists

The repository already ships three complementary React surfaces:
- **Design structured layout editor** (`WebUI/src/main/ts/design/PageTemplateLayoutEditor.tsx`, `PageTemplateLayoutPanel.tsx`, `PageTemplateMetadataPanel.tsx`, `TemplateLibraryPanel.tsx`, `TemplateSourceEditor.tsx`, `TemplateSlotsPanel.tsx`, `TemplateVersionHistoryPanel.tsx`) — manages region trees, widgets, metadata, slots, source, and versions via form/tree controls.
- **Active Assembly preview host** (`WebUI/src/main/ts/assembly/AssemblyHost.tsx`, `RichTextToolbar.tsx`, `AssemblyCompareHost.tsx`) — renders an assembled iframe with inline scalar/rich-text `contenteditable` overlays and slot add/create/arrange.
- **Content Editor form host** (`WebUI/src/main/ts/editor/EditorHost.tsx`, `EditorPageMetadataPanel.tsx`, `EditorRelatedContentPanel.tsx`, `EditorWorkflowPanel.tsx`, `EditorSiteImpactPanel.tsx`, `EditorPublishNowDialog.tsx`) — manages fields, page metadata, related content, workflow, impact, and publishing.

No formal spec currently unites these into a **WYSIWYG visual editor** with parity for legacy CM1-style **Pages**, **Page Templates**, and **Assets / Items**. This spec defines the functional requirements, acceptance criteria, and parity closeout bar without reviving legacy jQuery/Dojo UIs.

## Personas and roles

- **Content Author / Editor**: creates and visually edits Pages, places/edits local and shared assets on pages, updates metadata/SEO, transitions workflow, and publishes.
- **Designer / Template Author**: designs Page Template layouts visually (regions, widgets, CSS/styles, themes), verifies responsive rendering, and manages template versions and site assignments.
- **Site Admin**: governs site themes, allowed templates, shared asset reuse/impact, and publishing readiness.
- **Developer / Implementer**: builds and maintains custom/non-page templates (Velocity, snippet, binary), widget definitions, and public REST integrations.

## Functional requirements

### Pillar 1 — Page Template Visual Layout Editor

| ID | Area | Requirement |
|---|---|---|
| FR-001 | WYSIWYG Canvas ↔ Tree Sync | The Page Template editor (`DesignShell` → `PageTemplateLayoutPanel` / `PageTemplateLayoutEditor`) provides a live visual layout canvas synchronized bidirectionally with the structured region tree (`pageTemplateLayoutModel.ts`). Selecting, renaming, hovering, or mutating a region or widget in either view highlights and updates the other immediately. |
| FR-002 | Drag-and-Drop Regions & Widgets | Designers can visually split, nest, reorder, resize, and remove regions on the canvas (and via accessible keyboard controls), and drag widgets from a searchable widget palette directly into regions or reorder widgets across/within regions. |
| FR-003 | Widget Configuration & Properties Drawer | Clicking a widget on the canvas opens a contextual configuration drawer for widget properties, display options, and read-only/editable bindings, reusing validation rules from `pageTemplateLayoutModel.ts` and `slotMappingValidation.ts`. |
| FR-004 | CSS, Style Overrides & Theme Preview | Designers can edit template-level and region/widget CSS classes, inspect/preview theme stylesheets, configure head/body code injection and metadata (`PageTemplateMetadataPanel`), and preview responsive viewports (**Desktop / Tablet / Mobile** presets plus custom width). |
| FR-005 | Undo/Redo, Dirty-State Guard & Lifecycle | Visual layout edits support undo/redo history, dirty-state navigation guards, template versioning/rollback (`TemplateVersionHistoryPanel`), site assignment (`PageTemplateSitesDialog`), import/export, and explicit stale-assembly warnings (`staleAssembly.ts`). |

### Pillar 2 — Page Visual Editor

| ID | Area | Requirement |
|---|---|---|
| FR-006 | Unified Content / Layout / Style Modes | Opening a `percPage` in the visual editor provides CM1 `view=editor` parity tabs — **Content**, **Layout**, and **Style** — backed by a single checkout/save lifecycle uniting `AssemblyHost` and `EditorHost` capabilities. |
| FR-007 | In-Context Inline Widget & Field Editing | In **Content** mode, authors can click directly on assembled regions/widgets to edit local and inline content (scalar fields, rich HTML via `RichTextToolbar`/TipTap, images with alt text, HTML/raw/custom widgets) with live validation and explicit save/discard controls. |
| FR-008 | Page-Level Region & Widget Overrides | In **Layout** mode, authors can add, remove, or reorder widgets and slot items in template-unlocked regions of a page without mutating the underlying Page Template, while locked template regions remain visibly protected. |
| FR-009 | Metadata, SEO, Workflow & Publish Bar | Authors can access page metadata & SEO (`EditorPageMetadataPanel` parity), responsive preview, live link/asset pickers, workflow transitions, scheduling, revision history/compare (`AssemblyCompareHost`), and **Publish Now** (`EditorPublishNowDialog`) directly from the visual editor chrome. |

### Pillar 3 — Assets & Generic Rhythmyx Items

| ID | Area | Requirement |
|---|---|---|
| FR-010 | Shared vs. Local Asset Lifecycle | The visual editor distinguishes **Shared Assets** (`/Assets/**`) from **Local / Inline Page Assets**. Authors can promote a local asset to a shared asset, detach/copy a shared asset to local, inspect cross-page usage/impact (`EditorSiteImpactPanel`), and drag-and-drop shared assets from the Content Browser / Library onto compatible regions or widgets. |
| FR-011 | Generic Rhythmyx Items & Non-Page Templates | Non-page content items (non-`percPage`, non-`/Assets/**`) and non-page templates (Velocity, snippet, binary) open seamlessly in the appropriate React host (Assembly preview/slot editor, `EditorHost` form editor, or `TemplateSourceEditor`) without CM1-only page/asset assumptions or dead-end errors. |

### Pillar 4 — Cross-Cutting & Parity Guarantees

| ID | Area | Requirement |
|---|---|---|
| FR-012 | Retirement, Accessibility, i18n, REST & Companions | Once accepted, no flow falls back to legacy jQuery/Dojo `view=editor`, `view=design`, or `editTemplate`. All new UI supports keyboard-only operation and WCAG focus management, uses module i18n catalogs (`DESIGN_MSG`, `EDITOR_MSG`, `ASSEMBLY_MSG`), exposes any new server contracts through public `rest` OpenAPI endpoints (`PagesResource`, `TemplatesResource`, `AssetsResource`), and ships with Vitest tests, Playwright E2E coverage (`modules/perc-qa-automation/`), and `product-docs/8.2/` updates. |

## Acceptance scenarios

1. **Template visual design**: Given a Designer opens a Page Template in Design, when they drag a region split and drop a widget from the palette onto the canvas, then both the visual canvas and region tree reflect the change, undo/redo restores prior state, and saving persists via template layout REST so assembled pages reflect the new layout.
2. **Page visual editing (Content/Layout/Style)**: Given an Author opens a `percPage` in the visual editor, when they switch between Content, Layout, and Style tabs, edit a rich-text widget inline, adjust a page-level widget in an unlocked region, update SEO metadata, and save/check in, then all changes persist through public/existing REST APIs and render identically in preview.
3. **Shared vs. local assets**: Given a Page contains both a local widget asset and a shared asset from `/Assets/**`, when the Author promotes the local asset to shared or drags a shared asset onto an unlocked region, then impact/usage counts update accurately and editing a shared asset warns about affected pages.
4. **Generic Rhythmyx item/template**: Given a user opens a non-page content item or a non-page snippet/Velocity template, when the SPA dispatches the edit action, then it opens cleanly in the appropriate React host without invoking legacy jQuery/Dojo UIs or assuming `percPage` fields exist.
5. **Parity closeout**: Given this spec is declared complete, when `checklists/cm1-parity-gap-matrix.md` is reviewed, then every row is marked **Present** with merged implementation and verified QA evidence (Vitest + Playwright + human QA sign-off), and legacy `view=editor` / `view=design` / `editTemplate` routes are retired for accepted flows.

## Out of scope

- Re-implementing Content Explorer folder browse and action menus ([specs/992-react-content-explorer](../992-react-content-explorer/)).
- Re-implementing Developer Workbench object catalogs ([specs/997-developer-workbench-parity](../997-developer-workbench-parity/)).
- Dual-shipping legacy jQuery/Dojo `view=editor`, `view=design`, or `editTemplate` editors alongside accepted React equivalents.
- Inventing a parallel, non-REST backend protocol or bypassing `IPSPageService` / template layout services.
