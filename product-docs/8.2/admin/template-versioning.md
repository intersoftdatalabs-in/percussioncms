---
id: admin-template-versioning
title: Template versioning
description: How Percussion CMS 8.2 tracks assembly template revisions — per-save snapshots, audit-trail queries, and roadmap for restore and compare
version: "8.2"
order: 45
tags: [admin, design, templates, versioning, audit]
---

# Template versioning

Assembly templates now record a version snapshot on every save, aligned with
content versioning. Each save captures who changed the template, which revision
resulted, and the full template definition — so operators can answer "who did
what to each template version" from the audit trail, and integrators can build
history, compare, and restore views on a stable foundation.

## What is recorded

Every template save (create or update) and every template delete writes a
durable design-lifecycle audit row:

| Save kind | Audit event | Code |
|-----------|-------------|------|
| Template created | Design create | `DESN-2901` |
| Template saved | Design update | `DESN-2902` |
| Template deleted | Design delete | `DESN-2903` |

Each row carries the operator (`actor`, or `unknown` for background saves such
as package install), the template name and GUID (`target`), and the revision
number (`version` attribute). Recording is best-effort: a versioning failure
never fails the template save itself.

The save also captures a `PSTemplateVersion` snapshot: template id and name,
revision number (mirrors the optimistic-lock version after the save), actor,
capture time, the full design-XML definition, and summary fields (label,
assembler, output format, binding/slot counts, template text length).

## View version history and audit trail

Today, query the audit trail through the existing system audit-log REST
surface — the same surface Admin uses for the Security Audit Log:

```text
GET /Rhythmyx/rest/auditlog/entries?module=DESN&eventType=DESIGN_UPDATE&limit=50
```

Useful filters for template work:

- `module=DESN` — design-object lifecycle rows only.
- `eventType=DESIGN_CREATE`, `DESIGN_UPDATE`, or `DESIGN_DELETE` — one save kind.
- `actor=<user>` — who made the change (case-insensitive).
- `from` / `to` — ISO-8601 bounds around a suspect change window.

Each matching row names the template and revision, so paging newest-first
reconstructs that template's save history. Export the same filters to
CSV/JSON via `GET /Rhythmyx/rest/auditlog/export?format=csv` for reviews.

Viewing the audit log requires the Admin role or the
`sys_securityAuditLogViewer` role property; anyone else receives HTTP 403.

## Programmatic compare

Snapshots expose a field-level diff helper for "compare against a previous
template version" views: name, label, assembler, output format, binding/slot
counts, and template-text length changes are reported as human-readable notes
(for example `label: 'Old' -> 'New'`, `bindings: 1 -> 2`). Histories reject
out-of-order or foreign-template snapshots so a corrupt sequence fails fast
instead of presenting a misleading history.

## Design history panel

The Design SPA (Design → Templates → open a template) shows a **Version
history** section below the source editor, backed by the endpoints above:

- **Revision list** — every recorded revision with revision number, actor,
  capture timestamp, and a one-line summary (label · assembler · output
  format — bindings/slots counts). The newest save appears after the editor
  save completes.
- **Compare** — pick **From** and **To** revisions and choose **Compare** to
  see the field-level change notes (the same notes integrators get from
  `.../compare`).
- **Restore** — choose **Restore** on any row, then confirm. Restore writes a
  **new head revision** from the stored definition, so history stays
  append-only; the editor reloads to the restored definition and names the
  new revision in its notice banner.
- **Unsaved-changes guard** — if the editor has unsaved edits, the restore
  confirm warns and the confirm button reads **Discard my edits and
  restore**: confirming drops the in-progress edits (the reload replaces
  them with the restored definition).
- **Locks** — restore needs the template design-session lock, like Save. If
  another session holds the lock, the panel reports that the template is
  locked instead of writing.

Viewing history needs the Admin role or the `sys_securityAuditLogViewer`
role property; restore needs the Admin role.

## Roadmap (tracked on #7546)

Snapshots, the durable store, history/compare/restore REST, after-commit
audit emission, and the Design history panel with Playwright coverage
(#7570) have shipped.

## Durable version store

Snapshots persist to `PSX_TEMPLATE_VERSIONS` (one row per template revision), so history
survives restarts independently of the audit log. Each save assigns the canonical gap-free
per-template revision (max + 1, assigned after the save transaction commits) — unlike the optimistic-lock mirror,
these numbers never repeat. History is bounded by the `templateVersionRetentionMax` server
property (default 25 newest rows per template; non-positive disables pruning).

## REST history, compare, and restore

```text
GET  /Rhythmyx/rest/template-versions?templateId={id}
GET  /Rhythmyx/rest/template-versions/{templateId}/{revision}
GET  /Rhythmyx/rest/template-versions/{templateId}/compare?from={v}&to={v}
POST /Rhythmyx/rest/template-versions/{templateId}/restore   {"revision": N}
```

Reads need the Admin role or the `sys_securityAuditLogViewer` role property (same gate as the
Security Audit Log); restore needs the Admin role (same gate as the template design surface).
Restore writes a new head revision from the stored definition, so the audit trail stays
append-only. Lifecycle audit rows (DESN-2901/2902/2903) are emitted after the save transaction
commits, so rolled-back saves leave neither version rows nor audit rows.
