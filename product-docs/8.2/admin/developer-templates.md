---
id: admin-developer-templates
title: Developer Templates
description: Lock, save, and unlock assembly templates from Developer Templates; create with the New template wizard, copy/clone templates, delete with confirmation, edit General assembly/publishing properties (including legacy variant assemblyUrl and styleSheet), browse and persist content-type associations; export and import design XML; edit source with Velocity snippet insert, bindings, and slots
version: "8.2"
order: 45
tags: [admin, developer, templates]
---

# Developer Templates

**Developer → Templates** lists assembly templates from the public REST catalog
(`GET /services/templates`). Open a row to **lock**, edit label, description, source, JEXL
bindings, contained slots, **content-type associations**, and **assembly/publishing
properties**, **save while the lock is held**, then **unlock**. The catalog also exposes
**New template** (a create wizard backed by `POST /services/templates`), per-row **Copy
template** (and detail toolbar **Copy template**) with an in-app **Copy template** dialog
(`POST /services/templates/{idOrName}/copy`), and detail **Delete template** with an
in-app confirmation (`DELETE /services/templates/{idOrName}`), plus **AS-08 import and
export**, **design-session lock**, **content-type associations**, and **AS-09 snippet
library** insert into template source.

## Product path — catalog

1. Sign in as **Admin** (export and import require the Admin role).
2. Open **Developer → Templates**, or deep-link
   `spa.jsp?entry=developer&section=templates`.
3. The catalog lists label, name, id, description, folder, and a **Copy template**
   action. Use the **Search** filter or **Show legacy variants only** to narrow the
   list, then open a row to edit or choose **Copy template** to clone it.

## Editor tabs

Opening a template opens a Workbench-style multi-tab editor (auto-collapsing the
shell's right context rail for full editing width):

| Tab | Contents |
|-----|----------|
| **Source** | Velocity/XSL source editor with line-number gutter, syntax preview, **Insert snippet**, and **Copy source** (default tab when a non-variant template has source; omitted for legacy variants). |
| **General** | **Label** and **Description** (plus inline **Set label** / **Set description** quick saves), and editable lock-gated **Assembly and publishing properties** (assembler, template type, output format, active assembly, MIME type, character set, location prefix/suffix, publish when, global template usage, and global template GUID; legacy variants also expose editable **Assembly URL** and **Style sheet**); legacy variant indicator and any design gaps. |
| **Bindings** | Ordered JEXL variable bindings table (omitted for legacy variants). |
| **Database publishing** | Editable database publishing connection properties (`$db.database`, `$db.drivertype`, `$db.resource`, `$db.origin`, `$db.action`, `$db.parent`) and target table rows (`$db.parent`, `$db.child[n]`) persisted via template bindings (omitted for legacy variants). |
| **Slots** | Dual-list **Available** / **Selected** slush-bucket picker with per-pane filtering, bulk **Add all** / **Remove all**, and **Unassign** confirmation. |
| **Content Types** | Associated content types table and add input. |
| **Sites** | Read-only associated sites table. |
| **Security** | Object ACL permissions. |

**Edit**, **Save**, **Cancel** (with the interactive lock-status icon), and **Export XML** stay pinned in the
sticky header toolbar across all tabs, and unsaved edits persist when switching
tabs.

If the catalog is empty, **New template** and **Import XML** are still available so you
can create the first template. The empty state itself stays a neutral named message
(**No templates returned**); **New template** sits in the catalog header and opens the
create wizard.

## Load failure and retry

The catalog rows render only after `GET /services/templates` succeeds.
When that load fails, the panel names the failure (**Could not load
templates**, plus the status or transport reason) instead of showing an empty
catalog, and offers **Retry**, which reloads the list. There is no REST gap
behind this screen: both the thin list (`GET /services/templates`) and the
row detail (`GET /services/templates/{idOrName}`) are public REST. Write and
design-lock gaps (label/description save, source, bindings, slots,
associations) are documented under their own sections below, not here.

## Create template wizard

Choose **New template** in the catalog header to open the four-step create wizard
(`DeveloperCreateWizardShell`), backed by `POST /services/templates`
(`TemplateDetail`, no Widget XML). **Cancel** / **Back** or `Escape` exits without
posting; **Continue** on the first step stays disabled until a valid unique name is
entered (must start with a letter; letters, digits, `.`, `_`, or `-` only; no spaces).

1. **Template type** — **Shared**, **Local**, or **Global** (Global creates a
   Shared template with output format Global), plus **Name**, **Label**, and
   **Description**.
2. **Output properties** — output format (`Snippet`, `Page`, `Binary`, `Database`,
   `Global`; forced to `Global` for Global kind), active assembly (`Normal`,
   `AutoIndex`, `NonHtml`), MIME type (default `text/html`), character set, and
   optional assembler (defaults to HTML-first when omitted).
3. **General and publishing** — location prefix, location suffix, publish when
   (`Unspecified`, `Default`, `Always`, `Never`), global template usage
   (`None`, `Default`, `Defined`, `Legacy`), and optional global template GUID
   (for example `0-4-42`).
4. **Slots and content types** — optional slot and content-type selections, then
   **Create template**.

On success the new template opens in the detail editor. Missing/invalid name,
enum, global-template GUID, or unknown content-type validation failures and a
duplicate name return **400** (no overwrite). Integrators can call
`POST /services/templates` with a root-wrapped `TemplateDetail` JSON body.

## Copy template

Clone an existing template to a new unique name with **Copy template** on a catalog row
or in the detail toolbar (`POST /services/templates/{idOrName}/copy`).

1. Choose **Copy template** on a catalog row or on detail. The in-app **Copy template**
   dialog opens with focus on **New template name** and shows the source template name.
2. Enter a unique name that starts with a letter and uses only letters, digits, `.`, `_`,
   or `-` (no spaces), then choose **Copy template**.
3. On success the dialog closes, the catalog refreshes, and the copied template opens in
   the detail editor.

The copy carries the source design fields (label, description, source, assembler,
assembly/publishing properties, and legacy variant **Assembly URL** / **Style sheet**
values), ordered JEXL bindings, contained slots, and **content-type associations**. The
source is neither locked nor modified; **associated sites are not copied**. **Cancel**
(or **Escape**) posts nothing and returns focus to the invoking copy action. An invalid
name is **400** (no request is sent for a blank, spaced, invalid-character, or same
source name from the dialog), an existing name is **409** and nothing is created, a missing
source is **404**, and non-Admin sessions are **403**. Copy is unavailable while a design
lock is held on the source.

## Readback

The catalog table is a thin read: it lists label, name, id, and description
from `GET /services/templates` and carries no source, binding, slot,
association, or site payload. Opening a row loads the detail from
`GET /services/templates/{idOrName}` and shows the title, the committed name
with its numeric id and object GUID, the label and description text, and the
assembler. Packaged templates read back with zero writes: the row renders
from the thin list and the detail renders without creating, locking,
importing, or deleting anything. A template created through
`POST /services/templates` reads back in the detail (title, committed name,
label, description, defaulted assembler) and as a new catalog row; removing
it is `DELETE /services/templates/{idOrName}` (`204` on success), after which
the catalog no longer lists that name.

## Export template design XML (AS-08)

Export is read-only and does **not** steal a design lock.

1. Open a template from the catalog.
2. Choose **Export XML** on the detail toolbar.
3. The browser downloads Workbench-equivalent `<assembly-template>` XML named
   from the template (for example `perc.page.xml`).

Unknown names are **404**. Non-Admin sessions are **403**. Integrators can also
call `GET /services/templates/{idOrName}/export`.

## Import design XML (create only)

Import creates a **new** uniquely named template. It does **not** overwrite an
existing template and does **not** steal a design lock.

1. On the Templates catalog, choose a Workbench-equivalent
   `<assembly-template>` file under **Design XML file**. Import is a two-step
   wizard: **Continue** stays disabled until a file is chosen.
2. Optionally enter a **Unique name** (must start with a letter; letters, digits,
   `.`, `_`, or `-` only; no spaces). If you leave it blank, the name in the XML
   is used.
3. Choose **Import template**.

**Cancel** (or `Escape`) clears the in-progress import and returns to the
**Design XML file** step; the chosen file and unique name are discarded, and
nothing is posted.

| Result | What you see |
|--------|----------------|
| Success | **Template imported.** The catalog lists the new name. |
| Invalid XML | **400** — Invalid assembly-template design XML. |
| Duplicate name | **409** — A template with that name already exists (no overwrite). |
| Not Admin | **403** — Admin role is required. |

Integrators can also call `POST /services/templates/import` with
`Content-Type: application/xml`. See [REST API](id:developer-rest).

### Journey B trial — import, associate, slots

The template-assembly journey trial (parent #1690) strings the shipped
surfaces together: export an assembly template, import it under a unique
name, click **Edit** on the imported template, add a content type under
[Content-type associations](#content-type-associations), click **Save**,
and confirm the [Contained slots](#contained-slots) table renders. Removing
the association and saving again restores the template; delete the imported
template with detail **Delete template** (`DELETE /services/templates/{idOrName}`,
confirmed in-app). Automated H2 surface coverage lives in
`modules/perc-qa-automation/frontend/tests/developer-create-wizard-journeys-bcd.spec.js`
(`npm run test:surface -- --path tests/developer-create-wizard-journeys-bcd.spec.js`).

## Edit, save, and cancel (design lock)

Template PUT requires a design-session lock owned by the current Admin user
(the same pattern as content types). The toolbar uses **Edit / Save / Cancel**
with a lock-status icon: hover the icon for the lock user and lock time,
click it for a toast with lock user, lock time, and last save.

1. Open a template from the catalog.
2. Choose **Edit** to acquire the lock. The icon shows the locked state.
   Another user's lock disables **Edit** with a **Retry** option.
3. Change label, description, source, bindings, slots, **content-type associations**,
   or **Assembly and publishing properties**, then **Save**. Save persists and releases
   the lock, returning to read-only.
4. Choose **Cancel** to discard unsaved edits instead of saving: the lock is
   released and drafts revert. **Back** also releases a lock you still hold.

Unlocked save is refused (**409**). A lock held by another designer is **409** and is not
stolen. Non-Admin sessions are **403**. Unknown names are **404**.

## Assembly and publishing properties (General tab)

The **General** tab shows a lock-gated **Assembly and publishing properties** form:
**Assembler**, **Template type** (`Shared`, `Local`), **Output format**
(`Snippet`, `Page`, `Binary`, `Database`, `Global`), **Active assembly** (`Normal`,
`AutoIndex`, `NonHtml`), **MIME type**, **Character set**, **Location prefix**,
**Location suffix**, **Publish when** (`Unspecified`, `Default`, `Always`, `Never`),
**Global template usage** (`None`, `Default`, `Defined`, `Legacy`), and **Global
template** GUID. Legacy variant templates (`variant: true`) also show editable
**Assembly URL** and **Style sheet** fields mapped to `assemblyUrl` and `styleSheet`.
The controls stay disabled until **Edit** acquires the design lock
and become editable while the lock is held.

Choose **Save template** to send changed properties on `PUT /services/templates/{idOrName}`
(unchanged fields are omitted); save releases the lock. After a successful save and
reload, the same values read back from `GET`. An unknown enum value, a blank required
enum value, or a `globalTemplate` that is not an existing template GUID is **400** and
persists nothing; send an empty Guid to clear the global template reference. Legacy variant
`assemblyUrl` / `styleSheet` values are trimmed and blank clears the stored value; omit
them to leave unchanged. Non-Admin sessions are **403**; unlocked or stolen locks are
**409**.

## Delete template

The detail toolbar offers **Delete template**. Choosing it opens the shared in-app
confirmation dialog; **Cancel** (or `Escape`) closes the dialog and posts nothing.
Confirming releases a held design lock, calls `DELETE /services/templates/{idOrName}`,
returns to the catalog, and reloads the list so the deleted row is gone. Reading the
deleted name back is **404**; unknown names are **404**.

Automated H2 surface coverage for the create wizard, General property edit/reload
persistence, and confirmed delete lives in
`modules/perc-qa-automation/frontend/tests/developer-template-wizard-properties-delete.spec.js`
(`npm run test:surface -- --path tests/developer-template-wizard-properties-delete.spec.js`).

Integrators can call `POST /services/templates/{idOrName}/lock`, `PUT
/services/templates/{idOrName}`, and `POST /services/templates/{idOrName}/unlock`.

## Set a template description

**Save description** writes the description only. Lock the template first.

1. Open an existing template and click **Edit** to acquire the design lock.
2. Choose **Set template description**. The input is focused on open. The description on the page stays the stored value until save succeeds.
3. Enter a new description, or leave it blank to clear the stored description. **Cancel** (or **Escape**) closes the editor and does not call the server. Saving the same description does not call the server. When the editor closes (Escape, Cancel, or a successful save), focus returns to the **Set template description** button, and the save confirmation is announced via a live region.
4. Choose **Save description**. The request is `PUT /services/templates/{idOrName}` with the description only. Name, label, bindings, slots, content-type associations, and source are omitted, so they stay. After a successful save, the detail and the catalog description show the new value. HTTP 400, 403, and 409 leave the previous description.

**Save template** still saves the other fields on the form, including a description typed in the description box. **Save description** does not change those fields.

## Set a template label

**Save label** writes the label only. Lock the template first.

1. Open an existing template and click **Edit** to acquire the design lock.
2. Choose **Set template label**. The input is focused on open. The label on the page stays the stored value until save succeeds.
3. Enter a new label. **Cancel** (or **Escape**) closes the editor and does not call the server. Saving the same label does not call the server. When the editor closes (Escape, Cancel, or a successful save), focus returns to the **Set template label** button, and the save confirmation is announced via a live region.
4. Choose **Save label**. The request is `PUT /services/templates/{idOrName}` with the label only. Name, description, bindings, slots, content-type associations, and source are omitted, so they stay. After a successful save, the detail and the catalog label show the new value. HTTP 400, 403, and 409 leave the previous label.
5. A blank label blocks the save: no request is sent, the stored label is kept, and a named "Template label is required." inline error shows. Press **Escape** (or **Cancel**) to close the editor without writing.

**Save template** still saves the other fields on the form. **Save label** does not change those fields.

## Edit from detail

Open a template row and click **Edit** to acquire the design lock, then change label, description, template source, JEXL
bindings, contained slots, **content-type associations**, and **Assembly and publishing
properties**, then click **Save**.
**Export XML** and **Delete template** are available on the same toolbar. Object ACL for the template is on the
detail panel.

### Assembler label

The detail header shows the template **assembler** as a normalized label instead of the
raw extension path: **Velocity (power path)**, **HTML-first**, **Markdown**,
**Legacy XSL**, **Page**, **Page variant**, **Page database**, **Binary**, **Dispatch**, **Database**,
**Resource**, or **Debug**. A custom assembler outside this catalog still shows its stored
value so existing templates round-trip; a blank assembler shows an em-dash. The label is
display-only — it never changes the stored value. To change the assembler, lock the
template and edit **Assembler** under **Assembly and publishing properties** in the
**General** tab, or use [Design templates](id:admin-design-templates) for new work.

Automated H2 surface coverage lives in
`modules/perc-qa-automation/frontend/tests/developer-template-assembler-label.spec.js`
(`npm run test:surface -- --path tests/developer-template-assembler-label.spec.js`).

### Content-type associations

The **Content types** section lists each associated content type with **name** and **GUID**.
Browse is available without a lock. After clicking **Edit** to acquire the lock:

1. Enter a content type **name** (for example `percImage`) or a GUID (`0-6-311`) and choose
   **Add content type**. Pressing **Enter** in the name field stages the same way
   as the button. Pressing **Escape** clears the typed name without staging
   (and clears any duplicate-name error) and keeps focus on the name field so
   a replacement can be typed immediately.
2. Choose **Remove** on a row to drop an association.
3. **Save template** replaces the full set (the SPA always sends the remaining
   `associatedContentTypes` list, including an empty list after the last **Remove**).
   An empty list **clears** all associations. Omitting the field on REST leaves
   associations unchanged. After **Save**, a subsequent GET of the same template
   must match the remaining list (add and remove both persist).

Unlocked save is **409**. Unknown content-type names or GUIDs are **400** (the rest of
the save is not applied). Non-Admin is
**403**. Unknown templates are **404**. Save does **not** release the lock. Add by GUID
sends the GUID only (name is filled after a successful save). If association load
fails, the list may be empty and the detail shows design gap `TPL_CT_ASSOC_LOAD`.

Integrators read and write the same list on `GET` / `PUT /services/templates/{idOrName}` as
`associatedContentTypes` (see [REST API](id:developer-rest)). The inverse association
(content type → templates) remains on [Developer Content Types](id:admin-developer-content-types).

Automated H2 surface coverage lives in
`modules/perc-qa-automation/frontend/tests/developer-template-content-type-assoc.spec.js`
and the add-input keyboard path in
`modules/perc-qa-automation/frontend/tests/developer-template-ct-add-keyboard.spec.js`.

### Binding rows keyboard path

The **Bindings** section edits JEXL variable bindings as client-side drafts
until **Save template**. **Add binding** moves keyboard focus to the new
row's variable input so a binding can be typed immediately. Pressing
**Escape** in a row (order, variable, or expression) reverts that row to
the stored values without calling the server; **Escape** on a row that was
never saved discards the row instead. **Remove** drops the row locally and
returns focus to the **Add binding** button. Only **Save template** writes:
it sends `bindings` with the remaining rows (empty clears), while omitting
the field on REST leaves bindings unchanged.

Automated H2 surface coverage lives in
`modules/perc-qa-automation/frontend/tests/developer-template-binding-rows-keyboard.spec.js`
(`npm run test:surface -- --path tests/developer-template-binding-rows-keyboard.spec.js`).

### Contained slots

The **Slots** section lists every catalog slot with a **Member** checkbox for
whether the template contains it. Browse is available without a lock. After
clicking **Edit** to acquire the lock:

1. Check one unassigned slot to assign it to the template (or uncheck a member
   to remove it). Other members, label, description, source, bindings, and
   content-type associations stay.
2. **Save template** replaces the full set (the SPA sends the remaining `slots`
   list only when a checkbox changed; omitting the field on REST leaves slot
   membership unchanged). After **Save**, a subsequent GET of the same template
   must list the assigned slot (assign and remove both persist).

To remove one member with an explicit confirm instead of the checkbox, choose
**Unassign** on that slot's row while the lock is held, then confirm. The row
keeps rendering assigned until the server accepts the save; **Cancel** (or
Escape) closes the dialog and changes nothing. A failed save (**400**, **403**,
or **409**) keeps the previous mapping, so the slot still renders assigned and
nothing else is dropped.

Unlocked save is refused (**Save template** stays disabled without a held lock,
and a stolen lock is **409**). Unknown slot names are **400** (the rest of the
save is not applied). Non-Admin is **403**. Unknown templates are **404**. Save
does **not** release the lock. Integrators read and write the same list on
`GET` / `PUT /services/templates/{idOrName}` as `slots`
(see [REST API](id:developer-rest)).

Automated H2 surface coverage lives in
`modules/perc-qa-automation/frontend/tests/developer-template-slot-assign.spec.js`
(`npm run test:surface -- --path tests/developer-template-slot-assign.spec.js`)
and
`modules/perc-qa-automation/frontend/tests/developer-template-slot-unassign.spec.js`
(`npm run test:surface -- --path tests/developer-template-slot-unassign.spec.js`).

The **assembler** extension name (for example
`Java/global/percussion/assembly/htmlAssembler`) can be changed under **Assembly and
publishing properties** in the **General** tab while the design lock is held (see
[Assembly and publishing properties](#assembly-and-publishing-properties-general-tab)),
or from [Design templates](id:admin-design-templates) for new work / switching
**HTML-first**, **Markdown**, or **Velocity** (avoid **Legacy / XSL** for new work).
Existing XSL variants that still work stay on Legacy / XSL until you follow
[XSL and legacyAssembler support](id:admin-xsl-legacy-assembler).

Modern assembly templates can be created with **New template** and removed with
**Delete template** in this catalog (see [Create template wizard](#create-template-wizard)
and [Delete template](#delete-template)); [Design templates](id:admin-design-templates)
keeps the equivalent Design SPA create/delete path.

### Site associations

The **Sites** section lists each site associated with the template for publishing
usage with **name** and **GUID**. Browse is available without a lock. Click
**Edit** to acquire the design lock, then **Add site** (site name or GUID,
for example `0-4-7`) or **Remove** a row, and **Save** to persist through REST
`PUT /services/templates/{idOrName}` (`associatedSites` full replace; empty list
clears, omit preserves). An unknown site id/name is 404 and saves nothing; an
unlocked or stolen lock is 409. If the association load fails, the list shows
gap `TPL_SITE_ASSOC_LOAD` and site editing stays disabled until the load
succeeds, so a failed read can never become a destructive save. Integrators read the same list on
`GET /services/templates/{idOrName}` as `associatedSites`
(see [REST API](id:developer-rest)). If site-association load fails, the list may
be empty and the detail shows design gap `TPL_SITE_ASSOC_LOAD`.

The reverse direction lives on the **Sites** catalog: opening a site shows a
**Templates** tab listing the templates publishing through that site, with the
same add/remove then save flow through
`PUT /services/sites/{nameOrId}` (`associatedTemplates` full replace; unknown
template id/name is 404).

Automated H2 surface coverage lives in
`modules/perc-qa-automation/frontend/tests/developer-template-sites.spec.js`
(`npm run test:surface -- --path tests/developer-template-sites.spec.js`).

### Legacy variants (AS-10)

Legacy **variant** templates (Workbench VARIANT subtype, `isVariant`) stay readable
catalog objects. Tick **Show legacy variants only** above the catalog to list
only variants (`GET /services/templates/variants`); each row carries a **Variant**
badge and still opens the normal detail. Variant edits ride the normal template
save path — lock the template, change label, description, slots, content-type
associations, and legacy **Assembly URL** / **Style sheet** (General tab; source and
bindings tabs stay hidden for variants), then **Save template**. Copy a variant with
**Copy template**; the copy keeps `variant: true`, `assemblyUrl`, and `styleSheet`.
There is no separate variant editor; a catalog with no variants shows **No legacy
variants found.**

Automated H2 surface coverage lives in
`modules/perc-qa-automation/frontend/tests/developer-template-variants.spec.js`
(`npm run test:surface -- --path tests/developer-template-variants.spec.js`).

### Database publishing targets (AS-05)

The **Database publishing** tab exposes editable connection fields (`$db.database`,
`$db.drivertype`, `$db.resource`, `$db.origin`, `$db.action`, `$db.parent`) and
an editable **Target tables** table (`$db.parent` and `$db.child[n]`) backed by
the template's `$db.*` bindings. Click **Edit** to acquire the design lock,
update connection properties or add/edit/remove target table rows, and click
**Save** to persist changes via `PUT /services/templates/{idOrName}`. Results
Pager / query-cache settings are legacy XML-application state and are not
template state.

### User folders (CD-02)

Use the **Folder** toolbar above the templates catalog to create, rename, or
delete Workbench user folders (`USER_FILE` / `PSHierarchyNode`), filter the
catalog by folder or **Unfiled**, and move templates between folders using the
per-row **Folder** selector (`POST /services/user-folders/templates/items/move`).

Automated H2 surface coverage lives in
`modules/perc-qa-automation/frontend/tests/developer-template-db-targets.spec.js`
(`npm run test:surface -- --path tests/developer-template-db-targets.spec.js`).

## Edit template source

**Template source** is a live-highlighted editor with line numbers, syntax
highlighting, and copy/snippet actions — no CodeMirror dependency
([un-vendor CodeMirror](https://github.com/intersoftdatalabs-in/percussioncms/issues/5626)).
Syntax highlighting is always on: the highlighted preview is layered directly
behind the edit area, so HTML, Velocity directives/variables, comments, and
strings stay highlighted continuously while you type. There is no preview
toggle button. The highlight layer scrolls in lockstep with the edit area and
the line-number gutter, and both are decorative mirrors hidden from assistive
technology — screen readers work with the labelled **Template source** edit
field itself. Snippet insertion drops text at the caret and copy copies the
full source.

Automated H2 surface coverage lives in
`modules/perc-qa-automation/frontend/tests/developer-template-source-a11y.spec.js`
(`npm run test:surface -- --path tests/developer-template-source-a11y.spec.js`).

### Region renames on legacy template saves

Page-format template source carries region markup (`perc-region` elements with an
`id` and matching `#region(...)` placeholders). When a legacy assembly-template save
(`saveAssemblyTemplates` on the assembly design web service, used by legacy design
clients) renames a region id in that markup, the server follows the rename in the same
save for pages that use the template: page-owned region branches, their start-tag `id`
attributes and `#region(...)` placeholders, and region-widget assignments are rewritten
to the new id (preserving nesting, widgets, and CSS classes), while pages that do not
reference the renamed region stay untouched. The save is refused with nothing written
when an affected page is checked out to someone else, a page already has its own region
with the new id, the rename cannot be paired confidently, or the template markup cannot
be parsed while pages reference the template.

Theme region-specific CSS (`perc/perc_region.css`) follows the rename in the same legacy
save too: rules keyed by the old region ids (`#outer.perc-region #region.perc-region`) —
including descendant rules under a renamed outer region — are rewritten to the new ids
with their properties intact, leaving unrelated rules and rules for other outer regions
untouched. Because legacy assembly templates do not carry a theme of their own, every
theme whose `perc/perc_region.css` references the renamed regions within the template's
outer region scope is migrated; a theme with no matching rules, or a save that does not
rename a region, leaves its CSS file unchanged. The save is refused with nothing written
when the rewrite would collide with an existing rule for the new id, when a removed
region's styling cannot be paired confidently with its new id, or when another template
still depends on the affected selectors or already owns a destination region id — a page
template using that theme, or another legacy assembly template (which carries no theme of
its own, so it is checked against every migrated theme) (update those templates or use a
separate theme, then save again). The same
guards apply to the legacy cache/edit copy of the theme region CSS.

### Classic template dialogs use the npm CodeMirror bundle

The classic template editor and its secondary surfaces (template metadata
dialog, `sys_TextArea` code editor in page-edit dialogs, revision compare)
do **not** ship a vendored editor: they load one shared bundle built from the
`codemirror` npm package by `modules/perc-common-ui-bundle` —

- `/sys_resources/codemirror/codemirror/codemirror.bundle.js`
- `/sys_resources/codemirror/codemirror/codemirror.bundle.css`

There are zero checked-in CodeMirror library copies and no references to the
retired TinyMCE-hosted path (`sys_resources/tinymce/plugins/codemirror`,
removed with `modules/perc-tinymce`); the revision-compare surface renders
server-side diff HTML and loads no editor at all. Customizers must reference
the bundle path above and must never copy the bundle (or any `codemirror/`
package file) into site themes or `rx_resources` overrides — a copy silently
freezes the editor and drops security fixes. The metadata dialog frame carries
the accessible name **Template metadata fields** for screen readers.
([Un-vendor CodeMirror](https://github.com/intersoftdatalabs-in/percussioncms/issues/5626).)

## Insert a Velocity snippet (AS-09)

While editing **Template source**, choose **Insert snippet** to open the built-in
**Snippet library**. The library loads the read-only catalog from
`GET /services/velocity/snippets` (field, slot, and misc macros aligned with
shipped assembly macros).

1. Open a template from **Developer → Templates**.
2. Place the caret (or select text to replace) in the source editor.
3. Choose **Insert snippet**.
4. Optionally filter by category (**Field** / **Slot** / **Misc**) or search by
   title, id, or insert text.
5. Select a row to preview the insert text, then choose **Insert** (or
   double-click the row).

The selected macro text is inserted at the caret (or replaces the selection).
Save the template when you are ready. Snippets are **Velocity** macros — they
belong on templates whose assembler is **Velocity**. Do not insert them into
HTML-first or Markdown source; change the assembler on
[Design templates](id:admin-design-templates) first if you need macros.

The snippet library does **not** edit
System/User Velocity configuration files (SY-02); it only inserts catalog text
into the template body. Integrators can call the same REST catalog directly —
see [REST API](id:developer-rest) (Velocity snippets).

Automated H2 surface coverage lives in
`modules/perc-qa-automation/frontend/tests/developer-template-snippet-library.spec.js`
(`npm run test:surface -- --path tests/developer-template-snippet-library.spec.js`).

## Related

- [Design templates](id:admin-design-templates) — create/delete and HTML-first / Markdown / Velocity assembler picker
- [XSL and legacyAssembler support](id:admin-xsl-legacy-assembler) — 8.2 Legacy/XSL support and migration cookbook
- [REST API](id:developer-rest)
- [Object ACL & default template](id:admin-object-acl)
- [Administration](id:admin)
