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

## Permissions

`GET /services/problems` requires the **Admin** role; non-Admin callers receive
**403** and the panel shows a load error. The Developer route accepts Admin or
Designer, so a Designer can open the tab but the scan does not load.

## Developer SPA

1. Sign in as **Admin**.
2. Open **Developer** and select **Problems**
   (`/cm/app/developer/problems`, aliases `validation`, `design-problems`).
3. The panel loads live findings on open. Every row is produced by a
   server-side rescan of templates, slots, content types, workflows, extensions,
   action menus, and pipelines — there are no synthetic fixture rows.
4. Use the **Severity** filter (`All severities`, `Error`, `Warning`) and the
   **Object type** filter (`All object types` plus every Developer section slug
   such as `templates`, `slots`, `content-types`, `workflows`, `extensions`,
   `action-menus`, `pipelines`, `object-sorter`, `api-keys`). Choose the values,
   then select **Re-scan** to apply them: changing a filter alone does not issue
   a request. While the request runs the button is disabled and reads
   **Re-scanning...**. Sections without scanned objects simply return no rows.
5. The table shows **Severity**, **Source**, **Message**, **Location**, and an
   action column. Rows are re-sorted client-side with **Error** before
   **Warning**, then by message (case-insensitive). **Source** displays the
   object name when present, otherwise the object id, then the object type, else
   `—`.
6. When a row carries a peer Developer section, the action column shows
   **Open source**; otherwise it shows `—`. **Open source** switches to that
   Developer tab. When the server knows the object id, the peer tab auto-selects
   and opens the referenced object; when the object no longer exists (renamed or
   deleted), the peer tab shows a notice naming the missing object instead. The
   hand-off is consumed once — revisiting the tab later shows the plain catalog
   again, and switching sections manually drops a pending hand-off.
7. Deep links: `/cm/app/developer/<section>?object=<catalog-token>` opens the
   section with the same auto-select behavior (for example,
   `/cm/app/developer/templates?object=perc.page`). Unknown or blank tokens are
   ignored; the query form `spa.jsp?entry=developer&section=<slug>&object=<token>`
   is accepted too and survives login returns.
8. An empty table means the live scan found no problems for the current
   filters. Loading and error states render in place; when a scan fails the
   filters and **Re-scan** stay on screen so the load can be retried without
   leaving the panel.

### Live scan coverage

The scanner inspects design catalogs best-effort per catalog. A pipeline with no
datasets surfaces a `NO_DATASETS` finding; pipelines whose catalog detail is
unavailable skip that check rather than assuming a problem. Findings carry a
severity (`ERROR` or `WARNING`), message, optional location, object type/id/name,
and the peer section used by **Open source**.

## REST (Admin)

| Action | Request |
|--------|---------|
| List live problems | `GET /services/problems` |
| Filter by severity | `GET /services/problems?severity=ERROR` |
| Filter by object type | `GET /services/problems?domain=templates` |
| Combined filters | `GET /services/problems?severity=WARNING&domain=slots` |
| Legacy session token (default live list) | `GET /services/problems?fixture=invalid-session` |

Parameter rules:

- `severity` accepts `ERROR` or `WARNING` (case-insensitive, trimmed). Any other
  non-blank value is **400** (`Invalid severity`).
- `domain` accepts any Developer section id, such as `templates`, `slots`,
  `content-types`, `workflows`, `extensions`, `action-menus`, `pipelines`,
  `object-sorter`, or `api-keys`. Legacy spellings `contenttypes`,
  `contenttype`, `actionmenus`, and `actionmenu` are normalized to their
  canonical section; `action-menus` is accepted directly. Unknown domain values
  are **400** (`Invalid domain`).
- `fixture` must match `[A-Za-z][A-Za-z0-9_-]{0,63}`. The only accepted token is
  `invalid-session` (the default live list). Another safe token is **400**
  (`Unknown fixture`); an unsafe token (paths, traversal, JDBC-like text) is
  **400** (`Invalid fixture`).
- Error bodies do **not** echo filesystem paths, JDBC URLs, or SQL.

Status mapping: **400** invalid fixture/severity/domain; **403** Admin required;
**503** adaptor not configured; **500** unexpected scan failure.

## Troubleshooting

| Symptom | Likely cause | What to do |
|---------|--------------|------------|
| **No design problems for this session.** | The live scan found no findings for the current filters | Widen or clear the filters and select **Re-scan**. |
| Filter changes do not change the table | Filters are applied on **Re-scan**, not on select change | Select **Re-scan** after choosing severity/object type. |
| **Open source** shows `—` | Row has no peer Developer section (or the row is not navigable) | Use the **Source** / **Location** columns to inspect the finding. |
| Peer tab shows **The linked object `<token>` was not found in this catalog…** | Object was renamed or deleted after the scan | Select **Re-scan** to refresh findings; open the catalog manually. |
| **Could not load Problems.** (**403**) | Signed in without the Admin role | Sign in as Admin. |
| **Could not load Problems.** (**400**) | Invalid filter/fixture token (for example an unknown domain) | Use a listed object type or clear the filter; call REST with canonical section ids. |
| **Could not load Problems.** (**500** / **503**) | Scan failure or adaptor not configured | Check the server log; retry with **Re-scan** once the server is healthy. |
| **Open source** navigates but the peer catalog looks plain on a later visit | The hand-off is consumed once by design | Use the deep link or select the object manually; re-run the scan for a fresh finding. |

## Related

- [Developer shell](id:developer-shell-ia)
- [Developer Pipelines](id:admin-developer-pipelines) — application-level
  validation is separate from this panel
- [Developer Content Types](id:admin-developer-content-types)
- [Developer Templates](id:admin-developer-templates)
- [REST API](id:developer-rest)
