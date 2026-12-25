# CM1 Visual Editor Parity Gap Matrix

**Spec**: [../spec.md](../spec.md)
**Status Legend**:
- **Present** — merged React implementation **plus** verified QA evidence (unit + E2E + human QA sign-off)
- **Partial** — baseline React surface exists, but lacks visual canvas parity, integration, or closeout evidence
- **Missing** — not yet implemented in React

**Audit (T001, #8961, 2026-12-23)**: every row below was re-verified against
current `main` code (React surfaces in `WebUI/src/main/ts/{design,assembly,editor,contentBrowser}/`,
public `rest` resources, and `projects/sitemanage` adaptors/services). The
**Owner** column names the Spec 998 child issue that closes the row; the
**Verified evidence** column records the live code finding. **No row changed
status** in this audit — four *Current React Surface* descriptions were
corrected where the code had moved on (marked †). Rows already marked
**Present** cite their Spec 996 closeout evidence; T001 did not re-execute
QA runs. Public REST detail: [public-rest-gap-inventory.md](./public-rest-gap-inventory.md).

## 1. Page Template Editor (`view=design` / `editTemplate`)

| Capability | Current React Surface | Status | Target FR | Owner | Verified evidence (2026-12-23) | Closeout Evidence |
|---|---|---|---|---|---|---|
| Template library (list, create, copy, delete, import/export) | `WebUI/src/main/ts/design/TemplateLibraryPanel.tsx`, `PageTemplateCreateDialog.tsx`, `PageTemplateDeleteDialog.tsx`, `PageTemplateImportDialog.tsx` | Partial | FR-005 | #8971 | All four files present. List/create/delete/import consume internal `PSTemplateRestService` (`/services/pagemanagement/template/...`) via `pageTemplateLayoutApi.ts`; assembly-template CRUD/copy/import/export additionally exist publicly via `TemplatesResource`. No visual-canvas closeout evidence. | — |
| Structured region tree & widget list editing | `WebUI/src/main/ts/design/PageTemplateLayoutEditor.tsx`, `pageTemplateLayoutModel.ts` | Partial | FR-001 | #8963 | Editor + pure model present; tree/widget edits are form-row based (`addWidget`, `addWidgetProperty`, validation via `validatePageTemplateLayout`). No bidirectional canvas sync (see next rows). | — |
| Live WYSIWYG visual layout canvas synced with tree | — | Missing | FR-001 | #8963 | Confirmed absent: no `<iframe>` and no `postMessage` anywhere under `WebUI/src/main/ts/design/` (grep, 0 hits); layout loads/saves as XML via `pageTemplateLayoutApi.ts` only. | — |
| Drag-and-drop region split, nest, reorder, resize | — | Missing | FR-002 | #8964 | Confirmed absent: no `draggable`/`onDragStart`/`onDrop`/`dataTransfer` under `design/` (grep, 0 hits). | — |
| Searchable widget palette + drag-and-drop placement | — † | Missing | FR-002 | #8964 | No palette/search/DnD (grep, 0 hits). †Correction: a non-DnD widget *select-add* exists (`addWidget(current, regionId, definitionId)`, `PageTemplateLayoutEditor.tsx:235`) — the conjunctive palette+DnD capability remains Missing. | — |
| Contextual widget configuration & properties drawer | `PageTemplateLayoutEditor.tsx` (inline form rows only) | Partial | FR-003 | #8964 | Inline `LAYOUT_WIDGET_CONFIG` section present (`PageTemplateLayoutEditor.tsx:914`); no canvas-click drawer. | — |
| CSS/style overrides & theme preview | `PageTemplateMetadataPanel.tsx` / `slotLayoutStyles.ts` | Partial | FR-004 | #8965 | CSS-override field present (`LAYOUT_CSS_OVERRIDE`, `PageTemplateLayoutEditor.tsx:524`); theme options load via `listLayoutThemes`. No live theme preview. | — |
| Head/body code injection & template metadata | `WebUI/src/main/ts/design/PageTemplateMetadataPanel.tsx` | Partial | FR-004 | #8965 | Confirmed: head / after-body-start / before-body-close textareas bound to `additionalHeadContent` etc., persisted via internal `loadTemplateMetadata`/`saveTemplateMetadata` (inventory G5). | — |
| Responsive viewport switcher (Desktop / Tablet / Mobile) | — | Missing | FR-004 | #8962 + #8965 | Confirmed absent: no `viewport`/responsive-preset hits under `design/` (grep, 0 hits). | — |
| Undo/redo history stack on layout edits | — | Missing | FR-005 | #8963 | Confirmed absent: only `undo` hits under `design/` are delete-confirm message strings (`messages.ts`). | — |
| Template versioning & rollback | `WebUI/src/main/ts/design/TemplateVersionHistoryPanel.tsx` | Partial | FR-005 | #8971 | Panel consumes public `TemplateVersionResource` (`/services/template-versions`: list/compare/restore via `templateVersionsApi.ts`). Backend complete; human QA sign-off evidence still outstanding, hence Partial per legend. | — |
| Site assignment & stale-assembly warnings | `PageTemplateSitesDialog.tsx`, `staleAssembly.ts` | Partial | FR-005 | #8971 | Both files present; site assign/list via `pageTemplateLayoutApi.ts` (`/sitemanage/sitetemplates/...`). | — |

## 2. Page Visual Editor (`view=editor`)

| Capability | Current React Surface | Status | Target FR | Owner | Verified evidence (2026-12-23) | Closeout Evidence |
|---|---|---|---|---|---|---|
| Unified Content / Layout / Style mode tabs | Split across `AssemblyHost.tsx` & `EditorHost.tsx` | Missing | FR-006 | #8966 | Confirmed absent: no Content/Layout/Style tab structure in `assembly/` or `editor/` (only compare-view tabs `fields\|slots\|rendered` in `AssemblyCompareHost.tsx`). | — |
| Assembled page preview iframe | `WebUI/src/main/ts/assembly/AssemblyHost.tsx` | Present | FR-006 | #8966 | `<iframe>` preview present (`AssemblyHost.tsx:2350`). Present per Spec 996 baseline closeout (not re-executed in T001). | Spec 996 baseline |
| Inline scalar field editing (`contenteditable`) | `AssemblyHost.tsx`, `overlayFields.ts` | Present | FR-007 | #8966 | `scalarOverlayFields` + overlay repaint/save flow present (`AssemblyHost.tsx:772,965,1546`); kinds text/longtext/html/link/number/date/datetime/keyword/yesno (`overlayFields.ts:42`). | Issue #3475 (Spec 996) |
| Inline rich-text (HTML) editing & toolbar | `RichTextToolbar.tsx`, `richTextCommands.ts` | Present | FR-007 | #8966 | `RichTextToolbar` imported and rendered by `AssemblyHost` (`:116`, `:2333`); Playwright spec `assembly-richtext-toolbar.spec.js` exists. | Issue #8118 / PR #8194 (Spec 996) |
| Inline image/alt-text, HTML & custom widget editing | Form-only in `EditorHost.tsx` / `imageAlt.ts` (image alt + custom widgets); HTML fields are inline-capable via `overlayFields.ts` kind `html` † | Partial | FR-007 | #8966 | †Correction: HTML is inline-capable (overlay), but image alt-text (`imageAlt.ts`, consumed only in `EditorHost.tsx` form fields) and custom-widget fields remain form-only. | — |
| Page-level region/widget overrides (unlocked regions) | `AssemblyHost.tsx` Layout tab, `PageRegionOverridesPanel.tsx`, `pageLayoutOverrides.ts`, `api/pages/pagesApi.ts` | Present | FR-008 | #8967 | Layout tab lists `GET /pages/{id}` regions: locked template regions (`editable=false`) render Locked/read-only with no controls; unlocked regions support add/move/remove via fail-closed pure helpers and persist via full-page `PUT /pages/by-path/{pagepath}` (G3 contract; server re-enforces). Vitest `pageLayoutOverrides`/`AssemblyHost.pageOverrides`; Playwright `assembly-editor-modes.spec.js`. | #8967 |
| Slot add / create / arrange / change template | `AssemblyHost.tsx`, `SlotCreateDialog.tsx`, `SlotChangeDialog.tsx` | Present | FR-008 | #8966 | Confirmed: arrange actions (`Arrange_MoveUpLeft`, `Arrange_Remove`, `Arrange_ChangeTemplateSlot`, …) wired in `AssemblyHost.tsx:1959-1995`; both dialogs present. | Spec 996 baseline |
| Page-level CSS/style override mode | `AssemblyHost.tsx` Style tab, `PageStyleOverridesPanel.tsx` (shared `PageTemplateStylePreviewPanel`) | Present | FR-006, FR-008 | #8967 | Style tab edits the page CSS override with live theme/viewport preview (sanitized, override applied last); save persists it in the marked `data-perc-page-css-override` block of `Page.code.head` via the full-page PUT, template untouched; blocked CSS refused pre-save. Vitest + Playwright as above. | #8967 |
| Page metadata & SEO panel | `WebUI/src/main/ts/editor/EditorPageMetadataPanel.tsx` | Partial | FR-009 | #8968 | Panel present and consumed by `EditorHost`; not yet wired into a unified visual-editor chrome (no unified chrome exists, row 1 above). Public contract present (`Page.seo`, `Page.code`). | — |
| Workflow, scheduling, revision compare & Publish Now bar | `EditorWorkflowPanel.tsx`, `EditorScheduledTransitionsPanel.tsx`, `AssemblyCompareHost.tsx`, `EditorPublishNowDialog.tsx` | Partial | FR-009 | #8968 | All four surfaces present; compare is Spec 996-proven (`AssemblyCompareHost` fields/slots/rendered tabs). Integration into the unified page visual editor remains (#8968). | Spec 996 (#8117/PR #8185 for compare) |

## 3. Assets & Generic Rhythmyx Items

| Capability | Current React Surface | Status | Target FR | Owner | Verified evidence (2026-12-23) | Closeout Evidence |
|---|---|---|---|---|---|---|
| Shared asset editing & binary/image upload | `WebUI/src/main/ts/editor/EditorHost.tsx`, `itemBinaryApi.ts` | Partial | FR-010 | #8969 | Form-host editing + binary API present; public `AssetsResource` binary GET/POST and upsert present. Not integrated into a visual canvas. | — |
| Shared vs. Local asset badges in visual editor | `WebUI/src/main/ts/assembly/PageRegionOverridesPanel.tsx`, `widgetAssetScope` in `pageLayoutOverrides.ts` | Present | FR-010 | #8969 | Badge per widget row from server `Widget.scope` (folder-path fallback), rendered for asset-bearing widgets in locked and unlocked regions alike. Vitest `pageLayoutOverrides`/`AssemblyHost.pageOverrides`; Playwright `assembly-editor-modes.spec.js`. | #8969 |
| Promote local asset to shared asset | `POST /rest/pages/{id}/widgets/{widgetId}/asset/promote` (`PagesResource`/`PageAdaptor`, via `IPSAssetService.shareLocalContent`); Layout-mode Promote form | Present | FR-010 | #8969 | Dedicated author-authorized operation (assignee/admin + checkout conflict, target-exists 409) with `PageTestAdaptor` stub, `PagesWidgetAssetsTest` + `PageAdaptorWidgetAssetsTest`; WebUI form reloads the fresh page scope on success. Playwright `assembly-editor-modes.spec.js`. | #8969 |
| Detach/copy shared asset to local asset | `POST /rest/pages/{id}/widgets/{widgetId}/asset/detach` (`PagesResource`/`PageAdaptor` → new `IPSAssetService.detachSharedContent`); Layout-mode Detach action | Present | FR-010 | #8969 | Shared asset is copied (generated local name, local-content workflow) and only this widget's relationship is re-pointed local; the shared original and other referencing pages are untouched. Same test companions as promote; Playwright `assembly-editor-modes.spec.js`. | #8969 |
| Drag-and-drop asset placement from Content Browser | `WebUI/src/main/ts/contentBrowser/sharedAssetDrag.ts` payload on `DetailList` rows under `Assets/`; unlocked-region drop targets + **Browse shared assets** picker in `PageRegionOverridesPanel`/`AssemblyHost` | Present | FR-010 | #8969 | Fail-closed payload parse, catalog compatibility by asset type, locked-region refusal; placement persists via the layout-override PUT shared-asset path. Vitest `sharedAssetDrag`/`pageLayoutOverrides`/`AssemblyHost.pageOverrides`; Playwright drop + save in `assembly-editor-modes.spec.js`. | #8969 |
| Cross-page asset usage & impact visibility | Per-widget usage drawer in `PageRegionOverridesPanel.tsx` over `GET /rest/pages/{id}/widgets/{widgetId}/asset/usage` (`IPSItemService.getAssetSiteImpact`); `EditorSiteImpactPanel.tsx` remains the page site-impact panel | Present | FR-010 | #8969 | Asset-level impact now has a public rest operation and a visual-editor consumer: referencing pages/templates + count, with a shared-asset impact warning when used elsewhere. Adaptor + Vitest + Playwright evidence as promote. | #8969 |
| Non-page Rhythmyx item editing (form + assembly) | `editor/itemTemplateRouting.ts`; `EditorHost.tsx` (`data-item-class`/`data-item-host`, generic preview/publish via page endpoint affinity); `AssemblyHost.tsx` (Content+Layout for non-page items) | Present | FR-011 | #8970 | Generic custom-type items classify as `generic`: `EditorHost` hides page-only metadata/template chrome and no longer invents an asset URL for generic preview/publish; `AssemblyHost` shows Content+Layout (slot editor) only — no Style tab, no page-region panel, no `/rest/pages` read, `?mode=style` coerced to Content — while keeping page items unchanged. Vitest `itemTemplateRouting`/`EditorHost.nonPageRouting`/`AssemblyHost.nonPageRouting`/`assemblyEditorSession`/`editorPublish`; Playwright `non-page-routing.spec.js`. | #8970 |
| Non-page template editing (Velocity / snippet / binary) | `TemplateSourceEditor.tsx` (output format + template class), `editor/itemTemplateRouting.ts` (`classifyTemplate`/`resolveTemplateHost`), `TemplateSlotsPanel.tsx` | Present | FR-011 | #8970 | `TemplateSourceEditor` shows Output format and classifies the template (Page/Global/Snippet/Binary/Database/Velocity): Velocity and snippet templates edit source/bindings/slots; binary templates show the bindings-only note, hide the text source, and their save omits `templateSource` so binary output is never overwritten by UTF-8 text. 21-locale TMX for the new Design keys. Vitest `TemplateSourceEditor.nonPage`/`itemTemplateRouting`; Playwright `non-page-routing.spec.js`. | #8970 |

## 4. Cross-Cutting Parity

| Capability | Current React Surface | Status | Target FR | Owner | Verified evidence (2026-12-23) | Closeout Evidence |
|---|---|---|---|---|---|---|
| Zero legacy jQuery/Dojo fallback for accepted flows | Legacy routes still exist for unmigrated visual layout | Partial | FR-012 | #8971 | Entry retirement is real but partial: `?view=design`/`admin.jsp` land on the SPA Design shell (Playwright `design-legacy-redirect.spec.js`, #3306/#3579) and the `editTemplate` bridge is retired into `?entry=design&templateId=` (#8074, `parseEntryQuery.ts:203`); `?view=editor` navigation was removed from editor open paths. One live legacy entry remains: dashboard widget links `/cm/app/?view=design` (`SitewideFrameworkWidget.tsx:135`, lands via the same redirect). Visual-layout flows themselves have no React equivalent yet (Section 1 Missing rows), so FR-012 closeout is not met. | — |
| Keyboard accessibility & WCAG focus management | Partial across existing dialogs/trees | Partial | FR-012 | #8962 + #8971 | Aria/keyboard handling present in existing surfaces (e.g. `aria-label`/`aria-pressed`/`aria-invalid` throughout `AssemblyHost.tsx`, labelled controls in `PageTemplateLayoutEditor.tsx`), but no shared focus-management helper exists yet (T004, #8962) and no drag operation has a keyboard equivalent (they do not exist yet). | — |
| i18n message catalogs (`DESIGN_MSG` / `EDITOR_MSG` / `ASSEMBLY_MSG`) | Existing catalogs in `design/`, `editor/`, `assembly/` | Partial | FR-012 | #8966 + #8971 | All three catalogs present and consumed (`messages.ts` in each surface; keys use TMX `perc.ui.*` ids). New visual-editor strings still to be added per slice. | — |
| Public `rest` OpenAPI contracts | `PagesResource.java`, `TemplatesResource.java`, `AssetsResource.java` | Partial | FR-012 | #8969 + #8975 | Audited operation-by-operation in [public-rest-gap-inventory.md](./public-rest-gap-inventory.md): page/slot-layout/version contracts present; promote (G1), detach (G2), atomic layout save (G3), page-template layout (G4), template HTML metadata (G5), asset usage (G6) missing from public `rest`. | — |
| Playwright E2E + `product-docs/8.2/` updates | Partial coverage from Specs 995/996 | Partial | FR-012 | #8965 + #8968 + #8971 | E2E present for baseline surfaces (`design-page-template-layout.spec.js`, `design-template-*.spec.js`, ~25 `assembly-*.spec.js`, `assembly-richtext-toolbar.spec.js`); no specs yet for canvas DnD/unified tabs/promote-detach (their features do not exist). Product pages `design-templates.md` / `content-editor.md` / `content-explorer.md` exist but do not yet document visual page/template editing or shared/local workflows (Phase 5, T023). | — |

## Audit summary

- **35 rows verified; 0 status flips.** The pre-audit matrix was accurate on
  status; T001 adds the owner mapping, per-row live evidence, and corrects
  four surface descriptions (†): widget select-add exists (palette+DnD still
  Missing), HTML overlay editing exists (image-alt/custom still form-only),
  page-override and promote backends exist partially (public `rest` gaps
  G1/G3), and site-impact is page-scoped (asset usage still missing, G6).
- **Legacy CM1 screen audit**: `view=design` list entry → SPA redirect
  (retired, #3306/#3579); `editTemplate` bridge → retired into Design SPA
  deep link (#8074); `view=editor` → superseded by `EditorHost`/`AssemblyHost`
  URLs (no legacy navigation in current open paths). The remaining legacy
  surface is the not-yet-built visual layout canvas itself (Section 1).
- **FR mapping**: every row maps to an existing FR-001–FR-012 in
  [../spec.md](../spec.md); no orphan rows and no unmapped FRs were found.
  `Page-level CSS/style override mode` intentionally carries FR-006+FR-008
  (Style tab of the unified page editor; page-level override persistence).
- **Closeout bar unchanged**: a row moves to **Present** only with merged
  implementation plus Vitest + Playwright + human QA sign-off evidence
  (T024, #8971). This audit changes no row to Present.
