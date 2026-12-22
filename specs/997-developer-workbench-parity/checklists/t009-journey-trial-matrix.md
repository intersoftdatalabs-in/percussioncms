# T009 — Journey-level trial matrix (spec 997 Developer Workbench parity)

**Status**: Draft (agent-drafted 2026-12-21, #8831). Human QA trials not yet
run; QA tracking issue not yet filed.
**Spec**: [spec.md](../spec.md) · **Gap matrix**: [gap-matrix.md](../contracts/gap-matrix.md)
**Parent**: [#1690](https://github.com/intersoftdatalabs-in/percussioncms/issues/1690)
**Baseline**: `docs/developer-module/workbench-functional-inventory.md` §14
(Primary user journeys) plus §§4–13 capability rows.

## Purpose

Define the **journey-level trial set** that gives every gap-matrix row its
human-QA evidence. Spec 997 rule: a row flips from **Partial** to **Present**
only when merged implementation is backed by **closed human QA** (agent merge
alone is insufficient, SC-002). These trials are end-to-end operator journeys
through the Developer shell — they complement, and do not replace, the
Vitest/Playwright implementation evidence already recorded per slice.

Every gap-matrix capability row maps to at least one trial below. T011
(closeout) stays gated until all trials pass, the matrix rows are updated to
**Present** with links to the results, and SC-001–SC-004 all hold.

## How to run a trial

### Environment

- Current `main` tip (record the commit SHA). Prefer a fresh H2 QA cell
  provisioned with `python docker/scripts/perc-devctl.py qa-up` (or the approved
  QA environment of the day); record the `TEST_CMS_URL` and cell name.
- Sign in as an **Admin** user. Run the role/permission checks with a
  **Designer** user (and a non-Developer user for the route gate) where the
  trial calls for it.
- Browser with the developer console open; capture `server.log` for the run.
- Leave the cell as found: clean up created objects (or restore saved values)
  and record any cleanup that could not be performed.

### Pass criteria (apply to every trial)

1. Every numbered step passes with the expected outcome; negative/error cases
   return a named error and preserve the stored data.
2. Zero JS console/page errors attributable to the run (assert/observe across
   the whole trial).
3. Zero new `server.log` `ERROR` / `FATAL` lines attributable to the run.
4. Evidence recorded in the results table: operator, date, commit SHA, cell,
   panels/screens exercised, negative/ACL cases, console/server.log status,
   screenshots or REST captures (absolute URLs when posted to GitHub),
   cleanup notes.
5. Any failed step is a **FAIL**: file a defect issue naming the trial and step
   (dedupe first), keep the matrix row **Partial**, and retest after the fix.
   Do not flip a row on a partial pass.

### Results recording

Record each trial result in the table at the bottom of this file (or the QA
tracking issue that links here). Evidence screenshots live under
`docs/ai-generated/proofs/` and are referenced by absolute GitHub URL in issues
and PRs.

## Trial set overview

| Trial | Theme | Inventory anchor | Primary surfaces |
|-------|-------|------------------|------------------|
| **T-A** | Journey A — New content type to usable model | §14 Journey A; §6 Content Design; §13 wizards | Content Types, Shared Fields, System Def, Problems, Developer shell |
| **T-B** | Journey B — Template for assembly | §14 Journey B; §7 Assembly Design | Slots, Templates, Display Formats, Problems |
| **T-C** | Journey C — CX search experience | §14 Journey C; §8 UI Elements | Display Formats, Searches, Views, Action Menus, Community Visibility |
| **T-D** | Journey D — Extension-backed field rule | §14 Journey D; §10.2 Extensions | Extensions, Content Types (field rules), Problems |
| **T-E** | Supporting navigators | §12 Navigators | File Explorer, Database Explorer, Object Sorter, Problems |
| **T-F** | Security and access | §9 Security Design; §5.4 ACL; §5.8 visibility; §5.9 preferences | Roles, Communities, Community Visibility, API Keys, Preferences |
| **T-G** | Workflow catalog | §4 Workflow catalog; §10.5 | Workflows (create/copy/detail sections), Content Types |
| **T-H** | System design and pipelines | §10 System Design; §11 XML Server / Data Pipeline | Server Configs, Application Files, Relationship Types, Sites, Extensions, Pipelines, Problems |
| **T-I** | Wizards and lifecycle cross-check | §13 Wizards | Per-object create/copy/rename/delete/import-export flows |

## T-A — Journey A: new content type to usable model

**Goal**: create a content type through the wizard and take it to a usable,
validated model with fields, rules, properties, templates, and runtime access.

1. Open Developer → Content Types (`/cm/app/developer/content-types`) and start
   the content-type create wizard; confirm the wizard's required fields and
   community/workflow selection.
2. Create a uniquely named content type (valid name) and confirm the catalog
   row and detail open. Negative: blank/invalid name is blocked with a named
   error and nothing is created; Cancel creates nothing.
3. Add local fields; pull shared fields and system-def fields into the content
   type. Confirm field lists, labels, and ordering read back after save.
4. Configure field controls/properties, validation, visibility, and item exits;
   verify a field rule expression (and apply-when where used) saves and reads
   back.
5. Configure content-type properties (default workflow, search, icon,
   description, enabled/hide-from-menu, allowed workflows/templates).
6. Associate a template with the content type and confirm the association reads
   back.
7. Set object ACL / community runtime access; verify the Designer vs Admin
   permission behavior and that a non-Admin write is rejected with 403 while
   data is preserved.
8. Save while holding the design lock, release the lock, and verify the catalog
   and detail show the saved state. Negative: concurrent lock conflict (409) and
   stale-lock save are rejected without overwriting; Cancel discards edits and
   releases the lock.
9. Open Problems, run **Re-scan**, and confirm the new content type produces no
   unexpected findings (or that any finding navigates to the object via **Open
   source** and explains the issue).
10. Clean up the created content type (or record why it was kept).

**Pass**: every step passes, lock/ACL/validation negatives preserve data, and
the content type round-trips through catalog, detail, and REST readback.

## T-B — Journey B: template for assembly

**Goal**: build a slot/template assembly end-to-end and make it usable for
content.

1. Create one or more slots (wizard), configure the content finder and allowed
   content types, and save under lock.
2. Create a shared template (wizard); confirm the template catalog row and
   detail open with its sections.
3. Edit the Velocity source; insert field/slot snippets; define bindings; save
   and confirm readback.
4. Attach slots to the template and associate content types. Negative: cancel
   on an unassign confirm keeps the mapping; assign/unassign failure (400/403/
   409) keeps the prior mapping.
5. Set publish/assembly options and template ACL/runtime visibility; confirm
   Designer vs Admin behavior.
6. Save/release lock; run Problems **Re-scan** and confirm the template/slot
   pair is clean (or navigate a finding to its source and resolve it).
7. Confirm the template/slot associations appear in the linked catalogs and
   read back after reload. Clean up created objects.

**Pass**: slot/template source, bindings, slot mappings, content-type
associations, publish options, and ACL all round-trip; negative paths preserve
state.

## T-C — Journey C: CX search experience

**Goal**: deliver a search/view experience through a menu entry and community
visibility.

1. Create a display format with columns; verify column order/removal and save/
   reload.
2. Create a standard search using field selection; verify the search reads back
   in the catalog and detail.
3. Create a view using the display format; verify the view readback.
4. Configure an action menu and a menu entry that invokes the search/view; verify
   the menu structure saves and reads back.
5. Assign community visibility for the created objects; verify the **Community
   Visibility** navigator lists them and its per-row **Open** button hands off
   to the peer catalog (auto-select + open, consume-once, missing-object notice
   for a deleted object).
6. Run Problems **Re-scan**; confirm no unexpected findings for the created
   objects.
7. Clean up created objects (or record why kept).

**Pass**: display format → search → view → menu entry → community visibility
chain completes and reads back; deep-link/Open hand-off works and is
consume-once.

## T-D — Journey D: extension-backed field rule

**Goal**: register an extension and bind it to a content-type field rule, then
prove the Problems panel reflects the result.

1. Open Developer → Extensions; register/inspect a Java extension in the
   correct category; configure init params, methods, and runtime params as
   applicable; save and confirm readback.
2. On a content type field, add a validation or transform rule referencing the
   registered extension; configure parameters/conditions; save under lock.
3. Confirm the saved field rule reads back on reload and the extension
   reference is intact.
4. Negative: an invalid/unknown extension reference or bad parameter surfaces a
   named error (or a Problems finding) without silently corrupting the field
   rule.
5. Run Problems **Re-scan**; confirm the content type is clean when valid and
   that a deliberately invalid rule surfaces a finding whose **Open source**
   navigates to the content type with the object selected; fix and re-scan.
6. Release the lock and clean up test edits.

**Pass**: extension registration and field-rule binding round-trip; Problems
detects and navigates invalid state and is clean after the fix.

## T-E — Supporting navigators

**Goal**: exercise all §12 supporting navigators, including their configured
empty/error states and limits.

1. **File Explorer**: with `fileExplorer.allowListedRoots` configured (and after
   restart), list roots (Present/Missing), browse folders with breadcrumb/Up,
   preview a text file, a binary file (binary notice + Download), a file above
   the 256 KiB preview cap (truncated notice), and an empty file. Negative:
   unsafe path (`..`, absolute, drive, backslash, `:`) is 400; unknown
   root/missing path/directory preview is 404; >64 MiB download is 413; non-Admin
   is 403.
2. **Database Explorer**: with `databaseExplorer.allowListedDatasources`
   configured (and after restart), list datasources (Repository/Datasource,
   Available), open a datasource to list tables/views (system schemas and
   `BIN$` tables hidden), open a table to inspect columns/PK/nullability, and
   load row previews at 10/25/50/100 rows (NULL rendering, bounded cells).
   Negative: unsafe id/name/schema or invalid limit is 400; unavailable
   datasource/unknown table is 404; non-Admin is 403.
3. **Object Sorter**: for Content Types, Templates, Slots, Keywords, and
   Workflows, exercise all sort modes and custom order (Move up/down boundaries
   disabled); reload and sign in from a second browser/session to confirm the
   per-user preference persists; verify switching catalogs does not alter
   another catalog's saved order; verify Content Types catalog uses the saved
   order. Negative: simulate a failed preference save and confirm the chosen
   order stays on screen with an error.
4. **Problems**: verify initial live scan, severity/object-type filters applied
   only on **Re-scan**, Error-first sorting, empty state, error state keeping
   filters/Re-scan mounted, and **Open source** navigation (including missing
   object notice and `?object=` deep link).
5. Confirm the Developer shell's center-pane navigation and detail-rail
   auto-collapse for these sections.

**Pass**: each navigator completes its happy path and configured limits/negative
paths; no raw filesystem paths, JDBC URLs, or credentials appear in UI or error
responses.

## T-F — Security and access

**Goal**: prove the Security bucket and permission boundaries.

1. **Roles**: create/rename/delete a role, edit description/homepage, and
   confirm confirm/cancel behavior; verify Designer vs Admin visibility.
2. **Communities**: create/rename/delete a community, edit description, and
   confirm cancel/negative paths; verify community visibility behavior.
3. **Object ACL**: set and read back object ACLs (including default ACL
   template preference in Developer Preferences); verify persistence across
   reload and reset behavior.
4. **API Keys**: as Admin, register a key with a least-privilege preset, edit
   scopes to a custom set (labelled Custom), save/reset, and revoke with the
   confirm dialog (Cancel sends no request; Delete removes only after 204).
   Negative: blank/unsafe name rejected client-side; unknown scope/name mismatch
   is 400; unregistered key is 404; non-Admin load/save/delete is 403.
5. **Community Visibility**: verify the navigator load, object rows, and Open
   hand-off for each mapped type.
6. **Route/role gate**: a user without Admin/Designer is redirected from
   `/cm/app/developer` to `/home`; a Designer sees Admin-only endpoints fail
   with 403 rather than silently succeeding.

**Pass**: all Security surfaces round-trip, confirmation dialogs are no-ops on
cancel, and non-Admin callers receive 403 with no data mutation.

## T-G — Workflow catalog

**Goal**: prove workflow create/copy/edit parity for the design-time catalog.

1. Create a workflow through the create wizard (or copy an existing workflow);
   confirm the catalog row and detail.
2. Edit general/metadata/description and rename; verify catalog/readback and
   confirm the rename does not break references.
3. Edit steps and transitions, step roles/assignment/notify/inbox/aging, and
   graph metadata; save under lock and confirm readback. Negative: lock conflict
   and invalid inputs preserve prior state.
4. Associate content types; verify the association reads back on the content
   type and workflow views.
5. Run Problems **Re-scan** and confirm workflow findings (if any) navigate via
   **Open source**.
6. Release lock; clean up created/copied workflows.

**Pass**: workflow create/copy/detail edits round-trip; full graph design remains
Workbench-side per inventory §2.1 and is not required here.

## T-H — System design and pipelines

**Goal**: prove System Design surfaces and the pipeline engine journey.

1. **Server Configs**: open an allow-listed config, Edit → lock, change content,
   Save → lock released, read back; Cancel discards and releases; 409 conflict
   with another session shows conflict/Retry; Designer Edit/Save is 403; unknown
   key is 404.
2. **Application Files**: browse an application's files, open a text file, edit/
   save under lock, open/download a binary file and replace it, create a folder,
   rename/move, and delete with confirm/cancel; negative paths (unsafe path,
   unknown app/path, 403) behave as documented.
3. **Relationship Types**, **Sites**, **Extensions**: browse catalogs and
   create/edit representative objects; confirm readback and Problems behavior.
4. **Pipelines**: create/open a pipeline application; edit design sections,
   start/stop, view IR/OpenAPI, execute (bounded/safe), inspect validation and
   diagnostics; verify pipeline Problems (including a no-datasets finding) and
   datasource-backed pickers using the Database Explorer allow-list.
5. Confirm Problems findings for system/pipeline objects navigate to the
   correct peer section.

**Pass**: Server Configs/Application Files lock/save/cancel semantics hold;
Pipelines journey completes with clean console/server.log and no unexpected
Problems.

## T-I — Wizards and lifecycle cross-check

**Goal**: verify §13 create flows and lifecycle actions across catalogs.

1. Exercise create flows for the wizards listed in inventory §13 (content type,
   shared def file, keyword, locale, slot, template/variant, item filter,
   community, display format, search, view, action menu/entry, relationship
   type, extension registration, XML application) using valid names; confirm
   each opens its editor or catalog row after Finish.
2. Exercise content-type and template import/export wizard flows (export
   download and import upload).
3. For each created object, exercise rename/copy/delete where the catalog
   supports it, including confirm/cancel no-op behavior and negative cases
   (duplicate/invalid name, 409/403/404).
4. Clean up created objects.

**Pass**: every wizard in scope creates or imports its object and opens the
expected editor/catalog state; cancel/no-op paths write nothing.

## Traceability — gap-matrix rows to trials

| Gap-matrix capability row | Covered by | Flip-to-Present evidence |
|---------------------------|------------|--------------------------|
| Content Design: types/fields/searchable/required (§6) | T-A, T-D, T-I | T-A + T-D results, screenshots, REST readbacks |
| Assembly Design: templates/slots/display formats (§7) | T-B, T-C, T-I | T-B + T-C results |
| UI Elements: menus/searches/views (§8) | T-C, T-I | T-C results |
| Security: roles/users/communities/ACLs (§9) | T-F, T-A (ACL), T-C (visibility) | T-F results + ACL/visibility steps in T-A/T-C |
| Workflow catalog: transitions/steps/aging/inbox (§4) | T-G, T-I | T-G results |
| System Design objects (§10) | T-D (Extensions), T-H, T-I | T-D + T-H results |
| XML Server / Data Pipeline (§11) | T-H | T-H pipeline steps + results |
| Navigators: sites/folders/communities (§12) | T-E | T-E results |
| Wizards: create flows (§13) | T-A, T-B, T-C, T-G, T-I | Wizard steps across trials + T-I |
| Primary journeys end-to-end (§14) | T-A, T-B, T-C, T-D | Journey trial results |

## Closeout rules

- A matrix row flips to **Present** only after every trial mapped to it records
  **PASS** with evidence links and the QA owner signs off; otherwise it stays
  **Partial**.
- Any FAIL files a defect issue (dedupe against open issues first) naming the
  trial/step and evidence; fix, retest, then flip.
- **T011** (closeout note) remains gated on this trial set: it is recorded only
  when SC-001–SC-004 all hold (matrix 100% Present, #1690 slice table 100%
  done/verified, QA results linked).
- Out of scope for these trials: full workflow graph design (Workbench-side per
  inventory §2.1), Package Manager/deployer parity, server admin/runtime ops,
  and pixel-perfect Eclipse recreation (spec §Out of scope).

## Results

| Trial | Operator | Date | Commit | Cell | Result | Evidence | Defects |
|-------|----------|------|--------|------|--------|----------|---------|
| T-A | _pending_ | | | | | | |
| T-B | _pending_ | | | | | | |
| T-C | _pending_ | | | | | | |
| T-D | _pending_ | | | | | | |
| T-E | _pending_ | | | | | | |
| T-F | _pending_ | | | | | | |
| T-G | _pending_ | | | | | | |
| T-H | _pending_ | | | | | | |
| T-I | _pending_ | | | | | | |
