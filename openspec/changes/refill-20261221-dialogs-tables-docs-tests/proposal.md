# Proposal: Backlog Refill — Native Dialogs, Tables, REST Docs Parity, QA Depth & Developer Tests (`2026-12-21`)

- **Refill date:** `2026-12-21`
- **Baseline commit:** `origin/main` @ `4c0312d6a2`
- **Actionable product backlog before refill:** 11
- **Target refill count:** up to 13 FAT vertical-slice GitHub issues (**13 filed**: `#8764`–`#8776`)
- **Open non-blocked epics:**
  - `#4530`: `[8.2] Content Explorer — next product increments` (**9 slices filed**: `#8764`–`#8772`)
  - `#1690`: `[8.2] Developer module — post-P0 follow-ons` (**4 slices filed**: `#8773`–`#8776`)

## Why

Previous refills (`refill-20261218-explorer-developer-parity`, `refill-20261220-explorer-developer`, `refill-20261220-i18n-acl-docs-qa`, and `refill-20261220-tables-i18n-docs-hygiene`) merged **44 of 51** slices to `origin/main`, leaving only `#8652`, `#8653`, and `#8729`–`#8733` open from those drafts. All 10 `specs/*/tasks.md` files now have **0** agent-actionable unshipped product gaps.

Direct source audit of `origin/main` (`4c0312d6a2`) uncovered concrete, non-duplicate product debt in five areas:

1. **Native browser dialogs (`window.alert` / `window.confirm` / `window.prompt`):** 88 non-test, non-comment browser-dialog sites remain across `contentExplorer/`, `publishing/`, `admin/`, `workflowAdmin/`, `editor/`, and 4 singleton shells (`developer/ApplicationFileDetailPanel.tsx:106` is already an injected callback after `#8734`).
2. **Remaining read-only raw `<table>` panels:** 6 read-only `<table>` elements in `design/` (3) and `editor/` (3) sit outside `#8653`, `#8730`, `#8731`, and `#8732`.
3. **REST API reference parity (`product-docs/8.2/developer/rest.md`):** `/i18n/corrections` is completely absent from all 73 `product-docs/8.2/` pages, and 16 additional `@Path` resources are missing from `rest.md`.
4. **QA depth gaps:** `SiteRootBrowser.tsx` has zero Playwright mentions, and `admin-auth-readiness.spec.js` / `admin-server-console.spec.js` lack error/validation/form depth.
5. **Developer module coverage & last backend stub:** 18 `.tsx` files in `WebUI/src/main/ts/developer/` have zero matching Vitest suites, and `MkdGcmCorrectionService.java:76,90` is the last active `return null; // TODO` stub outside `#8756`.

## Filed Slices

| # | Epic | Slice |
|---|---|---|
| `#8764` | `#4530` | Explorer Native Dialogs (A): `ContentExplorerShell`, `FolderSecurityPanel` & `ReducedActions` |
| `#8765` | `#4530` | Explorer Native Dialogs (B): Remove 34 `window.confirm`/`prompt` fallbacks from `actionDispatch.ts` |
| `#8766` | `#4530` | Publishing Native Dialogs (A): 13 calls in `SiteWorkspace`, `Runtime`, `Status`, `Design` & `dirtyFormContext` |
| `#8767` | `#4530` | Publishing Native Dialogs (B): 9 calls in `ServerEditor`, `ContentListEditor`, `ContextsPanel`, `DeliveryTypesPanel` & `EditionEditor` |
| `#8768` | `#4530` | Admin & Workflow Admin Native Dialogs: 10 calls + externalize hardcoded English notice (`TasksSection.tsx:83`) |
| `#8769` | `#4530` | Editor & Shell Singleton Native Dialogs: 12 sites across `EditorHost`, `Architecture`, `Assembly`, `Dashboard` & `WidgetBuilder` |
| `#8770` | `#4530` | UI-TABLE-01 (Design & Editor): Convert 6 read-only raw `<table>` elements to `SimpleCatalogTable` |
| `#8771` | `#4530` | Product docs: REST API reference parity (`/i18n/corrections` + 16 undocumented `@Path` resources in `rest.md`) |
| `#8772` | `#4530` | QA Depth: Add `SiteRootBrowser` Playwright spec & expand `admin-auth-readiness` / `admin-server-console` specs |
| `#8773` | `#1690` | Developer WebUI Vitest (A): 6 Workflow sections & `WorkflowCatalogTable` |
| `#8774` | `#1690` | Developer WebUI Vitest (B): 4 Rename sections & `ContentTypeItemExitsSection` |
| `#8775` | `#1690` | Developer WebUI Vitest (C): 6 remaining utility & catalog table components |
| `#8776` | `#1690` | Developer Backend: Resolve or retire dead `MkdGcmCorrectionService` TODO stub |

## Out of Scope / Deferred

- Open issues already tracked: `#8756`, `#8749`, `#8746`, `#8733`, `#8732`, `#8731`, `#8730`, `#8729`, `#8659`, `#8653`, `#8652`, `#8486`, `#8487`, `#8079`, `#8077`, `#8763`.
- Non-English TMX backfill beyond `perc.ui.explorer@*` (`DeveloperUi.tmx` 2,869 keys; `CmsUi.tmx` 2,000+ untranslated non-explorer keys — see `analysis.md` for exact counts).
- Client-side stale `designGaps` stripping helpers in `pipelinesApi.ts`, `searchesApi.ts`, `viewsApi.ts` (deferred to avoid conflicting with open `#8652`).
- Editable/diff raw `<table>` elements (`EditorHost.tsx:9140`, `ChildTableWidget.tsx:64`, `TableFieldWidget.tsx:87`).
- Legacy `projects/sitemanage/src/test/` `@Disabled` test triage (106 annotations across 89 files; unrelated to `#4530`/`#1690`).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
