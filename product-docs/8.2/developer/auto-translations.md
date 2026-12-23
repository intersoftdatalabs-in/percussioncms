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
panel controls, scoping rules, wire format, and error behavior.

## Access and permissions

- The Developer shell route requires the **Admin** or **Designer** role; any
  user without either is redirected to `/home`.
- The auto-translation **GET/PUT** endpoints are **Admin-only**. A non-Admin
  session gets **403** with `Admin role required to read or write
  auto-translations`, and the UI shows the request error.
- Saving also requires a signed-in session user (the save path records the
  user for the design lock). Without one the request is rejected.
- Writes acquire the singleton design lock and release it on save; there is
  no separate lock call. A design lock held by **another** user is **409**.
  A leftover lock from the same Admin after a failed save is taken over so a
  retry can succeed.

## Row model and validation

Each row carries four values: **locale**, **content type**, **workflow**, and
**community**.

- **Catalog names or ids**: content type, workflow, and community may be
  named or given a positive numeric id. On the wire, names are trimmed and
  blank names are omitted; positive ids are kept. The server resolves ids
  first (matching the catalog GUID), then resolves names case-insensitively.
  The locale may be a language string or a numeric locale id.
- **Locale normalization**: locales are trimmed, lowercased, and `_` is
  converted to `-` on both client and server (so `en_US` and `en-us` are the
  same locale). Catalog ids stored on `PSX_AUTOTRANSLATION` are the legacy
  persistent/id values (UUID when available).
- **Readiness**: a row is ready to save when it has a locale plus content
  type, workflow, and community (name or id). Incomplete rows keep Save
  disabled.
- **Uniqueness**: the identity key is `locale × content type`. The client
  tracks both a name key and a positive-id key per row, so a name-keyed row
  and an id-keyed row for the same locale and type collide. A duplicate
  blocks Save client-side and is also rejected by the server with **400**
  (`duplicate locale/content-type row: <locale> / <type>`).
- **Full-set replace**: the endpoint is not a per-row PATCH. Every save
  sends the complete set and replaces it; an empty list clears all rows.
- **Read/write envelopes**: GET accepts/returns bare arrays or Jackson/JAXB
  envelopes (`AutoTranslationRow`, `autoTranslationRow`, `autoTranslations`,
  `AutoTranslations`). PUT is sent root-wrapped as
  `{ "AutoTranslationRow": [ … ] }` because CXF unwraps the root value and
  rejects a bare array. The response returns the reloaded rows (catalog names
  backfilled from the current catalogs).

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
   save to clear all auto-translation rows. On success the editor re-seeds
   its draft rows from the saved response. **Back to locales** returns to the
   Locales catalog without an unsaved-changes prompt.
6. Feedback and errors:

- Success: **Auto-translations saved.**
- If any of the locale, content-type, workflow, or community catalogs fails
  to load, the table still opens with a warning (**Could not load catalogs
  for auto-translation rows.**); row inputs remain editable.
- Unknown locale or content type is **400** and shows **Unknown locale or
  content type.** without a saved notice.
- A design lock held by another user is **409** and shows **Could not save
  auto-translations; the set is locked.**
- A failed load shows **Could not load auto-translations.**; while loading the
  panel shows **Loading auto-translations...** and an empty set shows **No
  auto-translation rows. Save to clear the set, or add a row.**
- A failed save keeps the draft rows so you can correct and retry; other
  errors show **Could not save auto-translations.** (with the server message
  when available).

## Per-locale editor — one locale's rows

1. Open **Developer → Locales** and open one locale.
2. Below the format sections, **Set auto-translations for this locale** loads
   the full set and shows only this locale's rows. The locale column is fixed
   text (not an input) and a count line reports how many rows this locale has
   (`No auto-translation rows for this locale.`, `1 auto-translation row for
   this locale.`, `{0} auto-translation rows for this locale.`). Row scoping
   compares normalized locales, so case and `_`/`-` differences still match.
3. Click **Add row** to add a draft prefilled with the first content type,
   workflow, and community; the locale is always the open locale. **Remove**
   drops a draft row.
4. **Save locale auto-translations** saves the edited rows merged with every
   other locale's untouched rows through the same full-set `PUT`: other
   locales' rows keep their original order, followed by this locale's edited
   rows with the normalized locale forced. Removing every row for this locale
   and saving clears only this locale's rows.
5. This save never calls the locale `PUT`: the locale's language string,
   label, description, enabled status, and format profile stay unchanged.
6. Feedback and errors:

- Success: **Locale auto-translations saved.**; clearing a locale shows
  **Locale auto-translations cleared.**
- Duplicate content type for the open locale shows **Duplicate content type
  for this locale.** and blocks save (only this locale's rows are checked).
- Unknown locale or content type is **400**; a design lock held by another
  user is **409** and shows **Could not save locale auto-translations; the
  set is locked.**; the section shows the error without a success notice and
  keeps the edited rows.
- If a content-type, workflow, or community catalog fails to load, the
  section warns that the choices could not be loaded (**Could not load
  content type, workflow, or community choices.**); inputs remain editable.
- A failed load shows **Could not load auto-translations for this locale.**
  and, while loading, **Loading auto-translations for this locale...**
- An empty locale slice shows **No auto-translation rows for this locale. Add
  a row, or save to clear this locale.**

## Status codes and wire errors

| Status | Meaning | Server message examples | UI behavior |
|--------|---------|-------------------------|-------------|
| **200** | Replaced; body is the saved row list | — | Re-seeds rows; success notice |
| **400** | Unknown locale or content type | `unknown locale: …`, `unknown content type: …` | Shows **Unknown locale or content type.**; draft kept |
| **400** | Duplicate locale × content type | `duplicate locale/content-type row: …` | Client blocks duplicates before send; server error shown if sent anyway |
| **400** | Missing required value | `row[i] is required`, `locale is required`, `content type is required`, `workflow is required`, `community is required` | Error shown; draft kept |
| **403** | Session user is not Admin | `Admin role required to read or write auto-translations` | Error shown |
| **409** | Design lock conflict | `Could not save auto-translations; locked by <user>` / `…; design lock required` | Shows the set-locked message; draft kept |
| **500** | Unexpected save/load failure | — | Panel shows **Could not save auto-translations.** / **Could not load auto-translations.** (locale equivalent) |
| **503** | Auto-translation adaptor not configured | `Auto-translations adaptor not configured` | Error shown |

## Limits and concurrency

- The set is a singleton; save is a full replace, not a patch, and there is
  no per-row edit endpoint.
- There is no TMX bulk translate action in this chrome — the set only
  configures which locale/content-type pairs auto-translate.
- The per-locale editor merges client-side against the full set it loaded
  when the section opened. Because the save is a full replace, an edit saved
  by another session to *other* locales after this section loaded can be
  overwritten by this save (the design lock only guards the save itself).
  Reload the locale section before saving if another administrator may be
  editing the set concurrently.
- Uniqueness is strictly per locale × content type; multiple rows for one
  locale are allowed as long as each points at a different content type.

## REST and related pages

| Purpose | Request |
|---------|---------|
| Load the full set | `GET /services/locales/auto-translations` (Admin) — empty list when none are configured |
| Replace the full set | `PUT /services/locales/auto-translations` (Admin; root-wrapped `AutoTranslationRow`; empty list clears all rows; unknown locale/type or duplicate → 400; lock conflict → 409; non-Admin → 403) |
| Replace one locale's rows from its detail editor | Same `PUT`, with the open locale's edited rows merged ahead of every other locale's untouched rows |

Integrator notes: [REST API — Locales](id:developer-rest).

## Verification checklist

1. Sign in as **Admin** and open **Developer → Locales → Auto-translations**;
   existing rows load with catalog suggestions, and no console errors occur.
2. Add a row with a locale and content type already present: the duplicate
   message appears and Save stays disabled.
3. Save a valid change: **Auto-translations saved.** and the reloaded table
   matches the change. Remove all rows and save: the empty-set message
   returns.
4. Open one locale, edit only that locale's rows, save, then reopen the
   catalog panel: only that locale changed; its language, label, description,
   status, and format fields are unchanged.
5. Negative checks: a non-Admin session gets **403** on GET/PUT; an unknown
   locale or content type returns **400**; a held design lock returns **409**
   rather than **500**.

## Related

- [Developer Locales](id:admin-developer-locales)
- [Developer shell](id:developer-shell-ia)
- [REST API](id:developer-rest)
