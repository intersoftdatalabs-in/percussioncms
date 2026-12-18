---
id: admin-developer-item-filters
title: Developer Item Filters
description: Create, save, copy, rename, delete, and edit assembly item-filter rules from Developer Item Filters chrome
version: "8.2"
order: 45
tags: [admin, developer, item-filters]
---

# Developer Item Filters

**Developer → Item Filters** lists assembly item filters (Workbench **Item
Filter** editor: unique name, description, parent filter, and rules). Admins
can **create**, **save**, **copy**, **rename**, and **delete** a filter from this chrome, and can
**add**, **edit**, and **remove** rule rows (rule name plus parameter
name/value pairs) on the detail panel. The **name** is required, must be
unique (case-insensitive), and must not contain spaces, wildcards (`*` / `%`),
or path characters. The name field itself stays read-only after create;
renaming happens in the **Rename item filter** section on the detail panel.

When editing an existing item filter, the detail view uses a Workbench-style
multi-tab editor with a sticky header, sticky **Edit / Save / Cancel** toolbar
with an interactive lock-status icon (hover for lock user and time, click for a
toast with lock user, lock time, and last-save timestamp), and three tabs:

- **General** — GUID metadata, filter name, description, legacy authtype, and
  parent filter.
- **Rules** — Item-filter rule rows and per-rule parameters.
- **Security** — Object ACL permissions for the filter.

Rule names are extension references (typically
`Java/global/percussion/itemfilter/…`); the rule-name field offers registered
item-filter rule extensions as suggestions, and a custom extension name can
still be typed. This chrome is a row editor over the
Admin REST contract — it is **not** the classic Workbench rule-builder UI.

## Product path — create, save, delete

1. Sign in as **Admin** (write calls require the Admin role).
2. Open **Developer → Item Filters**, or deep-link
   `spa.jsp?entry=developer&section=item-filters`.
3. Click **New item filter**. Create is a two-step wizard (shared
   create-wizard chrome, #7530): step **1. Name and settings** takes the
   **name** (required — **Continue** stays disabled until the name is valid:
   no spaces, no `*` / `%`, no `/` or `..`), plus optional description,
   parent filter name, and legacy authtype. Step **2. Rules and create**
   hosts the rules editor (**Add rule** before the first save stays
   available here). **Cancel** (either step, or **Escape**) returns to the
   catalog and does not call the server.
4. Click **Save**. A duplicate name is **409** and the editor shows that the
   filter already exists. An invalid name or rule is **400**. A non-Admin
   session is **403**. After a successful create, the name field is read-only.
5. Change the description (or parent / authtype / rules) and **Save** again.
   GET fields already on detail (`description`, `parentFilter`,
   `legacyAuthtype`, `rules`) round-trip on save.
6. Click **Delete** and confirm in the in-app dialog (not a browser prompt).
   The catalog no longer lists that filter.
   Delete of a missing filter is **404**. A filter still associated with a
   content list is **409**.

## Product path — rule rows

1. Open an existing filter (or stay on detail after create).
2. Click **Add rule**. Enter the extension rule name. Optionally **Add
   parameter** and fill **name** / **value** (blank parameter names are dropped
   on save).
3. Click **Save**. The Admin `PUT /services/itemfilters/{idOrName}` body
   includes `rules[]`. A following GET shows the same rows.
4. Edit a rule name or parameter in place, or **Remove rule** / **Clear all
   rules**, then **Save**. Clearing all rules and saving sends `rules: []`
   plus `clearRules: true`, which clears stored rules. Omitting `rules` on a
   PUT (REST clients that do not send the field) leaves stored rules unchanged
   — this chrome always sends the current draft.

## Product path — copy and rename

1. Open an existing filter on the **General** tab.
2. Click **Copy item filter**, type the new name (unique, no spaces, wildcards,
   or path characters), and click **Copy item filter**. The copy carries the
   description, rules (with parameters), parent filter, and legacy authtype,
   and the editor switches to the copy. A duplicate name is **409**.
3. Click **Rename item filter**, type the new name, and click **Rename item
   filter**. Description, rules, parent, and authtype are unchanged; a
   case-only rename is allowed. A duplicate name is **409**, an invalid name
   is **400**, and a non-Admin session is **403**. **Cancel** does not call
   the server.

## Readback

The catalog and detail panels are thin reads over the Admin REST contract —
opening a row never writes. The catalog lists every filter by **name** with
its rule count, parent filter, and description; opening a row shows the
stored **name** (read-only), **description**, parent, legacy authtype, and
rule rows exactly as `GET /services/itemfilters/{idOrName}` returns them. A
filter created in the shell appears as a new catalog row with its description
after save, and disappears from the catalog after delete.

## Limits

- The name field is read-only after create; use **Rename item filter** (the
  name is otherwise immutable, and PUT never renames).
- Rule names must resolve as item-filter extensions at runtime; unknown or
  blank rule names are **400**.
- Pipeline SQL filters are a different Developer surface.

## REST

The chrome calls:

| Action | Request |
|--------|---------|
| List | `GET /services/itemfilters` |
| Load | `GET /services/itemfilters/{idOrName}` |
| Create | `POST /services/itemfilters` (`name` required; unique, no spaces; optional `rules[]`) |
| Save | `PUT /services/itemfilters/{idOrName}` (description, parent, authtype, rules) |
| Copy | `POST /services/itemfilters/{idOrName}/copy` (`ItemFilterCopy` body with the new `name`) |
| Rename | `POST /services/itemfilters/{idOrName}/rename` (`ItemFilterRename` body with the new `name`) |
| Delete | `DELETE /services/itemfilters/{idOrName}` (`204` on success) |

Writes lock the filter for the request and release it on save.

Integrator notes: [REST API — Item filters](id:developer-rest).
