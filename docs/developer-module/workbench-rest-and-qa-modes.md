# Workbench replacement REST + Dev / QA test modes

|    Field     |                                                                                                                                        Value                                                                                                                                        |
|--------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **Status**   | **Direction of record** for agents and humans                                                                                                                                                                                                                                       |
| **Audience** | Anyone adding Developer-module (Workbench replacement) APIs or Playwright against CMS                                                                                                                                                                                               |
| **Related**  | [rest/AGENTS.md](../../rest/AGENTS.md), [sitemanage/AGENTS.md](../../projects/sitemanage/AGENTS.md), [perc-qa-automation/AGENTS.md](../../modules/perc-qa-automation/AGENTS.md), [adaptor-design-ws-audit.md](../ai-generated/tasks/developer-module-p0/adaptor-design-ws-audit.md) |

---

## 1. Workbench replacement REST (HARD RULES)

Classic design tools went **SOAP → design webservices (`IPS*DesignWs` / `*DesignSOAPImpl`) → system**.  
The modern SPA must **not** reimplement Workbench by gluing partial sitemanage “already REST-like” product APIs just because they are convenient.

### Required shape

```text
Workbench / SOAP design operations  (behavioral reference)
        │
        ▼
Clean public REST  (rest module: resource + wire DTOs + IXxxAdaptor)
        │
        ▼
Thin sitemanage apibridge  (@PSSiteManageBean implements IXxxAdaptor)
        │
        ▼
Same backing capabilities SOAP used
  (prefer IPS*DesignWs / assembly design WS / system design WS when they exist)
        │
        ▼
perc-system / objectstore / services
```

|              Layer              |                Module                |                      Role                      |
|---------------------------------|--------------------------------------|------------------------------------------------|
| HTTP + OpenAPI + DTOs           | **`rest`**                           | New, intentional Workbench-replacement surface |
| Adaptor interface               | **`rest`**                           | Contract only — **no** sitemanage dependency   |
| Adaptor impl                    | **`sitemanage` apibridge**           | Thin map to design/system call sites           |
| Domain truth for design objects | **webservices design APIs + system** | Same stack Workbench trusted                   |

### DO

1. Design the **REST contract** for the FR (list/detail/save/lock gaps explicit).
2. Use **SOAP / `IPS*DesignWs` method lists** as the reference for operations, locks, and failure modes.
3. Implement adaptors that call those design/system APIs when they exist (see audit matrix).
4. Keep sitemanage as **glue**, not a second design product.
5. Document `designGaps[]` when REST is thinner than Workbench. Prefer structured
   `{ code, message }` objects on detail DTOs (REST-GAPS-01: ContentType / Template / Slot
   first); free-text string arrays remain only on unmigrated peers. Catalog-level gaps
   belong on **detail** only (omit identical arrays on list rows - REST-GAPS-02); SPA
   may use constants when the wire omits them.

### DO NOT

1. **Lazy-wire** an existing sitemanage/CM1 endpoint into Developer because it “looks REST.”
2. Invent a **parallel domain stack** (new DAO / random managers) that Workbench never used for that design object **when** a design WS already owns it.
3. Put design-object business logic only in the SPA or only in rest without a clear system/design backend.
4. Depend **rest → sitemanage** (reactor cycle).

### Not every surface is design-WS

Some catalogs have **no** SOAP design twin (e.g. CE control managers, extension registry, server config files). Those are **ALT** paths: still **clean REST + thin adaptor**, backend = the real system owner, documented in the audit — not “use a random sitemanage REST.”

---

## 2. Test environments: **dev mode** vs **QA mode**

Two supported modes. Agents must know which they are in. **Developers/agents do not invent one-off “copy jars by hand forever” workflows** as the product process — they use these modes; **automation owns packaging and full installs**.

### Dev mode (fast iteration)

**Purpose:** day-to-day feature + Playwright development on a real CMS tree.

|     Piece      |                                                          Expectation                                                          |
|----------------|-------------------------------------------------------------------------------------------------------------------------------|
| CMS            | **Local install on the developer machine** (e.g. `C:\Installs\…`, `/opt/Percussion`)                                          |
| Docker         | **Binds/mounts that install** (or otherwise uses that tree) — not a throwaway empty container as the only copy of the product |
| Code changes   | Build → **copy artifacts into the install webapp** (hot deploy)                                                               |
| Server restart | **Not required** for typical JS/CSS/JSP (and other hot-copy paths); see WebUI / perc-qa-automation hot-deploy tables          |
| Tests          | Playwright against `DEV_PERCUSSION_INSTALL` / discovered URL (e.g. `localhost:9992`)                                          |
| Loop           | edit → build/copy → **re-run test** (cache-buster on SPA URLs when needed)                                                    |

**Agent rules (dev mode):**

1. Set `DEV_PERCUSSION_INSTALL` (or rely on project `.env`); never hardcode another machine’s path in committed files.
2. Prefer **hot copy** over full reinstall for UI/rest jar iteration when docs allow.
3. **Do not** treat “I didn’t manually redeploy” as an acceptable reason to skip Playwright for a screen change — use the install + hot copy path.
4. Full reinstall of a local install is **ops/automation**, not the default every PR.

### QA mode (contained pass/fail)

**Purpose:** clean, reproducible gate — “does this revision work?”

|      Piece      |                                    Expectation                                    |
|-----------------|-----------------------------------------------------------------------------------|
| CMS             | **Fully contained in Docker** (image/stack owns the install)                      |
| Host install    | Not required for the test run                                                     |
| Code under test | Built into the image / stack under test (or the pipeline’s defined artifact path) |
| Tests           | Playwright (or suite) runs **against that stack only**                            |
| Outcome         | **Pass or fail** — no “works on my July-29 folder” caveat                         |

**Agent rules (QA mode):**

1. Do not assume a host bind mount or `C:\Installs\…`.
2. Do not ask the developer to copy jars into a personal install to “make QA green.”
3. Failures are **product or pipeline** defects; file issues, don’t invent local-only workarounds as the fix.

#### H2 Docker one-shot (agents / operators) — up → health → down

Productized entrypoint on `docker/scripts/perc-devctl.py` (cross-platform Python; no shell required). Implements **#1827** slice 1 / **#1927**: CMS on **H2 in Docker**, published URL, no host install.

**Shipped: published site + DTS cell (#6237).** `qa-up --with-dts` brings up CMS (H2) + DTS (Tomcat) from a single command; `qa-health` gates both (`--with-dts` fails fast when the DTS cell is absent; without the flag a running DTS cell is still gated via auto-detect); `qa-down` removes both (DTS best-effort — a missing DTS container is a no-op skip, so the CMS-only default path stays green). Spec + slice plan: `specs/2402-qa-dts-publish/`.

**Shipped: OpenLDAP directory fixture (#9026).** `qa-up --with-openldap` adds an unprivileged stock `osixia/openldap:1.5.0` sidecar on `perc-matrix-net` seeded from `docker/openldap/seed.ldif`; `qa-health --with-openldap` gates its Docker health plus manager bind/search; `qa-down` removes it best-effort. Compose profile `openldap` (`docker compose --profile openldap up -d openldap`) exposes the same fixture. Banner tokens: `QA_LDAP_HOST_PORT=` / `LDAP_URL=` / `LDAP_CONTAINER_URL=` / `LDAP_CONTAINER:` / `LDAP_BASE_DN=` / `LDAP_ADMIN_DN=`. Playwright surface: `modules/perc-qa-automation/frontend/tests/ldap-openldap-integration.spec.js` (`@ldap` `@openldap`), skips cleanly without LDAP env. Fixture credentials and startup live in `modules/perc-qa-automation/README.md` → **OpenLDAP directory fixture (#9026)**.

**Shipped: CMS-cell LDAP wiring (#9059).** `perc-devctl.py qa-ldap-configure` (after `qa-up --with-openldap`) points one suffix-scoped CMS cell at the sidecar: upserts `DirectoryServices` + the `DirectorySet` directory set the external-user endpoints resolve, a `DirectoryConn` login provider, and group provider into `rxconfig/Server/config.xml` (in-cell backup `config.xml.bak-qa-ldap`), rewrites in-cell `perc-secured-sections.properties` copies that exist, and restarts Jetty in-cell detached. Banner token `QA_LDAP_CMS_CONFIGURED=1` gates the live spec `modules/perc-qa-automation/frontend/tests/ldap-cms-cell-integration.spec.js` (`@ldap-cms`), which asserts real status `ENABLED` / find / import / directory-user login for the seeded `qa.ldap.user`. Workflow details: `modules/perc-qa-automation/README.md` → **Live CMS-cell LDAP wiring (#9059)**.

The endpoint banner additionally prints the DTS cell contract — `QA_DTS_HOST_PORT=` / `DTS_URL=` / `PUBLISHED_SITE_URL=` / `PUBLISHED_CATEGORY_URL=` — resolved at runtime (env `DTS_HOST_PORT` / `DTS_PORT`, else `docker port` on `perc-matrix-dts-h2`, else last `qa-up` log, else preferred `9983` when free). **Never hardcode ports** in committed files; without `--with-dts` the banner is byte-identical to the CMS-only default path (no default-behavior regression).

`qa-up --with-dts` also publishes the in-cell DTS Tomcat HTTPS port (`QA_DTS_HTTPS_HOST_PORT=` / `DTS_HTTPS_URL=https://127.0.0.1:<port>`, #6375) — resolved at runtime (env `DTS_HTTPS_HOST_PORT` / `DTS_HTTPS_PORT`, else preferred `8443` when free, else freeport). The shipped extractor `web.xml` marks the seed paths CONFIDENTIAL, so plain-HTTP seeds 302 to the unpublished HTTPS port; host-side seeds must use this HTTPS origin (cell TLS identity is shipped/self-signed — allow the untrusted chain). The banner additionally prints the seed-provisioning guidance (`DTS_DELIVERY_AUTH=… qa-seed-widget-fixtures --delivery-password …`); the credential itself is never printed.

`python docker/scripts/perc-devctl.py qa-publish-fixture` (#6243) stages the fixture published site and deploys it into the in-cell DTS Tomcat webapps as the `published` context (publish-time `web_resources` tree copied from the CMS cell), then prints the repointed `PUBLISHED_SITE_URL` / `PUBLISHED_CATEGORY_URL` contract for Playwright. Until it runs, the banner category URL is the DTS origin-root placeholder.

Per-service DTS logs (#6376): each service WAR bundles its own Log4j provider and writes `${catalina.base}/logs/<service>.log` in the cell, so a service ERROR (e.g. the `PSUncaughtError` line raised to ERROR in #6343) is retrievable from a stable in-cell path without tailing stdout. The banner prints the retrieval contract alongside the URLs — `DTS_LOGS=docker exec perc-matrix-dts-h2 ls /opt/Percussion/Deployment/Server/logs` plus `DTS_LOG_FILES=comments.log feeds.log forms.log membership.log metadata.log polls.log`. `log4j-web` is deliberately *not* packaged: 2.x registers only a `javax.servlet` initializer, inert on the Tomcat 11 (Jakarta) runtime; the webapps self-initialize from their embedded `WEB-INF/classes/log4j2.xml` instead.

`python docker/scripts/perc-devctl.py qa-seed-widget-fixtures` (#6341, slice 8) provisions a known deliverymanager password into the cell `tomcat-users.xml`, PUTs the feed fixture descriptor plus two index rows over container-local HTTPS, and verifies the feed serves the entries from the host. The credential stays in this fixture step — specs assert the seeded feed with no auth. Run it after `qa-up --with-dts` (and `qa-publish-fixture` for the shell case) before the feed surface spec; the entries case skips by name when the fixture is absent.

The distribution build does not commit a `deliverymanager` (`ps_manager`) password (#8198): `delivery-tier-distribution/pom.xml` filters the Tomcat users template (`src/main/tomcat11/conf/tomcat-users.xml`) using the Maven property `dts.deliverymanager.password.digest` (or env `DTS_DELIVERY_PASSWORD_DIGEST`), which defaults empty. To bake a known credential into a locally built distribution for Cargo/Tomcat dev runs, compute the SHA-1 hex digest of the password you will present over HTTP BASIC and pass it when building (`cd deliverytiersuite/delivery-tier-suite/delivery-tier-distribution && DTS_DELIVERY_PASSWORD_DIGEST=<sha1-hex> ../../../mvnw clean package`, or `-Ddts.deliverymanager.password.digest=<sha1-hex>`), or leave it unset and run `qa-seed-widget-fixtures --delivery-password <secret>` against the cell (which digests and provisions it). The legacy jetty9x realm ships locked too (#8220): `src/main/resources/etc/dts-realm.properties` carries no `ps_manager` entry (fail-closed until an operator supplies their own realm via `config.home`), and the QA matrix helpers read `DTS_DELIVERY_USER` / `DTS_DELIVERY_PASSWORD` with no committed fallback — unprovisioned callers send empty credentials into the named skips.

Host-side self-seed specs (the metadata extractor seed block, #6375 / #6557) build on the same provisioning: run the seeder with an explicit `--delivery-password <secret>` (or `DTS_DELIVERY_PASSWORD`), then export `DTS_DELIVERY_USER` / `DTS_DELIVERY_PASSWORD` plus `DTS_HTTPS_URL` from the `qa-up --with-dts` banner and run the spec — the seed POSTs over the published HTTPS origin and the block goes green instead of skipping on `401/403/302`. Supported seed contract (server-symmetric, #6557): property values ride on `value`, never `stringvalue` (the live Jackson mapper drops `stringvalue` silently); entry DELETEs keep the page path's leading slash (`entry//qacell/…` — the single-slash form deletes nothing while answering 204). The metadata spec documents and follows this contract; a server-side `stringvalue` rebind remains the #6557 alternative.

Published surface specs (tags `@published` `@published-site` / `@category-tree` / `@category-expand`) skip cleanly — exit 0, named skips — without the env, and go green against the cell: `tests/published-site-smoke.spec.js` (2 tests: FancyTree `web_resources` serve, DynaTree stays gone) and `tests/published-category-tree-fancytree.spec.js` (3 tests: assets + init + collapsed-node expand, closing the #6189 render half). Per-widget DTS-service surfaces (poll, feed, metadata, form, comments) shipped in slice 4 (#6244, PR #6344 — 5 specs green against the cell) with the metadata `/get` 302 fixed in slice 6 (#6343, PR #6374 — `/get` 200 + non-empty proven live); the feed follow-on (#6341, PR #6493) added the entries assertion, and slice 8 (#6341, PR #6558) makes it assert for real — the cell-side seeder above replaces spec self-seeding, plus a feeds DTO deserialization fix (`PSFeedDescriptors` carries the concrete descriptor type; the Jackson 3 JAXB provider mapper dropped the interface content type). The epic stays open for the remaining children: #6375 (live-green proof of the HTTPS seed path this slice wires — cell publish + banner + spec contract shipped, fresh-cell green run still to record) and #6557 (server-side `stringvalue` rebind alternative; the documented `value` + double-slash contract ships here).

**Prereq (once per machine / after installer or sitemanage/WebUI SNAPSHOT changes):** rebuild the chain that feeds the installer. The matrix cell **bind-mounts** `modules/perc-distribution-tree/target/perc-distribution-tree.jar`; that jar unpacks **`WebUI/target/perc-web-ui-*.war`** into `Rhythmyx/WEB-INF/lib` (including `sitemanage-*.jar`). Packaging only `perc-distribution-tree` after a sitemanage-only install **does not** pick up a new sitemanage if the WebUI WAR is stale.

**Preferred driver (#2533):** use the portable `perc-devctl` / `qa_rebuild_chain.py` entry point instead of hand-typed `cd` + `mvnw` (wrong order and skipped WebUI were common agent failures). It runs repo-root `mvnw`/`mvnw.cmd` with `shell=False`, prints `PLANNED STEP:` / `RESULT:OK|FAIL` lines, and supports `--dry-run`.

```bash
# After sitemanage (or other Rhythmyx WEB-INF/lib) changes — full QA rebuild chain:
python docker/scripts/perc-devctl.py qa-rebuild-chain --skip-tests
# equivalent standalone:
# python docker/scripts/qa_rebuild_chain.py --skip-tests
# plan only: add --dry-run
```

Manual equivalent (same order the driver executes):

```bash
cd projects/sitemanage && ../../mvnw clean install   # or package if tests already green
cd ../../WebUI && ../mvnw package -DskipTests
# perc-distribution-tree merge-third-party-inventory --require-maven needs
# reactor-root target/generated-sources/license/THIRD-PARTY-MAVEN.txt (#4420).
# Do not pass -N — that only loads the empty root POM.
./mvnw license:aggregate-add-third-party
cd deliverytiersuite/delivery-tier-suite/secure-membership && ../../../mvnw package -DskipTests
cd ../../modules/perc-common-ui-bundle && ../../mvnw package -DskipTests
cd ../../deliverytiersuite/delivery-tier-suite/delivery-tier-distribution && ../../../mvnw package -DskipTests
cd ../../../modules/perc-openapi-webapp && ../../mvnw package -DskipTests
cd ../perc-distribution-tree && ../../mvnw clean package -DskipTests
# Windows: use mvnw.cmd and the same module order
```

If only installer packaging scripts/resources changed (no Java SNAPSHOT under the WAR):

```bash
python docker/scripts/perc-devctl.py qa-rebuild-chain --dist-only
# still generates the Maven license inventory when missing, then:
# manual: cd modules/perc-distribution-tree && ../../mvnw package -DskipTests
# Windows: cd modules\perc-distribution-tree && ..\..\mvnw.cmd package -DskipTests
```

When `qa-preflight --strict` reports `STALE:`, run `qa-rebuild-chain` (not dist-only) then re-check preflight before `qa-up`. Optional one-shot: `qa-rebuild-chain --skip-tests --then-qa-up`.

**Shared local-repo SNAPSHOT poisoning (#6709):** concurrent agent worktrees share one `~/.m2` by default — a `clean install` from a feature branch silently overwrites the `rest` / `sitemanage` `8.2.0-SNAPSHOT` jars every other QA cell boots from, and the victim cell then fails with Spring injection errors (`No qualifying bean`, `BeanDefinitionStoreException ... cannot be opened`) that look exactly like product defects. **Rule: never `clean install` a non-base branch into the shared repo** — build branches only in an isolated local repo, or rebuild the base branch into the shared repo before anyone else's `qa-up`. Provenance + runbook (local-repo resolution, per-worktree isolated repos, isolated-repo `~/.mavenrc` recipe, `SNAPSHOT provenance guard`): [docker/README.md](../../docker/README.md) → **Maven local repository resolution (#6709)** / **Per-worktree local repositories (#6739)** / **SNAPSHOT provenance guard (#6709)**.

**Post-cycle-fix smoke (#2423 / #2437):** after the rebuild chain, `qa-up` logs must show `ServletContextHandler] Started` for ROOT/Rhythmyx and **must not** contain `BeanCurrentlyInCreationException` / `Failed startup of context`. `qa-health` → `HTTP 200/302/401/403` on the **probe URL** is the operator gate before Playwright. The default probe URL is the matrix-recommended primary `/Rhythmyx/rest/mimetypes` (#2482; Spring-managed `MimeTypeResource.ping()` — returns 404 instead of 200 when the Rhythmyx Spring `ApplicationContext` is dead). Legacy `/Rhythmyx/login` is still accepted as a fallback but only proves Jetty is up, not Spring. Override with env `RHYTHMYX_HEALTH_PATH=…` (honored by `perc-devctl.py qa-health`, in-image `rhythmyx_healthcheck.py`, and any external orchestrator). Full matrix + capability analysis: [`../ai-generated/tasks/2482-readiness-signal/rhythmyx-readiness-probe-matrix.md`](../ai-generated/tasks/2482-readiness-signal/rhythmyx-readiness-probe-matrix.md).

**Lifecycle (always use this order for unattended QA):**

```bash
# 1) UP — silent install + start CMS on H2; waits until /Rhythmyx/login is ready
python docker/scripts/perc-devctl.py qa-up
# optional: --timeout-seconds 900  --skip-image-build
# Host port: QA_CMS_HOST_PORT / CMS_HOST_PORT env, else preferred 9993 when free, else freeport.
# qa-up prints QA_CMS_HOST_PORT=… and TEST_CMS_URL=http://127.0.0.1:<port>

# 2) HEALTH — re-check readiness (clear RESULT:FAIL + timeout if not ready).
#    Also fail-fast if docker logs show Rhythmyx ApplicationContext death
#    (Failed startup of context / BeanCurrentlyInCreationException) even when
#    Jetty HTTP still answers (#2462 / #2423). Do not treat port-up alone as ready.
python docker/scripts/perc-devctl.py qa-health
# Host port: env QA_CMS_HOST_PORT / CMS_HOST_PORT, else docker port on this
# shard's QA CMS cell (perc-matrix-cms-h2 + PERC_QA_CELL_SUFFIX when set, #6704),
# else last docker/logs/qa-up-*.log, else preferred 9993 when free (#4597).
# optional: --timeout-seconds 120  --interval-seconds 5
# DETAIL:rhythmyx_context_failed → cell unusable; inspect docker logs; do not run Playwright
#
# After ANY jar copy / Jetty restart in the cell: run qa-health AGAIN before Playwright.
# Do not invent a curl / Invoke-WebRequest / sleep loop on /Rhythmyx/login.
# Jetty can bind :9992 and answer 503 while ROOT failed (e.g. NoClassDefFoundError).
# Copy product SNAPSHOTs to webapps/Rhythmyx/WEB-INF/lib/ (not jetty/base/lib).
# If you copy sitemanage, also copy perc-system — --skip-image-build does not refresh it.
# After WebUI SPA changes **or** after jar-only hot-deploys of rest/sitemanage
# on a skip-image-build cell: copy the FULL generated cm/modern tree (stable
# perc-modern-ui.js entry + CSS + hashed developer chunks + any index.html),
# not only hashed files under assets/. Stale entry JS keeps the old
# import("./developer-<hash>.js") — object-storage and rss-atom options missing
# while csv/sql/http-json still render (#3893 / #3948).
#   python docker/scripts/perc-devctl.py qa-deploy-webui
# qa-rebuild-chain --then-qa-up implies this copy unless --skip-webui-deploy.
# Restart Jetty inside the cell. Do not `docker restart perc-matrix-cms-h2` (reinstalls).
# Docker Health.Status (in-image HEALTHCHECK, #2481) — orchestrators / docker ps:
#   docker inspect -f "{{.State.Health.Status}}" perc-matrix-cms-h2
#   healthy = login ready + no context-failure markers in cell Jetty logs
#   unhealthy = context failed and/or login not ready (same signal as qa-health fail-fast)
#   starting = still within HEALTHCHECK start_period (matrix install window)

# 3) Playwright against the stack only — no DEV_PERCUSSION_INSTALL
#    (#2064 env + #2065 golden smoke + #1929 surface filter)
#    Use the TEST_CMS_URL printed by qa-up (do not hardcode :9993 — multi-worktree freeport).
#    Auth helpers resolve: TEST_CMS_URL > QA_CMS_HOST_PORT/CMS_HOST_PORT > DEV_PERCUSSION_URL
#    > install discovery > fallback. Unit tests: npm run test:unit in perc-qa-automation/frontend.
#    Prefer path / --grep / tag filters (full suite is not the agent default).
#    cd modules/perc-qa-automation/frontend
#    TEST_CMS_URL=http://127.0.0.1:$QA_CMS_HOST_PORT  TEST_DB_TYPE=h2  TEST_PRODUCT=cms
#    ADMIN_USERNAME=Admin  ADMIN_PASSWORD=... (from qa-up output / docker exec — never commit)
#    # Golden unattended smoke (#2065): login + Content Explorer product screen
#    npm run test:golden
#    # or surface filter: npm run test:surface -- --path tests/golden-unattended-smoke.spec.js
#    # or: npm run test:surface -- --path tests/login.spec.js
#    # or: npx playwright test tests/login.spec.js --grep "Admin"
#    # or: npm run test:surface -- --tag golden
#    Failure artifacts: modules/perc-qa-automation/frontend/playwright-output/ (+ playwright-report/)
#    Attach conventions: docs/developer-module/playwright-failure-artifacts.md (#2066)

# 4) DOWN — destroy the cell; frees the published host port; no multi-GB orphans by default
python docker/scripts/perc-devctl.py qa-down
```

|  Output / constant   |                                  Value                                   |
|----------------------|--------------------------------------------------------------------------|
| Published base URL   | `TEST_CMS_URL` from `qa-up` (`http://127.0.0.1:<port>`)                  |
| Preferred baseline   | Host port `9993` when free and no env override                           |
| Env override         | `QA_CMS_HOST_PORT` or `CMS_HOST_PORT` (matrix docker `-p` uses the same) |
| Probe path           | `/Rhythmyx/rest/mimetypes` (default #2482; override via `RHYTHMYX_HEALTH_PATH`) |
| Container name       | `perc-matrix-cms-h2` (default; suffix-scoped per shard since #6704 — see below) |
| Admin user           | `Admin` (password from install generated passwords)                      |
| RESULT line contract | `RESULT:OK\|FAIL STEP:qa-up\|qa-health\|qa-down LOG:…`                   |
| Context fail-fast    | `DETAIL:rhythmyx_context_failed MATCH:…` when Jetty logs show dead Rhythmyx Spring context (#2462); helper `docker/scripts/rhythmyx_ready.py` |
| Docker Health.Status | `healthy` / `unhealthy` / `starting` via in-image `rhythmyx_healthcheck.py` (#2481); same markers as `rhythmyx_ready` |
| Probe URL matrix     | See [`../ai-generated/tasks/2482-readiness-signal/rhythmyx-readiness-probe-matrix.md`](../ai-generated/tasks/2482-readiness-signal/rhythmyx-readiness-probe-matrix.md) (#2482); `PROBE_URL_MATRIX` constant in `docker/scripts/rhythmyx_ready.py` |

**Tear-down policy:** `qa-down` runs `docker rm -f` on the QA cell. The install lives **inside** the container (no named multi-GB volume by default), so removing the container frees ports and disk. Prefer `qa-down` after every agent session; do not leave `perc-matrix-cms-h2` running overnight unless debugging.

**Dry-run (no docker):** `python docker/scripts/perc-devctl.py qa-up --dry-run` (and `qa-health` / `qa-down` likewise). Unit tests: `python -m pytest docker/scripts/test_perc_devctl.py -q`.

**Two-worktree concurrent freeport smoke (#2006):** when two agent worktrees share a host, published ports must not collide. Operator checklist + CI dry-run (no CMS install):

```bash
# Allocation-only (preferred → freeport → env override → tear-down)
python docker/scripts/freeport-concurrent-smoke.py
# Expect: RESULT:OK STEP:freeport-concurrent-smoke
```

Full tiers (CLI dry-run, live sequential `qa-up` / `up`, env override, tear-down port free): see [docker/README.md](../../docker/README.md) → **Two-worktree concurrent freeport smoke**. Shared helpers: `docker/scripts/perc_host_ports.py` (used by `perc-devctl` + `matrix-install-smoke`). Parent freeport epic [#2001](https://github.com/intersoftdatalabs-in/percussioncms/issues/2001); sibling residual [#2004](https://github.com/intersoftdatalabs-in/percussioncms/issues/2004).

**Parallel-shard cell isolation (#6704):** published ports were already freeport-scoped (#2005), but container names were one fixed global — one shard's `qa-up` `rm -f`'d the other's in-flight cell. Since #6704, `PERC_QA_CELL_SUFFIX` env (or `qa-up` / `qa-health` / `qa-down --cell-suffix`) scopes every QA cell name to `perc-matrix-<product>-<db>-<suffix>`; parallel shards must export distinct suffixes and keep the same suffix for the whole `qa-up` → `qa-health` → `qa-down` session. Unset keeps the legacy fixed names in this doc. Details + concurrent two-cell proof recipe: [docker/README.md](../../docker/README.md) → **QA cell name suffix (parallel shards)**. The Playwright auth helper also matches `TEST_CMS_URL`'s published port against running `perc-matrix-cms-h2*` cells when no suffix env is exported, so Editor/Contributor password reads still hit the suffixed cell (#8413).

Equivalent low-level harness (same cell): `python docker/scripts/matrix-install-smoke.py --product cms --db h2 --keep` then destroy with `docker rm -f perc-matrix-cms-h2`. Prefer `perc-devctl.py qa-*` for agents.

#### Playwright surface filter (PR surface under test) — #1827 slice 3 / #1929

Agents and operators validating a UI change must run a **subset** of specs for the surface under test — not the full Playwright suite by default.

|     Mechanism      | Native CLI (from `modules/perc-qa-automation/frontend`) |                       Helper / npm                        |
|--------------------|---------------------------------------------------------|-----------------------------------------------------------|
| Path               | `npx playwright test tests/login.spec.js`               | `npm run test:surface -- --path tests/login.spec.js`      |
| Title grep         | `npx playwright test --grep "Admin login"`              | `npm run test:surface -- --grep "Admin login"`            |
| Tag                | `npx playwright test --grep @smoke`                     | `npm run test:surface -- --tag smoke`                     |
| List only (no CMS) | `npx playwright test --list tests/login.spec.js`        | `npm run test:surface:list -- --path tests/login.spec.js` |

Env aliases: `SURFACE_PATH` / `SURFACE_PATHS`, `SURFACE_GREP`, `SURFACE_TAG`, `SURFACE_GREP_INVERT`.  
Arg builder (unit-tested, no live CMS): `frontend/tests/helpers/surface-filter.js` + `npm run test:unit`.  
Details: [perc-qa-automation/README.md](../../modules/perc-qa-automation/README.md) → **Surface filter**.

**Failure artifacts:** `modules/perc-qa-automation/frontend/playwright-output/` and `frontend/playwright-report/`. Attach conventions: [playwright-failure-artifacts.md](./playwright-failure-artifacts.md) (#2066) when present.

**Related slices:** Playwright env `TEST_CMS_URL` without host install → #1928 / #2064; golden smoke → #2065; optional CI job → #1930 (workflow + section below).

#### Agent instructions (rule files applied — #2073)

Root / module `AGENTS.md` and night-issue workflow rules encode this process (human-approved apply: **#2073**). Binding product process for unattended UI work:

1. **Do not blanket-skip Playwright** for a user-visible surface solely because `agent_safe_only` is true **when** the H2 QA path is available: `perc-devctl qa-up` → **`qa-health`** → `TEST_CMS_URL` → **surface-filtered** Playwright → `qa-down`. After hot-deploy, **`qa-health` again**. Never HTTP-poll login while `server.log` shows `Failed startup of context`.
2. Prefer **path / grep / tag** surface filters (`npm run test:surface` or native CLI). Do not run the full suite as the default overnight gate.
3. List-only checks (`--list` / `npm run test:surface:list`) verify the filter without a live CMS; live runs need `TEST_CMS_URL` from `qa-up` (freeport contract — never hardcode `:9993` alone).
4. Collect failure artifacts under `frontend/playwright-output/` (+ HTML report); attach per #2066 when that doc is present.
5. **Still skip** work that needs host install only, secrets, or multi-RDBMS matrix unless the issue explicitly opts into those.

**Rule files (source of truth for agents):**

| File | Content |
|------|---------|
| `modules/perc-qa-automation/AGENTS.md` | **QA mode surface filter** — `test:surface`, `TEST_CMS_URL` / `qa-up`, artifacts |
| Root `AGENTS.md` | Unattended path = H2 QA + surface filter (not permanent Playwright skip) |
| `.grok/workflows/night-issue-prs.rhai` + README | `agent_safe_only`: host-install / secrets still skipped; **QA-mode surface Playwright** allowed |

**Failure artifacts (night-issue attach):** when Playwright fails in QA or dev mode, collect paths under `modules/perc-qa-automation/frontend` (`test-results/`, optional `playwright-report/`, screenshots) and attach them to the PR/issue using the conventions in [playwright-failure-artifacts.md](./playwright-failure-artifacts.md). CI artifact upload is wired in the optional workflow below (#1930).

#### Optional CI: `workflow_dispatch` + path-filtered wiring check (#1827 slice 4 / #1930)

Workflow file: [`.github/workflows/h2-qa-playwright.yml`](../../.github/workflows/h2-qa-playwright.yml)  
Name in Actions UI: **H2 QA Playwright (optional)**

|                     Trigger                      |                                                   What runs                                                    |                            Blocks merge?                             |
|--------------------------------------------------|----------------------------------------------------------------------------------------------------------------|----------------------------------------------------------------------|
| **`workflow_dispatch`** `mode=dry-run` (default) | Freeport smoke + `perc-devctl` qa-\* dry-run + `npm run test:unit` + surface **list/print**                    | No (manual only)                                                     |
| **`workflow_dispatch`** `mode=live`              | Package installer (unless `skip_package`) → `qa-up` → surface/golden Playwright → upload artifacts → `qa-down` | No (manual only)                                                     |
| **`pull_request`** path-filtered                 | Same as dry-run wiring only (no live CMS)                                                                      | **No** — must stay **non-required** unless product owners promote it |

**Path filters (PR):** changes under `modules/perc-qa-automation/**`, selected `docker/scripts/*` (perc-devctl / freeport / matrix), this doc + playwright artifact doc, and the workflow YAML itself. Unrelated monorepo PRs do **not** get this check.

**Hard bans for operators:**

1. Do **not** mark this workflow’s jobs as branch-protection **required** checks without an explicit product decision (parent non-goal: full Playwright suite on every PR).
2. Do **not** commit passwords. Live mode reads `ADMIN_PASSWORD` from `qa-up` stdout (masked in logs) or optional Actions secret `QA_ADMIN_PASSWORD`.
3. Do **not** hardcode host port `:9993` — use `TEST_CMS_URL` / `QA_CMS_HOST_PORT` from freeport/`qa-up`.

##### How to trigger (operators / agents)

```text
GitHub → Actions → "H2 QA Playwright (optional)" → Run workflow
  mode: dry-run | live
  surface_path: tests/login.spec.js   # default; override for PR surface
  surface_grep / surface_tag: optional filters
  skip_package: false                 # live only; true if installer already on runner
  qa_up_timeout_seconds: 900
```

CLI equivalent:

```bash
# Dry-run wiring (same idea as the PR path-filtered job)
gh workflow run "H2 QA Playwright (optional)" --ref main -f mode=dry-run

# Live H2 stack + Playwright (heavy: package + Docker)
gh workflow run "H2 QA Playwright (optional)" --ref main \
  -f mode=live \
  -f surface_path=tests/login.spec.js
```

##### Env contract (live job)

|                    Variable                     |                Source                 |            Notes            |
|-------------------------------------------------|---------------------------------------|-----------------------------|
| `TEST_CMS_URL`                                  | `qa-up` stdout                        | Prefer over hardcoded ports |
| `QA_CMS_HOST_PORT`                              | `qa-up` / freeport                    | Published host port         |
| `ADMIN_USERNAME`                                | fixed `Admin`                         | Documented QA default       |
| `ADMIN_PASSWORD`                                | `qa-up` or secret `QA_ADMIN_PASSWORD` | Never in YAML or git        |
| `TEST_DB_TYPE`                                  | `h2`                                  | QA cell                     |
| `TEST_PRODUCT`                                  | `cms`                                 | QA cell                     |
| `SURFACE_PATH` / `SURFACE_GREP` / `SURFACE_TAG` | workflow inputs                       | Surface filter (#1929)      |

##### Artifacts (download after a failed live run)

|    Artifact name pattern    |                                      Contents                                      |
|-----------------------------|------------------------------------------------------------------------------------|
| `playwright-h2-qa-<run_id>` | `test-results/` + `playwright-report/` under `modules/perc-qa-automation/frontend` |
| `h2-qa-stack-logs-<run_id>` | `docker/logs/` best-effort                                                         |

UI: Actions run → **Artifacts**. CLI: `gh run download <run-id> -n playwright-h2-qa-<run-id>`.  
Night-issue attach conventions (when not using GHA): [playwright-failure-artifacts.md](./playwright-failure-artifacts.md).

##### Dependencies / first green caveats

- **Installer package:** live mode runs `modules/perc-distribution-tree` `mvnw package -DskipTests` unless `skip_package=true`. This is the heavy step on free GHA runners (disk/time). Self-hosted or pre-baked installer + `skip_package` is supported.
- **Golden smoke (#2065):** `tests/golden-unattended-smoke.spec.js` (Admin login + Content Explorer shell). npm: `npm run test:golden`. Optional CI default may still use `tests/login.spec.js`; prefer the golden path for agent one-shot proof.
- **Docker:** live job needs Docker on the runner (`ubuntu-latest` provides it). Dry-run / PR path does **not**.

##### Windows-local parity (same product path, no GHA)

Agents and humans on Windows use the same commands as Linux; only path separators and the Maven wrapper differ:

```bat
REM From repo root (PowerShell / cmd)
cd modules\perc-distribution-tree
..\..\mvnw.cmd package -DskipTests
cd ..\..
python docker\scripts\perc-devctl.py qa-up
REM capture TEST_CMS_URL=… and ADMIN_PASSWORD=… from stdout (freeport — do not hardcode 9993)
cd modules\perc-qa-automation\frontend
set TEST_CMS_URL=http://127.0.0.1:%QA_CMS_HOST_PORT%
set ADMIN_USERNAME=Admin
set ADMIN_PASSWORD=<from-qa-up>
npm ci
npx playwright install chromium
REM Golden unattended smoke (#2065): login + Content Explorer product screen
npm run test:golden
REM Or surface path: npm run test:surface -- --path tests/golden-unattended-smoke.spec.js
REM Or login-only: npm run test:surface -- --path tests/login.spec.js -- --trace=retain-on-failure --screenshot=only-on-failure --reporter=line,html
cd ..\..\..
python docker\scripts\perc-devctl.py qa-down
```

Cross-link: [perc-qa-automation README](../../modules/perc-qa-automation/README.md) (surface filter + QA mode). Python entrypoint is portable (`python docker/scripts/perc-devctl.py`); do not invent shell-only wrappers as the only supported path.

### What is *not* a supported long-term process

- “Merged to `development` so the shared QA box should magically update” without **automation**.
- “Agents must remember to copy `rest.jar` and restart Jetty” as the primary workflow.
- Using **dev-mode local install drift** as the only CI signal for Workbench-replacement APIs.

**Automation (target):** pipelines (or `perc-devctl` / matrix scripts) own **build → package → install or image → start → Playwright**. Dev mode remains the fast loop; QA mode remains the contained gate.

---

## 3. Pointers for agents

|               Need                |                                       Doc                                        |
|-----------------------------------|----------------------------------------------------------------------------------|
| REST adaptor layout               | `rest/AGENTS.md`, `projects/sitemanage/AGENTS.md`                                |
| Which adaptors hit design WS      | `docs/ai-generated/tasks/developer-module-p0/adaptor-design-ws-audit.md`         |
| Playwright + hot copy             | `modules/perc-qa-automation/AGENTS.md`, `WebUI/AGENTS.md`                        |
| Playwright failure attach         | [playwright-failure-artifacts.md](./playwright-failure-artifacts.md)             |
| QA surface filter (path/grep/tag) | `modules/perc-qa-automation/README.md` → Surface filter; `npm run test:surface`  |
| Unattended H2 QA mode             | This file §2 (qa-up → surface filter → qa-down); epic #1827                      |
| Optional CI H2 QA + Playwright    | This file §2 → **Optional CI** (#1930); `.github/workflows/h2-qa-playwright.yml` |
| FR parity                         | `docs/developer-module/workbench-functional-inventory.md`                        |
| Progress tracker                  | GitHub **#1690** (post-P0); closed **#1622** was P0                              |

When adding a Workbench-replacement API or Playwright coverage, **read this file first** and state **dev mode** vs **QA mode** in the PR body.
