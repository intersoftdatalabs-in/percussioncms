---
id: admin-developer-object-sorter
title: Developer Object Sorter
description: Admin multi-catalog sort and custom order with per-catalog user-preference persistence (Content Types, Templates, Slots, Keywords, Workflows)
version: "8.2"
order: 54
tags: [admin, developer, object-sorter, preferences]
---

# Developer Object Sorter

**Object Sorter** (classic Workbench supporting panel) is an **Admin** aid for
**organizing a Developer design catalog**. Operators open it from
**Developer → Object Sorter**. It does not create, rename, or delete design
objects; it only sorts and orders the rows shown for a catalog.

This increment organizes five catalogs, each with its **own** saved order:

| Catalog | Read from |
|---------|-----------|
| **Content Types** (default) | `GET /services/contenttypes` |
| **Templates** | `GET /services/templates` |
| **Slots** | `GET /services/slots` |
| **Keywords** | `GET /services/keywords?includeChoices=false` |
| **Workflows** | `GET /services/workflowmanagement/workflows/metadata` |

This is **not** File Explorer, Database Explorer, or the Problems panel.

## Permissions

- Open the Developer module as **Admin** or **Designer** (route gate); each
  catalog read uses the existing Developer catalog REST endpoint and its own
  role rules.
- The saved order is a **private** CMS user preference for the signed-in user.
  It is not shared between users and does not require an Admin-only write.
- Deep link: `/cm/app/developer/object-sorter` (aliases `objectsorter`,
  `sorter`, `object-sort`).

## Developer SPA

1. Sign in and open **Developer → Object Sorter**.
2. Choose a **Catalog** (**Content Types** is selected first).
3. The table lists that catalog's objects with **Name** and **Label**. Each
   row has a stable id derived from the catalog entry (content-type selection
   key/name, template name/guid/id, slot name/guid, keyword value/label/guid,
   workflow name); rows with blank or duplicate ids are dropped.
4. Choose **Sort**:
   - **Label A to Z** (default)
   - **Label Z to A**
   - **Name A to Z**
   - **Name Z to A**
   - **Custom order** — the table adds an **Order** column with **Move up** /
     **Move down** buttons on each row (disabled at the first and last rows)
5. Choosing **Custom order** snapshots the current sorted row order into the
   saved custom order. Moving a row automatically switches the mode to
   **Custom order** and swaps that row with its neighbor. Rows not present in
   the saved custom order sort after the known ids, then by label
   (case-insensitive); a custom mode with an empty saved order falls back to
   label A to Z for display.
6. Repeat for any other catalog. Switching catalogs changes only the visible
   list; it never changes another catalog's saved order.
7. The **Content Types** catalog panel consumes the saved
   `contentTypes` order for its own catalog list. Other catalogs' panels are not
   re-ordered by this panel; their saved preferences are available for future
   consumers.

Sort comparison is case-insensitive; each mode falls back to the other field
when the primary field is blank (Name falls back to Label; Label falls back to
Name).

## Per-catalog user-preference persistence

The sort mode and custom row order are saved as a **CMS user preference** for
the signed-in user, one key per catalog:

- `developer.objectSorter.contentTypes`
- `developer.objectSorter.templates`
- `developer.objectSorter.slots`
- `developer.objectSorter.keywords`
- `developer.objectSorter.workflows`

The stored value is a small JSON document:

```json
{ "version": 1, "mode": "custom", "customOrder": ["id-1", "id-2"] }
```

`mode` is one of `label-asc` (default), `label-desc`, `name-asc`, `name-desc`,
or `custom`. `customOrder` is the ordered list of row ids (trimmed,
de-duplicated). Because the order lives on the CMS server, it survives closing
the tab, signing in again, and signing in from another browser on the same
account. It is **not** shared between users.

The panel shows **Saving…** / **Saved** while a change is written; rapid moves
are queued so saves settle in order. If the save fails, the panel reports
**Could not save the sort preference** and keeps the order you chose on screen
so you can retry by changing the sort again. If loading the stored preference
fails, the panel reports **Could not load the saved sort preference** and keeps
the cached/default order on screen.

A missing preference (404 or blank stored value) is not an error — it reads as
the default (Label A to Z, empty custom order). Malformed stored JSON also
falls back to the default. The browser keeps a short-lived `sessionStorage` copy
(`perc.developer.objectSorter.v2.<catalog>`) only to paint the table instantly;
the stored server preference is authoritative and replaces the cached value
when it loads (unless the user has already changed the order while loading).

## REST

The panel adds no new REST resource. It reads the existing Developer catalogs
listed above and persists each order through the existing user-preference
resource:

- `GET /services/preferences/{name}` — load one catalog's saved order (404 or
  blank value reads as unset/default)
- `PUT /services/preferences` — save one catalog's order; the body is
  Jackson root-wrapped as
  `{"UserPreference":{"name":"developer.objectSorter.<catalog>","value":"<json>","category":"sys_preferences","context":"private","userName":"<signed-in user>"}}`

No preference allowlist blocks these names; the preference name is
`developer.objectSorter.<catalog>` and fits the persisted-property name limit.

## Troubleshooting

| Symptom | Likely cause | What to do |
|---------|--------------|------------|
| **Could not load the saved sort preference.** | Preference read failed (network/500) | The cached/default order is shown; check connectivity and reload. |
| **Could not save the sort preference.** | Preference write failed (for example missing/expired session) | Sign in again and change the sort to retry; the chosen order stays on screen. |
| **Could not load the current object list.** | The catalog REST endpoint failed | Check the server log and retry; the catalog itself is unchanged. |
| **No design objects in the current catalog.** | Catalog is empty (or all rows lacked stable ids) | Create objects in that catalog or choose another catalog. |
| Order looks different in another browser before loading finishes | The session cache paints first, then the server preference replaces it | Wait for the load to settle; the server preference is authoritative. |
| Order is not shared with another user | Preferences are private per signed-in user by design | Sign in as the user who saved the order. |

## Related

- [Developer shell](id:developer-shell-ia)
- [Developer Content Types](id:admin-developer-content-types)
- [Developer Templates](id:admin-developer-templates)
- [Developer Slots](id:admin-developer-slots)
- [Developer Keywords](id:admin-developer-keywords)
- [Developer Workflows](id:admin-developer-workflows)
- [Developer Preferences](id:developer-preferences)
- [REST API](id:developer-rest)
