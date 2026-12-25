---
id: admin-configuration-catalog
title: Configuration Catalog
description: Search, inspect, and safely edit Server and JVM configuration (server.properties and config.xml) in one catalog with masked secrets, validation, audit, and backup/rollback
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
> browse the catalog; only Admins can save changes. Every save is validated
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

## Searching and inspecting

- **Search** matches key, display name, description, category, and source
  file. **Category** and **Source file** filters narrow the list further;
  **Modified from default only** shows only keys whose live value differs
  from the shipped default.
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

## Who can edit

Saving requires the **Admin** role (HTTP 403 otherwise, enforced by the
server on every write and rollback). Browsing remains Admin-or-Designer.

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
| Server XML (`config.xml`) | Request root, default application, session timeout, full-text search |

See [Server Operations](id:admin-server-ops) for process control and the
restart procedure. Prefer this screen (or the REST writes below) over
hand-editing the files: writes are validated, backed up, and audited.

## Integrator notes

REST (secrets masked in every response):

- `GET /services/configcatalog?q=<text>&category=<category>&sourceFile=<server.properties|config.xml>`
  — Admin or Designer role required.
- `GET /services/configcatalog/{key}` — for example
  `GET /services/configcatalog/auth.mail.password` returns
  `currentValue: "********"` when a password is set, never the password.
- `PUT /services/configcatalog/{key}` with `{ "value": "<typed value>" }` —
  **Admin only**. Invalid values return 400 with nothing written; unknown
  keys return 404. For secret keys, `""` or `"********"` keeps the stored
  secret. The response entry carries `pendingRestart: true` for
  restart-required keys edited in the current server run.
- `POST /services/configcatalog/{key}/rollback` — **Admin only**; restores
  the latest `<file>.bak.<timestamp>` backup for the key's source file
  (404 when no backup exists).

Unknown keys return 404; callers without the role return 403 before any
key lookup.
