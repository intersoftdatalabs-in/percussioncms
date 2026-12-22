---
id: admin-developer-api-keys
title: Developer API Keys
description: Register, edit, and revoke Developer API keys with least-privilege presets from Developer API Keys chrome
version: "8.2"
order: 47
tags: [admin, developer, api-keys, security]
---

# Developer API Keys

**Developer → API Keys** registers named API keys and edits the scope set each
key holds. Scopes are product-defined (content, assets, design, publishing,
sites, admin); the registry stores only which scopes each named key holds. There
is no Workbench twin for API keys — this editor is the system of record for key
scope assignments.

Only callers with the **Admin** role can view or edit key scopes. Non-Admin
callers receive **403** on every endpoint, and the panel shows the Admin
requirement message. Deep link: `/cm/app/developer/api-keys` (aliases
`apikeys`, `api-scopes`).

## Scope catalog

The assignable scopes are grouped for display in this fixed order: **content**,
**assets**, **design**, **publishing**, **sites**, **admin** (unknown groups
sort last).

| Group | Scope key | Name | Description |
|-------|-----------|------|-------------|
| content | `content:read` | Read content | Read content items and folders |
| content | `content:write` | Write content | Create and update content items |
| content | `content:delete` | Delete content | Delete content items |
| assets | `asset:read` | Read assets | Read binaries and images |
| assets | `asset:write` | Write assets | Upload and update binaries |
| design | `template:read` | Read templates | Read template and slot designs |
| design | `template:write` | Write templates | Create and update template designs |
| publishing | `publish` | Publish | Submit editions and publish sites |
| publishing | `publish:status` | Publishing status | Read publishing history and queue status |
| sites | `site:read` | Read sites | Read site and section trees |
| sites | `site:write` | Write sites | Create and update sites |
| admin | `user:read` | Read users | Read users and role membership |
| admin | `system:config` | System config | Change server configuration (Admin only) |

## Least-privilege presets

The editor offers presets from least to most privilege. A preset only selects
scopes; it is never stored as a separate grant. The server recomputes the
matching preset id from the stored scope set; when the draft scope set exactly
matches a preset the editor labels the key with that preset, and any other
combination is labelled **Custom** (`presetId` null).

| Preset (id) | Scopes | Intended use |
|-------------|--------|--------------|
| **Read-only** (`readonly`) | `content:read`, `asset:read`, `template:read`, `site:read`, `publish:status` | Dashboards and status checks; no writes |
| **Content author** (`author`) | Read-only plus `content:write`, `asset:write` | Create and update content and assets; no publish |
| **Publisher** (`publisher`) | Content author plus `publish` | Author plus edition publish |
| **Site builder** (`builder`) | Publisher plus `template:write`, `site:write` | Publisher plus template and site design writes |
| **Integrator** (`integrator`) | `content:read`, `content:write`, `asset:read`, `site:read`, `publish:status`, `user:read` | Content sync plus user directory reads; no publish, no design writes |
| **Administrator** (`admin`) | Every scope including deletes and `system:config` | Full access |

Prefer the smallest preset that does the job. `system:config` appears only in
**Administrator**: it permits server configuration changes.

## Product path — register a key and save its scopes

1. Open **Developer → API Keys**. The left column lists every registered key,
   name-sorted case-insensitively. Each row shows the label (or key name) with
   the key name beside it when a label is set, and a second line with the
   preset label (or **Custom**) and the scope count. An empty registry shows
   **No API keys registered yet.** with a hint.
2. Choose **New API key**, enter a key **name**, an optional **label**, and pick
   a **Least-privilege preset** (defaults to **Read-only**), then **Save
   scopes**. **Cancel** closes the form without a request. The key appears only
   after the server accepts the save
   (`PUT /services/developer/apikeys/keys/{name}`).
3. Open the key to edit. The editor shows the key title (label and name when a
   label exists), a **Label (optional)** input, the preset buttons (the active
   preset is highlighted; the current label reads **Custom** when no preset
   matches), and the individual scopes grouped by area. Toggle scopes or apply a
   preset to replace the draft set.
4. **Save scopes** is disabled until the draft differs from the stored scopes
   or label; **Reset** restores the stored set without calling the server.
   While the draft is dirty the status line reads **Unsaved scope changes.**;
   after a successful save it reads **API key scopes saved.** The row in the
   left list updates only after the server accepts the save.
5. Reloading the page reads the stored assignment back from
   `GET /services/developer/apikeys/keys/{name}` (and the catalog list from
   `GET /services/developer/apikeys/keys`) — a saved key keeps its scopes and
   preset label across sessions.

A blank or unsafe key name is rejected before any request with the message
`Enter a key name: a letter, then letters, digits, dash, underscore, or dot. A
blank or unsafe name is not sent to the server.` A body name that does not match
the path name, and any scope outside the catalog
(`GET /services/developer/apikeys/scopes`), is **400** and nothing is stored. A
key that was never registered reads back **404**.

## Product path — revoke a key

1. Open **Developer → API Keys** and select the key to revoke.
2. Choose **Revoke key**. An in-app confirmation dialog opens (title **Confirm
   delete**, hint **This action cannot be undone.**) naming the key:
   `Revoke API key "<name>" and remove its scopes? This cannot be undone.`
   Initial focus lands on **Cancel** and Tab focus is trapped inside the dialog.
   **Cancel** (or Escape while not busy) closes the dialog and sends no request;
   the key and its scopes stay exactly as they were.
3. Choose **Delete** in the confirmation to revoke. The key is removed from the
   registry file and disappears from the catalog only after the server confirms
   the removal (`DELETE …/keys/{name}` → **204**); the editor clears and the
   status shows **API key revoked.**

Revoking a key is an Admin-only operation and removes the whole scope
assignment — not just one scope. To keep the key but narrow its access, edit the
scopes and **Save scopes** instead. A key that is already gone returns **404**
and the catalog is unchanged.

## Validation and limits

- Key names must match `[A-Za-z][A-Za-z0-9_.-]{0,63}` (start with a letter;
  letters, digits, underscore, dot, dash; maximum 64 characters). Names are
  trimmed before validation. Invalid names are **400** (`Invalid API key name`).
- A body `name`, when present, must equal the path name (**400**, `Body name
  must match the path key name`).
- Scopes are trimmed, de-duplicated, validated against the catalog (**400**,
  `Unknown scope: <key>`), and stored in catalog order. `displayName` is trimmed;
  a blank label is omitted.
- `PUT` creates or replaces the whole scope set for one key and recomputes
  `presetId` (null for custom combinations). `DELETE` returns **204** with no
  body; an unknown key is **404** and leaves the registry unchanged.
- Assignments persist in the server registry file
  (`rxconfig/ApiKeyScopes/apikey-scopes.json` under the deploy dir), written
  atomically (temp file + move, parent directories created on first write). A
  corrupted or unreadable registry reads back empty rather than failing the
  catalog; unsafe key names in the registry are skipped.
- The registry stores scope assignments only — this surface does not issue or
  display secret key material.

## Troubleshooting

| Symptom | Likely cause | What to do |
|---------|--------------|------------|
| **You need the Admin role to view API key scopes.** (**403**) | Signed in without the Admin role | Sign in as Admin. |
| **You need the Admin role to save API key scopes.** / **…to revoke an API key.** (**403**) | Non-Admin write/delete attempt | Sign in as Admin. |
| **Enter a key name: a letter, then letters, digits, dash, underscore, or dot.** | Blank or unsafe key name | Use a name starting with a letter, max 64 chars, using letters/digits/`_`/`.`/`-`. |
| **The scopes were not saved.** (**400**) | Unknown scope, name mismatch, or malformed body | Reload the scope catalog; save again using the editor. |
| **That key was not found. The scopes were not saved.** / **That key was not found. Nothing was removed.** (**404**) | Key was removed in another session or never registered | Reload the catalog; the list reflects the registry. |
| **Could not load API key scopes.** / **Could not save the API key scopes.** / **Could not revoke this API key.** (**500**) | Server/registry failure | Check the server log and retry. |
| A key registered on disk is missing from the list | Registry entry had an unsafe name or unreadable JSON | Inspect `rxconfig/ApiKeyScopes/apikey-scopes.json`; entries are skipped fail-closed. |
| **Save scopes** stays disabled | Draft matches stored scopes and label | Change a scope or label; **Reset** also disables when clean. |

## REST

All endpoints are **Admin-only** (non-Admin **403**).

- `GET /services/developer/apikeys/scopes` — assignable scope catalog
- `GET /services/developer/apikeys/presets` — least-privilege presets
- `GET /services/developer/apikeys/keys` — all assignments, name-sorted
  case-insensitively
- `GET /services/developer/apikeys/keys/{name}` — one assignment (**404** when
  unregistered)
- `PUT /services/developer/apikeys/keys/{name}` — create-or-replace of one key's
  scope set (**400** invalid name, body-name mismatch, or unknown scope; **403**
  non-Admin; **503** adaptor not configured)
- `DELETE /services/developer/apikeys/keys/{name}` — revoke one key (**204**
  deleted, **400** invalid name, **403** non-Admin, **404** unregistered; no
  body)

PUT bodies use the Jackson root wrapper
(`{"ApiKeyAssignment":{"name":"…","displayName":"…","scopes":[…]}}`); a flat body
fails root unwrap.

## Related

- [Developer shell](id:developer-shell-ia)
- [Developer Roles](id:admin-developer-roles)
- [Developer Preferences](id:developer-preferences)
- [REST API](id:developer-rest)
