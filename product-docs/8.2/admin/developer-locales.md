---
id: admin-developer-locales
title: Developer Locales
description: Create, save, and delete CMS locales, set a label, description, enabled status, content-usable flag, date pattern, time pattern, date-time pattern, decimal separator, grouping separator, currency code, currency pattern, text direction, first day of week, or measurement system, default timezone, edit format profiles, and edit the auto-translation set from Developer Locales chrome
version: "8.2"
order: 43
tags: [admin, developer, locales]
---

# Developer Locales

**Developer → Locales** lists CMS locale definitions (language string, label,
status, base-locale flag, usable-for-content flag, and whether an exact format
profile exists). Admins can **create**, **save**, and **delete** a locale
from this chrome. The language string is required on create and **cannot be
renamed** later.

When editing an existing locale, the detail view uses a Workbench-style
multi-tab editor with a sticky header, sticky **Edit / Save / Cancel** toolbar
with an interactive lock-status icon (hover for lock user and time, click for a
toast with lock user, lock time, and last-save timestamp), and four tabs:

- **General** — Language string (read-only), label, description, enabled
  status, base-locale and content-usable flags, inline property editors for
  label/description/enabled status, and design gaps.
- **Formatting** — Format profile (`RXLOCALEFORMAT`) toggle and grid, plus
  inline property editors for date/time/date-time patterns, text direction,
  decimal/grouping separators, currency code/pattern, first day of week,
  measurement system, default timezone, numbering system, and calendar.
- **Translations & Fallback** — Auto-translation content-type/workflow set and
  ordered locale fallback chain.
- **Security** — Object ACL permissions for the locale.

New locales still use the two-step creation wizard (**Identity** and
**Details**).

**Set locale usable for content** on an existing locale saves the flag only.
The update sends `contentUsable` and does not send the language string, label,
description, enabled status, or format profile, so those stay. The language
string is immutable. When the flag is cleared, the locale is system-only: it
stays in the admin catalog but is excluded from translation target lists
(`GET /services/locales?contentUsableOnly=true` and the Content Explorer
Translations create-variant options). New locales default to usable; existing
locales keep current behavior (usable) until an admin clears the flag.
**Cancel** does not write. HTTP 400, 403, and 409 are not success and leave
the previous flag.

**Out-of-box content default on install and upgrade.** Fresh installs and
locales added by an upgrade ship usable-for-content **off** (only US English
`en-us` is usable for content out of the box) so unused locales do not
clutter the content editing UI. The added locales stay visible in this
catalog — enable any of them per locale with **Set locale usable for
content**. Norwegian Bokmål (`nb`) ships as a visible base locale with its
`Europe/Oslo` format profile (`NOK` currency, `dd.MM.yyyy` dates, 24-hour
`HH:mm` times), so the Norwegian translations and login language option are
available out of the box. Upgrading from a version before 8.2 keeps previously enabled
locales usable for content automatically; when a previously configured
locale has the same name as a newly added one, its existing property values
stay with it and no duplicate locale is kept.

**Default locale for content with no stored locale.** When an item has no
stored locale (for example sample content seeded without one), the Content
Explorer Translations panel reports the detected system language — the JVM
default when it is an active CMS locale, otherwise US English (`en-us`) —
never a blank or Unknown value (`GET
/rest/content-explorer/translations/{itemId}`). The same fallback applies to
each listed variant and to newly created copies whose `sys_lang` is blank.

**Set locale label** on an existing locale saves the label only. The
update does not send the language string, description, enabled status, or
format profile, so those stay. The language string is immutable. The new
label shows only after that save succeeds. A blank or whitespace label
does not write. **Cancel** does not write. The input autofocuses when the
editor opens; **Escape** cancels without saving, same as **Cancel**. When the
editor closes (Escape, Cancel, or a successful save), focus returns to the
invoking edit button, and the save confirmation is announced via a live
region. HTTP 400, 403, and 409 are not
success and leave the previous label.

**Set locale description** on an existing locale saves the description only.
The update does not send the language string, label, enabled status, or
format profile, so those stay. The language string is immutable. The new
description shows only after that save succeeds. A blank description
clears the description. **Cancel** does not write. The input autofocuses when
the editor opens; **Escape** cancels without saving, same as **Cancel**. When
the editor closes (Escape, Cancel, or a successful save), focus returns to the
invoking edit button, and the save confirmation is announced via a live
region. HTTP 400, 403, and 409
are not success and leave the previous description.

**Set locale date pattern** on an existing locale saves the date pattern
only. The update sends `format.datePattern` and does not send the language
string, label, description, enabled status, or other format fields, so
those stay. The language string is immutable. The new pattern shows only
after that save succeeds. A blank date pattern clears the date pattern.
**Cancel** does not write. HTTP 400, 403, and 409 are not success and
leave the previous pattern.

**Set locale time pattern** on an existing locale saves the time pattern
only. The update sends `format.timePattern` and does not send the language
string, label, description, enabled status, or other format fields, so
those stay. The language string is immutable. The new pattern shows only
after that save succeeds. A blank time pattern clears the time pattern.
**Cancel** does not write. HTTP 400, 403, and 409 are not success and
leave the previous pattern.

**Set locale date-time pattern** on an existing locale saves the
date-time pattern only. The update sends `format.dateTimePattern` and does
not send the language string, label, description, enabled status, or other
format fields, so those stay. The language string is immutable. The new
pattern shows only after that save succeeds. A blank date-time pattern
clears the date-time pattern. **Cancel** does not write. HTTP 400, 403, and
409 are not success and leave the previous pattern.

**Set locale decimal separator** on an existing locale saves the decimal
separator only. The update sends `format.decimalSep` and does not send the
language string, label, description, enabled status, date/time patterns,
grouping separator, or other format fields, so those stay. The language
string is immutable. The new separator shows only after that save succeeds.
A blank decimal separator clears the decimal separator. **Cancel** does not
write. HTTP 400, 403, and 409 are not success and leave the previous
separator.

**Set locale grouping separator** on an existing locale saves the grouping
separator only. The update sends `format.groupingSep` and does not send the
language string, label, description, enabled status, date/time patterns,
decimal separator, or other format fields, so those stay. The language
string is immutable. The new separator shows only after that save succeeds.
A blank grouping separator clears the grouping separator. **Cancel** does not
write. HTTP 400, 403, and 409 are not success and leave the previous
separator.

**Set locale currency code** on an existing locale saves the currency code
only. The update sends `format.currencyCode` and does not send the language
string, label, description, enabled status, date/time patterns, decimal
separator, grouping separator, or other format fields, so those stay. The
language string is immutable. The new code shows only after that save
succeeds. A blank currency code clears the currency code. **Cancel** does not
write. HTTP 400, 403, and 409 are not success and leave the previous code.

**Set locale currency pattern** on an existing locale saves the currency
pattern only. The update sends `format.currencyPattern` and does not send the
language string, label, description, enabled status, date/time patterns,
separators, currency code, text direction, or other format fields, so those
stay. The language string is immutable. The new pattern shows only after that
save succeeds. A blank currency pattern clears the currency pattern. **Cancel**
does not write. HTTP 400, 403, and 409 are not success and leave the previous
pattern.

**Set locale text direction** on an existing locale saves the text direction
only (`ltr` or `rtl`). The update sends `format.textDir` and does not send the
language string, label, description, enabled status, date/time patterns,
separators, currency fields, or other format fields, so those stay. The
language string is immutable. The new direction shows only after that save
succeeds. A blank direction clears the text direction. **Cancel** does not
write. HTTP 400, 403, and 409 are not success and leave the previous
direction.

**Set locale first day of week** on an existing locale saves the first day of
week only (ISO 1=Monday through 7=Sunday). The update sends
`format.firstDayOfWeek` and does not send the language string, label,
description, enabled status, date/time patterns, separators, currency fields,
text direction, or other format fields, so those stay. The language string is
immutable. The new value shows only after that save succeeds. A blank first
day of week clears the first day of week. Values outside 1–7 do not write.
**Cancel** does not write. HTTP 400, 403, and 409 are not success and leave
the previous first day of week.

**Set locale measurement system** on an existing locale saves the measurement
system only (`us`, `uk`, or `metric`). The update sends
`format.measurementSystem` and does not send the language string, label,
description, enabled status, date/time patterns, separators, currency fields,
text direction, first day of week, or other format fields, so those stay. The
language string is immutable. The new value shows only after that save
succeeds. A blank measurement system clears the measurement system. Other
values do not write. **Cancel** does not write. HTTP 400, 403, and 409 are
not success and leave the previous measurement system.

**Set locale default timezone** on an existing locale saves the default
timezone only. The update sends `format.defaultTz` and does not send the
language string, label, description, enabled status, date/time patterns,
separators, currency fields, text direction, first day of week, measurement
system, numbering system, or calendar, so those stay. The language string is
immutable. The new value shows only after that save succeeds. A blank default
timezone clears the default timezone. A default timezone longer than 64
characters does not write. **Cancel** does not write. HTTP 400, 403, and 409 are
not success and leave the previous default timezone.

**Set locale numbering system** on an existing locale saves the numbering
system only. The update sends `format.numberingSystem` and does not send the
language string, label, description, enabled status, date/time patterns,
separators, currency fields, text direction, first day of week, measurement
system, default timezone, or calendar, so those stay. The language string is
immutable. The new value shows only after that save succeeds. A blank
numbering system clears the numbering system. A numbering system longer than
16 characters does not write. **Cancel** does not write. HTTP 400, 403, and 409
are not success and leave the previous numbering system.

**Set locale calendar** on an existing locale saves the calendar
only. The update sends `format.calendar` and does not send the
language string, label, description, enabled status, date/time patterns,
separators, currency fields, text direction, first day of week, measurement
system, default timezone, or numbering system, so those stay. The language
string is immutable. The new value shows only after that save succeeds. A
blank calendar clears the calendar. A calendar longer than
32 characters does not write. **Cancel** does not write. HTTP 400, 403, and 409
are not success and leave the previous calendar.

**Set locale fallback chain** on an existing locale saves the ordered
fallback chain only. The update sends `format.fallbackChain` and does not
send the language string, label, description, enabled status, or any other
format field, so those stay. The language string is immutable. The new chain
shows only after that save succeeds. Entries can be reordered; removing every
entry and saving clears the stored chain. Each entry must be a known locale;
the locale itself, an unknown locale, or a malformed code does not write.
**Cancel** does not write. HTTP 400, 403, 404, and 409 are not success and
leave the previous chain.

**Set locale enabled status** on an existing locale saves enabled status
only (`active` or `inactive`). The update does not send the language string,
label, description, or format profile, so those stay. The language string is
immutable. The new status shows only after that save succeeds. **Cancel**
does not write. HTTP 400, 403, and 409 are not success and leave the previous
status.

Admins can **create, update, and clear** a locale **format profile**
(`RXLOCALEFORMAT`: date/number/currency/text direction and related fields)
on the locale detail panel. Format save uses the same locale **Save** action
(no separate lock). Clearing the stored row is **uncheck Store format
profile** and **Save**.

Admins can also **view and replace** the singleton **auto-translation** set
(locale × content-type rows, plus workflow and community) from this chrome.

## Readback

The catalog table is a thin read: it lists language string, label, status,
base-locale flag, format-profile presence, and description from
`GET /services/locales` and carries no format-profile payload. Opening a row
loads the detail from `GET /services/locales/{idOrLang}` and shows the stored
language (read-only), the stored label, the stored description, the stored
status, the base-locale flag, and the numeric id. Packaged locales such as
en-us read back with zero writes: the row renders from the thin list and the
detail renders without creating, saving, or deleting anything. A locale
created through the shell (`POST /services/locales` with `languageString`
and `label`) reads back in the detail (label title, read-only language) and
as a new catalog row; removing it is
`DELETE /services/locales/{idOrLang}` (`200`/`204` on success), after which
the catalog no longer lists that language string.

## Product path — set a label

1. Open an existing locale. The committed label is shown under **Set
   locale label**.
2. Click **Set locale label**, edit the text, and click **Save label**.
   The request is `PUT /services/locales/{idOrLang}` with `label` only.
   Reload shows that label. The language string, description, enabled
   status, and format profile are unchanged.
3. A blank or whitespace label is not written. The same label is not
   written.
4. Click **Cancel** before save to keep the previous label. Cancel does
   not call the server.
5. HTTP 400, 403, and 409 do not show **Locale label saved** and do not
   replace the previous label.

## Product path — set a description

1. Open an existing locale. The committed description is shown under **Set
   locale description**.
2. Click **Set locale description**, edit the text, and click **Save
   description**. The request is `PUT /services/locales/{idOrLang}` with
   `description` only. Reload shows that description. The language string,
   label, enabled status, and format profile are unchanged.
3. A blank description clears the stored description. The same description is
   not written.
4. Click **Cancel** before save to keep the previous description. Cancel does
   not call the server.
5. HTTP 400, 403, and 409 do not show **Locale description saved** and do not
   replace the previous description.

## Product path — set a date pattern

1. Open an existing locale. The committed date pattern is shown under
   **Set locale date pattern**.
2. Click **Set locale date pattern**, edit the text, and click **Save date
   pattern**. The request is `PUT /services/locales/{idOrLang}` with
   `format.datePattern` only. Reload shows that pattern. The language
   string, label, description, enabled status, and other format fields
   (time pattern, separators, currency, text direction) are unchanged.
3. A blank date pattern clears the stored date pattern. The same pattern
   is not written.
4. Click **Cancel** before save to keep the previous pattern. Cancel does
   not call the server.
5. HTTP 400, 403, and 409 do not show **Locale date pattern saved** and do
   not replace the previous pattern.

## Product path — set a time pattern

1. Open an existing locale. The committed time pattern is shown under
   **Set locale time pattern**.
2. Click **Set locale time pattern**, edit the text, and click **Save time
   pattern**. The request is `PUT /services/locales/{idOrLang}` with
   `format.timePattern` only. Reload shows that pattern. The language
   string, label, description, enabled status, and other format fields
   (date pattern, separators, currency, text direction) are unchanged.
3. A blank time pattern clears the stored time pattern. The same pattern
   is not written.
4. Click **Cancel** before save to keep the previous pattern. Cancel does
   not call the server.
5. HTTP 400, 403, and 409 do not show **Locale time pattern saved** and do
   not replace the previous pattern.

## Product path — set a date-time pattern

1. Open an existing locale. The committed date-time pattern is shown under
   **Set locale date-time pattern**.
2. Click **Set locale date-time pattern**, edit the text, and click **Save
   date-time pattern**. The request is `PUT /services/locales/{idOrLang}`
   with `format.dateTimePattern` only. Reload shows that pattern. The
   language string, label, description, enabled status, and other format
   fields (date pattern, time pattern, separators, currency, text
   direction) are unchanged.
3. A blank date-time pattern clears the stored date-time pattern. The same
   pattern is not written.
4. Click **Cancel** before save to keep the previous pattern. Cancel does
   not call the server.
5. HTTP 400, 403, and 409 do not show **Locale date-time pattern saved**
   and do not replace the previous pattern.

## Product path — set a decimal separator

1. Open an existing locale. The committed decimal separator is shown under
   **Set locale decimal separator**.
2. Click **Set locale decimal separator**, edit the text, and click **Save
   decimal separator**. The request is `PUT /services/locales/{idOrLang}`
   with `format.decimalSep` only. Reload shows that separator. The language
   string, label, description, enabled status, date/time patterns, grouping
   separator, and other format fields are unchanged.
3. A blank decimal separator clears the stored decimal separator. The same
   separator is not written.
4. Click **Cancel** before save to keep the previous separator. Cancel does
   not call the server.
5. HTTP 400, 403, and 409 do not show **Locale decimal separator saved**
   and do not replace the previous separator.

## Product path — set a grouping separator

1. Open an existing locale. The committed grouping separator is shown under
   **Set locale grouping separator**.
2. Click **Set locale grouping separator**, edit the text, and click **Save
   grouping separator**. The request is `PUT /services/locales/{idOrLang}`
   with `format.groupingSep` only. Reload shows that separator. The language
   string, label, description, enabled status, date/time patterns, decimal
   separator, and other format fields are unchanged.
3. A blank grouping separator clears the stored grouping separator. The same
   separator is not written.
4. Click **Cancel** before save to keep the previous separator. Cancel does
   not call the server.
5. HTTP 400, 403, and 409 do not show **Locale grouping separator saved**
   and do not replace the previous separator.

## Product path — set a currency code

1. Open an existing locale. The committed currency code is shown under
   **Set locale currency code**.
2. Click **Set locale currency code**, edit the text, and click **Save
   currency code**. The request is `PUT /services/locales/{idOrLang}` with
   `format.currencyCode` only. Reload shows that code. The language string,
   label, description, enabled status, date/time patterns, decimal
   separator, grouping separator, and other format fields are unchanged.
3. A blank currency code clears the stored currency code. The same code is
   not written.
4. Click **Cancel** before save to keep the previous code. Cancel does
   not call the server.
5. HTTP 400, 403, and 409 do not show **Locale currency code saved** and do
   not replace the previous code.

## Product path — set a currency pattern

1. Open an existing locale. The committed currency pattern is shown under
   **Set locale currency pattern**.
2. Click **Set locale currency pattern**, edit the text, and click **Save
   currency pattern**. The request is `PUT /services/locales/{idOrLang}` with
   `format.currencyPattern` only. Reload shows that pattern. The language
   string, label, description, enabled status, date/time patterns, decimal
   separator, grouping separator, currency code, text direction, and other
   format fields are unchanged.
3. A blank currency pattern clears the stored currency pattern. The same
   pattern is not written.
4. Click **Cancel** before save to keep the previous pattern. Cancel does
   not call the server.
5. HTTP 400, 403, and 409 do not show **Locale currency pattern saved** and
   do not replace the previous pattern.

## Product path — set a text direction

1. Open an existing locale. The committed text direction is shown under
   **Set locale text direction**.
2. Click **Set locale text direction**, choose **ltr**, **rtl**, or blank,
   and click **Save text direction**. The request is
   `PUT /services/locales/{idOrLang}` with `format.textDir` only. Reload
   shows that direction. The language string, label, description, enabled
   status, date/time patterns, separators, currency fields, and other
   format fields are unchanged.
3. A blank text direction clears the stored text direction. The same
   direction is not written.
4. Click **Cancel** before save to keep the previous direction. Cancel does
   not call the server.
5. HTTP 400, 403, and 409 do not show **Locale text direction saved** and do
   not replace the previous direction.

## Product path — set a first day of week

1. Open an existing locale. The committed first day of week is shown under
   **Set locale first day of week**.
2. Click **Set locale first day of week**, enter **1** (Monday) through **7**
   (Sunday), and click **Save first day of week**. The request is
   `PUT /services/locales/{idOrLang}` with `format.firstDayOfWeek` only.
   Reload shows that value. The language string, label, description, enabled
   status, date/time patterns, separators, currency fields, text direction,
   and other format fields are unchanged.
3. A blank first day of week clears the stored first day of week. The same
   value is not written. Values outside 1–7 do not write.
4. Click **Cancel** before save to keep the previous first day of week. Cancel
   does not call the server.
5. HTTP 400, 403, and 409 do not show **Locale first day of week saved** and
   do not replace the previous first day of week.

## Product path — set enabled status

1. Open an existing locale. The committed status is shown under **Set
   locale enabled status**.
2. Click **Set locale enabled status**, choose **active** or **inactive**,
   and click **Save enabled status**. The request is
   `PUT /services/locales/{idOrLang}` with `status` only. Reload shows that
   status. The language string, label, description, and format profile are
   unchanged.
3. The same status is not written.
4. Click **Cancel** before save to keep the previous status. Cancel does
   not call the server.
5. HTTP 400, 403, and 409 do not show **Locale enabled status saved** and
   do not replace the previous status.

## Empty catalog

An empty catalog shows a named empty state (**No locales returned**) followed
by an actionable hint (**No locales yet — use New to create one**) and a
**New locale** button that opens the same create chrome as the catalog
header, so the first locale can be created without leaving the panel.

## Product path — create, save, delete

1. Sign in as **Admin** (write calls require the Admin role).
2. Open **Developer → Locales**, or deep-link
   `spa.jsp?entry=developer&section=locales`.
3. Click **New locale**. Create is a two-step wizard (shared
   create-wizard chrome, #7530): step **1. Language and label** takes the
   **language** string (for example `fr-ca`) and the **label** — **Continue**
   stays disabled until both are present and the language string is valid.
   Step **2. Details and create** hosts the optional **description**,
   **status** (`active` / `inactive`), **Base locale** / usable-for-content
   flags, and the **format profile** section, plus **Save**. **Cancel**
   (either step, or **Escape**) returns to the catalog and does not save.
   After a successful create, the language field is read-only.
4. Click **Save**. A duplicate language string is **409** and the editor shows
   that the locale already exists. A **409** whose server message names a
   design lock or remaining dependents shows that the locale is locked or
   has dependents instead. A non-Admin write is **403** and the editor shows
   that the Admin role is required.
5. Change the label (or description / status / base flag) and **Save** again.
6. To store a format profile, check **Store format profile**, fill date /
   time / number / currency / text-direction fields, and **Save**. GET then
   reports `hasFormatProfile=true` and the fields round-trip. Uncheck **Store
   format profile** and **Save** to **remove** the `RXLOCALEFORMAT` row.
   An invalid date/time/currency pattern is **400**.
7. Click **Delete** and confirm in the in-app dialog (not a browser prompt).
   **Cancel** closes the dialog without calling the server and the row stays.
   The catalog drops the row only after the delete succeeds.
   Delete of a missing locale is **404** and the editor shows that the locale
   was not found. A non-Admin delete is **403** (Admin role required).
   A design lock or remaining dependents is **409** (locked or has
   dependents); the detail stays open so the row can be retried later.

The singleton **auto-translation** set (locale × content-type rows) is Admin
**GET/PUT** `/services/locales/auto-translations`. **GET** returns every
existing `PSX_AUTOTRANSLATION` row (not an empty list when rows exist).
**PUT** replaces the full set; empty `[]` **clears** all rows. A design lock
held by **another** user is **409** (not **500**). A leftover lock from the
same Admin after a failed save is taken over so a retry can succeed.

## Product path — auto-translation set

1. Sign in as **Admin** (auto-translation GET/PUT require the Admin role).
2. Open **Developer → Locales**, or deep-link
   `spa.jsp?entry=developer&section=locales`.
3. Click **Auto-translations**. The table lists current locale × content-type
   rows (workflow and community on each row).
4. Click **Add row** and choose a locale, content type, workflow, and
   community (or type names that exist in the CMS). Remove a row with
   **Remove**. Duplicate locale × content-type rows cannot be saved
   (**400**).
5. Click **Save auto-translations**. Save **replaces the full set**. An empty
   table (remove every row, then save) **clears** all auto-translation rows.
6. Unknown locale or content type is **400** and the editor shows the error.
   A design lock held by another user is **409**.

## Product path — auto-translation rows for one locale

1. Sign in as **Admin** and open **Developer → Locales**.
2. Open one locale. Below the format sections, **Set auto-translations for
   this locale** lists only that locale's rows (the locale column is fixed).
3. Click **Add row** and choose a content type, workflow, and community.
   Click **Save locale auto-translations**. Save **replaces only this
   locale's rows**, merged with every other locale's untouched rows.
4. Remove every row and save to **clear only this locale**. The other
   locales' rows stay.
5. An unknown content type is **400** and the section shows the error
   without a success notice. A design lock held by another user is **409**.
6. This save never calls the locale `PUT`: language string, label,
   description, enabled status, and the format profile stay exactly as
   stored.

## Product path — fallback chain for one locale

1. Sign in as **Admin** and open **Developer → Locales**.
2. Open one locale. Below the auto-translations section, **Set locale
   fallback chain** lists that locale's stored ordered chain (empty when
   none is stored).
3. Click **Set locale fallback chain**, type a known locale code (for
   example `en-us`), and click **Add**. Use the arrow buttons to reorder
   and **×** to remove entries. Click **Save fallback chain**. The request
   is `PUT /services/locales/{idOrLang}` with `format.fallbackChain` only.
   Reload shows that chain. The language string, label, description,
   enabled status, and every other format field are unchanged.
4. Remove every entry and save to **clear only this locale's chain**. The
   other locales' chains stay. (Clears are sent blank-only on the wire
   because nested empty arrays do not survive every JSON provider; the
   server normalizes them back to empty before storing.)
5. A malformed code or the locale's own code is rejected before any write.
   An unknown locale is **400** and the section shows the error without a
   success notice. An unknown locale id is **404**. **Cancel** does not
   write.

## Home dashboard gadgets

**Home → Gadgets** tiles (Activity, Workflow status, Traffic, Blogs, Form
Tracker, Comments, Cookie Consent, SEO Audit, Google Setup, Membership,
Reports, and the rest of the dashboard catalog) render their titles,
loading and empty states, form labels, and error fallbacks through the
product TMX catalog (`perc.ui.dashboard.*` / `perc.ui.gadgets.*` keys), so
gadget chrome follows the session locale the same way the rest of Home
does. When a key has no translation for the session locale yet, the gadget
shows the English source segment until translators backfill that locale —
this is the same regional → base → en-us fallback the format profiles use.

The Java-served gadget registry (`gadget-catalog.json`, consumed through
`GadgetRegistry`) carries the same TMX `nameKey` per gadget id that the
Home catalog resolves, so both registries agree on the localized name per
locale. The served `name` stays the English fallback: existing consumers
that read `name`/`group` see no wire change, and new consumers should
resolve `nameKey` through the TMX catalog instead of displaying `name`
directly.

## Limits

- Language string is immutable after create (REST `PUT` rejects a change).
- Format profiles are keyed by language string (not locale id). Runtime UI
  may still resolve date/number formats via regional → base → en-us defaults
  when no exact row is stored.
- Auto-translation save is a full replace of the singleton set via
  GET/PUT `/services/locales/auto-translations` (not a per-row PATCH). Empty
  list clears. There is no TMX bulk translate in this chrome.
- The per-locale editor in each locale detail merges client-side: only the
  open locale's rows are replaced or cleared; other locales' rows and the
  locale's own language, label, description, status, and format fields stay.
- The fallback chain is stored per locale on the format profile
  (`RXLOCALEFORMAT.FALLBACKCHAIN`, comma-separated codes). An empty list
  clears the stored chain. Runtime format resolution still uses regional →
  base → en-us defaults.
- Wire note: clears are sent blank-only (`[""]`) because the CXF JSON
  provider drops nested empty arrays (a bare `[]` would arrive as omitted
  and preserve the chain). Single-element chains may arrive unwrapped as a
  scalar string; the server accepts both shapes.

## REST

The chrome calls:

| Action | Request |
|--------|---------|
| List | `GET /services/locales` (`?contentUsableOnly=true` lists translation targets only) |
| Set usable for content | `PUT /services/locales/{idOrLang}` (`contentUsable` only; language, label, description, enabled status, and format are omitted and stay) |
| Load | `GET /services/locales/{idOrLang}` |
| Create | `POST /services/locales` (`languageString` and `label` required) |
| Save | `PUT /services/locales/{idOrLang}` (language immutable; optional `format` / `hasFormatProfile`) |
| Set label | `PUT /services/locales/{idOrLang}` (`label` only; a blank or whitespace value is not a write; language, description, enabled status, and format are omitted and stay) |
| Set description | `PUT /services/locales/{idOrLang}` (`description` only; a blank value clears; language, label, enabled status, and format are omitted and stay) |
| Set date pattern | `PUT /services/locales/{idOrLang}` (`format.datePattern` only; a blank value clears; language, label, description, enabled status, and other format fields are omitted and stay) |
| Set time pattern | `PUT /services/locales/{idOrLang}` (`format.timePattern` only; a blank value clears; language, label, description, enabled status, and other format fields are omitted and stay) |
| Set date-time pattern | `PUT /services/locales/{idOrLang}` (`format.dateTimePattern` only; a blank value clears; language, label, description, enabled status, and other format fields are omitted and stay) |
| Set decimal separator | `PUT /services/locales/{idOrLang}` (`format.decimalSep` only; a blank value clears; language, label, description, enabled status, date/time patterns, grouping separator, and other format fields are omitted and stay) |
| Set grouping separator | `PUT /services/locales/{idOrLang}` (`format.groupingSep` only; a blank value clears; language, label, description, enabled status, date/time patterns, decimal separator, and other format fields are omitted and stay) |
| Set currency code | `PUT /services/locales/{idOrLang}` (`format.currencyCode` only; a blank value clears; language, label, description, enabled status, date/time patterns, separators, and other format fields are omitted and stay) |
| Set currency pattern | `PUT /services/locales/{idOrLang}` (`format.currencyPattern` only; a blank value clears; language, label, description, enabled status, date/time patterns, separators, currency code, text direction, and other format fields are omitted and stay) |
| Set text direction | `PUT /services/locales/{idOrLang}` (`format.textDir` only; `ltr`, `rtl`, or a blank value that clears; language, label, description, enabled status, date/time patterns, separators, currency fields, and other format fields are omitted and stay) |
| Set first day of week | `PUT /services/locales/{idOrLang}` (`format.firstDayOfWeek` only; 1=Monday through 7=Sunday, or a blank / JSON-null value that clears; values outside 1–7 do not write; language, label, description, enabled status, date/time patterns, separators, currency fields, text direction, and other format fields are omitted and stay) |
| Set enabled status | `PUT /services/locales/{idOrLang}` (`status` only; `active` or `inactive`; language, label, description, and format are omitted and stay) |
| Delete | `DELETE /services/locales/{idOrLang}` (`204` on success) |
| Auto-translation list | `GET /services/locales/auto-translations` |
| Auto-translation replace | `PUT /services/locales/auto-translations` (empty `[]` clears) |
| Set one locale's auto-translations | `PUT /services/locales/auto-translations` with the open locale's edited rows merged ahead of every other locale's untouched rows; an empty edit clears only that locale; locale fields are omitted and stay |
| Set fallback chain | `PUT /services/locales/{idOrLang}` (`format.fallbackChain` only; an empty chain clears — send blank-only `[""]` because nested empty arrays do not survive every JSON provider; each entry must be a known locale; language, label, description, enabled status, and other format fields are omitted and stay) |

Integrator notes: [REST API — Locales](id:developer-rest).
