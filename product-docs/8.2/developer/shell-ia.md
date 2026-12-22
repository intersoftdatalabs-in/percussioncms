---
id: developer-shell-ia
title: Developer shell
description: 3-pane Developer shell navigation, density, and detail rail in Percussion CMS 8.2
version: "8.2"
order: 52
tags: [developer, ui]
---

# Developer shell

The **Developer** module (`/cm/app/developer`, route `/developer/:section`,
entry `spa.jsp?entry=developer&section=<slug>`) uses a 3-pane shell: a left
**domain tree**, a center **catalog** pane, and a right **detail rail**.

The route requires the **Admin** or **Designer** role (a user without either is
redirected to `/home`). The SPA gate is a UX gate only — every REST call remains
authoritative and may still return **403** for Admin-only endpoints.

## Panes and chrome

| Pane | Contents |
|------|----------|
| **Domain tree** | Design objects grouped as **Content**, **Assembly**, **UI**, **Security**, **System**, and **Pipeline Apps**. A filter box (**Type to filter sections...**) narrows sections by slug or display label. |
| **Catalog** | The existing per-section catalog table (content types, templates, slots, and so on). Deep links (`section=<slug>`) and catalog selectors are unchanged. |
| **Detail rail** | Section title, domain / section breadcrumb, and a short context hint. Database Explorer, Problems, and Object Sorter are full catalog sections in the center pane; the rail never renders panel content. The rail auto-collapses when an object detail editor opens so editors get full width, and can be toggled manually from the toolbar (**Hide context rail** / **Show context rail**). |

Above the panes, the shell header shows **Developer**, a one-line intro, and
related links: **Design** (template library SPA) and, when Widget Builder is
active for an Admin/Designer, **Widget Builder**.

The center pane has a sticky toolbar with the active section title, a
**Density** selector, and the rail toggle. Grid columns are `240px / 1fr /
260px` with the rail visible and `240px / 1fr` when it is hidden.

### Domain membership

| Domain | Sections (catalog order) |
|--------|--------------------------|
| **Content** | Content Types, Shared Fields, Keywords, Item Filters, Searches, Views, Relationship Types, System Def |
| **Assembly** | Templates, Slots, Display Formats, Action Menus, CE Controls |
| **UI** | Locales, Sites, Communities, Community Visibility |
| **Security** | Roles, API Keys |
| **System** | Server Configs, Application Files, File Explorer, Database Explorer, Problems, Object Sorter, Extensions, Workflows, Preferences |
| **Pipeline Apps** | Pipelines |

Every section is a real center-pane panel; no placeholder panels remain.

## Domain tree behavior

- The active domain is always expanded so the current section stays visible.
  Domain headers show `▾` / `▸` and a **Collapse** / **Expand** label.
- The filter matches the section slug and its display label case-insensitively;
  domains with no matching sections are hidden.
- Tree items expose `tree` / `treeitem` semantics, `aria-expanded` on domains,
  and `aria-selected` on the active section. Section item ids keep the legacy
  `tab-developer-<section>` form so existing deep links and selectors keep
  working.
- Selecting a section clears any pending cross-panel object hand-off (see
  below).

## Keyboard

- **Up / Down** move between visible section items (wrapping at the ends);
  **Home / End** jump to the first / last item.
- **Left / Right** collapse or expand a domain header; **Enter** or **Space**
  on a domain header toggles it, and on a section selects it.
- **Escape** returns focus to whatever held it before the tree took focus (or
  the domain filter box when no previous element is available).
- Tree shortcuts are ignored while typing in the domain filter input, so text
  editing stays native.
- Inside tabbed object editors (such as Templates and Server Configs), **Left /
  Right / Home / End** move between editor tabs.

## Density

The catalog toolbar carries a **Density** switch. **Comfortable** is the
default; **Compact** tightens cell padding (`8px 12px` → `4px 8px`), base font
size (`0.9rem` → `0.85rem`), pane padding, section padding, and grouped-section
gaps for dense review sessions. Detail panels render grouped sections and tabs,
with a sticky toolbar shared with the catalog surface.

## Section error isolation

Each section is wrapped in its own error boundary. A render or load failure in
one section renders an alert (`Unable to load <section>. Other Developer tabs
remain available.`) inside the catalog pane instead of replacing the whole
Developer route; other sections remain navigable.

## Cross-panel object deep links

**Problems → Open source** and the **Community Visibility** navigator's per-row
**Open** button hand a targeted `(section, objectId)` selection to the peer
catalog: the shell switches tabs and the peer panel auto-selects and opens the
referenced object (exact id match first, then case-insensitive). The hand-off is
consumed once — if the object was renamed or deleted, the peer tab shows the
notice `The linked object <token> was not found in this catalog. It may have
been renamed or deleted.` instead of opening anything, and revisiting the tab
later shows the plain catalog. Manually picking another section in the domain
tree drops a pending hand-off.

The same behavior is available as a URL: `/cm/app/developer/<section>?object=<token>`
(or `spa.jsp?entry=developer&section=<slug>&object=<token>`), which survives
login returns. The object token must match `[A-Za-z0-9_. -]{1,128}` (dots and
interior spaces are allowed, e.g. `perc.page` or `Default Workflow`); blank
tokens, `.`, `..`, and tokens with slashes or other unsafe characters are
ignored. The legacy query form is normalized to `/developer/<section>?object=…`
and preserves the object token.

Community Visibility maps its object types to peer sections:

| Visibility object type | Peer Developer section |
|------------------------|------------------------|
| `NODEDEF` | Content Types |
| `TEMPLATE` | Templates |
| `SLOT` | Slots |
| `DISPLAY_FORMAT` | Display Formats |
| `SEARCH_DEF` | Searches |
| `VIEW_DEF` | Views |
| `SITE` | Sites |
| `WORKFLOW` | Workflows |
| `ACTION` | Action Menus |
| `ITEM_FILTER` | Item Filters |

Types without a peer catalog render no **Open** button.

## Deep-link section slugs and aliases

Section slugs are lowercased and `_` is converted to `-` before lookup. Unknown
or blank sections fall back to `content-types`. Common aliases accepted on the
Developer entry/route include:

| Alias examples | Section |
|----------------|---------|
| `contenttypes`, `content`, `ctypes` | `content-types` |
| `sharedfields`, `shared`, `shared-field` | `shared-fields` |
| `systemdef`, `system`, `sys-def` | `system-def` |
| `itemfilters`, `filters` | `item-filters` |
| `displayformats`, `display-format`, `df` | `display-formats` |
| `actionmenus`, `menus`, `actions` | `action-menus` |
| `search`, `view`, `cxviews` | `searches`, `views` |
| `locale`, `i18n` | `locales` |
| `extension`, `exits` | `extensions` |
| `relationshiptypes`, `relationships`, `rel-types` | `relationship-types` |
| `workflow`, `wfs` | `workflows` |
| `serverconfigs`, `configs`, `configurations` | `server-configs` |
| `applicationfiles`, `app-files`, `app-resources`, `cms-resources`, `sy05` | `application-files` |
| `fileexplorer`, `file-explorer-browse` | `file-explorer` |
| `databaseexplorer`, `db-explorer`, `database-explorer-browse` | `database-explorer` |
| `problem`, `validation`, `design-problems` | `problems` |
| `objectsorter`, `sorter`, `object-sort` | `object-sorter` |
| `cecontrols`, `controls`, `control` | `ce-controls` |
| `site`, `community`, `role`, `se03` | `sites`, `communities`, `roles` |
| `apikeys`, `api-key`, `api-scopes` | `api-keys` |
| `communityvisibility`, `comm-visibility`, `visibility-navigator`, `se05` | `community-visibility` |
| `pipeline`, `applications`, `xml-apps` | `pipelines` |
| `preference`, `prefs`, `settings`, `security`, `security-prefs` | `preferences` |

## Related

- [Developer](id:developer)
- [REST API](id:developer-rest)
- [Extensions & packages](id:developer-extensions)
- [Developer Preferences](id:developer-preferences)
- [Developer Problems](id:admin-developer-problems)
- [Developer Community Visibility](id:developer-community-visibility)
