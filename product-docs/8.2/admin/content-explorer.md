---
id: admin-content-explorer
title: Content Explorer
description: Product Content Explorer shell — browse, Views catalog, Inbox, search, display formats, and server actions
version: "8.2"
order: 42
tags: [admin, content explorer, ui, search, inbox]
---

# Content Explorer

The **Content Explorer** is the product web shell for browsing Sites, folders, pages,
and assets without launching Desktop Content Explorer (DCE). Open it from the SPA at
`/cm/app/spa.jsp?entry=explorer` (or the **Explorer** entry in the product navigation).

Opening an item lands in the dedicated editors: the
[Content Editor](id:admin-content-editor) for field editing, checkout,
save, and revisions, and [Active Assembly](id:admin-active-assembly) for
in-canvas slot arrangement and inline edits on the assembled page.

## What you see

| Chrome | Purpose |
|--------|---------|
| **Menu bar** (Content / View / Help) | Product commands: search, create site, clipboard, **Copy selected to folder**, **Move selected to folder**, **Recycle selected**, site/subfolder copy, **Rename Site**, view tools. **Rename Site** is enabled when the selection is under a site (`/Sites/<name>`). It asks for a new name and posts `POST /services/sites/{name}/rename` (`RenameSiteRequest` with `name`). After HTTP 200 the tree reloads on the new site name. Blank or illegal names are HTTP **400**; non-admin callers receive **403**; a name already used by a site or site folder is **409**. Cancel closes the panel and does not change the name. Rename Site is not folder **Rename**, not Site Copy, and does not copy content. |
| **Display format** | Column layout for the folder list (`validForFolder` formats). Always shown next to the menu bar; a short error stays next to the selector if the catalog cannot be loaded |
| **View tools** | Always-visible **Search**, **Folder Security**, **Item properties**, and **Refresh** buttons under the reduced actions / Server actions rows (the same commands remain under **View**; Folder Security is one toolbar control, not a pair of identical buttons). **Item properties** opens a side panel for a selected **page, file, or asset** to edit **Name** (`sys_title`) and **Display title** (`displaytitle`) and to view full metadata in a read-only **Details** group: content type, workflow and state, checkout user, author and last modifier, created / modified / published / scheduled publish / scheduled unpublish dates, file size (assets), and summary. `GET /rest/folders/item-properties/{path}` serves the metadata; missing optional fields render as placeholders, never errors. Save posts public REST `POST /rest/folders/item-properties` (`ItemPropertiesRequest` with `itemPath`, `name`, optional `displayTitle`). Changing only the display title posts the item's current name, so the name stays as it was. Editing **Name** and saving still updates `sys_title`. **Cancel** restores both fields and does not post. After a successful save the panel reloads, and the saved display title is shown only from that reload. HTTP **400**, **403**, and **409** leave the previous display title in place and are not success. Blank name is HTTP **400**; missing item is **404**; non-admin API callers receive **403**; folder selected, name-in-use, or locked is **409**. View-only users see the fields read-only. A title-only save keeps the item name. The saved display title appears only after save succeeds and the item is read back. **Clear display title** empties the Display title field and does not post. **Save** of that empty title posts `displayTitle` as an empty string with the item's current name, so the name stays. The saved display title is empty only after that save succeeds and the item is read back. **Cancel** restores the previous title and does not post. HTTP **400**, **403**, and **409** leave the previous display title in place. A non-empty display title still saves. Folders are not offered **Clear display title** (item properties asks you to select a page, file, or asset). Changing the name moves the item to that name in the folder; the panel then reads the renamed path, and the folder list shows the new name. Folder ACL remains **Folder Security**. |
| **Reduced actions** | Always-available open / preview / **Create Folder** / **Rename** / **Move** / **Copy** / **Delete** / **Restore**. **Create Folder** uses the selected Sites or Assets (or other writable) folder as the parent. The name must be a single folder segment (no `/` or `\`). A name that contains a NUL character does not create: that request is not sent, and the tree does not gain that folder. A name without a NUL still creates under the selected parent. Cancel or an empty prompt does not create. HTTP **400**, **403**, and **409** are errors, not success. On the product Explorer URL (`spa.jsp?entry=explorer`, without `?rxFolderMutations=1`) it posts public REST `POST /rest/folders/create` (`CreateFolderRequest` with `parentPath` + `name`). After HTTP 200 the detail list and the tree children of that parent refresh so the new name appears without a manual **Refresh**. Missing parent is HTTP **404**; non-admin API callers receive **403**; name-in-use or parent-not-a-folder is **409** — Explorer surfaces those as errors and does not treat them as a successful create. Create Folder is not rename, clipboard paste, or the site wizard. **Inline new folder in the tree:** the folder-tree toolbar also offers **New folder**, which opens an editable row directly under the selected folder (or the tree root with no selection) instead of a dialog. Type the name and press **Enter** to create (`POST /rest/folders/create` with the selected folder as `parentPath`); after HTTP 200 the new folder appears in the tree and the detail list without a manual **Refresh**. **Escape** closes the row and leaves the tree unchanged. A blank name is refused before anything is sent. A name already in use stays in the row as a named **409** error and does not refresh the tree. **Create Page** (same toolbar, writable folder selected) asks for a page name and a page content type, then posts `POST /services/itemmanagement/item/create` (`ItemCreateRequest` with `folderPath`, `name`, `contentType`, and the type’s first allowed template when the type is a page). After HTTP 200 the new page appears in the open folder list. Cancel closes the dialog and does not create. A blank name, a name that contains `/` or `\`, a missing content type, no page type in the catalog, no template on a page type, or HTTP **400** / **403** / **404** / **409** stays in the dialog as an error and is not success. Create Page is not Create Folder and not New Site. **Create Asset** (same toolbar, writable folder selected) asks for an asset name and an asset type from the asset-type catalog (not a page type), then posts the same `POST /services/itemmanagement/item/create` (`ItemCreateRequest` with `folderPath`, `name`, and the asset `contentType`; no page template). After HTTP 200 the new asset appears in the open folder list. Cancel closes the dialog and does not create. A blank name, a name that contains `/` or `\`, a missing asset type, no asset type in the catalog, or HTTP **400** / **403** / **404** / **409** stays in the dialog as an error and is not success. Create Asset is not Create Page, not bulk upload, and not the Home asset wizard. **Rename** on a selected **folder** (not a site root) opens a dialog. **Rename** confirms; **Cancel** closes it and does not call the server. A blank name, a name with `/` or `\`, or a name that matches another folder already listed in the open folder stays in the dialog and is not success. A name that contains a NUL character stays in the dialog, does not post the rename, and leaves the previous folder name in the tree. Submitting the current name closes the dialog and does not rename. Confirm posts pathmanagement `POST …/path/renameFolder` (`RenameFolderItem`) unless `rxFolderMutations=1`, which uses the RX folder PUT. The tree and detail list show the new name only after HTTP 200. HTTP **400**, **403**, and **409** stay in the dialog and do not change the tree. A site root does not use this dialog — use **Rename Site**. A selected **page, file, or asset** still prompts for a new name and posts public REST `POST /rest/folders/rename/item` (`RenameFolderItemRequest` with `itemPath` + `newName`). A name that contains a NUL character does not rename: that request is not sent, and the list keeps the previous name. A name without a NUL still renames. Cancel, an empty prompt, or the same name does not rename. After HTTP 200 the new item name appears in the detail list without a manual **Refresh**. HTTP **400**, **403**, and **409** are errors, not success. Missing item is HTTP **404**; non-admin API callers receive **403**; name-in-use, locked, or folder-selected-on-item-endpoint is **409** — Explorer surfaces those as errors and does not treat them as a successful rename. Folder **Rename** still uses the folder dialog, not this prompt. **Move** opens a destination folder picker (path field). A destination path that contains a NUL character stays in the dialog and does not post. A blank or whitespace-only destination stays in the dialog and does not post. A non-blank path without a NUL still moves. Cancel does not move. HTTP **400**, **403**, and **409** are errors, not success. A selected **folder** posts public REST `POST /rest/folders/move/folder`; a selected **page, file, or asset** posts `POST /rest/folders/move/item`. Both use a `MoveFolderItem` body (`itemPath` + `targetFolderPath`) and do **not** require `?rxFolderMutations=1`. Finder paths such as `/Assets/…` are accepted (the server maps them to repository `//Folders/$System$/Assets/…`). After HTTP 200 Explorer opens the destination so the item leaves the source list/tree and appears under the destination without a manual **Refresh**. Missing source or destination is HTTP **404**; non-admin API callers receive **403**; destination conflict is **409** — Explorer surfaces those as errors and does not treat them as a successful move. Move is not a clipboard paste.  **Copy** opens a destination folder picker (path field). A destination path that contains a NUL character stays in the dialog and does not post. A blank or whitespace-only destination stays in the dialog and does not post. A non-blank path without a NUL still copies. Cancel does not copy. HTTP **400**, **403**, and **409** are errors, not success. A selected **folder** posts public REST `POST /rest/folders/copy/folder`; a selected **page, file, or asset** posts `POST /rest/folders/copy/item`. Both use a `CopyFolderItemRequest` body (`itemPath` + `targetFolderPath`) and do **not** require `?rxFolderMutations=1`. After a successful copy, Explorer opens the destination so the copy appears in the destination list without a manual **Refresh**. Folder copies also appear under the destination in the tree. Copy is not the Content → Subfolder Copy wizard. **Delete** is enabled for a selected **folder** or a writable **page, file, or asset** (view-only users cannot delete). Confirm, then Explorer **recycles** the selection: folders use pathmanagement `POST …/path/deleteFolder` (`DeleteFolderCriteria`, `shouldPurge=false`); pages/files/assets use public REST `DELETE /rest/folders/item/{path}` (403/404/409 mapped). After HTTP 200 the name leaves the detail list (and the tree for folders) without a manual **Refresh**. Delete does not require `?rxFolderMutations=1` and does not call `/path/delete/{path}` (that resource does not exist). **Restore** is enabled when the selection is under **Recycling**. Single-item **Restore** names the recycled row and offers a destination folder field defaulting to the item's original folder: keep it to return the item there, or type another live folder path (for example `/Assets/archive`) to restore to that folder instead. When the original folder can no longer be derived, the dialog says so and requires an alternate folder. A blank or NUL destination stays in the dialog and does not post. Confirm posts public REST `PUT /rest/folders/recycle/restore/{guid}` — with `?targetFolderPath=<folder-path>` when the destination differs from the original parent — and returns the item to the chosen folder. Missing recycled GUID or missing destination folder is HTTP **404**; non-admin API callers receive **403**; destination name-in-use is **409** — a rejected restore leaves the item in the recycle bin, and Explorer surfaces those as errors and does not treat them as a successful restore. **Empty recycle bin** is enabled while the open folder (or selection) is under **Recycling**. It asks for an explicit confirm, then posts public REST `POST /rest/folders/recycle/empty` and reloads the bin so a successful empty shows no children. A missing Recycling root is HTTP **404**; non-admin callers receive **403**; items that cannot be purged are **409**. Explorer shows those as errors and does not treat them as a successful empty. **Purge** appears only for a writable selection under **Recycling** (it is not shown on Sites or Assets). Confirm, then Explorer permanently deletes that one item with `DELETE /rest/folders/recycle/{guid}` and refreshes the list so the name stays gone after reload. Missing GUID is HTTP **404**; non-admin callers receive **403**; in-use or locked is **409**. Purge is not Restore and is not Empty recycle bin. |
| **Server actions** (labeled toolbar) | Configuration-driven actions from the CMS action catalog (`rest/actions`) for the current selection. Explorer **executes** these in the SPA (REST + React). It does **not** open legacy Data Flow `.html` pages (those URLs 404 from `/cm/app/explorer`). Always shown as a labeled chrome region under the reduced actions row — even when the catalog is empty or temporarily fails to load |
| **Tree + detail list** | Folder navigation and list of children; folder/item type icons plus optional display-format columns. Column headers sort the whole folder server-side (page 1) where the column has a server key; the filter bar narrows the open folder by name, type, and category with a Clear control |
| **Views catalog** | System **Views** category under the left tree (My / Community / All / Other Content) |
| **Views → My Content → Inbox** | Assignment list (not a top-level Explorer root — see below) |
| **Context menu** | Right-click an item or folder row for the same catalog filtered for the popup surface. A failed catalog load shows an error with **Retry** — never the empty-catalog text — and Retry reloads the same row; when the retry also fails the error stays and focus returns to **Retry** (with a visible focus ring) so keyboard operators can retry again without leaving the popup; see [Server actions](#server-actions-how-they-run) |
| **Status bar** | Always-visible footer under the list: selection count, folder item count, last-operation feedback, and the signed-in user (see **Status bar and DCE chrome-model parity**) |

**Approve for incremental** is always on the server-actions toolbar. It asks
**Approve this page or asset onto the incremental publish queue?** Confirm posts
`POST /services/sitemanage/publish/incremental/explorer/{contentId}/approve`.
The server runs the Approve workflow transition, then records the item on the
incremental queue for each site the item belongs to. The list shows **Approved**
on that row only after HTTP 204. Cancel does not call the server. An empty
selection or a folder is named in the toolbar error and does not call approve.
A selection that is not a page or asset is named the same way. HTTP **400**
(invalid id, item not on a site, or the transition was rejected), **403**
(publish not allowed), and **409** (shared assets blocked approval) stay as
errors and do not mark the row approved. Checking two or more rows runs one
confirm (**Approve {count} selected items ...?**) that approves each checked
page or asset, names skipped folders up front (**Folders are not approved:
{names}**), and reports per-row failures (**Not every selected item was
approved. {name} (HTTP {status})**); cancel approves nothing and partial
HTTP failures never claim whole-selection success (#7701). This is not unapprove, not remove from
the queue, and not PublishingShell incremental publish.

**Unapprove on incremental** is always on the same toolbar. It asks **Unapprove
this page or asset on the incremental publish queue?** Confirm posts
`POST /services/sitemanage/publish/incremental/explorer/{contentId}/unapprove`.
The server rejects the workflow transition only when the item is already on the
live incremental queue for a site it belongs to. The item stays on the queue.
The **Approved** mark is removed only after HTTP 204. Cancel does not call the
server. An empty selection or a folder is named in the toolbar error and does
not call unapprove. HTTP **400** (invalid id, not on a site, not on the queue,
or the reject transition was rejected), **403** (publish not allowed), and
**409** (item state blocked the transition) stay as errors and do not clear
**Approved**. Checking two or more rows runs one confirm (**Unapprove {count}
selected items ...?**) that unapproves each checked page or asset, names
skipped folders up front (**Folders are not unapproved: {names}**), and reports
per-row failures (**Not every selected item was unapproved. {name} (HTTP
{status})**); cancel unapproves nothing and partial HTTP failures never claim
whole-selection success (#7701). This is not approve, and it does not remove the item from the
queue.

**Remove from incremental queue** is always on the same toolbar. It asks
**Remove this page or asset from the incremental publish queue?** Confirm posts
`POST /services/sitemanage/publish/incremental/explorer/{contentId}/remove`.
The server deletes that content id from the live and staging incremental queues
for each site the item belongs to, and only when the id is already queued.
Success is shown only after HTTP 204, and any **Approved** mark on that row is
cleared. Cancel does not call the server. An empty selection, a folder, or more
than one selected item is named in the toolbar error and does not call remove.
HTTP **400** (invalid id, not on a site, or not queued), **403** (publish not
allowed), and **409** (the queue could not be updated) stay as errors and do
not claim the item was removed. This is not approve, not unapprove, and not
PublishingShell clear-queue.

## Left-hand roots (Sites, Folders, Assets, Design, Recycling)

The Explorer **tree** lists the standard top-level containers returned by the CMS path
service (roles may hide Design/Recycling for some users):

| Root | Maps to | Purpose |
|------|---------|---------|
| **Sites** | `//Sites` | Traditional site folders and pages. Use the tree disclosure control (not only the row label) to expand **Sites**, then select a sample site. Selecting a site opens its **Pages** listing so pages such as **Corporate Investments Home** are previewable (FastForward sample sites inject a Pages chrome folder when the site has no physical Pages folder). Expand the site node to browse other FastForward folders such as **AboutEnterpriseInvestments**, **Files**, and **Images**. Sample-site **folder names** can differ from the site name (for example folder `CorporateInvestments` vs site `Corporate_Investments`); Explorer still opens the folder. A path that is not a site or folder (for example a typed `/Sites/Demo/Home` on a cell that only has the FastForward sample site) is treated as **not found** — it does not fail the Explorer with a server error |
| **Folders** | `//Folders` | Classic Rhythmyx folder tree (including `$System$` and other repository folders) |
| **Assets** | `//Folders/$System$/Assets` | Shared asset library (CM1 convenience root) |
| **Design** | Design file-system area | Templates, themes, web resources (Admin/Designer) |
| **Recycling** | `//Folders/$System$/Recycling` | Recycled items (Admin/Designer) |

**Folders** is the same classic **//Folders** container available in Desktop Content
Explorer. Use it when you need the full repository folder hierarchy rather than only the
Assets or Sites shortcuts. Expanding **Folders** loads children from the server; folder
visibility still respects folder ACLs.

The detail list always shows a **type icon** in its own column (before Name / display-format
columns). Repository folders — including **`$System$`** and user-created folders — use a
folder icon (open when that row is the current selection). Click the folder icon, or
double-click the row, to browse into the folder. Multi-select **checkboxes** remain in a
separate column when you are selecting several items; they do not replace the folder icon.

**Shared vs. local assets and visual editing.** Assets under **Assets**
(`//Folders/$System$/Assets`) are shared assets. Drag an asset row onto an
unlocked page region in [Active Assembly](id:admin-active-assembly) **Layout**
mode to place it as a widget (the keyboard equivalent is **Browse shared
assets** in the region row). In Layout mode each widget asset carries a
Shared/Local badge with **Promote** (copy a local asset into `Assets/`),
**Detach to local** (copy a shared asset for this page only), and **Usage**
(list referencing pages and templates). The **Design** root holds page
templates and themes; edit CM1 page template regions, widgets, theme/CSS, and
responsive preview in the **Page templates** tab of
[Design templates](id:admin-design-templates). The form-based single-item
editor is [Content Editor](id:admin-content-editor).

Below the folder roots, Explorer lists a **Views** system category. Expand **Views**
to see the same four groups as Desktop Content Explorer:

| Group | What it contains |
|-------|------------------|
| **My Content** | Views in parent category 1 (including system views such as Inbox) |
| **Community Content** | Views in parent category 2 |
| **All Content** | Views in parent category 3. Each **logical** view appears once (same internal name or GUID is not listed repeatedly). Distinct views that share the display label **All** show the internal name in parentheses so you can tell them apart. |
| **Other Content** | Views in parent category 4 (and any view without a known category) |

Selecting a **group** only expands or collapses its children. Selecting a **standard**
view (field-criteria) or a **packaged CX view** (Inbox, Outbox, Recent, Session,
Checked Out By Me, Duplicate Folder Paths) runs it
(`POST /services/views/{idOrName}/execute`) and replaces the folder list with the
result rows, or an empty state when the view returns no items. Each row has
**Open** (editor) and **Reveal in folder** (select the item’s parent folder in the
tree), matching the Search panel result actions. A view the catalog no longer
has returns **HTTP 404** in the results panel. A user-created custom URL view
(not one of the packaged names above) runs only for an Admin session; other
roles see **HTTP 403** in that same panel, with Retry.

**Inbox** is always listed under **Views → My Content** (the Desktop Content Explorer
path `//Views//MyContent/Inbox`, not a separate Explorer root). Selecting **Inbox**
runs it with the same view execute service as standard views
(`POST /services/views/{idOrName}/execute`, body wrapped as `ViewExecuteRequest`)
and shows assignment rows, or an empty state when you have no Inbox items. A
Retry button appears only for a real execute failure — not for a request-envelope
mismatch.

**Outbox**, **Recent**, and the other packaged CX views use the same execute path
as Inbox. Selecting one of those leaves (or any other non-Inbox custom URL view
the catalog lists) on `spa.jsp?entry=explorer` replaces the folder list with
result rows, an empty state, or the results error that includes the HTTP status.
Explorer does not keep the folder list and show a message that custom URL views
cannot be run. Do not use Developer → Views as a substitute for this Explorer
tree — Developer is the design catalog, not the operator navigation path.

If the left tree fails to load, Explorer shows an **error** in the tree panel (not a
blank list). Typical causes are a path-service HTTP error or a session timeout.
Refresh after login, then confirm
`/Rhythmyx/services/pathmanagement/path/folder/` returns JSON
`{"PathItem":[…]}` with Sites / Folders / Assets (and Design / Recycling when
your role allows them). A `500` whose message mentions
`IllegalAnnotationExceptions` is a server serialization defect on `PathItem`
(fixed in 8.2 for the `relatedObject` field) — collect that response body for
support.

## URL deep links and browser history

Explorer keeps its browsing state in the address bar, so refreshing the page,
sharing the URL, or using the browser **Back** and **Forward** buttons restores
where you were without a full page reload. The same parameters work on the
entry link (`spa.jsp?entry=explorer&…`) and on the client route
(`/cm/app/explorer?…`):

| Parameter | Meaning | Example |
|-----------|---------|---------|
| `path` | Open folder. The product root (`/`) is omitted from the URL. | `path=%2FSites%2FDemo` |
| `view` | Running **Views** catalog entry (view name, including custom URL views). Selecting a folder clears the view. | `view=Inbox` |
| `search` | Free-text query in the **Search** side panel (trimmed, up to 512 characters). A `search` value also opens the Search panel. | `search=welcome` |
| `panel` | Open side panels, comma-separated. Allowlisted values: `search`, `clipboard`, `favorites`, `recent`, `security`, `properties`, `translations`, `relationships`, `dependencies`, `revisions`, `lifecycle`. | `panel=recent,search` |

Behavior:

- **Folder navigation, view selection, and opening or closing a side panel**
  each add one browser history entry, so **Back** returns to the previous
  folder, view, or panel state and **Forward** re-applies it.
- **Typing in the Search box** updates `search` with a replace (debounced)
  instead of adding history entries — pressing **Back** while you type does not
  step through every keystroke. Closing the Search panel clears `search`.
- **Reloading or opening a shared link** restores the folder, runs the view
  once the Views catalog loads, re-runs a saved search query, and re-opens the
  listed panels.
- **Invalid or inaccessible targets fall back safely.** A `path` outside the
  deep-link charset (it must start with `/` and use letters, digits, `.`, `_`,
  `-`), a path with a `..` segment, an unknown `panel` id, or an unsafe `view`
  key is dropped instead of echoed. A view key that is not in the catalog is
  removed from the URL and Explorer stays on folder browse. A view or folder
  that exists but is not accessible (HTTP 403 / 404) shows the normal Explorer
  results or list error and does not crash the shell. Folders whose names
  contain characters outside the deep-link charset are not deep-linkable and
  load from `/` on refresh.
- **Session expiry return** preserves the Explorer parameters, so signing back
  in lands on the same folder, view, search, and panels.

## Folder mutations dual-run (diagnostic)

By default, Explorer **create / rename / move / delete** folder actions use the same
pathmanagement REST surface as browse. **Operators use this flag-off product URL**
(`spa.jsp?entry=explorer` without `?rxFolderMutations=1`). The dual-run switch is a
**diagnostic leftover** for QA and integrators validating the Rhythmyx content-explorer
folders REST façade. **Do not enable `perc.explorer.rxFolderMutations` in production.**

When QA appends `?rxFolderMutations=1`, Create Folder / Rename / Delete under **Folders**
and **Sites** go through `/Rhythmyx/rest/content-explorer/folders` (HTTP 200) while
list/pagination stay on pathmanagement. The product default stays **off**.

| Setting | Detail |
|---------|--------|
| Name | `perc.explorer.rxFolderMutations` |
| Default | **off** — leave it off for operators |
| Diagnostic enable (QA only) | Append `?rxFolderMutations=1` to the Explorer URL, or set storage key `perc.explorer.rxFolderMutations` to `true` |
| Scope when on | `/Folders` and `/Sites` (and repository `//…` forms) only. The Assets library is **not** in scope even when its repository path is `/Folders/$System$/Assets` or `//Folders/$System$/Assets`. |
| Unchanged | Browse/list, folder ACL (security panel), `/Assets` (including `/Folders/$System$/Assets` and `//Folders/$System$/Assets`), `/Design`, `/Recycling` (including `/Folders/$System$/Recycling`) |
| Copy folder | Public REST `POST /rest/folders/copy/folder` with a `CopyFolderItemRequest` root (`itemPath` + `targetFolderPath`). Not pathmanagement `moveItem` (that DTO is move-only). Copy does not require the dual-run flag. |
| Copy item (page/file/asset) | Public REST `POST /rest/folders/copy/item` with the same `CopyFolderItemRequest` root. Not `copy/folder` (that endpoint 500s for non-folders). The copy is a NewCopy of the item in the destination folder and starts in that item's workflow **initial state**. Missing source or destination is HTTP **404**; callers without API permission receive **403**. Explorer shows those errors and does not treat them as a successful copy. |
| Clone item (page/file/asset) with rename | Explorer **Clone** posts public REST `POST /rest/folders/copy/item` (`CopyFolderItemRequest` with `itemPath` + `targetFolderPath`) and then renames the copy in the destination with public REST `POST /rest/folders/rename/item` (`RenameFolderItemRequest` with `itemPath` + `newName`). The two calls are one Explorer action: a name already used in the destination blocks before any server call; HTTP **404** (missing source or destination), **403** (no API permission), and **409** (destination conflict or a rename race) name the item and stay in the dialog — they are not success. Unlike **Copy**, the destination list refresh shows the new name, and Explorer does not navigate away from the open folder. |
| Move folder | Public REST `POST /rest/folders/move/folder` with a `MoveFolderItem` root (`itemPath` + `targetFolderPath`). Pathmanagement `POST …/path/moveItem` is no longer the Explorer default (slice 8 / #4601). Finder `/Assets` and `/Sites` paths are mapped to repository `//` form so the move does not fail with "Path must start with '//'". |
| Move item (page/file/asset) | Public REST `POST /rest/folders/move/item` with the same `MoveFolderItem` root. Not `move/folder` (that endpoint is for folders). A blank or whitespace-only destination is HTTP **400** and is not moved. Missing source or destination is HTTP **404**; non-admin API callers receive **403**; destination conflict (locked, name in use) is **409**. Explorer shows those errors and does not treat them as a successful move. The Explorer destination picker writes the move into the destination detail-list and tree without a manual **Refresh**. |

Documented for integrators on [Public REST](id:developer-rest). Production and operator
day-to-day Explorer stay on pathmanagement (flag **off**).

## Server actions (how they run)

The **Server actions** toolbar and the item **context menu** use the same catalog
(`GET /services/actions/find`, plus type and **template** menus for the selected item).
Toolbar buttons show the familiar **icon + label** affordance: each action renders a
theme-aware glyph next to its text label (decorative only — accessible names, keyboard
handling, and empty/error text-first chrome are unchanged). The **menu bar**
(Content / View / Help dropdowns) and the row **context menu** share that same icon
vocabulary, so a server action looks identical in the toolbar and the context menu;
menu-bar shell commands (search, security, clipboard, refresh, help, site/folder
operations) each carry their own matching glyph. Dropdown menus also support
character type-ahead and the shell answers **F2** / **F5** / **Delete** /
**Ctrl+F** shortcuts (see **Action toolbar dropdown keyboard map** and
**Shell keyboard shortcuts** below). Unmapped commands and the empty
context-menu state stay label-only; the empty text uses the same i18n key as the
toolbar empty text (`perc.ui.explorer@No actions`), so it is locale-resolved
instead of hardcoded English. A failed context-menu catalog load is an error,
not an empty catalog: the popup shows **Could not load the available actions**
with **Retry**, which reloads the same row (a repeated failure keeps the error
and returns keyboard focus to **Retry**); only a successful empty catalog shows
**No actions**.

Every Explorer confirm and picker dialog shares one keyboard contract
(#7003): focus moves into the dialog on open (destructive confirms start on
**Cancel** so an accidental **Enter** cannot confirm; pickers start in the
name or path field), **Tab** and **Shift+Tab** cycle inside the dialog and
never leak to the shell behind it, and **Escape** (or **Cancel**) closes the
dialog and returns focus to the toolbar control or menu item that opened it.
Closing a dialog never changes content: cancel and **Escape** send no request.

The React Content Editor host workflow dialogs follow the same contract
(#7588): the **Choose assignees** dialog and the quick **Approve** /
**Reject** confirm trap **Tab** inside the modal, start keyboard focus on
**Cancel** (assignees) or in the comment box (approve/reject), close on
**Escape** without sending anything, and return focus to the trigger button
that opened them. A server failure stays in the dialog as an alert that
the confirm button references, so screen-reader users hear the failure
where the fix happens.

### Folder tree keyboard map

The folder tree is a single **Tab** stop (roving tabindex): **Tab** enters
the tree on the selected row and the next **Tab** leaves it. Inside the
tree, **ArrowDown** / **ArrowUp** move focus and the selection together to
the next / previous visible row (collapsed subtrees are skipped; the move
stops at the last / first row instead of wrapping, following the WAI-ARIA
APG tree pattern), **Home** / **End** jump to the first /
last visible row, **ArrowRight** / **ArrowLeft** expand / collapse a
folder, **Enter** or **Space** opens the selected folder, typing the first
letters of a folder name jumps to it (type-ahead), and the context-menu
key (or **Shift+F10**) opens the folder menu. The focused row shows a
visible outline for keyboard operators; mouse clicks do not leave a sticky
ring.

### Views catalog keyboard map

The Views catalog tree follows the same contract as the folder tree: it is
a single **Tab** stop (roving tabindex) — **Tab** enters the catalog on the
selected view (or the Views root before anything is selected) and the next
**Tab** leaves it. Inside the catalog, **ArrowDown** / **ArrowUp** move
focus and the selection together to the next / previous visible row
(collapsed category groups are skipped; the move stops at the last / first
row instead of wrapping), and **Home** / **End** jump to the first / last
visible row. Moving onto a view runs it, exactly like clicking that view;
moving onto a category group or the Views root moves focus only —
**Enter**, **Space**, **ArrowRight**, and **ArrowLeft** still expand and
collapse groups. The focused row shows the same visible outline as the
folder tree; mouse clicks do not leave a sticky ring.

### Action toolbar dropdown keyboard map

Server-action dropdowns in the **Server actions** toolbar follow the same
WAI-ARIA menu-button contract: **ArrowDown** / **ArrowUp** on the parent
button open the menu on the first / last item, **ArrowDown** / **ArrowUp**
move across items (wrapping at the ends), **Home** / **End** jump to the
first / last item, **Enter** or **Space** runs the focused item, and
**Escape** closes the menu and returns focus to the parent button. Typing
printable characters inside an open dropdown starts **type-ahead**: keys
typed within about one second accumulate into a prefix, focus jumps to the
next enabled item whose label starts with that prefix (wrapping at the end),
and a pause resets the buffer. Slot-only items that are unavailable without
an Active Assembly slot are skipped (they stay visible but disabled), and
modified keys (**Ctrl**, **Cmd**, **Alt**) never trigger type-ahead.

### Shell keyboard shortcuts

While focus is not inside a form control or open dialog, the Explorer shell
answers these document-level shortcuts:

| Shortcut | Action |
|----------|--------|
| **Ctrl+F** / **Cmd+F** | Opens the **Search** side panel and focuses the query input |
| **F2** | **Rename** the selected writable item or folder (opens the same prompt or folder dialog as the **Rename** button) |
| **F5** | Refreshes the active view — re-runs the open View results, or refreshes the open folder list and tree when no View is displayed |
| **Delete** | **Delete** (recycle) the selected writable item or folder after the same confirm dialog as the **Delete** button |

The shortcuts never fire while focus is inside an `<input>`, `<textarea>`,
`<select>`, or `contenteditable` region, and they stay suspended while any
Explorer modal dialog is open so typing and focus-trapped dialogs keep their
own keys. With no writable selection, **F2** and **Delete** do nothing.

### Classic DCE icon vocabulary (retire-or-map)

The classic Desktop Content Explorer shipped 84 icon files for its tree,
child-table, and applet chrome. Every one either has a modern glyph above or
is explicitly retired with a text or chrome replacement — nothing user-visible
was dropped silently:

- **Kept as icon + label**: folders, items, inbox, my/community content, all
  content, refresh, sites, views, saved and ad-hoc searches, relationships,
  slots.
- **Generic glyph, distinction kept elsewhere**: marked folders (selection
  highlight), site subfolders (site name in the tree label), design-time items
  (render as generic items).
- **Retired to text or built-in chrome**: checkout-state badges (now the
  checkout-owner name), assignee and ACL avatars (names as text), the Parent
  up-level node and path separators (now the breadcrumb bar), tree
  expand/collapse and column-sort bitmaps (now disclosure controls and sort
  headers), the Admin badge (now an `(Admin)` status-bar marker), applet
  splash/About/update artwork (Help menu and SPA loading states), and the
  generic Missing/None/Other placeholders (locale-resolved empty and error
  text). The Outbox view has no modern equivalent.
- **Expand-state variants** keep no separate artwork: open versus collapsed is
  carried by the tree disclosure control and the open/closed folder glyph.

The full per-icon table is maintained with the icon pipeline in the product
codebase for implementers; operators only need the rule above: if an action or
row has no glyph, its label or surrounding chrome already says what it is.

| Action | What happens |
|--------|----------------|
| **Mobile preview** | **Content → Mobile preview** opens the embedded quick-preview drawer in its **Mobile** viewport for the selected **page** (no popup window). A page with a content id shows Page Management render with the mobile flag (`GET /services/pagemanagement/render/page/{id}?percmobilepreview=true`). A page under **Sites** with no id shows the assembled site-path preview with `percmobilepreview=true` (path segments percent-encoded). The drawer's **Desktop** / **Mobile** toggle switches the iframe source and frame width; **Open in new tab** opens the active URL in a new browser tab when needed. **Close** or **Escape** closes the drawer and returns focus to the menu trigger; the Explorer selection stays on that page — the list does not refresh. The status line shows **Mobile preview opened** only after the drawer opens. With no row selected, Explorer shows **Select a page to open mobile preview** and does not open the drawer. A **folder** shows **Folders do not open a mobile preview** and the folder name. An **asset**, or any item that is not a page, shows **Mobile preview is only available for a page** and that item's name. A page with no preview target shows **This page has no mobile preview target**. This is not toolbar **Preview** (desktop). Desktop Preview still shows page render **without** `percmobilepreview=true`, or a site-path URL with `percmobilepreview=false`, and still previews **assets**. It is not assembler preview and not the Content Editor. |
| **Preview** (and per-template children) | Select a **page** or **asset** row first (folder rows stay Preview-disabled). **Preview** opens an embedded quick-preview drawer inside Content Explorer instead of a popup window: a sandboxed iframe (no same-origin or top-navigation privileges), a **Desktop** / **Mobile** viewport toggle, an **Open in new tab** fallback action, and **Close** / **Escape** dismissal that returns focus to the triggering Preview action. The **Mobile** viewport loads the page preview URL with `percmobilepreview=true`. When no preview URL can be resolved — for example an asset whose asset view URL is empty or fails — the drawer stays open and shows **Preview is not available for this item** with **Open in new tab** disabled, rather than a broken frame. Listed pages with a content id show Page Management render (`GET /services/pagemanagement/render/page/{id}`). Pages under **Sites** with no id show the assembled Finder site-path preview (`/Sites/…?percmobilepreview=`, path segments percent-encoded). That site-path (and Page Management render) **assembles** the item: FastForward sample pages such as **Corporate Investments Home** (`rffHome`, content id 551) use the site’s default page template, not the CM1 `percPage` dispatcher. The drawer frame is assembled HTML (HTTP 200), not a JAX-RS `PSErrors` / “No message body writer” failure, not a null-pointer error body, and not the React Content Editor (`spa.jsp?entry=editor` / `/cm/app/editor`). If assembly still fails, the product error page (`ui/assembly/error.jsp`) or an HTML error document renders instead of a blank 500. Assets show the asset view URL. Per-template children still use assembly preview (`GET /services/assembly/preview-location`). A failed lookup shows **Preview is not available for this item** and opens nothing — the raw HTTP status is never shown in Explorer. Legacy menu URLs that contain `assembler/render` or `previewslotvariant` (for example **Slot Item Preview**) open that same assembler preview in the quick-preview drawer (or **Open in new tab**) for the **selected page**. The window uses the template on the action when one is present; otherwise Explorer uses the item's first allowed preview template. **Close** the window (there is no confirm) and the Explorer selection stays on that page — the list does not refresh. A **folder**, or a page with no content id, shows **Select a page to open assembler preview** and does not leave Explorer. A page with no allowed preview template shows **This item has no assembler preview target** and does not navigate. These actions do not show *This action is not available in Content Explorer yet* and do not open `previewslotvariant.html`. Applies to listed pages and assets, including customer-defined content types (type names are not a closed list; FastForward names stay stable). New language: **template**, not variant. |
| **New Item** | Select a **site or folder** first, then choose **New Item**. When the catalog lists types under **New**, pick a type from that menu. When **New Item** is a single action (no type children), Explorer opens **Choose a content type** — pick a type and **OK**, or **Cancel** to leave the folder unchanged. Explorer then creates the item in the current folder (`POST /services/itemmanagement/item/create`) and opens the React Content Editor. It does **not** show *Choose a content type from New Item* as an error toast instead of the picker, and it does not open leftover Content Editor HTML. **Pages** (`percPage`) need a page template. Explorer loads allowed templates for the type, then the site's templates when the type has none. One template is used automatically; more than one opens **Choose a page template**. Cancel leaves the folder unchanged. If no template is available, Explorer asks you to pick a site folder or use Home → Create. Home → Create **Asset** uses the same create + React editor host (not leftover `editAsset.jsp`). |
| **Workflow** | Select a content item, then use the toolbar or context **Workflow** menu. Allowed transitions run through itemmanagement (`GET …/workflow/getTransitions/{id}` then `GET …/workflow/transitionWithComments/{id}/{trigger}`, not `wfactionset.html`). If the selected item no longer exists, `getTransitions` answers HTTP 404 and the Workflow group is omitted; the other menus stay available. Clicking a listed trigger — including **Expire** when it is listed — returns HTTP 200 and does not show an error toast. Triggers the server marks as comment-required ask for a comment first; **Cancel** or a blank comment sends nothing and is shown as an error (the item stays put). A non-empty comment is sent with the transition; success refreshes the list so the item’s workflow state reloads. HTTP **400** (rejected comment or request), **403** (transition not allowed), and **409** (comment required, or the item state rejects the transition) are errors in the server-actions region — they are not treated as success and the list does not refresh. **Multi-select:** check two or more rows. The toolbar **Workflow** group lists only triggers every selected page or asset allows (the intersection of `getTransitions`). Triggers that only some items allow are hidden. **Folders** are not workflow items and do not add or remove triggers. One dialog (**Apply {trigger} to N selected items**) lists every checked row and asks for one comment, which is sent with every item's `transitionWithComments` call. **Cancel** (or Escape) changes nothing. Folders and non-workflow rows in the selection are named as skipped and never run. A comment-required trigger blocks a blank comment — the dialog stays open with an error and nothing is sent. After confirm, the report names each row outcome (**Transitioned**, **Failed**, **Skipped**) with summary counts (for example **1 transitioned, 1 skipped, 1 failed**). A **400**, **403**, or **409** on one item does not report the whole selection as transitioned — the report names that item (for example **About (HTTP 403)**) and the list refreshes only for items that did transition. |
| **Purge** | Confirm, then permanently purge a **page** or **asset** (`pagemanagement` / `assetmanagement` purge). Other types stay unavailable. Distinct from **Delete** (remove from folder / recycle). |
| **Edit / Quick Edit / View content** | Select a **page** or **asset** row first. Opens a new Content Editor window (`spa.jsp?entry=editor`) that checkouts the item (Edit) and shows content-type fields. From that host, **New item** creates a content item of the selected type in the folder path you enter (`POST /services/itemmanagement/item/create`) and then opens the new item. A name that contains a NUL character does not create: the panel stays open, the content type and folder stay filled, and that create request is not sent. A name without a NUL still creates and opens the item. A blank name stays optional. A folder path that contains a NUL character does not create: the panel stays open, the content type and name stay filled, and that create request is not sent. A folder path without a NUL still creates and opens the item. An empty folder still shows the incomplete error and does not create. Closing the panel does not create. HTTP **403** / **400** / **404** are errors, not success. Opening the editor with no `contentId` shows the same create form (plus Home → Create). Keyword drop-downs coerce catalog choice values (including JSON numbers) so the field form stays on screen instead of flashing to a blank page. If checkout or load fails (for example a workflow lock), the editor host shows an error — not a white screen. When the item load itself fails, that error panel offers **Retry**, which reloads the same item without closing the host; a repeated failure keeps the error instead of claiming success. Explorer **Open** on that same selected row lands the same React editor host (HTTP 200). **Folders** stay non-editable: Edit / Quick Edit / View content stay hidden, and Open on a folder browses into it instead of opening the editor. Text, rich text (TipTap HTML body), keyword, and community controls save through `PUT /services/itemmanagement/item/fields/{id}`. When the content type declares complex-child field sets, the editor renders one repeatable grid per set below the fields: rows keep their server row ids, **Add row** / **Move row up** / **Move row down** / **Remove row** edit the grid, and **Save** persists the rows (in grid order on sequenced sets) through the same fields `PUT`. A grid cell with a character that cannot be saved blocks the save with an inline error that names the table, row, and field, and no fields `PUT` is sent. Child-table companions follow the scalar field behavior: grid edits are mirrored into the reload autosave draft and **Restore draft** rehydrates the rows with the scalar draft (a scalar-only draft written before grid mirroring keeps the loaded rows); the **Review changes** drawer lists child row edits, additions, and deletions named by table, row, and changed cell, and each entry reverts client-side without a fields `PUT`; a blank required child column blocks **Save** with an inline error and summary entry (an added row with no values is dropped from the payload and does not block until a cell is filled); and an edited child cell runs the same debounced advisory per-field server check as a scalar field, showing a rejection inline without saving and clearing it once corrected. **View content** renders the grids read-only. A keyword control lists catalog choices for that field. **Save** does not write a value that is not one of those loaded choices; the keyword field shows an error that names the field, and no fields PUT is sent. An empty clear is still allowed. A listed catalog choice still saves. **Save** writes the chosen value; opening the item again shows that choice. In **Edit**, **Clear keyword** removes the current choice locally. **Save** after that writes an empty keyword, and opening the item again shows no choice. **Close** (including confirming you are leaving unsaved edits, and including a clear that was not saved) does not PUT. HTTP **400** and **403** stay on that keyword field and are not a successful save. **View content** keeps the keyword control read-only and does not offer **Clear keyword**. HTML that contains script tags, inline event handlers, or `javascript:` URLs is blocked on the client; HTTP **400** from that PUT is mapped onto the HTML field (not treated as success). **View content** keeps the HTML widget read-only. File and image controls upload through `PUT /services/itemmanagement/item/binary/{id}/{field}`. **Download** on that same control saves the stored binary (`GET /services/itemmanagement/item/binary/{id}/{field}/content`), including in **View content** (read-only). The download name is the stored file name when the item has one. A field with no binary names that field and does not save an empty file. HTTP **403** and **404** stay on the field. An unsaved replacement pick is not what Download returns. In **Edit**, the host also lists **allowed workflow transitions** for the open item (`GET /services/itemmanagement/workflow/getTransitions/{id}`) and runs a chosen trigger with an optional comment (`GET …/workflow/transitionWithComments/{id}/{trigger}?comment=`). Triggers that are not in that allowlist do not run. Reject-style transitions (for example **Reject**) require a comment before the request is sent; those trigger buttons are marked **(requires comment)** so the requirement is visible before clicking, and screen readers hear the requirement plus the comment field through the button description. A comment-required block moves focus to the comment box. When a transition needs ad-hoc assignees, a **Choose assignees** dialog confirms the run: a comment-gate failure stays visible in the dialog, and closing the dialog keeps any comment error on the panel — focus lands in the comment box when a comment is still missing, otherwise back on the trigger button that opened the dialog. HTTP **400** (rejected), **403** (not allowed), and **409** (the item state rejects the transition) stay in the workflow panel — they are not success, the state label does not change, and the done notice stays empty. **View content** stays read-only (no save, check-in, or workflow buttons). With an item open, the same host lists translation locales (`GET /rest/content-explorer/translations/{contentId}`). **Open locale copy** switches the editor to that variant. Creating one target locale (`POST /rest/content-explorer/translations`) opens the new copy. HTTP **403** (not allowed) and **409** (locale already exists) stay in the translations panel — they do not blank the editor host. Does not open leftover Content Editor HTML (`?view=editor`, `editAsset.jsp`, `rx_ce`, `checkoutedit.xml`). Schema-driven field fidelity: rows render in the content type's field **sequence** (fields with a sequence come first, in sequence order; unsequenced fields keep their server order after them), a `sys_HiddenInput` control renders no visible row while its stored value still round-trips through the fields `PUT`, a new item created from this host starts with the content type's **default values** in empty fields (a stored value always wins), and a validation error on a field with an **error label** prefixes that label to the field's message (the specific message stays visible). Managed-link rows keep manual entry and add **Browse** (the Content Picker over `/Sites` and `/Assets`) plus a resolved target preview next to **Clear**; a repository path previews as entered, and a content id resolves through the render-link preview. Remaining schema fidelity (#8341): a `sys_CheckBoxTree` / `sys_CheckBoxTreeJS` control renders the taxonomy tree from `GET /services/categorymanagement/category/all` with one checkbox per selectable category, and checked node ids persist in the legacy semicolon-delimited value format (comma-delimited stored values still load). A numeric `storageSize` caps text and long-text inputs and shows a used/maximum character counter. `showInPreview=false` hides that field on the read-only **View content** surface, and `showClearBinary=false` hides the binary **Clear** action while the stored file still loads and downloads. Field-level visibility and read-only (editability) rules from `GET /services/contenttypes/{type}/fields/{field}/ruleExpressions` apply live to the draft: a field hidden by its visibility rule keeps its stored value in the form so it still round-trips on save, and a matching read-only rule locks that control. Extension- and reference-based rules need the server extension to run, so the editor keeps the field visible and editable when it cannot evaluate them. |
| **Page metadata (Edit / View Metadata)** | From the page editor, **Edit Metadata** (edit mode) and **View Metadata** (read-only mode) open the page in the React Content Editor host (`spa.jsp?entry=editor&contentId={pageId}&mode=edit|view`) instead of the retired classic metadata dialog. The host shows the page metadata fields — filename (`sys_title`), link text (`resource_link_title`), browser title (`page_title`), page summary (`page_summary`), and page description (`page_description`) — loaded from `GET /services/itemmanagement/item/fields/{id}`. **Save** persists through `PUT /services/itemmanagement/item/fields/{id}` like any other content item. **View Metadata** renders the same fields read-only with no save. The classic `perc_page_edit_dialog` script, its webmgt includes, and its minify bundle entry are deleted; no `pageEditUrl` request is made. Batch-2 dialog chrome parity: the page fields render inside collapsible groups — **Page Summary** (filename, link text, page summary, post date with an **Override Post Date** note), **SEO** (browser title, page description, no-index), **Tags And Categories**, **Calendar**, and **Additional Code** — with Page Summary open and the rest collapsed; a group holding a save error expands automatically. When **Auto-generate summary** is on, the summary editor hides behind a sanitized read-only preview. **Save** trims the filename and strips trailing dots before `PUT`. A **Site Impact** section lists the pages (name, site, status) and templates that reference the page (`GET /services/itemmanagement/item/siteimpact/page/{id}`), or an explicit empty state when nothing links to it. The section is open by default and collapses through a **Show site impact** / **Hide site impact** header toggle. If the site-impact load fails, the section shows a named error with a **Retry** control that re-runs the load for the same page; a repeated failure keeps the error. When a page field uses a rich-text control it renders the same TipTap widget (ProseMirror plus percussion bar) as any other HTML field and saves through the same fields `PUT`; the retired `PAGE_EDITURL` path constant is deleted, so no `pageEditUrl` request exists to make. |
| **Translate** | Opens the Explorer **Translations** panel for the **selected page or asset** (this item’s locale, related variants, and create-variant). List row ids may be GUID-shaped (`16777215-101-551`); the panel requests variants with that full GUID (`GET /rest/content-explorer/translations/{itemId}`) and uses the content-id segment only for create-variant. Folders and sites have no content id — Explorer shows a select-item hint. Does not open the legacy translate XSL wizard. |
| **Impact Analysis** (where-used) | Opens the Explorer **Dependencies** panel for the **selected page or asset**, including when the catalog action is still the classic Data Flow URL `sys_cxDependencyTree/dependencytree.html` (or a **Where Used** name). The panel lists known dependency edges, or **No known dependencies for this item** when there are none. Expand any non-zero dimension (**Show items**) to list the actual dependent items — title, path, content type, and workflow state (`GET /Rhythmyx/rest/content-explorer/relationships/{contentId}/details/{dimension}`, read-only). **Open** on a row opens that item in the editor; **Reveal** browses to the folder that holds it and clears the panel state. A dimension with no readable rows says **No items in this dimension**; HTTP **403** says **You do not have permission to view these items** and HTTP **404** says **These items were not found** — neither is shown as an empty graph. It does **not** show *This action is not available in Content Explorer yet* and does not open `dependencytree.html`. List row ids may be GUID-shaped (`1-101-708`); the viewer uses the content-id segment. A **folder** or a row with no content id shows **Select a content item first** and leaves the selection unchanged. HTTP **403** shows **You do not have permission to perform this action** in the panel. HTTP **404** shows **This item was not found.** Explorer stays on the same screen. |
| **Copy URL to Clipboard** | Copies the site-path preview URL (or CMS path) for the selected item. **Multi-select:** check two or more rows, then **Copy URL to Clipboard**. One action writes every selected page and asset URL to the clipboard, one URL per line. Folders are not copied; the **Server actions** error region names them (**Folders are not copied**). An item with no URL is named (**No URL is available for**) and that batch is not full success — URLs that could be resolved are still copied. A single highlighted row (fewer than two checkboxes) still copies only that row. |
| **Copy folder path** | **Content → Copy folder path** copies the CMS folder path of the selected folder, or the folder that contains the selected page or asset, to the clipboard. Confirm **Copy this folder path to the clipboard?** The status line then shows **Folder path copied to the clipboard** and the path. **Cancel** copies nothing and does not change the selection. A root or blank path is **No folder path is available to copy** — the clipboard is not cleared with a blank success. If the browser refuses the clipboard, Explorer shows **Could not copy the folder path** and leaves the selection unchanged. This is not **Copy URL to Clipboard**, **Copy** (duplicate an item or folder), or **Site Copy**. |
| **Breadcrumb wayfinding** | The Explorer header shows the open folder as a breadcrumb trail (**Content root** plus one segment per folder). Clicking a segment opens that ancestor folder; the current (last) segment is not a button. Trails longer than four segments collapse the middle behind an overflow (**…**) button: it lists the hidden folder names, and clicking it expands those names inline. The overflow button is collapsed again when the folder changes. **Copy folder link** next to the trail copies a shareable deep link to the open folder (the Explorer URL with `?path=…`) so it can be pasted into tickets and chat. The status line then shows **Folder link copied to the clipboard** and the link. An open content root has no linkable folder path (**No folder link is available to copy**) and the clipboard is not written. If the browser refuses the clipboard, Explorer shows **Could not copy the folder link** and leaves the selection unchanged. This is not **Copy folder path** (which copies the CMS path, not a link) and not **Copy URL to Clipboard**. |
| **Set workflow** | **Content → Set workflow** assigns a different workflow to the selected **page** or **asset** (`GET /services/itemmanagement/workflow/allowedWorkflows/{id}`, then `POST /services/itemmanagement/workflow/changeWorkflow/{id}/{workflowId}`). This is not a workflow **transition**. **Save workflow** runs only after you pick a listed workflow that is not the item's current one. The status line shows **Workflow saved** and that workflow name only after the save returns ok, and the folder list refreshes. **Cancel** does not call the server and does not show **Workflow saved**. With no row selected, Explorer shows **Select a page or asset before setting its workflow**. A **folder** shows **Folders are not assigned a workflow**. HTTP **400**, **403**, and **409** stay on the dialog (or on the status line when the catalog itself is refused) — they are not success and the list does not refresh. **Multi-select:** check two or more rows, then **Content → Set workflow**, and pick one workflow. **Save workflow** writes that workflow on each checked page and asset (`POST /services/itemmanagement/workflow/changeWorkflow/{id}/{workflowId}` for each item). The workflow name is shown on a row only after that item's save returns ok. A **folder** in the selection is not written; the status line names it (**Folders are not assigned a workflow**). **Cancel** does not call the server. An empty selection, or a selection of folders only, does not show **Workflow saved**. If any page or asset returns HTTP **400**, **403**, or **409**, Explorer does not claim the whole selection succeeded: the status line names the failed item, and only the items that saved show the new workflow. This is not **Set folder workflow**. |
| **Set folder workflow** | **Content → Set folder workflow** assigns a workflow from the catalog to the selected **folder** (`GET /services/pathmanagement/path/folderWorkflowCatalog`, then `GET /services/pathmanagement/path/folderProperties/{id}` and `POST /services/pathmanagement/path/saveFolderProperties` with that folder's properties and the chosen workflow id). This is not **Set workflow** on a page or asset, and it is not the Folder Security free-text workflow id. **Save folder workflow** runs only after you pick a listed workflow that is not the folder's current one. The status line shows **Folder workflow saved** and that workflow name only after the save returns ok and a refresh of the folder properties shows the new workflow id. The folder list refreshes. **Cancel** does not call the server and does not show **Folder workflow saved**. With no row selected, Explorer shows **Select a folder before setting its workflow**. A **page** shows **Pages are not given a folder workflow**. An **asset** shows **Assets are not given a folder workflow**. A single highlighted row (fewer than two checkboxes) still sets the workflow on that one folder only. **Multi-select:** check two or more rows, then **Content → Set folder workflow**, and pick one workflow. **Save folder workflow** writes that workflow on each checked folder (the same catalog, then `GET /services/pathmanagement/path/folderProperties/{id}` and `POST /services/pathmanagement/path/saveFolderProperties` for each folder). The workflow name is shown on a folder only after that folder's save returns ok and a refresh of the folder properties shows the new workflow id. The folder list refreshes. A **page** in the selection is not written; the status line names it (**Pages are not given a folder workflow**). An **asset** is not written; the status line names it (**Assets are not given a folder workflow**). **Cancel** does not call the server and does not show **Folder workflow saved**. An empty selection, or a selection of pages and assets only, does not show **Folder workflow saved**. Choosing the workflow a folder already has does not save that folder again. If any folder returns HTTP **400**, **403**, or **409**, or the refresh does not show the new workflow id, Explorer does not claim the whole selection succeeded: the status line names the failed folder, and only the folders that saved show the new workflow. HTTP **400**, **403**, and **409** stay on the dialog for one folder (or on the status line when the catalog itself is refused, or when more than one row is checked) — they are not success and the list does not refresh for a folder that did not save. |
| **Set folder community** | **Content → Set folder community** assigns a community from the catalog to the selected **folder** (`GET /services/pathmanagement/path/folderCommunityCatalog`, then `GET /services/pathmanagement/path/folderProperties/{id}` and `POST /services/pathmanagement/path/saveFolderProperties` with that folder's properties and the chosen community id). This writes the folder community id. It is not **Set community** on a page or asset, not the login community switch, and not the Folder Security free-text community name. **Save folder community** runs only after you pick a listed community that is not the folder's current one. The status line shows **Folder community saved** and that community name only after the save returns ok and a refresh of the folder properties shows the new community id. The folder list refreshes. **Cancel** does not call the server and does not show **Folder community saved**. With no row selected, Explorer shows **Select a folder before setting its community**. A **page** shows **Pages are not given a folder community**. An **asset** shows **Assets are not given a folder community**. A single highlighted row (fewer than two checkboxes) still sets the community on that one folder only. **Multi-select:** check two or more rows, then **Content → Set folder community**, and pick one community. **Save folder community** writes that community on each checked folder (the same catalog, then `GET /services/pathmanagement/path/folderProperties/{id}` and `POST /services/pathmanagement/path/saveFolderProperties` for each folder). The community name is shown on a folder only after that folder's save returns ok and a refresh of the folder properties shows the new community id. The folder list refreshes. A **page** in the selection is not written; the status line names it (**Pages are not given a folder community**). An **asset** is not written; the status line names it (**Assets are not given a folder community**). **Cancel** does not call the server and does not show **Folder community saved**. An empty selection, or a selection of pages and assets only, does not show **Folder community saved**. If any folder returns HTTP **400**, **403**, or **409**, or the refresh does not show the new community id, Explorer does not claim the whole selection succeeded: the status line names the failed folder, and only the folders that saved show the new community. HTTP **400**, **403**, and **409** stay on the dialog for one folder (or on the status line when the catalog itself is refused, or when more than one row is checked) — they are not success and the list does not refresh for a folder that did not save. |
| **Set folder locale** | **Content → Set folder locale** assigns a locale from the catalog to the selected **folder** (`GET /services/pathmanagement/path/folderLocaleCatalog`, then `GET /services/pathmanagement/path/folderProperties/{id}` and `POST /services/pathmanagement/path/saveFolderProperties` with that folder's properties and the chosen locale code). This writes the folder locale language string (for example `fr-fr`). It is not **Translate** (item locale variants), and it is not a free-text locale in Folder Security. **Save folder locale** runs only after you pick a listed locale that is not the folder's current one. The status line shows **Folder locale saved** and that locale name only after the save returns ok and a refresh of the folder properties shows the new locale. The folder list refreshes. **Cancel** does not call the server and does not show **Folder locale saved**. With no row selected, Explorer shows **Select a folder before setting its locale**. A **page** shows **Pages are not given a folder locale**. An **asset** shows **Assets are not given a folder locale**. A single highlighted row (fewer than two checkboxes) still sets the locale on that one folder only. **Multi-select:** check two or more rows, then **Content → Set folder locale**, and pick one locale. **Save folder locale** writes that locale on each checked folder (the same catalog, then `GET /services/pathmanagement/path/folderProperties/{id}` and `POST /services/pathmanagement/path/saveFolderProperties` for each folder). The locale name is shown on a folder only after that folder's save returns ok and a refresh of the folder properties shows the new locale. The folder list refreshes. A **page** in the selection is not written; the status line names it (**Pages are not given a folder locale**). An **asset** is not written; the status line names it (**Assets are not given a folder locale**). **Cancel** does not call the server and does not show **Folder locale saved**. An empty selection, or a selection of pages and assets only, does not show **Folder locale saved**. If any folder returns HTTP **400**, **403**, or **409**, or the refresh does not show the new locale, Explorer does not claim the whole selection succeeded: the status line names the failed folder, and only the folders that saved show the new locale. HTTP **400**, **403**, and **409** stay on the dialog for one folder (or on the status line when the catalog itself is refused, or when more than one row is checked) — they are not success and the list does not refresh for a folder that did not save. |
| **Set folder display format** | **Content → Set folder display format** assigns a display format from the catalog to the selected **folder** (`GET /services/pathmanagement/path/folderDisplayFormatCatalog`, then `GET /services/pathmanagement/path/folderProperties/{id}` and `POST /services/pathmanagement/path/saveFolderProperties` with that folder's properties and the chosen display-format **id**). The id is stored as folder property `sys_displayformat`. The display-format **name** is not stored. The dialog shows the selected format's catalog **description** under the picker when the catalog provides one, so operators can tell what each format does before saving; a format with no description shows no description line. A save that sends only a name does not change the folder format and is not success. After a successful save, a properties refresh resolves the stored id back to the catalog name. This is not the list column chooser, and it is not a display format on a page or asset. **Save folder display format** runs only after you pick a listed format that is not the folder's current one. The status line shows **Folder display format saved** and that format name only after the save returns ok and a refresh of the folder properties shows the new id and that catalog name. The folder list refreshes. **Cancel** does not call the server and does not show **Folder display format saved**. With no row selected, Explorer shows **Select a folder before setting its display format**. A **page** shows **Pages are not given a folder display format**. An **asset** shows **Assets are not given a folder display format**. A single highlighted row (fewer than two checkboxes) still sets the display format on that one folder only. **Multi-select:** check two or more rows, then **Content → Set folder display format**, and pick one display format. **Save folder display format** writes that format id (`sys_displayformat`) on each checked folder (the same catalog, then `GET /services/pathmanagement/path/folderProperties/{id}` and `POST /services/pathmanagement/path/saveFolderProperties` for each folder). The display-format **name** is shown on a folder only after that folder's save returns ok and a refresh of the folder properties shows the new id and that catalog name. The folder list refreshes. A **page** in the selection is not written; the status line names it (**Pages are not given a folder display format**). An **asset** is not written; the status line names it (**Assets are not given a folder display format**). **Cancel** does not call the server and does not show **Folder display format saved**. An empty selection, or a selection of pages and assets only, does not show **Folder display format saved**. Choosing the display format a folder already has does not save that folder again. If any folder returns HTTP **400**, **403**, or **409**, or the refresh does not show the new id and catalog name, Explorer does not claim the whole selection succeeded: the status line names the failed folder, and only the folders that saved show the new format. HTTP **400**, **403**, and **409** stay on the dialog for one folder (or on the status line when the catalog itself is refused, or when more than one row is checked) — they are not success and the list does not refresh for a folder that did not save. |
| **Set allowed publish sites** | **Content → Set allowed publish sites** stores the publish sites that may publish assets from the selected **folder** (`GET /services/pathmanagement/path/folderAllowedSitesCatalog`, then `GET /services/pathmanagement/path/folderProperties/{id}` and `POST /services/pathmanagement/path/saveFolderProperties` with that folder's properties and `allowedSites`). The stored folder property is `sys_allowed_sites`, a comma-separated list of site **ids** (not site names). Check one or more catalog sites and **Save allowed publish sites**. The status line shows **Allowed publish sites saved** and those site names only after the save returns ok and a refresh of the folder properties shows the same id list. Leave every site unchecked and save to clear `sys_allowed_sites`. The status line then shows **Allowed publish sites cleared. Assets may publish to all sites** only after that refresh shows no stored list. The folder list refreshes. **Cancel** does not call the server and does not show **Allowed publish sites saved** or **Allowed publish sites cleared**. Saving the list that is already stored does not call the server. With no row selected, Explorer shows **Select a folder before setting its allowed publish sites**. A **page** shows **Pages are not given allowed publish sites**. An **asset** shows **Assets are not given allowed publish sites**. A single highlighted row (fewer than two checkboxes) still sets allowed publish sites on that one folder only. **Multi-select:** check two or more rows, then **Content → Set allowed publish sites**, and check the sites that may publish assets from those folders (or leave every site unchecked to clear the restriction). **Save allowed publish sites** writes that same `sys_allowed_sites` list on each checked folder (the same catalog, then `GET /services/pathmanagement/path/folderProperties/{id}` and `POST /services/pathmanagement/path/saveFolderProperties` for each folder). The site names are shown on a folder only after that folder's save returns ok and a refresh of the folder properties shows the same id list. A clear is shown as **All sites** only after that refresh shows no stored list. The status line shows **Allowed publish sites saved** (or **Allowed publish sites cleared. Assets may publish to all sites**) only when every checked folder refreshed to that list. The folder list refreshes. A **page** in the selection is not written; the status line names it (**Pages are not given allowed publish sites**). An **asset** is not written; the status line names it (**Assets are not given allowed publish sites**). **Cancel** does not call the server and does not show **Allowed publish sites saved** or **Allowed publish sites cleared**. An empty selection, or a selection of pages and assets only, does not show those success lines. Saving the list a folder already stores does not save that folder again. If any folder returns HTTP **400**, **403**, or **409**, or the refresh does not show the chosen list, Explorer does not claim the whole selection succeeded: the status line names the failed folder, and only the folders that saved show the new list. HTTP **400**, **403**, and **409** stay on the dialog for one folder (or on the status line when the catalog itself is refused, or when more than one row is checked) — they are not success and the list does not refresh for a folder that did not save. This is not publish-now, not an item publish target, and not the legacy Folder Security sites control. |
| **Set community** | **Content → Set community** assigns a different community to the selected **page** or **asset** (`GET /services/itemmanagement/item/community/allowed/{id}`, then `POST /services/itemmanagement/item/community/change/{id}/{communityId}`). This writes the item's community (`CONTENTSTATUS.COMMUNITYID`). It is not the login community switch, not folder security, not **Set folder community**, and not the Content Editor community field. **Save community** runs only after you pick a listed community that is not the item's current one. The status line shows **Community saved** and that community name only after the save returns ok, and the folder list refreshes. **Cancel** does not call the server and does not show **Community saved**. With no row selected, Explorer shows **Select a page or asset before setting its community**. A **folder** shows **Folders are not assigned a community**. HTTP **400**, **403**, and **409** stay on the dialog (or on the status line when the catalog itself is refused) — they are not success and the list does not refresh. **Multi-select:** check two or more rows, then **Content → Set community**, and pick one community. **Save community** writes that community on each checked page and asset. The community name is shown on a row only after that item's save returns ok. A **folder** in the selection is not written; the status line names it (**Folders are not assigned a community**). **Cancel** does not call the server. If any page or asset returns HTTP **400**, **403**, or **409**, Explorer does not claim the whole selection succeeded: the status line names the failed item, and only the items that saved show the new community. |
| **Change page template** | **Content → Change page template** assigns a different page template to one selected **page**. Explorer reads the page's current `templateid` (`GET /services/itemmanagement/item/fields/{id}`) and the templates that page may use (the content type's allowed templates, then that site's templates when the type lists none — the same choices the Content Editor uses). **Save page template** writes with the same page API the editor uses: `PUT /services/pagemanagement/page/changeTemplate/{pageId}/{templateId}`. The selected row shows the new template name only after that call returns ok, and the folder list refreshes. **Cancel** does not call the server and leaves the template on the selection unchanged. Saving the template the page already has does not call the server. With no row selected, Explorer shows **Select a page before changing its page template**. A **folder** shows **Folders do not have a page template**. An **asset** shows **Assets do not have a page template** and is not saved. A page with no template to choose shows **This page has no page template to choose**. HTTP **400**, **403**, and **409** stay on the dialog (or on the status line when the template list itself is refused) and the selection keeps the previous template. This is not assembly slot **Change Template**, not the **Create Site** or **Create Page** template picker, and it does not replace the template control inside the Content Editor. |
| **Copy item id** | **Content → Copy item id** copies the content id (GUID) of the selected **page** or **asset** to the clipboard and shows **Item id copied to the clipboard** plus that id. List row ids may be GUID-shaped (`16777215-101-551`). With no row selected, Explorer shows **Select a page or asset to copy its content id** and does not write the clipboard. A **folder** or **site** is not a content id: Explorer shows **Folders are not copied:** and the folder name, and does not claim success. A page or asset with no id shows **No content id is available for** that name. If the browser refuses the clipboard, Explorer shows **Could not copy the item id** and leaves the selection unchanged. This is not **Copy folder path**, **Copy URL to Clipboard**, or **Copy** (duplicate an item). |
| **Revisions** | Opens the Revisions panel for the selected **page** or **asset**. The row marked **Current** is the revision the item is on now (`currentRevision` from `GET /services/itemmanagement/item/revisions/{id}` — the edit revision when the item is checked out, otherwise the current revision). That is not always the highest revision number. **Restore** on an older revision asks **Restore this prior revision as the current revision?** **OK** calls `GET /services/itemmanagement/item/restoreRevision/{revisionGuid}`. The panel marks that older revision **Current** only after the call succeeds and the revisions list reloads with that revision as `currentRevision`. **Cancel** does not call the server and leaves **Current** where it was. HTTP **403** (not allowed, including checked out to someone else) and **409** (conflict) stay in the panel — they are not success, the list is not reloaded as a new current revision, and **Current** stays on the revision it showed before the attempt. With no row selected, Explorer shows **Select a content item first** and does not restore. A **folder** shows the same message and does not restore. This is the Explorer revisions panel, not **Restore prior revision** inside the editor host, and not **Promote revision** (that action still opens the chrome-less editor host in `mode=promote`). Pick two revision numbers and **Compare** to see a field-level text compare (`GET /services/itemmanagement/item/compare/{id}/{rev1}/{rev2}`). HTTP **404** (unknown item or revision) and **403** (no read assignment) are errors in the panel — they are not treated as success or as an empty compare. Before **OK** restores, the confirm dialog shows a read-only **Changes in this restore** table comparing the **Current** revision against the revision about to be restored (same compare call, `rev1` = current, `rev2` = target): changed rows are marked **Changed**, identical rows **Same**, and an identical pair says there are no field differences. The table never edits the draft — **Cancel** closes it without calling the server. A compare failure stays in the dialog as an error and does not block **Cancel**. The toolbar **Compare** action opens the React Assembly Compare view (see **Compare**), not the Data Flow `sys_Compare/compare.html` app. |
| **Audit Trail** | Opens the same Revisions panel on the **Audit trail** tab for one selected **page** or **asset**. The tab lists date, user, transition type, and comment from that item's history (`GET /services/itemmanagement/item/revisions/{id}`, the comments on the revisions summary). Those columns appear only after the history loads. An item with no recorded comments shows **No workflow comments are recorded for this item** and does not show a blank row. A comment that has a date, user, or type is still listed when the comment text itself is empty. With no row selected, Explorer shows **Select a content item first** and does not show an audit trail. A **folder** shows the same message and does not show an audit trail. HTTP **403** (not allowed) and **404** (item not found) stay in the panel — they are not an empty audit trail. This tab does not restore a revision and does not compare revisions. |
| **New Copy** | Select one **page** or **asset**, then **Create → New Copy**. Confirm **Create a new copy of this item in the same folder?** Explorer calls `POST /services/itemmanagement/item/newCopy/{id}` (same-folder itemmanagement new copy, not **Copy** into another folder and not the editor host, which opens the new item). Success refreshes the folder list and stays in Explorer. **Cancel** does not call the server and does not refresh. A **folder**, a **site**, or no selection shows **Select a content item first** and does not create a copy. HTTP **400**, **403**, and **409** stay in the **Server actions** error region — they are not success and the list does not refresh. **Multi-select:** check two or more rows, then **Create → New Copy**. One confirm (**Create a new copy of N selected items in the same folder?**) calls that same POST for each checked page and asset. A row checked twice still posts once. **Cancel** copies nothing. A **folder** in the selection is not copied; the **Server actions** error region names it (**Folders are not copied**). The folder list shows a new copy only after that item's POST succeeds, not before, and not for an item that failed. The error region carries summary counts (for example **1 copied, 1 skipped, 1 failed**). HTTP **400**, **403**, **404**, or **409** on one item does not claim the whole selection was copied — the error region names that item (for example **About (HTTP 409)**) and the list refreshes only for items that were copied. A single highlighted row (fewer than two checkboxes) still copies only that row. This is not **Promotable Version** and not **Copy** into another folder. |
| **Clone to folder** | Select one **page** or **asset**, then **Clone** in the actions bar. The dialog asks for a **destination folder path** and a **new item name**. A blank destination, a name with `/` or `\`, or a name that matches an item already listed in the destination stays in the dialog and does not copy — the collision check runs before any server call. **Cancel** does not copy. Confirm posts public REST `POST /rest/folders/copy/item` and then `POST /rest/folders/rename/item` on the copy, so the destination shows the new name. Success refreshes the destination list without navigating away from the open folder. HTTP **400**, **403**, and **409** name the item and stay in the dialog — they are not success and the list does not refresh for the failed clone. If the copy succeeds but the rename fails, the dialog says the generated-name copy remains at its path and offers **Retry rename**: the retry renames that same copy without copying again, so retrying never duplicates it. The destination list still refreshes so the remaining copy is visible. This is not **Copy** (same name in the destination), not same-folder **New Copy**, and not the Subfolder Copy wizard. |
| **Promotable Version** | Select one **page** or **asset**, then **Create → Promotable Version**. Confirm **Create a promotable version of this item in the same folder?** Explorer calls `POST /services/itemmanagement/item/promotableVersion/{id}` (same-folder itemmanagement promotable version, not **New Copy** and not the editor host, which opens the new revision). Success refreshes the folder list and stays in Explorer. **Cancel** does not call the server and does not refresh. A **folder**, a **site**, or no selection shows **Select a content item first** and does not create a version. HTTP **400**, **403**, and **409** stay in the **Server actions** error region — they are not success and the list does not refresh. Checking several rows does not version every row; that batch is out of scope. |
| **Restore Prior Revision** (inside the editor host) | Open the open item in the React editor (`spa.jsp?entry=editor`) and click **Show revisions** in the header. Pick a revision and **Restore prior revision** to confirm; the host calls `GET /services/itemmanagement/item/restoreRevision/{revisionGuid}` and refreshes fields from `GET /services/itemmanagement/item/fields/{id}`. HTTP **403** (not allowed to restore) and **404** (item or revision not found) are errors in the panel — they are not treated as success. In the same panel, pick **From revision** and **To revision** and **Compare revisions** to see a field-level compare (`GET /services/itemmanagement/item/compare/{id}/{rev1}/{rev2}`). While the compare loads, the panel shows a **Comparing…** status. Each changed row offers **Use older value** and **Use newer value**, which copy that revision's value for that one field into the open draft — nothing is written until **Save**, and unchanged rows offer no buttons. **Show changed fields only** hides the unchanged rows so authors scan only edits. **Show word-level changes** (on by default) marks added and removed words inside each changed cell; a single-word substitution refines to the changed characters (`grey` versus `gray` marks just the `e` and the `a`); long unchanged stretches inside a changed cell collapse to an ellipsis with a per-cell **Show N unchanged words** toggle that names the hidden count (**Escape** collapses it again); unchecking it shows the plain older and newer values. **Previous change** and **Next change** step keyboard focus through the changed rows in table order with a live `Change X of Y: field` announcement. The copied-value notice names the source revision (for example `sys_title (revision #4)`), and keyboard focus moves to the results and then to that notice. Choosing the same revision, or opening an item with fewer than two revisions, does not show a diff. An empty field list is shown as no differences. HTTP **403** and **404** on compare, and a failure to load revision history, are errors in the panel. The header toggle exposes its open state to assistive technology. Edit mode only. View / Promote modes hide the toggle. |
| **Workflow History** (inside the editor host) | Open the item in the React editor (`spa.jsp?entry=editor`) and click **Show workflow history** in the header. The panel lists that item's recorded workflow transition history — date, user, transition type, and comment — from the same `GET /services/itemmanagement/item/revisions/{id}` summary that backs restore/compare (the recorded audit comments). Read-only: it never restores a revision and never runs a transition. An item with no recorded comments shows **No workflow comments are recorded for this item** instead of a blank panel. A failure to load the history (for example HTTP **403** not allowed or **404** item not found) is an error in the panel — it is not treated as an empty history. The error offers **Retry**, which re-runs the load for the same item; a repeated failure keeps the error with Retry still offered. The header toggle exposes its open state to assistive technology. Edit and View modes show the toggle; Promote mode hides it. |
| **Scheduled Transitions** (inside the editor host) | Open the item in the React editor (`spa.jsp?entry=editor`) and click **Show scheduled transitions** in the header. The panel lists that item's embargo (**Embargo (publish from)**, the publish start date) and expiry (**Expiry (until)**, the removal end date) — the two triggers that arm the workflow's scheduled (aging) transitions — from the same `GET /services/itemmanagement/item/getitemdates/{id}` payload the **Schedule** dialog loads. An item with neither date shows **No embargo or expiry dates are scheduled for this item** instead of a blank panel. A failure to load the dates (for example HTTP **403** not allowed or **404** item not found) is an error in the panel with a retry — it is not treated as an empty schedule. **Set schedule** opens the same **Schedule** dialog (publish start, removal end, optional comments, `POST /services/itemmanagement/item/setitemdates`) and a save refreshes the panel rows; **Clear schedule** opens the same clear-schedule confirm and a clear empties the rows. While the dates load, the panel announces the loading status to assistive technology through a polite live region. The header toggle exposes its open state to assistive technology. Edit mode shows the toggle with **Set schedule** and **Clear schedule**; View mode shows the dates read-only; Promote mode hides the toggle. The visual editor (Active Assembly) workflow bar offers the same **Show scheduled transitions** panel for an open item — its **Set schedule** / **Clear schedule** actions share the page/asset permission gate and preserve unsaved visual-editor edits across the dates refresh. |
| **Revert unsaved edits** (inside the editor host) | Open the item in the React editor (`spa.jsp?entry=editor`) in Edit mode and change any field: **Revert changes** appears next to **Save**, and each edited field row is marked dirty. **Revert changes** restores every field to the last loaded values and drops staged file/image picks — client-side only, so it never calls the fields PUT and never claims a save. Stale field errors from a failed save clear with the revert. Reverting also resets the rich-text undo history, so undo after a revert cannot bring back the discarded edits — a later edit still saves normally. View and Promote modes hide the control. |
| **Autosave draft recovery** (inside the editor host) | While the form is dirty in Edit mode the editor mirrors text edits to this browser's local storage, so an accidental reload does not lose the draft. After the reload the host shows a recovery notice when the stored draft differs from the freshly loaded values, with **Restore draft** and **Discard draft**. **Restore draft** fills the form with the stored edit — client-side only, so it never calls the fields PUT and never overwrites a newer save; only an explicit **Save** writes. **Discard draft** first asks **Discard the unsaved draft? This cannot be undone** naming the open item, with **Yes, discard draft** and **Keep draft**. **Keep draft** (or leaving the confirm) keeps the notice and the stored draft, so a later reload still offers recovery. **Yes, discard draft** drops the stored edit and keeps the loaded values — client-side only, never a fields PUT — and the notice is replaced by an **Unsaved draft discarded** banner with **Dismiss** (the stored draft is gone, so the notice does not return). A successful **Save** (or a clean form) clears the stored draft, so the notice does not return. Staged file/image picks are not stored and are not recovered. View and Promote modes never show the notice. |
| **Save conflict retry** (inside the editor host) | Open the item in the React editor (`spa.jsp?entry=editor`) in Edit mode and **Save** while another author already saved a newer revision: the fields PUT returns HTTP **409** and the save region shows **This item was saved with a newer revision. Reload and try again.** with **Reload latest and retry save** — the save is not claimed. **Reload latest and retry save** reloads the latest fields (`GET /services/itemmanagement/item/fields/{id}`), keeps exactly the fields this author edited, takes untouched fields from the fresh values (so a concurrent edit elsewhere is not overwritten), and re-issues the same fields PUT. The **Saved** indicator appears only after that retry PUT succeeds. A repeated **409** on the retry keeps the stale message with the retry action still offered. Any other failure (HTTP **400**, **403**, **404**) surfaces through the normal save-error mapping, never as success. |
| **Review unsaved changes** (inside the editor host) | Open the item in the React editor (`spa.jsp?entry=editor`) in Edit mode and change any field: **Review changes** appears next to **Save** alongside **Revert changes**. **Review changes** opens a drawer listing each changed field with its stored and edited values (file and image picks are summarized by file name, never dumped); unchanged fields are omitted. Each row offers a per-field revert that restores that field only — client-side, never a fields PUT — and announces the revert plus the remaining count to screen readers. While a save is in flight the per-field reverts are disabled (like **Revert changes**), so the saved draft cannot be clobbered mid-PUT. **Escape** or **Close review** closes the drawer without touching the draft, and focus returns to the invoking control. View and Promote modes hide the control. |
| **Save & close** (inside the editor host) | Open the item in the React editor (`spa.jsp?entry=editor`) in Edit mode: **Save & close** sits next to **Save**. With unsaved edits it persists through the same fields PUT as **Save** (`PUT /services/itemmanagement/item/fields/{id}`) and then returns to the invoking Explorer/list route (the same folder route **Open folder** resolves); a clean form returns without a PUT. A failed save, or a save blocked by invalid or required fields, stays on the item with the field-error summary — the host never navigates on failure. Closing or navigating (mode switch, open folder, recycle, new copy, new item, another translation variant) with a dirty draft opens an **Unsaved changes** dialog with **Save & close**, **Discard changes**, and **Cancel**: **Cancel** changes nothing and calls nothing; **Discard changes** drops the draft client-side (never a fields PUT) and continues; **Save & close** saves first and continues only on success. The dialog is modal: the editor behind it is blocked until one of the three options is chosen, and starting another leave while the dialog is open keeps the first pending action (choosing **Discard changes** runs the original leave, never the later one). Edit mode only. View and Promote modes hide the control. |
| **Flush Cache** (Refresh Item) | Confirms, then flushes **all** assembler pages (`POST /services/assembly/flush-cache`, not leftover `sys_uiSupport/flushcache.html`). The flush is not limited to the selected item. **Cancel** does not call the server and does not show **Assembler cache flushed**. That success line appears only after the call returns ok. HTTP **400**, **403**, and **409** (and a response with `ok: false`) stay in the **Server actions** error region — they are not success. **Multi-select:** check two or more rows, then **Flush Cache**. One confirm (**Flush the assembler cache for N selected items?**) posts the same flush once per checked page and asset. A row checked twice still posts once. **Cancel** flushes nothing. A **folder** in the selection is not flushed; the **Server actions** error region names it (**Folders were skipped**). The error region carries summary counts (for example **2 flushed, 1 skipped, 0 failed**). HTTP **400**, **403**, **404**, or **409** on one flush does not claim the whole selection was flushed — the error region names that row (for example **About (HTTP 403)**). A fully clean batch shows **Assembler cache flushed**. A single highlighted row (fewer than two checkboxes) still flushes once. |
| **Nav Reset** | Same goal as classic Nav Reset. On 8.2 this is typically a no-op once managed navigation is loaded (FastForward 6.0+ variants unused). |
| **Publish Now** | Select a **page**, **asset**, or **folder** row. Explorer confirms and demand-publishes a page or asset (`GET /services/sitemanage/publish/page/{id}` or `/resource/{id}`). A folder confirms **Publish the pages and assets in this folder now?** then lists that folder's direct children (`GET /services/pathmanagement/path/folder/…`) and demand-publishes each page and asset the same way. Nested folders are not published; the **Server actions** error region names them. Folder **Publish Now** also preflights the checkout lock per child: a child checked out to another user is named and skipped (**Checked out to {user}**) before any publish fires for it, while the rest of the folder still publishes. An empty folder publishes nothing and does not refresh as if a job started. **Cancel** publishes nothing. When another user has the single page or asset checked out, **Publish Now** stops before the confirm and the **Server actions** error region names the holder (**Cannot publish {name}: checked out to {user}**); nothing is published and no confirm opens. Templates and other types stay unavailable. Does not open the demand-publish servlet page. HTTP 200 with application-level `FORBIDDEN`, `BADCONFIG`, `NOSTAGING_SERVERS`, or `INVALID` is a failure (same as classic Finder) — the **Server actions** error region shows the server warning (for example licensing / Publication stopped) and the list does not refresh as if published when nothing started. **Multi-select:** check two or more rows, then **Publish Now**. One accessible **Publish selected items** dialog opens and lists the publishable rows, the locked rows that will be skipped (checked out to another user, named with the holder: **Checked out to {user}**), and the skipped folders (**Folders are not published: {names}**) before anything runs — the checkout lock is preflighted per row when the dialog opens, so a locked row is named up front and never fires a publish request. **Cancel** (or `Escape`) publishes nothing, announces the no-op on a polite live region (**Publish cancelled — nothing was published.**), and returns focus to the toolbar control; the dialog traps `Tab` and starts with focus on **Cancel**. Confirm (**Publish N items**) demand-publishes each publishable page and asset (the lock is re-checked at run time so a row checked out while the dialog was open is still skipped), then the dialog reports every selected row — **Published**, **Failed (HTTP …)**, **Failed (Checked out to {user})**, or **Skipped — folder** — with summary counts (**{ok} published, {skipped} skipped, {failed} failed**). A **403**, **404**, or **409** (or the same application-level failure) on one item names that row in the report instead of reporting the whole selection as published, and the list refreshes only for items that published. A folder-only selection opens the dialog in its nothing-to-publish state with only a **Close** action, and **Close** on the report dismisses it while keeping the completed outcome; focus returns to the invoking toolbar control. **EI Publish Now** is the FastForward sample-site twin of this catalog action (same `../publisher/demandpublishing` URL, same item/folder contract) and behaves identically: it is hidden with no selection, confirms, and demand-publishes through the same sitemanage endpoint instead of navigating the SPA to the legacy demand-publishing servlet page. |
| **Take Down** | Select a **page** or **asset** row first (same kind rules as **Publish Now**). Folders, templates, and other non-publishable types stay hidden. Explorer opens an accessible **Take down (unpublish)** confirm dialog (keyboard-trappable, `Escape` cancels, focus starts on **Cancel** and returns to the toolbar control on close) with **Take down (unpublish) {name} from its site?** naming the selected page or asset. If other pages link to the item (`GET /services/itemmanagement/item/findLinkedItems/{id}`), the confirm lists those paths (up to ten) with a **Linked pages stay published.** note. Confirm then takes the item down (`GET /services/sitemanage/publish/takedown/page/{id}` or `/resource/{id}`; `PUT` of the linked-page list when that list is non-empty). A failed linked-item lookup still proceeds with the confirm (classic Finder). HTTP 200 with application-level `FORBIDDEN`, `BADCONFIG`, `NOSTAGING_SERVERS`, or `INVALID` is a failure — the **Server actions** error region shows the server warning and the list does not refresh as if unpublished. A **400**, **403**, **404**, or **409** on the single item names that item in the **Server actions** error region (for example **Home (HTTP 403)**) and keeps the selection; the list does not refresh. When another user has the item checked out, **Take Down** stops before the confirm and the **Server actions** error region names the holder (**Cannot take down {name}: checked out to {user}**); nothing is unpublished and no confirm opens. Does not open leftover demand-publish servlet pages. Schedule dates are a separate Explorer action. **Multi-select:** check two or more rows, then **Take Down**. One accessible **Take down selected items** dialog lists each eligible row with **Take down {count} items**; **Cancel** (or `Escape`) takes down nothing, announces the no-op on a polite live region, and returns focus to the toolbar control. Folders in the selection are not taken down; the confirm names them up front (**Folders are not taken down: {names}**). Confirm runs each selected page and asset (same linked-page lookup and GET/PUT per item), then the dialog reports every row — **Taken down**, **Failed (HTTP …)**, or skipped — with summary counts (**{ok} taken down, {skipped} skipped, {failed} failed**). A **400**, **403**, **404**, or **409** (or the same application-level failure) on one item names that row in the report instead of reporting the whole selection as taken down, and the list refreshes only for items that were unpublished. Bulk Take Down also preflights the checkout lock per row: a row checked out to another user is skipped before any takedown fires for it and is named in the report (**Failed (Checked out to {user})**) while the rest of the selection still runs. Single-item Take Down keeps the linked-pages confirm dialog described above. |
| **Stage** | Select a **page**, **asset**, or **folder** row first (same kind rules as **Publish Now** / **Take Down**). Templates and other non-publishable types stay hidden for a single row. A **Stage selected items** dialog lists the selected page or asset and one confirm (**Stage 1 item**) stages it (`GET /services/sitemanage/publish/page/staging/{id}` or `/resource/staging/{id}` — same URLs as classic Finder `publishToStaging`). A folder opens the same dialog listing that folder's direct children (`GET /services/pathmanagement/path/folder/…`) and one confirm stages each page and asset the same way. Nested folders are not staged — stage those folders separately; the dialog names them in the skipped note and the per-row report. An empty folder stages nothing and does not refresh as if a job started. **Cancel** (or `Escape`) stages nothing and returns focus to the toolbar control; a cancel before the run also announces the no-op through a polite live region. The dialog traps keyboard focus while open. After the run the dialog reports every row — **Staged**, **Failed (HTTP …)**, or skipped — with summary counts (**N staged, N skipped, N failed**). HTTP 200 with application-level `FORBIDDEN`, `BADCONFIG`, `NOSTAGING_SERVERS`, or `INVALID` is a failure — the row reports **Failed** (for example no staging servers configured) and the list refreshes only for items that did stage. **Multi-select:** check two or more rows, then **Stage**. The same **Stage selected items** dialog lists each selected page and asset (folders in the selection are named but not staged), and one confirm (**Stage N items**) stages them. **Cancel** stages nothing. The per-row report and summary counts work the same way; a **400**, **403**, **404**, or **409** (or the same application-level failure) on one item names that row in the report instead of reporting the whole selection as staged, and the list refreshes only for items that did stage. When another user has the single item checked out, **Stage** stops before the dialog and the **Server actions** error region names the holder (**Cannot stage {name}: checked out to {user}**); nothing is staged and no dialog opens. **Multi-select** Stage also preflights the checkout lock per row: a row checked out to another user is skipped before any staging fires for it and is named in the report (**Failed (Checked out to {user})**) while the rest of the selection still runs. |
| **Remove from Staging** | Select a **page**, **asset**, or **folder** row first (same kind rules as **Stage**). Templates and other non-publishable types stay hidden for a single row. A **Remove selected items from staging** dialog lists the selected page or asset and one confirm (**Remove 1 item from staging**) removes it from staging (`GET /services/sitemanage/publish/takedown/page/staging/{id}` or `/takedown/resource/staging/{id}` — same URLs as classic Finder `removeFromStaging`). A folder opens the same dialog listing that folder's direct children (`GET /services/pathmanagement/path/folder/…`) and one confirm removes each page and asset the same way. Nested folders are not removed — unstage those folders separately; the dialog names them in the skipped note and the per-row report. An empty folder removes nothing and does not refresh as if a job started. **Cancel** (or `Escape`) changes nothing and returns focus to the toolbar control; a cancel before the run also announces the no-op through a polite live region. The dialog traps keyboard focus while open. After the run the dialog reports every row — **Removed from staging**, **Failed (HTTP …)**, or skipped — with summary counts (**N removed from staging, N skipped, N failed**). HTTP 200 with application-level `FORBIDDEN`, `BADCONFIG`, `NOSTAGING_SERVERS`, or `INVALID` is a failure — the row reports **Failed** and the list refreshes only for items that were removed. **Multi-select:** check two or more rows, then **Remove from Staging**. The same **Remove selected items from staging** dialog lists each selected page and asset (folders in the selection are named but not removed), and one confirm (**Remove N items from staging**) removes them. **Cancel** changes nothing. The per-row report and summary counts work the same way; a **400**, **403**, **404**, or **409** (or the same application-level failure) on one item names that row in the report instead of reporting the whole selection as removed, and the list refreshes only for items that were removed. When another user has the single item checked out, **Remove from Staging** stops before the dialog and the **Server actions** error region names the holder (**Cannot remove {name} from staging: checked out to {user}**); nothing is removed and no dialog opens. **Multi-select** Remove from Staging also preflights the checkout lock per row: a row checked out to another user is skipped before anything fires for it and is named in the report (**Failed (Checked out to {user})**) while the rest of the selection still runs. |
| **Schedule** | Select a **page** or **asset** row first (same kind rules as **Publish Now** / **Take Down**). Folders, templates, and other non-publishable types stay hidden. Explorer loads the current dates (`GET /services/itemmanagement/item/getitemdates/{id}`) and opens **Schedule**. Set publish (start) and removal (end), optional comments (500 characters), then confirm **Save schedule publish dates for this item?** Confirm posts `{ ItemDates: { itemId, startDate, endDate, comments } }` to `POST /services/itemmanagement/item/setitemdates` (classic Finder `PercScheduleDialog`). Saving with both dates empty is refused on the dialog — it names **Clear scheduled dates** instead of posting; removing both dates stays on the separate **Clear scheduled dates** action. Publish and removal cannot be the same instant, and removal must be after publish; an invalid range stays on the dialog and posts nothing. A comment that contains a NUL character stays on the dialog and does not post; the previous dates and comment stay. A normal comment within 500 characters still saves with the dates. HTTP 200 with application-level `FORBIDDEN`, `BADCONFIG`, or `INVALID` is a failure — the **Server actions** error region shows the server warning and the list does not refresh as if saved. A **400**, **403**, **404**, or **409** on the single item names that item in the **Server actions** error region (for example **Home (HTTP 403)**) and keeps the selection; the list does not refresh, so the prior dates stay intact. **Multi-select:** check two or more rows, then **Schedule** once. One dialog and one confirm write the same start, end, and comments to every selected item. The confirm reads **Save the same schedule publish dates for every selected item? Folders are skipped.** Folders and other non-publishable rows are skipped and are not a failure. Cancel on the dialog or the confirm writes nothing. If some rows save and others return `FORBIDDEN`, `BADCONFIG`, or `INVALID`, the **Server actions** error region lists the failures — that is not full success. Rows that did save still refresh the list. When another user has the item checked out, **Schedule** stops before the dates dialog and the **Server actions** error region names the holder (**Cannot schedule {name}: checked out to {user}**); nothing is saved and no dialog opens. Bulk Schedule also preflights the checkout lock per row: a row checked out to another user is skipped before anything posts for it and is named in the error region (**{name} (Checked out to {user})**) while the rest of the selection still saves. A single highlighted row (fewer than two checkboxes) still schedules only that row. Does not open leftover jQuery `PercScheduleDialog`. Keyboard: focus the **Schedule** toolbar control and press **Enter** to open the dialog; `Tab` cycles inside the dialog, `Escape` cancels, and focus returns to the toolbar control on close. |
| **Clear scheduled dates** | Select one **page** or **asset** row. Folders, templates, and other non-publishable types do not offer the action. The folder row shows publish and removal dates when the path listing includes them. **Clear scheduled dates** opens one dialog (it loads `GET /services/itemmanagement/item/getitemdates/{id}`). **Clear dates** posts empty start and end dates (`POST /services/itemmanagement/item/setitemdates` with `{ ItemDates: { itemId, startDate: "", endDate: "", comments: "" } }`). Success refreshes the folder list so the row no longer shows those dates. **Cancel** does not write and does not refresh. HTTP **400**, **403**, and **409**, and HTTP 200 with application-level `FORBIDDEN`, `BADCONFIG`, or `INVALID`, stay on the dialog — they are not success and the list does not refresh. **Multi-select:** check two or more rows, then **Clear scheduled dates** once. One accessible confirm (**Clear start and end publish dates on N selected items…**, listing every eligible row) posts empty start and end dates for each selected page and asset. **Cancel** clears nothing. Folders in the selection are not cleared; the **Server actions** error region names them (**Folders are not cleared**). A per-item HTTP **400**, **403**, or **409** (or application-level `FORBIDDEN`, `BADCONFIG`, or `INVALID`) does not report the whole selection as cleared — the error region names that item and the list refreshes only for items that were cleared. When another user has the item checked out, **Clear scheduled dates** stops before the confirm and the **Server actions** error region names the holder (**Cannot clear scheduled dates for {name}: checked out to {user}**); nothing is cleared and no dates post. Bulk clear also preflights the checkout lock per row: a row checked out to another user is named and skipped (**{name} (Checked out to {user})**) while the rest of the selection still clears. A single highlighted row (fewer than two checkboxes) still uses the one-item dialog. Writing a new schedule stays on **Schedule**. The clear confirm traps `Tab` (initial focus on **Cancel**), `Escape` cancels, and focus returns to the invoking toolbar control on close. |
| **Publishing History** | Select a **page** or **asset** row first (same kind rules as **Publish Now**). Folders, templates, and other non-publishable types stay hidden. Explorer opens **Publishing History** and loads `GET /services/itemmanagement/item/pubhistory/{id}` (the same item-management API as **Publish → Status / Logs**). Rows show server, location, revision, date, operation, and status (newest first). An item that has never been published shows an empty-history message. HTTP **404** (unknown id) and **403** (forbidden) are errors in the history dialog — they are not treated as success or as empty history. Does not open leftover jQuery `PercPublishingHistoryDialog`. Keyboard: the dialog traps **Tab**, **Escape** closes it and returns focus to the control that opened it. See [Publishing](id:admin-publishing) for the Publish-shell panel and deep links. |
| **Lifecycle Analysis** | Select a **page** or **asset** row first (same kind rules as **Revisions**). Folders stay hidden — a folder or an empty selection shows **Select a content item to view its lifecycle analysis.** Explorer opens a native **Lifecycle Analysis** panel (no Excel download, no legacy file navigation) with three sections loaded from the existing item-management APIs: **Revisions** (`GET /services/itemmanagement/item/revisions/{id}`, revision rows with the **Current** revision marked), **Workflow history** (the audit comments on that same revisions summary — date, user, transition type, comment), and **Publishing history** (`GET /services/itemmanagement/item/pubhistory/{id}` — server, location, revision, date, operation, status). An item with no revisions shows **No revisions are recorded for this item**; an item with no workflow transitions shows **No workflow transitions are recorded for this item**; an item that has never been published shows **This item has never been published**. A section that fails to load names the failure inline while the other sections still render; when every section fails, the panel reports **Could not load lifecycle analysis**. This is not the classic `LifecycleAnalysisTemplate.xls` download, not **Revisions** alone, not **Audit Trail** alone, and not **Publishing History** alone. |
| **Active Assembly Table Editor (retired)** | The classic `aa_table_editor` catalog action (Active Assembly Table Editor, an Active Assembly main-area entry with no SPA host) is retired from the Explorer catalog: the toolbar and context menu never offer it. Any stale reference that still reaches the dispatcher shows **Active Assembly Table Editor was retired. Open the item in Active Assembly instead.** instead of a dead unavailable stub. Table fields stay on the Content Editor. |
| **Classic Data Flow catalog actions (retired)** | Leaf catalog actions whose URL is a classic Data Flow app with no wired Explorer handler (`sys_uisupport`, `sys_cmp*` community/publishing chrome, `sys_cx/mainpage.html` chrome entries such as `cx_main`, `sys_ActionPage`, custom `sys_cxSupport`/`sys_action` reports, and similar) are retired from the Explorer catalog at load: the toolbar and context menu never offer them, so they no longer surface **This action is not available in Content Explorer yet**. Any stale reference that still reaches the dispatcher shows **This classic action was retired from Content Explorer. Use the Explorer panels and actions instead.** Wired actions that happen to carry a Data Flow URL keep working unchanged: **Impact Analysis** (`sys_cxDependencyTree`), **Compare** (`sys_Compare`), content-editor checkout actions (`checkoutedit.xml`, `contenteditorurls`), Active Assembly and slot/arrange actions, and the in-place **Open** action (whose seed URL is `../sys_cx/mainpage.html`) now opens in place instead of hitting the unavailable stub. |
| **Checked out by** | When any non-folder **item** row with an id is selected (**pages**, **assets**, and custom-type items — even rows without a recognized type name, #6838), Explorer shows who holds the checkout (`GET /rest/editor/items/{id}/checkout-owner`). The label is the user name. **Not checked out** means nobody holds the lock. Another user's lock is shown; the lookup does not check the item out and does not throw. Checking the item out reloads the line so it names the new holder. HTTP **403** stays on that line (**You are not allowed to see who has this item checked out**). When the lookup itself fails, the line offers **Retry**, which re-runs the lookup for the same item without changing the selection; a repeated failure keeps the error and returns keyboard focus to **Retry**. **Folders** (and rows without an id) do not show a checkout owner. |
| **Check Out** | Select a **page**, **asset**, or generic custom-type **item** row first — the workflow endpoint takes any content id, so custom-type rows outside **/Sites** and **/Assets** keep the action like pages and assets do (#6651). Folders stay hidden — the action is not applicable. Explorer then checks the item out (`GET /services/itemmanagement/workflow/checkOut/{id}`). Success refreshes the folder list. HTTP **403** (not allowed) and **409** (checked out to another user) are errors in the **Server actions** region — they are not silent success. Does not require opening the Content Editor. **Multi-select:** check two or more rows, then **Check Out**. One confirm (**Check out N selected items…**) checks out each selected page, asset, and generic item. **Cancel** checks out nothing. Folders in the selection are not checked out; the **Server actions** error region names them (**Folders are not checked out**). A **403** or **409** on one item does not fail the rest of the selection silently — the error region names that item (for example **About (HTTP 409)**) and the list refreshes only for items that did check out. |
| **Check In** | Select one **page**, **asset**, or generic custom-type **item** row. Folders stay hidden and are not checked in. **Check In** opens a revision-comment prompt first, then uses the same check-in as the editor host (`POST /rest/editor/items/{id}/checkin`). **Cancel** does not check the item in and does not send a comment; **Checked out by** stays. Leave the comment blank to check in with no comment, or enter one to send `?comment=` on that POST. The item is checked in only after the call succeeds. Success refreshes the folder list and reloads **Checked out by**. HTTP **400** (rejected), **403** (not allowed), and **409** (not checked out to you) stay in the **Server actions** region — they are not success, the list does not refresh, and the checkout user stays. Distinct from **Force Check-in** (Admin only). Does not require opening the Content Editor. **Multi-select:** check two or more rows, then **Check In**. One confirm (**Check in N selected items…**) checks in each selected page, asset, and generic item without a per-item revision comment (`GET /services/itemmanagement/workflow/checkIn/{id}`). **Cancel** checks in nothing. Folders in the selection are not checked in; the **Server actions** error region names them (**Folders are not checked in**). A **403** or **409** on one item does not report the whole selection as checked in — the error region names that item (for example **About (HTTP 409)**) and the list refreshes only for items that did check in. |
| **Force Check-in** | **Admin** sessions only. Select a **page**, **asset**, or generic custom-type **item** that is checked out (including by another user). The toolbar and item context menu inject **Force Check-in**. Confirm **Force check-in this item? Other users will lose their checkout.** Confirm then calls `GET /services/itemmanagement/workflow/forceCheckIn/{id}` (not the editor check-in used after a save). Success refreshes the folder list. HTTP **403** (not Admin assignment), **404** (unknown id), and **409** (item is not checked out) are errors in the Server actions region — they are not silent success. Non-Admin sessions do not see the action. Does not require opening the Content Editor. **Multi-select:** check two or more rows, then **Force Check-in**. One confirm (**Force check-in N selected items…**) force-checks-in each selected page, asset, and generic item. **Cancel** force-checks-in nothing. Folders in the selection are not force checked in; the **Server actions** error region names them (**Folders are not force checked in**). A **403**, **404**, or **409** on one item does not report the whole selection as force checked in — the error region names that item (for example **About (HTTP 409)**) and the list refreshes only for items that did force check in. |
| **Active Assembly** | Opens a new window that assembles the selected item with its **page** or **snippet template** (`GET /services/assembly/preview-location` in an iframe). A light overlay shows the content id and template. Known **scalar text**, **long text**, **HTML**, **link**, **whole number**, **decimal number**, **calendar date**, **datetime**, and **keyword** fields on the assembled output become editable (classic `PsAaField` wrappers, `data-perc-field` markers, or a unique assembled value). An HTML field keeps its markup: the assembled node is edited in place, or the overlay shows the HTML source when the page has no mappable node. **Save fields** writes that markup through `PUT /services/itemmanagement/item/fields/{id}` — the same API as the React Content Editor — and the stored HTML matches what was saved. Leaving the field unsaved does not write. A **read-only** HTML field is not written. An HTML value that contains a NUL character is not saved. **Save fields** shows **That HTML contains a character that cannot be saved.** and does not call the server. The in-progress markup stays on the assembled node, including that character, until **Cancel** or a reload. Reloading keeps the previous HTML. **Cancel** does not write. Ordinary HTML still saves. This does not change the single-line or long-text NUL gates. HTTP **400**, **403**, and **409** leave the previous HTML in place and are not success. Reloading the assembly host shows the saved HTML. A **required** HTML field cannot be saved blank. Deleting the markup, or replacing it with only spaces, then **Save fields**, shows **This field is required.** and does not show **Fields saved**. The server is not called. Reloading the assembly host keeps the previous markup. **Cancel** does not write the blank edit. Ordinary HTML on that required field still saves. HTTP **400** on that save is not success and leaves the previous markup in place. This is not an optional clear and does not change the HTML NUL gate. A **single-line text** field (`sys_EditBox` and other short text, not long text and not HTML) is edited on the assembled page. When the page has one matching node, that node is edited in place as one line (a line break is not stored). Otherwise the overlay lists a single-line input. **Save fields** writes that one field through the same item field PUT and does not change the other fields on the page. The assembled page shows the new text after that save succeeds. Leaving the field unsaved does not write. A **read-only** single-line text field is not written. HTTP **400**, **403**, and **409** leave the previous text in place and are not success. Reloading the assembly host shows the saved text. A **required** single-line text field cannot be saved blank. Deleting the text, or replacing it with only spaces, then **Save fields**, shows **This field is required.** and does not show **Fields saved**. The server is not called. Reloading the assembly host keeps the previous text. **Close** does not write the blank edit. A non-blank value on that required field still saves. An optional single-line text field can still be saved blank. A single-line text value that contains a NUL character is not saved. Typing that character, then **Save fields**, shows **That text contains a character that cannot be saved.** and does not show **Fields saved**. The server is not called. Reloading the assembly host keeps the previous text. **Cancel** does not write that edit. An ordinary single-line value still saves. This refusal does not apply to long text or HTML. HTTP **400** on a single-line text save is not success and leaves the previous text in place. This is not the Content Editor host. A **long-text** field (`sys_TextArea`, or `sys_EditBox` when `dataType` is `maxtext`) is edited on the assembled page and keeps its line breaks. When the page has one matching node, that node is edited in place (a line break is stored; it is not collapsed into one line). Otherwise the overlay lists a multi-line box. **Save fields** writes that one field through the same item field PUT and does not change the other fields on the page. The assembled page shows the new text, including its line breaks, after that save succeeds. Leaving the field unsaved does not write. A **read-only** long-text field is not written. HTTP **400**, **403**, and **409** leave the previous text in place and are not success. Reloading the assembly host shows the saved long text. This is not the Content Editor host and not a single-line text field. A long-text value that contains a NUL character is not saved. **Save fields** shows **That long text contains a character that cannot be saved.** and does not call the server. Reloading keeps the previous text, including its line breaks. **Cancel** does not write. An ordinary long-text value, including line breaks, still saves. This does not change the single-line NUL gate and does not apply to HTML. An HTML NUL is refused by the HTML gate. HTTP **400** on a long-text save is not success. A **link** field (`sys_PageLink`, `sys_ManagedLink`, `sys_link`, `sys_url`, `rxhyperlink`, or `dataType` `link`) is edited as the stored target (a content id, a hyphenated content GUID, or a site folder path). When the page has one matching node — a wrapper or marker, leaf text equal to the stored link, or one anchor whose `href` is that link — the overlay places a link input on that node. Otherwise the overlay lists the link so it can still be edited. **Save fields** writes that link through the same item field PUT with `dataType` `link`, and the stored link matches what was saved. Leaving the link unsaved does not write. A **read-only** link field is not written. HTTP **400**, **403**, and **409** leave the previous link in place and are not success. Reloading the assembly host shows the saved link. A link value that contains a NUL character is not saved. **Save fields** shows **That link contains a character that cannot be saved.** and does not call the server. Reloading keeps the previous link. **Cancel** does not write. A content id, a hyphenated content GUID, or a site folder path still saves. This does not change the HTML NUL gate. HTTP **400** on a link save is not success. This overlay does not clear a link. A **required** link cannot be saved blank. Deleting the link, or replacing it with only spaces, then **Save fields**, shows **This field is required.** and does not show **Fields saved**. The server is not called. Reloading the assembly host keeps the previous link. **Cancel** does not write the blank edit. A non-blank link on that required field still saves. HTTP **400** on that save is not success and leaves the previous link in place. This is not an optional clear and does not change the link NUL gate. A **number** field (`sys_Number`, or `dataType` `integer` or `number`, not `float`) is edited on the assembled page as one whole number. When the page has one matching node, that node is edited in place. Otherwise the overlay lists a number input. **Save fields** writes that one number through the same item field PUT with `dataType` `integer` and does not change the other fields on the page. The assembled page shows the new number only after that save succeeds. Leaving the field unsaved, or **Close**, does not write. A decimal or other non-numeric value is not saved, does not show **Fields saved**, and leaves the previous number. A **read-only** number field is not written. HTTP **400**, **403**, and **409** leave the previous number in place and are not success. Reloading the assembly host shows the saved whole number. This overlay does not save a decimal on an integer or number field, does not check a numeric range, and does not clear a number. A **float** field (`dataType` `float`) is edited on the assembled page as one decimal number. When the page has one matching node, that node is edited in place. Otherwise the overlay lists a number input. **Save fields** writes `1.5` through the same item field PUT with `dataType` `float` and does not change the other fields on the page. The assembled page shows `1.5` only after that save succeeds. Reloading the assembly host shows `1.5`. An integer field still rejects that decimal and keeps the previous whole number. Leaving the float unsaved, or **Cancel**, does not write. A non-numeric value is not saved, does not show **Fields saved**, and leaves the previous number. A **read-only** float field is not written. HTTP **400**, **403**, and **409** leave the previous number in place and are not success. A **required** number field cannot be saved blank. Deleting the number, or replacing it with only spaces, then **Save fields**, shows **This field is required.** and does not show **Fields saved**. The server is not called. Reloading the assembly host keeps the previous number. **Cancel** does not write the blank edit. A non-blank whole number on that required field still saves. HTTP **400**, **403**, and **409** on that save are not success and leave the previous number in place. This is not an optional clear. This is not the Content Editor host. A **date** field (`sys_CalendarSimple`, or `dataType` `date`, not `datetime`) is edited on the assembled page as one calendar date (`yyyy-MM-dd`). When the page has one matching node, that node shows a date input. Otherwise the overlay lists a date input. **Save fields** writes that one date through the same item field PUT with `dataType` `date` and does not change the other fields on the page. The assembled page shows the new date only after that save succeeds. Leaving the field unsaved, or **Cancel**, does not write. A blank date does not clear a stored date: emptying the date, then **Save fields**, does not show **Fields saved**, does not call the server, and leaves the previous date. A **required** date field cannot be saved blank. Emptying the date, or replacing it with only spaces, then **Save fields**, shows **This field is required.** and does not show **Fields saved**. The server is not called. Reloading the assembly host keeps the previous date. **Cancel** does not write the blank edit. A non-blank calendar date on that required field still saves. HTTP **400**, **403**, and **409** on that save are not success and leave the previous date in place. This is not an optional clear: an optional blank date still does not clear the stored date. A **read-only** date field is not written. HTTP **400**, **403**, and **409** leave the previous date in place and are not success. Reloading the assembly host shows the saved date. This overlay does not clear a calendar date, and is not the Content Editor host. A **datetime** field (`dataType` `datetime` or a timestamp control, not a calendar date) is edited on the assembled page as one date and time (`yyyy-MM-dd HH:mm:ss`). When the page has one matching node, that node shows a datetime input. Otherwise the overlay lists a datetime input. **Save fields** writes that one value through the same item field PUT with `dataType` `datetime` and does not change the other fields on the page. The assembled page shows the same date and time only after that save succeeds. Leaving the field unsaved, or **Cancel**, does not write. A **read-only** datetime field is not written. HTTP **400**, **403**, and **409** leave the previous date and time in place and are not success. Reloading the assembly host shows the saved date and time. A **required** datetime cannot be saved blank. Emptying the picker, then **Save fields**, shows **This field is required.** and does not show **Fields saved**. The server is not called. Reloading the assembly host keeps the previous date and time. **Cancel** does not write the blank edit. A non-blank date and time on that required field still saves. An **optional** datetime may be cleared: emptying the picker, then **Save fields**, writes a blank value and shows **Fields saved**. Reloading the assembly host shows the picker empty. A value that is not a date and time is not saved and does not show **Fields saved**. This is not a calendar-date field: a blank calendar date still does not clear. This is not the Content Editor host. If the assembled page has no mappable nodes, the overlay lists the editable fields so you can still edit them. A **keyword** field (control or field name containing `keyword`, including a keyword-named dropdown) is edited as a catalog choice. When the page has one matching node, that node shows a keyword picker. Otherwise the overlay lists the picker. The empty option is **Select a keyword**. A **required** keyword cannot be saved with no choice: choosing **Select a keyword**, then **Save fields**, shows **This field is required.** and does not show **Fields saved**. The server is not called. Reloading the assembly host keeps the previous choice. **Cancel** does not write the blank edit. A listed catalog choice still saves. HTTP **400**, **403**, and **409** on that save are not success and leave the previous choice in place. This is not an optional keyword clear. A keyword value that contains a NUL character is not saved. **Save fields** shows **That keyword contains a character that cannot be saved.** and does not call the server. Reloading the assembly host keeps the previous choice. **Cancel** does not write. A listed catalog choice still saves. HTTP **400**, **403**, and **409** on that save are not success and leave the previous choice in place. This does not change the required-blank keyword gate. **Save fields** writes the chosen catalog choice through the same item field PUT with `dataType` `keyword`, and does not change the other fields on the page. Leaving the field unsaved does not write. A **read-only** keyword field is not written. HTTP **400**, **403**, and **409** leave the previous choice in place and are not success. Reloading the assembly host shows the saved choice. A **yes-no** field (`sys_SingleCheckBox`, or `dataType` `boolean`) is edited as **Yes** or **No**. When the page has one matching node, that node shows a yes-no picker. Otherwise the overlay lists the picker. **Save fields** writes that one value through the same item field PUT with `dataType` `boolean` and does not change the other fields on the page. The assembled page shows the saved yes or no only after that save succeeds. Leaving the field unsaved, **Cancel**, or **Close**, does not write. A **read-only** yes-no field is not written. HTTP **400**, **403**, and **409** leave the previous yes or no in place and are not success. Reloading the assembly host shows the saved yes or no. A later slice refuses a yes-no NUL. This is not the Content Editor host. File, image, community, and table fields stay on the Content Editor. Selecting an inline rich-text region on the assembled page shows a floating formatting toolbar over the preview (bold, italic, underline, bulleted and numbered lists, link, clear formatting) for that region. The floating overlay never moves the assembled page, so the click that opens it cannot dismiss it. The toolbar keeps one Tab stop: **Left**/**Right** arrows move across its buttons, **Home**/**End** jump to the first/last control, and **Escape** closes it and returns focus to the region. **Apply link** wraps the region in the address from the toolbar link field; an unsafe address (for example a `javascript:` URL) shows an inline error and is not applied. **Clear formatting** keeps the readable text and drops the tags. Formatting applies to the region in place; **Save fields** writes that markup through the same item field PUT and reloading the assembly host shows the saved formatting. Selecting a snippet in a slot enables **Edit item**, which opens that dependent item in the React Content Editor host (`spa.jsp?entry=editor&contentId=…&mode=edit`) in a new window — not leftover `editAsset.jsp`, `itemassembly.html`, or a `view=editor` URL. The assembly workflow toolbar shows the page check-out owner (**Checked out to** _user_, or **Not checked out**) and the current workflow state. **Check Out** and **Check In** call the itemmanagement workflow endpoints (`GET /services/itemmanagement/workflow/checkOut/{id}` and `…/checkIn/{id}`), then reload the owner and state; **Refresh** reloads them without changing the item. Workflow trigger buttons call `GET /services/itemmanagement/workflow/transitionWithComments/{id}/{trigger}?comment=…` and reload the state after success. A trigger that requires a comment (built-in reject-style names or the transition response's `commentRequiredTriggers`) shows **Enter a comment for this workflow transition.** and does not call the server when the comment is blank; a comment that contains a NUL character shows **That transition comment contains a character that cannot be saved.** and is not sent. HTTP **400**, **403**, and **409** stay in the toolbar as errors and never claim the check-out, check-in, or transition succeeded. If the requested template is missing from the item's available list, Explorer shows that mismatch instead of silently using another template. A failed template catalog load is an error, not a hidden preview retry. Does not open leftover Active Assembly HTML (`variantlistwithslots.html` / `itemassembly.html`) or leftover Content Editor HTML. |
| **Compare** | Select a **page** row and choose **Compare** (the classic Compare action whose URL was `sys_Compare/compare.html`). Explorer opens the React **Assembly Compare** view in a new window (`spa.jsp?entry=assembly&mode=compare`) instead of the retired `cm/app/compare.jsp` htmldiff page. Pick **Revision 1** and **Revision 2** and the template; the view loads `GET /services/assembly/revision-compare?contentId=&templateId=&rev1=&rev2=`. The **Fields** tab lists each editable field with the value in both revisions and marks changed rows; **Show changed fields only** hides identical rows. The **Slots** tab lists each template slot for both revisions, in canvas order, and names added, removed, and moved snippets. The **Rendered** tab shows the assembler render of both revisions side by side (`/assembler/render` with `sys_revision`), so the operator can compare the assembled pages. **Swap revisions** reverses the pair. An item with fewer than two revisions says there is nothing to compare and does not call the compare API. HTTP **403**/`404` on compare stay in the view as an error — they are not shown as an empty diff. The template must be one of the item's available page/snippet templates; a requested template outside that list is reported and not silently replaced. Slots reflect the Active Assembly relationships stored for each revision, so a relationship config that does not use the owner revision shows the same slot contents on both sides. This is the assembly compare, not the Explorer **Revisions** panel field compare and not the editor host **Compare revisions**. |
| **Slot add / create / arrange** | Available when a **slot** is selected on the Active Assembly canvas (`GET /services/assembly/slot-relationships/canvas`). **Add** (AA **Add**, or Explorer **Slot Add** when that slot is selected) opens Content Browser. Confirming a page or asset adds the snippet through `POST /services/assembly/slot-relationships` (allowed snippet template from the slot). Cancel leaves the slot unchanged and does not post. Folder browse without a selected slot stays **Select a slot in Active Assembly first** — Explorer does not open leftover `variantlistwithslots.html` / `itemassembly.html`. **Create** (AA **Create**, or Explorer **Slot Create** when that slot is selected) opens a type / snippet-template / folder picker from the slot's allowed lists. Apply creates the item (`POST /services/itemmanagement/item/create`) and opens the React Content Editor (`spa.jsp?entry=editor`) — not leftover `editAsset.jsp` or Data Flow create HTML — then adds the new item through `POST /services/assembly/slot-relationships`. Cancel closes the picker and does not create or add. **Arrange** (AA **Move up** / **Move down** / **Change template** / **Remove**, or the matching Explorer **Arrange** / **Change Template** / **Move to Slot** actions) is available only when a **snippet** is selected in that slot. When the slot has two or more snippets, each snippet chip can also be dragged onto a sibling to reorder the slot; the drop posts `POST /services/assembly/slot-relationships/{id}/move` with `direction` `INDEX` and the drop position, refreshes the canvas, and keeps the moved snippet selected. **Move up** / **Move down** remain the keyboard equivalents and are always available for a selected snippet. A failed reorder stays on the canvas as a notice and leaves the previous order. Move reorders through `POST /services/assembly/slot-relationships/{id}/move`. Remove confirms, then deletes the relationship (`DELETE /services/assembly/slot-relationships/{id}`). Change template opens a slot + snippet-template picker; Apply writes `POST /services/assembly/slot-relationships/{id}/template-slot`. Cancel leaves the relationship unchanged. **Preview snippet** is available when the selected snippet has a snippet template: it resolves `GET /services/assembly/preview-location?contentId=&templateId=` for the snippet and its template and opens the assembler render in a new window (the classic per-row eye-icon shape — not an in-place frame). A selected snippet with no snippet template has the control disabled. A failed lookup stays on the canvas as a notice and opens nothing. Selecting only a slot (no snippet) shows **Select an item in the slot first**. Folder browse has no slot — Explorer does not invent Arrange actions from a folder and does not open leftover `itemassembly.html` / `variantlistwithslots.html`. Inline field edits use itemmanagement, not leftover Content Editor HTML. |
| **Active Assembly authoring depth** | Slot snippet chips show the snippet's **title and snippet template label** (for example `Spring Announcement (Callout snippet)`) instead of only the numeric item id; when the server cannot resolve a title or label the chip falls back to `Item <id>`. **Drag a snippet chip onto another slot chip** to move the snippet to that slot (it writes through the same Change template/slot endpoint with the snippet's current template and then selects the target slot); **drag onto a sibling snippet** still reorders within the slot, and **Move up** / **Move down** remain the keyboard equivalents. The **Preview only** toggle (header, next to **Close**) hides the inline edit outlines and mounted field inputs on the assembled preview and disables field **Save**/**Cancel**; choosing **Edit outlines** restores them exactly, and reloading or repainting the preview does not resurrect outlines while Preview Only is on. Field values are not changed by the toggle. **Clicking a slot or snippet marker on the assembled preview** selects that slot (and snippet) in the slot bar, so the author does not have to hunt for the matching chip first. |
| **Arrange** (Server actions toolbar + row context menu) | The **Arrange** dropdown on the Server actions toolbar lists **Move Up/Left**, **Move Down/Right**, **Change Template/Slot**, and **Remove from Slot** from the CMS action catalog (the same catalog that feeds the menu bar and context menu). The dropdown renders whenever the catalog carries the Arrange MENU parent — including the default explorer state with no row selected — and opens with mouse, **Enter**/**Space**, or **ArrowDown**/**ArrowUp**; **Escape** closes it and returns focus to the Arrange button. Without an Active Assembly slot snippet selected, the children render **disabled** (`aria-disabled`) with a tooltip naming what is missing — **Select a slot in Active Assembly first** when no slot is selected, **Select an item in the slot first** when a slot is selected but no snippet is — matching the classic desktop client, instead of calling the server. Disabled children stay focusable: arrow keys land on (not skip) them, roving tabindex keeps one tab stop, and screen readers hear the label plus the missing context; **Enter**/**Space** on a disabled child does nothing and leaves the menu open. With a snippet selected, every child enables: Move reorders through `POST /services/assembly/slot-relationships/{id}/move`, Remove confirms then deletes the relationship (`DELETE /services/assembly/slot-relationships/{id}`), and Change Template/Slot writes `POST /services/assembly/slot-relationships/{id}/template-slot`. The **row context menu** answers the same contract: its **Arrange** submenu children render **disabled** (`aria-disabled`) with the same tooltip and extended screen-reader label when no slot snippet is selected, stay focusable, and ignore activation — the **Arrange** parent itself stays enabled so the submenu stays discoverable. |

Do not bookmark or paste `../sys_cxSupport/…html` URLs from older Desktop Content Explorer
menus — they are not Explorer pages.

## Leftover Content Editor URLs (retired)

The React Content Editor is the only product editor (`spa.jsp?entry=editor` /
`/editor`). These leftover CM1 / Data Flow **UI** requestors are retired:

| Retired bookmark | What happens now |
|------------------|------------------|
| `editAsset.jsp` | Permanent redirect to the React editor host |
| `?view=editor` (including login return / `perc_linkback_id`) | Redirects to `spa.jsp?entry=editor` (with `contentId` when known) |
| `sys_action/checkoutedit.xml`, `sys_cxSupport/contenteditorurls.html` | Not used by Home, Explorer, TopNav, or login return |

The **Data Flow Server** remains platform I/O (lookups, stored actions, content-type
system definition). Do not treat those XML applications as a product editor UI. Desktop
Content Explorer is not an 8.2 client.

## Content Editor controls

The chrome-less React Content Editor (`spa.jsp?entry=editor` / `/editor`) maps
content-type **Control** names from `GET /services/contenttypes/{type}` onto widgets:

| Control / field | Widget | How it is saved |
|-----------------|--------|-----------------|
| `sys_EditBox` and other short text (`dataType` `text`, not long text and not HTML) | Text input with **Clear text** | Same fields API. Typing a new value in one single-line text field, then **Save**, writes that value. Reopening the item shows the new text only after that save succeeds. **Close** with the edit still unsaved asks first. **Cancel** stays on the form and does not call the server, so a reload still shows the previous text. HTTP **400**, **403**, and **409** from that save are not success, and a reload still shows the previous text. **Clear text** empties one optional single-line text field; **Save** writes that blank value. Reopening the item shows the field empty only after that save succeeds, and **Clear text** is hidden once the value is blank. **Clear text** alone does not write. **Close** with the clear still unsaved asks first. **Cancel** stays on the form and does not call the server, so a reload still shows the previous text. A required single-line text field cannot be cleared, and it cannot be saved blank: deleting the stored text, or replacing it with only spaces, then **Save**, stays on the form with **This field is required.** The field stays required, the server is not called, and reopening the item still shows the previous text. **Close** and then **Cancel** on that blank edit does not write. A non-blank value still saves. A value that contains a NUL character is rejected before save and shown on that row. **Save** stays on the form and does not claim success. The server is not called, and reopening the item still shows the previous text. **Close** and then **Cancel** on that edit does not write. An ordinary single-line value still saves. The long-text NUL refusal is unchanged. Clear uses the same refusal and does not claim success. HTTP **400** and **403** from the fields PUT are mapped onto the text field (when the error names it, or when it is the only single-line text field). HTTP **409** (newer revision) shows the stale revision message. None of those statuses is a successful save, and a reload still shows the previous text. **View** mode makes the input read-only, hides **Clear text**, and hides Save. |
| `sys_Table` (not a related-content table) | Editable grid: **Add row** / **Remove row**, one input per cell | Same fields API. An empty default grid saves as a blank string and does not drop other fields. A grid with columns or cell text saves as JSON `{"columns":["…"],"rows":[["…"]]}`. A value that is not that JSON stays one cell so older text is not discarded. A required table with no cell text does not save: the default empty grid, a blank row, whitespace-only cells, or column names whose cells are all blank. **Save** stays on the form with **This field is required.** and does not claim success. The field stays required, the server is not called, and reopening the item still shows the previous grid. **Close** and then **Cancel** on that empty edit does not write. A grid that still has cell text (and its columns) still saves. An optional empty grid still saves as a blank string. A cell whose text contains a NUL character does not save. **Save** stays on the form with **That table cell contains a character that cannot be saved.** and does not claim success. The server is not called, and reopening the item still shows the previous cell text. **Close** and then **Cancel** on that edit does not write. A normal cell value still saves. The required-empty-table refusal is unchanged. HTTP **400** from the fields PUT is not a successful save, and a reload still shows the previous cell text. **View** mode makes every cell read-only, hides Add row and Remove row, and hides Save. |
| `sys_TextArea`, or `sys_EditBox` when `dataType` is `maxtext` | Multi-line text with **Clear long text** | Same fields API. Line breaks are kept. **Clear long text** empties the box; **Save** writes that blank value. **Clear long text** alone does not. **Close** with the clear still unsaved asks first. **Cancel** stays on the form and does not call the server, so a reload still shows the previous text. A required long-text field cannot be cleared: Save stays on the form with **This field is required.** and does not claim success. A value that contains a NUL character is rejected before save and shown on that row. HTTP **400** and **403** from the fields PUT are mapped onto the long-text field (when the error names it, or when it is the only long-text field). HTTP **409** (newer revision) shows the stale revision message. None of those statuses is a successful save. **View** mode makes the box read-only, hides **Clear long text**, and hides Save. Template developers: on classic dialogs a `sys_TextArea` field becomes the CodeMirror source editor when the control sets the `codeeditor` parameter to `yes` (default `no`) — line numbers with a find/replace shortcut legend, unbalanced-markup gutter markers (red error, yellow warning) before save, and per-author **Dark mode** plus **A-**/**A+** font-size prefs that persist on that browser. `codeeditor_mode` selects `htmlmixed` (default; `html` is an alias) or `xml`; any other value falls back to `htmlmixed` so the pre-save markers keep working. The editor loads the npm-built `/sys_resources/codemirror/` bundle (CodeMirror 5, MIT-licensed, Dependabot-tracked — no Maven WebJar; see `modules/perc-common-ui-bundle/README.md`). |
| `sys_Number`, or `dataType` `integer`, `number`, or `float` | Number input with **Clear number** | Same fields API. A valid number is stored. A whole-number value that contains a NUL character is rejected before save and shown on that row. **Save** stays on the form with **That number contains a character that cannot be saved.** and does not claim success. The server is not called, and reopening the item still shows the previous whole number. **Close** and then **Cancel** on that edit does not write. An ordinary whole number still saves. A decimal (`float`) value that contains a NUL character is rejected before save and shown on that row. **Save** stays on the form with **That number contains a character that cannot be saved.** and does not claim success. The server is not called, and reopening the item still shows the previous decimal. **Close** and then **Cancel** on that edit does not write. An ordinary decimal still saves. Whole-number NUL is unchanged. **Clear number** empties the box; **Save** writes that blank value. **Clear number** alone does not. **Close** with the clear still unsaved asks first. **Cancel** stays on the form and does not call the server, so a reload still shows the previous number. A required number cannot be cleared, and it cannot be saved blank: deleting the stored number, or replacing it with only spaces, then **Save**, stays on the form with **This field is required.** The field stays required, the server is not called, and reopening the item still shows the previous number. **Close** and then **Cancel** on that blank edit does not write. A non-blank number inside the inclusive range still saves. Clear uses the same refusal and does not claim success. Non-numeric text is rejected before save and shown on that row. Inclusive `minimum` / `maximum` control properties (also `min` / `max`) reject a number below the minimum or above the maximum before save. **Save** stays on the form with **That number is outside the allowed range.** and does not claim success. The server is not called, and reopening the item still shows the previous number. **Close** and then **Cancel** on that out-of-range edit does not write. The minimum and the maximum themselves still save. An unbounded integer outside the signed 64-bit range is out of range. The PUT includes `dataType` plus any bounds; the server returns HTTP **400** and does not save. HTTP **400** and **403** are mapped onto the number field (when the error names it, or when it is the only number field). HTTP **409** (newer revision) shows the stale revision message. None of those statuses is a successful save. A `float` field accepts a decimal such as `1.5`. **Save** writes that decimal with `dataType` `float`. Reopening the item shows `1.5` only after that save succeeds. **Clear number** on an optional `float` field empties that box; **Save** writes a blank value with `dataType` `float`. Reopening the item shows the float empty and hides **Clear number** on that field. A sibling `integer` field on the same item keeps its previous whole number; this clear does not empty it. **Clear number** alone does not write. **Close** and then **Cancel** on that unsaved clear does not call the server, so a reload still shows the previous decimal. HTTP **400**, **403**, and **409** on that clear are not success, and a reload still shows the previous decimal. Clearing an optional whole number is unchanged. The same decimal on an `integer` or `number` field does not save: **Save** stays on the form with **Enter a valid number.** The server is not called, and reopening the item still shows the previous whole number. **Close** and then **Cancel** on an unsaved decimal does not write. HTTP **400**, **403**, and **409** on a decimal save are not success, and a reload still shows the previous number. An in-range whole number on an integer field still saves. **View** mode makes the input read-only, hides **Clear number**, and hides Save. |
| `sys_SingleCheckBox` (yes-no) | Yes/No picker with **Clear yes-no** | Same fields API. The PUT includes `dataType` `boolean` (aliases `yes-no` / `yesno`). Choosing **Yes** or **No**, then **Save**, writes that value. Other fields on the item stay. Reopening the item shows the saved yes or no only after that save succeeds. An invalid yes-no value (anything other than empty, **yes**, or **no**) returns HTTP **400** and does not write. **Close** with the edit still unsaved asks first. **Cancel** stays on the form and does not call the server, so a reload still shows the previous yes or no. A value that contains a NUL character is rejected before save and shown on that row. **Save** stays on the form with **That yes-no value contains a character that cannot be saved.** and does not claim success. The server is not called, and reopening the item still shows the previous yes or no. **Close** and then **Cancel** on that edit does not write. An ordinary **Yes** or **No** still saves. Whole-number NUL, decimal NUL, and keyword NUL are unchanged. A required yes-no field cannot be saved empty: **Clear yes-no**, choosing **Select yes or no**, or replacing the stored yes or no with only spaces, then **Save**, stays on the form with **This field is required.** The field stays required, the server is not called, and reopening the item still shows the previous yes or no. **Close** and then **Cancel** on that blank edit does not write. A catalog **Yes** or **No** still saves. Clearing an optional yes-no field is unchanged. HTTP **400** and **403** are mapped onto the yes-no field (when the error names it, or when it is the only yes-no field). HTTP **409** (newer revision) shows the stale revision message. None of those statuses is a successful save. **View** mode disables the picker, hides **Clear yes-no**, and hides Save. |
| Page link / managed link (`sys_PageLink`, `sys_ManagedLink`, `sys_link`, `sys_url`, `rxhyperlink`, or `dataType` `link`) | Link input with **Clear link** | Same fields API. The PUT sends `dataType` `link`. **Clear link** empties the box; **Save** writes that blank value and does not look up a target. **Clear link** alone does not. **Close** with the clear still unsaved asks first. **Cancel** stays on the form and does not call the server, so a reload still shows the previous link. A required link cannot be cleared, and it cannot be saved blank: **Clear link**, deleting the stored link, or replacing it with only spaces, then **Save**, stays on the form with **This field is required.** The field stays required, the server is not called, and reopening the item still shows the previous link. **Close** and then **Cancel** on that blank edit does not write. A non-blank link still saves. Clearing an optional link is unchanged. A value must be a content id, a hyphenated content GUID, or a site folder path (`//Sites/...` or `/Sites/...`). Anything else (including `javascript:` and `http` URLs) is rejected before save and shown on that row. A value that contains a NUL character is rejected before save and shown on that row. **Save** stays on the form with **That link contains a character that cannot be saved.** and does not claim success. The server is not called, and reopening the item still shows the previous link. **Close** and then **Cancel** on that edit does not write. A content id, a hyphenated content GUID, or a site folder path still saves. The invalid-link shape refusal is unchanged. HTTP **400**, **403**, and **404** are mapped onto the link field (when the error names it, or when it is the only link field). HTTP **409** (newer revision) shows the stale revision message. None of those statuses is a successful save. This control does not insert, remove, or reorder slot relationships. **View** mode makes the input read-only, hides **Clear link**, and hides Save. After a successful clear, reopening the item shows the field empty and hides **Clear link**. |
| `sys_tinymce`, `sys_TinyMCE`, `sys_EditLive`, HTML | Bundled TipTap editor with **Clear HTML**: a formatting toolbar (undo/redo, bold/italic/underline/strikethrough, text style (Paragraph, H1–H6), blockquote, alignment, bullet/numbered lists with indent/outdent, link/unlink, text/highlight color pickers with clear-styling and a bookmark dialog, inline code/code block, table insert with row/column add/remove, merge/split cells, and delete) that saves through the same fields API. Table structure edits — insert, row/column add/remove, delete — plus header-row and cell content persist through that same fields PUT and reload with zero drift (same rows, header row, and cell text). Table captions: the Tables group **Table caption** button opens a labelled dialog — **Enter** applies, **Escape** closes and returns focus to the button — that writes a real `<caption>` as the first child of the selected table; an empty caption removes it. Captions persist through that same fields PUT and reload with zero drift (#7448). Table properties: the Tables group **Table properties** button opens a labelled dialog — two checkboxes assign the header row (**First row is a header row**) and header column (**First column is a header column**), and a **Table summary** field names the table for screen readers — **Enter** in the summary field applies, **Escape** closes and returns focus to the button. Applying converts the first row to header cells with `scope="col"` and the first column to header cells with `scope="row"` (the corner cell follows the row), and stores the summary as the table accessible name; an empty summary removes it while the headers stay. Scope and summary persist through that same fields PUT and reload with zero drift (#7450). Pasting tables from Word or a spreadsheet lands as real tables: header rows stay header rows, merged cells keep their spans, Word metadata and unsafe markup are stripped, and a nested table stays a real nested table you can edit in place: clicking **Insert table** while the caret is inside a cell nests the new table in that cell, and pasting a table that already contains a nested table keeps the nesting (#7449). Row/column add/remove and the caption dialog apply to the innermost table holding the caret, and each nested table keeps its own caption. Undo/redo covers your typing since the last load, save, revert, or restore — programmatic refreshes reset the history instead of becoming an undo step, so undo never resurrects discarded edits. Below the formatting toolbar, a Percussion toolbar adds the ported first-party plugins: inline link, inline image, and inline template dialogs (same stored CMS slot attributes). The inline link and inline image dialogs include a **Browse** content picker: browse `/Sites` and `/Assets` or search CMS content, pick a page or asset, and the dialog fills the managed-link reference (same `sys_dependentid` / `sys_dependentvariantid` / `data-jcrpath` attributes the classic content browser wrote); typing an address directly still saves a manual/external link or image. Opening **Browse** moves keyboard focus into the picker, and **Escape** closes only the picker and returns focus to **Browse** (the link/image dialog stays open). An insert-HTML-fragment dialog, a global-variable picker (CMS table when the host provides it, manual name entry otherwise), a one-click more-link marker, and an HTML source view that writes back through the editor — source edits apply through the ProseMirror schema (Percussion markers preserved, unsafe markup dropped) and persist with **Save** through the same fields API (#7340; adversarial source-view payloads — script tags, inline event handlers, `javascript:` URLs entered alongside plugin markers — proven dropped on apply and absent from the PUT, #7342). Pasted Microsoft Word content is reduced to the pasted-content contract (basic inline styles, headings, links, plain tables; Word metadata and unsafe link addresses are dropped). Word bulleted and numbered paragraphs arrive as real bullet/numbered lists (nesting preserved, markers stripped), matching the legacy TinyMCE paste behavior. The `?engine=tinymce` escape hatch is removed: the editor always renders TipTap, and the URL param is ignored. The TipTap toolbar and Percussion dialogs follow the CMS session locale (the same locale as the rest of the UI); strings not yet translated for that locale appear in English. Classic template editing and the `sys_TextArea` code editor load their CodeMirror source editor from the TinyMCE-independent `/sys_resources/codemirror/` bundle (#5784), so they keep working after the TinyMCE packaging removal; the code editor shows line numbers plus a shortcut legend — **Ctrl-F** find, **Ctrl-G** / **Shift-Ctrl-G** find next/previous, **Shift-Ctrl-F** replace, **Shift-Ctrl-R** replace all (Mac: **Cmd-F** / **Cmd-G** / **Shift-Cmd-G** / **Cmd-Alt-F** / **Shift-Cmd-Alt-F**) (#6465); the code editor also flags unbalanced markup with gutter markers before save — red for errors (mismatched or stray closing tags), yellow for warnings (unclosed tags) — and hovering a marker shows the detail (#6466); the code editor also remembers each author's display choices — a **Dark mode** toggle and **A-** / **A+** font-size steppers beside the legend switch between the light theme and a dark theme and resize the editor text, and the choices persist across sessions on that browser (a fresh browser or cleared site data returns to the light theme at the default size; unavailable storage keeps the editor usable on its defaults) (#6467); the code editor highlights the field's configured `codeeditor_mode` and names it in a mode badge beside the legend — `htmlmixed` (default) or `xml`, with the historic `html` value kept as an alias of `htmlmixed`; any other configured value falls back to `htmlmixed` so the pre-save validation markers keep working (#6528); if the CodeMirror bundle cannot be loaded (blocked script or failed deploy), the field stays editable as plain text with a notice beside the legend and the Dark mode / font-size controls stay disabled until the bundle loads (#6902); the legend, mode badge, display controls, and editor notices follow the CMS session locale (strings not yet translated for that locale appear in English) (#6903); opening a dialog that contains the code editor does not move focus — the dialog keeps its natural initial focus and the editor takes focus when the author clicks or tabs into it (#6938); the retired `sys_tinymce` classic control no longer renders its editor — the TinyMCE 6.8.6 bundle that served it was removed in #5734, and the frozen control definition plus the `perc_tinymce_init` runtime template were removed from `sys_Templates.xsl` in #6637 (superseding the #5874 freeze). Stored content types that still reference `sys_tinymce` keep rendering through the TipTap mapping above, and the legacy `InlineLinkTitleField` setting keeps working through that mapping; the delivered form/comment widget packages already run the prebuilt TipTap bundle (see `developer/widget-editor`), so published sites make zero `sys_resources/tinymce` requests (#5901, #5854). Keyboard and screen-reader support (#6588): the formatting toolbar keeps a single Tab stop — **Left/Right** arrows move across the toolbar buttons, **Home/End** jump to the first/last control, and **Enter** or **Space** activates the focused button. The link editor opens as a labelled dialog: focus moves into the address field, **Enter** applies the link, and **Escape** closes the dialog and returns focus to the **Link** button. Inside a table, **Tab** moves to the next cell and **Shift+Tab** to the previous cell (#7394: full row-major order across every cell with focus staying inside the editor while tabbing; a keyboard cell-range selection — **Shift+Arrow** at the cell edge — shows a visible blue selected-cell highlight so spanned cells are never caret-only; each **Tab**/**Shift+Tab** stop additionally paints the same blue highlight on the landed cell (#7403), so caret stops are never caret-only either; the **Tables** toolbar group stays reachable by arrow keys from inside a table, and the header row renders native header cells so screen readers announce row/column position). The toolbar announces its name ("Formatting toolbar") and every button announces its pressed state, following the CMS session locale. Named toolbar groups (#6589): the nine formatting groups announce translated names — History, Text formatting, Color, Style, Text alignment, Lists, Links, Code, Tables. The Percussion toolbar keeps its own single Tab stop with the same **Left/Right/Home/End** movement, and each of its six dialogs (inline link, inline image, inline template, insert HTML, global variable, HTML source) opens as a labelled dialog: focus moves into the first field and **Escape** closes the dialog returning focus to the invoking button. Full TinyMCE packaging removal landed in #5734: no `sys_resources/tinymce` or `rx_resources/tinymce` tree ships anymore (upgrades delete the stale shipped `sys_resources/tinymce` tree; customer `rx_resources/tinymce` overrides stay preserved by the installer backup). | Same fields API — HTML string. **Clear HTML** empties the body; **Save** writes that blank value. **Clear HTML** alone does not. **Close** with the clear still unsaved asks first. **Cancel** stays on the form and does not call the server, so a reload still shows the previous HTML. A required HTML field cannot be cleared, and it cannot be saved blank: **Clear HTML**, deleting the stored HTML, or replacing it with only spaces, then **Save**, stays on the form with **This field is required.** The field stays required, the server is not called, and reopening the item still shows the previous HTML. **Close** and then **Cancel** on that blank edit does not write. A non-blank HTML value still saves. Clearing an optional HTML field is unchanged. Script tags, inline event handlers, and `javascript:` URLs are rejected before save. **Save** stays on the form with **That HTML contains script or event markup that cannot be saved.** and does not claim success. The server is not called, and reopening the item still shows the previous HTML. **Close** and then **Cancel** on that unsafe edit does not write. Ordinary HTML (including a non-blank required value) still saves. A value that contains a NUL character is rejected before save and shown on that row. **Save** stays on the form with **That HTML contains a character that cannot be saved.** and does not claim success. The server is not called, and reopening the item still shows the previous HTML. **Close** and then **Cancel** on that edit does not write. An ordinary HTML value still saves. With the default TipTap surface the same NUL refusal applies: the TipTap surface renders the stored text, **Save** stays on the form with **That HTML contains a character that cannot be saved.**, the server is not called, and reopening the item still shows the previous HTML. The unsafe-HTML refusal and the long-text NUL refusal are unchanged. HTTP **400** and **403** are mapped onto the HTML field (when the error names it, or when it is the only HTML field). HTTP **409** (newer revision) shows the stale revision message. None of those statuses is a successful save. **View** mode makes the body read-only, hides **Clear HTML**, and hides Save. |
| Keyword-named dropdowns | Keyword picker with **Clear keyword** | Same fields API — selected choice value. The empty option is **Select a keyword**. **Clear keyword** selects that empty option; on an optional keyword, **Save** writes the blank value. **Clear keyword** alone does not. **Close** with the clear still unsaved asks first. **Cancel** stays on the form and does not call the server, so a reload still shows the previous choice. A required keyword cannot be saved with no choice: **Clear keyword**, or choosing **Select a keyword**, then **Save**, stays on the form with **This field is required.** The field stays required, the server is not called, and reopening the item still shows the previous choice. **Close** and then **Cancel** on that blank edit does not write. A listed catalog choice still saves. Clearing an optional keyword is unchanged. A value that contains a NUL character is rejected before save and shown on that row. **Save** stays on the form with **That keyword contains a character that cannot be saved.** and does not claim success. The server is not called, and reopening the item still shows the previous choice. **Close** and then **Cancel** on that edit does not write. The required-empty keyword refusal is unchanged. A value that is not in the loaded catalog is rejected before save. **Save** stays on the form, the error names that field (for example **Keywords**), and the server is not called. Choosing a catalog choice after that error still saves. HTTP **400** and **403** are mapped onto the keyword field (when the error names it, or when it is the only keyword field). HTTP **409** (newer revision) shows the stale revision message. None of those statuses is a successful save. **View** mode makes the picker read-only, hides **Clear keyword**, and hides Save. |
| `sys_DropDownSingle`, `sys_RadioButtons`, `sys_ListBox` (single-choice) | Single-choice picker hydrated from the field choice catalog (`GET /services/contenttypes/{type}/fields/{field}/controlProperties`, CD-07) with **Clear choice** | Same fields API — the selected choice value. A dropdown renders a picker, radio buttons render a native radio group, and a list box renders a sized picker. The empty option is **Select a choice**. **Clear choice** selects that empty option; on an optional field, **Save** writes the blank value. **Clear choice** alone does not. **Close** with the clear still unsaved asks first. **Cancel** stays on the form and does not call the server, so a reload still shows the previous choice. A required field cannot be saved with no choice: **Clear choice**, or choosing **Select a choice**, then **Save**, stays on the form with **This field is required.** The field stays required, the server is not called, and reopening the item still shows the previous choice. **Close** and then **Cancel** on that blank edit does not write. A listed catalog choice still saves. Clearing an optional field is unchanged. A field with no choice catalog falls back to a plain text input so the stored value stays editable. A value that contains a NUL character is rejected before save and shown on that row. **Save** stays on the form with **That choice contains a character that cannot be saved.** and does not claim success. The server is not called, and reopening the item still shows the previous choice. **Close** and then **Cancel** on that edit does not write. A value that is not in the loaded catalog is rejected before save. **Save** stays on the form, the error names that field, and the server is not called. Choosing a catalog choice after that error still saves. HTTP **400** and **403** are mapped onto the field (when the error names it, or when it is the only choice field). HTTP **409** (newer revision) shows the stale revision message. None of those statuses is a successful save. **View** mode makes the picker read-only, hides **Clear choice**, and hides Save. |
| `sys_DropDownMultiple`, `sys_CheckBoxGroup` (multi-choice, including `sys_ListBoxMulti`) | Multi-choice picker hydrated from the field choice catalog (`GET /services/contenttypes/{type}/fields/{field}/controlProperties`, CD-07) with **Clear choice** | Same fields API — selected values travel as one newline-joined string and the server stores every value (no truncation to the first choice). A multi dropdown renders a multi-select picker, and a check-box group renders native checkboxes. **Clear choice** clears every selection; on an optional field, **Save** writes the blank value. **Clear choice** alone does not. **Close** with the clear still unsaved asks first. **Cancel** stays on the form and does not call the server, so a reload still shows the previous selections. A required field cannot be saved with no selection: **Clear choice**, then **Save**, stays on the form with **This field is required.** The field stays required, the server is not called, and reopening the item still shows the previous selections. **Close** and then **Cancel** on that blank edit does not write. Listed catalog choices still save, and a stored value outside the catalog stays visible instead of being dropped. A field with no choice catalog falls back to a one-value-per-line text box (exactly the wire format) so stored values stay editable. A value that contains a NUL character is rejected before save and shown on that row. **Save** stays on the form with **That choice contains a character that cannot be saved.** and does not claim success. The server is not called, and reopening the item still shows the previous selections. **Close** and then **Cancel** on that edit does not write. A selection that is not in the loaded catalog is rejected before save. **Save** stays on the form, the error names that field, and the server is not called. Choosing catalog choices after that error still saves. HTTP **400** and **403** are mapped onto the field (when the error names it, or when it is the only choice field). HTTP **409** (newer revision) shows the stale revision message. None of those statuses is a successful save. **View** mode makes the picker read-only, hides **Clear choice**, and hides Save. |
| `sys_communityid` | Community picker | Same fields API. The list is `GET /services/communities/find`. Saving writes the selected community id; reopening the item shows that id. The empty option (**Select a community**) clears an optional community (`CONTENTSTATUS.COMMUNITYID` is unassigned). **Save** writes that empty value; reopening the item shows the empty option. Choosing the empty option alone does not. **Close** with the clear still unsaved asks first. **Cancel** stays on the form and does not call the server, so a reload still shows the previous community. A required community cannot be saved empty: choosing **Select a community**, then **Save**, stays on the form with **This field is required.** and does not claim success. The field stays required, the server is not called, and reopening the item still shows the previous community. **Close** and then **Cancel** on that empty edit does not write. A listed catalog community still saves. Clearing an optional community is unchanged. A value that contains a NUL character is rejected before save and shown on that row. **Save** stays on the form with **That community contains a character that cannot be saved.** and does not claim success. The server is not called, and reopening the item still shows the previous community. **Close** and then **Cancel** on that edit does not write. The required-empty community refusal is unchanged. The picker sets `aria-required` when the content type marks the community required, and `aria-invalid` while that required-field error is showing. HTTP **400** and **403** are mapped onto the community field (when the error names it, or when it is the only community field). HTTP **409** (newer revision, or the community row could not be saved) shows the stale revision message. A failed community-row save leaves the previous community in place, so reopening the item does not show the empty option. None of those statuses is a successful save. **View** mode, a checkout held by someone else, and a read-only community control disable the picker and hide Save. |
| `sys_File` / file asset fields | File upload, replace, and **Clear** | `PUT /services/itemmanagement/item/binary/{id}/{field}` (multipart `file`) uploads or replaces the file. Choosing a new non-image file when one is already stored, then **Save**, replaces that file on the same path. After the save the field reloads and shows the new file name. **Close** and then **Cancel** on the unsaved-changes prompt does not call the server, so the stored file stays the previous file. An empty file selection does not replace the file. **Clear** then **Save** on an optional file calls `DELETE` on that same path and removes the stored file; **Clear** alone does not. A required file with nothing stored and nothing chosen does not save: **Save** stays on the form with **This field is required.** and does not call the server. **Clear** then **Save** on a required file that already has a file stays on the form with **This field is required.** and does not remove the stored file. The field stays required. Reopening the item still shows the previous file. **Close** and then **Cancel** on that clear does not write. Choosing a non-image file still saves. Clearing an optional file is unchanged. A stored file name that contains a NUL character is refused before the save: **Save** stays on the form with **That file name contains a character that cannot be saved.** and does not call the server. The file is not replaced and reopening the item still shows the previous file. A file name with a NUL is refused the same way. An ordinary file name still saves. Leaving the editor without save keeps the stored file. The item must be checked out to you. **View** mode disables the file input and hides **Clear**. HTTP **400** (invalid field), **403** (not allowed / checked out to someone else), **409**, and **413** (file too large, 50 MiB) stay on that field — they are not a successful replace or save. |
| Image controls (`sys_webImageFX`, `img`, names containing `image`) | Image upload with local preview and **Clear** | Same binary PUT. **Clear** then **Save** on an optional image calls `DELETE` on that same path and removes the stored image; **Clear** alone does not. Choosing a new image when one is already stored, then **Save**, replaces that file (`PUT` the same binary path). After the save the field reloads and shows the new file name. **Close** and then **Cancel** on the unsaved-changes prompt does not call the server, so the stored image stays the previous file. An empty file selection does not replace the image. A required image with nothing stored and nothing chosen does not save: **Save** stays on the form with **This field is required.** and does not call the server. **Clear** then **Save** on a required image that already has a file stays on the form with **This field is required.** and does not claim the image was removed. The field stays required. Reopening the item still shows the previous image. **Close** and then **Cancel** on that clear does not write. Choosing an image still saves. Clearing an optional image is unchanged. A stored image name that contains a NUL character is refused before the save: **Save** stays on the form with **That image name contains a character that cannot be saved.** and does not call the server. The image is not replaced and reopening the item still shows the previous image. A picked image file name with a NUL is refused the same way. An ordinary image name still saves. The payload must be an image (`image/*` MIME or a known image extension). Non-image files return HTTP **400**. Each image row also shows an **Alternative text** input (same row, so the row label covers it). The alt text saves through the same item field PUT as a `<field>_alt` text entry: content types that define that sibling field store it and reopening the item shows the stored alt, while types without the sibling keep their existing behavior and ignore the entry. A blank or whitespace-only alt on a **required** image stays on the form with **This field is required.** (named on that image row in the field-error summary) and does not call the server; reopening the item still shows the previous alt. A non-blank alt on a required image still saves, and an optional image with a blank alt is unchanged. **Close** and then **Cancel** on an alt edit does not write. HTTP **400** on that save is not success and keeps the typed alt. **View** mode disables the file input and hides **Clear**. HTTP **400**, **403**, **409**, and **413** stay on that field — they are not a successful replace. |
| `sys_CalendarSimple` and other date controls | Date picker (`type=date`) with **Clear date** | Same fields API — `yyyy-MM-dd`. **Clear date** then **Save** writes a blank value on an optional date. **Clear date** alone does not. A required date cannot be cleared, and it cannot be saved blank: **Clear date**, or emptying the picker, then **Save**, stays on the form with **This field is required.** The field stays required, the server is not called, and reopening the item still shows the previous date. **Close** and then **Cancel** on that blank edit does not write. A non-blank date still saves. A date value that contains a NUL character is rejected before save and shown on that row. **Save** stays on the form with **That date contains a character that cannot be saved.** and does not claim success. The server is not called, and reopening the item still shows the previous date. **Close** and then **Cancel** on that edit does not write. The required-blank date refusal is unchanged. HTTP **400**, **403**, and **409** on a valid date save are not success. **View** mode disables the picker, hides **Clear date**, and hides Save. |
| Datetime / timestamp controls (`dataType` datetime) | Date-time picker (`type=datetime-local`) with **Clear date** | Same fields API — `yyyy-MM-dd HH:mm:ss`. Setting a date and time, then **Save**, writes that value. Reopening the item shows the same date and time. **Clear date** on a datetime that already has a time empties the picker; **Save** writes a blank value on an optional datetime. Reopening the item shows the picker empty and hides **Clear date**. **Clear date** alone does not. **Close** with the clear still unsaved asks first. **Cancel** does not call the server, so a reload still shows the previous date and time. A required datetime cannot be cleared, and it cannot be saved blank: **Clear date**, or emptying the picker, then **Save**, stays on the form with **This field is required.** The field stays required, the server is not called, and reopening the item still shows the previous date and time. **Close** and then **Cancel** on that blank edit does not write. A non-blank date and time still saves. Clearing an optional datetime is unchanged. A datetime value that contains a NUL character is rejected before save and shown on that row. **Save** stays on the form with **That date and time contains a character that cannot be saved.** and does not claim success. The server is not called, and reopening the item still shows the previous date and time. **Close** and then **Cancel** on that edit does not write. The required-blank datetime refusal is unchanged. HTTP **400**, **403**, and **409** on an optional clear are not success and do not claim the field was cleared. **View** mode disables the picker, hides **Clear date**, and hides Save. |

Date and datetime widgets are **not** free-text boxes. Setting a datetime-local
value and **Save** writes `yyyy-MM-dd HH:mm:ss` on
`PUT /services/itemmanagement/item/fields/{id}`. Reopening the item shows the
same date and time. **Close** (or another leave) with that change still unsaved
asks first. **Cancel** stays on the form and does not call the server, so a
reload still shows the previous date and time. **Clear date** empties an
optional date or datetime. **Save** persists that blank on the same PUT;
reopening the item shows the picker empty and hides **Clear date**. **Close**
with the clear still unsaved asks first. **Cancel** does not call the server,
so a reload still shows the previous date or date and time. A required date or datetime cannot
be saved blank: Save stays on the form with **This field is required.** and
does not claim success. For a required date, that refusal leaves the stored date in place:
reopening the item still shows the previous date, **Close** then **Cancel** does not write,
and a non-blank date still saves. Optional date clear is unchanged.
A date value that contains a NUL character is blocked before PUT and shown
on that row (`That date contains a character that cannot be saved.`).
The required-blank date refusal is unchanged. The datetime NUL refusal is unchanged.
For a required datetime, that refusal leaves the stored date and time in place:
reopening the item still shows the previous date and time, **Close** then **Cancel** does not write,
and a non-blank date and time still saves. While that required error is showing, the picker
stays blank. A preview-frame load does not put the previous date and time back into the
picker until the author cancels or reopens the item. Optional datetime clear is unchanged.
A datetime value that contains a NUL character is blocked before PUT and shown
on that row (`That date and time contains a character that cannot be saved.`).
The required-blank datetime refusal is unchanged. A value the host cannot parse is blocked before PUT and
shown on that row (`Enter a valid date.`). HTTP **400** and **403** from the
fields PUT are mapped onto that date or datetime when the error names it, or
when it is the only date or datetime field. HTTP **409** (newer revision) shows
the stale revision message. None of those statuses is a successful save. That
includes **Clear date** on a datetime that already has a time: HTTP **400**,
**403**, and **409** do not claim the field was cleared, and a reload still
shows the previous date and time. In
**View** mode the pickers are read-only (disabled), **Clear date** is hidden
even when the datetime has a value,
and Save is hidden.

Save stays on itemmanagement (`PUT /services/itemmanagement/item/fields/{id}`).
The GET/PUT field payload includes a **revision** (CMS tip). The editor header
shows that id as **Revision** after the item loads. A successful save replaces
the badge with the revision returned by the PUT. A successful check-in reloads
fields and updates the badge when that GET returns a new id. If the payload has
no revision, or the id is blank or not a positive integer, the badge is hidden
— the host does not show `0` or another stand-in. HTTP **403** and **404** on
load clear the item and do not invent a revision. Saving from the
React Content Editor sends that revision. If the item was saved again in the
meantime, the PUT returns HTTP **409** and the host shows **This item was
saved with a newer revision. Reload and try again.** — 409 is not treated as
success. Validation errors (empty required fields, HTTP **400**) stay on the
form as before. When the save is blocked with invalid fields, the
host also shows one error summary above the form listing each invalid field —
the summary aggregates every failing validation kind (required, invalid
format, range, NUL, catalog) into that single banner, with the save-region
message naming the first failing kind; choosing a summary entry moves focus
to that field row — for rich-text rows
focus lands inside the editor body, not on the row label or toolbar. Each
invalid control also names its inline error text through `aria-describedby`,
so screen readers announce the message as that field's description; valid
rows carry no description reference. HTTP **400** and
**403** errors the host maps onto named fields appear in that summary too.
A successful save clears the summary. The per-field summary entries also
survive a browser reload: when a save is blocked, the host keeps that
item's error anchors on that browser tab, so reloading re-shows the same
summary entries and returns focus to the first invalid field without
calling the server. Editing a field drops its stored anchor, and a
successful save, revert, draft restore, or revision restore clears them.
While editing, the host also checks each field against the server shortly
after typing pauses (`POST /services/itemmanagement/item/fields/validate/{id}`
with that field's name, value, and data type). The check is advisory and
never saves: a rejection (for example a number outside its allowed range,
or a link whose target does not exist) appears on the same inline message
and in the same error summary as save-time errors, without moving focus,
and a corrected value clears it. A check that cannot reach the server is
dropped silently — saving remains the source of truth. Starting a save, a
successful save, or a stale-revision conflict cancels pending checks so a
late response cannot overwrite the save result.
After a successful fields PUT the host
reloads the item (`GET /services/itemmanagement/item/fields/{id}`) so the
form shows the stored values. When that refresh fails, the host keeps the
truthful **Saved** indicator and shows a save-region notice that the latest
values could not be reloaded, with **Retry** to reload the same item; a
repeated failure keeps the notice instead of claiming a fresh load. HTTP
**400**, **403**, and **409** from the PUT itself are unchanged: no success
is claimed and no reload is attempted. Active Assembly field saves that omit `revision` (or send `0`)
are not stale-checked.
**Check Out** and **Check In** on the editor host call public REST
`POST /rest/editor/items/{id}/checkout` and `POST /rest/editor/items/{id}/checkin`.
**Check In** asks for an optional revision comment first. **Cancel** leaves the
item checked out and does not call the server. Leave the comment blank to check
in with no `comment` parameter, or enter one to send `?comment=` on that POST.
A comment that contains a NUL character is refused before
`POST /rest/editor/items/{id}/checkin`. The item stays checked out, and the host
shows **That check-in comment contains a character that cannot be saved.**
HTTP **400**, **403**, and **409** from that check-in are not success: the item
stays checked out to you. The comment prompt does not lock the form, so
confirming re-checks required fields first: emptying a required field after
the prompt opens still blocks the check-in (no request is sent, that field
shows **This field is required.**, and focus moves to its row), and the typed
comment is kept for the next confirm.
When the item is **not** checked out to you, the host is **view-only** (fields
read-only; Save and Check In hidden). Use **Check Out** to take the lock. HTTP
**403** (not allowed) and **409** (checked out to someone else) are shown as
errors — they are not treated as success. When another user holds the lock,
the host also shows a locked warning that names that holder, and the
**Force Check-in** steal confirm names the holder too, so the operator knows
who loses the checkout before editing proceeds. **Cancel** on that confirm
does not call the server and keeps the named lock. HTTP **403** (not allowed)
and **409** (no longer checked out) from the force check-in keep the named
lock and claim no success — the holder line, the locked warning, and
**Force Check-in** stay, while Save and Check In stay hidden. Use **Show revisions** to open the
restore-prior-revision panel: the host lists revisions plus workflow comments
(`GET /services/itemmanagement/item/revisions/{id}`). Pick a revision and
**Restore prior revision** to call
`GET /services/itemmanagement/item/restoreRevision/{revisionGuid}`; the editor
**reloads fields** from `GET /services/itemmanagement/item/fields/{id}` after
a successful restore. HTTP **403** (not allowed to restore) and **404** (item
or revision not found) are errors in the panel — they are not treated as
success. In that same panel, **Compare revisions** reads
`GET /services/itemmanagement/item/compare/{id}/{rev1}/{rev2}` and lists each
field’s older value, newer value, and whether it changed. While the compare
loads, the panel shows a **Comparing…** status. **Show changed fields only**
hides the unchanged rows, and **Show word-level changes** (on by default)
marks added and removed words inside each changed cell so long text fields
read as an inline diff instead of two full values to eyeball — a
single-word substitution refines to the changed characters (`grey` versus
`gray` marks just the `e` and the `a`); multi-word rewrites keep
word-level marks. Long unchanged stretches inside a changed cell collapse
to an ellipsis with a per-cell **Show N unchanged words** toggle that names
the hidden count (**Escape** collapses it again). Unchecking it
falls back to the plain older and newer values. **Previous change** and
**Next change** step keyboard focus through the changed rows in table order,
and a live status announces the position (for example
`Change 1 of 2: sys_title`); both buttons are keyboard-operable and clamp at
the first and last change. Each changed row offers **Use older value** and
**Use newer value**, which copy that revision’s value for that one field into
the open draft — nothing is written until **Save** — and the copied-value
notice names the source revision (for example `sys_title (revision #4)`);
keyboard focus moves to the results and then to that notice. The same revision, or a history with
fewer than two revisions, does not show a diff. A compare with no field rows
says the revisions have no field differences. HTTP **403** and **404** on
compare are errors, as is a failure to load the revision list. The restore
panel is shown in **Edit** mode only.  **Required** fields (content-type
`required` flag or occurrence `required` / `oneOrMore` from
`GET /services/contenttypes/{type}`) show a marker on the field row. Saving with
an empty required field keeps the form on screen and shows an inline error on
that row — the host does not PUT a partial save. Keyboard focus moves to the
first invalid row (form order) and that row is scrolled into view — on a
rich-text row focus lands inside the editor body. The inline
error text stays, and the invalid control names it through `aria-describedby`.
A successful save does not move focus. HTTP **400** from
`PUT /services/itemmanagement/item/fields/{id}` is mapped onto the named field
when the error body includes that field (`errorData`, `field`, `fieldName`, or a
quoted name in the message). When that 400 names a field, focus moves to that
row the same way. **Check In** is blocked while required fields are
still empty. In **Edit** mode the host also shows a
**Workflow** region: the current state name and buttons for each allowed transition
from `GET /services/itemmanagement/workflow/getTransitions/{id}`. Enter an optional
**Transition comment**, then choose a trigger. The host calls
`GET /services/itemmanagement/workflow/transitionWithComments/{id}/{trigger}`
(with `?comment=` when the comment is non-empty). A comment that contains a NUL
character is refused before that call. The state name stays the same, and the
host shows **That transition comment contains a character that cannot be saved.**
A blank comment on a trigger that does not require one still runs. The
required-comment gate is unchanged. Triggers that are not in the
loaded allowlist are not shown and cannot run. Which triggers require a comment
comes from the workflow design plus the built-in reject-style names:
`getTransitions` returns a `commentRequiredTriggers` list, and the host blocks
those triggers until the comment field is filled — for example a workflow that
marks **Approve** as comment-required blocks **Approve** with an empty comment,
while an unlisted, non-reject trigger still runs. The reject-style names
(**Reject**, **Return**, **Disapprove**, **Decline**, and **Send Back**) always
require a comment, even when the server list does not name them. When a
comment-required trigger is blocked for a missing or unsavable comment, the host
marks the **Transition comment** box as invalid and links it to the inline
message, and focus moves into the box so keyboard and screen-reader users land
where the fix goes; a successful transition clears that marking with the
message. The same region has **Ad-hoc assignees**: type a user
name and **Add assignee**. When `getTransitions` lists that trigger in
`assigneeRequiredTriggers` (the destination state has ad-hoc assignment enabled),
choosing the trigger opens a confirm. **Cancel** does not call the server.
**Run transition** with nobody chosen does not call the server and does not change
the state name. Confirming one or more names calls the same
`transitionWithComments` route with `adhocAssignees` set to those names separated
by commas (and `comment` when the comment is not empty). A transition that does
not need assignees still runs immediately with the comment only, unless assignees
were already chosen — then those names are sent on the same request. The state
name and **Workflow transition completed** change only after the call succeeds.
When that successful transition carried ad-hoc assignees, the host also shows
**Delegated to {names}** naming those assignees; a transition without assignees
shows only **Workflow transition completed**. HTTP **400**, **403**, and **409**
show neither notice and the state name stays. In **Edit** mode the header also
has a **Show delegation** toggle that reads the item's current assignees
(`GET /services/itemmanagement/workflow/assignees/{id}`) and replaces them
(`POST /services/itemmanagement/workflow/assignees/{id}`) without running a
transition: opening the toggle shows **Currently assigned** names the loaded delegation (or nobody when
the list is empty), **Add assignee** stages a typed user name, and
**Save assignees** writes the staged list. A successful save shows
**Assignees updated** and reloads the section from the server, so the current
row names the persisted assignees; an empty staged list clears the delegation.
**Cancel** restores the staged list from the loaded delegation and sends
nothing. An assignee name with a character that cannot be saved is refused
before the request, and saving an unchanged list sends no request. HTTP
**400** (rejected names — including a name no eligible workflow role accepts:
a name lands on every ad-hoc role it is a member of, otherwise on every
anonymous role, otherwise **Save assignees** is refused naming that user),
**403** (the author has neither assignee nor admin rights on the item), and **409** (the item's current state allows no
delegation, or another user holds the checkout) stay on the section as an
error — the staged names are kept and **Assignees updated** is not shown. When
the assignees load fails, the section shows a load notice with **Retry**
instead of a silent empty row; **Retry** reloads the same item's delegation,
a repeated failure keeps the notice, and a successful reload clears it and
shows the names. After a successful save the section keeps the saved names
even when the following reload is refused (for example after delegating away
your own assignment) — only the initial load shows the load notice. **View** mode shows no delegation toggle and loads no
assignees.
HTTP **400**, **403**, and **409** stay on the confirm (or on the workflow region)
and are not success. **View** mode does not load or run transitions. When the
transition list (`getTransitions`) or the workflow catalog (`allowedWorkflows`)
fails to load, the **Workflow** region shows a load notice with **Retry**
instead of the empty hint, so a load failure is not mistaken for "no
transitions allowed". **Retry** reloads the same item's lists; a repeated
failure keeps the notice instead of claiming the triggers loaded, and a
successful reload clears it and shows the triggers. In **Edit** mode the
header also shows a quick **Approve** / **Reject** bar when the loaded
allowlist names those transitions — one click opens a comment dialog that
runs the same `transitionWithComments` route as the region buttons without
scrolling to them. **Reject** (and any trigger the workflow marks
comment-required, including a comment-required **Approve**) blocks **Approve**
/ **Reject** until the dialog comment is filled; a NUL comment never runs.
**Cancel** calls nothing. A blank comment on an optional-comment **Approve**
still runs. HTTP **400**, **403**, and **409** stay on the dialog as an error
and are not success; the dialog stays open so the comment can be fixed.
Success closes the dialog and shows **Item approved** / **Item rejected** in
the header, then reloads the transition list like a region run. A trigger
that needs ad-hoc assignees carries the typed comment into the region flow
and opens the assignee confirm instead of running from the dialog. When the
allowlist names neither an Approve-style nor a reject-style trigger, the bar
is hidden rather than showing dead buttons.

In **Edit** mode the host also shows **Publish now** for the already-open **page** or
**asset** so authors do not need to bounce to Explorer solely to publish. **Publish now**
opens a confirm dialog (**Publish now — Publish this item now?**). Confirm
demand-publishes (`GET /services/sitemanage/publish/page/{id}`
or `/resource/{id}` — same URLs as Explorer **Publish Now**) and closes the dialog with
**Publish started.** **Cancel** closes the dialog and does not call the server. HTTP 200 with
application-level `FORBIDDEN`, `BADCONFIG`, `NOSTAGING_SERVERS`, or `INVALID` is a
failure: the dialog shows the server warning and does not treat the job as started.
HTTP **400** (the request was rejected), **403** (publish not allowed), and **409**
(the item cannot be published right now) stay on the dialog — they are not success,
the dialog stays open, and the item stays open. Keyboard: opening the dialog moves
focus to **Cancel**, **Tab** cycles between **Cancel** and **Publish** without leaving
the dialog, **Escape** cancels and returns focus to **Publish now**, and a successful
publish returns focus there as well. A server failure is announced in the dialog and
linked from the **Publish** button for assistive tech. Dialog strings resolve through
the TMX catalog (`perc.ui.editor@…`).
**View** and **Promote** stay read-only (no Publish now). Templates and other
non-page/non-asset types stay unavailable. Does not open the demand-publish servlet.

In **Edit** mode the same page or asset also has **Schedule**. The host loads
the current dates (`GET /services/itemmanagement/item/getitemdates/{id}`) and
opens the schedule dialog (publish start, removal end, optional comments).
**Cancel** closes the dialog and does not post. A publish date after the
removal date, or the same instant for both, stays on the form and does not
post. A comment that contains a NUL character stays on the form and does not
post. The host shows **That schedule comment contains a character that cannot
be saved.** Opening **Schedule** again shows the previous start date, removal
date, and comment. A normal comment (up to 500 characters) still saves with
the dates. **Save** posts `{ ItemDates: { itemId, startDate, endDate, comments } }`
to `POST /services/itemmanagement/item/setitemdates`. Opening **Schedule**
again shows the saved dates. HTTP **400**, **403**, and **409**, and HTTP 200
with application-level `FORBIDDEN`, `BADCONFIG`, or `INVALID`, keep the dialog
open and do not show **Schedule saved.** **View** mode has no **Schedule** control.
Explorer and PublishingShell keep their own schedule editors.

In **Edit** mode the same host shows **Approve for incremental** for the already-open item.
**Approve** asks **Approve this page or asset onto the incremental publish queue?**
Confirm posts
`POST /services/sitemanage/publish/incremental/explorer/{contentId}/approve`
(the Explorer incremental-queue approve, not a second queue API). The host shows
**Approved onto the incremental queue** only after HTTP 204. **Cancel** does not
call the server. A template or other item that is not a page or asset stays on
the confirm with an error and is not marked approved. HTTP **400** (invalid id,
not on a site, or the transition was rejected), **403** (publish not allowed),
and **409** (shared assets or the item state blocked approval) stay on the
confirm and do not show **Approved**. **View** and **Promote** have no
**Approve for incremental** control. This is not remove from the queue, not
**Publish now**, not **Stage**, and not **Schedule**. **Unapprove from
incremental** is a separate control. Folders are not edited in this host.

In **Edit** mode the same host shows **Unapprove from incremental** for the
already-open item. **Unapprove** asks **Remove approval from this page or asset
on the incremental publish queue?** Confirm posts
`POST /services/sitemanage/publish/incremental/explorer/{contentId}/unapprove`
(the Explorer incremental-queue unapprove, not a second queue API). The host
shows **Unapproved from the incremental queue** and clears **Approved onto the
incremental queue** only after that call succeeds. **Cancel** does not call the
server. A template, folder, or other item that is not a page or asset stays on
the confirm with an error and does not call the server. HTTP **400** (invalid
id or the transition was rejected), **403** (publish not allowed), and **409**
(the item state blocked unapprove) stay on the confirm, leave **Approved** in
place, and do not show **Unapproved**. **View** and **Promote** have no
**Unapprove from incremental** control. This is not approve, not remove from
the queue, not **Publish now**, not **Stage**, and not **Schedule**.

The host also lists **Related content** for the open item. Slot relationships
come from `GET /services/assembly/slot-relationships/canvas?ownerId=` and inline
/ local dependents from
`GET /Rhythmyx/rest/content-explorer/relationships/{itemId}/local`. An empty
list is shown as **No related content for this item.** HTTP **403** on the list
is an explicit **not allowed** message — not a blank panel.

In **Edit** mode, when the canvas has at least one slot, the host shows
**Insert existing item**. Choose the slot, enter the id of an item that already
exists, and insert. The host calls
`POST /services/assembly/slot-relationships` with the owner, dependent, slot,
and the snippet template from the canvas (or from an item already in that slot).
HTTP **400** (bad id or slot), **403** (not allowed), and **404** (item or slot
not found) stay on the panel as errors — they are not treated as a successful
insert and the list is not cleared. **View** and **Promote** do not show the
insert form.

**Pick from folder** (same insert form) lists children of a folder path
(`GET /services/pathmanagement/path/folder/…`, default `/Sites`). Open a
folder row to list that path. Choose a **page** or **asset** and **Use this
item** — that content id is written into the existing item id field. Insert
still posts `POST /services/assembly/slot-relationships` with that id.
**Cancel** closes the picker and does not insert and does not change an id
already typed. Folder rows and rows with no content id cannot be used.
Listing **403** stays in the picker. Typing an id is still allowed.

**New related item** (same insert form) creates a brand-new item and attaches
it without leaving the editor. Choose the content type and the destination
folder, optionally give it a name, and **Create and attach**. The host calls
`POST /services/itemmanagement/item/create` and then
`POST /services/assembly/slot-relationships` for the new id on the selected
slot, and reloads the list like a picked insert. **Cancel** closes the dialog
and creates and attaches nothing. A failed create — an empty type or folder,
an invalid name or folder, HTTP **400** (not valid for this type or folder),
**403** (not allowed to create here), or **409** (that name already exists in
the folder) — stays on the panel as an error: the open item draft is
untouched and no relation is recorded. When the item is created but the
attach fails, the panel says so and the new item is left unattached.
**View** and **Promote** do not show **New related item**.

**Bulk attach** (same insert form) attaches several existing items at once.
Open it, list a folder, tick one or more pages or assets, and **Attach
selected**. The host posts `POST /services/assembly/slot-relationships` for
each picked id on the selected slot — one call per item — and then shows a
report: **Attached {attached}, skipped {skipped}, failed {failed}.** with one
row per item. Repeats of the same pick are deduped with a **Skipped (already
picked)** row, not extra calls. HTTP **400** (not valid), **403** (not
allowed), **404** (item or slot not found), and **409** (already attached)
stay **Failed** rows in the report — none of them counts as attached, and a
failed item does not stop the remaining picks. **Cancel** closes the dialog
and posts nothing. **View** and **Promote** do not show **Bulk attach**.

In **Edit** mode each slot row that has an Active Assembly relationship id shows
**Remove**. The host calls
`DELETE /services/assembly/slot-relationships/{relationshipId}` and reloads the
list. HTTP **403** (not allowed) and **404** (relationship not found) stay on
the panel — the row is not dropped and the call is not treated as success.
Inline local links that have no relationship id are listed but have no Remove
control. **View** and **Promote** do not show Remove.

In **Edit** mode, when a slot has two or more Active Assembly relationships,
each row that is not already first shows **Move up** and each row that is not
already last shows **Move down**. The host calls
`POST /services/assembly/slot-relationships/{relationshipId}/move` with
`direction` `UP` or `DOWN`, then reloads the canvas. The new order is the order
returned by that reload. HTTP **403** (not allowed), **404** (relationship not
found), and **409** (the item is not checked out to you) stay on the panel —
the list is not reordered and the call is not treated as success. A single
item in a slot has no move controls. Inline local links are not reordered.
**View** and **Promote** do not show Move up or Move down. This does not
insert or remove associations and does not save numeric or link fields.

Each related row that has a content id shows **Open**. That opens
`spa.jsp?entry=editor` for that id in a reserved editor window (the same
editor window helper as other editor launches). **Edit** mode opens the
related item in edit. **View** and **Promote** open it in view, not edit.
A row with no content id has no **Open** control and cannot be opened.
Open does not insert, remove, or reorder the association.

Each slot row that has a snippet template also shows **Preview snippet**. That
resolves `GET /services/assembly/preview-location?contentId=&templateId=` for
the row's item and its snippet template and shows the assembler render in the
Content Explorer quick-preview drawer (with **Open in new tab** as the popup
fallback; other hosts keep the per-row eye-icon window). Inline local links and
slot rows with no snippet template have no **Preview snippet** control. A
failed lookup stays on the related panel and opens nothing.

In **Edit** mode each slot row that has an Active Assembly relationship id also
shows **Change template**. The host loads allowed snippet templates from
`GET /services/assembly/slot-relationships/allowed-templates?slotId=` and, on
**Apply**, calls
`POST /services/assembly/slot-relationships/{relationshipId}/template-slot`
with the **same slot** and the chosen snippet template. **Cancel** closes the
dialog and does not post. HTTP **400** (template not allowed), **403** (not
allowed), and **404** (relationship or template not found) stay on the related
panel — the list is not treated as updated. Inline local links have no
**Change template** control. **View** and **Promote** do not show it. This
does not insert, remove, or reorder the association, and it does not change
the page template of the open item.

In **Edit** mode each slot row that has an Active Assembly relationship id
and a snippet template also shows **Move to slot**. That opens the same
destination-slot picker as Explorer **Move to Slot**: the dialog lists the
other slots on the page (the row's current slot is not offered). On **Apply**
the host calls
`POST /services/assembly/slot-relationships/{relationshipId}/template-slot`
with the **destination slot** and the row's current snippet template — the
template stays, only the slot changes. **Cancel** closes the dialog and does
not post. HTTP **400** (move not allowed), **403** (not allowed), and
**404** (relationship not found) stay on the related panel — the list is not
treated as moved. Inline local links and slot rows with no snippet template
have no **Move to slot** control. **View** and **Promote** do not show it.
This does not change the snippet template (the separate **Change template**
control still does that on the same slot) and does not reorder within a
slot.

**Escape** closes any of the five related-content dialogs — **Pick from
folder**, **New related item**, **Bulk attach**, **Change template**, and **Move to slot** —
without posting, the same as **Cancel**, and keyboard focus returns to the
button that opened the dialog. **Escape** while a dialog is busy (loading or
applying) does nothing; use the dialog's own **Cancel** once it is idle.

**Preview** is available in **View** and **Edit** for the already-open **page**
or **asset** so authors do not need to bounce to Explorer solely to preview.
It uses the same assembled preview as Explorer **Preview**: pages open Page
Management render (`GET /services/pagemanagement/render/page/{id}`); assets
open the asset view URL (`GET /services/assetmanagement/asset/assetViewUrl/{id}`)
and then that URL. Preview is always the **last saved revision**. Unsaved field
edits are not assembled — if the form is dirty, the host confirms **Preview the
last saved revision? Unsaved edits are not included.** Cancel leaves the editor
unchanged and does not open a window. HTTP **403** (forbidden) and **404**
(unknown id) are failures: the host shows the error and does not treat preview
as opened. **Promote** does not show Preview. Does not open leftover Content
Editor HTML or an Active Assembly overlay.

The same host shows a **Preview template** list when Preview is available.
**Current template** is the default and keeps the assembled preview above
(Page Management render for a page). Choosing another allowed template
reloads that preview from `GET /services/assembly/preview-location`
(`contentId` and `templateId`) into the preview frame. That choice does
**not** change the saved page template (the separate page-template control
still does that on save). A location that is not an assembler render URL is
an error on the panel. Unsaved edits are still not assembled.

In **Edit** mode the host also shows **New copy** and **Promotable version** for the
already-open item (same REST as Explorer **New Copy** / **Promotable Version**).
Confirm, then `POST /services/itemmanagement/item/newCopy/{id}` or
`…/promotableVersion/{id}`. After a successful `ItemCopyResult` the host opens the
new `itemId` in this editor (edit mode). HTTP **403** (forbidden) and **404**
(unknown id) are errors on the host — they are not treated as success and do not
change the open item. Cancel confirm does not POST. **View** and **Promote** do
not show these actions.

In **Edit** mode the host also shows **Copy to folder** for the already-open item.
This is not **New copy** (same-folder itemmanagement `newCopy`). The author picks
a destination folder. Cancel closes the picker and does not create a copy.
Confirm posts public REST `POST /rest/folders/copy/item` (`CopyFolderItemRequest`:
the item's current path and `targetFolderPath`). The copy is created in the
chosen folder. The public response is a status, not a new content id, so the
host stays on the **original** item and shows that the copy landed in that
folder. HTTP **400** (blank or invalid destination), **403** (not allowed), and
**404** (item or destination missing) are errors on the host — they are not
treated as success. HTTP **409** (the destination folder already holds an item
with this name) and **403** keep the destination picker open with a named
error that includes the destination folder — the host stays on the
**original** item and shows no success notice. Cancel closes the picker,
copies nothing, and returns keyboard focus to **Copy to folder**. **View** and
**Promote** do not show **Copy to folder**.

In **Edit** mode the host also shows **Rename** and a **Listing name** field for
the already-open item. The name starts as the item's `sys_title`. Submit posts
public REST `POST /rest/folders/rename/item` (`RenameFolderItemRequest`: the
item's current path and `newName`). The item stays in the same folder. After a
successful rename the host reloads the item and shows the new listing name.
A name that contains a NUL character does not rename: that request is not sent,
**Renamed** is not shown, and reloading the item still shows the previous listing
name. A normal name still renames and reloads that name. A blank name, or a name
that contains `/` or `\`, still does not rename. HTTP **400** (invalid request),
**403** (not allowed), and **404** (item not found) are errors on the host — they
are not treated as success and the previous name stays. **View** and **Promote** do
not show Rename. This does not move the item or change folder membership.

In **Edit** mode the host also shows **Move to folder** for the already-open
item. The author picks a destination folder (cancel closes the picker and does
not move). Confirm posts public REST `POST /rest/folders/move/item`
(`MoveFolderItem`: the item's current path and `targetFolderPath`). The editor
stays on the **same content id**. The item is listed in the destination folder
and is no longer in the source folder. Choosing the folder the item is already
in does not post. HTTP **403** (not allowed), **404** (item or destination
missing), and **409** (name already in the destination, or the target is not a
folder) are errors on the host — they are not treated as a successful move.
**View** and **Promote** do not show **Move to folder**. This is not a folder-node
move, recycle, or copy.

In **Edit** mode the host also shows **Recycle** for the already-open **item**
(not a folder). Confirm, then the host looks up the item
(`GET /services/pathmanagement/path/item/id/{id}`) and recycles that path with
`DELETE /rest/folders/item/{path}` — the same public REST call Explorer uses to
recycle a page, file, or asset. After success the host **leaves edit mode**
on the same step as the recycled confirmation: the content id, the edit form,
and **Recycle** are gone together, and the address drops that item from edit
mode. Cancel does not call delete.
A folder path is refused and is not deleted. HTTP **403** (not allowed),
**404** (item or path not found), and **409** (in use or checked out) stay on
the host as errors — they are not treated as success and the item stays open.
The error names the open item and the failure kind (for example `This item was
not found. (Home)`), and keyboard focus moves to the error so screen-reader
and keyboard users land on what just failed.
**View** and **Promote** do not show Recycle. This is not Explorer **Empty
recycle bin** or a permanent purge.

A content-type field marked **read-only** (`readOnly` on
`GET /services/contenttypes/{type}`) cannot be edited in **Edit**. The control
stays read-only and **Clear** stays hidden. Saving a different field still
succeeds. That fields PUT omits the read-only field, so a client edit is never
sent and the stored value is left unchanged. Reopening the item shows the
previous read-only value. **Close** and then **Cancel** does not write. HTTP
**400**, **403**, and **409** are not success and do not change the read-only
value. This is the content-type flag, not **View** mode (every field is already
read-only there). File and image widgets are unchanged.

The host does not request leftover Content Editor HTML (`checkoutedit.xml`,
`contenteditorurls.html`, `?view=editor`).

### TipTap toolbar: legacy `rx_default_config` mapping (#7561)

The formatting toolbar above ports the retired TinyMCE default config
(`rx_default_config.json`, removed with the TinyMCE 6.8.6 vendoring in
#5734) to the bundled TipTap editor. Operators migrating a customized
TinyMCE toolbar find the matching control here:

| Legacy `rx_default_config` entry | TipTap control | Notes |
|---|---|---|
| `undo` `redo` (`restoredraft` group) | **Undo** / **Redo** | History covers typing since the last load, save, revert, or restore; programmatic refreshes reset history instead of becoming an undo step. There is no draft-restore dialog — the React host has no autosave drafts. |
| `styleselect` | Style select (**Paragraph**, **H1**–**H6**) | Full TinyMCE block-format depth; preformatted text stays on the **Code block** control. |
| `bold` `italic` `strikethrough` `blockquote` | **Bold** / **Italic** / **Underline** / **Strikethrough** / **Blockquote** | Underline, strikethrough, and blockquote are explicit buttons on the TipTap toolbar. |
| `alignleft` `aligncenter` `alignright` `alignjustify` | Alignment group (left, center, right, justify) | Same four alignments, stored as paragraph `text-align`. |
| `bullist` `numlist` `outdent` `indent` | Lists group (bullet, numbered, outdent, indent) | Pasted Microsoft Word list paragraphs (`MsoListParagraph` / `mso-list` runs) arrive as real bullet/numbered lists with nesting preserved and markers stripped. |
| `link` `unlink` | **Link** dialog / **Unlink** | The dialog applies an address to the selection; an empty address removes the link. `javascript:` addresses are refused. A link stacks on inline code (and other marks) like TinyMCE allowed; a range the schema cannot link (for example inside a code block) keeps the dialog open on the error instead of a silent no-op Apply (#7681). |
| `fontcolor` `backcolor` | **Text color** / **Highlight color** pickers, **Clear text styling** | Stored as allow-listed `<span style="color: …">` / `background-color` runs on one span (safe classes and font styling ride along); styled spans round-trip through save/reload with zero drift (#8397). Unsafe style declarations (`url(...)`, `expression(...)`, layout properties) are dropped on load while the text is kept, and script/event markup stays blocked by the save guard. **Clear text styling** removes the span styling from the selection. |
| `anchor` plugin | **Bookmark** dialog | An empty caret inserts an empty `<a name="…" id="…">`; a text selection wraps the bookmark around it. Reopening **Bookmark** inside a bookmark renames it; leaving the name empty removes it. On the edit surface, an empty bookmark shows an ⚓ badge that appears and disappears live as text is typed into or deleted from the bookmark; the badge never appears in saved HTML (#8458). Typed `#id` fragment links keep working in the **Link** dialog (#8397). |
| `image` | Percussion inline-image dialog | **Browse** picks a CMS page/asset (managed reference) or a typed address saves a manual/external image. |
| `codesample` plugin | **Inline code** / **Code block** | Inline code stacks with links and other marks (`<a href><code>…</code></a>` round-trips with zero drift); code blocks take no marks. |
| `table` plugin | Tables group: **Insert table**, add/remove row/column, **Merge cells** / **Split cell**, **Delete table**, **Table caption**, **Table properties** | Caption writes a real `<caption>`; properties assign header row/column (`scope`) plus a table summary name. Merge arms on a multi-cell selection, split arms inside a spanned cell. Pasted Word/spreadsheet tables land as real tables (header rows, merged spans, nested tables kept). |
| `paste_word_valid_elements`, `paste_data_images` | Word-paste sanitizer | Pasted Word content is reduced to the pasted-content contract (basic inline styles, headings, links, lists, plain tables); Word metadata, unsafe markup, and unsafe link addresses are dropped. Pasted data images are kept. |
| `menubar` (`edit insert view format table tools`) | Dropped | The React host renders toolbar groups only — there is no menu bar. |
| `valid_elements: *[*]` | Dropped, replaced by sanitizer + save guard | Script tags, inline event handlers, and `javascript:` URLs are blocked before save; HTTP **400** from the fields PUT maps onto the HTML field. |

### TipTap editor: first-party plugin ports (#7562)

The retired TinyMCE plugins below were first-party Percussion plugins, not
entries in the default toolbar config, so they have no row in the mapping
above. Each is ported to a control on the Percussion toolbar below the
formatting toolbar. Every port emits the same stored attribute shape the
classic dialog persisted, so content stays interchangeable between engines
and already-stored HTML keeps working without a migration:

| Classic TinyMCE plugin | TipTap control | Stored shape |
|---|---|---|
| `percadvlink` (advanced link) | Percussion toolbar **Insert inline link** | `<a href>` with `rxinlineslot="103"`, `inlinetype="rxhyperlink"`, `sys_dependentid` / `sys_dependentvariantid` / `data-jcrpath` when picked through **Browse**, plus `title` / `target`. Typing an address saves a manual/external link. |
| `percadvimage` (advanced image) | Percussion toolbar **Insert inline image** | `<img src>` with `rxinlineslot="104"`, `inlinetype="rximage"`, managed attributes when picked through **Browse**; width / height / alignment / decorative-alt controls match the advanced dialog. |
| `rxinline` (inline link / image / template) | **Insert inline link**, **Insert inline image**, **Insert inline template** | Same slot/type shapes as above; inline templates persist `rxinlineslot="105"`, `inlinetype="rxvariant"` with the link text kept as `rxselectedtext` for broken-link cleanup. **Browse** in the template dialog picks a CMS page/asset, loads its allowed snippet templates, and stores the managed reference (`sys_dependentid` for the picked item, `sys_dependentvariantid` for the chosen snippet template, `data-jcrpath`); typing a path saves a manual template with no managed reference. |
| `percglobalvariables` | Percussion toolbar **Insert global variable** | `<span class="perc-global-variable-marker" title="NAME">value</span>` (the save-time span form). The picker lists the CMS table when the host provides it; in the standalone editor it loads the table from `GET /services/metadatamanagement/metadata/percglobalvariables` (`percglobalvariables` metadata key) and shows an explicit error with manual-name fallback when that endpoint fails. |
| `percmorelink` | Percussion toolbar **Insert more link** (one click, no dialog) | Empty `<span class="perc-blog-more-link">` (self-closed on disk; the editor shows an uneditable "More" badge). |
| `rxinserthtml` | Percussion toolbar **Insert HTML fragment** dialog | Raw fragment inserted through the schema; the save-side HTML checks still reject script / event markup before anything persists. |
| CodeMirror source view | Percussion toolbar **View HTML source** | Plain-text panel (no CodeMirror dependency) showing the live schema HTML. Applying writes back through the schema — Percussion markers are preserved, unsafe markup is dropped — and persists with **Save** through the same fields API. Edits round-trip: reopening the panel reads the live schema HTML back with markers intact, and self-closed on-disk marker forms are prepared before parsing so trailing content survives the write-back (#7830). |

### TipTap editor language (session locale)

The formatting toolbar, the Percussion plugin dialogs, the address/path
placeholder hints, and the more-link edit-time badge all render in the CMS
session locale: the editor host loads the `perc.ui.*` TMX catalog for the
signed-in user's locale before the bundle, so German, French, and other
shipped locales see translated toolbar names, dialog labels, option lists,
and hints. The more-link badge text and its screen-reader name ship
translated in every shipped locale (#7949 back-fill of the #7694 residual
chrome); the styled-span color/bookmark chrome (Color group, text and
highlight pickers, clear-styling, bookmark dialog) also ships translated in
every shipped locale (#8457 back-fill of the #8397 keys); the address/path
placeholders stay English in every locale by
design because they are locale-invariant identifiers (a URL-scheme example
and literal CMS path roots), not prose. Other keys with no translation in
that locale fall back to English — the editor never shows a raw catalog key
or a blank label. Operators add coverage for a new locale by adding `<tuv>`
segments to the matching `perc.ui.editor@…` entries in the `CmsUi.tmx` catalog; no editor code change
is needed for the new strings to appear.

### TipTap editor accessibility statement (#7781)

The bundled TipTap rich-text editor is tested against a **WCAG 2.2 AA**
bar: every automated gate asserts zero serious/critical axe violations,
and the keyboard contract below is proven both headlessly (Vitest) and
against a live CMS (Playwright on the H2 QA cell). There is **no VPAT**
for the editor: TipTap/ProseMirror is a third-party headless component
with no vendor conformance report, so this page plus the evidence matrix
below is the conformance record we own — re-verified whenever the editor
surface changes.

Keyboard map (same in every session locale):

| Where | Keys | Result |
|---|---|---|
| Formatting toolbar / Percussion toolbar | **Tab** | Enters each toolbar exactly once (roving tabindex: one Tab stop per toolbar), then moves into the editor body; **Shift+Tab** walks back out through the same stops |
| Formatting toolbar / Percussion toolbar | **Left/Right**, **Home/End** | Move across the toolbar buttons (disabled controls are skipped); **Enter** or **Space** activates the focused button. Caret keys inside an open dialog keep their native text behavior and never move toolbar focus |
| Link, bookmark, caption, table-properties, and all six Percussion dialogs | **Enter** applies, **Escape** closes and returns focus to the invoking button | Opening a dialog moves focus into its first field |
| **Browse** content picker (inside the inline link/image dialogs) | **Enter** opens, arrows/**Tab** move across folders, hits, and controls, **Enter** picks, **Escape** closes only the picker and returns focus to **Browse** | The host link/image dialog stays open |
| Tables | **Tab** / **Shift+Tab** | Move to the next/previous cell in row-major order; the landed cell carries a visible selected-cell highlight. Header rows render native header cells (with `scope` plus an optional table summary name), so screen readers announce row/column position |
| Editor-surface shortcuts (#7862) | **Ctrl+Shift+L** / **Ctrl+Shift+I** / **Ctrl+Shift+T** / **Ctrl+Shift+H** (pressed while the caret is in the editor body) | Open the inline link, inline image, inline template, and insert-HTML dialogs respectively — the same panels as their Percussion-toolbar buttons. Each trigger advertises its shortcut via `aria-keyshortcuts`, so screen readers announce it on the button |

Screen-reader behavior: toolbars announce their names ("Formatting
toolbar", "Percussion content") and every button announces its pressed or
expanded state; validation failures announce twice over existing wiring —
the save-blocked summary region and each inline row error are live alerts,
invalid controls name themselves invalid and point at the live message
with `aria-describedby`, and choosing a summary entry (or a blocked save)
moves focus into the invalid field, including the TipTap editable body.
Editor-surface shortcuts need no help page to discover: the inline link,
inline image, inline template, and insert-HTML triggers advertise
**Ctrl+Shift+L/I/T/H** through `aria-keyshortcuts` (#7862), and the
read-only body announces as a read-only textbox with the same label as
the editing view.

Evidence matrix (re-run on editor-surface changes):

| Claim | Vitest (headless) | Playwright (live H2 CMS) |
|---|---|---|
| Zero serious/critical violations at WCAG 2.2 AA | `TipTapEditorChrome.a11y.test.tsx` (picker + invalid-widget + full-chrome gates) plus the `TipTapToolbar.a11y` / `TipTapPercussionBar.a11y` gates | `editor-host-tiptap-editor-chrome-a11y.spec.js` (picker open) and `editor-host-tiptap-a11y.spec.js` (widget surface) |
| Keyboard-only toolbar/picker flows | `TipTapEditorChrome.a11y.test.tsx` (browse, search, and pick through focus + activation; no pointer-only targets) | `editor-host-tiptap-editor-chrome-a11y.spec.js` (focus + **Enter** managed-link pick, **Tab** chrome walk) |
| Screen-reader announcements | `TipTapEditorChrome.a11y.test.tsx` (invalid-host `aria-invalid`/`aria-describedby` wiring, summary entry order, jump-to-body focus) | `editor-host-tiptap-editor-chrome-a11y.spec.js` (summary `role="alert"` smoke, entry jumps into the TipTap body) plus `editor-host-field-error-summary-tiptap-jump.spec.js` |
| Focus order with editor chrome | `TipTapEditorChrome.a11y.test.tsx` (parity toolbar → Percussion bar → body, one Tab stop per toolbar) | `editor-host-tiptap-editor-chrome-a11y.spec.js` (**Tab**/**Shift+Tab** walk) |
| Percussion plugin dialogs keyboard + screen-reader contract | `TipTapPercussionBar.a11y.test.tsx` (`it.each` over all six dialogs: labelled `role="dialog"`, focus-in, **Escape** focus-return, caret-key isolation, picker focus contract) | `editor-host-tiptap-perc-dialogs-a11y.spec.js` (#7820: per-dialog label/focus-in/**Tab**/**Escape** legs for inline image, inline template, insert HTML, global variable, and HTML source — inline link already legged in `editor-host-tiptap-a11y.spec.js`) plus the WCAG 2.2 AA axe gate with the image dialog open |
| Host shortcuts + read-only screen-reader pass (#7862) | `TipTapHostKeyboardSr.a11y.test.tsx` (full + read-only host WCAG 2.2 AA gates, `aria-keyshortcuts` on all four shortcut triggers, shortcut-open with focus-in and **Escape** focus-return, modifier guard, read-only textbox announcement, one-Tab-stop-per-toolbar host order) | `editor-host-tiptap-host-keyboard-sr-a11y.spec.js` (host WCAG 2.2 AA gate, `aria-keyshortcuts` attributes live, **Ctrl+Shift+L** opens with focus-in and **Escape** focus-return, **Tab**/**Shift+Tab** chrome walk, zero console/page errors) |

## Sites list and Create Site

Under the tree root **Sites** you see traditional site folders available to your community
(sample sites after a demo-sites install, plus any sites you create). The tree label and
the list **Name** column show the **site name** (for example `Corporate_Investments`
or `Corporate Investments`), not an internal identifier. Expand **Sites** and
select a sample site to browse FastForward folders and pages (About…, Files, Images,
and the site NavTree).

To create a new Site from Explorer:

1. Choose **Content → Create Site** (available without selecting an existing site).
2. On **Site type**, choose **Traditional**, **Page**, or **Virtual**.
3. Complete the remaining steps (name/description; managed navigation only for Traditional/Page;
   page template only for Page; optional Git root on Virtual confirm).
4. On success, Explorer navigates to `/Sites/<new-site-name>`.
   HTTP 400 (invalid name / existing NavTree) and HTTP 403 (no permission) stay on the wizard with mapped error chrome.

**Virtual** create does not show managed navigation or a page template. If you supply a Git
root path, the wizard PUTs the existing `VirtualSiteProperties` envelope after create.
Otherwise finish source settings on **Developer → Sites**. See
[Sites & content structure](id:admin-sites) and [Virtual Sites](id:developer-virtual-sites).

Related Content menu commands:

- **Create Site** — new Traditional, Page, or Virtual Site (no site context required)
- **Site Copy** / **Subfolder Copy** — copy workflows when a site or folder is in context

### Site Copy

**Content → Site Copy** opens when a site folder is in context (you are inside a site
under **Sites**). With no site in context, Explorer shows the hint **Open a site
under Sites to copy it.** instead of the wizard. It does not create an empty site
(**Create Site** does that) and it does not copy a single subfolder
(**Subfolder Copy** does that).

The wizard runs **Step 1–4 of 4**: Source site → Target site →
Confirm → Progress. **Next** stays disabled while the source or target name is
blank, **Back** returns to the previous step, and **Submit** appears only on the
Progress step.

| Step | What you enter |
|------|----------------|
| Source site | Prefilled from the open site. You can change the name before continuing |
| Target site | New site name, plus a **Target folder** path (defaults to `/`). An asset-folder path is sent only when it is not blank or `/` |
| Confirm | Review source and target before submitting |
| Run | Posts `POST /services/sitemanage/site/copy` with a `SiteCopyRequest` body (`srcSite`, `copySite`, optional `assetFolder`) |

> Site Copy always copies the **whole site** — all content, workflows, and
> templates. There is no step to narrow the copy to selected workflows or
> templates: an earlier wizard collected **Workflows (or \*)** /
> **Templates (or \*)** values and echoed them on Confirm, but never sent
> them to the server, so the step was removed rather than silently
> ignored (#8706).

| Result | What Explorer shows |
|--------|---------------------|
| HTTP 200 | **Site copy completed** and the new site name. The folder list refreshes |
| HTTP 400 | The request was rejected (missing source, unknown source site, or an invalid target name). The wizard stays on the progress step; this is not success |
| HTTP 403 | You are not allowed to copy a site |
| HTTP 409 | The target name already exists, or another site copy is already in progress |

Cancel resets the wizard. A copy that is still running blocks a second copy of the same server until it finishes.
- **Search** — same Search panel as **View → Search**

### Subfolder Copy

**Content → Subfolder Copy** opens a wizard overlay when a folder is in context
(the current tree folder, or a selected folder row). Source path is prefilled from
that folder. With no folder in context, Explorer shows the hint **Open a folder
to copy it to another location.** instead of the wizard.

The wizard runs **Step 1–4 of 4**: Source folder → Target folder → Confirm →
Progress, and on success it reports **Subfolder copy completed**.

| Control | Behavior |
|---------|----------|
| **Next** | Advance to the next step (source → target → confirm → progress). Next stays disabled while the source or target path is blank, does not copy, and does not require the typed source path to exist on the server; a missing fixture path such as `/Sites/Demo/Home` is not a server error |
| **Back** | Return to the previous step. The overlay stays open |
| **Cancel** | Close the wizard without copying. Cancel is **not** Back — it does not reset to step 1 while leaving the overlay up |
| **Escape** | Same as Cancel: dismiss without submitting |
| Tree or list item | Selecting another folder or item closes the wizard without submitting |
| Click outside the wizard | Also dismisses without submitting |

After Cancel, Escape, item-click, or click-away, focus returns to the Explorer
**Content** menu so you can continue working in the shell. The wizard does not
POST a folder copy until you reach the last step and choose **Submit**.

**Submit** copies the selected folder subtree into the destination
(`POST /Rhythmyx/rest/folders/copy/folder`, `CopyFolderItemRequest` with
`itemPath` + `targetFolderPath`). It does not copy a whole Site and
it does not delete the source folder. On success, Explorer opens the
destination so the copied folder is listed there. Failures stay on the wizard:

| HTTP | Meaning |
|------|---------|
| 400 | Source or destination path is missing |
| 403 | You do not have permission to copy the folder |
| 404 | Source or destination folder was not found. The source folder is not deleted |
| 409 | Destination conflict (for example, copying a folder into itself). The source folder is not deleted |

### Copy selected pages, assets, and folders to one folder

**Content → Copy selected to folder** is enabled after you check one or more rows
in the detail list. One confirm uses the same destination path field as reduced-actions
**Copy**. Each checked **page, file, or asset** is copied with
`POST /rest/folders/copy/item` (`CopyFolderItemRequest`). Each checked **folder**
is deep-copied with `POST /rest/folders/copy/folder`: the server copies the whole
folder tree and, when the destination already has that name, keeps a
server-uniquified name instead of failing. The result names the created copies
(for example `Copied: News, Banner`).

Copies that already succeeded stay in the destination when a later item fails.
The result is full success only when every checked row copied. A partial HTTP
failure (for example **404** on one item, or **403**/**404**/**409** on one folder)
stays on the result as an alert, naming the failed row, and is not reported as
full success. **Cancel** copies nothing. This is not **Move**, not **Site Copy**,
not **Subfolder Copy**, and not clipboard paste.

### Move selected pages, assets, and folders to one folder

**Content → Move selected to folder** is enabled after you check one or more rows
in the detail list. One confirm uses the same destination path field as reduced-actions
**Move**. Each checked **page, file, or asset** is moved with
`POST /rest/folders/move/item` (`MoveFolderItem`). Each checked **folder** is
moved with `POST /rest/folders/move/folder` (`MoveFolderItem` with the folder
as `itemPath`), the same call as single-folder **Move**. A folder cannot be
moved into itself or one of its descendants: that row is rejected before any
request is sent and is named in the result with the
`Cannot move a folder into itself or one of its subfolders: {path}` message.
The result names the rows that moved (for example `Moved: News, Banner`).

Moves that already succeeded stay in the destination when a later item fails.
The result is full success only when every checked row moved. A partial HTTP
failure (for example **404** on one item, or **403**/**404**/**409** on one
folder) stays on the result as an alert, naming both the rows that succeeded
and the failed row with its reason, and is not reported as full success. A
selection that is only folders moves those folders. This is not **Copy
selected to folder** and not clipboard cut-and-paste.

### Drag and drop move, copy, and file upload

Drag one or more rows from the detail list and drop them onto a folder in the
**folder tree** (or onto a subfolder row in the detail list) to move them there.
Hold **Ctrl** (Windows/Linux) or **Cmd** (macOS), or **Shift**, while dropping
to **copy** instead of moving. When the dragged row is checked, the whole
checked set moves or copies together; otherwise just that row. Dropping onto
the list background targets the open folder.

Moves use the same calls as the dialogs: pages, files, and assets post
`POST /rest/folders/move/item` (`MoveFolderItem`), folders post
`POST /rest/folders/move/folder`. Copies post `POST /rest/folders/copy/item`
and `POST /rest/folders/copy/folder` (`CopyFolderItemRequest`), with the same
server-uniquified folder names on conflict. After anything lands, the tree and
the list refresh without a manual **Refresh**.

You can also drop **files from your computer** onto a folder to upload them
there (multipart upload, image files are stored as image assets and other files
as file assets). Each file reports on its own: **403** (not allowed), **404**
(missing folder), and **409** (name conflict) name the file and are not
reported as full success — a batch where some files failed is a partial
result, never a success.

Invalid drops are rejected before anything is sent: dropping an item onto its
own folder (or a folder onto itself or one of its subfolders) explains that
nothing would move, and dropping onto a folder row you cannot write to names
that folder. Drops onto the open-folder background carry no folder ACL, so
the server checks those and reports **403** per file instead. Copying onto
the item's own parent duplicates it there (the server uniquifies the name);
a plain move onto the same parent is rejected as a no-op. Every drop reports
through one status region under the toolbars:
success is a polite announcement, rejections and partial failures are alerts.
This is not clipboard cut-and-paste, not **Site Copy**, and not bulk upload
from Home.

### Upload files with live progress, cancel/retry, and duplicate-name handling

The Explorer toolbar **Upload files** button opens a multi-file upload dialog for
the open folder, so keyboard and mouse operators can upload without
drag-and-drop. Choose one or more files with **Choose files**; each queued file
gets its own row with a live progress bar and status (Queued, Uploading, Upload
complete, Canceled, or the failure reason). **Upload files** starts the queue.
While the batch is running, **Cancel** aborts the in-flight upload and cancels
the remaining queued files. Failed or conflicting rows stay in the list with
their reason, and **Retry failed** re-runs them.

**If a file already exists** selects the duplicate-name policy before (or after
a conflict, before retrying):

- **Report as conflict** (default) — the upload returns HTTP 409 and the row
  names the clashing item (`An item named … already exists in that folder`);
  nothing is created or replaced.
- **Skip existing** — the existing item is left untouched and the row reports the
  duplicate-name conflict as skipped.
- **Overwrite existing** — the existing file or image asset's binary content is
  replaced in place; other item types (for example a page with the same name)
  still report a conflict and are not modified.
- **Keep both copies** — the legacy server behavior renames the new upload to a
  unique name in the folder.

When any file uploads or overwrites, the folder list and tree refresh once the
run finishes, without a manual **Refresh**. **Close** (or **Escape** while idle)
closes the dialog. The upload endpoint (`POST /uploadAssetFile`) accepts the same
optional `conflictMode` form field with values `error`, `skip`, `overwrite`, or
`uniquify` (default `uniquify`, preserving existing drag-and-drop and Home bulk
upload behavior). Drag-and-drop upload onto a folder still uploads immediately
and reports through the drop status region.

### Recycle selected items and folders

**Content → Recycle selected** is enabled after you check one or more rows in
the detail list. One confirm recycles each checked **item** — a page, file,
asset, or custom content-type item — with
public REST `DELETE /rest/folders/item/{path}` (the same call as single-item
**Delete** for non-folders). Each checked **folder** is recycled with the same
recursive folder recycle call as single-folder **Delete**: pathmanagement
`POST …/path/deleteFolder` (`DeleteFolderCriteria`, `shouldPurge=false`,
`skipItems=NO`), which recycles the folder together with its contents. The
confirm explains that selected folders are recycled with their contents, and
the result names the rows that recycled (for example
`Recycled: News, Banner`).

Rows that already recycled stay in the bin when a later row fails. The result
is full success only when every checked row recycled. A partial HTTP failure
(for example **404** on one item, or **403**/**404**/**409** on one folder)
stays on the result as an alert, naming both the rows that succeeded and the
failed row with its reason, and is not reported as full success. A selection
that is only folders recycles those folders (with their contents).
Confirm and **Cancel** outcomes are announced to assistive technology through a
shared polite live region: success names the recycled count, a partial or failed
run names the rows that succeeded and each item that failed, and **Cancel** (or
`Escape`) announces that nothing was recycled. Focus starts on **Cancel** so an
accidental **Enter** cannot confirm, and returns to the **Content** menu on close.
This is not **Empty recycle bin**, not **Purge selected**, and not multi-select copy or move.

### Purge selected items in Recycling

**Content → Purge selected** (and the reduced-actions **Purge** button when two or
more Recycling rows are checked) asks once, then permanently purges each checked
**item** — a page, asset, file, or custom content-type item — with `DELETE /rest/folders/recycle/{guid}` — the same call as
single-item **Purge**. **Cancel** purges nothing. Checked **folders** are not
purged; Explorer names them in the result (for example `Skipped folders: News`).

Items that already purged stay gone when a later item fails. The result is full
success only when every checked item was purged and no folder was
selected. HTTP **403**, **404**, or **409** on one item stays on the result as
an alert and is not reported as if the whole selection was purged. A selection
that is only folders purges nothing. Confirm and **Cancel** outcomes are
announced to assistive technology through a shared polite live region: success
names the purged count, a partial or failed run names each item that failed,
and **Cancel** (or `Escape`) announces that nothing was purged. Focus starts on
**Cancel** so an accidental **Enter** cannot confirm, and returns to the invoking
control on close. This is not **Empty recycle bin** and not
**Recycle selected**.

### Restore selected pages, assets, and folders from Recycling

**Content → Restore selected** (and the reduced-actions **Restore** button when
two or more Recycling rows are checked) asks once, then restores each checked
**page, asset, or folder** with `PUT /rest/folders/recycle/restore/{guid}` — the
same call as single-item **Restore**. Each item returns to its original folder.
**Cancel** restores nothing. Single-item **Restore** also asks once and names the
recycled row, so the operator can verify the round-trip target before
confirming; it also shows a destination folder field defaulting to the item's
original folder, so the operator can restore the item or folder to a different
live folder instead (the request then carries
`?targetFolderPath=<folder-path>`). When the original folder can no longer be
derived, the dialog highlights that it is unavailable and requires an alternate
folder; a blank destination does not post. A missing destination folder is HTTP
**404** and a destination that already contains the same name is HTTP **409** —
either rejection leaves the recycled item in the bin. **Cancel** restores
nothing and leaves the selection in place.

Items that already restored stay restored when a later item fails. The result is
full success only when every checked row was restored. HTTP **403**, **404**, or
**409** on one item is named on the result (the item name plus the permission,
not-found, or name-in-use message) and is not reported as if the whole selection
was restored. A row with no recycled GUID is named as not found and is not a
successful restore. Confirm and **Cancel** outcomes are announced to assistive
technology through a shared polite live region: success names the restored
count, a partial or failed run names each item that failed, and **Cancel** (or
`Escape`) announces that nothing was restored. Focus starts on **Cancel** so an
accidental **Enter** cannot confirm, and returns to the invoking control on
close. This is not **Purge selected** and not **Empty recycle bin**.

### Custom content-type items (generic Items)

An upgraded Rhythmyx site may have no Pages or Assets — only Items of custom
content types, snippets, or legacy types. Those rows still list: the detail
list shows them as item rows (not folder rows) with the content-type name in
the **Type** column, and keyboard **Enter** (or double-click) opens the row in
the React Content Editor, the same host pages and assets use. The recycle and
purge confirms name **items**, so custom-type rows are covered by the same
wording. Publish Now, Stage, Take Down, Schedule, and Publishing History
submit those rows like pages and assets: Folder **Publish Now** attempts
every child with an id (nested folders publish separately), and the engine
accepts or rejects each row with a named error instead of pre-skipping it.

#### Publish family submits Pages, Assets, and generic Items alike

The demand-publish submitters pick the page- vs resource-addressed
endpoint (`…/publish/page|resource/{id}`, staging, takedown, schedule dates,
`…/item/pubhistory`) from the row, defaulting generic Items to the page
endpoint — the same all-children submit the ondemand/publish-now generator
performs server-side. A custom-type row therefore keeps the full publish
family visible: **Publish Now**, **Stage**, **Remove from Staging**,
**Take Down**, **Schedule**, **Clear scheduled dates**, **Publishing
History**, checkout, check-in, and force check-in all appear for that
selection and submit the row id; a rejection comes back as a named
per-item error (for example `PromoSnippet (HTTP 403)`), never a silent
drop.

Folder and multi-select runs submit every child with an id and name the
outcome per row. **Publish the items in this folder now?** continues with
*Nested folders are not included*, and the result names each row the
engine rejected. The bulk stage dialog confirm lists every selected item
before anything runs, and a folder with nothing to publish keeps the
*This folder has no items to publish* empty state. This is not
recycle/purge/open (which cover generic Items the same way) and not a
silent drop.

#### Sorting across pages and the in-folder quick filter

Clicking a column header sorts the whole folder, not just the loaded
page: the list sends `sortColumn` + `sortOrder` to the paginated-folder
endpoint and returns to page 1, so multi-page folders sort globally.
Name and Title sort on `sys_title`, Type on `sys_contenttypename`,
Modified on `sys_contentlastmodifieddate`, and Workflow on
`sys_workflow`. Path and Category have no server sort key and keep the
previous per-page sort. The active header carries `aria-sort`
(ascending/descending); switching folders restores server order.

The filter bar above the list narrows the open folder without leaving
it: **Filter items by name** matches a case-insensitive substring of
the loaded page (no new request), while the **Filter by type** and
**Filter by category** selects send the server `type` / `category`
query params so they filter the whole folder and return to page 1.
**Clear filter** resets all three restrictions and reloads page 1. When
nothing matches, the list names the filter (*No items match the current
filter*) instead of the empty-folder copy, with a **Clear filter**
action next to it. Export CSV downloads the displayed rows — the active
sort plus the active filter — with the visible columns only.

#### Empty folders, failed lists, and keyboard rows

An open folder with no children shows the empty state plus a hint naming
the create paths (**New Item**, **Create Page**, **Create Asset**), so an
upgraded Rhythmyx site with only custom-type Items still tells operators
where content comes from. While the folder list is loading, the list shows
a loading status that screen readers announce once (a polite live region);
it clears as soon as the rows render. Turning the pager to another page
keeps the current rows mounted while the next page loads, announces that
load through the same polite loading status (the first-load status does
not repeat), and marks the table and pager busy with the pager controls
disabled until the new rows arrive. The loading status sits outside the
busy-marked table so assistive technology announces it while the fetch
is still in flight. When the folder list itself fails to load, the
error names the cause — an invalid request (**HTTP 400**), no permission
(**HTTP 403**), a missing folder (**HTTP 404**), or a conflict
(**HTTP 409**) — names the folder that failed to load, instead of a bare failure,
and offers **Retry**, which reloads the same folder without switching away. Rows keep the arrow-key
path (**Up/Down** move, **Home/End** jump, **Enter** opens the row in the
editor) with a visible focus ring for keyboard operators; a row that
cannot open at all reports that it cannot be opened instead of silently
staying put. The pager (**Previous**/**Next**, page position, item count)
and the incremental-approval **Approved** badge follow the session language
through the same translation catalog as the rest of the list chrome.

### Empty the recycle bin

The reduced-actions **Empty recycle bin** button (enabled on the **Recycling**
folder) opens a confirm dialog instead of a browser prompt. The dialog loads the
bin contents first — including items filed under the bin mirrors
(`Recycling/Assets`, `Recycling/Sites`) — while loading it shows a loading
status, when the bin is already empty it says so and the confirm control stays
disabled, and when the list fails to load it shows an error with **Retry**.
Otherwise the dialog names each item that will be permanently deleted
(`POST /rest/folders/recycle/empty`). **Cancel** deletes nothing. After the call
the dialog reports each removed item with summary counts (for example
`Removed 2 item(s): News, Banner`); HTTP **403**, **404**, or **409** stays on the
report as a named error and is not reported as a successful empty. This is not
**Purge selected** and not **Recycle selected**.

## Views → My Content → Inbox

Desktop Content Explorer **Inbox** is **not** a separate Content Explorer root and is **not**
the workflow transition toolbar. It is a **system view** under **Views → My Content**
(repository path `//Views//MyContent/Inbox`, classic resource `sys_cxViews/inbox`).
Workflow **ShowInInbox** flags feed that view’s data.

On the product web Explorer (`/cm/app/spa.jsp?entry=explorer`):

1. Open **Explorer**.
2. In the left tree, expand **Views** (below the Sites / Folders / Assets roots when that
   catalog is deployed).
3. Expand **My Content**.
4. Select **Inbox**.

Selecting **Inbox** runs the Inbox custom-URL view
(`POST /services/views/Inbox/execute` — see [Public REST](id:developer-rest)) and lists
items assigned to your workflow roles. **Open** and **Reveal in folder** behave like other
Explorer result rows when the leaf is wired — and like other view results, Inbox rows
support click-to-select, checkbox multi-select, right-click context menu, and the
Server-actions toolbar with bulk actions (see Selecting view results).

| Result | Meaning |
|--------|---------|
| Rows in the Inbox results list | You have current assignments |
| Empty list (`children: []`) | No current assignments — this is success, not an error |
| Views category or Inbox leaf missing | The Views catalog on this server does not include Inbox; use Desktop Content Explorer **Views → My Content → Inbox** or check that the Inbox design view is installed |
| Error instead of a list | Custom-URL execute failed (unsupported URL, missing `sys_cxViews`, or a server error). An empty list is success, not an error |

Do **not** look for a top-level **Inbox** tree root. Do **not** treat **Developer → Views**
(design catalog) as the operator Inbox. Outbox / Recent / Session peers live in the same
My Content group when the Views catalog returns them; this page documents **Inbox** as the
assignment surface.

Automated QA rerun (after `perc-devctl qa-up`, from `modules/perc-qa-automation/frontend`):

```text
npm run test:surface -- --path tests/explorer-inbox.spec.js
```

The spec soft-skips only when `GET /services/views` has no Inbox design view. If Inbox is
in the catalog, the Explorer leaf must run execute (`200`) and show rows or an empty
state — a missing results region is a product defect, not a skip.

### Views catalog loading and empty groups

While the Views catalog (`GET /services/views`) is loading, the Views tree shows a
polite loading row ("Loading views"). If the load fails, the tree shows the error with
**Retry** instead of rows.

Expanding a group that has no views (for example **Community Content** on a server
whose catalog has no community views) shows a quiet empty row — "No views in this
group" — instead of blank space. **My Content** always lists **Inbox**, so it never
shows the empty row. Collapsing the group hides the row again.

### View results pages

Selecting any Views leaf (Inbox, Outbox, All Content, or another catalog view) loads the
first page of results: `startIndex` **1**, `maxResults` **50**. When that page is full, or
the execute result’s `totalCount` says more rows remain, **Next** appears under the list.
**Next** replaces the list with the following page (`startIndex` 51, then 101, and so on).
**Previous** appears only when you are not on the first page and returns to the prior page.
The first page has no **Previous**.

An empty page is the end of the view, not an error: the results region shows the empty
state and **Previous** (when you paged forward). **Next** is hidden. If a later page
fails to load, the rows you were already looking at stay on screen and the error is shown
above them (Retry retries that same page). A failure on the first load, before any page
succeeded, shows only the error.

Above the loaded view results, **Sort by** orders the whole result set by **Title**
(`sys_title`) or **Type** (`sys_contenttypename`), **Sort direction** switches
**Ascending** / **Descending**, and **Page size** selects **25**, **50**, or **100**
rows per page (default **50**). **Default order** keeps the view's natural result
order and sends no sort parameters. Changing any of the three resets to page 1 and
re-issues the view execute (`startIndex` 1, `maxResults` set to the chosen page size,
`sortColumn` / `sortOrder` when a sort column is chosen). While the view is loading the
selects stay visible but disabled; a failure on a sort or page-size re-issue keeps the
rows you were already looking at with the error above them.

**Export CSV** above the loaded view results downloads the rows on screen as a CSV
file (built in the browser; no extra server request). The file has **Title**, **Name**,
**Type**, and **Folder** columns, quotes fields with commas, quotes, or line breaks per
RFC 4180, and neutralizes spreadsheet-formula-leading cells (`=`, `+`, `-`, `@`). It
covers the loaded page only — use the pager to reach further pages. The button stays
disabled while the view is loading and when the view returns no rows; the filename is
`explorer-view-results.csv`.

### Selecting view results

View result rows are actionable, like folder-list rows. Clicking a row selects it
(the row is marked current for assistive technology); each row also has a
**Select item** checkbox for multi-select. A **Select all items on this page**
checkbox above the rows checks every visible view result in one click — when every
visible row is already checked it becomes **Clear all items on this page** and clears
the visible selection, and a partial selection shows the mixed (indeterminate) state,
matching the folder detail list. Checked rows feed the same shell
selection the folder list uses: the Explorer menu bar shows the selected count
(for example "1 item selected"), the **Server actions** toolbar runs against the
selected rows, and **right-click** (or keyboard **Shift+F10** / the context-menu
key on a focused row) opens the item-scoped server context menu for the row.
Bulk actions (workflow transitions, check in/out, publish, takedown, stage,
schedule, properties, revisions, delete) execute against the selected view items
using their item metadata, with the same confirmation dialogs and per-item
outcome reports as folder-list bulk actions. **Enter** on a focused row opens
the item; **Arrow Up** / **Arrow Down** (wrapping at the ends), **Home**, and
**End** move between rows. Selecting rows does not change the page: paging,
Retry, and the retained-rows-on-error behavior above still apply.

## Search panel

Use **Search** from any of:

- the always-visible **Search** button on the Explorer view-tools row
- **View → Search**
- **Content → Search**

All three commands toggle the same **Search panel**. The panel opens in a
full-width region **directly under the header chrome** (menu bar, reduced
actions, Server actions, view tools) so it is visible without scrolling past
the folder tree and detail list.

When the panel is open you can:

1. Enter free-text criteria (scoped to the current folder path when a folder is active).
2. Submit the search from this Explorer page (`spa.jsp?entry=explorer` — the
   retired `searchModern.jsp` pilot 301s here since #8173). The server answers **200** with
   matching items **or** an empty results page. Open a hit or reveal it in its
   parent folder. A query that contains a NUL (U+0000) is refused **before**
   the search POST: the panel stays open with an error, and a reload does not
   show a NUL result set. Closing Search (view-tools, **View → Search**, or
   **Content → Search**) does not run the query. **Escape** in the query input
   clears the query without running a search: the panel stays open with focus
   in the input, and the emptied input disables Submit so an empty query never
   executes. HTTP **400**, **403**, and
   **409** after Submit are not treated as a successful results page.
3. Pick a **saved / design search** from the catalog (when the server exposes one) and run it.
   The picker includes CX **searches and views**. The default **All** view (`View_All`) is
   listed when that design object exists on the server. **Run saved search** on **All**
   (or any other standard/user search) returns matching items or an empty results page —
   not a generic I/O error. At Explorer **root** (`/`) the run is unscoped (all content the
   search allows). When a real folder such as `/Sites` is selected, the run is scoped to
   that folder. A **custom URL search** (`CustomSearch`) runs through the same saved-search
   action: matching items, or an empty results page when the URL returns no rows. HTTP 403
   and HTTP 404 stay on the error panel (Retry is available). After a saved search
   runs, focus moves to the results region so keyboard users land on the rows; the
   query input stays above as the path back. When an execute fails after rows were
   already shown, the error names the HTTP status and the prior rows stay on screen;
   a failure on the first load shows only the error. Leaving the picker on
   “Select a saved search…” does not call execute. Custom URL **views** in this list (marked
   `(view URL)`) do not run through the saved-search execute — their **Run saved search**
   button stays disabled and the picker instead offers **Open in Views**. Choosing
   **Open in Views** closes the search panel, selects that view in the Views tree, and
   runs it there (`POST /services/views/{idOrName}/execute`), showing its rows (or its
   empty success state) in the view-results panel; a refused view (for example **HTTP
   403** for a custom URL view your role may not run, or **HTTP 404** for a missing view)
   stays on the view-results error panel naming the HTTP status. You can also open the
   same view directly from the Views tree at any time.
4. Manage a **saved / design search** from the same picker (Admin role required —
   the write endpoints return HTTP 403 otherwise). With a standard or user search
   selected, **Rename saved search** opens a dialog to edit its display label
   (the catalog name key is not renamed on PUT, so the stored name stays and only
   the label changes), and **Delete saved search** asks for confirmation before
   removing the row (`DELETE /services/searches/{idOrName}`, 204 on success).
   **Cancel** on either dialog calls no transport and leaves the catalog untouched.
   **Escape** dismisses either dialog the same way (except while a rename or
   delete request is in flight). While a dialog is open, **Tab** stays inside
   it, and on close focus returns to the **Rename** / **Delete** button.
   A blank rename is refused before the PUT. HTTP **400**, **403**, or **409**
   on rename, and HTTP **400**, **403**, **404**, or **409** on delete, stay on
   the dialog — they are not success and no row is lost or dropped. Custom URL
   **views** cannot be renamed or deleted from this list (their buttons stay
   disabled, with a **Custom URL views are managed from Developer Views** tooltip);
   manage them from Developer → Views instead.
   With a standard or user search selected, **Edit criteria** loads that
   search's stored criteria back into the query input and the **Search
   filters** fieldset (`GET /services/searches/{idOrName}`). Change the
   query or the filters, then choose **Save criteria** to persist the edits
   in place (`PUT /services/searches/{idOrName}` with the same name key —
   renaming stays label-only via **Rename saved search**). Success names the
   row and reloads the picker so the edited search runs from the list; HTTP
   **400**, **403**, **404**, or **409** stays on the panel with the drafts
   and every row intact. **Save criteria** stays disabled until **Edit
   criteria** has loaded this selection's stored criteria (its tooltip asks
   you to load first), and the edit controls stay disabled while a rename or
   delete is saving. Read-only or system searches report the server's
   refusal (for example 403/409) instead of silently doing nothing. Custom
   URL **views** cannot load or save criteria here (their buttons stay
   disabled with the same Developer Views tooltip); use **Open in Views**
   here to run the view, and Developer → Views to change its URL.
5. Narrow a free-text search with the **Search filters** fieldset (folder scope,
   content type, workflow state, author, created date range, last modified date
   range). Drafts stay local until **Search**; a typed folder scope overrides the
   current folder, a blank scope falls back to it, and blank rows are omitted from
   the request. **Content type** and **Workflow state** offer catalog-backed
   suggestions (content-type labels from the design content-type catalog, state
   names from the workflow states) while still accepting typed free text for a
   value outside the list. **Created date** and **Last modified** use native
   **From** / **To** date inputs; the ranges post as typed criteria
   (`createdFrom`, `createdTo`, `modifiedFrom`, `modifiedTo`) and the server maps
   them to inclusive range filters on `sys_contentcreateddate` and
   `sys_contentlastmodifieddate` (a blank side is an open bound). An invalid date
   or a start after its end is refused with HTTP **400** before any search runs.
   Content type, workflow state, and author post as exact field matches
   (`sys_contenttypename`, `sys_statename`, `sys_contentcreatedby`); the free-text
   query stays a full-text match. **Clear filters** resets every filter draft
   (all selectors and date bounds) in one click without clearing the query or
   running a search; it stays disabled while every filter is blank.
6. Page through large result sets with **Previous** / **Next** under the rows.
   The indicator names the visible page (and the page count when the server
   reports a total, plus the total result count). Turning a page re-issues the
   same query or saved search at the next page offset; a failed page turn keeps
   the current rows with **Retry**.
7. Store the current criteria with **Save as saved search** (enabled after a
   free-text run). Name the search (no spaces or wildcards, up to 128
   characters) and optionally give it a display name. Saving posts
   `POST /services/searches` as a StandardSearch: the free-text query is stored
   as a title match, content type, workflow state, and author as exact field
   rows, and each date range as an inclusive `between` (`from,to`) or one-sided
   `greaterThanEqual` / `lessThanEqual` row on `sys_contentcreateddate` /
   `sys_contentlastmodifieddate` (upper bounds are stored at end-of-day,
   `23:59:59`, so the selected end day is included), so a re-run from the Saved
   searches list reproduces the filters and **Edit criteria** reloads the
   ranges into the From / To inputs as date-only values (folder scope is not
   stored — a re-run from this panel inherits the current folder). Success
   names the new row and reloads the
   picker so it runs from the list; HTTP **400**, **403**, or **409** stays on
   the dialog and nothing is lost.

Result sort and page-size controls sit above the rows: **Sort by** (**Title** /
**Type**, or **Default order** for the natural result order), **Sort direction**
(**Ascending** / **Descending**), and **Page size** (**25** / **50** / **100**, default
**25**). Changing any of them resets to page 1 and re-issues the current free-text
query (with its structured filters) or saved search with the new criteria; clearing
**Sort by** to **Default order** drops the sort parameters again. While a search is
loading the selects stay visible but disabled; a failure on a sort or page-size
re-issue keeps the rows you were already looking at with the error above them.

**Export CSV** above loaded search results downloads the rows on screen as a CSV file
(built in the browser; no extra server request). Like the detail-list and view-results
exports, the file has **Title**, **Name**, **Type**, and **Folder** columns, RFC 4180
quoting, and spreadsheet-formula neutralization. It covers the loaded page only — use
**Previous** / **Next** to reach further pages. The button stays disabled while the
search is loading and when the search returns no rows; the filename is
`explorer-search-results.csv`.

Closing **Search** again (view-tools button, **View → Search**, or **Content → Search**)
hides the panel. Revealing a result in its folder also closes the panel so the
tree/list can show the destination.

### Selecting search results

Search result rows are actionable, like folder-list and view rows. Clicking a
row selects it (the row is marked current for assistive technology); each row
also has a **Select item** checkbox for multi-select. A **Select all items on
this page** checkbox above the rows checks every visible search result in one
click — when every visible row is already checked it becomes **Clear all items
on this page** and clears the visible selection, and a partial selection shows
the mixed (indeterminate) state, matching the folder detail list. Checked rows feed the
same shell selection the folder list uses: the Explorer menu bar shows the
selected count, the **Server actions** toolbar runs against the selected rows,
and **right-click** (or keyboard **Shift+F10** / the context-menu key on a
focused row) opens the item-scoped server context menu for the row. Bulk
actions execute against the selected search items using their item metadata,
with the same confirmation dialogs and per-item outcome reports as folder-list
bulk actions. **Enter** on a focused row opens the item; **Arrow Up** /
**Arrow Down** (wrapping at the ends), **Home**, and **End** move between rows.

Extended search uses the same sitemanage search services as other product hosts.
Submit on the product Explorer route returns matching items or an **empty-success**
page (including a quiet or missing search index). A 500 error panel after Submit
is a product defect — the input, Submit button, and optional saved-search picker
stay available either way.

## Content Browser pickers

Slot **Add**, the modern **asset picker**, and the **page picker** open **Content Browser**
(tree + list). Browse to a page or asset, then **Open** a result and **Confirm**. (The standalone `*Modern.jsp` pilot pages were retired
— pickers now open from their product surfaces: Assembly slot **Add** for
asset/page picking, Architecture create-from-folder for folder picking; old pilot
bookmarks redirect to `spa.jsp?entry=explorer`.)

The slot **Add** picker — from Active Assembly and from the Explorer
slot-add dialog — also offers in-picker **search**: type free text (or
pick a saved search), **Submit**, then **Open** a hit to select it;
**Confirm** then hands the slot the chosen page or asset, and
**Reveal** navigates the picker's tree/list to the hit's folder.
Search hits whose type the picker does not allow (folders and
navigation nodes in this item-only picker) do not select and leave
**Confirm** disabled. The Architecture folder and landing-page
pickers stay browse-only by design: the folder picker selects
folders, and the landing-page picker is scoped to one site's pages —
use the slot **Add** search or the Explorer **Search** panel above
for free-text search there.

A type that the picker does not allow still shows *Selected item type is not allowed*
and leaves Confirm disabled. Folders and navigation nodes are not selectable in
the asset or page picker. The folder-only picker (Architecture **Create section
from folder**) selects folders from both the folder tree and the detail list.
Clicking a tree folder or a list folder row selects it and opens its contents,
and the folder icon (or double-click) also opens a list folder so child folders
can be picked; confirming returns the selected folder path.

Picker hosts can scope the browser with `roots` (`sites`, `assets`, `all`, or an
explicit path list). The picker's tree and list start at the scoped root
(`/Sites` or `/Assets`); an explicit `initialPath` is honored only when it is
inside the allowed root, and multi-root scoping hides unrelated top-level roots.
The picker's action bar uses the selected folder's real access level instead of
assuming write access, so read-only folders disable create/rename/move/delete
actions.

The picker is single-select: the footer counts the picked item (never more
than one), and Confirm returns that one item. When `enablePreview` is true (the default)
an inline preview pane appears under the tree and list. Selecting a page or
asset shows its product preview in that pane; a host that supplies
`previewTemplate` gets that template's preview instead of the item's first
allowed template. The Assembly slot picker keeps preview enabled; the Architecture
pickers turn it off.

## Display format

Use the **display format** selector next to the menu bar to choose list columns for the
current folder. Explorer prefers folder-valid formats (`validForFolder`). If that filtered
catalog is empty, it lists the full display-format catalog so you can still switch columns.
Changing the format reloads the detail list using that format's numeric id
(`displayFormatId`) so headings and cell values match the selected columns. The selector
stays available if the catalog fails to load (a short error appears next to it).

**Columns** (next to the menu bar) changes which fields the current folder list shows
without editing the shared display format. Title (`sys_title`) stays selected and
pinned first. The dialog lists each field with a checkbox plus a **Selected column
order** list showing the current order: **Move up** / **Move down** buttons reorder
the selected columns (the pinned title column never moves, and no column moves
above it). Apply saves the list for this user and folder
(`PUT /Rhythmyx/services/explorer/list-columns`), and the detail-list headers and
cells update immediately to the saved order. Opening the same folder again restores
the columns in the saved order. The saved list is **per user**: it is kept on the
server, survives a server restart, and another signed-in user opening the same
folder does not see your columns. A missing folder, unknown field, or duplicate
field is **HTTP 400**. A request with no signed-in user is **HTTP 403**. The list
shows that status next to the Columns control.

While custom columns are active, the dialog also offers **Reset to default**.
Reset asks for confirmation in the dialog first; **Cancel** changes nothing.
Confirming sends `DELETE /Rhythmyx/services/explorer/list-columns?folderPath=…`,
which clears only your saved list for that folder, and the detail list immediately
returns to the folder's display-format (default) columns. Resetting when no custom
columns are saved is harmless and still returns the defaults.

**Sorting** — click any column header (Name, Type, Path, Title, Category, Modified,
Workflow) to sort the loaded page by that column; click again to reverse the order.
Sorting is client-side: it reorders the rows already on screen, sends no server request,
and keeps the selected row and any checked rows. The sorted header shows an arrow and
`aria-sort` for assistive tech. Opening a different folder restores server order.

**Column visibility** — the **Column visibility** button above the detail list opens a
menu of the currently resolved columns (Name, Type, Path, and any display-format extras).
Unchecking a column hides its header and cells for this operator only. The choice is
cached in the browser for a fast first paint and synced per signed-in user through the
preference API (`/Rhythmyx/services/preferences`, category `content_explorer`), so a
fresh browser or another device for the same user restores the columns. At least one
column always stays visible — the last visible checkbox locks on. Hiding columns does not
touch the shared **Columns** field overlay above; sorting, row selection, and arrow-key
navigation keep working with hidden columns.

**Column widths** — every detail-list column header carries a resize handle at its
trailing edge. Drag the handle with the pointer, or focus it and press **Left arrow**
/ **Right arrow** to shrink or grow the column (hold **Shift** for larger steps);
**Home** resets the column to automatic width. Widths clamp to a minimum so columns
stay usable, and each operator's widths are cached in the browser and synced to the
same per-user preference API so they restore in a fresh browser session. Resizing does
not change the shared **Columns** overlay.

**Row density** — the **Comfortable** / **Compact** switch above the detail list
changes row spacing for this operator only; the choice is cached in the browser and
synced through the per-user preference API like column visibility and widths. Compact
rows use tighter padding and smaller type so more rows fit on small screens. Density is
display-only, and row selection, sorting, arrow-key navigation, and screen-reader row
positions work the same in both densities.

**Reset view defaults** — the **Reset to default** button above the detail list clears
this user's column visibility, column widths, and row density: every column shows again,
widths return to automatic, and density returns to **Comfortable**. It clears both the
cached browser values and the stored server preferences (`DELETE` on
`/Rhythmyx/services/preferences/` for the three Explorer view keys).

**Offline and failed preference calls** — the browser cache is the fast initial value
and the offline fallback. If the preference read fails, the detail list keeps using the
cached layout; if a write fails, the change still applies and stays usable for the
session. Neither failure blocks folder navigation or list rendering.

**Export current view** — the **Export CSV** button above the detail list
downloads the rows on screen as a CSV file (built in the browser; no
extra server request). The file contains the visible columns only, in
the order shown, with the active sort applied, and covers the loaded
page only — use the pager to export further pages. Fields with commas,
quotes, or line breaks are quoted per RFC 4180. The filename starts
with `explorer-` followed by the open folder name. Loaded Search results
and View results offer the same **Export CSV** export for their result rows
(see above), with **Title**, **Name**, **Type**, and **Folder** columns.

**Expand all / collapse all** — the toolbar above the folder tree offers **Expand all**
and **Collapse all** buttons (keyboard-focusable, announced by name). Expand all opens
every loaded folder so loaded descendants become visible; folders that have not been
opened yet load one level on demand instead of prefetching the whole hierarchy.
Collapse all folds the tree back to the roots. Either action keeps the current folder
and selection unchanged.

**Row keyboard navigation** — in the detail list, **Down arrow** / **Up arrow** move
focus row-to-row and select the newly focused row (focus wraps from the last row back
to the first, and from the first back to the last). **Home** jumps to the first row
and **End** to the last row. **Page Down** / **Page Up** move focus and selection by
one screenful of rows (the visible page) and stop at the first or last row instead
of wrapping, so long folders page without leaving the list. Only the focused row is
in the Tab order, each row announces its position, and the grid announces the full
folder row count for assistive tech. Changing pages or opening a different
folder returns focus to the first row. **Enter** still opens the focused row.

**Tree type-ahead** — with keyboard focus anywhere in the folder tree, typing the
first letters of a folder name jumps to the next visible folder whose name starts
with those letters. Keys typed close together (about a second) accumulate into one
prefix, so typing `ma` finds `Marketing` faster than `m` alone. The search wraps
from the last visible folder back to the first, and the jumped-to folder becomes
the selected folder. Pausing clears the typed prefix; arrow keys, **Enter**, and
other non-letter keys are unaffected, and typing a prefix nothing matches keeps
the current folder selected. Type-ahead is client-side: it searches the folders
already shown and sends no server request.

## Server actions and context menu

The **Server actions** toolbar is the labeled product chrome under Open / Preview / Create Folder
(and related reduced actions). It is always present on the Explorer page so you can tell the
catalog region apart from the Content / View / Help menu bar and the display-format selector.

Menus and toolbar buttons come from the server action catalog used by Content Explorer:

- Cascading **MENU** parents render as **one toolbar control** with a dropdown (`▾`).
  On a typical catalog that includes **Paste**, **Arrange**, **View**, and **Create**,
  each of those names is a single control (`aria-haspopup=menu`). Open the parent to
  choose a child command. Child items (for example **Move** under Paste, or
  **View Properties** under View) are **not** shown as extra top-level buttons while
  the menu is closed. **Workflow** transitions stay a labeled one-click button group.
- **Right-click a selected list row** (Sites, Assets, or a folder with children)
  opens the same catalog as a **nested context menu** — MENU parents stay
  expandable, not a flat list of every child label. Desktop-only actions stay hidden.
  The **Arrange** parent opens a submenu with **Move Up/Left**, **Move
  Down/Right**, **Change Template/Slot**, and **Remove from Slot** (the same
  children as the Server actions toolbar dropdown). Without an Active
  Assembly slot snippet selected those children render **disabled**
  (`aria-disabled`) with a tooltip naming what is missing — **Select a
  slot in Active Assembly first** when no slot is selected, **Select an
  item in the slot first** when a slot is selected but no snippet is —
  matching the toolbar and the classic desktop client, instead of calling
  the server. Disabled children stay focusable and screen readers hear the
  label plus the missing context; activating a disabled child does nothing
  and leaves the submenu open. Keyboard equivalent: focus the row and press **Shift+F10** (or the context-menu key)
  to open the same row-scoped menu anchored at the row; plain **F10** does nothing.
  The popup names the row, answers immediately with a **Loading actions…**
  placeholder while the catalog resolves, moves focus inside, and **Escape** closes it,
  returning focus to the row you opened it from so keyboard operators keep
  their place in the list. Choosing an action that opens a dialog moves
  focus into that dialog instead (dialog-managed focus).
- **Right-click a folder in the navigation tree** (or focus the tree row and press
  **Shift+F10** / the context-menu key) opens the same server catalog scoped to
  that folder, so tree-only operators reach the folder commands without selecting
  a list row first. The folder is selected, the popup names it
  (for example **Context menu for Foo**), it answers immediately with a
  **Loading actions…** placeholder while the catalog resolves, focus moves into
  the popup, and **Escape** closes it, returning focus to the tree row.
- **Right-click a recycled row** (a page, asset, or folder listed under
  **Recycling**) also offers **Restore** and **Purge** — the same actions as the
  reduced-actions toolbar, without requiring toolbar buttons. **Restore** returns
  the row to its original folder (`PUT /rest/folders/recycle/restore/{guid}`);
  **Purge** asks for confirm, then permanently deletes it
  (`DELETE /rest/folders/recycle/{guid}`). HTTP **403**, **404**, or **409**
  names the row and leaves the list unchanged. A live (non-recycled) row never
  shows **Restore** or **Purge**.
- When you select a content item, the shell keeps that cascading tree and may add
  content-type **New** commands under an existing menu. It does not replace the tree with
  a flat list of every allowed command.
- When only a folder is active, the shell loads the same cascading action tree.
  **New Item** without type children opens **Choose a content type** (same create
  path as a type under **New**). It does not fail with a toast that says to
  choose a type from a menu that is not there.
- **Desktop-only** actions (for example custom application protocols that only DCE can run)
  are **hidden** in the web shell so operators are not offered controls that cannot succeed
  in the browser.
- Actions of type **context menu** appear on right-click, not as permanent toolbar buttons.
- Workflow transition triggers (when available for the selected item) appear as a labeled
  **one-click button group** on the toolbar and in the context menu (not a dropdown).
  Select a **page or other workflowed content item** — **folders** (including Sites
  and folder rows in the list) do not show Workflow transitions. Invoking a listed
  trigger (for example **Expire** on a Public FastForward page) performs the
  transition; it does not fail with HTTP 500 *Failed to perform a transition*.
  With two or more rows checked, the toolbar group shows only transitions shared by
  every selected page or asset. One confirm applies that trigger to each of them
  and skips folders. A failure on one item names that item; it is not full success.
- If the catalog cannot be loaded, the **Server actions** region stays visible with a short
  error message (and an empty-action placeholder) rather than disappearing from the page.

Selecting a server action either navigates to a product-safe same-origin URL or refreshes the
list after a client-handled command (for example a workflow transition).

### Toolbar keyboard operation

The **Server actions** toolbar is fully operable without a pointer
(WCAG 2.1.1). **Tab** moves between the toolbar controls (each open
dropdown is a single tab stop). With a dropdown open, **ArrowDown** and
**ArrowUp** move across its items (wrapping at the ends), and **Home** /
**End** jump to the first / last item. Pressing **ArrowDown** (or
**ArrowUp**) on a closed parent opens it on the first (or last) item.
**Escape** closes the menu and returns focus to the parent button;
**Tab** closes the menu as focus leaves. The labeled **Workflow** group
answers the same movement keys across its one-click triggers.
Type-ahead (jump-to-letter) is not offered.

## Status bar and DCE chrome-model parity

Desktop Content Explorer drove its chrome (main menu bar, toolbars, status bar,
action menus) from the UI content in context, configurable in Workbench. The
modern shell mirrors that model element by element:

| DCE chrome | Modern shell |
|------------|--------------|
| Main menu bar (Content / View / Help) | **Menu bar** region (`ContentExplorerMenu.xml` mirrored in `menuBarModel.ts`); dropdown items carry matching shell-command glyphs |
| Action toolbar | **Reduced actions** + **Server actions** labeled toolbar rows; DCE-familiar icon+label affordance, shared with the row context menu |
| Status bar (selection counts, folder/item counts, operation feedback, user/context readout) | **Status bar** footer under the list |
| Context-sensitive action menus (`ActionMenuVisibilityContext` / `uiContexts`) | Evaluated client-side before the toolbar and context menu render (see below) |

The **status bar** always renders under the folder list:

- **Selection** — `N items selected` while rows are checked, `Selected: <name>`
  for one active row, `No selection` otherwise.
- **Folder** — `<count> items in <path>` for the open folder, `No items in
  <path>` for an empty folder, `Loading items for <path>` while the list
  loads, `No folder open` when nothing is open.
- **Operation** — the outcome of the last menu command (`role="status"`,
  announced politely): success text or the same named HTTP **400** / **403**
  / **404** / **409** error the header banner shows; `Ready` when nothing
  has run yet.
- **User** — `Signed in as <user>`, with an `(Admin)` marker for admin
  sessions.

**Workbench visibility rules are honored.** Each server action may carry
visibility contexts (Workbench numeric ids `1`–`11` or alias spellings such
as `checkoutStatus`, `roles`, `locales`) whose listed values *hide* the
action when they match the current environment — the same hide-on-match
semantics DCE used. The shell evaluates the rules it can resolve and hides
matching actions from **both** the toolbar and the right-click menu,
including whole cascade parents whose every child is hidden:

| Evaluated rule | Fact source |
|----------------|-------------|
| Checked-row count vs multi-select support | `SupportsMultiSelect` action property |
| User roles | Bootstrap session identities |
| Session locale | Bootstrap locale |
| Row access band | Selected row's folder-access band |
| Checkout status | Selected row identity (`POST /rest/explorer/identity/batch`) |
| Content-type / object-type / workflow ids | Selected row identity (same batch endpoint) |
| Community id | Selected row identity (same batch endpoint) |
| Assignment type (your workflow assignment level for the item: none / reader / assignee / admin) | Selected row identity (same batch endpoint) |
| Publishable type (the item's workflow-state content-valid flag) | Selected row identity (same batch endpoint) |

Community-scoped rows are only returned when the caller session verifies
membership in that community (or the Admin role when the session carries
no community list). Without a verifiable session the row is omitted, so
the endpoint never discloses checkout status or numeric ids for items
outside the caller's communities. Ids that do not resolve to an item are
omitted the same way: the batch returns HTTP 200 with only the known rows.

Rules the shell cannot resolve yet stay permissive: the action remains
visible, exactly as before this change. The only fact not available is
the client-context token. Assignment type and publishable type are
resolved by the identity batch for workflow-managed items; when an item
has no workflow or state, they stay unresolved and the action remains
visible rather than being hidden.

**Per-mode `uiContexts` are enforced.** The modern shell claims one UI
mode — the Content Explorer view it succeeds (`Content Explorer`) — and
an action scoped (via Workbench "Used in") exclusively to other modes is
hidden from **both** the toolbar and the right-click menu, mirroring how
DCE showed an action only in its configured modes. Enforcement happens
in two places with the same rule: the server hides foreign-mode menus in
the catalog tree when the shell passes its claim
(`GET /services/actions/find?uiMode=Content%20Explorer`), and the shell
evaluator applies the same claim to menus merged in from other endpoints
(content-type / template menus). An action with no `uiContexts` entries
is visible in every mode; an entry the shell cannot resolve (blank mode
id and blank mode name) stays permissive, exactly as before this
change.

The shell claims only the main display area mode (`CXMAIN`), not the
navigation pane mode (`CXNAV`). The installer seed scopes six actions
solely to the navigation pane — the **Create New** menu family, **Save As**
(new-search context), **Delete Search** (saved-search context), and
**Search Within Folder** — because in DCE those are tree/search surfaces,
never main-toolbar items. Explorer already covers each of them in its own
chrome (inline tree create, the create commands, saved-search management,
and folder-scoped search), so navigation-pane-only actions stay hidden
from the shell toolbar and right-click menu by design. If a legacy
navigation-pane action you rely on does not appear, use the matching
Explorer chrome above instead of re-scoping the menu to `CXMAIN`.

## Folder security

Open folder ACL and properties from either:

- The **Security** button on the Explorer view-tools toolbar (always visible next to
  **Refresh**), or
- **View → Folder Security**

Both commands toggle the same **Folder security** panel. When a folder is selected
(or the tree folder id can be resolved), the panel loads that folder’s permissions.
When no folder is in context, Explorer shows a short hint to select a folder first.

The panel is product React chrome on `spa.jsp?entry=explorer`. It does not open the
legacy miller-column Finder. Site admins with ADMIN access on the folder can edit
principal lists and **Save** ACL rows for the selected folder. Save uses
`POST /Rhythmyx/services/pathmanagement/path/saveFolderProperties`. A missing
folder is HTTP **404** and a caller without ADMIN on that folder is HTTP **403** —
neither is treated as a successful save; Explorer shows the error on the panel.
Other users see a read-only view.

**Add principal** on any Admin / Write / Read / View list opens a row with a visible
**Principal type** selector (**User** or **Role**) and a visible **Principal name**
label. The type decides whether the saved ACL row is a `USER` or a `ROLE` principal;
the type shown next to each existing row is the type that round-trips on save and
reload, so a role granted here (for example the **Admin** or **Designer** role) stays
a role, not a user name. Typing two or more characters in the name field offers
directory suggestions from the existing list endpoints —
`GET /Rhythmyx/services/users/list/{pattern}` for users and
`GET /Rhythmyx/services/roles/list/{pattern}` for roles (the typed text filters the
listed names). Picking a suggestion fills the exact directory name. **Searching
principals**, **No matching principals**, and **Principal directory lookup failed**
are shown as explicit states; a failed or empty lookup never blocks you — the typed
name can still be added exactly as typed, with the selected type.

## Other View tools

From the **View** menu you can also toggle:

- **Folder security** — same panel as the view-tools **Security** button (see
  **Folder security** above). ACL and folder properties for the **selected folder**
  (tree or list): community, community id, locale, display format, and workflow id,
  plus named **user and role** identities on the Admin / Write / Read / View lists
  (seed folders typically list the **Admin** and **Designer** roles). Administrators can
  add or remove principals — choosing **User** or **Role** per principal in the
  add-principal row, with directory autocomplete from the users/roles list endpoints
  (see **Folder security** above) — and edit locale (and other persistable fields), then **Save**.
  Removing your own user name or a role you hold from a list prompts a self-lockout
  confirmation before save. Without a selected folder the shell shows a select-folder
  hint instead of a blank panel.
- **Translations**, **Relationships**, and **Dependencies** — advanced item tools when a
  **page or asset** is selected (not a folder or site). On sample FastForward
  sites, expand a site in the tree, open a section folder (for example
  **AboutEnterpriseInvestments** — not only a `Pages` folder), and select a
  content row. Under **Assets**, select a library asset (including auto-named
  items such as `New-percSimpleTextAsset-…`) the same way. **View → IA
  Relationships** or **View → Dependencies** then mounts the matching panel
  (loading, results, or empty). **Dependencies** calls
  `GET /Rhythmyx/rest/content-explorer/relationships/{contentId}/summary`
  (read-only; that view does not create or delete relationships). Expanding a
  dimension calls
  `GET /Rhythmyx/rest/content-explorer/relationships/{contentId}/details/{dimension}`
  and lists the dependent items with **Open** (editor) and **Reveal** (browse
  to the item's folder) actions. **IA
  Relationships** uses the same summary and lists removable rows from
  `GET /Rhythmyx/rest/content-explorer/relationships/{contentId}/edges`.
  **Remove** on one row asks for confirmation. **Cancel** leaves the
  relationship. **Remove relationship** calls
  `DELETE /Rhythmyx/rest/content-explorer/relationships/{contentId}/edges/{relationshipId}`
  and refreshes the list only after HTTP 204. HTTP **400**, **403**, and
  **409** stay on the panel and do not show *Relationship removed*.
  **Remove all relationships** asks once, then deletes every owned non-folder
  row with the same DELETE. **Cancel** deletes nothing. The panel shows
  *Relationships removed* and none of those rows only when every delete
  succeeds. If any call returns HTTP **400**, **403**, or **409**, the panel
  shows the error and does not claim that every relationship was removed.
  A folder row (`rs_folder` / `folder`), if present, has no Remove control and
  is left in place. Folder membership is otherwise not listed. A folder with no page or asset selected keeps
  the select-item hint and does not claim a relationship was removed, added, moved, moved to another slot, linked into a slot, opened, or its snippet template changed.
  **Add relationship** asks for a target content id and a non-folder relationship
  type (for example **Translation**). **Cancel** does not call the server.
  **Add relationship** in the dialog calls
  `POST /Rhythmyx/rest/content-explorer/relationships/{contentId}/edges`
  with `targetItemId` and `configName`. The new row appears in the list, and
  the panel says *Relationship added.*, only after HTTP **201**. HTTP **400**,
  **403**, and **409** stay on the panel and do not show *Relationship added*.
  Folder relationship types are refused. **Move up** and **Move down** appear
  on owned Active Assembly rows (category `rs_activeassembly`) that share a
  slot, when that row is not the first or last Active Assembly relationship
  in that slot. The first row in the slot has no **Move up**. The last has no
  **Move down**. A single Active Assembly row in a slot has neither control.
  Rows in a different slot are not one position away. Translation rows and
  folder rows are not reordered from this list. **Move up** or **Move down** asks
  for confirmation. **Cancel** does not call the server and leaves the list
  order unchanged. **Move relationship** reuses the editor reorder API,
  `POST /services/assembly/slot-relationships/{relationshipId}/move`, with
  `direction` `UP` or `DOWN`. The list order changes, and the panel says
  *Relationship moved.*, only after HTTP **204**. HTTP **400**, **403**, and
  **409** stay on the panel, keep the previous order, and do not show
  *Relationship moved*. **Open** on a row that has a related content id asks
  for confirmation. **Cancel**, or dismissing the dialog, does not open the
  editor and does not change the Explorer selection. **Open related item**
  reads `GET /services/itemmanagement/item/fields/{id}` and opens the React
  Content Editor (`spa.jsp?entry=editor&contentId=`) only after that id is
  known and the read succeeds. The panel says *Opened the related item in
  the editor.* only then. The Explorer selection stays on the original item.
  A folder relationship (`rs_folder` / `folder`) and a row with no content id
  have no **Open** control and do not claim the editor opened. HTTP **403**
  and **404** stay on the panel, do not show *Opened the related item in the
  editor.*, and leave the Explorer selection in place. Opening a related item
  is not an Active Assembly slot-canvas open and not an editor field save.
  **Preview snippet** appears on an owned Active Assembly row that has both a
  related content id and a snippet template. It resolves
  `GET /services/assembly/preview-location?contentId=&templateId=` for that row
  and opens the assembler render in a new window (the classic per-row eye-icon
  shape — not an in-place frame). Translation rows, folder rows, and rows with
  no snippet template have no **Preview snippet** control. A failed lookup stays
  on the panel and opens nothing.
  **Change template** appears on an owned Active Assembly row that has a slot.
  Translation rows, folder rows, and Active Assembly rows with no slot do not
  show it. The dialog lists snippet templates allowed for that same slot
  (`GET /services/assembly/slot-relationships/allowed-templates?slotId=`).
  The slot itself is not changed. **Cancel** does not call the server and
  leaves the row's snippet template as it was. Choosing nothing, or choosing
  the template the row already shows, does not call the server and does not
  show *Snippet template changed.* **Change snippet template** calls
  `POST /services/assembly/slot-relationships/{relationshipId}/template-slot`
  with that row's current `slotId`, the chosen `templateId`, and the row's
  current sort position as `index`. The first item in the slot is index `0`,
  and that `0` is sent, so the snippet stays in place. Leaving `index` off
  would append the snippet to the end of the slot. The list
  shows the new template, and the relationship id returned by that call, only
  after the call succeeds. HTTP **400**, **403**, and **409** stay on the
  panel, keep the previous template, and do not show *Snippet template
  changed.* A folder relationship does not claim a template change. This does
  not move, add, or remove the relationship, and it does not change the
  editor Related content template control. This is not the editor Related
  content reorder and not a folder move. **Move to slot** appears on an
  owned Active Assembly row that already has a slot. Translation rows,
  folder rows, and Active Assembly rows with no slot do not show it and do
  not claim a move. The dialog lists other slots on the same page
  (`GET /services/assembly/slot-relationships/canvas?ownerId=`). The current
  slot is not a choice. This is not **Move up** or **Move down**, and it is
  not **Change template** (that write stays on the same slot). **Cancel**,
  or choosing nothing, does not call the server and leaves the row in the
  source slot. **Move to slot** calls
  `POST /services/assembly/slot-relationships/{relationshipId}/template-slot`
  with the destination `slotId` and the row's current `templateId`. The
  sort index is omitted, so the snippet is appended on the destination
  slot instead of keeping its source position. The row is listed under the
  destination slot, and no longer under the source slot, only after that
  call returns the destination slot. HTTP **400**, **403**, and **409** stay
  on the panel, keep the previous slot, and do not show *Relationship moved
  to the other slot.* A folder selection keeps the select-item hint and does
  not claim a move. **Link existing item** is on a slot that already lists
  an Active Assembly row. It is not **Add relationship** (that writes a
  non-folder relationship type and does not choose a slot) and it does not
  create a new item. Select the slot, or use **Link existing item** on that
  slot. The dialog asks for the id of a page or asset that already exists
  and a snippet template allowed for that slot
  (`GET /services/assembly/slot-relationships/allowed-templates?slotId=`).
  **Cancel**, a blank id, or an id that is not a page or asset does not call
  the server and does not list a new row. A folder row, a translation row,
  or any selection that is not a slot does not open the add and does not
  show *Item linked into the slot.* **Link into slot** calls
  `POST /services/assembly/slot-relationships` with the page as `ownerId`,
  the existing item as `dependentId`, the selected `slotId`, and the chosen
  `templateId`. The slot lists that item only after the call returns the
  same slot and the same item. HTTP **400**, **403**, and **409** stay on
  the panel, do not show *Item linked into the slot.*, and do not list the
  item in the slot. **Paste as link** is on a slot that already lists an
  Active Assembly row and is enabled once the Explorer clipboard holds a
  copied page or asset (Content menu, **Add to clipboard**). Select the
  slot, or use **Paste as link** on that slot. The dialog names the
  destination slot, the clipboard item ids, and the slot's first allowed
  snippet template — the same template the server-driven
  **Paste as link to slot** menu action would use. **Cancel**, an empty
  clipboard, or a cut clipboard does not call the server and does not list
  a new row. **Paste links into slot** calls
  `POST /services/assembly/slot-relationships` once per clipboard item
  with the page as `ownerId`, the clipboard item as `dependentId`, the
  selected `slotId`, and that template. The slot lists each item only
  after the call returns the same slot and the same item. HTTP **400**,
  **403**, and **409** stay on the panel, do not show *Items pasted as
  links into the slot.*, and do not list the items in the slot. This is
  not **Link existing item** (that links an id typed into the dialog) and
  it does not copy or move the item into a folder. **Create new item** is on a slot that already lists an
  Active Assembly row. It is not **Create Page** or **Create Asset** in a
  folder, and it is not **Link existing item** (that links an item that
  already exists and does not create one). Select the slot, or use
  **Create new item** on that slot. The dialog asks for a content type
  allowed for the slot
  (`GET /services/assembly/slot-relationships/allowed-types?slotId=`), a
  folder path, and a snippet template allowed for that slot
  (`GET /services/assembly/slot-relationships/allowed-templates?slotId=`).
  **Cancel**, a missing content type, a missing folder, or a missing snippet
  template does not call the server and does not list a new row. A folder
  row, a translation row, or any selection that is not a slot does not open
  the create dialog and does not show *Created the item in the slot.*
  **Create in slot** calls `POST /services/itemmanagement/item/create` with
  that content type and folder, then
  `POST /services/assembly/slot-relationships` with the page as `ownerId`,
  the new item as `dependentId`, the selected `slotId`, and the chosen
  `templateId`. The slot lists the new item only after the link returns the
  same slot and the same item. The React Content Editor
  (`spa.jsp?entry=editor`) opens only after that link succeeds. HTTP
  **400**, **403**, and **409** on create or on the link stay on the panel,
  do not show *Created the item in the slot.*, do not list the item in the
  slot, and do not open the editor. An empty selection or a folder
  selection keeps the select-item hint and does not claim a relationship was
  added, moved, moved to another slot, linked into a slot, created in a slot, opened, or its snippet template changed. When the
  item has relationship buckets, taxonomy nodes, local links, or Active
  Assembly links, those edges are listed. When every count is zero the panel
  says **No known dependencies for this item** — that is not a successful
  edit and not a blank panel. HTTP **403** is *You do not have permission to
  perform this action*. HTTP **404** (unknown content id) is **This item was
  not found.** Neither status is shown as an empty graph. An **Admin** session
  does not see the permission message for a selected asset; that message
  is reserved for a true authorization failure. List row ids may be
  GUID-shaped (`1-101-708`); both panels use the last segment as the content
  id, not a trailing timestamp on the asset title. A folder-only or empty
  selection keeps the select-item hint. See **Translations** below for locale
  variants.
- **Clipboard** — copy/cut staging panel. **View → Clipboard** always opens
  the panel (even when empty) and shows a check mark while it is visible.
  Use **Content → Add to clipboard** after multi-select to put items on the
  clipboard and open the panel (including **Sites** rows). Do not click
  **View → Clipboard** again after Add — that hides the already-open panel.
  Select the destination folder in the tree or list, then **Paste** on the
  clipboard panel. Paste copies (or cuts) each clipboard item **into that
  destination** using public REST `POST /rest/folders/copy/item` (pages,
  assets, and generic custom-type items), `POST /rest/folders/copy/folder`
  (folders), or the matching `move/item` / `move/folder` endpoints for Cut.
  The panel labels each staged row Folder, Page, Asset, or Item — rows of
  custom content types are Items, not Pages. Missing destination is HTTP
  **404**; non-admin callers receive **403**; pasting a folder into itself is
  **409**. Paste is not the reduced-actions Copy destination picker.
- **Paste as Link** — share clipboard items into the destination folder
  **without cloning them**, using public REST
  `POST /rest/folders/link/item` (a `MoveFolderItem` body with `itemPath` +
  `targetFolderPath`). The item keeps its existing folders and gains the
  destination as an additional parent, so one page or asset can be listed in
  several folders while staying a single content item. The clipboard panel
  offers **Paste as Link** next to **Paste** whenever a destination folder is
  selected (read-only destinations stay disabled). Linking never clears the
  clipboard, so the same items can be linked into further folders. Missing
  item or folder is HTTP **404**; non-admin callers receive **403**; an
  already-linked item is **409**. Paste as Link is not Copy (which clones)
  and not a slot link.
- **Unlink from Folder** — remove a page, file, or asset from the open
  folder **without recycling it**, using public REST
  `POST /rest/folders/unlink/item` (a `MoveFolderItem` body naming the item
  in `itemPath` and the folder to leave in `targetFolderPath`). Explorer
  asks for an explicit confirm first; after HTTP 200 the name leaves the
  open-folder list while the content item itself survives in its other
  folders. Removing the item's last remaining folder is refused with HTTP
  **409** — an item is never silently orphaned. Missing item or folder is
  HTTP **404**; non-admin callers receive **403**. Unlink is not Delete /
  Recycle (which moves the item to Recycling) and not Purge (which destroys
  it).

## Recent items

**View → Recent** (or the **Recent** button in the view tools) opens the
**Recent** quick-access panel. It lists the last 10 items you opened in
Content Explorer — pages, assets, generic custom-type items, and folders —
most recent first. Opening
an item again moves it to the top; the list is kept per signed-in operator
in the browser (local storage), so it is not shared across browsers or
operators and it never calls the server to load.

- A **page or asset** row re-opens the item in the content editor.
- A generic **item** row (a custom content type) re-opens in the editor
  with that row's own content type.
- A **folder** row browses back to that folder in the list.
- Every row is a button, so Tab reaches it and Enter (or Space) activates
  it. Each row also has a **Remove from recent items** control; **Clear
  recent items** empties the whole list.
- An entry whose item was deleted is dropped from the list when you
  activate it. The panel says the item is no longer available — it does not
  show an error.

## Favorites (My Pages bookmarks)

**View → Favorites** (or the **Favorites** button in the view tools) opens the
**Favorites** panel. Content Explorer uses the same server-side bookmark set as
**Home → My Bookmarks** — the current user's `Page.bookmarkedUsers` /
`User.bookmarkedPages` via `GET /Rhythmyx/services/itemmanagement/item/mycontent`
— so starring a page in Explorer and refreshing Home shows the same page, and
unstarring in either place removes it from both.

- **Star a page in the list.** Every bookmarkable row (a page or other
  non-folder item with a content id) has a star toggle in the list's favorite
  column: `☆` when the page is not a favorite, `★` when it is. Clicking the star
  adds (`PUT …/itemmanagement/item/addtomypages/{id}`) or removes
  (`DELETE …/itemmanagement/item/removefrommypages/{id}`) the bookmark without
  selecting or opening the row. While the save is in flight the star is
  disabled and announced as busy.
- **Star the selected page from the item toolbar.** Selecting a bookmarkable
  page puts a **Favorites** star toggle next to the server actions in the item
  action toolbar; it reflects the same bookmark state and calls the same
  add/remove endpoints.
- **Pages only — folders are not bookmarkable.** Classic My Pages (and the
  proven Home bookmark helper) only stores pages. Folder and site rows render
  **no** star control (an empty cell rather than a broken affordance), and
  folder-only selections show no toolbar star. This release does not add a
  separate per-user folder-pin store; the panel says so in its empty state.
- **Favorites panel rows** list exactly the user's bookmarked pages with the
  full existing Explorer row actions: **Open** (opens the page in the content
  editor and records it in recent items, like activating an Explorer row),
  **Preview** (Finder-equivalent page preview), **Edit** (opens the page in the
  content editor in edit mode), and **Remove from Favorites** (unstars through
  the same `removefrommypages` call, removing the row immediately). Every row
  control is a native button, so Tab reaches it and Enter (or Space) activates
  it; grid row keyboard navigation is unchanged.
- **Empty state.** When the user has no bookmarked pages the panel shows a
  localized empty-state message with a hint that favorites list pages only.
- **Errors.** A failed load or save stays in the panel/header as an error
  alert; the star never flips to the wrong state on a failed save.

## Translations

Open **View → Translations** after selecting a **page or asset** in the list (or use
**Translate** on Server actions / the item context menu).

The panel shows **this item’s current locale** and **related locale variants**, and lets
an authorized user **Create variants** for catalog locales the item does not already
have. Each variant row includes **Open locale copy**. Confirm **Open this translation
variant in the editor?** to open that existing locale copy in the React editor
(`spa.jsp?entry=editor`). **Cancel**, or a row with no variant, does not open a
window. The **current locale** readout always shows the item’s real locale code
(for example `en-us`). When the item has no stored locale value (as on some
seeded content), the REST façade reports the system default locale instead of a
blank value, so the editor never shows a bare unknown. Explorer checks the variant (`GET /services/itemmanagement/item/fields/{id}`)
before navigating. HTTP **403** and **404** stay in the translations panel and are
not a successful open. A **folder** is not opened as a translation variant.
A **Filter locale variants** search box above the table narrows rows by locale code,
role, or content id as you type; a filter with no matches shows a no-match state
instead of the table, and clearing the filter restores every row. Creating a new
variant keeps its success notice while the list reloads to include the new copy.
The create form has its own **Filter target locales** search above the target
checkboxes: typing narrows the list by language name or code
(case-insensitive), a filter with no matches names that filter instead of the
checkboxes, and **Create variants** stays disabled until at least one locale is
checked. Clearing the search restores every target without dropping checked
locales, and the search clears after a successful create.
Create-variant maps HTTP **403** (not allowed), **404**
(source item missing), and **409** (that locale copy already exists). Explorer list rows identify items with a Percussion content id. Page and asset
rows expose that id as a GUID (`host-type-uuid`, for example `16777215-101-551`) on
the row — the same key Translations GET accepts. The panel sends that **full GUID** on
`GET /rest/content-explorer/translations/{itemId}` (the REST façade also accepts a
bare numeric content id such as `551`). Create-variant still posts the numeric
content id. Stripping a GUID to its last segment for the GET (`…/translations/551`)
fails with **Item not found**. That GUID form must not fail with “Selected item does
not have a numeric content id.”

**Folders and sites** have no content id. With Translations open and only a folder or
site selected, Explorer shows a select-item hint instead of the live panel.

In-flight translation queue status is not available (product disposition).

## If Content Explorer cannot start

If the Explorer area shows a short error that the **application session is not
available** instead of the tree and list, the page did not receive the usual
authenticated SPA session. Reload the page, or sign out and sign in again, then
open **Explorer** from the product navigation. Do not use a bookmarked editor
URL that embeds Explorer without the SPA shell.

## Related

- [Content Editor](id:admin-content-editor)
- [Active Assembly](id:admin-active-assembly)
- [Design templates](id:admin-design-templates)
- [Sites & content structure](id:admin-sites)
- [Users, roles & security](id:admin-users-roles)
- [Publishing](id:admin-publishing)
