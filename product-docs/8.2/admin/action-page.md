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

## Query contract

| Parameter | Required | Behavior |
|-----------|----------|----------|
| `contentId` | Yes | Positive integer item id. Missing, non-numeric, or non-positive values render the **missing item** state (see below) and no REST call is made. |
| `folderId`, `siteId` | No | Positive integer placement context. Supplied together they let the server resolve the item's default template for that placement. |
| `choose=true` | No | Forces the chooser state even when the item is accessible. Only the exact value `true` counts. |
| `noAccess=true` | No | Forces the no-access state (the legacy dispatcher uses this marker when it has already denied access). Only the exact value `true` counts. |
| `title` | No | Displayed title for the no-access state when the server response carries no title. |
| `returnUrl` | No | Parsed as part of the contract for dispatcher compatibility; the page itself navigates via its own links. |

After boot the SPA rewrites the `spa.jsp?entry=actionpage…` query to the client route `/cm/app/actionpage?…`, so a copied address keeps working after refresh or bookmarking.

## What you see

| State | When | What the page shows |
|-------|------|---------------------|
| **Actions** | The item is accessible and the item's site/folder is known (or the item is in no folder) | Item title plus **Open in Editor**, **Active Assembly**, **Preview**, the Active Assembly template list, and the Workflow transition buttons |
| **Chooser** | The item lives in more than one site/folder and no context was supplied | One link per placement (site name and folder path). Choosing one reloads the page with `folderId` and `siteId` so the actions target that location |
| **No access** | Your roles do not match the item's community, or the dispatcher marked the request no-access | The item title and an announced No-Access message. No actions are offered |
| **Missing item** | `contentId` is absent or not a positive integer | Page title plus an alert stating the item is missing. No REST call is made |
| **Loading** | The item info request is in flight | Page title only, until the response arrives |
| **Load failed** | The item info request errors | Alert message plus a **Retry** button that re-runs the request |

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

### Template resolution

Both **Active Assembly** and **Preview** need a template id, resolved in this
order:

1. The server's `defaultTemplateId` — present when the request supplied a
   site/folder placement; the default is the **Default** publish-mode template,
   otherwise the first **Always**, then **Page**, then **Snippet** template by
   name.
2. The first allowed template menu action returned for the item
   (`/services/actions/find/templates/{id}`).

The **Active Assembly** button stays disabled until a template resolves. When
the item has several allowed templates, the **Active Assembly** section lists
one button per template; each opens the assembly window in the same browser
tab. **Preview** resolves through the assembly preview-location service and
opens the rendered page in a named window (`percActionPagePreview_<contentId>`),
so repeated previews reuse one tab. If no template can be resolved, the click
shows an inline "no templates" error instead of navigating anywhere.

### Busy and error behavior

While a workflow transition or preview request runs, all action buttons are
disabled (`busy` state) so a second transition cannot be started. A successful
transition reloads the item info and the transition list in place — the page
does not navigate. A failed transition or preview keeps the page open and shows
the generic action-failed message as an inline alert; fix the cause and click
the action again.

## Errors and accessibility

- The page has a single `<h1>` title; the item title, the **Active Assembly**
  section, and the **Workflow** section are headings (`<h2>`), and the two
  sections carry `aria-label`s matching their headings.
- Load failures, the missing-item state, template errors, and failed
  transitions/previews render with `role="alert"`; the no-access message uses
  `role="status"` so assistive technology announces it without interrupting.
- The load-failed state offers a **Retry** button; stale responses from an
  earlier navigation never overwrite the current item.

## Chooser

When an item is shared by several folders or sites, the page lists every
placement. The special site `*` means the item is outside every site; those
placements are labeled **No site**. The chooser is also reachable from the
actions view with **Choose item location** when the item has more than one
placement. Each placement link is labeled `Site — folder path` and reloads the
page with that placement's `folderId` and `siteId`. If the server returns no
placements at all, the chooser falls back to a single link back to the plain
actions view for the item.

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
