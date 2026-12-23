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

#### Workflow editor

**Create Workflow** opens the editor for a new workflow; **Edit** on a row loads
the full workflow, including its step list. The catalog-level fields are:

- **Name** — the workflow's primary key. It can be set when creating a workflow
  and is disabled (not editable) when editing an existing one.
- **Make default** — marks the workflow as the default workflow. New content
  types without an explicit workflow land on the default.
- **Staging role** — the role whose members see the workflow's staging state,
  chosen from existing roles (`-- None --` leaves it unset).
- **Step list** — the workflow's steps in order, with their step roles. Step
  detail such as transitions, notifications, and Object ACL belongs to the
  Developer editor (below); the Admin editor is for catalog-level create, edit,
  and delete plus basic step ordering.
- **Assign to sites** — for an existing workflow, a site-assignment dialog
  controls which sites the workflow is available on.

Saving keeps the **Name**, **Default**, and **Staging Role** columns accurate;
server failures appear in an error banner at the top of the tab and the editor
stays open. **Delete** asks for confirmation naming the workflow, and the
default workflow's **Delete** button is disabled. To remove it, edit another
workflow, enable **Make default**, save, then delete the former default.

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

#### Role editor details

The role editor carries the role **Name** and **Description**, the
**Assigned Users** / **Available Users** move lists (available users are all
users minus the assigned ones), and a **Default homepage** selector. The
homepage is canonicalized to a known landing view (`Home` when unset) and is
where members of the role land after sign-in when no per-user landing page
overrides it. Buttons disable while a save is in flight, and failures show in
an inline error region inside the editor.

Deleting a role first asks the server to validate the deletion: if other
objects still depend on the role, the server's explanation is shown verbatim in
the tab's error banner (the request returns HTTP `409`) and the role is kept.
Only a clean validation proceeds to the delete.

#### User editor details

The user editor carries **User name**, **Email**, **Password** with a
**Confirm password** field, a **Default landing page** selector (with helper
text explaining that it overrides the role homepage), and one checkbox per
role for direct membership. Deleting a user asks for confirmation naming the
account; server failures appear in the tab's error banner. **Import from
Directory** opens the LDAP import dialog for bringing directory accounts into
the **Users** list.

### Categories tab

The **Categories** tab edits the single global category tree (there is no
per-site tree segment in this tab). The supported operations are: add a root
category, add a child category under a node, move a node up or down among its
siblings, and delete a user-created node (deletion asks for confirmation
naming the category). There is no rename control in this tab. Every change
saves the whole tree to the server immediately; there is no separate Save
step, and a failed save shows an error and keeps the last saved tree in place.
Nodes that ship with the product (system nodes, which carry no creator
metadata) are marked with a lock indicator and offer no **Delete** button; a
node that cannot be selected for classification shows a `(Selectable: No)`
marker next to its title. When another user holds the tree lock, a lock banner
names the situation and the editing controls are hidden until the lock is
released.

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
