---
id: admin-developer-content-types
title: Developer Content Types
description: Create, rename, or delete a content type from Developer chrome, edit (design lock), set a label, set or clear the description, mark or clear required on one local field, mark or clear searchable on one field, enable or disable, toggle type-level search indexing, set icon strategy, add or delete local fields from Developer Content Type detail, create, update, rename, or delete child field sets and target one when adding local fields, include system or shared fields from Developer detail, detach one shared field from Developer detail, export or import design XML from Developer Content Types chrome, save allowed workflows, templates, item-level exits, control property values, field choice catalogs, and field-rule expressions, and save or cancel a content type edit from Developer detail chrome
version: "8.2"
order: 42
tags: [admin, developer, content-types]
---

# Developer Content Types

**Developer → Content types** lists design content types (with client-side **Search** filtering and Workbench **User folders** organization via `USER_FILE` / `PSHierarchyNode`: create, rename, delete folders, filter by folder or **Unfiled**, and move content types into folders from the catalog **Folder** column), **creates** a new type,
and opens a Workbench-style multi-tab detail editor (auto-collapsing the shell's right context rail for full editing width). Design edits and **delete** use an **Edit / Save / Cancel** workflow over an explicit **design-session lock**: **Edit** acquires the lock, **Save** persists and releases it, **Cancel** discards and releases it, and a lock-status icon shows lock user, lock time, and last-save details. The toolbar sits in the sticky header alongside **Export XML** and **Rename content type** so two Admins cannot overwrite or remove the same type at once.

## Editor tabs

| Tab | Contents |
|-----|----------|
| **Fields** | Default tab: local fields table and add form, **Include system or shared field**, and inline **Field required** / **Field searchable** quick-save controls. The fields table scrolls horizontally when needed and its scroll region can be focused with the keyboard (arrow keys scroll it). |
| **Field config** | **Field properties** (storage size, default value, mime type mode/value, mnemonic, error label, summary/preview/clear-binary flags, and full-text search flags: multi-field query, enable search transformation, tokenize search content, user customizable), **Control properties**, **Field choices** (including lookup URL parameters), and **Field rules**. |
| **Child sets** | Child field sets associated with the content type: create, edit display metadata (label, error label, repeatability / row count, parent-mapper order), rename, and delete sets. |
| **Templates & Workflows** | **Allowed templates** and **Allowed workflows** associations. |
| **Properties** | **Enabled**, **Hidden from menu**, and **Search indexing** toggles, **Icon strategy**, **Name** / **Label** / **Description** (plus inline **Set label** / **Set description**), and any server-reported design gaps (genuine semantics/limitation notices; shipped editor features no longer appear). |
| **Exits & Security** | **Item-level exits** and **Object ACL** permissions. |

Admins can **create** a content type from this catalog (**New content type**) or with
`POST /services/contenttypes`
(JSON `name` required; unique, no spaces; optional `label` / `description` / `enabled` /
`allowedWorkflows` / `defaultWorkflow` — initial workflows are applied in the same create flow;
an unknown workflow name is **400** and nothing is saved). Community visibility is not a
create-time property: it is controlled by ACLs after creation.
That call persists the type (Workbench Finish). Create and save share the packed
NODEDEF design-object id for the new type (the default editor template id `0` is
not used as the lock or persist identity). A successful create is then
`GET /services/contenttypes/{name}` **200** and the catalog lists the new row.
The new type gets its own content table and a local text field named `title`
(so the content editor can start). Add or remove fields from the detail after that.
Duplicate or reserved system names
(for example **Folder**) are **409**. Invalid names (blank, spaces, wildcard)
are **400**. Non-Admin callers are **403**. Integrators can also **import** one
Workbench-equivalent `ItemDefData` design XML with Admin
`POST /services/contenttypes/import` (CD-14; create only; duplicate name **409**;
invalid XML **400**; the new object's create lock is released and existing types
are not stolen). This chrome includes **export** (detail **Export XML**) and **create-only import**
(catalog **Import XML**). After clicking **Edit** to hold the design lock,
operators can **rename** the type
(detail **Rename content type**), **add** and **delete local fields** from Content
Type detail (see **Local fields** below).
The add call creates the backend column **before** the content editor application is
re-initialized. After a held lock, the detail **Include system or shared field**
picker includes an existing catalog field
(`POST /services/contenttypes/{idOrName}/fields/include`; origin stays
system/shared). Duplicate include is **409**. Unknown catalog field is **404**.
Invalid `fieldType` is **400**. Integrators can also call
`POST /services/contenttypes/{idOrName}/fields` (JSON `name` required; origin
is always `local`) and
`DELETE /services/contenttypes/{idOrName}/fields/{fieldName}`. Duplicate field
names are **409**. Unlocked is **409**. System and shared fields cannot be removed
here (**400**). Include an existing system or shared field with
`POST /services/contenttypes/{idOrName}/fields/include` (JSON `name` and
`fieldType` `system` or `shared`; origin is not copied as local). Duplicate
include is **409**; unknown catalog field is **404**. Optional `fieldSet` on
local create targets or creates a named child field set: the first field in a
new set provisions its own backend table (`<PARENT>_<SET>`, with `SYSID` /
`SORTRANK` keys plus the `CONTENTID` / `REVISIONID` parent link) and the
content-editor table wiring, so design save succeeds on the new set.
Shared field
**files** are a separate design object: Admin-only `GET /services/sharedfields` and
`GET /services/sharedfields/{idOrName}` (catalog), plus
`POST /services/sharedfields`, `PUT /services/sharedfields/{idOrName}`, and
`DELETE /services/sharedfields/{idOrName}` (create / save / delete; the shared
definition is locked for the request). Nested
`POST /services/sharedfields/{idOrName}/fields` and
`DELETE /services/sharedfields/{idOrName}/fields/{fieldName}` add or remove
fields (backend column + display mapping). Control property values use
`GET`/`PUT /services/sharedfields/{idOrName}/fields/{fieldName}/controlProperties`
(request lock released on save). **Developer → Shared Fields** chrome can
create, save, and delete a **group**, add or delete nested fields, and save
control properties and choices. The content-editor **system definition** (global system fields) is a
separate singleton: Admin-only `GET /services/systemdef` and
`PUT /services/systemdef` (patch existing field properties under a request lock).
Nested `POST /services/systemdef/fields` and
`DELETE /services/systemdef/fields/{fieldName}` add or remove system fields
(backend column on `CONTENTSTATUS` plus display mapping). POST creates the
column when it is missing; DELETE drops it when present and still succeeds if
the column was never created (other drop failures do not save the catalog).
Field names cannot be SQL reserved words (`SELECT`, `USER`, `TABLE`, `ORDER`).
Duplicate field names are **409**.
System-mandatory and system-internal fields cannot be deleted (**400**).
**Developer → System definition** exposes save / add / delete for those field
properties (request lock released on save). Control, stylesheet, and application-flow
editors live on **Developer → System definition**, not this content-type chrome. See
[Developer System Def](id:admin-developer-system-def). Admin `GET /services/contenttypes/{idOrName}/export`
downloads Workbench-equivalent design XML (CD-14; no lock steal). REST import of
that XML is `POST /services/contenttypes/import` (above). Developer **Content
types** chrome exposes the same pair: **Export XML** on the detail toolbar and
**Import XML** on the catalog (create only; duplicate name **409**; invalid XML
**400**). See
[REST API](id:developer-rest).

This is **not** the full Workbench field-rule editor. The detail table still
shows rule **flags** (validation / visibility / transforms present). After
**Edit**, **Field rule expressions** lets you edit validation, visibility,
input translation, output translation, field-validation **apply-when** text
(one expression per line), and **read-only (editability)** rules (row
add/edit/reorder/remove controls) and save with the same **Save** control. Integrators can also
call REST
`GET`/`PUT /services/contenttypes/{idOrName}/fields/{fieldName}/ruleExpressions`
(held design lock for PUT). Item-level pre/post exits and validations (CD-09)
are edited from this detail chrome after **Edit** (see below), or via
`GET`/`PUT /services/contenttypes/{idOrName}/itemExits` after a held design
lock. Item-level input translations must be request pre-processors (for
example `sys_cleanReservedHtmlClasses` or `sys_itemHTMLEncodeTransformer`),
not field UDFs such as `sys_ToUpperCase` (those stay on field rule
expressions). Omitting `preExits`/`postExits` leaves pipe extensions
unchanged. Apply-when conditions on item-level translations and validations
are writable after **Edit** (see **Item-level exits**). Field **choice catalogs**
(source, local entries, filter, null-entry, default-selected) are edited
from **Control property values** after **Edit** (see **Field choice catalog**
below).

## Readback

The catalog table is a thin read: it lists label, name, GUID, and
description from `GET /services/contenttypes` and carries no field,
workflow, template, choice, or exit payload. Opening a row loads the detail
from `GET /services/contenttypes/{idOrName}` and shows the title, the
committed name with its GUID, and the label and description text. Packaged
types (for example `percPage`) read back with zero writes: the row renders
from the thin list and the detail renders without creating, renaming, or
deleting anything. A type created through the shell
(`POST /services/contenttypes`) reads back in the detail (title, committed
name, label, description) and as a new catalog row showing that
description; removing it is a held-lock
`DELETE /services/contenttypes/{idOrName}` (`204` on success; an unlocked
DELETE is `409`), after which the catalog no longer lists that name.

## Load failure and retry

The catalog rows render only after `GET /services/contenttypes` succeeds.
When that load fails, the panel names the failure (**Could not load content
types**, plus the status or transport reason) instead of showing an empty
catalog, and offers **Retry**, which reloads the list. There is no REST gap
behind this screen: both the thin list (`GET /services/contenttypes`) and
the row detail (`GET /services/contenttypes/{idOrName}`) are public REST
(see the gap map `docs/ai-generated/tasks/developer-module-p0/content-type-api-gaps.md`).
Write and design-lock gaps (field-rule save, SPA choice/locale editors) are
documented under their own sections below, not here.

## Empty catalog

An empty catalog shows a named empty state (**No content types returned**)
followed by an actionable hint (**No content types yet — use New to create
one**) and a **New content type** button that opens the same create chrome
as the catalog header, so the first type can be created without leaving the
panel.

## Product path — create a content type

1. Sign in as **Admin**.
2. Open **Developer → Content types**, or deep-link
   `spa.jsp?entry=developer&section=content-types`.
3. Click **New content type**. Create is a three-step wizard (shared
   create-wizard chrome, #7493): step **1. Name and label** takes the unique
   **Name** (letters, digits, underscore, and period; no spaces) plus the
   optional **Label**. **Continue** stays disabled until the name is valid;
   going back to an earlier step is always allowed from the step indicator.
   Step **2. Details** takes the optional **Description** and **Enabled**
   (defaults to on). Step **3. Communities and workflows** (optional) lists the
   server communities for reference — community visibility is ACL-owned and is
   not set here — and lets you pick the initial **allowed workflows** and the
   **default workflow**; picked workflows are saved with the new type. Leave
   every workflow unpicked to keep the server default. Then **Create content type**.
4. Click **Create content type**. The product calls
   `POST /services/contenttypes` and opens the new type's detail panel.
   **Back to list** shows the type in the catalog.
5. Duplicate names (including reserved types such as **Folder**) show an error
   (**409**). Invalid names (blank, spaces, wildcard) cannot be submitted; if
   REST rejects them they are **400**. Non-Admin callers are **403**.

## Product path — copy a content type

Admins copy a type from the **Content types** catalog. The copy is a distinct
content type (new internal name) and includes the source design fields. The
source is not locked or changed.

1. Sign in as **Admin**.
2. Open **Developer → Content types**.
3. Click **Copy** on the source row.
4. Enter a unique **New name** (letters, digits, underscore, and period; no
   spaces) and click **Review clone**. The **New name** input autofocuses when
   the copy form opens; **Escape** cancels the form without calling REST (same
   as **Cancel**, the typed name is discarded). When the form closes, focus
   returns to the **Copy** button on the source row. The panel discloses the deep-copy
   scope: fields, field sets, controls, choices, item exits, and type
   settings move to the new name, and the source is not locked or changed.
5. Confirm the clone (**Clone content type**) or go **Back** to edit the name.
   **Cancel** dismisses the clone at either step without calling REST — the
   typed name never materializes as a type. The product calls
   `POST /services/contenttypes/{idOrName}/copy` (Jackson root
   `ContentTypeName`) only after confirm, and opens the new type.
6. **Back to list** shows the copy in the catalog.
7. A duplicate name is **409**. An illegal name (blank, spaces, wildcard)
   cannot be submitted; if REST rejects it the status is **400**.
8. **Folder** and Managed Navigation system types (**percNavon** /
   **percNavTree** / **percNavImage** and their `rff*` aliases) cannot be
   copied. The product returns **400** with a message that the system content
   type cannot be copied. Non-Admin callers are **403**. Unknown sources are
   **404**.

## Product path — rename a content type

Admins rename a type from Developer Content Type **detail** after holding the
design-session lock. **Save** does **not** change the internal
name (bulk `PUT /services/contenttypes/{idOrName}` still does not rename).

1. Open the type and click **Edit** to acquire the design lock (the lock-status
   icon shows the locked state).
2. Change **Name** (letters, digits, underscore, and period; no spaces) and
   click **Rename content type**. The product calls
   `PUT /services/contenttypes/{idOrName}/name` (Jackson root `ContentTypeName`)
   while the lock is still held.
3. A following `GET /services/contenttypes/{newName}` is **200**. `GET` by the
   previous name is **404**. `GET` by id returns the new name.
4. Duplicate or reserved names (for example **Folder**, or another catalog type)
   show an error (**409** on the SPA; REST may also return **400** with an
   already-exists message). Blank, spaces, or wildcard names cannot be
   submitted; if REST rejects them they are **400**. Non-Admin callers are
   **403**.
5. Without a lock, Name stays read-only and Rename stays **disabled**. An
   unlocked REST `PUT .../name` is **409** and does not acquire the lock.

## Product path — edit, save, cancel

1. Sign in as **Admin** (or another user with Developer access and Admin REST
   rights for design lock/save). Edit acquires the design-session lock;
   Save persists and releases it; Cancel releases it without saving.
2. Open **Developer → Content types**, or deep-link
   `spa.jsp?entry=developer&section=content-types`.
3. Click **Open** on a catalog row (the type label), or create a type (above).
   The detail panel includes
   **Object ACL** as soon as the type opens, including while the field catalog
   is still loading.
4. The **detail toolbar at the top of the panel** (sticky) shows a
   lock-status icon plus **Edit**, **Save**, **Cancel**, **Export XML**,
   **Rename content type**, and **Delete content type**. The
   **Allowed templates** add/remove chrome are visible immediately (add/remove
   stay **disabled** until the type body has loaded and you hold the lock). The
   lock icon starts in the unlocked state (**Not locked** tooltip). Label, description, enabled,
   hide-from-menu, type-level
   search indexing, icon strategy, field flags, local field display labels, and
   association editors stay
   **read-only** until you hold the lock. You do not need to scroll past the
   fields table to lock or save. Enabled, Hide from menu, Search indexing, and Icon strategy
   stay disabled until you hold the lock; a failed lock (**409**) does not steal
   another user's lock or enable the checkboxes, icon source/value, template
   add/remove, control property value editors, or Save.
5. Click **Edit**. The lock icon shows the locked state (hover it for the
   lock user and lock time; click it for a toast with lock user, lock time,
   and last-save details). If another user already
   holds the lock, the panel shows an error naming the holder, **Edit** stays
   disabled, and a **Retry** button appears (the product
   does **not** steal the lock).
6. Change the **Description**, **Enabled** checkbox, **Hide from menu**
   checkbox, **Search indexing**
   checkbox, **Icon strategy**, a **local** field display label on the Fields
   table, and any other unlocked fields, then click
   **Save**. Save persists every section and releases the lock, returning
   the form to read-only. **Enabled** is written with a dedicated
   `PUT /services/contenttypes/{idOrName}/enabled` (CD-13), not the bulk
   content-type save. **Hide from menu** is the Workbench content-type
   visibility flag: hidden types stay out of runtime content menus. It is
   written with a dedicated
   `PUT /services/contenttypes/{idOrName}/hideFromMenu` (held lock; missing
   flag is **400**, unlocked or lost-lock save is **409**), and is also
   accepted on the bulk detail PUT (`hideFromMenu` omitted leaves the flag
   unchanged). `GET .../{idOrName}` reflects the flag after a successful PUT.
   **Search indexing** is the Workbench Properties **Enable
   searching for this Content Type** flag (root field-set `isUserSearchable`;
   default on). It is written with
   `GET`/`PUT /services/contenttypes/{idOrName}/searchIndexing` (CD-10) after a
   held lock, and is **not** the per-field **Searchable** column on the fields
   table. **Icon strategy** is written with
   `PUT /services/contenttypes/{idOrName}/icon` (CD-11; `none` / `specified` /
   `fromFileField`). `none` clears the value. A blank value when source is not
   `none` is **400**. This chrome does **not** upload icon binaries. Without a
   lock both checkboxes and icon editors stay disabled and a toggle cannot
   persist. An unlocked or lost-lock save is **409** and the panel shows the
   error. If `GET .../searchIndexing` fails (403 / 404 / 5xx), the checkbox
   stays at the Workbench default (**on**) and the panel shows a non-blocking
   load notice. A failed search-indexing save restores the last loaded value.
7. To change **Allowed templates**, follow **Allowed templates (after Edit)**
   below. Save persists and releases the lock in the same step.
8. Click **Cancel** to discard unsaved edits instead of saving: the lock is
   released without persisting and the form returns to its last saved state.
   **Back to list** also releases a lock you hold.

### Set a description (after Edit)

**Set content type description** writes the description only. The label and the
**Enabled** flag stay. The control is on the detail header and stays disabled
until you hold the lock.

1. Open the type. The stored description is shown under **Set content type
   description**. Typing in the main **Description** field does not change that
   text.
2. Click **Edit**, then **Set content type description**. Enter the new
   description, or leave it blank to clear the stored description. **Cancel**
   closes the editor and does not call the server. Saving the same description
   does not call the server. The input autofocuses when the editor opens;
   **Escape** cancels without saving, same as **Cancel**. When the editor
   closes (Escape, Cancel, or a successful save), focus returns to the
   **Set content type description** button, and the save confirmation is
   announced via a live region.
3. Click **Save description**. The request is
   `PUT /services/contenttypes/{idOrName}` with `description` only. Label,
   enabled, fields, workflows, and templates are omitted, so they stay. An
   empty description clears the stored description. After a successful save,
   the detail and the catalog description show the new value. HTTP 400, 403,
   and 409 leave the previous description on the page and do not show success.
   The lock stays held.

### Set a label (after Edit)

**Set content type label** writes the label only. The description and the
**Enabled** flag stay. The internal name stays. The control is on the detail
header and stays disabled until you hold the lock.

1. Open the type. The stored label is shown under **Set content type label**.
   Typing in the main **Label** field does not change that text. A blank stored
   label shows the internal name.
2. Click **Edit**, then **Set content type label**. Enter the new label, or
   leave it blank. **Cancel** closes the editor and does not call the server.
   Saving the same label does not call the server. The input autofocuses when
   the editor opens; **Escape** cancels without saving, same as **Cancel**.
   When the editor closes (Escape, Cancel, or a successful save), focus returns
   to the **Set content type label** button, and the save confirmation is
   announced via a live region.
3. Click **Save label**. The request is `PUT /services/contenttypes/{idOrName}`
   with `label` only. Description, enabled, fields, workflows, and templates
   are omitted, so they stay. An empty label does not clear the internal name.
   The catalog shows that name, and the page shows the name. After a successful
   save, the detail and the catalog label show the new value. HTTP 400, 403,
   and 409 leave the previous label on the page and do not show success. The
   lock stays held.

### Icon strategy (after Edit)

The **Icon strategy** control is read-only until you hold the lock. **Source**
and **Value** stay **disabled** while the lock icon shows **Not locked**. After **Edit**:

1. Choose **None**, **Specified file**, or **From file field**.
2. For **Specified file**, enter a file path or name (for example
   `rx_resources/images/ContentTypeIcons/page.gif`). For **From file field**,
   enter the file field name (for example `item_file_attachment`). **None**
   clears the value; the value field is disabled.
3. Click **Save**. Save writes
   `PUT /services/contenttypes/{idOrName}/icon` while the lock is still held.
   A blank value when source is not **None** is **400**. Unlocked or another
   user's lock is **409**.
4. To upload an icon file directly, choose a `.png`, `.gif`, `.jpg`, `.jpeg`, or
   `.ico` file (up to 1 MB) under **Upload icon binary** and click **Upload
   icon**. The server stores the file under
   `rx_resources/images/ContentTypeIcons/` (`POST /services/contenttypes/{idOrName}/icon/upload`),
   sets **Source** to **Specified file** and **Value** to the uploaded filename,
   and shows a preview. The CMS serves `rx_resources/` and `sys_resources/`
   statically from the install directory, so uploaded icons (and the
   package-deployed `ContentTypeIcons` files) resolve in the browser
   (`/Rhythmyx/rx_resources/…` returns 200).

### Allowed workflows (after Edit)

The **Allowed workflows** list is read-only until you hold the lock. Add,
Remove, and the workflow-name field stay **disabled** while status is **Not
locked**. After **Edit**:

1. Add a workflow by its existing name (for example **Standard Workflow**) and
   click **Add**, click **Browse…** to pick one workflow from the server
   catalog dialog, or **Remove** a row. Use **Default** to choose the default
   workflow.
2. Click **Save**. The product replaces the allowed-workflow set
   (`PUT /services/contenttypes/{idOrName}/allowedWorkflows`). Save does **not**
   unlock. Reloading the type (or GET detail) lists the new set.
3. Without a lock, Add / Browse / Remove / Save stay **disabled**. The product
   does **not** steal another user's lock (lock failure is **409**).

The **Browse…** dialog lists the workflow catalog with a name filter. **Cancel**
(or Escape) closes the dialog without staging anything, and picking an already
associated workflow keeps **Associate** disabled. A failed save (**400** /
**403** / **409** — for example an unlocked or stolen lock) replaces nothing
server-side and the panel restores the last-saved workflow set instead of
showing the rejected draft.

This is not a full Workbench workflow picker. Typed names and dialog picks
must already exist on the server. Template association chrome is a separate surface.

To associate the **same** content-type ↔ workflow links from the workflow side
(without holding a content-type lock in the client), use
[Developer Workflows](id:admin-developer-workflows) **Allowed content types**
(SY-06).

### Allowed templates (after Edit)

The **Allowed templates** list and add field are **disabled** until you hold
the lock (including while the type is still loading). After **Edit**:

1. Add a template by its existing name or GUID (`type-host-uuid`, for example
   `0-10-347`) and click **Add**, or **Remove** a row.
2. Click **Save**. The product replaces the whole allowed-template
   set (`PUT /services/contenttypes/{idOrName}/allowedTemplates`). Save does
   **not** unlock. A following `GET .../allowedTemplates` lists the new set.
3. Without a lock, Add / Remove / Save stay **disabled**. The product does
   **not** steal another user's lock (lock failure is **409**). An empty list
   clears associations. Unknown names return an error; the lock is not stolen.

This is not the full Workbench template picker.

### Local fields (add / delete after Edit)

The **Fields** catalog lists local, system, and shared fields. **Add local
field** and **Delete** on a local row stay **disabled** until you hold the
lock. Origin of a created field is always **local**. Including an existing
system or shared field uses the detail **Include system or shared field**
picker (see **Include a shared field** below); the same call is available to
integrators as `POST .../fields/include`.

After **Edit**:

1. Enter a unique field **name** (letter, then letters, digits, or underscore),
   optional **label**, **data type** (default `text`), **control** (default
   `sys_EditBox`), and optional **Add to child set** target (default
   **Parent field set (no child set)**; the picker lists the type's child field
   sets), then click **Add local field**. The product POSTs
   `POST /services/contenttypes/{idOrName}/fields` while the lock is still
   held and does **not** unlock. The field catalog shows the new row. A
   following `GET /services/contenttypes/{idOrName}` includes it; when a child
   set is targeted the row carries `fieldSet` and the field joins that child
   table. A child set created on the **Child sets** tab already provisioned its
   own child table (and seed field); an implicit set created by adding a field
   with a new `fieldSet` provisions its child table on that first field.
2. Duplicate names return **409**. The lock is still held. Fix the name and
   retry (re-acquire with **Edit**), or **Cancel**.
3. Click **Delete** on a **local** field and confirm in the in-app dialog
   (not a browser prompt). The product DELETEs
   `DELETE /services/contenttypes/{idOrName}/fields/{fieldName}` (`204`). The
   catalog omits that field. System and shared fields have no Delete control
   (REST **400** if you try).
4. Without a lock, Add / Delete stay **disabled**. The product does **not**
   steal another user's lock (lock failure is **409**). An unlocked add or
   delete does not persist.

### Include a shared field (after Edit)

The detail **Include system or shared field** picker adds one existing catalog
field to the type without copying it as local. The picker lists catalog
fields the type does not already include; already-included fields are omitted.

After **Edit**:

1. Set **origin** to **shared**. Pick one shared field from the picker (or
   type its exact name), then click **Include**. The product POSTs
   `POST /services/contenttypes/{idOrName}/fields/include` (JSON `name` and
   `fieldType` `shared`) while the lock is still held and does **not**
   unlock. The field catalog shows the new row with origin **shared**, and a
   following `GET /services/contenttypes/{idOrName}` lists it with
   `fieldType` `shared`. The other fields, the type label, and the type
   description stay unchanged.
2. Duplicate include is **409**; the lock is still held. Unknown catalog
   field is **404**. An invalid origin is **400**. A shared group whose
   field set is a parent fieldset (groups created before 8.2 REST
   provisioning matched the packaged child shape) is **400** naming the
   group — recreate the group, then include again. A failed include never
   leaves the group include on the type: the save is rolled back before
   the error is reported.
3. If the held lock is missing (for example it expired), the include is
   **409**, the detail reports the lock lost (**Not locked**), and no
   success is claimed. Lock again and retry.
4. Clearing the pick (back to the placeholder) disables **Include**;
   cancelling the pick writes nothing.

### Detach a shared field (after Edit)

A field row with origin **shared** shows a **Detach** button once the type
is locked. Detaching removes that one shared field from the type without
touching origin-local fields, other shared fields, the type label, or the
type description. The shared group itself stays included.

After **Edit**:

1. Click **Detach** on the shared field row, then confirm. The product
   sends `DELETE
   /services/contenttypes/{idOrName}/fields/include/{fieldName}` while the
   lock is still held and does **not** unlock. A following `GET
   /services/contenttypes/{idOrName}` no longer lists the field; every
   other field stays.
2. Cancelling the confirm writes nothing (no `DELETE` is sent).
3. Without a lock, **Detach** stays **disabled**. If the held lock is
   missing (for example it expired), the detach is **409**, the detail
   reports the lock lost (**Not locked**), and no success is claimed. Lock
   again and retry. Detaching a local or system field is **400**; an
   unknown field is **404**.

### Local field display labels (after Edit)

The **Fields** table shows each field's display label. **System** and **shared**
rows stay read-only. After **Edit**, a **local** field's label is an editable
text box.

1. Change the local field display label (for example **Headline**).
2. Click **Save**. The product writes the label on
   `PUT /services/contenttypes/{idOrName}` (`fields[].label`) while the lock is
   still held and does **not** unlock. A following
   `GET /services/contenttypes/{idOrName}` returns the new label (Workbench
   trailing colon is stored when the value does not already end with `:`).
3. A blank label is **400**. A label on a system or shared field is **400**.
   Unknown type or field is **404**. Unlocked or another user's lock is
   **409**. Non-Admin is **403**.
4. Without a lock, the label box stays **disabled**. An unlocked save does not
   persist.

### Local field required (after Edit)

**Mark field required** sets or clears the required flag on **one local field**.
Shared and system fields have no required editor. The content-type label, the
description, and every other field stay.

1. Click **Edit**.
2. Click **Mark field required**, choose one local field, check or clear
   **Required**, then click **Save required**. The product writes only that
   field on `PUT /services/contenttypes/{idOrName}`
   (`fields: [{ name, required }]`) while the lock is still held and does
   **not** unlock. Checking stores occurrence `required`. Clearing stores
   occurrence `optional`. A following `GET /services/contenttypes/{idOrName}`
   returns the new flag.
3. **Cancel** closes the editor and does not write. Saving the same flag does
   not write.
4. A required change on a system or shared field is **400**. Unknown field is
   **404**. Unlocked or another user's lock is **409**. Non-Admin is **403**.
   Those errors leave the previous required flag on the page.
5. Without a lock, **Mark field required** stays **disabled**.

### Field searchable (after Edit)

**Mark field searchable** sets or clears the searchable flag on **one field**.
Local, shared, and system fields can be changed. Other fields stay. The
type-level **Search indexing** checkbox stays. This save does not write that
flag.

1. Click **Edit**.
2. Click **Mark field searchable**, choose one field, check or clear
   **Searchable**, then click **Save searchable**. The product writes only that
   field on `PUT /services/contenttypes/{idOrName}`
   (`fields: [{ name, searchable }]`) while the lock is still held and does
   **not** unlock. It does **not** call
   `PUT /services/contenttypes/{idOrName}/searchIndexing`. A following
   `GET /services/contenttypes/{idOrName}` returns the new flag. Checking and
   clearing both persist after the detail is opened again.
3. **Cancel** closes the editor and does not write. Saving the same flag does
   not write.
4. Unknown field is **404**. Unlocked or another user's lock is **409**.
   Non-Admin is **403**. A rejected save (**400**, **403**, or **409**) leaves
   the previous searchable flag on the page. The type-level search indexing
   checkbox stays as it was.
5. Without a lock, **Mark field searchable** stays **disabled**.

### Full-text search field properties (after Edit)

The **Field properties** section of the **Field config** tab carries the
per-field full-text search (FTS) flags stored on the field's search properties,
next to the existing **Include in multi-field query** checkbox:

* **Include in multi-field query** — the field is visible to the full-text
  global (multi-field) query. On REST this is `includeInMultiFieldQuery`, also
  returned as its explicit alias `visibleToGlobalQuery` (same stored value;
  when both are sent on save, `visibleToGlobalQuery` wins).
* **Enable search transformation** — `enableTransformation`. Turning it on also
  marks the field visible to the global query unless you also clear **Include
  in multi-field query** in the same save (an explicit visibility flag wins).
  For binary data types the value is forced by the data type; trying to change
  a locked value is **400**.
* **Tokenize search content** — `tokenizeSearchContent`. When on, the field
  content is indexed as a single token (punctuation is not a word separator).
* **User customizable search properties** — `userCustomizable`.

The four checkboxes are **disabled** until you hold the lock (they also apply
to system and shared fields, like multi-field query participation; the full
Workbench field-property set for shared fields and system-def fields is edited
in their own catalogs under **Developer → Shared Fields** and **Developer →
System definition**). Saving the
content type writes only the flags you changed on
`PUT /services/contenttypes/{idOrName}` (`fields[].visibleToGlobalQuery` /
`includeInMultiFieldQuery`, `fields[].enableTransformation`,
`fields[].tokenizeSearchContent`, `fields[].userCustomizable`); omitted flags
keep their stored values, and a following GET returns them. The same flags are
accepted when a local field is created with
`POST /services/contenttypes/{idOrName}/fields`.

### Parent field order (after Edit)

The Fields table lists parent fields in display order (`sequence` on GET).
**System** and **shared** labels stay read-only. **Move up** / **Move down**
reorder parent fields only. Child field-set rows have per-set move controls
(see below).

1. Click **Edit**.
2. Move a parent field. **Reset order** restores the last loaded order and does
   not call save.
3. Click **Save**. The product writes `fields[].sequence` on
   `PUT /services/contenttypes/{idOrName}` and does **not** unlock. Reopen or
   GET shows the new order.
4. Unknown field is **404**. Unlocked or another user's lock is **409**.
   Non-Admin is **403**. The error stays on the panel; unsaved order is not
   cleared by that error.
5. Without a lock, Move up / Move down / Reset order stay **disabled**.

### Child field sets (create / edit / rename / delete after Edit)

The **Child sets** tab lists each complex child field set with its container
**Display label**, **Error label**, **Repeatability** (`zeroOrMore` /
`oneOrMore` / `count`), **Row count** (when repeatability is `count`), parent
mapper order. Creating or changing a set is a
lock-held design write like field add/delete; **Save** on the lock toolbar is
not required for these calls, and they do **not** unlock.

After **Edit**:

1. **Create** a set: enter a unique field-set **name** (letter, then letters,
   digits, or underscore), optional **Display label** / **Error label**,
   optional **Initial field name** (defaults to `rx_<setName>` when blank; the
   CMS cannot render an empty complex child set, so creation seeds one
   persistable local text field with its display mapping and child backend
   table), and **Repeatability** (with **Row count** when `count`), then click
   **Add child field set**. The product POSTs
   `POST /services/contenttypes/{idOrName}/fieldSets`. The new set appears in
   the tab and in the **Add to child set** picker on the Fields tab. A
   duplicate set name (against the parent set, existing child sets, or field
   names, case-insensitive) is **409**; a duplicate explicit initial field
   name is **409**; an invalid name/repeatability/count is **400**. A failed
   create leaves the type unchanged.
2. **Add local fields** into the set from the **Fields** tab by choosing it in
   **Add to child set** (see **Local fields** above). The first field in a
   set provisions its child backend table (`<PARENT>_<SET>`).
3. **Edit metadata**: change **Display label**, **Error label**,
   **Repeatability** / **Row count**, then click **Save metadata**. The
   product PUTs `PUT /services/contenttypes/{idOrName}/fieldSets/{fieldSetName}`
   (omitted properties keep their stored value). Labels are stored with a
   trailing colon; a blank display label is **400**; a blank error label
   clears the error label. Invalid repeatability or a non-positive count is
   **400**.
4. **Reorder sets**: **Move set up** / **Move set down** writes the parent
   display-mapper `sequence` (zero-based among the child-set container
   mappings) through the same metadata PUT. The new order persists on `GET`
   (`fieldSets[].sequence`) and in `childFieldSets` order.
5. **Rename**: enter a new name and click **Rename set**. The product PUTs
   `PUT /services/contenttypes/{idOrName}/fieldSets/{fieldSetName}/name`. The
   parent container mapping and nested mapper follow the new name, default
   labels derived from the old name (for example `kid:`) are updated to the new
   name, member fields stay in the set, and backend tables are unchanged. A
   duplicate name is **409**; an unknown set is **404**.
6. **Delete**: click **Delete** and confirm in the in-app dialog. The product
   DELETEs `DELETE /services/contenttypes/{idOrName}/fieldSets/{fieldSetName}`
   (`204`). The set, its member local fields and display mappings, and its
   parent container mapping are removed from the design; backend tables are not
   dropped. A following `GET` omits the set from `fieldSets` and
   `childFieldSets`.
7. Without a lock, all child-set inputs and buttons stay **disabled**. The
   product does **not** steal another user's lock (lock failure is **409**);
   a **409** from another user's lock drops the panel back to read-only. The
   detail `GET` returns each set's metadata under `fieldSets` (and the names
   under `childFieldSets` for compatibility).

### Child field-set order (after Edit)

Fields that belong to a named complex child set render under that set in the
Fields table in display order (`sequence` on GET within the set). **Move up** /
**Move down** on a child row reorder that field inside its own set only; other
sets and parent fields are untouched. The **Child sets** tab reorders the
container mappings themselves (see **Child field sets** above).

1. Click **Edit**.
2. Move a child field within its set. **Reset order** restores the last loaded
   parent and child orders and does not call save.
3. Click **Save**. The product writes `fields[].sequence` together
   with `fields[].fieldSet` on `PUT /services/contenttypes/{idOrName}` and
   does **not** unlock. Reopen or GET shows the new order.
4. An unknown child set is **400**. Unknown field is **404**. Unlocked or
   another user's lock is **409**. Non-Admin is **403**. The error stays on the
   panel; unsaved order is not cleared by that error.
5. Without a lock, child Move up / Move down stay **disabled**.

This is not the full Workbench field editor. Include of system/shared fields
is a separate control on this page.

### Item-level exits (after Edit)

The **Item-level exits** lists (input translations, output translations,
validations, pipe pre-exits, and post-exits) are **read-only** until you hold
the lock. After **Edit**:

1. Add an extension by its fully-qualified name (for example
   `Java/global/percussion/content/sys_cleanReservedHtmlClasses`) and an optional
   parameter value (for example `sys_title`), then click **Add**, or **Remove**
   a row.
2. After a row exists, set **Apply when** on that input translation, output
   translation, or validation (one expression per line, same syntax as field
   visibility rules, for example `sys_communityid = 1001`). Leave the box empty
   so the exit always runs. Pipe pre/post exits have no apply-when.
3. Click **Save**. The product replaces the item-level exits set
   (`PUT /services/contenttypes/{idOrName}/itemExits`), including `applyWhen` on
   translations and validations. Save does **not** unlock. A following
   `GET .../itemExits` lists the new set and round-trips apply-when. An empty
   apply-when list **clears** the condition.
4. Without a lock, Add / Remove / Apply when / Save stay **disabled**. The
   product does **not** steal another user's lock (lock failure is **409**).
   An empty list clears that list. Unknown extension FQNs or invalid apply-when
   operators return an error; the lock is not stolen.

This is not the full Workbench Properties-tab condition editor.

### Control property values (after Edit)

The **Control property values** list is at the top of the detail panel with
**Allowed templates**. Pick a field to view its display-control parameter
**name and value** pairs (not names only). Value editors, Add, and Remove stay
**disabled** until you hold the lock.

After **Edit**:

1. Select the field. The product loads
   `GET /services/contenttypes/{idOrName}/fields/{fieldName}/controlProperties`.
2. Edit a value, **Add** a parameter name/value, or **Remove** a row.
3. Click **Save**. The product replaces the property list
   (`PUT .../fields/{fieldName}/controlProperties`) while the lock is still
   held. If you did **not** change the choice catalog, Save omits `choices` so
   existing choices stay unchanged. A following GET on the same path lists the
   new values.
4. Without a lock, value editors and Save stay **disabled**. The product does
   **not** steal another user's lock (lock failure is **409**). An unlocked
   edit does not persist.

### Field choice catalog (after Edit)

The **Choice catalog** editor is under **Control property values** for the same
selected field. Source, local entries, keyword id, lookup, table, null-entry,
default-selected, and filter stay **disabled** until you hold the lock.

After **Edit**:

1. Select the field. The product loads the current catalog from the same
   `GET .../controlProperties` response (`choices` is omitted when the field
   has none).
2. Choose a source:
   * **None (clear catalog)** — next save sends `choices.type` `none` and
     removes the catalog.
   * **Local list** — add value/label entries. Each row has **Move up**
     (↑) and **Move down** (↓) buttons to reorder that one field's
     choices; the first row cannot move up and the last row cannot move
     down. Reordering marks the catalog changed, so the next save sends
     the full entry list in the new order. Entries you never touched keep
     their values — only this field's catalog is replaced.
   * **Keyword (global)** — set the keyword / lookup table id.
   * **Lookup** / **Internal lookup** — set the lookup href (optional name) and
     optional **Lookup URL parameters**: name/value rows sent as the request's
     query parameters (`choices.lookupParams`; each row needs a parameter name,
     otherwise the save is **400**). A following GET lists them back.
     The choice **filter** lookup carries its own parameter rows the same way
     (`choices.filter.lookupParams`).
   * **Table** — set table name, label column, and value column.
3. Optionally include a **null entry**, **default selected** rows, and a
   **choice filter** (lookup href plus dependent fields).
4. Click **Save**. When the catalog changed, the product sends
   `choices` on `PUT .../fields/{fieldName}/controlProperties` while the lock
   is still held. A following GET lists the new catalog. A properties-only
   save still omits `choices`, so the catalog is not cleared.
5. **Cancel** without saving writes nothing: unsaved added,
   removed, or reordered entries revert to the last saved catalog.
   Without a lock, choice editors and Save stay **disabled**. The product does
   **not** steal another user's lock (lock failure is **409**). A choices
   save that loses the lock (409) shows the error and never reports success.

This is not the full Workbench Properties visual chooser. Shared-field choice
editors are a separate surface. Integrator notes:
[REST API — Content types](id:developer-rest).

### Field rule expressions (after Edit)

The **Field rule expressions** section lists the type's fields. Choose a field
to load its current validation, visibility, input translation, output
translation, and read-only (editability) expressions. The editors are
**read-only** until you hold the lock.

1. Click **Edit**. the lock icon shows the locked state.
2. Select a field. Each list is one expression per line:
   * Validation / visibility **conditionals**: `variable operator value` (for
     example `sys_title <> ""`). Operator `!=` is stored as `<>`.
   * Extension call: `ext:Java/global/percussion/generic/sys_ToUpperCase`
     (optional literal parameter after `|`).
   * Named validation rule: `ref:ruleName` (validation only; visibility
     rejects `ref:`).
   * **Apply when (field validation)**: the same conditional/extension lines as
     visibility (`ref:` is not allowed). Empty text **clears** apply-when. The
     **Also apply when the field is empty** checkbox is the Workbench if-field-empty
     flag.
   * **Read-only (editability)**: the fifth Workbench field rule list. Use
     **Add read-only rule**, edit each row's expression, **↑**/**↓** to reorder,
     and **×** to remove. Lines use the same conditional/extension syntax as
     visibility (`ref:` is not allowed; an invalid row shows an inline error).
     Empty rows clear the list.
   * Input / output translation: one extension FQN per line, optional
     `| parameter`.
3. Click **Save**. The product replaces that field's lists, apply-when, and
   read-only rules
   (`PUT /services/contenttypes/{idOrName}/fields/{fieldName}/ruleExpressions`).
   Empty text clears that list. Save persists and releases the design lock. A
   following GET of the same path reflects the new expressions, apply-when, and
   read-only order.
4. Without a lock, the text areas, apply-when checkbox, read-only row controls,
   and Save stay **disabled**. The product does **not** steal another user's lock
   (lock failure is **409**). Unlocked or another user's lock is **409**.
   Non-Admin is **403**. Unknown type or field is **404**.

This is expression **text**, not the Workbench visual rule builder. Item-exit
apply-when remains a separate surface.

Locks expire after **30 minutes**. If Save fails because the lock expired,
click **Edit** again and retry.

### Journey D trial — extension field rule

The extension-field-rule journey trial (parent #1690) registers an
extension validation rule on a trial type: click **Edit**, add an `ext:` line
(for example `ext:Java/global/percussion/generic/sys_ToUpperCase` — the
server builds a `PSExtensionRef` from the line, so the
`handler/context/name` shape is required and a bare class name is a
**400**), **Save**, and confirm a following GET of the same
`ruleExpressions` path round-trips the extension reference. The trial then
proves the rule fires on item save: saving an item of the rule-bearing
type is rejected and persists nothing (the registered extension runs and
fails the save; the server log names `PSSimpleJavaUdf_toUpperCase` via
`PSFieldValidationRulesEvaluator`). Removing the rule restores normal
saves, and the trial verifies both directions. A failed rule is
rejected with **HTTP 400** (#7604): the response names each failing field
(display name and submit name), the rule's configured message, and the
submitted value — the item is not saved. A rule that cannot even be
evaluated (for example an `ext:` registration whose UDF throws, such as
a parameter mismatch) is likewise rejected with **HTTP 400** (#7624):
the response names the submitted fields and carries the evaluation
detail — the item is not saved. Clearing
the lines and saving again restores the field.
Automated H2 surface coverage lives in
`modules/perc-qa-automation/frontend/tests/developer-create-wizard-journeys-bcd.spec.js`
(`npm run test:surface -- --path tests/developer-create-wizard-journeys-bcd.spec.js`).

## Export or import design XML

**Export** does **not** require a design lock and does **not** steal one.

1. Open **Developer → Content types** and open a type.
2. Click **Export XML** on the detail toolbar. The browser downloads
   Workbench-equivalent `ItemDefData` XML (`GET /services/contenttypes/{idOrName}/export`).
   The filename is derived from the type name (for example `percPage.xml`).
3. Unknown types are **404**. Non-Admin callers are **403**.

**Import** is **create only**. It does **not** overwrite an existing type.

1. Return to the catalog (**Back to list**).
2. Under **Import XML**, choose an `ItemDefData` XML file — or drag the file
   and drop it anywhere on the **Import XML** section.
3. Enter a **unique name** (no spaces or wildcards) when the XML name already
   exists on the server. The chrome rewrites `PSXItemDefSummary@name` before
   `POST /services/contenttypes/import`. Names already in the catalog are
   rejected immediately (client-side pre-check, case-insensitive); the server
   still answers **409** for races.
4. Click **Import content type**. The catalog reloads and lists the new type.
5. Invalid XML is **400**. Non-Admin callers are **403** (import and export).
   A name that already exists is **409** (no replace).
   The product does **not** steal locks on existing types.

## Enable or disable a content type

The **Enabled** checkbox on Developer Content Type detail controls whether the
type is available for runtime use.

1. Click **Edit** to hold the design-session lock. The checkbox is read-only until you do.
2. Toggle **Enabled**, then **Save**. The SPA calls
   `PUT /services/contenttypes/{idOrName}/enabled` (Jackson root
   `ContentTypeEnabled`) while the lock is still held.
3. A following `GET /services/contenttypes/{idOrName}` reflects the new
   `enabled` value.
4. If another user already holds the lock, **Edit** returns **409**. The
   product does **not** steal the lock, Save stays disabled, and **Enabled**
   remains read-only.

## Rename a content type (REST)

Integrators can also rename with REST after a held design-session lock
(the same contract the SPA uses):

1. `POST /services/contenttypes/{idOrName}/lock`
2. `PUT /services/contenttypes/{idOrName}/name` with Jackson root
   `ContentTypeName` (`name` required). The new name must be unique
   (case-insensitive) and must not contain spaces.
3. `GET /services/contenttypes/{id}` returns the new name. `GET` by the
   previous name is **404**.
4. `POST .../unlock` when done.

Bulk `PUT /services/contenttypes/{idOrName}` still does **not** change name.
Unlocked or another user's lock is **409**. Invalid names (blank, spaces,
wildcard) are **400**. Duplicate catalog names are **400** on REST (already
exists) and **409** when the SPA maps a duplicate/reserved conflict.

## Delete a content type

Admins delete a type from Developer Content Type **detail** after holding the
design-session lock. The **Delete content type** control stays disabled until
**Edit** acquires the lock. The product does **not** steal another user's lock.

1. Open the type and click **Edit** to acquire the design lock (the lock-status
   icon shows the locked state).
2. Click **Delete content type** and confirm in the in-app dialog (not a
   browser prompt). The product calls
   `DELETE /services/contenttypes/{idOrName}`. Success is **204**; the catalog
   omits the type and a following `GET /services/contenttypes/{idOrName}` is
   **404**.
3. Without a lock, Delete stays **disabled**. An unlocked REST `DELETE` is
   **409** and does not acquire the lock.
4. If another user already holds the lock, **Edit** and **Delete** are **409**.
   The lock is not stolen.
5. Types that still have dependents fail with **400**. The product does **not**
   cascade-delete items. Non-Admin callers are **403**.

## REST

The chrome calls:

| Action | Request |
|--------|---------|
| Create | `POST /services/contenttypes` (Admin; unique name, no spaces; 409 duplicate; 400 invalid; 403 non-Admin) |
| Lock | `POST /services/contenttypes/{idOrName}/lock` |
| Save (label, description, fields) | `PUT /services/contenttypes/{idOrName}` (requires a held lock; local field `fields[].label` plus searchable/occurrence; does not send `enabled`, type-level `searchIndexing`, `allowedWorkflows`, or `allowedTemplates`) |
| Save description | `PUT /services/contenttypes/{idOrName}` (`description` only; omit label, enabled, fields, workflows, and templates; blank description clears; label and enabled stay) |
| Mark one local field required | `PUT /services/contenttypes/{idOrName}` (`fields: [{ name, required }]` only; other fields, label, and description stay; shared and system fields are **400**; held lock) |
| Mark one field searchable | `PUT /services/contenttypes/{idOrName}` (`fields: [{ name, searchable }]` only; other fields and the type-level search indexing flag stay; held lock; not `PUT .../searchIndexing`) |
| Enable / disable | `PUT /services/contenttypes/{idOrName}/enabled` (CD-13; requires a held lock; does not acquire or release it) |
| Hide from menu / show | `PUT /services/contenttypes/{idOrName}/hideFromMenu` (CD-01 meta write; requires a held lock; missing flag **400**; unlocked or lost-lock **409**; also accepted on the bulk detail PUT; `GET .../{idOrName}` reflects the flag) |
| Type-level search indexing | `GET` / `PUT /services/contenttypes/{idOrName}/searchIndexing` (CD-10; Developer detail **Search indexing** checkbox after lock; PUT requires a held lock; default on; not the per-field searchable flag) |
| Load icon strategy | `GET /services/contenttypes/{idOrName}/icon` (CD-11; no lock; `none` / `specified` / `fromFileField`) |
| Set icon strategy | `PUT /services/contenttypes/{idOrName}/icon` (CD-11; Admin; held lock; `none` clears value; blank non-none is **400**; no binary upload; SPA Properties picker after lock) |
| Rename | `PUT /services/contenttypes/{idOrName}/name` (CD-01; Admin; held lock; unique name, no spaces; bulk PUT does not rename; SPA **Rename content type** on detail) |
| Save allowed workflows | `PUT /services/contenttypes/{idOrName}/allowedWorkflows` (requires a held lock; does not unlock) |
| Replace allowed templates | `PUT /services/contenttypes/{idOrName}/allowedTemplates` (held lock; full replace) |
| Bulk save with templates | `PUT /services/contenttypes/{idOrName}` with `allowedTemplates` (held lock; refs validated before anything is saved — unknown name/guid **400**, nothing persisted; association-write failure after the content-type save is **500** partial success — retry `PUT .../allowedTemplates`) |
| Confirm allowed templates | `GET /services/contenttypes/{idOrName}/allowedTemplates` |
| Replace item-level exits | `PUT /services/contenttypes/{idOrName}/itemExits` (CD-09; held lock; full replace of translations/validations; `applyWhen` empty clears, omit preserves matching GET rows) |
| Confirm item-level exits | `GET /services/contenttypes/{idOrName}/itemExits` |
| Load field control properties | `GET /services/contenttypes/{idOrName}/fields/{fieldName}/controlProperties` (CD-07; no lock) |
| Save field control properties | `PUT /services/contenttypes/{idOrName}/fields/{fieldName}/controlProperties` (held lock; full replace of values; omit `choices` to leave the catalog unchanged; `type: none` clears) |
| Load field rule expressions | `GET /services/contenttypes/{idOrName}/fields/{fieldName}/ruleExpressions` (includes `readOnlyRules`) |
| Save field rule expressions | `PUT /services/contenttypes/{idOrName}/fields/{fieldName}/ruleExpressions` (held lock; full replace of validation, visibility, inputTranslation, outputTranslation; `applyWhen` and `readOnlyRules` empty clear, omit preserves) |
| Include system or shared field | `POST /services/contenttypes/{idOrName}/fields/include` (CD-04; held lock; origin stays system/shared; duplicate 409; unknown catalog field 404; invalid `fieldType` 400) |
| Detach one shared field | `DELETE /services/contenttypes/{idOrName}/fields/include/{fieldName}` (CD-04; held lock; **204**; group stays included; local/system **400**; unknown field **404**; lock lost **409**) |
| Add local field | `POST /services/contenttypes/{idOrName}/fields` (CD-03; held lock; origin always `local`; duplicate name **409**) |
| Delete local field | `DELETE /services/contenttypes/{idOrName}/fields/{fieldName}` (CD-03; held lock; **204**; system/shared **400**) |
| Create child field set | `POST /services/contenttypes/{idOrName}/fieldSets` (CD-03; held lock; optional `label`, `errorLabel`, `repeatability`, `count`, `sequence`; duplicate name **409**) |
| Update child field-set metadata | `PUT /services/contenttypes/{idOrName}/fieldSets/{fieldSetName}` (CD-03; held lock; `label`, `errorLabel`, `repeatability`, `count`, parent-mapper `sequence`) |
| Rename child field set | `PUT /services/contenttypes/{idOrName}/fieldSets/{fieldSetName}/name` (CD-03; held lock; body `name`; duplicate **409**) |
| Delete child field set | `DELETE /services/contenttypes/{idOrName}/fieldSets/{fieldSetName}` (CD-03; held lock; **204**; removes set, member fields, container mapping; backend tables not dropped) |
| Unlock | `POST /services/contenttypes/{idOrName}/unlock` |
| Export design XML | `GET /services/contenttypes/{idOrName}/export` (Admin; no lock; `application/xml` attachment) |
| Import design XML | `POST /services/contenttypes/import` (Admin; create-only ItemDefData XML; file picker or drag-drop; cataloged names pre-checked client-side; 400 invalid; 403 non-Admin; 409 duplicate) |
| Delete | `DELETE /services/contenttypes/{idOrName}` (Admin; held lock; 204; 409 if unlocked or another user holds the lock; 400 if dependents; SPA Delete on detail after Lock) |

Integrator notes: [REST API — Content types](id:developer-rest). Object ACL on
the same detail panel: [Object ACL & default template](id:admin-object-acl).

See [REST API — Content types](id:developer-rest) for the dedicated
`itemExits`, `controlProperties`, and `ruleExpressions` surfaces.
