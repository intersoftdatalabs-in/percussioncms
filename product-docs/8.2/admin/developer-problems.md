---
id: admin-developer-problems
title: Developer Problems
description: Admin read-only live design validation for templates, slots, content types, workflows, extensions, action menus, and pipelines
version: "8.2"
order: 53
tags: [admin, developer, problems]
---

# Developer Problems

**Problems** (classic Workbench supporting panel) is an **Admin** catalog of
**live design validation findings**. Operators open it from
**Developer → Problems**. The list is **read-only**. Save, repair, and write
tools are not available on this surface.

This is **not** the **Problems** section on a Developer **Pipelines** application
detail page (`GET /services/pipelines/{id}/validation`).

## Developer SPA

1. Sign in as **Admin**.
2. Open **Developer** and select the **Problems** tab
   (`/cm/app/developer/problems`).
3. The table lists live findings: severity, source, message, and optional
   location. Every row is produced by a server-side rescan of templates,
   slots, content types, workflows, extensions, action menus, and pipelines —
   there are no synthetic fixture rows.
4. Use the **Severity** filter (`All severities`, `Error`, `Warning`) and the
   **Object type** filter (`All object types`, `templates`, `slots`,
   `content-types`, `workflows`, `extensions`, `action-menus`, `pipelines`,
   …) to narrow server-side. Every Developer section (including
   `object-sorter` and `api-keys`) is accepted; sections without scanned
   objects simply return no rows. Use **Re-scan** to refresh after design changes.
   Filters and **Re-scan** stay on screen even when a scan fails, so a failed
   load can be retried in place.
5. When a peer editor exists, **Open source** switches to that Developer tab.
   Each row's **Source** names the offending object (its catalog name, also
   carried as `objectId` on the row). When the server knows the object id, the
   peer tab auto-selects and opens the referenced object; when the object no
   longer exists (renamed or deleted), the peer tab shows a notice naming the
   missing object instead. The hand-off is consumed once — revisiting the tab
   later shows the plain catalog again, and switching sections manually drops
   a pending hand-off.
6. Deep links: `/cm/app/developer/<section>?object=<catalog-token>` opens the
   section with the same auto-select behavior (for example,
   `/cm/app/developer/templates?object=perc.page`). Unknown or blank tokens
   are ignored; the query form `spa.jsp?entry=developer&section=<slug>&object=<token>`
   is accepted too and survives login returns.
7. An empty table means the live scan found no problems on this server.

Non-Admin users receive **403** from REST; the panel shows a load error.

## REST (Admin)

| Action | Request |
|--------|---------|
| List live problems | `GET /services/problems` |
| Filter by severity | `GET /services/problems?severity=ERROR` |
| Filter by object type | `GET /services/problems?domain=templates` |
| Combined filters | `GET /services/problems?severity=WARNING&domain=slots` |
| Legacy session token (default live list) | `GET /services/problems?fixture=invalid-session` |

Severity accepts `ERROR` or `WARNING` (case-insensitive). Domain accepts any
Developer section id, such as `templates`, `slots`, `content-types`,
`workflows`, `extensions`, `action-menus`, `pipelines`, `object-sorter`, or
`api-keys` (legacy spellings `contenttypes`, `contenttype`, `actionmenus`,
`actionmenu` are normalized to their canonical section). Unknown severity or
domain values are **400**. A pipeline with no datasets surfaces a `NO_DATASETS`
finding; pipelines whose catalog detail is unavailable skip that check.

Unsafe fixture tokens (parent traversal, paths, JDBC-like text) are **400**.
Error bodies do **not** echo filesystem paths or JDBC URLs.

Non-Admin is **403**.

Integrator notes: [REST API](id:developer-rest).
