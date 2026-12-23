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

## Access and scope

- The Developer shell route requires the **Admin** or **Designer** role; a
  user without either is redirected to `/home`. The SPA gate is a UX gate
  only — the REST calls remain authoritative.
- The navigator is **read-only**: it never edits ACLs, communities, or design
  objects. Visibility results reflect stored community/ACL data at request
  time.
- Two views show community visibility: this **navigator** (all communities,
  grouped by type, no search box) and the **Object visibility** tab inside a
  community's detail editor in **Developer → Communities** (single community
  with type and name filters). Both call the same visibility endpoint and are
  described below.

## Browse communities and visible objects

1. Open **Developer → Community Visibility**. Communities are sorted
   alphabetically, case-insensitively, by displayed title (label, otherwise
   name, otherwise numeric id, otherwise `—`). While loading the panel shows
   **Loading community visibility navigator...**; an empty list shows **No
   communities returned for the visibility navigator.**; a failed community
   list shows **Could not load communities for the visibility navigator.**
   (with the request detail when available).
2. Each community row shows a disclosure toggle, the displayed title, and
   the raw community name in monospace when present. Expand a community row
   to load its visible objects. Visibility is loaded lazily per community via
   `POST /services/communities/visibility` with the community GUID. The
   community body shows **Loading objects for this community...** while in
   flight, **Could not load objects for this community.** on failure, and
   **No visible design objects returned for this community.** when the
   community has no visible objects. A community without a GUID shows
   **Community GUID not available — cannot load visibility for this
   community.**
3. Expand a type group to see its objects. A group header shows the type label
   and object count. Groups use the curated order **Content type (NODEDEF)**,
   **Template (TEMPLATE)**, **Slot (SLOT)**, **Display format
   (DISPLAY_FORMAT)**, **Search (SEARCH_DEF)**, **View (VIEW_DEF)**, **Site
   (SITE)**, **Workflow (WORKFLOW)**, **Menu action (ACTION)**, **Item filter
   (ITEM_FILTER)**; other types sort after alphabetically, and a blank type is
   shown as **Unknown type**. Objects inside a group sort alphabetically
   (case-insensitive) by label, name, GUID string, or numeric id.
4. Each object row shows **Type**, **Name**, **Label**, and **GUID** (or the
   numeric id when no GUID is available; `—` for a missing cell). Row keys
   prefer the GUID string, then `id:<n>`, then `name:<name>`, then a
   positional fallback.

The tree exposes `tree` / `treeitem` roles with `aria-expanded` state for
communities and type groups. The root tree is labelled **Community visibility
navigator**; object rows and type groups expose `treeitem` semantics, and the
**Open** button carries an accessible label naming the object.

## Re-expanding and retrying

- Expanding another community or repeating an expand that already loaded uses
  the cached result for a ready community.
- Collapsing a community resets its expanded type groups; re-expanding a
  failed community retries its visibility request.
- A stale visibility response from a previous expand is ignored if the
  community was collapsed and re-expanded (decision tracked with a monotonic
  request id per community; only the latest request updates state).
- Because a ready community is cached until the panel remounts, reload the
  page after changing ACLs or community membership elsewhere to refetch
  visibility.

## Open hand-off to peer catalogs

A row shows an **Open** button when its type maps to a Developer catalog
section; otherwise the action column shows `—`. The button is rendered only
when the shell supplies the navigation callback, the type maps to a section,
and a usable object token exists. The hand-off switches the shell to the peer
section and auto-selects and opens the referenced object:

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

The object token prefers the object's name (trimmed), then its GUID string,
then its numeric id. Peer catalogs match the token exactly first, then
case-insensitively. The hand-off is consumed once: if the object was renamed
or deleted, the peer catalog shows a notice naming the token — **The linked
object {0} was not found in this catalog. It may have been renamed or
deleted.** — instead of opening anything, and revisiting the tab later shows
the plain catalog. Manually picking another section in the domain tree drops
a pending hand-off. The **Problems** panel's **Open source** action uses the
same one-shot hand-off.

The same targeting is available as a URL:
`/cm/app/developer/<section>?object=<token>` or
`spa.jsp?entry=developer&section=<slug>&object=<token>` (it survives login
returns). Blank or unsafe tokens are ignored.

## Community detail — Object visibility tab

**Developer → Communities** → open a community → **Object visibility** shows
the same visibility data for one community as a filtered table:

- **Object type** select — **All types** or one of the ten curated types
  above. Changing the type clears the name filter and re-requests visibility
  from the server with the selected type (sent as the `X-Object-Type` header);
  **All types** omits the header. The select is disabled until the community
  has a GUID and while visibility is loading.
- **Filter by name or label** search — client-side, case-insensitive substring
  over each object's name, label, or type. The search box is disabled while
  visibility is loading.
- Table columns: **Type**, **Name**, **Label**, **GUID** (numeric id fallback
  as in the navigator). A summary line reads **Showing {0} of {1} objects**
  when the view is filtered, or **{0} visible objects** when it is not.
- Loading shows **Loading visibility...**; a failure shows **Could not load
  community visibility.**; a community with no GUID shows **Community GUID
  not available - cannot load visibility.**
- Empty states distinguish the reason: **No visible objects returned for this
  community.** (no objects), **No visible objects of this type for this
  community. Try another type or All types.** (type filter), and **No objects
  match the current name filter. Clear the filter or broaden the query.**
  (name filter).

## REST surface

| Purpose | Request |
|---------|---------|
| List communities | `GET /services/communities/find?name=*` — `CommunityList` envelope; each community carries `id`, `name`, `label`, `description`, and `guid` |
| Visible objects for a community | `POST /services/communities/visibility` with a GUID list body — the navigator sends a bare array `[<communityGuid>]`; the `{"GuidList":[…]}` envelope is also accepted |
| Optional type filter | Header `X-Object-Type: <ObjectTypeEnum name>` (preferred, e.g. `NODEDEF`, `TEMPLATE`) or legacy `type` header; omit for all object types. `X-Object-Type` wins when both are present; an invalid header value is **400** |

Response: `CommunityVisibilityList` (bare array or
`CommunityVisibilityList` / `CommunityVisibility` envelope) whose first entry
carries `id`, `guid`, and `visibleObjects` (an `ObjectSummary` list with
`type`, `name`, `label`, `id`, `guid`). Failures return **500** with the
error message.

Integrator notes: [REST API](id:developer-rest).

## Limits and cautions

- The navigator has no search/filter box and no paging: expanding a community
  fetches the community's full visible-object list (optionally filtered by
  type), and the panel groups it client-side.
- The navigator's Open hand-off works only for the ten mapped object types;
  other types render rows without an Open button.
- Visibility is derived from stored community/ACL data; changing a community
  or ACL in another panel does not live-update an already-cached community —
  reload or re-open the navigator (or change the detail tab's type filter).
- Nothing in either visibility view writes to the CMS.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| **No communities returned for the visibility navigator.** | CMS has no communities, or the list response was empty | Verify communities exist in **Developer → Communities** |
| **Could not load communities for the visibility navigator.** | Community list request failed (network/500) | Check session and server log; reload the section |
| **Community GUID not available — cannot load visibility for this community.** | Community row has no GUID (or id to synthesize one) | Inspect the community record; re-open after the community data is repaired |
| **Could not load objects for this community.** | Visibility POST failed or returned an error | Collapse and re-expand to retry; reload the page if it persists |
| **Open** missing on an object row | Type has no peer catalog mapping, no token, or the shell did not supply the navigation callback | Use the mapped type's catalog directly |
| Peer catalog shows **The linked object {0} was not found in this catalog.** | Object was renamed/deleted after the hand-off, or token mismatched | Open the object manually from the catalog; the hand-off is consumed |
| Community detail visibility table is empty with a filter active | Server returned no rows for the selected type, or client name filter matched nothing | Switch to **All types** or clear the name filter; check the empty-state wording |
| Visibility POST returns **400** | Invalid `X-Object-Type` / legacy `type` header value | Send a valid `ObjectTypeEnum` name or omit the header |

## Verification checklist

1. Open **Developer → Community Visibility**; communities load sorted by title
   with no console errors.
2. Expand a community: objects load once, grouped in curated type order;
   collapse and re-expand a ready community without a second network request.
3. Expand a type group and click **Open** on a mapped object: the shell
   switches to the peer catalog and opens the object.
4. Deep-link `/cm/app/developer/templates?object=<missing-token>`: the peer
   catalog shows the missing-object notice instead of opening anything, and a
   later visit to the section shows the plain catalog.
5. Open **Developer → Communities → Object visibility** for a community:
   changing **Object type** re-queries the server, the name search filters
   client-side, and the summary/empty messages match the active filters.

## Related

- [Developer shell](id:developer-shell-ia)
- [Object ACL & default template](id:admin-object-acl)
- [Developer Communities](id:admin-developer-communities)
- [REST API](id:developer-rest)
