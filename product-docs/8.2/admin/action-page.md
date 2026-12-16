---
id: admin-action-page
title: Action Page
description: React Action Page for an item's actions, Active Assembly, Preview, workflow transitions, site/folder chooser, and no-access state
version: "8.2"
order: 43
tags: [admin, action page, active assembly, workflow, ui]
---

# Action Page

The **Action Page** is the React replacement for the legacy Action Panel
(`sys_ActionPage/Entries.html` and the `ui/actionpage/*.jsp` pages). It opens
from item links in email notifications, linkback links, and the classic
`/ui/actionpage/panel` bookmark.

Open it directly at:

```
/cm/app/spa.jsp?entry=actionpage&contentId=<id>
```

The address contract also accepts `folderId`, `siteId`, `choose=true`,
`noAccess=true`, `title`, and `returnUrl`. The SPA rewrites the query to
`/cm/app/actionpage` after boot; the `/ui/actionpage/panel` URL keeps working
because the dispatcher servlet still answers it and redirects here.

## What you see

| State | When | What the page shows |
|-------|------|---------------------|
| **Actions** | The item is accessible and the item's site/folder is known (or the item is in no folder) | Item title plus **Open in Editor**, **Active Assembly**, **Preview**, the Active Assembly template list, and the Workflow transition buttons |
| **Chooser** | The item lives in more than one site/folder and no context was supplied | One link per placement (site name and folder path). Choosing one reloads the page with `folderId` and `siteId` so the actions target that location |
| **No access** | Your roles do not match the item's community, or the dispatcher marked the request no-access | The item title and an announced No-Access message. No actions are offered |

## Item actions

- **Open in Editor** opens the React Content Editor for the item
  (`spa.jsp?entry=editor`).
- **Active Assembly** opens the chrome-less assembly window
  (`spa.jsp?entry=assembly&contentId=…&templateId=…`) with the default Active
  Assembly template. The default is the template whose publish mode is
  **Default**; otherwise the first **Always**, then **Page**, then **Snippet**
  template by name. If the item has no default template, the template list on
  the page offers each allowed template.
- **Preview** renders the item with the default Active Assembly template
  when one is known, otherwise the first allowed template, and opens the
  assembler preview in a separate window.
- **Workflow** lists the transitions allowed from the item's current state.
  Running one refreshes the page with the new state and transitions.

## Chooser

When an item is shared by several folders or sites, the page lists every
placement. The special site `*` means the item is outside every site; those
placements are labeled **No site**. The chooser is also reachable from the
actions view with **Choose item location** when the item has more than one
placement.

## No access

The No-Access state is accessible: the title stays visible, the message is
announced to assistive technology, and no action buttons are rendered.

## REST support

The page reads item state from:

```
GET /services/actionpage/item/{contentId}[?siteId=…&folderId=…]
```

The response (`ActionPageInfo`) carries `contentId`, `title`, `accessible`,
`defaultTemplateId` (when site and folder are supplied), and `placements`
(`ActionPagePlacement`: `siteName`, `siteId`, `folderPath`, `folderId`).
The community-access check, placement lookup, and default-template choice are
the same CMS services the legacy servlet used.

Allowed actions reuse the existing action-menu REST surface
(`/services/actions/find/types` and `/services/actions/find/templates/{id}`);
workflow transitions and editor/assembly navigation reuse the existing
itemmanagement and assembly REST endpoints.

## Legacy bookmarks

The `ui/actionpage/{panel,choose,noaccess}.jsp` files no longer ship in 8.2.
`/ui/actionpage/panel` remains mapped and redirects to this page, so old
notification and linkback URLs open the React Action Page instead of a 404.
