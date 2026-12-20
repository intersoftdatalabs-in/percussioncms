# OpenSpec Proposal: Backlog Refill — Explorer & Developer Parity (2026-12-18)

## Context

- **Repository:** `intersoftdatalabs-in/percussioncms`
- **Audit Baseline:** `origin/main` @ `975eddefda098513e424952c85cdb31b3339473d` (2026-12-18)
- **Current Actionable Unblocked Backlog:** 11 open issues
- **Target Refill:** 13 FAT vertical-slice GitHub issues (`p2`, `backlog-refill`, `8.2`, `enhancement`, milestone `8.2`, unassigned, unblocked)
- **Open Non-Blocked Epics Audited:**
  - `#4530`: `[8.2] Content Explorer — next product increments`
    - All 3 bullets under `## Planned children` are already struck through as shipped (`#7879`, `#7891`, `#4968`/`#6580`).
  - `#1690`: `[8.2] Developer module — post-P0 follow-ons`
    - No `## Planned children` section; slice status tracked in `## Agent progress (night-issue-prs)`.

## Deduplication Summary

All candidate slices were audited against `origin/main` (`git ls-files`, `git grep`, `file:line`) and checked against BOTH open and recently closed issues/PRs:

- **Excluded — Already Shipped (Closed):**
  - `#4530` / WebUI: `#8173` (bridge JSP hosts), `#8174` (Home generic create wizard / Dashboard error UX), `#8202` (child fieldsets), `#8203` (TipTap inline template picker & Global Variables), `#8204` (Content Editor schema fidelity & Content Picker), `#8205` (Folder Paste-as-Link & Unlink), `#8206` (Action Page & Notification/Linkback Dispatcher), `#8340` (ContentBrowser picker parity), `#8341` (`sys_CheckBoxTree` & remaining field schema fidelity), `#8342` (Active Assembly authoring depth), `#8343` (Design SPA blog template provisioning), `#8344` (Legacy WebUI retirement `AdminAuthentication.jsp`, dead JSF tags, Dojo `ui/content` & `ui/activeassembly`), `#8394` (retire `shared-finder.js` & 6 dead bundles), `#8395` (Design SPA CM1 page template layout/region/widget/theme CSS), `#8396` (Architecture SPA blog section authoring), `#8397` (TipTap text/highlight color & bookmarks).
  - `#1690` / Developer Workbench: `#8175` (Server Command Console), `#8176` (RxFix & ConvertVariant), `#8177` (Template-Site bidirectional association), `#8178` (Workflow Transition Actions), `#8179` (Problems & Community Visibility deep-linking), `#8180` (System Def conditional stylesheets & app-flow redirects), `#8181` (JS extension authoring), `#8207` (Consistency Checker), `#8208` (Audit Log CSV/JSON export), `#8209` (Object ACL on Workflow/Slot/ItemFilter/Keyword/Locale), `#8210` (Content Type `readOnlyRules`), `#8211` (Shared Fields & System Def field rules), `#8212` (Action Menu copy), `#8345` (Templates create/delete/general props), `#8346` (Searches & Views FTS/folder-scope + `DESIGN_GAPS` cleanup), `#8347` (Display Formats column props & usage flags), `#8348` (Content Types FTS multi-field, choice lookup URL params, create wizard communities/workflows), `#8398` (Admin & Developer Packages `.ppkg` upload/install/inspector/export), `#8399` (Publishing Editions pre/post tasks, type, pubServer, assembly context), `#8400` (Publishing Content Lists generator/expander pickers & params), `#8401` (Workflows step publishing eligibility, description, sort order), `#8402` (Slots & Item Filters extension/relationship pickers, copy/rename, editable slot type).
  - `#1690` / Pipelines: `#8213` (SQL Backend Tank tables/joins + `datasourceId` routing BDT-01..05), `#8214` (Native Selector / `DISTINCT` / Page Data Tank `schemaSource` SEL-05/06, PDT-01..04), `#8349` (Lifecycle Hooks / Java Exits HOK-01..06, CND-03, FN-02), `#8350` (Conditional mappings, transforms/UDFs, `allowEmptyDocReturn`, Native IR validation MAP-04..08, CND-01..02), `#8351` (Expanded Value System & Request Context Bindings VAL-01..08, SEL-07), `#8352` (Catalog Pickers, Live DB Introspection, Guess Auto-Mapping, Unique-Index Key Validation), `#8403` (App Security ACL, Data Encryptor, Notifier config persistence, Runtime Activation Gate APP-06/09), `#8404` (Multi-Table SQL Mutations & Atomic Transactional Fan-Out TXN-02), `#8405` (Nested JSON Document Projection, Nested Update Extraction & JSON Schema Contract PDT-02/03, MAP-02/03), `#8406` (Native IR Lifecycle Parity APP-05, Classic->Native Promote, Native IR Import, Binary Resource Runtime BIN-02/03), `#8484` (Schema Catalog, Association Lifecycle PDT-01/04/05, MAP-08/09), `#8485` (Filter Builder SEL-01..06, BDT-06), `#8500` (TXN-02 follow-ups), `#8529` (MAP-08 `jsonSchemaRef` validation).
- **Excluded — Already Open:** `#8537` (depth-3+ nested filter group editing), `#8525` (import rollback-branch tests + binary filename label reset), `#8498` (security complexity & UI nit), `#8489` (Workflow complexity refactor), `#8486`/`#8487`/`#8079` (i18n `CmsUi.tmx` backfill), `#8481`/`#8479`/`#8461`/`#8459`/`#8441`/`#8435` (complexity / non-blocking tech debt).
- **Excluded — Blocked / Human-Only:** `#8077` (drop jQuery/jQuery-UI/Backbone/Fancytree `build:legacy`), `#7499` (`@mkd/language` npm publish), `#6859` (MySQL/MSSQL latency), `#6093` (manual usability study), `#1794` (ESLint TS 7.1), `#1371` (human UAT for Publishing UI).

## Proposed FAT Vertical Slices (13)

### Epic `#4530` — WebUI / Design / Home / Widget Builder / Legacy Retirement (5 slices)
1. **Design SPA: CM1 Page Template Lifecycle (Create/Clone, Delete, Site Assignment), HTML Metadata & XML Import**
2. **Legacy Dojo 0.4.3 / `ps.*` Runtime Retirement, Dead Minuet Publish JSPs & `importTemplate.jsp` Reflected XSS Fix**
3. **Widget Builder SPA: Full Field & Metadata Editing (Tooltip, Icon, Field Label/Edit/Reorder), Deployed Status & TMX Parity**
4. **Home SPA: Search Filters (Workflow/State/Type/Folder), Row Actions (Preview/Copy/Delete) & Create Wizard Recent-vs-All Toggles**
5. **Admin Workflow Editor: Step Publishing Eligibility (`contentValidValue`), Description & Sort Order Parity (with `#8401`)**

### Epic `#1690` — Developer Workbench (5 slices)
6. **Developer Content Types: Child Field Set Authoring (Create/Rename/Delete), Display Properties & Local-Field Assignment (CD-03, §6.3.1)**
7. **Developer Shared Fields & System Def: Full Field Properties Parity (Label, Control, Storage Size, Default, MIME, Preview/Clear & FTS Flags) (CD-15, CD-16)**
8. **Developer Templates: Copy/Clone Action & Editable Legacy Variant Properties (`assemblyUrl`, `styleSheet`) (AS-03, AS-10, §7.3)**
9. **Developer UI Elements (Display Formats, Searches, Views): Copy/Clone Actions & Display Format Rename (UI-05..UI-07, §3.2, §5.6)**
10. **Admin & Developer Packages: Package Builder — Authoring & Exporting New `.ppkg` Archives from Design Objects**

### Epic `#1690` — Developer Pipelines (3 slices)
11. **Developer Pipelines: External HTTP Datasource & Webhook Host Allow-List (`server.properties`) + Application Notifier Runtime Delivery (§5.2, §5.11, Scenario P4)**
12. **Developer Pipelines: SQL Function Catalog & Selector Variable Functions (SEL-07, FN-01) + Custom UDF & Value-System Mapper Arguments (FN-02, FN-03, VAL-07)**
13. **Developer Pipelines: Update-Direction Mapping Conditions/Transforms (MAP-03..05), Full Value-System Hook Bindings (HOK-03, CND-03) & Resource Duplicate / Schema Bootstrap (UI-P-06, §4)**

## Constraints & Non-Goals

- This OpenSpec change is a planning/refill artifact only. It does **not** modify production source files or agent rule files (`AGENTS.md`, `AGENTS.local.md`, skills).
- Each filed issue is a complete vertical slice (backend where missing + WebUI + unit/Vitest + H2 Playwright spec + `product-docs/8.2/` check).
- No parent epics (`#4530`, `#1690`) are edited by this refill.
