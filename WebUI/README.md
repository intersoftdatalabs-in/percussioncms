# WebUI

This module contains the support for the User Interface for CMS.

## Building

```bash
cd WebUI
../mvnw clean install
```

### Frontend-only (Vite / Vitest / ESLint)

Maven uses `WebUI/src/main/frontend` as the npm working directory
(`frontend-maven-plugin`). Prefer that cwd for day-to-day frontend work:

```bash
cd WebUI/src/main/frontend
npm ci
npm run build:modern   # tsc --noEmit + vite
npm run test           # Vitest
npm run lint           # delegates to WebUI/ root lint (needs root `npm ci`)
```

The WebUI module root also has a twin `package.json` for developers who run
from `WebUI/` (linting uses the single root `eslint.config.mjs` — ESLint flat
config cannot match files outside its base path, so the frontend tree carries
no twin config; its `npm run lint` delegates to the root):

```bash
cd WebUI
npm run lint           # eslint src/main/ts
```

#### ESLint notes (issue #1593)

* Flat config only (`eslint.config.mjs`). No `.eslintrc*`.
* ESLint **10** — drop obsolete CLI flags such as `--ext`.
* Scope: product React/TypeScript under `src/main/ts` (not legacy `webapp` JS).
* Parser: **typescript-eslint** `recommended` (issue #1794), syntactic
  (no `projectService` yet). Stable typescript-eslint still peers
  `typescript <6.1.0`, so this module carries TypeScript side-by-side:
  `typescript@^6` (classic API for the parser) + product `tsc` unchanged at
  `typescript7` (`npm:typescript@^7.0.2`); `build:modern` invokes that copy
  explicitly. The TS 7.1 `tsgo` projectService backend stays EXPERIMENTAL and
  beta-only (typescript-eslint#12803) — type-aware ruleset tightening waits
  for it to stabilize (typescript-eslint#10940).
* Baseline: `react-hooks/rules-of-hooks` is error; `@typescript-eslint/no-unused-vars`
  (from `recommended`) is error — it understands `import type` and the automatic
  JSX runtime. `set-state-in-effect` stays off (data-fetch-on-mount pattern).
* Lint is not yet bound in `frontend-maven-plugin` (dev/agent gate via npm).

## Layout

Most ui elements are located under the war folder. When deployed they are placed into the main application war file under the cm folder.

war/

## UI Themes (`src/main/ts/ui-themes/`)

The modern React layer ships a pluggable theme system. The default theme is
**Intersoft Data Labs** (sampled from `https://intsof.com/`). The product
wordmark remains **Percussion CMS**; the theme only aligns the chrome,
colors, and typography with the Intersoft brand.

* Tokens: `ui-themes/intersoft/intersoftTheme.ts` (colors, type, spacing, brand)
* React context: `ui-themes/ThemeProvider.tsx` (injects CSS custom properties)
* Branded chrome: `ui-themes/components/Branding.tsx` (`<BrandBar />`, `<BrandFooter />`)
* Brand assets: `src/main/webapp/cm/themes/intersoft/brand/`
* Per-theme guide + customisation: `ui-themes/README.md`

## Modern Publishing UI (feature 990)

Primary nav `view=publish` redirects (PR-5) to `/cm/app/spa.jsp?entry=publish` (query contract); React `PublishingShell` mounts inside the SPA shell. Product host `publishModern.jsp` was removed in PR-8.

### Query parameters (allowlisted)

|   Param    |                         Purpose                          |
|------------|----------------------------------------------------------|
| `section`  | `sites` (default), `status`, `logs`, `design`, `runtime` |
| `siteId`   | Preselect site (safe charset)                            |
| `serverId` | Preselect server                                         |

Classic Minuet `publish.jsp` and JSF `/ui/publishing`, `/ui/pubruntime` entries redirect to this shell.

Spec/plan/tasks: `specs/990-unified-publishing-ui/`.

## Modern Content Explorer (feature 992)

Modern React replacement for the legacy Miller-column Finder and the Desktop Content Explorer (DCE). New entry points mount `ContentExplorerShell` (US1 core navigate), plus per-feature panels for menus (US3), folder security (US4), search (US5), and advanced CE tools (US7). New reusable `ContentBrowser` dialog (US2) replaces the per-host asset / page / folder pickers.

### Entry points

|            Surface             |                URL                |                                              Component(s)                                              |
|--------------------------------|-----------------------------------|--------------------------------------------------------------------------------------------------------|
| **SPA product explorer**       | `cm/app/spa.jsp?entry=explorer`   | `ContentExplorerShell` (primary product path)                                                          |
| Retired ContentBrowser dialog (#8173) | `cm/app/assetPickerModern.jsp` → 301 `spa.jsp?entry=explorer` | `ContentBrowser` now via Assembly slot-add (`entry=assembly`) |
| Retired ContentBrowser dialog (#8173) | `cm/app/pagePickerModern.jsp` → 301 `spa.jsp?entry=explorer` | `ContentBrowser` now via Assembly slot-add (`entry=assembly`) |
| Retired ContentBrowser dialog (#8173) | `cm/app/folderPickerModern.jsp` → 301 `spa.jsp?entry=explorer` | `ContentBrowser` now via Architecture create-from-folder (`entry=architecture`) |
| Retired action menu pilot (#8173) | `cm/app/actionMenuModern.jsp` → 301 `spa.jsp?entry=explorer` | `ContextMenu` + `ActionToolbar` in Explorer chrome |
| Retired search panel (#8173)   | `cm/app/searchModern.jsp` → 301 `spa.jsp?entry=explorer` | `SearchPanel` via Explorer search toggle |
| Retired advanced CE pilot (#8173) | `cm/app/us7AdvancedModern.jsp` → 301 `spa.jsp?entry=explorer` | `ClipboardPanel` + wizards + `DependencyViewer` + `RelationshipsView` via Explorer view toggles |

Product shell hosts (`explorerModern.jsp`, `homeModern.jsp`, etc.) were **removed in PR-8**. Residual dialog pilots (`assetPickerModern.jsp`, `pagePickerModern.jsp`, `folderPickerModern.jsp`, `actionMenuModern.jsp`, `searchModern.jsp`, `us7AdvancedModern.jsp`, `folderSecurityModern.jsp`) were **removed in #8173** (plus #8075 slice 1); bookmarks 301 to `spa.jsp?entry=explorer` via `PSRetiredExplorerBridgeRedirect` + `PSWebUiSpaFallbackFilter`. Legacy Finder chrome (`.perc-mcol`, `$.perc_finder()` widgets) is **not** loaded on any modern surface.

### Finder / DCE retirement

The legacy Miller-column Finder is hard-cut in 8.2:

- JSP entry points in `cm/app/` no longer include `finder.jsp` / `finder_js.jsp` and no longer mount `$.Percussion.PercFinderView()`. `siteArchitecture.jsp` is not shipped; bookmarks 301 to SPA Navigation. `editAsset.jsp` is not shipped (#3473); bookmarks 301 to the React Content Editor (`spa.jsp?entry=editor`). `?view=editor` is the same SPA host, not `webmgt.jsp`. Primary mount bridges `admin.jsp`, `editTemplate.jsp`, `users.jsp`, `webmgt.jsp`, `publish.jsp`, `dashboard.jsp` are not shipped (#8074); bookmarks 301 to SPA Design / Publish / Home / Admin / Editor via `PSRetiredJspRedirectServlet` + `PSWebUiSpaFallbackFilter` (`?view=dashboard|users|webmgt|editTemplate` route to the same SPA entries). Residual Explorer bridge pilots (`actionMenuModern.jsp`, `assetPickerModern.jsp`, `folderPickerModern.jsp`, `pagePickerModern.jsp`, `searchModern.jsp`, `us7AdvancedModern.jsp`, `folderSecurityModern.jsp`) are not shipped (#8173 / #8075); bookmarks 301 to SPA Explorer (`?view=explorer` → `spa.jsp?entry=explorer`).
- The Desktop Content Explorer (DCE) is **not required for core admin** in 8.2 (CE-not-required sign-off, SC-007).
- Per-host migration: `host-asset-picker`, `host-page-picker`, `host-folder-picker` are migrated to the modern `ContentBrowser` (PRs #1391 + #1394); the pilot JSPs are retired in #8173 and Playwright coverage is re-homed onto live SPA pickers (Assembly slot-add for asset/page, Architecture create-from-folder for folder). The slot-add picker (AssemblyHost + Explorer shell) is the SPA home for in-picker search (`enableSearch`, #8290): its SearchPanel + Open-to-Confirm regression tests (`@content-browser-search`, `@issue-3714`) live in `host-asset-picker.spec.js`; the Architecture folder/landing pickers stay browse-only. `host-aa-contentbrowser-dialog` is deferred to 8.3 (Dojo Track A blocker per the WebUI AGENTS.md Track A "no new Dojo code" rule). `host-home-library` is optional (gated on the 989 widget builder).
- Pre-existing Java finder consumers still remain in the legacy view/plugin layer (e.g. `PercFolderPropertiesDialog`, `PercNavigationManager`, `PercContributorUiAdaptor`); these are the per-host follow-up migration tracked in `specs/992-react-content-explorer/checklists/cutover-inventory.md` §C. They are not on the 8.2 critical path; they remain functional through 8.2.x. The classic new-site dialog and template-editor JSPs are retired (#8226): new-site creation is the React `SiteCreateWizard` and template editing is the React Design editor. The dead classic Finder JS/CSS assets, `shared-finder.js`, and the six retired `static-bundles.json` page packs are retired (#8394); `importTemplate.jsp` remains as the classic `common_js.jsp` test host.

### Modern REACT CHROME — interactive map

|       Component        |         Mount path         |                                      Role                                       |
|------------------------|----------------------------|---------------------------------------------------------------------------------|
| `ContentExplorerShell` | SPA `entry=explorer`       | Tree + detail-list + action toolbar + context-menu compose                      |
| `ExplorerTree`         | inside Shell               | Sites / folders tree; lazy expand                                               |
| `DetailList`           | inside Shell               | Item list with pagination; SC-005 perf regression                               |
| `ReducedActions`       | inside Shell               | Per-item menu (open/preview/createFolder/rename/move/copy/delete)               |
| `ContextMenu`          | inside Shell               | Right-click menu driven by server `actions/...` REST                            |
| `ActionToolbar`        | inside Shell               | Top toolbar driven by the same server action set                                |
| `FolderSecurityPanel`  | Explorer shell + `FolderAclDialog` (sole hosts since #8075 pilot retirement) | ACL + folder properties (community/locale/DF/workflow); `aclLockout.ts` + bootstrap identities |
| `SearchPanel`          | Explorer shell search toggle (`entry=explorer`) + slot-add `ContentBrowser` (`enableSearch`, #8290) | Extended search with retry / open / reveal              |
| `ClipboardPanel`       | Explorer shell clipboard toggle (`entry=explorer`) | Copy / cut / paste to a target folder                 |
| `SiteCopyWizard`       | Explorer shell site-copy toggle (`entry=explorer`) | 5-step site copy wizard                          |
| `SubfolderCopyWizard`  | Explorer shell subfolder-copy toggle (`entry=explorer`) | 3-step subfolder copy wizard                 |
| `DependencyViewer`     | Explorer shell dependencies toggle (`entry=explorer`) | 6-dimension dependency summary (AA populated, 5 dimensions client-side preview) |
| `RelationshipsView`    | Explorer shell relationships toggle (`entry=explorer`) | 4 primary IA rows + AA / reverse details (same partial) |

### Spec / artifacts

- Spec/plan/tasks: `specs/992-react-content-explorer/`.
- Capability matrix roll-up: `specs/992-react-content-explorer/contracts/capability-matrix.md` §"T086 status roll-up (2026-07-20)".
- a11y checklist (T082): `specs/992-react-content-explorer/checklists/a11y-spotcheck.md`.
- i18n key inventory (T083): `specs/992-react-content-explorer/checklists/i18n-key-presence.md`.
- Cutover inventory + per-phase sign-off (T085): `specs/992-react-content-explorer/checklists/cutover-inventory.md`.
- 8.2 parity evidence (T089a): `docs/ai-generated/release/992-8.2-parity-evidence.md`.
- Security review (T089): `docs/ai-generated/release/security-review-992.md`.

### Verification

|             Suite              |                         Where                         |                       Pattern                        |
|--------------------------------|-------------------------------------------------------|------------------------------------------------------|
| Vitest (component + a11y gate) | `WebUI/src/test/ts/{contentExplorer,contentBrowser}/` | `cd WebUI/src/main/frontend && npx vitest run`       |
| Playwright (E2E + a11y gate)   | `modules/perc-qa-automation/frontend/tests/`          | `cd modules/perc-qa-automation/frontend && npm test` |

## Modern Unified Workflow & Admin UI (feature 993 / #3088 / #3201)

Modern React replacement for the legacy Workflow, Role, User, Category, and Admin UI screens. **One product shell:** `AdminShell` titled **Admin tools**. Workflow, roles, users, and categories are in-shell tabs — there is no separate Administration sibling (`admin-sibling-workflow-link`, #3340). `WorkflowAdminShell` is a redirect stub into `/admin/:tab`.

### Entry points (SPA — PR-5/PR-8)

|      Page      |               URL               |                                       Component(s)                                        |
|----------------|---------------------------------|-------------------------------------------------------------------------------------------|
| Admin tools    | `cm/app/spa.jsp?entry=admin`    | `AdminShell` (tasks, logs, notifications, tools, workflow, roles, users, categories)      |
| Legacy workflow entry | `cm/app/spa.jsp?entry=workflow` | Redirects into `AdminShell` workflow tab (`/admin/workflow`)                         |

Former product hosts `adminWorkflowModern.jsp` / `adminModern.jsp` were removed in PR-8.

### React Components — interactive map

|          Component          |      Mount path      |                                       Role                                       |
|-----------------------------|----------------------|----------------------------------------------------------------------------------|
| `AdminShell`                | SPA `entry=admin`    | Unified Admin tools (tasks, logs, notifications, tools + workflow/roles/users/categories) |
| `WorkflowAdminShell`        | redirect only        | Legacy name; `Navigate` to `/admin/:tab` (#3088)                                 |
| `WorkflowsSection`          | Admin tab            | Workflow list, creation, editing, state & transition management                  |
| `WorkflowAssignmentSection` | inside Workflow tab  | Site-to-workflow mapping, contentType & publishing default template rules        |
| `RolesSection`              | Admin tab            | Role list, creation, member management with dual list picker                     |
| `UsersSection`              | Admin tab            | User list, user creation, role & group assignment                                |
| `CategoriesSection`         | Admin tab            | Category tree explorer, node creation, lock management                           |
| `InContextTransitionButton` | standalone / editor  | Action button for executing item workflow state transitions                      |
| `TasksSection`              | inside AdminShell    | Scheduled task list, schedule builder, trigger actions                           |
| `TaskLogsSection`           | inside AdminShell    | Task execution logs, status filter, detail viewer                                |
| `TaskNotifications`         | inside AdminShell    | Email notification template manager                                              |
| `ToolsSection`              | inside AdminShell    | System tools layout container                                                    |
| `DoctorPanel`               | inside ToolsSection  | Unified diagnostics incl. `check-consistency` integrity checks & RxFix repairs  |

### Spec / artifacts

- Spec/plan/tasks: `specs/993-workflow-admin-react-ui/`.

