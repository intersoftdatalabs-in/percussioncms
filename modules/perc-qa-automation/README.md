# perc-qa-automation

This module provides QA automation testing capabilities for Percussion CMS using Playwright.

## Purpose

The `perc-qa-automation` module is used for authoring and executing automated browser-based tests against a running Percussion CMS instance. It enables QA engineers and developers to write end-to-end tests that verify the functionality of the CMS.

## Prerequisites

- A running Percussion CMS instance
- Maven 3.x
- Java 8+

## Configuration

Two modes share the same helpers (`frontend/tests/helpers/auth.js` +
`resolve-cms-env.js`). Full product rules:
[workbench-rest-and-qa-modes.md](../../docs/developer-module/workbench-rest-and-qa-modes.md).

|              Mode              |                           CMS target                            |            Host install?            |
|--------------------------------|-----------------------------------------------------------------|-------------------------------------|
| **QA mode** (agents / gate)    | `TEST_CMS_URL` from `perc-devctl qa-up` (or freeport host port) | **No**                              |
| **Dev mode** (human fast loop) | Local install + `DEV_PERCUSSION_*` auto-discovery               | Yes (optional if URL/passwords set) |

### Quick Start — QA mode (no host install)

```bash
# From repo root — bring up H2 Docker cell (prints TEST_CMS_URL + host port)
python docker/scripts/perc-devctl.py qa-up

# Playwright against the stack only — do not set DEV_PERCUSSION_INSTALL
# Prefer the printed TEST_CMS_URL (do not hardcode :9993 — freeport #2005/#2014).
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-or-docker-exec> \
  npm test -- tests/install.spec.js

# Tear down when done
python docker/scripts/perc-devctl.py qa-down
```

### Golden unattended smoke (#2065 / #1928 slice B)

**One** reference Playwright path for agents: Admin **login + modern Content Explorer**
(product screen). Env-only (`TEST_CMS_URL` + admin creds); **no** `DEV_PERCUSSION_INSTALL`.
Not the full suite.

**Prereq (once / after installer changes):** package the customer CMS assembly:

```bash
cd modules/perc-distribution-tree && ../../mvnw package -DskipTests
# Windows: cd modules\perc-distribution-tree && ..\..\mvnw.cmd package -DskipTests
```

**Unix (bash) one-shot** from repo root:

```bash
python docker/scripts/perc-devctl.py qa-up
# Capture TEST_CMS_URL=… QA_CMS_HOST_PORT=… ADMIN_PASSWORD=… from stdout (freeport).

cd modules/perc-qa-automation/frontend
npm ci
npx playwright install chromium

export TEST_CMS_URL="${TEST_CMS_URL:-http://127.0.0.1:${QA_CMS_HOST_PORT}}"
export ADMIN_USERNAME=Admin
export ADMIN_PASSWORD   # set from qa-up stdout — never commit
export TEST_DB_TYPE=h2
export TEST_PRODUCT=cms

npm run test:golden
# equivalent:
# npm run test:surface -- --path tests/golden-unattended-smoke.spec.js
# npx playwright test tests/golden-unattended-smoke.spec.js --grep @golden

# Optional extended set (#2490): golden + @folder-recycle multi-path (not full suite)
# npm run test:golden-extended
# npm run test:golden-extended:list   # no live CMS

cd ../../..
python docker/scripts/perc-devctl.py qa-down
```

**Windows (cmd) one-shot** from repo root:

```bat
python docker\scripts\perc-devctl.py qa-up
REM Capture TEST_CMS_URL / QA_CMS_HOST_PORT / ADMIN_PASSWORD from stdout (do not hardcode 9993)

cd modules\perc-qa-automation\frontend
call npm ci
call npx playwright install chromium

set TEST_CMS_URL=http://127.0.0.1:%QA_CMS_HOST_PORT%
set ADMIN_USERNAME=Admin
set ADMIN_PASSWORD=<from-qa-up>
set TEST_DB_TYPE=h2
set TEST_PRODUCT=cms

call npm run test:golden
REM Optional extended: call npm run test:golden-extended

cd ..\..\..
python docker\scripts\perc-devctl.py qa-down
```

| Item | Value |
|------|--------|
| Spec (baseline) | `frontend/tests/golden-unattended-smoke.spec.js` |
| npm (baseline) | `npm run test:golden` |
| Tags (baseline) | `@smoke` / `@golden` (also via `npm run test:surface -- --tag golden`) |
| Specs (extended) | baseline + `folder-recycle-smoke.spec.js` (`@folder-recycle`) + `profile-shell.spec.js` (`@profile`) |
| npm (extended) | `npm run test:golden-extended` / `npm run test:golden-extended:list` |
| Inventory helper | `frontend/tests/helpers/golden-unattended-smoke-set.js` (#2490 / #2498) |
| Failure artifacts | `modules/perc-qa-automation/frontend/playwright-output/` |
| HTML report | `modules/perc-qa-automation/frontend/playwright-report/` |
| Attach runbook | [playwright-failure-artifacts.md](../../docs/developer-module/playwright-failure-artifacts.md) |
| Stack lifecycle | [workbench-rest-and-qa-modes.md](../../docs/developer-module/workbench-rest-and-qa-modes.md) §2 |
| WebUI SPA hot-copy (#3893 / #3948) | `perc-devctl.py qa-deploy-webui` — full `cm/modern` tree (entry `perc-modern-ui.js` + hashed chunks), not only `assets/` hashes; required after jar-only rest/sitemanage copies so `object-storage` and `rss-atom` stay on the kind select |

#### Extended golden multi-path (`@folder-recycle` + `@profile`)

**Decision: include** `@folder-recycle` (#2490 / parent #2423) and `@profile`
(#2498 / parent #2374) in the **optional extended** golden/unattended multi-path
set — not in the minimal default and **not** the full Playwright suite.

| Tier | npm | Specs | When to use |
|------|-----|-------|-------------|
| **Baseline** (default) | `npm run test:golden` | `golden-unattended-smoke.spec.js` only | Fastest unattended login + Explorer gate |
| **Extended** | `npm run test:golden-extended` | baseline + `folder-recycle-smoke.spec.js` + `profile-shell.spec.js` | Overnight recycle REST + profile hub entry without full suite |

```bash
# List only (no live CMS) — proves surface wiring
cd modules/perc-qa-automation/frontend
npm run test:golden-extended:list
# or surface-filter form:
npm run test:surface:list -- --path tests/folder-recycle-smoke.spec.js
npm run test:surface:list -- --tag folder-recycle
npm run test:surface:list -- --path tests/profile-shell.spec.js
npm run test:surface:list -- --tag profile

# Live after qa-up
TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… npm run test:golden-extended
```

Canonical inventory (unit-tested lockstep with package.json):
`frontend/tests/helpers/golden-unattended-smoke-set.js`. Live H2 proof residual
for folder-recycle: #2488. Finder UI companion is separate
(#2489 / `@finder-recycle-restore`). Profile path-only residual was #2425;
this entry keeps `@profile` on the overnight extended matrix (#2498).

**Hard bans:** do not commit passwords; do not hardcode host port `:9993` as the only URL
(use freeport `TEST_CMS_URL` from `qa-up`). Do **not** replace `test:golden` with the
full suite; use path/tag/`test:golden-extended` only.

#### Static pins (`@static` — no live CMS, runs in PR CI) (#7133)

Many Playwright specs carry **static pins**: tests that `fs.readFileSync`
repo sources and assert on their contents (dual-ship mirrors, npm-bundle
references, TMX registrations, snippet defaults) with no live CMS. PR CI
(`.github/workflows/h2-qa-playwright.yml`, job **QA wiring**) runs them via

```bash
cd modules/perc-qa-automation/frontend
npm run test:surface -- --tag static
# raw Playwright form: npx playwright test --grep "@static"
```

Run it with a clean surface environment: `run-surface` merges `SURFACE_PATH`
/ `SURFACE_GREP` / `SURFACE_TAG` from the environment with the CLI tag, so an
inherited `SURFACE_PATH` (e.g. the CI wiring job's `tests/login.spec.js`
default) would scope the run to one file and find zero `@static` tests. PR CI
uses a dedicated step with no `SURFACE_*` env for exactly this reason.

**Convention (HARD):** a test that needs no live CMS must carry the `@static`
tag (alongside its surface tags) so PR CI executes it. Two flavors qualify:

| Flavor | Fixtures | Example |
|--------|----------|---------|
| Pure repo-source pin | none (`async () =>`) — `fs`/`path` reads + `expect` only | `editor-codemirror-bundle.spec.js` dual-ship/TMX pins |
| Hermetic render | `page` via `setContent` only — never `loginAs*`, never `BASE_URL`, never `page.goto(http…)` | `calendar-two-*-i18n.spec.js` snippet renders |

**Hard bans:** no `loginAs*` / `BASE_URL` / network navigation inside an
`@static` test; no file-level `test.skip` or `beforeEach` login gating the
file that would silently skip the tagged tests without a CMS (keep such
files' static coverage in `tests/unit/*.test.js`, which PR CI already runs
via `npm run test:unit`). When in doubt, run the tagged set with no CMS
before pushing — a skipped `@static` test is a defect, not coverage.

#### Stale matrix image — fail-fast on `--skip-image-build` (#2484)

`perc-devctl qa-up` waits on Docker `Health.Status=healthy` for the matrix
cell (#2481). After **any** jar copy or in-cell Jetty restart, run
`perc-devctl qa-health` again before Playwright. Do **not** poll
`/Rhythmyx/login`: Jetty can bind HTTP while ROOT failed (`Failed startup
of context` / `NoClassDefFoundError`). Copy product SNAPSHOTs to
`webapps/Rhythmyx/WEB-INF/lib/` (if `sitemanage` changed, also
`perc-system`). Do not `docker restart` the QA cell (reinstalls). When `qa-up --skip-image-build` reuses a cached
`percussion-matrix-cell:local` image whose `HEALTHCHECK` block is absent
(a pre-#2481 bake, or one built without the `rhythmyx_healthcheck.py`
script), the smoke would otherwise spin the full
`--probe-timeout` window (default 900 s) and then report a confusing
`docker_health_timeout health=none`.

The Python entrypoint now detects that condition up front: when
`--skip-image-build` is set, `qa-up` inspects the local image and emits
`RESULT:FAIL STEP:qa-up DETAIL:matrix_image_stale` with a one-line rebuild
hint before waiting on the smoke. Operators and agents should:

1. Drop `--skip-image-build` (default) — the smoke will rebuild the image
   from `docker/matrix/Dockerfile` automatically.
2. Or rebuild the matrix image directly (faster when only the
   `docker/scripts/*` health scripts changed):
   `docker build -t percussion-matrix-cell:local -f docker/matrix/Dockerfile docker/`
   (Windows: same command via PowerShell or `cmd /c`).

Full context: `docker/README.md` → *Docker `Health.Status` (in-image
HEALTHCHECK)* and `docs/developer-module/workbench-rest-and-qa-modes.md`
§ *H2 Docker one-shot*.

#### Service-lifecycle cell — systemd units + systemctl (#7324)

Container install testing installs the **systemd services in the
container** and drives test-instance lifecycle with `systemctl`, not
ad-hoc process launches. The harness (`perc-devctl qa-service-lifecycle`)
boots a systemd-as-PID-1 cell (`docker/matrix/Dockerfile.systemd`),
installs via the normal path, checks the shipped service layout
(`jetty/service/` for CMS; `Deployment/Server/` role script + unit
template for DTS), installs the native units
(`install-jetty-service.sh` / `DTSProductionService.sh` `install
--systemd`), asserts `systemctl enable/start/stop/restart/status` +
`journalctl -u` green, verifies `TimeoutStartSec=1800` via `systemctl
show -p TimeoutStartUSec` plus a controlled slow start past systemd's 90s
default, exercises `--initd` rejection (GH-1976 systemd-only), a seeded legacy
init.d-only → systemd migration on install, and uninstall + no-leftover check
before removing the cell. This is
the agent-runnable GH-1989 soak target (owner decision 2026-12-14);
bare-metal SELinux/AppArmor policy validation remains release validation.
No dependence on host systemd.

```bash
# From repo root
python docker/scripts/perc-devctl.py qa-service-lifecycle --product cms
python docker/scripts/perc-devctl.py qa-service-lifecycle --product dts
# --cell-suffix <shard> | --keep (debug) | --dry-run (plan only)
```

Unit tests (no Docker): `python docker/scripts/test_qa_service_lifecycle.py`.
Full contract: `docker/README.md` → *Service-lifecycle cell*.

### Explorer Sites/Assets tree + detail-list (#3575 / parent #3102)

H2 operator proof that **Sites** and **Assets** appear in `explorer-tree` on
`spa.jsp?entry=explorer` and a sample folder lists children in `detail-list`.
Does **not** soft-skip when H2 QA has sample sites (`TEST_DB_TYPE=h2` / demo-sites
default). Does **not** claim gap-matrix Present.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/explorer-sites-assets-tree-list.spec.js` |
| Helpers / unit | `frontend/tests/helpers/explorer-sites-assets-tree-list.js`, `tests/unit/explorer-sites-assets-tree-list.test.js` |
| Tags | `@explorer-sites-assets-tree-list` `@explorer` `@sites` `@smoke` |
| Soft skip | None when `TEST_DB_TYPE=h2` or REST lists Sites children; empty Sites on H2 is a hard fail |

```bash
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up> \
  TEST_DB_TYPE=h2 TEST_PRODUCT=cms \
  npm run test:surface -- --path tests/explorer-sites-assets-tree-list.spec.js
```

Peer: `explorer-sites-list-create` (list + Create Site). Parent operator issue #3102.

### Explorer Delete selected folder on product route (#3646 / parent #3102)

H2 operator proof that **Delete** on `spa.jsp?entry=explorer` (flag **off**,
not `rxFolderMutations=1`) recycles an empty disposable folder this test
created (`qa3646_*`) via pathmanagement `POST …/path/deleteFolder`
(HTTP 200) and refreshes tree/list. **No skip** when a Sites/Assets parent
exists. Never deletes shipped sample pages.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/explorer-delete-folder.spec.js` |
| Helpers / unit | `frontend/tests/helpers/explorer-delete-folder.js`, `tests/unit/explorer-delete-folder.test.js` |
| Tags | `@explorer-delete-folder` `@explorer` `@folder` `@smoke` |
| Soft skip | None when `/Assets` or `/Sites` exists; missing parent is a hard fail |

```bash
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up> \
  TEST_DB_TYPE=h2 TEST_PRODUCT=cms \
  npm run test:surface -- --path tests/explorer-delete-folder.spec.js
```

Peer: `explorer-create-folder` (product-route Create Folder). Parent #3102.

### Explorer Delete selected item on product route (#4602 / parent #4530)

H2 operator proof that **Delete** on `spa.jsp?entry=explorer` recycles a
disposable page/asset (`qa4602_*`) via public REST
`DELETE /rest/folders/item/{path}` (HTTP 200) with confirm, then the name
leaves the detail list. View-only users cannot delete. **No skip** when
`/Assets` exists.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/explorer-delete-item.spec.js` |
| Helpers / unit | `frontend/tests/helpers/explorer-delete-item.js`, `tests/unit/explorer-delete-item.test.js` |
| Tags | `@explorer-delete-item` `@explorer` `@item` `@smoke` |
| Soft skip | None when `/Assets` exists; missing parent is a hard fail |

```bash
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up> \
  TEST_DB_TYPE=h2 TEST_PRODUCT=cms \
  npm run test:surface -- --path tests/explorer-delete-item.spec.js
```

Peer: `explorer-delete-folder` (folder recycle). Parent #4530.

### Explorer RX folder mutations flag-on no-skip (#3654 / parent #3102)

H2 operator proof that **Create / Rename / Delete** on
`spa.jsp?entry=explorer&rxFolderMutations=1` go through content-explorer
folders REST (HTTP 200), refresh list+tree, and **do not** post
pathmanagement mutations. Product default stays **flag off** — this
surface is diagnostic only. **No skip** when the façade GET by-path is
200 on the QA image.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/explorer-rx-folder-mutations.spec.js` |
| Helpers / unit | `frontend/tests/helpers/explorer-rx-folder-mutations.js`, `tests/unit/explorer-rx-folder-mutations.test.js` |
| Tags | `@explorer-rx-folder-mutations` `@explorer` `@folder` `@smoke` |
| Soft skip | None when the content-explorer folders façade is on the image; missing façade is a hard fail |

```bash
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up> \
  TEST_DB_TYPE=h2 TEST_PRODUCT=cms \
  npm run test:surface -- --path tests/explorer-rx-folder-mutations.spec.js
```

Peer: `explorer-create-folder` / `explorer-rename-folder` / `explorer-delete-folder`
(product-route, flag **off**). Parent #3102.

### Explorer Move selected folder on product route (#3655 / parent #3102)

H2 operator proof that **Move** of a selected empty disposable folder on
`spa.jsp?entry=explorer` (no `rxFolderMutations=1`) posts
`POST …/pathmanagement/path/moveItem` HTTP 200 (`MoveFolderItem` wrap) and
the folder leaves the source tree/list and appears under the destination
without View → Refresh. Does **not** soft-skip when H2 QA has Sites/Assets.
Does **not** claim gap-matrix Present. Distinct from Copy (#3647) and
clipboard paste.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/explorer-move-folder.spec.js` |
| Helpers / unit | `frontend/tests/helpers/explorer-move-folder.js`, `tests/unit/explorer-move-folder.test.js` |
| Tags | `@explorer-move-folder` `@explorer` `@folder` `@smoke` |
| Soft skip | None when Assets or Sites parent exists; missing parent on H2 is a hard fail |

```bash
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up> \
  TEST_DB_TYPE=h2 TEST_PRODUCT=cms \
  npm run test:surface -- --path tests/explorer-move-folder.spec.js
```

Peer: `explorer-copy-folder` (product-route Copy folder). Parent #3102.

### Explorer copy the selected folder path (#4911 / parent #4530)

**Content → Copy folder path** writes the CMS path of the selected folder
(or the folder that contains the selected item) to the clipboard. Cancel and
clipboard failure leave the selection unchanged. Distinct from Copy URL and
from Copy folder (`POST /rest/folders/copy/folder`).

| Item | Value |
|------|--------|
| Spec | `frontend/tests/explorer-copy-folder-path.spec.js` |
| Helpers / unit | `frontend/tests/helpers/explorer-copy-folder-path.js`, `tests/unit/explorer-copy-folder-path.test.js` |
| Tags | `@explorer-copy-folder-path` `@explorer` `@folder` `@smoke` |

```bash
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up> \
  TEST_DB_TYPE=h2 TEST_PRODUCT=cms \
  npm run test:surface -- --path tests/explorer-copy-folder-path.spec.js
```

### Explorer copy the selected item id (#4989 / parent #4530)

**Content → Copy item id** writes the content id (GUID) of the selected page
or asset to the clipboard. No selection does not write the clipboard. A folder
is named and is not success. Clipboard failure is visible and does not change
the selection. Distinct from Copy folder path (#4911) and Copy URL.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/explorer-copy-item-guid.spec.js` |
| Helpers / unit | `frontend/tests/helpers/explorer-copy-item-guid.js`, `tests/unit/explorer-copy-item-guid.test.js` |
| Tags | `@explorer-copy-item-guid` `@explorer` `@smoke` |

```bash
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up> \
  TEST_DB_TYPE=h2 TEST_PRODUCT=cms \
  npm run test:surface -- --path tests/explorer-copy-item-guid.spec.js
```

### Explorer Copy selected folder on product route (#3647 / parent #3102)

H2 operator proof that **Copy** of a selected disposable folder on
`spa.jsp?entry=explorer` (no `rxFolderMutations=1`) posts
`POST /rest/folders/copy/folder` HTTP 200 and the copy appears in the
destination tree/list. Does **not** soft-skip when H2 QA has Sites/Assets.
Does **not** claim gap-matrix Present. Distinct from Subfolder Copy wizard
and clipboard paste. Distinct spec from rename/delete siblings (#3645/#3646).

| Item | Value |
|------|--------|
| Spec | `frontend/tests/explorer-copy-folder.spec.js` |
| Helpers / unit | `frontend/tests/helpers/explorer-copy-folder.js`, `tests/unit/explorer-copy-folder.test.js` |
| Tags | `@explorer-copy-folder` `@explorer` `@folder` `@smoke` |
| Soft skip | None when Assets or Sites parent exists; missing parent on H2 is a hard fail |

```bash
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up> \
  TEST_DB_TYPE=h2 TEST_PRODUCT=cms \
  npm run test:surface -- --path tests/explorer-copy-folder.spec.js
```

### Explorer Copy selected item (non-folder) on product route (#3656 / parent #3102)

H2 operator proof that **Copy** of a selected disposable **item** (page/file/asset,
not a folder) on `spa.jsp?entry=explorer` (no `rxFolderMutations=1`) posts
`POST /rest/folders/copy/item` HTTP 200 and the copy appears in the
destination list without View→Refresh. Does **not** POST `/folders/copy/folder`.
Does **not** copy golden sample pages — seeds a disposable asset under Assets.
Does **not** soft-skip when H2 QA has Assets. Distinct from folder Copy (#3647).

| Item | Value |
|------|--------|
| Spec | `frontend/tests/explorer-copy-item.spec.js` |
| Helpers / unit | `frontend/tests/helpers/explorer-copy-item.js`, `tests/unit/explorer-copy-item.test.js` |
| Tags | `@explorer-copy-item` `@explorer` `@item` `@smoke` |
| Soft skip | None when Assets parent exists; missing parent on H2 is a hard fail |

```bash
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up> \
  TEST_DB_TYPE=h2 TEST_PRODUCT=cms \
  npm run test:surface -- --path tests/explorer-copy-item.spec.js
```

Peer: `explorer-copy-folder` (product-route Copy folder). Parent #3102.

### Explorer paste clipboard into destination (#4638 / parent #4530)

H2 operator proof that **Clipboard → Paste** on `spa.jsp?entry=explorer`
posts `POST /rest/folders/copy/item` (or copy/folder) into the **selected
destination folder**, not back onto the source path.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/explorer-paste-clipboard.spec.js` |
| Helpers / unit | `frontend/tests/helpers/explorer-paste-clipboard.js`, `tests/unit/explorer-paste-clipboard.test.js` |
| Tags | `@explorer-paste-clipboard` `@explorer` `@item` `@smoke` |

```bash
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up> \
  TEST_DB_TYPE=h2 TEST_PRODUCT=cms \
  npm run test:surface -- --path tests/explorer-paste-clipboard.spec.js
```

### Explorer New-item type picker live (#3628 / parent #3102)

H2 operator proof that **New Item** on `spa.jsp?entry=explorer` opens the
**Choose a content type** picker against the live catalog (no stub of
`GET /actions/find` or `POST /itemmanagement/item/create`). Select a
Sites/Assets folder that exposes New, pick a real type, create HTTP 200
(or documented empty-success 201/204). Does **not** skip when New is
present. Does **not** request leftover Data Flow CE HTML. Does **not**
claim gap-matrix Present.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/explorer-new-item-type-picker.spec.js` |
| Helpers / unit | `frontend/tests/helpers/explorer-new-item-type-picker.js`, `tests/unit/explorer-new-item-type-picker.test.js` |
| Tags | `@explorer-new-item` `@explorer` |
| Soft skip | None when the folder exposes New; missing host or empty picker is a hard fail |

```bash
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up> \
  TEST_DB_TYPE=h2 TEST_PRODUCT=cms \
  npm run test:surface -- --path tests/explorer-new-item-type-picker.spec.js
```

Peer: `explorer-content-editor` (template picker / leftover CE HTML). Parent #3102.

### Explorer Workflow transition perform (#3668 / #3639 / parent #2732)

H2 operator proof that selecting a **content item** on `spa.jsp?entry=explorer`
shows `action-toolbar-group-workflow` and an invokable `workflow-transition:*`
control that returns **HTTP 200** (including **Expire** when listed). **Folders**
must not show Workflow transitions. Does **not** fixture-skip when REST lists a
page, or on `TEST_DB_TYPE=h2`. Does **not** treat HTTP 500 as an honest reject.
Does **not** steal human QA #2743.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/explorer-workflow-transitions.spec.js` |
| Helpers / unit | `frontend/tests/helpers/explorer-workflow-transitions.js`, `tests/unit/explorer-workflow-transitions.test.js` |
| Tags | `@explorer-workflow` `@workflow` `@smoke` |
| Soft skip | None on H2 / when REST lists an eligible item; empty Sites/Pages on H2 is a hard fail |

```bash
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up> \
  TEST_DB_TYPE=h2 TEST_PRODUCT=cms \
  npm run test:surface -- --path tests/explorer-workflow-transitions.spec.js
```

Peer: `explorer-preview-view` (Sites → Pages walk). Product: Hibernate
`PSTransitionsContext` first-row cursor (#3668) + `itemWorkflowApi` unwrap.
Parent operator issues #2732 / #2400. QA fail: #2743.

### Editor host workflow transitions (#4539 / parent #4532)

H2 operator proof that the React Content Editor (`spa.jsp?entry=editor`) lists
allowed itemmanagement transitions in **edit** mode, blocks comment-required
**Reject** until a comment is present, then calls `transitionWithComments`.
**View** mode stays read-only (no workflow chrome, no getTransitions).

| Item | Value |
|------|--------|
| Spec | `frontend/tests/editor-host-workflow-transitions.spec.js` |
| Helpers / unit | `frontend/tests/helpers/editor-host-workflow.js`, covered from `tests/unit/explorer-content-editor.test.js` |
| Tags | `@explorer-content-editor` `@editor` `@workflow` |

```bash
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up> \
  TEST_DB_TYPE=h2 TEST_PRODUCT=cms \
  npm run test:surface -- --path tests/editor-host-workflow-transitions.spec.js
```

Peer: `editor-rich-controls.spec.js`, `explorer-workflow-transitions.spec.js`.

### Editor host ad-hoc assignees (#5163 / parent #4532)

H2 proof that an edit-mode transition whose `getTransitions` payload lists the
trigger in `assigneeRequiredTriggers` asks for assignees. **Cancel**, and
**Run transition** with an empty list, do not call `transitionWithComments`.
Chosen names are sent as comma-separated `adhocAssignees`. A trigger that does
not require assignees still runs with the comment only unless names were added.
HTTP **400**, **403**, and **409** leave the state label unchanged.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/editor-host-workflow-assignees.spec.js` |
| Helpers | `frontend/tests/helpers/editor-host-workflow.js` |

```bash
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up> \
  TEST_DB_TYPE=h2 TEST_PRODUCT=cms \
  npm run test:surface -- --path tests/editor-host-workflow-assignees.spec.js
```

### Editor host save field values (#4645 / parent #4532)

H2 operator proof that **Edit** mode PUT dirty scalar fields through
`PUT /services/itemmanagement/item/fields/{id}` including the loaded
**revision**. HTTP **409** (stale revision) is shown on the host and is not
treated as success.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/editor-host-save-fields.spec.js` |
| Helpers | `frontend/tests/helpers/editor-host-save-fields.js` |
| Tags | `@explorer-content-editor` `@editor` `@save` |

```bash
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up> \
  TEST_DB_TYPE=h2 TEST_PRODUCT=cms \
  npm run test:surface -- --path tests/editor-host-save-fields.spec.js
```

### Editor host date / calendar fields (#4569 / parent #4532)

H2 operator proof that `sys_CalendarSimple` and datetime content-type controls
render native date / datetime-local widgets on `spa.jsp?entry=editor`, persist
through `PUT /services/itemmanagement/item/fields/{id}`, and stay read-only in
**View** mode. Saving a datetime-local value (#5092) persists
`yyyy-MM-dd HH:mm:ss` and a reload shows the same date and time. Cancel, a
required blank datetime, and HTTP 400/403/409 do not claim success.
Clearing a datetime that already has a time (#5122) writes a blank on **Save**
and a reload shows the picker empty. Close without Save, view mode, a required
blank, and HTTP 400/403/409 do not claim the field was cleared.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/editor-host-date-fields.spec.js` |
| Tags | `@explorer-content-editor` `@editor` |

```bash
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up> \
  TEST_DB_TYPE=h2 TEST_PRODUCT=cms \
  npm run test:surface -- --path tests/editor-host-date-fields.spec.js
```

### Editor host blank required datetime (#5253 / parent #4532)

H2 operator proof that a required datetime cannot be saved blank. **Clear date**
or emptying the picker, then **Save**, stays on the form and does not PUT.
Reopening the item still shows the previous date and time. **Close** then
**Cancel** does not write. A non-blank datetime still saves. Optional datetime
clear is covered by `editor-host-date-fields.spec.js` and is not changed here.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/editor-host-datetime-required-blank.spec.js` |
| Tags | `@explorer-content-editor` `@editor` |

```bash
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up> \
  TEST_DB_TYPE=h2 TEST_PRODUCT=cms \
  npm run test:surface -- --path tests/editor-host-datetime-required-blank.spec.js
```

### Editor host blank required yes-no (#5587 / parent #4532)

H2 operator proof that a required yes-no cannot be saved blank. **Clear yes-no**,
choosing **Select yes or no**, or a whitespace-only draft, then **Save**, stays
on the form and does not PUT. Reopening the item still shows the previous yes or
no. **Close** then **Cancel** does not write. A catalog **Yes** or **No** still
saves. Optional yes-no clear is out of scope.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/editor-host-yesno-required-blank.spec.js` |
| Tags | `@explorer-content-editor` `@editor` `@yesno` |

```bash
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up> \
  TEST_DB_TYPE=h2 TEST_PRODUCT=cms \
  npm run test:surface -- --path tests/editor-host-yesno-required-blank.spec.js
```

### Content creation matrix, all built-in types (#6239 / parent #6238)

H2 operator proof (US1, CMS-only cell) that every built-in content type can be
created end to end: New-item create in the React editor host, then save and
reopen with values round-tripped, plus a negative case per type (blank
required field shows a message and persists nothing). CMS REST APIs are
stubbed per type following the `assembly-*-field` / `editor-host-*` family;
the cell serves the SPA shell, login, and the live content-type catalog the
inventory check reads.

| Item | Value |
|------|--------|
| Matrix spec | `frontend/tests/content-create-matrix.spec.js` (54 types × 2 cases) |
| Inventory spec | `frontend/tests/content-create-inventory.spec.js` |
| Helpers | `frontend/tests/helpers/content-create-matrix.js` (pinned inventory + row builder + validator) |
| Contract | `contracts/results-matrix.schema.json` (+ `contracts/results-matrix.example.json`) |
| Unit | `frontend/tests/unit/content-create-matrix.test.js` (no live CMS) |
| Tags | `@content-create` `@explorer` + `@content-create-<type>` per type |

```bash
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up> \
  TEST_DB_TYPE=h2 TEST_PRODUCT=cms \
  npm run test:surface -- --path tests/content-create-matrix.spec.js
# Single type:
  npm run test:surface -- --path tests/content-create-matrix.spec.js --grep "percPage:"
# Inventory (live catalog cross-check + row validation):
  npm run test:surface -- --path tests/content-create-inventory.spec.js
# No live CMS:
  npm run test:unit
```

Provisioning-aware skip contract (#6615, mirrors the US3 matrices):
`beforeEach` in both specs probes `GET <BASE_URL>/Rhythmyx/login` once per
worker before `loginAsAdmin`. An unprovisioned or unreachable CMS-only cell
skips every case by name (`content-create: no CMS-only cell liveness answer
at …; bring up the cell with perc-devctl qa-up … (parent #6238)`) instead
of failing 108 logins — a cell-less run exits 0 with a schema-valid
all-skip `content-create-matrix.json`. Failure assertions are
self-diagnosing: they name the received create count, the received
type/folder, the field-PUT counts/URLs, and the entry behind every quiet
(pageerror/console) failure, so a red case explains itself without a
rerun.

The inventory (`BUILT_IN_TYPES`) is closed: the inventory spec fails when a
pinned type is missing from the live catalog and when the catalog contains a
creatable type that is neither pinned nor listed in `SYSTEM_EXCLUSIONS`
(`Folder`, `PSWidgetProperties`, `percPageTemplate`, plus the shipped-but-uninstalled
`percRedirect` and `percSimpleAutoList`, #7650). Each full matrix run
validates all 54 rows against the schema and writes
`frontend/test-results/content-create-matrix.json` (gitignored). To add a
type shipped by the CMS later: append one entry to `BUILT_IN_TYPES` (the
matrix spec picks it up automatically, two cases, no other edits).

### Published widget static-render matrix (#6240 / parent #6238)

US2 operator proof that every shipped widget type renders its expected static
output on a published site: one static case per widget asserting the
template's published hook (body marker, `<head>` marker for meta/link
widgets, non-empty visible text for passthrough content widgets) with zero
missing resources. Widgets backed by a DTS service assert their static shell
here; service interaction is US3 (#6241). The collapsible category-list
expand case lives in `published-category-tree-fancytree.spec.js` (closes the
#6189 render half alongside #6236).

| Item | Value |
|------|--------|
| Matrix spec | `frontend/tests/published-widget-matrix.spec.js` (44 widgets × 1 case) |
| Expand spec | `frontend/tests/published-category-tree-fancytree.spec.js` (assets + init + expand) |
| Helpers | `frontend/tests/helpers/published-widget-matrix.js` (pinned inventory + row builder + validator) |
| Contract | `contracts/results-matrix.schema.json` (`published-widget-matrix` suite, `published-site` cell, `staticRender` case; + `contracts/results-matrix-widget.example.json`) |
| Unit | `frontend/tests/unit/published-widget-matrix.test.js` (no live CMS, no published site) |
| Tags | `@published` `@published-widget` + `@widget-<name>` per widget; `@category-tree` `@category-expand` on expand |

```bash
cd modules/perc-qa-automation/frontend
# Green path: stage the in-cell published site + widget fixture pages,
# then run the matrix against the printed contract:
python ../../docker/scripts/perc-devctl.py qa-up --with-dts
python ../../docker/scripts/perc-devctl.py qa-publish-fixture
# → PUBLISHED_SITE_URL=http://127.0.0.1:<dts-port>
# → PUBLISHED_CATEGORY_URL=http://127.0.0.1:<dts-port>/category.html
PUBLISHED_SITE_URL=<printed> PUBLISHED_CATEGORY_URL=<printed> \
  npm run test:surface -- --path tests/published-widget-matrix.spec.js
# Single widget (percCategoryList prefers PUBLISHED_CATEGORY_URL when set):
  npm run test:surface -- --path tests/published-widget-matrix.spec.js --grep percCategoryList
# Category expand (named skip without PUBLISHED_CATEGORY_URL):
  npm run test:surface -- --path tests/published-category-tree-fancytree.spec.js
# No published site (skip contract proven, exit 0):
  npm run test:surface -- --path tests/published-widget-matrix.spec.js
# No live CMS:
  npm run test:unit
```

The inventory (`WIDGETS`) is closed: the unit test fails when a shipped
`widgets/<Name>/templates` directory is neither pinned nor listed in
`WIDGET_EXCLUSIONS` (`PSWidget_TestProperties`, `percJQueryWidget`,
`percJQueryUIWidget`) and when a pinned widget has no shipped template. Each
full matrix run validates all 44 rows against the schema and writes
`frontend/test-results/published-widget-matrix.json` (gitignored). Fixture
contract: one page per widget at `/widgets/<WidgetName>.html` on the
published origin, staged by `docker/scripts/qa_publish_fixture.py`
(`perc-devctl qa-publish-fixture`); `percCategoryList` additionally honors
`PUBLISHED_CATEGORY_URL`. To add a widget shipped by the CMS later: append
one entry to `WIDGETS` (the matrix spec picks it up automatically, no other
edits) **and** the matching `(name, label, kind, marker)` row to
`WIDGET_FIXTURES` in `qa_publish_fixture.py` (the fixture drift-guard test
fails until both lists agree).

### Apache httpd frontend cell (#7323, unblocks #7233 / #7164)

`qa-up --with-apache` (implies `--with-dts`) adds a stock `httpd:2.4`
sidecar on the cell network that terminates ports 80/443, serves the
published fixture static tree directly, and reverse-proxies every DTS
dynamic service context to the Tomcat cell — the documented DTS
frontend pattern. Cell topology:

| Item | Value |
|------|--------|
| Sidecar | `perc-matrix-apache-h2[-suffix]` on `perc-matrix-net` (stock `httpd:2.4`, no image build) |
| Vhost conf | `docker/apache/qa-apache-vhost.conf` (mounted read-only; backend/hostname via container env) |
| Hostname | `qa-published.percussion.local` (`QA_APACHE_HOSTNAME` to override; `ServerAlias` also covers `localhost`/`127.0.0.1`) |
| Ports | container 80/443 → host freeport-mapped (preferred 80/443 when free; `QA_APACHE_HTTP_PORT` / `QA_APACHE_HTTPS_PORT` to pin) |
| TLS | throwaway mkcert test CA + server cert (SANs: hostname, `127.0.0.1`, `localhost`, `::1`) in `docker/logs/qa-apache-certs[-suffix]/` (gitignored); needs a `mkcert` binary on the QA host (`MKCERT_BIN` env wins over `PATH`; `mkcert -install` is deliberately NOT run) |
| Surface spec | `frontend/tests/apache-frontend-smoke.spec.js` (tags `@apache` `@apache-frontend`) |

```bash
# From repo root — full frontend cell (CMS + DTS + fixture + Apache):
python docker/scripts/perc-devctl.py qa-up --with-apache
# → APACHE_URL=http://127.0.0.1:<http-port>
# → APACHE_HTTPS_URL=https://127.0.0.1:<https-port>
# → APACHE_HOSTNAME=qa-published.percussion.local
# → APACHE_CA_PEM=<certs-dir>/rootCA.pem
python docker/scripts/perc-devctl.py qa-health --with-apache
# → RESULT:OK carries APACHE_HTTP / APACHE_HTTPS / APACHE_PROXY tokens

cd modules/perc-qa-automation/frontend
# Green path over HTTPS through the vhost (zero console errors):
APACHE_HTTPS_URL=<printed> APACHE_HTTP_URL=<printed> \
  npm run test:surface -- --path tests/apache-frontend-smoke.spec.js
# No Apache sidecar (skip contract proven, exit 0):
  npm run test:surface -- --path tests/apache-frontend-smoke.spec.js
python ../../docker/scripts/perc-devctl.py qa-down
```

Trust steps: `qa-health` verifies the genuine mkcert chain with
`curl --cacert $APACHE_CA_PEM` (no blind TLS bypass in the gate);
Playwright browser profiles allow the untrusted test-CA chain via
`ignoreHTTPSErrors` (same precedent as the shipped DTS HTTPS flow —
throwaway profiles cannot consume host CA installs deterministically).
For `curl` from a shell: `curl --cacert $APACHE_CA_PEM
https://127.0.0.1:<https-port>/`. For hostname-URL access
(`https://qa-published.percussion.local:<port>/`), map the name to
`127.0.0.1` in the host `/etc/hosts`; the IP-based banner URLs need no
host edits (IP SANs on the cert).

### OpenLDAP directory fixture (#9026)

`qa-up --with-openldap` adds a stock `osixia/openldap:1.5.0` sidecar on
`perc-matrix-net` seeded from `docker/openldap/seed.ldif` (deterministic
base DN, manager, users, and groups) so LDAP configuration, bind/search,
user lookup, and auth flows can be verified against a real directory
server. The container is unprivileged (no `--privileged`, host
namespaces, devices, or `/dev` / `/sys/fs/cgroup` mounts). Compose
profile alternative: `docker compose --profile openldap up -d openldap`
(service `openldap`, container `percussion-openldap`, host port
`QA_LDAP_HOST_PORT` default `1389`).

| Item | Value |
|------|-------|
| Sidecar | `perc-matrix-openldap-h2[-suffix]` on `perc-matrix-net` (stock image, no image build); compose service `openldap` (`container_name: percussion-openldap`, profile `openldap`) |
| Seed LDIF | `docker/openldap/seed.ldif` (bind-mounted read-only under bootstrap `custom/`; `--copy-service`) |
| Base / manager | `dc=percussion,dc=local` / `cn=admin,dc=percussion,dc=local` / `qa-ldap-admin-pass` (test-only fixture; `QA_LDAP_ADMIN_PASSWORD` overrides the sidecar manager password) |
| Seed users / groups | `uid=qa.ldap.user` (`qa-ldap-user-pass`) and `uid=qa.ldap.editor` (`qa-ldap-editor-pass`) under `ou=users`; `cn=qa-ldap-users` (both users) and `cn=qa-ldap-admins` (`qa.ldap.user`) under `ou=groups` |
| Port | container 389 → host freeport (preferred 1389 when free; `QA_LDAP_HOST_PORT` pins) |
| Banner | `QA_LDAP_HOST_PORT=`, `LDAP_URL=`, `LDAP_CONTAINER_URL=ldap://<container>:389`, `LDAP_CONTAINER:`, `LDAP_BASE_DN=`, `LDAP_ADMIN_DN=`, `LDAP_SEED_USER_DN=`, `LDAP_SEED_LDIF=` |
| Playwright spec | `frontend/tests/ldap-openldap-integration.spec.js` (tags `@ldap` `@openldap` `@ldap-integration`) |

```bash
# Sidecar with the QA cell:
python docker/scripts/perc-devctl.py qa-up --with-openldap
# → QA_LDAP_HOST_PORT=<port> LDAP_URL=ldap://127.0.0.1:<port>
# → LDAP_CONTAINER:perc-matrix-openldap-h2

# Compose profile alternative (no QA cell):
docker compose --profile openldap up -d openldap
# Then set QA_LDAP_CONTAINER=percussion-openldap QA_LDAP_HOST_PORT=1389

cd modules/perc-qa-automation/frontend
QA_LDAP_HOST_PORT=<port> \
  npm run test:surface -- --path tests/ldap-openldap-integration.spec.js
python ../../docker/scripts/perc-devctl.py qa-down
```

The spec runs real `ldapsearch` / `ldapwhoami` bind/search/auth probes
inside the sidecar and a peer-container network probe, with no route
stubs (complementing the mocked dialog contract in
`admin-ldap-import.spec.js`, #8679). It skips cleanly by name when no
`QA_LDAP_HOST_PORT` / `LDAP_URL` / `QA_LDAP_CONTAINER` env is present or
the sidecar container is not running, so CMS-only QA cells and non-LDAP
suites are unaffected. `qa-health --with-openldap` gates the sidecar
(health + bind/search), and `qa-down` removes it best-effort.

#### Live CMS-cell LDAP wiring (#9059)

The sidecar alone does not configure the CMS cell: directory status
stays `DISABLED` until the cell's server config names a directory.
After `qa-up --with-openldap`, run the suffix-scoped configure helper
(which upserts the `DirectoryServices` / `DirectorySet` server config
in `rxconfig/Server/config.xml`, rewrites the in-cell
`perc-secured-sections.properties` copies that exist, backs up the
previous server config as `config.xml.bak-qa-ldap`, and restarts Jetty
**in-cell detached** — never `docker restart`, never another shard's
cell):

```bash
python docker/scripts/perc-devctl.py qa-up --with-openldap
python docker/scripts/perc-devctl.py qa-ldap-configure
# → QA_LDAP_CMS_CONFIGURED=1 LDAP_CONTAINER_URL=ldap://perc-matrix-openldap-h2:389
# → LDAP_DIRECTORY_SET=DirectorySet
python docker/scripts/perc-devctl.py qa-health

cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:<cms-port> QA_LDAP_CMS_CONFIGURED=1 \
  npm run test:surface -- --path tests/ldap-cms-cell-integration.spec.js
```

`ldap-cms-cell-integration.spec.js` (tags `@ldap` `@openldap`
`@ldap-cms`) proves the live product endpoints against the seeded
sidecar with no route stubs: `GET .../external/status` answers
`ENABLED`, `GET .../external/find/{query}` returns `qa.ldap.user`,
`POST .../import` imports it (`SUCCESS`, or `DUPLICATE` on re-run), and
the imported user logs in with its LDAP password. It skips cleanly by
name unless `QA_LDAP_CMS_CONFIGURED=1`, so default non-LDAP QA runs are
unchanged. Restore a wired cell by copying
`config.xml.bak-qa-ldap` back over `config.xml` in-cell and restarting
Jetty detached, then `qa-health`. Unit tests (no Docker):
`python -m pytest docker/scripts/test_qa_ldap_cms_config.py docker/scripts/test_perc_devctl.py -q`.

### DTS dynamic interaction matrix (#6241 / parent #6238)

US3 operator proof that every DTS-backed service answers its round-trip:
one interaction case per service (polls vote persists, feeds render,
forms confirm + retrievable, comments appear per moderation rules, metadata
index reflects published content, membership login round-trips). Static
shells are US2; green interaction runs need the DTS-providing cell
(#6237). Without `DTS_BASE_URL` (or its `DTS_URL` banner alias — the
name `qa-up --with-dts` prints) every case skips naming its service
(T020);
with a base URL each case probes liveness (`HEAD <root>/csrf`) and then
its seeded fixture — unseeded fixtures skip with their own named reason.

| Item | Value |
|------|--------|
| Matrix spec | `frontend/tests/dts-interaction-matrix.spec.js` (6 services × 1 case) |
| Helpers | `frontend/tests/helpers/dts-interaction-matrix.js` (pinned inventory + row builder + validator) |
| Contract | `contracts/results-matrix.schema.json` (`dts-interaction-matrix` suite, `dts-cell` cell, `interact` case; + `contracts/results-matrix-dts.example.json`) |
| Unit | `frontend/tests/unit/dts-interaction-matrix.test.js` (no live CMS, no DTS cell) |
| Tags | `@dts` + `@dts-<service>` per service |

```bash
cd modules/perc-qa-automation/frontend
# Needs the DTS-providing cell + seeded interaction fixtures
# (DTS_URL=, the qa-up --with-dts banner name, works as an alias):
DTS_BASE_URL=https://<dts-cell-origin> \
  DTS_FIXTURE_POLL=qamatrix-poll DTS_FIXTURE_FORM=qamatrix-form \
  DTS_FIXTURE_SITE=EnterpriseInvestments DTS_FIXTURE_PAGE=/qamatrix \
  DTS_FIXTURE_FEED=EnterpriseInvestments/qamatrix-feed/localhost \
  DTS_FIXTURE_USER=qa-matrix@example.com DTS_FIXTURE_PASSWORD=<secret> \
  npm run test:surface -- --path tests/dts-interaction-matrix.spec.js
# Single service:
  npm run test:surface -- --path tests/dts-interaction-matrix.spec.js --grep "@dts-polls"
# No DTS cell (skip contract proven, exit 0):
  npm run test:surface -- --path tests/dts-interaction-matrix.spec.js
# No live CMS:
  npm run test:unit
```

The inventory (`DTS_SERVICES`) is closed: the unit test fails when a US2
dynamic widget's backing service (plus `metadata`, which has no dedicated
widget) lacks an interaction entry. Each full matrix run validates all 6
rows against the schema and writes
`frontend/test-results/dts-interaction-matrix.json` (gitignored). Fixture
contract: one seeded resource per service (poll, feed, form, site/page,
indexed content, account) selectable via `DTS_FIXTURE_*` env. To add a
DTS-backed service later: append one entry to `DTS_SERVICES` plus its
`interact<Service>` function (the matrix spec picks it up automatically).

### Forms confirmation matrix (#6482 / parent #6238)

US3 operator proof that a form submit against the in-cell DTS forms
service is confirmed **and** retrievable: the confirmation pages render
their hooks, the visitor submit takes the success redirect, an invalid
submit lands on the error page, and the admin retrieval surface
(summaries count + CSV export) reflects the submitted entry. The general
interaction case for forms lives in the matrix above; this spec goes one
level deeper (render → submit → validate → retrieve → export round-trip)
against the same service.

| Item | Value |
|------|--------|
| Matrix spec | `frontend/tests/forms-confirmation-matrix.spec.js` (1 service × 5 cases) |
| Helpers | `frontend/tests/helpers/forms-confirmation-matrix.js` (pinned inventory + row builder + validator) |
| Contract | `contracts/results-matrix.schema.json` (`forms-confirmation-matrix` suite, `dts-cell` cell; + `contracts/results-matrix-forms.example.json`) |
| Unit | `frontend/tests/unit/forms-confirmation-matrix.test.js` (no live CMS, no DTS cell) |
| Tags | `@dts` + `@dts-forms` on every case |
| Product help | `product-docs/8.2/admin/publishing.md` ("Forms submissions: confirm and retrieve (DTS)") |

```bash
cd modules/perc-qa-automation/frontend
# Green path: needs the DTS-providing cell with its HTTPS publish plus the
# provisioned deliverymanager credential (the CONFIDENTIAL retrieval
# surface answers only over DTS_HTTPS_URL — plain-HTTP callers see its 302):
python ../../../docker/scripts/perc-devctl.py qa-seed-widget-fixtures --delivery-password <secret>
DTS_URL=http://<dts-cell-origin> \
  DTS_HTTPS_URL=https://<dts-cell-https-origin> \
  DTS_DELIVERY_USER=<user> DTS_DELIVERY_PASSWORD=<secret> \
  npm run test:surface -- --path tests/forms-confirmation-matrix.spec.js
# Single case:
  npm run test:surface -- --path tests/forms-confirmation-matrix.spec.js --grep "summaries count increments"
# No DTS cell (skip contract proven, exit 0):
  npm run test:surface -- --path tests/forms-confirmation-matrix.spec.js
# No live CMS:
  npm run test:unit
```

Three-level skip contract (mirrors the interaction matrix): without
`DTS_BASE_URL` (or `DTS_URL`) every case skips naming the missing cell
(#6237); with a base URL each case probes liveness (`HEAD
<context>/forms/csrf` — the service lives under its Tomcat deployment
context `perc-form-processor`, #6342) before touching the service. The
visitor submit runs over plain HTTP (open surface); the two retrieval
cases run over the published DTS HTTPS origin (`DTS_HTTPS_URL` from the
`qa-up --with-dts` banner, published since #6375/#6599) with the
provisioned `deliverymanager` credential, because the admin surface is
`CONFIDENTIAL`-gated — a retrieval answer of 401/403/302 over HTTPS
(missing credential or unreachable HTTPS) still skips by name carrying
the probed path, the received status, and the redirect target when the
cell answers 302, so a skip proves *why* instead of just staying green. Submissions are
self-seeded under a unique `qaconfirm-<stamp>` form name (valid per
`PSFormService.isValidFormName`), so no CMS fixture is needed. Failure
assertions are self-diagnosing: they name the received submit status, the
before/after summaries totals, and the missing CSV probe marker.

The inventory is closed: five pinned cases (`pagesRender`,
`submitConfirm`, `invalidSubmitErrors`, `summariesRetrievable`,
`csvRetrievable`), one row. Each full matrix run
validates the row against the schema and writes
`frontend/test-results/forms-confirmation-matrix.json` (gitignored).

The confirmation pages themselves (`perc-form-processor` war
`success.html` / `error.html`, mirrored under `src/test/webapp`) carry
stable automation hooks — `data-testid="forms-confirmation-success"` /
`"forms-confirmation-error"` with the long-standing user-visible copy —
exported from the helper as `SUCCESS_PAGE_TESTID` / `SUCCESS_PAGE_COPY`
(+ `ERROR_PAGE_*`) with the pure `pageHasConfirmationMarker(html,
marker)` predicate. The default redirect targets are served by the
service itself (Jersey root resource, #6893 fixed by #6940:
`GET /perc-form-processor/success.html` and `/error.html` answer HTTP 200
with the packaged pages), so the submit case follows the success redirect
and asserts the landing marker plus the user-visible copy — a bare 302 at
an unservable page no longer stays green. The credentialed
retrieval-green run (summaries + CSV over `DTS_HTTPS_URL`) still needs a
`--with-dts` cell with provisioned `deliverymanager` credentials; without
them the two retrieval cases skip by name instead of failing.

### Architecture Create section no-skip (#3589 / #3661 / #3672 / parent #3092)

H2 operator proof that **Create section** is enabled on
`spa.jsp?entry=architecture` when a NavTree exists (`#3352` sample sites).
Escape closes the dialog. Landing page **name**, **title**, and **template**
persist via `POST /section/create` (HTTP 200 under sample `rffNavTree` type 315;
tree shows the child). Cancel and empty required fields do **not** POST. Does
**not** soft-skip on H2 QA when tree GET is 200. Does **not** seed a second
NavTree. Does **not** treat POST 500 as success.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/architecture-create-section-noskip.spec.js` |
| Helpers / unit | `frontend/tests/helpers/architecture-create-section.js`, `tests/unit/architecture-create-section.test.js` |
| Peers | `architecture-nav-mutations-smoke.spec.js` (H2 now hard-fails without treeitems), `architecture-a11y-smoke.spec.js`, `architecture-nav-tree-live.spec.js` |
| Tags | `@architecture-create-section` `@smoke` `@ui` |
| Soft skip | None when `TEST_DB_TYPE=h2` (demo-sites default); missing NavTree is a hard fail |

```bash
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up> \
  TEST_DB_TYPE=h2 TEST_PRODUCT=cms \
  npm run test:surface -- --path tests/architecture-create-section-noskip.spec.js
```

Peer: `architecture-nav-mutations-smoke` (structure action bar). Parent epic #3092.

### Architecture Finder-drop replace landing page (#3660 / parent #3092)

H2 operator proof that dropping a Finder **page** onto a Navigation section
POSTs `replaceLandingPage` when tree GET is HTTP 200. Folder / non-page drop
and Escape do **not** POST. Does **not** skip when a sample NavTree exists.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/architecture-nav-landing-drop.spec.js` |
| Helpers / unit | `frontend/tests/helpers/architecture-landing-drop.js`, `tests/unit/architecture-landing-drop.test.js` |
| Peers | `architecture-nav-landing-picker.spec.js`, `architecture-nav-tree-live.spec.js` |
| Tags | `@smoke` `@ui` |
| Soft skip | None when `TEST_DB_TYPE=h2` and tree GET is 200 |

```bash
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up> \
  TEST_DB_TYPE=h2 TEST_PRODUCT=cms \
  npm run test:surface -- --path tests/architecture-nav-landing-drop.spec.js
```

Peer: `architecture-nav-landing-picker` (toolbar picker). Parent epic #3092.

### Explorer Sites list + Create Site (#3003 / parent #2989)

Surface for Explorer **Sites** listing and **Content → Create Site** (traditional site).
Peers of `bug-1750` (sample seed) and `explorer-site-copy` (Content menu wizards).

| Item | Value |
|------|--------|
| Spec | `frontend/tests/explorer-sites-list-create.spec.js` |
| Helpers / unit | `frontend/tests/helpers/explorer-sites-list-create.js`, `tests/unit/explorer-sites-list-create.test.js` |
| Tags | `@explorer-sites-list-create` `@explorer` `@sites` `@smoke` |
| Soft skip (list) | Empty Sites soft-skips list assertions only (create path still covered); set `EXPECT_DEMO_SITES=1` to hard-fail empty |
| Soft skip (create) | Pre-#3002 image without Create Site menu → `test.skip` with BUG + issue URL |

```bash
cd modules/perc-qa-automation/frontend
# After perc-devctl qa-up (use printed TEST_CMS_URL):
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up> \
  npm run test:surface -- --path tests/explorer-sites-list-create.spec.js

npm run test:surface:list -- --path tests/explorer-sites-list-create.spec.js
npm run test:surface -- --tag explorer-sites-list-create
```

Product UI slices: #3001 (demo seed / Sites list), #3002 (Create Site wizard),
#3003 (this Playwright + product-docs).

### Demo-sites Sample Site residual (#1750 / #2194)

Regression coverage that **Corporate Investments** and **Enterprise Investments**
appear under **Sites** after a demo-sites install (REST `path/folder/Sites` + Explorer UI).
Peers of `tests/bugs/bug-1622-explorer-root-folders.spec.js`.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/bugs/bug-1750-demo-sites-sample-site.spec.js` |
| Helpers / unit | `frontend/tests/helpers/demo-sites.js`, `npm run test:unit` |
| Product fix | Installer seed flag propagation (#2192) must be in the image under test |
| Soft skip | Without sample data, tests `test.skip` with `BUG:` + issue URL (skip-with-BUG) |
| Hard fail | Set `EXPECT_DEMO_SITES=1` (alias `TEST_EXPECT_DEMO_SITES`) so empty Sites fails |

```bash
# After #2192 is in the installer/image: silent H2 with sample sites, then CMS up.
# java -jar <installer>.jar --install-dir=<path> --silent --db.type=h2 --demo-sites

cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-or-install> \
  EXPECT_DEMO_SITES=1 \
  npm test -- tests/bugs/bug-1750-demo-sites-sample-site.spec.js

# Default qa-up without demo-sites: soft skip when Sites empty (not a suite red)
TEST_CMS_URL=… ADMIN_PASSWORD=… npm test -- tests/bugs/bug-1750-demo-sites-sample-site.spec.js
```

Evidence / install flags: `docs/ai-generated/issue-2191-demo-sites-empty-sites-repro.md`,
module `perc-distribution-tree` AGENTS.md § Installing Sample Sites.

### Developer entry + critical catalogs smoke gate (#2188 / epic #2089)

Inventory of Developer SPA entry + critical catalog specs that must be **green** or
**skip-with-BUG** (durable issue URL) on H2 qa-up. Canonical list:
`frontend/tests/helpers/developer-smoke-set.js`. Doc:
[playwright-smoke-gate-2188.md](../../docs/developer-module/playwright-smoke-gate-2188.md).

```bash
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… npm run test:developer-smoke
# list only (no CMS): npm run test:developer-smoke:list
```

| Item | Value |
|------|--------|
| Specs | golden + login + `developer-catalog-smoke` + `developer-template-source-viewer` |
| npm | `npm run test:developer-smoke` |
| Tags | `@smoke` (residuals use `test.skip` + `BUG:` + issue URL) |
| Open residuals | #2186 content-types selectors; #2189 template list DTO |

**Admin creds (QA):** default username `Admin` (`ADMIN_USERNAME`). Password comes
from `qa-up` output, process env, or `docker exec` into the QA cell — **never
commit secrets**. No passwords are stored in this repo.

**URL resolution precedence** (highest first; pure helper + unit tests):

1. `TEST_CMS_URL` (aliases: `CMS_BASE_URL`, `QA_CMS_URL`)
2. `http://127.0.0.1:<port>` from `QA_CMS_HOST_PORT` or `CMS_HOST_PORT`
3. `DEV_PERCUSSION_URL`
4. Discover from `DEV_PERCUSSION_INSTALL` (dev mode only)
5. Documented fallback `http://localhost:9992` (dev default; install matrix
   specs may fall back to preferred QA pin `http://localhost:9993` when free)

### Quick Start — Dev mode (human)

1. Copy the example environment file:

   ```bash
   cp .env.example .env
   ```
2. Edit `.env` and set `DEV_PERCUSSION_INSTALL` to your local CMS installation path:

   ```
   DEV_PERCUSSION_INSTALL=/path/to/your/cms-install
   ```
3. That's it! The module will auto-discover:
   - **CMS URL** - from `jetty/base/etc/installation.properties`
   - **DTS URL** - from `Deployment/Server/conf/perc/perc-catalina.properties`
   - **User passwords** - from `var/config/generated/passwords`

### Environment Variables

|               Variable               |     Required     |                    Description                     |
|--------------------------------------|------------------|----------------------------------------------------|
| `TEST_CMS_URL`                       | QA mode          | CMS base URL from `qa-up` / matrix pin (preferred) |
| `CMS_BASE_URL` / `QA_CMS_URL`        | No               | Documented aliases for `TEST_CMS_URL`              |
| `QA_CMS_HOST_PORT` / `CMS_HOST_PORT` | No               | Freeport host port when URL not set (#2005)        |
| `DEV_PERCUSSION_INSTALL`             | Dev mode         | Path to local CMS installation                     |
| `DEV_PERCUSSION_URL`                 | No               | CMS URL (auto-calculated from installation)        |
| `DEV_PERCUSSION_DTS_INSTALL`         | No               | Path to DTS installation (if separate from CMS)    |
| `DEV_PERCUSSION_DTS_URL`             | No               | DTS URL (auto-calculated from DTS installation)    |
| `ADMIN_USERNAME`                     | No               | Admin username (default: `Admin`)                  |
| `ADMIN_PASSWORD`                     | QA if no install | Admin password (env / qa-up / install discovery)   |
| `EDITOR_USERNAME`                    | No               | Editor username (default: `Editor`)                |
| `EDITOR_PASSWORD`                    | No               | Editor password (auto-read from installation)      |
| `CONTRIBUTOR_USERNAME`               | No               | Contributor username (default: `Contributor`)      |
| `CONTRIBUTOR_PASSWORD`               | No               | Contributor password (auto-read from installation) |

### Auto-Configuration (dev mode)

On first run with `DEV_PERCUSSION_INSTALL`, the test helpers will automatically:

1. Read the CMS port from `jetty/base/etc/installation.properties` → `jetty.http.port`
2. Read the DTS port from `{DEV_PERCUSSION_DTS_INSTALL}/Deployment/Server/conf/perc/perc-catalina.properties` → `http.port`
3. Read all user passwords from `var/config/generated/passwords`
4. Save these values to `.env` for faster subsequent runs

QA mode skips install discovery when `TEST_CMS_URL` (or host port env) is set.

### Failure artifacts

On failure, Playwright writes under `frontend/` (paths relative to that directory):

|               Artifact               |     Default path     |
|--------------------------------------|----------------------|
| Screenshots / traces / error context | `test-results/`      |
| HTML report                          | `playwright-report/` |

How agents attach these to PRs/issues: see
[playwright-failure-artifacts.md](../../docs/developer-module/playwright-failure-artifacts.md)
(#2066) when present; otherwise collect the paths above and upload as PR comment
attachments or gist links.

### Optional CI (GitHub Actions) — #1930

Non-required workflow: [`.github/workflows/h2-qa-playwright.yml`](../../.github/workflows/h2-qa-playwright.yml)
(**H2 QA Playwright (optional)**).

| Mode | When | Runs |
|------|------|------|
| **dry-run** / path-filtered PR | Default dispatch + QA-related PR paths | Freeport + `qa-*` dry-run + `test:unit` + surface list (no live CMS) |
| **live** | Manual `workflow_dispatch` only | Package → `perc-devctl qa-up` → surface Playwright → upload `test-results/` + `playwright-report/` → `qa-down` |

- Trigger / env / artifact download / Windows-local parity:
  [workbench-rest-and-qa-modes.md](../../docs/developer-module/workbench-rest-and-qa-modes.md)
  → **Optional CI**.
- Do **not** make this workflow a required branch check without a product decision.
- Secrets: optional repo secret `QA_ADMIN_PASSWORD`; prefer password emitted by `qa-up` (masked). Never commit passwords.

## Building

To build the module and install Node.js dependencies:

```bash
mvn clean install
```

This will:
1. Install Node.js and npm via frontend-maven-plugin
2. Run `npm ci` to install Playwright dependencies
3. Compile the module

## Running Tests

**Always run from `modules/perc-qa-automation/frontend`** — Playwright resolves `playwright.config.js` relative to the current working directory. Running from the parent module dir or elsewhere will report "No tests found" because `testDir: './tests'` resolves incorrectly.

### First-time setup

```bash
cd modules/perc-qa-automation/frontend
npm ci                                              # install @playwright/test + dotenv
npx playwright install chromium                    # one-time browser download
# Optional: copy .env.example to .env (auto-discovered from
# DEV_PERCUSSION_INSTALL on first run if missing)
```

### Unit / config tests (no live CMS)

```bash
cd modules/perc-qa-automation/frontend
npm run test:unit                                   # node:test for URL/creds precedence
```

### Full suite

```bash
cd modules/perc-qa-automation/frontend
npm test                                            # alias for `npx playwright test`
```

### Specific test file

```bash
cd modules/perc-qa-automation/frontend
npx playwright test tests/login.spec.js
```

### Surface filter (PR / agent subset) — path, grep, tag

Unattended and PR-focused runs should **not** default to the full suite. Use native
Playwright filters for the **surface under test**. Helper + npm scripts wrap the same
CLI (no custom test runner).

|           Filter            |                Native Playwright                 |                        npm / helper                        |
|-----------------------------|--------------------------------------------------|------------------------------------------------------------|
| **Path**                    | `npx playwright test tests/login.spec.js`        | `npm run test:surface -- --path tests/login.spec.js`       |
| **Grep (title)**            | `npx playwright test --grep "Admin login"`       | `npm run test:surface -- --grep "Admin login"`             |
| **Tag**                     | `npx playwright test --grep @smoke`              | `npm run test:surface -- --tag smoke`                      |
| **List only** (no live CMS) | `npx playwright test --list tests/login.spec.js` | `npm run test:surface:list -- --path tests/login.spec.js`  |
| **Print command**           | —                                                | `npm run test:surface:print -- --path tests/login.spec.js` |

```bash
cd modules/perc-qa-automation/frontend

# Unit tests for the surface-filter arg builder (no live CMS, no Docker)
npm run test:unit

# List matches only — safe without a CMS
npm run test:surface:list -- --path tests/login.spec.js
npm run test:surface:list -- --path tests/developer-file-explorer-browse.spec.js
npm run test:surface:list -- --path tests/developer-database-explorer-browse.spec.js
npm run test:surface:list -- --path tests/developer-problems-panel.spec.js
npm run test:surface:list -- --grep "Content Explorer"
npm run test:surface:print -- --tag smoke

# Env form (same filters; useful for agents / CI)
SURFACE_PATH=tests/login.spec.js npm run test:surface:list
SURFACE_PATHS=tests/login.spec.js,tests/logout.spec.js npm run test:surface:print
SURFACE_GREP="Admin login" npm run test:surface:list
SURFACE_TAG=smoke npm run test:surface:print

# Live QA mode against H2 Docker (slices 1–2 entrypoint — no host install)
# Prefer TEST_CMS_URL from perc-devctl qa-up (do not hardcode :9993 — freeport #2005/#2014).
# python docker/scripts/perc-devctl.py qa-up   # from repo root
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-or-docker-exec> \
  npm run test:surface -- --path tests/login.spec.js

# Tear down when done
# python docker/scripts/perc-devctl.py qa-down
```

#### Home gadget locale residual (#1876 / parent #1852)

Optional Playwright bug-regression for residual `perc.ui.dashboard.modern@` /
`welcome@` / `activity@` body and modal keys after a non-English login
(prefer `de-de`/`de`, else `hi-in`/`hi`, else `es`). Asserts Add Gadget chrome
and a sample of Welcome/Activity strings are **not** English fallback.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/bugs/bug-1876-home-gadget-locale.spec.js` |
| Tags | `@locale` `@home` `@dashboard` |
| Unit (no CMS) | `npm run test:unit` (includes `pick-locale-tag.test.js`) |

```bash
# After qa-up — path-filtered only (do not run full suite)
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-or-docker-exec> \
  npm run test:surface -- --path tests/bugs/bug-1876-home-gadget-locale.spec.js

# List only (no live CMS)
npm run test:surface:list -- --path tests/bugs/bug-1876-home-gadget-locale.spec.js
npm run test:surface:list -- --tag locale
```

Does **not** expand Spanish/#961 residual matrix scope (tracked separately).

#### Folder + recycle REST smoke (#2464 / parent #2423 / #2490)

Surface-filtered regression after the `folderHelper` → `recycleService` Spring
cycle break. Proves pathmanagement is up (hard fail if Rhythmyx context is dead),
then create folder under Assets → soft-delete (recycle) → restore by guid when
available, else purge via empty Recycling. Optional Admin login check when
context is healthy.

**Golden/unattended placement (#2490):** included in **`npm run test:golden-extended`**
(multi-path with baseline golden). **Not** in default `npm run test:golden`.
Still available as a standalone surface path/tag below.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/folder-recycle-smoke.spec.js` |
| Tags | `@folder-recycle` `@smoke` |
| Unit (no CMS) | `npm run test:unit` (includes `folder-recycle-smoke.test.js`, `golden-unattended-smoke-set.test.js`) |
| Helper | `frontend/tests/helpers/folder-recycle-smoke.js` |
| Extended golden | `npm run test:golden-extended` / `test:golden-extended:list` |

```bash
# After qa-up — path-filtered only (do not run full suite)
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-or-docker-exec> \
  npm run test:surface -- --path tests/folder-recycle-smoke.spec.js

# Tag form
npm run test:surface -- --tag folder-recycle

# Extended golden multi-path (baseline + this surface) — #2490
npm run test:golden-extended
npm run test:golden-extended:list

# List only (no live CMS)
npm run test:surface:list -- --path tests/folder-recycle-smoke.spec.js
npm run test:surface:list -- --tag folder-recycle
```

**Hard fail contract:** if pathmanagement returns connection error / 5xx (or body
mentions `BeanCurrentlyInCreationException` / `folderHelper`), the smoke fails
with an explicit message citing #2464 / #2423 — do not treat as soft skip.

#### Classic Finder UI recycle / restore companion (#2489 / residual #2541 / parent #2423)

Surface-filtered UI companion for the folder+recycle REST smoke (#2464). Exercises
classic Finder chrome: soft-delete (recycle) a seeded Assets folder, then
**restore** via `#perc-finder-restore-item` when path/selection allows, else
**Empty Recycling** via Actions menu (`data-testid="perc-finder-empty-recycling"`,
#2207 peer). Hard fails when pathmanagement context or Admin login is down.

**#2541 selection reliability:** happy-path recycle uses ordered strategies so
`#perc-finder-delete` enables without REST soft-delete fallback:

1. Path-bar navigate to `/Assets/{name}` (fires path_changed depth &gt; 2)
2. Click `#perc-finder-listing-{guid}` when seed guid is known
3. Miller column: `.mcol-listing[title=…]` / `.perc-finder-item-name` parent
4. List view: `.perc-datatable-row` exact name

REST `deleteFolder` remains only as last-resort residual-shell recovery (annotated
warning). Residual product chrome gaps: no `data-testid` on miller listings or
list rows; delete/restore enablement is class-based (`ui-enabled` /
`ui-disabled`) only — Empty Recycling is the main `data-testid` control.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/finder-recycle-restore-ui.spec.js` |
| Tags | `@finder-recycle-restore` `@folder-recycle` `@smoke` |
| Unit (no CMS) | `npm run test:unit` (includes `finder-recycle-restore-ui.test.js`) |
| Helper | `frontend/tests/helpers/finder-recycle-restore-ui.js` |

```bash
# After qa-up — path-filtered only (do not run full suite)
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-or-docker-exec> \
  npm run test:surface -- --path tests/finder-recycle-restore-ui.spec.js

# Tag form
npm run test:surface -- --tag finder-recycle-restore

# List only (no live CMS)
npm run test:surface:list -- --path tests/finder-recycle-restore-ui.spec.js
npm run test:surface:list -- --tag finder-recycle-restore
```

**Hard fail contract:** pathmanagement probe uses the same context-down message
class as #2464; Admin login that remains on `/Rhythmyx/login` fails with an
explicit #2489 / #2423 message — do not soft-skip.

#### Modern Content Explorer UI recycle / restore companion (#2542 / parent #2423)

Surface-filtered UI companion for the folder+recycle REST smoke (#2464), peer of
classic Finder #2489. Exercises modern React explorer chrome
(`data-testid="content-explorer-shell"`, tree, detail list, reduced-actions
`action-delete`): soft-delete (recycle) a seeded Assets folder, then **restore**
when a server/context-menu restore action is present, else **empty Recycling**
via REST cleanup (classic Finder remains the UI empty peer). Hard fails when
pathmanagement context or Admin login is down. Does **not** replace #2489.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/explorer-recycle-restore-ui.spec.js` |
| Tags | `@explorer-recycle-restore` `@folder-recycle` `@smoke` |
| Unit (no CMS) | `npm run test:unit` (includes `explorer-recycle-restore-ui.test.js`) |
| Helper | `frontend/tests/helpers/explorer-recycle-restore-ui.js` |

```bash
# After qa-up — path-filtered only (do not run full suite)
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-or-docker-exec> \
  npm run test:surface -- --path tests/explorer-recycle-restore-ui.spec.js

# Tag form
npm run test:surface -- --tag explorer-recycle-restore

# List only (no live CMS)
npm run test:surface:list -- --path tests/explorer-recycle-restore-ui.spec.js
npm run test:surface:list -- --tag explorer-recycle-restore
```

**Hard fail contract:** pathmanagement probe uses the same context-down message
class as #2464; Admin login that remains on `/Rhythmyx/login` fails with an
explicit #2542 / #2423 message — do not soft-skip.

#### Explorer translations / P-Trans UI (#2430 / parent #2411)

Surface-filtered companion for content-item locale variants + create-variant in
the modern React Content Explorer. Consumes public REST
`GET|POST /rest/content-explorer/translations` (slice B / PR #2601). Asserts
shell toggle chrome, select-item hint, and optional panel load when a content
row is selected. In-flight queue is product OUT (panel note only).

| Item | Value |
|------|--------|
| Spec | `frontend/tests/explorer-translations.spec.js` |
| Tags | `@explorer-translations` `@p-trans` `@smoke` |
| Vitest peer | `WebUI` `translationsApi` / `TranslationsPanel` / shell tests |

```bash
# After qa-up — path-filtered only (do not run full suite)
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-or-docker-exec> \
  npm run test:surface -- --path tests/explorer-translations.spec.js

# Tag form
npm run test:surface -- --tag explorer-translations

# List only (no live CMS)
npm run test:surface:list -- --path tests/explorer-translations.spec.js
npm run test:surface:list -- --tag explorer-translations
```

#### Explorer IA relationships (#2769 / parent #2400)

Surface-filtered companion for mounting `RelationshipsView` from product
Explorer chrome (View → IA Relationships). Consumes public REST
`GET /rest/content-explorer/relationships/{itemId}/summary`. Asserts shell
toggle chrome, select-item hint, and optional panel load (4 primary IA rows)
when a list row with an id is selected. Dependency viewer is a sibling slice
(#2768) — not this surface.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/explorer-relationships.spec.js` |
| Tags | `@explorer-relationships` `@p-adv` `@smoke` |
| Vitest peer | `WebUI` `RelationshipsView` / shell / `ExplorerMenuBar` / `menuBarModel` |

```bash
# After qa-up — path-filtered only (do not run full suite)
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-or-docker-exec> \
  npm run test:surface -- --path tests/explorer-relationships.spec.js

# Tag form
npm run test:surface -- --tag explorer-relationships

# List only (no live CMS)
npm run test:surface:list -- --path tests/explorer-relationships.spec.js
npm run test:surface:list -- --tag explorer-relationships
```

#### Explorer dependency viewer (#2768 / #3571 / parent #2400)

View → Dependencies shell chrome + DependencyViewer mount for a selected
non-folder content row (numeric id or GUID last-segment). Empty / folder
selection still shows the select-item hint. Do **not** treat the hint as a
pass when a content row exists. Empty/error dimension states are OK on thin
H2 fixtures once the viewer mounts.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/explorer-dependencies.spec.js` |
| Tags | `@explorer-dependencies` `@p-adv` `@smoke` |
| Vitest peer | `WebUI` `DependencyViewer` / shell / `ExplorerMenuBar` / `menuBarModel` |

```bash
# After qa-up — path-filtered only (do not run full suite)
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-or-docker-exec> \
  npm run test:surface -- --path tests/explorer-dependencies.spec.js

# Tag form
npm run test:surface -- --tag explorer-dependencies

# List only (no live CMS)
npm run test:surface:list -- --path tests/explorer-dependencies.spec.js
npm run test:surface:list -- --tag explorer-dependencies
```

#### Profile shell + axe WCAG + locale title (#2393 / #2425 / #2427 / #2497 / #2498 / #2499 / #2501 / parent #2374)

Smoke opens the **My profile** hub via deep link and user-menu entry (Admin,
Editor, Contributor); English smoke keeps `/my profile/i` on
`perc-profile-title`. Locale residual (**#2499**): login with **de** or **es**
(prefer `de-de`/`de`, then `es`) and assert the title via TMX
`perc.ui.profile.modern@My profile` (`Mein Profil` / `mi perfil`) — not
English-only. Axe-core gates assert **zero serious/critical** WCAG 2.1 A/AA
violations on `[data-testid="perc-profile-shell"]` for **Admin, Editor,
and Contributor** (helper: `tests/helpers/a11y.js`). #2501 extends the #2427
Admin-only axe residual to non-admin roles (deep link + My profile menu).
Title map helper: `tests/helpers/profile-shell-title.js`
(unit: `npm run test:unit` → `profile-shell-title.test.js`).

**Unattended matrix:** `@profile` is on the **extended** golden multi-path set
(`npm run test:golden-extended`) so overnight/CI reference gates do not miss
profile entry regressions when operators only run golden-extended (#2498).
Baseline `test:golden` stays login + Explorer only.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/profile-shell.spec.js` |
| Tags | `@profile` `@smoke` |
| Golden inventory id | `profile-shell` (tier `extended`) |
| Locale residual | `#2499` — `--grep "locale"` |
| Title helper | `tests/helpers/profile-shell-title.js` |
| Axe helper | `tests/helpers/a11y.js` → `expectNoSeriousA11yViolations` |

```bash
# After qa-up — path-filtered only (do not run full suite)
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-or-docker-exec> \
  EDITOR_USERNAME=Editor EDITOR_PASSWORD=<from-qa-up> \
  CONTRIBUTOR_USERNAME=Contributor CONTRIBUTOR_PASSWORD=<from-qa-up> \
  npm run test:surface -- --path tests/profile-shell.spec.js

# Extended golden multi-path (baseline + folder-recycle + profile)
npm run test:golden-extended
npm run test:golden-extended:list

# Locale title residual only (#2499)
npm run test:surface -- --path tests/profile-shell.spec.js --grep "locale"

# Axe gates only (Admin + Editor + Contributor)
npm run test:surface -- --path tests/profile-shell.spec.js --grep "axe-core"

# Non-admin axe residual (#2501)
npm run test:surface -- --path tests/profile-shell.spec.js --grep "#2501"

# List only (no live CMS)
npm run test:surface:list -- --path tests/profile-shell.spec.js
npm run test:surface:list -- --tag profile
```

#### Design SPA library + create/edit consolidation (#3307 / #3578 / #3579 / #3580 / parent #2631)

Surface-filtered companion for the Design SPA template library (list + editor) after
Phase 4 shells (#2808–#2810). **Create** (#3305 / #3578) and **classic list
redirect** (#3306 / #3579) are **required** on `perc-devctl qa-up` H2 (no skip).
**Delete** (#3580) skips cleanly when delete chrome is not on the cell.
Do not run the full suite.

| Item | Value |
|------|--------|
| Spec (create, no-skip) | `frontend/tests/design-template-create.spec.js` |
| Spec (redirect, no-skip) | `frontend/tests/design-legacy-redirect.spec.js` |
| Spec (delete) | `frontend/tests/design-template-delete.spec.js` |
| Spec (consolidation) | `frontend/tests/design-spa-consolidation.spec.js` |
| Helpers / unit | `frontend/tests/helpers/design-spa-surface.js`, `tests/unit/design-spa-surface.test.js` |
| Tags | `@design-spa` `@smoke` `@ui` |
| Soft skip (shell) | No `perc-design-shell` on the cell (library/edit cases only) |
| Create | Fail if `design-tpl-create` is missing; assert `POST /services/templates` and no Widget XML |
| Redirect | Fail if `admin.jsp` / `?view=design` do not land on `perc-design-shell` |
| Soft skip (delete) | No `design-tpl-delete-0` (sibling #3580 not deployed) |
| Product docs | `product-docs/8.2/admin/design-templates.md` |

```bash
cd modules/perc-qa-automation/frontend
# After perc-devctl qa-up (use printed TEST_CMS_URL):
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up> \
  npm run test:surface -- --path tests/design-template-create.spec.js

npm run test:surface -- --path tests/design-legacy-redirect.spec.js
npm run test:surface -- --path tests/design-template-delete.spec.js
npm run test:surface -- --path tests/design-spa-consolidation.spec.js --grep "create template when chrome present"
npm run test:surface -- --path tests/design-spa-consolidation.spec.js --grep "legacy Design list"
npm run test:surface:list -- --path tests/design-template-create.spec.js
npm run test:surface:list -- --path tests/design-legacy-redirect.spec.js
npm run test:surface:list -- --path tests/design-template-delete.spec.js
npm run test:surface -- --tag design-spa
```

#### Developer Templates AS-09 snippet library (#4307 / parent #1690)

Surface-filtered companion for **Insert snippet** on Developer → Templates source
(REST catalog `GET /services/velocity/snippets` + SPA dialog). Stacks on #4305 /
#4306. Requires `restVelocityResource` on `rest-jax-rs` (CXF 404 without the
ref). Do not run the full suite.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/developer-template-snippet-library.spec.js` |
| Tags | `@as-09` `@snippet-library` `@developer-templates` `@smoke` `@ui` |
| Soft skip | Empty templates catalog on the cell |
| Product docs | `product-docs/8.2/admin/developer-templates.md` (AS-09) |

```bash
cd modules/perc-qa-automation/frontend
# After perc-devctl qa-up (use printed TEST_CMS_URL):
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up> \
  npm run test:surface -- --path tests/developer-template-snippet-library.spec.js

npm run test:surface:list -- --path tests/developer-template-snippet-library.spec.js
npm run test:surface -- --tag as-09
```

#### Explorer shell chrome composition (#2850 / parent #2407 / #2400)

Surface-filtered companion for product Explorer shell composition: DCE menu bar,
display-format selector, server action toolbar region, and **Search panel**
toggle (View → Search and Content → Search). Hard-asserts free-text SearchPanel
chrome when open; soft-asserts optional toolbar item children when the H2 action
catalog is empty. Soft-skip **only** when a live QA CMS is unavailable (document
in the PR / issue) — not when chrome is missing on a healthy CMS.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/explorer-shell-chrome.spec.js` |
| Tags | `@explorer-shell-chrome` `@explorer` `@smoke` `@search` |
| Unit (no CMS) | `npm run test:unit` (includes `explorer-shell-chrome.test.js`) |
| Helper | `frontend/tests/helpers/explorer-shell-chrome.js` |
| Product peer | `WebUI/.../ContentExplorerShell.tsx` + `ExplorerMenuBar` + Vitest |

```bash
# After qa-up — path-filtered only (do not run full suite)
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-or-docker-exec> \
  npm run test:surface -- --path tests/explorer-shell-chrome.spec.js

# Tag form
npm run test:surface -- --tag explorer-shell-chrome

# List only (no live CMS)
npm run test:surface:list -- --path tests/explorer-shell-chrome.spec.js
npm run test:surface:list -- --tag explorer-shell-chrome
```

#### Explorer simple/extended search submit (#3617 / parent #3102)

Surface-filtered companion for **submitting** free-text (and extended chrome
when present) from product Explorer (`spa.jsp?entry=explorer`). US5
`searchModern.jsp` (retired in #8173) is **not** this operator path. When SearchPanel is mounted,
submit must POST `extendedresults` HTTP **200** and show **results or
empty-success** — no soft-skip, no error-as-success. Gap-matrix Simple /
extended search stays **Partial**.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/explorer-search-submit.spec.js` |
| Tags | `@explorer-search-submit` `@explorer` `@search` `@smoke` |
| Unit (no CMS) | `npm run test:unit` (includes `explorer-search-submit.test.js`) |
| Helper | `frontend/tests/helpers/explorer-search-submit.js` |
| Product peer | `WebUI/.../SearchPanel.tsx` + `ContentExplorerShell` + Vitest |

```bash
# After qa-up — path-filtered only (do not run full suite)
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-or-docker-exec> \
  npm run test:surface -- --path tests/explorer-search-submit.spec.js

# Tag form
npm run test:surface -- --tag explorer-search-submit

# List only (no live CMS)
npm run test:surface:list -- --path tests/explorer-search-submit.spec.js
npm run test:surface:list -- --tag explorer-search-submit
```

#### Explorer display-format switch (#3618 / parent #3102)

Surface-filtered proof that changing the Explorer **display format** selector
reloads the detail list with pathmanagement `displayFormatId` (and updated
columns). **No soft-skip** when the selector has more than one option or the
catalog has ≥2 `validForFolder` formats. Do not flip gap-matrix Present.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/explorer-display-format-switch.spec.js` |
| Tags | `@explorer-display-format-switch` `@explorer` `@display-format` `@smoke` |
| Unit (no CMS) | `npm run test:unit` (includes `explorer-display-format-switch.test.js`) |
| Helper | `frontend/tests/helpers/explorer-display-format-switch.js` |
| Product peer | `WebUI/.../ContentExplorerShell.tsx` + `DetailList` + `displayFormatMap` |

```bash
# After qa-up — path-filtered only (do not run full suite)
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-or-docker-exec> \
  npm run test:surface -- --path tests/explorer-display-format-switch.spec.js

# Tag form
npm run test:surface -- --tag explorer-display-format-switch

# List only (no live CMS)
npm run test:surface:list -- --path tests/explorer-display-format-switch.spec.js
npm run test:surface:list -- --tag explorer-display-format-switch
```

#### Explorer saved-search picker (#2507 / parent #2409 / #2400 slice D)

Surface-filtered live-CMS companion to WebUI SearchPanel saved-search picker
(#2506). Opens modern Content Explorer (`spa.jsp?entry=explorer`) → toggles
SearchPanel → asserts catalog chrome (picker / empty / error) → when the
fixture has a runnable design search, selects it and asserts post-execute
results list, empty, or error region wiring.

**Soft-skip:** execute soft-skips **only** when the catalog is empty or every
row is a custom-URL search. A visible picker (or REST catalog) with a
standard/user search **must Run** — do not skip (#3576). Custom URL searches
stay listed but Run stays disabled. Shell open + catalog settle remain hard.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/explorer-saved-search.spec.js` |
| Tags | `@saved-search` `@explorer-saved-search` `@explorer` |
| Unit (no CMS) | `npm run test:unit` (includes `explorer-saved-search.test.js`) |
| Helper | `frontend/tests/helpers/explorer-saved-search.js` |
| Product peer | `WebUI/.../SearchPanel.tsx` + Vitest `SearchPanel.test.tsx` |

```bash
# After qa-up — path-filtered only (do not run full suite)
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-or-docker-exec> \
  npm run test:surface -- --path tests/explorer-saved-search.spec.js

# Tag form
npm run test:surface -- --tag saved-search
npm run test:surface -- --tag explorer-saved-search

# List only (no live CMS)
npm run test:surface:list -- --path tests/explorer-saved-search.spec.js
npm run test:surface:list -- --tag saved-search
```

#### Explorer Views catalog (#3116 / parent #3110)

Views is the Explorer left-nav catalog (`explorer-views-tree`): My Content /
Community / All / Other groups plus runnable leaves. Inbox (#3240 / #3241)
is one leaf under My Content; this surface is the prerequisite for that leaf.

**Soft-skip:** none when the Views tree or Inbox leaf is on
`spa.jsp?entry=explorer` (#3561). Missing chrome is a hard fail for this
product-route surface. Full Views Playwright / a11y matrix is #3117.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/explorer-views-catalog.spec.js` |
| Tags | `@views` `@explorer-views` `@explorer` `@smoke` |
| Unit (no CMS) | `npm run test:unit` (includes `explorer-views-catalog.test.js`) |
| Helper | `frontend/tests/helpers/explorer-views-catalog.js` |
| Product peer | `WebUI/.../ViewsCatalogTree.tsx` + `viewCatalog.ts` |
```bash
# After qa-up — path-filtered only (do not run full suite)
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-or-docker-exec> \
  npm run test:surface -- --path tests/explorer-views-catalog.spec.js

# Tag form
npm run test:surface -- --tag explorer-views

# List only (no live CMS)
npm run test:surface:list -- --path tests/explorer-views-catalog.spec.js
npm run test:surface:list -- --tag explorer-views
```

#### Explorer Views Playwright + a11y (#3117 / parent #3110 / #3102)

Additive V3 surface for the Explorer **Views catalog** (DCE My/Community/All/Other).
Does **not** rebuild catalog UI (that is V2 #3116 / cluster PR #3252). Opens modern
Content Explorer, asserts Views category + expand My Content when V2 chrome is on
the build, selects a standard view when the catalog is non-empty, and runs
`expectNoSeriousA11yViolations` on the Views tree / results surface.

**Soft-skip:** V2 `explorer-views-tree` chrome missing on the build, or
`GET /services/views` has no runnable (non-custom-URL) standard view. Explorer
shell load remains a hard assertion.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/explorer-views.spec.js` |
| Tags | `@explorer-views` `@views` `@a11y` `@explorer` |
| Unit (no CMS) | `node --test tests/unit/explorer-views.test.js` (not in `package.json` `test:unit` — avoids #3252 thrash) |
| Helper | `frontend/tests/helpers/explorer-views.js` |
| Product peer | V2 `ViewsCatalogTree` / `ViewResultsPanel` when merged |

```bash
# After qa-up — path-filtered only (do not run full suite)
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-or-docker-exec> \
  npm run test:surface -- --path tests/explorer-views.spec.js

# Tag form
npm run test:surface -- --tag explorer-views
npm run test:surface -- --tag views

# List only (no live CMS)
npm run test:surface:list -- --path tests/explorer-views.spec.js
npm run test:surface:list -- --tag explorer-views
```

#### Explorer Inbox (#3241 / parent #3118 / #3102)

Operator Inbox is **Views → My Content → Inbox** (`//Views//MyContent/Inbox`),
not a CE root. Surface-filtered spec opens Explorer, asserts axe on the shell,
then looks for `explorer-views-leaf-Inbox` (and related Views catalog testids).

**Soft-skip:** only when GET `/services/views` has no Inbox **and** the
product-route Inbox leaf is absent. A visible Views tree synthesizes Inbox
(`ensureInboxInMyContent`). Empty assignment list is success (HTTP 200),
not skip. Do not skip when the leaf exists (#3561 / #3446).

| Item | Value |
|------|--------|
| Spec | `frontend/tests/explorer-inbox.spec.js` |
| Tags | `@explorer-inbox` `@inbox` `@explorer` `@a11y` |
| Unit (no CMS) | `npm run test:unit` (includes `explorer-inbox.test.js`) |
| Helper | `frontend/tests/helpers/explorer-inbox.js` |
| Product docs | `product-docs/8.2/admin/content-explorer.md` (Inbox location + run) |

```bash
# After qa-up — path-filtered only (do not run full suite)
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-or-docker-exec> \
  npm run test:surface -- --path tests/explorer-inbox.spec.js

# Tag form
npm run test:surface -- --tag explorer-inbox

# List only (no live CMS)
npm run test:surface:list -- --path tests/explorer-inbox.spec.js
npm run test:surface:list -- --tag explorer-inbox
```
#### Profile shell keyboard section-nav / focus (#2502 / residual #2427)

Beyond axe: keyboard path Tab → `perc-profile-nav-*` → Enter focuses and
scrolls `perc-profile-section-*` (`tabIndex={-1}` hash targets); asserts
focus-visible rings stay usable on nav links after activation.

| Item | Value |
|------|--------|
| Spec | `frontend/tests/profile-shell-keyboard.spec.js` |
| Tags | `@profile` `@a11y` `@keyboard` |
| Product focus ring | `WebUI/.../ProfileShell.module.css` `.sectionNavLink:focus-visible` + `.section:focus-visible` |

```bash
# After qa-up — path-filtered only
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-or-docker-exec> \
  npm run test:surface -- --path tests/profile-shell-keyboard.spec.js

# With axe/smoke peers
npm run test:surface -- --path tests/profile-shell.spec.js \
  --path tests/profile-shell-keyboard.spec.js

# List only (no live CMS)
npm run test:surface:list -- --path tests/profile-shell-keyboard.spec.js
npm run test:surface:list -- --tag keyboard
```

#### Profile form axe WCAG (account / preferences / avatar) (#2503 / residual #2427 / parent #2374)

When profile **form** slices land, extend the shell axe pattern
(`expectNoSeriousA11yViolations`) to each **form root** testid — not only the
hub chrome (`perc-profile-shell`).

| Surface | Spec | Form root scope | Product issue |
|---------|------|-----------------|---------------|
| Account edit | `tests/profile-account.spec.js` | `[data-testid="perc-profile-account"]` | #2395 |
| Preferences | `tests/profile-preferences.spec.js` | `[data-testid="perc-profile-preferences"]` | #2396 |
| Avatar / Gravatar | `tests/profile-avatar.spec.js` | `[data-testid="perc-profile-avatar"]` | #2397 |
| Password (local auth) | `tests/profile-password.spec.js` | `[data-testid="perc-profile-security"]` | #2394 / residual #2647 |

Account and password also scan after a client validation error so `aria-invalid` /
error live regions stay free of serious/critical issues.

```bash
# After qa-up — path-filtered only (do not run full suite)
cd modules/perc-qa-automation/frontend
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-or-docker-exec> \
  npm run test:surface -- --path tests/profile-account.spec.js --grep "axe-core"

TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-or-docker-exec> \
  npm run test:surface -- --path tests/profile-preferences.spec.js --grep "axe-core"

TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-or-docker-exec> \
  npm run test:surface -- --path tests/profile-avatar.spec.js --grep "axe-core"

TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-or-docker-exec> \
  npm run test:surface -- --path tests/profile-password.spec.js --grep "axe-core"

# Multi-path landed form surfaces (axe only)
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-or-docker-exec> \
  npm run test:surface -- \
    --path tests/profile-account.spec.js \
    --path tests/profile-preferences.spec.js \
    --path tests/profile-avatar.spec.js \
    --path tests/profile-password.spec.js \
    --grep "axe-core"

# List only (no live CMS)
npm run test:surface:list -- --path tests/profile-account.spec.js
npm run test:surface:list -- --path tests/profile-preferences.spec.js
npm run test:surface:list -- --path tests/profile-avatar.spec.js
npm run test:surface:list -- --path tests/profile-password.spec.js
```

**`run-surface` refuses the full suite** unless you pass `--allow-full` (agents must
not use that by default).

**Tags (optional):** annotate specs with Playwright `tag` so `--tag` / `--grep @name`
selects them:

```javascript
test("admin can open explorer", { tag: ["@smoke", "@explorer"] }, async ({ page }) => {
  // ...
});
```

Until a tag is present, prefer **path** and **title --grep**.

**Failure artifacts** (after a live run): under `frontend/playwright-output/` (screenshots,
traces, error context) and `frontend/playwright-report/` (HTML). How agents attach
these to PRs/issues: [playwright-failure-artifacts.md](../../docs/developer-module/playwright-failure-artifacts.md)
(#2066) when present; otherwise upload paths as PR comment attachments or gist links.

**Agent QA mode path (product docs):** see
[workbench-rest-and-qa-modes.md](../../docs/developer-module/workbench-rest-and-qa-modes.md)
→ surface filter + proposed agent rules. Root/module `AGENTS.md` rule-file updates
require human review before commit (root AGENTS hard gate).

### Maven

`mvn test` from `modules/perc-qa-automation` runs Java Surefire (no tests in this module). Use `npm test` to run Playwright. The `frontend-maven-plugin` only installs Node + `npm ci` — it does NOT invoke Playwright at the Maven `test` phase; the Playwright run is an explicit `npm test` step after the Maven build.

### Install matrix smoke (opt-in Maven profile)

Layer 1 CMS/DTS install matrix (silent install → start → login/health probe → destroy)
lives in `docker/scripts/matrix-install-smoke.py`. It is **not** part of the default
reactor / `mvn test` (Docker + multi-minute installs).

Enable with profile **`matrix-smoke`** from this module (use the repo-root `Maven wrapper`
wrapper so JDK is correct):

```bash
# From modules/perc-qa-automation
# CMS + H2 (default)
../../mvnw -Pmatrix-smoke test

# CMS + PostgreSQL (requires Docker compose profile postgres; host port 5433 by default)
../../mvnw -Pmatrix-smoke -Dmatrix.db=postgresql test

# Multiple backends (sequential cells)
../../mvnw -Pmatrix-smoke -Dmatrix.db=h2,postgresql,mysql,sqlserver test

# Product list
../../mvnw -Pmatrix-smoke -Dmatrix.product=cms,dts -Dmatrix.db=h2 test
```

|         Property          | Default |                     Description                      |
|---------------------------|---------|------------------------------------------------------|
| `matrix.product`          | `cms`   | Comma list: `cms`, `dts`                             |
| `matrix.db`               | `h2`    | Comma list: `h2`, `postgresql`, `mysql`, `sqlserver` |
| `matrix.probe.timeout`    | `1200`  | Seconds to wait for login/health HTTP                |
| `matrix.skip.image.build` | `true`  | Passed as `--skip-image-build` when true             |

**Prerequisites**

- Docker + Docker Compose
- Built customer installer jar: `modules/perc-distribution-tree/target/perc-distribution-tree.jar`
  (and DTS jar for `dts` product)
- For external DBs: compose profiles (`postgres`, `mysql`, `sqlserver`) — see root `docker-compose.yml`

**Manual harness (same script)**

```bash
# From repo root
python3 docker/scripts/matrix-install-smoke.py --product cms --db postgresql --probe-timeout 1200

# Leave cell up for Playwright Layer 2 (install.spec.js)
python3 docker/scripts/matrix-install-smoke.py --product cms --db postgresql --keep
# Use the pinned CMS_HOST_PORT (or TEST_CMS_URL from perc-devctl qa-up). Prefer
# preferred 9993 only when free — multi-worktree freeport may allocate another port.
TEST_CMS_URL=http://127.0.0.1:${CMS_HOST_PORT:-9993} TEST_DB_TYPE=postgresql \
  npm test --prefix frontend -- tests/install.spec.js
```

Results: `docker/logs/matrix-results-*.json` and `RESULT:OK` / `RESULT:FAIL` on stdout.

## Test Configuration

Tests are configured in `frontend/playwright.config.js`. Key settings:

- `testDir`: `./tests` (resolved relative to the config file's directory — always run Playwright from `frontend/`)
- `timeout`: 30 seconds per test
- `headless`: Tests run in headless mode by default

## Adding New Tests

1. Create new test files in `frontend/tests/`
2. Use Playwright's test syntax
3. Update `frontend/playwright.config.js` if needed

## Authentication Helpers

The module provides reusable login functions in `frontend/tests/helpers/auth.js`:

```javascript
const { loginAsAdmin, loginAsEditor, loginAsContributor, BASE_URL } = require('./tests/helpers/auth');

// Login as Admin
await loginAsAdmin(page);

// Login as Editor (for testing editor workflows)
await loginAsEditor(page);

// Login as Contributor (for testing contributor workflows)
await loginAsContributor(page);
```

`login` / `fillLoginForm` wait for a **visible** `perc-login-form` (or legacy
`j_username`). A hidden `perc-login-root` mount is not the login UI — if
`/Rhythmyx/login` already left `/login` or `perc-spa-app` / `assembly-host` is
visible, fill is skipped (already authenticated). Pure classifier:
`frontend/tests/helpers/login-surface.js` (`npm run test:unit` includes
`login-surface.test.js`).

## Example Test

```javascript
const { test, expect } = require('@playwright/test');
const { loginAsAdmin, BASE_URL } = require('./tests/helpers/auth');

test('login test', async ({ page }) => {
  await loginAsAdmin(page);
  
  // Verify successful login
  await expect(page).toHaveURL(/dash/);
});
```

## Using Environment Variables in Tests

```javascript
require('dotenv').config({ path: require('path').resolve(__dirname, '../../../.env') });

test('use configuration', async ({ page }) => {
  // Prefer BASE_URL from auth helpers (respects TEST_CMS_URL precedence).
  const { BASE_URL } = require('./tests/helpers/auth');
  console.log('CMS URL:', BASE_URL);
  console.log('DTS URL:', process.env.DEV_PERCUSSION_DTS_URL);

  await page.goto(BASE_URL);
});
```

## Failure artifacts (night-issue / PR attach)

On a failed Playwright run, collect outputs under **`frontend/`** (always run tests from that directory):

|           Directory           |                                             Role                                              |
|-------------------------------|-----------------------------------------------------------------------------------------------|
| `frontend/playwright-output/` | Playwright `outputDir` (`error-context.md`, traces, failure screenshots when enabled). Kept separate from `test-results/` so sequential runs never wipe matrix evidence (#7263) |
| `frontend/playwright-report/` | HTML report when `--reporter=…,html` is used                                                  |
| `frontend/tests/screenshots/` | Optional manual failure screenshots (module convention)                                       |

These paths are **gitignored** — do not commit them. For overnight agents attaching failures to a PR or issue (inline summary, small zip/gist, size limits, cross-platform notes), follow:

**[docs/developer-module/playwright-failure-artifacts.md](../../docs/developer-module/playwright-failure-artifacts.md)**

QA-mode stack lifecycle (`qa-up` / `TEST_CMS_URL` / `qa-down`) is documented in [workbench-rest-and-qa-modes.md](../../docs/developer-module/workbench-rest-and-qa-modes.md). Full CI artifact upload is a separate track (#1930), not this module’s default `npm test` path.

