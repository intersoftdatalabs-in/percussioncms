---
id: developer-widget-builder
title: Widget Builder
description: Author custom widgets in the React Widget Builder — metadata, fields, and deployed status
version: "8.2"
order: 58
tags: [developer, widgets]
---

# Widget Builder

Open the Widget Builder from **Developer → Widget Builder**
(`spa.jsp?entry=widget-builder`) when the feature is active
(`isWidgetBuilderActive=true` in `server.properties`). It is available to
administrators and designers.

## Definition list and deployed status

The list shows each widget definition's label, prefix, and version, plus a
**Deployed Status** column. The badge reads **Deployed**, **Not deployed**,
or **Unknown** (status could not be read) based on
`GET /widgetbuilder/deployed/{definitionId}`. Use **Deploy** on a row to
deploy the definition; the status refreshes afterwards.

## Editing a definition

Select **New** or **Edit** to open the definition editor:

- **Label** and **Prefix** are required.
- **Tooltip Message** — tray tooltip text shown for the widget.
- **Widget Tray Icon Path** — path to the custom tray icon image.
- Version, author, publisher URL, description, responsive flag, widget HTML,
  and the JS/CSS resource lists (one resource per line).

All of these values are persisted when you choose **Save**; **Validate**
checks the definition without saving.

## Fields

Each field has a distinct storage **name** and a display **label** — for
example storage name `herotitle` with display label `Hero Title`. Storage
names must be alphanumeric (the backend validates them as table/column
names). When you
add a field, enter both; leaving the label blank uses the name as the label.
Existing fields can be edited inline (name, label, and type), reordered with
**Move Up** / **Move Down**, or removed. Field order is the order fields
render in assembled content. Supported types are TEXT, TEXT_AREA, RICH_TEXT,
IMAGE, IMAGE_LINK, FILE, FILE_LINK, PAGE, PAGE_LINK, and DATE.
