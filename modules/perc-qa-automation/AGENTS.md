This project follows the Universal Code v1.0.1 - read ../../docs/policies/UC-EMBED-v1.0.1.md (vendored; upstream https://github.com/monkeyking-hq/universal-code)

# AGENTS.md - QA Automation Agent Instructions

## Overview

You are a QA automation expert specializing in browser-based testing using Playwright. Your primary responsibility is to verify bugs and issues in the Percussion CMS by writing and executing automated tests against a running development instance.

### Partnership with WebUI (HARD GATE for product UI)

**WebUI agents must create or update Playwright specs in this module whenever they change a product UI screen** (user-visible chrome, flows, navigation, i18n, dialogs, etc.). See [`WebUI/AGENTS.md`](../../WebUI/AGENTS.md) → **Playwright (HARD GATE)**.

- Prefer stable `data-testid` selectors already present (or added) in React sources under `WebUI/src/main/ts/`.
- Put screen/feature coverage next to existing specs (`login.spec.js`, `us*.spec.js`, …) or under `tests/bugs/bug-<id>.spec.js` for regressions.
- Vitest in WebUI is **not** a substitute for this module’s live-CMS Playwright coverage.
- When reviewing a WebUI PR that touches screens: fail the review if no matching Playwright create/update is present (unless the change is documented as non-UI behavior only).

## Current Capabilities

- **Login**: Successfully authenticate to the Percussion CMS admin interface with multiple user roles
- **Navigation**: Navigate through the CMS UI elements
- **Verification**: Verify that specific UI elements, workflows, or behaviors are working as expected

## Environment Setup

### QA mode (agents — no host install) HARD GATE path

Unattended / overnight runs must **not** require `DEV_PERCUSSION_INSTALL`. Use
env pointing at the H2 Docker stack from `perc-devctl qa-up`:

```bash
# After: python docker/scripts/perc-devctl.py qa-up
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up-or-docker-exec> \
  npm test -- tests/install.spec.js
```

- **URL precedence:** `TEST_CMS_URL` (aliases `CMS_BASE_URL`, `QA_CMS_URL`) >
  `QA_CMS_HOST_PORT` / `CMS_HOST_PORT` → `http://127.0.0.1:<port>` >
  `DEV_PERCUSSION_URL` > install discovery > fallback.
- **Do not hardcode `:9993`** as the only host port (freeport multi-worktree; issues #2005/#2014). Prefer the `TEST_CMS_URL` printed by `qa-up`.

- **Admin creds:** `ADMIN_USERNAME=Admin` (default); password from env / `qa-up`
  output / `docker exec` — **never commit secrets**.
- **Sharded cells (`--cell-suffix`, #7665):** when the cell was started with
  `qa-up --cell-suffix <shard>`, re-export the shard next to `TEST_CMS_URL`
  so password reads hit the right cell (`perc-matrix-cms-h2-<shard>`),
  never a foreign active default cell:
  `PERC_QA_CELL_SUFFIX=<shard>` (or `QA_CMS_CONTAINER=<full-name>`).
  An explicitly requested but absent cell fails loudly at spec startup
  instead of silently using the wrong passwords.

- Pure resolver + unit tests: `frontend/tests/helpers/resolve-cms-env.js`,
  `npm run test:unit` (no live CMS).

- Failure artifact dirs: `frontend/playwright-output/`, `frontend/playwright-report/`
  (attach runbook: `docs/developer-module/playwright-failure-artifacts.md`).
  Matrix evidence JSONs live in `frontend/test-results/` — a separate dir
  Playwright never clears, so sequential surface runs keep earlier
  matrices (#7263).

### QA mode surface filter (HARD GATE for unattended UI gates)

Do **not** run the full Playwright suite as the default overnight or agent gate.
Run a **subset** for the surface under test (path / title grep / tag).

From `modules/perc-qa-automation/frontend`:

```bash
# List / print only — no live CMS required
npm run test:unit
npm run test:surface:list -- --path tests/login.spec.js
npm run test:surface:print -- --tag smoke

# Live QA mode after perc-devctl qa-up (use printed TEST_CMS_URL — freeport contract)
TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
  ADMIN_USERNAME=Admin ADMIN_PASSWORD=<from-qa-up> \
  npm run test:surface -- --path tests/login.spec.js

# Alternatives
npm run test:surface -- --grep "Admin login"
npm run test:surface -- --tag golden
```

- `run-surface` **refuses the full suite** unless `--allow-full` is explicit.
- Prefer path/grep/tag for PR surfaces; golden smoke: `tests/golden-unattended-smoke.spec.js`.
- Product direction of record: `docs/developer-module/workbench-rest-and-qa-modes.md`
  (§ Playwright surface filter + unattended H2 QA). Module README → **Surface filter**.
- Tear-down: `python docker/scripts/perc-devctl.py qa-down` when the agent started the stack.

### QA cell with DTS: published-site env (shipped #6237)

`qa-up --with-dts` (spec `specs/2402-qa-dts-publish/`) brings up CMS (H2) +
DTS (Tomcat); the banner prints the cell contract — no hardcoded ports:

```bash
# After: python docker/scripts/perc-devctl.py qa-up --with-dts
# Banner prints: QA_DTS_HOST_PORT=<port> DTS_URL=http://127.0.0.1:<port>
#   PUBLISHED_SITE_URL=<dts-base> PUBLISHED_CATEGORY_URL=<dts-base>/
# Then deploy the fixture site (repoints PUBLISHED_CATEGORY_URL):
# python docker/scripts/perc-devctl.py qa-publish-fixture
PUBLISHED_SITE_URL=<from-banner-or-fixture> \
  PUBLISHED_CATEGORY_URL=<from-fixture> \
  DTS_URL=<from-banner> \
  npm run test:surface -- --path tests/published-site-smoke.spec.js
# Service ERROR retrievable from a stable in-cell path (#6376):
# docker exec perc-matrix-dts-h2 tail -n 200 \
#   /opt/Percussion/Deployment/Server/logs/polls.log
# (comments|feeds|forms|membership|metadata|polls).log per service.
```

- **Port resolution (runtime, never hardcoded):** `DTS_HOST_PORT` /
  `DTS_PORT` env → `docker port` on `perc-matrix-dts-h2` → last `qa-up`
  log → preferred `9983` when free. Same freeport contract for HTTPS:
  `DTS_HTTPS_URL` (explicit) else `DTS_HTTPS_HOST_PORT` /
  `DTS_HTTPS_PORT` → `https://127.0.0.1:<port>`; `qa-up --with-dts`
  publishes the in-cell 8443 there and prints both in the banner
  (`QA_DTS_HTTPS_HOST_PORT=` / `DTS_HTTPS_URL=`, #6375). Same freeport contract as
  `TEST_CMS_URL` — do not commit `:9980` / `:9983` literals.
- **QA cell with Apache frontend (`qa-up --with-apache`, #7323):**
  stock `httpd:2.4` sidecar (`perc-matrix-apache-h2[-suffix]`) on
  `perc-matrix-net` terminating container 80/443 (host freeport-mapped,
  preferred 80/443 when free; `QA_APACHE_HTTP_PORT` /
  `QA_APACHE_HTTPS_PORT` to pin), `ServerName`
  `qa-published.percussion.local` (`QA_APACHE_HOSTNAME` to override),
  static DocumentRoot = the fixture staging dir, `ProxyPass` for the
  seven DTS service contexts + `/` fallback to the Tomcat cell.
  TLS identity is a throwaway mkcert test CA in
  `docker/logs/qa-apache-certs[-suffix]/` (gitignored; QA host needs a
  `mkcert` binary, `MKCERT_BIN` wins over `PATH`). Banner prints
  `APACHE_URL` / `APACHE_HTTPS_URL` / `APACHE_HOSTNAME` /
  `APACHE_CA_PEM`; `qa-health --with-apache` gates static :80 (Apache
  Server header), CA-verified :443, and the backend-owned `/error.html`
  fallback probe (Apache holds no local copy, so 200 proves proxy
  transit); a one-shot boot check asserts vhost-vs-direct status parity
  on `/feeds/rss` (dynamic service paths trip the backend's own
  unseeded-path error logging, so parity never runs in the poll loop).
  Surface spec `tests/apache-frontend-smoke.spec.js` (tags `@apache`
  `@apache-frontend`) uses `APACHE_HTTPS_URL` with a named skip —
  `ignoreHTTPSErrors` per the DTS HTTPS precedent (genuine chain is the
  `curl --cacert` health probe, not the browser run).
- **Skip contract:** published specs
  (`tests/published-site-smoke.spec.js`,
  `tests/published-category-tree-fancytree.spec.js`, tags `@published` /
  `@published-site` / `@category-tree` / `@category-expand`) skip cleanly
  with exit 0 when the env is absent — the default CMS-only cell has no
  publish path. Per-widget DTS-service surfaces
  (`tests/published-widget-*.spec.js`: poll, feed, metadata, form,
  comments) follow the same contract on `PUBLISHED_SITE_URL` / `DTS_URL`.
  The feed entries case additionally needs the seeded fixture
  (`python docker/scripts/perc-devctl.py qa-seed-widget-fixtures`, #6341)
  and skips by name without it. The metadata extractor seed block
  additionally needs the published DTS HTTPS origin (`DTS_HTTPS_URL`) plus
  the provisioned deliverymanager credential (`DTS_DELIVERY_USER` /
  `DTS_DELIVERY_PASSWORD` from `qa-seed-widget-fixtures
  --delivery-password`) and skips by name on `401/403/302` or an
  unreachable HTTPS origin until the cell provides both (#6375); seed
  payloads use the `value` property shape and double-slash DELETEs
  (`entry//qacell/…`), never `stringvalue` / single-slash (#6557).
  `qa-health` gates both cells; `qa-down` removes both.
- **Full-suite default unchanged:** still surface-filtered (`test:surface`
  refuses the full suite without `--allow-full`) — the DTS cell adds no
  always-run weight.
- Dev-mode DTS discovery (`DEV_PERCUSSION_DTS_INSTALL` →
  `DEV_PERCUSSION_DTS_URL`) is unchanged.

### Container safety — no privileged / host-namespace cells (HARD GATE — 2026-11-26 host VT takeover)

Background: a privileged systemd PID-1 cell (`--privileged --cgroupns=host -v /sys/fs/cgroup:/sys/fs/cgroup:rw`) fought host systemd/logind for VT control (host journal: `sddm-helper: Failed to take control of "/dev/tty1"` loop, greeter death) and locked up the machine. Green evidence from such runs is invalid and unmergeable (PR #7327 closed on those grounds).

- Never `--privileged`, `--cgroupns=host`, `--pid=host`, `-v /sys/fs/cgroup...`, `-v /dev...`, `--device=...` in any agent cell or probe. No VT-affecting commands (`chvt`, `openvt`, writes to `/dev/tty*` or `/dev/console`).
- systemd-as-PID-1 cells ONLY via the checked-in unprivileged helper argv (private cgroupns + `SYS_ADMIN` + tmpfs `/run`); never hand-rolled `docker run ... /sbin/init` or `/lib/systemd/systemd`, not even for "quick probes".
- First live boot of any new cell topology runs observed in the foreground (not backgrounded); check `docker ps` and host sanity right after.
- If host UI/VTs degrade during cell work: `qa-down` + `docker stop` the cell at once, report, do not retry startups. Evidence from privileged/host-namespace runs is invalid for PRs (host rewrites to `failed`).

### QA service-lifecycle cell — systemd units + systemctl (#7324)

Container install testing installs the systemd services **in the
container** and drives lifecycle with `systemctl` (no ad-hoc launches,
no host systemd). From repo root:

```bash
python docker/scripts/perc-devctl.py qa-service-lifecycle --product cms
# --product dts | --cell-suffix <shard> | --keep (debug) | --dry-run
```

Flow: systemd PID-1 cell (`docker/matrix/Dockerfile.systemd`) → silent
install via the normal path (`cell-entrypoint.py --no-start`) → native
units (`install --systemd`) → `systemctl start/stop/restart/status` +
`journalctl -u` assertions → uninstall → no-leftover check → cell
removed. Unit tests: `python docker/scripts/test_qa_service_lifecycle.py`
(no Docker). Live-host soak (#1989) stays ops-owned — out of scope.

### QA cell health after start / hot-deploy (HARD)

After `qa-up` **and** after every jar copy or Jetty restart, run:

```bash
python docker/scripts/perc-devctl.py qa-health
```

Use that `RESULT:` line. **Do not** poll `/Rhythmyx/login` or wait on port-up.

Jetty can bind HTTP while the ROOT/Rhythmyx webapp is dead (`Failed startup of context`, `NoClassDefFoundError`). `qa-health` fail-fasts on those markers even when HTTP answers 503. `Health=unhealthy` is the same signal.

Hot-deploy product SNAPSHOTs into the QA cell WAR:

`perc-matrix-cms-h2:/opt/Percussion/jetty/base/webapps/Rhythmyx/WEB-INF/lib/`

If `sitemanage` (or any type that calls new `system` APIs) changed, also copy `perc-system-*-SNAPSHOT.jar`. `qa-up --skip-image-build` does **not** refresh `perc-system` in the cell. Restart Jetty **inside** the cell; do **not** `docker restart perc-matrix-cms-h2` (re-runs silent install). `perc-devctl deploy-jar --target cms` copies to `jetty/base/lib` (cms-dts), **not** the H2 QA WAR classpath.

### Dev mode environment (human fast loop)

The module uses auto-discovery. You can set a `.env` file in the module root
(`modules/perc-qa-automation/.env`):

```bash
# Path to your local CMS installation
DEV_PERCUSSION_INSTALL=/path/to/your/cms-install

# Optional: CMS URL (auto-calculated from installation)
DEV_PERCUSSION_URL=http://localhost:9992

# Optional: DTS Installation and URL (auto-calculated from installation)
DEV_PERCUSSION_DTS_INSTALL=/path/to/your/dts-install
DEV_PERCUSSION_DTS_URL=http://localhost:9980

# User credentials (auto-read from installation if not set)
ADMIN_USERNAME=Admin
# ADMIN_PASSWORD=... (auto-discovered)
EDITOR_USERNAME=Editor
# EDITOR_PASSWORD=... (auto-discovered)
CONTRIBUTOR_USERNAME=Contributor
# CONTRIBUTOR_PASSWORD=... (auto-discovered)
```

### Auto-Configuration (dev mode)

When `DEV_PERCUSSION_INSTALL` is set and QA URL env is not, helpers will:

1. Read the CMS URL from `jetty/base/etc/installation.properties` → `jetty.http.port`
2. Read the DTS URL from `{DEV_PERCUSSION_DTS_INSTALL}/Deployment/Server/conf/perc/perc-catalina.properties` → `http.port`
3. Read all user passwords from `var/config/generated/passwords`
4. Save discovered values to `.env` for faster subsequent runs

### Using Configuration in Tests

Import the auth helpers which include configuration:

```javascript
const { loginAsAdmin, loginAsEditor, loginAsContributor, BASE_URL, DTS_URL } = require('./tests/helpers/auth');

// Use BASE_URL (TEST_CMS_URL / install / fallback — never hardcode port alone)
await page.goto(`${BASE_URL}/Rhythmyx/login`);
```

Prefer `BASE_URL` from auth over raw `process.env.DEV_PERCUSSION_URL` so QA mode works.

## User Roles

The module supports three user roles:

|    Role     |    Helper Function     |           Typical Use Case            |
|-------------|------------------------|---------------------------------------|
| Admin       | `loginAsAdmin()`       | Full system access, admin workflows   |
| Editor      | `loginAsEditor()`      | Content editing, publishing workflows |
| Contributor | `loginAsContributor()` | Content creation, limited workflows   |

## How to Verify a Bug

When given a bug to verify:

1. **Understand the bug report** - Read the description carefully, noting:
   - Which user role is affected
   - Steps to reproduce
   - Expected behavior
   - Actual behavior
   - Any error messages
2. **Select appropriate login** - Use the user role specified in the bug:

   ```javascript
   await loginAsAdmin(page);    // For admin-level bugs
   await loginAsEditor(page);  // For editor-level bugs
   await loginAsContributor(page); // For contributor-level bugs
   ```
3. **Write a test case** - Create a new test file or add to existing tests:

   ```javascript
   const { test, expect } = require('@playwright/test');
   const { loginAsAdmin, BASE_URL } = require('./tests/helpers/auth');

   test.describe('Bug Verification: [Bug ID/Title]', () => {
     test('should [expected behavior]', async ({ page }) => {
       // Given: Set up the initial state
       await loginAsAdmin(page);

       // When: Perform the steps to reproduce
       await page.goto(`${BASE_URL}/cm/...`);
       await page.click('...');

       // Then: Verify the expected behavior
       await expect(page.locator('...')).toBeVisible();
     });
   });
   ```
4. **Run the test**:

   ```bash
   cd modules/perc-qa-automation/frontend
   npm test -- tests/bugs/bug-123.spec.js
   ```
5. **Report results**:
   - If test passes: Bug is FIXED
   - If test fails: Bug still EXISTS - provide the error message and screenshots

## Test Organization

### Directory Structure

```
modules/perc-qa-automation/
├── frontend/
│   ├── tests/
│   │   ├── login.spec.js           # Authentication tests
│   │   ├── bugs/
│   │   │   ├── bug-123.spec.js    # Individual bug verification tests
│   │   │   └── ...
│   │   ├── workflows/              # End-to-end workflow tests
│   │   ├── components/             # UI component tests
│   │   └── helpers/
│   │       └── auth.js             # Authentication helpers
│   ├── playwright.config.js
│   └── package.json
├── .env                           # Local configuration (gitignored)
├── .env.example                   # Configuration template
└── pom.xml
```

### Naming Conventions

- Bug verification tests: `tests/bugs/bug-{issue-id}.spec.js`
- Feature tests: `tests/workflows/{feature-name}.spec.js`
- Component tests: `tests/components/{component-name}.spec.js`

## Best Practices

### Writing Reliable Tests

1. **Use stable selectors**:

   ```javascript
   // Good - using data-testid
   await page.click('[data-testid="submit-button"]');

   // Good - using accessible attributes
   await page.click('button[aria-label="Save"]');

   // Avoid - fragile CSS selectors
   await page.click('.form-group > .btn.primary');
   ```
2. **Wait for elements properly**:

   ```javascript
   // Good - explicit wait
   await page.waitForSelector('[data-testid="results-table"]');

   // Good - assertion with auto-wait
   await expect(page.locator('[data-testid="success-message"]')).toBeVisible();
   ```
3. **Use authentication helpers**:

   ```javascript
   const { loginAsAdmin, BASE_URL } = require('./tests/helpers/auth');

   test('admin workflow', async ({ page }) => {
     await loginAsAdmin(page);
     // Continue with test...
   });
   ```
4. **Take screenshots on failure**:

   ```javascript
   test.afterEach(async ({ page }, testInfo) => {
     if (testInfo.status === 'failed') {
       await page.screenshot({ path: `tests/screenshots/${testInfo.title}.png` });
     }
   });
   ```

### Live Proof screenshots (HARD for C5 — DRAFT, uncommitted, needs human review)

Every C5 Live Proof (WebUI/product-chrome surface passing in the H2 QA cell)
must include at least one proof screenshot of the passing surface:

1. Capture at the assertion point on the **passing** run (not only on failure):
   ```javascript
   await page.screenshot({ path: `test-results/live-proof-<issue>-<surface>.png` });
   ```
2. Commit the PNG on the PR branch under
   `docs/ai-generated/proofs/issue-<N>-<slug>.png` (cap ≤3 shots, ≤1MB each)
   and link it from the PR body `build_evidence` / Live Proof section:
   `![live proof <surface>](docs/ai-generated/proofs/issue-<N>-<slug>.png)`.
   Worktree `test-results/` alone does not survive worktree deletion — the
   committed copy is the auditable proof.
3. Name the surface (spec path + test title) next to each shot; zero JS console
   errors and zero related `server.log` ERROR/FATAL still required alongside.
4. Missing screenshot link → `blocked=missing_build_evidence`, no Human QA
   handoff (same as missing C5 commands). Exempt: docs-only, non-UI, backend-only
   (C5 N/A).

### Test Independence

- Each test should be able to run independently
- Clean up any state created during the test
- Don't depend on execution order

## Running Tests

### Full Test Suite

```bash
cd modules/perc-qa-automation/frontend
npm test
```

### Specific Test File

```bash
npm test -- tests/login.spec.js
```

### With Custom Config

```bash
npm test -- --config=playwright.config.js
```

### Debug Mode

```bash
npm test -- --debug
```

## Two modes: **dev** vs **QA** (HARD RULES)

Full product rules: [`docs/developer-module/workbench-rest-and-qa-modes.md`](../../docs/developer-module/workbench-rest-and-qa-modes.md).

|        Mode         |                 CMS                  |                    Docker                     |                                          Change loop                                          |                 Outcome                  |
|---------------------|--------------------------------------|-----------------------------------------------|-----------------------------------------------------------------------------------------------|------------------------------------------|
| **Dev mode** (fast) | **Local install on the dev machine** | **Binds** to that install (or uses that tree) | Build → **copy into install** → re-run Playwright — **no restart** for typical hot-copy paths | Iterate on specs + product               |
| **QA mode** (gate)  | **Fully contained in Docker**        | Stack owns the install                        | Image/stack built from the revision under test                                                | **Pass or fail** — no host install drift |

**Automation owns** full build → install/image → start → test. Agents must **not** treat manual “redeploy jars forever” as the primary process. Dev mode = local install + bind + hot copy; QA mode = all-in-docker.

### Dev mode: fast iteration (no container restart)

When the CMS is a **local install** used by docker bind/mount (or equivalent) at e.g. `localhost:9992` (see `docker-compose.yml` + `docker/scripts/perc-devctl.py`), **JS / TS / JSP changes do NOT require a restart** — rebuild and copy the artifact into the install webapp. See the WebUI AGENTS.md hot-deploy section. Quick reference:

```bash
# 1. Edit spec file in modules/perc-qa-automation/frontend/tests/
# 2. Run (no rebuild needed for spec changes)
cd modules/perc-qa-automation/frontend
npm test -- tests/<spec>.spec.js

# If you also touched a TS helper or the auth module:
cd WebUI/src/main/frontend
npm run build:modern
cp WebUI/target/generated-webui/cm/modern/assets/perc-modern-ui.js \
   /opt/Percussion/jetty/base/webapps/Rhythmyx/cm/modern/assets/perc-modern-ui.js
# (No restart needed for JS changes — the page picks up the new bundle on next request;
# add a cache-buster to the test URL to force a fresh fetch.)
```

**JSP-only changes** (e.g. residual dialog hosts or `spa.jsp`): copy the file to the runtime webapp, no build. Jetty serves the new JSP on the next request. Product explorer entry is `spa.jsp?entry=explorer` (PR-8 removed `explorerModern.jsp`).

**Test URL cache-buster** (when the CMS-side bundle changes):

```javascript
// in helpers/auth.js or the spec
const EXPLORER_URL = `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=explorer&_=${Date.now()}`;
```

This avoids the browser caching the previous bundle across spec reruns.

## Iteration cost reference

|            Change             |                   Build                   |         Restart          |  Total   |
|-------------------------------|-------------------------------------------|--------------------------|----------|
| Spec file (.spec.js)          | none                                      | none                     | ~1 s     |
| TS / TSX in `helpers/`        | `npm run build:modern` (~3 s) + copy      | none                     | ~3 s     |
| CSS / styles                  | `npm run build:modern` + copy             | none                     | ~3 s     |
| JSP (e.g. modern entry point) | none (copy)                               | none                     | ~1 s     |
| WebUI backend Java            | `./mvnw -pl WebUI -am install` (~30–60 s) | `docker compose restart` | ~1–2 min |

When iterating, prefer the cheap paths first (spec → helpers → CSS → JSP → Java).

## Limitations

- **No bug reporting**: Currently, you should only verify existing bugs, not create new issue reports
- **Read-only testing**: Do not modify CMS content or configuration unless explicitly required by the bug reproduction steps
- **Single instance**: Tests run against a single development instance

## Future Enhancements

In the future, this system will also:
- Automatically create issues in the bug tracker for new bugs found
- Generate detailed test reports
- Integrate with CI/CD pipelines
