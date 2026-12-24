---
id: admin-faculty-directory
title: Faculty Directory membership and publish
description: How Directory widget lists people, how to remove a member from a published Faculty Directory, and how to verify after full site publish
version: "8.2"
order: 44
tags: [admin, publishing, directory]
---

# Faculty Directory membership and publish

The stock **Directory** widget (`perc.widget.directory` / `percDirectory`) does **not** store a list of faculty members on the directory asset. Editors who “remove someone from the Faculty Directory asset” and then run a full site publish often still see the name on the live page because membership is **query-based**, not an Active Assembly child list.

This page is the operator procedure for removing a person from a published Faculty Directory and verifying the result. Related publishing concepts: [Publishing](id:admin-publishing).

## Product model

| What editors often say | What the product uses |
|------------------------|------------------------|
| Faculty Directory **asset** | `percDirectory`: title, placeholder image, **organizationSearch**, **departmentID** |
| Faculty **member** | A separate **`percPerson`** asset |
| “On the directory” | The person’s **`personOrganization`** / **`personDepartment`** match the directory widget filters |
| “Remove from directory asset” | **Not** an Active Assembly unlink of people — stock UI has no member collection on `percDirectory` |

At **publish and preview assembly**, the widget runs a JCR query over `percPerson` (organization/department plus `sys_contentstateid != 7`), then applies the edition **public** item filter. Client script (`perc-directory.js`) only filters and sorts HTML that assembly already rendered.

The directory package ships four cooperating content types:

| Content type | Role in a Faculty Directory page |
|--------------|----------------------------------|
| `percDirectory` | The widget asset placed on the page: directory title, placeholder image, `organizationSearch`, and `departmentID` filters |
| `percPerson` | One person: `personOrganization` and `personDepartment` carry the content ids the widget filters match on |
| `percOrganization` | Organization record (`orgName`); its content id is the value stored in `organizationSearch` / `personOrganization` |
| `percDepartment` | Department record (`dptName`); its content id is the value stored in `departmentID` / `personDepartment` |

Because the match keys are content ids, **recreating** an organization or
department asset (new content id) silently breaks the match until the
directory asset and every affected person are repointed at the new id.
Editing the organization’s display name does not break matching — the id
is unchanged.

## How the assembly query selects people

At assembly, the Directory widget resolves its `organizationSearch` value
into an organization filter and its `departmentID` value into an optional
department filter, then queries `percPerson` ordered by last name:

| `organizationSearch` | `departmentID` | People returned |
|----------------------|----------------|-----------------|
| A specific organization (`> 0`) | unset / `-1` (all departments) | `personOrganization` equals that organization |
| A specific organization (`> 0`) | A specific department (`> 0`) | Organization **and** `personDepartment` equal that department |
| `-1` (all organizations) | unset / `-1` | `personOrganization` is set (not the `#` empty marker) |
| `-1` (all organizations) | A specific department (`> 0`) | Organization is set **and** department equals that department |
| `0` / unset | any | No people query runs; the directory assembles empty |

In every non-empty branch the query also requires
`sys_contentstateid != 7` (the person is not in the Archive state) and is
capped at 5,000 results. Assembly runs in **two separate steps**: the JCR
query first decides membership, and the edition’s **public** item filter
then selects each returned item’s public revision for rendering. The
filter does **not** re-run the organization/department predicates after
swapping in the public revision. A person returned by the query therefore
renders with their *public* revision’s data — including the old
organization/department — until that revision is approved with the new
values. This is why Option A below requires Approve, and why the
on-disk check after publishing (not the editor’s tip view) is the proof
that matters.

Consequences operators should internalize:

- **Clearing** `personOrganization` (back to the `#` empty marker) removes
  the person from an all-organizations (`-1`) directory as well as from a
  specific-organization directory.
- **Changing** `personOrganization` to a *different* organization keeps
  the person in an all-organizations directory — they moved, they did not
  leave. Clear the field (or archive/recycle) to leave entirely.
- The department filter is an additional constraint, never an alternative:
  matching the department while missing the organization (or vice versa)
  is not enough when both filters are set.
- Browser-side script (`perc-directory.js`, plus the shipped List.js /
  lodash helpers) only filters and sorts the already-rendered HTML. It
  cannot add a person assembly excluded, and hiding a field through the
  widget’s layout properties (for example hiding the organization or
  department field) changes display only — membership is unchanged.

## Remove someone from the published list

Pick **one** of the following on the **person** asset (or change the directory’s organization/department filter so the person no longer matches). Then publish as in the next section.

### Option A — Change membership fields (person stays Public)

1. Open the **`percPerson`** item (not only the Directory widget asset).
2. Clear or change **`personOrganization`** and/or **`personDepartment`** so they **no longer match** the Faculty Directory widget’s organization/department filters.
3. **Approve** so the **public** revision has the new field values. A tip-only Draft or Quick Edit is not enough; publish uses the public revision.
4. Publish the Faculty Directory **page** or run a **full site** publish (below).
5. Purge CDN or edge cache if the site uses one (below).

### Option B — Archive the person

1. Transition the person to **Archive** (stock CM1 workflow: Archive is state id **7** on the default workflow).
2. Confirm the person is no longer Public / publishable.
3. Publish the directory page or full site; purge CDN.

Archiving works even when the organization/department fields still match,
because every assembly query branch excludes state id 7.

### Option C — Recycle the person

1. Recycle the person asset.
2. Confirm the person is under Recycling / does not match a public query result.
3. Publish the directory page or full site; purge CDN.

### Option D — Narrow the directory filter instead

1. Open the **`percDirectory`** asset on the directory page.
2. Set **organizationSearch** to a specific organization (instead of
   all-organizations `-1`), and/or set **departmentID** to a specific
   department, so the person’s current field values no longer match.
3. Approve the directory asset so its public revision carries the new
   filter, then publish the directory page or full site.

Use this option when the *person* is correctly filed and the *directory
page* is the one over-listing. Note the inverse: widening a filter (for
example back to `-1`) re-admits everyone whose fields match, including
people removed earlier by filter narrowing alone.

### Actions that do **not** remove someone

| Action | Result after full publish |
|--------|---------------------------|
| Edit only the Directory asset title or placeholder without changing person org/dept | Person still matches the query → **still listed** (correct product behavior) |
| Change person fields in the tip revision but leave the public revision on the old organization without Approve | Publish uses the public revision → **still listed** |
| Incremental publish only after a person change (directory page not in the job) | Directory page may not re-assemble → **stale HTML** |
| CMS publish success but CDN still serving the old object | Browser or CDN shows the old list |

## Publish after the person no longer matches

Use **either**:

1. **Full site publish** for the affected site, or
2. **Publish the Faculty Directory page** (and any other pages that host a Directory widget listing that organization/department).

Full site content lists re-assemble **public pages under the site**. When the directory page is in that job and assembly succeeds, the person query runs again against current repository state and the public filter selects public revisions for rendering. When the person’s public revision no longer carries matching organization/department values **and** the query no longer returns them, they must not appear in newly written HTML — verify that on disk (below) rather than assuming it from the tip revision.

### Incremental publish caveat

Incremental change tracking queues pages that own the changed asset via **relationships**. Directory lists people by **query**, not Active Assembly ownership of each person. Person field or Archive changes often **do not** queue the Faculty Directory page for incremental jobs.

Some Default Workflow configurations (later 8.1.x / 8.2 lines) may include a directory-index touch action on Approve. If you are unsure whether that action is wired, use **full site** publish or an **explicit page** publish of every Directory page after membership changes.

### Directory-index touch on Approve

The shipped workflow action `PSDirectoryIndexTouchWorkflowAction`
(`com.percussion.extensions.general`) exists for exactly this gap:

- Register it on every workflow transition that corresponds to approval
  for the `percPerson`, `percDepartment`, and `percOrganization` content
  types (for example **Approve** and **Quick Approve** on the Default
  Workflow).
- When it runs, it finds all `percDirectory` items and touches them
  together with their Active Assembly parent (Directory Index) pages, so
  the incremental publisher detects the pages as modified and includes
  them in the next publish run.
- If the `percDirectory` content type cannot be resolved, the action logs
  a warning that Directory Index pages will not be touched automatically
  and returns without touching anything — the publish then behaves like
  the unwired case above.

Check your Default Workflow’s Approve transitions for this action before
relying on incremental publishes after directory membership changes. Its
presence explains “incremental worked this time”; its absence explains
“only a full publish fixed it”.

### Job verification checklist

- Correct **site** and **publish server** selected
- Job type is **full site**, or the directory **page** is explicitly in the edition
- Job completed successfully
- Publish log shows **assemble and deliver** for the Faculty Directory page **after** the person change
- The directory page itself is **Public** and under the site root used by the content list

## CDN, disk, and browser cache

Published directory HTML is static delivery (file, FTP, S3, or similar). There is no separate Delivery Tier rebuild of faculty lists.

After a successful CMS publish:

1. Confirm **on-disk / publish-root HTML** for the directory path **does not** contain the removed name.
2. Fetch the live URL with cache bypass if available; compare the body to disk.
3. If disk is clean but HTTP still shows the name, **purge CDN / reverse-proxy cache** for that URL.
4. Hard-refresh the browser or use a private window after purge.

Compare against the publish-root file, not only the browser: if disk
still contains the name, assembly or job selection is at fault and a CDN
purge changes nothing. If disk is clean, do not re-run the publish —
purge and re-fetch.

## Support triage

Use this order when a name still appears after “removal + full publish”:

1. Identify the **directory page** (path and content id).
2. Open the **`percDirectory`** asset and note `organizationSearch` and `departmentID`.
3. Open the **person** asset: content id; tip versus **public** revision; workflow state; `personOrganization` / `personDepartment`; folder (Assets versus Recycling).
4. Would the stock query still return them?
   - **Yes** — fix data or approve the public revision; re-publish.
   - **No** — continue.
5. Check the publish log for directory page assemble/deliver success **after** the person change.
6. Check **on-disk HTML** for the name.
7. Check **HTTP** and cache headers. Name present while disk is clean → purge CDN.
8. Confirm edition type (full versus incremental) and whether a directory-index touch runs on workflow transitions.
9. Look for a **second source** (other pages, custom widgets, static mirrors).

Engineering classification of the original Faculty Directory stale-publish report lives under repository `docs/ai-generated/tasks/804-faculty-directory-stale-publish/` (inventory, H1–H9 matrix, slice notes). Operators should follow this product page, not those internal task files.

Common triage outcomes, in the order they usually appear:

- **Public revision still matches.** The tip was edited but never
  approved (or approved into a workflow step that is not Public). Approve
  through to Public, then publish again.
- **Second directory page exists.** Another page hosts a Directory widget
  with a wider filter (`-1`, or a different organization). The reporter’s
  URL, not the edited page, is the stale one.
- **Directory asset filter is `-1`.** Clearing one field was expected to
  remove the person, but they still match via the other field — or they
  were *moved* to another organization/department rather than cleared.
- **Incremental job skipped the page.** No directory-index touch is wired
  on the person’s Approve transition. Publish the page explicitly (or
  full site), then wire the touch action if incremental freshness matters.
- **Disk clean, CDN stale.** Stop republishing; purge the URL and verify
  with a cache-busted fetch before reopening the ticket.

## Related

- [Publishing](id:admin-publishing) — editions, full vs. incremental jobs,
  and publish verification
- [Content Explorer](id:admin-content-explorer) — finding person assets,
  workflow states, and public revisions
- [Sites & content structure](id:admin-sites) — site roots the directory
  pages must sit under for full-site content lists
