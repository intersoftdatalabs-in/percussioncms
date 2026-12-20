# Unified UI Plan — React / TypeScript Only (Aggressive)

|          Field           |                                                                       Value                                                                        |
|--------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------|
| **Status**               | **Active — product direction (rev 4.2, 2026-12-20; statuses reconciled to `WebUI/src/main/ts/registry.ts`)**                                     |
| **Supersedes**           | Track A (Dojo→jQuery as product strategy), Track B dual-mode / soft cutover, bridge-first hybrid, dual production modes, “carry jQuery into React” |
| **Canonical SPA design** | [`#000-pure-react-spa/design.md`](../#000-pure-react-spa/design.md) (infra PRs 1–9)                                                                |
| **Module**               | `WebUI/` (React + TypeScript + Vite)                                                                                                               |
| **Stack**                | React 19, TypeScript 5.8, Vite, Jetty WAR under `/cm/`                                                                                             |

---

## 1. Product locks (non-negotiable)

1. **The product UI is React + TypeScript.** New user-facing work ships in `WebUI/src/main/ts/` inside the SPA (`spa.jsp` / path routes). Not jQuery, not Knockout, not Dojo, not a new bridge island for a product page.
2. **Do not carry jQuery forward into the new UI.**
   - SPA / modern bundle (`perc-modern-ui.js`) and all of `src/main/ts/**` are **jQuery-free**.
   - No `import` of jQuery, no `window.$`, no jQuery UI / FancyTree / plugins from React.
   - Reimplement needed behavior with React + typed REST (`api/*`).
   - jQuery remaining in the WAR or in `frontend/package.json` is **only** for packing residual legacy pages (`build:legacy`) until those pages are deleted after SPA acceptance.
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
| Routes    | SPA entries `home`, `publish`, `workflow`, `admin`, `widget-builder`, `developer`, `design`, `architecture`, `explorer`, `profile`, `assembly`, `editor`, `actionpage` | **Shipped shells** — registry lists `HomeShell`, `PublishingShell`, `WidgetBuilderApp`, `UnavailableView`, `ContentExplorerShell`, `ContentBrowser`, `ClipboardPanel`, `SiteCopyWizard`, `SiteCreateWizard`, `SubfolderCopyWizard`, `DependencyViewer`, `RelationshipsView`, `SearchPanel`, `FolderSecurityPanel`, `ActionToolbar`, `ContextMenu`, `WorkflowAdminShell` (redirect → Admin), `AdminShell`, `DeveloperShell`, `DesignShell`, `ArchitectureShell`, `ActionPageHost`, `Dashboard` + widgets — functional depth varies |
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
| **Home** | `/cm/app/home`, `?entry=home` | **Partial — SPA shipped** | `HomeShell` renders all six SPA sections on `/home/*` from REST; formal acceptance checklist below still pending sign-off |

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

- [ ] Fresh login lands on Home (correct role homepage metadata)
- [ ] Section tabs switch and deep links (`/home/gadgets`) work + refresh (path URL)
- [ ] Each section loads real data against live REST (not forever loading / silent fail)
- [ ] Open item navigates to a working editor path
- [ ] Create wizards finish without dead ends
- [ ] Gadgets usable for default set (no blank shell)
- [ ] TMX labels (no raw keys for primary chrome)
- [ ] Non-admin / admin differences correct
- [ ] Vitest for non-trivial logic; manual smoke on docker/dev CMS recorded
- [ ] No dependency on classic CUI Home for the same job

**Home exit criteria:** checklist green → mark Home **Accepted** → remove any remaining classic Home peers still reachable from product nav.

### Wave 2 — Primary SPA features (after Home accepted)

Order (adjust only with product reason) — each entry is now shipped as a React shell in
`WebUI/src/main/ts/registry.ts` (`26-119`):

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
| Residual dialog hosts (pickers, search panel, US7 tools) | **SPA panels** in Explorer shell (`ContentBrowser`, `SearchPanel`, `ClipboardPanel`, `DependencyViewer`, `RelationshipsView`, wizards) | Keep deleting residual bridge JSPs (pilot hosts retired #8173/#8075); `PercModernUI.mount` is delete-bound only |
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
| Residual `ps.*` AA code / compat shims          | **Debt** — replace with React or delete when AA is rewritten; **not** a jQuery product investment track |
| install-dojo.xml / residual `dojo.*` call sites | Cleanup when safe; not a parallel roadmap                                                               |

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

