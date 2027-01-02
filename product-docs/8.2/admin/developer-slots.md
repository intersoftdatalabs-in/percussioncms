---
id: admin-developer-slots
title: Developer Slots
description: Create, copy, rename, delete, set a label, set a description, change slot type, edit assembly slot finder, relationship, arguments, named content-type/template associations, and ADR-003 slot layout and styles from Developer Slots chrome
version: "8.2"
order: 44
tags: [admin, developer, slots]
---

# Developer Slots

**Developer → Slots** lists assembly slot definitions (label, unique name, and
description), with Workbench **User folders** organization (`USER_FILE` /
`PSHierarchyNode`: create, rename, delete folders, filter by folder or **Unfiled**,
and move slots between folders using the catalog **Folder** column). Admins can **create** a slot, **copy** a slot to a new name, **rename** a non-system slot, and
**delete** a non-system slot from this chrome. Label, description, and name
can be saved on an existing user slot without a design lock. The catalog and
the committed name show the new name only after a successful save. **Cancel**
discards a typed name and does not call the server.

Click **Edit** (acquires the design lock) in the sticky **Edit / Save / Cancel**
toolbar (with interactive lock-status icon) to edit **finder**, **relationship**,
**finder arguments**, and **content-type / template associations** (by **name**
or GUID) on an existing slot, then click **Save** (persists and releases the
lock). Create does not write finder fields or associations. **Cancel** releases
the design session without saving.

## Editor tabs

Opening a slot opens a Workbench-style multi-tab editor (auto-collapsing the
shell's right context rail):

- **General** — name, label/description (with inline **Set label** / **Set description**), slot type, finder, relationship, and design gaps.
- **Finder arguments** — slot finder argument pairs.
- **Allowed types & templates** — content-type and template associations.
- **Layout & Styles** — ADR-003 `slotLayout` (orientation, columns, max items, empty state, wrapper class policy) and `slotStyles` (root class, item class).
- **Security** — Object ACL permissions for the slot.

**Set slot label** on an existing slot saves the label only. The update does
not send the name, description, slot type, or finder, so those stay. The new
label shows only after that save succeeds. A blank label does not clear the
slot name. The catalog shows the name when the stored label is blank. **Cancel**
does not write. HTTP 400, 403, and 409 are not success and leave the previous
label.

**Set slot description** on an existing slot saves the description only. The
update does not send the name, label, slot type, or finder, so those stay.
The new description shows only after that save succeeds. A blank description
clears the description. **Cancel** does not write. HTTP 400, 403, and 409
are not success and leave the previous description.

## Readback

The catalog table is a thin read: it lists label, name, and description
from `GET /services/slots` and carries no finder, relationship, argument,
or association payload. Opening a row loads the detail from
`GET /services/slots/{idOrName}` and shows the title, the committed name
with its GUID, the label and description text, and the slot type. Packaged
slots read back with zero writes: the row renders from the thin list and
the detail renders without creating, renaming, or deleting anything. A
slot created through the shell (`POST /services/slots`) reads back in the
detail (title, committed name + GUID, label, description) and as a new
catalog row; removing it is `DELETE /services/slots/{idOrName}` (`204` on
success), after which the catalog no longer lists that name.

## Filter the catalog

Type in **Filter catalog** to narrow the rows by label, name, or
description. Filtering is client-side: it never calls the server and never
changes catalog data. A query with no matches shows "No slots match the
current filter"; clearing the box restores the full list.

## Product path — set a label

1. Open an existing slot. The committed label is shown under **Set slot
   label**.
2. Click **Set slot label**, edit the text, and click **Save label**. The
   request is `PUT /services/slots/{idOrName}` with `label` only. Reload shows
   that label. The name, description, slot type, and finder are unchanged.
   The input autofocuses when the editor opens; **Escape** cancels without
   saving, same as **Cancel**. When the editor closes (Escape, Cancel, or a
   successful save), focus returns to the **Set slot label** button, and the
   save confirmation is announced via a live region.
3. A blank label clears the stored label and does not clear the name. The
   catalog then shows the name as the label. The same label is not written.
4. Click **Cancel** before save to keep the previous label. Cancel does not
   call the server.
5. HTTP 400, 403, and 409 do not show **Slot label saved** and do not replace
   the previous label.

## Product path — set a description

1. Open an existing slot. The committed description is shown under **Set slot
   description**.
2. Click **Set slot description**, edit the text, and click **Save
   description**. The request is `PUT /services/slots/{idOrName}` with
   `description` only. Reload shows that description. The name, label, slot
   type, and finder are unchanged. The input autofocuses when the editor
   opens; **Escape** cancels without saving, same as **Cancel**. When the
   editor closes (Escape, Cancel, or a successful save), focus returns to
   the **Set slot description** button, and the save confirmation is
   announced via a live region.
3. A blank description clears the stored description. The same description is
   not written.
4. Click **Cancel** before save to keep the previous description. Cancel does
   not call the server.
5. HTTP 400, 403, and 409 do not show **Slot description saved** and do not
   replace the previous description.

## Product path — create and delete

1. Sign in as **Admin** (create, delete, lock, and finder writes require the
   Admin role).
2. Open **Developer → Slots**, or deep-link
   `spa.jsp?entry=developer&section=slots`.
3. Click **New slot**. Create is a two-step wizard (shared
   create-wizard chrome, #7641): step **1. Name and label** takes the
   **name** (required, unique, no spaces, no wildcards — **Continue** stays
   disabled until the name is valid), plus optional **label** and
   **description**. Step **2. Type and create** hosts the **slot type**
   (`REGULAR` or `INLINE`; omitted type defaults to `REGULAR`).
   **Cancel** (either step, or **Escape**) returns to the catalog and does
   not create the slot.
4. Click **Save slot** on the type step. A duplicate name is **409** and the
   editor shows that the slot already exists. An invalid name or slot type
   is **400**. A non-Admin session is **403**. After a successful create,
   the name field is read-only and the catalog includes the new row when you
   return to the list.
5. Open an existing non-system slot and click **Delete**, then confirm in
   the in-app dialog (not a browser prompt). The
   catalog no longer lists that name. Delete of a **system slot** is **409**
   (system slots cannot be deleted). Locked-by-another-user is **409**.
   Non-Admin is **403**. Missing id/name is **404**.

## Product path — finder, relationship, and arguments

1. Open an existing slot. Finder, relationship, and finder arguments are
   **read-only** until you click **Edit** to hold the design lock. The
   lock-status icon shows locked/unlocked; hover it for the lock user and
   lock time, click it for a toast with lock user, lock time, and last save.
2. Click **Edit**. Locked-by-another-user is **409** (Edit stays disabled with
   a **Retry** option naming the holder). Non-Admin is **403**.
3. Edit **Slot type** (`REGULAR` or `INLINE` — the committed type still shows in the
   type metadata), **Finder** (content-finder extension, for example
   `Java/global/percussion/slotcontentfinder/sys_RelationshipContentFinder`), and
   **Relationship** (allowed relationship type, for example
   `ActiveAssembly`), and **Finder arguments** (name/value rows). Finder and
   relationship offer registered suggestions (slot-content-finder extensions and
   relationship types); typing a custom value still works and is validated on save.
   An empty relationship **clears** the allowed relationship. Removing all argument
   rows **clears** finder arguments.
4. Click **Save slot**. The PUT omits unchanged finder fields so a
   label/description/association-only save does not wipe catalog finder
   values. Invalid finder extension is **400**. Unknown relationship type is
   **400**. Unlocked or locked-by-another-user is **409**. Non-Admin is
   **403**. **Save** persists every section and releases the lock, returning
   to read-only.
5. Click **Cancel** to discard unsaved edits instead of saving: the lock is
   released and drafts revert. (**Back** also releases a lock you hold.)

## Product path — content-type / template associations

1. Open an existing slot. Association add/remove is **read-only** until you
   click **Edit** to hold the design lock. Rows show the content-type and
   template **names** (GUID is used only as a fallback when a name is missing).
2. Click **Edit**. Locked-by-another-user is **409**. Non-Admin is **403**.
3. Enter a content-type **name or GUID** and a template **name or GUID**, then
   **Add association**. Remove a row with **Remove**. Save applies a **full
   replace** of the association list.
4. Click **Save**. Unknown names or GUIDs are **400**. Unlocked or
   locked-by-another-user is **409**. Non-Admin is **403**. Missing slot is
   **404**. Following GET round-trips names and guids. Unchanged associations
   are omitted on a properties-only save so they are not wiped. Save releases
   the lock.
5. Click **Cancel** to discard instead of saving (lock released, drafts revert).

## Product path — layout and styles

1. Open an existing slot and select the **Layout & Styles** tab. Layout
   (orientation, columns, max items, empty state, wrapper class policy) and
   styles (root class, item class) load from the slot's ADR-003
   `slotLayout` / `slotStyles` maps. Fields are read-only until you click
   **Edit** to hold the design lock.
2. Edit the fields, then click **Save**. The PUT sends `slotLayout` and/or
   `slotStyles` (each stamped with `schemaVersion: 1`) only when that draft
   changed. Leaving the tab unchanged sends nothing for layout or styles, so
   existing values — including map keys this editor does not know — are
   preserved. Save persists and releases the lock; reload shows the saved
   values.
3. **Reset to defaults** clears every layout and style field in the draft.
   Saving then sends the schema-only maps, which reset layout and styles to
   server defaults. Blank individual fields likewise fall back to defaults.
4. Click **Cancel** to discard layout/styles edits instead of saving (lock
   released, drafts revert to the loaded values).

## Product path — copy and rename

1. Open an existing slot. **Copy slot** and **Rename slot** (on the General tab)
   are available when you are not holding the design lock — save or cancel a
   pending edit first. A **system** slot can be copied (the copy is a user slot)
   but cannot be renamed.
2. Click **Copy slot**, type the new name (unique, no spaces, no `*` or `%`
   wildcards), and click **Copy slot**. The copy carries the source label,
   description, slot type, finder, relationship, finder arguments,
   layout/styles, and content-type/template associations, and the editor
   switches to the copy. A duplicate name is **409** and nothing is created.
3. Click **Rename slot**, type the new name, and click **Rename slot**. This is
   the same rename as editing the name field above. The catalog row uses the
   new name when you return to the list. A duplicate name is **409**. A blank,
   whitespace, or wildcard name is **400** and is not saved. A system-slot
   rename is **409**. A non-Admin session is **403**.
4. Click **Cancel** in either section before saving to keep the previous name.
   Cancel does not call the server.

## Limits

- System slot names cannot be renamed. User slot names can, with the same
  uniqueness rules as create.
- A blank slot label does not clear the slot name. The name is what the
  catalog shows when the stored label is blank.
- Create does not write finder, relationship, finder arguments, or associations.
- Finder, association, slot-type, and layout/styles writes require a lock you already hold. The save
  request does not acquire or steal the lock. Unchanged layout/styles drafts are omitted on
  save, so their existing values are preserved.
- Copy and rename sections are unavailable while a design lock is held; save or
  cancel the pending edit first.

## REST

The chrome calls:

| Action | Request |
|--------|---------|
| List | `GET /services/slots` |
| Load | `GET /services/slots/{idOrName}` |
| Create | `POST /services/slots` (`name` required; optional `label`, `description`, `slotType`) |
| Lock | `POST /services/slots/{idOrName}/lock` |
| Unlock | `POST /services/slots/{idOrName}/unlock` |
| Save | `PUT /services/slots/{idOrName}` (label, description; optional `associations` / `finderName` / `relationshipName` / `finderArguments` / `slotType` / `slotLayout` / `slotStyles` when those fields changed; a schema-only layout/styles map resets that map to defaults) |
| Copy | `POST /services/slots/{idOrName}/copy` (`SlotCopy` body with the new `name`) |
| Set label | `PUT /services/slots/{idOrName}` (`label` only; a blank value does not clear the name; name, description, type, and finder are omitted and stay) |
| Set description | `PUT /services/slots/{idOrName}` (`description` only; a blank value clears; name, label, type, and finder are omitted and stay) |
| Delete | `DELETE /services/slots/{idOrName}` (`204` on success) |

Integrator notes: [REST API — Slots](id:developer-rest).
