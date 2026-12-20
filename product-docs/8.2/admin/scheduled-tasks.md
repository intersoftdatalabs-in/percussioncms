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

## Scheduled Tasks

Each task is a card showing its **Cron** expression and the short class name
of its extension. The header **Create Task** button opens the task editor
pre-filled with cron `0 0 12 * * ?` and the **Purge Scheduled Task Log** type.

| Control | Behavior |
|---------|----------|
| **Run Now** | Runs the task immediately (`POST /services/taskmanagement/tasks/{id}/run`). Success shows "Task execution triggered successfully."; a failure stays on the tab as an error |
| **Edit** | Opens the task editor with the stored values; **Save** updates the task (`PUT /services/taskmanagement/tasks/{id}`) |
| **Delete** | Asks `Are you sure you want to delete task "{name}"?` first. Confirm deletes the task (`DELETE /services/taskmanagement/tasks/{id}`) and removes its card; Cancel keeps it |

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

## Notification Settings

The **Notification Settings** tab lists the email templates tasks can send
with, each card showing the template name and subject. Select a card to edit
its **Subject** and **Body** (the body is an 8-row text area), then **Save**
(`PUT /services/taskmanagement/tasks/templates/{id}`) or **Cancel** back to
the list without saving. Assign a template to a task in the task editor's
**Notification Template** field.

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

## Related

- [Administration](id:admin) — the Admin tools shell and its Workflow, Roles,
  Users, and Categories tabs ([Workflow Admin](id:admin-workflow-admin))
- [Server operations](id:admin-server-ops) — process control, logs, ports, and
  the Server Console reference
- [Publishing](id:admin-publishing) — publish jobs, including scheduled runs
