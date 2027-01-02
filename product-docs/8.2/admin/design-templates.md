---
id: admin-design-templates
title: Design templates
description: Create, edit, and delete modern assembly templates; choose HTML-first, Markdown, or Velocity assemblers (prefer over Legacy/XSL)
version: "8.2"
order: 44
tags: [admin, design, templates, ui, assembler]
---

# Design templates

**Design** is the SPA surface for the modern assembly **template library** and the
CM1 **page-template layout editor**. Designers and administrators list existing
templates, **create new templates**, **delete** templates using the public REST
catalog (`/services/templates`), and edit a CM1 page template's **region tree**,
**widget placement**, and **theme/CSS** from the **Page templates** tab. Create
and delete do **not** author Widget definition XML.

In Percussion CMS 8.2 the primary template-list entry is the SPA shell. The retired
classic hosts (`admin.jsp`, `editTemplate.jsp`) and `?view=design|editTemplate`
bookmarks 301-redirect into the SPA (#8074).

## Open Design (SPA)

1. Sign in as an **Admin** or **Designer**.
2. Open **Developer** in the product top navigation and choose **Design** (template
   library). Design is not a top-nav item. You can also open:
   - Query contract: `spa.jsp?entry=design&section=templates`
  (or `spa.jsp?entry=design&section=page-templates` for the CM1 page-template
  layout editor)
   - Path route: `/cm/app/design` or `/cm/app/design/templates`
     (`/cm/app/design/page-templates` opens the Page templates tab)
   - Legacy bookmarks: `/cm/app/?view=design`, `/cm/app/admin.jsp`, and
     `/cm/app/editTemplate.jsp` always redirect here. The retired hosts force
     `view=design` (a bookmark such as `admin.jsp?view=admin` still opens
     Design, not Admin). The classic CM1 Design list is not a product entry
     for these bookmarks.
3. The **Templates** tab lists assembly templates (label, name, id, description).
   The shell loads under the same product top nav as Explorer, Navigation, Developer, Publish, and Admin.

A stored **Design** default landing (from before this chrome change) still opens
the Design SPA after sign-in. New profile and role landing lists do not offer
Design as a destination — pick **Developer** surfaces via the remaining top-nav
apps, or clear the override.

## Template library

The **Templates** tab lists assembly templates from `GET /services/templates`.

| State | What you see |
|-------|----------------|
| List | A table of templates. Open a row to edit. |
| Empty | **No templates found.** Use **Create template**. |
| Error | An operator-facing message. The rest of the Design shell stays usable. |

## Baseline system templates (fresh 8.2)

A new CMS install (including QA H2 via `perc-devctl qa-up`) loads `perc.Baseline` with seven
system assembly templates. On **first assign** those templates keep the archive GUIDs:

| Template | GUID (`stringValue`) |
|----------|----------------------|
| `perc.page` | `0-4-602` |
| `perc.pageDatabase` | `0-4-604` |
| `perc.pageDispatcher` | `0-4-606` |
| `perc.pageXml` | `0-4-608` |
| `perc.sys.resource` | `0-4-610` |
| `perc.widget` | `0-4-612` |
| `perc.widgetDispatcher` | `0-4-614` |

Those Baseline templates ship in a **native** page package (`page.installMode=native`). Product
page packages do not dual-ship root `*.templateDef` files; see
[Product page packages](id:developer-page-packages).

**Existing databases are not remapped.** If an earlier install already assigned sequential type-4
UUIDs (for example `0-4-1001` for `perc.page`), that row keeps its id. Package reinstall matches by
template name. Do not rewrite GUIDs on customer or snapshot databases to force the table above.

The Design catalog and `GET /services/templates` show the live id. On a fresh 8.2 host, `perc.page`
is `0-4-602`.

## Create a template (no Widget XML)

1. On the Templates library, choose **Create template**.
2. Enter a **Name** that starts with a letter and uses only letters, digits, `.`, `_`, or `-`.
   Names cannot contain spaces and must be unique.
3. Optionally enter a **Label** and **Description**. If you leave the label empty, the
   server uses the name.
4. Choose an **Assembler**. New templates default to **HTML-first** (recommended, ★).
   Markdown and Velocity are also recommended modern assemblers. Prefer those over
   **Legacy / XSL**. See [Choose an assembler](#choose-an-assembler-html-first-markdown-velocity).
5. Choose **Create**.

The catalog list refreshes and shows the new row. Open the row to edit assembler, slots,
source, and JEXL bindings. If you omit **Assembler** on REST create
(`POST /services/templates`), the server also defaults to HTML-first
(`Java/global/percussion/assembly/htmlAssembler`).

Create persists through `POST /services/templates` with a `TemplateDetail` body. The server
stores a shared assembly template (package/manifest model). **No Widget Builder XML file is
written.**

If create fails (duplicate name, invalid name, or server error), the dialog stays open and
shows an operator-facing message. Correct the fields and try again.

## Blog template eligibility and blog base templates

A template can serve as a blog **list (index)** template only when it contains the **Blog
List** widget (`percBlogIndexPage`), and as a blog **post** template only when it contains the
**Blog Post** widget (`percBlogPost`). Home **Create Blog** enforces the same rule: a site
with no eligible template for either kind cannot create a blog section. Bare and demo sites
often ship page templates but no blog-eligible ones.

In the template library:

- The **Blog** column badges templates that contain the Blog List / Blog Post widget.
- The **Blog eligibility** filter narrows the list to Blog List eligible or Blog Post
  eligible templates.
- Provisioned site templates (such as the blog base templates below) are listed in the
  template library with their badges as well, so you can confirm at a glance which
  templates are blog-eligible. They are shown for visibility only — the modern template
  editor opens the assembly templates in the list.
- **Create Blog Base Templates** opens a guided provisioning flow: choose the site and a
  layout template for the blog index and the blog post, then confirm. The server clones each
  layout template onto the site and adds the required widget to the clone, so the new
  templates are blog-eligible immediately. If the site already has an eligible template for a
  kind, that template is reused instead of creating a duplicate.

After provisioning, open Home → **Blogs** → **New blog**: the blog list and blog post
template dropdowns offer the provisioned templates. The Blogs gadget's
"no eligible templates" warning also links directly to this provisioning flow
(`/cm/app/design/templates?blogBase=1`).

Provisioning requires an Admin or Designer role (same gate as Design). Template names default
to `BlogIndexBase` / `BlogPostBase` and are unique-ified on the site when they already exist.

## Choose an assembler (HTML-first, Markdown, Velocity)

Each assembly template stores an **assembler** (a render plugin). Percussion CMS 8.2
evaluates the template’s **JEXL bindings** in order, then the assembler turns the
template **source** into output (usually HTML).

On **Design**, the **Assembler** list on **Create template** and on the template
editor shows the catalog below. Recommended modern choices are marked with a star
(★). The editor option text also includes the short extension name
(`htmlAssembler`, `markdownAssembler`, `velocityAssembler`, …).

**Prefer HTML-first, Markdown, or Velocity for new templates.** Use **Legacy / XSL**
only when an existing stylesheet-based template still needs that path. Do not start
new Design work on Legacy / XSL.

### Recommended modern assemblers

| Assembler (picker) | Extension stored on the template | Use when | Source language |
|--------------------|----------------------------------|----------|-----------------|
| **HTML-first** ★ (default) | `Java/global/percussion/assembly/htmlAssembler` | Mostly static HTML with a few bound values; no Velocity macros | HTML plus <code>&#36;{dotted.path}</code> placeholders |
| **Markdown** ★ | `Java/global/percussion/assembly/markdownAssembler` | Prose or structured text that should become HTML | CommonMark Markdown; placeholders first, then Markdown → HTML |
| **Velocity** ★ | `Java/global/percussion/assembly/velocityAssembler` | Macros, loops, `#parse`, Active Assembly slot macros, existing Velocity snippets | Velocity 2.x plus JEXL-bound `$` variables |

HTML-first is the **create default** on Design and on `POST /services/templates` when
the body omits `assembler`.

### How to choose

1. You need macros, loops, `#parse`, or Active Assembly Velocity macros → **Velocity**.
2. The body is mostly fixed HTML with a handful of field or system values → **HTML-first**.
3. The body is long-form content (headings, lists, links) that should render as HTML → **Markdown**.
4. The template is an existing XSL / XML-application variant that still works → leave **Legacy / XSL**.
   Do not convert it on this page. See [XSL and legacyAssembler support](id:admin-xsl-legacy-assembler)
   for the 8.2 support statement and a short migration cookbook.

You can change the assembler later on the Design editor. Changing assembler does **not**
rewrite source automatically — update **Template source** so it matches the new language
(HTML placeholders, Markdown, or Velocity), then **Save**.

### HTML-first and Markdown placeholders

HTML-first and Markdown fill **only** dollar-brace dotted paths from JEXL binding
results (missing keys become empty).

| Rule | Detail |
|------|--------|
| Form | <code>&#36;{title}</code>, <code>&#36;{sys.mimetype}</code> |
| Not supported | Bare `$title` (too easy to confuse with HTML or scripts), Mustache `{{ }}`, Velocity directives (`#if`, `#foreach`, `#parse`) |
| Lookup | Binding variable `title` or `$title`; nested maps via `sys` / `$sys` then child keys |
| Missing | Empty string (the token does not stay in the output) |

Do **not** paste Velocity macros into an HTML-first or Markdown template. If you need
`#parse` or slot macros, switch the assembler to **Velocity** and author Velocity source.

Markdown runs **placeholders first**, then CommonMark → HTML. Write Markdown in the
source editor (headings, lists, links). HTML-first leaves the source as HTML after
placeholder substitution (no Markdown pass).

### JEXL bindings

Bindings stay **JEXL** for HTML-first, Markdown, and Velocity. On the Design editor,
add, edit, or remove rows (variable + expression), then **Save** (full replace).
Bindings run **before** the assembler renders source.

Typical modules you will see in expressions:

| Module | Role |
|--------|------|
| `$sys` | Assembly context (`template`, `mimetype`, `charset`, `site`, slot helpers, …) |
| `$rx` | JEXL tools (`asmhelper`, `codec`, `link`, `location`, `nav`, `string`, …) |
| `$perc` | CM1 page context (regions / widgets / theme helpers) — mainly with **Page (CM1)** |

### Change the assembler on an existing template

1. Open **Developer → Design** (template library) and open the template row.
2. Under **Assembler**, choose **HTML-first**, **Markdown**, or **Velocity** (★).
3. Adjust **Template source** for that language. For Velocity, you can insert built-in
   macros from **Developer → Templates** (**Insert snippet**). See
   [Developer Templates](id:admin-developer-templates).
4. Confirm **JEXL bindings** still match the names you reference in source.
5. Choose **Save**. Success and validation stay on the editor.

**Developer → Templates** shows the stored assembler extension name as read-only
metadata. Change the assembler on **Design**, then reopen Developer Templates if you
need export XML or snippet insert.

### Other entries in the Assembler list

These remain in the picker for existing templates and specialized output. They are
**not** the default for new snippet-style design.

| Assembler (picker) | Extension | Operator note |
|--------------------|-----------|----------------|
| **Page (CM1)** | `Java/global/percussion/assembly/pageAssembler` | CM1 page context and `$perc` (page/region composition). Keep on shipped page templates such as `perc.page`. It is page context plus a text render path — not a fourth authoring language. |
| **Legacy / XSL** | `Java/global/percussion/assembly/legacyAssembler` | Compatibility only. Existing XML applications and stylesheets continue to run. Do not choose this for new templates. Support statement and migration: [XSL and legacyAssembler support](id:admin-xsl-legacy-assembler). |
| **Binary** | `Java/global/percussion/assembly/binaryAssembler` | Binary / resource output. |
| **Dispatch** | `Java/global/percussion/assembly/dispatchAssembler` | Dispatch to another template. |
| **Database** | `Java/global/percussion/assembly/databaseAssembler` | Database result-set output. |

If a template already uses a custom extension that is not in this list, Design keeps
that value as **Current (custom)** so you can save without forcing a catalog assembler.

### What not to do

- Do not delete or disable **Legacy / XSL** on the server to “clean up” — existing
  sites may still assemble through it. See
  [XSL and legacyAssembler support](id:admin-xsl-legacy-assembler).
- Do not treat definition-XML shims or Workbench XML export as the way to pick a
  modern assembler. Create and edit assemblers on Design (or REST `assembler` on
  `POST` / `PUT /services/templates`).
- Do not mix Velocity directives into HTML-first or Markdown source.

## Delete a template

1. On the Templates library, choose **Delete** on the row you want to remove. You can
   also open the template and choose **Delete** on the editor.
2. Confirm in the dialog. Delete permanently removes the assembly template from the
   catalog. **No Widget definition XML is written.**
3. After a successful delete the library list refreshes. The deleted name is gone.

Delete uses `DELETE /services/templates/{idOrName}` (`idOrName` is the unique name or
numeric id). If delete fails (template in use, not found, or server error), the confirm
dialog stays open with an operator-facing message. Choose **Cancel** to leave the
template unchanged.

Design-session lock and content-type associations are on
[Developer Templates](id:admin-developer-templates) (`POST .../lock`, `PUT` with
`associatedContentTypes`, `POST .../unlock`). The Design SPA library does not edit those
fields.

## Export template design XML (AS-08)

The Design SPA does **not** include an export wizard. **Developer → Templates**
does: open a template and choose **Export XML**. Administrators can also download
Workbench-equivalent design XML with:

`GET /services/templates/{idOrName}/export`

The response is `application/xml` with `Content-Disposition` named from the template
(for example `perc.page.xml`). Unknown names return **404**. Non-Admin sessions return
**403**. Export is read-only and does **not** steal a design lock.

See [Developer Templates](id:admin-developer-templates) and
[REST API](id:developer-rest) (Templates / AS-08 export).

## Import design XML (create only)

Administrators can import **one** Workbench-equivalent assembly-template design XML
document from **Developer → Templates** (**Import XML** on the catalog) or through
public REST (AS-08):

`POST /services/templates/import` with `Content-Type: application/xml`.

The document is the same `<assembly-template>` XML Workbench exports (and that
`GET /services/templates/{idOrName}/export` returns). The imported **name** must be unique
— a collision is **409** (the existing template is not replaced, and no design lock is
stolen). Non-Admin callers receive **403**. Invalid XML is **400**.

There is no Design SPA import wizard. See
[Developer Templates](id:admin-developer-templates) and [REST API](id:developer-rest).

## Edit assembler, slots, source, and bindings

Open a template row from the library. The editor (same Design tab) lets you:

- Change the **assembler** (prefer HTML-first, Markdown, or Velocity — see
  [Choose an assembler](#choose-an-assembler-html-first-markdown-velocity))
- Edit **slot** layout and styles (orientation, columns, classes)
- Edit Velocity / HTML / Markdown **source** to match the assembler
- Add, edit, or remove **JEXL bindings** (saved as a full replace)

Choose **Save**. The editor acquires a self-only design-session lock for the PUT, then
releases it (unlocked or stolen lock is **409**). Success and validation errors stay on
the editor. Use **Templates** to return to the library. **Delete** on the editor asks
for confirmation, then returns you to the refreshed library.

The header also shows the template's **Output format** (Page, Global,
Snippet, Binary, or Database), and the editor routes by template class:

- **Snippet** and **Velocity** templates edit template source, JEXL
  bindings, assembler, and slots in this source editor.
- **Binary** templates show a note in place of the source box: binary
  output is assembled from the `$sys.binary` and `$sys.mimetype` bindings,
  so there is no text source to edit, and saving bindings never overwrites
  the stored binary template source.
- **Page** and **Global** templates belong to the layout-template family —
  the visual layout editor is in **Page templates** below — while this
  source editor still opens them for assembler, bindings, and slots.

### Slot-mapping validation errors

Before the PUT, the editor validates each mapped slot row and reports problems
**inline on the offending slot card** (the card is marked invalid and linked to the
message) plus a summary banner:

- **Columns** and **Max items** must be empty or non-negative whole numbers
  (for example `2`, not `two` or `-1`).
- **Orientation** must be empty (default), `horizontal`, or `vertical`.
- Every row must resolve to a known slot — a renamed or deleted slot fails the
  load with its own inline error and is skipped at save time.

Server-side mapping failures (for example `slots[0] not found: main` when a slot
was removed after the editor loaded, or a slot PUT rejected while saving layout /
styles) are mapped back onto the same row inline; unrelated failures stay on the
editor banner. Fix the highlighted rows and save again — valid rows are not
re-sent.

For the built-in **Velocity snippet library** (AS-09 insert into source), use
**Developer → Templates** — see [Developer Templates](id:admin-developer-templates).

The retired `editTemplate.jsp` host 301-redirects to this SPA shell (#8074);
visual layout editing continues in the SPA template editor. Bookmarks to the
**list** still land on the SPA, and template-editor bookmarks keep their
selection: the legacy `memento` (or a direct `templateId` parameter) is
translated to `spa.jsp?entry=design&templateId=`, so the SPA opens the same
template instead of an unselected library.

### Stale-assembly warning banner

Changing a template's assembler, source, bindings, or slot layout/styles makes the
previously published output **stale**: pages assembled earlier still show the old
output until items are republished. The SPA tracks templates changed in the current
browser session and warns in two places:

- **Template editor** — while assembly-affecting edits are unsaved, a banner warns
  that published pages still use the previously assembled output. After **Save**, the
  banner stays until items are republished (dismiss it once the republish is done).
- **Publish Now** (Publish → Sites → site workspace) — at publish time a banner lists
  every template changed in this session: `unsaved changes` (publishing now assembles
  from the last saved template — save the template first) or `changed in this session`
  (republish items to refresh their assembled output). Dismiss a row once its items
  are republished.

The tracking is session-local to the browser (no server round-trip): it does not know
which items use which template, so dismissing is the operator's acknowledgment, not
an automatic republish check. Navigating between Design and Publish keeps the list;
clearing browser storage or signing out drops it.

### Legacy-backed deprecation banner

Templates still on **Legacy / XSL** (`legacyAssembler`) show a deprecation banner at
the top of the Design editor, above the stale-assembly warning when both apply:

- When the operator migration-status endpoint is reachable (Admin session,
  `GET /services/migration/legacy-definition-xml/status` with a completed
  detection), the banner also shows **live server counts** — legacy and
  malformed definition-XML file totals, or a clean statement when nothing was
  found. When the endpoint is unreachable (non-Admin session, `403`/`503`,
  or no detection yet), the banner keeps the heuristic body below with no
  counts line. The endpoint is report-only.
- When a forced rescan failed and the status falls back to the last-known
  detection (`stale: true`), the counts line stays visible (fail-open) with
  a **last-known detection** note pointing back to the runbook retry
  (`?rescan=true`) instead of a fresh check.
- The banner names the two runbook pages that plan conversion:
  [Legacy definition XML upgrade path](id:admin-legacy-definition-xml-upgrade-path)
  (detect → dry-run → Step 3A opt-in apply) and
  [XSL and legacyAssembler support](id:admin-xsl-legacy-assembler) (support statement
  plus the short migration cookbook).
- The banner's migration entry is the **Assembler** picker on the same editor:
  **Review assembler options** moves focus to it. Choose **HTML-first**, **Markdown**,
  or **Velocity**, update **Template source** to match the new language, then **Save**.
  Switching assembler does not rewrite source automatically.
- The banner is a pointer only for server-side definition-XML work: the Step 3A apply
  migration runs from `modules/perc-packages` on install roots (backup-gated CLI), not
  from Design, so Design offers no apply button for this object kind.

Modern assemblers (HTML-first, Markdown, Velocity) and purpose assemblers (Page, Binary,
Dispatch, Database) never show this banner, nor do templates on custom extensions the
catalog cannot classify.

## CM1 page template layout, regions, widgets, and theme/CSS

The **Page templates** tab edits CM1 page templates (the layout templates pages
use, not the assembly template source editor on the **Templates** tab). Open
**Developer → Design** and choose **Page templates** (or visit
`/cm/app/design/page-templates`). Every CM1 page template on the CMS is listed
with its label, name, ID, description, and read-only state.

Choose **Edit layout** to open the editor:

- **Theme and CSS** — pick the template **Theme** from the installed theme
  catalog and edit the **CSS override** rules applied to the template.
- **Theme management** — beside the **Theme** picker, **Manage themes** opens
  the theme management panel without leaving the layout editor or displacing
  the region CSS editor. The panel lists the installed themes with the
  template's current theme marked **Current**, and **View CSS** loads any
  theme's CSS read-only. **Create theme** adds a theme by name from the
  **Default theme** or from an existing theme; names are validated
  client-side against the same rules the server enforces (non-blank, no `/`
  or `\`, no `.` / `..` segments, no control characters) and duplicates are
  rejected before any request is sent (names are compared
  case-insensitively, and the server also refuses to create over an existing
  theme name instead of merging into its folder). **Delete** asks for confirmation in an
  in-app dialog (never a native browser confirm) and removes the theme
  folder, also discarding that theme's cached region CSS edit session so a
  theme later created under the same name starts from its own persisted
  rules. The panel also lists the custom rich-text styles returned by the
  theme service (label and CSS class) read-only. Theme changes apply to the
  installation, so the panel stays available on read-only templates while
  layout saves or unsaved region CSS edits are in flight. The **Theme**
  picker reflects created and deleted themes immediately, and deleting the
  template's selected theme clears the selection (and removes the deleted
  theme name from the editor's undo history, so undo cannot restore a reference
  to a deleted theme). Leaving the editor is blocked while a theme create or
  delete is in flight, and layout save waits for the mutation to finish. The
  panel uses
  `GET /services/pagemanagement/theme/summary/all`, `GET .../theme/css/{name}`,
  `GET .../theme/create/{newTheme}` (from the default theme) and
  `GET .../theme/create/{newTheme}/{existingTheme}` (from an existing theme —
  the server's legacy GET contract), `DELETE .../theme/delete/{theme}`, and
  `GET .../theme/customstyles`.
- **Region CSS (theme)** — select a region in the region tree or on the canvas
  and choose **Edit region CSS** to inspect and edit that region's theme CSS
  rule (`#outer.perc-region #region.perc-region`) without leaving the layout
  editor. The panel lists the region's CSS property/value rows (**Add
  property** / **Remove**), validates property names and values (property
  names must be CSS identifiers or `--custom-properties`; values cannot be
  blank, contain braces, a closing style tag, or script-bearing constructs),
  and applies the rule to the live preview as you type. **Save region CSS**
  stages the rule in the session's edit cache; **Reset region CSS** removes the
  region's rule from the cache (clearing the rows); **Merge to theme** folds
  the cached rules and any resets into the theme's `perc/perc_region.css`;
  **Clear cache** discards the session cache and reloads the region's rule from
  the theme's persisted CSS; **Refresh** reloads the current cache value.
  **Merge to theme** requires the template layout to be saved first (the server
  merges cached rules against the persisted template's region tree), and a
  declaration the preview sanitizer rejects (for example `behavior:` /
  `-moz-binding:` or a `javascript:` value) is refused on save as well.
  Saving the template layout refreshes an open region CSS panel (for example
  after a region rename migrates its rule) without overwriting an unsaved
  draft; switching themes and back keeps each theme's staged session cache.
  Region CSS editing is supported for the template's outermost (first
  top-level) region and its child regions; selecting a region under another
  top-level region disables **Edit region CSS** with an explanatory note. In
  the live preview the region rule is applied before the template CSS
  override, matching production cascade order.
  Unsaved region CSS changes show an **Unsaved region CSS changes** warning and
  are guarded before switching region, closing the panel, refreshing, clearing
  the cache, resetting, or leaving the editor, and **Merge to theme** refuses
  while edits are unsaved. Each action surfaces the server's error message if
  it fails. A region CSS rule is only previewed after the same sanitizer used
  by the CSS override accepts it (script-bearing rules are blocked with an
  explanatory message and are not applied). The panel uses
  `GET`/`POST`/`DELETE /services/pagemanagement/theme/regioncss/...`
  (`getRegionCSS`, `saveRegionCSS`, `deleteRegionCSS`, `mergeRegionCSS`,
  `prepareForEditRegionCSS`, `clearCacheRegionCSS`).
- **Style and theme preview** — directly below the CSS override, a live
  preview sketches the template at the selected **Desktop** (1280px),
  **Tablet** (768px), **Mobile** (375px), or **Custom** width (whole number
  of pixels, 320–3840). The preview renders in an isolated frame sized to
  exactly that width, so `@media` rules in the theme or CSS override
  evaluate against the selected width, and global rules (for example
  `button { display: none; }`) apply only inside the preview — they
  cannot hide editor controls. When the **Theme preview** toggle is on,
  the selected theme's stylesheet from the theme catalog is fetched from
  the installed `web_resources/themes` tree (served to the logged-in CMS
  session) and applied in the preview, and the CSS override is applied
  after it, so it wins at equal specificity. Regions appear in tree order with their CSS
  classes, and the CSS override is applied as you type, so theme, style,
  and region-class edits can be checked before saving. Turn **Theme
  preview** off to see the same layout without the theme stylesheet.
  When a preset is wider than the panel, the preview area scrolls
  horizontally rather than shrinking the frame — the width shown is
  always the width the preview rules evaluate against. CSS containing
  script-bearing constructs (for example a closing `</style>` tag or
  `javascript:`) is blocked in the preview with an explanatory message
  and is not applied. The preview is an editing aid only — saving the
  layout (or, in **HTML metadata**, the metadata) is what persists the
  values. The **HTML metadata** panel shows the same preview: it uses
  the template's actual theme, theme stylesheet, and layout regions
  (including their widgets), plus any `<style>` blocks in the template's
  additional head content. If the layout or theme catalog cannot be
  loaded, the metadata preview degrades to a sketch of the protected
  region with no theme stylesheet; the metadata fields themselves stay
  editable.
- **Widget palette** — search the widget catalog (by label, name, id, or
  description) and drag a widget onto a canvas region, or select a widget and
  use **Add to selected region** (keyboard-friendly: the currently selected
  canvas/tree region is the target). The selected region is shown next to the
  button.
- **Visual layout canvas** — nested region boxes mirror the region tree and
  show each region's widgets. Drag a region onto a region's before/after drop
  zone to reorder or move it as a sibling, or onto the inside zone to nest it;
  drag a widget between regions to move it; use **Split side by side** /
  **Split stacked** to add a sibling split region (the **New region** handle
  can also be dragged onto a region to split or nest it). Removing a region
  also removes its widgets; the last remaining region cannot be removed. Each
  region box also has a **resize handle** on its right edge (see **Region
  column spans** below): drag it, or focus it and use the arrow keys,
  `Home`, and `End`, to change the region's width. The top-level box narrows
  or widens with the span (nested boxes keep their layout width, since theme
  span widths are absolute) and every box shows its current value (for
  example `8/12`) next to the region id.
- **Widget properties drawer** — click a widget on the canvas to open a
  contextual drawer with its definition, name, description, widget id, type,
  region and position, the list of editable property bindings, and the
  **Properties** / **CSS properties** rows. Validation messages for that widget
  appear live in the drawer as you edit. Close the drawer with **Close**.
- **Regions** — inspect the region tree (regions are shown nested by depth),
  edit each region's **CSS class**, and use the region actions: **Move region
  up** / **Move region down** (reorder siblings), **Nest region** (into the
  previous sibling), **Outdent region**, **Split region**, **Add child
  region**, or **Remove region**. The same operations have keyboard
  equivalents on a focused region tree item: `Alt+ArrowUp` / `Alt+ArrowDown`
  reorder, `Alt+ArrowRight` nests, `Alt+ArrowLeft` outdents, `S` splits, and
  `Delete` removes. The template rendering markup is regenerated from the
  edited region tree on save.
- **Region ids (rename)** — each region's id (shown at the top of its region
  card) can be renamed inline: type the new id in the **Region id** field and
  choose **Rename region** (or press `Enter`). The rename is atomic — the
  region's widgets, nested regions, CSS class, and your current selection all
  follow to the new id, and the saved template's markup (the region's `id`
  attribute and its `#region(...)` placeholder) uses the new id too, so
  nothing keeps pointing at the old name. Ids must start with a letter and
  use only letters, digits, `.`, `_`, or `-`, and must not duplicate another
  region's id; invalid or duplicate ids are rejected with an inline error
  and the layout is left unchanged. A rename is a normal undoable edit: use
  **Undo** / **Redo** to restore the previous id (and every reference to it)
  or re-apply the new one, then **Save** as usual. Pages store their own
  page-placed widgets against the region id at assembly time, and the server
  follows a rename on save: when a template save renames a region, every page
  using that template whose own branches reference the old id is migrated in
  the same save — the branch region ids, their start-tag `id` attributes and
  `#region(...)` placeholders, and the page's region-widget assignments are
  rewritten to the new id, preserving nesting, widgets, and CSS classes, so
  page-placed widgets stay in the renamed region after the page is
  republished. Pages that do not reference the renamed region are left
  untouched, and re-saving the template is a no-op for already-migrated
  pages. The save is refused (nothing is written) when migration cannot be
  done safely — for example when an affected page is currently checked out
  to someone else, when a page already has its own region with the new id, or
  when the rename cannot be told apart from removing one region and adding
  another. The error names the affected pages and regions; check those pages
  in, remove the page region that collides, or rename the region back, then
  save again. Region-specific styling stored by region id in the theme's
  region CSS (`#outer.perc-region #region.perc-region` rules in
  `perc/perc_region.css`) follows the rename in the same save: rules for
  the renamed region — and every descendant rule keyed by a renamed outer
  region — are rewritten to the new ids with their properties intact, so
  the styling keeps applying after save and republish. Unrelated rules stay
  untouched, and a save that does not rename a region leaves the CSS file
  unchanged; undo and discard in the editor never touch the CSS file because
  the rewrite happens only on Save. The save is refused before anything is
  written if the renamed rules would collide with an existing rule for the
  new id or if a removed region's styling cannot be paired confidently with
  its new id. Dotted region ids are escaped in CSS selectors so the styling
  still targets the region. The migration is scoped to this template's outer
  region, so rules belonging to another outer region in a shared theme's
  `perc/perc_region.css` are left untouched. If another template using the
  same theme shares this outer region namespace and still references the old
  region ids (for example a clone of the template) or already owns a
  destination region id, the save is refused instead of moving rules that
  template still needs or leaking migrated styling onto it; update those
  templates or use a separate theme, then save again. Coordinate template
  renames with a review of pages using the template.
- **Region column spans** — every region has a width span of 1 to 12 columns,
  stored in the template markup as an `hspan_1` … `hspan_12` class on the
  region (for example, sidebar regions commonly use `hspan_2` next to a
  `hspan_8` content region). Set a region's span in any of three equivalent
  ways: drag the resize handle on its canvas box (or focus the handle and
  use the arrow keys — one column at a time — `Home` for 1 column, and `End`
  for 12); use the region's **Column span** select in the region tree; or
  press `Alt+[` / `Alt+]` on a focused region tree item to shrink or grow it
  by one column. Resizing also removes any legacy inline `width:` on the
  region, which would otherwise override the span class when the page
  renders — including when you resize to the span the region already
  reports, so re-choosing the current span still cleans up a legacy inline
  width. **Full width (no span)** in the select means the region carries
  no `hspan_N` class at all; the editor writes an inline `width:100%`
  instead of a legacy inline width so the region stays full width even
  inside a horizontal split, where regions float and an auto-width region
  would otherwise shrink to fit its contents. Choosing a number writes
  the class and removes that inline width. Spans always clamp to the
  1–12 range, resizing touches only the span class and the inline width
  described above (the region's other classes, styles, and attributes are
  preserved), and a resize is a normal undoable edit that is saved with
  the template.
- **Widgets** — each region lists its widgets in order. Choose a widget
  definition from the widget catalog and choose **Add widget** to append one;
  use **Move up** / **Move down** to reorder within the region, choose a
  **Destination region** and **Move to region** to move the widget to another
  region without dragging (the widget keeps its name, id, and configuration;
  the move is announced and focus moves to the destination region), or
  **Remove widget** to delete.
  **Duplicate widget** inserts a copy immediately after the widget.
  Focus is preserved across these widget operations: after duplicating,
  focus moves to the new widget; after **Move up** / **Move down**, focus
  stays on the moved widget; and after **Remove widget**, focus moves to
  the adjacent remaining widget in the region — or to the region itself
  when the removal leaves the region empty — so keyboard users are never
  stranded when a widget card is removed or reordered.
  **Copy widget** snapshots the widget (definition, name, description,
  properties, and CSS properties) onto the editor's internal clipboard, and
  **Paste widget** — on a widget card, next to a region's **Add widget**, or
  on the selected widget's canvas toolbar — appends a copy to the target
  region. Every duplicated or pasted widget receives a fresh widget id and,
  when names collide, a uniquified name (`Hero`, `Hero 2`, …), because the
  server rejects duplicate widget names anywhere in the template; pasting
  into a region that no longer exists falls back to the region the widget
  was copied from. The same actions have keyboard equivalents when focus is
  on the canvas or in the region tree: `Ctrl+D` (macOS: `Cmd+D`) duplicates
  the selected widget, `Ctrl+C` copies it, and `Ctrl+V` pastes it into the
  selected widget's region (or the selected region). These shortcuts never
  apply while typing in a text field, select, or editable area, and they do
  nothing (leaving the browser's own copy/bookmark behavior alone) when no
  widget is selected or nothing has been copied. Duplicate and paste are
  normal undoable edits.
  For each widget you can edit its definition, name, description, and
  **Properties** / **CSS properties** rows (the property value is a JSON value,
  for example `"Welcome"`, `3`, or `true`).
- **Visual preview** — the editor shows a live visual preview of the region
  layout beside the structured region list. Selecting or hovering a region or
  widget in either view highlights it in both views at once, so you can move
  between the picture of the layout and its editable controls without losing
  your place.
- **Undo / Redo** — layout edits can be undone and redone with the **Undo** and
  **Redo** buttons next to **Save**, or with `Ctrl+Z` / `Ctrl+Shift+Z` (macOS:
  `Cmd+Z` / `Cmd+Shift+Z`) when focus is outside a text field. Undo restores
  the previous layout state exactly; a new edit clears the redo history, and
  a successful save starts a fresh history from the saved layout.
- **Unsaved-changes guard** — while the layout differs from the last saved
  version, the editor shows **Unsaved changes**. Choosing **Page templates**
  (back) opens the in-app **Confirm** dialog instead of a native browser
  prompt: **Cancel** or `Escape` keeps the editor, its unsaved edits, and the
  warning in place (focus starts on **Cancel**), while confirming discards
  the edits and returns to the list. Closing or reloading the browser tab
  likewise warns before the unsaved edits are lost. Saving (or undoing back
  to the saved state) clears the warning.
- Choose **Save** to persist the template. Saving strips nothing from the
  template: all fields not shown in the editor (source, metadata, bindings)
  round-trip unchanged.

Read-only system/base templates show a **Read-only** notice and the editor
fields are disabled. If a template cannot be saved, the editor shows the
server message and keeps your unsaved edits so you can correct them.

The editor validates before saving and marks problems inline on the offending
region or widget card (plus a summary message):

- Region IDs must start with a letter and use only letters, digits, `.`, `_`,
  or `-`, and must be unique. The root region may hold at most one outer region
  and at least one region is required.
- Widget definitions must resolve in the widget catalog when the catalog is
  available.
- Widget names must be unique across the template when non-blank (the server
  rejects duplicate widget names; every widget sharing a duplicate name is
  flagged).
- Every widget/CSS property needs a non-empty name and a valid JSON value.

The editor uses the existing internal CM1 template REST contract:
`GET /services/pagemanagement/template/summary/all` (list),
`GET /services/pagemanagement/template/{id}` (XML layout load),
`POST /services/pagemanagement/template/` (XML layout save),
`GET /services/pagemanagement/theme/summary/all` (theme catalog), and
`GET /services/pagemanagement/widget` (widget catalog). The template edit
endpoint is Admin/Designer gated like the rest of Design.

## CM1 page template lifecycle (create/clone, delete, sites, HTML metadata, XML import)

The **Page templates** tab also manages the full template lifecycle. All
actions run against the existing CM1 template services (plus the site-filed
save used by XML import).

### Search and filter the page template library

Above the list, **Search page templates** narrows the rows by template
**name, ID, or label** (case-insensitive substring match). The **Template
type** filter narrows the list further:

| Filter | Rows shown |
|--------|------------|
| **All templates** (default) | Every page template |
| **Custom** | Writable user templates only |
| **Read-only base** | Read-only system/base templates only (for example `perc.base.Box`) |

Search and type filter combine (both must match). When templates exist but
none match the current search/filter, the list area shows **No page
templates match your search and filter.** instead of an empty table —
clear the search text or choose a broader type filter to bring the rows
back. This is distinct from the **No page templates found.** state shown
when the CMS has no page templates at all. Filtering is instant and
client-side; create, clone, import, and delete still operate on the full
library as before.

### Jump from the layout editor to metadata and site assignment

The layout editor header (next to **Page templates** back) offers two
direct actions for the template being edited, so you do not have to return
to the list and re-locate the row:

- **HTML metadata** opens the template's metadata panel (description,
  head/body code, protected region, doc type — see
  [Edit HTML metadata](#edit-html-metadata) below). **Page templates** (back)
  in that panel returns to the layout editor, and the panel's **Edit layout**
  button also returns directly to the layout editor.
- **Sites** opens the site-assignment dialog over the editor (see
  [Assign a page template to sites](#assign-a-page-template-to-sites)
  below). For **read-only base** templates the Sites action is disabled,
  matching the library row: clone the template first to create an
  assignable copy.

Unsaved layout edits are **preserved** across both jumps: the assignment
dialog opens over the still-open editor, and the metadata panel opens
with the editor kept behind it, so choosing back from either surface
returns to the editor with your edits (and its **Unsaved changes**
warning) intact. Save the layout with **Save** in the editor and save
metadata with **Save metadata** in its panel — each surface persists its
own changes. The editor's **Page templates** (back) navigation itself is
unchanged: leaving the editor with unsaved edits still asks you to
confirm discarding them.

Navigation works in both directions. The metadata panel's **Edit layout**
button returns to the layout editor — from the editor jump it reveals
the still-open editor with unsaved layout edits intact; from the library
row jump (no editor open yet) it opens that template's layout editor.
When metadata has unsaved edits, **Edit layout** asks you to confirm
discarding them first, the same guard as **Page templates** (back).

### Create or clone a page template

1. Choose **Create / clone page template**.
2. Enter a **New template name** (no spaces, unique on the CMS).
3. Choose the **Source template** to clone — a system/base template works —
   and the **Site** the clone is filed under, then choose **Create template**.

The clone is a new, separate template (region tree, widgets, theme, and
metadata copied from the source) filed under the chosen site, so it appears
in the list and can be edited on its own. Each row's **Clone** action opens
the same dialog prefilled with that row as the source and a `.copy` name
suggestion.

Create uses `GET /services/pagemanagement/template/create/{name}/{srcId}`
for the clone, followed by the site assignment below so the clone is filed
in the site's template folder.

You can also create a page template from an existing page: in the visual
page editor (Active Assembly), **Create template from page** clones the
page's current template under a new name, moves the page's head content
into the new template, and switches the page to it. See
[Creating a template from this page](id:admin-active-assembly).

### Delete a page template

Choose **Delete** on a row and confirm. Deletion is permanent; pages that
use the template must be moved to another template first. If the server
refuses (for example the template is in use), the dialog stays open with the
server message.

Delete uses `DELETE /services/pagemanagement/template/{id}`.

### Assign a page template to sites

Choose **Sites** on a row, check the sites that may use the template, then
choose **Save assignment**. Saving replaces the current assignment (checked
sites are the full new set; unchecking a site removes the template from it).

Read-only base templates (for example `perc.base.Box`) are assembly-library
templates that are not site-filed; their **Sites** action is disabled and no
site-assignment request is made. A direct
`GET /sitemanage/sitetemplates/sites/{templateId}` call for a read-only base
template returns an empty site list rather than an error. Choose **Clone** to
create an assignable user template, then assign sites on the clone.

Assignment uses `GET /sitemanage/sitetemplates/sites/{templateId}` (current
sites) and `POST /sitemanage/sitetemplates/` with one `assignTemplates` row.

### Edit HTML metadata

Choose **HTML metadata** on a row to edit the template's description,
head/body code slots, and doc type, independently of the layout editor:

| Field | Meaning |
|-------|---------|
| **Description** | Free-text description of the template. Saved with the rest of the metadata and shown on the template library row after reload. |
| **Additional code in head** | Markup inserted into the page `<head>` (for example meta tags or styles). |
| **Code after body start** | Markup inserted immediately after the opening `<body>` tag. |
| **Code before body close** | Markup inserted immediately before the closing `</body>` tag. |
| **Protected region** / **Protected region text** | The template's protected-region markers used by the classic editor. |
| **DocType** | `xhtml`, `html5`, or a **Custom DocType** value stored verbatim. |

**Save metadata** stays disabled until you change a field; while edits
are unsaved the panel shows **Unsaved metadata changes**. After a
successful save the panel is clean again and Save disables. Leaving
with unsaved edits — choosing **Page templates** (Back), choosing
**Edit layout**, or closing or reloading the browser tab — asks you to
confirm discarding them first, so description, head/body code,
protected-region, and doc-type edits are not lost silently. Reopening
the panel shows the saved values (including the saved description).
Metadata uses `GET /services/pagemanagement/template/loadTemplateMetadata/{id}`
and `POST /services/pagemanagement/template/saveTemplateMetadata`.

### Import a page template XML file

1. Choose **Import XML**.
2. Choose the **Site** the template is created for.
3. Choose a CM1 page template **XML file** (a template export), then choose
   **Import template**.

The file is checked client-side before upload; a file that is not a CM1
template document is rejected with an operator message. On success the
imported template appears in the list for that site.

Import reuses the compiled template contracts: the file is stripped to
export shape (template/widget ids removed) and saved as a new template
directly in the chosen site's template folder via
`POST /services/pagemanagement/template/site/{siteId}`. (The legacy
multipart import servlet path `/services/pagemanagement/template/import/*`
is stubbed in this build.)

### Export a page template as XML

1. In the **Page templates** tab, choose **Export XML** on a template row, or
   open the template and choose **Export XML** in the layout editor.
2. The browser downloads the template's CM1 page-template XML
   (`<Template>` document, produced by the same serializer the layout editor
   saves with) as `<template-name>.xml`. Template names containing path
   separators or other unsafe filename characters are sanitized in the
   downloaded filename.

Export is read-only and never writes to the server: the row export loads the
saved template, while the editor export serializes the layout currently open
in the editor (including unsaved edits) without saving them. It does not
acquire or steal a design lock, and the downloaded file can be brought back with
**Import XML** above (ids are stripped on import and new ones are generated).
This page-template XML export is separate from the assembly-template design
XML export under [Export template design XML (AS-08)](#export-template-design-xml-as-08).

### Open in Page Templates (from the Templates tab)

Site (pagemanagement) templates that only exist in the page-template catalog
— for example templates provisioned for a site — appear in the **Templates**
tab library as display-only rows. Use **Open in Page Templates** on such a
row to jump straight to the **Page templates** tab with that template open in
the layout editor.

### Pages using this template (usage / impact check)

Before editing a page template's layout or deleting it, check which pages
use it. On each **Page templates** library row, **Pages using this template**
opens a paginated drawer listing the pages built on that template (name and
folder path, 10 per page, with **Previous**/**Next** paging). The same button
is available in the layout editor header. Each page name links into **Active
Assembly** for that page. The drawer is backed by
`GET /services/pagemanagement/page/pagesByTemplate/{templateId}`.

The **Delete page template** confirmation also runs the check first: it
shows a live count and a short preview of affected pages (or "No pages use
this template.") before you confirm. If the check cannot be completed, the
dialog says so and deletion remains available — move affected pages to
another template first whenever the warning lists any.

## Related

- [XSL and legacyAssembler support](id:admin-xsl-legacy-assembler) — 8.2 XSL support statement and migration cookbook
- [Developer Templates](id:admin-developer-templates) — catalog export/import XML and Velocity snippet insert
- [REST API](id:developer-rest) — `GET`/`POST`/`PUT`/`DELETE /services/templates`, Admin `GET .../export`, and `POST /services/templates/import`
- [Extensions & packages](id:developer-extensions)
- [Developer Extensions](id:admin-developer-extensions)
- [Product page packages](id:developer-page-packages)
- [Convert definition XML (dual-run)](id:admin-definition-xml-dual-run) — customer Widget XML → modern packages (shim retired #2852)
- [Glossary](id:reference-glossary)
- [Navigation & site structure](id:admin-architecture-navigation)
- [Administration](id:admin)
