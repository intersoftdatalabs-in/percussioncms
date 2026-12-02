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

## Roadmap (tracked on #7546)

This slice records and audits. Still open:

- A durable version store so snapshots survive restarts independently of the
  audit log.
- Restore-a-template-to-a-previous-version and compare endpoints.
- A Design history panel (template revision list, compare view, restore
  action) with Playwright coverage.

Until those land, treat the audit-log query above as the supported way to
review template change history.
