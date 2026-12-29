---
id: admin-developer-ce-controls
title: Developer CE Controls
description: Create, update, delete, and edit user content-editor control XSL from Developer CE Controls chrome
version: "8.2"
order: 49
tags: [admin, developer, controls]
---

# Developer CE Controls

**Developer → CE Controls** lists content editor control definitions
(Workbench **Controls**: packaged system controls and custom user controls).
Admins can **create**, **save**, **delete**, and **edit XSL source** for a user
control from this chrome. The **name** is required, must be unique across
system **and** user controls (case-insensitive), and must not contain spaces or
wildcards (`*` / `%`). Name cannot be renamed after create.

The control detail view uses a Workbench-style multi-tab editor with a sticky
header, sticky **Edit / Save / Cancel** toolbar with an interactive lock-status
icon (for user controls; hover for lock user and time, click for a toast with
lock user, lock time, and last-save timestamp), and two tabs:

- **General** — Control metadata, dimension/choice set, XSL source editor, and
  design gaps. A deprecated control also shows a **Deprecated** badge in the
  header and a warning banner with the replacement hint (below).
- **Parameters** — Declared control parameters table.

**System** controls (packaged defaults such as `sys_EditBox`) are listed but
**cannot** be created, edited, or deleted from this catalog. A write that
targets a system control is **409** (packaged files are not mutated).

`GET /services/cecontrols/{name}` **round-trips** `xslSource` for **user**
controls. **System** control detail may include a **read-only** ControlMeta
snippet extracted from the packaged stylesheet (the chrome shows it in a
read-only editor; PUT/DELETE stay **409**). Create and save may include
`xslSource`; when omitted the server writes (or regenerates) a default
user-control stylesheet from the metadata.

## Catalog list

The catalog lists every control returned by `GET /services/cecontrols`,
sorted case-insensitively by name, with these columns:

| Column | Meaning |
|--------|---------|
| **Name** | Internal control key (also the row’s open button) |
| **Display name** | Human-facing label shown in editors |
| **Scope** | `system` for packaged controls, user scope for custom controls |
| **Dimension** | `single`, `array`, or `table` classification |
| **Flags** | Lists **Deprecated** when the control is flagged deprecated, otherwise blank |

Loading shows “Loading controls…”, an empty catalog shows “No controls
returned.”, and a load failure shows an error status in place of the table.
Use **New user control** (top right of the catalog) to start the create
wizard; open any row to load its detail view.

## Deprecated controls

Some controls are marked deprecated by their CMS definition metadata
(`deprecate="yes"`, optional `replacewith`). The detail view surfaces that
signal:

- A **Deprecated** badge appears beside the control title (visible on both the
  **General** and **Parameters** tabs).
- A warning banner above the tabs states **Deprecated control. Avoid using it
  for new content types.** when no replacement is declared, or **Deprecated
  control. Use `<replacementName>` instead.** when the definition names a
  replacement control (for example packaged `sys_HtmlEditor` points at
  `sys_eWebEditPro`).

The deprecated flag and replacement name are **server-owned read-only
metadata** (`deprecated` / `deprecatedReplacement` on `GET
/services/cecontrols/{name}`). They render as a locked state beside the
sibling fields — there is no checkbox or input for them, they do not mark the
form dirty, and Save never sends them; the banner stays visible across
**Edit**, **Cancel**, and **Save** on user controls. The catalog **Flags**
column already lists **Deprecated** for the same controls.

## Permissions

- Listing and opening controls is available to signed-in Developer users.
- Create, save, and delete require the **Admin** role. A non-Admin write
  returns **403** (“Admin role is required.”) and the detail error region
  shows that message; the stored control is unchanged.
- System controls reject every write with **409** even for Admins, because
  their stylesheets are packaged with the product and are not mutated by
  this catalog.

## Name, dimension, and choice-set rules

The create wizard and the detail editor enforce the same server rules:

- **Name** (create only, immutable afterwards): required, at most 100
  characters, letters / digits / underscore / period / hyphen only
  (`A–Z a–z 0–9 _ . -`), no spaces (including non-breaking spaces), and no
  `*` or `%` wildcards. Uniqueness is checked across system **and** user
  controls, case-insensitively — `sys_EditBox` and your own `Sys_Editbox`
  collide — and a duplicate returns **409**.
- **Dimension**: `single` (default), `array`, or `table`. Leaving the
  selector on the server default saves `single`.
- **Choice set**: `none` (default), `required`, or `optional`. Leaving the
  selector on the server default saves `none`.
- **Description**: optional. On save, a blank description is cleared rather
  than keeping the previous text.

After a successful create the name field locks: the detail shows “Name
cannot be renamed after create.” and there is no rename control anywhere in
this catalog. To “rename” a control, create the new name, move its XSL and
metadata over, repoint content types that used the old control, then delete
the old user control.

## Product path — create

1. Sign in as **Admin** (write calls require the Admin role).
2. Open **Developer → CE Controls**, or deep-link
   `spa.jsp?entry=developer&section=ce-controls`.
3. Click **New user control**. The create form is a two-step wizard:
   **Name** first (Continue stays disabled until the name is valid — no
   spaces, no `*` / `%`; letters, digits, underscore, period, and hyphen),
   then **Details and create** (display name, description, dimension
   (`single` default, `array`, `table`), choice set (`none` default,
   `required`, `optional`), and XSL source, then the create button).
   **Back** returns to the name step; **Escape** exits the wizard to the
   catalog without creating anything.
4. Click **Create user control**. A duplicate name is **409** and the editor
   shows that the control already exists. An invalid name is **400**. A
   non-Admin session is **403**. After a successful create, the name is
   read-only and the catalog lists the new control (`GET /services/cecontrols`
   and GET by name). Packaged controls such as **sys_EditBox** cannot be
   created again (**409**).
5. The successful create lands directly in the new control’s detail view
   with the name locked, so you can immediately adjust XSL or parameters
   and save. The catalog behind it already lists the new row.

Blank optional fields are omitted from the create request: a blank display
name falls back to the internal name, blank dimension/choice set use the
server defaults (`single` / `none`), and blank XSL source lets the server
generate the default user-control stylesheet (below).

## Product path — update and delete

1. Open a **user** control row. Display name, description, dimension, choice
   set, and **XSL source** are editable. Name stays read-only. GET loads the
   persisted stylesheet into the source editor.
2. Click **Save user control**. The chrome sends metadata and the current XSL
   on `PUT /services/cecontrols/{name}`. Leave XSL blank to regenerate the
   server default stylesheet. Invalid XSL is **400**. **403**, **404**, and
   system **409** appear in the detail error region. Clearing the **display
   name** blocks the save before any PUT fires: the detail shows a named
   **Display name is required** inline alert (`role="alert"`) and the stored
   display name is kept. Press **Escape** in the display-name or description
   field to cancel the edit without writing (the stored value is restored).
3. Click **Delete user control**. Confirm in the in-app dialog (not the
   browser `window.confirm` prompt). A successful delete is **204**; a following
   GET is **404** and the catalog no longer lists the row.
4. Open a **system** row to view parameters and a **read-only XSL / ControlMeta
   snippet** when the API returns it. The detail is read-only; there is no
   create, save, or delete chrome on a system control.

Save hints worth knowing before you click:

- **Blank XSL regenerates, it does not clear.** Saving with an empty XSL
  editor writes a fresh server-default stylesheet built from the metadata.
  If you pasted a replacement stylesheet, make sure the editor is non-blank
  before saving, or your custom XSL is replaced by the default.
- **A blank description is a deliberate clear.** The save hint in the editor
  states this explicitly; re-enter the description text if you only meant
  to edit other fields.
- **Escape restores the stored value** in the display-name and description
  fields without writing. It does not undo dimension, choice-set, or XSL
  edits already made in the form — use **Cancel** on the edit toolbar for
  those, or reload the detail.

## Parameters tab

The **Parameters** tab lists the control’s declared parameters (the tab
badge shows the count; a control with none shows “None”):

| Column | Meaning |
|--------|---------|
| **Parameter** | Parameter name as declared in the control metadata |
| **Type** | Declared data type (`dataType` / `paramType` from the API) |
| **Required** | **Yes** / **No** |
| **Default** | Declared default value, when any |

Parameters are read from the packaged or stored control definition; this tab
is a reference view for whoever writes the XSL. Changing a parameter
contract means editing the control’s metadata/XSL on the **General** tab
(or, for system controls, using the packaged definition as-is).

## XSL source rules

- The XSL editor is a monospace source editor, not a full IDE: no
  validation-as-you-type, completion, or formatting.
- A saved user-control stylesheet must be a stylesheet containing exactly
  one matching `psxctl:ControlMeta` declaration. Anything else is rejected
  with **400** and the message “XSL source is invalid (must be a stylesheet
  with one matching control).”; the stored stylesheet is kept.
- `GET` on a user control returns the persisted `xslSource`, so the editor
  always opens on the stored text — edits you have not saved are lost on
  reload or **Cancel**.
- System controls may expose a read-only snippet extracted from the
  packaged stylesheet. Copy from it freely, but **Save**/**Delete** stay
  unavailable and PUT/DELETE against a system name return **409**.

## Limits

- Name is immutable after create.
- System controls cannot be created, edited, or deleted here.
- User-control XSL is a monospace source editor (not a full IDE). Invalid
  stylesheets (not exactly one matching `psxctl:ControlMeta`) are **400**.

## System control note — image cropping

The packaged `rx_ImageCroppingControl` (image content-editor control) renders
a crop-selection UI over the uploaded image: drag a region (or type **X**,
**Y**, **Width**, **Height**, plus optional resize dimensions) and the control
posts the selection back with the content item. The crop interaction is
provided by the maintained cropperjs library shipped in the installer payload
(no operator action needed; the control's fields and posted values are
unchanged).

## Troubleshooting

- **Create stays disabled.** The name step is gating you: check for spaces,
  `*` / `%`, characters outside letters/digits/`_`/`.`/`-`, or a name
  longer than 100 characters. An invalid dimension or choice-set selection
  also blocks create/save even though both default safely.
- **“A control with this name already exists.” (409).** The name collides
  with a system or user control (uniqueness is case-insensitive). Pick a
  different internal name; display name can stay human-friendly.
- **Save rejected as invalid XSL (400).** The stylesheet does not contain
  exactly one matching `psxctl:ControlMeta`, or is not well-formed
  stylesheet XSL. Compare against the server-default stylesheet (save a
  scratch control with blank XSL and open it) and restore the declaration.
- **Saved, but my XSL reverted to the default.** The XSL editor was blank
  at save time, which regenerates the default stylesheet. Re-enter the XSL
  and save again.
- **Display name required alert.** You cleared the display-name field; the
  save was blocked before any request fired and the stored display name is
  unchanged. Type a display name (or press **Escape** to restore it) and
  save again.
- **System control will not save/delete (409).** Expected: packaged
  controls are read-only here. Create a user control with your own name and
  adapted XSL instead of editing the packaged file.
- **Control missing from the catalog after create.** Reload the catalog;
  creates land in the detail view, and the list re-reads
  `GET /services/cecontrols` on return. A following GET by name returning
  **404** after a delete is the expected post-delete state.

## REST

The chrome calls:

| Action | Request |
|--------|---------|
| List | `GET /services/cecontrols` (rows carry `deprecated`; detail also returns `deprecatedReplacement`) |
| Load | `GET /services/cecontrols/{name}` (user-control `xslSource` round-trip; `deprecated` / `deprecatedReplacement` read-only metadata) |
| Create | `POST /services/cecontrols` (`name` required; unique, no spaces or wildcards) |
| Update | `PUT /services/cecontrols/{name}` (user controls; send `xslSource` to persist; omitted regenerates the default stylesheet) |
| Delete | `DELETE /services/cecontrols/{name}` (**204**; following GET is **404**) |

Integrator notes: [REST API — Content editor controls](id:developer-rest).

## Related

- [Developer Content Types](id:admin-developer-content-types) — where
  controls are bound to content-type fields
- [Content Editor](id:admin-content-editor) — how controls render for authors
- [Developer Server Configs](id:admin-developer-server-configs) — the
  separate fixed allow-list of server descriptors (not controls)
