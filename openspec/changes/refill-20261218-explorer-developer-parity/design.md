# OpenSpec Design: Explorer & Developer Parity Refill (2026-12-18)

All file paths and line numbers below are verified against `origin/main` @ `975eddefda098513e424952c85cdb31b3339473d`.

Every slice follows the repository change-class completeness gates:
- Cross-platform portable file I/O and path handling (`java.nio.file.Path`, `File.separator`, no hardcoded separators).
- Exact production types and static state restoration in unit tests (e.g., `PSProperties`, not bare `Properties`).
- Spring test stub adaptors on the `rest` test classpath for any new `rest` adaptor methods.
- Full-module `../mvnw clean install` verification in each changed module.
- H2 Playwright coverage under `modules/perc-qa-automation/` for user-visible screens.
- Customer/operator-facing `product-docs/8.2/` updates (or explicit N/A for pure internal retirement) smoked via `scripts/ci-smoke-product-docs.sh`.

---

## Epic `#4530` — WebUI / Design / Home / Widget Builder / Legacy Retirement

### Slice 1: Design SPA — CM1 Page Template Lifecycle, HTML Metadata & XML Import
- **Follows:** `#8395` (layout/region/widget/theme CSS editor), `#8343` (blog-base provisioning).
- **Existing Backend (reuse directly):**
  - `projects/sitemanage/src/main/java/com/percussion/pagemanagement/service/impl/PSTemplateRestService.java:62-175` (`create`, `delete`, `loadTemplateMetadata`, `saveTemplateMetadata`)
  - `projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteTemplateService.java:109-337` (site-template filtering/assignment)
  - `projects/sitemanage/src/main/java/com/percussion/pagemanagement/data/PSTemplateInfo.java:71` (CM1 page template XML import model)
- **WebUI Scope:**
  - `WebUI/src/main/ts/api/design/pageTemplateLayoutApi.ts:136-260` — add client wrappers for create/clone, delete, site assignment, load/save metadata, and XML import.
  - `WebUI/src/main/ts/design/PageTemplateLayoutPanel.tsx:48-180` — add lifecycle actions (create/clone dialog, delete confirmation, site assignment picker), HTML metadata editor (`additionalHeadContent`, `beforeBodyCloseContent`, `afterBodyStartContent`, `docType`, protected regions), and XML import dialog.
  - `WebUI/src/main/ts/design/TemplateLibraryPanel.tsx:148-154` & `WebUI/src/main/ts/design/DesignShell.tsx:142-151` — add cross-tab "Open in Page Templates" action on synthesized pagemanagement rows.
- **Verification:** `WebUI` Vitest + `clean install`, new H2 Playwright Design page template lifecycle spec, `product-docs/8.2/` smoke.

### Slice 2: Legacy Dojo 0.4.3 / `ps.*` Runtime Retirement, Dead Minuet Publish JSPs & `importTemplate.jsp` XSS Fix
- **Follows:** `#8344`, `#8394`, `#8076` (outside blocked `#8077` `build:legacy` jQuery/Backbone/Fancytree).
- **Backend / System Scope:**
  - Remove 48 dead Dojo 0.4.3 files under `system/cms/content/applications/sys_resources/ApplicationFiles/ps/**` and `sos/widget/ImageGallery.js`.
  - Remove/update `system/cms/content/applications/sys_resources/ApplicationFiles/html/sys_aaPageHeader.html:20`, `sys_aaPageActionBar.html:5-43`, `sys_aaPageFooter.html:10`, `html/tests/testTest.html:6`.
  - Remove Dojo calls from `system/cms/content/applications/sys_rcSupport/ApplicationFiles/rceditor.xsl:32,90,107`, `system/cms/content/applications/sys_resources/ApplicationFiles/stylesheets/singleFieldEdit.xsl:71,159-169`, `activeEdit.xsl:144-154`, `js/editorinline.js:36-120`, and `system/cms/content/applications/sys_searchSupport/ApplicationFiles/getQuery.xsl:133-134`.
  - Remove Dojo markup from `system/services/src/com/percussion/services/aaclient/PSActionBar.java:304` and `PSPageTree.java:389`.
  - Update `system/src/test/java/com/percussion/server/sys_resources/PSLegacyUiRetirementTest.java:54-133` to assert removal.
- **WebUI Scope:**
  - Delete 4 dead JSPs under `WebUI/war/app/includes/minuetPublishTemplates/*.jsp`.
  - HTML-escape `<%=message%>` in all 3 `importTemplate.jsp` mirrors (kept alive as `common_js.jsp` Playwright host until `#8077`):
    - `WebUI/src/main/webapp/cm/app/importTemplate.jsp:61`
    - `WebUI/src/main/webapp/cm/pages/app/importTemplate.jsp:61`
    - `WebUI/war/app/importTemplate.jsp:61`
- **Verification:** `system` and `WebUI` `clean install` + unit/security test verifying reflected XSS escaping; `product-docs/8.2/` check (N/A if internal retirement).

### Slice 3: Widget Builder SPA — Full Field & Metadata Editing, Deployed Status & TMX Parity
- **Spec:** `specs/989-react-cui-widget-builder`
- **Existing Backend (reuse directly):**
  - `projects/sitemanage/src/main/java/com/percussion/widgetbuilder/data/PSWidgetBuilderSummaryData.java:36-37` (`toolTipMessage`, `widgetTrayCustomizedIconPath`)
  - `projects/sitemanage/src/main/java/com/percussion/widgetbuilder/data/PSWidgetBuilderFieldData.java:30-32` (distinct `name` vs `label`)
  - `projects/sitemanage/src/main/java/com/percussion/widgetbuilder/service/impl/PSWidgetBuilderService.java:105` (`GET /deployed/{definitionId}`)
- **WebUI & i18n Scope:**
  - `WebUI/src/main/ts/api/widgetbuilder/widgetBuilderApi.ts` — wrap `GET /deployed/{definitionId}`.
  - `WebUI/src/main/ts/widgetbuilder/types.ts:31-32` & `WebUI/src/main/ts/widgetbuilder/editor/DefinitionEditor.tsx:95,118-248` — edit `toolTipMessage` and `widgetTrayCustomizedIconPath`; distinct field `name` vs `label`; inline field edit and reorder; TMX keys.
  - `WebUI/src/main/ts/widgetbuilder/DefinitionList.tsx:52-84` — deployed-status badge/column; TMX keys.
  - `modules/perc-i18n/` — add TMX keys for Widget Builder labels/headers.
- **Verification:** `modules/perc-i18n` and `WebUI` `clean install`, H2 Playwright Widget Builder spec, `product-docs/8.2/` smoke.

### Slice 4: Home SPA — Search Filters, Row Actions & Create Wizard Recent-vs-All Toggles
- **Spec:** `specs/989-react-cui-widget-builder/contracts/home-capability-matrix.md:37,72,96,98,111,113`
- **WebUI Scope:**
  - `WebUI/src/main/ts/home/sections/SearchSection.tsx:58-110` & `WebUI/src/main/ts/api/home/homeApi.ts:795-833` — expose workflow, state, content type, and folder filters and forward `PSSearchCriteria.searchFields` (`WebUI/src/main/ts/api/contentExplorer/types.ts:388`) to `searchExtended`.
  - `WebUI/src/main/ts/home/components/ContentListRow.tsx:79-149` — add Preview, Copy, and Delete row actions (with confirmation + refresh) across Recent, My Bookmarks, Search, and Library lists.
  - `WebUI/src/main/ts/home/create/PageWizard.tsx:75-120` & `AssetWizard.tsx:82-100` — add Recent vs All toggle backed by existing `fetchRecentItems(type, site)` (`homeApi.ts:44-54`).
- **Verification:** `WebUI` `clean install`, H2 Playwright Home SPA spec, `product-docs/8.2/` smoke.

### Slice 5: Admin Workflow Editor — Step Publishing Eligibility, Description & Sort Order Parity
- **Spec:** `specs/993-workflow-admin-react-ui`; backend parity already shipped in `#8401` (`PSUiWorkflowStep` / `PSSteppedWorkflowService`).
- **WebUI Scope:**
  - `WebUI/src/main/ts/workflowAdmin/workflow/WorkflowSection.tsx:50-65`
  - `WebUI/src/main/ts/workflowAdmin/workflow/WorkflowEditor.tsx:24-29`
  - `WebUI/src/main/ts/workflowAdmin/workflow/WorkflowStepList.tsx:22-26`
  - Match Developer `WorkflowStepsTabSection.tsx` for `contentValidValue` (`y`/`n`/`i`/`u`/`x`), `description`, and `sortOrder`.
- **Verification:** `WebUI` `clean install`, H2 Playwright Workflow Admin spec, `product-docs/8.2/` smoke.

---

## Epic `#1690` — Developer Workbench

### Slice 6: Developer Content Types — Child Field Set Authoring, Display Properties & Local-Field Assignment (CD-03, §6.3.1)
- **Follows:** `#8348`, `#6464`.
- **REST & Adaptor Scope:**
  - `rest/src/main/java/com/percussion/rest/contenttypes/ContentTypesResource.java:1966-2049` — add explicit create/update/rename/delete child `PSFieldSet` endpoints (plus Spring test stub adaptor).
  - `projects/sitemanage/src/main/java/com/percussion/apibridge/ContentTypeAdaptor.java:5649-5724` — implement explicit child field set authoring and metadata persistence (label, errorLabel, repeatability/cardinality, parent-mapper sequence).
- **WebUI Scope:**
  - `WebUI/src/main/ts/api/developer/contentTypesApi.ts:1035` & `WebUI/src/main/ts/developer/ContentTypeDetailPanel.tsx:1465-1470,3328-3360` — create/edit/rename/delete child field sets and allow selecting a target `fieldSet` when adding local fields.
- **Verification:** `rest`, `projects/sitemanage`, `WebUI` `clean install`, H2 Playwright spec, `product-docs/8.2/` smoke.

### Slice 7: Developer Shared Fields & System Def — Full Field Properties Parity (CD-15, CD-16)
- **Follows:** `#8211`, `#3954`, `#3964`.
- **REST & Adaptor Scope:**
  - Peer reference: `rest/src/main/java/com/percussion/rest/contenttypes/ContentTypeField.java:41-230`.
  - Expand `rest/src/main/java/com/percussion/rest/sharedfields/SharedFieldSummary.java:35-40` and `rest/src/main/java/com/percussion/rest/systemdef/SystemDefFieldSummary.java:35-40`.
  - Update `projects/sitemanage/src/main/java/com/percussion/apibridge/SharedFieldsAdaptor.java:450-495,550-573,1323-1350` and `SystemDefAdaptor.java:400-422,572-617,1883-1910` to persist `label`, `control`, `storageSize`, `defaultValue`, `mimeTypeMode`, `mimeTypeValue`, `mnemonic`, `errorLabel`, `showInPreview`, `showClearBinary`, and FTS flags (`includeInMultiFieldQuery`, `visibleToGlobalQuery`, `enableTransformation`, `tokenizeSearchContent`).
- **WebUI Scope:**
  - `WebUI/src/main/ts/developer/SharedFieldGroupDetailPanel.tsx` & `WebUI/src/main/ts/developer/SystemDefPanel.tsx`.
- **Verification:** `rest`, `projects/sitemanage`, `WebUI` `clean install`, H2 Playwright spec, `product-docs/8.2/` smoke.

### Slice 8: Developer Templates — Copy/Clone Action & Editable Legacy Variant Properties (AS-03, AS-10, §7.3)
- **Follows:** `#8345`, `#8176`.
- **REST & Adaptor Scope:**
  - `rest/src/main/java/com/percussion/rest/templates/TemplatesResource.java:48-527` — add `POST /{idOrName}/copy` (matching `ContentTypesResource:951`, `SlotsResource:207`, `ItemFilterResource:220`) + Spring test stub.
  - `projects/sitemanage/src/main/java/com/percussion/apibridge/TemplateAdaptor.java:750-945,1457-1458` — implement copy + persist mutable `assemblyUrl` and `styleSheet` on legacy variants.
- **WebUI Scope:**
  - `WebUI/src/main/ts/developer/TemplatesPanel.tsx` & `WebUI/src/main/ts/developer/TemplateDetailPanel.tsx:1931,2679,2804`.
- **Verification:** `rest`, `projects/sitemanage`, `WebUI` `clean install`, H2 Playwright spec, `product-docs/8.2/` smoke.

### Slice 9: Developer UI Elements (Display Formats, Searches, Views) — Copy/Clone & Display Format Rename (UI-05..UI-07, §3.2, §5.6)
- **Follows:** `#8346`, `#8347`, `#8212`.
- **REST & Adaptor Scope:**
  - `rest/src/main/java/com/percussion/rest/displayformat/DisplayFormatResource.java:58-276` (`POST /{idOrName}/copy`, `POST /{idOrName}/rename`).
  - `rest/src/main/java/com/percussion/rest/searches/SearchResource.java:42-294` (`POST /{idOrName}/copy`).
  - `rest/src/main/java/com/percussion/rest/views/ViewResource.java:42-308` (`POST /{idOrName}/copy`).
  - Corresponding `projects/sitemanage/` adaptors + `rest` Spring test stubs.
- **WebUI Scope:**
  - `DisplayFormatsPanel.tsx`, `DisplayFormatDetailPanel.tsx`, `SearchesPanel.tsx`, `SearchDetailPanel.tsx`, `ViewsPanel.tsx`, `ViewDetailPanel.tsx` under `WebUI/src/main/ts/developer/`.
- **Verification:** `rest`, `projects/sitemanage`, `WebUI` `clean install`, H2 Playwright spec, `product-docs/8.2/` smoke.

### Slice 10: Admin & Developer Packages — Package Builder (`.ppkg` Authoring & Export)
- **Follows:** `#8398` (upload/install/inspector/export of installed packages).
- **Backend Scope:**
  - `deployer/src/main/java/com/percussion/rx/services/deployer/PSPackageService.java:73-465` — add REST endpoints to build a new `.ppkg` archive via `PSExportDescriptor` from selected design objects, metadata, and resolved dependencies.
- **WebUI Scope:**
  - `WebUI/src/main/ts/admin/packages/PackagesSection.tsx` — Package Builder / Create Package flow (design-object picker, metadata form, dependency preview, `.ppkg` download).
- **Verification:** `deployer`, `WebUI` `clean install`, H2 Playwright spec, `product-docs/8.2/` smoke.

---

## Epic `#1690` — Developer Pipelines

### Slice 11: External HTTP Datasource & Webhook Host Allow-List + Application Notifier Runtime Delivery (§5.2, §5.11, Scenario P4)
- **Follows:** `#8403` (config-only Notifier persistence).
- **System / Adaptor Scope:**
  - `system/services/src/com/percussion/services/pipeline/http/PSPipelineHttpUrl.java:55,108-113`, `PSPipelineHttpWebhookInvoker.java:38-41,93,153`, `PSPipelineHttpHeaders.java:30` — replace hardcoded loopback-only checks with fail-closed `server.properties` host allow-list + SSRF-safe scheme/host/CIDR validation.
  - `system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java` — wire `getNotifier()` runtime dispatch on execution errors/events via testable mail sender abstraction and structured trace/audit.
  - `projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:5069-5075,5170-5217`.
- **WebUI Scope:**
  - `WebUI/src/main/ts/developer/PipelineDetailPanel.tsx` — allow-listed host diagnostics and notifier runtime status/test UI.
- **Verification:** `system`, `rest`, `projects/sitemanage`, `WebUI` `clean install`, H2 Playwright spec, `product-docs/8.2/` (`server.properties` + pipeline docs) smoke.

### Slice 12: SQL Function Catalog & Selector Variable Functions (SEL-07, FN-01) + Custom UDF & Value-System Mapper Arguments (FN-02, FN-03, VAL-07)
- **Ref:** `docs/developer-module/data-pipeline-engine-inventory.md` (SEL-07, FN-01..03, VAL-07, Scenario P1).
- **System / REST / Adaptor Scope:**
  - `system/services/src/com/percussion/services/pipeline/PSPipelineFilterGroup.java:101` — allow safe SQL function expressions on filter `leftKind` (currently rejects `leftKind != COLUMN`).
  - `system/services/src/com/percussion/services/pipeline/PSPipelineMappingEvaluator.java:46-55,100-124` — extend beyond the closed 11-transform literal-arg list to support registered custom UDFs (`IPSUdfProcessor`/extension-backed), multi-field computed expressions, and Value-system arguments.
  - `rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java` & `projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java` — expose allow-listed SQL function catalog and UDF catalog endpoints.
- **WebUI Scope:**
  - `WebUI/src/main/ts/developer/PipelineDetailPanel.tsx` — SQL function catalog picker in selector predicates + custom UDF / Value-system operand picker in mapper transforms.
- **Verification:** `system`, `rest`, `projects/sitemanage`, `WebUI` `clean install`, H2 Playwright spec, `product-docs/8.2/` smoke.

### Slice 13: Update-Direction Mapping Conditions/Transforms (MAP-03..05), Full Value-System Hook Bindings (HOK-03, CND-03) & Resource Duplicate / Schema Bootstrap (UI-P-06, §4)
- **Ref:** `docs/developer-module/data-pipeline-engine-inventory.md` (MAP-03..05, HOK-03, CND-03, UI-P-06, §4, Scenarios P1/P2).
- **System / REST / Adaptor Scope:**
  - `system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:310-321,425-439` — evaluate `PSPipelineMappingEvaluator.matchesCondition` & `applyTransform` on SQL INSERT/UPDATE writes (currently QUERY-only).
  - `system/services/src/com/percussion/services/pipeline/PipelineHookParamIr.java:34-35`, `PSPipelineHookParameterResolver.java:77-92`, `PSPipelineHookExecutor.java:110-128` — support `USER_CONTEXT`, `HEADER`, `COOKIE`, `CMS_ITEM_STATUS` sources and `DATE` type in hook params and hook conditions.
  - `rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java:1817-1880` — add resource duplicate/clone endpoint (`POST /{app}/resources/{res}/copy`) and "From JSON Schema / Sample JSON" bootstrap mode.
- **WebUI Scope:**
  - `WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:5278-5314` — resource Duplicate button/dialog and JSON Schema / Sample JSON resource creation mode; hook parameter/condition Value-system pickers.
- **Verification:** `system`, `rest`, `projects/sitemanage`, `WebUI` `clean install`, H2 Playwright spec, `product-docs/8.2/` smoke.
