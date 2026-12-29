---
id: admin-developer-display-formats
title: Developer Display Formats
description: Create, copy, rename, delete, edit columns, set default sort, set a label, set a description, and set allowed communities on Content Explorer display formats from Developer Display Formats chrome
version: "8.2"
order: 47
tags: [admin, developer, display-formats]
---

# Developer Display Formats

**Developer → Display Formats** lists Content Explorer display format definitions
(Workbench **Display Format** editor: unique internal name, label, description,
and column catalog). Admins can **create** a user display format, **delete** a
selected user format, **add**, **remove**, and **reorder columns**, edit each column's
**label**, **render type**, **width**, and **categorized** state, set the
**default sort column and direction**, **set a label**, **set or clear the description**, edit
**usage flags**, edit **custom key/value properties**, and set **allowed communities** on a **user** format from this chrome. The **name** is required, must be unique
(case-insensitive), and must not contain spaces, wildcards (`*` / `%`), or path
characters. Name changes only through the **Rename display format** section on the
General tab (`POST /services/displayformats/{idOrName}/rename`); PUT never renames.
Packaged/system formats show rename as unavailable instead of calling the server
(**403** if forced). Copy a system or user format to a new editable user format
with **Copy display format** (`POST /services/displayformats/{idOrName}/copy`).

**Packaged/system** formats (`Default`, `By_Author`, `CM1_Default`, and the
other installer catalog names) stay **read-only** for columns, default sort, and

## Editor tabs

Opening a display format opens a Workbench-style multi-tab editor with a sticky
header and sticky **Edit / Save / Cancel** toolbar with an interactive
lock-status icon (hover for lock user and time, click for a toast with lock
user, lock time, and last-save timestamp):

- **General** — internal name, label/description (with inline **Set label** / **Set description**), usage-flag checkboxes (**Folders**, **Views & searches**, **Related content**) with an invalid-folder-fields warning when applicable, custom key/value **Properties**, and display options.
- **Columns** — column list, ordering, per-column **Column label**, **Render type** (**Text**, **Number**, **Date**, **Image**), a read-only **Data type** indicator, **Width**, **Categorized** (**Flat** / **Categorized**, stored as numeric `groupingType` **0** / **1**), and default sort column/direction.
- **Communities** — allowed communities selection (All communities toggle plus dual-list **Available** / **Selected** slush-bucket picker).
- **Security** — Object ACL permissions.

For user formats, click **Edit** to unlock fields across tabs, **Save** to
persist changes and return to read-only, or **Cancel** to discard unsaved edits
and return to read-only. Packaged formats remain read-only.

## Filter the catalog

Type in **Filter catalog** to narrow the rows by name, label, or
description. Filtering is client-side: it never calls the server and never
changes catalog data. A query with no matches shows "No display formats
match the current filter"; clearing the box restores the full list.

## Product path — create, delete

1. Sign in as **Admin** (write calls require the Admin role).
2. Open **Developer → Display Formats**, or deep-link
   `spa.jsp?entry=developer&section=display-formats`.
3. Click **New display format**. Create is a two-step wizard (shared
   create-wizard chrome, #7530): step **1. Name and label** takes the **name**
   (required — **Continue** stays disabled until the name is valid: no
   spaces, no `*` / `%`, no `/` or `..`), plus optional label and
   description. Step **2. Columns and create** hosts the column list — the
   form starts with **Content Title** (`sys_title`), and at least one column
   must stay present. **Save** stays disabled until the name is valid and a
   column is present. **Cancel** (either step, or **Escape**) returns to the
   catalog and does not create the format.
4. Click **Save**. The POST body includes the name and the column list. A
   duplicate name is **409** and the editor shows that the display format
   already exists. An invalid name is **400**. A non-Admin session is **403**.
   Those errors do not add a catalog row and do not show the saved notice.
   After a successful create, the name field is read-only and the catalog
   lists the new format (including its columns) only then.
   `GET /services/displayformats/{name}` returns that user format (not **404**,
   and not a packaged format such as **By_Author**).
5. Optional: change the label and **Save** again. That save sends the label
   with the description already stored. It does not replace columns or
   communities.
6. Click **Delete** and confirm in the in-app dialog (not a browser prompt).
   REST `DELETE /services/displayformats/{name}` returns **204**; a following
   GET is **404** and the catalog no longer lists that format.
   Delete of a missing format is **404**. A format still used as a dependent,
   or locked by another user, is **409**. Packaged system formats that REST
   rejects stay locked; the chrome surfaces that conflict and does not steal
   locks.

## Product path — copy and rename

1. Open any display format (including a packaged/system format such as **Default**
   or **By_Author**) and click **Copy display format** in the detail toolbar.
2. In the **Copy display format** dialog, type a unique new name with no spaces,
   wildcards, or path characters. **Copy display format** stays disabled until the
   name is valid and differs from the source. **Cancel** (or **Escape**) posts
   nothing.
3. Confirm. The copy opens in the detail editor immediately. The copy carries the
   source label (or the new name when the source label equals its name), description,
   columns and per-column properties, default sort, allowed communities, usage
   flags, and custom key/value properties. The source is neither locked nor modified. Duplicate name is **409**
   (shown in the dialog), invalid name is **400**, missing source is **404**, and a
   non-Admin session is **403**.
4. On the **General** tab, **Rename display format** changes a **user** format's
   catalog name. Rename stays hidden while an edit lock is active, an inline label or
   description editor is open (or saving), or any draft change is unsaved so
   drafts cannot be discarded.
   Label, description, columns, default sort, allowed communities,
   and usage flags stay as they are. The catalog and title show the new name only
   after the server accepts the request (`200`); a duplicate name is **409**, an
   invalid name is **400**, a missing source is **404**, and packaged/system formats
   are **403** and show "Packaged/system display formats cannot be renamed." A
   case-only rename still persists.

## Product path — edit columns on a user format

1. Open a **user** format (not a packaged/system name). Detail shows the
   column table plus **Add column**, move **up** / **down**, **Remove**,
   **Default sort**, **Direction**, and **Save columns**.
2. Choose a field that is not already a column and click **Add column**.
   `sys_title` cannot be removed (the server always keeps it). The field
   picker is the shared UI-08 picker also used by **Developer → Searches**
   field criteria and **Developer → Views** field criteria: one component
   over the same CX system-field catalog (`sys_title`, `sys_statename`,
   and peers), showing `Label (source)` options.
3. Select **Default** on the column that should sort the list, and set
   **Direction** to **Ascending** or **Descending**. If no default is stored
   yet (new user format, or `sortedColumnNames` missing / not in the column
   list), the chrome treats the **first column ascending** as the default and
   sends that on **Save columns**.
   Under a held lock, edit each column's **Column label**, **Render type**
   (**Text**, **Number**, **Date**, or **Image**), **Width** (a positive
   pixel value, or blank for unset), and **Categorized** (**Flat** or
   **Categorized**). Those inputs are disabled while read-only or when another
   session holds the lock; packaged formats display the stored values as text.
   The **Data type** column is a read-only indicator derived from the server
   (`textType` / `numberType` / `dateType` / `imageType` flags): changing
   **Render type** updates it, and integrators can read the same flags from
   `GET /services/displayformats/{idOrName}`. **Categorized** is stored as the
   numeric `groupingType` (**0** = Flat, **1** = Categorized) alongside the
   `categorized` boolean; the editor keeps both fields in sync on save.
4. Click **Save columns**. After a successful save, a following
   `GET /services/displayformats/{name}` lists the columns in the saved
   order, returns `sortedColumnNames` for the default sort column, and
   `ascendingSort` / `descendingSort` for the format and that column.
   An invalid source, unknown sort column, or invalid render type is **400**.
   A non-Admin session is **403**. A save against a format changed by another
   session is **409** — reload the format and try again. The catalog reloads only
   after a successful save; a failed save keeps the previous columns on
   the page.
5. Open a packaged format such as **By_Author**. The column table is
   read-only (including default sort, column label, render type, width, and
   categorized state); add/remove/save controls and inputs are not shown.

## Product path — edit usage flags on a user format

1. Open a user format and click **Edit**. On the **General** tab, the
   **Usage flags** section offers **Folders** (`validForFolder`),
   **Views & searches** (`validForViewsAndSearches`), and **Related content**
   (`validForRelatedContent`). The checkboxes show the stored flags and are
   disabled until the edit lock is held.
2. Toggle the flags and click **Save**. The PUT body carries the three flags.
   A following `GET /services/displayformats/{name}` returns the saved values,
   and they are persisted on the format as explicit overrides so later column
   changes do not silently flip them. Other saves that do not touch usage
   flags (for example **Save label** or **Save description**) omit the flags
   and leave the stored values unchanged.
3. **Cancel** discards unsaved flag edits and returns the checkboxes to the
   stored values. Packaged formats stay read-only.

## Product path — custom properties and folder field warning

1. On the **General** tab of a user format, the **Properties** section lists the
   format's custom key/value properties (`properties`). Click **Edit** to unlock
   them: **Add property** adds a row, each row's name and value can be edited,
   and **Remove** deletes a row. Click **Save properties** (or the toolbar
   **Save**) to persist. A following
   `GET /services/displayformats/{name}` returns the saved rows in `properties`
   (`propertyName` plus `propertyValue`, or `propertyValues` for multi-valued
   rows). Removing every row and saving clears the custom properties.
2. Property names must be unique (case-insensitive) and non-blank, and every row
   needs a value; otherwise the editor shows that each property needs a unique
   name and a value and **Save properties** stays disabled. The server rejects
   the same shapes with **400**; a non-Admin session is **403**.
3. Managed settings are not edited here: communities (`sys_community`), default
   sort (`sortColumn` / `sortDirection`), and usage flags (`folders`,
   `ViewsAndSearches`, `RelatedContent`) keep their own sections. They are not
   shown as property rows, and sending them inside `properties` does not change
   them — the structured fields in the same request own them.
4. Saves that do not touch properties omit `properties` and leave the stored
   custom properties unchanged (for example **Save label**, **Save description**,
   **Save columns**, and **Save communities**). Omitting `properties` on PUT
   preserves them; sending `properties` (including an empty array) replaces the
   custom set. Copying a format carries its custom properties to the copy.
5. When a format is valid for folders (`validForFolder`) and the server reports
   fields that cannot be used in folder display formats, the **Usage flags**
   section shows a warning listing those field names from
   `invalidFolderFieldNames` (for example `sys_folderid`, `sys_siteid`). The
   warning is read-only guidance from the server value; it hides again when
   **Folders** is unchecked. Packaged formats show properties as read-only text.

Covered by
`modules/perc-qa-automation/frontend/tests/developer-display-format-properties.spec.js`
(`npm run test:surface -- --path tests/developer-display-format-properties.spec.js`).

## Product path — detail identity readback

1. Open an existing display format from the catalog. The detail header shows
   the stored identity read back through
   `GET /services/displayformats/{idOrName}`: the **title** (label), the
   **GUID**, the read-only **name** (catalog key — renaming is not offered),
   the stored **label** and **description**, and the **usage** flags
   (`validForFolder`, `validForViewsAndSearches`, `validForRelatedContent`,
   explicit overrides when saved, otherwise derived from columns).
2. Open a packaged format such as **By_Author**. The same identity block
   reads back (title, GUID, read-only name, label, description, usage) while
   the column table, default sort, and allowed communities stay read-only.
3. The identity block is read-only display: it never issues a write, so
   opening detail cannot change the stored format.

Covered by
`modules/perc-qa-automation/frontend/tests/developer-display-format-detail-readback.spec.js`
(`npm run test:surface -- --path tests/developer-display-format-detail-readback.spec.js`)
and the surface pass in
`modules/perc-qa-automation/frontend/tests/developer-surface-smoke.spec.js`
(`npm run test:surface -- --path tests/developer-surface-smoke.spec.js`).

## Product path — set a label

1. Open an existing display format. Detail shows the stored label and **Set
   display format label**. The label on the page is the stored value. Typing a
   new label does not change that text until save succeeds.
2. Click **Set display format label**. The input is focused on open. Enter the
    new label, or leave it blank. **Cancel** (or **Escape**) closes the editor
    and does not call the server. Saving the same
    label does not call the server. When the editor closes (Escape, Cancel,
    or a successful save), focus returns to the **Set display format label**
    button, and the save confirmation is announced via a live region.
3. Click **Save label**. The request is
   `PUT /services/displayformats/{name}` with the label only. The name stays
   the catalog key. The description, columns, and allowed communities are
   omitted, so those stored values stay. After a successful save, the detail
   and the catalog label show the new value.
4. A blank label does not clear the name. A display format cannot store an
   empty display name, so the catalog shows the name as the label. HTTP 400,
   403, and 409 leave the previous label on the page and do not show **Display
   format label saved**.

## Product path — set a description

1. Open an existing display format. Detail shows the stored description and
   **Set display format description**. The description on the page is the
   stored value. Typing a new description does not change that text until
   save succeeds.
2. Click **Set display format description**. Enter the new description, or
   leave it blank to clear the stored description. **Cancel** closes the
   editor and does not call the server. Saving the same description does not
   call the server. When the editor closes (Escape, Cancel, or a successful
   save), focus returns to the **Set display format description** button,
   and the save confirmation is announced via a live region.
3. Click **Save description**. The request is
   `PUT /services/displayformats/{name}` with the description only. The name
   stays the catalog key. Columns and allowed communities are omitted, so the
   stored lists stay. An empty description clears the stored description.
   After a successful save, the detail and the catalog description show the
   new value. HTTP 400, 403, and 409 leave the previous description on the
   page.

## Product path — allowed communities on a user format

1. Open a **user** format (not a packaged/system name). Detail shows **Allowed
   communities** with **All communities** and a checkbox for each community.
2. Clear **All communities** and select one or more communities. Click **Save
   communities**. A following `GET /services/displayformats/{name}` lists those
   communities in `allowedCommunities`. An unknown community is **400**. A
   non-Admin session is **403**.
3. Check **All communities** (or clear every community checkbox — that is the
   same persist state, not a third “none” visibility) and **Save communities**.
   GET then returns an empty `allowedCommunities` array, meaning every
   community (Workbench `sys_community=-1`).
4. Open a packaged format such as **By_Author**. Allowed communities are
   read-only; the editor and save control are not shown.

Existing **list** and **detail** GET (column catalog and Object ACL) are
unchanged. See [Users, roles & security](id:admin-users-roles).

## Limits

- Name is the catalog key; change it only through **Rename display format** (`POST /services/displayformats/{idOrName}/rename`). Packaged/system formats cannot be renamed.
- **Save label** writes the label only. A blank label does not clear the name; the catalog shows the name. Omitting the description, columns, or allowed communities on that update does not remove them.
- **Save description** writes the description only. A blank description clears it. Omitting columns or allowed communities on that update does not remove them.
- Packaged/system formats cannot be column-edited, sort-edited, or community-edited from this catalog.
- Empty allowed-communities and all-communities are the same persist state.
  There is no “visible to no communities” value.
- Usage flags (`validForFolder`, `validForViewsAndSearches`,
  `validForRelatedContent`) can be saved explicitly on PUT. When a format has
  no stored override, GET derives the flags from columns the same way
  Workbench computes them; once saved, the explicit values persist until
  changed again.
- Custom properties (`properties`) are replaced only when a PUT/POST body
  carries `properties`. Omitting it preserves the stored set; an empty array
  clears custom properties but never the managed community, sort, or usage
  properties. Managed rows sent inside `properties` are ignored on write.
- `invalidFolderFieldNames` is read-only server output (a comma-separated list
  such as `sys_folderid, sys_siteid`); the editor surfaces it as a warning when
  the format is valid for folders and ignores it on write.

## REST

The chrome calls:

| Action | Request |
|--------|---------|
| List | `GET /services/displayformats` |
| Load | `GET /services/displayformats/{idOrName}` |
| Create | `POST /services/displayformats` (`name` required; unique, no spaces) |
| Save | `PUT /services/displayformats/{idOrName}` (label, description already on the form, and any changed usage flags) |
| Save label | `PUT /services/displayformats/{idOrName}` (`label` only; omit `description`, `columns`, `allowedCommunities`, and usage flags; a blank label does not clear the name) |
| Save description | `PUT /services/displayformats/{idOrName}` (`description` only; omit `columns`, `allowedCommunities`, and usage flags; blank description clears) |
| Save columns | `PUT /services/displayformats/{idOrName}` (`columns` replaces the list including `displayName`, `renderType`, `width`, `categorized`, and numeric `groupingType` (**0** = Flat, **1** = Categorized; `categorized` is authoritative on save and `groupingType` mirrors it on read — the editor sends both in sync; the `*Type` data-type flags are derived from `renderType`); `sortedColumnNames` persists default sort — with `columns` uses that column's `ascendingSort`; without `columns` matches the stored list) |
| Save usage flags | `PUT /services/displayformats/{idOrName}` (`validForFolder`, `validForViewsAndSearches`, `validForRelatedContent`; omit a flag to leave its stored state unchanged) |
| Save communities | `PUT /services/displayformats/{idOrName}` (`allowedCommunities` array; empty array is all communities) |
| Save properties | `PUT /services/displayformats/{idOrName}` (`properties` array of `{propertyName, propertyValue}` or `{propertyName, propertyValues}`; present replaces the custom set, empty array clears custom properties, omitted preserves them; managed rows `sys_community` / `sortColumn` / `sortDirection` / `folders` / `ViewsAndSearches` / `RelatedContent` are ignored here and owned by their structured fields; duplicate or blank names and blank values are **400**) |
| Copy | `POST /services/displayformats/{idOrName}/copy` (Jackson root `DisplayFormatCopy` with the new `name`; `200` with created copy, `400` invalid name, `403` non-Admin, `404` missing source, `409` duplicate) |
| Rename | `POST /services/displayformats/{idOrName}/rename` (Jackson root `DisplayFormatRename` with the new `name`; `200` with renamed format, `400` invalid name, `403` non-Admin or packaged/system format, `404` missing source, `409` duplicate or design lock) |
| Delete | `DELETE /services/displayformats/{idOrName}` (`204` on success) |

Writes lock the format for the request and release it on save.

Integrator notes: [REST API — Display formats](id:developer-rest).
