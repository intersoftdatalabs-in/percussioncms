# CM1 Visual Editor Parity Gap Matrix

**Spec**: [../spec.md](../spec.md)
**Status Legend**:
- **Present** — merged React implementation **plus** verified QA evidence (unit + E2E + human QA sign-off)
- **Partial** — baseline React surface exists, but lacks visual canvas parity, integration, or closeout evidence
- **Missing** — not yet implemented in React

## 1. Page Template Editor (`view=design` / `editTemplate`)

| Capability | Current React Surface | Status | Target FR | Closeout Evidence |
|---|---|---|---|---|
| Template library (list, create, copy, delete, import/export) | `WebUI/src/main/ts/design/TemplateLibraryPanel.tsx`, `PageTemplateCreateDialog.tsx`, `PageTemplateDeleteDialog.tsx`, `PageTemplateImportDialog.tsx` | Partial | FR-005 | — |
| Structured region tree & widget list editing | `WebUI/src/main/ts/design/PageTemplateLayoutEditor.tsx`, `pageTemplateLayoutModel.ts` | Partial | FR-001 | — |
| Live WYSIWYG visual layout canvas synced with tree | — | Missing | FR-001 | — |
| Drag-and-drop region split, nest, reorder, resize | — | Missing | FR-002 | — |
| Searchable widget palette + drag-and-drop placement | — | Missing | FR-002 | — |
| Contextual widget configuration & properties drawer | `PageTemplateLayoutEditor.tsx` (inline form rows only) | Partial | FR-003 | — |
| CSS/style overrides & theme preview | `PageTemplateMetadataPanel.tsx` / `slotLayoutStyles.ts` | Partial | FR-004 | — |
| Head/body code injection & template metadata | `WebUI/src/main/ts/design/PageTemplateMetadataPanel.tsx` | Partial | FR-004 | — |
| Responsive viewport switcher (Desktop / Tablet / Mobile) | — | Missing | FR-004 | — |
| Undo/redo history stack on layout edits | — | Missing | FR-005 | — |
| Template versioning & rollback | `WebUI/src/main/ts/design/TemplateVersionHistoryPanel.tsx` | Partial | FR-005 | — |
| Site assignment & stale-assembly warnings | `PageTemplateSitesDialog.tsx`, `staleAssembly.ts` | Partial | FR-005 | — |

## 2. Page Visual Editor (`view=editor`)

| Capability | Current React Surface | Status | Target FR | Closeout Evidence |
|---|---|---|---|---|
| Unified Content / Layout / Style mode tabs | Split across `AssemblyHost.tsx` & `EditorHost.tsx` | Missing | FR-006 | — |
| Assembled page preview iframe | `WebUI/src/main/ts/assembly/AssemblyHost.tsx` | Present | FR-006 | Spec 996 baseline |
| Inline scalar field editing (`contenteditable`) | `AssemblyHost.tsx`, `overlayFields.ts` | Present | FR-007 | Issue #3475 (Spec 996) |
| Inline rich-text (HTML) editing & toolbar | `RichTextToolbar.tsx`, `richTextCommands.ts` | Present | FR-007 | Issue #8118 / PR #8194 (Spec 996) |
| Inline image/alt-text, HTML & custom widget editing | Form-only in `EditorHost.tsx` / `imageAlt.ts` | Partial | FR-007 | — |
| Page-level region/widget overrides (unlocked regions) | — | Missing | FR-008 | — |
| Slot add / create / arrange / change template | `AssemblyHost.tsx`, `SlotCreateDialog.tsx`, `SlotChangeDialog.tsx` | Present | FR-008 | Spec 996 baseline |
| Page-level CSS/style override mode | — | Missing | FR-006, FR-008 | — |
| Page metadata & SEO panel | `WebUI/src/main/ts/editor/EditorPageMetadataPanel.tsx` | Partial | FR-009 | — |
| Workflow, scheduling, revision compare & Publish Now bar | `EditorWorkflowPanel.tsx`, `EditorScheduledTransitionsPanel.tsx`, `AssemblyCompareHost.tsx`, `EditorPublishNowDialog.tsx` | Partial | FR-009 | Spec 996 (#8117/PR #8185 for compare) |

## 3. Assets & Generic Rhythmyx Items

| Capability | Current React Surface | Status | Target FR | Closeout Evidence |
|---|---|---|---|---|
| Shared asset editing & binary/image upload | `WebUI/src/main/ts/editor/EditorHost.tsx`, `itemBinaryApi.ts` | Partial | FR-010 | — |
| Shared vs. Local asset badges in visual editor | — | Missing | FR-010 | — |
| Promote local asset to shared asset | — | Missing | FR-010 | — |
| Detach/copy shared asset to local asset | — | Missing | FR-010 | — |
| Drag-and-drop asset placement from Content Browser | — | Missing | FR-010 | — |
| Cross-page asset usage & impact visibility | `WebUI/src/main/ts/editor/EditorSiteImpactPanel.tsx` | Partial | FR-010 | — |
| Non-page Rhythmyx item editing (form + assembly) | `EditorHost.tsx`, `AssemblyHost.tsx` | Partial | FR-011 | — |
| Non-page template editing (Velocity / snippet / binary) | `TemplateSourceEditor.tsx`, `TemplateSlotsPanel.tsx` | Partial | FR-011 | — |

## 4. Cross-Cutting Parity

| Capability | Current React Surface | Status | Target FR | Closeout Evidence |
|---|---|---|---|---|
| Zero legacy jQuery/Dojo fallback for accepted flows | Legacy routes still exist for unmigrated visual layout | Partial | FR-012 | — |
| Keyboard accessibility & WCAG focus management | Partial across existing dialogs/trees | Partial | FR-012 | — |
| i18n message catalogs (`DESIGN_MSG` / `EDITOR_MSG` / `ASSEMBLY_MSG`) | Existing catalogs in `design/`, `editor/`, `assembly/` | Partial | FR-012 | — |
| Public `rest` OpenAPI contracts | `PagesResource.java`, `TemplatesResource.java`, `AssetsResource.java` | Partial | FR-012 | — |
| Playwright E2E + `product-docs/8.2/` updates | Partial coverage from Specs 995/996 | Partial | FR-012 | — |
