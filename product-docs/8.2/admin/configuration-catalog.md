---
id: admin-configuration-catalog
title: Configuration Catalog
description: Search, inspect, safely edit, export, and redacted-import (dry-run diff then apply) Server and JVM configuration (server.properties and config.xml) in one catalog with masked secrets, validation, audit, backup history with key-level diffs and targeted rollback, one-click reset to the shipped default (#9481), bulk reset with multi-select and dry-run preview (#9655), durable change audit history, plus logging (writable CMS log4j2.xml logger levels, #9836; read-only log4j2 appender paths, per-service DTS *-log4j2.xml, log4j2-tomcat.xml and rxlogger.properties), datasource (perc-datasources and CMS Jetty perc-ds), TLS/HTTP (installation.properties, perc-ssl.xml, DTS perc-catalina and Tomcat 11 catalina.properties/server.xml/context.xml), JVM/shutdown (start.d ini), outbound security/publishing (allowedUrls, blockedUrls, proxy-config, delivery-servers), audit logging (audit-log.properties and perc-auditlog.conf), object store (objectstore.properties), auth types (authtypes.properties), and remaining config.xml section domains, repository (rxrepository.properties), startup processes (startupProcessManager.properties flags/lists writable since #9906), BrowserUISettings (#9314), and the remaining operational system/config files (tika-config.xml, featureset.xml, stylesheetCleanupFilter.xml, sys_createTranslations.properties, contentconnector.xml) (#9357), plus the read-only CMS Jetty runtime files (Artemis broker.xml and perc-mq.xml, jetty-rewrite.xml, login.conf, perc-logging.ini) (#9398), plus the read-only DTS realm / Tomcat users files (dts-realm.properties, dts-realm.xml, tomcat-users.xml, credentials always masked) and the remaining system/config routing and operational files (addThumbnailURL.properties, RequestHandlers.xml, requestHandlers/*.xml, mimemap.properties, sys_PackageConfiguration.xml, sys_DependencyMap.xml, sys_library_loader.xml, csmaps.xml, rw_processes.xml, sys_processes.xml) (#9399), plus the read-only DTS service-webapp properties (perc-context.properties per service, perc-form-processor.properties, perc-email.properties, perc-membership-services.properties, cacheManage.properties, perc-metadata-services.properties, perc-polls-services.properties) and CMS secure-webapp conf/perc properties (perc-email.properties, perc-encryption.properties, perc-secured-sections.properties), with ENC(...)/password/secret values always masked (#9480), plus the read-only CMS Jetty module descriptors (modules/*.mod for perc, perc-config, perc-ds, perc-logging, perc-mq, jvm, contrast), clientproxy.properties, the config.xml PSXJavaPluginConfig section, and the rxconfig/secure key files (.key/.legacy-key, always masked) (#9761), plus the read-only remaining deployed config files (fop.config, Categories default/tree XML, ContentEditorSystemDef.xml, InstallPackages.xml and InstallPackages.upgrade.xml, sys_DatabaseFunctionDefs.xml, velocity.properties, velocity-precompile.properties, and Velocity tools.xml) (#9780)
version: "8.2"
order: 55
tags: [admin, configuration, operations]
---

# Configuration Catalog

**Admin → Configuration** (`/cm/app/admin/configuration`; deep link
`/cm/app/spa.jsp?entry=admin&tab=configuration`) is the single searchable
browser for Percussion CMS Server/JVM configuration. It replaces hunting
through scattered files for day-two inspection and audit questions such as
"which port does the server bind?", "is this value still the shipped
default?", and "will changing this require a restart?".

> **Editing requires the Admin role.** Anyone with Admin or Designer role can
> browse the catalog, but visibility is enforced by the server: Admins see
> both Admin-visible and Developer-visible entries, while Designer-only
> callers see **Developer entries only**. Only Admins can save changes. The
> screen is role-aware (#9653): a Designer caller opens the Configuration
> Catalog read-only — a read-only banner is shown, the **Admin** visibility
> option, **Import**, **Audit**, **Save**, **Roll back last change**, **Reset
> to default**, and **Backup history** controls are hidden or disabled, and
> the editor inputs are disabled — so the lack of Admin rights is clear before
> any request is attempted. Server-side 403 enforcement remains as
> defense-in-depth. Every save is validated
> against the key's declared type before anything is written, the prior file
> is backed up first, and the change is audit-logged. Keys marked *Restart
> required* apply fully only after a CMS restart (the screen flags them
> *Pending restart* after an edit); *No restart required* keys are live-reload.

## Scope

The catalog covers the **Server/JVM domain** — keys sourced from
`rxconfig/Server/server.properties` and the `config.xml` server
configuration (`PSXServerConfiguration`, including its `PSXLogger`, `PSXServerCacheSettings`,
`PSXSearchConfig`, auth, sandbox, ACL, and applet operational sections) — plus **discovered domains**
(#9122): `log4j2.xml` logger levels (writable typed enum entries since #9836) and appender
file paths (read-only), and
`perc-datasources` datasource definitions (driver, credential-free JDBC URL
host summary, username/password masked, pool size, datasource/JNDI name); and
the **read-only CMS Jetty domains** (#9236): `jetty/base/etc/perc-ds.properties` /
`perc-ds.xml`, `installation.properties`, `perc-ssl.xml`, and
`jetty/base/start.d/{jvm,perc,shutdown}.ini`; the outbound security & publishing
files — `allowedUrls.properties` / `blockedUrls.properties` SSRF URL glob lists,
`proxy-config.xml` outbound proxy routing, and `delivery-servers.xml` publishing
delivery targets (#9237); and the **read-only operational domains** (#9270):
`rxconfig/Server/audit-log.properties`, `perc-auditlog.conf`,
`rxlogger.properties`, `objectstore.properties`, `authtypes.properties`, plus the
remaining `PSXAcl`/`JdbcDriverConfigs`/`SecurityProviders`/
`ResultProcessingExits` sections of `config.xml`; and the **read-only DTS
security, Catalina, logging, and Tomcat 11 domains** (#9271) under the
co-located `Deployment/Server` (or `Staging/Deployment/Server`) directory:
`conf/perc/perc-catalina.properties`, `conf/perc/perc-security.properties`,
the seven `conf/perc/*-log4j2.xml` service files, `conf/catalina.properties`,
`conf/context.xml`, `conf/server.xml`, and `log4j2/conf/log4j2-tomcat.xml`;
and the **read-only repository/startup domains** (#9314):
`Default/rxrepository.properties` (the legacy repository datasource: driver,
backend, schema, and a credential-free `DB_SERVER` summary, with `UID`/`PWD`
masked), `startupProcessManager.properties` (startup fix/process
enable-disable flags — writable typed entries since #9906), plus the `BrowserUISettings` attributes
(`ContentActions/@uiType`, `SearchSettings/@useCurrentCommunity`) of
`config.xml`; and the **read-only remaining operational files** (#9357):
`tika-config.xml` (parser excludes/includes, category `Search`),
`featureset.xml` (feature versions), `stylesheetCleanupFilter.xml` (allowed
namespaces, elements, and attributes), `sys_createTranslations.properties`
(translation relationship type and excluded locales), and
`contentconnector.xml` (content-connector connection, selectors, extractors,
loaders, and error handling, category `Import`, with its connection user and
password always masked); and the **read-only CMS Jetty runtime files** (#9398)
under `jetty/defaults/etc/` (or the deployed `jetty/base/etc/` overrides):
`artemis/broker.xml` and `perc-mq.xml` (embedded Artemis broker, JNDI
connection factory and work queues, category `Messaging`),
`jetty-rewrite.xml` (rewrite handler and redirect/rewrite rules, category
`HTTP/TLS`), `login.conf` (JAAS `rx.policy` login module, category `Auth`),
and `jetty/defaults/start.d/perc-logging.ini` (active Jetty logging modules,
category `Logging`); and the **read-only remaining Server/JVM-Jetty and
Security files** (#9761): the CMS Jetty module descriptors
`jetty/defaults/modules/{perc,perc-config,perc-ds,perc-logging,perc-mq,jvm,contrast}.mod`
(base `jetty/base/modules/` overrides win), `rxconfig/Server/clientproxy.properties`,
the `PSXJavaPluginConfig` section of `config.xml`, and the `rxconfig/secure/.key` /
`.legacy-key` encryption key files (always masked); and the **read-only remaining
deployed config files** (#9780): `rxconfig/Server/fop.config`, the Categories
`rxconfig/Categories/default.xml` and legacy `web_resources/categories/tree.xml`,
`rxconfig/Server/ContentEditors/ContentEditorSystemDef.xml`, the active
`rxconfig/Installer/InstallPackages.xml` (plus the deployed
`InstallPackages.upgrade.xml` template), `rxconfig/Server/sys_DatabaseFunctionDefs.xml`,
and the live Velocity files (`rxconfig/Server/velocity.properties`,
`rxconfig/Server/velocity-precompile.properties`, and the deployed
`WEB-INF/config/velocity/tools.xml`).
Each entry carries typed metadata: key, display name, description, category
(for example Server, Threading, Logging, Security, Datasources, HTTP/TLS, JVM,
Shutdown, Outbound, Publishing, Audit, ObjectStore, Auth, Tomcat, Diagnostics, Messaging), source
file, data type, shipped default value, live configured value, secret flag,
restart-required flag, primary visibility (Admin or Developer), a
modified-from-default indicator, and a read-only flag for the discovered
domains.

## Who can open it

Viewing the catalog requires the **Admin** or **Designer** (Developer)
role. The server enforces this on every request (HTTP 403 otherwise) —
the UI gate is convenience only. Non-privileged users cannot learn
whether a given key exists from the API.

A **Designer** caller can open the Configuration Catalog screen directly
(`/cm/app/admin/configuration`, or the deep link
`/cm/app/spa.jsp?entry=admin&tab=configuration`). The Admin shell shows
that caller only the **Configuration** tab; every other Admin tab remains
Admin-only. The screen reads the caller's write capability from the
catalog facets (`GET /services/configcatalog/facets` returns
`canEdit: false` for a Designer-only caller and `canEdit: true` for an
Admin, #9653) and renders the read-only state:

- A read-only notice is displayed above the catalog.
- The **Admin** option is omitted from the **Visibility** filter (a
  Designer only ever sees Developer-visible entries anyway).
- **Import** and **Audit history** toolbar actions are hidden.
- In the detail panel, the editor inputs and **Save**, **Roll back last
  change**, **Reset to default**, and **Backup history** controls are
  disabled.
- Browsing, searching, filtering, and the redacted **Export** remain
  available; the server still enforces the same rules (write/history/audit
  endpoints return HTTP 403 for Designer callers).

Visibility is enforced server-side as well (#9067):

- **Admin** callers see both `ADMIN` and `DEVELOPER` entries.
- **Designer-only** callers see only `DEVELOPER` entries. Admin-visible
  keys are omitted from list/search responses entirely, and asking for
  one directly (for example `GET /services/configcatalog/bindPort`)
  returns **404 — exactly the same response as an unknown key** — so a
  Designer caller cannot probe whether an Admin key exists.
- Security-sensitive keys expanded in this release — CORS origins and
  methods, credentials, `SameSite` cookie mode, proxy protocol and
  public host name, the auth public base URL, and folder/workflow
  security switches — are Admin-visible. Search and diagnostics tuning
  (index-writer RAM flush threshold, estimate statistics, pagination,
  debug-tools toggle) is Developer-visible.

Each row carries a visibility badge (**Admin** or **Developer**) and the
detail panel repeats it, so you can see at a glance who can see a key.

## Searching and inspecting

- **Search** matches key, display name, description, category, and source
  file. **Category**, **Source file**, and **Visibility** (All / Admin /
  Developer) filters narrow the list further. The **Category** and
  **Source file** dropdown options are **server-driven** (#9482): the screen
  reads `GET /services/configcatalog/facets` at open time, so adding a config
  category or a read-only source file on the backend automatically appears in
  the dropdowns with no UI list edit. The **Category** filter offers every
  catalog category — including **Assembly**, **Import**, and **Licensing**
  (#9268) — so all static Server/JVM keys are reachable by category as well
  as search. **Modified from default only** shows only keys whose live value
  differs from the shipped default; **Show** (**All** / **Writable** /
  **Read-only**, #9358) isolates editable keys from the read-only discovery
  rows; **Pending restart only** shows just the keys that were edited for
  a restart and have not taken effect yet; and **Drifted from disk only**
  shows only `server.properties` keys whose live in-memory value differs from
  the value currently written on disk (#9838, see *Live in-memory vs on-disk
  drift* below). **Secret only** shows only secret/credential keys (useful for
  rotation and audit reviews alongside each secret's last-rotated age),
  **Restart required only** shows only keys that require a restart to take
  effect (whether or not an edit is currently pending), and the **Data type**
  dropdown narrows the list to one exact data type (`boolean`, `integer`,
  `long`, `enum`, `list`, `path`, or `string`; options are server-driven from
  the facets `types` list) (#9908). All eight browse filters are applied
  **server-side** (`modifiedOnly`, `pendingRestart`, `readOnly`, `visibility`,
  `driftedOnly`, `secret`, `restartRequired`, and `type` query parameters on
  `GET /services/configcatalog`) and combine
  with the search text, category, and source-file filters while preserving the
  role visibility rules — a Designer-only caller never receives Admin rows
  even when requesting `visibility=ADMIN`. The facets response's summary counts
  (`total`, `modifiedCount`, `pendingRestartCount`, `readOnlyCount`,
  `writableCount`, `inMemoryDriftCount`, `secretCount`, `restartRequiredCount`)
  are shown next to the **All** /
  **Writable** / **Read-only** pills and the **Modified from default only** /
  **Pending restart only** / **Drifted from disk only** / **Secret only** /
  **Restart required only** toggles for the full
  catalog visible to your role. **Clear filters** resets the search text,
  category, source file, visibility, modified, access, pending-restart,
  drifted-only, secret, restart-required, and data-type filters and reloads the full catalog — it is also offered
  from the empty-results message when no rows match the current filters.
- **Bookmark and share a filtered view (#9795).** The active search text,
  category, source file, visibility, **Show** access pill, **Modified from
  default only**, **Pending restart only**, and **Drifted from disk only**
  settings — plus the inspected key — are mirrored into the address bar as
  query parameters (`q`, `category`, `sourceFile`, `visibility`, `access`,
  `modifiedOnly=1`, `pendingRestart=1`, `driftedOnly=1`, `secret=1`,
  `restartRequired=1`, `type=<data-type>`, `key`). Reloading or sharing that URL (in either the
  path form `/cm/app/admin/configuration?…` or the entry form
  `/cm/app/spa.jsp?entry=admin&tab=configuration&…`) restores the exact
  filtered view with the key's detail panel open; defaults are omitted from
  the URL, and unknown or invalid parameter values fall back to the plain
  browse view. A Designer opening an Admin-only `key` bookmark degrades
  gracefully: the server answers the lookup as *not found* (Admin entries
  are never disclosed to Designer-only callers), the catalog simply stays
  browsable with no detail panel or error, and the `key` parameter is
  removed from the address bar. From an open detail panel, **View audit
  history** jumps straight to the audit panel pre-filtered to that key
  (Admins only, like the toolbar **Audit history** action). The expanded
  pending-restart cluster table also carries an accessible name
  (*Pending-restart cluster details*) for assistive technology.
- **Sort and page through the results (#9654).** Click a column heading —
  **Key**, **Category**, **Source**, **Type**, **Visibility**, **Restart**, or
  **Modified** — to sort the filtered list ascending, then descending (the
  heading carries `aria-sort` and an arrow indicator). The table pages at
  **25** rows by default; the page-size selector offers **25**, **50**,
  **100**, or **All**, **Previous**/**Next** move between pages (disabled at
  the bounds), and the summary reads *Showing X–Y of Z entries* for the
  current filtered set. Changing any search term or filter returns
  pagination to page 1. Sorting and paging are client-side over the
  filtered results only — the `GET /services/configcatalog` response and
  the filtered export are unchanged.
- **Live in-memory vs on-disk drift (#9838).** `server.properties` values
  are read by the running server from memory, so a hand-edit of the file on
  disk (or a write made by another cluster node) is invisible to the running
  JVM until a restart or a catalog edit conflicts with it. The catalog now
  compares each visible `server.properties` key's live in-memory value with
  the value currently parsed from `server.properties` on disk and reports:
  - `inMemoryDrift` — `true` when the running value differs from the value on
    disk; `false` when they match; absent for `config.xml` and discovered
    read-only domains, and when the file cannot be read (never a false
    positive).
  - `onDiskValue` — the current value on disk, **masked exactly like the live
    value** (`********` for configured secrets; never the raw secret on
    either side). Absent when the key is not present on disk.
  A **Drifted** badge appears on each drifted row, and the detail panel shows
  **On-disk value** plus an **In-memory vs disk** row (for example
  `9992 → 9999` with masked secret values) and an *In sync* confirmation when
  they match. The **Drifted from disk only** toggle adds the
  `driftedOnly=true` query parameter (honored by both the list and export
  endpoints, which return only entries flagged `inMemoryDrift=true`) with the
  matching `inMemoryDriftCount` next to the toggle. Only keys whose
  catalog source file is `server.properties` take part: `config.xml` and
  read-only domains are already re-read from disk on every request and carry
  no drift fields.
- Select a key to inspect its detail: current and default values, data
  type, visibility, restart behavior, and secret state, and to edit it.
- **Escape closes the open panel (#9562).** Press **Escape** in the detail
  panel, the **Import** panel, or the **Audit history** panel to dismiss
  it and return focus to the control that opened it (the row's inspect button
  for the detail panel, or the corresponding toolbar button). If the detail
  panel has unsaved edits or the import panel has unapplied content, an
  in-app confirmation dialog (#9656) asks before those edits are discarded —
  **Cancel** or **Escape** keeps the edits and returns focus to the editor,
  **OK** discards them and closes the panel; while a request is in
  flight Escape is ignored. When panels are stacked, Escape closes the most
  recently opened panel first.
- The **Restart** column flags each key as *Restart required* or *No
  restart required* (live-reload), so an operator can plan a maintenance
  window before saving.

## Editing a value

In the detail panel, set **New value** and choose **Save**:

- The value is typed by catalog data type — integers (with per-key ranges,
  for example ports must be 1–65535), booleans (`true`/`false`, or `yes`/`no`
  for keys that use that vocabulary), strings, lists, and paths. An invalid
  value is rejected by the server (HTTP 400) **before any file is written**,
  and the validation message is shown inline in the editor.
- **Schema-driven editor controls and constraint metadata (#9397).**
  `GET /services/configcatalog` and `GET /services/configcatalog/{key}` expose
  optional `allowedValues`, `allowEmpty`, `minValue`, and `maxValue` fields
  derived from the same validation rules the server enforces. Enum keys render
  a `<select>` listing the accepted values (with a localized *Not set* empty
  option when `allowEmpty` is `true`), and vocabulary-restricted boolean keys
  expose their exact `yes`/`no`, `y`/`n`, or `true`/`false` set. Bounded numeric
  keys render a numeric input (`type="number"`) with `min`/`max` attributes and
  an inline constraint hint (for example *Allowed range: 1 to 65535* for
  `bindPort`, *Minimum: 10* for `responseCloseDelay`, or *Maximum: 90* for a
  max-only bound). Out-of-range, blank (when empty is not allowed), and
  non-integer numeric edits are rejected client-side inline before any request
  is sent, consistent with the server's HTTP 400 validation; the server remains
  authoritative for rules not expressible as min/max (for example `0` is
  rejected for `psxServerCacheSettings.maxPageSize` and `agingTime`, and
  cross-key CORS/retention rules still return 400).
- **List keys use a chip/token editor (#9483).** Keys whose catalog data type is
  `list` — for example `allowedOrigins`, `allowedMethods`, `allowedHeaders`,
  `enabledCiphers`, `auth.mfa.requiredCohorts`, the WebAuthn origin lists, the
  WebAuthn AAGUID allowlist/blocklist (`auth.webauthn.allowedAaguids`,
  `auth.webauthn.blockedAaguids`), and `noCacheTemplates` — render as removable
  chips instead of a raw comma-delimited text field. Type an entry and press
  **Enter** or **Add entry** to add it as a chip (pasting several comma-separated
  entries adds them together); each chip's **×** button removes that entry, and
  the remove buttons are keyboard-focusable. Entries are trimmed, and blank or
  duplicate entries are rejected inline with an explanation before anything is
  saved. Duplicate comparison is case-insensitive except for `noCacheTemplates`,
  whose template names the server matches case-sensitively (`article` and
  `Article` are distinct entries). A contextual hint under the editor shows the
  expected format where one applies (an origin URL such as
  `https://example.com`, or `*` to allow any origin, for the CORS
  `allowedOrigins` list only — `auth.webauthn.allowedOrigins` must list explicit
  origin URLs and does not accept the `*` wildcard; a canonical authenticator
  AAGUID UUID for the WebAuthn AAGUID lists). Saving serializes the chips back to the comma-separated value the
  server stores, so a save/reload round-trip preserves exactly the listed
  entries. Read-only list keys show their chips with the add/remove controls
  disabled.
- **Cross-key CORS validation (#9268):** `allowCredentials` accepts only
  `true`/`false` (the CORS filter reads it with `Boolean.parseBoolean`) and
  cannot be `true` while `allowedOrigins` is or contains the `*` wildcard;
  the server rejects that pair with a validation message (HTTP 400) before
  any file is written. Set an explicit `allowedOrigins` list first, then
  enable `allowCredentials`. An absent `allowedOrigins` uses the shipped `*`
  default, so credentials cannot be enabled without an explicit list.
- **Audit retention bound (#9268):** `systemAuditLogRetentionDays` must be
  `0` or greater — negative values are rejected with HTTP 400. `0` keeps rows
  indefinitely (disables automatic deletion); values above `3650` are capped
  at `3650` by the retention job.
- **Secrets are write-only.** A secret field starts blank: leaving it blank
  keeps the stored secret unchanged and writes nothing. Type a new value to
  rotate it; the secret is never displayed back.
- **Last modified is always visible (#9797).** The detail panel shows **Last
  modified** — the instant and administrator from the most recent durable
  audit record for the key — even after any pending-restart state has cleared
  (previously `changedBy`/`changedAt` were shown only while restart was
  pending). For secret entries the same metadata is the last-rotation time,
  and the panel additionally shows the rotation age in days. Keys never
  edited through the catalog show no last-modified metadata. The list and
  single-entry APIs expose the same fields as `lastModifiedAt` /
  `lastModifiedBy`; they carry actor and instant only — never a value.
- **Clear secret (#9797).** Because a blank save *keeps* a secret, removing
  an optional one (for example disabling the SMTP password
  `auth.mail.password`) is a separate, explicit action: for a configured
  secret whose rules allow an empty value, choose **Clear secret** in the
  detail panel and confirm. The key is removed from its source file, the
  prior file is backed up first (so the clear can be undone by rolling
  back), and the removal is audit-logged as `CLEAR_SECRET` with masked
  values (`********` → `<unset>`). Clearing is Admin-only, is rejected for
  non-secret keys and for required secrets that cannot be empty, and is a
  no-op when no secret is configured. API clients use
  `POST /services/configcatalog/{key}/clear-secret`.
- **Concurrent edits are guarded (optimistic concurrency, #9794).** Every catalog
  entry carries an opaque `concurrencyToken` for its live value. When you save
  from the detail panel, the token captured when the entry was loaded is sent
  back with the update. If another administrator changed the same key in the
  meantime, the server answers **HTTP 409 Conflict** with the current
  (secret-masked) server value in the message — and writes nothing: the backing
  file and the audit log are untouched, so the other administrator's edit is
  never silently overwritten. The detail panel then shows a conflict banner
  with the server's current value while **your draft stays in the editor**;
  choose **Reload latest server value** to discard the draft and load the
  server's value, or **Overwrite with my draft** to deliberately retry your
  draft against the latest value. For secret keys the token is a keyed,
  opaque hash of the stored value: the raw secret (and the `********` mask)
  never cross the wire as the expectation, and the Masked current value in a
  conflict message stays `********`. Tokens do not survive a server restart or
  a move to another cluster node; an unmatched token is simply a 409, which
  the same reload flow resolves. API clients that omit `expectedCurrentValue`
  keep the legacy unconditional update — sending the token is what opts a
  client into the conflict check. (`expectedCurrentValue` accepts the entry's
  `concurrencyToken`; for non-secret keys the exact current value read by the
  client is also accepted.)
- **Every other write path is guarded too (#9905).** The same `concurrencyToken`
  agreement covers **import apply**, **bulk reset apply**, and the single-key
  **Reset to default**, **Roll back last change** (and targeted rollback), and
  **Clear secret** actions. A dry-run import or bulk-reset preview returns a
  per-row `concurrencyToken`; when you confirm the apply, the preview's tokens are
  echoed back in the request's `expectedTokens` map in the request **body** (the JSON
  import body, the bulk-reset body, and the `.properties` import's JSON body at
  `POST /services/configcatalog/import-properties` — never the URL, where ~60 keys would
  exceed the server's request-header limit and keys containing `:` could not be carried),
  and the single-key actions send the entry's token as the
  `expectedCurrentValue` query parameter. If any key changed since it was read or
  previewed, the server answers **HTTP 409 Conflict** listing the stale keys with
  their masked current values and writes nothing — no file, backup, or audit record
  is touched and no misleading success audit is emitted. The UI keeps the preview
  visible and shows an actionable conflict banner: **Re-preview latest server
  values** re-runs the dry run for fresh tokens (import, bulk reset), and
  **Reload latest server value** re-inspects the entry (reset, rollback, clear
  secret) — no action is retried or overwritten automatically. Omitting the
  expectations keeps the legacy unconditional behavior, so older clients are
  unaffected. Secret expectations are only ever the opaque token: the raw secret
  and the `********` mask never match.
- On save, the prior source file (`server.properties` or `config.xml`) is
  backed up next to it as `<file>.bak.<timestamp>`, the new file is written
  atomically (a failed write restores the backup), and the change is
  audit-logged with actor, key, source file, timestamp, and the masked
  old/new values.
- **Roll back last change** restores the most recent backup of that source
  file. The pre-rollback file is backed up first, so a rollback can itself
  be undone by rolling back again. Note rollback is per source *file*: it
  also reverts any other keys changed in that file after the backup. To
  restore an *older* snapshot instead of the latest, use **Backup history**
  (next section). Clicking rollback first opens a confirmation dialog showing
  the masked affected-keys diff for the whole file (#9702) — the requested key
  plus any sibling keys that will revert, with a warning when siblings are
  affected — and nothing is written until you confirm (**Cancel** or
  **Escape** aborts with no request). On confirm, every key in the file whose
  value actually changes gets its live value refreshed, is flagged *Pending
  restart* when restart-required, and is audit-logged (`ROLLBACK`, masked
  values) — not only the requested key. The catalog reloads after a confirmed
  rollback, so sibling rows — and an affected entry whose editor is open —
  show the restored values immediately, with no manual refresh needed; a stale
  editor therefore cannot resurrect a reverted sibling value on Save.
  Concurrent writes to the same source
  file are serialized with a per-file lock, so simultaneous Admin edits
  cannot interleave and clobber each other.
- **Reset to default** (#9481) restores the key's shipped catalog default in
  one click. The button is enabled only when the current value differs from
  the shipped default, and resetting a modified value asks for confirmation
  first in an in-app dialog (**OK** resets; **Cancel** or **Escape** aborts
  without sending a request). The prior source file is backed up before the write (so a reset can
  be undone with **Roll back last change**), the change is audit-logged with
  action `RESET` and masked values, and restart-required keys are flagged
  *Pending restart* afterwards. Keys that ship with no default (unset — for
  example `enabledCiphers`) are reset by removing the key from the source
  file so the built-in consumer default applies; the literal text `null` is
  never written. Read-only entries cannot be reset (HTTP 405), and a reset
  that would violate a cross-key rule (for example restoring the `*`
  `allowedOrigins` default while `allowCredentials` is `true`) is rejected
  with HTTP 400 and writes nothing.
- **Bulk reset selected (#9655)** clears configuration drift across several
  modified writable keys in one pass. Select the checkboxes on modified
  writable rows (read-only and unmodified rows cannot be selected) or use the
  header **select all visible** checkbox (on paginated tables it toggles only
  the rows on the current page), then choose **Reset selected (N)** in the
  toolbar. Bulk reset is Admin-only in the UI as well as on the server:
  read-only Designer callers (#9653) do not see the toolbar button and their
  selection checkboxes are disabled. An in-app preview panel opens with a server-side dry run — one
  row per selected key showing the current value, shipped default, status
  (`CHANGED` / `UNCHANGED` / `UNKNOWN_KEY` / `READ_ONLY` / `INVALID`),
  restart-required flag, and validation error — and no file is touched.
  Unknown keys, read-only discovery keys, and resets that would violate a
  cross-key rule (for example restoring `allowedOrigins=*` while
  `allowCredentials` stays `true`) are reported per row and block the apply.
  When every row is valid, choose **Apply bulk reset** and confirm in the
  in-app dialog (no native browser confirm): the server backs up each touched
  source file once, writes all resets atomically (rolling back prior files if a
  write fails), audits each reset key with action `RESET` and masked values,
  flags restart-required keys *Pending restart*, and refreshes the catalog,
  facets, and pending-restart banner. Cancelling the preview or confirmation
  writes nothing. Preview rows also include a `concurrencyToken`; applying echoes
  them in the request's optional `expectedTokens` map so a concurrent change since
  the preview is rejected with **HTTP 409** (nothing written or audit-logged) and
  the panel shows a conflict banner with **Re-preview latest server values** instead
  of silently overwriting (#9905). Programmatic callers use
  `POST /services/configcatalog/reset-bulk` (Admin only; non-Admins receive HTTP
  403) with a JSON body `{ "keys": ["bindPort", ...], "dryRun": true }` — `dryRun`
  defaults to `true` (preview only); `dryRun=false` rejects any blocked batch with
  HTTP 400 and writes nothing; add an optional `"expectedTokens": { "<key>":
  "<token>" }` map to opt into the 409 conflict check (omitting it keeps the legacy
  unconditional apply).
- After editing a *Restart required* key, the screen shows a
  **Restart required** banner listing the pending keys and marks those rows
  *Pending restart* until the CMS is restarted. Live-reload edits apply
  immediately and raise no banner.
- The banner always reflects the server's authoritative pending-restart
  state for the rows shown: when a browse filter is active and a reload
  returns a key whose pending-restart flag has cleared (for example a
  sibling key restored by a rollback, bulk reset, or import), that key
  leaves the banner with its row. Keys the active filter excludes from
  the reload keep their banner entry, and after such a multi-key write
  the banner is also reconciled for the written keys the filter hid.

### Pending-restart state survives restarts and is shared across nodes (#9189)

Pending-restart state is **durable**, not held only in server memory:

- Editing a restart-required key (directly, by rollback, by reset-to-default (#9481), or by an import apply) records the
  key, the **actor** (`changedBy`), and the **time** (`changedAt` / `restartRequiredSince`)
  in a small sidecar file, `configuration-catalog-pending-restart.properties`, beside
  `server.properties` in the rxconfig Server directory. Only this metadata is stored — never
  the edited value, and never a secret.
- The banner, the affected rows, and the key detail show *"Pending restart since
  &lt;timestamp&gt; by &lt;actor&gt;"*, so an operator can see who changed what and when,
  even after the server restarts or fails over — as long as the new boot is not later than
  the edit.
- When a node **starts after** (strictly later than) an edit made on that same node, the
  restart applies the edited files and the stale pending entries for that node are
  **auto-cleared** (durably, so they do not reappear). Entries made on a *different* node are
  not cleared by this node's boot: in a cluster sharing the rxconfig directory, a pending
  edit made on one node stays visible to its peers until that originating node restarts.
- The REST entry carries `pendingRestart` plus `changedBy`, `changedAt`, and
  `restartRequiredSince` (ISO-8601; all `null` unless `pendingRestart` is true). Secret
  entries carry only the mask in their value fields — the pending-restart metadata never
  includes a configuration value.

### Inspect pending-restart nodes and clear orphaned entries (#9704)

In a cluster (nodes sharing the rxconfig directory), an edit made on a node that is later
decommissioned can leave an orphaned pending-restart record that no boot will ever
auto-clear. The pending-restart banner can be expanded to inspect and clear these:

- Choose **Show cluster details** in the **Restart required** banner to expand the durable
  pending-restart records. Each row shows the catalog **Key**, the owning **Node** (`nodeId`),
  **Changed by** (`changedBy`), and **Changed at** (`changedAt`, ISO-8601). Only metadata is
  shown — never a configuration or secret value. Chosen again (**Hide cluster details**)
  collapses the table.
- **Admins** see a **Clear stale entry** action on each row. It opens an in-app confirmation
  dialog naming the key and node; cancelling or pressing Escape performs no request, and
  confirming clears that pending-restart record only — configuration files and live values are
  never changed. The clear is audit-logged as action `CLEAR` (metadata only; the audit record
  carries key, actor, source file, and timestamp, with no configuration value). The banner,
  catalog rows, and facets refresh after a successful clear.
- **Designer** (read-only) callers can expand the cluster details but never see the clear
  action; the server rejects `POST /services/configcatalog/pending-restart/clear` for
  non-Admins with HTTP `403`.
- Programmatic clear selects records by explicit keys or by owning node id:
  `POST /services/configcatalog/pending-restart/clear` with
  `{ "keys": ["bindPort"] }` or `{ "nodeId": "node-a" }` (exactly one selector; supplying
  both or neither, a blank/invalid key, or a blank `nodeId` returns `400` and clears nothing).
  Clearing a key with no pending record is a no-op.

## Backup history, diff & targeted rollback (#9121)

Choose **Backup history** in a key's detail panel to inspect every managed backup
(`<file>.bak.<timestamp>`) of that key's source file before reverting anything:

- The history panel lists snapshots **newest first** with the backup time, the backup
  file name (its *backup ID*), and a masked key-level diff relative to rolling back to
  that snapshot: the **current value (before rollback)** beside the **backup value
  (after rollback)**, plus a *Changed* indicator. Snapshots whose value matches the
  live value report *Changed: No*.
- **Secrets stay masked in history too** — a secret snapshot shows `********` (or
  *Not set*) in both diff cells, in the API response, and in the audit log; the
  *Changed* flag still tells you whether the stored secret differs. There is no way
  to read a past secret value back through the catalog.
- **Roll back to this backup** on any row restores that specific snapshot. The
  pre-rollback file is backed up first (a *safety backup*), so a targeted rollback
  can itself be undone by rolling back again; the restore is atomic and audit-logged
  with the masked old/new values. As with *Roll back last change*, the restore is
  per source *file* — other keys in the same file also return to that snapshot's
  values. Restart-required keys are flagged *Pending restart* afterwards. Like
  *Roll back last change*, a targeted rollback first shows the masked
  affected-keys confirmation dialog (#9702) and executes only on confirm, and
  every key whose value actually changes is live-refreshed, pending-restart
  flagged, and audit-logged.
- **Compare two snapshots (#9796).** Below the history table, choose a *From
  snapshot* and a *To snapshot* and choose **Compare** to diff two historical
  snapshots against each other — neither side is compared against the live file,
  unlike the per-row history diff and the rollback preview above. The comparison
  table lists every catalog key in the same source file whose value differs
  between the two snapshots, with the *From value* beside the *To value*.
  Comparing a snapshot against itself reports that no catalog keys differ.
  Programmatically: `GET /services/configcatalog/{key}/history/compare?fromBackupId=<id>&toBackupId=<id>`
  (both backup IDs are required; a missing ID is HTTP 400).
- **Download (redacted) (#9796, format picker #9907).** Each history row also offers
  **Download (redacted)**, which downloads that single snapshot — every writable key in the
  snapshot's source file, valued as stored in the snapshot — before retention
  pruning drops it. The **Export format** picker above the history table chooses
  the download format — JSON (the default), CSV, or `.properties` — and every row's
  download uses the picked format. The JSON form is the envelope (`schemaVersion`,
  `exportedAt`, `key`, `sourceFile`, `backupId`, `timestamp`, and `entries`
  valued as of the snapshot); CSV and `.properties` download the same redacted
  table/text renderings as the catalog export. Programmatically the same snapshot is available as
  `GET /services/configcatalog/{key}/history/{backupId}/export?format=json|csv|properties`,
  where `csv` is the redacted catalog-export table and `properties` is Java
  `.properties` text (`key=value` per line). Downloading writes nothing.
- **Secrets stay masked in comparisons and snapshot downloads too** — a secret
  key shows `********` (or *Not set*) on both sides of a comparison and in every
  downloaded entry; there is no way to read a past secret value back through the
  catalog, its comparison, or its export.
- History is **Admin only** (HTTP 403 for Designer callers) because snapshots can
  reveal past non-secret values. Read-only domain entries (`perc-datasources`, the
  `log4j2.xml` appender paths, and the other read-only domains below) have no managed
  backups and show an empty history; promoted `log4j2.xml` logger levels (#9836) do
  have managed backups, history, and rollback like every other writable key.
- Backups are **retained per source file (20 snapshots)**; each new backup prunes
  the oldest beyond that bound. Pruning only ever removes `<file>.bak.*` snapshots —
  the active `server.properties` / `config.xml` file is never deleted. Backup IDs are
  validated strictly against the managed backup directory: path-traversal attempts
  (`../`, separators, absolute paths) are rejected with HTTP 400 and unknown backup
  IDs with HTTP 404, and nothing is restored in either case. The same validation
  applies to snapshot comparison and download: a malformed or missing backup ID
  is HTTP 400, an unknown backup ID is HTTP 404, read-only domain keys are
  HTTP 405, and neither operation writes anything.

## Audit history: durable change trail (#9190)

Choose **Audit history** in the catalog toolbar to review every accepted configuration change:

- **What is recorded.** Each accepted value update (`UPDATE`), applied import row (`IMPORT`),
  rollback (`ROLLBACK`), and reset-to-default (`RESET`, #9481) appends one durable audit record with the key, action, actor (user name),
  UTC ISO-8601 timestamp, source file, masked before/after values, restart-required flag, and the
  managed backup file name when a backup was taken. Dry-run imports and rejected or no-op changes
  (including blank/masked secret submissions that keep the stored secret) are never recorded.
- **Durable and bounded.** Records persist in
  `rxconfig/Server/configuration-catalog-audit.jsonl` (one JSON object per line, next to
  `server.properties` / `config.xml`), rewritten atomically so a partial record cannot be left
  behind. Retention is configurable (#9839) via three `server.properties` keys read live on
  every append (catalog edits apply without a restart):
  `configCatalog.audit.maxEntries` (newest records retained in the main file, default `2000`,
  allowed range `1`–`100000`),
  `configCatalog.audit.maxAgeDays` (records older than this many days are pruned on append;
  `0` disables age pruning, the default; allowed range `0`–`36500`), and
  `configCatalog.audit.rotatedMaxEntries`
  (newest pruned records kept in the bounded rotated archive
  `configuration-catalog-audit-rotated.jsonl`, default `2000`; `0` disables rotation; allowed
  range `0`–`100000`). Catalog edits outside these ranges are rejected; a hand-edited
  `server.properties` value above a ceiling is clamped to the ceiling on the next append. Records
  pruned by either bound are **rotated into that archive** with their masked values intact
  instead of being silently discarded, and a cumulative pruned count is kept alongside the
  store so pruning stays visible after the bounded archive itself trims.
- **Secret-masked before/after.** Old and new values are always masked server-side before they are
  stored or returned: a secret key records `********` in both columns (or `<unset>` when the value
  was unset), and there is no way to read a raw secret through audit history, the audit store file,
  or the API. Non-secret keys show their before/after values.
- **Filters and paging.** Filter by **Key** (exact), **Actor** (case-insensitive), **Source file**,
  **Action** (`UPDATE`, `IMPORT`, `ROLLBACK`, or `RESET`; *All actions* shows every record), and inclusive
  **Since** / **Until** ISO-8601 instants, then choose **Apply filters**. The date
  inputs show localized ISO-8601 placeholder examples (`2026-01-01T00:00:00Z` and
  `2026-12-31T23:59:59Z`; #9268). Results are
  newest first; **Previous** / **Next** page through the matches (25 per page in the screen) with a
  *Showing X–Y of N* summary. Invalid date bounds and unknown action values are rejected with
  HTTP 400 (programmatic callers can pass `?action=` on the audit API described below).
- **Admin only.** Audit history requires the **Admin** role (HTTP 403 for Designer and non-Admin
  callers, checked before any history is read). Audit failures surface inline and never blank the
  browsable catalog.
- **Export the audit trail (#9269).** Choose **Export CSV** or **Export JSON** in the audit panel to
  download every record matching the filters you applied (the export uses the applied filter set,
  not unapplied edits) for compliance or incident review. CSV downloads are spreadsheet-safe
  (formula-injection neutralized) and JSON downloads are an array of the same masked records shown
  on screen — secret values are always `********` or `<unset>`, never raw credentials or tokens.
  Exports are Admin-only (HTTP 403 for non-Admin callers) and never trigger on failure; errors are
  shown inline in the audit panel.
- **Retention health and Clear filters (#9839).** The audit panel head shows a retention
  summary — retained count against the configured maximum, plus the oldest and newest retained
  timestamps — backed by the Admin-only `GET /services/configcatalog/audit/stats` endpoint
  (counts and timestamps only, never record values). When retention pruning has occurred, an
  amber warning reports how many records were pruned in total and how many pruned records the
  bounded rotated archive still holds, so silent history loss is never mistaken for "no
  changes". **Clear filters** resets every audit filter (key, actor, action, source file,
  since, until — draft inputs and the applied snapshot alike) and reloads the unfiltered
  first page.

Choose an **Export format** (JSON, CSV, or `.properties`) and the matching export button to
download a redacted snapshot of the catalog for auditing and environment diffing, without
leaving the screen:

- **JSON** (the default) is an envelope — `{ "schemaVersion": "1", "exportedAt": "<ISO-8601
  instant>", "entries": [ ... ] }` — saved as `configuration-catalog-export.json`. Each entry
  carries the same typed metadata shown in the table. JSON is one of the two formats the
  Import action accepts; the other is the `.properties` export below (#9561).
- **CSV** is a spreadsheet-ready table (`configuration-catalog-export.csv`) with one row per
  entry (`key`, display name, description, category, source file, data type, current/default
  values, secret and restart flags, visibility, modified/pending-restart/read-only flags).
  Cells that would be interpreted as a spreadsheet formula (leading `=`, `+`, `-`, `@`, tab, or
  carriage return) are prefixed with a single quote so opening the file cannot execute them.
- **`.properties`** (`configuration-catalog-export.properties`) is Java properties text with one
  `key=currentValue` line per entry, grouped under `# sourceFile:` comments. Keys and values are
  backslash-escaped (separators, comment markers, leading spaces, and line breaks), so the file
  loads cleanly with `java.util.Properties` and no value can inject an extra property or comment
  line.
- **The export matches the browsed view exactly (#9558).** It honors the current **search text**,
  **category**, and **source file** filters *and* every server-side browse filter — *Modified
  from default only*, *Pending restart only*, *Show* (All / Writable / Read-only),
  *Visibility*, *Drifted from disk only*, *Secret only*, *Restart required only*, and
  *Data type* — identically to the catalog list. Invalid filter values or an unknown `format`
  are rejected with HTTP 400.
- The same server-side rules as browsing apply: Admin or Designer role is required, and
  Designer-only callers receive only Developer-visible entries (asking for `visibility=ADMIN`
  as a Designer returns no Admin rows).
- **Secrets are redacted in every format exactly as on screen**: a configured secret appears
  only as `********` (an unset secret is `null` in JSON and empty in CSV/`.properties`); the
  real value is never included in the file.
- The API response is sent with `Content-Disposition: attachment` and a fixed safe filename,
  and `Cache-Control: no-store`, so the snapshot is not cached by browsers or proxies.
- If the export fails (for example a server error), the message is shown inline above the table
  and no file is downloaded; the browsable catalog stays available.

Programmatic callers use the same endpoint with `?format=json|csv|properties` (JSON is the
default when `format` is omitted).

## Importing a redacted snapshot (#9120)

Choose **Import** in the toolbar, paste a redacted export — JSON, `.properties`, or CSV (or pick the
downloaded `.json`/`.properties`/`.csv` file) — and choose
**Preview diff** to safely move a configuration snapshot from another environment onto this server.
A redacted `.properties` export (`format=properties`, #9558) or CSV export (`format=csv`, #9558)
can be pasted or chosen instead —
the panel detects JSON vs `.properties` vs CSV automatically (#9561, #9907) and all three formats
run through the identical preview/apply pipeline below:

- **Preview is always a dry run.** The server validates every key against the catalog and returns a
  typed per-key diff table — key, source file, current value, proposed value, status
  (`CHANGED`, `UNCHANGED`, `INVALID`, `SKIPPED_SECRET`, or `UNKNOWN_KEY`), restart-required flag,
  and validation message — without touching any file. Unknown keys and invalid values are reported
  per row with the validation error. Each known row also carries a `concurrencyToken` for its
  live value (#9905); the apply echoes the checked rows' tokens so a key changed by another
  administrator since the preview is rejected with **HTTP 409** (nothing written or audit-logged)
  and the panel shows a conflict banner with **Re-preview latest server values** instead of
  silently overwriting.
- **Selectively apply part of a diff (#9703).** Each diff row has a selection checkbox (changed
  rows are selected by default; the header checkbox selects/deselects all visible changed rows).
  Turn on **Show changed / issues only** to hide `UNCHANGED` and `SKIPPED_SECRET` rows while you
  review. Uncheck rows you do not want to apply here — for example environment-specific keys such
  as `publicCmsHostname`, `bindPort`, or `auth.publicBaseUrl` when promoting staging to production —
  and the apply button reads **Apply selected (N)** for exactly the rows still checked. Rows left
  unchecked are reported in the diff but are never written.
- **Secrets are never overwritten with a mask.** A secret entry whose proposed value is blank or the
  mask `********` is reported as `SKIPPED_SECRET`: the stored secret on this server is kept
  unchanged, and the mask string is never persisted as a real secret. Secret values are masked in
  every diff row, API response, and audit record — a raw secret is never echoed back.
- **Apply requires an explicit confirmation.** Review the diff, choose **Apply selected (N)**, then
  **Confirm apply**. Only the selected rows are written: an `INVALID` or `UNKNOWN_KEY` row that you
  left unchecked no longer blocks the apply, so you can apply the valid checked rows without first
  hand-editing the payload to remove one broken row (HTTP 400 with nothing written still results
  when a *selected* row is invalid or unknown). Cross-key validation applies to imports too
  (#9268) and, for a selective apply, is checked against the combined post-import state — the
  current values plus the selected rows only: a batch proposing
  `allowCredentials=true` together with (or against the current) wildcard `allowedOrigins=*`, or a
  negative `systemAuditLogRetentionDays`, marks the offending changed row(s) `INVALID` in the
  dry-run preview and blocks applying those selected rows. Because the preview evaluates the whole
  payload, an `INVALID` cross-key pair row can still be checked individually; the server then
  re-validates your selected subset on apply. When the selected rows are valid, the server backs up each touched source file
  (`<file>.bak.<timestamp>`), writes the changes atomically (restoring backups if a write fails),
  audit-logs each change with masked old/new values, and reloads the catalog with the new live
  values. Via the REST API, the selection is the optional `selectedKeys` list on the JSON import
  request body, or repeated/comma-separated `?selectedKeys=` query parameters on the
  `.properties` and CSV imports; omitting it keeps the legacy all-or-nothing apply, and the result reports
  `selectedCount`/`excludedCount` with a per-row `selected` flag.
- **Restart-required keys raise the pending-restart banner.** Applying a change to a
  *Restart required* key marks it *Pending restart* until the CMS is restarted; live-reload keys
  apply immediately with no banner.
- **Import is Admin only.** Non-Admin callers receive HTTP 403 on `POST /services/configcatalog/import`
  before the payload is parsed. Browsing and exporting remain Admin-or-Designer.
- Malformed JSON, a missing `entries` array, duplicate keys, and unsupported schema versions are
  rejected cleanly (HTTP 400 / inline message) without modifying any file.
- **`.properties` import (#9561).** `.properties` text is one `key=value` line per entry (the
  rendering produced by `GET /services/configcatalog/export?format=properties`), with
  `java.util.Properties` semantics: `#`/`!` comment lines and blank lines are ignored, `=`/`:`/
  whitespace separate keys from values, and backslash escapes (`\t`, `\n`, `\r`, `\f`, `\\`,
  `\uXXXX`, escaped spaces/separators, and backslash line continuation) are decoded. The parsed
  entries feed the exact same dry-run diff as JSON, so unknown keys are `UNKNOWN_KEY`, differing
  read-only values are `INVALID`, blank/masked secrets are `SKIPPED_SECRET`, and an apply backs
  up, writes atomically, audit-logs masked changes, and marks restart-required keys pending
  restart. Payloads are rejected with HTTP 400 before any write when they are empty
  (comments-only), exceed 1 MiB, contain raw NUL or a line-break/control character in a parsed
  key or value (after unescaping — catalog values never legitimately contain line breaks), repeat
  a key, or carry a malformed `\uXXXX` escape. Error messages never echo payload values.
  Via the REST API, the WebUI sends the text in a JSON body to
  `POST /services/configcatalog/import-properties` with
  `{ "propertiesText": "<key=value lines>", "dryRun": true, "selectedKeys": [...],
  "expectedTokens": { "<key>": "<token>" } }` (`dryRun` defaults to `true`; omit
  `selectedKeys` for a legacy all-or-nothing apply, #9703, and omit `expectedTokens` for the
  legacy unconditional apply; a stale expectation is HTTP 409, #9905). Sending
  expectations in the request body — never the URL — keeps a bulk apply of ~60 keys far
  below the server's request-header limit and carries keys containing `:` (dynamic logger
  keys) verbatim. The older raw-text form `POST /services/configcatalog/import?dryRun=true|false`
  with `Content-Type: text/plain` (repeatable `?selectedKeys=<key>` for a selective apply)
  remains available for unconditional applies; it no longer accepts `expectedTokens` query
  parameters (any sent are ignored).
- **CSV import (#9907).** CSV text is the RFC 4180 table produced by
  `GET /services/configcatalog/export?format=csv` (#9558): a header row plus one record per
  entry. The header row must carry `key` and `currentValue` columns (in any order, matched
  case-insensitively); every other export column (`displayName`, `description`, `category`,
  `sourceFile`, `dataType`, `defaultValue`, the boolean flags, and so on) is parsed and ignored,
  so a spreadsheet-edited export re-imports cleanly — quoted values may contain commas, doubled
  quotes (`""`), and embedded line breaks in ignored columns. Only the `key` and `currentValue`
  columns are consumed: each entry's `currentValue` is its proposed value, fed into the exact
  same dry-run diff as JSON (unknown keys are `UNKNOWN_KEY`, differing read-only values are
  `INVALID`, blank/masked secrets are `SKIPPED_SECRET`, and an apply backs up, writes atomically,
  audit-logs masked changes, and marks restart-required keys pending restart). The
  spreadsheet-formula neutralization the CSV export applies (a `'` text marker prefixed to
  values starting with `=`, `+`, `-`, `@`, a tab, or a carriage return) is reversed on import, so
  an exported value round-trips byte-for-byte. Payloads are rejected with HTTP 400 before any
  write when they are empty (header only or no records), exceed 1 MiB, contain raw NUL, repeat a
  key, miss the required header columns, repeat a header column, carry a record whose field count
  differs from the header row, or have an unterminated quoted field or characters after a closing
  quote. Line breaks inside quoted fields are ordinary CSV structure (some real values, such as
  multi-line function bodies, contain them) and are judged by the same typed per-row validation
  as a JSON import. Error messages never echo payload values. Via the REST API, the WebUI sends
  the CSV text in a JSON body to `POST /services/configcatalog/import-csv` with
  `{ "csvText": "<csv lines>", "dryRun": true, "selectedKeys": [...],
  "expectedTokens": { "<key>": "<token>" } }` (`dryRun` defaults to `true`; omit
  `selectedKeys` for a legacy all-or-nothing apply, #9703, and omit `expectedTokens` for the
  legacy unconditional apply; a stale expectation on apply is HTTP 409 with nothing written,
  #9905 — tokens ride in the body, never the URL, exactly as on the `.properties` JSON-body
  endpoint above). The older raw form `POST /services/configcatalog/import?dryRun=true|false`
  with `Content-Type: text/csv` (repeatable `?selectedKeys=<key>` for a selective apply)
  remains available for unconditional applies; it no longer accepts `expectedTokens` query
  parameters (any sent are ignored).

## Logging and datasource domains (#9122, logger levels writable #9836)

The catalog also discovers entries from two files:

- **Logging (`log4j2.xml`)** — one entry per configured logger level
  (`log4j2.logger.<name>.level`, plus `log4j2.logger.root.level`) and per
  appender file path / rolled-file pattern (`log4j2.appender.<name>.fileName` /
  `.filePattern`), discovered from the deployed Jetty perc-logging `log4j2.xml`.
  In the CMS file every named/root logger element produces a writable level entry —
  including loggers without an explicit level (they inherit), whose current value is
  blank/unset until a level is set. (Level-less loggers in the read-only DTS/Tomcat
  files still produce no entry.)
  - **Logger levels are writable typed enum entries (#9836).** Admin callers edit a
    level from the schema-driven select (`OFF`, `FATAL`, `ERROR`, `WARN`, `INFO`,
    `DEBUG`, `TRACE`, `ALL`; matching is case-insensitive and the value is saved in
    canonical upper case). The save runs through the same safeguards as every other
    writable key: invalid levels return HTTP 400 with the file untouched, a stale
    concurrency token returns HTTP 409, the prior file is backed up, only the target
    logger's `level` attribute is rewritten (appenders, sibling loggers, and comments
    are preserved), the change is audit-logged, and the key is flagged **Pending
    restart** — restart the server (or reload logging) to apply the new level.
    Rollback, history, reset-to-default (which removes the explicit level so the
    logger inherits again — the entry stays in the catalog with a blank current value,
    so the reset can be rolled back or a new level set without editing the file by
    hand), and import all work for these keys. Designer callers can
    browse and inspect logger levels but every write control stays disabled
    (`canEdit=false`), and the server rejects their writes with HTTP 403.
  - **Appender paths stay read-only**: shown with a **Read-only** badge, with the
    editor, **Save**, and **Roll back last change** controls disabled and an
    explanation in the detail panel. The per-service DTS `*-log4j2.xml` files and
    `log4j2-tomcat.xml` likewise stay read-only for every logger level.
- **Datasources (`perc-datasources.properties` / `perc-datasources.xml`)** — the
  JDBC driver class, a **credential-free JDBC URL summary** (subprotocol, host,
  port, and database only — userinfo, credential parameters such as
  `password=…`, and connection properties are stripped), the username and
  password (**always masked**, exactly like other secrets: `********` plus a
  *Configured (masked)* state), the maximum pool size, and the datasource
  bean/JNDI name. Datasource entries are Admin-visible. When both the
  properties file and the Spring-bean XML file are present, the properties
  file wins for duplicate keys.

These files are parsed with an XXE-hardened parser: a malformed or
entity-bearing (DOCTYPE) file simply contributes no entries instead of
failing the catalog. If a file is not deployed in the usual layout, its
domain contributes no entries and the rest of the catalog is unaffected.

Writes against read-only entries are rejected by the server without touching
disk: `PUT /services/configcatalog/{key}` and
`POST /services/configcatalog/{key}/rollback` return **HTTP 405** for a
read-only key (Admin still required, so non-Admins get 403 first). In an
import, a read-only row that restates the discovered value is `UNCHANGED`,
a differing read-only value is `INVALID` (and blocks the apply), and a
masked datasource password is `SKIPPED_SECRET` as usual — so an export
containing read-only entries round-trips cleanly through preview. Read-only
entries are included in redacted exports with the same masking (the JDBC URL
appears only as its host summary).

## CMS Jetty datasource, HTTP/TLS, JVM, and shutdown domains (#9236)

The catalog also discovers the deployed **CMS Jetty** runtime configuration
files under `jetty/base/` (resolved portably on Linux, Windows, and macOS;
absent files are omitted with no error). Every entry is **read-only** and
**Admin-only** (Designer-only callers never receive them; direct key lookups
return 404 like an unknown key):

- **CMS Jetty datasources (`etc/perc-ds.properties` / `etc/perc-ds.xml`,
  category `Datasources`)** — one set of entries per `perc.ds.<n>.*`
  datasource: `name`, `driver.name`, `driver.class`, `connectiontest`,
  `server` (a credential-free summary — embedded JDBC/userinfo credentials and
  connection properties/query parameters from the first `;` or `?` are
  stripped), `uid` and `pwd`
  (**always masked** with the `********` mask and *Configured (masked)*
  state), `pwd.encrypted`, `connections.min`, `connections.max`, and
  `idle.ms`. When both files are present, `perc-ds.properties` wins for
  duplicate keys and `perc-ds.xml` supplies defaults for keys the properties
  file omits.
- **HTTP/TLS (`etc/installation.properties` and `etc/perc-ssl.xml`,
  category `HTTP/TLS`)** — `jetty.http.port`, `jetty.ssl.port`, keystore/
  truststore paths, and the TLS protocol list (`perc.ssl.protocols`, or the
  `IncludeProtocols` / `IncludeCipherSuites` arrays from `perc-ssl.xml` as
  comma-separated lists under `perc-ssl.includeProtocols` /
  `perc-ssl.includeCipherSuites`), plus Jetty properties such as
  `jetty.sslContext.keystoreType`. **Keystore, truststore, and key-manager
  passwords are always masked** (`********`).
- **JVM and start.d settings (`start.d/jvm.ini`, category `JVM`)** — heap
  sizes as `jvm.xms` / `jvm.xmx`, each `-Dname=value` system property as
  `jvm.system.<name>`, and remaining JVM options as `jvm.flag.<n>` (in file
  order, with the option text in the display name). System properties whose
  name looks credential-bearing (password/secret/token/apiKey/key) **or whose
  value embeds credentials** (credential parameters, URL userinfo, or Oracle
  inline credentials) are **always masked**.
- **HTTP start settings (`start.d/perc.ini`, category `HTTP/TLS`)** — Jetty
  properties such as `jetty.httpConfig.sendServerVersion`.
- **Jetty shutdown (`start.d/shutdown.ini`, category `Shutdown`)** —
  `jetty.shutdown.host`, `jetty.shutdown.port`, `jetty.shutdown.exit`, and
  `jetty.shutdown.key` (**always masked**).

`start.d` overrides under `jetty/base/start.d` are merged with the shipped
`jetty/defaults/start.d` files (base values win), matching how the Jetty
launchers include both directories; defaults are used when the base directory
has no override file.

`perc-ds.xml` and `perc-ssl.xml` are parsed with the XXE-hardened parser: the
shipped Jetty `<!DOCTYPE>` declaration is tolerated without ever fetching the
external DTD or resolving entities, and a malformed or entity-bearing file
contributes no entries for that file. To change any of these values, edit the
backing file under `jetty/base/` (or `jetty/defaults/` for shipped defaults)
and restart the CMS.

## Read-only outbound security and publishing domains (#9237)

The catalog also discovers the outbound files an administrator needs for SSRF
audits and publishing checks — all **read-only**, **Admin-visible**, and
**restart-required** (edit the file and restart the server to change them,
exactly as today):

- **Outbound URL lists (`allowedUrls.properties` / `blockedUrls.properties`)** —
  one entry per *active* pattern (`outbound.allowedUrls.pattern.<n>` /
  `outbound.blockedUrls.pattern.<n>`, category **Outbound**). Blank lines,
  `#` comments, commented examples, and a lone `*` produce no entry, matching
  the server-side loader. Any authority userinfo or credential parameter in a
  pattern is stripped/redacted before display.
- **Outbound proxy (`proxy-config.xml`)** — per configured proxy
  (`proxy.config.<n>.host`, `.port`, `.protocols`, category **Outbound**, plus
  `.user` and `.password`, which are **always masked** like other secrets).
- **Delivery servers (`delivery-servers.xml`)** — per configured server
  (category **Publishing**): `delivery.server.<n>.serverType` (production,
  staging, license, …), `.connectionUrl` and `.adminConnectionUrl` (authority
  userinfo stripped), `.allowSelfSignedCertificate`, `.availableServices`,
  plus `.user` and `.password` (**always masked**).

The same read-only contract as the #9122 domains applies: `PUT` and rollback
return **HTTP 405** without touching disk, imports that restate the
discovered value are `UNCHANGED` while differing values are `INVALID`
(blocking the apply), masked credentials are `SKIPPED_SECRET`, and redacted
exports carry the same masking. Files are parsed with the XXE-hardened parser
and resolved portably under `rxconfig/Server`, `rxconfig/Proxy`, and
`rxconfig/DeliveryServer`; a missing, malformed, or entity-bearing file
simply contributes no entries.
## Audit logging, logger, object store, auth types, and remaining config.xml sections (#9270)

The catalog also discovers the remaining operational files under the deployed
`rxconfig/Server/` config directory (absent optional files are omitted with no
error, so a layout without `perc-auditlog.conf` or `rxlogger.properties` still
lists every other domain). Every entry is **read-only** and **Admin-only**
(Designer-only callers never receive them; direct key lookups return 404 like
an unknown key):

- **Audit logging (`audit-log.properties` and `perc-auditlog.conf`, category
  `Audit`)** — flat settings prefixed `auditLog.<key>` and
  `percAuditlog.<key>`: `generateLog`, log file `filePath`/`fileName`/
  `filePattern`/`extension`, `initiator_type_uri`/`target_type_uri`/
  `observer_type_uri`, and the custom action/event mappings (`login`,
  `adduser`, `pagePublishSchedule`, and so on). The same raw key name can
  appear in both files; the domain prefix keeps each entry distinct.
- **Logger (`rxlogger.properties`, category `Logging`)** — every legacy log4j
  setting prefixed `rxlogger.` (for example `rxlogger.log4j.rootLogger`,
  `rxlogger.log4j.appender.file.File`, `rxlogger.log4j.logger.globaltemplates`).
- **Object store (`objectstore.properties`, category `ObjectStore`)** —
  `objectStore.driverType`, `serverName`, `databaseName`, `objectDirectory`,
  and the connection credentials `objectStore.loginId` / `objectStore.loginPw`
  (**always masked** with the `********` mask and *Configured (masked)* state).
  When `server.properties` overrides `objectStoreProperties`, the catalog
  discovers that configured path (same root-relative semantics as `PSServer`)
  instead of the default `rxconfig/Server/objectstore.properties`.
- **Auth types (`authtypes.properties`, category `Auth`)** — one entry per
  `authtype.N` registration (`authTypes.authtype.<N>`) giving the implementing
  application/resource.
- **Remaining `config.xml` sections (`config.xml`, read-only entries)** —
  - `PSXAcl/PSXAclEntry` (category `Security`) —
    `psxAcl.<type>.<name>.securityProviderType` and one entry per
    `serverAccessLevel` attribute
    (`psxAcl.<type>.<name>.serverAccessLevel.<attribute>`); the shipped
    entries are `psxAcl.user.Default.*` and `psxAcl.role.Admin.*`.
  - `JdbcDriverConfigs/PSXJdbcDriverConfig` (category `Datasources`) —
    `jdbcDrivers.<driver>.className` and `.containerTypeMapping` (for example
    `jdbcDrivers.oracle-thin.className`, `jdbcDrivers.h2.containerTypeMapping`).
  - `SecurityProviders/PSXSecurityProviderInstance` (category `Security`) —
    `securityProvider.<id>.type`, `.name`, and each `<Properties>` leaf
    (`tableName`, `datasourceName`, `uidColumn`, `passwordColumn`,
    `passwordFilter`), plus nested directory/role provider structures as
    attribute entries (`securityProvider.<id>.DirectoryProvider.PSXProvider.class`/
    `.type`, `.PSXProvider.PSXReference.name`/`.type`, and the `RoleProvider`
    equivalents). Password-named leaf keys (`passwordColumn`,
    `passwordFilter`) are **masked** by the catalog's defense-in-depth
    classifier.
  - `PSXSearchConfig/ResultProcessingExits` (category `Search`) —
    `psxSearchConfig.resultProcessingExits.<setId>.<position>.name` per
    `PSXExtensionCall` in each `PSXExtensionCallSet`.

Any credential-looking key (password/passwd/pwd/secret/token/api key/…, plus
exact-token `key`/`sig`/`signature`/`X-Amz-Signature` leaf names from the
outbound classifier in #9237/#9267) or value (credential parameters including
bare `key`/`sig`/`X-Amz-Signature`, URL userinfo) is masked in every response,
export, import diff row, and audit record; the catalog's shared masking
classifier and URL sanitizer are reused, not duplicated. `config.xml` is parsed with the XXE-hardened
parser: a malformed or entity-bearing file contributes no entries instead of
failing the catalog, and the same 405 write/rollback rejection and
UNCHANGED/INVALID/SKIPPED_SECRET import behavior described above applies to
every discovered entry.

## DTS security, Catalina, logging, and Tomcat 11 domains (#9271)

The catalog also discovers the co-located Delivery Tier Service (DTS)
configuration files under `Deployment/Server` (production preferred; the
`Staging/Deployment/Server` layout is the fallback when a file is absent from
production). Every entry is **read-only** and **Admin-only** (Designer-only
callers never receive them; direct key lookups return 404 like an unknown key),
and files are parsed with the XXE-hardened XML parser. When DTS is not
co-located with the CMS, the missing directories degrade gracefully — no DTS
entries appear and no error is raised.

- **DTS Catalina connectors (`conf/perc/perc-catalina.properties`)** — flat
  settings prefixed `dts.catalina.<key>`: `http.*` and `https.*` connector
  settings (for example `dts.catalina.http.port`, `dts.catalina.https.port`,
  `dts.catalina.https.keystoreFile`, `dts.catalina.https.protocols`,
  `dts.catalina.https.ciphers`) under category `HTTP/TLS`, `shutdown.port`
  under category `Shutdown`, and any other key under `Tomcat`.
  `https.keystorePass` (and short `*keystorePass`/`*truststorePass` names) is
  **always masked**.
- **DTS security headers (`conf/perc/perc-security.properties`)** — flat
  settings prefixed `dts.security.<key>` under category `Security`
  (`contentSecurityPolicy`, `cspReportOnly`, `xframeOptionsPolicy`,
  `xssProtection`, `accessControlAllowedOrigins`, `hstsIncludeSubDomains`,
  `hstsMaxAgeSeconds`, `disableCSRFProtection`, `referrerPolicy`,
  `csrfCookieHttpOnly`, `cacheControlMaxAgeValue`/`Unit`, and so on).
- **DTS per-service logging (`conf/perc/<service>-log4j2.xml`)** — one set of
  entries per shipped service file (`caching`, `comments`, `feeds`, `forms`,
  `membership`, `metadata`, `polls`) under category `Logging`, prefixed
  `dts.log4j2.<service>.`: configured logger levels
  (`dts.log4j2.<service>.logger.<name>.level`, including `root`) and appender
  file paths/patterns (`dts.log4j2.<service>.appender.<name>.fileName` /
  `.filePattern`), with `sourceFile` set to that service file.
- **Tomcat 11 catalina properties (`conf/catalina.properties`)** — flat
  settings prefixed `dts.tomcat.catalina.<key>` under category `Tomcat`
  (`package.access`, `package.definition`, `common.loader`, jar-scan filters,
  StringCache flags, and the Percussion `PROPERTY_SOURCE` setting).
- **Tomcat 11 context (`conf/context.xml`)** — entries under category `Tomcat`
  prefixed `dts.tomcat.context.` for the context attributes and each watched
  resource (`dts.tomcat.context.watchedResource.<n>`).
- **Tomcat 11 server (`conf/server.xml`)** — entries under category `Tomcat`
  prefixed `dts.tomcat.server.` flattening the server attributes, listeners,
  global naming resources, service and connectors (indexed when repeated, for
  example `dts.tomcat.server.service.connector.0.port`), nested
  `SSLHostConfig`/`Certificate` attributes (for example
  `...sslHostConfig.certificate.certificateKeystorePassword`, **always
  masked**), engine, realms/credential handlers, hosts, and valves. The
  `Server` element's `shutdown` command (`dts.tomcat.server.shutdown`) is
  **always masked** (`********`), as are keystore/truststore passphrases,
  credential-named attributes, and credential-bearing values. The Tomcat
  `Resource` `auth="Container"` authentication mechanism is not a credential
  and stays visible.
- **Tomcat logging (`log4j2/conf/log4j2-tomcat.xml`)** — logger levels and
  appender file paths/patterns prefixed `dts.log4j2.tomcat.` under category
  `Logging`.

The same read-only contract as the earlier domains applies: `PUT` and rollback
return 405 without touching disk, and import restating a discovered value is
`UNCHANGED` while a differing value is `INVALID`; masked secrets are
`SKIPPED_SECRET`.

## Repository, startup processes, and BrowserUISettings (#9314)

The catalog also discovers the legacy repository datasource file, the startup
process manager flags, and the browser UI settings section. Every entry is
**read-only** and **Admin-only**, writes/rollbacks return HTTP 405, and absent
optional files are omitted with no error:

- **Repository (`rxrepository.properties`, category `Datasources`)** — one
  entry per setting prefixed `rxrepository.` (for example
  `rxrepository.DB_BACKEND`, `rxrepository.DB_SCHEMA`,
  `rxrepository.DB_DRIVER_CLASS_NAME`, `rxrepository.DB_NAME`).
  `rxrepository.PWD` and the `rxrepository.UID` login id are **always masked**.
  `rxrepository.DB_SERVER` is shown only as a credential-free summary
  (subprotocol, host, and database; authority userinfo, credential parameters,
  and connection properties are stripped), never as the raw connection string.
  The file resolves from the deployed `Default/` layout
  (`rxconfig/Server/Default/rxrepository.properties`, mirroring
  `system/config/Default/rxrepository.properties` in the source tree), falling
  back to the installer-generated `rxconfig/Installer/rxrepository.properties`.
- **Startup processes (`startupProcessManager.properties`, category
  `Diagnostics`)** — one entry per flag prefixed `startupProcessManager.`
  (for example `startupProcessManager.DISABLED`, `.RXFIX`,
  `.PSTouchFiles`, `.PSRemovePostEditionTasks`, `.PSImportCustCertificates`,
  `.PSRotateSecureKey`), resolved from the deployed
  `rxconfig/Server/startupProcessManager.properties` like the other
  operational files.
  - **Startup flags and lists are writable typed entries (#9906).** Admin
    callers edit `DISABLED` and `RXFIX` as process-name chip lists (each entry
    must be a simple startup-process class name — dotted fully-qualified names
    are rejected with HTTP 400 because the startup consumer matches simple
    names; accepted lists are saved normalized (trimmed, comma-joined)) and
    `PSTouchFiles`,
    `PSRemovePostEditionTasks`, `PSImportCustCertificates`, and
    `PSRotateSecureKey` as boolean toggles (`true`/`false` only — the startup
    consumers enable only on the literal `true`). Saves back up the prior
    file, rewrite only the target raw property, audit-log the change, flag the
    key **Pending restart** (startup processes run at boot), and support
    rollback, history, reset-to-default (the shipped lists/flags), and import.
    At startup, `RXFIX` selects the RxFix fixes to run and `DISABLED`
    suppresses them — a fix listed in both lists does not run (DISABLED wins),
    so an operator can suppress a shipped `RXFIX` entry without editing the
    `RXFIX` list. Any other key added to the file stays read-only.
- **Browser UI settings (`config.xml`, category `Server`)** — one read-only
  entry per `BrowserUISettings` attribute:
  `browserUiSettings.ContentActions.uiType` and
  `browserUiSettings.SearchSettings.useCurrentCommunity`.

The secret-name classifier shared by the catalog and the read-only domains
now also matches `pwd`, `credential`, `token`, `authorization`, `loginPw`,
and `signingKey` spellings, while policy/lifetime exemptions stay readable —
notably the `allowCredentials` CORS toggle and the `auth.token.*TtlMinutes`
lifetime knobs are **not** masked.

## Tika, feature set, stylesheet filter, translations, and content connector (#9357)

The catalog also discovers the remaining active operational files under
`system/config/`. Every entry is **read-only** and **Admin-only**,
writes/rollbacks return HTTP 405, XML is parsed with external entities and
DTDs disabled (a malformed or entity-bearing file contributes no entries for
that file), and absent optional files are omitted with no error:

- **Tika (`tika-config.xml`, category `Search`)** — the service-loader
  load-error handler (`tika.serviceLoader.loadErrorHandler`) and, per parser
  in document order, its parser class, excluded and included MIME types, and
  excluded parser classes (`tika.parser.<index>.class`,
  `.mimeExclude.<n>`, `.mime.<n>`, `.parserExclude.<n>.class`). Resolved from
  the deployed `rxconfig/tika-config.xml` layout (or `system/config/` in the
  source tree).
- **Feature set (`featureset.xml`, category `Server`)** — per feature, each
  version's number and introduced date
  (`featureset.<Feature>.version.<number>.number` / `.introduced`), resolved
  from `rxconfig/Server/featureset.xml`.
- **Stylesheet cleanup filter (`stylesheetCleanupFilter.xml`, category
  `Server`)** — per allowed namespace in document order, its `name`
  (empty for the default namespace), `declAllowed`, and `declValue`
  attributes, plus nested allowed element/attribute names
  (`stylesheetCleanupFilter.allowedNamespace.<index>...`), resolved from
  `rxconfig/Server/stylesheetCleanupFilter.xml`.
- **Create translations (`sys_createTranslations.properties`, category
  `Server`)** — `createTranslations.sys_relationshiptype` (the translation
  relationship type) and `createTranslations.sys_excludelocales` (the
  comma/semicolon-separated excluded locales). The shipped file's `//`
  comment lines are not treated as settings. Resolved from the deployed
  `rxconfig/i18n/` layout (lowercase; the source tree uses `I18n/`).
- **Content connector (`contentconnector.xml`, category `Import`)** — the
  legacy content-loader configuration walked structurally: connection
  properties, selectors, extractors (including MIME types), loaders, and
  error handling, keyed by element/property name (for example
  `contentConnector.Connection.Properties.Port.Value`). The
  connection `User` login id and `Password` are **always masked**, as is any
  credential-looking key or value. Resolved from
  `rxconfig/ContentConnector/contentconnector.xml` when present.

To change any of these values, edit the originating file and restart the
server to apply it; the catalog never writes them.

## CMS Jetty runtime, Artemis MQ, rewrite, JAAS, and perc-logging (#9398)

The catalog also discovers the remaining live CMS Jetty files shipped under
`modules/perc-jetty/src/main/jetty/defaults/`. Every entry is **read-only** and
**Admin-only**, writes/rollbacks return HTTP 405, redacted export stays masked
and import treats them as no-op (a differing proposed value is reported invalid
in the dry-run diff and never applied), XML is parsed with external entities
disabled (a malformed or entity-bearing file contributes no entries for that
file), and absent optional files are omitted with no error. Base-directory
overrides win over shipped defaults, and all resolution uses portable path
joins:

- **Artemis broker (`etc/artemis/broker.xml`, category `Messaging`)** — the
  broker `name`, `persistence-enabled` and `security-enabled` toggles, the
  bindings/journal/paging/large-messages directories, acceptors (for example
  the in-VM `vm://0` acceptor), address settings (`match`, dead-letter and
  expiry addresses, redelivery delay, auto-create/delete flags), and the
  declared addresses and queues (`PERCUSSION.NOTIFICATIONS`,
  `PERCUSSION.PUBLISHING`, `PERCUSSION.EMAIL`), keyed for example as
  `artemisBroker.persistenceEnabled`,
  `artemisBroker.addressSetting.0.deadLetterAddress`, and
  `artemisBroker.address.PERCUSSION-EMAIL.queue.PERCUSSION-EMAIL.name`.
  Resolved from `jetty/base/etc/artemis/broker.xml` when present, otherwise
  the shipped `jetty/defaults/etc/artemis/broker.xml`.
- **Percussion MQ wiring (`etc/perc-mq.xml`, category `Messaging`)** — the
  embedded broker bean (`set.configResourcePath`, startup call), the JNDI
  `java:/ConnectionFactory` resource and its `vm://0` connection-factory
  argument, and the notification/publish/email queue resources, keyed for
  example as `percMq.ConnectionFactory.arg.1` and
  `percMq.PublishQueue.arg.2.arg.0`. Credential-named `<Set>` values are always
  masked.
- **Jetty rewrite (`etc/jetty-rewrite.xml`, category `HTTP/TLS`)** — the
  rewrite handler bean, its `originalPathAttribute` property (including the
  `requestedPath` default), and each redirect/rewrite rule's class and
  pattern/location/regex/replacement sets, keyed in order as
  `rewrite.set.handler.Rewrite.call.addRule…`, `…call.addRule-1…`, and so on.
- **JAAS login (`etc/login.conf`, category `Auth`)** — per application block
  (for example `rx.policy`), each login module's class, control flag
  (`required`, `sufficient`, …), and options, keyed as
  `jaasLogin.rx.policy.module.0.class` / `.controlFlag` /
  `.option.<name>`. A `password=` option (or any credential-named option) is
  always masked.
- **Percussion logging module (`start.d/perc-logging.ini`, category
  `Logging`)** — active `--module=` directives as
  `percLogging.module.<name>` (the shipped `--module=perc-logging`), plus any
  other `--directive`, `key=value`, or bare flag lines. Commented directives
  are **not** reported as enabled: the shipped `#--module=console-capture`
  line produces no entry, so the catalog never claims console capture is on
  when only the comment remains.

Repeated sibling elements in the Jetty XML are disambiguated with a numeric
suffix (`-1`, `-2`, …), matching the top-level `call.addRule-1` convention:
this applies to nested `<New>` beans under a `<New>`, `<Get>`, `<Set>`,
`<Arg>`, or `<Call>` parent (for example two `<New class="…Rule">` children
yield `…Rule` and `…Rule-1` keys). Single-occurrence keys are unchanged.

To change any of these values, edit the originating file (usually the
deployed `jetty/base` override) and restart the server; the catalog never
writes them. Enabling `console-capture`, for example, means uncommenting its
`--module=` line in `perc-logging.ini` and restarting — after which it also
appears here as `percLogging.module.console-capture`.

## DTS realm, Tomcat users, and remaining routing/operational files (#9399)

The catalog also discovers the DTS delivery-tier realm files and the
remaining `system/config` routing and operational files. Every entry is
**read-only** and **Admin-only**, writes/rollbacks return HTTP 405, redacted
export stays masked and import treats them as no-op, XML is parsed with
external entities disabled (a malformed or entity-bearing file contributes
no entries for that file), and absent optional files are omitted with no
error. All resolution uses portable path joins:

- **DTS realm properties (`dts-realm.properties`, category `Security`)** —
  one masked entry per Jetty `username: password[,roles]` line, keyed
  `dts.realm.properties.<username>`. The password-and-roles value is
  **always masked** and never returned by the API, the UI, or an export.
  The shipped file is locked (comments only, #8220) and contributes no
  entries until an operator supplies their own realm lines.
- **DTS realm beans (`dts-realm.xml`, category `Security`)** — per
  `HashLoginService` bean, its class and each `<Set>` value, keyed for
  example as `dts.realm.metadataLogin.class`,
  `dts.realm.metadataLogin.set.config` (the `dts-realm.properties` file
  name, with its `config.home` system property shown separately), and
  `dts.realm.metadataLogin.set.hotReload`. A credential-named set (such as
  `password`) is always masked. A `<Set>` holding a nested bean (for example a
  datasource bean) is not flattened into the parent set entry; credential
  values nested under it are masked wherever they are emitted.
- **Tomcat users (`conf/tomcat-users.xml`, category `Security`)** — role
  names (`dts.tomcatUsers.role.<n>.rolename`) and user names/roles stay
  visible (the user name comes from the standard `username` attribute or the
  shipped legacy `name` attribute); every `password` (and `digest`) attribute
  is **always masked**,
  including the shipped `${dts.deliverymanager.password.digest}`
  placeholder and empty passwords (shown as secret-but-not-configured).
- **Thumbnail URL mappings (`addThumbnailURL.properties`, category
  `Server`)** — `contenttypeid=variantid` lines keyed
  `thumbnailUrl.<contenttypeid>`. The shipped file has no active mappings.
- **Request handlers (`RequestHandlers.xml`, category `Server`)** — per
  definition, its handler name, class, config file, request-root base
  names, and request types, keyed `requestHandlers.handler.<n>…`.
- **Per-handler configs (`requestHandlers/*.xml`)** — `agentmanager.xml`
  agents with classes and schedules (category `Diagnostics`); `compare.xml`
  and `globaltemplates.xml` options (category `Server`); `jobhandler.xml`
  root-level (handler) init parameters — merged into every category/job by
  the job handler — plus categories, init parameters, and jobs (category
  `Diagnostics`, with credential-named init-parameter values masked); and
  `storedActions.xml`
  summarized as an action-set count plus action-set/action/parameter names
  (category `Server`) rather than flattened. `compare.xml` and
  `storedActions.xml` declare an external DTD; the declaration is tolerated
  but the DTD is never fetched. `activeassembly.xml` and `webservices.xml`
  ship as an empty root element and contribute no entries.
- **MIME map (`mimemap.properties`, category `Server`)** — one entry per
  extension mapping, keyed `mimemap.<extension>` (for example
  `mimemap.aif` → `audio/aiff`).
- **Package/dependency maps (`sys_PackageConfiguration.xml`,
  `sys_DependencyMap.xml`, category `Publishing`)** — per dependency
  definition (`objectType`, handler class, deployable flag, `guidType`, …),
  plus the package deploy order and uninstall-ignore types for the package
  configuration file. On an installed CMS these are read from their deployed
  locations (`sys_Packager/server/cfg/sys_PackageConfiguration.xml` and
  `sys_MultiServerManager/server/cfg/sys_DependencyMap.xml`), falling back to
  the `rxconfig/Server/Deployer` / `rxconfig/Server/Deployment` and source
  layouts.
- **Native library loader (`sys_library_loader.xml`, category
  `Diagnostics`)** — the trace flag and, per operating system, each native
  library name/location loaded at startup.
- **Character encodings (`csmaps.xml`, category `Server`)** — per
  encoding, its standard/Java names and aliases; blank attributes emit no
  entry.
- **Server processes (`rw_processes.xml`, `sys_processes.xml`, category
  `Diagnostics`)** — per process definition, its type, operating systems,
  executable/directory values, and parameters; a credential-named
  parameter value is force-masked.

To change any of these values, edit the originating file and restart the
relevant server (CMS or Delivery Tier); the catalog never writes them.
Never commit a `dts-realm.properties` file with real user lines — it is
operator-supplied secret material.

## DTS service-webapp and CMS secure-webapp properties (#9480)

The catalog also discovers the Delivery Tier service-webapp properties and the
CMS `secure` webapp `conf/perc` properties. Every entry is **read-only** and
**Admin-only**, writes/rollbacks return HTTP 405, redacted export stays masked,
and absent optional files are omitted with no error. Keys are service-scoped
(`dts.<service>.<key>` / `secure.<key>`) so identical raw keys in different
services never collide. Resolution prefers the operator override the services
load at runtime (`Deployment/Server/conf/perc/` for DTS, falling back to the
exploded `webapps/<service>/WEB-INF/` copy; `sys_resources/webapps/secure/conf/perc/`
for the CMS secure webapp, falling back to the exploded Jetty
`webapps/secure/conf/perc/` copy):

- **Service context (`perc-context.properties`, category `Server`)** — one
  `contextLocation` entry per DTS service, keyed for example
  `dts.forms.contextLocation` (comments, feeds, forms, membership, metadata,
  and polls). A shared `conf/perc/perc-context.properties` override applies to
  every service, matching `PSConfigurableApplicationContext`.
- **Forms reCAPTCHA (`perc-form-processor.properties`, category `Security`)** —
  `dts.forms.recaptcha.on` / `.url` stay visible; `dts.forms.recaptcha.secret`
  is **always masked**.
- **Membership mail and session (`perc-email.properties` / category
  `Security`; `perc-membership-services.properties` / category `Security`)** —
  SMTP host/port/TLS/from-address settings stay visible, the SMTP user name and
  `dts.membership.email.password` are **always masked**, and
  `dts.membership.session.timeout.mins` shows the session timeout in minutes.
- **Metadata cache (`cacheManage.properties`, category `Cache`)** — cache
  host/region/wait settings stay visible; `dts.metadata.cacheMgr.password` (and
  the cache user name) is **always masked**.
- **Metadata services (`perc-metadata-services.properties`, category
  `Server`)** — `dts.metadata.query.limit` and
  `dts.metadata.blogpost.scheduler.interval`.
- **Polls database (`perc-polls-services.properties`, category
  `Datasources`)** — `dts.polls.jdbcDriver` and `dts.polls.jdbcUrl`. A JDBC URL
  that embeds credentials is masked as a whole.
- **CMS secure mail (`perc-email.properties`, category `Security`)** — the
  secure webapp's own SMTP settings, keyed `secure.email.*` (distinct from the
  DTS membership copy); `secure.email.password` is **always masked**.
- **Encryption (`perc-encryption.properties`, category `Security`)** —
  `secure.encryption.type`.
- **LDAP / login / web-server (`perc-secured-sections.properties`)** — LDAP
  manager and domain settings, login pages and the `perc.use.ldap` toggle
  (category `Auth`; `secure.ldap.manager.password` is **always masked**),
  membership-service host/protocol/port (category `Server`), and secure-webapp
  HTTP/HTTPS ports (category `HTTP/TLS`).

Any value wrapped in `ENC(...)` is treated as an encrypted secret and masked
even when its key name looks benign. Secrets are never returned raw by the
API, the UI, or an export — only the `********` mask (or "Not set"). To change
any of these values, edit the originating `conf/perc` (or exploded `WEB-INF`)
file and restart the relevant server (CMS or Delivery Tier); the catalog never
writes them.

## Webapp defaults/descriptors, Tomcat 11 web.xml, IIS connector, and macros (#9559)

The catalog also discovers the remaining webapp descriptors, connector properties, and
macro definitions below. Every entry is **read-only** and **Admin-only**, writes and
rollbacks return HTTP 405, redacted export stays masked, XML parses XXE-safely (external
DTD/entity resolution disabled), and absent optional files are omitted with no error:

- **Jetty webdefault (`perc-webdefault.xml`, category `HTTP/TLS`)** — resolved under the
  Jetty base/defaults `etc/` directory. Keys are `jetty.webdefault.*`: `version`,
  `metadataComplete`, the default and JSP servlet definitions
  (`servlet.<servlet-name>.name` / `.class` / `.loadOnStartup` / `.initParam.<param>`),
  servlet mappings (`servletMapping.<servlet-name>.urlPattern.<n>`), `sessionTimeout`,
  `welcomeFile.<n>`, security constraints
  (`securityConstraint.<n>.webResource.<r>.name` / `.urlPattern.<p>` / `.httpMethod.<m>` /
  `.httpMethodOmission.<o>`, `.authConstraintPresent`), and summarized
  `mimeMapping.count` / `localeEncodingMapping.count` entries (the large locale list is
  not flattened).
- **Jetty webapp context descriptors (`CI_Home.xml`, `EI_Home.xml`, `Rhythmyx.xml`,
  category `HTTP/TLS`)** — resolved under the Jetty base `webapps/` directory and keyed
  `jetty.webapp.<app>.*` (for example `jetty.webapp.Rhythmyx.set.contextPath`,
  `.call.setInitParameter.arg.<n>`, session-cookie handler settings, and the error-page
  handler). The small `{CI_Home,EI_Home}/WEB-INF/web.xml` descriptors are keyed
  `jetty.webapp.CI_Home.webXml.*` / `jetty.webapp.EI_Home.webXml.*` (`version`,
  `metadataComplete`, `description`, `displayName`, and any servlet/session settings
  present).
- **DTS Tomcat 11 `web.xml` (category `Tomcat`)** — resolved from
  `Deployment/Server/conf/web.xml` and keyed `dts.tomcat.webapp.*` (`version`,
  `requestCharacterEncoding`/`responseCharacterEncoding`, per-servlet `name` / `class` /
  `loadOnStartup` / `initParam.<param>`, `servletMapping.<servlet-name>.urlPattern.<n>`,
  `sessionTimeout`, `welcomeFile.<n>`). The multi-thousand-row default MIME table is
  represented by a summarized `mimeMapping.count` entry rather than flattened per-row keys.
- **IIS connector properties (`rewrite.properties`, `uriworkermap.properties`,
  `workers.properties`, category `Tomcat`)** — resolved from the DTS Tomcat `conf/`
  directory. Rewrite rules are keyed `iis.tomcat.rewrite.<n>.requested` / `.replacement`,
  URI worker mappings `iis.tomcat.uriworkermap.<n>.pattern` / `.worker` (including
  leading-`!` mod_jk exclusion mappings, which are preserved rather than dropped as
  properties comments), and flat worker settings `iis.tomcat.workers.<rawKey>`
  (credential-named worker settings such as `worker.<name>.password` are masked). The
  shipped `rewrite.properties` is comments-only and contributes no entries until an
  operator supplies active rules.
- **Macro definitions (`sys_macros.xml`, category `Server`)** — resolved from
  `rxconfig/Server/sys_macros.xml` (source tree `system/config/sys_macros.xml`); each
  `PSXMacroDefinition` becomes `sysMacros.macro.<n>.name` / `.class` / `.description`.
  Indexing keeps keys stable and collision-free even though the shipped file repeats an
  `id` value.

Any credential-named value in these domains (for example a password-named servlet init
param or worker credential) is masked as `********` and never returned raw by the API, UI,
or redacted export. To change any of these values, edit the originating file and restart the
relevant server; the catalog never writes them.

## Jetty module descriptors, clientproxy, Java-plugin config, and secure keys (#9761)

The catalog also discovers the remaining Server/JVM-Jetty and Security files below. Every
entry is **read-only** and **Admin-only** (Designer-only callers never receive them; direct
key lookups return 404 like an unknown key), writes and rollbacks return HTTP 405, redacted
export stays masked, and absent optional files are omitted with no error:

- **CMS Jetty module descriptors (`modules/*.mod`)** — resolved under
  `jetty/defaults/modules/` (first existing candidate wins, so a `jetty/base/modules/`
  override beats the shipped default). Each live section is surfaced under
  `jettyModule.<module>.*`: `[ini]` properties as `ini.<property>` (for example
  `jettyModule.perc.ini.jetty.server.stopTimeout`; Jetty's trailing `?` default-only and `+`
  append markers are stripped from the property name, and a repeated property keeps its last
  value, matching Jetty), each `[exec]` JVM argument as `exec.<n>` in file order (the argument
  text is never shown in the display name, so a credential-bearing argument cannot leak
  there, and the entry itself is masked when the argument embeds credentials), and each list
  section (`[xml]`, `[lib]`, `[files]`, `[depend]`/`[depends]`, `[optional]`, `[provides]`,
  `[tags]`) as one comma-joined `list` entry (for example `jettyModule.perc.depend`).
  Commented-out lines are not reported as enabled. The `[description]` prose and the
  `[ini-template]` example block in `jvm.mod`/`contrast.mod` are templates, not live
  configuration, and contribute no entries. Categories follow the module: `perc` and
  `perc-config` are `Server`, `jvm` and `contrast` are `JVM`, `perc-ds` is `Datasources`,
  `perc-logging` is `Logging`, and `perc-mq` is `Messaging`.
- **Client proxy fallback (`clientproxy.properties`, category `Outbound`)** — the legacy
  outbound HTTP proxy read from `rxconfig/Server/clientproxy.properties`, keyed
  `clientProxy.proxyserver` / `clientProxy.proxyport` when active. The shipped file comments
  both entries out, so a fresh install contributes no entries until an operator uncomments
  them; commented examples never surface as enabled.
- **Java-plugin config (`config.xml`, category `Server`)** — each
  `PSXJavaPlugin/@browserkey` is the identity token (like the JDBC `driverName`) and the
  remaining attributes surface as `psxJavaPluginConfig.<browserkey>.<attribute>` (for example
  `psxJavaPluginConfig.Any.downloadlocation`); a repeated browser key is disambiguated rather
  than colliding. This was the last undiscovered section of the shipped `config.xml`.
- **Secure key files (`.key`, `.legacy-key`, category `Security`)** — the
  `rxconfig/secure/.key` instance encryption key and the shipped
  `rxconfig/secure/.legacy-key` surface as `secure.instanceKey` / `secure.legacyKey`. The key
  material is **always masked** (`********` when configured, exactly like a datasource
  password) in the list, detail, audit, and export output — there is no way to read a key
  back through the catalog. An empty key file surfaces with an empty value; an oversized file
  contributes no entry. To rotate a key, replace the file and restart as you would today —
  never through the catalog.

Any credential-bearing value in these domains (a password-named `[ini]` property, a
credential-bearing `[exec]` argument, or the key material itself) is masked and never
returned raw by the API, UI, or redacted export. To change any of these values, edit the
originating file and restart the CMS; the catalog never writes them.

## Remaining deployed config files (#9780)

The catalog also discovers the remaining deployed configuration files below. Every entry is
**read-only**, **Admin-only**, and restart-required (Designer-only callers never receive them;
direct key lookups return 404 like an unknown key), writes and rollbacks return HTTP 405,
redacted export stays masked, and absent optional files are omitted with no error:

- **Apache FOP rendering config (`fop.config`, category `Publishing`)** — the deployed
  `rxconfig/Server/fop.config` read by the toolkit FOP PDF assembler. Surfaced as
  `fop.version`, `fop.base`, `fop.sourceResolution`, `fop.targetResolution`,
  `fop.defaultPageSettings.height`/`width`, and per-renderer settings under
  `fop.renderer.<mime>.*` (identity token from the renderer MIME type, for example
  `fop.renderer.application-pdf.filterList`; active filter lists, configured fonts with their
  `embedUrl`/`metricsUrl`/`triplets`, and simple settings such as `format.type` or
  `link.value`). Commented examples in the shipped file are not reported as enabled.
- **Categories configuration (`default.xml` and `tree.xml`, category `Server`)** — the
  `rxconfig/Categories/default.xml` tree URL read by the page category configuration service
  (`categories.default.treeUrl`, shipped value `../rx_resources/category/category.xml`) and
  the legacy `web_resources/categories/tree.xml` (root label `categories.tree.label`, total
  node count `categories.tree.nodeCount`, and bounded node id/label/selectable detail
  `categories.tree.node.<n>.*` — the shipped tree is empty and only the label and zero node
  count surface).
- **Content editor system definition (`ContentEditorSystemDef.xml`, category `Server`)** —
  the deployed `rxconfig/Server/ContentEditors/ContentEditorSystemDef.xml` loaded by the
  object store content editor system definition. Bounded semantic discovery covers the cache
  timeout (`contentEditorSystemDef.cacheTimeout`), the system fieldset name/count/fields, each
  system-locator backend's child values (alias, datasource, and any configured
  password/userId — credentials mask as `********`), table references, command-handler
  stylesheet lists, application-flow handlers, section-link extension/target pairs,
  command-handler exits, init params, and the display-mapper summary. The large legacy display
  mapper/field blocks are summarized rather than flattened row-by-row.
- **Installer package lists (`InstallPackages.xml` / `InstallPackages.upgrade.xml`, category
  `Server`)** — the active `rxconfig/Installer/InstallPackages.xml` startup package list read
  by the startup package installer (`installPackages.entryCount` plus one
  `installPackages.entry.<package>.status` entry per package, e.g. `PENDING`, `UNINSTALL`,
  `REVERT`; duplicate package names are disambiguated rather than colliding). The deployed
  `rxconfig/Installer/InstallPackages.upgrade.xml` upgrade template is discovered under
  `installPackagesUpgrade.*` when present. The source
  `system/config/PackageInstaller/InstallPackages.{dev,new,upgrade}.xml` files are
  installer-time seeds copied to the active list and are not live runtime configuration, so
  they are not surfaced.
- **Database function definitions (`sys_DatabaseFunctionDefs.xml`, category `Datasources`)** —
  the deployed `rxconfig/Server/sys_DatabaseFunctionDefs.xml` read by the database function
  manager. Each standard function surfaces its driver list
  (`sysDatabaseFunction.<FUNCTION>.drivers`) and each driver its SQL body template and
  parameter names (`sysDatabaseFunction.<FUNCTION>.<driver>.body` / `.params`). The wildcard
  `*` driver is keyed `any` (for example `sysDatabaseFunction.LEFT.any.body`).
- **Live Velocity configuration (`velocity.properties`, `velocity-precompile.properties`,
  `tools.xml`, category `Server`)** — the files actually loaded at runtime:
  `rxconfig/Server/velocity.properties` (`velocity.<key>` entries such as
  `velocity.parser.space_gobbling` and `velocity.directive.foreach.max_loops`),
  `rxconfig/Server/velocity-precompile.properties` (`velocityPrecompile.<key>` autocorrect
  rules), and the deployed `WEB-INF/config/velocity/tools.xml` (`velocityTools.data.<key>`
  and `velocityTools.<scope>.<tool>.class` entries). The staged
  `rxconfig/velocity/<version>/config/` copies for the version switcher are source templates
  copied into those live locations, not separately live configuration, and the legacy
  `system/config/macros.xml` is not loaded by the runtime (the macros loader reads
  `rxconfig/Server/sys_macros.xml`, already covered by #9559, and
  `rxconfig/Server/rx_macros.xml`); neither is surfaced.

Any credential-bearing value in these domains (for example a backend credential password or
userId in the content editor system definition) is masked and never returned raw by the API,
UI, or redacted export. To change any of these values, edit the originating file and restart
the CMS; the catalog never writes them.

## Authentication, mail, and security-header keys (#9119)

The catalog now also maps the remaining high-value authentication and HTTP
security-header keys from `server.properties` (all **Admin-visible**, category
**Security**):

- **Auth mail** — sender address/name, username, STARTTLS/SSL toggles and
  certificate-identity check, connect/socket timeouts, and the workflow-SMTP
  fallback switch (the mail password itself remains the long-standing masked
  secret entry).
- **Directory & account email** — trusting directory-verified email, requiring
  an email address, and requiring unique emails for recovery.
- **MFA** — mode (`off`, `disabled`, `optional`, `cohort`, or `required`),
  required cohorts (comma-separated role/cohort names used in `cohort` mode),
  TOTP issuer label, allowed clock-drift steps, failed-attempt limit and
  lockout minutes, challenge TTL, and step-up window.
- **Token lifetimes** — email-verification, password-reset, and admin
  break-glass token TTLs (minutes).
- **Rate limits** — per-IP/per-email/per-user/per-account request ceilings
  (all must be at least 1; a non-positive value would silently fall back to
  the shipped default).
- **WebAuthn (passkeys)** — relying-party ID/name, allowed origins, the
  user-verification requirement (`required`, `preferred`, or `discouraged`), the
  attestation conveyance (`none` or `direct`), and the authenticator AAGUID
  allowlist/blocklist (comma-separated UUIDs; the blocklist wins on overlap;
  see [Authentication, MFA, and Recovery Readiness](id:admin-authentication-mfa)).
- **SSO break-glass override** — `auth.sso.breakGlassLocalAdminEnabled` is a
  tri-state emergency override of the per-provider break-glass flags:
  `true`/`false` wins over every provider flag, while an empty value (the
  shipped, commented-out state) defers to the provider flags (stored default
  `true`). Values other than `true`/`false`/empty are rejected.
- **HTTP security headers** — CORS allowed headers, the
  `Content-Security-Policy` toggle and value, `Strict-Transport-Security`
  toggle and max-age, `X-Content-Type-Options`, `X-Frame-Options` (`DENY` or
  `SAMEORIGIN`), `X-XSS-Protection`, and `sendErrorStackToClient`.

Restart behavior is split by how the server reads each key: the auth keys
(mail send, MFA policy, token lifetimes, rate limits, WebAuthn) are read
live per request, so edits apply immediately with **no restart**; the HTTP
security-header keys are cached by the security filter at startup, so edits
are flagged **Restart required**. TTLs and rate limits are ordinary policy
knobs, not secrets, and are shown unmasked; the mail password stays masked
as before.

## Search, publishing, import, cache, and audit keys (#9175)

The catalog now also maps the remaining 32 shipped `server.properties` keys,
so **every key in the shipped `server.properties` file is cataloged**:

- **Search & assembly** — whether inline search uses the content browser, the
  default Active Assembly mode (`0` = icons and borders, `1` = none),
  true-inline-template support, the action-panel notification target
  (`actionPanel`/`activeAssembly`), and the assignment community-role filter.
- **Publishing & links** — publishing-log archive location, non-page metadata
  publishing, S3 checksum upload skipping, broken managed-link behavior
  (`deadLink`/`removeLink`/`leaveLink`), links to orphans, automatic managed
  local paths, and HTML-cleaning extensions.
- **Import & site cataloging** — catalog/import page maximums (`-1` = no
  limit) and the per-connection import timeout in seconds (`0` = no timeout).
- **Licensing, widgets & sessions** — the cloud licenses URL, the Widget
  Builder active switch, the client-session warning lead time (minutes), and
  the maximum simultaneous logins (`0` = unlimited).
- **Cache & headers** — XML Assembler cache switch, no-cache template list
  (comma-separated names, `*`, or blank), summary cache size (`-1`/`0` =
  unlimited), thumbnail width, and the `Cache-Control` header toggle/value.
- **Audit & key rotation** — audit-logging switch and configuration file,
  system audit-log retention days (`0` keeps rows indefinitely; negative values
  are rejected; values above `3650` are capped at `3650`),
  the startup seed-rows switch (a QA aid — leave off in production), secure
  key rotation period in days, the screenshot command line template, and the
  external avatar fetch switch.

Most of these are **Admin-visible**; pure tuning knobs (XML Assembler cache,
no-cache templates, summary cache size, thumbnail width, screenshot command)
are **Developer-visible**. Keys the server reads live per request or per
publish (import timeout, publishing and link switches, licenses URL, session
limits, the no-cache template list) apply with **no restart**; keys read once
at startup or cached after first use (audit logging and retention, secure-key
rotation, the import page maximum — existing import queues cache their limit —
the summary cache size, `Cache-Control` headers, screenshot command, external
avatar fetch) are flagged **Restart required**. Boolean switches whose
consumer recognizes only the literal values `true`/`false` reject `yes`/`no`
in the catalog editor, so a saved value can never be read back as the opposite
setting. None of the 32 keys is a secret, so none is masked.

## `config.xml` operational sections (#9235)

The catalog now also maps the operational sections of `config.xml` (all sourced from the shared
server configuration `PSXServerConfiguration`, not the per-application files). Edits write the bound
XML attribute or element in place — creating the section or `<Property>` when absent — and leave
every unrelated element, attribute, and comment untouched; the usual backup, atomic replace,
audit, and rollback rules apply.

- **Logging (`<PSXLogger>`)** — `psxLogger.logErrors`, `psxLogger.logAppStartStop`,
  `psxLogger.logAppStatistics`, `psxLogger.logBasicUserActivity`, and
  `psxLogger.logDetailedUserActivity` (category **Logging**, Admin-visible). These are `yes`/`no`
  flags; the editor offers only that vocabulary because the server treats any other value as
  *not* enabled.
- **Server cache (`<PSXServerCacheSettings>`)** — `psxServerCacheSettings.enabled` (category
  **Cache**, Admin-visible) plus `psxServerCacheSettings.maxMemory` and `maxDiskSpace` (bytes,
  `-1` unlimited, 64-bit values up to the consumer's long range), `maxPageSize` (bytes, `-1` or
  positive), and `agingTime` (minutes, `-1` or positive) (category **Cache**, Developer-visible
  tuning). `0` is rejected for page size and aging time, and `maxMemory`/`maxDiskSpace` cannot both
  be `0` — that pair is rejected before any write on single edits and marked `INVALID` on import,
  because the server's cache-settings parser refuses it.
- **Search (`<PSXSearchConfig>`)** — `psxSearchConfig.adminMaster`, `psxSearchConfig.indexRootDir`,
  and `psxSearchConfig.index_on_startup` (Admin-visible), plus `psxSearchConfig.traceEnabled` and
  `psxSearchConfig.synonym_expansion` (Developer-visible). The index root directory, synonym
  expansion, and index-on-startup settings are `<Properties>/<Property name="…">` entries (index
  root directory is a path; synonyms and startup indexing are `yes`/`no` booleans).
  Index-on-startup is reset to `no` by the server after it indexes once.
- **Security and legacy flags** — `allowDetailedAuthErrorMsgs` (Admin-visible; returns details from
  all attempted security providers when `yes`), `disableSandboxSecurity` (Admin-visible; uses the
  legacy **`y`/`n`** vocabulary, so the editor offers only `y`/`n`), and
  `psxAcl.multiMembershipBehavior` (Admin-visible; exact values `useMaximumAccess`,
  `useMinimumAccess`, `mergeMaximumAccess`, or `mergeMinimumAccess`). The legacy Content Explorer
  applet flag `cxAppletOptions.selectiveViewRefresh` is Developer-visible (`yes`/`no`) under the
  **Server** category.

All of these `config.xml` keys are flagged **Restart required**: the CMS loads `config.xml` into
its in-memory server configuration at startup and the catalog's live-refresh path intentionally
skips `config.xml` keys, so a saved edit shows the pending-restart banner until the CMS restarts.
None is a secret, and the redacted export/import round-trip includes them with the same typed
validation and masked-secret handling as every other entry.

## Who can edit

Saving, importing, rolling back, clearing a secret (#9797), viewing backup history, and viewing audit history require the
**Admin** role (HTTP 403 otherwise, enforced by the server on every write, rollback, clear-secret, import,
history, and audit request). Browsing and
exporting remain Admin-or-Designer. Read-only domain entries (#9122) cannot
be saved, rolled back, or changed by import at any role (HTTP 405 /
`INVALID`); edit their source files directly.

## Secrets are always masked

Secret entries (for example the transactional mail password,
`auth.mail.password`) are **never returned raw** — not by the API, not in
the UI, and not in exports or logs. A configured secret appears only as
`********` with a *Configured (masked)* / *Not configured* state in the
detail view. There is no reveal action. Secret changes are audited with
`********` old/new values in both the durable audit history and the log, and
the audit store file never contains a raw secret. Treat any screen or API
response showing a raw password as a defect and report it.

Blank or masked (`********`) saves always *keep* the stored secret — they
never clear it. To unset an optional secret, use the explicit **Clear
secret** action (#9797; see *Editing a value* above): it removes the key,
backs up the prior file first, and records a masked `CLEAR_SECRET` audit
entry. It is available only to Admins and only for secrets that allow an
empty value; required secrets must be rotated instead. The detail view also
shows when each key was last changed (and, for secrets, how long ago it was
last rotated) from the audit history, without exposing any value.

## Configuration surfaces

| Area | Examples |
|------|----------|
| Server properties | `bindPort`, thread-pool sizes, request queue/time limits |
| Logging | `logTo`, `logUrl` |
| Security | HTTPS enforcement, CSRF check, enabled TLS ciphers, auth mail |
| CORS / proxy / cookie (#9067) | `allowedOrigins`, `allowedMethods`, `allowCredentials`, `sameSiteCookieMode`, `proxyProtocol`, `publicCmsHostname` |
| Auth | `auth.publicBaseUrl`, auth mail host/port/password |
| Auth mail / MFA / tokens / rate limits / WebAuthn (#9119) | `auth.mail.*`, `auth.directory.*`, `auth.email.*`, `auth.mfa.*`, `auth.token.*`, `auth.rateLimit.*`, `auth.webauthn.*`, `auth.sso.breakGlassLocalAdminEnabled` |
| SCIM rate limits (#9708) | `auth.scim.rateLimit.failedAuthPerIpPerMinute`, `auth.scim.rateLimit.requestsPerTokenPerMinute`, `auth.scim.rateLimit.bulkPerTokenPerMinute` |
| SSO endpoint rate limits (#9841) | `auth.sso.rateLimit.requestsPerIpPerMinute`, `auth.sso.rateLimit.loginPerProviderPerMinute`, `auth.sso.rateLimit.trustedProxies` |
| HTTP security headers (#9119) | `allowedHeaders`, `contentSecurityPolicy` (+ toggles), `stricttransportsecuritymaxage`, `xContentTypeOptions`, `xFrameOptions`, `xXSSProtection`, `sendErrorStackToClient` |
| Folder & workflow security (#9067) | `disableFolderItemSecurity`, `folderSecurityOverridesWorkflowSecurity`, `allowItemValidationOnPublicItems`, `loginAutoComplete` |
| Search (#9067) | `maxIndexWriterRamBeforeFlush`, full-text search settings |
| Diagnostics (#9067) | `enableDebugTools`, `enableEstimateStatistics`, `enablePagination`, `domain` |
| Server XML (`config.xml`) | Request root, default application, session timeout, full-text search, `PSXLogger` flags, server cache, `PSXSearchConfig` operational settings, auth/sandbox/ACL/applet flags (#9235) |
| Remaining `config.xml` sections (read-only #9270) | `psxAcl.<type>.<name>.securityProviderType` / `.serverAccessLevel.*`, `jdbcDrivers.<driver>.className`/`.containerTypeMapping`, `securityProvider.<id>.*` (`tableName`, `datasourceName`, `uidColumn`, `passwordColumn`/`passwordFilter` masked), `psxSearchConfig.resultProcessingExits.<setId>.<n>.name` |
| Logging XML (`log4j2.xml`; logger levels writable #9836, appender paths read-only #9122) | `log4j2.logger.<name>.level` (typed enum: `OFF\|FATAL\|ERROR\|WARN\|INFO\|DEBUG\|TRACE\|ALL`), root level, appender `fileName`/`filePattern` (read-only) |
| Logger (`rxlogger.properties`, read-only #9270) | `rxlogger.log4j.rootLogger`, `rxlogger.log4j.appender.<name>.<attr>`, `rxlogger.log4j.logger.<name>` |
| Audit logging (`audit-log.properties`/`perc-auditlog.conf`, read-only #9270) | `auditLog.<key>` / `percAuditlog.<key>` (`generateLog`, `filePath`, `fileName`, `filePattern`, `extension`, `initiator_type_uri`, `target_type_uri`, `observer_type_uri`, action mappings) |
| Object store (`objectstore.properties`, read-only #9270) | `objectStore.driverType`, `serverName`, `databaseName`, `objectDirectory`, `loginId`/`loginPw` (masked) |
| Auth types (`authtypes.properties`, read-only #9270) | `authTypes.authtype.<N>` |
| Repository (`rxrepository.properties`, read-only #9314) | `rxrepository.DB_SERVER` (credential-free summary), `DB_BACKEND`, `DB_SCHEMA`, `DB_DRIVER_NAME`, `DB_DRIVER_CLASS_NAME`, `DB_NAME`, `DSCONFIG_NAME`, `UID`/`PWD` (masked) |
| Startup processes (`startupProcessManager.properties`, writable typed #9906; was read-only #9314) | `startupProcessManager.DISABLED`/`RXFIX` (chip lists), `PSTouchFiles`, `PSRemovePostEditionTasks`, `PSImportCustCertificates`, `PSRotateSecureKey` (boolean toggles) |
| Browser UI settings (`config.xml` `BrowserUISettings`, read-only #9314) | `browserUiSettings.ContentActions.uiType`, `browserUiSettings.SearchSettings.useCurrentCommunity` |
| Datasources (`perc-datasources`, read-only #9122) | `datasources.jdbcDriver`, `datasources.jdbcUrl` (host summary), `datasources.username`/`password` (masked), `maximumPoolSize`, datasource/JNDI name |
| CMS Jetty datasources (`perc-ds.properties`/`perc-ds.xml`, read-only #9236) | `perc.ds.<n>.name`, `.driver.name`, `.driver.class`, `.connectiontest`, `.server` (credential-free summary), `.uid`/`.pwd` (masked), `.pwd.encrypted`, `.connections.min`/`.max`, `.idle.ms` |
| CMS Jetty HTTP/TLS (`installation.properties`/`perc-ssl.xml`, read-only #9236) | `jetty.http.port`, `jetty.ssl.port`, `jetty.sslContext.keyStorePath`/`trustStorePath`, keystore/truststore/key-manager passwords (masked), `perc.ssl.protocols`, `perc-ssl.includeProtocols`/`includeCipherSuites`, `jetty.sslContext.keystoreType` |
| CMS Jetty JVM/shutdown (`start.d/{jvm,perc,shutdown}.ini`, read-only #9236) | `jvm.xms`/`jvm.xmx`, `jvm.system.<name>` (credential-looking names masked), `jvm.flag.<n>`, `jetty.httpConfig.sendServerVersion`, `jetty.shutdown.host`/`port`/`exit`, `jetty.shutdown.key` (masked) |
| Outbound URL lists (`allowedUrls.properties`/`blockedUrls.properties`, read-only #9237) | `outbound.allowedUrls.pattern.<n>`, `outbound.blockedUrls.pattern.<n>` (active glob patterns; userinfo stripped) |
| Outbound proxy (`proxy-config.xml`, read-only #9237) | `proxy.config.<n>.host`/`.port`/`.protocols`, `.user`/`.password` (masked) |
| Delivery servers (`delivery-servers.xml`, read-only #9237) | `delivery.server.<n>.serverType`/`.connectionUrl`/`.adminConnectionUrl`/`.allowSelfSignedCertificate`/`.availableServices`, `.user`/`.password` (masked) |
| DTS Catalina (`perc-catalina.properties`, read-only #9271) | `dts.catalina.http.*`/`https.*` (HTTP/TLS), `dts.catalina.https.keystorePass` (masked), `dts.catalina.https.keystoreFile`/`keyAlias`/`protocols`/`ciphers`, `dts.catalina.shutdown.port` (Shutdown) |
| DTS security headers (`perc-security.properties`, read-only #9271) | `dts.security.contentSecurityPolicy`, `cspReportOnly`, `xframeOptionsPolicy`, `xssProtection`, `accessControlAllowedOrigins`, `hsts*`, `disableCSRFProtection`, `referrerPolicy`, `csrfCookieHttpOnly`, `cacheControlMaxAge*` |
| DTS service logging (`caching`/`comments`/`feeds`/`forms`/`membership`/`metadata`/`polls` `*-log4j2.xml`, read-only #9271) | `dts.log4j2.<service>.logger.<name>.level` (incl. `root`), `dts.log4j2.<service>.appender.<name>.fileName`/`.filePattern` |
| Tomcat 11 catalina (`catalina.properties`, read-only #9271) | `dts.tomcat.catalina.package.access`, `.package.definition`, `.common.loader`, jar-scan filters, StringCache flags, `...digester.PROPERTY_SOURCE` |
| Tomcat 11 context/server (`context.xml`, `server.xml`, read-only #9271) | `dts.tomcat.context.watchedResource.<n>`, `dts.tomcat.server.port`/`.shutdown` (shutdown masked), `dts.tomcat.server.service.connector.<n>.*`, `...sslHostConfig.certificate.certificateKeystorePassword` (masked), engine/realm/host/valve attributes |
| Tomcat logging (`log4j2-tomcat.xml`, read-only #9271) | `dts.log4j2.tomcat.logger.<name>.level` (incl. `root`), `dts.log4j2.tomcat.appender.<name>.fileName`/`.filePattern` |
| DTS service-webapp properties (read-only #9480) | `dts.<service>.contextLocation`, `dts.forms.recaptcha.*` (`secret` masked), `dts.membership.email.*` (`password` masked) + `session.timeout.mins`, `dts.metadata.cacheMgr.*` (`password` masked) + `query.limit`/`blogpost.scheduler.interval`, `dts.polls.jdbcDriver`/`jdbcUrl` (credential URLs masked) |
| CMS secure-webapp `conf/perc` (read-only #9480) | `secure.email.*` (`password` masked), `secure.encryption.type`, `secure.ldap.*` (`manager.password` masked), `secure.perc.login.*`, `secure.perc.webserver.*`, `secure.membership.service.*` |
| Jetty webapp defaults and descriptors (read-only #9559) | `jetty.webdefault.*` (`version`, `servlet.<name>.class`/`.initParam.*`, `sessionTimeout`, `welcomeFile.*`, `securityConstraint.*`, `mimeMapping.count`, `localeEncodingMapping.count`), `jetty.webapp.{CI_Home,EI_Home,Rhythmyx}.*`, `jetty.webapp.{CI_Home,EI_Home}.webXml.*` |
| Tomcat 11 web.xml and IIS connector (read-only #9559) | `dts.tomcat.webapp.*` (`version`, `servlet.*`, `servletMapping.*`, `sessionTimeout`, `welcomeFile.*`, `mimeMapping.count`), `iis.tomcat.rewrite.<n>.*`, `iis.tomcat.uriworkermap.<n>.*`, `iis.tomcat.workers.<key>` (`password` masked) |
| Macro definitions (read-only #9559) | `sysMacros.macro.<n>.name`, `.class`, `.description` |

See [Server Operations](id:admin-server-ops) for process control and the
restart procedure. Prefer this screen (or the REST writes below) over
hand-editing the files: writes are validated, backed up, and audited.

## Integrator notes

REST (secrets masked in every response):

- `GET /services/configcatalog?q=<text>&category=<category>&sourceFile=<server.properties|config.xml|log4j2.xml|perc-datasources.properties|perc-datasources.xml|perc-ds.properties|perc-ds.xml|installation.properties|perc-ssl.xml|jvm.ini|perc.ini|shutdown.ini|allowedUrls.properties|blockedUrls.properties|proxy-config.xml|delivery-servers.xml|audit-log.properties|perc-auditlog.conf|rxlogger.properties|objectstore.properties|authtypes.properties|perc-catalina.properties|perc-security.properties|caching-log4j2.xml|comments-log4j2.xml|feeds-log4j2.xml|forms-log4j2.xml|membership-log4j2.xml|metadata-log4j2.xml|polls-log4j2.xml|catalina.properties|context.xml|server.xml|log4j2-tomcat.xml>|rxrepository.properties|startupProcessManager.properties|perc-webdefault.xml|CI_Home.xml|EI_Home.xml|Rhythmyx.xml|web.xml|rewrite.properties|uriworkermap.properties|workers.properties|sys_macros.xml|perc.mod|perc-config.mod|perc-ds.mod|perc-logging.mod|perc-mq.mod|jvm.mod|contrast.mod|clientproxy.properties|.key|.legacy-key|fop.config|default.xml|tree.xml|ContentEditorSystemDef.xml|InstallPackages.xml|InstallPackages.upgrade.xml|sys_DatabaseFunctionDefs.xml|velocity.properties|velocity-precompile.properties|tools.xml>`
  — Admin or Designer role required. Designer-only callers receive only
  `DEVELOPER`-visibility entries; Admins receive both visibilities. Discovered
  read-only domain entries (#9122, categories `Logging`/`Datasources`), the
  CMS Jetty domains (#9236, categories `Datasources`/`HTTP/TLS`/`JVM`/`Shutdown`),
  and the outbound domains (#9237, categories `Outbound`/`Publishing`), the
  operational domains (#9270, categories `Audit`/`Logging`/`ObjectStore`/`Auth`
  plus the remaining `config.xml` `Security`/`Datasources`/`Search` entries),
  and the DTS security/Catalina/logging and Tomcat 11 domains (#9271, categories
  `Security`/`HTTP/TLS`/`Shutdown`/`Logging`/`Tomcat`), and the
  repository/startup domains (#9314, categories `Datasources`/
  `Diagnostics` plus the `config.xml` `BrowserUISettings` `Server` entries)
  carry `readOnly: true` and `ADMIN` visibility. Each entry also carries the
  optional schema-driven constraint metadata (#9397): `allowedValues` (closed
  enum or vocabulary-restricted boolean values; absent for free-form and
  generic boolean keys), `allowEmpty` (`true` when validation accepts an
  empty/unset value, `false` when empty is rejected), and
  `minValue`/`maxValue` (inclusive bounds for bounded integer/long keys; absent
  when unbounded or non-numeric). `server.properties` entries additionally
  carry `inMemoryDrift` (true when the live in-memory value differs from the
  value on disk, #9838) and `onDiskValue` (the masked on-disk value; absent
  when not on disk or the file is unreadable). These fields mirror the server-side
  validation rules one-to-one — for example `bindPort` carries `minValue: 1`,
  `maxValue: 65535`; `logTo` carries `allowedValues: ["DBMS", "FILE"]`,
  `allowEmpty: false`; and `proxyProtocol` carries
  `allowedValues: ["http", "https"]`, `allowEmpty: true`. Discovered domains
  remain masked/read-only; datasource, proxy, and
  delivery-server usernames/passwords, object store login id/password,
  repository `UID`/`PWD`, TLS
  keystore/truststore/key-manager and Tomcat `keystorePass` passphrases, the
  Jetty and Tomcat shutdown secrets, password-named XML keys/attributes, and
  credential-bearing values are masked, and JDBC and connection URLs are
  credential-free host summaries. The optional server-side browse filters
  (#9482) combine with `q`/`category`/`sourceFile`:
  `modifiedOnly=true` (only entries differing from the shipped default),
  `pendingRestart=true|false` (only pending restart / only not pending),
  `readOnly=true|false` (only read-only discovery entries / only writable
  entries), `visibility=ADMIN|DEVELOPER` (case-insensitive primary
  visibility; any other value is 400), and `driftedOnly=true` (only
  `server.properties` entries whose live in-memory value differs from the
  on-disk value, #9838), `secret=true|false` (only secret / only non-secret entries),
  `restartRequired=true|false` (only restart-required entries / only entries that do not
  require a restart — distinct from `pendingRestart`, which reflects a dirty edit), and
  `type=<data-type>` (exact data-type match, case-insensitive, #9908). Invalid booleans are 400. The filters
  never bypass RBAC: Designer-only callers still receive only `DEVELOPER`
  entries (an explicit `visibility=ADMIN` returns an empty list rather than
  Admin rows).
- `GET /services/configcatalog/facets` (#9482) — Admin or Designer role
  required. Returns the server-driven browse facets for the caller's visible
  catalog: `categories` (distinct visible categories sorted
  case-insensitively), `sourceFiles` (distinct visible source files sorted
  case-insensitively), summary counts `total`, `modifiedCount`,
  `pendingRestartCount`, `readOnlyCount`, `writableCount`, and
  `inMemoryDriftCount` (#9838, visible server.properties entries whose live
  in-memory value differs from disk), `secretCount` and `restartRequiredCount` (#9908 —
  visible secret entries and visible restart-required entries), and `types` (#9908 —
  distinct visible data types sorted case-insensitively) over the full
  visible catalog (not narrowed by browse filters), and `canEdit` (#9653 —
  `true` when the caller is Admin and may write, `false` for read-only
  Designer callers, derived from the same fail-closed Admin check used for
  writes). A Designer-only caller's facets are derived only from
  `DEVELOPER`-visibility entries.
- `GET /services/configcatalog/pending-restart` (#9704) — Admin or Designer role
  required. Returns the durable pending-restart records with cluster ownership metadata:
  `key`, `nodeId` (the node that recorded the edit), `changedBy`, and `changedAt` (ISO-8601),
  sorted by key. Metadata only — never a configuration or secret value. The same visibility
  rules as the list endpoint apply (a Designer-only caller never receives records for
  `ADMIN`-visibility keys); Admin callers also see orphaned records whose key is no longer in
  the catalog, so they can be inspected and cleared.
- `POST /services/configcatalog/pending-restart/clear` — **Admin only** (#9704; non-Admins
  receive HTTP `403` before the payload is inspected). Clears pending-restart records selected
  by exactly one of: `keys` (an explicit list of catalog keys) or `nodeId` (every record
  recorded by that node — e.g. entries orphaned by a decommissioned cluster node). Supplying
  both or neither, a blank/invalid key, or a blank `nodeId` returns HTTP `400` and clears
  nothing. The sidecar is rewritten atomically; keys with no pending record are a no-op; each
  actually cleared record is audit-logged with action `CLEAR` (actor, key, source file,
  timestamp — metadata only, masked value fields `null`; no configuration file or value is
  changed). The response carries `clearedKeys`, `clearedEntries`, `clearedCount`, and
  `remainingCount`.
- `GET /services/configcatalog/export?q=<text>&category=<category>&sourceFile=<server.properties|config.xml|log4j2.xml|perc-datasources.properties|perc-datasources.xml|perc-ds.properties|perc-ds.xml|installation.properties|perc-ssl.xml|jvm.ini|perc.ini|shutdown.ini|allowedUrls.properties|blockedUrls.properties|proxy-config.xml|delivery-servers.xml|audit-log.properties|perc-auditlog.conf|rxlogger.properties|objectstore.properties|authtypes.properties|perc-catalina.properties|perc-security.properties|caching-log4j2.xml|comments-log4j2.xml|feeds-log4j2.xml|forms-log4j2.xml|membership-log4j2.xml|metadata-log4j2.xml|polls-log4j2.xml|catalina.properties|context.xml|server.xml|log4j2-tomcat.xml|rxrepository.properties|startupProcessManager.properties|perc-webdefault.xml|CI_Home.xml|EI_Home.xml|Rhythmyx.xml|web.xml|rewrite.properties|uriworkermap.properties|workers.properties|sys_macros.xml|perc.mod|perc-config.mod|perc-ds.mod|perc-logging.mod|perc-mq.mod|jvm.mod|contrast.mod|clientproxy.properties|.key|.legacy-key|fop.config|default.xml|tree.xml|ContentEditorSystemDef.xml|InstallPackages.xml|InstallPackages.upgrade.xml|sys_DatabaseFunctionDefs.xml|velocity.properties|velocity-precompile.properties|tools.xml>`&modifiedOnly=<true|false>&pendingRestart=<true|false>&readOnly=<true|false>&visibility=<ADMIN|DEVELOPER>&driftedOnly=<true|false>&secret=<true|false>&restartRequired=<true|false>&type=<data-type>&format=<json|csv|properties>`
  — **redacted download** of the filtered catalog for auditing/environment diffing (#9068;
  browse-filter parity and CSV/`.properties` formats #9558). `format=json` (the default) returns
  `{ "schemaVersion": "1", "exportedAt": "<ISO-8601 instant>", "entries": [...] }`;
  `format=csv` returns an RFC 4180 table with spreadsheet-formula neutralization;
  `format=properties` returns escaped Java `.properties` text (`key=currentValue` per line).
  Unknown formats and invalid boolean/visibility values return HTTP 400. All filters match the
  list endpoint exactly, with the same Admin-or-Designer RBAC, visibility filtering, and secret
  masking; sends `Content-Disposition: attachment` with a fixed safe filename per format and
  `Cache-Control: no-store`.
- `GET /services/configcatalog/{key}` — for example
  `GET /services/configcatalog/auth.mail.password` returns
  `currentValue: "********"` when a password is set, never the password.
  The same optional `allowedValues` / `allowEmpty` / `minValue` / `maxValue`
  constraint metadata (#9397) is returned as on the list endpoint.
  For a Designer-only caller, an `ADMIN`-visibility key returns 404, the
  same as an unknown key.
- `PUT /services/configcatalog/{key}` with `{ "value": "<typed value>" }` —
  **Admin only**. Invalid values return 400 with nothing written; unknown
  keys return 404; **read-only keys (`log4j2.xml` appender paths/`perc-datasources`, #9122 — CMS
  `log4j2.logger.<name>.level` keys are writable typed-enum exceptions since #9836, and an
  invalid level value returns 400 as above;
  `perc-ds.*`/`installation.properties`/`perc-ssl.xml`/`start.d` ini keys,
  #9236; outbound files, #9237; `audit-log.properties`/`perc-auditlog.conf`/`rxlogger.properties`/`objectstore.properties`/`authtypes.properties` and read-only `config.xml` section keys, #9270; DTS `perc-catalina.properties`/`perc-security.properties`/`*-log4j2.xml`/`catalina.properties`/`context.xml`/`server.xml`/`log4j2-tomcat.xml` keys, #9271; `rxrepository.properties` keys, `startupProcessManager.properties` non-promoted keys (its `DISABLED`/`RXFIX` lists and four boolean flags are writable exceptions since #9906), and `BrowserUISettings` keys, #9314; `jettyModule.*` module-descriptor keys, `clientProxy.*` keys, `secure.*` key-file keys, and `psxJavaPluginConfig.*` keys, #9761; `fop.*`, `categories.*`, `contentEditorSystemDef.*`, `installPackages*`, `sysDatabaseFunction.*`, `velocity.*`, `velocityPrecompile.*`, and `velocityTools.*` keys, #9780) return 405** with nothing written. For secret keys, `""` or `"********"`
  keeps the stored secret. The response entry carries `pendingRestart: true`
  for restart-required keys, plus durable `changedBy`, `changedAt`, and
  `restartRequiredSince` metadata (#9189) that survives restarts until the edited node
  next boots after the edit (which auto-clears it). No secret value is ever stored in or
  returned with this metadata.
- `GET /services/configcatalog/{key}/history` — **Admin only** (#9121). Returns the
  managed backups of the key's source file, newest first, each with `backupId`,
  ISO-8601 `timestamp`, and the masked diff relative to rolling back to it
  (`currentValue` = live value, `backupValue` = snapshot value, `changed`, `secret`,
  `restartRequired`). Secret values are always `********` (or `null` when unset).
  Unknown keys return 404; read-only keys return an empty list.
- `GET /services/configcatalog/{key}/history/diff?backupId=<backupId>` —
  **Admin only** (#9702). Previews a file-wide rollback: every catalog key in
  the key's source file whose live value differs from the selected snapshot
  (the requested key plus sibling keys that would revert), secret-masked, with
  the resolved `backupId`, `changedCount`, and `siblingChangedCount`. The
  optional `backupId` selects a specific history snapshot; omitted/blank
  previews the latest backup. Computing the preview writes nothing. Malformed
  backupIds return 400, unknown backupIds and keys with no backup return 404,
  and read-only keys return 405.
- `POST /services/configcatalog/{key}/rollback` — **Admin only**; restores
  the latest `<file>.bak.<timestamp>` backup for the key's source file
  (404 when no backup exists; **405 for read-only keys**). The optional
  `?backupId=<backupId>` query parameter restores that specific history snapshot
  instead (#9121); the pre-rollback file is backed up first and the restore is audited with
  masked values — one `ROLLBACK` record per key in the file whose value actually
  changes (#9702), with matching live refresh and pending-restart flagging. Malformed backupIds (path traversal, separators, unrelated file
  names) return 400 with nothing restored; well-formed unknown backupIds return 404.
- `POST /services/configcatalog/{key}/reset` — **Admin only** (#9481); restores
  the key's shipped catalog default in one click. The prior source file is
  backed up first (so a reset can be undone by rolling back), the default is
  written atomically, the restore is audited with action `RESET` and masked
  values, and restart-required keys carry `pendingRestart: true` in the
  response. Keys with no shipped default (`null`, unset) are removed from the
  source file so the consumer default applies — the literal `"null"` is never
  written. Unknown keys return 404; **read-only keys return 405** with nothing
  written; a reset that would violate a cross-key rule returns 400 with
  nothing written.
- `GET /services/configcatalog/audit?key=<key>&actor=<actor>&sourceFile=<file>&action=<UPDATE|IMPORT|ROLLBACK|RESET|CLEAR>&since=<iso>&until=<iso>&offset=<n>&limit=<n>`
  — **Admin only** (#9190; HTTP 403 fail-closed before any read or date parsing). Returns a paged
  audit history `{ "entries": [...], "total": N, "offset": O, "limit": L }`, newest first. Each
  entry carries `key`, `action` (`UPDATE`, `IMPORT` for applied import rows only, `ROLLBACK`, `RESET`, or `CLEAR` for a pending-restart clear, #9704),
  `actor`, ISO-8601 `timestamp`, `sourceFile`, secret-masked `oldValueMasked` /
  `newValueMasked` (`********` or `<unset>` for secrets, never raw), `restartRequired`, and
  `backupFileName`. Optional filters: exact `key`, case-insensitive `actor`, `sourceFile`, and
  `action` (unknown action values return 400, #9269),
  and inclusive ISO-8601 instants `since`/`until` (invalid instants return 400). `offset` is
  clamped to `>= 0`; a non-positive `limit` defaults to 50 and values above 200 are clamped to
  200. Unknown keys simply match no rows (empty page, never 404). Durable records live in
  `rxconfig/Server/configuration-catalog-audit.jsonl` (newest 2,000 retained). Wire note
  (#9753): the mapped-JSON writer may collapse a single-entry page to a bare object
  (`"entries":{...}`) and omit `entries` on an empty page, and numeric-looking masked
  values may arrive unquoted — API clients should normalize (missing → `[]`, object →
  `[entry]`, compare masked values textually) exactly as the shipped WebUI audit panel
  does.
- `GET /services/configcatalog/audit/export?format=csv|json&key=<key>&actor=<actor>&sourceFile=<file>&action=<UPDATE|IMPORT|ROLLBACK|RESET|CLEAR>&since=<iso>&until=<iso>`
  — **Admin only** (#9269; HTTP 403 fail-closed before any validation or read). Downloads every
  record matching the same filters as the audit list (no paging), newest first, with
  `Content-Disposition: attachment` and `Cache-Control: no-store`. `format=csv` (the default is
  `json`) produces RFC 4180 CSV with spreadsheet formula-injection neutralization;
  secret values are re-masked server-side (`********` or `<unset>`), so raw credentials or tokens
  are never exported. Unknown formats, actions, or instants return 400.
- `POST /services/configcatalog/import` with
  `{ "schemaVersion": "1", "dryRun": true, "entries": [ { "key": "bindPort", "currentValue": "8080" } ] }`
  — **Admin only** (HTTP 403 before parsing for non-Admins; #9120). `entries` uses the redacted
  export shape, where each entry's `currentValue` is the proposed value. `dryRun` defaults to
  `true` and never modifies files; the response carries typed rows
  (`key`, `sourceFile`, `currentValue`, `proposedValue`, `status`, `restartRequired`,
  `validationError`) with `status` one of `CHANGED`, `UNCHANGED`, `INVALID`, `SKIPPED_SECRET`,
  or `UNKNOWN_KEY`, plus summary counts, `restartRequiredKeys`, `backupFileNames`, and `applied`.
  Secret entries proposed blank or as `********` are skipped (`SKIPPED_SECRET`) and the stored
  secret is kept. `dryRun=false` rejects any payload with `INVALID`/`UNKNOWN_KEY` rows (HTTP 400,
  nothing written); otherwise it backs up each touched source file, applies atomically, audits
  masked changes, and marks restart-required keys pending restart. Malformed payloads
  (missing `entries`, duplicate keys, unsupported `schemaVersion`) are HTTP 400. Read-only
  domain rows (#9122; #9236 Jetty files; #9237 outbound files; #9270 operational/config.xml; #9271 DTS/Tomcat 11 files) that restate the discovered value are `UNCHANGED`; a differing read-only
  value is `INVALID` and blocks the apply.
- `POST /services/configcatalog/import-properties` with a JSON body
  `{ "propertiesText": "<key=value lines>", "dryRun": true|false, "selectedKeys": [...],
  "expectedTokens": { "<key>": "<token>" } }` (#9561) — **Admin only** (HTTP 403 before parsing
  for non-Admins). One `key=value` line per entry inside `propertiesText`, as produced by
  `export?format=properties` (#9558); `#`/`!` comment lines and blank lines are ignored and
  `java.util.Properties` escapes are decoded. The response is the same typed diff result as the
  JSON mode above (`dryRun` defaults to `true` and never modifies files; `dryRun=false` applies
  valid changes atomically after backup, skipping masked secret sentinels). `selectedKeys`
  restricts the apply to those keys (#9703); the optional `expectedTokens` map echoes preview
  concurrency tokens in the request **body** so a stale apply is HTTP 409 with nothing written
  (#9905) — tokens are never sent in the URL (bulk applies would exceed the request-header
  limit, and keys containing `:` are carried verbatim as JSON map keys). Empty/comments-only,
  oversized (> 1 MiB), duplicate-key, NUL- or line-break/control-bearing, and malformed-escape
  payloads are HTTP 400 with nothing written.
- `POST /services/configcatalog/import?dryRun=true|false` with a raw `.properties` body
  (`Content-Type: text/plain`; #9561) — the legacy raw-text form of the endpoint above, kept for
  unconditional applies (repeatable `?selectedKeys=<key>` for a selective apply). It no longer
  accepts `expectedTokens` query parameters; use the JSON-body endpoint for OCC-protected
  applies.
- `POST /services/configcatalog/import-csv` with a JSON body
  `{ "csvText": "<csv lines>", "dryRun": true|false, "selectedKeys": [...],
  "expectedTokens": { "<key>": "<token>" } }` (#9907) — **Admin only** (HTTP 403 before parsing
  for non-Admins). One record per entry under a header row carrying `key` and `currentValue`
  inside `csvText`, as produced by `export?format=csv` (#9558); RFC 4180 quoting is honored,
  extra columns are ignored, and the export's spreadsheet-formula neutralization markers are
  reversed so values round-trip. The response is the same typed diff result as the JSON mode
  (`dryRun` defaults to `true` and never modifies files; `dryRun=false` applies valid changes
  atomically after backup, skipping masked secret sentinels). `selectedKeys` restricts the
  apply to those keys (#9703); the optional `expectedTokens` map echoes preview concurrency
  tokens in the request **body** so a stale apply is HTTP 409 with nothing written (#9905) —
  tokens are never sent in the URL, exactly as on `/import-properties`. Empty/header-only,
  oversized (> 1 MiB), duplicate-key, NUL-bearing, missing/duplicate-header-column,
  wrong-field-count, and malformed-quoting payloads are HTTP 400 with nothing written.
- `POST /services/configcatalog/import?dryRun=true|false` with a raw CSV body
  (`Content-Type: text/csv`; #9907) — the legacy raw-text form of the endpoint above, kept for
  unconditional applies (repeatable `?selectedKeys=<key>` for a selective apply, #9703). It no
  longer accepts `expectedTokens` query parameters; use the JSON-body endpoint for
  OCC-protected applies. The same payload rules as the JSON-body form apply (header row,
  RFC 4180 quoting, formula-marker reversal, and the HTTP 400 conditions above).

Unknown keys return 404; callers without the role return 403 before any
key lookup.

## Pre-save confirmation with a masked diff and Revert draft (#9821)

High-impact single-key edits no longer write immediately from the detail panel.
Choosing **Save** for one of the following edit classes opens an in-app
confirmation dialog that shows exactly what will change, with secret values
masked, before any request is sent:

| High-impact class | When the dialog opens | What it shows |
|-------------------|-----------------------|---------------|
| **Restart-required edit** | The selected key is marked *Restart required* and the draft differs from the saved value | The masked before → after diff plus a reminder that the value takes effect only after a CMS restart |
| **Secret rotation** | The key is a write-only secret and the draft carries a new value (typing a new secret to rotate it) | Masked values only: `********` → `******** (rotated)`. A blank draft (keep stored) or the `********` mask is not a rotation and does not prompt |
| **Paired-constraint change** | The draft would complete a rejected cross-key pair: `allowCredentials=true` with `allowedOrigins` containing the `*` wildcard (#9268), or `psxServerCacheSettings.maxMemory` and `psxServerCacheSettings.maxDiskSpace` both `0` | The masked diff plus the pair rule the server enforces, so a doomed write is caught before it is sent |

- **Conflict overwrites are gated the same way.** After an HTTP 409 conflict,
  choosing **Overwrite with my draft** for a high-impact value also opens the
  masked-diff confirmation before the fresh-token retry is sent, so a draft
  edited after the conflict cannot bypass the review.
- **Cancel or Escape aborts with zero writes and keeps the draft** exactly as
  typed in the editor, so you can adjust it and save again.
- **No raw secret ever appears in the confirmation dialog.** Secret entries
  render only the `********` mask and the rotated marker — never the typed
  value.
- **Low-impact edits stay one click.** A changed live-reload (non-restart,
  non-secret) key that does not touch a paired constraint still saves
  immediately from the detail panel with no confirmation step.
- **Revert draft.** While the draft differs from the currently saved value, the
  detail panel shows an inline **Revert draft** button. It restores the editor
  to the saved value — the masked/blank state for a secret, the current
  comma-separated list for a chip editor — and clears the dirty state in place,
  with no server round-trip and no request. It is hidden when the draft
  matches the saved value and for read-only entries.
