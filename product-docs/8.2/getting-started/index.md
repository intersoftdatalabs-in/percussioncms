---
id: getting-started
title: Getting Started
description: Install and first steps for Percussion CMS 8.2
version: "8.2"
order: 10
tags: [getting-started]
---

# Getting Started

This section covers how to obtain, install, upgrade, and take first steps with Percussion CMS 8.2.

## Topics

- [Installation Overview](id:install-overview) — prerequisites, packages, first start
- [Upgrade Overview](id:upgrade-overview) — paths from prior releases into 8.2
- [Convert definition XML (dual-run)](id:admin-definition-xml-dual-run) — customer Widget/Page/Gadget XML → modern packages after upgrade

## Who should read this

| Role | Recommended path |
|------|------------------|
| New operator | Install binaries from GitHub Releases → verify login → configure first Site |
| Upgrading customer | Read upgrade notes → back up → run installer upgrade path. Convert leftover definition XML incrementally ([dual-run](id:admin-definition-xml-dual-run)) — unconverted Widget / Page ids now fail clearly instead of loading legacy XML (shim retired, #2852). |
| Developer | [Build from source](id:developer-build-source) after a quick install overview |

## After install

1. Confirm the server process starts and logs under the install `jetty/base/logs` (or platform service logs) are clean.
2. Sign in with the administrative account created at install time.
3. Confirm the SPA top navigation starts with **Home**, then **Explorer** (adjacent).
   There is no **Dashboard** top-nav item. Administrators see a single **Admin**
   item that opens **Admin tools** (`/admin`). **Editor**, **Design**, and
   **Widget Builder** are not top-nav items. See [Administration](id:admin).
   The template library is under **Developer → Design** — classic
   `?view=design` / `admin.jsp` / `editTemplate.jsp` bookmarks still redirect
   there (retired hosts 301, #8074). See
   [Design templates](id:admin-design-templates).
4. Get an item open in the React Content Editor:
   - **Open an item:** Create or open a **Site**, confirm Explorer navigation, and open the React Content Editor from Explorer **Edit** or **Home → Create** (page, blog, asset, or any other content type via the **Content Item** choice, which lists the server content-type catalog for the selected site folder). Those surfaces do not open leftover `?view=editor` or `editAsset.jsp` — those bookmarks redirect to `spa.jsp?entry=editor`. A published-page `perc_linkback_id` that no longer exists still opens that editor host with a missing-item message (not leftover Content Editor HTML). From the editor host, **New item** creates a type in a folder (`POST /services/itemmanagement/item/create`) and opens the new item. From the editor host, **Open folder** goes to the React Content Explorer for the folder that contains the open item (`/explorer?path=…`).
   - **Unsaved edits:** Unsaved text or file edits ask before **Open folder**, opening another item, switching **Edit** / **View**, **Close**, **Recycle**, **New item**, or **New copy**. **Cancel** stays on the form with those edits and does not recycle, create, or copy. **Confirm** leaves and does not save. After a successful **Save**, those actions do not ask. If the item has no folder, or the folder lookup is forbidden or not found, the editor stays put and explains why — it does not open a blank Explorer.
   - **Preview:** From the editor host, **Preview** opens the assembled last-saved revision of that page or asset (same Page Management render / asset view URL as Explorer **Preview**) without returning to Explorer. Unsaved edits are not included. Forbidden or unknown ids show an error instead of a successful preview.
   - **Workflow and transitions:** In **Edit** mode the host lists workflows associated with the item's content type (`GET /services/itemmanagement/workflow/allowedWorkflows/{id}`). **Save workflow** assigns a different associated workflow (`POST /services/itemmanagement/workflow/changeWorkflow/{id}/{workflowId}`), checks the item in first, and then shows that workflow's state and transitions. The current workflow, a blank choice, or an id the content type does not allow is an error — the host does not show **Workflow changed**. In **Edit** mode the host also lists the open item's allowed workflow transitions (`GET /services/itemmanagement/workflow/getTransitions/{id}`) with a transition comment box; triggers that require a comment are marked and stay blocked, with focus on the comment box, until the comment is non-blank. Submitting a trigger runs the transition with that comment (`GET /services/itemmanagement/workflow/transitionWithComments/{id}/{trigger}?comment=…`), then reloads the state and transitions without leaving the host; the run and its completion are announced to assistive technology and focus lands on the announced result. Assignee cancel, and HTTP 400, 403, or 409 from the transition, stay on the host as errors — none of them claims the transition completed. **View** mode shows no transitions and makes no transition calls.
   - **Preview template:** The editor **Preview template** list defaults to **Current template** (that same assembled preview). Picking another allowed template reloads the preview frame and does not change the saved template.
   - **Force check-in:** From the editor host in **Edit** mode, when the item is checked out to another user, the host shows that user and **Force Check-in** confirms, then clears the other checkout (`GET /services/itemmanagement/workflow/forceCheckIn/{id}`). Cancel does not. HTTP 403, 404, and 409 stay on the host as errors. **View** mode does not force check-in. The current user's own **Check In** is unchanged.
   - **Recycle:** From the editor host in **Edit** mode, **Recycle** confirms, asks again when edits are unsaved, then moves that one item to the recycle bin (`DELETE /rest/folders/item/{path}`) and leaves edit mode. Cancel does not recycle. **View** mode has no Recycle control. HTTP 403, 404, and 409 stay on the host as errors.
   - **Page template:** On a page, **Page template** lists templates from the content type (or the site when the type lists none). Save writes `templateid` with the other item fields (`PUT /services/itemmanagement/item/fields/{id}`) and applies it with the existing page API (`PUT /services/pagemanagement/page/changeTemplate/{pageId}/{templateId}`). Reopening the page shows the chosen template. **View** mode shows the current template and does not change it.
5. Open **Home → Gadgets** to see the dashboard tiles. Every tile has a gadget
   menu (⋮): **Edit Settings** opens that gadget's settings (title, site or
   path, workflow, and gadget-specific defaults such as days range) and
   **Remove gadget** deletes the tile. Clearing a settings field and saving
   restores that gadget's default for the field. An External Content (iframe)
   URL saved in settings loads in the tile immediately. Use **Add Gadget** on the dashboard
   toolbar to add tiles back. If adding, removing, or saving a gadget fails,
   the dashboard keeps the previous tile layout and shows an error banner
   with **Retry** and **Dismiss** — Retry re-runs the failed action. If a tile only offers delete with no settings
   entry, report it as a bug — every migrated gadget is expected to expose
   its settings. The **Welcome** tile's **Title** setting renames the tile
   heading (it falls back to the default greeting heading when unset).
   Its quick links point at live SPA routes — **Site Management** opens
   Publishing and **Web Management** opens the Content Editor (the retired
   `/cm/app/sitemanage` and `/cm/app/webmgt` hosts no longer exist).
6. Open **Developer → Design** to list assembly templates and edit source, JEXL bindings, assembler,
   and slots. New templates default to **HTML-first**; prefer HTML-first, Markdown, or Velocity
   over Legacy / XSL. See [Design templates](id:admin-design-templates). Existing XSL /
   `legacyAssembler` templates still run in 8.2 — see
   [XSL and legacyAssembler support](id:admin-xsl-legacy-assembler).
7. Review [Server operations](id:admin-server-ops) for ports, service control, and logs.

## Related

- [Administration](id:admin) — day-two operations
- [Developer](id:developer) — REST, extensions, Virtual Sites
