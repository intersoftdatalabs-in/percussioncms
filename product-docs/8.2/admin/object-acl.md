---
id: admin-object-acl
title: Object ACL & default template
description: Design access and Runtime visibility on design objects, and the Developer default ACL template
version: "8.2"
order: 43
tags: [admin, security, acl, developer]
---

# Object ACL & default template

Design objects (content types, templates, and other Developer catalog peers) carry an
**Object ACL**. The editor splits permissions into two layers that match Workbench:

| Layer | Columns | Meaning |
|-------|---------|---------|
| **Design access** | Read, Update, Delete, Modify ACL | Who can see and change the design object in the CMS |
| **Runtime visibility** | Visible | Whether the object is visible at runtime (for example to a community) |

Special rows such as **Default** (USER) and **AnyCommunity** (COMMUNITY) stay protected
on content-type ACLs. You can change their permission checkboxes; you cannot remove
those system principals.

Every catalog detail panel that mounts the Object ACL section behaves the
same way: it loads the ACL for the object GUID, lets you edit entry drafts
in place, and saves the **full entry list** in one bulk request. There is
no per-row save — toggling a checkbox or adding a principal changes only
the draft until you click **Save ACL**.

## Permission model in detail

Design-access columns (wire names in parentheses):

- **Read** (`READ`) — can open/read the design object in Developer tools.
- **Update** (`UPDATE`) — can save changes to the design object.
- **Delete** (`DELETE`) — can delete the design object.
- **Modify ACL** (`OWNER`) — can change the object ACL itself. The column
  is labelled “Modify ACL” even though the wire permission is `OWNER`.

Runtime-visibility column:

- **Visible** (`RUNTIME_VISIBLE`) — the object is visible at runtime, for
  example to a community in Content Explorer. This is a separate layer
  from design Read: a principal can hold design Read without runtime
  visibility, and vice versa.

Principal types accepted on an entry are **ROLE**, **USER**,
**COMMUNITY**, and **GROUP**. The add-entry form defaults to ROLE; the
create-ACL owner form defaults to USER. Entry names are matched
case-insensitively for duplicate detection, except the two system
principals, which are unique by kind (at most one Default, at most one
AnyCommunity).

### When the Runtime visibility column appears

Runtime columns are shown for runtime-relevant kinds — content types,
display formats, action menus, menu entries, searches, sites, templates,
variants, views, and workflows — and for unknown kinds (so an existing
`RUNTIME_VISIBLE` bit is never hidden from the editor). Other kinds (for
example slots, keywords, locales, item filters, and shared fields) hide
the runtime group unless an existing entry already carries
`RUNTIME_VISIBLE`, in which case the column appears so the bit stays
editable. The layer header row stays visible while the entry list is
empty, so an empty ACL still shows the two permission groups.

### Protected system principals

- **Default** is a **USER** principal used when no user/group/role entry
  matches. **AnyCommunity** is a **COMMUNITY** principal used when no
  community entry matches.
- Both rows are marked **Protected** and offer no remove action. Their
  permission checkboxes remain editable.
- If an ACL you open is missing either row, use **Add Default entry** or
  **Add AnyCommunity entry** below the table, then toggle permissions and
  save. New special rows start with Read design access; adjust the other
  columns before saving.
- Saved entries display with Default first, AnyCommunity second, then the
  remaining entries in their existing order.

## Product path — open Object ACL

1. Sign in as a user with Developer access (for example **Admin**).
2. Open **Developer** from product navigation, or deep-link
   `spa.jsp?entry=developer`.
3. Open a catalog that supports Object ACL:
   - **Content types** → first type → **Open**
   - **Templates** → first template → **Open**
   - **Display Formats** → a format such as **By_Author** → **Open**
   - **Action Menus** → first menu → **Open**
   - **Views** → first view → **Open**
   - **Workflows** → a workflow → **Open** → **Security** tab (GUID comes
     from the workflow graph)
   - **Slots** → a slot → **Open** → **Security** tab
   - **Item Filters** → a filter → **Open** → **Security** tab (GUID is the
     filter id)
   - **Keywords** → a keyword → open it → **Security** section below the
     choices
   - **Locales** → a locale → **Open** → **Security** tab
4. On the detail panel, confirm the header **GUID** is populated when the object
   has an id — the product uses the nested Guid, a plain `guidString`, the catalog
   list GUID, or a typed id synthesis (`0-4-{templateId}`, `0-107-{actionId}`,
   `0-18-{viewId}`). Workflows read the graph GUID; locales read the locale
   GUID; item filters read the filter id.
5. Expand **Object ACL**. When that GUID is present, the table (or empty create
   path) loads — it must **not** say “Object GUID not available”.
6. Confirm the table shows **Design access** and **Runtime visibility** column groups
   (runtime-relevant object kinds such as content type, template, and display
   format always show **Visible**). Those layer headers stay visible even when
   the ACL has **no entries yet** (no draft row required) — only the body is empty
   until you add a principal.
7. To persist permissions: add **Default**, **AnyCommunity**, and any extra USER
   or ROLE principal, then click **Save**. Reopen the same object — those entries
   must still be present (Default, AnyCommunity, and the USER you added). The
   product updates the existing object ACL; it does not create a second empty
   ACL. If the object has no ACL yet, create one first (owner principal) and then
   save the additional entries.

Content type **Lock / Save / Unlock** chrome is documented under
[Developer Content Types](id:admin-developer-content-types).

Deep links:

- Content types: `spa.jsp?entry=developer&section=content-types`
- Templates: `spa.jsp?entry=developer&section=templates`
- Display formats: `spa.jsp?entry=developer&section=display-formats`
- Action Menus: `spa.jsp?entry=developer&section=action-menus`
- Views: `spa.jsp?entry=developer&section=views`
- Workflows: `spa.jsp?entry=developer&section=workflows`
- Slots: `spa.jsp?entry=developer&section=slots`
- Item Filters: `spa.jsp?entry=developer&section=item-filters`
- Keywords: `spa.jsp?entry=developer&section=keywords`
- Locales: `spa.jsp?entry=developer&section=locales`

## Product path — create an ACL for an object that has none

When `GET /services/acls/object/{guid}` returns 404, the section shows
“No ACL defined for this object.” with a create form instead of the entry
table:

1. Enter the **Owner principal** name — the user or role that owns the new
   ACL — and its type (USER by default; ROLE, COMMUNITY, and GROUP are
   also accepted).
2. Click **Create ACL**. The server creates the ACL with that single owner
   entry.
3. Your per-user **default ACL template** (next section) is then merged
   onto the new ACL: template principals whose names are not already
   present are added, and existing principals (including the owner you
   just created) keep their permissions. A successful merge shows
   “Object ACL created and default template applied.”
4. The template merge is best-effort. If it fails, the ACL still exists
   with the owner entry and the section warns “ACL created, but could not
   apply the default ACL template.” — add the missing entries manually
   and save; do not create a second ACL.

After creation the section switches to the normal entry table. An ACL
that exists but has no entries shows “No ACL entries yet — add a
principal below.” rather than the create form.

## Product path — edit entries and save

1. **Add entry**: type a principal name (role, user, or community name),
   pick the type, and click **Add entry**. A name+type that already exists
   is rejected inline (“An entry with that name and type already exists.”)
   and no draft row is added.
2. **Toggle permissions** per row under Design access and Runtime
   visibility. Changes are draft-only until save.
3. **Remove** deletes a draft row immediately (no confirmation); protected
   Default/AnyCommunity rows cannot be removed. Removing a row and then
   leaving the panel without saving discards the removal — the stored ACL
   is untouched until **Save ACL** succeeds.
4. Click **Save ACL**. The editor sends the full ACL — identity plus
   entry list — as `{ "AclList": [ { …, "aclEntries": [ … ] } ] }` to
   `PUT /services/acls/bulk`. Note the envelope holds **ACL objects**,
   not bare principal entries; sending entries without their enclosing
   ACL identity cannot update the intended object. On success it shows
   “Object ACL saved.” and reloads the stored ACL.
5. If the save succeeds but the reload fails, the section warns “ACL
   saved, but could not reload the updated ACL.” — reopen the panel to
   confirm the stored entries before editing further.

## Product path — default ACL template (Preferences)

New object ACLs can seed from a **per-user default template**. That template is
stored as the user preference `developer.defaultObjectAclTemplate`.

1. Open **Developer → Preferences** (`spa.jsp?entry=developer&section=preferences`).
2. Under **Security**, review the **default ACL template** table.
3. The table uses the same **Design access** / **Runtime visibility** groups as
   Object ACL on a design object.
4. The system default is:
   - **Default** (USER): Read, Update, Delete, Modify ACL (Visible off)
   - **AnyCommunity** (COMMUNITY): Visible on
5. To change Runtime visibility for **Default**, check or clear **Visible**, then
   click **Save default ACL template**.
6. Reload **Developer → Preferences** (full page refresh or leave and return).
   **Visible** must match what you saved. The source line should indicate a saved
   preference, not only the system default.

Template editor details:

- The **Source** line distinguishes “saved user preference” from “system
  default (no preference stored)”. Until you save once, you are editing a
  copy of the system default.
- **Reset to system default** restores the editor draft to Default
  (Read/Update/Delete/Modify ACL) plus AnyCommunity (Visible); it does
  **not** save. Click **Save default ACL template** to persist the reset,
  or reload the panel to abandon it.
- The template must contain at least one entry before save (“Template
  must include at least one entry before save.”), duplicate name+type
  rows are rejected, and saving requires a signed-in user.
- Entry types in the template are ROLE, USER, COMMUNITY, and GROUP — the
  same principal types as an object ACL entry. Changes affect only ACLs
  created afterwards; existing object ACLs are never rewritten by a
  template change.

If Save appears to succeed but **Visible** is unchecked after reload, the preference
did not persist — check that you are still signed in, then retry. The product loads
the named preference first and falls back to the full preference list so a saved
template is not dropped on reload.

## Troubleshooting

- **“Object GUID not available — cannot load ACL.”** The detail panel
  could not resolve a GUID for the object, so no ACL request was made.
  Sites and display formats have object-specific wording (“This site has
  no object GUID”, “This display format has no object GUID”). Reopen the
  object from its catalog list (the list GUID is a supported source);
  a still-unsaved new object has no ACL to load yet.
- **“No ACL defined for this object.” on an object that should have one.**
  The object-GUID lookup returned 404, meaning no ACL exists yet — use
  the create path above rather than looking for a missing table.
- **Save ACL fails but toggling worked.** The bulk save was rejected
  server-side; the section shows “Could not save object ACL.” and keeps
  your drafts. Fix the reported cause and save again without leaving
  the panel. For API integrators: the SPA’s preferred body is
  `{ "AclList": [ { …, "aclEntries": [ … ] } ] }` — ACL objects carrying
  their entries. The server reader also accepts a legacy bare array of
  ACL objects (`[ { … } ]`) and a nested `{ "AclList": { "Acl": [ … ] } }`
  form, but a bare array of *entries* (no enclosing ACL) is not a bulk
  save.
- **Visible column missing on a slot/keyword/locale.** Expected for
  non-runtime kinds with no `RUNTIME_VISIBLE` entry. Use a runtime-
  relevant kind (content type, template, display format, view, workflow,
  and peers) to edit runtime visibility as a first-class column.
- **Template change did not affect an existing object.** By design: the
  template merges only at ACL creation. Edit that object’s ACL directly
  and save it.
- **Created ACL is missing Default/AnyCommunity.** Add them with the
  **Add Default entry** / **Add AnyCommunity entry** buttons, set their
  checkboxes, and save. If your default template defines them, they are
  normally merged automatically at creation.

## REST

The editor calls:

| Action | Request |
|--------|---------|
| Load for object | `GET /services/acls/object/{objectGuid}` (**404** when no ACL exists) |
| Create ACL | `POST /services/acls/` with `{ "CreateAclRequest": { "objectGuid": …, "owner": { "name": …, "type": … } } }` |
| Save (full replace) | `PUT /services/acls/bulk` with `{ "AclList": [ { …, "aclEntries": [ … ] } ] }` (server reader also accepts a bare ACL-object array and the nested `Acl` form) |

The default ACL template is stored through the preferences API as the
per-user preference `developer.defaultObjectAclTemplate` (category
`sys_preferences`, private context); there is no dedicated ACL-template
endpoint.

## Related

- [Users, roles & security](id:admin-users-roles)
- [Sites & content structure](id:admin-sites)
- [Developer Content Types](id:admin-developer-content-types) — content
  type ACLs in context, including Lock / Save / Unlock chrome
- [Developer Templates](id:admin-developer-templates) — template ACLs
- [Developer Workflows](id:admin-developer-workflows) — the workflow
  Security tab reads its GUID from the workflow graph
