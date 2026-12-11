---
id: admin-developer-communities
title: Developer Communities
description: Create, rename, describe, and delete CMS communities, edit roles, and set Content Explorer new-search defaults from Developer Communities chrome
version: "8.2"
order: 45
tags: [admin, developer, communities]
---

# Developer Communities

**Developer → Communities** lists CMS communities (label, unique name, id, and
description). Admins can **create** a community, **rename** one, **set or clear
its description**, and **delete** one from this chrome. Open an existing
community to **edit role membership**, set **Content Explorer new-search
defaults**, and inspect **object visibility**. Per-object COMMUNITY ACL entries
stay on object detail panels (for example content types). Rename does not
change the description. Description save does not change the name or roles.

## Editor tabs

Opening a community opens a Workbench-style multi-tab editor with a sticky
header and sticky **Edit / Save / Cancel** toolbar with an interactive
lock-status icon (hover for lock user and time, click for a toast with lock
user, lock time, and last-save timestamp):

- **General** — name/rename, label/description, Content Explorer new-search defaults (dual-list **Available** / **Selected** slush-bucket picker), and known gaps.
- **Roles** — community role membership (dual-list **Available** / **Selected** slush-bucket picker).
- **Visibility** — visible design objects by type.

Click **Edit** to unlock fields and inline editors across tabs, **Save** to
persist changes and return to read-only, or **Cancel** to discard unsaved edits
and return to read-only.

## Readback

The catalog table is a thin read: it lists label, unique name, id, and
description from `GET /services/communities/find?name=*` and carries no
role payload. Opening a row loads the detail from
`GET /services/communities/{idOrName}` (numeric id, GUID string, or exact
name) and shows the title, name, numeric id, GUID, stored description, the
role membership lens, new-search defaults, and the visibility lens.
Packaged communities (for example `Default`) read back with zero writes:
the row renders from the thin list and the detail renders identity plus
lenses without creating, renaming, or deleting anything.

## Filter the catalog

Type in **Filter catalog** to narrow the rows by label, name, or
description. Filtering is client-side: it never calls the server and never
changes catalog data. A query with no matches shows "No communities match
the current filter"; clearing the box restores the full list.

## Product path — create, rename, description, and delete

1. Sign in as **Admin** (create, rename, and delete require the Admin role).
2. Open **Developer → Communities**, or deep-link
   `spa.jsp?entry=developer&section=communities`.
3. Click **New community**. Create is a two-step wizard (shared
   create-wizard chrome, #7493): step **1. Name** takes the **name**
   (required, unique, case-insensitive; spaces are allowed). **Continue**
   stays disabled until the name is non-blank after trim. Step
   **2. Review and create** echoes the name for confirmation. **Cancel**
   (either step, or **Escape**) returns to the catalog and does not call
   the server; the typed name is not added.
4. Click **Create community**. A duplicate name is **409** and the editor
   shows that the community already exists. A blank name is **400**. A
   non-Admin session is **403**. After a successful create, the catalog
   includes the new row when you return to the list, and the detail panel
   still offers **role membership** save.
5. Open an existing community. Under **Rename community**, click **Edit name**
   to open the editor; the name field autofocuses and starts as the current
   name. The detail title does not change while you type. **Escape** cancels
   without saving, same as **Cancel**, which restores the field and does not
   call the server. When the editor closes (Escape, Cancel, or a successful
   rename), focus returns to **Edit name**.
6. Enter a new name (required, unique, case-insensitive, at most **50**
   characters; spaces are allowed) and click **Rename**. Rename stays disabled
   for a blank name, a name longer than 50 characters, or the same name.
   A duplicate name is **409**, a blank or overlong name is **400**, and a
   non-Admin session is **403**. Those responses keep the previous name on
   the detail title and in the catalog. After a successful rename, the detail
   title and the catalog row show the new name (the catalog does not show it
   before the rename succeeds). Description and role membership are unchanged.
7. Open an existing community. Under **Community description**, click
   **Edit description** to open the editor; the field autofocuses and starts
   as the stored description (empty when none is stored). The detail
   text does not change while you type. **Escape** cancels without saving,
   same as **Cancel**, which restores the field and does not call the
   server. When the editor closes (Escape, Cancel, or a successful save),
   focus returns to **Edit description**, and the save confirmation is
   announced via a live region. **Save description** stays disabled when the
   trimmed text matches the stored description, including whitespace-only
   when the stored description is empty.
8. Enter a new description (at most **255** characters) or clear the field,
   then click **Save description**. A description longer than 255 characters
   is **400** and is not saved. A non-Admin session is **403**. A design lock
   held by another session is **409**. Those responses keep the previous
   description on the detail and in the catalog. After a successful save,
   the detail text and the catalog description show the stored value (or
   nothing, when cleared). The name and role membership are unchanged.
9. Open an existing community and click **Delete community**, then confirm
   in the in-app dialog (not a browser prompt). **Cancel** closes the dialog
   without calling the server and the row stays. The catalog drops the row
   only after the DELETE succeeds. Delete of a missing community is
   **404**. A malformed delete is **400**. A community that is still **in
   use** (dependencies) is **409** and remains — the SPA does **not** send
   `ignoredependencies` and does not steal. Non-Admin is **403**. Those
   error responses keep the community on the detail panel and in the
   catalog.

## Product path — role membership (assign / unassign)

1. Open an existing community on **Developer → Communities**.
2. Under role membership, check roles to **assign** and uncheck roles to
   **unassign**. The picker is the full security role catalog
   (`GET /services/communities/roles`).
3. Click **Save roles**. The server replaces the community’s role set with the
   checked roles (same full-set replace as Workbench dual-list save). Clearing
   every checkbox and saving removes all associations. The detail panel
   refreshes membership from the PUT response and shows a short saved-count
   status notice.
4. A missing community is **404**. A role entry without id/guid is **400**.

## Accessibility

- The detail **Back to list** button and **Save roles** expose their visible
  labels as their accessible names (no contradicting `aria-label`), so
  screen readers and voice control hear/activate exactly what sighted users
  see. Error text on the panel uses `role="alert"` and save confirmations
  use a `role="status"` live region.
- Keyboard: **Rename** and **description** editors autofocus on open,
  **Escape** cancels without saving, and focus returns to the invoking edit
  control when an editor closes.

## Product path — new-search defaults

Workbench assigned which searches are offered as **new search** (`cxNewSearch`)
for each community. That assignment is now on the community detail panel.

1. Open **Developer → Communities** and open a community.
2. Under **New-search defaults**, check or uncheck searches from the Developer
   Searches catalog. This list does **not** create searches — create them on
   [Developer Searches](id:admin-developer-searches).
3. Click **Save new-search defaults**. The set is replaced immediately. Clearing
   every checkbox and saving **clears** explicit defaults for that community
   (HTTP **200**, empty set — not 404).
4. An unknown search in the saved set is **400**. A non-Admin session is **403**.
   A missing community is **404**. A design lock held by another user is **409**.

## Limits

- Create uses the existing bulk REST (`POST /services/communities/bulk`). The
  server persists on create (Workbench Finish create+save). Name is the catalog
  key. The SPA does not PUT the DTO back after create.
- Rename uses `POST /services/communities/{idOrName}/rename` with
  `{"CommunityRename":{"name":"…"}}`. It does not change the description or
  role membership. The stored name is at most 50 characters.
- Description uses `POST /services/communities/{idOrName}/description` with
  `{"CommunityDescription":{"description":"…"}}`. An empty `description`
  clears the stored value. It does not change the name or role membership.
  The stored description is at most 255 characters. The same text after trim
  does not write.
- Delete uses `DELETE /services/communities/bulk` with the community GUID
  and `ignoredependencies=false`.
- Community visibility remains a read-only lens. Object ACL for a COMMUNITY
  principal is edited on the object, not here.
- New-search defaults replace the whole set on save. Empty is a valid clear.
  Search create/delete stays on Developer Searches.
- Session community switch in the header is a separate membership list; it
  is not this catalog.

## REST

The chrome calls:

| Action | Request |
|--------|---------|
| List | `GET /services/communities/find?name=*` |
| Load | `GET /services/communities/{idOrName}` |
| Create | `POST /services/communities/bulk` (name list; server persists) |
| Rename | `POST /services/communities/{idOrName}/rename` (`CommunityRename.name`; max 50) |
| Description | `POST /services/communities/{idOrName}/description` (`CommunityDescription.description`; max 255; empty clears) |
| Available roles (picker) | `GET /services/communities/roles` |
| Assign / unassign roles | `PUT /services/communities/{idOrName}/roles` (full membership replace; `{"CommunityRoleList":[]}` clears) |
| New-search defaults | `GET` / `PUT /services/communities/{idOrName}/new-search-defaults` |
| Delete | `DELETE /services/communities/bulk` (GuidList; `ignoredependencies=false`) |

Integrator notes: [REST API](id:developer-rest). Related security chrome:
[Users, roles & security](id:admin-users-roles).
