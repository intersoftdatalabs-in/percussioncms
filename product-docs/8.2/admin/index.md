---
id: admin
title: Administration
description: Operating and administering Percussion CMS 8.2
version: "8.2"
order: 40
tags: [admin]
---

# Administration

Operator and administrator topics for Percussion CMS 8.2 — Sites, security, publishing, and
day-two server operations.

## Product top navigation (SPA)

For roles that can see the full chrome, the application top navigation is:

1. **Home**
2. **Explorer** (immediately after Home)
3. **Navigation**, **Developer**, **Publish** (Admin or Designer)
4. **Admin** (administrators only — one item)

**Editor**, **Design**, and **Widget Builder** are not top-nav items. Open the React Content Editor from Explorer **Edit**, Preview, or **Home → Create** (`spa.jsp?entry=editor` / `/editor`). Bookmarks to leftover `?view=editor` or `editAsset.jsp` redirect to that same host. Open the template library from **Developer → Design** (or the existing `/design` deep link). Open Widget Builder from **Developer** when that feature is active.

**Dashboard** is not a top-nav item. Dashboard gadgets remain on Home
(`/home/gadgets`) and via homepage preference; they are not a separate
primary destination.

### Bookmarkable screen URLs

Every SPA screen has a bookmarkable address under `/cm/app/<entry>/<section>`
(for example `/cm/app/developer/keywords` or `/cm/app/home/library`). Opening
such a link — or reloading the page while on one — signs you in first when
your session expired and then opens that same screen; the address stays on
the pretty URL. The older `spa.jsp?entry=…&section=…` form keeps working and
rewrites to the matching pretty URL after the app boots, so existing bookmarks
to either form land on the same screen.

## Home → Create

On **Home**, the **Create** tab is the in-product wizard for a new page, blog
post, or shared asset. After you choose the type and destination folder (and
title/file name for pages and blog posts), the CMS creates the item
(`POST /services/itemmanagement/item/create` for assets; page/blog create
for those kinds) and opens the React Content Editor
(`spa.jsp?entry=editor`). If the browser blocks that popup after create,
use **Open** on the wizard to open the new asset. Home Create does **not**
open leftover `editAsset.jsp` or `?view=editor`.

**Create blog post:** the wizard lists the blogs configured on your sites.
If no blog is configured, it says so. If loading the blog list fails, the
wizard shows that error with a **Retry** action instead of the
no-blogs message, so a server or network failure is not mistaken for an
empty blog configuration.

**Create page:** choose a **Site**, then a **Template**. The Template list
loads that site's page templates. If the site catalog is empty, the wizard
falls back to templates allowed for the page content type. You cannot create
the page until a template is selected. Then pick the destination folder,
title, and file name.

The destination folder is the site's **repository folder**, not only the
site display name. Sample FastForward sites such as **Corporate_Investments**
and **Enterprise_Investments** live under `/Sites/CorporateInvestments` and
`/Sites/EnterpriseInvestments` (no underscore). An administrator can create
a page at that site root, including with site-listed page templates such as
**Page - Database Template**. After create, the React Content Editor opens
(`spa.jsp?entry=editor`) — leftover `?view=editor` is not used. If you are
not allowed to create in a folder, the wizard shows that error; a missing
or mismatched folder is not treated as a successful create.

FastForward sample sites (for example **Corporate_Investments**) may list
assembly templates such as **Page - Database Template** (`perc.pageDatabase`).
Create still saves the page under the site's repository folder
(`/Sites/CorporateInvestments`) and opens the React Content Editor
(`spa.jsp?entry=editor`). The finder SITENAME (`Corporate_Investments`) is
not a separate create ACL; the server maps it to the repository folder.

File, image, and HTML widgets save from that editor (binary PUT for
file/image; `PUT /services/itemmanagement/item/fields/{id}` for HTML). HTTP 400
on HTML is mapped onto the field; **View** stays read-only.

## Home → Search, list row actions, and create-wizard Recent/All

On **Home → Search**, the search form includes **Filters** in addition to the
free-text query: **Workflow**, **State**, **Content Type**, and **Folder**.
Blank filters are ignored. The filters are sent with the search request
(workflow/state/content type as structured fields; Folder as the search
folder scope), so results narrow on the server rather than filtering only
the first page in the browser. Clear a filter and search again to return to
broader results.

Content lists on Home — **My Recent**, **My Bookmarks**, **Search** results,
and **Library** non-folder items — offer **Preview**, **Copy**, and
**Delete** on each row next to **Open** and the bookmark star:

- **Preview** opens the assembled page preview (or the asset view) for that
  item, like Explorer Preview. Starting **Delete** shows an inline
  confirmation on the row; **Cancel** closes it without changing anything.
- **Copy** creates a new copy of the item in the same folder and refreshes
  the list, so the copy appears without reloading Home.
- **Delete** (after confirming) recycles the item and refreshes the list,
  so the deleted row disappears. Folder rows in Library do not show these
  actions; open the folder to work with its contents.

In the **Page** and **Asset** create wizards, the **Recent vs All** toggle
narrows the Template/Asset Type and Folder choices to the choices the
server tracks as recently used for you — recent page templates and site
folders for the chosen site, recent asset types and asset folders for
assets (**Recent**) — or shows every choice (**All**, the default). If no
recent choice matches, the wizard falls back to showing all choices so
create is never blocked by an empty recent list.

## Product Admin navigation (SPA)

The top navigation exposes a **single Admin** item for administrators (not
separate **Administration** and **Admin tools** entries). **Admin** opens the
working **Admin tools** shell (`/admin`) — not a Workflow-only hub. The shell
title is **Admin tools**, with tabs for:

| Tab | Purpose |
|-----|---------|
| Scheduled Tasks | Create and run scheduled CMS tasks |
| Execution Logs | Review task run history |
| Notification Settings | Task email notification templates |
| System Tools | Security audit log, doctor (diagnostics including consistency checks, cleanups, repository fixes), variant migration, auth & MFA readiness |
| Packages | Inspect, verify, reapply, convert to source, and uninstall CMS packages |
| Workflow | Workflow definitions and site/folder assignment |
| Roles | Role membership |
| Users | User accounts and default landing |
| Categories | Category tree administration |
| Configuration | Searchable read-only catalog of Server/JVM configuration with masked secrets ([Configuration Catalog](id:admin-configuration-catalog)) |

Legacy bookmarks and deep links under `/workflow` and `/workflow/:tab` redirect into the
matching Admin tab (for example `/admin/workflow`, `/admin/roles`). There is no separate
Workflow administration shell or sibling cross-link between Admin tools and Administration.

Bookmarks to the retired classic hosts (`adminWorkflow.jsp`, `percWorkflow.jsp`,
`percRoles.jsp`, `percUsers.jsp`, `percCategories.jsp`) return HTTP 301 to the SPA Admin
shell (`?view=admin`); the legacy JSP files no longer ship in the 8.2 distribution.

Bookmarks to the retired scheduler-console pages (`ui/admin/ScheduledTask*.jsp`,
`ui/admin/TaskLogs*.jsp`, `ui/admin/TaskNotification*.jsp`,
`ui/admin/RemoveConfirmation.jsp`, warning dialogs, the
`ui/admin/tools/ConsistencyChecker*.jsp` trio, and the final two MyFaces/JSF Admin
tools — `ui/admin/tools/RxFix*.jsp` and `ui/admin/tools/ConvertVariant*.jsp` — in
either the `.jsp` or the `.faces` spelling) also return HTTP 301 to the SPA Admin
shell (`?view=admin`). Use the
**Tasks**, **Logs**, **Notifications**, and **Tools** tabs there: scheduled-task CRUD,
execution-log list with purge, notification-template editing, the Doctor panel
(diagnostics including CMS-integrity consistency checks, cleanups, and
repository fixes), and variant migration all live in the shell. The retired JSP
files no longer ship in the 8.2 distribution. The per-log detail viewer
(`TaskDetailLog.jsp`) is retired too: expand any row in the **Logs** tab (the **+**
button) to see the Task Name, Start/End Time, Elapsed (HH:mm:ss), Status, Server,
and the full detail message — the same fields the old detail page showed. Still
shipped (no React equivalent yet): the command console (`console`, reachable from
the dashboard).

Bookmarks to the retired Active Assembly workflow dialog panes
(`ui/activeassembly/workflow/workflowactions.jsp`, `adhocsearch.jsp`,
`adhocresults.jsp`) return HTTP 301 to the SPA editor shell (`?view=editor`); the
legacy JSP files no longer ship in the 8.2 distribution. In-context workflow
transitions — including comment enforcement and ad-hoc assignees — live in the
editor workflow panel, which transitions through REST, never the retired panes.

Bookmarks to the retired legacy WebUI fragments also return HTTP 301 to the SPA
shell, and the legacy JSP files no longer ship in the 8.2 distribution:

- `ui/admin/AdminAuthentication.jsp` → SPA **Admin** (`?view=admin`). The old
  shared include imported a JSF bean that no longer exists, so it could not
  load; it had no remaining callers.
- `ui/content/*.jsp` Dojo dialogs (`ContentBrowserDialog.jsp`, `CreateItem.jsp`,
  `addressbarpanel.jsp`, `commandpanel.jsp`, `filteringtable.jsp`,
  `filterpanel.jsp`, `searchpanel.jsp`, `selecttemplate.jsp`,
  `sitefolderparam.jsp`, `sitesfolderpanel.jsp`, `snippetpicker.jsp`) → SPA
  **Explorer** (`?view=explorer`). These fragments loaded the removed Dojo
  library and could not run; browsing, search, and creation live in Explorer,
  and template/snippet picking lives in Assembly. `MetaDataTable.jsp` is not
  retired and still ships (template metadata still references it).
- `cm/app/popups/PercProcessMonitor.jsp` (and the `cm/pages/app` mirror) → SPA
  **Home** gadgets (`?view=home&section=gadgets`), where the process monitor
  widget now lives. The Home Gadgets section is the landing page whenever the
  bookmark carries no `section` parameter.
- `ui/activeassembly/UserStatus.jsp` and
  `ui/activeassembly/help/aboutaahelp.jsp` → SPA **Assembly**
  (`?view=assembly`).

The classic `cm/app` includes cluster (`header`, `mainnav`, `finder`,
`finder_js`, `content_toolbar`, the minuet common templates, and the server
editors) is likewise retired and no longer ships; the SPA shell owns that
chrome. The old `?view=popup` dispatcher link form is closed: it reflected the
raw `popuppage` parameter into a redirect location and is no longer honored.
Use the SPA routes above instead of stored popup bookmarks.

Each tab should show its list or empty state. If a tab cannot load its data, the rest of
the Admin shell (title and tab list) stays usable so you can switch tabs or reload —
you should not see a full-page **Unable to load Admin** / **Unable to load Administration**
panel for a single tab failure.

**System Tools** shows the Security Audit Log (default),
**Doctor**, Variant Migration, and Auth & MFA Readiness inside the same
Admin shell. Those tools must render
without replacing Admin with **Unable to load Admin**. If one tool fails, the
Admin tab list and the other tools remain available.
Legacy `?tool=consistency` deep links land on the **Doctor** panel: the old
standalone Consistency Checker tab was folded into Doctor in 8.2
(#8207) and has no stubbed surface anymore.

**Doctor** is the unified replacement for the retired Database Fix (RxFix)
panel and naming. It has two sections:

- **Diagnostics & Cleanups** — choose a read-only diagnostic (`diagnose`,
  `check-config`, `check-logs`) or a cleanup (`clean-heap-dumps`,
  `clean-install-backups`, `clean-logs`, `clean-temp`, `fix-permissions`).
  Read-only diagnostics run immediately; mutating cleanups run **Preview
  (dry run)** first, then **Confirm & Apply** to apply. Dry-run is the API
  default too (`"dryRun": false` is required to apply).
- **Consistency Check** — run the `check-consistency` diagnostic for real
  CMS-integrity findings (orphaned folders/items, broken or dangling
  relationships, orphaned data) backed by the same `PSRxFix` engine as the
  Repository Fixes below. Preview first (dry run); **Confirm & Apply** runs
  the bounded repairs for the reported findings and re-verifies with a fresh
  preview. A clean repository reports zero issues. The retired standalone
  Consistency Checker tab called the same engine through the legacy
  `POST /Rhythmyx/services/taskmanagement/tasks/consistency` endpoints, which
  remain available (Admin only) and return the same real findings.
- **Repository Fixes** — lists the `PSRxFix` database/repository repair
  modules (for example next-number, folder, relationship, ACL, and page
  catalog fixes). Select one or more fixes, choose **Preview** to run a dry
  run and review the reported rows, then choose **Confirm & Run** to apply
  them.

Both sections call the unified Admin Doctor REST endpoints
(`GET /Rhythmyx/services/doctor/commands`,
`POST /Rhythmyx/services/doctor/commands/{command}`,
`GET /Rhythmyx/services/doctor/fixes`,
`POST /Rhythmyx/services/doctor/fixes/preview`,
`POST /Rhythmyx/services/doctor/fixes/execute`). The standalone RxFix REST
surface from 8.2 preview builds is retired. All Doctor endpoints require the
Admin role and return HTTP 403 for non-administrators.

Operators can run the same capabilities from the `perc-doctor` CLI:
`perc-doctor rxfix-list` lists repair modules; `perc-doctor --dry-run rxfix --all`
or `perc-doctor --dry-run rxfix --fix "<name>"` previews; omit `--dry-run` to
apply. `perc-doctor --dry-run check-consistency` runs the CMS-integrity
diagnostics (the same curated `PSRxFix` subset as the Doctor panel);
omit `--dry-run` to apply the bounded repairs and re-verify.
`perc-doctor diagnose`, `clean-*`, `check-config`, `check-logs`, and
`fix-permissions` cover the diagnostic/cleanup commands.

**Variant Migration** lists the legacy XSL
variant sets, lets you accept or edit each target template name, and converts the
selected variants into shared templates; the result panel shows the new template
name and any per-variant problems. Doctor and Variant Migration require the Admin role and reject
non-administrators with HTTP 403.

### Exporting the Security Audit Log (CSV / JSON)

The Security Audit Log viewer offers **Export CSV** and **Export JSON** buttons
next to the filter bar. The export downloads the rows matching the currently
applied filters (date range, module, event type, outcome, actor) — paging is not
applied, so the file reflects the full filtered set up to the server cap
(default 5,000 rows, hard cap 10,000). CSV downloads as `system-audit-log.csv`
with a header row; JSON downloads as `system-audit-log.json` (an array of entry
objects). Export requires the same permission as viewing the log (Admin or the
`sys_securityAuditLogViewer` role property); without it the viewer shows a
permission error instead of downloading.

Non-administrators never see the Admin top-nav item or these configuration surfaces.

## Topics

- [Sites & content structure](id:admin-sites)
- [Content Explorer](id:admin-content-explorer)
- [Content Editor](id:admin-content-editor)
- [Active Assembly](id:admin-active-assembly)
- [Navigation & site structure](id:admin-architecture-navigation)
- [Design templates](id:admin-design-templates)
- [Template versioning](id:admin-template-versioning)
- [XSL and legacyAssembler support](id:admin-xsl-legacy-assembler)
- [Developer Templates](id:admin-developer-templates)
- [Users, roles & security](id:admin-users-roles) (includes Developer Object ACL for Sites and Display Formats)
- [Authentication, MFA, and Recovery Readiness](id:admin-authentication-mfa)
- [Developer Content Types](id:admin-developer-content-types)
- [Workflow Admin](id:admin-workflow-admin) — Admin shell Workflow/Roles/Users/Categories tabs and how they relate to Developer Workflows
- [Developer Workflows](id:admin-developer-workflows)
- [Developer Locales](id:admin-developer-locales)
- [Developer Relationship Types](id:admin-developer-relationship-types)
- [Developer Shared Fields](id:admin-developer-shared-fields)
- [Developer System Def](id:admin-developer-system-def)
- [Developer Slots](id:admin-developer-slots)
- [Developer Item Filters](id:admin-developer-item-filters)
- [Developer Keywords](id:admin-developer-keywords)
- [Developer Searches](id:admin-developer-searches)
- [Developer Communities](id:admin-developer-communities)
- [Developer Roles](id:admin-developer-roles)
- [Developer API Keys](id:admin-developer-api-keys)
- [Developer Views](id:admin-developer-views)
- [Developer Display Formats](id:admin-developer-display-formats)
- [Developer Action Menus](id:admin-developer-action-menus)
- [Developer CE Controls](id:admin-developer-ce-controls)
- [Developer Extensions](id:admin-developer-extensions)
- [Developer Server Configs](id:admin-developer-server-configs)
- [Developer File Explorer](id:admin-developer-file-explorer)
- [Developer Database Explorer](id:admin-developer-database-explorer)
- [Developer Problems](id:admin-developer-problems)
- [Developer Object Sorter](id:admin-developer-object-sorter)
- [Developer Pipelines](id:admin-developer-pipelines)
- [Developer Application Files](id:admin-developer-application-files)
- [Object ACL & default template](id:admin-object-acl)
- [Publishing](id:admin-publishing)
- [QA coverage matrices](id:admin-qa-coverage-matrices)
- [Faculty Directory membership and publish](id:admin-faculty-directory)
- [Scheduled Tasks & System Tools](id:admin-scheduled-tasks) — Scheduled Tasks, Execution Logs, Notification Settings, Doctor, Variant Migration, Security Audit Log, Auth & MFA Readiness, Server Console
- [Server operations](id:admin-server-ops)

## Day-two checklist

| Task | Frequency | Notes |
|------|-----------|--------|
| Review server logs | Daily | Jetty/base logs under the install tree |
| Backup DB + config | Per policy | Before upgrades and major package changes |
| User/role audit | Quarterly | Remove stale accounts; least privilege |
| Publish health | After deploy | Verify last successful pub jobs and delivery targets |
| Certificate expiry | Before TLS renewals | Edge proxy and any embedded keystores |

## Related

- [Getting Started](id:getting-started)
- [Reference](id:reference)
