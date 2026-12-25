---
id: admin-configuration-catalog
title: Configuration Catalog
description: Search, inspect, safely edit, export, and redacted-import (dry-run diff then apply) Server and JVM configuration (server.properties and config.xml) in one catalog with masked secrets, validation, audit, and backup/rollback
version: "8.2"
order: 55
tags: [admin, configuration, operations]
---

# Configuration Catalog

**Admin → Configuration** (`/cm/app/admin/configuration`; deep link
`/cm/app/spa.jsp?entry=admin&tab=configuration`) is the single searchable
browser for Percussion CMS Server/JVM configuration. It replaces hunting
through scattered files for day-two inspection and audit questions such as
"which port does the server bind?", "is this value still the shipped
default?", and "will changing this require a restart?".

> **Editing requires the Admin role.** Anyone with Admin or Designer role can
> browse the catalog, but visibility is enforced by the server: Admins see
> both Admin-visible and Developer-visible entries, while Designer-only
> callers see **Developer entries only**. Only Admins can save changes. Every save is validated
> against the key's declared type before anything is written, the prior file
> is backed up first, and the change is audit-logged. Keys marked *Restart
> required* apply fully only after a CMS restart (the screen flags them
> *Pending restart* after an edit); *No restart required* keys are live-reload.

## Scope

The catalog covers the **Server/JVM domain only**: keys sourced from
`rxconfig/Server/server.properties` and the `config.xml` server
configuration (`PSXServerConfiguration`). Each entry carries typed
metadata: key, display name, description, category (for example Server,
Threading, Logging, Security), source file, data type, shipped default
value, live configured value, secret flag, restart-required flag, primary
visibility (Admin or Developer), and a modified-from-default indicator.

## Who can open it

Viewing the catalog requires the **Admin** or **Designer** (Developer)
role. The server enforces this on every request (HTTP 403 otherwise) —
the UI gate is convenience only. Non-privileged users cannot learn
whether a given key exists from the API.

Visibility is enforced server-side as well (#9067):

- **Admin** callers see both `ADMIN` and `DEVELOPER` entries.
- **Designer-only** callers see only `DEVELOPER` entries. Admin-visible
  keys are omitted from list/search responses entirely, and asking for
  one directly (for example `GET /services/configcatalog/bindPort`)
  returns **404 — exactly the same response as an unknown key** — so a
  Designer caller cannot probe whether an Admin key exists.
- Security-sensitive keys expanded in this release — CORS origins and
  methods, credentials, `SameSite` cookie mode, proxy protocol and
  public host name, the auth public base URL, and folder/workflow
  security switches — are Admin-visible. Search and diagnostics tuning
  (index-writer RAM flush threshold, estimate statistics, pagination,
  debug-tools toggle) is Developer-visible.

Each row carries a visibility badge (**Admin** or **Developer**) and the
detail panel repeats it, so you can see at a glance who can see a key.

## Searching and inspecting

- **Search** matches key, display name, description, category, and source
  file. **Category**, **Source file**, and **Visibility** (All / Admin /
  Developer) filters narrow the list further; the visibility filter works
  over the rows the server returned for your role (Designer callers never
  receive Admin rows to filter). **Modified from default only** shows only
  keys whose live value differs from the shipped default.
- Select a key to inspect its detail: current and default values, data
  type, visibility, restart behavior, and secret state, and to edit it.
- The **Restart** column flags each key as *Restart required* or *No
  restart required* (live-reload), so an operator can plan a maintenance
  window before saving.

## Editing a value

In the detail panel, set **New value** and choose **Save**:

- The value is typed by catalog data type — integers (with per-key ranges,
  for example ports must be 1–65535), booleans (`true`/`false`, or `yes`/`no`
  for keys that use that vocabulary), strings, lists, and paths. An invalid
  value is rejected by the server (HTTP 400) **before any file is written**,
  and the validation message is shown inline in the editor.
- **Secrets are write-only.** A secret field starts blank: leaving it blank
  keeps the stored secret unchanged and writes nothing. Type a new value to
  rotate it; the secret is never displayed back.
- On save, the prior source file (`server.properties` or `config.xml`) is
  backed up next to it as `<file>.bak.<timestamp>`, the new file is written
  atomically (a failed write restores the backup), and the change is
  audit-logged with actor, key, source file, timestamp, and the masked
  old/new values.
- **Roll back last change** restores the most recent backup of that source
  file. The pre-rollback file is backed up first, so a rollback can itself
  be undone by rolling back again. Note rollback is per source *file*: it
  also reverts any other keys changed in that file after the backup.
- After editing a *Restart required* key, the screen shows a
  **Restart required** banner listing the pending keys and marks those rows
  *Pending restart* until the CMS is restarted. Live-reload edits apply
  immediately and raise no banner.

## Exporting a redacted snapshot (#9068)

Choose **Export redacted JSON** to download a JSON snapshot of the catalog for auditing and
environment diffing, without leaving the screen:

- The download is a JSON envelope — `{ "schemaVersion": "1", "exportedAt": "<ISO-8601 instant>",
  "entries": [ ... ] }` — saved as `configuration-catalog-export.json`. Each entry carries the
  same typed metadata shown in the table.
- The export honors the current **search text**, **category**, and **source file** filters, and
  the same server-side rules as browsing: Admin or Designer role is required, and Designer-only
  callers receive only Developer-visible entries. The client-side *Visibility* and *Modified from
  default only* browse filters do not narrow the export.
- **Secrets are redacted in the export exactly as on screen**: a configured secret appears only
  as `********` (an unset secret is `null`); the real value is never included in the file.
- The API response is sent with `Content-Disposition: attachment` and
  `Cache-Control: no-store`, so the snapshot is not cached by browsers or proxies.
- If the export fails (for example a server error), the message is shown inline above the table
  and no file is downloaded; the browsable catalog stays available.

## Importing a redacted snapshot (#9120)

Choose **Import JSON**, paste a redacted export (or pick the downloaded `.json` file), and choose
**Preview diff** to safely move a configuration snapshot from another environment onto this server:

- **Preview is always a dry run.** The server validates every key against the catalog and returns a
  typed per-key diff table — key, source file, current value, proposed value, status
  (`CHANGED`, `UNCHANGED`, `INVALID`, `SKIPPED_SECRET`, or `UNKNOWN_KEY`), restart-required flag,
  and validation message — without touching any file. Unknown keys and invalid values are reported
  per row with the validation error.
- **Secrets are never overwritten with a mask.** A secret entry whose proposed value is blank or the
  mask `********` is reported as `SKIPPED_SECRET`: the stored secret on this server is kept
  unchanged, and the mask string is never persisted as a real secret. Secret values are masked in
  every diff row, API response, and audit record — a raw secret is never echoed back.
- **Apply requires an explicit confirmation.** Review the diff, choose **Apply changes**, then
  **Confirm apply**. Any `INVALID` or `UNKNOWN_KEY` row blocks the whole apply (HTTP 400, nothing
  written). When all rows are valid, the server backs up each touched source file
  (`<file>.bak.<timestamp>`), writes the changes atomically (restoring backups if a write fails),
  audit-logs each change with masked old/new values, and reloads the catalog with the new live
  values.
- **Restart-required keys raise the pending-restart banner.** Applying a change to a
  *Restart required* key marks it *Pending restart* until the CMS is restarted; live-reload keys
  apply immediately with no banner.
- **Import is Admin only.** Non-Admin callers receive HTTP 403 on `POST /services/configcatalog/import`
  before the payload is parsed. Browsing and exporting remain Admin-or-Designer.
- Malformed JSON, a missing `entries` array, duplicate keys, and unsupported schema versions are
  rejected cleanly (HTTP 400 / inline message) without modifying any file.

## Who can edit

Saving and importing require the **Admin** role (HTTP 403 otherwise,
enforced by the server on every write, rollback, and import). Browsing and
exporting remain Admin-or-Designer.

## Secrets are always masked

Secret entries (for example the transactional mail password,
`auth.mail.password`) are **never returned raw** — not by the API, not in
the UI, and not in exports or logs. A configured secret appears only as
`********` with a *Configured (masked)* / *Not configured* state in the
detail view. There is no reveal action. Treat any screen showing a raw
password as a defect and report it.

## Configuration surfaces

| Area | Examples |
|------|----------|
| Server properties | `bindPort`, thread-pool sizes, request queue/time limits |
| Logging | `logTo`, `logUrl` |
| Security | HTTPS enforcement, CSRF check, enabled TLS ciphers, auth mail |
| CORS / proxy / cookie (#9067) | `allowedOrigins`, `allowedMethods`, `allowCredentials`, `sameSiteCookieMode`, `proxyProtocol`, `publicCmsHostname` |
| Auth | `auth.publicBaseUrl`, auth mail host/port/password |
| Folder & workflow security (#9067) | `disableFolderItemSecurity`, `folderSecurityOverridesWorkflowSecurity`, `allowItemValidationOnPublicItems`, `loginAutoComplete` |
| Search (#9067) | `maxIndexWriterRamBeforeFlush`, full-text search settings |
| Diagnostics (#9067) | `enableDebugTools`, `enableEstimateStatistics`, `enablePagination`, `domain` |
| Server XML (`config.xml`) | Request root, default application, session timeout, full-text search |

See [Server Operations](id:admin-server-ops) for process control and the
restart procedure. Prefer this screen (or the REST writes below) over
hand-editing the files: writes are validated, backed up, and audited.

## Integrator notes

REST (secrets masked in every response):

- `GET /services/configcatalog?q=<text>&category=<category>&sourceFile=<server.properties|config.xml>`
  — Admin or Designer role required. Designer-only callers receive only
  `DEVELOPER`-visibility entries; Admins receive both visibilities.
- `GET /services/configcatalog/export?q=<text>&category=<category>&sourceFile=<server.properties|config.xml>`
  — **redacted JSON download** of the filtered catalog as
  `{ "schemaVersion": "1", "exportedAt": "<ISO-8601 instant>", "entries": [...] }`
  for auditing/environment diffing (#9068). Same Admin-or-Designer RBAC, visibility filtering,
  and secret masking as the list endpoint; sends `Content-Disposition: attachment` and
  `Cache-Control: no-store`.
- `GET /services/configcatalog/{key}` — for example
  `GET /services/configcatalog/auth.mail.password` returns
  `currentValue: "********"` when a password is set, never the password.
  For a Designer-only caller, an `ADMIN`-visibility key returns 404, the
  same as an unknown key.
- `PUT /services/configcatalog/{key}` with `{ "value": "<typed value>" }` —
  **Admin only**. Invalid values return 400 with nothing written; unknown
  keys return 404. For secret keys, `""` or `"********"` keeps the stored
  secret. The response entry carries `pendingRestart: true` for
  restart-required keys edited in the current server run.
- `POST /services/configcatalog/{key}/rollback` — **Admin only**; restores
  the latest `<file>.bak.<timestamp>` backup for the key's source file
  (404 when no backup exists).
- `POST /services/configcatalog/import` with
  `{ "schemaVersion": "1", "dryRun": true, "entries": [ { "key": "bindPort", "currentValue": "8080" } ] }`
  — **Admin only** (HTTP 403 before parsing for non-Admins; #9120). `entries` uses the redacted
  export shape, where each entry's `currentValue` is the proposed value. `dryRun` defaults to
  `true` and never modifies files; the response carries typed rows
  (`key`, `sourceFile`, `currentValue`, `proposedValue`, `status`, `restartRequired`,
  `validationError`) with `status` one of `CHANGED`, `UNCHANGED`, `INVALID`, `SKIPPED_SECRET`,
  or `UNKNOWN_KEY`, plus summary counts, `restartRequiredKeys`, `backupFileNames`, and `applied`.
  Secret entries proposed blank or as `********` are skipped (`SKIPPED_SECRET`) and the stored
  secret is kept. `dryRun=false` rejects any payload with `INVALID`/`UNKNOWN_KEY` rows (HTTP 400,
  nothing written); otherwise it backs up each touched source file, applies atomically, audits
  masked changes, and marks restart-required keys pending restart. Malformed payloads
  (missing `entries`, duplicate keys, unsupported `schemaVersion`) are HTTP 400.

Unknown keys return 404; callers without the role return 403 before any
key lookup.
