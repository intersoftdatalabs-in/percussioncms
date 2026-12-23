# Public REST Gap Inventory — Spec 998 (T002)

**Spec**: [../spec.md](../spec.md) · **Tasks**: [../tasks.md](../tasks.md) (T002)
**Audit date**: 2026-12-23 · **Issue**: #8961
**Method**: live grep of `rest/src/main/java/com/percussion/rest/`,
`projects/sitemanage/src/main/java/com/percussion/apibridge/`, the internal
sitemanage services the Design SPA actually calls, and
`WebUI/src/main/ts/api/` clients. Every operation below was read from the
current `main` sources on the audit date; nothing was copied from the
aspirational matrix without verification.

## 1. Public `rest` surface (audited resources)

### `PagesResource` — `@Path("/pages")` (`rest/src/main/java/com/percussion/rest/pages/PagesResource.java`)

| Operation | Method + path | Adaptor |
|---|---|---|
| Get page by id | `GET /pages/{id}` | `IPageAdaptor.getPage` |
| Get page by path | `GET /pages/by-path/{pagepath}` | `IPageAdaptor.getPage` |
| Update/create page (full `Page` body incl. `body: List<Region>` → widgets/assets) | `PUT /pages/by-path/{pagepath}` | `IPageAdaptor.updatePage` |
| Rename page | `POST /pages/rename/{pagepath}/{name}` | (resource-level) |
| Delete page | `DELETE /pages/by-path/{pagepath}` | (resource-level) |
| Approve/submit/archive all in folder | `POST /pages/approve-all\|submit-all\|archive-all/{folderPath}` | `IPageAdaptor` |
| Change page template | `POST /pages/change-template` | `IPageAdaptor.changePageTemplate` |
| All-pages report | `GET /pages/reports/all-pages/{siteFolderPath}` | `IPageAdaptor.allPagesReport` |

`Page` DTO carries `code` (`CodeInfo`: head / after-body-start / before-body-close),
`seo`, `workflow`, and `body` regions. `Region` has `name/type/editable/widgets`;
`Widget` has `id/name/type/scope (local|shared)/editable/asset`. There is **no
atomic layout-override operation** — see gap G3.

### `TemplatesResource` — `@Path("/templates")` (`rest/src/main/java/com/percussion/rest/templates/TemplatesResource.java`)

| Operation | Method + path | Adaptor |
|---|---|---|
| List all / variants / by-filter | `GET /templates`, `GET /templates/variants`, `POST /templates/summaries-by-filter` | `ITemplatesAdaptor` |
| Get template | `GET /templates/{idOrName}` | `ITemplatesAdaptor.getTemplate` |
| Update template (metadata, bindings, slots summaries, associated sites/content types) | `PUT /templates/{idOrName}` | `ITemplatesAdaptor.updateTemplate` |
| Create template | `POST /templates` (resource-level create) | `ITemplatesAdaptor.createTemplate` |
| Copy template | `POST /templates/{idOrName}/copy` | `ITemplatesAdaptor.copyTemplate` |
| Lock / unlock | `POST /templates/{idOrName}/lock\|unlock` | `ITemplatesAdaptor` |
| Delete template | `DELETE /templates/{idOrName}` | `ITemplatesAdaptor.deleteTemplate` |
| Export / import | `GET /templates/{idOrName}/export`, `POST /templates/import` | `ITemplatesAdaptor` |

`TemplateDetail` describes **assembly templates**: guid, name, assembler,
stylesheet, mime/charset, `templateSource`, bindings, slot summaries,
associated content types/sites, design gaps. It has **no CM1 page-template
region tree** and **no head/body HTML-metadata fields** (`additionalHeadContent`,
`afterBodyStartContent`, `beforeBodyCloseContent`) — see gap G4.

### `AssetsResource` — `@Path("/assets")` (`rest/src/main/java/com/percussion/rest/assets/AssetsResource.java`)

| Operation | Method + path | Adaptor |
|---|---|---|
| Find by path | `GET /assets/by-path/{assetpath}` | `IAssetAdaptor.getSharedAssetByPath` |
| Import preview | `GET /assets/import` | (resource-level) |
| Upload binary | `POST /assets/binary/{assetpath}/{forceCheckOut}` | `IAssetAdaptor` binary path |
| Download binary | `GET /assets/binary/{assetpath}` | `IAssetAdaptor.getBinary` |
| Upsert asset by path | `PUT /assets/by-path/{assetpath}` | `IAssetAdaptor.createOrUpdateSharedAsset` |
| Delete asset | `DELETE /assets/by-path/{assetpath}` | `IAssetAdaptor.deleteSharedAssetByPath` |
| Rename asset | `POST /assets/rename/{assetpath}/{name}` | (resource-level) |
| Reports (ADA/all images/files, GET + bulk-update POST) | `/assets/reports/...` | `IAssetAdaptor` |
| Approve/submit/archive all in folder | `POST /assets/approve-all\|submit-all\|archive-all/{folderPath}` | `IAssetAdaptor` |

`IAssetAdaptor` has **no promote or detach method**, and `Asset` DTO has no
explicit shared/local scope flag (shared-ness is derivable from `folderPath`
under `/Assets/**`; local assets are only reachable through
`Page.body[].widgets[].asset` with `Widget.scope`). See gaps G1, G2, G6.

### Adjacent public resources that already cover layout-adjacent needs

| Resource | Relevant operations | Verdict |
|---|---|---|
| `TemplateVersionResource` `@Path("/template-versions")` | `GET /{templateId}/{revision}`, `GET /{templateId}/compare`, `POST /{templateId}/restore`, list | **Present** — backs `TemplateVersionHistoryPanel` |
| `SlotsResource` `@Path("/slots")` | `GET/PUT/POST(copy,lock)/DELETE /slots[/{idOrName}]`; `PUT` replaces definition `slotLayout`/`slotStyles` maps (`SlotDetail`) | **Present** for slot definition layout/styles (ADR-003); not a page-template region tree |

## 2. `sitemanage` implementations behind the public surface

| Public interface (`rest`) | Implementation (`projects/sitemanage`) | Layout-relevant behavior |
|---|---|---|
| `IPageAdaptor` | `com.percussion.apibridge.PageAdaptor` | `updatePage` → `updateRegionInfo` (region-editable gate: page-owned or template-empty regions only; locked template regions ignored) + `updateAssetInfo` → `updateLocalAsset` / `updateSharedAsset` |
| `ITemplatesAdaptor` | `com.percussion.apibridge.TemplateAdaptor` | Assembly-template CRUD/metadata; requires admin + design lock for writes |
| `IAssetAdaptor` | `com.percussion.apibridge.AssetAdaptor` | Shared-asset CRUD/binary; **no promote/detach delegation** |
| `ITemplateVersionAdaptor` | `com.percussion.apibridge.TemplateVersionAdaptor` | Version list/get/compare/restore |
| `ISlotsAdaptor` | `com.percussion.apibridge.SlotsAdaptor` | Slot definition layout/styles mapping (`PSSlotLayoutStyles`, `PSWidgetPrefToSlotMapper`) |

## 3. Internal (non-public-`rest`) endpoints the current SPA actually uses

These are **not** part of the public OpenAPI surface (`rest` module). The
Design SPA depends on them today:

| Internal endpoint | Server class | Consumer |
|---|---|---|
| `GET /services/pagemanagement/template/summary/all` | `PSTemplateRestService` (`@Path("/template")`) | `listPageTemplates` |
| `GET /services/pagemanagement/template/{id}` (CM1 `PSTemplate` XML: region tree, widgets, theme, CSS override) | `PSTemplateRestService.load` | `loadPageTemplateLayout` |
| `POST /services/pagemanagement/template/` (XML save), `POST .../template/site/{siteId}` | `PSTemplateRestService` | `savePageTemplateLayout`, `importPageTemplateXml` |
| `GET .../template/loadTemplateMetadata/{id}`, `POST .../template/saveTemplateMetadata` (`HtmlMetadata` head/body fields) | `PSTemplateRestService` | `PageTemplateMetadataPanel` |
| `GET .../template/create/{name}/{srcId}`, `DELETE .../template/{id}` | `PSTemplateRestService` | create/delete page template |
| `POST /services/assetmanagement/asset/promoteAsset` (`PSAssetWidgetRelationship`) | `PSAssetRestService` → `IPSAssetService.promoteAssetWidget` (clones local asset, recreates relationship at template level) | **no React caller of this internal URL** (grep: zero hits in `WebUI/src/main/ts`); conversion *is* reachable via public page `PUT` → `shareLocalContent` (G1) |
| `POST /services/assetmanagement/asset/shareLocalContent/{name}/{path}` | `PSAssetRestService` → `IPSAssetService.shareLocalContent` (copies local content to a named shared asset, re-relates widget) | **no WebUI caller today** |
| `POST /services/assetmanagement/asset/createAssetWidgetRelationship`, `updateAssetWidgetRelationship`, `clearAssetWidgetRelationship`, `createWidgetAsset`, `updateInspectedElements` | `PSAssetRestService` | legacy assembly asset flows |
| `GET .../item/siteimpact/asset/{assetId}`, `GET .../item/siteimpact/page/{pageId}` | `PSItemService.getAssetSiteImpact` / page variant | page variant feeds `EditorSiteImpactPanel`; asset variant has **no WebUI caller** |

## 4. Gaps

### G1 — Promote local asset → shared/template asset: **no dedicated public operation; reachable today via full-page `PUT`**

- Internal services exist: `POST /services/assetmanagement/asset/promoteAsset` and `POST /services/assetmanagement/asset/shareLocalContent/{name}/{path}` (`PSAssetRestService:196`, `:654`; `IPSAssetService.promoteAssetWidget/shareLocalContent`); no React surface calls those internal URLs directly.
- **Existing public path**: `PUT /pages/by-path/{pagepath}` already performs the conversion — `PageAdaptor.updateAssetInfo` selects `updateSharedAsset` when the widget asset supplies `folderPath` + `name`, and its `LocalContent` branch calls `assetService.shareLocalContent(name, folder, awRel)` (rejecting when a shared asset already exists at the target path). So local→shared conversion is *reachable* through public `rest` today, but only by round-tripping the whole page document, with no dedicated OpenAPI operation returning the new shared asset/relationship.
- DTO/adaptor scope for the implementing slice (#8969 / T018): either (a) document the page-`PUT` conversion as the supported contract (page `PUT` tests covering the `LocalContent` branch), or (b) add a dedicated promote operation — wire DTO in `rest/src/main/java/com/percussion/rest/assets/`; `IAssetAdaptor.promoteAssetWidget(...)`; `AssetAdaptor` delegation to the existing `IPSAssetService` operations; Spring test stub adaptor on the `rest` test classpath; Mockito resource tests + sitemanage adaptor tests per change-class completeness. The T018 acceptance text ("persist via public `rest` endpoints") is already satisfied by the page-`PUT` path unless a dedicated operation is chosen.
- **Owner: #8969 (T018).** No new residual filed.

### G2 — Detach/copy shared asset → local asset: **missing everywhere**

- No detach operation exists in public `rest`, in `AssetAdaptor`, or in the internal `IPSAssetService`/`PSAssetRestService` (grep for `detach/unshare/makeLocal/copyToLocal` over sitemanage asset management + `rest`: no asset-detach hits; the only detach code is content-type shared-field detach, unrelated). `clearAssetWidgetRelationship` deletes a relationship (and the asset when last referenced) — it does not copy a shared asset to a new local one.
- Missing OpenAPI operation: copy a shared widget asset to a new local asset for one page/widget, leaving the shared original untouched.
- DTO/adaptor scope: new service operation in `IPSAssetService` (copy shared asset → create local `PSAssetWidgetRelationship` with `resourceType=local`, mirroring `shareLocalContent` in reverse), wrapped by `IAssetAdaptor` + `AssetAdaptor` + `AssetsResource`; tests as G1.
- **Owner: #8969 (T018).** No new residual filed.

### G3 — Atomic page-level layout-override save: **missing as a dedicated operation**; full-page `PUT` is the existing contract

- `PagesResource.PUT /pages/by-path/{pagepath}` with a full `Page` body is the only public write path. `PageAdaptor.updateRegionInfo` enforces the region-editable gate (page-owned or template-empty regions; locked template regions are ignored) and `updateAssetInfo` persists local/shared widget-asset field edits. So page-level overrides **can persist today**, but only by round-tripping the whole page document — there is no scoped `PATCH`-style layout operation, and no CSS/style-override field for pages beyond widget-asset fields and `CodeInfo`.
- DTO/adaptor scope if a dedicated operation is chosen in Phase 3: request DTO carrying per-region widget lists (reuse `Region`/`Widget`), `IPageAdaptor` method, `PageAdaptor` delegation to the existing `updateRegionInfo` logic. Recommendation for #8967 (T014): document the full-page `PUT` as the contract and only add a scoped operation if the visual editor's save granularity requires it.
- **Owner: #8967 (T014/T015).** No new residual filed.

### G4 — Public `rest` contract for CM1 page-template layout: **missing**

- The Design SPA loads/saves the CM1 page-template region tree as XML via internal `PSTemplateRestService` (§3). `TemplatesResource`/`TemplateDetail` cover assembly templates only (no region tree). FR-012 requires new server contracts through public `rest` OpenAPI endpoints; whether the internal XML contract is declared the supported surface or a public DTO contract is added is currently undecided, and no Phase 2 child (#8963–#8965) scopes that decision/implementation.
- DTO/adaptor scope if public: region-tree DTO mirroring `PageTemplateLayout` (`WebUI/src/main/ts/api/design/types.ts`), new adaptor interface in `rest`, sitemanage impl delegating to `IPSTemplateService`, test stub + Mockito/adaptor tests.
- **Owner: residual #8975 (filed by #8961, deduped against open issues).**

### G5 — Public `rest` contract for page-template HTML metadata: **missing**

- Head/body injection fields (`additionalHeadContent`, `afterBodyStartContent`, `beforeBodyCloseContent`, protected region, doc type) are load/save only via internal `loadTemplateMetadata`/`saveTemplateMetadata`. `TemplateDetail` has `locationPrefix/locationSuffix/styleSheet` but none of the `HtmlMetadata` fields. (For pages, the same fields already exist publicly as `Page.code`/`CodeInfo`.)
- DTO/adaptor scope if public: add the fields to the G4 contract (or to `TemplateDetail` with adaptor mapping in `TemplateAdaptor`); tests as G4.
- **Owner: residual #8975 (with G4).**

### G6 — Asset usage/impact in public `rest` + shared/local badging data: **partial**

- Internal asset impact exists (`PSItemService.getAssetSiteImpact`, `GET siteimpact/asset/{assetId}`) but the React `EditorSiteImpactPanel` only consumes the **page** variant (`GET item/siteimpact/page/{id}`); there is no public `AssetsResource` usage operation and no WebUI consumer of the asset variant.
- Badging data is derivable without a new endpoint: `Widget.scope` (`local|shared`, `rest/src/main/java/com/percussion/rest/pages/Widget.java`) on pages and `folderPath` under `/Assets/**` on `Asset`. No DTO change is strictly required for badges; a usage operation is required for the impact drawer.
- DTO/adaptor scope: `GET /assets/{id}/usage` (or `/assets/by-path/{path}/usage`) returning referencing pages/templates, `IAssetAdaptor` method delegating to `IPSItemService.getAssetSiteImpact`, tests as G1.
- **Owner: #8969 (T018/T019).** No new residual filed.

## 5. Explicitly not gaps

- **Slot definition layout/styles**: `SlotsResource.PUT` already replaces `slotLayout`/`slotStyles` (`SlotDetail`, ADR-003 schema-versioned maps) with sitemanage mapping in `SlotsAdaptor`/`PSWidgetPrefToSlotMapper`.
- **Template versioning**: public `TemplateVersionResource` list/get/compare/restore is complete and consumed by `TemplateVersionHistoryPanel`.
- **Page head/body code injection**: public via `Page.code` (`CodeInfo`) on `PUT /pages/by-path/{pagepath}`.
- **Binary asset upload/download**: public via `AssetsResource` binary endpoints + `IAssetAdaptor.getBinary`.
- **Template CRUD/copy/import/export (assembly templates)**: public via `TemplatesResource` (§1); CM1 page-template create/delete additionally exists internally via `PSTemplateRestService` (§3, see G4).
