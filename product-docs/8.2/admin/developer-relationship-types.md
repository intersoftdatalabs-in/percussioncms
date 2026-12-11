---
id: admin-developer-relationship-types
title: Developer Relationship Types
description: Create, edit, and delete user relationship types from Developer Relationship Types chrome
version: "8.2"
order: 44
tags: [admin, developer, relationship-types]
---

# Developer Relationship Types

**Developer → Relationship Types** lists system and user relationship type
definitions (name, label, category, cloning flags, cloning field overrides,
effects, and properties).
Admins can **create**, **save**, and **delete** **user** relationship types
from this chrome. Packaged **system** types remain **read-only** — open them
to inspect effects, properties, and cloning field overrides, then create a
user type (optionally **Copy from** a system type) to customize.

## Editor tabs

Opening a relationship type opens a Workbench-style multi-tab editor with a
sticky header, sticky **Edit / Save / Cancel** toolbar with an interactive
lock-status icon (hover for lock user and time, click for a toast with lock
user, lock time, and last-save timestamp), and four tabs:

- **General** — name, label, description, category, system properties, and design gaps.
- **Cloning** — cloning flags and cloning field overrides.
- **Effects** — relationship effects and conditions.
- **Properties** — user properties.

## Readback

The catalog table is a thin read: it lists name, label, category, type,
and flags from `GET /services/relationshiptypes`
(`{"RelationshipType":[...]}`). Opening a row loads the detail from
`GET /services/relationshiptypes/{idOrName}` and shows the title, label,
description, cloning and revision flags, the cloning field-override
list, effects with conditions and execution contexts, and the system and
user property lists. Packaged **system** types (for example
`ActiveAssembly`) read back with zero writes: the row renders from the
thin list and the detail renders read-only with no Save or Delete
chrome.

## Product path — create, save, delete

1. Sign in as **Admin** (write calls require the Admin role).
2. Open **Developer → Relationship Types**, or deep-link
   `spa.jsp?entry=developer&section=relationship-types`.
3. Click **New relationship type**. Create is a two-step wizard (shared
   create-wizard chrome, #7530): step **1. Name and category** takes the
   **name** (no spaces or wildcards; cannot be renamed later), optional
   label and description, and either a **category** (for example `Generic` /
   `rs_generic`) or **Copy from** an existing type (Workbench
   copy-from-system) — **Continue** stays disabled until the name is valid
   and a category or copy source is set. Cloning / revision flags stay on
   this step (when not copying). Step **2. Behaviors and create** hosts the
   **cloning field overrides** editor and the **user properties** editor.
   **Cancel** (either step, or **Escape**) returns to the catalog and does not
   create the type.
4. On step 2, optional: **Add override**, enter a content-editor **field
   name** (for example `sys_title`), a UDF **extension ref** (for example
   `Java/global/percussion/generic/sys_Literal`), and optional
   comma-separated UDF params. Optional: **Add property**, enter a **name**
   (for example `qa_slotid`) and a **value**. Click **Save**. A duplicate
   name is **409**. After a successful create, the name field is read-only
   and the type appears in the catalog.
5. Open a **user** type, change the label (or category / flags), and **Save**
   again.
6. **Cloning field overrides:** on a user type, **Add override**, enter a
   content-editor **field name** (for example `sys_title`), a UDF **extension
   ref** (for example `Java/global/percussion/generic/sys_Literal`), and
   optional comma-separated UDF params. Optional: **Add condition** on the
   override row, enter a **variable**, **operator** (for example `=`), and
   **value** — the override applies only when every clause matches. **Save**
   persists the full list. Remove every row and **Save** to **clear**
   overrides; removing every condition row clears the rule list on that
   override. System types show the list read-only.
7. **Effect extensions:** on a user type, **Add effect**, enter an **extension
   ref** (for example `Java/global/percussion/generic/sys_Literal`), pick an
   **activation end point** (`owner`, `dependent`, `either`), optional
   **function properties** (literal parameter values in call order), optional
   conditions and execution contexts. **Save** creates the effect. **Remove**
   on an effect row deletes that extension on **Save**. Editing the label (or
   flags, overrides, conditions) round-trips untouched effects. System types
   show the same fields read-only.
8. **Effect conditions and execution contexts:** on a user type that already
   has effects (for example after **Copy from** **Active Assembly-Mandatory**;
   packaged **Active Assembly** may have none), **Add
   condition** on an effect row. Enter a **variable**, **operator** (for
   example `=`), and **value**. Check one or more **execution contexts**
   (`PreConstruction`, `PostWorkflow`, …). **Save** round-trips on GET.
   Remove every condition row (or uncheck every context) and **Save** to
   **clear**. System types show the same fields read-only.
9. **User properties:** on a **user** type, **Add property**, enter a unique
   **name** and a **value**. **Save** persists the full list; the editor
   round-trips existing properties on every save, so editing the label (or
   flags, overrides, conditions) no longer drops them. Remove every row and
   **Save** to **clear**. A row with a blank name, or a duplicate name,
   blocks **Save** until fixed or removed. System types show the list
   read-only.
10. Click **Delete** and confirm in the in-app dialog (not a browser prompt).
    The catalog no longer lists that type. Delete of a missing type is **404**.
    A **system** type cannot be deleted (**409**); the editor hides Save/Delete
    for system types.

## Limits

- System relationship types are immutable in this chrome (and via REST).
- Name is immutable after create.
- Function properties are literal parameter values; variable/context-bound
  bindings beyond literals stay Workbench-side.
- Association runtime (item-to-item links) is out of scope — this chrome
  covers type design only.

## REST

The chrome calls:

| Action | Request |
|--------|---------|
| List | `GET /services/relationshiptypes` |
| Load | `GET /services/relationshiptypes/{idOrName}` |
| Create | `POST /services/relationshiptypes` (`name` + `category` or `copyFrom`) |
| Save | `PUT /services/relationshiptypes/{idOrName}` (name immutable) |
| Delete | `DELETE /services/relationshiptypes/{idOrName}` (`204` on success) |

Integrator notes: [REST API — Relationship types](id:developer-rest).
