---
id: admin-developer-extensions
title: Developer Extensions
description: Create, edit, and delete user server extensions from Developer Extensions chrome
version: "8.2"
order: 49
tags: [admin, developer, extensions]
---

# Developer Extensions

**Developer → Extensions** lists registered server extensions (Workbench
**Extension Registration**, FR SY-01): handler, context, category, interfaces,
and runtime parameters. Admins can **create**, **update**, and **delete**
**user** extensions (`context` `user/`) from this chrome. New registrations are
forced under `user/`. The **name** must be a valid Java identifier and is unique
with the handler and context (duplicate FQN is **409**). The catalog **Category**
filter narrows the list to **All categories**, one catalog category, or
**Uncategorized**; the option list is derived from the loaded catalog.

When editing an existing extension, the detail view uses a Workbench-style
multi-tab editor with a sticky header, sticky **Edit / Save / Cancel** toolbar
with an interactive lock-status icon (hover for lock user and time, click for a
toast with lock user, lock time, and last-save timestamp), and three tabs:

- **General** — FQN/context/version metadata, read-only **JEXL Extension**
  status, interfaces, class name (Java) or script body (JavaScript),
  deprecated flag, **Restore request parameters on error**, **Resource
  locations**, **Supplied resources**, **Required applications**, and design
  gaps when reported by the server.
- **Methods** — Extension method map and per-method parameters.
- **Parameters** — Extra initialization parameters dialog and runtime
  parameters table.

**System** extensions (`global/percussion/...`) and **handler-owned** extensions
(`ExtensionHandler` / `Handlers`) are listed but **cannot** be updated or
deleted here. Save and Delete stay **disabled** on those rows; a mutate or
delete attempt against REST is **409**.

This chrome uses the fields already on the REST `Extension` wire DTO (name,
handler, interfaces, `initParameters.className` (Java) or
`initParameters.scriptBody` (JavaScript), extra **init parameters**
(Workbench parameter dialog), deprecated, the **method map**, and the **runtime
parameter list**).

## Readback

The catalog table is a thin read: it lists name, handler, context,
category, and flags from `GET /services/extensions/catalog`
(`{"Extension":[...]}`) and carries no method-map or runtime-parameter
payload. Opening a row loads the detail from
`GET /services/extensions/catalog/item?key=` (FQN or short-name key) and
shows the title, FQN, context, handler, interface list,
`initParameters.className` (Java) or `initParameters.scriptBody`
(JavaScript), the method map, and the runtime parameter
list. Packaged **system** extensions (for example the `add` UDF under
`global/percussion/udf/`) read back with zero writes: the row renders
from the thin list and the detail renders read-only with Save and
Delete disabled.

## Product path — create, save, delete

1. Sign in as **Admin** (write calls require the Admin role).
2. Open **Developer → Extensions**, or deep-link
   `spa.jsp?entry=developer&section=extensions`.
3. Click **New extension**. Create is a two-step wizard (shared
   create-wizard chrome, #7530): step **1. Name and handler** takes the
   **name** (Java identifier — **Continue** stays disabled until it is
   valid) and the **handler** selector: **Java**, **JavaScript**, or
   **Custom** (a free-text field for any other handler name). Step
   **2. Details and create** takes an optional **Category** (a single
   informational grouping token — letters, digits, underscores, and hyphens,
   up to 100 characters; suggestions come from the loaded catalog; leave blank
   to register uncategorized), at least one **interface** (one per line),
   plus the handler-owned field: a **class name** (`initParameters.className`)
   for Java and custom handlers, or a monospace **JavaScript body** editor
   (`initParameters.scriptBody`) for JavaScript handlers. Optional deprecated
   flag, **Restore request parameters on error**, **Resource locations**,
   **Supplied resources**, **Required applications**, method map, runtime
   params, and init parameters round out the form. **Save** stays disabled
   until those fields are valid. **Cancel** (either step, or **Escape**)
   returns to the catalog and does not create the extension.
4. Click **Save**. A duplicate FQN is **409**. Invalid input is **400**
   (including a Java extension without `className`, a JavaScript extension
   without `scriptBody`, and a category with whitespace, path separators, or
   over 100 characters). A non-Admin session is **403**. After a successful create, the name and handler
   fields are read-only, **Category** shows on the General metadata rows, and
   the editor notice confirms the save. The catalog lists the new extension
   (`GET /services/extensions/catalog` and GET by key).
5. Optional: change interfaces, class name (Java), or script body
   (JavaScript), or deprecated and **Save** again.
   Identity (handler / context / name / category) is not renamed on update.
6. Under **Method map**, **Add method**. Enter a **method name**, optional
   **return type** (defaults to `java.lang.Object`), description, and parameter
   rows (name + type). **Save** writes the map. GET then Save round-trips those
   fields. Removing every method and **Save** **clears** the map. Blank method
   names are dropped client-side; a REST payload with a blank or duplicate
   method name is **400**. System and handler-owned rows stay read-only.
7. Under **Init parameters**, **Edit init parameters**. Add name/value rows for
   extra init keys (for example `com.percussion.user.description`). **className**
   (Java), **scriptBody** (JavaScript), and **version** stay on the main form,
   not in the dialog. **Apply** then **Save**. Removed keys
   are deleted on PUT (`initParameters` null values). System and handler-owned
   rows stay read-only in the dialog.
8. Under **Runtime parameters**, **Add runtime parameter**. Enter a **name**,
   optional **type** (defaults to `java.lang.String`), and description.
   **Save** writes the list; GET then Save round-trips those fields. Removing
   every parameter and **Save** **clears** the list. Blank names are dropped
   client-side. On REST, `runtimeParameters` omitted keeps the current list;
   `[]` clears. System and handler-owned rows stay read-only.
9. Under **General**, on the **Restore request parameters on error** checkbox and
   the **Resource locations**, **Supplied resources**, and **Required
   applications** sections, **Add** / **Remove** entries and **Save**. Each
   entry is a single value:

   - **Resource locations** (`resourceLocations`) and **Supplied resources**
     (`suppliedResources`) — absolute addresses (a scheme such as `http`,
     `https`, or `file` is required).
   - **Required applications** (`requiredApplications`) — extension references
     in `handler/context/name` form (for example
     `Java/global/percussion/generic/sys_ToUpperCase`).

   Invalid entries are flagged inline and **Save** does not call the server
   until they are corrected; the REST API rejects the same values with **400**.
   Removing every row and saving clears the stored list. GET then Save
   round-trips unchanged values, and the REST write is partial: an omitted
   list preserves the stored list, and an omitted
   `restoreRequestParamsOnError` preserves the stored flag. **Cancel** restores
   every field to the last saved values. System and handler-owned rows stay
   read-only.
10. Click **Delete** and confirm in the in-app dialog (not a browser prompt).
   The catalog returns with a green **Extension deleted** notice. Delete of a
   missing extension is **404**. Delete of a **system** or **handler-owned**
   extension is blocked in the UI and would be **409** on REST.

## JEXL Extension status (read-only)

An extension is a **JEXL extension** when its supported interfaces include
`com.percussion.extension.IPSJexlExpression`. The server derives the
`jexlExtension` flag from that interface list alone, so the flag is
**read-only** everywhere it appears:

- The catalog **Flags** column shows **JEXL** for a JEXL extension.
- The detail **General** metadata shows a **JEXL Extension** badge (or `—`
  when the interface is absent).
- While creating or editing, a **JEXL Extension** badge appears under the
  interfaces editor as soon as the `IPSJexlExpression` line is present and
  disappears when it is removed — it previews the derived flag, it does not
  set it.

To change JEXL status, add or remove
`com.percussion.extension.IPSJexlExpression` in **Interfaces** and **Save**.
Sending `jexlExtension` on the REST write body has no effect; the field is
returned on reads for information only (see the
[Extensions (catalog)](id:developer-rest) write contract).

## Keyboard

Both dialogs on this surface keep keyboard focus inside the dialog while
open (#7822):

- **Delete confirm** opens with focus on **Cancel** (a destructive confirm,
  so an accidental **Enter** cannot delete). **Tab** / **Shift+Tab** cycle
  between **Cancel** and **Delete extension**; **Escape** cancels without
  deleting and focus returns to the **Delete** button.
- **Edit init parameters** opens with focus on the first editable control
  (**Add parameter** when the list is empty). **Tab** / **Shift+Tab** stay
  inside the dialog; **Escape** closes without applying and focus returns
  to **Edit init parameters** button.

## Limits

- Name, handler, and category are immutable after create.
- Category is an informational grouping token only (it does not affect runtime lookup).
  Allowed characters are letters, digits, underscores, and hyphens, up to 100 characters;
  blank registers uncategorized.
- System and handler-owned extensions cannot be updated or deleted here.

## REST

The chrome calls:

| Action | Request |
|--------|---------|
| List | `GET /services/extensions/catalog` |
| Load | `GET /services/extensions/catalog/item?key=` |
| Create | `POST /services/extensions` (`extensionName` + interfaces; Java needs `className`, JavaScript needs `scriptBody`; optional `category` token, trimmed, blank = uncategorized, invalid = **400**) |
| Save | `PUT /services/extensions/catalog/item?key=` (mutable fields including `methods[]`, `runtimeParameters[]`, `resourceLocations[]`, `suppliedResources[]`, `requiredApplications[]`, and `restoreRequestParamsOnError`; identity not renamed). `methods` omitted keeps the current list; a blank-name entry clears (JAXB drops empty arrays). `runtimeParameters` omitted keeps the current list; a blank-name entry clears. `resourceLocations`, `suppliedResources`, and `requiredApplications` omitted keep the current list; a blank entry clears. `restoreRequestParamsOnError` omitted preserves the stored flag; invalid resource addresses or required-application references are **400**. |
| Delete | `DELETE /services/extensions/catalog/item?key=` (`204` on success) |

JSON bodies wrap under an `Extension` root. Detail and write keys use a **query**
parameter (`key`) because FQNs contain `/`.

Integrator notes: [REST API — Extensions](id:developer-rest).
