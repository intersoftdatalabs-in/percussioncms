---
id: developer-preferences
title: Developer Preferences
description: Per-user Developer Preferences — edit the default object ACL template applied to newly created object ACLs
version: "8.2"
order: 60
tags: [developer, security, acl, preferences]
---

# Developer Preferences

**Developer → Preferences** (`spa.jsp?entry=developer&section=preferences`)
holds per-user preferences for design-time tools. The panel sits under the
**System** domain in the Developer shell domain tree. Its **Security** section
edits the **default object ACL template** applied when you create an object
ACL.

The template is a personal preference for the signed-in user; it does not
change another user's template. Per-object ACL editing remains on each design
object's detail panel — see
[Object ACL & default template](id:admin-object-acl).

## Editor layout

- **Source line** — **Source: saved user preference** when a stored template
  was loaded, or **Source: system default (no preference stored)** when no
  preference exists yet (or the stored value is empty/invalid).
- **Template table** — columns **Principal / name**, **Type**, **Design
  access** (Read, Update, Delete, Modify ACL), **Runtime visibility**
  (Visible), and a per-row **Remove** button. Permission checkboxes use the
  same two layers as Object ACL.
- **Add entry form** — **Principal name** (placeholder **Role, user, or
  community name**), **Type**, and **Add entry**. The button stays disabled
  until the name is non-blank; pressing Enter in the name field adds the row.

The system default template is:

| Principal | Type | Permissions |
|-----------|------|-------------|
| **Default** | USER | Read, Update, Delete, Modify ACL (Visible off) |
| **AnyCommunity** | COMMUNITY | Visible on |

## Edit and save

1. Change a principal name, switch its **Type** (`ROLE`, `USER`, `COMMUNITY`,
   or `GROUP`), or toggle any permission checkbox in the table.
2. To add a row, type a **Principal name**, choose its **Type**, and click
   **Add entry** (or press Enter). A new entry starts with **Read** checked.
   A duplicate of the same name and type (case-insensitive) is rejected with
   **A template entry with that name and type already exists.**
3. **Remove** drops the draft row. **Reset to system default** replaces the
   editor contents with the system default template and shows **Editor reset
   to system default template (not saved yet).** — nothing is persisted until
   Save.
4. Click **Save default ACL template**. Save is disabled while a save is in
   progress, while there are no unsaved changes, or when no signed-in user is
   available. While saving the button reads **Saving template...**.
5. On success the panel shows **Default ACL template saved.**, reloads the
   saved baseline, and the source line switches to **Source: saved user
   preference**.

Validation and failure behavior:

- Blank-name rows are dropped before save. A template with no remaining
  entries is rejected with **Template must include at least one entry before
  save.** and is not sent.
- Saving requires a signed-in user; otherwise the editor shows **Signed-in
  user is required to save preferences.**
- If loading the preference fails, the editor keeps the system default
  template loaded so you can still edit and save once the API is available;
  the failure is shown with the HTTP status when available. A session
  redirect error shows a session-expired message instead.

## What the template applies to

Entries are merged onto the owner ACL after **Create ACL** on an object that
has none (existing principals are kept, and matching names are not duplicated).
Template rows only add missing names. To edit the ACL of an existing design
object, use its detail editor as documented in
[Object ACL & default template](id:admin-object-acl).

## Storage and REST

The template is stored as the per-user preference
`developer.defaultObjectAclTemplate` (category `sys_preferences`, context
`private`) through the shared preferences REST surface:

| Purpose | Request |
|---------|---------|
| Load the named preference (falls back to the preference list when the named read is missing/empty) | `GET /services/preferences/{name}` then `GET /services/preferences/` |
| Save the preference | `PUT /services/preferences/` with a `UserPreference` for the signed-in user |

The stored value is JSON of the form:

```json
{ "version": 1, "entries": [ { "name": "Default", "type": "USER", "permissions": ["READ", "UPDATE", "DELETE", "OWNER"] } ] }
```

Integrator notes: [REST API — User preferences](id:developer-rest).

## Related

- [Object ACL & default template](id:admin-object-acl)
- [Developer shell](id:developer-shell-ia)
- [REST API](id:developer-rest)
