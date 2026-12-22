---
id: admin-developer-file-explorer
title: Developer File Explorer
description: Admin REST browse of allow-listed File Explorer roots (not SY-05 application files or SY-02 server configs)
version: "8.2"
order: 51
tags: [admin, developer, file-explorer]
---

# Developer File Explorer

**File Explorer** browse (classic Workbench supporting navigator) is an **Admin**
catalog of **allow-listed** server directories. Operators open it from
**Developer → File Explorer**. Listing and file preview/download are
**read-only**. Drag-drop into CMS, upload, rename, and file write are not
available on this surface.

This is **not** Developer Server Configs (SY-02), **not** XML application
CMS/resource files (SY-05, see Developer Application Files), and **not**
Database Explorer (JDBC metadata).

## Permissions

Every File Explorer REST endpoint (roots, children, preview, download) requires
the **Admin** role. Non-Admin callers receive **403**; the panel shows a load
error. The Developer route accepts Admin or Designer, so a Designer can open the
tab but the catalog fails to load with the REST error.

## Configure allow-listed roots

In `rxconfig/server.properties`:

```properties
fileExplorer.allowListedRoots=rx_resources=rx_resources;drop=/absolute/path/to/drop
```

- Each entry is `id=path`, separated by `;`. An entry without `=` is skipped.
- The semicolon is a **reserved delimiter** and must not appear inside a
  configured path (a path containing `;` is split and the leftover token is
  ignored).
- `id` is the catalog token used in REST and must match
  `[A-Za-z][A-Za-z0-9_-]{0,63}`. The display name shown in the catalog is the
  catalog id.
- Relative `path` values resolve against the CMS install root; absolute paths
  (including drive-letter paths) are used as written.
- Entries whose configured path contains `..` are ignored, as are malformed or
  blank entries.
- Symlinked children are skipped in directory listings. Child names that fail
  path validation (for example containing `:`, `.`/`..`, or unsafe filename
  characters) are skipped (cross-platform: `:` is a Windows drive marker even
  though it is legal in Linux filenames).
- If the property is missing or empty, `GET /services/fileexplorer` returns an
  empty list — the server does not walk the filesystem.

Restart the CMS after changing the property.

## Developer SPA

1. Sign in as **Admin**.
2. Open **Developer** and select **File Explorer**
   (`/cm/app/developer/file-explorer`, alias `fileexplorer`).
3. The roots table lists configured roots: **Name** (display name),
   **Id**, and **On server** (**Present** / **Missing** from `exists`). Rows are
   sorted case-insensitively by display name. Responses never show the server
   filesystem path.
4. Open a root to list immediate children: **Name**, **Type**
   (**Directory** / **File**), and **Size (bytes)** (`—` for directories or when
   unknown). Directories sort before files, then by name case-insensitively.
   Use the breadcrumb (root name plus path segments; the current segment is
   disabled), **Up one folder** (shown when inside a subfolder), or **Back to
   roots** to navigate.
5. Directories open in place; files open a **read-only preview** pane titled
   **File preview (read-only)** with the relative path and **Close preview**.
   The pane shows loading/error states, a truncation notice when the file
   exceeds the preview cap (`Preview shows the first N bytes of M bytes.`), a
   binary notice for non-text files (`Binary file — preview is not shown.
   Download to inspect the raw bytes.`), `This file is empty.` for zero-byte
   text files, or the UTF-8 text body (scrollable, capped height).
6. **Download** streams the raw file bytes to the browser as an attachment
   (`Preparing download...` while in flight). Download is available for every
   preview state, including binary and truncated files. Switching to another
   file or closing the preview discards a stale in-flight preview/download so
   its result cannot overwrite the newly shown file.
7. If no roots are configured, the panel shows the empty state until
   `fileExplorer.allowListedRoots` is set and the CMS is restarted.

The preview is strictly read-only: there is no editor, save, upload, or rename
on this surface.

## Validation and limits

- Relative paths in REST use `/` and must not contain `..`, `.`, empty
  segments, a leading `/`, a drive letter, a UNC prefix, a backslash, or a `:`
  segment. Unsafe paths or unsafe root ids are **400**. The SPA validates the
  same shape before sending (`Invalid File Explorer path` / `Invalid File
  Explorer root`).
- Unknown roots, missing paths, and directories on preview/download are **404**
  (preview/download of a directory is 404, not a listing). Traversal and symlink
  escapes are rejected; the resolved real path must stay under the root.
- Preview responses carry `{ name, relativePath, size, truncated, binary,
  contentType, content }`. `content` is UTF-8 text capped at **256 KiB**
  (`truncated: true` beyond that) and omitted for binary files
  (`binary: true`). Binary detection sniffs the leading **8 KiB** for NUL bytes
  and also treats non-UTF-8 content as binary.
- Download forces `application/octet-stream` with a sanitized
  `Content-Disposition` attachment filename and refuses files over **64 MiB**
  (**413**).
- Responses never include the raw filesystem path.

## Troubleshooting

| Symptom | Likely cause | What to do |
|---------|--------------|------------|
| **No File Explorer roots are configured.** | Property missing/empty, malformed entries, or CMS not restarted | Set `fileExplorer.allowListedRoots=id=path` (relative to the CMS install root or absolute) and restart the CMS. |
| **On server** shows **Missing** | Configured directory does not exist or is not a directory | Fix the path in `server.properties` (avoid `..` and `;`) and restart the CMS. |
| Folder appears empty | Directory has no listable children, or children were skipped (symlinks, unsafe names) | Check the directory on the server; unsafe/symlinked names are intentionally hidden. |
| **Binary file — preview is not shown.** | File is non-text (NUL in the leading 8 KiB or invalid UTF-8) | Use **Download** to inspect the raw bytes. |
| Truncated preview notice | File is larger than the 256 KiB preview cap | Use **Download** for the full file (up to the 64 MiB download cap). |
| **Could not download the file.** (**413**) | File exceeds 64 MiB | Retrieve the file from the server outside File Explorer. |
| **Invalid File Explorer path** / **Invalid path** (**400**) | Path contains traversal, absolute/drive/UNC form, backslash, or `:` segment | Use a relative path from the root with `/` separators only. |
| **Could not list this folder.** / **Could not load the file preview.** (**404**) | Path disappeared or points to a directory | Refresh the folder; preview/download only regular files. |
| **403** / load error | Signed in without the Admin role | Sign in as Admin. |
| **Could not load File Explorer roots.** (**500** / **503**) | REST/adaptor error | Check the server log and adaptor configuration. |

## REST (Admin)

| Action | Request |
|--------|---------|
| List roots | `GET /services/fileexplorer` |
| List children | `GET /services/fileexplorer/{rootId}/children?path=` |
| Preview file | `GET /services/fileexplorer/{rootId}/content?path=` |
| Download file | `GET /services/fileexplorer/{rootId}/download?path=` |

Omit `path` (or send blank) to list the root. Status mapping: **400** unsafe
path or root id; **403** Admin required; **404** root/path/file not found or a
directory on preview/download; **413** download exceeds the cap; **503** adaptor
not configured; **500** read failure. Error bodies do not echo raw filesystem
paths.

## Related

- [Developer Application Files](id:admin-developer-application-files) — XML
  application CMS/resource files (SY-05, writable with lock)
- [Developer Server Configs](id:admin-developer-server-configs) — allow-listed
  server configuration descriptors (SY-02)
- [Developer Database Explorer](id:admin-developer-database-explorer) — JDBC
  metadata browse
- [Developer shell](id:developer-shell-ia)
- [REST API](id:developer-rest)
