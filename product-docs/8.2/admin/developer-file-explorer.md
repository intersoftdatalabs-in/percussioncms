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
**Developer → File Explorer**. Listing is **read-only**. Drag-drop into CMS and
file write/upload are not available on this surface.

This is **not** Developer Server Configs (SY-02) and **not** XML application
CMS/resource files (SY-05).

## Configure allow-listed roots

In `rxconfig/server.properties`:

```properties
fileExplorer.allowListedRoots=rx_resources=rx_resources;drop=/absolute/path/to/drop
```

- Each entry is `id=path` separated by `;`. The semicolon is a **reserved delimiter** and
  must not appear inside a configured path (a path with `;` is split and the leftover
  token is ignored).
- `id` is the catalog token used in REST (`letters`, digits, `_`, `-`; starts with a letter).
- Relative `path` values resolve against the CMS install root.
- Entries that contain `..` are ignored.
- Child names that contain `:` are skipped (cross-platform: `:` is a Windows drive marker
  even though it is legal in Linux filenames).
- If the property is missing or empty, `GET /services/fileexplorer` returns an empty list
  — the server does not walk the filesystem.

Restart the CMS after changing the property.

## Developer SPA

1. Sign in as **Admin**.
2. Open **Developer** and select the **File Explorer** tab
   (`/cm/app/developer/file-explorer`).
3. The table lists configured roots: display name, catalog `id`, and **On server**
   (`exists`: Present / Missing). Responses never show the server filesystem path.
4. Open a root to list immediate children. Directories open; files open a
   **read-only preview** (UTF-8 text, size-capped) with **Download**. Use the
   breadcrumb or **Up one folder** to move.
5. If no roots are configured, the panel is empty until
   `fileExplorer.allowListedRoots` is set and the CMS is restarted.

The preview pane shows the file name and relative path, a truncation notice when
the file exceeds the preview cap, or a binary notice (no text shown) for
non-text files — with **Download** available in every state. The preview is
strictly read-only: there is no editor, save, upload, or rename on this surface.

Non-Admin users receive **403** from REST; the panel shows a load error.

## REST (Admin)

| Action | Request |
|--------|---------|
| List roots | `GET /services/fileexplorer` |
| List children | `GET /services/fileexplorer/{rootId}/children?path=` |
| Preview file | `GET /services/fileexplorer/{rootId}/content?path=` |
| Download file | `GET /services/fileexplorer/{rootId}/download?path=` |

Omit `path` (or send blank) to list the root. Relative paths use `/`. Unsafe paths
(`..`, absolute, drive letter, UNC, symlinks escaping the root) are **400**.
Unknown roots, missing paths, and directories are **404** (preview/download of a
directory is 404, not a listing). Preview responses carry `{ name, relativePath,
size, truncated, binary, contentType, content }`; `content` is UTF-8 text capped
at 256 KiB (`truncated: true` beyond that) and omitted for binary files
(`binary: true`). Download streams `application/octet-stream` with a
`Content-Disposition` attachment filename and refuses files over 64 MiB
(**413**). Responses never include the raw filesystem path.

Non-Admin is **403**.

Integrator notes: [REST API](id:developer-rest).
