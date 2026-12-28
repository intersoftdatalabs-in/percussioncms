---
id: admin-developer-views
title: Developer Views
description: Create, copy, rename, delete, edit field criteria or custom URLs, and execute user custom URL views from Developer Views chrome
version: "8.2"
order: 47
tags: [admin, developer, views]
---

# Developer Views

**Developer → Views** lists Content Explorer view definitions (Workbench
**View** editor: unique name, label, type, display format, parent category,
max results, case sensitivity, user-customizable flag, external search, field
criteria, or a classic custom URL). Admins can **create** a standard
(field-criteria) view or a **user custom URL** view (`CustomView`), **delete**
a user view, **edit field criteria, execution settings, and parent category** on a user/standard
view, **update the URL** on a user custom URL view, and **execute** a user
custom URL view from this chrome. The **name** is required, must be unique

When editing an existing view, the detail view uses a Workbench-style multi-tab
editor with a sticky header, sticky **Edit / Save / Cancel** toolbar with an
interactive lock-status icon (hover for lock user and time, click for a toast
with lock user, lock time, and last-save timestamp), and two tabs:

- **General** — View metadata, execution and placement settings, properties, field
  criteria (or custom URL), **Execute** results panel, and design gaps.
- **Security** — Object ACL permissions for the view.
across views **and** searches (case-insensitive), and must not contain
spaces, wildcards (`*` / `%`), or path characters. After create, the name
changes only through the **Rename view** section on the General tab (`POST
/services/views/{idOrName}/rename`); PUT never renames. Searches stay on
**Developer → Searches**. Inbox-family and
other packaged `sys_cxViews` catalog keys (Inbox, Outbox, Recent, Session,
Checked Out By Me, Duplicate Folder Paths) are listed with a **Protected**
badge and **cannot** be updated, deleted, field-edited, or renamed from this catalog.
A new custom URL that points at a packaged Inbox-family page
(`../sys_cxViews/inbox.xml` and peers) is blocked the same way (REST **409**;
Save stays disabled).

The field picker is the shared UI-08 picker component also used by
**Developer → Display Formats** columns and **Developer → Searches** field
criteria: one component over the same CX system-field catalog. Packaged
custom-URL views in the `sys_cxViews`
family stay protected. User-created custom URL views hide the field-criteria
editor and collect a **URL** instead.

## Full-text search & folder scope

The General tab also exposes the CX full-text search (FTS) and folder-scope
properties under **Full-text search & folder scope**. The controls follow the
same lock as field criteria: they are read-only until **Edit** is clicked and
are persisted by **Save**. Packaged/protected views keep them read-only.

| Control | Stored property | Notes |
|---------|-----------------|-------|
| **Search engine** | `searchEngineType` (`internal` / `external`) | Empty means the product default (internal). |
| **Search mode** | `searchMode` (`simple` / `advanced`) | `simple` uses only the full-text query. |
| **Full-text query** | `FullTextQuery` | Query text for the external engine. |
| **Folder scope path** | `folderPath` | Folder path or folder id that limits results. Blank means all folders. |
| **Include sub-folders** | `includeSubFolders` | Only meaningful when a folder scope path is set. |
| **Query type** / **Expansion level** / **Body filter** | `querytype` / `expansionlevel` / `bodyfilter` | Legacy CX FTS tuning values. |

Clearing a text control removes that property; leaving it untouched keeps the
stored value. The REST payload carries the same names (`searchEngineType`,
`useExternalSearch`, `searchMode`, `fullTextQuery`, `queryType`,
`expansionLevel`, `bodyFilter`, `folderPath`, `includeSubFolders`).

## Product path — create, delete

1. Sign in as **Admin** (write calls require the Admin role).
2. Open **Developer → Views**, or deep-link
   `spa.jsp?entry=developer&section=views`.
3. Click **New view**. Create is a two-step wizard (shared create-wizard
   chrome, #7530): step **1. Name and label** takes the **name**
   (required — **Continue** stays disabled until the name is valid: no
   spaces, no `*` / `%`, no `/` or `..`) and optional label. Step
   **2. Details and create** takes the optional description, type (`View`
   default or `CustomView`), display format id, **Parent category**
   (default **My Content**), **Max results**, **Case sensitive**, **User
   customizable search properties**, and **Use external search**. **Cancel**
   (either step, or **Escape**) returns to the catalog and does not call the
   server.
4. For a **CustomView**, enter a classic relative **URL** (for example
   `../sys_cxViews/myapp.xml`). Save stays disabled until the URL is
   non-blank and valid (no schemes, no multi-segment `../` traversal). Field
   criteria are not collected for custom URL views.
5. Click **Save**. A duplicate name is **409** and the editor shows that the
   view already exists (including when the name is already in the catalog
   list). An invalid name is **400**. A blank or invalid custom URL is
   **400** and the editor shows that a URL is required. A non-Admin session
   is **403**. After a successful create, the name field is read-only and the
   catalog lists the new view immediately (the save is persisted to the views
   catalog; leaving and returning to the list still shows the row). A second
   **New view** using that same name stays on the editor with the duplicate
   error. A custom URL create round-trips `url` and `customView` on GET.
6. Optional: change label, description, type (on create only), display format
   id, **Parent category**, **Max results**, **Case sensitive**, **User
   customizable search properties**, **Use external search**, or (for a user
   custom URL view) the URL, then **Save** again.
7. Click **Delete** and confirm in the in-app dialog (not a browser prompt).
   The catalog no longer lists that view.
   Delete of a missing view is **404**. Inbox-family / packaged `sys_cxViews`
   views have no Delete control. A view still used as a dependent, or locked
   by another user, is **409**.

Copy a view (including packaged/system standard views such as `View_All`) from the detail toolbar with **Copy view** (`POST /services/views/{idOrName}/copy`, Jackson root `ViewCopy`). Enter a unique new name with no spaces, wildcards, or path characters and confirm. The copy opens immediately and carries type, label, description, display format, custom URL, FTS/folder-scope options, execution properties (including external-engine properties), field criteria (including multi-value IN/BETWEEN and external-operator criteria), case sensitivity, maximum result size, parent category, and the user-customizable flag. Community visibility and community new-search defaults are not inherited. The source is neither locked nor modified. Protected Inbox-family custom URL views cannot be copied (**409**); duplicate name is **409**, invalid name is **400**, missing source is **404**, and a non-Admin session is **403**. **Cancel** (or **Escape**) posts nothing.

Rename a custom view from the **General** tab **Rename view** section:
enter the new name and **Rename**. The catalog and the detail title show the
new name only after the server accepts it (`200`); a duplicate name is
**409**, an invalid name is **400**, and an Inbox-family / packaged
`sys_cxViews` view shows rename as unavailable instead of calling the
server (**403** if forced). Label, description, type, display format, URL,
and field criteria stay as they are.

## Execution and placement settings

The General tab (and create step 2) exposes the view execution and placement
fields that `GET` already returns, lock-gated with the rest of the editor:

| Control | REST field | Notes |
|---------|------------|-------|
| **Parent category** | `parentCategory` | Content Explorer Views tree placement: `1` My Content (default), `2` Community Content, `3` All Content, `4` Other Content. |
| **Max results** | `maximumResultSize` | Positive integer bounds results. `-1` means unlimited. `0` / omitted keeps the stored value; values below `-1` are **400**. |
| **Case sensitive** | `caseSensitive` | Enables case-sensitive matching for the view. |
| **User customizable search properties** | `userCustomizable` | Allows end users to customize the view's fields in the search UI. |
| **Use external search** | `useExternalSearch` | Runs on the external full-text engine (stays in sync with **Search engine** = `external`). Custom URL views always run internally, so the checkbox is disabled for **CustomView**. |

When **Edit** is clicked the controls unlock; **Save** persists only the values
that changed (a new view sends every value), and **Cancel** restores the stored
values without calling the server. An invalid **Max results** value blocks
**Save** and shows the validation message inline. On the wire, omitted booleans
leave the stored flags unchanged, so partial updates (for example a label-only
`PUT`) preserve all five fields. Copy view carries the source's parent category,
max results, case sensitivity, user-customizable flag, and engine type to the
copy.

## Parent category (Content Explorer placement)

**Parent category** on the General tab (and create step 2) chooses which group
of the Content Explorer **Views** tree lists this view:

| Value | Content Explorer group |
|-------|------------------------|
| `1` | **My Content** (default) |
| `2` | **Community Content** |
| `3` | **All Content** |
| `4` | **Other Content** |

The select is lock-gated like the other General fields on an existing view and
is editable in the New view wizard. **Save** persists the chosen value and the
detail re-reads it; **Cancel** discards the unsaved choice. Copy view carries
the source's parent category to the copy. The REST body accepts the same
number: omitted / `0` leaves the stored or default category unchanged, valid
values are `1`–`4`, and any other value is **400**.

## Product path — field criteria

1. Open a **user/standard** view from the catalog (not Inbox or another
   packaged custom-URL view, and not a user custom URL view).
2. In **Field criteria**, choose a field from the picker, optional operator
   and value, then **Add field**. Use **Move up** / **Move down** to reorder
   and **Remove** to drop a row.
3. Click **Save fields**. The PUT body includes `fields` in picker order.
   The chrome locates the just-created view by GUID (`0-18-{id}`) and, if
   that lookup is **404**, retries by name. `GET /services/views/{name}` then
   lists those criteria in the same order. An unknown field is **400**. A
   non-Admin session is **403**.
4. Inbox-family / packaged `sys_cxViews` views show the criteria table
   **read-only** (no add/remove/reorder/save). User custom URL views hide the
   field editor and show a note to edit the URL instead. This chrome does
   **not** mutate Inbox packaged views.

Existing **execute** of standard views and Inbox-family custom URL views
(Explorer Views tree) is unchanged.

## Product path — execute a custom URL view

1. Sign in as **Admin**.
2. Open **Developer → Views** and open a **user custom URL** view (not a
   packaged Inbox-family catalog key, unless you only need to inspect it).
3. Confirm the **URL** is a classic relative application path (for example
   `../myApp/page.xml`). Absolute, scheme, backslash, and multi-segment
   `../` traversal URLs are rejected.
4. Click **Execute**. The chrome POSTs
   `/services/views/{idOrName}/execute` and shows result rows (title, type,
   path) or **No rows returned**.
5. If the application resource is missing, the editor shows that the custom
   view resource is not available (**503**). An unsafe URL is **400**. A
   non-Admin session is **403**. A missing view is **404**.

Inbox-family packaged views remain executable from Explorer without Admin.
User custom URL execute from this chrome requires Admin.

### Journey C trial — standard view from the Explorer Views tree

Standard views have no Execute control on the Developer detail (that button
ships for custom URL views only): they run from the Content Explorer Views
tree. The CX-search journey trial creates a standard view, expands
**My Content** in the Explorer Views tree, opens the created leaf, and
confirms the post-execute region settles to rows, empty, or a named error.
The created view must appear as a leaf under its parent category (choose the
group on create step 2 **Parent category**, default **My Content**), otherwise
the trial fails. See also the [Journey C trial](#journey-c-trial-shared-searchview-pair)
note on [Developer Searches](id:admin-developer-searches); automated H2
surface coverage lives in
`modules/perc-qa-automation/frontend/tests/developer-create-wizard-journeys-bcd.spec.js`.

## Limits

- Name changes only through **Rename view** (`POST
  /services/views/{idOrName}/rename`); PUT never renames. Inbox-family and
  packaged `sys_cxViews` views show rename as unavailable (**403** if forced).
- Field criteria on user/standard views use the CX system-field catalog
  (same picker as display-format columns). Unknown field names are rejected.
- Searches are a separate Developer catalog (UI-06); search field-selection
  is not this chrome.
- User custom URL views collect and persist `url` (+ `customView`) from this
  chrome; field criteria are not used on those rows. **Execute** runs the
  stored URL through the path-safe classic application resource.
- **Parent category** accepts only 1–4 (`My Content`, `Community Content`,
  `All Content`, `Other Content`); an explicit out-of-range value is **400**
  and omitted / `0` on PUT keeps the stored category.
- **Max results** accepts `-1` (unlimited) or a positive integer; an explicit
  out-of-range value is **400** and omitted / `0` on PUT keeps the stored value.
  On execute without `maxResults`, a stored `-1` runs uncapped, a positive max
  bounds the results, and an unset `0` max uses the 25-row product default.
- **Use external search** is disabled for custom URL views (they always run
  internally); `useExternalSearch=false` selects the internal engine unless the
  same `PUT` sends an explicit `searchEngineType`.
- Inbox-family and packaged `sys_cxViews` views cannot be updated, deleted, or
  field-edited here. Creating or saving a user view whose URL is a packaged
  Inbox-family page is **409** and the editor shows the protected hint.

## REST

The chrome calls:

| Action | Request |
|--------|---------|
| List | `GET /services/views` |
| Load | `GET /services/views/{idOrName}` |
| Create | `POST /services/views` (`name` required; unique, no spaces; CustomView requires `url`; optional `parentCategory` 1–4, default 1; `maximumResultSize` -1/positive; `caseSensitive`, `userCustomizable`, `useExternalSearch`) |
| Save | `PUT /services/views/{idOrName}` (label, description, type, display format, `parentCategory` 1–4 — omitted/0 keeps the stored category, `maximumResultSize` -1/positive — omitted/0 keeps the stored value, `caseSensitive`, `userCustomizable`, `useExternalSearch`, `url` for user custom URL views; optional `fields`; FTS/folder-scope options: `searchEngineType`, `searchMode`, `fullTextQuery`, `queryType`, `expansionLevel`, `bodyFilter`, `folderPath`, `includeSubFolders`) |
| Rename | `POST /services/views/{idOrName}/rename` (new `name` only; packaged/system is `403`; duplicate is `409`) |
| Copy | `POST /services/views/{idOrName}/copy` (Jackson root `ViewCopy` with the new `name`; `200` with copied view, `400` invalid name, `403` non-Admin, `404` missing source, `409` duplicate or protected Inbox-family view) |
| Delete | `DELETE /services/views/{idOrName}` (`204` on success) |
| Execute | `POST /services/views/{idOrName}/execute` (**Admin** for user custom URL views; Inbox-family stays operator-executable) |

Omitted `fields` on PUT leave existing criteria unchanged. An empty `fields`
array clears them. Writes lock the view for the request and release it on
save. Admin REST also persists user custom URL views; see
[REST API — Views](id:developer-rest).

### Load failure and retry

The catalog rows render only after `GET /services/views` succeeds.
When that load fails, the panel names the failure (**Could not load
views**, plus the status or transport reason) instead of showing an empty
catalog, and offers **Retry**, which reloads the list. There is no REST
gap behind this screen: both the thin list and the row detail are public
REST (see the table above).

Integrator notes: [REST API — Views](id:developer-rest).
