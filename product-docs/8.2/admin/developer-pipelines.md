---
id: admin-developer-pipelines
title: Developer Pipelines
description: Browse classic XML Applications, Admin start/stop, Admin enable/disable, Admin delete, pipe IR, OpenAPI from resources, application security (ACL, data encryptor, notifier) and runtime activation gating, HTTP datasource (QUERY and HTTP UPDATE mutations), JDBC datasource backend, nested filter groups, field mappings, lifecycle hooks / Java exits, webhook hooks, results paging, binary resource retrieve, HTML result pages or raw JSON/XML, request tracing, Test invoke, and Problems from Developer Pipelines chrome
version: "8.2"
order: 51
tags: [admin, developer, pipelines]
---

# Developer Pipelines

**Developer → Pipelines** lists classic **XML Applications** (data pipeline
packages) visible to the current security token. Open a row for application
metadata, the **data set** catalog (request pages / content editors), and a
**pipe IR** summary (resources, stage presence, backend tanks, mapper mappings,
imported **result pages**) so operators can inspect structure without the Swing
E2Designer.

The detail view uses a Workbench-style multi-tab editor with a sticky header,
sticky **Edit / Save / Cancel** toolbar with an interactive lock-status icon
(hover for lock user and time, click for a toast with lock user, lock time, and
last-save timestamp) alongside the Admin lifecycle toolbar (**Start**, **Stop**,
**Enable**, **Disable**, **Export**, **Delete**), and four tabs:

- **Overview** — Application metadata, **data set** catalog, **pipe IR**
  summary, **OpenAPI** viewer/exporter/publisher, and design gaps.
- **Endpoints & I/O** — **HTTP datasource**, **JDBC datasource backend**,
  **SQL backend tables & joins**, **HTTP webhook hooks**, **lifecycle hooks /
  Java exits**, **binary resource**, and **result page (HTML)**.
- **Processing & Data** — **Nested filter groups**, **field mappings**,
  **updater**, **transaction scope**, and **results paging**.
- **Runtime & Diagnostics** — **Request tracing** (and last trace),
  **Application security** (ACL, data encryptor, notifier), **Test invoke**, and
  **Problems** validation table.

**Admins** also author ordered **lifecycle hooks / Java exits** on the
selected resource (below), **Create** a blank pipeline application from scratch
(`POST /services/pipelines`) on the catalog page without importing XML, **Start**
or **Stop** a non-hidden application from the detail toolbar, **Enable** or
**Disable** it via the same toolbar, and **Delete** it (with confirm) from the
same toolbar. Those actions peer the server console `start application` /
`stop application` commands, the classic save-with-`setEnabled` behavior, and
the classic `delete application` behavior,
calling Admin REST `POST /services/pipelines`,
`POST /services/pipelines/{idOrName}/start`,
`POST /services/pipelines/{idOrName}/stop`,
`PUT /services/pipelines/{idOrName}/enabled`, and
`DELETE /services/pipelines/{idOrName}`. Disabling a running application
stops it on save; enabling starts it on save. Non-Admin sessions do not see the
lifecycle controls.

In the **Overview → Pipe IR** section, **Admins** can also **Add**, **Duplicate
selected resource**, **Update / rename**, and **Delete** native IR resources
(`QUERY`, `UPDATE`, `BINARY`) via
`POST /services/pipelines/{app}/resources`,
`POST /services/pipelines/{app}/resources/{resource}/copy`,
`PUT /services/pipelines/{app}/resources/{resource}`, and
`DELETE /services/pipelines/{app}/resources/{resource}` without rewriting classic
XML Applications. Add supports a **Bootstrap schema** mode: **Blank** keeps the
legacy empty resource, **From JSON Schema** validates the supplied inline
schema, and **From sample JSON** infers an inline schema from a sample JSON
document; both schema modes attach an enabled inline **Page Data Tank** JSON
Schema contract to the new resource. Duplicate deep-copies stages, mappings,
hooks, webhook hooks, binary bindings, and result pages under a new name.

The IR section calls `GET /services/pipelines/{idOrName}/ir`. When a native IR
file exists under `ObjectStore/pipeline-ir/`, that document is shown (`source`
`NATIVE`). Otherwise the server imports the classic application into IR **in
memory** (`source` `CLASSIC_IMPORT`) until an Admin saves a stage binding — an
HTTP backend tank, field mappings, or any sibling native PUT — which writes
native IR without rewriting classic XML Applications.
Classic **result pages** (`PSResultPage` / `PSResultPageSet`) import onto
`resources[].resultPages[]` (request extension, MIME type, stylesheet URI).
Relative application sheets such as `file:login.xsl` become `login.xsl`. Path
traversal (`..`), absolute customer paths, and cloud stylesheet URLs are
**skipped** (not imported). Developer chrome lists those imported pages as
read-only inspect; saving a native HTML result page is a separate Admin PUT
and still does not rewrite classic XML.

The **OpenAPI** section calls `GET /services/pipelines/{idOrName}/openapi`
(default YAML; JSON via `format=json`) and lets operators **view** or
**download** an OpenAPI 3 document generated from the application's IR
resources. It does not publish to an external registry. **Admins** can also
**Publish snapshot** (`POST /services/pipelines/{idOrName}/openapi/publish`,
`format=yaml` default or `json`), which writes the generated document to the
file-backed IR store as `openapi.yaml` (or `openapi.json`) under the
application directory; re-publish overwrites the snapshot. The live document
stays on `GET …/openapi`.

**Admins** also get **HTTP datasource**, **JDBC datasource backend**, **nested filter groups**, **field mappings**, **HTTP webhook hooks**,
**binary resource**, **result page (HTML)**, **request tracing**, **Test invoke**, and **Problems** on the same detail page:

- **HTTP datasource** sets `adapterType=HTTP`, a **loopback / local fixture
  URL** by default (`http://127.0.0.1/pipeline-http-fixture`), and a **method** on
  the selected resource via
  `PUT /services/pipelines/{app}/resources/{resource}/backendTank`. Non-loopback
  hosts return **400** unless the operator allow-lists them in
  `server.properties` (see **HTTP host allow-list** below); credentials in the URL
  and non-http(s) schemes always return **400**. **GET**
  (default) serves a `QUERY` resource. **POST**, **PUT**, **PATCH**, or
  **DELETE** declares update intent: a scaffolded `QUERY` resource is promoted
  to `UPDATE` and Test invoke sends the update-policy operation to that URL
  (see **HTTP UPDATE resources** below); saving GET on an `UPDATE` resource is
  **400**. The same PUT also persists optional operator-configured **request headers**
  (one `Name: value` line each; credential and hop-by-hop names such as
  `Authorization` or `Cookie` return **400**), **query parameters** (one
  `Name=value` line each, URL-encoded at execute time), and a **response path**
  (dotted JSON such as `$.data.items` selecting the records node; blank keeps
  the whole-document heuristic). Malformed entries fail closed (**400**, nothing
  saved).
- **JDBC datasource backend** binds a **named allow-listed datasource id**
  (for example `cms`; never a JDBC URL) on the selected resource via
  `PUT /services/pipelines/{app}/resources/{resource}/datasourceBackend`.
  The server connection-tests before persist: a failed test returns **502**
  and nothing is saved. `POST …/datasourceBackend/test` tests without
  persisting; `DELETE …/datasourceBackend` removes the binding (**404** when
  none). Resources with an HTTP tank return **409**.
- **HTTP webhook hooks** attach **pre-execute** and **post-execute** HTTP POST
  URLs on the same native resource via
  `PUT /services/pipelines/{app}/resources/{resource}/webhookHooks`. Loopback /
  local fixture URLs are accepted by default
  (`http://127.0.0.1/pipeline-webhook-fixture`); the same operator allow-list as
  HTTP datasources governs external hosts (see below). Credentials and
  non-http(s) schemes return **400**. A **blank URL skips** that hook (no
  invented delivery).
- **Lifecycle hooks / Java exits** attach ordered **pre-execute** and
  **post-execute** hook lists on the selected native resource via
  `GET/PUT /services/pipelines/{app}/resources/{resource}/hooks`. Each hook
  carries an `extensionRef` (the editor suggests `/services/extensions` catalog
  FQNs and also accepts built-in ids or Java exit class names), ordered
  **named parameters** (`name`, `value`, `source` = `LITERAL`,
  `REQUEST_PARAM`, `USER_CONTEXT`, `HEADER`, `COOKIE`, or `CMS_ITEM_STATUS`,
  `valueType` = `STRING` | `NUMBER` | `BOOLEAN` | `DATE`), an optional
  **condition** expression, and an `onError` policy of `FAIL` (default: stop
  the pipeline, HTTP 400 from Test invoke) or `CONTINUE` (record the failure in
  the hook trace and keep going). Condition subjects resolve request parameters
  (bare or `param.<key>`), post-hook result metadata (`meta.<key>`), or the
  server-trusted Value system maps: `user.<key>` (for example `user.roles
  contains Admin`), `header.<key>` (CGI `HTTP_*` names accepted),
  `cookie.<key>`, and `cms.TABLE.COLUMN` over `CONTENTSTATUS`, `WORKFLOWAPPS`,
  or `STATES`. Operators are `exists`, `notExists`, `==`, `!=`, `>`, `>=`,
  `<`, `<=`, and `contains` with quoted or bare operands; an absent subject
  never satisfies a comparison, and `contains` matches any element of a
  collection such as `user.roles`. `DATE` values accept ISO dates/date-times
  and coerce to a timestamp bind. Saving is a full replace (empty lists clear
  that phase) and validates fail-closed: blank or unsafe extension refs, unknown
  policies, malformed conditions, duplicate parameter names, blank Value-system
  source names, invalid CMS `TABLE.COLUMN` references, and uncoercible
  numeric/boolean/date literals return **400**.
  Built-in exits are `builtin/pipeline/sys_setRequestParam` (pre: writes named
  parameters into execute request params), `builtin/pipeline/sys_markResult`
  (post: writes named parameters to result meta as `hook.<name>`), and
  `builtin/pipeline/sys_fail` (throws with the `message` parameter, useful to
  exercise error policy). Java exits may also be referenced by class name
  implementing `IPSPipelineLifecycleExit`, or by a registered extension whose
  `className` init parameter implements it. Classic input/result data exits
  import from classic pipes into ordered pre/post hooks (`param0..n` names;
  HTML-parameter bindings become `REQUEST_PARAM` sources). Execute runs hooks in
  configured order, writes `pre:hook … ok|skipped (condition)|error continued`
  trace entries into the result `hookTrace`, and adds `preHook` / `postHook`
  stages to request tracing (when enabled). **Test invoke** requires the
  **Allow mutations (explicit confirm)** box for resources with lifecycle hooks
  (same fail-closed confirm rule as webhook hooks and update resources).
- **Binary resource** attaches a **portable-safe local fixture path** and
  **content type** via
  `PUT /services/pipelines/{app}/resources/{resource}/binaryResource`. The
  bundled token is `pipeline-binary-fixture` (classpath bytes, no internet).
  App-owned relative paths resolve under the pipeline IR store app directory
  (`<pipeline-store>/<appName>/…`) at runtime. Cloud URLs, credentials in the
  path, and path traversal return **400**. **Retrieve bytes** calls
  `GET …/binary` and shows the fixture bytes (`PIPE-BIN-FIXTURE`) with the IR
  content type. A missing or empty fixture is **404** — the server does **not**
  invent content. Retrieve is capped at 1 MB by default; operators may raise
  the cap with JVM system property `perc.pipeline.binary.maxBodyBytes`
  (positive integer, bytes). Optionally configure a **SQL BLOB binding**
  (**BIN-02**: table, BLOB column, key column, and key param together; the
  fixture path may then be blank — the key value is bound as a parameter and
  the column bytes stream back with the configured content type) and a
  **Content-Disposition** (**BIN-03**: `attachment` or `inline`, plus an
  optional download **filename**; no disposition configured means no header).
- **Result page (HTML)** attaches a **request extension** (`.html`) and a
  **local stylesheet URI** via
  `PUT /services/pipelines/{app}/resources/{resource}/resultPage`. The bundled
  token is `pipeline-xsl-result-fixture` (classpath XSL, no internet). Cloud
  URLs, credentials in the path, and path traversal return **400**. **Test HTML**
  posts `requestExtension=.html` to execute and shows the merged HTML marker
  `PIPE-XSL-HTML` (plus fixture row fields such as `SKU-1`) — not raw JSON.
  Missing stylesheets fail closed; HTML is never invented. **Use raw structured
  output** sends `presentation=none` so HTML Test invoke is untransformed.
  **Test JSON** (`.json` / `Accept: application/json`) **never** applies XSL
  even when a result page remains. **Test XML** returns untransformed row XML.
  **Legacy stylesheets:** classic definitions carry app-local sheets as
  `file:pages/result.xsl`. The save endpoint accepts that form and stores the
  portable relative URI (`pages/result.xsl`). Operators stage app-owned sheets
  as files under the pipeline IR store app directory
  (`<pipeline-store>/<appName>/pages/result.xsl`); at execute time the runtime
  resolves the bound URI under that directory and merges it the same way as
  the bundled fixture (byte-identical output for the same stylesheet and row
  document). Absolute paths, traversal, and cloud URLs still return **400**.
- **Nested filter groups** save an AND/OR tree of selector predicates on the
  selected native resource via
  `PUT /services/pipelines/{app}/resources/{resource}/filterGroup`. The default
  editor is `(sku = SKU-1) AND (qty = 3 OR qty = 99)` so Test invoke against the
  bundled HTTP fixture returns **SKU-1** only. Each predicate's right operand uses
  the **Value Selector**: `LITERAL` (with `STRING`/`NUMBER`/`BOOLEAN`/`DATE` typed
  coercion), `PARAM`, `COLUMN`, server-trusted `USER_CONTEXT` (for example `name`,
  `email`, `roles`), `HEADER`, `COOKIE`, `CMS_ITEM_STATUS` (`TABLE.COLUMN` over
  `CONTENTSTATUS`/`WORKFLOWAPPS`/`STATES`), or `COLLECTION` with `IN`/`NOT IN`.
  Request-context values are populated by the server from the authenticated
  session and the live request — client-supplied context in a request body is
  overwritten and cannot spoof a binding — and every value reaches SQL as a bound
  parameter. The operator picker offers the product SQL set — `=`, `<>`, `!=`,
  `<`, `<=`, `>`, `>=`, `LIKE`, `NOT LIKE`, `IN`, `NOT IN`, `IS NULL`, `IS NOT
  NULL` — and any other operator is rejected at save (**400**), not at execute.
  **Add predicate** / **Remove predicate** (and their nested counterparts) grow
  or shrink the clause lists beyond the default tree, and **Add group** /
  **Remove group** (likewise at every level) nest a further AND/OR group
  inside any group — depth-3 and deeper groups render as their own group
  header with an operator picker and their own predicate/group controls, not
  as predicate rows. **Omit when null** on
  a predicate elides that clause at execute when its bound value is missing or
  null. Empty columns and other malformed groups fail closed (**400**). If
  the resource already has a non-local HTTP backend or leftover credentials in
  the URL, save is **400**. Classic XML Applications are not rewritten.
- **Field mappings** save ordered **document field → backend field** rows on the
  selected native resource via
  `PUT /services/pipelines/{app}/resources/{resource}/mapper`. Each row needs a
  document field and a backend field; the kind is `COLUMN`, `EXTENSION`, or
  `OTHER` (blank normalizes to `OTHER`). An empty row list **clears** the stage.
  Saving rows rewrites the resource's mapper stage without touching classic XML
  Applications, and Test invoke projects HTTP fixture rows through the saved
  mappings (for example `itemSku` / `itemName` keys instead of the raw `sku` /
  `name` fixture keys).
- **Conditional mappings** attach an optional **condition** to a mapping row
  (for example `qty > 5`). The condition is one predicate over the source row —
  `exists`, `notExists`, `==`, `!=`, `>`, `>=`, `<`, `<=`, or `contains` — and a
  **false** condition omits that document field for the row at execute time
  (selectively for HTTP rows and SQL post-projection rows alike). On SQL
  **INSERT** and **UPDATE** writes the same condition is evaluated against the
  input row: a false condition omits the mapped column from the generated
  INSERT/SET, while a true condition writes the transformed value. Blank means
  the mapping always applies; malformed conditions are **400** at save and fail
  closed at execute.
- **Mapper transforms** apply a safe built-in function to the mapped value after
  it is read: `upper`, `lower`, `trim`, `title`, `slug`, `length`, `default`,
  `prefix`, `suffix`, or `replace`, with comma-separated literal arguments
  (`default`/`prefix`/`suffix` take one argument, `replace` takes a search and
  a replacement, the rest take none). Transforms run in both read (QUERY
  projection) and write (INSERT/UPDATE column values) directions. Unknown
  transforms and wrong argument counts are **400** at save and fail closed at
  execute.
- **Return empty document when no rows match** (`allowEmptyDocReturn`) is
  honored at runtime in both adapters. When the backend result is empty,
  **checked** returns the empty document (no rows); **unchecked** (the classic
  default) mimics one row of mapped `null` values for downstream processing —
  conditions and transforms still apply to that forced row, so a `default`
  transform substitutes its argument. The policy is echoed as
  `allowEmptyDocReturn` result metadata on query executes.
- **Update policy** saves insert/update/delete allow flags on the selected
  native **update** resource via
  `PUT /services/pipelines/{app}/resources/{resource}/updater`. Each flag is
  independent; all three off **locks** the resource. Saving never touches
  classic XML Applications, and Test invoke with a disallowed mutation
  operation fails closed (for example `{"operation":"delete"}` against an
  insert-only policy returns **400** naming the blocked operation) before any
  backend write. Saving an updater policy on a `QUERY` resource promotes it to
  `UPDATE` (the mapper editor scaffolds fresh resources as `QUERY`, so the
  documented mapper-before-keys order works on one resource); persisting policy
  on a binary or content-editor resource is **400** naming the expected `UPDATE`
  kind. HTTP-backed resources promote the same way: with a write method on the
  tank, the runtime serves them through the HTTP mutation path, so the policy
  takes effect on execute (see **HTTP UPDATE resources**). Typing a resource name with no matching native
  resource resets the editor to the locked default (all flags off, key columns
  cleared), so a new resource is never created with permissions inherited from
  the previously viewed resource.
- **Update policy key columns** persist ordered row-identity columns on the
  same updater endpoint (`keyColumns: ["TYPE", "NAME"]`). Each entry must be a
  non-blank backend column known to the resource — mapper `COLUMN` backends
  (or classic-imported synchronizer keys) — and entries must be unique;
  blank, duplicate, or unknown entries are **400**. Persist mapper field
  mappings before keys when the resource has no mapped backend columns. The
  editor rejects blank entries client-side (for example `sku,,name` shows an
  inline error and sends nothing); clear the field to persist no keys. Keys
  are echoed back on save and shown in the Pipe IR summary (`keys …`); classic
  synchronizer keys import automatically. At execute time the saved keys are
  the mutation identity when the request supplies no `keyColumns` (request
  keys win when present, otherwise mapped `params`); mutations without any
  resolvable keys still fail closed.
- **Key columns against live unique indexes (BDT-06 / UPD-03).** When the
  selected resource has a datasource-bound SQL backend tank (a table bound to
  an allow-listed datasource via **JDBC datasource backend** / **SQL backend
  tables & joins**), saving updater keys also validates each key against live
  JDBC metadata: every key must exist in the table's columns and the key set
  must cover a primary key or unique index on its table (a superset of a
  unique index is still unique; a non-key column fails closed with **400**
  naming the table and its unique keys). Switching the backend by saving a new
  SQL tank re-runs the same live unique-index validation against the persisted
  updater keys, so a tank switch that would leave missing, ambiguous, or
  non-unique keys fails closed (**400**) and stores nothing. Multi-table tanks require
  `alias.column` keys; single-table tanks accept bare names or the table
  alias (three-part `db.alias.column` keys resolve by their alias segment).
  Unreadable metadata fails closed with **400** rather than a silent
  pass. Resources without a datasource-bound SQL tank keep the mapped-column
  validation only.
- **Multi-table SQL mutations (TXN-02).** Native update-kind resources backed
  by a multi-table SQL tank (tables + connected join graph) fan out mapped
  `alias.column` writes across every table in deterministic join order.
  INSERT and UPDATE plans run parent/root first; DELETE plans run in reverse
  join order so child tables delete before parents. UPDATE resolves keys per
  table from table-qualified key entries (`alias.column`, or physical
  `table.column`) and fails closed when a table with SET values has no key for
  its WHERE; bare or ambiguous multi-table updater keys are **400** on save
  (the editor shows a multi-table hint and limits the catalog key picker to
  qualified columns). The ordered per-table plan batch is passed to `updateAll`
  with the resource's transaction scope, so **Transaction scope** `all` makes
  the whole multi-table fan-out atomic — a failure in a later table write rolls
  back earlier table writes (H2 proof: multi-table UPDATE with a failing second
  table leaves the first table unchanged). `row` keeps TXN-01 per-plan commit
  semantics: successful earlier table plans remain committed before a later
  failure; `none` auto-commits each plan independently. Saving a multi-table
  tank also revalidates existing updater keys so a switch from single to
  multiple tables cannot leave stale bare keys behind.
- **Guess auto-mapping (MAP-06).** In **Field mappings**, enter candidate
  document field names (comma-separated, for example `id, orderId`) in
  **Document fields for Guess** and choose **Guess mappings** to call
  `POST /services/pipelines/{app}/resources/{resource}/mapper/guess`. The
  server matches backend columns to document fields by name similarity
  (case- and separator-insensitive, comparing both the full path and the last
  path segment, so `ORDER_ID` maps to `orderId` and `/root/customerName` maps
  to `CUSTOMER_NAME`), assigning each document field once. Backend columns
  default to live JDBC metadata for a datasource-bound SQL backend tank
  (qualified `alias.COLUMN`) or the resource's existing `COLUMN` mappings.
  The guess is a **preview**: it fills the editor rows without persisting;
  choose **Save field mappings** to persist them.
- **Transaction scope** saves the atomicity mode for multi-plan update
  mutations on the selected native **update** resource via
  `PUT /services/pipelines/{app}/resources/{resource}/transactionMode`
  (`{mode: "none" | "row" | "all"}`). `none` auto-commits each plan, `row`
  commits each plan in its own transaction, and `all` shares one
  transaction so any failure rolls back every plan — including multi-table
  fan-out writes (TXN-02; DELETE runs in reverse join order). Blank or unknown modes
  are **400**; binary, content-editor, and HTTP-backed resources are **400**
  (scope on such a resource would be dead data — an HTTP mutation is a single
  outbound call with no SQL transaction),
  while a `QUERY` resource is promoted to `UPDATE` on save like the update
  policy above. The saved mode shows in the Pipe IR summary and drives execute-time batching. Saving never touches
  classic XML Applications.
- **Results paging** configures `maxRowsPerPage`, `maxPages`, `maxPageLinks`
  (`-1` = all), and ordered sort columns (`column:asc|desc`) on the selected
  native resource via `PUT /services/pipelines/{app}/resources/{resource}/pager`
  (read via `GET …/pager`). Binary and content-editor resources are **400**.
- **Resource cache** enables or disables query result caching, additional cache
  keys, and cache dependencies (`appName/resourceName`) on the selected native
  `QUERY` resource via `GET/PUT /services/pipelines/{app}/resources/{resource}/cache`.
  Non-`QUERY` resources and path traversal in dependencies return **400**.
- **Request tracing** turns last-trace capture on or off for the application
  via `PUT /services/pipelines/{idOrName}/tracing`. After **Test invoke**,
  **Last trace** loads `GET …/lastTrace` and shows stages with timings.
  Passwords, tokens, and `Authorization` values are **redacted** (`[REDACTED]`);
  result rows are never shown on the trace. Disabling tracing clears last-trace.
- **Test invoke** posts sample JSON (`params` / `rows`) to
  `POST /services/pipelines/{app}/resources/{resource}/execute` and shows the
  structured execute result (or a clear error). HTTP `QUERY` tanks return
  mapped JSON `rows` (for example `sku` / `name` from the bundled fixture) — not
  empty invented data. HTTP `UPDATE` tanks return the mutation outcome
  (`"operation": "http-insert"` / `http-update` / `http-delete`, `affectedRows`,
  and `httpMethod` / `httpStatus` metadata). **Test HTML** asks for `.html` so a bound result page merges
  those rows through XSL unless presentation is `none`. **Test JSON** / **Test
  XML** skip XSL. When webhook hooks are saved, the result includes real
  `preWebhookStatus` / `postWebhookStatus` and body snippets (for example
  `hook-ok`) from the fixture — not a fake success. **Test invoke
  (read-only)** posts the same sample payload to
  `POST …/resources/{resource}/testInvoke` instead: update-kind resources,
  resources with webhook hooks, resources with lifecycle hooks, and applications
  with a configured notifier need
  the **Allow mutations (explicit confirm)** box checked, otherwise the server
  answers **400** and nothing executes (no mutations, no webhook deliveries, no
  hooks, no notification mail). The response viewer shows the execute
  result (including ordered `hookTrace` entries and `hook.<name>` post-hook meta)
  plus a **Trace** link to `GET …/lastTrace` (populated when request tracing is
  enabled).
- **Problems** loads Admin `GET /services/pipelines/{idOrName}/validation`
  whenever a pipeline detail opens. Select **Re-validate** to re-run validation
  on demand after edits (the button disables and reads **Re-validating…**
  while the request runs, then refreshes the diagnostics). A **404** renders a
  clean "validation is not available for this pipeline" message (application
  not found or not visible) instead of failing the page; **403** renders the
  Admin-role notice; an empty list means the application validated with no
  errors or warnings. The response merges classic object-store problems with
  **native IR structural diagnostics** (codes prefixed `NATIVE_IR_`): mapper
  rows referencing unknown backend tank table aliases, duplicate document
  fields, invalid conditions/transforms, stale updater key columns, broken
  join graphs, and unsafe native selector statements.

Graph editing remains a later slice (see detail **design gaps** when present).
Auxiliary-file transfer ships as bundle export/import (below).

## Product path — browse and lifecycle

1. Sign in (Admin required for Start / Stop, Enable / Disable, Test invoke,
   and Problems).
2. Open **Developer → Pipelines**, or deep-link
   `spa.jsp?entry=developer&section=pipelines`.
3. Open a listed application. Detail shows type, **Enabled**, **Running**,
   hidden, version, app root, and data sets.
4. As **Admin**, use **Start** when the application is enabled, not hidden, and
   not already running. Use **Stop** when it is running. Both actions are
   idempotent on the server (already running / already stopped returns success
   with refreshed **Running** state).
5. Use **Disable** when the application is enabled and not hidden; use
   **Enable** when it is disabled and not hidden. The flag persists through the
   classic object store, so the server stops a running application on disable
   and starts it on enable. A no-change save is a no-op that still returns the
   refreshed detail.
6. Start stays disabled while the application is **disabled**, **hidden**, or
   already **running**. Stop stays disabled while hidden or not running.
   Enable stays disabled while **hidden** or already **enabled**; Disable stays
   disabled while **hidden** or already **disabled**.
7. Non-Admin callers that hit the REST start/stop/enabled paths receive **403**.
   Hidden lifecycle attempts are **400**. Unknown applications are **404**.

## Product path — inspect pipe IR

1. On the same application detail, scroll to **Pipe IR**. Confirm **IR source**
   (`NATIVE` or `CLASSIC_IMPORT`) and **IR version**. Expand each IR resource for:
   - Stages present (page tank, backend tank, mapper, selector, pager, updater)
   - Backend tank tables (alias / table / datasource) and join count when present
   - Mapper mappings (document field ↔ backend column/extension)
   - Selector method / where-clause count and updater allow flags (plus key columns when present) when present
2. Use **Back to list** to return to the catalog.

If IR cannot be loaded (for example **404** for an unknown app or missing IR),
the catalog detail still renders and the Pipe IR section shows an error — the
chrome does not echo the raw path name in that message.

## Product path — view and download OpenAPI

1. On the same application detail, scroll to **OpenAPI**. The section is always
   on the detail page (it is not limited to the first catalog row). Apps such as
   `sys_ActionPage` may have data sets but **no IR resources**, so the document
   can omit execute paths — pick a content-editor app (`sys_cmp…`) or another
   application that lists IR resources when you need a documented
   `POST …/execute` path.
2. Confirm the document starts with OpenAPI 3 and includes at least one
   `POST /pipelines/{app}/resources/{resource}/execute` path when the
   application has IR resources.
3. Optionally switch **YAML** / **JSON**, choose **View OpenAPI** to refresh, or
   **Download** to save `{app}.openapi.yaml` (or `.json`).
4. As **Admin**, choose **Publish snapshot** to write the current document to
   the file-backed IR store (`openapi.yaml` or `openapi.json` for the selected
   format). Success names the published file; re-publish overwrites it.
5. Hidden applications cannot be documented via this API (**400**). Unknown
   applications are **404**. Error chrome does not echo the raw path name.

Integrator notes: [REST API — Pipelines](id:developer-rest).

## Product path — HTTP datasource and Test invoke

1. As **Admin**, open an application detail page.
2. In **HTTP datasource**, keep **Adapter** = **HTTP** and set **URL** to a
   loopback address or the bundled fixture
   `http://127.0.0.1/pipeline-http-fixture`. Enter a **resource** name in
   **Test invoke** (data-set names are offered when present).
3. Choose **Save HTTP tank**. Success shows a saved notice. Cloud URLs such as
   `https://erp.example/api/items` or URLs with userinfo fail closed with a
   clear **400** error.
4. In **Test invoke**, edit the **Request JSON** body (default
   `{ "params": {} }`) and choose **Invoke**. On success, the structured execute
   result JSON appears under **Execute result** with non-empty `rows` (or
   document fields). Invalid JSON, a blank resource, or server
   **400**/**404**/**500** responses show a clear error under the form.
5. Execute uses the native pipeline IR runtime — it does **not** call classic
   `PSQueryHandler` / `PSUpdateHandler`. HTTP execute never leaves loopback /
   the bundled local fixture.

## Product path — HTTP UPDATE resources

1. As **Admin**, open an application detail page and enter a **resource** name
   in **Test invoke** (data-set names are offered when present).
2. In **HTTP datasource**, keep **Adapter** = **HTTP**, set **URL** to a
   loopback address or the bundled fixture
   `http://127.0.0.1/pipeline-http-fixture`, and choose a **Method**:
   **POST**, **PUT**, **PATCH**, or **DELETE**. The method is the caller's
   declaration of update intent, so a scaffolded `QUERY` resource becomes an
   `UPDATE` resource (the saved method and kind show in the Pipe IR summary).
   Cloud URLs, credentials, and a GET method on an existing `UPDATE` resource
   fail closed with **400**.
3. In **Update policy** (Processing & Data tab), allow the operations the
   endpoint supports — for example **Allow inserts** — and save. The runtime
   validates every execute request against this policy exactly like the SQL
   mutation path.
4. In **Test invoke**, post the mutation body, for example
   `{"operation": "insert", "rows": [{"sku": "SKU-9", "name": "New row"}]}`
   (`keyColumns` may be supplied; saved policy keys apply when omitted), and
   choose **Invoke**. The execute result reports `"operation": "http-insert"`
   and `affectedRows`; the configured method is sent to the URL with that JSON
   body. The bundled local fixture answers writes synthetically (one affected
   row per submitted row, no network), so the documented local path round-trips
   without an external service. A disallowed operation is **400** naming the
   blocked operation; a non-2xx endpoint response, a redirect, or an unsafe URL
   fails closed with a clear error and no partial success is reported.
5. An endpoint that answers `{"affectedRows": N}` supplies the count; otherwise
   the submitted row count is reported. The URL allow-list, redirect refusal,
   body cap, and header/parameter rules are the same as the HTTP `QUERY` path.

## Product path — design-time catalog pickers & create from DB table

The pipeline editors are catalog-driven (#8352, CAT-01..CAT-03): every
datasource, table, column, join, filter column, sort column, mapper backend,
updater key, and schema input stays a free-text field **and** has a companion
catalog picker populated from the connected server, so manual entry always
remains available when a catalog is empty or unavailable.

1. **Datasource** pickers list live allow-listed Database Explorer catalog ids
   (`GET /services/databaseexplorer`). Selecting one writes the same value the
   manual input uses. **Refresh catalog** reloads datasources, tables,
   columns, and the application-files schema list after a schema or datasource
   change.
2. **Table / view** pickers list live tables for the selected datasource
   (`GET /services/databaseexplorer/{id}/tables`). Choosing a table fills the
   SQL tank table row (alias defaults to the table name when blank).
3. **Column** pickers (join left/right, nested filter predicates, pager sort
   lines, mapper backend fields, updater key columns) list live columns for the
   referenced tables (`GET /services/databaseexplorer/{id}/tables/{table}/columns`)
   as `alias.COLUMN` plus bare column options; primary-key columns are marked
   `(PK)` and the updater section shows the catalog primary-key hint.
4. **Schema source** in **Page Data Tank** offers the server schema catalog
   (`GET /services/pipelines/{app}/schemas`, **Admin**): DTD/XSD/JSON/XML schema
   files from the application's file tree and server-wide definitions from the
   server `DTD` directory, each as a ready-to-save local `file:///` URL, while
   keeping manual URL entry. When the catalog endpoint is unavailable the
   picker falls back to schema files from the application-files catalog
   (`GET /services/applicationfiles/{app}`).
5. **Create from DB table** in **Overview → resource CRUD** lets **Admins**
   choose a datasource and table, name the resource, and create it via
   `POST /services/pipelines/{app}/resources/fromTable`. The server
   introspects the table's live JDBC columns and persists a native query
   resource with a SQL backend tank referencing that table (allow-listed
   `datasourceId` bound) plus starter `COLUMN` mappings (each column mapped to
   a camelCase document field, for example `ORDER_ID` → `orderId`). Unknown
   datasource/table names are **400** (never echoing JDBC URLs or
   credentials); duplicate resource names are **409**.
6. If the Database Explorer catalog is unavailable, the section shows a muted
   note and the manual inputs keep working. Surface-filtered Playwright lives
   under
   `modules/perc-qa-automation/frontend/tests/developer-pipelines-catalog-pickers.spec.js`.

## Product path — resource duplicate & JSON Schema / sample JSON bootstrap

1. As **Admin**, open an application detail page and choose **Edit** so the
   resource controls unlock.
2. To **duplicate** a resource, select the source resource name (for example in
   **Test invoke**), enter the new name and optional description in
   **Manage resources**, and choose **Duplicate selected resource**. The server
   deep-copies the source resource's stages, mappings, updater policy, hooks,
   webhook hooks, binary bindings, and result pages under the new name via
   `POST /services/pipelines/{app}/resources/{resource}/copy`. A missing source
   resource is **404**; an existing target name is **409**; a blank or unsafe
   target name is **400**.
3. To **bootstrap** a new resource from a schema, enter the resource name, choose
   **Bootstrap schema** = **From JSON Schema** or **From sample JSON**, paste the
   schema or sample document, and choose **Add resource**
   (`POST /services/pipelines/{app}/resources` with `bootstrapMode` and
   `bootstrapDocument`). **From JSON Schema** validates the inline schema;
   **From sample JSON** infers an object/array schema (primitive property types,
   nested objects, and array item types; no required keys are guessed). Both
   attach an enabled inline **Page Data Tank** JSON Schema contract. Blank or
   malformed documents, unknown modes, and schema bootstrap on `BINARY`
   resources fail closed with **400** before anything is persisted.

## Product path — JDBC datasource backend

1. As **Admin**, open an application detail page.
2. In **JDBC datasource backend**, pick an allow-listed catalog id in the
   **Pick datasource** picker or enter a **Datasource id** — a named
   allow-listed catalog token such as `cms` (configured in
   `server.properties` as `databaseExplorer.allowListedDatasources`). This is
   never a JDBC URL: raw URLs, credentials, and non-allow-listed ids fail
   closed with a clear **400** error.
3. Choose **Test connection** to open a JDBC connection without persisting
   anything. Success shows the named test notice; a failed test names the
   datasource and persists **nothing** (never recorded as a success).
4. Choose **Save datasource backend** to create or update the binding. The
   server connection-tests before persist and fails closed — a failed test
   returns **502** and nothing is saved. A resource already backed by an HTTP
   tank returns **409** (the HTTP tank is never clobbered).
5. Choose **Remove datasource backend** to clear the binding. Removing a
   resource with no datasource backend is **404**.

## Product path — SQL backend tables & joins

1. As **Admin**, open an application detail page and enter a **resource** name
   in **Test invoke**.
2. In **SQL backend tables & joins**, set each table row's **Alias**
   (the qualifier used by join edges and mapper backends) and **Table**
   (the physical table or view name). Both must be safe SQL names; the alias
   defaults to the table name when blank. Use **Add table** for more tables.
3. For multi-table tanks, use **Add join** and set each edge's **Type**
   (`INNER`, `LEFT`, `RIGHT`, or `FULL`) plus qualified **Left** and **Right**
   columns (`alias.column`) whose qualifiers match a saved table alias (the alias
   defaults to the table name when left blank).
4. Choose **Save SQL backend tank**. Single-table tanks reject joins and
   multi-table tanks require at least one join — violations fail closed with
   a clear **400** error, as do bad identifiers, unknown aliases, and
   non-allow-listed datasource ids. Success shows a saved notice and the
   stored tank (tables, joins, `joinCount`) reloads into the editor.
   A resource already backed by an HTTP tank returns **409** (the HTTP tank
   is never clobbered). The optional datasource binding stays owned by
   **JDBC datasource backend** — saving tables never clears it.
5. At execution time the Pipelines runtime routes SQL for a resource whose
   tank carries an allow-listed **Datasource id** to that JDBC datasource;
   unknown or disallowed ids fail closed and execute nothing. A resource
   without a datasource binding keeps the unconfigured default adapter and
   fails closed until a **JDBC datasource backend** is bound. Classic XML
   Applications are not rewritten.

## Product path — selector & Page Data Tank

1. As **Admin**, open an application detail page and enter a **resource** name
   in **Test invoke**.
2. In **Selector**, enter a **Native statement** with `:param` bindings (for
   example `SELECT contentid FROM CONTENTSTATUS WHERE contentid = :id`) and/or
   check **DISTINCT**. The statement must be a single `SELECT`/`WITH` query;
   DML/DDL keywords (including `SELECT ... INTO`, which creates a table or
   writes a server file on some databases), multi-statement (semicolon) SQL, and
   non-query statements
   fail closed with a clear **400** error before anything is stored. Values
   enter only as named `:param` tokens (bound as JDBC parameters at execute);
   classic `PSXPARAM` tokens, `${...}` interpolation, and positional `?`
   placeholders are rejected the same way, while a `:name` inside a quoted
   literal is ordinary text and binds nothing. A blank
   statement clears native execution and falls back to the WHERE-based
   selector; leaving a field unchanged preserves the stored value.
3. Choose **Save selector**. Success shows a saved notice and the stored
   native statement and DISTINCT flag reload into the editor. Executing the
   resource binds `:param` placeholders from request parameters and applies
   `DISTINCT` to generated selects.
4. In **Page Data Tank**, pick a schema from the server schema catalog next to
   **Schema source URL**, or enter the URL yourself (absolute `http(s)` or
   `file` URL to the DTD/XML schema describing the page document), and enter
   the **Action type XML field** (the document field carrying the
   per-object action type, at most 255 characters). An `http(s)` URL needs a
   host; a `file` URL must be local (`file:///path` or `file://localhost/path`)
   — a remote/UNC authority such as `file://server/share/x.dtd` is **400** —
   and must name a schema in the server schema catalog (**400** otherwise).
   A relative URL or an over-long field is **400**; blank values clear the
   binding. Saving again with a different catalog schema **replaces** the
   association.
5. Choose **Save Page Data Tank**. Success shows a saved notice and both
   values reload into the editor. Classic XML Applications are not rewritten.

## Product path — nested filter groups

1. As **Admin**, open an application detail page and enter a **resource** name
   in **Test invoke**.
2. In **Nested filter groups**, set the **root** AND/OR operator, author leaf
   predicates (column / operator / value), and set the nested group operator
   with its own predicates. Use **Add predicate** / **Remove predicate** (and
   **Add nested predicate** / **Remove nested predicate**) to build as many
   clauses as the filter needs; use **Add group** on any group (root, nested,
   or deeper) to nest another AND/OR group inside it — depth-3+ groups get
   their own group header, operator picker, and add/remove controls at that
   level, and **Remove group** deletes a group you added beyond the root's
   nested group. The operator picker covers the full product
   set (`=`, `<>`, `!=`, `<`, `<=`, `>`, `>=`, `LIKE`, `NOT LIKE`, `IN`,
   `NOT IN`, `IS NULL`, `IS NOT NULL`), and **Omit when null** skips a clause
   whose bound value is missing at execute. The default tree is
   `(sku = SKU-1) AND (qty = 3 OR qty = 99)`.
3. Choose **Save filter groups**. Success shows a saved notice. A blank column
   or other malformed group fails closed in the chrome (or **400** from REST).
   A leftover credentialed URL or cloud HTTP backend on the same resource is
   **400**.
4. Save an **HTTP datasource** tank (bundled fixture) if needed, then
   **Invoke**. The execute result includes mapped fixture rows that match the
   nested predicate (`SKU-1`) and does **not** invent empty rows.

### Expanded value bindings (Value Selector)

Each predicate row also carries a **Value type** picker for the right operand
(`#8351`):

| Value type | Right operand | Runtime source |
| --- | --- | --- |
| `LITERAL` | Constant text, coerced by **Literal type** (`STRING`, `NUMBER`, `BOOLEAN`, `DATE`) | Authored value, always bound as a parameter |
| `PARAM` | Request parameter name | Execute body `params` |
| `COLUMN` | Another backend column | Same row (relational operators only) |
| `USER_CONTEXT` | Picker: `name`, `user/name`, `email`, `roles`, `roles/rolename`, `admin`, `designer`, `currentCommunity`, `providerType` | Authenticated session (server-trusted) |
| `HEADER` | HTTP header name (case-insensitive) | Live request headers (credential headers excluded) |
| `COOKIE` | Cookie name | Live request cookies |
| `CMS_ITEM_STATUS` | Picker: `CONTENTSTATUS.*`, `WORKFLOWAPPS.WORKFLOWAPPNAME`, `STATES.STATE_NAME` | Status document for the `sys_contentid` in scope (server-trusted) |
| `COLLECTION` | Comma-separated values (`rightValues`) with operator `IN` or `NOT IN` | One bound parameter per element |

Notes for operators and integrators:

- **Trusted context cannot be spoofed.** The REST adaptor overwrites
  `userContext`/`headers`/`cookies`/`cmsItemStatus` on every execute and Test
  invoke from the session and servlet request. Values sent in a request body
  under those names are discarded.
- **Typed literals fail closed.** A `NUMBER` literal that does not parse, or a
  `BOOLEAN` other than `true`/`false`, is rejected instead of being bound as
  text. `DATE` literals accept ISO-8601 dates/date-times.
- **`IN`/`NOT IN` need a collection.** `COLLECTION` with any other operator,
  `IN` against a `COLUMN`, an empty collection, and an unsupported CMS status
  table are all **400**. A multi-valued request parameter may also feed `IN`
  (collection/array/comma-separated param value).
- Classic XML Applications with cookie, CGI-variable, user-context, or
  content-item-status where-clause values import to the matching executable
  kinds instead of inventory-only placeholders.

### SQL function predicates (SEL-07, FN-01)

Each predicate row also carries a **Left operand kind** picker (`#8551`):

- **COLUMN** — the classic backend column left operand.
- **FUNCTION** — an allow-listed SQL function applied to a column. Pick the
  function from the **SQL function catalog** picker, then edit the expression
  in the row's left input. Only allow-listed functions are accepted:

  | Function | Literal arguments after the column | Notes |
  | --- | --- | --- |
  | `LOWER`, `UPPER`, `TRIM` | 0 | String transforms |
  | `ABS` | 0 | Absolute numeric value |
  | `ROUND` | 1 | Explicit decimal count: `ROUND(column, digits)` |
  | `COALESCE` | 1–8 | First non-null value: the column, then literals |

  The catalog is restricted to calls that plan unchanged across H2, MySQL,
  SQL Server, and Oracle (`LENGTH`/`CEIL`/variadic `CONCAT`/`SUBSTRING`/date
  part functions are intentionally excluded until dialect-aware rendering
  exists).

  Examples: `LOWER(sku) = 'sku-1'`, `COALESCE(nickname, 'unknown') = ?`,
  `ROUND(amount, 2) > 10`.
  The expression grammar is a single `NAME(column[, literal…])` call with
  signed decimal numbers, single-quoted strings (`''` escapes a quote), or
  `NULL`; nested calls, arithmetic, operators, comments, semicolons, and
  unknown functions are rejected fail-closed at save time (**400**) and at
  execute. The SQL planner renders only the allow-listed function name, a
  validated quoted column, and canonical literals; right operands stay JDBC
  parameters. HTTP resources evaluate the same catalog in memory so SQL and
  HTTP filtering agree.

## Product path — field mappings

1. As **Admin**, open an application detail page and enter a **resource** name
   in **Test invoke** (data-set names are offered when present).
2. In **Field mappings**, set each row's **Document field** (the projected
   response property) and **Backend field** (the source column), with **Kind**
   `COLUMN`, `EXTENSION`, or `OTHER`. Use **Add mapping row** for more rows;
   the arrow buttons reorder rows, ✕ removes one row, and **Clear all
   mappings** removes every row. Removing every row and saving **clears** the
   stage.
3. Choose **Save field mappings**. Success shows a saved notice and the Pipe IR
   inspect table lists the saved rows. A row with a blank document or backend
   field fails closed in the chrome (or **400** from REST); an unknown kind is
   **400**. Saving also validates rows against the resource's current backend
   tank and enabled JSON Schema contract (**400** naming the offending row) — the inline
   schema, or the `jsonSchemaRef`-referenced schema file loaded from the pipeline store when
   only a reference is configured (a missing, escaping, or oversized reference file is also
   **400** at save, never a silent skip):
   duplicate document fields, document fields absent from the schema, tank
   qualifiers that do not resolve, and — for datasource-bound SQL tanks —
   columns missing from the live table are rejected before anything is
   stored. Classic XML Applications are not rewritten.
4. Save an **HTTP datasource** tank (bundled fixture) if needed, then
   **Invoke**. The execute result JSON shows rows projected through the saved
   mappings (for example `itemSku` / `itemName` keys) instead of the raw
   fixture keys.

### Mapper transforms, custom UDFs, and Value-system arguments (FN-01..03, VAL-07)

Each mapping row may carry a **Transform** with **Transform arguments**:

- Built-in transforms: `identity`, `upper`, `lower`, `trim`, `title`, `slug`,
  `length`, `default` (1 arg), `prefix` (1), `suffix` (1), `replace` (2), and
  the argument-driven transforms `coalesce` (1–8), `concat` (1–8),
  `multiply` (2–8), `add` (2–8), `subtract` (2), and `divide` (2).
  Argument-driven transforms ignore the backend value and operate on their
  resolved arguments, so multi-field computed expressions (for example a
  `total` field computed with `multiply` over `field:qty` and `field:price`)
  are authored directly on a mapping row.
- Custom UDFs: deployed `IPSUdfProcessor` extensions appear in the transform
  picker under **UDFs** as `udf:<extensionName>` (for example the packaged
  `udf:add` UDF; the prefix keeps names like `add`, `concat`, and `multiply`
  distinct from built-in transforms). The backend value is passed as the first
  UDF parameter and the transform arguments follow; omitted optional
  parameters are passed as `null` slots. Unknown names and wrong arity fail closed with
  **400** at save and fail at execute on direct IR edits. In-code
  integrations may register custom UDFs through the pipeline UDF registry.
- **Value-system operands** in transform arguments: use the search **Add
  operand** picker (or type the token) to append:

  | Prefix | Value source |
  | --- | --- |
  | `field:NAME` | Source-row field (backend/document aliases) |
  | `param:NAME` | Request parameter from the execute body `params` |
  | `user:NAME` | Server-trusted user context |
  | `header:NAME` | Request header (CGI `HTTP_X_Y` names accepted) |
  | `cookie:NAME` | Request cookie |
  | `cms:TABLE.COLUMN` | CMS item status over `CONTENTSTATUS`, `WORKFLOWAPPS`, or `STATES` |
  | `literal:TEXT` | Literal text even when it begins with a reserved prefix |

  Without a prefix an argument is literal text, so existing mappings keep
  working. Example: mapping `total` from backend `qty` with transform `add`
  and argument `param:rate` computes `qty + rate` at execute; mapping
  `skuLabel` from backend `sku` with transform `concat` over `field:sku`,
  `literal:-`, `param:code` produces `SKU-1-X`.

## Product path — nested JSON documents & JSON Schema contracts

A **Document field** may address a nested location instead of a flat key, in
any of these spellings: `address/city`, `$.address.city`, or `address.city`.
Query results then project a nested object — `{"address":{"city":"…"}}` —
instead of one flat property per segment, for both SQL and HTTP resources.
Classic XML attribute fields such as `Properties/@Type` keep their legacy
flat leaf key, and flat keys are unchanged, so existing documents do not
change shape. The Pipe IR inspect card gains a **Document field tree** that
renders the saved fields with their nesting.

On **UPDATE** resources the same paths read nested request bodies: a row
such as `{"sku":"BK-1","address":{"city":"Austin"}}` binds `address/city`
to the `CITY` column, while the legacy flat leaf key (`"city"`) still works.

In **Page Data Tank** you can also attach an optional JSON Schema contract:

1. Paste inline JSON under **JSON Schema contract (inline)** — or reference a
   file under the pipeline store in **JSON Schema file reference** (relative
   paths only; inline JSON wins when both are set).
2. Check **Validate payloads against the JSON Schema contract** and choose
   **Save Page Data Tank**. Malformed schemas, external `$ref` targets, and
   traversal paths are **400** at save time; a null field preserves the
   stored value and a blank field clears it.
3. With the contract enabled, submitted request rows and projected result
   rows are validated before the backend runs / before rows are returned. A
   mismatch fails the execute closed with a `JSON Schema … validation failed
   at $.path` error.
4. Generated OpenAPI documents gain a per-resource `<app>_<resource>_Row`
   component whose nested `properties` mirror the document fields, plus the
   contract under `x-percussion-json-schema(-enabled|-ref)`.

Supported schema keywords are the common core: `type`, `enum`, `const`,
`required`, `properties` / `patternProperties` / `additionalProperties`,
`items`, length/item/property bounds, `minimum`/`maximum` (and exclusive
forms), `multipleOf`, `pattern`, `allOf` / `anyOf` / `oneOf` / `not`, and
local `$ref` pointers (`#/$defs/…`). `format` is annotation-only. As in JSON
Schema proper, a `type` array must be non-empty and contain only type-name
strings; `"type": []` is malformed and is rejected at save time instead of
matching every payload.

## Product path — results paging (read)

1. As **Admin**, open an application detail page and enter a **resource** name
   in **Test invoke** (data-set names are offered when present).
2. In **Results paging**, read the configured **Max rows per page**, **Max
   pages**, and **Max page links** for the selected resource (`-1` renders as
   **all**). The ordered **Sort columns** table lists each backend
   `ALIAS.COLUMN` with its direction (**ascending** / **descending**).
3. The section calls
   `GET /services/pipelines/{app}/resources/{resource}/pager`. Native IR
   pager values win; classic result-pager settings and query-pipe sort columns
   fill the gap for resources without a native stage. A resource without
   paging shows the named empty state; an unknown application or resource is
   **404**. The read never mutates classic XML Applications.

## Product path — paging metadata on execute results

1. As **Admin**, open an application detail page and enter a **resource** name
   in **Test invoke** (data-set names are offered when present).
2. In **Request JSON**, add `"page"` (1-based) and `"pageSize"`, for example
   `{ "params": {}, "page": 1, "pageSize": 1 }`. A request without both
   stays unpaged: every row returns and no paging block is attached.
3. Choose **Invoke**. The execute result JSON carries a `paging` block with
   the served `page` / `pageSize`, `totalCount` / `totalPages` counts, and
   page-number links (`first` / `prev` / `next` / `last` plus the `pages`
   link window). The response viewer renders a **Page X of Y · N total rows**
   summary above the JSON. The served page size never exceeds the resource
   pager **Max rows per page**, and the page count never exceeds **Max
   pages**, when the resource carries pager settings.
4. A `page` or `pageSize` below 1 fails closed with **400** and nothing
   executes. A page past the last page serves the last page with its totals.

## Product path — HTTP webhook hooks

1. As **Admin**, open an application detail page.
2. Enter a **resource** name in **Test invoke** (data-set names are offered when
   present).
3. In **HTTP webhook hooks**, set **Pre-execute URL** and/or **Post-execute URL**
   to a loopback address or the bundled fixture
   `http://127.0.0.1/pipeline-webhook-fixture`.
4. Choose **Save webhook hooks**. Success shows a saved notice. Cloud URLs such
   as `https://hooks.example/catch` or URLs with userinfo fail closed with a
   clear **400** error. If both URLs are blank, the chrome asks for at least
   one URL. On the server, a blank URL **skips** that hook (no delivery is
   invented).
5. Save an **HTTP datasource** tank (bundled HTTP fixture) so Test invoke can
   execute the native resource, then choose **Invoke**. The execute result JSON
   includes webhook `status` / body evidence (`hook-ok`, `pipeline-webhook`)
   from the local fixture.

## Product path — lifecycle hooks / Java exits

1. As **Admin**, open an application detail page and enter a resource name in
   **Test invoke** (data-set names are offered when present). Choose **Edit**
   so the hooks editor is unlocked.
2. In **Lifecycle hooks / Java exits**, add pre/post hooks in execution order.
   Each hook takes an **Extension reference** (catalog FQNs are suggested;
   built-ins such as `builtin/pipeline/sys_setRequestParam` and
   `builtin/pipeline/sys_markResult` work out of the box), optional **Hook
   name**, optional **Condition** (for example `mode == run` or
   `meta.adapterType == HTTP`), and **On error** `FAIL` or `CONTINUE`. Use ↑/↓
   to reorder hooks within a phase.
3. Add **Named parameters** per hook: **Parameter name**, **Source** (`Literal`,
   `Request param`, `User context`, `Header`, `Cookie`, or `CMS item status`),
   the source key/name (for example `name`, `X-QA-Role`, `perc_qa`, or
   `CONTENTSTATUS.CREATEDBY`), and **Type** (`String`, `Number`, `Boolean`, or
   `Date (ISO)`). Non-literal sources resolve from the execute request's
   server-trusted context maps, so a `User context`/`name` parameter stamps the
   authenticated user (for example a `createdBy` pre-hook parameter) and a
   `CMS item status` parameter reads `TABLE.COLUMN` values over
   `CONTENTSTATUS`, `WORKFLOWAPPS`, or `STATES`.
   Conditions can use the same Value system subjects — for example
   `user.roles contains Admin` to gate a PII-redaction post-hook, or
   `header.X-QA-Role == editor` — alongside request parameters and
   `meta.<key>`.
4. Choose **Save lifecycle hooks**. Blank extension refs, blank or duplicate
   parameter names, blank source names, invalid CMS references, and invalid
   number/boolean/date literals fail closed in the editor (no request sent);
   server-side validation returns **400** with a clear error. Reload the detail
   page to confirm the saved order and values persist.
5. Save an **HTTP datasource** tank (bundled HTTP fixture), then open **Test
   invoke**, provide sample params (for example `{"params": {"mode": "run"}}`),
   check **Allow mutations (explicit confirm)**, and choose **Test Invoke
   (read-only)**. The result JSON shows `hookTrace` entries in configured order
   plus post-hook meta (for example `hook.tag: post-ok`), and the **Trace** link
   exposes `preHook` / `postHook` stages when tracing is enabled.

## Product path — request tracing

1. As **Admin**, open an application detail page.
2. In **Request tracing**, check **Trace requests** and choose **Save tracing**.
   Success shows a saved notice.
3. Enter a **resource** name in **Test invoke** and save an **HTTP datasource**
   tank (bundled `http://127.0.0.1/pipeline-http-fixture`) so execute has rows.
4. Optionally put `password`, `token`, or `Authorization` in the **Request JSON**
   `params` object to confirm fail-closed redaction.
5. Choose **Invoke**. **Last trace** lists stages (`adapter`, hooks) with
   durations and a JSON snapshot. Secret values appear as `[REDACTED]`, never
   the original password/token/Authorization strings.

## Product path — application security (ACL, encryptor, notifier) and activation gate

1. As **Admin**, open an application detail page and choose **Edit** so the
   design lock is held.
2. Open **Runtime & Diagnostics** and scroll to **Application security**.
   The section loads existing settings from `GET /services/pipelines/{idOrName}/security`
   (native IR when present; a read-only classic XML import preview otherwise).
3. **Access control list (ACL)** — add or remove entries with a type
   (**User**, **Group**, or **Role**), a name, and classic permission
   checkboxes: **Data query**, **Data create**, **Data update**,
   **Data delete**, **Design read**, **Design update**, **Design delete**, and
   **Modify ACL**. Choose the **Multi-membership mode** (`useMaximumAccess`,
   `useMinimumAccess`, `mergeMaximumAccess`, `mergeMinimumAccess`). A non-empty
   ACL requires at least one manager entry holding all four design permissions
   (classic validation parity); blank names, duplicate names, unknown types, or
   unknown access bits fail closed with **400**.
4. **Data encryptor** — check **Require secure transport (TLS)** and set
   **Minimum key strength (bits)** (1–4096, default 40). When required, execute
   fails closed with **403** on a non-TLS request or a TLS key weaker than the
   minimum.
5. **Notifier** — set **Mail server** and **From** (SMTP), then add
   **Recipients** with **Send enabled**. A recipient list or originator without
   a mail server fails closed with **400**; provider type is SMTP (1). When a
   notifier is configured, pipeline **execute dispatches runtime notifications**
   on success and on failure (send-enabled recipients with valid email addresses
   only) and records the structured outcome (`sent` / `failed` / `skipped`) on
   the execute result metadata (`notifierStatus`, `notifierRecipients`), in the
   last-trace stages when tracing is enabled, and in the server audit log.
   Notification failures never fail the pipeline execute itself. Use **Send test
   notification** to dispatch one test mail and see the structured result
   (transport failures are reported as `failed` with the reason, not as an
   error page). The mail server may carry a port as `host:port` (default 25).
6. Choose **Save security settings**. Success shows **Application security
   saved.** and reloads the detail; reopen the application to confirm ACL
   entries, encryptor policy, and notifier settings round-trip.
7. **Activation gate** — disabled or stopped applications fail closed with
   **503** on execute, Test invoke, and binary retrieve (`Pipeline application
   is disabled` / `Pipeline application is not active`). Per-operation ACL
   denial (query / insert / update / delete) fails closed with **403**, as does
   a non-compliant encryptor transport. Classic XML Applications are never rewritten — settings
   persist in native IR under `ObjectStore/pipeline-ir/`.

## Product path — HTTP host allow-list (`server.properties`)

External HTTP datasource and webhook hosts are governed by the operator
allow-list in `rxconfig/server.properties`:

```properties
pipeline.http.allowedHosts=erp.example,*.corp.example,10.0.0.0/8,http://intranet-api.local
```

- **Unconfigured (default): fail-closed loopback only.** Loopback hosts
  (`localhost`, `127.0.0.1`, `::1`) and the bundled local fixtures always work.
- Entries are comma/semicolon separated: a hostname (`erp.example`), a wildcard
  suffix (`*.corp.example`, subdomains only), an IPv4 literal, an IPv4 CIDR
  (`10.0.0.0/8`), or any of those pinned to a scheme (`https://erp.example`,
  `http://10.0.0.5`). A bare entry matches **https only** for non-loopback
  targets; pin `http://` explicitly to allow plain http.
- Cloud-metadata and link-local addresses (for example `169.254.169.254`, the
  whole `169.254.0.0/16` range, `metadata.google.internal`) are **always**
  rejected, even when listed. The catch-all `0.0.0.0/0` and malformed entries
  are invalid and never matched (the diagnostics view reports them). URLs with
  credentials (userinfo) and non-http(s) schemes are always rejected; the
  legacy `blockedUrls.properties` block-list still wins.
- The **HTTP host allow-list** diagnostics in Application security show the
  effective mode (loopback-only or operator-configured), the valid and invalid
  entries, and a **Check host** control that evaluates a URL or host against the
  effective list. The same view is available as
  `GET /services/pipelines/http-diagnostics?target=<url-or-host>` (**Admin**).
- Changes take effect on server restart (the properties are loaded at startup).

## Product path — binary resource retrieve

1. As **Admin**, open an application detail page.
2. Enter a **resource** name in **Test invoke** (use a dedicated name such as
   `binaryFixture` so you do not convert an existing query resource).
3. In **Binary resource**, keep **Fixture path** as `pipeline-binary-fixture`
   (or another portable-safe relative path) and set **Content type** (default
   `text/plain`).
4. Choose **Save binary resource**. Success shows a saved notice. Cloud URLs
   such as `https://cdn.example/blob.bin`, credentialed URLs, and `..`
   traversal fail closed with a clear **400** error.
5. Choose **Retrieve bytes**. The preview shows the local fixture marker
   `PIPE-BIN-FIXTURE` (not invented content). Missing or empty files are
   **404**. Optionally **Download** the retrieved bytes.
6. For a database-backed binary, set **SQL BLOB table**, **SQL BLOB column**,
   **SQL key column**, and **SQL key param** together (all four or none;
   identifiers are validated, partial bindings fail closed) and save. A
   configured SQL binding takes precedence over any fixture path. Retrieve
   (`GET …/binary?docId=42`, where `docId` is the configured key param) then
   streams the bound BLOB column for the row whose key column equals the
   request key param.
7. Optionally set **Content-Disposition** (`attachment` or `inline`) and
   **Download filename** so retrieve/download responses carry the configured
   `Content-Disposition: …; filename="…"` header.

## Product path — Native IR lifecycle (metadata, promote, import)

1. As **Admin**, open an application detail page → **Overview**.
2. **Edit application metadata**: change **Description** (blank clears;
   untouched fields preserve values) and/or **Request root**, then choose
   **Save metadata** (`PUT /services/pipelines/{idOrName}`). The classic
   application is saved under a caller-held design lock (never stolen; locked
   designs fail with **409**) and native IR metadata, when present, stays in
   lockstep.
3. **Promote to Native IR** materializes the classic XML application as a
   persisted Native IR document (`POST /services/pipelines/{idOrName}/ir/promote`).
   If native IR already exists the call fails closed with **409** — promotion
   never clobbers. Classic XML is not mutated.
4. From the Pipelines catalog, **Import Native IR JSON** accepts a
   `pipeline-ir-v1` JSON document (`POST /services/pipelines/importIr`, the
   same document `GET …/ir` returns). Import is create-only: the IR
   `app.name` must be new (**409** on duplicates) and the document is
   validated (version, names, binary bindings) before anything persists. A
   classic application shell is created from the IR metadata and the IR
   persisted; either side failing rolls the other back.

## Product path — HTML result page

1. As **Admin**, open an application detail page.
2. Enter a **resource** name in **Test invoke** (use a dedicated name such as
   `xslHtmlFixture`).
3. In **HTTP datasource**, keep the bundled loopback URL
   `http://127.0.0.1/pipeline-http-fixture` and choose **Save HTTP tank** so
   Test HTML has fixture rows to merge.
4. In **Result page (HTML)**, keep **Stylesheet URI** as
   `pipeline-xsl-result-fixture` (or another portable-safe relative path). A
   legacy classic value such as `file:pages/result.xsl` is accepted and
   normalized to `pages/result.xsl` before save; app-owned sheets must exist as
   files under the pipeline store app directory
   (`<pipeline-store>/<appName>/pages/result.xsl`) for **Test HTML** to merge
   them.
5. Choose **Save result page**. Success shows a saved notice. Cloud URLs such as
   `https://cdn.example/result.xsl`, credentialed URLs, and `..` traversal fail
   closed with a clear **400** error.
6. Choose **Test HTML**. The HTML result shows the local fixture marker
   `PIPE-XSL-HTML` and fixture fields such as `SKU-1` (stylesheet merge, not
   raw JSON). Missing stylesheets fail closed.
7. Choose **Test JSON**. The structured result shows fixture rows (for example
   `SKU-1`) and **does not** wrap them in `PIPE-XSL-HTML`, even while the
   result page is still bound.
8. Choose **Use raw structured output**. Then **Test HTML** is untransformed
   (no HTML wrapper). **Test XML** shows a `<rows>` document without XSL.

## Product path — Problems

1. As **Admin**, open an application detail page and select **Runtime &
   Diagnostics**. The **Problems** section loads automatically from
   `GET /services/pipelines/{idOrName}/validation`.
2. Rows show severity, code, message, and optional resource/path. An empty list
   means the application validated with no errors or warnings. Native IR
   problems (codes starting `NATIVE_IR_`) are merged into the same table and
   name the resource and stage path (for example
   `resources/DatasetQ/backendTank/joins`).
3. Select **Re-validate** to re-run validation after edits. While the request
   runs the button is disabled and reads **Re-validating…**; the table refreshes
   with the new diagnostics when the response returns.
4. A **404** renders a clean "validation is not available for this pipeline"
   message (application not found or not visible) — the rest of the detail page
   still works (including Test invoke, Pipe IR, and Start/Stop).
5. Non-Admin sessions do not see the Problems section. Admin callers without the
   role on the REST path receive **403**, which renders the Admin-role notice.

## Product path — classic XML import/export

1. As **Admin**, open **Developer → Pipelines**. The catalog shows an
   **Import application XML** section (non-Admin sessions do not see it).
2. To back up or move one classic application, open its detail page and use
   **Export XML**. The download is the `PSXApplication` design XML
   (`GET /services/pipelines/{idOrName}/export`, `Content-Disposition`
   attachment named from the application). Export is read-only: it does not
   acquire or steal a design lock. Hidden applications cannot be exported
   (**400**); unknown names are **404**.
3. To import, open the catalog import section. Import is a two-step wizard
   (shared create-wizard chrome, #7720): step **1. Design XML or bundle zip
   file** takes the `PSXApplication` XML file or a bundle `.zip`
   (**Continue** stays disabled until a file is read), step **2. Import as
   (unique name)** optionally sets **Import as** to a unique name (blank
   keeps the XML/bundled name; a zip pre-fills the field from its filename)
   and runs **Import application**. Import is **create-only**: a name
   that already exists is rejected with **409** and nothing is overwritten.
   Imported names must be single-segment and portable across the
   Windows/Linux/macOS install base (no path separators or `"` `:` `*` `?`
   `<` `>` `|`). Malformed XML is **400**.
   An XML-only import whose design XML references auxiliary files that are
   not present on the server (for example a `sys_*` export whose DTD/app
   files were never copied over) fails closed with a named **400** and keeps
   no catalog row: a late server-init failure rolls the partial create back,
   so a retry is not a spurious **409**. For designs with auxiliary files,
   use the bundle import below instead of copying files by hand.
4. Non-Admin callers on either REST path receive **403**.

## Product path — classic bundle export/import (auxiliary files)

1. As **Admin**, open the application detail from **Developer → Pipelines**
   and use **Export bundle** (next to **Export XML**). The download is a zip
   attachment (`GET /services/pipelines/{idOrName}/exportBundle`,
   `Content-Disposition` attachment named from the application with a
   `.zip` suffix): the `PSXApplication` design XML as `application.xml`
   plus every auxiliary file under the application's own root directory as
   `files/`-prefixed entries. Export is read-only like the XML export.
   Hidden applications cannot be exported (**400**); unknown names are
   **404**.
2. To import a bundle, open the catalog import section and pick the `.zip`
   file. The wizard reads the bundle, pre-fills **Import as** from the zip
   filename, and (optionally) renames on import: blank keeps the bundled
   design name, a unique name creates the application under the new name
   (`POST /services/pipelines/importBundle`, optional `?name=`). Staged
   auxiliary files land under the application's root directory before the
   classic save, so the fresh application resolves its XSL/DTD/resource
   references on first start. Import is **create-only** (duplicate is
   **409**).
3. Failure modes (all fail closed with nothing persisted — no catalog row,
   no orphaned files):
   - a traversal or absolute-path zip entry (`..`, `/etc/passwd`,
     drive-letter, backslash) is a named **400** (zip-slip protection);
   - an oversize bundle (entry, total, or zip caps) is a named **400**;
   - a bundle missing `application.xml`, or carrying unknown top-level
     entries or duplicates, is a named **400**;
   - a design that still references files outside the bundle fails the
     classic save with a named **400** (same missing-file chain as the
     XML-only import) and rolls the staged files back.
4. After import, open the new application: **Problems** (validation) should
   report zero errors when the bundled files cover every design reference,
   and **Export bundle** on the clone reproduces the bundle.

## Product path — delete application

1. As **Admin**, open the application detail from **Developer → Pipelines**.
2. Use **Delete** in the lifecycle toolbar (disabled while the application is
   **hidden**), then confirm. **Cancel** writes nothing and keeps the detail
   open.
3. On confirm the chrome calls `DELETE /services/pipelines/{idOrName}`.
   Success is **204**: the catalog row drops without a refetch and the
   application, its files, and its virtual directory are gone.
4. A **running** application is rejected with **409** — **Stop** it first,
   then delete. A design lock held by another session is also **409** (the
   delete never steals a lock). Hidden applications are **400**, unknown
   applications **404**, non-Admin callers **403**.

## Limits

- Catalog and detail omit **hidden** applications from the list contract used by
  this chrome; hidden rows are not started or stopped here.
- Pipe IR has no graph editor or drag-drop tanks. Admins may persist an HTTP
  backend tank, a JDBC datasource backend, SQL backend tables & joins,
  selector native statements + DISTINCT, Page Data Tank schema bindings,
  nested selector filter groups, field mappings, HTTP webhook hooks, ordered
  lifecycle hooks / Java exits, a binary resource, and an HTML result-page
  binding (native IR overlay) only.
- Enable/disable ships in this chrome (Admin toolbar toggle + REST below).
  Classic application transfer is XML export/import (above) plus bundle
  export/import for designs with auxiliary files (above).
- Surface-filtered Playwright for Start/Stop lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-start-stop.spec.js`.
- Surface-filtered Playwright for Enable/Disable lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-enabled.spec.js`.
- Surface-filtered Playwright for pipe IR lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-pipe-ir.spec.js`.
- Surface-filtered Playwright for Test invoke (+ Problems soft-assert) lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-test-invoke.spec.js`.
- Surface-filtered Playwright for Problems live validation and Re-validate
  lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-problems.spec.js`.
- Surface-filtered Playwright for HTTP datasource save + Test invoke lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-http-execute.spec.js`.
- Surface-filtered Playwright for webhook hooks save + Test invoke lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-webhook-hooks.spec.js`.
- Surface-filtered Playwright for ordered lifecycle hooks authoring, reload
  persistence, and Test invoke hook trace lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-lifecycle-hooks.spec.js`.
- Surface-filtered Playwright for JDBC datasource backend write lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-datasource-backend.spec.js`.
- Surface-filtered Playwright for SQL backend tables & joins authoring + reload
  persistence + fail-closed validation lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-sql-backend.spec.js`.
- Surface-filtered Playwright for selector (native statement + DISTINCT) and
  Page Data Tank authoring + reload persistence + fail-closed validation lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-selector-page-tank.spec.js`.
- Surface-filtered Playwright for nested filter groups save + Test invoke lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-nested-filter-groups.spec.js`.
- Surface-filtered Playwright for depth-3+ nested filter groups (add a group
  inside the nested group, author its predicate, save + Test invoke) lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-filter-depth3.spec.js`.
- Surface-filtered Playwright for the filter-builder completion (added root
  predicate with `>=` + omit-when-null save, and manual-query token-guard
  rejection) lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-filter-builder-sel.spec.js`.
- Surface-filtered Playwright for expanded value bindings (`COLLECTION` `IN`,
  `HEADER` operand, `NUMBER` typed literal) save + reload persistence + Test
  invoke lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-value-bindings.spec.js`.
- Surface-filtered Playwright for live catalog pickers, create-from-table,
  Guess auto-mapping, and primary-key vs non-unique updater key validation
  lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-catalog-pickers.spec.js`.
- Surface-filtered Playwright for field mappings save + Test invoke projection lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-mapper-persist.spec.js`.
- Surface-filtered Playwright for nested JSON document projection, the document
  field tree, JSON Schema contract authoring, and fail-closed runtime validation
  lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-nested-json.spec.js`.
- Surface-filtered Playwright for conditional/transformed mappings, the
  `allowEmptyDocReturn` runtime policy, and native IR validation diagnostics
  lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-mapper-conditions.spec.js`.
- Surface-filtered Playwright for binary resource save + retrieve lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-binary-resource.spec.js`.
- Surface-filtered Playwright for request tracing + last-trace lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-request-tracing.spec.js`.
- Surface-filtered Playwright for HTML result-page save + Test HTML lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-result-page-html.spec.js`.
  Classic import inspect lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-result-page-import.spec.js`.
  Raw JSON/XML (clear presentation) lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-result-page-raw.spec.js`.
- Surface-filtered Playwright for OpenAPI view/download lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-openapi.spec.js`
  (prefers `sys_cmp*` IR/execute apps, or `PIPELINE_APP_NAME`; does not require
  OpenAPI execute paths on empty-IR first-catalog rows).
- Surface-filtered Playwright for classic XML export + duplicate-import 409 lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-import-export.spec.js`.
- Surface-filtered Playwright for bundle export + rename-import + clean
  validation lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-bundle.spec.js`.
- Surface-filtered Playwright for application delete (import copy, cancel keeps
  row, confirm drops row + GET 404) lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-delete.spec.js`.
- Surface-filtered Playwright for application security (ACL/encryptor/notifier
  save + reload round-trip, 403 encryptor rejection, 503 disabled-app rejection)
  lives under
  `modules/perc-qa-automation/frontend/tests/developer-pipelines-security.spec.js`.

## REST

The chrome calls:

| Action | Request |
|--------|---------|
| List | `GET /services/pipelines` (optional `name`, `limit`, `offset`) |
| Load | `GET /services/pipelines/{idOrName}` |
| Start | `POST /services/pipelines/{idOrName}/start` (**Admin**) |
| Stop | `POST /services/pipelines/{idOrName}/stop` (**Admin**) |
| Enable / Disable | `PUT /services/pipelines/{idOrName}/enabled` (**Admin**; `{enabled:boolean}`; disabling a running app stops it, enabling starts it) |
| Delete | `DELETE /services/pipelines/{idOrName}` (**Admin**; **204**; running is **409**, stop first) |
| Pipe IR | `GET /services/pipelines/{idOrName}/ir` |
| OpenAPI | `GET /services/pipelines/{idOrName}/openapi` (`format=yaml` default, or `json`) |
| HTTP tank | `PUT /services/pipelines/{app}/resources/{resource}/backendTank` (**Admin**) |
| SQL backend tank | `PUT /services/pipelines/{app}/resources/{resource}/sqlBackendTank` (**Admin**; tables + ANSI joins; optional allow-listed `datasourceId` routes execution) |
| Create resource from table | `POST /services/pipelines/{app}/resources/fromTable` (**Admin**; live JDBC introspection → SQL backend tank + starter `COLUMN` mappings; duplicate **409**) |
| Create / duplicate resource | `POST /services/pipelines/{app}/resources` (**Admin**; optional `bootstrapMode` `BLANK`\|`JSON_SCHEMA`\|`SAMPLE_JSON` + `bootstrapDocument` attaches an enabled inline Page Data Tank schema); `POST /services/pipelines/{app}/resources/{resource}/copy` (**Admin**; deep copy under `{name, description?}`; duplicate target **409**, missing source **404**) |
| Guess mappings | `POST /services/pipelines/{app}/resources/{resource}/mapper/guess` (**Admin**; read-only name-similarity preview `{documentFields?, backendColumns?}`; defaults backend columns to live JDBC metadata for a datasource-bound SQL tank) |
| Selector | `PUT /services/pipelines/{app}/resources/{resource}/selector` (**Admin**; `nativeStatement` single-SELECT validated + `unique` DISTINCT) |
| Page Data Tank | `PUT /services/pipelines/{app}/resources/{resource}/pageTank` (**Admin**; `schemaSource` absolute URL — a `file` URL must name a catalog schema — + `actionTypeXmlField` + opt-in `jsonSchema` / `jsonSchemaRef` / `jsonSchemaEnabled` contract) |
| Schema catalog | `GET /services/pipelines/{app}/schemas` (**Admin**; DTD/XSD/JSON/XML schema definitions from the application file tree + server `DTD` directory, each with its ready-to-save `file` URL) |
| Webhook hooks | `PUT /services/pipelines/{app}/resources/{resource}/webhookHooks` (**Admin**) |
| Lifecycle hooks | `GET` / `PUT /services/pipelines/{app}/resources/{resource}/hooks` (**Admin**; ordered pre/post `extensionRef`, named params with `LITERAL`/`REQUEST_PARAM`/`USER_CONTEXT`/`HEADER`/`COOKIE`/`CMS_ITEM_STATUS` sources and `STRING`/`NUMBER`/`BOOLEAN`/`DATE` types, condition over params/`meta.`/`user.`/`header.`/`cookie.`/`cms.`, `onError` FAIL\|CONTINUE) |
| Filter groups | `PUT /services/pipelines/{app}/resources/{resource}/filterGroup` (**Admin**; predicate `leftKind` `COLUMN` or `FUNCTION` allow-listed SQL function expression, `#8551**) |
| Function catalog | `GET /services/pipelines/functions` (**Admin**; allow-listed SQL functions, built-in mapper transforms, and registered custom UDFs incl. extension-backed `IPSUdfProcessor` entries, `#8551**) |
| Field mappings | `PUT /services/pipelines/{app}/resources/{resource}/mapper` (**Admin**; rows carry optional `condition`, `transform` (built-in, registered UDF, or identity), `transformArgs` (literal or Value-system operands); conditions/transforms run in QUERY projection and INSERT/UPDATE write direction; stage carries `allowEmptyDocReturn`; rows validated against the current backend tank + enabled JSON Schema — inline or `jsonSchemaRef`-backed, loaded fail-closed from the pipeline store — **400** per offending row) |
| Update policy | `PUT /services/pipelines/{app}/resources/{resource}/updater` (**Admin**; datasource-bound SQL tanks validate `keyColumns` against live primary-key/unique-index metadata; multi-table tanks require table-qualified `alias.column` keys) |
| Transaction scope | `PUT /services/pipelines/{app}/resources/{resource}/transactionMode` (**Admin**; `{mode: none\|row\|all}`; update-kind resources only; `all` makes multi-table fan-out atomic) |
| Edit metadata | `PUT /services/pipelines/{idOrName}` (**Admin**; `{description?, requestRoot?}`; null preserves, blank description clears; locked design **409**) |
| Promote to Native IR | `POST /services/pipelines/{idOrName}/ir/promote` (**Admin**; existing native IR **409**) |
| Import Native IR | `POST /services/pipelines/importIr` (**Admin**; `pipeline-ir-v1` JSON; create-only, duplicate **409**) |
| Binary resource | `PUT /services/pipelines/{app}/resources/{resource}/binaryResource` (**Admin**; optional BIN-02 `sqlTable`/`sqlBlobColumn`/`sqlKeyColumn`/`sqlKeyParam` all-or-nothing + BIN-03 `contentDisposition`/`filename`) |
| Retrieve binary | `GET /services/pipelines/{app}/resources/{resource}/binary` (streams fixture or SQL BLOB bytes; emits `Content-Disposition` when configured) |
| Result page | `PUT /services/pipelines/{app}/resources/{resource}/resultPage` (**Admin**) |
| Request tracing | `PUT` / `GET /services/pipelines/{idOrName}/tracing` (**Admin**) |
| Application security | `GET` / `PUT /services/pipelines/{idOrName}/security` (**Admin**; ACL entries, data encryptor policy, notifier config) |
| Notifier test | `POST /services/pipelines/{idOrName}/security/notifier-test` (**Admin**; structured sent/failed/skipped result) |
| HTTP host diagnostics | `GET /services/pipelines/http-diagnostics?target=` (**Admin**; effective `pipeline.http.allowedHosts` + candidate evaluation) |
| Last trace | `GET /services/pipelines/{idOrName}/lastTrace` (**Admin**) |
| Test invoke | `POST /services/pipelines/{app}/resources/{resource}/execute` |
| Test invoke (read-only) | `POST /services/pipelines/{app}/resources/{resource}/testInvoke` (confirm required for update resources, webhooks, or lifecycle hooks) |
| Problems | `GET /services/pipelines/{idOrName}/validation` (**Admin**; classic + native IR `NATIVE_IR_*` diagnostics merged; soft-empty if absent) |
| Export XML | `GET /services/pipelines/{idOrName}/export` (**Admin**; XML attachment) |
| Import XML | `POST /services/pipelines/import` (**Admin**; create-only, duplicate is **409**) |
| Export bundle | `GET /services/pipelines/{idOrName}/exportBundle` (**Admin**; zip attachment: design XML + auxiliary files) |
| Import bundle | `POST /services/pipelines/importBundle` (**Admin**; create-only, duplicate is **409**; optional `?name=` rename) |

Successful start/stop/enable/disable responses return refreshed
`ApplicationDetail` including `active` (**Running** in the UI) and the persisted
`enabled` flag. Execute returns `PipelineExecuteResult`.
Validation returns `ApplicationValidationResult` with `problems[]` when present.
Integrator notes: [REST API — Pipelines](id:developer-rest).
