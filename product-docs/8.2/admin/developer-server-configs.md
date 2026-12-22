---
id: admin-developer-server-configs
title: Developer Server Configs
description: Edit and save allow-listed server configuration file bodies from Developer Server Configs chrome
version: "8.2"
order: 50
tags: [admin, developer, server-configs]
---

# Developer Server Configs

**Developer → Server Configs** lists the fixed allow-listed server configuration
files (Workbench system design / `PSConfigurationTypes`). Admins can **open a
row**, acquire the design-session lock, **edit the file body**, and **Save
configuration**. The catalog key and on-disk file name stay read-only; clients
never supply a filesystem path.

The detail view uses the shared Workbench-style editor frame with a sticky
header, a sticky **Edit / Save / Cancel** toolbar with a lock-status icon, and a
single **Content** tab containing configuration metadata, body editor, and
design gaps.

Configuration **create** (adding new types outside the allow-list) remains a
design gap on this surface (`CFG_CREATE_UNSUPPORTED`). Locking prevents silent
overwrite: save requires a held design-session lock; another user's lock is a
**409** conflict.

## Allow-listed configuration keys

The catalog is exactly the `PSConfigurationTypes` enum. Display names come from
the server; the key is the enum name and the file is the on-disk descriptor
name.

| Key | File | Display name |
|-----|------|--------------|
| `SERVER_PAGE_TAGS` | `serverPageTags.xml` | Server page tags |
| `TIDY_CONFIG` | `tidy.properties` | Tidy properties |
| `LOG_CONFIG` | `log4j.xml` | Logging configuration |
| `NAV_CONFIG` | `Navigation.properties` | Navigation properties |
| `WF_CONFIG` | `rxworkflow.properties` | Workflow properties |
| `THUMBNAIL_CONFIG` | `addThumbnailURL.properties` | Thumbnail URL properties |
| `SYSTEM_VELOCITY_MACROS` | `sys_assembly.vm` | System Velocity macros |
| `USER_VELOCITY_MACROS` | `rx_assembly.vm` | User Velocity macros |
| `AUTH_TYPES` | `authtypes.properties` | Auth types |

## Permissions

- Opening the Developer module requires the **Admin** or **Designer** role
  (the Developer route gate). The REST layer is authoritative.
- Listing and reading configuration metadata/body are readable by signed-in
  Developer users; the **lock**, **unlock**, and **update** endpoints require
  the **Admin** role and return **403** for non-Admin callers.
- A Designer can open the catalog and detail view, but **Edit** (lock) and
  **Save** fail with a permission error naming the Admin requirement.

## Product path — browse, edit, and save

1. Sign in as **Admin** for editing (write calls require the Admin role).
2. Open **Developer → Server Configs**, or deep-link
   `/cm/app/developer/server-configs` /
   `spa.jsp?entry=developer&section=server-configs`.
3. The catalog table lists **Name**, **Key**, and **File**. Rows are sorted
   case-insensitively by display name (falling back to the key); rows with a
   blank key are omitted. Loading, empty, and load-error states render in place.
4. Open a listed row (for example **Logging configuration** / `LOG_CONFIG`).
   The **Content** tab shows metadata (key, file name, MIME type, encoding)
   read-only, the body editor (monospace text area; empty is allowed), and the
   **Design gaps (not in this API yet)** list. The body editor is disabled until
   the lock is held.
5. Click **Edit**. The chrome sends
   `POST /services/serverconfigs/{name}/lock`. The design-session lock is
   self-only (30-minute lock; re-locking from the same user/session extends it).
   If another user holds the lock the panel shows a conflict (HTTP **409**) with
   the locker name when available and a **Retry** option. The lock-status icon
   shows locked/unlocked; hover it for the lock user and lock time, click it for
   a toast with lock user, lock acquisition time, and last save.
6. Edit the content and click **Save**. Save stays disabled until the lock is
   held and the content differs from the loaded body. The chrome sends
   `PUT /services/serverconfigs/{name}` with `{"ServerConfig":{"content":"…"}}`
   while the lock is held, then releases the lock and returns to read-only. On
   success the detail refreshes from the server response and shows the notice
   **Saved. Lock released.** If the save succeeds but the release call fails
   (other than a 404, which is treated as already released), the editor stays
   in edit mode with an error so **Cancel** can retry the release.
7. Click **Cancel** to discard instead of saving: the chrome unlocks, restores
   the loaded content, and shows **Changes discarded. Lock released.**
8. Click **Back to list** to leave; the chrome performs a best-effort unlock so
   the operator is not trapped on a stale lock.

## Validation and limits

- Only allow-listed enum keys are writable; the key must match
  `[A-Za-z0-9_]+`. Path traversal and unknown names are **404** (no arbitrary
  filesystem write).
- Empty file content is allowed. A missing body or missing `content` field is
  **400** (validated before the Admin check so a malformed body is not reported
  as 403).
- You cannot create a new configuration type from this chrome.
- Save requires the lock to be held for this user and session; an unlocked save
  or another user's lock is **409** and the lock is never stolen.
- Another user's lock is not released by unlock (**409**).

## Troubleshooting

| Symptom | Likely cause | What to do |
|---------|--------------|------------|
| **Admin role required to save server configurations.** / **403** | Signed in as Designer or non-Admin | Sign in with an Admin account to lock, unlock, or save. |
| **Configuration is locked by another user.** / **Could not start editing: locked by `<user>`.** (**409**) | Another session holds the design-session lock | Wait for the lock holder to save/cancel or for the 30-minute lock to expire, then use **Retry**. |
| **Lock the configuration before saving.** | Save attempted without a held lock (for example after a release failure) | Click **Edit** to re-acquire the lock, then **Save** or **Cancel**. |
| **Configuration not found or not allow-listed.** (**404**) | Key is not a `PSConfigurationTypes` enum name, or an unsafe key was supplied | Use a row from the catalog; do not type paths or arbitrary names. |
| **Could not save configuration.** (**400**) | Request body was missing `content` or was not wrapped in the `ServerConfig` root | Send `{"ServerConfig":{"content":"…"}}`. |
| **Could not unlock configuration.** | Release call failed after a save or cancel | Retry **Cancel**; a 404 means the lock is already gone and is treated as released. |
| **No server configs returned.** | Server returned an empty catalog | Check the server adaptor/configuration; the list is fixed by the enum. |
| **Could not load server configs.** | Read failure or non-Admin error from REST | Refresh and check the server log; confirm role and session. |

## REST

The chrome calls:

| Action | Request | Permission |
|--------|---------|------------|
| List | `GET /services/serverconfigs` | Signed-in Developer user |
| Load | `GET /services/serverconfigs/{name}` | Signed-in Developer user |
| Lock | `POST /services/serverconfigs/{name}/lock` | **Admin**; returns lock summary (`locker`, `session`, `lockAcquiredTime`) |
| Unlock | `POST /services/serverconfigs/{name}/unlock` | **Admin**; **204** |
| Update | `PUT /services/serverconfigs/{name}` | **Admin**; requires held lock; body must include `content` under the `ServerConfig` root |

Status mapping: **400** missing body/content or unsafe value; **403** Admin
required; **404** unknown or non-allow-listed key; **409** lock required, held
by another user, or another user's lock on unlock; **503** adaptor not
configured; **500** save/read failure.

## Related

- [Developer shell](id:developer-shell-ia)
- [Developer Application Files](id:admin-developer-application-files) — distinct
  surface for XML application CMS/resource files (SY-05)
- [REST API](id:developer-rest)
