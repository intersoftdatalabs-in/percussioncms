---
id: admin-developer-application-files
title: Developer Application Files
description: Browse and save XML application CMS/resource files from Developer Application Files chrome
version: "8.2"
order: 51
tags: [admin, developer, application-files]
---

# Developer Application Files

**Developer → Application Files** browses **CMS/resource files under a catalog XML
application** (Workbench System Design → CMS / Resource File tree). Admins can
**pick an application**, **open a relative file**, click **Edit** (acquires
the design lock), **edit the UTF-8 body** (or **Download / Replace** a binary
body), **Save** (persists and releases the lock) or **Cancel** (discards and
releases the lock),
**create/delete folders**, and **rename/move** files or folders. Paths are always
relative under the application root — clients never supply an absolute filesystem
path.

The file detail view uses the shared Workbench-style editor frame with a sticky
header, sticky Edit/Save/Cancel toolbar with a lock-status icon, and a **Content** tab containing
file metadata, text or binary editor, and design gaps.

This surface is **distinct from Developer → Server Configs** (SY-02), which edits a
fixed allow-list of named server configuration descriptors (`LOG_CONFIG`,
`NAV_CONFIG`, and peers). Application Files never writes those keys.

**Binary files** (non-UTF-8 or NUL-containing bodies) open in a download/replace
view instead of the text editor: the chrome shows a **Size** row and **Download**
/ **Replace file** actions backed by `GET/PUT …/binary?path=`. **Admin PUT** can also
**create a new file** when the relative
path does not yet exist under the application root (overwrite semantics). Listing
marks folders with `directory=true`. Admins use the file list to create a
relative folder, rename/move a path, or delete a file or folder (recursive).

## Picking the right Developer surface

Three Developer catalogs look similar in the shell but write to different
places. Confirm the target before editing:

| Surface | Deep link | What it writes |
|---------|-----------|----------------|
| **Application Files** (this page) | `spa.jsp?entry=developer&section=application-files` | CMS/resource files under one catalog XML application, by relative path |
| **Server Configs** | `spa.jsp?entry=developer&section=server-configs` | Named server configuration descriptors from a fixed allow-list |
| **File Explorer** | `spa.jsp?entry=developer&section=file-explorer` | Read-only listing of allow-listed server folders; no write or upload |

See [Developer Server Configs](id:admin-developer-server-configs) for the
descriptor allow-list and
[Developer File Explorer](id:admin-developer-file-explorer) for the read-only
server-folder browser. Do not use Application Files to change server
configuration keys, and do not use Server Configs to edit application files.

## Permissions

- Browsing the application picker, the file list, and a text or binary file
  body is available to signed-in Developer users.
- Every write requires the **Admin** role, in the SPA and on the API:
  - lock / unlock a file for editing,
  - save text content and replace a binary body,
  - download a binary body,
  - create a file, create a folder, rename/move a path, and delete a path.
- A non-Admin session hides the create-file, create-folder, rename, and
  delete controls, disables **Save** and **Download** in the detail view, and
  shows an “Admin role required” hint in place of the file-create form.
- Calling a write endpoint directly as a non-Admin returns **403**
  (“Admin role required to save application files.” on the detail save path).
  The SPA maps write failures by status: **403** forbidden, **404**
  application or file not found, **409** lock required or held by another
  user, and **400** for an invalid relative path.

## Product path — pick an application and a file

1. Sign in as **Admin** (write calls require the Admin role; non-Admin sessions
   see Save disabled in the SPA).
2. Open **Developer → Application Files**, or deep-link
   `spa.jsp?entry=developer&section=application-files`.
3. Choose an application from the catalog (same object-store applications as
   **Developer → Pipelines**). The picker lists each application by name,
   app root, and description, sorted case-insensitively by name. An empty
   catalog shows “No applications returned.”; a load failure shows an error
   status instead of an empty list.
4. Open a listed **file** row (folders are listed read-only). The file list
   shows **Name**, **Path**, and **Kind** (File or Folder), sorted by relative
   path. Folder rows are plain text and do not open a detail view; file rows
   open the detail editor. An application with no files shows “No
   CMS/resource files under this application.”
5. Metadata (application, relative path, MIME type, encoding, size) is shown
   read-only. For **text** files, the **Content** editor shows the current
   UTF-8 text (empty is allowed); files larger than **2 MB** are blocked from
   in-browser edit. **Binary** files (non-UTF-8 bodies) instead show a
   **Download** button and a **Replace file** picker — the raw bytes are
   fetched/sent as octet-stream and are never loaded into the text editor.
6. Click **Edit** (Admin). Save stays disabled until the lock is held. The
   lock-status icon shows locked/unlocked; hover it for the lock user and
   lock time, click it for a toast with lock user, lock time, and last save.
   Edit the content and click **Save**. The chrome sends
   `PUT /services/applicationfiles/{app}/content?path=` with
   `{ "ApplicationFile": { "content": "…" } }` while the lock is held, then
   releases the lock and returns to read-only. On success
   the detail refreshes from the server response and shows a saved notice. Saving
   to a path that does not yet exist under the application root **creates** that
   file (Admin only). Click **Cancel** to discard instead of saving (lock
   released, content reverts), or **Back** to leave (best-effort unlock).
   A stale or missing lock on PUT is **409**.

## Saving safely — malformed XML and unsaved changes

Two confirmations protect an edit in progress:

- **Malformed XML-like content.** Saving a path ending in `.xml`, `.xsl`, or
  `.xslt` whose body is not well-formed XML opens a **Confirm save** dialog
  (“Content may not be well-formed XML. Save anyway?” / “Saving malformed
  XML may break the application.”). Choose **Save anyway** only when the
  markup is intentionally incomplete (for example a fragment you will repair
  in the same session); otherwise cancel and fix the markup. Non-XML paths
  save without this prompt.
- **Unsaved changes on Back.** Leaving the detail view with edits that have
  not been saved asks you to discard them (“Discard unsaved application file
  changes?”). **Discard changes** releases the held lock and reverts to the
  stored body; cancelling the dialog keeps you in the editor with the lock
  still held.

After a successful save the lock is released and the editor returns to
read-only, with the save time shown in the lock-status toast. If the save
succeeds but releasing the lock fails, the editor stays in edit mode so you
can retry the release with **Cancel**; a **404** on unlock is treated as
“lock already gone” and also returns the editor to read-only.

## Product path — create, rename/move, and delete from the list

1. From the file list, Admins can enter a relative **file** path and click
   **Create file** (the chrome **Locks**, **PUTs** empty UTF-8 content, then
   opens the editor — missing paths are created, not a silent 200). Enter a
   relative folder path and click **Create folder**, **Rename / move** a row to a
   new relative path, or **Delete** a file or folder (confirm dialog). The list
   refreshes after each action.
2. Relative paths must not contain `..` segments or an absolute form; the
   chrome rejects those before any request with “Enter a relative path
   without .. or absolute form.”, and the API rejects traversal on folder
   create, delete, and rename/move with **400**.
3. **Rename / move** edits the destination path inline on the row: change the
   **New relative path** value and click **Move**, or **Cancel** to abandon
   the rename. **Delete** asks for confirmation (“Delete this application
   file or folder? This cannot be undone.”) and deletes folders recursively,
   so confirm only when every file under the folder is disposable.
4. **Binary files**: click **Download** to fetch the raw body through the browser
   (the suggested filename matches the file name). Click **Edit**, then **Replace
   file** to pick a local file and send its raw bytes (requires the same held
   lock as Save). If the replacement body is valid UTF-8 text, the file flips
   back to the text editor for subsequent edits.
5. Non-Admin sessions cannot enable Save, Download, or folder actions (SPA) and receive
   **403** from the API if they call write endpoints directly. Unknown
   applications or missing paths are **404**. Traversal / unsafe paths on folder
   create, delete, and rename/move are **400**. Missing body/content/path on the
   wire is **400**. PUT of an unsafe path remains **404** (same as GET).

## Limits

- Only files under a resolved catalog application are writable; path traversal and
  absolute paths are rejected (no arbitrary filesystem write).
- Folder create/delete and rename/move are Admin-only. Traversal is **400**;
  unknown app/path is **404**.
- Binary bodies are downloaded/replaced as raw octet-stream; they are never edited
  as text in the browser. Binary download and replace require Admin; replace also
  requires a held design lock.
- Admin PUT may create a new relative file path under the application root.
- Save requires a held design lock (POST lock). Stale lock is **409**.
- Browser editor refuses text bodies larger than 2 MB (binary bodies are not
  subject to the editor ceiling — they round-trip as bytes).

## Troubleshooting

- **“Application file locked” / save returns 409.** Another user holds the
  design lock, or your lock expired. Hover the lock-status icon for the lock
  user and lock time, wait for that user to save or cancel, then click
  **Edit** again. Do not retry **Save** without holding the lock — the editor
  keeps Save disabled for exactly this reason.
- **Save disabled with no lock error.** Either the session is not Admin
  (the detail shows an “Admin role required” hint) or **Edit** has not been
  clicked yet. Click **Edit** first; the text area stays disabled until the
  lock is held.
- **“File is too large to edit in the browser (2 MB limit).”** The text body
  exceeds the in-browser editing ceiling. Download the file through the
  binary path if it classifies as binary, edit it in a local editor, and
  replace it back; do not expect the text editor to load it.
- **Binary file will not open in the text editor.** That is by design for
  non-UTF-8 bodies: use **Download** / **Replace file** instead. If the
  replacement is valid UTF-8, subsequent visits show the text editor.
- **Create file/folder does nothing.** The path is blank, absolute, or
  contains `..`, or the session is not Admin (the forms are hidden entirely
  for non-Admins). Enter a plain relative path such as
  `ApplicationFiles/new.txt`.
- **404 after picking an application.** The application name no longer
  resolves in the catalog, or the relative path does not exist under its
  root. Go **Back to applications**, re-pick the application, and confirm
  the path spelling in the file list before retrying.
- **List shows an error instead of files.** The file-list load failed; the
  error status replaces the table. Refresh the panel and confirm the
  application still exists in **Developer → Pipelines** before retrying
  writes.

## REST

The chrome calls:

| Action | Request |
|--------|---------|
| List apps | `GET /services/pipelines` (application picker) |
| List files | `GET /services/applicationfiles/{app}` |
| Load | `GET /services/applicationfiles/{app}/content?path=` |
| Download binary | `GET /services/applicationfiles/{app}/binary?path=` (**Admin**; octet-stream bytes for `binary=true` files) |
| Lock | `POST /services/applicationfiles/{app}/lock?path=` (**Admin**) |
| Create or update | `PUT /services/applicationfiles/{app}/content?path=` (**Admin**; requires held lock; body must include `content`; missing relative path **creates** the file) |
| Replace binary | `PUT /services/applicationfiles/{app}/binary?path=` (**Admin**; raw octet-stream body; requires held lock) |
| Unlock | `POST /services/applicationfiles/{app}/unlock?path=` (**Admin**) |
| Create folder | `POST /services/applicationfiles/{app}/folders?path=` (**Admin**) |
| Delete file or folder | `DELETE /services/applicationfiles/{app}/content?path=` (**Admin**; folders are recursive) |
| Rename / move | `POST /services/applicationfiles/{app}/move` (**Admin**; body `{ "ApplicationFileMove": { "fromPath": "…", "toPath": "…" } }`) |

Integrator notes: [REST API](id:developer-rest) → Application CMS/resource files (SY-05).

## Related

- [Developer Server Configs](id:admin-developer-server-configs) — the fixed
  allow-list of server descriptors this surface never writes
- [Developer File Explorer](id:admin-developer-file-explorer) — read-only
  browsing of allow-listed server folders
- [Developer Pipelines](id:admin-developer-pipelines) — the catalog that
  supplies the application picker on this surface
