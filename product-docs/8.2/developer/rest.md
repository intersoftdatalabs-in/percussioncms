---
id: developer-rest
title: REST API
description: Public REST API orientation for Percussion CMS 8.2
version: "8.2"
order: 51
tags: [developer, rest]
---

# REST API

Percussion CMS exposes a public **REST** surface for product integrations and modern UI clients.

## Module layout

| Module | Responsibility |
|--------|----------------|
| **`rest`** | JAX-RS resources, wire DTOs, `IXxxAdaptor` interfaces, OpenAPI generation inputs |
| **`projects/sitemanage`** | Thin `com.percussion.apibridge` implementations of those interfaces |
| **`system`** | Core services, objectstore, assembly, design backends |

Do **not** reverse the dependency: `rest` never depends on `sitemanage`.

## OpenAPI / exploration

- OpenAPI artifacts are generated from JAX-RS annotations (see `modules/perc-openapi-generator-plugin`).
- A Swagger UI webapp module packages interactive exploration for supported deployments.
  Its viewer bundles are self-hosted from the npm `swagger-ui-dist` package at
  build time, so `/openapi` works without third-party CDN access.
- The legacy Swagger-UI 2.x viewer at `/Rhythmyx/cm/api` is retired (vendored
  swagger-era libraries removed); use the `/openapi` webapp for interactive
  exploration.

Prefer the generated contract as the integration source of truth rather than reverse-engineering
UI traffic alone.

## Auth and clients

- REST calls require the authentication mode configured for the server (session/cookie or token
  patterns depending on surface and deployment).
- Treat credentials and tokens as secrets; never commit them to Git or product-docs examples.

### CSRF posture for `/services` and `/rest`

- OWASP CSRFGuard is mapped but validates effectively nothing on API paths:
  `Owasp.CsrfGuard.properties` runs reversed mode with zero `protected.*`
  entries and explicitly unprotects `%servletContext%/services/*`,
  `%servletContext%/rest/*`, and `%servletContext%/Rhythmyx/*`. Verified live:
  an authenticated mutating POST without any CSRF token reaches the resource
  (rejected at DTO binding, not with 403).
- The CSRF barrier is the session cookie (`JSESSIONID …; SameSite=Strict`,
  so browsers block cross-site cookie rides) plus same-origin `fetch` and
  container session auth. The SPA sends `OWASP-CSRFTOKEN` on every request,
  but the server does not check it on these paths.
- Owner decision 2026-12-01 (#6127): posture accepted — do **not** add
  `protected.*` entries without first auditing and fixing every legacy
  caller that omits tokens (DCE, webmgt, DTS callers).

## Page layout and style overrides (author-authorized)

The full `PagesResource` page document operations (`GET /pages/{id}`,
`GET /pages/by-path/{pagepath}`, `PUT /pages/by-path/{pagepath}`) remain
administrator-only. Similarly, the visual editor's Layout and Style panels
use the scoped override pair instead of the full-page endpoints. Regular
percPage authors with page edit assignment use the scoped override pair too:

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/rest/pages/{id}/layout-style-overrides` | Load page body regions and head content for Layout/Style editing |
| `PUT` | `/rest/pages/{id}/layout-style-overrides` | Apply only body regions and/or head content to the current page document |

### Authorization and checkouts

- Read/write require **page edit permission** (assignee or admin workflow
  assignment on the page, mirroring the itemmanagement field-save gate). Other
  callers receive `403`, and unknown pages receive `404`.
- A `PUT` while another user holds the page checkout returns `409` conflict.
  A checkout held by the caller is preserved; if the save had to check the page
  out, it is checked back in afterwards.

### Request / response shape

The wire type is `PageLayoutStyleOverrides` with `id`, `name`, `siteName`,
`folderPath`, `templateName`, `body` (same `Region`/`Widget` shape as
`Page.body`), and `head` (the same value as `Page.code.head`; the page CSS
override block lives here).

- At least one of `body` or `head` must be present on `PUT` (`400` otherwise).
- A `null` `body` or `head` leaves that portion unchanged; an empty `head`
  string clears the page head content.
- The server merges into the current page document server-side: only regions and
  head are applied, and all other page metadata (name, folder, template, SEO,
  calendar, workflow, timestamps) is preserved.
- Locked template regions are re-enforced server-side (`editable=false` in the
  response) and are never modified by an override save; the parent Page
  Template is untouched.
- Widget `name`, `description`, `properties`, and `cssProperties` (rows of
  `name` plus the JSON-encoded `valueJson`, mirroring the template layout
  editor) and the region `cssClass` are applied on save only inside unlocked
  regions. A null property list leaves the stored values unchanged; an empty
  list clears them. Blank or duplicate property names and non-JSON values are
  rejected, and locked template regions ignore all of these fields. A saved
  unlocked-region `cssClass` is added to the region wrapper's `class`
  attribute in preview and published markup; locked template regions render
  their template markup unchanged. Only `cssClass` tokens made of letters,
  digits, `-` and `_` are applied — any other token is ignored.

## Pages (`/rest/pages`)

Full page document and page lifecycle operations (`PagesResource`) are exposed
under `/rest/pages` and produce `application/json` unless noted otherwise. The
full page document operations (`GET /pages/{id}`, `GET /pages/by-path/{pagepath}`,
`PUT /pages/by-path/{pagepath}`) remain administrator-only; the scoped
layout/style pairs above and the widget-asset operations below instead require
page edit permission. Prefer the generated OpenAPI schema as the integration
source of truth.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/rest/pages/{id}` | Load the full page document by id (`Page` wire type, including region editability flags) |
| `GET` | `/rest/pages/by-path/{pagepath}` | Load a page by site, folder path, and page name; `{pagepath}` is the site-to-page path (URL-decode) |
| `PUT` | `/rest/pages/by-path/{pagepath}` | Create or update the page document at that path from a `Page` body; omit `id` when creating, and do not try to change the template or page name here (use rename / change-template) |
| `GET` | `/rest/pages/{id}/layout-style-overrides` | Author-scoped override load described in [Page layout and style overrides](#page-layout-and-style-overrides-author-authorized) above |
| `PUT` | `/rest/pages/{id}/layout-style-overrides` | Author-scoped override save described above |
| `POST` | `/rest/pages/{id}/widgets/{widgetId}/asset/promote` | Copy a widget's local asset to a shared asset at the requested name/folder and re-point the widget at the shared copy (page edit permission required) |
| `POST` | `/rest/pages/{id}/widgets/{widgetId}/asset/detach` | Copy a widget's shared asset to a new local asset and re-point only this widget at the copy; the shared original is left untouched (page edit permission required) |
| `GET` | `/rest/pages/{id}/widgets/{widgetId}/asset/usage` | List the pages and templates referencing the widget's asset (its site impact) before editing a shared asset (page edit permission required) |
| `POST` | `/rest/pages/rename/{pagepath}/{name}` | Rename/move the page at `{pagepath}` to the new page name |
| `DELETE` | `/rest/pages/by-path/{pagepath}` | Delete the page at that site/folder/page path (returns a `Status` body) |
| `POST` | `/rest/pages/approve-all/{folderPath}` | Approve every non-archived page in the folder subtree, overriding checkouts; the `Status` message reports the count approved |
| `POST` | `/rest/pages/submit-all/{folderPath}` | Submit every page in the folder subtree to Review, overriding checkouts; the `Status` message reports the count submitted |
| `POST` | `/rest/pages/archive-all/{folderPath}` | Archive every page in the folder subtree, overriding checkouts; the `Status` message reports the count archived |
| `POST` | `/rest/pages/change-template` | Change the template of the page posted in the `Page` body |
| `GET` | `/rest/pages/reports/all-pages/{siteFolderPath}` | CSV download (`application/octet-stream`, attachment) listing all pages under the site folder path |

### Pages status codes

| Status | Typical meaning |
|--------|-----------------|
| `200` | Load / create / update / lifecycle success |
| `400` | Invalid page or widget id, missing promote/detach fields (`widgetType`, and for promote `name`/`folderPath`), or a `PUT` override with neither `body` nor `head` |
| `403` | Caller lacks page edit permission (layout-style overrides and widget asset operations) |
| `404` | Page, widget, or asset not found; report path not found |
| `409` | Page checked out by another user, promote of an asset that is not local, promote target already exists, or detach of an asset that is not shared |
| `500` | Unexpected server failure |

Path mismatches on the by-path operations (the body's name, folder path, or
site differing from the path segments) are rejected instead of being silently
applied to a different page.

## Users (`/rest/users`)

User administration operations (`UsersResource`) are exposed under
`/rest/users` and produce `application/json`. User names in the path are
URL-decoded by the server.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/rest/users/{userName}` | Load one user by user name (`User` wire type) |
| `PUT` | `/rest/users/{userName}` | Create or update the user named in the path from the `User` body; returns the resulting user |
| `DELETE` | `/rest/users/{userName}` | Delete the named user and return a `Status` body. For a directory-based user only the link to the directory is removed; the remote directory account is not deleted |
| `GET` | `/rest/users/list/{pattern}` | List matching user names (a JSON array of strings). Use `%` as the wildcard, URL-encoded as `%25` |
| `GET` | `/rest/users/directory/status` | Check the Active Directory / LDAP connection status (`Status` body; a body code of `404` means no directory connection is configured) |
| `GET` | `/rest/users/directory/list/{pattern}` | Search external-directory users by name pattern (at most 200 results); check the directory status first. URL-encode `%` as `%25` |

For `DELETE`, `GET /directory/status`, and the list endpoints, read the
returned `Status` body code/message rather than relying on the HTTP status
alone: the resource reports outcomes such as `404` Not Found and `500` inside
the body. Unknown users on the load endpoint return HTTP `404`.

## Workbench-replacement APIs

Developer-module (Workbench replacement) endpoints should map design operations through clean REST
+ adaptors to the same design/system capabilities classic tools used — not ad-hoc sitemanage
endpoints chosen only because they “look REST.” See repository
`docs/developer-module/workbench-rest-and-qa-modes.md` for the engineering contract.

## Keywords (design catalog)

Keyword definitions (Workbench **Keywords** / content design) are exposed under `/services/keywords`.
The REST layer is a thin contract over the content **design** web service (`IPSContentDesignWs`) —
create, update, and delete use the same design locks and session identity classic tools use.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/keywords?includeChoices=false\|true` | List keyword definitions; optionally embed choices |
| `GET` | `/services/keywords/{idOrValue}` | Load one keyword by uuid (or numeric id) **or** by value/label (choices included) |
| `POST` | `/services/keywords` | Create a keyword (`label` required, must be unique); optional description, sequence, choices |
| `PUT` | `/services/keywords/{id}` | Update label / description / sequence / choices by uuid |
| `DELETE` | `/services/keywords/{id}` | Delete keyword and its choices by uuid (`204` on success) |

### Request / response shape

JSON objects use the `Keyword` wire type (fields include `guid`, `label`, `value`, `description`,
`sequence`, and `choices` with `label` / `value` / `description` / `sequence`). Prefer the
generated OpenAPI schema as the integration source of truth. On GET, `choices` is a JSON array
when the keyword has several choices. A keyword with exactly one choice is often a single JSON
object rather than a one-element array (JAXB/Jackson). Clients must accept both. POST and PUT
should send `choices` as an array.

POST and PUT JSON use a `Keyword` root (JAXB/Jackson root wrap). A flat
`{ "label": "..." }` body fails with unexpected element `label`.

Example create body:

```json
{
  "Keyword": {
    "label": "Priority",
    "description": "Item priority",
    "sequence": 1,
    "choices": [
      { "label": "High", "value": "high", "sequence": 1 },
      { "label": "Low", "value": "low", "sequence": 2 }
    ]
  }
}
```

### Status codes and authorization

| Status | Typical meaning |
|--------|-----------------|
| `200` | List / get / create / update success |
| `204` | Delete success |
| `400` | Invalid input (missing label, duplicate label, invalid id) |
| `404` | Keyword not found |
| `500` | Design service or server failure |
| `503` | Keywords adaptor not configured (deployment miswire) |

- Callers must be authenticated; write operations require a request session and user identity for
  the design web service (same pattern as other design catalog writes).
- Design ACL / design-session rules of the underlying content design service still apply — REST does
  not introduce a separate admin-only bypass.

### Integrator notes

- After create/update the server reloads the keyword so the response includes the assigned `guid`
  and normalized choices.
- Prefer uuid (or the `guid` string form) for update/delete; value/label lookup on `GET` is for
  convenience in tooling.
- The Developer SPA Keyword editor uses these endpoints; integrators can call the same surface
  without the UI.

### Add one choice

**Developer → Keywords** adds one choice with the existing `PUT /services/keywords/{id}`
(the same update used to save a label, description, or sequence). The body is wrapped as
`Keyword`. It keeps the stored keyword `label`, `description`, and `sequence`, and sends
`choices` as the previous choices plus the one new choice (`label`, `value`, and the next
`sequence`). The new choice
is shown only when that update succeeds and the response still contains every previous choice
plus that one new choice. A blank label is not sent. Cancel is not a request. A choice whose
label or value matches an existing choice (ignoring case; a blank value is compared as the
label) is not sent, so it does not add a second row. HTTP **400**, **403**, and **409** are
errors: the editor keeps the previous choices and does not apply a choice list from the error
body. Create, label or description save, and delete stay on this resource and are unchanged.

### Remove one choice

**Developer → Keywords** removes one choice with the existing `PUT /services/keywords/{id}`
(the same update used to add a choice or to save a label, description, or sequence). The
body is wrapped as `Keyword`. It keeps the stored keyword `label`, `description`, and
`sequence`, and sends `choices` as the previous choices without that one choice. The
removed choice disappears only when that update succeeds and the response lists exactly
the remaining choices. Cancel is not a request. HTTP **400**, **403**, and **409** are
errors: the editor keeps the previous choices and does not apply a choice list from the
error body. Removing the last choice sends `"choices": []`. That clears the list and does
not delete the keyword (`DELETE /services/keywords/{id}` is a separate action). Add,
label or description save, and delete stay on this resource and are unchanged.

### Change one choice label

**Developer → Keywords** changes the label of one choice with the existing
`PUT /services/keywords/{id}` (the same update used to add or remove a choice).
The body is wrapped as `Keyword`. It keeps the stored keyword `label`,
`description`, and `sequence`, and sends `choices` as the previous choices with
that one choice's `label` replaced. The choice `value`, `description`, and
`sequence` stay, and the other choices stay. The new label is shown only when
that update succeeds and the response lists the same choices with that label.
A blank label is not sent. Cancel is not a request. The same label is not a
request. A label that matches another choice (ignoring case) is not sent, so
that other choice is not replaced. HTTP **400**, **403**, and **409** are
errors: the editor keeps the previous label and does not apply a choice list
from the error body. Add, remove, and delete stay on this resource and are
unchanged.

### Change one choice value

**Developer → Keywords** changes the value of one choice with the existing
`PUT /services/keywords/{id}` (the same update used to add or remove a choice,
or to change a choice label). The body is wrapped as `Keyword`. It keeps the
stored keyword `label`, `description`, and `sequence`, and sends `choices` as
the previous choices with that one choice's `value` replaced. The choice
`label`, `description`, and `sequence` stay, and the other choices stay. The
new value is shown only when that update succeeds and the response lists the
same choices with that value. Cancel is not a request. The same value is not
a request. A blank value is the choice label (the same rule as add). A blank
value that already means the label is not a request. A value that matches
another choice (ignoring case; a blank value on that other choice is compared
as its label) is not sent, so that other choice is not replaced. HTTP **400**,
**403**, and **409** are errors: the editor keeps the previous value and does
not apply a choice list from the error body. Add, remove, label change, and
delete stay on this resource and are unchanged.

### Set one choice description

**Developer → Keywords** sets the description of one choice with the existing
`PUT /services/keywords/{id}` (the same update used to add or remove a choice,
or to change a choice label or value). The body is wrapped as `Keyword`. It
keeps the stored keyword `label`, `description`, and `sequence`, and sends
`choices` as the previous choices with that one choice's `description`
replaced. The choice `label`, `value`, and `sequence` stay, and the other
choices stay. The choice description is the `description` field on that choice,
not the keyword `description`. The new description is shown only when that
update succeeds and the response lists the same choices with that description.
Cancel is not a request. The same description is not a request. A blank
description is not sent, so it does not clear a stored choice description.
Clearing a stored description is the separate confirm action below, not a
blank value in this form. HTTP **400**, **403**, and **409** are errors: the
editor keeps the previous description and does not apply a choice list from
the error body. Add, remove, label change, value change, and delete stay on
this resource and are unchanged.

### Clear one choice description

**Developer → Keywords** clears the description of one choice with the existing
`PUT /services/keywords/{id}` after confirm (the same update used to set a
choice description). The body is wrapped as `Keyword`. It keeps the stored
keyword `label`, `description`, and `sequence`, and sends `choices` as the
previous choices with that one choice's `description` set to an empty string.
The choice `label`, `value`, and `sequence` stay, and the other choices stay.
The choice description is the `description` field on that choice, not the
keyword `description`. The description is empty only when that update succeeds
and the response lists the same choices with an empty description. Cancel is
not a request. Confirm when the description is already empty is not a request.
The **Change description** action still does not send a blank description.
HTTP **400**, **403**, and **409** are errors: the editor keeps the previous
description and does not apply a choice list from the error body. Add, remove,
label change, value change, description change, sequence change, and delete
stay on this resource and are unchanged.

### Change one choice sequence

**Developer → Keywords** changes the sequence of one choice with the existing
`PUT /services/keywords/{id}` (the same update used to add or remove a choice,
or to change a choice label, value, or description). The body is wrapped as
`Keyword`. It keeps the stored keyword `label`, `description`, and `sequence`,
and sends `choices` as the previous choices with that one choice's `sequence`
replaced. The choice `label`, `value`, and `description` stay, and the other
choices stay. The choice sequence is the `sequence` field on that choice, not
the keyword `sequence`. The new sequence is shown only when that update
succeeds and the response lists the same choices with that sequence. Cancel
is not a request. The same sequence is not a request. A blank sequence is not
sent. A value that is not a whole number from 0 through 2147483647 (a
fraction, a negative number, or a larger number) is not sent. The same
sequence may be used on another choice. HTTP **400**, **403**, and **409**
are errors: the editor keeps the previous sequence and does not apply a
choice list from the error body. Add, remove, label change, value change,
description change, description clear, and delete stay on this resource and
are unchanged.

### Set the keyword description

**Developer → Keywords** sets the keyword description with the existing
`PUT /services/keywords/{id}` (the same update used to add or remove a
choice, or to change a choice label, value, description, or sequence).
The body is wrapped as `Keyword`. It keeps the stored keyword `label`
and `sequence`, and sends `description`. It omits `choices`, so stored
choices stay. An empty `choices` array is a different request: that
clears the choice list. The keyword description is the `description`
field on the keyword, not the `description` field on a choice. The new
description is shown only when that update succeeds and the response
keeps the same label, sequence, and choices with that description. A
blank description is sent as `""` and clears the keyword description.
Cancel is not a request. The same description is not a request. HTTP
**400**, **403**, and **409** are errors: the editor keeps the previous
description and does not apply a choice list from the error body. Add,
remove, choice label, value, description, sequence, and delete stay on
this resource and are unchanged.

### Change the keyword label

**Developer → Keywords** changes the keyword label with the existing
`PUT /services/keywords/{id}` (the same update used to add or remove a
choice, or to set the keyword description). The body is wrapped as
`Keyword`. It keeps the stored keyword `description` and `sequence`, and
sends `label`. It omits `choices`, so stored choices stay. An empty
`choices` array is a different request: that clears the choice list. The
keyword label is the `label` field on the keyword, not the `label` field
on a choice. The new label is shown only when that update succeeds and
the response keeps the same description, sequence, and choices with that
label. A blank or whitespace label is not sent. Cancel is not a request.
The same label is not a request. HTTP **400**, **403**, and **409** are
errors: the editor keeps the previous label and does not apply a choice
list from the error body. Add, remove, choice label, value, description,
sequence, keyword description, and delete stay on this resource and are
unchanged.

### Change the keyword sequence

**Developer → Keywords** changes the keyword sequence with the existing
`PUT /services/keywords/{id}` (the same update used to add or remove a
choice, or to change the keyword label or description). The body is wrapped
as `Keyword`. It keeps the stored keyword `label` and `description`, and
sends `sequence`. It omits `choices`, so stored choices stay. An empty
`choices` array is a different request: that clears the choice list. The
keyword sequence is the `sequence` field on the keyword, not the `sequence`
field on a choice. The new sequence is shown only when that update succeeds
and the response keeps the same label, description, and choices with that
sequence. A blank sequence is not sent. A value that is not a whole number
from 0 through 2147483647 (a fraction, a negative number, or a larger
number) is not sent. Cancel is not a request. The same sequence is not a
request. HTTP **400**, **403**, and **409** are errors: the editor keeps
the previous sequence and does not apply a choice list from the error body.
Add, remove, choice label, value, description, sequence, keyword label,
keyword description, and delete stay on this resource and are unchanged.

## Locales (design catalog)

CMS locale definitions (Workbench **Locales** / content design) are exposed under `/services/locales`.
The REST layer is a thin contract over the content **design** web service (`IPSContentDesignWs`) —
create, update, and delete use the same design locks and session identity classic tools use (CD-18
write). The singleton **auto-translation set** (locale × content-type rows) is Admin GET/PUT
`/services/locales/auto-translations` (`loadTranslationSettings` / `saveTranslationSettings`, held
design lock released on save).

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/locales` | List CMS locales (language string, label, status, base flag, content-usable flag). `?contentUsableOnly=true` restricts to translation targets (active, content-usable locales only) |
| `GET` | `/services/locales/{idOrLang}` | Load one locale by language string (e.g. `en-us`) or numeric locale id |
| `POST` | `/services/locales` | **Admin.** Create a locale (`languageString` and `label` required; optional description, status, `baseLocale`, format profile) |
| `PUT` | `/services/locales/{idOrLang}` | **Admin.** Update label / description / status / `baseLocale` / `contentUsable` and optional format profile. `languageString` is immutable |
| `DELETE` | `/services/locales/{idOrLang}` | **Admin.** Delete a locale (`204` on success) |
| `GET` | `/services/locales/auto-translations` | **Admin.** Load the singleton auto-translation set (locale × content type, plus workflow and community). Returns every existing `PSX_AUTOTRANSLATION` row (not an empty list when rows exist). |
| `PUT` | `/services/locales/auto-translations` | **Admin.** Replace the auto-translation set. Empty list (`[]`) **clears** all rows. Same-user leftover design locks are stolen so a retry after a failed save can succeed; another user's lock is **409** (not **500**). |

### Request / response shape

JSON objects use the `LocaleDetail` / `LocaleSummary` wire types (fields include `id`,
`languageString`, `label`, `description`, `status` (`active` / `inactive`), `baseLocale`,
`hasFormatProfile`, optional `format`, and structured `designGaps[]` on detail — code
`LOC_FORMAT_CHAIN_RUNTIME_ONLY` reports that the format resolution chain is runtime-only). Auto-translation rows use
`AutoTranslationRow` (`locale`, `contentTypeId` / `contentTypeName`, `workflowId` / `workflowName`,
`communityId` / `communityName`). PUT accepts **name or id** for content type, workflow, and
community. Prefer the generated OpenAPI schema as the integration source of truth.

POST/PUT JSON is wrapped under a `LocaleDetail` root (JAXB/Jackson UNWRAP_ROOT_VALUE). A flat
`{ "label": "..." }` body fails with unexpected element `label`.

Example create body:

```json
{
  "LocaleDetail": {
    "languageString": "fr-ca",
    "label": "French (Canada)",
    "description": "Canadian French",
    "status": "active",
    "baseLocale": false
  }
}
```

Example auto-translation PUT body (JSON array; empty `[]` clears the set):

```json
[
  {
    "locale": "fr-fr",
    "contentTypeName": "percPage",
    "workflowName": "Default Workflow",
    "communityName": "Default"
  }
]
```

### Status codes and authorization

| Status | Typical meaning |
|--------|-----------------|
| `200` | List / get / create / update / auto-translation GET/PUT success |
| `204` | Delete success |
| `400` | Invalid input (missing language string or label, invalid status, immutable language change, invalid format pattern, unknown auto-translation locale or content type, duplicate locale/content-type row) |
| `403` | Caller is not Admin, or the request has no session/user for the design session |
| `404` | Locale not found |
| `409` | Duplicate language string, design lock held by another user, remaining dependents, or auto-translation set lock conflict |
| `500` | Design service or server failure |
| `503` | Locales or auto-translations adaptor not configured (deployment miswire) |

- Callers must be authenticated. Locale **GET** is a catalog read. Locale **write** and **auto-translation
  GET/PUT** require the **Admin** role and (for writes) a request session and user identity for the
  design web service (same pattern as shared fields / content-type design writes).
- Create/update load or create the locale with a **held design lock** and release it on save. Auto-translation
  PUT uses the same pattern (`loadTranslationSettings` with lock, `saveTranslationSettings` with
  release). There is no separate lock/unlock REST pair on this catalog (unlike content types).
- Format-profile (`RXLOCALEFORMAT`) create/update/clear is on the same locale POST/PUT.
  Send `hasFormatProfile=true` and `format` to persist a row keyed by BCP-47 language
  string (not `LOCALEID`). Send `hasFormatProfile=false` to **delete** the row. Omit both
  `format` and `hasFormatProfile` to leave an existing row unchanged (Jackson null vs
  missing). Invalid date/time/currency patterns are **400**. Non-Admin is **403**. Unknown
  locale is **404**. GET round-trips `hasFormatProfile` and format fields.
  Auto-translation configuration is **GET/PUT** `/services/locales/auto-translations`.
  The Developer **Locales** SPA chrome uses that GET/PUT surface to view and replace the
  set (add/remove locale × content-type rows; empty list clears).

### Integrator notes

- After create/update the server reloads the locale so the response includes the assigned `id` and
  current format-profile flag and exact `format` row when stored.
- Prefer language string or numeric id for update/delete. Language string is the catalog key and
  cannot be renamed via PUT.
- Deleting a locale that still has dependents is **409** (`ignoreDependencies=false`).
- Auto-translation PUT is a full replace of the singleton set. GET after PUT returns the persisted
  rows (names filled from the locale, content-type, workflow, and community catalogs). Duplicate
  locale/content-type pairs in the request are **400**.
- The Developer SPA Locales editor uses these endpoints for locale CRUD, format-profile
  write, and auto-translation set replace; integrators can call the same surface without the UI.

## User preferences

Stored per-user preferences live under `/services/preferences` (same resource under the
`/Rhythmyx/services` context-path prefix when the CMS is reached that way).

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/preferences/` | All stored preferences for the current user |
| `GET` | `/services/preferences/{name}` | One named preference (for example `perc_profile_gravatar_email`) |
| `PUT` | `/services/preferences/` | Save one preference (`UserPreference` Jackson root) |

An **unset** catalog or named preference is a successful empty result, not a missing resource:

| Status | Meaning |
|--------|---------|
| `200` | List (possibly empty) or named preference. When the name is not stored, the body is a `UserPreference` with that `name` and an empty `value` |
| `500` | Unexpected server failure |

Do **not** treat empty store as `404`. Product Profile loads the Gravatar override from
`GET /services/preferences/` (the list), not `GET /services/preferences/perc_profile_gravatar_email`.
Explorer chrome does not probe the named preference. A blank list entry (or no entry) means
“use the account default.” Clients that still send `GET /preferences/{name}` should accept
`200` + empty `value` as unset — do not treat that 200 as a stored email.

## Sites (catalog)

| Operation | Path | Notes |
|-----------|------|--------|
| List | `GET /services/sites` | All CMS Sites (traditional, page-based, Virtual). JSON is a Jackson root wrap `{ "SiteList": [ { "name", "description", "baseUrl", … } ] }` or a bare array — **not** `{ "empty": false }`. Each entry includes a plain string `name` when the Site has one. |
| Detail | `GET /services/sites/{nameOrId}` | Site detail including `virtual.*` when configured |
| Create | `POST /services/sites` | Admin. Body Jackson wrap `{ "Site": { "name", "description?", "baseUrl?" } }`. Name required, unique, letters/digits/space/hyphen/underscore, max 50, start with a letter. Duplicate name is **409**. Same action as **Developer → Sites → New site**. |
| Update | `PUT /services/sites/{nameOrId}` | Admin. Updates description and `baseUrl` (body `name` must match the path). A mismatched body name is **400** — use Rename, not this PUT. Optional `workflowName` sets the workflow on the site folder (`sys_workflowid`). The name must already exist; an unknown workflow is **400** and the site row is not saved. **403** when the caller is not Admin. **404** when the site or its folder is missing. Omit `workflowName` to leave the association unchanged. GET detail returns the saved `workflowName`. Same action as **Developer → Sites** detail: choose **Workflow**, then Save. Transition editing and full site publish stay outside this surface. |
| Rename | `POST /services/sites/{nameOrId}/rename` | Admin. Body Jackson wrap `{ "RenameSiteRequest": { "name" } }`. Persists the new site name (folder, navigation title, and related site records). Does not copy the site. Blank or illegal names are **400**; non-admin is **403**; an existing site or site folder name is **409**. Same action as Content Explorer **Content → Rename Site**. |
| Delete | `DELETE /services/sites/{nameOrId}` | Admin. Removes the publishing site definition. Same action as **Developer → Sites** detail Delete (confirm dialog). |
| Add navigation section | `POST /sitemanage/section/create` | Admin. Same `CreateSiteSection` body Navigation uses. **Developer → Sites** detail sends name + parent; the client derives the URL segment and landing-page file and uses a site (or read-only library) template. Invalid names stay in the panel (no POST). **400** and **403** stay on the panel. **Cancel** does not post. Sites with `managedNavigation` false, and Virtual Sites, are read-only here. Reorder and delete are not this operation. |
| Section landing template | `GET /sitemanage/section/landingTemplate/{id}` and `POST /sitemanage/section/landingTemplate` | Admin. **Developer → Sites** detail reads and saves the landing-page template for one regular or blog section (including the site root). POST body is `{ "SectionLandingTemplate": { "sectionId", "templateId" } }`. The section folder property `sectionLandingTemplate` is saved, and the current page `TEMPLATEID` column is updated when that row exists. The page item is not loaded. A blank template is **400**. A missing section or landing page is **404**. **403** stays on the panel. **Cancel** does not post. Saving the template already assigned does not post. |
| Blog section authoring | `GET /sitemanage/section/blogs/{siteName}`, `GET /sitemanage/section/blogPosts/{id}`, `POST /sitemanage/section/updateBlog` | Admin. Navigation **Create blog section** posts `POST /sitemanage/section/create` with `CreateSiteSection` (`sectionType=blog`, `templateId` blog index with the Blog List widget, `blogPostTemplateId` blog post with the Blog Post widget, `copyTemplates=true`); the server clones both templates, binds the `blogPostTemplate` and `blogIndexTemplate` folder properties, and saves the navon `no_type=blog`. `GET /blogs/{siteName}` returns `SiteBlogProperties` rows (`id`, `title`, `description`, `blogPostTemplateId`, `path`). `GET /blogPosts/{id}` returns `SiteBlogPosts` (`blogTitle`, `blogSectionPath`, `blogPostTemplateId`, `posts`) for blog-typed or regular section navons. `POST /updateBlog` body `{ "SiteBlogProperties": { "id", "title", "description", "blogPostTemplateId" } }` updates the navon display title, the landing page link title/summary, and the folder `blogPostTemplate` binding; blank id/title/template, a non-blog section, or a missing post template is **400**. **Cancel** / **Escape** do not post. |
| Delete navigation section | `DELETE /sitemanage/section/{id}` | Admin. **Developer → Sites** detail **Confirm** deletes that one regular or blog section (not the site root, an external link, or a section link). **Cancel** does not call DELETE. **403** and **409** stay on the panel and the section remains. After a successful delete, reload no longer lists that section. |
| Delete external navigation link | `DELETE /sitemanage/section/{id}` | Admin. Same delete as a section, limited in **Developer → Sites** to one `externallink`. **Confirm** removes that link. **Cancel** does not call DELETE. A section or blog id is refused and is not deleted. **403** and **409** stay on the panel and do not claim success. After a successful delete, reload no longer lists that link. |
| Add external navigation link | `POST /sitemanage/section/createExternalLinkSection` | Admin. Body Jackson wrap `{ "CreateExternalLinkSection": { "linkTitle", "externalUrl", "folderPath", "sectionType": "externallink", "target" } }`. **Developer → Sites** detail sends title, URL, window target (`_self`, `_blank`, `_top`, or `_parent`), and parent. Empty title or URL stays on the form (no POST). **Cancel** does not post. **400**, **403**, and **409** stay on the form and do not claim success. After a successful create, the link title appears in the site navigation list. Deleting that link is the separate external-link delete action. Sites with `managedNavigation` false, and Virtual Sites, are read-only here. |
| Edit external navigation link | `POST /sitemanage/section/updateExternalLink/{sectionId}` | Admin. Same `CreateExternalLinkSection` body as create. **Developer → Sites** detail loads one existing external link and saves a new http(s) URL and optional window target. The link title is kept. An empty or non-http(s) URL stays on the form (no POST). **Cancel** restores the loaded URL and does not post. **400**, **403**, and **409** stay on the form and do not claim success. After a successful save, reload lists that URL next to the link title. |
| Reorder navigation section | `POST /sitemanage/section/move` | Admin. **Developer → Sites** detail **Move up** / **Move down** posts `MoveSiteSection` for one non-root regular or blog section, same parent, neighboring `targetIndex`. **Cancel** does not post. The site root is not offered. **403** and **409** stay on the panel and do not claim success. After a successful move, reload lists the new sibling order. |
| Reparent navigation section | `POST /sitemanage/section/move` | Admin. **Developer → Sites** detail **Move under parent** posts the same `MoveSiteSection` for one non-root regular or blog section with a **different** `targetId` and `targetIndex` `0` (first child of that parent). **Cancel**, the current parent, and the site root do not post. The section itself and its children are not offered as the new parent. **403**, **409**, and **404** stay on the panel. After a successful move, reload lists the section under the new parent. |

| Virtual properties | `GET` / `PUT /services/sites/{nameOrId}/virtual` | Virtual Site source bag. PUT JSON is `{ "VirtualSiteProperties": { "sourceKind", "rootPath", "remoteUrl", "branch", "configFile", "siteKey" } }` (Jackson/JAXB root wrap). Allow-listed `sourceKind`: `git-filesystem`, `csv-filesystem`, `sql-database`, `http-json`, `object-storage`, `rss-atom`, `icalendar`, `sitemap-xml`, `robots-txt`, `llms-txt`, `openapi-yaml`, `asyncapi-yaml`, `graphql-sdl`, `json-schema` (GET round-trips the kind after PUT). `json-schema` persist is a local JSON Schema fixture only (leftover `virtual.remoteUrl`, credentials, cloud URL `rootPath`, and `jsonschema.url` are **400**; no live HTTP schema fetch). Developer Sites can save and GET-roundtrip **JSON Schema** (`sourceKind=json-schema`) with a portable-safe local `rootPath`, then **Build Virtual Site**, **Preview assembled site**, and **Publish Virtual Site**. REST **Publish** (`POST …/virtual/publish`) copies assembled HTML to `IPSSite.root` after a local JSON Schema Build (leftover `virtual.remoteUrl`, credentials, cloud URL `rootPath`, `jsonschema.url`, and remote `$ref`/`$id` HTTP are **400**; no live HTTP schema fetch; missing assemble is **400** and does not invent pages). REST **Build** (`POST …/virtual/build`) writes HTML from that local `schema.json` / `jsonschema.file` fixture (`pagesWritten > 0`; leftover `virtual.remoteUrl`, credentials, cloud `rootPath`, `jsonschema.url`, and remote `$ref`/`$id` HTTP are **400**; no live HTTP schema fetch). REST **Preview** (`GET …/virtual/preview`) streams last-build local HTML (`available=true`; missing build is `available=false` HTTP 200). `graphql-sdl` persist is a local GraphQL SDL fixture only (leftover `virtual.remoteUrl`, credentials, cloud URL `rootPath`, and `graphql.url` are **400**; no live GraphQL HTTP or introspection). Developer Sites can save and GET-roundtrip **GraphQL SDL** (`sourceKind=graphql-sdl`) with a portable-safe local `rootPath`, then **Build Virtual Site**, **Preview assembled site**, and **Publish Virtual Site**. REST **Publish** (`POST …/virtual/publish`) copies assembled HTML to `IPSSite.root` after a local GraphQL SDL Build (leftover `virtual.remoteUrl`, credentials, cloud URL `rootPath`, and `graphql.url` are **400**; no live GraphQL HTTP; missing assemble is **400** and does not invent pages). REST **Build** (`POST …/virtual/build`) writes HTML from that local `schema.graphql` / `graphql.file` fixture (`pagesWritten > 0`; leftover `virtual.remoteUrl`, credentials, cloud `rootPath`, and `graphql.url` are **400**; no live GraphQL HTTP). REST **Preview** (`GET …/virtual/preview`) streams last-build local HTML (`available=true`; missing build is `available=false` HTTP 200). `asyncapi-yaml` persist is a local AsyncAPI 2/3 YAML fixture only (leftover `virtual.remoteUrl`, credentials, and cloud URL `rootPath` are **400**; no live spec fetch). Developer Sites can save and GET-roundtrip **AsyncAPI YAML** (`sourceKind=asyncapi-yaml`) with a portable-safe local `rootPath`. REST **Build** (`POST …/virtual/build`) writes HTML from that local `asyncapi.yaml` / `asyncapi.file` fixture (`pagesWritten > 0`; leftover `virtual.remoteUrl`, credentials, and cloud `rootPath` are **400**; no live spec fetch). REST **Preview** (`GET …/virtual/preview`) streams last-build local HTML (`available=true`; missing build is `available=false` HTTP 200). REST **Publish** (`POST …/virtual/publish`) copies assembled HTML to `IPSSite.root` after a local AsyncAPI YAML Build (leftover `virtual.remoteUrl`, credentials, and cloud URL `rootPath` are **400**; no live spec fetch; missing assemble is **400** and does not invent pages). `openapi-yaml` persist is a local OpenAPI 3 YAML fixture only (leftover `virtual.remoteUrl`, credentials, and cloud URL `rootPath` are **400**; no live spec fetch). Developer Sites can save and GET-roundtrip **OpenAPI YAML** (`sourceKind=openapi-yaml`) with a portable-safe local `rootPath`, then **Build Virtual Site**, **Preview assembled site**, and **Publish Virtual Site**. REST **Publish** (`POST …/virtual/publish`) copies assembled HTML to `IPSSite.root` after a local OpenAPI YAML Build (leftover `virtual.remoteUrl`, credentials, and cloud URL `rootPath` are **400**; no live spec fetch; missing assemble is **400** and does not invent pages). REST **Build** (`POST …/virtual/build`) writes HTML from that local `openapi.yaml` / `openapi.file` fixture (`pagesWritten > 0`; leftover `virtual.remoteUrl`, credentials, and cloud `rootPath` are **400**; no live spec fetch). REST **Preview** (`GET …/virtual/preview`) streams last-build local HTML (`available=true`; missing build is `available=false` HTTP 200; leftover `virtual.remoteUrl` and credentials are **400**; no live spec fetch). `llms-txt` persist is a local llms.txt fixture only (leftover `virtual.remoteUrl`, credentials, and cloud URL `rootPath` are **400**; no live HTTP fetch). Developer Sites can save and GET-roundtrip **llms.txt** (`sourceKind=llms-txt`) with a portable-safe local `rootPath`, then **Build Virtual Site**, **Preview assembled site**, and **Publish Virtual Site**. REST **Publish** (`POST …/virtual/publish`) copies assembled HTML to `IPSSite.root` after a local llms.txt Build (leftover `virtual.remoteUrl`, credentials, and cloud URL `rootPath` are **400**; no live HTTP fetch; missing assemble is **400** and does not invent pages). REST **Build** (`POST …/virtual/build`) writes HTML from that local `llms.txt` / `llms.file` fixture (`pagesWritten > 0`; leftover `virtual.remoteUrl`, credentials, and cloud `rootPath` are **400**; no live HTTP fetch). REST **Preview** (`GET …/virtual/preview`) streams last-build local HTML (`available=true`; missing build is `available=false` HTTP 200; leftover `virtual.remoteUrl` and credentials are **400**; no live HTTP fetch). `robots-txt` persist is a local robots.txt fixture only (leftover `virtual.remoteUrl`, credentials, and cloud URL `rootPath` are **400**; no live crawl). Developer Sites can save and GET-roundtrip **Robots.txt** (`sourceKind=robots-txt`) with a portable-safe local `rootPath`, then **Build Virtual Site**, **Preview assembled site**, and **Publish Virtual Site**. REST **Publish** (`POST …/virtual/publish`) copies assembled HTML to `IPSSite.root` after a local robots.txt Build (leftover `virtual.remoteUrl`, credentials, and cloud URL `rootPath` are **400**; no live crawl; missing assemble is **400** and does not invent pages). REST **Build** (`POST …/virtual/build`) writes HTML from that local `robots.txt` / `robots.file` fixture (`pagesWritten > 0`; leftover `virtual.remoteUrl`, credentials, and cloud `rootPath` are **400**; no live crawl). REST **Preview** (`GET …/virtual/preview`) streams last-build local HTML (`available=true`; missing build is `available=false` HTTP 200; leftover `virtual.remoteUrl` and credentials are **400**; no live crawl). `sitemap-xml` persist is a local sitemap.xml fixture only (leftover `virtual.remoteUrl`, credentials, and cloud URL `rootPath` are **400**; no live crawl). REST **Build** (`POST …/virtual/build`) writes HTML from that local `sitemap.xml` / `sitemap.file` fixture (`pagesWritten > 0`; leftover `virtual.remoteUrl`, credentials, and cloud `rootPath` are **400**; no live crawl). REST **Preview** (`GET …/virtual/preview`) streams last-build local HTML (`available=true`; missing build is `available=false` HTTP 200; leftover `virtual.remoteUrl` and credentials are **400**; no live crawl). REST **Publish** (`POST …/virtual/publish`) copies assembled HTML to `IPSSite.root` after a local sitemap.xml Build (leftover `virtual.remoteUrl`, credentials, and cloud URL `rootPath` are **400**; no live crawl). Developer Sites can **Build Virtual Site**, **Preview assembled site**, and **Publish Virtual Site** for `sitemap-xml` after save (last-build local HTML; missing build stays unavailable). SPI/CLI assemble remains `PSVirtualSiteBuildMain … sitemap-xml`. JDBC URL/user/query for `sql-database` live in `_config.yaml` under `rootPath` (in-memory H2 `jdbc:h2:mem:` only; never send passwords on this envelope). `http-json` catalog URL/file live in `_config.yaml` (`http.url` / `http.file` or default `pages.json`); REST persists a portable-safe `rootPath` JSON fixture (no remaining `..`). `object-storage` persists a portable-safe local `rootPath` (cloud URLs and credential properties are **400**; no AWS/IAM/secrets). `rss-atom` persists a portable-safe local `rootPath` (local/loopback only; leftover `virtual.remoteUrl`, credentials, and cloud URL `rootPath` are **400**; no live feed credentials). `icalendar` persists a portable-safe local `rootPath` (local RFC 5545 `.ics` fixture only; leftover `virtual.remoteUrl`, credentials, and cloud URL `rootPath` are **400**; no CalDAV). REST **Build** (`POST …/virtual/build`) writes HTML from that local `calendar.ics` / `icalendar.file` fixture (`pagesWritten > 0`). REST **Preview** streams last-build HTML (`available=true`; missing build is `available=false` HTTP 200). REST **Publish** copies assembled HTML to `IPSSite.root`. Developer Sites can save `icalendar` and then **Build Virtual Site**, **Preview assembled site**, and **Publish Virtual Site**. Unknown kinds and `csv-filesystem` / `sql-database` / `http-json` / `object-storage` / `rss-atom` / `icalendar` / `sitemap-xml` / `robots-txt` / `llms-txt` / `openapi-yaml` / `asyncapi-yaml` + `remoteUrl` return **400** (no secrets on this envelope). A flat `{ "sourceKind": … }` body returns **400** unexpected element `sourceKind`. Optional `remoteUrl` + `branch` clone/fetch before Git Build; omit `remoteUrl` to keep a stored remote; send `""` to clear. Developer Sites can save `http-json` and then **Build Virtual Site**, **Preview assembled site**, and **Publish Virtual Site**. Developer Sites can save `object-storage` (GET round-trips the kind) and then **Build Virtual Site**, **Preview assembled site**, and **Publish Virtual Site**. REST **Publish** (`POST …/virtual/publish`) copies assembled HTML to `IPSSite.root` for a local object-key `rootPath` (`virtual.remoteUrl` is **400**) and for `rss-atom` (local RSS/Atom fixture; leftover `virtual.remoteUrl` and credentials are **400**). REST Preview streams last-build HTML after REST or in-product Build, including `object-storage`, `rss-atom`, and `icalendar`. |
| Virtual build | `POST /services/sites/{nameOrId}/virtual/build` | Admin-only; `git-filesystem`, `csv-filesystem`, `sql-database`, `http-json`, `object-storage`, `rss-atom`, `icalendar`, `sitemap-xml`, `robots-txt`, `llms-txt`, `openapi-yaml`, `asyncapi-yaml`, `graphql-sdl`, or `json-schema`. Git fetches `remoteUrl` when set; CSV reads a local CSV tree (`rootPath`; optional `_config.yaml`); SQL reads required `_config.yaml` `sql:` mapping (in-memory H2 `jdbc:h2:mem:` only; Oracle/MySQL/SQL Server URLs **400**). HTTP JSON reads a local JSON fixture or loopback catalog from required `_config.yaml` (`http.url` / `http.file` / default `pages.json`); `virtual.remoteUrl` is **400**. Object-storage reads a local object-key bucket (`rootPath`; required `_config.yaml`; optional `objects.keys`); `virtual.remoteUrl` is **400** (no cloud URLs or credentials). `rss-atom` reads a local RSS 2.0 / Atom fixture (`feed.xml` / `atom.xml` or `_config.yaml` `rss.file`; `rss.url` loopback only); leftover `virtual.remoteUrl`, credentials, and cloud `rootPath` are **400** (no live remote feeds). `icalendar` reads a local RFC 5545 fixture (`calendar.ics` or `_config.yaml` `icalendar.file`); leftover `virtual.remoteUrl`, credentials, and cloud `rootPath` are **400** (no CalDAV). `sitemap-xml` reads a local sitemap.xml fixture (`sitemap.xml` or `_config.yaml` `sitemap.file`; urlset of portable files under `rootPath`); leftover `virtual.remoteUrl`, credentials, and cloud `rootPath` are **400** (no live crawl). `robots-txt` reads a local robots.txt fixture (`robots.txt` or `_config.yaml` `robots.file`); leftover `virtual.remoteUrl`, credentials, and cloud `rootPath` are **400** (no live crawl). `llms-txt` reads a local llms.txt fixture (`llms.txt` or `_config.yaml` `llms.file`); leftover `virtual.remoteUrl`, credentials, and cloud `rootPath` are **400** (no live HTTP fetch). `openapi-yaml` reads a local OpenAPI 3 YAML fixture (`openapi.yaml` or `_config.yaml` `openapi.file`); leftover `virtual.remoteUrl`, credentials, and cloud `rootPath` are **400** (no live spec fetch). `asyncapi-yaml` reads a local AsyncAPI 2/3 YAML fixture (`asyncapi.yaml` or `_config.yaml` `asyncapi.file`); leftover `virtual.remoteUrl`, credentials, and cloud `rootPath` are **400** (no live spec fetch). `graphql-sdl` reads a local GraphQL SDL fixture (`schema.graphql` or `_config.yaml` `graphql.file`); leftover `virtual.remoteUrl`, credentials, cloud `rootPath`, and `graphql.url` are **400** (no live GraphQL HTTP or introspection). `json-schema` reads a local JSON Schema fixture (`schema.json` or `_config.yaml` `jsonschema.file`); leftover `virtual.remoteUrl`, credentials, cloud `rootPath`, `jsonschema.url`, and remote `$ref`/`$id` HTTP are **400** (no live HTTP schema fetch). Each Build re-reads the current fixture and `_config.yaml` (no JVM restart; no file watchers). A second Admin `POST …/virtual/build` after an in-process Path/Files edit of `sitemap.xml` loc/lastmod, `sitemap.file`, or referenced page Markdown returns `pagesWritten > 0` HTML that reflects the **current** file (no Jetty restart). Same action as **Developer → Sites → Build Virtual Site** after save for Git, CSV, SQL, HTTP JSON, Object storage, RSS / Atom, iCalendar, Sitemap XML, Robots.txt, llms.txt, OpenAPI YAML, AsyncAPI YAML, GraphQL SDL, and JSON Schema. Unknown `sourceKind` is **400**. |
| Virtual preview status | `GET /services/sites/{nameOrId}/virtual/preview` | Admin-only; last-build availability for `git-filesystem`, `csv-filesystem`, `sql-database`, `http-json`, `object-storage`, `rss-atom`, `icalendar`, `sitemap-xml`, `robots-txt`, `llms-txt`, `openapi-yaml`, `asyncapi-yaml`, `graphql-sdl`, and `json-schema` (not git-only). After a successful Build, `http-json`, SQL, `object-storage`, `rss-atom`, `icalendar`, `sitemap-xml`, `robots-txt`, `llms-txt`, `openapi-yaml`, `asyncapi-yaml`, `graphql-sdl`, and `json-schema` return `available=true` + `homePath`. `rss-atom` is a local RSS 2.0 / Atom fixture or loopback feed (no live remote feeds). `icalendar` is a local RFC 5545 `calendar.ics` fixture (no CalDAV). `sitemap-xml` is last-build local HTML only (`sitemap.xml` / `sitemap.file`; leftover `virtual.remoteUrl` and credentials are **400**; no live crawl). `robots-txt` is last-build local HTML only (`robots.txt` / `robots.file`; leftover `virtual.remoteUrl` and credentials are **400**; no live crawl). `llms-txt` is last-build local HTML only (`llms.txt` / `llms.file`; leftover `virtual.remoteUrl` and credentials are **400**; no live HTTP fetch). `openapi-yaml` is last-build local HTML only (`openapi.yaml` / `openapi.file`; leftover `virtual.remoteUrl` and credentials are **400**; no live spec fetch). `asyncapi-yaml` is last-build local HTML only (`asyncapi.yaml` / `asyncapi.file`; leftover `virtual.remoteUrl` and credentials are **400**; no live spec fetch). `graphql-sdl` is last-build local HTML only (`schema.graphql` / `graphql.file`; leftover `virtual.remoteUrl`, credentials, cloud `rootPath`, and `graphql.url` are **400**; no live GraphQL HTTP). `json-schema` is last-build local HTML only (`schema.json` / `jsonschema.file`; leftover `virtual.remoteUrl`, credentials, cloud `rootPath`, `jsonschema.url`, and remote `$ref`/`$id` HTTP are **400**; no live HTTP schema fetch). Developer Sites **Preview assembled site** uses this last-build status for `rss-atom`, `icalendar`, `sitemap-xml`, `robots-txt`, `llms-txt`, `openapi-yaml`, `asyncapi-yaml`, `graphql-sdl`, and `json-schema` after Build (missing build stays unavailable). Missing build → `available=false` (HTTP 200). Repository / unknown `sourceKind` → 400. CLI assemble is previewable only at the default output root (no last-output pointer). |
| Virtual preview file | `GET /services/sites/{nameOrId}/virtual/preview/{relPath}` | Admin-only; assembled file stream from last output (`git-filesystem`, `csv-filesystem`, `sql-database`, `http-json`, `object-storage`, `rss-atom`, `icalendar`, `sitemap-xml`, `robots-txt`, `llms-txt`, `openapi-yaml`, `asyncapi-yaml`, `graphql-sdl`, `json-schema`). `sitemap-xml`, `robots-txt`, `llms-txt`, `openapi-yaml`, `asyncapi-yaml`, `graphql-sdl`, and `json-schema` are last-build local HTML only (no live crawl, HTTP fetch, GraphQL introspection, or HTTP schema fetch). Traversal (`../`) or file over 20 MB → 400; missing file → 404 (not 500) |
| Virtual publish | `POST /services/sites/{nameOrId}/virtual/publish` | Admin-only; `git-filesystem`, `csv-filesystem`, `sql-database` (in-memory H2 `jdbc:h2:mem:` only; Oracle/MySQL/SQL Server **400**), `http-json` (local JSON fixture or loopback catalog; catalog URL/file stay in `_config.yaml`; `virtual.remoteUrl` is **400**; no secrets on the envelope), `object-storage` (portable-safe local object-key `rootPath`; no cloud URLs, IAM, or access keys; leftover `virtual.remoteUrl` is **400**), `rss-atom` (local RSS 2.0 / Atom fixture or loopback feed; `feed.xml` / `atom.xml` or `_config.yaml` `rss.file`; leftover `virtual.remoteUrl` and credentials are **400**; no live feeds), `icalendar` (local RFC 5545 `calendar.ics` / `icalendar.file`; leftover `virtual.remoteUrl` and credentials are **400**; no CalDAV), `sitemap-xml` (local `sitemap.xml` / `sitemap.file`; leftover `virtual.remoteUrl`, credentials, and cloud URL `rootPath` are **400**; no live crawl), or `robots-txt` (local `robots.txt` / `robots.file`; leftover `virtual.remoteUrl`, credentials, and cloud URL `rootPath` are **400**; no live crawl; missing assemble is **400** and does not invent pages), or `llms-txt` (local `llms.txt` / `llms.file`; leftover `virtual.remoteUrl`, credentials, and cloud URL `rootPath` are **400**; no live HTTP fetch; missing assemble is **400** and does not invent pages), or `openapi-yaml` (local `openapi.yaml` / `openapi.file`; leftover `virtual.remoteUrl`, credentials, and cloud URL `rootPath` are **400**; no live spec fetch; missing assemble is **400** and does not invent pages), or `asyncapi-yaml` (local `asyncapi.yaml` / `asyncapi.file`; leftover `virtual.remoteUrl`, credentials, and cloud URL `rootPath` are **400**; no live spec fetch; missing assemble is **400** and does not invent pages), or `graphql-sdl` (local `schema.graphql` / `graphql.file`; leftover `virtual.remoteUrl`, credentials, cloud URL `rootPath`, and `graphql.url` are **400**; no live GraphQL HTTP; missing assemble is **400** and does not invent pages), or `json-schema` (local `schema.json` / `jsonschema.file`; leftover `virtual.remoteUrl`, credentials, cloud URL `rootPath`, `jsonschema.url`, and remote `$ref`/`$id` HTTP are **400**; no live HTTP schema fetch; missing assemble is **400** and does not invent pages). Builds then copies assembled files to the Site filesystem root (`IPSSite.root`). No `outputRoot` body. Same action as **Developer → Sites → Publish Virtual Site** for Git, CSV, SQL, HTTP JSON, Object storage, RSS / Atom, iCalendar, Sitemap XML, Robots.txt, llms.txt, OpenAPI YAML, AsyncAPI YAML, GraphQL SDL, and JSON Schema after Build. Sitemap XML, Robots.txt, llms.txt, OpenAPI YAML, AsyncAPI YAML, GraphQL SDL, and JSON Schema copy last-build local HTML (leftover remoteUrl/credentials/`graphql.url`/`jsonschema.url` fail closed; no live crawl, HTTP fetch, GraphQL introspection, or HTTP schema fetch). Repository / unknown kinds are **400**. |

An HTTP 200 list with Site entries must bind in **Developer → Sites**. Empty catalog chrome
appears only when this list **and** the sitemanage `GET /sitemanage/site/` `SiteSummary` fallback
are both empty. See [Sites & content structure](id:admin-sites).

## Templates (design catalog)

Assembly templates used by the [Design SPA](id:admin-design-templates) are exposed under
`/services/templates`.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/templates` | List template summaries (label, name, id, description) |
| `GET` | `/services/templates/{idOrName}` | Design detail (source, bindings, slots, associated content types, assembler, `assemblyUrl`, `styleSheet`, `variant`, `templateType`, `outputFormat`, `aaType`, `mimeType`, `charset`, `locationPrefix`, `locationSuffix`, `publishWhen`, `globalTemplateUsage`, `globalTemplate`, `designGaps`) |
| `GET` | `/services/templates/{idOrName}/export` | **Admin.** AS-08 export: Workbench-equivalent design XML (no lock steal). Import is not on this path |
| `PUT` | `/services/templates/{idOrName}` | **Admin.** Update label, description, templateSource, assembler, legacy variant `assemblyUrl` / `styleSheet`, `templateType`, `outputFormat`, `aaType`, `mimeType`, `charset`, `locationPrefix`, `locationSuffix`, `publishWhen`, `globalTemplateUsage`, `globalTemplate`, bindings, slots, and/or associated content types/sites. Requires a held design-session lock |
| `POST` | `/services/templates/{idOrName}/lock` | **Admin.** Acquire a self-only design-session lock (does not save; does not steal) |
| `POST` | `/services/templates/{idOrName}/unlock` | **Admin.** Release a lock owned by this session (does not save; does not steal) |
| `POST` | `/services/templates` | Create a modern assembly template (**when installed**) — no Widget XML; validates assembly/publishing properties |
| `POST` | `/services/templates/{idOrName}/copy` | **Admin.** Copy a template to the new `name` in the `TemplateCopy` body (design fields including legacy variant `assemblyUrl` / `styleSheet`, source, bindings, slots, content-type associations; source not modified; associated sites not copied) |
| `DELETE` | `/services/templates/{idOrName}` | Delete a modern assembly template — no Widget XML (Developer detail Delete template confirm dialog) |
| `POST` | `/services/templates/import` | **Admin.** Import one Workbench-equivalent `assembly-template` design XML (AS-08) |
| `GET` | `/services/templates/variants` | List legacy-variant template summaries only (AS-10); every row carries `variant: true` |
| `POST` | `/services/templates/summaries-by-filter` | List summaries matching a `TemplateFilter` |

`PUT` omits unchanged fields. Name/id remain unsupported. Delete returns **204** when
the template is removed and **404** when it is not found. `PUT` requires a lock
already held by the current Admin session (`POST .../lock`); unlocked or stolen
locks are **409**. Non-Admin callers are **403**. Save does not release the lock
(`POST .../unlock`). `associatedContentTypes` on GET lists name + guid. PUT: a present
list replaces associations (empty clears); omit preserves. Remove+save must send the
remaining list (or `[]`); omitting the field after a UI remove leaves the association
in place. Unknown content-type id/name
is **400** and does **not** persist other PUT fields (associations are validated
before template save). Guid-only refs may omit `name`. GET may include runtime
`designGaps` code `TPL_CT_ASSOC_LOAD` when association load fails (empty list is
then incomplete, not “none”). The former `designGaps` code `TPL_CONTENT_TYPE_ASSOC`
is no longer emitted.

**Copy (#8547):** Admin `POST /services/templates/{idOrName}/copy` with body
`{ "TemplateCopy": { "name": "newName" } }` (Jackson `WRAP_ROOT_VALUE` /
`UNWRAP_ROOT_VALUE`; flat body fails). The copy carries label, description, source,
assembler, assembly/publishing properties, legacy variant `assemblyUrl` / `styleSheet`
and `variant: true`, ordered bindings, contained slots, and `associatedContentTypes`.
`associatedSites` are publishing usage and are **not** copied. The source is neither
locked nor modified. Invalid name is **400**, duplicate name is **409** (source
unchanged), missing source is **404**, and non-Admin is **403**.

Legacy variant `assemblyUrl` and `styleSheet` on `PUT`: optional text fields, trimmed;
blank clears the stored value; omit leaves unchanged. GET detail returns `assemblyUrl`
and `styleSheet` (from `getStyleSheetPath`) plus `variant` so Developer Templates can
edit them only on legacy variant templates.

Assembly/publishing properties on `PUT` (and `POST /services/templates`): enum fields
`templateType` (`Local` | `Shared`), `outputFormat` (`Binary` | `Page` | `Snippet` |
`Database` | `Global`), `aaType` (`Normal` | `AutoIndex` | `NonHtml`), `publishWhen`
(`Unspecified` | `Default` | `Always` | `Never`), and `globalTemplateUsage` (`None` |
`Default` | `Defined` | `Legacy`) accept the canonical names case-insensitively; unknown
or blank values are **400** and persist nothing. Optional text fields `mimeType`,
`charset`, `locationPrefix`, and `locationSuffix` are trimmed; blank clears them (create
keeps the `text/html` MIME default). `globalTemplate` is a template GUID (`Guid`
object, for example `{ "stringValue": "0-4-42" }` or `type: 4` + `uuid`); it must be
type TEMPLATE and resolve to an existing template (**400** otherwise; an empty Guid
clears the reference). Omitted fields leave values unchanged. Create defaults to
`templateType: Shared` and `outputFormat: Snippet`. The Developer **New template**
wizard sends these fields and opens the created template; the **General** tab edits
them while the design lock is held, and **Delete template** confirms a `DELETE`.
Create (`POST /services/templates`) is also the Design **Create template** contract when
that slice is on the server.

**AS-08 export:** `GET /services/templates/{idOrName}/export` downloads Workbench-equivalent
design XML (Admin only). Unknown templates are `404`; non-Admin callers are `403`. The
server does not steal design locks. Import uses a separate path
(`POST /services/templates/import`). Details are in the Templates (assembly catalog)
section below.

### AS-08 template design XML import

`POST /services/templates/import` is the Admin REST equivalent of the Workbench **import
template** wizard for **one** assembly-template design document. The body is
`application/xml` (or `text/xml`) — the same `<assembly-template>` document that Workbench
exports and that `GET /services/templates/{idOrName}/export` returns when that export
slice is installed. Load and save go through existing `IPSAssemblyDesignWs`
(`createAssemblyTemplates` then `saveAssemblyTemplates` with `release=true`). No new SOAP
surface.

**Admin (Design) only.** There is no global JAX-RS Admin filter on this path — the
sitemanage adaptor checks `IPSUserService.isAdminUser` and maps a non-Admin caller to
**403**.

**Create only — name collision is 409.** Import does **not** replace an existing template
and does **not** steal a design lock held by another session. The new object is locked
only for the importing user long enough to persist, then released. There is no overwrite
query parameter on this path.

| Status | Meaning |
|--------|---------|
| `200` | Imported. JSON `TemplateDetail`; `name` round-trips from the XML |
| `400` | Missing body, not `assembly-template` XML, or invalid name in the document |
| `403` | Caller is not Admin, or request session/user is missing |
| `409` | A template with that name already exists (no replace) |
| `500` | Unexpected server failure |

Example:

```http
POST /Rhythmyx/rest/templates/import
Content-Type: application/xml
Authorization: …

<assembly-template>
  <name>imported.one</name>
  <label>Imported One</label>
  <assembler>Java/global/percussion/assembly/htmlAssembler</assembler>
  <template>#set($x=1)$x</template>
  …
</assembly-template>
```

Widget definition XML / package compile is out of scope. The **Developer → Templates**
catalog exposes create-only **Import XML** (and detail **Export XML**). There is no
Design SPA import wizard — operators can use Developer Templates, this REST path, or
Workbench. See [Developer Templates](id:admin-developer-templates).

## Slots (design catalog)

Assembly **slots** used by **Developer → Slots** are exposed under `/services/slots`.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/slots` | List slot summaries (label, name, description) |
| `GET` | `/services/slots/{idOrName}` | Design detail (finder, associations, `designGaps`) |
| `PUT` | `/services/slots/{idOrName}` | Update label, description, layout/styles; **Admin** rename via `name`; and (Admin, held lock) associations / `finderName` / `relationshipName` / `finderArguments` / `slotType` (`REGULAR` \| `INLINE`) |
| `POST` | `/services/slots/{idOrName}/copy` | **Admin.** Copy a slot to the new `name` in the `SlotCopy` body (label, description, type, finder, relationship, arguments, layout/styles, associations; never a system slot) |
| `POST` | `/services/slots/{idOrName}/lock` | **Admin.** Acquire a design-session lock (does not steal) |
| `POST` | `/services/slots/{idOrName}/unlock` | **Admin.** Release a lock owned by the current user/session |
| `POST` | `/services/slots` | **Admin.** Create a slot (`IPSAssemblyDesignWs.createSlots` then `saveSlots`) |
| `DELETE` | `/services/slots/{idOrName}` | **Admin.** Delete a slot (`IPSAssemblyDesignWs.deleteSlots`) |

Create (`POST /services/slots`) persists immediately (Workbench Finish, not an unsaved stub).
JSON body requires `name` (unique, case-insensitive; **no whitespace**). Optional `label`,
`description`, and `slotType` (`REGULAR` or `INLINE`) are applied before save. Omitted
`slotType` defaults to `REGULAR`. Duplicate name is **409**. Blank / whitespace / wildcard
names and invalid `slotType` are **400**. Missing request session/user is **403**. Non-Admin
is **403**. The new slot is then `GET /services/slots/{name}` **200**.

Delete (`DELETE /services/slots/{idOrName}`) returns **204** when removed; a following
`GET` is **404**. Unknown id/name is **404**. System slots cannot be deleted (**409**).
Locked-by-another-user is **409** (the lock is not stolen). Non-Admin is **403**.

**Copy (#8402):** Admin `POST /services/slots/{idOrName}/copy` with body
`{ "SlotCopy": { "name": "…" } }` persists a new slot carrying the source label,
description, slot type, finder, relationship, finder arguments, layout/styles, and
associations. The copy is never a system slot. Duplicate name is **409**, invalid name is
**400**, missing source is **404**, non-Admin is **403**.

**Finder / relationship write (AS-01):** Admin `PUT /services/slots/{idOrName}` writes
`finderName`, `relationshipName`, and `finderArguments` when those JSON fields are present
(null omits them; empty `relationshipName` or empty `finderArguments` clears). A non-blank
`slotType` (`REGULAR` or `INLINE`, #8402) is likewise a held-lock design write; any other
value is **400**. Typical
flow: **lock → PUT (repeatable) → unlock**. The PUT does **not** acquire or release the
lock and does **not** steal another user's lock. Invalid finder extension is **400**.
Unknown relationship type is **400**. Unknown slot is **404**. Unlocked or locked-by-another
user is **409**. Non-Admin is **403**. Following `GET /services/slots/{idOrName}` round-trips
the written finder, relationship, and arguments.

**Slot associations (AS-01 remainder, #4462):** `GET /services/slots/{idOrName}` returns
each `associations[]` row with content-type and template **names** (and labels when
cataloged) plus guids. Admin `PUT` with `associations` present (including `[]`) is a
**full replace** that requires a **held lock**. Each pair accepts **name or guid** on
each side (guid wins when both are present). Unknown content-type or template is **400**.
Unknown slot is **404**. Unlocked or locked-by-another-user is **409**. Non-Admin is
**403**. Following GET round-trips names. Omit `associations` to leave the list unchanged.

**Rename (user slots):** Admin `PUT /services/slots/{idOrName}` with a different `name`
renames the slot. The response and a following `GET /services/slots/{newName}` use the
new name. Omit `name`, or send the current name, to leave it unchanged. Blank, whitespace,
or wildcard (`*` / `%`) names are **400**. A name that already exists is **409**. System
slots cannot be renamed (**409**). Non-Admin is **403**. Rename does not require a design
lock and does not show success when the PUT fails. **Developer → Slots** shows the new
name only after that PUT succeeds; **Cancel** does not call the server.

**Developer → Slots** catalog create, rename, and non-system delete use `POST`, `PUT`, and
`DELETE /services/slots/{idOrName}`. Finder / relationship / arguments and named
associations are editable on slot detail after **Lock** — see [Developer Slots](id:admin-developer-slots).
Detail `designGaps` no longer includes `SLOT_FINDER_RELATIONSHIP_WRITE` or
`SLOT_ASSOC_GUIDS_ONLY` (`SLOT_CREATE_DELETE` is already retired).

JSON may wrap a single item as `SlotDetail`. `associations` and `designGaps` are arrays
(`SlotAssociationSummary[]` and structured `{code,message}` gaps). Some Jackson/JAXB
envelopes historically serialize a list as a single object, a `{ SlotAssociation: … }` /
`{ DesignGap: … }` wrapper, or an empty-collection bean (`{ "empty": false }`).
Finder arguments may appear as a JAXB map (`{ "entry": [ { "key", "value" }, … ] }`)
instead of a flat `{ name: value }` object.

**Developer → Slots** detail treats those non-array shapes as an empty list or unwraps
the single item, and flattens finder-argument maps to readable `name = value` rows.
The slot form stays on screen (or shows an in-panel error). It does
**not** replace the Developer shell with **Unable to load Developer**. Capability gaps
still render as the human-readable **message** (fallback **code**). Load failures stay
in the slot detail panel — use **Back** to return to the catalog.

## Communities (design catalog)

CMS **communities** used by **Developer → Communities** are exposed under
`/services/communities`. Create and delete reuse the existing bulk design
surface (`ICommunityAdaptor.createCommunities` / `saveCommunities` /
`deleteCommunities`). Do not invent a second REST resource.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/communities/find?name=*` | List community summaries |
| `GET` | `/services/communities/{idOrName}` | Detail with role membership |
| `GET` | `/services/communities/roles` | Roles available for community membership (picker) |
| `POST` | `/services/communities/bulk` | **Admin.** Create from a name list (`{"List":["Name"]}`); server persists |
| `POST` | `/services/communities/{idOrName}/rename` | **Admin.** Rename one community (`{"CommunityRename":{"name":"…"}}`). Description and roles stay. Blank or longer than 50 characters is **400**. Duplicate name (case-insensitive, other community) is **409**. Non-Admin is **403**. Unknown community is **404**. Design lock held by another session is **409** and the name is unchanged. |
| `POST` | `/services/communities/{idOrName}/description` | **Admin.** Set or clear one community's description (`{"CommunityDescription":{"description":"…"}}`). Empty or whitespace clears. Longer than 255 characters is **400**. Non-Admin is **403**. Unknown community is **404**. Design lock held by another session is **409** and the description is unchanged. The same text after trim does not write. Name and roles stay. |
| `PUT` | `/services/communities/bulk` | **Admin.** Persist edited communities (`release` header) |
| `PUT` | `/services/communities/{idOrName}/roles` | Assign/unassign roles by replacing the full membership set (same session auth as other community design calls; not the Admin-gated bulk create/delete surface) |
| `DELETE` | `/services/communities/bulk` | **Admin.** Delete by GuidList (`ignoredependencies` header) |

Create (`POST /services/communities/bulk`) persists on the server (Workbench
Finish create+save). JSON create body is a name list. The SPA create path does
not PUT the DTO back. Blank / whitespace-only names are **400**. Duplicate name
(case-insensitive) is **409**. Non-Admin is **403**. The new community is then
`GET /services/communities/find?name=*` **200**.

Delete (`DELETE /services/communities/bulk`) accepts a GuidList. The SPA sends
`ignoredependencies=false`. Success omits the community from a following find.
Missing is **404**. In-use (dependencies) without ignore is **409** and the
community remains (the lock is not stolen). Non-Admin is **403**.

**Developer → Communities** catalog create and delete use these bulk endpoints.
Rename uses `POST /services/communities/{idOrName}/rename`. The detail title
and catalog show the new name only after that call succeeds. Cancel does not
write. A **400**, **403**, or **409** leaves the previous name in place.

Description uses `POST /services/communities/{idOrName}/description`. The
detail text and catalog description show the stored value only after that
call succeeds. Cancel does not write. Unchanged text (after trim) does not
write. A **400**, **403**, or **409** leaves the previous description in
place. Empty `description` clears it.

### Community role membership (Security Design SE-02)

Workbench dual-list **assign / unassign** is modeled as a **full-set replace** (same
pattern as new-search defaults), not per-role `POST`/`DELETE`:

1. `GET /services/communities/roles` — all security roles (id / name / guid) for the
   membership picker.
2. `GET /services/communities/{idOrName}` — current community detail including
   `roleList` (membership).
3. `PUT /services/communities/{idOrName}/roles` — prefer body
   `{"CommunityRoleList":[…]}` (CXF `UNWRAP_ROOT_VALUE`; bare `[{…}]` is rejected).
   Each entry needs `roleGuid` or `roleId`. The submitted list **becomes** the
   membership: include a role to assign it; omit a previously associated role to
   unassign it; send `{"CommunityRoleList":[]}` to clear all associations. Returns
   the reloaded community detail (**200**). A one-item `roleList` on the response
   may appear as a single object (Jackson/JAXB); clients should coerce to an array.
   Unknown community is **404**. Missing role identity is **400**.

Role-association save stays `PUT /services/communities/{idOrName}/roles`. See
[Developer Communities](id:admin-developer-communities).

## Roles browse catalog (Security Design SE-03)

Workbench **Security Design → Roles** is a **read catalog** grouped by usage:

| Navigator folder | Meaning |
|------------------|---------|
| **Community** | Role is assigned to at least one community |
| **Workflow** | Role is assigned to at least one workflow |
| **Unassigned** | Role is in neither community nor workflow membership |

Admin browse is exposed under `/services/roles/catalog`. This does **not** replace
community role dual-list save (`PUT /services/communities/{idOrName}/roles`) or full
role membership CRUD under `/services/roles`.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/roles/catalog` | **Admin.** Full browse catalog with grouping metadata |
| `GET` | `/services/roles/catalog?group=community` | **Admin.** Only community-assigned roles |
| `GET` | `/services/roles/catalog?group=workflow` | **Admin.** Only workflow-assigned roles |
| `GET` | `/services/roles/catalog?group=unassigned` | **Admin.** Only unassigned roles |

Each catalog entry includes:

- `name` / optional `description` / optional `homePage` (absent when the role has no stored home page)
- `groups` — one or more of `community`, `workflow`, or solely `unassigned`
- `communities` — community names that include the role (sorted)
- `workflows` — workflow names that include the role (sorted; excludes internal
  LocalContent workflow)

A role that is both community- and workflow-assigned appears under **both** groups
(`groups` lists both keys). Unassigned is exclusive. Unknown `group` values are
**400**. Non-Admin is **403**. Empty match sets are **200** with `roles: []`.

The Developer SPA consumes this catalog on **Developer → Roles**
([Developer Roles](id:admin-developer-roles)).

Existing role get / list / create-update / delete remain:

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/roles/{roleName}` | Load one role |
| `GET` | `/services/roles/list/{pattern}` | Find roles whose names match the pattern (`%` any sequence, `_` one character, case-insensitive; `*` or `%` returns every role) |
| `PUT` | `/services/roles/?create=true` | Create a role (does not update an existing name) |
| `PUT` | `/services/roles/?update=true` | Update an existing role's description only (404 if missing; does not change members or the home page) |
| `PUT` | `/services/roles/?homePage=true` | Update an existing role's home page only (404 if missing). Blank `homePage` clears it. Unknown values are 400. Does not change the description or members. Do not combine with `create=true` or `update=true` |
| `PUT` | `/services/roles/?addUser=true` | Add one existing user to an existing role (404 if the role is missing). `users` must contain exactly one known user name. A blank or unknown user is 400 and does not change membership. A user who is already a member is 409. Does not change the description, home page, or other members. Do not combine with `create=true`, `update=true`, `homePage=true`, or `removeUser=true`. Description update still ignores a client user list |
| `PUT` | `/services/roles/?removeUser=true` | Remove one current member from an existing role (404 if the role is missing). `users` must contain exactly one known user name. A blank name, more than one name, an unknown user, or a user who is not a member is 400 and does not change membership. A removal that would leave the user unable to log in, or that removes the caller from Admin, is 409 and does not change membership. Does not change the description, home page, role name, or other members, and does not delete the role. Do not combine with `create=true`, `update=true`, `homePage=true`, or `addUser=true` |
| `PUT` | `/services/roles/` | Create a role that is not defined, or update the description of one that is |
| `DELETE` | `/services/roles/{roleName}` | **Admin.** Delete one CMS role. System and Default are `400`. Missing is `404`. In use (stranded users or a non-reader workflow assignment) is `409` and is not deleted. A directory group loses only the CMS link |

## Item filters (design catalog)

Assembly **item filters** (Workbench **Item Filter** editor: name / description / rules /
parent filter) are exposed under `/services/itemfilters` (AS-07). The REST layer is a
thin contract over the system **design** web service (`IPSSystemDesignWs`) — create,
update, and delete use the same `createItemFilters` / `loadItemFilters` /
`saveItemFilters` / `deleteItemFilters` operations SOAP uses. There is no new SOAP
surface. GET list/detail remain a catalog read of the filter service.

Workbench catalog **label** is an alias of **name** (the unique catalog key).

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/itemfilters` | List item filters (name, description, rules, parent) |
| `GET` | `/services/itemfilters/{idOrName}` | Load one filter by unique name or GUID string (`type-host-uuid`) |
| `POST` | `/services/itemfilters` | **Admin.** Create a filter (`createItemFilters` then `saveItemFilters`) |
| `PUT` | `/services/itemfilters/{idOrName}` | **Admin.** Update description, rules, parent filter, and/or `legacyAuthtype` (name is not renamed on PUT) |
| `POST` | `/services/itemfilters/{idOrName}/copy` | **Admin.** Copy a filter to the new `name` in the `ItemFilterCopy` body (description, rules, parent, authtype) |
| `POST` | `/services/itemfilters/{idOrName}/rename` | **Admin.** Rename a filter to the new `name` in the `ItemFilterRename` body (case-only renames allowed) |
| `DELETE` | `/services/itemfilters/{idOrName}` | **Admin.** Delete a filter (`deleteItemFilters`, `ignoreDependencies=false`) |

Create (`POST /services/itemfilters`) persists immediately (Workbench Finish, not an
unsaved stub). JSON body requires `name` (unique, case-insensitive; **no whitespace** or
wildcards). Optional `description`, `rules[]` (`name` + `params[]` of `name`/`value`),
`parentFilter` (by nested `name` or `filterId`), and `legacyAuthtype` are applied before
save. Duplicate name is **409**. Blank / whitespace / wildcard names are **400**. Missing
request session/user is **403**. Non-Admin is **403**. The new filter is then
`GET /services/itemfilters/{name}` **200**.

Update (`PUT /services/itemfilters/{idOrName}`) loads with a design lock and releases it
on save. Name is not renamed on PUT — use rename below. Omitted `rules` / `parentFilter` leave the stored
values unchanged; send `parentFilter` with no name or id to clear the parent; send
`rules: []` and/or `clearRules: true` to clear rules (`clearRules` is the reliable clear
when a client stack drops empty arrays).

Copy / rename (#8402): Admin `POST /services/itemfilters/{idOrName}/copy` with body
`{ "ItemFilterCopy": { "name": "…" } }` persists a new filter carrying the source
description, rules (with parameters), parent filter, and legacy authtype.
`POST /services/itemfilters/{idOrName}/rename` with body
`{ "ItemFilterRename": { "name": "…" } }` renames in place (case-only renames allowed);
description, rules, parent, and authtype are unchanged. Duplicate target name is **409**,
invalid name is **400**, missing source is **404**, non-Admin is **403** for both.

Delete (`DELETE /services/itemfilters/{idOrName}`) returns **204** when removed; a
following `GET` is **404**. Unknown id/name is **404**. A filter still associated with a
content list (or other dependents) is **409**. Locked-by-another-user is **409** (the
lock is not stolen). Non-Admin is **403**.

**Developer → Item Filters** chrome uses list, load, create, save, and delete
(see [Developer Item Filters](id:admin-developer-item-filters)). Operators can
add, edit, and remove rule rows (name + params) on detail; Save writes
`rules[]`. Clear-all then Save sends `rules: []`.

### Request / response shape

JSON objects use the `ItemFilter` wire type (fields include `filterId`, `name`,
`description`, `legacyAuthtype`, `rules[]`, and nested `parentFilter`). Prefer the
generated OpenAPI schema as the integration source of truth.

POST/PUT JSON is wrapped under an `ItemFilter` root (JAXB/Jackson
UNWRAP_ROOT_VALUE). A flat `{ "name": "..." }` body fails with unexpected
element `name`.

Example create body:

```json
{
  "ItemFilter": {
    "name": "previewPublic",
    "description": "Public preview items",
    "parentFilter": { "name": "public" },
    "rules": [
      {
        "name": "sys_filterByPublishDate",
        "params": [{ "name": "maxAge", "value": "30" }]
      }
    ]
  }
}
```

### Status codes and authorization

| Status | Typical meaning |
|--------|-----------------|
| `200` | List / get / create / update success |
| `204` | Delete success |
| `400` | Invalid input (missing name, whitespace/wildcard name, unknown parent, invalid rule) |
| `403` | Caller is not Admin, or the request has no session/user for the design session |
| `404` | Item filter not found |
| `409` | Duplicate name, design lock held by another user, or in-use (content-list dependents) |
| `500` | Design service or server failure |

- Callers must be authenticated. Item-filter **GET** is a catalog read. Item-filter
  **write** requires the **Admin** role and a request session and user identity for the
  design web service (same pattern as slots / locales design writes).
- Create/update load or create the filter with a **held design lock** and release it on
  save. There is no separate lock/unlock REST pair on this catalog.

## Content types (design catalog)

| Operation | Path | Notes |
|-----------|------|--------|
| List | `GET /services/contenttypes` | Name, label, description, guid |
| Create | `POST /services/contenttypes` | **Admin.** Creates and **saves** a content type (`IPSContentDesignWs.createContentTypes` then `saveContentTypes` — Workbench Finish, not an unsaved stub). JSON body requires `name` (unique, case-insensitive; no spaces). Optional `label`, `description`, and `enabled` are applied before save. Omitted `enabled` **defaults to true** so the new type is usable. Create also adds a local content table and a text field named `title` so the editor application can start. `200` + `ContentTypeDetail`. The new type is then `GET /services/contenttypes/{name}` **200**. Create locks the new type with the same packed NODEDEF design GUID that save looks up (the default editor template's `contentType="0"` is replaced with the assigned type id; the create lock is not stolen from an existing type). Duplicate name is **409** (catalog check and persist-time unique-name failure), including reserved system types such as **Folder**. Blank / whitespace / wildcard names are **400**. Missing request session/user is **403**. Non-Admin is **403**. Rename uses `PUT .../name`. Delete uses `DELETE .../{idOrName}`. |
| Copy | `POST /services/contenttypes/{idOrName}/copy` | **Admin.** Copies one content type to a new unique name, including design fields (same `ItemDefData` document as export/import). Does **not** lock or modify the source. Body is Jackson root `ContentTypeName` (`name`). Duplicate name is **409**. Illegal name is **400**. **Folder** and Managed Navigation system types cannot be copied (**400**, message states the system content type cannot be copied). Unknown source is **404**. Non-Admin is **403**. The copy is then `GET /services/contenttypes/{name}` **200**. |
| Import design XML | `POST /services/contenttypes/import` | **Admin** (CD-14). Create-only import of one Workbench-equivalent `ItemDefData` content-type design XML (`application/xml` or `text/xml`). Same document as Workbench export and as `GET /services/contenttypes/{idOrName}/export`. Persist via `IPSContentDesignWs.createContentTypes` then `saveContentTypes` with `release=true`. Duplicate name is **409** (no replace). Invalid XML is **400**. Non-Admin is **403**. Does **not** steal locks on existing types. The imported type is then `GET /services/contenttypes/{name}` **200**. |
| Detail | `GET /services/contenttypes/{idOrName}` | Field catalog, associations, `enabled`, `designGaps`, `childFieldSets` (names), and `fieldSets` (child set display metadata, repeatability/count, parent-mapper sequence) |
| Export | `GET /services/contenttypes/{idOrName}/export` | **Admin.** CD-14 export of Workbench-equivalent design XML (`IPSContentDesignWs.loadContentTypes` with `lock=false`, `overrideLock=false` — the lock is **not** stolen). `Content-Type: application/xml` and `Content-Disposition: attachment` with a filename derived from the **type name** (for example `percPage.xml`). Path separators and Windows-invalid characters (`* ? < > \| :`) are replaced with `_`. The header includes an ASCII `filename` fallback and RFC 5987 `filename*` for non-ASCII names. Unknown id/name is **404**. Non-Admin is **403**. Import is a separate `POST /services/contenttypes/import`. Developer **Content types** detail chrome exposes **Export XML** for this path. |
| Allowed templates | `GET /services/contenttypes/{idOrName}/allowedTemplates` | Read-only list of associated templates (CD-12). No lock required. Empty list means none. Same set as `ContentTypeDetail.allowedTemplates`. |
| Item-level exits | `GET /services/contenttypes/{idOrName}/itemExits` | Item-level input/output translations, validations, and pipe pre/post exits (CD-09). No lock required. Empty lists mean none. Apply-when rules on translations/validations are in `applyWhen` (`condition` is a GET summary). Jackson root wrap is `ContentTypeItemExits`. |
| Replace item-level exits | `PUT /services/contenttypes/{idOrName}/itemExits` | Full replace of item-level translations/validations via `IPSContentDesignWs.saveContentTypes` (CD-09). Requires a **held** design-session lock. Empty lists clear. **409** if unlocked or locked by another user. **400** if required lists are missing, an extension FQN is invalid, or `applyWhen` is invalid. `preExits`/`postExits` omitted leave pipe extensions unchanged. `applyWhen` empty clears; omit preserves matching GET rows. Does not acquire or release the lock. |
| Replace allowed templates | `PUT /services/contenttypes/{idOrName}/allowedTemplates` | Full replace of associated templates (CD-12). Requires a **held** design-session lock. Empty list clears associations. **409** if unlocked or locked by another user. **400** if a template name/guid cannot be resolved. Does not acquire or release the lock. |
| Lock | `POST /services/contenttypes/{idOrName}/lock` | **Admin.** Self-only design-session lock (`IPSContentDesignWs.loadContentTypes` with `lock=true`, `overrideLock=false`). Does **not** save. `200` + `ObjectLockSummary` (`session`, `locker`, `remainingTime` minutes from the lock service). Locks expire after **30 minutes** (`PSObjectLock.LOCK_INTERVAL`). Re-lock by the same session user extends the lock. |
| Save | `PUT /services/contenttypes/{idOrName}` | **Admin.** Requires a lock already held by the current user. Saves label, description, enabled, per-field searchable/occurrence, **local** field display labels (`fields[].label`), parent field order (`fields[].sequence`), workflows, and templates. Does **not** change name (use `PUT .../name`). Does **not** release the lock. POST `/lock` and PUT share the packed NODEDEF design-object id so a lock you hold is found on save. The save load (`lock=true`) **extends** a still-valid lock; a PUT after expiry returns `409` and the client must re-lock. Blank local field label is **400**. Label write on a system/shared field is **400**. Child field-set `sequence` is **400**. Unknown field is **404**. Field rule expressions use the dedicated path below (not this PUT). |
| Allowed workflows | `PUT /services/contenttypes/{idOrName}/allowedWorkflows` | **Admin** (CD-08 design action). Requires a held design-session lock (`POST .../lock` first). Does **not** acquire or release the lock. Full replace of `allowedWorkflows` (empty list clears). Optional `defaultWorkflow`. Workflow name/guid must exist. `200` + `ContentTypeDetail` with the new `allowedWorkflows` / `defaultWorkflow` (lock still held). |
| Enable/disable | `PUT /services/contenttypes/{idOrName}/enabled` | **Admin** (CD-13 design action). Requires a held design-session lock — `POST .../lock` first, then `PUT .../enabled`, then `POST .../unlock` when done. Does **not** acquire or release the lock. `200` + `ContentTypeDetail` with the new `enabled` value (lock still held). |
| Search indexing | `GET` / `PUT /services/contenttypes/{idOrName}/searchIndexing` | **Admin** PUT (CD-10). Type-level search indexing — Workbench Properties **Enable searching for this Content Type** (root field-set `isUserSearchable`). **Default is on.** Distinct from per-field `searchable` on PUT detail. GET does not require a lock. PUT requires a **held** design-session lock and does **not** acquire or release it. Missing `searchIndexing` boolean is **400**. Jackson root wrap is `ContentTypeSearchIndexing`. The Developer SPA Content type detail **Search indexing** checkbox uses this surface after lock. |
| Icon strategy | `GET /services/contenttypes/{idOrName}/icon` | Content type icon source and value (CD-11). No lock required. `source` is `none`, `specified` (file path/name), or `fromFileField` (file field name). `none` has no value. Does **not** return icon binaries. Jackson root wrap is `ContentTypeIcon`. |
| Set icon strategy | `PUT /services/contenttypes/{idOrName}/icon` | **Admin** (CD-11 design action). Requires a held design-session lock — `POST .../lock` first, then `PUT .../icon`, then `POST .../unlock` when done. Does **not** acquire or release the lock. `none` clears value. Non-`none` with a blank value is **400**. Invalid `source` is **400**. Does **not** upload icon binaries. `200` + `ContentTypeIcon` (lock still held). |
| Rename | `PUT /services/contenttypes/{idOrName}/name` | **Admin** (CD-01). Requires a **held** design-session lock. Sets the internal name. Unique (case-insensitive); **no spaces** or wildcards. Bulk `PUT .../{idOrName}` does **not** change name. After success, `GET` by the previous name is **404**; `GET` by id returns the new name. Does not acquire or release the lock. |
| Add local field | `POST /services/contenttypes/{idOrName}/fields` | **Admin** (CD-03). Requires a **held** design-session lock. Adds a persistable **local** field (backend column + display mapping). The backend column is created (`ALTER TABLE … ADD COLUMN`) **before** `IPSContentDesignWs.saveContentTypes` re-inits the content editor application. Body `name` is required (letter, then letters/digits/underscore; unique case-insensitive on the type). Optional `dataType` defaults to `text`. Optional `searchable` and `occurrence`/`required` use the same rules as PUT field patches. Optional `fieldSet` names an existing child field set, or **creates** a named complex child when missing. Duplicate field is **409**. Unlocked (or locked by another session) is **409**. Include an existing system or shared field with `POST .../fields/include` (CD-04). Does not acquire or release the lock. |
| Include system/shared field | `POST /services/contenttypes/{idOrName}/fields/include` | **Admin** (CD-04). Requires a **held** design-session lock (`POST .../lock` first; the lock is not stolen). Includes an existing **system** or **shared** field by `name` and `fieldType` (`system` or `shared`). Origin stays system/shared (not copied as local). Persist via `IPSContentDesignWs.loadContentTypes` / `saveContentTypes`. Duplicate include is **409**. Unknown catalog field is **404**. Invalid `fieldType` (including `local`) is **400**. Does not acquire or release the lock. The Developer SPA Content types detail chrome exposes this picker after **Lock**. |
| Delete local field | `DELETE /services/contenttypes/{idOrName}/fields/{fieldName}` | **Admin** (CD-03). Requires a **held** design-session lock. Removes a **local** field and its display mapping. System/shared fields are **400**. Missing type or field is **404**. Does not acquire or release the lock. `204` on success (lock still held). |
| Create child field set | `POST /services/contenttypes/{idOrName}/fieldSets` | **Admin** (CD-03). Requires a **held** design-session lock. Creates a complex-child `PSFieldSet` with a parent display-mapper container and persists via `IPSContentDesignWs.saveContentTypes`. Because the CMS rejects a mapped child set with zero field mappings (`CE_MISSING_MAPPINGS`), create seeds one persistable local text field with its display mapping and child backend table (`<PARENT>_<SET>`). Body is Jackson root `ContentTypeFieldSet`: `name` required (valid field name; unique case-insensitive on the type). Optional `label` (stored with trailing colon), `errorLabel` (blank clears), `repeatability` (`zeroOrMore` \| `oneOrMore` \| `count`), `count` (> 0; required when repeatability is `count`), `sequence` (zero-based among the parent mapper's child-set containers), and `initialFieldName` (seed field name; defaults to a collision-safe `rx_<setName>`). Duplicate set or explicit seed field name is **409**; invalid input is **400**; unknown type is **404**; lock not held is **409**. Returns `ContentTypeDetail` (lock still held). |
| Update child field set | `PUT /services/contenttypes/{idOrName}/fieldSets/{fieldSetName}` | **Admin** (CD-03). Requires a **held** design-session lock. Patches child-set display metadata: `label`, `errorLabel`, `repeatability`, `count`, and parent-mapper `sequence` (the order among child-set container mappings). Omitted properties leave stored values unchanged; blank label is **400**; invalid repeatability/count/sequence is **400**; unknown type or set is **404**. Returns `ContentTypeDetail` (lock still held). |
| Rename child field set | `PUT /services/contenttypes/{idOrName}/fieldSets/{fieldSetName}/name` | **Admin** (CD-03). Requires a **held** design-session lock. Body is Jackson root `ContentTypeFieldSet` with `name` required. Renames the `PSFieldSet`, updates the parent display-mapper container ref and nested mapper ref, and follows default `<name>:` labels; member fields and backend tables stay. Duplicate name is **409**; invalid name is **400**; unknown type or set is **404**. Returns `ContentTypeDetail` (lock still held). |
| Delete child field set | `DELETE /services/contenttypes/{idOrName}/fieldSets/{fieldSetName}` | **Admin** (CD-03). Requires a **held** design-session lock. Removes the complex child `PSFieldSet`, its member fields and display mappings, and the parent container mapping via `IPSContentDesignWs.saveContentTypes`. Backend tables are not dropped. Unknown type or set is **404**; lock not held is **409**. **204** on success (lock still held). |
| Field control properties | `GET /services/contenttypes/{idOrName}/fields/{fieldName}/controlProperties` | Control parameter **name/value** pairs and the choice catalog for one field (CD-07). No lock required. Empty `properties` means none. `choices` omitted when none. GET round-trips `filter`, `nullEntry`, and `defaultSelected` when present. |
| Replace field control properties | `PUT /services/contenttypes/{idOrName}/fields/{fieldName}/controlProperties` | **Admin** (CD-07). Requires a **held** design-session lock. Full replace of `properties` (empty clears). `choices` omitted leaves the catalog unchanged; present replaces including choice filter, null-entry, and default-selected; `type: none` clears. **409** if unlocked or locked by another user. Does not acquire or release the lock. |
| Field rule expressions | `GET /services/contenttypes/{idOrName}/fields/{fieldName}/ruleExpressions` | Field-level validation, visibility, input/output translation expressions, field-validation **apply-when**, and **read-only (editability)** rules (CD-05–07). No lock required. Empty lists mean none. Unknown field is **404**. Jackson root wrap is `ContentTypeFieldRuleExpressions`. |
| Replace field rule expressions | `PUT /services/contenttypes/{idOrName}/fields/{fieldName}/ruleExpressions` | **Admin** (CD-05–07). Requires a **held** design-session lock. Full replace of `validation`, `visibility`, `inputTranslation`, and `outputTranslation` (empty lists clear). Optional `applyWhen` writes field-validation apply-when (empty list clears; omit preserves). Optional `readOnlyRules` writes Workbench field editability rules on the field's `PSUISet` (empty list clears; omit preserves; `type=reference` is **400**). Unknown type or field is **404**. Invalid operators are **400**. **409** if unlocked or locked by another user. **403** if not Admin. Does not acquire or release the lock. |
| Unlock | `POST /services/contenttypes/{idOrName}/unlock` | **Admin.** Releases a lock owned by the current session user (Workbench `releaseLocks`). Does **not** save. `204` on success. |
| Delete | `DELETE /services/contenttypes/{idOrName}` | **Admin.** Requires a **held** design-session lock (`POST .../lock` first). Calls `IPSContentDesignWs.deleteContentTypes` with `ignoreDependencies=false`. **204** on success; a following `GET .../{idOrName}` is **404**. **409** if unlocked or locked by another user (the lock is not stolen). **404** if missing. **400** if the design web service rejects an in-use type (dependents). Does **not** cascade item delete. |

Typical design-session flow: **lock → PUT save (repeatable) → unlock**. Existing PUT clients that previously lock-save-unlocked in a single request must now `POST .../lock` before PUT and `POST .../unlock` after. **Create** is a separate `POST /services/contenttypes` (persisted immediately). **Import** is a separate `POST /services/contenttypes/import` (create-only XML; persisted immediately; the new object's create lock is released). The Developer SPA **Content types** catalog exposes **New content type** (`POST /services/contenttypes`) and **Import XML** (`POST /services/contenttypes/import`). Detail chrome exposes **Edit**, **Save**, **Cancel**, **Export XML**, **Rename content type**, and **Delete content type** (held lock) plus a lock-status icon for that flow — see [Developer Content Types](id:admin-developer-content-types). Enable/disable from that chrome uses the dedicated `PUT .../enabled` after a held lock (not the bulk content-type PUT). Type-level search indexing uses the dedicated `GET`/`PUT .../searchIndexing` after a held lock (CD-10; the SPA **Search indexing** checkbox; not per-field `searchable`). Icon strategy uses the same lock → save → unlock chrome: **lock → PUT .../icon → unlock** (SPA Properties picker; no binary upload). Control property **values** and the field **choice catalog** use `GET`/`PUT .../fields/{fieldName}/controlProperties` after a held lock (CD-07). The Developer SPA sends `choices` when the catalog changed (`type: none` clears); a properties-only save omits `choices` so the catalog is not wiped. Local field create/delete from Developer Content Type detail is **lock → POST .../fields** or **DELETE .../fields/{fieldName} → unlock** (origin always `local`; see [Developer Content Types](id:admin-developer-content-types)). Include system/shared uses **lock → POST .../fields/include → unlock**; the Developer SPA Content types detail chrome exposes that picker after a held lock. **CD-14 export/import** is also on Developer **Content types** chrome: detail **Export XML** (`GET .../export`) and catalog **Import XML** (`POST .../import`, create-only; unique name; **400** invalid XML; **409** duplicate). SPA **rename** uses **lock → PUT .../name → GET new 200 / old 404** from detail chrome (bulk PUT still does not rename). SPA catalog **create** uses `POST /services/contenttypes`. SPA **delete** uses **lock → DELETE → GET 404** from detail chrome.

Lock / save / unlock / create / import / rename / delete status codes:

| Status | Typical meaning |
|--------|-----------------|
| `200` | Lock acquired (body is `ObjectLockSummary`), PUT save / enable / disable / icon / rename succeeded (lock still held), POST create or POST import succeeded (`ContentTypeDetail`), POST local field succeeded, POST include field succeeded, or GET export returned design XML |
| `204` | Unlock success, content type deleted, or local field deleted |
| `400` | Invalid PUT body (blank local field display label, label write on a system/shared field, bad workflow/template ref, missing `enabled` or `searchIndexing` flag, invalid icon `source` or blank non-none icon `value`, invalid or colliding rename), invalid create name (blank, spaces, wildcard), invalid or missing `ItemDefData` import XML, invalid local-field name/`dataType`/origin, invalid include `fieldType`/`name`, DELETE field of a system/shared field, or DELETE type rejected because the type has dependents |
| `403` | Caller is not Admin, or the request has no session/user for the design session |
| `404` | Content type not found, unknown field on PUT detail or field-rule/control-property paths, or include of an unknown system/shared catalog field |
| `409` | No lock held, or locked by another user/session (self-only; the lock is not stolen); POST create or POST import duplicate name (catalog or persist-time), including reserved system types such as Folder; POST local field when the field name already exists on the type; POST include when the field is already on the type |
| `500` | Design service or server failure |

### Content type design XML export (CD-14)

`GET /services/contenttypes/{idOrName}/export` is the Workbench **export content type**
equivalent: it returns the design-object XML for one content type loaded through the
existing content design web service (`IPSContentDesignWs`). The download uses
`Content-Type: application/xml` and `Content-Disposition: attachment` with a filename
derived from the **content type name** (for example `percPage.xml`). Characters that
Windows Explorer rejects in a download name (`* ? < > | :` plus path separators) are
replaced with `_`. The header always includes an ASCII `filename=` fallback and an
RFC 5987 `filename*=UTF-8''…` parameter so non-ASCII type names decode in browsers.

| Status | Meaning |
|--------|---------|
| `200` | Design XML body |
| `403` | Caller is not Admin |
| `404` | Unknown id or name |

The load is **read-only**. The server does **not** acquire or steal a design lock
(`lock=false`, `overrideLock=false`). **Import** of the same XML is a separate
`POST /services/contenttypes/import` (create-only; see below). Operators can also
**Export XML** from Developer **Content types** detail chrome — see
[Developer Content Types](id:admin-developer-content-types).

See also [Developer Content Types](id:admin-developer-content-types).

### Import content-type design XML (CD-14)

`POST /services/contenttypes/import` is the Admin REST equivalent of the Workbench
**import content type** wizard for **one** content-type design document. The body is
`application/xml` (or `text/xml`) — the same `<ItemDefData>` document that Workbench
exports and that `GET /services/contenttypes/{idOrName}/export` returns. Load and save
go through existing `IPSContentDesignWs` (`createContentTypes` then `saveContentTypes`
with `release=true`). No new SOAP surface.

**Admin (Design) only.** There is no global JAX-RS Admin filter on this path — the
sitemanage adaptor checks `IPSUserService.isAdminUser` and maps a non-Admin caller to
**403**.

**Create only — name collision is 409.** Import does **not** replace an existing
content type and does **not** steal a design lock held by another session. The
imported document's type id is remapped to the GUID allocated by create so save
uses the new object's lock. The new object is locked only for the importing user
long enough to persist, then released. There is no overwrite query parameter on
this path. Developer **Content types** catalog chrome exposes the same import
(**Import XML**, optional unique name) — see
[Developer Content Types](id:admin-developer-content-types).

| Status | Meaning |
|--------|---------|
| `200` | Imported. JSON `ContentTypeDetail`; `name` round-trips from the XML. `GET /services/contenttypes/{name}` is then 200 |
| `400` | Missing body, not `ItemDefData` XML, or invalid name in the document |
| `403` | Caller is not Admin, or request session/user is missing |
| `409` | A content type with that name already exists (no replace) |
| `500` | Unexpected server failure |

Example:

```http
POST /Rhythmyx/rest/contenttypes/import
Content-Type: application/xml
Authorization: …

<ItemDefData appName="psx_ceimportedOne" isHidden="false" objectType="1">
  <PSXItemDefSummary name="importedOne" label="Imported One" … />
  …
</ItemDefData>
```

There is no Developer SPA import wizard on this slice — operators and integrators
call the REST path (or Workbench). Template AS-08 import is a separate path
(`POST /services/templates/import`).

### Rename (CD-01)

`PUT /services/contenttypes/{idOrName}/name` changes the content type **internal
name**. This is a dedicated design action. Bulk `PUT /services/contenttypes/{idOrName}`
does **not** rename. Hold the design-session lock first; the rename keeps the lock
so you can continue editing, then unlock. Developer Content Type detail exposes
this as **Rename content type** after **Lock**.

Typical flow: `POST .../lock` → `PUT .../name` → (optional further design writes)
→ `POST .../unlock`.

The new name must be unique (case-insensitive) and must not contain spaces or
wildcards (`*` / `%`). Allowed characters are letters, digits, underscore, and
dot. A colliding or invalid name is **400**. An unlocked type (or a lock held by
another user) is **409** — the lock is not stolen.

After a successful rename:

* `GET /services/contenttypes/{id}` returns `200` with the new `name`.
* `GET /services/contenttypes/{oldName}` returns **404**.

Jackson root wrap:

```json
{
  "ContentTypeName": {
    "name": "percRenamedPage"
  }
}
```

### Local fields (CD-03)

`POST /services/contenttypes/{idOrName}/fields` adds a **local** field to an
existing content type. `DELETE /services/contenttypes/{idOrName}/fields/{fieldName}`
removes one. Both require a **held** design-session lock (`POST .../lock` first).
The lock is **not** released. Including system or shared fields into a type
uses `POST .../fields/include` (CD-04).

Typical flow: `POST .../lock` → `POST .../fields` (or `DELETE .../fields/{name}`)
→ (optional further design writes) → `POST .../unlock`.

Add-field body is a `ContentTypeField`:

```json
{
  "name": "rx_note",
  "label": "Note",
  "dataType": "text",
  "searchable": true,
  "required": false
}
```

Optional `fieldSet` names an existing child field set, or creates a named
complex child when missing. The Developer SPA Fields tab exposes **Add to
child set** for the same target. Duplicate field names on the type are **409**.
POST without a held lock is **409**. The server **ALTERs** the content type's
backend table to add the field's column **before** the content editor
application is saved and re-initialized, so a following `GET` catalog includes
the field and the editor starts. Unknown field on DELETE is **404**. Deleting a
system or shared field is **400**.

Parent field **order** is `fields[].sequence` on the same PUT (zero-based among
parent display mappings). Omit `sequence` to leave order unchanged. A sequence
on a child field set is **400**. GET detail returns `sequence` and lists parent
fields in that order. Child field-set container order uses the dedicated
`PUT .../fieldSets/{fieldSetName}` `sequence` (see **Child field sets** below).

### Child field sets (CD-03)

Child field sets are complex-child `PSFieldSet` definitions on a content type.
`GET /services/contenttypes/{idOrName}` returns both the legacy name list
`childFieldSets` and `fieldSets` rows with `name`, `label`, `errorLabel`,
`repeatability` (`zeroOrMore` / `oneOrMore` / `count`), `count`, and
`sequence` (zero-based order among the parent display mapper's child-set
container mappings). All mutations require a **held** design-session lock.
Create, update, and rename return the updated `ContentTypeDetail` without
releasing the lock; delete returns **204 No Content** (lock still held). Body is
Jackson root `ContentTypeFieldSet`.

```json
{
  "ContentTypeFieldSet": {
    "name": "kid",
    "label": "Kids",
    "errorLabel": "Kids error",
    "repeatability": "count",
    "count": 2
  }
}
```

Typical flow: `POST .../lock` → `POST .../fieldSets` (or metadata PUT / rename /
delete) → (optional add local fields with `fieldSet`) → `POST .../unlock`.

- **Create** `POST /services/contenttypes/{idOrName}/fieldSets`: `name`
  required; `label` stored with trailing colon; `errorLabel`; `repeatability`
  and `count`; `sequence`; optional `initialFieldName` (defaults to a
  collision-safe `rx_<setName>`). The CMS rejects a mapped complex child set
  with zero field mappings (`CE_MISSING_MAPPINGS`), so create seeds one
  persistable local text field (display mapping + child backend table) before
  saving. Duplicate set name or explicit seed field name (case-insensitive)
  is **409**.
- **Update metadata** `PUT /services/contenttypes/{idOrName}/fieldSets/{fieldSetName}`:
  patch `label`, `errorLabel`, `repeatability`, `count`, `sequence`; omitted
  properties keep stored values. Blank label is **400**; blank `errorLabel`
  clears it; invalid repeatability/count/sequence is **400**.
- **Rename** `PUT /services/contenttypes/{idOrName}/fieldSets/{fieldSetName}/name`:
  body `{"ContentTypeFieldSet":{"name":"newName"}}`. Container ref and nested
  mapper ref follow the new name; default labels derived from the old name (for
  example `kid:`) follow; member fields and backend tables stay. Duplicate name
  is **409**.
- **Delete** `DELETE /services/contenttypes/{idOrName}/fieldSets/{fieldSetName}`:
  removes the set, member fields/display mappings, and container mapping;
  backend tables are not dropped. **204**.
- **Add fields into a set** with `fieldSet` on `POST .../fields` (above). A set
  created through `POST .../fieldSets` already provisioned its child table
  `<PARENT>_<SET>` via the seeded initial field; only an implicit set created
  by `POST .../fields` provisions the table on that first field.

To change a **local** field display label after the field exists, send
`fields[].label` on `PUT /services/contenttypes/{idOrName}` while the lock is
held. Omit `label` to leave the mapping unchanged. Blank is **400**. System and
shared field labels are **400**. Unknown field is **404**. GET detail returns
the stored UI-set label (Workbench trailing colon is stored when the value does
not already end with `:`). The Developer SPA Fields table exposes this after
**Lock**.

### Include system or shared fields (CD-04)

`POST /services/contenttypes/{idOrName}/fields/include` includes an existing
**system** or **shared** field into a content type (Workbench “include field”).
It does **not** create a local copy. After success, `GET` detail shows
`fieldType` `system` or `shared` for that field.

Requires a **held** design-session lock (`POST .../lock` first). The lock is
**not** released and is **not** stolen from another user. Catalog lookup uses
the design web service system def / shared def (read, unlocked). Persist is
`IPSContentDesignWs.saveContentTypes` only.

Typical flow: `POST .../lock` → `POST .../fields/include` → (optional further
design writes) → `POST .../unlock`.

Include body is a `ContentTypeField`:

```json
{
  "name": "sys_title",
  "fieldType": "system"
}
```

Shared fields may use a simple name or `group.field`:

```json
{
  "name": "displaytitle",
  "fieldType": "shared"
}
```

`fieldType` is required and must be `system` or `shared`. `local` is **400**
(use `POST .../fields`). Duplicate include is **409**. Unknown catalog field is
**404**. Non-Admin is **403**. Unlocked or locked by another user is **409**.
There is no SPA field-picker chrome for this surface.

### Enable or disable (CD-13)

`PUT /services/contenttypes/{idOrName}/enabled` sets whether the content type is
enabled for runtime use. This is a dedicated design action, not a read-only
catalog field. Hold the design-session lock first; save keeps the lock so you
can continue editing, then unlock.

Typical flow: `POST .../lock` → `PUT .../enabled` → (optional further design
writes) → `POST .../unlock`.

Jackson root wrap:

```json
{
  "ContentTypeEnabled": {
    "enabled": false
  }
}
```

### Type-level search indexing (CD-10)

`GET /services/contenttypes/{idOrName}/searchIndexing` and `PUT
.../searchIndexing` read and write whether items of this content type may be
indexed for search. This is the Workbench Content Type editor Properties
checkbox **Enable searching for this Content Type**. It maps the **root**
mapper field-set `isUserSearchable` flag. It is **not** the per-field
`searchable` flag already available on PUT content-type detail and local-field
create.

The flag **defaults to on** when a content type has no mapper field-set (same
as Workbench). PUT is **Admin** only and requires a **held** design-session
lock (`POST .../lock` first). The lock is **not** acquired or released by this
call. GET does not require a lock.

Typical flow: `POST .../lock` → `PUT .../searchIndexing` → (optional further
design writes) → `POST .../unlock`. Then `GET .../searchIndexing` round-trips
the saved value.

Jackson root wrap:

```json
{
  "ContentTypeSearchIndexing": {
    "searchIndexing": false
  }
}
```

Missing `searchIndexing` on PUT is **400**. Unlocked or another user's lock is
**409**. Unknown type is **404**. Non-Admin PUT is **403**. The Developer SPA
Content type detail **Search indexing** checkbox uses this GET/PUT after
**Lock** (see [Developer Content Types](id:admin-developer-content-types)). It
is distinct from the per-field **Searchable** column.

### Icon strategy (CD-11)

`GET /services/contenttypes/{idOrName}/icon` reads the content type **icon
strategy**. `PUT /services/contenttypes/{idOrName}/icon` sets it. This is a
dedicated design action (Workbench Properties tab: None / Specified file /
From File Field). Bulk `PUT /services/contenttypes/{idOrName}` does **not**
change the icon. The Developer SPA **Content types** detail **Icon strategy**
control (after lock) uses this path. There is no binary upload —
`value` is a file path/name or a file field name only.

Hold the design-session lock first for PUT; save keeps the lock so you can
continue editing, then unlock.

Typical flow: `POST .../lock` → `PUT .../icon` → (optional further design
writes) → `POST .../unlock`. `GET .../icon` does not require a lock.

`source` values:

| `source` | `value` | Meaning |
|----------|---------|---------|
| `none` | omitted / empty (cleared) | No content-type icon |
| `specified` | required file path or name | Use that icon file |
| `fromFileField` | required file field name | Derive the icon from that file field's extension |

A blank `value` when `source` is not `none` is **400**. An unknown `source` is
**400**. An unlocked type (or a lock held by another user) is **409** — the
lock is not stolen. Missing types are **404**. Non-Admin PUT is **403**.

Jackson root wrap:

```json
{
  "ContentTypeIcon": {
    "source": "specified",
    "value": "rx_resources/images/ContentTypeIcons/page.gif"
  }
}
```

`GET /services/contenttypes` (the catalog list) may be a JSON array or a Jackson
root envelope (`ContentTypeList` and/or `ContentType`). The Developer **Content
Types** catalog unwraps those shapes so the table loads (and the first row can
open Object ACL). Clients must not assume a bare array or call `.map` on the
raw object.

List and detail JSON list fields (`fields`, `childFieldSets`, `fieldSets`,
`allowedWorkflows`, `allowedTemplates`, `designGaps`) are arrays. GET detail lists each field
exactly once: parent rows carry no `fieldSet`, complex-child rows carry their
set name (and the set is named in `childFieldSets`). Some Jackson/JAXB envelopes
historically serialize a one-item list as a single object, a
`{ NamedObjectRef: … }` / `{ ContentTypeField: … }` / `{ DesignGap: … }` wrapper,
or an empty-collection bean (`{ "empty": false }`). **Developer → Content Types**
detail treats those non-array shapes as an empty list or unwraps the single item.
The content type form stays on screen (or shows an in-panel error). It does
**not** replace the Content Types section with **Unable to load Content Types**.
Capability gaps still render as the human-readable **message** (fallback **code**).

### Allowed workflows (CD-08)

`PUT /services/contenttypes/{idOrName}/allowedWorkflows` replaces the content
type's allowed-workflow associations. Hold the design-session lock first; save
keeps the lock so you can continue editing, then unlock. This dedicated action
does **not** acquire or release the lock. The Developer SPA **Content types**
detail chrome uses this PUT after **Lock** (not the generic content-type PUT)
when the allowed-workflow set changes.

Typical flow: `POST .../lock` → `PUT .../allowedWorkflows` → (optional further
design writes) → `POST .../unlock`.

Jackson root wrap:

```json
{
  "ContentTypeWorkflows": {
    "allowedWorkflows": [
      { "name": "Simple Workflow", "guid": { "stringValue": "0-23-4" } }
    ],
    "defaultWorkflow": { "name": "Simple Workflow" }
  }
}
```

| Status | Typical meaning |
|--------|-----------------|
| `200` | Updated; response is `ContentTypeDetail` with the new `allowedWorkflows` / `defaultWorkflow`; lock still held |
| `400` | Missing `allowedWorkflows`, unknown workflow id/name, invalid id, or wildcard name |
| `403` | Caller is not Admin |
| `404` | Content type not found |
| `409` | No design lock, or locked by another user |
| `500` | Unexpected error (not inferred from names that happen to contain "lock") |

The **workflow → content type** side of the same association (SY-06) is a separate Admin
surface under `/services/workflows/{idOrName}/allowedContentTypes`. See
[Workflow allowed content types (SY-06)](#workflow-allowed-content-types-sy-06). Do not use
CD-08 to replace associations for every content type when editing from a workflow; use SY-06
instead.

### Allowed templates (CD-12)

`PUT /services/contenttypes/{idOrName}/allowedTemplates` replaces the content type's
allowed template associations. Body is a JSON array of named refs (`name` and/or
`guid`). Full-replace semantics: the supplied list becomes the new set; an empty
array clears associations.

Typical flow:

1. Hold a design lock on the content type (`POST .../lock` from Developer, or SOAP/Workbench).
2. `PUT /services/contenttypes/{idOrName}/allowedTemplates` with the new set.
3. `GET` the same path (or `GET /services/contenttypes/{idOrName}`) to confirm.
4. Release the design lock when editing is finished.

**Developer → Content types** detail chrome follows that flow after **Lock**: add or
remove existing template names/GUIDs, **Save content type** (dedicated PUT, then GET
lists the new set), then **Unlock**. Save is disabled until the lock is held; the
product does not steal another user's lock. See [Developer Content Types](id:admin-developer-content-types).

`409` means the current session user does not hold the design lock. `400` means
a template id or name in the body does not exist. The lock stays held after a
successful PUT so further association or design edits can continue.

Bulk detail save ordering: `PUT /services/contenttypes/{idOrName}` with a
non-null `allowedTemplates` list validates every template ref **before** the
content-type save — an unknown name/guid is **400** with nothing persisted.
The association write itself still runs after the content-type save, so a
failure inside that write returns **500** describing partial success; retry
just the template update with `PUT .../allowedTemplates` (the lock is still
held).

### Item-level exits and validations (CD-09)

`GET /services/contenttypes/{idOrName}/itemExits` returns item-level **input
translations**, **output translations**, **validations**, and dataset-pipe
**pre/post exits** (Workbench Content Type Properties tab). No lock is
required. Empty arrays mean none are configured.

Each exit is an object with `extension` (fully-qualified ref such as
`Java/global/percussion/content/sys_cleanReservedHtmlClasses`), optional `name`,
`parameters[]` (`name`/`value`), writable `applyWhen` rules on translations and
validations (same shape as field-rule conditionals), a GET `condition` summary,
optional `maxErrorsToStop`, and a human-readable `summary`.
`maxErrorsToStopValidation` is the item-validation stop count. Pipe pre/post
exits ignore `applyWhen`.

Item-level **input** translations and **pre-exits** must implement
`IPSRequestPreProcessor` / `IPSItemInputTransformer`. Item-level **output**
translations and **post-exits** must implement `IPSResultDocumentProcessor`.
Field-level UDFs such as `Java/global/percussion/generic/sys_ToUpperCase`
belong on `PUT .../fields/{field}/ruleExpressions`, not on this item-level
path — using them here fails design-save validation (**400**).

`PUT` on the same path replaces `inputTranslations`, `outputTranslations`, and
`validations` (empty list clears). Hold the design-session lock first
(`POST .../lock`). `preExits` / `postExits` omitted leave pipe extensions
unchanged; a non-null list is a full replace (content-editor pipes use the
CE-specific input-data setter; `setInputDataExtensions` is not supported on
percPage). Each exit needs a resolvable extension FQN; parameter values are
stored as literals. Unchanged GET rows keep their original apply-when and
parameter types when `applyWhen` is omitted. Send `applyWhen: []` to clear, or
a list of `{ "type": "conditional", "conditionals": [...] }` (or `type=extension`)
to write. `type=reference` and invalid operators are **400**. `CT_ITEM_EXIT_CONDITIONS`
is retired; the item-exits envelope `designGaps` is empty.

Typical flow: `POST .../lock` → `PUT .../itemExits` → `POST .../unlock`.

**Developer → Content types** detail chrome follows that flow after **Lock**: add
or remove item-level input/output translations, validations, and pipe pre/post
exits by extension FQN, edit **Apply when** on translations/validations, **Save
content type** (dedicated PUT, then GET lists the new set and apply-when), then
**Unlock**. Save is disabled until the lock is held and does not release the lock;
the product does not steal another user's lock. See
[Developer Content Types](id:admin-developer-content-types).

Jackson root wrap:

```json
{
  "ContentTypeItemExits": {
    "inputTranslations": [
      {
        "extension": "Java/global/percussion/content/sys_itemHTMLEncodeTransformer",
        "parameters": [{ "value": "sys_title" }],
        "applyWhen": [
          {
            "type": "conditional",
            "conditionals": [{ "variable": "sys_communityid", "operator": "=", "value": "1001" }]
          }
        ]
      }
    ],
    "outputTranslations": [],
    "validations": [],
    "maxErrorsToStopValidation": 10
  }
}
```

| Status | Typical meaning |
|--------|-----------------|
| `200` | GET or PUT success (PUT keeps the lock held) |
| `400` | Missing required lists, invalid extension FQN, invalid `applyWhen`, `maxErrorsToStopValidation` ≤ 0, or design-save validation (wrong item-level extension interface) |
| `403` | Caller is not Admin (PUT) |
| `404` | Content type not found |
| `409` | No design lock, or locked by another user |
| `500` | Design service or server failure |

Content type **detail** no longer emits a `CT_ITEM_EXITS` design gap now that
this dedicated path and the Developer Content Types detail chrome consume it
after a held design lock (CD-09; retired in #8735). Apply-when on
translations/validations is writable on `PUT .../itemExits`.

### Field rule expressions (CD-05–07)

Content type **detail** field rows include boolean rule **flags** and, when rules exist,
human-readable **expression summaries**. Those summary strings are **not** written by
`PUT /contenttypes/{idOrName}`. Use the dedicated field path to persist rules.

| Field | Meaning |
|-------|---------|
| `hasValidation` / `validationExpression` | Validation rules present / summary of conditionals or extension calls |
| `hasVisibilityRules` / `visibilityExpression` | Visibility rules present / summary |
| `hasInputTranslation` / `inputTranslationExpression` | Input transform present / extension call summary |
| `hasOutputTranslation` / `outputTranslationExpression` | Output transform present / extension call summary |
| `control` | Display control name |
| `controlPropertyNames` | Control parameter names (compat; prefer `controlProperties`) |
| `controlProperties` | Control parameter **name and value** pairs |

`GET /services/contenttypes/{idOrName}/fields/{fieldName}/ruleExpressions` returns the
structured rules for one field, including field-validation `applyWhen` and read-only
(editability) `readOnlyRules`. No design lock is required. Empty arrays mean none. `404`
means the content type or field was not found. GET also repeats the same summary strings
as the detail field row.

`PUT` on the same path replaces validation, visibility, input/output translation
expressions, and optional apply-when and read-only rules. Hold the design-session lock
first; save keeps the lock so you can continue editing, then unlock.

Typical flow: `POST .../lock` → `PUT .../fields/{fieldName}/ruleExpressions` → (optional
further design writes) → `POST .../unlock`.

Jackson root wrap:

```json
{
  "ContentTypeFieldRuleExpressions": {
    "fieldName": "sys_title",
    "validation": [
      {
        "type": "conditional",
        "conditionals": [
          { "variable": "sys_title", "operator": "<>", "value": "" }
        ]
      }
    ],
    "visibility": [],
    "inputTranslation": [
      {
        "extension": "Java/global/percussion/generic/sys_ToUpperCase",
        "parameters": [{ "value": "sys_title" }]
      }
    ],
    "outputTranslation": [],
    "applyWhen": [
      {
        "type": "conditional",
        "conditionals": [
          { "variable": "sys_workflowid", "operator": "=", "value": "5" }
        ]
      }
    ],
    "applyWhenIfFieldEmpty": false,
    "readOnlyRules": [
      {
        "type": "conditional",
        "conditionals": [
          { "variable": "sys_communityid", "operator": "=", "value": "10" }
        ]
      }
    ],
    "readOnlyRulesExpression": "sys_communityid = 10"
  }
}
```

`validation`, `visibility`, `inputTranslation`, and `outputTranslation` are required on
PUT (empty list clears). Rule `type` is `conditional`, `extension`, or `reference`
(validation only; visibility, apply-when, and read-only rules reject `reference`).
Conditional `variable` / `value` are stored as text literals. Operator `!=` is accepted
as `<>`. Invalid operators are **400**.

`applyWhen` is the field-validation apply-when list (same conditional/extension
shape as visibility). GET always returns it (empty means none). On PUT, an empty
list **clears**; omit **preserves** the current apply-when. `applyWhenIfFieldEmpty`
is the Workbench “apply if field is empty” flag. The `CT_FIELD_RULE_APPLY_WHEN`
design gap is removed now that apply-when is writable.

`readOnlyRules` is the Workbench fifth field rule editor (editability). GET always
returns it (empty means none), mapped from the field display mapping's `PSUISet`
read-only rule collection. On PUT, an empty list **clears**; omit **preserves** the
current read-only rules. Rule order is preserved. `type=reference` and invalid
operators are **400**.

| Status | Typical meaning |
|--------|-----------------|
| `200` | GET envelope, or PUT replaced (lock still held) |
| `400` | Missing required lists, invalid rule, or invalid apply-when/readOnlyRules operator |
| `403` | Caller is not Admin (PUT) |
| `404` | Content type or field not found |
| `409` | No design lock, or locked by another user |
| `500` | Unexpected error |

**Developer → Content types** detail chrome edits these four lists plus
**apply-when** as expression **text** after **Lock** (one line per rule or
extension call), and edits **read-only (editability)** rules with row
add/edit/reorder/remove controls. **Save content type** calls this PUT, then GET
reflects the new expressions, apply-when, and read-only rules. Save stays
disabled until the lock is held; the product does not steal another user's lock.
This is not the Workbench visual rule builder. See [Developer Content Types](id:admin-developer-content-types).

Control property **values** and the field **choice catalog** use the dedicated
CD-07 path below and the Developer Content Types **Control property values** /
**Choice catalog** chrome after a held lock. A properties-only save omits
`choices` so catalogs stay unchanged. When the operator edits the catalog, Save
sends `choices` (including filter, null-entry, and default-selected);
`type: none` clears. See [Developer Content Types](id:admin-developer-content-types).

### Control property values (CD-07)

`GET /services/contenttypes/{idOrName}/fields/{fieldName}/controlProperties` returns the
display-control parameter **values** (not names only) and the field's choice catalog.
No design lock is required. `404` means the content type or field mapping was not found.

`PUT` on the same path replaces property values. Hold the design-session lock first; save
keeps the lock so you can continue editing, then unlock.

Typical flow: `POST .../lock` → `PUT .../fields/{fieldName}/controlProperties` → (optional
further design writes) → `POST .../unlock`.

Jackson root wrap:

```json
{
  "ContentTypeFieldControlProperties": {
    "fieldName": "sys_title",
    "control": "sys_DropDownSingle",
    "properties": [
      { "name": "height", "value": "200" }
    ],
    "choices": {
      "type": "local",
      "sortOrder": "ascending",
      "entries": [
        { "value": "open", "label": "Open" }
      ],
      "nullEntry": {
        "value": "",
        "label": "None",
        "includeWhen": "always",
        "sortOrder": "first"
      },
      "defaultSelected": [
        { "type": "nullEntry" },
        { "type": "text", "text": "open" }
      ],
      "filter": {
        "dependentFields": [
          { "fieldRef": "sys_communityid", "dependencyType": "optional" }
        ],
        "lookupHref": "../sys_lookup/filter.xml",
        "lookupName": "choiceFilter"
      }
    }
  }
}
```

`properties` is required on PUT (empty list clears parameters). `choices` omitted leaves
the catalog unchanged. Choice `type` is `global` (keyword table id in `globalId`),
`local` (inline `entries`), `lookup` / `internalLookup` (`lookupHref`), or `tableinfo`
(`table` with `tableName` / `labelColumn` / `valueColumn`). `type: none` clears the
catalog. When `choices` is present, `filter`, `nullEntry`, and `defaultSelected` are
written as part of that replace (omit/null/empty clears those extras). `filter.dependentFields`
need `fieldRef` plus `dependencyType` `optional` or `required`, and `lookupHref`.
`nullEntry.includeWhen` is `always` or `onlyIfNull`; `nullEntry.sortOrder` is `first`,
`last`, or `sorted`. `defaultSelected[].type` is `nullEntry`, `sequence` (needs
`sequence` ≥ 0), or `text` (needs `text`).

| Status | Typical meaning |
|--------|-----------------|
| `200` | GET envelope, or PUT replaced (lock still held) |
| `400` | Missing `properties`, invalid choice catalog, or field has no display control |
| `403` | Caller is not Admin (PUT) |
| `404` | Content type or field not found |
| `409` | No design lock, or locked by another user |
| `500` | Unexpected error |

## Shared fields (design catalog)

Content-editor **shared field groups** (Workbench shared field files, CD-15) are a
separate design object from content types. Public REST exposes a catalog **and write**
under `/services/sharedfields`. Load and save use the same content **design** web
service as Workbench (`IPSContentDesignWs.loadContentEditorSharedDef` /
`saveContentEditorSharedDef`). Writes acquire the shared-definition design lock for
the request and **release** it on save (unlike content-type PUT, which requires a
previously held lock).

**Admin (Design) only.** There is no global JAX-RS Admin filter on this path — the
sitemanage adaptor checks `IPSUserService.isAdminUser` for the current user and maps
a non-Admin caller to **403**. **Developer → Shared Fields** chrome uses list,
load, create, save, and delete for **groups**, plus nested field add/delete and
control-property / choice save on detail (see [Developer Shared Fields](id:admin-developer-shared-fields)).
Nested field create/delete persist a backend column
mapping and a default `sys_EditBox` display mapping. Control property **values**
and optional choice catalogs use `GET`/`PUT
.../fields/{fieldName}/controlProperties` (CD-15 / CD-07 on shared defs).
Field-level validation, visibility, input/output translation, apply-when, and
read-only (editability) rules use `GET`/`PUT
.../fields/{fieldName}/ruleExpressions` with the same shared rule DTO as content
types (`ContentTypeFieldRuleExpressions`, CD-15 / CD-05–07).
System-def field-property save and field create/delete are a
separate catalog (`PUT /services/systemdef`, `POST /services/systemdef/fields`,
`DELETE /services/systemdef/fields/{fieldName}`, CD-16).

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/sharedfields` | List shared field groups (`name`, `filename`, `fieldCount`) |
| `GET` | `/services/sharedfields/{idOrName}` | Load one group by **name** (case-insensitive). Shared groups have no numeric design id on this catalog. |
| `POST` | `/services/sharedfields` | Create an empty shared field group (`name` required, unique, no spaces). Optional `filename` defaults to `{name}.xml`. |
| `PUT` | `/services/sharedfields/{idOrName}` | Save filename, optional rename (`body.name`), and patches to **existing** fields (`searchable`, occurrence / required). Null `fields` leaves the catalog unchanged. Does not create or delete fields. |
| `DELETE` | `/services/sharedfields/{idOrName}` | Delete the group (**204**). |
| `POST` | `/services/sharedfields/{idOrName}/fields` | Add a field to an existing group (`name` required, unique across shared groups). Optional `dataType` defaults to `text`. Optional `searchable` and occurrence / required use the same rules as PUT patches. |
| `DELETE` | `/services/sharedfields/{idOrName}/fields/{fieldName}` | Remove a field and its display mapping (**204**). |
| `GET` | `/services/sharedfields/{idOrName}/fields/{fieldName}/controlProperties` | Control parameter **name/value** pairs and the choice catalog for one shared field (CD-15). No lock required. Empty `properties` means none. `choices` omitted when none. **Developer → Shared Fields** detail loads and saves this envelope. |
| `PUT` | `/services/sharedfields/{idOrName}/fields/{fieldName}/controlProperties` | **Admin** (CD-15). Acquires the shared-definition lock for this request and **releases** it on save. Full replace of `properties` (empty clears). `choices` omitted leaves the catalog unchanged; `type: none` clears. Blank group or field path name is **400**. **409** if the shared def is locked by another user. |
| `GET` | `/services/sharedfields/{idOrName}/fields/{fieldName}/ruleExpressions` | Field-level validation, visibility, input/output translation, apply-when, and read-only (editability) rules for one shared field (CD-15, shared `ContentTypeFieldRuleExpressions` DTO). No lock required. Empty lists mean none. Unknown group or field is **404**; unsafe names are **403**/**404** as above. |
| `PUT` | `/services/sharedfields/{idOrName}/fields/{fieldName}/ruleExpressions` | **Admin** (CD-15). Acquires the shared-definition lock for this request and **releases** it on save. `validation`, `visibility`, `inputTranslation`, and `outputTranslation` are required (empty clears). `applyWhen` / `readOnlyRules` omitted preserve and empty clears; `type=reference` is rejected on visibility/read-only and invalid operators are **400**. Unknown group or field is **404**. **409** if another user holds the lock. |

`{idOrName}` is the shared field group name (for example a product set such as
`shared`). Path separators and `..` are rejected as not found (**404**), not as a
directory listing. A blank path name on PUT or DELETE is **400** (same invalid-name
rule as POST).

Create body is a `SharedFieldGroupDetail`:

```json
{
  "name": "customShared",
  "filename": "customShared.xml"
}
```

PUT may include `fields[]` to patch existing fields by `name`. Unknown field names
are **400**. PUT does **not** create or delete fields — use nested POST/DELETE
`.../fields`. Field `name` on create must start with a letter and may contain
letters, digits, or underscore (no spaces or path characters). Duplicate field
names (case-insensitive, including names already defined in another shared group)
are **409**. `occurrence` and `required` map to the same dimension: when both are
sent they must agree (`required=true` with `required` / `oneOrMore`;
`required=false` with `optional` / `zeroOrMore` / `count`) or the request is
**400**. `occurrence` is applied when present; `required` is used only when
`occurrence` is omitted.

Add-field body is a `SharedFieldSummary`. Besides `name`, `dataType`,
`searchable`, `required`, and `occurrence`, it accepts `label`, `control`,
`storageSize`, `defaultValue`, `mimeTypeMode`, `mimeTypeValue`, `mnemonic`,
`errorLabel`, `showInPreview`, `showClearBinary`, `includeInMultiFieldQuery`,
`visibleToGlobalQuery`, `enableTransformation`, and
`tokenizeSearchContent`. Omitted properties use sensible defaults (`name:` label,
`sys_EditBox` control, `50` storage size for text); `PUT
/services/sharedfields/{name}` patches existing fields with the same property
names (omitted values stay unchanged; storage size must match the stored value):

```json
{
  "name": "rx_note",
  "dataType": "text",
  "searchable": true,
  "required": false
}
```

### Response shape

List entries use `SharedFieldGroupSummary`. Detail uses `SharedFieldGroupDetail`:

- `name`, `filename`
- `fields[]`: `name`, `dataType`, `searchable`, `required`, `readOnly`, `occurrence`
  (`optional` / `required` / `oneOrMore` / `zeroOrMore` / `count` / `unknown`),
  and field properties `label`, `control`, `storageSize`, `defaultValue`,
  `mimeTypeMode`, `mimeTypeValue`, `mnemonic`, `errorLabel`, `showInPreview`,
  `showClearBinary`, `includeInMultiFieldQuery`, `visibleToGlobalQuery`,
  `enableTransformation`, `tokenizeSearchContent`
- `designGaps[]` structured `{ code, message }` — remaining gap when present:
  `SF_SYSTEM_DEF_SEPARATE` (system-def / global fields is a separate catalog,
  **Developer → System definition**).
  **Developer → Shared Fields** chrome can create, save, and delete a **group**,
  add or delete nested fields, and save control properties / choices (this
  catalog). Nested POST/DELETE `.../fields` and GET/PUT `.../controlProperties`
  are the write paths. System-def field-property save is
  `PUT /services/systemdef`; field create/delete are
  `POST /services/systemdef/fields` and `DELETE /services/systemdef/fields/{fieldName}`.

Control property GET/PUT uses Jackson wrap `SharedFieldControlProperties` (same
nested `properties` / `choices` shape as content-type CD-07). Typical write:

```json
{
  "SharedFieldControlProperties": {
    "properties": [
      { "name": "height", "value": "200" }
    ]
  }
}
```

Omit `choices` to leave the catalog unchanged. Send `"choices": { "type": "none" }`
to clear it.

Prefer the generated OpenAPI schema as the integration source of truth.

### Status codes and authorization

| Status | Typical meaning |
|--------|-----------------|
| `200` | List (possibly empty), group detail, create, save, add-field, or control-property GET/PUT |
| `204` | Group or field deleted |
| `400` | Invalid name/filename (including blank path name on PUT/DELETE), unknown field on PUT group, invalid field name/`dataType`, conflicting `occurrence`/`required`, missing `properties` on control PUT, or invalid choice catalog |
| `403` | Caller is not Admin, or the request has no session/user (writes) |
| `404` | Group or field not found (unknown or unsafe name). Non-Admin callers receive **403**, not 404 |
| `409` | Duplicate group or field name, or the shared definition is locked by another user |
| `500` | Design service or server failure |

Authenticated non-Admin sessions (Editor, Contributor, and similar) must not read or
write this catalog. Callers should treat 403 as “no Design Admin rights,” not as a
missing group. Treat 409 as “retry after the other designer releases the shared-def
lock” (Workbench also locks the whole shared definition, not one group).

## System definition (design catalog)

Content-editor **system definition** (Workbench global / system fields, CD-16) is a
singleton design object. Public REST exposes a catalog **and write** under
`/services/systemdef`. Load and save use the same content **design** web
service as Workbench (`IPSContentDesignWs.loadContentEditorSystemDef` /
`saveContentEditorSystemDef`). Writes acquire the system-definition design lock for
the request and **release** it on save (same request-lock pattern as shared-field
PUT; unlike content-type PUT, which requires a previously held lock). The
Developer SPA **System definition** chrome uses these calls for field save /
add / delete, field **control properties**, **stylesheet** associations, and
**application-flow** redirects — see
[Developer System Def](id:admin-developer-system-def).

**Admin (Design) only.** There is no global JAX-RS Admin filter on this path — the
sitemanage adaptor checks `IPSUserService.isAdminUser` for the current user and maps
a non-Admin caller to **403**. Nested field create/delete persist a backend column
mapping (default table `CONTENTSTATUS`) and a default `sys_EditBox` display
mapping. **POST** creates the `CONTENTSTATUS` column when it is absent; **DELETE**
drops that column when present and still saves the XML catalog if the column is
already missing. Other `DROP COLUMN` failures (permissions, lock, or connection)
fail the request with **500** and do **not** save the catalog. A **PUT** with a
null or empty `fields` array does not rewrite
the system-definition file (the catalog is unchanged). Control property
**values** and optional choice catalogs use `GET`/`PUT
/services/systemdef/fields/{fieldName}/controlProperties`. Field-level
validation, visibility, input/output translation, apply-when, and read-only
(editability) rules use `GET`/`PUT
/services/systemdef/fields/{fieldName}/ruleExpressions` with the shared
`ContentTypeFieldRuleExpressions` DTO. Command-handler
**stylesheet** associations use `GET`/`PUT /services/systemdef/stylesheets`.
Command-handler **application-flow** redirects use `GET`/`PUT
/services/systemdef/applicationFlow`.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/systemdef` | Load the system definition field catalog (`fieldCount`, `cacheTimeoutMinutes`, `fields[]`) |
| `PUT` | `/services/systemdef` | Patch **existing** fields (`searchable`, occurrence / required, and field properties `label`, `control`, `storageSize`, `defaultValue`, `mimeTypeMode`, `mimeTypeValue`, `mnemonic`, `errorLabel`, `showInPreview`, `showClearBinary`, and FTS flags; omitted values stay unchanged). Null or empty `fields` leaves the catalog unchanged. Does not create or delete fields. |
| `POST` | `/services/systemdef/fields` | Add a field (`name` required, unique). Optional `dataType` defaults to `text`; optional `searchable`, occurrence / required, and the same field properties as PUT patches (`label`, `control`, `storageSize`, `defaultValue`, `mimeTypeMode`, `mimeTypeValue`, `mnemonic`, `errorLabel`, `showInPreview`, `showClearBinary`, and FTS flags). |
| `DELETE` | `/services/systemdef/fields/{fieldName}` | Remove a field and its display mapping (**204**). |
| `GET` | `/services/systemdef/fields/{fieldName}/controlProperties` | Control parameter **name/value** pairs and the choice catalog for one system field (CD-16). No lock required. Empty `properties` means none. `choices` omitted when none. Path separators and `..` are **404**. |
| `PUT` | `/services/systemdef/fields/{fieldName}/controlProperties` | **Admin** (CD-16). Acquires the system-definition lock for this request and **releases** it on save. Full replace of `properties` (empty clears). `choices` omitted leaves the catalog unchanged; `type: none` clears. Blank field path name is **400**. **409** if the system def is locked by another user. |
| `GET` | `/services/systemdef/fields/{fieldName}/ruleExpressions` | Field-level validation, visibility, input/output translation, apply-when, and read-only (editability) rules for one system field (CD-16, shared `ContentTypeFieldRuleExpressions` DTO). No lock required. Empty lists mean none. Path separators and `..` are **404**. |
| `PUT` | `/services/systemdef/fields/{fieldName}/ruleExpressions` | **Admin** (CD-16). Acquires the system-definition lock for this request and **releases** it on save. `validation`, `visibility`, `inputTranslation`, and `outputTranslation` are required (empty clears). `applyWhen` / `readOnlyRules` omitted preserve and empty clears; `type=reference` is rejected on visibility/read-only and invalid operators are **400**. Unknown field is **404**. **409** if another user holds the lock. |
| `GET` | `/services/systemdef/stylesheets` | Command-handler default stylesheet hrefs and conditional stylesheet entries (`href` + `conditions[]` clauses) (CD-16). No lock required. |
| `PUT` | `/services/systemdef/stylesheets` | **Admin** (CD-16). Acquires the system-definition lock for this request and **releases** it on save. Full replace of `handlers`. Omitted handlers (or blank `href`) are removed. At least one remaining handler with a valid `file:../sys_resources/stylesheets/*.xsl` or `file:../rx_resources/stylesheets/*.xsl` href is required (**400**). Per handler, omitted `conditionals` preserve stored conditionals; a provided list (including `[]`) replaces them in order. Each conditional requires a valid stylesheet `href` and at least one clause (`variable` + `operator`; `value` optional for `IS NULL` / `IS NOT NULL`). Duplicate handler names, invalid condition clauses, and extra `..` / non-file schemes are **400**. **409** if the system def is locked by another user. |
| `GET` | `/services/systemdef/applicationFlow` | Command-handler default application-flow hrefs and conditional redirect entries (`href` + `conditions[]` clauses) (CD-16). No lock required. Empty href means an empty default path (Workbench empty MakeAbsLink first param). |
| `PUT` | `/services/systemdef/applicationFlow` | **Admin** (CD-16). Acquires the system-definition lock for this request and **releases** it on save. Full replace of `handlers`. Omitted handlers are removed. Empty `href` keeps the handler with an empty default path. At least one remaining handler is required (**400**). Default and conditional hrefs must be empty or a relative `../sys_*` / `../rx_*` CMS app path ending in `.html` / `.xml` / `.jsp`. Per handler, omitted `conditionals` preserve stored conditionals; a provided list (including `[]`) replaces them in order. Each conditional requires at least one clause (`variable` + `operator`). Duplicate handler names, invalid condition clauses, and extra `..` / schemes / absolute paths are **400**. **409** if the system def is locked by another user. |

PUT may include `fields[]` to patch existing fields by `name`. Unknown field names
are **400**. PUT does **not** create or delete fields — use nested POST/DELETE
`.../fields`. Field `name` on create must start with a letter and may contain
letters, digits, or underscore (no spaces, path characters, or SQL reserved
words such as `SELECT`, `USER`, `TABLE`, or `ORDER`). Duplicate field
names (case-insensitive) are **409**. `occurrence` and `required`
map to the same dimension: when both are sent they must agree (`required=true`
with `required` / `oneOrMore`; `required=false` with `optional` / `zeroOrMore` /
`count`) or the request is **400**. `occurrence` is applied when present;
`required` is used only when `occurrence` is omitted. `dataType`, `readOnly`, and
`cacheTimeoutMinutes` are read-only on PUT. System-mandatory and system-internal
fields cannot be deleted (**400**). Unknown `{fieldName}` on DELETE is **400**.

Example PUT body:

```json
{
  "fields": [
    { "name": "sys_title", "searchable": true, "occurrence": "required" }
  ]
}
```

Add-field body is a `SystemDefFieldSummary`:

```json
{
  "name": "sys_custom",
  "dataType": "text",
  "searchable": true,
  "required": false
}
```

### Response shape

Detail uses `SystemDefDetail`:

- `fieldCount`, `cacheTimeoutMinutes` (read-only)
- `fields[]`: `name`, `dataType`, `searchable`, `required`, `readOnly`, `occurrence`
  (`optional` / `required` / `oneOrMore` / `zeroOrMore` / `count` / `unknown`)
- `designGaps[]` structured `{ code, message }` — remaining gap when present:
  `SYS_SHARED_FIELDS_SEPARATE` (shared-field groups are a separate catalog)

Control property GET/PUT uses Jackson wrap `SystemDefControlProperties` (same
nested `properties` / `choices` shape as content-type CD-07 and shared-field
control properties). Typical write:

```json
{
  "SystemDefControlProperties": {
    "properties": [
      { "name": "height", "value": "200" }
    ]
  }
}
```

Omit `choices` to leave the catalog unchanged. Send `"choices": { "type": "none" }`
to clear it.

Stylesheet GET/PUT uses Jackson wrap `SystemDefStylesheets`. Typical write
with conditional stylesheet rules:

```json
{
  "SystemDefStylesheets": {
    "handlers": [
      {
        "commandHandler": "preview",
        "href": "file:../sys_resources/stylesheets/activeEdit.xsl",
        "conditionals": [
          {
            "href": "file:../sys_resources/stylesheets/revisionEdit.xsl",
            "conditions": [
              {
                "variable": "sys_view",
                "operator": "=",
                "value": "sys_All",
                "booleanOperator": "OR"
              },
              {
                "variable": "sys_view",
                "operator": "=",
                "value": "sys_Content",
                "booleanOperator": "AND"
              }
            ]
          }
        ]
      }
    ]
  }
}
```

PUT is a full replace of the command-handler set. Conditional stylesheet
entries are returned on GET with their `href` and flattened condition clauses
(`variable`, `operator`, `value`, `booleanOperator`; aliases `!=`/`==` are
accepted as `<>`/`=`; joins are `AND`/`OR`). Per handler, omit `conditionals`
to preserve stored conditionals unchanged (including extension-rule rules),
or send the list (including `[]` to clear) to replace them in order. Each
conditional requires a valid stylesheet `href` and at least one clause.

Application-flow GET/PUT uses Jackson wrap `SystemDefApplicationFlow`. Typical
write:

```json
{
  "SystemDefApplicationFlow": {
    "handlers": [
      {
        "commandHandler": "relate",
        "href": "../sys_cx/mainpage.html",
        "conditionals": [
          {
            "href": "../sys_action/checkoutedit.xml",
            "conditions": [
              {
                "variable": "sys_relationshiptype",
                "operator": "=",
                "value": "NewCopy",
                "booleanOperator": "OR"
              }
            ]
          }
        ]
      }
    ]
  }
}
```

PUT is a full replace of the command-handler set. Existing `sys_MakeAbsLink`
defaults keep their converter and other parameters; only the first text path is
updated. Conditional redirects are returned on GET with their `href` and
condition clauses; per handler omit `conditionals` to preserve stored
conditionals or send the list (including `[]` to clear) to replace them in
order. A conditional entry whose `href` and clauses are unchanged is reused
verbatim (keeping its converter and parameters); a conditional whose `href` is
edited is rebuilt as a plain path request. Omitted handlers are removed.

Prefer the generated OpenAPI schema as the integration source of truth.

### Status codes and authorization

| Status | Typical meaning |
|--------|-----------------|
| `200` | Catalog, save, add-field, control-property GET/PUT, stylesheet GET/PUT, or application-flow GET/PUT |
| `204` | Field deleted |
| `400` | Missing body, unknown field on catalog PUT, invalid name/`dataType` (including SQL reserved identifiers), conflicting `occurrence`/`required`, delete of a system-mandatory / system-internal field, missing `properties` on control PUT, blank field path name on control PUT, missing `handlers` on stylesheet or application-flow PUT, invalid stylesheet or application-flow href/name, duplicate command handler, invalid conditional entry (bad href, missing/empty `conditions`, blank variable/operator, invalid operator or boolean join), or emptying the stylesheet or application-flow set |
| `403` | Caller is not Admin, or the request has no session/user (writes) |
| `404` | System field not found or unsafe `{fieldName}` on control-property GET/PUT. Non-Admin callers receive **403**, not 404 |
| `409` | Duplicate field name, system definition locked by another user, or design lock required for save |
| `500` | Design service or server failure |

Authenticated non-Admin sessions (Editor, Contributor, and similar) must not read or
write this catalog. Callers should treat 403 as “no Design Admin rights.” Treat 409
as “retry after the other designer releases the system-def lock” (Workbench locks
the whole system definition).

## Templates (assembly catalog)

Assembly templates used by Design and Developer are exposed under `/services/templates`.
Create uses the modern package/manifest model — **no Widget definition XML**.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/templates` | List template summaries (design catalog) |
| `POST` | `/services/templates/summaries-by-filter` | Filter summaries (for example by content id) |
| `GET` | `/services/templates/{idOrName}` | Load design detail (source, bindings, slots, associated content types, assembler, assembly/publishing properties, and legacy variant `assemblyUrl` / `styleSheet` / `variant`) |
| `GET` | `/services/templates/{idOrName}/export` | **Admin.** AS-08 export of Workbench-equivalent design XML |
| `POST` | `/services/templates/import` | **Admin.** AS-08 import of one Workbench-equivalent `assembly-template` XML |
| `PUT` | `/services/templates/{idOrName}` | **Admin.** Update label, description, source, assembler, legacy variant `assemblyUrl` / `styleSheet`, assembly/publishing properties, bindings, slots, associated content types/sites (held lock required) |
| `POST` | `/services/templates/{idOrName}/lock` | **Admin.** Self-only design-session lock |
| `POST` | `/services/templates/{idOrName}/unlock` | **Admin.** Release a lock owned by this session |
| `POST` | `/services/templates` | Create a modern assembly template (`name` required, unique, no spaces) |
| `POST` | `/services/templates/{idOrName}/copy` | **Admin.** Copy a template to the new `TemplateCopy` `name` (design fields including legacy variant `assemblyUrl` / `styleSheet`, source, bindings, slots, content-type associations; source not modified; sites not copied) |
| `DELETE` | `/services/templates/{idOrName}` | Delete a modern assembly template (204; no Widget XML) |

`POST /services/templates/summaries-by-filter` accepts a wrapped `TemplateFilter` with
`contentId`, `contentTypeId`, `siteId`, `communityId`, and `workflowId`. Populated
(`> 0`) fields narrow the result by intersection: `contentId` resolves the item's
content type, `contentTypeId` matches content-type template associations, `siteId`
matches site–template associations, `communityId` matches templates visible to that
community through ACLs, and `workflowId` matches templates for content types allowed
in that workflow. Zero/omitted fields are ignored; when no field is populated all
templates are returned. An unknown content item or community is **404**; template
lookup failures are **500**.

Create body is a Jackson-wrapped `TemplateDetail`:

```json
{
  "TemplateDetail": {
    "name": "site.html.snippet",
    "label": "HTML snippet",
    "description": "Modern HTML-first template",
    "assembler": "Java/global/percussion/assembly/htmlAssembler",
    "templateType": "Local",
    "outputFormat": "Page",
    "aaType": "AutoIndex",
    "mimeType": "text/html",
    "charset": "UTF-8",
    "locationPrefix": "/prefix/",
    "locationSuffix": ".html",
    "publishWhen": "Always",
    "globalTemplateUsage": "Defined",
    "globalTemplate": { "stringValue": "0-4-42" }
  }
}
```

When `assembler` is omitted, the server defaults to HTML-first
(`Java/global/percussion/assembly/htmlAssembler`); omitted `templateType`/`outputFormat`
default to `Shared`/`Snippet` and blank `mimeType` to `text/html`. Enum fields validate
against their canonical names (case-insensitive; **400** on unknown/blank). `globalTemplate`
accepts a template GUID (`{ "stringValue": "0-4-42" }` or `type` 4 + `uuid`) that must
resolve to an existing template; `{}` clears it on `PUT`. Optional `charset`,
`locationPrefix`, `locationSuffix`, and `mimeType` blank on `PUT` clear the stored value.
`400` is returned for a missing/invalid name, a duplicate name, invalid enum/globalTemplate,
or (when present) unknown content-type association refs or slots. `POST` may include
`bindings`, `slots`, and `associatedContentTypes`; the Developer **New template** wizard
posts these properties plus optional slot/content-type selections. `DELETE`
`/services/templates/{idOrName}` removes the template from the assembly catalog
and returns **204**. It does **not** write Widget definition XML. `404` means the name
or id was not found (the Developer detail **Delete template** action confirms in-app
before calling it and releases any held lock first). Reading a deleted template back
(`GET /services/templates/{idOrName}`) also returns **404** with no server error —
the missing-template assembly failure maps to not-found instead of `500`.

`POST /services/templates/{idOrName}/lock` acquires a self-only design-session lock
through `IPSAssemblyDesignWs` (`lock=true`, `overrideLock=false`). Re-lock by the same
session extends the lock. `POST .../unlock` releases a lock owned by the current
session. Neither call saves the template or steals another user's lock.

`PUT /services/templates/{idOrName}` requires that lock. Typical write:

| Status | Meaning |
|--------|---------|
| `200` | Locked, or PUT saved (lock still held) |
| `204` | Unlocked |
| `400` | Invalid id/name or body |
| `403` | Caller is not Admin, or the request has no session/user |
| `404` | Unknown id or name |
| `409` | Unlocked PUT, or lock owned by another user |

`associatedContentTypes` is an array of named object refs (`name`, `label`, `guid`). GET
always includes it (empty when none). PUT replaces the set when the field is present;
empty \[]\ clears (bound before CXF UNWRAP_ROOT_VALUE so it is not treated as omit); omit preserves. A Developer Templates **Remove** then **Save** must PUT
the remaining array (including `[]`); the server keys replace by content-type UUID and
locks each content type with its **catalog** GUID from `findContentTypes` (never a
host-0 rebuild of the association descriptor, which made add persist and remove no-op).
Unknown content-type name or guid is **400** and does not persist other PUT
fields. Guid-only refs may omit `name`. GET may emit `TPL_CT_ASSOC_LOAD` when
association load fails. Template detail `designGaps` no longer includes
`TPL_CONTENT_TYPE_ASSOC`.

### Template design XML export (AS-08)

`GET /services/templates/{idOrName}/export` is the Workbench **export template** equivalent:
it returns the design-object XML for one assembly template loaded through the existing
assembly design web service (`IPSAssemblyDesignWs`). The download uses
`Content-Type: application/xml` and `Content-Disposition: attachment` with a filename
derived from the **template name** (for example `perc.page.xml`).

| Status | Meaning |
|--------|---------|
| `200` | Design XML body |
| `403` | Caller is not Admin |
| `404` | Unknown id or name |

The load is **read-only**. The server does **not** acquire or steal a design lock
(`lock=false`, `overrideLock=false`). **Import** of the same XML is
`POST /services/templates/import` (create only; name collision is **409**).
**Developer → Templates** exposes **Export XML** on template detail and **Import XML**
on the catalog. There is no Design SPA export wizard.

See also [Developer Templates](id:admin-developer-templates) and
[Design templates](id:admin-design-templates).

The Design SPA **Create template** action uses POST; **Delete** uses this DELETE. See
[Design templates](id:admin-design-templates).

## Display formats (design catalog)

Content Explorer **display format** definitions (Developer **Display Formats**) are exposed
under `/services/displayformats`. The REST layer is a thin contract over the UI **design**
web service (`IPSUiDesignWs`) — create and update use the same
`createDisplayFormats` / `loadDisplayFormats` / `saveDisplayFormats` operations SOAP uses.
Admin delete loads the format and persists component XML (Workbench processor path) so
`updateDisplayFormats` receives a document. There is no new SOAP surface. GET list/detail
remain a catalog read.

Responses include a nested `guid` object and a plain `guidString` (`host-type-uuid`) so
clients can load **Object ACL** via `GET /services/acls/object/{guid}`.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/displayformats` | List formats (optional `validForFolder` / `validForViewsAndSearches`) |
| `GET` | `/services/displayformats/{idOrName}` | Load one format by internal name or GUID string |
| `POST` | `/services/displayformats` | **Admin.** Create a format (`createDisplayFormats` then `saveDisplayFormats`) |
| `PUT` | `/services/displayformats/{idOrName}` | **Admin.** Update `label`/`displayName` and/or `description`; `columns` replaces the column list when present; `sortedColumnNames` persists default sort (with `columns` uses that column's `ascendingSort`; without `columns` matches the stored list and keeps existing direction); `allowedCommunities` replaces community visibility when present |
| `POST` | `/services/displayformats/{idOrName}/copy` | **Admin.** Copy a format to the new `name` in the `DisplayFormatCopy` body (label, description, columns, default sort, allowed communities, usage flags; source not locked or modified; packaged sources allowed) |
| `POST` | `/services/displayformats/{idOrName}/rename` | **Admin.** Rename a user format via design-WS lock/load/save (new `name` in the `DisplayFormatRename` body; packaged/system is **403**) |
| `DELETE` | `/services/displayformats/{idOrName}` | **Admin.** Delete a user format (loaded component XML persist; dependents `ignoreDependencies=false`) |

JSON wraps the list as `DisplayFormatList` (`{"DisplayFormatList":[…]}`) including the empty
catalog (`{"DisplayFormatList":[]}`, not a bare `[]`) and a single item as `DisplayFormat`.
Integrators should unwrap those envelopes and read `guid.stringValue` or `guidString` (never
assume the GUID is missing when `displayId` is present). See [Users, roles & security](id:admin-users-roles)
for the operator Object ACL steps. For each format, `properties` copies the stored
native display-format properties (for example `sortColumn`, `sortDirection`,
`sys_community`, `folders`, `RelatedContent`, `ViewsAndSearches`): `propertyId` is the
owning display id, single-valued properties populate `propertyValue`, and multi-valued
properties populate `propertyValues`.

Create (`POST /services/displayformats`) persists immediately (Workbench Finish, not an
unsaved stub) and returns **201 Created** with a `Location` header pointing at
`GET /services/displayformats/{name}`. JSON body requires `name` or `internalName` (unique,
case-insensitive; **no whitespace** or wildcards). Optional `label` / `displayName` and
`description` are applied before save. Duplicate name is **409**. Blank / whitespace /
wildcard names are **400**. Missing request session/user is **403**. Non-Admin is **403**.
The new format is then `GET /services/displayformats/{name}` **200** with **that** name
(not **404**, and not a packaged format such as `By_Author`). `GET` by the created GUID
returns the same user format.

Update (`PUT /services/displayformats/{idOrName}`) loads with a design lock
(`overrideLock=false`) and releases it on save. Name is not renamed on PUT. `label` /
`displayName` and `description` round-trip. When `columns` is present, the column list
is **replaced** (add, remove, and reorder). Each column may include `ascendingSort`
(and `descendingSort` / `sortOrder` as the same boolean). When `sortedColumnNames`
is present, it names the **default sort column** (unknown is **400**) and is stored
as Workbench `sortColumn` / `sortDirection`. The name is matched
case-insensitively and persisted in lowercase (canonical `source`). With `columns`,
the matching column's `ascendingSort` sets direction. Without `columns`, the name
must match a stored column (not silently dropped) and the existing format sort
direction is kept (default ascending). GET returns `sortedColumnNames` and
format-level `ascendingSort` / `descendingSort`. Omit `sortedColumnNames` to leave
the stored default sort unchanged. Omit `columns` to leave the stored list
unchanged. Invalid column `source` (blank, whitespace, wildcards, or path characters)
is **400**. Duplicate sources in the same list are **400**. When `allowedCommunities`
is present, community visibility is **replaced**. The value is a JSON **array** of
`{guid,name}` rows (GUID string or community name). An **empty array** is all
communities (Workbench `sys_community=-1`). Omit `allowedCommunities` to leave
visibility unchanged. There is no distinct “no communities” state — empty and
all-communities persist the same way. Unknown community is **400**. Non-Admin is
**403**. GET returns an empty array when the format is visible to all communities,
and the restricted rows when it is not. The Developer SPA edits columns, default sort, and allowed communities on
**user** formats only; packaged/system formats stay read-only in that catalog. See
[Developer Display Formats](id:admin-developer-display-formats). Usage flags on GET
(`validForFolder`, `validForViewsAndSearches`, `validForRelatedContent`) are **derived
from columns** the same way Workbench computes them — they are not independently
persisted on PUT.

Copy (`POST /services/displayformats/{idOrName}/copy`, body `{ "DisplayFormatCopy": { "name": "newName" } }`) clones label (or uses the new name when the source label equals its name), description, columns and per-column properties, default sort, allowed communities, and usage flags into a new unique format. The source is neither locked nor modified; packaged/system formats can be copied. If only catalog-summary metadata can be resolved (full columns/communities cannot be loaded), copy fails with **409** and creates nothing. Invalid name is **400**, duplicate name is **409**, missing source is **404**, and non-Admin is **403**. Rename (`POST /services/displayformats/{idOrName}/rename`, body `{ "DisplayFormatRename": { "name": "newName" } }`) loads with a design lock and changes only the internal name (case-only changes persist). Label, description, columns, default sort, allowed communities, and usage flags stay unchanged. Packaged/system source or target names are **403**; duplicate name or lock conflict is **409**; invalid name is **400**; missing source is **404**; non-Admin is **403**.

Delete (`DELETE /services/displayformats/{idOrName}`) returns **204** when the format is
removed from the catalog; a following `GET` is **404**. The REST adaptor loads the format
with a design lock, marks it for deletion, and persists the **component XML** (the same
Workbench objectstore path `updateDisplayFormats` expects). Locator-only SOAP
`deleteDisplayFormats` is not used for this REST path — that request supplies no XML
document and does not persist. Unknown id/name is **404**. A format that still has
dependents is **409**. Locked-by-another-user is **409** (the lock is not stolen).
Non-Admin is **403**. Do **not** delete packaged system formats (for example `By_Author`)
to prove this path — create a uniquely named user format with `POST`, then `DELETE` that
name.

**Developer → Display Formats** chrome creates and deletes user display formats
(and saves label / description), edits columns and **default sort** on **user**
formats, and sets **allowed communities** on **user** formats. Packaged formats
stay read-only.
The catalog lists user-created formats and omits a row after a successful REST
or SPA delete. See [Developer Display Formats](id:admin-developer-display-formats).

### Object ACL save (display format and peers)

Design-time ACLs use `/services/acls`. Production JSON uses Jackson
`WRAP_ROOT_VALUE` / `UNWRAP_ROOT_VALUE`:

| Method | Path | Envelope |
|--------|------|----------|
| `GET` | `/services/acls/object/{guid}` | Response may wrap as `{"Acl":{…}}` |
| `POST` | `/services/acls/` | Request `{"CreateAclRequest":{"objectGuid":{"stringValue":"…"},"owner":{"name":"Admin","type":"USER"}}}` |
| `PUT` | `/services/acls/bulk` | Request `{"AclList":[{…}]}` — **not** a bare JSON array |

The server binds that `{"AclList":[…]}` envelope (or a bare JSON array) to an
`AclList` instance (not a raw `java.util.ArrayList`). A JAX-RS reader, a Jackson
deserializer, and a string-body bind all accept the SPA save shape so Display Format
Object ACL Save is HTTP 200, not `ClassCastException: Cannot cast java.util.ArrayList
to AclList`. Nested `guid` / `objectGuid` objects may omit `stringValue` when
`type` and `uuid` are present.

Each ACL in the list should include `objectGuid` (and `objectType` / `objectId` when known),
plus the ACL `id` / `guid` when the object already has an ACL. The server **merges** that
payload onto the existing `PSX_ACLS` row (same SYSID / object identity) instead of inserting
a duplicate. After HTTP 200, `GET /services/acls/object/{guid}` returns `aclEntries`
including **Default**, **AnyCommunity**, and any USER you saved (for example Admin).
Entries use `principal.name` only; the principal type lives on `type.type`
(`USER`, `COMMUNITY`, `ROLE`, …). A bare array body is HTTP 400.

### ACLs by community

Two endpoints filter design-time ACLs and securable objects by community
runtime visibility (`RUNTIME_VISIBLE`). Both never return `null`: empty or
missing input yields an empty `GuidList` (HTTP 200), and an unknown community
name simply matches nothing.

| Method | Path | Parameters |
|--------|------|------------|
| `POST` | `/services/acls/community/filter` | Body: `GuidList` JSON array of ACL GUIDs (same shape as `POST /services/acls/bulk`). Query: repeatable `community` (for example `?community=Default&community=MyCommunity`). Returns the subset of the supplied ACL GUIDs whose objects are visible to at least one supplied community. |
| `GET` | `/services/acls/community` | Query: repeatable `community` (required for a non-empty result) and optional `objectType` (an `ObjectTypeEnum` name such as `TEMPLATE` or `DISPLAY_FORMAT`; omit it to match all types). Returns the GUIDs of objects visible to at least one supplied community. |

Examples:

```text
POST /services/acls/community/filter?community=Default
     body: {"GuidList":[{"stringValue":"0-17-7"},{"stringValue":"0-17-8"}]}
                                       → [{"stringValue":"0-17-7",…}] when only that ACL's
                                         object is visible

GET  /services/acls/community?community=Default&objectType=TEMPLATE
                                       → [{"stringValue":"0-4-5",…}] visible template GUIDs
```

Service failures are HTTP 500, like the other `/services/acls` endpoints. The
caller supplies community names explicitly; there is no implicit "current
user's communities" default on `GET /services/acls/community`.

## Action menus (design catalog)

Content Explorer **action menu** definitions (Developer **Action Menus**) are exposed
under `/services/actions/catalog`. Each catalog and detail row includes a nested
`guid` (`PSTypeEnum.ACTION` = 107, string form `0-107-{actionId}`) so clients can
load **Object ACL** via `GET /services/acls/object/{guid}`. When the nested Guid is
hard to bind, clients may also synthesize that same string from the numeric `id`.

Admin **write** persists through `IPSUiDesignWs` (`createActions` / `loadActions` /
`saveActions` / `deleteActions`) — the same design web service SOAP uses. Durable
rows are written to `RXMENUACTION` so Hibernate `findActionMenusTree` (GET
`/services/actions/catalog` and GET by name) includes a user menu immediately
after POST, and omits it after DELETE. There is no new SOAP surface.
**Developer → Action Menus** chrome creates and deletes user menus and saves
label / description / menuType plus Workbench **Usage**, **Command**, and
**Visibility** on user menus (`handler`, `url`, `parameters`, command/usage
`properties`, `visibilityContexts`, and `uiContexts`). Cascading children on a
user `MENU` are composed in that chrome via `PUT /services/actions/{idOrName}/children`
(ordered `ActionMenuList`; identity PUT still ignores nested `children`) —
see [Developer Action Menus](id:admin-developer-action-menus). Finder helpers
(`GET /services/actions/find`, content-type and template finders) are unchanged by
catalog writes (the content-type finder itself is scope-aware since #8645; see
**Allowed content types** below).
After POST the editor notice confirms the save. Packaged menus (for example
**Copy**) are **409** on PUT/DELETE, not **404**.

Write is **Admin** only. Name is unique (case-insensitive) and must not contain
whitespace or wildcards. Duplicate name is **409**. Invalid name or menu type is
**400**. Missing id/name is **404**. Non-Admin (or missing request session/user)
is **403**. **System** menus (Workbench `Menus/System` hierarchy) cannot be
updated or deleted — **409**; the design lock is not stolen (`overrideLock=false`).
If Workbench path resolution fails, PUT/DELETE also return **409** (fail closed)
so a lookup error cannot bypass that protection.
PUT round-trips GET detail fields already exposed (`label`, `description`,
`menuType`, `url`) plus usage/command/visibility fields: `handler` (`CLIENT` or
`SERVER`), `url`, `parameters` (name/value/description URL parameters; a
present array replaces the collection, including empty), `properties` used as
Workbench Usage/Command (for example `AcceleratorKey`, `MnemonicKey`,
`ShortDescription`, `SmallIcon`, `launchesWindow`, `SupportsMultiSelect`,
`refreshHint`, `target`, `targetStyle`), `visibilityContexts` (Workbench
Visibility; each element is a context `name` plus one `value` — repeat the
name for multiple values), and `uiContexts` (mode-uicontext mappings with
numeric `modeId` and `contextId`). Omitted `handler` / `parameters` /
`properties` / `visibilityContexts` / `uiContexts` leave the stored values.
An empty `visibilityContexts` or `uiContexts` array clears that collection.
The REST user-menu marker property is not overwritten. Name is the catalog key
and is not renamed on PUT. Invalid `handler`, `menuType`, visibility context
name, or uiContext id is **400**. Visibility context `name` is `1`–`11`
(Workbench `VIS_CONTEXT_*`) or an alias such as `community`, `contentType`,
`roles` / `role`, `locales` / `locale`, `workflows` / `workflow`,
`publishable` / `publishableType`, `checkoutStatus`, `folderSecurity`. GET
`visibilityContexts[].name` is the **numeric Workbench id** (`1`–`11`; for
example `2` is community), including catalog conversion when design overlay
does not run. PUT still accepts that numeric id or an alias. GET
`/services/actions/catalog/{idOrName}` overlays Workbench visibility and
uiContexts from an unlocked design load. When that overlay fails, the response
includes `partialOverlay: true` (omitted on the happy path) and empty collection arrays are **not**
authoritative — omit `parameters` / `visibilityContexts` / `uiContexts` on the
next PUT so stored collections are not cleared. After a successful overlay,
GET returns the same visibility and uiContexts as a successful PUT. The
Developer Action Menus Visibility picker maps the numeric GET name to the
alias (`2` → `community`) so the table round-trips either form.
**Copy to User** (`POST /services/actions/{idOrName}/copy`) clones a system or
user action menu/entry into a new editable user copy without modifying or
locking the source. Body is `{"ActionMenuCopy":{"name":"NewName"}}`. The
target name follows create rules (unique
case-insensitively; no spaces, wildcards, or path characters). Cloned fields:
label, description, URL, menu type, handler, parameters, command properties,
visibilityContexts, uiContexts, and ordered child associations. A successful
copy returns **200** with the created `ActionMenu` DTO (carrying the REST
user-menu marker), duplicate target name is **409**, blank/invalid name is
**400**, missing source is **404**, and non-Admin (or missing request
session/user) is **403**.
**Children PUT** (`PUT /services/actions/{idOrName}/children`) replaces
`RXMENUACTIONRELATION` for a user cascading `MENU` (type `MENU` with a blank
URL). The body is an `ActionMenuList`: a JSON array, `{"ActionMenuList":[…]}`,
`{"children":[…]}`, or `{"ActionMenu":{"children":[…]}}`. Each element is identified by **`name`**, numeric
**`id`**, or **`guid.stringValue`** (the same catalog keys as GET). Array
**order** is persisted (child `SORTORDER` plus relation rows). Other fields on
those child objects are ignored. An empty array (or an `ActionMenu` envelope with
no `children`) clears children. An unrecognized JSON object (for example
`{"foo":"bar"}`) is **400** — it is not treated as an empty list. Parent
`PUT /services/actions/{idOrName}` does **not** honor nested `children`.
Illegal graphs fail closed — the server does **not** persist a partial
association list. A **cycle** (parent listed as its own child, or A→B→A
through existing descendants) is **400**. An **unknown child** id/name is
**400**. A **duplicate child** in one payload (same name or same resolved id
twice) is **400**. A non-cascading parent is **400**. Missing **parent** is
**404**. Non-Admin (or missing request session/user) is **403**. System parent
is **409**. Following GET `/services/actions/catalog/{idOrName}` returns those
children in order (or the previous children when the write was rejected).

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/actions/catalog` | List action menus (tree roots with children) |
| `GET` | `/services/actions/catalog/{idOrName}` | Load one menu by name, numeric id, or GUID string |
| `POST` | `/services/actions` | **Admin.** Create a user action menu (`createActions` then `saveActions`) |
| `POST` | `/services/actions/{idOrName}/copy` | **Admin.** Copy a system or user action menu/entry into a new editable user copy (`ActionMenuCopy` body with target `name`) |
| `PUT` | `/services/actions/{idOrName}` | **Admin.** Update label, description, menuType, url, handler, parameters, command/usage properties, visibilityContexts, and uiContexts (not children) |
| `PUT` | `/services/actions/{idOrName}/children` | **Admin.** Replace ordered child associations on a user cascading MENU |
| `DELETE` | `/services/actions/{idOrName}` | **Admin.** Delete a user action menu (`deleteActions`, `ignoreDependencies=false`) |
| `POST` | `/services/actions/find/transitions` | Allowed workflow transitions for the current user on the given content items (synthesized `MENUITEM`s, not catalog menus) |
| `POST` | `/services/actions/find/types` | Content-type creation menus allowed for the given folder/item scope (see below) |
| `POST` | `/services/actions/load` | Bulk-load persisted action menus by action GUID in one unlocked design load (see below) |

JSON may wrap a single item as `ActionMenu`. **Create** `POST /services/actions`
sends that envelope (or a flat object with `name`). The collection POST is bound
as `ActionMenu` (not JAXB `allowedWorkflowTransitionsRequest`). Do not post
`allowedWorkflowTransitionsRequest` on the collection path — that finder lives at
`POST /services/actions/find/transitions`. Integrators should unwrap the
`ActionMenu` envelope and read `guid.stringValue` (never assume the GUID is
missing when `id` is present). See [Object ACL & default template](id:admin-object-acl).

**Allowed transitions** (`POST /services/actions/find/transitions`, body
`{"allowedWorkflowTransitionsRequest":{"contentIds":[…],"assignmentTypeIds":[…]}}` or the
flat object) returns one synthesized `ActionMenu` `MENUITEM` per workflow transition the
current user may take on **every** requested item: `name` is the transition trigger,
`label` its display label, `handler` is `CLIENT`, and `sortRank` follows the workflow
service order for the first item. These are **not** persisted catalog menus — `id` is `-1`
and there is no GUID — so do not use them as catalog keys for GET/PUT/DELETE. Server-side
authorization is authoritative (computed from the authenticated user/roles via the
workflow service); `assignmentTypeIds` is a legacy compatibility field that is validated
(`0`–`4`) but never trusted to widen the result. `contentIds` is required and each id must
be positive (**400** otherwise, including a missing/empty body); no session/user is
**403**; an unknown content id is **404** (generic body, id not echoed); when the user may
take no transition the result is an empty list (**200**).

**Allowed content types** (`POST /services/actions/find/types`, body
`{"AllowedContentTypeMenusRequest":{"contentIds":[…]}}` or the flat object) returns the
content-type creation menus Explorer offers under **New Item**. Percussion has no
per-folder content-type restriction list — creatable types are the content types visible
to a community, which is how the legacy generator scoped them (to the session community).
Supplying folder/item `contentIds` now scopes the result to those items' communities
(union across ids; an all-community item imposes no constraint; grouped menus are pruned
to their surviving types). A missing/empty `contentIds` (including `0`, which the reader
produces for unparsable ids) keeps the legacy session-community list unchanged. Ids that
supplied a scope but none of which resolve — unknown, or in a community the caller cannot
see — return an empty list (**200**) rather than creation menus for an unverifiable
folder.

**Load by GUIDs** (`POST /services/actions/load`, body `{"GuidList":[{"stringValue":"0-107-42"}]}`
or a bare JSON array of Guid objects) bulk-loads persisted catalog menus by action GUID
(`PSTypeEnum.ACTION` = 107) in one unlocked design load (`IPSUiDesignWs.loadActions` with
`lock=false`, `overrideLock=false`) — no lock is taken, so unlike PUT/DELETE this read is not
Admin-gated; it still requires a session user. Results are `ActionMenu` DTOs in request order
with duplicates de-duplicated, so integrators can resolve the `guid.stringValue` values carried
by catalog rows without a separate GET per menu. A missing/empty body returns an empty array
(**200**). A null, unparsable, or wrong-type GUID (including a bare `uuid` whose `type` is not
`0`/107) is **400** (the offending GUID is not echoed). No session/user is **403**. Any GUID
that cannot be loaded is a generic **404** (`Action menu not found`). A design lock failure is
**409**. GUIDs may also be sent in untyped or plain numeric-id string form, or as a `Guid`
object carrying `uuid` + `type` with no `stringValue`.

## Views (design catalog)

Content Explorer **view** definitions (Workbench / Developer **Views**, UI-07) are exposed under
`/services/views` (public servlet path `/rest/views`). This is a **separate catalog** from saved
**searches** (`/services/searches`). Do not execute a view through the search execute endpoint.
List and detail include a nested `guid` (`PSTypeEnum.VIEW_DEF` = 18, string form
`0-18-{viewId}`) so clients can load **Object ACL**. Unwrap Jackson `ViewDef` envelopes
and read `guid.stringValue` or synthesize from `id` when the Guid is omitted.

Admin **write** persists through `IPSUiDesignWs` (`createViews` / `loadViews` / `saveViews` /
`deleteViews`) — the same design web service SOAP uses. There is no new SOAP surface.
**Developer → Views** chrome creates and deletes standard views, saves label /
description / type / display format / parent category / max results / case
sensitivity / user-customizable / external search, edits **field criteria** on
user/standard views, and creates/updates **user** custom URL views (`url` +
`customView`) from the same SPA editor — see
[Developer Views](id:admin-developer-views). Admin REST persists the same
shapes. Inbox-family and packaged `sys_cxViews` catalog keys **and** URLs that
target packaged pages (`inbox`, `outbox`, `recent`, `session`,
`checkedoutbyme`, `duplicatefolderpaths`) cannot be mutated from that catalog
(`409`). Execute is **not** invoked when creating, updating, or
deleting a view. Create is durable: `GET /services/views` lists the new name
after POST.

Operators open Inbox from Explorer **Views → My Content → Inbox** (see
[Content Explorer](id:admin-content-explorer)). Integrators run the same assignment list
with the execute call below. `GET /services/views` includes the Inbox design view (name
`Inbox`, custom URL `../sys_cxViews/inbox.xml`) even when the design-WS load path
collapses sibling CX views to `View_All`. After Admin POST, GET list includes the
created name (durable persist; a second POST of that name is **409**).

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/views` | List view definitions (name, category, standard vs custom URL; includes `guid`) |
| `GET` | `/services/views/{idOrName}` | Load one view by name, numeric id, or GUID string (includes `guid` for Object ACL) |
| `POST` | `/services/views` | **Admin.** Create a standard (field-criteria) view or a **user** custom URL view (`createViews` then `saveViews`) |
| `PUT` | `/services/views/{idOrName}` | **Admin.** Update label, description, type, display format, `parentCategory` (1–4; omitted/0 keeps stored category), `maximumResultSize` (-1 unlimited or positive; omitted/0 keeps stored; below -1 is 400), `caseSensitive`, `userCustomizable`, `useExternalSearch`, `url` (user custom URL views), and/or `fields` (omit to leave criteria unchanged; empty array clears; unknown field is 400) |
| `POST` | `/services/views/{idOrName}/rename` | **Admin.** Rename a custom view (`ViewRename` body; packaged/system is **403**) |
| `POST` | `/services/views/{idOrName}/copy` | **Admin.** Copy a view to the new `name` in the `ViewCopy` body (type, label, description, display format, custom URL, FTS/folder-scope options, field criteria; packaged standard sources allowed; protected Inbox-family views **409**; source not locked or modified) |
| `DELETE` | `/services/views/{idOrName}` | **Admin.** Delete a user/standard view (`deleteViews`, `ignoreDependencies=false`) |
| `POST` | `/services/views/{idOrName}/execute` | Execute a **standard** (field-criteria) view or a **custom URL** view (path-safe classic `app/page`; **Admin** required for user custom URL views; Inbox-family stays operator-executable) |

### Execute request / response

The preferred execute body uses the Jackson / JAXB root name `ViewExecuteRequest`.
Explorer Inbox and other clients should send that envelope. The server also
accepts a flat `{ "startIndex": 1, "maxResults": 50 }` object (same fields) so
Inbox execute is not rejected as `unexpected element startIndex`. An empty body
is allowed when you need design defaults only. Recommended JSON:

```json
{
  "ViewExecuteRequest": {
    "folderPath": "/Sites/Demo",
    "startIndex": 1,
    "maxResults": 50
  }
}
```

All fields inside `ViewExecuteRequest` are optional:

| Field | Meaning |
|-------|---------|
| `folderPath` | Scope results to a folder path; recurse defaults on when set |
| `startIndex` | 1-based page start (must be ≥ 1) |
| `maxResults` | Page size (must be ≥ 1); omitted uses the view design max — including `-1` (unlimited), which runs uncapped — or the 25-row product default when the design max is unset (`0`) |
| `sortColumn` | `sys_title` / `title` / `name`, `type`, or `folderPath` |
| `sortOrder` | `asc` or `desc` |

Successful response is a paged envelope: `children[]` (Explorer-ready rows with `id`, `name`,
`title`, `folderPath`, `type`), `totalCount`, `startIndex`, `viewName`, `displayFormatId`.

### Status codes

| Status | Typical meaning |
|--------|-----------------|
| `200` | List / get / create / update / execute success |
| `204` | Delete success |
| `400` | Invalid input (missing name, whitespace/wildcard name, invalid or search type, **blank/invalid `url`** on custom URL write, **unknown field** on PUT `fields`), invalid `parentCategory` / `maximumResultSize`, invalid execute body, or an **unsafe/external/traversal** custom URL on execute |
| `403` | Caller is not Admin, or the request has no session/user for the design session |
| `404` | View not found or unsafe key (blank, path separators, `..`) |
| `409` | Duplicate name, design lock held by another user, dependents, or Inbox-family / packaged `sys_cxViews` write |
| `500` | Design or execute engine failure (standard views) |
| `503` | Views adaptor not configured, or custom-view backend unavailable |

### Custom URL views

Views flagged as **custom** (`customView`) store a classic application URL instead of field
criteria. `POST /services/views/{idOrName}/execute` **runs** the stored URL by invoking a
path-safe classic resource (`app/page`, typical `../myApp/page.xml`) and mapping `Item` rows
to Explorer items (`id`, `name`, `title`, `folderPath`, `type`).

Inbox-family packaged catalog keys stay executable for any authenticated operator (Explorer
**Views → My Content → Inbox**):

| View (typical name) | Classic resource |
|---------------------|------------------|
| Inbox | `sys_cxViews/inbox` (`../sys_cxViews/inbox.xml`) |
| Outbox | `sys_cxViews/outbox` |
| Recent | `sys_cxViews/recent` |
| Session | `sys_cxViews/session` |
| Checked out by me | `sys_cxViews/checkedoutbyme` |
| Duplicate folder paths | `sys_cxViews/duplicatefolderpaths` |

**User** custom URL views (any other catalog name) require **Admin** on execute (**403**
otherwise). **Developer → Views** exposes **Execute** on those rows.

An empty result is a **`200`** with `children: []` — not an error. Blank, placeholder,
absolute/scheme, backslash, or traversal URLs return **`400`**. Missing or unsafe view keys
remain **`404`**. A missing request context or unavailable application resource returns
**`503`**, not **`500`**.

Standard field-criteria views (`standardView`) still execute with the same design operators,
display format, max results, and case sensitivity stored on the view design.

### View write contract (Admin)

Create (`POST /services/views`) persists immediately (Workbench Finish, not an unsaved
stub). JSON body requires `name` (unique across views **and** searches, case-insensitive;
**no whitespace** or wildcards). Optional `label`, `description`, `type`,
`displayFormatId`, `parentCategory`, `maximumResultSize` (-1 unlimited or positive; below
-1 is **400**), `caseSensitive`, `userCustomizable`, and `useExternalSearch` are applied
before save. `parentCategory`
is the Content Explorer Views tree placement (`1` My Content default, `2`
Community Content, `3` All Content, `4` Other Content); `0` / omitted keeps the
default, and any other value is **400**. Default `type` is `View`. Accepted types:
`View` (`standard`, `standardView`) and **user** custom URL views (`custom`,
`CustomView`). Search types (`StandardSearch`, `Search`) are **400** — searches stay
on `/services/searches`. A user custom URL view requires `url` (relative classic
application path such as `../myApp/page.xml`). Blank, placeholder, absolute/scheme,
backslash, or traversal URLs are **400**. Duplicate name is **409**. Blank /
whitespace / wildcard names are **400**. Missing request session/user is **403**.
Non-Admin is **403**. After POST, `GET /services/views/{name}` returns the stored
`url` and `customView=true` for a custom URL view. The create is durable; a second
POST with the same name is **409**.

Update (`PUT /services/views/{idOrName}`) loads with a design lock (`overrideLock=false`)
and releases it on save. `{idOrName}` may be the view **name** or GUID
(`0-18-{searchId}`). After POST, field-criteria save uses that GUID; if the H2
catalog XML lags the JDBC insert, the server still loads by SEARCHID uuid (not
the packed GUID long) and, when the path GUID misses, by the body `name`.
Name is not renamed on PUT. Omitted label / description / type /
display format / `parentCategory` (or `0`) / `maximumResultSize` (or `0`) /
booleans / `url` leave stored values unchanged;
a non-zero `parentCategory` outside 1–4 or a `maximumResultSize` below -1 is
**400** (before any design read/write). `useExternalSearch` omitted keeps the
stored engine type; `true` selects `external` and `false` selects `internal`
when `searchEngineType` is omitted. A user custom URL view may update
`url`; an explicit blank `url` is **400**. Unknown id/name is **404**. Inbox-family and
packaged `sys_cxViews` catalog keys (`Inbox`, `Outbox`, `Recent`, `Session`,
`Checked_Out_By_Me`, `DuplicateFolderPaths`) are **409** (not mutated; the lock is
not stolen). Locked-by-another-user is **409**. Non-Admin is **403**.

Copy (`POST /services/views/{idOrName}/copy`, body `{ "ViewCopy": { "name": "newName" } }`) clones type, label, description, display format, custom URL, FTS/folder-scope options, execution properties (including external-engine properties), native field criteria (multi-value IN/BETWEEN and external operators preserved), case sensitivity, maximum result size, parent category, and the user-customizable flag into a new unique view (community visibility and community new-search defaults are not inherited); packaged standard sources (`View_All`) are allowed and the source is neither locked nor modified. Protected Inbox-family custom URL sources and packaged target names are **409**. Invalid name is **400**, duplicate name is **409**, missing source is **404**, and non-Admin is **403**. Rename (`POST /services/views/{idOrName}/rename`, body `{ "ViewRename": { "name": "newName" } }`) changes only the internal name; packaged/system sources or targets are **403**, duplicate name or lock conflict is **409**, invalid name is **400**, missing source is **404**, non-Admin is **403**.

Delete (`DELETE /services/views/{idOrName}`) returns **204** when removed; a following
`GET` is **404**. Unknown id/name is **404**. Inbox-family and packaged `sys_cxViews`
catalog keys are **409** (not deleted). User custom URL views may be deleted.
Dependents or a lock held by another user are **409**. Non-Admin is **403**.

Create/update load or create the view with a **held design lock** and release it on
save. There is no separate lock/unlock REST pair on this catalog. Field criterion
editing is not supported on write. Execute (`POST …/execute`) runs standard views and
path-safe custom URL views as described above.

JSON objects use the `ViewDef` wire type. Detail `designGaps` is a structured
`{ code, message }` array; codes `VW_PACKAGED_IMMUTABLE` (Inbox-family / packaged
`sys_cxViews` mutate is REST-protected) and `VW_SEARCHES_SEPARATE_CATALOG` (searches are a
separate catalog) describe remaining limitations (list rows omit the catalog-level array).
POST/PUT JSON is wrapped under a `ViewDef`
root (JAXB/Jackson UNWRAP_ROOT_VALUE). Prefer the generated OpenAPI schema as the
integration source of truth.

Example create body (standard view):

```json
{
  "ViewDef": {
    "name": "MyView",
    "label": "My View",
    "description": "Created via REST",
    "type": "View",
    "displayFormatId": "1",
    "parentCategory": 1
  }
}
```

Example create body (user custom URL view):

```json
{
  "ViewDef": {
    "name": "MyCustom",
    "label": "My Custom",
    "type": "CustomView",
    "customView": true,
    "url": "../myApp/page.xml",
    "displayFormatId": "1"
  }
}
```

### Integrator notes

- Keys may be the view **name**, numeric **id**, or GUID string (including untyped GUID).
- Admin write is POST/PUT/DELETE on this resource and from **Developer → Views**
  (create / save / delete). Inbox-family and packaged `sys_cxViews` views cannot
  be updated or deleted (`409`). A create or save whose `url` points at a
  packaged Inbox-family page is also **409**. User custom URL views persist
  `url` / `customView`.
- Admin write is durable on H2 and other supported databases: after POST, GET
  list includes the name. A POST that cannot be cataloged is not **200**.
- **Developer → Views** chrome can create and delete standard views. Inbox-family
  views stay **409** on mutate/delete. User custom URL view SPA chrome is a
  separate slice.
- Operator Inbox run-from-tree is Explorer **Views → My Content → Inbox**, not a
  free-floating Inbox root.

## Pipelines (XML Applications catalog, lifecycle, IR, OpenAPI, HTTP execute, nested filter groups, webhook hooks, result pages, request tracing, and validation)

Classic **XML Applications** (data pipeline packages) are exposed under `/services/pipelines`.
The catalog is a thin contract over the server object store (`PSServerXmlObjectStore`
summaries / application objects). Admin **start** / **stop** peer the server console
`start application` / `stop application` commands (`PSServer.startApplication` /
`PSServer.shutdownApplication`). **Read-only Pipeline IR** uses the pipeline-ir-v1 loaders
(`IPSPipelineIrService`): native IR JSON when present under
`ObjectStore/pipeline-ir/<app>.pipeline.json`, otherwise a classic object-store import into IR
**without saving**. Admin **validation / problems** peers object-store
`PSValidatorAdapter.validateApplication` and returns a structured problems summary.
Thin IR execute (`POST …/execute`) is a separate native pipeline runtime path — it does
**not** call classic `PSQueryHandler` / `PSUpdateHandler`. **Slice C** adds native IR
**HTTP backend tank persist** (`PUT …/backendTank`) and execute against a **loopback /
local fixture URL** only (no live internet, no credentials in the URL). **Slice C**
also persists **HTTP webhook pre/post execute hooks** (`PUT …/webhookHooks`, loopback
only; blank URL skips), **ordered lifecycle hooks / Java exits**
(`GET/PUT …/hooks`: extension refs, named typed params, conditions, and
`FAIL`/`CONTINUE` error policy; classic input/result data exits import as
ordered pre/post hooks), and generates **OpenAPI 3** from the pipeline's IR resources
(`GET …/openapi`). Nested **AND/OR filter groups** persist on native IR
(`PUT …/filterGroup`) and execute honors the nested predicate against SQL or
the local HTTP fixture. **Slice C2** publishes the generated **OpenAPI 3**
snapshot to the file-backed IR store (`POST …/openapi/publish`,
`openapi.yaml|json`; re-publish overwrites). **Slice D** persists a **binary resource**
(`PUT …/binaryResource`, portable-safe local fixture path + content type) and
retrieves fixture bytes (`GET …/binary`). Cloud URLs, credentials, and path
traversal are **400**. Missing or empty fixtures are **404** (bytes are never
invented). **Slice D** also persists an **HTML result-page** binding
(`PUT …/resultPage`, request extension `.html` + local stylesheet URI, or
`presentation=none` to omit/disable XSL). Test invoke with
`requestExtension=.html` (or `accept=text/html`) applies the stylesheet merge
and returns HTML in `PipelineExecuteResult.html` when a result page is bound
and presentation is not `none`. **JSON** (`.json` / `Accept: application/json`)
and **XML** (`.xml` / `Accept: application/xml`) **never** apply XSL even when
a result page remains — the execute result is structured rows (JSON) or
untransformed row XML (`xml`). Cloud stylesheet URIs, credentials, and path
traversal are **400**.
Missing stylesheets fail closed (no invented HTML). Classic XML Application
**import** (GET IR when no native file exists) maps `PSResultPage` /
`PSResultPageSet` onto `resources[].resultPages[]` (extension, MIME,
stylesheet URI). Relative `file:` sheets import; `..`, absolute paths, and
cloud stylesheet URLs are skipped. Classic XML is **not** rewritten.
**Slice D** also enables
**request tracing** (`PUT …/tracing`) and returns a fail-closed **last-trace**
(`GET …/lastTrace`) after Test invoke: stages and timings only. Passwords,
tokens, and `Authorization` values are **redacted**; result rows are never
copied onto the trace.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/pipelines` | List non-hidden applications (optional `name`, `limit`, `offset`) |
| `GET` | `/services/pipelines/{idOrName}` | Load one application by name or numeric id (data-set catalog + `active`) |
| `GET` | `/services/pipelines/{idOrName}/validation` | **Admin.** Design-time validation / problems summary |
| `POST` | `/services/pipelines/{idOrName}/start` | **Admin.** Start application (idempotent if already running) |
| `POST` | `/services/pipelines/{idOrName}/stop` | **Admin.** Stop application (idempotent if already stopped) |
| `GET` | `/services/pipelines/{idOrName}/ir` | Pipeline IR (app meta + resources / stages / tanks / mapper). Native file when present; otherwise classic import preview |
| `GET` | `/services/pipelines/{idOrName}/openapi` | OpenAPI 3 generated from IR resources (`format=yaml` default, or `json`). Hidden apps **400**. Not a registry publish |
| `POST` | `/services/pipelines/{idOrName}/openapi/publish` | **Admin.** Publish the generated OpenAPI 3 snapshot to the file-backed IR store (`openapi.yaml` default, or `openapi.json`; re-publish overwrites). Hidden apps **400** |
| `PUT` | `/services/pipelines/{app}/resources/{resource}/backendTank` | **Admin.** Persist native IR HTTP backend tank (`adapterType=HTTP`, loopback/local fixture URL) |
| `PUT` | `/services/pipelines/{app}/resources/{resource}/webhookHooks` | **Admin.** Persist native IR HTTP webhook pre/post execute hooks (loopback/local fixture URL; blank URL skips) |
| `GET` | `/services/pipelines/{app}/resources/{resource}/hooks` | **Admin.** Read ordered pre/post lifecycle hooks / Java exits (native IR hooks win; classic imported exits fill the gap) |
| `PUT` | `/services/pipelines/{app}/resources/{resource}/hooks` | **Admin.** Persist ordered pre/post lifecycle hooks (extension refs, named typed parameters, conditions, `FAIL`/`CONTINUE`); full replace, validated fail-closed |
| `PUT` | `/services/pipelines/{app}/resources/{resource}/filterGroup` | **Admin.** Persist nested AND/OR selector filter groups on native IR |
| `PUT` | `/services/pipelines/{app}/resources/{resource}/binaryResource` | **Admin.** Persist native IR binary resource (content type + portable-safe local fixture path) |
| `GET` | `/services/pipelines/{app}/resources/{resource}/binary` | Retrieve native binary fixture bytes (`Content-Type` from IR; missing/empty is **404**, not invented) |
| `PUT` | `/services/pipelines/{app}/resources/{resource}/resultPage` | **Admin.** Persist native IR result-page binding (`.html` + local stylesheet URI) or `presentation=none` (raw JSON/XML) |
| `POST` | `/services/pipelines/{app}/resources/{resource}/execute` | Execute a native pipeline IR resource (SQL or HTTP adapter; honors nested filter groups, webhook hooks, and HTML result-page XSL when requested) |
| `PUT` | `/services/pipelines/{idOrName}/tracing` | **Admin.** Enable or disable request tracing on native IR (`app.tracingEnabled`). Disabled tracing clears last-trace |
| `GET` | `/services/pipelines/{idOrName}/tracing` | **Admin.** Current tracing on/off (`false` when unset) |
| `PUT` | `/services/pipelines/{idOrName}/security` | **Admin.** Persist application security (ACL entries, data encryptor policy, notifier config) on native IR; validated fail-closed (**400**); classic XML is not rewritten |
| `GET` | `/services/pipelines/{idOrName}/security` | **Admin.** Current security settings (native IR wins; classic import fallback) |
| `GET` | `/services/pipelines/{idOrName}/lastTrace` | **Admin.** Last fail-closed request trace (stages + timings). **404** when none |
| `GET` | `/services/pipelines/{idOrName}/validation` | **Admin.** Validation / problems summary (when deployed) |

JSON list rows use `Application` / `ApplicationSummary`; detail uses `ApplicationDetail`
(fields include `id`, `name`, `description`, `enabled`, `hidden`, `active`, `appRoot`,
`appType`, `version`, `dataSets[]`, and structured `designGaps[]` `{ code, message }` — code
`PIPE_IR_GRAPH_WRITE_UNSUPPORTED` reports that the Pipe IR graph editor / classic XML write
remain later slices). IR responses use the system
`PipelineIrDocument` shape (`irVersion`, `source`, `app`, `resources[]` with stage presence,
backend tank tables, mapper mappings, selector / updater summaries, and imported
`resultPages[]` / HTML `resultPage` when present). Prefer the generated
OpenAPI schema as the integration source of truth. Error bodies use generic messages and
**do not echo** raw `{idOrName}` path values (name probing / path injection).

### Admin start / stop

Start and stop require the **Admin** role (**403** otherwise). The path id resolves only
against the object-store catalog (trusted name); unknown or unsafe names are **404** /
**400**. **Hidden** applications cannot be started or stopped via this API (**400**).
Start also rejects **disabled** applications (**400**). When the application is already
running, start returns **200** with `active=true` without restarting. When already
stopped, stop returns **200** with `active=false`. Successful responses return refreshed
`ApplicationDetail` (including `active`).

### Pipeline IR read

`GET /services/pipelines/{idOrName}/ir` resolves the path only against the object-store catalog
(trusted application name), then:

1. Loads **native** IR when a file exists for that app name.
2. Otherwise **imports** the classic XML Application into IR in memory (not persisted).

Unknown or unsafe names are **404**. Import/decode failures that are not “not found” are
**400**. Full graph editing and classic XML rewrite remain `designGaps`. Classic
**result-page import** is included on this GET: path-safe `file:` stylesheets
appear on `resources[].resultPages[]` (and the first HTML-eligible page on
`resultPage`). Traversal, absolute customer paths, and `http(s)` stylesheet
URLs are omitted. Native **HTTP backend tank** persist is a separate Admin PUT
(below). **Developer → Pipelines** detail uses this GET for a resources /
tanks / mapper / result-page inspect summary (see
[Developer Pipelines](id:admin-developer-pipelines)).

### OpenAPI from resources (Slice C)

`GET /services/pipelines/{idOrName}/openapi` resolves the path only against the
object-store catalog (trusted application name), loads native IR or a classic
import preview (not persisted), and returns **OpenAPI 3.0.3** documenting
`POST /pipelines/{app}/resources/{resource}/execute` for each safe IR resource
name. Query `format=yaml` (default) or `format=json`. **Hidden** applications
are **400**. Unknown names are **404**; unsafe names (path separators /
traversal) are **400**. Error bodies **do not echo** the raw `{idOrName}` path
value. This endpoint does **not** publish to Swagger Hub or other registries.

**Developer → Pipelines** detail **OpenAPI** chrome views and downloads this
document (see [Developer Pipelines](id:admin-developer-pipelines)).

### HTTP backend tank persist (Slice C)

`PUT …/resources/{resource}/backendTank` requires **Admin** (**403** otherwise). Body is
`PipelineHttpBackendTank`:

| Field | Role |
|-------|------|
| `adapterType` | Must be `HTTP` (or `REST`) |
| `url` | Loopback `http(s)` URL or the bundled local fixture `http://127.0.0.1/pipeline-http-fixture` |
| `httpMethod` | Optional; **GET** only in this slice |

The path application name resolves against the object-store catalog (trusted name). The
server writes **native IR** under `ObjectStore/pipeline-ir/` and does **not** mutate
classic XML Applications. **400** when the URL is missing, uses credentials (`userinfo`),
is a cloud/non-loopback host, is not `http`/`https`, or is an open-redirect risk. Unknown
applications are **404**.

The bundled HTTP fixture URL is resolved from a classpath JSON document (`sku` / `name` /
`qty` rows) so H2 QA and air-gapped installs can Test invoke without a live HTTP server.

### Nested filter groups persist

`PUT …/resources/{resource}/filterGroup` requires **Admin** (**403** otherwise). Body is
`PipelineFilterGroup` (recursive):

| Field | Role |
|-------|------|
| `type` | `GROUP` (root and nested groups) or `PREDICATE` (leaf) |
| `op` | `AND` or `OR` when `type` is `GROUP` |
| `children` | Nested `GROUP` / `PREDICATE` nodes |
| `leftKind` / `left` | Predicate left side; `COLUMN` and a backend/document field name |
| `operator` | `=`, `<>`, `LIKE`, and the other generated-planner operators |
| `rightKind` / `right` | `LITERAL`, `PARAM`, or `COLUMN` plus the value or name |
| `omitWhenNull` | Optional; skip a PARAM/LITERAL leaf when the value is missing |

The path application name resolves against the object-store catalog (trusted name). The
server writes **native IR** under `ObjectStore/pipeline-ir/` and does **not** mutate
classic XML Applications. **400** when the group is malformed (empty children, missing
column, illegal `op` / `type`, nesting deeper than 8), when a leftover HTTP tank URL
uses credentials (`userinfo`), or when that tank is a cloud/non-loopback host.
Unknown applications are **404**.

Execute honors the saved tree: SQL resources compile parenthesized WHERE; HTTP
resources filter mapped fixture rows in memory. Matching rows are returned as
HTTP **200** (not invented empty documents).

### HTTP webhook hooks persist (Slice C)

`PUT …/resources/{resource}/webhookHooks` requires **Admin** (**403** otherwise). Body is
`PipelineWebhookHooks`:

| Field | Role |
|-------|------|
| `preUrl` | Optional pre-execute POST URL (loopback or bundled `http://127.0.0.1/pipeline-webhook-fixture`) |
| `postUrl` | Optional post-execute POST URL (same SSRF rules as `preUrl`) |
| `httpMethod` | Optional; **POST** only in this slice |

The path application name resolves against the object-store catalog (trusted name). The
server writes **native IR** under `ObjectStore/pipeline-ir/` and does **not** mutate
classic XML Applications. **400** when a provided URL uses credentials (`userinfo`),
is a cloud/non-loopback host, is not `http`/`https`, or is an open-redirect risk.
Unknown applications are **404**.

**Missing URL policy:** a blank `preUrl` or `postUrl` **skips** that hook on execute
(no invented delivery). Persist may save one URL only. The Developer chrome requires
at least one URL before save.

### Lifecycle hooks / Java exits persist (parent #1690)

`GET/PUT …/resources/{resource}/hooks` require **Admin** (**403** otherwise). Body is
`PipelineHooks`:

| Field | Role |
|-------|------|
| `pre` | Ordered pre-execute hooks (before the adapter) |
| `post` | Ordered post-execute hooks (after the adapter and result shaping) |

Each hook carries `extensionRef`, optional `name`, `parameters[]`
(`name`, `value`, `source` = `LITERAL` \| `REQUEST_PARAM`, `valueType` =
`STRING` \| `NUMBER` \| `BOOLEAN`), optional `condition`, and `onError`
(`FAIL` default \| `CONTINUE`). Conditions are single predicates over request
parameters (or `meta.<key>` for post hooks): `exists`, `notExists`, `==`,
`!=`, `>`, `>=`, `<`, `<=`, `contains`; absent subjects never match a
comparison. `PUT` is a full replace (empty lists clear that phase). Blank or
unsafe extension refs, unknown policies, malformed conditions, duplicate
parameter names, and uncoercible number/boolean literals return **400**.
`GET` returns `new PipelineHooks`-equivalent empty lists when the resource
exists with no hooks, and **404** when the application/resource is unknown.

Hook execution runs in configured order. `builtin/pipeline/sys_setRequestParam`
(pre) copies named parameters into execute request params,
`builtin/pipeline/sys_markResult` (post) writes `hook.<name>` result meta, and
`builtin/pipeline/sys_fail` throws with the `message` parameter. Java exits may
also be referenced by class name implementing `IPSPipelineLifecycleExit`, or a
registered extension whose `className` init parameter implements it. Hook
outcomes append to `PipelineExecuteResult.hookTrace`
(`pre:hook <ref> ok|skipped (condition)|error continued`) and, when tracing is
enabled, add `preHook` / `postHook` stages to the last trace. `POST …/testInvoke`
requires explicit `confirm=true` when hooks are present (same fail-closed gate
as webhook hooks and update resources).

### Binary resource persist and retrieve (Slice D)

`PUT …/resources/{resource}/binaryResource` requires **Admin** (**403** otherwise).
Body is `PipelineBinaryResource`:

| Field | Role |
|-------|------|
| `path` | Bundled token `pipeline-binary-fixture` (or `.bin` filename) or a portable-safe relative path |
| `contentType` | MIME type returned on retrieve (default `application/octet-stream`) |

The path application name resolves against the object-store catalog (trusted name).
The server writes **native IR** under `ObjectStore/pipeline-ir/` and does **not**
mutate classic XML Applications. **400** when the path is missing, uses a cloud
URL or other scheme (`https://…`, `s3://…`, `file://…`), contains credentials
(`userinfo`), uses `..` traversal, or is an absolute/drive path.

`GET …/resources/{resource}/binary` returns the fixture **bytes** with
`Content-Type` from IR. The bundled token is resolved from a classpath document
(`PIPE-BIN-FIXTURE`) so H2 QA and air-gapped installs retrieve without a live
network. Missing or empty fixtures are **404** — the server does **not** invent
content. Unsafe names are **400**. Unknown applications or resources are **404**.
Retrieve rejects fixtures larger than 1 MB (**400**-style size-limit error)
unless JVM system property `perc.pipeline.binary.maxBodyBytes` is set to a
positive byte count.

**Developer → Pipelines** detail exposes Admin **Binary resource** save,
retrieve, and download (see [Developer Pipelines](id:admin-developer-pipelines)).

### HTML result-page persist and XSL apply (Slice D)

`PUT …/resources/{resource}/resultPage` requires **Admin** (**403** otherwise).
Body is `PipelineResultPage`:

| Field | Role |
|-------|------|
| `stylesheetUri` | Bundled token `pipeline-xsl-result-fixture` (or `.xsl` filename) or a portable-safe relative path. Optional when `presentation=none`. |
| `requestExtension` | `.html` or `.htm` (default `.html`) when applying XSL |
| `mimeType` | `text/html` when applying XSL |
| `presentation` | `html` (default, apply XSL on HTML Test invoke) or `none` (raw structured JSON/XML; omit or disable the binding) |

The path application name resolves against the object-store catalog (trusted name).
The server writes **native IR** under `ObjectStore/pipeline-ir/` and does **not**
mutate classic XML Applications. **400** when the stylesheet URI is missing
(unless `presentation=none`), uses a cloud URL or other scheme (`https://…`,
`s3://…`, `file://…`), contains credentials (`userinfo`), uses `..` traversal,
or is an absolute/drive path. Unknown `presentation` tokens and path injection
in that field are **400**.

`POST …/execute` with `requestExtension=.html` or `accept=text/html` applies the
bound stylesheet to query rows and returns HTML in `html` plus
`meta.resultPageApplied=true` / `meta.contentType=text/html` **only when**
presentation is not `none`. The bundled token is resolved from a classpath XSL
document (`PIPE-XSL-HTML`) so H2 QA and air-gapped installs transform without a
live network. Missing stylesheets fail closed (**400** / **404**-style) — HTML
is never invented.

JSON Test invoke (`.json` or `Accept: application/json`) **never** applies XSL
even when a result page remains (parity with classic XML Application JSON I/O).
XML Test invoke (`.xml` or `Accept: application/xml` / `text/xml`) returns
untransformed row XML in `xml` with `meta.resultPageApplied=false`. After
`presentation=none`, HTML Test invoke is also raw (no `html` wrapper).

**Developer → Pipelines** detail exposes Admin **Result page (HTML)** save,
**Use raw structured output**, **Test HTML**, **Test JSON**, and **Test XML**
(see [Developer Pipelines](id:admin-developer-pipelines)).

The bundled webhook fixture URL is resolved from a classpath JSON document
(`received` / `fixture=pipeline-webhook` / `echo=hook-ok`) so H2 QA and air-gapped
installs can Test invoke without a live HTTP server. Live loopback URLs are POSTed
with a small JSON payload (`phase`, `app`, `resource`). Execute results include
`meta.preWebhookStatus` / `meta.preWebhookBody` (and post equivalents) plus
`hookTrace` entries — real fixture status/body, not a fake success.

### Request tracing and last-trace (Slice D)

`PUT /services/pipelines/{idOrName}/tracing` requires **Admin** (**403**
otherwise). Body is `PipelineTracingSettings`:

| Field | Role |
|-------|------|
| `enabled` | `true` records a last-trace on execute; `false` clears last-trace |

The path application name resolves against the object-store catalog (trusted
name). The server writes **native IR** (`app.tracingEnabled`) under
`ObjectStore/pipeline-ir/` and does **not** mutate classic XML Applications.
Unknown applications are **404**; unsafe names are **400**.

`GET …/tracing` returns the current flag (`false` when native IR has no flag).
`GET …/lastTrace` returns `PipelineRequestTrace` after a Test invoke while
tracing is on:

| Field | Role |
|-------|------|
| `stages[]` | Ordered stages (`preHooks`, `preWebhook`, `adapter`, `postHooks`, `postWebhook`) with `durationMs` and `status` |
| `totalDurationMs` | Wall time for the execute |
| `requestParams` | Sanitized execute `params` — `password`, `token`, `Authorization`, and similar keys are `[REDACTED]` |
| `operation` | Adapter operation (`query`, `http-query`, …) |

Last-trace is in-memory (last execute only). **404** when tracing never ran or
was disabled. Bearer/Basic values and `Authorization` header-shaped strings are
redacted even when the key is not a known secret name. Result rows are **never**
copied onto the trace.

### Application security (ACL, encryptor, notifier) and activation gate

`GET` / `PUT /services/pipelines/{idOrName}/security` require **Admin**
(**403** otherwise). The body is `PipelineSecuritySettings`:

| Field | Role |
|-------|------|
| `acl[]` | ACL entries `{name, type: "USER" \| "GROUP" \| "ROLE", accessLevel}` where `accessLevel` is the classic application bitmask: data query `0x1`, create `0x2`, update `0x4`, delete `0x8`, design read `0x10`, update `0x20`, delete `0x40`, modify ACL `0x80`. Non-empty ACLs require at least one entry with all design manager bits (`0xF0`); names unique per type, 1–255 chars. Empty means unrestricted. |
| `aclMultiMembership` | Optional classic multi-membership token: `useMaximumAccess`, `useMinimumAccess`, `mergeMaximumAccess`, `mergeMinimumAccess` |
| `encryptorRequired` | `true` requires a secure (TLS) transport on execute (**403** otherwise). `null`/omitted clears the policy |
| `encryptorKeyStrength` | Minimum TLS key size in bits (1–4096, default 40) when `encryptorRequired` is true |
| `notifierProviderType` | SMTP provider type (`1`) |
| `notifierServer` | Mail server host (1–255 chars; required when a notifier is configured) |
| `notifierFrom` | Originator name/address (≤255 chars) |
| `notifierRecipients[]` | `{name, sendEnabled}`; unique non-empty names |

`PUT` validates fail-closed (**400** on invalid ACL/encryptor/notifier shapes)
and writes **native IR** (`app.acl`, `app.aclMultiMembership`, `app.encryptor`,
`app.notifier`) under `ObjectStore/pipeline-ir/`; classic XML Applications are
not rewritten. `GET` returns native IR when present, otherwise a classic import
fallback snapshot. Classic import maps `PSAcl`/`PSAclEntry`,
`PSDataEncryptor`, and `PSNotifier`/`PSRecipient` into the same IR shape.

**Runtime enforcement (fail closed).** Execute, Test invoke, and binary retrieve
run the application security gate before any hook/adapter/cache work:

- **503** when the application is disabled (`app.enabled=false` or classic
  enabled flag false) or stopped/not active (`active=false` for catalog apps).
- **403** when the trusted caller (from the authenticated session — never the
  wire body) lacks the per-operation ACL permission for the resource: `QUERY`
  or binary retrieve requires data query; an `UPDATE` resource requires data
  create / update / delete according to the operation (`insert`/`update`/
  `delete`, HTTP method, or single allowed updater flag). Classic
  `PSAclHandler` semantics apply: a direct `USER` entry for the caller wins
  outright; otherwise matching `GROUP`/`ROLE` entries combine per
  `aclMultiMembership` (default `mergeMaximumAccess` union); otherwise
  `Default` (authenticated) / `Anonymous` fallbacks apply. No matching entry or
  missing bit is denied.
- **403** when the encryptor policy requires TLS and the live servlet request is
  not secure, or its TLS key size is unknown/below `encryptorKeyStrength`.
  Transport state is always derived from the server request (client-supplied
  fields are discarded).

**Developer → Pipelines** detail exposes Admin **Application security** in
**Runtime & Diagnostics** (ACL rows with permission checkboxes and merge mode,
encryptor required/key strength, notifier server/from/recipients) and a
**Save security settings** action.

**Developer → Pipelines** detail exposes Admin **Request tracing** on/off and a
**Last trace** panel after Test invoke (see
[Developer Pipelines](id:admin-developer-pipelines)).

### Test invoke (execute)

`POST …/resources/{resource}/execute` accepts a `PipelineExecuteRequest` JSON body
(`params`, optional `rows` / `operation` / `keyColumns`, optional `requestExtension` /
`accept`) and returns `PipelineExecuteResult`. This path uses the native pipeline IR
runtime; it does **not** call classic `PSQueryHandler` / `PSUpdateHandler`. When the
resource backend tank `adapterType` is `HTTP`, execute GETs the configured
loopback/local fixture and returns mapped JSON `rows` (document fields such as
`sku` / `name` when a mapper is present). When a result page is bound, presentation
is not `none`, and the request asks for HTML (`.html` / `text/html`), execute also
returns merged HTML in `html`. JSON (`.json` / `application/json`) and XML
(`.xml`) skip XSL even if a result page remains. Cloud URLs, credentials, and
redirects off loopback are **400**. When the request omits `keyColumns`,
update mutations fall back to the resource's saved updater key columns; mutations
without any resolvable keys are **400** (unrestricted mutations are rejected).
Unknown app or resource names are **404**; unsupported resource kinds, malformed
nested filter groups, or invalid bodies are **400**. **Developer →
Pipelines** detail exposes Admin **HTTP datasource**, **nested filter groups**, **HTTP webhook hooks**, **lifecycle hooks / Java exits**, **binary resource**, **result page (HTML or raw JSON/XML)**, **request tracing**, and **Test invoke**.
When webhook hooks are configured, execute records real fixture HTTP status and body snippets
in `meta` / `hookTrace` (blank URLs skip).

### Admin validation / problems

`GET /services/pipelines/{idOrName}/validation` requires **Admin** (**403** otherwise).
The path id resolves only against the object-store catalog (trusted name); unknown or
unsafe names are **404**. **Hidden** applications cannot be validated via this API
(**400**). A successful response is `ApplicationValidationResult`:

| Field | Role |
|-------|------|
| `id` / `name` | Trusted catalog identity |
| `valid` | `true` when there are no `ERROR`-severity problems (warnings alone still count as valid) |
| `errorCount` / `warningCount` | Counts by severity |
| `problems[]` | Entries with `severity` (`ERROR` \| `WARNING`), `code` (object-store message code as string), `message`, optional `resource` (dataset name when known), optional `path` (component class/id breadcrumb) |

Empty `problems` with `valid=true` means object-store validation reported no issues.
This is a **read** of design-time problems only. Native HTTP backend tank persist ships
via PUT (Slice C). Full pipe graph edit, enable/disable, and classic ZIP import remain
unsupported (`designGaps` on detail). The Developer Pipelines detail **Problems** section
feature-detects this endpoint: a **404** yields a soft empty state so Test invoke, Pipe
IR, HTTP tank save, and lifecycle chrome still work.

Remaining gaps on detail (`designGaps`) include the structured
`PIPE_IR_GRAPH_WRITE_UNSUPPORTED` entry for graph editor / classic XML write.

| Status | Typical meaning |
|--------|-----------------|
| `200` | List / get / validation / start / stop / IR read / execute success |
| `400` | Invalid name, hidden/disabled lifecycle, or IR validation failure |
| `403` | Caller is not Admin (start/stop/validation) |
| `404` | Application (or IR resource / validation tip) not found / not visible |
| `500` | Object-store or server failure |

## Workflows (design catalog)

Workflow definitions used by **Developer → Workflows** (SY-04 browse) are exposed under
`/services/workflowmanagement/workflows`. This is the existing stepped-workflow catalog,
not a full transition-design editor and **not** an Object ACL surface (workflow DTOs have no GUID
in this release). A state/transition graph is `GET /services/workflows/{idOrName}/graph`.
Admins can add or update one transition between existing steps on a custom
workflow with `POST` or `PUT /services/workflows/{idOrName}/transitions`,
add one absolute aging transition, one repeated aging transition when
`type` is `REPEATED`, or one system-field aging transition when `type` is
`SYSTEM_FIELD` and `systemField` names one content-status date column, with
`POST /services/workflows/{idOrName}/aging-transitions`,
change the minute interval on one existing absolute aging transition, or on
one repeated aging transition when `type` is `REPEATED`, with
`PUT /services/workflows/{idOrName}/aging-transitions/interval`,
change the date column on one existing system-field aging transition with
`PUT /services/workflows/{idOrName}/aging-transitions/system-field`,
delete one absolute aging transition with
`DELETE /services/workflows/{idOrName}/aging-transitions?from={step}&to={step}&intervalMinutes={minutes}`
(omit `type`, or send `ABSOLUTE`), delete one repeated aging transition on that
same resource with `type=REPEATED`, or delete one system-field aging transition
with `type=SYSTEM_FIELD` and `systemField`,
delete one existing transition with
`DELETE /services/workflows/{idOrName}/transitions`, or delete one step that
no transition still uses with
`DELETE /services/workflows/{idOrName}/steps/{stepName}`.
Stored assignment types, including Reader, and the stored notify, inbox,
and ad-hoc type are `GET /services/workflows/{idOrName}/role-assignments`.
An Admin sets Reader or Assignee on one role already assigned to one step with
`PUT /services/workflows/{idOrName}/steps/{stepName}/role-assignment`.
That call does not rename the step, add or remove roles, or change notify and
inbox flags. An Admin turns notify on or off for one role already on a step
with `PUT /services/workflows/{idOrName}/steps/{stepName}/role-notify`.
That call updates `ISNOTIFYON` only. An Admin turns inbox on or off for one
Reader or Assignee already on a step with
`PUT /services/workflows/{idOrName}/steps/{stepName}/role-inbox`.
That call updates `SHOWININBOX` only. An Admin sets the ad-hoc type
(disabled, enabled, or anonymous) on one Reader or Assignee already on a step
with `PUT /services/workflows/{idOrName}/steps/{stepName}/role-adhoc`.
That call updates the adhoc type only. An Admin adds one existing workflow role onto one step with
`POST /services/workflows/{idOrName}/steps/{stepName}/roles`. That call does
not change a role that is already on the step. An Admin removes one Reader or
Assignee role from one step with
`DELETE /services/workflows/{idOrName}/steps/{stepName}/roles/{roleName}`.
That call does not change the assignment type and does not remove the role
from other steps.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/workflowmanagement/workflows/metadata` | List workflow metadata (`workflowName`, default flag, steps) |
| `GET` | `/services/workflowmanagement/workflows/{name}` | Load one workflow by name (steps, staging roles, default flag) |
| `POST` | `/services/workflows` | **Admin.** Create a workflow (`WorkflowCreate` wrap: required unique `name`, optional `description`). States, transitions, and roles come from the base-workflow template. Duplicate name is `409`; invalid name is `400`; non-Admin is `403`. Returns the new `WorkflowSummary` |
| `POST` | `/services/workflows/{idOrName}/copy` | **Admin.** Copy an existing workflow, including its steps and transitions, under a new unique name (`WorkflowCreate` wrap). The source is not modified. A duplicate name is `409` and does not overwrite. Invalid name is `400`. Missing source is `404`. Non-Admin is `403`. Omit `description` to keep the source description. Returns the new `WorkflowSummary` |
| `PUT` | `/services/workflows/{idOrName}` | **Admin.** Update the workflow's description (`WorkflowUpdate` wrap: required matching `name`, optional `description` — empty string clears). Name must match the path idOrName (a mismatch is `400` and does not rename). Missing workflow is `404`; non-Admin is `403`. Returns the new `WorkflowSummary` |
| `POST` | `/services/workflows/{idOrName}/rename` | **Admin.** Rename one custom workflow (`WorkflowRename` wrap: required new `name`). Description, steps, transitions, and roles stay as they were. Packaged Default Workflow, Simple Workflow, Local Content, and the current system default are `403` and are not renamed. Duplicate name is `409`. Invalid name is `400`. Missing workflow is `404`. Non-Admin is `403`. Returns `WorkflowSummary` under the new name. This is not the description-only `PUT`. |
| `POST` | `/services/workflows/{idOrName}/default` | **Admin.** Mark this workflow as the single system default (`DEFAULT_WORKFLOW`). A later call for another workflow replaces that name so the previous workflow is no longer default. Does not move existing content items. Missing workflow is `404`; non-Admin is `403`. Returns `WorkflowSummary` with `defaultWorkflow` true. No request body. |
| `DELETE` | `/services/workflows/{idOrName}` | **Admin.** Delete the workflow via `IPSSteppedWorkflowService.deleteWorkflow` (same backend the workflow-admin editor uses). Path `idOrName` is workflow name, numeric uuid, or rest guid (same resolution as `PUT`). System workflows and workflows that still own content items return `409`; missing workflow returns `404`. `204` on success |
| `POST` | `/services/workflows/{idOrName}/steps` | **Admin.** Create a step (`WorkflowStepWrite` wrap: required `name`, optional `afterStep`, optional `roleNames`). Packaged Default Workflow / Simple Workflow / Local Content return `403`. Invalid names are `400`; duplicate step is `409`. |
| `PUT` | `/services/workflows/{idOrName}/steps/{stepName}` | **Admin.** Update a step (`WorkflowStepWrite` wrap). Path `stepName` is the current name; body `name` is the new name. Packaged workflows are `403`. |
| `GET` | `/services/workflows/{idOrName}/role-assignments` | **Admin.** List every role already assigned to a step, its stored assignment type, its stored notify flag, its stored inbox flag, and its stored ad-hoc type (`WorkflowStepRoleAssignmentList`: `assignments` of `stepName`, `roleName`, `assignmentType`, `notify`, `inbox`, `adhocType` of `disabled`, `enabled`, or `anonymous`). Includes Reader. Does not mutate. Missing workflow is `404`. Non-Admin is `403`. |
| `PUT` | `/services/workflows/{idOrName}/steps/{stepName}/role-assignment` | **Admin.** Set Reader or Assignee on one role already assigned to the path step (`WorkflowStepRoleAssignmentWrite` wrap: required `roleName` and `assignmentType` of `READER` or `ASSIGNEE`). Does not rename the step, add or remove roles, or change notify and inbox flags. The returned list shows the new type only after the server accepts it. Packaged and system-default workflows are `403` and are not mutated. A role whose current type is Admin or None is `409` and is not changed. An unchanged type, a blank role, or any other type is `400`. Missing workflow, step, or role is `404`. Non-Admin is `403`. |
| `PUT` | `/services/workflows/{idOrName}/steps/{stepName}/role-notify` | **Admin.** Turn notify on or off for one role already assigned to the path step (`WorkflowStepRoleNotifyWrite` wrap: required `roleName` and boolean `notify`). Updates `ISNOTIFYON` only. Not `PUT .../role-assignment`. Does not change the assignment type, add or remove roles, or edit inbox. The returned list shows the stored flag only after the server accepts it. Packaged and system-default workflows are `403` and are not mutated. An unchanged flag, a blank role, or a missing notify value is `400`. Missing workflow, step, or role is `404`. Non-Admin is `403`. |
| `PUT` | `/services/workflows/{idOrName}/steps/{stepName}/role-inbox` | **Admin.** Turn inbox on or off for one Reader or Assignee already assigned to the path step (`WorkflowStepRoleInboxWrite` wrap: required `roleName` and boolean `inbox`). Updates `SHOWININBOX` only. Not `PUT .../role-notify` and not `PUT .../role-assignment`. Does not change the assignment type, add or remove roles, or edit notify. The returned list shows the stored flag only after the server accepts it. Packaged and system-default workflows are `403` and are not mutated. An Admin or None assignment is `409` and is not changed. An unchanged flag, a blank role, or a missing inbox value is `400`. Missing workflow, step, or role is `404`. Non-Admin is `403`. |
| `PUT` | `/services/workflows/{idOrName}/steps/{stepName}/role-adhoc` | **Admin.** Set the ad-hoc type on one Reader or Assignee already assigned to the path step (`WorkflowStepRoleAdhocWrite` wrap: required `roleName` and `adhocType` of `disabled`, `enabled`, or `anonymous`). Updates the stored adhoc type only. Not `PUT .../role-inbox` and not `PUT .../role-notify`. Does not change the assignment type, add or remove roles, or edit notify or inbox. The returned list shows the stored type only after the server accepts it. Packaged Default Workflow, Simple Workflow, Local Content, and the system default are `403` and are not mutated. An Admin or None assignment is `409` and is not changed. An unchanged type, a blank role, or any other value is `400`. A role that is not on the step is `404` and is not added. Missing workflow or step is `404`. Non-Admin is `403`. |
| `POST` | `/services/workflows/{idOrName}/steps/{stepName}/roles` | **Admin.** Add one existing workflow role onto the path step (`WorkflowStepRoleAdd` wrap: required `roleName` and `assignmentType` of `READER` or `ASSIGNEE`). Not `PUT .../role-assignment`. The role must already exist on the workflow and must not already be assigned to that step. Notify and inbox stay at the assigned-role defaults and are not edited. Does not rename the step or change other roles. The returned list includes the role only after the server accepts it. Packaged and system-default workflows are `403` and are not mutated. A role already on the step is `409`. A blank role or any other type is `400`. Missing workflow, step, or role is `404`. Non-Admin is `403`. |
| `DELETE` | `/services/workflows/{idOrName}/steps/{stepName}/roles/{roleName}` | **Admin.** Remove one Reader or Assignee role from the path step. Not `PUT .../role-assignment` and not `POST .../roles`. Other steps keep the role. Notify and inbox flags on remaining roles are not edited. The role stays listed until the server accepts the delete. Packaged and system-default workflows are `403` and are not mutated. An Admin or None assignment is `409` and is not removed. A blank step or role is `400`. Missing workflow, step, or role is `404`. Non-Admin is `403`. Returns the assignment list after the delete. |
| `GET` | `/services/workflows/{idOrName}/graph` | **Admin.** Graph (`WorkflowGraph`: `nodes`, `roles` (workflow role names), `edges` with `from` / `to` / `label` / `commentRequired`, and on regular edges `approvalsRequired`, `defaultTransition`, and `allowAllRoles` (`true` while every role may fire it; `allowedRoles` lists the role names only after a restriction), and on aging edges `aging` and `agingType` (`ABSOLUTE`, `REPEATED`, or `SYSTEM_FIELD`). Absolute and repeated edges include `intervalMinutes`. A `SYSTEM_FIELD` edge includes `systemField` (`CONTENTSTARTDATE`, `CONTENTEXPIRYDATE`, or `REMINDERDATE`) and omits `intervalMinutes`. Also `packaged`, `defaultWorkflow`). Stock names (Default Workflow, Simple Workflow, Local Content) and the server default flag set `packaged` true. Read-only. Missing workflow is `404`; non-Admin is `403`. |
| `POST` | `/services/workflows/{idOrName}/transitions` | **Admin.** Create one transition between existing steps (`WorkflowTransitionWrite` wrap: required `from`, `to`, and `label`). Does not create steps. Duplicate from/label/to is `409`. Invalid names are `400`. Missing workflow or step is `404`. Packaged/default workflows are `403`. Returns the updated `WorkflowGraph`. |
| `POST` | `/services/workflows/{idOrName}/aging-transitions` | **Admin.** Create one aging transition between existing steps on this same resource (`WorkflowAgingTransitionWrite` wrap: required `from` and `to`; a positive `intervalMinutes` for absolute and repeated; optional `type`). Omit `type`, or send `ABSOLUTE`, to create an absolute aging transition (`Aging {minutes}`). Send `type` `REPEATED` to add one repeated aging transition (`Repeated aging {minutes}`) without a second URL. Send `type` `SYSTEM_FIELD` and `systemField` (`CONTENTSTARTDATE`, `CONTENTEXPIRYDATE`, or `REMINDERDATE`) to add one system-field aging transition (`System field aging {field}`) on this same resource. Do not send a minute interval for system-field aging. The interval unit for absolute and repeated is minutes. Does not create steps, change an existing interval, delete an edge, or set comment-required. Absolute and repeated edges stay when a system-field edge is added. A duplicate of the same type for that from, to, and interval, or the same system field, is `409`. Any other type, a blank system field, or an unknown system field is `400` and is not saved. A blank destination or a non-positive absolute or repeated interval is `400`. Missing workflow or step is `404`. Packaged/default workflows are `403`. Returns the updated `WorkflowGraph`. Absolute and repeated edges include `intervalMinutes`. A system-field edge includes `systemField` and omits `intervalMinutes`. |
| `PUT` | `/services/workflows/{idOrName}/aging-transitions/interval` | **Admin.** Change the minute interval on one existing absolute or repeated aging transition (`WorkflowAgingIntervalWrite` wrap: required `from`, `to`, current `intervalMinutes`, and a different positive `newIntervalMinutes`; optional `type`). Omit `type`, or send `ABSOLUTE`, to change one absolute aging transition. A generated `Aging {minutes}` label is rewritten to the new interval. A duplicate absolute interval for that from and to is `409`. Send `type` `REPEATED` to change one repeated aging transition on this same resource. An absolute edge that shares from, to, and the current interval stays. A generated `Repeated aging {minutes}` label is rewritten to the new interval. A duplicate repeated interval for that from and to is `409`. An absolute edge that already uses the new interval is not a conflict. `SYSTEM_FIELD` or any other type is `400` and is not written. A blank step, a non-positive interval, or an unchanged interval is `400`. Missing workflow, step, or aging edge of that type is `404`. Packaged/default workflows are `403` and are not mutated. The row shows the new minutes only after success. Returns the updated `WorkflowGraph`. |
| `PUT` | `/services/workflows/{idOrName}/aging-transitions/system-field` | **Admin.** Change the content-status date column on one existing system-field aging transition (`WorkflowAgingSystemFieldWrite` wrap: required `from`, `to`, current `systemField`, and a different `newSystemField`). Both columns must be `CONTENTSTARTDATE`, `CONTENTEXPIRYDATE`, or `REMINDERDATE`. The edge stays `SYSTEM_FIELD`. A generated `System field aging {field}` label is rewritten to the new column. Absolute and repeated edges stay, including an absolute edge whose interval is 1 minute. A duplicate system field for that from and to is `409`. A blank step, a blank column, the same column, or a column outside that set is `400` and is not written. Missing workflow, step, or system-field edge is `404`. Packaged/default workflows are `403` and are not mutated. The row shows the new column only after success. Returns the updated `WorkflowGraph`. This is not `PUT .../aging-transitions/interval`. |
| `DELETE` | `/services/workflows/{idOrName}/aging-transitions?from={step}&to={step}&intervalMinutes={minutes}` | **Admin.** Delete one aging transition on this same resource. Query `from` and `to` are required. Omit `type`, or send `ABSOLUTE`, with a positive `intervalMinutes` to delete one absolute aging transition. A repeated or system-field aging transition that uses the same from, to, and interval is `409` and is not deleted. Send `type` `REPEATED` and `intervalMinutes` to delete one repeated aging transition; an absolute edge that shares from, to, and interval stays. Send `type` `SYSTEM_FIELD` and `systemField` (`CONTENTSTARTDATE`, `CONTENTEXPIRYDATE`, or `REMINDERDATE`) to delete one system-field aging transition; do not send a minute interval. Absolute and repeated edges stay, including an absolute edge whose interval is 1 minute. The chosen row is gone only after success. Does not delete steps or regular transitions. A blank step, an unknown type, a non-positive absolute or repeated interval, or a blank or unknown system field is `400`. Missing workflow, step, or aging edge of that type is `404`. A match of a different aging type is `409` and is not deleted. Packaged/default workflows are `403` and are not mutated. Returns the updated `WorkflowGraph`. |
| `PUT` | `/services/workflows/{idOrName}/transitions?from={step}&label={label}&to={step}` | **Admin.** Update the label and destination of one existing transition (`WorkflowTransitionWrite` wrap: new `label` and `to`). Query `from` and `label` identify the edge; query `to` is required when the label is ambiguous. Does not move the source step or create steps. A colliding edge is `409`. Invalid names or an ambiguous label are `400`. Missing workflow, step, or transition is `404`. Packaged/default workflows are `403`. Returns the updated `WorkflowGraph`. |
| `PUT` | `/services/workflows/{idOrName}/transitions/comment-required?from={step}&label={label}&to={step}` | **Admin.** Set `commentRequired` on one existing transition (`WorkflowTransitionComment` wrap). `from` and `label` are required. `to` is required when the label is ambiguous. Returns the updated graph. Does not create or delete the transition. Packaged/default workflows are `403`. Aging transitions are `400`. Missing workflow, step, or transition is `404`. |
| `PUT` | `/services/workflows/{idOrName}/transitions/approvals-required?from={step}&label={label}&to={step}` | **Admin.** Set how many approvals one existing regular transition requires (`WorkflowTransitionApprovals` wrap: required non-negative whole number `approvalsRequired`, including zero). `from` and `label` are required. `to` is required when the label is ambiguous. Returns the updated graph with `approvalsRequired` on regular edges. The count changes only after success. Does not create or delete the transition, and does not change the label, destination, comment flag, default flag, or any other edge. A blank step or label, a negative count, an unchanged count, an ambiguous label, or an aging transition is `400` and leaves the stored count. Packaged/default workflows are `403` and are not mutated. Missing workflow, step, or transition is `404`. A stored negative count is each-role approval and is `409`; that count is not overwritten. |
| `PUT` | `/services/workflows/{idOrName}/transitions/default?from={step}&label={label}&to={step}` | **Admin.** Mark one existing regular transition as the default from its step (`WorkflowTransitionDefault` wrap: `defaultTransition` `true`). `from` and `label` are required. `to` is required when the label is ambiguous. Returns the updated graph with `defaultTransition` on regular edges. The chosen transition is the only default from that step, and the previous default on that step is cleared, only after success. Does not create or delete the transition, and does not change the label, destination, comment flag, approval count, or defaults on other steps. A blank step or label, a transition that is already the only default, an ambiguous label, an aging transition, or `false` on a transition that is not the default is `400` and leaves the stored flags. Packaged/default workflows are `403` and are not mutated. Missing workflow, step, or transition is `404`. `false` on the current default is `409` and does not clear it. |
| `PUT` | `/services/workflows/{idOrName}/transitions/allowed-role?from={step}&label={label}&to={step}` | **Admin.** Restrict one existing regular transition that still allows every role to a single workflow role (`WorkflowTransitionAllowedRole` wrap: required `roleName`). `from` and `label` are required. `to` is required when the label is ambiguous. The role must already exist on the workflow. Returns the updated graph. `allowAllRoles` becomes `false` and `allowedRoles` lists that one role only after success. A single name may be a JSON string or a one-element array; both mean that role. Does not create or delete the transition, add a second role, clear the restriction, assign the role to a step, or change the label, destination, comment flag, approval count, default flag, other edges, or aging. A blank step, label, or role, an ambiguous label, or an aging transition is `400` and leaves allow-all. Packaged/default workflows are `403` and are not mutated. Missing workflow, step, transition, or role is `404`. A transition that is already restricted, or `roleName` equal to `*ALL*`, is `409` and does not change the stored list. |
| `POST` | `/services/workflows/{idOrName}/transitions/allowed-roles?from={step}&label={label}&to={step}` | **Admin.** Add one existing workflow role to a regular transition that is already restricted (`WorkflowTransitionAllowedRole` wrap: required `roleName`). Not `PUT .../allowed-role`. `from` and `label` are required. `to` is required when the label is ambiguous. The role must already exist on the workflow and must not already be allowed to fire that transition. Returns the updated graph. `allowAllRoles` stays `false`. `allowedRoles` lists the previous roles and the added role only after success. Two or more names are a JSON array. Does not create or delete the transition, perform the first restriction, clear the list so every role may fire it, assign the role to a step, or change the label, destination, comment flag, approval count, default flag, other edges, or aging. A blank step, label, or role, an ambiguous label, or an aging transition is `400` and leaves the previous list. Packaged/default workflows are `403` and are not mutated. Missing workflow, step, transition, or role is `404`. A transition that still allows every role, a role already on the list, or `roleName` equal to `*ALL*` is `409` and does not change the stored list. |
| `DELETE` | `/services/workflows/{idOrName}/transitions/allowed-roles?from={step}&label={label}&to={step}` | **Admin.** Clear the role list on one regular transition that is already restricted so every role may fire it again. No request body. Not `POST .../allowed-roles`, not `PUT .../allowed-role`, and not `DELETE .../allowed-roles/{roleName}`. `from` and `label` are required. `to` is required when the label is ambiguous. Returns the updated graph. `allowAllRoles` becomes `true` and `allowedRoles` is omitted only after success. Does not create or delete the transition, perform the first restriction, add a role, remove one role while staying restricted, assign a role to a step, or change the label, destination, comment flag, approval count, default flag, other edges, or aging. A blank step or label, an ambiguous label, or an aging transition is `400` and leaves the previous list. Packaged/default workflows are `403` and are not mutated. Missing workflow, step, or transition is `404`. A transition that already allows every role is `409` and does not change the stored list. |
| `DELETE` | `/services/workflows/{idOrName}/transitions/allowed-roles/{roleName}?from={step}&label={label}&to={step}` | **Admin.** Remove one existing workflow role from a regular transition that already lists two or more roles. No request body. Not `DELETE .../allowed-roles` without a role name, which clears the list so every role may fire it. `from` and `label` are required. `to` is required when the label is ambiguous. The path role must already exist on the workflow and must already be allowed to fire that transition. Returns the updated graph. `allowAllRoles` stays `false`. `allowedRoles` lists the roles that remain, and not the removed role, only after success. Does not create or delete the transition, perform the first restriction, add a role, clear the list, assign the role to a step, or change the label, destination, comment flag, approval count, default flag, other edges, or aging. A blank step, label, or role, an ambiguous label, or an aging transition is `400` and leaves the previous list. Packaged/default workflows are `403` and are not mutated. Missing workflow, step, transition, or role is `404`. A transition that still allows every role, a role that is not on the list, `roleName` equal to `*ALL*`, or removing the last remaining role is `409` and does not change the stored list. Use the clear call to allow every role again. |
| `DELETE` | `/services/workflows/{idOrName}/transitions?from={step}&label={label}&to={step}` | **Admin.** Delete one transition between existing steps. `from` and `label` are required. `to` is required when more than one transition on that step shares the label. Returns the updated `WorkflowGraph`. Does not delete steps. Packaged/default workflows are `403`. Missing workflow, step, or transition is `404`. Blank `from`/`label` or an ambiguous label is `400`. Non-Admin is `403`. |
| `DELETE` | `/services/workflows/{idOrName}/steps/{stepName}` | **Admin.** Delete one step only when no regular or aging transition still uses it (outgoing or incoming). Returns the updated `WorkflowGraph`. Does not rewire neighboring steps. Packaged/default workflows are `403`. Missing workflow or step is `404`. Invalid or blank step name is `400`. A step that is still referenced is `409`. Non-Admin is `403`. |

JSON list and detail may wrap under Jackson / JAXB root `Workflow` (including nested
`{ "Workflow": { "Workflow": { … } } }` envelopes). The name field is `workflowName`;
some serializers also emit `name`. **Developer → Workflows** unwraps those envelopes
and binds `workflowName` (or the `name` alias) before rendering detail. A wrapped
payload without a top-level `workflowName` must still open **Default Workflow** /
**Simple Workflow** instead of **Could not load workflow**. There is **no Object ACL**
section on workflow detail.

### Workflow allowed content types (SY-06)

Content-type ↔ workflow associations can be edited from **either** side:

| Side | FR | Path |
|------|----|------|
| Content type → workflows | CD-08 | `PUT /services/contenttypes/{idOrName}/allowedWorkflows` (held CT design lock; does not unlock) |
| Workflow → content types | SY-06 | `GET` / `PUT /services/workflows/{idOrName}/allowedContentTypes` (Admin; acquires/releases a design lock per affected content type) |

These are the **same** underlying associations (`PSX_CONTENTTYPE_WORKFLOW` / content-editor
workflow inclusion list). CD-08 remains the content-type detail editor path. SY-06 is the
workflow-side Admin catalog under the public REST `/services/workflows` root (not
`/services/workflowmanagement/workflows`).

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/workflows/{idOrName}/allowedContentTypes` | List content types associated with the workflow |
| `PUT` | `/services/workflows/{idOrName}/allowedContentTypes` | Full-replace associations for this workflow (empty list clears) |

`idOrName` is a workflow name, numeric uuid, or guid string. Wildcards are rejected (`400`).
Unknown workflow is `404`. Admin only (`403` otherwise).

PUT body Jackson root wrap:

```json
{
  "WorkflowContentTypes": {
    "allowedContentTypes": [
      { "name": "percPage", "guid": { "stringValue": "0-2-311" } }
    ]
  }
}
```

| Status | Typical meaning |
|--------|-----------------|
| `200` | Updated; response is the new `NamedObjectRef` list for this workflow |
| `400` | Missing `allowedContentTypes`, unknown content-type id/name, invalid id, or wildcard |
| `403` | Caller is not Admin (or missing request session/user on PUT) |
| `404` | Workflow not found |
| `409` | Design lock conflict on an affected content type |
| `500` | Unexpected error |

**Lock model vs CD-08:** CD-08 requires the caller to already hold the content-type design
lock (`POST .../contenttypes/{id}/lock`) and leaves it held. SY-06 PUT locks each content
type it changes and releases the lock on save, because a workflow-side replace can touch
many content types.

**Empty list clear:** Send `"allowedContentTypes": []` under the `WorkflowContentTypes`
root. On some CXF Jackson UNWRAP paths an empty JSON array arrives as a null field; the
resource treats a present body with a null list as clear (same as `[]`).

**SPA:** [Developer Workflows](id:admin-developer-workflows) detail exposes **Allowed
content types** against this API. Content-type side chrome remains
[Developer Content Types](id:admin-developer-content-types).

## Design capability gaps (`designGaps`)

Some Developer detail payloads include a **`designGaps`** array so clients know what the REST
surface does **not** yet match full Workbench / design-WS capability.

### Structured shape (all Developer detail DTOs)

**Breaking change (REST-GAPS-01):** on **content type**, **template**, **slot**, **shared field
group**, **system definition**, **CE control**, **locale**, **server configuration**,
**pipeline application**, **application file**, **relationship type**, **search**, and **view**
detail responses, `designGaps` is no longer a free-text string array. Each entry is a structured
object (`{ "code", "message" }`). Integrators that treated entries as bare strings must update.
All Developer detail DTOs that expose `designGaps` now use the structured shape;
there is no dual-shape / dual-version wire for these paths in this release.

On those migrated detail responses, each gap is a structured object:

```json
{
  "designGaps": [
    {
      "code": "CT_TEMPLATE_ASSOC_SAVE_ORDER",
      "message": "Template association save is a separate design write after content-type save; if it fails, meta/field/workflow changes may already be committed"
    }
  ]
}
```

| Field | Role |
|-------|------|
| **`code`** | Stable machine-readable id for SPA grouping, docs links, and future i18n keys |
| **`message`** | English human-readable text for operators (this release) |

Do **not** treat these entries as free-text strings on the migrated detail paths.

Migrated detail gap codes (core/content & system): `SF_SYSTEM_DEF_SEPARATE` (shared field
group), `SYS_SHARED_FIELDS_SEPARATE` (system definition), `CTL_SYSTEM_READONLY` (CE control
detail), `LOC_FORMAT_CHAIN_RUNTIME_ONLY` (locale detail), and `CFG_CREATE_UNSUPPORTED` (server
configuration detail). Migrated detail gap codes (pipelines, application files, relationship
types, searches, views): `PIPE_IR_GRAPH_WRITE_UNSUPPORTED` (pipeline application detail),
`SR_VIEWS_SEPARATE_CATALOG` (search detail), `VW_PACKAGED_IMMUTABLE` and
`VW_SEARCHES_SEPARATE_CATALOG` (view detail); application file and relationship type detail
carry an empty structured array once their write surfaces are complete.

**Content-type shipped-feature gaps retired (#8735):** `GET /services/contenttypes/{idOrName}`
no longer emits the stale shipped-feature gap codes `CT_FIELD_RULE_EXPR`, `CT_ITEM_EXITS`,
`CT_CREATE_DELETE`, `CT_FIELD_CREATE_DELETE`, `CT_SHARED_FIELD_INCLUSION`, `CT_ICON_STRATEGY`,
`CT_SEARCH_INDEXING`, or `CT_IMPORT_EXPORT`. Content-type detail `designGaps` now carries only
the genuine semantics/limitation notices (`CT_WF_TEMPLATE_ASSOC_SEMANTICS`,
`CT_TEMPLATE_ASSOC_SAVE_ORDER`) plus `CT_CONTROL_RESOLUTION` when display control/label
resolution fails. Clients no longer need to filter retired codes.

Clients should render **`message`** when present and fall back to **`code`** (or a legacy string)
when needed.

### List vs detail (payload dedup)

Catalog-level gaps are **shared** across every object of a type (they are not per-item data). To
avoid repeating the same large array on every list row:

| Response | `designGaps` |
|----------|--------------|
| **List** (`GET ./searches`, `./views`, `./cecontrols`, `./serverconfigs`, `./relationshiptypes`, `./applicationfiles/{app}`, .) | Typically **omitted** (null / empty  not serialized) |
| **Detail** (`GET ./{idOrName}` or `GET ./applicationfiles/{app}/content`) | **Present** with the full catalog-level list |

SPA detail panels already fall back to local constants when the server omits gaps. Integrators
should treat missing `designGaps` on list rows as "use the detail resource (or known catalog
constants), not as `no gaps'."

Content-type detail may still include **extra** per-item gaps (for example control-resolution
failures); those remain on the detail payload only. Structured `{ code, message }` entries apply
on all migrated detail paths described above.

## Content editor controls (catalog)

Content editor **control** definitions (Workbench / Developer **Controls**, UI-01) are exposed
under `/services/cecontrols`. List and detail include system (packaged) and user (custom)
controls. Backing is **ALT** — `PSSystemControlManager` / `PSCustomControlManager` — there is
no SOAP design twin and this API does not invent one.

Admin **write** persists **user** controls as an XSL file under
`rx_resources/stylesheets/controls` plus the custom-control import list
(`PSCustomControlManager.writeImports`). Packaged **system** controls are read-only.
**Developer → CE Controls** SPA chrome **creates**, **saves**, **deletes**, and **edits
XSL source** for user controls (`POST` / `PUT` / `DELETE` `/services/cecontrols`).
`GET /services/cecontrols/{name}` **round-trips** `xslSource` for user controls (list
rows omit it). Create and save may send `xslSource`, or omit it for the server default
stylesheet. Packaged **system** controls stay read-only (**409**, no file mutation).

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/cecontrols` | List system and user CE controls |
| `GET` | `/services/cecontrols/{name}` | Load one control by name (user-control `xslSource` round-trip) |
| `POST` | `/services/cecontrols` | **Admin.** Create a user control (XSL file + import list) |
| `PUT` | `/services/cecontrols/{name}` | **Admin.** Update a user control (metadata and/or optional `xslSource`) |
| `DELETE` | `/services/cecontrols/{name}` | **Admin.** Delete a user control (removes the user XSL file and refreshes imports) |

JSON objects use the `ControlDef` wire type. POST/PUT JSON is wrapped under a `ControlDef`
root (JAXB/Jackson UNWRAP_ROOT_VALUE). Detail `designGaps` is a structured `{ code, message }`
array; code `CTL_SYSTEM_READONLY` reports that packaged system controls are read-only (list
rows omit the catalog-level array). Prefer the generated OpenAPI schema as the
integration source of truth.

### Control write contract (Admin)

Create (`POST /services/cecontrols`) persists immediately. JSON body requires `name` (unique
across system **and** user controls, case-insensitive; **no whitespace** or wildcards).
Optional `displayName`, `description`, `dimension` (`single` default; `array`; `table`),
`choiceSet` (`none` default; `required`; `optional`), and `xslSource` are applied. When
`xslSource` is omitted the server writes a default user-control stylesheet from that
metadata. Duplicate name is **409**. Blank / whitespace / wildcard names are **400**.
Non-Admin is **403**. The new control is then `GET /services/cecontrols/{name}` **200** and
appears on `GET /services/cecontrols`.

Update (`PUT /services/cecontrols/{name}`) updates a **user** control. Name is the catalog
key and is not renamed on PUT. Developer chrome always sends `displayName`, `dimension`, and `choiceSet` (blank dimension/choice set send `single` / `none`). Blank `description` and `xslSource` are omitted on the wire. The source editor sends the current
stylesheet when it is non-blank. Omitted `xslSource` regenerates a default stylesheet from
metadata (send `xslSource` to keep a custom stylesheet). When `xslSource` is supplied on
update, explicitly sent metadata fields (`displayName`, `dimension`, `choiceSet`,
`description`) win over the stylesheet's `ControlMeta` before persisting, so a metadata-only
edit is reflected on the PUT response and the next GET/list. Invalid `xslSource` is **400**.
Unknown name is **404**. A **system** control is **409** (packaged files are not mutated).
Non-Admin is **403**.

Delete (`DELETE /services/cecontrols/{name}`) returns **204** when a user control is
removed; a following `GET` is **404**. Unknown name is **404**. A **system** control is
**409** (not deleted). Non-Admin is **403**.

**Developer → CE Controls** creates a user control from the catalog (**New user control**).
Name is required, unique, and cannot contain whitespace or wildcards; it is read-only after
create. Duplicate name is **409**. Invalid name is **400**. Open a user control to **Save**
(`PUT`) or **Delete** (`DELETE` **204**, following GET **404**, catalog omits the row).
Omitted `xslSource` on PUT uses the server default stylesheet. User-control GET includes
the persisted stylesheet so the Developer source editor can round-trip it. Packaged
**system** controls stay non-creatable / non-editable / non-deletable (POST/PUT/DELETE
that uses a system name is **409**). See [Developer CE Controls](id:admin-developer-ce-controls).

Example create body:

```json
{
  "ControlDef": {
    "name": "myUserControl",
    "displayName": "My User Control",
    "description": "Created via REST",
    "dimension": "single",
    "choiceSet": "none"
  }
}
```

| Status | Typical meaning |
|--------|-----------------|
| `200` | List / get / create / update success |
| `204` | Delete success |
| `400` | Invalid input (missing name, whitespace/wildcard name, invalid dimension/choiceSet/xslSource) |
| `403` | Caller is not Admin |
| `404` | User control not found |
| `409` | Duplicate name, or attempt to mutate/delete a packaged system control |
| `500` | Control manager or file I/O failure |
| `503` | Control adaptor not configured |

## Relationship types (catalog)

Server **relationship type** definitions (Workbench / Developer **System Design → Relationship
Types**, SY-03) are exposed under `/services/relationshiptypes`. List and detail include
**system** and **user** types with category, cloning/revision flags, cloning field
overrides (`cloneOverrides`), properties, and effects.
Backing is `IPSSystemDesignWs` (`findRelationshipTypes` / `loadRelationshipTypes` /
`createRelationshipTypes` / `saveRelationshipTypes` / `deleteRelationshipTypes`) — the same
design web service SOAP uses. There is no new SOAP surface.

Admin **write** creates, updates, and deletes **user** relationship types only. Packaged
**system** types are read-only (**409** on mutate/delete). **Developer → Relationship Types**
exposes the same Admin create/save/delete chrome for user types (system types stay
read-only in the SPA) — see [Developer Relationship Types](id:admin-developer-relationship-types).

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/relationshiptypes` | List relationship types |
| `GET` | `/services/relationshiptypes/{idOrName}` | Load one type by name or GUID string |
| `POST` | `/services/relationshiptypes` | **Admin.** Create a user relationship type (optional `copyFrom`) |
| `PUT` | `/services/relationshiptypes/{idOrName}` | **Admin.** Update mutable fields of a user type |
| `DELETE` | `/services/relationshiptypes/{idOrName}` | **Admin.** Delete a user relationship type |

JSON objects use the `RelationshipType` wire type. Detail `designGaps` is a structured
`{ code, message }` array (empty after admin write; list rows omit the catalog-level array).
Prefer the generated OpenAPI schema as the
integration source of truth. Detail and write keys use a **path** parameter (`idOrName`) —
names must not contain `/` or whitespace.

### Relationship type write contract (Admin)

Create (`POST /services/relationshiptypes`) persists immediately via
`createRelationshipTypes` + `saveRelationshipTypes`. JSON body requires `name` (no whitespace,
no wildcards). Provide either:

* `category` — category **code** (`rs_activeassembly`, `rs_copy`, `rs_promotable`,
  `rs_translation`, …) or **label** (`Active Assembly`, `New Copy`, …), or
* `copyFrom` — name or GUID of an existing type whose mutable fields (label, description,
  cloning/revision flags, user properties, cloning field overrides, effects) are copied
  onto the new **user** type (Workbench copy-from-system).

`label` defaults to `name` when omitted. Duplicate name is **409**. Blank / invalid name or
missing category (when `copyFrom` is absent) is **400**. Unknown `copyFrom` is **400**.
Non-Admin is **403**. The new type is then `GET /services/relationshiptypes/{name}` **200** and
appears on `GET /services/relationshiptypes`.

Update (`PUT /services/relationshiptypes/{idOrName}`) updates mutable fields of a **user** type
(label, description, category, `allowCloning` / revision flags, user properties,
`cloneOverrides`, `effects`). Identity (`name`) is not renamed on PUT — round-trip GET then PUT for
boolean flags. When `cloneOverrides` is present, the **full** cloning field-override list is
replaced (`fieldName` + `extensionRef` + optional `extensionParams`); an empty array
**clears** overrides. Omit the property to leave existing overrides unchanged. When a
JAX-RS provider drops `cloneOverrides: []`, send `clearCloneOverrides: true` (same
intent as an empty list). Missing
`fieldName` / `extensionRef` or an unparseable extension ref is **400**. Duplicate
`fieldName` values are **400**. When `effects` is present, each entry is matched to an
**existing** effect by `extensionRef` (preferred) or `name`. Matched effects update
`conditions` (`variable`, `operator`, `value`, optional `booleanOperator`) and
`executionContexts` (XML type names such as `PreConstruction`, `PostWorkflow`). Empty
`conditions` / `executionContexts` **clear** those lists; `clearConditions` /
`clearExecutionContexts` are companions when a provider drops `[]`. Unknown effect match
or invalid execution context / missing condition variable is **400**. This API does not
add or delete effect extensions. Unknown key is **404**. A **system** type is
**409**. Non-Admin is **403**. Lock conflicts are **409**.

Example cloning field-override fragment on PUT (wrap under `RelationshipType` as for other
writes):

```json
{
  "cloneOverrides": [
    {
      "fieldName": "sys_title",
      "extensionRef": "Java/global/percussion/generic/sys_Literal",
      "extensionParams": ["cloned"]
    }
  ]
}
```

Example effect condition / execution-context fragment on PUT:

```json
{
  "effects": [
    {
      "extensionRef": "Java/global/percussion/generic/sys_Literal",
      "conditions": [
        { "variable": "sys_title", "operator": "=", "value": "yes" }
      ],
      "executionContexts": ["PreConstruction", "PostWorkflow"]
    }
  ]
}
```

Delete (`DELETE /services/relationshiptypes/{idOrName}`) returns **204** when a user type is
removed; a following `GET` is **404**. Unknown key is **404**. A **system** type is **409**
(not deleted). Non-Admin is **403**.

Operators can also use **Developer → Relationship Types** create/edit/delete for user
types (same REST contract). Integrators may call the REST path directly.

Example create body:

```json
{
  "RelationshipType": {
    "name": "MyUserRel",
    "label": "My User Rel",
    "category": "rs_activeassembly",
    "description": "Created via REST"
  }
}
```

Example copy-from-system body:

```json
{
  "RelationshipType": {
    "name": "CopiedRel",
    "copyFrom": "ActiveAssembly"
  }
}
```

| Status | Typical meaning |
|--------|-----------------|
| `200` | List / get / create / update success |
| `204` | Delete success |
| `400` | Invalid input (missing name/category, whitespace/wildcard name, unknown copyFrom, invalid cloneOverrides or effect conditions/contexts) |
| `403` | Caller is not Admin |
| `404` | User relationship type not found |
| `409` | Duplicate name, system type immutable, or design lock conflict |
| `500` | Design WS failure |
| `503` | Relationship type adaptor not configured |

## Velocity snippets (catalog)

Built-in **Velocity macro snippets** for template authors (Workbench / Developer **Assembly**
snippet library, AS-09) are exposed under `/services/velocity/snippets`. The catalog covers
Appendix C field, slot, and misc macros (and short samples) with stable ids and insert text
aligned with shipped `sys_assembly.vm` macros. This surface is **read-only** — it does not
edit System/User Velocity configuration files (see [Server configuration files](#server-configuration-files-catalog)
for `USER_VELOCITY_MACROS` / related SY-02 keys). The **Developer → Templates** source editor
**Insert snippet** control loads this catalog and inserts the selected text at the caret
(see [Developer Templates](id:admin-developer-templates)). Integrators may also call GET
directly.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/velocity/snippets` | List built-in Velocity snippets (`id`, `title`, `category`, `insertText`) |
| `GET` | `/services/velocity/snippets/{id}` | Load one snippet by stable id (case-insensitive) |

JSON objects use the `VelocitySnippet` wire type. Categories are `field`, `slot`, and `misc`.
Prefer the generated OpenAPI schema as the integration source of truth.

Example list row:

```json
{
  "id": "field.displayfield",
  "title": "displayfield",
  "category": "field",
  "insertText": "#displayfield(\"rx:title\")"
}
```

| Status | Typical meaning |
|--------|-----------------|
| `200` | List / get success |
| `404` | Unknown snippet id |
| `500` | Unexpected adaptor failure |
| `503` | Velocity adaptor not configured |

Registered Velocity **extensions** (tools) remain on `GET /services/velocity/tools` and are
separate from this macro snippet catalog.

## Server configuration files (catalog)

Named **server configuration** files (Workbench / Developer **Server Configs**, SY-02) are exposed
under `/services/serverconfigs`. The catalog is the fixed `PSConfigurationTypes` allow-list
(logging, tidy, navigation, workflow, velocity macros, auth types, and related). Backing is
`IPSSystemService.loadConfiguration` / `saveConfiguration` — the same typed configuration
descriptors Workbench system-design uses. Clients never supply a filesystem path.

Admin **write** updates the **file body** of an allow-listed key only. Path traversal, separators,
and unknown enum names are **404** (no arbitrary filesystem write). Configuration **create**
(adding new types) remains a design gap. **Locking** is `POST .../lock` / `POST .../unlock`;
PUT requires a held design-session lock (**409** if unlocked or held by another user).

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/serverconfigs` | List allow-listed server configuration summaries (no file body) |
| `GET` | `/services/serverconfigs/{name}` | Load one configuration by enum name (e.g. `LOG_CONFIG`) including `content` when available |
| `POST` | `/services/serverconfigs/{name}/lock` | **Admin.** Acquire a self-only design-session lock |
| `POST` | `/services/serverconfigs/{name}/unlock` | **Admin.** Release a lock owned by this session (`204`) |
| `PUT` | `/services/serverconfigs/{name}` | **Admin.** Replace the file body; requires a held lock |

JSON objects use the `ServerConfigSummary` wire type (`name`, `displayName`, `fileName`,
`description`, `typeId`, optional `content` / `mimeType` / `characterEncoding` /
`contentLength`, and detail-only structured `designGaps` `{ code, message }`; code
`CFG_CREATE_UNSUPPORTED` reports that configuration create is not supported). Prefer the
generated OpenAPI schema as the integration source of truth.

### Server configuration write contract (Admin)

Update (`PUT /services/serverconfigs/{name}`) requires Admin. `{name}` must be a
`PSConfigurationTypes` enum name such as `LOG_CONFIG`, `TIDY_CONFIG`, or
`USER_VELOCITY_MACROS` (letters, digits, and underscore only). The JSON body must include
`content` (file text; empty string is allowed). Under CXF Jackson
`WRAP_ROOT_VALUE` / `UNWRAP_ROOT_VALUE`, send
`{ "ServerConfig": { "content": "…" } }` (a bare `{ "content": "…" }` is **400**). Other
metadata fields on the body are ignored for persistence — the server resolves the on-disk
file from the allow-listed type. Unknown or unsafe names are **404** and never call save.
Missing body or missing `content` is **400**. Non-Admin is **403**. Unlocked PUT or a lock
held by another user is **409**. On success the response is the updated detail (same shape
as GET; often wrapped as `{ "ServerConfig": {…} }`), including reloaded `content`.

## Application CMS/resource files (SY-05)

XML **application CMS/resource files** (Workbench / Developer **System Design → CMS / Resource
File** tree under an XML application) are exposed under `/services/applicationfiles`. This surface
lists and reads/writes **relative files under a catalog application root** via
`PSServerXmlObjectStore` (same object-store backends Workbench uses for application files).

**Do not conflate with SY-02 server configs.** `/services/serverconfigs` is a **fixed allow-list** of
named server configuration descriptors (`PSConfigurationTypes` such as `LOG_CONFIG`). It never
accepts an application name or a relative application path. `/services/applicationfiles` never
writes those server configuration keys — only files under a resolved XML application directory.

| Concern | SY-05 `/applicationfiles` | SY-02 `/serverconfigs` |
|---------|---------------------------|------------------------|
| Scope | Files under one XML application root | Fixed server configuration enum keys |
| Path key | `{app}` + query `path` (relative) | `{name}` enum key only |
| Backing | `PSServerXmlObjectStore` application files | `IPSSystemService` configuration load/save |
| Arbitrary FS write | Rejected (catalog app + path-safe relative only) | Rejected (enum allow-list only) |

Admin **write** updates UTF-8 text for a relative path under a catalog application, or
**creates** that file when the path does not yet exist (not a silent 200 no-op). Path traversal,
absolute paths, and unknown applications on GET/PUT are **404** (no arbitrary filesystem write).
Admin **folder create**, **delete**, and **rename/move** use the same relative keys; traversal is
**400**, unknown app/path is **404**, and non-Admin is **403**. Admin **lock / unlock** uses
object-store application file locks (`POST …/lock?path=` and `POST …/unlock?path=`). PUT
requires a lock held by the current session; stale lock is **409**.
**Binary** bodies (non-UTF-8 / NUL-containing) round-trip as raw octet-stream through
`GET/PUT …/binary?path=`: the list/detail JSON flags them with `binary=true` and omits
`content`, and the byte endpoints download/replace the exact bytes without JSON mangling.
**Developer → Application Files** SPA chrome browses, saves, downloads/replaces binary files, and
manages folders against this API
([Developer Application Files](id:admin-developer-application-files)). Integrators may also call
the endpoints directly.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/applicationfiles/{app}` | List relative file paths under a catalog application (no file body) |
| `GET` | `/services/applicationfiles/{app}/content?path=` | Load one relative file including `content` when available |
| `PUT` | `/services/applicationfiles/{app}/content?path=` | **Admin.** Replace UTF-8 text, or create a missing relative file, while holding a design lock |
| `GET` | `/services/applicationfiles/{app}/binary?path=` | **Admin.** Download raw octet-stream bytes for a binary (`binary=true`) file |
| `PUT` | `/services/applicationfiles/{app}/binary?path=` | **Admin.** Replace the file body with raw octet-stream bytes while holding a design lock |
| `POST` | `/services/applicationfiles/{app}/lock?path=` | **Admin.** Acquire a self-only design-session lock |
| `POST` | `/services/applicationfiles/{app}/unlock?path=` | **Admin.** Release a lock owned by this session |
| `POST` | `/services/applicationfiles/{app}/folders?path=` | **Admin.** Create a relative folder |
| `DELETE` | `/services/applicationfiles/{app}/content?path=` | **Admin.** Delete a relative file or folder (recursive) |
| `POST` | `/services/applicationfiles/{app}/move` | **Admin.** Rename or move a relative file or folder |

JSON objects use the `ApplicationFile` / `ApplicationFileSummary` wire type (`applicationName`,
`path`, `name`, optional `directory`, optional `content` / `mimeType` / `characterEncoding` /
`contentLength`, `binary` when the body is not valid UTF-8, and detail-only structured
`designGaps` `{ code, message }`). Prefer
the generated OpenAPI schema as the integration source of truth. File paths use a **query**
parameter (`path`) because relative paths contain `/`.

### Application file write contract (Admin)

Update (`PUT /services/applicationfiles/{app}/content?path=`) requires Admin. `{app}` must resolve
to a trusted object-store application catalog name (letters/digits/underscore-style single segment;
numeric id also accepted). `path` must be a **relative** path under that application root (`/`
separators; no `..`, no absolute / drive / UNC form). The JSON body must include `content` (file
text; empty string is allowed). A `path` field on the body is **ignored for persistence** — only
the query `path` selects the file. When the relative path does not yet exist under the application
root, PUT **creates** the file (parent directories are created as needed). A directory already
occupying the path is **409**. Unknown application or unsafe path values are **404** and never
call save. Missing body or missing `content` is **400**. Non-Admin is **403**. PUT without a lock
held by this session, or when another user holds the lock, is **409**. GET includes `lock` (owner /
session) when a design lock is held. On success the response is the updated detail (same shape as
GET), including reloaded `content`. The lock remains held until `POST …/unlock`.

Folder create (`POST …/folders?path=`), delete (`DELETE …/content?path=`), and rename/move
(`POST …/move` with `{ "ApplicationFileMove": { "fromPath", "toPath" } }`) require Admin.
Traversal, absolute, drive, UNC, and NUL paths are **400** (`Invalid path`). Unknown application
or missing source is **404**. A destination that already exists, or creating a folder where a
file already lives, is **409**. Moving a folder into itself is **400**.

Binary download/replace (`GET/PUT …/binary?path=`) requires Admin and the same relative path
rules as the text endpoints. `GET` returns the raw bytes as `application/octet-stream` (or the
file MIME type) with no JSON wrapper; `PUT` sends the raw bytes as the request body and returns
the updated detail JSON like the text PUT (the response flags `binary=true` when the new body is
still not valid UTF-8). Binary PUT requires a held design lock (stale lock is **409**). A body
that decodes as valid UTF-8 without NUL is stored and surfaced through the text `content`
surface; a body that does not is stored and surfaced through the binary surface.

| Status | Typical meaning |
|--------|-----------------|
| `200` | List / get / update / folder create / move / lock success |
| `204` | Delete or unlock success |
| `400` | Missing body, missing `content`/`path`, or unsafe path on folder/delete/move |
| `403` | Caller is not Admin |
| `404` | Unknown application, unsafe GET/PUT path, or missing file on GET/DELETE |
| `409` | Destination exists (move), a non-folder occupies the create path, or design lock required / held by another user |
| `500` | Object-store I/O failure |
| `503` | Application file adaptor not configured |

## File Explorer (allow-listed browse)

Workbench **File Explorer** (§12.1) is a **new** Admin catalog under
`/services/fileexplorer`. It lists **operator-configured allow-listed roots** on the CMS
server and their **immediate children** by relative path. The Developer SPA
**File Explorer** tab consumes this API (read-only). It is **not** XML application
CMS/resource files (SY-05, `/services/applicationfiles` when that surface is deployed) and
**not** the fixed server configuration allow-list (SY-02, `/services/serverconfigs`).

Clients never supply a filesystem path as the root key. Root ids are catalog tokens from
`server.properties`. Query `path` is relative under that root (`/` separators). Parent
traversal (`..`), absolute paths, drive letters, and UNC forms are **400**. Unknown
allow-listed ids or missing directories are **404**. Error bodies do **not** echo the raw
path. Write and upload are out of scope. Database Explorer (§12.2) is a
separate Admin catalog under `/services/databaseexplorer`.

Configure roots in `rxconfig/server.properties`:

```properties
fileExplorer.allowListedRoots=rx_resources=rx_resources;drop=/absolute/path/to/drop
```

Entries are `id=path` separated by `;`. `id` is letters, digits, `_`, or `-` (must start
with a letter). Relative paths resolve against the CMS install root. Paths that contain
`..` are skipped. An empty property lists no roots (the server filesystem is never walked
by default).

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/fileexplorer` | **Admin.** List allow-listed roots (`id`, `displayName`, `exists`) — no filesystem path |
| `GET` | `/services/fileexplorer/{rootId}/children?path=` | **Admin.** List immediate children; omit `path` (or blank) for the root |

JSON uses `FileExplorerRoot` / `FileExplorerEntry` (`name`, `relativePath`, `directory`,
optional `size` for files). Prefer the generated OpenAPI schema as the integration source
of truth.

| Surface | Path | Domain |
|---------|------|--------|
| File Explorer (this API) | `/services/fileexplorer` | Allow-listed **server** filesystem browse (Workbench File Explorer) |
| Database Explorer | `/services/databaseexplorer` | Allow-listed JDBC catalog browse (datasources → tables/views) |
| Problems | `/services/problems` | Session design/validation problems (Workbench §12.4) |
| SY-05 application files | `/services/applicationfiles` | XML application CMS/resource files under a catalog application root |
| SY-02 server configs | `/services/serverconfigs` | Fixed `PSConfigurationTypes` configuration file bodies |

| Status | Typical meaning |
|--------|-----------------|
| `200` | List success (empty array when no roots are configured) |
| `400` | Unsafe root id or relative path (`..`, absolute, drive, UNC) |
| `403` | Caller is not Admin |
| `404` | Root or relative directory not found / not allow-listed |
| `503` | File Explorer adaptor not configured |
| `500` | Unexpected I/O or server error |

## Database Explorer (allow-listed JDBC catalog)

Workbench **Database Explorer** (§12.2) is an **Admin** catalog under
`/services/databaseexplorer`. It lists **operator-configured allow-listed
datasources** and their **TABLE** / **VIEW** objects from JDBC
`DatabaseMetaData`. The Developer SPA **Database Explorer** tab consumes this
API (read-only). It is **not** File Explorer (`/services/fileexplorer`).

Clients never supply a JDBC URL as the catalog key. Datasource ids are catalog
tokens from `server.properties`. Parent traversal, JDBC URLs, and
**non-allow-listed** names are **400**. Error bodies do **not** echo JDBC URLs
or credentials. Write, SQL, and DDL are out of scope.

Configure datasources in `rxconfig/Server/server.properties`:

```properties
databaseExplorer.allowListedDatasources=cms=repository
```

Entries are `id` or `id=cmsDatasourceName` separated by `;`. `id` is letters,
digits, `_`, or `-` (must start with a letter). The reserved token `repository`
maps to the CMS repository datasource. An empty property lists no datasources
(JDBC metadata is never cataloged by default).

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/databaseexplorer` | **Admin.** List allow-listed datasources (`id`, `displayName`, `repository`, `available`) — no JDBC URL |
| `GET` | `/services/databaseexplorer/{datasourceId}/tables` | **Admin.** List TABLE and VIEW objects for that catalog id |

JSON uses `DatabaseExplorerDatasource` / `DatabaseExplorerTable` (`name`, `type`,
optional `schema`). Prefer the generated OpenAPI schema as the integration source
of truth.

| Status | Typical meaning |
|--------|-----------------|
| `200` | List success (empty array when no datasources are configured) |
| `400` | Unsafe or non-allow-listed datasource id |
| `403` | Caller is not Admin |
| `404` | Allow-listed datasource is configured but unavailable |
| `503` | Database Explorer adaptor not configured |
| `500` | Unexpected JDBC or server error |

## Problems (session design validation)

Workbench **Problems** (§12.4) is an **Admin** catalog under
`/services/problems`. It lists **validation/design problems** for the open
Developer editor and session. The Developer SPA **Problems** tab consumes this
API (read-only). It is **not** pipeline application validation
(`GET /services/pipelines/{id}/validation`).

Optional query `fixture=invalid-session` selects the known invalid open-editor
fixture. The default session list includes that fixture in this increment.
Unsafe fixture tokens are **400**. Error bodies do **not** echo filesystem
paths or JDBC URLs.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/problems` | **Admin.** List session design problems |
| `GET` | `/services/problems?fixture=invalid-session` | **Admin.** Same list filtered to the known invalid-session fixture |

JSON uses `DesignProblem` (`id`, `severity`, `code`, `message`, `objectType`,
`objectId`, `objectName`, `location`, optional `navigateSection`). Prefer the
generated OpenAPI schema as the integration source of truth.

| Status | Typical meaning |
|--------|-----------------|
| `200` | List success (empty array when the session has no problems) |
| `400` | Unsafe or unknown fixture token |
| `403` | Caller is not Admin |
| `503` | Problems adaptor not configured |
| `500` | Unexpected server error |

## Extensions (catalog)

Server **extension** registrations (Workbench / Developer **Extension Registration**, SY-01) are
exposed under `/services/extensions`. List and detail include system (`global/percussion/...`),
handler-owned, and user (`user/`) extensions. Backing is **ALT** — `IPSExtensionService` /
`IPSExtensionManager` — there is no SOAP design twin and this API does not invent one.

Admin **write** registers, updates, and deletes **user** extensions only. New registrations are
forced under context `user/`. Packaged **system** extensions (`global/percussion/...`) and
**handler-owned** extensions (`ExtensionHandler` / `Handlers`) are read-only (**409** on mutate).
**Developer → Extensions** SPA chrome creates, saves, and deletes user extensions against this
API — see [Developer Extensions](id:admin-developer-extensions).

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/extensions/catalog` | List registered extensions |
| `GET` | `/services/extensions/catalog/item?key=` | Load one extension by FQN or short name |
| `POST` | `/services/extensions` | **Admin.** Register (install) a user extension under `user/` |
| `PUT` | `/services/extensions/catalog/item?key=` | **Admin.** Update mutable fields of a user extension |
| `DELETE` | `/services/extensions/catalog/item?key=` | **Admin.** Delete a user extension |
| `POST` | `/services/extensions/list` | Filtered list (`ExtensionFilterOptions` body) |

JSON objects use the `Extension` wire type. POST/PUT JSON is wrapped under an `Extension`
root (JAXB/Jackson UNWRAP_ROOT_VALUE). Prefer the generated OpenAPI schema as the
integration source of truth. Detail and write keys use a **query** parameter (`key`) because
FQNs contain `/`.

### Extension write contract (Admin)

Register (`POST /services/extensions`) persists immediately via `IPSExtensionService.installExtension`.
JSON body requires `extensionName` (valid Java identifier) and at least one
`supportedInterfaces` entry. `handlerName` defaults to `Java`. Optional `category` is a
single informational token (letters, digits, underscores, hyphens; trimmed; max 100
characters; blank registers uncategorized); whitespace, path separators, or other characters
are **400**. Context is forced to `user/`
(attempting `global/percussion/...` or handler context is **409**; other non-`user/` contexts
are **400**). For Java handlers, `initParameters.className` is required. Duplicate FQN is
**409**. Blank / invalid names or missing interfaces are **400**. Non-Admin is **403**. The
new extension is then `GET /services/extensions/catalog/item?key=<FQN-or-name>` **200** and
appears on `GET /services/extensions/catalog`.

Update (`PUT /services/extensions/catalog/item?key=`) updates mutable fields of a **user**
extension (init parameters, interfaces, runtime parameters, resource lists, deprecated /
restore-on-error flags, version). Identity (`handlerName` / `context` / `extensionName` /
`category`) is not renamed on PUT — round-trip GET then PUT for boolean flags. `initParameters` omitted
keeps the current map; when present, the map **replaces** extra keys (omitted keys
are deleted; **null** values also delete). `com.percussion.extension.version` is
kept if omitted (owned by the version field). Workbench parameter-dialog parity. Unknown key is **404**. A
**system** or **handler-owned** extension is **409**. Non-Admin is **403**.

Delete (`DELETE /services/extensions/catalog/item?key=`) returns **204** when a user
extension is removed; a following `GET` is **404**. Unknown key is **404**. A **system** or
**handler-owned** extension is **409** (not deleted). Non-Admin is **403**.

`jexlExtension` on the wire is **read-only** (OpenAPI `readOnly: true`): the server derives
it from `supportedInterfaces` — it is `true` exactly when that list contains
`com.percussion.extension.IPSJexlExpression` — and register/update ignore the field on write.
To make an extension a JEXL extension (or stop it being one), add or remove that interface in
`supportedInterfaces`; the returned `jexlExtension` then reflects the new list.

Operators can also use **Developer → Extensions** for the same user-extension write path.
Integrators may call REST directly (or Workbench).

Example register body:

```json
{
  "Extension": {
    "extensionName": "my_user_ext",
    "handlerName": "Java",
    "supportedInterfaces": [
      "com.percussion.extension.IPSUdfProcessor"
    ],
    "initParameters": {
      "className": "com.example.MyUserExtension",
      "com.percussion.user.description": "Created via REST"
    }
  }
}
```

| Status | Typical meaning |
|--------|-----------------|
| `200` | List / get / register / update success |
| `204` | Delete success |
| `400` | Invalid input (missing name/interfaces/className, invalid handler/context/URLs) |
| `403` | Caller is not Admin |
| `404` | User extension not found |
| `409` | Duplicate FQN, or attempt to mutate/delete a system or handler-owned extension |
| `500` | Extension manager failure |
| `503` | Extension adaptor not configured |

## JEXL extensions, location scheme generators, and mime types

Three small read-only resources expose registered server extensions and a health-check ping.
They share the `Extension` wire type documented under
[Extensions (catalog)](#extensions-catalog) above (fields include `handlerName`, `context`,
`extensionName`, `category`, `fqn`, `version`, `deprecated`, `supportedInterfaces`, and
`initParameters`; null fields are omitted). None of the three takes a request body or query
parameter, and none enforces an Admin-only gate itself — calls still go through the server's
normal authentication for the `/services` surface. Prefer the generated OpenAPI schema as the
integration source of truth.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/jexl/extensions` | List registered JEXL extensions |
| `GET` | `/services/locationschemes/generators` | List registered location scheme generators |
| `GET` | `/services/mimetypes` | Health-check ping (`pong`) |

### JEXL extensions (`/services/jexl`)

`GET /services/jexl/extensions` (`application/json`) returns every registered extension whose
supported interfaces match `com.percussion.extension.IPSJexlExpression`, as an `ExtensionList`
(JSON array of `Extension` objects; possibly empty when none are registered). This is a
read-only catalog listing — registering or editing extensions is the
[Extensions (catalog)](#extensions-catalog) write surface, not this endpoint.

| Status | Typical meaning |
|--------|-----------------|
| `200` | List success (possibly empty) |
| `500` | Extension manager failure |

### Location scheme generators (`/services/locationschemes`)

`GET /services/locationschemes/generators` (`application/json`) returns every registered
location scheme generator — extensions whose supported interfaces match
`com.percussion.extension.IPSAssemblyLocation` — as a JSON array of `Extension` objects
(possibly empty when none are registered). The endpoint only lists generators; defining or
changing a location scheme (for example on a site or content type) stays on those resources.

| Status | Typical meaning |
|--------|-----------------|
| `200` | List success (possibly empty) |
| `500` | Extension manager failure |

### Mime types (`/services/mimetypes`)

`GET /services/mimetypes` is a ping/health-check placeholder only: it returns the plain-text
body `pong` with **200** and takes no parameters. It does **not** look up, list, create, or
delete mime types — despite the `MimeType` wire type (`extension` and `type` fields) and the
`IMimeTypeAdaptor` interface (`getMimeType` / `listMimeTypes` / `createOrUpdateMimeType` /
`deleteMimeType`) existing in the `rest` module, no resource method exposes them over REST.
Do not build a mime-type catalog client against this path.

## Variant migration (Admin)

The legacy **Variant Migration** (ConvertVariant) tool — converting legacy XSL variant sets
into shared templates — is exposed under `/services/variantmigration` and backed by the
`IVariantMigrationAdaptor` apibridge implementation. **Both endpoints require the Admin role**;
the Admin SPA (**Admin → System Tools → Variant Migration**) uses the same surface.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/variantmigration/variants` | **Admin.** List migratable legacy variant sets |
| `POST` | `/services/variantmigration/convert` | **Admin.** Convert selected variant sets into shared templates |

### Request / response shape

Both endpoints produce `application/json` arrays of `VariantSummary` wire objects (fields:
`name` — computed common variant name, `resource` — assembly application URL, `stylesheet` —
XSL stylesheet path, `contentTypes` — associated content type ids, `processed` — true when
already migrated, `newTemplateName` — proposed target template name, or final name after
conversion, and `errors` — per-variant conversion errors, possibly empty).

`POST /convert` consumes a `VariantConversionRequest` body wrapped under a
`VariantConversionRequest` root (JAXB/Jackson root wrap; a flat `{ "variants": [...] }` body
fails). `variants` is required and must select at least one variant set. Each selection is a
`VariantSelection` with a required `name` (variant set name, as listed by the GET) and an
optional `newTemplateName` (blank uses the computed default target name).

Example convert body:

```json
{
  "VariantConversionRequest": {
    "variants": [
      { "name": "myVariant", "newTemplateName": "mySharedTemplate" }
    ]
  }
}
```

### Status codes and authorization

| Status | Typical meaning |
|--------|-----------------|
| `200` | List / convert success (converted rows carry final names and per-variant `errors`) |
| `400` | Convert only: missing `VariantConversionRequest` body, empty selection, or unknown variant name |
| `403` | Caller is not an administrator |
| `500` | Unexpected server failure |
| `503` | Variant migration adaptor not configured (deployment miswire) |

- Authorization is enforced in the sitemanage apibridge adaptor, not only in the resource:
  non-admin callers receive **403** on both endpoints and no variant data.
- Convert returns the converted variant summaries with final template names and any
  per-variant errors; check `processed` and `errors` per row rather than treating **200**
  alone as full success.

## Legacy definition-XML migration status (`/services/migration`)

Operator migration-readiness reporting for legacy widget/page/gadget
definition XML is exposed under `/services/migration` and backed by the
`ILegacyDefinitionXmlMigrationAdaptor` apibridge implementation
(`LegacyDefinitionXmlMigrationResource`). The surface is **read-only: it never
migrates anything.** It reports the fail-open detector state the server already
holds, so operators can check upgrade readiness without scraping server logs
or re-running the installer.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/migration/legacy-definition-xml/status?rescan=false\|true` | **Admin.** Report legacy definition-XML migration readiness. Without `rescan`, the last detector poll result is reused; `rescan=true` forces a fresh scan |

### Request / response shape

The response is a `LegacyDefinitionXmlStatus` object (fields include
`generatedAt`, `detectionRan`, `detectionSource` — `LAST_POLL`, `ON_DEMAND`, or
`UNAVAILABLE` — `stale`, `clean`, the `legacyFileCount` / `malformedFileCount`
totals, per-kind `widgetCount` / `pageCount` / `gadgetCount` / `otherXmlCount`,
`guidanceDocIds` naming the product-docs pages carrying the operator upgrade
procedure, a human-readable `summary`, a bounded `findings` list, and
`findingsTruncated` when that list was cut). `clean` is true when no legacy or
malformed definition XML was found. When a forced rescan fails, the status
falls back to the last-known report with `stale=true` (fail-open; retry with
`rescan=true`) rather than failing the request.

### Status codes and authorization

| Status | Typical meaning |
|--------|-----------------|
| `200` | Status report returned (check `clean`, `stale`, and the counts in the body) |
| `400` | Invalid request argument |
| `403` | Caller is not an administrator (Admin role required) |
| `500` | Unexpected server failure while evaluating the status |
| `503` | Migration status adaptor not configured (deployment miswire) |

## Searches catalog and execute

CX design **searches** (and optionally **views** on GET/execute) are exposed under
`/services/searches`. Admin **write** (UI-06) persists through `IPSUiDesignWs`
(`createSearches` / `loadSearches` / `saveSearches` / `deleteSearches`) — the same design
web service SOAP uses. There is no new SOAP surface. **Developer → Searches** chrome
creates and deletes searches (and saves label / description / type / display format /
parent category / max results / case sensitivity / user-customizable / external search /
custom `url`) and field criteria on user/standard searches — see
[Developer Searches](id:admin-developer-searches).

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/searches` | List search definitions (Developer catalog; views omitted) |
| `GET` | `/services/searches?includeViews=true` | List searches **and** views (Explorer saved-search picker) |
| `GET` | `/services/searches/{idOrName}` | Load one search or view by name, label, GUID, or numeric id |
| `POST` | `/services/searches` | **Admin.** Create a search (`createSearches` then `saveSearches`) |
| `PUT` | `/services/searches/{idOrName}` | **Admin.** Update label, description, type, display format, `parentCategory` (1–4; omitted/0 keeps stored), `maximumResultSize` (-1 unlimited or positive; omitted/0 keeps stored; below -1 is 400), `caseSensitive`, `userCustomizable`, `useExternalSearch`, custom `url`, and/or field criteria |
| `POST` | `/services/searches/{idOrName}/rename` | **Admin.** Rename a custom search (`SearchRename` body; packaged/system is **403**) |
| `POST` | `/services/searches/{idOrName}/copy` | **Admin.** Copy a search to the new `name` in the `SearchCopy` body (type, label, description, display format, custom URL, FTS/folder-scope options, field criteria; packaged sources allowed; source not locked or modified) |
| `DELETE` | `/services/searches/{idOrName}` | **Admin.** Delete a search (`deleteSearches`, `ignoreDependencies=false`) |
| `POST` | `/services/searches/{idOrName}/execute` | Execute a standard/user search or view (not a custom URL) |

`includeViews=true` is required for the Explorer Search panel so the default **All** view
(`View_All`) is in the picker. Developer **Searches** remains searches-only; views stay on
`/services/views`.

If the search catalog fails independently of views (or the reverse), `includeViews=true`
still returns whichever side loaded so the picker is not a silent empty list or 500 for
the default All view.

Execute looks up the same combined catalog (searches first, then views). Keys accepted:
internal name (`View_All`), display label (`All`), GUID string, or numeric id. Custom URL
searches and custom views return **400**. Execute is **not** invoked when creating,
updating, or deleting a search.

### Search write contract (Admin)

Create (`POST /services/searches`) persists immediately (Workbench Finish, not an unsaved
stub). JSON body requires `name` (unique across searches **and** views, case-insensitive;
**no whitespace** or wildcards). Optional `label`, `description`, `type`,
`displayFormatId`, `parentCategory` (1 My Content default, 2 Community Content, 3 All
Content, 4 Other Content; non-zero outside 1–4 is **400**), `maximumResultSize` (-1
unlimited or positive; below -1 is **400**), `caseSensitive`, `userCustomizable`,
`useExternalSearch`, `url`, `customSearch`, and `fields` are applied before save. When
`fields` is present the criteria rows are stored with the new search and returned in the
create echo and subsequent GET (same row shape and replacement semantics as PUT). Default
`type` is `StandardSearch`. Accepted types: `StandardSearch` (`standard`), `CustomSearch`
(`custom`), `Search` (user search). When `type` is `CustomSearch`, send a non-blank
`url` (`http`/`https` or a site-relative path starting with `/`, typically
`/Rhythmyx/…`) and `customSearch: true`. Omit `url` / `customSearch` on
non-custom writes. GET round-trips `url` and `customSearch`.
`View` is **400** — views stay on `/services/views`. Duplicate name is **409**. Blank /
whitespace / wildcard names are **400**. Missing request session/user is **403**.
Non-Admin is **403**. The new search is then `GET /services/searches/{name}` **200**
and is included in `GET /services/searches` (the create is durable; a second POST
with the same name is **409**).

Update (`PUT /services/searches/{idOrName}`) loads with a design lock (`overrideLock=false`)
and releases it on save. Name is not renamed on PUT. Omitted label / description / type /
display format / `parentCategory` (or 0) / `maximumResultSize` (or 0) / booleans / `url`
leave stored values unchanged; a non-zero `parentCategory` outside 1–4 or a
`maximumResultSize` below -1 is **400** (before any design read/write).
`useExternalSearch` omitted keeps the stored engine type; `true` selects `external` and
`false` selects `internal` when `searchEngineType` is omitted. When `fields` is present it replaces
field criteria in order (`fieldName`, `operator`, `fieldValue`, `position`). Omitted
`fields` leaves stored criteria unchanged; an empty array clears them. Unknown / invalid
field name is **400**. Packaged/system searches (`Default_Search`, `RC_Search`) reject
field or option mutation with **409** (the lock is not stolen). Unknown id/name is
**404**. A view key is **400**. Locked-by-another-user is **409**. Non-Admin is **403**.

Copy (`POST /services/searches/{idOrName}/copy`, body `{ "SearchCopy": { "name": "newName" } }`) clones type, label, description, display format, custom URL, FTS/folder-scope options, execution properties (including external-engine properties), native field criteria (multi-value IN/BETWEEN and external operators preserved), case sensitivity, maximum result size, parent category, and the user-customizable flag into a new unique search (community visibility and community new-search defaults are not inherited); packaged/system sources (`Default_Search`, `RC_Search`) are allowed and the source is neither locked nor modified. Invalid name is **400**, a view source is **400**, duplicate name is **409**, missing source is **404**, and non-Admin is **403**. Rename (`POST /services/searches/{idOrName}/rename`, body `{ "SearchRename": { "name": "newName" } }`) changes only the internal name; packaged/system sources or targets are **403**, duplicate name or lock conflict is **409**, invalid name is **400**, missing source is **404**, non-Admin is **403**.

Delete (`DELETE /services/searches/{idOrName}`) returns **204** when removed; a following
`GET` is **404**. Unknown id/name is **404**. Dependents or a lock held by another user are
**409**. Non-Admin is **403**.

Create/update load or create the search with a **held design lock** and release it on
save. There is no separate lock/unlock REST pair on this catalog.

JSON objects use the `SearchDef` wire type. Detail `designGaps` is a structured
`{ code, message }` array; code `SR_VIEWS_SEPARATE_CATALOG` reports that views are a separate
catalog (list rows omit the catalog-level array). POST/PUT JSON is wrapped under a `SearchDef`
root (JAXB/Jackson UNWRAP_ROOT_VALUE). Prefer the generated OpenAPI schema as the
integration source of truth.

Example create body:

```json
{
  "SearchDef": {
    "name": "MySearch",
    "label": "My Search",
    "description": "Created via REST",
    "type": "StandardSearch",
    "displayFormatId": "1",
    "parentCategory": 1,
    "maximumResultSize": 100,
    "caseSensitive": false,
    "userCustomizable": false,
    "fields": [
      {
        "fieldName": "sys_title",
        "displayName": "Title",
        "operator": "like",
        "fieldValue": "release",
        "fieldType": "Text",
        "position": 0
      }
    ]
  }
}
```

Example custom URL create:

```json
{
  "SearchDef": {
    "name": "MyCustom",
    "label": "My Custom",
    "type": "CustomSearch",
    "customSearch": true,
    "url": "/Rhythmyx/sys_cxSupport/custom.xml"
  }
}
```

| Status | Typical meaning |
|--------|-----------------|
| `200` | List / get / create / update success |
| `204` | Delete success |
| `400` | Invalid input (missing name, whitespace/wildcard name, invalid or View type, unknown field, missing custom `url`) |
| `403` | Caller is not Admin, or the request has no session/user for the design session |
| `404` | Search not found |
| `409` | Duplicate name, packaged/system field mutation, design lock held by another user, or dependents |
| `500` | Design service or server failure |

## Community new-search defaults (UI-09)

Admin REST for **which Content Explorer searches are the “new search” defaults for a
community**. This is the Workbench community-search assignment (`cxNewSearch` on the
search definition), persisted through `IPSUiDesignWs` load/save searches — the same
design path SOAP uses. It does **not** create or delete searches (see
[Search write contract](#search-write-contract-admin) and sibling search persist).

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/communities/{idOrName}/new-search-defaults` | **Admin.** Current default-search set for the community |
| `PUT` | `/services/communities/{idOrName}/new-search-defaults` | **Admin.** Replace the set (empty `searches` clears explicit defaults) |

`{idOrName}` is numeric community id, GUID string, or exact name (same lookup as
`GET /services/communities/{idOrName}`). GET of a community with **no** explicit
defaults is **200** with `searches: []`, not 404.

PUT body is `CommunityNewSearchDefaults`. Each `searches[]` entry may identify a
search by `name`, numeric `id`, or `guid.stringValue` (same keys as
`/services/searches/{idOrName}`). A second identical PUT is idempotent **200**.
Unknown or duplicate search is **400**. Unknown community is **404**. Non-Admin is
**403**. Design lock held by another user is **409**.

JSON uses the `CommunityNewSearchDefaults` wire type (JAXB/Jackson
UNWRAP_ROOT_VALUE). Prefer the generated OpenAPI schema as the integration source
of truth.

Example GET / PUT body:

```json
{
  "CommunityNewSearchDefaults": {
    "communityId": 10,
    "communityName": "Default",
    "searches": [
      { "name": "SimpleSearch", "id": 42 }
    ]
  }
}
```

| Status | Typical meaning |
|--------|-----------------|
| `200` | GET / PUT success (empty `searches` is a valid empty set) |
| `400` | Invalid body, unknown search, or duplicate search in the PUT set |
| `403` | Caller is not Admin, or the request has no session/user for PUT |
| `404` | Community not found |
| `409` | Design lock held by another user |
| `500` | Design service or server failure |

Developer **Communities** detail includes **New-search defaults** chrome that
calls the same GET/PUT. Integrators may still call the REST surface above
without the SPA.

### Search execute body

Execute POST body is the JAXB envelope `{ "SearchExecuteRequest": { … } }` (flat
`startIndex` / `folderPath` is also accepted). Optional fields: `folderPath`,
`startIndex` (≥ 1), `maxResults` (≥ 1), `sortColumn`, `sortOrder` (`asc` /
`desc`). When `maxResults` is omitted, execute uses the design max: a positive
cap, `-1` (unlimited) runs uncapped, and an unset `0` max uses the 25-row
product default. `folderPath` may be repository form (`//Sites/...`) or Explorer form
(`/Sites/...`). Explorer **root** (`/` or `//`) is ignored so **All** /
`View_All` runs unscoped instead of failing `getIdByPath`. A successful execute
returns a paged `SearchExecuteResult` (`children[]`, `totalCount`,
`startIndex`) — an empty `children` array is a valid page, not an error.

## Content Explorer folders (Rhythmyx path façade)

Public REST for **Rhythmyx** folder operations used by Content Explorer integrators and (later)
Explorer mutation clients. Base path: **`/Rhythmyx/rest/content-explorer/folders`**.

This surface is a thin façade over classic **`IPSContentWs`** folder methods (same domain path as
SOAP content folder ops). It is **not** the CM1 site/asset `/rest/folders` resource and **not**
pathmanagement browse/pagination (`/services/pathmanagement/path/*`).

### Path forms

Accept either repository form or a documented single-slash form; the server normalizes:

| Client form | Normalized for WS |
|-------------|-------------------|
| `//Folders/...`, `//Sites/...` | kept |
| `/Folders/...`, `/Sites/...` | promoted to `//…` |
| `Folders/...`, `Sites/...` | promoted to `//…` |
| `/` | root listing (`Folders` + `Sites`) |

### Endpoints (v1)

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/content-explorer/folders/by-path/{path}` | Load folder by RX path |
| `GET` | `/content-explorer/folders/by-id/{id}` | Load folder by guid / content id |
| `GET` | `…/by-id/{id}/children` | Direct children (items + folders) |
| `GET` | `…/by-path/{path}/children` | Direct children by path |
| `GET` | `…/by-id/{id}/child-folders` | Folder children only |
| `GET` | `…/by-path/{path}/child-folders` | Folder children only by path |
| `POST` | `/content-explorer/folders` | Add folder. JSON root must be `AddFolderRequest` with `name` + `parentPath` (optional `sourcePath`). Explorer sends that wrap when folder mutations are enabled. |
| `POST` | `/content-explorer/folders/tree` | Add missing path segments (`path`) |
| `PUT` | `/content-explorer/folders/by-id/{id}` | Save name / description / community / locale / properties |
| `POST` | `/content-explorer/folders/move-children` | Multi-child move |
| `POST` | `/content-explorer/folders/add-children` | Multi-child attach |
| `POST` | `/content-explorer/folders/remove-children` | Multi-child detach (`purgeItems` optional) |
| `DELETE` | `/content-explorer/folders/by-id/{id}?purge=false` | Recursive delete; optional purge |

Prefer the generated **OpenAPI** schema for wire field names. Auth and folder ACLs of the underlying
content web service still apply.

### Dual-run mutation flag (Explorer clients — diagnostic)

Content Explorer can optionally route **folder mutations** (create / rename / move / delete)
under **Folders** and **Sites** to this façade while **browse / list / pagination** stay on
pathmanagement. This is a **QA / diagnostic dual-run leftover**, not a production operator
switch. **Do not enable `perc.explorer.rxFolderMutations` in production.** Operators use
the product Explorer URL with the flag **off**.

| Item | Value |
|------|--------|
| Operator property name | `perc.explorer.rxFolderMutations` |
| Default | **off** (pathmanagement only — zero behavior change) |
| Client enable (QA / dual-run only) | URL `?rxFolderMutations=1`, or `sessionStorage` / `localStorage` key `perc.explorer.rxFolderMutations=true`, or `window.__PERC_RX_FOLDER_MUTATIONS__ = true` |
| When on | Mutations under `/Folders` and `/Sites` (and `//Folders` / `//Sites`) use this REST surface. Do **not** treat `/Folders/$System$/Assets` or `//Folders/$System$/Assets` as RX Folders — those are the Assets library. |
| Still on pathmanagement | List/paginate, ACL folder-properties save, non-RX roots (`/Assets`, `/Folders/$System$/Assets`, `//Folders/$System$/Assets`, `/Design`, `/Recycling`, `/Folders/$System$/Recycling`, …) |
| Copy folder | `POST /rest/folders/copy/folder` with JSON root `CopyFolderItemRequest` (`itemPath`, `targetFolderPath`). Explorer Copy / Subfolder Copy must not POST a bare `sourcePath` object to pathmanagement `moveItem` (HTTP 400 unexpected element `sourcePath`). HTTP 200 returns a `Status` whose message is the created folder name — server-uniquified when the destination already held that name (#6255). |
| Copy item | `POST /rest/folders/copy/item` with the same JSON root `CopyFolderItemRequest`. Explorer Copy of a selected page, file, or asset must use this endpoint — `copy/folder` 500s for non-folders. Server NewCopy check-in assigns the workflow initial state when the new row has no `CONTENTSTATEID`. Missing source **or destination** folder is HTTP **404** (not 500, and not HTTP 200 with a 404 JSON body). |
| Rename item | `POST /rest/folders/rename/item` with JSON root `RenameFolderItemRequest` (`itemPath`, `newName`). Explorer Rename of a selected page, file, or asset uses this endpoint. The server updates `sys_title` (and `filename` for pages and file assets) then checks the item in once — a nested check-in during save would roll the transaction back and return **500**. Folder rename stays on pathmanagement `POST …/path/renameFolder`. Missing item is **404**; non-admin is **403**; folder selected, name in use, or locked is **409**. Finder paths such as `/Assets/…` are accepted. |
| Item properties | `GET /rest/folders/item-properties/{itemPath}` and `POST /rest/folders/item-properties` with JSON root `ItemPropertiesRequest` (`itemPath`, `name`, optional `displayTitle`). Explorer **Item properties** uses these to load and save listing name (`sys_title`) and display title (`displaytitle`). Omit `displayTitle` to leave the stored title unchanged. An empty `displayTitle` clears it and keeps `name`. Blank `name` is **400**; missing item is **404**; non-admin is **403**; folder selected, name in use, or locked is **409**. |

See also [Content Explorer](id:admin-content-explorer) dual-run notes.

### Migration notes

- Content Explorer **browse / pagination** remains on pathmanagement until a deliberate client
  switch; mutation dual-run is **default off** (`perc.explorer.rxFolderMutations`). Operators
  stay on that default. Do **not** turn the diagnostic flag on in production.
- Do not confuse with foldermanagement workflow assignment (`/services/folders`) or CM1
  `FoldersResource` section APIs.

## Assembly preview location (Explorer)

Explorer **Preview** by **template** (legacy “variant”) uses a public REST location, not
Data Flow `sys_cxSupport/previewslotvariant.html`.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/assembly/preview-location?contentId=&templateId=&revision=` | Build a context-root-relative assembler preview URL |

Response JSON (`PreviewLocation`):

| Field | Meaning |
|-------|---------|
| `previewUrl` | Path + query for `/assembler/render` with `sys_contentid`, `sys_template`, `sys_revision`, `sys_context=0`, `sys_itemfilter=preview` |
| `contentId` | Item id |
| `templateId` | Assembly template id |
| `revision` | Revision used (current revision when the query omits `revision`) |

`400` if `contentId` or `templateId` is missing or not positive. `404` if the item has no
summary/revision. Template **menus** remain `GET /services/actions/find/templates/{id}`. Explorer **Active Assembly** uses the same location with `isAA=true` template menus and opens the chrome-less SPA entry `spa.jsp?entry=assembly&contentId=&templateId=` (client path `/cm/app/assembly`). The AA overlay maps known scalar text, long text, and HTML fields on the assembled page and saves with `PUT /services/itemmanagement/item/fields/{id}` (same contract as the React Content Editor). HTML is stored as the field markup. A read-only HTML field is not written. HTTP 400, 403, and 409 leave the previous HTML in place. It does not call leftover Active Assembly or Content Editor HTML.

### Active Assembly slot relationships

Slot add / create / arrange use relationship REST, not Data Flow
`variantlistwithslots.html` / `itemassembly.html`.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/assembly/slot-relationships/canvas?ownerId=&templateId=` | Slots on the owner template plus current AA relationships |
| `POST` | `/services/assembly/slot-relationships` | Add an existing item to a slot (`ownerId`, `dependentId`, `slotId`, `templateId`) |
| `DELETE` | `/services/assembly/slot-relationships/{relationshipId}` | Remove the relationship (Arrange Remove) |
| `POST` | `/services/assembly/slot-relationships/{relationshipId}/move` | Move up / down / to an index (`direction`: `UP`, `DOWN`, `INDEX`) |
| `POST` | `/services/assembly/slot-relationships/{relationshipId}/template-slot` | Change snippet template and/or slot |
| `GET` | `/services/assembly/slot-relationships/allowed-types?slotId=` | Content types allowed in the slot (Create) |
| `GET` | `/services/assembly/slot-relationships/allowed-templates?slotId=&contentTypeId=` | Snippet templates allowed in the slot (Add / Create / Change) |

Each `SlotRelationship` in a canvas (and in Add / Change responses) also carries the optional
`dependentTitle` (the dependent item's title) and `templateLabel` (the snippet template's label)
when the server can resolve them (#8342). Both fields are backward-compatible additions: when a
label cannot be resolved it is absent/null and clients fall back to the numeric
`dependentId` / `templateId`. Moving a snippet to another slot is still
`POST /services/assembly/slot-relationships/{relationshipId}/template-slot` with the target
`slotId` (and the snippet's `templateId`), which is what the Active Assembly slot-chip
drag-and-drop posts.

See [Content Explorer](id:admin-content-explorer) server actions.

## Content editor fields (Explorer)

Explorer **Edit** uses itemmanagement field maps (same `PSContentItem` store as dates / copy), not Data Flow Content Editor HTML.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/itemmanagement/item/fields/{id}` | Scalar fields for the React editor (`sys_*` except `sys_title` and `sys_communityid` omitted; binary omitted), plus repeatable complex-child tables (`childTables`, one entry per `PSItemChild` set in display order with server row ids) |
| `PUT` | `/services/itemmanagement/item/fields/{id}` | Save scalar field updates, including HTML (bundled TipTap editor), keyword values, community id, and `sys_Table` grids (blank, or JSON `{"columns":[…],"rows":[[…]]}`). Item must be checked out to the current user. A `childTables` array adds, edits, reorders, and deletes complex-child rows (positive `rowId` updates in place, other rows insert, stored rows absent from the payload delete); sequenced sets keep the payload order. Unknown child sets and columns are skipped, and a NUL cell is HTTP **400** that names the table, row, and field. |
| `GET` | `/services/itemmanagement/item/binary/{id}/{field}` | Filename / presence metadata for a binary field (file or image). Does not stream bytes. |
| `GET` | `/services/itemmanagement/item/binary/{id}/{field}/content` | Stored file or image bytes (`Content-Disposition` uses the stored file name when one is present). Checkout is not required, so view mode can download. A field with no binary is HTTP **404** that names the field — not an empty file. No read assignment is HTTP **403** that names the field. |
| `PUT` | `/services/itemmanagement/item/binary/{id}/{field}` | Multipart upload (`file`) that replaces the binary field, including a stored non-image file. The React editor calls this only after the operator chooses a file and saves. After a successful replace the field reloads and shows the new file name. **Close** then **Cancel** on the unsaved-changes prompt, and an empty selection, do not call PUT, so the stored file stays. Item must be checked out to the current user. HTTP **400**, **403**, **409**, and **413** are not a successful replace. |
| `DELETE` | `/services/itemmanagement/item/binary/{id}/{field}` | Clears the stored file or image. The React editor calls this only when the operator clears the field and then saves. Leaving the editor without save does not call DELETE, so the stored binary stays. Item must be checked out to the current user. An invalid field name is HTTP **400**. Checkout held by someone else is HTTP **403** that names the field. Neither status is a successful clear. |
| `POST` | `/services/itemmanagement/item/create` | Create an item in a folder. JSON body is `{ "ItemCreateRequest": { contentType, folderPath, optional name, optional templateId } }` (JAXB root). Pages (`percPage`) require `templateId` and save through page management. Home → Create **Asset** and Explorer **New Item** both use this POST, then open `spa.jsp?entry=editor`. |

The React Content Editor host **Preview template** list does not write the item. **Current template** keeps Page Management render (`GET /services/pagemanagement/render/page/{id}`). Another allowed template loads `GET /services/assembly/preview-location?contentId=&templateId=` and shows that assembler URL. It does not call `PUT …/page/changeTemplate`.

**Complex child tables.** When the content type declares complex-child field sets (`childFieldSets` on `GET /services/contenttypes/{type}`, columns from the fields whose `fieldSet` names the set), the editor renders one repeatable grid per set below the scalar fields. Each row keeps its server row id; **Add row**, per-row **Move row up** / **Move row down**, and **Remove row** edit the grid locally, and **Save** persists rows through the same `PUT …/item/fields/{id}` (row order is the stored order on sequenced sets). Cell inputs follow the child fields' control metadata (number, date, yes-no, long text, otherwise text). View mode renders the grids read-only with no row operations. Child-table drafts persist in the editor autosave entry (`childTables` alongside the scalar `draft`) and restore rehydrates both; the review drawer lists child row edits/additions/deletions (table, row, changed cell) with client-side revert; required child columns join the save-time required gate (inert empty new rows are dropped from the payload and exempt); and edited child cells post the advisory per-field validate request with the column's `name`/`dataType`/bounds, keeping per-row errors under their cell key.

The React Content Editor host **Check Out** / **Check In** actions use public REST `POST /rest/editor/items/{id}/checkout` and `POST /rest/editor/items/{id}/checkin` (JSON `EditorItemLockInfo`: `checkOutUser`, `currentUser`, `itemName`, `assignmentType`). HTTP **403** (not allowed) and **409** (checked out to another user, or check-in when you do not hold the lock) are errors — neither status is treated as success. When the open item is checked out to **another** user, **Edit** mode shows that user and offers **Force Check-in** after confirm (`GET /services/itemmanagement/workflow/forceCheckIn/{id}`, Admin assignment). Cancel does not call the server. Success clears the other user's checkout so the author can **Check Out** and save as usual. The author's own **Check In** opens an optional revision-comment prompt first. **Cancel** does not check in. A blank comment still checks in (no `comment` query). A non-blank comment is sent as `POST /rest/editor/items/{id}/checkin?comment=…` and stored on the revision. **View** mode shows the checkout owner and does not offer force check-in. HTTP **403** (not Admin), **404** (unknown id), and **409** (not checked out) are errors on the host — they are not success. Legacy `GET /services/itemmanagement/workflow/checkOut/{id}` and `…/checkIn/{id}` remain for other CM1 panels; a successful check-out there still returns `ItemUserInfo`. When `checkOutUser` is not the session user, the React editor stays view-only. An empty `currentUser` on lock info does **not** grant edit when another holder is named on `checkOutUser`. Restore prior revision uses `GET /services/itemmanagement/item/revisions/{id}` (list) and `GET /services/itemmanagement/item/restoreRevision/{revisionGuid}` (apply); HTTP **403** (no assignment) and **404** (item or revision not found) are errors — neither status is treated as success. The editor host reloads fields via `GET /services/itemmanagement/item/fields/{id}` after a successful restore. Content-type labels, control names, and **required** flags come from `GET /services/contenttypes/{type}`. The React editor maps `sys_default_richtext_editor` (and the legacy `sys_tinymce` alias kept for stored content types, #6834) to the bundled TipTap HTML surface, `sys_File` / image controls to file upload, keyword and community names to pickers. TipTap authoring covers the emphasis paths — **Bold**, **Italic**, bullet and numbered **lists**, and the **link dialog** — and every edit saves through the same `PUT …/item/fields/{id}` fields endpoint, so formatted HTML round-trips with zero content drift. The link dialog moves focus to the address field on open (selecting an existing address for replacement) and names its empty-state contract inline: **leaving the address empty removes the link**. Unsafe addresses (`javascript:` and friends) are refused with an inline error and never reach the document. Read-only HTML rows (View mode, checkout held by another user, schema-readonly fields) render the stored value as static markup through the same TipTap schema pipeline as the editing view, so the readout matches what Edit mode shows and edits; no interactive editor instance mounts there and the row keeps the same `editor-field-<name>` marker with `contenteditable="false"` and `readonly`. Empty required fields are blocked client-side (inline errors; no PUT; check-in is not sent). A **400** on `PUT …/item/fields/{id}` that names a field (`errorData`, `field` / `fieldName`, or a quoted field in the message) is shown on that row. The Active Assembly overlay reuses the same `GET`/`PUT` fields endpoints for known scalar text on the assembled preview. Neither host requests leftover Content Editor HTML.

Content Explorer shows the checkout owner of the selected page or asset with read-only `GET /rest/editor/items/{id}/checkout-owner` (same `EditorItemLockInfo` JSON). An empty `checkOutUser` means the item is not checked out. A lock held by another user is HTTP **200**, not **409**. HTTP **403** means the lookup was not allowed. The call does not check the item out. Folders are not queried.

## Assembly cache and navigation

Explorer **Flush Cache** (catalog display name **Refresh Item**) and **Nav Reset** use public
REST POSTs, not Data Flow `sys_uiSupport/flushcache.html` or `rxs_navSupport/navreset.html`.

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/services/assembly/flush-cache` | Flush **all** assembler pages (empty keys, same as `PSExitFlushAssemblerCache` with omitted keys). Not scoped to the selected item. |
| `POST` | `/services/assembly/nav-reset` | Same goal as classic `PSNavReset`. On 8.2 FastForward this is typically a **no-op** once navigation is loaded (`m_allVariants == null`). |

Response JSON (`AssemblyOperationResult`):

| Field | Meaning |
|-------|---------|
| `ok` | `true` when the call completed |
| `message` | Operator-facing status (`Assembler cache flushed` / `Managed navigation reset`) |

`503` if the adaptor is not configured. `500` on unexpected error. Authenticated `/services/assembly`
surface — menu ACL is not re-checked on the POST.

## Item copies and revisions

Explorer **Revisions**, **Audit Trail**, **New Copy**, and **Promotable Version** use
itemmanagement REST (sitemanage `PSItemService`), not Content Editor HTML.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/itemmanagement/item/revisions/{id}` | Revisions plus workflow comments (`RevisionsSummary`). `currentRevision` is the revision the item is on now (edit revision when checked out, otherwise the current revision). |
| `GET` | `/services/itemmanagement/item/restoreRevision/{id}` | Restore a prior revision (guid must include that revision) |
| `POST` | `/services/itemmanagement/item/newCopy/{id}` | New copy in the item's current folder |
| `POST` | `/services/itemmanagement/item/promotableVersion/{id}` | Promotable version in the item's current folder |

Copy / promotable response JSON (`ItemCopyResult`): `{ itemId, folderPath, promotable }`. Those
POSTs fail if the item has no folder path (`Item has no folder path and cannot be copied.`).
The React Content Editor host **New copy** / **Promotable version** actions call the same
POSTs and then open `spa.jsp?entry=editor` for the returned `itemId`. HTTP **403** and
**404** are failures (the open item does not change).

Restore-prior-revision response is the same `PSNoContent` used by checkout / check-in
(`{ operation }`). The React Content Editor host **Show revisions / Restore prior
revision** action calls `GET …/revisions/{id}` first, lets the author pick a revision,
**confirms**, then calls `GET …/restoreRevision/{revisionGuid}`. On success the host
**reloads fields** from `GET …/item/fields/{id}` so the editor reflects the restored
revision. HTTP **403** ("not allowed to restore", including `NONE` / `READER`
assignment) and **404** (item or revision not found) are surfaced as errors in the
host — neither status is treated as success, and the open item does not change. The
action is hidden in **View** and **Promote** modes.

Content Explorer's **Revisions** panel uses the same two GETs. **Restore** confirms first.
**Cancel** does not call restore. On success the panel reloads revisions and marks
`currentRevision` **Current** — an older revision can be current even when a higher
revision number is still listed. HTTP **403** and **409** leave that marker on the
revision it showed before the attempt. A folder or an empty selection does not restore.
That panel is not the editor host **Restore prior revision** action.

The React Content Editor host **Recycle** action (edit mode only) reuses
`DELETE /rest/folders/item/{path}` after
`GET /services/pathmanagement/path/item/id/{id}`. It does not recycle folders
and does not empty or purge the bin. On success the host drops the open content
id and leaves edit mode in the same step as the recycled confirmation (content
id, edit form, and Recycle are absent together). HTTP **403**, **404**, and **409** are errors on the
host; cancel does not call DELETE. **View** mode has no Recycle control.

## Item publish now (Explorer)

Explorer **Publish Now** uses the existing sitemanage demand-publish GETs (same as classic Finder).
It does not open `/publisher/demandpublishing`. A page or asset is published by id.
A folder is not a new publish resource: Explorer lists direct children with
`GET /services/pathmanagement/path/folder/{path}` and then calls the page or asset
publish GET for each child. Nested folders are skipped. A 200 body whose `status` is
`FORBIDDEN`, `BADCONFIG`, `NOSTAGING_SERVERS`, or `INVALID` (plain or wrapped as
`SitePublishResponse`) is a preflight failure, not a started job. Explorer surfaces that
warning in the Server actions error region and does not refresh as if the job started
when no child publish succeeded.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/services/sitemanage/publish/page/{id}` | Publish Now for a page |
| `GET` | `/services/sitemanage/publish/resource/{id}` | Publish Now for an asset |

See [Content Explorer](id:admin-content-explorer) server actions.

## Content Explorer translations

Explorer **Translations** (View → Translations, or Translate on Server actions) lists locale
variants and creates new ones through the public REST façade:

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/rest/content-explorer/translations/{itemId}` | Current locale plus translation-category dependents |
| `POST` | `/rest/content-explorer/translations` | Create locale variants (`itemIds` numeric content ids, optional `locales`) |

`{itemId}` on GET may be a hyphenated Percussion GUID (`16777215-101-551`) **or** a bare numeric
content id (`551`). Explorer list rows expose the full GUID on the detail-row identity
(`data-testid` / `data-item-id`); clients must send that full GUID on GET. Stripping to the last
segment (`GET …/translations/551`) can return **404 Item not found** while the GUID form returns
**200**. Create-variant POST still uses numeric `itemIds`.

See [Content Explorer](id:admin-content-explorer) → Translations.

## Asset reports and bulk updates

The asset report endpoints return CSV reports and accept the edited CSV back as the
first `multipart/form-data` file part to apply bulk metadata updates. The image
reports include **ALT TEXT**, **TITLE**, and **LINK TITLE** columns; the file
reports include **ALT TEXT** and **TITLE**.

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/rest/assets/reports/non-ada-compliant-images` | Bulk update image assets from the non-ADA image report |
| `POST` | `/rest/assets/reports/non-ada-compliant-files` | Bulk update file assets from the non-ADA file report |
| `POST` | `/rest/assets/reports/all-images` | Bulk update image assets from the All Images report |
| `POST` | `/rest/assets/reports/all-files` | Bulk update file assets from the All Files report |

CSV columns are matched by header label. Rows are identified by `GUID` (or numeric
`CONTENTID`). `BULK ACTION` is optional: blank or `UPDATE` applies the row;
`SKIP`, `IGNORE`, and `NOOP` leave the row untouched; any other value is rejected.
Blank editable cells clear that field, unchanged rows are not checked out or saved,
and rows whose asset type does not match the endpoint (image vs file) return
**400**. Uploads are capped at **16 MiB**; larger CSV files return **413** without
buffering the whole upload. When a row fails after the endpoint forced a checkout
for that asset, the forced checkout is released best-effort so the asset is not
left locked to the bulk-update caller (a checkout that already existed before the
row ran is left in place). Malformed CSV returns a structured **400**, a missing
asset **404**, a non-admin caller **403**, and backend failures **500**. The
response is a `Status` message reporting the updated and skipped row counts.

### Asset import preview (unsupported)

`GET /rest/assets/import` (query params `osPath`, `assetPath`, `replace`, `onlyIfDifferent`,
`autoApprove`) is **not supported**: the CMS REST contract has no server-side OS-folder asset
import. Administrators receive a structured **501 Not Implemented** error (`RestError`) instead of
an empty CSV; non-admin callers receive **403**. Upload binaries through `POST /rest/assets/binary`
instead.

## Endpoint reference: admin, publishing, explorer/design, and i18n corrections

This section indexes the remaining class-level `@Path` resources in the `rest` module.
Paths below are rooted at the class-level `@Path` value (for example `/auth/mfa`), exactly
as declared in Java; the full mounted URL adds the CXF servlet prefix configured for the
deployment (see [OpenAPI / exploration](#openapi--exploration) above — prefer the generated
OpenAPI contract as the integration source of truth). Operator walkthroughs for most of
these surfaces live in the linked admin guides.

### Auth, MFA, and admin tools

| Resource (`@Path`) | Methods and sub-paths | Purpose and gate | Guide |
|---|---|---|---|
| `/auth/admin` | `GET /auth/admin/readiness`; `POST /auth/admin/mail/test`; `POST /auth/admin/recovery` | Admin readiness report (auth tables, account email/MFA coverage), synchronous SMTP test mail (`PSAuthMailService`), and break-glass admin recovery. **Admin role required** on all three; recovery also requires a recent Admin step-up MFA and a verification note. Errors: `400` invalid request, `403` non-Admin, `409` recovery blocked (missing verified email or mail config), `428` step-up/recovery precondition, `503` adaptor not configured. | [Authentication & MFA](id:admin-authentication-mfa) |
| `/auth/mfa` | `GET /auth/mfa/status`; `POST /auth/mfa/step-up`; `POST /auth/mfa/totp/start`; `POST /auth/mfa/totp/confirm`; `DELETE /auth/mfa/totp`; `POST /auth/mfa/recovery-codes/regenerate`; `GET /auth/mfa/passkeys`; `POST /auth/mfa/passkeys/register/start`; `POST /auth/mfa/passkeys/register/finish`; `PUT /auth/mfa/passkeys/{passkeyId}`; `DELETE /auth/mfa/passkeys/{passkeyId}`; `POST /auth/mfa/step-up/passkey/start`; `POST /auth/mfa/step-up/passkey/verify` | Self-service authenticated TOTP, recovery-code, passkey, and step-up MFA management. Errors: `400` invalid/expired code or missing body, `401` not authenticated, `409` last MFA factor cannot be removed or no active factor to regenerate from. | [Authentication & MFA](id:admin-authentication-mfa) |
| `/auth/profile` | `GET /auth/profile/email`; `POST /auth/profile/email/change`; `POST /auth/profile/email/resend` | Self-service authenticated email verification and staged email change. Errors: `400` invalid email, already-verified/missing email, or read-only directory account, `403` forbidden, `428` precondition, `429` throttled, `503` adaptor not configured. | [Authentication & MFA](id:admin-authentication-mfa) |
| `/admin/console` | `POST /admin/console/execute` | Executes a Rhythmyx server console command for **Admin-role** callers and returns the structured `PSXConsoleCommandResults` payload (React Server Console panel). JSON body carries the command text. Errors: `400` blank/unparseable command, `403` non-Admin, `503` adaptor not configured. | [Server operations](id:admin-server-ops) |
| `/auditlog` | `GET /auditlog/entries`; `GET /auditlog/entries/{auditId}`; `GET /auditlog/export?format=csv` or `format=json` | Query and export of the durable system audit log (`PSX_SYSTEM_AUDIT_LOG`). Requires the **Admin role or** role property `sys_securityAuditLogViewer=true`. Errors: `400` invalid query parameters, `403` caller not allowed, `404` entry not found, `503` adaptor not configured. | [Admin](id:admin) |
| `/doctor` | `GET /doctor/commands`; `POST /doctor/commands/{command}`; `GET /doctor/fixes`; `POST /doctor/fixes/preview`; `POST /doctor/fixes/execute` | Unified Admin Doctor diagnostics, cleanups, and repository/DB fixes. **Admin role required**; dry-run is the default for command and fix-preview requests. Errors: `400` invalid/empty request, `403` non-Admin, `404` unknown command, `503` adaptor not configured. | [Admin](id:admin) |
| `/developer/apikeys` | `GET /developer/apikeys/scopes`; `GET /developer/apikeys/presets`; `GET /developer/apikeys/keys`; `GET /developer/apikeys/keys/{name}`; `PUT /developer/apikeys/keys/{name}`; `DELETE /developer/apikeys/keys/{name}` | Developer API-key scope editor: scope catalog and least-privilege presets (policy-defined), plus named-key scope assignments in the sitemanage JSON registry. Writes require **Admin**; unknown scopes are `400`, unknown keys are `404` (delete of an unregistered key leaves the registry unchanged). | [Developer API keys](id:admin-developer-api-keys) |

### Publishing

| Resource (`@Path`) | Methods and sub-paths | Purpose | Guide |
|---|---|---|---|
| `/contentlists` | `GET /contentlists/{id}`; `GET /contentlists/generators`; `GET /contentlists/expanders`; `GET /contentlists/by-edition/{id}`; `GET /contentlists/unused/{id}`; `PUT /contentlists/`; `DELETE /contentlists/{id}` | Content List catalog and generators/expanders: load one list, list content-list generators and template expanders, list lists linked to an edition or unused for a site, create-or-update (`PUT`), and delete by id. | [Publishing](id:admin-publishing) |
| `/deliverytypes` | `GET /deliverytypes/`; `GET /deliverytypes/{id}`; `PUT /deliverytypes/`; `DELETE /deliverytypes/{id}` | Delivery Type catalog: list, load by untyped Guid string id, create-or-update (`PUT`), and delete. Missing types are `404`. | [Publishing](id:admin-publishing) |
| `/editions` | `POST /editions/{id}/publish` | Executes the publish action for one edition (numeric id) and returns a `PublishResponse` (`siteName`, `status`, `delivered`, `failures`, `warningMessage`, `jobid`) to monitor. Errors: `400` empty/non-numeric id, `403` publish permission denied, `404` edition not found, `500` publish failure. Full edition CRUD lives on the sitemanage publishing-design surface covered in the guide. | [Publishing](id:admin-publishing) |

### Explorer and design

| Resource (`@Path`) | Methods and sub-paths | Purpose and gate | Guide |
|---|---|---|---|
| `/actionpage` | `GET /actionpage/item/{contentId}?siteId=&folderId=` | React Action Page state for one item: title, whether the current user shares the item community, every site/folder placement, and the default Active Assembly template for a known site/folder (`ActionPageInfo`). Errors: `400` non-positive content id, `404` item not found, `503` adaptor not configured, `500` on failure. Replaces the legacy `sys_ActionPage/Entries.html` / `ui/actionpage/*.jsp` dispatch. | [Action Page](id:admin-action-page) |
| `/content-explorer/relationships` | `GET /content-explorer/relationships/{itemId}/outgoing`; `…/incoming`; `…/taxonomy`; `…/local`; `…/reverse`; `…/summary`; `…/details/{dimension}`; `GET …/edges`; `POST …/edges`; `DELETE …/edges/{relationshipId}` | Content Explorer dependency/relationship views (DependencyViewer and RelationshipsView): typed outgoing/incoming/taxonomy/local/reverse lists, one consolidated summary, per-dimension drill-down, and edge list/add/remove (folder relationship types are refused on add). Read access is enforced server-side — id-resolution failure or read denial is `403`; unknown ids/dimensions are `400`/`404`; add/remove conflicts are `409`. | [Content Explorer](id:admin-content-explorer) |
| `/explorer/identity` | `POST /explorer/identity/batch` | Batch visibility identity for Explorer rows: resolves the checkout-status token plus numeric content/object/workflow/community ids the shell `menuVisibility` evaluator needs for Workbench hide-on-match rules. Body carries the id list (max **50** per batch); unknown or unauthorized ids are omitted from the response (clients stay permissive for anything missing). Errors: `400` missing body, no usable ids, or over the cap; `500` wiring failure. | [Content Explorer](id:admin-content-explorer) |
| `/explorer/list-columns` | `GET /explorer/list-columns?folderPath=`; `PUT /explorer/list-columns` | Per-user session overlay of Explorer folder-list columns for one folder path. This does **not** rewrite the shared display format. Errors: `400` missing/invalid folder path or unknown column sources, `403` no authenticated user. | [Content Explorer](id:admin-content-explorer) |
| `/template-versions` | `GET /template-versions?templateId=`; `GET /template-versions/{templateId}/{revision}`; `GET /template-versions/{templateId}/compare?from=&to=`; `POST /template-versions/{templateId}/restore` | Durable template version store: list recorded revisions (oldest first), load one snapshot, compare two revisions (field-level change notes), and restore a revision. Reads require **Admin or** `sys_securityAuditLogViewer=true`; restore requires **Admin**. Errors: `400` invalid template id/revision, `403` not allowed, `404` revision not recorded, `409` restore conflict, `503` adaptor not configured. | [Template versioning](id:admin-template-versioning) |
| `/user-folders` | `GET /user-folders/{domain}`; `POST /user-folders/{domain}/folders`; `PUT /user-folders/{domain}/folders/{folderGuid}`; `DELETE /user-folders/{domain}/folders/{folderGuid}`; `POST /user-folders/{domain}/items/move` | Workbench user folders (`USER_FILE` / `PSHierarchyNode`) across the Developer design domains (Content Types, Templates, Slots): list folders and item placeholders for a domain, create/rename/delete a folder, and move/assign an item into a folder. Writes require **Admin**. Errors: `400` unsupported domain or invalid request, `403` non-Admin, `404` folder/target not found, `409` duplicate folder name, `503` adaptor not configured. | [Developer Templates](id:admin-developer-templates) |

### i18n corrections (`/i18n/corrections`)

Crowd-sourced translation corrections from the modern UI language client (`@mkd/language`) are
submitted through a backend-for-frontend (BFF) endpoint. The browser never holds the external
service credential (GCM PAT); the server-side sitemanage adaptor forwards the correction to the
configured GCM integration.

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/i18n/corrections/` | Submit one correction (`I18nCorrectionSubmission` JSON in, `I18nCorrectionResult` JSON out) |

#### Request shape

JSON body is an `I18nCorrectionSubmission` object. `email` and `locale` are required; the
remaining fields describe the string being corrected and its page context:

| Field | Notes |
|-------|-------|
| `email` | **Required.** Submitter contact email; blank is `400`. |
| `locale` | **Required.** Locale of the corrected string (for example `fr-fr`); blank is `400`. |
| `currentText` / `proposedText` | Current and proposed visible text. |
| `currentAriaLabel` / `proposedAriaLabel` / `ariaLabelledby` | Current/proposed accessible label and its `aria-labelledby` reference, when the correction targets an aria label. |
| `currentTitle` | Current `title` attribute text, when applicable. |
| `messageId` | i18n message id for the string, when known. |
| `notes` | Free-form submitter notes. |
| `submittedAt` | Client submission timestamp (string as sent by the language client). |
| `source` | Page context object (`I18nCorrectionSource`): `tagName`, `matchReason`, `elementId`, `pageUrl`. |

Example body:

```json
{
  "currentText": "Save changes",
  "proposedText": "Enregistrer les modifications",
  "messageId": "save.changes",
  "email": "translator@example.org",
  "locale": "fr-fr",
  "source": {
    "tagName": "BUTTON",
    "matchReason": "text",
    "pageUrl": "/cm/app/spa.jsp"
  }
}
```

#### Response shape

On success the server returns `200` with an `I18nCorrectionResult` body: `status` is `"ok"` and
`gcmMessageId` is the backend message id assigned to the forwarded correction. A blank backend
message id is treated as a failure (`502`), never as a successful `ok` with no id.

#### Authorization and configuration

- The caller must have an **authenticated session** (and satisfy the CSRF posture for `/rest`
  described under [Auth and clients](#auth-and-clients) above); anonymous submissions are not
  accepted.
- The feature must be enabled server-side: `perc.mkd.language.enabled=true` in
  `server.properties`. When disabled, submissions are refused (`403`).
- The caller must hold one of the roles listed in `perc.mkd.language.roles` (for example
  `Translations_Team`, or `*` for any authenticated role). An empty roles list fails closed
  (`403`); a caller outside the allowed roles is `403`.
- Backend GCM settings (`perc.mkd.gcm.*`) are server-side only; clients never send the PAT or
  backend URL on this endpoint. See [Locales (design catalog)](#locales-design-catalog) for the
  CMS locale catalog the language client works against.

#### Status codes

| Status | Typical meaning |
|--------|-----------------|
| `200` | Accepted; body is `I18nCorrectionResult` (`status: "ok"`, `gcmMessageId` set) |
| `400` | Invalid body (missing body, blank `email`, or blank `locale`) |
| `403` | Not allowed / feature off for this user (disabled in `server.properties`, empty `perc.mkd.language.roles`, caller not in an allowed role, or roles cannot be resolved) |
| `502` | Backend rejected the submission or returned no message id |
| `503` | Integration not configured (backend unavailable on the server side) |

## Testing tips

- Unit-test resources with Mockito and provide Spring test stubs for new adaptor interfaces on the
  rest test classpath.
- Exercise adaptor implementations in sitemanage tests.
- Run **standalone** `mvnw clean install` in each changed module before PR (see root `AGENTS.md`).

## Related

- [Extensions & packages](id:developer-extensions)
- [Build from source](id:developer-build-source)
- [Content Explorer](id:admin-content-explorer)
