# Gap matrix: rx732 Workbench → React Developer module

**Parent**: #1690 · **Baseline**: `docs/developer-module/workbench-functional-inventory.md`
**Evidence date**: 2026-12-12 · **Reconciled by**: #8069 (T001–T008) against `origin/main`
**Shell surface**: all 29 sections in `WebUI/src/main/ts/developer/DeveloperShell.tsx:73-103`
(`SECTION_LABEL`) render dedicated center-pane panels — no placeholder panels remain
(`PlaceholderPanel.tsx` deleted; `DeveloperDetailRail` navigator slots removed, #8069).

**Rule**: Status reflects shipped React product behavior, not slice-PR existence. **Present** requires merged implementation **plus** closed human QA (agent merge alone is insufficient). Silent omission is not allowed — unmapped capabilities must be **Missing**.

Legend: **Present** | **Partial** | **Missing**

| Capability (inventory) | React Developer today | Status | Slice evidence |
|---|---|---|---|
| Content Design: types/fields/searchable/required (§6) | `ContentTypesPanel` + `ContentTypeDetailPanel` (fields, field-rule expressions + apply-when, control props + choices, item exits, allowed workflows/templates, label/description, icon, search indexing, enabled, hide-from-menu, import/export wizard); `SharedFieldsPanel` + group detail; `SystemDefPanel` (field props, add/delete, control props, stylesheets, application flow); `KeywordsPanel` + editor; `LocalesPanel` + detail + auto-translations/fallback | **Partial** (implementation merged; human QA via T009) | Content Design bucket shipped end-to-end; `content-type-api-gaps.md` gaps retired except summary field rows |
| Assembly Design: templates/slots/display formats (§7) | `TemplatesPanel` + detail (bindings, slots, source); `SlotsPanel` + detail (finder args, associations, lock/save); `ItemFiltersPanel` + detail; `DisplayFormatsPanel` + detail | **Partial** (implementation merged; human QA via T009) | Assembly bucket shipped; slot-relationship canvas + template assign/unassign covered |
| UI Elements: menus/searches/views (§8) | `ControlsPanel` + create/detail; `ActionMenusPanel` + detail; `SearchesPanel` + detail; `ViewsPanel` + detail; `DisplayFormatsPanel` + detail | **Partial** (implementation merged; human QA via T009) | **Disposition (T008)**: thin area closed — former 0/1 rollup now fully paneled; no slice-growth issue needed |
| Security: roles/users/communities/ACLs (§9) | `RolesPanel`; `CommunitiesPanel` + detail; `CommunityVisibilityNavigatorPanel`; `ApiKeysPanel`; default-ACL template in `DeveloperPreferencesPanel`; per-object ACL sections (e.g. content-type ACL table) | **Partial** (implementation merged; human QA via T009) | Security bucket shipped incl. community-visibility navigator (SE-05) |
| Workflow catalog: transitions/steps/aging/inbox (§4) | `WorkflowsPanel` + detail (general/metadata/rename/steps/roles/graph); `WorkflowCreatePanel` wizard; `WorkflowCopyPanel` (+ `WorkflowCopyPanel.test.tsx`, #8069); `WorkflowContentTypesSection`; step-role assignment sections | **Partial** (implementation merged; human QA via T009) | Workflow bucket shipped incl. copy flow; full graph design stays Workbench-side per inventory §2.1 |
| System Design objects (§10) | `ExtensionsPanel` + detail (init params, methods, runtime params); `ServerConfigsPanel`; `RelationshipTypesPanel` + detail; `SitesPanel`; `WorkflowsPanel` | **Partial** (implementation merged; human QA via T009) | System objects paneled per-object; reconciled in T004 |
| XML Server / Data Pipeline (§11) | `PipelinesPanel`; `ApplicationFilesPanel` + detail; pipeline IR/OpenAPI surfaces | **Partial** (implementation merged; human QA via T009) | Tracked alongside the data-pipeline inventory; reconciled in T004 |
| Navigators: sites/folders/communities (§12) | `FileExplorerPanel` (roots/children); `DatabaseExplorerPanel` (datasources/tables); `ObjectSorterPanel`; `ProblemsPanel` (design problems + navigate-to-source); `SitesPanel` | **Partial** (implementation merged; human QA via T009) | **Disposition (T008)**: thin area closed — former 0/2 rollup now fully paneled; no slice-growth issue needed |
| Wizards: create flows (§13) | `ContentTypeCreatePanel`; `ContentTypeImportWizard` (export download + import upload); `DeveloperCreateWizardShell`; `WorkflowCreatePanel` stepped wizard | **Partial** (implementation merged; human QA via T009) | Per-object create flows covered within object slices; reconciled in T004 |
| Primary journeys end-to-end (§14) | Slice-complete paths only (Journeys A–D) | **Partial** | No journey-level trial yet — tracked by T009 QA issue |

## Reconciliation notes (T004, 2026-12-12)

- Bucket counts from the 2026-11-11 keyword rollup are superseded by the per-capability mapping above: every §§4–14 capability maps to at least one shipped panel. Zero **Missing** rows; zero unmapped capabilities (SC-001 mapping holds).
- "Other" bucket (6 rows in the 2026-11-11 rollup) classified: create-wizard flows → Wizards row; community-visibility navigator → Security row; default-ACL preferences → Security row; application-files/file-explorer → Navigators + Pipeline rows; import/export wizard → Content Design/Wizards rows.
- UI Elements and Navigators were the thinnest areas — both are now fully paneled with Vitest coverage (e.g. `ControlsPanel.test.tsx`, `DatabaseExplorerPanel.test.tsx`, `ObjectSorterPanel.test.tsx`, `ProblemsPanel.test.tsx`), so T008 records **no new slice-growth issues** and **no scope-outs**: disposition is "shipped, QA via T009".
- Remaining Partial→Present flips are human-QA gated only (T009 journey trials + T011 closeout). No implementation gaps were found during reconciliation.
- Shell scaffolding cleaned in the same pass (#8069): redundant dashed `developer-navigator-slot-*` rail boxes removed (all three sections render real center-pane panels), dead `PlaceholderPanel.tsx` deleted, `DeveloperShell.iaShell.test.tsx` updated, `WorkflowCopyPanel.test.tsx` added (last untested `*Panel.tsx`).
