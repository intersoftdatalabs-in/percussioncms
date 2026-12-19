---
id: admin-developer-workflows
title: Developer Workflows
description: Browse workflow definitions, create / copy / rename / update / delete workflows, set notify, inbox, and ad-hoc type on a step role, set how many approvals a regular transition requires, mark one transition as the default from its step, assign a registered IPSWorkflowAction extension to a regular or aging transition, add or delete one repeated or system-field aging transition, change the date column on one system-field aging transition, manage notification definitions and attach them to transitions, and edit allowed content types from Developer Workflows chrome
version: "8.2"
order: 46
tags: [admin, developer, workflows]
---

# Developer Workflows

**Developer → Workflows** lists stepped workflow definitions (name, default flag,
description, staging roles, and steps). Open a row to inspect steps and to edit
**Allowed content types** for that workflow (SY-06). Admins can also **create**,
**copy** (steps and transitions included), **rename** one custom workflow,
**edit** the description, and **delete** a workflow from the catalog. The new,
copied, or renamed row opens and lists on the catalog. A copy or rename name
that already exists is rejected and does not overwrite.

**Developer → Workflows** detail shows a step list and a graph of states and transitions
(`GET .../workflows/{id}/graph`). On a **custom** workflow an Admin can
**add or update one transition** between existing steps, **add one absolute

## Editor tabs

Opening a workflow opens a Workbench-style multi-tab editor with a sticky
header, sticky **Edit / Save / Cancel** toolbar with an interactive lock-status
icon (hover for lock user and time, click for a toast with lock user, lock
time, and last-save timestamp), and five tabs:

- **Graph** (default) — interactive state/transition graph, transition editor, transition action picker, approvals, and aging transitions.
- **Notifications** — notification definitions (subject, body, description) and the notification assignment for one regular transition.
- **Steps** — workflow steps table and step role assignments (notify, inbox, ad-hoc).
- **General** — default workflow flag, description, rename, delete, **Allowed content types**, and design gaps.
- **Security** — Object ACL permissions for the workflow (backed by the workflow graph GUID).
aging transition** (interval in minutes), **add one repeated aging
transition** (interval in minutes), **add one system-field aging
transition**, **change that absolute minute interval**, **change the date
column on one system-field aging transition**, **delete one
absolute, repeated, or system-field aging transition**, **delete one regular
transition**, or **delete one step** that no transition still uses. An Admin can also set
Reader or Assignee on a role already assigned to a step, turn **notify** on
or off for one role already on a step, turn **inbox** on or off for one
Reader or Assignee already on a step, set the **ad-hoc type** (disabled,
enabled, or anonymous) on one Reader or Assignee already on a step, add one
existing workflow role onto a step, and remove one Reader or Assignee role
from a step. An Admin can set how many approvals one regular transition
requires, can mark one regular transition as the default from its step, and can
assign a registered `IPSWorkflowAction` extension (or None) to a regular or
aging transition.
Writes on packaged workflows stay outside this chrome.
The graph badge says **Packaged workflow** for Default Workflow, Simple
Workflow, Local Content, and any workflow the server marks as the default;
other workflows show **Custom workflow**. Missing workflows (`404`) and
non-Admin callers (`403`) surface as section alerts — not a blank success body.

## Readback

The catalog table is a thin read: it lists name, description, and the
default flag from `GET /services/workflowmanagement/workflows/metadata`
(`{"Workflow":[...]}`) and carries no step, transition, or role payload;
the **Steps** cell shows a count only when the payload includes steps,
otherwise **—**. Opening a row loads the detail from
`GET /services/workflowmanagement/workflows/{name}` and shows the title,
default flag, the step list (state, permissions, roles, transitions), and
the state graph from `GET /services/workflows/{idOrName}/graph`. The
thin-read detail payload carries no stored description (the description
editor is present but empty), so the catalog row is the description
readback. Packaged workflows (for example `Default Workflow`) read back
with zero writes: the row renders from the thin list and the detail
renders steps without creating, renaming, or deleting anything.

## Filter the catalog

Type in **Filter catalog** to narrow the rows by workflow name or
description. Filtering is client-side: it never calls the server and never
changes catalog data. A query with no matches shows "No workflows match the
current filter"; clearing the box restores the full list.

## Product path — browse steps (read-only)

1. Sign in as **Admin**.
2. Open **Developer → Workflows**, or deep-link
   `spa.jsp?entry=developer&section=workflows`.
3. Open a workflow row (for example **Simple Workflow**).
4. Under **Steps**, confirm each state is listed. Transition names appear in
   the **Transitions** column when the REST payload includes
   `stepRoles[].roleTransitions` (Workbench-style `transitionPermission`).
5. If the workflow has no steps, the section shows **None** (not an empty
   success table). Load errors (`403` / `404`) appear in the detail alert.

This is a catalog preview of steps. Adding or renaming steps remains on the
detail form for custom workflows. Adding or updating one transition between
existing steps, deleting one existing transition, or deleting a step that no
longer has transitions, is on the graph (see below).

## Product path — step publishing eligibility, description & sort order (#8401)

Each workflow step carries three stored properties that decide how its content
is treated at publish time and how the step is labelled and ordered:

| Property | Code | Meaning |
|----------|------|---------|
| Publishing eligibility (`contentValidValue`) | `y` | **Public** — content in this step is publishable |
| | `n` | **Draft** — content stays draft (not publishable) |
| | `i` | **Ignore** — publishing ignores content in this step |
| | `u` | **Unpublish** — content in this step is unpublished |
| | `x` | **Archive** — content in this step is archived |
| Step description | — | Free-text description shown in the Steps table |
| Sort order | — | Whole number (`>= 0`) controlling step order |

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a **custom** workflow (not Default
   Workflow, Simple Workflow, or Local Content, and not the system default).
3. Under **Steps**, the table shows each step's **Description**, **Publishing
   eligibility**, and **Sort order** alongside permissions, roles, and
   transitions.
4. Click **Edit** on a step (or fill the editor to add a step), set
   **Publishing eligibility**, **Step description**, and **Sort order**, and
   click **Save step**. The row shows the new values only after the server
   accepts the save; reopening the workflow shows the same values.
5. An eligibility code outside `y`/`n`/`i`/`u`/`x` (including a blank code) and
   a negative or fractional sort order are rejected with `400` and are not
   saved. Packaged workflows do not show editable step fields (`403` on the
   API). A missing workflow or step is `404`.
6. Omitting a field leaves the stored value unchanged on update. On create, an
   omitted eligibility defaults to `n` (Draft), an omitted description defaults
   to the step name, and an omitted sort order uses the editor's insertion
   order. An empty description on update clears the stored description. The
   eligibility, description, and sort order writes themselves do not move
   transitions. Note this is the same step PUT used for renaming: when the
   body's `name` differs from the path step the step is renamed, and assigned
   roles are replaced from `roleNames` (an omitted or empty `roleNames` defaults
   to the Admin role).

The public calls are `POST /services/workflows/{idOrName}/steps` and
`PUT /services/workflows/{idOrName}/steps/{stepName}` with a `WorkflowStepWrite`
body (`name`, optional `afterStep` and `roleNames`, and optional
`contentValidValue`, `description`, and `sortOrder`). `GET
/services/workflows/{idOrName}/graph` returns the same three properties on each
graph node (`description`, `contentValidValue`, `sortOrder`).

## Product path — Admin Workflow step properties (#8544)

The same three step properties are available in the administration UI:

1. Sign in as **Admin** and open **Admin → Workflow** (or deep-link
   `spa.jsp?entry=admin&section=workflows`).
2. Create a workflow or click **Edit** on an existing workflow. The Steps
   table shows each step's **Description**, **Publishing eligibility**
   (label and code, for example `Public (y)`), and **Sort order** alongside
   its assigned roles.
3. Click **Edit** on a step (or **Add New Step**) and set **Step
   description**, **Publishing eligibility** (`Public`, `Draft`, `Ignore`,
   `Unpublish`, or `Archive`), and **Sort order**. A sort order that is
   negative or fractional is rejected in the dialog and the step is not
   saved.
4. Click **Save** on the workflow. The workflow and its steps persist
   together; reopening the workflow shows the same description, eligibility,
   and sort order values. Deleting a step in the editor and saving removes
   that step; moving steps with the up/down arrows changes their order in
   the editor list.

## Product path — browse the graph

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a workflow (for example **Simple
   Workflow**).
3. Under **Graph**, confirm each state is a node and each transition is an
   edge (`from — label → to`).
4. Confirm the badge: **Packaged workflow** for stock/default workflows,
   **Custom workflow** otherwise.
5. If the workflow has no states, the section shows **No states in this
   workflow graph** (not a blank success). Load errors (`403` / `404`) appear
   in the graph alert.

## Product path — add or update a transition (slice 31)

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a **custom** workflow (not Default
   Workflow, Simple Workflow, or Local Content, and not the system default).
3. Under **Graph**, choose **From step**, enter a **Transition label**, choose
   **To step**, and click **Add transition**. Both steps must already exist.
   The new edge appears (`from — label → to`). Reopening the workflow shows
   the same edge.
4. Click **Edit transition** on that edge, change the label and/or **To
   step**, and click **Save transition**. The previous edge is gone and the
   updated edge remains after reload. **Cancel** does not call the server.
5. The source step does not move. This does not create or delete steps, and
   it does not edit role assignment or aging intervals.
6. Packaged workflows do not show the form (`403` on the API). A missing
   workflow or step is `404`. A blank or invalid label, or a label that
   matches more than one edge without `to` on update, is `400`. An edge that
   already uses that from / label / to is `409`. Non-Admin callers receive
   `403`.

The public calls are `POST /services/workflows/{idOrName}/transitions` with a
`WorkflowTransitionWrite` body (`from`, `to`, `label`) and
`PUT /services/workflows/{idOrName}/transitions?from={step}&label={label}&to={step}`
with a `WorkflowTransitionWrite` body (`label` and `to` are the new values).

## Product path — add an absolute aging transition (slice 57)

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a **custom** workflow (not Default
   Workflow, Simple Workflow, or Local Content, and not the system default).
3. Under **Graph**, in **Aging transitions**, choose **Aging from step**,
   choose **Aging to step** (both steps must already exist), enter a positive
   **Interval (minutes)**, and click **Add aging transition**.
4. The new row appears only after the server accepts it
   (`from — Aging {minutes} → to`, with the minute count). Reopening the
   workflow shows the same row. **Cancel** clears the draft and does not call
   the server.
5. A blank destination or a blank, zero, or negative interval is rejected in
   the form and does not show a saved notice. Packaged workflows do not show
   the form (`403` on the API). A missing workflow or step is `404`. An
   absolute aging transition that already uses that from, to, and interval is
   `409`. HTTP `400`, `403`, and `409` do not show the saved notice.
6. This does not create steps, change an existing aging interval, delete an
   aging transition, or assign roles. Comment required does not apply to
   aging transitions.

The public call is `POST /services/workflows/{idOrName}/aging-transitions`
with a `WorkflowAgingTransitionWrite` body (`from`, `to`, and a positive
`intervalMinutes`). Omit `type`, or send `ABSOLUTE`, for this absolute create.
The interval unit is minutes.

## Product path — add one repeated aging transition (slice 75)

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a **custom** workflow (not Default
   Workflow, Simple Workflow, or Local Content, and not the system default).
3. Under **Graph**, in **Add repeated aging transition**, choose the same
   **Aging from step** and **Aging to step** fields (both steps must already
   exist), enter a positive **Interval (minutes)**, and click **Add repeated
   aging transition**. This is not the absolute **Add aging transition**
   button.
4. The repeated row appears only after the server accepts it
   (`from — Repeated aging {minutes} → to`, marked repeated). An absolute
   aging row that was already on the graph stays, including when it uses the
   same steps and the same minute count. Reopening the workflow shows the
   same repeated row. **Cancel** clears the draft and does not call the
   server.
5. A blank destination or a blank, zero, or negative interval is rejected in
   the form and does not show a saved notice. Packaged workflows do not show
   the form (`403` on the API). A missing workflow or step is `404`. A
   repeated aging transition that already uses that from, to, and interval is
   `409`. Any type other than omitted, `ABSOLUTE`, `REPEATED`, or
   `SYSTEM_FIELD` is `400` and is not saved. HTTP `400`, `403`, and `409` do
   not show the saved notice and do not add the repeated row.
6. This does not create steps or assign roles. Comment required does not
   apply. **Change interval** on the repeated row is a separate action and
   does not change an absolute row. **Delete aging transition** on the
   repeated row is a separate action and does not remove an absolute row.

The public call is the same
`POST /services/workflows/{idOrName}/aging-transitions` resource, with a
`WorkflowAgingTransitionWrite` body (`from`, `to`, a positive
`intervalMinutes`, and `type` `REPEATED`). There is no second URL.

## Product path — add one system-field aging transition (slice 76)

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a **custom** workflow (not Default
   Workflow, Simple Workflow, or Local Content, and not the system default).
3. Under **Graph**, in **Add system-field aging transition**, choose **Aging
   from step** and **Aging to step** (both steps must already exist), choose
   one **System field** (`CONTENTSTARTDATE`, `CONTENTEXPIRYDATE`, or
   `REMINDERDATE`), and click **Add system-field aging transition**. This is
   not the absolute **Add aging transition** button and not **Add repeated
   aging transition**.
4. The system-field row appears only after the server accepts it
   (`from — System field aging {field} → to`, marked system field). Absolute
   and repeated aging rows that were already on the graph stay, including
   when they use the same steps. Reopening the workflow shows the same
   system-field row. **Cancel** clears the draft and does not call the
   server.
5. A blank destination or a blank system field is rejected in the form and
   does not show a saved notice. An unknown system field is `400` and is not
   saved. Packaged workflows do not show the form (`403` on the API). A
   missing workflow or step is `404`. A system-field aging transition that
   already uses that from, to, and system field is `409`. HTTP `400`, `403`,
   and `409` do not show the saved notice and do not add the system-field
   row.
6. This does not create steps, change an absolute or repeated interval, or
   assign roles. Comment required does not apply. **Change interval** stays
   off system-field rows. **Change date column** on the system-field row is a
   separate action. **Delete aging transition** on the system-field row
   is a separate action and does not remove absolute or repeated rows.

The public call is the same
`POST /services/workflows/{idOrName}/aging-transitions` resource, with a
`WorkflowAgingTransitionWrite` body (`from`, `to`, `type` `SYSTEM_FIELD`, and
`systemField`). Do not send a minute interval. There is no second URL.

## Product path — change an absolute aging interval (slice 58)

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a **custom** workflow that already
   has an absolute aging transition.
3. Under **Graph**, in **Aging transitions**, click **Change interval** on
   that row, enter a different positive **New interval (minutes)**, and click
   **Save interval**.
4. The row shows the new minute count (`from — Aging {minutes} → to`, and the
   minute count) only after the server accepts it. Reopening the workflow
   shows the same new interval. **Cancel** closes the editor and does not
   call the server. The destination step and the aging type do not change.
5. A blank, zero, negative, or unchanged interval is rejected in the form and
   does not show a saved notice. Packaged workflows do not show **Change
   interval** (`403` on the API). A missing workflow, step, or absolute aging
   edge is `404`. An absolute aging transition that already uses that from,
   to, and new interval is `409`. HTTP `400`, `403`, and `409` leave the
   previous minutes on the row.
6. This does not add or delete an aging transition, move the destination
   step, change repeated or system-field aging, or assign roles.

The public call is `PUT /services/workflows/{idOrName}/aging-transitions/interval`
with a `WorkflowAgingIntervalWrite` body (`from`, `to`, the current
`intervalMinutes`, and a different positive `newIntervalMinutes`). Omit
`type`, or send `ABSOLUTE`.

## Product path — change a repeated aging interval (slice 78)

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a **custom** workflow that already
   has a repeated aging transition.
3. Under **Graph**, in **Aging transitions**, click **Change interval** on
   that repeated row (not on an absolute row that uses the same steps and the
   same current minutes, and not on a system-field row). Enter a different
   positive **New interval (minutes)**, and click **Save interval**.
4. The repeated row shows the new minute count
   (`from — Repeated aging {minutes} → to`, marked repeated) only after the
   server accepts it. An absolute aging row that shares the old from, to, and
   interval stays at the old minutes. Reopening the workflow shows the same
   new repeated interval. **Cancel** closes the editor and does not call the
   server. The destination step and the aging type do not change.
5. A blank, zero, negative, or unchanged interval is rejected in the form and
   does not show a saved notice. Packaged workflows do not show **Change
   interval** (`403` on the API). A missing workflow, step, or repeated aging
   edge is `404`, including when the only edge at that interval is absolute.
   A repeated aging transition that already uses that from, to, and new
   interval is `409`. An absolute edge that already uses the new interval is
   not a conflict. `SYSTEM_FIELD` or any other type is `400` and is not
   written. HTTP `400`, `403`, and `409` leave the previous minutes on both
   the repeated row and the absolute row.
6. This does not add or delete an aging transition, move the destination
   step, change an absolute or system-field aging interval, or assign roles.

The public call is the same
`PUT /services/workflows/{idOrName}/aging-transitions/interval` resource, with
a `WorkflowAgingIntervalWrite` body (`from`, `to`, the current
`intervalMinutes`, a different positive `newIntervalMinutes`, and `type`
`REPEATED`). There is no second URL.

## Product path — change the date column on one system-field aging transition (slice 79)

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a **custom** workflow that already
   has a system-field aging transition.
3. Under **Graph**, in **Aging transitions**, click **Change date column** on
   that system-field row (not **Change interval**, which stays on absolute and
   repeated rows). Choose a different **New system field**
   (`CONTENTSTARTDATE`, `CONTENTEXPIRYDATE`, or `REMINDERDATE`) and click
   **Save date column**.
4. The row shows the new column
   (`from — System field aging {field} → to`, marked system field) only after
   the server accepts it. Absolute and repeated aging rows stay, including an
   absolute row whose interval is 1 minute. Another system-field row on the
   same steps stays. Reopening the workflow shows the same new column.
   **Cancel** closes the editor and does not call the server. The destination
   step and the aging type do not change.
5. A blank column or the same column is rejected in the form and does not
   show a saved notice. A column outside that set is `400` and is not
   written. Packaged workflows do not show **Change date column** (`403` on
   the API). A missing workflow, step, or system-field edge is `404`. A
   system-field aging transition that already uses that from, to, and new
   column is `409`. HTTP `400`, `403`, and `409` leave the previous column
   on the row. Absolute and repeated rows stay.
6. This does not add or delete an aging transition, move the destination
   step, change an absolute or repeated interval, or assign roles.

The public call is
`PUT /services/workflows/{idOrName}/aging-transitions/system-field` with a
`WorkflowAgingSystemFieldWrite` body (`from`, `to`, the current
`systemField`, and a different `newSystemField`). This is not
`PUT .../aging-transitions/interval`.

## Product path — delete an absolute aging transition (slice 59)

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a **custom** workflow that already
   has an absolute aging transition.
3. Under **Graph**, in **Aging transitions**, click **Delete aging
   transition** on that row.
4. **Cancel** closes the dialog and does not call the server. The row stays.
5. Confirm in the in-app dialog. The aging row disappears only after the
   server accepts the delete. Reopening the workflow shows the same row gone.
   A regular transition on the same steps stays, including its **Delete
   transition** action.
6. Packaged workflows do not show **Delete aging transition** (`403` on the
   API). A blank step or a non-positive interval is `400`. A missing workflow,
   step, or absolute aging edge is `404`. A repeated or system-field aging
   transition that uses the same interval is `409` and is not deleted. HTTP
   `400`, `403`, and `409` do not show the deleted notice.
7. This does not delete steps, remove a regular transition, change an aging
   interval, or assign roles.

The public call is
`DELETE /services/workflows/{idOrName}/aging-transitions?from={step}&to={step}&intervalMinutes={minutes}`.
Omit `type`, or send `ABSOLUTE`. Sending `type` `REPEATED` or `SYSTEM_FIELD`
is a different delete; see the next aging delete path.

## Product path — delete one repeated or system-field aging transition (slice 77)

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a **custom** workflow that already
   has a repeated or system-field aging transition.
3. Under **Graph**, in **Aging transitions**, click **Delete aging
   transition** on that repeated or system-field row. **Change interval** is
   on absolute and repeated rows, not on system-field rows. **Change date
   column** is on system-field rows.
4. **Cancel** closes the dialog and does not call the server. The row stays.
   An absolute aging row on the same steps stays.
5. Confirm in the in-app dialog. The repeated or system-field row disappears
   only after the server accepts the delete. Reopening the workflow shows
   that row gone. An absolute aging row that uses the same from, to, and
   interval stays. A repeated row stays when a system-field row is deleted,
   and the other system-field rows stay. A regular transition on the same
   steps stays.
6. Packaged workflows do not show **Delete aging transition** (`403` on the
   API). A blank step, an unknown type, a non-positive repeated interval, or
   a blank or unknown system field is `400`. A missing workflow, step, or
   aging edge of that type is `404`. Asking to delete a repeated edge when
   the only match at that interval is absolute or system-field is `409` and
   does not delete the absolute row. HTTP `400`, `403`, and `409` do not
   show the deleted notice and leave the previous row in place.
7. This does not delete steps, remove a regular transition, change an aging
   interval, or delete an absolute aging transition. Omitting `type` is still
   the absolute delete.

The public call is the same
`DELETE /services/workflows/{idOrName}/aging-transitions` resource. A repeated
delete adds `type=REPEATED` and keeps `intervalMinutes`. A system-field
delete adds `type=SYSTEM_FIELD` and `systemField` (`CONTENTSTARTDATE`,
`CONTENTEXPIRYDATE`, or `REMINDERDATE`) and does not send a minute interval.

## Product path — assign the transition action (IPSWorkflowAction) (#8178)

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a **custom** workflow.
3. Under **Graph**, each regular edge and each aging row shows **Transition
   action** and the assigned extension FQN, or **None** when unassigned.
4. Click **Set action** on a regular or aging transition, choose a registered
   workflow action from the picker (the graph payload's `transitionActions`
   list comes from registered `IPSWorkflowAction` extensions), and click
   **Save action**. Choose **None** to clear the stored action.
5. The edge shows the new action only after the server accepts it. Reopening
   the workflow shows the same action. **Cancel** closes the editor and does
   not call the server. The transition label, destination, flags, role
   restriction, and every other edge stay as they were.
6. Packaged workflows show the stored action and hide **Set action** (`403`
   on the API). A blank step or label, an ambiguous label, or a value that is
   not a registered `IPSWorkflowAction` extension FQN (and not blank/None) is
   `400`. A missing workflow, step, or transition is `404`. HTTP `400`,
   `403`, and `404` leave the previous action on the edge.
7. This does not create or delete the transition, change its label or
   destination, set comment required or approvals, mark it default, restrict
   roles, or edit aging intervals or date columns.

The public call is
`PUT /services/workflows/{idOrName}/transitions/action?from={step}&label={label}&to={step}`
with a `WorkflowTransitionAction` body (`transitionAction`; blank clears).
Create and update transition bodies (`WorkflowTransitionWrite`) and the aging
create body (`WorkflowAgingTransitionWrite`) also accept optional
`transitionAction`.

## Product path — comment required on a transition (slice 38)

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a **custom** workflow.
3. Under **Graph**, check **Comment required** on one edge.
4. The graph reloads with that edge still checked. Clearing the box makes the
   comment optional again.
5. When the flag is set, the Content Editor and Explorer transition dialogs
   block submit until the comment is not blank. Those dialogs read the flag
   from the item's allowed transitions, not from a hard-coded trigger name.
6. Packaged workflows do not show the checkbox (`403` on the API). Aging
   transitions cannot store the flag (`400`). A missing transition is `404`.

## Product path — approvals required on a transition (slice 70)

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a **custom** workflow.
3. Under **Graph**, each regular edge shows **Approvals required** and the
   stored count. Aging rows do not show a count.
4. Click **Set approvals**, enter a different non-negative whole number
   (zero is allowed), and click **Save approvals**.
5. The edge shows the new count only after the server accepts it. Reopening
   the workflow shows the same count. **Cancel** closes the editor and does
   not call the server. The label, destination, comment-required flag, and
   every other edge stay as they were.
6. A blank, negative, fractional, or unchanged count is rejected in the form
   and does not show a saved notice. Packaged workflows show the stored count
   and hide **Set approvals** (`403` on the API). A missing workflow, step, or
   transition is `404`. A stored negative count means each-role approval and
   is `409`; that count is not overwritten. HTTP `400`, `403`, and `409` leave
   the previous count on the edge.
7. This does not create or delete the transition, change the default
   transition, or edit aging.

The public call is
`PUT /services/workflows/{idOrName}/transitions/approvals-required?from={step}&label={label}&to={step}`
with a `WorkflowTransitionApprovals` body (`approvalsRequired`).

## Product path — mark one transition as the default (slice 71)

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a **custom** workflow.
3. Under **Graph**, each regular edge shows whether it is the **Default**
   from its step. Aging rows do not.
4. On a transition that is not the default, click **Make default**, then
   **Save default**.
5. That edge shows **Default** only after the server accepts it. The previous
   default from the same step no longer shows **Default**. Reopening the
   workflow shows the same choice. **Cancel** closes the confirmation and
   does not call the server. The label, destination, comment-required flag,
   approval count, and defaults on other steps stay as they were.
6. Packaged workflows show the stored flag and hide **Make default** (`403`
   on the API). A missing workflow, step, or transition is `404`. A blank
   step or label, an ambiguous label, a transition that is already the only
   default, or an aging transition is `400`. Sending `false` for the current
   default is `409` and does not clear it. HTTP `400`, `403`, and `409` leave
   the previous default on the edge.
7. This does not create or delete the transition, change how many approvals
   it requires, or edit aging.

The public call is
`PUT /services/workflows/{idOrName}/transitions/default?from={step}&label={label}&to={step}`
with a `WorkflowTransitionDefault` body (`defaultTransition`: `true`).

## Product path — restrict one transition to a single role (slice 72)

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a **custom** workflow.
3. Under **Graph**, each regular edge that still allows every role shows
   **All roles**. Aging rows do not.
4. On that edge, click **Restrict to one role**, choose one role that already
   exists on the workflow, then click **Save role**.
5. The edge shows that role name, and not **All roles**, only after the server
   accepts it. Reopening the workflow shows the same role. **Cancel** closes
   the editor and does not call the server. The label, destination,
   comment-required flag, approval count, default flag, and every other edge
   stay as they were.
6. Packaged workflows show the stored flag and hide **Restrict to one role**
   (`403` on the API). A missing workflow, step, transition, or role is `404`.
   A blank step, label, or role, an ambiguous label, or an aging transition is
   `400`. A transition that is already restricted, or the allow-all marker
   `*ALL*` used as the role name, is `409` and does not change the stored
   list. HTTP `400`, `403`, and `409` leave **All roles** in place when the
   transition still allows every role.
7. This does not add a second allowed role, clear the restriction back to
   every role, assign the role to a step, or edit notify, inbox, or ad-hoc
   type.

The public call is
`PUT /services/workflows/{idOrName}/transitions/allowed-role?from={step}&label={label}&to={step}`
with a `WorkflowTransitionAllowedRole` body (`roleName`).

## Product path — add one more role allowed to fire a transition (slice 73)

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a **custom** workflow.
3. Restrict one regular transition to a single role first (see the previous
   section). The edge lists that role and does not say **All roles**.
4. On that edge, click **Add a role**, choose one other role that already
   exists on the workflow and is not already allowed to fire the transition,
   then click **Add role**.
5. The edge lists both roles, and still does not say **All roles**, only after
   the server accepts the add. Reopening the workflow shows the same two
   roles. **Cancel** closes the editor and does not call the server. The
   label, destination, comment-required flag, approval count, default flag,
   and every other edge stay as they were. The transition stays restricted.
6. Packaged workflows hide **Add a role** (`403` on the API). A missing
   workflow, step, transition, or role is `404`. A blank step, label, or role,
   an ambiguous label, or an aging transition is `400`. A transition that
   still allows every role, a role that is already on the list, or the
   allow-all marker `*ALL*` used as the role name is `409` and does not change
   the stored list. HTTP `400`, `403`, and `409` leave the previous role list
   in place.
7. This does not perform the first restriction, clear the list so every role
   may fire the transition, assign the role to a step, or edit notify, inbox,
   or ad-hoc type.

The public call is
`POST /services/workflows/{idOrName}/transitions/allowed-roles?from={step}&label={label}&to={step}`
with a `WorkflowTransitionAllowedRole` body (`roleName`).

## Product path — allow every role to fire a transition again (slice 74)

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a **custom** workflow.
3. Restrict one regular transition, and add further roles if you need more
   than one (see the previous sections). The edge lists those roles and does
   not say **All roles**.
4. On that edge, click **Allow every role**, then click **Allow every role**
   again to confirm.
5. The edge says **All roles**, and no longer lists a single role or the
   previous role list, only after the server accepts the clear. Reopening the
   workflow shows **All roles** on that edge. **Cancel** closes the confirm
   and does not call the server. The label, destination, comment-required
   flag, approval count, default flag, and every other edge stay as they
   were. A sibling transition that is still restricted keeps its role list.
6. Packaged workflows hide **Allow every role** (`403` on the API). A missing
   workflow, step, or transition is `404`. A blank step or label, an
   ambiguous label, or an aging transition is `400`. A transition that
   already allows every role is `409` and does not change the stored list.
   HTTP `400`, `403`, and `409` leave the previous role list in place.
7. This does not perform the first restriction, add a role, assign a role to
   a step, or edit notify, inbox, or ad-hoc type.

The public call is
`DELETE /services/workflows/{idOrName}/transitions/allowed-roles?from={step}&label={label}&to={step}`
with no request body.

## Product path — remove one role from a restricted transition (slice 80)

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a **custom** workflow.
3. Restrict one regular transition and add at least one more role (see the
   previous sections) so the edge lists two or more roles and does not say
   **All roles**. An edge that lists only one role does not offer this
   action; use **Allow every role** to clear that last role.
4. On that edge, click **Remove a role**, choose one role that is already
   allowed to fire the transition, then click **Remove role**.
5. The edge lists the roles that remain, and not the removed role, and still
   does not say **All roles**, only after the server accepts the removal.
   Reopening the workflow shows the same remaining roles. **Cancel** closes
   the editor and does not call the server. The label, destination,
   comment-required flag, approval count, default flag, and every other edge
   stay as they were. The transition stays restricted. Aging rows and edges
   that still allow every role do not offer **Remove a role**.
6. Packaged workflows hide **Remove a role** (`403` on the API). A missing
   workflow, step, transition, or role is `404`. A blank step, label, or
   role, an ambiguous label, or an aging transition is `400`. A transition
   that still allows every role, a role that is not on the list, the
   allow-all marker `*ALL*` used as the role name, or removing the last
   remaining role is `409` and does not change the stored list. HTTP `400`,
   `403`, and `409` leave the previous role list in place.
7. This does not perform the first restriction, add a role, clear the list so
   every role may fire the transition, assign the role to a step, or edit
   notify, inbox, or ad-hoc type.

The public call is
`DELETE /services/workflows/{idOrName}/transitions/allowed-roles/{roleName}?from={step}&label={label}&to={step}`
with no request body.

## Product path — delete one transition (slice 33)

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a **custom** workflow (not Default
   Workflow, Simple Workflow, or Local Content).
3. Under **Graph**, click **Delete transition** on one edge.
4. Confirm in the in-app dialog. The edge disappears. The source and
   destination steps remain under **Steps** and as graph nodes. Reopening the
   workflow shows the same edge gone.
5. Packaged workflows do not show **Delete transition**. Calling the delete
   API on them returns `403`. A missing workflow, step, or transition returns
   `404`. A blank `from` or `label`, or a label that matches more than one
   edge without `to`, returns `400`. Non-Admin callers receive `403`.

## Product path — delete one step (slice 34)

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a **custom** workflow.
3. Remove every transition that starts or ends on the step you want to delete
   (**Delete transition** on the graph). A step that still has a transition
   cannot be deleted.
4. Under **Graph**, click **Delete step** on that state and confirm.
5. The state disappears from the graph. Reopening the workflow shows it gone.
6. Packaged workflows do not show **Delete step** (`403` on the API). A missing
   workflow or step is `404`. An invalid step name is `400`. A step that a
   transition still uses is `409`. Non-Admin callers receive `403`.

## Product path — copy a workflow (slice 36)

1. Sign in as **Admin**.
2. Open **Developer → Workflows**, or deep-link
   `spa.jsp?entry=developer&section=workflows`.
3. On a catalog row, click **Copy** (the source workflow is not changed).
4. Enter a **Name** that does not already exist (same character rules as
   create: letters, digits, underscore, hyphen, and space; max 50 characters)
   and an optional **Description**. When description is left blank, the copy
   keeps the source description.
5. Click **Copy workflow**. The server copies that workflow's steps and
   transitions onto the new name and opens the copy. **Cancel** returns to the
   catalog and does not create a workflow.
6. A name that already exists returns `409`. The form stays open and neither
   the existing workflow nor the source is overwritten. An invalid name is
   `400`. A missing source is `404`. Non-Admin callers receive `403`.

The public call is `POST /services/workflows/{idOrName}/copy` with a
`WorkflowCreate` body (`name` required).

## Product path — create a workflow (slice 21)

1. Sign in as **Admin**.
2. Open **Developer → Workflows**, or deep-link
   `spa.jsp?entry=developer&section=workflows`.
3. Click **New workflow**. The button is also shown when the catalog is empty.
   Create is a two-step wizard (shared create-wizard chrome, #7530): step
   **1. Name** takes the **Name** (required, unique; letters, digits,
   underscore, hyphen, and space; max 50 characters — **Continue** stays
   disabled until the name is valid). Step **2. Details and create** lists the
   default steps the server will copy (**Draft**, **Review**, **Pending**,
   **Live**, **Quick Edit**, **Archive** — not editable on create) and takes
   the optional **Description**.
4. Click **Create workflow**. States, transitions, and roles come from the
   product base-workflow template (same backend the workflow-admin editor
   uses). **Cancel** (either step, or **Escape**) returns to the catalog and
   does not create a workflow.
   The catalog refreshes and the new workflow opens.
5. Errors such as duplicate names (`409`), invalid names (`400`), or
   non-Admin callers (`403`) appear in the section alert.

## Product path — edit a workflow description (slice 21)

1. Sign in as **Admin**.
2. Open **Developer → Workflows**, or deep-link
   `spa.jsp?entry=developer&section=workflows`.
3. Open a workflow row.
4. Under **Description**, change the text. The **Save** button enables once
   the description diverges from the stored value.
5. Click **Save**. The new description is persisted immediately and the
   field becomes read-only again until the next edit.
6. Errors such as mismatched names on the update body (`400`), missing
   workflow (`404`), or non-Admin callers (`403`) appear in the section
   alert.

This description field updates only the description. A name that does not
match the path on `PUT /services/workflows/{idOrName}` is still `400`.
Renaming a custom workflow is a separate confirm on this detail (see below).
Setting Reader or Assignee on a role already assigned to a step is a separate
confirm (see below). Adding one existing role onto one step is a separate
confirm (see below). Removing one Reader or Assignee role from one step is a
separate confirm (see below). Notify for one role already on a step is a
separate confirm (see below). Inbox for one Reader or Assignee already on a
step is a separate confirm (see below).
Step and transition edits are on the detail form and graph.

## Product path — rename a custom workflow (slice 60)

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a **custom** workflow (not Default
   Workflow, Simple Workflow, or Local Content, and not the system default).
3. Under **Rename workflow**, the name field shows the current name. Change
   it and click **Rename**. The detail title and, after **Back to list**, the
   catalog row show the new name only after the server accepts it. Description,
   steps, transitions, and roles stay as they were.
4. Click **Cancel** to restore the current name. Cancel does not call the
   server.
5. Packaged workflows and the system default do not show **Rename** and do
   not call the server. They show that those workflows cannot be renamed.
6. A duplicate name is `409`. An invalid name (blank, too long, or characters
   other than letters, digits, underscore, hyphen, and space) is `400`.
   Non-Admin callers receive `403`. None of those responses claim the rename
   succeeded, and the title stays on the previous name.

The public call is `POST /services/workflows/{idOrName}/rename` with a
`WorkflowRename` body (`name` required). It is not the description-only
`PUT`.

## Product path — set assignment type (slice 61)

On one step of a **custom** workflow, change Reader or Assignee for one role
that is already assigned to that step. The table shows the new type only after
the server accepts it and the list reloads.

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a **custom** workflow (not Default
   Workflow, Simple Workflow, or Local Content, and not the system default).
3. Under **Assignment type**, the table lists each assigned role and its stored
   type (Reader, Assignee, Admin, or None).
4. Choose a step and a role whose current type is Reader or Assignee. Choose
   the other type and click **Set assignment type**. That row shows the new
   type only after the server accepts it. The step name and every other role
   stay as they were. Notify, inbox, and ad-hoc flags are not changed by this
   call. Notify and inbox are separate confirms.
5. Click **Cancel** to restore the previous choice. Cancel does not call the
   server.
6. Packaged workflows and the system default do not show **Set assignment
   type** and do not call the server.
7. An unchanged type, a blank role, or a type other than Reader or Assignee is
   `400`. A role whose current type is Admin or None is `409` and is not
   changed. A missing workflow, step, or role is `404`. Non-Admin callers and
   packaged workflows receive `403`. None of those responses claim the new
   type.

The public calls are `GET /services/workflows/{idOrName}/role-assignments`
and `PUT /services/workflows/{idOrName}/steps/{stepName}/role-assignment`
(`WorkflowStepRoleAssignmentWrite`: `roleName` and `assignmentType`). This is
not `PUT .../steps/{stepName}`, which replaces the step's role list, and it
does not add a role that is not already on the step.

## Product path — set notify on a step role (slice 65)

On one step of a **custom** workflow, turn notify on or off for one role that
is already assigned to that step. The table shows the stored notify flag only
after the server accepts the write and the list reloads. The assignment type
and the inbox flag are not changed.

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a **custom** workflow (not Default
   Workflow, Simple Workflow, or Local Content, and not the system default).
3. Under **Assignment type**, the table lists each assigned role, its stored
   type, **Notify** (**On** or **Off**), and **Inbox** (**On** or **Off**).
4. Under **Notify**, choose that step and role. Choose the other flag and
   click **Set notify**. That row's notify flag changes only after the server
   accepts it. The assignment type, the inbox flag, the step name, and every
   other role stay as they were. Inbox is a separate confirm.
5. Click **Cancel** to restore the previous choice. Cancel does not call the
   server, and the table flag does not change.
6. Packaged workflows and the system default do not show **Set notify** and
   do not call the server.
7. An unchanged flag, a blank role, or a missing notify value is `400`. A
   missing workflow, step, or role is `404`. Non-Admin callers and packaged
   workflows receive `403`. None of those responses claim the new flag.

The public calls are `GET /services/workflows/{idOrName}/role-assignments`
(each row includes `notify`) and
`PUT /services/workflows/{idOrName}/steps/{stepName}/role-notify`
(`WorkflowStepRoleNotifyWrite`: `roleName` and `notify`). This is not
`PUT .../steps/{stepName}/role-assignment`, which only changes Reader or
Assignee.

## Product path — set inbox on a step role (slice 66)

On one step of a **custom** workflow, turn inbox on or off for one Reader or
Assignee already assigned to that step. The table shows the stored inbox flag
only after the server accepts the write and the list reloads. The assignment
type and the notify flag are not changed.

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a **custom** workflow (not Default
   Workflow, Simple Workflow, or Local Content, and not the system default).
3. Under **Assignment type**, the table lists each assigned role, its stored
   type, **Notify**, and **Inbox**.
4. Under **Inbox**, choose a step and a Reader or Assignee on that step.
   Choose the other flag and click **Set inbox**. That row's inbox flag
   changes only after the server accepts it. The assignment type, the notify
   flag, the step name, and every other role stay as they were.
5. Click **Cancel** to restore the previous choice. Cancel does not call the
   server, and the table flag does not change.
6. Packaged workflows and the system default do not show **Set inbox** and do
   not call the server. Admin and None roles are listed in the table but are
   not offered in the inbox confirm.
7. An unchanged flag, a blank role, or a missing inbox value is `400`. A role
   whose current type is Admin or None is `409` and is not changed. A missing
   workflow, step, or role is `404`. Non-Admin callers and packaged workflows
   receive `403`. None of those responses claim the new flag, and the table
   stays on the previous on/off value.

The public calls are `GET /services/workflows/{idOrName}/role-assignments`
(each row includes `inbox`) and
`PUT /services/workflows/{idOrName}/steps/{stepName}/role-inbox`
(`WorkflowStepRoleInboxWrite`: `roleName` and `inbox`). This updates
`SHOWININBOX` only. It is not `PUT .../steps/{stepName}/role-notify` and it
is not `PUT .../steps/{stepName}/role-assignment`.

## Product path — add one role to a step (slice 63)

On a **custom** workflow, add one role that already exists on the workflow and
is not already assigned to the chosen step. The step role table shows that
role only after the server accepts the write and the list reloads.

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a **custom** workflow (not Default
   Workflow, Simple Workflow, or Local Content, and not the system default).
3. Under **Assignment type**, the table lists each role already on a step.
4. Under **Add role**, choose a step and a role that is not already on that
   step. Choose **Reader** or **Assignee** and click **Add role**. That row
   appears only after the server accepts it. Other roles, the step name, and
   notify and inbox flags are not edited. Notify and inbox on the new row stay
   at the stored defaults.
5. Click **Cancel** to restore the previous choice. Cancel does not call the
   server, and the table does not show the role.
6. Packaged workflows and the system default do not show **Add role** and do
   not call the server.
7. A blank role, or a type other than Reader or Assignee, is `400`. A role
   already on the step is `409` and is not added again. A missing workflow,
   step, or role is `404`. Non-Admin callers and packaged workflows receive
   `403`. None of those responses claim the role was added.

The public call is
`POST /services/workflows/{idOrName}/steps/{stepName}/roles`
(`WorkflowStepRoleAdd`: `roleName` and `assignmentType`). This is not
`PUT .../steps/{stepName}/role-assignment`, which only changes Reader or
Assignee on a role that is already on the step.

## Product path — remove one role from a step (slice 64)

On a **custom** workflow, remove one Reader or Assignee role from one step.
The step role table drops that role only after the server accepts the delete
and the list reloads. The same role on another step stays.

1. Sign in as **Admin**.
2. Open **Developer → Workflows** and open a **custom** workflow (not Default
   Workflow, Simple Workflow, or Local Content, and not the system default).
3. Under **Assignment type**, the table lists each role already on a step.
4. Under **Remove role**, choose a step and a Reader or Assignee role on that
   step. Click **Remove role**.
5. **Cancel** closes the dialog and does not call the server. The role stays
   listed.
6. Confirm in the in-app dialog. That row disappears only after the server
   accepts the delete. Reopening the workflow shows the same row gone. Other
   roles on the step, and the same role on another step, stay. Notify and
   inbox flags are not edited. The step name does not change.
7. Packaged workflows and the system default do not show **Remove role** and
   do not call the server.
8. A blank step or role is `400`. An Admin or None assignment is `409` and is
   not removed. A missing workflow, step, or role is `404`. Non-Admin callers
   and packaged workflows receive `403`. None of those responses claim the
   role was removed.

The public call is
`DELETE /services/workflows/{idOrName}/steps/{stepName}/roles/{roleName}`.
This is not `PUT .../steps/{stepName}/role-assignment`, which only changes
Reader or Assignee, and it is not `POST .../steps/{stepName}/roles`, which
adds a role.

## Product path — set the system default (slice 37)

The catalog **Default** column shows **Yes** for the single system default
workflow (`DEFAULT_WORKFLOW` in workflow properties). Detail shows the same
flag.

1. Sign in as **Admin**.
2. Open **Developer → Workflows**.
3. Open a workflow that is not already the default.
4. Next to **Default**, click **Set as default**.
5. The detail flag becomes **Yes**. Go **Back to list**: that row shows
   **Yes** and the previous default row no longer does.
6. Missing workflows (`404`) and non-Admin callers (`403`) appear in the
   section alert.

Setting the default does not move existing content items onto the new
workflow. Content-type default workflow (which workflow a type uses for new
items) stays on Content Type detail. The public call is
`POST /services/workflows/{idOrName}/default` (no body). The graph treats the
system default as a packaged workflow, so step and transition deletes stay
off for whichever workflow currently holds the flag.

## Product path — delete a workflow (slice 21)

1. Sign in as **Admin**.
2. Open **Developer → Workflows**, or deep-link
   `spa.jsp?entry=developer&section=workflows`.
3. Open a workflow row.
4. Click **Delete workflow**.
5. Confirm in the in-app dialog. The catalog refreshes and the row is removed.
6. Errors such as system-workflow deletes (`409`), workflows that still own
   content items (`409`), missing workflows (`404`), or non-Admin callers
   (`403`) appear in the section alert.

## Product path — allowed content types (SY-06)

Content-type ↔ workflow associations can be edited from **either** side:

| Side | Surface |
|------|---------|
| Content type → workflows | [Developer Content Types](id:admin-developer-content-types) (CD-08; requires a held content-type design lock) |
| Workflow → content types | **Developer → Workflows** detail (SY-06; Admin; no client-held lock) |

To associate content types from the workflow side:

1. Sign in as **Admin**.
2. Open **Developer → Workflows**, or deep-link
   `spa.jsp?entry=developer&section=workflows`.
3. Open a workflow (for example **Simple Workflow**).
4. Under **Allowed content types**, add content types by **name** or remove
   existing rows. The list is a full-replace set on save.
5. Click **Save content types**. The server acquires and releases a design lock
   on each affected content type. An empty list clears associations for this
   workflow.
6. Confirm the list refreshes with the saved set. Errors such as unknown content
   type names (`400`), non-Admin callers (`403`), missing workflows (`404`), or
   design-lock conflicts (`409`) appear in the section alert.

Content-type side editing (default workflow, held lock) remains on Content Type
detail — see [Developer Content Types](id:admin-developer-content-types).

## Product path — notification definitions and transition notifications (slice 81)

Workflow notifications are reusable email definitions stored on the workflow
(`NOTIFICATIONS`) plus one or more attachments on a regular transition
(`TRANSITIONNOTIFICATIONS`). Each definition holds a **Description**, a
required **Subject** (up to 998 characters), and a **Body**. Each attachment
holds the definition, a step-role recipient type, and optional extra **TO** and
**CC** addresses.

1. Sign in as **Admin** and open **Developer → Workflows**.
2. Open a **custom** workflow and choose the **Notifications** tab.
3. **Add a definition** — click **Add notification** to open the form, fill
   Description, Subject, and Body, then **Save notification**. The catalog
   shows the new definition only after the server accepts it. A blank Subject
   is refused in the browser and never calls the server.
4. **Edit a definition** — **Edit** on a row, change the Subject (or body and
   description), then **Save notification**. Attachments that already use the
   definition keep their link and read the new text.
5. **Delete a definition** — **Delete** then confirm. The definition is
   removed and every transition attachment that pointed at it is detached, so
   no transition is left with a dangling reference.
6. **Attach to a transition** — under **Transition notifications**, choose one
   regular transition, choose the definition, choose the step-role recipient
   type (**No step-role recipients**, **To-state role recipients**,
   **From-state role recipients**, or **To- and from-state role recipients**),
   add any extra **TO** and **CC** addresses, then **Attach**. Choosing an
   already-attached definition again updates its recipient settings instead of
   adding a duplicate.
7. **Detach** — **Detach** on an attached row removes the link and keeps the
   definition on the workflow.
8. **Reload** — leave and reopen the workflow; definitions and the selected
   transition's attachments persist.

Aging transitions are not notification targets: the transition picker lists
regular transitions only. Packaged **Default Workflow**, **Simple Workflow**,
**Local Content**, and the current system default render the tab read-only (no
add, edit, delete, attach, or detach controls), and writes return `403`.

## Limits

- Add or rename a **step** on a custom (non-packaged) workflow from the
  detail panel. Packaged **Default Workflow**, **Simple Workflow**, and
  **Local Content** stay protected (`403`). Invalid names return `400`.
  Adding one transition between existing steps is `POST
  .../workflows/{idOrName}/transitions`. Updating that transition's label or
  destination is `PUT .../workflows/{idOrName}/transitions`. Deleting one
  existing transition on a custom workflow is `DELETE
  .../workflows/{idOrName}/transitions`. Deleting one step that no transition
  still uses is `DELETE .../workflows/{idOrName}/steps/{stepName}` (`409` when
  a transition still references the step).
- Rename one **custom** workflow from detail
  (`POST .../workflows/{idOrName}/rename`). Packaged **Default Workflow**,
  **Simple Workflow**, **Local Content**, and the current system default
  cannot be renamed (`403`). A duplicate name is `409`. The description-only
  `PUT` still rejects a body name that does not match the path (`400`).
- Add one existing workflow role onto one step of a custom workflow
  (`POST .../workflows/{idOrName}/steps/{stepName}/roles`). The role must
  already exist on the workflow and must not already be on that step.
  Assignment type is Reader or Assignee. Notify and inbox stay at their
  defaults and are not edited. The table shows the role only after the list
  reloads. Packaged workflows and the system default are `403`. A role already
  on the step is `409`. A blank role or any other type is `400`. A missing
  workflow, step, or role is `404`.
- Remove one Reader or Assignee role from one step of a custom workflow
  (`DELETE .../workflows/{idOrName}/steps/{stepName}/roles/{roleName}`). The
  table drops that role only after the list reloads. The same role on another
  step stays. Packaged workflows and the system default are `403`. An Admin
  or None assignment is `409` and is not removed. A blank step or role is
  `400`. A missing workflow, step, or role is `404`.
- Set Reader or Assignee on one role already assigned to one step of a custom
  workflow (`PUT .../workflows/{idOrName}/steps/{stepName}/role-assignment`).
  The table updates only after the list reloads. Packaged workflows and the
  system default are `403`. Admin or None roles are `409` and are not changed.
  That call does not change notify, inbox, or ad-hoc type, and it does not
  set approvals required, or mark one transition as the default from its
  step. System-field aging stays outside this chrome. Adding one repeated
  aging transition is a separate graph action. Changing or deleting that
  repeated transition stays outside this chrome.
- Turn notify on or off for one role already assigned to one step of a custom
  workflow (`PUT .../workflows/{idOrName}/steps/{stepName}/role-notify`). The
  table shows the stored flag only after the list reloads. Packaged workflows
  and the system default are `403`. An unchanged flag or a blank role is
  `400`. A missing workflow, step, or role is `404`. Assignment type and inbox
  are not edited.
- Turn inbox on or off for one Reader or Assignee already assigned to one step
  of a custom workflow
  (`PUT .../workflows/{idOrName}/steps/{stepName}/role-inbox`). The table shows
  the stored flag only after the list reloads. Packaged workflows and the
  system default are `403`. An Admin or None role is `409` and is not changed.
  An unchanged flag, a blank role, or a missing inbox value is `400`. A missing
  workflow, step, or role is `404`. Assignment type and notify are not edited.
- Set the ad-hoc type on one Reader or Assignee already assigned to one step
  of a custom workflow
  (`PUT .../workflows/{idOrName}/steps/{stepName}/role-adhoc`). Allowed values
  are disabled, enabled, and anonymous. The table shows the stored type only
  after the list reloads. Packaged workflows and the system default are `403`.
  An Admin or None role is `409` and is not changed. An unchanged type, a blank
  role, or any other value is `400`. A missing workflow, step, or role is
  `404`. A role that is not on the step is not added. Assignment type, notify,
  and inbox are not edited.
- Changing the minute interval on one existing absolute
  aging transition is
  `PUT .../workflows/{idOrName}/aging-transitions/interval`. Changing the date
  column on one existing system-field aging transition is
  `PUT .../workflows/{idOrName}/aging-transitions/system-field`. Deleting that
  absolute aging transition is
  `DELETE .../workflows/{idOrName}/aging-transitions?from={step}&to={step}&intervalMinutes={minutes}`.
- Object ACL is available on the workflow **Security** tab. The workflow graph
  (`GET .../workflows/{idOrName}/graph`) carries the canonical workflow GUID,
  and the Security tab reads/saves the ACL for that GUID like the other
  securable design objects.
- Notification definitions live on custom workflows
  (`POST/PUT/DELETE /services/workflows/{idOrName}/notifications`). The Subject
  is required and capped at 998 characters. Deleting a definition detaches it
  from every transition. Attach or update one definition on one regular
  transition with
  `PUT /services/workflows/{idOrName}/transitions/notifications?from={step}&label={label}&to={step}`;
  `notificationId` is required, the definition must already exist, and an
  unknown state-role recipient type is `400`. Detach with
  `DELETE /services/workflows/{idOrName}/transitions/notifications/{notificationId}?from={step}&label={label}&to={step}`;
  a definition that is not attached to that transition is `404`. Aging
  transitions are never notification targets (`400`). Packaged workflows and
  the system default are `403`; a missing workflow, step, transition, or
  definition is `404`.
- Association save requires Admin and the SY-06 REST surface
  (`/services/workflows/{idOrName}/allowedContentTypes`).
- Create / update / delete require Admin and the slice 21 REST surface
  (`/services/workflows`).

## REST

| Action | Request |
|--------|---------|
| List metadata | `GET /services/workflowmanagement/workflows/metadata` |
| Load detail | `GET /services/workflowmanagement/workflows/{name}` |
| Create workflow | `POST /services/workflows` (`WorkflowCreate` wrap; Admin; duplicate `409`) |
| Update description | `PUT /services/workflows/{idOrName}` (`WorkflowUpdate` wrap; Admin; name must match the path or the call is `400`; missing workflow `404`. This call does not rename) |
| Rename workflow | `POST /services/workflows/{idOrName}/rename` (`WorkflowRename` wrap: required new `name`; Admin; custom workflows only; description, steps, transitions, and roles unchanged; packaged or system default `403`; duplicate `409`; invalid name `400`; missing workflow `404`) |
| Delete workflow | `DELETE /services/workflows/{idOrName}` (Admin; system workflows and item owners return `409`) |
| Create step | `POST /services/workflows/{idOrName}/steps` (`WorkflowStepWrite` wrap: required `name`; optional `afterStep`, `roleNames`, `contentValidValue` of `y`/`n`/`i`/`u`/`x`, `description`, and non-negative `sortOrder`; Admin; packaged workflows `403`; invalid eligibility or sort order `400`) |
| Update step | `PUT /services/workflows/{idOrName}/steps/{stepName}` (`WorkflowStepWrite` wrap: `name` plus the same optional `contentValidValue`/`description`/`sortOrder`; omitted fields are unchanged, empty description clears; Admin; packaged workflows `403`; invalid eligibility or sort order `400`) |
| List assignment types | `GET /services/workflows/{idOrName}/role-assignments` (Admin; every assigned role, including Reader, plus stored `notify`, `inbox`, and `adhocType`; missing workflow `404`) |
| Set assignment type | `PUT /services/workflows/{idOrName}/steps/{stepName}/role-assignment` (`WorkflowStepRoleAssignmentWrite` wrap: `roleName` and `assignmentType` of `READER` or `ASSIGNEE`; Admin; one role already on that step; does not rename the step or replace the role list; packaged or system default `403`; Admin or None current type `409`; unchanged or invalid type `400`; missing workflow, step, or role `404`) |
| Set notify | `PUT /services/workflows/{idOrName}/steps/{stepName}/role-notify` (`WorkflowStepRoleNotifyWrite` wrap: `roleName` and `notify`; Admin; one role already on that step; updates `ISNOTIFYON` only; does not change assignment type or inbox; packaged or system default `403`; unchanged flag, blank role, or missing notify `400`; missing workflow, step, or role `404`) |
| Set inbox | `PUT /services/workflows/{idOrName}/steps/{stepName}/role-inbox` (`WorkflowStepRoleInboxWrite` wrap: `roleName` and `inbox`; Admin; one Reader or Assignee already on that step; updates `SHOWININBOX` only; does not change assignment type or notify; packaged or system default `403`; Admin or None `409`; unchanged flag, blank role, or missing inbox `400`; missing workflow, step, or role `404`) |
| Set ad-hoc type | `PUT /services/workflows/{idOrName}/steps/{stepName}/role-adhoc` (`WorkflowStepRoleAdhocWrite` wrap: `roleName` and `adhocType` of `disabled`, `enabled`, or `anonymous`; Admin; one Reader or Assignee already on that step; updates the adhoc type only; does not change assignment type, notify, or inbox; packaged or system default `403`; Admin or None `409`; unchanged type, blank role, or any other value `400`; missing workflow, step, or role `404`; a role that is not on the step is not added) |
| Add one role | `POST /services/workflows/{idOrName}/steps/{stepName}/roles` (`WorkflowStepRoleAdd` wrap: `roleName` and `assignmentType` of `READER` or `ASSIGNEE`; Admin; role must already exist on the workflow and must not already be on that step; notify and inbox stay at entity defaults; does not rename the step; packaged or system default `403`; role already on the step `409`; blank role or other type `400`; missing workflow, step, or role `404`) |
| Remove one role | `DELETE /services/workflows/{idOrName}/steps/{stepName}/roles/{roleName}` (Admin; one Reader or Assignee already on that step; other steps keep the role; does not rename the step or edit notify and inbox; packaged or system default `403`; Admin or None `409`; blank step or role `400`; missing workflow, step, or role `404`) |
| Read graph | `GET /services/workflows/{idOrName}/graph` (Admin; states and transitions, with each node's `description`, `contentValidValue`, and `sortOrder`; `packaged` true for stock or default workflows) |
| Create one transition | `POST /services/workflows/{idOrName}/transitions` (`WorkflowTransitionWrite` wrap: required `from`, `to`, `label`; optional `transitionAction` matching a registered `IPSWorkflowAction` extension FQN or blank/none; both steps must exist; duplicate edge `409`; packaged workflows `403`; missing step `404`; invalid name or unknown action `400`) |
| Update one transition | `PUT /services/workflows/{idOrName}/transitions?from={step}&label={label}&to={step}` (`WorkflowTransitionWrite` wrap: new `label` and `to`; optional `transitionAction` matching a registered `IPSWorkflowAction` extension FQN (blank clears, omitted leaves unchanged); does not move the source step; ambiguous label `400`; missing transition `404`; colliding edge `409`; packaged workflows `403`) |
| Delete one transition | `DELETE /services/workflows/{idOrName}/transitions?from={step}&label={label}&to={step}` (Admin; does not delete steps; packaged workflows `403`; missing workflow/step/transition `404`; blank or ambiguous label `400`) |
| Create one absolute aging transition | `POST /services/workflows/{idOrName}/aging-transitions` (`WorkflowAgingTransitionWrite` wrap: required `from`, `to`, and a positive `intervalMinutes`; omit `type` or send `ABSOLUTE`; optional `transitionAction` matching a registered `IPSWorkflowAction` extension FQN or blank/none; duplicate absolute edge `409`; packaged workflows `403`) |
| Create one repeated aging transition | `POST /services/workflows/{idOrName}/aging-transitions` (same resource; `type` `REPEATED`; does not replace an absolute edge that uses the same interval; duplicate repeated edge `409`; any other type `400`; packaged workflows `403`; the graph shows the repeated row only after success) |
| Create one system-field aging transition | `POST /services/workflows/{idOrName}/aging-transitions` (same resource; `type` `SYSTEM_FIELD` and `systemField` of `CONTENTSTARTDATE`, `CONTENTEXPIRYDATE`, or `REMINDERDATE`; no minute interval; does not replace absolute or repeated edges; blank or unknown system field `400`; duplicate system field for that from and to `409`; packaged workflows `403`; the graph shows the system-field row only after success) |
| Change one absolute aging interval | `PUT /services/workflows/{idOrName}/aging-transitions/interval` (`WorkflowAgingIntervalWrite` wrap: `from`, `to`, current `intervalMinutes`, and a different positive `newIntervalMinutes`; omit `type` or send `ABSOLUTE`; does not move the destination or change the aging type; duplicate new interval `409`; non-positive or unchanged interval `400`; missing edge `404`; packaged workflows `403`) |
| Change one repeated aging interval | `PUT /services/workflows/{idOrName}/aging-transitions/interval` (same resource; `type` `REPEATED`; changes the repeated edge only; an absolute edge that shares from, to, and the current interval stays; an absolute edge at the new interval is not a conflict; duplicate repeated interval `409`; non-positive, unchanged, `SYSTEM_FIELD`, or any other type `400`; missing repeated edge `404`; packaged workflows `403`; the row shows the new minutes only after success) |
| Change one system-field date column | `PUT /services/workflows/{idOrName}/aging-transitions/system-field` (`WorkflowAgingSystemFieldWrite` wrap: `from`, `to`, current `systemField`, and a different `newSystemField` of `CONTENTSTARTDATE`, `CONTENTEXPIRYDATE`, or `REMINDERDATE`; the edge stays `SYSTEM_FIELD`; absolute and repeated edges stay, including an absolute edge whose interval is 1 minute; duplicate new column `409`; blank, same, or unknown column `400`; missing system-field edge `404`; packaged workflows `403`; the row shows the new column only after success; not the interval PUT) |
| Delete one absolute aging transition | `DELETE /services/workflows/{idOrName}/aging-transitions?from={step}&to={step}&intervalMinutes={minutes}` (Admin; omit `type` or send `ABSOLUTE`; does not delete steps or regular transitions; repeated or system-field match `409` and is not deleted; non-positive interval `400`; missing edge `404`; packaged workflows `403`) |
| Delete one repeated aging transition | `DELETE /services/workflows/{idOrName}/aging-transitions?from={step}&to={step}&intervalMinutes={minutes}&type=REPEATED` (same resource; deletes the repeated edge only; an absolute edge that shares from, to, and interval stays; the other type at that interval is `409` and is not deleted; non-positive interval `400`; missing repeated edge `404`; packaged workflows `403`; the row disappears only after success) |
| Delete one system-field aging transition | `DELETE /services/workflows/{idOrName}/aging-transitions?from={step}&to={step}&type=SYSTEM_FIELD&systemField={field}` (same resource; `systemField` is `CONTENTSTARTDATE`, `CONTENTEXPIRYDATE`, or `REMINDERDATE`; no minute interval; absolute and repeated edges stay, including an absolute edge whose stored interval is 1; other system fields on those steps stay; blank or unknown system field `400`; missing field `404`; a non-system-field edge that stores that field is `409` and is not deleted; packaged workflows `403`; the row disappears only after success) |
| Comment required | `PUT /services/workflows/{idOrName}/transitions/comment-required?from={step}&label={label}&to={step}` (`WorkflowTransitionComment` wrap `{ "commentRequired": true }`; Admin; existing transition only; packaged workflows `403`; aging transitions `400`; missing transition `404`) |
| Transition action | `PUT /services/workflows/{idOrName}/transitions/action?from={step}&label={label}&to={step}` (`WorkflowTransitionAction` wrap `{ "transitionAction": "Java/global/percussion/extensions/general/perc_LockLocalContent" }`; Admin; existing regular or aging transition; non-blank value must match a registered `IPSWorkflowAction` extension FQN, blank/omitted clears; the graph edge returns `transitionAction` when assigned and the graph lists registered `transitionActions`; unknown action, blank from/label, or ambiguous label `400`; packaged or default `403`; missing workflow, step, or transition `404`; label, destination, flags, roles, and aging interval/date stay unchanged) |
| Approvals required | `PUT /services/workflows/{idOrName}/transitions/approvals-required?from={step}&label={label}&to={step}` (`WorkflowTransitionApprovals` wrap `{ "approvalsRequired": 2 }`; Admin; existing regular transition only; non-negative whole number including zero; unchanged, negative, ambiguous, or aging `400`; packaged or default `403`; missing transition `404`; stored each-role count `409` and is not overwritten; label, destination, comment flag, and other edges stay unchanged) |
| Default transition | `PUT /services/workflows/{idOrName}/transitions/default?from={step}&label={label}&to={step}` (`WorkflowTransitionDefault` wrap `{ "defaultTransition": true }`; Admin; existing regular transition only; marks that transition and clears the flag on the other regular transitions from the same step; the graph shows the new default only after success; already the only default, ambiguous, or aging `400`; packaged or default `403`; missing transition `404`; `false` on the current default is `409` and does not clear it; label, destination, comment flag, approval count, and defaults on other steps stay unchanged) |
| Restrict one transition role | `PUT /services/workflows/{idOrName}/transitions/allowed-role?from={step}&label={label}&to={step}` (`WorkflowTransitionAllowedRole` wrap `{ "roleName": "Editor" }`; Admin; one existing regular transition that still allows every role; sets that transition to the one named workflow role; the graph shows that role, and not all roles, only after success; already restricted or the allow-all marker `*ALL*` is `409` and does not change the list; blank, ambiguous, or aging `400`; packaged or default `403`; missing workflow, step, transition, or role `404`; label, destination, comment flag, approval count, default flag, other edges, and aging stay unchanged) |
| Add one more transition role | `POST /services/workflows/{idOrName}/transitions/allowed-roles?from={step}&label={label}&to={step}` (`WorkflowTransitionAllowedRole` wrap `{ "roleName": "Author" }`; Admin; one existing regular transition that is already restricted; appends that workflow role and keeps every role already on the list; the graph shows both roles, and not all roles, only after success; still allow-all, the role already on the list, or the allow-all marker `*ALL*` is `409` and does not change the list; blank, ambiguous, or aging `400`; packaged or default `403`; missing workflow, step, transition, or role `404`; label, destination, comment flag, approval count, default flag, other edges, and aging stay unchanged; the transition stays restricted) |
| Allow every role again | `DELETE /services/workflows/{idOrName}/transitions/allowed-roles?from={step}&label={label}&to={step}` (no body; Admin; one existing regular transition that is already restricted; clears that role list so every role may fire it; the graph says all roles, and not the previous list, only after success; already allow-all is `409` and does not change the list; blank, ambiguous, or aging `400`; packaged or default `403`; missing workflow, step, or transition `404`; label, destination, comment flag, approval count, default flag, other edges, and aging stay unchanged) |
| Remove one transition role | `DELETE /services/workflows/{idOrName}/transitions/allowed-roles/{roleName}?from={step}&label={label}&to={step}` (no body; Admin; one existing regular transition that already lists two or more roles; removes that workflow role and keeps the rest; the graph shows the remaining roles, and not all roles, only after success; the transition stays restricted; still allow-all, a role that is not on the list, the allow-all marker `*ALL*`, or the last remaining role is `409` and does not change the list; blank, ambiguous, or aging `400`; packaged or default `403`; missing workflow, step, transition, or role `404`; label, destination, comment flag, approval count, default flag, other edges, and aging stay unchanged; not the clear call, which drops the whole list) |
| Delete one step | `DELETE /services/workflows/{idOrName}/steps/{stepName}` (Admin; only when no transition still uses the step; returns the updated graph; packaged workflows `403`; missing workflow or step `404`; invalid step name `400`; step still referenced `409`) |
| List allowed content types | `GET /services/workflows/{idOrName}/allowedContentTypes` |
| Replace allowed content types | `PUT /services/workflows/{idOrName}/allowedContentTypes` (`WorkflowContentTypes` wrap) |
| List notification definitions | `GET /services/workflows/{idOrName}/notifications` (Admin; subject, body, and description per definition; may be empty; packaged workflows are readable; missing workflow `404`) |
| Create notification definition | `POST /services/workflows/{idOrName}/notifications` (`WorkflowNotificationDefWrite` wrap: required non-blank `subject` up to 998 characters, optional `body` and `description`; the server allocates `notificationId` and returns it; does not attach it to any transition; packaged or default `403`; missing workflow `404`; blank subject `400`; allocated id already present `409`) |
| Update notification definition | `PUT /services/workflows/{idOrName}/notifications/{notificationId}` (same wrap: required `subject`; a null `body` or `description` keeps the stored text and the empty string clears it; existing attachments are kept; packaged or default `403`; missing workflow or definition `404`; blank subject `400`) |
| Delete notification definition | `DELETE /services/workflows/{idOrName}/notifications/{notificationId}` (Admin; removes the definition and detaches every transition attachment that points at it; `204` on success; packaged or default `403`; missing workflow or definition `404`; non-positive id `400`) |
| List transition notifications | `GET /services/workflows/{idOrName}/transitions/notifications?from={step}&label={label}&to={step}` (Admin; definitions attached to one regular transition with `stateRoleRecipientType`, `recipients`, and `ccRecipients`; `to` is required when the label is not unique on the source step; aging `400`; missing workflow, step, or transition `404`) |
| Attach or update transition notification | `PUT /services/workflows/{idOrName}/transitions/notifications?from={step}&label={label}&to={step}` (`WorkflowTransitionNotificationWrite` wrap: required `notificationId`, optional `stateRoleRecipientType` of `NO_STATE_RECIPIENTS`, `TO_STATE_RECIPIENTS`, `FROM_STATE_RECIPIENTS`, or `TO_AND_FROM_STATE_RECIPIENTS` (defaults to `NO_STATE_RECIPIENTS`), plus `recipients` and `ccRecipients`; blank addresses are dropped and duplicates ignored; attaching the same definition again updates recipients instead of duplicating the link; the definition must already exist; packaged or default `403`; missing workflow, step, transition, or definition `404`; blank id, unknown recipient type, or aging `400`) |
| Detach transition notification | `DELETE /services/workflows/{idOrName}/transitions/notifications/{notificationId}?from={step}&label={label}&to={step}` (Admin; removes that link and keeps the definition on the workflow; other attachments stay; packaged or default `403`; missing workflow, step, transition, or attachment `404`; blank or ambiguous label `400`) |

Integrator notes: [REST API — Workflows](id:developer-rest).
