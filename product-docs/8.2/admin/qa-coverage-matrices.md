---
id: admin-qa-coverage-matrices
title: QA coverage matrices
description: Automated creation, static-render, and DTS interaction coverage for content types and widgets in Percussion CMS 8.2
version: "8.2"
order: 43
tags: [admin, qa, publishing]
---

# QA coverage matrices

Three automated Playwright matrices prove that every shipped content type can still be created
and that every widget renders — statically on a published site and dynamically against the
Delivery Tier Services (DTS). Together they are the executable answer to
"is anything unaccounted for": a cross-matrix index spec
(`tests/coverage-matrix-index.spec.js`) fails the run when a type, widget, or service has no
proving case.

## The matrices

| Matrix | Spec | Inventory | Cell | What it proves |
|--------|------|-----------|------|----------------|
| content-create-matrix | `tests/content-create-matrix.spec.js` | 54 pinned content types + 5 named exclusions | CMS-only | Every built-in type creates end-to-end (create round-trip + required-field negative); the live catalog and the shipped itemDef registry hold nothing unaccounted |
| published-widget-matrix | `tests/published-widget-matrix.spec.js` | 44 widgets | Published site (`PUBLISHED_SITE_URL`) | Every widget renders its static shell on a published fixture page (`widgets/<Name>.html`) |
| dts-interaction-matrix | `tests/dts-interaction-matrix.spec.js` | 6 DTS services (polls, feeds, forms, comments, metadata, membership) | DTS cell (`DTS_BASE_URL`) | Every dynamic service round-trips (vote persists, feed serves, form confirms, comment moderates, index answers, login round-trips) |
| dts-remaining-interactions | `tests/dts-remaining-interactions.spec.js` | 9 remaining DTS-backed widget operations (likes, consent, blogTracker, archiveList, categories, tags, blogPost, rssExternal, membershipPwd) | DTS cell (`DTS_BASE_URL`) | The live contracts the aggregate does not cover round-trip (like persists, consent logs, visit tracks, archive answers, categories/tags/blog resolve, external fetch refuses plaintext, reset/confirm fail closed) |

Per-service deep matrices add detail on top of the interaction matrix
(polls voting, feeds entries, metadata index-search, forms confirmation, comments
moderation, membership registration). The remaining-operations matrix
(`tests/dts-remaining-interactions.spec.js`, #7737, extended #7844) covers the shipped
widget calls the aggregate leaves out — likes on the comments war
(`percLiked`), consent logging plus its CSV export, blog-visit tracking
plus top-post ranking, and the archive blog query on the metadata war
(`percCookieConsent`, `percMostReadBlogPosts`, `percArchiveList`), plus the metadata aggregation reads the list widgets call directly — category summary (`percCategoryList`), tag list (`percTagList`), and current-blog resolution (`percBlogPost`). The index spec
(`tests/coverage-matrix-index.spec.js`) ties the family together: it asserts every
dynamic widget names a service with an interaction case, every service has at least one
proving artifact, every remaining operation names a widget the static matrix
pins, and this page still lists the same suites and counts — docs and code
cannot drift apart silently.

## Results ledger (green/skip accounting)

Every matrix run validates its rows against
`contracts/results-matrix.schema.json` and writes one JSON per suite under
`frontend/test-results/` (gitignored). That directory is separate from
Playwright's failure-artifact `outputDir` (`playwright-output/`), so running
the steps in order never wipes a previous matrix (#7263). Each row carries
`pass` (proven green), `fail` (red), or `skip` with its named reason — a
full run with skips still exits 0, so the JSON, not the exit code, is the
green/skip accounting the index summarizes.

| Suite | Results JSON | Rows | Skip shape |
|-------|--------------|------|------------|
| content-create-matrix | `test-results/content-create-matrix.json` | 54 types (create round-trip + required-field negative per type) | named cell/exclusion skips; live catalog holds nothing outside pins + exclusions |
| content-create-live-matrix | `test-results/content-create-live-matrix.json` | 54 types (live field detail per type) | same provisioning-aware skip contract |
| published-widget-matrix | `test-results/published-widget-matrix.json` | 44 widgets (static shell per widget) | named skip without `PUBLISHED_SITE_URL` |
| dts-interaction-matrix | `test-results/dts-interaction-matrix.json` | 6 services (one round-trip per service) | named service skip without `DTS_BASE_URL`; named fixture skips |
| dts-remaining-interactions | `test-results/dts-remaining-interactions.json` | 9 operations (likes, consent, blogTracker, archiveList, categories, tags, blogPost, rssExternal, membershipPwd) | named operation skip without `DTS_BASE_URL`; consent export skips without DTS HTTPS + delivery credential; archive list skips on unseeded/unreachable index; categories/tags/blogPost assert the endpoint contract (empty shapes stay green); rssExternal asserts the plaintext refusal (200 empty or 404, never feed bytes); membershipPwd asserts the negative reset/confirm statuses for unknown accounts and bogus keys |
| forms-confirmation-matrix | `test-results/forms-confirmation-matrix.json` | 1 service x 5 cases (render + submit + invalid-submit + summaries + CSV) | three-level skip (no cell, no liveness, no HTTPS/credential) |
| polls/feeds/metadata/comments/membership deep matrices | `test-results/<service>-matrix.json` | per-service cases | self-seeded probes stay green; named skips without cell/credential |
| coverage-matrix-index | `test-results/coverage-matrix-index.json` | 3 epic matrices + remaining ledger + 6 services | named skip without CMS cell |

## Operator workflow

All cell commands run from the repo root; the Playwright runs from
`modules/perc-qa-automation/frontend`. The static and interaction
matrices need the DTS-providing cell, so boot it **first**: the fixture
publisher stages pages into the DTS cell and has nowhere to deploy on a
CMS-only cell.

1. Start from a clean cell, boot CMS + DTS together, and check health:

   ```bash
   python docker/scripts/perc-devctl.py qa-down
   python docker/scripts/perc-devctl.py qa-up --with-dts
   python docker/scripts/perc-devctl.py qa-health
   ```

   The endpoint banner prints `TEST_CMS_URL`, `QA_CMS_HOST_PORT`,
   `DTS_URL` (accepted anywhere `DTS_BASE_URL` is), the published-site
   placeholders, and the admin password source. Always use the printed
   `TEST_CMS_URL` (freeport contract — never hardcode the port), and do
   not continue past an unhealthy `qa-health`: it fail-fasts on dead
   webapps that still answer HTTP.

   When `qa-up` refuses with `qa_up_preflight_refused`, the WebUI WAR is
   stale against the local-repo SNAPSHOT or the shared repo holds a
   sibling worktree's branch-built SNAPSHOTs. Rebuild from this checkout
   (`python docker/scripts/perc-devctl.py qa-rebuild-chain --then-qa-up`)
   or isolate the worktree
   (`python docker/scripts/maven_local_repo.py --repo-root .`, export the
   printed `MAVEN_ARGS`, retry). A refusal that persists after a
   from-checkout rebuild with matching content hashes is a preflight
   false positive (package-private classes compiled from shared source
   files) — re-run that boot with `--skip-preflight`, which relaxes the
   outer gate while the install still uses this checkout's packaged
   distribution (`perc-distribution-tree.jar`).

2. Run the creation matrix (CMS-only cell, no publish path needed):

   ```bash
   TEST_CMS_URL=<from-qa-up-banner> \
     ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-banner> \
     TEST_DB_TYPE=h2 TEST_PRODUCT=cms \
     npm run test:surface -- --path tests/content-create-matrix.spec.js
   # Single type:
   npm run test:surface -- --path tests/content-create-matrix.spec.js --grep "percPage:"
   # Inventory (live catalog cross-check + row validation):
   TEST_CMS_URL=<from-qa-up-banner> \
     ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-banner> \
     npm run test:surface -- --path tests/content-create-inventory.spec.js
   ```

   Every pinned built-in type (54) gets a create round-trip case (New-item
   create, save, reopen with values round-tripped) plus a negative case
   (blank required field shows a message, nothing persisted) — 108 cases,
   one results row per type validated against
   `contracts/results-matrix.schema.json` and written to
   `test-results/content-create-matrix.json`. The run is self-accounting:
   the inventory spec fails when the live catalog holds a creatable type
   that is neither pinned nor a documented `SYSTEM_EXCLUSIONS` entry, so a
   full run contains zero unexplained passes. Without a live CMS-only cell
   every case skips by named reason (the liveness probe on
   `GET <TEST_CMS_URL>/Rhythmyx/login` answers nothing) and the run still
   exits 0 with a schema-valid all-skip matrix. To add a type the CMS ships
   later, append one entry to `BUILT_IN_TYPES` in
   `tests/helpers/content-create-matrix.js` (two cases, no other edits); to
   account for a shipped-but-uninstallable type, append one
   `SYSTEM_EXCLUSIONS` entry with the install/hidden reason instead (#7650:
   `percRedirect`, `percSimpleAutoList`).

   Live-detail leg (no stubs — binds the pins to the server): the stubbed
   matrix above fills stubbed fields, so a server-side field rename would
   stay green. `tests/content-create-live-matrix.spec.js` (#7419) closes that
   gap: for every pinned type it reads the REAL
   `GET /Rhythmyx/services/contenttypes/{name}` detail on the CMS-only cell
   and asserts the pinned round-trip/negative fields are present, use the
   `sys_EditBox` control the matrix fills, and are marked required — one
   `liveDetail` results row per type in
   `test-results/content-create-live-matrix.json`:

   ```bash
   TEST_CMS_URL=<from-qa-up-banner> \
     ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-banner> \
     TEST_DB_TYPE=h2 TEST_PRODUCT=cms \
     npm run test:surface -- --path tests/content-create-live-matrix.spec.js
   # Single type:
   npm run test:surface -- --path tests/content-create-live-matrix.spec.js --grep percPage
   ```

   Same provisioning-aware skip contract (named skips, exit 0) when the cell
   is absent. Bare server-side creates stay stubbed on purpose: creation
   without per-type payloads is payload-gated server-side (pages need a
   template, binary assets need an attachment), so a live create-all spec
   cannot stay green without per-type payload research (parent #6238).

3. Run the index (works on the CMS-only cell too; no publish path needed):

   ```bash
   TEST_CMS_URL=<from-qa-up-banner> \
     ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-banner> \
     npm run test:surface -- --path tests/coverage-matrix-index.spec.js
   ```

   The banner password is a best-effort snapshot of the cell's
   first-boot rotation; when login fails, re-read the in-cell generated
   passwords with the refresh command the banner prints next to the
   values.

4. Publish the fixture site, then run the static matrix:

   ```bash
   python docker/scripts/perc-devctl.py qa-publish-fixture
   PUBLISHED_SITE_URL=<from-fixture-output> \
     PUBLISHED_CATEGORY_URL=<from-fixture-output> \
     npm run test:surface -- --path tests/published-widget-matrix.spec.js
   ```

   The publisher prints both URLs and repoints the category URL at the
   fixture category page (only the category-list case reads it). No CMS
   credentials are needed: every case is an anonymous GET against the
   published origin.

   Production-like variant — Apache frontend (`#7323`, the unblock for
   this slice's published-site gate): boot with
   `python docker/scripts/perc-devctl.py qa-up --with-dts --with-apache`
   (the Apache leg mints a throwaway mkcert TLS identity — the QA host
   needs a `mkcert` binary, `MKCERT_BIN` wins over `PATH` — and
   auto-deploys the same fixture tree, so no separate
   `qa-publish-fixture` call is needed) and point the matrix at the
   frontend origin instead of the Tomcat origin:

   ```bash
   PUBLISHED_SITE_URL=<APACHE_URL-from-banner> \
     PUBLISHED_CATEGORY_URL=<APACHE_URL-from-banner>/category.html \
     npm run test:surface -- --path tests/published-widget-matrix.spec.js
   ```

   The frontend serves the identical staged bytes statically on port 80
   (`Server: Apache` response header) and proxies the DTS service
   contexts, so a green run here is the production-shaped proof: static
   shells served by a real httpd frontend, not the Tomcat origin.

   Evidence from earlier steps survives: matrix JSONs accumulate in
   `test-results/` (gitignored), which is separate from Playwright's
   failure-artifact `outputDir` (`playwright-output/`), so running the
   steps in order never wipes a previous matrix (#7263).

5. Seed the DTS fixtures, then run the interaction matrix:

   ```bash
   python docker/scripts/perc-devctl.py qa-seed-widget-fixtures \
     --delivery-password <secret> --membership-password <probe-style-secret>
   DTS_URL=<from-qa-up-banner> \
     DTS_HTTPS_URL=https://<dts-cell-host>:<https-port> \
     DTS_DELIVERY_USER=<deliverymanager-user> \
     DTS_DELIVERY_PASSWORD=<secret> \
     DTS_FIXTURE_USER=qamatrix-fixture@example.com \
     DTS_FIXTURE_PASSWORD=<probe-style-secret> \
     npm run test:surface -- --path tests/dts-interaction-matrix.spec.js
   ```

   `DTS_BASE_URL` works anywhere `DTS_URL` does. The seeder provisions
   the pinned interaction fixtures on the DTS cell — `qamatrix-poll`
   (vote-created), `qamatrix-form` (submit-created),
   `EnterpriseInvestments/qamatrix-feed/localhost` (descriptor + index
   rows), the matching `EnterpriseInvestments` metadata rows, and the
   `qamatrix-fixture@example.com` membership account — then verifies
   each one, so the aggregate goes 6/6 green with no extra setup. The
   two passwords are operator-chosen (never printed): the delivery one
   unlocks the CONFIDENTIAL writer paths, the membership one replays
   into `DTS_FIXTURE_PASSWORD` and must use the probe-style
   `Qa-<digits>!x9` shape (the only shape the service honors at login).
   The membership case skips by name when `DTS_FIXTURE_PASSWORD` is
   unset; the forms summaries leg skips by name without the DTS HTTPS
   origin or the delivery credential. The comments case probes the live
   service directly. The deep per-service matrices (`polls-vote`,
   `feeds-entries`, `forms-confirmation`, `comments-moderation`,
   `membership-registration`, `metadata-index`) self-seed a unique
   probe per run instead, so they stay green with no pre-provisioned
   fixtures either way.

   Retrieval round-trip family (US6, beyond forms) — one block per matrix,
   same env for all six:

   ```bash
   DTS_URL=<from-qa-up-banner> \
     DTS_HTTPS_URL=https://<dts-cell-host>:<https-port> \
     DTS_DELIVERY_USER=<deliverymanager-user> \
     DTS_DELIVERY_PASSWORD=<from-seed-step> \
     npm run test:surface -- --path tests/polls-vote-matrix.spec.js
   # then feeds-entries-matrix, metadata-index-matrix,
   # comments-moderation-matrix, membership-registration-matrix,
   # forms-confirmation-matrix — same env, one --path each
   ```

   Remaining-operations matrix (#7737) — the aggregate leaves these
   shipped widget calls uncovered, so they run as their own matrix.
   Likes, consent-submit, and blog-tracker self-seed with unique per-run
   markers (green on any DTS cell, no fixture step); the consent-export
   retrieval needs the DTS HTTPS origin plus the delivery credential.
   The archive-list query runs against the seeded `EnterpriseInvestments`
   index rows (skips by name when the index is unreachable or 404s):

   ```bash
   DTS_URL=<from-qa-up-banner> \
     DTS_HTTPS_URL=https://<dts-cell-host>:<https-port> \
     DTS_DELIVERY_USER=<deliverymanager-user> \
     DTS_DELIVERY_PASSWORD=<from-seed-step> \
     DTS_FIXTURE_SITE=EnterpriseInvestments \
     npm run test:surface -- --path tests/dts-remaining-interactions.spec.js
   ```

   Without `DTS_URL` every case skips by operation name (exit 0, CMS-only
   cell); with it, likes/consent-submit/blog-tracker go green while the
   consent export skips by name without the delivery credential, the
   archive list skips by name on an unseeded index, and the
   categories/tags/blogPost aggregation reads assert the endpoint
   contract (a fresh cell answers empty shapes, so only an unreachable
   war or a 404 probe site skips).

6. Tear down what you started: `python docker/scripts/perc-devctl.py qa-down`.

## Live green runs

Dated proof that the matrices go green on a clean cell — not just that the
commands exist. Latest first:

| Date (UTC) | Cell | Base | Matrix | Result |
|------------|------|------|--------|--------|
| 2026-12-12 | Apache-fronted DTS H2 (`qa-up --with-dts --with-apache --cell-suffix lane-b --skip-image-build --skip-preflight`, Java 25 in-cell + Node `v26.13.1`, `qa-health` HTTP:200 DTS_HTTP:200 APACHE_HTTP:200 APACHE_HTTPS:200 APACHE_PROXY:200 HEALTH:healthy, `qa-seed-widget-fixtures` OK) | `5aadad3409` (origin/main) | published-widget-matrix (Apache frontend) + dts-interaction-matrix + 6 deep service matrices + dts-remaining-interactions + index (#8073; closeout evidence for #6238, #7974 US3, #7233 US5) | `published-widget-matrix`: 44/44 `pass` (0 fail, 0 skip) on Apache `:80` (`assertQuiet`); `dts-interaction-matrix`: 6/6 `pass` (0 fail, 0 skip); deep retrieval family (`polls-vote` 3/3, `feeds-entries` 3/3, `forms-confirmation` 5/5, `comments-moderation` 3/3, `membership-registration` 3/3, `metadata-index` 3/3): 20/20 cases pass (6/6 rows `pass`, 0 skip); `dts-remaining-interactions`: 9/9 `pass` (0 fail, 0 skip); `coverage-matrix-index`: 5/5 pass; unit suite (`npm run test:unit`): 829/829 pass; CMS `server.log`: 0 ERROR / 0 FATAL; DTS `comments`/`metadata`/`polls` logs: 0 ERROR (`feeds`/`forms`/`membership` logs contain only the asserted negative/refusal-path probes); SC-001–SC-005 closeout criteria verified green on `origin/main` |
| 2026-12-09 | CMS-only H2 (warm lane cell `perc-matrix-cms-h2-lane-a`, no DTS, no rebuild; `TEST_CMS_URL=http://127.0.0.1:56381`, `qa-health` HEALTH:healthy) | `d5cf5d389e` (origin/main) | content-create-matrix + live-detail + inventory + index re-run (#6238 US1) | 108/108 cases pass (54/54 rows `pass`, 0 fail, 0 skip); live-detail 54/54 `pass` — no drift, all pinned fields still required `sys_EditBox` live; inventory 2/2 (live catalog holds nothing outside 54 pins + 5 exclusions); index 5/5 (incl. #7738 remaining-operations ledger pin); unit trio 27/27; skip-contract leg 108 named skips exit 0 (cell-free); `server.log` 0 ERROR / 0 FATAL; 0 JS console errors in-run (`assertQuiet`) |
| 2026-12-08 | DTS H2 (`qa-up --with-dts`, `--cell-suffix 7843`, tip-built rebuild chain, preflight FRESH + provenance OK) | `4631a1bbf7` (origin/main) | published-widget-matrix (static) re-run (#7843) | 44/44 cases pass (44/44 rows `pass`, 0 fail, 0 skip); skip-contract leg 44/44 named skips exit 0 (no `PUBLISHED_SITE_URL`); index 5/5; unit 823/823; CMS `server.log` 0 ERROR / 0 FATAL; DTS service logs 0 ERROR; 0 JS console errors in-run (`assertQuiet` + proof shot) |
| 2026-12-08 | DTS H2 (`qa-up --with-dts` via `qa-rebuild-chain --then-qa-up --skip-image-build`, default cell names — `qa-rebuild-chain` takes no `--cell-suffix`; QA-spec-only change, no server jars touched; in-cell `StartJetty.sh` restart after `qa-deploy-webui`, `qa-health` HEALTH:healthy) | `d862160a1e` (origin/main at branch) | dts-remaining-interactions (extended, #7851) | 9/9 cases pass (likes/consent/blogTracker/archiveList/categories/tags/blogPost/rssExternal/membershipPwd all `pass`, 0 fail, 0 skip; rssExternal refusal is 200-with-empty-body on the keyed cell); skip-contract leg 9/9 named skips exit 0 (no `DTS_BASE_URL`, cell-free checkout); unit 18/18 + 11/11; docs smoke 63 pages OK; CMS `server.log` 0 new lines on the confirmation re-run; DTS feeds/membership logs carry only the asserted refusal-path ERRORs (plaintext `readExternalFeed`, unknown-account `requestReset`, bogus validate/reset/confirm keys — product logs refusals at ERROR by design, cf. 2026-11-30 precedent); API-only specs, no page context, so no JS console surface |
| 2026-12-07 | DTS H2 (`qa-up --with-dts`, `--cell-suffix 7844`, `--skip-image-build`, no rebuild — QA-spec-only change, no server jars touched) | `08ab382541` (origin/main at branch) | dts-remaining-interactions (extended, #7844) | 7/7 cases pass (likes/consent/blogTracker/archiveList/categories/tags/blogPost all `pass`, 0 fail, 0 skip); skip-contract leg 7/7 named skips exit 0 (no `DTS_BASE_URL`, cell-free checkout); unit 6/6 + 11/11; CMS `server.log` 0 ERROR / 0 FATAL; DTS comments/metadata logs 0 ERROR; API-only specs, no page context, so no JS console surface |
| 2026-12-07 | DTS H2 (warm shared lane cell `perc-matrix-cms-h2` + `perc-matrix-dts-h2`, no rebuild — QA-spec-only change, no server jars touched) | `9b909286ef` (origin/main) | forms-confirmation-matrix (render + validation legs, #7823) | 5/5 cases pass (pagesRender + submitConfirm + invalidSubmitErrors + summariesRetrievable + csvRetrievable all `pass`, 0 fail, 0 skip); retrieval legs green over `DTS_HTTPS_URL` with shipped `ps_manager` defaults (no seed step); CMS `server.log` 0 ERROR/FATAL; DTS forms log 0 except the 3 asserted missing-`perc_formName` validation lines the new leg probes; API-only specs, no page context, so no JS console surface |
| 2026-12-06 | DTS H2 (`qa-up --with-dts`, tip-built rebuild chain, `--cell-suffix 7737`, preflight FRESH + provenance OK) | `fab73b2a46` (origin/main) | dts-remaining-interactions (new, #7737) | 4/4 cases pass (likes/consent/blogTracker/archiveList all `pass`, 0 fail, 0 skip); skip-contract leg 4/4 named skips exit 0 (no `DTS_BASE_URL`, cell-free checkout); unit 814/814; docs smoke 63 pages OK; CMS `server.log` 0 ERROR / 0 FATAL; DTS comments/metadata logs 0 ERROR; API-only specs, no page context, so no JS console surface |
| 2026-12-06 | CMS-only H2 (warm lane cell `perc-matrix-cms-h2-lane-f`, no DTS, no rebuild; `TEST_CMS_URL=http://127.0.0.1:44871`, liveness 200 + 108 matrix logins green) | `bad96cf77d` (origin/main) | content-create-matrix + live-detail + inventory + index re-run (#7736) | 108/108 cases pass (54/54 rows `pass`, 0 fail, 0 skip); live-detail 54/54 `pass` — no drift, all pinned fields still required `sys_EditBox` live; inventory 2/2 (live catalog holds nothing outside 54 pins + 5 exclusions); index 4/4; unit 808/808; `server.log` 0 ERROR / 0 FATAL; 0 JS console errors in-run (`assertQuiet`) |
| 2026-12-03 | CMS-only H2 (`qa-up`, no DTS; `rest` rebuilt from checkout after preflight flagged a sibling-branch jar, sitemanage install + WebUI package + dist-tree package from checkout, preflight FRESH + provenance OK) | `e4f0d900bc` (origin/main) | content-create-matrix + live-detail + inventory + index re-run with 2 new named exclusions (#7650) | 108/108 cases pass (54/54 rows `pass`, 0 fail, 0 skip); live-detail 54/54 `pass` — no drift, all pinned fields still required `sys_EditBox` live; inventory 2/2 (live catalog holds nothing outside 54 pins + 5 exclusions); index 4/4; unit 789/789 (incl. new shipped-registry reverse check); `server.log` 0 ERROR / 0 FATAL cell-wide; 0 JS console errors in-run (`assertQuiet`) |
| 2026-12-02 | DTS H2 (`qa-up --with-dts --skip-image-build`, `--cell-suffix 7555`, preflight FRESH + provenance OK, no rebuild needed) | `bf936a4df3` (origin/main) | published-widget-matrix (static) re-run (#7555) | 44/44 cases pass (44/44 rows `pass`, 0 fail, 0 skip); skip-contract leg 44/44 named skips exit 0 (no `PUBLISHED_SITE_URL`); index 4/4; unit 788/788; CMS `server.log` 0 ERROR / 0 FATAL; DTS service logs 0 ERROR; 0 JS console errors in-run (`assertQuiet` + proof shot) |
| 2026-12-02 | CMS-only H2 (`qa-up`, no DTS; `--cell-suffix 7554`, preflight FRESH + provenance OK, no rebuild needed) | `f218bc7063` (origin/main; tip moved +2 during the run, #7564/#7565, neither touches content types or matrix specs) | content-create-matrix + live-detail + inventory + index re-run (#7554) | 108/108 cases pass (54/54 rows `pass`, 0 fail, 0 skip); live-detail 54/54 `pass` — no drift, all pinned `sys_title` fields still required `sys_EditBox` live; inventory 2/2; index 4/4; unit 788/788; `server.log` 0 ERROR / 0 FATAL cell-wide; 0 JS console errors in-run (`assertQuiet`); `qa-health` mimetypes probe reports `health=unknown` (endpoint 302-redirects to login without auth) while all authenticated matrix traffic serves 200 — probe strictness, not a cell defect |
| 2026-11-30 | DTS H2 (`qa-up --with-dts`, tip-built rebuild chain, `--cell-suffix 7420`, preflight FRESH) | `901f2047a7` (origin/main) | dts-interaction-matrix (aggregate) + retrieval family re-run | 6/6 cases pass (6/6 rows `pass`, 0 fail, 0 skip); deep family 18/18 pass on the same cell (no regressions from the new fixtures); CMS `server.log` 0 ERROR/FATAL; 0 new DTS ERROR in the green window (feeds unseeded-probe + membership `MEMBER_EXISTS` lines pre-date the final pass — both asserted negative paths); API-only specs, no page context, so no JS console surface |
| 2026-11-30 | CMS-only H2 (`qa-up`, no DTS; `rest` rebuilt from checkout after preflight flagged a branch-built jar, preflight FRESH) | `ffdc1e4a6a` (origin/main) | content-create-matrix + live-detail (new, #7419) + inventory + index | 108/108 cases pass (54/54 rows `pass`); live-detail 54/54 `pass` after re-pinning 18 drifted fields to `sys_title` (`displaytitle`/`feed_title` absent live); inventory 2/2; index 4/4; unit 787/787; `server.log` 0 ERROR/FATAL during the spec runs (29 probe-window ERROR lines at 10:45 UTC only, from the throwaway bare-create probe that documented per-type payload gating — pages need a template, binary assets need an attachment); 0 JS console errors in-run |
| 2026-11-27 | Apache-fronted H2 (`qa-up --with-dts --with-apache`, fixture auto-deployed by the Apache leg, preflight FRESH) | `72df55f460` (origin/main) | published-widget-matrix (static) | 44/44 cases pass (44/44 rows `pass`, 0 fail, 0 skip); CMS `server.log` 0 ERROR/FATAL; 0 JS console errors in-run (`assertQuiet`); frontend `Server: Apache/2.4.71` static on :80 |
| 2026-11-25 | CMS-only H2 (`qa-up`, no DTS; chain rebuilt from checkout incl. `system` clean install + `perc-distribution-tree` package, preflight FRESH) | `51b18b30b7` (origin/main) | content-create-matrix + inventory + index | 108/108 cases pass on two consecutive runs (54/54 rows `pass`, 0 fail, 0 skip); inventory 2/2; index 4/4; unit 15/15; `server.log` 1 transient ERROR + 0 FATAL (single `PSItemWorkflowService` design-object miss during the first run only — the clean re-run added zero; 0 serious JS console errors both runs) |
| 2026-11-24 | DTS H2 (`qa-up --with-dts`, chain rebuilt from checkout + `system` clean install, preflight FRESH) | `706a05b811` (origin/main) | retrieval family: polls-vote + feeds-entries + metadata-index + comments-moderation + membership-registration + forms-confirmation | 18/18 cases pass (6/6 rows `pass`, 0 fail, 0 skip); CMS `server.log` 0 ERROR/FATAL; DTS service logs 0 except 2 feeds ERROR lines from the asserted unseeded-name 404→redirect probe (`unseededRedirects` case); 4 boot-time Tomcat security-constraint warnings pre-run |
| 2026-11-24 | CMS-only H2 (`qa-up`, no DTS) | `eede3df951` (origin/main; `qa-rebuild-chain` from checkout, preflight FRESH) | content-create-matrix + inventory + index | 108/108 cases pass (54/54 rows `pass`, 0 fail, 0 skip); inventory 2/2; index 4/4; `server.log` 0 ERROR/FATAL |

Run commands are the step 2 / step 3 / step 4 / step 5 blocks above; the results JSON
(`test-results/content-create-matrix.json`, one schema-valid row per
pinned type) is the per-type accounting. Re-record this table whenever a
matrix inventory changes or a run goes red — a stale date with a changed
inventory is a docs defect.

## Skip contracts (no cell, no failure)

Every matrix is provisioning-aware: without its cell it skips by named reason and exits 0
instead of failing.

- No CMS cell → every case skips naming the missing cell.
- No `PUBLISHED_SITE_URL` → static cases skip naming the missing publish path.
- No `DTS_BASE_URL` (or its `DTS_URL` alias) → interaction cases skip naming the service.
- Unseeded fixtures skip with their own named reason — the seeder provisions
  the feed-surface fixture, the delivery credential, and the pinned
  interaction fixtures (poll, form, feed + metadata rows, membership
  account); only an explicitly withheld `DTS_FIXTURE_PASSWORD` keeps the
  membership case skipped by name.
- No `DTS_BASE_URL` → remaining-operations cases skip naming the
  operation (likes, consent, blogTracker, archiveList, categories, tags,
  blogPost, rssExternal, membershipPwd). With a DTS cell,
  likes/consent-submit/blog-tracker self-seed per run; the consent CSV
  export skips by name without the DTS HTTPS origin or the delivery
  credential; the archive-list query skips by name when the index is
  unreachable or answers 404 for the probe site (any other non-OK fails —
  an empty index still answers 200); the categories/tags/blogPost
  aggregation reads assert the endpoint contract, so a fresh cell answers
  empty shapes green and only an unreachable war or a 404 probe site
  skips; the rssExternal leg posts a plaintext URL and asserts the
  refusal (200 empty or 404, never feed bytes — no fixture, no internet);
  and the membershipPwd leg asserts the negative reset/confirm statuses
  for an unknown account and bogus keys (no fixture, no mail relay).

A full run with skips is still a passing run; the results JSON
(`test-results/coverage-matrix-index.json`) records which services were proven and which
skipped, so there are no unexplained passes.

## Zero-gap contract (CI drift guard, #7556)

SC-004 holds on every tip through two halves:

- **Cell-free (CI):** `tests/unit/coverage-matrix-index.test.js` proves every
  registry entry resolves to something the repo ships — every pinned `perc*`
  type has a shipped `*.itemDef.contentType`, every DTS service has a
  `SERVICE_MATRICES` deep-matrix path that exists on disk, every proving
  widget named by a service is a pinned widget, and every dynamic widget
  resolves through the registry to an on-disk deep spec. The only allowed
  gaps are the nine intentional skips named in that same test (5
  `SYSTEM_EXCLUSIONS`, 3 `WIDGET_EXCLUSIONS`, metadata's missing dedicated
  widget) — a new gap fails the suite by name. `rff*` pins are legacy
  FastForward types with no itemDef; they stay bound by the live legs below.
- **Live cell:** `tests/content-create-inventory.spec.js` proves the reverse
  direction for content types (the CMS catalog holds nothing unaccounted),
  and the widget template closure in
  `tests/unit/published-widget-matrix.test.js` proves it for widgets.
- **Drift-next (#7828):** the same test closes the widget-kind taxonomy
  itself — the only kinds are static, dynamic, and head, dynamic widgets
  name a proven DTS service — and records the shipped gadget-catalog
  boundary: dashboard-gadget kinds ship in the product gadget catalog but
  never render on a published site, so they are out of the static-render
  matrix by named reason (owned by #2626 golden parity). A new kind in
  either set fails the suite by name until it is dispositioned.

Counts are unchanged (54 pinned types + 5 named exclusions, 44 widgets, 6 services,
4 remaining operations with their own closed inventory).
The remaining-operations matrix (#7737) adds 4 operation legs on the same
wars (comments, metadata) without changing those counts; the index cites it
as the fourth ledger alongside the three epic matrices (#7738).
The #7828 extension adds the kind/boundary ledger below (no new matrix rows):

| Shipped kind set | Count at tip | Disposition |
|------------------|--------------|-------------|
| static widgets | 31 | in scope: static shell per widget |
| dynamic widgets | 8 | in scope: static shell plus US3 interaction case |
| head widgets | 5 | in scope: `<head>` marker per widget |
| dashboard gadgets | 21 | out of scope: dashboard surface, #2626 golden parity |

## Fixture rebuild

The fixture site is rebuildable from the cell tooling alone — no manual
publishing, no tribal fixtures. Both fixture commands below work against
the **DTS cell**, so boot it first (`qa-up --with-dts` in step 1): on a
CMS-only cell they fail fast with `dts_container_missing` — the publisher
has nowhere to deploy and the seeder has no Tomcat to seed. (With
`--with-apache` the Apache leg auto-deploys the same fixture tree, so no
separate `qa-publish-fixture` call is needed — see step 4.)

- `python docker/scripts/perc-devctl.py qa-publish-fixture` copies the
  publish-time `web_resources` tree from the CMS cell and stages the
  fixture home page, the category page, and one `widgets/<Name>.html`
  page per pinned widget (44) on the in-cell published site, then prints
  `PUBLISHED_SITE_URL` / `PUBLISHED_CATEGORY_URL` for the static matrix.
- `python docker/scripts/perc-devctl.py qa-seed-widget-fixtures`
  provisions the deliverymanager password, the feed-surface fixture
  (`qacell/qasurface-fixture` plus its metadata index rows, consumed by
  the published feed surface), the metadata extractor credential, and
  the US3 interaction fixtures (`qamatrix-poll`, `qamatrix-form`,
  `EnterpriseInvestments/qamatrix-feed/localhost` plus its metadata
  index rows, and the `qamatrix-fixture@example.com` membership
  account). Pass `--delivery-password` (or set `DTS_DELIVERY_PASSWORD`)
  when the password must be reproducible by hand; otherwise a fresh
  random value is provisioned per seed and never printed. Pass
  `--membership-password` (or set `DTS_MEMBERSHIP_PASSWORD`, probe-style
  `Qa-<digits>!x9`) to replay the account into the aggregate run via
  `DTS_FIXTURE_PASSWORD`; otherwise the membership case keeps its named
  skip.

What stays skipped after a rebuild is a contract, not a gap: the
membership interaction case skips without `DTS_FIXTURE_PASSWORD`, the
forms summaries leg skips without the DTS HTTPS origin or the delivery
credential, and the index spec still verifies the whole family — every
dynamic widget names a service with an interaction case, every service
has a proving artifact, and this page still pins the same suites and
counts. No default delivery credential is committed anywhere: the
`jetty9x` realm ships locked (#8220) and the matrix helpers send empty
credentials without `DTS_DELIVERY_USER` / `DTS_DELIVERY_PASSWORD`, so
unprovisioned runs skip by name instead of failing.

If a fixture step stops reproducing the matrices, file it against the
coverage epic so the rebuild path stays honest.

## Related

- [Publishing](id:admin-publishing)
- [Server operations](id:admin-server-ops)
