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
objects.

This increment organizes five catalogs, each with its **own** saved order:

| Catalog | Read from |
|---------|-----------|
| **Content Types** (default) | `GET /services/contenttypes` |
| **Templates** | `GET /services/templates` |
| **Slots** | `GET /services/slots` |
| **Keywords** | `GET /services/keywords` |
| **Workflows** | `GET /services/workflowmanagement/workflows/metadata` |

This is **not** File Explorer, Database Explorer, or the Problems panel.

## Developer SPA

1. Sign in as **Admin**.
2. Open **Developer** and select the **Object Sorter** tab
   (`/cm/app/developer/object-sorter`).
3. Choose a **Catalog** (Content Types is selected first).
4. The table lists that catalog's objects (name and label).
5. Choose **Sort**:
   - **Label A to Z** (default)
   - **Label Z to A**
   - **Name A to Z**
   - **Name Z to A**
   - **Custom order** — **Move up** / **Move down** on a row
6. Repeat for any other catalog. The **Content Types** tab uses the saved
   Content Types order for its own catalog list.

Switching catalogs changes only the visible list; it never changes another
catalog's saved order.

## Per-catalog user-preference persistence

The sort mode and custom row order are saved as a **CMS user preference** for
the signed-in user, one key per catalog:

- `developer.objectSorter.contentTypes`
- `developer.objectSorter.templates`
- `developer.objectSorter.slots`
- `developer.objectSorter.keywords`
- `developer.objectSorter.workflows`

The value is a small JSON document (`version`, `mode`, `customOrder`). Because
the order lives on the CMS server, it survives closing the tab, signing in
again, and signing in from another browser on the same account. It is **not**
shared between users.

The panel shows **Saving…** / **Saved** while a change is written. If the save
fails, the panel reports **Could not save the sort preference** and keeps the
order you chose on screen so you can retry by changing the sort again.

The browser keeps a short-lived session copy only to paint the table instantly;
the stored user preference is authoritative.

## REST

The panel adds no new REST resource. It reads the existing Developer catalogs
listed above and persists each order through the existing user-preference
resource:

- `GET /services/preferences/{name}` — load one catalog's saved order
- `PUT /services/preferences` — save one catalog's order (JSON body wrapped in
  `UserPreference`, category `sys_preferences`, context `private`)

No preference allowlist blocks these names; the preference name is
`developer.objectSorter.<catalog>` and fits the persisted-property name limit.

Integrator notes: [REST API](id:developer-rest).
