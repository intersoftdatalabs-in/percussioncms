---
id: admin-developer-system-def
title: Developer System Def
description: Save, add, and delete content-editor system fields, edit control properties and field rule expressions, persist stylesheet and redirect associations with conditional rules, and manage application-flow redirects from Developer System definition chrome
version: "8.2"
order: 44
tags: [admin, developer, system-def]
---

# Developer System Def

**Developer → System definition** lists global content-editor system fields
(name, data type, occurrence, required, searchable, read-only). Admins can
**save** property patches on existing fields (searchable, occurrence /
required, and the full field-properties set), **add** or **delete** a system
field, **view/save control properties** for a selected field, **view/save field
rule expressions**, **view/save command-handler stylesheet associations**, and
**view/save application-flow redirects**. Stylesheet and redirect handlers also
expose **expandable conditional tables** for rule-based stylesheets and redirects
(add, edit, reorder, remove). Writes use a
**request lock that is released on save** (there is no separate Lock / Unlock
toolbar).

## Product path — save, add, delete

1. Sign in as **Admin** (write calls require the Admin role).
2. Open **Developer → System definition**, or deep-link
   `spa.jsp?entry=developer&section=system-def`.
3. To **add** a field, enter a **name** (letter, then letters, digits, or
   underscore; no spaces). Optional: data type (defaults to `text`), searchable,
   required, **label**, **control**, and **storage size**.
   **Add field** stays disabled until the name is valid.
4. Click **Add field**. A duplicate name is **409** and the panel shows that
   the field already exists. An invalid name is **400**. If another designer
   holds the system-definition lock, save/add/delete is **409**. Omitted label
   defaults to `name:` and omitted control to `sys_EditBox`.
5. To **save** field properties, change **Searchable** or **Occurrence** on a
   catalog row or edit the selected field in **Field properties** (CD-16
   parity): **label**, **control**, **default value**, **mime type mode** /
   **mime type value**, **mnemonic** (one ALT key character), **error label**,
   **show in preview**, **show clear field for binary**, and the full-text
   search flags (**include in multi-field query** / **visible to global
   query**, **enable search transformation**, **tokenize search content**), then
   click **Save fields**. The request lock is acquired and released on that
   save; omitted properties stay unchanged and reload reads them back.
   **Storage size** is display-only on an existing field (set at creation;
   changing it is **400**). Blank label or control, mnemonics longer than one
   character, a non-default mime type mode without a value, or a changed
   storage size return **400**. Data type and read-only stay display-only.
6. To **save control properties**, select a field in **Control property
   values**, change at least one parameter value (or add a name/value pair),
   and click **Save control properties**. GET does not require a lock. PUT
   acquires the system-definition lock and **releases** it on save. Non-Admin
   callers receive **403**. Unknown field names are **404**.
7. To **save stylesheets**, edit a command-handler **href** in **Stylesheets**
   (or add a handler name + `file:../sys_resources/stylesheets/*.xsl` /
   `file:../rx_resources/stylesheets/*.xsl` href) and click **Save
   stylesheets**. **Remove** drops that handler (Workbench clear). At least one
   handler must remain (**400** if the set would be empty). Click the
   **Conditionals (N)** toggle on a handler to expand its conditional table:
   each conditional row has its own stylesheet href and one or more
   **variable / operator / value** clauses joined by **AND** or **OR**. Use
   **Add clause**, **Add conditional**, **Move up**, **Move down**, and
   **Remove** to edit the rule expression and order; conditional rows require
   a valid `file:../sys_resources/stylesheets/*.xsl` or
   `file:../rx_resources/stylesheets/*.xsl` href and at least one clause with
   a variable and operator. Unchanged conditionals stay as stored; edits are
   saved with the handler. GET does not require a lock. PUT acquires the
   system-definition lock and **releases** it on save. Non-Admin callers
   receive **403**. Invalid href, handler name, conditional href, or rule
   clause is **400**.
8. To **save application flow**, edit a command-handler **redirect href** in
   **Application flow** (relative `../sys_*` or `../rx_*` CMS app path ending
   in `.html` / `.xml` / `.jsp`, or empty to keep an empty default path) and
   click **Save application flow**. **Remove** drops that handler. At least one
   handler must remain (**400** if the set would be empty). Expand
   **Conditionals (N)** on a handler for the same editable conditional table
   (each row has a relative redirect href and variable/operator/value clauses;
   add, edit, reorder with Move up/Move down, and remove). GET does not require
   a lock. PUT acquires the system-definition lock and **releases** it on save.
   Non-Admin callers receive **403**. Invalid href, handler name, conditional
   href, or rule clause is **400**. Extra `..`, absolute paths, and `http(s)`
   URLs are **400**.
9. To edit **field rule expressions**, pick a field in **Field rule expressions**
   and edit one expression per line for **validation**, **visibility**,
   **apply when**, **input translation**, and **output translation**. Use the
   **Read-only (editability)** row controls to add, edit, reorder, or remove
   rules (`ref:` is rejected there and on visibility). Click **Save field rules**
   to write `PUT /services/systemdef/fields/{fieldName}/ruleExpressions`; the
   request lock is released on save. The rule shape is shared with content types
   (`ContentTypeFieldRuleExpressions`); omitted `applyWhen` / `readOnlyRules`
   preserve stored values and empty lists clear them.
10. Click **Delete** on a row and confirm in the in-app dialog (not a
    browser prompt). The catalog no longer lists that
    field. System-mandatory and system-internal fields cannot be deleted
    (**400**).

## Limits

- Shared field groups are a separate catalog (**Developer → Shared fields**).
- There is no persistent design-session lock UI; each write holds the lock only
  for that request.

## REST

The chrome calls:

| Action | Request |
|--------|---------|
| Load | `GET /services/systemdef` |
| Save properties | `PUT /services/systemdef` (patch existing `fields[]`: searchable, occurrence / required, and field properties — omitted properties stay unchanged; null or empty `fields` leaves the catalog unchanged) |
| Add field | `POST /services/systemdef/fields` (`name` required; optional `dataType`, `searchable`, occurrence / required, `label`, `control`, `storageSize`, `defaultValue`, `mimeTypeMode`, `mimeTypeValue`, `mnemonic`, `errorLabel`, `showInPreview`, `showClearBinary`, and FTS flags) |
| Delete field | `DELETE /services/systemdef/fields/{fieldName}` (`204` on success) |
| Load control properties | `GET /services/systemdef/fields/{fieldName}/controlProperties` (no lock) |
| Save control properties | `PUT /services/systemdef/fields/{fieldName}/controlProperties` (request lock released on save; wrap root `SystemDefControlProperties`) |
| Load field rule expressions | `GET /services/systemdef/fields/{fieldName}/ruleExpressions` (no lock; shared rule DTO `ContentTypeFieldRuleExpressions`; empty `validation`/`visibility`/`inputTranslation`/`outputTranslation`/`applyWhen`/`readOnlyRules` mean none) |
| Save field rule expressions | `PUT /services/systemdef/fields/{fieldName}/ruleExpressions` (request lock released on save; wrap root `ContentTypeFieldRuleExpressions`; four lists required, empty clears; `applyWhen` / `readOnlyRules` omitted preserve, empty clears; `type=reference` rejected on visibility/read-only) |
| Load stylesheets | `GET /services/systemdef/stylesheets` (no lock; handlers include default `href` and conditional entries with `href` + `conditions[]`) |
| Save stylesheets | `PUT /services/systemdef/stylesheets` (request lock released on save; wrap root `SystemDefStylesheets`; full replace of handlers; per handler, omitted `conditionals` are preserved and a provided list including `[]` replaces them) |
| Load application flow | `GET /services/systemdef/applicationFlow` (no lock; handlers include default `href` and conditional entries with `href` + `conditions[]`) |
| Save application flow | `PUT /services/systemdef/applicationFlow` (request lock released on save; wrap root `SystemDefApplicationFlow`; full replace of handlers; per handler, omitted `conditionals` are preserved and a provided list including `[]` replaces them) |

Integrator notes: [REST API — System definition](id:developer-rest).
