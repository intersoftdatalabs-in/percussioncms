---
id: developer-community-visibility
title: Community Visibility Navigator
description: Read-only Developer navigator that groups design objects by community and object type, with Open hand-off into peer catalogs
version: "8.2"
order: 61
tags: [developer, communities, visibility, acl]
---

# Community Visibility Navigator

**Developer → Community Visibility** is a read-only navigator in the Developer
shell (**UI** domain). It lists communities, lazily loads the design objects
visible to each community, and groups those objects by object type. It
complements per-object ACL editing — it does not replace the Object ACL editor
on a design object.

Deep link: `spa.jsp?entry=developer&section=community-visibility` (aliases
`communityvisibility`, `comm-visibility`, `visibility-navigator`, and `se05`
normalize to the same section).

## Browse communities and visible objects

1. Open **Developer → Community Visibility**. Communities are sorted
   alphabetically by displayed title (label, otherwise name). While loading
   the panel shows **Loading community visibility navigator...**; an empty
   list shows **No communities returned for the visibility navigator.**; a
   failed community list shows **Could not load communities for the
   visibility navigator.**
2. Expand a community row to load its visible objects. Visibility is loaded
   lazily per community via `POST /services/communities/visibility` with the
   community GUID. The community body shows **Loading objects for this
   community...** while in flight, **Could not load objects for this
   community.** on failure, and **No visible design objects returned for this
   community.** when the community has no visible objects. A community without
   a GUID shows **Community GUID not available — cannot load visibility for
   this community.**
3. Expand a type group to see its objects. A group header shows the type label
   and object count. Groups use the curated order **Content type (NODEDEF)**,
   **Template (TEMPLATE)**, **Slot (SLOT)**, **Display format
   (DISPLAY_FORMAT)**, **Search (SEARCH_DEF)**, **View (VIEW_DEF)**, **Site
   (SITE)**, **Workflow (WORKFLOW)**, **Menu action (ACTION)**, **Item filter
   (ITEM_FILTER)**; other types sort after alphabetically, and a blank type is
   shown as **Unknown type**. Objects inside a group sort alphabetically by
   label, name, GUID, or id.
4. Each object row shows **Type**, **Name**, **Label**, and **GUID** (or the
   numeric id when no GUID is available).

The tree exposes `tree` / `treeitem` roles with `aria-expanded` state for
communities and type groups.

## Re-expanding and retrying

- Expanding another community or repeating an expand that already loaded uses
  the cached result for a ready community.
- Collapsing a community resets its expanded type groups; re-expanding a
  failed community retries its visibility request.
- A stale visibility response from a previous expand is ignored if the
  community was collapsed and re-expanded.

## Open hand-off to peer catalogs

A row shows an **Open** button when its type maps to a Developer catalog
section; otherwise the action column shows `—`. The hand-off switches the
shell to the peer section and auto-selects and opens the referenced object:

| Visibility object type | Peer Developer section |
|------------------------|------------------------|
| `NODEDEF` | Content types |
| `TEMPLATE` | Templates |
| `SLOT` | Slots |
| `DISPLAY_FORMAT` | Display formats |
| `SEARCH_DEF` | Searches |
| `VIEW_DEF` | Views |
| `SITE` | Sites |
| `WORKFLOW` | Workflows |
| `ACTION` | Action menus |
| `ITEM_FILTER` | Item filters |

The object token prefers the object's name, then its GUID string, then its
numeric id. The hand-off is consumed once: if the object was renamed or
deleted, the peer catalog shows a notice naming the token instead of opening
anything, and revisiting the tab later shows the plain catalog. Manually
picking another section in the domain tree drops a pending hand-off.

The same targeting is available as a URL:
`/cm/app/developer/<section>?object=<token>` or
`spa.jsp?entry=developer&section=<slug>&object=<token>` (it survives login
returns). Blank or unsafe tokens are ignored.

## REST surface

| Purpose | Request |
|---------|---------|
| List communities | `GET /services/communities/find?name=*` |
| Visible objects for a community | `POST /services/communities/visibility` with `[<communityGuid>]` |

Integrator notes: [REST API](id:developer-rest).

## Related

- [Developer shell](id:developer-shell-ia)
- [Object ACL & default template](id:admin-object-acl)
- [Developer Communities](id:admin-developer-communities)
