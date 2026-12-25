# Unified UI Plan — React / TypeScript Only (Aggressive)

|          Field           |                                                                       Value                                                                        |
|--------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------|
| **Status**               | **Active — product direction (rev 4.2, 2026-12-20; statuses reconciled to `WebUI/src/main/ts/registry.ts`)**                                     |
| **Supersedes**           | Track A (Dojo→jQuery as product strategy), Track B dual-mode / soft cutover, bridge-first hybrid, dual production modes, “carry jQuery into React” |
| **Canonical SPA design** | [`#000-pure-react-spa/design.md`](../#000-pure-react-spa/design.md) (infra PRs 1–9)                                                                |
| **Module**               | `WebUI/` (React + TypeScript + Vite)                                                                                                               |
| **Stack**                | React 19, TypeScript ^6.0.3, Vite, Jetty WAR under `/cm/`                                                                                             |

---

## 1. Product locks (non-negotiable)

1. **The product UI is React + TypeScript.** New user-facing work ships in `WebUI/src/main/ts/` inside the SPA (`spa.jsp` / path routes). Not jQuery, not Knockout, not Dojo, not a new bridge island for a product page.
2. **Do not carry jQuery forward into the new UI.**
   - SPA / modern bundle (`perc-modern-ui.js`) and all of `src/main/ts/**` are **jQuery-free**.
   - No `import` of jQuery, no `window.$`, no jQuery UI / FancyTree / plugins from React.
   - Reimplement needed behavior with React + typed REST (`api/*`).
   - jQuery remaining in the WAR or in `WebUI/src/main/frontend/package.json` is **only** for packing residual legacy pages (`build:legacy`) until those pages are deleted after SPA acceptance.
   - **Forbidden:** wrapping jQuery widgets in React, calling legacy `$.perc_*` from TS, or loading jQuery on `spa.jsp` / login for “convenience.”
3. **No dual mode.** No feature flag that keeps classic and modern as peer production UIs for the same feature. Rollback = git revert / redeploy.
4. **No new bridges.** `PercModernUI.mount` is **legacy debt**, not a pattern for new work. Do not add mounts for product navigation. Prefer SPA routes (and SPA dialogs when openers are ready).
5. **No “shell counts as done.”** A screen is **not** accepted until features work end-to-end (load data, act, navigate, errors, roles). Empty chrome is a defect, not a milestone.
6. **Screen-by-screen, feature-by-feature.** Prove one surface fully, then delete its legacy peer when safe, then move on. Home first.
7. **Server entry stays query-only for redirects/login.** `spa.jsp?entry=…` (or path after client handoff). Never `Location: …#/…`.

---

## 2. What already shipped (infra — not functional acceptance)

SPA program PR-1…PR-9 built the **front door and shell**:

|   Wave    |                                   What landed                                    |                                                    Honest status                                                     |
|-----------|----------------------------------------------------------------------------------|----------------------------------------------------------------------------------------------------------------------|
| Login     | React `LoginPage` on `rxlogin.jsp`                                               | **Shipped** — CSRF/errors/return wired (`auth`/`login` modules)                                                      |
| App shell | TopNav, bootstrap, 401→login, BrowserRouter + filter                             | **Shipped** (`app/layout`, `app/routes.tsx`)                                                                         |
| Routes    | SPA entries `home`, `publish`, `workflow`, `admin`, `widget-builder`, `developer`, `design`, `architecture`, `explorer`, `profile`, `assembly`, `editor`, `actionpage`, `unavailable` | **Shipped shells** — registry lists `HomeShell`, `PublishingShell`, `WidgetBuilderApp`, `ContentExplorerShell`, `ContentBrowser`, `ClipboardPanel`, `SiteCopyWizard`, `SiteCreateWizard`, `SubfolderCopyWizard`, `DependencyViewer`, `RelationshipsView`, `SearchPanel`, `FolderSecurityPanel`, `ActionToolbar`, `ContextMenu`, `WorkflowAdminShell` (redirect → Admin), `AdminShell`, `DeveloperShell`, `DesignShell`, `ArchitectureShell`, `ActionPageHost`, `Dashboard` + widgets — functional depth varies |
| Cutover   | `index.jsp` → SPA for modern views; obsolete `*Modern.jsp` product hosts deleted | **Routing done**                                                                                                     |
| Gadgets   | React gadgets section on Home (`Dashboard` + widget set)                         | **Compose done** — each gadget is interactive (no `UnavailableGadgetShell` stubs remain)                             |

**Vendor Dojo library** and the vendor `ps.*` Active Assembly runtime were removed from the tree
(#1197, #8541). Residual jQuery/legacy JSP layers still exist only as **legacy debt to eliminate or
replace in React** — never as a long-lived second product UI. The former JSF Admin/Publishing,
GWT `PCM-PkgMgtUI/`, and `WebUI/war/cui/` layers are retired (see `ui-layer-inventory.md`).

---

## 3. Target architecture (single product path)

```
Browser
  │
  ├─ Public:  /rxlogin.jsp  → React LoginPage  → POST /login
  │
  └─ Auth:    /cm/app/spa.jsp?entry=…  OR  /cm/app/{home|publish|…}
              → React App (BrowserRouter + AppLayout + TopNav)
              → Feature route → *Shell / feature modules (TS)
              → REST (typed api/*) + CSRF + TMX
```

|                           Concern                           |                                                   Rule                                                   |
|-------------------------------------------------------------|----------------------------------------------------------------------------------------------------------|
| Product navigation                                          | SPA only                                                                                                 |
| Feature code                                                | `WebUI/src/main/ts/**`                                                                                   |
| New pages                                                   | SPA route (+ server allowlist if deep-linked)                                                            |
| Legacy full-page exits                                      | Temporary only until that feature is React; then delete exit                                             |
| Residual `PercModernUI.mount`                               | Only until that host is rewritten or deleted — **no new hosts**                                          |
| jQuery / Knockout / JSF / GWT / residual Dojo-shaped `ps.*` | **Debt only** (retired layers: JSF Admin/Publishing, GWT `PCM-PkgMgtUI/`, `war/cui/`, Dojo/`ps.*`). Never import into SPA. Touch only to fix blockers or to **delete** |

---

## 4. Screen register (order of work)

Status meanings:

|     Status      |                                     Meaning                                      |
|-----------------|----------------------------------------------------------------------------------|
| **Shell**       | Route/chrome exists; features incomplete or broken                               |
| **Partial**     | Some features work; gaps known                                                   |
| **Accepted**    | Passes acceptance checklist on a real CMS; legacy peer removed or explicitly N/A |
| **Legacy exit** | Still full-page leave SPA (must become SPA or be retired)                        |

### Wave 0 — Front door (keep green)

|  Surface   |          Entry           |     Status      |                             Notes                             |
|------------|--------------------------|-----------------|---------------------------------------------------------------|
| Login      | `/rxlogin.jsp`           | Partial         | React `LoginPage` shipped (CSRF, locales, errors, return SPA) |
| App chrome | TopNav / user menu / 401 | Partial         | React shell: roles hide/show, logout, deep links              |

### Wave 1 — **Home first (current focus)**

| Surface  |             Entry             |          Status          |                                                                 Notes                                                                 |
|----------|-------------------------------|--------------------------|---------------------------------------------------------------------------------------------------------------------------------------|
| **Home** | `/cm/app/home`, `?entry=home` | **Partial — SPA shipped** | `HomeShell` renders all six SPA sections on `/home/*` from REST; acceptance checklist below verified 2026-12-22 (#8830) — 9/10 items carry file:line/test evidence, the manual-smoke sign-off item remains open, so Home stays Partial |

**Home sections (each must work):** all six are implemented under
`WebUI/src/main/ts/home/sections/` and surfaced by `HomeShell`:

|  Section  |          Route           |                                Must work                                |
|-----------|--------------------------|-------------------------------------------------------------------------|
| Recent    | `/home` / `/home/recent` | List loads; open item → editor (or agreed SPA path); empty/error states |
| Bookmarks | `/home/bookmarks`        | List; open; empty/error                                                 |
| Library   | `/home/library`          | Browse/list; open; empty/error                                          |
| Search    | `/home/search`           | Query; results; open; empty/error                                       |
| Create    | `/home/create`           | Page/asset/blog wizards complete successfully                           |
| Gadgets   | `/home/gadgets`          | Widgets load/configure/persist as product requires                      |

**Home acceptance checklist (all required):**

Verified 2026-12-22 (#8830) against `origin/main` code, Vitest, and Playwright specs.
Each item cites its evidence; the one genuinely unverified item stays unchecked with its gap.

- [x] Fresh login lands on Home (correct role homepage metadata) — post-login default is the `/cm/app/` dispatcher (`WebUI/src/main/ts/login/redirect.ts:31`), which resolves `PSRoleService.getUserHomepage()` (`WebUI/src/main/webapp/cm/app/index.jsp:491`; `PSRoleService.java:524` in `projects/sitemanage` — user override > role resolve > Home, role-gated views fail closed to `home` via `PSDefaultLandingView`); the SPA index route redirects to `/home` (`app/routes.tsx:48`). Live-cell proof: `bug-3219-nav-homepage-landing.spec.js` (dispatcher default + Architecture-preference landing). Note: a user/role homepage preference for Architecture/Navigation intentionally lands there instead of Home.
- [x] Section tabs switch and deep links (`/home/gadgets`) work + refresh (path URL) — routes `home` and `home/:section` (`app/routes.tsx:49-50`); `HomeRoute.tsx` reads the section param and navigates on tab change; `HomeShell.tsx` syncs the active section from the route param and `home/deepLinkMap.ts` maps legacy `initialScreen` values. Vitest: `HomeShell.test.tsx:96,103,113`. Live-cell: `home-deep-links-sc-007.spec.js`. Refresh re-enters the same `home/:section` BrowserRouter path via the standard SPA fallback; no dedicated reload assertion exists in the home specs (test-level gap only).
- [x] Each section loads real data against live REST (not forever loading / silent fail) — Recent: `fetchRecentItems` with loading/error/empty states (`RecentSection.tsx:51-113`); Bookmarks: `fetchMyContent` with a retryable error block (`BookmarksSection.tsx:74-108,158-190`); Library: `fetchSites`/`fetchFolderChildren` (`LibrarySection.tsx:420-451`); Search: submit + error alert (`SearchSection.tsx:107,197-219`). Live-cell specs: `home-react-editor.spec.js`, `home-search-filters-row-actions-8543.spec.js`.
- [x] Open item navigates to a working editor path — `HomeShell.tsx:84-100` (`openHomeItem` → `openEditorHost`, folders stay on Home); `editor/openEditorHost.ts:134`. Vitest: `HomeShell.test.tsx:126,143` (React editor host, not leftover `view=editor`; folders do not open). Live-cell: `home-react-editor.spec.js`.
- [x] Create wizards finish without dead ends — `CreateWizard.tsx:73-79` mounts the Page, Asset, and Blog wizards. Vitest: `CreateWizard.test.tsx` (chooser incl. blog wizard `:73,106`), `PageWizard.test.tsx`, `AssetWizard.test.tsx`. Live-cell: `home-create-content-item-8174.spec.js`, `bug-3529-home-create-page-templates.spec.js`.
- [x] Gadgets usable for default set (no blank shell) — `Dashboard.tsx:154-223` (`DEFAULT_GADGET_IDS`/`DEFAULT_GADGETS` fallback renders the default widget set when no saved layout exists); `GadgetsSection.tsx:29-33` embeds `Dashboard` with the bootstrap user. Vitest: `GadgetsSection.test.tsx:28`, `HomeShell.test.tsx:67`. Fresh-H2 live-cell: `bug-6399-home-gadgets-fresh-h2.spec.js` (default-set gadget REST returns 200, not 500). Widgets without a REST peer render an explicit "not available" placeholder (`Dashboard.tsx:149-153`), never a blank tile.
- [x] TMX labels (no raw keys for primary chrome) — Home chrome resolves through the TMX `message(MSG…)` wrapper (`i18n/message.ts:133-134`, `HOME_TITLE`/`SECTION_RECENT`); a missing catalog entry falls back to the text after `@` in the key (`fallbackLabelFromKey`), never the raw `perc.ui…` key. Catalog entries: `modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx` (`perc.ui.home@My Recent`, `perc.ui.home.modern@Home`/`@Gadgets`). Vitest: `dashboardGadgetI18n.test.tsx`. Live-cell: `home-gadgets-i18n.spec.js`, `bug-1876-home-gadget-locale.spec.js`, `bug-1608-1609-login-locale.spec.js`.
- [x] Non-admin / admin differences correct — `topNavConfig.ts:88-102` (`topNavItemIds`: Admin item is admin-only; Architecture/Developer/Publish are admin-or-designer); Library empty-state copy differs for admins (`LibrarySection.tsx:194`); homepage landing fails closed for role-gated views (`cm/app/index.jsp:481-491`, `PSDefaultLandingView`). Vitest: `topNavConfig.test.ts:29,43,52,69`.
- [ ] Vitest for non-trivial logic; manual smoke on docker/dev CMS recorded — **partially verified; gap remains.** Vitest suites exist for the Home logic (`home/HomeShell.test.tsx`, `home/homeApi.test.ts`, `home/CreateWizard.test.tsx`, `dashboard/*`) and automated live-cell smoke exists as the Playwright surface specs cited above. **Gap:** no recorded human manual-smoke sign-off artifact for this checklist exists in-repo, and the #8830 docs verification did not run a live-cell manual smoke — this item stays unchecked until a human records a docker/dev manual pass.
- [x] No dependency on classic CUI Home for the same job — there is no `WebUI/war/cui/` tree; `cm/app/index.jsp` dispatches the `home` view to SPA `entry=home` (`index.jsp:305`) and the retired `dash`/`dashboard` views to the Home gadgets section; Home sections call typed REST only (`api/home/homeApi.ts`). The residual `cm/cui/components/*` strings are CSRF-guard exemptions (`Owasp.CsrfGuard.properties:231,259`), not a Home dependency.

**Home exit criteria:** checklist green → mark Home **Accepted** → remove any remaining classic Home peers still reachable from product nav.

### Wave 2 — Primary SPA features (after Home accepted)

Order (adjust only with product reason) — each entry is now shipped as a React shell in
`WebUI/src/main/ts/registry.ts` (`27-116`):

1. **Publish** (`PublishingShell`) — `/publish/{sites,status,logs,design,runtime}` (sites, status, logs, design, runtime, editions)
2. **Explorer** (`ContentExplorerShell`) — `/explorer` primary product path; tree, detail list, open, core actions + `ContentBrowser` picker and panels (`ClipboardPanel`, `SiteCopyWizard`, `SubfolderCopyWizard`, `DependencyViewer`, `RelationshipsView`, `SearchPanel`, `FolderSecurityPanel`, `ActionToolbar`, `ContextMenu`)
3. **Admin tools** (`AdminShell`) — `/admin/{tasks,logs,notifications,tools,packages,workflow,roles,users,categories}`; unified Admin shell (#3088)
4. **Workflow admin** (`WorkflowAdminShell`) — folded into `AdminShell` (#3088); registry keeps a redirect-only entry
5. **Widget Builder** (`WidgetBuilderApp`) — `/widget-builder`
6. **Developer** (`DeveloperShell`) — `/developer/<section>` (content types, templates, slots, keywords, locales, shared fields, system def, item filters, display formats, action menus, searches, views, extensions, relationship types, workflows, server configs, application files, file/database explorer, problems, object sorter, controls, sites, communities, roles, …)
7. **Design / Architecture** (`DesignShell` `/design/*`, `ArchitectureShell` `/architecture/*`) — template library + page-template layout/metadata, site nav tree + section dialogs/blog authoring
8. **Editor / Active Assembly / Action Page** (`EditorHost` `/editor`, `AssemblyHost`/`AssemblyCompareHost` `/assembly`, `ActionPageHost` `/actionpage`) — React editor + AA hosts

Same rule: **feature checklist per screen**, then delete legacy peer.

### Wave 3 — Remaining product surfaces (SPA or retire)

|                         Surface                          |                        Today                        |                                                                               Direction                                                                                |
|----------------------------------------------------------|-----------------------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Editor (webmgt / AA)                                     | **React SPA** (`EditorHost` `/editor`, `AssemblyHost`/`AssemblyCompareHost` `/assembly`) | Continue feature depth in React; legacy AA Dojo/ps runtime and JSP hosts retired (#8344, #8541) |
| Design / Architecture                                    | **React SPA** (`DesignShell` `/design`, `ArchitectureShell` `/architecture`) | Continue feature depth per [`design-templates-item-types/`](../design-templates-item-types/README.md); classic template-editor JSPs retired (#8226) |
| Residual dialog hosts (pickers, search panel, US7 tools) | **SPA panels** in Explorer shell (`ContentBrowser`, `SearchPanel`, `ClipboardPanel`, `DependencyViewer`, `RelationshipsView`, wizards) | Keep deleting residual bridge JSPs (pilot hosts retired #8173/#8075); `PercModernUI.mount` is delete-bound only — no active `PercModernUI.mount` bridge JSPs remain in `WebUI/` (the mount API survives only in the `registry.ts` bridge host code, comments, and tests) |
| Package Manager (GWT)                                    | **React** — `AdminShell` → Packages tab (`PackagesSection`: packages / visibility / builder) | GWT `PCM-PkgMgtUI/` deleted (#8053 / PR #8058); no GWT remains |
| JSF admin/publishing residual                            | **Retired** — Admin 100% retired (`AdminShell` replaces all JSF tools); Publishing JSF pages deleted (#1819); `/ui/publishing` + `/ui/pubruntime` are redirect stubs to `PublishingShell` | Dead commented JSF/MyFaces/Trinidad config in `cm/WEB-INF/web.xml` and `js/jsf/Utils.js` removed (#8686); no JSF layer remains |
| Desktop CE / Eclipse                                     | Out of band                                         | Not SPA; do not block Home                                                                                                                                             |

---

## 5. Working rules for agents & developers

### DO

- Implement features in **React + TypeScript** under `WebUI/src/main/ts/`.
- Use SPA routes and existing REST + CSRF + TMX patterns (**no jQuery**).
- For each screen: **acceptance checklist** + Vitest for non-trivial logic + real CMS smoke.
- Prefer fixing broken SPA behavior over wiring another jQuery page.
- After a surface is **Accepted**, delete obsolete hosts/scripts (including jQuery packs for that surface) in the same or immediate follow-up PR.

### DO NOT

- Add dual-mode flags or “keep classic as production peer.”
- Add new `PercModernUI.mount` product pages.
- **Import or depend on jQuery from the SPA / modern bundle / `src/main/ts`.**
- Wrap jQuery widgets in React or call `$.perc_*` from TypeScript.
- Add new Dojo or new Knockout features.
- Expand jQuery except critical security/hotfix on a **legacy** surface not yet replaced.
- Call a route “done” because the shell renders.

### Residual bridge / legacy code

- Documented only as **delete candidates** (`#000-pure-react-spa/residual-bridge-embeds.md`).
- Allowed to touch for: security, compile, or **removing** after React replacement.
- Not a place to invest new product UX.

---

## 6. Dojo / Track A historical note

Earlier plans used **Track A = Dojo→jQuery** and **Track B = React**. That split is **retired as product strategy**.

|                      Fact                       |                                                 Status                                                  |
|-------------------------------------------------|---------------------------------------------------------------------------------------------------------|
| Vendored Dojo 0.4.3 under ApplicationFiles      | **Removed** (security; e.g. #1197)                                                                      |
| Residual `ps.*` AA code / compat shims          | **Removed** (#8541) — `ps/**`, the `sos/widget/ImageGallery.js` shim, and the AA header/action-bar/footer fragments are deleted; surviving call sites were cleaned, not carried as debt |
| install-dojo.xml / residual `dojo.*` call sites | **Removed** — `install-dojo.xml` deleted and no longer invoked from `install.xml`; surviving XSL/Java call sites carry no Dojo references (guarded by `PSLegacyUiRetirementTest`; verified #8830) |

---

## 7. Immediate next work (execution)

1. **Acceptance depth per screen (Waves 1–3)** — the React shells are mounted; drive the remaining
   per-screen acceptance checklists (features load data, act, navigate, errors, roles) and delete the
   last legacy peers as each surface is accepted.
2. Update residual docs/AGENTS as each acceptance lands (keep `ui-layer-inventory.md` aligned with
   `WebUI/src/main/ts/registry.ts`).
3. Keep the §8 verification standard on every screen increment.

Infra PRs (login shell, cutover, path URLs) stay; **value is measured by accepted screens**, starting with Home.

---

## 8. Verification standard (every screen)

|   Layer   |                            Required                             |
|-----------|-----------------------------------------------------------------|
| Manual    | Checklist on real CMS (docker/dev)                              |
| Automated | Vitest for logic; Playwright where already used for the surface |
| Build     | `cd WebUI && ../mvnw clean install` before PR                   |
| Review    | Erlang pre-commit on authored code                              |
| Legacy    | Explicit “delete / keep temporary” note in PR                   |

---

## 9. Related artifacts

|                                              Artifact                                               |                            Role                             |
|-----------------------------------------------------------------------------------------------------|-------------------------------------------------------------|
| [`#000-pure-react-spa/design.md`](../#000-pure-react-spa/design.md)                                 | SPA entry, bootstrap, router, PR 1–9 history                |
| [`#000-pure-react-spa/residual-bridge-embeds.md`](../#000-pure-react-spa/residual-bridge-embeds.md) | Residual mounts to eliminate                                |
| [`WebUI/AGENTS.md`](../../../WebUI/AGENTS.md)                                                       | Module agent rules (React-only product)                     |
| [`ui-layer-inventory.md`](ui-layer-inventory.md)                                                    | Layer inventory (reconciled 2026-12-20; this plan wins on direction) |

---

## 10. Key decisions (rev 4.0)

|  ID   |                                            Decision                                             |
|-------|-------------------------------------------------------------------------------------------------|
| KD-R1 | Product UI = React + TypeScript SPA only                                                        |
| KD-R2 | **No jQuery in the new UI** (modern bundle / `src/main/ts`); jQuery is delete-bound legacy only |
| KD-R3 | No dual mode / no soft feature-flag cutover                                                     |
| KD-R4 | No new PercModernUI product hosts                                                               |
| KD-R5 | Shell ≠ done; feature acceptance required                                                       |
| KD-R6 | Home first, then Publish → Explorer → Admin → Workflow → WB                                     |
| KD-R7 | Track A Dojo→jQuery as product strategy is retired; vendor Dojo already gone                    |
| KD-R8 | Server redirects stay query `entry` contract; client uses path URLs                             |

