---
id: admin-developer-searches
title: Developer Searches
description: Create, copy, rename, delete, edit field criteria, and set a custom search URL for Content Explorer searches from Developer Searches chrome
version: "8.2"
order: 46
tags: [admin, developer, searches]
---

# Developer Searches

**Developer → Searches** lists Content Explorer search definitions (Workbench
**Search** editor: unique name, label, type, display format, parent category,
max results, case sensitivity, user-customizable flag, and external search).
Admins can **create** a standard search and **delete** a user search from this
chrome.

When editing an existing search, the detail view uses a Workbench-style
multi-tab editor with a sticky header, sticky **Edit / Save / Cancel** toolbar
with an interactive lock-status icon (hover for lock user and time, click for a
toast with lock user, lock time, and last-save timestamp), and two tabs:

- **General** — Search metadata, execution and placement settings, properties,
  field criteria (or custom URL), and design gaps.
- **Security** — Object ACL permissions for the search.
The **name** is required, must be unique across searches and views
(case-insensitive), and must not contain spaces, wildcards (`*` / `%`), or
path characters. After create, the name changes only through the
**Rename search** section on the General tab (`POST
/services/searches/{idOrName}/rename`); PUT never renames. Views stay on
**Developer → Views** and are not listed here (Inbox and other CX views are
not deleted from this catalog).

Admins can add, remove, and reorder **field criteria** on a user or standard
search from this chrome. Packaged/system searches (for example
`Default_Search` and `RC_Search`) stay read-only (identity and field criteria).
When **Type** is **Custom**, a required **URL** field is shown; field criteria
are hidden because the search is a custom URL, not a field query. Custom-URL
searches are not executed from this chrome.

## Full-text search & folder scope

The General tab also exposes the CX full-text search (FTS) and folder-scope
properties under **Full-text search & folder scope**. The controls follow the
same lock as field criteria: they are read-only until **Edit** is clicked and
are persisted by **Save**.

| Control | Stored property | Notes |
|---------|-----------------|-------|
| **Search engine** | `searchEngineType` (`internal` / `external`) | Empty means the product default (internal). `external` enables the full-text engine; custom URL searches always run internally. |
| **Search mode** | `searchMode` (`simple` / `advanced`) | `simple` ignores field criteria and uses only the full-text query. |
| **Full-text query** | `FullTextQuery` | Query text used by the external engine (and by `simple` mode). |
| **Folder scope path** | `folderPath` | Folder path or folder id that limits results. Blank means all folders. |
| **Include sub-folders** | `includeSubFolders` | Only meaningful when a folder scope path is set. |
| **Query type** / **Expansion level** / **Body filter** | `querytype` / `expansionlevel` / `bodyfilter` | Legacy CX FTS tuning values; leave blank unless an integrator specifies them. |

On **Save**, a changed control is written to the search definition. Clearing a
text control removes that property; leaving it untouched keeps the stored
value. The REST payload carries the same names (`searchEngineType`,
`useExternalSearch`, `searchMode`, `fullTextQuery`, `queryType`,
`expansionLevel`, `bodyFilter`, `folderPath`, `includeSubFolders`).

## Execution and placement settings

The General tab (and create step 2) also exposes the search execution and
placement fields that `GET` already returns, lock-gated with the rest of the
editor:

| Control | REST field | Notes |
|---------|------------|-------|
| **Parent category** | `parentCategory` | Content Explorer saved-search placement: `1` My Content (default), `2` Community Content, `3` All Content, `4` Other Content. |
| **Max results** | `maximumResultSize` | Positive integer bounds results. `-1` means unlimited. `0` / omitted keeps the stored value; values below `-1` are **400**. |
| **Case sensitive** | `caseSensitive` | Enables case-sensitive matching for the search. |
| **User customizable search properties** | `userCustomizable` | Allows end users to customize the search fields in the search UI. |
| **Use external search** | `useExternalSearch` | Runs on the external full-text engine (stays in sync with **Search engine** = `external`). Custom URL searches always run internally, so the checkbox is disabled for **Custom**. |

When **Edit** is clicked the controls unlock; **Save** persists only the values
that changed (a new search sends every value), and **Cancel** restores the
stored values without calling the server. An invalid **Max results** value
blocks **Save** and shows the validation message inline. On the wire, omitted
booleans leave the stored flags unchanged, so partial updates (for example a
label-only `PUT`) preserve all five fields. Copy search carries the source's
parent category, max results, case sensitivity, user-customizable flag, and
engine type to the copy.

## Product path — create, delete, field criteria, custom URL

1. Sign in as **Admin** (write calls require the Admin role).
2. Open **Developer → Searches**, or deep-link
   `spa.jsp?entry=developer&section=searches`.
3. Click **New search**. Create is a two-step wizard (shared
   create-wizard chrome, #7530): step **1. Name and label** takes the
   **name** (required — **Continue** stays disabled until the name is valid:
   no spaces, no `*` / `%`, no `/` or `..`) and optional label. Step
   **2. Details and create** takes the optional description, type
   (`StandardSearch` default, `CustomSearch`, or user `Search`), and
   display format id. For **Custom**, enter a **URL**: `http` / `https`,
   or a site-relative path starting with `/` (typically `/Rhythmyx/…`).
   Spaces, `javascript:` / `data:` schemes, and protocol-relative `//` URLs
   are rejected. Save stays disabled until the URL is valid. **Cancel**
   (either step, or **Escape**) returns to the catalog and does not call
   the server.
4. Click **Save**. A duplicate name is **409** and the editor shows that the
   search already exists. An invalid name is **400**. A missing or invalid
   custom URL is **400** and the editor shows that a URL is required. A
   non-Admin session is **403**. After a successful create, the name field is
   read-only and the catalog lists the new search (the save is persisted
   immediately; leaving and returning to the list still shows the row). A
   custom search round-trips `url` and `customSearch` on GET.
5. Optional: change label, description, type, URL (custom only), or display
   format id and **Save** again.
6. On a user or standard search, use **Field criteria** to add a field, set
   operator and value, reorder with **Move up** / **Move down**, or **Remove**.
   The field picker is the shared UI-08 picker also used by
   **Developer → Display Formats** columns and **Developer → Views** field
   criteria (one component over the same CX system-field catalog).
   Click **Save field criteria**. An unknown field name is **400**. A
   packaged/system search does not show the editor (PUT of `fields` is **409**
   and does not steal another user's design lock). A custom URL search hides
   the field-criteria editor.
7. Click **Delete** and confirm in the in-app dialog (not a browser prompt).
   The catalog no longer lists that search.
   Delete of a missing search is **404**. A search still used as a dependent,
   or locked by another user, is **409**.

Copy a search (including packaged/system searches such as `Default_Search` and `RC_Search`) from the detail toolbar with **Copy search** (`POST /services/searches/{idOrName}/copy`, Jackson root `SearchCopy`). Enter a unique new name with no spaces, wildcards, or path characters and confirm. The copy opens immediately and carries type, label, description, display format, custom URL, FTS/folder-scope options, execution properties (including external-engine properties), field criteria (including multi-value IN/BETWEEN and external-operator criteria), case sensitivity, maximum result size, parent category, and the user-customizable flag. Community visibility and community new-search defaults are not inherited. The source is neither locked nor modified. Duplicate name is **409**, invalid name is **400**, missing source is **404**, a view source is **400**, and a non-Admin session is **403**. **Cancel** (or **Escape**) posts nothing.

Rename a custom search from the **General** tab **Rename search** section:
enter the new name and **Rename**. The catalog and the detail title show the
new name only after the server accepts it (`200`); a duplicate name is
**409**, an invalid name is **400**, and a packaged/system search
(`Default_Search`, `RC_Search`) shows that rename is unavailable instead of
calling the server (**403** if forced). Label, description, type, display
format, and field criteria stay as they are.

Existing **execute** of standard searches (Explorer Search panel) is unchanged.

### Journey C trial — shared search/view pair

The CX-search journey trial (parent #1690) strings the shipped surfaces
together: create a standard search and a standard view from
**Developer → Searches** / **Developer → Views**, run the search from the
Content Explorer saved-search picker, run the view from the Explorer Views
tree, then delete both rows through the Developer confirms. The trial also
proves the live item-create surface for arbitrary trial types: an item of
a wizard-created trial type is created through
`POST /services/itemmanagement/item/create` (the same endpoint the React
editor host and Explorer New Item post), checked in, and the
saved-search run is asserted to list the created item row before the
item is recycled and the trial type deleted. The trial narrows the search
with a `sys_title like <item>` field criterion so the single matching row
lands on the unscoped execute page 1 (a criteria-less search pages, and
only the first 25 of ~245 rows render). Single-hit execute responses
arrive as a bare object rather than a one-element array; the panel wraps
them so the row renders. Automated H2
surface coverage lives in
`modules/perc-qa-automation/frontend/tests/developer-create-wizard-journeys-bcd.spec.js`
(`npm run test:surface -- --path tests/developer-create-wizard-journeys-bcd.spec.js`).

## Limits

- Name changes only through **Rename search** (`POST
  /services/searches/{idOrName}/rename`); PUT never renames.
- Packaged/system searches cannot be edited from this catalog.
- Views are a separate Developer catalog (UI-07).
- Custom URL is collected on create/save (`url` + `customSearch`) and is not
  executed from this chrome.
- FTS and folder-scope options are edited under the same design lock as field
  criteria; packaged/system searches stay read-only.
- **Parent category** accepts only `1`–`4`; **Max results** accepts `-1`
  (unlimited) or a positive integer; an explicit out-of-range value is **400**
  and omitted / `0` on `PUT` keeps the stored value. On execute without
  `maxResults`, a stored `-1` runs uncapped, a positive max bounds the results,
  and an unset `0` max uses the 25-row product default.
- **Use external search** is disabled for custom URL searches (they always run
  internally); `useExternalSearch=false` selects the internal engine unless the
  same `PUT` sends an explicit `searchEngineType`.

## REST

The chrome calls:

| Action | Request |
|--------|---------|
| List | `GET /services/searches` (views omitted) |
| Load | `GET /services/searches/{idOrName}` |
| Create | `POST /services/searches` (`name` required; unique, no spaces; optional `fields` criteria rows are stored and echoed, same shape as PUT; CustomSearch also sends `url` and `customSearch`) |
| Save | `PUT /services/searches/{idOrName}` (label, description, type, display format, `parentCategory` 1–4, `maximumResultSize` -1/positive, `caseSensitive`, `userCustomizable`, custom `url`; `fields` replaces criteria when present; FTS/folder-scope options: `searchEngineType`, `useExternalSearch`, `searchMode`, `fullTextQuery`, `queryType`, `expansionLevel`, `bodyFilter`, `folderPath`, `includeSubFolders`) |
| Rename | `POST /services/searches/{idOrName}/rename` (new `name` only; packaged/system is `403`; duplicate is `409`) |
| Copy | `POST /services/searches/{idOrName}/copy` (Jackson root `SearchCopy` with the new `name`; `200` with copied search, `400` invalid name or view source, `403` non-Admin, `404` missing source, `409` duplicate) |
| Delete | `DELETE /services/searches/{idOrName}` (`204` on success) |

Writes lock the search for the request and release it on save.

### Load failure and retry

The catalog rows render only after `GET /services/searches` succeeds.
When that load fails, the panel names the failure (**Could not load
searches**, plus the status or transport reason) instead of showing an
empty catalog, and offers **Retry**, which reloads the list. There is no
REST gap behind this screen: both the thin list and the row detail are
public REST (see the table above).

Integrator notes: [REST API — Searches](id:developer-rest).

## Community new-search defaults

Workbench could assign which searches are offered as **new search** for each
community (`cxNewSearch`). Admins and integrators read and replace that set with:

| Action | Request |
|--------|---------|
| Load | `GET /services/communities/{idOrName}/new-search-defaults` |
| Replace | `PUT /services/communities/{idOrName}/new-search-defaults` |

**Admin** only (**403** otherwise). An empty set is **200**, not 404. Unknown
search in the PUT body is **400**; unknown community is **404**. Admins edit this
set on **Developer → Communities** detail (**New-search defaults**): check
searches from this catalog, save, or clear all checkboxes to remove explicit
defaults. Search create/delete remains the table above and does not write these
defaults.

Contract: [REST API — Community new-search defaults](id:developer-rest).
