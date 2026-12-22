---
id: developer-widget-builder
title: Widget Builder
description: Author, validate, deploy, and inspect custom widgets in the React Widget Builder — metadata, fields, tray tooltip/icon, deployed status, and package deployment
version: "8.2"
order: 58
tags: [developer, widgets]
---

# Widget Builder

Open the Widget Builder from the **Widget Builder** link under **Developer**
(or `spa.jsp?entry=widget-builder`, route `/widget-builder`) when the feature
is active (`isWidgetBuilderActive=true` in `server.properties`). It is
available to administrators and designers; if the feature is disabled the
page shows **Disabled**.

## Definition list and deployed status

The list has columns **Label**, **Prefix**, **Version**, **Deployed Status**,
and **Actions**, with **New** above the table. Each row offers **Edit**,
**Deploy**, and **Delete**:

- **New** opens an empty definition editor.
- **Edit** loads the saved definition into the editor.
- **Deploy** generates and installs the widget package (see
  [Deploy and packaging](#deploy-and-packaging)), then reloads the list so the
  status badge refreshes.
- **Delete** asks for confirmation, deletes the saved definition record, and
  reloads the list. Deleting a definition does not remove a previously
  generated `.ppkg` package from disk.

The **Deployed Status** column shows:

| Badge | Meaning |
|-------|---------|
| **Deployed** | The generated `.ppkg` package exists on disk |
| **Not deployed** | No matching generated package exists |
| **Unknown** | The row has no definition id, or the status probe failed |

Status is probed per row with `GET /widgetbuilder/deployed/{definitionId}`,
which returns `text/plain` `true`/`false`. A failed probe leaves that row as
**Unknown** and does not fail the list. The server derives the generated
package file name from the saved definition (prefix and label) and checks
`rx_resources/widgets_generated/<package>.ppkg`; in Docker SAAS installations
with the mutable flag enabled it also checks the `var/widgets_generated`
copy. Unknown, incomplete, or malformed definitions report not deployed.

## Editing a definition

The editor exposes definition metadata, resources, and fields. **Validate**
checks the definition without saving; **Save** persists it. Both are disabled
while a request is in progress or while **Label** or **Prefix** is blank
(client-side guards show **Label Required** / **Prefix Required**). **Cancel**
returns to the list without saving the draft.

Metadata:

- **Label** (required) and **Prefix** (required) — alphanumeric, may not
  start with a digit, maximum 100 characters. A new definition cannot reuse
  an existing widget's prefix and label (case-insensitive) —
  **There is already a widget with this name**.
- **Version** (required) — maximum 50 characters, three dot-separated numeric
  parts such as `1.0.0`; the editor starts new definitions at `1.0.0`.
- **Author** (required) — maximum 100 characters.
- **Publisher URL** (required) — maximum 100 characters.
- **Description** (optional) — maximum 1024 characters. Double quotes are
  normalized to single quotes on save.
- **Tooltip Message** (optional) — tray tooltip text shown for the widget.
  Special characters are rejected by validation.
- **Widget Tray Icon Path** (optional) — path under the CMS root (for example
  `rx_resources/widgets/...`) to the custom tray icon image. The path must
  exist; backslashes are normalized to forward slashes on save.
- **Responsive** — persisted responsive flag.
- **Widget HTML** — the widget's HTML. A definition can be **saved** without
  HTML, but it cannot be **deployed** until HTML is supplied: deploying a
  definition with blank HTML fails, and the row reports **Not deployed**
  (no generated package can be built for it). Add HTML, save again, then
  **Deploy**.
- **JS resources** and **CSS resources** — one resource per line; blank lines
  are trimmed and dropped.
- Validation failures are listed under the editor and block **Save**.
  **Validate** shows the **Valid** status when no problems are returned.

## Fields

Each field has a distinct storage **name** and a display **label** — for
example storage name `herotitle` with display label `Hero Title`. Storage
names must be alphanumeric (the backend validates them as table/column names)
and must be unique; field labels must be non-blank and at most 50 characters.

1. In the **Fields** section, enter a **Field name**, optional **Field
   label**, and **Field type**, then click **Add Field**. A blank label uses
   the name as the label when the field is added.
2. Existing fields are edited inline: name, label, and type are editable in
   each row. Use **Move Up** / **Move Down** to reorder (disabled at the
   ends), or the **×** button to remove a field.
3. Field order is the order fields render in assembled content.

Supported field types are `TEXT`, `TEXT_AREA`, `RICH_TEXT`, `IMAGE`,
`IMAGE_LINK`, `FILE`, `FILE_LINK`, `PAGE`, `PAGE_LINK`, and `DATE`.

## Deploy and packaging

**Deploy** on a saved definition builds a widget package and installs it into
the local CMS:

1. The server builds a package specification from the saved definition
   (prefix, publisher URL, label, description, version, responsive flag,
   tooltip message, tray icon path, fields, JS/CSS resources, and widget
   HTML).
2. A package builder expands the built-in widget template
   (`sys_resources/widgetbuilder/percWidgetTemplate.zip`) and writes
   `<package>.ppkg` to `rx_resources/widgets_generated/`. The package name is
   derived from the definition: `<prefix>.<widget>.<label>` in camel-case
   form with whitespace removed (for example prefix `perc` and label
   `Hero Banner` generate `perc.widget.heroBanner.ppkg`).
3. The generated `.ppkg` is installed locally through the local deployer. In
   Docker SAAS installations the `.ppkg` and `psx_ce*` object-store files are
   also copied to the mutable `var/widgets_generated` and `var/ObjectStore`
   directories.

Because the package name is derived from **Prefix** and **Label**, changing
either value changes the generated package name and therefore the
**Deployed Status** check: deploy the definition again after changing them.
If deployment fails, the list shows an error and the status badge remains
accurate to the files on disk.

## Related

- [Form widget rich-text editor](id:developer-widget-editor)
- [REST API](id:developer-rest)
- [Developer shell](id:developer-shell-ia)
