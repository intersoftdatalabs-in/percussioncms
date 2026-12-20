---
id: admin-workflow-admin
title: Workflow Admin
description: Admin shell Workflow, Roles, Users, and Categories tabs — where workflow administration lives in Percussion CMS 8.2 and how the pieces connect
version: "8.2"
order: 43
tags: [admin, workflow, roles, users]
---

# Workflow Admin

Workflow administration lives in the single **Admin** top-nav item. **Admin**
opens the **Admin tools** shell (`/admin`), which carries the former Workflow
administration surfaces as tabs alongside Scheduled Tasks, Execution Logs,
Notification Settings, System Tools, and Packages. There is no separate
Workflow administration shell in 8.2: legacy `/workflow` and `/workflow/:tab`
bookmarks redirect into the matching Admin tab (for example `/admin/workflow`,
`/admin/roles`, `/admin/users`, `/admin/categories`), and the retired classic
hosts (`adminWorkflow.jsp`, `percWorkflow.jsp`, `percRoles.jsp`,
`percUsers.jsp`, `percCategories.jsp`) return HTTP 301 to the SPA Admin shell.
See [Administration](id:admin) for the full tab list and bookmark rules.

## The four workflow-related tabs

| Tab | Deep link | What it administers |
|-----|-----------|---------------------|
| **Workflow** | `spa.jsp?entry=admin&tab=workflow` | The workflow catalog: create a workflow, edit one workflow's details, and delete a workflow |
| **Roles** | `spa.jsp?entry=admin&tab=roles` | Role membership — who belongs to each role (bulk assignment) |
| **Users** | `spa.jsp?entry=admin&tab=users` | User accounts, including **Import from Directory** for LDAP accounts |
| **Categories** | `spa.jsp?entry=admin&tab=categories` | The category tree used to classify content |

### Workflow tab

The **Workflow** tab lists workflows by **Name**, **Default**, and
**Staging Role**. Use **Create Workflow** for a new workflow and **Edit** on a
row to change its details; **Delete** removes a workflow after confirmation.
The default workflow cannot be deleted (its **Delete** button is disabled).
An empty catalog shows **No workflows found**.

### Roles and Users tabs

**Roles** is the bulk membership editor: move users between **Assigned Users**
and **Available Users**, then **Submit** — changes apply only on submit, and
**Cancel** discards them. The role editor also carries the role's
**Default homepage**. **Users** manages individual accounts (create, edit,
delete) and each user's default landing page, and is where directory accounts
are imported with **Import from Directory**. See
[Users, roles & security](id:admin-users-roles) for the step-by-step
procedures for both tabs, directory import, communities, and profile
settings.

## Admin Workflow vs. Developer Workflows

Two surfaces edit workflows, for different depths of change:

| Surface | Open from | Use it to |
|---------|-----------|-----------|
| **Admin → Workflow** | **Admin** top-nav item, **Workflow** tab | Catalog-level work: create a workflow, edit its details, delete one |
| **Developer → Workflows** | **Developer → Workflows** (`spa.jsp?entry=developer&section=workflows`) | Step- and transition-level work in the multi-tab editor: the state graph, steps and step roles, transitions (including aging, comment-required, approvals, and default transitions), notifications, allowed content types, and Object ACL |

Start in **Admin → Workflow** to create or remove a workflow, then use
[Developer Workflows](id:admin-developer-workflows) for everything inside the
workflow: adding or deleting steps and transitions, setting notify, inbox, and
ad-hoc behavior on step roles, assigning workflow actions, and managing
notification definitions. Writes on packaged workflows stay outside the
Developer chrome.

## How the pieces fit together

1. **Users** get accounts in **Admin → Users** (created locally or imported
   from the directory).
2. **Roles** collect users in **Admin → Roles**; role membership decides who
   can see communities, folders, and workflow steps.
3. **Workflows** define steps and transitions; step roles (Reader or Assignee)
   decide who can act at each step. Editors assign and edit those step roles
   under [Developer Workflows](id:admin-developer-workflows).
4. Content types are associated with workflows, and items move through steps
   with the transitions configured there. Authors trigger transitions from the
   Content Editor and Explorer — see
   [Content Explorer](id:admin-content-explorer).

## Related

- [Users, roles & security](id:admin-users-roles) — membership editing,
  directory import, communities, and profile preferences
- [Developer Workflows](id:admin-developer-workflows) — the step/transition
  editor, graph, aging transitions, and notification definitions
- [Administration](id:admin) — the Admin tools shell, its other tabs, and
  retired-host redirects
- [Scheduled Tasks & System Tools](id:admin-scheduled-tasks) — the remaining
  Admin shell tabs (tasks, logs, notifications, and diagnostic tools)
