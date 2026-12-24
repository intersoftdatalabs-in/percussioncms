---
id: admin-scheduled-tasks
title: Scheduled Tasks & System Tools
description: Admin Scheduled Tasks, Execution Logs, Notification Settings, and System Tools (Doctor, Variant Migration, Security Audit Log, Auth & MFA Readiness, Server Console) in Percussion CMS 8.2
version: "8.2"
order: 44
tags: [admin, scheduled tasks, operations, tools]
---

# Scheduled Tasks & System Tools

The **Admin** top-nav item opens the **Admin tools** shell (`/admin`). Its
first four tabs run and monitor scheduled CMS work, and the **System Tools**
tab groups the diagnostic and migration panels:

| Tab | Deep link | Purpose |
|-----|-----------|---------|
| **Scheduled Tasks** | `spa.jsp?entry=admin&tab=tasks` | Create, edit, delete, and run scheduled tasks |
| **Execution Logs** | `spa.jsp?entry=admin&tab=logs` | Review task run history and purge old logs |
| **Notification Settings** | `spa.jsp?entry=admin&tab=notifications` | Edit the email templates tasks notify with |
| **System Tools** | `spa.jsp?entry=admin&tab=tools` | Security Audit Log, Doctor, Variant Migration, Auth & MFA Readiness, and Server Console |

Non-administrators never see the **Admin** item or these surfaces. Bookmarks
to the retired scheduler-console JSP pages (`ScheduledTask*.jsp`,
`TaskLogs*.jsp`, `TaskNotification*.jsp`) return HTTP 301 to this Admin shell;
use the tabs above instead. See [Administration](id:admin) for the shell's
bookmark and redirect rules.

The shell has more tabs than this page covers in depth — Workflow, Roles,
Users, Categories, and Packages are documented under
[Workflow Admin](id:admin-workflow-admin) and
[Administration](id:admin). An unknown `tab=` value falls back to
**Scheduled Tasks**, the default landing tab.

## Permissions

- The Scheduled Tasks, Execution Logs, and Notification Settings tabs are
  part of the Admin-only shell: non-administrators never see the **Admin**
  item or these surfaces, and shell bookmarks render nothing for them.
- Within **System Tools**, guard rails differ per panel:
  - **Doctor** and **Variant Migration** require the Admin role and reject
    non-administrators with HTTP 403.
  - The **Security Audit Log** viewer requires Admin or the
    `sys_securityAuditLogViewer` role property.
- **Run Now** and **Delete** are operator actions on the task card itself:
  there is no additional per-task permission check in the tab beyond
  access to the Admin shell. Treat shell access as the authority to run
  or delete any listed task.

## Scheduled Tasks

Each task is a card showing its **Cron** expression and the short class name
of its extension. The header **Create Task** button opens the task editor
pre-filled with cron `0 0 12 * * ?` and the **Purge Scheduled Task Log** type.

The new-task editor also starts with alerts off (`notify` unchecked, with
the when-to-notify mode defaulting to failure-only in the task payload)
and blank email addresses. The grid order follows the server’s task list;
creating appends the new card, editing replaces its card in place, and
deleting removes the card without reloading the tab.

| Control | Behavior |
|---------|----------|
| **Run Now** | Runs the task immediately (`POST /services/taskmanagement/tasks/{id}/run`). Success shows "Task execution triggered successfully."; a failure stays on the tab as an error |
| **Edit** | Opens the task editor with the stored values; **Save** updates the task (`PUT /services/taskmanagement/tasks/{id}`) |
| **Delete** | Asks `Are you sure you want to delete task "{name}"?` first. Confirm deletes the task (`DELETE /services/taskmanagement/tasks/{id}`) and removes its card; Cancel keeps it |

**Run Now** executes the task **synchronously**: the request runs the
task job directly and returns only after execution finishes and its log
row is written, so a long-running task holds the request (and the page’s
success notice) for its duration. The outcome to record is the
**Execution Logs** row (start/end times, server, and problem
description) for that run.

### Task editor fields

| Field | Notes |
|-------|-------|
| **Task Name** | Required — **Save** with a blank name reports "Task name is required." |
| **Cron Expression** | Required — "Cron expression is required." when blank |
| **Task Type (Extension Class)** | Required — pick a built-in type or **Custom...** and enter a fully-qualified class name. Built-ins: **Purge Scheduled Task Log**, **Run Edition**, **Purge Revisions**, **Run Command**, **Purge Publishing Log**, **Purge Expired Log** |
| **Email Addresses** | Recipients for task notifications |
| **Notification Template** | Template from **Notification Settings**, or **-- No Notification --** |
| **Send Alerts** | Checkbox; when on, the task sends alerts through the chosen template/recipients |

**Save** creates the task (`POST /services/taskmanagement/tasks`) or applies
the edits, then closes the editor; **Cancel** closes it without saving. The
tab loads its templates from `GET /services/taskmanagement/tasks/templates`.

Editor details:

- **Task type** is a dropdown of the six built-in extension classes plus
  **Custom...**. Choosing Custom reveals a free-text class-name field and
  clears the selection until you type a fully-qualified class name; a
  blank type on save reports “Task type is required.” Re-opening an
  existing custom-type task shows Custom with its stored class name.
- Validation on save is required-field only in the tab: name, cron
  expression, and type. An invalid cron expression is then rejected
  **at save time** on the server: saving builds the scheduler trigger
  from the cron specification before the job is (re)scheduled, so a bad
  expression fails the save, leaves any previous definition untouched,
  and surfaces as the tab’s error banner with the editor still open for
  correction. There is no saved-but-broken task to diagnose via
  **Run Now** in this case.
- **Notification Template** lists the templates loaded from
  `GET /services/taskmanagement/tasks/templates` and starts on
  **-- No Notification --** for a new task. Assigning a template without
  checking **Send Alerts** (or without email addresses) will not produce
  mail — set all three deliberately.
- The editor is a modal dialog over the card grid; **Cancel** discards
  every field change without a confirmation step.

### Built-in task types

| Built-in type (card short name) | Use it for |
|---------------------------------|------------|
| **Purge Scheduled Task Log** | Housekeeping twin of **Purge Logs** below, on a schedule |
| **Run Edition** | Trigger a publishing edition (see [Publishing](id:admin-publishing)) |
| **Purge Revisions** | Remove old item revisions |
| **Run Command** | Run a server command extension |
| **Purge Publishing Log** | Trim publishing job history |
| **Purge Expired Log** | Remove expired log entries |

Custom types must name a deployable scheduled-task extension class on the
server. A misspelled class name saves as a string but fails when the
scheduler tries to execute it — verify the class name against the server
extensions before relying on a custom schedule, and check **Execution
Logs** after the first scheduled run.

## Execution Logs

The **Execution Logs** tab lists every recorded run with its start time,
**Success**/**Failed** status badge, server name, and message
("Completed successfully." when there is no problem description, otherwise the
problem text). An empty history shows **No execution logs available.**

- Expand any row with its **+** button to see the detail the retired
  `TaskDetailLog.jsp` page showed: **Task Name**, **Start Time**,
  **End Time**, **Elapsed (HH:mm:ss)**, **Status**, **Server**, and the full
  detail message. The task name is joined by the server and is blank when the
  owning schedule was deleted.
- **Purge Logs** asks `Are you sure you want to purge all execution logs?`
  Confirm deletes the whole history (`DELETE /services/taskmanagement/tasks/logs`)
  and empties the list; Cancel keeps every row. Purging logs does not delete
  or change the scheduled tasks themselves — the **Purge Scheduled Task Log**
  task type above is the scheduled version of the same housekeeping.

Logs load from `GET /services/taskmanagement/tasks/logs`.

Detail-row notes:

- **Elapsed** is computed from start/end epoch times as `HH:mm:ss`. When
  either bound is missing or the interval is negative, the row shows
  `N/A` instead of a misleading duration.
- **Start Time** shows `N/A` when the log has no start bound, and the
  server column shows `N/A` when no server name was recorded — both occur
  for older or partially recorded runs.
- The expanded task name falls back to the owning task id when the
  schedule that produced the log has been deleted, so a purged schedule’s
  history remains traceable by id.

## Notification Settings

The **Notification Settings** tab lists the email templates tasks can send
with, each card showing the template name and subject. Select a card to edit
its **Subject** and **Body** (the body is an 8-row text area), then **Save**
(`PUT /services/taskmanagement/tasks/templates/{id}`) or **Cancel** back to
the list without saving. Assign a template to a task in the task editor's
**Notification Template** field.

Saving returns to the card list with the updated subject shown; a failed
save stays in the editor with the error shown. Editing a template changes
what future task notifications send — already-delivered mail is unaffected.
There is no create/delete for templates in this tab: the card list is
exactly what `GET /services/taskmanagement/tasks/templates` returns, so a
template must exist server-side before it can be assigned or edited here.

## System Tools

**System Tools** opens on the **Security Audit Log** by default. Its five
sub-tabs are:

| Sub-tab | What it does | Details |
|---------|--------------|---------|
| **Security Audit Log** | Filterable audit entries (date range, module, event type, outcome, actor) with row detail and **Export CSV** / **Export JSON** of the filtered set | [Administration](id:admin) → *Exporting the Security Audit Log* |
| **Doctor** | Read-only diagnostics and cleanups (**Preview** dry run first, then **Confirm & Apply**), the **check-consistency** integrity check, and **Repository Fixes** (`PSRxFix` modules) | [Administration](id:admin) → *Doctor* |
| **Variant Migration** | Lists legacy XSL variant sets, accepts or edits each target template name, and converts the selected variants into shared templates | [Administration](id:admin) → *Variant Migration* |
| **Auth & MFA Readiness** | Overall auth status, MFA mode, password-policy and account-enrollment readiness, infrastructure checks, mail test, and per-account recovery actions | [Authentication, MFA, and Recovery Readiness](id:admin-authentication-mfa) |
| **Server Console** | Runs Rhythmyx server console commands (for example `show version`) with optional appended history, **Clear**, and **Copy** — treat it like shell access to the CMS | [Server operations](id:admin-server-ops) → *Server Console* |

Deep links preselect a tool, for example
`spa.jsp?entry=admin&tab=tools&tool=doctor`. Legacy `?tool=rxfix` and
`?tool=consistency` links land on the **Doctor** panel (the retired standalone
Database Fix and Consistency Checker surfaces were folded into Doctor), and an
unknown `tool=` value falls back to the Security Audit Log. Doctor and Variant
Migration require the Admin role and reject non-administrators with HTTP 403;
the Security Audit Log viewer requires Admin or the
`sys_securityAuditLogViewer` role property.

Accepted `tool=` aliases are `security-audit`, `doctor`,
`variant-migration` (also `variantmigration`), `auth-readiness`, and
`server-console` (also `serverconsole`), matched case-insensitively after
trimming. Each sub-tab renders behind its own error boundary, so one
broken tool panel does not take down the other System Tools tabs.

## Troubleshooting

- **“Task name is required.” / “Cron expression is required.” / “Task type
  is required.”** The editor’s required-field check stopped the save
  before any request. Fill the named field — for a custom type, a
  fully-qualified class name, not just the short name.
- **Save fails and the editor stays open.** Check the cron expression
  first: the tab only checks that it is non-blank, and the server
  rejects an invalid expression at save time while building the trigger.
  Correct the expression and save again — a bad cron never produces a
  saved task, so do not look for it under **Run Now** or in the logs.
- **Save closes but the task never runs.** The cron was accepted, so
  suspect the task type: a custom extension class name is stored as a
  string at save time and only resolved when the job executes. Verify
  the fully-qualified class name, then use **Run Now** once and read
  the resulting **Execution Logs** row for the failure text.
- **Run Now shows success but no log row appears.** Manual execution
  completes before the success notice returns, so a missing row is not
  “still running”. The logs tab loads its list when it opens and does
  not auto-refresh: switch away and back (or reload the page) to re-read
  `GET /services/taskmanagement/tasks/logs`, then look for the newest
  row for that task/server and check its problem text before re-running.
- **No notification mail arrives.** Verify all three legs on the task:
  **Send Alerts** checked, at least one email address, and a
  **Notification Template** other than **-- No Notification --**. Then
  confirm the template’s subject/body in **Notification Settings** and
  the server mail path via
  [Authentication, MFA, and Recovery Readiness](id:admin-authentication-mfa)
  mail-test guidance.
- **Log detail shows N/A elapsed or blank task name.** Missing/negative
  time bounds render elapsed as `N/A`; a deleted schedule leaves the
  joined task name blank (the task id fallback still shows). Neither
  means the run did not happen — read Status and the detail message.
- **Purge Logs emptied history you still needed.** Purge is immediate
  and whole-history; there is no undo and no filtered purge in this
  tab. Export or copy needed rows before confirming in future.
- **A System Tools sub-tab shows an error panel.** Each tool is isolated
  behind its own error boundary. Note the tool name in the error, retry
  by switching sub-tabs, and treat a Doctor 403 as a role problem
  (Admin required) rather than a Doctor failure.

## REST

The tabs call the task-management service under
`/services/taskmanagement/tasks`:

| Action | Request |
|--------|---------|
| List tasks | `GET /services/taskmanagement/tasks` |
| Load one task | `GET /services/taskmanagement/tasks/{id}` (404 when unknown) |
| Create task | `POST /services/taskmanagement/tasks` |
| Update task | `PUT /services/taskmanagement/tasks/{id}` |
| Delete task | `DELETE /services/taskmanagement/tasks/{id}` |
| Run now | `POST /services/taskmanagement/tasks/{id}/run` |
| List execution logs | `GET /services/taskmanagement/tasks/logs` |
| Purge all logs | `DELETE /services/taskmanagement/tasks/logs` |
| List notification templates | `GET /services/taskmanagement/tasks/templates` |
| Update template | `PUT /services/taskmanagement/tasks/templates/{id}` (`{subject, body}`) |

## Related

- [Administration](id:admin) — the Admin tools shell and its Workflow, Roles,
  Users, and Categories tabs ([Workflow Admin](id:admin-workflow-admin))
- [Server operations](id:admin-server-ops) — process control, logs, ports, and
  the Server Console reference
- [Publishing](id:admin-publishing) — publish jobs, including scheduled runs
- [Users, roles & security](id:admin-users-roles) — who holds Admin access
  and the security-audit viewer role property
