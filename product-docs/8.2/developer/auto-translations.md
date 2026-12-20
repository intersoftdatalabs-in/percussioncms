---
id: developer-auto-translations
title: Auto Translations
description: Edit the locale × content-type automatic translation set from Developer Locales, including the per-locale editor
version: "8.2"
order: 59
tags: [developer, locales, i18n]
---

# Auto Translations

**Developer → Locales** (`spa.jsp?entry=developer&section=locales`) edits the
singleton **auto-translation set** — `locale × content type` rows that also
carry a workflow and a community. Two editors work on that same set:

| Editor | Where it opens | Scope |
|--------|----------------|-------|
| **Auto-translations** catalog panel | Click **Auto-translations** on the Locales catalog | The entire set as one table |
| **Set auto-translations for this locale** section | Below the format sections in one locale's detail editor | Only that locale's rows |

Both editors use Admin **GET/PUT** `/services/locales/auto-translations`.
The operator walkthrough is also covered in
[Developer Locales](id:admin-developer-locales); this page documents the
panel controls, scoping rules, and error behavior.

## Catalog panel — entire set

1. Open **Developer → Locales** and click **Auto-translations**. The panel
   loads the full set together with the locale, content-type, workflow, and
   community catalogs used for suggestions.
2. The table has columns **Locale**, **Content type**, **Workflow**,
   **Community**, and a per-row **Remove** button. Each input is editable and
   offers suggestions from the loaded catalogs (you can also type a name that
   exists in the CMS).
3. Click **Add row** to append a draft row prefilled with the first available
   locale, content type, workflow, and community. **Remove** drops a draft
   row; nothing is persisted until **Save auto-translations**.
4. **Save auto-translations** stays disabled while a save is in progress or
   while any row is incomplete: every row needs a locale, content type,
   workflow, and community, and locale × content type must be unique.
   A duplicate pair shows **Duplicate locale and content type.** and blocks
   save.
5. **Save auto-translations** replaces the full set. Remove every row and
   save to clear all auto-translation rows.
6. **Back to locales** returns to the Locales catalog.

Feedback and errors:

- Success: **Auto-translations saved.**
- If any of the locale, content-type, workflow, or community catalogs fails
  to load, the table still opens with a warning that the choices could not be
  loaded; row inputs remain editable.
- Unknown locale or content type is **400** and shows **Unknown locale or
  content type.** without a saved notice.
- A design lock held by another user is **409** and shows **Could not save
  auto-translations; the set is locked.**
- A failed load shows **Could not load auto-translations.**; while loading the
  panel shows **Loading auto-translations...** and an empty set shows **No
  auto-translation rows. Save to clear the set, or add a row.**

## Per-locale editor — one locale's rows

1. Open **Developer → Locales** and open one locale.
2. Below the format sections, **Set auto-translations for this locale** loads
   the full set and shows only this locale's rows. The locale column is fixed
   text (not an input) and a count line reports how many rows this locale has.
3. Click **Add row** to add a draft prefilled with the first content type,
   workflow, and community; the locale is always the open locale. **Remove**
   drops a draft row.
4. **Save locale auto-translations** saves the edited rows merged with every
   other locale's untouched rows through the same full-set `PUT`. Removing
   every row for this locale and saving clears only this locale's rows.
5. This save never calls the locale `PUT`: the locale's language string,
   label, description, enabled status, and format profile stay unchanged.

Feedback and errors:

- Success: **Locale auto-translations saved.**; clearing a locale shows
  **Locale auto-translations cleared.**
- Duplicate content type for the open locale shows **Duplicate content type
  for this locale.** and blocks save.
- Unknown locale or content type is **400**; a design lock held by another
  user is **409**; the section shows the error without a success notice.
- If a content-type, workflow, or community catalog fails to load, the
  section warns that the choices could not be loaded.
- An empty locale slice shows **No auto-translation rows for this locale. Add
  a row, or save to clear this locale.**

## REST and related pages

| Purpose | Request |
|---------|---------|
| Load the full set | `GET /services/locales/auto-translations` (Admin) |
| Replace the full set | `PUT /services/locales/auto-translations` (Admin; empty list clears all rows) |
| Replace one locale's rows from its detail editor | Same `PUT`, with the open locale's edited rows merged ahead of every other locale's untouched rows |

Integrator notes: [REST API — Locales](id:developer-rest).

Related:

- [Developer Locales](id:admin-developer-locales)
- [Developer shell](id:developer-shell-ia)
