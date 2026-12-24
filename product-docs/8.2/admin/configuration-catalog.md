---
id: admin-configuration-catalog
title: Configuration Catalog
description: Search and inspect Server and JVM configuration (server.properties and config.xml) in one read-only catalog with masked secrets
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

> **Read-only in this release.** This first increment catalogs, searches,
> and inspects configuration. Typed editing, validation on write, audit of
> changes, and backup/rollback are the next increment of the same surface —
> keys marked *Restart required* below tell you in advance which settings
> a future edit would only apply after a restart.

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
  type, visibility, restart behavior, and secret state.
- The **Restart** column flags each key as *Restart required* or *No
  restart required*, so an operator can plan a maintenance window before
  touching a file by hand while edits are still manual.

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
hand-editing/restart procedure that still applies today.

## Integrator notes

Read-only REST (Admin or Designer role required; secrets masked):

- `GET /services/configcatalog?q=<text>&category=<category>&sourceFile=<server.properties|config.xml>`
- `GET /services/configcatalog/{key}` — for example
  `GET /services/configcatalog/auth.mail.password` returns
  `currentValue: "********"` when a password is set, never the password.

Unknown keys return 404; callers without the role return 403 before any
key lookup.
