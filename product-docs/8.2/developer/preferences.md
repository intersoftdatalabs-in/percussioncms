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

## Access and permissions

- The Developer shell route requires the **Admin** or **Designer** role; a
  user without either is redirected to `/home`.
- The preference belongs to the signed-in user (`sys_preferences` category,
  `private` context). The preferences REST surface itself is not Admin-gated;
  it reads and writes the current session user's preferences.
- Saving requires a signed-in user name from the SPA bootstrap. If none is
  available, the editor shows **Signed-in user is required to save
  preferences.** and Save is disabled.

## Editor layout

- **Source line** — **Source: saved user preference** when a valid stored
  template was loaded, or **Source: system default (no preference stored)**
  when no preference exists yet (or the stored value is empty/invalid).
- **Template table** — columns **Principal / name**, **Type**, two permission
  layers, and a per-row **Remove** button:
  - **Design access**: **Read**, **Update**, **Delete**, **Modify ACL**
    (`READ`, `UPDATE`, `DELETE`, `OWNER`).
  - **Runtime visibility**: **Visible** (`RUNTIME_VISIBLE`).
  The permission checkboxes use the same two layers as Object ACL on a design
  object.
- **Add entry form** — **Principal name** (placeholder **Role, user, or
  community name**), **Type** (defaults to `ROLE`), and **Add entry**. The
  button stays disabled until the name is non-blank, and while a save is in
  progress; pressing Enter in the name field adds the row.
- While loading, the section shows **Loading default ACL template...**.
- An empty table shows **No template entries — add principals below or reset
  to system default.**

The system default template is:

| Principal | Type | Permissions |
|-----------|------|-------------|
| **Default** | USER | Read, Update, Delete, Modify ACL (Visible off) |
| **AnyCommunity** | COMMUNITY | Visible on |

These match the Workbench / design-WS seed (`PSSystemDesignWs`
default ACL entries plus product-common `AnyCommunity` runtime visibility).

## Edit and save

1. Change a principal name, switch its **Type** (`ROLE`, `USER`, `COMMUNITY`,
   or `GROUP`), or toggle any permission checkbox in the table. Inputs and
   buttons are disabled while a save is in progress.
2. To add a row, type a **Principal name**, choose its **Type**, and click
   **Add entry** (or press Enter). A new entry starts with **Read** checked.
   A duplicate of the same name and type (case-insensitive) is rejected with
   **A template entry with that name and type already exists.** A row with
   the same name but a different type is allowed.
3. **Remove** drops the draft row. **Reset to system default** replaces the
   editor contents with the system default template and shows **Editor reset
   to system default template (not saved yet).** — nothing is persisted until
   Save.
4. Click **Save default ACL template**. Save is disabled while a save is in
   progress, while there are no unsaved changes, or when no signed-in user is
   available. While saving the button reads **Saving template...**.
5. On success the panel shows **Default ACL template saved.**, reloads the
   saved baseline, and the source line switches to **Source: saved user
   preference**. On failure the draft is kept, the baseline is unchanged, and
   the error shows **Could not save default ACL template preference.** with the
   HTTP status and message when available (or the session-expired message for
   a session redirect error).

Validation and failure behavior:

- Blank-name rows are dropped before save. A template with no remaining
  entries is rejected with **Template must include at least one entry before
  save.** and is not sent.
- Saving requires a signed-in user; otherwise the editor shows **Signed-in
  user is required to save preferences.**
- If loading the preference fails, the editor shows **Could not load default
  ACL template preference.** with the HTTP status when available, keeps the
  system default template loaded so you can still edit and save once the API
  is available, and leaves the source line on **Source: system default (no
  preference stored)**. A session redirect error shows a session-expired
  message instead.

## Loading, parsing, and fallback chain

The panel loads the template in this order:

1. `GET /services/preferences/developer.defaultObjectAclTemplate`. A **404**,
   missing body, or blank `value` is treated as “not stored”. If the named
   read throws another error (for example HTTP 500), the panel shows the load
   error and keeps the system default in the editor.
2. If the named value is absent or cannot be parsed, `GET
   /services/preferences/` lists the current user's preferences and matches
   the name case-insensitively; the matching entry's value is parsed.
3. If the list item is present but was shaped too loosely for the strict
   named-read unwrap, the list item is re-unwrapped leniently and parsed.
4. Otherwise the editor uses the system default template and reports **Source:
   system default (no preference stored)**.

Stored value format:

```json
{
  "version": 1,
  "entries": [
    { "name": "Default", "type": "USER", "permissions": ["READ", "UPDATE", "DELETE", "OWNER"] },
    { "name": "AnyCommunity", "type": "COMMUNITY", "permissions": ["RUNTIME_VISIBLE"] }
  ]
}
```

Parsing details:

- Accepts a JSON string or an already-parsed object (some GET paths deliver
  `value` as an object; parsing the object directly avoids dropping Runtime
  visibility on reload).
- Invalid JSON, a non-object root, or a missing `entries` array is treated as
  invalid and falls back to the next step (system default at the end).
- Each entry needs a non-blank trimmed name and a type of `ROLE`, `USER`,
  `COMMUNITY`, or `GROUP` (case-insensitive, stored uppercase); entries
  without either are dropped.
- Permissions are trimmed, uppercased, blank values dropped, and duplicates
  removed. The editor only renders checkboxes for the five layered
  permissions; any unrecognized permission string is preserved in the stored
  value but is not shown as a column.
- An `entries: []` value parses as a valid saved template with an empty table;
  the source line reports the saved preference while the empty-table message
  shows, and Save stays disabled until a row is added or the template is
  reset.
- Serialization always writes `version: 1` with trimmed names and normalized
  types/permissions.

## What the template applies to

Entries are merged onto the owner ACL after **Create ACL** on an object that
has none. The Developer Object ACL editor performs this merge client-side:

1. It creates the ACL with the owner entry you supplied.
2. It loads the default ACL template (the same fallback chain as the
   Preferences panel).
3. If the template has at least one entry, template entries whose name does
   not already exist on the ACL are added; existing principals are kept as-is
   (matched by case-insensitive name, so the owner created in step 1 is
   preserved), and template entries with blank names are skipped.
4. If any entry was added, the merged ACL is saved and reloaded; the notice
   reads **Object ACL created and default template applied.** If no entry was
   added only the base create notice shows. If the template could not be
   loaded or the merge save failed, the ACL create still stands and the
   editor shows **ACL created, but could not apply the default ACL template.**

Important limits of “what the template applies to”:

- Template rows only **add missing names**. An existing ACL entry is never
  rewritten or removed, and a template row whose name already exists is
  skipped even if its type differs.
- The template is consulted **only at Create ACL** for an object that has no
  ACL. It does not modify existing ACLs, does not retroactively update ACLs
  created earlier, and is not applied by server-side/REST ACL creation — only
  the Developer WebUI create flow merges it.
- Runtime visibility is granted only when the template entry includes
  **Visible** (`RUNTIME_VISIBLE`); design permissions (`READ`, `UPDATE`,
  `DELETE`, `OWNER`) do not imply runtime visibility.
- To edit the ACL of an existing design object, use its detail editor as
  documented in [Object ACL & default template](id:admin-object-acl).

## Storage and REST

The template is stored as the per-user preference
`developer.defaultObjectAclTemplate` (category `sys_preferences`, context
`private`) through the shared preferences REST surface:

| Purpose | Request | Notes |
|---------|---------|-------|
| Load the named preference | `GET /services/preferences/{name}` | Returns a `UserPreference` (root-wrapped) with an empty `value` when the preference is unset — not a 404. The client treats blank values (and 404) as unset and then falls back to the preference list. |
| Fallback list | `GET /services/preferences/` | Returns the current user's preferences; an empty list (not 404) when none are stored. Accepts bare array, `UserPreferenceList`, or nested JAXB envelopes; matches the preference name case-insensitively. |
| Save the preference | `PUT /services/preferences/` | Body is root-wrapped: `{ "UserPreference": { "name": "developer.defaultObjectAclTemplate", "value": "<json string>", "category": "sys_preferences", "context": "private", "userName": "<signed-in user>" } }`. The resource defaults a blank `category` to `sys_preferences` and a blank `context` to `private`. Returns the saved `UserPreference`; **404** when no preference/user is found, **500** on unexpected errors. |

The same resource also exposes `PUT /services/preferences/all` (bulk save),
`DELETE /services/preferences/`, and `GET`/`PUT`/`DELETE` variants; the
Developer Preferences panel uses only the single-item `PUT` above.

## Limits and cautions

- The template is per-user and private — it is not a shared site policy and
  does not affect other administrators.
- There is no entry-count cap on the template beyond the practical size of a
  preference value; Save requires at least one non-blank entry.
- The template is consumed on the client at Create ACL time, so changes take
  effect for subsequent Create ACL actions after Save (and a page reload is
  not required to save, only to refetch if another session changed the
  preference).
- **Reset to system default** is draft-only until you click **Save default ACL
  template**.
- A stored template with `entries: []` is accepted by parsing but cannot be
  saved again from the editor until a row is added or reset to the system
  default.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| **Save default ACL template** stays disabled | No unsaved changes, a save is in progress, or no signed-in user | Edit a row/reset, wait for the save to finish, or reload after signing in |
| Source line stays **Source: system default (no preference stored)** after saving | Save failed (error banner shows status/message), or the stored value failed parsing | Read the error banner; confirm the signed-in user; check the stored value is valid template JSON |
| **Visible** is unchecked after reload | Saved value dropped runtime visibility because the stored object/value was not parsed correctly, or the preference never persisted | Confirm you are still signed in, re-check **Visible**, save again; the loader falls back to the preference list to recover saved values |
| **A template entry with that name and type already exists.** | Adding a principal name+type already in the table | Edit the existing row instead, or use a different type |
| **Template must include at least one entry before save.** | Every row was removed or blank-named | Add at least one row or **Reset to system default** |
| Load error with HTTP status but editor still shows rows | Preference read failed (network/500) | Editor keeps the system default so you can still edit and save once the API is reachable; fix the session/API issue and retry |
| Template not applied to an existing object ACL | Template only merges on **Create ACL** for an object with no ACL, and only adds missing names | Edit the object's ACL directly; check the owner name is not already present in the template |
| New ACL exists but notice says **ACL created, but could not apply the default ACL template.** | Template load or merge save failed after the ACL was created | Open the object ACL and add the missing entries manually; verify preferences API availability and retry on the next create |

## Verification checklist

1. Open **Developer → Preferences**; the template table loads (system default
   first run) with no console errors and the source line matches state.
2. Add an entry (starts with **Read**); confirm duplicate name+type is
   rejected and an empty table Save is blocked with the minimum-entry message.
3. Toggle a permission (including **Visible**) and save: **Default ACL
   template saved.**, the source line switches to saved, and a full page
   reload keeps the same values.
4. **Reset to system default** shows the reset notice; leaving without Save
   leaves the stored template unchanged.
5. On a design object with no ACL, click **Create ACL**: the created ACL keeps
   the owner and adds the template's missing principals; the notice reflects
   whether the template was applied. An existing ACL on another object is
   unchanged.
6. Negative check: a non-Admin, non-Designer user is redirected away from the
   Developer route; a session with no bootstrap `userName` has Save disabled
   (the save guard reports **Signed-in user is required to save
   preferences.**).

## Related

- [Object ACL & default template](id:admin-object-acl)
- [Developer shell](id:developer-shell-ia)
- [REST API — User preferences](id:developer-rest)
