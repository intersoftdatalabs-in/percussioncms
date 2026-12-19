---
id: admin-developer-shared-fields
title: Developer Shared Fields
description: Create, save, and delete shared field groups, add or delete nested fields, and save control properties and field rule expressions from Developer Shared Fields chrome
version: "8.2"
order: 44
tags: [admin, developer, shared-fields]
---

# Developer Shared Fields

**Developer → Shared Fields** lists content-editor shared field groups
(Workbench shared field files). Admins can **create**, **save**, and **delete**
a group from this chrome. On group **detail**, Admins can **add** or **delete**
nested fields, edit **field properties**, and **save control properties** (and
optional **choices**) for a selected field.

When editing an existing group, the detail view uses a Workbench-style
multi-tab editor with a sticky header, sticky **Edit / Save / Cancel** toolbar
with an interactive lock-status icon (hover for lock user and time, click for a
toast with lock user, lock time, and last-save timestamp), and two tabs:

- **Fields** — Filename metadata, group identity fields, **Add field** form,
  fields table, **Field properties** editor, **Control properties**, and design
  gaps.
- **Where used** — Content types referencing the selected shared field.

The group **name** is required, must be unique (case-insensitive), and must not
contain spaces or path characters. Optional **filename** defaults to
`{name}.xml`. Nested field **name** must start with a letter and may contain
letters, digits, or underscore (max 50). Optional **data type** defaults to
`text`. Optional **occurrence** uses the same values as REST (`optional`,
`required`, `oneOrMore`, `zeroOrMore`, `count`).

This is **not** the Workbench stylesheet or system-definition editor. The
content-editor **system definition** is a separate catalog
(**Developer → System definition**).

## Readback

The catalog table is a thin read: it lists name, filename, and field count
from `GET /services/sharedfields` and carries no field, control-property,
or choice payload. Opening a row loads the detail from
`GET /services/sharedfields/{name}` and shows the title, the committed name
and filename inputs, and the nested-field table. Packaged groups (for
example the `rssfeeds` Page Auto List widget set) read back with zero
writes: the row renders from the thin list and the detail renders without
creating, renaming, or deleting anything. A group created through the shell
(`POST /services/sharedfields`, filename defaults to `{name}.xml`) reads
back in the detail (title, name, filename) and as a new catalog row showing
that filename; removing it is `DELETE /services/sharedfields/{name}`
(`204` on success), after which the catalog no longer lists that name.

## Where used

The detail **Where used** section lists, for the selected field, every
content type that includes it (name-sorted), backed by
`GET /services/sharedfields/{group}/fields/{field}/usage`. The count next to
the field name tells whether the field is shared into any content type; an
unused field shows that no content type includes it instead of a table.
A content type counts when it carries the field display mapping and the
field is not excluded from that type (the same present-means-included rule
the content-type **Detach** flow uses). The lookup is read-only: it acquires
no design lock, needs no held lock, and performs no writes.

A shared field that is in use cannot be assumed safe to delete or rename:
open each listed content type and **Detach** (or keep) the field there
first. Unknown group or field is **404**; non-Admin callers receive **403**.

## Product path — create, save, delete a group

1. Sign in as **Admin** (write calls require the Admin role).
2. Open **Developer → Shared Fields**, or deep-link
   `spa.jsp?entry=developer&section=shared-fields`.
3. Click **New shared field group**. Create is a two-step wizard (shared
   create-wizard chrome, #7641): step **1. Name** takes the group **name**
   (required — **Continue** stays disabled until the name is valid: no
   spaces, no `*`, no `/` or `..`). Step **2. File and create** hosts the
   optional filename (`{name}.xml` when blank). **Cancel** (either step, or
   **Escape**) returns to the catalog and does not create the group. The
   chrome rejects path separators client-side; REST
   `GET`/`PUT`/`DELETE /services/sharedfields/{name}` with `/` or `..` in
   the path is **404** (not invalid-name **400**) because the extra path
   segments do not match the group resource.
4. Click **Save** on the file step. A duplicate name is **409** and the
   editor shows that the group already exists. After a successful create,
   you can change the filename (or rename) and save again.
5. Click **Delete** and confirm in the in-app dialog (not a browser prompt).
   The catalog no longer lists that group.
   Delete of a missing group is **404**. Delete is refused with **409**
   while content types still include the group — open each including type
   and **Detach** (or remove the type) first, then delete the group.

## Product path — nested fields and control properties

1. Open an existing group (or save a new group first so detail is writable).
2. To **add** a field, enter a **name**. Optional: data type, occurrence,
   **label**, **control**, and **storage size**.
   **Add field** stays disabled until the name is valid. Click **Add field**.
   A duplicate name (including a name already defined in another shared group)
   is **409**. An invalid name is **400**. Unknown group is **404**. Omitted
   label defaults to `name:` and omitted control to `sys_EditBox`.
3. To **delete** a field, click **Delete** on the field row and confirm in the
   in-app dialog. The catalog no longer lists that field. Unknown field is
   **404**.
4. To edit **field properties** for parity with content types (CD-15), enter
   edit mode (**Lock / Edit**), pick a field in **Field properties**, and edit
   **label**, **control**, **default value**, **mime type mode** / **mime type
   value**, **mnemonic** (one ALT key character), **error label**, **show in
   preview**, **show clear field for binary**, and the full-text search flags
   (**include in multi-field query** / **visible to global query**, **enable
   search transformation**, **tokenize search content**). Click **Save** to
   write the sparse `fields[]` patch through `PUT /services/sharedfields/{name}`
   (the request lock is acquired and released on save). Omitted properties stay
   unchanged; reloading the group reads the persisted values back. **Storage
   size** is display-only on an existing field (it is set at creation; changing
   it requires a schema migration and is **400**). Blank label or control,
   mnemonics longer than one character, a non-default mime type mode without a
   value, or a changed storage size return **400**. A lock held by another
   designer is **409**.
5. To **save control properties**, select a field in **Control property
   values**, change parameter values (or add a name/value pair), optionally
   edit **choices**, and click **Save control properties**. GET does not
   require a lock. PUT acquires the shared-definition lock and **releases** it
   on save. **Omit choices** on save to leave the catalog unchanged. Set
   choices **type** to **none** to clear the catalog. Non-Admin callers receive
   **403**. Unknown group or field names are **404**. If another designer holds
   the shared-definition lock, writes are **409**.
6. To edit **field rule expressions**, enter edit mode (**Lock / Edit**), pick a
   field in **Field rule expressions**, and edit one expression per line for
   **validation**, **visibility**, **apply when**, **input translation**, and
   **output translation**. Use the **Read-only (editability)** row controls to
   add, edit, reorder, or remove rules (`ref:` is rejected there and on
   visibility). **Save** writes GET/PUT
   `.../sharedfields/{group}/fields/{field}/ruleExpressions`; the request lock is
   released on save. Before **Edit**, the expression editors stay disabled. The
   rule shape is shared with content types (`ContentTypeFieldRuleExpressions`);
   omitted `applyWhen` / `readOnlyRules` preserve stored values and empty lists
   clear them.

## Limits

- Item-filter rules are a separate catalog (**Developer → Item filters**).
- The content-editor **system definition** is a separate catalog
  (**Developer → System definition** / `GET`/`PUT /services/systemdef`).

## REST

The chrome calls:

| Action | Request |
|--------|---------|
| List | `GET /services/sharedfields` |
| Load | `GET /services/sharedfields/{name}` |
| Create | `POST /services/sharedfields` (`name` required; unique, no spaces) |
| Save | `PUT /services/sharedfields/{name}` (filename, optional rename, and sparse `fields[]` property patches — omitted properties stay unchanged) |
| Delete | `DELETE /services/sharedfields/{name}` (`204` on success; `409` while content types still include the group) |
| Add field | `POST /services/sharedfields/{name}/fields` (`name` required; optional `dataType`, `searchable`, occurrence / required, `label`, `control`, `storageSize`, `defaultValue`, `mimeTypeMode`, `mimeTypeValue`, `mnemonic`, `errorLabel`, `showInPreview`, `showClearBinary`, and FTS flags; wrap root `SharedField`) |
| Delete field | `DELETE /services/sharedfields/{name}/fields/{fieldName}` (`204` on success) |
| Load control properties | `GET /services/sharedfields/{name}/fields/{fieldName}/controlProperties` (no lock) |
| Save control properties | `PUT /services/sharedfields/{name}/fields/{fieldName}/controlProperties` (request lock released on save; wrap root `SharedFieldControlProperties`; omit `choices` to leave unchanged; `choices.type` `none` clears) |
| Load field rule expressions | `GET /services/sharedfields/{name}/fields/{fieldName}/ruleExpressions` (no lock; shared rule DTO `ContentTypeFieldRuleExpressions`; empty `validation`/`visibility`/`inputTranslation`/`outputTranslation`/`applyWhen`/`readOnlyRules` mean none) |
| Save field rule expressions | `PUT /services/sharedfields/{name}/fields/{fieldName}/ruleExpressions` (request lock released on save; wrap root `ContentTypeFieldRuleExpressions`; four lists required, empty clears; `applyWhen` / `readOnlyRules` omitted preserve, empty clears; `type=reference` rejected on visibility/read-only) |
| Where used | `GET /services/sharedfields/{group}/fields/{field}/usage` (read-only; name-sorted `usedBy`, empty when unused; unknown group/field `404`) |

Writes lock the shared definition for the request and release it on save.

Integrator notes: [REST API — Shared fields](id:developer-rest).
